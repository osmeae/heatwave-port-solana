// Builds the shapes of all plants: palms with drooping feather or fan leaves, trees out of leafy twigs, bushes, hedges, grasses, pots.
// Plain arrays, no three.js: the game turns them into meshes (foliage.js), tools/art/plant_pictures.mjs draws the far views from them.
// Every plant is modelled standing at the origin in metres. Per vertex: position, normal (rounded, as if the crown were one soft body),
// uv, leaf = [shade 0..1, sway of the whole plant 0..1, flutter 0..1, kind: 0 wood, 1 to 1.4 leaf (the fraction is its number)], axis = [x, y of the point of the trunk that carries
// it, level of detail]: the shader stretches a trunk without stretching its crown.
import { LEAF, LEAF_SIZE } from './leaf-atlas.js';

const { sin, cos, PI, sqrt, max, min, abs, floor } = Math, TAU = PI * 2, mix = (a, b, t) => a + (b - a) * t, sat = (x) => max(0, min(1, x));
const rand = (seed) => { let s = seed >>> 0; const f = () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; f.r = (a, b) => a + f() * (b - a); return f; };
const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], norm = (a) => { const l = sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

class Shape {
  constructor(lod) { this.id = 0; this.lod = lod; this.p = []; this.n = []; this.uv = []; this.leaf = []; this.axis = []; this.i = []; this.at = [0, 0]; }
  v(p, n, u, v, shade, sway, flut, kind) { this.p.push(p[0], p[1], p[2]); this.n.push(n[0], n[1], n[2]); this.uv.push(u, v); this.leaf.push(sat(shade), sat(sway), flut < 0 ? Math.max(-1, flut) : sat(flut), kind === 1 ? 1 + this.id : kind); this.axis.push(this.at[0], this.at[1], this.lod); return this.p.length / 3 - 1; }
  next() { this.k = ((this.k || 0) + 0.618034) % 1; this.id = this.k * 0.4; } // the next leaf (numbers spread evenly between 0 and 0.4)
  quad(a, b, c, d) { this.i.push(a, b, c, a, c, d); }
  // grid of points f(i, j) -> vertex index
  sheet(nu, nv, f) { const R = []; for (let i = 0; i <= nu; i++) { const r = []; for (let j = 0; j <= nv; j++) r.push(f(i / nu, j / nv)); R.push(r); } for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) this.quad(R[i][j], R[i + 1][j], R[i + 1][j + 1], R[i][j + 1]); }
}
const S = LEAF_SIZE, UV = (k, u, v, pad = 1.5) => { const r = LEAF[k]; return [(r[0] + pad + (r[2] - 2 * pad) * u) / S, 1 - (r[1] + pad + (r[3] - 2 * pad) * v) / S]; };

// a tube along points C(t) with radius r(t); bark pictures repeat along the stem by going back and forth
function stem(m, C, r, sides, segs, tex, metres, { axis = null, shade = () => 1, sway = () => 0, kind = 0, t0 = 0, t1 = 1 } = {}) {
  const at0 = m.at; let len = 0, last = null;
  m.sheet(segs, sides, (u, w) => {
    const t = mix(t0, t1, u), c = C(t), e = 0.004, T = norm(add(C(min(1, t + e)), C(max(0, t - e)), -1)), A = norm(cross([0, 0, 1], T)), B = cross(T, A), a = w * TAU, n = norm(add([A[0] * cos(a), A[1] * cos(a), A[2] * cos(a)], B, sin(a)));
    if (w === 0) { if (last) len += sqrt((c[0] - last[0]) ** 2 + (c[1] - last[1]) ** 2 + (c[2] - last[2]) ** 2); last = c; } if (axis) m.at = axis(t); const R = r(t), k = len / metres, f = k % 2, q = UV(tex, w, f > 1 ? 2 - f : f);
    return m.v(add(c, n, R), n, q[0], q[1], shade(t), sway(t), 0, kind);
  }); m.at = at0;
}

