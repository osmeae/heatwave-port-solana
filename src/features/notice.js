// What people in the street notice, and who does what about it (the behaviours themselves are in features/acts.js; cheap people of the crowd can stop, turn, run and hold a phone).
// Sirens and horns (from traffic.loud, game/giveway.js), cars that race by, shots near and far, a gun in the face, somebody who stares, bumps, a stolen car, crashes, bodies.
// Everybody needs his own moment to notice, and has his own character (p.ch). It wears off by itself.
//   HWX.notice.stir(at, r, what)     something happens there: heads turn     .crowd(at, n, topic, sec)   people gather round it
//   HWX.notice.near(x, z, r)         is a siren within r metres?             .fright(p, from, d)         shots: what this person does
import * as THREE from 'three';
import { HWX } from '../core/hooks.js';
import { hwPh } from '../core/vendor-hooks.js';
import { eye } from './acts.js';

const rnd = Math.random, V = () => new THREE.Vector3(), flat = (a, b) => Math.hypot(a.x - b.x, a.z - b.z), _d = V(), _p = V();
const N = (HWX.notice = { T: 0, n: { siren: 0, cheap: 0, back: 0, rush: 0 }, shotT: -99, shotAt: V(), aimT: 0 }), due = [];
let g = null, slice = 0, C = null, X = null;
const say = (p, topic, o) => HWX.talk && HWX.talk.say(p, topic, o), later = (t, p, f) => { if (due.length < 60) due.push({ t: N.T + t, p, f }); };
const plain = (p) => p.role === 'civ' && p.alive && p.state !== 'down' && !p.brain && !p.onDeath;

