// Shapes and paint of the light aircraft: the Gull 200 (two-seat low-wing tourer) and the Kestrel S2 (stunt plane).
// Every outside surface is sampled from a smooth function (spline fuselage, NACA wing sections), so reflections run cleanly over it.
// Paint, panel lines, rivets, lettering and dirt live in one painted picture per aircraft (the "atlas"), so the whole outside is ONE
// material. The cabin uses vertex colours. Model space: metres, y = 0 at the wheels, +z nose, +x LEFT (minus cg = centre of gravity).
import * as THREE from 'three';

const PI = Math.PI, clamp = (x, a, b) => (x < a ? a : x > b ? b : x), lerp = (a, b, t) => a + (b - a) * t, sst = (a, b, x) => { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };
// smooth curve through [x, value] keys without overshoot (monotone cubic)
export function spline(keys) {
  const k = keys.slice().sort((a, b) => a[0] - b[0]), n = k.length, h = [], d = [], m = [];
  for (let i = 0; i < n - 1; i++) { h.push(k[i + 1][0] - k[i][0]); d.push((k[i + 1][1] - k[i][1]) / h[i]); }
  m.push(d[0]); for (let i = 1; i < n - 1; i++) m.push(d[i - 1] * d[i] <= 0 ? 0 : (3 * (h[i - 1] + h[i])) / ((2 * h[i] + h[i - 1]) / d[i - 1] + (h[i] + 2 * h[i - 1]) / d[i])); m.push(d[n - 2]);
  return (x) => {
    if (x <= k[0][0]) return k[0][1]; if (x >= k[n - 1][0]) return k[n - 1][1]; let i = 0; while (x > k[i + 1][0]) i++;
    const t = (x - k[i][0]) / h[i], t2 = t * t, t3 = t2 * t; return (2 * t3 - 3 * t2 + 1) * k[i][1] + (t3 - 2 * t2 + t) * h[i] * m[i] + (-2 * t3 + 3 * t2) * k[i + 1][1] + (t3 - t2) * h[i] * m[i + 1];
  };
}

// ---------------------------------------------------------------- geometry collector
class Geo {
  constructor(colour) { this.p = []; this.n = []; this.u = []; this.i = []; this.c = colour ? [] : null; this.count = 0; }
  vert(p, n, a) { this.p.push(p[0], p[1], p[2]); this.n.push(n[0], n[1], n[2]); if (this.c) this.c.push(a[0], a[1], a[2]); else this.u.push(a[0], a[1]); return this.count++; }
  // sample P(u,v) on a grid; normals from the surface itself; faces away from its own middle (inward: the other way). att(u,v,p) = uv or colour
  surf(nu, nv, P, att, o = {}) {
    const e = 1e-3, L = [], N = [], c = [0, 0, 0], base = this.count, A = typeof att === 'function' ? att : () => att;
    for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) {
      const u = i / nu, v = j / nv, p = P(u, v); let u1 = u, v1 = v, l = 0, x = 0, y = 0, z = 0;
      for (let k = 0; k < 3 && l < 1e-12; k++) {
        if (k) { u1 = clamp(u, 0.004 * k, 1 - 0.004 * k); v1 = clamp(v, 0.004 * k, 1 - 0.004 * k); }
        const a = P(Math.min(1, u1 + e), v1), b = P(Math.max(0, u1 - e), v1), q = P(u1, Math.min(1, v1 + e)), r = P(u1, Math.max(0, v1 - e)), ax = a[0] - b[0], ay = a[1] - b[1], az = a[2] - b[2], bx = q[0] - r[0], by = q[1] - r[1], bz = q[2] - r[2];
        x = ay * bz - az * by; y = az * bx - ax * bz; z = ax * by - ay * bx; l = x * x + y * y + z * z;
      }
      l = Math.sqrt(l) || 1; L.push(p); N.push([x / l, y / l, z / l]); c[0] += p[0]; c[1] += p[1]; c[2] += p[2];
    }
    const m = L.length; c[0] /= m; c[1] /= m; c[2] /= m; let s = 0; if (o.dir) for (let k = 0; k < m; k++) s += N[k][0] * o.dir[0] + N[k][1] * o.dir[1] + N[k][2] * o.dir[2]; else for (let k = 0; k < m; k++) s += N[k][0] * (L[k][0] - c[0]) + N[k][1] * (L[k][1] - c[1]) + N[k][2] * (L[k][2] - c[2]);
    const flip = s < 0 !== !!o.inward; let k = 0;
    for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++, k++) this.vert(L[k], flip ? [-N[k][0], -N[k][1], -N[k][2]] : N[k], A(i / nu, j / nv, L[k]));
    const w = nv + 1; for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) { if (o.skip && o.skip((i + 0.5) / nu, (j + 0.5) / nv)) continue; const a = base + i * w + j, b = a + w; if (flip) this.i.push(a, b + 1, b, a, a + 1, b + 1); else this.i.push(a, b, b + 1, a, b + 1, a + 1); }
    return this;
  }
  // flat polygon strip between two point lists
  strip(A, B, n, att) { const b = this.count; for (let k = 0; k < A.length; k++) { this.vert(A[k], n, typeof att === 'function' ? att(A[k]) : att); this.vert(B[k], n, typeof att === 'function' ? att(B[k]) : att); } for (let k = 0; k < A.length - 1; k++) { const a = b + k * 2, p = this.p, i = [a, a + 1, a + 3], q = i.map((v) => [p[v * 3], p[v * 3 + 1], p[v * 3 + 2]]); let ux = q[1][0] - q[0][0], uy = q[1][1] - q[0][1], uz = q[1][2] - q[0][2], vx = q[2][0] - q[0][0], vy = q[2][1] - q[0][1], vz = q[2][2] - q[0][2]; const d = (uy * vz - uz * vy) * n[0] + (uz * vx - ux * vz) * n[1] + (ux * vy - uy * vx) * n[2]; if (d >= 0) this.i.push(a, a + 1, a + 3, a, a + 3, a + 2); else this.i.push(a, a + 3, a + 1, a, a + 2, a + 3); } return this; }
  // round tube along points; r = radius or list
  tube(pts, r, seg, att, cap = true) {
    const T = pts.map((p) => new THREE.Vector3(...p)), up = new THREE.Vector3(), t = new THREE.Vector3(), nn = [], bb = [];
    T.forEach((p, k) => { t.copy(T[Math.min(T.length - 1, k + 1)]).sub(T[Math.max(0, k - 1)]).normalize(); if (!k) up.set(0, 1, 0); if (Math.abs(up.dot(t)) > 0.95) up.set(1, 0, 0); const n = new THREE.Vector3().crossVectors(t, up).normalize(), b = new THREE.Vector3().crossVectors(t, n); nn.push(n); bb.push(b); up.copy(b).negate(); });
    const R = (k) => (Array.isArray(r) ? r[k] : r), b0 = this.count, C = typeof att === 'function' ? att : () => att;
    T.forEach((p, k) => { for (let j = 0; j <= seg; j++) { const a = (j / seg) * 2 * PI, c = Math.cos(a), s = Math.sin(a), nx = nn[k].x * c + bb[k].x * s, ny = nn[k].y * c + bb[k].y * s, nz = nn[k].z * c + bb[k].z * s; this.vert([p.x + nx * R(k), p.y + ny * R(k), p.z + nz * R(k)], [nx, ny, nz], C(k / (T.length - 1), j / seg)); } });
    const w = seg + 1; for (let k = 0; k < T.length - 1; k++) for (let j = 0; j < seg; j++) { const a = b0 + k * w + j, b = a + w; this.i.push(a, a + 1, b + 1, a, b + 1, b); }
    if (cap) for (const k of [0, T.length - 1]) { t.copy(T[k]).sub(T[k ? k - 1 : 1]).normalize(); const o = this.vert(T[k].toArray(), t.toArray(), C(k ? 1 : 0, 0)); for (let j = 0; j <= seg; j++) { const a = (j / seg) * 2 * PI, c = Math.cos(a) * R(k), s = Math.sin(a) * R(k); this.vert([T[k].x + nn[k].x * c + bb[k].x * s, T[k].y + nn[k].y * c + bb[k].y * s, T[k].z + nn[k].z * c + bb[k].z * s], t.toArray(), C(k ? 1 : 0, 0)); } for (let j = 0; j < seg; j++) if (k) this.i.push(o, o + 1 + j, o + 2 + j); else this.i.push(o, o + 2 + j, o + 1 + j); }
    return this;
  }
  // rounded box / egg: e near 0 = box, 1 = ellipsoid. rx tilts it back
  pill(c, s, e, att, seg = 10, rx = 0, rz = 0) {
    const pw = (x, k) => Math.sign(x) * Math.abs(x) ** k, cr = Math.cos(rx), sr = Math.sin(rx), cz = Math.cos(rz), sz = Math.sin(rz);
    return this.surf(Math.max(4, Math.round(seg * 0.7)), seg, (u, v) => { const a = (u - 0.5) * PI, b = v * 2 * PI, x = pw(Math.cos(a), e) * pw(Math.cos(b), e) * s[0], z = pw(Math.cos(a), e) * pw(Math.sin(b), e) * s[2], y = pw(Math.sin(a), e) * s[1], y1 = y * cr - z * sr, z1 = y * sr + z * cr; return [c[0] + x * cz - y1 * sz, c[1] + x * sz + y1 * cz, c[2] + z1]; }, att);
  }
  box(c, s, att, rx = 0) { const g = new THREE.BoxGeometry(...s); if (rx) g.rotateX(rx); g.translate(...c); return this.add(g, att); }
  add(g, att, m) { if (m) g.applyMatrix4(m); const P = g.attributes.position, N = g.attributes.normal, b = this.count; for (let k = 0; k < P.count; k++) { const p = [P.getX(k), P.getY(k), P.getZ(k)]; this.vert(p, [N.getX(k), N.getY(k), N.getZ(k)], typeof att === 'function' ? att(p) : att); } if (g.index) for (let k = 0; k < g.index.count; k++) this.i.push(b + g.index.getX(k)); else for (let k = 0; k < P.count; k++) this.i.push(b + k); g.dispose(); return this; }
  build(off = [0, 0, 0]) {
    const g = new THREE.BufferGeometry(), p = new Float32Array(this.p); for (let k = 0; k < p.length; k += 3) { p[k] -= off[0]; p[k + 1] -= off[1]; p[k + 2] -= off[2]; }
    g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3)); if (this.c) g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3)); else g.setAttribute('uv', new THREE.Float32BufferAttribute(this.u, 2));
    g.setIndex(this.i); g.computeBoundingSphere(); g.computeBoundingBox(); return g;
  }
}
const lin = (h) => { const c = new THREE.Color(h); return [c.r, c.g, c.b]; };

