import { rng, clamp } from '../core/utils.js';
import { Kit, lin } from './buildingkit.js';
import { ST, WALL, GLASS, ROOMS, FASCIA, winPack } from './facade.js';
import { BASE, BACK, NEXT, sideFrame } from './wallkit.js';
import { shopRow, shop, entrance, number, siteFor, mix } from './shopfronts.js';
import { SIGNS } from './sign-atlas.js';
import { PAINT_UV } from './ground.js';
import { HWX } from '../core/hooks.js';

// Buildings on every lot. The walls are plain rectangles for the facade shader (facade.js); ground floors come from shopfronts.js,
// everything that sticks out or stands on the roof from buildingkit.js. Colours here are written as on a screen (sRGB, 0..1).
const NEON = [[1, 0.3, 0.42], [0.35, 0.62, 1], [1, 0.42, 0.22], [0.45, 0.95, 0.9], [1, 0.6, 0.25], [1, 0.45, 0.8]];
const WHITE = [0.95, 0.94, 0.91], HAVANA = [[0.93, 0.66, 0.42], [0.45, 0.72, 0.75], [0.88, 0.53, 0.47], [0.94, 0.8, 0.46], [0.6, 0.75, 0.55], [0.75, 0.62, 0.82], [0.93, 0.92, 0.86], [0.85, 0.45, 0.36], [0.55, 0.66, 0.8], [0.9, 0.85, 0.72], [0.86, 0.74, 0.62]];
// window shapes: free width at each side, sill, top (shares of bay and floor), panes across and up (4 up = glass louvres)
const WIN = { slider: [0.21, 0.3, 0.84, 2, 1], sash: [0.29, 0.28, 0.86, 1, 2], triple: [0.17, 0.33, 0.81, 3, 1], louvre: [0.22, 0.31, 0.82, 2, 4], french: [0.25, 0.03, 0.83, 2, 3], casement: [0.19, 0.33, 0.81, 3, 3], wide: [0.1, 0.33, 0.8, 4, 1], small: [0.37, 0.5, 0.74, 1, 1], pair: [0.24, 0.27, 0.86, 2, 2] };
const win = (n) => winPack(...WIN[n]);

export async function buildBuildings(city, cb, colliders, props, tick) {
  const K = new Kit(cb, colliders, props), make = { deco, tower, midrise: street, shop: street, house, park, plaza, parking, gas };
  for (const L of city.lots) { if (tick) await tick(); const r = rng(L.seed); K.start(); (make[L.type] || (() => {}))(L, r, cb, colliders, props, K); }
}

// frame helpers: lots are axis aligned; 'front' says which side faces the street. P(along, depth) -> x, z
function frontFrame(L) { return { ...sideFrame(L.x0, L.z0, L.x1, L.z1, L.front), d: L.front === 'e' || L.front === 'w' ? L.x1 - L.x0 : L.z1 - L.z0 }; }
function frameRect(F, a0, a1, d0, d1) { const p = F.P(a0, d0), q = F.P(a1, d1); return { x0: Math.min(p[0], q[0]), z0: Math.min(p[1], q[1]), x1: Math.max(p[0], q[0]), z1: Math.max(p[1], q[1]) }; }
const side = (r, s) => sideFrame(r.x0, r.z0, r.x1, r.z1, s);
// sides of the lot that face a street, besides the front: corner buildings
function streetSides(L) { const b = L.block, e = 0.6; return { w: L.x0 <= b.ix0 + e, e: L.x1 >= b.ix1 - e, n: L.z0 <= b.iz0 + e, s: L.z1 >= b.iz1 - e, [L.front]: true }; }
const SKY = { havana: 7.5, midtown: 22, collins: 30, deco: 12, downtown: 90, residential: 6 };
const houseNo = (L, F) => 100 + Math.abs(Math.round((F.tx ? L.x0 : L.z0) / 4)) * 4 + (L.front === 's' || L.front === 'e' ? 1 : 0);

// flat roof below a parapet: roof sheet, inner faces, coping. outline = points clockwise from above, starting anywhere
function roofCap(cb, out, y, parapet = 1, key = 'roof') {
  const n = out.length, cx = out.reduce((s, p) => s + p[0], 0) / n, cz = out.reduce((s, p) => s + p[1], 0) / n, t = 0.3, inn = out.map((p, i) => { // moved inwards by the thickness of the parapet
    const a = out[(i + n - 1) % n], b = out[(i + 1) % n], u = [p[0] - a[0], p[1] - a[1]], v = [b[0] - p[0], b[1] - p[1]], lu = Math.hypot(...u) || 1, lv = Math.hypot(...v) || 1, m = [u[1] / lu + v[1] / lv, -u[0] / lu - v[0] / lv], k = (2 * t) / Math.max(0.5, m[0] * m[0] + m[1] * m[1]); return [p[0] + m[0] * k, p[1] + m[1] * k]; });
  const g = cb.get(cx, cz, key), w = cb.get(cx, cz, 'white'), y0 = y - parapet, c = g.vert(cx, y0, cz, 0, 1, 0, cx, -cz), k = inn.map((p) => g.vert(p[0], y0, p[1], 0, 1, 0, p[0], -p[1]));
  for (let i = 0; i < n; i++) { const j = (i + 1) % n; g.tri(c, k[i], k[j]); w.wall(inn[j][0], inn[j][1], inn[i][0], inn[i][1], y0, y); w.quad([out[i][0], y, out[i][1]], [out[j][0], y, out[j][1]], [inn[j][0], y, inn[j][1]], [inn[i][0], y, inn[i][1]], [0, 0, 1, 0, 1, 1, 0, 1]); }
}
const rectPts = (r) => [[r.x0, r.z1], [r.x1, r.z1], [r.x1, r.z0], [r.x0, r.z0]];
// a box with rounded corners (radius per corner, in the order s-e, e-n, n-w, w-s); calls wall(F, a0, a1) for straight parts, corner(...) for round ones
function rounded(r, R, wall, corner) {
  const pts = [], C = { s: [r.x1, r.z1, -1, -1], e: [r.x1, r.z0, -1, 1], n: [r.x0, r.z0, 1, 1], w: [r.x0, r.z1, 1, -1] }, A0 = { s: Math.PI / 2, e: 0, n: -Math.PI / 2, w: Math.PI }, order = ['s', 'e', 'n', 'w'];
  order.forEach((s, i) => { const F = side(r, s), Ra = R[(i + 3) % 4], Rb = R[i]; wall(F, Ra, F.w - Rb); if (!Rb) { const q = F.P(F.w, 0); pts.push(q); return; } const c = C[s], cx = c[0] + c[2] * Rb, cz = c[1] + c[3] * Rb; corner(cx, cz, Rb, A0[s], F); for (let k = 0; k <= 6; k++) { const t = A0[s] - (k / 6) * (Math.PI / 2); pts.push([cx + Math.cos(t) * Rb, cz + Math.sin(t) * Rb]); } });
  return pts;
}

// split air conditioners on the side walls
function sideAC(L, F, r, props, d0, d1, top, inset, sides) { for (const s of [0, 1]) { if (!sides[s]) continue; for (let i = r.int(0, 2); i > 0; i--) { const d = d0 + 2 + r() * Math.max(1, d1 - d0 - 4), y = 4.15 + r.int(0, Math.max(0, Math.floor((top - 6) / 3.3))) * 3.3 + 1.6, a = s ? F.w - inset + 0.2 : inset - 0.2, p = F.P(a, d); if (y > top - 0.6) continue; props.items.push({ type: 'ac', x: p[0], y, z: p[1], yaw: F.yaw + (s ? -Math.PI / 2 : Math.PI / 2) }); } } }

