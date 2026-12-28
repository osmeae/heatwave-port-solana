// Car parks: double rows of bays on both sides of a planted strip, islands with shade trees at the ends, wheel stops, arrows, oil under the cars, trolleys, a drinks
// stand. Used by buildings.js for the car parks of the town and the open ground of the filling stations. Everything goes into the ground meshes, the street things and
// the plants of the town, so it costs next to no draw calls. Light masts, boards and the big stores: features/west/topside.js.
import { PAINT_UV, ROAD_ATTR } from './ground.js';
import { rng } from '../core/utils.js';

const { floor, PI } = Math, WHITE = [0.62, 0.62, 0.59], STRIP = 1.5, BAY = 5, WAY = 5.8, W = 2.7, ROW = STRIP + BAY * 2; // widths across a double row: planted strip, bays, the way between two rows; width of one bay
const road = (cb, x0, z0, x1, z1, y) => cb.get((x0 + x1) / 2, (z0 + z1) / 2, 'road', ROAD_ATTR).set('aRoad', [0, 0, 0, 0]).hrect(x0, z0, x1, z1, y);

// a raised bed with a kerb round it
export function island(cb, colliders, x0, z0, x1, z1, y) {
  const x = (x0 + x1) / 2, z = (z0 + z1) / 2, h = y + 0.14, k = cb.get(x, z, 'curb', ROAD_ATTR).set('aRoad', [0, 1, 0, 0]); k.wall(x0, z1, x1, z1, y - 0.03, h); k.wall(x1, z1, x1, z0, y - 0.03, h); k.wall(x1, z0, x0, z0, y - 0.03, h); k.wall(x0, z0, x0, z1, y - 0.03, h);
  const w = 0.16; for (const [a, b, c, d] of [[x0, z0, x1, z0 + w], [x0, z1 - w, x1, z1], [x0, z0 + w, x0 + w, z1 - w], [x1 - w, z0 + w, x1, z1 - w]]) cb.get(x, z, 'concrete').hrect(a, b, c, d, h); cb.get(x, z, 'grass').hrect(x0 + w, z0 + w, x1 - w, z1 - w, h - 0.02); colliders.push({ x, y: h / 2, z, hx: (x1 - x0) / 2, hy: h / 2, hz: (z1 - z0) / 2, kind: 'curb' });
}

