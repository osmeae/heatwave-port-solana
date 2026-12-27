// Bullets and cars. Tyres go flat one by one, the engine and the tank take more harm than a door, every hit leaves a hole that stays on the car
// (cracks on glass), and drivers under fire step on it, or leave a car that burns or has lost a tyre.
//   HWX.tyreRay(o, dir, max, not)      the first wheel in the way of a bullet            HWX.shootTyre(v, i, at, dir, by)
//   HWX.shootCar(v, o, dir, at, D, by) a bullet of the player hits the body              HWX.carHole(v, o, dir)  only the mark
//   HWX.stray(v, o, dir, at, by)       a bullet of somebody else hits the player's car   HWX.carHoles.clear(v)
import * as THREE from 'three';
import { HWX } from '../core/hooks.js';
import { carKit } from '../entities/carkit.js';

const V = () => new THREE.Vector3(), O = V(), D = V(), P = V(), N = V(), Q = new THREE.Quaternion(), Z = new THREE.Vector3(0, 0, 1), M = new THREE.Matrix4(), I = new THREE.Matrix4(), NONE = new THREE.Matrix4().makeScale(0, 0, 0);
const W = 0.14; // half the width of a tyre
let g = null, metal = null, glass = null, next = 0; const MAX = 160, list = [];

// where a ray enters a wheel lying on its side along x, in metres; null when it misses
function wheel(ox, oy, oz, dx, dy, dz, x, y, z, r) {
  oy -= y; oz -= z; let a = -1e9, b = 1e9; if (Math.abs(dx) < 1e-6) { if (Math.abs(ox - x) > W) return null; } else { const p = (x - W - ox) / dx, q = (x + W - ox) / dx; a = Math.min(p, q); b = Math.max(p, q); }
  const A = dy * dy + dz * dz, B = oy * dy + oz * dz, C = oy * oy + oz * oz - r * r; if (A < 1e-9) { if (C > 0) return null; } else { const k = B * B - A * C; if (k < 0) return null; const s = Math.sqrt(k); a = Math.max(a, (-B - s) / A); b = Math.min(b, (-B + s) / A); }
  return b >= a && b > 0 ? Math.max(a, 0) : null;
}
HWX.tyreRay = (o, d, max, not) => {
  let best = null;
  for (const v of g.vehicles.list) {
    if (v === not || v.stowed || v.T.solid || !v.wheels.length) continue; const p = v.group.position, x = p.x - o.x, y = p.y + 0.4 - o.y, z = p.z - o.z, t = x * d.x + y * d.y + z * d.z, R = v.T.L * 0.6;
    if (t < -R || t > max + R || x * x + y * y + z * z - t * t > R * R) continue;
    I.copy(v.group.matrixWorld).invert(); O.copy(o).applyMatrix4(I); D.copy(d).transformDirection(I);
    for (let i = 0; i < Math.min(4, v.wheels.length); i++) { const w = v.wheels[i], q = w.pivot.position, k = wheel(O.x, O.y, O.z, D.x, D.y, D.z, q.x, q.y, q.z, w.r || v.T.r); if (k !== null && k < max + 0.3 && (!best || k < best.t)) best = { v, i, t: k }; }
  }
  return best;
};

