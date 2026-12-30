// Street event "mugging". Somebody holds a passer-by up; when you come near he grabs the bag and runs: through alleys and squares, over benches and low walls, throwing
// bins and shoving people, looking back at you. Never the same: some shoot over their shoulder, some have a car with running engine round the corner, some just run out of breath.
// Ways to end it: run him down (sprint into him), hurt him, make him give up, stop the car; or rob the victim yourself, or let him go.
//   E.st: 'rob' → 'run' → 'drive' (in the car) → 'drop' (the bag lies there) → 'carry' (you have it) → 'thank'; 'gone' = you robbed the victim
import * as THREE from 'three';
import { HWX } from '../core/hooks.js';
import { clamp, damp, lerp, smooth } from '../core/utils.js';
import { mood } from './moods.js';

const L = HWX.life, K = L.kit, rnd = Math.random, V = (x, y, z) => new THREE.Vector3(x, y, z), _a = V(), _b = V();
let g = null;
const say = (p, topic, o) => HWX.talk && HWX.talk.say(p, topic, { sure: true, far: 40, gap: 3, ...o }), who = (v) => (v && v.c.g === 'f' ? 'her' : 'him'), flat = (a, b) => Math.hypot(a.x - b.x, a.z - b.z), foot = () => g.player.state === 'foot', gone = (p) => !p || !p.alive || g.peds.list.indexOf(p) < 0, down = (p) => gone(p) || p.state === 'down';

// a car at the kerb, 40 to 85 m from the victim, its driver ready
async function waitingCar(E) {
  let k = null; for (let i = 0; i < 40 && !k; i++) { const a = rnd() * 6.28, r = 40 + rnd() * 45, n = K.nearLane(E.s.x + Math.sin(a) * r, E.s.z + Math.cos(a) * r, 12, (l) => l.k === l.lanes - 1 && l.len > 40); if (n && n.t > 10 && n.t < n.l.len - 12 && K.carFree(n.x, n.z, 8) && !K.seen(n.x, 1, n.z, 90)) k = n; }
  if (!k) return; const l = k.l, side = l.axis === 'z' ? [Math.sign(l.ax - l.rd.pos) || 1, 0] : [0, Math.sign(l.az - l.rd.pos) || 1], v = K.mkCar(rnd() < 0.5 ? 'coupe' : 'sedan', k.x + side[0] * 1.1, k.z + side[1] * 1.1, l.yaw, ['#22262c', '#6a1f24', '#d8d4c8', '#31485c'][(rnd() * 4) | 0]);
  E.cars.push(v); E.v = v; v.health = 850; K.park(v); if (g.traffic.hwHz) g.traffic.hwHz.set(v, 600); const c = await K.mkChar(); if (E.dead || !K.near) return K.dropChar(c); if (c) { K.seatIn(v, c); E.chars.push(c); E.wheel = c; }
}

