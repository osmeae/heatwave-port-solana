// Shapes and paint of the big aircraft: the Lumen 650 (private jet, two engines at the tail) and the Pelican T2 (high wing, two big propellers),
// and the airliners that stand at the gates. Same tools and the same model space as aircraft-shape.js: metres, y = 0 at the wheels, +z nose, +x LEFT.
import * as THREE from 'three';
import { Geo, lin, fuselage, Atlas, REGION as R, sw, px, uvp, seat, foil, clamp, lerp, sst, spline, skin, endCap, flapGeo, wheel, blades, spinner, discGeo, board, wingMap, BIG } from './aircraft-shape.js';

const PI = Math.PI, TAU = 2 * PI, V3 = (x, y, z) => new THREE.Vector3(x, y, z);
const INK = lin('#17191b'), GREY = lin('#5d646a'), LG = lin('#b9bcba'), CARP = lin('#2b2f36'), STEEL = lin('#8d9297'), CREAM = lin('#d9cdb8'), CREAM2 = lin('#a8967a'), RED = lin('#b11f1a'), BLUE = lin('#1d4fa0'), STRAP = lin('#3a3d42');

// rows along a body, closer together where its shape changes quickly. K: keys from the nose to the tail
function rows(K) {
  const S = [0]; let s = 0; for (let i = 1; i < K.length; i++) { const dz = K[i - 1][0] - K[i][0], dw = Math.abs(K[i][1] - K[i - 1][1]) + Math.abs(K[i][3] - K[i - 1][3]); s += Math.sqrt(dz * dz * 0.1 + dw * dw * 7) + dz * 0.06; S.push(s); }
  return (u) => { const q = u * s; let i = 1; while (i < S.length - 1 && S[i] < q) i++; return lerp(K[i - 1][0], K[i][0], clamp((q - S[i - 1]) / (S[i] - S[i - 1] || 1), 0, 1)); };
}
const hull = (G, F, Z, nz, nr) => G.surf(nz, nr, (u, v) => F.pt(Z(u), v), (u, v) => uvp(px(R.fus, (F.z0 - Z(u)) / (F.z0 - F.z1), v)));
// body of revolution along z. prof: [[z, radius] …] from front to back, relative to the place (x, y, z)
function turn(G, x, y, z, prof, k, seg, att, o = {}) {
  const f = spline(prof), a0 = prof[0][0], a1 = prof[prof.length - 1][0], A = typeof att === 'function' ? att : () => att;
  return G.surf(k, seg, (u, v) => { const q = lerp(a0, a1, u), r = Math.max(0.001, f(q)), a = v * TAU; return [x + Math.cos(a) * r * (o.wx || 1), y + Math.sin(a) * r * (o.wy || 1), z + q]; }, (u) => A(lerp(a0, a1, u)), o);
}
const disc = (G, x, y, z, r, seg, att, back) => G.surf(1, seg, (u, v) => [x + Math.cos(v * TAU) * r * u, y + Math.sin(v * TAU) * r * u, z], att, { dir: [0, 0, back ? -1 : 1] });

// ---------------------------------------------------------------- wings and tails; `full` = one plain skin (for the far version)
function wings(n, W, o, G, ctl) {
  const M = [1, -1].map((s) => wingMap(W, s, o.round || 0.3)), sec = (x) => foil(o.th(x), o.camber ?? 0.02, 0.4), cut = o.cut || 0.75, wa = (x, c, top) => uvp(px(top ? R.wt : R.wb, x / W.tip, c));
  if (G) M.forEach((m, k) => {
    const s = k ? -1 : 1, [f0, f1] = o.flap, [a0, a1] = o.ail, end = a1 + 0.025;
    for (const [a, b, c, kk] of [[W.root, f0, 1, 2], [f0, f1, cut, 4], [f1, a0, 1, 1], [a0, a1, cut, 4], [a1, end, 1, 1]]) { if (b - a < 0.004) continue; skin(G, m, sec, a, b, n(kk), c, n(13), wa, sw('black')); if (c < 1) for (const [t, d] of [[a, 1], [b, -1]]) endCap(G, m, sec, t, cut, 1, [d * s, 0, 0], sw('grey'), 4); }
    skin(G, m, sec, end, W.tip, n(6), 1, n(13), wa);
    for (const [kind, r] of [['flap', o.flap], ['ail', o.ail]]) ctl.push({ kind, side: s, ...flapGeo(m, sec, r[0] + 0.012, r[1] - 0.012, n(4), cut + 0.008, n(20), wa, s, (d) => [d * s, 0, 0]) });
  });
  return { M, sec, full: (g, K, sp) => M.forEach((m) => skin(g, m, sec, W.root, W.tip, sp, 1, K, wa)) };
}
function finPart(n, o, G, ctl, full) {
  const map = (y, cx, cy) => { const a = o.le(y), c = a - o.te(y); return [cy * c, y, a - cx * c]; }, sec = () => foil(o.th), A = (y, c) => { const a = o.le(y); return uvp(px(R.fin, (o.zA - (a - c * (a - o.te(y)))) / (o.zA - o.zB), (o.yB - y) / (o.yB - o.yA))); };
  if (full) { skin(G, map, sec, o.y0, o.y1, 4, 1, 4, A); endCap(G, map, sec, o.y1, 0, 1, [0, 1, 0], sw('a1'), 3); return; }
  for (const [a, b, c, k] of [[o.y0, o.r0, 1, 3], [o.r0, o.r1, o.hinge, 8], [o.r1, o.y1, 1, 2]]) if (b - a > 0.004) skin(G, map, sec, a, b, n(k), c, n(12), A, sw('black'));
  endCap(G, map, sec, o.y1, 0, 1, [0, 1, 0], sw('a1'), 5); ctl.push({ kind: 'rud', side: 1, ...flapGeo(map, sec, o.r0 + 0.012, o.r1 - 0.012, n(8), o.hinge + 0.008, n(18), A, 1, (d) => [0, d, 0]) });
}
function stabPart(n, o, G, ctl, full) {
  for (const s of [1, -1]) {
    const k = (x) => Math.sqrt(Math.max(0.0006, 1 - clamp((x - (o.tip - 0.2)) / 0.2, 0, 1) ** 2)), map = (x, cx, cy) => { const C = o.ch(x), q = k(x), c = C * (0.5 + 0.5 * q); return [s * x, o.y(x) + cy * c * q, o.le(x) - (C - c) * 0.42 - cx * c]; }, sec = () => foil(o.th), A = (x, c) => uvp(px(R.stb, x / o.tip, c));
    if (full) { skin(G, map, sec, 0, o.tip, 3, 1, 4, A); continue; }
    for (const [a, b, c, q] of [[0, o.e0, 1, 1], [o.e0, o.e1, o.hinge, 7], [o.e1, o.tip, 1, 5]]) if (b - a > 0.004) skin(G, map, sec, a, b, n(q), c, n(11), A, sw('black'));
    ctl.push({ kind: 'elev', side: s, ...flapGeo(map, sec, o.e0 + 0.012, o.e1 - 0.012, n(6), o.hinge + 0.008, n(16), A, s, (d) => [d * s, 0, 0]) });
  }
}
// a leg with one or two wheels. at: where it turns when it is folded away
function leg(n, x, z, top, r, w, two, o = {}) {
  const g = new Geo(), at = [x + (o.in || 0), top, z], c = sw(o.col || 'white'); g.tube([[at[0], top, z], [x, r + 0.32, z]], o.fat || 0.06, 9, c); g.tube([[x, r + 0.4, z], [x, r, z]], (o.fat || 0.06) * 0.68, 8, sw('chrome')); g.tube([[at[0] * 0.98, top - 0.05, z + (o.brace || 0.4)], [x, r + 0.45, z + 0.03]], 0.026, 6, sw('metal'));
  const wx = two ? [-w * 0.72, w * 0.72] : [0]; if (two) g.tube([[x - w * 1.1, r, z], [x + w * 1.1, r, z]], 0.035, 7, sw('metal')); for (const d of wx) wheel(g, x + d, r, z, r, w, n(20)); return { g, at };
}