// ---------------- shops and flats: Barrio Sol, midtown, the back of the beach ----------------
function street(L, r, cb, colliders, props, K) {
  const F0 = frontFrame(L), small = L.type === 'shop', s = L.floors, H = small ? 3.4 : 3.3, gT = 4.45, top = gT + (s - 1) * H, hgt = top + 1, rc = frameRect(F0, 0.2, F0.w - 0.2, 0.3, F0.d - 0.6), F = side(rc, L.front), S = K.skin, office = L.style === 'office', brick = L.style === 'brick', st = streetSides(L), sky = SKY[L.district] || 9, site = siteFor(L), D = L.district, seed0 = (L.seed % 1000) / 1000;
  K.solid(rc.x0, rc.z0, rc.x1, rc.z1, 0, hgt);
  // several fronts side by side: every one with its own paint, parapet, windows
  const n = small && F.w > 19 ? Math.round(F.w / 12.5) : 1, cut = [0]; for (let i = 1; i < n; i++) cut.push((F.w * i) / n + (r() - 0.5) * 2.4); cut.push(F.w);
  const look = (i) => {
    const havana = D === 'havana', base = havana ? (i ? r.pick(HAVANA) : mix(L.color, [0.9, 0.88, 0.82], 0.22)) : mix(L.color, WHITE, D === 'collins' ? 0.45 : 0.25), w = brick ? WALL.brick : office ? (r() < 0.5 ? WALL.concrete : WALL.stone) : r.pick(havana ? [0, 0, 0, 1, 1, 2, 6] : [0, 0, 0, 1, 5, 6]);
    const col = brick ? r.pick([[0.8, 0.72, 0.68], [0.95, 0.9, 0.84], [0.7, 0.5, 0.42]]) : office ? r.pick([[0.8, 0.79, 0.76], [0.62, 0.62, 0.62], [0.72, 0.66, 0.58], [0.86, 0.85, 0.82]]) : base, trim = brick ? [0.86, 0.82, 0.74] : r() < 0.62 ? mix(WHITE, col, 0.15) : mix(col, [0.2, 0.18, 0.18], 0.45);
    return { col, trim, wall: w, seed: (seed0 + i * 0.317) % 1, age: havana ? r.int(3, 7) : r.int(1, 4), sky, bH: hgt, H, gT, top, rooms: office ? ROOMS.office : D === 'collins' ? ROOMS.hotel : ROOMS.home, glass: office ? r.pick([GLASS.blue, GLASS.green, GLASS.dark, GLASS.bronze]) : r.pick([0, 0, 0, 1]), st: office ? ST.RIBBON : ST.WIN,
      bay: office ? r.range(4.2, 6) : r.range(2.9, 3.8), shape: office ? null : r.pick(havana ? ['slider', 'sash', 'louvre', 'louvre', 'pair', 'french', 'triple'] : ['slider', 'triple', 'wide', 'pair', 'french', 'slider']), par: small ? r.pick([0, 0, 0.35, 0.7, 1.1]) : 0, cor: r.int(0, havana ? 4 : 2) };
  };
  const looks = cut.slice(1).map((_, i) => look(i)); if (looks.length > 1) looks.forEach((l) => { l.sky = sky; });
  const wo = (l, x = {}) => ({ ...l, win: l.shape ? win(l.shape) : winPack(0, 0.3, 0.88, r.int(2, 4), 1), ...x });
  looks.forEach((l, i) => {
    const a = cut[i], b = cut[i + 1], o = wo(l), tb = hgt + l.par; S.wall(F, a, b, 4.24, tb, s > 1 ? { ...o, bH: tb } : { ...o, st: ST.BLANK, bH: tb }); cornice(K, F, a, b, hgt, l, r); K.edge(F, a, b, -0.14, 0, 4.2, 4.34, l.trim, 1);
    if (l.par) { const p = F.P(a, 0.3), q = F.P(b, 0.3), u = cb.get(p[0], p[1], 'white'); u.wall(q[0], q[1], p[0], p[1], hgt - 0.1, tb); S.cross(F, a, 0.3, 0, hgt, tb, l); S.cross(F, b, 0, 0.3, hgt, tb, l); }
    if (s > 1 && l.shape) trims(K, F, a, b, l, o, s, r, D);
  });
  // the other three sides
  for (const q of ['s', 'e', 'n', 'w']) {
    if (q === L.front) continue; const G = side(rc, q), l = q === NEXT[L.front] ? looks[looks.length - 1] : looks[0], back = q === BACK[L.front], open = st[q]; let g0 = 0, g1 = G.w;
    if (open && !back) { // round the corner: one more shop front, windows above
      const atStart = q === NEXT[L.front], u = clamp(G.w * 0.3, 7, 12); S.wall(G, 0, G.w, 4.24, hgt, s > 1 ? { ...wo(l), bay: l.bay } : { ...l, st: ST.BLANK }); if (atStart) { shop(K, G, 0, u, { ...l, floors: s, district: D }, r); g0 = u; } else { shop(K, G, G.w - u, G.w, { ...l, floors: s, district: D }, r); g1 = G.w - u; }
      S.wall(G, g0, g1, BASE, 4.24, { ...l, st: ST.BLANK, wall: l.wall }); if (s > 1 && l.shape) trims(K, G, 0, G.w, l, wo(l), Math.min(s, 3), r, D); K.edge(G, 0, G.w, -0.14, 0, 4.2, 4.34, l.trim, 1); decorate(K, G, g0 + 1, g1 - 1, props, r, 1.2);
    } else { // walls to the neighbours and the yard: plain, sometimes with small windows
      const w = !office && r() < 0.6 ? WALL.blocks : l.wall === WALL.brick ? WALL.brick : r.pick([1, 2, 6, 0]), few = s > 1 && r() < (back ? 0.8 : 0.45); S.wall(G, 0, G.w, BASE, hgt, { ...l, wall: w, age: Math.min(7, l.age + 2), st: few ? ST.WIN : ST.BLANK, win: win(back ? 'slider' : 'small'), bay: back ? 4.2 : 5.5, rooms: ROOMS.home, glass: 0, trim: l.trim }); K.services(G, hgt, r); decorate(K, G, 1, G.w - 1, props, r, back ? 1 : 0.8);
    }
    for (let k = 0; k < 1; k++) K.edge(G, G.tx ? -0.08 : 0, G.tx ? G.w + 0.08 : G.w, -0.08, 0.3, hgt - 0.02, hgt + 0.09, l.trim, 1);
  }
  shopRow(K, F, 0, F.w, { ...looks[0], floors: s, district: D, site, h: 4.24, office, no: houseNo(L, F), kinds: small ? [0.94, s > 1 ? 0.3 : 0, 0.05] : [0.6, 0.55, 0.16], awn: D === 'havana' ? 0.5 : 0.34 }, r);
  roofCap(cb, rectPts(rc), hgt, 1); const y = hgt - 1; let pent = null;
  // a set-back top floor on some
  if (s >= 5 && r() < 0.45) { const m = { s: 2.4, n: 2.4, e: 2.4, w: 2.4, [L.front]: 3.6 }, q = { x0: rc.x0 + m.w, x1: rc.x1 - m.e, z0: rc.z0 + m.n, z1: rc.z1 - m.s }; if (q.x1 - q.x0 > 6 && q.z1 - q.z0 > 6) { const t = y + H + 1, l = looks[0]; for (const f of 'snew') S.wall(side(q, f), 0, side(q, f).w, y, t, { ...wo(l), gT: y, top: y + H, bH: t }); roofCap(cb, rectPts(q), t, 0.9); K.solid(q.x0, q.z0, q.x1, q.z1, y, t); K.ring(q, 0.25, 0.03, t - 0.36, t - 0.06, l.trim, 1); pent = q; } }
  K.roofStuff(pent ? { ...rc, z1: pent.z0 } : rc, y, r, pent ? 0.4 : 1); K.deck(rc, y, r, pent); const free = pent ? { ...rc, z1: pent.z0 } : rc; K.clutter(free, y, r.int(1, 4), r); if (pent) K.deck(pent, y + H + 0.1, r);
  if (!pent && r() < 0.24 && rc.x1 - rc.x0 > 12 && rc.z1 - rc.z0 > 12) { const cx = (rc.x0 + rc.x1) / 2, cz = (rc.z0 + rc.z1) / 2; if (!K.garden({ x0: cx - 4, x1: cx + 4, z0: cz - 3, z1: cz + 3 }, y, false, r) && r() < 0.5) { const q = { x0: rc.x0 + 1.5, x1: rc.x0 + 5.5, z0: rc.z0 + 1.5, z1: rc.z1 - 1.5 }; if (!K.hits(q, y)) { K.clear(q, y); K.solar(q, y, 6); } } }
  if (!pent && r() < 0.35) K.mast(rc.x0 + 1.2 + r() * (rc.x1 - rc.x0 - 2.4), y, rc.z0 + 1.2 + r() * (rc.z1 - rc.z0 - 2.4), r.range(3, 6));
  sideAC(L, F0, r, props, 1, F0.d - 1, hgt, 0.2, [!st[BACK[NEXT[L.front]]], !st[NEXT[L.front]]]);
}
// upper edge of a front
function cornice(K, F, a, b, y, l, r) {
  const t = l.trim, c = l.cor, p = y + l.par, e = 0.02;
  if (c === 0) K.edge(F, a - e, b + e, -0.1, 0.3, p - 0.03, p + 0.1, t);
  else if (c === 1) { K.edge(F, a - e, b + e, -0.34, 0.3, p - 0.14, p + 0.06, t); K.edge(F, a, b, -0.2, 0, p - 0.36, p - 0.14, t); K.edge(F, a, b, -0.1, 0, p - 0.72, p - 0.62, t, 0); }
  else if (c === 2) { K.edge(F, a - e, b + e, -0.08, 0.3, p - 0.02, p + 0.08, t); for (let i = 0; i < 3; i++) K.edge(F, a, b, -0.05, 0, p - 0.4 - i * 0.17, p - 0.32 - i * 0.17, i === 1 ? mix(l.col, [1, 1, 1], 0.5) : t, 0); }
  else if (c === 3) { // stepped middle part, like an old cinema or a mission
    const w = Math.min((b - a) * 0.5, 6), m = (a + b) / 2, h = 0.5; K.edge(F, a - e, b + e, -0.1, 0.3, p - 0.03, p + 0.1, t); for (let i = 0; i < 2; i++) { const q = (w * (1 - i * 0.36)) / 2; K.skin.wall(F, m - q, m + q, p + i * h, p + (i + 1) * h, { ...l, st: ST.BLANK, bH: p + h * 2 }); K.edge(F, m - q, m + q, 0.02, 0.3, p + i * h, p + (i + 1) * h - 0.02, l.col); K.edge(F, m - q - 0.06, m + q + 0.06, -0.08, 0.32, p + (i + 1) * h - 0.02, p + (i + 1) * h + 0.09, t); } }
  else { // little roof of clay tiles
    const o = 0.75, y1 = p + 0.02, y0 = p - 0.5, g = K.cb.get(...F.P((a + b) / 2, 0), 'clay'), A = F.P(a, -o), B = F.P(b, -o), C = F.P(b, 0.05), D = F.P(a, 0.05); g.quad([A[0], y0, A[1]], [B[0], y0, B[1]], [C[0], y1, C[1]], [D[0], y1, D[1]], [a, 0, b, 0, b, 0.95, a, 0.95]); K.edge(F, a, b, -o + 0.03, 0, y0 - 0.12, y0 - 0.02, [0.5, 0.36, 0.26]); K.edge(F, a - e, b + e, -0.02, 0.3, p - 0.03, p + 0.09, t); }
}
// sills, hoods, pilasters, shutters, balconies: real depth on the lower floors, where one can see it
function trims(K, F, a, b, l, o, s, r, D) {
  const [wx, y0, y1] = WIN[l.shape], len = b - a, n = Math.max(1, Math.round(len / l.bay)), P = len / n, fl = Math.min(s - 1, 3), H = l.H, french = l.shape === 'french', hood = r() < 0.22, shut = D === 'havana' && !french && r() < 0.24 ? r.pick([[0.2, 0.4, 0.36], [0.24, 0.3, 0.45], [0.45, 0.22, 0.18], [0.9, 0.88, 0.82]]) : null, rail = r.int(0, 2), every = r() < 0.4 ? 2 : 1;
  if (r() < 0.24) for (let k = 0; k <= n; k++) { const x = clamp(a + k * P, a + 0.2, b - 0.2); K.edge(F, x - 0.2, x + 0.2, -0.13, 0, 4.34, l.top + 0.25, l.trim, 1); }
  if (r() < 0.3) for (let f = 1; f < s - 1; f++) K.edge(F, a, b, -0.09, 0, l.gT + f * H - 0.08, l.gT + f * H + 0.08, l.trim, 1);
  for (let f = 0; f < fl; f++) for (let k = 0; k < n; k++) {
    const x0 = a + (k + wx) * P, x1 = a + (k + 1 - wx) * P, y = l.gT + f * H;
    if (french) { if ((k + f) % every === 0) K.balcony(F, x0 - 0.35, x1 + 0.35, y + y0 * H - 0.02, 0.85, mix(l.trim, [1, 1, 1], 0.3), rail); continue; }
    K.edge(F, x0 - 0.09, x1 + 0.09, -0.12, 0, y + y0 * H - 0.1, y + y0 * H, l.trim, 0); if (hood) K.edge(F, x0 - 0.15, x1 + 0.15, -0.32, 0, y + y1 * H + 0.08, y + y1 * H + 0.17, l.trim, 1);
    if (shut) for (const q of [x0 - 0.42, x1 + 0.04]) K.edge(F, q, q + 0.38, -0.06, 0, y + y0 * H, y + y1 * H, shut, 0);
    if (D === 'havana' && !shut && r() < 0.12) { const x = (x0 + x1) / 2; K.edge(F, x - 0.32, x + 0.32, -0.38, 0, y + y0 * H, y + y0 * H + 0.42, [0.84, 0.84, 0.82], 0); K.P.decals.push({ F, a: x - 0.35, b: x + 0.35, y0: y + y0 * H - 1.7, y1: y + y0 * H, k: 'streak' }); }
  }
}
// doors, plates, posters and paint on plain walls
function decorate(K, F, a0, a1, props, r, k) {
  if (a1 - a0 < 4) return; const S = K.skin;
  if (r() < 0.75 * k) { const x = a0 + r() * (a1 - a0 - 1.4), c = r.pick([[0.45, 0.47, 0.48], [0.3, 0.38, 0.36], [0.5, 0.34, 0.28], [0.7, 0.7, 0.68]]); S.panel(F, x, x + 1, -0.02, BASE, 2.3, { col: c, pat: FASCIA.metal, age: 5, seed: r() }); for (const [p, q, h0, h1] of [[x - 0.08, x, BASE, 2.38], [x + 1, x + 1.08, BASE, 2.38], [x, x + 1, 2.3, 2.38]]) K.edge(F, p, q, -0.05, 0, h0, h1, [0.35, 0.36, 0.37], 0); if (r() < 0.5) K.sg.flat(F, x + 0.2, x + 0.8, -0.035, 1.55, 1.75, r.pick(SIGNS.plate), 0); }
  if (r() < 0.45 * k) for (let i = 0, x = a0 + r() * Math.max(1, a1 - a0 - 4), m = r.int(2, 4); i < m; i++) K.sg.flat(F, x + i * 0.82, x + i * 0.82 + 0.76, -0.015, 1.15, 2.2, r.pick(SIGNS.poster), 0);
  props.graffiti.push({ F, a: a0, b: a1, k });
}