L.add('mug', {
  w: (c) => (c.car ? 0.6 : 1.1) * (c.night ? 1.2 : 1),
  async begin() {
    const near = foot(), s = K.walkSpot(near ? 32 : 70, near ? 72 : 120, { noPark: 1 }); if (!s) return null;
    const E = K.newEv('mug', 'Mugging in progress', s.x, s.z, { ic: '!', col: '#ff5a3a', far: 190, max: 120 }), ax = -s.nz, az = s.nx, x = s.x + ax * 1.15, z = s.z + az * 1.15; E.s = s; E.sT = E.runT = 0; E.shoots = rnd() < 0.35; E.quitAt = 24 + rnd() * 18;
    E.vic = K.addPed(E, await K.mkPed({ x: s.x, z: s.z, h: Math.atan2(ax, az), fem: rnd() < 0.6, role: 'hwl', ev: E, brain: (e, dt) => victim(E, e, dt), init: (e) => { e.onHurt = (t) => { if (t === g.player) E.hurt = 1; }; e.onDeath = (t) => { if (t === g.player) { E.hurt = 1; g.police.crime('killped', e.pos, e); } }; } }));
    E.mug = K.addPed(E, await K.mkPed({ x, z, h: Math.atan2(-ax, -az), male: 1, role: 'hwl', hp: 60, ev: E, brain: (e, dt) => mugger(E, e, dt), init: (e) => { e.onHurt = () => { if (E.st === 'rob') run(E); E.runT += 6; }; } }));
    if (!E.vic || !E.mug || E.dead) { L.end(); return null; }
    E.st = 'rob'; mood(E.vic.c, 'up', null, 1.5); E.mug.c.playGesture('m_gestic_talk_angry_01', true, 0.3); K.ping(); K.say("<b>Mugging</b> ahead. Stop the mugger, or help yourself to the victim's cash.", 5);
    if (rnd() < (near ? 0.3 : 0.6)) waitingCar(E).catch(() => {}); return E;
  },
  tick(E, dt) {
    const v = E.vic, m = E.mug, me = K.ppos(); E.sT += dt;
    if (E.hurt && !E.joined) { E.joined = 1; K.award(0, 0, 6, 'Hurt the victim'); if (!down(v)) { v.role = 'civ'; v.flee(me, 12); } return K.endEv(E, null, 'hurt'); }
    if (E.st === 'rob') { E.blip.x = E.s.x; E.blip.z = E.s.z; if (K.dist(E.s) < (foot() ? 13 : 20) || E.sT > 34) run(E); }
    if ((E.st === 'rob' || E.st === 'run') && !E.joined && !E.took && foot() && !down(v) && flat(v.pos, me) < 2.4) K.offer(1, 'Rob them too', () => { E.joined = 1; K.award(150, 0, 7, 'Robbed a mugging victim'); g.police.crime('robbery', v.pos, v); mood(v.c, null); v.role = 'civ'; v.flee(g.player.renderPos, 12); K.dropPed(v, true); E.peds = E.peds.filter((p) => p !== v); E.vic = null; E.st = 'gone'; E.sT = 0; say(m, 'mugger'); });
    if ((E.st === 'run' || E.st === 'rob') && m && (!m.alive || m.state === 'down')) drop(E, m.pos, 'He dropped the bag. <b>Grab it.</b>');
    if (E.st === 'run' && m) { E.blip.x = E.x = m.pos.x; E.blip.z = E.z = m.pos.z; E.lost = flat(m.pos, me) > 62 ? (E.lost || 0) + dt : 0; if (E.lost > 5 || E.runT > 75) return K.endEv(E, 'The mugger got away.', 'escaped'); }
    if (E.st === 'drive') drive(E, dt, me);
    if (E.st === 'drop') { E.blip.x = E.pk.x; E.blip.z = E.pk.z; if (K.pickTick(E.pk, dt)) { K.dropPick(E, E.pk); E.pk = null; g.audio.play('pickup', {}); E.st = 'carry'; E.sT = 0; E.took = 1; E.max = E.t + 70; if (gone(v)) return keep(E); K.say(`Got the bag. Take it back to ${who(v)} (<b>marker</b>), or walk off and keep it.`, 6); } }
    if (E.st === 'carry') {
      if (gone(v)) return keep(E); E.blip.x = E.x = v.pos.x; E.blip.z = E.z = v.pos.z; const d = flat(v.pos, me); E.near = Math.min(E.near ?? 1e9, d);
      if (d < 3.2 && !down(v)) { K.bump('mugStop'); K.award(E.ran > 60 ? 420 : 260, 5, 0, 'Bag returned'); say(v, 'thanks'); E.st = 'thank'; E.sT = 0; v.c.playGesture('m_gestic_talk_excited_02', true, 0.3); } else if (d > E.near + 55 || E.sT > 60) return keep(E);
    }
    if (E.st === 'thank' && E.sT > 3.5) return K.endEv(E, null, 'returned');
    if (E.st === 'gone' && E.sT > 6) return K.endEv(E, null, 'joined');
  },
  clean(E) { if (E.pk) K.dropPick(E, E.pk); for (const p of E.peds) if (p.alive) { p.eyeT = 0; mood(p.c, null); g.weapons.dropGun(p); } },
});
const keep = (E) => { K.award(320, 0, 6, 'Kept the bag'); return K.endEv(E, null, 'kept'); };

