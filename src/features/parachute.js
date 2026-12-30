// Jumping out of an aircraft: free fall, then a steerable parachute. It opens by itself before it is too late, so nobody dies for not knowing the key.
import * as THREE from 'three';
import { HWX } from '../core/hooks.js';
import { GROUPS, membership } from '../world/physics.js';
import { clamp, lerp, damp, smooth, angDamp } from '../core/utils.js';
import { hwKcc } from '../game/locomotion.js';
import { rotWorld } from '../entities/characters.js';
import { Geo, lin } from './aircraft-shape.js';
import { flutter } from './flight-audio.js';

const V = () => new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0), _a = V(), _b = V(), _f = V(), _r = V(), _w = V(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _e = new THREE.Euler(0, 0, 0, 'YXZ');
const LINES = 6.1; // canopy height over the harness
const S = { on: false, out: false, open: 0, t: 0, v: V(), turn: 0, brake: 0, fwd: 0, agl: 99, n: 0, flare: 2.4, gone: 0, mesh: null, pack: null, D: 5, swing: 0, lean: 0 };

// a square gliding canopy with nine air cells, its lines and the two straps
export function canopyGeo() {
  const G = new Geo(true), C = ['#ff2e86', '#ff5a4a', '#ff8a26', '#ffc93a', '#f6f3ea', '#ffc93a', '#ff8a26', '#ff5a4a', '#ff2e86'].map(lin), dark = lin('#1a1024'), cell = (a) => Math.min(8, Math.max(0, Math.floor(((a + 1) / 2) * 9)));
  const P = (a, c, top) => { const t = a * 0.92, R = 4.1, th = 0.62 * (0.2969 * Math.sqrt(c) - 0.126 * c - 0.3516 * c * c + 0.2843 * c ** 3 - 0.1036 * c ** 4) * 2.4, b = 0.075 * Math.abs(Math.sin(((a + 1) / 2) * 9 * Math.PI)) * Math.sin(Math.PI * Math.min(1, c * 1.3 + 0.12)), h = R + (top ? th + b : -0.05 - b * 0.4); return [Math.sin(t) * h, Math.cos(t) * h - R - (1 - Math.cos(a * 1.2)) * 0.25, 1.25 - c * 2.6]; };
  for (let k = 0; k < 9; k++) { const a0 = -1 + (2 * k) / 9, a1 = a0 + 2 / 9; for (const top of [true, false]) G.surf(4, 8, (u, v) => P(lerp(a0, a1, u), v, top), top ? C[k] : C[k].map((x) => x * 0.72), { dir: [0, top ? 1 : -1, 0] }); G.surf(3, 1, (u, v) => { const a = lerp(a0, a1, u), p = P(a, 0.02, true), q = P(a, 0.02, false); return p.map((x, i) => lerp(x, q[i], v)); }, dark, { dir: [0, 0, 1] }); }
  for (const s of [1, -1]) { for (let k = 0; k < 5; k++) for (const c of [0.12, 0.55, 0.9]) { const p = P(s * (0.1 + k * 0.215), c, false); G.tube([p, [s * 0.24, -LINES + 0.95, 0.06 - c * 0.12]], 0.007, 3, dark, false); } G.tube([[s * 0.24, -LINES + 0.95, 0], [s * 0.17, -LINES + 0.05, 0]], 0.02, 4, dark, false); }
  void cell; return G.build();
}
const packGeo = () => { const G = new Geo(true), a = lin('#2b1459'), b = lin('#ff8a26'); G.pill([0, 0, 0], [0.17, 0.24, 0.085], 0.4, a, 10); G.pill([0, 0.05, -0.05], [0.13, 0.1, 0.06], 0.4, b, 8); return G.build(); };

const active = (p) => S.on && p.state === 'foot';
function end(p) { S.on = false; S.gone = S.out ? 1.5 : 0; S.open = 0; if (S.pack) S.pack.visible = false; if (p && p.c) { p.c.root.rotation.x = p.c.root.rotation.z = 0; } }
// v = speed of the aircraft at the moment of leaving it
function give(p, v) {
  const g = p.g; if (!S.mesh) { const m = g.world.mats.m.vcolor; S.mesh = new THREE.Mesh(canopyGeo(), m); S.mesh.castShadow = true; S.pack = new THREE.Mesh(packGeo(), m); g.engine.scene.add(S.mesh, S.pack); }
  Object.assign(S, { on: true, out: false, open: 0, t: 0, turn: 0, brake: 0, fwd: 0, n: 0, flare: 2.4, gone: 0, swing: 0, lean: 0, agl: 99, D: 5 }); S.v.copy(v); S.mesh.visible = false; S.pack.visible = true; p.grounded = false; p.airT = 0.2; p.vy = v.y;
}
function deploy(p) { if (S.out) return; S.out = true; S.mesh.visible = true; flutter(p.g.audio, null); p.g.cam.shake(0.45); S.flap = 1; }
const floorAt = (p) => { const P = p.curP, y = p.g.physics.groundY(P.x, P.z, P.y + 1.5), W = HWX.water; if (W && W.isWater && W.isWater(P.x, P.z)) { const s = W.surfaceY(P.x, P.z); if (Number.isFinite(s)) return Math.max(y, s); } return y; };

HWX.pIn.push((p, dt, inp) => {
  if (!S.on) return false; if (p.state !== 'foot') { end(p); return false; }
  const T = inp.touch, d = (k) => inp.down(k), tx = (d('d') || d('arrowright') ? 1 : 0) - (d('a') || d('arrowleft') ? 1 : 0) + (T.active ? T.mx : 0), ty = (d('w') || d('arrowup') ? 1 : 0) - (d('s') || d('arrowdown') ? 1 : 0) + (T.active ? T.my : 0);
  S.turn = damp(S.turn, clamp(tx, -1, 1), 4, dt); S.fwd = damp(S.fwd, clamp(ty, 0, 1), 3, dt); S.brake = damp(S.brake, clamp(-ty, 0, 1), 5, dt); p.aiming = false; p.turnRate = 0;
  if (!S.out && S.t > 0.35 && (inp.hit(' ') || inp.hit('space') || inp.hit('jump') || inp.hit('f') || inp.hit('enter'))) deploy(p); return true;
});
HWX.pPhys.push((p, h) => {
  if (!active(p)) return false; const g = p.g, v = S.v; S.t += h; if (S.t > 0.3 && S.n-- <= 0) { S.n = 5; S.agl = Math.max(0, p.body.translation().y - floorAt(p)); }
  if (!S.out) {
    const vt = lerp(50, 64, S.fwd); v.y -= 9.81 * h * (1 - Math.min(1, (Math.min(0, v.y) / vt) ** 2)) + Math.max(0, -v.y - vt) * h; p.heading -= S.turn * 1.5 * h; const hs = lerp(6, 19, S.fwd), k = 1 - Math.exp(-0.45 * h); v.x += (Math.sin(p.heading) * hs - v.x) * k; v.z += (Math.cos(p.heading) * hs - v.z) * k;
    if (S.agl < 30 + v.y * v.y * 0.026 && S.t > 0.45) deploy(p);
  } else {
    S.open = Math.min(1, S.open + h / 1.1); const o = S.open; let sink = lerp(4.3, 7.6, S.fwd) - 1.3 * S.brake, sp = lerp(9.2, 14, S.fwd) - 4.2 * S.brake; if (S.brake > 0.5 && S.agl < 9 && S.flare > 0) { S.flare -= h; sink = 0.9; } if (S.agl < 2.2) sink = Math.min(sink, 3.2);
    p.heading -= S.turn * 0.95 * h * (0.4 + 0.6 * o); const lim = 34 * h, dy = clamp((-sink - v.y) * (1 - Math.exp(-(0.8 + 2.6 * o) * h)), -lim, lim); v.y += dy; const k = 1 - Math.exp(-(0.5 + 0.9 * o) * h); v.x += (Math.sin(p.heading) * sp - v.x) * k; v.z += (Math.cos(p.heading) * sp - v.z) * k;
  }
  p.grounded = false; if (S.t < 0.35) { const t = p.body.translation(); p.vel.set(v.x, 0, v.z); p.vy = v.y; p.body.setNextKinematicTranslation({ x: t.x + v.x * h, y: t.y + v.y * h, z: t.z + v.z * h }); return true; } // clear of the aircraft first
  hwKcc(p, { x: v.x * h, y: v.y * h, z: v.z * h }, g.physics.R.QueryFilterFlags.EXCLUDE_SENSORS, membership(65535, GROUPS.STATIC | GROUPS.CAR | GROUPS.PROP));
  const mv = p.cc.computedMovement(), t = p.body.translation(), gr = p.cc.computedGrounded(); if (Math.hypot(mv.x, mv.z) < Math.hypot(v.x, v.z) * h * 0.5) { v.x *= 0.6; v.z *= 0.6; } p.vel.set(v.x, 0, v.z); p.vy = v.y; p.body.setNextKinematicTranslation({ x: t.x + mv.x, y: t.y + mv.y, z: t.z + mv.z });
  if (gr) { p.grounded = true; if (v.y < -8.5 && HWX.falls) HWX.falls.landQ(p, g); else { const c = p.c; c.dip = Math.max(c.dip || 0, 0.45); g.audio.footstep(p.renderPos, 3); p.vel.multiplyScalar(0.45); } p.vy = -0.5; end(p); }
  else if (S.agl <= 0.05) { p.vy = Math.max(v.y, -3); end(p); } // into the water: swimming takes over
  return true;
});
HWX.pUpd.push((p, dt, al) => {
  if (!active(p)) return false; const c = p.c; p.renderPos.lerpVectors(p.prevP, p.curP, al); c.root.position.copy(p.renderPos); c.heading = p.heading; c.root.rotation.set(0, p.heading, 0); c.speed = damp(c.speed || 0, 0, 6, dt); c.air = damp(c.air || 0, 1, 9, dt); c.aimW = damp(c.aimW || 0, 0, 10, dt); c.aim = null; c.look = null; c.turnRate = 0; c._fd = 0; p._apx = p.curP.y; p.airT += dt; return true;
});
const rot = (b, ax, a) => { if (b) rotWorld(b, ax, a); };
HWX.pPost.push((p, dt) => {
  if (!active(p)) return; const c = p.c, B = c.bones, k = smooth(0, 0.7, S.t), o = smooth(0.1, 0.8, S.open), a = c.air || 0, h = p.heading, tm = performance.now() / 1e3; _r.set(-Math.cos(h), 0, Math.sin(h)); _f.set(Math.sin(h), 0, Math.cos(h));
  // limbs: spread like a skydiver, then hanging in the harness with the hands on the steering lines
  const fl = 1 - o, w = Math.sin(tm * 7) * 0.05 * fl; for (const s of [1, -1]) { const L = s > 0, u = L ? B.lup : B.rup, fo = L ? B.lfore : B.rfore, th = L ? B.lthigh : B.rthigh, ca = L ? B.lcalf : B.rcalf, pull = S.brake * 0.9 + Math.max(0, -s * S.turn) * 0.8; rot(u, _f, s * (k * (1.2 * fl + 2.65 * o - pull * o * 0.8) + w)); rot(fo, _f, s * k * (0.75 * fl - 0.35 * o + pull * o * 0.9)); rot(th, _r, k * (-0.1 * fl + (0.42 - S.fwd * 0.1) * o) - 0.6 * a * k); rot(th, _f, s * 0.2 * k * fl); rot(ca, _r, -(k * (0.95 * fl + 0.55 * o) - a * k) + Math.sin(tm * 3 + s) * 0.03); }
  rot(B.spine1, _r, 0.22 * k * fl); rot(B.head, _r, 0.45 * k * fl);
  S.lean = damp(S.lean, S.turn, 2.2, dt); S.swing = damp(S.swing, (S.brake - S.fwd * 0.7) * 0.22 + (S.out && S.open < 1 ? -0.5 * (1 - S.open) : 0), 2.5, dt);
  // the whole body tips forward around the hips in free fall and swings under the canopy later
  const R = c.root, py = lerp(0.95, LINES + 1.3, o); _q.setFromEuler(_e.set(k * fl * lerp(1.38, 1.75, S.fwd) + S.swing * o, h, S.lean * (0.35 * fl + 0.42 * o))); _a.set(0, py, 0).applyQuaternion(_q); R.quaternion.copy(_q); R.position.copy(p.renderPos).add(_b.set(0, py, 0)).sub(_a); R.updateMatrixWorld(true);
  if (B.spine2) { B.spine2.getWorldPosition(_a); S.pack.position.copy(_a).addScaledVector(_w.set(0, 0, -1).applyQuaternion(_q), 0.17); S.pack.quaternion.copy(_q); }
  const m = S.mesh; m.visible = S.out; if (S.out) { const e = S.open, j = 1 + Math.sin(e * 9) * 0.12 * (1 - e); m.scale.set(lerp(0.1, 1, smooth(0.2, 1, e)) * j, lerp(1.05, 1, e), lerp(0.25, 1, smooth(0.1, 0.8, e))); m.quaternion.copy(_q); m.position.copy(p.renderPos).add(_b.set(0, py, 0)).add(_a.set(0, LINES + 1.3 - py + Math.sin(tm * 2.1) * 0.03, 0).applyQuaternion(_q)); }
});
HWX.cam.push((cc, dt, p) => {
  if (!active(p)) return false; const o = smooth(0, 0.8, S.open); if (cc.lastLook > 1.2) { cc.yaw = angDamp(cc.yaw, p.heading, 1.9, dt); cc.pitch = damp(cc.pitch, lerp(0.62, 0.24, o), 1.4, dt); } S.D = damp(S.D, lerp(5.6, 13.5, o), 2.2, dt); cc.fovTarget = cc.baseFov + clamp((-S.v.y - 20) * 0.3, 0, 10); cc.wasCar = true;
  const t = _a.copy(p.renderPos); t.y += lerp(1, 3.9, o); const f = cc.forwardVec(_f), hit = p.g.physics.ray(t.x, t.y, t.z, -f.x, -f.y, -f.z, S.D + 0.4, GROUPS.STATIC), D = hit ? Math.max(1.2, hit.toi - 0.4) : S.D, C = cc.cam; C.position.copy(t).addScaledVector(f, -D); C.position.y = Math.max(C.position.y, p.renderPos.y - S.agl + 0.4); C.up.copy(UP); C.lookAt(_b.copy(t).addScaledVector(f, 10)); if (!S.out) C.rotateZ(Math.sin(performance.now() / 310) * 0.006); return true;
});
HWX.tick.push((g, dt) => {
  const p = g.player; if (S.on && p.state !== 'foot') end(p); const H = HWX.flightHud, T = g.touch && g.touch.enabled;
  if (active(p) && H) { if (!S.out) { if (S.t > 0.5) H.tip('chute', T ? 'Tap <b>OPEN</b> to open the parachute' : 'Press <b>Space</b> to open the parachute', 4, 9); } else if (S.open > 0.7) { H.clearTip('chute'); if (S.agl > 14) H.tip('chute2', T ? 'Stick left and right to steer · pull down to slow for the landing' : '<b>A/D</b> steer · <b>W</b> faster · hold <b>S</b> just before you land', 6, 4); } }
  // the empty canopy folds up on the ground
  if (S.gone > 0 && S.mesh) { S.gone -= dt; const e = clamp(S.gone / 1.5, 0, 1), m = S.mesh; m.visible = e > 0.02; m.scale.set(lerp(0.55, 1, e), Math.max(0.05, e * e), lerp(0.7, 1, e)); m.position.y -= dt * 2.6 * (1 - e * 0.6); m.position.addScaledVector(_f.set(Math.sin(p.heading), 0, Math.cos(p.heading)), dt * 2.4); void _q2; } else if (S.mesh && !S.out && S.mesh.visible) S.mesh.visible = false; else if (S.mesh && !S.on && S.gone <= 0) S.mesh.visible = false;
});
HWX.chute = { S, give, active, deploy, end };
export { give as giveParachute };
