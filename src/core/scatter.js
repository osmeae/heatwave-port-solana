// Everything that stands around in large numbers (palms, lamps, signals, bins, air conditioners, café tables…).
// The world modules build ordinary InstancedMeshes, one per 320 m chunk. This field takes them over: the instances of all chunks
// that share a mesh and a material are sorted into 48 m cells, and every frame only the cells the camera can really see are
// drawn, near ones with the full mesh and far ones with simplified ones (core/simplify.js). Each shadow cascade gets its own list.
// The original meshes stay in the scene as the data source: whoever moves an instance with setMatrixAt() + needsUpdate (a bin that
// is knocked over, a traffic light that changes colour) sees it on screen as before.
import * as THREE from 'three';
import { lodChain } from './simplify.js';

const CELL = 48, ERR = [0.018, 0.05, 0.13, 0.34, 0.9];
const _m = new THREE.Matrix4(), _w = new THREE.Matrix4(), _s = new THREE.Vector3();

export class ScatterField {
  constructor(scene) { this.root = new THREE.Group(); this.root.name = 'hwScatter'; this.root.matrixAutoUpdate = false; scene.add(this.root); this.sets = []; this.sized = []; this.byKey = new Map(); this.queue = []; this.lists = [0, 1, 2, 3, 4].map(() => ({ n: 0, c: new Int32Array(4096), near: new Float32Array(4096), far: new Float32Array(4096) })); }

  // may this mesh be taken over?
  static fits(o) { return o.isInstancedMesh && o.count > 0 && !o.morphTexture && !Array.isArray(o.material) && !o.material.isShaderMaterial && o.instanceMatrix.usage !== THREE.DynamicDrawUsage && !o.isSkinnedMesh; }

  adopt(meshes, order = 1) {
    for (const o of meshes) {
      if (!ScatterField.fits(o) || o.hwSrc) continue;
      const key = [o.geometry.uuid, o.material.uuid, +o.castShadow, +o.receiveShadow, o.layers.mask, o.renderOrder, +!!o.instanceColor].join('|');
      let s = this.byKey.get(key); if (!s) { this.byKey.set(key, (s = { geo: o.geometry, mat: o.material, cast: o.castShadow, recv: o.receiveShadow, mask: o.layers.mask, ro: o.renderOrder, col: !!o.instanceColor, src: [], n: 0, far0: 0, order })); this.sets.push(s); }
      o.updateWorldMatrix(true, false); s.src.push({ o, off: s.n, ver: o.instanceMatrix.version, cv: o.instanceColor ? o.instanceColor.version : 0 }); s.n += o.count; s.far0 = Math.max(s.far0, o.userData.far || 400); o.hwSrc = s; o.hwSkip = true; // never drawn itself any more
    }
  }

