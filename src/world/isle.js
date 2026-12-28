// The plan of Isla Brava, the land west of the docks: roads, bridge over the canal, where lamps and trees stand, and the outlines the maps
// draw. Only numbers, no meshes: the features under features/west build on it, and the town's own systems (traffic, police, route on the map,
// light bake, trees) read it too. Metres, +x east, -z north.
import { MAP, WEST, CROSS } from './citygen.js';

const Y = WEST.y, QUAY = 0.162; // heights of the land and of the road on the quay
export const RD = 6; // half width of a road there
// the terminal and its apron, the race circuit, the funfair, the block between the roads
export const T2 = { x0: -1400, x1: -1120, z0: 108, z1: 148, ax0: -1436, ax1: -1084, az0: -57, gates: [-1362, -1310, -1258, -1206, -1154], gz: 82 };
export const TRACK = { x0: -1604, x1: -1016, z0: 240, z1: 586, w: 13, start: -1330, line: [[-1484, 300.6], [-1450, 300], [-1300, 300], [-1150, 300], [-1112, 301], [-1062, 318], [-1040, 365], [-1062, 410], [-1120, 428], [-1180, 415], [-1235, 385], [-1290, 372], [-1340, 395], [-1350, 440], [-1310, 478], [-1240, 490], [-1150, 486], [-1085, 500], [-1062, 535], [-1095, 565], [-1165, 572], [-1290, 571.5], [-1420, 570], [-1500, 562], [-1556, 530], [-1570, 470], [-1545, 420], [-1560, 365], [-1540, 315]] };
export const FUN = { x0: -1012, x1: -878, z0: 236, z1: 586, px0: -956, px1: -936 };
export const STALLS = { w: [272, 283, 312, 368, 379, 390, 470, 481, 548], e: [272, 283, 294, 349, 362, 490] }; // along the mile of the funfair: west side, east side
export const POTS = [[-1396, 146], [-1364, 146.6], [-1322, 146.6], [-1276, 146.6], [-1244, 146.6], [-1198, 146.6], [-1156, 146.6], [-1124, 146], [-1396, 112], [-1124, 112], [-1270, 122.6], [-1250, 122.6]]; // big plants in the hall of the airport
// flower beds: in the garden (edged with stone) and along the mile of the funfair (in troughs). planting.js fills them, land.js and funland2.js build the edges
export const BEDS = [[-1110, 170.4, -1100, 171.6], [-1092, 170.4, -1082, 171.6], [-1158, 189, -1118, 190.2], [-1158, 195.8, -1118, 197], [-1076, 189, -1032, 190.2], [-1076, 195.8, -1032, 197]].map(([x0, z0, x1, z1]) => ({ x0, z0, x1, z1, y: 0.14 }));
{ const bed = (x, z) => BEDS.push({ x0: x - 0.62, x1: x + 0.62, z0: z - 2.35, z1: z + 2.35, y: 0.38, trough: 1 }), off = (l, z, d) => l.every((s) => Math.abs(s - z) > d); for (let z = 262; z < 560; z += 11) { if (off(STALLS.w, z, 6.2) && off([377, 338, 430], z, 9) && off([477, 288], z, 7) && (z < 492 || z > 540)) bed(FUN.px0 - 1.3, z); if (off(STALLS.e, z, 6.2) && (z < 316 || z > 338) && (z < 498 || z > 562)) bed(FUN.px1 + 1.3, z); } }
export const BLOCK = { x0: -1449, x1: -898, z0: 166, z1: 219 };
export const LOT2 = { x0: -1400, x1: -1176, z0: 172, z1: 217 }; // car park of the terminal
export const EXOTIC = { x0: -1024, x1: -906, z0: 172, z1: 217 }; // sports car hire

// ---------- the road over the canal ----------
const L = CROSS.x1 - CROSS.x0, H = 3.5;
export function deckY(x) { // height of the road surface between the quay and the island
  if (x >= CROSS.x1) return x > -746 ? Math.max(0, Math.min(1, (-744.5 - x) / 1.5)) * QUAY : QUAY; if (x <= CROSS.x0) return Y; const t = (CROSS.x1 - x) / L, s = Math.sin(Math.PI * t); return QUAY + (Y - QUAY) * t + H * s * s;
}
export const deckSlope = (x) => (deckY(x + 0.5) - deckY(x - 0.5)); // rise per metre towards +x
export const onDeck = (x, z, m = 0) => x < CROSS.x1 + m && x > CROSS.x0 - m && Math.abs(z - CROSS.z) < CROSS.half + m;
// height of any road west of Dockside Road, for cars that are moved along their lane
export const roadY = (x, z) => (x > -744.5 ? 0 : Math.abs(z - CROSS.z) < 9 && x > CROSS.x0 ? deckY(x) : x < CROSS.x0 ? Y : 0);

