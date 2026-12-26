// Works out the light of the whole town as seen from above, on the processor, in small slices (about a second of work altogether):
//   layer 0  how much sky every spot sees and from which side (street canyons, alleys, canopies, palms), and how high the skyline around it is
//   layer 1  colour and strength of all fixed lamps, shop windows, signs and neon together, and the height they hang at
//   layer 2  where that light comes from, so walls, cars and people are lit from the right side; and how high the roof above a spot is (rain)
// and, again and again while the sun moves: up to which height every spot lies in the shadow of the buildings, and how much light the
// sunlit ground and walls around it throw back. Plain arrays, no three.js: tests/citylight-node.mjs draws the maps without a browser.
import { drop } from '../core/vendor-hooks.js';
// inner loops of the sun map, kept apart so that they compile well
function first(S, C, line, o, dN, N) { for (let q = 0; q < N; q++) { const p = o + q * dN; S[p] = -2.5; line[q + 1] = C[p] > 0 ? C[p] : -2.5; } line[0] = line[N + 1] = -2.5; }
function sweep(S, C, line, o, dN, N, side, drop) {
  const f0 = Math.floor(side), t = side - f0; // `line` holds the heights that throw shadows from the line before; new values follow one step behind
  const at = (q) => (q < 0 || q >= N ? -2.5 : line[q + 1]);
  if (f0 === 0) { for (let q = 0; q < N; q++) { const v0 = line[q + 1], v1 = line[q + 2], v = v0 + (v1 - v0) * t - drop, p = o + q * dN, w = v > -2.5 ? v : -2.5; S[p] = w; const h = C[p]; line[q + 1] = h > w ? h : w; } }
  else for (let q = N - 1; q >= 0; q--) { const v0 = at(q + f0), v1 = at(q + f0 + 1), v = v0 + (v1 - v0) * t - drop, p = o + q * dN, w = v > -2.5 ? v : -2.5; S[p] = w; const h = C[p]; line[q + 1] = h > w ? h : w; }
}
function bounce(j, sw, sd, C, S, B, O, ground, ni, nj, sinE, cosE) {
  const row = j * sw, up = j + nj, ok = up >= 0 && up < sd;
  for (let i = 0; i < sw; i++) {
    const o = row + i; if (C[o] > 0) { B[o] = 0; O[o] = 0.12; continue; } let lit = (1.1 - S[o]) * 0.5; lit = lit < 0 ? 0 : lit > 1 ? 1 : lit; let b = ground[o] * sinE * lit; O[o] = 1;
    const x = i + ni; if (ok && x >= 0 && x < sw) { const h = C[up * sw + x]; if (h > 0) { let f = (h - (S[o] > 0 ? S[o] : 0)) / h; f = f < 0 ? 0 : f; b += 0.34 * cosE * f * (h < 9 ? h / 9 : 1); } } B[o] = b;
  }
}
function box(F, o, step, n, r, tmp) {
  const z = 1 / (2 * r + 1), last = o + (n - 1) * step; let s = F[o] * (r + 1); for (let i = 1; i <= r; i++) s += F[o + i * step];
  for (let i = 0; i < n; i++) { tmp[i] = s * z; const a = i + r + 1, b = i - r; s += (a < n ? F[o + a * step] : F[last]) - (b > 0 ? F[o + b * step] : F[o]); }
  for (let i = 0; i < n; i++) F[o + i * step] = tmp[i];
}
const sat = (x) => (x < 0 ? 0 : x > 1 ? 1 : x), smooth = (a, b, x) => { x = sat((x - a) / (b - a)); return x * x * (3 - 2 * x); };

export const LIGHT_MAX = 8, OFF_MAX = 32, HIGH_MAX = 16, TOP_MAX = 260; // what a full byte stands for: light, metres to the lamp, its height, height of buildings
const SOLID = 1.2; // lower things (kerbs, walls of a flower bed) do not hide the sky
const STEPS = [2, 4, 7, 11, 17, 26, 40, 62, 95], SIDES = 12; // how far and in how many directions a spot looks around for buildings
export const LAMP = 0, GLOBE = 1, WALL = 2, PANEL = 3; // kinds of light: street lamp (down only), ball, window or sign on a wall (away from it), ceiling

