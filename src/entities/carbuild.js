// Builds the mesh of one kind of car from its design (cardesign.js): lod 0 = standing next to it, 1 = across the street, 2 = far away.
// All three come from the same smooth sheets, so they have the same outline and the same highlights and can be swapped unseen.
// Axes: +z forward, +y up, +x = the car's left (driver's side). y = 0 is the road. No three.js in here.
import { sat, sm, mix, spline, ring, even, lengthOf, Sheet, outline, Patch, chains, Skin } from './carsurface.js';

// kinds of surface (k): 0 plain · 1 paint, with door gaps · 2 lacquered (clear coat) · 3 picture from the detail atlas · 4 the same, lacquered · 5 second paint colour
// lamps (l): 1 front lamp picture · 2 rear lamp picture · 3 brake light · 4 / 5 siren red / blue · 6 roof sign · 7 side marker · 8 reversing light · 9 whole lens white (far)
export const MAT = {
  paint: { c: [1, 1, 1], r: 0.32, k: 1 }, paint2: { c: [1, 1, 1], r: 0.32, k: 5 }, black: { c: [0.017, 0.017, 0.018], r: 0.6 }, gloss: { c: [0.006, 0.006, 0.007], r: 0.1, k: 2 }, rubber: { c: [0.011, 0.011, 0.011], r: 0.75 }, dark: { c: [0.007, 0.007, 0.008], r: 0.95, ao: 0.35 },
  chrome: { c: [0.66, 0.67, 0.69], r: 0.09, m: 1 }, satin: { c: [0.36, 0.37, 0.39], r: 0.34, m: 1 }, steel: { c: [0.2, 0.2, 0.21], r: 0.45, m: 1 }, tyre: { c: [0.0125, 0.0125, 0.013], r: 0.84 }, mirror: { c: [0.8, 0.82, 0.84], r: 0.02, m: 1 }, white: { c: [0.78, 0.78, 0.76], r: 0.4, k: 2 },
  tex: { c: [1, 1, 1], r: 0.5, k: 3 }, lens: { c: [1, 1, 1], r: 0.12, k: 4 }, rim: { c: [1, 1, 1], r: 0.24, m: 0.9, k: 1 },
  front: { c: [0.006, 0.007, 0.007], r: 0.03, g: 1, ao: 0.2 }, side: { c: [0.006, 0.007, 0.007], r: 0.03, g: 1, ao: 0.34 }, privacy: { c: [0.004, 0.0045, 0.005], r: 0.03, g: 1, ao: 0.78 }, clear: { c: [0.02, 0.02, 0.022], r: 0.03, g: 1, ao: 0.06 }, solid: { c: [0.012, 0.0135, 0.015], r: 0.04, k: 2 },
};
const TRIM = { dark: { c: [0.05, 0.049, 0.049], r: 0.8 }, grey: { c: [0.15, 0.147, 0.141], r: 0.85 }, beige: { c: [0.3, 0.235, 0.165], r: 0.7 }, tan: { c: [0.24, 0.115, 0.05], r: 0.6 }, red: { c: [0.2, 0.018, 0.016], r: 0.6 }, white: { c: [0.55, 0.52, 0.46], r: 0.6 } };

const LODS = [
  { nose: 11, tail: 9, step: 0.118, v: [0, 0.8, 1.6, 2.6, 3.7, 4.8, 6, 6.6, 7, 7.4, 8.1, 8.9, 9.6, 10.1, 10.55, 11, 11.8, 12.8, 13.9, 15], cn: 8, cs: 0.115, ct: 7, cv: [0.6, 1.4, 2.3, 3.3, 4.2, 5, 5.5, 6, 6.6, 7.4, 8.6, 10], round: 1 },
  { nose: 7, tail: 6, step: 0.24, v: [0, 1.3, 3, 5, 6.6, 7.4, 8.6, 10, 11, 12.4, 15], cn: 5, cs: 0.26, ct: 5, cv: [0.6, 2, 3.8, 5, 6, 7.2, 10], round: 0.6 },
  { nose: 4, tail: 4, step: 0.55, v: [0, 2, 6, 9, 11, 15], cn: 3, cs: 0.6, ct: 3, cv: [0.6, 3, 5.2, 6.4, 10], round: 0.4 },
];

// ---------- the two sheets ----------
const JS = 12, CAP = [0.2, 0.45, 0.74, 1]; // rails round the body from the lower edge to the bonnet edge, then rows to the middle of the car
export function lowerSheet(T, D) {
  const zf = D.ends ? D.ends[1] : T.L / 2 + D.shift, zr = D.ends ? D.ends[0] : -T.L / 2 + D.shift, R = ring({ zf, zr, w: T.W / 2, ...D.plan }), line = [...R[0], ...R[1].slice(1), ...R[2].slice(1)], NU = 90, pts = even(line, NU), belt = spline(D.belt), low = spline(D.low), top = spline(D.top), S = new Sheet(NU, JS + CAP.length);
  const du = lengthOf(line) / (NU - 1), E = [];
  for (let i = 0; i < NU; i++) {
    const p = pts[i], a = i ? pts[i - 1] : [-pts[1][0], pts[1][1]], b = i < NU - 1 ? pts[i + 1] : [-pts[NU - 2][0], pts[NU - 2][1]], l = Math.hypot(b[0] - a[0], b[1] - a[1]), nx = -(b[1] - a[1]) / l, nz = (b[0] - a[0]) / l;
    const f = sm(0.1, 0.9, nz), r = sm(0.1, 0.9, -nz), s = 1 - f - r, ys = belt(p[1]), yb = low(p[1]);
    for (let j = 0; j < JS; j++) { const d = f * D.nose[j][0] + r * D.tail[j][0] + s * D.side[j][0], h = f * D.nose[j][1] + r * D.tail[j][1] + s * D.side[j][1]; S.put(i, j, Math.max(0, p[0] - nx * d), yb + h * (ys - yb), p[1] - nz * d); }
    E.push(S.get(i, JS - 1));
  }
  const iw = E.findIndex((e) => e[2] < D.hoodEnd), it = E.findIndex((e) => e[2] < D.deckStart), n0 = E[0], n1 = E[NU - 1];
  for (let i = 0; i < NU; i++) { // bonnet and boot: straight rays from the edge to the middle line, fanning out round the corners
    const e = E[i], zm = i < iw ? mix(n0[2], E[iw][2], i / iw) : i > it ? mix(E[it][2], n1[2], (i - it) / (NU - 1 - it)) : e[2], near = i < iw ? sat((n0[2] - zm) / 0.14) : i > it ? sat((zm - n1[2]) / 0.14) : 1, ym = mix(i < iw ? n0[1] : n1[1], top(zm), near);
    CAP.forEach((t, j) => S.put(i, JS + j, e[0] * (1 - t), mix(e[1], ym, 1 - Math.pow(1 - t, 2.1)), mix(e[2], zm, t)));
  }
  S.seal(); S.du = du; S.pts = pts; S.uz = (z) => { let a = 0, b = NU - 1; while (b - a > 1) { const m = (a + b) >> 1; if (pts[m][1] > z) a = m; else b = m; } return a + sat((pts[a][1] - z) / (pts[a][1] - pts[b][1] || 1)); }; S.arc = (u) => u * du; S.total = (NU - 1) * du;
  S.zf = zf; S.zr = zr; S.belt = belt; S.low = low; return S;
}
const NF = 20, NS = 28, NR = 20; // nodes round the cabin: windscreen, side, rear window
export function cabinSheet(T, D) {
  const C = D.cabin, B = ring(C.base), R = ring(C.roof), node = (r) => [...even(r[0], NF), ...even(r[1], NS + 1).slice(1), ...even(r[2], NR).slice(1)], b = node(B), t = node(R), NU = b.length, foot = spline(C.foot), line = spline(C.line), H = [-0.14, 0.08, 0.32, 0.56, 0.78, 0.93, 1], G = [0.09, 0.26, 0.58, 1], S = new Sheet(NU, H.length + G.length), flow = C.flow || [0, 0, 0];
  for (let i = 0; i < NU; i++) {
    const p = b[i], q = t[i], ex = i < NF ? 1 - sm(NF * 0.45, NF + 1, i) : i > NF + NS - 1 ? sm(NF + NS - 2, NU - NR * 0.45, i) : 0, y0 = foot(p[1]), y1 = line(q[1]) - mix(C.crown ?? 0.07, 0.012, ex), k = mix(C.bulge[0], C.bulge[i < NU / 2 ? 1 : 2], ex);
    const c = flow[2] * sm(flow[0], flow[1], p[1]) * (1 - ex); // where the rear pillar runs out into the body it leans outwards at its foot
    H.forEach((h, j) => { const g = h < 0 ? h * (1 - k) : h - k * h * (1 - h), o = c * [1.3, 0.75, 0.24, 0.03, 0, 0, 0][j]; S.put(i, j, Math.max(0, mix(p[0], q[0], g) + o), mix(y0, y1, h), mix(p[1], q[1], g)); });
    const zm = i < NF ? mix(t[0][1], t[NF - 1][1], i / (NF - 1)) : i > NF + NS - 1 ? mix(t[NF + NS - 1][1], t[NU - 1][1], (i - NF - NS + 1) / (NR - 1)) : q[1];
    G.forEach((s, j) => S.put(i, H.length + j, q[0] * (1 - s), mix(y1, line(zm), 1 - Math.pow(1 - s, C.round || 2.6)), mix(q[1], zm, s)));
  }
  S.seal(); S.base = b; S.top = t; S.uz = (z, k = 0.3) => { let a = 0, c = NU - 1; while (c - a > 1) { const m = (a + c) >> 1; if (mix(b[m][1], t[m][1], k) > z) a = m; else c = m; } const za = mix(b[a][1], t[a][1], k), zc = mix(b[c][1], t[c][1], k); return a + sat((za - z) / (za - zc || 1)); }; S.line = line; S.foot = foot; return S;
}

