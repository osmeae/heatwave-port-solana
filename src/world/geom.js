import * as THREE from 'three';
import { drop, hwLean } from '../core/vendor-hooks.js';

// The numbers of a mesh under construction lie in blocks of typed memory that go round: a finished mesh hands its blocks to the next one. (Ordinary
// lists took eight bytes per number, all of the city at once, and left half a gigabyte of rubbish behind. That is what a phone dies of.)
const PER = 256, spare = new Map(); // corners per block; free blocks by length
const block = (n) => { const p = spare.get(n); return p && p.length ? p.pop() : new Float32Array(n); };
const giveBack = (b) => { const p = spare.get(b.length); if (p) p.push(b); else spare.set(b.length, [b]); };
export const dropBlocks = () => { for (const p of spare.values()) p.forEach(drop); spare.clear(); }; // loading is over

// the corners of the triangles: a list that knows only `push` (three or six at a time) and `length`
class Corners {
  constructor() { this.a = new Uint32Array(48); this.length = 0; }
  push(a, b, c, d, e, f) {
    const n = this.length, k = arguments.length, m = n + k; if (m > this.a.length) { const q = new Uint32Array(Math.max(m, this.a.length * 2)); q.set(this.a); this.a = q; } const A = this.a;
    if (k === 3 || k === 6) { A[n] = a; A[n + 1] = b; A[n + 2] = c; if (k === 6) { A[n + 3] = d; A[n + 4] = e; A[n + 5] = f; } } else for (let i = 0; i < k; i++) A[n + i] = arguments[i];
    this.length = m;
  }
}

// Vertex colours in three bytes and one spare. (three.js takes four values per colour for "with transparency", see the patch in vite.config.js)
export class Tint extends THREE.BufferAttribute { constructor(a, size, norm) { super(a, size, norm); this.isTint = true; } }
// Phones: what lies on the graphics card is not needed here any more. Only for meshes nobody reads or changes afterwards.
const gone = function () { const a = this.array; this.array = new a.constructor(0); drop(a); };
export function letGo(g) { if (hwLean()) { for (const k in g.attributes) g.attributes[k].onUpload(gone); if (g.index) g.index.onUpload(gone); } return g; }

