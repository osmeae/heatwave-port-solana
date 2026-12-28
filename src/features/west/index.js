// Isla Brava, all of it: one kit, one set of materials, one start. Each place adds its walls, ground, lights and what moves (W.tick).
import { HWX } from '../../core/hooks.js';
import { MAP, WEST } from '../../world/citygen.js';
import { LAMP, GLOBE, WALL, PANEL } from '../../world/citylight-bake.js';
import { Kit, Sheet, westMats } from './kit.js';
import { signs } from './signs.js';
import { land } from './land.js';
import { terminal } from './terminal.js';
import { hall } from './terminal2.js';
import { speedway } from './speedway.js';
import { racing } from './grandprix.js';
import { funland } from './funland.js';
import { airTraffic } from './airtraffic.js';
import { policeStation } from './hq.js';
import { fort } from './fort.js';
import { edges } from './edges.js';
import { port } from './port.js';
import { wear } from './wear.js';
import { yards, roofs, topMats } from './topside.js';

const KIND = { lamp: LAMP, ball: GLOBE, wall: WALL, panel: PANEL };
// where people walk: from x, z to x, z, height, how many, kind of place (features/crowd.js)
const walks = [[-1395, 151.5, -1125, 151.5, 0.17, 60, 'air'], [-1390, 138, -1275, 138, 0.17, 34, 'air'], [-1245, 138, -1130, 138, 0.17, 34, 'air'], [-1390, 122.5, -1130, 122.5, 0.17, 44, 'air'], [-1390, 115, -1130, 115, 0.17, 30, 'air'], [-1160, 167.6, -1030, 167.6, 0.17, 14, 'air'], [-1096, 176, -1096, 184, 0.07, 6, 'air'],
  [-949, 238, -949, 560, 0.07, 70, 'fair'], [-943, 238, -943, 560, 0.07, 70, 'fair'], [-988, 266, -958, 266, 0.07, 14, 'fair'], [-998, 326, -958, 326, 0.07, 16, 'fair'], [-974, 402, -974, 460, 0.07, 18, 'fair'], [-934, 327, -921, 327, 0.07, 10, 'fair'], [-998, 536, -958, 536, 0.07, 16, 'fair'], [-934, 520, -894, 520, 0.07, 14, 'fair'], [-1010, 232.5, -890, 232.5, 0.17, 16, 'fair'],
  [-1290, 260.4, -1120, 260.4, 0.07, 26, 'track'], [-1290, 258, -1120, 258, 0.07, 14, 'track'], [-1470, 285, -1300, 285, 0.07, 14, 'track']];
for (const w of walks.splice(0)) { const n = Math.max(1, Math.round(Math.hypot(w[2] - w[0], w[3] - w[1]) / 45)), q = (i) => [w[0] + ((w[2] - w[0]) * i) / n, w[1] + ((w[3] - w[1]) * i) / n]; for (let i = 0; i < n; i++) walks.push([...q(i), ...q(i + 1), w[4], w[5] / n, w[6]]); } // short pieces: people are placed on the ones near the player
const W = (HWX.west = { walks, cells: null, cuts: [], ticks: [], built: false, err: null });

HWX.boot.push(function* (g) {
  try {
    const sheet = new Sheet(2048, 2048, g.engine.q.hwPh ? 0.5 : 1); signs(sheet); W.cells = sheet.cells; const mats = (W.mats = westMats(g, sheet)), k = (W.kit = new Kit(g, 'isla-brava', mats));
    W.light = (x, y, z, c, reach, kind = 'ball', nx = 0, nz = 0) => g.world.light.extra.push([x, y, z, c[0], c[1], c[2], reach, KIND[kind], nx, nz]);
    yield* terminal(k, W); yield; W.top2 = topMats(g, W); k.mats = W.top2; yield* hall(k, W); yield; yield* speedway(k, W); racing(W, g); yield; yield* funland(k, W); yield; yield* land(k, W); yield; yield* k.meshes(); yield* k.bodies(); g.engine.scene.add(k.root); W.built = true; yield; airTraffic(W, g); yield; yield* policeStation(g, W); yield; yield* fort(g, W); yield; yield* edges(g, W); yield; yield* port(g, W); yield; yield* wear(g, W); yield; { const m = W.top2; yield* yards(g, W, m); yield; yield* roofs(g, W, m); }
  } catch (e) { W.err = String((e && e.stack) || e); console.error('isla brava', e); }
});
HWX.tick.push((g, dt) => {
  if (!W.built) return; const c = g.engine.camera.position, dx = Math.max(WEST.x0 - c.x, 0, c.x - MAP.x0), dz = Math.max(100 - c.z, 0, c.z - WEST.z1), d = Math.hypot(dx, dz); W.d = d;
  W.kit.root.visible = d < 3000; W.kit.det.visible = d < (W.kit.rich ? 420 : 240); W.mats.night(g.world.uniforms.uNight.value); for (const f of W.ticks) f(g, dt, d);
});
export { W as west };
