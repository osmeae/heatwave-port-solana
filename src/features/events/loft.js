// Round shapes for the mesh kit of features/life.js (which knows boxes, cylinders and flat faces only): a skin pulled over rings, with soft light on it.
//   loft(k, rings, sides)   ring: [x, y, z, half width, half height, 0xrrggbb]; they stand at right angles to the line through their middles, which runs in the yz plane
//   curve(points, n)        more points on a soft line through the given ones (any number of values each; colours, the 6th value, are not mixed)
const TAU = Math.PI * 2, hyp = Math.hypot;
export function curve(P, n = 3) {
  const out = [], at = (i) => P[Math.max(0, Math.min(P.length - 1, i))];
  for (let i = 0; i + 1 < P.length; i++) for (let j = 0; j < n; j++) { const t = j / n, a = at(i - 1), b = at(i), c = at(i + 1), d = at(i + 2); out.push(b.map((v, q) => (q === 5 ? v : 0.5 * (2 * v + (c[q] - a[q]) * t + (2 * a[q] - 5 * v + 4 * c[q] - d[q]) * t * t + (3 * v - a[q] - 3 * c[q] + d[q]) * t * t * t)))); }
  out.push(P[P.length - 1]); for (const r of out) { r[3] = Math.max(0.001, r[3]); r[4] = Math.max(0.001, r[4]); } return out;
}
export function loft(k, R, sides = 8) {
  const n = R.length, at = (i) => R[Math.max(0, Math.min(n - 1, i))], P = [], N = [];
  for (let i = 0; i < n; i++) { const a = at(i - 1), b = at(i + 1), l = hyp(b[1] - a[1], b[2] - a[2]) || 1, ty = (b[1] - a[1]) / l, tz = (b[2] - a[2]) / l, r = R[i]; P.push(Array.from({ length: sides }, (_, j) => { const c = Math.cos((j / sides) * TAU) * r[3], s = Math.sin((j / sides) * TAU) * r[4]; return [r[0] + c, r[1] + s * tz, r[2] - s * ty]; })); }
  const p = (i, j) => P[Math.max(0, Math.min(n - 1, i))][(j + sides) % sides];
  for (let i = 0; i < n; i++) N.push(P[i].map((q, j) => { const a = p(i, j - 1), b = p(i, j + 1), c = p(i - 1, j), d = p(i + 1, j), u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [d[0] - c[0], d[1] - c[1], d[2] - c[2]]; let m = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]; const o = [q[0] - R[i][0], q[1] - R[i][1], q[2] - R[i][2]]; let l = hyp(...m); if (l < 1e-9) { m = o; l = hyp(...m) || 1; } if (m[0] * o[0] + m[1] * o[1] + m[2] * o[2] < 0) l = -l; return m.map((x) => x / l); }));
  // the kit gives a face one normal and one order of its corners; the soft normals go in afterwards, corner by corner
  const o = k.o, key = (x, y, z) => `${x.toFixed(5)},${y.toFixed(5)},${z.toFixed(5)}`, soft = new Map(); for (let i = 0; i < n; i++) for (let j = 0; j < sides; j++) soft.set(key(...k.v(...P[i][j])), k.nv(...N[i][j]));
  const from = o.p.length; for (let i = 0; i + 1 < n; i++) for (let j = 0; j < sides; j++) { const a = P[i][j], b = p(i, j + 1), c = p(i + 1, j + 1), d = p(i + 1, j), m = N[i][j], q = N[i + 1][(j + 1) % sides]; k.quad(a, b, c, d, [m[0] + q[0], m[1] + q[1], m[2] + q[2]], R[i][5]); }
  for (let i = from; i < o.p.length; i += 3) { const s = soft.get(key(o.p[i], o.p[i + 1], o.p[i + 2])); if (s) [o.n[i], o.n[i + 1], o.n[i + 2]] = s; } return k;
}
