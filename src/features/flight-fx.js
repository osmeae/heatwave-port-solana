// Lights that can be seen from far away (runway, approach, navigation lights) and the white vapour behind the wing tips.
import * as THREE from 'three';

// All light dots of the game's aircraft and airfield share this one shader. A dot never gets smaller than a couple of pixels, so a runway
// is visible from kilometres away; dir = [x, y, z, n]: shines that way only (n = how narrow, 0 = all round).
const VS = `attribute vec3 lcol; attribute float lsize; attribute vec4 ldir; uniform float uScale; uniform float uK; varying vec3 vC;
void main(){ vec4 wp = modelMatrix * vec4(position, 1.0); vec4 mv = viewMatrix * wp; float d = max(-mv.z, 0.2); float s = lsize * uScale / d; float px = clamp(s, 2.3, 90.0);
  float a = 1.0; if (ldir.w > 0.0) a = pow(max(dot(normalize(cameraPosition - wp.xyz), normalize((modelMatrix * vec4(ldir.xyz, 0.0)).xyz)), 0.0), ldir.w);
  vC = lcol * uK * a * pow(min(1.0, s / px), 0.55) * smoothstep(4200.0, 1800.0, d); gl_PointSize = px * step(0.004, max(vC.r, max(vC.g, vC.b))); gl_Position = projectionMatrix * mv; gl_Position.z -= 0.0004 * gl_Position.w; }`;
const FS = `varying vec3 vC; void main(){ float r = length(gl_PointCoord - 0.5) * 2.0; float a = exp(-r * r * 5.5) * smoothstep(1.0, 0.7, r); gl_FragColor = vec4(vC * (a + 1.6 * smoothstep(0.42, 0.0, r)), 1.0); }`;
let mat0 = null;
export class Glow {
  // list of [x, y, z, r, g, b, size in metres, dir?]
  constructor(list) {
    const n = list.length, p = new Float32Array(n * 3), c = new Float32Array(n * 3), s = new Float32Array(n), d = new Float32Array(n * 4); list.forEach((l, i) => { p.set(l.slice(0, 3), i * 3); c.set(l.slice(3, 6), i * 3); s[i] = l[6]; if (l[7]) d.set(l[7], i * 4); });
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('lcol', new THREE.BufferAttribute(c, 3)); g.setAttribute('lsize', new THREE.BufferAttribute(s, 1)); g.setAttribute('ldir', new THREE.BufferAttribute(d, 4)); g.computeBoundingSphere();
    mat0 ||= new THREE.ShaderMaterial({ uniforms: { uScale: { value: 600 }, uK: { value: 1 } }, vertexShader: VS, fragmentShader: FS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false });
    this.mat = mat0.clone(); this.pts = new THREE.Points(g, this.mat); this.pts.renderOrder = 8; this.geo = g; this.col = g.attributes.lcol;
  }
  // k = brightness; call once per frame while visible
  set(engine, k) { this.mat.uniforms.uK.value = k; this.mat.uniforms.uScale.value = (engine.renderH * engine.camera.projectionMatrix.elements[5]) / 2; }
  colour(i, r, g, b) { const a = this.col.array; if (a[i * 3] === r && a[i * 3 + 1] === g && a[i * 3 + 2] === b) return; a[i * 3] = r; a[i * 3 + 1] = g; a[i * 3 + 2] = b; this.col.needsUpdate = true; }
}

// two ribbons that hang in the air behind the wing tips; strength 0..1 is stored per point
const N = 34;
export class Vapour {
  constructor(scene, mat, px = 0) { // px: never thinner than so many thousandths of its distance (the ribbons of the others must be seen from far away)
    this.px = px * 0.0013; const g = (this.geo = new THREE.BufferGeometry()); this.P = new Float32Array(N * 2 * 2 * 3); this.C = new Float32Array(N * 2 * 2 * 4).fill(1); g.setAttribute('position', new THREE.BufferAttribute(this.P, 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('color', new THREE.BufferAttribute(this.C, 4).setUsage(THREE.DynamicDrawUsage)); const I = [];
    for (let s = 0; s < 2; s++) for (let k = 0; k < N - 1; k++) { const a = (s * N + k) * 2; I.push(a, a + 1, a + 3, a, a + 3, a + 2); } g.setIndex(I); this.m = new THREE.Mesh(g, mat); this.m.frustumCulled = false; this.m.visible = false; this.m.renderOrder = 7; scene.add(this.m); this.pt = [0, 1].map(() => Array.from({ length: N }, () => ({ p: new THREE.Vector3(), a: 0 }))); this.t = 0; this.alive = 0; this.v = new THREE.Vector3(); this.w = new THREE.Vector3();
  }
  update(dt, tips, k, cam) {
    if (k > 0.01) this.alive = 2.2; else if (this.alive <= 0) { if (this.m.visible) this.m.visible = false; return; } this.alive -= dt; this.t += dt; const step = this.t > 0.045; if (step) this.t = 0;
    for (let s = 0; s < 2; s++) { const L = this.pt[s]; if (step || !this.m.visible) { const e = L.pop(); L.unshift(e); if (!this.m.visible) for (const q of L) { q.p.copy(tips[s]); q.a = 0; } } L[0].p.copy(tips[s]); L[0].a = k;
      for (let i = 0; i < N; i++) { const q = L[i], o = (s * N + i) * 2, f = 1 - i / (N - 1), nx = L[Math.min(N - 1, i + 1)].p, pv = L[Math.max(0, i - 1)].p; this.v.subVectors(pv, nx); this.w.subVectors(cam, q.p); this.v.cross(this.w); const far = this.px * this.w.length(), l = this.v.length() || 1, w = Math.max(0.035 + 0.16 * (1 - f), far) / l; for (let e = 0; e < 2; e++) { const j = (o + e) * 3, z = e ? w : -w; this.P[j] = q.p.x + this.v.x * z; this.P[j + 1] = q.p.y + this.v.y * z; this.P[j + 2] = q.p.z + this.v.z * z; this.C[(o + e) * 4 + 3] = q.a * f * f * 0.5; } } }
    this.geo.attributes.position.needsUpdate = this.geo.attributes.color.needsUpdate = true; this.m.visible = true;
  }
}