const mirror = (h) => [...h, ...h.slice().reverse().filter((p) => p[0] > 1e-6).map((p) => [-p[0], p[1]])]; // half outline (middle to middle) -> whole
const insert = (list, x, gap) => { let k = -1, d = gap; list.forEach((y, i) => { if (Math.abs(y - x) < d && i && i < list.length - 1) { d = Math.abs(y - x); k = i; } }); if (k >= 0) list[k] = x; else list.push(x); list.sort((a, b) => a - b); };
const avg = (list, e) => list.reduce((s, q) => s + q[e], 0) / list.length;
const span = (a, b, n) => Array.from({ length: n + 1 }, (_, i) => mix(a, b, i / n));

export function buildCar(T, D, lod, tiles) {
  const Q = LODS[lod], K = new Skin(lod ? 9000 : 26000), L = lowerSheet(T, D), W2 = T.W / 2, near = lod === 0, no = [-1, -1], info = {};
  const line = tiles ? tiles.line : () => null, pic = tiles ? tiles.pic : () => () => null, wheels = [T.wb / 2, -T.wb / 2], Ra = T.r + (D.gap ?? 0.052), yw = T.r + (D.sit ?? 0.012), P = (m, o) => ({ ...m, ...o }), inner = TRIM[D.trim || 'dark'];
  // light from the sky does not reach under the car: darker towards the road and on faces that look down
  K.shade = (x, y, z, nx, ny) => 0.42 + 0.58 * sm(0.05, 0.62, y + ny * 0.18);

  // ----- lower body: base sheet plus wheel arch flares, creases, bonnet shape
  const [fa, ra, reach] = D.flare, cr = D.crease || [], hump = D.hump || [], o0 = [0, 0, 0];
  const lower = (u, v, o) => {
    L.at(u, v, o);
    if (v < 11) for (let i = 0; i < 2; i++) { const z = o[2] - wheels[i], y = o[1] - yw, r = Math.hypot(z, y), k = (i ? ra : fa) * (1 - sm(Ra + 0.01, Ra + reach, r)) * sm(0, 1.5, 11 - v); if (k > 0 && o[0] > W2 * 0.7) o[0] += k; }
    for (const [vc, w, a, z0, z1] of cr) { const t = 1 - Math.abs(v - vc) / w; if (t > 0) { const f = a * t * sm(z0, z0 + 0.5, o[2]) * (1 - sm(z1 - 0.5, z1, o[2])); if (o[0] > W2 * 0.6) o[0] += f; } }
    if (v > 11) for (const [x0, w, a, z0, z1] of hump) { const t = sat((x0 + w - o[0]) / w); o[1] += a * t * t * (3 - 2 * t) * sm(z0, z0 + 0.35, o[2]) * (1 - sm(z1 - 0.9, z1, o[2])); }
    return o;
  };
  const big = Math.max(1, (L.zf - L.zr) / 5.2), zc1 = L.zf - D.plan.cf * 0.92, zc2 = L.zr + D.plan.cr * 0.92, u1 = L.uz(zc1), u2 = L.uz(zc2), us = [...span(0, u1, Q.nose), ...span(u1, u2, Math.round((zc1 - zc2) / Q.step / big)).slice(1), ...span(u2, L.nu - 1, Q.tail).slice(1)], vs = Q.v.slice(); if (D.clad || D.sill) insert(vs, D.clad || D.sill, 0.5);
  const cuts = D.cuts || [], at = (r, tail) => (p, u) => r(tail ? L.total - u * L.du : u * L.du, p[1]); // outlines on nose and tail are given as [metres round the corner from the middle, height]
  if (lod < 2) for (const c of cuts) for (const q of c.pts) if (c.side) insert(us, L.uz(q[0]), near ? 0.45 : 0.9); else if (q[0] > 0.02) insert(us, c.tail ? L.nu - 1 - q[0] / L.du : q[0] / L.du, near ? 0.45 : 0.9);
  const body = new Patch(lower, us, vs, L.nu - 1, 15); let T0 = body.tris;
  const drop = (f) => { const r = body.cut(T0, f); T0 = r.out; return r; };

  // wheel arches: opening, folded edge, and a black housing that starts exactly at the edge
  {
    const r = drop((p, u, v) => (v > 11.2 || p[0] < W2 * 0.55 ? 1 : Math.min(Math.hypot(p[2] - wheels[0], p[1] - yw), Math.hypot(p[2] - wheels[1], p[1] - yw)) - Ra)), xi = W2 - (D.deep ?? 0.36);
    for (const c of chains(r.rim)) {
      if (D.clad) K.strip(body, c, lod < 2 ? [[0, -0.02, -1], [0, 0.004, -1], [0.004, 0.016, -0.3], [0.05, 0.014, 0.2], [0.075, 0.001, 0.5]] : [[0, -0.02, -1], [0, 0.014, -0.4], [0.07, 0.002, 0.4]], MAT.black); else K.strip(body, c, near ? [[0, -0.014, -1], [0, 0.001, -0.8], [0.006, 0.0045, -0.25], [0.02, 0.0005, 0]] : [[0, -0.014, -1], [0, 0.001, -0.6], [0.012, 0.001, 0]], MAT.paint, { uv: () => line('side', -9, 0) });
      const zm = body.P[c[c.length >> 1] * 3 + 2], zw = Math.abs(zm - wheels[0]) < Math.abs(zm - wheels[1]) ? wheels[0] : wheels[1], q = c.map((k) => { const a = k * 3; return [body.P[a] - body.N[a] * 0.013, body.P[a + 1] - body.N[a + 1] * 0.013, body.P[a + 2] - body.N[a + 2] * 0.013]; }), n = q.length;
      const flip = (q[n - 1][2] - q[0][2]) < 0; // the edge may run either way round
      K.grid(n, 2, (i, j) => (j ? [xi, q[i][1], q[i][2]] : q[i]), MAT.dark, { both: true, flip }); K.grid(n, 2, (i, j) => (j ? [xi, yw - 0.05, zw] : [xi, q[i][1], q[i][2]]), MAT.dark, { both: true, flip, flat: [1, 0, 0] });
    }
  }
  // floor pan: nobody looks through a car
  if (!D.ends) { const y = T.clear + 0.03, xi = W2 - (D.deep ?? 0.36), za = wheels[0] - Ra, zb = wheels[1] + Ra; K.face([-xi, y, L.zr + 0.16], [xi, y, L.zr + 0.16], [xi, y, L.zf - 0.2], [-xi, y, L.zf - 0.2], MAT.dark); K.face([xi, y, zb], [W2 - 0.1, y, zb], [W2 - 0.1, y, za], [xi, y, za], MAT.dark, { both: true }); }

  // ----- openings on nose and tail: lamps, grille, intakes, plate
  for (const c of cuts) {
    if (lod > (c.lod ?? 2)) continue; const f = outline(c.half ? mirror(c.pts) : c.pts, (c.r ?? 0.02) * Q.round), r = drop(c.side ? (p, u, v) => (v > 11.6 || p[0] < W2 * 0.6 ? 1 : f(p[2], p[1])) : ((g) => (p, u, v) => (v > (c.vmax ?? 11.6) || (c.tail ? u < L.nu / 2 : u > L.nu / 2) ? 1 : g(p, u)))(at(f, c.tail))); if (!r.inn.length) continue;
    const ch = chains(r.rim), deep = near ? c.deep || 0 : 0, uv = c.tile ? ((g) => (p, u, v, m) => g(c.side ? p[2] : c.tail ? L.total - u * L.du : u * L.du, p[1], m))(pic(c.tile)) : null, m = c.mat || (c.lamp ? P(MAT.lens, { l: c.lamp, k: deep ? 3 : 4 }) : uv ? MAT.tex : MAT.black); // the coat is on the clear cover, if it has one
    K.patch(body, r.inn, m, { off: -deep, uv });
    if (deep) for (const q of ch) K.strip(body, q, [[0, -deep, -1], [0, 0, -1]], c.wall || (c.lamp ? P(MAT.gloss, { ao: 0.6 }) : MAT.dark));
    if (deep && c.lamp) K.patch(body, r.inn, MAT.clear, { off: -0.001 }); // clear cover
    if (near && c.frame) for (const q of ch) K.strip(body, q, [[0, 0.001, -0.7], [c.frame[1] * 0.35, c.frame[1] * 0.4, 0], [c.frame[1], 0, 0.7]], MAT[c.frame[0]]);
  }

  // ----- cabin
  const C = D.cabin, S = cabinSheet(T, D), G = D.glass; let roofTris = null;
  const cus = [...span(0, NF - 1, Q.cn), ...span(NF - 1, NF - 1 + NS, Math.max(2, Math.round((S.base[NF - 1][1] - S.base[NF + NS - 1][1]) / Q.cs / big))).slice(1), ...span(NF - 1 + NS, S.nu - 1, Q.ct).slice(1)], posts = [];
  if (G.side) { for (const s of G.side) for (const q of s.pts) insert(cus, S.uz(q[0], sat((q[1] - S.foot(q[0])) / 0.42)), near ? 0.5 : 0.9); for (const [z, w] of G.posts || []) { const u = S.uz(z, 0.15), h = Math.max(0.1, w / 2 / 0.075); insert(cus, u - h, 0.35); insert(cus, u + h, 0.35); posts.push([u - h - 0.01, u + h + 0.01]); } }
  const hull = new Patch((u, v, o) => S.at(u, v, o), cus, Q.cv, S.nu - 1, 10), mid = NF + NS * 0.5; let T1 = hull.tris; const take = (f) => { const r = hull.cut(T1, f); T1 = r.out; return r; }, wall = near ? [[0, -0.014, -1], [0, 0.001, -0.5]] : null;
  const pane = (r, tint, frit) => { // glass sits a little deeper than the sheet metal; windscreens are glued in and have a black printed edge
    if (!r.inn.length) return; const ch = chains(r.rim); if (near) for (const q of ch) K.strip(hull, q, wall, MAT.rubber); let g = r.inn;
    if (frit && lod < 2) { const c = hull.cut(g, frit); g = c.inn; K.patch(hull, c.out, MAT.gloss, { off: near ? -0.006 : 0 }); }
    if (lod < 2) { K.patch(hull, g, tint, { off: near ? -0.006 : 0 }); } else K.patch(hull, g, MAT.solid); return ch;
  };
  if (G.front) { const f = outline(mirror(G.front), 0.05 * Q.round), w = G.edge ?? 0.04; pane(take((p, u) => (u < NF + 4 ? f(p[0], p[1]) : 1)), MAT.front, (p) => f(p[0], p[1]) + w); }
  if (G.back) { const f = outline(G.back[0][0] ? G.back : mirror(G.back), 0.055 * Q.round); pane(take((p, u) => (u > NF + NS - 5 ? f(p[0], p[1]) : 1)), G.dark ? MAT.privacy : MAT.side, (p) => f(p[0], p[1]) + 0.045); }
  for (const s of G.side || []) {
    const f = outline(s.pts, (s.r ?? 0.03) * Q.round), r = take((p, u) => (u > NF - 5 && u < NF + NS + 4 ? f(p[2], p[1]) : 1)), a = [], b = []; for (let i = 0; i < r.inn.length; i += 3) { const u = (hull.U[r.inn[i]] + hull.U[r.inn[i + 1]] + hull.U[r.inn[i + 2]]) / 3; (posts.some((q) => u > q[0] && u < q[1]) ? b : a).push(r.inn[i], r.inn[i + 1], r.inn[i + 2]); }
    const back = [], fore = []; for (let i = 0; i < a.length; i += 3) (hull.P[a[i] * 3 + 2] < (G.privacy ?? -9) ? back : fore).push(a[i], a[i + 1], a[i + 2]); const ch = pane({ inn: fore.length ? fore : back, rim: r.rim }, fore.length ? MAT.side : MAT.privacy); if (fore.length && back.length) K.patch(hull, back, lod < 2 ? MAT.privacy : MAT.solid, { off: near ? -0.006 : 0 });
    if (b.length) K.patch(hull, b, MAT.gloss, { off: near ? 0.001 : 0 });
    if (near && ch && s.trim !== 0) for (const q of ch) K.strip(hull, q, [[0, 0.0005, -0.7], [0.005, 0.005, 0], [s.trim || 0.013, 0.0005, 0.7]], MAT[D.windowTrim || 'gloss']);
  }
  { // roof and pillars; each part looks its door gaps up in its own drawing
    const side = [], top = [], black = []; for (let i = 0; i < T1.length; i += 3) { const a = T1[i], b = T1[i + 1], c = T1[i + 2], v = (hull.V[a] + hull.V[b] + hull.V[c]) / 3, u = (hull.U[a] + hull.U[b] + hull.U[c]) / 3; (C.blackPillar && v < 5.6 && u > C.blackPillar[0] && u < C.blackPillar[1] ? black : v > 5.9 ? top : side).push(a, b, c); }
    const roof = C.roofMat ? MAT[C.roofMat] : MAT.paint; if (!C.open) { K.patch(hull, top, roof, { uv: (p) => line('top', p[2], p[0]) }); K.patch(hull, side, MAT.paint, { uv: (p, u) => (u < NF - 2 || u > NF + NS + 1 ? line(u < NF ? 'nose' : 'tail', p[0], p[1]) : line('side', p[2], p[1])) }); K.patch(hull, black, MAT.gloss); roofTris = [...top, ...side, ...black]; }
    if (lod < 2 && roofTris) K.patch(hull, roofTris, P(D.lining || TRIM.grey, { ao: 0.62 }), { off: -0.022, flip: true }); // lining: seen through the windows
  }
  // ----- what is left of the lower body, without the part inside the cabin
  {
    const foot = outline(mirror([[0, S.base[0][1]], ...S.base.filter((_, i) => i % 4 === 2), [0, S.base[S.nu - 1][1]]]), 0), cap = [], out = []; for (let i = 0; i < T0.length; i += 3) ((body.V[T0[i]] + body.V[T0[i + 1]] + body.V[T0[i + 2]]) / 3 > 10.6 ? cap : out).push(T0[i], T0[i + 1], T0[i + 2]);
    const open = D.hole ? ((h) => (p) => Math.min(foot(p[0], p[2]) + 0.03, h(p[0], p[2])))(outline(mirror(D.hole), 0.04)) : (p) => foot(p[0], p[2]) + 0.03, c = body.cut(cap, open).out; let cowl = null, keep = c;
    if (D.cowl) { const f = outline(mirror(D.cowl), 0.02), r = body.cut(c, (p) => f(p[0], p[2])); cowl = r.inn; keep = r.out; }
    const uv = (p, u) => line('top', p[2], p[0]), skin = MAT[D.hoodMat || 'paint']; K.patch(body, keep, skin, { uv }); if (cowl) K.patch(body, cowl, MAT.black, { off: near ? -0.006 : 0 });
    const parts = { nose: [], side: [], tail: [], clad: [] }; for (let i = 0; i < out.length; i += 3) { const u = (body.U[out[i]] + body.U[out[i + 1]] + body.U[out[i + 2]]) / 3, v = (body.V[out[i]] + body.V[out[i + 1]] + body.V[out[i + 2]]) / 3; (v < (D.clad || D.sill || 0) ? parts.clad : u < u1 ? parts.nose : u > u2 ? parts.tail : parts.side).push(out[i], out[i + 1], out[i + 2]); }
    K.patch(body, parts.nose, MAT.paint, { uv: (p, u) => line('nose', u * L.du, p[1]) }); K.patch(body, parts.tail, MAT.paint, { uv: (p, u) => line('tail', L.total - u * L.du, p[1]) }); K.patch(body, parts.side, MAT.paint, { uv: (p) => line('side', p[2], p[1]) }); K.patch(body, parts.clad, MAT.black);
  }
  const where = (Sh, z, y, v0, v1, kz) => { const p = [0, 0, 0], n = [0, 0, 0], at = Sh === L ? lower : (u, v, o) => S.at(u, v, o); let u = Sh.uz(z, kz), a = v0, b = v1; for (let i = 0; i < 18; i++) { const m = (a + b) / 2; at(u, m, p); if (p[1] < y) a = m; else b = m; if (i % 3 === 2) u = Math.max(0, Math.min(Sh.nu - 1, u + (p[2] - z) / (Sh === L ? L.du : 0.075))); } at(u, a, p); at(u, a + 0.05, n); const dy = n[1] - p[1], dx = n[0] - p[0], l = Math.hypot(dx, dy) || 1; return { x: p[0], y: p[1], z: p[2], lean: dx / l }; };
  const on = (z, y) => where(L, z, y, 0, 10.9), onCab = (z, y) => where(S, z, y, 0, 6, sat((y - S.foot(z)) / 0.42)), mids = (y, tail) => { const p = [0, 0, 0]; let a = 0, b = 11; for (let i = 0; i < 16; i++) { const m = (a + b) / 2; lower(tail ? L.nu - 1 : 0, m, p); if (p[1] < y) a = m; else b = m; } return p[2]; }, ctx = { mids, T, D, K, L, S, lod, near, line, pic, on, onCab, W2, wheels, Ra, inner, TRIM, P, where };
  ctx.decal = (tile, z0, z1, y0, y1, { cab = 0, n = 8, m = 3, sides = [1, -1], mat = null } = {}) => { // lettering that follows the bodywork, readable on both flanks
    const g = pic(tile), q = Array.from({ length: (n + 1) * (m + 1) }, (_, k) => (cab ? onCab : on)(mix(z0, z1, Math.floor(k / (m + 1)) / n), mix(y0, y1, (k % (m + 1)) / m)));
    for (const s of sides) K.grid(n + 1, m + 1, (i, j) => { const p = q[i * (m + 1) + j]; return [s * (p.x + 0.007), p.y, p.z]; }, mat || { c: [1, 1, 1], r: 0.32, k: 6 }, { flip: s > 0, uv: (i, j) => (g ? g(s > 0 ? 1 - i / n : i / n, j / m) : null) });
  };
  details(ctx); if (lod < 2) interior(ctx, info); if (D.extra) D.extra(ctx, { MAT, mix, sm, sat, outline, spline });
  if (lod === 2) farWheels(ctx);
  const lamp = (tail) => { // middle of the lamp on the car's left, for beams and glare
    const c = cuts.find((q) => q.lamp === (tail ? 2 : 1)), p = [0, 0, 0]; if (!c) return tail && D.tailAt ? [...D.tailAt, -T.L / 2 + D.shift - 0.05] : null; const q = c.paint || {}, all = tail ? (q.round || (q.brake || (q.strips || []).map((s) => s.p)).map((f) => [avg(f, 0), avg(f, 1)])) : q.beams || q.cells || [], set = all.length ? all : c.pts, s = avg(set, 0), y = avg(set, 1), u = tail ? L.nu - 1 - s / L.du : s / L.du; let a = 0, b = 11;
    for (let i = 0; i < 16; i++) { const m = (a + b) / 2; lower(u, m, p); if (p[1] < y) a = m; else b = m; } return p;
  };
  info.lampF = lamp(false); info.lampR = lamp(true);
  info.skin = K; info.sheet = L; info.cabin = S; return info;
}

