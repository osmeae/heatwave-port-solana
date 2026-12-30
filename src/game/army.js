// The army of Fort Brava.
//   on the base     guards at the gate and the towers, patrols that walk their rounds; whoever comes in without permission is warned, then it gets serious.
//                   Driving in one of their own vehicles, that nobody misses yet, the guards let you through
//   stealing        any vehicle, tank, jet or helicopter of the army: five stars at once
//   five stars      the army joins the police: off-roaders with a machine gun, lorries full of soldiers, after a while a tank; and fighters when you fly
import * as THREE from 'three';
import { GROUPS } from '../world/physics.js';
import { HWX } from '../core/hooks.js';
import { clamp, angDamp, damp, angWrap } from '../core/utils.js';
import { POSTS, WALKS, HQ, inFort } from '../world/fort.js';
import { shoot } from '../features/tank.js';
import { holdLong } from '../entities/longgun.js';
import { fighters } from './fighters.js';
import './airspace.js';

const V = () => new THREE.Vector3(), _a = V(), _b = V(), _c = V(), _d = V(), rnd = Math.random, flat = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const NAMES = ['Police_Male_02', 'Police_Male_02', 'Police_Female_01'], SAY = ['Halt! Military area!', 'Stop! You are not allowed in here!', 'Turn around, now!', 'Last warning!'], CENTRE = { x: -1285, z: -415 }, WARN = 9;
const A = (HWX.army = { guards: [], hot: false, warn: 0, alarm: 0, here: false, air: [], tankT: 0, stat: { shots: 0, shells: 0 }, NAMES });
let radarT = 0, g = null, P = null, wantT = 0, lookT = 0, sayT = 0, airT = 0, busy = false, heliT = 0;

// olive clothes over the officers' gear
export const uniform = (c) => c.dress({ plain: 1, id: 7100 + ((rnd() * 900) | 0), c: [[0.066, 0.075, 0.036], [0.06, 0.064, 0.032], [0.045, 0.034, 0.02]], skin: [0.75 + rnd() * 0.3, 0.75 + rnd() * 0.3, 0.75 + rnd() * 0.3].map((x, i, a) => (a[0] * 2 + x) / 3) });
A.uniform = uniform;

// both hands on the rifle: across the chest while walking, at the shoulder when aiming. Runs right after the body has been posed
const UP = new THREE.Vector3(0, 1, 0), _s = V(), _y = V(), _z = V(), _o = V(), _t = V(), _m4 = new THREE.Matrix4(), FORE = [0.22, 0.05];
A.carry = (cop, mesh) => {
  const c = cop.c; mesh.visible = c.root.visible && !c.ragdoll && (c.hwD || 0) < 170; if (cop.held) return; cop.held = 1;
  c.after = () => {
    const B = c.bones; if (c.ragdoll || !B.rup || !B.lup || !B.spine2) return; c.root.updateMatrixWorld(true); const h = c.heading, w = clamp(c.aimW || 0, 0, 1), F = _a.set(Math.sin(h), 0, Math.cos(h)), R = _b.set(-Math.cos(h), 0, Math.sin(h)), ch = B.spine2.getWorldPosition(_c), sh = B.rup.getWorldPosition(_d);
    _s.set(0, 0, 0).addScaledVector(R, -0.6).addScaledVector(F, 0.36).addScaledVector(UP, -0.6).normalize(); if (w > 0.01 && c.aim) { _t.copy(c.aim).sub(sh).normalize(); _s.lerp(_t, w).normalize(); } else if (w > 0.01) _s.lerp(F, w).normalize();
    _o.copy(ch).addScaledVector(R, 0.13).addScaledVector(F, 0.25).addScaledVector(UP, -0.15); _t.copy(sh).addScaledVector(F, 0.3).addScaledVector(R, -0.06).addScaledVector(UP, -0.07); _o.lerp(_t, w); _z.crossVectors(_s, UP).normalize(); _y.crossVectors(_z, _s).normalize(); _m4.makeBasis(_s, _y, _z); _m4.setPosition(_o.x, _o.y, _o.z);
    c.holdR = 'grip'; c.holdL = 'under'; holdLong(B, _o, _s, _y, _z, FORE, F, R); _m4.setPosition(_o.x, _o.y, _o.z);
    mesh.matrix.copy(_m4); mesh.matrixWorldNeedsUpdate = true;
  };
};

