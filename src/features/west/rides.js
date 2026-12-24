// Things one can ride in the funfair. A ride says where its seat is; here is the rest: getting in and out, sitting, looking around, the camera.
// Player state 'ride' (not 'craft': nothing here can be steered). E or F gets in and out, V changes the view, the mouse looks around.
import * as THREE from 'three';
import { HWX } from '../../core/hooks.js';
import { clamp, damp } from '../../core/utils.js';

const V = () => new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0), _p = V(), _q = new THREE.Quaternion(), _r = new THREE.Quaternion(), _x = new THREE.Vector3(1, 0, 0), S = { pos: V(), q: new THREE.Quaternion(), v: 0 };
const list = [];
// ride: { name, gate: [x, z], y, exit: [x, z, yaw], seat(out), free() -> may one get off now?, on(p), off(p), tip }
export const addRide = (r) => { list.push(r); return r; };
HWX.funNear = (p) => { if (p.state !== 'foot') return null; let b = null; const P = p.renderPos; for (const r of list) { const d = Math.hypot(P.x - r.gate[0], P.z - r.gate[1]); if (d < 3.4 && Math.abs(P.y - r.y) < 2.2 && (!r.open || r.open()) && (!b || d < b.d)) b = { r, d }; } return b; };
const queue = (P) => list.find((r) => r.open && !r.open() && Math.hypot(P.x - r.gate[0], P.z - r.gate[1]) < 3.4 && Math.abs(P.y - r.y) < 2.2); // standing at a ride that is out
let cur = null, view = 0, yaw0 = 0, t = 0, seated = null, tipT = 0;
let lift = 0; // over roofs and pillars the outside camera rises softly
export const riding = () => cur;

function getOn(pl, r) {
  const g = pl.g; cur = r; t = 0; seated = null; view = 0; pl.state = 'ride'; pl.vel.set(0, 0, 0); pl.vy = 0; pl.aiming = false; pl.collider.setEnabled(false); yaw0 = g.cam.yaw = 0; g.cam.pitch = 0.04; r.on && r.on(pl); g.audio.play('door', { vol: 0.6 }); g.hud.vehicleName(r.name); tipT = 7;
  g.hud.subtitle(g.touch && g.touch.enabled ? `<b>CAR</b> gets off · <b>CAM</b> changes the view · swipe to look around` : `<b>E</b> gets off · <b>V</b> changes the view · look around with the mouse`, 5);
}
export function getOff(pl, why) {
  const r = cur; if (!r) return; const g = pl.g, c = pl.c; cur = null; r.off && r.off(pl, why); g.engine.scene.add(c.root); c.root.visible = true; c.drive = null; try { c.stopGesture(0.2); } catch { /* nothing played */ } c.root.quaternion.identity(); pl.collider.setEnabled(true); pl.state = 'foot'; pl.teleport(_p.set(r.exit[0], r.y + 0.05, r.exit[1]), r.exit[2]); g.cam.yaw = r.exit[2]; g.cam.pitch = 0.12; seated = null;
}
HWX.pIn.unshift((pl, dt, inp) => {
  if (pl.state === 'foot') { if (inp.hit('e') || inp.hit('f') || inp.hit('enter')) { const r = HWX.ride(pl); if (r && r.kind === 'fun') { getOn(pl, r.it); return true; } if (!r && queue(pl.renderPos)) return true; } return false; }
  if (pl.state !== 'ride') return false; if (!cur) { pl.state = 'foot'; pl.collider.setEnabled(true); return false; }
  if (inp.hit('v') || inp.hit('c') || inp.hit('camera')) view = 1 - view; if (t > 0.6 && (inp.hit('e') || inp.hit('f') || inp.hit('enter'))) { if (!cur.free || cur.free()) getOff(pl); else pl.g.hud.subtitle('You can get off when it stops.', 2.4); } return true;
});
HWX.pPhys.unshift((pl) => { if (pl.state !== 'ride' || !cur) return false; pl.body.setNextKinematicTranslation(S.pos); return true; });
HWX.pUpd.unshift((pl, dt) => {
  if (pl.state !== 'ride' || !cur) return false; t += dt; cur.seat(S); const c = pl.c, r = c.root; pl.renderPos.copy(S.pos); pl.curP.copy(S.pos); pl.prevP.copy(S.pos); _p.set(0, 0, 1).applyQuaternion(S.q); pl.heading = Math.atan2(_p.x, _p.z); pl.vy = 0;
  if (seated !== c) { c.sit(); c.speed = c.aimW = c.punchT = c.turnRate = c.air = 0; c.aim = null; pl.g.engine.scene.add(r); r.position.set(0, 0, 0); r.quaternion.identity(); c.heading = 0; r.updateMatrixWorld(true); c.mixer.update(0); c.model.updateMatrixWorld(true); seated = c; c.rideL = r.worldToLocal(c.bones.pelvis.getWorldPosition(V())); }
  // hips on the seat, body turned like the seat
  r.quaternion.copy(S.q); r.position.copy(_p.copy(c.rideL).applyQuaternion(S.q)).negate().add(S.pos); c.speed = 0; c.look = null; r.visible = view === 1; return true;
});
HWX.cam.unshift((cc, dt, pl) => {
  if (pl.state !== 'ride' || !cur) return false; const C = cc.cam, y = cc.yaw - yaw0, p = clamp(cc.pitch, -1.2, 1.2), calm = pl.g.settings.motion === 0; cc.wasCar = true;
  if (view === 0) { _r.copy(S.q); if (cur.flat) { _p.set(0, 0, 1).applyQuaternion(S.q); _r.setFromAxisAngle(UP, Math.atan2(_p.x, _p.z)); } C.position.copy(_p.set(0, cur.eye || 0.72, 0.12).applyQuaternion(_r)).add(S.pos); C.quaternion.copy(_r).multiply(_q.setFromAxisAngle(UP, Math.PI + y)).multiply(_q.setFromAxisAngle(_x, -p)); cc.fovTarget = cc.baseFov + (calm ? 0 : clamp(S.v * 0.55, 0, 16)); return true; }
  _p.set(0, 0, 1).applyQuaternion(S.q); const h = Math.atan2(_p.x, _p.z) + y, D = cur.far || 8.5, q = clamp(p + 0.2, -0.6, 1.3); C.position.set(S.pos.x - Math.sin(h) * Math.cos(q) * D, S.pos.y + 1.2 + Math.sin(q) * D, S.pos.z - Math.cos(h) * Math.cos(q) * D); const gy = pl.g.physics.groundY(C.position.x, C.position.z, C.position.y + 2) + 0.5; lift = damp(lift, Math.max(0, Math.min(gy - C.position.y, 9)), 7, dt); C.position.y += lift; C.up.copy(UP); C.lookAt(S.pos.x, S.pos.y + 0.8, S.pos.z); cc.fovTarget = cc.baseFov + 4; return true;
});
HWX.tick.push((g, dt) => { if (cur && g.player.state !== 'ride') { const r = cur; cur = null; r.off && r.off(g.player, 'lost'); g.player.c.root.visible = true; seated = null; } if (tipT > 0) tipT -= dt; else if (g.state === 'play' && g.player.state === 'foot') { tipT = 1; const r = queue(g.player.renderPos); if (r) { g.hud.subtitle(r.wait || 'Wait here for the next ride.', 1.6); tipT = 1.4; } } void damp; });