// ---------------------------------------------------------------- sirens and horns
N.near = (x, z, r) => { for (const s of (g && g.traffic.loud) || []) if (!s.horn && Math.abs(s.x - x) < r && Math.abs(s.z - z) < r) return s; return null; };
// a full person hears s.v for the first time. d: metres, ahead: in front of the car
function siren(p, v) {
  if (!plain(p) || v.stowed || v.dead) return; const q = v.group.position, d = flat(p.pos, q), h = p.ch, r = rnd(); N.n.siren++;
  if (p.state === 'cross') { // on the road: back to the kerb he comes from, or over as quick as he can
    const c = p.cross; if (!c || !p.ring) return; const a = Math.hypot(p.pos.x - c.sx, p.pos.z - c.sz), b = Math.hypot(c.tx - p.pos.x, c.tz - p.pos.z);
    if (a < b * 0.55 && c.toB !== p.ring.b) { N.n.back++; p.cross = { sx: c.tx, sz: c.tz, tx: c.sx, tz: c.sz, toB: p.ring.b, toCi: p.ring.ci, road: c.road, node: c.node }; } else N.n.rush++; p.haste = { t: p.t + 7, v: 3.3 }; p.gaze = { v, t: p.t + 2 }; return;
  }
  p.gaze = { v, t: p.t + 5 + rnd() * 5 }; // the eyes follow it in any case
  if (h.talk > 0.45) later(0.5 + rnd() * 1.2, p, (o) => say(o, h.nerve < 0.1 ? 'nervous' : 'siren', { gap: 11, far: 24 }));
  if (p.state === 'wait' || (p.hw && p.hw.k === 'f') || !X.free(p)) return;
  if (h.nerve < 0.13) { p.haste = { t: p.t + 9, v: 2.1 }; p.shy = p.t + 9; return; } // he would rather not be here
  const talks = p.state === 'idle' && p.c.gesture; if (d > 62 && r > 0.25) return; if (!talks && p.want > 2.2) return; // joggers run on
  if (r < 0.62 + h.curious * 0.25 || talks) X.start(p, 'watch', { v, style: d < 45 && rnd() < 0.3 ? 'ears' : rnd() < 0.16 ? 'film' : rnd() < (talks ? 0.5 : 0.18) ? 'point' : 'look' });
}
// a cheap one: stops and turns, some with the phone up; on the road he hurries
function sirenFar(a, v) { N.n.cheap++; if (a.cr && a.crGo) { a.rush = C.T + 7; return; } if (a.mode === 1 || a.lead || rnd() > 0.62) return; a.wa = C.T + 2.5 + rnd() * 4.5; a.ws = v.group.position; a.wm = rnd() < 0.13 ? 1 : 0; }
function hear() {
  const L = g.traffic.loud || [], K = g.peds.list; if (!L.length) return;
  for (const s of L) {
    if (s.v._hr0 === undefined || N.T - s.v._hr0 > 25) { s.v._hr0 = N.T; if (!s.horn) doors(s); }
    for (let i = slice % 4; i < K.length; i += 4) {
      const p = K[i]; if (!plain(p) || (p.ht > p.t && (p.hv === s.v || !s.horn))) continue; /* (one siren or three: it is one noise) */ const x = p.pos.x - s.x, z = p.pos.z - s.z, d = Math.hypot(x, z), a = x * s.fx + z * s.fz; if (Math.abs(p.pos.y - s.v.group.position.y) > 6) continue;
      if (s.horn) { if (d > (a > -2 ? 24 : 13)) continue; p.hv = s.v; p.ht = p.t + 7; if (p.state === 'cross') { p.haste = { t: p.t + 4, v: 3 }; if (rnd() < 0.3) later(0.3, p, (o) => say(o, 'horn', { gap: 8 })); } else if (rnd() < 0.55) { if (d < 9 && p.c.jolt) p.c.jolt(x / d, z / d, 1.1); p.gaze = { v: s.v, t: p.t + 1.6 }; if (rnd() < 0.16) later(0.4, p, (o) => say(o, 'horn', { gap: 10 })); } continue; }
      if (d > (a > 0 ? 95 : 40)) continue; p.hv = s.v; if (d > 52 && p.state !== 'cross' && rnd() < 0.75) { p.ht = p.t + 0.7 + rnd(); p.gaze = { v: s.v, t: p.t + 1.8 }; continue; /* far away: a look, and he goes on */ } p.ht = p.t + 14 + rnd() * 10; later(0.1 + rnd() * 0.9 + (d / 95) * (0.5 + rnd() * 1.2), p, (o) => siren(o, s.v));
    }
    if (C && !s.horn) for (let i = slice % 6; i < C.ag.length; i += 6) { const q = C.ag[i]; if (!q.on || q.pend || q.dd > 130 || q.fl > 0 || q.st > 0 && q.mode === 3 || q.ht > C.T) continue; const x = q.x - s.x, z = q.z - s.z, a = x * s.fx + z * s.fz; if (Math.hypot(x, z) > (a > 0 ? 75 : 30)) continue; if (q.hw0 === undefined) { q.hv = s.v; q.hw0 = 1; q.ht = C.T + 0.2 + rnd() * 1.3; q.hn = 1; continue; } if (q.hn) { q.hn = 0; q.ht = C.T + 16; sirenFar(q, s.v); } else q.hw0 = undefined; }
  }
}
// somebody comes out of a shop door to see what is going on (only where nobody looks at the door right now)
function doors(s) {
  const D = (g.world.P && g.world.P.doors) || [], c = g.player.renderPos, K = g.peds; if (hwPh() || !C || K.spawning > 1) return; let n = 0;
  for (let i = 0, k = Math.floor(rnd() * D.length); i < D.length && n < 2; i++) {
    const d = D[(k + i) % D.length]; if (d.nx === undefined || Math.hypot(d.x - s.x, d.z - s.z) > 70 || (d.x - s.x) * s.fx + (d.z - s.z) * s.fz < 10) continue; const l = Math.hypot(d.x - c.x, d.z - c.z); if (l < 10 || l > C.dIn) continue; const x = d.x + d.nx * 0.55, z = d.z + d.nz * 0.55;
    if (C.sees(x, 0.2, z) || K.list.length > C.nCap + 6) continue; const spot = g.police.officers.nav.spot(x + d.nx * 0.5, z + d.nz * 0.5); if (!spot) continue; n++;
    K.spawnPed(rnd() < 0.5 ? K.civM : K.civF, (p) => { p.pos.set(spot.x, 0.15, spot.z); p.y = 0.15; p.heading = Math.atan2(d.nx, d.nz); K.assignNearestRing(p); p.hv = s.v; p.ht = p.t + 30; }, { x: spot.x, z: spot.z }).then((p) => { if (p && p.alive && !s.v.stowed) { p.speed = 1; X.start(p, 'watch', { v: s.v, style: rnd() < 0.3 ? 'film' : 'look', moved: 1 }); } });
  }
}

