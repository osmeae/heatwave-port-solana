// Smooth car skins. A body is made of soft sheets (lower body with bonnet and boot, cabin on top): bicubic B-splines over a control
// grid, so the curvature runs on without breaks, which is what makes reflections slide over a real car in clean lines.
// Windows, lamps, grilles and wheel arches are cut out of the sheets exactly along their outline (Patch.cut), and the cut edges get
// walls and seals. No browser needed: tests/car-card.mjs draws the result with plain Node.
export const sat = (x) => (x < 0 ? 0 : x > 1 ? 1 : x), sm = (a, b, x) => { x = sat((x - a) / (b - a)); return x * x * (3 - 2 * x); }, mix = (a, b, t) => a + (b - a) * t;

// curve with continuous curvature through [x, y] points (x ascending), flat outside of them
export function spline(p) {
  const n = p.length; if (n < 2) return () => p[0][1];
  const h = new Float64Array(n), m = new Float64Array(n), c = new Float64Array(n), d = new Float64Array(n);
  for (let i = 0; i < n - 1; i++) h[i] = p[i + 1][0] - p[i][0];
  for (let i = 1; i < n - 1; i++) { const w = 2 * (h[i - 1] + h[i]) - h[i - 1] * c[i - 1]; c[i] = h[i] / w; d[i] = (6 * ((p[i + 1][1] - p[i][1]) / h[i] - (p[i][1] - p[i - 1][1]) / h[i - 1]) - h[i - 1] * d[i - 1]) / w; }
  for (let i = n - 2; i > 0; i--) m[i] = d[i] - c[i] * m[i + 1];
  return (x) => {
    if (x <= p[0][0]) return p[0][1]; if (x >= p[n - 1][0]) return p[n - 1][1]; let i = 0; while (i < n - 2 && p[i + 1][0] < x) i++;
    const t = x - p[i][0], u = p[i + 1][0] - x, q = h[i]; return (m[i] * u * u * u + m[i + 1] * t * t * t) / (6 * q) + (p[i][1] / q - (m[i] * q) / 6) * u + (p[i + 1][1] / q - (m[i + 1] * q) / 6) * t;
  };
}

// Half outline seen from above: from the nose (x = 0) round the corner, along the side, round the tail. Each of the three parts comes
// back as points at equal distances. n = how square the corner is, b = how far the end face bows, t = how much narrower the car gets there.
export function ring({ zf, zr, w, cf, cr, nf = 3, nr = 3, bf = 0, br = 0, tf = 0, tr = 0 }) {
  const corner = (z0, s, len, n, b, w1) => { const a = []; for (let k = 0; k <= 160; k++) { const q = ((k / 160) * Math.PI) / 2, x = Math.pow(Math.sin(q), 2 / n), y = Math.pow(Math.max(0, Math.cos(q)), 2 / n); a.push([x * w1, z0 + s * (len * y - b * x * x)]); } return a; };
  const front = corner(zf - cf, 1, cf, nf, bf, w - tf), rear = corner(zr + cr, -1, cr, nr, br, w - tr).reverse(), z1 = zf - cf - bf, z2 = zr + cr + br, zm = (z1 + z2) / 2, side = [];
  for (let k = 0; k <= 60; k++) { const z = mix(z1, z2, k / 60); side.push([w - (z > zm ? tf * sm(zm, z1, z) : tr * sm(zm, z2, z)), z]); }
  return [front, side, rear];
}
export function lengthOf(line) { let l = 0; for (let i = 1; i < line.length; i++) l += Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]); return l; }
export function even(line, n) { // n points at equal distances along a polyline
  const out = [], L = lengthOf(line); let i = 1, at = 0;
  for (let k = 0; k < n; k++) { const want = (L * k) / (n - 1); for (;;) { const s = Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]); if (at + s >= want - 1e-9 || i === line.length - 1) { const t = s ? sat((want - at) / s) : 0; out.push([mix(line[i - 1][0], line[i][0], t), mix(line[i - 1][1], line[i][1], t)]); break; } at += s; i++; } }
  return out;
}