export class LightBake {
  constructor({ x0, x1, z0, z1, cell, sunCell }) {
    const k = (this.k = Math.round(sunCell / cell)); this.x0 = x0; this.z0 = z0; this.cell = cell;
    this.w = Math.ceil((x1 - x0) / sunCell) * k; this.d = Math.ceil((z1 - z0) / sunCell) * k; const n = (this.n = this.w * this.d);
    this.H = new Float32Array(n); this.roof = new Float32Array(n); this.veil = new Float32Array(n); // solid height; a thin roof on posts: its height, how much it covers
    this.trees = []; this.lights = []; this.data = new Uint8Array(n * 12); this.data.fill(128); for (let c = 0; c < n; c++) { this.data[c * 4] = this.data[c * 4 + 3] = 255; this.data[(n + c) * 4] = this.data[(n + c) * 4 + 1] = this.data[(n + c) * 4 + 2] = 0; this.data[(2 * n + c) * 4 + 3] = 0; }
    this.sw = this.w / k; this.sd = this.d / k; const m = (this.m = this.sw * this.sd); this.ground = new Float32Array(m).fill(0.2); this.sunData = new Uint8Array(m * 2);
  }
  each(x0, x1, z0, z1, f) {
    const c = this.cell, i0 = Math.max(0, Math.ceil((x0 - this.x0) / c - 0.5)), i1 = Math.min(this.w - 1, Math.floor((x1 - this.x0) / c - 0.5)), j0 = Math.max(0, Math.ceil((z0 - this.z0) / c - 0.5)), j1 = Math.min(this.d - 1, Math.floor((z1 - this.z0) / c - 0.5));
    for (let j = j0; j <= j1; j++) for (let i = i0, q = j * this.w + i0; i <= i1; i++, q++) f(q);
  }
  block(x0, x1, z0, z1, top) { const H = this.H; this.each(x0, x1, z0, z1, (c) => { if (H[c] < top) H[c] = top; }); }
  cover(x0, x1, z0, z1, y, share) { const R = this.roof, V = this.veil; this.each(x0, x1, z0, z1, (c) => { R[c] = y; V[c] = Math.max(V[c], share); }); }
  paint(x0, x1, z0, z1, albedo) { // how bright the ground is, in the coarse grid of the sun map
    const c = this.cell * this.k, G = this.ground, i1 = Math.min(this.sw, Math.round((x1 - this.x0) / c)), j1 = Math.min(this.sd, Math.round((z1 - this.z0) / c));
    for (let j = Math.max(0, Math.round((z0 - this.z0) / c)); j < j1; j++) for (let i = Math.max(0, Math.round((x0 - this.x0) / c)); i < i1; i++) G[j * this.sw + i] = albedo;
  }

  // everything that never changes; yields often, the caller decides how long it may go on
  *run() { yield* this.edges(); yield* this.sky(); this.ready = 1; yield 'sky'; yield* this.lamps(); this.ready = 2; yield 'lamps'; this.tidy(); }
  tidy() { if (!this.C) this.coarse(); for (const k of ['H', 'roof', 'veil', 'ring', 'queue']) { drop(this[k]); this[k] = null; } this.nLights = this.lights.length; this.lights = this.trees = []; } // only the maps are needed from now on

  // Cells under houses borrow the values of the open ground next to them, from the outside in: then a wall never picks up a wrong value.
  *edges() {
    const { w, d, n, H } = this, ring = (this.ring = new Uint8Array(n)), q = new Int32Array(n); let e = 0; const N = (this.N = [-1, 1, -w, w, -w - 1, -w + 1, w - 1, w + 1]);
    for (let c = 0; c < n; c++) if (H[c] > SOLID) ring[c] = 255;
    for (let i = 0; i < w; i++) ring[i] = ring[n - 1 - i] = 0; for (let j = 0; j < d; j++) ring[j * w] = ring[j * w + w - 1] = 0; // the rim is open sea or field
    for (let c = 0; c < n; c++) if (ring[c] === 255) for (const o of N) if (ring[c + o] === 0) { q[e++] = c; break; }
    for (let i = 0; i < e; i++) ring[q[i]] = 1; yield;
    for (let i = 0; i < e; i++) { const c = q[i], r = Math.min(254, ring[c] + 1); for (const o of N) if (ring[c + o] === 255) { ring[c + o] = r; q[e++] = c + o; } }
    this.queue = q.slice(0, e); yield;
  }
  *fill(arrays, depth) {
    const { ring, queue, N } = this; let t = 0;
    for (const c of queue) { const r = ring[c]; if (r > depth) break; for (const A of arrays) { let s = 0, k = 0; for (const o of N) if (ring[c + o] < r) { s += A[c + o]; k++; } A[c] = k ? s / k : 0; } if (++t % 4000 === 0) yield; }
  }
  *blur(A) {
    const { w, d } = this, row = new Float32Array(w * 2); let a = row.subarray(0, w), b = row.subarray(w);
    for (let j = 0; j < d; j++) { const o = j * w; let p = A[o], c = p; for (let i = 0; i < w; i++) { const f = i + 1 < w ? A[o + i + 1] : c; A[o + i] = 0.25 * p + 0.5 * c + 0.25 * f; p = c; c = f; } if (j % 32 === 0) yield; }
    a.set(A.subarray(0, w));
    for (let j = 0; j < d; j++) { const o = j * w, f = j + 1 < d ? o + w : o; for (let i = 0; i < w; i++) { const c = A[o + i]; b[i] = c; A[o + i] = 0.25 * a[i] + 0.5 * c + 0.25 * A[f + i]; } const t = a; a = b; b = t; if (j % 32 === 0) yield; }
  }

