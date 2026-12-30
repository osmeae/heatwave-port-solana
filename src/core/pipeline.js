// The way of a picture from the 3D scene to the screen. Same passes as before, but driven by hand instead of by an EffectComposer: the inner
// size is free of the size of the canvas, no picture is copied without need, and once the light is squeezed into screen colours the buffers
// have 10 bits per colour instead of 16 (stored as square roots, see upscale.js). Per pixel of the picture:
//   scene    16 bit light + depth  ->  shade   contact shade (N8AO)  ->  film   haze, glow, exposure, film curve  ->  clean   smooth edges, grade
// and then core/upscale.js makes it as big as the canvas. Phones and Low go from scene to clean in a single step.
// Computers (engine.temporal) go from scene to clean in a single step too, without a pass for smooth edges, and core/temporal.js puts the pictures of the last
// moments together into one of the size of the canvas.
import * as THREE from 'three';
import { ScreenPass, tenBit } from './upscale.js';
import { Temporal } from './temporal.js';

export class Pipeline {
  constructor(engine, { ao, film, clean, bloom, smaa, grade, lean, temporal }) {
    const R = (this.renderer = engine.renderer); this.engine = engine; this.ao = ao; this.film = film; this.clean = clean; this.bloom = bloom; this.smaa = smaa; this.aoOn = !!ao; this.half = 0; R.autoClear = false;
    const S = (this.inputBuffer = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false, depthBuffer: true })); S.texture.name = 'Scene'; S.depthTexture = new THREE.DepthTexture(1, 1, THREE.FloatType); S.depthTexture.name = 'Scene depth'; this.depth = S.depthTexture;
    this.shade = ao ? new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false, depthBuffer: false }) : null; this.filmed = clean ? tenBit('Film') : null; this.small = tenBit('Clean'); this.temporal = temporal ? new Temporal(R, grade) : null; this.screen = temporal ? { warm: false, sharp: 0.5, setSize() {}, render: () => this.temporal.finish(), dispose() {} } : new ScreenPass(R, grade, lean);
    for (const p of [ao, film, clean]) if (p) { p.renderer = R; p.initialize(R, false, THREE.HalfFloatType); p.renderToScreen = false; p.setDepthTexture(this.depth); }
    if (smaa) smaa.edgesTexture.format = THREE.RGFormat; this.w = this.h = 0;
  }
  getRenderer() { return this.renderer; }
  // the picture before its very last step
  get out() { return this.temporal ? this.temporal.out : this.small; }
  // iw x ih: the 3D picture, ow x oh: the canvas
  setSize(iw, ih, ow = iw, oh = ih) {
    this.screen.setSize(iw, ih, ow, oh); if (this.temporal) this.temporal.setSize(iw, ih, ow, oh); if (iw === this.w && ih === this.h) return; this.w = iw; this.h = ih; this.inputBuffer.setSize(iw, ih); if (this.shade) this.shade.setSize(this.aoOn ? iw : 1, this.aoOn ? ih : 1); if (this.filmed) this.filmed.setSize(iw, ih); this.small.setSize(iw, ih);
    if (this.ao && this.aoOn) this.ao.setSize(iw, ih); this.film.setSize(iw, ih); if (this.clean) this.clean.setSize(iw, ih); if (this.bloom) this.glow(this.bloomLevel, true);
  }
  // contact shade on or off without a new shader; its buffers are given back while it is off
  setAO(on) { if (!this.ao || on === this.aoOn) return; this.aoOn = on; const w = on ? this.w : 2, h = on ? this.h : 2; if (!w) return; this.shade.setSize(w, h); this.ao.setSize(w, h); }
  // 2: glow worked out from the full picture, 1: from one of half the size (a quarter of the work, hardly a difference)
  glow(level = 2, force) { const B = this.bloom; if (!B || (level === this.bloomLevel && !force)) return; this.bloomLevel = level; const k = level > 1 ? 1 : 0.5, w = Math.max(2, Math.round(this.w * k)), h = Math.max(2, Math.round(this.h * k)); B.luminancePass.setSize(w, h); if (B.mipmapBlurPass.levels !== 5 + level) B.mipmapBlurPass.levels = 5 + level; B.mipmapBlurPass.setSize(w, h); }
  render(dt) {
    const R = this.renderer, E = this.engine, S = this.inputBuffer, T = this.temporal; if (T) { T.sharp = this.screen.sharp; T.before(E.camera); }
    let from = S; try { R.setRenderTarget(S); R.clear(true, true, false); if (E.prepass) E.prepass.render(R, E.camera); R.render(E.scene, E.camera); if (this.aoOn) { this.fresh(this.shade); this.ao.render(R, S, this.shade); from = this.shade; } } finally { if (T) T.after(E.camera); }
    const last = this.clean ? this.filmed : this.small; this.film.render(R, from, last, dt); if (this.clean) this.clean.render(R, this.filmed, this.small, dt);
    if (T) { if (E.moving) E.moving.collect(T.movers); T.render(this.small.texture, this.depth, E.camera); T.finish(); } else this.screen.render(this.small);
  }
  // graphics chips that draw in tiles (phones, Apple) would first load the old contents, which are painted over anyway
  fresh() {}
  dispose() { for (const p of [this.ao, this.film, this.clean]) if (p) p.dispose(); for (const t of [this.inputBuffer, this.shade, this.filmed, this.small, this.screen, this.temporal]) if (t) t.dispose(); this.depth.dispose(); }
}