// ---------- everything bolted on ----------
function details({ D, K, L, S, lod, near, on, mids, W2, P, pic }) {
  if (D.mirror && lod < 2) { // door mirrors: painted shell, black foot, glass
    const [z, y, sx, sy] = D.mirror, a = on(z, y - 0.05), x = Math.max(a.x, W2 * 0.86) + 0.055 + sx, m = D.mirrorMat || 'paint', e = 0.62, shell = MAT[m];
    if (near) { K.grid(12, 6, (i, j) => { const q = (i / 12) * 2 * Math.PI, t = j / 5, r = Math.pow(Math.sin(0.12 + t * 1.45), 0.7), g = (v) => Math.sign(v) * Math.pow(Math.abs(v), e); return [x + g(Math.cos(q)) * sx * r, y + g(Math.sin(q)) * sy * r * (1 - 0.12 * Math.cos(q)), z + 0.085 * (1 - t) * (1 - t * 0.2) - 0.045 * t + Math.cos(q) * 0.012]; }, P(shell, { ao: 1 }), { wi: true, flip: true, both: true, uv: () => [-1, -1] }); K.grid(12, 2, (i, j) => { const q = (i / 12) * 2 * Math.PI, g = (v) => Math.sign(v) * Math.pow(Math.abs(v), e), r = j ? 0.02 : 0.93; return [x + g(Math.cos(q)) * sx * r, y + g(Math.sin(q)) * sy * r * (1 - 0.12 * Math.cos(q)), z - 0.044 + Math.cos(q) * 0.012]; }, MAT.mirror, { wi: true, flip: true, both: true, flat: [0, 0, 1] }); K.tube([[a.x - 0.03, y - 0.075, z + 0.015], [mix(a.x, x, 0.5), y - 0.06, z + 0.02], [x, y - sy * 0.6, z + 0.015]], 0.02, MAT.gloss, { n: 5, both: true }); K.box([x + sx * 0.55, y - 0.005, z + 0.066], [sx * 0.3, 0.007, 0.012], { c: [0.5, 0.18, 0.02], r: 0.2, k: 2, l: 7 }, { both: true, skip: 'z-x+x-' }); }
    else K.box([x, y, z + 0.015], [sx, sy * 0.85, 0.045], P(shell, {}), { both: true, bevel: 0.02 });
  }
  if (D.handles && lod < 2) for (const [z, y] of D.handles) { // door handles: a bow over a shallow dark hollow
    const p = on(z, y), m = MAT[D.handleMat || 'paint']; if (near) { K.box([p.x - 0.002, y - 0.004, z], [0.0035, 0.024, 0.088], P(MAT.black, { ao: 0.5 }), { both: true, skip: 'x-' }); K.grid(7, 5, (i, j) => { const t = i / 6, q = (j / 4) * Math.PI - Math.PI / 2, r = 0.0175 * Math.pow(Math.sin(Math.PI * (0.06 + 0.88 * t)), 0.35); return [p.x + 0.009 + 0.021 * Math.pow(Math.sin(Math.PI * (0.04 + 0.92 * t)), 0.5) + Math.cos(q) * r * 0.6, y + 0.004 + Math.sin(q) * r, z + mix(-0.112, 0.112, t)]; }, m, { both: true, flip: true, uv: () => [-1, -1] }); } else K.box([p.x + 0.009, y + 0.003, z], [0.012, 0.015, 0.1], m, { both: true, skip: 'x-' });
  }
  if (near && D.wipers) for (const s of D.wipers) K.tube(s, 0.0065, MAT.black, { n: 4 });
  if (near && D.fin) { const [z, h, l] = D.fin, y = S.line(z); K.grid(6, 5, (i, j) => { const t = i / 5, q = (j / 4) * Math.PI, w = 0.022 * Math.pow(Math.sin(Math.PI * Math.min(1, 0.1 + t * 0.9)), 0.6) + 0.004; return [Math.cos(q) * w, y - 0.004 + Math.pow(Math.sin(q), 0.6) * h * (0.15 + 0.85 * Math.sin(Math.min(1, 1 - t) * 1.5)), z + mix(-l, l, t)]; }, MAT.gloss, { flip: true }); }
  if (D.pipes && lod < 2) for (const [x, y, r, flat] of D.pipes) { // tail pipes, round or flat: bright rim, dark inside
    const z = L.zr + (D.pipeIn ?? 0.14), n = near ? 14 : 7, e = flat ? 0.5 : 1, g = (v) => Math.sign(v) * Math.pow(Math.abs(v), e), w = flat || 1;
    for (const m of [1, -1]) { K.grid(n, 3, (i, j) => { const a = (i / n) * 2 * Math.PI, R = [r * 0.82, r, r][j]; return [m * x + g(Math.cos(a)) * R * w, y + g(Math.sin(a)) * R, z + [0.006, 0, 0.1][j]]; }, MAT.chrome, { wi: true }); K.grid(n, 2, (i, j) => { const a = (i / n) * 2 * Math.PI, R = j ? r * 0.82 : 0.001; return [m * x + g(Math.cos(a)) * R * w, y + g(Math.sin(a)) * R, z + 0.012]; }, MAT.dark, { wi: true, flat: [0, 0, -1] }); }
  }
  if (D.rails && lod < 2) for (const [x, z0, z1, h] of [D.rails]) K.tube(span(z0, z1, near ? 8 : 3).map((z, i, a) => { const e = Math.min(1, Math.min(i, a.length - 1 - i) / 1.01); return [x(z), S.line(z) - (D.cabin.crown ?? 0.07) + 0.012 + h * Math.min(1, e), z]; }), 0.014, MAT[D.railMat || 'satin'], { n: near ? 6 : 4, both: true });
  if (D.brakeLight && lod < 2) { const [y, z, w, a] = D.brakeLight; K.box([0, y, z], [w, 0.009, 0.012], { c: [0.16, 0.006, 0.006], r: 0.2, k: 2, l: 3 }, { turn: a ? (p) => { const c = Math.cos(a), s = Math.sin(a), Y = p[1] - y, Z = p[2] - z; return [p[0], y + Y * c - Z * s, z + Y * s + Z * c]; } : null }); }
  for (const [x, y, z, w, h, a = 0, tile = 'plate', s = -1] of D.plates || []) { // signs and number plates: middle, half size, how far they lean back, picture, s = 1 facing forwards
    const c = Math.cos(a), q = Math.sin(a) * -s, g = pic(tile), at = (i, j, d) => [x + s * i * w * d, y + j * h * d * c, z + j * h * d * q + (d > 1 ? 0 : s * 0.004)];
    K.face(at(-1, -1, 1), at(1, -1, 1), at(1, 1, 1), at(-1, 1, 1), P(MAT.lens, { l: tile === 'plate' ? 10 : 0, r: 0.35 }), { uv: g && [...g(0, 0), ...g(1, 0), ...g(1, 1), ...g(0, 1)] }); if (near) K.face(at(-1, -1, 1.07), at(1, -1, 1.07), at(1, 1, 1.07), at(-1, 1, 1.07), MAT.black);
  }
  if (D.lip && lod < 2) {
    const [w, out, drop, v = 6] = D.lip, n = near ? 12 : 5, q = [0, 0, 0], at = (x, vv) => { let a = S.nu / 2, b = S.nu - 1; for (let i = 0; i < 16; i++) { const m = (a + b) / 2; S.at(m, vv, q); if (q[0] > x) a = m; else b = m; } return [q[0], q[1], q[2]]; };
    K.grid(n + 1, 6, (i, j) => { const x = mix(-w, w, i / n), a = Math.abs(x), t = Math.pow(a / w, 4), A = at(a, v + 1), B = at(a, v - 0.05), o = out * (1 - 0.35 * t), z = B[2]; return [x, [A[1] + 0.001, B[1] + 0.011, B[1] + 0.006 - drop, B[1] - 0.012 - drop, B[1] - 0.012, B[1] - 0.03][j], [A[2], z - o * 0.4, z - o, z - o + 0.006, z - 0.005, z + 0.02][j]]; }, MAT.paint, {});
  }
  if (near && D.badges) for (const [y, r, s] of D.badges) { const z = mids(y, s < 0) + s * 0.002; K.grid(14, 3, (i, j) => { const a = (i / 14) * 2 * Math.PI, R = [r, r * 0.78, 0.0005][j]; return [-s * Math.cos(a) * R * 1.4, y + Math.sin(a) * R, z + s * [0, 0.008, 0.009][j]]; }, MAT.chrome, { wi: true, flip: true }); }
  if (near && D.moulding) for (const [z0, z1, y0, y1, h, m] of D.moulding) { const n = 14, a = span(z0, z1, n).map((z, i) => on(z, mix(y0, y1, i / n))); K.grid(n + 1, 4, (i, j) => { const p = a[i], w = [1, 0.45, -0.45, -1][j] * h; return [p.x + (j === 1 || j === 2 ? 0.008 : 0.0005) + p.lean * w, p.y + w, p.z]; }, MAT[m], { both: true }); }
}