  *sky() {
    const { w, d, n, cell, H, roof, veil } = this, V = new Float32Array(n).fill(1), AX = new Float32Array(n), AZ = new Float32Array(n), HS = new Float32Array(n).fill(4), S = STEPS.length;
    const L = [H], LW = [w]; { let lw = w, ld = d; for (let l = 1; l < 5; l++) { const nw = (lw + 1) >> 1, nd = (ld + 1) >> 1, a = new Float32Array(nw * nd), b = L[l - 1]; for (let j = 0; j < ld; j++) for (let i = 0; i < lw; i++) { const h = b[j * lw + i], q = (j >> 1) * nw + (i >> 1); if (h > a[q]) a[q] = h; } L.push(a); LW.push(nw); lw = nw; ld = nd; yield; } } // coarse copies (highest point) for the far steps
    const nw = LW[4], nd = L[4].length / nw, R = Math.ceil(100 / (cell * 16)), near = new Uint8Array(L[4].length); // spots with nothing tall within 100 m see the whole sky
    for (let j = 0; j < nd; j++) for (let i = 0; i < nw; i++) if (L[4][j * nw + i] > SOLID) for (let b = Math.max(0, j - R); b <= Math.min(nd - 1, j + R); b++) for (let a = Math.max(0, i - R); a <= Math.min(nw - 1, i + R); a++) near[b * nw + a] = 1;
    const CX = [], CZ = [], OX = new Float32Array(SIDES * S), OZ = new Float32Array(SIDES * S), LV = STEPS.map((m) => Math.max(0, Math.min(4, Math.floor(Math.log2(m / cell / 2.8)))));
    for (let k = 0; k < SIDES; k++) { const a = ((k + 0.5) / SIDES) * 2 * Math.PI; CX.push(Math.cos(a)); CZ.push(Math.sin(a)); for (let s = 0; s < S; s++) { OX[k * S + s] = (Math.cos(a) * STEPS[s]) / cell; OZ[k * S + s] = (Math.sin(a) * STEPS[s]) / cell; } }
    for (let j = 0; j < d; j++) {
      if (j % 4 === 0) yield;
      for (let i = 0; i < w; i++) {
        const c = j * w + i, rf = roof[c]; if (H[c] > SOLID || (rf === 0 && near[(j >> 4) * nw + (i >> 4)] === 0)) continue;
        let v = 0, ax = 0, az = 0, hs = 0, hw = 0;
        for (let k = 0; k < SIDES; k++) {
          let t = 0, top = 0, edge = cell * 0.75, under = rf > 0;
          for (let s = 0; s < S; s++) {
            const q = k * S + s, x = i + 0.5 + OX[q], z = j + 0.5 + OZ[q]; if (x < 0 || z < 0 || x >= w || z >= d) break;
            const l = LV[s], m = STEPS[s], h = L[l][((z | 0) >> l) * LW[l] + ((x | 0) >> l)] - 0.8; if (h > t * m) { t = h / m; top = h; }
            if (under) { if (roof[(z | 0) * w + (x | 0)] > 0) edge = m; else under = false; }
          }
          let c2 = 1 / (1 + t * t);
          if (rf > 0) { const e = rf / edge; c2 += (Math.max(0, c2 - 1 / (1 + e * e)) - c2) * veil[c]; } // below a roof: only the band of sky between the houses and its edge
          v += c2; ax += c2 * CX[k]; az += c2 * CZ[k]; if (top > 0) { hs += (1 - c2) * top; hw += 1 - c2; }
        }
        V[c] = v / SIDES; AX[c] = (2 * ax) / SIDES; AZ[c] = (2 * az) / SIDES; HS[c] = rf > 0 && veil[c] > 0.5 ? rf : hw > 0.05 ? Math.max(4, hs / hw) : 4;
      }
    }
    for (const [x, z, h, r, share] of this.trees) this.each(x - r, x + r, z - r, z + r, (c) => { const dx = this.x0 + ((c % w) + 0.5) * cell - x, dz = this.z0 + (((c / w) | 0) + 0.5) * cell - z, f = share * sat(1.15 - (dx * dx + dz * dz) / (r * r)); if (f <= 0) return; V[c] *= 1 - f; AX[c] *= 1 - f; AZ[c] *= 1 - f; HS[c] = Math.max(HS[c], h); });
    yield; yield* this.fill([V, AX, AZ, HS], 254); for (const A of [V, AX, AZ, HS]) yield* this.blur(A);
    const D = this.data; for (let c = 0, q = 0; c < n; c++, q += 4) { D[q] = sat(V[c]) * 255 + 0.5; D[q + 1] = sat(AX[c] * 0.5 + 0.5) * 255 + 0.5; D[q + 2] = sat(AZ[c] * 0.5 + 0.5) * 255 + 0.5; D[q + 3] = Math.sqrt(sat(4 / HS[c])) * 255 + 0.5; if (c % 60000 === 0) yield; }
    for (const A of [V, AX, AZ, HS, ...L.slice(1)]) drop(A);
  }