// ---------------- art-deco hotels on Solana Drive ----------------
function deco(L, r, cb, colliders, props, K) {
  const F0 = frontFrame(L), porch = 4.2, s = L.floors, H = 3.3, gT = 4.35, u = gT + (s - 1) * H + 1.2, rc = frameRect(F0, 0.4, F0.w - 0.4, porch, F0.d - 0.8), F = side(rc, L.front), S = K.skin, seed = (L.seed % 1000) / 1000, pale = r() < 0.45, tone = L.color, acc = L.accent, col = pale ? mix(WHITE, tone, 0.08) : mix(tone, WHITE, 0.38), trim = pale ? mix(tone, WHITE, 0.25) : WHITE, line = pale ? mix(tone, [0.2, 0.3, 0.4], 0.1) : mix(acc, [0.3, 0.3, 0.35], 0.15), st = streetSides(L);
  const R0 = F.w > 18 ? 2.5 : 0; // round street corners: the solid body is round there too
  if (R0) { const dp = F.tx ? rc.z1 - rc.z0 : rc.x1 - rc.x0; for (const q of [frameRect(F, R0, F.w - R0, 0, R0), frameRect(F, 0, F.w, R0, dp)]) K.solid(q.x0, q.z0, q.x1, q.z1, 0, u); for (const a of [R0, F.w - R0]) { const p = F.P(a, R0); colliders.push({ x: p[0], y: u / 2, z: p[1], hx: R0, hy: u / 2, hz: R0, kind: 'building', cyl: true }); } } else K.solid(rc.x0, rc.z0, rc.x1, rc.z1, 0, u); const shape = r.pick(['casement', 'casement', 'wide', 'triple']), glass = r.pick([0, 0, 1]), R = F.w > 18 ? 2.5 : 0, base = { col, trim: pale ? WHITE : mix(tone, WHITE, 0.75), wall: r() < 0.75 ? WALL.stucco : WALL.plaster, seed, age: r.int(1, 4), sky: 6, bH: u, H, gT, top: gT + (s - 1) * H, rooms: ROOMS.hotel, glass, bay: 3.5, win: win(shape), st: ST.WIN };
  const order = ['s', 'e', 'n', 'w'], fi = order.indexOf(L.front), rad = [0, 0, 0, 0]; rad[fi] = R; rad[(fi + 3) % 4] = R; // both street corners are round
  const path = []; const pts = rounded(rc, rad, (G, a0, a1) => { const back = G.side === BACK[L.front]; S.wall(G, a0, a1, G.side === L.front ? gT - 0.2 : BASE, u, back ? { ...base, wall: WALL.blocks, age: 5, bay: 4.4, win: win('slider') } : { ...base, st: st[G.side] || r() < 0.7 ? ST.WIN : ST.BLANK }); }, (cx, cz, q, a, G) => { S.corner(cx, cz, q, a, gT - 0.2, u, { ...base, win: winPack(0.04, 0.33, 0.81, 4, 3) }); S.corner(cx, cz, q, a, BASE, gT - 0.2, { ...base, st: ST.BLANK }); });
  roofCap(cb, pts, u, 1.1);
  // path along the street side, from corner to corner, for eyebrows and stripes
  const arc = (c, a0, a1) => { for (let k = 0; k <= 5; k++) { const t = a0 + ((a1 - a0) * k) / 5; path.push([c[0] + Math.cos(t) * R, c[1] + Math.sin(t) * R, Math.cos(t), Math.sin(t)]); } }, na = Math.atan2(F.nz, F.nx); if (R) { arc(F.P(R, R), na + Math.PI / 2, na); arc(F.P(F.w - R, R), na, na - Math.PI / 2); } else for (const a of [0, F.w]) { const p = F.P(a, 0); path.push([p[0], p[1], F.nx, F.nz]); }
  const brow = r() < 0.7, wy = WIN[shape][2]; for (let f = 0; f < s - 1; f++) { if (brow) K.ribbon(path, 0.55, gT + (f + wy) * H + 0.1, gT + (f + wy) * H + 0.21, trim); else K.ribbon(path, 0.07, gT + f * H + 0.62, gT + f * H + 0.78, trim, 'vcolor', 1); }
  K.ribbon(path, 0.16, u - 0.1, u + 0.07, trim); for (let i = 0; i < 3; i++) K.ribbon(path, 0.045, u - 0.42 - i * 0.17, u - 0.34 - i * 0.17, line, 'vcolor', 1); // three thin lines below the edge
  // tower in the middle with the name
  const O = clamp(F0.w * 0.24, 5, 8), e0 = F.w / 2 - O / 2, k = u + r.range(2.6, 6), tr = frameRect(F0, F0.w / 2 - O / 2, F0.w / 2 + O / 2, 3.3, 7.7), T = side(tr, L.front), tc = pale ? mix(tone, WHITE, 0.2) : mix(col, WHITE, 0.55); K.solid(tr.x0, tr.z0, tr.x1, tr.z1, gT, k);
  for (const q of order) { const G = side(tr, q), f = q === L.front; S.wall(G, 0, G.w, gT - 0.2, k, { ...base, col: tc, st: ST.BLANK, bH: k }); if (f) S.wall(G, O * 0.36, O * 0.64, gT + 0.4, k - 2.7, { ...base, d: -0.02, bay: O * 0.28, col: tc, trim: WHITE, H: 1.6, gT: gT + 0.4, top: gT + 0.4 + 1.6 * Math.floor((k - 3.1 - gT) / 1.6), win: winPack(0.02, 0.03, 0.97, 4, 3), glass: GLASS.green, rooms: ROOMS.hotel, bH: k + 9, age: 0 }); }
  roofCap(cb, rectPts(tr), k, 0.5); for (let i = 0; i < 2; i++) { const w = O * (0.62 - i * 0.24); K.edge(T, T.w / 2 - w / 2, T.w / 2 + w / 2, -0.04, 0.5, k - 0.02 + i * 0.55, k + 0.53 + i * 0.55, i ? trim : tc); } for (const x of [0.36, 0.64]) K.edge(T, O * x - 0.09, O * x + 0.09, -0.5, 0, gT + 0.1, k + 1.6, trim); K.edge(T, O * 0.5 - 0.06, O * 0.5 + 0.06, -0.65, 0, k - 1.0, k + 2.6, line); for (let i = 0; i < 3; i++) K.ring(tr, 0.05, 0.02, k - 0.42 - i * 0.17, k - 0.34 - i * 0.17, line, 0);
  const sign = SIGNS.hotel.find((q) => q[4] === L.name) || SIGNS.hotel[0], sw = Math.min(O - 0.5, 7), sh = sw / 7.1; K.sg.flat(T, O / 2 - sw / 2, O / 2 + sw / 2, -0.72, k - 1.5 - sh / 2, k - 1.5 + sh / 2, sign, 3);
  // neon: thin lines along the eyebrows, the canopy and the tower
  const c = r.pick(NEON), c2 = r.pick(NEON), neon = (A, B, y0, y1, q) => props.neon.push({ a: [A[0], y0, A[1]], b: [B[0], y1, B[1]], c: q || c }); for (const x of [-0.05, O + 0.05]) neon(T.P(x, -0.05), T.P(x, -0.05), gT + 0.5, k - 0.2); const lit = r.int(0, s - 1); for (let i = 0; i + 1 < path.length; i++) { const A = path[i], B = path[i + 1], q = brow ? 0.57 : 0.12, y = brow && lit < s - 1 ? gT + (lit + wy) * H + 0.05 : u - 0.2; neon([A[0] + A[2] * q, A[1] + A[3] * q], [B[0] + B[2] * q, B[1] + B[3] * q], y, y, c2); }
  // ground floor: restaurant windows left and right of the entrance, a thin canopy on round columns
  const o = { col, trim: WHITE, wall: base.wall, floors: s, district: 'deco', sky: 5, age: 2, h: gT - 0.2, awn: 0 }, dw = 2.4, da = F.w / 2 - dw / 2, x0 = R || 0.3, x1 = F.w - (R || 0.3), room = r.pick([6, 6, 0, 1]), room2 = r.pick([6, 0, 1, 5]), fr = r() < 0.6 ? WHITE : mix(acc, [0.3, 0.35, 0.4], 0.3), low = BASE + 0.42, yT = 3.25;
  const pil = (a, b) => S.panel(F, a, b, 0, BASE, gT - 0.2, { col: o.col, wall: base.wall, seed, age: 2 }), bays = (a, b, rm) => { const m = Math.max(1, Math.round((b - a) / 3.4)); for (let i = 0; i < m; i++) { const p = a + ((b - a) * i) / m, q = a + ((b - a) * (i + 1)) / m; pil(p, p + 0.24); pil(q - 0.24, q); K.recess(F, p + 0.24, q - 0.24, 0.13, yT); S.panel(F, p + 0.24, q - 0.24, 0, yT, gT - 0.2, { col: o.col, wall: base.wall, seed, age: 2 }); S.panel(F, p + 0.24, q - 0.24, 0.1, BASE, low, { col: line, col2: WHITE, pat: FASCIA.tiles, seed, age: 2 }); S.cross(F, p + 0.24, 0, 0.16, BASE, yT, o); S.cross(F, q - 0.24, 0.16, 0, BASE, yT, o); S.flat(F, p + 0.24, q - 0.24, 0, 0.16, yT, o, true); S.flat(F, p + 0.24, q - 0.24, 0.1, 0.16, low, o); S.glass(F, p + 0.24, q - 0.24, 0.16, low, yT, { unitW: b - a, xo: p + 0.24 - a, frame: fr, room: rm, card: rm === 6 ? 6 : rm, seed, hour: 0, sky: 4 }); } props.spill.push({ F, a, b, hour: 0, type: rm }); };
  bays(x0, da - 0.4, room); bays(da + dw + 0.4, x1, room2); K.recess(F, da, da + dw, 0.35, 2.95); pil(da - 0.4, da); pil(da + dw, da + dw + 0.4); S.panel(F, da, da + dw, 0, 2.95, gT - 0.2, { col: line, col2: WHITE, pat: FASCIA.tiles, seed, age: 1 }); S.cross(F, da, 0, 0.35, BASE, 2.95, o); S.cross(F, da + dw, 0.35, 0, BASE, 2.95, o); S.flat(F, da, da + dw, 0, 0.35, 2.95, o, true); S.glass(F, da, da + dw, 0.35, 0.6, 2.95, { unitW: 9, xo: 3, frame: fr, room: 1, card: 7, seed, kind: 2, hour: 0, sky: 4 }); number(K, F, da + dw / 2 - 0.35, 3.2, houseNo(L, F0), -0.03, 0.34, 0); K.sg.flat(F, da - 0.36, da - 0.02, -0.015, 1.25, 1.7, SIGNS.menu[4], 0);
  K.edge(F, x0 - 0.2, x1 + 0.2, -2.35, 0, gT - 0.26, gT - 0.06, WHITE); K.edge(F, x0 - 0.22, x1 + 0.22, -2.4, -2.3, gT - 0.2, gT - 0.12, line, 0); neon(F.P(x0, -2.42), F.P(x1, -2.42), gT - 0.28, gT - 0.28); const nc = Math.max(2, Math.round((x1 - x0) / 6.5)); for (let i = 0; i < nc; i++) { const a = x0 + 0.3 + ((x1 - x0 - 0.6) * i) / (nc - 1); if (Math.abs(a - F.w / 2) < 1.5) continue; const p = F.P(a, -2.05); K.column(p[0], p[1], 0.17, gT - 0.26, 0.17, pale ? trim : WHITE); K.solid(p[0] - 0.16, p[1] - 0.16, p[0] + 0.16, p[1] + 0.16, 0, gT - 0.2); }
  if (r() < 0.5) { K.sg.wing(F, (R || 0.4) + 0.2, -1.15, -0.25, gT + 0.5, gT + 2.9, SIGNS.tall[0], 3); K.edge(F, (R || 0.4) + 0.17, (R || 0.4) + 0.23, -0.3, 0, gT + 1.6, gT + 1.7, [0.3, 0.3, 0.32], 0); }
  // terrace
  const t = frameRect(F0, 0, F0.w, 0, porch); cb.get((t.x0 + t.x1) / 2, (t.z0 + t.z1) / 2, 'terrazzo').hrect(t.x0, t.z0, t.x1, t.z1, 0.17);
  for (const [a, b] of [[0.3, F0.w * 0.36], [F0.w * 0.64, F0.w - 0.3]]) if (r() < 0.75) { const G = F0; K.edge(G, a, b, 0.12, 0.5, 0.15, 0.62, WHITE); K.edge(G, a - 0.02, b + 0.02, 0.1, 0.52, 0.5, 0.56, line, 0); K.greens(G, a + 0.05, b - 0.05, 0.31, 0.56, r.range(0.6, 0.85), r.int(0, 2)); }
  const me = Math.max(1, Math.floor(F0.w / 4.5)); for (let i = 0; i < me; i++) { const a = ((i + 0.5) * F0.w) / me; if (r() < 0.2 || Math.abs(a - F0.w / 2) < 1.7) continue; const p = F0.P(a, 1.75); props.items.push({ type: 'cafe', x: p[0], y: 0.17, z: p[1], yaw: F0.yaw + (r() - 0.5) * 0.4 }); if (r() < 0.6) props.umbrellas.push({ x: p[0], y: 0.17, z: p[1], c: r.pick([[0.95, 0.95, 0.92], [0.8, 0.1, 0.12], [0.03, 0.2, 0.45], lin(acc)]) }); }
  for (const x of [-1, 1]) { const p = F0.P(F0.w / 2 + x * 1.75, porch - 0.5); props.items.push({ type: 'plant', x: p[0], y: 0.17, z: p[1], yaw: r() * 6 }); }
  sideAC(L, F0, r, props, porch, F0.d - 0.8, u, 0.4, [!st[BACK[NEXT[L.front]]], !st[NEXT[L.front]]]); const y = u - 1.1; for (const q of order) if (q !== L.front) { const G = side(rc, q); K.services(G, u, r); if (!st[q]) decorate(K, G, 2, G.w - 2, props, r, 0.5); }
  const back = { ...rc }; if (L.front === 'e') back.x1 -= 5; else back.z1 -= 0; K.roofStuff(back, y, r, 0.6); K.deck(rc, y, r); K.clutter(rc, y, r.int(1, 3), r); if (r() < 0.5 && rc.x1 - rc.x0 > 12 && rc.z1 - rc.z0 > 10) { const cx = (rc.x0 + rc.x1) / 2, cz = (rc.z0 + rc.z1) / 2, v = F.tx; K.garden({ x0: v ? cx - 3 : rc.x0 + 2, x1: v ? cx + 3 : rc.x1 - 7, z0: v ? rc.z0 + 2 : cz - 3, z1: v ? rc.z1 - 7 : cz + 3 }, y, true, r); }
}