// ---------------------------------------------------------------- the flight deck: what one sees from inside (key V)
function deck(n, C, F, o) {
  const side = (z, y, s) => { const v = F.vOf(z, y), p = F.pt(z, s > 0 ? v : 1 - v); return [p[0] * 0.965, p[1], z]; };
  for (const s of [1, -1]) C.surf(n(10), 5, (u, v) => { const z = lerp(o.back, o.nose, u); return side(z, lerp(o.sill(z), o.floor, v), s); }, (u, v) => (v < 0.22 ? LG : v < 0.3 ? INK : GREY), { inward: true, dir: [s, 0, 0] });
  C.surf(n(8), n(12), (u, v) => { const z = lerp(o.back, o.roof, u), t = F.vOf(z, o.top), p = F.pt(z, lerp(t, 1 - t, v)); return [p[0] * 0.965, p[1] - 0.035, z]; }, LG, { inward: true, dir: [0, 1, 0] });
  const hw = (z) => Math.abs(side(z, o.floor + 0.02, 1)[0]); C.surf(n(6), 2, (u, v) => { const z = lerp(o.back, o.nose, u), w = hw(z); return [lerp(w, -w, v), o.floor, z]; }, CARP, { dir: [0, 1, 0] });
  { const w = hw(o.back) * 1.12; C.box([0, (o.floor + o.top) / 2 + 0.12, o.back - 0.02], [w * 2, o.top - o.floor + 0.3, 0.03], GREY); C.box([0, o.floor + 0.92, o.back + 0.002], [0.62, 1.7, 0.02], lin('#8a7f6d')); }
  // posts of the windscreen
  for (const [a, b, r] of o.posts) for (const s of a[2] === 0 ? [1] : [1, -1]) { const p = [], z0 = a[0], z1 = b[0]; for (let i = 0; i <= 5; i++) { const t = i / 5, z = lerp(z0, z1, t), y = lerp(a[1], b[1], t); if (a[2] === 0) p.push([0, F.TO(z) - 0.03, z]); else p.push(side(z, Math.min(y, F.TO(z) - 0.02), s)); } C.tube(p, r || 0.028, 6, INK, false); }
  for (const x of [o.x, -o.x]) seat(C, x, o.y, o.z, 0.235, n, CREAM, CREAM2, STRAP);
  const pg = board(C, -o.pw, o.pw, o.py0, o.py1, o.pz, { sag: 0.1, rise: 0.05, z: o.hood }, n); C.box([0, o.py0 - 0.02, o.pz], [o.pw * 1.96, 0.04, 0.06], GREY); C.surf(1, 1, (u, v) => [lerp(o.pw, -o.pw, u), lerp(o.floor, o.py0, v), o.pz + 0.35], INK, { dir: [0, 0, -1] });
  C.pill([0, o.floor + 0.27, o.pz - 0.42], [0.13, 0.27, 0.42], 0.2, GREY, n(8)); C.box([0, o.floor + 0.55, o.pz - 0.34], [0.23, 0.03, 0.5], INK, -0.12); for (const [x, c] of [[-0.05, BLUE], [0.085, RED]]) { C.tube([[x, o.floor + 0.56, o.pz - 0.34], [x, o.floor + 0.67, o.pz - 0.38]], 0.007, 5, STEEL); C.pill([x, o.floor + 0.68, o.pz - 0.385], [0.017, 0.014, 0.017], 0.7, c, 8); }
  for (const x of [o.x + 0.11, o.x - 0.11, -o.x + 0.11, -o.x - 0.11]) C.box([x, o.floor + 0.16, o.pz + 0.18], [0.09, 0.14, 0.015], STEEL, 0.35); C.box([0, F.TO(o.roof) - 0.12, o.roof - 0.42], [0.46, 0.05, 0.62], INK, 0.05);
  const y = new Geo(true); y.tube([[0, -0.34, 0.16], [0, -0.06, 0.05], [0, 0, 0.02]], 0.017, 8, STEEL); y.pill([0, 0, 0], [0.06, 0.04, 0.025], 0.4, INK, 10); for (const s of [1, -1]) y.tube([[s * 0.04, 0, 0], [s * 0.12, 0.006, 0], [s * 0.15, 0.035, 0], [s * 0.152, 0.085, -0.005], [s * 0.138, 0.13, -0.012]], [0.014, 0.014, 0.017, 0.017, 0.014], 8, INK);
  const l = new Geo(true); for (const x of [-0.02, 0.02]) { l.tube([[x, 0, 0], [x, 0.11, -0.05]], 0.007, 6, STEEL); l.pill([x, 0.125, -0.057], [0.016, 0.02, 0.018], 0.6, lin('#e6e3da'), 9); }
  return { panel: { geo: pg.build(o.cg), w: o.pw * 2, h: o.py1 - o.py0, kind: 'six' }, yoke: { geo: y.build(), at: [[o.x, o.y + 0.24, o.z + 0.48], [-o.x, o.y + 0.24, o.z + 0.48]], kind: 'yoke' }, lever: { geo: l.build(), at: [0.02, o.floor + 0.57, o.pz - 0.32] } };
}

// ---------------------------------------------------------------- brush strokes
function brushes(A) {
  const g = A.g, F = A.F, kx = R.fus[2] / (F.z0 - F.z1), ky = (z, y) => Math.abs(A.at(z, y + 0.03, 1)[1] - A.at(z, y - 0.03, 1)[1]) / 0.06;
  const glass = (a, b) => { const q = g.createLinearGradient(0, a, 0, b); q.addColorStop(0, '#0a0f14'); q.addColorStop(0.55, '#16212a'); q.addColorStop(1, '#2c3e4b'); return q; };
  return {
    kx, ky,
    window(z, y, w, h, round = 0.75) { for (const s of [1, -1]) { const [x, yy] = A.at(z, y, s), rx = (kx * w) / 2, ry = (ky(z, y) * h) / 2, r = Math.min(rx, ry) * round; g.fillStyle = '#8f979d'; g.beginPath(); g.roundRect(x - rx - 2.4, yy - ry - 2.4, rx * 2 + 4.8, ry * 2 + 4.8, r + 2); g.fill(); g.fillStyle = s > 0 ? glass(yy + ry, yy - ry) : glass(yy - ry, yy + ry); g.beginPath(); g.roundRect(x - rx, yy - ry, rx * 2, ry * 2, r); g.fill(); g.fillStyle = 'rgba(190,220,240,.16)'; g.beginPath(); g.moveTo(x - rx * 0.7, yy + s * -ry * 0.1); g.lineTo(x + rx * 0.5, yy + s * -ry * 0.75); g.lineTo(x + rx * 0.8, yy + s * -ry * 0.6); g.lineTo(x - rx * 0.6, yy + s * ry * 0.2); g.fill(); } },
    // panes of the flight deck: lists of [z, y] (y > 9 = distance from the middle of the roof as a share: 10 + v)
    pane(pts) { for (const s of [1, -1]) { const P = pts.map(([z, y]) => (y > 9 ? A.atV(z, s > 0 ? 0.5 - (y - 10) : 0.5 + (y - 10)) : A.at(z, y, s))); g.fillStyle = '#0b0f13'; g.strokeStyle = '#14181c'; g.lineWidth = 5; g.lineJoin = 'round'; g.beginPath(); P.forEach((p) => g.lineTo(...p)); g.closePath(); g.stroke(); const ys = P.map((p) => p[1]), a = Math.min(...ys), b = Math.max(...ys); g.fillStyle = s > 0 ? glass(b, a) : glass(a, b); g.fill(); } },
    door(z0, z1, y0, y1, s) { const a = A.at(z0, y0, s), b = A.at(z1, y0, s), c = A.at(z1, y1, s), d = A.at(z0, y1, s); A.joint([a, b, c, d, a], 9, 0.75); const h = A.at(lerp(z0, z1, 0.8), lerp(y0, y1, 0.5), s); g.fillStyle = '#4a5056'; g.fillRect(h[0] - 9, h[1] - 3, 18, 6); },
    dust(n, a) { for (let i = 0; i < n; i++) { g.fillStyle = `rgba(40,34,26,${a * (0.5 + A.rnd())})`; const x = A.rnd() * 1480, y = (A.rnd() < 0.5 ? A.rnd() * 0.12 : 1 - A.rnd() * 0.12) * 620; g.fillRect(x, y, 2 + A.rnd() * 24, 1 + A.rnd() * 2); } },
  };
}