// ---------------------------------------------------------------- fuselage: cross-sections that change smoothly along z
function fuselage(keys, sill) {
  const col = (i) => spline(keys.map((k) => [k[0], k[i]])), W = col(1), BE = col(2), TO = col(3), BO = col(4), NT = col(5), NB = col(6), Y = spline(sill), cache = new Map(), K = 14;
  // table of one side of the section at z: points from bottom to top, with the share of the way round
  const tab = (z) => {
    const key = Math.round(z * 1e5); let t = cache.get(key); if (t) return t; const w = W(z), be = BE(z), to = TO(z), bo = BO(z), a = 2 / NB(z), b = 2 / NT(z), X = [], Yy = [], S = [0];
    for (let k = 0; k <= K; k++) { const f = (k / K) * PI / 2; X.push(w * Math.sin(f) ** a); Yy.push(be - (be - bo) * Math.cos(f) ** a); } for (let k = 1; k <= K; k++) { const f = (k / K) * PI / 2; X.push(w * Math.cos(f) ** b); Yy.push(be + (to - be) * Math.sin(f) ** b); }
    X[2 * K] = 0; X[0] = 0; for (let k = 1; k < X.length; k++) S.push(S[k - 1] + Math.hypot(X[k] - X[k - 1], Yy[k] - Yy[k - 1])); const L = S[S.length - 1]; t = { X, Y: Yy, S: S.map((s) => (s / L) * 0.5), L }; if (cache.size > 4000) cache.clear(); cache.set(key, t); return t;
  };
  // v: 0 = under the belly, up the LEFT side, 0.5 = top, down the right side, 1 = belly
  const pt = (z, v) => { v = ((v % 1) + 1) % 1; const s = v <= 0.5 ? 1 : -1, q = s > 0 ? v : 1 - v, t = tab(z), S = t.S; let a = 0, b = S.length - 1; while (b - a > 1) { const m = (a + b) >> 1; if (S[m] <= q) a = m; else b = m; } const f = clamp((q - S[a]) / (S[b] - S[a] || 1), 0, 1); return [s * lerp(t.X[a], t.X[b], f), lerp(t.Y[a], t.Y[b], f), z]; };
  const vOf = (z, y) => { const t = tab(z), Yy = t.Y; let a = 0, b = Yy.length - 1; if (y <= Yy[0]) return 0; if (y >= Yy[b]) return 0.5; while (b - a > 1) { const m = (a + b) >> 1; if (Yy[m] <= y) a = m; else b = m; } return lerp(t.S[a], t.S[b], (y - Yy[a]) / (Yy[b] - Yy[a] || 1)); };
  return { pt, vOf, sill: Y, vs: (z) => vOf(z, Y(z)), W, TO, BO, BE, z0: Math.max(...keys.map((k) => k[0])), z1: Math.min(...keys.map((k) => k[0])), len: (z) => tab(z).L * 2 };
}