// ---------------- towers ----------------
function tower(L, r, cb, colliders, props, K) {
  const F0 = frontFrame(L), glassy = L.style === 'glass', condo = L.style === 'condo' || (L.style === 'office' && r() < 0.45), n = r.int(2, 4), H = glassy ? 3.8 : 3.4, u = 5.15 + (n - 1) * H + 0.6, pod = frameRect(F0, 1.5, F0.w - 1.5, 2.5, F0.d - 1.5), S = K.skin, seed = (L.seed % 1000) / 1000, sky = SKY[L.district] || 60, st = streetSides(L), site = siteFor(L);
  const tint = r.pick([GLASS.blue, GLASS.blue, GLASS.silver, GLASS.teal, GLASS.dark, GLASS.green, GLASS.bronze]), solid = condo ? mix(L.color, WHITE, 0.65) : r.pick([[0.82, 0.8, 0.76], [0.7, 0.67, 0.62], [0.88, 0.87, 0.85], [0.6, 0.57, 0.54]]), stone = r.pick([WALL.stone, WALL.concrete, WALL.stone]), base = { col: glassy ? [0.5, 0.51, 0.53] : solid, trim: glassy ? [0.2, 0.21, 0.23] : WHITE, wall: stone, seed, age: r.int(0, 2), sky, H, glass: glassy ? tint : r.pick([GLASS.blue, GLASS.clear, GLASS.green, GLASS.teal]), rooms: condo ? ROOMS.home : ROOMS.office };
  K.solid(pod.x0, pod.z0, pod.x1, pod.z1, 0, u); const deckCars = !glassy && r() < 0.7;
  for (const q of ['s', 'e', 'n', 'w']) {
    const G = side(pod, q), o = { ...base, gT: 5, top: 5 + (n - 1) * H, bH: u, bay: glassy ? 4.5 : 5.2 };
    S.wall(G, 0, G.w, 4.9, u, deckCars ? { ...o, st: ST.LOUVRE, trim: r.pick([[0.75, 0.76, 0.77], [0.35, 0.36, 0.38], [0.6, 0.5, 0.4]]) } : glassy ? { ...o, st: ST.CURTAIN, bay: 3, win: winPack(0, 0, 1, 2, 1) } : { ...o, st: ST.RIBBON, win: winPack(0, 0.28, 0.9, 3, 1) });
    K.edge(G, G.tx ? -0.3 : 0, G.tx ? G.w + 0.3 : G.w, -0.3, 0, 4.72, 4.98, glassy ? [0.3, 0.31, 0.33] : WHITE); lobby(K, G, { ...base, floors: 20, district: L.district, no: q === L.front ? houseNo(L, F0) : 0, main: q === L.front, open: st[q], site: q === L.front ? site : null, h: 4.9, wood: r() < 0.3 }, r);
  }
  K.ring(pod, 0.3, 0.02, u - 0.42, u - 0.02, glassy ? [0.42, 0.43, 0.45] : WHITE); roofCap(cb, rectPts(pod), u, 0.8);
  // shaft: straight, or with round corners; a machine floor half way up; a strip of plain wall on some
  const w = pod.x1 - pod.x0, d = pod.z1 - pod.z0, sw = Math.max(14, w * r.range(0.55, 0.85)), sd = Math.max(14, d * r.range(0.55, 0.85)), cx = (pod.x0 + pod.x1) / 2 + (r() - 0.5) * (w - sw) * 0.5, cz = (pod.z0 + pod.z1) / 2 + (r() - 0.5) * (d - sd) * 0.5, E = L.floors, D = u + E * H, shaft = { x0: cx - sw / 2, x1: cx + sw / 2, z0: cz - sd / 2, z1: cz + sd / 2 }, R = r() < 0.4 ? r.range(3, Math.min(6, sw * 0.24, sd * 0.24)) : 0, y0 = u - 0.8;
  const so = { ...base, gT: u, top: D, bH: D + 1.2, bay: condo ? 7.2 : glassy ? 3 : r() < 0.5 ? 4.5 : 3.2 }, punched = !condo && !glassy && so.bay < 4; so.st = condo ? ST.CONDO : glassy ? ST.CURTAIN : punched ? ST.WIN : ST.RIBBON; so.win = condo ? winPack(0.01, 0, 0.93, 4, 1) : glassy ? winPack(0, 0, 1, 2, 1) : punched ? winPack(0.13, 0.22, 0.88, 1, 1) : winPack(0, 0.28, 0.9, 3, 1);
  const pts = rounded(shaft, [R, R, R, R], (G, a0, a1) => S.wall(G, a0, a1, y0, D + 1.2, { ...so, gT: u }), (x, z, q, a) => S.corner(x, z, q, a, y0, D + 1.2, so, 6)); K.solid(shaft.x0, shaft.z0, shaft.x1, shaft.z1, u, D);
  if (E > 22) { const m = u + Math.floor(E * 0.52) * H; for (const q of 'snew') { const G = side(shaft, q); S.wall(G, R + 0.02, G.w - R - 0.02, m, m + H, { ...so, d: -0.06, st: ST.LOUVRE, gT: m, top: m + H, bay: 4, trim: [0.4, 0.41, 0.43], bH: m + 60 }); } }
  if (!R && r() < 0.5) { const q = r.pick(['s', 'e', 'n', 'w']), G = side(shaft, q), a = G.w * r.range(0.1, 0.55), b = a + r.range(3.5, 6), h = D + r.range(1.5, 5), o = { ...base, st: ST.BLANK, wall: WALL.concrete, col: r.pick([solid, [0.86, 0.85, 0.83], [0.45, 0.44, 0.44]]), bH: h, d: -0.35 }; S.wall(G, a, b, u, h, o); const p = { col: o.col, wall: WALL.concrete, seed }; S.cross(G, b, -0.35, 0, u, h, p); S.cross(G, a, 0, -0.35, u, h, p); K.edge(G, a, b, -0.33, 0.4, D + 1, h, o.col); }
  // top: set-back floors, machine house behind slats, a light line on some, red lamps
  let k = D, tp = shaft; if (r() < 0.5 && E > 16) { const q = { x0: shaft.x0 + 3, x1: shaft.x1 - 3, z0: shaft.z0 + 3, z1: shaft.z1 - 3 }, t = D + r.int(3, 6) * H; roofCap(cb, pts, D + 1.2, 1.2); for (const f of 'snew') { const G = side(q, f); S.wall(G, 0, G.w, D, t + 1.2, { ...so, gT: D, top: t, bH: t + 1.2, seed: (seed + 0.3) % 1 }); } K.solid(q.x0, q.z0, q.x1, q.z1, D, t); k = t; tp = q; roofCap(cb, rectPts(q), t + 1.2, 1.2); } else roofCap(cb, pts, D + 1.2, 1.2);
  const tw = tp.x1 - tp.x0, td = tp.z1 - tp.z0, tx = (tp.x0 + tp.x1) / 2, tz = (tp.z0 + tp.z1) / 2; K.deck(tp, k, r, tw > 12 && td > 12 ? { x0: tp.x0 + 2.2, x1: tp.x1 - 2.2, z0: tp.z0 + 2.2, z1: tp.z1 - 2.2 } : null, 'top'); const crown = { x: tx, z: tz, tp, y: k, top: k, floors: E, mast: false, glassy }; (props.crowns ||= []).push(crown);
  if (tw > 12 && td > 12) { const i = r.range(2.2, 4), h = r.range(3.2, 5.5), q = { x0: tp.x0 + i, x1: tp.x1 - i, z0: tp.z0 + i, z1: tp.z1 - i }; for (const f of 'snew') { const G = side(q, f); S.wall(G, 0, G.w, k, k + h, { ...base, st: ST.LOUVRE, H: h, bay: 3.2, gT: k, top: k + h, bH: k + h + 20, trim: glassy ? [0.32, 0.33, 0.35] : [0.78, 0.78, 0.76] }); } roofCap(cb, rectPts(q), k + h, 0.5); K.solid(q.x0, q.z0, q.x1, q.z1, k, k + h); HWX.ph.push([tx, k + h / 2, tz, (q.x1 - q.x0) / 2, h / 2, (q.z1 - q.z0) / 2]); K.box(tx + 1, k + h + 0.8, tz, Math.min(5, tw * 0.3), 1.6, Math.min(4, td * 0.3), [0.5, 0.51, 0.53]); crown.top = k + h + 1.6; props.decks.push([q.x0, q.z0, q.x1, q.z1, k + h - 0.5, { x0: tx + 1 - Math.min(5, tw * 0.3) / 2, x1: tx + 2.3 + Math.min(5, tw * 0.3) / 2, z0: tz - 2.2, z1: tz + 2.2 }, 'top']); if (r() < 0.55) { crown.mast = true; K.box(tx + 2, k + h + 5.5, tz + 1.5, 0.32, 11, 0.32, [0.6, 0.6, 0.62]); props.beacons.push({ x: tx + 2, y: k + h + 11.2, z: tz + 1.5 }); } }
  props.beacons.push({ x: tp.x0 + R * 0.4 + 0.3, y: k + 1.5, z: tp.z0 + R * 0.4 + 0.3 }, { x: tp.x1 - R * 0.4 - 0.3, y: k + 1.5, z: tp.z1 - R * 0.4 - 0.3 });
  if (r() < 0.42) { const c = r.pick([[1, 0.95, 0.85], [0.15, 0.85, 1], [1, 0.18, 0.6], [0.75, 0.3, 1], [1, 0.75, 0.4]]), P = tp === shaft ? pts : rectPts(tp); for (let i = 0; i < P.length; i++) { const a = P[i], b = P[(i + 1) % P.length], m = [(a[0] + b[0]) / 2 - tx, (a[1] + b[1]) / 2 - tz], l = Math.hypot(...m) || 1, q = 0.12; if (Math.hypot(a[0] - b[0], a[1] - b[1]) > 0.1) props.neon.push({ a: [a[0] + (m[0] / l) * q, k + 1.0, a[1] + (m[1] / l) * q], b: [b[0] + (m[0] / l) * q, k + 1.0, b[1] + (m[1] / l) * q], c, w: 0.11 }); } }
  for (let i = 0; i < 4; i++) props.items.push({ type: 'ac', x: pod.x0 + 1.5 + r() * (w - 3), y: u - 0.8, z: pod.z0 + 1.5 + r() * (d - 3), yaw: (r.int(0, 3) * Math.PI) / 2, roof: true });
  K.deck(pod, u - 0.8, r, shaft, 'pod'); if (condo && r() < 0.6) { const q = { x0: pod.x0 + 1.5, x1: pod.x0 + Math.min(9, w * 0.3), z0: pod.z0 + 1.5, z1: pod.z1 - 1.5 }; if (q.x1 < shaft.x0 - 0.5) K.garden(q, u - 0.8, true, r); }
  const g = frameRect(F0, 0, F0.w, 0, 2.5); cb.get((g.x0 + g.x1) / 2, (g.z0 + g.z1) / 2, 'pavers').hrect(g.x0, g.z0, g.x1, g.z1, 0.17); for (let i = 0; i < 2; i++) { const p = F0.P(F0.w * (0.2 + 0.6 * i), 1.2); props.palms.push({ x: p[0], y: BASE, z: p[1], h: r.range(7, 10), s: r() }); }
}
// ground floor of a tower: tall glass between stone piers, one grand entrance, shops at the ends of some
function lobby(K, F, o, r) {
  const S = K.skin, seed = o.seed, body = { col: o.wood ? [0.5, 0.36, 0.25] : o.col, col2: o.trim, pat: o.wood ? FASCIA.wood : FASCIA.stone, seed, age: 1 }, h = o.h, frame = [0.2, 0.21, 0.22], W = F.w; let a0 = 0, a1 = W; const so = { ...o, awn: 0, trim: WHITE };
  if (o.site) { shopRow(K, F, 0, W, { ...so, kinds: [1, 0, 0] }, r); S.panel(F, 0, W, 0, 4.24, h, body); return; }
  if (!o.open) { S.wall(F, 0, W, BASE, h, { ...o, st: ST.BLANK, wall: WALL.concrete, age: 3, bH: 30 }); K.services(F, h, r); decorate(K, F, 1, W - 1, K.P, r, 0.8); return; }
  if (W > 24 && r() < 0.75) { const u = r.range(7, 10); if (r() < 0.5) { shop(K, F, 0, u, so, r); a0 = u; S.panel(F, 0, u, 0, 4.24, h, body); } else { shop(K, F, W - u, W, so, r); a1 = W - u; S.panel(F, a1, W, 0, 4.24, h, body); } }
  const n = Math.max(1, Math.round((a1 - a0) / 6.4)), mid = o.main ? Math.floor(n / 2) : -1, yT = 4.35, rec = 0.45, hot = r.pick([1, 6, 0]);
  for (let i = 0; i < n; i++) {
    const a = a0 + ((a1 - a0) * i) / n, b = a0 + ((a1 - a0) * (i + 1)) / n, p = 0.42; S.panel(F, a, a + p, 0, BASE, h, body); S.panel(F, b - p, b, 0, BASE, h, body); S.panel(F, a + p, b - p, 0, yT, h, body); S.cross(F, a + p, 0, rec, BASE, yT, body); S.cross(F, b - p, rec, 0, BASE, yT, body); S.flat(F, a + p, b - p, 0, rec, yT, body, true);
    K.recess(F, a + p, b - p, rec, yT); const g = { unitW: b - a - 2 * p, frame, room: hot, card: 7, seed: (seed + i * 0.13) % 1, hour: 0, sky: Math.min(o.sky, 60) };
    if (i === mid) { const c = (a + b) / 2, dw = 2.5; S.glass(F, a + p, c - dw / 2, rec, 0.3, yT, { ...g, xo: 0, kind: 3 }); S.glass(F, c - dw / 2, c + dw / 2, rec, 0.6, 2.9, { ...g, xo: c - dw / 2 - a - p, kind: 2 }); S.panel(F, c - dw / 2, c + dw / 2, rec, 2.9, yT, { col: frame, pat: FASCIA.metal, seed }); S.glass(F, c + dw / 2, b - p, rec, 0.3, yT, { ...g, xo: c + dw / 2 - a - p, kind: 3 }); K.edge(F, c - 4, c + 4, -3, 0, 3.7, 3.9, [0.3, 0.3, 0.32]); K.edge(F, c - 4.05, c + 4.05, -3.06, -2.98, 3.66, 3.94, [0.75, 0.76, 0.77]); number(K, F, c - 0.5, 4.05, o.no, -3.0, 0.5, 0); for (const s of [-1, 1]) { const q = F.P(c + s * 2, -0.6); K.P.items.push({ type: 'plant', x: q[0], y: 0.17, z: q[1], yaw: r() * 6 }); } }
    else S.glass(F, a + p, b - p, rec, 0.3, yT, { ...g, xo: 0, kind: 3 }); S.panel(F, a + p, b - p, rec - 0.02, BASE, 0.3, body); K.P.spill.push({ F, a: a + p, b: b - p, hour: 0, type: hot });
  }
}

