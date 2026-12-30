import * as THREE from 'three';
import { hwPh } from '../core/vendor-hooks.js';
import { PLANTS } from './plants.js';
import { plantGeometry } from './foliage.js';

// Lawns. The ground: one picture of grass from above (misc/lawn.jpg) in a colour that changes from place to place, with traces of the mower,
// dry and trodden spots, sand blown in from the beach. Right in front of the camera real blades stand on it: tufts on a fixed pattern in the
// world, moved along with the camera, only where there is lawn (LawnMap knows the lawns and what lies or stands on them).
const TONE = 'float lawnTone(vec2 p){ return 0.5 + 0.25 * sin(p.x * 0.11 + sin(p.y * 0.07) * 1.3) + 0.25 * sin(p.y * 0.13 + sin(p.x * 0.05) * 1.7); }';
export const lawnTone = (x, z) => 0.5 + 0.25 * Math.sin(x * 0.11 + Math.sin(z * 0.07) * 1.3) + 0.25 * Math.sin(z * 0.13 + Math.sin(x * 0.05) * 1.7); // 0 lush, 1 dry; the same in the shader

export async function makeLawn(assets, world) {
  const tex = (n) => assets.texture(n, { srgb: false }), [lawn, grime] = await Promise.all([tex('misc/lawn.jpg'), tex('tex/grime.webp')]);
  const m = new THREE.MeshStandardMaterial({ roughness: 0.92, metalness: 0 }); m.name = 'lawn';
  m.userData.hooks = [(sh) => {
    Object.assign(sh.uniforms, { uLawn: { value: lawn }, uGrime: { value: grime } });
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vGP;').replace('#include <fog_vertex>', '#include <fog_vertex>\nvGP = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nuniform sampler2D uLawn; uniform sampler2D uGrime; varying vec3 vGP; vec2 gSl = vec2(0.0); ${TONE}`).replace('#include <map_fragment>', `
{ vec2 p = vGP.xz; float px = max(length(fwidth(p)) * 0.7, 1e-3), near = 1.0 - smoothstep(0.015, 0.25, px); vec3 a = texture2D(uLawn, p / 1.27).rgb, b = texture2D(uLawn, mat2(0.77, 0.64, -0.64, 0.77) * p / 3.4 + 0.3).rgb; vec4 g1 = texture2D(uGrime, p * 0.0091), g2 = texture2D(uGrime, p.yx * 0.047 + 0.2), g3 = texture2D(uGrime, p * 0.21 + 0.6);
  float field = smoothstep(-796.0, -806.0, p.x), dry = clamp(lawnTone(p) * 0.55 + (g1.r - 0.5) * 0.9 + (g2.r - 0.5) * 0.7 + 0.12 + 0.35 * field, 0.0, 1.0), l = 1.0 + (a.b - 0.5) * 1.15 * near + (b.b - 0.5) * 0.6 * (1.0 - smoothstep(0.1, 0.9, px));
  vec3 c = mix(vec3(0.06, 0.095, 0.024), vec3(0.142, 0.15, 0.056), dry) * max(l, 0.15); c = mix(c, c * vec3(0.8, 1.02, 0.95), smoothstep(0.55, 0.7, g2.g) * 0.6); // clover, thicker spots
  float turn = floor(p.x / 61.0) + floor(p.y / 47.0), k = mod(turn, 2.0) < 0.5 ? p.x : p.y, w = 1.35, s = abs(fract(k / (2.0 * w)) - 0.5) * 2.0; c *= 1.0 + 0.085 * smoothstep(0.5 - 0.12 - px, 0.5 + 0.12 + px, s) * (1.0 - field) * (1.0 - smoothstep(0.5, 2.2, px)) * (0.4 + 0.6 * g1.g); // the mower went up and down here
  float bare = smoothstep(0.72, 0.86, g3.r * 0.45 + g2.r * 0.35 + dry * 0.28); c = mix(c, vec3(0.2, 0.16, 0.1) * (0.7 + 0.6 * a.b), bare * 0.75);
  float sand = smoothstep(425.0, 430.5, p.x + (g3.r - 0.5) * 5.0 + (g2.r - 0.5) * 6.0) * step(400.0, p.x); c = mix(c, vec3(0.42, 0.36, 0.27) * (0.85 + 0.3 * g3.r), sand);
  float bit = smoothstep(0.75, 0.84, texture2D(uGrime, p * 1.9).r) * (1.0 - smoothstep(0.015, 0.06, px)) * step(0.45, g2.r); c = mix(c, vec3(0.2, 0.13, 0.05), bit * 0.5); float low = smoothstep(0.02, 0.6, dot(directionalLights[0].direction, viewMatrix[1].xyz)); // blades let a low sun through: without this evening lawns looked like embossed leather
  gSl = ((a.rg * 2.0 - 1.0) * 0.8 * near * (1.0 - 0.7 * bare) + (b.rg * 2.0 - 1.0) * 0.35) * (0.16 + 0.5 * low); diffuseColor.rgb = c; }`)
      .replace('#include <normal_fragment_maps>', 'normal = normalize(normal + (viewMatrix * vec4(gSl.x, 0.0, -gSl.y, 0.0)).xyz);');
  }];
  m.customProgramCacheKey = () => 'lawn'; world.setupMaterial(m); return m;
}

// Which spots are lawn? Reads the finished ground pieces: grass rectangles, and what covers them (paths, houses, pools)
export class LawnMap {
  constructor(cb, colliders, pools) {
    this.C = 12; this.map = new Map(); this.n = 0; const put = (this.put = (x0, z0, x1, z1, y, cover) => { const C = this.C; if (!cover) this.n++; for (let i = Math.floor(x0 / C); i <= Math.floor(x1 / C); i++) for (let j = Math.floor(z0 / C); j <= Math.floor(z1 / C); j++) { const k = i * 65536 + j; let a = this.map.get(k); if (!a) this.map.set(k, (a = [[], []])); a[cover].push(x0, z0, x1, z1, y); } });
    for (const b of cb.map.values()) { const cover = b.key === 'grass' ? 0 : /^(walk|pavers|concrete|terrazzo|road|white)$/.test(b.key) ? 1 : -1; if (cover < 0) continue; for (let q = 0; q + 3 < b.vc; q += 4) { const p = b.at(q), i = b.off(q); if (p[i + 4] < 0.99) continue; const y = p[i + 1], c = (k, j) => b.at(q + k)[b.off(q + k) + j]; if (y < 0 || y > 0.6 || Math.abs(c(1, 1) - y) > 0.01 || Math.abs(c(2, 1) - y) > 0.01) continue; const x0 = Math.min(p[i], c(1, 0), c(2, 0), c(3, 0)), x1 = Math.max(p[i], c(1, 0), c(2, 0), c(3, 0)), z0 = Math.min(p[i + 2], c(1, 2), c(2, 2), c(3, 2)), z1 = Math.max(p[i + 2], c(1, 2), c(2, 2), c(3, 2)); if (x1 - x0 > 0.05 && z1 - z0 > 0.05) put(x0, z0, x1, z1, y, cover); } }
    for (const c of colliders) if (c.kind === 'building' && c.y - c.hy < 1) put(c.x - c.hx, c.z - c.hz, c.x + c.hx, c.z + c.hz, 9, 1); for (const p of pools) put(p.x0 - 0.1, p.z0 - 0.1, p.x1 + 0.1, p.z1 + 0.1, 9, 1);
  }
  cover(x0, z0, x1, z1) { this.put(x0, z0, x1, z1, 9, 1); } // something new stands there
  at(x, z) { // height of the lawn, or -1
    const a = this.map.get(Math.floor(x / this.C) * 65536 + Math.floor(z / this.C)); if (!a) return -1; let y = -1; const G = a[0], W = a[1]; for (let i = 0; i < G.length; i += 5) if (x > G[i] && x < G[i + 2] && z > G[i + 1] && z < G[i + 3]) y = Math.max(y, G[i + 4]); if (y < 0) return -1;
    for (let i = 0; i < W.length; i += 5) if (W[i + 4] >= y - 0.005 && x > W[i] - 0.06 && x < W[i + 2] + 0.06 && z > W[i + 1] - 0.06 && z < W[i + 3] + 0.06) return -1; return y;
  }
}

const STEP = 0.36;
export class Blades {
  constructor(mat, map) {
    this.map = map; this.x = 1e9; this.z = 1e9; this.root = new THREE.Group(); this.ms = PLANTS.blades.lods.map((f) => { const g = plantGeometry(f(), -1, PLANTS.blades.dist[0]), im = new THREE.InstancedMesh(g, mat, 5600); im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); im.count = 0; im.visible = false; im.frustumCulled = false; im.castShadow = false; im.receiveShadow = true; im.matrixAutoUpdate = false; im.hwOrd = 4; im.userData.kind = 'plants'; this.root.add(im); return im; });
  }
  // share 0..1: how many of the blades (core/tuner.js)
  update(v, share) {
    const on = share > 0; if (this.share !== share) { this.share = share; this.x = 1e9; } if (!on || v.y > 14) { if (this.on) { this.on = false; for (const m of this.ms) m.visible = false; } return; } if (this.on && Math.abs(v.x - this.x) + Math.abs(v.z - this.z) < 1.1) return; this.on = true; this.x = v.x; this.z = v.z; const R = 18.5, n = [0, 0], A = this.ms.map((m) => m.instanceMatrix.array);
    const i0 = Math.floor((v.x - R) / STEP), i1 = Math.ceil((v.x + R) / STEP), j0 = Math.floor((v.z - R) / STEP), j1 = Math.ceil((v.z + R) / STEP);
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
      let h = Math.imul(i, 374761393) + Math.imul(j, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); h = (h ^ (h >>> 16)) >>> 0; const x = (i + (h & 255) / 255) * STEP, z = (j + ((h >> 8) & 255) / 255) * STEP, dx = x - v.x, dz = z - v.z; if (dx * dx + dz * dz > R * R || ((h >> 22) & 127) > share * 128) continue; const y = this.map.at(x, z); if (y < 0) continue;
      const k = (h >> 16) & 1, o = n[k] * 16, a = ((h >> 17) & 255) * 0.0246, s = 0.6 + ((h >> 25) & 63) / 190, c = Math.cos(a) * s, q = Math.sin(a) * s, M = A[k], t = lawnTone(x, z); if (n[k] >= 5600) continue; n[k]++; if (x > 419.5 && (x - 419.5) / 6 > ((h >> 9) & 63) / 63) { n[k]--; continue; }
      M[o] = c; M[o + 1] = 0; M[o + 2] = -q; M[o + 3] = 1; M[o + 4] = 0; M[o + 5] = s; M[o + 6] = 0; M[o + 7] = Math.min(1, Math.max(0, 0.15 + t * 0.6 + ((h >> 3) & 31) / 160)); M[o + 8] = q; M[o + 9] = 0; M[o + 10] = c; M[o + 11] = 0; M[o + 12] = x; M[o + 13] = y; M[o + 14] = z; M[o + 15] = 1;
    }
    this.ms.forEach((m, k) => { m.count = n[k]; m.visible = n[k] > 0; const t = m.instanceMatrix; t.clearUpdateRanges(); t.addUpdateRange(0, n[k] * 16); t.needsUpdate = true; });
  }
}