// The rows of one field. along: 'x' or 'z' = how the rows run; keep: rectangles [x0, z0, x1, z1] where nothing may stand; busy: share of the bays where a car may be parked
export function field(cb, colliders, P, r, rich, { x0, z0, x1, z1, along, y, keep = [], busy = 0.3, trees = ['oak', 'sabal', 'oak'], one = 0 }) {
  const X = along === 'x', a0 = X ? x0 : z0, a1 = X ? x1 : z1, b0 = X ? z0 : x0, b1 = X ? z1 : x1, at = (a, b) => (X ? [a, b] : [b, a]), marks = (P.marks ||= []), masts = (P.lotMasts ||= []);
  const free = (a, b, m) => { const [x, z] = at(a, b); return !keep.some((k) => x > k[0] - m && x < k[2] + m && z > k[1] - m && z < k[3] + m); }, rect = (u0, v0, u1, v1, col) => { const [xa, za] = at(u0, v0), [xb, zb] = at(u1, v1), p = Math.min(xa, xb), q = Math.max(xa, xb), s = Math.min(za, zb), t = Math.max(za, zb); cb.get(p, s, 'paint').quad([p, y + 0.014, t], [q, y + 0.014, t], [q, y + 0.014, s], [p, y + 0.014, s], PAINT_UV, col); };
  const n = one ? 0 : Math.max(1, floor((b1 - b0 - WAY) / (ROW + WAY))), used = n * (ROW + WAY) + WAY, off = Math.max(0, (b1 - b0 - used) / 2), rows = []; let turn = 1; for (let i = 0; i < n; i++) rows.push([b0 + off + WAY + ROW / 2 + i * (ROW + WAY), [-1, 1]]); if (one) rows.push([one > 0 ? b1 - STRIP / 2 - 0.3 : b0 + STRIP / 2 + 0.3, [one > 0 ? -1 : 1]]);
  for (const [i, [c, sides]] of rows.entries()) {
    const m = floor((a1 - a0 - 6.4) / W), s0 = (a0 + a1) / 2 - (m * W) / 2, e0 = s0 - 2.4, e1 = s0 + m * W + 2.4, lo = sides[0] < 0 ? c - STRIP / 2 - BAY : c - STRIP / 2, hi = sides[sides.length - 1] > 0 ? c + STRIP / 2 + BAY : c + STRIP / 2;
    // the planted strip, cut where something must stay free; islands at both ends and one in the middle of long rows
    let from = null; for (let j = 0; j <= m; j++) { const a = s0 + j * W, ok = j < m && free(a + W / 2, c, 1.6); if (ok && from === null) from = a; if (!ok && from !== null) { const [p, q] = [at(from, c - STRIP / 2), at(a, c + STRIP / 2)]; island(cb, colliders, Math.min(p[0], q[0]), Math.min(p[1], q[1]), Math.max(p[0], q[0]), Math.max(p[1], q[1]), y); for (let u = from + 1.2; u < a - 0.8; u += r.range(2.5, 4.4)) { const [x, z] = at(u, c + r.range(-0.2, 0.2)); (P.lotBushes ||= []).push({ type: r() < 0.5 ? 'shrub' : 'shrub2', x, y: y + 0.12, z, yaw: r() * 6 }); } from = null; } }
    const mid = m > 22 ? [floor(m / 2)] : [], isle = (u0, u1) => { if (!free((u0 + u1) / 2, (lo + hi) / 2, 3.4)) return; const p = at(u0, lo + 0.2), q = at(u1, hi - 0.2); island(cb, colliders, Math.min(p[0], q[0]), Math.min(p[1], q[1]), Math.max(p[0], q[0]), Math.max(p[1], q[1]), y); for (const s of sides) { const [x, z] = at((u0 + u1) / 2, c + s * (STRIP / 2 + BAY * 0.55)); if (sides.length < 2 || s === (turn = -turn)) (P.lotTrees ||= []).push({ x, y: y + 0.1, z, h: r.range(6, 9), s: r(), want: trees[floor(r() * trees.length)], size: 0.92 }); for (let k = 0; k < 2; k++) { const [a, b] = at((u0 + u1) / 2 + r.range(-0.6, 0.6), c + s * (STRIP / 2 + BAY * (k ? 0.9 : 0.18))); (P.lotBushes ||= []).push({ type: 'shrub', x: a, y: y + 0.12, z: b, yaw: 0 }); } } };
    isle(e0, e0 + 2.2); isle(e1 - 2.2, e1); for (const j of mid) isle(s0 + j * W + 0.1, s0 + (j + 1) * W - 0.1);
    // bays
    for (const s of sides) for (let j = 0; j <= m; j++) {
      const a = s0 + j * W, b = c + s * (STRIP / 2 + BAY / 2); if (free(a, b, 1.2)) rect(a - 0.05, c + s * (STRIP / 2 + 0.05), a + 0.05, c + s * (STRIP / 2 + BAY), WHITE); if (j === m || mid.includes(j) || !free(a + W / 2, b, 2.4)) continue;
      const [x, z] = at(a + W / 2, b + s * 0.15), yaw = (X ? (s < 0 ? 0 : PI) : s < 0 ? PI / 2 : -PI / 2) + (r() < 0.3 ? PI : 0); if (r() < busy) P.parkedCars.push({ x, z, yaw, lot: true, busy: 1 }); if (rich) { const [u, v] = at(a + W / 2, c + s * (STRIP / 2 + 0.62)); P.items.push({ type: 'stop', x: u, y, z: v, yaw: X ? 0 : PI / 2 }); }
      if (r() < 0.34) marks.push(['oil', x + r.range(-0.4, 0.4), z + r.range(-0.6, 0.6), r.range(0.6, 1.5), r.range(0.6, 1.4), r() * 6, y + 0.006]);
    }
    for (let a = s0 + 12; a < s0 + m * W - 8; a += 34) if (free(a, c, 2)) masts.push([...at(a, c), X ? 1 : 0]);
    // the way beside this row: arrows, cracks, patches
    for (const [k, b] of (i === rows.length - 1 || one ? [[0, lo - WAY / 2], [1, hi + WAY / 2]] : [[0, lo - WAY / 2]])) { if (b < b0 + 1 || b > b1 - 1) continue; for (let a = s0 + 6 + ((i + k) % 2) * 8; a < s0 + m * W; a += 27) if (free(a, b, 3)) { const d = (i + k) % 2 ? 1 : -1, [x, z] = at(a, b); marks.push(['arrow', x, z, 0.95, 3.4, X ? (d > 0 ? 0 : PI) : d > 0 ? -PI / 2 : PI / 2, y + 0.012, 1]); } for (let a = s0 + r() * 9; a < s0 + m * W; a += r.range(9, 18)) { const [x, z] = at(a, b + r.range(-1.6, 1.6)), q = r(); if (free(a, b, 3)) marks.push([q < 0.5 ? 'crack' : q < 0.75 ? 'oil' : 'patch', x, z, q < 0.5 ? r.range(3, 7) : r.range(1, 3), q < 0.5 ? 0.9 : r.range(0.9, 2), r() * 6, y + 0.006]); } }
  }
}

