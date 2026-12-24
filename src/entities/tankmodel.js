// The battle tank of Fort Brava: hull, turret, gun, running gear and tracks, and the turret that turns.
// Built from the same kind of vertices as the cars (carbuild.js MAT), so the fleet draws it with the same shader: every part is one instanced batch,
// each track link and each road wheel is an instance of its own close up; further away tracks and wheels are part of the hull.
// Axes as for cars: +z forward, +y up, +x = left, y = 0 is the road.
import * as THREE from 'three';
import { Skin } from './carsurface.js';
import { MAT } from './carbuild.js';

const PI = Math.PI, P = { c: [1, 1, 1], r: 0.82, k: 1 }, DARK = { c: [0.02, 0.021, 0.018], r: 0.85 }, STEEL = { c: [0.075, 0.072, 0.066], r: 0.55, m: 0.7 }, RUB = { c: [0.016, 0.016, 0.015], r: 0.88 }, MUD = { c: [0.085, 0.072, 0.052], r: 0.95 }, GLASS = { c: [0.01, 0.014, 0.016], r: 0.06, k: 2 }, BAG = { c: [0.115, 0.105, 0.062], r: 0.95 }, WOOD = { c: [0.15, 0.085, 0.04], r: 0.8 }, HOLE = { c: [0.004, 0.004, 0.004], r: 1 };
const mir = (p) => [-p[0], p[1], p[2]];
// a body between two outlines, given for the left half from the front to the back; the right half is its mirror image
function loft(K, lo, hi, mat, { bottom = false, top = true, front = true, back = true, hole = -1 } = {}) {
  const n = lo.length; for (let i = 0; i < n - 1; i++) { K.face(lo[i], lo[i + 1], hi[i + 1], hi[i], mat, { both: true }); if (top && i !== hole) K.face(mir(hi[i]), hi[i], hi[i + 1], mir(hi[i + 1]), mat); if (bottom) K.face(lo[i], mir(lo[i]), mir(lo[i + 1]), lo[i + 1], DARK); }
  if (front) K.face(mir(lo[0]), lo[0], hi[0], mir(hi[0]), mat); if (back) K.face(lo[n - 1], mir(lo[n - 1]), mir(hi[n - 1]), hi[n - 1], mat);
}
// something round about the y or z axis: profile = [[along the axis, radius], …], along the axis from low to high
const round = (K, axis, prof, n, mat, c = [0, 0, 0], both = false) => K.grid(n, prof.length, (i, j) => { const a = (i / n) * 2 * PI, [l, r] = prof[j], s = Math.sin(a) * r, q = Math.cos(a) * r; return axis === 'y' ? [c[0] + s, c[1] + l, c[2] + q] : [c[0] + q, c[1] + s, c[2] + l]; }, mat, { wi: true, both });
// a plate with a round hole: q = its four corners in walking order, c = middle of the hole
function holed(K, q, c, r, n, mat) {
  const A = []; for (let i = 0; i < n; i++) A.push((i / n) * 2 * PI); for (const p of q) A.push((Math.atan2(p[0] - c[0], p[2] - c[2]) + 2 * PI) % (2 * PI)); A.sort((a, b) => a - b);
  const rim = (a) => { const s = Math.sin(a), k = Math.cos(a); let t = 1e9; for (let i = 0; i < 4; i++) { const p = q[i], e = q[(i + 1) % 4], dx = e[0] - p[0], dz = e[2] - p[2], w = s * dz - k * dx; if (Math.abs(w) < 1e-9) continue; const d = ((p[0] - c[0]) * dz - (p[2] - c[2]) * dx) / w; if (d > 0 && d < t) t = d; } return [c[0] + s * t, 0, c[2] + k * t]; };
  const lift = (p) => [p[0], q[0][1] + ((q[2][1] - q[0][1]) * (p[2] - q[0][2])) / (q[2][2] - q[0][2]), p[2]]; for (let i = 0; i < A.length; i++) { const a = A[i], b = i + 1 < A.length ? A[i + 1] : A[0] + 2 * PI; if (b - a < 1e-6) continue; K.face(lift([c[0] + Math.sin(a) * r, 0, c[2] + Math.cos(a) * r]), lift(rim(a)), lift(rim(b)), lift([c[0] + Math.sin(b) * r, 0, c[2] + Math.cos(b) * r]), mat); }
}
const rod = (K, path, r = 0.011, n = 5) => K.tube(path, r, STEEL, { n });
const hatch = (K, x, y, z, r, n) => { round(K, 'y', [[0, r + 0.07], [0.05, r + 0.07], [0.06, r + 0.02], [0.05, r], [0.085, r - 0.03], [0.09, 0.001]], n, P, [x, y, z]); K.box([x, y + 0.1, z - r * 0.5], [0.09, 0.012, 0.02], STEEL); K.box([x, y + 0.075, z - r - 0.05], [0.12, 0.035, 0.05], P, { bevel: 0.01 }); };

