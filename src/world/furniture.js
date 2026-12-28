// What stands on the pavements: bins, benches, newspaper boxes, meters, cabinets, bus shelters, stop signs, street names, racks with bicycles,
// planters, kiosks. All of it is built here from simple shapes, painted from one picture (tex/street.webp, tools/art/make_street.py) and drawn
// with one material, which gets roughness, metal and night light per face. Things a car can knock over are props like the café chairs (one draw
// call per kind); things that stay where they are go into a few big meshes.
import * as THREE from 'three';
import { rng } from '../core/utils.js';
import { GB } from './geom.js';
import { MAP } from './citygen.js';
import { bed } from './shore.js';
import { BRIDGE } from './farmap.js';
import { STREET, STREET_NAMES } from './street-atlas.js';
import { hwLean } from '../core/vendor-hooks.js';

const { sin, cos, PI, min, max, hypot, floor } = Math, TAU = PI * 2, N = 1024, PLAIN = { metal: 256, conc: 256, wood: 360, perf: 200, dark: 60, fruit: 150, vent: 0 }; // pixels per metre of the surfaces that have no print on them

export async function makeStreet(assets, world) {
  const map = await assets.texture('tex/street.webp', { repeat: false }); map.anisotropy = Math.max(4, map.anisotropy || 1);
  const m = new THREE.MeshStandardMaterial({ map, vertexColors: true, roughness: 1, metalness: 1, alphaTest: 0.5 }); m.name = 'street';
  m.userData.hooks = [(sh) => {
    sh.uniforms.uNight = world.uniforms.uNight;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aSurf; varying vec4 vSurf;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvSurf = aSurf;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uNight; varying vec4 vSurf; float gLum = 0.8;')
      .replace('#include <map_fragment>', '#include <map_fragment>\ngLum = dot(sampledDiffuseColor.rgb, vec3(0.333)); diffuseColor.rgb *= mix(vec3(0.62, 0.57, 0.5), vec3(1.0), smoothstep(-0.05, 0.4, vSurf.w));') // splashes and dust near the ground
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(vSurf.x + (0.72 - gLum) * 0.3, 0.06, 1.0);').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vSurf.y * smoothstep(0.3, 0.55, gLum);')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n{ vec3 q = -vViewPosition, X = dFdx(q), Y = dFdy(q); float h = gLum * 0.004 * smoothstep(9.0, 3.0, length(q)); vec3 R1 = cross(Y, normal), R2 = cross(normal, X); float det = dot(X, R1); normal = normalize(abs(det) * normal - sign(det) * (dFdx(h) * R1 + dFdy(h) * R2)); }') // scratches and grain catch the light close up
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * vSurf.z * uNight;');
  }];
  m.customProgramCacheKey = () => 'street'; world.setupMaterial(m); return m;
}