export function carPark(L, r, cb, colliders, P, rich) {
  const y = 0.19; road(cb, L.x0, L.z0, L.x1, L.z1, y); (P.parkLots ||= []).push(L);
  if (L.x0 < -200) { // Seagrape Avenue: under its middle lies a garage, whose two ramps come up on the west side (features/interiors.js)
    field(cb, colliders, P, r, rich, { x0: L.x0 + 37, z0: L.z0 + 1.5, x1: L.x1 - 1.5, z1: L.z1 - 1.5, along: 'x', y, busy: 0.34, keep: [[-290, 54, -246, 71], [-290, 119, -246, 136]] });
    island(cb, colliders, -271, 82, -253, 108, y); for (const [x, z, k] of [[-266, 87, 'oak'], [-257, 104, 'oak'], [-267, 102, 'sabal'], [-257, 86, 'sabal']]) (P.lotTrees ||= []).push({ x, y: y + 0.1, z, h: 7, s: r(), want: k }); for (let i = 0; i < 9; i++) (P.lotBushes ||= []).push({ type: i % 2 ? 'shrub' : 'shrub2', x: r.range(-269.5, -254.5), y: y + 0.12, z: r.range(83.5, 106.5), yaw: 0 }); for (const z of [91, 98]) P.items.push({ type: 'bench', x: -251.6, y, z, yaw: PI / 2 });
    (P.stills ||= []).push(['kiosk', -262, 113.6, PI, 0]); (P.lotBoards ||= []).push([-262, 78.6, 0, 6]);
  } else { // Heron Way: the police headquarters stand on the larger part of it (features/west/hq.js)
    field(cb, colliders, P, r, rich, { x0: L.x1 - 29, z0: L.z0 + 1.5, x1: L.x1 - 2, z1: L.z1 - 1.5, along: 'z', y, busy: 0.36 });
    for (const [a, b] of [[-114, -96], [-58, -40]]) { island(cb, colliders, a, 228.4, b, 232, y); for (let i = 0; i < 3; i++) (P.lotTrees ||= []).push({ x: a + 3 + i * 6, y: y + 0.1, z: 230.2, h: 7, s: r(), want: i === 1 ? 'oak' : 'sabal', size: 0.85 }); for (let i = 0; i < 5; i++) (P.lotBushes ||= []).push({ type: 'shrub', x: a + 1.6 + i * 3.7, y: y + 0.12, z: 230.2 + r.range(-0.8, 0.8), yaw: 0 }); }
  }
}

// The filling stations lie on huge lots: pumps in the middle, a store in the west, car parks on both sides
export function stationGround(L, r, cb, colliders, P, rich) {
  const y = 0.19, { x0, z0, x1, z1 } = L, cx = (x0 + x1) / 2, w0 = x0 + 33.6, w1 = cx - 12.4, e0 = cx + 21.4, e1 = x1 - 1; road(cb, w0, z0 + 1, w1, z1 - 1, y); road(cb, e0, z0 + 1, e1, z1 - 1, y);
  for (const [a, b, c, d] of [[x0, z0, w0, z1], [w1, z0, e0, z1], [e1, z0, x1, z1], [w0, z0, w1, z0 + 1], [w0, z1 - 1, w1, z1], [e0, z0, e1, z0 + 1], [e0, z1 - 1, e1, z1]]) cb.get(cx, (z0 + z1) / 2, 'concrete').hrect(a, b, c, d, y);
  const f = { y, z0: z0 + 2, z1: z1 - 2, along: 'z', busy: 0.3 }; field(cb, colliders, P, r, rich, { ...f, x0: w0 + 0.2, x1: w1, one: w1 - w0 < 20 ? 1 : 0 }); const wide = e1 - e0 < 38 ? e1 - 13.2 : e1; field(cb, colliders, P, r, rich, { ...f, x0: e0, x1: wide }); if (wide < e1) field(cb, colliders, P, r, rich, { ...f, x0: wide, x1: e1, one: 1 });
  // in front of the store: trolleys in rows and a few that somebody left
  const mid = (z0 + z1) / 2 - 2; for (const z of [mid - 14.5, mid + 14.5]) { P.items.push({ type: 'trolleys', x: x0 + 31.2, y: 0.19, z, yaw: PI / 2 }, { type: 'trolleys', x: x0 + 31.2, y: 0.19, z: z + 0.72, yaw: PI / 2 }); } for (let i = 0; i < (rich ? 4 : 1); i++) P.items.push({ type: 'trolley', x: r.range(w0 + 0.8, w0 + 3.6), y, z: r.range(z0 + 14, z1 - 14), yaw: r() * 6 }); for (let i = 0; i < 3; i++) P.items.push({ type: 'plant', x: x0 + 30.6, y: 0.19, z: mid - 5 + i * 5, yaw: r() * 6 });
  (P.lotBoards ||= []).push([e1 - 3.6, z0 + 1.2, PI, x0 < 0 ? 2 : 3]); (P.stills ||= []).push(['kiosk', cx + 16.6, z0 + 9, PI, 1]);
  for (let i = 0; i < 9; i++) P.marks.push(['oil', cx + r.range(-10, 10), (z0 + z1) / 2 + r.range(-5, 5), r.range(0.8, 2), r.range(0.8, 1.8), r() * 6, 0.196]); for (const s of [-1, 1]) P.marks.push(['skid', cx + s * 13, (z0 + z1) / 2 + r.range(-8, 8), 8, 1.8, PI / 2, 0.197], ['patch', cx + s * 9, z0 + 22, 4, 3, 0, 0.196]);
}

