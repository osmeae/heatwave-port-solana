// The floats of the carnival (parade.js): a deck over the bed of a pickup, cloth down to the road, bulbs round the edge, and a figure that one sees from the next crossing:
// a giant flamingo, a shark with a top hat, the sun itself. Everything of one float is one mesh.
import { fix, thing, TAU } from './stage.js';
import { loft, curve } from './loft.js';
import { bird } from './flock.js';

export const DECK = 1.24, SIDE = 1.42, REAR = -4.05, FRONT = -0.55; // deck: height, half width, from the tail to the back of the cab
const STRIPES = [[0xe8447c, 0xffd23d], [0x2f9fd0, 0xf4f1ea], [0xe8551c, 0x7c2ad8]], BULBS = [[3, 2.2, 0.6], [3, 0.7, 1.4], [0.6, 2, 3]], MID = (REAR + FRONT) / 2 - 0.15;
const B = 0x5a86a8, W = 0xdfe8ec, INK = 0x111111;
// a ring list, bigger and somewhere else
const put = (R, s, y, z) => R.map((q) => [q[0] * s, q[1] * s + y, q[2] * s + z, q[3] * s, q[4] * s, q[5]]);
const FIGURES = [
  (k) => { bird(k, 3.5, DECK + 0.52, MID - 0.05); for (let i = 0; i < 9; i++) { const a = (i / 9) * TAU; loft(k, [[Math.sin(a) * 0.95, DECK + 0.02, MID + Math.cos(a) * 1.35, 0.01, 0.01, 0x3f9a55], [Math.sin(a) * 0.95, DECK + 0.3, MID + Math.cos(a) * 1.35 + 0.05, 0.2, 0.05, 0x3f9a55], [Math.sin(a) * 0.95, DECK + 0.62, MID + Math.cos(a) * 1.35 + 0.18, 0.01, 0.01, 0x7cc46a]], 5); } },
  (k) => {
    const s = 0.76, y = DECK + 0.86, z = MID + 0.35, at = (R) => put(R, s, y, z); loft(k, curve(at([[0, 0.1, -3.1, 0.03, 0.08, B], [0, 0.06, -2.5, 0.2, 0.26, B], [0, 0, -1.5, 0.62, 0.7, B], [0, 0, -0.4, 0.86, 0.95, B], [0, 0.05, 0.6, 0.8, 0.86, B], [0, 0.15, 1.35, 0.5, 0.56, B], [0, 0.22, 1.85, 0.16, 0.2, B], [0, 0.24, 1.95, 0.02, 0.02, B]]), 2), 12);
    loft(k, curve(at([[0, -0.12, -1.9, 0.02, 0.02, W], [0, -0.3, -1.1, 0.55, 0.52, W], [0, -0.32, -0.2, 0.7, 0.66, W], [0, -0.24, 0.7, 0.6, 0.6, W], [0, -0.1, 1.25, 0.3, 0.3, W], [0, 0, 1.5, 0.02, 0.02, W]]), 2), 10); // the belly
    loft(k, at([[0, 0.75, -0.35, 0.09, 0.55, B], [0, 1.35, -0.75, 0.06, 0.34, B], [0, 1.9, -1.15, 0.01, 0.03, B]]), 6); loft(k, at([[0, 0.05, -2.75, 0.05, 0.3, B], [0, 0.75, -3.2, 0.05, 0.24, B], [0, 1.35, -3.65, 0.01, 0.03, B]]), 6); loft(k, at([[0, 0.05, -2.75, 0.05, 0.26, B], [0, -0.5, -3.1, 0.03, 0.14, B], [0, -0.75, -3.3, 0.01, 0.02, B]]), 6);
    const m = (x0, y0, z0, x1, y1, z1, c) => k.box(x0 * s, y0 * s + y, z0 * s + z, x1 * s, y1 * s + y, z1 * s + z, c); m(-0.46, -0.24, 0.9, 0.46, -0.06, 1.66, 0xb83a48); for (let i = -2; i <= 2; i++) { m(i * 0.17 - 0.05, -0.08, 1.5, i * 0.17 + 0.05, 0.05, 1.7, W); m(i * 0.17 - 0.05, -0.28, 1.52, i * 0.17 + 0.05, -0.17, 1.68, W); }
    for (const x of [-1, 1]) { loft(k, at([[x * 0.66, 0.36, 0.78, 0.01, 0.01, W], [x * 0.66, 0.36, 0.88, 0.1, 0.13, W], [x * 0.64, 0.36, 1.0, 0.09, 0.11, W], [x * 0.62, 0.36, 1.08, 0.01, 0.01, W]]), 8); m(x * 0.72 - 0.04, 0.3, 0.92, x * 0.72 + 0.04, 0.44, 1.04, INK); k.tri([x * 0.62 * s, -0.25 * s + y, 0.25 * s + z], [x * 1.45 * s, -0.62 * s + y, -0.75 * s + z], [x * 0.62 * s, -0.3 * s + y, -0.55 * s + z], [x * 0.3, 0.9, 0], B); k.tri([x * 0.62 * s, -0.27 * s + y, 0.25 * s + z], [x * 1.45 * s, -0.64 * s + y, -0.75 * s + z], [x * 0.62 * s, -0.32 * s + y, -0.55 * s + z], [x * -0.3, -0.9, 0], B); }
    const h = y + 0.86 * s, q = z + 0.42 * s; k.cyl(0, h, q, 0.56, 0.56, 0.06, 16, 0x17181b).cyl(0, h + 0.05, q, 0.36, 0.4, 0.66, 16, 0x17181b).cyl(0, h + 0.09, q, 0.385, 0.385, 0.13, 16, 0xc8322a);
  },
  (k) => {
    const y = DECK + 2.02, z = MID; loft(k, [[0, y, z - 0.22, 0.02, 0.02, 0xffb210], [0, y, z - 0.2, 0.7, 0.7, 0xffb210], [0, y, z - 0.08, 1.02, 1.02, 0xffb210], [0, y, z + 0.1, 1.02, 1.02, 0xffc83a], [0, y, z + 0.24, 0.72, 0.72, 0xffc83a], [0, y, z + 0.28, 0.02, 0.02, 0xffc83a]], 24);
    k.glow(); for (let i = 0; i < 14; i++) { const a = (i / 14) * TAU, s = Math.sin(a), c = Math.cos(a), r = i % 2 ? 1.85 : 1.55, o = [s * 1.1, y + c * 1.1], t = [s * r, y + c * r]; for (const f of [1, -1]) k.tri([o[0] - c * 0.21, o[1] + s * 0.21, z + f * 0.02], [o[0] + c * 0.21, o[1] - s * 0.21, z + f * 0.02], [t[0], t[1], z + f * 0.02], [0, 0, f], [1.7, 0.75, 0.12]); } k.glow(false);
    for (const x of [-1, 1]) { loft(k, [[x * 0.36, y + 0.22, z + 0.2, 0.01, 0.01, INK], [x * 0.36, y + 0.22, z + 0.27, 0.11, 0.17, INK], [x * 0.36, y + 0.22, z + 0.31, 0.01, 0.01, INK]], 10); loft(k, [[x * 0.62, y - 0.16, z + 0.14, 0.01, 0.01, 0xf0784a], [x * 0.62, y - 0.16, z + 0.25, 0.14, 0.12, 0xf0784a], [x * 0.62, y - 0.16, z + 0.27, 0.01, 0.01, 0xf0784a]], 10); }
    for (let i = -4; i <= 4; i++) { const a = i * 0.17, c = Math.cos(a) * 0.62; k.box(Math.sin(a) * 0.62 - 0.07, y - c + 0.04, z + 0.22, Math.sin(a) * 0.62 + 0.07, y - c + 0.13, z + 0.31, 0xb8281e); } k.cyl(0, DECK, z - 0.05, 0.13, 0.16, 1.1, 10, 0xd8a32c).cyl(0, DECK, z - 0.05, 0.7, 0.9, 0.3, 14, 0xe8551c);
  },
];
export function dressUp(E, v, i) {
  const col = STRIPES[i % 3], L = FRONT - REAR, m = thing(E, 0, 0, 0, 0, (k) => {
    k.box(-SIDE, DECK - 0.1, REAR, SIDE, DECK, FRONT, 0xf4f1ea, 0x9a5a3a); // cloth with a wavy lower edge
    const cloth = (n, f) => { for (let j = 0; j < n; j++) { const a = f(j / n), b = f((j + 0.5) / n), c = f((j + 1) / n), hx = c[0] - a[0], hz = c[1] - a[1], l = Math.hypot(hx, hz), N = [hz / l, 0, -hx / l]; if (N[0] * a[0] + N[2] * (a[1] - MID) < 0) { N[0] *= -1; N[2] *= -1; } k.quad([a[0], 0.3, a[1]], [b[0], 0.16, b[1]], [b[0], DECK, b[1]], [a[0], DECK, a[1]], N, col[j % 2]); k.quad([b[0], 0.16, b[1]], [c[0], 0.3, c[1]], [c[0], DECK, c[1]], [b[0], DECK, b[1]], N, col[j % 2]); } };
    for (const s of [-1, 1]) cloth(9, (t) => [s * SIDE, REAR + t * L]); cloth(8, (t) => [-SIDE + t * 2 * SIDE, REAR]);
    k.glow(); for (const s of [-1, 1]) for (let j = 0; j < 14; j++) { const z = REAR + 0.08 + (j / 13) * (L - 0.16); k.box(s * SIDE - 0.035, DECK, z - 0.035, s * SIDE + 0.035, DECK + 0.07, z + 0.035, BULBS[j % 3]); } for (let j = 1; j < 11; j++) { const x = -SIDE + (j / 11) * 2 * SIDE; k.box(x - 0.035, DECK, REAR, x + 0.035, DECK + 0.07, REAR + 0.07, BULBS[j % 3]); } k.glow(false); FIGURES[i % 3](k); });
  return fix(E, v, m);
}
// where people stand on it: beside the figure, left and right, at the front and at the back. [x, z]
export const SPOTS = [[0.95, FRONT - 0.42], [-0.95, FRONT - 0.42], [-1.1, REAR + 0.45], [1.1, REAR + 0.45]];