  // sort everything into the grid; call once after the last adopt()
  build() {
    let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9;
    for (const s of this.sets) {
      s.raw = new Float32Array(s.n * 16); if (s.col) s.rawC = new Float32Array(s.n * 3);
      for (const q of s.src) {
        const A = q.o.instanceMatrix.array, W = q.o.matrixWorld, still = W.equals(_m.identity());
        if (still) s.raw.set(A.subarray(0, q.o.count * 16), q.off * 16); else for (let i = 0; i < q.o.count; i++) _w.fromArray(A, i * 16).premultiply(W).toArray(s.raw, (q.off + i) * 16);
        if (s.col) s.rawC.set(q.o.instanceColor.array.subarray(0, q.o.count * 3), q.off * 3);
      }
      for (let i = 0; i < s.n; i++) { const x = s.raw[i * 16 + 12], z = s.raw[i * 16 + 14]; if (x < x0) x0 = x; if (x > x1) x1 = x; if (z < z0) z0 = z; if (z > z1) z1 = z; }
    }
    this.x0 = Math.floor(x0 / CELL) * CELL; this.z0 = Math.floor(z0 / CELL) * CELL; this.nx = Math.max(1, Math.floor((x1 - this.x0) / CELL) + 1); this.nz = Math.max(1, Math.floor((z1 - this.z0) / CELL) + 1);
    const nc = this.nx * this.nz; this.nc = nc; this.top = new Float32Array(nc); this.low = new Float32Array(nc).fill(1e9); this.used = new Uint8Array(nc); this.pad = new Float32Array(nc);
    for (const s of this.sets) {
      if (!s.geo.boundingBox) s.geo.computeBoundingBox(); const b = s.geo.boundingBox; b.getSize(_s);
      const reach = Math.max(Math.hypot(b.min.x, b.min.z), Math.hypot(b.max.x, b.max.z), Math.hypot(b.min.x, b.max.z), Math.hypot(b.max.x, b.min.z));
      const cnt = new Int32Array(nc + 1), at = new Int32Array(s.n); s.scale = 0; let big = 0;
      for (let i = 0; i < s.n; i++) {
        const j = i * 16, R = s.raw, c = Math.floor((R[j + 12] - this.x0) / CELL) + Math.floor((R[j + 14] - this.z0) / CELL) * this.nx; at[i] = c; cnt[c + 1]++;
        const sx = Math.hypot(R[j], R[j + 1], R[j + 2]), sy = Math.hypot(R[j + 4], R[j + 5], R[j + 6]), sz = Math.hypot(R[j + 8], R[j + 9], R[j + 10]), k = Math.max(sx, sy, sz);
        s.scale = Math.max(s.scale, k); big = Math.max(big, _s.x * sx, _s.y * sy, _s.z * sz);
        this.top[c] = Math.max(this.top[c], R[j + 13] + Math.max(b.max.y * sy, reach * 0.3 * k)); this.low[c] = Math.min(this.low[c], R[j + 13] + Math.min(0, b.min.y * sy)); this.pad[c] = Math.max(this.pad[c], reach * Math.max(sx, sz)); this.used[c] = 1;
      }
      for (let c = 0; c < nc; c++) cnt[c + 1] += cnt[c];
      s.start = cnt; s.big = big; const fill = cnt.slice(0, nc); s.slot = new Int32Array(s.n); s.M = new Float32Array(s.n * 16); if (s.col) s.C = new Float32Array(s.n * 3);
      for (let i = 0; i < s.n; i++) { const k = fill[at[i]]++; s.slot[i] = k; s.M.set(s.raw.subarray(i * 16, i * 16 + 16), k * 16); if (s.col) s.C.set(s.rawC.subarray(i * 3, i * 3 + 3), k * 3); }
      s.raw = s.rawC = null; s.loose = []; s.sig = -1; s.ver = 0; s.mv = -1; s.shape = s.scale > 1.9 ? 1 : s.scale; // geometry stored at unit size (palms) is scaled up by the instance
      s.lods = [{ geo: s.geo, error: 0, tris: 0 }]; s.main = [this.mesh(s, s.geo, 0)]; s.sh = []; this.queue.push(s);
    }
    // cells in rings around the camera, nearest first: front to back without sorting
    const R = Math.ceil(1300 / CELL), ring = []; for (let i = -R; i <= R; i++) for (let j = -R; j <= R; j++) if (i * i + j * j <= R * R) ring.push([i, j]);
    ring.sort((a, b) => a[0] * a[0] + a[1] * a[1] - b[0] * b[0] - b[1] * b[1]); this.ring = new Int16Array(ring.flat());
  }