function interior({ T, D, K, S, L, near, W2, inner, P, pic, on }, info) {
  const C = D.seats || {}, sz = C.z ?? -0.08, roof = S.line(sz - 0.1), sy = C.y ?? Math.min(L.belt(sz) - 0.24, roof - 0.98), sx = C.x ?? 0.38, floor = Math.max(T.clear + 0.05, Math.min(T.clear + 0.16, sy - 0.17)), leather = P(TRIM[C.trim || D.trim || 'dark'], { ao: 0.8 }), dash = P(TRIM[C.dash || 'dark'], { ao: 0.8 }), za = S.base[0][1] - (C.dashIn ?? 0.18), zb = C.back ?? S.base[S.nu - 1][1] + 0.1;
  info.seat = [sx, sy, sz]; info.floor = floor + 0.02; info.wheel = [sx, C.wheelY ?? Math.min(sy + 0.43, L.belt(sz + 0.4) + 0.06), sz + 0.41];
  const seat = (x, z, w, y = sy, tall = roof) => { // cushion, backrest with side bolsters, headrest
    const lean = C.lean ?? 0.3, H = Math.min(0.6, tall - y - 0.3), bk = (p) => { const Y = p[1] - (y + 0.02), Z = p[2]; return [p[0], y + 0.02 + Y * Math.cos(lean) + Z * Math.sin(lean), z - 0.17 - Y * Math.sin(lean) + Z * Math.cos(lean)]; };
    if (!near) { K.box([x, (y + floor) / 2 - 0.02, z + 0.06], [w, (y - floor) / 2 - 0.01, 0.26], leather, { skip: 'y-' }); K.box([x, y + 0.02 + H / 2, 0], [w, H / 2, 0.055], leather, { turn: bk, bevel: 0.03, skip: 'y-' }); K.box([x, y + 0.02 + H + 0.09, 0.01], [w * 0.52, 0.075, 0.045], leather, { turn: bk, skip: 'y-' }); return; }
    K.blob([x, y - 0.075, z + 0.07], [w, 0.085, 0.27], leather, { e: 0.42, ni: 12, nj: 6 }); K.box([x, (y - 0.12 + floor) / 2, z + 0.04], [w * 0.8, (y - 0.12 - floor) / 2, 0.22], P(MAT.black, { ao: 0.4 }), { skip: 'y+y-' });
    K.grid(9, 7, (i, j) => { const a = (i / 8) * 2 - 1, t = j / 6, r = Math.pow(1 - Math.pow(Math.abs(a), 6), 0.4), g = w * (1.02 - 0.16 * t * t); return bk([x + a * g, y + 0.0 + H * t, 0.065 * r + 0.045 * Math.pow(Math.abs(a), 3) * (1 - 0.4 * t) - 0.03 * Math.pow(t, 5)]); }, leather, { flip: true }); K.grid(5, 4, (i, j) => { const a = (i / 4) * 2 - 1, t = j / 3; return bk([x + a * w * (1.02 - 0.16 * t * t), y + H * t, -0.05 * (1 - Math.pow(Math.abs(a), 4)) - 0.01]); }, P(leather, { ao: 0.45 }), {});
    K.blob(bk([x, y + 0.02 + H + 0.1, 0.012]), [w * 0.52, 0.085, 0.05], leather, { e: 0.5, ni: 10, nj: 6 }); for (const s of [-0.05, 0.05]) K.tube([bk([x + s, y + H - 0.02, 0]), bk([x + s, y + H + 0.06, 0.005])], 0.007, MAT.satin, { n: 4 });
  };
  seat(sx, sz, 0.245); seat(-sx, sz, 0.245);
  for (const [z, y] of C.rows || []) { const w = W2 - 0.3; if (near) { K.blob([0, y - 0.07, z + 0.08], [w, 0.09, 0.26], leather, { e: 0.3, ni: 12, nj: 5 }); K.grid(9, 4, (i, j) => { const a = (i / 8) * 2 - 1, t = j / 3; return [a * w, y + 0.56 * t, z - 0.13 - 0.2 * t + 0.03 * Math.cos(a * 9)]; }, leather, { flip: true }); for (const x of [-0.42, 0.42]) K.blob([x, y + 0.62, z - 0.34], [0.13, 0.075, 0.045], leather, { e: 0.5, ni: 8, nj: 5 }); } else { K.box([0, y - 0.09, z + 0.08], [w, 0.09, 0.25], leather, { skip: 'y-' }); K.box([0, y + 0.28, z - 0.2], [w, 0.28, 0.06], leather, { skip: 'y-' }); } }
  // dashboard with a hood over the instruments, screen, middle console
  const yd = Math.min(L.belt(za) + 0.035, S.foot(za + 0.1) + 0.02), wd = Math.min(W2 - 0.16, S.base[NF - 1][0] - 0.05), prof = [[za + 0.32, yd - 0.05], [za + 0.12, yd - 0.005], [za - 0.05, yd], [za - 0.13, yd - 0.03], [za - 0.15, yd - 0.12], [za - 0.09, yd - 0.24], [za - 0.05, yd - 0.4]];
  const glassZ = (x) => { const B = S.base; let i = 1; while (i < NF - 1 && B[i][0] < Math.abs(x)) i++; return mix(B[i - 1][1], B[i][1], sat((Math.abs(x) - B[i - 1][0]) / (B[i][0] - B[i - 1][0] || 1))); }; // the dashboard ends behind and below the windscreen: it may not stick out of the bonnet
  const rake = D.cabin ? (S.line(D.cabin.roof.zf) - S.foot(D.cabin.base.zf)) / Math.max(0.1, D.cabin.base.zf - D.cabin.roof.zf) : 9;
  K.grid(near ? 9 : 3, prof.length, (i, j) => { const n = near ? 8 : 2, x = mix(-wd, wd, i / n), [z, y] = prof[j], h = near && j > 0 && j < 4 ? 0.045 * Math.exp(-Math.pow((x - sx) / 0.17, 4)) : 0; const gz = glassZ(x), zz = Math.min(z - (Math.abs(x) / wd) ** 2 * (j < 2 ? 0.14 : 0.02) - h * 0.6, j < 4 ? gz - 0.015 - 0.03 * j : 9); return [x, Math.min(y + h, S.foot(zz) + (gz - zz) * rake - 0.02), zz]; }, dash, { flip: false });
  K.box([0, (floor + yd - 0.24) / 2, mix(za - 0.1, sz - 0.15, 0.5)], [0.1, (yd - 0.24 - floor) / 2 - (near ? 0.06 : 0.08), (za - sz + 0.05) / 2], P(dash, { ao: 0.5 }), { skip: 'y-', bevel: near ? 0.02 : 0 });
  if (near && pic('dash')) { const g = pic('dash'), y = yd - 0.045, z = za - 0.152; K.face([sx + 0.15, y - 0.065, z + 0.01], [sx - 0.15, y - 0.065, z + 0.01], [sx - 0.15, y + 0.045, z + 0.028], [sx + 0.15, y + 0.045, z + 0.028], P(MAT.lens, { l: 11, r: 0.3 }), { uv: [...g(0, 0.5), ...g(1, 0.5), ...g(1, 1), ...g(0, 1)] }); K.face([0.13, yd - 0.12, z - 0.004], [-0.13, yd - 0.12, z - 0.004], [-0.13, yd + 0.03, z + 0.002], [0.13, yd + 0.03, z + 0.002], P(MAT.lens, { l: 11, r: 0.12 }), { uv: [...g(0, 0), ...g(1, 0), ...g(1, 0.5), ...g(0, 0.5)] }); }
  // door linings, shelf behind the seats, floor; dark, but it closes the view through the car
  const zs = [za + 0.1, zb], n = near ? 6 : 2;
  K.grid(n + 1, 4, (i, j) => { const z = mix(zs[0], zs[1], i / n), t = L.belt(z), p = on(z, t - 0.03), y = [t + 0.008, t - 0.1, t - 0.3, floor][j]; return [Math.max(0.2, p.x - [0.03, 0.05, 0.065, 0.12][j]), y, z]; }, P(inner, { ao: 0.72 }), { both: true, flip: false });
  K.face([-W2 + 0.15, floor, zb], [-W2 + 0.15, floor, za + 0.2], [W2 - 0.15, floor, za + 0.2], [W2 - 0.15, floor, zb], P(TRIM.dark, { ao: 0.45 })); if (near) K.face([W2 - 0.13, floor, za + 0.1], [-W2 + 0.13, floor, za + 0.1], [-W2 + 0.13, yd - 0.06, za + 0.1], [W2 - 0.13, yd - 0.06, za + 0.1], P(TRIM.dark, { ao: 0.35 })); // no view of the road under the dashboard
  if (!C.noShelf) { const y = S.foot(zb) - 0.012, z1 = zb - 0.12, z0 = C.shelf ?? ((C.rows && C.rows.length ? C.rows[C.rows.length - 1][0] - 0.3 : sz - 0.45)); { const xa = Math.min(W2 - 0.13, S.base[NF + NS - 1][0] - 0.03), xb = Math.min(xa, S.base[S.nu - 5][0] + 0.05); K.face([-xb, y, z1], [-xa, y, z0], [xa, y, z0], [xb, y, z1], P(inner, { ao: 0.5 })); } K.face([W2 - 0.13, floor, z0], [-W2 + 0.13, floor, z0], [-W2 + 0.13, y, z0], [W2 - 0.13, y, z0], P(inner, { ao: 0.35 })); }
  if (near) K.blob([0, S.line(za - 0.42) - 0.085, za - 0.36], [0.11, 0.03, 0.018], MAT.gloss, { e: 0.4, ni: 8, nj: 4 }); // inside mirror
}

