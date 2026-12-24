import * as THREE from 'three';
import { HWX } from '../core/hooks.js';
import { hwPh } from '../core/vendor-hooks.js';
import { Skin, sideFrame } from './wallkit.js';
import { SIGNS } from './sign-atlas.js';

// Everything that sticks out of a wall or stands on a roof. Small boxes (cornices, sills, ducts…) are collected per area and become
// InstancedMeshes at the start; core/scatter.js sorts them by size and stops drawing the ones that are thinner than a pixel.
export const lin = (c) => [c[0] ** 2.2, c[1] ** 2.2, c[2] ** 2.2]; // the colours here are written like on a screen (sRGB); the renderer wants linear ones
const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const STEEL = [0.45, 0.46, 0.48], DARK = [0.2, 0.2, 0.22], CONCRETE = [0.66, 0.65, 0.62];
let registered = false; const cells = new Map(), meshes = []; let frame = 0;

export class Kit {
  constructor(cb, colliders, P) { this.cb = cb; this.colliders = colliders; this.P = P; this.skin = new Skin(cb); this.sg = P.sg; this.aw = P.aw; this.rich = !!cb.rich; if (!registered) { registered = true; HWX.boot.push(boot); HWX.tick.push(tick); } }
  start() { this.it = this.P.items.length; this.tk = this.P.tanks.length; this.ph = HWX.ph.length; } // where the things of the current lot begin
  // one box; shadow = big enough to throw one
  box(x, y, z, sx, sy, sz, col, shadow = 1) { const c = shadow ? 400 : 160, k = Math.floor(x / c) + ',' + Math.floor(z / c) + '|' + (shadow ? 1 : 0); let a = cells.get(k); if (!a) cells.set(k, (a = [])); const l = lin(col); a.push(x, y, z, sx, sy, sz, l[0], l[1], l[2]); }
  // the same, given along a wall: from a0 to a1, from depth d0 (negative = in front of the wall) to d1
  edge(F, a0, a1, d0, d1, y0, y1, col, shadow = 1) { const p = F.P((a0 + a1) / 2, (d0 + d1) / 2), l = Math.abs(a1 - a0), d = Math.abs(d1 - d0); this.box(p[0], (y0 + y1) / 2, p[1], F.tx ? l : d, y1 - y0, F.tx ? d : l, col, shadow); }
  solid(x0, z0, x1, z1, y0, y1, kind = 'building') { this.colliders.push({ x: (x0 + x1) / 2, y: (y0 + y1) / 2, z: (z0 + z1) / 2, hx: (x1 - x0) / 2, hy: (y1 - y0) / 2, hz: (z1 - z0) / 2, kind }); }
  // the wall stands back here (shop window, doorway): between a and b along the wall, d metres deep, up to the height y. The solid body of the ground
  // floor gets the same opening (world/physics.js), or cars and people would stop in front of the glass at nothing
  recess(F, a, b, d, y) { if (b - a < 0.3 || d < 0.05) return; const p = F.P(a, 0), q = F.P(b, d); (this.colliders.open ||= []).push([Math.min(p[0], q[0]), Math.min(p[1], q[1]), Math.max(p[0], q[0]), Math.max(p[1], q[1]), y]); }
  // band around a box-shaped building
  ring(r, out, inn, y0, y1, col, shadow = 1) { for (const s of 'snew') { const F = sideFrame(r.x0, r.z0, r.x1, r.z1, s); this.edge(F, F.tx ? -out : inn, F.tx ? F.w + out : F.w - inn, -out, inn, y0, y1, col, shadow); } }
  // strip that follows a path of [x, z, nx, nz]: outer face, top and underside. out = how far it sticks out
  ribbon(path, out, y0, y1, col, key = 'vcolor', faces = 3) {
    const c = lin(col), uv = [0, 0, 1, 0, 1, 1, 0, 1];
    for (let i = 0; i + 1 < path.length; i++) { const a = path[i], b = path[i + 1], g = this.cb.get(a[0], a[1], key), A = [a[0] + a[2] * out, a[1] + a[3] * out], B = [b[0] + b[2] * out, b[1] + b[3] * out]; g.quad([A[0], y0, A[1]], [B[0], y0, B[1]], [B[0], y1, B[1]], [A[0], y1, A[1]], uv, c); if (faces > 1) g.quad([A[0], y1, A[1]], [B[0], y1, B[1]], [b[0], y1, b[1]], [a[0], y1, a[1]], uv, c); if (faces > 2) g.quad([a[0], y0, a[1]], [b[0], y0, b[1]], [B[0], y0, B[1]], [A[0], y0, A[1]], uv, c); }
    if (faces > 1) for (const [p, s] of [[path[0], 1], [path[path.length - 1], 0]]) { const q = [p[0] + p[2] * out, p[1] + p[3] * out], g = this.cb.get(p[0], p[1], key), a = s ? p : q, b = s ? q : p; g.quad([a[0], y0, a[1]], [b[0], y0, b[1]], [b[0], y1, b[1]], [a[0], y1, a[1]], uv, c); }
  }
  column(x, z, y0, y1, rad, col, n = 10) { const g = this.cb.get(x, z, 'vcolor'), c = lin(col); for (let i = 0; i < n; i++) { const a = (i / n) * 6.2832, b = ((i + 1) / n) * 6.2832; g.quad([x + Math.cos(b) * rad, y0, z + Math.sin(b) * rad], [x + Math.cos(a) * rad, y0, z + Math.sin(a) * rad], [x + Math.cos(a) * rad, y1, z + Math.sin(a) * rad], [x + Math.cos(b) * rad, y1, z + Math.sin(b) * rad], [0, 0, 1, 0, 1, 1, 0, 1], c); } }
  // balcony: slab and a wrought-iron, plain or solid railing
  balcony(F, a0, a1, y, dep, col, rail) {
    this.edge(F, a0, a1, -dep, 0, y - 0.14, y, col, 1); const R = SIGNS.rail && SIGNS.rail[rail]; if (!R) { this.edge(F, a0, a1, -dep, -dep + 0.07, y, y + 0.92, col, 1); this.edge(F, a0, a0 + 0.07, -dep, 0, y, y + 0.92, col, 0); this.edge(F, a1 - 0.07, a1, -dep, 0, y, y + 0.92, col, 0); return; }
    const u = R[2] - R[0], wd = a1 - a0, n = Math.max(1, Math.round(wd / 1.9)), P = (a, d, h) => { const p = F.P(a, d); return [p[0], h, p[1]]; };
    for (let i = 0; i < n; i++) { const p = a0 + (wd * i) / n, q = a0 + (wd * (i + 1)) / n; this.aw.q(P(p, -dep, y), P(q, -dep, y), P(q, -dep, y + 0.98), P(p, -dep, y + 0.98), R, 5); } const r2 = [R[0], R[1], R[0] + u * Math.min(1, dep / 1.9), R[3]]; for (const a of [a0, a1]) this.aw.q(P(a, -dep, y), P(a, 0, y), P(a, 0, y + 0.98), P(a, -dep, y + 0.98), r2, 5);
  }
  // ---------------- roofs ----------------
  // r = {x0, z0, x1, z1}, y = roof surface. Keeps clear of what is already up there
  hits(r, y) { return HWX.ph.slice(this.ph).some((p) => Math.abs(p[1] - p[4] - y) < 0.8 && p[0] + p[3] > r.x0 - 0.3 && p[0] - p[3] < r.x1 + 0.3 && p[2] + p[5] > r.z0 - 0.3 && p[2] - p[5] < r.z1 + 0.3); }
  clear(r, y) { const I = (i, m) => Math.abs(i.y - y) < 0.6 && i.x > r.x0 - m && i.x < r.x1 + m && i.z > r.z0 - m && i.z < r.z1 + m, { items, tanks } = this.P; for (let k = items.length - 1; k >= this.it; k--) if (items[k].type === 'ac' && items[k].roof && I(items[k], 1.2)) items.splice(k, 1); for (let k = tanks.length - 1; k >= this.tk; k--) if (I(tanks[k], 2.2)) tanks.splice(k, 1); }
  // sheet covering: white membrane, grey felt or gravel
  deck(b, y, R, hole, tower) { (this.P.decks ||= []).push([b.x0, b.z0, b.x1, b.z1, y, hole || null, tower || '']); const v = R(), // (features/west/topside.js furnishes these roofs later)
    k = v < 0.42 ? 'white' : v < 0.7 ? 'concrete' : null; if (k) this.cb.get((b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2, k).hrect(b.x0 + 0.3, b.z0 + 0.3, b.x1 - 0.3, b.z1 - 0.3, y + 0.06); }
  // ducts, pipes, skylights, hatches
  clutter(b, y, n, R) {
    const w = b.x1 - b.x0, d = b.z1 - b.z0; if (w < 8 || d < 8) return;
    for (let k = 0; k < n; k++) {
      const t = R(), x = b.x0 + 1.5 + R() * (w - 3), z = b.z0 + 1.5 + R() * (d - 3), ax = R() < 0.5;
      if (t < 0.4) {
        const L = Math.min(R.range(4, 10), (ax ? w : d) - 3), r = { x0: x - (ax ? L / 2 : 0.4), x1: x + (ax ? L / 2 : 0.4), z0: z - (ax ? 0.4 : L / 2), z1: z + (ax ? 0.4 : L / 2) }; if (r.x0 < b.x0 + 1 || r.x1 > b.x1 - 1 || r.z0 < b.z0 + 1 || r.z1 > b.z1 - 1 || this.hits(r, y)) continue;
        this.box(x, y + 0.75, z, ax ? L : 0.55, 0.5, ax ? 0.55 : L, [0.76, 0.77, 0.78]); for (const s of [-L / 2 + 0.5, L / 2 - 0.5]) this.box(ax ? x + s : x, y + 0.25, ax ? z : z + s, 0.12, 0.5, 0.5, STEEL, 0); this.box(ax ? x + L / 2 : x, y + 0.55, ax ? z : z + L / 2, 0.7, 1.1, 0.7, [0.7, 0.71, 0.72], 0);
      } else if (t < 0.7) { if (this.hits({ x0: x - 0.3, x1: x + 0.3, z0: z - 0.3, z1: z + 0.3 }, y)) continue; const h = R.range(0.6, 1.6); this.box(x, y + h / 2, z, 0.2, h, 0.2, [0.72, 0.73, 0.74], 0); this.box(x, y + h + 0.05, z, 0.36, 0.1, 0.36, STEEL, 0); if (R() < 0.5) this.box(x + 1.2, y + 0.35, z, 0.9, 0.7, 0.9, [0.8, 0.8, 0.78], 0); }
      else { if (this.hits({ x0: x - 1, x1: x + 1, z0: z - 1.5, z1: z + 1.5 }, y)) continue; this.box(x, y + 0.22, z, 1.6, 0.44, 2.6, [0.88, 0.88, 0.86]); this.box(x, y + 0.47, z, 1.3, 0.06, 2.3, [0.36, 0.44, 0.5], 0); }
    }
  }
  mast(x, y, z, h) { this.box(x, y + h / 2, z, 0.08, h, 0.08, STEEL, 0); for (const k of [0.55, 0.85]) this.box(x, y + h * k, z, 0.9 - 0.3 * k, 0.05, 0.05, STEEL, 0); }
  solar(r, y, n) { const g = this.cb.get((r.x0 + r.x1) / 2, (r.z0 + r.z1) / 2, 'vcolor'), w = r.x1 - r.x0; for (let k = 0; k < n; k++) { const z = r.z0 + 0.6 + k * 1.9; if (z + 1.2 > r.z1) break; g.quad([r.x0, y + 0.25, z + 1.1], [r.x1, y + 0.25, z + 1.1], [r.x1, y + 0.85, z], [r.x0, y + 0.85, z], [0, 0, w, 0, w, 1, 0, 1], [0.03, 0.045, 0.11]); this.box(r.x0 + 0.2, y + 0.3, z + 0.5, 0.08, 0.6, 0.08, STEEL, 0); this.box(r.x1 - 0.2, y + 0.3, z + 0.5, 0.08, 0.6, 0.08, STEEL, 0); } }
  // a row of plants, two layers deep
  greens(F, a0, a1, d, y, h, k = 0) { const L = SIGNS.green; if (!L) return; const n = Math.max(1, Math.round((a1 - a0) / (h * 4.6))), P = (a, q, v) => { const p = F.P(a, q); return [p[0], v, p[1]]; }; for (const [s, o] of [[0, 0.1], [1, -0.08]]) for (let i = 0; i < n; i++) { const p = a0 + ((a1 - a0) * i) / n, q = a0 + ((a1 - a0) * (i + 1)) / n, r = L[(k + s) % L.length], f = (i + s) % 2, R = f ? [r[2], r[1], r[0], r[3]] : r; this.aw.q(P(p, d + o + 0.06, y), P(q, d + o + 0.06, y), P(q, d + o - 0.1, y + h * (s ? 0.86 : 1)), P(p, d + o - 0.1, y + h * (s ? 0.86 : 1)), R, 5); } }
  bush(x, y, z, r, h, c) { const L = SIGNS.green; if (L) { const q = L[Math.floor(Math.abs(x * 3.7 + z)) % L.length], u = (q[2] - q[0]) * 0.36, o = q[0] + ((Math.abs(x * 13.1 + z * 7.7) % 1) * (q[2] - q[0] - u)); for (const t of [0.4, 1.97]) { const dx = Math.cos(t + x) * r * 1.5, dz = Math.sin(t + x) * r * 1.5; this.aw.q([x - dx, y, z - dz], [x + dx, y, z + dz], [x + dx, y + h, z + dz], [x - dx, y + h, z - dz], [o, q[1], o + u, q[3]], 5, [1.15, 1.15, 1.15]); } return; } const q = this.cb.get(x, z, 'vcolor'), n = 6, T = []; for (let k = 0; k < n; k++) { const a = (k / n) * 6.2832 + x * 0.37; T.push([Math.cos(a), Math.sin(a)]); } const t = 0.55, uv = [0, 0, 1, 0, 1, 1, 0, 1], top = [x, y + h, z]; for (let k = 0; k < n; k++) { const p = T[k], o = T[(k + 1) % n]; q.quad([x + o[0] * r, y, z + o[1] * r], [x + p[0] * r, y, z + p[1] * r], [x + p[0] * r * t, y + h * 0.82, z + p[1] * r * t], [x + o[0] * r * t, y + h * 0.82, z + o[1] * r * t], uv, mul(c, 0.86 + 0.14 * (k % 3))); q.quad([x + o[0] * r * t, y + h * 0.82, z + o[1] * r * t], [x + p[0] * r * t, y + h * 0.82, z + p[1] * r * t], top, top, uv, mul(c, 1.12)); } }
  garden(r, y, pergola, R) {
    if (this.hits(r, y)) return false; this.clear(r, y); this.cb.get((r.x0 + r.x1) / 2, (r.z0 + r.z1) / 2, 'grass').hrect(r.x0 + 0.45, r.z0 + 0.45, r.x1 - 0.45, r.z1 - 0.45, y + 0.32); for (const s of 'snew') { const F = sideFrame(r.x0, r.z0, r.x1, r.z1, s); this.edge(F, F.tx ? 0 : 0.45, F.tx ? F.w : F.w - 0.45, 0, 0.45, y, y + 0.42, [0.8, 0.68, 0.58]); }
    const n = Math.min(14, Math.max(3, Math.floor(((r.x1 - r.x0) * (r.z1 - r.z0)) / 7))); for (let k = 0; k < n; k++) this.bush(r.x0 + 1 + R() * (r.x1 - r.x0 - 2), y + 0.32, r.z0 + 1 + R() * (r.z1 - r.z0 - 2), R.range(0.35, 0.75), R.range(0.5, 1.3), R.pick([[0.06, 0.17, 0.04], [0.09, 0.24, 0.06], [0.05, 0.13, 0.06]]));
    if (pergola) { for (const [x, z] of [[r.x0 + 0.25, r.z0 + 0.25], [r.x1 - 0.25, r.z0 + 0.25], [r.x0 + 0.25, r.z1 - 0.25], [r.x1 - 0.25, r.z1 - 0.25]]) this.box(x, y + 1.4, z, 0.14, 2.8, 0.14, DARK); for (const z of [r.z0 + 0.25, r.z1 - 0.25]) this.box((r.x0 + r.x1) / 2, y + 2.74, z, r.x1 - r.x0, 0.14, 0.14, DARK); for (let x = r.x0 + 0.5; x < r.x1 - 0.3; x += 0.7) this.box(x, y + 2.88, (r.z0 + r.z1) / 2, 0.08, 0.12, r.z1 - r.z0, [0.66, 0.56, 0.46]); } return true;
  }
  // stair house, cooling units, water tank
  roofStuff(b, y, R, amount = 1) {
    const w = b.x1 - b.x0, d = b.z1 - b.z0; if (w > 8 && d > 8 && R() < 0.8) { const bx = b.x0 + 2 + R() * (w - 6), bz = b.z0 + 2 + R() * (d - 6), bw = 3 + R() * 2, bd = 3 + R() * 1.5; this.cb.get(bx, bz, 'white').box(bx + bw / 2, y + 1.4, bz + bd / 2, bw, 2.8, bd); this.box(bx + bw / 2, y + 2.86, bz + bd / 2, bw + 0.3, 0.12, bd + 0.3, CONCRETE); this.box(bx + bw / 2, y + 1.05, bz + bd + 0.02, 0.95, 2.1, 0.06, [0.45, 0.48, 0.5], 0); HWX.ph.push([bx + bw / 2, y + 1.4, bz + bd / 2, bw / 2, 1.4, bd / 2]); }
    for (let i = 0; i < Math.min(Math.floor(((w * d) / 70) * amount), 4); i++) this.P.items.push({ type: 'ac', x: b.x0 + 1.5 + R() * (w - 3), y, z: b.z0 + 1.5 + R() * (d - 3), yaw: (R.int(0, 3) * Math.PI) / 2, roof: true });
    if (R() < 0.35 * amount && w > 10) this.P.tanks.push({ x: b.x0 + 2 + R() * (w - 4), y, z: b.z0 + 2 + R() * (d - 4) });
  }
  // pipes, meters, cables on the walls nobody looks at first
  services(F, top, R) {
    const x = R.range(1, Math.max(1.2, F.w - 1)), h = Math.min(top, 14); this.edge(F, x, x + 0.1, -0.12, -0.02, 0.3, h, [0.62, 0.62, 0.6], 0); if (F.w > 14) this.edge(F, F.w - 0.7, F.w - 0.6, -0.12, -0.02, 0.3, h, [0.62, 0.62, 0.6], 0);
    for (let i = 0; i < 3; i++) { const a = x + 0.5 + i * 0.42; if (a + 0.4 < F.w) { this.edge(F, a, a + 0.32, -0.16, 0, 1.3, 1.78, [0.6, 0.62, 0.62], 0); this.edge(F, a + 0.14, a + 0.18, -0.06, -0.02, 1.78, 2.9, [0.4, 0.4, 0.42], 0); } }
  }
}

function boot(g) {
  const I = new Map(cells); cells.clear();
  try {
    const W = g.world, m = W.mats.m.trim, geo = new THREE.BoxGeometry(1, 1, 1);
    for (const [k, a] of I) {
      const n = a.length / 9, M = new THREE.InstancedMesh(geo, m, n), e = M.instanceMatrix.array, c = (M.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3)).array;
      for (let i = 0; i < n; i++) { const o = i * 9, j = i * 16; e[j] = a[o + 3]; e[j + 5] = a[o + 4]; e[j + 10] = a[o + 5]; e[j + 12] = a[o]; e[j + 13] = a[o + 1]; e[j + 14] = a[o + 2]; e[j + 15] = 1; c[i * 3] = a[o + 6]; c[i * 3 + 1] = a[o + 7]; c[i * 3 + 2] = a[o + 8]; }
      M.instanceMatrix.needsUpdate = true; M.computeBoundingSphere(); M.castShadow = k.endsWith('|1'); M.receiveShadow = true; M.matrixAutoUpdate = false; M.updateMatrix(); M.userData.key = 'hwbd'; W.group.add(M); const S = M.boundingSphere; meshes.push({ m: M, c: M.castShadow, x: S.center.x, z: S.center.z, r: S.radius });
    }
  } catch (e) { console.error('building trim', e); }
}
// small pieces are only drawn nearby, shadows of the bigger ones only close to the camera
function tick(g) { if (frame++ % 12) return; const p = g.engine.camera.position, f = hwPh() ? 120 : 190; for (const o of meshes) { const d = Math.hypot(o.x - p.x, o.z - p.z) - o.r; if (o.c) o.m.castShadow = d < 140; else o.m.visible = d < f; } }
