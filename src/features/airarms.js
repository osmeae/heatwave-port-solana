// Weapons of the army's aircraft when you fly them: the fighter's cannon and its four missiles, the turning gun and the eight rockets of the army
// helicopter. Left mouse / FIRE / RB = gun, X / ROCKET / LB (jet with its wheels up: also Space) = missile or rocket, R / FLARES / B = flares (flares.js); it follows the target in the red corners.
// Input is only noted down in the input hook; aiming and shooting happen at the end of the frame, when the aircraft and the camera stand where they are drawn.
// What it all looks like: gunfx.js. A.shoot is also used by the army's own pilots (game/army.js).
import * as THREE from 'three';
import { GROUPS } from '../world/physics.js';
import { clamp, angWrap } from '../core/utils.js';
import { BUTTON } from '../core/gamepad.js';
import { HWX } from '../core/hooks.js';
import { GUN, ROCKETS } from './heli-shape.js';
import { beep } from './flight-audio.js';

const V = () => new THREE.Vector3(), _d = V(), _a = V(), _b = V(), _p = V(), _q = V(), _n = V(), _e = V(), _f = V(), _Q = new THREE.Quaternion(), RANGE = 1700, REACH = 1150;
const KIND = { jet: { rate: 1 / 18, damage: 85, spread: 0.006, full: 4, reload: 13 }, heli: { rate: 1 / 15, damage: 55, spread: 0.0045, full: 8, reload: 6 } };
const kind = (c) => (c && !c.dead ? (c.isPlane && c.S.army ? 'jet' : c.liv === 'army' ? 'heli' : null) : null), root = (c) => (c.isPlane ? c.look.root : c.group), speedOf = (c, o) => (c.isPlane ? o.copy(c.vel) : o.copy(c.body.linvel()));
const A = (HWX.airarms = { of: kind, lock: null, lockT: 0, gunT: 0, el: null, on: false, n: 0, fire: false, rocket: false, from: V(), dir: V(), point: V(), ready: false, vel: V(), hitT: 0, at: V(), lawT: 0, blind: 0, toneT: 0 });
const fx = () => HWX.gunfx;
// The gun against aircraft in the air: each shell takes a little, so that a kill is a second of good shooting with sparks and smoke, not a flick. heat: a burst of three seconds, then it must cool
const RULES = (HWX.gunRules = { rate: 18, dmg: 4.6, cone: 0.075, heat: 1 / 56, cool: 0.45 });

