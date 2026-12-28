// Building blocks for the places on the new land west of town (Isla Brava): boxes, walls, pipes, signs, lamps, and the solid bodies that
// belong to them. Everything of one kind of material ends up in a few big meshes. Metres; y = 0.05 is the ground there.
import * as THREE from 'three';
import { ChunkedBuilder } from '../../world/geom.js';
import { membership, GROUPS } from '../../world/physics.js';
import { hwPh } from '../../core/vendor-hooks.js';
import { PAINT_UV, ROAD_ATTR, groundRect } from '../../world/ground.js';
import { DECALS } from '../../world/decal-atlas.js';

export const Y = 0.05, PY = Y + 0.016, TAU = Math.PI * 2;
export const WH = [0.88, 0.88, 0.86], YE = [0.95, 0.74, 0.12], RD = [0.78, 0.13, 0.1], BK = [0.07, 0.07, 0.075], ONE = [1, 1, 1];
const SG = membership(GROUPS.STATIC, 65535);
const UV8 = [0, 0, 0, 0, 0, 0, 0, 0], PA = [0, 0, 0], PB = [0, 0, 0], PC = [0, 0, 0], PD = [0, 0, 0]; // corners on their way into the builder: used again and again, a shape has thousands of them
export const dice = (e) => { let s = e | 0; return () => (s = (s * 16807) % 2147483647) / 2147483647; };

// one picture for all signs; every sign gets its own corner of it
export class Sheet {
  constructor(w = 2048, h = 2048, k = 1) { const c = (this.canvas = document.createElement('canvas')); c.width = w * k; c.height = h * k; this.q = c.getContext('2d'); this.q.scale(k, k); this.w = w; this.h = h; this.x = 0; this.y = 0; this.row = 0; this.cells = {}; }
  add(name, w, h, draw) { if (this.x + w > this.w) { this.x = 0; this.y += this.row + 4; this.row = 0; } const x = this.x, y = this.y, q = this.q; this.x += w + 4; this.row = Math.max(this.row, h); q.save(); q.beginPath(); q.rect(x, y, w, h); q.clip(); q.translate(x, y); draw(q, w, h); q.restore(); if (y + h > this.h) console.warn('[west] the sign sheet is full:', name); return (this.cells[name] = [x / this.w, 1 - (y + h) / this.h, (x + w) / this.w, 1 - y / this.h]); }
  // a line of text on a coloured plate
  text(name, t, w, h, { bg = '#14202f', fg = '#fff', size = h * 0.62, font = '800', face = 'Inter, Arial, sans-serif', skew = 0, rim } = {}) { return this.add(name, w, h, (q) => { if (bg) { q.fillStyle = bg; q.fillRect(0, 0, w, h); } if (rim) { q.strokeStyle = rim; q.lineWidth = h * 0.05; q.strokeRect(h * 0.06, h * 0.06, w - h * 0.12, h - h * 0.12); } q.fillStyle = fg; q.font = `${font} ${size}px ${face}`; q.textAlign = 'center'; q.textBaseline = 'middle'; q.translate(w / 2, h / 2 + size * 0.05); if (skew) q.transform(1, 0, -skew, 1, 0, 0); q.fillText(t, 0, 0, w * 0.94); }); }
  texture() { const t = new THREE.CanvasTexture(this.canvas); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; t.userData.hwS = t.userData.hwOwn = 1; return t; }
}

