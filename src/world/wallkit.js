import * as THREE from 'three';
import { GB } from './geom.js';
import { ST, FASCIA, rgb24, matPack, winPack } from './facade.js';

// Tools the building modules share: a frame for each side of a building, a writer for facade rectangles, and the sign mesh.
export const BASE = 0.15; // ground level of the lots (top of the kerb)
const FAC = { aFac: 4, aFac2: 4, aFac3: 4 };

// One side of an upright box. P(a, d): a metres along the side (left to right as seen from outside), d metres into the building.
const SIDE = { s: [1, 0, 0, 1, 0], e: [0, -1, 1, 0, Math.PI / 2], n: [-1, 0, 0, -1, Math.PI], w: [0, 1, -1, 0, -Math.PI / 2] };
export function sideFrame(x0, z0, x1, z1, side) {
  const [tx, tz, nx, nz, yaw] = SIDE[side], ox = side === 's' || side === 'w' ? x0 : x1, oz = side === 's' || side === 'e' ? z1 : z0;
  return { side, w: tx ? x1 - x0 : z1 - z0, dep: tx ? z1 - z0 : x1 - x0, tx, tz, nx, nz, yaw, P: (a, d) => [ox + tx * a - nx * d, oz + tz * a - nz * d] };
}
export const NEXT = { s: 'e', e: 'n', n: 'w', w: 's' }, BACK = { s: 'n', e: 'w', n: 's', w: 'e' };

// writes rectangles for the facade material
export class Skin {
  constructor(cb) { this.cb = cb; }
  at(F, a, d) { const p = F.P(a, d); return this.cb.get(p[0], p[1], 'facade', FAC); }
  put(u, A, B, C) { u.set('aFac', A); u.set('aFac2', B); u.set('aFac3', C); return u; }
  quad(F, a0, a1, d, y0, y1, A, B, C, u0 = 0) { const u = this.put(this.at(F, (a0 + a1) / 2, d), A, B, C), p = F.P(a0, d), q = F.P(a1, d); u.wall(p[0], p[1], q[0], q[1], y0, y1, u0); }
  // o: st, H floor height, bay, gT top of the ground floor, top of the window rows, col, trim, seed, win, bH building height, and everything matPack takes
  wallAttr(o, len) { const n = Math.max(1, Math.round(len / (o.bay || 4))); return [[o.H || 3.3, len / n, o.gT ?? 4.45, o.st ?? ST.WIN], [rgb24(o.col), rgb24(o.trim || [0.9, 0.89, 0.86]), o.seed || 0, matPack(o)], [o.top ?? 0, len, o.win ?? winPack(0.22, 0.3, 0.84, 2, 1), o.bH ?? 10]]; }
  wall(F, a0, a1, y0, y1, o) { if (a1 - a0 < 0.05 || y1 - y0 < 0.02) return; this.quad(F, a0, a1, o.d || 0, y0, y1, ...this.wallAttr(o, a1 - a0)); }
  // rounded corner: a quarter circle of radius R that starts at along = a (turning away from the viewer to the right for dir = 1); one bay wide
  corner(cx, cz, R, ang0, y0, y1, o, seg = 6) {
    const len = (Math.PI / 2) * R, [A, B, C] = this.wallAttr({ ...o, bay: len }, len), u = this.put(this.cb.get(cx, cz, 'facade', FAC), A, B, C); let i0 = -1;
    for (let i = 0; i <= seg; i++) { const t = ang0 - (i / seg) * (Math.PI / 2), nx = Math.cos(t), nz = Math.sin(t), x = cx + nx * R, z = cz + nz * R, s = (len * i) / seg; const k = u.vert(x, y0, z, nx, 0, nz, s, y0); u.vert(x, y1, z, nx, 0, nz, s, y1); if (i) u.idx.push(i0, k, k + 1, i0, k + 1, i0 + 1); i0 = k; }
  }
  // plain or tiled surfaces. pat: FASCIA.*, col, col2, wall (surface for paint), st: ST.SHUTTER for a roller door
  fasc(o) { return [[0, 0, 0, o.st === ST.SHUTTER ? ST.SHUTTER : ST.FASCIA], [rgb24(o.col), rgb24(o.col2 || o.col), o.seed || 0, matPack({ wall: o.wall || 0, glass: o.pat ?? FASCIA.paint, age: o.age ?? 3, sky: 0 })], [0, 0, 0, 0]]; }
  panel(F, a0, a1, d, y0, y1, o) { if (a1 - a0 < 0.02 || y1 - y0 < 0.02) return; this.quad(F, a0, a1, d, y0, y1, ...this.fasc(o), a0); }
  // across the wall: from depth d0 to d1 at a; d1 > d0 looks to the right, d1 < d0 to the left
  cross(F, a, d0, d1, y0, y1, o) { const u = this.put(this.at(F, a, d0), ...this.fasc(o)), p = F.P(a, d0), q = F.P(a, d1); u.wall(p[0], p[1], q[0], q[1], y0, y1, Math.min(d0, d1)); }
  flat(F, a0, a1, d0, d1, y, o, down = false) { const u = this.put(this.at(F, (a0 + a1) / 2, d0), ...this.fasc(o)), p = F.P(a0, d0), q = F.P(a1, d1); u.hrect(Math.min(p[0], q[0]), Math.min(p[1], q[1]), Math.max(p[0], q[0]), Math.max(p[1], q[1]), y, null, down); }
  // a box that sticks out of the wall: d0 (outer face) to d1, without its back
  slab(F, a0, a1, d0, d1, y0, y1, o, ends = true) { this.panel(F, a0, a1, d0, y0, y1, o); this.flat(F, a0, a1, d0, d1, y1, o); this.flat(F, a0, a1, d0, d1, y0, o, true); if (ends) { this.cross(F, a1, d0, d1, y0, y1, o); this.cross(F, a0, d1, d0, y0, y1, o); } }
  // shop glass. o: unitW, xo, frame, blind, room 0-7, card 0-7, seed, hour (closing time, 0 = open all night), kind 0 window 1 door 2 double door 3 bare pane
  glass(F, a0, a1, d, yB, yT, o) { this.quad(F, a0, a1, d, o.kind === 1 || o.kind === 2 ? BASE : yB, yT, [o.unitW, o.xo, yT, ST.SHOP], [rgb24(o.frame), rgb24(o.blind || [0.55, 0.56, 0.57]), o.seed, matPack({ wall: o.room, glass: o.card, age: o.age ?? 3, sky: o.sky ?? 9 })], [yB, a1 - a0, o.kind || 0, o.hour || 0]); }
}

