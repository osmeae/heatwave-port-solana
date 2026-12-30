// How a hand closes around a thing. The recorded clips only know loose hands: a bat lay on an open palm and the left hand hung under the rifle. Whoever holds something
// gets his fingers bent here, on top of the loose fist of the running clip, after the clips are mixed and before the pose goes to the bones.
//   c.holdR, c.holdL = 'grip' (pistol grip, one finger at the trigger) · 'fist' (bat, machete) · 'ball' (grenade) · 'under' (fore-end of a long gun) · 'wrap' (second hand on a pistol) · 'point' (one finger out) · null
import { S } from './body.js';
import { NB } from './motion.js';

const R = Math.PI / 180;
// thumb, index, middle, ring and little finger: bend of the first joint (added to that of the loose fist), of the middle one and of the last one (from straight), degrees
const SHAPES = {
  grip: [[0, 28, 34], [-34, 46, 24], [6, 78, 52], [8, 80, 52], [8, 78, 52]],
  fist: [[0, 30, 40], [4, 78, 48], [8, 80, 50], [8, 80, 50], [8, 78, 50]],
  ball: [[-6, 26, 30], [-22, 50, 34], [-18, 52, 34], [-16, 54, 36], [-14, 54, 36]],
  under: [[-14, 12, 14], [-22, 58, 34], [-20, 60, 36], [-18, 60, 36], [-16, 58, 36]],
  point: [[0, 34, 36], [-26, 4, 4], [6, 80, 52], [8, 80, 52], [8, 78, 52]],
  wrap: [[-10, 10, 12], [-12, 66, 44], [-10, 68, 46], [-8, 68, 46], [-6, 66, 46]],
};
const made = new Map();
function shape(c, name, side) {
  const key = c.sex + name + side; let T = made.get(key); if (T) return T; const run = c.clips.fist, D = run.q || run.unpack(), A = SHAPES[name]; T = new Float64Array(60);
  for (let f = 0; f < 5; f++) for (let k = 0; k < 3; k++) {
    const i = (f * 3 + k) * 4, a = (A[f][k] * R) / 2, s = Math.sin(a), w = Math.cos(a); if (k) { T[i + 2] = s; T[i + 3] = w; continue; } // the outer joints are hinges
    const d = (Math.round(run.rate / 10) * NB + 22 + side * 15 + f * 3) * 4, l = Math.hypot(D[d], D[d + 1], D[d + 2], D[d + 3]) || 1, x = D[d] / l, y = D[d + 1] / l, z = D[d + 2] / l, q = D[d + 3] / l; T[i] = x * w + y * s; T[i + 1] = y * w - x * s; T[i + 2] = z * w + q * s; T[i + 3] = q * w - z * s;
  }
  made.set(key, T); return T;
}
export function closeHands(c, dt) {
  const H = c._hands || (c._hands = [{ n: null, w: 0 }, { n: null, w: 0 }]);
  for (let side = 0; side < 2; side++) {
    const want = (side ? c.holdR : c.holdL) || (c.hit ? 'fist' : side && c.act && c.act.K.hold) || null, h = H[side]; if (want && want !== h.n) { h.n = want; h.w *= 0.4; } h.w = want ? Math.min(1, h.w + dt * 7) : Math.max(0, h.w - dt * 7); if (h.w <= 0) continue;
    const T = shape(c, h.n, side), w = h.w * h.w * (3 - 2 * h.w), u = 1 - w; let j = (22 + side * 15) * 4;
    for (let i = 0; i < 60; i += 4, j += 4) { const v = S[j] * T[i] + S[j + 1] * T[i + 1] + S[j + 2] * T[i + 2] + S[j + 3] * T[i + 3] < 0 ? -w : w, a = S[j] * u + T[i] * v, b = S[j + 1] * u + T[i + 1] * v, d = S[j + 2] * u + T[i + 2] * v, e = S[j + 3] * u + T[i + 3] * v, l = Math.sqrt(a * a + b * b + d * d + e * e) || 1; S[j] = a / l; S[j + 1] = b / l; S[j + 2] = d / l; S[j + 3] = e / l; }
  }
}