// ---------- road net ----------
const road = (axis, pos, a0, a1, name) => ({ axis, pos, a0, a1, name, type: 'street', half: RD, outer: RD + 3.5, isle: true, id: 'i' + axis + pos });
const A = road('x', 160, -1455, -740, 'Isla Way'), B = road('z', -1455, 160, 225, 'Paddock Road'), C = road('x', 225, -1455, -892, 'Funland Road'), D = road('z', -892, 160, 225, 'Canal Road');
export const ROADS = [A, B, C, D];
// add the island to the road net of the town. Called once, after the town is built: nothing is drawn for these roads by the town's builders
export function joinIsle(city) {
  if (city.isle) return; const at = (x, z, xr, zr) => { const n = { id: city.nodes.length, x, z, xr, zr, signal: false, hx: RD, hz: RD, phase: 0, isle: true }; city.nodes.push(n); return n; };
  const way = city.zr.find((r) => r.pos === 160), gate = city.nodes.find((n) => n.x === MAP.x0 + 60 && n.z === 160) || city.nodes.find((n) => n.zr === way && n.xr === city.xr[0]);
  const a = at(-892, 160, D, way), b = at(-1455, 160, B, way), c = at(-1455, 225, B, C), d = at(-892, 225, D, C), seg = (rd, n0, n1, a0, a1) => city.segments.push({ rd, n0, n1, a0, a1, isle: true });
  seg(A, a, gate, a.x + RD + 4, gate.x - gate.hx - 7); seg(A, b, a, b.x + RD + 4, a.x - RD - 4); seg(B, b, c, b.z + RD + 4, c.z - RD - 4); seg(C, c, d, c.x + RD + 4, d.x - RD - 4); seg(D, a, d, a.z + RD + 4, d.z - RD - 4);
  city.xr.push(B, D); city.zr.push(C); city.roads.push(...ROADS); city.isle = { nodes: [a, b, c, d], gate };
}

// ---------- lamps and trees ----------
export const LAMPS = []; { const put = (x, z, yaw, h = 8.6) => LAMPS.push({ x, z, yaw, h, isle: true }), S = 0, N = Math.PI, E = Math.PI / 2, W = -E; // yaw = where the arm points
  for (let x = -1440; x < -905; x += 36) { if (x < -1412 || x > -1108) put(x, 153, S); put(x + 18, 167, N); } // (the canopy of the terminal has its own lights)
  for (let x = -1430; x < -905; x += 36) { put(x, 217.8, S); if ((x > -1010 || x < -1300) && Math.abs(x + 18 + 946) > 14) put(x + 18, 232.4, N); }
  for (const z of [180, 205]) { put(-1447.6, z, W); put(-899.2, z, E); put(-884.8, z - 12, W); } put(-899.2, 136, E); put(-884.8, 126, W);
  for (const x of [-752, -776]) put(x, 152.8, S);
}
const h2 = (x, z) => { const v = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453; return v - Math.floor(v); };
// trees: [x, z, kind, height]; royal palms along the roads, coconut palms at the water and in the funfair, shade trees in the gardens
export function trees(rich) {
  const T = [], put = (x, z, kind, h = 10) => { if (!LAMPS.some((l) => Math.abs(l.x - x) + Math.abs(l.z - z) < 2.6)) T.push({ x, z, kind, h: h * (0.88 + 0.24 * h2(x, z)) }); }, k = rich ? 1 : 2;
  for (let x = -1431; x < -905; x += 12 * k) { if (x > -1112 || x < -1408) put(x, 150.6, 'royal', 11); if (Math.abs(x + 1170) > 9) put(x + 6, 168.2, 'royal', 11); }
  for (let x = -1290; x < -1020; x += 13 * k) put(x, 234.6, 'royal', 10);
  for (let x = -1158; x < -1034; x += 15 * k) for (const z of [178, 192, 207]) if (Math.hypot(x + 1096, z - 193) > 19) put(x + 5 * h2(x, z), z + 4 * h2(z, x), h2(x + 3, z) < 0.4 ? 'coco1' : h2(x + 3, z) < 0.7 ? 'oak' : 'flame', 9);
  for (let x = -1389; x < -1180; x += 22.4 * k) for (const z of [190.2, 209.5]) put(x, z, 'sabal', 6);
  for (let z = 262; z < 560; z += 9 * k) { if (STALLS.w.every((s) => Math.abs(s - z) > 4.4) && (z < 322 || z > 356)) put(FUN.px0 - 1.4, z, 'coco2', 9); if (STALLS.e.every((s) => Math.abs(s - z) > 4.4) && (z < 316 || z > 338) && z > 262) put(FUN.px1 + 1.4, z, 'coco1', 9); }
  for (let z = 128; z < 226; z += 11 * k) put(-877.5, z > 150 && z < 170 ? 174 : z, 'coco2', 9);
  for (let z = 180; z < 225; z += 13 * k) for (const x of [-1476, -1500, -1530, -1565]) put(x + 9 * h2(x, z), z + 7 * h2(z, x), h2(x, z) < 0.5 ? 'coco1' : 'almond', 9);
  for (let x = -1590; x < -1450; x += 17 * k) put(x, 134 + 9 * h2(x, 1), h2(x, 2) < 0.5 ? 'sabal' : 'oak', 8);
  for (let x = -1600; x < -1480; x += 14 * k) put(x, 252 + 14 * h2(x, 5), h2(x, 6) < 0.6 ? 'coco2' : 'flame', 9);
  for (let i = 0; i < 420; i += k) { const x = -1590 + 560 * h2(i, 7), z = 262 + 318 * h2(i, 9); if ((x < -1366 && x > -1556 && z > 352 && z < 536) || (z < 296 && x > -1505)) continue; const t = trackAt(x, z); if (t.d < 24 || h2(i, 3) < 0.72) continue; put(x, z, h2(i, 4) < 0.35 ? 'oak' : h2(i, 4) < 0.55 ? 'almond' : h2(i, 4) < 0.75 ? 'coco1' : 'sabal', 8); }
  for (let x = -1100; x < -910; x += 15 * k) put(x, 128 + 12 * h2(x, 3), h2(x, 4) < 0.5 ? 'flame' : 'royal', 9);
  return T;
}
export { Y as ISLE_Y };