// ---------------- signs, stickers, awnings, railings: one texture (tex/signs.webp), one material ----------------
export const GLOW = { painted: 0, box: 1, letters: 2, neon: 3, cloth: 4, rail: 5 };
export class SignSet {
  constructor() { this.b = new GB({ aGlow: 1 }); this.k = 0; }
  q(a, b, c, d, r, glow, col) { this.k = (this.k * 16807 + 7) % 2147483647; this.b.set('aGlow', [glow + (this.k % 997) / 1000]); this.b.quad(a, b, c, d, [r[0], r[1], r[2], r[1], r[2], r[3], r[0], r[3]], col || [1, 1, 1]); }
  // flat on the wall, d metres in front of it when d is negative
  flat(F, a0, a1, d, y0, y1, r, glow = 0, col) { const p = F.P(a0, d), q = F.P(a1, d); this.q([p[0], y0, p[1]], [q[0], y0, q[1]], [q[0], y1, q[1]], [p[0], y1, p[1]], r, glow, col); }
  // sticks out from the wall and can be read from both sides: from depth d0 (outer, negative) to d1, t = thickness
  wing(F, a, d0, d1, y0, y1, r, glow = 0, t = 0.09) { for (const s of [1, -1]) { const p = F.P(a + s * t, s > 0 ? d0 : d1), q = F.P(a + s * t, s > 0 ? d1 : d0); this.q([p[0], y0, p[1]], [q[0], y0, q[1]], [q[0], y1, q[1]], [p[0], y1, p[1]], r, glow); } }
  // sloping cloth with a hanging edge; the atlas cell holds the cloth (upper 100 of 128 pixels) and the edge below it
  awning(F, a0, a1, y, out, drop, r, valance = 0.3) {
    const n = Math.max(1, Math.round((a1 - a0) / 2.7)), vm = r[1] + (r[3] - r[1]) * (28 / 128), y1 = y - drop, W = (a, d, h) => { const p = F.P(a, d); return [p[0], h, p[1]]; };
    for (let i = 0; i < n; i++) { const p = a0 + ((a1 - a0) * i) / n, q = a0 + ((a1 - a0) * (i + 1)) / n; this.q(W(p, -out, y1), W(q, -out, y1), W(q, 0, y), W(p, 0, y), [r[0], vm, r[2], r[3]], GLOW.cloth); this.q(W(p, -out, y1 - valance), W(q, -out, y1 - valance), W(q, -out, y1), W(p, -out, y1), [r[0], r[1], r[2], vm], GLOW.cloth); }
    const e = [r[0] + 0.001, vm + 0.004, r[0] + 0.012, r[3] - 0.004]; for (const a of [a0, a1]) this.q(W(a, -out, y1), W(a, 0, y1), W(a, 0, y), W(a, 0, y), e, GLOW.cloth);
  }
  mesh(mat, key, cast) { const m = new THREE.Mesh(this.b.build(), mat); m.castShadow = cast; m.receiveShadow = true; m.matrixAutoUpdate = false; m.updateMatrix(); m.userData.key = key; m.name = key; return m; }
}

