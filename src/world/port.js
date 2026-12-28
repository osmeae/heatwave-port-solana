// The working port along the west quay ("Saltline Docks"): where containers, cranes, lanes, lamps and loose things are. Numbers, painted lines and solid
// bodies; what stands there is built by features/west/port.js, loose things (pallets, drums, cable reels, forklifts) are street props (furniture.js).
import { MAP } from './citygen.js';
import { rng } from '../core/utils.js';
import { PAINT_UV } from './ground.js';

const { PI, floor, abs, min, max, hypot } = Math, Y = 0.15, WHITE = [0.6, 0.6, 0.57], YELLOW = [0.68, 0.45, 0.05], DARK = [0.05, 0.05, 0.05];
export const PORT = { x0: MAP.x0, x1: -750.5, z0: -810.5, z1: 770.5, apron: -788.9, lane: [-778.2, -769.8], rails: [-798.5, -790.5], y: Y }; // apron: where the cranes roll; lane: always free, stunt jumps lead along it
export const HOLES = [[-93, -67], [149, 171], [624, 656]]; // across the quay: road to the airfield, road to Isla Brava, the long bridge
export const BERTH = [[-806, -275], [124, 766]]; // here water lies in front of the quay
export const COLOR = [[0.75, 0.25, 0.18], [0.2, 0.38, 0.68], [0.2, 0.55, 0.35], [0.9, 0.5, 0.18], [0.7, 0.72, 0.74], [0.15, 0.55, 0.6], [0.92, 0.92, 0.9], [0.5, 0.16, 0.16], [0.9, 0.75, 0.2]];
const CRANE = [[0.8, 0.18, 0.14], [0.15, 0.3, 0.6], [0.9, 0.62, 0.12]], hole = (a, b) => HOLES.some(([u, v]) => b > u && a < v), FIGHT = [14, 110]; // a job builds its own cover there