// One feather leaf. o: foot; yaw; e0: angle above the horizon at the foot; bend: how far it curls down; L length, W half width of the sheet;
// fold: how much both halves hang; parts: pieces along the leaf; cols: pieces across each half
function feather(m, r, { o, yaw, e0, bend, L, W, fold, roll = 0, tex = 'frond', parts = 6, cols = 1, shade = 1, hub, R, sway = 1, curl = 0.25, both = true }) {
  m.next();
  const P = [], N = []; let c = o, q = [-sin(yaw), 0, cos(yaw)]; const st = parts * 3, yawTurn = r.r(-curl, curl);
  for (let i = 0; i <= st; i++) { const s = i / st, e = e0 - bend * s ** 1.35, y2 = yaw + yawTurn * s * s, d = [cos(e) * cos(y2), sin(e), cos(e) * sin(y2)]; const k0 = q[0] * d[0] + q[1] * d[1] + q[2] * d[2]; q = norm(add(q, d, -k0)); if (i % 3 === 0) { P.push(c); const up = norm(cross(d, q)).map((x) => -x), a = roll * (0.35 + 0.65 * s); N.push([q.map((x, k) => x * cos(a) + up[k] * sin(a)), up.map((x, k) => x * cos(a) - q[k] * sin(a))]); } c = add(c, d, L / st); }
  for (const k of [-1, 1]) m.sheet(parts, cols, (u, w) => {
    const i = Math.round(u * parts), [q, up] = N[i], f = fold * (0.55 + 0.75 * u) * (0.6 + 0.4 * w), wd = W * w, p = add(add(P[i], q, k * wd * cos(f)), up, -wd * sin(f)), y = both || k > 0 ? 0.5 + k * 0.5 * w : 0.5 - 0.5 * w * k, t = UV(tex, u, y);
    const out = [(p[0] - hub[0]) / R, (p[1] - hub[1]) / R, (p[2] - hub[2]) / R], n = norm([up[0] * 0.8 + out[0] * 0.75 - q[0] * k * 0.35 * w, abs(up[1]) * 0.8 + out[1] * 0.75 + 0.28, up[2] * 0.8 + out[2] * 0.75 - q[2] * k * 0.35 * w]);
    return m.v(p, n, t[0], t[1], shade * mix(0.42, 1, sat(u * 2.1)) * (1 - 0.12 * w * (fold > 0.7 ? 1 : 0)), sway, u * u * (0.6 + 0.4 * w), 1);
  });
}
// One fan leaf on its stalk
function fanLeaf(m, r, { o, yaw, e, L, R, droop, tex = 'fan', shade = 1, hub, HR, grid = 2, sway = 1, stalk = true }) {
  m.next();
  const d0 = [cos(e) * cos(yaw), sin(e), cos(e) * sin(yaw)], q = [-sin(yaw), 0, cos(yaw)], e1 = e - droop * 0.35, foot = add(o, d0, L); let c = foot;
  if (stalk) { const up = norm(cross(q, d0)), a = UV('fan', 0.49, 0.97), b = UV('fan', 0.51, 0.8), w = 0.022; const A = m.v(add(o, q, -w), up, a[0], a[1], shade * 0.4, sway, 0, 1), B = m.v(add(o, q, w), up, b[0], a[1], shade * 0.4, sway, 0, 1), C = m.v(add(foot, q, w), up, b[0], b[1], shade * 0.8, sway, 0.1, 1), D = m.v(add(foot, q, -w), up, a[0], b[1], shade * 0.8, sway, 0.1, 1); m.quad(A, B, C, D); }
  m.sheet(grid, 2, (u, w) => {
    const x = (w - 0.5) * 2, ee = e1 - droop * u * 0.7, d = [cos(ee) * cos(yaw), sin(ee), cos(ee) * sin(yaw)], up = norm(cross(q, d)), upY = up[1] < 0 ? up.map((k) => -k) : up, back = -0.12 * R; let p = add(add(c, d, R * 1.86 * u + back), q, x * R * 0.98); p = add(p, upY, -(abs(x) ** 1.4) * R * (0.42 + droop * 0.35)); const t = UV(tex, w, 1 - u), out = [(p[0] - hub[0]) / HR, (p[1] - hub[1]) / HR, (p[2] - hub[2]) / HR];
    return m.v(p, norm(add(add([0, 0.25, 0], upY, 0.7), out, 0.8)), t[0], t[1], shade * mix(0.6, 1, u), sway, u * (0.4 + 0.6 * abs(x)), 1);
  });
}
// a twig sprite as a bent card: c middle of its foot, d where it grows to, size
function card(m, r, tex, c, d, w, h, hub, HR, { shade = 1, sway = 0.6, bends = 0.25, nu = 2, nv = 1, turn = r() * TAU, soft = 0.85, flip = r() < 0.5 } = {}) {
  m.next();
  let q = norm(cross(d, abs(d[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0])); const b = cross(q, d); q = norm(add([q[0] * cos(turn), q[1] * cos(turn), q[2] * cos(turn)], b, sin(turn))); const f = norm(cross(q, d));
  m.sheet(nu, nv, (u, v) => { const x = (v - 0.5) * w, s = u - 0.12, p = add(add(add(c, d, s * h), q, x), f, -bends * h * u * u), t = UV(tex, flip ? 1 - v : v, 1 - u), out = [(p[0] - hub[0]) / HR[0], (p[1] - hub[1]) / HR[1], (p[2] - hub[2]) / HR[0]], face = f[1] < 0 ? f.map((k) => -k) : f, l = sqrt(out[0] ** 2 + out[1] ** 2 + out[2] ** 2); return m.v(p, norm(add([face[0] * (1 - soft), face[1] * (1 - soft) + 0.12, face[2] * (1 - soft)], out, soft)), t[0], t[1], shade * mix(0.42, 1, sat((l - 0.25) * 1.35)) * (0.86 + 0.14 * sat(0.5 + out[1])), sway, 0.35 + 0.65 * u, 1); });
}

// ---------- palms ----------
const AX = { coco: [[0.17, 0.1], [0.07, -0.05]], royal: [[0.012, 0]], sabal: [[0.05, 0.03]] }; // lean and bow of the trunk, for a trunk one metre high
export const PALM_H = { coco: 8, royal: 9, sabal: 6 }; // height the trunk is modelled at
const bow = (kind, k, t) => { const [a, b] = AX[kind][k % AX[kind].length]; return a * t * t + b * sin(t * PI) * 0.5; };
// middle of the trunk at height share t (0 foot .. 1 crown) for a trunk h metres high: [x, y]
export const trunkAt = (kind, k, t, h) => [bow(kind, k, t) * h, t * h];
export const trunkRadius = { coco: (t) => (0.125 - 0.035 * t) * (1 + 0.75 * max(0, 1 - t / 0.045) ** 1.6), royal: (t) => 0.2 + 0.055 * sin(min(1, t * 1.25) * PI) - 0.05 * t + 0.07 * max(0, 1 - t / 0.05), sabal: (t) => 0.185 - 0.02 * t + 0.05 * max(0, 1 - t / 0.06) };

function palm(kind, k, lod) {
  const m = new Shape(lod), H = PALM_H[kind], r = rand(kind.length * 97 + k * 31 + 5), C = (t) => { const a = trunkAt(kind, k, t, H); return [a[0], a[1], 0]; }, top = C(1), ax = (t) => trunkAt(kind, k, t, H), far = lod > 1;
  const sides = [9, 6, 4][lod], segs = [kind === 'royal' ? 9 : 10, 5, 3][lod];
  stem(m, C, trunkRadius[kind], sides, segs, { coco: 'bark1', royal: 'bark2', sabal: 'bark3' }[kind], kind === 'royal' ? 5 : kind === 'sabal' ? 1.7 : 1.5, { axis: ax, shade: (t) => mix(0.72, 1, sat(t * 9)) * mix(1, 0.62, sat((t - 0.9) * 10)), sway: (t) => t * t });
  m.at = ax(1);
  if (kind === 'coco') {
    const n = [27, 19, 13][lod], hub = add(top, [0, 0.25, 0]), R = 3.4; for (let i = 0; i < n; i++) { const a = (i + 0.5) / n, yaw = i * 2.39996 + r.r(-0.25, 0.25) + k, e0 = mix(1.36, -0.55, a ** 0.9) + r.r(-0.14, 0.14), L = mix(3.0, 4.5, sat(a * 3)) * r.r(0.88, 1.08);
      feather(m, r, { o: add(add(top, [cos(yaw) * 0.1, 0, sin(yaw) * 0.1]), [0, 0.12 * (1 - a), 0]), yaw, e0, bend: mix(0.7, 1.05, a) * r.r(0.8, 1.25), L, W: 0.74 * r.r(0.92, 1.06), fold: mix(0.2, 1.12, a), roll: r.r(-0.6, 0.6), parts: [6, 4, 3][lod], cols: 1, shade: mix(1.06, 0.7, a * a), hub, R }); }
    if (!far) for (let i = 0; i < (lod ? 1 : 3); i++) { const yaw = r() * TAU; feather(m, r, { o: top, yaw, e0: r.r(-0.95, -1.15), bend: 0.42, L: r.r(2.8, 3.6), W: 0.42, fold: 1.1, tex: 'dead', parts: 4, shade: 0.8, hub, R }); }
    if (!lod) for (let i = 0; i < 7; i++) { const a = r() * TAU, c = add(top, [cos(a) * 0.22, -0.16 - r() * 0.2, sin(a) * 0.22]); m.sheet(5, 3, (u, v) => { const t = u * TAU, f = v * PI, n = [cos(t) * sin(f), cos(f), sin(t) * sin(f)], q = UV('nut', u, v, 6); return m.v(add(c, [n[0] * 0.105, n[1] * 0.13, n[2] * 0.105]), n, q[0], q[1], 0.75, 1, 0, 0); }); }
  } else if (kind === 'royal') {
    const shaft = 1.5, hub = add(top, [0, shaft + 0.2, 0]), R = 3.1; stem(m, (t) => add(top, [0, t * shaft - 0.02, 0]), (t) => 0.165 + 0.02 * sin(t * PI) - 0.075 * t, sides, far ? 1 : 3, 'shaft', 40, { shade: (t) => mix(0.95, 0.6, t), sway: () => 1, kind: 0 });
    const n = [15, 12, 9][lod], o = add(top, [0, shaft - 0.06, 0]); for (let i = 0; i < n; i++) { const a = (i + 0.5) / n, yaw = i * 2.39996 + r.r(-0.2, 0.2), e0 = mix(1.38, 0.05, a) + r.r(-0.08, 0.08), L = mix(3.2, 3.9, sat(a * 3)) * r.r(0.94, 1.05), q = { o, yaw, e0, bend: mix(0.7, 1.5, a) * r.r(0.9, 1.1), L, tex: 'royal', parts: [6, 4, 3][lod], hub, R, shade: mix(1.05, 0.74, a) };
      feather(m, r, { ...q, W: 0.5, fold: mix(0.35, 0.9, a), roll: r.r(-0.3, 0.3), curl: 0.12 }); if (!lod) feather(m, r, { ...q, W: 0.42, fold: -0.5, roll: r.r(-0.3, 0.3), curl: 0.12, parts: 4 }); }
  } else {
    const n = [30, 20, 12][lod], hub = add(top, [0, 0.35, 0]), R = 2; for (let i = 0; i < n; i++) { const a = (i + 0.5) / n, yaw = i * 2.39996 + r.r(-0.3, 0.3), e = mix(1.4, -0.75, a ** 0.95) + r.r(-0.12, 0.12); fanLeaf(m, r, { o: add(top, [cos(yaw) * 0.12, 0.1, sin(yaw) * 0.12]), yaw, e, L: mix(0.75, 1.15, sat(a * 2)) * r.r(0.85, 1.15), R: r.r(0.62, 0.76), droop: mix(0.5, 1.15, a) * r.r(0.8, 1.2), shade: mix(1.05, 0.66, a), hub, HR: R, grid: [3, 2, 1][lod], stalk: !far }); }
    if (!far) for (let i = 0; i < (lod ? 3 : 7); i++) { const yaw = r() * TAU; fanLeaf(m, r, { o: add(top, [cos(yaw) * 0.16, -0.05, sin(yaw) * 0.16]), yaw, e: r.r(-1.0, -1.3), L: 0.5, R: r.r(0.5, 0.6), droop: 0.3, tex: 'deadfan', shade: 0.75, hub, HR: R, grid: 1, stalk: false }); }
  }
  return m;
}

// ---------- trees and bushes ----------
const inside = (r) => { for (;;) { const p = [r.r(-1, 1), r.r(-1, 1), r.r(-1, 1)], l = p[0] ** 2 + p[1] ** 2 + p[2] ** 2; if (l < 1 && l > 0.05) return p; } };
const TREES = {
  oak: { h: 2.7, R: [3.6, 2.6], tex: ['broad', 'broad', 'whorl'], n: [84, 30], size: [2.1, 3.0], bark: 'bark4', limbs: 6, r0: 0.24 }, // dense and round: fig, live oak, mahogany
  almond: { h: 2.6, R: [2.6, 2.3], tex: ['whorl'], n: [56, 24], size: [1.8, 2.5], bark: 'bark4', limbs: 5, r0: 0.16 }, // smaller, loose, big leaves
  flame: { h: 3.4, R: [4.3, 1.55], tex: ['poinci'], n: [64, 28], size: [2.2, 3.1], bark: 'bark4', limbs: 7, r0: 0.21, flat: 1 }, // flame tree: a wide umbrella with red flowers
};
function tree(kind, lod) {
  const T = TREES[kind], m = new Shape(lod), r = rand(kind.length * 131 + 17), hub = [0, T.h + T.R[1] * 0.75, 0], HR = [T.R[0], T.R[1]], fork = T.h * (T.flat ? 0.55 : 0.62);
  const lean = r.r(-0.25, 0.25), C = (t) => [lean * t * t + 0.08 * sin(t * 5), t * (fork + 0.2), 0.1 * sin(t * 3)]; stem(m, C, (t) => T.r0 * (1 - 0.32 * t + 0.6 * max(0, 1 - t / 0.08) ** 2), lod ? 5 : 8, lod ? 1 : 4, T.bark, 2.2, { shade: (t) => mix(0.78, 0.8, t), sway: (t) => t * 0.12 });
  const ends = []; for (let i = 0; i < T.limbs; i++) { const a = (i / T.limbs) * TAU + r.r(-0.3, 0.3), R = i % 3 === 2 ? r.r(0.12, 0.25) : r.r(0.42, 0.58), e = [hub[0] + cos(a) * T.R[0] * R, hub[1] + T.R[1] * (i % 3 === 2 ? 0.15 : r.r(-0.35, -0.05)), hub[2] + sin(a) * T.R[0] * R], o = C(r.r(0.7, 1)); ends.push(e); if (lod && i % 2) continue; stem(m, (t) => { const p = [mix(o[0], e[0], t), mix(o[1], e[1], t ** (T.flat ? 0.8 : 0.72)), mix(o[2], e[2], t)]; const w = sin(t * PI) * T.R[0] * 0.06; p[0] += w * sin(i * 2.1 + t * 4); p[1] += w * cos(i * 1.3 + t * 5); p[2] += w * cos(i * 2.7 + t * 4); return p; }, (t) => T.r0 * mix(0.55, 0.16, t), lod ? 3 : 5, lod ? 1 : 3, T.bark, 2.2, { shade: () => 0.6, sway: (t) => 0.12 + 0.5 * t }); }
  const N = T.n[lod]; for (let i = 0; i < N; i++) {
    if (i < ends.length * (lod ? 1 : 3)) { const e = ends[i % ends.length], d = norm([(e[0] - hub[0]) * 0.5 + r.r(-0.9, 0.9), r.r(-0.1, 0.9), (e[2] - hub[2]) * 0.5 + r.r(-0.9, 0.9)]), s = r.r(...T.size) * (lod ? 1.05 : 0.85); card(m, r, T.tex[floor(r() * T.tex.length)], add(e, d, -s * 0.25), d, s, s * (T.tex[0] === 'poinci' ? 0.75 : 1), hub, HR, { sway: 0.55, nu: lod ? 1 : 2, bends: lod ? 0 : 0.2 }); continue; }
    const q = inside(r), l = sqrt(q[0] ** 2 + q[1] ** 2 + q[2] ** 2), k = (lod ? 0.62 : mix(0.34, 0.8, (i / N) ** 0.6)) / l; if (q[1] < -0.45 * l) q[1] *= 0.4; const lump = 0.86 + 0.2 * sin(q[0] * 5 + i) * cos(q[2] * 4), p = [hub[0] + q[0] * k * T.R[0] * lump, hub[1] + q[1] * k * T.R[1] * lump, hub[2] + q[2] * k * T.R[0] * lump];
    const d = norm([q[0] / l + r.r(-0.35, 0.35), q[1] / l * 0.9 + (T.flat ? 0.35 : 0.3) + r.r(-0.3, 0.3), q[2] / l + r.r(-0.35, 0.35)]), s = r.r(...T.size) * (lod ? 1.05 : 0.82); card(m, r, T.tex[floor(r() * T.tex.length)], add(p, d, -s * 0.38), d, s, s * (T.tex[0] === 'poinci' ? 0.75 : 1), hub, HR, { sway: 0.55, nu: lod ? 1 : 2, nv: 1, bends: lod ? 0 : 0.2 });
  }
  return m;
}
const BUSHES = { grape: { R: [0.95, 0.75], y: 0.62, tex: 'grape', n: [18, 8], s: [0.8, 1.05] }, flower: { R: [0.62, 0.5], y: 0.42, tex: 'flower1', n: [15, 7], s: [0.62, 0.85] }, bloom: { R: [0.66, 0.42], y: 0.1, tex: 'flower1', n: [15, 8], s: [0.6, 0.8] } };
function bush(kind, lod) {
  const B = BUSHES[kind], m = new Shape(lod), r = rand(kind.length * 57 + 3), hub = [0, B.y, 0], N = B.n[lod]; for (let i = 0; i < N; i++) { const a = i * 2.39996 + r.r(-0.3, 0.3), t = (i + 0.5) / N, up = mix(0.15, 1, t), k = sqrt(1 - (up * 0.93) ** 2), d = norm([cos(a) * k * 0.75, 0.35 + up * 0.9, sin(a) * k * 0.75]), s = r.r(...B.s) * (lod ? 1.25 : 1), p = [cos(a) * k * B.R[0] * 0.5, up * B.R[1] * 0.75 - 0.02, sin(a) * k * B.R[0] * 0.5]; card(m, r, B.tex, add(p, d, -s * 0.12), d, s, s, hub, B.R, { sway: 0.25, nu: lod ? 1 : 2, bends: 0.16, turn: i % 3 === 0 ? r.r(-0.3, 0.3) : r.r(0.9, 2.2) }); }
  return m;
}
// a piece of hedge, 2 m long (x), 1.5 m high, 0.8 m deep: dark inside, twigs on all outer sides
function hedge(lod) {
  const m = new Shape(lod), r = rand(77), H = 1.5, D = 0.4, hub = [0, 0.7, 0], q = UV('dark', 0.5, 0.5); const face = (a, b, c, d, n) => m.quad(...[a, b, c, d].map((p) => m.v(p, n, q[0], q[1], p[1] < 0.1 ? 0.4 : 0.75, p[1] * 0.1, 0, 0)));
  const x = 1, y = H - 0.1, z = D - 0.09; face([-x, 0, z], [x, 0, z], [x, y, z], [-x, y, z], [0, 0.2, 1]); face([x, 0, -z], [-x, 0, -z], [-x, y, -z], [x, y, -z], [0, 0.2, -1]); face([-x, y, z], [x, y, z], [x, y, -z], [-x, y, -z], [0, 1, 0]); face([x, 0, z], [x, 0, -z], [x, y, -z], [x, y, z], [1, 0, 0]); face([-x, 0, -z], [-x, 0, z], [-x, y, z], [-x, y, -z], [-1, 0, 0]);
  const put = (p, n, s) => { const a = r() * TAU, w = n[1] ? [cos(a), 0.15, sin(a)] : n[2] ? [cos(a), sin(a), n[2] * 0.25] : [n[0] * 0.25, sin(a), cos(a)], d = norm(w); const side = norm(cross(d, n)), up = n; m.sheet(1, 1, (u, v) => { const c = add(add(add(p, d, (u - 0.5) * s), side, (v - 0.5) * s), n, 0.05 + 0.13 * u), t = UV('broad', 0.06 + 0.88 * v, 1 - 0.94 * u); return m.v(c, norm(add([up[0], up[1] + 0.35, up[2]], d, 0.25)), t[0], t[1], mix(0.7, 1, sat(c[1] / H)) * mix(0.8, 1, u), c[1] * 0.12, -0.02 - 0.5 * u, 1); }); }; // (less than nothing: no light comes through from behind, a hedge is dense)
  const nx = lod ? 4 : 6, s = lod ? 0.95 : 0.8; for (const sd of [-1, 1]) for (let j = 0; j < (lod ? 2 : 4); j++) for (let i = 0; i < nx; i++) put([mix(-x, x, (i + 0.5 + r.r(-0.25, 0.25)) / nx), lod ? 0.38 + j * 0.68 : 0.22 + j * 0.36 + r.r(-0.08, 0.08), sd * z], [0, 0, sd], s * r.r(0.9, 1.15)); for (let j = 0; j < (lod ? 1 : 2); j++) for (let i = 0; i < nx; i++) put([mix(-x, x, (i + 0.5) / nx), y, (lod ? 0 : j - 0.5) * 0.4 + r.r(-0.1, 0.1)], [0, 1, 0], s * r.r(1, 1.2)); for (const sd of [-1, 1]) for (let j = 0; j < (lod ? 1 : 2); j++) put([sd * x, 0.45 + j * 0.65, 0], [sd, 0, 0], s);
  void hub; return m;
}
// crossed upright cards: grasses, ferns
function tuft(tex, n, w, h, lod, { shade = 1, lean = 0.12, sway = 0.5, spread = 0.1 } = {}) {
  const m = new Shape(lod), r = rand(n * 7 + tex.length), hub = [0, h * 0.3, 0]; for (let i = 0; i < n; i++) { const a = (i / n) * PI + r.r(-0.2, 0.2), d = [cos(a), 0, sin(a)], f = [-sin(a), 0, cos(a)], o = [r.r(-spread, spread) * w, 0, r.r(-spread, spread) * w], l = r.r(-lean, lean); m.sheet(1, 1, (u, v) => { const p = add(add(add(o, d, (v - 0.5) * w), [0, 1, 0], u * h - 0.03), f, l * u * h), t = UV(tex, v, 1 - u); return m.v(p, norm([p[0] * 0.5, 1, p[2] * 0.5]), t[0], t[1], shade * mix(0.5, 1, u), sway * u, u, 1); }); } void hub; return m;
}
// a few single blades of grass, spread over half a square metre so that no clump is seen
function lawnTuft(n, seed) { const m = new Shape(0), r = rand(seed * 31), c = UV('shaft', 0.5, 0.5); for (let i = 0; i < n; i++) { const a = r() * TAU, l = r.r(0, TAU), o = [r.r(-0.27, 0.27), -0.01, r.r(-0.27, 0.27)], h = r.r(0.045, 0.12), w = r.r(0.005, 0.008), t = r.r(0.15, 0.7) * h, s = r.r(0.42, 0.72), d = [cos(a) * w, 0, sin(a) * w], N = norm([cos(l) * 0.35, 1, sin(l) * 0.35]); m.next(); m.i.push(m.v(add(o, d, -1), N, c[0], c[1], s * 0.6, 0, 0, 1), m.v(add(o, d), N, c[0], c[1], s * 0.6, 0, 0, 1), m.v(add(o, [cos(l) * t, h, sin(l) * t]), N, c[0], c[1], s, 0.35, 0.7, 1)); } return m; }
// palm in a pot: a bundle of thin stems with feather leaves; or a spiky plant
function potted(lod) {
  const m = new Shape(lod), r = rand(9), n = lod ? 7 : 12, sides = lod ? 6 : 10, q = (k, u, v) => UV(k, u, v, 8);
  m.sheet(sides, 3, (u, v) => { const a = u * TAU, P = [[0.19, 0], [0.27, 0.44], [0.29, 0.46], [0.25, 0.47]][Math.round(v * 3)], t = q('white', u, 1 - v * 0.9); return m.v([cos(a) * P[0], P[1], sin(a) * P[0]], norm([cos(a), 0.1, sin(a)]), t[0], t[1], mix(0.7, 1, v), 0, 0, 0); });
  { const c = q('soil', 0.5, 0.5), o = m.v([0, 0.43, 0], [0, 1, 0], c[0], c[1], 0.7, 0, 0, 0), R = []; for (let i = 0; i <= sides; i++) { const a = (i / sides) * TAU; R.push(m.v([cos(a) * 0.25, 0.44, sin(a) * 0.25], [0, 1, 0], c[0], c[1], 0.7, 0, 0, 0)); } for (let i = 0; i < sides; i++) m.i.push(o, R[i + 1], R[i]); }
  const hub = [0, 0.95, 0]; for (let i = 0; i < n; i++) { const a = (i + 0.5) / n, yaw = i * 2.39996 + r.r(-0.3, 0.3); feather(m, r, { o: [cos(yaw) * 0.06, 0.44, sin(yaw) * 0.06], yaw, e0: mix(1.45, 0.75, a), bend: mix(0.7, 1.35, a), L: r.r(0.95, 1.35), W: 0.2, fold: mix(0.3, 0.8, a), tex: 'areca', parts: lod ? 3 : 5, hub, R: 0.9, sway: 0.15, shade: mix(1, 0.8, a) }); }
  return m;
}
// areca palm as a garden bush: many stems from the ground
function areca(lod) { const m = new Shape(lod), r = rand(23), n = lod ? 9 : 18, hub = [0, 1.5, 0]; for (let i = 0; i < n; i++) { const a = (i + 0.5) / n, yaw = i * 2.39996 + r.r(-0.3, 0.3), R = 0.28 * sqrt(a); feather(m, r, { o: [cos(yaw) * R, 0, sin(yaw) * R], yaw, e0: mix(1.5, 1.05, a), bend: mix(0.8, 1.5, a), L: r.r(2, 3.1), W: 0.34, fold: mix(0.35, 0.85, a), tex: 'areca', parts: lod ? 3 : 6, hub, R: 1.6, sway: 0.4, shade: mix(1, 0.78, a) }); } return m; }

// ---------- the list ----------
// lods: makers for near, middle, far; dist: up to which distance each is shown (metres at 1080 lines); the last one hands over to the far picture
// (pic: its number in leaf-far.js, or -1: it fades away); shade 0: throws no shadow
export const PLANTS = {
  coco1: { lods: [0, 1, 2].map((l) => () => palm('coco', 0, l)), dist: [30, 85, 210], pic: 0, palm: ['coco', 0] },
  coco2: { lods: [0, 1, 2].map((l) => () => palm('coco', 1, l)), dist: [30, 85, 210], pic: 1, palm: ['coco', 1] },
  royal: { lods: [0, 1, 2].map((l) => () => palm('royal', 0, l)), dist: [30, 85, 210], pic: 2, palm: ['royal', 0] },
  sabal: { lods: [0, 1, 2].map((l) => () => palm('sabal', 0, l)), dist: [26, 75, 180], pic: 3, palm: ['sabal', 0] },
  oak: { lods: [0, 1].map((l) => () => tree('oak', l)), dist: [38, 120], pic: 4 },
  almond: { lods: [0, 1].map((l) => () => tree('almond', l)), dist: [34, 105], pic: 5 },
  flame: { lods: [0, 1].map((l) => () => tree('flame', l)), dist: [38, 120], pic: 6 },
  areca: { lods: [0, 1].map((l) => () => areca(l)), dist: [24, 95], pic: 7 },
  grape: { lods: [0, 1].map((l) => () => bush('grape', l)), dist: [20, 170], pic: -1 },
  flower: { lods: [0, 1].map((l) => () => bush('flower', l)), dist: [18, 130], pic: -1, kinds: 3 },
  bloom: { lods: [0, 1].map((l) => () => bush('bloom', l)), dist: [18, 130], pic: -1, kinds: 3 }, // flower beds: a low cushion
  hedge: { lods: [0, 1].map((l) => () => hedge(l)), dist: [22, 420], pic: -1 },
  pot: { lods: [0, 1].map((l) => () => potted(l)), dist: [14, 75], pic: -1 },
  oats: { lods: [() => tuft('oats', 4, 0.95, 1.12, 0, { lean: 0.32, spread: 0.3 })], dist: [260], pic: -1, shade: 0 },
  fern: { lods: [() => tuft('fern', 3, 0.5, 0.62, 0)], dist: [55], pic: -1, shade: 0 },
  blades: { lods: [() => lawnTuft(13, 3), () => lawnTuft(13, 4)], dist: [17], pic: -1, shade: 0 }, // lawn right in front of the camera (lawn.js)
  mat: { lods: [() => tuft('mat', 3, 1.1, 0.3, 0)], dist: [48], pic: -1, shade: 0 },
  spiky: { lods: [() => tuft('spiky', 3, 0.85, 0.72, 0, { sway: 0.1 })], dist: [60], pic: -1, shade: 0 },
};
for (const P of Object.values(PLANTS)) if (P.palm) P.lean = trunkAt(P.palm[0], P.palm[1], 1, PALM_H[P.palm[0]])[0]; // how far the top stands beside the foot
