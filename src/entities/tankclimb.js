// Getting into a tank and out of it, by hand and foot.
// In: walk to a climbing iron, up the irons onto the deck, over the box on the turret's flank onto its roof, swing the hatch open, sit down on its rim and let
// yourself down; the lid falls shut. Out: the lid opens, press yourself up out of the hatch, step down to the edge of the hull and jump to the ground.
// How it works: plan() finds the quickest way that is free (the turret may be turned any way, a wall may stand beside the tank). The way is written down as a
// score: for both feet and both hands a list of holds (from when to when, where on the real surface, which way toes or fingers point) and a line for the hips.
// Every frame the hips are put on their line and arms and legs reach for their holds. What carries weight therefore never slides, on a slope or a rolling tank.
// All places are in the space of the hull: x left, y up from the road, z forward. Where the surfaces are: tankmodel.js.
import * as THREE from 'three';
import { GROUPS, membership } from '../world/physics.js';
import { HWX } from '../core/hooks.js';
import { clamp, lerp, smooth, damp, angWrap } from '../core/utils.js';
import { J, NB } from './motion.js';
import { G, H, X, begin, mix, mixHips, mixed, turn, turnNow, walk, shift, reach, toChild, turnJoint, commit, soles, mul } from './body.js';
import { Glide } from './entering.js';
import { RING, HATCH, RIM, IRONS, BOX, RAIL, SIDE, deckTop, roofTop } from './tankmodel.js';

const V = () => new THREE.Vector3(), _a = V(), _b = V(), _c = V(), _u = V(), UP = new THREE.Vector3(0, 1, 0), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _m = new THREE.Matrix4(), Q0 = { x: 0, y: 0, z: 0, w: 1 };
const LF = 0, RF = 1, LH = 2, RH = 3, SOLID = GROUPS.STATIC | GROUPS.CAR | GROUPS.PROP, DECK = 1.2, FALL = 11.5; // FALL: how fast a jump comes down, m/s2
const LEG = [[J.lthigh, J.lcalf, J.lfoot, J.ltoe], [J.rthigh, J.rcalf, J.rfoot, J.rtoe]], ARM = [[J.lclav, J.lup, J.lfore, J.lhand], [J.rclav, J.rup, J.rfore, J.rhand]];
const REST = [0.27, 0.03, 0.2]; // where an idle hand hangs, seen from the hips (outwards, up, forward)

// ---------- finding the way ----------
// outline of the turret from above, left half, [x, z] from the front to the back
const LINE = [[0.5, 1.72], [1.36, 0.86], [1.55, 0.4], [1.55, -1.5], [1.22, -2.06], [1.0, -2.62]];
const half = (z) => { if (z > LINE[0][1] || z < LINE[5][1]) return -1; for (let i = 0; i < 5; i++) if (z >= LINE[i + 1][1]) return lerp(LINE[i + 1][0], LINE[i][0], (z - LINE[i + 1][1]) / (LINE[i][1] - LINE[i + 1][1])); return -1; };

// shortest way from node 0 to every other node: free(a, b) says whether one can go straight. Returns [lengths, (k) => points]
function ways(N, free) {
  const n = N.length, D = new Array(n).fill(1e9), from = new Array(n).fill(-1), done = new Array(n).fill(false); D[0] = 0;
  for (;;) {
    let k = -1; for (let i = 0; i < n; i++) if (!done[i] && D[i] < 1e9 && (k < 0 || D[i] < D[k])) k = i; if (k < 0) break; done[k] = true;
    for (let i = 0; i < n; i++) { if (done[i]) continue; const d = D[k] + Math.hypot(N[i][0] - N[k][0], N[i][1] - N[k][1]); if (d < D[i] - 1e-6 && free(N[k], N[i])) { D[i] = d; from[i] = k; } }
  }
  return [D, (k) => { const P = []; for (; k >= 0; k = from[k]) P.unshift(N[k]); return P; }];
}

export class TankClimb {
  // out: false = getting in, true = getting out
  constructor(p, v, out = false) {
    this.p = p; this.v = v; this.c = p.c; this.out = out; this.tank = true; this.t = 0; this.w = 0; this.done = false; this.side = 1; this.k = out ? 1 : 0; // k: 0 = outside, 1 = inside (for the camera)
    const a = v.turret.yaw; this.cs = Math.cos(a); this.sn = Math.sin(a); this.L = [[], [], [], []]; this.B = []; this.E = []; this.at = [0, 0, 0, 0]; this.now = new Float64Array(9); this.rate = 1; this.fix = [0, 0, 0]; this.knee = [0.12, 0.5, 0.35];
    const G4 = v.group; G4.updateWorldMatrix(true, false); const e = G4.matrixWorld.elements; this.tilt = e[5]; _u.set(e[1], e[5], e[9]); this.up = [_u.x * 0.65, 0.35 + _u.y * 0.65, _u.z * 0.65]; const l = Math.hypot(...this.up); this.up = this.up.map((x) => x / l); // "upright" for the body, in hull space: more plumb than square to the deck
    this.hips = hipHeight(p.c); this.hot = !!(p.g.police && p.g.police.wanted > 0) || (v.health < 300);
    if (out) this.planOut(); else this.planIn();
  }

  // ---------- spaces ----------
  T(x, y, z) { return [x * this.cs + z * this.sn + RING[0], y + RING[1], -x * this.sn + z * this.cs + RING[2]]; } // turret -> hull
  D(x, z) { return [x * this.cs + z * this.sn, 0, -x * this.sn + z * this.cs]; } // the same for a direction
  U(x, z) { x -= RING[0]; z -= RING[2]; return [x * this.cs - z * this.sn, x * this.sn + z * this.cs]; } // hull -> turret, seen from above
  world(x, y, z, o = V()) { return this.v.group.localToWorld(o.set(x, y, z)); }