export function planPort(cb, colliders, P, rich) {
  const port = (P.port = { boxes: [], cranes: [], stacks: [], bays: [], lamps: [], signs: [] }), marks = (P.marks ||= []), items = P.items;
  const line = (x0, z0, x1, z1, w, col, dash = 0, gap = 0) => { const L = hypot(x1 - x0, z1 - z0), ux = (x1 - x0) / L, uz = (z1 - z0) / L, nx = (-uz * w) / 2, nz = (ux * w) / 2, st = dash ? dash + gap : 60; for (let s = 0; s < L - 0.01; s += st) { const e = min(L, s + (dash || 60)), a = [x0 + ux * s, z0 + uz * s], b = [x0 + ux * e, z0 + uz * e]; cb.get(a[0], a[1], 'paint').quad([a[0] - nx, Y + 0.012, a[1] - nz], [a[0] + nx, Y + 0.012, a[1] + nz], [b[0] + nx, Y + 0.012, b[1] + nz], [b[0] - nx, Y + 0.012, b[1] - nz], PAINT_UV, col); } };
  const along = (x, z0, z1, w, col, dash, gap) => { let a = z0; for (const [u, v] of [...HOLES, [1e9, 1e9]]) { if (v < z0) continue; const e = min(z1, u); if (e - a > 1) line(x, e, x, a, w, col, dash, gap); a = max(a, v); if (a >= z1) break; } };
  for (const x of PORT.lane) along(x, -806, 766, 0.14, WHITE); along((PORT.lane[0] + PORT.lane[1]) / 2, -806, 766, 0.13, YELLOW, 3, 5); along(PORT.apron + 0.35, -806, 766, 0.24, YELLOW);
  for (const [a, b] of BERTH) for (const x of PORT.rails) along(x, a, b, 0.3, DARK);
  for (const [u, v] of HOLES) for (const z of [u, v]) line(PORT.apron, z, PORT.x1 - 0.4, z, 0.3, WHITE, 0.8, 0.8); // give way where a road crosses

  // ---------- containers in blocks of 2 x 4 rows ----------
  if (rich) {
    const R = rng(5150);
    for (let z0 = MAP.z0 + 25; z0 < MAP.z1 - 75; z0 += 78) {
      if ((z0 + 62 > -75 && z0 < 35) || abs(z0 + 31 - 640) < 42 || (z0 + 62 > 144 && z0 < 176)) continue; const off = z0 < -800 ? 6 : 0; if (R() < 0.2) { port.stacks.push(z0 + off); continue; }
      for (const b of [-783.5, -764.5]) {
        port.bays.push([b, z0 + off]); for (let k = 0; k < 4; k++) for (let w = 0; w < 4; w++) {
          if (R() < 0.2) continue; const x = b + (k - 1.5) * 2.6, L = R() < 0.7 ? 12.2 : 6.1, z = z0 + off + w * 15 + L / 2, H = 1 + floor(R() * R() * 3.4), c = []; for (let j = 0; j < H; j++) c.push(COLOR.indexOf(R.pick(COLOR))); if (z + L / 2 > PORT.z1 - 1) continue;
          c.forEach((q, j) => { cb.get(x, z, 'corrugated').box(x, 1.44 + j * 2.6, z, 2.44, 2.58, L, COLOR[q]); port.boxes.push([x, 1.44 + j * 2.6, z, L, q]); }); colliders.push({ x, y: Y + H * 1.3, z, hx: 1.22, hy: H * 1.3, hz: L / 2, kind: 'building' });
        }
      }
    }
    for (const z of [-560, 180, 600]) {
      const c = R.pick(CRANE); port.cranes.push([z, c]); for (const x of PORT.rails) for (const s of [-7, 7]) colliders.push({ x, y: 19.15, z: z + s, hx: 0.55, hy: 19, hz: 0.6, kind: 'building' });
      for (const s of [-7, 7]) colliders.push({ x: -794.5, y: 13, z: z + s, hx: 4.5, hy: 0.6, hz: 0.5, kind: 'pole' }); colliders.push({ x: -807.5, y: 40, z, hx: 32.5, hy: 1, hz: 2.6, kind: 'pole' }, { x: -781, y: 43.1, z, hx: 5, hy: 2, hz: 3.2, kind: 'pole' }); // (nobody flies through the boom)
      for (let o = -9.6; o < 9; o += 1.6) line(PORT.rails[0] + 1, z + o, PORT.rails[1] - 1, z + o + 1.6, 0.16, YELLOW); for (const e of [-10, 10]) line(PORT.rails[0] + 1, z + e, PORT.rails[1] - 1, z + e, 0.2, YELLOW);
    }
    for (let z = MAP.z0 + 8; z < MAP.z1 - 8; z += z === -96 ? 32 : 16) { if (z > 148 && z < 172) continue; port.posts ||= []; port.posts.push(z); colliders.push({ x: -799.2, y: 0.5, z, hx: 0.16, hy: 0.35, hz: 0.16, kind: 'pole', cyl: true }); }
    cb.get(-791, -20, 'corrugated').box(-791, 4.65, -20, 14, 9, 36, [0.8, 0.82, 0.84]); colliders.push({ x: -791, y: 4.65, z: -20, hx: 7, hy: 4.5, hz: 18, kind: 'building' });
  }
  // bays: a frame around every place for a container
  for (const [b, z0] of port.bays) { const n = z0 > 700 ? 2 : 4; for (let k = 0; k < 5; k++) line(b + (k - 2) * 2.6, z0 - 0.3, b + (k - 2) * 2.6, z0 + n * 15 - 2.3, 0.1, YELLOW); for (let w = 0; w < n; w++) for (const e of [-0.3, 12.5]) line(b - 5.2, z0 + w * 15 + e, b + 5.2, z0 + w * 15 + e, 0.1, YELLOW); }

  // ---------- years of work: oil, rubber, cracks, patches, drains ----------
  const r = rng(8112), put = (k, x, z, w, h, yaw, i) => { if (z > -806 && z < 766) marks.push([k, x, z, w, h, yaw, Y + 0.008, i]); };
  for (let z = -804; z < 764; z += rich ? 7.5 : 19) {
    const a = r(), b = r(), side = b < 0.5 ? -775.9 : -772; if (a < 0.42) put('oil', side + r.range(-0.7, 0.7), z, r.range(0.9, 2.6), r.range(0.9, 2.2), r() * 6); if (a > 0.86) put('skid', side, z, r.range(7, 11), 1.9, b < 0.5 ? PI / 2 : -PI / 2);
    if (b < 0.45) put('crack', r.range(-786, -753), z + r.range(-3, 3), r.range(4, 8), r.range(0.8, 1.5), r() * 6); if (b > 0.72) put('patch', r() < 0.5 ? side : r.range(-767, -754), z, r.range(2, 5), r.range(1.5, 3.4), r() < 0.5 ? 0 : PI / 2); if (r() < 0.4) put('oil', r.range(-787, -754), z + r.range(-3, 3), r.range(0.7, 2.2), r.range(0.7, 2), r() * 6);
    if (r() < 0.35) put('oil', r.range(-798, -790), z, r.range(0.8, 1.8), r.range(0.8, 1.6), r() * 6); if (r() < 0.2) put('web', r.range(-787, -754), z, r.range(2, 4), r.range(2, 4), r() * 6);
  }
  for (let z = -790; z < 760; z += 26) { put('grate', -769.35, z, 1.4, 0.5, PI / 2); if (r() < 0.4) put('cover', r.range(-768, -755), z + 5, 0.8, 0.8, 0); } for (let z = -770; z < 760; z += 97) if (!hole(z - 4, z + 4)) { put('arrow', -776, z, 1.1, 4, -PI / 2, 1); put('arrow', -772, z, 1.1, 4, PI / 2, 1); }

  // ---------- between the blocks people work: light masts, and corners with goods ----------
  if (!rich) return; const L = (type, x, z, yaw = 0, y = Y) => items.push({ type, x, y, z, yaw }); let n = 0;
  for (let z0 = MAP.z0 + 25; z0 < 700; z0 += 78) {
    const z = z0 + 68; if (hole(z - 11, z + 11) || (z > FIGHT[0] - 12 && z < FIGHT[1] + 12)) continue; if (z < -100 || z > 30) port.lamps.push([-779.1, z]); const q = n++ % 4, j = () => r.range(-0.12, 0.12), near = abs(z + 210) < 12;
    for (const [x, k] of [[-784, q], [-764.2, (q + 2) % 4]]) {
      if (near && x < -780) continue;
      if (k === 0) { for (let i = 0; i < 3; i++) L('pallets', x - 2.4 + i * 1.75, z - 3.4 + j(), PI / 2 + j() * 0.4); L('pallet', x + 2.4, z - 2, 0.5); L('forklift', x + 0.3, z + 1.7, PI + r.range(-0.5, 0.5)); L('cone', x - 2.4, z + 3.4); L('cone', x + 2.7, z + 3.2); }
      else if (k === 1) { for (const [a, b] of [[0, 0], [0.7, 0.05], [1.4, -0.04], [0.33, 0.62], [1.06, 0.64], [2.6, 1.3]]) L('barrel', x - 1.8 + a, z - 1.5 + b, r() * 6); L('pallet', x + 1.4, z + 2.4, j()); L('box', x + 1.2, z + 2.4, 0.3, Y + 0.144); L('cone', x - 2.8, z - 2.4); L('cone', x - 2.8, z + 0.4); }
      else if (k === 2) { for (let i = 0; i < 3; i++) L('reel', x - 2.2 + i * 1.5, z - 1.6 + j() * 2, j()); L('reel', x + 1.4, z + 2.2, 0.9); L('crate', x - 2, z + 2.3, j() * 4); L('crate', x - 0.6, z + 2.8, 0.7); }
      else { L('crate', x - 2.4, z - 2.2, j()); L('crate', x - 1.1, z - 2.4, j() * 3); L('crate', x + 0.4, z - 2.1, 0.5); L('pallets', x + 2.4, z - 1.2, PI / 2); L('barrel', x - 2.2, z + 1.8, 1); L('barrel', x - 1.5, z + 2, 2); L('drum', x + 0.8, z + 2.6, 0); L('box', x + 2.2, z + 1.8, 0.4); }
    }
  }
  for (const z0 of port.stacks) for (const b of [-783.5, -764.5]) for (const o of [-2.6, 1.2]) colliders.push({ x: b + o, y: 0.85, z: z0 + 15, hx: 1.25, hy: 0.7, hz: 6.1, kind: 'prop' }); // pipes and timber (features/west/port.js)
  for (const z of [-700, -300, 300, 560]) port.signs.push(z);
}