// ---------------------------------------------------------------- guards
async function guard(d) {
  const [x, z, x1] = d, walk = x1 !== undefined, k = walk ? rnd() : 0, X = walk ? x + (d[2] - x) * k : x, Z = walk ? z + (d[3] - z) * k : z, cop = await P.spawnOfficer(X, Z, walk ? 0 : Math.PI / 2, NAMES[(rnd() * 3) | 0]); cop.duty = { d, walk, dir: rnd() < 0.5 ? 1 : -1, t: 0, x, z }; cop.beat = 1; cop.soldier = 1; cop.swat = true; cop.health = 170; uniform(cop.c); A.guards.push(cop); return cop;
}
// called by officers.js when nothing is going on: stand at the post, or walk the round
A.duty = (cop, dt) => {
  const D = cop.duty, sys = P.officers; if (!D.walk) { const d = Math.hypot(D.x - cop.pos.x, D.z - cop.pos.z); if (d > 0.8) sys.moveTo(cop, D.x, D.z, 1.5, dt); else { cop.speed = damp(cop.speed, 0, 7, dt); D.t -= dt; if (D.t <= 0) { D.t = 5 + rnd() * 7; D.look = Math.PI / 2 + (rnd() - 0.5) * 1.6; } cop.heading = angDamp(cop.heading, D.look ?? 1.57, 2, dt); } return; }
  const [x0, z0, x1, z1] = D.d, X = D.dir > 0 ? x1 : x0, Z = D.dir > 0 ? z1 : z0, l = Math.hypot(X - cop.pos.x, Z - cop.pos.z); if (D.t > 0) { D.t -= dt; cop.speed = damp(cop.speed, 0, 6, dt); return; } if (l < 1.5) { D.dir *= -1; D.t = 2 + rnd() * 4; return; } cop.want = 1.35; cop.steer(dt, X, Z, 1.35, 4);
};
function people() {
  const me = P.body(), d = Math.hypot(me.x - CENTRE.x, me.z - CENTRE.z), low = P.lean || g.engine.qualityName === 'low'; A.guards = A.guards.filter((c) => c.alive && P.cops.includes(c)); A.near = d < 520;
  if (d > 640) { for (const c of [...A.guards]) if (!P.inView(c.pos)) g.peds.removePed(c); return; } if (busy || d > 470 || P.swatOk === false && !low) return; const all = [...POSTS, ...WALKS].slice(0, low ? 6 : 13), free = all.find((q) => !A.guards.some((c) => c.duty.d === q) && !(q.dead > P.law.t));
  if (free && (d > 330 || !P.inView(_a.set(free[0], 0, free[1])))) { busy = true; guard(free).catch((e) => console.warn('[army] guard', e)).then(() => (busy = false)); }
}
A.fell = (cop) => { if (cop.duty) cop.duty.d.dead = P.law.t + 240; }; // a post stays empty for some minutes

// ---------------------------------------------------------------- trespassing
const ours = (p) => { const v = p.state === 'car' ? p.vehicle : null; return !!v && (v.T.army || v.army); };
function watch(dt) {
  const p = g.player, me = P.body(), st = p.state, live = st !== 'dead' && st !== 'busted', inside = live && inFort(me.x, me.z, -1.5) && me.y < 26 && !(HWX.flying && HWX.flying(p)), /* (in the air: airspace.js) */ soldiers = A.guards.filter((c) => c.alive && c.state !== 'down'); A.inside = inside; A.hot = live && inFort(me.x, me.z, 70) && P.wanted > 0; sayT -= dt;
  if (!inside || P.wanted || ours(p) || HWX.missionPass) { if (inside && ours(p) && !P.wanted && !A.waved) { A.waved = 1; g.hud.subtitle('The guards take you for one of their own. Do not get out.', 5); } if (!inside) A.waved = 0; A.warn = Math.max(0, A.warn - dt * (inside ? 0 : 1.5)); A.told = -1; return; }
  if ((lookT -= dt) <= 0) { lookT = 0.4; A.eyes = soldiers.some((c) => flat(c.pos, me) < 95 && P.search.clear(c.pos, 1.6, me, 1.2)); } A.warn += dt * (A.eyes ? 1 : 0.45); const left = Math.ceil(WARN - A.warn);
  if (left > 0) { if (left !== A.told) { A.told = left; g.hud.subtitle(`<b>MILITARY AREA</b> Leave now or the guards open fire: ${left}`, 1.3); if (left === WARN) g.audio.play('wanted', {}); } if (sayT <= 0 && P.ui) { let b = null, bd = 45; for (const c of soldiers) { const d = flat(c.pos, me); if (d < bd) { bd = d; b = c; } } if (b) { sayT = 3.2; P.ui.bark(b, SAY[Math.min(3, Math.floor((A.warn / WARN) * 4))]); } } return; }
  A.warn = 0; alarm(3, 'trespass');
}
function alarm(stars, why) { A.alarm = why === 'armytheft' ? 60 : 35; P.law.force(stars, why); }
A.alarmNow = alarm;
// anything of the army that somebody gets into: car, tank, jet, helicopter
A.theft = (what) => { if (P.law.force(5, 'armytheft') === false) return; A.alarm = 60; g.hud.big('FIVE STARS', `You stole a ${what} from the army`); };