// ---------------------------------------------------------------- shots
// what one full person does when somebody shoots `d` metres away. from: where
N.fright = (p, from, d) => {
  const h = p.ch, r = rnd(), at = from.clone ? from.clone() : V().copy(from); if (p.state === 'flee' || (p.fr > p.t && p.act)) return true; p.fr = p.t + 6; if (p.act && p.act.k === 'up') return true;
  const wait = d < 7 ? rnd() * 0.18 : 0.08 + rnd() * 0.25 + (d / 60) * (0.3 + rnd() * 0.8);
  later(wait, p, (o) => {
    if (!plain(o) || o.state === 'flee') return; if (rnd() < 0.3) g.audio.play(o.c.g === 'f' ? 'scream_f' : 'scream_m', { pos: o.pos, vol: 0.4 }); if (X.free(o) || o.act) { if (d > 4 && h.nerve < 0.3 && r < 0.7) { const c = hide(o, at); if (c) { say(o, 'shots', { gap: 5 }); return X.start(o, 'cover', c); } } if (h.nerve < 0.42 && r < (d < 14 ? 0.55 : 0.3)) return X.start(o, 'cower', { from: at }); }
    if (d < 40) say(o, 'shots', { gap: 6, far: 34 }); o.flee(at);
  }); return true;
};
// a place behind a car or a wall within 16 m, seen from `from`
function hide(p, from) {
  const R = g.peds.runner, nav = g.police.officers.nav; let best = null, bd = 16;
  for (const v of g.vehicles.list) { if (v.stowed || !v.T || v.T.H < 1.2 || Math.abs(v.speed || 0) > 0.5 || (v.ai && v.ai.path && !v.ai.crashed && v.ai.speed > 0.2)) continue; const q = v.group.position, d = flat(q, p.pos); if (d > bd || flat(q, from) < 5) continue; const x = q.x - from.x, z = q.z - from.z, l = Math.hypot(x, z) || 1, s = nav.spot(q.x + (x / l) * (v.T.W / 2 + 0.75), q.z + (z / l) * (v.T.W / 2 + 0.75)); if (!s || g.peds.list.some((o) => o !== p && o.act && o.act.k === 'cover' && Math.hypot(o.act.x - s.x, o.act.z - s.z) < 0.9)) continue; bd = d; best = { x: s.x, z: s.z, from }; }
  if (!best) for (let i = 0; i < 8; i++) { // no car: round a corner, behind a kiosk or a wall
    const a = Math.atan2(p.pos.x - from.x, p.pos.z - from.z) + (rnd() - 0.5) * 3, r = 4 + rnd() * 9, s = nav.spot(p.pos.x + Math.sin(a) * r, p.pos.z + Math.cos(a) * r); if (s && r < bd && !R.road(s.x, s.z) && R.hidden(s.x, s.z, from)) { bd = r; best = { x: s.x, z: s.z, from }; }
  }
  return best;
}
N.hide = hide;
// far away: a stop, a look, then on, a little quicker
function farShots(p, at) { if (!X.free(p) || p.fr > p.t) return; p.fr = p.t + 9; later(0.3 + rnd() * 1.4, p, (o) => { if (!X.free(o)) return; say(o, 'farshots', { gap: 14 }); if (o.hw && o.hw.k === 'f') { o.gaze = { at, t: o.t + 2 }; return; } if (rnd() < 0.75) X.start(o, 'watch', { at, sec: 1.4 + rnd() * 1.8 }); o.haste = { t: o.t + 14, v: 1.9 }; }); }