// ---------- the race track as a line: points every 3 m from the start line on, clockwise. yaw = driving direction, k = curvature (+ = to the left),
// ox/oz = the fast line through the bends (inside +-4.4 m of the middle), v = how fast a good car can go there ----------
let path = null;
export function trackPath() {
  if (path) return path; const P = TRACK.line, n = P.length, at = (i) => P[((i % n) + n) % n], raw = [];
  for (let i = 0; i < n; i++) { const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)], T = [0]; for (const [p, q] of [[a, b], [b, c], [c, d]]) T.push(T[T.length - 1] + Math.hypot(q[0] - p[0], q[1] - p[1]) ** 0.5); for (let j = 0; j < 60; j++) { const t = T[1] + ((T[2] - T[1]) * j) / 60, L = (p, q, u, v) => [0, 1].map((k) => ((v - t) * p[k] + (t - u) * q[k]) / (v - u)), A = L(a, b, T[0], T[1]), B = L(b, c, T[1], T[2]), C = L(c, d, T[2], T[3]), D = L(A, B, T[0], T[2]), E = L(B, C, T[1], T[3]); raw.push(L(D, E, T[1], T[2])); } }
  // even steps, first point on the start line
  const S = [0]; for (let i = 1; i <= raw.length; i++) { const a = raw[i - 1], b = raw[i % raw.length]; S.push(S[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1])); } const len = S[raw.length], N = Math.round(len / 3), ds = len / N; let s0 = 0; for (let i = 0; i < raw.length; i++) if (raw[i][1] < 302 && raw[i][0] <= TRACK.start && raw[(i + 1) % raw.length][0] > TRACK.start) s0 = S[i] + TRACK.start - raw[i][0];
  const X = [], Z = []; let j = 0; for (let i = 0; i < N; i++) { const s = (s0 + i * ds) % len; if (i && s < ds) j = 0; while (S[j + 1] < s) j++; const f = (s - S[j]) / (S[j + 1] - S[j]), a = raw[j], b = raw[(j + 1) % raw.length]; X.push(a[0] + (b[0] - a[0]) * f); Z.push(a[1] + (b[1] - a[1]) * f); }
  const w = (i) => (i + N) % N, yaw = X.map((_, i) => Math.atan2(X[w(i + 1)] - X[w(i - 1)], Z[w(i + 1)] - Z[w(i - 1)])), turn = (a, b) => { let d = b - a; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return d; }, k = yaw.map((_, i) => turn(yaw[w(i - 3)], yaw[w(i + 3)]) / (6 * ds));
  const o = new Float64Array(N), gx = (i) => X[i] + Math.cos(yaw[i]) * o[i], gz = (i) => Z[i] - Math.sin(yaw[i]) * o[i]; // + = left
  for (let r = 0; r < 900; r++) for (const st of r < 500 ? [9] : [3]) for (let i = 0; i < N; i++) { const a = w(i - st), b = w(i + st), mx = (gx(a) + gx(b)) / 2 - gx(i), mz = (gz(a) + gz(b)) / 2 - gz(i); o[i] = Math.max(-4.4, Math.min(4.4, o[i] + (mx * Math.cos(yaw[i]) - mz * Math.sin(yaw[i])) * 0.5)); }
  const ox = X.map((_, i) => gx(i)), oz = X.map((_, i) => gz(i)), ly = ox.map((_, i) => Math.atan2(ox[w(i + 2)] - ox[w(i - 2)], oz[w(i + 2)] - oz[w(i - 2)])), lk = ly.map((_, i) => turn(ly[w(i - 3)], ly[w(i + 3)]) / (6 * ds)), v = lk.map((q) => Math.min(62, Math.sqrt(8.6 / Math.max(1e-4, Math.abs(q)))));
  for (let r = 0; r < 2; r++) for (let i = N - 1; i >= 0; i--) v[i] = Math.min(v[i], Math.sqrt(v[w(i + 1)] ** 2 + 2 * 6.2 * ds)); // time to brake
  return (path = { N, ds, len, x: X, z: Z, yaw, k, o, ox, oz, v });
}
// nearest point of the track: search around the last one if it is known
export function trackAt(x, z, hint) {
  const T = trackPath(); let b = -1, bd = 1e9; const go = (i) => { const j = ((i % T.N) + T.N) % T.N, d = (T.x[j] - x) ** 2 + (T.z[j] - z) ** 2; if (d < bd) { bd = d; b = j; } }; if (hint === undefined) for (let i = 0; i < T.N; i += 2) go(i); else for (let i = -14; i <= 22; i++) go(hint + i);
  return { i: b, d: Math.sqrt(bd), side: (x - T.x[b]) * Math.cos(T.yaw[b]) - (z - T.z[b]) * Math.sin(T.yaw[b]) };
}
// side jobs on the island, for the list in missions2.js
export const HOTLAP = { x: -1452, z: 286.5 }, GRID = { x: -1366, z: 286.5 };
export function hotLapRoute() { const T = trackPath(), n = 13, l = []; for (let i = 1; i <= n; i++) { const j = Math.round((i * T.N) / n) % T.N; l.push([T.x[j], T.z[j]]); } return l; }