// materials: those of the town, and a few of our own that change with the hour
export function westMats(g, sheet) {
  const W = g.world, M = W.mats.m, set = (m) => (W.setupMaterial(m), m), tex = sheet.texture();
  const glassT = set(new THREE.MeshStandardMaterial({ color: 0xa9c3cf, roughness: 0.06, metalness: 0.1, transparent: true, opacity: 0.24, depthWrite: false, side: 2, envMapIntensity: 1.2 })), fence = set(new THREE.MeshStandardMaterial({ color: 0x80868b, roughness: 0.55, metalness: 0.4, transparent: true, opacity: 0.32, depthWrite: false, side: 2 }));
  // asphalt that lies on grass: the same material, drawn a little nearer (a clone loses its shader changes, so they are handed over)
  const track = M.asphalt.clone(); track.userData = { ...M.asphalt.userData }; track.customProgramCacheKey = M.asphalt.customProgramCacheKey; track.polygonOffset = true; track.polygonOffsetFactor = -1; track.polygonOffsetUnits = -2; set(track);
  const flat = set(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 })); // coloured ground on top of the lawn
  const gloss = M.terrazzo.clone(); gloss.userData = { ...M.terrazzo.userData }; gloss.color.setRGB(1.32, 1.34, 1.36); gloss.roughness = 0.4; gloss.envMapIntensity = 0.75; set(gloss); // polished floor of the airport
  const light = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }), neon = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }), sign = set(new THREE.MeshStandardMaterial({ map: tex, emissiveMap: tex, emissive: 0xffffff, emissiveIntensity: 0.1, roughness: 0.6, alphaTest: 0.4 })), board = new THREE.MeshBasicMaterial({ map: tex, toneMapped: false, alphaTest: 0.4 });
  return { list: { grass: M.grass, road: M.asphalt, track, flat, concrete: M.concrete, walk: M.sidewalk, curb: M.curb, paint: M.paint, white: M.white, vcolor: M.vcolor, corrugated: M.corrugated, metal: M.metal, darkmetal: M.darkmetal, glass: M.glass, terrazzo: M.terrazzo, gloss, planks: M.planks, pavers: M.pavers, glassT, fence, light, neon, sign, board },
    night(n) { const k = 0.5 + n * 2.9; light.color.setRGB(k, k, k); const q = 0.85 + n * 1.9; neon.color.setRGB(q, q, q); sign.emissiveIntensity = 0.08 + n * 0.6; } };
}

