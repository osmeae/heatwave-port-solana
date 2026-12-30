import * as THREE from 'three';
import { EffectPass, BloomEffect, ToneMappingEffect, ToneMappingMode, SMAAEffect, SMAAPreset, VignetteEffect, Effect, BlendFunction } from 'postprocessing';
import { N8AOPostPass } from 'n8ao';
import { FogEffect } from '../world/fog.js';
import { hwPh, hwRich } from './vendor-hooks.js';
import { gate } from './shader-gate.js';
import { preset } from './quality.js';
import { Pipeline } from './pipeline.js';

// exposure before tone mapping, then a filmic grade after it
class ExposureEffect extends Effect {
  constructor() {
    super('ExposureEffect', `uniform float exposure; void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor){ outputColor = vec4(inputColor.rgb * exposure, inputColor.a); }`,
      { uniforms: new Map([['exposure', new THREE.Uniform(1)]]) });
  }
}
class GradeEffect extends Effect {
  constructor() {
    super(
      'GradeEffect',
      `
uniform float hwCh; uniform vec3 lkSh; uniform vec3 lkHi; uniform float saturation; uniform vec3 lift; uniform vec3 gain; uniform float contrast; uniform float flash; uniform vec3 flashColor;
void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor){
  vec3 c = inputColor.rgb;
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  c = mix(vec3(l), c, saturation);
  { float hx = max(c.r, max(c.g, c.b)), hn = min(c.r, min(c.g, c.b)); float hs = (hx - hn) / max(hx, 1e-4); c = mix(vec3(dot(c, vec3(0.2126, 0.7152, 0.0722))), c, 1.0 - hwCh * smoothstep(0.6, 1.0, hs)); }
  c = c * gain + lift * (1.0 - c);
  float lkL = dot(c, vec3(0.2126, 0.7152, 0.0722)); c *= max(vec3(1.0) + lkSh * (1.0 - smoothstep(0.0, 0.5, lkL)) + lkHi * smoothstep(0.25, 1.0, lkL), vec3(0.0));
  c = mix(c, c * c * (3.0 - 2.0 * c), contrast);
  c = mix(c, flashColor, flash);
  outputColor = vec4(clamp(c, 0.0, 1.0), inputColor.a);
}`,
      {
        uniforms: new Map([
          ['saturation', new THREE.Uniform(1.12)],
          ['lift', new THREE.Uniform(new THREE.Vector3(0, 0, 0.01))],
          ['gain', new THREE.Uniform(new THREE.Vector3(1, 1, 1))],
          ['contrast', new THREE.Uniform(0.1)],
          ['time', new THREE.Uniform(0)], // these two are used by the last step (upscale.js): grain has to be as fine as the screen
          ['grain', new THREE.Uniform(0.011)],
          ['flash', new THREE.Uniform(0)],
          ['flashColor', new THREE.Uniform(new THREE.Color(1, 1, 1))],
          ['lkSh', new THREE.Uniform(new THREE.Vector3(0, 0, 0))],
          ['lkHi', new THREE.Uniform(new THREE.Vector3(0, 0, 0))],
          ['hwCh', new THREE.Uniform(0.18)],
        ]),
      },
    );
  }
}

// screen colours travel as square roots, so that 10 bits are plenty (see upscale.js)
class RootEffect extends Effect { constructor() { super('RootEffect', 'void mainImage(const in vec4 c, const in vec2 uv, out vec4 o){ o = vec4(sqrt(max(c.rgb, 0.0)), c.a); }'); } }
class ScreenEffect extends Effect { constructor() { super('ScreenEffect', 'void mainImage(const in vec4 c, const in vec2 uv, out vec4 o){ vec3 s = max(c.rgb, 0.0); o = vec4(mix(1.055 * pow(max(s, 1e-6), vec3(0.4166667)) - 0.055, 12.92 * s, vec3(lessThan(s, vec3(0.0031308)))), c.a); }'); } } // (as the screen wants them: core/temporal.js)
class SquareEffect extends Effect { constructor() { super('SquareEffect', 'void mainImage(const in vec4 c, const in vec2 uv, out vec4 o){ o = vec4(c.rgb * c.rgb, c.a); }'); } }