// ---------------------------------------------------------------- back-up at five stars
const count = (t) => P.units.reduce((n, u) => n + (u.v.type === t && !u.v.dead && !u.empty && !u.v.driver ? 1 : 0), 0);
A.pick = () => {
  if (P.wanted < 5) return null; const lean = P.lean, p = g.player, onLand = p.state === 'car' || p.state === 'foot', T = wantT; if (onLand && T > 38 && count('tank') < 1 && T > A.tankT && !lean && P.closest > 0) { A.tankT = T + 75; return 'tank'; }
  const j = count('jeep'), m = count('mtruck'); if (m < 1 && T > 9 && rnd() < 0.4) return 'mtruck'; if (j < (lean ? 2 : 3) && rnd() < 0.75) return 'jeep'; return null;
};
// room for the tank: with eight cars in the street already nobody asked for one any more, and in most chases it never came. One police car that nobody sees goes home
function room() {
  const p = g.player; if (wantT < 40 || wantT < A.tankT || P.lean || (p.state !== 'car' && p.state !== 'foot') || count('tank') || P.liveUnits() < P.response.cars) return; const me = P.body(); let b = null, bd = 30;
  for (const u of P.units) { const q = u.v.group.position, d = flat(q, me); if (d > bd && !u.army && !u.v.dead && !u.rb && !u.empty && !u.deployed && !u.v.driver && !P.inView(q)) { bd = d; b = u; } } if (b) { P.removeUnit(b); P.spawnT = Math.min(P.spawnT, 1); }
}
A.unit = (u, type) => { const v = u.v; u.army = 1; v.army = 1; v.siren = false; u.crew = type === 'tank' ? 0 : type === 'mtruck' ? 4 : 2; u.tank = type === 'tank'; v.health = type === 'tank' ? 1000 : type === 'mtruck' ? 2200 : 1700; u.gunT = 1.5; u.fireT = 4; };
const GUNNER = { role: 'cop', soldier: 1, pos: V(), renderPos: V(), c: null };

// the machine gun on the roof of the off-roader: it points forward and swings a little
function roofGun(u, dt, me, car) {
  const v = u.v; u.gunT -= dt; if (P.pull.hold) u.gunT = Math.max(u.gunT, 0.6); /* an officer is at his door: nobody shoots (game/pullout.js) */ if (u.gunT > 0 || v.dead || !P.seen || !P.lethal()) return; const M = _a.set(0, 2.36, 0.75); v.group.localToWorld(M); _b.copy(me); _b.y += car ? 0.85 : 1.1; _c.copy(_b).sub(M); const d = _c.length(); _d.set(0, 0, 1).transformDirection(v.group.matrixWorld); if (d > 85 || d < 4 || _c.dot(_d) / d < 0.86) { u.gunT = 0.4; return; }
  if (!u.burst) { if (g.physics.ray(M.x, M.y, M.z, _c.x / d, _c.y / d, _c.z / d, d - 1, GROUPS.STATIC | GROUPS.CAR, undefined, v.body) && !clearShot(M, _c, d, v, car)) { u.gunT = 0.5; return; } u.burst = 7 + ((rnd() * 5) | 0); }
  GUNNER.pos.copy(M); GUNNER.renderPos.copy(M); u.gunT = --u.burst > 0 ? 0.085 : 2 + rnd() * 1.6; const w = g.weapons.fire(GUNNER, M.clone(), _b.clone(), { damage: 7, spread: 0.02 + Math.min(P.speed(), 32) * 0.0012 + d * 0.0003 }); A.stat.shots++;
  if (car && w.what === 'world' && w.point.distanceTo(car.group.position) < car.T.L * 0.6) { if (!car.T.armour) { car.health -= 13; if (HWX.stray && rnd() < 0.12) HWX.stray(car, GUNNER, w.point, _c.divideScalar(d)); if (rnd() < 0.16) g.player.damage(5, GUNNER, null, 'gun'); } }
}
function clearShot(M, c, d, v, car) { const h = g.physics.ray(M.x, M.y, M.z, c.x / d, c.y / d, c.z / d, d - 1, GROUPS.STATIC | GROUPS.CAR, undefined, v.body); return !h || (car && g.vehicles.byCollider.get(h.collider.handle) === car); }
// the tank: turns its turret to you, waits until it can see you, fires. The first shell lands close, the next ones closer
function tankGun(u, dt, me, car) {
  const v = u.v, S = v.turret; if (!S || v.dead) return; const d = flat(v.group.position, me); if (!P.seen || d > 240) { S.aim(null, dt, 0.5); return; } const vel = P.pace(_c), t = d / 210; _b.set(me.x + vel.x * t * 0.8, me.y + (car ? 0.7 : 0.3), me.z + vel.z * t * 0.8); const off = S.aim(_b, dt, 0.8); u.fireT -= dt; if (P.pull.hold) u.fireT = Math.max(u.fireT, 1); if (u.fireT > 0 || off > 0.025 || d < 13 || !P.lethal()) return;
  S.muzzle(_a, _d); _c.copy(_b).sub(_a); const l = _c.length(); if (!clearShot(_a, _c, l, v, car)) { u.fireT = 0.6; return; } GUNNER.pos.copy(_a); GUNNER.renderPos.copy(_a); u.nShot = (u.nShot || 0) + 1; if (shoot(v, GUNNER, Math.max(0.018, 0.075 - u.nShot * 0.014) + Math.min(P.speed(), 30) * 0.0009)) { A.stat.shells++; u.fireT = 4.4 + rnd() * 2; }
}
function units(dt) {
  const me = P.body(), p = g.player, car = p.state === 'car' ? p.vehicle : null; for (const u of P.units) { if (!u.army || u.v.driver) continue; u.v.siren = false; if (u.leave) continue; if (u.tank) tankGun(u, dt, me, car); else if (u.v.type === 'jeep' && !(u.empty)) roofGun(u, dt, me, car); }
  for (const u of P.units) if (u.tank && u.v.dead && !u.said) { u.said = 1; A.tankT = wantT + 70; }
}