// ---------- one bullet of an aircraft gun: a ray with everything it can hit. Returns the thing that was hit ----------
A.shoot = (by, from, pos, dir, o = {}) => {
  const g = HWX.g, me = g.player, max = o.range || 1100, skip = from && (from.body || null), dmg = o.damage || 60; let far = max, what = null, ground = 'stone'; _n.set(0, 1, 0);
  const h = g.physics.ray(pos.x, pos.y, pos.z, dir.x, dir.y, dir.z, max, GROUPS.STATIC | GROUPS.CAR | GROUPS.PROP, undefined, skip); if (h) { far = h.toi; what = g.vehicles.byCollider.get(h.collider.handle) || HWX.ordnance.planeOf(h) || 'world'; _n.set(h.nx, h.ny, h.nz); }
  const W = HWX.water, sea = dir.y < -0.004 && W && W.isWater ? (pos.y - W.seaY) / -dir.y : 1e9; if (sea > 0 && sea < far && W.isWater(pos.x + dir.x * sea, pos.z + dir.z * sea)) { far = sea; what = 'world'; ground = 'water'; _n.set(0, 1, 0); }
  const r = g.weapons.rayPeds(pos, dir, Math.min(far, 700), by); if (r) { far = r.t; what = r.ped; }
  for (const [w, p, R] of HWX.ordnance.targets()) { if (w === from) continue; _q.copy(p).sub(pos); const t = clamp(_q.dot(dir), 0, far); if (_q.addScaledVector(dir, -t).lengthSq() < R * R * (o.easy || 1.4)) { far = t; what = w; } }
  if (by !== me && me.state !== 'car' && me.state !== 'craft') { _q.copy(me.renderPos); _q.y += 1; _q.sub(pos); const t = clamp(_q.dot(dir), 0, far); if (_q.addScaledVector(dir, -t).lengthSq() < 0.7) { far = t; what = me; } }
  const at = pos.clone().addScaledVector(dir, far); if (by === me) A.at.copy(at); const solid = what && what !== 'world' && !(what.brain || what.isPed || what === me); if (what === 'world' && ground !== 'water') ground = fx().kindAt(at, h && h.user); if (solid) { ground = 'metal'; if (!h || _n.dot(dir) > 0) _n.copy(dir).negate(); } const nn = _n.clone(), at0 = solid && what && where(what), ride = at0 && (what.isPlane ? what.mode === 'air' : what.rotor || what.sky) ? at.clone().sub(at0) : null; if (ride && ride.length() > 7) ride.setLength(3); /* (the shell needs a moment to get there: the sparks belong on the aircraft, not where it was) */
  fx().bolt(pos, dir, far, { hue: by === me ? 0 : 2, to: ride ? () => at.copy(where(what)).add(ride) : null, hit: !what ? null : () => { if (ride && HWX.airdown) HWX.airdown.spark(what, at, by === me); if (what === me || what.brain || what.isPed) { if (what !== me) g.fx.blood(at, dir); return; } fx().hit(at, nn, ground, o.k || 1); if (Math.random() < 0.5) g.audio.play(solid ? 'bullet_metal' : ground === 'water' ? 'splash' : 'ricochet', { pos: at, vol: 0.8 }); } });
  if (!what) return null;
  // shells of this size also hurt who stands beside the hit
  if (by === me && what !== me) for (const p of [...g.peds.list]) { if (p === what || !p.alive) continue; const d = p.pos.distanceTo(at); if (d < 2.6) p.damage(dmg * 1.3 * (1 - d / 2.6), by, dir, null); }
  if (by === me && HWX.airspace) HWX.airspace.struck(what === 'world' ? null : what, at, false); if (what === 'world') return what;
  if (what.isPlane) { if (what !== me.craft || by !== me) { if (by === me) what.lastShooter = me; what.hurt(by === me && what.bot ? RULES.dmg : dmg * 0.16, 0.25); } } else if (what.vehicleKind || what.T) { if (what.wheels) { if (what.kinematic) what.makeDynamic(); if (by === me) what.lastShooter = me; what.health -= dmg * (what.T.armour ? 0.12 : 1); } } else if (what === me) me.damage(dmg * 0.22, by, null, 'gun'); else if (what.brain || what.isPed || what.pos) { if (what.damage) what.damage(dmg * 2, by, dir, at); else if (typeof what.health === 'number') what.health -= dmg; } else if (typeof what.health === 'number') { what.health -= dmg * 0.5; if (by === me) what.lastShooter = me; if (what.health <= 0 && by === me) HWX.ordnance.kill(what, me); }
  return what;
};
// the best thing to lock on to: near the middle of the view, not hidden, moving things and the police first
function find(g, c, eye, dir) {
  let best = null, bs = 1e9; const try1 = (o, p, w) => { _a.copy(p).sub(eye); const l = _a.length(); if (l < 60 || l > RANGE) return; const k = _a.dot(dir) / l; if (k < 0.965) return; const s = Math.acos(Math.min(1, k)) * (1 + l / 1500) * w; if (s < bs) { bs = s; best = { o, p, l }; } };
  // (what flies and hunts him comes first, then the police and the army; what he already has keeps its place, so that the mark does not jump to and fro)
  const w = (o, k) => (o === A.lock ? k * 0.45 : k); for (const v of g.vehicles.list) if (!v.dead && !v.stowed && !v.parked) try1(v, v.group.position, w(v, v.police || v.T.army ? 0.6 : 1.5)); for (const [o, p] of HWX.ordnance.targets()) if (o !== c) try1(o, p, w(o, o.bot || o.sky ? 0.25 : o.isPlane && o.mode === 'park' ? 1.2 : 0.5));
  if (!best) return null; _a.copy(best.p); _a.y += 1; _a.sub(eye); const l = _a.length(); _a.divideScalar(l); const h = g.physics.ray(eye.x, eye.y, eye.z, _a.x, _a.y, _a.z, l - 5, GROUPS.STATIC, undefined, c.body); return h && HWX.ordnance.planeOf(h) !== best.o ? null : best; // (the body of the plane itself is no wall in front of it)
}
const where = (o) => (o.group && o.group.position) || o.pos, gone = (o) => !o || o.dead || o.stowed || (o.on === 0 && 'spot' in o);