function run(E) {
  E.st = 'run'; E.sT = 0; const v = E.vic, m = E.mug; if (m && !gone(m)) { m.c.stopGesture(0.15); m.c.aimW = 0; m.c.aim = null; }
  if (v && !gone(v)) { v.c.stopGesture(0.2); mood(v.c, null); g.audio.play(v.c.g === 'f' ? 'scream_f' : 'scream_m', { pos: v.pos, vol: 0.6 }); say(v, 'robbed'); } if (HWX.notice) HWX.notice.stir(E.s, 24, 'chase');
}
function drop(E, at, text) {
  E.st = 'drop'; E.sT = 0; E.ran = flat(at, E.s); E.max = E.t + 100; const s = g.police.officers.nav.spot(at.x + 0.7, at.z + 0.35) || at; E.pk = K.pickup(s.x, s.z, 'wallet'); E.blip.ic = '$'; K.say(text, 4);
}

// ---------------------------------------------------------------- the mugger
function mugger(E, m, dt) {
  const c = m.c, R = g.peds.runner, v = E.vic, me = K.ppos();
  if (E.st === 'rob' && v) { // the gun in the victim's face, now and then a look round
    m.speed = damp(m.speed, 0, 8, dt); m.heading = Math.atan2(v.pos.x - m.pos.x, v.pos.z - m.pos.z); c.aimW = damp(c.aimW || 0, 1, 6, dt); (c.aim ||= V(0, 0, 0)).set(v.pos.x, v.pos.y + 1.25, v.pos.z); g.weapons.placeGun(m, c, c.aim, true); return;
  }
  if (E.st === 'run' && m.st !== 'quit') return flight(E, m, dt, me);
  c.aimW = damp(c.aimW || 0, 0, 8, dt); if (c.aimW < 0.05) c.aim = null; g.weapons.placeGun(m, c, null, false);
  if (m.st === 'quit' && (E.st === 'run' || (E.st === 'drop' && E.sT < 9 && flat(m.pos, me) < 14))) { m.speed = damp(m.speed, 0, 9, dt); m.heading += clamp(Math.atan2(Math.sin(Math.atan2(me.x - m.pos.x, me.z - m.pos.z) - m.heading), Math.cos(Math.atan2(me.x - m.pos.x, me.z - m.pos.z) - m.heading)), -6 * dt, 6 * dt); return; }
  // without the bag nobody follows him: he makes off
  if (c._mood) mood(c, null); m.t2 = (m.t2 || 0) - dt; if (!m.goal || (m.way && m.way.lost) || flat(m.goal, m.pos) < 2.2) { if (m.t2 > 0) return R.stop(m, dt); m.t2 = 0.5; m.goal = R.away(m, me); if (!m.goal) return; } R.go(m, dt, m.goal.x, m.goal.z, 4.6);
}
function flight(E, m, dt, me) {
  const c = m.c, q = m.pos, R = g.peds.runner, d = flat(q, me), p = g.player; E.runT += dt; m.t2 = (m.t2 || 0) - dt;
  // caught: you ran into him
  if (foot() && d < 1.15 && Math.hypot(p.vel.x, p.vel.z) > 3.6 && Math.abs(p.renderPos.y - q.y) < 1) { m.knockDown(V(p.vel.x * 0.9, 1.2, p.vel.z * 0.9)); g.audio.play('bodyhit', { pos: q, vol: 0.8 }); if (p.c.jolt) p.c.jolt(p.vel.x * 0.3, p.vel.z * 0.3, 1); if (HWX.rush && HWX.rush.style) HWX.rush.style(40, 'Tackle'); return; }
  const tired = smooth(E.quitAt * 0.5, E.quitAt, E.runT);
  if ((tired >= 1 && d < 16) || (E.cornered > 2 && d < 8)) return quit(E, m, me);
  // where to: the car, if it is still there, else away from you
  const v = E.v, car = v && !v.dead && !v.stowed && v.driver == null && g.player.vehicle !== v && flat(v.group.position, q) < 110 && v.health > 400;
  if (car) {
    const D = v.doorWorld(-1); m.goal = D; if (flat(D, q) < 1.5) return board(E, m);
    if (flat(D, q) < 9 && !E.called) { E.called = 1; say(m, 'wheels'); }
  } else if (m.goal && m.t2 <= 0) { // you are in his way: another one
    m.t2 = 0.35; const gx = m.goal.x - q.x, gz = m.goal.z - q.z, l = Math.hypot(gx, gz) || 1; if (l < 2.6 || (m.way && m.way.lost) || (d < 11 && ((me.x - q.x) * Math.sin(m.heading) + (me.z - q.z) * Math.cos(m.heading)) / d > 0.35)) m.goal = null;
  }
  if (!m.goal) { if (E.look > 0) E.look -= dt; else { m.goal = R.away(m, me, { near: 22, far: 46 }); if (!m.goal) { E.cornered = (E.cornered || 0) + 1; E.look = 0.25; } else E.cornered = 0; } }
  const sp = lerp(5.75, 4.1, tired) * (d > 40 ? 0.86 : d < 7 ? 1.05 : 1); if (m.goal) R.go(m, dt, m.goal.x, m.goal.z, sp); else m.steer(dt, q.x * 2 - me.x, q.z * 2 - me.z, sp, 9); // (nothing found yet: straight away from you, walls hold him)
  m.eye = R.glance(m, me, dt); m.eyeT = m.eye ? m.t + 0.1 : 0; // is he still behind me?
  if (d < 26 && rnd() < dt * 0.12) say(m, 'mugger', { gap: 9 });
  // a bin or a chair he passes flies into your way
  if (d < 17 && (E.binT = (E.binT || 0) - dt) <= 0 && HWX.props && HWX.props.loose) { const o = HWX.props.loose(q.x, q.z, 1.7); E.binT = 0.15; if (o) { E.binT = 3; E.bins = (E.bins || 0) + 1; const x = me.x - q.x, z = me.z - q.z; HWX.props.knock(o, (x / d) * 3.4, 1.6, (z / d) * 3.4, -(z / d) * 5, rnd() * 2 - 1, (x / d) * 5); g.audio.play('clang', { pos: q, vol: 0.7 }); if (c.jolt) c.jolt(-x / d, -z / d, 1.5, 2); } }
  // people in his way get his shoulder
  for (const o of g.peds.list) if (o !== m && o.role === 'civ' && o.alive && o.state !== 'down' && !(o.shoved > o.t) && Math.abs(o.pos.x - q.x) < 0.8 && flat(o.pos, q) < 0.8) { o.shoved = o.t + 4; const x = Math.sin(m.heading), z = Math.cos(m.heading); if (HWX.falls) HWX.falls.stumble(o.c, x, z, 0.7); o.aside = { t: 0.35, x: x * 1.6 + z * 1.2, z: z * 1.6 - x * 1.2 }; say(o, 'mugshove', { gap: 2 }); }
  // some have a gun and use it, badly
  const G = E.shoots && d > 7 && d < 30; if (G && (E.shT = (E.shT ?? 2.5) - dt) <= 0 && g.police.lineOfSight(q, me)) { E.shT = 3 + rnd() * 3; const h = c.bones.rhand.getWorldPosition(_a), at = _b.set(me.x + (rnd() - 0.5) * 3.4, me.y + 1 + rnd(), me.z + (rnd() - 0.5) * 3.4), dir = at.clone().sub(h).normalize(); g.weapons.fire(m, h.clone().addScaledVector(dir, 0.3), at.clone(), { damage: 5, spread: 0.05 }); g.peds.panic(q, m, 26); }
  c.aimW = damp(c.aimW || 0, 0, 6, dt); g.weapons.placeGun(m, c, null, !!E.shoots);
}
function quit(E, m, me) {
  m.st = 'quit'; m.eyeT = 0; g.weapons.dropGun(m); mood(m.c, 'up', null, 2); say(m, 'quit'); const x = me.x - m.pos.x, z = me.z - m.pos.z, l = Math.hypot(x, z) || 1; _a.set(m.pos.x + (x / l) * 0.5 - 0.7, 0, m.pos.z + (z / l) * 0.5 - 0.35); drop(E, _a, 'He gives up. <b>Take the bag.</b>'); if (HWX.rush && HWX.rush.style) HWX.rush.style(25, 'Run down');
}

