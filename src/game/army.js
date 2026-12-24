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
import { solveTwoBone } from '../entities/characters.js';

const V = () => new THREE.Vector3(), _a = V(), _b = V(), _c = V(), _d = V(), rnd = Math.random, flat = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const NAMES = ['Police_Male_02', 'Police_Male_02', 'Police_Female_01'], SAY = ['Halt! Military area!', 'Stop! You are not allowed in here!', 'Turn around, now!', 'Last warning!'], CENTRE = { x: -1285, z: -415 }, WARN = 9;
const A = (HWX.army = { guards: [], hot: false, warn: 0, alarm: 0, here: false, air: [], tankT: 0, stat: { shots: 0, shells: 0 }, NAMES });
let radarT = 0, g = null, P = null, wantT = 0, lookT = 0, sayT = 0, airT = 0, busy = false, heliT = 0, missT = 0;

// olive clothes over the officers' gear
export const uniform = (c) => c.dress({ plain: 1, id: 7100 + ((rnd() * 900) | 0), c: [[0.066, 0.075, 0.036], [0.06, 0.064, 0.032], [0.045, 0.034, 0.02]], skin: [0.75 + rnd() * 0.3, 0.75 + rnd() * 0.3, 0.75 + rnd() * 0.3].map((x, i, a) => (a[0] * 2 + x) / 3) });
A.uniform = uniform;