export function makeSignMaterial(tex, world) {
  const m = new THREE.MeshStandardMaterial({ map: tex, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.62, metalness: 0, vertexColors: true }); m.name = 'signs';
  m.userData.hooks = [(sh) => {
    sh.uniforms.uNight = world.uniforms.uNight; sh.uniforms.uTime = world.uniforms.uTime;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aGlow; flat varying float vGlow;').replace('#include <fog_vertex>', '#include <fog_vertex>\nvGlow = aGlow;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uNight; uniform float uTime; flat varying float vGlow;')
      // thin railing bars must not vanish in the small mip levels
      .replace('#include <alphatest_fragment>', 'if (vGlow >= 5.0) { vec2 g = fwidth(vMapUv) * 2048.0; diffuseColor.a = clamp(diffuseColor.a * (1.0 + 0.55 * max(0.0, log2(max(g.x, 0.5)))), 0.0, 1.0); }\n#include <alphatest_fragment>')
      .replace('#include <emissivemap_fragment>', `{ int k = int(vGlow); if (!gl_FrontFacing && k < 4) { diffuseColor.rgb = vec3(0.09, 0.088, 0.084); k = 9; } // the back of a sign is bare metal, not its writing the wrong way round
  float s = fract(vGlow); vec3 t = diffuseColor.rgb; float l = dot(t, vec3(0.3, 0.55, 0.15)); float on = uNight;
  if (k == 0) totalEmissiveRadiance += t * vec3(1.0, 0.82, 0.6) * 0.1 * on; else if (k == 1) totalEmissiveRadiance += t * 0.42 * on; else if (k == 2) totalEmissiveRadiance += t * (0.05 + 0.85 * smoothstep(0.12, 0.4, l)) * on;
  else if (k == 3) { float f = s > 0.965 ? 0.35 + 0.65 * step(0.3, fract(sin(floor(uTime * 9.0) * 12.99 + s * 99.0) * 43758.5)) : 1.0; float m = max(t.r, max(t.g, t.b)); totalEmissiveRadiance += t * smoothstep(0.1, 0.5, m) * (0.2 + 1.7 * on) * f; }
  else if (k == 4) { totalEmissiveRadiance += t * directionalLights[0].color * max(dot(-normal, directionalLights[0].direction), 0.0) * 0.11; } }`);
  }];
  m.customProgramCacheKey = () => 'signs-v3'; world.setupMaterial(m); return m;
}
