// Where the land ends: a promenade wall along the north and south shore of the town with gaps to the sand, a kerb with mooring posts at the old quay, a log
// fence along the beaches of Isla Brava, and the jetties of world/harbours.js. Cars cannot get past; whoever walks can: through a gap, over the wall, into the sea.
import { MAP, WEST, LANE } from '../../world/citygen.js';
import { JETTIES, DECK_Y } from '../../world/harbours.js';
import { rng } from '../../core/utils.js';
import { Kit } from './kit.js';
import { bench, globe } from './land.js';

const STONE = [0.78, 0.74, 0.66], CAP = [0.9, 0.88, 0.82], WOOD = [0.4, 0.3, 0.2], DARK = [0.12, 0.13, 0.14], YE = [0.95, 0.72, 0.08], BK = [0.05, 0.05, 0.05], TEAL = [0.1, 0.42, 0.46], RED = [0.72, 0.13, 0.1], WHITE = [0.93, 0.92, 0.88];

export function* edges(g, W) {
  const k = new Kit(g, 'edges', W.mats, 320), r = rng(77), lean = !!g.engine.q.hwPh;
  // ---------- promenade ----------
  const x0 = MAP.x0 + 2, x1 = MAP.beachX0 - 3;
  for (const [z, out] of [[MAP.z1 + 0.9, 1], [MAP.z0 - 0.9, -1]]) {
    const y = 0.1; let a = x0; for (let n = 0; a < x1 - 2; n++) { // 45 m of wall, then a gap of 3.4 m with posts and steps down to the sand
      const b = Math.min(x1, a + 45), l = b - a, m = (a + b) / 2; k.box('vcolor', m, y + 0.29, z, l, 0.58, 0.34, STONE); k.box('vcolor', m, y + 0.63, z, l + 0.1, 0.1, 0.5, CAP); k.solid(m, y + 0.34, z, l / 2, 0.35, 0.22, 'building'); const parts = Math.max(1, Math.round(l / 9)); for (let i = 0; i <= parts; i++) { const x = a + (l * i) / parts; k.box('vcolor', x, y + 0.42, z, 0.5, 0.84, 0.54, STONE); k.box('vcolor', x, y + 0.88, z, 0.62, 0.1, 0.66, CAP); if (i === 0 || i === parts) globe(k, W, x, y + 0.93, z, lean ? 0 : 1.7); }
      k.small(); if (!lean) { for (let i = 0; i < parts; i++) { const x = a + (l * (i + 0.5)) / parts; if (i % 2 === 0) bench(k, x, z - out * 2.2, out > 0 ? 0 : Math.PI); else if (i % 4 === 1) { k.prism('vcolor', x, z - out * 1.7, 0.3, y, y + 0.8, 10, TEAL); k.prism('vcolor', x, z - out * 1.7, 0.34, y + 0.8, y + 0.86, 10, DARK); } else { k.pipe('vcolor', [[x, y, z - out * 1.1], [x, y + 1.15, z - out * 1.1]], 0.05, 7, DARK); k.box('vcolor', x, y + 1.34, z - out * 0.98, 0.24, 0.24, 0.62, TEAL); k.box('vcolor', x, y + 1.36, z - out * 0.62, 0.17, 0.17, 0.12, DARK); } } } k.small(false); // benches that look at the sea, bins, telescopes
      if (b < x1 - 4) { const c = b + 1.7; for (const d of [-0.75, 0.75]) { k.prism('vcolor', c + d, z, 0.09, y, y + 0.9, 8, DARK); k.prism('vcolor', c + d, z, 0.105, y + 0.66, y + 0.76, 8, WHITE); k.post(c + d, y + 0.45, z, 0.1, 0.45); } for (let i = 0; i < 3; i++) k.block('vcolor', c, y - 0.09 - i * 0.13, z + out * (0.75 + i * 0.42), 3.0, 0.16, 0.44, CAP); }
      a = b + 3.4;
    }
    // small stands that sell drinks and ice
    if (!lean) for (const [x, c, t] of [[-610, TEAL, WHITE], [-330, RED, WHITE], [-52, [0.93, 0.62, 0.12], WHITE], [240, [0.2, 0.36, 0.62], WHITE]]) { const zz = z - out * 7.5, f = -out; k.block('vcolor', x, y + 0.55, zz, 3.4, 1.1, 2.2, c); k.box('vcolor', x, y + 1.13, zz, 3.7, 0.07, 2.5, WHITE); for (const [u, v] of [[-1.6, -1], [1.6, -1], [-1.6, 1], [1.6, 1]]) k.box('vcolor', x + u, y + 1.75, zz + v, 0.09, 1.3, 0.09, WHITE); k.box('vcolor', x, y + 1.75, zz - f * 0.98, 3.3, 1.2, 0.07, t); for (let i = 0; i < 8; i++) { const u = x - 1.9 + (i + 0.5) * 0.475, col = i % 2 ? c : t; k.quad('vcolor', [u - 0.24, y + 2.62, zz], [u + 0.24, y + 2.62, zz], [u + 0.24, y + 2.28, zz + f * 1.75], [u - 0.24, y + 2.28, zz + f * 1.75], [0, 1, 0], col); k.quad('vcolor', [u - 0.24, y + 2.62, zz], [u + 0.24, y + 2.62, zz], [u + 0.24, y + 2.34, zz - f * 1.4], [u - 0.24, y + 2.34, zz - f * 1.4], [0, 1, 0], col); k.quad('vcolor', [u - 0.24, y + 2.61, zz], [u + 0.24, y + 2.61, zz], [u + 0.24, y + 2.27, zz + f * 1.75], [u - 0.24, y + 2.27, zz + f * 1.75], [0, -1, 0], col); } k.solid(x, y + 2.4, zz, 1.9, 0.15, 1.6, 'building'); W.light(x, y + 2.2, zz + f * 0.4, [58, 50, 38], 9, 'panel'); }
    yield;
  }
  // ---------- old quay: a heavy kerb, yellow and black, and posts with ropes ----------
  const quay = (z0, z1) => { const x = MAP.x0 + 0.35; k.solid(x, 0.3, (z0 + z1) / 2, 0.22, 0.2, (z1 - z0) / 2, 'building'); for (let z = z0; z < z1 - 0.1; z += 2) { const l = Math.min(2, z1 - z); k.box('vcolor', x, 0.3, z + l / 2, 0.42, 0.38, l, Math.round((z - z0) / 2) % 2 ? YE : BK); } k.small(); for (let z = z0 + 9; z < z1; z += 36) { for (const s of [-0.24, 0.24]) k.pipe('metal', [[MAP.x0 - 0.12, -1.6, z + s], [MAP.x0 - 0.12, 0.42, z + s], [x + 0.1, 0.9, z + s]], 0.03, 5); for (let i = 0; i < 7; i++) k.box('metal', MAP.x0 - 0.12, -1.4 + i * 0.28, z, 0.04, 0.04, 0.46); } k.small(false); }; // with ladders out of the water
  const free = (z0, z1, holes) => { let a = z0; for (const [h0, h1] of holes) { quay(a, h0); a = h1; } quay(a, z1); }; free(MAP.z0, LANE.z0, [[-467.4, -464.6], [-431.4, -428.6]]); free(120, MAP.z1, [[152.6, 167.4], [629, 651]]); yield;
  // ---------- beaches of Isla Brava: a low fence of logs, open where paths lead down ----------
  const I = WEST, logs = (ax, p, a0, a1, open = []) => { const step = 3.4; let i = 0; for (let a = a0; a < a1 - 0.5; a += step, i++) { const b = Math.min(a1, a + step), hole = open.some(([u, v]) => b > u && a < v); const P = (t) => (ax === 'x' ? [t, p] : [p, t]), [x, z] = P(a), h = 0.98 + r() * 0.1; k.prism('vcolor', x, z, 0.09, -0.3, h, 7, WOOD); k.post(x, 0.45, z, 0.09, 0.5); if (hole) continue; const [u, v] = P(b); for (const y of [0.42, 0.8]) k.pipe('vcolor', [[x, y + (r() - 0.5) * 0.05, z], [u, y + (r() - 0.5) * 0.05, v]], 0.055, 6, WOOD); k.solid((x + u) / 2, 0.45, (z + v) / 2, ax === 'x' ? (b - a) / 2 : 0.07, 0.45, ax === 'x' ? 0.07 : (b - a) / 2, 'building'); } };
  logs('x', I.z1 + 0.4, I.x0 + 2, I.x1 - 2, [[-949, -941], [-1301, -1295], [-1500, -1494]]); logs('z', I.x0 + 0.4, I.z0 + 2, I.z1, [[300, 304], [480, 484]]); logs('z', I.x1 - 0.8, 168, I.z1, [[250, 254], [430, 434]]); yield;
  // ---------- jetties ----------
  for (const j of JETTIES) {
    const ax = j.z0 === j.z1, L = Math.hypot(j.x1 - j.x0, j.z1 - j.z0), sx = Math.sign(j.x1 - j.x0), sz = Math.sign(j.z1 - j.z0), h = j.w / 2, y = DECK_Y, P = (s, o, yy) => [j.x0 + sx * s + (ax ? 0 : o), yy, j.z0 + sz * s + (ax ? o : 0)], put = (m, s, o, yy, l, hh, ww, c) => { const [x, , z] = P(s, o, 0); k.box(m, x, yy, z, ax ? l : ww, hh, ax ? ww : l, c); };
    for (let s = 0; s < L - 0.02; s += 0.5) { const c = 0.86 + r() * 0.24; put('vcolor', s + 0.24, 0, y - 0.04, 0.47, 0.07, j.w, [0.47 * c, 0.36 * c, 0.25 * c]); } for (const o of [-h + 0.07, h - 0.07]) put('vcolor', L / 2, o, y - 0.17, L, 0.2, 0.13, [0.3, 0.24, 0.17]);
    for (let s = 1.2; s < L; s += 4) for (const o of [-h + 0.03, h - 0.03]) { const [x, , z] = P(s, o, 0); k.prism('vcolor', x, z, 0.14, -4.5, y + (Math.round(s / 4) % 2 ? 0.95 : -0.02), 8, [0.36, 0.3, 0.22]); if (Math.round(s / 4) % 2) k.prism('vcolor', x, z, 0.15, y + 0.95, y + 1.0, 8, WHITE); }
    const [cx, , cz] = P(L / 2, 0, 0); k.solid(cx, y - 0.2, cz, ax ? L / 2 : h, 0.2, ax ? h : L / 2, 'ground'); k.small(); for (let s = 3.4; s < L; s += 5) for (const o of [-h + 0.16, h - 0.16]) { put('metal', s, o, y + 0.04, 0.09, 0.08, 0.09); put('metal', s, o, y + 0.1, 0.34, 0.04, 0.06); } for (let s = 2; s < L; s += 2.6) for (const o of [-h - 0.06, h + 0.06]) { const [x, , z] = P(s, o, 0); k.prism('vcolor', x, z, 0.1, y - 0.62, y - 0.02, 8, BK); } k.small(false);
    for (let s = 5; s < L; s += 14) { const [x, , z] = P(s, h - 0.24, 0); k.pipe('vcolor', [[x, y, z], [x, y + 2.7, z]], 0.05, 7, DARK); k.box('neon', x, y + 2.74, z, 0.22, 0.09, 0.22, [1.6, 1.35, 0.95]); W.light(x, y + 2.6, z, [70, 60, 44], 13, 'lamp'); }
    if (j.id !== 'southT') { const [x, , z] = P(ax ? 0.5 : 1, h + 0.5, 0); void x; void z; const [a, , b] = P(-1.2, 0, 0); k.block('concrete', a, y - 0.1, b, ax ? 2.6 : j.w + 0.6, 0.2, ax ? j.w + 0.6 : 2.6); } // step up from the ground
    yield;
  }
  yield* k.meshes(); yield* k.bodies(); g.engine.scene.add(k.root); W.edges = k;
  W.ticks.push((G) => { const c = G.engine.camera.position, dx = Math.max(I.x0 - c.x, 0, c.x - MAP.beachX0), dz = Math.max(MAP.z0 - c.z, 0, c.z - MAP.z1), d = Math.hypot(dx, dz); const near = Math.min(Math.abs(c.z - MAP.z1), Math.abs(c.z - MAP.z0), Math.abs(c.x - MAP.x0), Math.abs(c.z - I.z1) + Math.max(0, c.x - I.x1), Math.abs(c.x - I.x0)); k.root.visible = d < 1500 && (near < 480 || c.y > 45); k.det.visible = near < (k.rich ? 230 : 130) && c.y < 160; });
}