// ---------------- houses ----------------
function house(L, r, cb, colliders, props, K) {
  const F = frontFrame(L), fl = L.floors, H = 3, yard = r.range(6, 9), hw = Math.min(F.w - 4, r.range(11, 15)), hd = Math.min(F.d - yard - 6, r.range(9, 12)), a0 = (F.w - hw) / 2 + (r() - 0.5) * 2, h = BASE + fl * H + 0.3, S = K.skin, seed = (L.seed % 1000) / 1000, col = mix(L.color, WHITE, 0.35), modern = r() < 0.24;
  cb.get((L.x0 + L.x1) / 2, (L.z0 + L.z1) / 2, 'grass').hrect(L.x0 + 0.1, L.z0 + 0.1, L.x1 - 0.1, L.z1 - 0.1, BASE + 0.02); const rc = frameRect(F, a0, a0 + hw, yard, yard + hd), G = side(rc, L.front), shape = r.pick(['slider', 'triple', 'louvre', 'pair', 'wide']), n = Math.max(2, Math.round(hw / 3.6)), P = hw / n, wh = modern ? h + 0.5 : h;
  const o = { col, trim: WHITE, wall: r.pick([0, 0, 1, 6]), seed, age: r.int(1, 4), sky: 5, bH: h + 1, H, gT: BASE, top: BASE + fl * H, rooms: ROOMS.home, glass: 0, bay: 3.6, win: win(shape) }; for (const q of 'snew') { const f = side(rc, q); S.wall(f, 0, f.w, BASE, wh, o); } K.solid(rc.x0, rc.z0, rc.x1, rc.z1, 0, h + 2);
  if (modern) { roofCap(cb, rectPts(rc), wh, 0.4); K.ring(rc, 0.45, 0.02, wh - 0.1, wh + 0.1, [0.9, 0.9, 0.88]); } else hipRoof(cb, rc.x0 - 0.6, rc.z0 - 0.6, rc.x1 + 0.6, rc.z1 + 0.6, h, r.range(1.8, 2.6));
  // front door between two windows, under a small porch
  const pc = P * clamp(r.int(1, n - 1), 1, n - 1), pw = 3.4, pd = 2.3, dc = r.pick([[0.55, 0.3, 0.18], [0.16, 0.36, 0.38], [0.7, 0.2, 0.16], [0.2, 0.26, 0.4], [0.9, 0.9, 0.87]]), po = { col: [0.8, 0.79, 0.75], pat: FASCIA.stone, seed };
  S.panel(G, pc - 0.5, pc + 0.5, -0.03, 0.34, 2.5, { col: dc, pat: FASCIA.wood, seed, age: 2 }); for (const [p, q, y0, y1] of [[pc - 0.62, pc - 0.5, 0.34, 2.62], [pc + 0.5, pc + 0.62, 0.34, 2.62], [pc - 0.5, pc + 0.5, 2.5, 2.62]]) K.edge(G, p, q, -0.08, 0, y0, y1, WHITE, 0); K.edge(G, pc + 0.34, pc + 0.4, -0.1, -0.03, 1.32, 1.44, [0.8, 0.7, 0.4], 0); number(K, G, pc + 0.72, 1.75, houseNo(L, F), -0.02, 0.17, 0);
  K.edge(G, pc - pw / 2, pc + pw / 2, -pd, 0, 0.17, 0.34, po.col); K.edge(G, pc - 0.9, pc + 0.9, -pd - 0.35, -pd, 0.16, 0.25, po.col); for (const s of [-1, 1]) { const p = G.P(pc + s * (pw / 2 - 0.2), -pd + 0.2); K.box(p[0], 1.55, p[1], 0.2, 2.41, 0.2, WHITE); K.solid(p[0] - 0.1, p[1] - 0.1, p[0] + 0.1, p[1] + 0.1, 0.17, 2.75); } K.edge(G, pc - pw / 2 - 0.25, pc + pw / 2 + 0.25, -pd - 0.3, 0, 2.75, 2.95, modern ? WHITE : [0.72, 0.42, 0.32]); if (fl > 1) K.balcony(G, pc - pw / 2 - 0.2, pc + pw / 2 + 0.2, 2.97, pd + 0.2, WHITE, 0);
  for (const q of 'snew') { const f = side(rc, q), m = Math.max(1, Math.round(f.w / 3.6)), p = f.w / m, [wx, y0, y1] = WIN[shape], shut = r() < 0.5 ? r.pick([[0.2, 0.4, 0.38], [0.24, 0.3, 0.44], [0.45, 0.24, 0.2], [0.93, 0.92, 0.88]]) : null; for (let i = 0; i < fl; i++) for (let k = 0; k < m; k++) { const x0 = (k + wx) * p, x1 = (k + 1 - wx) * p; K.edge(f, x0 - 0.08, x1 + 0.08, -0.1, 0, BASE + (i + y0) * H - 0.1, BASE + (i + y0) * H, WHITE, 0); if (shut && q === L.front && wx > 0.18) for (const z of [x0 - 0.4, x1 + 0.04]) K.edge(f, z, z + 0.36, -0.05, 0, BASE + (i + y0) * H, BASE + (i + y1) * H, shut, 0); } }
  { const q = frameRect(F, a0 + pc - 2.4, a0 + pc + 2.4, yard - pd - 0.9, yard); for (const [list, m] of [[props.items, /shrub/], [props.palms, null]]) for (let k = list.length - 1; k >= 0 && k > list.length - 20; k--) { const i = list[k]; if ((!m || m.test(i.type)) && i.x > q.x0 && i.x < q.x1 && i.z > q.z0 && i.z < q.z1) list.splice(k, 1); } }
  if (r() < 0.55 && !modern) K.box(rc.x0 + (rc.x1 - rc.x0) * r.range(0.25, 0.75), h + 1.75, (rc.z0 + rc.z1) / 2 + (r() - 0.5) * 2, 0.75, 3.5, 0.75, r() < 0.5 ? [0.75, 0.5, 0.42] : WHITE); else if (r() < 0.5) K.mast(rc.x0 + 2, h + (modern ? 0 : 1), (rc.z0 + rc.z1) / 2, 2.6);
  const back = { F, front: L.front, a: a0, w: hw, a1: F.w, d0: yard + hd, d1: F.d, pool: null }; (props.yards ||= []).push(back);
  // driveway and path, pool, plants
  const dv = frameRect(F, a0 + hw + 0.3, Math.min(F.w - 0.3, a0 + hw + 3.6), 0, yard + 4); if (dv.x1 - dv.x0 > 2.5 && dv.z1 - dv.z0 > 2.5) cb.get(dv.x0, dv.z0, 'concrete').hrect(dv.x0, dv.z0, dv.x1, dv.z1, BASE + 0.035); const w = frameRect(F, a0 + pc - 0.7, a0 + pc + 0.7, 0, yard - pd); cb.get(w.x0, w.z0, 'pavers').hrect(w.x0, w.z0, w.x1, w.z1, BASE + 0.035);
  { const p = F.P(clamp(a0 + pc + 1.2, 0.6, F.w - 0.6), 0.45); K.box(p[0], 0.72, p[1], 0.1, 1.1, 0.1, [0.5, 0.38, 0.28], 0); K.box(p[0], 1.32, p[1], F.tx ? 0.2 : 0.46, 0.24, F.tx ? 0.46 : 0.2, r.pick([[0.85, 0.85, 0.85], [0.2, 0.3, 0.5], [0.3, 0.3, 0.3]]), 0); } // letter box
  if (L.pool && F.d - yard - hd > 8) { const pw2 = Math.min(hw - 2, r.range(5, 8)), pd2 = r.range(3.5, 4.5), q = frameRect(F, F.w / 2 - pw2 / 2, F.w / 2 + pw2 / 2, yard + hd + 2.2, yard + hd + 2.2 + pd2); props.pools.push({ ...q, y: BASE + 0.02 }); back.pool = q; const c = cb.get(q.x0, q.z0, 'white'); c.hrect(q.x0 - 0.5, q.z0 - 0.5, q.x1 + 0.5, q.z0, BASE + 0.05); c.hrect(q.x0 - 0.5, q.z1, q.x1 + 0.5, q.z1 + 0.5, BASE + 0.05); c.hrect(q.x0 - 0.5, q.z0, q.x0, q.z1, BASE + 0.05); c.hrect(q.x1, q.z0, q.x1 + 0.5, q.z1, BASE + 0.05); for (let i = 0; i < 2; i++) { const p = F.P(F.w / 2 + (i ? 1 : -1) * (pw2 / 2 + 1.5), yard + hd + 1); props.items.push({ type: 'chair', x: p[0], y: BASE + 0.02, z: p[1], yaw: F.yaw + Math.PI + (r() - 0.5) }); } }
  if (pc > 3.4) props.beds.push({ F: G, a: 0.2, b: pc - 2.1, y: BASE + 0.02 }); if (hw - pc > 3.4) props.beds.push({ F: G, a: pc + 2.1, b: hw - 0.2, y: BASE + 0.02 }); // plants along the front wall
  const free = (a) => Math.abs(a - a0 - pc) > 2.3; for (let i = r.int(1, 3); i > 0; i--) { const a = r.range(1.5, F.w - 1.5), p = F.P(a, r.range(1.5, yard - 1.5)); if (free(a)) props.palms.push({ x: p[0], y: BASE, z: p[1], h: r.range(6, 11), s: r() }); } for (let i = r.int(1, 4); i > 0; i--) { const a = r.range(1, F.w - 1), p = F.P(a, r.range(0.8, yard - 0.6)); if (free(a)) props.items.push({ type: r() < 0.5 ? 'shrub' : 'shrub2', x: p[0], y: BASE + 0.02, z: p[1], yaw: r() * 6 }); }
  for (const s of [0.3, F.w - 0.3]) { const q = frameRect(F, s - 0.35, s + 0.35, yard * 0.5, F.d - 0.3); props.hedges.push({ ...q, h: r.range(1.2, 1.9) }); } if (r() < 0.5) props.parkedCars.push({ x: (dv.x0 + dv.x1) / 2, z: (dv.z0 + dv.z1) / 2, yaw: F.yaw + Math.PI, private: true, axisZ: L.front === 'e' || L.front === 'w' });
}

