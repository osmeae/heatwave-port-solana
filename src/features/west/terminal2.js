// The airport, second look: the hall gets a polished floor (kit.js: gloss), warm light, hanging signs, a flock of paper birds under the roof, trolleys and
// machines; the apron gets the markings every pilot needs: lead-in lines, stop bars, red safety zones, a service road, numbers on the ground, cones.
import { T2, POTS } from '../../world/isle.js';
import { HWX } from '../../core/hooks.js';
import { damp } from '../../core/utils.js';
import { TAU, dice } from './kit.js';

const F = 0.15, W0 = [0.8, 0.8, 0.78], YL = [0.86, 0.6, 0.05], RED = [0.62, 0.05, 0.04], DK = [0.05, 0.052, 0.058], TEAL = [0.08, 0.36, 0.46];

export function* hall(k, W) {
  const C = W.cells, { x0, x1, z0, z1, gates, gz } = T2, mid = (x0 + x1) / 2, r = dice(4242);
  // a flock of paper birds over the middle of the hall, on thin wires
  for (let i = 0; i < 74; i++) { const t = i / 73, x = mid - 34 + t * 68 + (r() - 0.5) * 5, z = 131 + Math.sin(t * 7.5) * 6.5 + (r() - 0.5) * 5, y = 8.3 + Math.sin(t * 9 + 1) * 0.9 + (r() - 0.5) * 1.1, a = Math.cos(t * 7.5) * 0.8 + Math.PI / 2 + (r() - 0.5) * 0.5, s = Math.sin(a), c = Math.cos(a), up = 0.16 + r() * 0.34, L = 0.5 + r() * 0.18, P = (f, l, h) => [x + s * f + c * l, y + h, z + c * f - s * l], col = r() < 0.12 ? [0.85, 0.25, 0.15] : r() < 0.2 ? [0.1, 0.5, 0.55] : [0.88, 0.88, 0.85]; for (const e of [-1, 1]) for (const o of [1, -1]) k.quad('vcolor', P(0.24, 0, 0), P(-0.16, 0, 0), P(-0.2, e * L, up), P(0.02, e * L, up), [0, o, 0], col); for (const o of [1, -1]) k.quad('vcolor', P(0.42, 0, 0.02), P(-0.42, 0, 0.05), P(-0.36, 0, -0.09), P(0.1, 0, -0.09), [c * o, 0, -s * o], col); k.small(); k.pipe('metal', [[x, y, z], [x, y + 3.2, z]], 0.004, 3); k.small(false); }
  // signs over the long walkway: gates to the left, arrivals to the right
  for (const x of [-1372, -1330, -1190, -1148]) { k.box('vcolor', x, 4.5, 130.5, 0.24, 1.15, 6.4, DK); for (const s of [-1, 1]) { gates.slice(0, 3).forEach((_, i) => k.sign(C['gate' + (i + (x < mid ? 1 : 3))], x + s * 0.13, 4.5, 128.4 + i * 2.1, 1.85, 0.6, (s * Math.PI) / 2, 'board')); } for (const z of [127.9, 133.1]) k.pipe('metal', [[x, 5.05, z], [x, 11, z]], 0.02, 5); }
  // light lines in the ceiling follow the columns; low sofas and big pots; trolleys and machines at the doors
  for (const z of [118.2, 146.8]) for (let x = x0 + 8; x < x1 - 6; x += 12) k.box('light', x, 4.42 + (z > 130 ? 6.1 : -0.12), z, 6.4, 0.05, 0.16, [1, 0.88, 0.68], true);
  for (const [x, z] of POTS) { k.prism('vcolor', x, z, 0.44, F, F + 0.72, 14, [0.16, 0.17, 0.18], false, 0.62); k.prism('vcolor', x, z, 0.6, F + 0.6, F + 0.66, 14, [0.04, 0.025, 0.015]); k.post(x, 0.55, z, 0.6, 0.45, 'prop'); } // what grows in them: world/planting.js
  const sofa = (x, z, w, c) => { k.box('vcolor', x, F + 0.24, z, w, 0.34, 0.95, c); k.box('vcolor', x, F + 0.6, z, w, 0.46, 0.2, c); for (const s of [-1, 1]) k.box('vcolor', x + s * (w / 2 - 0.1), F + 0.42, z, 0.2, 0.3, 0.95, c); k.solid(x, 0.5, z, w / 2, 0.4, 0.48, 'prop'); }; for (const [x, z] of [[-1384, 112.4], [-1300, 145.2], [-1220, 145.2], [-1136, 112.4], [-1276, 118.2], [-1244, 118.2]]) sofa(x, z, 3.4, r() < 0.5 ? TEAL : [0.5, 0.2, 0.1]);
  for (const d of [-1352, -1260, -1168]) { for (let i = 0; i < 7; i++) { const x = d + 5 + i * 0.32, z = 146.9; k.box('metal', x, F + 0.32, z, 0.05, 0.06, 0.95); k.box('metal', x, F + 0.62, z - 0.42, 0.05, 0.6, 0.05); k.pipe('vcolor', [[x, F + 1.02, z - 0.62], [x, F + 0.95, z - 0.4]], 0.02, 4, RED); } k.box('metal', d + 6, F + 0.98, 146.3, 2.4, 0.03, 0.03); for (const o of [0, 1.15]) { const x = d - 5.4 - o; k.block('vcolor', x, F + 0.95, 147.1, 1.0, 1.9, 0.75, o ? [0.6, 0.06, 0.06] : [0.05, 0.2, 0.45], 'building'); k.box('light', x - 0.14, F + 1.12, 146.71, 0.62, 1.2, 0.02, [0.75, 0.85, 0.95], true); } }
  yield;
  // ---------- apron ----------
  const y = 0.066, R = (a, b, c, d, col, h = y) => k.rect('sheet', Math.min(a, c), Math.min(b, d), Math.max(a, c), Math.max(b, d), h, col); gates.forEach((x, i) => {
    R(x - 0.32, -4, x + 0.32, gz + 6, DK); R(x - 0.16, -4, x + 0.16, gz + 6, YL, y + 0.02); for (let j = 0; j < 3; j++) R(x - 1.6, gz + 2 - j * 3, x + 1.6, gz + 2.3 - j * 3, YL, y + 0.02);
    for (const s of [-1, 1]) { R(x + s * 23, 30, x + s * 23.25, 101, RED); for (let q = 30; q < 100; q += 6) R(x + s * 23, q, x + s * 24.2, q + 0.22, RED); } R(x - 23, 30, x + 23, 30.25, RED); const u = C['gate' + (i + 1)]; if (u) { const [u0, v0, u1, v1] = u; k.quad('sign', [x + 3, y + 0.03, 26], [x + 12, y + 0.03, 26], [x + 12, y + 0.03, 23.1], [x + 3, y + 0.03, 23.1], [0, 1, 0], undefined, [u0, v0, u1, v0, u1, v1, u0, v1]); }
    for (let j = 0; j < 6; j++) { const cx = x + (j % 2 ? 17.5 : -17.5), cz = 48 + Math.floor(j / 2) * 13; k.prism('vcolor', cx, cz, 0.2, 0.05, 0.11, 6, DK); k.prism('vcolor', cx, cz, 0.15, 0.11, 0.38, 7, [0.95, 0.25, 0.03], false, 0.09); k.prism('vcolor', cx, cz, 0.09, 0.38, 0.52, 7, W0, false, 0.06); k.prism('vcolor', cx, cz, 0.06, 0.52, 0.72, 7, [0.95, 0.25, 0.03], true, 0.02); }
    k.block('vcolor', x + 14, 0.75, 92, 3.4, 1.15, 1.7, YL, 'prop'); k.box('vcolor', x + 14, 1.45, 92, 3.1, 0.24, 1.5, DK); k.pipe('vcolor', [[x + 12.4, 0.8, 92], [x + 9, 0.12, 90], [x + 5, 0.1, 84]], 0.05, 5, DK); // ground power
  });
  for (const z of [100.6, 107.2]) R(T2.ax0 + 8, z, T2.ax1 - 8, z + 0.18, W0); for (let x = T2.ax0 + 10; x < T2.ax1 - 10; x += 7) R(x, 103.9, x + 3.4, 104.08, W0); // road for the service cars
  for (const z of [-6]) { R(T2.ax0 + 4, z - 0.32, T2.ax1 - 4, z + 0.32, DK); R(T2.ax0 + 4, z - 0.16, T2.ax1 - 4, z + 0.16, YL, y + 0.02); } // the taxi lane in front of the stands
  // the hall has lamps of its own, day and night (world/citylight.js reads HWX.hall)
  W.ticks.push((g, dt) => { const c = g.engine.camera.position, on = c.x > x0 && c.x < x1 && c.z > z0 && c.z < z1 && c.y < 12 ? 1 : 0; HWX.hall = damp(HWX.hall || 0, on, 2.5, dt); });
}
void TAU;
