// Tells the light bake (citylight-bake.js) what stands and what shines in the town. Shared by the game and by the test in Node.
import { MAP, WEST, roadHalf } from './citygen.js';
import { WALL, GLOBE, LAMP, signLights, streetLights } from './citylight-bake.js';
import { ST } from './facade.js';

export const AREA = { x0: -1640, x1: 780, z0: -880, z1: 944 }; // town, beach, pier, lighthouse and airfield

// d: { city, P (what the builders noted down), lamps, walls (attribute arrays of the facade meshes), boxes [x0,x1,z0,z1,top], extra (more lights), districtOf }
export function fillBake(B, d) {
  const { city, P } = d;
  for (const b of d.boxes) B.block(b[0], b[1], b[2], b[3], b[4]);
  for (const c of P.canopies || []) B.cover(c.x - c.w / 2, c.x + c.w / 2, c.z - c.d / 2, c.z + c.d / 2, c.y, 1);
  for (const a of P.awnings || []) { const ax = Math.abs(Math.sin(a.yaw)) > 0.5, nx = Math.round(Math.sin(a.yaw)), nz = Math.round(Math.cos(a.yaw)), x = a.x + nx * 0.6, z = a.z + nz * 0.6, w = a.w / 2 + 0.3; B.cover(x - (ax ? 1.2 : w), x + (ax ? 1.2 : w), z - (ax ? w : 1.2), z + (ax ? w : 1.2), a.y + 0.4, 0.6); }
  for (const p of P.palms || []) B.trees.push([p.x, p.z, p.h || 9, p.crown || 1.6 + 0.24 * (p.h || 9), p.cover || 0.34]);
  for (const u of P.umbrellas || []) B.trees.push([u.x, u.z, 4, 1.9, 0.6]);
  // how bright the ground is: roads dark, pavements light, sand very light, sea nearly black
  B.paint(MAP.x0, MAP.x1, MAP.z0, MAP.z1, 0.24); B.paint(B.x0, MAP.x0, B.z0, B.z0 + B.d * B.cell, 0.05); B.paint(-1610, -800, -230, 120, 0.16); B.paint(WEST.x0, WEST.x1, WEST.z0, WEST.z1, 0.17); B.paint(MAP.beachX0, B.x0 + B.w * B.cell, B.z0, B.z0 + B.d * B.cell, 0.05); B.paint(MAP.beachX0, MAP.shoreX, MAP.z0 - 60, MAP.z1 + 60, 0.5);
  for (const l of city.lots) if (l.type === 'park' || l.type === 'house') B.paint(l.x0, l.x1, l.z0, l.z1, 0.15);
  for (const r of city.roads) { const h = roadHalf(r.type); if (r.axis === 'z') B.paint(r.pos - h, r.pos + h, r.a0, r.a1, 0.13); else B.paint(r.a0, r.a1, r.pos - h, r.pos + h, 0.13); }
  // lights
  streetLights(B.lights, d.lamps, d.districtOf); signLights(B.lights, P); const houses = city.lots.filter((l) => l.type === 'house'), F = { n: [0, -1], s: [0, 1], e: [1, 0], w: [-1, 0] };
  const lit = new Set(); // houses that already have their porch lamp
  for (const w of d.walls) for (let q = 0, n = w.fac.length / 16; q < n; q++) { // four corners per wall; what the numbers mean: top of facade.js
    const i = q * 12, f = q * 16, ax = w.pos[i], ay = w.pos[i + 1], az = w.pos[i + 2], bx = w.pos[i + 3], bz = w.pos[i + 5], style = Math.round(w.fac[f + 3]), L = Math.hypot(bx - ax, bz - az); if (L < 0.3 || ay > 1.4) continue;
    const nx = -(bz - az) / L, nz = (bx - ax) / L, mx = (ax + bx) / 2, mz = (az + bz) / 2;
    if (style === ST.SHOP) { shopPane(B.lights, mx, mz, nx, nz, L, w.fac[f + 2] - w.fac3[f], w.fac2[f + 2], w.fac3[f + 3]); continue; }
    if (style !== ST.WIN && style !== ST.BLANK) continue; const lot = houses.find((h) => !lit.has(h) && mx > h.x0 && mx < h.x1 && mz > h.z0 && mz < h.z1); if (!lot || lot.seed % 10 > 6) continue; const s = F[lot.front];
    if (s[0] * nx + s[1] * nz > 0.9) { lit.add(lot); B.lights.push([mx + nx * 1.4, 2.5, mz + nz * 1.4, 11, 7.4, 3.9, 12, WALL, nx, nz]); } // porch lamp
  }
  // airfield: floodlights on terminal and hangars
  for (const z of [-12, 4, 20, 36, 52]) { B.lights.push([-870, 9, z, 330, 318, 290, 46, WALL, -1, 0]); B.lights.push([-830.5, 4.5, z, 52, 44, 32, 18, WALL, 1, 0]); }
  for (const x of [-990, -974, -948, -932]) B.lights.push([x, 9, 50.5, 240, 225, 195, 42, WALL, 0, -1]);
  for (const l of d.extra || []) B.lights.push(l);
}
// light that falls out of one pane of shop glass, with some colour from the lit sign above it. Shops that close give less: at night most of their shutters are down.
const WARM = [[1, 0.7, 0.42], [1, 0.86, 0.66], [0.78, 0.88, 1]], SIGN = [[1.5, 1, 0.2], [1.7, 0.28, 0.35], [0.2, 0.7, 1.6], [0.9, 0.9, 0.8]];
function shopPane(out, x, z, nx, nz, w, h, seed, closes) {
  const a = Math.floor(seed * 7919) % 97, c = WARM[a % 3], g = SIGN[a % 4], size = Math.min(1.6, (w * Math.max(1, h)) / 7.5), k = 1.75 * size * (closes ? 0.6 : 1), q = 0.8 * Math.min(1, w / 3.4);
  out.push([x + nx * 0.6, 2.3, z + nz * 0.6, c[0] * k + g[0] * q, c[1] * k + g[1] * q, c[2] * k + g[2] * q, 13, WALL, nx, nz]);
}
export { GLOBE, LAMP, WALL };