// ---------------------------------------------------------------- the player himself
function player(dt) {
  const P = g.player, me = P.renderPos, K = g.peds.list, cam = g.engine.camera; if (P.state === 'dead') return;
  if (P.state === 'foot') {
    const W = HWX.weapon, armed = P.weapon !== 'fists' && W && W.kind === 'gun', aims = armed && P.aiming; cam.getWorldDirection(_d); let stare = null;
    for (const p of K) {
      if (!plain(p) || Math.abs(p.pos.x - me.x) > 28 || Math.abs(p.pos.z - me.z) > 28) continue; const x = p.pos.x - me.x, z = p.pos.z - me.z, d = Math.hypot(x, z); if (d > 28 || Math.abs(p.pos.y - me.y) > 2.5) continue;
      _p.set(p.pos.x - cam.position.x, p.pos.y + 1.25 - cam.position.y, p.pos.z - cam.position.z); const l = _p.length() || 1, off = Math.sqrt(Math.max(0, l * l - _p.dot(_d) ** 2)), on = _p.dot(_d) > 0;
      if (aims && on && off < 0.5 + d * 0.012) { p.aimed = p.t; if ((p.act && p.act.k === 'up') || p.gunT > p.t || !g.police.lineOfSight(p.pos, me)) continue; p.gunT = p.t + 7; const r = rnd(), n = p.ch.nerve; if (d < 16 && (p.state !== 'flee' || (d < 7 && r < 0.4))) later(0.12 + rnd() * 0.4, p, (o) => { if (!plain(o)) return; if (n > 0.86 && d > 4) { say(o, 'gunrun', { sure: true }); return o.flee(me); } if (o.state === 'flee') { o.state = 'walk'; o.fleeT = 0; } o.onRoad = false; X.start(o, 'up', { how: n < 0.3 ? 'beg' : 'up' }); witnesses(o); }); else if (p.state !== 'flee') later(0.3 + rnd() * 0.6, p, (o) => plain(o) && o.flee(me)); }
      else if (armed && !aims && d < 7 && on && !(p.armT > p.t) && p.state === 'walk' && p.ch.nerve < 0.4) { p.armT = p.t + 12; p.haste = { t: p.t + 9, v: 2.2 }; p.gaze = { at: me, t: p.t + 1.5 }; } // a weapon in his hand: better go
      else if (!armed && on && off < 0.42 && d > 1 && d < 4.2 && P.realSpeed < 0.4 && X.free(p) && !(p.starT > p.t)) stare = p;
    }
    if (stare && stare === N.st) { if ((N.sT += dt) > 2.6) { N.sT = 0; stare.starT = stare.t + 40; X.start(stare, 'stared'); } } else { N.st = stare; N.sT = 0; }
  } else if (P.state === 'car' && P.vehicle) { // racing by
    const v = P.vehicle, w = v.velocity(), s = Math.hypot(w.x, w.z); if (s > 21) for (let i = slice % 3; i < K.length; i += 3) { const p = K[i]; if (!plain(p) || p.fast > p.t) continue; const x = p.pos.x - me.x, z = p.pos.z - me.z, d = Math.hypot(x, z); if (d > 15) continue; p.fast = p.t + 12; const lat = Math.abs(x * w.z - z * w.x) / s; if (rnd() < 0.75) p.gaze = { v, t: p.t + 1.8 }; if (lat < 5 && p.c.jolt) p.c.jolt(x / d, z / d, 1.3); if (X.free(p) && rnd() < 0.34) later(0.15, p, (o) => { if (!X.free(o)) return; say(o, 'speed', { gap: 6, far: 60, sure: true }); X.start(o, 'watch', { v, style: rnd() < 0.25 ? 'film' : rnd() < 0.3 ? 'point' : 'look' }); }); }
    if (v.T && v.T.fast && Math.abs(v.speed) < 0.4) N.rare(v, dt);
  }
  const L = P.state === 'foot' && P.lastCar; if (L && !L.stowed && !L.dead && L.T && L.T.fast && !L.driver && Math.abs(L.speed || 0) < 0.4 && flat(L.group.position, me) < 45) N.rare(L, dt);
}
function witnesses(p) { for (const o of g.peds.list) if (o !== p && X.free(o) && flat(o.pos, p.pos) < 18) later(0.3 + rnd() * 0.9, o, (q) => { if (!X.free(q)) return; if (rnd() < 0.18 && q.ch.curious > 0.6 && flat(q.pos, g.player.renderPos) > 9) X.start(q, 'watch', { at: p.pos, style: 'film', sec: 5 }); else { say(q, 'gunrun', { gap: 4 }); q.flee(g.player.renderPos); } }); }
// a car nobody here can afford
N.rare = (v, dt) => { if (v.aT === undefined) v.aT = 2.5; if ((v.aT -= dt) > 0 || g.police.wanted) return; v.aT = 4 + rnd() * 5; let n = 0, best = null, bd = 24; const q = v.group.position; for (const p of g.peds.list) { if (p.act && p.act.k === 'admire') n++; else if (X.free(p) && !p.hw && p.state === 'walk' && p.ch.curious > 0.35 && !(p.seenCar === v)) { const d = flat(p.pos, q); if (d < bd) { bd = d; best = p; } } } if (best && n < 3) { best.seenCar = v; X.start(best, 'admire', { v }); } };
// he runs into somebody. k: how hard, 0 to 1
N.bump = (p, k = 0) => { if (!X.free(p) || p.buT > p.t) return; p.buT = p.t + 1.2; p.bumps = p.bumpT > p.t ? (p.bumps || 0) + 1 : 1; p.bumpT = p.t + 25; if (p.c.jolt) { const q = g.player.renderPos, d = flat(q, p.pos) || 1; p.c.jolt((p.pos.x - q.x) / d, (p.pos.z - q.z) / d, 0.9 + k); } if (p.bumps > 2 && p.ch.nerve > 0.35) { p.bumps = 0; X.start(p, 'shove'); } else X.start(p, 'bumped', { n: p.bumps }); };

