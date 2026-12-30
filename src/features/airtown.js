// The town from the air is full of cars: traffic streams along every avenue, car parks and kerbs are taken, and after dark the streets are strings of white and
// red lights. The real cars (game/traffic.js) only live near the player; seen from a plane everything beyond 200 m lay empty. These here are for the eye alone:
// one plain shape of 36 triangles for all of them, two draw calls, no physics, no thinking. They come in softly above the roofs and are gone before one can touch them.
import * as THREE from 'three';
import { HWX } from '../core/hooks.js';
import { ROADTYPES, MAP } from '../world/citygen.js';
import { rng, smooth } from '../core/utils.js';
import { CarPaint, pickPaint } from '../entities/carpaint.js';

const LOW = 26, HIGH = 50, NEAR = 175, FAR = 1300, CAP = 640, RUN = 420; // height at which they come in; how near to the player the real ones take over; how far one sees them; room for all, room for those that drive
const SHAPES = [['sedan', 1, 1, 1, 0.34], ['suv', 1.05, 1.2, 1.02, 0.24], ['hatch', 0.96, 1.05, 0.88, 0.16], ['van', 1.08, 1.5, 1.12, 0.1], ['taxi', 1, 1.02, 1.02, 0.09], ['coupe', 1.02, 0.86, 0.98, 0.07]]; // kind (its colours), width, height, length, share