function hipRoof(e, t, n, r, i, a, o) {
  let s = e.get((t + r) / 2, (n + i) / 2, 'clay'),
    c = r - t,
    l = i - n,
    u = Math.min(c, l) / 2,
    d = c >= l,
    f = (t + r) / 2,
    p = (n + i) / 2,
    m = d ? [t + u, p] : [f, n + u],
    h = d ? [r - u, p] : [f, i - u],
    g = a + o,
    _ = [t, a, i],
    v = [r, a, i],
    y = [r, a, n],
    b = [t, a, n],
    x = [m[0], g, m[1]],
    S = [h[0], g, h[1]],
    C = (a, b, c) => {
      let X = b[0] - a[0],
        Z = b[2] - a[2],
        L = Math.hypot(X, Z) || 1,
        U = p => (p[0] * X + p[2] * Z) / L,
        V = (Math.abs((c[0] - a[0]) * Z - (c[2] - a[2]) * X) / L) * 1.2;
      s.quad(a, b, c, c, [U(a), 0, U(b), 0, U(c), V, U(c), V]);
    };
  if (d) {
    s.quad(_, v, S, x, [t, 0, r, 0, S[0], u * 1.2, x[0], u * 1.2]);
    s.quad(y, b, x, S, [r, 0, t, 0, x[0], u * 1.2, S[0], u * 1.2]);
    C(v, y, S);
    C(b, _, x);
  } else {
    s.quad(v, y, x, S, [i, 0, n, 0, x[2], u * 1.2, S[2], u * 1.2]);
    s.quad(b, _, S, x, [n, 0, i, 0, S[2], u * 1.2, x[2], u * 1.2]);
    C(_, v, S);
    C(y, b, x);
  }
  e.get(f, p, 'white').hrect(t, n, r, i, a - 0.02, null, true);
}

