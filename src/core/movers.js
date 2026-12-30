// Things that move by themselves (cars, people, boats, aircraft), as boxes with where they were in the last picture. core/temporal.js fetches what lies in
// such a box from there, so a car at 200 km/h stays as sharp as the houses. Filled once per frame by collect(), before the picture is drawn.
import * as THREE from 'three';
import { J } from '../entities/motion.js';

export const MOST = 96, SMALL = 160; // boxes at a time, first come first served
// Small things drawn by the dozen in one call (the far crowd, birds): only a place, no matrix. Without this a walker of twenty pixels fades into the street behind
// him. slide() is called by whoever places them, once per picture; a: any object that stays the same for this thing, x y z: its middle, hx hy hz: half size, upright
const S = { f: 1, n: 0, x: 0, y: 0, z: 0, list: Array.from({ length: SMALL }, () => new Float64Array(9)) };
export function slide(a, x, y, z, hx, hy, hz) {
  const w = a.hwW || (a.hwW = new Float64Array(4)); if (w[3] === S.f) return; const known = w[3] === S.f - 1, dx = x - w[0], dy = y - w[1], dz = z - w[2], d = dx * dx + dy * dy + dz * dz; w[0] = x; w[1] = y; w[2] = z; w[3] = S.f;
  if (!known || d < 1e-7 || d > 25 || S.n >= SMALL || (x - S.x) ** 2 + (y - S.y) ** 2 + (z - S.z) ** 2 > 32400) return; const L = S.list[S.n++]; L[0] = x; L[1] = y; L[2] = z; L[3] = dx; L[4] = dy; L[5] = dz; L[6] = hx; L[7] = hy; L[8] = hz;
}
const I = new Float64Array(16), Q = new Float64Array(16), D = new Float64Array(16);
// r = a * b (4x4, columns first, plain arrays); a moving thing's matrix is upside down in no way: the inverse of rotation + scale + place is worked out by three.js
const mul = (r, a, b) => { for (let c = 0; c < 16; c += 4) { const x = b[c], y = b[c + 1], z = b[c + 2], w = b[c + 3]; for (let k = 0; k < 4; k++) r[c + k] = a[k] * x + a[4 + k] * y + a[8 + k] * z + a[12 + k] * w; } return r; };
const _m = new THREE.Matrix4(), _b = new THREE.Box3(), _c = new THREE.Box3(), _k = new THREE.Matrix4();

