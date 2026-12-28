// Years of work on the ground of the airfield, the army base and the race track: oil, rubber, cracks, repairs. Flat pictures from the town's street picture, one mesh
// or two in all. Also the lamps of the snack huts on the beach. (Goods that stand there: workYards in world/carparks.js.)
import { HUTS } from '../../world/beachlife.js';
import { bed } from '../../world/shore.js';
import { POOL, PARK, APRON, STRIP } from '../../world/fort.js';
import { PADDOCK } from '../../world/isle.js';
import { Kit, dice, YE, WH, RD } from './kit.js';

export function* wear(g, W) {
  const k = new Kit(g, 'wear', W.mats, 340), f = dice(3391), R = (a, b) => a + f() * (b - a), phone = !!g.engine.q.hwPh;
  // [x0, z0, x1, z1, height, how many, kinds]
  const fill = (x0, z0, x1, z1, y, n, kinds) => { for (let i = phone ? n >> 1 : n; i > 0; i--) { const t = kinds[Math.floor(f() * kinds.length)], x = R(x0, x1), z = R(z0, z1); if (t === 'oil') k.stain('oil', x, z, R(0.8, 2.6), R(0.8, 2.3), f() * 6, y, i); else if (t === 'crack') k.stain('crack', x, z, R(4, 9), R(0.8, 1.6), f() * 6, y, i); else if (t === 'patch') k.stain('patch', x, z, R(2, 5), R(1.6, 4), f() < 0.5 ? 0 : Math.PI / 2, y, i); else if (t === 'web') k.stain('web', x, z, R(2, 4.5), R(2, 4.5), f() * 6, y, i); else k.stain('skid', x, z, R(7, 11), R(1.7, 2.6), f() < 0.8 ? (f() < 0.5 ? 0 : Math.PI) + R(-0.12, 0.12) : f() * 6, y, 0); } };
  const A = 0.074; fill(-1002, -54, -870, 50, A, 95, ['oil', 'oil', 'oil', 'crack', 'web']); fill(-1500, -73, -890, -59, A, 60, ['oil', 'crack', 'patch', 'web']); for (const x of [-1455, -962]) fill(x - 34, -131, x + 34, -109, A, 46, ['skid']); fill(-1500, -138, -920, -102, A, 70, ['crack', 'patch', 'oil', 'web']); fill(-862, 58, -806, 96, A, 22, ['oil', 'crack', 'patch']); yield;
  fill(POOL.x0 + 4, POOL.z0 + 2, POOL.x1 - 4, POOL.z1 - 2, A, 170, ['oil', 'oil', 'oil', 'crack', 'web']); fill(PARK.x0 + 4, PARK.z0 + 3, PARK.x1 - 3, PARK.z1 - 3, A, 70, ['oil', 'oil', 'crack', 'web']); fill(APRON.x0 + 4, APRON.z0 + 3, APRON.x1 - 4, APRON.z1 - 3, A, 80, ['oil', 'oil', 'crack']); for (const x of [STRIP.x0 + 90, STRIP.x1 - 90]) fill(x - 40, STRIP.z - 8, x + 40, STRIP.z + 8, A, 30, ['skid']); fill(PADDOCK.x0 + 4, PADDOCK.z0 + 3, PADDOCK.x1 - 3, 291, A, 60, ['oil', 'oil', 'skid', 'crack', 'patch']);
  // lines on the apron of the airfield: the way for aircraft to the stands and hangars, the way for cars, the edge nobody crosses without looking
  const L = (x0, z0, x1, z1, w, c, d = 0, gap = 0) => k.line(x0, z0, x1, z1, w, c, d, gap, A + 0.004); L(-1000, -40, -874, -40, 0.2, YE); for (const x of [-982, -940]) { L(x, -40, x, 50, 0.2, YE); for (const [a, b] of [[x - 7, x - 0.4], [x + 0.4, x + 7]]) L(a, 38, b, 38, 0.3, YE); } for (const [x, z] of [[-958, -6], [-914, 22]]) { L(x, -40, x, z, 0.2, YE); L(x - 3, z, x + 3, z, 0.3, YE); for (const s of [-1, 1]) { L(x + s * 11, z - 13, x + s * 11, z + 9, 0.18, RD); L(x - 11, z - 2 + s * 11, x + 11, z - 2 + s * 11, 0.18, RD); } }
  for (const z of [44.5, 49.5]) L(-1002, z, -872, z, 0.16, WH, 2, 2); L(-1002, -53, -870, -53, 0.3, YE); L(-1002, -52.3, -870, -52.3, 0.3, YE, 1, 1); for (let x = -999; x < -964; x += 3.4) L(x, 46, x + 2.4, 48.4, 0.3, WH);
  // the lane between the sheds of the motor pool: edges, places for lorries, arrows
  for (const z of [-298.6, -325.4]) L(POOL.x0 + 8, z, POOL.x1 - 8, z, 0.2, YE); L(POOL.x0 + 8, -312, POOL.x1 - 8, -312, 0.16, WH, 3, 5); for (let x = -1378; x < -1296; x += 12) for (const [z, s] of [[-298.6, 1], [-325.4, -1]]) L(x, z, x, z - s * 2.6, 0.14, YE);
  // the ways tanks and lorries always take: dark tracks over the concrete of the motor pool
  for (const z of [-306.4, -308.6, -315.4, -317.6]) for (let x = POOL.x0 + 8; x < POOL.x1 - 12; x += 11.4) if (f() < 0.8) k.stain('skid', x + 5, z + R(-0.3, 0.3), 11.8, 1.1, 0, A, 0);
  for (const [x, z] of HUTS) { const y = bed(x, z) + 0.12; k.box('light', x + 0.2, y + 2.3, z, 0.9, 0.05, 2.6, [1, 0.8, 0.5], true); W.light(x + 1.4, y + 2.2, z, [70, 52, 30], 13, 'ball'); }
  yield; yield* k.meshes(); g.engine.scene.add(k.root); W.wear = k; const parts = k.root.children.filter((m) => m.isMesh).map((m) => ({ m, c: m.geometry.boundingSphere.center, r: m.geometry.boundingSphere.radius })), far = phone ? 90 : 210; W.ticks.push((G) => { const c = G.engine.camera.position; for (const e of parts) e.m.visible = Math.hypot(e.c.x - c.x, e.c.y - c.y, e.c.z - c.z) - e.r < far; });
}
