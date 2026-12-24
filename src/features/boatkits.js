// More boats: an offshore racer, a cabin yacht with a flying bridge and a rigid inflatable, and other colours for the small ones. Built with the tools of
// boats.js (T = BOATKIT). Boat space: +z bow, +x left, y = 0 the water line.
const PI = Math.PI;
const shift = (B, n, dx) => { for (let i = n; i < B.p.length; i += 3) B.p[i] += dx; };
const RACE = [ // offshore racer: hull, second colour, name
  { hull: [0.93, 0.93, 0.92], bottom: [0.05, 0.05, 0.06], boot: [0.93, 0.32, 0.06], stripe: [0.93, 0.32, 0.06], deck: [0.93, 0.93, 0.92], a: [0.93, 0.32, 0.06], b: [0.09, 0.09, 0.1] },
  { hull: [0.05, 0.06, 0.09], bottom: [0.6, 0.05, 0.06], boot: [0.86, 0.87, 0.88], stripe: [0.0, 0.62, 0.7], deck: [0.05, 0.06, 0.09], a: [0.0, 0.62, 0.7], b: [0.86, 0.87, 0.88] },
  { hull: [0.95, 0.76, 0.1], bottom: [0.08, 0.08, 0.09], boot: [0.08, 0.08, 0.09], stripe: [0.08, 0.08, 0.09], deck: [0.95, 0.76, 0.1], a: [0.08, 0.08, 0.09], b: [0.95, 0.95, 0.94] },
];
const COMMON = { transom: [0.88, 0.89, 0.9], liner: [0.82, 0.82, 0.8], sole: [0.3, 0.31, 0.32], sole2: [0.27, 0.28, 0.29], cap: [0.85, 0.86, 0.86], frame: [0.12, 0.12, 0.13], seat: [0.92, 0.9, 0.86], seat2: [0.2, 0.2, 0.22], eng: [0.06, 0.06, 0.07], rail: [0.82, 0.83, 0.85], dash: [0.1, 0.1, 0.11] };

export function kitRace(T, v = 0) {
  const { Bld, hull, at, interior, windscreen, seatB, rbox, outboard, wheel } = T, B = new Bld(), G = new Bld(), E = new Bld(), W = new Bld(), P = RACE[v % RACE.length], c = { ...COMMON, ...P, transom: P.hull };
  const o = { L: 11.4, B: 2.6, F: 0.86, T: 0.5, sb: 0.16, bs: 0.3, ks: 0.55, ck: 0.86, dT: 0.42, dB: 0.86, s0: 0.2, s1: 0.4, col: c, wl: 0.05, bt: 0.14, N: 34 }, H = hull(B, o); interior(B, H, { L: o.L, ws: -0.9, sole: 0.16, col: c, crown: 0.13 });
  windscreen(B, G, H, { ws: -0.86, wsH: 0.36, wsC: 0.62, wsRake: 1.1, wsTop: 0.86, col: c, crown: 0.13, wsMid: false });
  // stripes along the deck, hatches, two rows of seats, a wing over the engines
  for (const s of [1, -1]) for (let i = 0; i < 9; i++) { const z0 = -0.2 + i * 0.6, z1 = z0 + 0.6, a = at(H, z0), b = at(H, Math.min(z1, 5.6)), w = (q) => Math.max(0.02, H.tx(q, q.ysh) * 0.46), h = (q, x) => q.ysh + 0.13 * q.bw * (1 - (x / Math.max(0.05, H.tx(q, q.ysh))) ** 2) + 0.008; const x0 = w(a), x1 = w(b), t0 = x0 * 0.55, t1 = x1 * 0.55; B.quad([s * x0, h(a, x0), z0], [s * t0, h(a, t0), z0], [s * t1, h(b, t1), z1], [s * x1, h(b, x1), z1], c.a, [s * x0 * 0.7, -3, z0]); }
  rbox(B, 0, at(H, 1.6).ysh + 0.15, 1.6, 0.7, 0.06, 0.9, 0.03, c.b); rbox(B, 0, at(H, 3.2).ysh + 0.12, 3.2, 0.5, 0.05, 0.5, 0.02, c.b);
  B.prism([[-0.9, 0.16], [-1.45, 0.16], [-1.45, 0.86], [-1.24, 1.06], [-0.9, 1.12]], -1.02, 1.02, c.dash); for (const x of [-0.5, 0.5]) { seatB(B, x, 0.5, -2.1, 0.6, c.seat, c.a); seatB(B, x, 0.5, -3.1, 0.6, c.seat, c.a); }
  rbox(B, 0, 0.66, -4.35, 2.0, 0.62, 1.2, 0.12, c.hull); for (const s of [1, -1]) { B.box(s * 0.98, 1.16, -4.75, 0.07, 0.75, 0.5, c.b, 0, 0.25); } rbox(B, 0, 1.55, -4.85, 2.3, 0.07, 0.62, 0.03, c.a, -0.05); B.box(0, 0.82, -5.7, 2.2, 0.04, 0.16, c.cap);
  for (const x of [-0.66, 0, 0.66]) { const n = E.p.length; outboard(E, 1.12, x ? P.b : P.a, [0.1, 0.1, 0.11], 1.2); shift(E, n, x); } wheel(W, [0.1, 0.1, 0.11]);
  return { name: 'Barracuda 38', hull: B.build(48), glass: G.build(60), eng: E.build(48), wheel: W.build(40), engAt: [0, 0.76, -5.72], wheelAt: [-0.5, 1.0, -1.62], wheelTilt: 0.5, seat: [-0.5, 0.73, -2.08], floorY: 0.16, H, o, dims: { L: 11.4, B: 2.6, top: 1.7 } };
}

