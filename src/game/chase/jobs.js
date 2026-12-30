// Officers with something special to do: the sergeant who stops cars with his bare hand, the one who throws the spikes, and those who look into parked cars. Called by officers.js.
import * as THREE from 'three';
import { HWX } from '../../core/hooks.js';
import { angDamp, damp } from '../../core/utils.js';
import { solveTwoBone } from '../../entities/characters.js';

const _t = new THREE.Vector3(), _e = new THREE.Vector3(), flat = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
// one arm straight out, the palm to the driver: placed after the body has been posed
function halt(cop) { const c = cop.c, b = c.bones; if (c.ragdoll || !b.rup || !(cop.armW > 0.02)) return; c.root.updateMatrixWorld(true); b.rup.getWorldPosition(_t); const s = Math.sin(c.heading), o = Math.cos(c.heading); _e.copy(_t); _e.x += -o * 0.5 - s * 0.1; _e.z += s * 0.5 - o * 0.1; _e.y -= 0.4; _t.x += s * 0.62 - o * 0.06; _t.z += o * 0.62 + s * 0.06; _t.y += 0.2; solveTwoBone(b.rup, b.rfore, b.rhand, _t, _e, cop.armW); }

export function job(O, cop, dt) {
  const P = O.P, g = O.g, me = P.body(), at = cop.jobAt, d = at ? Math.hypot(at.x - cop.pos.x, at.z - cop.pos.z) : 0, face = () => { cop.heading = angDamp(cop.heading, Math.atan2(me.x - cop.pos.x, me.z - cop.pos.z), 7, dt); };
  g.weapons.placeGun(cop, cop.c, null, false); cop.c.aimW = damp(cop.c.aimW, 0, 9, dt); cop.d = flat(cop.pos, me);
  if (cop.job === 'halt') {
    if (!cop.halting) { cop.halting = 1; cop.was = cop.c.after; cop.c.after = () => halt(cop); } if (d > 0.5) O.moveTo(cop, at.x, at.z, 2.6, dt); else { cop.speed = damp(cop.speed, 0, 8, dt); face(); } cop.armW = damp(cop.armW || 0, d < 1.2 ? 1 : 0, 6, dt); const v = P.pace(_t), sp = Math.hypot(v.x, v.z), dx = cop.pos.x - me.x, dz = cop.pos.z - me.z, near = cop.d < Math.max(9, sp * 0.95) && dx * v.x + dz * v.z > 0;
    if (cop.d < 60 && !cop.said) { cop.said = 1; P.ui.bark(cop, 'Stop! …Please.'); } if (near && sp > 5) { const s = Math.sign(dx * v.z - dz * v.x) || 1; cop.job = null; cop.c.after = cop.was || null; P.ui.bark(cop, 'Whoa! WHOA!'); if (cop.knockDown) cop.knockDown(new THREE.Vector3((v.z / sp) * s * 4.4, 2.2, (-v.x / sp) * s * 4.4)); } else if (sp < 1.5 && cop.d < 9 && !cop.won) { cop.won = 1; P.ui.bark(cop, 'It worked! It never works!'); cop.job = null; cop.c.after = cop.was || null; }
    return;
  }
  if (cop.job === 'spikes') { if (d > 0.5) O.moveTo(cop, at.x, at.z, 3.4, dt); else { cop.speed = damp(cop.speed, 0, 8, dt); face(); } return; }
  if (cop.job === 'throw') { cop.jobT += dt; const k = cop.jobT; face(); cop.c.punchT = k < 0.5 ? k * 2 : 0; if (k > 0.5 && k < 0.6 && !cop.said) { cop.said = 1; P.ui.bark(cop, 'Here! Catch!'); } if (k > 0.6) { const f = cop.jobAt, dx = f.x - me.x, dz = f.z - me.z, l = Math.hypot(dx, dz) || 1; cop.steer(dt, cop.pos.x + (dx / l) * 2, cop.pos.z + (dz / l) * 2, k < 1.6 ? 0.8 : 0, 5); } else cop.speed = damp(cop.speed, 0, 9, dt); if (k > 3) cop.job = null; }
}

// ---------------- a look into a parked car ----------------
// during the search on foot: a car near the place where they lost you, not looked into by anybody yet
export function peekAt(O, cop) {
  const P = O.P, who = P.search.who, p = O.g.player; if (!who || cop.first || cop.c.ragdoll) return null; const L = O.peeked ||= new Map(), t = P.law.t; let b = null, bd = 26;
  for (const v of O.g.vehicles.list) { if (v.stowed || v.dead || v.isPolice || v.T.L > 7 || Math.abs(v.speed || 0) > 0.4 || (v.ai && v.ai.path) || (v.driver && v !== p.vehicle) || (L.get(v) ?? -99) > t - 60) continue; const d = flat(v.group.position, cop.pos) + (who.car && who.car.type === v.type ? -9 : 0); if (d < bd && !P.cops.some((c) => c !== cop && c.peek && c.peek.v === v)) { bd = d; b = v; } }
  if (!b) return null; L.set(b, t); const D = b.doorWorld(1); return { v: b, x: D.x, z: D.z, t: 0 };
}
// true while he is busy with it
export function peek(O, cop, dt) {
  const q = cop.peek, P = O.P, v = q.v; if (v.stowed || Math.abs(v.speed || 0) > 0.6 || (q.life = (q.life || 0) + dt) > 14) { cop.peek = null; return false; } const d = O.moveTo(cop, q.x, q.z, 1.9, dt, v.group.position.y); if (Math.hypot(q.x - cop.pos.x, q.z - cop.pos.z) > 1.1) { if (cop.noWay || (d < 0.6)) { cop.peek = null; return false; } return true; }
  cop.speed = damp(cop.speed, 0, 9, dt); const o = v.group.position; cop.heading = angDamp(cop.heading, Math.atan2(o.x - cop.pos.x, o.z - cop.pos.z), 7, dt); q.t += dt; if (q.t > 0.5) cop.c.dip = Math.min(1, (cop.c.dip || 0) + 0); if (q.t < 1.5) return true; cop.peek = null;
  if (O.g.player.vehicle === v && O.g.player.state === 'car') { P.search.sight(); P.ui.bark(cop, pick(['HERE! In the car!', 'Found you!'])); HWX.chase.say('Got them! Sitting in a parked car!', 1, 2); } else if (Math.random() < 0.5) O.say(cop, 'empty', 4); return false;
}
const pick = (a) => a[Math.floor(Math.random() * a.length)];