// ---------- where one can stand and hold on (tankclimb.js puts hands and feet there) ----------
// Hull: x to the left, z forward, y above the road. SIDE: outer face of the skirts, EDGE: edge of the deck. Turret: 0 = middle of its ring.
export const SIDE = 1.787, EDGE = 1.72, HATCH = [0.52, 0.76, -0.41], RIM = 0.3, HINGE = [0.52, 0.825, -0.41 + RIM + 0.035], LID = 1.6, BOX = [1.34, 1.54, 0.62, -1.48, -0.52], RAIL = [1.15, 0.83, -0.36, -0.98];
// climbing irons: where on the hull they hang (x, z), the way in (fx, fz) and their rungs [height, how far they stand out]; top: the edge above them
export const IRONS = []; for (const s of [1, -1]) for (const z of [1.65, 0.8, -0.7, -1.3]) IRONS.push({ x: s * SIDE, z, fx: -s, fz: 0, rungs: [[0.47, 0.015], [0.94, 0.07]], edge: SIDE - EDGE }); for (const s of [1, -1]) IRONS.push({ x: s * 0.95, z: 3.44, fx: 0, fz: -1, rungs: [[0.5, 0.035]], edge: 0.02 }); IRONS.push({ x: -0.96, z: -3.5, fx: 0, fz: 1, rungs: [[0.47, 0.05], [0.94, 0.05]], edge: 0.08 });
const mixTo = (a, b, z0, z1, z) => a + (b - a) * Math.max(0, Math.min(1, (z - z0) / (z1 - z0)));
export function deckTop(x, z) { // height of the hull's upper side
  const a = Math.abs(x); if (a > 1.3 && a < 1.7 && z > -2.83 && z < -1.57) return 1.7; if (a > 1.34 && a < 1.7 && z > 1 && z < 1.7) return 1.49; if (Math.hypot(x, z - 1.42) < 0.33) return 1.48; if (a < 1.25 && z < -1.5 && z > -3.3) return mixTo(1.52, 1.54, -3.26, -1.62, z);
  return z > 1.74 ? mixTo(1.39, 1.03, 1.74, 3.44, z) : mixTo(1.44, 1.39, -3.42, 1.74, z);
}
export const roofTop = (z) => (z > 0.6 ? mixTo(0.74, 0.63, 0.6, 1.4, z) : z > -0.72 ? mixTo(0.78, 0.74, -0.72, 0.6, z) : mixTo(0.76, 0.78, -1.98, -0.72, z)); // height of the turret's roof

// ---------- running gear ----------
const TX = 1.43, TW = 0.3, R = 0.36, WZ = [2.28, 1.52, 0.76, 0, -0.76, -1.52, -2.28], IDLER = [3.02, 0.8, 0.33], DRIVE = [-3.06, 0.82, 0.32], OFF = 0.045;
// the closed line the track runs along: a rubber band round all wheels. [z, y], evenly spaced; goes to the back along the ground and to the front on top
function trackPath(n) {
  const pts = []; for (const [z, y, r] of [IDLER, DRIVE, ...WZ.map((z) => [z, R + OFF + 0.02, R])]) for (let i = 0; i < 48; i++) { const a = (i / 48) * 2 * PI; pts.push([z + Math.cos(a) * (r + OFF), y + Math.sin(a) * (r + OFF)]); }
  pts.sort((a, b) => a[0] - b[0] || a[1] - b[1]); const cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]), half = (L) => { const h = []; for (const p of L) { while (h.length > 1 && cr(h[h.length - 2], h[h.length - 1], p) <= 0) h.pop(); h.push(p); } h.pop(); return h; };
  const hull = [...half(pts), ...half(pts.slice().reverse())].reverse(); // clockwise seen from the left: front bottom -> back bottom -> top
  const L = [0]; for (let i = 0; i < hull.length; i++) { const a = hull[i], b = hull[(i + 1) % hull.length]; L.push(L[i] + Math.hypot(b[0] - a[0], b[1] - a[1])); } const len = L[hull.length], out = []; let k = 0;
  for (let i = 0; i < n; i++) { const s = (i / n) * len; while (L[k + 1] < s) k++; const a = hull[k], b = hull[(k + 1) % hull.length], t = (s - L[k]) / (L[k + 1] - L[k] || 1); out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); }
  out.len = len; return out;
}
export const LINKS = 88, PATH = trackPath(LINKS * 4), PITCH = PATH.len / LINKS;
const at = (s, o) => { const n = PATH.length, u = (((s / PATH.len) % 1) + 1) % 1 * n, i = Math.floor(u), t = u - i, a = PATH[i % n], b = PATH[(i + 1) % n]; o[0] = a[0] + (b[0] - a[0]) * t; o[1] = a[1] + (b[1] - a[1]) * t; return o; };