export class Movers {
  constructor() {
    this.n = 0; this.frame = 1; this.list = []; for (let i = 0; i < MOST; i++) this.list.push({ o: null, m: new Float64Array(16), was: new Float64Array(16), c: [0, 0, 0], h: [1, 1, 1] }); this.count = 0;
    const g = (this.geometry = new THREE.InstancedBufferGeometry()), b = new THREE.BoxGeometry(2, 2, 2); g.setIndex(b.index); g.setAttribute('position', b.attributes.position);
    this.data = new THREE.InstancedInterleavedBuffer(new Float32Array((MOST + SMALL) * 24), 24); this.data.setUsage(THREE.DynamicDrawUsage); for (let i = 0; i < 6; i++) g.setAttribute('i' + i, new THREE.InterleavedBufferAttribute(this.data, 4, i * 4)); g.instanceCount = 0; g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e9);
  }
  // o: the thing (remembers where it was), its world matrix is up to date · c, h: middle and half size of its box in its own space
  add(o, cx, cy, cz, hx, hy, hz) {
    const e = o.matrixWorld.elements, f = this.frame; let w = o.hwWas; if (!w) { w = o.hwWas = { at: 0, m: new Float64Array(16), next: new Float64Array(16) }; }
    if (w.now === f) return; const known = w.now === f - 1; if (known) w.m.set(w.next); w.next.set(e); w.now = f; if (!known || this.count >= MOST) return; // seen for the first time: nothing to compare with
    let d = 0; for (let i = 0; i < 16; i++) d = Math.max(d, Math.abs(w.m[i] - e[i])); if (d < 1e-4 || d > 30) return; // stands still, or was put somewhere else
    const L = this.list[this.count++]; L.m.set(e); L.was.set(w.m); L.c[0] = cx; L.c[1] = cy; L.c[2] = cz; L.h[0] = hx; L.h[1] = hy; L.h[2] = hz;
  }
  // into the buffer: box as the camera sees it, and the way from there to the last screen
  write(T, V) {
    this.n = 0; if (T) {
      const A = this.data.array, C = T.now; mul(Q, T.proj, T.view); // world -> last screen
      for (let i = 0; i < this.count; i++) {
        const L = this.list[i], m = L.m, c = L.c, h = L.h, a = i * 24; mul(D, V, m); const x = D[0] * c[0] + D[4] * c[1] + D[8] * c[2] + D[12], y = D[1] * c[0] + D[5] * c[1] + D[9] * c[2] + D[13], z = D[2] * c[0] + D[6] * c[1] + D[10] * c[2] + D[14];
        A[a] = D[0] * h[0]; A[a + 1] = D[1] * h[0]; A[a + 2] = D[2] * h[0]; A[a + 3] = x; A[a + 4] = D[4] * h[1]; A[a + 5] = D[5] * h[1]; A[a + 6] = D[6] * h[1]; A[a + 7] = y; A[a + 8] = D[8] * h[2]; A[a + 9] = D[9] * h[2]; A[a + 10] = D[10] * h[2]; A[a + 11] = z;
        _m.fromArray(m).invert(); mul(I, _m.elements, C); mul(D, L.was, I); mul(I, Q, D); // camera now -> world -> the thing -> where it was -> last screen
        for (let k = 0; k < 4; k++) { A[a + 12 + k] = I[k * 4]; A[a + 16 + k] = I[k * 4 + 1]; A[a + 20 + k] = I[k * 4 + 3]; }
      }
      S.x = C[12]; S.y = C[13]; S.z = C[14]; if (S.n) mul(I, Q, C); // these only shift: the way to the last screen differs in its last column alone
      for (let i = 0; i < S.n; i++) {
        const L = S.list[i], a = (this.count + i) * 24, x = L[0], y = L[1], z = L[2]; for (let k = 0; k < 3; k++) { A[a + k] = V[k] * L[6]; A[a + 4 + k] = V[4 + k] * L[7]; A[a + 8 + k] = V[8 + k] * L[8]; A[a + 3 + k * 4] = V[k] * x + V[4 + k] * y + V[8 + k] * z + V[12 + k]; }
        for (let r = 0; r < 3; r++) { const q = r === 2 ? 3 : r, b = a + 12 + r * 4; A[b] = I[q]; A[b + 1] = I[4 + q]; A[b + 2] = I[8 + q]; A[b + 3] = I[12 + q] - Q[q] * L[3] - Q[4 + q] * L[4] - Q[8 + q] * L[5]; }
      }
      const n = (this.n = this.count + S.n); this.geometry.instanceCount = n; if (n) { this.data.clearUpdateRanges(); this.data.addUpdateRange(0, n * 24); this.data.needsUpdate = true; }
    }
  }
  keep() { this.count = 0; this.frame++; S.n = 0; S.f++; }
}

