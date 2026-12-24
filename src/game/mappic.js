// The picture under the maps: the whole country seen from above, painted once in square pieces and kept while it is needed.
// Two sizes: 0.6 pixels per metre for the overview, 2.4 for the small map and for looking closely. Everything comes from the layout of the world
// (streets, footprints and heights of buildings, trees, pools, sea bed), nothing is loaded. One piece costs a few milliseconds.
import { MAP, WEST, BASE, LANE, districtOf } from '../world/citygen.js';
import * as FT from '../world/fort.js';
import { bed } from '../world/shore.js';
import { BRIDGE } from '../world/farmap.js';
import { T2, TRACK, FUN, LOT2, EXOTIC, PADDOCK, STALLS, trackPath } from '../world/isle.js';
import { coaster } from '../world/coaster.js';
import { HWX } from '../core/hooks.js';
import { hwPh } from '../core/vendor-hooks.js';

const TAU = Math.PI * 2, hex = (s) => [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16)), mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t), css = (c) => `rgb(${c.map((v) => Math.round(Math.max(0, Math.min(255, v)))).join(',')})`;
export const K = { sea: '#17496b', street: '#cdd2df', avenue: '#fff1c9', casing: '#30343f', walk: '#878c9c', lot: '#666b7b', grass: '#5f8f58', park: '#4f8f52', path: '#cdbb93', plaza: '#a7a295', tar: '#565b68', sand: '#e2ca96', pool: '#5fd0ec', deck: '#a58058', field: '#6f9a5c' };
const DEPTH = [[0, '#63c5c8'], [0.8, '#46a9bb'], [2.2, '#2f83a4'], [6, '#1f6088'], [16, '#17496b']].map(([d, c]) => [d, hex(c)]), SAND = hex(K.sand), WET = hex('#bfa677');
const TONE = { deco: ['#c98f92', '#f0c2b8'], collins: ['#9f8fb4', '#cdbfe0'], downtown: ['#7484a3', '#c3d2ec'], midtown: ['#8b8e9b', '#c9ccd8'], residential: ['#b0725a', '#d99a7c'], park: ['#8c8a78', '#bdb99f'], havana: ['#bb8558', '#e6b884'] };
const LEVEL = [{ m: 640, k: 0.6, step: 20 }, { m: 160, k: 2.4, step: 8 }];

export class MapPicture {
  constructor(g) { this.g = g; this.tiles = [new Map(), new Map()]; this.tick = 0; this.cap = hwPh() ? 14 : 42; this.build = new Map(); this.trees = new Map(); this.ready = 0; }
  // buildings and trees sorted into squares of 160 m
  sort() {
    const g = this.g, W = g.world, put = (M, x0, x1, z0, z1, o) => { for (let i = Math.floor(x0 / 160); i <= Math.floor(x1 / 160); i++) for (let j = Math.floor(z0 / 160); j <= Math.floor(z1 / 160); j++) { const k = i * 1000 + j; if (!M.has(k)) M.set(k, []); M.get(k).push(o); } };
    const L = []; for (const c of W.colliders || []) { if (c.kind !== 'building' || c.hx < 0.7 || c.hz < 0.7) continue; const top = c.y + c.hy; if (top < 2.2) continue; L.push({ x: c.x, z: c.z, w: c.hx, d: c.hz, yaw: c.yaw || 0, top, low: c.y - c.hy }); } L.sort((a, b) => a.top - b.top); for (const b of L) { const r = b.yaw ? Math.hypot(b.w, b.d) : 0, s = Math.min(9, b.top * 0.12); put(this.build, b.x - (r || b.w), b.x + (r || b.w) + s, b.z - (r || b.d), b.z + (r || b.d) + s, b); }
    for (const p of (W.P && W.P.palms) || []) { const r = Math.min(4.2, (p.crown || 2.6) * 0.8); put(this.trees, p.x - r, p.x + r, p.z - r, p.z + r, { x: p.x, z: p.z, r, c: p.kind === 'flame' ? '#b8673a' : p.kind === 'oak' || p.kind === 'almond' ? '#3c7440' : '#4c8f55' }); } this.ready = 1;
  }
  near(M, x0, z0, m) { const o = new Set(); for (let i = Math.floor(x0 / 160); i <= Math.floor((x0 + m) / 160); i++) for (let j = Math.floor(z0 / 160); j <= Math.floor((z0 + m) / 160); j++) for (const q of M.get(i * 1000 + j) || []) o.add(q); return o; }

