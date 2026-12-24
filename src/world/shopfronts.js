import { SIGNS } from './sign-atlas.js';
import { ST, WALL, FASCIA } from './facade.js';
import { BASE, GLOW } from './wallkit.js';

// Ground floors along the streets: rows of shops with piers, fascia, sign, recessed glass with goods, doors, awnings, projecting signs and stickers;
// also house entrances, garage doors and hotel lobbies. The glass itself (rooms, goods, shutters at closing time) is drawn by the facade shader.
// Types of shop = numbers of the interiors and window goods in tex/rooms.webp: 0 café 1 clothes 2 barber 3 pharmacy 4 electronics 5 market 6 food and bars 7 services

// Places one can really walk into (features/interiors*.js; same positions there). x, z: middle of the door, w: free width of the doorway
export const SITES = [
  { name: 'FRUTERIA', front: 's', x: -116.6, z: 146.3, w: 1.7, half: 6.5, type: 5 }, { name: 'DINER', front: 's', x: -230.5, z: -90.5, w: 1.7, half: 7, type: 6 },
  { name: 'GYM', front: 'n', x: -527.5, z: 290.5, w: 1.7, half: 7, type: 7 }, { name: 'HOTEL MIRADOR', front: 's', x: -181.1, z: -212.7, w: 3.7, half: 9, type: 0 },
  { name: 'EL FARO CLUB', front: 's', x: -7.35, z: 29.5, w: 1.7, half: 7, type: 6 }, { name: 'BOUTIQUE SOL', front: 'n', x: -8.45, z: -69.4, w: 1.7, half: 7, type: 1 }, { name: 'APARTMENT 1A', front: 'n', x: 133.2, z: 50.5, w: 1.4, half: 3.2, type: -1 }];
export const siteFor = (L) => SITES.find((s) => s.front === L.front && s.x > L.x0 && s.x < L.x1 && s.z > L.z0 - 1 && s.z < L.z1 + 1 && Math.abs(s.z - (s.front === 's' ? L.z1 : L.z0)) < 4);

const BADGE = { 0: [0], 1: [11, 15, 13], 2: [1], 3: [2, 14], 4: [5, 6], 5: [4, 7, 12, 10], 6: [3, 12, 4], 7: [8, 9] }; // which round signs suit which shop
const TALL = { 0: [2], 2: [6], 5: [4], 6: [1, 3, 5, 9], 1: [7], 7: [8] };
const HOURS = { 0: [19, 22], 1: [19.5, 21], 2: [19, 20.5], 3: [21, 0], 4: [19.5, 21], 5: [22.5, 0], 6: [25, 0], 7: [18.5, 20] };
const FRAMES = [[0.72, 0.73, 0.74], [0.16, 0.16, 0.17], [0.93, 0.92, 0.9], [0.42, 0.3, 0.2], [0.14, 0.3, 0.25], [0.18, 0.22, 0.34]];
const BLINDS = [[0.62, 0.63, 0.64], [0.52, 0.56, 0.6], [0.36, 0.48, 0.44], [0.7, 0.66, 0.56], [0.55, 0.3, 0.26], [0.3, 0.33, 0.4]];
const TILE = [[0.2, 0.42, 0.44], [0.75, 0.72, 0.64], [0.62, 0.28, 0.24], [0.2, 0.3, 0.5], [0.85, 0.84, 0.8], [0.25, 0.26, 0.27], [0.8, 0.62, 0.3]];
const used = SIGNS.band.map(() => 0);
// strong colours for what stands out from the wall, by type of shop
const POP = { 0: [[0.05, 0.42, 0.4], [0.55, 0.25, 0.12], [0.93, 0.88, 0.76]], 1: [[0.85, 0.25, 0.45], [0.1, 0.1, 0.12], [0.93, 0.9, 0.86]], 2: [[0.12, 0.2, 0.5], [0.7, 0.1, 0.12], [0.92, 0.92, 0.94]], 3: [[0.08, 0.5, 0.28], [0.9, 0.93, 0.9]], 4: [[0.95, 0.72, 0.06], [0.08, 0.22, 0.55], [0.12, 0.13, 0.16]], 5: [[0.93, 0.48, 0.08], [0.16, 0.5, 0.18], [0.8, 0.14, 0.1]], 6: [[0.72, 0.1, 0.08], [0.95, 0.66, 0.1], [0.16, 0.12, 0.1], [0.1, 0.4, 0.5]], 7: [[0.1, 0.18, 0.36], [0.35, 0.36, 0.4], [0.6, 0.48, 0.2]] };
const NEON = [[1, 0.2, 0.55], [0.15, 0.85, 1], [1, 0.62, 0.15], [0.35, 1, 0.55], [0.75, 0.35, 1]]; let lastStyle = -1, lastPop = -1;
export const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const pickSign = (type, r) => { let best = -1, m = 1e9; SIGNS.band.forEach((s, i) => { if (s[4] === type) { const v = used[i] + r() * 0.9; if (v < m) { m = v; best = i; } } }); used[best]++; return SIGNS.band[best]; };
const WEIGHT = { havana: [16, 11, 12, 8, 13, 16, 17, 9], midtown: [20, 14, 9, 11, 9, 11, 16, 12], collins: [20, 22, 7, 7, 7, 10, 24, 5], deco: [18, 22, 6, 6, 7, 10, 26, 5] };
export function pickType(r, d) { const w = WEIGHT[d] || WEIGHT.midtown; let t = r() * w.reduce((a, b) => a + b, 0); for (let i = 0; i < 8; i++) if ((t -= w[i]) < 0) return i; return 0; }

