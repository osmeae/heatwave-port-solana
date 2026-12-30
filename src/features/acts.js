// What people do because of something that happened to them or in front of them. One thing at a time: p.act = { k, t, tick(p, dt, A) -> does it go on?, end(p, A) }.
// It runs inside his ordinary thinking (Peds.civBrain); a fright, a fall or death ends it. features/notice.js decides who does what, features/moods.js has the hands.
//   HWX.acts.start(p, kind, o)   kinds: watch, cower, cover, up, bumped, shove, stared, owner, admire, gather, kneel, lamp, shelter, quarrel, pant
import * as THREE from 'three';
import { HWX } from '../core/hooks.js';
import { angDamp, damp } from '../core/utils.js';
import { gesture } from '../game/gaits.js';
import { mood } from './moods.js';

const rnd = Math.random, V = () => new THREE.Vector3(), _a = V(), _b = V(), flat = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
let g = null;
const X = (HWX.acts = { n: {}, live: 0 }), KIND = {};
const say = (p, topic, o) => HWX.talk && HWX.talk.say(p, topic, o), me = () => g.player.renderPos, run = () => g.peds.runner;
const own = (p, k) => gesture(p.c, k, 0.35);
const still = (p, dt, at, k = 4) => { p.speed = damp(p.speed, 0, 7, dt); if (at) p.heading = angDamp(p.heading, Math.atan2(at.x - p.pos.x, at.z - p.pos.z), k, dt); };
export const eye = (p, x, y, z, sec = 0.2) => { p.eye = (p.eye || V()).set(x, y, z); p.eyeT = p.t + sec; };
const off = (p) => { p.c.stopGesture(0.4); mood(p.c, null); };

// free for something new: an ordinary passer-by on his feet, not in a job, an arrest or a street event
X.free = (p) => p.role === 'civ' && p.alive && !p.brain && !p.act && !p.hwCall && !p.onDeath && (p.state === 'walk' || p.state === 'idle') && !p.c.blend;
X.start = (p, k, o = {}) => {
  if (!KIND[k] || p.c.ragdoll || p.hopT > 0) return null; if (p.act) X.stop(p); const A = (p.act = { k, t: 0, ...o }); X.n[k] = (X.n[k] || 0) + 1;
  A.was = p.state === 'idle' && p.idleT > 3 && p.idleT < 90 ? { t: p.idleT, g: p.c.gesture && p.c.gesture.name } : null; if (p.hw && p.hw.k !== 'f' && p.hw !== p.seg) p.hw = null; p.state = 'idle'; p.idleT = 99; p.onRoad = false; p.c.phone(null); p.c.stopGesture(0.25); const D = KIND[k]; A.tick = D.tick; A.end = D.end; if (D.begin) D.begin(p, A); return A;
};
X.stop = (p) => {
  const A = p.act; if (!A) return; p.act = null; if (A.end) A.end(p, A); off(p); p.low = 0; if (!p.alive || p.state === 'down' || p.state === 'flee') return;
  if (A.was && !A.moved) { p.state = 'idle'; p.idleT = A.was.t; if (A.was.g) p.c.playGesture(A.was.g, true, 0.5); } else { p.state = 'walk'; p.idleT = 0; } // friends who were talking go on talking
};
// called first thing in his thinking; true = he is busy
X.tick = (p, dt) => {
  const A = p.act; if (!A) return false; if (p.state === 'flee' || p.state === 'down' || !p.alive) { p.act = null; if (A.end) A.end(p, A); mood(p.c, null); p.low = 0; return false; }
  A.t += dt; let on = false; try { on = A.tick(p, dt, A); } catch (e) { X.err = String((e && e.stack) || e).slice(0, 300); } if (p.act === A && !on) X.stop(p); if (p.state === 'idle' || p.state === 'walk') g.peds.dodge(p, dt); return true;
};
// on his way to a place; true = there
const go = (p, dt, A, x, z, v, near = 0.7) => { if (Math.hypot(x - p.pos.x, z - p.pos.z) < near) return true; A.moved = 1; run().go(p, dt, x, z, v); if (p.way.lost) { A.lost = 1; return true; } return false; };