// goods and gear in the working yards of the airfield and the army base (loose street things; their ground: features/west/wear.js)
export function workYards(P, rich) {
  if (!rich) return; const L = (type, x, z, yaw = 0, y = 0.05) => P.items.push({ type, x, y, z, yaw });
  L('forklift', -959.6, 45.5, 2.7); for (const [x, z] of [[-962.4, 49], [-961.7, 49.2], [-962.1, 48.4], [-957, 50.2]]) L('barrel', x, z, x); L('pallets', -959.4, 50, 0.1); L('pallet', -957.4, 47.6, 0.6); for (const [x, z] of [[-1001.6, 48], [-1000.4, 48.3], [-1001.2, 46.8]]) L('crate', x, z, x * 3); L('reel', -1002, 43.6, 0.3); for (const [x, z] of [[-1002.6, 38], [-1002.6, 35], [-921, 49.6], [-919, 49.6], [-917, 49.6], [-871.4, -20], [-871.4, -23]]) L('cone', x, z); L('barrel', -920.2, 50.6); L('barrel', -919.4, 50.7, 2); L('pallets', -916.4, 51, 0);
  // motor pool of Fort Brava: stores along the back walls of the sheds
  const r = rng(77015), wall = (x0, x1, z, s) => { for (let x = x0; x < x1; x += r.range(6.5, 13)) { const q = r(), b = z + s * 0.5; if (q < 0.3) for (let i = 0; i < 4; i++) L('barrel', x + (i % 2) * 0.66, b + s * (i >> 1) * 0.66, i); else if (q < 0.55) { L('crate', x, b, 0.1); L('crate', x + 1.2, b, -0.2); if (r() < 0.5) L('crate', x + 0.5, b + s * 1.25, 0.6); } else if (q < 0.75) { L('pallets', x, b, 0); if (r() < 0.6) L('pallets', x + 1.6, b, 0.05); } else if (q < 0.88) { L('reel', x, b, PI / 2); L('reel', x + 1.9, b, PI / 2); } else { L('cone', x, b); L('cone', x + 1.6, b); L('box', x + 0.8, b, 0.3); } } };
  for (const [a, b] of [[-1382, -1296], [-1490, -1418]]) { wall(a, b, -297, -1); wall(a, b, -327, 1); } L('forklift', -1402, -303, 1.2); L('forklift', -1286, -322, -2.2); for (const x of [-1462, -1438, -1346, -1322]) { L('cone', x, -300.6); L('cone', x, -323.4); }
}

// the car park of the airport on Isla Brava (its ground: features/west/land.js): wheel stops, stains, a few luggage trolleys
export function terminalPark(P, r, rich) {
  if (!rich) return; const x0 = -1394, y = 0.055; for (const [z, s] of [[172.5, 1], [189, -1], [191.4, 1], [208, -1]]) for (let i = 0; i < 75; i++) { const x = x0 + (i + 0.5) * 2.8; if (i % 2 === 0 || r() < 0.4) P.items.push({ type: 'stop', x, y, z: z + s * 0.62, yaw: 0 }); if (r() < 0.25) P.marks.push(['oil', x + r.range(-0.4, 0.4), z + s * r.range(1.6, 3.6), r.range(0.6, 1.5), r.range(0.6, 1.4), r() * 6, y + 0.012]); }
  for (const x of [-1372, -1284, -1216]) P.items.push({ type: 'trolleys', x, y: 0.175, z: 170.2, yaw: PI / 2 }); for (let i = 0; i < 5; i++) P.items.push({ type: 'trolley', x: r.range(-1390, -1190), y, z: r() < 0.5 ? 180.6 : 199.8, yaw: r() * 6 });
}