// Accumulates triangles, then emits one BufferGeometry. Extra attributes are per vertex.
export class GB {
  constructor(extra = {}) {
    this.vc = 0; this.idx = new Corners(); this.tinted = false; this.more = null; this.list = []; let s = 11; for (const [k, size] of Object.entries(extra)) { this.list.push({ k, size, at: s }); s += size; }
    this.stride = s; this.blocks = []; this.B = null; this.o = this.end = PER * s; // of every corner: place 3, normal 3, uv 2, colour 3, the extras
    this.cur = {}; // current extra attribute values
  }
  set(k, v) { this.cur[k] = v; return this; }
  vert(x, y, z, nx, ny, nz, u, v, col) {
    let o = this.o; if (o === this.end) { this.blocks.push((this.B = block(this.end))); o = 0; } const B = this.B;
    B[o] = x; B[o + 1] = y; B[o + 2] = z; B[o + 3] = nx; B[o + 4] = ny; B[o + 5] = nz; B[o + 6] = u; B[o + 7] = v; if (col) { this.tinted = true; B[o + 8] = col[0]; B[o + 9] = col[1]; B[o + 10] = col[2]; } else B[o + 8] = B[o + 9] = B[o + 10] = 1;
    for (let i = 0; i < this.list.length; i++) { const e = this.list[i], val = this.cur[e.k], a = o + e.at; for (let j = 0; j < e.size; j++) B[a + j] = (val && val[j]) || 0; }
    this.o = o + this.stride; return this.vc++;
  }
  // where the numbers of corner i lie: use as `const B = b.at(i), o = b.off(i)`
  at(i) { return this.blocks[(i / PER) | 0]; } off(i) { return (i % PER) * this.stride; }
  tri(a, b, c) { this.idx.push(a, b, c); }
  // quad from 4 corners (counter-clockwise seen from the front), flat normal, explicit uvs
  quad(a, b, c, d, uvs, col) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz); if (l > 0) { nx /= l; ny /= l; nz /= l; } else ny = 1; // (a zero normal would turn the picture black)
    const i0 = this.vert(a[0], a[1], a[2], nx, ny, nz, uvs[0], uvs[1], col), i1 = this.vert(b[0], b[1], b[2], nx, ny, nz, uvs[2], uvs[3], col);
    const i2 = this.vert(c[0], c[1], c[2], nx, ny, nz, uvs[4], uvs[5], col), i3 = this.vert(d[0], d[1], d[2], nx, ny, nz, uvs[6], uvs[7], col);
    this.idx.push(i0, i1, i2, i0, i2, i3);
  }
  // horizontal rectangle at height y, world xz uvs (u = x, v = -z so textures read naturally from above)
  hrect(x0, z0, x1, z1, y, col, flip = false) {
    const s = (x1 - x0) * (z1 - z0), n = s > 0 ? (flip ? -1 : 1) : s < 0 ? (flip ? 1 : -1) : 1, i = this.vc; // (no little lists here: hundreds of thousands of these are laid while loading)
    if (flip) { this.vert(x0, y, z0, 0, n, 0, x0, z0, col); this.vert(x1, y, z0, 0, n, 0, x1, z0, col); this.vert(x1, y, z1, 0, n, 0, x1, z1, col); this.vert(x0, y, z1, 0, n, 0, x0, z1, col); }
    else { this.vert(x0, y, z1, 0, n, 0, x0, -z1, col); this.vert(x1, y, z1, 0, n, 0, x1, -z1, col); this.vert(x1, y, z0, 0, n, 0, x1, -z0, col); this.vert(x0, y, z0, 0, n, 0, x0, -z0, col); }
    this.idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
  }
  // vertical wall from (x0,z0) to (x1,z1), from y0 to y1, facing to the right of the direction of travel (outward for CCW-from-above loops)
  wall(x0, z0, x1, z1, y0, y1, u0 = 0, col) {
    const ux = x1 - x0, uz = z1 - z0, h = y1 - y0, L = Math.hypot(ux, uz), l = L * Math.abs(h), s = h < 0 ? -1 : 1, nx = l > 0 ? (-uz * s) / L : 0, ny = l > 0 ? 0 : 1, nz = l > 0 ? (ux * s) / L : 0, i = this.vc;
    this.vert(x0, y0, z0, nx, ny, nz, u0, y0, col); this.vert(x1, y0, z1, nx, ny, nz, u0 + L, y0, col); this.vert(x1, y1, z1, nx, ny, nz, u0 + L, y1, col); this.vert(x0, y1, z0, nx, ny, nz, u0, y1, col);
    this.idx.push(i, i + 1, i + 2, i, i + 2, i + 3); return L;
  }
  // axis-aligned box (all 6 faces unless skipped), uvs in metres
  box(cx, cy, cz, sx, sy, sz, col, skipBottom = true) {
    const x0 = cx - sx / 2, x1 = cx + sx / 2, y0 = cy - sy / 2, y1 = cy + sy / 2, z0 = cz - sz / 2, z1 = cz + sz / 2;
    this.wall(x0, z1, x1, z1, y0, y1, 0, col); this.wall(x1, z1, x1, z0, y0, y1, 0, col);
    this.wall(x1, z0, x0, z0, y0, y1, 0, col); this.wall(x0, z0, x0, z1, y0, y1, 0, col);
    this.hrect(x0, z0, x1, z1, y1, col);
    if (!skipBottom) this.hrect(x0, z0, x1, z1, y0, col, true);
  }
  // oriented box: centre, half sizes, yaw
  obox(cx, cy, cz, hx, hy, hz, yaw, col) {
    const c = Math.cos(yaw), s = Math.sin(yaw);
    const P = (x, z) => [cx + x * c + z * s, cz - x * s + z * c];
    const a = P(-hx, hz), b = P(hx, hz), d = P(hx, -hz), e = P(-hx, -hz);
    this.wall(a[0], a[1], b[0], b[1], cy - hy, cy + hy, 0, col); this.wall(b[0], b[1], d[0], d[1], cy - hy, cy + hy, 0, col);
    this.wall(d[0], d[1], e[0], e[1], cy - hy, cy + hy, 0, col); this.wall(e[0], e[1], a[0], a[1], cy - hy, cy + hy, 0, col);
    const y = cy + hy;
    this.quad([a[0], y, a[1]], [b[0], y, b[1]], [d[0], y, d[1]], [e[0], y, e[1]], [0, 0, 1, 0, 1, 1, 0, 1], col);
  }
  get empty() { return this.vc === 0; }
  // take over all triangles of another builder (it must not be used any more)
  append(b) { (this.more ||= []).push(b, ...(b.more || [])); b.more = null; }
  // The finished mesh; the builder is empty afterwards. Phones get normals and colours in bytes and uvs of pictures in shorts: half the memory, nobody can see it.
  build() {
    const all = this.more ? [this, ...this.more] : [this], small = hwLean(), ex = new Map(); let n = 0, ni = 0, tinted = false, top = 0, u0 = 0, u1 = 0;
    for (const b of all) { n += b.vc; ni += b.idx.length; tinted ||= b.tinted; for (const e of b.list) if (!ex.has(e.k)) ex.set(e.k, e.size); }
    if (small) for (const b of all) for (let i = 0; i < b.vc; i++) { const B = b.at(i), o = b.off(i); if (B[o + 6] < u0) u0 = B[o + 6]; if (B[o + 7] < u0) u0 = B[o + 7]; if (B[o + 6] > u1) u1 = B[o + 6]; if (B[o + 7] > u1) u1 = B[o + 7]; top = Math.max(top, B[o + 8], B[o + 9], B[o + 10]); }
    const bytes = small && tinted && top <= 1, shorts = small && u0 >= 0 && u1 <= 1, P = new Float32Array(n * 3), N = small ? new Int8Array(n * 4) : new Float32Array(n * 3), U = shorts ? new Uint16Array(n * 2) : new Float32Array(n * 2), C = !tinted ? null : bytes ? new Uint8Array(n * 4).fill(255) : new Float32Array(n * 3), I = n > 65535 ? new Uint32Array(ni) : new Uint16Array(ni), E = [...ex].map(([k, size]) => ({ k, size, a: new Float32Array(n * size) })); let v0 = 0, i0 = 0;
    for (const b of all) {
      const has = E.map((e) => b.list.find((x) => x.k === e.k));
      for (let i = 0; i < b.vc; i++) {
        const B = b.at(i), o = b.off(i), v = v0 + i, p = v * 3, q = v * 4, t = v * 2; P[p] = B[o]; P[p + 1] = B[o + 1]; P[p + 2] = B[o + 2];
        if (small) { N[q] = Math.round(B[o + 3] * 127); N[q + 1] = Math.round(B[o + 4] * 127); N[q + 2] = Math.round(B[o + 5] * 127); } else { N[p] = B[o + 3]; N[p + 1] = B[o + 4]; N[p + 2] = B[o + 5]; }
        if (shorts) { U[t] = Math.round(B[o + 6] * 65535); U[t + 1] = Math.round(B[o + 7] * 65535); } else { U[t] = B[o + 6]; U[t + 1] = B[o + 7]; }
        if (bytes) { C[q] = Math.round(B[o + 8] * 255); C[q + 1] = Math.round(B[o + 9] * 255); C[q + 2] = Math.round(B[o + 10] * 255); } else if (C) { C[p] = B[o + 8]; C[p + 1] = B[o + 9]; C[p + 2] = B[o + 10]; }
        for (let k = 0; k < E.length; k++) { const h = has[k]; if (h) for (let j = 0, m = h.size, a = E[k].a, w = v * m, r = o + h.at; j < m; j++) a[w + j] = B[r + j]; }
      }
      const A = b.idx.a; for (let i = 0; i < b.idx.length; i++) I[i0 + i] = A[i] + v0; v0 += b.vc; i0 += b.idx.length; for (const B of b.blocks) giveBack(B); b.blocks = []; b.B = b.idx.a = null; b.o = b.end;
    }
    this.more = null; const g = new THREE.BufferGeometry(), put = (k, a, size, norm) => g.setAttribute(k, new THREE.BufferAttribute(a, size, norm));
    put('position', P, 3); put('normal', N, small ? 4 : 3, small); put('uv', U, 2, shorts); if (C) { if (bytes) g.setAttribute('color', new Tint(C, 4, true)); else put('color', C, 3); } for (const e of E) put(e.k, e.a, e.size);
    g.setIndex(new THREE.BufferAttribute(I, 1)); g.computeBoundingSphere(); g.computeBoundingBox();
    return letGo(g);
  }
}

