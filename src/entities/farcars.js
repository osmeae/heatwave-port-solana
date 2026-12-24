// Cars far away and the shadows of all cars, drawn in a few instanced calls.
// A car close up is 6-10 meshes with ~11,000 triangles. For every car type this module bakes one small mesh out of whatever the
// car model contains at that moment (body, glass, lights, wheels), simplifies it, and draws all distant cars of that type with
// one call: paint colour and lamp brightness are per car. The same small meshes throw the shadows, near and far.
import * as THREE from 'three';
import { lodChain } from '../core/simplify.js';

const CAP = 96, _i = new THREE.Matrix4(), _m = new THREE.Matrix4(), _f = new THREE.Matrix4().makeRotationY(Math.PI), _N = new THREE.Matrix3();

// all triangles of a car in its own space, with colour and surface per vertex: mat = [is paint, roughness, metalness, 0 | .5 head lamp | 1 tail lamp]
let B = null; // work space, reused: position, normal, colour, mat
const room = (n) => { if (!B || B.cap < n) { const o = B; B = { cap: n * 2, P: new Float32Array(n * 6), N: new Float32Array(n * 6), C: new Float32Array(n * 6), M: new Float32Array(n * 8) }; if (o) for (const k of ['P', 'N', 'C', 'M']) B[k].set(o[k]); } };
const wheelLod = new WeakMap(); // the four wheels are a third of all triangles: simplify the wheel first, then place it four times
function small(geo) { let w = wheelLod.get(geo); if (!w) { const c = lodChain(geo, [0.012, 0.025], { minTris: 40 }); wheelLod.set(geo, (w = c[c.length - 1].geo)); } return w; }