// ---------- where the gun points ----------
// what is in the middle of the picture, seen past the own aircraft
function ahead(g, c, out) { const e = g.cam.cam.position, f = g.cam.cam.getWorldDirection(_f), s = Math.max(0, _a.copy(c.group.position).sub(e).dot(f)) + 3.5, h = g.physics.ray(e.x + f.x * s, e.y + f.y * s, e.z + f.z * s, f.x, f.y, f.z, 900, GROUPS.STATIC | GROUPS.CAR, undefined, c.body); return out.copy(e).addScaledVector(f, s + (h ? h.toi : 900)); }
// a little help: a target almost under the sight is taken. More of it for a thumb or a stick than for a mouse
function help(g, from, dir, lim) { const L = A.lock; if (!L) return false; _a.copy(where(L)); _a.y += 0.7; _a.sub(from).normalize(); if (_a.dot(dir) < Math.cos(lim * ({ touch: 2.6, pad: 2 }[g.input.device] || 1))) return false; A.point.copy(where(L)); A.point.y += 0.7; return true; }
function aimHeli(g, c, dt) {
  const G = c.group, a = c.aimed; ahead(g, c, A.point); const pivot = _p.set(GUN.at[0], GUN.at[1] + GUN.drop, GUN.at[2]).applyMatrix4(G.matrixWorld); help(g, g.cam.cam.position, g.cam.cam.getWorldDirection(_f), 0.02);
  _b.copy(A.point).sub(pivot).normalize().applyQuaternion(_Q.copy(G.quaternion).invert()); const y = Math.atan2(_b.x, _b.z), p = Math.asin(clamp(_b.y, -1, 1)), low = Math.max(-1.15, Math.asin(clamp((0.08 - GUN.at[1] - GUN.drop - (c.agl || 0)) / GUN.len, -1, 1))); // on the ground the barrels must not dig into it
  const ty = clamp(y, -1.35, 1.35), tp = clamp(p, low, 0.3), s = 6 * dt; a.y += clamp(angWrap(ty - a.y), -s, s); a.p += clamp(tp - a.p, -s, s); A.free = Math.abs(ty - y) + Math.abs(tp - p) < 0.05;
  A.dir.set(Math.sin(a.y) * Math.cos(a.p), Math.sin(a.p), Math.cos(a.y) * Math.cos(a.p)).applyQuaternion(G.quaternion); A.from.copy(pivot).addScaledVector(A.dir, GUN.len + 0.05); _b.copy(A.point).sub(A.from); const l = _b.length(); _b.divideScalar(l || 1); if (_b.dot(A.dir) > 0.996) A.dir.copy(_b); else A.point.copy(A.from).addScaledVector(A.dir, l);
}
function aimJet(g, c) { // shoots along the nose
  const r = c.look.root; A.dir.set(0, 0, 1).transformDirection(r.matrixWorld); c.look.world(c.look.A.gun, A.from); A.free = true; A.snap = help(g, A.from, A.dir, RULES.cone); if (A.snap) A.dir.copy(A.point).sub(A.from).normalize(); else A.point.copy(A.from).addScaledVector(A.dir, 700);
}

