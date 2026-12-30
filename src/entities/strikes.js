// Blows: fists, a kick, bat and machete. Each is a short curve through a few poses of the whole body, not of an arm: it is loaded with the hips, let go from the ground up
// (hips, chest, shoulder, hand), lands with the weight behind it and swings through before it comes back. The feet stay where they are and the body turns over them.
//   c.hit = { K: STRIKES.cross, t: seconds since it began }       start(c, name) / next(c, weapon) choose one, poseTorso + poseArms are called by characters.js
// Columns of a table: time (0..1) | hips turn, chest turn, chest forward, chest sideways, hips forward (cm) | right hand x y z | left hand x y z   (cm, from the middle of the
// shoulders of somebody who stands upright: x = to his left, y = up, z = forward) or, for things in the hand: middle of the grip x y z | way of the blade x y z
// Turning is positive to the left (radians). at = when it lands, side = where it pushes the other one
// (radians, positive to the left), dmg = what a fist or a foot does.
import { X, G, turn, reach, rotV, aimJoint, frameJoint } from './body.js';
import { J } from './motion.js';
import { smooth, clamp } from '../core/utils.js';

const K = (dur, at, side, keys, o) => ({ dur, at, side, keys, dmg: 15, ...o });
export const STRIKES = {
  // left hand, quick, hardly any body
  jab: K(0.34, 0.38, 0, [
    [0, 0, -0.05, 0.06, 0, 0, -13, 4, 24, 13, 6, 30], [0.12, 0.06, 0.12, 0.05, 0, -1, -13, 6, 22, 15, 3, 22], [0.38, -0.2, -0.42, 0.14, 0, 7, -12, 8, 20, 3, 7, 66], [0.5, -0.2, -0.44, 0.14, 0, 7, -12, 8, 20, 3, 6, 64], [0.78, -0.04, -0.14, 0.08, 0, 2, -13, 5, 23, 13, 6, 32], [1, 0, -0.05, 0.05, 0, 0, -13, 2, 24, 13, 2, 28]], { dmg: 10 }),
  // right hand, from the back foot
  cross: K(0.44, 0.4, 0, [
    [0, 0, 0, 0.05, 0, 0, -13, 4, 24, 13, 6, 30], [0.17, -0.28, -0.34, 0.03, 0, -4, -21, -1, 11, 13, 8, 32], [0.4, 0.48, 0.62, 0.2, 0, 11, -2, 7, 67, 15, 7, 19], [0.52, 0.52, 0.68, 0.21, 0, 12, 2, 5, 66, 16, 6, 18], [0.8, 0.16, 0.2, 0.1, 0, 4, -13, 3, 30, 13, 4, 26], [1, 0, 0, 0.04, 0, 0, -14, 0, 24, 13, 2, 28]], { dmg: 17 }),
  // left hook: the arm stays bent, the hips do the work
  hook: K(0.48, 0.42, -0.9, [
    [0, 0, 0, 0.05, 0, 0, -13, 4, 24, 13, 6, 30], [0.2, 0.34, 0.42, 0.08, 0.06, -2, -13, 8, 22, 36, -4, 12], [0.42, -0.4, -0.5, 0.12, 0, 6, -13, 8, 18, 6, 8, 46], [0.58, -0.5, -0.66, 0.12, -0.04, 6, -14, 8, 18, -18, 8, 34], [0.82, -0.12, -0.16, 0.07, 0, 2, -13, 5, 23, 8, 6, 28], [1, 0, 0, 0.04, 0, 0, -13, 2, 24, 13, 2, 28]], { round: 1, dmg: 18 }),
  // from below with the right
  upper: K(0.5, 0.42, 0, [
    [0, 0, 0, 0.05, 0, 0, -13, 4, 24, 13, 6, 30], [0.22, -0.3, -0.38, 0.24, -0.08, -2, -22, -36, 10, 13, 8, 28], [0.42, 0.36, 0.46, 0.02, 0, 9, -6, 6, 42, 15, 6, 20], [0.58, 0.42, 0.52, -0.08, 0.02, 9, -4, 24, 36, 16, 5, 19], [0.84, 0.1, 0.12, 0.05, 0, 2, -13, 4, 26, 13, 4, 27], [1, 0, 0, 0.04, 0, 0, -13, 2, 24, 13, 2, 28]], { under: 1, dmg: 23 }),
  // a push kick with the right foot: leg = [height of the ankle, forward] in cm at the same times
  kick: K(0.66, 0.42, 0, [
    [0, 0, 0, 0.04, 0, 0, -13, 2, 24, 13, 4, 28], [0.22, 0.12, 0.05, 0.16, 0, 3, -16, 2, 20, 14, 6, 26], [0.42, 0.42, 0.12, -0.3, 0, 10, -24, -10, 8, 18, 0, 24], [0.54, 0.42, 0.12, -0.3, 0, 10, -26, -12, 6, 18, -2, 24], [0.76, 0.14, 0.05, 0.06, 0, 6, -16, 0, 20, 14, 3, 26], [1, 0, 0, 0.04, 0, 0, -13, 0, 24, 13, 2, 28]],
    { dmg: 20, leg: [[10, -8], [58, 22], [94, 88], [92, 86], [48, 34], [10, 4]] }),
  // the bat: from the right, back again from the left, and from above
  bat: K(0.62, 0.44, 1, [
    [0, 0, 0, 0.04, 0, 0, -18, -14, 22, -20, -30, 90], [0.24, -0.42, -0.66, 0.04, 0, -4, -26, 14, 2, -30, 70, -62], [0.44, 0.34, 0.42, 0.18, 0, 9, -2, -6, 44, 12, 8, 100], [0.56, 0.5, 0.8, 0.18, 0, 10, 20, -6, 34, 96, 6, 30], [0.72, 0.42, 0.72, 0.1, 0, 7, 28, 4, 14, 70, 34, -58], [1, 0.02, 0.04, 0.04, 0, 0, -12, -14, 24, 0, -20, 96]], { two: 1, blade: [1, 0, 0.2] }),
  batBack: K(0.6, 0.42, -1, [
    [0, 0.2, 0.34, 0.04, 0, 0, 14, -8, 22, 70, 20, -20], [0.2, 0.42, 0.7, 0.05, 0, -2, 27, 8, 8, 60, 50, -62], [0.42, -0.24, -0.34, 0.17, 0, 9, -2, -6, 45, -12, 6, 100], [0.54, -0.42, -0.72, 0.17, 0, 9, -22, -6, 32, -96, 6, 26], [0.72, -0.3, -0.6, 0.1, 0, 5, -28, 2, 14, -80, 26, -50], [1, 0, 0, 0.04, 0, 0, -18, -14, 22, -20, -30, 90]], { two: 1, blade: [-1, 0, 0.2] }),
  batDown: K(0.68, 0.46, 0, [
    [0, 0, 0, 0.04, 0, 0, -14, -10, 24, 0, 0, 100], [0.28, -0.14, -0.2, -0.22, 0, -6, -4, 36, 2, 4, 40, -92], [0.46, 0.14, 0.18, 0.34, 0, 12, 0, -4, 46, 2, -10, 100], [0.56, 0.18, 0.2, 0.5, 0, 13, 1, -26, 40, 6, -62, 78], [0.76, 0.1, 0.1, 0.24, 0, 6, -4, -24, 28, 4, -40, 90], [1, 0, 0, 0.04, 0, 0, -18, -14, 22, -20, -30, 90]], { two: 1, blade: [0, -1, 0.3] }),
  // the machete: down across the body, and back
  slash: K(0.5, 0.44, 0.7, [
    [0, 0, 0, 0.04, 0, 0, -24, -18, 15, -10, -60, 80], [0.24, -0.3, -0.52, -0.06, 0, -3, -32, 34, -6, -14, 78, -52], [0.44, 0.24, 0.34, 0.2, 0, 9, -4, 4, 50, 26, 4, 100], [0.56, 0.42, 0.66, 0.26, 0, 10, 20, -24, 34, 74, -58, 36], [0.74, 0.3, 0.46, 0.14, 0, 5, 14, -26, 20, 62, -66, 10], [1, 0, 0, 0.04, 0, 0, -24, -22, 14, -10, -66, 74]], { blade: [0.6, -0.8, 0.2] }),
  slashBack: K(0.46, 0.42, -1, [
    [0, 0.24, 0.4, 0.06, 0, 0, 14, -18, 22, 60, -50, 30], [0.2, 0.42, 0.72, 0.04, 0, -2, 26, 10, 8, 60, 50, -62], [0.42, -0.16, -0.26, 0.17, 0, 8, -4, 2, 52, -16, 4, 100], [0.54, -0.32, -0.6, 0.15, 0, 8, -34, 2, 34, -92, 2, 34], [0.74, -0.2, -0.36, 0.08, 0, 4, -36, -10, 14, -74, -20, 10], [1, 0, 0, 0.04, 0, 0, -24, -22, 14, -10, -66, 74]], { blade: [-1, 0, 0.2] }),
};
// what follows on what. A pause of a second starts a new row.
const ROWS = {
  fists: [['jab', 'cross', 'hook'], ['jab', 'cross', 'kick'], ['jab', 'jab', 'cross'], ['cross', 'hook', 'upper'], ['jab', 'hook', 'kick'], ['jab', 'cross', 'upper']],
  bat: [['bat', 'batBack', 'batDown'], ['bat', 'batBack', 'bat'], ['batDown', 'bat', 'batBack']],
  machete: [['slash', 'slashBack', 'slash'], ['slash', 'slashBack']],
};
export function start(c, name) { const S = STRIKES[name]; if (!S) return null; const B = c.hit; c.hit = { K: S, name, t: 0, w: 0, w0: B ? B.w : 0, leg: S.leg ? { S, t: 0 } : B && B.leg }; // (a leg that is still up comes down in its own time, though the fists go on)
  c.snap = 2; return S; }