// ---------------------------------------------------------------- the car
function board(E, m) {
  const v = E.v, name = m.c.T.name, look = m.c.outfit; E.st = 'drive'; E.sT = 0; g.weapons.dropGun(m); K.dropPed(m); E.peds = E.peds.filter((p) => p !== m); E.mug = null; g.audio.play('door_close', { pos: v.group.position, vol: 0.8 }); if (g.traffic.hwHz) g.traffic.hwHz.delete(v);
  K.mkChar(name).then((c) => { if (!c) return; if (E.dead || E.st !== 'drive' || g.vehicles.list.indexOf(v) < 0) return K.dropChar(c); c.dress(look); K.seatIn(v, c, -1); E.chars.push(c); });
  const f = K.farRoute(v, 250, 700); E.A = { pts: f ? K.lanePts(f.route, true) : [], i: 0, aggr: 1, flee: 1 }; E.max = E.t + 100; E.far = 300; E.h0 = v.health; K.say('He is in the car. <b>Wreck it</b> to stop them.', 4);
}
function drive(E, dt, me) {
  const v = E.v, q = v && v.group.position; if (!v || v.stowed || g.vehicles.list.indexOf(v) < 0) return K.endEv(E, null, 'gone'); E.blip.x = E.x = q.x; E.blip.z = E.z = q.z;
  if (!E.halt) {
    if (K.drive(v, E.A, dt, 24)) { const f = K.farRoute(v, 250, 700); if (f) E.A = { pts: K.lanePts(f.route, true), i: 0, aggr: 1, flee: 1 }; } E.slow = E.sT > 5 && Math.abs(v.speed) < 1.2 ? (E.slow || 0) + dt : 0;
    if (flat(q, me) > 260 || E.sT > 95) return K.endEv(E, 'They got away.', 'escaped'); if (v.health > E.h0 - 330 && !v.dead && E.slow < 4 && g.player.vehicle !== v) return; E.halt = 1; E.sT = 0;
  }
  K.park(v); if (Math.abs(v.speed) > 1.5 && E.sT < 4 && g.player.vehicle !== v) return;
  // both get out and run, the bag stays behind
  const n = E.chars.map((c) => c.T.name); for (const c of E.chars) K.dropChar(c); E.chars = []; [1, -1].forEach((s, i) => { if (!n[i] || (s > 0 && g.player.vehicle === v)) return; const D = v.doorWorld(s); g.peds.spawnFleeing(D, me, n[i], (p) => { say(p, 'quit'); }); }); if (g.traffic.hwHz) g.traffic.hwHz.set(v, 600);
  drop(E, v.doorWorld(-1), 'They run for it. <b>The bag</b> is by the car.');
}