// what a wheel rolls on west of the docks (chase.js asks, carphysics.js uses it)
export const PADDOCK = { x0: -1500, x1: -1272, z0: 256, z1: 292.4 };
const HARD = [[T2.ax0, T2.az0, T2.ax1, 154], [-1424, 108, -1412, 154], [LOT2.x0, 169, LOT2.x1, 219], [-1176, 166, -1164, 219], [EXOTIC.x0, 166, EXOTIC.x1, 217], [-898, 100, -886, 154], [-1461, 231, -1449, 258], [PADDOCK.x0, PADDOCK.z0, PADDOCK.x1, 296], [-1272, 286, -1112, 296], [FUN.px0 - 6, 231, FUN.px1 + 6, FUN.z1 - 8], [FUN.x0 + 4, 236, FUN.x1 - 4, 262], [-992, 362, FUN.px0, 394], [-990, 466, FUN.px0, 489], [-1610 + 90, -127, -900, -97]];
export function surfaceWest(x, z) {
  if (z < 118 && ((Math.abs(z + 120) < 25 && x < -868) || Math.abs(z + 80) < 7 || (Math.abs(z + 66) < 9.5 && x > -1510) || (x > -1004 && z > -70 && z < 112))) return 'hard'; if (x > -872 && Math.abs(z - 160) < 8) return 'road';
  if (z > TRACK.z0 && x < TRACK.x1 + 4 && trackAt(x, z).d < 7.4) return 'road'; for (const r of HARD) if (x > r[0] && x < r[2] && z > r[1] && z < r[3]) return 'hard'; return z > 121 && (x < WEST.x0 - 1 || x > WEST.x1 + 1 || z > WEST.z1 + 1) ? 'sand' : 'grass';
}