// the box around everything solid in a thing, in its own space (null: nothing solid in it)
function boxOf(o) {
  _b.makeEmpty(); const back = _k.copy(o.matrixWorld).invert(); o.traverse((k) => { if (!k.isMesh || k.isInstancedMesh || k.isSkinnedMesh || k.visible === false || k.material.transparent || k.material.isShaderMaterial || !k.geometry.attributes.position) return; const g = k.geometry; if (!g.boundingBox) g.computeBoundingBox(); if (!g.boundingBox.isEmpty()) _b.union(_c.copy(g.boundingBox).applyMatrix4(_m.multiplyMatrices(back, k.matrixWorld))); });
  if (_b.isEmpty()) return null; const a = _b.min, b = _b.max; return [(a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2, (b.x - a.x) / 2 + 0.05, (b.y - a.y) / 2 + 0.05, (b.z - a.z) / 2 + 0.05];
}

// A walking body bends: near the camera each limb gets a box of its own. [joint, next joint (or the one before, for ends), half as thick as, metres]
const LIMBS = [[J.pelvis, J.spine1, 0.2], [J.spine1, J.neck, 0.23], [J.head, J.neck, 0.16, 1], [J.lup, J.lfore, 0.09], [J.lfore, J.lhand, 0.075], [J.lhand, J.lfore, 0.1, 1], [J.rup, J.rfore, 0.09], [J.rfore, J.rhand, 0.075], [J.rhand, J.rfore, 0.1, 1], [J.lthigh, J.lcalf, 0.12], [J.lcalf, J.lfoot, 0.1], [J.lfoot, J.ltoe, 0.1], [J.rthigh, J.rcalf, 0.12], [J.rcalf, J.rfoot, 0.1], [J.rfoot, J.rtoe, 0.1]], _p = new THREE.Vector3();
function limbs(c) {
  const L = c.joints, out = []; for (const [a, b, r, end] of LIMBS) {
    const A = L[a], B = L[b]; if (!A || !B) continue; const q = 1 / Math.max(1e-6, A.matrixWorld.getMaxScaleOnAxis()); _p.setFromMatrixPosition(B.matrixWorld).applyMatrix4(_k.copy(A.matrixWorld).invert()); if (end) _p.multiplyScalar(-0.2 * q / Math.max(1e-6, _p.length()));
    out.push([A, _p.x / 2, _p.y / 2, _p.z / 2, Math.abs(_p.x) / 2 + r * q, Math.abs(_p.y) / 2 + r * q, Math.abs(_p.z) / 2 + r * q]);
  } return out;
}

// Who moves in this picture? View has just worked out all places (core/view.js)
export class Moving {
  constructor(view) { this.v = view; this.others = []; this.n = -1; }
  // the big things that are neither cars nor people: boats, aircraft, trains, rides
  look() {
    const S = this.v.scene, g = this.v.g, skip = new Set([this.v.field.root, g.world.group, g.player.c.root]); for (const v of g.vehicles.list) skip.add(v.group); this.others.length = 0; this.n = S.children.length;
    const look = (o, deep) => { if (skip.has(o) || o.hwChar || o.isLight || o.isCamera || o.isInstancedMesh || o.isPoints || o.isLine || !(o.isMesh || o.isGroup || o.type === 'Object3D') || o === g.sky.dome) return; this.others.push(o); if (deep && o.children.length > 1 && o.children.length < 80) for (const k of o.children) look(k, deep - 1); }; for (const o of S.children) look(o, 1);
  }
  collect(M) {
    const V = this.v, g = V.g, cx = V.x, cy = V.y, cz = V.z, p = g.player, own = p.vehicle, car = (v) => M.add(v.group, 0, v.T.H / 2 + 0.09, 0, v.T.W / 2 + 0.16, v.T.H / 2 + 0.02, v.T.L / 2 + 0.12);
    const body = (c) => { for (const q of c.hwLimbs || (c.hwLimbs = limbs(c))) M.add(q[0], q[1], q[2], q[3], q[4], q[5], q[6]); };
    if (own && own.group.parent && own.T) car(own); else if (p.c.root.parent) { if (!p.c.ragdoll) M.add(p.c.root, 0, 1, 0, 0.6, 0.98, 0.6); body(p.c); }
    for (const v of g.vehicles.list) { if (v === own || v.stowed || !v.T || !v.group.parent) continue; const q = v.group.position; if (Math.hypot(q.x - cx, q.y - cy, q.z - cz) < 260 && V.seesBall(q.x, q.y + 0.7, q.z, 3)) car(v); }
    for (const c of V.near) if (c !== p.c && c.root.parent) { if (!c.ragdoll) M.add(c.root, 0, 1, 0, 0.5, 0.98, 0.5); if (c.hwD < 14) body(c); }
    if (this.n !== V.scene.children.length || V.tick % 97 === 0) this.look();
    for (const o of this.others) { const e = o.matrixWorld.elements, w = o.hwAt || (o.hwAt = [0, 0, 0, 0, 0]); if (o.visible && !(o.hwSkip || o.hwHide) && (w[0] !== e[12] || w[1] !== e[13] || w[2] !== e[14] || w[3] !== e[8] || w[4] !== e[1])) { if (o.hwBox === undefined) o.hwBox = boxOf(o); const b = o.hwBox; if (b && Math.hypot(e[12] - cx, e[13] - cy, e[14] - cz) < 900) M.add(o, b[0], b[1], b[2], b[3], b[4], b[5]); } w[0] = e[12]; w[1] = e[13]; w[2] = e[14]; w[3] = e[8]; w[4] = e[1]; }
  }
}
