// Automatic level-of-detail meshes. Works on any geometry the other modules build, so nobody has to model LODs by hand:
// the simplifier (meshoptimizer, bundled with three.js) removes triangles until the shape would differ by more than a given
// number of metres. A mesh with an error of E metres can be shown without visible change from the distance where E is
// smaller than a pixel, which is how core/scatter.js, core/view.js and entities/farcars.js pick the switch distances.
import * as THREE from 'three';
import { MeshoptSimplifier as MS } from 'three/examples/jsm/libs/meshopt_simplifier.module.js';

export const simplifierReady = MS.ready;

// attribute as plain floats (character meshes are stored quantised and interleaved)
function floats(a, size = a.itemSize) {
  if (!a.isInterleavedBufferAttribute && !a.normalized && a.array instanceof Float32Array && a.itemSize === size) return a.array;
  const out = new Float32Array(a.count * size);
  for (let i = 0; i < a.count; i++) for (let k = 0; k < size; k++) out[i * size + k] = a.getComponent(i, k);
  return out;
}

// index buffer in which equal vertices share one number (the vertex buffers themselves stay untouched and shared)
function weldedIndex(geo, pos, attr, stride, cls, lock) {
  const n = pos.length / 3, cap = 1 << Math.ceil(Math.log2(n * 2 + 2)), table = new Int32Array(cap).fill(-1), same = new Uint32Array(n);
  const q = new Int32Array(3 + stride), key = (i, o) => { for (let k = 0; k < 3; k++) o[k] = Math.round(pos[i * 3 + k] * 20000); for (let k = 0; k < stride; k++) o[3 + k] = Math.round(attr[i * stride + k] * 256); return o; };
  const all = new Int32Array(n * (3 + stride)); for (let i = 0; i < n; i++) all.set(key(i, q), i * (3 + stride));
  const W = 3 + stride;
  for (let i = 0; i < n; i++) {
    let h = 2166136261; for (let k = 0; k < W; k++) h = Math.imul(h ^ all[i * W + k], 16777619);
    for (let s = (h ^ (h >>> 15)) & (cap - 1); ; s = (s + 1) & (cap - 1)) {
      const j = table[s]; if (j < 0) { table[s] = i; same[i] = i; break; }
      let eq = true; for (let k = 0; k < W; k++) if (all[i * W + k] !== all[j * W + k]) { eq = false; break; }
      if (eq) { same[i] = j; break; }
    }
  }
  if (cls) { // corners where two surfaces (paint, glass, lamp…) meet must not slide over the border: 2 = protected
    const at = new Map(); for (let i = 0; i < n; i++) { const k = `${all[i * W]},${all[i * W + 1]},${all[i * W + 2]}`, o = at.get(k); if (o === undefined) at.set(k, i); else if (cls[i] !== cls[o]) lock[o] = lock[i] = 2; }
    for (let i = 0; i < n; i++) { const k = `${all[i * W]},${all[i * W + 1]},${all[i * W + 2]}`; if (lock[at.get(k)]) lock[i] = 2; }
  }
  const src = geo.index ? geo.index.array : null, m = src ? src.length : n, out = new Uint32Array(m);
  for (let i = 0; i < m; i++) out[i] = same[src ? src[i] : i];
  return out;
}

export const triCount = (g) => (g.index ? g.index.count : g.attributes.position.count) / 3;

// Simplified versions of `geo`, one per entry of `errors` (metres, ascending). Levels that would not save at least a third of the
// triangles of the level before are left out. The vertex buffers are shared with `geo`; only small index buffers are new.
//   cls: which surface a vertex belongs to; borders between surfaces keep their place
//   soft: leaves and other cards: their shading may change more than that of solid things
//   scale: how much bigger the mesh is drawn than it is stored · extra: more per-vertex floats that must stay in place (colours…)
export function lodChain(geo, errors, { scale = 1, extra = null, extraSize = 0, extraWeight = 2, minTris = 24, keep = 0.67, soft = false, cls = null } = {}) {
  const out = [{ geo, error: 0, tris: triCount(geo) }];
  if (out[0].tris < minTris * 1.5 || geo.groups.length > 1) return out;
  const pos = floats(geo.attributes.position, 3), n = pos.length / 3, N = geo.attributes.normal && floats(geo.attributes.normal, 3), U = geo.attributes.uv && floats(geo.attributes.uv, 2);
  const st = (N ? 3 : 0) + (U ? 2 : 0) + extraSize, at = new Float32Array(n * Math.max(st, 1));
  for (let i = 0; i < n; i++) { let k = i * st; if (N) { at[k++] = N[i * 3]; at[k++] = N[i * 3 + 1]; at[k++] = N[i * 3 + 2]; } if (U) { at[k++] = U[i * 2]; at[k++] = U[i * 2 + 1]; } for (let e = 0; e < extraSize; e++) at[k++] = extra[i * extraSize + e]; }
  const lock = cls ? new Uint8Array(n) : null; let idx = weldedIndex(geo, pos, at, st, cls, lock), last = out[0].tris, done = 0; const size = MS.getScale(pos, 3) || 1;
  for (const E of errors) { // every level starts from the one before (much faster), so it may only use what is left of its error
    const rel = (E - done) / (size * scale); if (rel > 0.5) break;
    // a normal may turn by ~20 degrees and a texture slide by a tenth of a tile before it counts as much as the allowed error
    const a = soft ? 1.3 : 0.45, b = soft ? 0.3 : 0.12, w = []; if (N) w.push(rel / a, rel / a, rel / a); if (U) w.push(rel / b, rel / b); for (let e = 0; e < extraSize; e++) w.push(rel * extraWeight);
    const [ix, err] = MS.simplifyWithAttributes(idx, pos, 3, at, Math.max(st, 1), w, lock, 0, rel, ['Permissive', 'Prune']);
    const t = ix.length / 3; if (t < 1 || t > last * keep) continue; idx = ix; done = Math.min(E, done + Math.max(err * size * scale, (E - done) * 0.6));
    const g = new THREE.BufferGeometry(); for (const [k, a] of Object.entries(geo.attributes)) g.setAttribute(k, a);
    g.setIndex(new THREE.BufferAttribute(n > 65535 ? ix : new Uint16Array(ix), 1));
    if (!geo.boundingSphere) geo.computeBoundingSphere(); g.boundingSphere = geo.boundingSphere; g.boundingBox = geo.boundingBox; g.userData = { lodOf: geo };
    out.push({ geo: g, error: E, tris: t }); last = t;
    if (t <= minTris) break;
  }
  return out;
}