// ---------------------------------------------------------------- things that happen somewhere
N.stir = (at, r, what) => { for (const p of g.peds.list) if (X.free(p) && flat(p.pos, at) < r) { const o = { x: at.x, y: at.y || 0, z: at.z }; later(0.1 + rnd() * 0.8, p, (q) => { if (!X.free(q)) return; if (rnd() < 0.55 && !(q.hw && q.hw.k === 'f')) X.start(q, 'watch', { at: what === 'chase' && HWX.life.ev && HWX.life.ev.mug ? HWX.life.ev.mug.pos : o, sec: 3 + rnd() * 3, style: rnd() < 0.2 ? 'point' : rnd() < 0.15 ? 'film' : 'look' }); else q.gaze = { at: o, t: q.t + 2.5 }; }); } };
N.crowd = (at, n, topic, sec = 14) => { const L = g.peds.list.filter((p) => X.free(p) && !(p.hw && p.hw.k === 'f') && flat(p.pos, at) < 30 && flat(p.pos, at) > 2.5).sort((a, b) => flat(a.pos, at) - flat(b.pos, at)).slice(0, n), q = V().copy(at); L.forEach((p, i) => later(0.3 + rnd() * 1.6, p, (o) => X.free(o) && X.start(o, 'gather', { at: q, topic, sec: sec * (0.7 + rnd() * 0.6), first: i === 0 && topic === 'crash' }))); return L.length; };
function bodies() { // somebody lies in the street and nobody shoots any more
  if (N.T - N.shotT < 7) return; for (const b of g.peds.list) { if (b.alive || b.kn || b.role === 'cop' || b.deadT < 4 || b.deadT > 80 || b.inWater) continue; let best = null, bd = 26; for (const p of g.peds.list) if (X.free(p) && !(p.hw && p.hw.k === 'f')) { const d = flat(p.pos, b.pos); if (d < bd) { bd = d; best = p; } } if (!best || flat(b.pos, g.player.renderPos) < 3) continue; b.kn = 1; X.start(best, 'kneel', { body: b }); later(2.5, best, () => N.crowd(b.pos, 3, null, 16)); return; }
}

HWX.boot.push((g0) => {
  g = g0; C = HWX.crowd; X = HWX.acts; HWX.talk.LINES.horn = ['I heard you!', 'Easy on the horn!', 'Yeah, yeah, I am going.', 'Honk at your mother!', 'It is a horn, not a drum!'];
  const K = Object.getPrototypeOf(g.peds), panic = K.panic, crash = K.onCrash;
  // shots: before, everybody within 40 metres ran in the same instant, and nobody farther away even looked up
  K.panic = function (at, from, r = 40) {
    N.shotT = N.T; N.shotAt.copy(at); const q = from && from.renderPos ? from.renderPos : at, L = this.list, back = []; for (const p of L) { if (!plain(p) || p.state === 'flee') continue; const d = p.pos.distanceTo(at); if (d < r) { N.fright(p, q, d); back.push(p, p.state); p.state = 'flee'; } else if (d < r * 2.4) farShots(p, V().copy(at)); }
    try { panic.call(this, at, from, r); } finally { for (let i = 0; i < back.length; i += 2) back[i].state = back[i + 1]; } // (the old rule for the cars and the cheap people)
  };
  K.onCrash = function (v) { crash.call(this, v); const q = v.group.position; if (N.T < (N.crT || 0)) return; N.crT = N.T + 18; N.crowd(q, hwPh() ? 2 : 4, 'crash', 16); };
});
HWX.tick.push((g0, dt) => {
  if (!X || !C || g0.state !== 'play') return; g = g0; N.T += dt; slice++;
  for (let i = due.length - 1; i >= 0; i--) if (due[i].t <= N.T) { const d = due[i]; due.splice(i, 1); if (d.p.alive && g.peds.list.indexOf(d.p) >= 0) d.f(d.p); }
  hear(); if ((N.pT = (N.pT || 0) - dt) <= 0) { N.pT = 0.1; player(0.1); } if ((N.bT = (N.bT || 0) - dt) <= 0) { N.bT = 1.3; bodies(); }
  for (const p of g.peds.list) { const z = p.gaze; if (!z) continue; if (z.t < p.t || (z.v && z.v.stowed)) { p.gaze = null; continue; } const q = z.v ? z.v.group.position : z.at; eye(p, q.x, q.y + 1, q.z, 0.3); }
});