const AO_SETS = [24, 16, 8]; // numbers of samples; each is a shader of its own, compiled while loading

export class Engine {
  constructor(canvas, quality = 'high') {
    this.canvas = canvas;
    this.qualityName = quality;
    this.q = preset(quality, hwRich() ? 2 : hwPh());
    let renderer = (this.renderer = new THREE.WebGLRenderer({
      canvas: canvas,
      antialias: false,
      powerPreference: 'high-performance',
      stencil: false,
      depth: true,
      alpha: false,
    }));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = 0;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = 1;
    renderer.info.autoReset = false;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(58, 1, 0.3, 20000);
    this.camera.layers.mask = 13;
    this.scene.add(this.camera);
    this.maxAniso = renderer.capabilities.getMaxAnisotropy();
    canvas.addEventListener('webglcontextlost', e => {
      e.preventDefault();
      console.error('WebGL context lost');
      this.lost = true;
      if (this.onLost) {
        this.onLost();
      }
    });
    canvas.addEventListener('webglcontextrestored', () => {
      location.reload();
    });
    this.picture = { pr: Math.min(window.devicePixelRatio || 1, this.q.pixelRatio), out: 2 }; // pixels per CSS pixel: of the 3D picture, of the canvas (core/autotune.js moves them)
    this.overMip = -0.25; this.over = !hwPh(); { const m = /[?&]taa=([01])/.exec(location.search); if (m) this.over = m[1] === '1'; } // the picture is put together over time (core/temporal.js)
    this.buildComposer();
    this.resize();
    window.addEventListener('resize', () => this.resize());
  }

  // the picture over time (core/temporal.js) or each on its own (core/upscale.js). To be set between two pictures; the passes are made anew
  get temporal() { return this.over; }
  set temporal(on) { if (!!on === this.over) return; this.over = !!on; this.buildComposer(); this.fit(true); }