function link() { // z along the track, +y away from the wheels
  const K = new Skin(300), h = PITCH / 2; K.box([0, 0, 0], [TW, 0.02, h * 0.86], MUD, { skip: 'y-' }); K.box([0, -0.021, 0], [TW, 0.002, h * 0.86], STEEL, { skip: 'y+' });
  for (const s of [1, -1]) K.box([s * TW * 0.52, 0.03, 0], [TW * 0.4, 0.016, h * 0.62], RUB, { bevel: 0.006, skip: 'y-' }); K.box([0, 0.032, 0], [TW * 0.98, 0.012, 0.012], MUD, { skip: 'y-' });
  for (const s of [1, -1]) K.box([s * (TW + 0.012), 0, h], [0.02, 0.028, 0.03], STEEL); K.box([0, -0.055, 0], [0.028, 0.04, 0.03], STEEL, { bevel: 0.01, skip: 'y+' }); return K;
}
function roadWheel(n) { // axis along x, outer face at +x; seen from both sides
  const K = new Skin(900), h = 0.13, r = R; K.lathe([[-h, r * 0.8], [-h, r - 0.012], [-h + 0.012, r], [h - 0.012, r], [h, r - 0.012], [h, r * 0.8]].reverse(), n, RUB); K.lathe([[-h, 0.001], [-h, r * 0.8]].reverse(), n, DARK);
  K.lathe([[h, r * 0.8], [h - 0.02, r * 0.76], [h - 0.085, r * 0.62], [h - 0.08, r * 0.4], [h - 0.02, r * 0.34], [h + 0.02, r * 0.3], [h + 0.03, r * 0.2], [h + 0.032, 0.001]].reverse(), n, P);
  for (let i = 0; i < 8; i++) { const a = (i / 8) * 2 * PI; K.box([h - 0.074, Math.sin(a) * r * 0.51, Math.cos(a) * r * 0.51], [0.012, 0.016, 0.016], STEEL); } return K;
}
function sprocket(n) {
  const K = new Skin(900), h = 0.17, r = DRIVE[2]; K.lathe([[-h, 0.001], [-h, r * 0.86], [h, r * 0.86], [h, r * 0.62], [h - 0.05, r * 0.56], [h - 0.04, r * 0.34], [h + 0.03, r * 0.3], [h + 0.035, 0.001]].reverse(), n, P);
  for (const x of [-h + 0.03, h - 0.03]) for (let i = 0; i < 12; i++) { const a = (i / 12) * 2 * PI, c = Math.cos(a), s = Math.sin(a), T = (q) => [q[0], s * q[2] + c * q[1], c * q[2] - s * q[1]]; K.box([x, 0, r * 0.94], [0.022, 0.03, 0.05], STEEL, { turn: T }); } return K;
}

