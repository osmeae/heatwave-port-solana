import * as THREE from 'three';
import { CSM } from 'three/examples/jsm/csm/CSM.js';
import { clamp, lerp, smooth } from '../core/utils.js';
import { hwLean, hwPh } from '../core/vendor-hooks.js';
import { SKIES as KEYS, sunHeight, sunSide, sunLight, skyBrightness, nightness, lampLevel, exposure, moonAt } from './daylight.js';
import { gate } from '../core/shader-gate.js';

// Sky, sun, moon and the light they send. By day two photographed skies (sun painted out) are blended and bent so that their glow always sits
// where our own sun stands; the night sky is drawn by the shader. Everything the rest of the picture needs (light colours, haze, the light map
// for reflections, exposure) comes from here, so it cannot disagree with what is seen above the roofs. The numbers live in daylight.js.
const BINS = 64, CITY = [-150, -40];
const NIGHT = { zen: [0.0042, 0.0088, 0.0238], hor: [0.0165, 0.0235, 0.043], glow: [0.074, 0.052, 0.04], mean: [0.018, 0.021, 0.032] };

const VERT = `varying vec3 vDir; void main(){ vec4 wp = modelMatrix * vec4(position, 1.0); vDir = wp.xyz - cameraPosition; gl_Position = projectionMatrix * viewMatrix * wp; gl_Position.z = gl_Position.w; }`; // on the far plane, drawn last
const FRAG = `
uniform sampler2D tA; uniform sampler2D tB; uniform sampler2D tHz; uniform vec3 kA; uniform vec3 kB; uniform vec3 upA; uniform vec3 upB; uniform vec3 loA; uniform vec3 loB;
uniform vec2 eA; uniform vec2 eB; uniform float rA; uniform float rB; uniform float nA; uniform float nB; uniform float mixT; uniform float noSun;
uniform vec3 sunDir; uniform vec3 sunCol; uniform float sunVis; uniform vec3 moonDir; uniform float moonVis; uniform vec3 below; uniform vec3 zA; uniform vec3 zB; uniform vec3 glow;
uniform vec3 fogSun; uniform vec3 lkG; uniform vec3 lkC; uniform float lkQ; uniform float lkT; varying vec3 vDir;
float lkH(vec2 p){ vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float lkN(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(lkH(i), lkH(i + vec2(1.0, 0.0)), f.x), mix(lkH(i + vec2(0.0, 1.0)), lkH(i + vec2(1.0, 1.0)), f.x), f.y); }
// a sky picture, turned to the side of our sun and stretched so that its sun stands as high as ours (e: our height, height in the picture)
vec3 pic(sampler2D t, vec3 d, float rot, vec2 e, vec3 k, vec3 up, vec3 lo){
  float el = asin(clamp(d.y, 0.0, 1.0)), v = el < e.x ? el * e.y / e.x : e.y + (el - e.x) * (1.5708 - e.y) / (1.5708 - e.x);
  return texture2D(t, vec2(atan(d.z, d.x) * 0.15915494 + 0.5 + rot, v * 0.31830989 + 0.5)).rgb * k * mix(lo, up, smoothstep(0.0, 0.6, d.y));
}
void main(){
  vec3 d = normalize(vDir); float y = max(d.y, 0.0); vec3 hz = texture2D(tHz, vec2(atan(d.z, d.x) * 0.15915494 + 0.5, 0.5)).rgb + fogSun * pow(max(dot(d, sunDir), 0.0), 9.0); float hi = 1.0 - exp(-y * 5.2);
  vec3 c = mix(nA > 0.5 ? mix(hz, zA, hi) : pic(tA, d, rA, eA, kA, upA, loA), nB > 0.5 ? mix(hz, zB, hi) : pic(tB, d, rB, eB, kB, upB, loB), mixT);
  c = mix(c, max(c, hz), 0.8 * exp(-y * 7.0)); c = mix(hz, c, smoothstep(0.0, 0.075, d.y)); float clear = 1.0; // clouds far away drown in the bright air above the horizon
  if (lkC.x > 0.01 && d.y > 0.0) { // drifting clouds of the night, lit from below by the town and from above by the moon
    vec2 p = d.xz / (d.y + 0.16) * 0.9 + vec2(lkT * 0.004, lkT * 0.0016); float n = lkN(p) * 0.5 + lkN(p * 2.3 + 7.1) * 0.27 + lkN(p * 5.1 + 3.7) * 0.15; n += lkQ > 0.5 ? lkN(p * 11.0 + 1.9) * 0.08 : 0.04;
    float cov = smoothstep(1.0 - lkC.x, 1.0 - lkC.x + 0.3, n) * smoothstep(0.02, 0.2, d.y);
    vec3 cc = (hz * 0.55 + glow * 0.5) * lkC.y * (0.65 + 0.7 * n) + vec3(0.5, 0.62, 0.95) * moonVis * (0.012 + 0.09 * pow(max(dot(d, moonDir), 0.0), 14.0)) * (1.2 - n);
    c = mix(c, cc, cov * 0.8 * lkC.z); clear = 1.0 - cov * lkC.z;
  }
  if (lkG.x > 0.0) { vec2 p = d.xz / (max(d.y, 0.0) + 0.2) * 1.3 + vec2(lkT * 0.02, lkT * 0.011); float n = lkN(p) * 0.55 + lkN(p * 2.7 + 5.0) * 0.3 + lkN(p * 6.1) * 0.15; c = mix(c, hz * (0.62 + 0.62 * n) * mix(1.0, 0.8, y), lkG.x); }
  if (noSun > 0.5) { c = mix(vec3(dot(c, vec3(0.3, 0.6, 0.1))) * vec3(0.97, 1.0, 1.05), c, 0.5); gl_FragColor = vec4(mix(c, below, smoothstep(0.02, -0.02, d.y)), 1.0); return; } // for the light map: below the horizon there is ground; the eye takes part of the blue out of the shade
  float over = smoothstep(-0.003, 0.004, d.y), mu = max(dot(d, sunDir), 0.0), mm = max(dot(d, moonDir), 0.0);
  c += sunCol * (smoothstep(0.99996, 0.999985, mu) * 700.0 + pow(mu, 2200.0) * 9.0 + pow(mu, 260.0) * 0.9 + pow(mu, 16.0) * 0.16 * lkG.y) * sunVis * over;
  if (moonVis > 0.0) {
    if (mm > 0.9998) { vec3 u = normalize(cross(vec3(0.0, 1.0, 0.0), moonDir)), v = cross(moonDir, u); vec2 q = vec2(dot(d, u), dot(d, v)) / 0.0098; float m = lkN(q * 2.1 + 4.0) * 0.6 + lkN(q * 4.7 + 1.0) * 0.4; c = mix(c, mix(vec3(1.0, 0.72, 0.42), vec3(1.0, 0.97, 0.9), smoothstep(0.05, 0.4, moonDir.y)) * (1.25 - 0.7 * smoothstep(0.38, 0.72, m)), (1.0 - smoothstep(0.9, 1.0, length(q))) * moonVis * over); }
    c += vec3(0.62, 0.74, 1.0) * (pow(mm, 1500.0) * 0.13 + pow(mm, 90.0) * 0.012) * moonVis * over;
  }
  if (lkG.z > 0.01 && d.y > 0.0) {
    vec3 sp = d * 240.0, ip = floor(sp), fp = fract(sp) - 0.5; float h = lkH(ip.xy + ip.z * 37.17);
    if (h > 0.985) { vec2 j = vec2(lkH(ip.yz + 1.3), lkH(ip.zx + 2.9)) - 0.5; vec3 o = fp - vec3(j * 0.5, 0.0); float tw = 0.7 + 0.3 * sin(lkT * 2.3 + h * 470.0);
      c += mix(vec3(0.72, 0.82, 1.0), vec3(1.0, 0.86, 0.7), fract(h * 91.0)) * exp(-dot(o, o) * 42.0) * tw * (0.2 + (h - 0.985) * 60.0) * 0.12 * lkG.z * smoothstep(0.06, 0.45, d.y) * clear; }
  }
  gl_FragColor = vec4(c, 1.0);
}`;