// house number: digits left to right starting at a
export function number(K, F, a, y, n, d = -0.02, h = 0.2, style = 0) { const s = String(n), w = h * 0.7; [...s].forEach((c, i) => K.sg.flat(F, a + i * w, a + (i + 1) * w, d, y, y + h, SIGNS['num' + style][+c], 0)); }

// one shop between a and b. o: col, trim, wall (surface), seed, district, floors, sky, age, no (house number)
export function shop(K, F, a, b, o, r, type = pickType(r, o.district), site = null) {
  const { skin: S, sg, aw } = K, U = b - a, seed = r(), sign = site ? SIGNS.site.find((s) => s[4] === site.name) : pickSign(type, r), edge = sign ? sign.slice(6, 9) : o.col, y0 = BASE, sky = o.sky || 8, age = o.age ?? 4;
  const pw = Math.min(0.55, 0.28 + r() * 0.24), rec = 0.2, p = r(), body = p < 0.42 ? { col: o.col, wall: o.wall, pat: FASCIA.paint } : p < 0.62 ? { col: r.pick(TILE), pat: FASCIA.tiles } : p < 0.74 ? { col: [0.42, 0.28, 0.18], pat: FASCIA.wood } : p < 0.84 ? { col: [0.8, 0.77, 0.7], pat: FASCIA.stone } : { col: mix(edge, [0.5, 0.5, 0.5], 0.25), pat: FASCIA.metal }; Object.assign(body, { seed, age });
  const frame = r.pick(FRAMES), blind = r.pick(BLINDS), yT = r() < 0.6 ? 3.02 : 2.8, b0 = 3.18, b1 = 4.24, low = [0.62, 0.3, 0.72, 0.5, 0.8, 0.72, 0.66, 0.6][Math.max(0, type)] + BASE, closed = !site && r() < 0.075;
  const bandC = { col: mix(edge, o.col, sign[5] === 0 ? 0.12 : 0.04), pat: FASCIA.paint, wall: WALL.stucco, seed, age: Math.min(age, 4) };
  // piers, fascia, the recess
  S.panel(F, a, a + pw, 0, y0, b0, body); S.panel(F, b - pw, b, 0, y0, b0, body); S.panel(F, a, b, -0.05, b0, b1, bandC); S.flat(F, a, b, -0.05, 0, b1, bandC); S.flat(F, a, b, -0.05, rec, b0, bandC, true);
  S.cross(F, a + pw, 0, rec, y0, b0, body); S.cross(F, b - pw, rec, 0, y0, b0, body); S.panel(F, a + pw, b - pw, rec, yT, b0, { col: frame, pat: FASCIA.metal, seed, age: 2 });
  if (!site) K.recess(F, a + pw, b - pw, rec - 0.02, b0); else { const e = site.w / 2 + 0.16; K.recess(F, a + pw, site.a - e, rec - 0.02, b0); K.recess(F, site.a + e, b - pw, rec - 0.02, b0); }
  const L = a + pw, R = b - pw, W = R - L, hour = site ? 0 : r.pick(HOURS[Math.max(0, type)]), gl = { unitW: W, frame, blind, room: Math.max(0, type), card: Math.max(0, type), seed, hour, age, sky };
  // sign: a box in front of the fascia, or paint and letters right on it
  const h = Math.min(0.9, (U - 0.36) / 7.75), w = h * 7.75, ca = (a + b) / 2, cy = (b0 + b1) / 2, dep = sign[5] === 0 ? 0.03 : 0.16, dk = { col: [0.3, 0.3, 0.31], pat: FASCIA.metal, seed, age: 2 };
  if (dep > 0.1) { S.flat(F, ca - w / 2, ca + w / 2, -0.05 - dep, -0.05, cy + h / 2, dk); S.flat(F, ca - w / 2, ca + w / 2, -0.05 - dep, -0.05, cy - h / 2, dk, true); S.cross(F, ca + w / 2, -0.05 - dep, -0.05, cy - h / 2, cy + h / 2, dk); S.cross(F, ca - w / 2, -0.05, -0.05 - dep, cy - h / 2, cy + h / 2, dk); }
  sg.flat(F, ca - w / 2, ca + w / 2, -0.055 - dep, cy - h / 2, cy + h / 2, sign, sign[5]);
  if (closed) { S.panel(F, L, R, rec, y0, yT, { col: blind, st: ST.SHUTTER, seed, age: 6 }); if (r() < 0.6) sg.flat(F, ca - 0.75, ca + 0.75, rec - 0.02, 1.35, 2.35, SIGNS.rent[0], 0); K.P.shutters.push({ F, a: L, b: R, d: rec, seed }); return; }
  // door
  const dw = site ? site.w : type === 3 || type === 5 || r() < 0.3 ? 1.9 : 1.02, side = site ? 1 : U > 8 ? r.int(0, 2) : r() < 0.5 ? 0 : 2, dk2 = !site && r() < 0.35 ? 0.42 : 0; let da = side === 0 ? L + 0.25 * (r() < 0.5) : side === 2 ? R - dw - 0.25 * (r() < 0.5) : (L + R) / 2 - dw / 2; if (site) da = site.a - dw / 2;
  const mat = { col: [0.3, 0.3, 0.31], col2: [0.62, 0.6, 0.55], pat: FASCIA.mosaic, seed, age };
  if (site) { // the doorway belongs to the interior: leave it free and close the wall around it
    const e = 0.16, t = BASE + (site.w > 3 ? 2.78 : 2.58); S.panel(F, da - e, da, 0, y0, b0, body); S.panel(F, da + dw, da + dw + e, 0, y0, b0, body); S.panel(F, da, da + dw, 0, t, b0, body); S.cross(F, da - e, rec, 0, y0, b0, body); S.cross(F, da + dw + e, 0, rec, y0, b0, body); da -= e; }
  else {
    S.glass(F, da, da + dw, rec + dk2, low, yT, { ...gl, xo: da - L, kind: dw > 1.5 ? 2 : 1 });
    if (dk2) K.recess(F, da, da + dw, rec + dk2, yT); if (dk2) { const sd = { col: frame, pat: FASCIA.metal, seed, age: 2 }; S.cross(F, da, rec, rec + dk2, y0, yT, sd); S.cross(F, da + dw, rec + dk2, rec, y0, yT, sd); S.flat(F, da, da + dw, rec, rec + dk2, yT, sd, true); }
    S.flat(F, da, da + dw, 0, rec + dk2, y0 + 0.012, mat); const px = da + dw + 0.08 < R - 0.35 ? da + dw + 0.08 : da - 0.4;
    if (px > L) { sg.flat(F, px, px + 0.3, rec - 0.012, 1.3, 1.7, SIGNS.hours[0], 0); if (r() < 0.6) sg.flat(F, px, px + 0.15, rec - 0.012, 0.95, 1.25, SIGNS.cards[0], 0); }
  }
  const dr = da + dw + (site ? 0.32 : 0), low1 = { col: p < 0.42 ? mix(o.col, [0.25, 0.25, 0.25], 0.35) : body.col, col2: r.pick(TILE), pat: r() < 0.5 ? FASCIA.tiles : p < 0.42 ? FASCIA.paint : body.pat, seed, age };
  for (const [x0, x1] of [[L, da], [dr, R]]) {
    if (x1 - x0 < 0.12) continue; if (x1 - x0 < 0.7) { S.panel(F, x0, x1, rec - 0.03, y0, yT, low1); continue; }
    S.panel(F, x0, x1, rec - 0.05, y0, low, low1); S.flat(F, x0, x1, rec - 0.05, rec, low, { col: frame, pat: FASCIA.metal, seed }); S.glass(F, x0, x1, rec, low, yT, { ...gl, xo: x0 - L });
  }
  // stickers and small neons on the biggest pane
  const big = da - L > R - dr ? [L, da] : [dr, R], bw = big[1] - big[0];
  if (bw > 1.6) { if ([0, 2, 5, 6].includes(type) && r() < 0.65) { const s = SIGNS.open[type === 5 || type === 6 ? r.int(0, 3) : r.int(0, 1)], x = big[0] + 0.3 + r() * (bw - 1.4); sg.flat(F, x, x + 0.8, rec + 0.04, yT - 0.98, yT - 0.66, s, 3); } if (type === 1 && r() < 0.5) { const x = big[0] + 0.3 + r() * (bw - 1.3); sg.flat(F, x, x + 0.75, rec - 0.012, 1.5, 2.25, SIGNS.sale[0], 0); } if (r() < 0.25) { const x = big[1] - 0.55; sg.flat(F, x, x + 0.4, rec - 0.012, 1.25, 1.8, r.pick(SIGNS.poster), 0); } }
  // awning, projecting sign, menu board, plants
  const extra = site ? 0 : front(K, F, a, b, o, r, type, { b1, da, dw, L, R, closed }); if (!site) { const q = F.P(da + dw / 2, 0); K.P.doors.push({ x: q[0], z: q[1], nx: F.nx, nz: F.nz, type: Math.max(0, type), hour, w: dw }); }
  const cloth = site ? site.name === 'FRUTERIA' : !extra && r() < (o.awn ?? 0.42); if (cloth) aw.awning(F, a + 0.12, b - 0.12, b0 + 0.02, 1.45, 0.6, SIGNS.awning[site ? 1 : r.int(0, 7)]);
  if (!site && r() < 0.34) { const t = TALL[type]; if (t && o.floors > 1 && r() < 0.5) { const x = r() < 0.5 ? a + 0.35 : b - 0.35; sg.wing(F, x, -1.0, -0.25, 4.75, 6.75, SIGNS.tall[r.pick(t)], SIGNS.tall[r.pick(t)][4]); arms(K, F, x, -1.0, [4.95, 6.55]); } else { const s = SIGNS.badge[r.pick(BADGE[type])], x = r() < 0.5 ? a + 0.25 : b - 0.25, y = 3.32; sg.wing(F, x, -1.12, -0.3, y, y + 0.82, s, s[4], 0.06); arms(K, F, x, -1.12, [y + 0.84]); } }
  if (!site && (type === 0 || type === 6) && r() < 0.6) { const x = Math.min(R - 0.8, Math.max(L + 0.1, da + dw + 0.4)), m = SIGNS.menu[r.int(0, 2)]; board(sg, F, x, -1.15, m); }
  if (!site && r() < 0.18) for (const s of [-0.38, dw + 0.38]) { const q = F.P(da + s, -0.3); K.P.items.push({ type: 'plant', x: q[0], y: BASE + 0.02, z: q[1], yaw: r() * 6 }); }
  if (o.no) number(K, F, (da > L + 0.6 ? da - 0.02 : da + dw / 2 - 0.2), yT + 0.03, o.no, rec - 0.02, 0.13, 1);
  K.P.spill.push({ F, a: L, b: R, hour, type });
}
// What sticks out of a shop front: a frame, a flat roof with a neon edge, a board above the sign, an arcade on posts; and goods on the pavement.
// Two shops side by side never get the same one. Returns true if there is no room left for a cloth awning.
function front(K, F, a, b, o, r, type, { b1, da, dw, L, R }) {
  const U = b - a, t = Math.max(0, type), P = POP[t], low = (o.floors || 1) === 1, S = [0, 1, 2, 3, 4, 5].filter((s) => s !== lastStyle && !(s === 3 && o.district === 'midtown') && !(s === 4 && U < 6)), st = r.pick(S); lastStyle = st; let ci = Math.floor(r() * P.length); if (P[ci] === lastPop) ci = (ci + 1) % P.length; const c = (lastPop = P[ci]), y0 = BASE, dark = mix(c, [0, 0, 0], 0.35), pale = mix(c, [1, 1, 1], 0.55), glow = r.pick(NEON), neon = (x0, d0, ya, x1, d1, yb) => { const p = F.P(x0, d0), q = F.P(x1, d1); K.P.neon.push({ a: [p[0], ya, p[1]], b: [q[0], yb, q[1]], c: glow }); };
  if (st === 1) { // a coloured frame round the whole front
    for (const [x0, x1] of [[a + 0.02, a + 0.36], [b - 0.36, b - 0.02]]) { K.edge(F, x0, x1, -0.26, 0, y0, b1 + 0.12, c, 1); K.edge(F, x0 - 0.02, x1 + 0.02, -0.3, 0, y0, y0 + 0.36, dark, 0); } K.edge(F, a + 0.02, b - 0.02, -0.3, 0, b1 - 0.02, b1 + 0.24, c, 1); K.edge(F, a - 0.04, b + 0.04, -0.36, 0, b1 + 0.24, b1 + 0.34, pale, 0); if (r() < 0.5) neon(a + 0.4, -0.3, b1 + 0.36, b - 0.4, -0.3, b1 + 0.36);
  } else if (st === 2) { // flat roof over the pavement, rods, light along the edge
    K.edge(F, a + 0.1, b - 0.1, -1.55, 0, 3.0, 3.13, c, 1); K.edge(F, a + 0.06, b - 0.06, -1.6, -1.5, 2.94, 3.19, pale, 0); for (const x of [a + 0.9, b - 0.9]) for (let i = 0; i < 4; i++) K.edge(F, x - 0.02, x + 0.02, -1.3 + i * 0.32, -1.28 + i * 0.32 + 0.3, 3.2 + i * 0.23, 3.24 + i * 0.23, [0.2, 0.2, 0.22], 0); neon(a + 0.12, -1.62, 3.06, b - 0.12, -1.62, 3.06); return true;
  } else if (st === 3) { // a board that rises above the sign: steps, an arch or a wave of slats
    const y = b1 + 0.02, h = low ? r.range(1.5, 2.3) : r.range(0.55, 0.85), kind = r.int(0, 2), m = (a + b) / 2, w = U * r.range(0.62, 0.92), n = 9; if (kind === 0) for (let i = 0; i < 3; i++) K.edge(F, m - (w / 2) * (1 - i * 0.27), m + (w / 2) * (1 - i * 0.27), -0.2, 0.05, y + (h * i) / 3, y + (h * (i + 1)) / 3, i === 1 ? pale : c, 1);
    else for (let i = 0; i < n; i++) { const u = (i + 0.5) / n, q = kind === 1 ? Math.sqrt(1 - (2 * u - 1) ** 2) * 0.72 + 0.28 : 0.55 + 0.45 * Math.abs(Math.sin(u * 9.4)); K.edge(F, m - w / 2 + (w * i) / n, m - w / 2 + (w * (i + 1)) / n, -0.2, 0.05, y, y + h * q, kind === 2 && i % 2 ? pale : c, 1); }
    if (low || r() < 0.6) { if (kind === 1) { let px = null; for (let i = 0; i <= 10; i++) { const u = i / 10, x = m - w / 2 + w * u, yy = y + h * (Math.sqrt(Math.max(0, 1 - (2 * u - 1) ** 2)) * 0.72 + 0.3); if (px) neon(px[0], -0.24, px[1], x, -0.24, yy); px = [x, yy]; } } else { neon(m - w / 2, -0.24, y + 0.06, m + w / 2, -0.24, y + 0.06); neon(m - w / 2, -0.24, y + 0.06, m - w / 2, -0.24, y + h * 0.5); neon(m + w / 2, -0.24, y + 0.06, m + w / 2, -0.24, y + h * 0.5); } }
  } else if (st === 4) { // arcade
    const X = U > 9 ? [a + 0.25, (a + b) / 2, b - 0.25] : [a + 0.25, b - 0.25], stone = r() < 0.5 ? pale : [0.86, 0.83, 0.76]; for (const x of X) { if (x > da - 0.2 && x < da + dw + 0.2 && X.length === 3) continue; K.edge(F, x - 0.15, x + 0.15, -1.5, -1.2, y0, 3.02, stone, 1); K.edge(F, x - 0.2, x + 0.2, -1.55, -1.15, y0, y0 + 0.3, dark, 0); K.edge(F, x - 0.21, x + 0.21, -1.56, -1.14, 2.86, 3.02, dark, 0); const p = F.P(x - 0.15, -1.5), q = F.P(x + 0.15, -1.2); K.solid(Math.min(p[0], q[0]), Math.min(p[1], q[1]), Math.max(p[0], q[0]), Math.max(p[1], q[1]), 0, 3, 'pole'); }
    K.edge(F, a + 0.05, b - 0.05, -1.52, -1.18, 3.02, 3.36, c, 1); K.edge(F, a + 0.02, b - 0.02, -1.62, 0, 3.36, 3.46, stone, 1); return true;
  } else if (st === 5) { // fins beside the windows and a lamp over the sign
    const n = r.int(2, 4); for (let i = 0; i < n; i++) for (const s of [-1, 1]) { const x = s < 0 ? a + 0.1 + i * 0.16 : b - 0.1 - i * 0.16; K.edge(F, x - 0.035, x + 0.035, -0.3, 0, y0, b1 + 0.3 + i * 0.12, i % 2 ? pale : c, 0); } for (let x = a + U * 0.2; x < b - U * 0.1; x += U * 0.3) { K.edge(F, x - 0.03, x + 0.03, -0.62, 0, b1 + 0.12, b1 + 0.17, [0.12, 0.12, 0.13], 0); K.edge(F, x - 0.13, x + 0.13, -0.72, -0.46, b1 - 0.02, b1 + 0.13, [0.12, 0.12, 0.13], 0); }
  }
  // goods outside, beside the door
  const g0 = da - L > R - da - dw ? L + 0.1 : da + dw + 0.25, g1 = da - L > R - da - dw ? da - 0.25 : R - 0.1, w = g1 - g0; if (!K.rich || w < 1.3 || r() < 0.3) return st === 4;
  if (t === 5) { const n = Math.min(4, Math.floor(w / 0.85)); for (let i = 0; i < n; i++) { const x = g0 + 0.05 + i * 0.86; K.edge(F, x, x + 0.8, -0.95, -0.2, y0, y0 + 0.5, [0.5, 0.36, 0.2], 1); K.edge(F, x, x + 0.8, -1.0, -0.2, y0 + 0.5, y0 + 0.62, [0.62, 0.46, 0.28], 0); const f = r.pick([[0.95, 0.5, 0.05], [0.8, 0.1, 0.08], [0.3, 0.6, 0.12], [0.95, 0.82, 0.15], [0.45, 0.1, 0.35]]); for (let j = 0; j < 8; j++) K.edge(F, x + 0.05 + (j % 4) * 0.18, x + 0.2 + (j % 4) * 0.18, -0.9 + (j > 3 ? 0.32 : 0), -0.75 + (j > 3 ? 0.32 : 0), y0 + 0.62, y0 + 0.7 + r() * 0.08, mix(f, [1, 1, 1], r() * 0.15), 0); } }
  else if (t === 1) { const x = g0 + 0.2, l = Math.min(1.7, w - 0.3); K.edge(F, x, x + 0.05, -0.75, -0.7, y0, y0 + 1.45, [0.6, 0.6, 0.62], 0); K.edge(F, x + l, x + l + 0.05, -0.75, -0.7, y0, y0 + 1.45, [0.6, 0.6, 0.62], 0); K.edge(F, x, x + l + 0.05, -0.75, -0.7, y0 + 1.42, y0 + 1.47, [0.6, 0.6, 0.62], 0); for (let i = 0; i < l / 0.13 - 1; i++) K.edge(F, x + 0.1 + i * 0.13, x + 0.18 + i * 0.13, -0.93, -0.53, y0 + 0.62 + r() * 0.15, y0 + 1.4, r.pick([[0.8, 0.2, 0.3], [0.9, 0.85, 0.75], [0.15, 0.3, 0.55], [0.95, 0.7, 0.2], [0.2, 0.45, 0.4], [0.1, 0.1, 0.12]]), 0); }
  else if (t === 2) { const x = a + 0.2; for (let i = 0; i < 9; i++) K.edge(F, x - 0.08, x + 0.08, -0.42, -0.26, 1.5 + i * 0.12, 1.62 + i * 0.12, [[0.85, 0.1, 0.12], [0.95, 0.95, 0.95], [0.12, 0.25, 0.65]][i % 3], 0); for (const y of [1.42, 2.58]) K.edge(F, x - 0.1, x + 0.1, -0.44, 0, y, y + 0.08, [0.75, 0.76, 0.78], 0); }
  else if (t === 0 || t === 6) { if (w > 2) K.P.items.push({ type: 'cafe', x: F.P(g0 + w / 2, -1.05)[0], y: y0 + 0.01, z: F.P(g0 + w / 2, -1.05)[1], yaw: r() * 6 }); K.edge(F, g0, Math.min(g1, g0 + 1.5), -0.5, -0.16, y0, y0 + 0.42, dark, 1); for (let i = 0; i < 6; i++) K.edge(F, g0 + 0.05 + i * 0.24, g0 + 0.23 + i * 0.24, -0.46, -0.2, y0 + 0.42, y0 + 0.55 + r() * 0.2, [0.12 + r() * 0.1, 0.35 + r() * 0.2, 0.12], 0); }
  else if (t === 3) { const x = b - 0.5, q = glow; void q; const p = (u, y) => { const s = F.P(x, -0.62 + u); return [s[0], y, s[1]]; }; for (const [u0, v0, u1, v1] of [[-0.32, 2.5, 0.32, 2.5], [0, 2.18, 0, 2.82]]) K.P.neon.push({ a: p(u0, v0), b: p(u1, v1), c: [0.15, 1, 0.4] }); K.edge(F, x - 0.03, x + 0.03, -0.3, 0, 2.46, 2.54, [0.2, 0.2, 0.22], 0); }
  else if (t === 7) { K.edge(F, g0 + 0.2, g0 + 0.95, -0.5, 0, y0, y0 + 1.55, [0.12, 0.2, 0.42], 1); K.edge(F, g0 + 0.28, g0 + 0.87, -0.53, -0.4, y0 + 1.0, y0 + 1.4, [0.55, 0.75, 0.85], 0); K.edge(F, g0 + 0.3, g0 + 0.85, -0.58, -0.4, y0 + 0.82, y0 + 0.92, [0.75, 0.76, 0.78], 0); }
  return st === 4;
}
const arms = (K, F, a, d, ys) => { for (const y of ys) { const p = F.P(a, d / 2 + 0.02); K.box(p[0], y, p[1], F.tx ? 0.04 : Math.abs(d), 0.04, F.tx ? Math.abs(d) : 0.04, [0.12, 0.12, 0.13], 0); } };
// folding board on the pavement
function board(sg, F, a, d, r) { for (const s of [1, -1]) { const lo = d - s * 0.26, hi = d - s * 0.03, W = (x, dd, y) => { const p = F.P(x, dd); return [p[0], y, p[1]]; }, x0 = s > 0 ? a : a + 0.62, x1 = s > 0 ? a + 0.62 : a; sg.q(W(x0, lo, BASE + 0.03), W(x1, lo, BASE + 0.03), W(x1, hi, BASE + 0.92), W(x0, hi, BASE + 0.92), r, 0); } }

