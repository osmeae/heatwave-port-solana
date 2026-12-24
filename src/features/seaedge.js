// The end of the map at sea is not an invisible line:
//   boats      a line of yellow buoys marks the end of the coastal waters; behind it the sea is rough and the boat is turned back (features/boats.js)
//   swimmers   far out a shark turns up, circles closer and closer, and bites whoever stays in the water
import * as THREE from 'three';
import { HWX } from '../core/hooks.js';
import { clamp, damp, angWrap } from '../core/utils.js';
import { SEA } from './boats.js';

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(0, 0, 0, 'YXZ'), _p = new THREE.Vector3(), _s = new THREE.Vector3(1, 1, 1);
let g = null, buoys = null, lamps = null, spots = [], shark = null, bufT = 0;

function merged(parts) { // [geometry, colour] …  -> one geometry with vertex colours
  const P = [], N = [], C = [], I = []; for (const [G, c] of parts) { const a = G.attributes.position, n = G.attributes.normal, o = P.length / 3; for (let i = 0; i < a.count; i++) { P.push(a.getX(i), a.getY(i), a.getZ(i)); N.push(n.getX(i), n.getY(i), n.getZ(i)); C.push(...(typeof c === 'function' ? c(a.getX(i), a.getY(i), a.getZ(i)) : c)); } if (G.index) for (let i = 0; i < G.index.count; i++) I.push(o + G.index.getX(i)); else for (let i = 0; i < a.count; i++) I.push(o + i); }
  const g1 = new THREE.BufferGeometry(); g1.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g1.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g1.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); g1.setIndex(I); return g1;
}
const cyl = (r0, r1, y0, y1, n = 14) => { const G = new THREE.CylinderGeometry(r1, r0, y1 - y0, n); G.translate(0, (y0 + y1) / 2, 0); return G; };

// a shark of four metres, nose along +z. The body is lofted from oval rings; back dark, belly light
function sharkGeo() {
  const R = [[2.0, 0.02, 0.02, 0], [1.85, 0.13, 0.1, 0.02], [1.5, 0.26, 0.22, 0], [1.0, 0.36, 0.36, 0], [0.4, 0.4, 0.43, 0], [-0.3, 0.33, 0.38, 0.02], [-0.95, 0.2, 0.25, 0.05], [-1.5, 0.085, 0.13, 0.08], [-1.85, 0.05, 0.07, 0.1]], n = 14, P = [], I = []; for (const [z, w, h, y] of R) for (let k = 0; k < n; k++) { const a = (k / n) * 6.2832; P.push(Math.sin(a) * w, y + Math.cos(a) * h, z); } for (let r = 0; r + 1 < R.length; r++) for (let k = 0; k < n; k++) { const a = r * n + k, b = r * n + ((k + 1) % n), c = a + n, d = b + n; I.push(a, c, b, b, c, d); }
  const body = new THREE.BufferGeometry(); body.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); body.setIndex(I); body.computeVertexNormals(); const grey = [0.05, 0.06, 0.068], light = [0.5, 0.52, 0.51];
  const fin = (pts, t) => { const Q = [], J = [], m = pts.length; for (const s of [1, -1]) for (const [x, y, z, e = 1] of pts) Q.push(x + s * t * e, y, z); for (let i = 1; i + 1 < m; i++) { J.push(0, i, i + 1, m, m + i + 1, m + i); } const G = new THREE.BufferGeometry(); G.setAttribute('position', new THREE.Float32BufferAttribute(Q, 3)); G.setIndex(J); G.computeVertexNormals(); return G; }, side = (s) => { const G = fin([[0, 0, 0.35], [0, -0.05, -0.15], [0, -0.98, -0.45], [0, -0.9, -0.12]], 0.02); G.rotateZ(s * 1.15); G.translate(s * 0.28, -0.12, 0.75); return G; };
  return merged([[body, (x, y) => { const k = clamp((y + 0.12) / 0.16, 0, 1); return grey.map((c, i) => light[i] + (c - light[i]) * k); }], [fin([[0, 0.36, 0.5], [0, 0.36, -0.14], [0, 1.02, -0.36], [0, 1.08, -0.24]], 0.025), grey], [fin([[0, 0.1, -1.72], [0, 0.88, -2.35], [0, 0.72, -2.42], [0, 0.12, -1.98], [0, -0.42, -2.18], [0, -0.38, -2.06]], 0.02), grey], [side(1), grey], [side(-1), grey]]);
}