export class Sheet {
  constructor(nu, nv) { this.nu = nu; this.nv = nv; this.w = (nv + 2) * 3; this.P = new Float64Array((nu + 2) * this.w); }
  put(i, j, x, y, z) { const k = (i + 1) * this.w + (j + 1) * 3; this.P[k] = x; this.P[k + 1] = y; this.P[k + 2] = z; }
  get(i, j) { const k = (i + 1) * this.w + (j + 1) * 3; return [this.P[k], this.P[k + 1], this.P[k + 2]]; }
  // border control points: across the middle of the car (nose, tail, top) the sheet runs on as its own mirror image, at the bottom it just ends
  seal(top = true) {
    const { nu, nv, w, P } = this;
    for (let j = 1; j <= nv; j++) for (const [to, from] of [[0, 2], [nu + 1, nu - 1]]) { const a = to * w + j * 3, b = from * w + j * 3; P[a] = -P[b]; P[a + 1] = P[b + 1]; P[a + 2] = P[b + 2]; }
    for (let i = 0; i <= nu + 1; i++) { const r = i * w; for (let e = 0; e < 3; e++) { P[r + e] = 2 * P[r + 3 + e] - P[r + 6 + e]; const t = r + (nv + 1) * 3 + e; P[t] = top ? (e ? 1 : -1) * P[t - 6] : 2 * P[t - 3] - P[t - 6]; } }
    return this;
  }
  at(u, v, o) {
    let i = Math.floor(u), j = Math.floor(v); if (i < 0) i = 0; else if (i > this.nu - 2) i = this.nu - 2; if (j < 0) j = 0; else if (j > this.nv - 2) j = this.nv - 2;
    const s = u - i, t = v - j, s2 = s * s, s3 = s2 * s, t2 = t * t, t3 = t2 * t, P = this.P, w = this.w;
    const b0 = (1 - 3 * s + 3 * s2 - s3) / 36, b1 = (3 * s3 - 6 * s2 + 4) / 36, b2 = (-3 * s3 + 3 * s2 + 3 * s + 1) / 36, b3 = s3 / 36, c0 = 1 - 3 * t + 3 * t2 - t3, c1 = 3 * t3 - 6 * t2 + 4, c2 = -3 * t3 + 3 * t2 + 3 * t + 1, c3 = t3;
    const k0 = i * w + j * 3, k1 = k0 + w, k2 = k1 + w, k3 = k2 + w;
    for (let e = 0; e < 3; e++) {
      const q0 = b0 * P[k0 + e] + b1 * P[k1 + e] + b2 * P[k2 + e] + b3 * P[k3 + e], q1 = b0 * P[k0 + 3 + e] + b1 * P[k1 + 3 + e] + b2 * P[k2 + 3 + e] + b3 * P[k3 + 3 + e];
      const q2 = b0 * P[k0 + 6 + e] + b1 * P[k1 + 6 + e] + b2 * P[k2 + 6 + e] + b3 * P[k3 + 6 + e], q3 = b0 * P[k0 + 9 + e] + b1 * P[k1 + 9 + e] + b2 * P[k2 + 9 + e] + b3 * P[k3 + 9 + e];
      o[e] = c0 * q0 + c1 * q1 + c2 * q2 + c3 * q3;
    }
    return o;
  }
}

// signed distance to a closed outline (negative inside); r rounds its corners
export function outline(pts, r = 0) {
  const n = pts.length; let area = 0; for (let i = 0; i < n; i++) { const a = pts[i], b = pts[(i + 1) % n]; area += a[0] * b[1] - a[1] * b[0]; }
  if (r > 0) { // pull every edge inwards by r, the distance is measured to the smaller outline plus r
    const s = area > 0 ? 1 : -1, off = pts.map((a, i) => { const b = pts[(i + 1) % n], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = (-(b[1] - a[1]) / l) * s, ny = ((b[0] - a[0]) / l) * s; return [nx, ny, nx * a[0] + ny * a[1] + r]; });
    pts = pts.map((_, i) => { const [a, b, c] = off[(i + n - 1) % n], [d, e, f] = off[i], q = a * e - b * d; return Math.abs(q) < 1e-6 ? [pts[i][0] + a * r, pts[i][1] + b * r] : [(c * e - b * f) / q, (a * f - c * d) / q]; });
  }
  const X = new Float64Array(n), Y = new Float64Array(n), DX = new Float64Array(n), DY = new Float64Array(n), L = new Float64Array(n);
  for (let i = 0; i < n; i++) { const a = pts[i], b = pts[(i + 1) % n]; X[i] = a[0]; Y[i] = a[1]; DX[i] = b[0] - a[0]; DY[i] = b[1] - a[1]; L[i] = 1 / (DX[i] * DX[i] + DY[i] * DY[i] || 1); }
  return (x, y) => {
    let d = 1e9, inside = false;
    for (let i = 0; i < n; i++) { const wx = x - X[i], wy = y - Y[i]; let t = (wx * DX[i] + wy * DY[i]) * L[i]; t = t < 0 ? 0 : t > 1 ? 1 : t; const ex = wx - DX[i] * t, ey = wy - DY[i] * t, q = ex * ex + ey * ey; if (q < d) d = q; const y2 = Y[i] + DY[i]; if (Y[i] > y !== y2 > y && x < (DX[i] * (y - Y[i])) / DY[i] + X[i]) inside = !inside; }
    return (inside ? -Math.sqrt(d) : Math.sqrt(d)) - r;
  };
}

