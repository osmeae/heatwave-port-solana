// Flames out of the exhaust pipes: a jet of light per side that hangs on the car (particles fall behind it at 200 km/h). One shape, two draws per car, no lamp.
import * as THREE from 'three';
import { DESIGNS } from '../../entities/cardesign.js';

let geo = null, core = null; const jets = new Map();
// a slim drop, one metre long, pointing backwards; the light is in the colours of its points: bright at the pipe, gone at the tip
function drop(fat, white) {
  const R = [[0, 0.5, 1], [0.1, 0.95, 1], [0.26, 1, 0.75], [0.5, 0.72, 0.34], [0.76, 0.36, 0.1], [1, 0.02, 0]], n = 10, P = [], C = [], I = [];
  R.forEach(([z, r, k]) => { for (let i = 0; i < n; i++) { const a = (i / n) * 6.2832; P.push(Math.cos(a) * r * fat, Math.sin(a) * r * fat, -z); const w = white ? k : k * 0.8; C.push(w, w, w); } }); for (let j = 0; j + 1 < R.length; j++) for (let i = 0; i < n; i++) { const a = j * n + i, b = j * n + ((i + 1) % n); I.push(a, b, a + n, b, b + n, a + n); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); g.setIndex(I); g.computeBoundingSphere(); return g;
}
const mat = () => new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, side: THREE.DoubleSide });
export function pipesOf(v) { const D = (DESIGNS[v.type] || {}).pipes, T = v.T; if (!D || !D.length) return { x: T.W * 0.3, y: T.clear + 0.18, z: -T.L / 2 - 0.02 }; const m = (i) => D.reduce((s, q) => s + Math.abs(q[i]), 0) / D.length; return { x: m(0), y: m(1), z: -T.L / 2 + 0.1 }; }
function make(v) {
  geo ||= drop(0.13, false); core ||= drop(0.062, true); const p = pipesOf(v), root = new THREE.Group(), J = { root, m: [], out: mat(), in: mat(), t: 0, k: 0 }; J.in.color.setRGB(3.4, 3.2, 3);
  for (const s of p.x < 0.12 ? [0] : [1, -1]) for (const [g, m] of [[geo, J.out], [core, J.in]]) { const q = new THREE.Mesh(g, m); q.position.set(p.x * s, p.y, p.z); q.renderOrder = 6; root.add(q); J.m.push(q); } v.group.add(root); jets.set(v, J); return J;
}
// call it every frame while it burns; k = how strong, colour = [r, g, b]
export function burn(v, dt, k, colour) {
  const J = jets.get(v) || make(v); J.k = k; J.live = 0.08; J.t += dt; J.root.visible = true; J.out.color.setRGB(...colour); const now = J.t * 47; J.m.forEach((q, i) => { const f = 0.82 + 0.3 * Math.abs(Math.sin(now + i * 2.1)) + Math.random() * 0.22; q.scale.set(0.85 + 0.3 * f, 0.85 + 0.3 * f, (i % 2 ? 0.62 : 1.25) * f * k); });
}
export function tick(dt) { for (const [v, J] of jets) if ((J.live -= dt) <= 0) { J.root.visible = false; if (J.live < -20 || v.stowed) { J.root.removeFromParent(); J.out.dispose(); J.in.dispose(); jets.delete(v); } } }