  // ---------- what is free ----------
  // under or inside the turret or the gun, seen from above
  under(x, z, m = 0.05) { const [a, b] = this.U(x, z), h = half(b); return (h > 0 && Math.abs(a) < h + m) || (Math.abs(a) < 0.24 + m && b > 1.2 && b < 6.45); }
  onDeck(a, b, m = 0.12) { const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.1) + 1; for (let i = 0; i <= n; i++) { const x = lerp(a[0], b[0], i / n), z = lerp(a[1], b[1], i / n); if (Math.abs(x) > 1.7 || z > 3.36 || z < -3.42 || this.under(x, z, m)) return false; } return true; }
  // the ground beside the tank, height in hull space; null = nobody can stand there
  ground(x, z, low = -0.35, high = 0.6) {
    const P = this.p.g.physics, w = this.world(x, 1.1, z, _a), y0 = w.y, h = P.ray(w.x, y0, w.z, 0, -1, 0, 1.4 - low, SOLID, undefined, this.v.body); if (!h || h.toi < 0.02 || h.ny < 0.6) return null; const y = 1.1 - h.toi; if (y < low || y > high) return null;
    this.cap ||= new P.R.Capsule(0.45, 0.26); const W = HWX.water, gy = y0 - h.toi; if (W && W.isWater && gy < -1.6 && W.isWater(w.x, w.z)) return null; return P.world.intersectionWithShape({ x: w.x, y: gy + 0.8, z: w.z }, Q0, this.cap, undefined, membership(0xffff, SOLID), undefined, this.v.body) ? null : y;
  }
  walkable(a, b) {
    // not through the hull …
    const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.15) + 1; for (let i = 1; i < n; i++) { const x = lerp(a[0], b[0], i / n), z = lerp(a[1], b[1], i / n); if (Math.abs(x) < 2.0 && Math.abs(z) < 3.74) return false; }
    // … nor through a wall or another car
    const P = this.p.g.physics, l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (l < 0.05) return true; for (const y of [0.55, 1.25]) { const s = this.world(a[0], y, a[1], _a), e = this.world(b[0], y, b[1], _b).sub(s), d = e.length(); if (P.ray(s.x, s.y, s.z, e.x / d, e.y / d, e.z / d, d, SOLID, undefined, this.v.body)) return false; } return true;
  }
  // corners one can walk round on the deck
  corners() { const N = []; for (const [x, z] of [[0.74, 1.92], [1.56, 1.06], [1.74, 0.46], [1.74, -1.6], [1.44, -2.2], [1.22, -2.82]]) for (const s of [1, -1]) { const q = this.T(s * x, 0, z); if (Math.abs(q[0]) < 1.69 && q[2] < 3.3 && q[2] > -3.4 && !this.under(q[0], q[2], 0.12)) N.push([q[0], q[2]]); } for (const s of [1, -1]) for (const z of [2.6, -3.1]) if (!this.under(s * 1.5, z)) N.push([s * 1.5, z]); return N; }
  // places on the turret's flank where one gets up: F = +1 left, -1 right. foot: where one stands on the deck in front of it
  gates() {
    const R = []; for (const [F, z] of [[1, -0.65], [-1, -0.92], [-1, -0.6]]) { const q = this.T(F * 1.61, 0, z), e = this.T(F * 1.76, 0, z); if (Math.abs(q[0]) < 1.715 && q[2] < 3 && q[2] > -3.35) R.push({ F, z, foot: [clamp(e[0], -1.69, 1.69), e[2]], tight: Math.abs(e[0]) > 1.69 }); } return R;
  }

  planIn() {
    const p = this.p, s = this.v.group.worldToLocal(V().copy(p.renderPos)), gates = this.gates(), corners = this.corners(); if (this.tilt < 0.62) { this.plan = null; return; } // on its side
    const over = Math.abs(s.x) < 1.76 && Math.abs(s.z) < 3.5; if (over && s.y > DECK) { this.planTop(s, gates, corners); return; }
    // on foot: every iron he can walk to
    const a = [s.x, s.z]; if (Math.abs(a[0]) < 2.02 && Math.abs(a[1]) < 3.76) { if (2.02 - Math.abs(a[0]) < 3.76 - Math.abs(a[1])) a[0] = 2.03 * (Math.sign(a[0]) || 1); else a[1] = 3.77 * (Math.sign(a[1]) || 1); }
    const N = [a, [2.25, 4.0], [-2.25, 4.0], [2.25, -4.0], [-2.25, -4.0]], K = []; for (const I of IRONS) { const x = I.x - I.fx * 0.47, z = I.z - I.fz * 0.47; if (this.under(x, z, 0.24)) continue; const y = this.ground(x, z); if (y === null) continue; K.push({ I, y, n: N.length }); N.push([x, z]); }
    const [D, path] = ways(N, (q, r) => this.walkable(q, r)); let best = null;
    for (const g of gates) {
      const M = [g.foot, ...corners, ...K.map((k) => [k.I.x + k.I.fx * 0.27, k.I.z + k.I.fz * 0.27])], [E, over2] = ways(M, (q, r) => this.onDeck(q, r, g.tight ? 0.01 : 0.12));
      K.forEach((k, i) => { if (!(D[k.n] < 60)) return; const I = k.I, straight = I.fx && I.fx * g.F * this.cs < -0.9 && Math.abs(I.z - g.foot[1]) < 0.42 && g.tight; const d = straight ? 0 : E[1 + corners.length + i]; if (!(d < 60)) return;
        const cost = D[k.n] / 4.3 + (straight ? 0 : 0.75 + d / 1.9) + (g.F < 0 ? 0.9 : 0) + (I.fx ? 0 : 0.1); if (!best || cost < best.cost) best = { cost, k, g, straight, deck: straight ? null : over2(1 + corners.length + i).reverse(), ground: path(k.n) }; });
    }
    if (!best) { this.plan = null; return; } this.plan = best; if (best.ground[0] === a) best.ground[0] = [s.x, s.z];
    const P = (best.ground = rounded(best.ground)), L = (this.gl = [0]); for (let i = 1; i < P.length; i++) L.push(L[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1])); this.len = L[L.length - 1]; const v0 = Math.hypot(p.vel.x, p.vel.z); this.fast = v0 > 3.6 || this.hot; this.sp = Math.max(v0, 1.2); this.top = clamp(Math.max(v0, 2.2 + this.len * 1.2), 2.6, this.fast ? 6 : 5.2); this.d = 0; this.walkT = this.len < 0.12 ? 0 : this.len / this.top + 0.12; this.y0 = this.v.group.worldToLocal(_a.copy(p.renderPos)).y; this.rate = this.fast ? 1.28 : this.len > 3.4 ? 1.12 : 1; this.h0 = p.heading; this.side = best.k.I.x < 0 ? -1 : 1;
  }
  // he stands on the tank already
  planTop(s, gates, corners) {
    const roof = s.y > RING[1] + 0.5, [a, b] = this.U(s.x, s.z); this.walkT = 0; this.len = 0; if (roof) { this.plan = { roof: [a, b] }; return; }
    let best = null; for (const g of gates) { const [E, path] = ways([[s.x, s.z], ...corners, g.foot], (q, r) => this.onDeck(q, r, 0.01)), k = corners.length + 1; if (E[k] < 60 && (!best || E[k] + (g.F < 0 ? 2 : 0) < best.d)) best = { d: E[k] + (g.F < 0 ? 2 : 0), g, deck: path(k) }; } this.plan = best || { roof: [clamp(a, -1, 1), clamp(b, -1.9, -0.9)] };
  }

  // out: over which flank, across the deck to which edge, down to which free spot
  planOut() {
    this.plan = null; if (this.tilt < 0.62) return; const gates = this.gates(), corners = this.corners(), sp = this.v.speed || 0, view = this.p.g.cam ? this.p.g.cam.yaw - this.v.yaw() : 0; let best = null; this.rate = this.p.g.deathT !== undefined ? 1.8 : Math.abs(sp) > 2.5 || this.v.health < 300 ? 1.5 : this.hot ? 1.2 : 1; // under arrest, rolling or burning: quicker
    for (const g of gates) {
      const zg = clamp(g.foot[1], -3.1, 3), J1 = []; for (const s of [1, -1]) for (const z of [zg < -1.5 && zg > -2.9 ? -1.42 : zg, 2.3, 1.2, 0.2, -0.8, -1.4, -3.05]) J1.push({ x: s * 1.67, z, nx: s, nz: 0 }); for (const x of [0.9, -0.9]) J1.push({ x, z: 3.32, nx: 0, nz: 1 }); for (const x of [1.5, -1.5]) J1.push({ x, z: -3.38, nx: 0, nz: -1 }); // (not off the tool boxes or the raised engine deck)
      const [E, path] = ways([g.foot, ...corners, ...J1.map((j) => [j.x, j.z])], (q, r) => this.onDeck(q, r, g.tight ? 0.01 : 0.12));
      J1.forEach((j, i) => {
        const k = 1 + corners.length + i, d = E[k]; if (!(d < 60)) return; const lx = j.x + j.nx * 1.3, lz = j.z + j.nz * 1.3; if (this.under(j.x + j.nx * 0.6, j.z + j.nz * 0.6, 0.2) || this.under(lx, lz, 0.25)) return; const n = this.D(g.F, 0), straight = Math.abs(j.x) > 1.6 && d < 0.3 && n[0] * j.nx > 0.85;
        const away = Math.cos(view - Math.atan2(j.nx, j.nz)); // the camera would have to look through the tank when he jumps towards it
        const cost = (straight ? 0 : 0.5 + d / 1.9) + (g.F < 0 ? 0.9 : 0) + (away < -0.5 ? 0.5 : 0) + (j.nz * sp > 1 ? 5 : 0); if (best && cost >= best.cost) return; const y = this.ground(lx, lz, -2.4, 0.9); if (y === null) return;
        const P = this.p.g.physics, a = this.world(j.x, 2.2, j.z, _a), b = this.world(lx, Math.max(y, 0) + 0.7, lz, _b).sub(a), l = b.length(); if (P.ray(a.x, a.y, a.z, b.x / l, b.y / l, b.z / l, l, SOLID, undefined, this.v.body)) return; best = { cost, g, j, y, straight, deck: path(k) };
      });
    }
    this.plan = best || { stay: true }; this.side = best ? Math.sign(best.j.nx) || 1 : 1; this.write();
  }

  // ---------- writing the score ----------
  // foot or hand i lets go at `from` and takes hold at `at`: p = place, d = direction of toes or fingers, n = away from the surface
  hold(i, from, at, p, d, n = [0, 1, 0], o = {}) { const L = this.L[i], q = L[L.length - 1]; if (q) q.b = Math.max(q.a, from); L.push({ a: at, b: 1e9, p, d, n, sp: 0, lift: i < 2 ? 0.1 : 0.06, back: 0, grip: 0, on: 1, knee: 0.25, out: 0.7, rim: 0, ...o }); }
  // in the air: seen from the hips (left, up, forward)
  loose(i, from, at, x, y, z, o = {}) { const s = i & 1 ? -1 : 1; this.hold(i, from, at, [s * x, y, z], i < 2 ? [s * 0.1, -0.55, 0.8] : [s * 0.1, -0.7, 0.7], i < 2 ? [0, 0.8, 0.55] : [s * 0.9, 0.2, 0], { sp: 1, on: 0, lift: 0, out: 0.3, ...o }); }
  // hips at time t: h above the point (x, y, z)
  // (on a slope he stands plumb, does not lean into the wall in front of him, and is square to the roof on his way through the hatch: sq = 1)
  body(t, q, h, yaw, lean, bend = 0, head = 0, sq = 0) {
    const L = this.B[this.B.length - 1], U = this.up; let x = U[0] * (1 - sq), y = lerp(U[1], 1, sq), z = U[2] * (1 - sq); if (this.wall) { const w = this.wall, k = Math.max(0, x * w[0] + z * w[2] - 0.02); x -= w[0] * k; z -= w[2] * k; } if (L) yaw = L[4] + angWrap(yaw - L[4]); this.B.push([t, q[0] + x * h, q[1] + y * h, q[2] + z * h, yaw, lean, bend, head, sq]);
  }
  call(t, f) { this.E.push([t, f]); }
  thud(t, vol = 0.14) { this.call(t, () => this.p.g.audio.play('footland', { pos: this.p.renderPos, vol })); }

  // where hands, feet and hips are right now, as the first holds
  open() {
    const c = this.c, W = _m.copy(this.v.group.matrixWorld).invert(), rig = c.rig; c.root.updateMatrixWorld(true); const e = c.root.matrixWorld.elements, hd = this.now[4] = this.local(Math.atan2(e[8], e[10]));
    for (let i = 0; i < 2; i++) { const b = c.joints[LEG[i][3]], q = _a.set(rig.ball[i][0], rig.ball[i][1], rig.ball[i][2]).multiplyScalar(1 / rig.armS).applyMatrix4(b.matrixWorld).applyMatrix4(W); c.joints[LEG[i][2]].getWorldPosition(_b).applyMatrix4(W); const x = q.x - _b.x, z = q.z - _b.z, l = Math.hypot(x, z) || 1; this.hold(i, 0, 0, [q.x, q.y, q.z], [x / l, 0, z / l], this.up, { knee: 0.1 }); }
    c.joints[0].getWorldPosition(_a).applyMatrix4(W); this.B.push([0, _a.x, _a.y, _a.z, hd, 0.05, 0, 0, 0]); for (const i of [LH, RH]) this.loose(i, 0, 0, REST[0], REST[1] - 0.05, 0.05); this.glide = new Glide(c, this.v.group); this.glideT = 0;
  }
  local(yaw) { const e = this.v.group.matrixWorld.elements; return angWrap(yaw - Math.atan2(e[8], e[10])); }

  // steps along a line on the tank. top(x, z): height there; first: the foot that goes first. Returns the time when both feet stand
  steps(P, top, t, first, end, speed = 2.1, h = 0.74, wall = false) { // wall: at the end he stands close in front of the turret
    const L = [0]; for (let i = 1; i < P.length; i++) L.push(L[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1])); const len = L[L.length - 1], n = Math.max(1, Math.round(len / 0.5)), dt = Math.max(0.2, len / n / speed), dir = (s) => { let i = 1; while (i < P.length - 1 && s > L[i]) i++; return Math.atan2(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]); }, on = (s) => { let i = 1; while (i < P.length - 1 && s > L[i]) i++; const k = clamp((s - L[i - 1]) / (L[i] - L[i - 1] || 1), 0, 1); return [lerp(P[i - 1][0], P[i][0], k), lerp(P[i - 1][1], P[i][1], k)]; };
    // on the narrow strip beside the turret feet and hips keep away from its side
    const aside = (q, d, lim) => { if (top !== deckTop) return q; const [a, b] = this.U(q[0], q[1]), h = half(b) + d; if (h < 0.2 || Math.abs(a) >= h || h - Math.abs(a) > 0.4) return q; const r = this.T((a < 0 ? -1 : 1) * h, 0, b); return [clamp(r[0], -lim, lim), clamp(r[2], -3.6, 3.5)]; };
    const put = (f, from, at, s, hd) => { const q = on(s), w = f ? -0.09 : 0.09, [x, z] = aside([q[0] + Math.cos(hd) * w + Math.sin(hd) * 0.05, q[1] - Math.sin(hd) * w + Math.cos(hd) * 0.05], 0.08, 1.69); this.hold(f, from, at, [x, top(x, z), z], [Math.sin(hd), 0, Math.cos(hd)], [0, 1, 0], { lift: 0.12 + Math.abs(top(x, z) - this.L[f][this.L[f].length - 1].p[1]), knee: top === deckTop ? 0 : 0.25 }); this.thud(at, 0.07); };
    let f = first; for (let i = 1; i <= n; i++) { const s = (len * i) / n, hd = i === n ? end : dir(s - 0.01), m = aside(on(s - (len / n) * 0.45), 0.2, 1.88); put(f, t + (i - 1) * dt, t + i * dt, s, hd); this.body(t + i * dt, [m[0], top(m[0], m[1]), m[1]], h, i === n ? lerp0(dir(s - 0.01), end, 0.5) : hd, 0.3, 0.1); f = 1 - f; }
    for (const i of [LH, RH]) this.loose(i, t, t + 0.2, REST[0], REST[1], REST[2]); t += n * dt; put(f, t, t + 0.2, len, end); const q = on(len), y = top(q[0], q[1]), b = wall ? 0.16 : 0; if (wall) for (const i of [LF, RF]) this.L[i][this.L[i].length - 1].knee = 1.1; this.body(t + 0.22, [q[0] - Math.sin(end) * b, y, q[1] - Math.cos(end) * b], wall ? 0.8 : h, end, 0.35, 0.1); return t + 0.22;
  }

  write() { if (this.out) this.writeOut(); else { this.writeIn(); const all = this.walkT + this.end / this.rate; if (all > 3.7) this.rate = Math.min(1.35, this.rate * (1 + (all - 3.7) * 0.2)); } this.bake(); } // (long ways are climbed a little faster)

  writeIn() {
    this.open(); const P = this.plan; if (P.k) this.wall = [P.k.I.fx, 0, P.k.I.fz]; let t = 0, side = 1, free = null; // side: from where he comes to the hatch, 1 = from the left, 0 = from behind
    if (P.k) { // up the irons
      const I = P.k.I, hd = Math.atan2(I.fx, I.fz), y0 = P.k.y, w = (a, s, y) => [I.x + I.fx * a + I.fz * s, y, I.z + I.fz * a - I.fx * s], d = [I.fx, 0, I.fz], R = I.rungs.filter((r) => r[0] > y0 + 0.2), A = P.straight && P.g.F < 0 ? RF : LF, B = 1 - A, s = (f) => (f ? -0.09 : 0.09), edge = deckTop(I.x + I.fx * 0.12, I.z + I.fz * 0.12);
      for (const [i, q, a, b] of [[LH, 0.23, 0, 0.2], [RH, -0.23, 0.04, 0.25]]) { const e = w(I.edge + 0.08, q, 0); this.hold(i, a, b, [e[0], deckTop(e[0], e[2]) + 0.005, e[2]], d); }
      const n = R.length, r1 = R[0], r2 = R[1]; if (n > 1) { this.hold(A, 0, 0.26, w(-r1[1] - 0.005, s(A), r1[0] + 0.012), d, undefined, { lift: 0.12, knee: 0.9 }); this.body(0.26, w(-0.44, s(A) * 0.3, y0), 0.84, hd, 0.28, 0.1, -0.2); this.hold(B, 0.26, 0.53, w(-r2[1] - 0.012, s(B), r2[0] + 0.012), d, undefined, { lift: 0.12, knee: 1.1 }); this.body(0.53, w(-0.43, s(A) * 0.5, r1[0]), 0.8, hd, 0.42, 0.15, -0.25); t = 0.53; this.thud(0.26); this.thud(0.53); }
      else { this.hold(A, 0, 0.26, w(-r1[1] - 0.005, s(A), r1[0] + 0.012), d, undefined, { lift: 0.12, knee: 0.9 }); this.body(0.26, w(-0.42, s(A) * 0.3, y0), 0.84, hd, 0.35, 0.1, -0.2); t = 0.26; this.thud(0.26); }
      const r = n > 1 ? r2 : r1, up = n > 1 ? A : B, on = n > 1 ? B : A; // `up` goes onto the deck next, `on` stands on the last rung
      if (P.straight) { // on over the box in one go
        const F = P.g.F, z = P.g.z, h2 = this.D(-F, 0), yaw = Math.atan2(h2[0], h2[2]), lat = (f) => (f ? -1 : 1) * F * 0.11, T = (x, y, q) => this.T(F * x, y, z + q), at = (x, q) => { const e = this.T(F * x, 0, z + q); e[1] = deckTop(e[0], e[2]); return e; };
        this.hold(up, t, t + 0.28, at(1.615, lat(up)), h2, undefined, { lift: 0.13, knee: 1 }); this.body(t + 0.28, w(-0.28, s(on) * 0.5, r[0]), 0.84, yaw, 0.7, 0.2, -0.2); this.thud(t + 0.28);
        const near = F > 0 ? LH : RH, far = near === LH ? RH : LH, rail = [T(RAIL[0], RAIL[1], 0.22), T(RAIL[0], RAIL[1], -0.24)]; // the hand towards the gun, the one towards the engine
        this.hold(near, t - 0.05, t + 0.2, T(1.5, 0.62, 0.1), h2); this.hold(far, t + 0.07, t + 0.4, rail[1], h2, undefined, { grip: 1 }); this.hold(near, t + 0.44, t + 0.64, rail[0], h2, undefined, { grip: 1 });
        this.hold(on, t + 0.28, t + 0.55, T(1.45, 0.62, z > -0.7 ? -0.12 : lat(on)), h2, undefined, { lift: 0.13, knee: 1 }); this.body(t + 0.55, [lerp(at(1.615, 0)[0], T(1.75, 0, 0)[0], 1), at(1.615, 0)[1], T(1.75, 0, 0)[2]], 0.83, yaw, 0.8, 0.25, -0.2); this.thud(t + 0.55);
        t = this.upRoof(t + 0.55, up, on, F, z, near, far); side = F > 0 ? 1 : 0; free = up;
      } else { // onto the deck, along it to the gate
        const Dk = P.deck, a = w(0.2, s(up), 0), b = w(0.24, s(on), 0); a[1] = deckTop(a[0], a[2]); b[1] = deckTop(b[0], b[2]); this.hold(up, t, t + 0.28, a, d, undefined, { lift: 0.13, knee: 1 }); this.body(t + 0.28, w(-0.27, s(on) * 0.5, r[0]), 0.84, hd, 0.75, 0.25, -0.2); this.thud(t + 0.28);
        this.hold(on, t + 0.28, t + 0.54, b, d, undefined, { lift: 0.16, knee: 0.8 }); this.body(t + 0.54, w(0.02, 0, edge), 0.66, hd, 0.85, 0.3); this.loose(LH, t + 0.04, t + 0.3, ...REST, { lift: 0.1 }); this.loose(RH, t + 0.14, t + 0.42, ...REST, { lift: 0.1 }); this.thud(t + 0.54); t += 0.54;
        t = this.toGate(t, P, up); [t, side, free] = this.upGate(t, P.g);
      }
    } else if (P.g) { if (P.deck.length > 1 && P.d > 0.25) t = this.toGate(t, P, LF); [t, side, free] = this.upGate(t, P.g); } else side = null;
    if (side === null) { const [a, b] = P.roof; side = a > 0.75 ? 1 : 0; t = this.onRoof(t, [a, b], side, LF); }
    else if (!side) t = this.onRoof(t, [-1.02, P.g.z], 0, free);
    this.wall = null; this.intoHatch(t, side);
  }
  toGate(t, P, first) { this.wall = null; const f = this.D(-P.g.F, 0); return this.steps(P.deck, deckTop, t, first, Math.atan2(f[0], f[2]), 2.1, 0.76, true); }
  // from the deck in front of a gate onto the roof; he stands with his face to the turret
  upGate(t, g) {
    this.wall = this.D(-g.F, 0); const F = g.F, z = g.z, h2 = this.D(-F, 0), yaw = Math.atan2(h2[0], h2[2]), T = (x, y, q) => this.T(F * x, y, z + q), near = F > 0 ? LH : RH, far = near === LH ? RH : LH, on = F > 0 ? RF : LF, up = 1 - on;
    this.hold(far, t - 0.05, t + 0.2, T(RAIL[0], RAIL[1], -0.24), h2, undefined, { grip: 1 }); this.hold(near, t, t + 0.24, T(RAIL[0], RAIL[1], 0.22), h2, undefined, { grip: 1 }); const q = T(1.86, 0, 0); this.hold(on, t + 0.06, t + 0.33, T(1.45, 0.62, z > -0.7 ? -0.12 : -0.08), h2, undefined, { lift: 0.13, knee: 1 }); this.body(t + 0.33, [q[0], deckTop(q[0], q[2]), q[2]], 0.8, yaw, 0.75, 0.25, -0.2); this.thud(t + 0.33);
    return [this.upRoof(t + 0.33, up, on, F, z, near, far), F > 0 ? 1 : 0, up];
  }
  // one foot on the box: onto the roof
  upRoof(t, up, on, F, z, near, far) {
    const h2 = this.D(-F, 0), yaw = Math.atan2(h2[0], h2[2]), T = (x, y, q) => this.T(F * x, y, z + q), lat = (f) => (f ? -1 : 1) * F * 0.12, c = F > 0 ? HATCH[2] - z : 0, y = roofTop(z); // c: on the left the hatch is right there: he steps in front of it
    this.hold(up, t, t + 0.27, T(1.03, y, c + lat(up)), h2, undefined, { lift: 0.14, knee: 0.9 }); this.body(t + 0.27, T(1.36, 0.62, c * 0.4), 0.66, yaw, 1.0, 0.3, -0.35); this.hold(on, t + 0.27, t + 0.5, T(1.03, y, c + lat(on)), h2, undefined, { lift: 0.14, knee: 0.7 }); this.body(t + 0.5, T(1.17, y, c), 0.5, yaw, 1.05, 0.3, -0.35);
    this.loose(near, t + 0.06, t + 0.34, ...REST); this.loose(far, t + 0.12, t + 0.4, ...REST); this.thud(t + 0.27); this.thud(t + 0.5); return t + 0.48;
  }
  // along the roof, round the commander's cupola, to the side of the hatch where he gets in
  onRoof(t, a, side, first) {
    const to = side ? [HATCH[0] + 0.51, HATCH[2]] : [HATCH[0], HATCH[2] - 0.51], P = [a]; if (!side && a[0] < 0) { if (a[1] > -1.0) P.push([-1.0, -0.98]); P.push([-0.5, -1.13]); } else if (!side && a[1] > -0.85) P.push([0.98, -0.86]); P.push(to);
    const f = side ? this.D(-1, 0) : this.D(0, 1); return this.steps(P.map(([x, z]) => { const q = this.T(x, 0, z); return [q[0], q[2]]; }), (x, z) => roofTop(this.U(x, z)[1]) + RING[1], t, first, Math.atan2(f[0], f[2]), 2.3, 0.66);
  }
  // places round the hatch: o = metres from its middle towards the side he comes from (or leaves to), s = to the left of somebody who looks at the hatch
  hatchAt(side) { const [x, y, z] = HATCH; return side ? (o, s, h) => this.T(x + o, y + h, z + s) : (o, s, h) => this.T(x + s, y + h, z - o); }

  intoHatch(t, side) {
    const A = this.hatchAt(side), f = side ? this.D(-1, 0) : this.D(0, 1), yaw = Math.atan2(f[0], f[2]), lid = { sp: 2, grip: 1, out: 0.25 }, down = [f[0] * 0.5, -0.86, f[2] * 0.5], nd = [f[0] * 0.86, 0.5, f[2] * 0.86], rim = 0.06, l = [f[2], 0, -f[0]], r = [-f[2], 0, f[0]]; if (!side) t += 0.08;
    // the hatch: take the handle at the back of the lid, lift, push it over
    this.body(t + 0.14, A(0.57, 0, 0), 0.36, yaw, 1.18, 0.3, -0.5); this.hold(RH, t - 0.12, t + 0.17, [0, 0.05, -RIM - 0.195], [0, 0.15, 1], [0, 0.8, -0.5], lid); this.hold(LH, t - 0.06, t + 0.18, [0, 0.085, 0.02], [-0.3, -0.45, 0.8], [0, 1, 0.3], { sp: 3, on: 0, out: 0.8 }); /* on his knee */
    this.call(t + 0.18, () => { this.lid = [this.v.turret.lid, 0.6, 0.24]; this.lidT = 0; this.sound('latch'); }); this.call(t + 0.42, () => { this.lid = [0.6, 1, 0.16]; this.lidT = 0; }); this.call(t + 0.57, () => this.sound('open'));
    this.body(t + 0.36, A(0.57, 0, 0), 0.42, yaw, 1.0, 0.3, -0.4);
    // one leg over the rim, sit down, the other leg
    const q = side ? 0.05 : -0.03; this.hold(RF, t + 0.34, t + 0.6, A(q, -0.09, -0.3), down, nd, { lift: 0.44, knee: 0.35, on: 0 }); this.hold(RH, t + 0.4, t + 0.68, A(0.07, -0.305, rim), r, undefined, { grip: 0.5, rim: 1, lift: 0.1 }); this.hold(LH, t + 0.62, t + 0.84, A(0.07, 0.305, rim), l, undefined, { grip: 0.5, rim: 1, lift: 0.1 }); this.body(t + 0.6, A(0.46, 0, 0), 0.32, yaw, 0.7, 0.2, 0);
    this.body(t + 0.76, A(0.35, 0, 0), 0.24, yaw, 0.42, 0.2, 0.2); this.hold(LF, t + 0.6, t + 0.91, A(q, 0.09, -0.3), down, nd, { lift: 0.44, knee: 0.35, on: 0 });
    // let yourself down on both hands
    const f0 = this.D(0, 1), y1 = Math.atan2(f0[0], f0[2]), wa = (k) => yaw + angWrap(y1 - yaw) * k; this.body(t + 0.93, A(0.17, 0, 0), 0.15, yaw, 0.2, 0.1, 0.2, 0.6); this.body(t + 1.08, A(0.03, 0, 0), -0.24, wa(0.45), 0.06, 0, 0, 1); this.body(t + 1.3, A(0.03, 0, 0), -0.6, wa(0.95), 0, 0, -0.1, 1); this.body(t + 1.5, A(0.03, 0, 0), -1.0, wa(1), 0, 0, 0, 1); for (const i of [LF, RF]) this.loose(i, t + 0.93, t + 1.08, 0.09, -0.74, 0.1, { knee: 0.2 });
    // reach up for the lid and pull it shut
    this.hold(RH, t + 0.98, t + 1.17, [0, -0.07, -RIM - 0.095], [0, 1, 0.15], [0, 0.1, -1], lid); this.loose(LH, t + 1.06, t + 1.24, 0.1, 0.6, 0.14, { lift: 0.1, out: 0.05 }); this.call(t + 1.14, () => { this.lid = [1, 0, 0.36, 2]; this.lidT = 0; }); this.end = t + 1.51;
    this.climbT = [Math.max(0, t - 0.25), this.end]; // the camera draws back once he is at the hatch
  }

  // ---------- out ----------
  writeOut() {
    const P = this.plan, g = P.g, S0 = P.stay ? 0 : g.F > 0 ? 1 : 0, A = this.hatchAt(S0), f = S0 ? this.D(1, 0) : this.D(0, -1), yaw = Math.atan2(f[0], f[2]), rim = 0.06, w = (o, s, h) => A(o, -s, h), l = [f[2], 0, -f[0]], r = [-f[2], 0, f[0]], L0 = this.D(0, 1), y0 = Math.atan2(L0[0], L0[2]); // s here: to the left of somebody who looks away from the hatch
    this.now[4] = y0; for (const i of [LF, RF]) this.loose(i, 0, 0, 0.09, -0.74, 0.1, { knee: 0.2 }); this.loose(LH, 0, 0, 0.1, 0.62, 0.12, { out: 0.1 }); this.hold(RH, 0, 0, [0, -0.07, -RIM - 0.095], [0, 0.3, 1], [0, -1, 0.2], { sp: 2, grip: 1, out: 0.1 }); const c0 = this.T(HATCH[0], HATCH[1], HATCH[2] - 0.05);
    this.body(0, c0, -0.95, y0, 0, 0, -0.1, 1); this.call(0.02, () => { this.lid = [this.v.turret.lid, 1, 0.3]; this.lidT = 0; }); this.call(0.31, () => this.sound('open'));
    this.body(0.26, c0, -0.72, y0 + angWrap(yaw - y0) * 0.15, 0, 0, -0.2, 1); this.hold(LH, 0.4, 0.57, w(0.09, 0.3, rim), l, undefined, { grip: 0.5, rim: 1, lift: 0.12 }); this.loose(RH, 0.13, 0.32, 0.1, 0.6, 0.14, { out: 0.05 }); this.hold(RH, 0.42, 0.6, w(0.09, -0.3, rim), r, undefined, { grip: 0.5, rim: 1, lift: 0.12 });
    this.body(0.5, A(-0.04, 0, 0), -0.32, yaw, 0.08, 0.05, 0, 1); this.body(0.7, A(-0.12, 0, 0), 0.17, yaw, 0.38, 0.15, 0.1, 0.8); this.body(0.83, A(-0.08, 0, 0), 0.33, yaw, 0.6, 0.25, 0); this.call(0.3, () => this.p.g.audio.play('grunt', { pos: this.p.renderPos, vol: 0.4 }));
    this.hold(LF, 0.5, 0.72, w(-0.06, 0.1, -0.62), [f[0] * 0.4, -0.9, f[2] * 0.4], [f[0] * 0.9, 0.4, f[2] * 0.9], { on: 0, lift: 0, knee: 0.2 }); this.hold(RF, 0.69, 0.96, w(0.52, -0.11, 0.01), f, undefined, { lift: 0.36, knee: 0.75 }); this.body(0.96, A(0.14, 0, 0), 0.42, yaw, 0.85, 0.3, -0.2); this.hold(LF, 0.9, 1.18, w(0.56, 0.11, 0.01), f, undefined, { lift: 0.36, knee: 0.5 }); this.body(1.18, A(0.44, 0, 0), 0.56, yaw, 0.7, 0.3, -0.1); this.loose(RH, 0.74, 1.0, ...REST, { lift: 0.08 }); this.loose(LH, 0.78, 1.04, ...REST, { lift: 0.08 }); this.thud(0.96); this.thud(1.18); let t = 1.18;
    this.call(1.0, () => { this.lid = [1, 0, 0.42, 1]; this.lidT = 0; }); // it falls shut behind him
    if (P.stay) { this.body(t + 0.25, A(0.5, 0, 0), this.hips - 0.03, yaw, 0.05); this.end = t + 0.25; this.climbT = [0.3, t]; return; }
    if (!S0) t = this.steps([[HATCH[0], HATCH[2] - 0.5], [-0.5, -1.13], [-0.98, Math.min(g.z, -0.8)]].map(([x, z]) => { const q = this.T(x, 0, z); return [q[0], q[2]]; }), (x, z) => roofTop(this.U(x, z)[1]) + RING[1], t, RF, Math.atan2(...this.D(-1, 0).filter((_, i) => i !== 1)), 2.4, 0.64);
    this.downGate(t, P);
  }
  // roof -> box -> deck -> ground, like coming down big stairs
  downGate(t, P) {
    const F = P.g.F, z = P.g.z, f = this.D(F, 0), yaw = Math.atan2(f[0], f[2]), T = (x, y, q) => this.T(F * x, y, z + q), at = (x, q) => { const e = T(x, 0, q); e[0] = clamp(e[0], -1.69, 1.69); e[1] = deckTop(e[0], e[2]); return e; }, on = F > 0 ? LF : RF, off = 1 - on, hand = F > 0 ? LH : RH; // `on`: the foot towards the engine, it steps on the box
    this.hold(on, t, t + 0.24, T(1.46, 0.62, -0.1), this.D(F * 0.45, -0.9), undefined, { lift: 0.13, knee: 0.4 }); this.body(t + 0.24, T(1.22, BOX[2], 0.02), 0.6, yaw, 0.45, 0.2, 0.25); this.hold(hand, t - 0.02, t + 0.18, T(RAIL[0], RAIL[1], -0.2), this.D(0, -1), undefined, { grip: 1 }); this.thud(t + 0.24);
    const d = at(1.79, 0.22); this.hold(off, t + 0.2, t + 0.5, d, f, undefined, { lift: 0.24, knee: 0.3 }); this.body(t + 0.36, T(1.42, 0.62, 0.04), 0.5, yaw, 0.35, 0.15, 0.25); this.body(t + 0.52, [lerp(d[0], T(1.76, 0, 0.05)[0], 0.6), d[1], lerp(d[2], T(1.76, 0, 0.05)[2], 0.6)], 0.68, yaw, 0.3, 0.15, 0.25); this.loose(hand, t + 0.34, t + 0.5, 0.4, 0.22, 0.12); this.thud(t + 0.5, 0.2);
    if (P.straight) { this.loose(on, t + 0.4, t + 0.58, 0.1, -0.62, 0.16); this.jump(t + 0.56, P, off); return; }
    const b = at(1.82, -0.1); this.hold(on, t + 0.44, t + 0.7, b, f, undefined, { lift: 0.08, knee: 0.3 }); const m = T(1.88, 0, 0.02); m[1] = b[1]; this.body(t + 0.7, m, 0.72, yaw, 0.25, 0.1, 0.1); t += 0.7;
    const Dk = P.deck, j = P.j, hd = Math.atan2(j.nx, j.nz); let last = on; if (Dk.length > 1 && Math.hypot(Dk[0][0] - j.x, Dk[0][1] - j.z) > 0.2) t = this.steps(Dk, deckTop, t, off, hd, 2.3); else { const q = [j.x, deckTop(j.x, j.z), j.z]; this.body(t + 0.16, q, 0.68, hd, 0.25, 0.1, 0.1); t += 0.16; }
    this.loose(last, t, t + 0.18, 0.1, -0.62, 0.16); this.jump(t + 0.14, P, 1 - last);
  }
  // off the edge: foot `last` pushes off
  jump(t, P, last) {
    const j = P.j, n = [j.nx, 0, j.nz], hd = Math.atan2(j.nx, j.nz), B = this.B[this.B.length - 1], y0 = P.y, x0 = B[1], x2 = B[3], land = 0.6, reachOut = Math.max(0.85, 1.2 - ((B[1] - j.x) * n[0] + (B[3] - j.z) * n[2])), rise = 0.55, h0 = B[2], q = [x0 + n[0] * 0.14, h0 + 0.05, x2 + n[2] * 0.14];
    const T1 = 0.1; this.B.push([t + T1, q[0], q[1], q[2], B[4] + angWrap(hd - B[4]), 0.28, 0.1, 0.3, 0]); const dy = q[1] - (y0 + land), fl = (rise + Math.sqrt(rise * rise + 2 * FALL * Math.max(0.05, dy))) / FALL; this.fly = [t + T1, t + T1 + fl]; // up a little, then down
    for (const k of [0.25, 0.5, 0.75, 1]) { const s = fl * k; this.B.push([t + T1 + s, q[0] + n[0] * reachOut * k, q[1] + rise * s - (FALL / 2) * s * s, q[2] + n[2] * reachOut * k, B[4] + angWrap(hd - B[4]), lerp(0.28, 0.42, k), 0.1 + 0.15 * k, 0.3 * (1 - k), 0]); }
    const te = t + T1 + fl, l = [n[2], 0, -n[0]], spot = (s, a) => [q[0] + n[0] * (reachOut + a) + l[0] * s, y0, q[2] + n[2] * (reachOut + a) + l[2] * s]; this.loose(last, t + T1 * 0.7, t + T1 + 0.2, 0.11, -0.66, 0.02); this.loose(1 - last, t, t + T1 + 0.1, 0.11, -0.64, 0.14);
    for (const i of [LF, RF]) { this.hold(i, te - 0.13, te - (i === last ? 0 : 0.015), spot(i ? -0.13 : 0.13, 0.12 + (i === last ? -0.03 : 0.04)), n, undefined, { lift: 0, knee: 0.35 }); } for (const i of [LH, RH]) { this.loose(i, t - 0.05, t + T1 + 0.12, 0.46, 0.34, 0.05); this.loose(i, te - 0.12, te + 0.1, 0.34, 0.08, 0.3); }
    const e = spot(0, 0.02); this.body(te + 0.1, e, 0.47, hd, 0.75, 0.3, -0.25); this.body(te + 0.2, e, 0.55, hd, 0.6, 0.25, -0.2); this.call(te - 0.01, () => { this.p.g.audio.play('footland', { pos: this.p.renderPos, vol: 0.5 }); }); this.end = te + 0.17; this.landT = te; this.climbT = [0.3, te]; this.spot = [e[0] - n[0] * 0.1, y0, e[2] - n[2] * 0.1];
  }
  sound(k) { const A = this.p.g.audio, pos = this.world(...this.T(...HATCH), V()); if (k === 'shut') A.play('door_close', { pos, heavy: true }); else A.play('door', { pos, vol: k === 'open' ? 0.7 : 0.35 }); }

  // smooth line through the hip points: never beyond them, speed changes gently
  bake() {
    const B = this.B, n = B.length; this.M = B.map(() => new Float64Array(9)); for (let j = 1; j < 9; j++) for (let i = 1; i < n - 1; i++) { const h0 = Math.max(1e-3, B[i][0] - B[i - 1][0]), h1 = Math.max(1e-3, B[i + 1][0] - B[i][0]), d0 = (B[i][j] - B[i - 1][j]) / h0, d1 = (B[i + 1][j] - B[i][j]) / h1; this.M[i][j] = d0 * d1 <= 0 ? 0 : (3 * (h0 + h1)) / ((2 * h1 + h0) / d0 + (h1 + 2 * h0) / d1); }
    this.E.sort((a, b) => a[0] - b[0]);
  }
  line(t, o) {
    const B = this.B, n = B.length; let i = this.bi || 0; while (i < n - 2 && t > B[i + 1][0]) i++; while (i > 0 && t < B[i][0]) i--; this.bi = i; const a = B[i], b = B[i + 1] || a, h = b[0] - a[0], k = h > 1e-6 ? clamp((t - a[0]) / h, 0, 1) : 1, k2 = k * k, k3 = k2 * k, A = this.M[i], C = this.M[i + 1] || A;
    for (let j = 1; j < 9; j++) o[j] = (2 * k3 - 3 * k2 + 1) * a[j] + (k3 - 2 * k2 + k) * h * A[j] + (3 * k2 - 2 * k3) * b[j] + (k3 - k2) * h * C[j]; return o;
  }

  // ---------- playing it ----------
  // one frame. true: over (in: he sits inside, out: he stands on the ground)
  step(dt) {
    const { p, v, c } = this; v.group.updateWorldMatrix(true, false); if (!this.plan) return this.around(dt);
    if (this.lid) { const [a, b, T, kind] = this.lid; this.lidT += dt * this.rate; const k = clamp(this.lidT / T, 0, 1); v.turret.lid = a + (b - a) * (kind === 2 ? k * k * (3 - 2 * k) : kind ? k * k : k * (2 - k)); if (k >= 1) { this.lid = null; if (!b && this.out) this.sound('shut'); } }
    if (!this.out && !this.on && this.walkT && this.walk(dt)) return false;
    if (!this.B.length) this.write(); if (!this.on) { this.on = true; v.turret.busy = true; /* carfleet.js: draw the near model, with the real hatch */ c.poser = this; c.stopGesture(0); c.acts.length = 0; }
    const fly = this.fly && this.t > this.fly[0] && this.t < this.fly[1] + 0.2; this.t += dt * (fly ? Math.min(this.rate, 1.12) : this.rate); while (this.E.length && this.E[0][0] <= this.t) this.E.shift()[1](); if (this.t >= this.end) { this.t = this.end; this.done = true; if (!this.out) { v.turret.lid = 0; this.lid = null; } } // (the sound of the lid comes with audio.enterCar)
    this.place(); const [a, b] = this.climbT; this.k = this.out ? 1 - smooth(a, b, this.t) : smooth(a, b, this.t); if (this.glide) { this.glideT += dt / 0.16; if (this.glideT >= 1) this.glide = null; } return this.done;
  }
  place() {
    const { p, v, c } = this, o = this.line(this.t, this.now), W = v.group.matrixWorld, e = W.elements; const U = this.up, sq = clamp(o[8], 0, 1); _u.set(U[0] * (1 - sq), lerp(U[1], 1, sq), U[2] * (1 - sq)).transformDirection(W); _a.set(o[1], o[2], o[3]).applyMatrix4(W).addScaledVector(_u, -this.hips * c.size); const yaw = Math.atan2(e[8], e[10]) + o[4], R = c.root;
    R.position.copy(_a); R.quaternion.setFromUnitVectors(UP, _u).multiply(_q.setFromAxisAngle(UP, yaw)); p.heading = c.heading = angWrap(yaw); p.renderPos.copy(_a); p.curP.copy(_a); p.prevP.copy(_a); c.vel = this.vel || (this.vel = V()); c.vel.set(0, 0, 0); c.want = 0; c.speed = 0; c.airborne = 1; c.air = 0; c.look = null;
  }
  // on foot to the iron, with the ordinary walk; stooping where the gun or the turret hangs over the way
  walk(dt) {
    const { p, v, c } = this, P = this.plan.ground, L = this.gl; this.w += dt; this.sp = Math.min(this.top, this.sp + 15 * dt, Math.sqrt(1.7 + 16 * Math.max(0, this.len - this.d))); const d = (this.d = Math.min(this.len, this.d + this.sp * dt)), k = d / (this.len || 1); let i = 1; while (i < L.length - 1 && d > L[i]) i++; const a = P[i - 1], b = P[i] || a, q = L[i] - L[i - 1] > 1e-4 ? clamp((d - L[i - 1]) / (L[i] - L[i - 1]), 0, 1) : 1, x = lerp(a[0], b[0], q), z = lerp(a[1], b[1], q);
    const y = lerp(this.y0, this.plan.k.y, k), o = this.world(x, y, z, _b); { const h = p.g.physics.ray(o.x, o.y + 0.9, o.z, 0, -1, 0, 1.8, SOLID, undefined, v.body); if (h && h.toi > 0.05) o.y = o.y + 0.9 - h.toi; } const vx = (o.x - p.renderPos.x) / Math.max(dt, 1e-3), vz = (o.z - p.renderPos.z) / Math.max(dt, 1e-3), sp = Math.hypot(vx, vz), I = this.plan.k.I, e = v.group.matrixWorld.elements, face = Math.atan2(e[8], e[10]) + Math.atan2(I.fx, I.fz), left = this.len - d;
    p.renderPos.copy(o); p.curP.copy(o); p.prevP.copy(o); const h = left > (sp > 3.6 ? 0.85 : 0.55) && sp > 0.8 ? Math.atan2(vx, vz) : face; p.heading = angWrap(p.heading + clamp(angWrap(h - p.heading), -11 * dt, 11 * dt)); c.root.position.copy(o); c.root.rotation.set(0, p.heading, 0); c.heading = p.heading; c.vel = this.vel || (this.vel = V()); c.vel.set(vx, 0, vz); c.speed = sp; c.want = left > 0.15 ? Math.max(sp, 1.2) : 0; c.airborne = 0; c.air = 0; c.look = null; if (this.under(x, z, 0.35)) c.dip = Math.max(c.dip, 0.95); return left > 0.01;
  }
  // no way over the top (the tank lies on its side, or is walled in): step up to it, then a soft cut
  around(dt) { this.w += dt; if (this.w < 0.12) return false; if (!this.cut) { this.cut = 1; if (HWX.curtain) HWX.curtain.take(); this.sound('shut'); } return true; }

  // ---------- the pose ----------
  target(i, o) {
    const L = this.L[i], t = this.t; let k = this.at[i]; while (k < L.length - 1 && t >= L[k + 1].a) k++; while (k > 0 && t < L[k].a) k--; this.at[i] = k; const h = L[k], m = L[k + 1]; this.see(h, o); o.on = h.on && (!m || t <= h.b) ? 1 : 0; o.knee = h.knee; o.grip = h.grip; o.out = h.out; o.rim = h.rim; o.hold = h; if (!m || t <= h.b) return o;
    const u = clamp((t - h.b) / Math.max(1e-3, m.a - h.b), 0, 1), e = u * u * (3 - 2 * u), n = this.see(m, this.tmp || (this.tmp = spot())), up = 4 * e * (1 - e), dy = n.p[1] - o.p[1], q = 0.38 * clamp(Math.abs(dy) / 0.2, 0, 1), late = smooth(q, 1, u), early = smooth(0, 1 - q, u); for (let j = 0; j < 3; j++) { o.p[j] += (n.p[j] - o.p[j]) * (dy > 0 === (j === 1) ? early : late); o.d[j] += (n.d[j] - o.d[j]) * e; o.n[j] += (n.n[j] - o.n[j]) * e; } o.p[1] += up * m.lift; o.p[2] -= up * m.back; /* up first and then in over an edge; out first and then down */ o.knee += (m.knee - o.knee) * e; o.grip += (m.grip - o.grip) * e; o.out += (m.out - o.out) * e; o.rim += (m.rim - o.rim) * e; return o;
  }
  // a hold in the body's own space
  see(h, o) {
    if (h.sp === 3) { const k = this.knee; for (let j = 0; j < 3; j++) o.p[j] = k[j] + h.p[j]; o.d.set(h.d); o.n.set(h.n); return o; }
    if (h.sp === 1) { o.p[0] = h.p[0]; o.p[1] = H[1] + h.p[1]; o.p[2] = h.p[2]; o.d.set(h.d); o.n.set(h.n); return o; } const lid = h.sp === 2, f = (e, a, r, w) => { r[0] = e[0] * a[0] + e[4] * a[1] + e[8] * a[2] + e[12] * w; r[1] = e[1] * a[0] + e[5] * a[1] + e[9] * a[2] + e[13] * w; r[2] = e[2] * a[0] + e[6] * a[1] + e[10] * a[2] + e[14] * w; }; f((lid ? this.Lm : this.Hm).elements, h.p, o.p, 1); const e = (lid ? this.Tm : this.Hm).elements; f(e, h.d, o.d, 0); f(e, h.n, o.n, 0); return o; // (a hand on the lid goes along with it but does not turn with it)
  }
  // called by Character.update instead of the ordinary pose
  pose(c, dt) {
    const rig = c.rig, C = c.clips, R = c.root, N = this.now, sz = c.size, K = restOf(c); R.updateMatrix(); this.Hm ||= new THREE.Matrix4(); this.Lm ||= new THREE.Matrix4(); this.Tm ||= new THREE.Matrix4(); this.Hm.copy(R.matrix).invert().multiply(this.v.group.matrixWorld); this.v.turret.place(); this.Lm.copy(R.matrix).invert(); this.Tm.copy(this.Lm).multiply(this.v.turret.T); this.Lm.multiply(this.v.turret.L); const O = this.O || (this.O = [spot(), spot(), spot(), spot()]);
    begin(); mix(c.idle, Math.min(c.idleT, c.idle.duration), 1, 0, 22); mixHips(c.idle, Math.min(c.idleT, c.idle.duration), 1); mixed(0, 22); H[0] = 0; H[1] = this.hips; H[2] = 0; for (let i = 0; i < 4; i++) this.target(i, O[i]);
    for (let s = 0; s < 2; s++) { const g = O[2 + s].grip, a = 22 + s * 15; if (g < 0.99) mix(c.idle, 0, 1 - g, a, a + 15); if (g > 0.01) mix(C.run, 0.1, g, a, a + 15); } mixed(22, NB);
    const lean = N[5], bend = N[6], head = N[7]; turn(J.pelvis, 1, 0, 0, lean * 0.62); turn(J.spine1, 1, 0, 0, lean * 0.24 + bend * 0.5); turn(J.spine2, 1, 0, 0, lean * 0.14 + bend * 0.5); turn(J.neck, 1, 0, 0, -lean * 0.42 - bend * 0.5 + head * 0.5); turn(J.head, 1, 0, 0, -lean * 0.2 - bend * 0.3 + head * 0.5); walk(rig, 0, NB);
    // legs that cannot reach pull the hips along
    const Lg = (rig.len[J.lcalf] + rig.len[J.lfoot]) * 0.99, F = this.fix, soft = Math.exp(-11 * dt); for (let j = 0; j < 3; j++) F[j] *= soft; shift(F[0], F[1], F[2]);
    for (let i = 0; i < 2; i++) { const o = O[i], a = LEG[i][0] * 3; this.ankle(o, K, i, 0); for (let h = 0.12; o.on && h < 0.9 && Math.hypot(o.a[0] - X[a], o.a[1] - X[a + 1], o.a[2] - X[a + 2]) > Lg; h += 0.12) this.ankle(o, K, i, h); }
    for (let q = 0; q < 3; q++) for (let i = 0; i < 2; i++) { const o = O[i]; if (!o.on) continue; const a = LEG[i][0] * 3, x = o.a[0] - X[a], y = o.a[1] - X[a + 1], z = o.a[2] - X[a + 2], d = Math.hypot(x, y, z); if (d > Lg) { const k = (d - Lg) / d; shift(x * k, y * k, z * k); F[0] += x * k; F[1] += y * k; F[2] += z * k; } }
    // and arms bend the back
    const wrist = (o) => { const l = Math.hypot(...o.d) || 1, n = Math.hypot(...o.n) || 1; for (let j = 0; j < 3; j++) { o.d[j] /= l; o.n[j] /= n; o.a[j] = o.p[j] - (o.d[j] * lerp(0.075, 0.085, o.grip) - o.n[j] * 0.034) * sz; } }; wrist(O[2]); wrist(O[3]); let far = 0; const La = (rig.len[J.lfore] + rig.len[J.lhand]) * 0.985; for (let s = 0; s < 2; s++) { const o = O[2 + s], a = ARM[s][1] * 3; if (o.on) far = Math.max(far, Math.hypot(o.a[0] - X[a], o.a[1] - X[a + 1], o.a[2] - X[a + 2]) - La); } this.far = damp(this.far || 0, clamp(far * 2.2, 0, 0.55), 30, dt); if (this.far > 0.003) { turnNow(rig, J.spine1, 1, 0, 0, this.far, J.rhand); for (let s = 0; s < 2; s++) { const o = O[2 + s], a = ARM[s][1] * 3; if (!o.on) continue; const x = o.a[0] - X[a], y = o.a[1] - X[a + 1], z = o.a[2] - X[a + 2], d = Math.hypot(x, y, z), k = clamp(d - La, 0, 0.04) / d; if (k > 0 && F[0] * F[0] + F[1] * F[1] + F[2] * F[2] < 0.04) { shift(x * k, y * k, z * k); F[0] += x * k; F[1] += y * k; F[2] += z * k; } } } // still too short: the hips follow, a little every frame
   
    for (let i = 0; i < 2; i++) { const o = O[i], [th, ca, fo, to] = LEG[i], sd = i ? -1 : 1, kn = o.knee; reach(rig, th, ca, fo, o.a[0], o.a[1], o.a[2], sd * kn, 0.25, 1); G.set(o.q, fo * 4); turnJoint(fo, 0, 1, 0, 0); toChild(rig, to); if (!i) for (let j = 0; j < 3; j++) this.knee[j] = X[ca * 3 + j]; }
    for (let s = 0; s < 2; s++) { const o = O[2 + s], [cl, up, fa, ha] = ARM[s], sd = s ? -1 : 1, a = up * 3, dy = o.a[1] - X[a + 1], hi = smooth(0.02, 0.4, dy); if (hi > 0.01) turnNow(rig, cl, 0, 0, 1, sd * 0.42 * hi, ha); const press = smooth(-0.1, -0.42, dy) * (o.on ? 1 : 0.3); let ex = sd * lerp(o.out, 0.55, press), ey = lerp(-0.8, 0.15, press), ez = lerp(-0.25, -0.85, press); if (o.rim > 0.01) { const k = smooth(0, 0.2, dy), q = o.rim; ex = lerp(ex, sd * lerp(0.7, 0.05, k), q); ey = lerp(ey, lerp(0.55, -1, k), q); ez = lerp(ez, lerp(-0.7, -0.15, k), q); } this.ex(s, ex, ey, ez, dt); reach(rig, up, fa, ha, o.a[0], o.a[1], o.a[2], EL[s][0], EL[s][1], EL[s][2]); c.hand(ha, o.d[0], o.d[1], o.d[2], -o.n[0], -o.n[1], -o.n[2], 1); }
    commit(rig, c.joints, NB);
  }
  ex(s, x, y, z, dt) { const e = EL[s], k = this.t < 0.02 ? 1 : 1 - Math.exp(-16 * dt); e[0] += (x - e[0]) * k; e[1] += (y - e[1]) * k; e[2] += (z - e[2]) * k; } // elbows swing round, they do not jump
  // where the ankle is when the ball of the foot stands at p, and how the foot is turned
  ankle(o, K, i, heel) {
    const d = o.dd, n = o.nn; d.set(o.d); n.set(o.n); let l = Math.hypot(...n) || 1; n[0] /= l; n[1] /= l; n[2] /= l; const q = d[0] * n[0] + d[1] * n[1] + d[2] * n[2]; for (let j = 0; j < 3; j++) d[j] -= n[j] * q; l = Math.hypot(...d) || 1; for (let j = 0; j < 3; j++) d[j] /= l; if (heel) { const c = Math.cos(heel), s = Math.sin(heel); for (let j = 0; j < 3; j++) { const a = d[j], b = n[j]; d[j] = a * c - b * s; n[j] = b * c + a * s; } } const x = [n[1] * d[2] - n[2] * d[1], n[2] * d[0] - n[0] * d[2], n[0] * d[1] - n[1] * d[0]];
    _m.set(x[0], n[0], d[0], 0, x[1], n[1], d[1], 0, x[2], n[2], d[2], 0, 0, 0, 0, 1); _q2.setFromRotationMatrix(_m); QA[0] = _q2.x; QA[1] = _q2.y; QA[2] = _q2.z; QA[3] = _q2.w; const k = K[i]; mul(o.q, 0, QA, 0, k.q, 0); _c.set(k.b[0], k.b[1], k.b[2]).applyQuaternion(_q2); o.a[0] = o.p[0] - _c.x; o.a[1] = o.p[1] - _c.y; o.a[2] = o.p[2] - _c.z;
  }
  post() { if (this.glide) this.glide.apply(clamp(this.glideT, 0, 1), 0); }
  // hands and feet that hold on to something right now: [limb, x, y, z in hull space], for tests
  holds() { const R = []; if (this.O && this.on) for (let i = 0; i < 4; i++) { const o = this.O[i]; if (o.on && o.hold.sp !== 1) { const p = o.hold.sp === 2 ? _a.set(...o.hold.p).applyMatrix4(this.v.turret.L).applyMatrix4(_m.copy(this.v.group.matrixWorld).invert()) : _a.set(...o.hold.p); R.push([i, p.x, p.y, p.z, o.hold.a]); } } return R; }

  // a free place to stand next to a tank, whichever way up it lies
  static beside(p, v) {
    const P = p.g.physics, o = v.group.position, y0 = v.yaw(), cap = new P.R.Capsule(0.45, 0.26), b = P.groundY(o.x, o.z, o.y + 1), base = Math.abs(b - o.y) < 3 ? b : o.y; /* on its side its middle is high up */ for (const r of [2.45, 3.1, 4.3, 5.2]) for (const a of [90, -90, 60, -60, 120, -120, 180, 0]) { const h = y0 + (a * Math.PI) / 180, x = o.x + Math.sin(h) * r, z = o.z + Math.cos(h) * r, d = P.ray(x, o.y + 2.6, z, 0, -1, 0, 6, SOLID); if (!d || d.ny < 0.6 || d.toi < 0.05) continue; const y = o.y + 2.6 - d.toi; if (Math.abs(y - base) > 1.6 || P.world.intersectionWithShape({ x, y: y + 0.8, z }, Q0, cap, undefined, membership(0xffff, SOLID)) || P.ray(o.x, o.y + 1.2, o.z, x - o.x, 0, z - o.z, 1, GROUPS.STATIC, undefined, v.body)) continue; return new THREE.Vector3(x, y + 0.02, z); }
    return new THREE.Vector3(o.x, o.y + v.T.H + 0.05, o.z);
  }

  // stop at once and let the ordinary body take over: where can he stand or fall from here? Returns a place in the world
  letGo() {
    const { v, c } = this; c.poser = null; v.turret.busy = false; this.glide = null; c.vel = null; c.want = undefined; c.airborne = 0; v.turret.lid = 0; const R = c.root, s = v.group.worldToLocal(V().copy(R.position)); R.rotation.set(0, c.heading, 0); c.feet.reset(); if (!this.on || this.tilt < 0.62) return R.position.clone();
    const over = Math.abs(s.x) < 1.72 && Math.abs(s.z) < 3.4, [a, b] = this.U(s.x, s.z); if (!over || s.y < DECK - 0.1) { if (Math.abs(s.x) < 2.08 && Math.abs(s.z) < 3.8) { if (3.8 - Math.abs(s.z) < 0.6 && Math.abs(s.x) < 1.6) s.z = 3.82 * Math.sign(s.z); else s.x = 2.1 * (Math.sign(s.x) || 1); } s.y = Math.max(s.y, 0.05); }
    else if (Math.abs(a) < 1.36 && Math.abs(b) < 1.5) { s.y = RING[1] + 0.8; if (Math.hypot(a - HATCH[0], b - HATCH[2]) < 0.4) { const q = this.T(HATCH[0] + 0.45, 0, HATCH[2] - 0.2); s.x = q[0]; s.z = q[2]; } } else s.y = Math.max(s.y, deckTop(s.x, s.z) + 0.05); return v.group.localToWorld(s);
  }
}

