// The depth of the town's big surfaces, drawn before the picture itself. Without it a graphics card paints most of the screen twice or more: a street, then
// the house in front of it, then the house in front of that, each with the full light shader (measured: 2.1 times per pixel). With it the card knows from the
// start what is in front and paints that alone. Only positions, no colour, no texture: a few dozen simple draws.
// Only walls, roofs and floors that stand for good and are never hidden or changed while playing are in here. They lie a hair deeper than the real ones
// (polygon offset), so the picture stays the same down to the pixel. Phones and Apple's own chips sort this out themselves and go without.
import * as THREE from 'three';

const KEYS = /^(facade|roof|road|walk|curb|concrete|grass|pavers|white|clay|terrazzo|vcolor|corrugated|planks|beach|sheet|metal)$/, CELL = 260, BIG = 1.4; // metres: pieces of town that are left out together; the longest side a triangle needs to be worth it

// is this mesh really drawn, wherever it lies in the frame?
const shown = (m) => { for (let p = m; p; p = p.parent) if (p.visible === false || p.hwSkip === true || p.hwHide === true) return false; return true; };

export class Prepass {
  constructor(engine) { this.engine = engine; this.scene = new THREE.Scene(); this.scene.matrixWorldAutoUpdate = false; this.scene.hwGate = true; this.parts = []; this.n = 0; this.mat = new THREE.MeshBasicMaterial({ colorWrite: false, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 4, fog: false }); this.mat.name = 'depth first'; }

  // group: a piece of the town (the city itself, the island, the airport, …) in its final shape (doors and stairs are cut out). skip: meshes that come and go
  // small: meshes smaller than this may be hidden one by one (View.others), so they stay out
  add(group, skip = [], small = 0) {
    const cells = new Map(), from = [], a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), d = new THREE.Vector3(), e = new THREE.Vector3();
    group.traverse((m) => {
      const G = m.geometry, M = m.material, P = G && G.attributes.position; if (!m.isMesh || skip.includes(m) || m.isInstancedMesh || m.isSkinnedMesh || !KEYS.test(m.userData.key || m.name || '') || m.matrixAutoUpdate || !P || !G.index || !P.array.length || Array.isArray(M) || M.transparent || M.alphaTest || M.side !== THREE.FrontSide || !shown(m)) return;
      if (small) { if (!G.boundingSphere) G.computeBoundingSphere(); if (G.boundingSphere.radius < small) return; }
      const I = G.index.array, X = m.matrixWorld; from.push([m, G]);
      for (let t = 0; t < I.length; t += 3) {
        a.fromBufferAttribute(P, I[t]).applyMatrix4(X); b.fromBufferAttribute(P, I[t + 1]).applyMatrix4(X); c.fromBufferAttribute(P, I[t + 2]).applyMatrix4(X);
        const l = Math.max(a.distanceToSquared(b), b.distanceToSquared(c), c.distanceToSquared(a)); if (l < BIG * BIG) continue; const area = d.subVectors(b, a).cross(e.subVectors(c, a)).length() / 2; if (area < 0.35 * BIG) continue;
        const k = Math.floor((a.x + b.x + c.x) / 3 / CELL) + ' ' + Math.floor((a.z + b.z + c.z) / 3 / CELL); let q = cells.get(k); if (!q) cells.set(k, (q = [])); q.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
      }
    });
    const root = new THREE.Group(); root.matrixAutoUpdate = false;
    for (const q of cells.values()) {
      // corners at the same place are used once
      const at = new Map(), p = [], I = []; for (let i = 0; i < q.length; i += 3) { const k = q[i] + ',' + q[i + 1] + ',' + q[i + 2]; let j = at.get(k); if (j === undefined) { j = p.length / 3; at.set(k, j); p.push(q[i], q[i + 1], q[i + 2]); } I.push(j); }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(p), 3)); g.setIndex(new THREE.BufferAttribute(p.length / 3 > 65535 ? new Uint32Array(I) : new Uint16Array(I), 1)); g.computeBoundingSphere();
      const m = new THREE.Mesh(g, this.mat); m.matrixAutoUpdate = false; m.receiveShadow = m.castShadow = false; root.add(m); this.n += I.length / 3;
    }
    if (!root.children.length) return 0; this.scene.add(root); this.parts.push({ root, from, name: group.name || 'town' }); return root.children.length;
  }
  // a surface that is hidden or reshaped after all would leave a hole in the picture: then rather do without its piece of town
  sound(p) { for (const [m, G] of p.from) if (m.geometry !== G || !shown(m)) return false; return true; }
  render(R, camera) {
    if (this.off || !this.parts.length) return; for (const p of this.parts) p.root.visible = this.sound(p);
    const s = R.shadowMap.autoUpdate; R.shadowMap.autoUpdate = false; try { R.render(this.scene, camera); } finally { R.shadowMap.autoUpdate = s; }
  }
}

// worth it here? Chips that draw in tiles (phones, Apple M) do it in hardware
export const helps = (card, phone) => !phone && !/Apple (M|A)\d/i.test(card || '');