const lumOf = (c) => c[0] * 0.2126 + c[1] * 0.7152 + c[2] * 0.0722, V3 = THREE.Vector3;

export class Sky {
  constructor(engine, assets) {
    this.engine = engine; this.assets = assets;
    this.hour = 16.8; this.timeScale = 1 / 60; // game hours per real second (1 real minute = 1 game hour)
    this.tex = new Map(); this.loading = new Map(); this.meta = null; this.envTimer = 0; this.lastEnvKey = -1;
    this.sunDir = new V3(0, 1, 0); this.moonDir = new V3(0.5, 0.4, 0.7).normalize(); this.lightDir = new V3(0, -1, 0); this._d = new V3();
    this.sunColor = new THREE.Color(1, 1, 1); this.fogColor = new THREE.Color(0.6, 0.7, 0.8); this.mean = new THREE.Color(0.5, 0.6, 0.8); this.below = new THREE.Color(0.1, 0.1, 0.1); this.envBelow = new THREE.Color(0.1, 0.1, 0.1);
    // night 0..1, lum: brightness of the sky (noon ~0.9), lamps 0..1, sunUp: the shadow lights are the sun (else the moon)
    this.night = 0; this.lum = 1; this.lamps = 0; this.sunUp = true; this.exposure = 1; this.sunIntensity = 1; this.adapt = 1; this._c = [0, 0, 0]; this.weather = 0; this.cut = this.dusk = 0; // weather 0..1: grey rain sky
    this.strip = new Uint16Array(BINS * 4); this.horizon = new THREE.DataTexture(this.strip, BINS, 1, THREE.RGBAFormat, THREE.HalfFloatType); this.horizon.wrapS = THREE.RepeatWrapping; this.horizon.minFilter = this.horizon.magFilter = THREE.LinearFilter; this.horizon.needsUpdate = true;
  }