// ---------- hull ----------
const TOP = 1.44, RING = [0, TOP, 0.06], TRUN = [0, 0.38, 1.36]; // turret ring in the hull, gun bearing in the turret
function hull(lod) {
  const K = new Skin(6000), near = lod === 0; K.shade = (x, y, z, nx, ny) => Math.min(1, (0.5 + 0.55 * Math.min(1, y / 1.25)) * (ny < -0.5 ? 0.5 : 1));
  loft(K, [[1.1, 0.44, 2.72], [1.1, 0.42, -3.1]], [[1.1, 0.98, 3.44], [1.1, 1.02, -3.5]], P, { bottom: true, top: false });
  loft(K, [[1.72, 0.98, 3.42], [1.72, 1.02, 1.72], [1.72, 1.04, -3.46]], [[1.72, 1.03, 3.44], [1.72, 1.39, 1.74], [1.72, TOP, -3.42]], P, { bottom: true });
  loft(K, [[1.3, TOP, -1.5], [1.3, TOP, -3.3]], [[1.2, TOP + 0.1, -1.62], [1.2, TOP + 0.08, -3.26]], P);
  if (lod < 2) {
    for (let i = 0; i < (near ? 11 : 5); i++) for (const s of [1, -1]) K.box([s * 0.6, TOP + 0.1, -1.85 - (i / (near ? 10 : 4)) * 1.2], [0.46, 0.014, near ? 0.034 : 0.07], DARK, { skip: 'y-', turn: near ? (p) => [p[0], p[1] + (p[2] + 1.85 + (i / 10) * 1.2) * 0.35 - 0.006 * i / 10, p[2]] : null }); // engine grilles
    for (let i = 0; i < 6; i++) for (const s of [1, -1]) { const z = 2.72 - i * 1.07; K.box([s * 1.765, 1.0 - (i === 0 ? -0.05 : 0), z], [0.022, i === 0 ? 0.25 : 0.3, 0.52], P, { bevel: near ? 0.012 : 0 }); if (near) { for (const q of [-0.34, 0.34]) K.box([s * 1.79, 1.24, z + q], [0.008, 0.02, 0.05], STEEL); K.box([s * 1.768, 0.67, z], [0.012, 0.055, 0.515], RUB); } } // side skirts
    for (const s of [1, -1]) { // lamps behind a guard, mudguards, tool boxes, tow hooks
      K.box([s * 1.25, 1.16, 3.1], [0.13, 0.075, 0.08], P, { bevel: 0.015 }); K.box([s * 1.25, 1.17, 3.185], [0.1, 0.055, 0.01], { c: [0.55, 0.56, 0.54], r: 0.12, k: 2 }, { bevel: 0.02 }); if (near) for (const q of [-0.16, 0.16]) K.tube([[s * 1.25 + q, 1.08, 3.24], [s * 1.25 + q, 1.27, 3.2], [s * 1.25 + q, 1.3, 3.02]], 0.011, STEEL, { n: 5 });
      K.box([s * 1.42, 0.95, 3.47], [0.3, 0.012, 0.06], RUB, { turn: (p) => [p[0], p[1] - (p[2] - 3.42) * 1.5, p[2]] }); K.box([s * 1.42, 0.86, -3.52], [0.3, 0.17, 0.012], RUB); K.box([s * 0.75, 0.72, 3.18], [0.06, 0.1, 0.09], STEEL, { bevel: 0.02 }); K.box([s * 0.75, 0.68, -3.4], [0.06, 0.1, 0.1], STEEL, { bevel: 0.02 });
      K.box([s * 1.48, 1.13, -3.48], [0.13, 0.05, 0.015], DARK); K.box([s * 1.53, 1.13, -3.497], [0.05, 0.03, 0.008], { c: [0.32, 0.012, 0.012], r: 0.15, k: 2, l: 12 }, { skip: 'z+' }); K.box([s * 1.42, 1.13, -3.497], [0.035, 0.03, 0.008], { c: [0.5, 0.2, 0.02], r: 0.2, k: 2, l: 7 }, { skip: 'z+' });
      K.box([s * 1.5, TOP + 0.13, -2.2], [0.19, 0.13, 0.62], P, { bevel: 0.02 }); if (near) { K.box([s * 1.5, TOP + 0.265, -1.95], [0.2, 0.01, 0.02], STEEL); K.box([s * 1.5, TOP + 0.265, -2.45], [0.2, 0.01, 0.02], STEEL); K.box([s * 1.52, 1.42, 1.35], [0.17, 0.07, 0.34], P, { bevel: 0.02 }); }
    }
    for (const q of IRONS) for (const [y, o] of q.rungs) { const at = (d, h, w) => [q.x - q.fx * d + (q.fx ? 0 : w), h, q.z - q.fz * d + (q.fx ? w : 0)], up = y < 0.6 ? (q.fx ? 0.24 : 0.46) : 0.07; rod(K, [at(0.004, y + up, -0.13), at(o, y, -0.13), at(o, y, 0.13), at(0.004, y + up, 0.13)], near ? 0.012 : 0.014, near ? 5 : 3); }
    K.box([0, 0.78, -3.44], [0.62, 0.17, 0.06], DARK); for (let i = 0; i < (near ? 6 : 2); i++) K.box([0, 0.66 + i * (near ? 0.05 : 0.2), -3.51], [0.6, 0.012, 0.03], STEEL); K.box([0.92, 0.9, -3.5], [0.1, 0.13, 0.05], P, { bevel: 0.015 }); // exhaust, telephone box
  }
  if (near) {
    hatch(K, 0, 1.4, 1.42, 0.25, 18); for (const [x, a] of [[-0.3, 0.4], [0, 0], [0.3, -0.4]]) { const c = Math.cos(a), s = Math.sin(a), T = (p) => [x + p[0] * c + p[2] * s, p[1], 1.84 + p[2] * c - p[0] * s]; K.box([0, 1.43, 0], [0.09, 0.04, 0.045], P, { turn: T, bevel: 0.01 }); K.box([0, 1.438, 0.047], [0.07, 0.022, 0.003], GLASS, { turn: T }); }
    for (const s of [1, -1]) K.tube([[s * 1.02, 1.3, 2.2], [s * 1.06, 1.25, 2.5], [s * 1.0, 1.2, 2.75], [s * 0.7, 1.19, 2.86], [s * 0.2, 1.16, 2.98]], 0.02, STEEL, { n: 6 }); K.tube([[1.62, TOP + 0.03, 1.0], [1.6, TOP + 0.035, 0.2], [1.63, TOP + 0.03, -0.7], [1.58, TOP + 0.035, -1.5]], 0.022, STEEL, { n: 6 });
    K.box([-1.6, TOP + 0.03, 0.3], [0.03, 0.02, 0.62], WOOD, { bevel: 0.01 }); K.box([-1.6, TOP + 0.03, 1.0], [0.08, 0.015, 0.13], STEEL, { bevel: 0.01 }); K.box([-1.6, TOP + 0.03, -0.75], [0.02, 0.02, 0.3], STEEL); K.box([0, 1.195, 2.86], [0.34, 0.03, 0.11], STEEL, { bevel: 0.01, turn: (p) => [p[0], p[1] - (p[2] - 2.86) * 0.21, p[2]] }); // spade, crowbar, spare link
    for (const z of [3.02, 2.9]) K.box([-0.72, 1.17 - (z - 2.95) * 0.21, z], [0.17, 0.026, 0.05], MUD, { bevel: 0.01 });
  } else { // tracks and wheels stand still in these two levels
    const n = lod === 1 ? 44 : 18, w = TW; for (const s of [1, -1]) {
      K.grid(n, 4, (i, j) => { const o = at((i / n) * PATH.len, [0, 0]), a = at((i / n) * PATH.len + 0.05, [0, 0]), b = at((i / n) * PATH.len - 0.05, [0, 0]), l = Math.hypot(a[0] - b[0], a[1] - b[1]) || 1, nz = -(a[1] - b[1]) / l * -1, ny = (a[0] - b[0]) / l * -1, q = j === 0 || j === 3 ? -0.03 : 0.035; return [s * TX + (j < 2 ? -w : w), o[1] + ny * q, o[0] + nz * q]; }, MUD, { wi: true, flip: true });
      for (const [z, y, r] of [...WZ.map((z) => [z, R + OFF + 0.02, R]), IDLER, DRIVE]) { const m = lod === 1 ? 12 : 7; K.lathe([[0.1, r * 0.98], [0.13, r * 0.95], [0.12, r * 0.6], [0.14, 0.001]].reverse().map(([x, q]) => [s * x, q]), m, lod === 1 ? P : DARK, { c: [s * TX, y, z] }); }
    }
  }
  return K;
}
// ---------- turret: 0 = middle of the ring ----------
function turret(lod, open = false) {
  const K = new Skin(5000), near = lod === 0; K.shade = (x, y, z, nx, ny) => (0.72 + 0.28 * Math.min(1, y / 0.6)) * (ny < -0.5 ? 0.45 : 1);
  if (lod < 2) round(K, 'y', [[-0.02, 1.12], [0.1, 1.12]], near ? 30 : 14, DARK);
  loft(K, [[0.5, 0.1, 1.72], [1.36, 0.08, 0.86], [1.5, 0.08, -0.7], [1.22, 0.1, -2.06]], [[0.46, 0.63, 1.4], [1.2, 0.74, 0.6], [1.28, 0.78, -0.72], [1.04, 0.76, -1.98]], P, { bottom: true, hole: open ? 1 : -1 });
  if (lod === 2) { K.box([0, 0.38, 1.7], [0.36, 0.2, 0.26], P); K.box([0, 0.36, -2.32], [1.02, 0.2, 0.26], BAG); return K; }
  for (const s of [1, -1]) { // add-on armour on the cheeks, smoke launchers
    K.face([s > 0 ? 0.56 : -1.4, 0.13, s > 0 ? 1.7 : 0.84], [s > 0 ? 1.4 : -0.56, 0.13, s > 0 ? 0.84 : 1.7], [s > 0 ? 1.28 : -0.54, 0.66, s > 0 ? 0.64 : 1.42], [s > 0 ? 0.54 : -1.28, 0.66, s > 0 ? 1.42 : 0.64], P); for (let r = 0; r < 2; r++) for (let i = 0; i < 3; i++) { const x = s * (1.36 + r * 0.02), y = 0.42 + r * 0.15, z = 0.34 - i * 0.13; K.tube([[x, y, z], [x + s * 0.17, y + 0.07, z + 0.12]], 0.044, STEEL, { n: near ? 8 : 5 }); }
    K.box([s * 1.42, 0.44, 0.2], [0.03, 0.14, 0.24], STEEL); K.box([s * 1.44, 0.42, -1.0], [0.1, 0.2, 0.48], P, { bevel: 0.02 }); if (near) { K.box([s * 1.545, 0.42, -1.0], [0.006, 0.16, 0.012], STEEL); K.box([s * 1.545, 0.52, -0.75], [0.008, 0.03, 0.03], STEEL); K.box([s * 1.545, 0.52, -1.25], [0.008, 0.03, 0.03], STEEL); }
    K.tube([[s * 1.1, 0.76, -1.85], [s * 1.12, 1.1, -1.9], [s * 1.16, 2.5, -2.2]], (t) => 0.012 - 0.007 * t, DARK, { n: 4 });
  }
  K.box([0, 0.38, 1.66], [0.4, 0.23, 0.24], P, { bevel: 0.05 }); // housing of the gun bearing
  if (open) { // loader: a ring around a dark shaft, the lid is drawn by itself (lid())
    const [x, y, z] = HATCH, n = near ? 20 : 12, r = RIM - 0.015, D = 0.62; holed(K, [[-1.2, 0.74, 0.6], [1.2, 0.74, 0.6], [1.28, 0.78, -0.72], [-1.28, 0.78, -0.72]], [x, 0, z], RIM, n, P); round(K, 'y', [[-0.01, RIM + 0.07], [0.05, RIM + 0.07], [0.06, RIM + 0.02], [0.05, r], [-0.02, r]], n, P, [x, y, z]); const was = K.shade; K.shade = (a, b) => Math.max(0.02, 0.5 + (b - y) * 1.4);
    round(K, 'y', [[-0.02, r], [-D, r]], n, { c: [0.05, 0.052, 0.046], r: 0.9 }, [x, y, z]); K.shade = was; K.box([x, y - D, z], [r, 0.004, r], HOLE);
  } else hatch(K, HATCH[0], HATCH[1], HATCH[2], RIM, near ? 20 : 10);
  for (const s of [1, -1]) { rod(K, [[s * (RAIL[0] + 0.02), 0.755, RAIL[2]], [s * RAIL[0], RAIL[1], RAIL[2] - 0.05], [s * RAIL[0], RAIL[1], RAIL[3] + 0.05], [s * (RAIL[0] + 0.02), 0.755, RAIL[3]]], 0.012, near ? 6 : 3); } // to hold on to while climbing up
  round(K, 'y', [[0, 0.42], [0.2, 0.4], [0.23, 0.36], [0.2, 0.3], [0.25, 0.28], [0.27, 0.001]], near ? 22 : 10, P, [-0.5, 0.75, -0.4]); // commander's cupola with its ring of windows
  if (near) for (let i = 0; i < 8; i++) { const a = (i / 8) * 2 * PI, c = Math.cos(a), s = Math.sin(a), T = (p) => [-0.5 + p[0] * c + p[2] * s, p[1], -0.4 + p[2] * c - p[0] * s]; K.box([0, 0.88, 0.4], [0.075, 0.045, 0.03], P, { turn: T, bevel: 0.01 }); K.box([0, 0.885, 0.432], [0.058, 0.026, 0.003], GLASS, { turn: T }); }
  K.box([-0.72, 0.86, 0.72], [0.17, 0.14, 0.2], P, { bevel: 0.025 }); K.box([-0.72, 0.88, 0.922], [0.11, 0.075, 0.004], GLASS); K.box([0.2, 0.86, 0.1], [0.1, 0.16, 0.12], P, { bevel: 0.03 }); K.box([0.2, 0.9, 0.224], [0.06, 0.06, 0.004], GLASS); // sights
  K.box([0.52, 0.96, 0.16], [0.03, 0.12, 0.03], STEEL); K.box([0.52, 1.1, 0.26], [0.045, 0.06, 0.28], DARK, { bevel: 0.01 }); K.tube([[0.52, 1.11, 0.52], [0.52, 1.11, 1.21]], 0.019, STEEL, { n: near ? 8 : 5 }); K.box([0.65, 1.06, 0.21], [0.07, 0.07, 0.11], P); // machine gun, clear of the open lid
  // basket at the back with the crew's things
  for (const y of near ? [0.2, 0.4, 0.6] : [0.4]) K.tube([[1.0, y, -2.02], [1.0, y, -2.62], [-1.0, y, -2.62], [-1.0, y, -2.02]], 0.014, STEEL, { n: 5 }); for (const x of near ? [-1, -0.5, 0, 0.5, 1] : [-1, 1]) K.tube([[x, 0.18, -2.62], [x, 0.62, -2.62]], 0.012, STEEL, { n: 4 }); K.box([0, 0.17, -2.32], [1.0, 0.012, 0.3], STEEL);
  K.blob([0.52, 0.36, -2.32], [0.42, 0.17, 0.22], BAG, { e: 0.55, ni: near ? 12 : 6, nj: near ? 7 : 4 }); K.blob([-0.42, 0.33, -2.3], [0.36, 0.14, 0.2], { ...BAG, c: [0.07, 0.075, 0.045] }, { e: 0.5, ni: near ? 12 : 6, nj: near ? 7 : 4 }); K.box([-0.86, 0.36, -2.34], [0.09, 0.17, 0.16], P, { bevel: 0.02 });
  if (near) { for (const x of [0.3, 0.75]) K.box([x, 0.37, -2.32], [0.016, 0.175, 0.225], DARK, { bevel: 0.01 }); for (let i = 0; i < 4; i++) K.box([1.47 - i * 0.001, 0.36, 0.62 - i * 0.17], [0.03, 0.15, 0.075], MUD, { bevel: 0.01, turn: (p) => [p[0] - (0.62 - p[2]) * -0.03 - (p[1] - 0.1) * 0.24, p[1], p[2]] }); }
  return K;
}
// the loader's lid, 0 = its hinge at the front; it opens forwards
function lid(n) {
  const K = new Skin(600), z = -(RIM + 0.035); round(K, 'y', [[-0.008, RIM - 0.02], [-0.008, RIM], [0.022, RIM - 0.03], [0.027, 0.001]], n, P, [0, 0, z]); round(K, 'y', [[-0.008, RIM - 0.02], [-0.03, RIM - 0.045], [-0.03, 0.001]].reverse(), n, { c: [0.3, 0.3, 0.27], r: 0.7 }, [0, 0, z]);
  K.box([0, 0.0, -0.01], [0.12, 0.022, 0.045], P, { bevel: 0.008 }); rod(K, [[-0.07, 0.015, z - 0.16], [-0.07, 0.05, z - 0.16], [0.07, 0.05, z - 0.16], [0.07, 0.015, z - 0.16]], 0.009, 5); rod(K, [[-0.07, -0.025, z - 0.06], [-0.07, -0.07, z - 0.06], [0.07, -0.07, z - 0.06], [0.07, -0.025, z - 0.06]], 0.009, 5); return K;
}
const MUZZLE = 5.05; // from the bearing to the end of the barrel
function gun(lod) { // 0 = the bearing
  const K = new Skin(1600), n = [22, 12, 6][lod]; K.box([0, 0, 0.42], [0.3, 0.19, 0.2], P, { bevel: 0.05 }); if (lod < 2) K.box([-0.2, 0.05, 0.63], [0.03, 0.03, 0.03], HOLE);
  const s = []; for (let i = 0; i < (lod ? 1 : 4); i++) { const z = 0.95 + i * 0.44; s.push([z, 0.1], [z + 0.02, 0.105], [z + 0.4, 0.103], [z + 0.42, 0.098]); } // sleeve against the heat, in sections
  round(K, 'z', [[0.58, 0.001], [0.58, 0.15], [0.86, 0.13], [0.88, 0.1], ...s, [2.72, 0.096], [2.76, 0.135], [2.84, 0.15], [3.3, 0.15], [3.38, 0.135], [3.42, 0.092], [4.72, 0.08], [4.74, 0.098], [4.96, 0.1], [MUZZLE, 0.097], [MUZZLE, 0.062]], n, P); round(K, 'z', [[4.7, 0.062], [4.7, 0.001]], n, HOLE); if (lod < 2) { K.grid(n, 2, (i, j) => { const a = (i / n) * 2 * PI; return [Math.cos(a) * 0.061, Math.sin(a) * 0.061, j ? MUZZLE : 4.7]; }, HOLE, { wi: true, flip: true }); K.box([0, 0.125, 4.9], [0.03, 0.03, 0.03], STEEL); }
  return K;
}