// entrance of a house or an office: stone or tiles, double door, canopy, number, plants
export function entrance(K, F, a, b, o, r, site = null) {
  const { skin: S } = K, y0 = BASE, h = o.h || 4.24, seed = r(), office = o.office, body = office ? { col: r.pick([[0.36, 0.36, 0.37], [0.82, 0.8, 0.75], [0.55, 0.5, 0.45]]), pat: FASCIA.stone } : { col: r() < 0.5 ? o.col : r.pick(TILE), wall: o.wall, pat: r() < 0.5 ? FASCIA.paint : FASCIA.mosaic, col2: [0.8, 0.78, 0.72] }; Object.assign(body, { seed, age: 2 });
  const dw = site ? site.w : 2.1, da = site ? site.a - dw / 2 : (a + b) / 2 - dw / 2, yT = site ? BASE + 2.38 : 2.75, rec = site ? 0 : 0.35, frame = office ? [0.2, 0.2, 0.21] : r.pick(FRAMES), gl = { unitW: Math.max(5, b - a), frame, room: office ? 3 : 0, card: 7, seed, hour: 0, sky: o.sky || 8 };
  S.panel(F, a, da, 0, y0, h, body); S.panel(F, da + dw, b, 0, y0, h, body); S.panel(F, da, da + dw, 0, yT, h, body);
  if (!site) K.recess(F, da, da + dw, rec, yT); if (!site) { S.cross(F, da, 0, rec, y0, yT, body); S.cross(F, da + dw, rec, 0, y0, yT, body); S.flat(F, da, da + dw, 0, rec, yT, body, true); S.glass(F, da, da + dw, rec, 0.6, yT, { ...gl, xo: 1.5, kind: 2 }); S.flat(F, da, da + dw, 0, rec, y0 + 0.012, { col: [0.5, 0.48, 0.45], col2: [0.3, 0.3, 0.3], pat: FASCIA.mosaic, seed }); }
  for (const s of [-1, 1]) { const x = s < 0 ? da - 1.35 : da + dw + 0.35; if (x > a + 0.3 && x + 1 < b - 0.3) { S.glass(F, x, x + 1, 0.02, 1.0, 2.6, { ...gl, xo: x - a, kind: 3 }); S.slab(F, x - 0.08, x + 1.08, -0.06, 0.02, 0.9, 1.0, { col: o.trim, seed }); } }
  const cy = site ? 2.72 : 3.0, cc = { col: office ? [0.22, 0.22, 0.23] : o.trim, pat: FASCIA.metal, seed, age: 2 }; if (!site) S.slab(F, da - 0.5, da + dw + 0.5, -1.5, 0, cy, cy + 0.16, cc);
  if (o.no) number(K, F, (a + b) / 2 - String(o.no).length * 0.11, cy + 0.3, o.no, -0.03, 0.3, office ? 0 : 1);
  if (!site && r() < 0.6) for (const s of [-0.5, dw + 0.5]) { const q = F.P(da + s, -0.42); K.P.items.push({ type: 'plant', x: q[0], y: BASE + 0.02, z: q[1], yaw: r() * 6 }); }
}
// way in for cars and deliveries
export function garage(K, F, a, b, o, r) {
  const { skin: S, sg } = K, seed = r(), body = { col: mix(o.col, [0.5, 0.5, 0.5], 0.2), wall: o.wall, pat: FASCIA.paint, seed, age: 5 }, dw = Math.min(b - a - 0.7, 4.4), da = (a + b) / 2 - dw / 2;
  K.recess(F, da, da + dw, 0.3, 3.1); S.panel(F, a, da, 0, BASE, 4.24, body); S.panel(F, da + dw, b, 0, BASE, 4.24, body); S.panel(F, da, da + dw, 0, 3.1, 4.24, body); S.cross(F, da, 0, 0.3, BASE, 3.1, body); S.cross(F, da + dw, 0.3, 0, BASE, 3.1, body); S.flat(F, da, da + dw, 0, 0.3, 3.1, body, true); S.panel(F, da, da + dw, 0.3, BASE, 3.1, { col: r.pick(BLINDS), st: ST.SHUTTER, seed, age: 6 }); sg.flat(F, (a + b) / 2 - 0.6, (a + b) / 2 + 0.6, -0.02, 3.25, 3.65, SIGNS.plate[2], 0); K.P.shutters.push({ F, a: da, b: da + dw, d: 0.3, seed });
}