// ---------------------------------------------------------------- looking on
// o: v (a vehicle) or at (a point), sec, style: look, ears, film, point, wave, mouth, nod
KIND.watch = {
  begin(p, A) { const s = A.style; if (s === 'film') own(p, '_take_picture'); else if (s === 'wave') own(p, '_wave_01'); else if (s === 'shrug') p.c.playGesture('m_gestic_shrug_01', false, 0.25, false, true); A.min = 1e9; A.sec ??= 3 + rnd() * 3; },
  tick(p, dt, A) {
    const q = A.v ? A.v.group.position : A.at; still(p, dt, q, 5); eye(p, q.x, q.y + (A.v ? 1 : A.h || 1.4), q.z); const d = flat(p.pos, q);
    if (A.style === 'look' && A.v && A.v.siren && d < 12 && p.ch.nerve < 0.45) A.style = 'ears'; // too loud after all
    if (A.style === 'ears') { if (d < 24 && A.v && A.v.siren) mood(p.c, 'ears'); else if (d > 30) mood(p.c, null); } else if (A.style === 'point') mood(p.c, A.t > 0.4 && A.t < 2.6 ? 'point' : null, _a.set(q.x, q.y + 1, q.z)); else if (A.style === 'mouth') mood(p.c, A.t < A.sec - 1 ? 'mouth' : null);
    if (A.v) { A.min = Math.min(A.min, d); if (A.v.stowed || A.v.dead || d > 110 || (d > A.min + 20 && d > 26 && A.t > 1.4)) return false; return A.t < 14; } return A.t < A.sec;
  },
};
// ---------------------------------------------------------------- shots and guns
KIND.cower = { // down on the spot, hands over the head
  begin(p, A) { own(p, '_crouch_idle'); if (rnd() < 0.75) mood(p.c, 'head', null, 1.5); p.low = 1; A.sec ??= 5 + rnd() * 8; },
  tick(p, dt, A) { still(p, dt, A.t < 0.6 && A.from ? A.from : null, 3); return A.t < A.sec; },
  end(p, A) { p.low = 0; if (p.alive && p.state !== 'down' && p.state !== 'flee') { if (A.from && flat(A.from, p.pos) < 25 && rnd() < 0.7) { mood(p.c, null); p.act = null; p.flee(A.from, 5 + rnd() * 5); } else p.haste = { t: p.t + 12, v: 2.1 }; } },
};
KIND.cover = { // behind a car or the corner of a house, down there, a look over it now and then
  begin(p, A) { A.sec = 8 + rnd() * 9; },
  tick(p, dt, A) {
    if (!A.there) { A.moved = 1; if (go(p, dt, A, A.x, A.z, 5 * p.ch.k, 0.5) || A.t > 5) { A.there = 1; A.t0 = A.t; if (!A.lost) { own(p, '_crouch_idle'); p.low = 1; } } return true; }
    still(p, dt, A.from, 5); const u = (A.t - A.t0) % 4.2; if (u > 3.1 && p.low) { p.c.stopGesture(0.3); p.low = 0; } else if (u < 3 && u > 0.2 && !p.low) { own(p, '_crouch_idle'); p.low = 1; } if (A.from) eye(p, A.from.x, A.from.y + 1.2, A.from.z); return A.t - A.t0 < A.sec;
  },
  end(p) { p.low = 0; p.haste = { t: p.t + 10, v: 2.1 }; },
};
KIND.up = { // a gun is pointed at him. o.how: up, beg, frozen
  begin(p, A) { if (A.how === 'beg') { own(p, '_crouch_idle'); p.low = 1; mood(p.c, 'beg', null, 1.5); } else mood(p.c, 'up', null, 1.5); A.aimed = p.t; say(p, 'gun', { sure: true, gap: 5 }); },
  tick(p, dt, A) {
    const q = me(), d = flat(p.pos, q); still(p, dt, q, 6); eye(p, q.x, q.y + 1.3, q.z); if (p.aimed > p.t - 0.5) A.aimed = p.t; if (A.how !== 'beg' && A.t < 1.2 && d < 5) p.speed = 0; if (p.t - A.aimed > (A.robbed ? 0.4 : 1.6 + p.ch.nerve)) return false;
    if (!A.robbed && d < 3 && g.player.state === 'foot' && HWX.life) HWX.life.kit.offer(d, 'Take the wallet', () => { A.robbed = 1; A.aimed = p.t - 1; HWX.life.kit.award(Math.round(15 + rnd() * rnd() * 160), 0, 5, 'Wallet'); g.police.crime('robbery', p.pos, p); g.audio.play('pickup', {}); }); return true;
  },
  end(p) { p.low = 0; if (p.alive && p.state !== 'down' && p.state !== 'flee') { p.act = null; mood(p.c, null); p.flee(me(), 9 + rnd() * 6); } },
};
// ---------------------------------------------------------------- you and him
KIND.bumped = {
  begin(p, A) { const n = A.n || 1; A.sec = 1.3 + rnd() * 1.4; if (n > 2 || p.ch.nerve > 0.75) p.c.playGesture(p.c.sex === 'f' ? 'f_idle_angry_02' : 'm_gestic_talk_angry_01', true, 0.25); else if (rnd() < 0.4) p.c.playGesture('m_gestic_shrug_01', false, 0.2, false, true); },
  tick(p, dt, A) { const q = me(); still(p, dt, q, 7); eye(p, q.x, q.y + 1.55, q.z); if (!A.said && A.t > 0.35) { A.said = 1; if (rnd() < 0.75) say(p, A.n > 1 ? 'bump2' : 'bump', { gap: 3 }); } return A.t < A.sec; },
  end(p) { if (p.state !== 'flee') p.haste = { t: p.t + 6, v: 1.8 }; },
};
KIND.shove = { // enough is enough: he pushes back
  begin(p) { say(p, 'shove', { sure: true, gap: 2 }); },
  tick(p, dt, A) {
    const q = me(), d = flat(p.pos, q); eye(p, q.x, q.y + 1.5, q.z); if (g.player.state !== 'foot' || d > 5) return false; if (!A.hit && d > 0.95) { A.moved = 1; p.steer(dt, q.x, q.z, 2.4, 10); return A.t < 3; } still(p, dt, q, 10); if (!A.hit) { A.hit = A.t; }
    if (A.t - A.hit < 0.5) mood(p.c, 'beg', null, 0); if (!A.push && A.t - A.hit > 0.18) { A.push = 1; const c = g.player.c, x = (q.x - p.pos.x) / (d || 1), z = (q.z - p.pos.z) / (d || 1); if (HWX.falls) HWX.falls.stumble(c, x, z, 0.8); g.player._lock = 0.22; g.player._lv = { x: x * 3, z: z * 3, k: 6 }; g.audio.play('bodyhit', { pos: q, vol: 0.4 }); } if (A.t - A.hit > 0.5) mood(p.c, null); return A.t - A.hit < 1.6;
  },
  end(p) { p.haste = { t: p.t + 9, v: 2 }; },
};
KIND.stared = {
  begin(p) { say(p, 'stare', { sure: true, gap: 8 }); if (rnd() < 0.6) p.c.playGesture('m_gestic_shrug_01', false, 0.25, false, true); },
  tick(p, dt, A) { const q = me(); still(p, dt, q, 5); eye(p, q.x, q.y + 1.6, q.z); return A.t < 2.8; }, end(p) { p.haste = { t: p.t + 6, v: 1.8 }; },
};
KIND.owner = { // you took his car: he runs after it, knocks on the window, gives up and calls
  begin(p, A) { A.moved = 1; A.max = 7 + rnd() * 6; say(p, 'thief', { sure: true, gap: 2, far: 60 }); },
  tick(p, dt, A) {
    const v = A.v, q = v.group.position, d = flat(p.pos, q), sp = Math.abs(v.speed || 0), c = p.hwCall; if (c && c.phase === 'call') return false; if (v.stowed || g.player.vehicle !== v) return A.t < 1; eye(p, q.x, q.y + 1, q.z);
    if (!A.quit && (d > 42 || A.t > A.max || p.way?.lost)) { A.quit = A.t; mood(p.c, null); say(p, 'gone', { sure: true, gap: 4, far: 60 }); p.c.playGesture(p.c.sex === 'f' ? 'f_idle_angry_02' : 'm_gestic_talk_angry_01', true, 0.3); } if (A.quit) { still(p, dt, q, 6); return A.t - A.quit < 4; }
    const D = v.doorWorld(A.side || (A.side = flat(v.doorWorld(1), p.pos) < flat(v.doorWorld(-1), p.pos) ? 1 : -1)); const e = flat(D, p.pos);
    if (e < 0.75 && sp < 3) { still(p, dt, q, 10); mood(p.c, 'knock', _a.set(q.x, q.y + 1.05, q.z)); if ((A.kn = (A.kn || 0) - dt) <= 0) { A.kn = 0.42; g.audio.play('hit_body', { pos: q, vol: 0.45 }); } if (!A.win) { A.win = 1; say(p, 'window', { sure: true, gap: 4 }); } A.max = Math.max(A.max, A.t + 0.5); if (A.t > 22) A.quit = A.t; return true; }
    if (p.c._mood) mood(p.c, null); if (sp < 3 || d > 7) run().go(p, dt, D.x, D.z, 5.7 * p.ch.k); else p.steer(dt, D.x, D.z, 5.7, 8); if (A.t > 2.5 && rnd() < dt * 0.2) say(p, 'thief', { gap: 5, far: 50 }); return true;
  },
  end(p, A) { const L = g.police.law, r = L && L.open && [...L.open].reverse().find((o) => !o.done && o.v === A.v); if (r && p.alive && p.state !== 'down' && !p.hwCall && L.witnesses.length < 3) { p.act = null; p.state = 'walk'; const w = L.witness({ ped: p }, r, true, 'victim'); if (w) { w.phase = 'away'; w.look = 0; } } },
};
// ---------------------------------------------------------------- things to look at
KIND.admire = { // a rare car: they come closer, take pictures, walk on
  begin(p, A) { const v = A.v, q = v.group.position, f = v.forward(), s = (p.pos.x - q.x) * f.z - (p.pos.z - q.z) * f.x > 0 ? 1 : -1, k = (rnd() - 0.5) * v.T.L * 0.9, w = v.T.W / 2 + 0.9 + rnd() * 0.9; A.x = q.x + f.x * k + f.z * s * w; A.z = q.z + f.z * k - f.x * s * w; const n = g.police.officers.nav.spot(A.x, A.z); if (!n) A.lost = 1; else { A.x = n.x; A.z = n.z; } A.sec = 7 + rnd() * 9; },
  tick(p, dt, A) {
    const v = A.v, q = v.group.position; if (A.lost || v.stowed || Math.abs(v.speed || 0) > 1.5 || A.t > 45) return false; if (!A.there) { eye(p, q.x, q.y + 0.7, q.z); if (go(p, dt, A, A.x, A.z, Math.max(1.5, p.want), 0.45)) { A.there = A.t; const r = rnd(); if (r < 0.5) own(p, '_take_picture'); else if (r < 0.7) own(p, '_gestic_talk_excited_02'); say(p, 'car', { gap: 7 }); } return !A.lost; }
    still(p, dt, q, 5); eye(p, q.x, q.y + 0.6 + 0.3 * Math.sin(A.t), q.z); return A.t - A.there < A.sec;
  },
};
KIND.gather = { // o: at, r, sec, topic. In a ring round it, everybody in his own way
  begin(p, A) { const a = Math.atan2(p.pos.x - A.at.x, p.pos.z - A.at.z) + (rnd() - 0.5) * 1.1, N = g.police.officers.nav; for (let i = 0; i < 6 && A.x === undefined; i++) { const b = a + (rnd() - 0.5) * i * 0.5, r = (A.r || 4) + rnd() * 1.6 + i * 0.5, s = N.spot(A.at.x + Math.sin(b) * r, A.at.z + Math.cos(b) * r); if (s && !run().road(s.x, s.z)) { A.x = s.x; A.z = s.z; } } if (A.x === undefined) { A.x = p.pos.x; A.z = p.pos.z; } A.sec ??= 10 + rnd() * 12; },
  tick(p, dt, A) {
    const q = A.at; if (!A.there) { eye(p, q.x, q.y + 0.6, q.z); if (go(p, dt, A, A.x, A.z, 2.1 + p.ch.curious, 0.5) || A.t > 14) { A.there = A.t; const r = rnd(); if (A.first) { p.c.phone('talk'); say(p, 'help', { sure: true, gap: 20, far: 45 }); } else { if (r < 0.34) own(p, '_take_picture'); else if (r < 0.52) A.mouth = 1; else if (r < 0.64) A.pt = 1; else if (r < 0.8) own(p, '_gestic_talk_excited_02'); if (A.topic) say(p, A.topic, { gap: 4 }); } } return true; }
    still(p, dt, q, 4); eye(p, q.x, q.y + 0.6, q.z); const u = A.t - A.there; if (A.mouth) mood(p.c, u < 4 ? 'mouth' : null); if (A.pt) mood(p.c, u < 3 ? 'point' : null, _a.set(q.x, q.y + 0.7, q.z)); return u < A.sec;
  },
};
KIND.kneel = { // somebody lies there
  tick(p, dt, A) {
    const b = A.body, q = b.c.ragdoll ? b.c.ragdoll.pelvisPos(_b) : b.pos; if (g.peds.list.indexOf(b) < 0) return false; eye(p, q.x, q.y, q.z);
    if (!A.there) { const d = flat(q, p.pos); if (d < 0.95 || A.t > 9) { A.there = A.t; own(p, '_crouch_idle'); p.low = 1; mood(p.c, 'beg', null, 0.5); say(p, 'body', { sure: true, gap: 10, far: 40 }); } else { A.moved = 1; run().go(p, dt, q.x, q.z, 3.4); if (p.way.lost) return false; } return true; }
    still(p, dt, q, 5); const u = A.t - A.there; if (u > 7 && !A.call) { A.call = 1; mood(p.c, null); p.c.stopGesture(0.4); p.low = 0; p.c.phone('talk'); say(p, 'help', { sure: true, gap: 20, far: 40 }); } return u < 19;
  }, end(p) { p.c.phone(null); },
};
KIND.pant = { begin(p, A) { A.sec = 2.5 + rnd() * 2.5; own(p, '_idle_nervous_01'); }, tick(p, dt, A) { still(p, dt, A.from, 4); if (A.from) eye(p, A.from.x, 1.5, A.from.z); return A.t < A.sec; } };
KIND.pause = { // a stop in the middle of the way: where was I going? a look at the phone, a stretch. One in five has forgotten something and goes back
  begin(p, A) { const L = ['_idle_look_around_01', '_cell_phone_textmessage', '_idle_touch_face_01', '_idle_look_around_01', p.c.sex === 'f' ? '_idle_touch_hair_01' : '_idle_scratch_head_01', '_idle_stretch_arms_01']; A.sec = 2 + rnd() * 3.5; A.moved = 1; own(p, L[Math.floor(rnd() * L.length)]); },
  tick(p, dt, A) { p.speed = damp(p.speed, 0, 6, dt); return A.t < A.sec; },
  end(p) { if (p.ring && rnd() < 0.2 && p.state !== 'flee') { p.ring.dir = -p.ring.dir; p.ring.ci = (p.ring.ci + p.ring.dir + 4) % 4; } },
};
// ---------------------------------------------------------------- little scenes
KIND.lamp = { // on the phone, straight into a lamp post
  begin(p) { p.c.phone(rnd() < 0.5 ? 'text' : 'talk'); p.state = 'busy'; }, // ('busy': the rule that leads people round street furniture does not see him)
  tick(p, dt, A) {
    p.state = 'busy'; const x = A.x - p.pos.x, z = A.z - p.pos.z, d = Math.hypot(x, z); if (!A.hit) { if (A.t > 16) return false; if (d > 0.42) { A.moved = 1; p.steer(dt, A.x, A.z, p.want, 5); return true; } A.hit = A.t; p.speed = 0; if (HWX.falls) HWX.falls.stumble(p.c, -x, -z, 0.9); p.aside = { t: 0.3, x: (-x / d) * 1.6, z: (-z / d) * 1.6 }; g.audio.play('clang', { pos: p.pos, vol: 0.5 }); p.c.phone(null); return true; }
    const u = A.t - A.hit; still(p, dt, null); if (u > 0.5 && !A.said) { A.said = 1; say(p, 'lamp', { sure: true, gap: 60 }); mood(p.c, 'head'); } if (u > 2.4) { mood(p.c, null); if (!A.look) { A.look = 1; own(p, '_idle_look_around_01'); } } return u < 5.5;
  }, end(p) { p.c.phone(null); if (p.state === 'busy') p.state = 'walk'; },
};
KIND.shelter = { // under an awning or against the wall until the rain stops
  tick(p, dt, A) { if (!A.there) { if (go(p, dt, A, A.x, A.z, 3.2, 0.5) || A.t > 12) { A.there = 1; own(p, rnd() < 0.5 ? '_idle_look_around_01' : '_idle_nervous_01'); say(p, 'rain', { gap: 30 }); } return true; } p.speed = damp(p.speed, 0, 7, dt); p.heading = angDamp(p.heading, A.h, 4, dt); return A.t < 45 && HWX.rain && HWX.rain.level > 0.15; },
};
// two who quarrel: words, a push, then one swings. o: with, lead
KIND.quarrel = {
  begin(p) { p.c.playGesture(p.c.sex === 'f' ? 'f_idle_angry_02' : 'm_gestic_talk_angry_01', true, 0.3); },
  tick(p, dt, A) {
    const o = A.with, q = o.pos, d = flat(p.pos, q); if (!o.alive || o.state === 'down' || !o.act || o.act.k !== 'quarrel') { if (A.fists && !A.won) { A.won = A.t; mood(p.c, null); p.c.stopGesture(0.3); p.c.playGesture('m_cheer_01', true, 0.3); } return A.won ? A.t - A.won < 2.5 : false; }
    eye(p, q.x, q.y + 1.5, q.z); if (d > 1.05) p.steer(dt, q.x, q.z, 1.4, 8); else { still(p, dt, q, 8); if (d < 0.8) { p.pos.x -= ((q.x - p.pos.x) / d) * dt; p.pos.z -= ((q.z - p.pos.z) / d) * dt; } } A.moved = 1;
    if (A.fists) { // round each other, in and out, never two posts face to face
      mood(p.c, 'guard'); p.c.holdL = p.c.holdR = 'fist'; const x = (q.x - p.pos.x) / (d || 1), z = (q.z - p.pos.z) / (d || 1), T = A.t * 1.3, sd = 0.3 * Math.sin((A.lead ? A.t : o.act.t) * 0.45 + 1), io = d < 1.3 ? 0.16 * Math.sin(T) : 0; p.pos.x += (x * io - z * sd) * dt; p.pos.z += (z * io + x * sd) * dt;
    }
    if (p.c.punchT > 0) { p.c.punchT += dt * 2.6; if (!A.landed && p.c.punchT > 0.38) { A.landed = 1; if (d < 1.4) { const x = (q.x - p.pos.x) / d, z = (q.z - p.pos.z) / d; g.audio.play('punch', { pos: q, vol: 0.6 }); if (A.t > A.ko && A.lead) { o.knockDown(_b.set(x * 2.4, 1, z * 2.4).clone()); o.attacker = null; } else if (HWX.falls) HWX.falls.stumble(o.c, x, z, 0.65); } } if (p.c.punchT >= 1) { p.c.punchT = 0; A.landed = 0; } }
    if (!A.fists) { if (A.lead && rnd() < dt * 0.35) say(rnd() < 0.5 ? p : o, 'fight', { sure: true, gap: 2.5 }); if (A.lead && A.t > 7) { A.fists = o.act.fists = 1; A.ko = A.t + 5 + rnd() * 5; o.act.ko = 1e9; p.c.stopGesture(0.2); o.c.stopGesture(0.2); if (HWX.notice) HWX.notice.crowd(p.pos, 5, 'crowdfight', 14); } } else if (!(p.c.punchT > 0) && (A.sw = (A.sw ?? rnd()) - dt) <= 0) { A.sw = 0.8 + rnd() * 1.3; A.landed = 0; p.c.punchT = 0.01; }
    return A.t < 26;
  }, end(p) { mood(p.c, null); p.c.holdL = p.c.holdR = null; p.c.punchT = 0; p.haste = { t: p.t + 10, v: 2 }; },
};

HWX.boot.push((g0) => { g = g0; });