let kit = null;
export function tankKit(T, geometryOf, lean) {
  if (kit) return kit; const L = lean ? [1, 1, 2] : [0, 1, 2], own = L[0], all = (f) => { const m = new Map(); return L.map((l) => { if (!m.has(l)) m.set(l, geometryOf(f(l, l === own))); return m.get(l); }); }, far = hull(2);
  return (kit = { type: 'tank', T, D: { second: '#4f4029', shift: 0 }, lods: all((l) => hull(l)), seat: [0.52, 0.55, -0.45], floorY: 0.5, wheelPos: [0.52, 0.95, 0], lampF: [1.25, 1.17, 3.2], lampR: [1.53, 1.13, -3.5], rim: 'truck', rimColor: new THREE.Color('#4e5438'), tyre: 0.3, inset: 0.2, far, tank: { lean, turret: all(turret), gun: all((l) => gun(l)), lid: geometryOf(lid(lean ? 12 : 20)), link: geometryOf(link()), wheel: geometryOf(roadWheel(lean ? 12 : 20)), drive: geometryOf(sprocket(lean ? 12 : 20)), farTurret: { far: turret(2) }, farGun: { far: gun(2) } } });
}

// ---------- the turret and tracks of one tank ----------
const _v = new THREE.Vector3(), _q = new THREE.Quaternion(), _m = new THREE.Matrix4(), _r = new THREE.Matrix4(), wrap = (a) => a - 2 * PI * Math.round(a / (2 * PI)), cl = (x, a, b) => (x < a ? a : x > b ? b : x);
export class Turret {
  constructor(v) { this.v = v; this.T = new THREE.Matrix4(); this.G = new THREE.Matrix4(); this.L = new THREE.Matrix4(); this.reset(); }
  reset() { this.yaw = 0; this.pitch = 0; this.lid = 0; /* 0 shut, 1 open */ this.busy = false; this.kick = 0; this.kickV = 0; this.load = 0; this.want = null; this.roll = [0, 0]; this.lost = 0; }
  // point: where to aim (world); null: the gun goes back to straight ahead. Turns at the speed of a real drive; returns how far it is off, in radians
  aim(point, dt, rate = 1.15) {
    let y = 0, p = 0.03; if (point) { const g = this.v.group; g.updateWorldMatrix(true, false); g.worldToLocal(_v.copy(point)); _v.x -= RING[0]; _v.y -= RING[1] + TRUN[1]; _v.z -= RING[2]; const d = Math.hypot(_v.x, _v.z); y = Math.atan2(_v.x, _v.z); p = Math.atan2(_v.y, Math.max(1, d - TRUN[2])); }
    p = cl(p, Math.abs(wrap(y)) > 2.3 ? 0 : -0.16, 0.42); const e = wrap(y - this.yaw), f = p - this.pitch, k = Math.min(1, dt * 9), s = rate * dt; this.turn = cl(e * k, -s, s); this.yaw = wrap(this.yaw + this.turn); this.pitch += cl(f * k, -0.6 * dt, 0.6 * dt); return Math.hypot(e, f);
  }
  shot() { this.kickV = 5.2; }
  update(dt) {
    const v = this.v, h = Math.min(dt, 0.05); this.load = Math.max(0, this.load - dt); this.kickV += (-130 * this.kick - 15 * this.kickV) * h; this.kick = Math.max(0, this.kick + this.kickV * h); if (v.dead && !this.lost) { this.lost = 1; this.tilt = [(Math.random() - 0.5) * 0.24, (Math.random() - 0.5) * 0.24]; this.pitch = -0.12; }
    const U = v.kinematic ? v.kinSpeed || 0 : v.speed || 0, w = v.dyn && !v.kinematic ? v.body.angvel().y : v.kinYawRate || 0; this.roll[0] += (U - w * TX) * dt; this.roll[1] += (U + w * TX) * dt;
  }
  // matrices of turret and gun in the world, for drawing and shooting
  place() {
    const W = this.v.group.matrixWorld, T = this.T.makeRotationY(this.yaw); T.setPosition(RING[0], RING[1], RING[2]); if (this.lost && this.tilt) { _r.makeRotationX(this.tilt[0]); T.multiply(_r); _r.makeRotationZ(this.tilt[1]); T.multiply(_r); } T.premultiply(W);
    _r.makeRotationX(-this.pitch); _r.setPosition(TRUN[0], TRUN[1], TRUN[2] - this.kick); this.G.multiplyMatrices(T, _r); this.L.makeRotationX(this.lid * LID).setPosition(HINGE[0], HINGE[1], HINGE[2]).premultiply(T); return this;
  }
  muzzle(pos, dir) { this.v.group.updateWorldMatrix(true, false); this.place(); if (dir) dir.set(0, 0, 1).transformDirection(this.G); return pos.set(0, 0, MUZZLE + this.kick).applyMatrix4(this.G); }
  hatch(o, up = 0) { this.v.group.updateWorldMatrix(true, false); this.place(); return o.set(HATCH[0], 0.8 + up, HATCH[2]).applyMatrix4(this.T); }
  // every link of both tracks and all wheels: put(which, matrix)
  gear(put) {
    const W = this.v.group.matrixWorld, a = [0, 0], b = [0, 0];
    for (const s of [0, 1]) { const x = s ? -TX : TX, ph = ((this.roll[s] % PITCH) + PITCH) % PITCH; for (let i = 0; i < LINKS; i++) { const u = i * PITCH + ph; at(u - PITCH * 0.5, a); at(u + PITCH * 0.5, b); const dz = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dz, dy) || 1, c = dz / l, n = dy / l; _m.set(1, 0, 0, x, 0, -c, n, (a[1] + b[1]) / 2, 0, n, c, (a[0] + b[0]) / 2, 0, 0, 0, 1); _m.elements[0] = -1; _m.premultiply(W); put('link', _m); }
      const spin = this.roll[s]; for (const [z, y, r, big] of GEAR) { _r.makeRotationX(s ? -spin / r : spin / r); if (s) { _m.makeRotationY(PI); _m.multiply(_r); } else _m.copy(_r); if (big !== r) { _q.identity(); _m.multiply(_S.makeScale(1, r / big, r / big)); } _m.setPosition(x, y, z); _m.premultiply(W); put(z === DRIVE[0] ? 'drive' : 'wheel', _m); } }
  }
}
const _S = new THREE.Matrix4(), GEAR = [...WZ.map((z) => [z, R + OFF + 0.02, R, R]), [IDLER[0], IDLER[1], IDLER[2], R], [DRIVE[0], DRIVE[1], DRIVE[2], DRIVE[2]]];
export { RING, TRUN, MUZZLE };