export class Kit {
  constructor(g, name, mats, cell = 300) { this.g = g; this.mats = mats; this.root = new THREE.Group(); this.root.name = name; this.det = new THREE.Group(); this.det.name = name + '-detail'; this.root.add(this.det); this.U = new ChunkedBuilder(cell); this.D = new ChunkedBuilder(cell); this.t = this.U; this.CL = []; this.rich = !hwPh() && g.engine.q.drawDist > 0.6; }
  // small things go into a group of their own, which is not drawn from far away
  small(on = true) { this.t = on ? this.D : this.U; return this; }
  at(x, z, k) { return k === 'road' || k === 'track' ? this.t.get(x, z, k, ROAD_ATTR).set('aRoad', [0, 0, 0, 0]) : this.t.get(x, z, k); }
  // a stretch of street with the wear of the town's streets: axis 'x' or 'z', middle, from, to; j0/j1: a junction with a stop line at that end
  street(axis, pos, a0, a1, half = 6, j0 = 1, j1 = 1) {
    const z = axis === 'z', m = Math.min(16, (a1 - a0) / 2), S = [a0, a0 + m, a1 - m, a1]; for (let q = 0; q < 3; q++) for (let a = S[q]; a < S[q + 1] - 0.05; a += 150) { const b = Math.min(S[q + 1], a + 150), f = (x, w) => { const al = z ? w : x; return [z ? x - pos : w - pos, half, 1 + (z ? 0 : 8), Math.max(0, 1 - Math.min(j0 ? al - a0 : 1e3, j1 ? a1 - al : 1e3) / m)]; }, g = this.t.get(z ? pos : (a + b) / 2, z ? (a + b) / 2 : pos, 'road', ROAD_ATTR); z ? groundRect(g, pos - half, a, pos + half, b, Y, f) : groundRect(g, a, pos - half, b, pos + half, Y, f); }
  }
  rect(k, x0, z0, x1, z1, y = Y, c) { if (k === 'paint') return this.quad(k, [x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0], [0, 1, 0], c); this.at((x0 + x1) / 2, (z0 + z1) / 2, k).hrect(Math.min(x0, x1), Math.min(z0, z1), Math.max(x0, x1), Math.max(z0, z1), y, c); }
  box(k, x, y, z, w, h, d, c, bottom) { this.at(x, z, k).box(x, y, z, w, h, d, c, !bottom); }
  // turned box: middle, size, yaw; the length lies along x before turning
  obox(k, x, y, z, w, h, d, yaw, c) { this.at(x, z, k).obox(x, y, z, w / 2, h / 2, d / 2, yaw, c); }
  // four corners, facing `out`
  quad(k, a, b, c, d, out, col, uv) {
    const nx = (b[1] - a[1]) * (d[2] - a[2]) - (b[2] - a[2]) * (d[1] - a[1]), ny = (b[2] - a[2]) * (d[0] - a[0]) - (b[0] - a[0]) * (d[2] - a[2]), nz = (b[0] - a[0]) * (d[1] - a[1]) - (b[1] - a[1]) * (d[0] - a[0]);
    if (out && nx * out[0] + ny * out[1] + nz * out[2] < 0) { const t = b; b = d; d = t; if (uv) uv = [uv[0], uv[1], uv[6], uv[7], uv[4], uv[5], uv[2], uv[3]]; }
    if (!uv && k === 'paint') uv = PAINT_UV; if (!uv) { uv = UV8; const ay = Math.abs(ny) > Math.max(Math.abs(nx), Math.abs(nz)), ax = !ay && Math.abs(nx) > Math.abs(nz), i = ax ? 2 : 0, j = ay ? 2 : 1, s = ay ? -1 : 1; uv[0] = a[i]; uv[1] = s * a[j]; uv[2] = b[i]; uv[3] = s * b[j]; uv[4] = c[i]; uv[5] = s * c[j]; uv[6] = d[i]; uv[7] = s * d[j]; }
    this.at((a[0] + c[0]) / 2, (a[2] + c[2]) / 2, k).quad(a, b, c, d, uv, col);
  }
  prism(k, x, z, r, y0, y1, n, c, cap = true, r1 = r, rot = 0) {
    const b = this.at(x, z, k), P = (p, a, q, y) => { p[0] = x + Math.cos(a) * q; p[1] = y; p[2] = z + Math.sin(a) * q; return p; }; for (let i = 0; i < n; i++) { const a0 = rot + (i / n) * TAU, a1 = rot + ((i + 1) / n) * TAU, u = UV8; u[0] = u[6] = i * r; u[1] = u[3] = y0; u[2] = u[4] = (i + 1) * r; u[5] = u[7] = y1; b.quad(P(PA, a1, r, y0), P(PB, a0, r, y0), P(PC, a0, r1, y1), P(PD, a1, r1, y1), u, c); }
    if (cap) { const o = b.vc; b.vert(x, y1, z, 0, 1, 0, x, -z, c); for (let i = 0; i <= n; i++) { const p = P(PA, rot + (i / n) * TAU, r1, y1); b.vert(p[0], y1, p[2], 0, 1, 0, p[0], -p[2], c); } for (let i = 0; i < n; i++) b.tri(o, o + i + 2, o + i + 1); }
  }
  cone(k, x, z, r, y0, y1, n, c) { this.prism(k, x, z, r, y0, y1, n, c, false, 0.02); }
  // a pipe along points; round enough with 6 sides
  pipe(k, pts, r, n = 6, c, closed = false) {
    const T = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), A = new THREE.Vector3(), B = new THREE.Vector3(), L = pts.length, R = []; let v = 0;
    for (let i = 0; i < L; i++) { const a = pts[closed ? (i + L - 1) % L : Math.max(0, i - 1)], b = pts[closed ? (i + 1) % L : Math.min(L - 1, i + 1)], p = pts[i]; T.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize(); if (Math.abs(T.y) > 0.97) up.set(1, 0, 0); else up.set(0, 1, 0); A.crossVectors(T, up).normalize(); B.crossVectors(A, T); const q = new Float64Array(n * 3 + 3); for (let j = 0; j <= n; j++) { const w = (j / n) * TAU, cs = Math.cos(w), sn = Math.sin(w); q[j * 3] = p[0] + (A.x * cs + B.x * sn) * r; q[j * 3 + 1] = p[1] + (A.y * cs + B.y * sn) * r; q[j * 3 + 2] = p[2] + (A.z * cs + B.z * sn) * r; } R.push(q); }
    for (let i = 0; i < (closed ? L : L - 1); i++) { const a = R[i], b = R[(i + 1) % L], p = pts[i], e = pts[(i + 1) % L], g = this.at(p[0], p[2], k), l = Math.hypot(e[0] - p[0], e[1] - p[1], e[2] - p[2]), u = UV8; u[0] = u[6] = 0; u[2] = u[4] = 1; u[1] = u[3] = v; u[5] = u[7] = v + l; for (let j = 0; j < n; j++) { const q = j * 3; for (let m = 0; m < 3; m++) { PA[m] = a[q + m]; PB[m] = a[q + 3 + m]; PC[m] = b[q + 3 + m]; PD[m] = b[q + m]; } const x1 = PB[0] - PA[0], y1 = PB[1] - PA[1], z1 = PB[2] - PA[2], x2 = PD[0] - PA[0], y2 = PD[1] - PA[1], z2 = PD[2] - PA[2], d = (y1 * z2 - z1 * y2) * ((PA[0] + PB[0]) / 2 - p[0]) + (z1 * x2 - x1 * z2) * ((PA[1] + PB[1]) / 2 - p[1]) + (x1 * y2 - y1 * x2) * ((PA[2] + PB[2]) / 2 - p[2]); if (d < 0) g.quad(PB, PA, PD, PC, u, c); else g.quad(PA, PB, PC, PD, u, c); } v += l; }
  }
  // flat area with holes, seen from above
  area(k, shape, holes = [], y = Y, c) {
    const V = (l) => l.map(([x, z]) => new THREE.Vector2(x, z)), S = V(shape), H = holes.map(V), all = [...shape, ...holes.flat()], [cx, cz] = shape[0], b = this.at(cx, cz, k), o = b.vc; for (const [x, z] of all) b.vert(x, y, z, 0, 1, 0, x, -z, c);
    for (const [i, j, m] of THREE.ShapeUtils.triangulateShape(S, H)) { const A = all[i], B = all[j], D = all[m], up = (B[1] - A[1]) * (D[0] - A[0]) - (B[0] - A[0]) * (D[1] - A[1]) > 0; if (up) b.tri(o + i, o + j, o + m); else b.tri(o + i, o + m, o + j); }
  }
  // painted line on the ground
  line(x0, z0, x1, z1, w, c = WH, dash = 0, gap = 0, y = PY) { const L = Math.hypot(x1 - x0, z1 - z0), ux = (x1 - x0) / L, uz = (z1 - z0) / L, nx = (-uz * w) / 2, nz = (ux * w) / 2, st = dash ? dash + gap : L; for (let s = 0; s < L - 0.01; s += st) { const e = Math.min(L, s + (dash || L)), a = [x0 + ux * s, z0 + uz * s], b = [x0 + ux * e, z0 + uz * e]; this.quad('paint', [a[0] - nx, y, a[1] - nz], [b[0] - nx, y, b[1] - nz], [b[0] + nx, y, b[1] + nz], [a[0] + nx, y, a[1] + nz], [0, 1, 0], c); } } // (plain paint is marked in the uvs)
  // one of the flat pictures of the town's streets on the ground (oil, skid, crack, patch, web, grate…): middle, size, direction
  stain(kind, x, z, w, h, yaw = 0, y = PY, i = 0) { const L = DECALS[kind], q = L[i % L.length], c = Math.cos(yaw) / 2, s = Math.sin(yaw) / 2, C = (u, v) => [x + u * w * c + v * h * s, y, z - u * w * s + v * h * c]; this.at(x, z, 'paint').quad(C(-1, 1), C(1, 1), C(1, -1), C(-1, -1), [q[0], q[1], q[2], q[1], q[2], q[3], q[0], q[3]], ONE); } // (without a colour of its own it would be black)
  // a sign from the sheet: middle, size, yaw (0 looks towards +z)
  sign(cell, x, y, z, w, h, yaw, k = 'sign', tilt = 0) { if (!cell) return; const s = Math.sin(yaw), c = Math.cos(yaw), ct = Math.cos(tilt), st = Math.sin(tilt), P = (u, v) => [x + c * u + s * (0.006 - v * st), y + v * ct, z - s * u + c * (0.006 - v * st)], [u0, v0, u1, v1] = cell; this.at(x, z, k).quad(P(-w / 2, -h / 2), P(w / 2, -h / 2), P(w / 2, h / 2), P(-w / 2, h / 2), [u0, v0, u1, v0, u1, v1, u0, v1]); }
  // ---------- solid bodies ----------
  solid(x, y, z, hx, hy, hz, kind = 'building', yaw = 0, q) { this.CL.push({ x, y, z, hx, hy, hz, kind, yaw, q }); }
  body(x0, y0, z0, x1, y1, z1, kind) { this.solid((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, Math.abs(x1 - x0) / 2, Math.abs(y1 - y0) / 2, Math.abs(z1 - z0) / 2, kind); }
  post(x, y, z, r, hy, kind = 'pole') { this.CL.push({ x, y, z, r, hy, kind }); }
  // a leaning leg or strut: a round body along the pipe from p towards q, up to h metres above p
  leg(p, q, r, h = 3, kind = 'pole') { const dx = q[0] - p[0], dy = q[1] - p[1], dz = q[2] - p[2], L = Math.hypot(dx, dy, dz), t = Math.min(1, h / Math.max(0.01, dy)), w = 1 + dy / L, n = Math.hypot(dz / L, dx / L, w); this.CL.push({ x: p[0] + (dx * t) / 2, y: p[1] + (dy * t) / 2, z: p[2] + (dz * t) / 2, r, hy: (L * t) / 2, kind, q: { x: dz / L / n, y: 0, z: -dx / L / n, w: w / n } }); }
  tris(v, i, kind = 'ground') { this.CL.push({ v, i, kind }); }
  wallBody(x0, z0, x1, z1, y0, y1, th, kind) { this.solid((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, Math.hypot(x1 - x0, z1 - z0) / 2, (y1 - y0) / 2, th / 2, kind, Math.atan2(-(z1 - z0), x1 - x0)); }
  // box you can see and bump into
  block(k, x, y, z, w, h, d, c, kind) { this.box(k, x, y, z, w, h, d, c); this.solid(x, y, z, w / 2, h / 2, d / 2, kind); }
  *bodies() {
    const P = this.g.physics, R = P.R, W = P.world, b = W.createRigidBody(R.RigidBodyDesc.fixed()); let n = 0;
    for (const e of this.CL) { let d; if (e.v) d = R.ColliderDesc.trimesh(new Float32Array(e.v), new Uint32Array(e.i)); else { d = e.r ? R.ColliderDesc.cylinder(e.hy, e.r) : R.ColliderDesc.cuboid(e.hx, e.hy, e.hz); d.setTranslation(e.x, e.y, e.z); if (e.q) d.setRotation(e.q); else if (e.yaw) d.setRotation({ x: 0, y: Math.sin(e.yaw / 2), z: 0, w: Math.cos(e.yaw / 2) }); } d.setFriction(e.kind === 'ground' || e.kind === 'curb' ? 1 : 0.6); d.setCollisionGroups(SG); const c = W.createCollider(d, b); P.handles.set(c.handle, { kind: e.kind, static: true }); if (++n % 60 === 0) yield; }
    this.CL.length = 0;
  }
  *meshes() { const L = this.mats.list, onMesh = (m, o) => { if (/glassT|fence|light|neon|sign|board|paint|track|flat|sheet|pool/.test(o.key)) m.castShadow = false; if (o.key === 'paint') m.userData.treatAsOpaque = true; m.userData.hwAir = 1; }; this.U.emit(this.root, L, { onMesh }); yield; this.D.emit(this.det, L, { onMesh }); yield; }
}
// one lamp post of the new roads; its light goes into the baked town light
export function streetLamp(k, x, z, yaw) { const s = Math.sin(yaw), c = Math.cos(yaw); k.prism('darkmetal', x, z, 0.09, Y, 8, 6, null, false, 0.06); k.obox('darkmetal', x + s * 1.1, 8.02, z + c * 1.1, 0.1, 0.09, 2.3, yaw); k.obox('darkmetal', x + s * 2.3, 7.98, z + c * 2.3, 0.3, 0.12, 0.75, yaw); k.obox('light', x + s * 2.3, 7.9, z + c * 2.3, 0.24, 0.05, 0.62, yaw, [1, 0.8, 0.56]); k.post(x, 4, z, 0.11, 4); }