// Buckets geometry builders by chunk (spatial cell) and material key.
export class ChunkedBuilder {
  constructor(cell = 160) { this.cell = cell; this.map = new Map(); }
  get(x, z, key, extra) {
    const cx = Math.floor(x / this.cell), cz = Math.floor(z / this.cell), ck = cx + ',' + cz + '|' + key;
    let b = this.map.get(ck);
    if (!b) { b = new GB(extra); b.key = key; b.cx = cx; b.cz = cz; this.map.set(ck, b); }
    return b;
  }
  emit(group, materials, { cast = true, receive = true, onMesh, join = 9000 } = {}) {
    const meshes = [];
    // a material with few triangles in the whole city is one draw call instead of one per chunk (a call costs far more than its triangles)
    const total = {}, one = new Map(); for (const b of this.map.values()) total[b.key] = (total[b.key] || 0) + b.idx.length / 3;
    for (const [k, b] of this.map) if (!b.empty && total[b.key] < join) { const f = one.get(b.key); if (f) { f.append(b); this.map.delete(k); } else one.set(b.key, b); }
    for (const b of this.map.values()) {
      if (b.empty) continue;
      const mat = materials[b.key]; if (!mat) { console.warn('no material', b.key); continue; }
      const m = new THREE.Mesh(b.build(), mat);
      m.castShadow = cast && !/paint|water|ground|road|walk|sand|grass|pavers|neon/.test(b.key); m.receiveShadow = receive;
      m.matrixAutoUpdate = false; m.updateMatrix();
      m.userData.key = b.key;
      group.add(m); meshes.push(m);
      if (onMesh) onMesh(m, b);
    }
    this.map.clear();
    return meshes;
  }
}