// both hands on the rifle: across the chest while walking, at the shoulder when aiming. Runs right after the body has been posed
const UP = new THREE.Vector3(0, 1, 0), _s = V(), _y = V(), _z = V(), _o = V(), _t = V(), _e = V(), _m4 = new THREE.Matrix4();
A.carry = (cop, mesh) => {
  const c = cop.c; mesh.visible = c.root.visible && !c.ragdoll && (c.hwD || 0) < 170; if (cop.held) return; cop.held = 1;
  c.after = () => {
    const B = c.bones; if (c.ragdoll || !B.rup || !B.lup || !B.spine2) return; c.root.updateMatrixWorld(true); const h = c.heading, w = clamp(c.aimW || 0, 0, 1), F = _a.set(Math.sin(h), 0, Math.cos(h)), R = _b.set(-Math.cos(h), 0, Math.sin(h)), ch = B.spine2.getWorldPosition(_c), sh = B.rup.getWorldPosition(_d);
    _s.set(0, 0, 0).addScaledVector(R, -0.6).addScaledVector(F, 0.36).addScaledVector(UP, -0.6).normalize(); if (w > 0.01 && c.aim) { _t.copy(c.aim).sub(sh).normalize(); _s.lerp(_t, w).normalize(); } else if (w > 0.01) _s.lerp(F, w).normalize();
    _o.copy(ch).addScaledVector(R, 0.13).addScaledVector(F, 0.25).addScaledVector(UP, -0.15); _t.copy(sh).addScaledVector(F, 0.3).addScaledVector(R, -0.06).addScaledVector(UP, -0.07); _o.lerp(_t, w); _z.crossVectors(_s, UP).normalize(); _y.crossVectors(_z, _s).normalize(); _m4.makeBasis(_s, _y, _z); _m4.setPosition(_o.x, _o.y, _o.z);
    _t.copy(_o).addScaledVector(_y, -0.02); _e.copy(sh).addScaledVector(UP, -0.4).addScaledVector(R, 0.3); solveTwoBone(B.rup, B.rfore, B.rhand, _t, _e, 1); _t.copy(_o).addScaledVector(_s, 0.3).addScaledVector(_y, 0.01); B.lup.getWorldPosition(_e); _e.addScaledVector(UP, -0.4).addScaledVector(R, -0.12); solveTwoBone(B.lup, B.lfore, B.lhand, _t, _e, 1);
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
  const p = g.player, me = P.body(), st = p.state, live = st !== 'dead' && st !== 'busted', inside = live && inFort(me.x, me.z, -1.5) && me.y < 26, soldiers = A.guards.filter((c) => c.alive && c.state !== 'down'); A.inside = inside; A.hot = live && inFort(me.x, me.z, 70) && P.wanted > 0; sayT -= dt;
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
A.unit = (u, type) => { const v = u.v; u.army = 1; v.army = 1; v.siren = false; u.crew = type === 'tank' ? 0 : type === 'mtruck' ? 4 : 2; u.tank = type === 'tank'; v.health = type === 'tank' ? 1000 : type === 'mtruck' ? 2200 : 1700; u.gunT = 1.5; u.fireT = 4; };
const GUNNER = { role: 'cop', soldier: 1, pos: V(), renderPos: V(), c: null }, PILOT = { role: 'cop', soldier: 1, pos: V(), renderPos: V(), c: null };

// the machine gun on the roof of the off-roader: it points forward and swings a little
function roofGun(u, dt, me, car) {
  const v = u.v; u.gunT -= dt; if (u.gunT > 0 || v.dead || !P.seen || !P.lethal()) return; const M = _a.set(0, 2.36, 0.75); v.group.localToWorld(M); _b.copy(me); _b.y += car ? 0.85 : 1.1; _c.copy(_b).sub(M); const d = _c.length(); _d.set(0, 0, 1).transformDirection(v.group.matrixWorld); if (d > 85 || d < 4 || _c.dot(_d) / d < 0.86) { u.gunT = 0.4; return; }
  if (!u.burst) { if (g.physics.ray(M.x, M.y, M.z, _c.x / d, _c.y / d, _c.z / d, d - 1, GROUPS.STATIC | GROUPS.CAR, undefined, v.body) && !clearShot(M, _c, d, v, car)) { u.gunT = 0.5; return; } u.burst = 7 + ((rnd() * 5) | 0); }
  GUNNER.pos.copy(M); GUNNER.renderPos.copy(M); u.gunT = --u.burst > 0 ? 0.085 : 2 + rnd() * 1.6; const w = g.weapons.fire(GUNNER, M.clone(), _b.clone(), { damage: 7, spread: 0.02 + Math.min(P.speed(), 32) * 0.0012 + d * 0.0003 }); A.stat.shots++;
  if (car && w.what === 'world' && w.point.distanceTo(car.group.position) < car.T.L * 0.6) { if (!car.T.armour) { car.health -= 13; if (HWX.stray && rnd() < 0.12) HWX.stray(car, GUNNER, w.point, _c.divideScalar(d)); if (rnd() < 0.16) g.player.damage(5, GUNNER, null, 'gun'); } }
}
function clearShot(M, c, d, v, car) { const h = g.physics.ray(M.x, M.y, M.z, c.x / d, c.y / d, c.z / d, d - 1, GROUPS.STATIC | GROUPS.CAR, undefined, v.body); return !h || (car && g.vehicles.byCollider.get(h.collider.handle) === car); }
// the tank: turns its turret to you, waits until it can see you, fires. The first shell lands close, the next ones closer
function tankGun(u, dt, me, car) {
  const v = u.v, S = v.turret; if (!S || v.dead) return; const d = flat(v.group.position, me); if (!P.seen || d > 240) { S.aim(null, dt, 0.5); return; } const vel = P.pace(_c), t = d / 210; _b.set(me.x + vel.x * t * 0.8, me.y + (car ? 0.7 : 0.3), me.z + vel.z * t * 0.8); const off = S.aim(_b, dt, 0.8); u.fireT -= dt; if (u.fireT > 0 || off > 0.025 || d < 13 || !P.lethal()) return;
  S.muzzle(_a, _d); _c.copy(_b).sub(_a); const l = _c.length(); if (!clearShot(_a, _c, l, v, car)) { u.fireT = 0.6; return; } GUNNER.pos.copy(_a); GUNNER.renderPos.copy(_a); u.nShot = (u.nShot || 0) + 1; if (shoot(v, GUNNER, Math.max(0.018, 0.075 - u.nShot * 0.014) + Math.min(P.speed(), 30) * 0.0009)) { A.stat.shells++; u.fireT = 4.4 + rnd() * 2; }
}
function units(dt) {
  const me = P.body(), p = g.player, car = p.state === 'car' ? p.vehicle : null; for (const u of P.units) { if (!u.army || u.v.driver) continue; u.v.siren = false; if (u.leave) continue; if (u.tank) tankGun(u, dt, me, car); else if (u.v.type === 'jeep' && !(u.empty)) roofGun(u, dt, me, car); }
  for (const u of P.units) if (u.tank && u.v.dead && !u.said) { u.said = 1; A.tankT = wantT + 70; }
}

// ---------------------------------------------------------------- fighters that come after you in the air
const bots = [];
function launch(me, vel) {
  const J = (HWX.planes || []).filter((p) => p.S.id === 'razor' && !p.pilot && !p.bot && !p.dead && p.mode === 'park' && p.pos.distanceTo(me) > 160); if (!J.length) return; const p = J[(rnd() * J.length) | 0], a = Math.atan2(vel.x, vel.z) + Math.PI + (rnd() - 0.5) * 1.1, d = 1000; p.pos.set(clamp(me.x + Math.sin(a) * d, -2600, 1900), Math.max(170, me.y + 60 + rnd() * 60), clamp(me.z + Math.cos(a) * d, -2100, 2100)); const y = Math.atan2(me.x - p.pos.x, me.z - p.pos.z); p.q.setFromAxisAngle(_a.set(0, 1, 0), y); const v0 = clamp(vel.length() + 25, 120, 230); p.vel.set(Math.sin(y) * v0, 0, Math.cos(y) * v0); p.w.set(0, 0, 0); p.pPos.copy(p.pos); p.pQ.copy(p.q); p.health = 100; p.ctl.thr = 0.9; p.airborne(); p.bot = { t: 0, gun: 0, burst: 0, msl: 9 + rnd() * 5, off: 0, aim: V().copy(p.vel).normalize() }; bots.push(p);
  if (bots.length === 1) g.hud.notify('Fighters of the army are coming after you.');
}
const k0 = (p, to, d) => _b.set(0, 0, 1).applyQuaternion(p.q).dot(to) / (d || 1);
function fly(p, dt, me, vel, hunt) {
  const B = p.bot, to = _a.copy(me).sub(p.pos), d = to.length(); B.t += dt; p.ctl.brake = 0; p.engineOn = p.engineK > 0; const s = p.vel.length();
  if (!hunt) { B.aim.set(p.pos.x - me.x, 90, p.pos.z - me.z).normalize(); p.ctl.thr = 1; if (d > 1500) { p.bot = null; bots.splice(bots.indexOf(p), 1); p.reset(); return; } p.aim = B.aim; return; }
  // behind you if possible: aim a little ahead of you, break off when too close, never into the ground or a building
  if (B.off > 0) B.off -= dt; else if (d < 130 && k0(p, to, d) > 0.4) { B.off = 2.6 + rnd() * 1.6; B.way = V().copy(p.vel).normalize(); B.way.y = 0.35; B.way.applyAxisAngle(_b.set(0, 1, 0), (rnd() - 0.5) * 1.4).normalize(); }
  const lead = Math.min(d / Math.max(s, 60), 2.2) * 0.7; if (B.off > 0) B.aim.lerp(B.way, Math.min(1, dt * 3)).normalize(); else B.aim.lerp(_b.copy(to).addScaledVector(vel, lead).normalize(), Math.min(1, dt * 4)).normalize();
  if ((B.see = (B.see || 0) - dt) <= 0) { B.see = 0.2; const h = p.ray(p.pos.x, p.pos.y, p.pos.z, p.vel.x / (s || 1), p.vel.y / (s || 1), p.vel.z / (s || 1), s * 3); B.up = h || p.pos.y < 55 || (p.gnd && p.agl < 45) ? 1 : 0; } if (B.up) { B.aim.y = Math.max(B.aim.y, 0.55); B.aim.normalize(); } if (p.pos.y > 900) B.aim.y = Math.min(B.aim.y, -0.1);
  p.aim = B.aim; const vm = vel.length(); const nose = _c.set(0, 0, 1).applyQuaternion(p.q), k = nose.dot(to) / (d || 1); p.ctl.thr = k < 0.45 && B.off <= 0 ? (s > 125 ? 0.1 : 0.7) : clamp(d > 650 ? 1 : 0.45 + (vm + (d - 230) * 0.12 - s) * 0.03, 0.12, 1); /* slow and tight while turning towards you */ PILOT.pos.copy(p.pos); PILOT.renderPos.copy(p.pos); if (!P.seen && d > 900) return;
  B.gun -= dt; if (B.gun <= 0 && k > 0.993 && d < 620) { if (!B.burst) B.burst = 10; B.gun = --B.burst > 0 ? 0.075 : 1.6 + rnd(); const c = g.player.craft, from = p.look.world(p.look.A.gun, V()), dir = _d.copy(me).addScaledVector(vel, d / 900).sub(from).normalize(), miss = 0.006 + 0.00001 * d + Math.min(0.02, (Math.abs(p.n - 1) + (c && c.n ? Math.abs(c.n - 1) : 0.6)) * 0.0028); dir.x += (rnd() - 0.5) * miss; dir.y += (rnd() - 0.5) * miss; dir.z += (rnd() - 0.5) * miss; dir.normalize(); A.stat.air = (A.stat.air || 0) + 1; if (HWX.airarms.shoot(PILOT, p, from, dir.clone(), { damage: 34, range: 800 }) === c) A.stat.airHit = (A.stat.airHit || 0) + 1; if (B.burst % 3 === 0) g.audio.play('gun_rifle', { pos: from, vol: 0.6 }); }
  B.msl -= dt; if (B.msl <= 0 && k > 0.94 && d > 330 && d < 1500) { B.msl = 15 + rnd() * 8; const from = p.look.world([2.5, 1.2, 0.6], V()), T = g.player; HWX.ordnance.fire({ kind: 'missile', pos: from, dir: nose.clone(), speed: s + 50, power: 1.1, by: PILOT, from: p, life: 7, turn: 0.75, target: () => (T.state === 'craft' ? T.renderPos : null) }); missT = 3; g.hud.subtitle('<b>MISSILE</b> Turn hard!', 2.5); g.audio.play('wanted', {}); }
}
function air(dt) {
  const p = g.player, c = p.state === 'craft' ? p.craft : null, up = !!c && !c.isBoat && p.renderPos.y > 22, me = p.renderPos, vel = P.pace(V()); if (c && c.vel) vel.copy(c.vel); else if (c && c.body) vel.copy(c.body.linvel()); const hunt = up && P.wanted >= 5; airT = hunt ? airT + dt : 0;
  // radar: whoever flies high is seen by everybody at four and five stars; low between the houses it loses you
  if (up && P.wanted >= 4 && P.search) { const low = p.renderPos.y < 42; radarT = low ? 0 : radarT + dt; if (radarT > 2.5) { radarT = 1.5; if (!P.seen) { P.search.sight(); if (!A.radar) { A.radar = 1; g.hud.subtitle('Their radar sees you. Fly low, under 40 m, to get out of it.', 6); } } else { P.search.lostT = 0; P.lastKnown.copy(p.renderPos); } } } else if (!up) radarT = 0;
  if (hunt && airT > 9 && bots.length < (P.lean ? 1 : 2) && (A.nextJ || 0) < P.law.t) { launch(me, vel); A.nextJ = P.law.t + 16; }
  for (const b of [...bots]) { if (b.dead || b.crashed || b.mode === 'dead' || b.mode === 'water') { b.bot = null; bots.splice(bots.indexOf(b), 1); A.nextJ = P.law.t + 25; continue; } fly(b, dt, me, vel, hunt); }
}
A.bots = bots;
A.radarOn = () => radarT > 0.5; // search.js: high in the air nobody has to look at you

// ---------------------------------------------------------------- every frame
HWX.boot.push((G) => {
  g = G; P = g.police; const lose = P.clear.bind(P); P.clear = function () { A.alarm = 0; A.warn = 0; return lose(); };
  HWX.enter.push((pl, c) => { if (c && c.isBoat && c.army && !c.mine) { c.mine = true; A.theft('patrol boat'); } if (!c || c.isBoat) return; if (c.isPlane && c.S.army && !c.mine) { c.mine = true; A.theft('fighter jet'); } else if (c.home && c.home.home === 'army' && !c.mine) { c.mine = true; A.theft('helicopter'); } });
});
let siren = null, slow = 0;
HWX.tick.push((G, dt) => {
  if (!g || G.state !== 'play' || G.paused || !P.law) return; wantT = P.wanted >= 5 ? wantT + dt : 0; if (!P.wanted) A.tankT = 0;
  if ((slow -= dt) <= 0) { slow = 0.5; try { people(); } catch (e) { console.warn('[army]', e); } if (A.near && !A.helis && HWX.heli && HWX.heli.park && (heliT += 0.5) > 3) { A.helis = 1; HWX.heli.park('army'); } } // the helicopters are painted when you come near for the first time
  watch(dt); units(dt); air(dt); if (A.alarm > 0) A.alarm -= dt;
  const M = g.audio && g.audio.mix; if (M && M.loop) { try { siren ||= M.loop('siren_wail', { place: true, send: 0.35 }); const on = A.alarm > 0; if (on || A.wail) { const p = M.place((HQ.x0 + HQ.x1) / 2, 12, (HQ.z0 + HQ.z1) / 2, 90, 1100, (A.sp ||= {})); siren.set(on ? p.g * 0.55 : 0, 0.62, p.lp, 0.3); siren.at(p, 0.1); A.wail = on; } } catch (e) { siren = null; A.alarm = Math.min(A.alarm, 0); } }
});
export { A as ARMY, angWrap };
