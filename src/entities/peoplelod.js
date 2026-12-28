// Fewer draws for people. Close up a person is three meshes (body, head, hair) with full pictures. From about 15 m on all three become one mesh
// with one small picture, and the shadow is always thrown by one light body without pictures. All of them hang on the same skeleton.
import * as THREE from 'three';
import { lodChain } from '../core/simplify.js';
import { midMaterial } from './peoplelook.js';

const SIZE = 512, dark = new THREE.MeshBasicMaterial({ color: 0, side: THREE.DoubleSide }), CELL = { body: [0, 0, 256, 256], head: [256, 0, 256, 128], opacity: [256, 128, 256, 128] }; // picture: 512 x 256
const recs = new Map();
export const midOf = (T) => recs.get(T.name) || null;

const part = (m) => { const n = (m.material.name || '').toLowerCase(); return n.includes('opacity') ? 'opacity' : n === 'head' ? 'head' : n === 'body' ? 'body' : null; };
const pics = new Map();
// The small picture is drawn while the model is being loaded: the big ones are given back as soon as the graphics card has them. (Police wear more pieces: they stay as they are.)
export function smallPicture(name, scene) {
  if (pics.has(name)) return; pics.set(name, null); const ms = []; scene.traverse((o) => { if (o.isSkinnedMesh) ms.push(o); }); if (!ms.some((m) => part(m) === 'body') || ms.some((m) => !part(m))) return;
  try {
    const cv = document.createElement('canvas'); cv.width = SIZE; cv.height = SIZE / 2; const cx = cv.getContext('2d'); cx.imageSmoothingQuality = 'high';
    for (const m of ms) { const im = m.material.map && m.material.map.image, c = CELL[part(m)]; if (!im || !im.width) return; if (part(m) !== 'opacity') { cx.fillStyle = '#888'; cx.fillRect(...c); } cx.drawImage(im, ...c); } pics.set(name, cv);
  } catch (e) { console.warn('[game] no small picture for ' + name, e); }
}
// body, head and hair in one: a generator, so that the work can be spread over a few frames (~15 ms per model in all)
export function* bakeMid(T, world) {
  if (recs.has(T.name)) return; const use = [], r = { lods: null, shad: null, mat: null }, cv = pics.get(T.name); recs.set(T.name, null); if (!cv) return; T.scene.traverse((o) => { if (o.isSkinnedMesh) use.push(o); });
  let n = 0, k = 0; for (const m of use) { n += m.geometry.attributes.position.count; k += m.geometry.index.count; } const P = new Float32Array(n * 3), N = new Int8Array(n * 4), U = new Uint16Array(n * 2), I = new Uint8Array(n * 4), W = new Uint8Array(n * 4), A = new Uint8Array(n * 4), X = new Uint16Array(k); let v0 = 0, i0 = 0;
  for (const m of use) {
    const g = m.geometry, a = g.attributes, c = CELL[part(m)], cnt = a.position.count, hair = part(m) === 'opacity';
    for (let i = 0; i < cnt; i++) { const o = v0 + i; for (let j = 0; j < 3; j++) { P[o * 3 + j] = a.position.getComponent(i, j); N[o * 4 + j] = Math.round(a.normal.getComponent(i, j) * 127); } let u = a.uv.getX(i), v = a.uv.getY(i); u -= Math.floor(u); v -= Math.floor(v); U[o * 2] = Math.round(((c[0] + 1 + u * (c[2] - 2)) / SIZE) * 65535); U[o * 2 + 1] = Math.round(((c[1] + 1 + v * (c[3] - 2)) / (SIZE / 2)) * 65535); let s = 0; for (let j = 0; j < 4; j++) { I[o * 4 + j] = a.skinIndex.getComponent(i, j); s += a.skinWeight.getComponent(i, j); } for (let j = 0; j < 4; j++) W[o * 4 + j] = Math.round((a.skinWeight.getComponent(i, j) / (s || 1)) * 255); A[o * 4] = hair ? 6 : a.aPart ? a.aPart.getX(i) : 0; }
    const ix = g.index.array; for (let i = 0; i < ix.length; i++) X[i0 + i] = ix[i] + v0; v0 += cnt; i0 += ix.length;
  } yield;
  const G = new THREE.BufferGeometry(), il = (arr, s, z, norm) => new THREE.InterleavedBufferAttribute(new THREE.InterleavedBuffer(arr, s), z, 0, norm); G.setAttribute('position', new THREE.BufferAttribute(P, 3)); G.setAttribute('normal', il(N, 4, 3, true)); G.setAttribute('uv', new THREE.BufferAttribute(U, 2, true)); G.setAttribute('skinIndex', new THREE.BufferAttribute(I, 4)); G.setAttribute('skinWeight', new THREE.BufferAttribute(W, 4, true)); G.setAttribute('aPart', il(A, 4, 1, false)); G.setIndex(new THREE.BufferAttribute(X, 1)); G.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.95, 0), 1.4);
  r.lods = lodChain(G, [0.012, 0.03, 0.065], { scale: metre(P, n), minTris: 90 }); yield;
  const F = new THREE.BufferGeometry(); for (const q of ['position', 'skinIndex', 'skinWeight']) F.setAttribute(q, G.attributes[q]); F.setIndex(G.index); F.boundingSphere = G.boundingSphere; const ch = lodChain(F, [0.006, 0.018, 0.045], { scale: metre(P, n), minTris: 60 }); r.shad = ch.length > 1 ? ch.slice(1) : ch;
  const t = new THREE.CanvasTexture(cv); t.userData.hwS = 1; t.colorSpace = THREE.SRGBColorSpace; t.flipY = false; t.anisotropy = 4; r.mat = midMaterial(T.name, t, world); recs.set(T.name, r); pics.delete(T.name);
}
// stored positions may be quantised: how many metres is one stored unit? (a standing person is 1.6 to 2 m tall)
function metre(P, n) { let a = 1e9, b = -1e9, c = 1e9, d = -1e9, e = 1e9, f = -1e9; for (let i = 0; i < n; i++) { const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2]; if (x < a) a = x; if (x > b) b = x; if (y < c) c = y; if (y > d) d = y; if (z < e) e = z; if (z > f) f = z; } return 1.78 / Math.max(b - a, d - c, f - e, 1e-6); }