// ---------- the builder ----------
const _v = new THREE.Vector3(), _e = new THREE.Euler(), lin = (h) => [16, 8, 0].map((s) => { const c = ((h >> s) & 255) / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
export class Kit {
  constructor(seed = 5) { this.b = new GB({ aSurf: 4 }); this.base = new THREE.Matrix4(); this.m = new THREE.Matrix4(); this.r = rng(seed); this.look('metal'); }
  place(x, y, z, yaw) { this.base.makeRotationY(yaw).setPosition(x, y, z); return this.at(); } // where the next thing stands in the world
  at(x = 0, y = 0, z = 0, yaw = 0, pitch = 0, roll = 0) { this.m.makeRotationFromEuler(_e.set(pitch, yaw, roll, 'YXZ')).setPosition(x, y, z).premultiply(this.base); return this; }
  look(cell, col = [1, 1, 1], rough = 0.6, metal = 0, glow = 0) { this.cell = STREET[cell] || cell; this.name = cell; this.k = PLAIN[cell]; this.col = col; this.s = [rough, metal, glow]; return this; }
  P(p) { _v.set(p[0], p[1], p[2]).applyMatrix4(this.m); return [_v.x, _v.y, _v.z]; }
  low(y) { return y - this.base.elements[13]; }
  uv(w, h) { // left, bottom, right, top: the whole picture, or a piece of a plain surface as large as the face
    let [x, y, cw, ch] = this.cell; if (this.name === 'wood') { y += floor(this.r() * 4) * 32; ch = 32; } if (!this.k) return [(x + 0.5) / N, 1 - (y + ch - 0.5) / N, (x + cw - 0.5) / N, 1 - (y + 0.5) / N];
    const a = min(cw - 2, w * this.k), b = min(ch - 2, h * this.k), u = x + 1 + this.r() * (cw - 2 - a), v = y + 1 + this.r() * (ch - 2 - b); return [u / N, 1 - (v + b) / N, (u + a) / N, 1 - v / N];
  }
  vert(p, n, u, v) { const q = this.P(p), e = this.m.elements, nx = e[0] * n[0] + e[4] * n[1] + e[8] * n[2], ny = e[1] * n[0] + e[5] * n[1] + e[9] * n[2], nz = e[2] * n[0] + e[6] * n[1] + e[10] * n[2]; this.b.set('aSurf', [...this.s, this.low(q[1])]); return this.b.vert(q[0], q[1], q[2], nx, ny, nz, u, v, this.col); }
  // four corners against the clock as seen from the front, first the lower left one
  face(a, b, c, d, turn) {
    const w = hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), h = hypot(d[0] - a[0], d[1] - a[1], d[2] - a[2]), t = turn ?? (this.name === 'wood' && h > w), q = t ? this.uv(h, w) : this.uv(w, h), n = [0, 0, 0], U = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], V = [d[0] - a[0], d[1] - a[1], d[2] - a[2]]; n[0] = U[1] * V[2] - U[2] * V[1]; n[1] = U[2] * V[0] - U[0] * V[2]; n[2] = U[0] * V[1] - U[1] * V[0]; const l = hypot(...n) || 1, m = [n[0] / l, n[1] / l, n[2] / l];
    const uv = t ? [[q[0], q[1]], [q[0], q[3]], [q[2], q[3]], [q[2], q[1]]] : [[q[0], q[1]], [q[2], q[1]], [q[2], q[3]], [q[0], q[3]]], i = [a, b, c, d].map((p, k) => this.vert(p, m, uv[k][0], uv[k][1])); this.b.idx.push(i[0], i[1], i[2], i[0], i[2], i[3]); return this;
  }
  // a box around the current spot; faces: which sides to draw
  box(sx, sy, sz, faces = 'xXyYzZ') {
    const x = sx / 2, y = sy / 2, z = sz / 2, F = { Z: [[-x, -y, z], [x, -y, z], [x, y, z], [-x, y, z]], z: [[x, -y, -z], [-x, -y, -z], [-x, y, -z], [x, y, -z]], X: [[x, -y, z], [x, -y, -z], [x, y, -z], [x, y, z]], x: [[-x, -y, -z], [-x, -y, z], [-x, y, z], [-x, y, -z]], Y: [[-x, y, z], [x, y, z], [x, y, -z], [-x, y, -z]], y: [[-x, -y, -z], [x, -y, -z], [x, -y, z], [-x, -y, z]] };
    for (const f of faces) this.face(...F[f]); return this;
  }
  // a turned shape: [radius, height] from bottom to top as seen from outside; edges sharper than 45 degrees stay sharp
  lathe(prof, seg = 12, a0 = 0, a1 = TAU) {
    const L = []; for (let i = 0; i + 1 < prof.length; i++) { const dr = prof[i + 1][0] - prof[i][0], dy = prof[i + 1][1] - prof[i][1], l = hypot(dr, dy) || 1; L.push([dy / l, -dr / l]); } const soft = (a, b) => (b && a[0] * b[0] + a[1] * b[1] > 0.7 ? [a[0] + b[0], a[1] + b[1]] : a), nor = (n) => { const l = hypot(n[0], n[1]); return [n[0] / l, n[1] / l]; };
    for (let i = 0; i < L.length; i++) {
      const [r0, y0] = prof[i], [r1, y1] = prof[i + 1], n0 = nor(soft(L[i], L[i - 1])), n1 = nor(soft(L[i], L[i + 1])), q = this.uv((a1 - a0) * max(r0, r1), hypot(r1 - r0, y1 - y0)); let last = -1;
      for (let j = 0; j <= seg; j++) { const t = a0 + ((a1 - a0) * j) / seg, c = cos(t), s = -sin(t), u = q[0] + ((q[2] - q[0]) * j) / seg, k = this.vert([r0 * c, y0, r0 * s], [n0[0] * c, n0[1], n0[0] * s], u, q[1]); this.vert([r1 * c, y1, r1 * s], [n1[0] * c, n1[1], n1[0] * s], u, q[3]); if (j) { if (r0 > 1e-4) this.b.idx.push(last, k, k + 1); if (r1 > 1e-4) this.b.idx.push(last, k + 1, last + 1); } last = k; }
    } return this;
  }
  // a bent pipe
  tube(path, r, sides = 6) {
    let A = null, last = null, len = 0; const q = this.uv(1, TAU * r); path.forEach((p, i) => {
      const a = path[max(0, i - 1)], b = path[min(path.length - 1, i + 1)], T = _v.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize().toArray(); if (!A) A = Math.abs(T[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0]; const k = A[0] * T[0] + A[1] * T[1] + A[2] * T[2]; A = _v.set(A[0] - k * T[0], A[1] - k * T[1], A[2] - k * T[2]).normalize().toArray(); const B = [T[1] * A[2] - T[2] * A[1], T[2] * A[0] - T[0] * A[2], T[0] * A[1] - T[1] * A[0]]; // A x B = T
      if (i) len += hypot(p[0] - path[i - 1][0], p[1] - path[i - 1][1], p[2] - path[i - 1][2]); const f = len % 2, u = q[0] + (q[2] - q[0]) * (f > 1 ? 2 - f : f), ring = []; for (let j = 0; j <= sides; j++) { const t = (j / sides) * TAU, n = [A[0] * cos(t) + B[0] * sin(t), A[1] * cos(t) + B[1] * sin(t), A[2] * cos(t) + B[2] * sin(t)]; ring.push(this.vert([p[0] + n[0] * r, p[1] + n[1] * r, p[2] + n[2] * r], n, u, q[1] + ((q[3] - q[1]) * j) / sides)); }
      if (last) for (let j = 0; j < sides; j++) this.b.idx.push(last[j], last[j + 1], ring[j + 1], last[j], ring[j + 1], ring[j]); last = ring;
    }); return this;
  }
  // an outline in x and y (against the clock) as a body `d` deep; round: soft sides
  prism(pts, d, { front = true, back = true, sides = true } = {}) {
    const z = d / 2, xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]), x0 = min(...xs), x1 = max(...xs), y0 = min(...ys), y1 = max(...ys), n = pts.length;
    for (const s of [1, -1]) { if (s > 0 ? !front : !back) continue; const q = this.uv(x1 - x0, y1 - y0), I = pts.map((p) => this.vert([p[0], p[1], s * z], [0, 0, s], q[0] + (q[2] - q[0]) * (s > 0 ? (p[0] - x0) / (x1 - x0) : (x1 - p[0]) / (x1 - x0)), q[1] + ((q[3] - q[1]) * (p[1] - y0)) / (y1 - y0))); for (let i = 1; i + 1 < n; i++) if (s > 0) this.b.idx.push(I[0], I[i], I[i + 1]); else this.b.idx.push(I[0], I[i + 1], I[i]); }
    if (sides) for (let i = 0; i < n; i++) { const a = pts[i], b = pts[(i + 1) % n]; this.face([a[0], a[1], z], [a[0], a[1], -z], [b[0], b[1], -z], [b[0], b[1], z]); } return this;
  }
  disc(r, y, seg = 12) { return this.lathe([[r, y], [0, y + 0.001]], seg); }
  get tris() { return this.b.idx.length / 3; }
}