export function next(c, weapon) {
  const R = ROWS[weapon]; let s = c.row; if (!s || s.w !== weapon || c.clock - s.last > 1 || s.i >= s.L.length) { let L = R[Math.floor(Math.random() * R.length)]; if (s && s.L === L) L = R[(R.indexOf(L) + 1) % R.length]; s = c.row = { w: weapon, L, i: 0, last: 0 }; }
  const name = s.L[s.i++], S = start(c, name); s.last = c.clock + S.dur; return S;
}

const V = new Float64Array(12), N = new Float64Array(12), D = new Float64Array(3), LEG = new Float64Array(2);
// a smooth way through all poses of a table: no stop at any of them. off = 1 when the rows begin with their time
function sample(rows, keys, t, off, o) {
  let i = 0; while (i < keys.length - 2 && t > keys[i + 1][0]) i++; const a = rows[i], b = rows[i + 1], p = rows[i - 1] || a, n = rows[i + 2] || b, ta = keys[i][0], h = keys[i + 1][0] - ta, dp = i ? keys[i + 1][0] - keys[i - 1][0] : 1, dn = keys[i + 2] ? keys[i + 2][0] - ta : 1, s = clamp((t - ta) / h, 0, 1), s2 = s * s, s3 = s2 * s, A = 2 * s3 - 3 * s2 + 1, B = s3 - 2 * s2 + s, C = 3 * s2 - 2 * s3, E = s3 - s2;
  for (let j = off; j < a.length; j++) o[j] = A * a[j] + (i ? (B * (b[j] - p[j]) * h) / dp : 0) + C * b[j] + (keys[i + 2] ? (E * (n[j] - a[j]) * h) / dn : 0); return o;
}
// before the joints are walked down: hips and chest. shift(x, y, z) moves the hips
export function poseTorso(c, dt, shift) {
  const H = c.hit; H.t += dt; const u = H.t / H.K.dur; if (u >= 1) { c.hit = null; return; } sample(H.K.keys, H.K.keys, u, 1, V); const w = (H.w = (H.w0 + (1 - H.w0) * smooth(0, 0.1, u)) * smooth(0, 0.36, 1 - u)), legs = 1 - 0.5 * c.gw, up = (V[2] - V[1] * legs) * 0.5 * w; c.snap = Math.max(c.snap, u < 0.75 ? 1.6 : 0.8);
  shift(0, -0.035 * w * legs, V[5] * 0.01 * w * legs); turn(J.pelvis, 0, 1, 0, V[1] * w * legs); turn(J.spine1, 0, 1, 0, up); turn(J.spine2, 0, 1, 0, up); turn(J.spine, 1, 0, 0, V[3] * 0.4 * w); turn(J.spine1, 1, 0, 0, V[3] * 0.6 * w); turn(J.spine1, 0, 0, 1, -V[4] * w); turn(J.neck, 0, 1, 0, -V[2] * 0.45 * w); turn(J.head, 0, 1, 0, -V[2] * 0.5 * w); turn(J.neck, 1, 0, 0, -V[3] * 0.6 * w); // (the eyes stay on the other one)
}
// after the feet have been put down: the hands, and the leg that kicks
export function poseArms(c, rig, dt) {
  const H = c.hit; if (!H) return; const S = H.K, u = H.t / S.dur, w = H.w, x0 = X[0], z0 = X[2], y0 = rig.shoulder - (rig.hip - X[1]) * 0.9; sample(S.keys, S.keys, u, 1, V); if (S.blade) return poseBlade(c, rig, S, u, w, x0, y0, z0);
  for (let l = 0; l < 2; l++) {
    const up = l ? J.lup : J.rup, s = l ? 1 : -1, h = (up + 2) * 3, e = h - 3, i = up * 3, o = l ? 9 : 6, tx = x0 + V[o] * 0.01, ty = y0 + V[o + 1] * 0.01, tz = z0 + V[o + 2] * 0.01, out = Math.hypot(tx - X[i], ty - X[i + 1], tz - X[i + 2]) / 0.5, round = l && S.round ? 1 : 0, under = !l && S.under ? 1 : 0;
    reach(rig, up, up + 1, up + 2, X[h] + (tx - X[h]) * w, X[h + 1] + (ty - X[h + 1]) * w, X[h + 2] + (tz - X[h + 2]) * w, s * (0.5 + round * 0.6) * w, -0.75 + round * 0.75, -0.8 + 0.6 * w);
    // the fist goes on where the forearm points; the palms look at each other in front of the chin, and down when a blow lands
    const p = smooth(0.55, 0.95, out) * (1 - round); c.hand(up + 2, X[h] - X[e], X[h + 1] - X[e + 1], X[h + 2] - X[e + 2], -s * (1 - p), under ? 0.6 : -p - 0.15, -under, w);
  }
  if (H.leg) {
    const L = H.leg, u = (L.t += dt) / L.S.dur; if (u >= 1) { H.leg = null; return; } sample(L.S.leg, L.S.keys, u, 0, LEG); const a = J.rfoot * 3, t = J.rtoe * 3, k = smooth(0.05, 0.2, u) * (1 - smooth(0.78, 0.98, u)), lift = smooth(0.2, 0.42, u) * (1 - smooth(0.56, 0.8, u)), f = c.feet.f[1];
    reach(rig, J.rthigh, J.rcalf, J.rfoot, X[a] + (X[J.rthigh * 3] * 0.6 - X[a]) * k, X[a + 1] + (LEG[0] * 0.01 - X[a + 1]) * k, X[a + 2] + (z0 + LEG[1] * 0.01 - X[a + 2]) * k, 0, 0.35, 1); rotV(D, G, a / 3 * 4, rig.off[t], rig.off[t + 1], rig.off[t + 2]); aimJoint(J.rfoot, D[0], D[1], D[2], -0.05, -0.5 + 1.35 * lift, 0.75, k);
    if (k > 0.05) { f.on = false; f.st = 0; f.way.live = false; } // (gait.js puts it down again)
  }
}
// One or two hands around a grip that swings. The palm looks where the outer end goes, and never flips: what it was a moment ago pulls it along
function poseBlade(c, rig, S, u, w, x0, y0, z0) {
  const H = c.hit, P = H.v || (H.v = [...S.blade]), n = Math.hypot(V[9], V[10], V[11]) || 1, bx = V[9] / n, by = V[10] / n, bz = V[11] / n; sample(S.keys, S.keys, Math.min(1, u + 0.03), 1, N); const m = Math.hypot(N[9], N[10], N[11]) || 1;
  let vx = N[6] - V[6] + (N[9] / m - bx) * 60, vy = N[7] - V[7] + (N[10] / m - by) * 60, vz = N[8] - V[8] + (N[11] / m - bz) * 60; const l = Math.hypot(vx, vy, vz), k = l < 0.6 ? 0 : 0.4 / l; if (k && vx * P[0] + vy * P[1] + vz * P[2] < -0.3 * l) { vx = -vx; vy = -vy; vz = -vz; }
  vx = P[0] * 0.6 + vx * k; vy = P[1] * 0.6 + vy * k; vz = P[2] * 0.6 + vz * k; const d = vx * bx + vy * by + vz * bz; vx -= d * bx; vy -= d * by; vz -= d * bz; const q = Math.hypot(vx, vy, vz) || 1; P[0] = vx /= q; P[1] = vy /= q; P[2] = vz /= q;
  for (let a = 0; a < (S.two ? 2 : 1); a++) {
    const up = a ? J.lup : J.rup, h = (up + 2) * 3, s = a ? -1 : 1, g = S.two ? (a ? -0.05 : 0.045) : 0; let yx = vx * s, yy = vy * s, yz = vz * s; const zx = bx * s, zy = by * s, zz = bz * s;
    if (!S.two) { yx = by * vz - bz * vy; yy = bz * vx - bx * vz; yz = bx * vy - by * vx; } // (a blade is led with its edge: the back of the hand lies to the side)
    const xx = yy * zz - yz * zy, xy = yz * zx - yx * zz, xz = yx * zy - yy * zx, tx = x0 + V[6] * 0.01 + bx * g - xx * 0.075 - yx * 0.035, ty = y0 + V[7] * 0.01 + by * g - xy * 0.075 - yy * 0.035, tz = z0 + V[8] * 0.01 + bz * g - xz * 0.075 - yz * 0.035;
    reach(rig, up, up + 1, up + 2, X[h] + (tx - X[h]) * w, X[h + 1] + (ty - X[h + 1]) * w, X[h + 2] + (tz - X[h + 2]) * w, (a ? 0.7 : -0.7) * w, -0.6, -0.8 + 0.65 * w); frameJoint(up + 2, xx, xy, xz, yx, yy, yz, zx, zy, zz, w);
  }
}