function collect(v) {
  let n = 0; const L = v.model.lights || {}, paint = v.model.paint;
  const add = (geo, mats, mx, groups) => {
    const p = geo.attributes.position, q = geo.attributes.normal, ix = geo.index, raw = !p.isInterleavedBufferAttribute && p.array instanceof Float32Array && q && !q.isInterleavedBufferAttribute && q.array instanceof Float32Array, e = mx.elements; _N.getNormalMatrix(mx); const f = _N.elements, flip = mx.determinant() < 0;
    for (const g of groups) {
      const m = Array.isArray(mats) ? mats[g.materialIndex] : mats; if (!m || m.visible === false) continue;
      const glass = m.transparent || /glass/i.test(m.name || ''), k = glass ? 0.7 : 1, c = m.color || { r: 0.5, g: 0.5, b: 0.5 }, o = glass ? 0.004 : 0, r = c.r * k + o, gr = c.g * k + o, b = c.b * k + o * 1.2;
      const m0 = m === paint ? 1 : 0, m1 = glass ? 0.06 : m.roughness ?? 0.7, m2 = m.metalness ?? 0, m3 = m === L.head ? 0.5 : m === L.tail ? 1 : 0, end = Math.min(g.start + g.count, ix ? ix.count : p.count); room(n + end - g.start);
      const { P, N, C, M } = B;
      for (let i = g.start; i < end; i++, n++) {
        const t = (i - g.start) % 3, j = flip && t ? i + 3 - 2 * t : i, a = ix ? ix.array[j] : j; let x, y, z, u = 0, w = 1, s = 0;
        if (raw) { x = p.array[a * 3]; y = p.array[a * 3 + 1]; z = p.array[a * 3 + 2]; u = q.array[a * 3]; w = q.array[a * 3 + 1]; s = q.array[a * 3 + 2]; } else { x = p.getX(a); y = p.getY(a); z = p.getZ(a); if (q) { u = q.getX(a); w = q.getY(a); s = q.getZ(a); } }
        const d = n * 3, h = n * 4; P[d] = e[0] * x + e[4] * y + e[8] * z + e[12]; P[d + 1] = e[1] * x + e[5] * y + e[9] * z + e[13]; P[d + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
        const X = f[0] * u + f[3] * w + f[6] * s, Y = f[1] * u + f[4] * w + f[7] * s, Z = f[2] * u + f[5] * w + f[8] * s, l = 1 / (Math.sqrt(X * X + Y * Y + Z * Z) || 1); N[d] = X * l; N[d + 1] = Y * l; N[d + 2] = Z * l;
        C[d] = r; C[d + 1] = gr; C[d + 2] = b; M[h] = m0; M[h + 1] = m1; M[h + 2] = m2; M[h + 3] = m3;
      }
    }
  };
  const all = [{ start: 0, count: Infinity, materialIndex: 0 }]; v.group.updateMatrixWorld(true); _i.copy(v.group.matrixWorld).invert();
  const walk = (o) => {
    if (o.hwChar || o.visible === false) return; // no driver, no switched-off indicators
    if (o.isMesh && !o.isSkinnedMesh && !o.isInstancedMesh && o.layers.mask & 13 && o.name !== 'hwInd' && o.geometry.attributes.position) { const g = o.geometry; add(g, o.material, _m.multiplyMatrices(_i, o.matrixWorld), g.groups.length && Array.isArray(o.material) ? g.groups : all); }
    for (const c of o.children) walk(c);
  };
  walk(v.group);
  const K = v.model.kit; // wheels of ordinary cars are drawn elsewhere (instanced), so they are added here
  if (v.model.instWheels && K && K.wheel) for (const w of v.wheels) { _m.multiplyMatrices(_i, w.pivot.matrixWorld); if (w.flip) _m.multiply(_f); const S = v.sys.shared || {}; for (const k of ['tyre', 'rim', 'dark']) if (K.wheel[k]) add(small(K.wheel[k]), S[k === 'dark' ? 'rimDark' : k] || { color: { r: 0.02, g: 0.02, b: 0.02 }, roughness: 0.8 }, _m, all); }
  return { n, P: B.P, N: B.N, C: B.C, M: B.M };
}

// keep only the vertices an LOD really uses
function compact(geo, extra) {
  const ix = geo.index.array, map = new Map(), idx = new Uint16Array(ix.length); let n = 0; for (let i = 0; i < ix.length; i++) { let k = map.get(ix[i]); if (k === undefined) map.set(ix[i], (k = n++)); idx[i] = k; }
  const out = new THREE.BufferGeometry(), take = (src, size, T) => { const a = new T(n * size); for (const [o, k] of map) for (let e = 0; e < size; e++) a[k * size + e] = T === Uint8Array ? Math.round(src[o * size + e] * 255) : src[o * size + e]; return new THREE.BufferAttribute(a, size, T === Uint8Array); };
  out.setAttribute('position', take(extra.P, 3, Float32Array)); out.setAttribute('normal', take(extra.N, 3, Float32Array)); out.setAttribute('cCol', take(extra.C, 3, Float32Array)); out.setAttribute('cMat', take(extra.M, 4, Uint8Array)); out.setIndex(new THREE.BufferAttribute(idx, 1)); out.computeBoundingSphere(); return out;
}

export class FarCars {
  constructor(game, root) {
    this.g = game; this.root = root; this.recs = new Map(); this.queue = [];
    const m = (this.mat = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 1, metalness: 1, clearcoat: 1, clearcoatRoughness: 0.07 })); m.name = 'farcar';
    m.userData.hooks = [(s) => {
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 cCol; attribute vec4 cMat; attribute vec3 iPaint; attribute vec2 iLamp; varying vec3 vCol; varying vec4 vMat; varying vec2 vLamp;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvCol = mix(cCol, iPaint, cMat.x); vMat = cMat; vLamp = iLamp;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vCol; varying vec4 vMat; varying vec2 vLamp;').replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= vCol;').replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = vMat.y;').replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = vMat.z;')
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vMat.w > 0.75 ? vec3(1.0, 0.0103, 0.003) * vLamp.y : vMat.w > 0.25 ? vec3(1.0, 0.887, 0.723) * vLamp.x : vec3(0.0);').replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.clearcoat *= vMat.x;');
    }]; m.customProgramCacheKey = () => 'farcar1'; game.world.setupMaterial(m);
    this.dark = new THREE.MeshBasicMaterial({ color: 0 }); // only its depth is ever drawn
  }

  // the batch of this kind of car, or null while it is not baked yet
  of(v) {
    const key = v.model.kit || v.type; let r = this.recs.get(key); if (r) return r.ready ? r : null;
    this.recs.set(key, (r = { ready: false, v, far: [], sh: [], hero: !!v.model.hero })); this.queue.push(r); return null;
  }
  work() { // one type per call, ~10-20 ms, done on the title screen
    const r = this.queue.shift(); if (!r) return false; const v = r.v; r.v = null;
    try {
      const X = collect(v), n = X.n, g = new THREE.BufferGeometry(), ex = new Float32Array(n), cls = new Float32Array(n);
      g.setAttribute('position', new THREE.BufferAttribute(X.P.subarray(0, n * 3), 3)); g.setAttribute('normal', new THREE.BufferAttribute(X.N.subarray(0, n * 3), 3)); for (let i = 0; i < n; i++) { ex[i] = X.C[i * 3] + X.C[i * 3 + 1] + X.C[i * 3 + 2]; cls[i] = X.M[i * 4] * 4 + X.M[i * 4 + 3] * 2 + (X.M[i * 4 + 1] < 0.1 ? 8 : 0) + ex[i]; } // brightness, and which surface it is
      // first level: borders between paint, glass and lamps stay exactly in place; from ~100 m on that no longer matters
      const near = lodChain(g, [0.03], { extra: ex, extraSize: 1, extraWeight: 1.5, minTris: 120, cls }).pop(), small = (l) => ({ geo: compact(l.geo, X), error: l.error, tris: l.tris });
      r.lods = [near, ...lodChain(near.geo, [0.075, 0.2], { extra: ex, extraSize: 1, extraWeight: 1, minTris: 120 }).slice(1)].filter((l) => l.geo.index).map(small);
      // shadows: only the outline counts
      const flat = new THREE.BufferGeometry(); flat.setAttribute('position', g.attributes.position); flat.setIndex(near.geo.index); r.shad = lodChain(flat, [0.035, 0.1, 0.24], { minTris: 60 }).slice(1).map(small); if (!r.shad.length) r.shad = r.lods; r.ready = r.lods.length > 0;
      if (!r.hero) r.lods.forEach((l, i) => { const G = new THREE.BufferGeometry(); for (const k in l.geo.attributes) G.setAttribute(k, l.geo.attributes[k]); G.setIndex(l.geo.index); G.boundingSphere = l.geo.boundingSphere; const a = new THREE.InstancedBufferAttribute(new Float32Array(CAP * 3), 3), b = new THREE.InstancedBufferAttribute(new Float32Array(CAP * 2), 2); a.setUsage(THREE.DynamicDrawUsage); b.setUsage(THREE.DynamicDrawUsage); G.setAttribute('iPaint', a); G.setAttribute('iLamp', b); r.far.push(this.mesh(G, this.mat, 0)); void i; });
    } catch (e) { console.warn('[game] far car not baked', e); }
    return true;
  }
  mesh(geo, mat, bit) { const m = new THREE.InstancedMesh(geo, mat, CAP); m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.count = 0; m.visible = false; m.frustumCulled = false; m.matrixAutoUpdate = false; m.receiveShadow = !bit; m.castShadow = !!bit; if (bit) m.layers.mask = bit; m.hwOrd = 1; m.userData = { kind: 'cars', sub: bit ? 'shadow batch' : 'far batch' }; this.root.add(m); return m; }

  begin() { for (const r of this.recs.values()) for (const m of r.far) m.count = 0; }
  far(r, v, d, px) {
    let l = 0; while (l + 1 < r.lods.length && r.lods[l + 1].error < d * px) l++; const m = r.far[l], i = m.count; if (i >= CAP) return; m.count = i + 1;
    m.instanceMatrix.array.set(v.group.matrixWorld.elements, i * 16); const c = v.model.paint.color, a = m.geometry.attributes.iPaint.array, b = m.geometry.attributes.iLamp.array, L = v.model.lights; a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; b[i * 2] = L ? L.head.emissiveIntensity : 0; b[i * 2 + 1] = L ? L.tail.emissiveIntensity : 0;
  }
  end() { for (const r of this.recs.values()) for (const m of r.far) { m.visible = m.count > 0; if (m.visible) for (const [a, s] of [[m.instanceMatrix, 16], [m.geometry.attributes.iPaint, 3], [m.geometry.attributes.iLamp, 2]]) { a.clearUpdateRanges(); a.addUpdateRange(0, m.count * s); a.needsUpdate = true; } } }

  // shadow casters of cascade i
  shadow(i, C, list) {
    for (const r of this.recs.values()) if (r.sh[i]) r.sh[i].count = 0;
    const add = (r, M) => { let m = r.sh[i]; if (!m) { let l = 0; while (l + 1 < r.shad.length && r.shad[l + 1].error <= C.texel * 1.1) l++; m = r.sh[i] = this.mesh(r.shad[l].geo, this.dark, 256 << i); } if (m.count < CAP) m.instanceMatrix.array.set(M.elements, m.count++ * 16); };
    for (const v of list) {
      const r = v.hwB; if (!r || v.stowed || v.group.visible === false || !v.group.parent) continue; const p = v.group.position; if (!C.ball(p.x, p.y + v.T.H * 0.5, p.z, r.ball || 2.9)) continue;
      add(r, v.group.matrixWorld); if (v.turret && this.part) { const t = v.model.kit.tank, S = v.turret.place(); add(this.part(t.farTurret), S.T); add(this.part(t.farGun), S.G); }
    }
    for (const r of this.recs.values()) { const m = r.sh[i]; if (!m) continue; m.visible = m.count > 0; if (m.visible) { m.instanceMatrix.clearUpdateRanges(); m.instanceMatrix.addUpdateRange(0, m.count * 16); m.instanceMatrix.needsUpdate = true; } }
  }
}