  // a light: [x, y, z, r, g, b (strength), reach, kind, nx, nz]
  *lamps() {
    const { w, d, n, cell, H, roof } = this, F = [0, 1, 2, 3, 4, 5, 6, 7, 8].map(() => new Float32Array(n)), [R, G, B, WX, WZ, WH, DX, DY, DZ] = F, EYE = 1.2; let t = 0;
    for (const [lx, ly, lz, r, g, b, reach, kind, nx, nz] of this.lights) {
      if (++t % 6 === 0) yield;
      const lum = 0.3 * r + 0.6 * g + 0.1 * b, hy = ly - EYE, R2 = reach * reach, i0 = Math.max(0, Math.floor((lx - reach - this.x0) / cell)), i1 = Math.min(w - 1, Math.floor((lx + reach - this.x0) / cell)), j0 = Math.max(0, Math.floor((lz - reach - this.z0) / cell)), j1 = Math.min(d - 1, Math.floor((lz + reach - this.z0) / cell));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const c = j * w + i; if (H[c] > SOLID) continue; const x = this.x0 + (i + 0.5) * cell, z = this.z0 + (j + 0.5) * cell, dx = lx - x, dz = lz - z, h2 = dx * dx + dz * dz; if (h2 > R2) continue;
        const d2 = h2 + hy * hy, q = 1 / Math.sqrt(d2 + 0.01); let s;
        if (kind === LAMP) { const cd = hy * q; s = 0.13 * smooth(0.04, 0.3, cd) + 0.87 * smooth(0.36, 0.86, cd); } else if (kind === WALL) { const f = -(dx * nx + dz * nz); if (f <= 0) continue; s = 0.25 + 0.75 * f * q; } else s = kind === PANEL ? Math.max(0, hy * q) : 1;
        if (s <= 0) continue;
        const hd = Math.sqrt(h2), m = Math.floor(hd / (1.2 * cell)); let block = 0; // is a house in between?
        for (let a = 1; a < m && block < 1; a++) { const f = a / m, o = ((z + dz * f - this.z0) / cell | 0) * w + ((x + dx * f - this.x0) / cell | 0), over = H[o] - (EYE + hy * f); if (over > 0) block = Math.max(block, over * 0.8); }
        if (block >= 1) continue;
        const e = 1 - (h2 / R2) * (h2 / R2), f = (s * e * e * (1 - block)) / (d2 + (kind === WALL ? 3 : 0.6)), u = f * lum;
        R[c] += f * r; G[c] += f * g; B[c] += f * b; WX[c] += u * dx; WZ[c] += u * dz; WH[c] += u * ly; DX[c] += u * dx * q; DY[c] += u * hy * q; DZ[c] += u * dz * q;
      }
    }
    yield* this.fill(F, 3);
    const D = this.data, o1 = n * 4, o2 = n * 8, cube = (v, r) => Math.min(255, Math.cbrt(Math.min(1, v / LIGHT_MAX)) * 255 + r);
    let seed = 1;
    for (let c = 0; c < n; c++) {
      if (c % 40000 === 0) yield; const u = 0.3 * R[c] + 0.6 * G[c] + 0.1 * B[c], q = c * 4, top = Math.max(H[c], roof[c]); D[o2 + q + 3] = Math.sqrt(Math.min(1, top / TOP_MAX)) * 255 + 0.5;
      if (u < 1e-5) { D[o1 + q + 3] = 128; continue; } seed = (seed * 16807) % 2147483647; const r = seed / 2147483647; // a little noise instead of steps
      D[o1 + q] = cube(R[c], r); D[o1 + q + 1] = cube(G[c], r); D[o1 + q + 2] = cube(B[c], r); D[o1 + q + 3] = sat(WH[c] / u / HIGH_MAX) * 255 + 0.5;
      D[o2 + q] = sat(WX[c] / u / (2 * OFF_MAX) + 0.5) * 255 + 0.5; D[o2 + q + 1] = sat(WZ[c] / u / (2 * OFF_MAX) + 0.5) * 255 + 0.5; D[o2 + q + 2] = sat(Math.hypot(DX[c], DY[c], DZ[c]) / u) * 255 + 0.5;
    }
    for (const A of F) drop(A);
  }

  // height map in the coarse grid of the sun map, once
  coarse() {
    const { w, k, sw, sd, m, H } = this, C = new Float32Array(m), need = (k * k) / 2;
    for (let j = 0; j < sd; j++) for (let i = 0; i < sw; i++) { let h = 0, c = 0; for (let b = 0; b < k; b++) for (let a = 0; a < k; a++) { const v = H[(j * k + b) * w + i * k + a]; if (v > SOLID) { c++; if (v > h) h = v; } } C[j * sw + i] = c >= need ? h : 0; }
    this.C = C; this.S = new Float32Array(m); this.B = new Float32Array(m); this.O = new Float32Array(m); this.tmp = new Float32Array(Math.max(sw, sd) * 2);
  }
  // Shadow heights for one position of the sun (sx, sy, sz point to it). Goes over the map once, away from the sun: a spot is as deep in the
  // shadow as the one before it, minus what the light has come down on the way.
  *sun(sx, sy, sz) {
    if (!this.C) { this.coarse(); yield; }
    const { sw, sd, m, C, S, B, O, ground, tmp } = this, c = this.cell * this.k, hl = Math.hypot(sx, sz) || 1e-6, tan = Math.max(0.004, sy) / hl, ux = sx / hl, uz = sz / hl, alongX = Math.abs(ux) >= Math.abs(uz);
    const A = alongX ? sw : sd, N = alongX ? sd : sw, main = alongX ? ux : uz, side = (alongX ? uz : ux) / Math.abs(main), drop = c * Math.sqrt(1 + side * side) * tan, dA = alongX ? 1 : sw, dN = alongX ? sw : 1, dir = main > 0 ? -1 : 1, sinE = sy, cosE = hl;
    let a = main > 0 ? A - 1 : 0, line = tmp.subarray(0, N + 2); first(S, C, line, a * dA, dN, N);
    for (let s = 1; s < A; s++) { a += dir; sweep(S, C, line, a * dA, dN, N, side, drop); if (s % 40 === 0) yield; }
    // light thrown back: by the ground where the sun reaches it, and by the sunlit upper part of house fronts
    const nj = -Math.sign(Math.round(uz * 1.2)), ni = -Math.sign(Math.round(ux * 1.2));
    for (let j = 0; j < sd; j++) { bounce(j, sw, sd, C, S, B, O, ground, ni, nj, sinE, cosE); if (j % 64 === 0) yield; }
    const r = Math.max(1, Math.round(8 / c)); // spread over about 20 m
    for (const F of [B, O]) { for (let j = 0; j < sd; j++) { box(F, j * sw, 1, sw, r, tmp); if (j % 128 === 0) yield; } for (let i = 0; i < sw; i++) { box(F, i, sw, sd, r, tmp); if (i % 128 === 0) yield; } }
    for (let i = 0; i < sw; i++) S[i] = S[sw + i] = S[m - 1 - i] = S[m - 1 - sw - i] = -2.5; for (let j = 0; j < sd; j++) S[j * sw] = S[j * sw + 1] = S[j * sw + sw - 1] = S[j * sw + sw - 2] = -2.5; // the rim is repeated for ever: no shadow there
    const D = this.sunData; for (let o = 0, q = 0; o < m; o++, q += 2) { D[q] = Math.sqrt(sat((S[o] + 2.5) / TOP_MAX)) * 255 + 0.5; D[q + 1] = sat((B[o] / Math.max(O[o], 0.05)) * 1.6) * 255 + 0.5; }
  }

  // 1 where buildings keep the sun off (as of the last pass), 0 in the sun; asked at a few spots around, so it changes gently
  shadeAt(x, y, z) { if (!this.S) return 0; const c = this.cell * this.k; let s = 0, n = 0; for (const [a, b] of [[0, 0], [9, 0], [-9, 0], [0, 9], [0, -9]]) { const i = Math.floor((x + a - this.x0) / c), j = Math.floor((z + b - this.z0) / c); n++; if (i < 0 || j < 0 || i >= this.sw || j >= this.sd) continue; s += sat((this.S[j * this.sw + i] - y + 1) / 3); } return s / n; }
  // how open the sky is above a place (0..1), for the camera's exposure
  openAt(x, z) { const i = Math.floor((x - this.x0) / this.cell), j = Math.floor((z - this.z0) / this.cell); if (i < 0 || j < 0 || i >= this.w || j >= this.d) return 1; return this.data[(j * this.w + i) * 4] / 255; }
}