// a way with its corners cut round
function rounded(P) { const R = [P[0]]; for (let i = 1; i < P.length - 1; i++) { const p = P[i], a = P[i - 1], b = P[i + 1], la = Math.hypot(a[0] - p[0], a[1] - p[1]), lb = Math.hypot(b[0] - p[0], b[1] - p[1]), r = Math.min(0.9, la * 0.48, lb * 0.48); if (r < 0.02) continue; const A = [p[0] + ((a[0] - p[0]) * r) / la, p[1] + ((a[1] - p[1]) * r) / la], B = [p[0] + ((b[0] - p[0]) * r) / lb, p[1] + ((b[1] - p[1]) * r) / lb]; for (let k = 0; k <= 6; k++) { const t = k / 6, q = 1 - t; R.push([q * q * A[0] + 2 * q * t * p[0] + t * t * B[0], q * q * A[1] + 2 * q * t * p[1] + t * t * B[1]]); } } R.push(P[P.length - 1]); return R; }
const spot = () => ({ p: new Float64Array(3), d: new Float64Array(3), n: new Float64Array(3), a: new Float64Array(3), dd: new Float64Array(3), nn: new Float64Array(3), q: new Float64Array(4), on: 0, knee: 0, grip: 0, out: 0, rim: 0, hold: null }), QA = new Float64Array(4), EL = [new Float64Array(3), new Float64Array(3)], lerp0 = (a, b, k) => a + angWrap(b - a) * k;
// the standing foot of this skeleton: its turn with the toes straight ahead, and the way from the ankle to the ball
const RESTS = new WeakMap();
function restOf(c) {
  let K = RESTS.get(c.rig); if (K) return K; const rig = c.rig, i0 = c.clips.idle, w = new Float64Array(6), qy = new Float64Array(4); begin(); mix(i0, 0, 1, 0, NB); mixHips(i0, 0, 1); mixed(0, NB); H[1] += rig.lift; walk(rig); K = []; K.hips = H[1];
  for (let l = 0; l < 2; l++) { const f = LEG[l][2]; soles(rig, l, w); const b = [w[3] - X[f * 3], w[4] - X[f * 3 + 1], w[5] - X[f * 3 + 2]], a = -Math.atan2(b[0], b[2]) + (l ? -0.12 : 0.12), s = Math.sin(a / 2), q = new Float64Array(4); qy[0] = 0; qy[1] = s; qy[2] = 0; qy[3] = Math.cos(a / 2); mul(q, 0, qy, 0, G, f * 4); const x = b[0] * Math.cos(a) + b[2] * Math.sin(a), z = b[2] * Math.cos(a) - b[0] * Math.sin(a); K.push({ q, b: [x, b[1], z] }); }
  RESTS.set(rig, K); return K;
}
const hipHeight = (c) => restOf(c).hips;