  mesh(s, geo, bit) {
    const im = new THREE.InstancedMesh(geo, s.mat, s.n); im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); if (s.col) { im.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(s.n * 3).fill(1), 3); im.instanceColor.setUsage(THREE.DynamicDrawUsage); }
    im.count = 0; im.visible = false; im.frustumCulled = false; im.matrixAutoUpdate = false; im.receiveShadow = s.recv; im.castShadow = !!bit; im.layers.mask = bit || (s.mask & 13 ? s.mask & 13 : 1); im.renderOrder = s.ro; im.hwOrd = s.order; im.userData = { kind: s.src[0].o.userData.kind || 'scatter', of: s.src[0].o };
    this.root.add(im); return im;
  }

  // LOD meshes are made a few per frame after the start (no new shaders: same material, same kind of mesh); true when all are done
  work(ms) {
    const t = performance.now();
    while (this.queue.length && performance.now() - t < ms) {
      const s = this.queue.shift(); if (s.geo.userData.oneLod || s.geo.index === null && s.geo.attributes.position.count < 60) continue;
      try { s.lods = lodChain(s.geo, ERR, { scale: s.scale, soft: s.mat.alphaTest > 0 }); } catch (e) { console.warn('[game] no LOD for', s.mat.name, e); }
      if (s.geo.userData.lodK) for (const l of s.lods) l.error *= s.geo.userData.lodK; // crowds: coarser versions from nearer on
      for (let i = s.main.length; i < s.lods.length; i++) s.main.push(this.mesh(s, s.lods[i].geo, 0)); s.sig = -1;
    }
    return !this.queue.length;
  }

  // one instance or colour was changed by another module
  sync() {
    for (const s of this.sets) for (const q of s.src) {
      const a = q.o.instanceMatrix, c = q.o.instanceColor;
      if (a.version !== q.ver) {
        q.ver = a.version; const A = a.array; s.ver++;
        for (let i = 0; i < q.o.count; i++) {
          const k = s.slot[q.off + i], j = k * 16, M = s.M; let same = true; for (let e = 0; e < 16; e++) if (M[j + e] !== A[i * 16 + e]) { same = false; break; }
          if (same) continue; for (let e = 0; e < 16; e++) M[j + e] = A[i * 16 + e]; if (!s.loose.includes(k)) s.loose.push(k); // moved: it may have left its cell
        }
      }
      if (c && c.version !== q.cv) { q.cv = c.version; const A = c.array; for (let i = 0; i < q.o.count; i++) { const k = s.slot[q.off + i] * 3; s.C[k] = A[i * 3]; s.C[k + 1] = A[i * 3 + 1]; s.C[k + 2] = A[i * 3 + 2]; } s.ver++; }
    }
  }

  // which cells can the camera see? list[4] = main view
  look(v) {
    const L = this.lists[4], { ring, nx, nz, x0, z0 } = this, cx = Math.floor((v.x - x0) / CELL), cz = Math.floor((v.z - z0) / CELL); let n = 0;
    for (let k = 0; k < ring.length; k += 2) {
      const i = cx + ring[k], j = cz + ring[k + 1]; if (i < 0 || j < 0 || i >= nx || j >= nz) continue; const c = i + j * nx; if (!this.used[c]) continue;
      const p = this.pad[c], ax = x0 + i * CELL, az = z0 + j * CELL, bx = ax + CELL, bz = az + CELL, lo = this.low[c], hi = this.top[c];
      const dx = Math.max(ax - v.x, 0, v.x - bx), dz = Math.max(az - v.z, 0, v.z - bz), dy = Math.max(lo - v.y, 0, v.y - hi), near = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (!v.seesBox(ax - p, lo, az - p, bx + p, hi, bz + p) || v.horizon.box(ax - p, az - p, bx + p, bz + p, hi)) continue;
      const ex = Math.max(v.x - ax, bx - v.x), ez = Math.max(v.z - az, bz - v.z), ey = Math.max(Math.abs(v.y - lo), Math.abs(v.y - hi));
      L.c[n] = c; L.near[n] = near; L.far[n] = Math.sqrt(ex * ex + ey * ey + ez * ez); if (++n >= 4096) break;
    }
    L.n = n; return L;
  }

  // fill the draw lists of the main view
  main(v) {
    const L = this.look(v), px = v.pixel * v.lodBias; let tris = 0;
    for (const s of this.sets) {
      const st = s.start, nl = s.lods.length, far = Math.min(1250, Math.max(s.far0 * v.drawDist, s.big / (px * 4))), D = s.D || (s.D = new Float64Array(8)); for (let l = 0; l < 8; l++) D[l] = l + 1 < nl && !v.ref ? s.lods[l + 1].error / px : 1e9;
      let sig = nl + (v.ref ? 99 : 0), mixed = false;
      for (let k = 0; k < L.n; k++) { const c = L.c[k]; if (st[c] === st[c + 1] || L.near[k] > far) continue; let a = 0, b = 0; while (D[a] <= L.near[k]) a++; while (D[b] <= L.far[k]) b++; if (a !== b || L.far[k] > far) mixed = true; sig = (Math.imul(sig ^ c, 16777619) + a * 7 + b) | 0; }
      if (mixed) sig = Math.imul(sig ^ (Math.round(v.x) * 73856093) ^ (Math.round(v.y) * 83492791), 16777619) ^ (Math.round(v.z) * 19349663);
      if (sig === s.sig && s.mv === s.ver) continue; s.sig = sig; s.mv = s.ver;
      const cnt = s.cnt || (s.cnt = new Int32Array(8)); cnt.fill(0); const M = s.M, A = s.main;
      for (let k = 0; k < L.n; k++) {
        const c = L.c[k], a = st[c], b = st[c + 1]; if (a === b || L.near[k] > far) continue; let l0 = 0, l1 = 0; while (D[l0] <= L.near[k]) l0++; while (D[l1] <= L.far[k]) l1++;
        if (l0 === l1 && L.far[k] <= far) { this.copy(s, A[l0], cnt[l0], a, b); cnt[l0] += b - a; continue; }
        for (let i = a; i < b; i++) { const j = i * 16, d = Math.hypot(M[j + 12] - v.x, M[j + 13] - v.y, M[j + 14] - v.z); if (d > far) continue; let l = 0; while (D[l] <= d) l++; this.copy(s, A[l], cnt[l]++, i, i + 1); }
      }
      for (const i of s.loose) if (cnt[0] < s.n) this.copy(s, A[0], cnt[0]++, i, i + 1);
      for (let l = 0; l < nl; l++) this.commit(A[l], cnt[l], s.col);
    }
    return tris;
  }
  copy(s, im, at, a, b) { if (at + b - a > s.n) return; im.instanceMatrix.array.set(s.M.subarray(a * 16, b * 16), at * 16); if (s.col) im.instanceColor.array.set(s.C.subarray(a * 3, b * 3), at * 3); }
  commit(im, n, col) {
    im.count = n; im.visible = n > 0; if (!n) return; const a = im.instanceMatrix; a.clearUpdateRanges(); a.addUpdateRange(0, n * 16); a.needsUpdate = true;
    if (col) { const c = im.instanceColor; c.clearUpdateRanges(); c.addUpdateRange(0, n * 3); c.needsUpdate = true; }
  }

  // fill the draw lists of shadow cascade i (only when it is redrawn this frame). C = view.cascade(i)
  shadow(i, C) {
    const L = this.lists[i], { nx, x0, z0 } = this; let n = 0;
    for (let c = 0; c < this.nc; c++) { if (!this.used[c]) continue; const p = this.pad[c], ax = x0 + (c % nx) * CELL, az = z0 + Math.floor(c / nx) * CELL, lo = this.low[c], hi = this.top[c]; if (C.box(ax + CELL / 2, (lo + hi) / 2, az + CELL / 2, CELL / 2 + p, (hi - lo) / 2, CELL / 2 + p)) L.c[n++] = c; if (n >= 4096) break; }
    L.n = n;
    for (const s of this.sets) {
      if (!s.cast) continue; let im = s.sh[i];
      if (s.big < C.texel * 8) { if (im) im.visible = false; continue; } // bins and chairs: no shadow where it would be a few dots
      if (s.mask === 4 && C.texel > 0.3) { if (im) im.visible = false; continue; } // slim things (poles, trunks) are smaller than a texel out there
      let l = 0; while (!C.ref && l + 1 < s.lods.length && s.lods[l + 1].error <= C.texel * 0.9) l++;
      const st = s.start; let sig = l; for (let k = 0; k < n; k++) { const c = L.c[k]; if (st[c] !== st[c + 1]) sig = Math.imul(sig ^ c, 16777619); }
      if (!im) im = s.sh[i] = this.mesh(s, s.lods[l].geo, 256 << i);
      if (sig === im.hwSig && im.hwVer === s.ver) continue; im.hwSig = sig; im.hwVer = s.ver; im.geometry = s.lods[l].geo; let at = 0;
      for (let k = 0; k < n; k++) { const c = L.c[k], a = st[c], b = st[c + 1]; if (a !== b) { this.copy(s, im, at, a, b); at += b - a; } }
      for (const q of s.loose) if (at < s.n) this.copy(s, im, at++, q, q + 1);
      this.commit(im, at, false);
    }
  }

  // Chunks with thousands of small boxes (window frames, sills, roof kit) are not copied around: their instances are sorted by
  // size once, and far chunks simply stop drawing before the boxes that would be thinner than a third of a pixel.
  adoptSized(o) {
    const n = o.count, A = o.instanceMatrix.array, idx = new Uint32Array(n), t = new Float32Array(n); if (!o.geometry.boundingBox) o.geometry.computeBoundingBox(); o.geometry.boundingBox.getSize(_s);
    for (let i = 0; i < n; i++) { const j = i * 16, a = _s.x * Math.hypot(A[j], A[j + 1], A[j + 2]), b = _s.y * Math.hypot(A[j + 4], A[j + 5], A[j + 6]), c = _s.z * Math.hypot(A[j + 8], A[j + 9], A[j + 10]); t[i] = a + b + c - Math.max(a, b, c) - Math.min(a, b, c); idx[i] = i; } // second largest side
    idx.sort((a, b) => t[b] - t[a]); const B = A.slice(), C = o.instanceColor && o.instanceColor.array.slice(), T = new Float32Array(n);
    for (let i = 0; i < n; i++) { const k = idx[i]; T[i] = t[k]; A.set(B.subarray(k * 16, k * 16 + 16), i * 16); if (C) o.instanceColor.array.set(C.subarray(k * 3, k * 3 + 3), i * 3); }
    o.instanceMatrix.needsUpdate = true; if (o.instanceColor) o.instanceColor.needsUpdate = true; o.computeBoundingSphere(); this.sized.push({ o, T, n });
  }
  trimSized(v) {
    const k = v.ref ? 0 : v.pixel * v.lodBias * 0.3;
    for (const q of this.sized) { const S = q.o.boundingSphere, d = Math.max(0, Math.hypot(S.center.x - v.x, S.center.y - v.y, S.center.z - v.z) - S.radius), min = d * k; let a = 0, b = q.n; while (a < b) { const m = (a + b) >> 1; if (q.T[m] >= min) a = m + 1; else b = m; } q.o.count = Math.max(1, a); }
  }
}
