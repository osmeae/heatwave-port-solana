// "Barracuda": the line of the roller coaster on Isla Brava. Pure numbers: where the track runs, which way is up, how fast the train is.
// Station - lift hill - first drop over the canal - second hill - loop - spiral - bunny hops - brakes - station.
const G = 9.81, LIFT = 3.4, SLOW = 3;
const loop = (x0, x1, zc, y0, rz, ry, n) => { const l = []; for (let i = 0; i <= n; i++) { const a = (i / n) * 2 * Math.PI; l.push([x0 + (x1 - x0) * (i / n), y0 + ry * (1 - Math.cos(a)), zc + rz * Math.sin(a), 1]); } return l; };
export const LINE = [
  [-910, 2.6, 311], [-910, 2.6, 327], [-910, 2.6, 343], [-908, 2.7, 353], [-901.5, 2.9, 359], [-895, 3.6, 355], [-893, 6.4, 346], [-893, 16, 329], [-893, 27, 309.5], [-892.6, 33.6, 296], [-889.5, 35.8, 286], [-882, 35, 279.5], [-873, 32.6, 281.5], [-867, 27, 290],
  [-865, 14, 304], [-864.5, 5.2, 320], [-864.5, 5.4, 334], [-864.5, 14, 350], [-864.5, 22.4, 365], [-864.5, 21.6, 379], [-864.5, 12, 393], [-864.5, 5.6, 406],
  ...loop(-864.5, -858.5, 420, 4.7, 8.6, 9, 12),
  [-858.4, 5.6, 434], [-859, 11, 450], [-863.5, 16.2, 464], [-874, 18.2, 473], [-888, 17.4, 475.5], [-902, 15.6, 470], [-909.5, 13.9, 457], [-907, 12.3, 443.5], [-895, 10.9, 437], [-882.5, 9.7, 443], [-878.5, 8.6, 456], [-885, 7.8, 468], [-899, 7.6, 474], [-914, 8, 470], [-924, 7.6, 458], [-927.5, 5, 443],
  [-928, 9, 428], [-928, 4.8, 413], [-928, 8.4, 399], [-928, 4.8, 385], [-928, 6.8, 372], [-928, 5, 358], [-928, 5, 342], [-928, 4.8, 326], [-928, 4.2, 311], [-925.6, 3.4, 300], [-919, 2.8, 294.6], [-912.4, 2.6, 299.5],
];
let C = null;
export function coaster() {
  if (C) return C; const P = LINE, n = P.length, at = (i) => P[((i % n) + n) % n], raw = [], inv = [];
  for (let i = 0; i < n; i++) { const p = [at(i - 1), at(i), at(i + 1), at(i + 2)], T = [0]; for (let q = 0; q < 3; q++) T.push(T[q] + Math.hypot(...[0, 1, 2].map((k) => p[q + 1][k] - p[q][k])) ** 0.5); for (let j = 0; j < 40; j++) { const t = T[1] + ((T[2] - T[1]) * j) / 40, L = (a, b, u, v) => [0, 1, 2].map((k) => ((v - t) * a[k] + (t - u) * b[k]) / (v - u)), A = L(p[0], p[1], T[0], T[1]), B = L(p[1], p[2], T[1], T[2]), D = L(p[2], p[3], T[2], T[3]); raw.push(L(L(A, B, T[0], T[2]), L(B, D, T[1], T[3]), T[1], T[2])); inv.push(p[1][3] && p[2][3] ? 1 : 0); } }
  const S = [0]; for (let i = 1; i <= raw.length; i++) S.push(S[i - 1] + Math.hypot(...[0, 1, 2].map((k) => raw[i % raw.length][k] - raw[i - 1][k]))); const len = S[raw.length], N = Math.round(len / 0.5), ds = len / N, w = (i) => ((i % N) + N) % N, p = [], flip = []; let j = 0;
  for (let i = 0; i < N; i++) { const s = i * ds; while (S[j + 1] < s) j++; const f = (s - S[j]) / (S[j + 1] - S[j]), a = raw[j], b = raw[(j + 1) % raw.length]; p.push([0, 1, 2].map((k) => a[k] + (b[k] - a[k]) * f)); flip.push(inv[j]); }
  for (let r = 0; r < 30; r++) { const q = p.map((v, i) => (flip[i] ? v : v.map((x, k) => x * 0.5 + (p[w(i - 1)][k] + p[w(i + 1)][k]) * 0.25))); for (let i = 0; i < N; i++) p[i] = q[i]; }
  const norm = (v) => { const l = Math.hypot(...v) || 1; return v.map((x) => x / l); }, f = p.map((_, i) => norm([0, 1, 2].map((k) => p[w(i + 2)][k] - p[w(i - 2)][k]))), k = p.map((_, i) => [0, 1, 2].map((q) => (f[w(i + 2)][q] - f[w(i - 2)][q]) / (4 * ds)));
  // speed: chain up to the top, then only height and a little friction, brakes before the station
  let top = 0; for (let i = 0; i < N; i++) if (p[i][1] > p[top][1]) top = i; const st0 = p.findIndex((q) => q[2] > 330), lift0 = p.findIndex((q, i) => i > st0 && q[1] > 4.2 && f[i][1] > 0.3), v = new Float64Array(N); let brake = N; for (let i = N - 1; i > 0; i--) if (p[i][0] < -927 && p[i][2] > 356) { brake = i; break; }
  for (let i = 0; i < N; i++) { if (i <= lift0) v[i] = i < st0 ? 2 : 3 + (LIFT - 3) * Math.min(1, (i - st0) / 40); else if (i <= top) v[i] = LIFT; else { let e = v[i - 1] ** 2 - 2 * G * (p[i][1] - p[i - 1][1]) - (0.24 + 0.0013 * v[i - 1] ** 2) * ds; if (i > brake) e = Math.max(SLOW ** 2, Math.min(e, v[i - 1] ** 2 - 2 * 5.4 * ds)); v[i] = Math.sqrt(Math.max(4.5 ** (i > brake ? 0 : 2), e)); if (i > brake) v[i] = Math.max(SLOW - 0.6, v[i]); } }
  // up: against what one feels. Over hills only the sideways part counts, or the track would turn over; in the loop up is towards its middle
  let u = p.map((_, i) => { const a = k[i].map((x) => x * v[i] ** 2); if (flip[i]) { return norm([a[0] * 0.2, a[1] + 1.5, a[2]]); } return norm([a[0] * 0.92, G, a[2] * 0.92]); });
  for (let r = 0; r < 44; r++) u = u.map((x, i) => (flip[i] && flip[w(i - 8)] && flip[w(i + 8)] ? x : norm([0, 1, 2].map((q) => u[w(i - 1)][q] + 2 * x[q] + u[w(i + 1)][q])))); u = u.map((x, i) => { const d = x[0] * f[i][0] + x[1] * f[i][1] + x[2] * f[i][2]; return norm(x.map((q, m) => q - f[i][m] * d)); });
  const left = u.map((y, i) => [y[1] * f[i][2] - y[2] * f[i][1], y[2] * f[i][0] - y[0] * f[i][2], y[0] * f[i][1] - y[1] * f[i][0]]), gs = p.map((_, i) => ((k[i][0] * u[i][0] + k[i][1] * u[i][1] + k[i][2] * u[i][2]) * v[i] ** 2) / G + u[i][1]);
  return (C = { N, ds, len, p, f, u, l: left, v, flip, top, lift0, st0, brake, gs });
}