export function kitYacht(T, v = 0) {
  const { Bld, hull, at, interior, rrect, rbox, seatB, wheel } = T, B = new Bld(), G = new Bld(), W = new Bld(), blue = v % 2, c = { ...COMMON, hull: blue ? [0.06, 0.12, 0.24] : [0.95, 0.95, 0.94], bottom: [0.35, 0.05, 0.05], boot: blue ? [0.9, 0.9, 0.9] : [0.06, 0.14, 0.28], stripe: blue ? [0.85, 0.74, 0.45] : [0.06, 0.14, 0.28], transom: [0.95, 0.95, 0.94], deck: [0.93, 0.93, 0.91], liner: [0.93, 0.93, 0.91], sole: [0.5, 0.35, 0.2], sole2: [0.45, 0.31, 0.18], seat: [0.9, 0.87, 0.8], seat2: [0.75, 0.7, 0.6] }, DK = [0.025, 0.035, 0.045], WH = [0.95, 0.95, 0.94];
  const o = { L: 15.6, B: 4.5, F: 1.45, T: 0.95, sb: 0.85, bs: 0.44, ks: 0.45, ck: 0.88, dT: 0.24, dB: 0.8, s0: 0.12, s1: 0.24, col: c, wl: 0.05, bt: 0.16, N: 34 }, H = hull(B, o); interior(B, H, { L: o.L, ws: -3.6, sole: 0.72, col: c, crown: 0.06 });
  const S = (z, w, h, y, r) => ({ z, p: rrect(w, h, r, 0).map((p) => [p[0], y + h / 2 + p[1]]), c: [0, y + h / 2] });
  B.loft([S(-3.7, 3.5, 2.0, 1.4, 0.1), S(-3.6, 3.56, 2.04, 1.4, 0.14), S(0.9, 3.5, 2.04, 1.42, 0.16), S(1.9, 3.2, 1.62, 1.5, 0.2), S(3.0, 2.76, 0.96, 1.62, 0.2), S(4.2, 2.1, 0.42, 1.74, 0.14), S(4.9, 1.4, 0.1, 1.84, 0.04)], WH, true); // saloon and foredeck
  B.loft([S(-3.3, 3.62, 0.62, 2.36, 0.05), S(0.86, 3.565, 0.66, 2.34, 0.05), S(1.55, 3.42, 0.6, 2.28, 0.05), S(1.95, 3.24, 0.36, 2.22, 0.05)], DK, true); // band of windows
  { const q = (x0, x1) => B.quad([x0 * 1.6, 3.02, 1.68], [x1 * 1.6, 3.02, 1.68], [x1 * 1.4, 2.56, 2.86], [x0 * 1.4, 2.56, 2.86], DK, [0, -3, 0]); q(-0.92, -0.04); q(0.04, 0.92); } B.box(0, 2.4, -3.72, 1.7, 1.75, 0.04, DK); B.box(0, 2.4, -3.75, 0.05, 1.75, 0.04, WH); for (const s of [1, -1]) for (const [z, l] of [[4.7, 0.5], [3.3, 0.7], [1.6, 0.9]]) { const a = at(H, z); B.box(s * (H.tx(a, 0.9) + 0.045), 0.95 + (z > 4 ? 0.18 : 0.06), z, 0.03, 0.2, l, DK); }
  // flying bridge: floor, sides, seats, windscreen, arch with radar
  rbox(B, 0, 3.5, -2.1, 3.7, 0.12, 5.4, 0.05, WH); for (const s of [1, -1]) { B.box(s * 1.74, 3.82, -1.5, 0.09, 0.56, 3.9, WH); B.tube([s * 1.74, 4.24, -3.4], [s * 1.74, 4.24, 0.2], 0.022, c.rail, 6); for (const z of [-3.4, -2.2, -1, 0.2]) B.tube([s * 1.74, 4.08, z], [s * 1.74, 4.24, z], 0.016, c.rail, 5); } B.box(0, 3.82, 0.46, 3.5, 0.56, 0.1, WH, 0, -0.25);
  G.np(); { const n = 8; for (let i = 0; i < n; i++) { const f = (k) => -1 + (2 * k) / n, P = (k, t) => [f(k) * 1.66 * (1 - 0.05 * t), 4.08 + 0.42 * t, 0.42 + 0.34 * (1 - f(k) ** 2) - 0.36 * t]; G.quad(P(i, 0), P(i + 1, 0), P(i + 1, 1), P(i, 1), [1, 1, 1], [0, 4.2, -4]); B.tube(P(i, 1), P(i + 1, 1), 0.016, c.frame, 5); } }
  B.prism([[0.36, 3.56], [-0.1, 3.56], [-0.1, 4.16], [0.1, 4.36], [0.36, 4.36]], -1.2, -0.1, c.dash); seatB(B, -0.65, 3.96, -0.95, 0.62, c.seat, c.seat2); seatB(B, 0.55, 3.96, -0.95, 0.62, c.seat, c.seat2); rbox(B, 0, 3.78, -3.1, 3.0, 0.4, 0.66, 0.08, c.seat); rbox(B, 0, 4.1, -3.46, 3.0, 0.42, 0.16, 0.06, c.seat2);
  for (const s of [1, -1]) { B.tube([s * 1.7, 3.6, -3.9], [s * 1.5, 5.15, -4.35], 0.1, WH, 8); B.tube([s * 1.5, 5.15, -4.35], [0, 5.25, -4.4], 0.09, WH, 8); } B.cyl(0, 5.42, -4.4, 0.24, 0.26, 0.24, WH, 14); B.tube([0.7, 5.2, -4.4], [0.72, 7.3, -4.6], 0.014, WH, 5); B.tube([-0.7, 5.2, -4.4], [-0.72, 6.7, -4.6], 0.014, WH, 5); B.box(0, 5.75, -4.4, 0.06, 0.2, 0.06, WH); B.box(0, 5.86, -4.4, 1.1, 0.07, 0.1, WH);
  // cockpit: bench, table, bathing platform with ladder; rail round the bow, anchor, fenders
  rbox(B, 0, 0.98, -7.15, 3.5, 0.5, 0.66, 0.1, c.seat); rbox(B, 0, 1.36, -7.5, 3.5, 0.4, 0.16, 0.06, c.seat2); B.box(0, 1.28, -5.9, 1.4, 0.06, 0.8, c.sole); B.cyl(0, 1.0, -5.9, 0.05, 0.08, 0.5, c.rail, 8); rbox(B, 0, 0.32, -8.3, 3.7, 0.12, 1.1, 0.05, c.sole); for (const s of [1, -1]) B.tube([s * 1.5, 0.3, -7.75], [s * 1.5, 0.1, -8.6], 0.05, c.rail, 6);
  const R = []; for (let i = 0; i <= 9; i++) { const z = -2.6 + i * 1.12, a = at(H, Math.min(z, 7.5)); R.push([Math.max(0.03, H.tx(a, a.ysh) - 0.08), a.ysh, Math.min(z, 7.5)]); } for (const s of [1, -1]) for (let i = 0; i < R.length; i++) { const [x, y, z] = R[i]; B.tube([s * x, y, z], [s * x, y + 0.78, z], 0.018, c.rail, 5); if (i + 1 < R.length) for (const h of [0.78, 0.42]) B.tube([s * x, y + h, z], [s * R[i + 1][0], R[i + 1][1] + h, R[i + 1][2]], h > 0.6 ? 0.022 : 0.012, c.rail, 5); }
  B.tube([0, 2.2, 7.4], [0, 2.02, 8.0], 0.05, [0.5, 0.51, 0.53], 6); B.box(0, 1.86, 7.98, 0.4, 0.07, 0.12, [0.5, 0.51, 0.53]); for (const s of [1, -1]) for (const z of [-4.6, -1.2, 2.2]) { const a = at(H, z); B.cyl(s * (H.tx(a, a.ysh) + 0.14), a.ysh - 0.62, z, 0.11, 0.11, 0.62, blue ? WH : [0.08, 0.14, 0.28], 9); } wheel(W, [0.12, 0.12, 0.13]);
  return { name: 'Meridian 52', hull: B.build(40), glass: G.build(60), eng: null, wheel: W.build(40), engAt: null, wheelAt: [-0.65, 4.36, -0.32], wheelTilt: 0.7, seat: [-0.65, 4.19, -0.93], floorY: 3.57, H, o, dims: { L: 15.6, B: 4.5, top: 4.4 } };
}

