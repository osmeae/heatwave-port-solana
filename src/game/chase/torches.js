// Officers who search at night carry torches: a cone of light from the hand and a bright patch where it falls. No real lights: the same two materials as the searchlight of the
// police helicopter (chase.js), so no new shader. At most four, only near the camera, not on phones.
import * as THREE from 'three';
import { HWX } from '../../core/hooks.js';

const MAX = 4, LEN = 8.5, _a = new THREE.Vector3(), _d = new THREE.Vector3(), UP = new THREE.Vector3(0, -1, 0);
let pool = null;
function make(g) {
  const M = HWX.chase.beamMats && HWX.chase.beamMats(); if (!M) return null; const cone = new THREE.CylinderGeometry(0.03, 1, 1, 12, 1, true).translate(0, -0.5, 0), flat = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  return Array.from({ length: MAX }, () => { const bm = M.bm.clone(), pm = M.pm.clone(), b = new THREE.Mesh(cone, bm), p = new THREE.Mesh(flat, pm); b.frustumCulled = p.frustumCulled = false; b.renderOrder = 12; p.renderOrder = 3; b.visible = p.visible = false; g.engine.scene.add(b, p); return { b, p, cop: null, w: 0 }; });
}
export function torches(g, P) {
  const dark = g.sky.night > 0.35 && P.wanted > 0 && !P.lean; if (!dark && !pool) return; if (!pool && !(pool = make(g))) return; const cam = g.engine.camera.position; let i = 0;
  if (dark) for (const c of P.cops) {
    if (i >= MAX) break; if (!c.alive || c.state === 'down' || c.mode !== 'search' || !c.c.root.visible || c.c.ragdoll || c.pos.distanceToSquared(cam) > 4900) continue; const h = c.c.bones.lhand; if (!h) continue; const T = pool[i++]; h.getWorldPosition(_a); const t = c.t * 1.1 + (c.id2 || 0) * 3, a = c.heading + Math.sin(t) * 0.35, tilt = c.peek ? 0.28 : 0.2 + 0.05 * Math.sin(t * 1.7);
    _d.set(Math.sin(a) * Math.cos(tilt), -Math.sin(tilt), Math.cos(a) * Math.cos(tilt)); const down = Math.min(LEN, (_a.y - c.y) / Math.sin(tilt)); T.b.position.copy(_a); T.b.quaternion.setFromUnitVectors(UP, _d); T.b.scale.set(down * 0.2, down, down * 0.2); T.b.material.uniforms.uI.value = 1.5 * g.sky.night; T.b.visible = true;
    T.p.position.set(_a.x + _d.x * down, c.y + 0.05, _a.z + _d.z * down); T.p.scale.set(down * 0.55, 1, down * 0.75); T.p.rotation.y = a; T.p.material.uniforms.uI.value = 1.1 * g.sky.night; T.p.visible = true;
  }
  if (pool) for (; i < MAX; i++) pool[i].b.visible = pool[i].p.visible = false;
}