// ---------------------------------------------------------------- the victim
function victim(E, e, dt) {
  const m = E.mug, c = e.c, R = g.peds.runner, me = K.ppos(), look = (x, z) => { e.speed = damp(e.speed, 0, 6, dt); const w = Math.atan2(x - e.pos.x, z - e.pos.z) - e.heading; e.heading += clamp(Math.atan2(Math.sin(w), Math.cos(w)), -4 * dt, 4 * dt); };
  if (e.state === 'flee') { mood(c, null); K.dropPed(e, true); E.peds = E.peds.filter((p) => p !== e); E.vic = null; return; }
  if (E.st === 'rob' && m) return look(m.pos.x, m.pos.z);
  if (E.st === 'run' && m && E.sT < 7.5 && E.sT > 0.5) { R.go(e, dt, m.pos.x, m.pos.z, 4.3 - E.sT * 0.25); return; } // runs after him, not for long
  if (E.st === 'run' || E.st === 'drive') { if (!E.puff) { E.puff = 1; say(e, 'robbed2'); } const at = E.st === 'run' && m ? m.pos : E.v ? E.v.group.position : me; look(at.x, at.z); mood(c, E.sT % 7 < 3.5 ? 'point' : null, _a.set(at.x, 1.2, at.z)); return; }
  if (c._mood) mood(c, null); look(me.x, me.z); if (E.st === 'carry' && flat(e.pos, me) > 7 && flat(e.pos, me) < 60) R.go(e, dt, me.x, me.z, 2.2); // comes to meet you
}
HWX.boot.push((g0) => { g = g0; });
