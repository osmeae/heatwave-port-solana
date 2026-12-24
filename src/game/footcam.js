// The camera on foot: over the right shoulder, calm on stairs, never inside walls or people, closer in rooms, a quick zoom for aiming.
// cc.skip = a body that does not count as a wall (the tank he climbs on), cc.ease = seconds in which a wall that turns up suddenly pulls the camera in gently.
// cc = GameCamera (camera.js), site = the room the player is in (features/interiors.js) with ceil(x, z) and camMax, or null.
import * as THREE from 'three';
import { GROUPS, membership } from '../world/physics.js';
import { clamp, damp, angWrap, angDamp, smooth } from '../core/utils.js';
import { HWX } from '../core/hooks.js';

const _t = new THREE.Vector3(), _f = new THREE.Vector3(), _r = new THREE.Vector3(), _p = new THREE.Vector3(), _b = new THREE.Vector3(), _w = new THREE.Vector3(), _l = new THREE.Vector3(), _n = new THREE.Vector3(), Q0 = { x: 0, y: 0, z: 0, w: 1 }, UP = new THREE.Vector3(0, 1, 0);
const AHEAD = [[0.07, 1], [0.15, 0.92], [0.26, 0.7]]; // seconds ahead, how much it counts
const SOLID = membership(0xffff, GROUPS.STATIC | GROUPS.CAR);

// how far a small ball can move from a point before it touches something solid (thin poles and palm stems do not count)
function reach(cc, from, dir, max, r) {
  const P = cc.g.physics, b = r === 0.24 ? (cc.ballA ||= new P.R.Ball(0.24)) : (cc.ballB ||= new P.R.Ball(0.16));
  cc.thick ||= (c) => { const t = P.handles.get(c.handle); return !((t && (t.kind === 'pole' || t.kind === 'palm')) || c.collisionGroups() === 65538); };
  const h = P.world.castShape(from, Q0, dir, b, 0, max, true, undefined, SOLID, undefined, cc.skip || undefined, cc.thick); return h ? Math.max(0, h.time_of_impact) : max;
}