// ---------- shooting, once per picture ----------
function weapons(g, c, k, dt) {
  const pl = g.player, K = KIND[k], F = fx(); if (c.arms === undefined) { c.arms = K.full; c.armT = 0; } if (c.arms < K.full) { c.armT = (c.armT || 0) + dt; if (c.armT > K.reload) { c.armT = 0; c.arms++; } }
  root(c).updateWorldMatrix(true, false); speedOf(c, A.vel); if (k === 'heli') aimHeli(g, c, dt); else aimJet(g, c); A.ready = true;
  A.gunT -= dt; if (!A.fire && A.gunT < 0) A.gunT = 0; let shots = 0; F.carry = A.vel;
  A.heat = Math.max(0, (A.heat || 0) - (A.fire && !A.hot ? 0 : RULES.cool * (A.hot ? 1.1 : 1)) * dt); if (A.hot && A.heat < 0.35) A.hot = false; if (A.hot && A.fire) { if ((A.clickT = (A.clickT || 0) - dt) <= 0) { A.clickT = 0.3; g.audio.play('dry', {}); } A.fire = false; }
  while (A.fire && A.gunT <= 0 && shots < 3) {
    shots++; A.gunT += K.rate; A.n++; if ((A.heat += RULES.heat) >= 1) { A.hot = true; A.fire = false; if (HWX.airSound) HWX.airSound.hiss(); } _b.set((Math.random() - 0.5) * 2 * K.spread, (Math.random() - 0.5) * 2 * K.spread, (Math.random() - 0.5) * 2 * K.spread).add(A.dir).normalize(); const w = A.shoot(pl, c, A.from.clone(), _b.clone(), { damage: K.damage, easy: k === 'jet' ? 2 : 1.4 });
    if (w && w !== 'world') { const down = w.dead || w.alive === false || w.health <= (w.wheels ? 100 : 0); if (down ? !w.hwDown : A.hitT < 0.1) g.audio.play(down ? 'kill' : 'hit', { vol: down ? 0.7 : 0.6 }); A.kill = down; if (down) w.hwDown = 1; A.hitT = down ? 0.4 : 0.2; }
    A.lawT -= K.rate; if (A.n % 14 === 1 || (w && A.lawT <= 0)) { A.lawT = 0.6; const at = w ? A.at : A.from; if (!(HWX.airPass && at.y > 25)) { g.police.crime('gunfire', at); g.peds.panic(at, pl, 90); } } /* (airPass: somebody asked him to shoot there, features/air) */ // it happens where the shells arrive, not up here
    // hot gas that the rotor blows away, and an empty case that falls out (at the speed of a jet both would only be dots in the sky)
    if (k !== 'heli') continue; if (A.n % 2) g.fx.smoke.emit(_a.copy(A.from).addScaledVector(A.dir, 0.4), _d.copy(A.dir).multiplyScalar(5).addScaledVector(A.vel, 0.7).add(_e.set((Math.random() - 0.5) * 3, -1.6, (Math.random() - 0.5) * 3)), 0.7, 0.35, 1.7, [0.74, 0.73, 0.7, 0.3], [0.8, 0.8, 0.8, 0], 1.6, -0.2); else g.fx.smoke.emit(_a.copy(A.from).addScaledVector(A.dir, -1.4), _d.copy(A.vel).add(_e.set((Math.random() - 0.5) * 2.4, -1.5, (Math.random() - 0.5) * 2.4)), 0.9, 0.09, 0, [1.5, 1.05, 0.35, 1], [1.2, 0.8, 0.25, 0.9], 0.1, 9.8);
  }
  if (shots && k === 'heli') g.cam.lastLook = 0; // the view must not swing back to the nose while he shoots at something
  if (shots) { F.flash(A.from, A.dir, k === 'jet' ? 0.72 : 1.1, true) /* (a big fire at the nose of the jet would hide whom he shoots at) */; g.cam.shake(0.055); if (c.aimed) c.aimed.v = 42; }
  F.carry = null; if (A.rocket) launch(g, c, k); if (A.flare && HWX.flares) HWX.flares.mine(g, c); A.flare = false;
  // locking
  if ((A.lockT -= dt) <= 0) { A.lockT = 0.12; const b = k === 'jet' ? find(g, c, A.from.clone(), _d.set(0, 0, 1).transformDirection(root(c).matrixWorld).clone()) : find(g, c, g.cam.cam.position.clone(), g.cam.cam.getWorldDirection(_d).clone()), o = b && b.o; if (!o && A.lock && !gone(A.lock) && (A.blind += 0.12) < 0.6) { /* a palm or a mast in between for a moment: keep it */ } else { A.blind = 0; if (o !== A.lock) { A.lock = o || null; A.lockK = 0; A.toneT = 0; } } }
  if (A.lock) { if (gone(A.lock)) A.lock = null; else { const was = A.lockK; const l = where(A.lock).distanceTo(root(c).position); A.far = l > REACH && !A.lock.wheels; A.lockK = A.far ? 0 : Math.min(1, (A.lockK || 0) + dt / (0.7 + clamp(l - 500, 0, 700) * 0.0009)); /* (far away it takes longer; an aircraft beyond REACH is only shown) */ if (was < 1 && A.lockK >= 1) { beep(g.audio, 1250); setTimeout(() => A.lock && beep(g.audio, 1250), 130); } else if (!A.far && was < 1 && (A.toneT -= dt) <= 0) { A.toneT = 0.24; g.audio.play('menu', { vol: 0.5 }); } } }
}
function launch(g, c, k) {
  const pl = g.player, r = root(c), nose = _d.set(0, 0, 1).transformDirection(r.matrixWorld).clone(); if (!(c.arms > 0)) { g.audio.play('dry', { pos: r.position }); A.emptyT = 1.2; return; }
  c.arms--; const T = A.lockK >= 1 && A.lock ? A.lock : null, p = c.isPlane ? c.look.stores[c.arms].getWorldPosition(V()) : V().set(...ROCKETS[c.arms]).applyMatrix4(r.matrixWorld), v = A.vel.clone(), goal = A.point.clone(), to = goal.clone().sub(p).normalize(), dir = T ? nose.clone() : nose.clone().lerp(to, to.dot(nose) > 0.9 ? 1 : 0.6).normalize(), s0 = Math.max(0, v.dot(dir));
  HWX.ordnance.fire({ kind: 'missile', pos: p.clone().addScaledVector(dir, 1.1), dir, speed: 42 + s0, max: Math.max(270, s0 + 190), power: 1.45, by: pl, from: c, life: 8, turn: T ? 2.4 : 3, who: T, target: T ? () => (gone(T) ? null : _b.copy(where(T)).setY(where(T).y + (T.isPlane ? 0 : 0.7))) : k === 'heli' ? () => goal : null });
  // fire out of the back of the tube, and a cloud that stays behind
  fx().flash(_a.copy(p).addScaledVector(nose, -1.5), _b.copy(nose).negate(), 1.5); for (let i = 0; i < (k === 'heli' ? 12 : 0); i++) g.fx.smoke.emit(_a.copy(p).addScaledVector(nose, -1.4 - i * 0.28), _b.copy(nose).multiplyScalar(-7 * Math.random()).addScaledVector(v, 0.75).add(_e.set((Math.random() - 0.5) * 2.4, (Math.random() - 0.3) * 2, (Math.random() - 0.5) * 2.4)), 1.1 + Math.random() * 0.6, 0.45, 2.3, [0.88, 0.87, 0.84, 0.6], [0.82, 0.82, 0.82, 0], 1.6, -0.1);
  g.audio.play('rocket', { pos: p, vol: 1, mine: true }); g.cam.shake(0.22); if (!HWX.airPass) { g.police.crime('gunfire', p); g.peds.panic(p, pl, 90); }
}