HWX.boot.push((G) => {
  g = G; const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.05, side: THREE.DoubleSide }); G.world.setupMaterial(mat); const Y = [0.95, 0.66, 0.05], D = [0.1, 0.1, 0.1];
  const b = merged([[cyl(0.75, 0.95, -0.7, 0.35), Y], [cyl(0.95, 0.9, 0.35, 0.5), D], [cyl(0.5, 0.16, 0.5, 2.3, 10), Y], [cyl(0.2, 0.2, 2.3, 2.45, 10), D]]); const W2 = SEA.x1 - SEA.x0, H = SEA.z1 - SEA.z0, add = (x, z) => spots.push([x, z, Math.random() * 6.28]), n = Math.round(W2 / 75), m = Math.round(H / 75);
  for (let i = 0; i < n; i++) { add(SEA.x0 + (i / n) * W2, SEA.z0); add(SEA.x1 - (i / n) * W2, SEA.z1); } for (let i = 0; i < m; i++) { add(SEA.x1, SEA.z0 + (i / m) * H); add(SEA.x0, SEA.z1 - (i / m) * H); }
  const mk = (geo, mt, k, name) => { const q = new THREE.InstancedMesh(geo, mt, k); q.name = name; q.count = 0; q.frustumCulled = false; q.visible = false; G.engine.scene.add(q); return q; }; buoys = mk(b, mat, 60, 'sea-buoys'); lamps = mk(new THREE.SphereGeometry(0.16, 8, 6), new THREE.MeshBasicMaterial({ color: new THREE.Color(6, 4, 0.8), fog: true }), 60, 'sea-buoy-lamps');
  shark = { m: new THREE.Mesh(sharkGeo(), mat), on: false, x: 0, y: 0, z: 0, h: 0, a: 0, r: 30, t: 0, bite: 0, far: 0, lunge: 0 }; shark.m.visible = false; shark.m.name = 'shark'; G.engine.scene.add(shark.m); HWX.shark = shark;
});