// one side (x >= 0) of a sheet as triangles
export class Patch {
  constructor(at, us, vs, uMax, vMax) {
    this.at = at; this.uMax = uMax; this.vMax = vMax; this.U = []; this.V = []; this.P = []; this.N = []; this.tris = []; this._a = [0, 0, 0]; this._b = [0, 0, 0]; const nu = us.length, nv = vs.length;
    for (const u of us) for (const v of vs) this.add(u, v);
    for (let i = 0; i < nu - 1; i++) for (let j = 0; j < nv - 1; j++) { const a = i * nv + j, b = a + nv, c = b + 1, d = a + 1; if ((i + j) & 1) this.tris.push(a, b, c, a, c, d); else this.tris.push(a, b, d, b, c, d); }
  }
  get n() { return this.U.length; }
  add(u, v) {
    const { at, _a: a, _b: b } = this, e = 0.03, u0 = Math.max(0, u - e), u1 = Math.min(this.uMax, u + e), v0 = Math.max(0, v - e), v1 = Math.min(this.vMax, v + e); at(u1, v, a); at(u0, v, b); const ux = a[0] - b[0], uy = a[1] - b[1], uz = a[2] - b[2]; at(u, v1, a); at(u, v0, b);
    const vx = a[0] - b[0], vy = a[1] - b[1], vz = a[2] - b[2]; let x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx; const l = Math.hypot(x, y, z); if (l > 1e-9) { x /= l; y /= l; z /= l; } else { // where many lines meet in one point (nose, tail): the direction a little further in
      const k = this.add(u + (u < this.uMax / 2 ? 0.6 : -0.6), v - 0.6) * 3; x = this.N[k]; y = this.N[k + 1]; z = this.N[k + 2]; this.U.pop(); this.V.pop(); this.P.length -= 3; this.N.length -= 3; }
    at(u, v, a); this.U.push(u); this.V.push(v); this.P.push(a[0], a[1], a[2]); this.N.push(x, y, z); return this.U.length - 1;
  }
  // split triangles along f(position, u, v) = 0. rim: pairs of points along the cut with the inside on their left
  cut(T, f) {
    const inn = [], out = [], rim = [], edges = new Map(), val = new Map(), p = [0, 0, 0], q = [0, 0, 0], P = this.P;
    const F = (k) => { let x = val.get(k); if (x === undefined) { p[0] = P[k * 3]; p[1] = P[k * 3 + 1]; p[2] = P[k * 3 + 2]; val.set(k, (x = f(p, this.U[k], this.V[k]))); } return x; };
    const cross = (a, b) => {
      const key = a < b ? a * 1e6 + b : b * 1e6 + a, old = edges.get(key); if (old !== undefined) return old; let t0 = 0, t1 = 1, f0 = F(a), f1 = F(b), t = 0.5; const ua = this.U[a], va = this.V[a], du = this.U[b] - ua, dv = this.V[b] - va;
      for (let i = 0; i < 4; i++) { t = t0 + ((t1 - t0) * f0) / (f0 - f1); const g = f(this.at(ua + du * t, va + dv * t, q), ua + du * t, va + dv * t); if (Math.abs(g) < 2e-4) break; if (g < 0 === f0 < 0) { t0 = t; f0 = g; } else { t1 = t; f1 = g; } }
      t = Math.min(0.985, Math.max(0.015, t)); const k = this.add(ua + du * t, va + dv * t); edges.set(key, k); return k;
    };
    for (let i = 0; i < T.length; i += 3) {
      let a = T[i], b = T[i + 1], c = T[i + 2]; const A = F(a) < 0, B = F(b) < 0, C = F(c) < 0; if (A === B && B === C) { (A ? inn : out).push(a, b, c); continue; }
      let one = A; if (A === C) { [a, b, c] = [b, c, a]; one = B; } else if (A === B) { [a, b, c] = [c, a, b]; one = C; } // a is the corner that is alone
      const x = cross(a, b), y = cross(a, c); (one ? inn : out).push(a, x, y); (one ? out : inn).push(x, b, c, x, c, y); if (one) rim.push(x, y); else rim.push(y, x);
    }
    return { inn, out, rim };
  }
}
// cut edges in walking order; each chain is a list of vertex numbers (closed ones repeat the first at the end)
export function chains(rim) {
  const next = new Map(), into = new Set(), out = []; for (let i = 0; i < rim.length; i += 2) { next.set(rim[i], rim[i + 1]); into.add(rim[i + 1]); }
  const walk = (s) => { const c = [s]; let k = s; while (next.has(k)) { const n = next.get(k); next.delete(k); c.push(n); k = n; if (k === s) break; } if (c.length > 1) out.push(c); };
  for (const s of [...next.keys()]) if (!into.has(s)) walk(s); for (const s of [...next.keys()]) if (next.has(s)) walk(s); return out;
}