// a car as a child would draw it, in the numbers of the car material (carbuild.js): colour, [rough, metal, kind, lamp]. u, v: a spot of the line picture without door gaps
function shape(kit) {
  const P = [], N = [], U = [], C = [], M = [], I = [], S = kit.lods[2].attributes; let best = 0, by = -1; for (let i = 0; i < S.position.count; i++) { const y = S.position.getY(i); if (y > by && Math.round(S.cMat.getZ(i) * 16) === 1) { by = y; best = i; } } const uv = [S.uv.getX(best), S.uv.getY(best)];
  const quad = (a, b, c, d, col, m, ao = 1) => { const n = new THREE.Vector3().crossVectors(new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]), new THREE.Vector3(d[0] - a[0], d[1] - a[1], d[2] - a[2])).normalize(), o = P.length / 3; for (const p of [a, b, c, d]) { P.push(...p); N.push(n.x, n.y, n.z); U.push(...uv); C.push(...col, ao); M.push(...m); } I.push(o, o + 1, o + 2, o, o + 2, o + 3); };
  // a block that gets narrower upwards: [half width, y, front, back] below and above
  const block = (a, b, col, m, top, tm = m) => { const k = (q, y) => [[q[0], y, q[3]], [q[0], y, q[2]], [-q[0], y, q[2]], [-q[0], y, q[3]]], A = k(a, a[1]), B = k(b, b[1]); quad(A[1], A[0], B[0], B[1], col, m); quad(A[3], A[2], B[2], B[3], col, m); quad(A[2], A[1], B[1], B[2], col, m); quad(A[0], A[3], B[3], B[0], col, m); if (top) quad(B[1], B[0], B[3], B[2], top, tm); };
  const paint = [0.36, 0, 1 / 16, 0], W = [1, 1, 1], G = [0.13, 0.15, 0.17], dark = [0.14, 0.14, 0.14];
  block([0.8, 0.02, 2.0, -2.0], [0.9, 0.36, 2.2, -2.2], dark, [0.9, 0, 0, 0]); block([0.92, 0.36, 2.28, -2.28], [0.86, 0.84, 2.16, -2.24], W, paint, W); block([0.82, 0.84, 0.98, -1.72], [0.6, 1.4, 0.18, -1.16], G, [0.1, 0, 0, 0], W, paint);
  for (const s of [1, -1]) { const l = (z, y0, y1, m, col, f) => quad([s * 0.62 - 0.17 * f, y0, z], [s * 0.62 + 0.17 * f, y0, z], [s * 0.62 + 0.17 * f, y1, z], [s * 0.62 - 0.17 * f, y1, z], col, m); l(2.3, 0.56, 0.7, [0.2, 0, 0, 8 / 16], [0.8, 0.82, 0.84], 1); l(-2.3, 0.6, 0.74, [0.3, 0, 0, 12 / 16], [0.42, 0.03, 0.03], -1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setAttribute('cCol', new THREE.Float32BufferAttribute(C, 4)); g.setAttribute('cMat', new THREE.Float32BufferAttribute(M, 4)); g.setIndex(I); return g;
}

class AirTown {
  constructor(g, kit) {
    this.g = g; const F = g.vehicles.fleet, r = rng(4711), G = shape(kit); this.t = 0; this.wait = 0; this.at = new THREE.Vector3(1e9, 0, 0); this.nr = this.ns = 0; this.lit = -1; this.on = []; this.still = [];
    this.A = ['iA', 'iB', 'iC', 'iD', 'iE'].map((k) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(CAP * 4), 4); a.setUsage(THREE.DynamicDrawUsage); G.setAttribute(k, a); return a; });
    const m = (this.mesh = new THREE.InstancedMesh(G, F.mats.car, CAP)); m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.userData = { kind: 'cars', sub: 'air' }; m.name = 'airtown'; m.hwOrd = 1; m.receiveShadow = true;
    const Q = F.fx.mesh.geometry, X = new THREE.BufferGeometry(); for (const k of ['position', 'normal', 'uv']) X.setAttribute(k, Q.attributes[k]); X.setIndex(Q.index); this.B = ['iFx', 'iFc'].map((k) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(CAP * 8), 4); a.setUsage(THREE.DynamicDrawUsage); X.setAttribute(k, a); return a; });
    const x = (this.fx = new THREE.InstancedMesh(X, F.fx.mat, CAP * 2)); x.instanceMatrix.setUsage(THREE.DynamicDrawUsage); x.renderOrder = 2; x.userData = { kind: 'cars', sub: 'air lights', treatAsOpaque: true };
    for (const q of [m, x]) { q.frustumCulled = false; q.matrixAutoUpdate = false; q.visible = false; q.castShadow = false; q.count = 0; F.root.add(q); }
    // what they look like: a stock of paints, shared
    this.looks = Array.from({ length: 64 }, () => { let q = r(), s = SHAPES[0]; for (const c of SHAPES) if ((q -= c[4]) <= 0) { s = c; break; } const p = new CarPaint(s[0], pickPaint(s[0])).refresh(); return { a: Float32Array.from(p.a), b: Float32Array.from(p.b), w: s[1], h: s[2], l: s[3], wear: Math.min(1, p.wear) }; });
    // streams: on every lane of every street a loop of cars with uneven gaps, in small packs as traffic lights make them
    this.run = []; for (const rd of g.world.city.roads) {
      const X0 = rd.axis === 'x', L = rd.a1 - rd.a0, big = rd.type === 'avenue'; if (!ROADTYPES[rd.type] || L < 300 || Math.min(rd.a0, rd.pos) < Math.min(MAP.x0, MAP.z0) - 60 || (X0 ? rd.pos < MAP.z0 : rd.pos < MAP.x0)) continue; const gap = big ? 88 : rd.type === 'drive' ? 64 : 190;
      for (const d of [1, -1]) for (const o of big ? [3.3, 6.7] : [1.8]) { const v = (big ? 14 : 10.5) * (0.94 + 0.12 * r()); let s = r() * gap, pack = 0; while (s < L - 12) { this.run.push({ x: X0, p: rd.pos + (X0 ? d : -d) * o, a0: rd.a0, L, s, v: v * d, sx: X0 ? d : 0, sz: X0 ? 0 : d, look: this.looks[Math.floor(r() * 64)], d: 0 }); pack = pack ? pack - 1 : r() < 0.4 ? 2 : 0; s += pack ? 9 + 8 * r() : gap * (0.5 + 1.1 * r()); } }
    }
  }
  spot(q) { let s = (q.s + q.v * this.t) % q.L; if (s < 0) s += q.L; return s; }
  // Twice a second: which of them are worth drawing. The nearest ones, as far out as there is room for; and the places where cars stand while no real one is there
  choose(c, lit) {
    this.at.copy(c); this.wait = 0.5; this.lit = lit; const P = this.g.player.renderPos, H = (this.rings ||= new Uint16Array(48)), far = FAR * this.g.engine.q.drawDist, w = far / 48, on = this.on; H.fill(0); on.length = 0;
    for (const q of this.run) { const s = this.spot(q), x = q.x ? q.a0 + s : q.p, z = q.x ? q.p : q.a0 + s; q.d = Math.hypot(x - c.x, z - c.z); if (q.d < far) H[Math.floor(q.d / w)]++; }
    let sum = 0, k = 0; while (k < 48 && sum + H[k] <= RUN) sum += H[k++]; this.reach = k * w; for (const q of this.run) if (q.d < this.reach) on.push(q);
    const S = this.still; S.length = 0; const T = this.g.traffic.parkedSpots; for (let i = 0; i < T.length && S.length < (CAP - RUN) * 2; i++) { const s = T[i]; if (s.used || s.army || s.hwY < -1 || (s.x - c.x) ** 2 + (s.z - c.z) ** 2 > 810000 || (s.x - P.x) ** 2 + (s.z - P.z) ** 2 < 9000) continue; S.push(s, this.looks[(i * 37) & 63]); }
    // what does not change from picture to picture
    let n = 0, m = 0; for (const q of on) this.look(n++, 0.02, q.sx, q.sz, q.look, lit, 1); this.nr = n; const kl = lit > 0.05;
    for (const q of on) if (kl) { this.light(m++, 2, 7, 13, q.sx, q.sz, 0, 0); this.light(m++, 4, 1, 1, q.sx, q.sz, 0.3, 0.0032); } else { this.light(m++, 0, 3.1, 6, q.sx, q.sz, 0.95, 2.3); }
    for (let i = 0; i < S.length; i += 2) { const s = S[i], y = s.hwY === undefined ? (s.lot ? 0.19 : 0.02) : s.hwY, sx = Math.sin(s.yaw), sz = Math.cos(s.yaw), M = this.mesh.instanceMatrix.array, o = n * 16; this.look(n, y, sx, sz, S[i + 1], 0, 0); M[o + 12] = s.x; M[o + 14] = s.z; n++; if (!kl) { this.light(m, 0, 3.1, 6, sx, sz, 0.95, 2.3); const X = this.fx.instanceMatrix.array, e = m * 16; X[e + 12] = s.x; X[e + 13] = y + 0.04; X[e + 14] = s.z; m++; } }
    this.n = n; this.m = m; const up = (b, z, c1) => { b.clearUpdateRanges(); b.addUpdateRange(0, c1 * z); b.needsUpdate = true; }; for (const b of this.A) up(b, 4, n); up(this.B[0], 4, m); this.mesh.count = n; this.fx.count = m;
  }
  look(n, y, sx, sz, q, lit, own) { // sx, sz: where its nose points
    const M = this.mesh.instanceMatrix.array, o = n * 16, i = n * 4, [A, B, C, D, E] = this.A; M[o] = sz * q.w; M[o + 1] = M[o + 3] = M[o + 4] = M[o + 6] = M[o + 7] = M[o + 9] = M[o + 11] = 0; M[o + 2] = -sx * q.w; M[o + 5] = q.h; M[o + 8] = sx * q.l; M[o + 10] = sz * q.l; M[o + 13] = y; M[o + 15] = 1;
    A.array.set(q.a, i); B.array.set(q.b, i); C.array[i] = lit; D.array[i] = lit; D.array[i + 1] = 0; D.array[i + 2] = own ? 0.16 + 1.3 * lit : 0; E.array[i + 1] = 0; E.array[i + 2] = q.wear; E.array[i + 3] = lit;
  }
  light(m, kind, w, l, sx, sz, f1, f2) { const X = this.fx.instanceMatrix.array, a = this.B[0].array, o = m * 16, i = m * 4; X[o] = sz * w; X[o + 1] = X[o + 3] = X[o + 4] = X[o + 6] = X[o + 7] = X[o + 9] = X[o + 11] = 0; X[o + 2] = -sx * w; X[o + 5] = 1; X[o + 8] = sx * l; X[o + 10] = sz * l; X[o + 13] = kind === 4 ? 0.72 : kind === 2 ? 0.1 : 0.06; X[o + 15] = 1; a[i] = kind; a[i + 1] = f1; a[i + 2] = f2; a[i + 3] = 0; }

  update(dt) {
    const g = this.g, cam = g.engine.camera.position, k = smooth(LOW, HIGH, cam.y); if (k < 0.02 || g.noDraw) { if (this.mesh.visible) this.mesh.visible = this.fx.visible = false; this.wait = 0; return; }
    const lit = g.sky.lamps; this.t += dt; if ((this.wait -= dt) <= 0 || Math.abs(lit - this.lit) > 0.1 || this.at.distanceToSquared(cam) > 8100) this.choose(cam, lit);
    const P = g.player.renderPos, M = this.mesh.instanceMatrix.array, E = this.A[4].array, X = this.fx.instanceMatrix.array, c = this.B[1].array, kl = this.lit > 0.05, per = kl ? 2 : 1, R = this.reach - 40, on = this.on;
    for (let n = 0; n < on.length; n++) {
      const q = on[n], s = this.spot(q), x = q.x ? q.a0 + s : q.p, z = q.x ? q.p : q.a0 + s, dx = x - cam.x, dz = z - cam.z, d = Math.sqrt(dx * dx + dz * dz), ex = x - P.x, ez = z - P.z, e = Math.sqrt(ex * ex + ez * ez), o = n * 16; M[o + 12] = x; M[o + 14] = z;
      const f = Math.max(0, Math.min(1, (e - NEAR) / 40, s / 25, (q.L - s) / 25, (R - d) / 60)) * k; E[n * 4] = f > 0.98 ? 1 : f; const j = n * per, a = j * 16, i = j * 4;
      if (!kl) { X[a + 12] = x; X[a + 14] = z; c[i] = 0.6 * f * Math.max(0, Math.min(1, (460 - d) / 100)); c[i + 1] = 0.12; c[i + 2] = c[i + 3] = 0; continue; }
      const h = f * this.lit, ahead = dx * q.sx + dz * q.sz < 0, u = ahead ? 2.3 : -2.3, b = i + 4; X[a + 12] = x + q.sx * 9; X[a + 14] = z + q.sz * 9; c[i] = 1.6 * h; c[i + 1] = 1.4 * h; c[i + 2] = 1.05 * h; c[i + 3] = 0.9 * h; X[a + 28] = x + q.sx * u; X[a + 30] = z + q.sz * u; c[b] = (ahead ? 3 : 2.6) * h; c[b + 1] = (ahead ? 2.75 : 0.1) * h; c[b + 2] = (ahead ? 2.3 : 0.06) * h; c[b + 3] = 0;
    }
    for (let n = this.nr; n < this.n; n++) E[n * 4] = k > 0.98 ? 1 : k; if (!kl) for (let m = this.nr; m < this.m; m++) { c[m * 4] = 0.6 * k; c[m * 4 + 1] = 0.12; c[m * 4 + 2] = c[m * 4 + 3] = 0; }
    const up = this.up ||= (b, z, c1) => { b.clearUpdateRanges(); b.addUpdateRange(0, c1 * z); b.needsUpdate = true; }; up(this.mesh.instanceMatrix, 16, this.n); up(this.A[4], 4, this.n); up(this.fx.instanceMatrix, 16, this.m); up(this.B[1], 4, this.m); this.mesh.visible = this.n > 0; this.fx.visible = this.m > 0;
  }
}

HWX.tick.push((g, dt) => {
  const T = HWX.airTown; if (T) return T.update(dt); if (T === null || g.engine.camera.position.y < LOW) return; // built when somebody is up there for the first time
  const v = g.vehicles.list.find((q) => q.model.kit && !q.model.kit.tank && q.model.kit.lods && q.model.kit.lods[2]); if (!v || !g.vehicles.fleet.fx) return; try { HWX.airTown = new AirTown(g, v.model.kit); } catch (e) { HWX.airTown = null; console.warn('[game] cars from the air:', e); }
});