// ---------------------------------------------------------------- marks
// the nearest bit of bodywork on the ray, in the car's own space (the physics only knows boxes, a hole has to sit on the sheet metal)
function skin(v) {
  const m = v.model; if (!m) return null; const geo = m.hitGeo || (m.fleet && !m.hero ? carKit(v.type).lods[1] : null); if (!geo) return null;
  const p = geo.attributes.position.array, ix = geo.index.array, cut = geo.groups[1] ? geo.groups[1].start : 1e9, ox = O.x, oy = O.y, oz = O.z, dx = D.x, dy = D.y, dz = D.z; let bt = 1e9, bi = -1;
  for (let k = 0; k < ix.length; k += 3) {
    const a = ix[k] * 3, b = ix[k + 1] * 3, c = ix[k + 2] * 3, ax = p[a], ay = p[a + 1], az = p[a + 2], e1x = p[b] - ax, e1y = p[b + 1] - ay, e1z = p[b + 2] - az, e2x = p[c] - ax, e2y = p[c + 1] - ay, e2z = p[c + 2] - az;
    const hx = dy * e2z - dz * e2y, hy = dz * e2x - dx * e2z, hz = dx * e2y - dy * e2x, det = e1x * hx + e1y * hy + e1z * hz; if (det < 1e-9) continue; // seen from behind
    const sx = ox - ax, sy = oy - ay, sz = oz - az, u = sx * hx + sy * hy + sz * hz; if (u < 0 || u > det) continue; const qx = sy * e1z - sz * e1y, qy = sz * e1x - sx * e1z, qz = sx * e1y - sy * e1x, w = dx * qx + dy * qy + dz * qz; if (w < 0 || u + w > det) continue;
    const t = (e2x * qx + e2y * qy + e2z * qz) / det; if (t > 0 && t < bt) { bt = t; bi = k; }
  }
  if (bi < 0) return null; const a = ix[bi] * 3, b = ix[bi + 1] * 3, c = ix[bi + 2] * 3; P.set(ox + dx * bt, oy + dy * bt, oz + dz * bt);
  N.set(p[b] - p[a], p[b + 1] - p[a + 1], p[b + 2] - p[a + 2]).cross(O.set(p[c] - p[a], p[c + 1] - p[a + 1], p[c + 2] - p[a + 2])).normalize(); if (N.dot(D) > 0) N.negate(); return { glass: bi >= cut };
}
function crackTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 128; const h = c.getContext('2d'); h.translate(64, 64); h.strokeStyle = 'rgba(235,245,250,.85)';
  for (let i = 0; i < 13; i++) { const a = (i / 13) * 6.283 + Math.random() * 0.35, L = 26 + Math.random() * 34; h.lineWidth = 1.3; h.beginPath(); h.moveTo(0, 0); let x = 0, y = 0; for (let s = 1; s <= 4; s++) { const q = a + (Math.random() - 0.5) * 0.35, l = (L * s) / 4; x = Math.cos(q) * l; y = Math.sin(q) * l; h.lineTo(x, y); } h.stroke(); }
  h.lineWidth = 0.9; for (const r of [9, 17, 28]) { h.beginPath(); for (let i = 0; i <= 13; i++) { const a = (i / 13) * 6.283, q = r * (0.85 + Math.random() * 0.3); h[i ? 'lineTo' : 'moveTo'](Math.cos(a) * q, Math.sin(a) * q); } h.stroke(); }
  h.fillStyle = 'rgba(240,248,252,.75)'; h.beginPath(); h.arc(0, 0, 7, 0, 7); h.fill(); h.fillStyle = 'rgba(5,6,8,.95)'; h.beginPath(); h.arc(0, 0, 3.4, 0, 7); h.fill(); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
function build() {
  const H = g.fx.holes, make = (mat, name) => { const m = new THREE.InstancedMesh(H.geometry, mat, MAX); m.name = name; m.count = 0; m.frustumCulled = false; m.castShadow = m.receiveShadow = false; g.engine.scene.add(m); return m; };
  metal = make(H.material, 'car-holes'); const c = H.material.clone(); c.map = crackTexture(); glass = make(c, 'car-cracks'); for (let i = 0; i < MAX; i++) list.push({ v: null, m: new THREE.Matrix4(), g: false });
}
HWX.carHole = (v, o, dir) => {
  if (!v.T || !metal || v.stowed || g.engine.camera.position.distanceToSquared(v.group.position) > 6400) return; v.group.updateWorldMatrix(true, false); I.copy(v.group.matrixWorld).invert(); O.copy(o).applyMatrix4(I); D.copy(dir).transformDirection(I);
  const s = skin(v); if (!s) return; const h = list[next++ % MAX]; h.v = v; h.g = s.glass; const k = s.glass ? 2 + Math.random() * 0.9 : 0.34 + Math.random() * 0.14; Q.setFromUnitVectors(Z, N); h.m.compose(P.addScaledVector(N, 0.006), Q.multiply(new THREE.Quaternion().setFromAxisAngle(Z, Math.random() * 6.283)), O.setScalar(k)); return s;
};
HWX.carHoles = { list, clear(v) { for (const h of list) if (!v || h.v === v) h.v = null; } };