// ================================================================ LUMEN 650
const PAL_JET = { white: '#f1f0ec', under: '#d3d5d6', a1: '#101d3a', a2: '#c9a24a', a3: '#1d3157', dark: '#22262b', black: '#0b0c0e', rubber: '#1b1b1c', metal: '#8f9499', chrome: '#cfd3d6', yellow: '#e2b93b', grey: '#6a7077', skin: '#f1f0ec', red: '#a8231c', cabin: '#8a8f94', glass: '#121a22' };
const JET_KEYS = [[7.3, 0.02, 1.36, 1.38, 1.34, 2, 2], [7.22, 0.1, 1.36, 1.46, 1.27, 2, 2], [6.95, 0.24, 1.38, 1.62, 1.16, 2, 2], [6.45, 0.41, 1.42, 1.83, 1.04, 2, 2], [5.8, 0.58, 1.49, 2.06, 0.94, 2, 2.05], [5.2, 0.7, 1.56, 2.28, 0.88, 2, 2.1], [4.6, 0.8, 1.63, 2.53, 0.84, 2, 2.1], [4, 0.87, 1.68, 2.65, 0.82, 2.05, 2.15], [3.2, 0.91, 1.71, 2.69, 0.81, 2.1, 2.2], [0.7, 0.915, 1.71, 2.69, 0.81, 2.1, 2.2], [-1.8, 0.91, 1.71, 2.69, 0.81, 2.1, 2.2], [-3, 0.88, 1.74, 2.68, 0.86, 2.1, 2.15], [-4.2, 0.74, 1.86, 2.63, 1.06, 2.05, 2.1], [-5.4, 0.52, 2.03, 2.55, 1.4, 2, 2], [-6.5, 0.27, 2.19, 2.46, 1.84, 2, 2], [-7.2, 0.09, 2.3, 2.4, 2.18, 2, 2]];
const JET_WING = { root: 0.5, tip: 7.3, le: (x) => lerp(1.45, -2.1, (x - 0.5) / 6.8), ch: (x) => lerp(3.05, 1.02, clamp((x - 0.5) / 6.8, 0, 1) ** 0.86), y: (x) => 0.97 + (x - 0.5) * 0.05, tw: (x) => lerp(0.03, -0.012, clamp((x - 0.5) / 6.8, 0, 1)) };
const JET_FIN = { y0: 2.4, y1: 4.72, r0: 2.78, r1: 4.5, hinge: 0.7, th: 0.1, le: spline([[2.4, -3.7], [2.62, -4.5], [3.1, -5.06], [4.72, -6.42]]), te: (y) => lerp(-6.95, -7.66, clamp((y - 2.4) / 2.32, 0, 1)), zA: -3.6, zB: -7.75, yA: 2.35, yB: 4.8 };
const JET_STAB = { tip: 2.5, e0: 0.22, e1: 2.28, hinge: 0.66, th: 0.09, y: () => 4.7, le: (x) => -6.12 - x * 0.42, ch: (x) => lerp(1.5, 0.74, x / 2.5) };
function paintJet(F, k) {
  const P = PAL_JET, A = new Atlas(k, P, F), g = A.g, r = R.fus, B = brushes(A);
  A.clip(r, () => {
    g.fillStyle = P.white; g.fillRect(...r); const hi = spline([[7.3, 1.3], [6.2, 1.2], [3, 1.17], [0, 1.19], [-2, 1.3], [-3.6, 1.62], [-4.9, 2.18], [-5.8, 2.7], [-7.2, 3]]);
    A.band(7.3, -7.2, () => 0, hi, P.a1, 90); A.band(7.3, -7.2, (z) => hi(z) + 0.028, (z) => hi(z) + 0.028 + 0.05 * lerp(0.7, 1.5, sst(0, -4, z)), P.a2, 90); A.band(6.7, -7.2, (z) => hi(z) + 0.115 * lerp(0.8, 1.35, sst(0, -4, z)), (z) => hi(z) + 0.135 * lerp(0.8, 1.45, sst(0, -4, z)), P.a2, 90);
    for (const z of [2.1, 1.3, 0.5, -0.3, -1.1, -1.9]) B.window(z, 2.06, 0.34, 0.44, 0.9);
    // windscreen: two panes in front, one at each side
    B.pane([[5.36, 10.012], [5.33, 10.07], [5.2, 2.02], [4.62, 2.3], [4.6, 10.07], [4.66, 10.012]]); B.pane([[5.1, 1.98], [4.55, 2.3], [4.12, 2.36], [3.98, 2.06], [4.4, 1.96]]);
    A.ring(5.75, 8); A.ring(3.85, 8); for (const z of [2.6, 0.1, -2.4, -3.4, -5.1]) A.ring(z, 8); A.line(5.7, -5, (z) => lerp(F.BO(z), F.TO(z), 0.9), 9); B.door(3.62, 2.86, 0.98, 2.42, 1); B.door(-2.55, -3.1, 1.4, 1.9, -1); A.hatch(6.5, 6.05, 1.55, 1.75, 6);
    A.text('LUMEN 650', 5.25, 1.4, 0.13, P.a1, 'italic 800'); A.text('PS-650L', -5.15, 1.92, 0.25, '#f4f1e6'); B.dust(120, 0.03);
  });
  for (const [rg, top] of [[R.wt, 1], [R.wb, 0]]) A.wing(rg, (q, at) => {
    q.fillStyle = top ? '#e9e9e6' : '#c9ccce'; q.fillRect(rg[0] - 3, rg[1] - 3, rg[2] + 6, rg[3] + 6); const X = (x) => x / 7.3, le = q.createLinearGradient(0, at(0, 0)[1], 0, at(0, 0.09)[1]); le.addColorStop(0, '#8c9196'); le.addColorStop(0.8, '#c3c7ca'); le.addColorStop(1, 'rgba(195,199,202,0)'); q.fillStyle = le; q.fillRect(rg[0] - 3, rg[1] - 3, rg[2] + 6, rg[3] * 0.1); q.fillStyle = P.a1; q.fillRect(at(X(6.98), 0)[0], rg[1] - 3, 90, rg[3] + 6);
    const jl = (x, c0, c1, rv) => A.joint([at(X(x), c0), at(X(x), c1)], rv); for (const x of [0.95, 1.8, 2.6, 3.4, 4.3, 5.1, 5.9, 6.6]) jl(x, 0.1, 0.74, 8); A.joint([at(0, 0.24), at(1, 0.24)], 9); A.joint([at(0, 0.58), at(1, 0.58)], 9); A.joint([at(X(1), 0.76), at(X(6.7), 0.76)], 0, 0.8); if (top) { q.strokeStyle = '#8c2f25'; q.lineWidth = 1.6; q.strokeRect(...at(X(1.05), 0.27), 330, 58); q.fillStyle = '#8c2f25'; q.font = '700 10px Inter, Arial'; q.fillText('NO STEP OUTSIDE THIS AREA', at(X(1.1), 0.3)[0], at(X(1.1), 0.36)[1]); }
  });
  A.clip(R.fin, (q) => { q.fillStyle = P.a1; q.fillRect(1486, 0, 304, 314); const f = (z, y) => px(R.fin, (JET_FIN.zA - z) / (JET_FIN.zA - JET_FIN.zB), (JET_FIN.yB - y) / (JET_FIN.yB - JET_FIN.yA)); for (const [o, w] of [[0, 0.1], [0.22, 0.05]]) { q.fillStyle = P.a2; q.beginPath(); for (const p of [f(-3.6, 2.35 + o), f(-7.75, 3.25 + o), f(-7.75, 3.25 + o + w), f(-3.6, 2.35 + o + w)]) q.lineTo(...p); q.fill(); }
    q.save(); q.translate(...f(-6.45, 4.02)); q.fillStyle = P.a2; q.beginPath(); for (let i = 0; i < 16; i++) { const a = (i / 16) * TAU, l = i % 4 === 0 ? 40 : i % 2 === 0 ? 17 : 8; q.lineTo(Math.sin(a) * l, -Math.cos(a) * l); } q.fill(); q.restore(); A.joint([f(-6, 2.7), f(-7.2, 4.6)], 0, 0.6); });
  A.clip(R.stb, (q) => { q.fillStyle = P.white; q.fillRect(1486, 314, 382, 172); const f = (x, c) => px(R.stb, x / 2.5, c); q.fillStyle = '#9ba0a5'; q.fillRect(1486, 314, 382, 14); q.fillStyle = P.a1; q.fillRect(f(2.3, 0)[0], 314, 90, 172); A.joint([f(0, 0.66), f(2.4, 0.66)], 0, 0.8); for (const x of [0.6, 1.2, 1.8]) A.joint([f(x, 0.05), f(x, 1)], 8); });
  A.clip(R.spt, (q) => { q.fillStyle = P.a1; q.fillRect(1486, 486, 252, 138); q.fillStyle = P.a2; q.fillRect(1486, 586, 252, 7); }); return A.canvas;
}
function jetEngine(G, n, x, y, z, k = 1, col = 'white', band = 'a2') {
  turn(G, x, y, z, [[0, 0.415], [-0.05, 0.452], [-0.2, 0.49], [-0.5, 0.52], [-1, 0.53], [-1.6, 0.49], [-2.1, 0.41], [-2.45, 0.335]].map((p) => [p[0] * k, p[1] * k]), n(18), n(28), (q) => sw(q > -0.42 * k && q < -0.33 * k ? band : q > -0.33 * k ? 'chrome' : q < -2.1 * k ? 'metal' : col));
  G.surf(n(6), n(28), (u, v) => { const t = u * PI, a = v * TAU, r = (0.415 - 0.036 * Math.cos(t) + 0) * k, d = Math.sin(t) * 0.035 * k; return [x + Math.cos(a) * r, y + Math.sin(a) * r, z + d]; }, sw('chrome'), { dir: [0, 0, 1] });
  turn(G, x, y, z, [[0, 0.379], [-0.25, 0.372], [-0.62, 0.385]].map((p) => [p[0] * k, p[1] * k]), 3, n(24), sw('dark'), { inward: true }); disc(G, x, y, z - 0.6 * k, 0.385 * k, n(20), sw('black')); turn(G, x, y, z, [[-2.45, 0.335], [-2.15, 0.3]].map((p) => [p[0] * k, p[1] * k]).reverse(), 1, n(20), sw('black'), { inward: true }); disc(G, x, y, z - 2.16 * k, 0.3 * k, n(16), sw('black'), true); turn(G, x, y, z, [[-2.16, 0.17], [-2.5, 0.13], [-2.85, 0.012]].map((p) => [p[0] * k, p[1] * k]), 4, n(14), sw('metal'));
}
export function buildJet(o) {
  const q = o.lean ? 0.55 : 1, n = (x) => Math.max(3, Math.round(x * q)), F = fuselage(JET_KEYS, [[7.3, 1.4], [5.4, 1.86], [4.4, 1.98], [3, 1.98], [-7.2, 2.3]]), Z = rows(JET_KEYS), cg = [0, 1.62, -0.35], G = new Geo(), C = new Geo(true), ctl = [], gear = [], W = JET_WING;
  hull(G, F, Z, n(64), n(40)); G.pill([0, 0.93, -0.5], [0.84, 0.25, 2.7], 0.62, sw('a1'), n(20)); const w = wings(n, W, { th: (x) => lerp(0.128, 0.1, clamp(x / 7.3, 0, 1)), camber: 0.016, cut: 0.76, flap: [1.0, 4.3], ail: [4.4, 6.7], round: 0.12 }, G, ctl);
  // winglets
  const wl = (g, k, K) => w.M.forEach((m, i) => { const s = i ? -1 : 1, le0 = W.le(7.24), y0 = W.y(7.24), c0 = W.ch(7.24); skin(g, (t, cx, cy) => { const c = c0 * lerp(0.96, 0.44, t); return [s * (7.24 + 0.24 * t * t + 0.05 * t) - s * cy * c, y0 + 1.02 * t + 0.02, le0 - 0.03 - 0.92 * t - cx * c]; }, () => foil(0.085), 0, 1, k, 1, K, (t, c) => uvp(px(R.spt, c, 1 - t))); }); wl(G, n(6), n(10));
  finPart(n, JET_FIN, G, ctl); stabPart(n, JET_STAB, G, ctl); G.pill([0, 4.71, -6.92], [0.13, 0.12, 1.0], 0.85, sw('white'), n(16));
  const EN = [[1.36, 2.33, -2.5], [-1.36, 2.33, -2.5]]; for (const [x, y, z] of EN) { jetEngine(G, n, x, y, z); const s = Math.sign(x); skin(G, (t, cx, cy) => { const c = lerp(1.75, 1.5, t); return [s * lerp(0.62, 0.9, t), lerp(2.24, 2.3, t) + cy * c * 0.9, -3.0 - cx * c]; }, () => foil(0.11), 0, 1, 3, 1, n(8), () => sw('white')); }
  // legs: the nose wheel, and the main wheels under the wings
  for (const s of [1, -1]) { const { g, at } = leg(n, s * 1.42, -1.25, 0.98, 0.28, 0.17, true, { in: -s * 0.02, fat: 0.062 }); g.box([s * 1.62, 0.66, -1.25], [0.02, 0.5, 0.42], sw('white')); gear.push({ geo: g.build(at), at, kind: 'post', side: s, fold: 'in' }); }
  { const { g, at } = leg(n, 0, 5.05, 0.98, 0.21, 0.12, true, { fat: 0.045, brace: -0.4 }); for (const s of [1, -1]) g.box([s * 0.17, 0.82, 5.2], [0.015, 0.22, 0.55], sw('a1')); gear.push({ geo: g.build(at), at, kind: 'oleo', side: 0, fold: 'back' }); }
  G.tube([[0.34, 1.36, 6.5], [0.42, 1.33, 6.52], [0.42, 1.33, 6.75]], 0.012, 6, sw('metal')); G.tube([[-0.34, 1.36, 6.5], [-0.42, 1.33, 6.52], [-0.42, 1.33, 6.75]], 0.012, 6, sw('metal')); G.surf(3, 8, (u, v) => { const a = v * TAU, c = lerp(0.13, 0.07, u); return [Math.cos(a) * 0.012, 2.67 + 0.24 * u, 1.9 - 0.14 * u + Math.sin(a) * c]; }, sw('white'));
  const cab = deck(n, C, F, { back: 3.25, nose: 5.7, roof: 4.62, sill: (z) => lerp(1.95, 1.86, clamp((z - 4.4) / 1.2, 0, 1)), floor: 1.02, top: 2.38, x: 0.36, y: 1.28, z: 4.0, pw: 0.6, py0: 1.42, py1: 1.83, pz: 4.98, hood: 5.35, cg, posts: [[[5.36, 0, 0], [4.62, 0, 0], 0.03], [[5.22, 2.0, 1], [4.6, 2.36, 1], 0.034], [[4.42, 1.97, 1], [4.12, 2.4, 1], 0.028], [[5.24, 2.0, 1], [4.0, 1.97, 1], 0.022]] });
  // steps at the door: only there while it stands with nobody on board
  const st = new Geo(); for (let i = 0; i < 5; i++) st.box([1.02 + i * 0.24, 0.86 - i * 0.175, 3.24], [0.24, 0.035, 0.62], sw('a3')); for (const z of [2.92, 3.56]) { st.tube([[0.9, 0.96, z], [2.1, 0.08, z]], 0.028, 6, sw('white')); st.tube([[0.92, 1.72, z], [2.06, 0.9, z], [2.1, 0.1, z]], 0.016, 6, sw('chrome')); } st.box([0.9, 1.7, 3.24], [0.03, 1.42, 0.74], sw('black'));
  const far = new Geo(); hull(far, F, Z, 26, 16); w.full(far, 4, 5); wl(far, 2, 4); finPart(n, JET_FIN, far, null, true); stabPart(n, JET_STAB, far, null, true); for (const [x, y, z] of EN) { turn(far, x, y, z, [[0, 0.41], [-0.5, 0.52], [-1.6, 0.49], [-2.45, 0.33]], 4, 10, sw('white')); disc(far, x, y, z - 0.02, 0.4, 10, sw('black')); far.box([Math.sign(x) * 0.8, 2.28, -3.8], [0.4, 0.14, 1.5], sw('white')); } const farG = far.build(cg);
  const legs = new Geo(); for (const s of [1, -1]) { legs.tube([[s * 1.42, 0.98, -1.25], [s * 1.42, 0.28, -1.25]], 0.06, 4, sw('white'), false); turn2(legs, s * 1.42, 0.28, -1.25, 0.28, 0.32); } legs.tube([[0, 0.98, 5.05], [0, 0.2, 5.05]], 0.05, 4, sw('white'), false); turn2(legs, 0, 0.21, 5.05, 0.21, 0.24);
  const pr = new Geo(); spinner(pr, 0, 0, 0.1, 0.2, (u) => (u > 0.55 ? sw('white') : sw('dark')), n(14)); blades(pr, 14, 0.37, 0.08, 0.13, 3, 9); const b = (g) => g.build(cg);
  return { cg, canvas: paintJet(F, o.tex || 1), body: b(G), glass: null, cabin: b(C), far: farG, farLegs: b(legs), stairs: b(st), prop: pr.build([0, 0, 0]), hubs: EN.map(([x, y, z]) => [x, y, z - 0.52]), disc: null, jet: true, ctl, gear, ...cab,
    seat: [0.36, 1.28, 4.05], floor: 1.02, eye: [0.36, 2.12, 4.0], view: { pitch: -0.1, fov: 10 }, exit: [2.5, 3.25], door: [2.2, 0, 3.24], cols: [[0.85, 0.88, 6.4, 0, 1.75, 0.2], [7.3, 0.12, 0.95, 0, 1.15, -0.6], [2.45, 0.08, 0.5, 0, 4.7, -7], [0.09, 1.05, 0.9, 0, 3.6, -6.2], [1.86, 0.5, 1.2, 0, 2.33, -3.7]],
    lamps: [[[7.5, 2.1, -3.2], [1, 0.05, 0.03]], [[-7.5, 2.1, -3.2], [0.05, 1, 0.25]], [[0, 4.72, -7.95], [1, 0.95, 0.85]]], strobes: [[7.45, 1.35, -2.4], [-7.45, 1.35, -2.4], [0, 2.95, 1.7]], landing: [0, 0.75, 5.2], tips: [[7.5, 2.2, -3.3], [-7.5, 2.2, -3.3]], exhaust: [1.36, 2.33, -5], smokeFrom: [1.36, 2.4, -4.6] };
}
const turn2 = (G, x, y, z, r, w) => G.surf(1, 10, (u, v) => [x + (u - 0.5) * w, y + Math.cos(v * TAU) * r, z + Math.sin(v * TAU) * r], sw('rubber')); // a plain wheel for the far version

