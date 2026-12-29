// Soft dark spots where people touch the ground. The sun's shadow and the ambient occlusion are too coarse to hold a shoe on the pavement, and in
// the shade of a house (or on Low and phones, which have no ambient occlusion) there is nothing at all. One draw call for everybody.
import * as THREE from 'three';
import { HWX } from '../core/hooks.js';

const MAX = 3 * 48 + 64, FAR = 40;
export class FootShade {
  constructor(scene) {
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, 0, -1, -1, 0, 1, 1, 0, 1, 1, 0, -1]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    this.a = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4).setUsage(THREE.DynamicDrawUsage); this.b = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('iA', this.a); g.setAttribute('iB', this.b); g.instanceCount = 0; this.g = g;
    const m = new THREE.ShaderMaterial({
      name: 'foot shade', transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
      vertexShader: 'attribute vec4 iA; attribute vec4 iB; varying vec3 vq; void main(){ vec2 d = iB.xy; vec3 p = iA.xyz + vec3(d.x, 0., d.y) * position.z * iB.z + vec3(d.y, 0., -d.x) * position.x * iB.w; vq = vec3(position.xz, iA.w); gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.); }',
      fragmentShader: 'varying vec3 vq; void main(){ float r = dot(vq.xy, vq.xy); if (r > 1.) discard; float f = 1. - r; gl_FragColor = vec4(0., 0., 0., vq.z * f * f); }',
    });
    this.mesh = new THREE.Mesh(g, m); this.mesh.frustumCulled = false; this.mesh.renderOrder = 1; this.mesh.castShadow = false; this.mesh.matrixAutoUpdate = false; this.mesh.name = 'foot shade'; scene.add(this.mesh);
  }
  // people: those in view and near. Their joints are up to date (core/view.js)
  draw(people) {
    const A = this.a.array, B = this.b.array; let n = 0;
    for (const c of people) {
      if (n + 3 > 3 * 48) break; const d = c.hwD; if (d > FAR || c.ragdoll || c.airborne > 0.5 || c.inWater) continue; const fade = Math.min(1, (FAR - d) / 14), s = c.size, k = n * 4; let low = 1e9, mx = 0, mz = 0;
      for (let i = 0; i < 2; i++) { // under each shoe: from ankle to ball. y = where its sole is
        const f = (i ? c.bones.rfoot : c.bones.lfoot).matrixWorld.elements, t = c._toe[i], q = t ? t.matrixWorld.elements : f, o = k + i * 4; let dx = q[12] - f[12], dz = q[14] - f[14]; const l = Math.hypot(dx, dz); if (l > 0.03) { dx /= l; dz /= l; } else { dx = Math.sin(c.heading); dz = Math.cos(c.heading); }
        const y = Math.min(f[13] - c.rig.soleUp[i * 2] * s, q[13] - c.rig.soleUp[i * 2 + 1] * s); A[o] = f[12] + dx * 0.075 * s; A[o + 1] = y; A[o + 2] = f[14] + dz * 0.075 * s; B[o] = dx; B[o + 1] = dz; B[o + 2] = 0.215 * s; B[o + 3] = 0.115 * s; if (y < low) low = y; mx += A[o] / 2; mz += A[o + 2] / 2;
      }
      for (let i = 0; i < 2; i++) { const o = k + i * 4, up = A[o + 1] - low; A[o + 1] = low + 0.012; A[o + 3] = 0.62 * fade * Math.max(0, 1 - up / 0.16); }
      const o = k + 8, p = c.root.position; A[o] = (mx + p.x) / 2; A[o + 1] = low + 0.01; A[o + 2] = (mz + p.z) / 2; A[o + 3] = 0.3 * fade * Math.max(0, 1 - (low - p.y) / 0.5); B[o] = Math.sin(c.heading); B[o + 1] = Math.cos(c.heading); B[o + 2] = 0.42 * s; B[o + 3] = 0.5 * s; n += 3;
    }
    // cheap people (features/crowd.js): one spot under each, drawn out along the step
    for (const q of (HWX.crowd && HWX.crowd.close) || []) { if (n >= MAX) break; const o = n * 4, k = Math.min(1, (FAR - q.cl) / 14); A[o] = q.x; A[o + 1] = q.y + 0.012; A[o + 2] = q.z; A[o + 3] = 0.42 * k; B[o] = Math.sin(q.h); B[o + 1] = Math.cos(q.h); B[o + 2] = q.v > 0.5 ? 0.46 : 0.32; B[o + 3] = 0.34; n++; }
    this.g.instanceCount = n; this.mesh.visible = n > 0; if (!n) return; for (const t of [this.a, this.b]) { t.clearUpdateRanges(); t.addUpdateRange(0, n * 4); t.needsUpdate = true; }
  }
}