  paint(l, i, j) {
    const L = LEVEL[l], n = Math.round(L.m * L.k), c = document.createElement('canvas'), q = c.getContext('2d'), x0 = i * L.m, z0 = j * L.m, x1 = x0 + L.m, z1 = z0 + L.m, k = L.k, g = this.g, city = g.city, fine = l === 1; c.width = c.height = n; if (!this.ready) this.sort();
    q.scale(k, k); q.translate(-x0, -z0); const vis = (a, b, d, e, p = 0) => a < x1 + p && d > x0 - p && b < z1 + p && e > z0 - p, R = (a, b, d, e, f) => { if (!vis(a, b, d, e)) return; q.fillStyle = f; q.fillRect(a, b, d - a, e - b); }, disc = (x, z, r, f) => { if (!vis(x - r, z - r, x + r, z + r)) return; q.beginPath(); q.arc(x, z, r, 0, TAU); q.fillStyle = f; q.fill(); }, line = (p, w, f, close, dash) => { q.beginPath(); p.forEach(([a, b], t) => (t ? q.lineTo(a, b) : q.moveTo(a, b))); if (close) q.closePath(); q.lineWidth = w; q.strokeStyle = f; q.lineJoin = q.lineCap = 'round'; if (dash) { q.setLineDash(dash); q.lineCap = 'butt'; } q.stroke(); q.setLineDash([]); };
    // sea and beaches from the shape of the sea bed
    { const s = L.step, m = Math.ceil(L.m / s) + 3, im = new ImageData(m, m); for (let b = 0; b < m; b++) for (let a = 0; a < m; a++) { const h = bed(x0 + (a - 1) * s, z0 + (b - 1) * s); let o; if (h > -0.62) o = mix(WET, SAND, Math.max(0, Math.min(1, (h + 0.5) / 0.35))); else { const d = -0.65 - h; o = DEPTH[DEPTH.length - 1][1]; for (let t = 1; t < DEPTH.length; t++) if (d < DEPTH[t][0]) { o = mix(DEPTH[t - 1][1], DEPTH[t][1], Math.max(0, (d - DEPTH[t - 1][0]) / (DEPTH[t][0] - DEPTH[t - 1][0]))); break; } } const e = (b * m + a) * 4; im.data[e] = o[0]; im.data[e + 1] = o[1]; im.data[e + 2] = o[2]; im.data[e + 3] = 255; } const t = document.createElement('canvas'); t.width = t.height = m; t.getContext('2d').putImageData(im, 0, 0); q.imageSmoothingEnabled = true; q.imageSmoothingQuality = 'high'; q.drawImage(t, x0 - 1.5 * s, z0 - 1.5 * s, m * s, m * s); }
    // ---- town
    if (vis(MAP.x0, MAP.z0 - 60, MAP.shoreX, MAP.z1 + 60)) {
      R(MAP.x0, MAP.z0, MAP.beachX0, MAP.z1, '#7a7f8d'); R(MAP.x0, MAP.z0, -746, MAP.z1, '#8b8478'); if (city.promenade) R(city.promenade.x0 - 4.6, MAP.z0, city.promenade.x1, MAP.z1, '#d9c3a2');
      for (const b of city.blocks) if (vis(b.x0, b.z0, b.x1, b.z1)) R(b.x0, b.z0, b.x1, b.z1, b.district === 'park' ? K.park : K.walk);
      const lot = { house: K.grass, park: K.park, plaza: K.plaza, parking: K.tar, gas: K.tar, tower: '#737a8b' }; for (const t of city.lots) if (vis(t.x0, t.z0, t.x1, t.z1)) R(t.x0 + 0.6, t.z0 + 0.6, t.x1 - 0.6, t.z1 - 0.6, lot[t.type] || K.lot);
      for (const p of (g.world.P && g.world.P.pools) || []) { R(p.x0 - 1, p.z0 - 1, p.x1 + 1, p.z1 + 1, '#e9e2d2'); R(p.x0, p.z0, p.x1, p.z1, K.pool); }
    }
    this.west({ q, R, disc, line, vis, fine, k });
    // ---- long bridge, landing stages, pier
    line([[BRIDGE.ax, BRIDGE.az], [BRIDGE.bx, BRIDGE.bz]], BRIDGE.w + 3, K.casing); line([[BRIDGE.ax, BRIDGE.az], [BRIDGE.bx, BRIDGE.bz]], BRIDGE.w, '#a9adba'); const B = HWX.boat && HWX.boat.sys; for (const d of (B && B.rects) || []) if (!d.land) { R(d.x0 + 0.8, d.z0 + 0.8, d.x1 + 0.8, d.z1 + 0.8, 'rgba(8,24,40,.35)'); R(d.x0, d.z0, d.x1, d.z1, K.deck); }
    // ---- roads
    const fat = Math.max(0, 1.6 / k - 5) * 0.5, road = (r, e, f) => { const h = r.half + e + fat; if (r.axis === 'z') R(r.pos - h, r.a0 - (r.isle ? h : e), r.pos + h, r.a1 + (r.isle ? h : e), f); else R(r.a0 - (r.isle ? h : 6 + e), r.pos - h, r.a1 + (r.isle ? 6 : 6 + e), r.pos + h, f); }, w = fine ? 0.9 : 1.6; for (const r of city.roads) road(r, w, K.casing); for (const [a, b, d, e] of [[-824, -86, -740, -74], [-824, -86, -812, 112], [-898, 100, -886, 160]]) R(a - w, b - w, d + w, e + w, K.casing);
    for (const t of ['street', 'drive', 'avenue']) for (const r of city.roads) if (r.type === t) road(r, 0, t === 'avenue' ? K.avenue : K.street); for (const [a, b, d, e] of [[-824, -86, -740, -74], [-824, -86, -812, 112], [-898, 100, -886, 162]]) R(a, b, d, e, K.street); if (fine) { for (const m of city.medians || []) R(m.x0, m.z0, m.x1, m.z1, '#7aa568'); for (const r of city.roads) if (r.type !== 'avenue') r.axis === 'z' ? line([[r.pos, r.a0], [r.pos, r.a1]], 0.5, '#a88f3a', 0, [4, 5]) : line([[r.a0, r.pos], [r.a1, r.pos]], 0.5, '#a88f3a', 0, [4, 5]); }
    // ---- trees, then buildings with their shadows (tall ones throw longer ones and are lighter)
    const T = this.near(this.trees, x0, z0, L.m); if (fine) for (const t of T) { disc(t.x + 0.7, t.z + 0.9, t.r, 'rgba(20,28,30,.28)'); disc(t.x, t.z, t.r, t.c); } else { q.fillStyle = 'rgba(62,122,72,.75)'; for (const t of T) q.fillRect(t.x - t.r, t.z - t.r, t.r * 2, t.r * 2); }
    const H = [...this.near(this.build, x0, z0, L.m)].sort((a, b) => a.top - b.top), box = (b, o, f) => { q.fillStyle = f; if (!b.yaw) return q.fillRect(b.x - b.w + o, b.z - b.d + o, b.w * 2, b.d * 2); q.save(); q.translate(b.x + o, b.z + o); q.rotate(-b.yaw); q.fillRect(-b.w, -b.d, b.w * 2, b.d * 2); q.restore(); };
    for (const b of H) if (b.low < 6) box(b, Math.min(8, 0.6 + b.top * 0.1), 'rgba(16,18,34,.3)'); for (const b of H) { const t = b.x < -801 ? ['#9aa0ad', '#cfd4de'] : TONE[districtOf(b.x, b.z)] || TONE.midtown, v = Math.min(1, Math.log2(Math.max(3, b.top) / 3) / 5), d = ((Math.sin(b.x * 12.9 + b.z * 4.1) * 43758.5) % 1) * 0.12, col = mix(hex(t[0]), hex(t[1]), v), dock = b.x < -748 && b.x > -801 && b.top < 13; box(b, 0, dock ? ['#a5503c', '#3f6c9c', '#4d8f63', '#c78a3a', '#9a9ca3'][Math.abs(Math.round(b.x * 3 + b.z)) % 5] : css(col.map((x) => x * (1 + d)))); if (fine && b.w > 2.5 && b.d > 2.5) { q.fillStyle = 'rgba(255,255,255,.2)'; if (!b.yaw) { q.fillRect(b.x - b.w, b.z - b.d, b.w * 2, 0.7); q.fillRect(b.x - b.w, b.z - b.d, 0.7, b.d * 2); } } }
    { const h = HWX.west && HWX.west.hq; if (h) { R(-124, 206, -30, 264, '#7f8492'); R(h.x0 + 2, h.z0 + 2, h.x1 + 2.5, h.z1 + 2.5, 'rgba(16,18,34,.3)'); R(h.x0, h.z0, h.x1, h.z1, '#3f66b8'); disc(h.x1 - 13, (h.z0 + h.z1) / 2, 7, '#f0c23c'); disc(h.x1 - 13, (h.z0 + h.z1) / 2, 5.6, '#4a4e59'); } }
    this.above({ R, disc, line, vis, fine }); return c;
  }
  // Fort Brava
  fort({ R, disc, line, fine }) {
    const F = FT.FORT, S = FT.STRIP, A = FT.APRON, con = '#a5a8ae', road = '#626774', box = (x0, z0, x1, z1, c) => { R(x0 + 2, z0 + 2, x1 + 2.5, z1 + 2.5, 'rgba(16,18,34,.3)'); R(x0, z0, x1, z1, c); }; R(BASE.x0, BASE.z0, BASE.x1, BASE.z1, '#7d8f5c'); R(LANE.x0, LANE.z0, LANE.x1, LANE.z1, '#74a060');
    R(A.x0, A.z0, A.x1, A.z1, con); R(S.x0, S.z - S.w / 2, S.x1, S.z + S.w / 2, '#4a4e59'); for (const x of FT.LINKS) R(x - 10, S.z + S.w / 2, x + 10, A.z0, '#4a4e59'); for (let x = S.x0 + 34; x < S.x1 - 34; x += 44) R(x, S.z - 0.8, x + 26, S.z + 0.8, '#f2f2ee');
    R(FT.ROADS.x[2], FT.ROADS.main - 5, -813, FT.ROADS.main + 5, road); R(-823, FT.ROADS.main, -813, -86, road); R(FT.ROADS.x[2], FT.ROADS.mid - 5, FT.ROADS.x[0], FT.ROADS.mid + 5, road); for (const x of FT.ROADS.x) R(x - 5, A.z1, x + 5, FT.ROADS.main, road);
    const P = FT.PARADE; R(P.x0, P.z0, P.x1, P.z1, road); R(FT.POOL.x0, FT.POOL.z0, FT.POOL.x1, FT.POOL.z1, con); R(FT.PARK.x0, FT.PARK.z0, FT.PARK.x1, FT.PARK.z1, con); R(FT.FUEL.x0, FT.FUEL.z0, FT.FUEL.x1, FT.FUEL.z1, con);
    const H = FT.HQ; box(H.x0, H.z0, H.x1, H.z1, '#b9ab83'); for (const x of FT.BARRACKS) box(x - 7, FT.BAR.z0, x + 7, FT.BAR.z1, '#8a8f6c'); const M = FT.MESS; box(M.x0, M.z0, M.x1, M.z1, '#8a8f6c'); for (const s of FT.SHEDS) { box(-1386, s.z - 5, -1290, s.z + 6, '#8a8f6c'); box(-1494, s.z - 5, -1412, s.z + 6, '#8a8f6c'); } for (const x of FT.SHELTERS) box(x - 14, FT.SHELTER.z0, x + 14, FT.SHELTER.z1, '#8d8f80');
    for (const [x, z] of FT.PADS) { disc(x, z, 10, '#f0c23c'); disc(x, z, 8.4, con); } for (let i = 0; i < 4; i++) disc(FT.FUEL.x0 + 14 + i * 21, -441, 7.4, '#f2f2ee'); for (const [x, z] of FT.BUNKERS) box(x - 9, z - 8, x + 9, z + 8, '#5f7d45'); disc(FT.DOME.x, FT.DOME.z, 6.6, '#fafbfd'); if (fine) for (const [t, x, z] of FT.STAND) t === 'tank' ? box(x - 4.8, z - 6, x + 4.8, z + 6, '#5b6440') : R(x - 1.2, z - 2.6, x + 1.2, z + 2.6, '#4f573a');
    line([[F.x1, FT.GATE.z - 8], [F.x1, F.z0], [F.x0, F.z0], [F.x0, F.z1], [F.x1, F.z1], [F.x1, FT.GATE.z + 8]], 1.6, '#3d4230'); for (const [x, z] of FT.TOWERS) box(x - 2, z - 2, x + 2, z + 2, '#3d4230');
  }
  // airfield and Isla Brava
  west({ q, R, disc, line, vis, fine }) {
    if (vis(-1640, -640, -800, -200)) this.fort({ R, disc, line, fine });
    if (!vis(-1640, -260, -800, 640)) return; const A = HWX.airport, W = WEST; R(-1610, -230, -800, 120, K.field); R(W.x0, W.z0, W.x1, W.z1, '#74a060');
    if (A && A.runway) { const r = A.runway, t = A.taxiway, P = A.apron; R(r.x0 - 40, -142.5, r.x1 + 30, -97.5, '#4a4e59'); R(t.x0, t.z - 9, t.x1, t.z + 9, '#626774'); for (const c of A.connectors) R(c.x - 9, c.z0, c.x + 9, c.z1, '#626774'); R(P.x0, P.z0, P.x1, P.z1, '#a5a8ae'); R(-922, 52, -824, 112, K.tar); for (let x = r.x0 + 60; x < r.x1 - 60; x += 40) R(x, r.z - 0.9, x + 24, r.z + 0.9, '#f2f2ee'); for (const [x, s] of [[r.x0 + 6, 1], [r.x1 - 6, -1]]) for (let z = -18; z < 19; z += 5) R(Math.min(x, x + s * 26), r.z + z - 1.1, Math.max(x, x + s * 26), r.z + z + 1.1, '#f2f2ee'); for (const p of A.helipads) { disc(p.x, p.z, 7, '#f0c23c'); disc(p.x, p.z, 5.6, '#a5a8ae'); } line([[t.x0 + 8, t.z], [t.x1, t.z]], 0.7, '#f0c23c'); }
    R(T2.ax0, T2.az0, T2.ax1, T2.z0, '#a5a8ae'); if (fine) for (const x of T2.gates) line([[x, -66], [x, 96]], 0.6, '#f0c23c'); R(-1424, 108, -1412, 154, K.street); R(LOT2.x0, 169, LOT2.x1, 219, K.tar); if (fine) for (const [z, h] of [[172.5, 5], [184, 5], [191.4, 5], [203, 5]]) for (let x = LOT2.x0 + 6; x < LOT2.x1 - 6; x += 2.8) R(x, z, x + 0.25, z + h, '#e3e5ea'); R(-1176, 166, -1164, 219, K.street); R(EXOTIC.x0, 166, EXOTIC.x1, 217, '#b7a08a'); disc(-1096, 193, 19, '#d9c3a2'); disc(-1096, 193, 9, K.pool); R(-1160, 191, -1030, 195, '#d9c3a2');
    // circuit
    R(PADDOCK.x0, PADDOCK.z0, PADDOCK.x1, 294, K.tar); R(-1296, 262, -1112, 294, '#9a9da5'); const T = trackPath(), L = T.x.map((x, i) => [x, T.z[i]]).filter((_, i) => i % 2 === 0); line(L, 17, '#e9e9e4', 1); line(L, 13.5, '#454955', 1); if (fine) line(L.map(([x, z], i) => [x + (T.ox[i * 2] - x), z + (T.oz[i * 2] - z)]), 1.6, '#333742', 1); R(TRACK.start - 1.2, 293.5, TRACK.start + 1.2, 306.5, '#fff'); if (fine) { for (const [x0, z0, x1, z1] of [[-1467, 389, -1457, 405], [-1526, 392, -1486, 412], [-1508, 447, -1497, 457]]) R(x0, z0, x1, z1, '#c9a36a'); }
    // funfair
    const p0 = FUN.px0, p1 = FUN.px1; R(p0, 231, p1, FUN.z1 - 8, '#d9c3a2'); for (const [a, b, c, d] of [[FUN.x0 + 6, 240, p0, 262], [p1, 240, FUN.x1 - 8, 262], [-990, 262, p0, 304], [-1000, 322, p0, 356], [-1000, 398, p0, 462], [p1, 318, -915, 336], [-1000, 492, p0, 540], [p1, 500, -890, 560], [-992, 362, p0, 394], [-990, 466, p0, 489]]) R(a, b, c, d, '#d9c3a2'); void q;
  }
  // things that stand over the ground there
  above({ R, disc, line, vis, fine }) {
    if (!vis(-1640, -260, -800, 640)) return; const A = HWX.airport; if (A && A.terminal) { const t = A.terminal; R(t.x0 + 2, t.z0 + 2, t.x1 + 3, t.z1 + 3, 'rgba(16,18,34,.3)'); R(t.x0, t.z0, t.x1, t.z1, '#dfe3ea'); for (const h of A.hangars) { R(h.x - h.w / 2 + 2, 54, h.x + h.w / 2 + 2, 90, 'rgba(16,18,34,.3)'); R(h.x - h.w / 2, 52, h.x + h.w / 2, 88, '#aeb6c4'); } disc(A.tower.x, A.tower.z, 6, '#f0f2f5'); }
    R(T2.x0, 100, T2.x1 + 4, 164, 'rgba(16,18,34,.3)'); R(T2.x0 - 4, 98, T2.x1 + 4, 160, '#eef1f5'); if (fine) for (let x = T2.x0 + 20; x < T2.x1; x += 40) R(x - 1.4, 108, x + 1.4, 150, '#6fa9c4'); for (const x of T2.gates) { if (x === -1258) continue; line([[x, 99], [x, 65]], 4, '#fafbfd'); line([[x - 16, 77], [x, 86], [x + 16, 77]], 2.6, '#fafbfd'); line([[x - 6, 66], [x + 6, 66]], 1.8, x < -1340 || x > -1160 ? '#e0563f' : '#2f93b5'); }
    R(-1440, 266, -1310, 283, '#eef1f5'); disc(-1301, 272, 6.2, '#d85a34'); R(-1285, 262, -1123, 288, '#d9dce2'); if (fine) for (let z = 266; z < 287; z += 3.2) R(-1283, z, -1125, z + 1, '#b84a3c'); R(-1017, 185, -985, 209, '#eef1f5');
    const C = coaster(), pts = C.p.filter((_, i) => i % 6 === 0).map((p) => [p[0], p[2]]); line(pts.map(([x, z]) => [x + 2, z + 2]), 1.8, 'rgba(16,18,34,.3)', 1); line(pts, 3, '#f4b81c', 1); line(pts, 1.4, '#1aa3d8', 1); R(-987, 405, -983, 455, '#ff5fa8'); disc(-986, 338, 5.4, '#ffd34a'); disc(-986, 338, 2.4, '#d8322e'); for (let i = 0; i < 8; i++) if (fine) { const a = (i / 8) * TAU, x = -975 + Math.cos(a) * 5.4, z = 288 + Math.sin(a) * 5.4; if (!i) disc(-975, 288, 9.6, '#ffd34a'); disc(x, z, 2, '#d8322e'); } if (!fine) disc(-975, 288, 9.6, '#d8322e'); const S = ['#d8322e', '#2f7fc4', '#f2b01e', '#2f9a5c', '#a84aa0', '#ee7a22']; STALLS.w.forEach((z, i) => R(FUN.px0 - 5, z - 2.8, FUN.px0 - 1.2, z + 2.8, S[i % 6])); STALLS.e.forEach((z, i) => R(FUN.px1 + 1, z - 2.8, FUN.px1 + 4.4, z + 2.8, S[(i + 2) % 6])); R(-989, 538, -967, 544, '#2f7fc4');
  }