// gives a person the shadow body and, for passers-by, the one-piece version
export function attach(c) {
  // the ball for "is he in the picture" stands around the whole person, in metres; the meshes hang in a node that has its own place and counts in centimetres. (It was a ball of 3 cm at the hips: whoever's hips were out of the picture vanished, the player too when he aimed at the sky)
  const f = c.meshes[0]; c.root.updateWorldMatrix(true, true); const own = new THREE.Matrix4().copy(f.matrixWorld).invert().multiply(c.root.matrixWorld), ball = () => new THREE.Sphere(new THREE.Vector3(0, 0.95, 0), 1.5).applyMatrix4(own); for (const m of c.meshes) { m.castShadow = false; m.boundingSphere = ball(); } c.shade = null; c.mid = null; const r = midOf(c.T); if (!r) { for (const m of c.meshes) m.castShadow = true; return; } const add = (geo, mat, layer) => { const m = new THREE.SkinnedMesh(geo, mat); m.bind(f.skeleton, f.bindMatrix); m.layers.set(layer); m.boundingSphere = ball(); f.parent.add(m); return m; };
  c.shade = add(r.shad[Math.min(c.isPlayer ? 0 : 1, r.shad.length - 1)].geo, dark, 4); c.shade.castShadow = true; c.shade.receiveShadow = false; if (!c.isPlayer) { c.mid = add(r.lods[0].geo, r.mat, 2); c.mid.castShadow = false; c.mid.receiveShadow = true; c.mid.visible = false; }
}

// called by core/view.js for people in view: d = metres to the camera, px = metres per pixel at one metre. (Inside a car the car's own shadow is enough)
export function detail(c, d, px, chain, ref, inCar) {
  if (c.shade === undefined || (c.shade === null && midOf(c.T))) attach(c); const rag = !!c.ragdoll, mid = c.mid && !ref && d * px > (c.isMid ? 0.0135 : 0.0145); if (c.mid) { c.isMid = mid; if (c.mid.visible !== mid) { c.mid.visible = mid; for (const m of c.meshes) m.visible = !mid; } }
  for (const m of c.meshes) m.frustumCulled = !rag; if (c.mid) c.mid.frustumCulled = !rag; if (c.shade) { c.shade.frustumCulled = !rag; c.shade.castShadow = !inCar && d < (c.shadowTo || 45); } else for (const m of c.meshes) m.castShadow = d < (c.shadowTo || 45);
  if (mid) { const L = midOf(c.T).lods; let l = 0; while (l + 1 < L.length && L[l + 1].error < d * px * 1.15) l++; if (c.mid.geometry !== L[l].geo) c.mid.geometry = L[l].geo; return; }
  for (const m of c.meshes) { const G = m.hwG || (m.hwG = m.geometry), ch = chain(G); if (!ch) continue; let l = 0; while (!ref && l + 1 < ch.length && ch[l + 1].error < d * px) l++; if (m.geometry !== ch[l].geo) m.geometry = ch[l].geo; }
}