// ================================================================ PELICAN T2
const PAL_PEL = { white: '#f3f1ea', under: '#d9d8d2', a1: '#0f8b8d', a2: '#ffb81c', a3: '#0a5f66', dark: '#24272a', black: '#0b0c0e', rubber: '#1b1b1c', metal: '#8f9499', chrome: '#cfd3d6', yellow: '#ffb81c', grey: '#656c72', skin: '#f3f1ea', red: '#c0392b', cabin: '#8a8f94', glass: '#121a22' };
const PEL_KEYS = [[6.1, 0.05, 1.42, 1.5, 1.34, 2.2, 2.2], [5.95, 0.26, 1.42, 1.66, 1.14, 2.4, 2.4], [5.45, 0.47, 1.44, 1.82, 0.95, 2.8, 2.8], [4.75, 0.62, 1.47, 1.95, 0.83, 3, 3.2], [4.25, 0.71, 1.5, 2.1, 0.78, 3, 3.4], [3.75, 0.77, 1.55, 2.5, 0.75, 3, 3.6], [3.3, 0.8, 1.58, 2.66, 0.74, 3.4, 3.8], [2.4, 0.82, 1.6, 2.7, 0.73, 3.8, 4], [-1.6, 0.82, 1.6, 2.7, 0.73, 3.8, 4], [-2.8, 0.78, 1.68, 2.7, 0.92, 3.5, 3.5], [-4.4, 0.56, 1.9, 2.66, 1.36, 3, 2.9], [-6, 0.28, 2.12, 2.58, 1.86, 2.4, 2.4], [-6.9, 0.07, 2.3, 2.5, 2.18, 2, 2]];
const PEL_WING = { root: 0.01, tip: 8.4, le: (x) => 1.78 - 0.02 * x, ch: (x) => (x < 4.6 ? 1.98 : lerp(1.98, 1.5, (x - 4.6) / 3.8)), y: (x) => 2.78 + x * 0.034, tw: () => 0.03 };
const PEL_FIN = { y0: 2.5, y1: 5.15, r0: 2.72, r1: 4.98, hinge: 0.62, th: 0.11, le: spline([[2.5, -3.9], [2.75, -4.75], [3.2, -5.2], [5.15, -6.02]]), te: (y) => lerp(-7.05, -7.3, clamp((y - 2.5) / 2.65, 0, 1)), zA: -3.8, zB: -7.4, yA: 2.45, yB: 5.2 };
const PEL_STAB = { tip: 3.15, e0: 0.28, e1: 2.9, hinge: 0.62, th: 0.1, y: () => 2.72, le: (x) => -5.45 - x * 0.06, ch: (x) => lerp(1.62, 1.22, x / 3.15) };
function paintPelican(F, k) {
  const P = PAL_PEL, A = new Atlas(k, P, F), g = A.g, r = R.fus, B = brushes(A);
  A.clip(r, () => {
    g.fillStyle = P.white; g.fillRect(...r); const hi = spline([[6.1, 1.25], [4.5, 1.12], [2, 1.1], [-1.6, 1.16], [-3.2, 1.5], [-4.8, 2.05], [-6.9, 2.5]]); A.band(6.1, -6.9, () => 0, hi, P.a1, 80); A.band(6.1, -6.9, (z) => hi(z), (z) => hi(z) + 0.13, P.a2, 80); A.band(6.1, -6.9, (z) => hi(z) + 0.165, (z) => hi(z) + 0.195, P.a1, 80);
    for (const z of [2.35, 1.5, 0.65, -0.2, -1.05, -1.9]) B.window(z, 1.98, 0.48, 0.46, 0.42);
    B.pane([[4.3, 10.012], [4.28, 10.09], [4.16, 1.96], [3.62, 2.36], [3.58, 10.09], [3.6, 10.012]]); B.pane([[4.08, 1.86], [3.56, 2.36], [2.98, 2.4], [2.98, 1.72], [3.7, 1.68]]);
    g.fillStyle = '#24272a'; g.beginPath(); for (let i = 0; i <= 14; i++) g.lineTo(...A.atV(lerp(5.7, 4.35, i / 14), 0.5 - 0.09)); for (let i = 14; i >= 0; i--) g.lineTo(...A.atV(lerp(5.7, 4.35, i / 14), 0.5 + 0.09)); g.fill();
    for (const z of [4.6, 2.85, 1.05, -0.65, -2.4, -3.8, -5.2]) A.ring(z, 7); A.line(4.5, -5.6, (z) => lerp(F.BO(z), F.TO(z), 0.93), 8); B.door(-2.05, -3.05, 0.98, 2.3, 1); B.door(3.45, 2.95, 1.0, 1.62, 1); B.door(3.45, 2.95, 1.0, 1.62, -1);
    A.text('ISLA AIR', 0.25, 2.43, 0.25, P.a3, 'italic 800'); A.text('PS-T2P', -4.35, 1.62, 0.24, '#ffffff'); A.text('PELICAN T2', 5.0, 1.32, 0.1, P.a3, '800'); for (const v of [0.03, 0.97]) A.smear(A.atV(4, 0)[0], r[1] + v * 620, 760, 44, 'rgba(30,24,18,.25)', 40); B.dust(220, 0.05);
  });
  for (const [rg, top] of [[R.wt, 1], [R.wb, 0]]) A.wing(rg, (q, at) => {
    q.fillStyle = top ? P.white : '#cfd1cf'; q.fillRect(rg[0] - 3, rg[1] - 3, rg[2] + 6, rg[3] + 6); const X = (x) => x / 8.4; q.fillStyle = '#17191b'; q.fillRect(at(X(2.9), 0)[0], rg[1] - 3, 600, rg[3] * 0.055 + 3); q.fillStyle = P.a2; q.fillRect(at(X(7.5), 0)[0], rg[1] - 3, 160, rg[3] + 6); q.fillStyle = P.a1; q.fillRect(at(X(7.36), 0)[0], rg[1] - 3, 9, rg[3] + 6);
    const jl = (x, c0, c1, rv) => A.joint([at(X(x), c0), at(X(x), c1)], rv); for (const x of [0.8, 1.6, 2.9, 3.8, 4.6, 5.4, 6.2, 7]) jl(x, 0.02, 0.72, 7); A.joint([at(0, 0.28), at(1, 0.28)], 8); A.joint([at(0, 0.6), at(1, 0.6)], 9); A.joint([at(X(0.9), 0.73), at(X(7.9), 0.73)], 0, 0.8); if (!top) { q.fillStyle = P.a3; q.font = '800 86px Inter, Arial'; q.textAlign = 'center'; q.textBaseline = 'middle'; q.save(); q.translate(...at(X(5.6), 0.36)); q.fillText('PS-T2P', 0, 0); q.restore(); }
  });
  A.clip(R.fin, (q) => { q.fillStyle = P.a1; q.fillRect(1486, 0, 304, 314); const f = (z, y) => px(R.fin, (PEL_FIN.zA - z) / (PEL_FIN.zA - PEL_FIN.zB), (PEL_FIN.yB - y) / (PEL_FIN.yB - PEL_FIN.yA)); q.fillStyle = P.a2; q.beginPath(); for (const p of [f(-3.8, 2.45), f(-7.4, 3.0), f(-7.4, 2.72), f(-3.8, 2.3)]) q.lineTo(...p); q.fill();
    // a pelican
    q.save(); q.translate(...f(-6.25, 4.05)); q.scale(1.25, 1.25); q.fillStyle = '#fff'; q.beginPath(); q.moveTo(-34, 14); q.quadraticCurveTo(-30, -6, -8, -8); q.quadraticCurveTo(-4, -26, 8, -28); q.quadraticCurveTo(20, -28, 18, -18); q.lineTo(12, -14); q.quadraticCurveTo(10, 2, 14, 10); q.quadraticCurveTo(4, 24, -14, 22); q.closePath(); q.fill(); q.fillStyle = P.a2; q.beginPath(); q.moveTo(17, -23); q.lineTo(50, -8); q.quadraticCurveTo(34, 4, 17, -13); q.fill(); q.fillStyle = P.dark; q.beginPath(); q.arc(12, -22, 2, 0, 7); q.fill(); q.strokeStyle = P.a1; q.lineWidth = 2.4; q.beginPath(); q.moveTo(-28, 10); q.quadraticCurveTo(-10, 10, 2, 0); q.stroke(); q.restore();
    A.joint([f(-6.45, 2.7), f(-6.8, 5)], 0, 0.7); for (const y of [3.1, 3.7, 4.3]) A.joint([f(-4.8, y), f(-6.6, y)], 8); });
  A.clip(R.stb, (q) => { q.fillStyle = P.white; q.fillRect(1486, 314, 382, 172); const f = (x, c) => px(R.stb, x / 3.15, c); q.fillStyle = '#17191b'; q.fillRect(1486, 314, 382, 11); q.fillStyle = P.a2; q.fillRect(f(2.75, 0)[0], 314, 120, 172); A.joint([f(0, 0.62), f(3, 0.62)], 0, 0.8); for (const x of [0.6, 1.2, 1.8, 2.4]) A.joint([f(x, 0.05), f(x, 1)], 8); }); return A.canvas;
}
export function buildPelican(o) {
  const q = o.lean ? 0.55 : 1, n = (x) => Math.max(3, Math.round(x * q)), F = fuselage(PEL_KEYS, [[6.1, 1.5], [4.4, 1.8], [3, 1.75], [-6.9, 2.3]]), Z = rows(PEL_KEYS), cg = [0, 1.72, 0.45], G = new Geo(), C = new Geo(true), ctl = [], gear = [], W = PEL_WING;
  hull(G, F, Z, n(56), n(44)); const w = wings(n, W, { th: () => 0.155, camber: 0.028, cut: 0.73, flap: [0.9, 4.9], ail: [5, 7.9], round: 0.25 }, G, ctl); G.pill([0, 2.74, 0.8], [0.62, 0.17, 1.35], 0.55, sw('white'), n(18));
  finPart(n, PEL_FIN, G, ctl); stabPart(n, PEL_STAB, G, ctl);
  const HUB = [[2.35, 2.62, 3.1], [-2.35, 2.62, 3.1]], nac = [[0, 0.24], [-0.1, 0.32], [-0.5, 0.4], [-1.2, 0.44], [-2.2, 0.42], [-3, 0.32], [-3.7, 0.12], [-3.85, 0.02]];
  for (const [x, y, z] of HUB) { const s = Math.sign(x); turn(G, x, y, z, nac, n(20), n(24), (a) => sw(a > -0.18 ? 'chrome' : a > -1.05 ? 'a2' : a > -1.13 ? 'a1' : 'white'), { wy: 1.12 }); G.pill([x, y - 0.36, z - 0.42], [0.19, 0.12, 0.34], 0.7, sw('dark'), n(12)); for (const e of [1, -1]) G.tube([[x + e * 0.4, y - 0.02, z - 0.9], [x + e * 0.52, y - 0.05, z - 1.05], [x + e * 0.55, y - 0.07, z - 1.4]], 0.06, 8, sw('dark'));
    G.tube([[s * 0.76, 0.98, 0.95], [s * 3.55, 2.83, 1.0]], 0.045, 8, sw('a2')); G.tube([[s * 0.76, 0.98, 0.75], [s * 3.55, 2.83, 0.45]], 0.028, 7, sw('white')); }
  for (const s of [1, -1]) { const g = new Geo(), at = [s * 0.7, 0.95, -0.3]; g.surf(n(5), 10, (u, v) => { const a = v * TAU, c = lerp(0.17, 0.11, u), t = lerp(0.05, 0.035, u); return [s * lerp(0.62, 1.5, u), lerp(0.95, 0.38, u) + Math.sin(a) * t, -0.3 + Math.cos(a) * c]; }, sw('a1')); wheel(g, s * 1.62, 0.36, -0.3, 0.36, 0.24, n(22)); gear.push({ geo: g.build(at), at, kind: 'leg', side: s, arm: 0.95 }); }
  { const { g, at } = leg(n, 0, 4.72, 0.86, 0.29, 0.2, false, { fat: 0.05, brace: -0.35 }); for (const s of [1, -1]) g.tube([[s * 0.02, 0.62, 4.72], [s * 0.14, 0.56, 4.72], [s * 0.14, 0.29, 4.72]], 0.024, 6, sw('metal')); gear.push({ geo: g.build(at), at, kind: 'oleo', side: 0 }); }
  G.tube([[0.5, 1.2, 5.3], [0.6, 1.15, 5.35], [0.6, 1.15, 5.7]], 0.012, 6, sw('metal')); for (const z of [1.6, -2.2]) G.surf(3, 8, (u, v) => { const a = v * TAU, c = lerp(0.14, 0.07, u); return [Math.cos(a) * 0.012, 2.72 + 0.3 * u + (z > 0 ? 0.16 : 0), z - 0.16 * u + Math.sin(a) * c]; }, sw('white')); G.tube([[0.8, 0.62, -2.35], [0.98, 0.5, -2.35], [0.98, 0.5, -2.85], [0.8, 0.62, -2.85]], 0.018, 6, sw('metal'));
  const cab = deck(n, C, F, { back: 2.35, nose: 4.7, roof: 3.5, sill: (z) => lerp(1.72, 1.86, clamp((z - 3) / 1.2, 0, 1)), floor: 0.95, top: 2.42, x: 0.37, y: 1.22, z: 3.0, pw: 0.62, py0: 1.36, py1: 1.76, pz: 3.98, hood: 4.4, cg, posts: [[[4.3, 0, 0], [3.58, 0, 0], 0.034], [[4.16, 1.94, 1], [3.58, 2.42, 1], 0.036], [[3.0, 1.74, 1], [2.98, 2.42, 1], 0.03], [[4.18, 1.94, 1], [3.0, 1.74, 1], 0.024]] });
  const far = new Geo(); hull(far, F, Z, 20, 16); w.full(far, 4, 4); finPart(n, PEL_FIN, far, null, true); stabPart(n, PEL_STAB, far, null, true);
  for (const [x, y, z] of HUB) { const s = Math.sign(x); turn(far, x, y, z, [[0, 0.24], [-0.5, 0.4], [-2.2, 0.42], [-3.85, 0.02]], 4, 9, (a) => sw(a > -1.1 ? 'a2' : 'white')); far.tube([[s * 0.76, 0.98, 0.9], [s * 3.55, 2.83, 0.9]], 0.05, 4, sw('a2'), false); far.tube([[s * 0.62, 0.95, -0.3], [s * 1.5, 0.38, -0.3]], 0.07, 4, sw('a1'), false); turn2(far, s * 1.62, 0.36, -0.3, 0.36, 0.24); } far.tube([[0, 0.86, 4.72], [0, 0.3, 4.72]], 0.05, 4, sw('white'), false); turn2(far, 0, 0.29, 4.72, 0.29, 0.2);
  const pr = new Geo(); spinner(pr, 0, 0, 0.25, 0.46, (u) => (u > 0.72 ? sw('a1') : u > 0.02 ? sw('a2') : sw('metal')), n(20)); blades(pr, 4, 1.2, 0.17, 0.25, n(10), 0.88); const b = (g) => g.build(cg);
  return { cg, canvas: paintPelican(F, o.tex || 1), body: b(G), glass: null, cabin: b(C), far: b(far), prop: pr.build([0, 0, -0.1]), hubs: HUB, disc: discGeo(1.2, 4, o.lean ? 36 : 60), ctl, gear, ...cab,
    seat: [0.37, 1.22, 3.05], floor: 0.95, eye: [0.37, 2.06, 3.02], view: { pitch: -0.1, fov: 8 }, exit: [1.9, -2.6], door: [1.7, 0, -2.55], cols: [[0.8, 0.95, 5.6, 0, 1.7, 0.1], [8.4, 0.14, 1, 0, 2.95, 0.85], [3.1, 0.08, 0.7, 0, 2.72, -6.2], [0.09, 1.2, 1, 0, 3.8, -6.2]],
    lamps: [[[8.42, 3.08, 1.2], [1, 0.05, 0.03]], [[-8.42, 3.08, 1.2], [0.05, 1, 0.25]], [[0, 2.5, -7.0], [1, 0.95, 0.85]]], strobes: [[8.4, 3.1, 0.6], [-8.4, 3.1, 0.6], [0, 5.22, -6.6]], landing: [0, 1.0, 5.6], tips: [[8.4, 3.05, 0], [-8.4, 3.05, 0]], exhaust: [2.9, 2.55, 1.7], smokeFrom: [2.35, 2.7, 1.8] };
}

