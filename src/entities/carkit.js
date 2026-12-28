// Turns the car meshes of carbuild.js into graphics-card buffers: every kind of car is built once in three levels of detail and shared by all cars.
import * as THREE from 'three';
import { hwPlain, drop } from '../core/vendor-hooks.js';
import { buildCar, buildWheel, buildSteering, RIMS, WHEEL } from './carbuild.js';
import { DESIGNS, TYPES } from './cardesign.js';
import { carAtlas } from './carpaint.js';
import { tankKit } from './tankmodel.js';

export function geometryOf(K) { // Skin -> BufferGeometry, group 0 solid, group 1 glass; 32 bytes per corner
  const n = K.n, g = new THREE.BufferGeometry(), N = new Int16Array(n * 4), C = new Uint8Array(n * 4), M = new Uint8Array(n * 4), T = new Uint16Array(n * 2), b = (x) => (x <= 0 ? 0 : x >= 1 ? 255 : Math.round(x * 255));
  for (let i = 0; i < n; i++) { for (let e = 0; e < 3; e++) { N[i * 4 + e] = Math.round(Math.max(-1, Math.min(1, K.N[i * 3 + e])) * 32767); C[i * 4 + e] = b(Math.sqrt(K.C[i * 4 + e])); } C[i * 4 + 3] = b(K.C[i * 4 + 3]); M[i * 4] = b(K.M[i * 4]); M[i * 4 + 1] = b(K.M[i * 4 + 1]); M[i * 4 + 2] = Math.round((K.M[i * 4 + 2] / 16) * 255); M[i * 4 + 3] = Math.round((K.M[i * 4 + 3] / 16) * 255); for (let e = 0; e < 2; e++) T[i * 2 + e] = Math.round(Math.max(0, Math.min(1, K.T[i * 2 + e])) * 65535); }
  g.setAttribute('position', new THREE.BufferAttribute(K.P.slice(0, n * 3), 3)); g.setAttribute('normal', new THREE.BufferAttribute(N, 4, true)); g.setAttribute('uv', new THREE.BufferAttribute(T, 2, true)); g.setAttribute('cCol', new THREE.BufferAttribute(C, 4, true)); g.setAttribute('cMat', new THREE.BufferAttribute(M, 4, true));
  const I = new Uint16Array(K.I.length + K.G.length); I.set(K.I); I.set(K.G, K.I.length); g.setIndex(new THREE.BufferAttribute(I, 1)); g.addGroup(0, K.I.length, 0); if (K.G.length) g.addGroup(K.I.length, K.G.length, 1); g.computeBoundingSphere(); return g;
}
// the work space of a finished mesh (1.5 MB each) goes back at once; of the far model only the part in use is kept
const done = (K) => { for (const k of ['P', 'N', 'C', 'M', 'T']) drop(K[k]); }, trim = (K) => { for (const [k, s] of [['P', 3], ['N', 3], ['C', 4], ['M', 4], ['T', 2]]) { const a = K[k]; K[k] = a.slice(0, K.n * s); drop(a); } K.cap = K.n; return K; }, once = (K) => { const g = geometryOf(K); done(K); return g; };
const kits = new Map(), rims = new Map(); let steer = null;
export const hasKit = (type) => kits.has(type); // built already? (building one takes a phone longer than a picture)
export function carKit(type) {
  let k = kits.get(type); if (k) return k; if (TYPES[type].tank) { kits.set(type, (k = tankKit(TYPES[type], geometryOf, hwPlain()))); return k; } const T = TYPES[type], D = DESIGNS[type], tiles = carAtlas().tiles(type), lean = hwPlain(), A = lean ? null : buildCar(T, D, 0, tiles), B = buildCar(T, D, 1, tiles), C = buildCar(T, D, 2, tiles), I = A || B, mid = geometryOf(B.skin);
  k = { type, T, D, lods: [A ? geometryOf(A.skin) : mid, mid, geometryOf(C.skin)], seat: I.seat, floorY: I.floor, wheelPos: I.wheel, lampF: I.lampF, lampR: I.lampR, rim: D.wheels || 'five', rimColor: new THREE.Color(D.rim || '#b4b7bb'), tyre: D.tyre || 0.225, inset: 0.03 + (D.tuck ?? 0.025) + (D.tyre || 0.225) / 2, far: trim(C.skin) }; if (A) done(A.skin); done(B.skin); kits.set(type, k); return k;
}
// wheels are shared by all cars with the same rim: 0 close up, 1 from across the street, 2 close up and spinning fast
export function wheelKit(name) { let w = rims.get(name); if (!w) rims.set(name, (w = [once(buildWheel(name, hwPlain() ? 1 : 0)), once(buildWheel(name, 1)), once(buildWheel(name, hwPlain() ? 1 : 0, true))])); return w; }
export const steeringKit = () => (steer ||= once(buildSteering()));
export { WHEEL, RIMS };