// ---------------------------------------------------------------- harm
const traffic = (v) => v.ai && v.ai.path && !v.ai.cop;
function leave(v) { // the driver jumps out and runs, the car rolls on by itself
  if (traffic(v)) g.traffic.driverOut(v);
}
HWX.driverOut = leave;
HWX.shootCar = (v, o, dir, at, dmg, by) => {
  if (!v.T) { v.health -= dmg * 1.4; return; } // a helicopter: no engine room, no tank, no doors to look for
  I.copy(v.group.matrixWorld).invert(); P.copy(at).applyMatrix4(I); const T = v.T, z = P.z / T.L, low = P.y < T.H * 0.62; let k = T.armour ? 0 : 2.1; if (!T.armour && low) k *= z > 0.24 ? 1.45 : z < -0.3 ? 1.7 : 1; // the engine, the tank
  const was = v.health; v.health -= dmg * k * (v.isPolice ? 0.8 : 1); v.hwShot = 1; HWX.carHole(v, o, dir); if (T.armour) return;
  if (v.health < 100 && was >= 100) g.audio.play('crunch', { pos: v.group.position, vol: 0.5 }); else if (v.health <= 0 && v.hwFz) v.hwFz = Math.min(v.hwFz, v.burnT + 0.25); // it burns already: one more bullet is enough
  if (traffic(v)) { v.ai.hwPan = Math.max(v.ai.hwPan || 0, 8); if (v.health < 330) leave(v); }
};
HWX.shootTyre = (v, i, at, dir, by) => {
  v.lastShooter = by; const n = v.puncture(i); if (!n) { if (HWX.cb) HWX.cb.car(v, at, dir, 3); return false; }
  g.audio.play('tyrepop', { pos: at });
  for (let k = 0; k < 9; k++) g.fx.smoke.emit(at, N.set((Math.random() - 0.5) * 2.4 - dir.x, 0.3 + Math.random() * 0.9, (Math.random() - 0.5) * 2.4 - dir.z), 0.7 + Math.random() * 0.5, 0.12, 0.7, [0.62, 0.6, 0.57, 0.5], [0.7, 0.68, 0.65, 0], 2.2, -0.2);
  if (!v.kinematic && Math.abs(v.speed) > 9) { const s = Math.sign(v.wheelDefs[i].x), a = v.body.angvel(); v.body.setAngvel({ x: a.x, y: a.y + s * Math.min(0.9, Math.abs(v.speed) * 0.02), z: a.z }, true); } // it jerks to the side of the bang
  if (traffic(v)) { v.ai.flat = 1; v.ai.hwPan = 0; }
  return true;
};
// bullets that miss you in your car can hit a tyre: officers at four stars and soldiers aim for them
HWX.stray = (v, o, dir, at, by) => {
  const s = by && by.soldier ? 0.5 : g.police.wanted >= 4 ? 0.3 : 0; if (!s || v.T.solid) return; const T = HWX.tyreRay(o, dir, 200, null); if (T && T.v === v && Math.random() < s && HWX.shootTyre(v, T.i, at, dir, by)) g.hud.notify('They shot out a tyre!');
};

HWX.boot.push((G) => { g = G; build(); });
HWX.tick.push(() => {
  let a = 0, b = 0; for (const h of list) {
    const v = h.v; if (!v) continue; if (v.stowed || !v.group.parent) { h.v = null; continue; } v.group.updateWorldMatrix(true, false); const m = h.g ? glass : metal; m.setMatrixAt(h.g ? b++ : a++, v.group.visible ? M.multiplyMatrices(v.group.matrixWorld, h.m) : NONE);
  }
  if (metal && (a || metal.count)) { metal.count = a; metal.instanceMatrix.needsUpdate = true; } if (glass && (b || glass.count)) { glass.count = b; glass.instanceMatrix.needsUpdate = true; }
});