export function footCamera(cc, dt, p, site = null) {
  const g = cc.g, S = g.settings, inp = g.input, down = (p.state === 'down' || p.state === 'dead') && p.c.ragdoll, moving = p.state === 'foot' ? Math.hypot(p.vel.x, p.vel.z) : 0, aim = p.aiming, run = aim ? 0 : smooth(4.4, 6.6, moving), calm = S.motion === 0;
  if (down) p.c.ragdoll.pelvisPos(_t).y += 0.5; else _t.copy(p.renderPos).y += 1.56;
  // coming from a vehicle: glide from where the camera is
  cc.carColD = undefined; if (cc.wasCar) { cc.wasCar = false; cc.smoothTarget.copy(_t); cc.colD = undefined; cc.curDist = clamp(cc.cam.position.distanceTo(_t), 1.5, 9); }
  if (!cc.inited || cc.smoothTarget.distanceToSquared(_t) > 64) { cc.inited = true; cc.smoothTarget.copy(_t); cc.colD = undefined; cc.pedD = undefined; }
  const T = cc.smoothTarget, dy = _t.y - T.y; T.x = damp(T.x, _t.x, 32, dt); T.z = damp(T.z, _t.z, 32, dt); T.y = damp(T.y, _t.y, down ? 10 : Math.abs(dy) > 0.6 || !p.grounded ? 18 : 9, dt); // steps and kerbs are smoothed, falls are followed

  // controller and touch: the camera swings behind the player by itself while walking; a click on the right stick does it at once
  if (inp.pad.centre) { inp.pad.centre = false; cc.centreT = 0.4; }
  if (cc.centreT > 0) { cc.centreT -= dt; cc.yaw = angDamp(cc.yaw, p.heading, 13, dt); cc.pitch = damp(cc.pitch, 0.14, 9, dt); }
  else if (inp.device !== 'keys' && moving > 1 && !aim && cc.lastLook > 0.9) cc.yaw += Math.sin(angWrap(p.heading - cc.yaw)) * Math.min(1, (cc.lastLook - 0.9) * 1.5) * clamp(moving / 6, 0.2, 1) * 1.15 * dt;

  const inside = !!site, far = p.state === 'dead' ? 5.6 : inside ? 2.7 : 3.9, dist = aim ? 1.6 : far + (inside ? 0.2 : 0.55) * run;
  cc.curDist = damp(cc.curDist, dist, aim ? 15 : 7, dt); cc.shoulder = damp(cc.shoulder, down ? 0 : aim ? -0.52 : inside ? -0.3 : -0.36 + 0.1 * run, aim ? 15 : 8, dt); // minus = right
  cc.fovTarget = aim ? cc.baseFov - 11 : cc.baseFov + (inside ? 3 : 0) + (calm ? 0 : 4.5 * run); cc.fovRate = aim || cc.wasAim ? 13 : 5; cc.wasAim = aim || (cc.fov < cc.baseFov - 1.5 && cc.wasAim); inp.pad.slow = aim ? 0.5 : 1;

  const f = cc.forwardVec(_f), right = _r.set(-Math.cos(cc.yaw), 0, Math.sin(cc.yaw)), back = _b.copy(f).negate();
  // the shoulder point first: not through a wall beside the player
  const side = -cc.shoulder, sgn = Math.sign(side) || 1; _w.copy(right).multiplyScalar(sgn); const s = Math.abs(side) > 0.02 ? Math.min(Math.abs(side), reach(cc, T, _w, Math.abs(side) + 0.06, 0.16)) : 0; cc.sideS = s < (cc.sideS ?? s) ? s : damp(cc.sideS ?? s, s, 7, dt);
  const pivot = _p.copy(T).addScaledVector(_w, Math.min(cc.sideS, Math.abs(side)));
  // then backwards. While the camera turns or the player walks, it also looks where it will be in a moment, so a corner pulls it in smoothly and not with a jump
  const want = cc.curDist; let d = Math.max(0.3, reach(cc, pivot, back, want, 0.24)), w = d; const rate = clamp(angWrap(cc.yaw - (cc.yawP ?? cc.yaw)) / Math.max(dt, 1e-3), -6, 6); cc.yawP = cc.yaw; cc.yawR = damp(cc.yawR || 0, rate, 14, dt);
  if (d > 0.6 && (Math.abs(cc.yawR) > 0.15 || moving > 1.5)) for (const [t, k] of AHEAD) {
    _l.copy(back).applyAxisAngle(UP, cc.yawR * t); _n.copy(pivot); if (moving > 1.5) { const m = Math.min(1, (p.realSpeed ?? moving) / moving) * t; _n.x += p.vel.x * m; _n.z += p.vel.z * m; }
    const q = reach(cc, _n, _l, want, 0.16); if (q > 0.35) w = Math.min(w, want - (want - q) * k);
  }
  const c0 = (cc.colD ??= d); if (cc.ease > 0) cc.ease -= dt; if (w < c0) { cc.colD = cc.ease > 0 ? damp(c0, w, 7, dt) : Math.min(d, damp(c0, w, 17, dt)); cc.freeT = 0.2; } else if (d < c0) cc.colD = cc.ease > 0 ? damp(c0, d, 7, dt) : d; else if ((cc.freeT = (cc.freeT || 0) - dt) <= 0) cc.colD = damp(c0, w, 4.2, dt);
  d = cc.ease > 0 ? cc.colD : Math.min(d, cc.colD);
  if (cc.passT > 0) { cc.passT -= dt; const q = (cc.lastD ?? d) - 8 * dt; if (d < q) { d = cc.colD = q; cc.passT = Math.max(cc.passT, dt * 2); } } // just went over a wall: the camera follows across it and does not jump to this side
  // somebody standing where the camera would be: stay in front of them
  let pd = 9; const now = Math.min(d, cc.lastD ?? d); for (const q of g.peds.list) { const x = q.pos.x - pivot.x, z = q.pos.z - pivot.z; if (x * x + z * z > 36 || q.state === 'down' || q.state === 'dead') continue; const h = Math.hypot(back.x, back.z) || 1, t = (x * back.x + z * back.z) / h, o = Math.abs(x * back.z - z * back.x) / h, y = pivot.y + (back.y * t) / h - q.pos.y; if (t > 0.45 && o < 0.5 && y > -0.2 && y < 2.05 && t / h < d + 0.5 && t / h > now - 0.35) pd = Math.min(pd, Math.max(0.5, t / h - 0.5)); }
  cc.pedD = pd < (cc.pedD ?? 9) ? damp(Math.min(cc.pedD ?? 9, d), pd, 16, dt) : damp(cc.pedD ?? 9, 9, 1.6, dt); d = Math.max(0.3, Math.min(d, cc.pedD));

  const C = cc.cam.position.copy(pivot).addScaledVector(back, d);
  if (site) { const c = site.ceil(C.x, C.z) ?? site.ceil(pivot.x, pivot.z); if (c != null) C.y = Math.min(C.y, c - 0.28); C.y = Math.max(C.y, p.renderPos.y + 0.22); } else { C.y = Math.max(C.y, Math.min(0.3, p.renderPos.y + 0.3)); const W = HWX.water; if (W && !down && C.y < 0.6 && W.isWater(C.x, C.z)) C.y = Math.max(C.y, W.surfaceY(C.x, C.z) + 0.33); } // wading: above the waves
  // running has weight: a small step in the picture, in time with the feet
  if (run > 0 && !calm && p.grounded && p.c.phase !== undefined) { const a = p.c.phase * Math.PI * 2, k = run * Math.min(1, d / 2); C.y += Math.sin(a * 2) * 0.014 * k; C.addScaledVector(right, Math.sin(a) * 0.012 * k); }
  _l.copy(C).addScaledVector(f, 10); _l.y += cc.kickA * 10; cc.cam.lookAt(_l); cc.hwW = cc.lastD = d;
}