// the sight tells him that it hit, and whether that was the end of it
A.tell = (down) => { HWX.g.audio.play(down ? 'kill' : 'hit', { vol: 0.7 }); A.kill = down; A.hitT = down ? 0.5 : 0.2; };

// ---------- input ----------
// Controller: the shoulder buttons shoot (one thumb steers, the other aims). Rudder or sliding, which they do in other aircraft, moves to the cross.
BUTTON.plane.r = BUTTON.heli.r = 1; BUTTON.heli['left click'] = BUTTON.plane['left click'] = BUTTON.car['left click'] = 5; BUTTON.heli.x = BUTTON.car['right mouse'] = BUTTON.car['right click'] = 4;
HWX.pIn.unshift((pl, dt, inp) => {
  const c = pl.state === 'craft' ? pl.craft : null, k = kind(c); if (!k || c.entering || c.boardT < 0.55) return false; const P = inp.device === 'pad' && inp.pad.on ? inp.pad : null, W = P && P.was, lb = !!(P && W[4]), air = c.isPlane && c.mode === 'air';
  if (P) for (const [key, i] of [['q', 14], ['e', 15]]) { P.hits.delete(key); if (W[i]) P.keys.add(key); else P.keys.delete(key); }
  A.fire = inp.mouse.left || inp.down('fire') || !!(P && W[5]); A.rocket = inp.hit('x') || inp.hit('rocket') || (lb && !A.lb) || (air && c.look.up > 0.5 && (inp.hit(' ') || inp.hit('space') || inp.hit('jump'))); A.lb = lb; const bb = !!(W && W[1]); if (inp.hit('r') || inp.hit('flare') || (bb && !A.bb)) A.flare = true; A.bb = bb; if (P) P.hits.delete('h'); return false; // (Space only with the wheels up: who comes in to land presses it to brake)
});
// Giving up in a seat. In the air nobody can put his hands up; where X is a weapon (or the smoke of the stunt plane) he has to get out first; in a boat,
// a tank or a parked aircraft that stands still X must be held for a moment, because there a tap happens by accident. (asked by game/police.js)
let held = 0; const flying = (pl) => { const c = pl.state === 'craft' ? pl.craft : null; return !!c && !c.isBoat && (c.isPlane ? c.mode === 'air' : c.agl > 1.2); };
HWX.flying = flying;
HWX.giveUp = (pl, dt, inp) => { const P = pl.g.police, c = pl.craft; if (P.surrendering) { held = -9; return inp.hit('x'); } const no = flying(pl) || kind(c) || (c && c.isPlane && c.S.id === 'kestrel') || P.speed() > 2.5; held = inp.down('x') ? (no ? 0 : held + dt) : 0; if (held < 1) return false; held = -99; return true; };