// The growing mesh of one car. mat = { c: colour (linear r, g, b), r: roughness, m: metalness, k: kind, l: lamp, g: 1 = glass }
export class Skin {
  constructor(cap = 24000) { this.cap = cap; this.n = 0; this.P = new Float32Array(cap * 3); this.N = new Float32Array(cap * 3); this.C = new Float32Array(cap * 4); this.M = new Float32Array(cap * 4); this.T = new Float32Array(cap * 2); this.I = []; this.G = []; this.shade = null; }
  grow() { this.cap *= 2; for (const [k, s] of [['P', 3], ['N', 3], ['C', 4], ['M', 4], ['T', 2]]) { const a = new Float32Array(this.cap * s); a.set(this[k]); this[k] = a; } }
  v(x, y, z, nx, ny, nz, mat, s = -1, t = -1, ao = 1) {
    if (this.n >= this.cap) this.grow(); const i = this.n++, a = i * 3, b = i * 4, c = mat.c; this.P[a] = x; this.P[a + 1] = y; this.P[a + 2] = z; this.N[a] = nx; this.N[a + 1] = ny; this.N[a + 2] = nz;
    this.C[b] = c[0]; this.C[b + 1] = c[1]; this.C[b + 2] = c[2]; this.C[b + 3] = (mat.ao ?? 1) * ao * (this.shade ? this.shade(x, y, z, nx, ny, nz, mat) : 1); this.M[b] = mat.r; this.M[b + 1] = mat.m || 0; this.M[b + 2] = mat.k || 0; this.M[b + 3] = mat.l || 0; this.T[i * 2] = s; this.T[i * 2 + 1] = t; return i;
  }
  // part of a sheet, both sides of the car. off: metres along the normal · flip: seen from inside · uv(p, u, v) -> [s, t] · one: only this side
  patch(S, tris, mat, { off = 0, flip = false, uv = null, one = 0 } = {}) {
    const to = mat.g ? this.G : this.I, s = flip ? -1 : 1, p = [0, 0, 0];
    for (const m of one ? [one] : [1, -1]) {
      const map = new Int32Array(S.n).fill(-1), rev = flip !== m < 0;
      const at = (k) => { let i = map[k]; if (i >= 0) return i; const a = k * 3, nx = S.N[a], ny = S.N[a + 1], nz = S.N[a + 2]; p[0] = S.P[a]; p[1] = S.P[a + 1]; p[2] = S.P[a + 2]; const d = typeof off === 'function' ? off(p, S.U[k], S.V[k]) : off, q = uv ? uv(p, S.U[k], S.V[k], m) : null; return (map[k] = this.v(m * (p[0] + nx * d), p[1] + ny * d, p[2] + nz * d, m * nx * s, ny * s, nz * s, mat, q ? q[0] : -1, q ? q[1] : -1)); };
      for (let i = 0; i < tris.length; i += 3) { const a = at(tris[i]), b = at(tris[i + 1]), c = at(tris[i + 2]); if (rev) to.push(a, c, b); else to.push(a, b, c); }
    }
  }
  // a strip along a cut edge, both sides of the car. rows: [sideways, along the normal, how much its own normal turns sideways]; + = away from the inside of the cut
  strip(S, chain, rows, mat, { one = 0, uv = null } = {}) {
    const n = chain.length, closed = chain[0] === chain[n - 1], P = S.P, N = S.N, pt = [], to = mat.g ? this.G : this.I;
    for (let i = 0; i < n; i++) {
      const k = chain[i] * 3, a = chain[i ? i - 1 : closed ? n - 2 : 0] * 3, b = chain[i < n - 1 ? i + 1 : closed ? 1 : n - 1] * 3; let tx = P[b] - P[a], ty = P[b + 1] - P[a + 1], tz = P[b + 2] - P[a + 2]; const nx = N[k], ny = N[k + 1], nz = N[k + 2];
      let x = ty * nz - tz * ny, y = tz * nx - tx * nz, z = tx * ny - ty * nx; const l = Math.hypot(x, y, z) || 1; pt.push([P[k], P[k + 1], P[k + 2], nx, ny, nz, x / l, y / l, z / l]);
    }
    for (const m of one ? [one] : [1, -1]) {
      const base = this.n, w = rows.length; let run = 0;
      for (let i = 0; i < n; i++) { const [x, y, z, nx, ny, nz, sx, sy, sz] = pt[i]; if (i) run += Math.hypot(x - pt[i - 1][0], y - pt[i - 1][1], z - pt[i - 1][2]); rows.forEach(([d, h, q], j) => { const c = Math.sqrt(Math.max(0, 1 - q * q)), e = uv ? uv(run, j) : null; this.v(m * (x + sx * d + nx * h), y + sy * d + ny * h, z + sz * d + nz * h, m * (nx * c + sx * q), ny * c + sy * q, nz * c + sz * q, mat, e ? e[0] : -1, e ? e[1] : -1); }); }
      for (let i = 0; i < n - 1; i++) for (let j = 0; j < w - 1; j++) { const a = base + i * w + j, b = a + w, c = b + 1, d = a + 1; if (m > 0) to.push(a, d, b, b, d, c); else to.push(a, b, d, b, c, d); }
    }
  }
  // any surface given as f(i, j) -> [x, y, z] on ni x nj points; normals come from the neighbours
  grid(ni, nj, f, mat, { wi = false, wj = false, flip = false, both = false, uv = null, flat = null } = {}) {
    const Q = []; for (let i = 0; i < ni; i++) for (let j = 0; j < nj; j++) Q.push(f(i, j)); const at = (i, j) => Q[(wi ? (i + ni) % ni : Math.min(ni - 1, Math.max(0, i))) * nj + (wj ? (j + nj) % nj : Math.min(nj - 1, Math.max(0, j)))], to = mat.g ? this.G : this.I;
    let cx = 0, cy = 0, cz = 0; for (const q of Q) { cx += q[0] / Q.length; cy += q[1] / Q.length; cz += q[2] / Q.length; }
    for (const m of both ? [1, -1] : [1]) {
      const base = this.n, rev = flip !== m < 0, s = flip ? -1 : 1;
      for (let i = 0; i < ni; i++) for (let j = 0; j < nj; j++) {
        const a = at(i + 1, j), b = at(i - 1, j), c = at(i, j + 1), d = at(i, j - 1), p = Q[i * nj + j], ux = a[0] - b[0], uy = a[1] - b[1], uz = a[2] - b[2], vx = c[0] - d[0], vy = c[1] - d[1], vz = c[2] - d[2];
        let x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx, l = Math.hypot(x, y, z); if (l < 1e-10) { x = (p[0] - cx) * s; y = (p[1] - cy) * s; z = (p[2] - cz) * s; l = Math.hypot(x, y, z) || 1; } if (flat) { x = flat[0] * s; y = flat[1] * s; z = flat[2] * s; l = 1; } const q = uv ? uv(i, j) : null;
        this.v(m * p[0], p[1], p[2], (m * s * x) / l, (s * y) / l, (s * z) / l, mat, q ? q[0] : -1, q ? q[1] : -1);
      }
      for (let i = 0; i < (wi ? ni : ni - 1); i++) for (let j = 0; j < (wj ? nj : nj - 1); j++) { const a = base + i * nj + j, b = base + ((i + 1) % ni) * nj + j, c = base + ((i + 1) % ni) * nj + ((j + 1) % nj), d = base + i * nj + ((j + 1) % nj); if (rev) to.push(a, d, b, b, d, c); else to.push(a, b, d, b, c, d); }
    }
  }
  // flat four-cornered face, corners counter-clockwise seen from the front
  face(a, b, c, d, mat, { both = false, uv = null } = {}) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2]; let x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx; const l = Math.hypot(x, y, z) || 1, to = mat.g ? this.G : this.I;
    for (const m of both ? [1, -1] : [1]) { const k = this.n; [a, b, c, d].forEach((p, i) => this.v(m * p[0], p[1], p[2], (m * x) / l, y / l, z / l, mat, uv ? uv[i * 2] : -1, uv ? uv[i * 2 + 1] : -1)); if (m > 0) to.push(k, k + 1, k + 2, k, k + 2, k + 3); else to.push(k, k + 2, k + 1, k, k + 3, k + 2); }
  }
  // box with soft edges: centre, half sizes, bevel, turn(point) places it
  box(c, h, mat, { bevel = 0, turn = null, both = false, skip = '' } = {}) {
    const f = turn || ((p) => p), b = Math.min(bevel, h[0], h[1], h[2]), P = (x, y, z) => f([c[0] + x, c[1] + y, c[2] + z]);
    for (let a = 0; a < 3; a++) for (const s of [1, -1]) {
      if (skip.includes('xyz'[a] + (s > 0 ? '+' : '-'))) continue; const e = (a + 1) % 3, g = (a + 2) % 3, q = [0, 0, 0], at = (i, j) => { q[a] = s * h[a]; q[e] = i * (h[e] - b); q[g] = j * (h[g] - b); return P(q[0], q[1], q[2]); };
      if (s > 0) this.face(at(-1, -1), at(1, -1), at(1, 1), at(-1, 1), mat, { both }); else this.face(at(-1, -1), at(-1, 1), at(1, 1), at(1, -1), mat, { both });
    }
    if (b > 0) for (let a = 0; a < 3; a++) { const e = (a + 1) % 3, g = (a + 2) % 3; for (const s of [1, -1]) for (const t of [1, -1]) { const q = (l, u, w) => { const o = [0, 0, 0]; o[a] = l * (h[a] - b); o[e] = s * (h[e] - u); o[g] = t * (h[g] - w); return P(o[0], o[1], o[2]); }; if (s * t > 0) this.face(q(-1, 0, b), q(1, 0, b), q(1, b, 0), q(-1, b, 0), mat, { both }); else this.face(q(-1, b, 0), q(1, b, 0), q(1, 0, b), q(-1, 0, b), mat, { both }); } }
  }
  // soft lump: half sizes h, e = 1 ball … 0.3 rounded box
  blob(c, h, mat, { e = 0.5, ni = 10, nj = 7, turn = null, both = false } = {}) {
    const f = turn || ((p) => p), g = (x) => Math.sign(x) * Math.pow(Math.abs(x), e);
    this.grid(ni, nj, (i, j) => { const a = (i / ni) * 2 * Math.PI, b = (j / (nj - 1) - 0.5) * Math.PI, cb = g(Math.cos(b)); return f([c[0] + h[0] * cb * g(Math.cos(a)), c[1] + h[1] * g(Math.sin(b)), c[2] - h[2] * cb * g(Math.sin(a))]); }, mat, { wi: true, both });
  }
  // round bar through points
  tube(path, r, mat, { n = 6, both = false } = {}) {
    const m = path.length, T = path.map((p, i) => { const a = path[Math.max(0, i - 1)], b = path[Math.min(m - 1, i + 1)], d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(...d) || 1; return d.map((x) => x / l); });
    this.grid(m, n, (i, j) => { const t = T[i], up = Math.abs(t[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0]; let ax = t[1] * up[2] - t[2] * up[1], ay = t[2] * up[0] - t[0] * up[2], az = t[0] * up[1] - t[1] * up[0]; const l = Math.hypot(ax, ay, az) || 1; ax /= l; ay /= l; az /= l; const bx = ay * t[2] - az * t[1], by = az * t[0] - ax * t[2], bz = ax * t[1] - ay * t[0], q = (j / n) * 2 * Math.PI, R = typeof r === 'function' ? r(i / (m - 1)) : r, c = Math.cos(q) * R, s = -Math.sin(q) * R; return [path[i][0] + ax * c + bx * s, path[i][1] + ay * c + by * s, path[i][2] + az * c + bz * s]; }, mat, { wj: true, both });
  }
  // something turned round the x axis: profile = [[x, radius], …] from outside to inside
  lathe(profile, n, mat, { c = [0, 0, 0], uv = null, both = false, from = 0, to = 1 } = {}) {
    const full = to - from >= 0.999, ni = full ? n : n + 1; this.grid(ni, profile.length, (i, j) => { const a = (from + ((to - from) * i) / n) * 2 * Math.PI, [x, r] = profile[j]; return [c[0] + x, c[1] + Math.sin(a) * r, c[2] + Math.cos(a) * r]; }, mat, { wi: full, uv, both });
  }
}