// a whole ground floor. o.kinds: chance of [shop, entrance, garage] for units that are not at a corner
export function shopRow(K, F, a0, a1, o, r) {
  const W = a1 - a0, site = o.site; let cuts = [];
  if (site) { site.a = F.tx ? (site.x - F.P(0, 0)[0]) * F.tx : (site.z - F.P(0, 0)[1]) * F.tz; let l = Math.max(a0, site.a - site.half), q = Math.min(a1, site.a + site.half); if (l - a0 < 4.6) l = a0; if (a1 - q < 4.6) q = a1; if (l > a0) cuts.push(...split(a0, l, r)); cuts.push([l, q, 1]); if (q < a1) cuts.push(...split(q, a1, r)); } else cuts = split(a0, a1, r);
  let en = false; cuts.forEach(([a, b, s], i) => {
    const no = o.no ? o.no + i * 2 : 0; if (s) { if (site.type < 0) return entrance(K, F, a, b, { ...o, no: 0 }, r, site); return shop(K, F, a, b, { ...o, no }, r, site.type, site); }
    const k = o.kinds || [1, 0, 0], v = r(), mid = i > 0 && i < cuts.length - 1; if (!en && o.floors > 1 && k[1] && (v < k[1] || (i === cuts.length - 1 && cuts.length > 1))) { en = true; return entrance(K, F, a, b, { ...o, no }, r); }
    if ((mid || cuts.length < 3) && v > 1 - k[2]) return garage(K, F, a, b, o, r); shop(K, F, a, b, { ...o, no }, r);
  });
  return W;
}
function split(a, b, r) { const W = b - a, n = Math.max(1, Math.round(W / (8.4 + r() * 2.4))), c = [a]; for (let i = 1; i < n; i++) c.push(a + (W * i) / n + (r() - 0.5) * 1.5); c.push(b); return c.slice(1).map((x, i) => [c[i], x]); }
