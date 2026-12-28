// Decides what grows where. The builders only note down spots (P.palms: x, y, z, height; P.items: bushes; P.hedges; P.beds: ground along
// walls); here every spot gets a plant that fits the place and the room it has: leaning coconut palms by the sea, straight royal palms along the
// avenues, shade trees in the back streets and parks, bushes at house fronts, dune grass, green edges around the island.
import { rng, clamp } from '../core/utils.js';
import { MAP, WEST, districtOf } from './citygen.js';
import { trees as isleTrees, POTS, BEDS } from './isle.js';
import { PALM_H, PLANTS, trunkAt, trunkRadius } from './plants.js';
import { SEA, bed, dune, duneGap } from './shore.js';
import { ISLETS } from './farmap.js';

const TREE = { oak: { R: 3.9, h: 6.8, r: 0.24, k: 0.55 }, almond: { R: 2.8, h: 6.2, r: 0.17, k: 0.5 }, flame: { R: 4.6, h: 5.6, r: 0.22, k: 0.42 } }, PALM = { coco1: 1, coco2: 1, royal: 1, sabal: 1 };

export function plantTown(city, P, world, field, rich) {
  const r = rng(9137), pick = (...a) => a[Math.floor(r() * a.length)], G = new Map(), C = 24, W = []; P.trees = []; P.bushes = [];
  // how far the next wall is
  for (const c of world.colliders) if (c.kind === 'building') { W.push(c); for (let i = Math.floor((c.x - c.hx) / C); i <= Math.floor((c.x + c.hx) / C); i++) for (let j = Math.floor((c.z - c.hz) / C); j <= Math.floor((c.z + c.hz) / C); j++) { const k = i * 4096 + j; if (!G.has(k)) G.set(k, []); G.get(k).push(c); } }
  const room = (x, z, up = 0) => { let d = 14; const i = Math.floor(x / C), j = Math.floor(z / C); for (let a = i - 1; a <= i + 1; a++) for (let b = j - 1; b <= j + 1; b++) for (const c of G.get(a * 4096 + b) || []) { if (c.y + c.hy < up) continue; const dx = Math.max(Math.abs(x - c.x) - c.hx, 0), dz = Math.max(Math.abs(z - c.z) - c.hz, 0); d = Math.min(d, Math.sqrt(dx * dx + dz * dz)); } return d; };
  const inPool = (x, z, m) => P.pools.some((q) => x > q.x0 - m && x < q.x1 + m && z > q.z0 - m && z < q.z1 + m), towards = (dx, dz) => Math.atan2(-dz, dx);

  const palm = (p, kind, lean) => {
    const [fam, k] = PLANTS[kind].palm, size = r.range(0.9, 1.1), trunk = fam === 'royal' ? clamp(p.h * 0.82, 6.5, 11) : fam === 'sabal' ? clamp(p.h * 0.66, 3.6, 8) : clamp(p.h * 0.88, 5.6, 12), q = trunk / (PALM_H[fam] * size), yaw = lean === undefined ? r() * 6.283 : lean + r.range(-0.5, 0.5), c = Math.cos(yaw), s = Math.sin(yaw);
    field.add(kind, p.x, p.y - 0.02, p.z, { yaw, size, stretch: q, tint: r() }); const at = (y) => { const l = trunkAt(fam, k, Math.min(1, y / trunk), PALM_H[fam])[0] * q * size; return [p.x + c * l, p.y + y, p.z - s * l]; }; const top = Math.min(4.6, trunk * 0.9);
    p.kind = kind; p.at = at; p.A = at(0.25); p.B = at(top); p.R = trunkRadius[fam](0.3) * size; p.h = trunk; p.crown = fam === 'sabal' ? 2.1 : fam === 'royal' ? 3.2 : 3.9; p.cover = fam === 'sabal' ? 0.5 : 0.32;
  };
  const tree = (p, kind, limit = 1.15) => {
    const T = TREE[kind], free = room(p.x, p.z, 3), size = Math.min(limit, r.range(0.82, 1.18), free / (T.R * 0.8)); if (size < 0.52) return false; field.add(kind, p.x, p.y - 0.04, p.z, { yaw: r() * 6.283, size, tint: r() });
    p.kind = kind; p.at = (y) => [p.x, p.y + y, p.z]; p.A = p.at(0.25); p.B = p.at(2.3 * size); p.R = T.r * size; p.h = T.h * size; p.crown = T.R * size * 0.85; p.cover = T.k; P.trees.push(p); return true;
  };
  const bush = (kind, x, y, z, size, o = {}) => { field.add(kind, x, y - 0.03, z, { yaw: r() * 6.283, size, tint: r(), variant: kind === 'flower' ? pick(0, 0, 1, 2) : 0, ...o }); };

  // ---------- palms and trees on the spots the builders chose ----------
  for (const p of P.palms) {
    const d = districtOf(p.x, p.z), x = r(), out = p.out ? towards(p.out[0], p.out[1]) : undefined;
    if (p.x > 404) palm(p, x < 0.45 ? 'coco1' : x < 0.86 ? 'coco2' : 'sabal', towards(1, r.range(-1.2, 1.2)));
    else if (p.median || p.avenue) palm(p, p.median && x < 0.12 ? 'sabal' : 'royal', out);
    else if (d === 'deco' || d === 'collins') palm(p, d === 'collins' && x < 0.5 ? 'royal' : x < 0.8 ? pick('coco1', 'coco2') : 'sabal', out);
    else if (d === 'park') { if (x > 0.52 || !tree(p, x < 0.3 ? 'oak' : x < 0.42 ? 'flame' : 'almond', 1.35)) palm(p, pick('coco1', 'coco2', 'royal', 'sabal')); }
    else if (d === 'residential' || d === 'havana') { if (x > (d === 'havana' ? 0.62 : 0.56) || !tree(p, d === 'havana' ? (x < 0.45 ? 'almond' : 'flame') : pick('oak', 'oak', 'almond', 'flame'))) palm(p, pick('coco1', 'coco2', 'sabal', 'sabal'), out); }
    else if (p.street) { if (x > 0.78 || !tree(p, pick('almond', 'almond', 'oak', 'flame'), 0.95)) palm(p, pick('sabal', 'royal'), out); }
    else if (x > 0.3 || !tree(p, pick('oak', 'almond'))) palm(p, pick('royal', 'royal', 'sabal', 'coco2'), out);
  }
  // ---------- bushes ----------
  for (const i of P.items) if (i.type === 'shrub' || i.type === 'shrub2') { const x = r(), big = districtOf(i.x, i.z) === 'park' && x < 0.35; if (big) { bush('areca', i.x, i.y, i.z, r.range(0.8, 1.15)); P.bushes.push({ x: i.x, y: i.y, z: i.z, r: 0.6, h: 1.6 }); } else { const g = x < 0.55, s = r.range(0.8, 1.25); bush(g ? 'grape' : 'flower', i.x, i.y, i.z, s); P.bushes.push({ x: i.x, y: i.y, z: i.z, r: 0.5 * s, h: 1.1 * s }); if (r() < 0.6) bush('flower', i.x + r.range(-1.2, 1.2), i.y, i.z + r.range(-1.2, 1.2), r.range(0.6, 0.95)); } }
  P.items = P.items.filter((i) => i.type !== 'shrub' && i.type !== 'shrub2');
  for (const h of P.hedges) { const along = h.x1 - h.x0 > h.z1 - h.z0, L = along ? h.x1 - h.x0 : h.z1 - h.z0, s = h.h / 1.5, n = Math.max(1, Math.round(L / (1.86 * s))), t = r(); for (let k = 0; k < n; k++) { const a = ((k + 0.5) / n) * L; field.add('hedge', along ? h.x0 + a : (h.x0 + h.x1) / 2, 0.13, along ? (h.z0 + h.z1) / 2 : h.z0 + a, { yaw: (along ? 0 : Math.PI / 2) + (r() < 0.5 ? Math.PI : 0), size: s, tint: clamp(t + r.range(-0.12, 0.12), 0, 1) }); } }
  // strips of ground along walls
  const strip = (F, a, b, d, y, style) => { for (let u = a + 0.35; u < b - 0.25;) { const v = r(), q = F.P(u, -d + r.range(-0.08, 0.08)); if (room(q[0], q[1]) < 0.15) { u += 0.5; continue; } if (style === 'house' && v < 0.42) { bush('flower', q[0], y, q[1], r.range(0.62, 1)); u += r.range(0.8, 1.2); } else if (v < 0.5 && style !== 'house') { bush('spiky', q[0], y, q[1], r.range(0.7, 1.15)); u += r.range(0.7, 1.1); } else if (v < 0.76) { bush('fern', q[0], y, q[1], r.range(0.8, 1.35)); u += r.range(0.4, 0.62); } else { bush('mat', q[0], y, q[1], r.range(0.8, 1.2)); u += r.range(0.6, 0.9); } } };
  for (const b of P.beds) strip(b.F, b.a, b.b, 0.5, b.y, 'house');
  if (rich) for (const g of P.graffiti) { const m = g.F.P((g.a + g.b) / 2, -0.5), d = districtOf(m[0], m[1]); if (g.b - g.a > 3 && r() < (d === 'deco' || d === 'collins' ? 0.7 : d === 'residential' ? 0.6 : d === 'midtown' ? 0.35 : 0.12)) { g.green = true; strip(g.F, g.a, g.b, 0.42, 0.15, 'wall'); } }
  // gardens behind the houses: seen from the street above the roofs, and from the air
  for (const l of city.lots) if (l.type === 'house') for (let i = rich ? r.int(3, 5) : r.int(1, 3); i > 0; i--) for (let k = 0; k < 5; k++) { const x = r.range(l.x0 + 1.6, l.x1 - 1.6), z = r.range(l.z0 + 1.6, l.z1 - 1.6), f = room(x, z); if (f < 1.9 || inPool(x, z, 1.2)) continue; const p = { x, y: 0.15, z, h: r.range(6, 10), s: r() }, v = r(); if (v < 0.2) bush('areca', x, 0.15, z, r.range(0.8, 1.2)); else { if (v < 0.42 || !tree(p, pick('oak', 'almond', 'flame', 'oak'), 1.05)) palm(p, pick('coco1', 'coco2', 'sabal')); P.palms.push(p); } break; }
  // central strips of the avenues: flowers and grasses in groups between the palms
  for (const m of city.medians || []) { const along = m.x1 - m.x0 > m.z1 - m.z0, L = along ? m.x1 - m.x0 : m.z1 - m.z0; for (let s = 3; s < L - 2; s += r.range(1, 1.5)) { if (((s - 6) % 13 + 13) % 13 < 1.4 || Math.sin(s * 0.42 + m.x0 * 0.3 + m.z0 * 0.2) < -0.25) continue; const o = r.range(-0.7, 0.7), v = r(); bush(v < 0.5 ? 'flower' : v < 0.72 ? 'spiky' : 'fern', along ? m.x0 + s : (m.x0 + m.x1) / 2 + o, 0.16, along ? (m.z0 + m.z1) / 2 + o : m.z0 + s, r.range(0.6, 0.95)); } }
  // ---------- dunes: sea oats on the crest, sea grapes on the side of the town ----------
  const step = rich ? 1.15 : 2.6; for (let z = MAP.z0 + 6; z < MAP.z1 - 4; z += step) { const g = duneGap(z); if (g < 0.35) continue; for (let k = 0; k < 4; k++) { const x = 434.5 + r() * 12.5, h = dune(x, z), zz = z + r() * step; if (r() > 0.3 + h) continue; bush('oats', x, bed(x, zz), zz, r.range(0.5, 1.15)); if (r() < 0.25) bush('mat', x + r.range(-1, 1), bed(x, zz), zz + r.range(-1, 1), r.range(0.8, 1.5)); } if (r() < 0.42 * step / 1.15) { const x = 433.4 + r() * 2.6, zz = z + r(); bush('grape', x, bed(x, zz), zz, r.range(0.7, 1.35)); } if (r() < 0.3) { const x = 434 + r() * 12; bush('mat', x, bed(x, z), z, r.range(0.9, 1.4)); } }
  // ---------- the green edge of the island and of the airfield: hides the straight rim from the sea and from the air ----------
  const shore = (x, z, dens, low) => { const y = bed(x, z); if (y < SEA + 0.12 || y > 0.4) return; const v = r(); if (v < dens) bush('grape', x, y, z, r.range(0.9, 1.7)); else if (!low && v < dens + 0.035) { const p = { x, y, z, h: r.range(6, 10), s: r() }; palm(p, pick('coco1', 'coco2', 'sabal')); P.palms.push(p); } else if (!low && v < dens + 0.06) { const p = { x, y, z, h: 6, s: r() }; if (tree(p, 'almond', 0.9)) P.palms.push(p); } else if (v < dens + 0.2) bush('oats', x, y, z, r.range(0.6, 1)); };
  for (const s of [-1, 1]) for (let x = MAP.x0 + 4; x < 428; x += rich ? 2.1 : 5) for (let k = 0; k < 2; k++) shore(x + r() * 2, s * (MAP.z1 + 0.8 + r() * r() * 17), 0.5, false); // north and south
  for (const [x0, x1, z0, z1] of [[-868, -806, 120.6, 131], [-1610, -962, -611, -600.6], [-959.4, -949, -598, -274], [-956, -806, -283, -272.6], [-1621, -1610.6, -598, 588], [-1608, -874, 590.6, 601], [-871.4, -861, 172, 588]]) { const a = (x1 - x0) * (z1 - z0) / (rich ? 13 : 40); for (let i = 0; i < a; i++) shore(r.range(x0, x1), r.range(z0, z1), 0.55, true); }
  for (const [x, z] of POTS) bush('areca', x, 0.78, z, r.range(0.95, 1.15));
  // Isla Brava
  for (const t of isleTrees(rich)) { const p = { x: t.x, y: WEST.y, z: t.z, h: t.h, s: r(), isle: true }; if (PALM[t.kind]) palm(p, t.kind); else if (!tree(p, t.kind, 1.25)) continue; P.palms.push(p); }
  // mangrove islets in the bay
  if (rich) for (const [x, z, R] of ISLETS) for (let i = 0; i < R * R / 26; i++) { const a = r() * 6.283, d = Math.sqrt(r()) * (R - 3), px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d, v = r(), y = SEA - 0.05; if (v < 0.34) field.add('almond', px, y - 0.6, pz, { yaw: a * 7, size: r.range(0.6, 1.05), tint: r() * 0.5 }); else if (v < 0.4) palm({ x: px, y, z: pz, h: r.range(6, 10) }, pick('coco1', 'coco2')); else if (v < 0.5) field.add('oak', px, y - 1.2, pz, { yaw: a * 5, size: r.range(0.5, 0.8), tint: r() * 0.5 }); else bush('grape', px, y, pz, r.range(1.2, 2.2)); }
  // flower beds: two rows of blossoms, a colour for every few metres, with spiky plants and ferns between them
  for (const b of BEDS) { const along = b.x1 - b.x0 > b.z1 - b.z0, L = along ? b.x1 - b.x0 : b.z1 - b.z0, w = along ? b.z1 - b.z0 : b.x1 - b.x0, st = rich ? 0.46 : 0.85, n = Math.floor(L / st), at = (a, o) => (along ? [b.x0 + a, (b.z0 + b.z1) / 2 + o] : [(b.x0 + b.x1) / 2 + o, b.z0 + a]); for (let i = 0; i < n; i++) for (const s of [-1, 1]) { const a = (i + 0.5 + s * 0.2) * st + r.range(-0.06, 0.06), q = at(a, s * w * 0.27 + r.range(-0.05, 0.05)), mid = Math.round((a - 2) / 4) * 4 + 2; if (s > 0 && Math.abs(a - mid) < st * 0.5) { const c = at(a, 0); bush(i % 3 ? 'spiky' : 'fern', c[0], b.y + 0.02, c[1], r.range(0.75, 0.95)); } bush('bloom', q[0], b.y, q[1], (rich ? 1 : 1.45) * r.range(0.46, 0.58), { variant: Math.floor(Math.abs(Math.sin(Math.floor(a / 2.6) * 7.7 + b.x0 * 0.7 + b.z0 * 0.31)) * 97) % 3 }); } }
  // car parks (carparks.js): trees whose kind is given, and what grows under them
  for (const p of P.lotTrees || []) { if (PALM[p.want] || !tree(p, p.want, p.size || 1)) palm(p, PALM[p.want] ? p.want : 'sabal'); P.palms.push(p); }
  for (const i of P.lotBushes || []) { const v = r(), s = r.range(0.55, 0.95); if (!rich && r() < 0.5) continue; bush(v < 0.4 ? 'grape' : 'flower', i.x, i.y, i.z, s); P.bushes.push({ x: i.x, y: i.y, z: i.z, r: 0.5 * s, h: 1.1 * s }); }
  return field.n;
}