// ---------- the things. In metres, front to +z unless said otherwise ----------
const GREEN = lin(0x22382f), STEEL = [0.62, 0.64, 0.66], BLACK = [0.035, 0.036, 0.04], IRON = [0.07, 0.075, 0.08], POSTGREEN = [0.05, 0.11, 0.09];
const S = {
  trash(k) { // street bin: steel slats around a liner, a lid with a round opening
    k.at().look('dark', [0.6, 0.6, 0.6], 0.9).lathe([[0.225, 0.05], [0.225, 0.88]], 12); k.look('metal', GREEN, 0.42, 0.25).lathe([[0.24, 0], [0.24, 0.05], [0.2, 0.05]], 12);
    for (let i = 0; i < 14; i++) { const a = (i / 14) * TAU, w = 0.036; k.at(0, 0, 0, a).look('metal', GREEN, 0.42, 0.25); k.face([-w, 0.05, 0.262], [w, 0.05, 0.262], [w, 0.72, 0.262], [-w, 0.72, 0.262]).face([-w, 0.72, 0.262], [w, 0.72, 0.262], [w, 0.92, 0.3], [-w, 0.92, 0.3]); }
    k.at(); for (const y of [0.13, 0.6]) k.lathe([[0.268, y], [0.268, y + 0.035]], 14); k.lathe([[0.3, 0.9], [0.312, 0.92], [0.312, 0.95], [0.25, 1.0], [0.16, 1.025], [0.15, 0.96]], 14); k.look('dark', [0.25, 0.25, 0.25], 1).disc(0.2, 0.93, 10);
  },
  bench(k) { // front to -z
    for (let i = 0; i < 5; i++) k.at(0, 0.445 - i * 0.006, -0.25 + i * 0.098, 0, 0.06).look('wood', [0.95, 0.92, 0.88], 0.72).box(1.78, 0.032, 0.082, 'xXYzZ'); for (let i = 0; i < 4; i++) k.at(0, 0.555 + i * 0.1, 0.225 + i * 0.026, 0, 0.26).look('wood', [0.95, 0.92, 0.88], 0.72).box(1.78, 0.082, 0.03, 'xXYzZ');
    for (const x of [-0.8, 0, 0.8]) { k.at(x).look('metal', BLACK, 0.45, 0.4); k.tube([[0, 0, -0.3], [0, 0.2, -0.235], [0, 0.42, -0.27]], 0.021, 4).tube([[0, 0, 0.33], [0, 0.22, 0.21], [0, 0.44, 0.205], [0, 0.92, 0.33]], 0.021, 4).tube([[0, 0.415, -0.28], [0, 0.4, 0.2]], 0.019, 4); if (x) k.tube([[0, 0.42, -0.27], [0, 0.6, -0.29], [0, 0.655, -0.24], [0, 0.65, 0.255]], 0.019, 4); }
  },
  ubox(k) { // power cabinet on its concrete foot
    const c = [0.27, 0.32, 0.262]; k.at(0, 0.05, 0).look('conc', [0.7, 0.69, 0.66], 0.95).box(1.2, 0.1, 0.62, 'xXYzZ'); k.at(0, 0.72, 0.235).look('cabinet', [1, 1, 1], 0.55).box(1.08, 1.24, 0.01, 'Z'); k.at(0, 0.72, -0.235).look('metal', c, 0.55).box(1.08, 1.24, 0.01, 'z');
    for (const s of [-1, 1]) { const x = s * 0.54, a = [x, 0.1, s * 0.24], b = [x, 0.1, -s * 0.24], t = [x, 1.34, -s * 0.24], u = [x, 1.34, s * 0.24]; k.at().look('metal', c, 0.55).face(a, b, t, u); k.at(x + s * 0.004, 1.05, 0, (s * PI) / 2).look('vent', c, 0.55).box(0.34, 0.34, 0.002, 'Z'); } k.at(0, 1.36, 0).look('metal', c, 0.5).prism([[-0.57, -0.02], [0.57, -0.02], [0.57, 0.02], [0, 0.035], [-0.57, 0.02]], 0.56);
  },
  news(k) { // three newspaper boxes chained together
    const C = [[0.42, 0.018, 0.012], [0.013, 0.075, 0.26], [0.74, 0.42, 0.012]]; for (let i = 0; i < 3; i++) { const x = (i - 1) * 0.475, t = (i % 2) * 0.05 - 0.02; k.at(x, 0.02, 0, t).look('metal', IRON, 0.6).box(0.36, 0.04, 0.36, 'xXYzZ'); k.at(x, 0.12, 0, t).look('metal', C[i], 0.5).box(0.12, 0.18, 0.12, 'xXzZ'); k.at(x, 0.63, 0, t).look('news' + i, [1, 1, 1], 0.42).box(0.43, 0.86, 0.38, 'Z'); k.look('metal', C[i], 0.45).box(0.43, 0.86, 0.38, 'xXyz'); k.at(x, 1.06, 0, t).prism([[-0.225, 0], [0.225, 0], [0.225, 0.03], [-0.225, 0.03]], 0.41); if (i < 2) k.at(x, 1.17, -0.1, t).look('metal', [0.3, 0.31, 0.32], 0.4, 0.6).box(0.3, 0.17, 0.15, 'xXYzZ'); }
  },
  meter(k) {
    k.at().look('metal', IRON, 0.5, 0.4).lathe([[0.055, 0], [0.055, 0.02], [0.03, 0.05], [0.03, 1.08], [0.045, 1.1], [0.045, 1.14]], 7); const P = [[-0.075, 1.14], [0.075, 1.14], [0.085, 1.3]]; for (let i = 0; i <= 5; i++) { const a = (i / 5) * PI; P.push([cos(a) * 0.085, 1.33 + sin(a) * 0.085]); } P.push([-0.085, 1.3]); k.look('metal', [0.16, 0.17, 0.18], 0.4, 0.5).prism(P, 0.1); for (const s of [0, PI]) k.at(0, 1.275, 0, s).look('meter', [1, 1, 1], 0.35).face([-0.072, -0.12, 0.052], [0.072, -0.12, 0.052], [0.072, 0.12, 0.052], [-0.072, 0.12, 0.052]);
  },
  drum(k) { // the blue barrels on the beach
    const c = [0.02, 0.14, 0.42]; k.at().look('metal', c, 0.5).lathe([[0.27, 0], [0.285, 0.02], [0.285, 0.28], [0.3, 0.3], [0.285, 0.32], [0.285, 0.58], [0.3, 0.6], [0.285, 0.62], [0.285, 0.86], [0.297, 0.88], [0.275, 0.89], [0.268, 0.7]], 12); k.look('dark', [0.3, 0.3, 0.3], 1).disc(0.27, 0.7, 10);
  },
  // ---------- port and car parks ----------
  pallet(k) { S.boards(k, 0, true); },
  pallets(k) { for (let i = 0; i < 7; i++) S.boards(k, i, i === 6); },
  reel(k) { // cable on a wooden drum, standing like a wheel
    const R = 0.8; for (const s of [-1, 1]) k.at(s * 0.44, R, 0, 0, 0, PI / 2).look('wood', [0.86, 0.76, 0.6], 0.85).lathe([[0.07, -0.035], [R, -0.035], [R, 0.035], [0.07, 0.035]], 16); k.at(0, R, 0, 0, 0, PI / 2).look('dark', [0.55, 0.5, 0.45], 0.6).lathe([[0.6, -0.405], [0.6, -0.27], [0.62, -0.13], [0.6, 0], [0.62, 0.13], [0.6, 0.27], [0.6, 0.405]], 14);
  },
  cone(k) { const O = [0.8, 0.17, 0.02]; k.at(0, 0.016, 0).look('dark', [0.5, 0.5, 0.5], 0.9).box(0.38, 0.032, 0.38, 'xXYzZ'); k.at().look('metal', O, 0.6).lathe([[0.135, 0.03], [0.1, 0.27]], 9); k.look('metal', [0.9, 0.9, 0.88], 0.45).lathe([[0.1, 0.27], [0.072, 0.46]], 9); k.look('metal', O, 0.6).lathe([[0.072, 0.46], [0.028, 0.72], [0, 0.73]], 9); },
  cooler(k) { k.at(0, 0.16, 0).look('metal', [0.03, 0.17, 0.42], 0.5).box(0.56, 0.32, 0.34, 'xXzZ'); k.at(0, 0.355, 0).look('metal', [0.86, 0.86, 0.84], 0.5).box(0.6, 0.07, 0.38, 'xXYyzZ'); k.at().tube([[-0.31, 0.26, 0], [-0.33, 0.47, 0], [0.33, 0.47, 0], [0.31, 0.26, 0]], 0.012, 4); },
  trolley(k) { S.cart(k, 0, true); },
  trolleys(k) { for (let i = 0; i < 6; i++) S.cart(k, (i - 2.5) * 0.24, i === 5); },
  forklift(k) { // forks to +z
    const Y = [0.82, 0.44, 0.015], G = [0.085, 0.09, 0.095]; k.at(0, 0.56, -0.18).look('metal', Y, 0.5).box(1.08, 0.56, 1.3, 'xXYzZ'); k.at(0, 0.3, 0, PI / 2).look('metal', G, 0.55).prism([[0.42, 0.02], [0.98, 0.04], [1.08, 0.2], [1.08, 0.62], [0.96, 0.78], [0.42, 0.78]], 1.04);
    k.at(0, 1.0, -0.42).look('metal', Y, 0.5).box(0.86, 0.34, 0.74, 'xXYzZ'); k.at(0, 1.22, -0.36).look('dark', [0.6, 0.6, 0.6], 0.8).box(0.5, 0.12, 0.46, 'xXYzZ'); k.at(0, 1.5, -0.62, 0, -0.14).box(0.48, 0.52, 0.1, 'xXYzZ'); k.at().look('metal', G, 0.5, 0.3).tube([[0, 0.84, 0.36], [0, 1.2, 0.16]], 0.03, 5); k.at(0, 1.22, 0.14, 0, -0.5).look('dark', [0.5, 0.5, 0.5], 0.6).lathe([[0.17, 0], [0.18, 0.02], [0.17, 0.04], [0.13, 0.02]], 10);
    for (const s of [-1, 1]) { k.at().look('metal', G, 0.5, 0.3).tube([[s * 0.49, 0.84, 0.42], [s * 0.45, 2.1, 0.12]], 0.032, 5).tube([[s * 0.49, 1.0, -0.84], [s * 0.45, 2.1, -0.66]], 0.032, 5); k.at(s * 0.3, 1.16, 0.62).box(0.09, 2.2, 0.14, 'xXYzZ'); k.at(s * 0.25, 0.42, 0.78).look('metal', [0.25, 0.25, 0.26], 0.4, 0.7).box(0.12, 0.72, 0.045, 'xXYzZ'); k.at(s * 0.25, 0.085, 1.32).box(0.12, 0.042, 1.08, 'xXYzZ'); }
    for (let i = 0; i < 5; i++) k.at(0, 2.11, -0.62 + i * 0.18).look('metal', G, 0.5).box(0.98, 0.04, 0.07, 'xXYyzZ'); for (const s of [-1, 1]) k.at(s * 0.47, 2.11, -0.27).box(0.06, 0.05, 0.84, 'xXYyzZ'); for (const y of [0.34, 1.2, 2.2]) k.at(0, y, 0.64).box(0.62, 0.1, 0.09, 'xXYyzZ'); k.at(0, 0.56, 0.75).look('metal', G, 0.5).box(0.86, 0.09, 0.05, 'xXYzZ'); k.at(0.34, 2.13, -0.5).look('metal', [0.9, 0.3, 0.01], 0.3, 0, 0.8).lathe([[0.05, 0], [0.05, 0.1], [0, 0.13]], 7);
    for (const [x, z, R, w] of [[0.5, 0.36, 0.34, 0.24], [-0.5, 0.36, 0.34, 0.24], [0.47, -0.78, 0.27, 0.2], [-0.47, -0.78, 0.27, 0.2]]) { k.at(x, R, z, 0, 0, PI / 2).look('dark', [0.45, 0.45, 0.45], 0.9).lathe([[R * 0.55, -w / 2], [R * 0.93, -w / 2], [R, -w * 0.3], [R, w * 0.3], [R * 0.93, w / 2], [R * 0.55, w / 2]], 12); k.look('metal', [0.7, 0.68, 0.6], 0.5).lathe([[0, -w * 0.42], [R * 0.56, -w * 0.42]], 10).lathe([[R * 0.56, w * 0.42], [0, w * 0.42]], 10); }
  },
  stop(k) { k.at(0, 0.055, 0).look('conc', [0.72, 0.71, 0.67], 0.95).box(1.7, 0.11, 0.15, 'xXYzZ'); for (const x of [-0.5, 0.5]) k.at(x, 0.057, 0).look('metal', [0.7, 0.5, 0.05], 0.7).box(0.3, 0.112, 0.156, 'YzZ'); }, // at the head of a parking bay
};
// parts that several of them share
Object.defineProperties(S, { boards: { value: (k, i, top) => { const y = i * 0.144, c = [[0.8, 0.62, 0.4], [0.62, 0.5, 0.35], [0.72, 0.55, 0.36]][i % 3], o = (((i * 7) % 5) - 2) * 0.008; for (const z of [-0.35, 0, 0.35]) { k.at(o, y + 0.076, z).look('conc', c, 0.9).box(1.2, 0.09, 0.09, 'xXzZ'); k.at(o, y + 0.014, z).box(1.2, 0.024, 0.1, 'xXzZ'); } if (top) for (let j = 0; j < 5; j++) k.at(o - 0.52 + j * 0.26, y + 0.133, 0).look('conc', c, 0.9).box(0.15, 0.022, 0.8, 'xXYzZ'); else k.at(o, y + 0.133, 0).box(1.2, 0.022, 0.8, 'xXzZ'); } },
  cart: { value: (k, z, last) => { // a shopping trolley pushed to +z; in a row only the last one shows its front
    const W = 0.25, P = (x, y, d) => [x, y, z + d], A = [P(-W, 0.55, -0.32), P(W, 0.55, -0.32), P(W * 0.86, 0.62, 0.42), P(-W * 0.86, 0.62, 0.42)], B = [P(-W * 1.08, 0.97, -0.4), P(W * 1.08, 0.97, -0.4), P(W * 0.9, 0.93, 0.46), P(-W * 0.9, 0.93, 0.46)], C = [0.75, 0.77, 0.79]; k.at().look('perf', C, 0.35, 0.8); const both = (a, b, c, d) => k.face(a, b, c, d).face(b, a, d, c); both(A[0], A[3], B[3], B[0]); both(A[2], A[1], B[1], B[2]); both(A[1], A[0], B[0], B[1]); if (last) both(A[3], A[2], B[2], B[3]); both(A[0], A[1], A[2], A[3]);
    k.look('metal', C, 0.3, 0.85).tube([P(-W, 0.13, -0.36), P(-W, 0.5, -0.34), P(-W * 1.05, 1.02, -0.5)], 0.013, 4).tube([P(W, 0.13, -0.36), P(W, 0.5, -0.34), P(W * 1.05, 1.02, -0.5)], 0.013, 4).tube([P(-W, 0.17, -0.36), P(-W * 0.8, 0.17, 0.4)], 0.013, 4).tube([P(W, 0.17, -0.36), P(W * 0.8, 0.17, 0.4)], 0.013, 4); k.look('metal', [0.6, 0.05, 0.03], 0.5).tube([P(-W * 1.1, 1.03, -0.51), P(W * 1.1, 1.03, -0.51)], 0.02, 5); for (const [x, d] of [[-W, -0.36], [W, -0.36], [-W * 0.8, 0.38], [W * 0.8, 0.38]]) k.at(x, 0.065, z + d).look('dark', [0.6, 0.6, 0.6], 0.8).box(0.03, 0.13, 0.13, 'xXzZ'); k.at();
  } } });
