import * as THREE from 'three';

// Accumulates triangles into flat arrays, then emits one BufferGeometry. Extra attributes are per vertex.
export class GB {
  constructor(extra = {}) {
    this.p = []; this.n = []; this.uv = []; this.c = null; this.idx = []; this.vc = 0;
    this.ex = {}; for (const [k, size] of Object.entries(extra)) this.ex[k] = { size, a: [] };
    this.cur = {}; // current extra attribute values
  }
  set(k, v) { this.cur[k] = v; return this; }
  vert(x, y, z, nx, ny, nz, u, v, col) {
    this.p.push(x, y, z); this.n.push(nx, ny, nz); this.uv.push(u, v);
    if (col) { if (!this.c) this.c = new Array(this.vc * 3).fill(1); this.c.push(col[0], col[1], col[2]); } else if (this.c) this.c.push(1, 1, 1);
    for (const [k, e] of Object.entries(this.ex)) { const val = this.cur[k] || [0, 0, 0, 0]; for (let i = 0; i < e.size; i++) e.a.push(val[i] || 0); }
    return this.vc++;
  }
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
    if (flip) this.quad([x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1], [x0, z0, x1, z0, x1, z1, x0, z1], col);
    else this.quad([x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0], [x0, -z1, x1, -z1, x1, -z0, x0, -z0], col);
  }
  // vertical wall from (x0,z0) to (x1,z1), from y0 to y1, facing to the right of the direction of travel (outward for CCW-from-above loops)
  wall(x0, z0, x1, z1, y0, y1, u0 = 0, col) {
    const L = Math.hypot(x1 - x0, z1 - z0);
    this.quad([x0, y0, z0], [x1, y0, z1], [x1, y1, z1], [x0, y1, z0], [u0, y0, u0 + L, y0, u0 + L, y1, u0, y1], col);
    return L;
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
  // take over all triangles of another builder
  append(b) {
    const o = this.vc, add = (a, c) => { for (let i = 0; i < c.length; i++) a.push(c[i]); };
    if (b.c && !this.c) this.c = new Array(o * 3).fill(1);
    add(this.p, b.p); add(this.n, b.n); add(this.uv, b.uv); if (this.c) { if (b.c) add(this.c, b.c); else for (let i = 0; i < b.vc * 3; i++) this.c.push(1); }
    for (const k of Object.keys(b.ex)) { const e = this.ex[k] || (this.ex[k] = { size: b.ex[k].size, a: new Array(o * b.ex[k].size).fill(0) }); add(e.a, b.ex[k].a); }
    for (const e of Object.values(this.ex)) while (e.a.length < (o + b.vc) * e.size) e.a.push(0); // the other builder did not have this attribute
    for (let i = 0; i < b.idx.length; i++) this.idx.push(b.idx[i] + o); this.vc += b.vc;
  }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    if (this.c) g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    for (const [k, e] of Object.entries(this.ex)) g.setAttribute(k, new THREE.Float32BufferAttribute(e.a, e.size));
    g.setIndex(this.vc > 65535 ? new THREE.Uint32BufferAttribute(this.idx, 1) : new THREE.Uint16BufferAttribute(this.idx, 1));
    g.computeBoundingSphere(); g.computeBoundingBox();
    return g;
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