export function kitRib(T, v = 0) {
  const { Bld, hull, at, rbox, seatB, outboard, wheel } = T, B = new Bld(), G = new Bld(), E = new Bld(), W = new Bld(), army = !v, tube = army ? [0.16, 0.18, 0.12] : [0.92, 0.36, 0.05], c = { ...COMMON, hull: army ? [0.2, 0.21, 0.17] : [0.93, 0.93, 0.92], bottom: [0.1, 0.1, 0.1], boot: [0.1, 0.1, 0.1], stripe: [0.1, 0.1, 0.1], transom: [0.2, 0.2, 0.19], deck: army ? [0.17, 0.18, 0.15] : [0.7, 0.71, 0.72], seat: army ? [0.1, 0.11, 0.08] : [0.12, 0.12, 0.13], seat2: [0.07, 0.07, 0.07], dash: army ? [0.2, 0.22, 0.15] : [0.93, 0.93, 0.92] };
  const o = { L: 6.7, B: 1.9, F: 0.4, T: 0.36, sb: 0.36, bs: 0.46, ks: 0.42, ck: 0.88, dT: 0.4, dB: 0.8, s0: 0.0, s1: 0.06, col: c, wl: 0.03, bt: 0.1 }, H = hull(B, o); T.deck(B, H, -3.34, 3.33, 0.02, c.deck);
  const side = (u) => { const t = Math.max(0, (u - 0.55) / 0.45); return [1.0 * Math.sqrt(Math.max(0.0001, 1 - t ** 2.6)), 0.46 + 0.42 * t ** 1.8, -3.3 + 6.75 * (u < 0.55 ? u : 0.55 + 0.45 * Math.sin((t * PI) / 2) ** 1.05)]; };
  for (const s of [1, -1]) { let p = null; for (let i = 0; i <= 26; i++) { const [x, y, z] = side(i / 26), q = [s * x, y, z]; if (p) B.tube(p, q, 0.27, tube, 10); B.ball(q[0], q[1], q[2], 0.27, tube, 1, 1, 1, 10, 7); p = q; } B.tube([s * 1.0, 0.46, -3.3], [s * 0.97, 0.46, -3.62], 0.2, tube, 9); for (let i = 1; i < 12; i++) { const [x, y, z] = side(i / 15); B.box(s * (x + 0.2), y + 0.14, z, 0.05, 0.03, 0.2, [0.05, 0.05, 0.05]); } }
  B.prism([[0.35, 0.42], [-0.35, 0.42], [-0.35, 1.16], [-0.1, 1.42], [0.35, 1.3]], -0.42, 0.42, c.dash); G.np(); G.quad([-0.4, 1.4, 0.22], [0.4, 1.4, 0.22], [0.36, 1.82, 0.02], [-0.36, 1.82, 0.02], [1, 1, 1], [0, 1.5, -3]); for (const s of [1, -1]) B.tube([s * 0.4, 1.38, 0.24], [s * 0.36, 1.82, 0.02], 0.016, c.frame, 6); B.tube([-0.36, 1.82, 0.02], [0.36, 1.82, 0.02], 0.016, c.frame, 6);
  for (const z of [-0.95, -1.85]) { rbox(B, 0, 0.66, z, 0.5, 0.5, 0.62, 0.08, c.dash); rbox(B, 0, 0.96, z, 0.46, 0.14, 0.62, 0.06, c.seat); rbox(B, 0, 1.18, z - 0.3, 0.42, 0.36, 0.1, 0.04, c.seat2); } for (const s of [1, -1]) { B.tube([s * 0.62, 0.45, -2.6], [s * 0.6, 1.95, -2.75], 0.035, c.frame, 7); } B.tube([-0.6, 1.95, -2.75], [0.6, 1.95, -2.75], 0.035, c.frame, 7); B.box(0, 2.06, -2.75, 0.5, 0.1, 0.16, army ? [0.1, 0.1, 0.1] : [0.05, 0.15, 0.6]); B.tube([0.5, 1.95, -2.75], [0.54, 3.5, -2.9], 0.01, c.frame, 4);
  if (army) { B.tube([0, 0.5, 1.9], [0, 1.25, 1.9], 0.05, c.frame, 7); B.box(0, 1.32, 1.95, 0.1, 0.13, 0.7, [0.05, 0.05, 0.055]); B.tube([0, 1.34, 2.3], [0, 1.34, 3.1], 0.024, [0.05, 0.05, 0.055], 7); B.box(0.13, 1.28, 1.95, 0.13, 0.16, 0.2, [0.16, 0.18, 0.1]); } B.ball(0, at(H, 3.0).ysh + 0.1, 3.0, 0.05, c.rail, 1, 0.8, 1.6, 8, 6);
  const n = E.p.length; outboard(E, 1.05, [0.07, 0.07, 0.08], [0.1, 0.1, 0.11], 1.05); void n; wheel(W, [0.1, 0.1, 0.11]);
  return { name: army ? 'Army patrol boat' : 'Rescue boat', hull: B.build(46), glass: G.build(60), eng: E.build(48), wheel: W.build(40), engAt: [0, 0.6, -3.4], wheelAt: [0, 1.3, -0.36], wheelTilt: 0.55, seat: [0, 1.07, -0.93], floorY: 0.42, H, o, dims: { L: 7.0, B: 2.55, top: 1.5 } };
}
void PI;
// other colours of the first three: [part of the palette, new values]
export const COATS = {
  run: [null, { hull: [0.62, 0.05, 0.06], stripe: [0.95, 0.95, 0.94], seat2: [0.62, 0.05, 0.06], boot: [0.95, 0.95, 0.94] }, { hull: [0.05, 0.05, 0.06], stripe: [0.78, 0.62, 0.22], seat2: [0.1, 0.1, 0.11], deck: [0.86, 0.86, 0.84] }],
  skiff: [null, { hull: [0.2, 0.45, 0.62], stripe: [0.93, 0.93, 0.9], transom: [0.2, 0.45, 0.62] }],
  jet: [null, { body: [0.8, 0.07, 0.09], stripe: [0.8, 0.07, 0.09] }, { body: [0.04, 0.42, 0.72], stripe: [0.04, 0.42, 0.72] }],
};