// ---------- the sight, and how many rockets are left ----------
const CSS = `#airarms{position:absolute;inset:0;pointer-events:none;display:none;font:700 13px Inter,Arial,sans-serif;color:#d9ffe0;text-shadow:0 1px 3px rgba(0,0,0,.8)}#airarms>*{position:absolute;left:0;top:0;overflow:visible}#airarms .t,#airarms .d{opacity:0}#airarms .d{white-space:nowrap}
.aa-m{display:none;align-items:center;gap:.28em;margin-top:.5em;font:800 .82em Inter,sans-serif;letter-spacing:.02em}.aa-m.on{display:flex}.aa-m i{position:relative;width:.42em;height:1.15em;border-radius:.24em .24em .08em .08em;background:rgba(16,11,25,.55);box-shadow:0 0 0 1px rgba(255,255,255,.45);overflow:hidden}.aa-m i b{position:absolute;left:0;right:0;bottom:0;background:#ffcf4a}.aa-m span{margin-right:.35em}.aa-m.none span{color:#ff8a7a}.touch .aa-m{display:none!important}
.tc-b[data-k=rocket]:after{content:attr(data-n);position:absolute;right:-.15em;top:-.15em;min-width:1.55em;height:1.55em;line-height:1.55em;border-radius:1em;background:#ffcf4a;color:#171022;text-shadow:none;font-weight:800}.tc-b[data-k=rocket][data-n="0"]{opacity:.55}.tc-b[data-k=rocket][data-n="0"]:after{background:#ff7a6b}`;
function build(g) {
  const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st); const e = (A.el = document.createElement('div')), line = (d) => `<g fill="none" stroke-linecap="round"><path d="${d}" stroke="rgba(0,0,0,.55)" stroke-width="4.4"/><path class="l" d="${d}" stroke="#9dffb0" stroke-width="2"/></g>`; e.id = 'airarms';
  e.innerHTML = `<svg class="g" width="56" height="56" viewBox="-28 -28 56 56">${line('M-22 0H-10M10 0H22M0 10V22M0 -22V-10')}<circle r="1.9" fill="#9dffb0" stroke="rgba(0,0,0,.55)" stroke-width="1"/><path class="h" d="M-15 -15L-7.5 -7.5M15 -15L7.5 -7.5M-15 15L-7.5 7.5M15 15L7.5 7.5" stroke="#fff" stroke-width="2.6" stroke-linecap="round"  opacity="0"/><path class="q" d="M-19 17A25.5 25.5 0 0 0 19 17" pathLength="100" stroke-dasharray="0 100" fill="none" stroke="#ffcf4a" stroke-width="3" stroke-linecap="round"/></svg><svg class="t" width="60" height="60" viewBox="-30 -30 60 60"><g class="c" fill="none" stroke="#9dffb0" stroke-width="2.4"><path vector-effect="non-scaling-stroke" d="M-20 -11V-20H-11M11 -20H20V-11M20 11V20H11M-11 20H-20V11"/></g></svg><div class="d"></div>`;
  for (const k of ['g', 't', 'd', 'c', 'h', 'q']) A['e' + k] = e.querySelector('.' + k); A.lines = e.querySelectorAll('.l'); (g.hud.root || document.body).appendChild(e); A.em = document.createElement('div'); A.em.className = 'aa-m'; ((g.hud.root && g.hud.root.querySelector('.hud-br')) || e).appendChild(A.em);
}
HWX.boot.push((g) => { try { build(g); } catch (x) { console.warn('[airarms]', x); } });
const put = (el, p, W, H, cam, s, dx = 0, dy = 0) => { _a.copy(p).project(cam); const v = _a.z < 1 && Math.abs(_a.x) < 1 && Math.abs(_a.y) < 1; el.style.opacity = v ? 1 : 0; if (v) el.style.transform = `translate(${((_a.x + 1) / 2 * W - s + dx).toFixed(1)}px,${((1 - _a.y) / 2 * H - s + dy).toFixed(1)}px)`; return v; };
function counter(g, c, k) {
  const K = KIND[k], n = c.arms ?? K.full, part = n < K.full ? Math.floor(((c.armT || 0) / K.reload) * 5) / 5 : 0, key = `${k}${n}/${part}${A.emptyT > 0}`; if (A.said === key) return; A.said = key; A.em.classList.toggle('none', n === 0 || A.emptyT > 0); const b = g.touch && g.touch.b && g.touch.b.rocket; if (b) b.dataset.n = n;
  A.em.innerHTML = `<span>${k === 'jet' ? 'MISSILES' : 'ROCKETS'}</span>` + Array.from({ length: K.full }, (_, i) => `<i><b style="height:${i < n ? 100 : i === n ? part * 100 : 0}%${i < n ? '' : ';opacity:.6'}"></b></i>`).join('');
}
// the gun is one endless sound that is only opened while it fires, so that it never stumbles; the echo of the place follows when it stops
function voice(g, on) { const M = g.audio && g.audio.mix; if (!M || !M.loop) return; try { if (!A.snd) { if (!on) return; A.snd = M.loop('gun_auto', { bus: 'weapon' }); } A.snd.set(on ? 0.62 : 0, 1, 0, 0.012); if (on !== A.loud) { A.loud = on; if (on) M.duck(['music', 'air'], 0.55, 0.5, 0.6); else M.shot(M.canyon > 0.3 ? 'tail_street' : 'tail_open', { bus: 'weapon', g: 0.4, prio: 2, rate: 0.9 }); } } catch (x) { A.snd = null; } }
HWX.tick.push((g, dt) => {
  const pl = g.player, c = pl && pl.state === 'craft' ? pl.craft : null, k = kind(c), on = !!k && g.state === 'play' && !g.hud.mapOpen && !c.entering && !(c.boardT < 0.55); if (!A.el) return; if (on !== A.on) { A.on = on; A.el.style.display = on ? 'block' : 'none'; A.em.classList.toggle('on', on); A.said = undefined; }
  if (!on) { if (A.lock || A.fire || A.ready) { A.lock = null; A.fire = A.rocket = A.ready = false; } voice(g, false); return; }
  try { weapons(g, c, k, dt); } catch (x) { if (!A.bad) { A.bad = 1; console.error('[airarms]', x); } } const shooting = A.fire; if (A.fire || A.rocket) c.shot = true; /* (no landing help in the middle of an attack: plane.js) */ A.rocket = A.fire = false; voice(g, shooting && !g.paused); A.emptyT = (A.emptyT || 0) - dt;
  const cam = g.cam.cam, W = innerWidth, H = innerHeight; put(A.eg, A.point, W, H, cam, 28); { // the cross: green = nothing there, red = what is in front of it will be hit
    const L = A.lock, hot = !!(k === 'jet' && A.snap && L && (L.bot || L.game) && where(L).distanceTo(c.pos) < 650), col = A.hot ? '#8b8f94' : hot ? '#ff4b3a' : A.free ? '#9dffb0' : '#ff9a6a'; if (A.col !== col) { A.col = col; for (const l of A.lines) l.setAttribute('stroke', col); } const q = Math.round((A.heat || 0) * 50) * 2; if (q !== A.qSaid) { A.qSaid = q; A.eq.setAttribute('stroke-dasharray', `${q > 3 ? q : 0} 100`); A.eq.setAttribute('stroke', q > 72 || A.hot ? '#ff5a3a' : '#ffcf4a'); } } A.hitT = Math.max(0, A.hitT - dt); const hq = Math.round(Math.min(1, A.hitT / 0.12) * 10) / 10; if (hq !== A.hq) { A.hq = hq; A.eh.setAttribute('opacity', hq); A.eh.setAttribute('stroke', A.kill ? '#ff4b3a' : '#fff'); }
  const L = A.lock; if (L) { const p = where(L), full = A.lockK >= 1; _b.copy(p).setY(p.y + 0.8); put(A.et, _b, W, H, cam, 30); const wide = L.isPlane ? (10.5 * ((L.bot && L.bot.big) || 1) * H) / (p.distanceTo(cam.position) * 2 * Math.tan((cam.fov * Math.PI) / 360) * 40) : 1, s = Math.max(1, Math.min(3.4, wide)) * (1.7 - 0.7 * (A.lockK || 0)); /* the frame is as big as the aircraft in it */ A.ec.setAttribute('transform', `scale(${s.toFixed(2)})`); A.ec.setAttribute('stroke', full ? '#ff5a4d' : '#9dffb0'); put(A.ed, _b, W, H, cam, 0, 12 + 20 * Math.min(3.4, Math.max(1, s)), -8); const name = (L.bot && L.bot.name) || (L.game && L.name) || ''; const say = `${name ? name.toUpperCase() + ' · ' : ''}${full ? 'LOCKED · ' : A.far ? 'TOO FAR · ' : 'LOCKING · '}${Math.round(p.distanceTo(root(c).position) / 10) * 10} m`; if (say !== A.edT) A.ed.textContent = A.edT = say; A.ed.style.color = full ? '#ff9a90' : '#d9ffe0'; } else if (A.hadLock) { A.et.style.opacity = 0; A.ed.style.opacity = 0; } A.hadLock = !!L; counter(g, c, k);
});
HWX.enter.push((pl, c) => { const k = c && !c.isBoat ? kind(c) : null; if (!k) return; setTimeout(() => { if (pl.craft !== c) return; const t = pl.g.touch && pl.g.touch.enabled, what = k === 'jet' ? 'missile' : 'rocket'; pl.g.hud.subtitle(`${t ? '<b>FIRE</b>' : '<b>left click</b>'} gun · ${t ? `<b>${what.toUpperCase()}</b>` : '<b>X</b>'} ${what}: it follows the target in the red corners`, 7); }, 4200); });