// ================================================================ airliners at the gates: outside only, two liveries
const LINER_KEYS = [[17.2, 0.05, 3.1, 3.2, 3.0, 2, 2], [16.95, 0.42, 3.12, 3.6, 2.72, 2, 2], [16.2, 0.95, 3.2, 4.2, 2.36, 2, 2], [15, 1.42, 3.35, 4.95, 2.02, 2, 2], [13.6, 1.76, 3.45, 5.5, 1.82, 2, 2], [12, 1.94, 3.55, 5.68, 1.72, 2, 2], [8, 1.98, 3.6, 5.72, 1.7, 2, 2], [-6, 1.98, 3.6, 5.72, 1.7, 2, 2], [-9, 1.86, 3.8, 5.7, 1.95, 2, 2], [-12.5, 1.3, 4.3, 5.6, 2.95, 2, 2], [-15.6, 0.66, 4.85, 5.42, 4.1, 2, 2], [-17.4, 0.2, 5.15, 5.35, 4.95, 2, 2]];
const LINER_WING = { root: 1.2, tip: 17, le: (x) => lerp(4.6, -5.2, (x - 1.2) / 15.8), ch: (x) => (x < 6 ? lerp(7.4, 4.1, (x - 1.2) / 4.8) : lerp(4.1, 1.55, (x - 6) / 11)), y: (x) => 2.3 + (x - 1.2) * 0.088, tw: (x) => lerp(0.04, -0.02, (x - 1.2) / 15.8) };
export const LIVERY = { solana: { name: 'SOLANA', a1: '#e8505b', a2: '#f9a03f', a3: '#7a1f3d', white: '#f5f3ee' }, bahia: { name: 'BAHIA', a1: '#0b6e99', a2: '#35c4c0', a3: '#0a3d5c', white: '#f3f5f6' } };
export function buildLiner(o) {
  const L = LIVERY[o.livery] || LIVERY.solana, pal = { ...PAL_JET, ...L }, F = fuselage(LINER_KEYS, [[17.2, 3.1], [-17.4, 5.2]]), Z = rows(LINER_KEYS), G = new Geo(), n = (x) => Math.max(3, Math.round(x * (o.lean ? 0.6 : 1))), A = new Atlas(o.tex || 1, pal, F), g = A.g, B = brushes(A), P = pal, FIN = { y0: 5.4, y1: 11.6, th: 0.1, le: spline([[5.4, -9.4], [6, -10.9], [11.6, -15.6]]), te: (y) => lerp(-16.4, -17.7, (y - 5.4) / 6.2), zA: -9.3, zB: -17.8, yA: 5.3, yB: 11.7 }, STB = { tip: 6.2, th: 0.09, y: (x) => 5.0 + x * 0.09, le: (x) => -13.2 - x * 0.55, ch: (x) => lerp(3.6, 1.3, x / 6.2) };
  A.clip(R.fus, () => { g.fillStyle = P.white; g.fillRect(...R.fus); const hi = spline([[17.2, 2.4], [10, 2.35], [-4, 2.4], [-8, 3.1], [-12, 4.6], [-15, 5.8]]); A.band(17.2, -17.4, () => 0, (z) => Math.min(2.3, hi(z)), '#c9cdd0', 90); A.band(-4, -17.4, (z) => hi(z), () => 9, P.a1, 60); A.band(0, -17.4, (z) => hi(z) - 0.34 * sst(0, -5, z), (z) => hi(z), P.a2, 60); for (let z = 11.4; z > -10.8; z -= 0.82) B.window(z, 4.28, 0.3, 0.42, 0.9); B.pane([[15.25, 10.012], [15.2, 10.075], [15.0, 4.38], [14.35, 4.72], [14.3, 10.075], [14.3, 10.012]]); B.pane([[14.92, 4.3], [14.3, 4.68], [13.7, 4.72], [13.65, 4.3]]); for (const [z, y0, y1] of [[12.7, 2.95, 4.85], [-10.6, 3.0, 4.8]]) for (const s of [1, -1]) B.door(z + 0.42, z - 0.42, y0, y1, s); A.text(L.name, 7.6, 4.98, 0.85, P.a3, 'italic 800'); for (const z of [9.8, 5.5, 1, -3.5, -8]) A.ring(z, 0); });
  for (const [rg, top] of [[R.wt, 1], [R.wb, 0]]) A.wing(rg, (q, at) => { q.fillStyle = top ? '#d8dbdd' : '#bfc4c7'; q.fillRect(rg[0] - 3, rg[1] - 3, rg[2] + 6, rg[3] + 6); q.fillStyle = '#8f959a'; q.fillRect(rg[0] - 3, rg[1] - 3, rg[2] + 6, 16); A.joint([at(0, 0.7), at(0.95, 0.7)], 0, 0.8); for (const x of [0.15, 0.3, 0.45, 0.6, 0.75, 0.9]) A.joint([at(x, 0.08), at(x, 1)], 0); });
  A.clip(R.fin, (q) => { q.fillStyle = P.a1; q.fillRect(1486, 0, 304, 314); q.fillStyle = P.a2; q.beginPath(); q.arc(1650, 150, 62, 0, 7); q.fill(); q.fillStyle = P.white; for (let i = 0; i < 4; i++) q.fillRect(1590, 156 + i * 14, 120, 6); }); A.clip(R.stb, (q) => { q.fillStyle = '#d8dbdd'; q.fillRect(1486, 314, 382, 172); }); A.clip(R.spt, (q) => { q.fillStyle = P.a1; q.fillRect(1486, 486, 252, 138); });
  hull(G, F, Z, n(44), n(28)); const w = wings(n, LINER_WING, { th: (x) => lerp(0.14, 0.1, x / 17), camber: 0.015, round: 0.3 }); w.full(G, n(9), n(12)); G.pill([0, 2.05, -0.6], [1.9, 0.62, 6], 0.6, sw('under'), n(18)); finPart(n, FIN, G, null, true); stabPart(n, STB, G, null, true);
  w.M.forEach((m, i) => { const s = i ? -1 : 1, W = LINER_WING; skin(G, (t, cx, cy) => { const c = 1.5 * lerp(1, 0.42, t); return [s * (16.95 + 0.5 * t) - s * cy * c, W.y(17) + 2.2 * t, W.le(17) - 1.7 * t - cx * c]; }, () => foil(0.09), 0, 1, 3, 1, 5, (t, c) => uvp(px(R.spt, c, 1 - t))); });
  for (const s of [1, -1]) { const x = s * 5.7, y = 1.62, z = 5.6; turn(G, x, y, z, [[0, 0.98], [-0.15, 1.08], [-0.7, 1.2], [-1.8, 1.2], [-3, 1.0], [-3.6, 0.86]], n(12), n(22), (a) => sw(a > -0.3 ? 'chrome' : 'a1')); turn(G, x, y, z, [[0, 0.98], [-0.5, 0.94], [-1.0, 0.96]], 3, n(18), sw('dark'), { inward: true }); disc(G, x, y, z - 0.95, 0.96, n(18), sw('black')); turn(G, x, y, z, [[-0.55, 0.02], [-0.7, 0.2], [-0.95, 0.32]], 3, n(12), sw('grey')); disc(G, x, y, z - 3.55, 0.86, n(16), sw('dark'), true); turn(G, x, y, z, [[-3.5, 0.6], [-4.1, 0.5], [-4.7, 0.05]], 4, n(12), sw('metal')); G.box([x, 2.55, 2.6], [0.34, 0.9, 4.2], sw('under')); }
  for (const s of [1, -1]) { G.tube([[s * 3.4, 2.3, -2.4], [s * 3.4, 0.5, -2.4]], 0.16, 8, sw('metal')); for (const d of [-0.42, 0.42]) wheel(G, s * 3.4 + d, 0.56, -2.4, 0.56, 0.4, n(18)); } G.tube([[0, 2, 12.4], [0, 0.4, 12.4]], 0.11, 8, sw('metal')); for (const d of [-0.24, 0.24]) wheel(G, d, 0.4, 12.4, 0.4, 0.24, n(16)); return { canvas: A.canvas, body: G.build() };
}

BIG.lumen = buildJet; BIG.pelican = buildPelican;
export { wings, stabPart, leg, turn, disc, turn2 }; // for aircraft-fighter.js