  buildComposer() {
    if (this.composer) {
      this.composer.dispose();
    }
    if (this.q.ao && !/[?&]noao/.test(location.search) && (!this.q.hwPh || this.renderer.extensions.has('EXT_color_buffer_float'))) {
      let ao = (this.ao = new N8AOPostPass(this.scene, this.camera, 16, 16));
      ao.configuration.aoRadius = 1.6;
      ao.configuration.distanceFalloff = 1;
      ao.configuration.intensity = 1.9; // contact shade only: the wider shade of streets is in the light map (world/citylight.js)
      ao.configuration.halfRes = true;
      ao.configuration.gammaCorrection = false;
      ao.setQualityMode('Medium'); ao.depthMipsSupported = this.renderer.extensions.has('EXT_color_buffer_float'); // (it asks itself at the first picture and would throw the prepared shaders away)
      this.aoSets = AO_SETS.map((n) => { ao.effectShaderQuad = null; ao.configuration.aoSamples = 1; ao.effectShaderQuad = null; ao.configuration.aoSamples = n; return { n, quad: ao.effectShaderQuad, samples: ao.samples }; });
    } else {
      this.ao = null;
    }
    this.aoN = 0;
    this.exposure = new ExposureEffect();
    this.fog = new FogEffect();
    this.bloom = new BloomEffect({
      blendFunction: BlendFunction.ADD,
      mipmapBlur: true,
      luminanceThreshold: 1.15,
      luminanceSmoothing: 0.25,
      intensity: 0.8,
      radius: 0.72,
      levels: 7,
    });
    { // One broken pixel (not a number) would spread through the glow, and a single far too bright one becomes a white block. So: broken ones count as black (asked of the
      // bits: graphics chips may leave out comparisons with them), a pixel and its four neighbours are taken together, and there is a limit
      const L = this.bloom.luminanceMaterial, f = L.fragmentShader; let t = f.replace(/varying vec2 vUv;/, (m) => m + `
float hwL = 0.0;
vec4 hwPx( ivec2 p, ivec2 m ) { vec3 c = texelFetch( inputBuffer, clamp( p, ivec2( 0 ), m ), 0 ).rgb; uvec3 q = floatBitsToUint( c ) & 0x7fffffffu; if ( max( q.r, max( q.g, q.b ) ) >= 0x7f800000u ) c = vec3( 0.0 ); c = clamp( c, 0.0, 14.0 * threshold ); hwL = max( hwL, luminance( c ) ); return vec4( c, 1.0 ); }
`).replace(/vec4 texel\s*=\s*texture2D\(inputBuffer,\s*vUv\);/, 'ivec2 hwS = textureSize( inputBuffer, 0 ), hwP = ivec2( vUv * vec2( hwS ) ), hwM = hwS - 1; vec4 hwA = hwPx( hwP, hwM ) * 2.0 + hwPx( hwP + ivec2( 1, 0 ), hwM ) + hwPx( hwP - ivec2( 1, 0 ), hwM ) + hwPx( hwP + ivec2( 0, 1 ), hwM ) + hwPx( hwP - ivec2( 0, 1 ), hwM ); vec4 texel = vec4( hwA.rgb / hwA.a, 1.0 );');
      t = t.replace(/float l\s*=\s*luminance\(texel\.rgb\);/, 'float l = hwL;'); // (what glows is decided by the brightest of them: thin neon keeps its glow)
      if (!t.includes('float l = hwL') || !t.includes('vec4 hwPx(')) console.warn('[game] bloom guard not in place'); L.fragmentShader = t;
    }
    this.tone = new ToneMappingEffect({
      mode: ToneMappingMode.AGX,
    });
    this.grade = new GradeEffect();
    this.vignette = new VignetteEffect({
      offset: 0.32,
      darkness: 0.42,
    });
    const lean = !this.q.smaa, over = this.over, P = (...fx) => new EffectPass(this.camera, ...fx); this.smaa = lean || over ? null : new SMAAEffect({ preset: SMAAPreset.HIGH }); if (!this.q.bloom) { this.bloom.dispose(); this.bloom = null; }
    const film = [this.fog, ...(this.bloom ? [this.bloom] : []), this.exposure, this.tone], grade = [this.grade, this.vignette, over ? new ScreenEffect() : new RootEffect()];
    this.composer = new Pipeline(this, { ao: this.ao, bloom: this.bloom, smaa: this.smaa, grade: this.grade, lean, temporal: over, film: lean || over ? P(...film, ...grade) : P(...film, new RootEffect()), clean: lean || over ? null : P(this.smaa, new SquareEffect(), ...grade) });
    this.setAO(this.q.ao, true); this.composer.glow(this.q.bloom || 2); this.canvasSize = '';
  }

  // contact shade: 24, 16 or 8 samples, or none. Turning it on or off fades, so nobody sees it happen.
  setAO(n, now) {
    if (!this.ao) return; this.aoWant = n ? 1.9 : 0; if (n && n !== this.aoN) { const s = this.aoSets.find((x) => x.n <= n) || this.aoSets[this.aoSets.length - 1]; this.aoN = n; this.ao.effectShaderQuad = s.quad; this.ao.samples = s.samples; }
    if (now) { this.aoNow = this.aoWant; this.ao.configuration.intensity = this.aoNow || 0.001; this.composer.setAO(!!n); }
  }
  // while loading: every variant of the picture passes has to be compiled before it is needed
  tryVariant(i) { const C = this.composer; C.screen.warm = i % 2 === 0; if (this.aoSets) { const s = this.aoSets[i % this.aoSets.length]; C.setAO(true); this.ao.effectShaderQuad = s.quad; this.ao.samples = s.samples; } }
  endVariants() { this.composer.screen.warm = false; const n = this.aoN; this.aoN = -1; this.setAO(this.q.ao && n > 0 ? n : this.q.ao, true); }