// ---------------------------------------------------------------- in the air: radar here, the fighters in fighters.js, the airspace over the base in airspace.js
function air(dt) {
  const p = g.player, c = p.state === 'craft' ? p.craft : null, up = !!c && !c.isBoat && p.renderPos.y > 22, me = p.renderPos, vel = P.pace(V()); if (c && c.vel) vel.copy(c.vel); else if (c && c.body) vel.copy(c.body.linvel()); const hunt = !!c && !c.isBoat && P.wanted >= 5 && (up || (airT > 0 && (c.agl ?? 0) > 2.5)); /* (low over the beach it goes on) */ airT = hunt ? airT + dt : 0;
  // radar: whoever flies high is seen by everybody at four and five stars; low between the houses it loses you
  if (up && P.wanted >= 4 && P.search) { const low = p.renderPos.y < 42; radarT = low ? 0 : radarT + dt; if (radarT > 2.5) { radarT = 1.5; if (!P.seen) { P.search.sight(); if (!A.radar) { A.radar = 1; g.hud.subtitle('Their radar sees you. Fly low, under 40 m, to get out of it.', 6); } } else { P.search.lostT = 0; P.lastKnown.copy(p.renderPos); } } } else if (!up) radarT = 0;
  fighters(dt, me, vel, hunt, airT, up);
}
A.bots = HWX.fighters.bots; A.missile = HWX.fighters.missile;
A.radarOn = () => radarT > 0.5; // search.js: high in the air nobody has to look at you

// ---------------------------------------------------------------- every frame
HWX.boot.push((G) => {
  g = G; P = g.police; const lose = P.clear.bind(P); P.clear = function () { A.alarm = 0; A.warn = 0; return lose(); };
  HWX.enter.push((pl, c) => { if (c && c.isBoat && c.army && !c.mine) { c.mine = true; A.theft('patrol boat'); } if (!c || c.isBoat) return; if (c.isPlane && c.S.army && !c.mine) { c.mine = true; c.hwArmy = 1; A.theft('fighter jet'); } else if (c.home && c.home.home === 'army' && !c.mine) { c.mine = true; c.hwArmy = 1; A.theft('helicopter'); } });
});
let siren = null, slow = 0;
HWX.tick.push((G, dt) => {
  if (!g || G.state !== 'play' || G.paused || !P.law) return; wantT = P.wanted >= 5 ? wantT + dt : 0; if (!P.wanted) A.tankT = 0;
  if ((slow -= dt) <= 0) { slow = 0.5; try { people(); room(); } catch (e) { console.warn('[army]', e); } if (A.near && !A.helis && HWX.heli && HWX.heli.park && (heliT += 0.5) > 3) { A.helis = 1; HWX.heli.park('army'); } } // the helicopters are painted when you come near for the first time
  watch(dt); units(dt); air(dt); if (A.alarm > 0) A.alarm -= dt;
  const M = g.audio && g.audio.mix; if (M && M.loop) { try { siren ||= M.loop('siren_wail', { place: true, send: 0.35 }); const on = A.alarm > 0; if (on || A.wail) { const p = M.place((HQ.x0 + HQ.x1) / 2, 12, (HQ.z0 + HQ.z1) / 2, 90, 1100, (A.sp ||= {})); siren.set(on ? p.g * 0.55 : 0, 0.62, p.lp, 0.3); siren.at(p, 0.1); A.wail = on; } } catch (e) { siren = null; A.alarm = Math.min(A.alarm, 0); } }
});
export { A as ARMY, angWrap };