// ---------- all fixed lights of the town ----------
const h1 = (n) => { const v = Math.sin(n * 127.1) * 43758.5453; return v - Math.floor(v); }, h2 = (x, y) => { const v = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return v - Math.floor(v); }; // the same dice as the facade shader: a shop's light on the pavement has the colour of its window
const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
export const LAMP_COLOUR = { avenue: [1, 0.79, 0.55], deco: [1, 0.66, 0.34], collins: [1, 0.76, 0.5], downtown: [0.95, 0.9, 0.82], midtown: [1, 0.72, 0.42], residential: [1, 0.58, 0.25], park: [1, 0.68, 0.36], havana: [1, 0.56, 0.23], promenade: [1, 0.72, 0.4] };

// one wall of the facade mesh: corners in the order the builder made them; style and sizes as in facade.js
export function streetLights(out, lamps, districtOf) {
  for (const l of lamps) { const c = l.promenade ? LAMP_COLOUR.promenade : l.h > 9 ? LAMP_COLOUR.avenue : LAMP_COLOUR[districtOf(l.x, l.z)] || LAMP_COLOUR.midtown, k = l.promenade ? 84 : 3.1 * (l.h - 1) * (l.h - 1); out.push([l.lx, l.ly, l.lz, c[0] * k, c[1] * k, c[2] * k, l.promenade ? 34 : l.h * 4, l.promenade ? GLOBE : LAMP, 0, 0]); }
}
export function signLights(out, P) {
  for (const t of P.neon || []) { const L = Math.hypot(t.b[0] - t.a[0], t.b[1] - t.a[1], t.b[2] - t.a[2]), y = Math.min(t.a[1], t.b[1]); if (y > 26) continue; const n = Math.max(1, Math.round(L / 4)); for (let i = 0; i < n; i++) { const f = (i + 0.5) / n, k = (0.95 * L) / n; out.push([t.a[0] + (t.b[0] - t.a[0]) * f, t.a[1] + (t.b[1] - t.a[1]) * f, t.a[2] + (t.b[2] - t.a[2]) * f, ...mul(t.c, k), 15, GLOBE, 0, 0]); } }
  for (const s of P.signs || []) { if (s.y > 26) continue; const nx = Math.sin(s.yaw), nz = Math.cos(s.yaw), k = 2 * Math.min(8, s.w * s.h); out.push([s.x + nx * 0.6, s.y, s.z + nz * 0.6, ...mul(s.color, k), 16, WALL, nx, nz]); }
  for (const c of P.canopies || []) { if (c.unlit) continue; const n = Math.max(1, Math.round(c.w / 5)), m = Math.max(1, Math.round(c.d / 5)), k = (c.w * c.d * 2.3) / (n * m); for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) out.push([c.x + ((i + 0.5) / n - 0.5) * c.w, c.y, c.z + ((j + 0.5) / m - 0.5) * c.d, 0.96 * k, 0.98 * k, k, 24, PANEL, 0, 0]); }
}