  // draw everything between the corners into q (already in metres). k = pixels per metre on the screen; ms = time for painting new pieces
  draw(q, x0, z0, x1, z1, k, ms = 7) {
    const end = performance.now() + ms; let missing = 0; this.tick++; q.imageSmoothingEnabled = true; const levels = k > 0.95 ? [0, 1] : [0]; // the coarse picture lies under the fine one until that is painted
    for (const l of levels) { const m = LEVEL[l].m, M = this.tiles[l], todo = []; for (let i = Math.floor(x0 / m); i <= Math.floor(x1 / m); i++) for (let j = Math.floor(z0 / m); j <= Math.floor(z1 / m); j++) { const key = i * 1000 + j, t = M.get(key); if (t) { t.used = this.tick; q.drawImage(t.c, i * m, j * m, m + 0.25 / k, m + 0.25 / k); } else todo.push([Math.hypot((i + 0.5) * m - (x0 + x1) / 2, (j + 0.5) * m - (z0 + z1) / 2), i, j, key]); }
      todo.sort((a, b) => a[0] - b[0]); for (const [, i, j, key] of todo) { if (performance.now() > end) { missing++; continue; } const c = this.paint(l, i, j); M.set(key, { c, used: this.tick }); q.drawImage(c, i * m, j * m, m + 0.25 / k, m + 0.25 / k); }
      const cap = l ? this.cap : 40; if (M.size > cap) { const old = [...M.entries()].sort((a, b) => a[1].used - b[1].used); for (const [key, t] of old.slice(0, M.size - cap)) if (t.used !== this.tick) M.delete(key); } }
    return missing;
  }
}