function park(e, t, n, r, i) {
  n.get((e.x0 + e.x1) / 2, (e.z0 + e.z1) / 2, 'grass').hrect(e.x0, e.z0, e.x1, e.z1, 0.16999999999999998);
  let a = (e.x0 + e.x1) / 2,
    o = (e.z0 + e.z1) / 2;
  n.get(a, o, 'pavers').hrect(a - 2, e.z0, a + 2, e.z1, 0.185);
  n.get(a, o, 'pavers').hrect(e.x0, o - 2, e.x1, o + 2, 0.185);
  i.fountains.push({
    x: a,
    z: o,
    y: 0.19,
    r: 4,
  });
  r.push({
    x: a,
    y: 0.4,
    z: o,
    hx: 3.97,
    hy: 0.4,
    hz: 3.97,
    kind: 'prop',
    cyl: true,
  });
  let s = e.x1 - e.x0,
    c = e.z1 - e.z0;
  for (let i2 = 0; i2 < Math.floor((s * c) / 260); i2++) {
    let x = e.x0 + 3 + t() * (s - 6),
      z = e.z0 + 3 + t() * (c - 6);
    if (!(Math.abs(x - a) < 4 || Math.abs(z - o) < 4)) {
      if (t() < 0.65) {
        i.palms.push({
          x: x,
          y: BASE,
          z: z,
          h: t.range(7, 13),
          s: t(),
        });
      } else {
        i.items.push({
          type: t() < 0.5 ? 'shrub' : 'shrub2',
          x: x,
          y: 0.16999999999999998,
          z: z,
          yaw: t() * 6,
        });
      }
    }
  }
  for (let i2 = 0; i2 < 8; i2++) {
    let t = (i2 + 0.5) / 8,
      along = i2 % 2 == 0,
      x = along ? a + 3 : e.x0 + t * s,
      z = along ? e.z0 + t * c : o + 3;
    if (!(Math.hypot(x - a, z - o) < 5.6)) {
      i.items.push({
        type: 'bench',
        x: x,
        y: 0.18,
        z: z,
        yaw: along ? -Math.PI / 2 : 0,
      });
    }
  }
  i.parks.push({
    x0: e.x0,
    z0: e.z0,
    x1: e.x1,
    z1: e.z1,
    cx: a,
    cz: o,
  });
}
function plaza(e, t, n, r, i) {
  n.get((e.x0 + e.x1) / 2, (e.z0 + e.z1) / 2, 'pavers').hrect(e.x0, e.z0, e.x1, e.z1, 0.16999999999999998);
  let a = e.x1 - e.x0,
    o = e.z1 - e.z0;
  for (let i2 = 0; i2 < 6; i2++) {
    i.palms.push({
      x: e.x0 + 3 + t() * (a - 6),
      y: BASE,
      z: e.z0 + 3 + t() * (o - 6),
      h: t.range(8, 12),
      s: t(),
    });
  }
  for (let i2 = 0; i2 < 6; i2++) {
    i.items.push({
      type: 'bench',
      x: e.x0 + 3 + t() * (a - 6),
      y: 0.18,
      z: e.z0 + 3 + t() * (o - 6),
      yaw: (t.int(0, 3) * Math.PI) / 2,
    });
  }
  i.fountains.push({
    x: (e.x0 + e.x1) / 2,
    z: (e.z0 + e.z1) / 2,
    y: 0.19,
    r: 3,
  });
  r.push({
    x: (e.x0 + e.x1) / 2,
    y: 0.4,
    z: (e.z0 + e.z1) / 2,
    hx: 2.97,
    hy: 0.4,
    hz: 2.97,
    kind: 'prop',
    cyl: true,
  });
}
function parking(L, r, cb, colliders, props) {
  (props.parkLots ||= []).push(L);
  cb.get((L.x0 + L.x1) / 2, (L.z0 + L.z1) / 2, 'road').hrect(L.x0, L.z0, L.x1, L.z1, BASE + 0.02);
  const W = L.x1 - L.x0, D = L.z1 - L.z0;
  const along = W > D;
  const rows = Math.floor((along ? D : W) / 16);
  for (let k = 0; k < rows; k++) {
    const c = (along ? L.z0 : L.x0) + 8 + k * 16;
    const n = Math.floor((along ? W : D) / 2.8);
    for (let i = 0; i < n; i++) {
      const a = (along ? L.x0 : L.z0) + 1.4 + i * 2.8;
      const p = cb.get(along ? a : c, along ? c : a, 'paint');
      const [x0, z0, x1, z1] = along ? [a - 1.4, c - 5.2, a - 1.3, c - 0.2] : [c - 5.2, a - 1.4, c - 0.2, a - 1.3], y = BASE + 0.035; p.quad([x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0], PAINT_UV, [0.62, 0.62, 0.59]);
      if (r() < 0.55) props.parkedCars.push({ x: along ? a : c - 2.7, z: along ? c - 2.7 : a, yaw: along ? (r() < 0.5 ? 0 : Math.PI) : (r() < 0.5 ? Math.PI / 2 : -Math.PI / 2), lot: true });
    }
  }
}
function gas(L, r, cb, colliders, props, K) {
  cb.get((L.x0 + L.x1) / 2, (L.z0 + L.z1) / 2, 'concrete').hrect(L.x0, L.z0, L.x1, L.z1, BASE + 0.02);
  (props.gasLots ||= []).push(L);
  const cx = (L.x0 + L.x1) / 2, cz = (L.z0 + L.z1) / 2, cw = Math.min(22, L.x1 - L.x0 - 6), cd = Math.min(12, L.z1 - L.z0 - 14), top = BASE + 5.6;
  cb.get(cx, cz, 'white').box(cx, top, cz, cw, 0.9, cd, null, false); K.ring({ x0: cx - cw / 2, x1: cx + cw / 2, z0: cz - cd / 2, z1: cz + cd / 2 }, 0.05, 0, top - 0.2, top + 0.2, [0.85, 0.12, 0.1]);
  props.canopies.push({ x: cx, z: cz, y: top - 0.46, w: cw - 0.6, d: cd - 0.6 });
  for (const [ox, oz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { const px = cx + ox * (cw / 2 - 1.2), pz = cz + oz * (cd / 2 - 1.2); cb.get(px, pz, 'white').box(px, (BASE + top) / 2, pz, 0.5, top - BASE, 0.5); colliders.push({ x: px, y: top / 2, z: pz, hx: 0.25, hy: top / 2, hz: 0.25, kind: 'prop' }); }
  for (let i = -1; i <= 1; i += 2) for (let j = -1; j <= 1; j += 2) { const px = cx + i * cw * 0.22, pz = cz + j * cd * 0.12; K.box(px, BASE + 0.1, pz, 1.6, 0.2, 1.1, [0.7, 0.7, 0.68]); K.box(px, BASE + 1, pz, 0.9, 1.6, 0.55, [0.9, 0.9, 0.9]); K.box(px, BASE + 1.45, pz, 0.7, 0.4, 0.6, [0.1, 0.12, 0.14], 0); K.box(px, BASE + 1.95, pz, 0.95, 0.35, 0.6, [0.85, 0.12, 0.1]); colliders.push({ x: px, y: 1, z: pz, hx: 0.45, hy: 1, hz: 0.3, kind: 'prop' }); }
  const q = { x0: cx - 9, x1: cx + 9, z0: L.z1 - 9, z1: L.z1 - 1 }, o = { col: [0.93, 0.93, 0.9], trim: WHITE, wall: WALL.stucco, seed: 0.5, age: 3, st: ST.BLANK, bH: BASE + 4.6, floors: 1, district: 'havana', sky: 5 }; // the shop at the back
  for (const s of 'sew') { const F = side(q, s); K.skin.wall(F, 0, F.w, BASE, BASE + 4.6, o); } { const F = side(q, 'n'); shop(K, F, 0, F.w, { ...o, awn: 0 }, r, 5); K.skin.wall(F, 0, F.w, 4.24, BASE + 4.6, o); }
  roofCap(cb, rectPts(q), BASE + 4.6, 0.6); K.solid(q.x0, q.z0, q.x1, q.z1, 0, 4.6); K.roofStuff(q, BASE + 4, r, 0.5);
  const P = side({ x0: L.x0 + 1, x1: L.x0 + 4, z0: L.z0 + 2, z1: L.z0 + 2.3 }, 'n'), g = SIGNS.hotel.find((s) => s[4] === 'GAS'); K.box(L.x0 + 2.5, 3.1, L.z0 + 2.15, 0.3, 6, 0.24, [0.6, 0.6, 0.62]); K.box(L.x0 + 2.5, 6.9, L.z0 + 2.15, 3.2, 1.5, 0.3, [0.85, 0.12, 0.1]); for (const s of ['n', 's']) { const G = side({ x0: L.x0 + 0.9, x1: L.x0 + 4.1, z0: L.z0 + 2, z1: L.z0 + 2.3 }, s); K.sg.flat(G, 0.1, 3.1, -0.02, 6.48, 7.32, g, 1); } void P;
}
