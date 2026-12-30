// The far crowd: hundreds of walking people from a few baked poses.
// One instanced call per person type and LOD. All poses of a type sit in one texture; every person only stores which two poses to
// blend, a matrix and six packed colours (skin, hair, top, sleeves, legs, shoes), so the vertex work stays small.
import * as THREE from 'three';
import { lodChain } from './simplify.js';
import { slide } from './movers.js';

const pack = (r, g, b) => Math.round(Math.sqrt(r < 0 ? 0 : r > 1 ? 1 : r) * 255) + Math.round(Math.sqrt(g < 0 ? 0 : g > 1 ? 1 : g) * 255) * 256 + Math.round(Math.sqrt(b < 0 ? 0 : b > 1 ? 1 : b) * 255) * 65536;

// one material per pose texture (they all share one shader program)
function crowdMaterial(world, tex) {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.86, metalness: 0, side: THREE.DoubleSide }); m.name = 'crowd'; m.userData.clFill = 1;
  const POSE = 'ivec2 hwT(int p, int n){ int i = gl_VertexID + (p * 2 + n) * int(aBase.y); return ivec2(i % 1024, i / 1024); }';
  m.userData.hooks = [(s) => {
    s.uniforms.tPose = { value: tex };
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
attribute vec2 aBase; attribute vec3 iColA; attribute vec3 iColB; attribute vec3 iPose; uniform highp sampler2D tPose; varying vec3 vHwC;
${POSE}`)
      .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = mix(texelFetch(tPose, hwT(int(iPose.x), 1), 0).xyz, texelFetch(tPose, hwT(int(iPose.y), 1), 0).xyz, iPose.z);')
      .replace('#include <begin_vertex>', `vec3 transformed = mix(texelFetch(tPose, hwT(int(iPose.x), 0), 0).xyz, texelFetch(tPose, hwT(int(iPose.y), 0), 0).xyz, iPose.z);
{ float q = aBase.x < 0.5 ? iColA.x : aBase.x < 1.5 ? iColA.y : aBase.x < 2.5 ? iColA.z : aBase.x < 3.5 ? iColB.x : aBase.x < 4.5 ? iColB.y : iColB.z; vec3 c = vec3(mod(q, 256.0), mod(floor(q / 256.0), 256.0), floor(q / 65536.0)) / 255.0; vHwC = c * c; }`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vHwC;').replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= vHwC;');
  }];
  m.customProgramCacheKey = () => 'hwcrowd2'; world.setupMaterial(m); return m;
}

// B: one baked person type from features/crowd.js (regs = body regions with nv vertices, index i, K poses in mp / mn)
function bakeGeometry(B) {
  const R = B.regs.filter(Boolean); let nv = 0, ni = 0; for (const r of R) { nv += r.nv; ni += r.i.length; }
  const K = B.K, h = Math.ceil((nv * K * 2) / 1024), px = new Uint16Array(1024 * h * 4), half = THREE.DataUtils.toHalfFloat, pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), base = new Float32Array(nv * 2), idx = new Uint16Array(ni); let v0 = 0, i0 = 0;
  for (const r of R) {
    pos.set(r.p, v0 * 3); nor.set(r.n, v0 * 3); for (let v = 0; v < r.nv; v++) { base[(v0 + v) * 2] = r.r; base[(v0 + v) * 2 + 1] = nv; } for (let i = 0; i < r.i.length; i++) idx[i0 + i] = r.i[i] + v0;
    for (let k = 0; k < K; k++) for (let s = 0; s < 2; s++) { const a = (s ? r.mn : r.mp)[k]; for (let v = 0; v < r.nv; v++) { const o = (v0 + v + (k * 2 + s) * nv) * 4; px[o] = half(a[v * 3]); px[o + 1] = half(a[v * 3 + 1]); px[o + 2] = half(a[v * 3 + 2]); } }
    v0 += r.nv; i0 += r.i.length;
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setAttribute('aBase', new THREE.BufferAttribute(base, 2)); g.setIndex(new THREE.BufferAttribute(idx, 1));
  const t = new THREE.DataTexture(px, 1024, h, THREE.RGBAFormat, THREE.HalfFloatType); t.minFilter = t.magFilter = THREE.NearestFilter; t.generateMipmaps = false; t.needsUpdate = true; for (const r of R) r.mp = r.mn = null; return { g, t };
}

class CrowdSet {
  constructor(B, geo, mat, cap, parent) {
    this.B = B; this.cap = cap; this.n = 0; const G = new THREE.BufferGeometry(); for (const k in geo.attributes) G.setAttribute(k, geo.attributes[k]); G.setIndex(geo.index); this.at = {};
    for (const k of ['iColA', 'iColB', 'iPose']) { const a = (this.at[k] = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3)); a.setUsage(THREE.DynamicDrawUsage); G.setAttribute(k, a); }
    const m = (this.mesh = new THREE.InstancedMesh(G, mat, cap)); m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.name = 'hwCrowd'; m.frustumCulled = false; m.castShadow = false; m.receiveShadow = true; m.matrixAutoUpdate = false; m.count = 0; m.visible = false; m.hwOrd = 4;
    parent.add(m);
  }
  // one person: agent a (place, colours), size s, cos/sin of the heading times s, poses p0 -> p1 with weight w
  put(a, s, ch, sh, p0, p1, w) {
    const k = this.n++, e = this.mesh.instanceMatrix.array, o = k * 16, q = k * 3, c = a.col, A = this.at.iColA.array, B = this.at.iColB.array, P = this.at.iPose.array;
    e[o] = ch; e[o + 1] = 0; e[o + 2] = -sh; e[o + 3] = 0; e[o + 4] = 0; e[o + 5] = s; e[o + 6] = 0; e[o + 7] = 0; e[o + 8] = sh; e[o + 9] = 0; e[o + 10] = ch; e[o + 11] = 0; e[o + 12] = a.x; e[o + 13] = a.y; e[o + 14] = a.z; e[o + 15] = 1;
    slide(a, a.x, a.y + 0.95 * s, a.z, 0.45 * s, 0.93 * s, 0.45 * s);
    P[q] = p0; P[q + 1] = p1; P[q + 2] = w; if (c.pk !== c[6] + c[0] * 7 + c[13]) { c.pk = c[6] + c[0] * 7 + c[13]; c.pa = c.pa || new Float64Array(6); for (let r = 0; r < 6; r++) c.pa[r] = pack(c[r * 3], c[r * 3 + 1], c[r * 3 + 2]); }
    A[q] = c.pa[0]; A[q + 1] = c.pa[1]; A[q + 2] = c.pa[2]; B[q] = c.pa[3]; B[q + 1] = c.pa[4]; B[q + 2] = c.pa[5];
  }
  commit() { const m = this.mesh, n = this.n; m.count = n; m.visible = n > 0; if (!n) return; for (const [a, s] of [[m.instanceMatrix, 16], [this.at.iColA, 3], [this.at.iColB, 3], [this.at.iPose, 3]]) { a.clearUpdateRanges(); a.addUpdateRange(0, n * s); a.needsUpdate = true; } }
}

// near, middle and far version of one person type
export function crowdSets(B, B2, cap, world, parent) {
  const a = bakeGeometry(B), sets = [new CrowdSet(B, a.g, crowdMaterial(world, a.t), cap, parent)]; if (!B2 || B2.K !== B.K) return sets;
  const b = bakeGeometry(B2), mat = crowdMaterial(world, b.t); sets.push(new CrowdSet(B2, b.g, mat, cap, parent));
  const c = lodChain(b.g, [0.1], { keep: 0.75, soft: true }); if (c[1]) sets.push(new CrowdSet({ ...B2, nt: c[1].tris }, c[1].geo, mat, cap, parent)); return sets;
}