// ---------- wheels: axis along x, outer face at +x, radius 0.34 m, 0.225 m wide; drawn scaled ----------
export const WHEEL = { r: 0.34, w: 0.225 };
//   ratio rim / tyre radius · n spokes · form: [width at hub, width at rim, split angle for double spokes, how deep the hub sits]
export const RIMS = {
  five: { ratio: 0.72, n: 5, f: [0.05, 0.036, 0.15, 0.3], cap: 0.034 }, multi: { ratio: 0.73, n: 10, f: [0.028, 0.024, 0, 0.26], cap: 0.036 }, sport: { ratio: 0.78, n: 7, f: [0.026, 0.02, 0.13, 0.42], cap: 0.03, caliper: [0.5, 0.012, 0.01] }, muscle: { ratio: 0.72, n: 5, f: [0.07, 0.056, 0, 0.36], cap: 0.036, lip: 'chrome' },
  heavy: { ratio: 0.66, n: 6, f: [0.06, 0.05, 0, 0.3], cap: 0.045 }, steel: { ratio: 0.63, disc: 1, holes: 10, cap: 0.05 }, truck: { ratio: 0.62, disc: 1, holes: 8, cap: 0.075, deep: 1 }, classic: { ratio: 0.6, disc: 2, cap: 0.05, whitewall: 1 },
};
export function buildWheel(name, lod = 0, fast = false) {
  const R = WHEEL.r, w = WHEEL.w, D = RIMS[name], K = new Skin(3000), ri = R * D.ratio, k = R - ri, h = w / 2, far = lod > 0, n = [26, 14][far ? 1 : 0], tex = { ...MAT.tyre }, metal = MAT.rim, C = D.cap;
  K.lathe(far ? [[h * 0.82, ri], [h, ri + k * 0.5], [h * 0.9, R - 0.012], [h * 0.6, R], [-h * 0.8, R], [-h * 0.9, ri]] : [[h * 0.8, ri - 0.002], [h * 0.93, ri + k * 0.18], [h, ri + k * 0.5], [h * 0.985, R - 0.028], [h * 0.88, R - 0.008], [h * 0.62, R], [h * 0.1, R - 0.001], [0, R - 0.008], [-h * 0.1, R - 0.001], [-h * 0.75, R], [-h * 0.95, R - 0.02]], n, tex);
  if (D.deep) K.lathe([[-h * (far ? 0.9 : 0.95), far ? ri : R - 0.02], [-h, ri + k * 0.45], [-h * 0.86, ri], [-h * 0.3, ri - 0.03], [-h * 0.3, 0.085], [-h * 0.95, 0.08], [-h * 0.95, 0.001]], n, { c: [0.018, 0.018, 0.017], r: 0.9, ao: 0.7 }); // lorries stand high: their wheels are also seen from the inside
  if (D.whitewall) K.lathe([[h * 0.97, ri + k * 0.12], [h * 1.005, ri + k * 0.36], [h * 1.012, ri + k * 0.62]], n, { c: [0.72, 0.71, 0.67], r: 0.6 });
  // rim: outer lip and the inside of the barrel, dark plate and brake disc behind the spokes
  const lip = MAT[D.lip] || metal; K.lathe((far ? [[h * 0.86, ri + 0.003], [h * 0.8, ri - 0.016], [h * 0.1, ri - 0.03]] : [[h * 0.83, ri + 0.005], [h * 0.89, ri], [h * 0.87, ri - 0.009], [h * 0.76, ri - 0.017], [-h * 0.12, ri - 0.026]]).slice().reverse(), n, lip);
  if (!D.disc) {
    K.lathe([[-h * 0.12, 0.001], [-h * 0.12, ri - 0.024]], far ? 10 : 16, MAT.dark);
    if (!far) { K.lathe([[h * 0.04, 0.085], [h * 0.04, ri * 0.83]], 20, { c: [0.33, 0.33, 0.34], r: 0.33, m: 1, ao: 0.6 }); const m = { c: D.caliper || [0.05, 0.05, 0.055], r: 0.4, k: D.caliper ? 2 : 0, ao: 0.75 }; K.grid(6, 4, (i, j) => { const a = mix(2.45, 3.5, i / 5), r = [ri * 0.9, ri * 0.88, ri * 0.56, ri * 0.54][j]; return [h * [0.05, 0.3, 0.3, 0.05][j], Math.sin(a) * r, Math.cos(a) * r]; }, m, { flip: true }); }
    const [wh, wr, split, depth] = D.f, x0 = h * (0.72 - depth), x1 = h * 0.78, sp = split ? [-split, split] : [0], ns = far ? 2 : 5;
    if (fast) { // too fast for the eye: spokes become a shimmering disc
      K.grid(n, 5, (i, j) => { const a = (i / n) * 2 * Math.PI, t = j / 4, r = mix(0.05, ri - 0.012, t); return [mix(x0, x1, t * t) - 0.004, Math.sin(a) * r, Math.cos(a) * r]; }, { ...metal, c: [0.3, 0.3, 0.3], r: 0.5, ao: 0.75 }, { wi: true });
    } else for (let s = 0; s < D.n; s++) for (const q of sp) {
      const a0 = (s / D.n) * 2 * Math.PI; K.grid(ns, 4, (i, j) => { const t = i / (ns - 1), r = mix(0.035, ri - 0.008, t), W = mix(wh, wr, Math.pow(t, 0.7)) * (split ? 0.7 : 1) * (1 + 0.5 * Math.pow(Math.max(0, t - 0.75) * 4, 3)), a = a0 + q * Math.min(1, t * 1.6) * (0.55 + 0.45 * t), e = [-0.5, -0.36, 0.36, 0.5][j] * W, x = mix(x0, x1, t * t) - (j === 0 || j === 3 ? 0.022 : 0); return [x, Math.sin(a) * r + Math.cos(a) * e, Math.cos(a) * r - Math.sin(a) * e]; }, metal, { flip: true });
    }
    K.lathe(far ? [[h * (0.76 - depth), 0.001], [h * (0.74 - depth), C + 0.02], [h * (0.4 - depth), C + 0.03]] : [[h * (0.86 - depth), 0.001], [h * (0.86 - depth), C * 0.8], [h * (0.83 - depth), C], [h * (0.76 - depth), C + 0.004], [h * (0.75 - depth), C + 0.026], [h * (0.4 - depth), C + 0.034]], far ? 8 : 14, metal, {});
    if (!far && !fast) for (let s = 0; s < 5; s++) { const a = ((s + 0.5) / 5) * 2 * Math.PI; K.lathe([[h * (0.77 - depth), 0.0005], [h * (0.77 - depth), 0.0085], [h * (0.6 - depth), 0.0085]], 5, MAT.steel, { c: [0, Math.sin(a) * (C + 0.014), Math.cos(a) * (C + 0.014)] }); }
  } else { // pressed steel or a full hub cap
    const x = D.deep ? -0.25 : 0.42, p = D.disc === 2 ? [[h * 0.8, ri - 0.012], [h * 0.92, ri * 0.86], [h * 0.8, ri * 0.7], [h * 0.98, ri * 0.52], [h * 1.02, ri * 0.3], [h * 1.12, 0.03], [h * 1.13, 0.001]] : [[h * 0.5, ri - 0.018], [h * (x + 0.1), ri * 0.84], [h * (x + 0.2), ri * 0.62], [h * (x + 0.02), ri * 0.44], [h * (x + (D.deep ? 0.6 : 0.3)), C + 0.01], [h * (x + (D.deep ? 0.8 : 0.36)), C * 0.8], [h * (x + (D.deep ? 0.82 : 0.38)), 0.001]];
    K.lathe((far ? p.filter((_, i) => i % 2 === 0 || i === p.length - 1) : p).slice().reverse(), far ? 12 : 26, D.disc === 2 ? MAT.chrome : metal);
    if (!far && !fast && D.holes) for (let s = 0; s < D.holes; s++) { const a = (s / D.holes) * 2 * Math.PI, r = ri * 0.76, X = h * (x + 0.17); K.grid(8, 2, (i, j) => { const q = (i / 8) * 2 * Math.PI, e = j ? 0.0005 : 0.021; return [X, Math.sin(a) * r + Math.cos(q) * e, Math.cos(a) * r + Math.sin(q) * e]; }, MAT.dark, { wi: true, flat: [1, 0, 0] }); }
  }
  return K;
}
function farWheels({ T, D, K, wheels }) { for (const z of T.axles === 3 ? [...wheels, wheels[1] - 1.22] : wheels) { const x = T.W / 2 - 0.03 - (D.tuck ?? 0.025), r = T.r, w = D.tyre || 0.225, m = 7; for (const s of [1, -1]) { K.grid(m, 3, (i, j) => { const a = (i / m) * 2 * Math.PI, R = [r * 0.66, r, r][j]; return [s * [x, x - 0.01, x - w][j], r + Math.sin(a) * R, z + Math.cos(a) * R]; }, MAT.tyre, { wi: true, flip: s < 0 }); K.grid(m, 2, (i, j) => { const a = (i / m) * 2 * Math.PI, R = j ? r * 0.66 : 0.001; return [s * (x - 0.012), r + Math.sin(a) * R, z + Math.cos(a) * R]; }, { c: [0.2, 0.2, 0.21], r: 0.4, m: 0.8 }, { wi: true, flip: s < 0 }); } } }

// steering wheel on its own, because it turns: middle at 0, facing the driver, axis along z
export function buildSteering() {
  const K = new Skin(700), m = { c: [0.016, 0.016, 0.017], r: 0.55, ao: 0.8 }; K.grid(20, 6, (i, j) => { const a = (i / 20) * 2 * Math.PI, b = (j / 6) * 2 * Math.PI, R = 0.183 + Math.cos(b) * 0.0135; return [Math.cos(a) * R, Math.sin(a) * R, Math.sin(b) * 0.0155]; }, m, { wi: true, wj: true });
  K.blob([0, 0, -0.012], [0.062, 0.052, 0.022], m, { e: 0.7, ni: 10, nj: 5 }); for (const a of [0.12, Math.PI - 0.12, -Math.PI / 2]) K.tube([[Math.cos(a) * 0.045, Math.sin(a) * 0.045, -0.008], [Math.cos(a) * 0.178, Math.sin(a) * 0.178, 0]], 0.0115, MAT.satin, { n: 4 }); return K;
}