// ---------------------------------------------------------------- the painted atlas (logical size 2048 x 1024)
const AW = 2048, AH = 1024, R = { fus: [0, 0, 1480, 620], wt: [0, 628, 1040, 194], wb: [0, 828, 1040, 192], fin: [1492, 4, 290, 304], stb: [1492, 320, 370, 160], spt: [1492, 492, 240, 126], t1: [1052, 640, 420, 110], t2: [1052, 760, 420, 110] };
const SW = ['white', 'under', 'a1', 'a2', 'a3', 'dark', 'black', 'rubber', 'metal', 'chrome', 'yellow', 'grey', 'skin', 'red', 'cabin', 'glass'];
const px = (r, a, b) => [r[0] + clamp(a, 0, 1) * r[2], r[1] + clamp(b, 0, 1) * r[3]], uvp = ([x, y]) => [x / AW, 1 - y / AH];
const sw = (n) => { const i = SW.indexOf(n); return uvp([1800 + (i % 4) * 60 + 30, 20 + Math.floor(i / 4) * 60 + 30]); };
class Atlas {
  constructor(k, pal, fus) {
    const c = (this.canvas = document.createElement('canvas')); c.width = AW * k; c.height = AH * k; const g = (this.g = c.getContext('2d')); g.scale(k, k); this.pal = pal; this.F = fus; this.rnd = (() => { let s = 7; return () => (s = (s * 16807) % 2147483647) / 2147483647; })();
    g.fillStyle = pal.white; g.fillRect(0, 0, AW, AH); SW.forEach((n, i) => { g.fillStyle = pal[n] || '#888'; g.fillRect(1800 + (i % 4) * 60, 20 + Math.floor(i / 4) * 60, 60, 60); });
  }
  clip(r, f) { const g = this.g; g.save(); g.beginPath(); g.rect(r[0] - 3, r[1] - 3, r[2] + 6, r[3] + 6); g.clip(); f(g); g.restore(); }
  // canvas place of a point on the side of the fuselage; s = +1 left, -1 right
  at(z, y, s) { const v = this.F.vOf(z, y); return px(R.fus, (this.F.z0 - z) / (this.F.z0 - this.F.z1), s > 0 ? v : 1 - v); }
  atV(z, v) { return px(R.fus, (this.F.z0 - z) / (this.F.z0 - this.F.z1), v); }
  // painted band along both sides between two height curves
  band(z0, z1, lo, hi, col, n = 60) { const g = this.g; g.fillStyle = col; for (const s of [1, -1]) { g.beginPath(); for (let k = 0; k <= n; k++) { const z = lerp(z0, z1, k / n); g.lineTo(...this.at(z, lo(z), s)); } for (let k = n; k >= 0; k--) { const z = lerp(z0, z1, k / n); g.lineTo(...this.at(z, hi(z), s)); } g.closePath(); g.fill(); } }
  // lettering on both sides, readable from outside. h = letter height in metres
  text(str, z, y, h, col, font = '800', skew = 0) { const g = this.g, kx = R.fus[2] / (this.F.z0 - this.F.z1), ky = Math.abs(this.at(z, y + 0.02, 1)[1] - this.at(z, y - 0.02, 1)[1]) / 0.04; for (const s of [1, -1]) { const [x, yy] = this.at(z, y, s); g.save(); g.transform((s * kx * h) / 72, 0, skew * -((kx * h) / 72) * -s * 0, (-s * ky * h) / 72, x, yy); if (skew) g.transform(1, 0, -skew, 1, 0, 0); g.font = `${font} 100px Inter, Arial, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = col; g.fillText(str, 0, 4); g.restore(); } }
  // a panel joint: thin dark line with a light edge, and rivets beside it
  joint(pts, riv = 0, al = 0.55) {
    const g = this.g, dr = (o, c, w) => { g.strokeStyle = c; g.lineWidth = w; g.beginPath(); pts.forEach((p, k) => (k ? g.lineTo(p[0] + o, p[1] + o) : g.moveTo(p[0] + o, p[1] + o))); g.stroke(); }; dr(1.1, 'rgba(255,255,255,.35)', 0.9); dr(0, `rgba(18,24,30,${al})`, 1.25); if (!riv) return;
    let acc = 0; for (let k = 1; k < pts.length; k++) { const a = pts[k - 1], b = pts[k], L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (!L) continue; const nx = (-(b[1] - a[1]) / L) * 4, ny = ((b[0] - a[0]) / L) * 4; for (; acc < L; acc += riv) { const x = lerp(a[0], b[0], acc / L), y = lerp(a[1], b[1], acc / L); for (const s of [1, -1]) { g.fillStyle = 'rgba(20,26,32,.42)'; g.fillRect(x + nx * s - 0.7, y + ny * s - 0.7, 1.5, 1.5); g.fillStyle = 'rgba(255,255,255,.3)'; g.fillRect(x + nx * s + 0.4, y + ny * s + 0.4, 0.9, 0.9); } } acc -= L; }
  }
  ring(z, riv, v0 = 0, v1 = 1) { const p = []; for (let k = 0; k <= 40; k++) p.push(this.atV(z, lerp(v0, v1, k / 40))); this.joint(p, riv); }
  line(z0, z1, y, riv) { for (const s of [1, -1]) { const p = []; for (let k = 0; k <= 24; k++) { const z = lerp(z0, z1, k / 24); p.push(this.at(z, typeof y === 'function' ? y(z) : y, s)); } this.joint(p, riv); } }
  hatch(z0, z1, y0, y1, riv) { for (const s of [1, -1]) { const a = this.at(z0, y0, s), b = this.at(z1, y0, s), c = this.at(z1, y1, s), d = this.at(z0, y1, s); this.joint([a, b, c, d, a], riv); } }
  // soft dirt: strokes along the airflow
  smear(x, y, len, w, col, n = 26) { const g = this.g; for (let k = 0; k < n; k++) { const yy = y + (this.rnd() - 0.5) * w, l = len * (0.35 + this.rnd() * 0.65), q = g.createLinearGradient(x, 0, x + l, 0); q.addColorStop(0, col); q.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = q; g.fillRect(x, yy, l, 1 + this.rnd() * 3); } }
  shade(r, f) { const g = this.g, q = g.createLinearGradient(r[0], r[1], r[0], r[1] + r[3]); f(q); g.fillStyle = q; g.fillRect(...r); }
  wing(r, f) { this.clip(r, (g) => f(g, (x, c) => px(r, x, c))); }
}

// ---------------------------------------------------------------- wing-like parts
const foil = (th, m = 0, p = 0.4) => (x, top) => { x = clamp(x, 0, 1); const t = 5 * th * (0.2969 * Math.sqrt(x) - 0.126 * x - 0.3516 * x * x + 0.2843 * x ** 3 - 0.1036 * x ** 4), c = m ? (x < p ? (m / (p * p)) * (2 * p * x - x * x) : (m / (1 - p) ** 2) * (1 - 2 * p + 2 * p * x - x * x)) : 0; return c + (top ? t : -t); };
// map(t, cx, cy) places a section point; sec(t) = foil function; the skin from the nose back to c1 of the chord
function skin(G, map, sec, t0, t1, nT, c1, K, att, dark) {
  const P = (u, v) => { const t = lerp(t0, t1, u), a = v * 2 * PI, x = (c1 * (1 + Math.cos(a))) / 2; return map(t, x, sec(t)(x, a <= PI)); };
  G.surf(nT, K * 2, P, (u, v) => att(lerp(t0, t1, u), (c1 * (1 + Math.cos(v * 2 * PI))) / 2, v <= 0.5));
  if (c1 < 1) G.surf(nT, 2, (u, v) => { const t = lerp(t0, t1, u); return map(t, c1 - 0.02 * Math.sin(v * PI), lerp(sec(t)(c1, true), sec(t)(c1, false), v)); }, dark, { dir: [0, 0, -1] });
}
const endCap = (G, map, sec, t, c0, c1, dir, att, n = 5) => { const A = [], B = []; for (let k = 0; k <= n; k++) { const x = lerp(c0, c1, k / n); A.push(map(t, x, sec(t)(x, true))); B.push(map(t, x, sec(t)(x, false))); } G.strip(A, B, dir, att); };
// a moving surface from c1 to the trailing edge with a rounded nose, about its own hinge
function flapGeo(map, sec, t0, t1, nT, c1, K, att, side, dirOf) {
  const G = new Geo(), hinge = (t) => map(t, c1, (sec(t)(c1, true) + sec(t)(c1, false)) / 2), a = hinge(t0), b = hinge(t1);
  const ring = (t, v) => { const s = sec(t), top = s(c1, true), bot = s(c1, false), r = (top - bot) / 2; if (v < 0.42) { const x = lerp(1, c1, v / 0.42); return [x, s(x, true)]; } if (v > 0.58) { const x = lerp(c1, 1, (v - 0.58) / 0.42); return [x, s(x, false)]; } const q = ((v - 0.42) / 0.16) * PI; return [c1 - Math.sin(q) * r * 0.55, (top + bot) / 2 + Math.cos(q) * r]; };
  G.surf(nT, K, (u, v) => { const t = lerp(t0, t1, u), q = ring(t, v); return map(t, q[0], q[1]); }, (u, v) => { const t = lerp(t0, t1, u), q = ring(t, v); return att(t, q[0], v < 0.5); });
  for (const [t, d] of [[t0, -1], [t1, 1]]) endCap(G, map, sec, t, c1 - 0.004, 1, dirOf(d), sw('grey'), 4);
  const ax = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize(); if (side < 0) ax.negate();
  return { geo: G.build(a), at: a, axis: ax };
}

// ---------------------------------------------------------------- common pieces
function spinner(G, y, z, r, len, att, seg) { G.surf(seg > 14 ? 9 : 6, seg, (u, v) => { const rr = r * Math.sqrt(Math.max(0, 1 - u ** 2.1)) ** 0.92, a = v * 2 * PI; return [Math.cos(a) * rr, y + Math.sin(a) * rr, z + len * u]; }, att); G.surf(1, seg, (u, v) => { const a = v * 2 * PI; return [Math.cos(a) * r * u, y + Math.sin(a) * r * u, z - 0.012]; }, att, { dir: [0, 0, -1] }); }
function blades(G, n, rad, hub, chord, seg, tip) {
  const ch = spline([[0, chord * 0.5], [0.15, chord * 0.55], [0.35, chord], [0.65, chord * 0.98], [0.88, chord * 0.75], [1, chord * 0.32]]), tw = spline([[0, 1.05], [0.3, 0.78], [0.6, 0.48], [1, 0.3]]), th = spline([[0, 0.55], [0.14, 0.4], [0.3, 0.16], [1, 0.075]]);
  for (let k = 0; k < n; k++) { const a = (k / n) * 2 * PI, ca = Math.cos(a), sa = Math.sin(a); G.surf(seg, 10, (u, v) => { const r = lerp(hub, rad, u), c = ch(u), b = v * 2 * PI, x = Math.cos(b) * c * 0.5 + c * 0.06, t = Math.sin(b) * c * 0.5 * th(u), w = tw(u), y = x * Math.cos(w) - t * Math.sin(w), z = x * Math.sin(w) + t * Math.cos(w); return [r * ca - y * sa, r * sa + y * ca, z]; }, (u) => (u > tip ? sw('yellow') : sw('dark'))); }
}
// what a turning propeller looks like: a faint disc with the ghosts of the blades in it (vertex colours with alpha)
export function discGeo(rad, n, seg = 60) {
  const p = [], c = [], I = [], rs = [0.16, 0.3, 0.55, 0.8, 0.93, 0.965, 1]; for (let i = 0; i < rs.length; i++) for (let k = 0; k <= seg; k++) { const a = (k / seg) * 2 * PI, g = 0.5 + 0.5 * Math.cos(a * n), gh = g ** 5, t = i >= 4 && i < 6, al = [0.02, 0.1, 0.12, 0.15, 0.17, 0.2, 0][i]; p.push(Math.cos(a) * rs[i] * rad, Math.sin(a) * rs[i] * rad, 0); if (t) c.push(0.85, 0.72, 0.2, al * (0.7 + 0.9 * gh)); else c.push(0.16, 0.16, 0.17, al * (0.45 + 2.1 * gh)); }
  const w = seg + 1; for (let i = 0; i < rs.length - 1; i++) for (let k = 0; k < seg; k++) { const a = i * w + k; I.push(a, a + w, a + w + 1, a, a + w + 1, a + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(c, 4)); g.setIndex(I); g.computeBoundingSphere(); return g;
}
// wheel with tyre and hub, axle along x
function wheel(G, x, y, z, r, w, seg) { G.surf(seg, 10, (u, v) => { const a = u * 2 * PI, b = v * 2 * PI, k = Math.abs(Math.sin(b)) ** 0.75 * Math.sign(Math.sin(b)), q = r - w * 0.62 + Math.cos(b) * w * 0.62; return [x + k * w * 0.62, y + Math.cos(a) * q, z + Math.sin(a) * q]; }, sw('rubber')); G.pill([x, y, z], [w * 0.5, r * 0.56, r * 0.56], 0.45, sw('metal'), 12); }
// streamlined wheel cover: open below, so the tyre shows
function spat(G, x, y, z, L, W, H, cut, seg, att) { const pr = (u) => Math.sin(PI * u ** 0.62) ** 0.72; G.surf(seg, seg, (u, v) => { const r = pr(u), a = v * 2 * PI, s = Math.sin(a), c = Math.cos(a); return [x + Math.sign(c) * Math.abs(c) ** 0.8 * r * W, Math.max(y - cut, y + Math.sign(s) * Math.abs(s) ** 0.85 * r * H * (1 - 0.25 * u)), z + L * (0.42 - u)]; }, att); }

// smooth glass bubble over a cockpit opening. o: zf/zs front edge (centre/side), zr/zq rear edge, B = height over the deck along it
function bubble(F, o) {
  const g = (x) => (1 - Math.min(1, Math.abs(x)) ** 2.7) ** (1 / 2.15), sn = (a) => Math.sin(PI * a) ** 0.85;
  const zf = (a) => o.zs + (o.zf - o.zs) * sn(a), zr = (a) => o.zq + (o.zr - o.zq) * sn(a), vA = (z, a) => { const s = F.vs(z); return lerp(s, 1 - s, a); };
  // a runs 0..1 from the left sill over the top to the right sill, denser at the sides
  const A = (t) => (1 - Math.cos(PI * clamp(t, 0, 1))) / 2;
  const deck = (z, a) => F.pt(z, vA(z, a)), skinP = (tau, a, off = 0) => { const z = lerp(zf(a), zr(a), tau), d = deck(z, a), xs = Math.abs(F.pt(z, F.vs(z))[0]) || 1, h = o.B(tau) * g(d[0] / xs); return [d[0] * (1 + off * 1.2), d[1] + h + off * (h > 0.02 ? 1 : 0.4), z]; };
  return { zf, zr, A, deck, P: skinP };
}

// ================================================================ GULL 200
const PAL_GULL = { white: '#eceae2', under: '#c9cccd', a1: '#0c6673', a2: '#ee8420', a3: '#0a4854', dark: '#25282c', black: '#0c0d0f', rubber: '#1b1b1c', metal: '#9da1a5', chrome: '#d6d9db', yellow: '#f0c419', grey: '#5f666c', skin: '#eceae2', red: '#b3261e', cabin: '#8a8f94', glass: '#1a242b' };
function gullFuselage() {
  return fuselage([[3.06, 0.365, 1.12, 1.39, 0.85, 2.2, 2.2], [2.95, 0.42, 1.115, 1.44, 0.79, 2.35, 2.4], [2.7, 0.478, 1.11, 1.487, 0.72, 2.6, 2.75], [2.3, 0.522, 1.11, 1.52, 0.67, 2.75, 3.1], [1.9, 0.55, 1.12, 1.54, 0.648, 2.8, 3.4], [1.2, 0.578, 1.14, 1.515, 0.636, 2.9, 3.7], [0.4, 0.582, 1.15, 1.505, 0.636, 2.9, 3.7], [-0.4, 0.548, 1.165, 1.51, 0.665, 2.8, 3.3], [-1.1, 0.478, 1.19, 1.545, 0.74, 2.55, 2.9], [-1.9, 0.375, 1.225, 1.55, 0.862, 2.35, 2.6], [-2.8, 0.255, 1.28, 1.535, 1.01, 2.2, 2.3], [-3.7, 0.128, 1.345, 1.505, 1.18, 2, 2.1], [-4.26, 0.04, 1.385, 1.455, 1.31, 2, 2]],
    [[3.06, 1.26], [2.3, 1.36], [1.9, 1.385], [0.4, 1.395], [-1.1, 1.42], [-1.9, 1.435], [-2.8, 1.45], [-4.26, 1.42]]);
}
const GULL_WING = { root: 0.42, tip: 5.2, le: (x) => lerp(1.02, 0.84, clamp((x - 0.6) / 4.6, 0, 1)), ch: (x) => lerp(1.62, 1.08, clamp((x - 0.6) / 4.6, 0, 1)), y: (x) => 0.785 + Math.max(0, x - 0.6) * 0.0965, tw: (x) => lerp(0.04, 0.005, clamp((x - 0.6) / 4.6, 0, 1)) };
function wingMap(W, s, R0 = 0.3) {
  const T = W.tip, k = (x) => { const t = clamp((x - (T - R0)) / R0, 0, 1); return Math.sqrt(Math.max(0.0004, 1 - t * t)); };
  return (x, cx, cy) => { const q = k(x), c = W.ch(x) * (0.5 + 0.5 * q), le = W.le(x) - (W.ch(x) - c) * 0.42, a = W.tw(x), C = Math.cos(a), S = Math.sin(a), yy = cy * q; return [s * x, W.y(x) + c * (yy * C - cx * S) + (1 - q) * 0.03, le - c * (cx * C + yy * S)]; };
}

function paintGull(F, k) {
  const A = new Atlas(k, PAL_GULL, F), g = A.g, P = PAL_GULL, r = R.fus;
  A.clip(r, () => {
    const q = g.createLinearGradient(0, 0, 0, 620); for (const [t, c] of [[0, '#b9bdbe'], [0.1, '#d3d4d1'], [0.24, P.white], [0.76, P.white], [0.9, '#d3d4d1'], [1, '#b9bdbe']]) q.addColorStop(t, c); g.fillStyle = q; g.fillRect(...r);
    // livery: a teal wave that starts under the nose and climbs over the tail, with an orange line riding on it
    const hi = spline([[3.06, 1.3], [2.6, 1.23], [1.8, 1.1], [0.6, 0.985], [-0.6, 0.99], [-1.7, 1.1], [-2.7, 1.275], [-3.4, 1.42], [-4.26, 1.56]]), lo = spline([[3.06, 0.4], [1.9, 0.62], [0.9, 0.79], [-0.5, 0.84], [-1.7, 0.92], [-2.8, 1.02], [-3.8, 1.16], [-4.26, 1.2]]);
    A.band(3.06, -4.26, lo, hi, P.a1); A.band(2.2, -4.26, (z) => hi(z) + 0.022, (z) => hi(z) + 0.022 + 0.042 * sst(2.2, 1.2, z) * lerp(1, 1.5, sst(-1, -3.6, z)), P.a2); A.band(3.06, -3.9, (z) => lerp(lo(z), hi(z), 0.12), (z) => lerp(lo(z), hi(z), 0.2), P.a3);
    // black anti-glare deck in front of the windscreen
    g.fillStyle = '#24272a'; g.beginPath(); for (let i = 0; i <= 20; i++) { const z = lerp(2.95, 1.2, i / 20); g.lineTo(...A.atV(z, 0.5 - 0.075 - 0.02 * (i / 20))); } for (let i = 20; i >= 0; i--) { const z = lerp(2.95, 1.2, i / 20); g.lineTo(...A.atV(z, 0.5 + 0.075 + 0.02 * (i / 20))); } g.fill();
    // structure: cowling, doors, frames, stringers
    A.ring(1.96, 7); A.ring(2.86, 0); for (const z of [-0.98, -1.55, -2.1, -2.65, -3.2, -3.72]) A.ring(z, 7.5); A.line(2.86, 1.96, (z) => F.BE(z) + 0.02, 9); A.line(-0.98, -4.1, (z) => lerp(F.BO(z), F.TO(z), 0.72), 9); A.line(1.96, -4.1, (z) => lerp(F.BO(z), F.TO(z), 0.16), 9);
    A.hatch(2.62, 2.2, 1.26, 1.4, 6); A.hatch(1.7, 1.25, 0.86, 1.02, 7); A.hatch(-1.2, -1.5, 1.12, 1.3, 7); A.hatch(0.9, 0.55, 0.7, 0.8, 7);
    for (const s of [1, -1]) for (let i = 0; i < 5; i++) { const a = A.at(2.52 - i * 0.055, 0.92, s), b = A.at(2.47 - i * 0.055, 1.02, s); g.strokeStyle = 'rgba(8,12,14,.8)'; g.lineWidth = 3.4; g.beginPath(); g.moveTo(...a); g.lineTo(...b); g.stroke(); } // cooling louvres
    A.text('PS-7GL', -1.92, 1.335, 0.2, '#0b3a44'); A.text('GULL 200', 1.52, 0.965, 0.085, '#f3f1ea', 'italic 800'); A.text('SOLANA FLYING CLUB', -0.72, 1.24, 0.052, '#0b3a44', '700');
    // exhaust soot under the right side of the belly, oil, dust
    for (const [v, n, l] of [[0.955, 60, 520], [0.985, 40, 700], [0.02, 24, 420]]) A.smear(A.atV(2.2, 0)[0], r[1] + v * 620, l, 34, 'rgba(22,18,14,.34)', n); A.smear(A.atV(2.86, 0)[0], r[1] + 0.5 * 620, 260, 210, 'rgba(60,50,36,.08)', 40);
    for (let i = 0; i < 260; i++) { g.fillStyle = `rgba(40,34,26,${0.03 + A.rnd() * 0.05})`; const x = A.rnd() * 1480, y = (A.rnd() < 0.5 ? A.rnd() * 0.12 : 1 - A.rnd() * 0.12) * 620; g.fillRect(x, y, 2 + A.rnd() * 18, 1 + A.rnd() * 2); }
  });
  for (const [rg, top] of [[R.wt, 1], [R.wb, 0]]) A.wing(rg, (q, at) => {
    q.fillStyle = top ? P.white : '#cdd0d0'; q.fillRect(rg[0] - 3, rg[1] - 3, rg[2] + 6, rg[3] + 6); const X = (x) => x / 5.2, box = (x0, x1, c0, c1, col) => { q.fillStyle = col; const a = at(X(x0), c0), b = at(X(x1), c1); q.fillRect(a[0], a[1], b[0] - a[0] + 3, b[1] - a[1]); };
    box(4.42, 5.3, 0, 1, P.a1); box(4.3, 4.38, 0, 1, P.a2); if (top) { box(0.4, 0.98, 0.14, 0.72, '#2b2e31'); q.fillStyle = 'rgba(255,255,255,.75)'; q.font = '700 11px Inter, Arial'; q.save(); q.translate(...at(X(1.3), 0.9)); q.fillText('NO STEP', 0, 0); q.restore(); }
    const jl = (x, c0, c1, rv) => A.joint([at(X(x), c0), at(X(x), c1)], rv); for (const x of [1.0, 1.55, 2.1, 2.72, 3.3, 3.85, 4.4, 4.95]) jl(x, 0.02, 0.73, 7); A.joint([at(0, 0.27), at(1, 0.27)], 8); A.joint([at(0, 0.62), at(1, 0.62)], 9); A.joint([at(X(0.7), 0.735), at(X(4.98), 0.735)], 0, 0.8); for (const x of [0.7, 2.76, 4.98]) jl(x, 0.735, 1, 0); if (top) { q.strokeStyle = 'rgba(20,24,28,.7)'; q.lineWidth = 1.4; q.beginPath(); q.arc(...at(X(1.85), 0.33), 7, 0, 7); q.stroke(); q.fillStyle = P.red; q.font = '700 8px Inter, Arial'; q.fillText('FUEL 100LL', at(X(1.95), 0.36)[0], at(X(1.95), 0.36)[1]); } else for (const x of [1.6, 3.4]) { const a = at(X(x), 0.4), b = at(X(x + 0.26), 0.52); A.joint([a, [b[0], a[1]], b, [a[0], b[1]], a], 6); }
    for (let i = 0; i < 90; i++) { q.fillStyle = `rgba(46,38,28,${0.03 + A.rnd() * 0.05})`; q.fillRect(rg[0] + A.rnd() * 1040, rg[1] + A.rnd() * 14, 1 + A.rnd() * 3, 3 + A.rnd() * 26); }
  });
  A.clip(R.fin, (q) => { const f = (z, y) => px(R.fin, (-2.2 - z) / 2.3, (2.62 - y) / 1.36); q.fillStyle = P.a1; q.fillRect(1486, 0, 304, 314); q.fillStyle = P.a2; q.beginPath(); for (const p of [f(-2.3, 1.36), f(-4.6, 2.02), f(-4.6, 1.93), f(-2.3, 1.29)]) q.lineTo(...p); q.fill(); q.fillStyle = P.white; q.beginPath(); for (const p of [f(-2.3, 1.27), f(-4.6, 1.9), f(-4.6, 1.2), f(-2.2, 1.2)]) q.lineTo(...p); q.fill();
    q.save(); q.translate(...f(-3.86, 2.2)); q.strokeStyle = '#f4f2ea'; q.lineWidth = 6; q.lineCap = 'round'; q.beginPath(); q.moveTo(-40, 6); q.quadraticCurveTo(-22, -20, 0, 4); q.quadraticCurveTo(22, -22, 42, -8); q.stroke(); q.restore();
    A.joint([f(-3.86, 1.3), f(-4.08, 2.5)], 0, 0.85); for (const y of [1.62, 1.9, 2.18, 2.44]) A.joint([f(-2.6, y), f(-4.4, y)], 8); });
  A.clip(R.stb, (q) => { q.fillStyle = P.white; q.fillRect(1486, 314, 382, 172); const f = (x, z) => px(R.stb, x / 1.8, (-3.3 - z) / 0.9); q.fillStyle = P.a1; q.fillRect(f(1.52, 0)[0], 314, 90, 172); q.fillStyle = P.a2; q.fillRect(f(1.47, 0)[0], 314, 7, 172); A.joint([f(0, -3.87), f(1.8, -3.87)], 0, 0.85); for (const x of [0.4, 0.8, 1.2]) A.joint([f(x, -3.3), f(x, -4.2)], 7); A.joint([f(0.25, -4.03), f(1, -4.03)], 0, 0.7); });
  A.clip(R.spt, (q) => { q.fillStyle = P.white; q.fillRect(1486, 486, 252, 138); q.fillStyle = P.a1; q.fillRect(1486, 552, 252, 80); q.fillStyle = P.a2; q.fillRect(1486, 545, 252, 7); });
  for (const t of [R.t1, R.t2]) A.clip(t, (q) => { q.fillStyle = t === R.t1 ? '#cdd0d0' : P.white; q.fillRect(t[0] - 3, t[1] - 3, t[2] + 6, t[3] + 6); q.fillStyle = '#0b3a44'; q.font = '800 104px Inter, Arial'; q.textAlign = 'center'; q.textBaseline = 'middle'; q.fillText('PS-7GL', t[0] + t[2] / 2, t[1] + t[3] / 2 + 6); });
  return A.canvas;
}

function buildGull(o) {
  const q = o.lean ? 0.6 : 1, n = (x) => Math.max(3, Math.round(x * q)), F = gullFuselage(), cg = [0, 1.0, 0.55], G = new Geo(), GL = new Geo(), C = new Geo(true), ctl = [], gear = [], fv = (z) => (F.z0 - z) / (F.z0 - F.z1), att = (z, v) => uvp(px(R.fus, fv(z), v));
  const bub = bubble(F, { zf: 1.93, zs: 1.27, zr: -1.3, zq: -0.98, B: spline([[0, 0], [0.07, 0.17], [0.2, 0.44], [0.32, 0.605], [0.46, 0.68], [0.6, 0.665], [0.73, 0.57], [0.85, 0.385], [0.94, 0.17], [1, 0]]) });
  const body = (G, nz, nr, all) => {
    // belly and sides up to the window line, the cowl top and the rear deck
    G.surf(nz, nr, (u, v) => { const z = lerp(F.z0, F.z1, u), s = F.vs(z); return F.pt(z, lerp(-s, s, v)); }, (u, v) => { const z = lerp(F.z0, F.z1, u), s = F.vs(z), w = lerp(-s, s, v); return w < 0 ? att(z, w + 1) : att(z, w); }, { skip: null });
    const top = (za, zb, k) => G.surf(k, n(18), (u, t) => { const a = bub.A(t), z = lerp(za(a), zb(a), u); return bub.deck(z, a); }, (u, t) => { const a = bub.A(t), z = lerp(za(a), zb(a), u), s = F.vs(z); return att(z, lerp(s, 1 - s, a)); }); top(() => F.z0, bub.zf, n(10)); top(bub.zr, () => F.z1, n(18)); if (all) G.surf(8, 10, (u, t) => bub.P(u, bub.A(t)), sw('glass'));
    G.surf(4, nr > 14 ? 28 : 12, (u, v) => { const p = F.pt(F.z0, v), k = 1 - 0.62 * u; return [p[0] * k, 1.12 + (p[1] - 1.12) * k, F.z0 + 0.035 * Math.sin((u * PI) / 2)]; }, sw('a1'), { dir: [0, 0, 1] });
  };
  body(G, n(44), n(30));
  // air intakes: dark mouths with a lip
  for (const [x, y, w, h] of [[0.235, 1.165, 0.085, 0.058], [-0.235, 1.165, 0.085, 0.058], [0, 0.905, 0.13, 0.035]]) { const z = F.z0 + (y < 1 ? 0.012 : 0.024); G.surf(2, n(16), (u, v) => [x + Math.cos(v * 2 * PI) * w * u, y + Math.sin(v * 2 * PI) * h * u, z], sw('black'), { dir: [0, 0, 1] }); const L = []; for (let k = 0; k <= 14; k++) L.push([x + Math.cos((k / 14) * 2 * PI) * w, y + Math.sin((k / 14) * 2 * PI) * h, z - 0.004]); G.tube(L, 0.013, 5, sw('a1'), false); }
  // wing
  const W = GULL_WING, th = (x) => lerp(0.155, 0.125, clamp((x - 0.6) / 4.6, 0, 1)) * (1 + 0.3 * sst(0.95, 0.5, x)), sec = (x) => foil(th(x), 0.022, 0.4), fl = [0.72, 2.74], ai = [2.79, 4.96], cut = 0.735, wa = (x, c, top) => uvp(px(top ? R.wt : R.wb, x / 5.2, c));
  const wing = (G, K, sp, full) => { for (const s of [1, -1]) { const M = wingMap(W, s); if (full) { skin(G, M, sec, W.root, W.tip, sp, 1, K, wa); continue; } for (const [a, b, c, k] of [[W.root, fl[0], 1, 1], [fl[0], fl[1], cut, 3], [fl[1], ai[0], 1, 1], [ai[0], ai[1], cut, 3], [ai[1], 4.985, 1, 1]]) { skin(G, M, sec, a, b, n(k), c, K, wa, sw('black')); if (c < 1) for (const [t, d] of [[a, 1], [b, -1]]) endCap(G, M, sec, t, cut, 1, [d * s, 0, 0], sw('grey'), 4); } skin(G, M, sec, 4.985, W.tip, n(6), 1, K, wa); } };
  wing(G, n(12), 0, false);
  for (const s of [1, -1]) { const M = wingMap(W, s); for (const [k, r] of [['flap', fl], ['ail', ai]]) ctl.push({ kind: k, side: s, ...flapGeo(M, sec, r[0] + 0.012, r[1] - 0.012, n(4), cut + 0.008, n(20), wa, s, (d) => [d * s, 0, 0]) }); }
  // lettering on the wings: under the left one, on top of the right one
  for (const [s, top, rg, x0, x1] of [[1, false, R.t1, 2.0, 3.75], [-1, true, R.t2, 2.0, 3.75]]) { const M = wingMap(W, s); G.surf(n(6), 3, (u, v) => { const x = lerp(x0, x1, u), c = lerp(0.2, 0.62, v), p = M(x, c, sec(x)(c, top)); p[1] += top ? 0.004 : -0.004; return p; }, (u, v) => uvp(px(rg, top ? u : 1 - u, top ? v : v)), { dir: [0, top ? 1 : -1, 0] }); }
  // tail
  const fle = spline([[1.4, -2.2], [1.5, -2.52], [1.62, -2.86], [1.8, -3.06], [2.1, -3.28], [2.4, -3.52], [2.52, -3.66], [2.58, -3.84]]), fte = (y) => lerp(-4.3, -4.42, clamp((y - 1.3) / 1.28, 0, 1)), hin = (y) => lerp(-3.84, -4.08, clamp((y - 1.3) / 1.2, 0, 1)), ft = (y) => Math.sqrt(Math.max(0.01, 1 - sst(2.46, 2.58, y) ** 2 * 0.985));
  const fm = (y, cx, cy) => { const a = fle(y), c = a - fte(y); return [cy * c * ft(y), y, a - cx * c]; }, fs = (y) => foil(lerp(0.075, 0.095, sst(1.5, 1.9, y))), fa = (y, c) => uvp(px(R.fin, (-2.2 - (fle(y) - c * (fle(y) - fte(y)))) / 2.3, (2.62 - y) / 1.36)), hc = (y) => (fle(y) - hin(y)) / (fle(y) - fte(y));
  const finBox = (G, k, K, full) => G.surf(k, K, (u, v) => { const y = lerp(1.4, 2.58, u), c1 = full ? 1 : hc(y) - 0.012, a = v * 2 * PI, x = (c1 * (1 + Math.cos(a))) / 2; return fm(y, x, fs(y)(x, a <= PI)); }, (u, v) => { const y = lerp(1.4, 2.58, u), c1 = full ? 1 : hc(y) - 0.012; return fa(y, (c1 * (1 + Math.cos(v * 2 * PI))) / 2); }); finBox(G, n(12), n(20));
  { const g = new Geo(), pv = [0, 1.3, -3.84], P = (u, v) => { const y = lerp(1.3, 2.575, u), f = fs(y), c1 = hc(y), top = f(c1, true), r = top; let x, c; if (v < 0.42) { x = lerp(1, c1, v / 0.42); c = f(x, true); } else if (v > 0.58) { x = lerp(c1, 1, (v - 0.58) / 0.42); c = f(x, false); } else { const t = ((v - 0.42) / 0.16) * PI; x = c1 - Math.sin(t) * r * 0.6; c = Math.cos(t) * r; } return fm(y, x, c); }; g.surf(n(9), n(20), P, (u, v) => { const p = P(u, v); return uvp(px(R.fin, (-2.2 - p[2]) / 2.3, (2.62 - p[1]) / 1.36)); }); endCap(g, fm, fs, 1.3, hc(1.3), 1, [0, -1, 0], sw('grey'), 3); ctl.push({ kind: 'rud', side: 1, geo: g.build(pv), at: pv, axis: new THREE.Vector3(0, 1.2, -0.24).normalize() }); }
  const sle = (x) => lerp(-3.36, -3.56, clamp(x / 1.78, 0, 1)), ste = (x) => lerp(-4.16, -4.1, clamp(x / 1.78, 0, 1)), sk = (x) => Math.sqrt(Math.max(0.0006, 1 - clamp((x - 1.6) / 0.18, 0, 1) ** 2)), hz = -3.87, ss = () => foil(0.095), sm = (s) => (x, cx, cy) => { const c0 = sle(x) - ste(x), c = c0 * (0.45 + 0.55 * sk(x)), a = sle(x) - (c0 - c) * 0.45; return [s * x, 1.44 + cy * c * sk(x), a - cx * c]; }, sa = (x, c) => uvp(px(R.stb, x / 1.8, (-3.3 - (sle(x) - c * (sle(x) - ste(x)))) / 0.9)), sc = (x) => { const c0 = sle(x) - ste(x), c = c0 * (0.45 + 0.55 * sk(x)); return clamp((sle(x) - (c0 - c) * 0.45 - hz) / c, 0.2, 0.9); };
  const E = new Geo(); for (const s of [1, -1]) {
    const M = sm(s); G.surf(n(8), n(20), (u, v) => { const x = lerp(0, 1.779, u), c1 = sc(x) - 0.014, a = v * 2 * PI, k = (c1 * (1 + Math.cos(a))) / 2; return M(x, k, ss()(k, a <= PI)); }, (u, v) => { const x = lerp(0, 1.779, u); return sa(x, ((sc(x) - 0.014) * (1 + Math.cos(v * 2 * PI))) / 2); });
    const EP = (u, v) => { const x = lerp(0.055, 1.775, u), f = ss(), c1 = sc(x), r = f(c1, true); let k, c; if (v < 0.42) { k = lerp(1, c1, v / 0.42); c = f(k, true); } else if (v > 0.58) { k = lerp(c1, 1, (v - 0.58) / 0.42); c = f(k, false); } else { const t = ((v - 0.42) / 0.16) * PI; k = c1 - Math.sin(t) * r * 0.6; c = Math.cos(t) * r; } const p = M(x, k, c); if (x < 0.16) p[2] = Math.max(p[2], -3.95 - (x - 0.055) * 1.7); return p; }; E.surf(n(7), n(18), EP, (u, v) => { const p = EP(u, v); return uvp(px(R.stb, Math.abs(p[0]) / 1.8, (-3.3 - p[2]) / 0.9)); });
  }
  E.tube([[-0.07, 1.44, hz], [0.07, 1.44, hz]], 0.022, 6, sw('metal')); ctl.push({ kind: 'elev', side: 1, geo: E.build([0, 1.44, hz]), at: [0, 1.44, hz], axis: new THREE.Vector3(1, 0, 0) });
  // landing gear: each leg is its own part, so it can travel
  for (const s of [1, -1]) { const g = new Geo(), pv = [s * 0.42, 0.69, 0.1]; g.surf(n(5), 10, (u, v) => { const a = v * 2 * PI, k = u, c = lerp(0.075, 0.05, k), t = lerp(0.024, 0.017, k); return [s * lerp(0.4, 1.17, k), lerp(0.7, 0.205, k ** 1.12), lerp(0.1, 0.06, k) + Math.cos(a) * c - 0.01].map((x, i) => (i === 1 ? x + Math.sin(a) * t : x)); }, sw('white')); wheel(g, s * 1.25, 0.18, 0.06, 0.18, 0.105, n(20)); spat(g, s * 1.25, 0.235, 0.06, 1.0, 0.115, 0.205, 0.1, n(16), (u, v, p) => uvp(px(R.spt, u, clamp((0.46 - p[1]) / 0.36, 0, 1)))); gear.push({ geo: g.build(pv), at: pv, kind: 'leg', side: s, arm: 0.83 }); }
  { const g = new Geo(), pv = [0, 0.7, 2.45]; g.tube([[0, 0.72, 2.4], [0, 0.4, 2.44]], 0.036, 9, sw('white')); g.tube([[0, 0.42, 2.44], [0, 0.26, 2.45]], 0.024, 8, sw('chrome')); g.tube([[0, 0.5, 2.41], [0, 0.42, 2.33], [0, 0.31, 2.41]], 0.012, 5, sw('metal')); for (const s of [1, -1]) g.tube([[s * 0.02, 0.29, 2.45], [s * 0.075, 0.24, 2.45], [s * 0.075, 0.165, 2.45]], 0.014, 5, sw('metal')); wheel(g, 0, 0.165, 2.45, 0.165, 0.095, n(18)); spat(g, 0, 0.21, 2.45, 0.86, 0.105, 0.185, 0.09, n(16), (u, v, p) => uvp(px(R.spt, u, clamp((0.46 - p[1]) / 0.36, 0, 1)))); gear.push({ geo: g.build(pv), at: pv, kind: 'oleo', side: 0 }); }
  // small things: exhausts, aerials, pitot, step, tail ring
  for (const x of [-0.3, -0.2]) G.tube([[x, 0.7, 2.25], [x, 0.63, 2.12], [x, 0.6, 1.98]], 0.028, 7, sw('dark')); G.surf(4, 8, (u, v) => { const a = v * 2 * PI, c = lerp(0.09, 0.05, u); return [Math.cos(a + PI / 2) * 0.008, 1.55 + 0.26 * u, -1.75 - 0.12 * u + Math.sin(a + PI / 2) * c]; }, sw('white')); G.tube([[0, 1.55, -2.35], [0, 1.72, -2.42]], 0.005, 4, sw('dark')); G.tube([[3.6, 0.99, 0.72], [3.6, 0.92, 0.76], [3.6, 0.92, 1.1]], 0.011, 6, sw('metal')); G.tube([[0.62, 0.66, -0.75], [0.62, 0.55, -0.85], [0.75, 0.55, -0.85]], 0.012, 5, sw('metal'));
  // glass and its frame
  GL.surf(n(22), n(24), (u, t) => bub.P(u, bub.A(t)), () => [0, 0]); const fr = (t0, t1, off, k) => G.surf(2, n(26), (u, t) => bub.P(lerp(t0, t1, u), bub.A(t), off + 0.006 * Math.sin(u * PI)), k); fr(0.205, 0.232, 0.006, sw('white')); fr(0.795, 0.815, 0.005, sw('white')); fr(-0.004, 0.018, 0.003, sw('white')); fr(0.975, 1.004, 0.003, sw('white'));
  for (const s of [0, 1]) { const L = []; for (let k = 0; k <= 16; k++) { const p = bub.P(k / 16, s, 0); L.push([p[0] * 1.004, p[1], p[2]]); } G.tube(L, 0.017, 6, sw('white')); }
  const cab = cabinGull(C, F, n);
  const far = new Geo(); body(far, 16, 12, true); wing(far, 4, 3, true); finBox(far, 4, 8, true); for (const s of [1, -1]) { const M = sm(s); far.surf(3, 8, (u, v) => { const a = v * 2 * PI, k = (1 + Math.cos(a)) / 2; return M(u * 1.75, k, ss()(k, a <= PI)); }, (u, v) => sa(u * 1.75, (1 + Math.cos(v * 2 * PI)) / 2)); spat(far, s * 1.25, 0.2, 0.06, 1, 0.115, 0.2, 0.19, 6, sw('a1')); far.tube([[s * 0.4, 0.7, 0.1], [s * 1.17, 0.21, 0.06]], 0.03, 4, sw('white'), false); } spat(far, 0, 0.2, 2.45, 0.86, 0.1, 0.18, 0.18, 6, sw('a1')); far.tube([[0, 0.72, 2.4], [0, 0.3, 2.45]], 0.035, 4, sw('white'), false); spinner(far, 1.12, 3.095, 0.19, 0.42, sw('a1'), 8);
  const pr = new Geo(); spinner(pr, 0, 0.0, 0.188, 0.42, (u) => (u > 0.02 ? sw('a1') : sw('metal')), n(20)); blades(pr, 3, 0.93, 0.12, 0.165, n(10), 0.9);
  const b = (g) => g.build(cg), tipY = W.y(5.1) - 0.0;
  return { cg, canvas: paintGull(F, o.tex || 1), body: b(G), glass: b(GL), cabin: b(C), far: b(far), prop: pr.build([0, 0, -0.09]), hub: [0, 1.12, 3.1], disc: discGeo(0.93, 3, o.lean ? 36 : 60), ctl, gear, ...cab,
    seat: [0.31, 0.94, 0.47], floor: 0.7, eye: [0.31, 1.74, 0.36], view: { pitch: -0.12, fov: 6 }, exit: [1.45, -1.7], cols: [[0.6, 0.45, 3.6, 0, 1.1, -0.55], [5.15, 0.1, 0.8, 0, 0.95, 0.3], [1.75, 0.06, 0.4, 0, 1.44, -3.75], [0.08, 0.55, 0.6, 0, 2, -3.95]],
    lamps: [[[5.19, tipY, 0.52], [1, 0.05, 0.03]], [[-5.19, tipY, 0.52], [0.05, 1, 0.25]], [[0, 1.36, -4.33], [1, 0.95, 0.85]]], strobes: [[5.17, tipY + 0.02, 0.3], [-5.17, tipY + 0.02, 0.3], [0, 2.6, -4.05]], landing: [2.4, 0.9, 0.98], tips: [[5.16, tipY, -0.1], [-5.16, tipY, -0.1]], exhaust: [-0.25, 0.58, 1.95], smokeFrom: [0, 0.9, 2.2] };
}

// ---------------------------------------------------------------- cabins (vertex colours, matt)
const INK = lin('#17191b'), GREY = lin('#6f7579'), LGREY = lin('#a9adae'), TAN = lin('#8a5f3c'), TAN2 = lin('#6d482b'), CARP = lin('#2c3034'), RED = lin('#b11f1a'), BLUE = lin('#1d4fa0'), STEEL = lin('#8d9297'), STRAP = lin('#c7c2b2'), ORNG = lin('#d9601a');
function seat(C, x, y, z, w, n, c1, c2, strap, lean = 0.2) {
  C.pill([x, y - 0.06, z + 0.02], [w, 0.075, 0.25], 0.35, c1, n(14), 0.06); C.pill([x, y - 0.13, z], [w * 0.92, 0.05, 0.23], 0.25, c2, n(8)); C.pill([x, y + 0.27, z - 0.3], [w * 0.95, 0.33, 0.06], 0.38, c1, n(14), -lean); C.pill([x, y + 0.27, z - 0.345], [w, 0.34, 0.045], 0.3, c2, n(10), -lean); for (const s of [1, -1]) { C.pill([x + s * w * 0.86, y + 0.2, z - 0.25], [0.035, 0.24, 0.06], 0.5, c2, n(8), -lean); C.pill([x + s * w * 0.92, y - 0.03, z + 0.04], [0.035, 0.05, 0.22], 0.5, c2, n(8)); } C.pill([x, y + 0.67, z - 0.4], [0.115, 0.075, 0.04], 0.45, c1, n(10), -lean);
  for (const s of [1, -1]) { const t = [[x + s * 0.045, y + 0.58, z - 0.335], [x + s * 0.09, y + 0.3, z - 0.225], [x + s * 0.12, y + 0.04, z - 0.14], [x + s * 0.17, y + 0.01, z - 0.02]]; C.surf(3, 1, (u, v) => { const k = u * 3, i = Math.min(2, Math.floor(k)), f = k - i; return [lerp(t[i][0], t[i + 1][0], f) + (v - 0.5) * 0.045, lerp(t[i][1], t[i + 1][1], f) + 0.012, lerp(t[i][2], t[i + 1][2], f) + 0.02]; }, strap, { dir: [0, 0.4, 1] }); } C.box([x, y + 0.035, z - 0.09], [0.06, 0.012, 0.05], STEEL);
}
function tub(C, F, z0, z1, fl, n, cu, cd, shelf) { for (const s of [1, -1]) C.surf(n(12), 6, (u, v) => { const z = lerp(z0, z1, u), a = F.vs(z), b = F.vOf(z, fl), p = F.pt(z, s > 0 ? lerp(a, b, v) : 1 - lerp(a, b, v)); return [p[0] - s * 0.024, p[1], z]; }, (u, v) => (v < 0.34 ? cu : v < 0.42 ? INK : cd), { inward: true, dir: [s, 0, 0] }); const hw = (z) => Math.abs(F.pt(z, F.vOf(z, fl + 0.02))[0]); C.surf(n(6), 2, (u, v) => { const z = lerp(z0, z1, u), w = hw(z); return [lerp(w, -w, v), fl, z]; }, CARP, { dir: [0, 1, 0] }); if (shelf) shelf(); }
// the instrument board: face (own picture), hood above it, dark lower part
function board(C, x0, x1, y0, y1, z, hood, n) {
  C.box([(x0 + x1) / 2, (y0 + y1) / 2, z + 0.05], [x1 - x0, y1 - y0, 0.09], INK); C.surf(n(5), n(12), (u, v) => { const x = lerp(x1, x0, v), k = (2 * (x - (x0 + x1) / 2)) / (x1 - x0), sag = hood.sag * Math.abs(k) ** 2.6; return u < 0.12 ? [x, y1 + 0.012 - sag * 0.6 + u * 0.15, z - 0.1] : [x, y1 + 0.03 - sag + Math.sin((u - 0.12) * 1.7) * hood.rise, lerp(z - 0.1, hood.z, (u - 0.12) / 0.88)]; }, lin('#1d1f21'), { dir: [0, 1, -0.2] }); C.surf(1, n(10), (u, v) => { const x = lerp(x1, x0, v), k = (2 * (x - (x0 + x1) / 2)) / (x1 - x0); return [x, y1 + 0.012 - hood.sag * 0.6 * Math.abs(k) ** 2.6, lerp(z - 0.1, z, u)]; }, INK, { dir: [0, -1, 0] });
  const g = new Geo(); g.surf(1, 1, (u, v) => [lerp(x1, x0, u), lerp(y1, y0, v), z - 0.002], (u, v) => [u, 1 - v], { dir: [0, 0, -1] }); return g;
}
function cabinGull(C, F, n) {
  tub(C, F, -0.96, 1.42, 0.7, n, LGREY, GREY); for (const x of [0.31, -0.31]) seat(C, x, 0.93, 0.42, 0.215, n, TAN, TAN2, STRAP);
  C.surf(3, 4, (u, v) => { const z = lerp(0.02, -0.98, u); return [lerp(0.45, -0.45, v) * (1 - u * 0.12), lerp(1.12, 1.4, u), z]; }, CARP, { dir: [0, 1, 0] }); C.surf(1, 1, (u, v) => [lerp(0.46, -0.46, u), lerp(0.7, 1.12, v), 0.02], CARP, { dir: [0, 0, 1] });
  // dark foot space and pedals
  C.surf(1, 1, (u, v) => [lerp(0.5, -0.5, u), lerp(0.7, 1.12, v), 1.72], INK, { dir: [0, 0, -1] }); C.surf(1, 1, (u, v) => [lerp(0.5, -0.5, u), 0.7, lerp(1.4, 1.72, v)], INK, { dir: [0, 1, 0] }); for (const x of [0.4, 0.22, -0.22, -0.4]) { C.box([x, 0.84, 1.52], [0.085, 0.13, 0.014], STEEL, 0.35); C.tube([[x, 0.9, 1.55], [x, 1.08, 1.62]], 0.008, 4, INK, false); }
  const pg = board(C, -0.5, 0.5, 1.075, 1.455, 1.3, { sag: 0.075, rise: 0.045, z: 1.8 }, n); C.box([0, 1.06, 1.3], [0.98, 0.03, 0.05], GREY);
  // console with the three levers; a pilot's compass on the hood
  C.pill([0, 0.86, 0.92], [0.075, 0.13, 0.36], 0.22, GREY, n(8)); C.box([0, 1.0, 1.22], [0.17, 0.12, 0.13], INK, -0.4); for (const [x, c] of [[0, BLUE], [-0.045, RED]]) { C.tube([[x, 1.03, 1.2], [x, 1.105, 1.13]], 0.006, 5, STEEL); C.pill([x, 1.115, 1.12], [0.014, 0.014, 0.014], 0.8, c, 8); } C.pill([0, 1.545, 1.33], [0.035, 0.032, 0.035], 0.6, INK, 10); C.pill([0, 1.545, 1.302], [0.024, 0.016, 0.01], 0.6, lin('#3b4a44'), 8); C.tube([[0.13, 1.0, 0.3], [0.13, 1.1, 0.5]], 0.011, 5, STEEL); // hand brake
  // moving parts: a yoke (used twice) and the throttle lever
  const y = new Geo(true); y.tube([[0, 0, 0.42], [0, 0, 0.02]], 0.013, 8, STEEL); y.pill([0, 0, 0], [0.055, 0.032, 0.022], 0.4, INK, 10); for (const s of [1, -1]) { y.tube([[s * 0.04, 0, 0], [s * 0.105, 0.004, 0], [s * 0.135, 0.03, 0], [s * 0.14, 0.075, -0.004], [s * 0.128, 0.115, -0.008]], [0.013, 0.013, 0.0155, 0.016, 0.013], 8, INK); } y.pill([0.137, 0.105, -0.02], [0.008, 0.008, 0.006], 0.7, RED, 6);
  const l = new Geo(true); l.tube([[0, 0, 0], [0, 0.085, -0.07]], 0.007, 6, STEEL); l.pill([0, 0.1, -0.082], [0.017, 0.021, 0.019], 0.7, INK, 10);
  return { panel: { geo: pg.build([0, 1.0, 0.55]), w: 1.0, h: 0.38, kind: 'six' }, yoke: { geo: y.build(), at: [[0.31, 1.15, 0.9], [-0.31, 1.15, 0.9]], kind: 'yoke' }, lever: { geo: l.build(), at: [0.045, 1.03, 1.2] } };
}

// ================================================================ KESTREL S2
const PAL_KES = { white: '#f3f1ee', under: '#d5d3d8', a1: '#2b1459', a2: '#ff2e86', a3: '#ff9a1f', dark: '#17181b', black: '#0b0b0d', rubber: '#19191a', metal: '#9da1a5', chrome: '#dadcde', yellow: '#f5f4f0', grey: '#4a4552', skin: '#f3f1ee', red: '#c2201c', cabin: '#3a3d42', glass: '#14181f' };
function kestrelFuselage() {
  return fuselage([[2.28, 0.41, 1.16, 1.5, 0.81, 2.1, 2.1], [2.12, 0.478, 1.16, 1.555, 0.735, 2.2, 2.2], [1.8, 0.512, 1.15, 1.6, 0.675, 2.3, 2.3], [1.35, 0.502, 1.145, 1.62, 0.625, 2.4, 2.45], [0.8, 0.462, 1.14, 1.6, 0.588, 2.4, 2.55], [0, 0.42, 1.14, 1.565, 0.575, 2.35, 2.6], [-0.8, 0.398, 1.155, 1.55, 0.625, 2.3, 2.6], [-1.6, 0.36, 1.18, 1.555, 0.725, 2.2, 2.45], [-2.4, 0.288, 1.2, 1.53, 0.855, 2.1, 2.3], [-3.2, 0.19, 1.23, 1.465, 0.99, 2, 2.1], [-4, 0.085, 1.26, 1.39, 1.14, 2, 2], [-4.34, 0.036, 1.27, 1.34, 1.21, 2, 2]],
    [[2.28, 1.36], [1.8, 1.43], [1.35, 1.445], [0.4, 1.43], [-0.8, 1.425], [-1.8, 1.43], [-2.6, 1.44], [-3.4, 1.4], [-4.34, 1.31]]);
}
const KES_WING = { root: 0.3, tip: 4, le: (x) => lerp(0.66, 0.34, clamp((x - 0.45) / 3.55, 0, 1)), ch: (x) => lerp(1.66, 1.0, clamp((x - 0.45) / 3.55, 0, 1)), y: () => 0.93, tw: () => 0 };
function paintKestrel(F, k) {
  const P = PAL_KES, A = new Atlas(k, P, F), g = A.g, r = R.fus, sun = (q, x0, x1) => { const s = q.createLinearGradient(x0, 0, x1, 0); s.addColorStop(0, '#ff1f7d'); s.addColorStop(0.35, '#ff4d5e'); s.addColorStop(0.65, '#ff8a26'); s.addColorStop(1, '#ffc93a'); return s; };
  A.clip(r, () => {
    g.fillStyle = P.white; g.fillRect(...r); const S = sun(g, A.atV(2.28, 0)[0], A.atV(-3.9, 0)[0]);
    const h1 = spline([[2.28, 1.36], [1.4, 1.26], [0.3, 1.1], [-1, 1.12], [-2.2, 1.24], [-3.4, 1.36], [-4.34, 1.4]]); A.band(2.28, -4.34, () => 0, h1, P.a1); A.band(2.28, -4.34, (z) => h1(z) - 0.02, (z) => h1(z) + 0.1 * lerp(1.3, 0.6, sst(2, -3, z)), S); A.band(2.28, -4.34, (z) => h1(z) - 0.1, (z) => h1(z) - 0.065, S); A.band(2.28, -4.34, (z) => h1(z) - 0.17, (z) => h1(z) - 0.148, S);
    // sun rays in the violet belly
    for (const s of [1, -1]) for (let i = 0; i < 7; i++) { const z0 = 1.2 - i * 0.62, a = A.at(1.75, 0.8, s), b = A.at(z0, h1(z0) - 0.2, s), c = A.at(z0 - 0.17, h1(z0 - 0.17) - 0.2, s); g.fillStyle = S; g.globalAlpha = 0.5; g.beginPath(); g.moveTo(...a); g.lineTo(...b); g.lineTo(...c); g.fill(); g.globalAlpha = 1; }
    g.fillStyle = '#17181b'; g.beginPath(); for (let i = 0; i <= 16; i++) g.lineTo(...A.atV(lerp(2.2, 0.6, i / 16), 0.5 - 0.085)); for (let i = 16; i >= 0; i--) g.lineTo(...A.atV(lerp(2.2, 0.6, i / 16), 0.5 + 0.085)); g.fill();
    A.ring(1.36, 6); for (const z of [-2.05, -2.9, -3.6]) A.ring(z, 7); A.line(2.1, 1.36, (z) => F.BE(z), 8); A.line(-2.05, -4.1, (z) => lerp(F.BO(z), F.TO(z), 0.3), 8); A.hatch(1.95, 1.6, 1.32, 1.46, 6); A.hatch(-2.2, -2.5, 1.02, 1.2, 6);
    A.text('KESTREL', -2.62, 1.36, 0.13, '#2b1459', 'italic 800'); A.text('PS-88K', -3.3, 1.12, 0.12, '#ffffff', '800'); A.text('S2', 1.62, 1.5, 0.1, '#2b1459', 'italic 800'); A.text('SOLANA AIR SHOW TEAM', -0.55, 1.33, 0.05, '#2b1459', '700');
    for (const v of [0.02, 0.98]) A.smear(A.atV(1.3, 0)[0], r[1] + v * 620, 640, 46, 'rgba(12,9,8,.4)', 50);
  });
  for (const [rg, top] of [[R.wt, 1], [R.wb, 0]]) A.wing(rg, (q, at) => {
    const X = (x) => x / 4, S = sun(q, rg[0], rg[0] + rg[2]); q.fillStyle = top ? P.white : P.a1; q.fillRect(rg[0] - 3, rg[1] - 3, rg[2] + 6, rg[3] + 6);
    if (top) { const o = at(X(0.1), 0.35); for (let i = 0; i < 6; i++) { const a = -0.62 + i * 0.27; q.fillStyle = i % 2 ? P.a1 : S; q.beginPath(); q.moveTo(...o); q.lineTo(o[0] + Math.cos(a) * 1500, o[1] + Math.sin(a) * 420); q.lineTo(o[0] + Math.cos(a + 0.13) * 1500, o[1] + Math.sin(a + 0.13) * 420); q.fill(); } q.fillStyle = P.a1; q.fillRect(at(X(3.72), 0)[0], rg[1] - 3, 90, rg[3] + 6); q.fillStyle = P.a2; q.fillRect(at(X(3.64), 0)[0], rg[1] - 3, 14, rg[3] + 6); }
    else { for (let i = 0; i < 9; i++) for (let j = 0; j < 4; j++) if ((i + j) % 2) { const a = at(X(2.0 + i * 0.25), j * 0.25), b = at(X(2.25 + i * 0.25), (j + 1) * 0.25); q.fillStyle = P.white; q.fillRect(a[0], a[1], b[0] - a[0], b[1] - a[1]); } q.fillStyle = S; q.fillRect(at(X(1.72), 0)[0], rg[1] - 3, 40, rg[3] + 6); }
    for (const x of [0.9, 1.6, 2.3, 3.0, 3.7]) A.joint([at(X(x), 0.02), at(X(x), 0.71)], 7); A.joint([at(0, 0.28), at(1, 0.28)], 9); A.joint([at(X(0.95), 0.715), at(X(3.86), 0.715)], 0, 0.85);
  });
  A.clip(R.fin, (q) => { q.fillStyle = P.a1; q.fillRect(1486, 0, 304, 314); const S = q.createLinearGradient(0, 300, 0, 0); S.addColorStop(0, '#ffc93a'); S.addColorStop(0.45, '#ff8a26'); S.addColorStop(1, '#ff1f7d'); q.fillStyle = S; q.beginPath(); q.arc(1650, 190, 92, 0, 7); q.fill(); q.fillStyle = P.a1; for (let i = 0; i < 5; i++) q.fillRect(1486, 196 + i * 18, 304, 4 + i * 2.4); A.joint([[1700, 0], [1684, 312]], 0, 0.8); });
  A.clip(R.stb, (q) => { q.fillStyle = P.white; q.fillRect(1486, 314, 382, 172); q.fillStyle = sun(q, 1492, 1862); q.beginPath(); q.moveTo(1492, 320); q.lineTo(1870, 380); q.lineTo(1870, 486); q.lineTo(1700, 486); q.fill(); q.fillStyle = P.a1; q.fillRect(1820, 314, 60, 172); });
  A.clip(R.spt, (q) => { q.fillStyle = P.a1; q.fillRect(1486, 486, 252, 138); q.fillStyle = sun(q, 1486, 1738); q.beginPath(); q.moveTo(1486, 560); q.lineTo(1738, 530); q.lineTo(1738, 548); q.lineTo(1486, 596); q.fill(); });
  for (const t of [R.t1, R.t2]) A.clip(t, (q) => { q.fillStyle = P.white; q.fillRect(...t); });
  return A.canvas;
}
function buildKestrel(o) {
  const q = o.lean ? 0.6 : 1, n = (x) => Math.max(3, Math.round(x * q)), F = kestrelFuselage(), cg = [0, 1.12, 0], G = new Geo(), GL = new Geo(), C = new Geo(true), ctl = [], gear = [], att = (z, v) => uvp(px(R.fus, (F.z0 - z) / (F.z0 - F.z1), v));
  const bub = bubble(F, { zf: 0.98, zs: 0.6, zr: -2.12, zq: -1.86, B: spline([[0, 0], [0.05, 0.12], [0.14, 0.31], [0.26, 0.465], [0.4, 0.535], [0.55, 0.53], [0.7, 0.44], [0.84, 0.27], [0.94, 0.1], [1, 0]]) });
  const body = (G, nz, nr, all) => { G.surf(nz, nr, (u, v) => { const z = lerp(F.z0, F.z1, u), s = F.vs(z); return F.pt(z, lerp(-s, s, v)); }, (u, v) => { const z = lerp(F.z0, F.z1, u), s = F.vs(z), w = lerp(-s, s, v); return w < 0 ? att(z, w + 1) : att(z, w); }); const top = (za, zb, k) => G.surf(k, n(18), (u, t) => { const a = bub.A(t); return bub.deck(lerp(za(a), zb(a), u), a); }, (u, t) => { const a = bub.A(t), z = lerp(za(a), zb(a), u), s = F.vs(z); return att(z, lerp(s, 1 - s, a)); }); top(() => F.z0, bub.zf, n(10)); top(bub.zr, () => F.z1, n(14)); if (all) G.surf(8, 10, (u, t) => bub.P(u, bub.A(t)), sw('glass')); G.surf(5, nr > 14 ? 28 : 12, (u, v) => { const p = F.pt(F.z0, v), k = 1 - 0.6 * u; return [p[0] * k, 1.16 + (p[1] - 1.16) * k, F.z0 + 0.075 * Math.sin((u * PI) / 2)]; }, sw('a1'), { dir: [0, 0, 1] }); };
  body(G, n(42), n(30));
  for (const s of [1, -1]) { const L = [], c = [s * 0.27, 1.2]; G.surf(2, n(14), (u, v) => [c[0] + Math.cos(v * 2 * PI) * 0.095 * u, c[1] + Math.sin(v * 2 * PI) * 0.075 * u, F.z0 + 0.052], sw('black'), { dir: [0, 0, 1] }); for (let k = 0; k <= 14; k++) L.push([c[0] + Math.cos((k / 14) * 2 * PI) * 0.095, c[1] + Math.sin((k / 14) * 2 * PI) * 0.075, F.z0 + 0.046]); G.tube(L, 0.012, 5, sw('a2'), false); }
  const W = KES_WING, th = (x) => lerp(0.155, 0.12, clamp(x / 4, 0, 1)) * (1 + 0.22 * sst(0.8, 0.4, x)), sec = (x) => foil(th(x)), ai = [0.95, 3.86], cut = 0.715, wa = (x, c, top) => uvp(px(top ? R.wt : R.wb, x / 4, c));
  const wing = (G, K, full) => { for (const s of [1, -1]) { const M = wingMap(W, s, 0.1); if (full) { skin(G, M, sec, W.root, W.tip, 3, 1, K, wa); continue; } for (const [a, b, c, k] of [[W.root, ai[0], 1, 2], [ai[0], ai[1], cut, 5], [ai[1], 3.9, 1, 1]]) { skin(G, M, sec, a, b, n(k), c, K, wa, sw('black')); if (c < 1) for (const [t, d] of [[a, 1], [b, -1]]) endCap(G, M, sec, t, cut, 1, [d * s, 0, 0], sw('grey'), 4); } skin(G, M, sec, 3.9, W.tip, n(4), 1, K, wa); endCap(G, M, sec, W.tip, 0, 1, [s, 0, 0], sw('a1'), 6); } }; wing(G, n(12), false);
  for (const s of [1, -1]) { const M = wingMap(W, s, 0.1); ctl.push({ kind: 'ail', side: s, ...flapGeo(M, sec, ai[0] + 0.012, ai[1] - 0.012, n(5), cut + 0.008, n(20), wa, s, (d) => [d * s, 0, 0]) }); for (const x of [1.7, 3.0]) { const p = M(x, 0.74, sec(x)(0.74, false)); G.tube([[p[0], p[1], p[2]], [p[0], p[1] - 0.15, p[2] + 0.22]], 0.012, 5, sw('dark')); G.box([p[0], p[1] - 0.155, p[2] + 0.26], [0.24, 0.006, 0.17], sw('a2'), -0.05); } }
  // sight frame on the left wing tip, as stunt pilots use to judge their lines
  { const x = 4.02, y = 0.93, z = 0.02; for (const p of [[[x, y, z], [x + 0.02, y + 0.42, z - 0.24], [x + 0.02, y, z - 0.5]], [[x + 0.02, y + 0.42, z - 0.24], [x + 0.02, y - 0.4, z - 0.24]], [[x, y, z], [x + 0.02, y - 0.4, z - 0.24], [x + 0.02, y, z - 0.5]], [[x, y, z], [x + 0.02, y, z - 0.5]]]) G.tube(p, 0.007, 4, sw('dark'), false); }
  const fle = spline([[1.3, -2.95], [1.45, -3.14], [1.62, -3.28], [2, -3.5], [2.4, -3.72], [2.58, -3.84], [2.64, -3.98]]), fte = (y) => lerp(-4.62, -4.56, clamp((y - 0.9) / 1.7, 0, 1)) + sst(2.45, 2.64, y) * 0.06, hin = () => -4.0, ft = (y) => Math.sqrt(Math.max(0.01, 1 - sst(2.5, 2.64, y) ** 2 * 0.985)), fm = (y, cx, cy) => { const a = Math.max(fle(y), -3.99), c = a - fte(y); return [cy * c * ft(y), y, a - cx * c]; }, fs = () => foil(0.1), hc = (y) => (fle(y) + 4.0) / (fle(y) - fte(y)), fuv = (p) => uvp(px(R.fin, (-2.8 - p[2]) / 1.9, (2.7 - p[1]) / 1.85));
  const finBox = (G, k, K, full) => { const P = (u, v) => { const y = lerp(1.3, 2.64, u), c1 = full ? 1 : hc(y) - 0.012, a = v * 2 * PI, x = (Math.max(0.01, c1) * (1 + Math.cos(a))) / 2; return fm(y, x, fs()(x, a <= PI)); }; G.surf(k, K, P, (u, v) => fuv(P(u, v))); }; finBox(G, n(10), n(18));
  { const g = new Geo(), pv = [0, 0.92, -4.0], P = (u, v) => { const y = lerp(0.92, 2.635, u), f = fs(), a = Math.max(fle(y), -3.6), c = a - fte(y), c1 = (a + 4.0) / c, k = ft(y) * sst(0.86, 1.02, y) ** 0.5, r = f(c1, true); let x, t; if (v < 0.42) { x = lerp(1, c1, v / 0.42); t = f(x, true); } else if (v > 0.58) { x = lerp(c1, 1, (v - 0.58) / 0.42); t = f(x, false); } else { const w = ((v - 0.42) / 0.16) * PI; x = c1 - Math.sin(w) * r * 0.6; t = Math.cos(w) * r; } return [t * c * k, y, a - x * c]; }; g.surf(n(10), n(20), P, (u, v) => fuv(P(u, v))); ctl.push({ kind: 'rud', side: 1, geo: g.build(pv), at: pv, axis: new THREE.Vector3(0, 1, 0) }); }
  const sle = (x) => lerp(-3.34, -3.62, clamp(x / 1.62, 0, 1)), ste = (x) => lerp(-4.3, -4.22, clamp(x / 1.62, 0, 1)), sk = (x) => Math.sqrt(Math.max(0.0006, 1 - clamp((x - 1.52) / 0.1, 0, 1) ** 2)), hz = -3.84, f0 = foil(0.1), sm = (s) => (x, cx, cy) => { const c0 = sle(x) - ste(x), c = c0 * (0.6 + 0.4 * sk(x)), a = sle(x) - (c0 - c) * 0.45; return [s * x, 1.36 + cy * c * sk(x), a - cx * c]; }, sc = (x) => { const c0 = sle(x) - ste(x), c = c0 * (0.6 + 0.4 * sk(x)); return clamp((sle(x) - (c0 - c) * 0.45 - hz) / c, 0.2, 0.9); }, suv = (p) => uvp(px(R.stb, Math.abs(p[0]) / 1.64, (-3.3 - p[2]) / 1.05)), E = new Geo();
  for (const s of [1, -1]) { const M = sm(s), P = (u, v) => { const x = lerp(0, 1.619, u), c1 = sc(x) - 0.014, a = v * 2 * PI, k = (c1 * (1 + Math.cos(a))) / 2; return M(x, k, f0(k, a <= PI)); }; G.surf(n(7), n(18), P, (u, v) => suv(P(u, v))); const EP = (u, v) => { const x = lerp(0.05, 1.615, u), c1 = sc(x), r = f0(c1, true); let k, c; if (v < 0.42) { k = lerp(1, c1, v / 0.42); c = f0(k, true); } else if (v > 0.58) { k = lerp(c1, 1, (v - 0.58) / 0.42); c = f0(k, false); } else { const t = ((v - 0.42) / 0.16) * PI; k = c1 - Math.sin(t) * r * 0.6; c = Math.cos(t) * r; } const p = M(x, k, c); if (x < 0.22) p[2] = Math.max(p[2], -4.0 - (x - 0.05) * 1.6); return p; }; E.surf(n(7), n(18), EP, (u, v) => suv(EP(u, v))); }
  E.tube([[-0.06, 1.36, hz], [0.06, 1.36, hz]], 0.02, 6, sw('metal')); ctl.push({ kind: 'elev', side: 1, geo: E.build([0, 1.36, hz]), at: [0, 1.36, hz], axis: new THREE.Vector3(1, 0, 0) });
  for (const s of [1, -1]) { const g = new Geo(), pv = [s * 0.32, 0.64, 0.6]; g.surf(n(5), 10, (u, v) => { const a = v * 2 * PI, c = lerp(0.07, 0.045, u), t = lerp(0.02, 0.014, u); return [s * lerp(0.28, 0.8, u), lerp(0.65, 0.19, u ** 1.1) + Math.sin(a) * t, lerp(0.6, 0.62, u) + Math.cos(a) * c]; }, sw('a1')); wheel(g, s * 0.86, 0.17, 0.62, 0.17, 0.1, n(20)); spat(g, s * 0.86, 0.225, 0.62, 0.9, 0.105, 0.19, 0.095, n(16), (u, v, p) => uvp(px(R.spt, u, clamp((0.43 - p[1]) / 0.34, 0, 1)))); gear.push({ geo: g.build(pv), at: pv, kind: 'leg', side: s, arm: 0.54 }); }
  { const g = new Geo(), pv = [0, 1.0, -3.5]; g.tube([[0, 1.03, -3.45], [0, 0.9, -3.8], [0, 0.83, -4.03]], [0.02, 0.016, 0.014], 6, sw('dark')); g.tube([[0.03, 0.84, -4.03], [0.035, 0.75, -4.05]], 0.008, 5, sw('metal')); wheel(g, 0, 0.75, -4.05, 0.09, 0.05, n(14)); gear.push({ geo: g.build(pv), at: pv, kind: 'tail', side: 0, arm: 0.55 }); }
  for (const s of [1, -1]) G.tube([[s * 0.22, 0.68, 1.45], [s * 0.22, 0.6, 1.25], [s * 0.22, 0.575, 1.02]], 0.034, 8, sw('dark')); G.tube([[0.05, 0.6, 1.1], [0.05, 0.545, 0.95]], 0.012, 5, sw('metal')); G.tube([[-2.6, 0.93, 0.42], [-2.6, 0.93, 0.78]], 0.009, 5, sw('metal'));
  GL.surf(n(26), n(24), (u, t) => bub.P(u, bub.A(t)), () => [0, 0]); const fr = (a, b, off, k) => G.surf(2, n(26), (u, t) => bub.P(lerp(a, b, u), bub.A(t), off + 0.005 * Math.sin(u * PI)), k); fr(0.15, 0.166, 0.005, sw('dark')); fr(-0.004, 0.012, 0.003, sw('dark')); fr(0.982, 1.004, 0.003, sw('dark')); for (const s of [0, 1]) { const L = []; for (let k = 0; k <= 16; k++) { const p = bub.P(k / 16, s, 0); L.push([p[0] * 1.004, p[1], p[2]]); } G.tube(L, 0.014, 6, sw('dark')); }
  // cabin: two seats in a row, sticks, small boards
  tub(C, F, -1.95, 0.72, 0.66, n, lin('#4b4f55'), lin('#2a2d31')); for (const z of [-0.12, -1.18]) seat(C, 0, 0.8, z, 0.19, n, lin('#26292d'), INK, RED, 0.3); C.surf(1, 1, (u, v) => [lerp(0.4, -0.4, u), lerp(0.66, 1.1, v), 0.98], INK, { dir: [0, 0, -1] }); C.surf(1, 1, (u, v) => [lerp(0.36, -0.36, u), 0.66, lerp(0.7, 0.98, v)], INK, { dir: [0, 1, 0] }); for (const x of [0.17, -0.17]) C.box([x, 0.79, 0.84], [0.08, 0.12, 0.013], STEEL, 0.35);
  const pg = board(C, -0.33, 0.33, 1.13, 1.45, 0.58, { sag: 0.09, rise: 0.04, z: 0.9 }, n); C.box([0, 1.2, -0.62], [0.5, 0.2, 0.03], INK, -0.2); C.box([0, 1.32, -0.62], [0.54, 0.03, 0.08], INK, -0.2);
  const y = new Geo(true); y.tube([[0, -0.36, 0.05], [0, -0.1, 0.03], [0, 0, 0]], 0.011, 7, STEEL); y.tube([[0, -0.02, 0], [0, 0.11, -0.012]], [0.017, 0.015], 8, INK); y.pill([0, 0.12, -0.012], [0.009, 0.006, 0.009], 0.7, RED, 6); const l = new Geo(true); l.tube([[0, 0, 0], [0, 0.11, -0.02]], 0.007, 6, STEEL); l.pill([0, 0.125, -0.022], [0.016, 0.02, 0.018], 0.7, ORNG, 9);
  const far = new Geo(); body(far, 16, 12, true); wing(far, 4, true); finBox(far, 4, 8, true); for (const s of [1, -1]) { const M = sm(s); far.surf(3, 8, (u, v) => { const a = v * 2 * PI, k = (1 + Math.cos(a)) / 2; return M(u * 1.6, k, f0(k, a <= PI)); }, (u, v) => { const k = (1 + Math.cos(v * 2 * PI)) / 2; return suv(M(u * 1.6, k, 0)); }); spat(far, s * 0.86, 0.2, 0.62, 0.9, 0.105, 0.19, 0.18, 6, sw('a1')); far.tube([[s * 0.28, 0.65, 0.6], [s * 0.8, 0.2, 0.62]], 0.025, 4, sw('a1'), false); } spinner(far, 1.16, 2.36, 0.23, 0.5, sw('a2'), 8);
  const pr = new Geo(); spinner(pr, 0, 0, 0.225, 0.5, (u) => (u > 0.7 ? sw('a3') : u > 0.02 ? sw('a2') : sw('metal')), n(20)); blades(pr, 3, 0.98, 0.14, 0.21, n(10), 0.92); const b = (g) => g.build(cg);
  return { cg, canvas: paintKestrel(F, o.tex || 1), body: b(G), glass: b(GL), cabin: b(C), far: b(far), prop: pr.build([0, 0, -0.09]), hub: [0, 1.16, 2.37], disc: discGeo(0.98, 3, o.lean ? 36 : 60), ctl, gear,
    panel: { geo: pg.build(cg), w: 0.66, h: 0.32, kind: 'sport' }, yoke: { geo: y.build(), at: [[0, 1.06, 0.28], [0, 1.06, -0.78]], kind: 'stick' }, lever: { geo: l.build(), at: [0.3, 1.08, 0.2] },
    seat: [0, 0.83, -0.1], floor: 0.66, eye: [0, 1.66, -0.22], view: { pitch: -0.1, fov: 8 }, exit: [1.2, -2.2], cols: [[0.45, 0.45, 3.3, 0, 1.12, -1.0], [3.95, 0.1, 0.7, 0, 0.93, 0], [1.6, 0.06, 0.45, 0, 1.36, -3.8], [0.08, 0.7, 0.55, 0, 1.9, -4.1]],
    lamps: [[[4.02, 0.95, 0.25], [1, 0.05, 0.03]], [[-4.02, 0.95, 0.25], [0.05, 1, 0.25]], [[0, 1.0, -4.62], [1, 0.95, 0.85]]], strobes: [[4.0, 0.96, 0.05], [-4.0, 0.96, 0.05], [0, 2.67, -4.2]], landing: [0, 0.78, 2.3], tips: [[3.98, 0.93, -0.3], [-3.98, 0.93, -0.3]], exhaust: [0.22, 0.56, 0.95], smokeFrom: [0, 1.1, 1.6] };
}

// lean = fewer triangles (phones), tex = size of the painted picture (1 = 2048 x 1024)
export function buildAircraft(id, o = {}) { const big = BIG[id]; return big ? big(o) : id === 'kestrel' ? buildKestrel(o) : buildGull(o); }
export const BIG = {}; // filled by aircraft-big.js (it needs the tools of this file)
export { Geo, lin, fuselage, Atlas, R as REGION, sw, px, uvp, seat, foil, clamp, lerp, sst, skin, endCap, flapGeo, wheel, blades, spinner, board, wingMap, tub, bubble };