// is there land within `r` metres?
const coast = (x, z, r) => { for (let i = 0; i < 12; i++) { const a = (i / 12) * 6.283; for (const k of [0.35, 0.7, 1]) if (!HWX.water.isWater(x + Math.sin(a) * r * k, z + Math.cos(a) * r * k)) return true; } return false; };
let lookT = 0, outAt = false;
HWX.tick.push((G, dt) => {
  if (!g || G.state !== 'play') return; const cam = G.cam.cam.position, W = HWX.water, t = performance.now() / 1000; if (!W) return;
  // buoys near the camera, they bob and lean with the waves
  if ((bufT -= dt) <= 0) { bufT = 0.4; near.length = 0; for (const s of spots) if ((s[0] - cam.x) ** 2 + (s[1] - cam.z) ** 2 < 640000 && near.length < 60) near.push(s); } const on = near.length > 0; buoys.visible = lamps.visible = on; if (on) { let n = 0; const blink = t % 3 < 0.35; for (const [x, z, p] of near) { const y = W.surfaceY(x, z); _e.set(Math.sin(t * 1.1 + p) * 0.13, p, Math.cos(t * 0.9 + p) * 0.12); _m.compose(_p.set(x, y + Math.sin(t * 1.3 + p) * 0.12, z), _q.setFromEuler(_e), _s.setScalar(1)); buoys.setMatrixAt(n, _m); _p.set(0, 2.56, 0).applyMatrix4(_m); lamps.setMatrixAt(n, _m.makeTranslation(_p.x, _p.y, _p.z)); n++; } buoys.count = n; lamps.count = blink ? n : 0; buoys.instanceMatrix.needsUpdate = lamps.instanceMatrix.needsUpdate = true; }
  // the shark
  const p = G.player, S = shark, swim = p.state === 'swim', me = p.renderPos; if ((lookT -= dt) <= 0) { lookT = 0.7; outAt = swim && !coast(me.x, me.z, 210); }
  if (!G.paused) S.far = swim && outAt && !G.cheats.god ? S.far + dt : Math.max(0, S.far - dt * 3); if (!S.on) { if (S.far < 7) return; S.on = true; S.a = Math.random() * 6.28; S.r = 34; S.t = 0; S.bite = 0; S.lunge = 0; S.x = me.x + Math.sin(S.a) * 34; S.z = me.z + Math.cos(S.a) * 34; S.y = W.seaY - 1.6; S.m.visible = true; G.hud.subtitle('Something big is circling you. <b>Get out of the water!</b>', 5); G.audio.play('wanted', {}); }
  S.t += dt; const away = !swim || S.far <= 0; let tx, tz, ty, v; if (away) { S.r += dt * 7; tx = me.x + Math.sin(S.a) * S.r; tz = me.z + Math.cos(S.a) * S.r; ty = W.seaY - 1.2 - (S.r - 10) * 0.05; v = 6; S.a += dt * 0.15; if (S.r > 60) { S.on = false; S.m.visible = false; return; } }
  else if (S.lunge > 0) { S.lunge -= dt; tx = me.x; tz = me.z; ty = Math.max(me.y + 0.75, W.seaY - 5); v = 8.5; if (Math.hypot(S.x - me.x, S.z - me.z) < 1.9 && Math.abs(S.y - ty) < 1.6) { S.lunge = 0; S.bite = 4.5; S.r = 13; p.damage(38, null, null, 'shark'); G.cam.shake(0.8); G.audio.play('splash', { pos: me, vol: 1 }); G.audio.play('bodyhit', { pos: me, vol: 0.9 }); for (let i = 0; i < 26; i++) G.fx.smoke.emit(_p.set(me.x, W.seaY + 0.15, me.z).clone(), new THREE.Vector3((Math.random() - 0.5) * 6, 1.5 + Math.random() * 3.5, (Math.random() - 0.5) * 6), 1, 0.25, 1.6, i % 3 ? [0.92, 0.95, 1, 0.6] : [0.6, 0.05, 0.05, 0.6], [0.8, 0.8, 0.85, 0], 1, 7); } }
  else { S.r = Math.max(7, S.r - dt * 1.7); S.bite -= dt; S.a += (dt * 5.2) / Math.max(7, S.r); tx = me.x + Math.sin(S.a) * S.r; tz = me.z + Math.cos(S.a) * S.r; ty = W.seaY - 0.58; v = 6.5; if (S.r <= 9 && S.bite <= 0 && S.t > 9) S.lunge = 4; }
  const dx = tx - S.x, dz = tz - S.z, d = Math.hypot(dx, dz), want = Math.atan2(dx, dz); S.h += clamp(angWrap(want - S.h), -2.6 * dt, 2.6 * dt); const sp = Math.min(v, d * 2.2 + 1.5); S.x += Math.sin(S.h) * sp * dt; S.z += Math.cos(S.h) * sp * dt; S.y = damp(S.y, ty, 1.8, dt); if (!W.isWater(S.x, S.z)) { S.far = 0; }
  S.m.scale.setScalar(1.2); S.m.position.set(S.x, S.y, S.z); S.m.rotation.set(0, S.h + Math.sin(t * (3.4 + sp * 0.5)) * 0.13, clamp(angWrap(want - S.h) * 0.4, -0.35, 0.35), 'YXZ'); S.m.updateMatrixWorld();
});
const near = [];