  // Low and phones use other shaders and passes; between the other qualities everything can stay
  setQuality(name) {
    const q = preset(name, hwRich() ? 2 : hwPh()), other = !!q.lean !== !!this.q.lean; this.qualityName = name; this.q = q; if (other) this.buildComposer(); this.setAO(q.ao, true); this.composer.glow(q.bloom || 2); this.resize(true);
    if (this.onQuality) this.onQuality(q); return other;
  }

  // A canvas that gets another size is blank until something is drawn again. So once the game runs a new size is only noted here, and settle() makes it
  // right before the next picture; until then the browser stretches the old one. (Before, every change of size showed a black frame or two.)
  resize(force) {
    if (!this.live) return this.fit(force); this.pending = Math.max(this.pending || 0, force ? 2 : 1); this.dirty = true;
    const w = Math.max(1, window.innerWidth), h = Math.max(1, window.innerHeight); this.canvas.style.width = w + 'px'; this.canvas.style.height = h + 'px';
  }
  settle() { if (this.pending) { const f = this.pending > 1; this.pending = 0; this.fit(f); } }
  fit(force) {
    const w = Math.max(1, window.innerWidth), h = Math.max(1, window.innerHeight), dpr = window.devicePixelRatio || 1, P = this.picture, out = Math.min(dpr, Math.max(P.out, P.pr)), R = this.renderer, key = w + ' ' + h + ' ' + out;
    if (key !== this.canvasSize || force) { // a canvas of another size is a new one: only when it really changes
      const moved = !this.canvasSize.startsWith(w + ' ' + h + ' '); this.canvasSize = key; if (R.getPixelRatio() !== out) R.setPixelRatio(out); R.setSize(w, h, false); this.canvas.style.width = w + 'px'; this.canvas.style.height = h + 'px';
      if (moved || force) { this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); if (this.onResize) this.onResize(w, h); }
    }
    this.dirty = true; const ow = this.canvas.width, oh = this.canvas.height, k = Math.min(1, P.pr / out), full = k > 0.985; this.renderW = full ? ow : Math.max(8, Math.round((ow * k) / 2) * 2); this.renderH = full ? oh : Math.max(8, Math.round((oh * k) / 2) * 2); this.composer.setSize(this.renderW, this.renderH, ow, oh);
    // a picture that will be enlarged takes its textures a little sharper, as if it were drawn at full size; and the smaller it was, the more it is sharpened
    const s = this.renderH / Math.max(1, h * Math.min(dpr, 1.7)); gate.mip = this.over ? Math.max(-1.6, Math.log2(this.renderH / oh) + this.overMip) : full ? 0 : Math.max(-0.6, 0.75 * Math.log2(this.renderH / oh)); this.composer.screen.sharp = full ? Math.min(0.8, 0.32 + 0.5 * Math.max(0, 1 / s - 1)) : Math.min(0.95, 0.62 + 0.5 * (1 - this.renderH / oh));
  }

  render(dt) {
    this.settle();
    gate.px = 2 / (this.camera.projectionMatrix.elements[5] * this.renderH); this.renderer.info.reset(); this.grade.uniforms.get('time').value += dt;
    if (this.ao && this.aoNow !== this.aoWant) { const d = this.aoWant - this.aoNow; this.aoNow += Math.sign(d) * Math.min(Math.abs(d), Math.max(dt, 0.004) * 2.4); this.ao.configuration.intensity = Math.max(this.aoNow, 0.001); this.composer.setAO(this.aoNow > 0.01); }
    if (this.clock) this.clock.begin(this.clockId); this.composer.render(dt); if (this.clock) this.clock.end(); this.dirty = false;
  }
}