// things that never move; they get a place in the world first (k.place)
const F = {
  mail(k) {
    const c = [0.012, 0.05, 0.2], P = [[-0.27, 0.2], [0.27, 0.2]]; for (let i = 0; i <= 8; i++) { const a = (i / 8) * PI; P.push([cos(a) * 0.27, 0.95 + sin(a) * 0.27]); } k.at(0, 0, 0, PI / 2).look('metal', c, 0.4).prism(P, 0.56); for (const [x, z] of [[-0.24, -0.23], [0.24, -0.23], [-0.24, 0.23], [0.24, 0.23]]) k.at(x, 0.1, z).box(0.05, 0.2, 0.05, 'xXzZ'); k.at(0, 0.62, 0.272).look('mail', [1, 1, 1], 0.4).box(0.54, 0.54, 0.002, 'Z'); k.at(0, 1.07, 0.262, 0, -0.45).look('metal', [0.35, 0.36, 0.38], 0.35, 0.6).box(0.4, 0.13, 0.03, 'xXYyZ');
  },
  pay(k) {
    k.at(0, 0.03, 0).look('conc', [0.6, 0.59, 0.57], 0.95).box(0.42, 0.06, 0.36, 'xXYzZ'); k.at(0, 0.8, 0).look('metal', [0.028, 0.042, 0.055], 0.42, 0.2).box(0.34, 1.5, 0.26, 'xXz'); k.at(0, 0.44, 0).box(0.34, 0.76, 0.26, 'Z'); k.at(0, 1.185, 0.13).look('pay', [1, 1, 1], 0.35, 0, 0.25).box(0.34, 0.73, 0.002, 'Z'); k.at(0, 1.6, 0, 0, 0.35).look('metal', [0.02, 0.03, 0.06], 0.16).box(0.4, 0.03, 0.34, 'xXyYzZ');
  },
  rack(k, n, r) { // hoops in a row along x, a bicycle or two at each
    for (let i = 0; i < n; i++) {
      const x = (i - (n - 1) / 2) * 1.95, P = [[x - 0.4, 0, 0]]; for (let j = 0; j <= 6; j++) { const a = PI - (j / 6) * PI; P.push([x + cos(a) * 0.4 * (Math.abs(cos(a)) > 0.99 ? 1 : 0.98), 0.62 + sin(a) * 0.23, 0]); } P.push([x + 0.4, 0, 0]); k.at().look('metal', STEEL, 0.34, 0.85).tube(P, 0.024, 5); for (const s of [-1, 1]) if (r() < 0.62) F.bike(k, x + r.range(-0.12, 0.12), s * 0.13, r() < 0.5 ? 0 : PI, s * 0.06, r);
    }
  },
  bike(k, x, z, yaw, lean, r) {
    const C = [[0.42, 0.02, 0.015], [0.02, 0.28, 0.3], [0.62, 0.58, 0.46], [0.02, 0.1, 0.32], [0.6, 0.22, 0.3], [0.03, 0.03, 0.035], [0.5, 0.42, 0.05]], c = C[floor(r() * C.length)], go = () => k.at(x, 0, z, yaw, 0, 0).look('metal', c, 0.32), l = yaw ? -lean : lean, q = (a, b, d = 0) => [a, b, d + b * l], R = 0.33; go();
    const hub = [-0.53, R], fro = [0.55, R], bb = [-0.07, 0.27], seat = [-0.2, 0.76], head = [0.36, 0.84], neck = [0.4, 0.66]; for (const [a, b, t] of [[bb, seat, 0.017], [bb, neck, 0.019], [[-0.17, 0.66], head, 0.016], [hub, bb, 0.012], [hub, [-0.17, 0.66], 0.011], [head, neck, 0.02]]) k.tube([q(...a), q(...b)], t, 4); k.tube([q(...neck), q(0.43, 0.6), q(...fro)], 0.014, 4);
    k.look('metal', STEEL, 0.25, 0.9).tube([q(...head), q(0.33, 0.99)], 0.013, 4); for (const s of [-1, 1]) k.tube([q(0.33, 0.99), q(0.36, 1.03, s * 0.12), q(0.16, 1.01, s * 0.3)], 0.011, 4); k.look('metal', [0.05, 0.03, 0.02], 0.7).at(x, 0, z, yaw).tube([q(-0.36, 0.84), q(-0.2, 0.85), q(-0.06, 0.83)], 0.05, 5);
    for (const h of [hub, fro]) for (const s of [1, -1]) { const e = s * 0.018, a = q(h[0] - s * R, 0, e), b = q(h[0] + s * R, 0, e), t = q(h[0] + s * R, 2 * R, e), u = q(h[0] - s * R, 2 * R, e); k.look('wheel', [1, 1, 1], 0.5).face(a, b, t, u); }
    for (const h of [hub, fro]) k.at(x + h[0] * cos(yaw), R, z - h[0] * sin(yaw) + R * lean, yaw, PI / 2).look('dark', [0.35, 0.35, 0.35], 0.85).lathe([[R, -0.018], [R, 0.018]], 12);
  },
  planter(k, round, col) {
    if (round) { k.at().look('conc', col, 0.9).lathe([[0.36, 0], [0.4, 0.05], [0.56, 0.44], [0.6, 0.47], [0.6, 0.56], [0.53, 0.56], [0.52, 0.48]], 12); k.look('conc', [0.07, 0.05, 0.035], 1).disc(0.525, 0.49, 10); }
    else { k.at(0, 0.28, 0).look('conc', col, 0.9).box(1.5, 0.56, 0.62, 'xXzZ'); for (const [x, z, a, b] of [[0, 0.275, 1.5, 0.07], [0, -0.275, 1.5, 0.07], [0.715, 0, 0.07, 0.48], [-0.715, 0, 0.07, 0.48]]) k.at(x, 0.545, z).box(a, 0.03, b, 'Y'); k.at(0, 0.48, 0).look('conc', [0.07, 0.05, 0.035], 1).box(1.4, 0.02, 0.5, 'Y'); }
  },
  shelter(k, ad) { // bus stop, 4 m long
    const W = [0.72, 0.74, 0.74]; for (const [x, z, h] of [[-1.92, -0.62, 2.36], [1.92, -0.62, 2.36], [-1.92, 0.3, 2.5], [0, -0.62, 2.36]]) k.at(x, h / 2, z).look('metal', IRON, 0.4, 0.5).box(0.07, h, 0.07, 'xXzZ');
    const A = [], n = 5; for (let i = 0; i <= n; i++) { const t = i / n; A.push([-0.86 + 1.78 * t, 2.36 + 0.2 * sin(t * 2.2)]); } for (let i = 0; i < n; i++) { const [z0, y0] = A[i], [z1, y1] = A[i + 1]; k.at().look('metal', W, 0.45).face([-2.15, y1 + 0.05, z1], [2.15, y1 + 0.05, z1], [2.15, y0 + 0.05, z0], [-2.15, y0 + 0.05, z0]); k.look('metal', [0.5, 0.52, 0.52], 0.6, 0, 0.22).face([-2.15, y0, z0], [2.15, y0, z0], [2.15, y1, z1], [-2.15, y1, z1]); for (const s of [-1, 1]) { const x = s * 2.15, p = [[x, y0, z0], [x, y1, z1], [x, y1 + 0.05, z1], [x, y0 + 0.05, z0]]; k.look('metal', POSTGREEN, 0.5); if (s < 0) k.face(...p); else k.face(p[1], p[0], p[3], p[2]); } }
    for (const [z, y, s] of [[A[n][0], A[n][1], 1], [A[0][0], A[0][1], -1]]) k.at(0, y + 0.02, z + s * 0.01).look('metal', POSTGREEN, 0.45).box(4.32, 0.11, 0.03, 'xXyYzZ');
    for (const s of [-1, 1]) for (const f of [0, PI]) k.at(s * 0.96, 1.22, -0.62, f).look('perf', [0.4, 0.42, 0.42], 0.45, 0.5).box(1.84, 1.62, 0.01, 'Z'); for (const y of [0.4, 2.04]) k.at(0, y, -0.62).look('metal', IRON, 0.4, 0.5).box(3.8, 0.05, 0.05, 'yYzZ');
    for (let i = 0; i < 3; i++) k.at(-0.5, 0.46, -0.44 + i * 0.13).look('wood', [0.9, 0.86, 0.8], 0.7).box(2.3, 0.035, 0.11, 'xXYzZ'); for (const x of [-1.5, 0.5]) k.at(x, 0.22, -0.31).look('metal', IRON, 0.4, 0.5).box(0.05, 0.44, 0.34, 'xXzZ');
    k.at(1.92, 1.16, -0.16).look('metal', IRON, 0.4, 0.5).box(0.16, 1.98, 1.24); for (const s of [-1, 1]) k.at(1.92 + s * 0.082, 1.2, -0.16, (s * PI) / 2).look('ad' + ((ad + (s > 0 ? 1 : 0)) % 3), [1, 1, 1], 0.2, 0, 0.75).box(1.12, 1.66, 0.002, 'Z');
    F.post(k, -2.55, 0.62, 2.95); for (const f of [0, PI]) k.at(-2.55, 2.5, 0.62, PI / 2 + f).look('bus', [1, 1, 1], 0.4).box(0.48, 0.8, 0.036, 'Z');
  },
  post(k, x, z, h) { k.at(x, 0, z).look('metal', STEEL, 0.45, 0.7).lathe([[0.03, 0], [0.03, h], [0, h + 0.01]], 6); },
  plate(k, x, y, z, yaw, w, h, cell, both) { // a sheet of metal in front of its pole, or one that can be read from both sides
    if (both) { for (const f of [0, PI]) k.at(x, y, z, yaw + f).look(cell, [1, 1, 1], 0.4).box(w, h, 0.012, 'Z'); return; } k.at(x + sin(yaw) * 0.037, y, z + cos(yaw) * 0.037, yaw).look(cell, [1, 1, 1], 0.4).box(w, h, 0.006, 'Z').look('metal', [0.5, 0.51, 0.52], 0.45, 0.6);
    if (cell === 'stop') { const P = []; for (let i = 0; i < 8; i++) { const a = PI / 8 + (i * PI) / 4; P.push([cos(a) * w * 0.538, sin(a) * w * 0.538]); } k.prism(P, 0.004, { front: false, sides: false }); } else k.box(w, h, 0.004, 'z');
  },
  // names of the two streets; ox, oz: how far the boards stand off the pole
  names(k, x, y, z, a, b, ox = 0, oz = 0) { F.plate(k, x, y, z + oz, PI / 2, 1.06, 0.166, STREET_NAMES[a], true); F.plate(k, x + ox, y + 0.18, z, 0, 1.06, 0.166, STREET_NAMES[b], true); },
  kiosk(k, n) { // a stand with a counter, a board and an awning, 2.6 m wide
    const c = n ? [0.72, 0.13, 0.22] : [0.02, 0.16, 0.12], d = n ? [0.84, 0.8, 0.72] : [0.86, 0.68, 0.32]; k.at(0, 0.03, 0.2).look('conc', [0.72, 0.68, 0.6], 0.95).box(3.7, 0.06, 3.4, 'xXYzZ');
    for (let i = 0; i < 10; i++) k.at(-1.17 + i * 0.26, 0.56, 0.86).look('wood', i % 2 ? d : [d[0] * 0.92, d[1] * 0.92, d[2] * 0.92], 0.7).box(0.254, 1, 0.04, 'Z'); for (const s of [-1, 1]) { k.at(s * 1.3, 0.56, 0, (s * PI) / 2).look('metal', c, 0.6).box(1.72, 1, 0.04, 'Z'); k.at(s * 1.27, 1.72, -0.45, (s * PI) / 2).box(0.8, 1.32, 0.05, 'zZ'); k.at(s * 1.26, 1.2, 0.82).box(0.08, 2.36, 0.08, 'xXzZ'); }
    k.at(0, 1.23, -0.86).look('metal', c, 0.6).box(2.6, 2.34, 0.05, 'zZ'); k.at(0, 1.09, 0.72).look('wood', [0.8, 0.74, 0.66], 0.45).box(2.76, 0.05, 0.62, 'xXyYzZ'); for (const x of [-0.8, 0, 0.8]) k.at(x, 1.72, -0.82).look('shelf', [1, 1, 1], 0.5, 0, 0.5).box(0.76, 0.95, 0.03, 'Z');
    k.at(0, 2.42, 0.02).look('metal', [0.8, 0.79, 0.75], 0.6, 0, 0.25).box(2.8, 0.1, 1.94, 'xXyYzZ'); k.at(0, 2.68, 0.98).look('kiosk' + n, [1, 1, 1], 0.45, 0, 0.55).box(2.8, 0.42, 0.06, 'Z'); k.look('metal', c, 0.6).box(2.8, 0.42, 0.06, 'xXYz');
    for (let i = 0; i < 9; i++) { const x = -1.4 + i * 0.3111, w = 0.3111, col = i % 2 ? c : [0.82, 0.8, 0.74]; k.at().look('metal', col, 0.9); k.face([x, 2.08, 1.75], [x + w, 2.08, 1.75], [x + w, 2.44, 0.98], [x, 2.44, 0.98]).face([x + w, 2.075, 1.75], [x, 2.075, 1.75], [x, 2.435, 0.98], [x + w, 2.435, 0.98]).face([x, 1.92, 1.755], [x + w, 1.92, 1.755], [x + w, 2.08, 1.755], [x, 2.08, 1.755]).face([x + w, 1.92, 1.75], [x, 1.92, 1.75], [x, 2.08, 1.75], [x + w, 2.08, 1.75]); }
    if (!n) for (let i = 0; i < 4; i++) { k.at(-0.93 + i * 0.62, 0.72, 1.06, 0, 0.5).look('wood', [0.75, 0.62, 0.45], 0.8).box(0.56, 0.12, 0.38, 'xXzZ'); k.look('fruit', [[1, 1, 1], [0.9, 0.95, 0.5], [1, 0.75, 0.6], [0.7, 1, 0.55]][i], 0.45).box(0.53, 0.11, 0.35, 'Y'); } k.at(1, 1.29, 0.8, -0.2, -0.12).look('menu', [1, 1, 1], 0.5, 0, 0.3).box(0.26, 0.62, 0.02, 'zZ');
    for (const x of [-1.9, 1.95]) { k.at(x, 0.06, 1.55).look('metal', STEEL, 0.4, 0.8).lathe([[0.17, 0], [0.17, 0.015], [0.022, 0.03], [0.022, 0.6]], 8); k.look('metal', c, 0.5).lathe([[0.02, 0.6], [0.17, 0.62], [0.17, 0.66], [0, 0.67]], 10); }
  },
  bollard(k) { k.at().look('conc', [0.75, 0.72, 0.66], 0.9).lathe([[0.13, 0], [0.11, 0.05], [0.11, 0.74], [0.085, 0.82], [0, 0.85]], 9); },
  closed(k, sign) { // road closed: three striped boards on a frame
    for (const x of [-1.05, 1.05]) { k.at(x, 0.75, 0).look('metal', STEEL, 0.5, 0.5).box(0.05, 1.5, 0.05, 'xXYzZ'); k.at(x, 0.04, 0).box(0.06, 0.06, 1.2, 'xXYzZ'); } for (const y of [0.55, 0.95, 1.35]) for (const f of [0, PI]) for (const s of [-1, 1]) k.at(0, y, 0, f).look(f ? 'stripe1' : 'stripe0', [1, 1, 1], 0.5).face([min(0, s) * 1.3, -0.11, 0.035], [max(0, s) * 1.3, -0.11, 0.035], [max(0, s) * 1.3, 0.11, 0.035], [min(0, s) * 1.3, 0.11, 0.035]); if (sign) { for (const x of [-0.6, 0.6]) k.at(x, 1.7, -0.02).look('metal', STEEL, 0.5, 0.5).box(0.04, 0.6, 0.03, 'xXYzZ'); F.plate(k, 0, 1.76, -0.02, 0, 1.6, 0.48, 'closed', false); }
  },
};