  async init() {
    this.meta = this.assets.json('sky/sky_meta.json');
    for (const k of KEYS) { const m = k.n && this.meta[k.n]; if (!m) continue; k.m = m; k.L = lumOf(m.mean); k.phi = Math.atan2(m.sunDir[2], m.sunDir[0]); k.el = m.sun && m.elevDeg > 1 ? (m.elevDeg * Math.PI) / 180 : 0; }
    const v = (a = 0, b = 0, c = 0) => ({ value: new V3(a, b, c) }), f = (x) => ({ value: x }), v2 = () => ({ value: new THREE.Vector2(0.8, 0.8) });
    const U = (this.uniforms = { tA: f(null), tB: f(null), tHz: f(this.horizon), kA: v(), kB: v(), upA: v(1, 1, 1), upB: v(1, 1, 1), loA: v(1, 1, 1), loB: v(1, 1, 1), eA: v2(), eB: v2(), rA: f(0), rB: f(0), nA: f(0), nB: f(0), mixT: f(0), noSun: f(0),
      sunDir: f(this.sunDir), sunCol: f(new THREE.Color(1, 1, 1)), sunVis: f(1), moonDir: f(this.moonDir), moonVis: f(0), below: f(this.below), zA: v(...NIGHT.zen), zB: v(...NIGHT.zen), glow: v(), fogSun: v(), lkG: v(), lkC: v(0, 1, 0), lkQ: f(1), lkT: f(0) });
    const mat = new THREE.ShaderMaterial({ uniforms: U, vertexShader: VERT, fragmentShader: FRAG, side: 1, depthWrite: false, depthTest: true, fog: false, toneMapped: false });
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(3e3, 48, 24), mat); this.dome.frustumCulled = false; this.dome.hwOrd = 9; this.engine.scene.add(this.dome);
    this.envMat = new THREE.ShaderMaterial({ uniforms: { ...U, noSun: f(1) }, vertexShader: VERT.replace(' gl_Position.z = gl_Position.w;', ''), fragmentShader: FRAG, side: 1, depthWrite: false, depthTest: false });
    this.envScene = new THREE.Scene(); this.envScene.add(new THREE.Mesh(new THREE.SphereGeometry(100, 32, 16), this.envMat)); this.pmrem = new THREE.PMREMGenerator(this.engine.renderer);
    this.buildCSM(); await this.ensureTex(this.keyIndex(this.hour), true); this.update(0, true);
  }

  // Sun and moon shadows for the first few hundred metres. Beyond that the sun map of world/citylight.js takes over, so three cascades are enough.
  buildCSM() {
    const e = this.engine, q = e.q; if (this.csm) { this.csm.remove(); this.csm.dispose(); this.csm.lights.forEach((l) => l.dispose()); }
    const far = this.reach(q.reach);
    const C = (this.csm = new CSM({ maxFar: far, cascades: Math.min(q.cascades, 3), mode: 'practical', parent: e.scene, shadowMapSize: Math.min(2048, q.shadowSize), lightDirection: this.lightDir.clone(), camera: e.camera, lightIntensity: 3, lightNear: 1, lightFar: 1100, lightMargin: 240, shadowBias: -3e-5 }));
    gate.suns = C.lights.length; C.fade = true; C.lambda = q.cascades < 3 ? 0.78 : 0.62; C.updateFrustums(); for (const l of C.lights) l.castShadow = true; this.shadowLook(30); this.shadowSet(q.shadowSize, q.reach); if (this.onCSM) this.onCSM(C);
  }
  // soft long shadows from a low sun, crisp ones at noon; far cascades have bigger texels and need more distance from the surface. How much: the filter looks
  // `radius` + 1 texels to the side, and there a surface that the sun only grazes lies (radius + 1) * texel * sin(angle to the sun) nearer to the light. With less
  // distance than that flat ground shades itself in stripes (phones, with their big texels, had them on every pavement and all over the beach).
  shadowLook(elev) { const L = this.csm.lights, soft = 1.25 + 1.7 * (1 - smooth(3, 32, elev)); for (let i = 0; i < L.length; i++) { const s = L[i].shadow, c = s.camera, t = (c.right - c.left) / s.mapSize.x; s.radius = i ? 1 + (soft - 1) * 0.6 : soft; if (this.engine.q.hwPh) s.radius = Math.min(s.radius, 1.9); s.normalBias = Math.max(0.018 + 0.36 * t, 0.85 * (s.radius + 1) * t * Math.cos((Math.max(3, elev) * Math.PI) / 180) - 0.02); } }

  reach(share = 1) { const q = this.engine.q; return (q.hwPh && q.cascades < 2 ? 50 : q.cascades < 3 ? 160 : 280) * share; } // (one map alone: near and crisp, farther away the sun map does it)
  // sharper or cheaper shadows while the game runs (core/autotune.js): only buffers and numbers change, no shader. The far cascades give way first.
  shadowSet(size, share) {
    const C = this.csm, far = this.reach(share), z = { 4096: [4096, 4096, 2048], 3072: [4096, 2048, 2048], 1536: [2048, 1536, 1024], 1024: C.lights.length > 2 ? [1536, 1024, 1024] : [1024, 1024], 768: [1024, 768] }[size] || [size, size, size]; let moved = false;
    for (let i = 0; i < C.lights.length; i++) { const m = C.lights[i].shadow.mapSize; if (m.x !== z[i]) { m.set(z[i], z[i]); moved = true; } } if (Math.abs(far - C.maxFar) > 0.5) { C.maxFar = far; moved = true; }
    if (moved) { C.updateFrustums(); this.shadowLook(this.sunUp ? this.elev : 25); for (const l of C.lights) l.shadow.needsUpdate = true; }
  }
  // Which cascades are drawn again in this frame? The near one always; the others take turns, unless the camera has turned or moved on since.
  shadowTurns(camera) {
    const L = this.csm.lights, n = L.length, rate = this.engine.q.shadowRate | 0, f = (this.turn = ((this.turn || 0) + 1) & 1023), e = camera.matrixWorld.elements; let extra = 1;
    for (let i = 0; i < n; i++) {
      const s = L[i].shadow, c = s.camera; L[i].hwTx = i && s.mapSize.x ? (1.5 * (c.right - c.left)) / s.mapSize.x : 0; const every = i === 0 ? 1 : i < n - 1 ? (rate ? 2 : 1) : [2, 4, 8][rate], w = s.seen || (s.seen = new Float64Array(6)), r = c.right - c.left;
      let go = i === 0 || !s.map || s.needsUpdate || every === 1 || f % every === (i < n - 1 ? 0 : 1); if (!go && extra && (e[8] * w[0] + e[9] * w[1] + e[10] * w[2] < 0.9945 || Math.hypot(e[12] - w[3], e[13] - w[4], e[14] - w[5]) > r * 0.03)) { go = true; extra = 0; }
      s.autoUpdate = go; if (go) { w[0] = e[8]; w[1] = e[9]; w[2] = e[10]; w[3] = e[12]; w[4] = e[13]; w[5] = e[14]; }
    }
  }

  setupMaterial(m) { this.csm.setupMaterial(m); }
  keyIndex(h) { let i = 0; while (i < KEYS.length - 2 && KEYS[i + 1].h <= h) i++; return i; }
  sunAz(h) { return sunSide(h); }

  // pictures for this part of the day and the next one. `first`: only wait for what is seen now
  async ensureTex(i, first) {
    const names = (n) => [...new Set(KEYS.slice(i, i + n).map((k) => k.n).filter(Boolean))], few = hwLean() && !this.assets.live, need = names(few ? 2 : 4), now = names(2); this.few = few; // phones fetch the skies of the hours to come when the game has started
    const load = (n) => { let p = this.loading.get(n); if (!p) { p = fetchOne(n).finally(() => this.loading.delete(n)); this.loading.set(n, p); } return p; }, fetchOne = async (n) => {
      if (this.tex.get(n)) return; this.tex.set(n, null); const t = await this.assets.texture('sky/' + n + '.jpg', { srgb: true, repeat: false, flip: true, aniso: false });
      t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; t.wrapS = THREE.RepeatWrapping; t.wrapT = THREE.ClampToEdgeWrapping; t.needsUpdate = true; await this.assets.squeeze(t, false); this.tex.set(n, t); this.lastEnvKey = -1;
    };
    for (const n of now) await load(n); const rest = (async () => { for (const n of need) await load(n); })().catch(() => {}); if (!first) await rest;
    for (const [n, t] of this.tex) if (t && !need.includes(n)) { t.dispose(); this.tex.delete(n); this.assets.textures.delete('sky/' + n + '.jpg|s'); }
  }

  // one picture (or the night) into the shader and into the horizon strip
  _side(K, s, lum, elev, phi) {
    const U = this.uniforms, m = K.m, Z = U['z' + s].value; if (!K.n) { U['n' + s].value = 1; Z.fromArray(NIGHT.zen); return null; }
    if (!this.tex.get(K.n)) { const q = lum / K.L; U['n' + s].value = 1; Z.set(m.mean[0] * q * 0.62 * K.up[0], m.mean[1] * q * 0.78 * K.up[1], m.mean[2] * q * K.up[2]); U['k' + s].value.setScalar(q * m.scale); return m; } // not here yet: a plain sky in its colours
    U['n' + s].value = 0; const k = (m.scale * lum) / K.L; U['t' + s].value = this.tex.get(K.n); U['k' + s].value.set(k, k, k); U['up' + s].value.fromArray(K.up); U['lo' + s].value.fromArray(K.lo);
    U['r' + s].value = (K.phi - phi) / (2 * Math.PI); const e = K.el || 0.7, o = K.el ? clamp((elev * Math.PI) / 180, K.el * 0.45, Math.min(1.45, K.el * 2.4)) : 0.7; U['e' + s].value.set(o, e); return m;
  }

  update(dt, force = false) {
    this.hour = (this.hour + dt * this.timeScale + 24) % 24; const h = this.hour, i = this.keyIndex(h), A = KEYS[i], B = KEYS[i + 1], t = smooth(0, 1, (h - A.h) / (B.h - A.h)), U = this.uniforms, missing = (A.n && !this.tex.get(A.n)) || (B.n && !this.tex.get(B.n));
    if (this.lastTexKey !== i || (this.few && this.assets.live)) { this.lastTexKey = i; this.ensureTex(i); }
    const elev = sunHeight(h), az = (sunSide(h) * Math.PI) / 180, er = (elev * Math.PI) / 180, wet = this.weather; this.elev = elev; this.sunDir.set(Math.sin(az) * Math.cos(er), Math.sin(er), -Math.cos(az) * Math.cos(er)).normalize();
    const lum = (this.lum = skyBrightness(elev) * (1 + 0.25 * wet)), night = (this.night = nightness(elev)); this.dusk = Math.max(lampLevel(elev), wet * 0.0); this.lamps = this.dusk * (1 - this.cut); // cut 0..1: a power cut (features/events/moods.js); cars keep their light (dusk)
    const I = sunLight(elev, this._c) * (1 - 0.93 * wet), c = this._c; this.sunIntensity = I; this.sunColor.setRGB(c[0], c[1], c[2]); this.sunUp = elev > -1.6;
    moonAt(h, this._c); this.moonDir.set(this._c[0], this._c[1], this._c[2]).normalize(); const moon = night * smooth(-0.02, 0.12, this.moonDir.y) * (1 - wet); U.moonVis.value = moon;
    U.sunCol.value.copy(this.sunColor).multiplyScalar(Math.pow(I / 15.5, 0.7)); U.sunVis.value = smooth(-1.2, 0.4, elev) * (1 - wet); U.mixT.value = t;

    // pictures, and from the same numbers the colours of the horizon all around (haze) and of the sky as a whole
    const phi = Math.atan2(this.sunDir.z, this.sunDir.x), a = this._side(A, 'A', lum, elev, phi), b = this._side(B, 'B', lum, elev, phi), cam = this.engine.camera.position, dx = CITY[0] - cam.x, dz = CITY[1] - cam.z, away = Math.hypot(dx, dz) || 1, one = smooth(250, 1400, away), G = NIGHT.glow, H = NIGHT.hor, gk = this.lamps * (1 - 0.45 * smooth(150, 900, cam.y)) * (1 + 0.8 * wet);
    if (force || (this.stripT = (this.stripT || 0) - dt) <= 0) {
      this.stripT = 0.1; const W = [0.84, 0.9, 0.96], S = this.strip, half = THREE.DataUtils.toHalfFloat, ra = U.rA.value, rb = U.rB.value, ka = a ? U.kA.value.x / a.scale : 0, kb = b ? U.kB.value.x / b.scale : 0; let fr = 0, fg = 0, fb = 0;
      const at = (m, u, q) => { const x = (((u % 1) + 1) % 1) * BINS - 0.5, x0 = Math.floor(x), f = x - x0; return m.strip[((x0 + BINS) % BINS) * 3 + q] * (1 - f) + m.strip[((x0 + 1 + BINS) % BINS) * 3 + q] * f; };
      for (let q = 0; q < BINS; q++) {
        const u = (q + 0.5) / BINS, p = (u - 0.5) * 2 * Math.PI, side = Math.max(0, (Math.cos(p) * dx + Math.sin(p) * dz) / away), g = gk * (0.5 * (1 - one) + one * (0.12 + 0.88 * side * side * side) * (1 - 0.6 * smooth(1500, 5000, away)));
        for (let e = 0; e < 3; e++) { const n = H[e] + G[e] * g, va = a ? at(a, u + ra, e) * ka * (A.air || A.lo)[e] : n, vb = b ? at(b, u + rb, e) * kb * (B.air || B.lo)[e] : n; let v = va + (vb - va) * t; if (wet) v += (lum * W[e] * (1 - night) + n * night - v) * wet; S[q * 4 + e] = half(v); if (e === 0) fr += v; else if (e === 1) fg += v; else fb += v; }
        S[q * 4 + 3] = 15360;
      }
      this.horizon.needsUpdate = true; this.fogColor.setRGB(fr / BINS, fg / BINS, fb / BINS); U.glow.value.set(G[0] * gk, G[1] * gk, G[2] * gk); const M = NIGHT.mean, m = this.mean;
      const col = (K, m0, e) => (m0 ? (m0.mean[e] / K.L) * lum * lerp(K.lo[e], K.up[e], 0.55) : M[e] + G[e] * gk * 0.12); m.setRGB(...[0, 1, 2].map((e) => lerp(lerp(col(A, a, e), col(B, b, e), t), lum * W[e], wet)));
    }
    const s = (I * Math.max(0, this.sunDir.y) * 0.16) / Math.PI, m = this.mean; this.below.setRGB(m.r * 0.2 + s * this.sunColor.r, m.g * 0.19 + s * this.sunColor.g * 0.95, m.b * 0.17 + s * this.sunColor.b * 0.86);

    // The shadow lights: sun, or the soft light of the moon. The direction moves in tiny steps, otherwise all shadow edges crawl in every frame.
    const D = this._d.copy(this.sunUp ? this.sunDir : this.moonDir).negate(); if (force || D.dot(this.lightDir) < 0.9999985) { this.lightDir.copy(D); this.csm.lightDirection.copy(D); this.shadowLook(this.sunUp ? elev : 25); }
    const mi = 0.13 * moon * smooth(0.55, 0.95, night); for (const l of this.csm.lights) if (this.sunUp) { l.color.copy(this.sunColor); l.intensity = Math.max(I, 1e-4); } else { l.color.setRGB(0.6, 0.74, 1); l.intensity = Math.max(mi, 1e-4); }

    // eye: more open in narrow streets and in the shade of buildings, as every camera does; quick to close, slow to open, never nervous
    const open = this.openAt ? this.openAt(cam) : 1, shade = this.shadeAt ? this.shadeAt(cam) : 0, want = 1 + 0.42 * (1 - smooth(0.08, 0.6, open)) * (1 - 0.2 * night) + 0.52 * shade * smooth(1, 5, I) * (1 - night); this.adapt = force ? want : this.adapt + (want - this.adapt) * (1 - Math.exp(-dt / (want < this.adapt ? 0.7 : 1.7)));
    this.exposure = exposure(elev, wet) * this.adapt; const L = this.engine.bloom && this.engine.bloom.luminanceMaterial; if (L) { L.threshold = 0.9 / this.exposure; L.smoothing = 0.27 / this.exposure; }

    this.envTimer -= dt; const key = Math.round(h * 20) + Math.round(wet * 8) * 1000;
    if (force || (this.envTimer <= 0 && key !== this.lastEnvKey && !missing)) {
      this.envTimer = hwPh() ? 6 : 1.5; this.lastEnvKey = key; if (this.envRT) this.envRT.dispose(); this.envRT = this.pmrem.fromScene(this.envScene, 0, 1, 500); this.engine.scene.environment = this.envRT.texture; this.envLum = lum; this.envBelow.copy(this.below);
    }
    this.engine.scene.environmentIntensity = clamp(lum / (this.envLum || lum), 0.5, 2);
  }

  frame(camera) { this.dome.position.copy(camera.position); this.csm.update(); this.shadowTurns(camera); }
}
export { KEYS };