// (only the forklift gets coarser versions for far away: every version in the picture is a draw call of its own)
export function streetModels(mat) { const M = {}; for (const [name, f] of Object.entries(S)) { const k = new Kit(name.length * 7 + 3); f(k); const geo = k.b.build(); geo.userData.oneLod = hwLean() || name !== 'forklift'; M[name] = { parts: [{ geo, mat }], size: geo.boundingBox.getSize(new THREE.Vector3()), col: name === 'meter' ? 0.1 : name === 'stop' ? 0 : 0.5 }; } return M; }

// ---------- where everything goes ----------
export function furnish(city, P, props, world, rich) {
  const r = rng(6021), cells = new Map(), busy = new Map(), bodies = [], key = (x, z) => floor(x / 4) * 8192 + floor(z / 4), mark = (x, z, q) => { const k = key(x, z); if (!busy.has(k)) busy.set(k, []); busy.get(k).push([x, z, q]); };
  const free = (x, z, q) => { const i = floor(x / 4), j = floor(z / 4); for (let a = i - 1; a <= i + 1; a++) for (let b = j - 1; b <= j + 1; b++) for (const o of busy.get(a * 8192 + b) || []) if (hypot(o[0] - x, o[1] - z) < o[2] + q) return false; return true; };
  for (const l of props.lamps) mark(l.x, l.z, 0.35); for (const p of P.palms) mark(p.x, p.z, p.kind === 'oak' || p.kind === 'flame' ? 0.6 : 0.4); for (const s of props.signals) mark(s.x, s.z, 0.35); for (const e of props.inst.values()) for (const [x, y, z] of e.list) if (y < 1) mark(x, z, e.type === 'cafe' ? 1.1 : e.type === 'bench' ? 1 : 0.5);
  const kit = (x, z) => { const k = floor((x - MAP.x0) / 560) * 64 + floor((z - MAP.z0) / 560); let q = cells.get(k); if (!q) cells.set(k, (q = new Kit(k + 9))); return q; }, put = (name, x, y, z, yaw, ...a) => { const k = kit(x, z).place(x, y, z, yaw); F[name](k, ...a); return k; };
  const solid = (x, y, z, yaw, lx, lz, hx, hy, hz) => { const c = cos(yaw), s = sin(yaw); bodies.push({ x: x + lx * c + lz * s, y: y + hy, z: z - lx * s + lz * c, hx, hy, hz, yaw, kind: 'prop' }); }, stick = (x, y, z, h, q = 0.045) => bodies.push({ x, y: y + h / 2, z, hx: q, hy: h / 2, hz: q, kind: 'pole', cyl: true }), Y = 0.15;

  // corners: stop signs where there are no lights, street names everywhere
  for (const n of city.nodes) {
    const i = city.xr.indexOf(n.xr), j = city.zr.indexOf(n.zr), C = [[-1, -1, PI, j > 0], [1, 1, 0, j < city.zr.length - 1], [1, -1, PI / 2, i < city.xr.length - 1], [-1, 1, -PI / 2, i > 0]]; // side of x and z, where the sign looks, is there a road?
    C.forEach(([sx, sz, yaw, road], q) => {
      if (!road) return; const x = n.x + sx * (n.hx + 1.6), z = n.z + sz * (n.hz + 1.6); if (x > MAP.promenadeX0 + 6) return; if (n.signal) { if (q < 2) { const k = kit(x, z).place(x, Y, z, 0); F.names(k, 0, 3.3, 0, n.xr.name, n.zr.name, sx * 0.67, sz * 0.67); } return; }
      const k = kit(x, z).place(x, Y, z, 0); F.post(k, 0, 0, q < 2 ? 2.98 : 2.85); F.plate(k, 0, 2.42, 0, yaw, 0.76, 0.76, 'stop', false); if (q < 2) F.names(k, 0, 3.06, 0, n.xr.name, n.zr.name); stick(x, Y, z, 2.9); mark(x, z, 0.35);
    });
  }
  // along the kerbs
  for (const b of city.blocks) for (const [x0, z0, x1, z1, nx, nz, rd] of [[b.x0, b.z0, b.x1, b.z0, 0, -1, b.roads.n], [b.x1, b.z0, b.x1, b.z1, 1, 0, b.roads.e], [b.x1, b.z1, b.x0, b.z1, 0, 1, b.roads.s], [b.x0, b.z1, b.x0, b.z0, -1, 0, b.roads.w]]) {
    const L = hypot(x1 - x0, z1 - z0), ux = (x1 - x0) / L, uz = (z1 - z0) / L, yaw = Math.atan2(nx, nz), D = b.district, town = D !== 'residential' && D !== 'park', beach = D === 'deco' || D === 'collins', T = rd.type, at = (s, d) => [x0 + ux * s - nx * d, z0 + uz * s - nz * d]; if (L < 40) continue;
    // looks for a free stretch: from s0 to s1, d from the kerb, half as long as `half`, needs q around it
    const spot = (s0, s1, d, half, q, tries = 7) => { for (let i = 0; i < tries; i++) { const s = r.range(s0, s1); let ok = true; for (let a = -half; ok && a <= half + 0.01; a += max(0.6, half / 2)) ok = free(...at(s + a, d), q); if (ok) { for (let a = -half; a <= half + 0.01; a += max(0.6, half / 2)) mark(...at(s + a, d), q); return s; } } return -1; };
    if (T !== 'street' && r() < (T === 'drive' ? 0.3 : 0.36)) { const s = spot(16, L - 16, 1.3, 2.5, 0.5, 14); if (s > 0) { const [x, z] = at(s, 1.3); put('shelter', x, Y, z, yaw, r.int(0, 2)); solid(x, Y, z, yaw, 0, -0.62, 1.95, 1.1, 0.05); solid(x, Y, z, yaw, 1.92, -0.16, 0.09, 1.1, 0.62); solid(x, Y, z, yaw, -0.5, -0.31, 1.15, 0.23, 0.18); stick(...[x - cos(yaw) * 2.55 + sin(yaw) * 0.62, Y, z + sin(yaw) * 2.55 + cos(yaw) * 0.62], 2.9); } }
    if (town && r() < 0.4) { const s = spot(7, 17, 0.72, 0.7, 0.35); if (s > 0) props.add('news', ...((p) => [p[0], Y, p[1]])(at(s, 0.72)), yaw + PI); } // the papers look at the people on the pavement
    if (town && r() < 0.15) { const s = spot(7, 20, 0.7, 0.2, 0.45); if (s > 0) { const [x, z] = at(s, 0.7); put('mail', x, Y, z, yaw); solid(x, Y, z, yaw, 0, 0, 0.29, 0.6, 0.28); } }
    if (T !== 'avenue' && town && D !== 'havana' && r() < 0.5) { const s = spot(18, L - 18, 0.5, 0.1, 0.4); if (s > 0) { const [x, z] = at(s, 0.5); put('pay', x, Y, z, yaw + PI); solid(x, Y, z, yaw, 0, 0, 0.17, 0.8, 0.13); } }
    if (rich && T === 'street' && (D === 'havana' || (D === 'midtown' && r() < 0.35))) for (let s = 14.5; s < L - 13; s += 6.2) { const [x, z] = at(s, 0.42); if (free(x, z, 0.3)) { props.add('meter', x, Y, z, yaw + PI); mark(x, z, 0.3); } }
    if (rich && (town || D === 'park') && r() < 0.2) { const n = r.int(2, 3), s = spot(12, L - 12, 0.85, (n - 1) * 0.98 + 0.9, 0.35, 10); if (s > 0) { const [x, z] = at(s, 0.85); put('rack', x, Y, z, yaw, n, r); for (let i = 0; i < n; i++) solid(x, Y, z, yaw, (i - (n - 1) / 2) * 1.95, 0, 0.42, 0.42, 0.03); } }
    if (town && D !== 'havana') for (let i = r.int(0, beach ? 3 : 2); i > 0; i--) { const s = spot(9, L - 9, 0.8, 0.45, 0.4, 4); if (s < 0) continue; const [x, z] = at(s, 0.8), round = beach || r() < 0.4; put('planter', x, Y, z, yaw, round, beach ? [0.8, 0.76, 0.68] : [0.62, 0.61, 0.58]); if (round) bodies.push({ x, y: Y + 0.28, z, hx: 0.56, hy: 0.28, hz: 0.56, kind: 'prop', cyl: true }); else solid(x, Y, z, yaw, 0, 0, 0.75, 0.28, 0.31);
      const v = r(), ps = round ? [[0, 0]] : [[-0.45, 0], [0.05, 0.05], [0.48, -0.03]]; for (const [a, c] of ps) { const px = x + a * cos(yaw) + c * sin(yaw), pz = z - a * sin(yaw) + c * cos(yaw); props.field.add(v < 0.42 ? 'spiky' : v < 0.75 ? 'flower' : 'fern', px, Y + 0.44, pz, { yaw: r() * 6.28, size: (v < 0.42 ? 1.15 : v < 0.75 ? 0.62 : 1.2) * (round ? 1.1 : 0.85), tint: r(), variant: v < 0.42 || v >= 0.75 ? 0 : r.int(0, 2) }); if (round) for (let q = 0; q < 3; q++) { const e = r() * 6.28; props.field.add('mat', px + cos(e) * 0.36, Y + 0.45, pz + sin(e) * 0.36, { yaw: e, size: 0.5, tint: r() }); } } }
    if (r() < (D === 'residential' ? 0.3 : 0.62)) { const s = spot(20, L - 14, 0.5, 0.05, 0.3); if (s > 0) { const [x, z] = at(s, 0.5), k = kit(x, z).place(x, Y, z, Math.atan2(nz, -nx)); F.post(k, 0, 0, 2.75); F.plate(k, 0, 2.38, 0, 0, 0.5, 0.67, T === 'avenue' ? (r() < 0.6 ? 'speed' : 'nopark') : r() < 0.65 ? 'twohour' : 'nopark', false); stick(x, Y, z, 2.7); } }
  }
  // the promenade: kiosks, the ways to the beach
  for (const [i, z0] of [-640, -400, -160, 200, 440, 680].entries()) for (let q = 0; q < 24; q++) { const z = z0 + (q % 2 ? 1 : -1) * q * 0.9, x = 414.9; if (![-1.4, 0, 1.4].every((a) => free(x, z + a, 0.9) && free(x + 0.9, z + a, 0.7))) continue; put('kiosk', x, Y, z, -PI / 2, i % 2); solid(x, Y, z, -PI / 2, 0, 0, 1.33, 1.25, 0.87); mark(x, z, 2.2); if (world.lawns) world.lawns.cover(x - 1.95, z - 1.9, x + 1.55, z + 1.9); break; }
  for (const [name, x, z, yaw, n] of P.stills || []) { put(name, x, 0.19, z, yaw, n); solid(x, 0.19, z, yaw, 0, 0, 1.33, 1.25, 0.87); mark(x, z, 2.2); } // drinks stands on car parks
  for (let z = -800; z <= 780; z += 120) { for (const s of [-1.15, 0, 1.15]) { put('bollard', 429.2, Y, z + s, 0); stick(429.2, Y, z + s, 0.85, 0.11); } const k = kit(428.6, z).place(428.6, Y, z - 2.3, 0); F.post(k, 0, 0, 2.45); F.plate(k, 0, 2.15, 0, -PI / 2, 0.98, 0.59, 'access', false); stick(428.6, Y, z - 2.3, 2.4); if (rich && r() < 0.6) { const n = 3, zz = z + 7 + r() * 3; if (free(413.7, zz, 1) && free(413.7, zz - 2, 1) && free(413.7, zz + 2, 1)) { put('rack', 413.7, Y, zz, PI / 2, n, r); for (let i = 0; i < n; i++) solid(413.7, Y, zz, PI / 2, (i - 1) * 1.95, 0, 0.42, 0.42, 0.03); } } }
  for (const t of (world.beach && world.beach.towers) || []) for (const s of [-1, 1]) { const x = t.x - 3.2 + r() * 2, z = t.z + s * (5 + r() * 9); props.add('drum', x, bed(x, z) - 0.05, z, r() * 6); }
  // the long bridge is closed
  for (let i = 0; i < 6; i++) { const z = BRIDGE.az - 8.1 + i * 3.24; put('closed', -795.6, Y, z, PI / 2, i === 1 || i === 4); solid(-795.6, Y, z, PI / 2, 0, 0, 1.3, 0.75, 0.04); props.add('barrier', -797.4, Y, z, PI / 2); }
  props.still = { kits: [...cells.values()], bodies };
}
export function stillMeshes(still, mat) { return still.kits.map((k) => { const m = new THREE.Mesh(k.b.build(), mat); m.castShadow = m.receiveShadow = true; m.matrixAutoUpdate = false; m.updateMatrix(); m.userData.key = 'street'; m.name = 'street'; m.hwFar = 520; return m; }); }
