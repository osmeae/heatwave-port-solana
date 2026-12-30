// The fighters of the army: who comes, when, and whose turn it is. How they fly is in airmoves.js and airpilot.js, who they are in aircrew.js.
//   waves    five stars bring three pairs: two beginners, a pair that works together (one lets him chase, the other comes from behind), and the Major with his wingman.
//            Two at a time, a break between the pairs, then nobody until he has lost his stars and earned them again. Lands he, they fly home; takes he off again, those that were left come back.
//   turns    one is in front of him where he can hunt it, the other flies beside or comes round to attack. Nobody stays on his tail for more than some seconds: a hard turn or the brakes, and the one behind
//            him shoots past and is in front of his guns.
//   guests   HWX.fighters.add(who, { pos, dir, squad, ... }) puts one into the air for somebody else (the ace, raiders); the waves wait while HWX.fighters.busy is set.
import * as THREE from 'three';
import { HWX } from '../core/hooks.js';
import { clamp, angWrap } from '../core/utils.js';
import { fly, start, mapFrom } from './airpilot.js';
import { begin, newPicture, pick, picture, think } from './airmoves.js';
import { CREW, WAVES, THANKS, TOWER, say, talk, tick as radioTick, forget } from './aircrew.js';
import { lose } from '../features/seeker.js';

const V = () => new THREE.Vector3(), _a = V(), _s = V(), _v = V(), rnd = Math.random, PAUSE = [38, 48], bots = [], K = newPicture(), last = { v: V(), n: 0 }; // K: the fight as one of them sees it, filled in for each in turn
const PILOT = { role: 'cop', soldier: 1, pos: V(), renderPos: V(), c: null };
const F = (HWX.fighters = { bots, crew: CREW, wave: 0, due: 0, pause: 0, prey: null, turn: null, rest: 0, said: 0, busy: null, list: [], K, stat: { came: [], down: 0, runs: 0, missiles: 0, moves: {} } });
const text = (n, one, two) => (n === 1 ? one : two), size = (g) => (g.police.lean ? 1 : 2);

// ---------- coming and going ----------
const parked = () => (HWX.planes || []).filter((p) => p.S.id === 'razor' && !p.pilot && !p.bot && !p.dead && !p.mine && p.mode === 'park'), spare = (me) => { const J = parked().filter((p) => p.pos.distanceTo(me) > 160); return J.length ? J[(rnd() * J.length) | 0] : null; };
function step(p, dt) { fly(p, p.bot, dt); }
// o: pos, dir, speed, squad ('army'), move (what it begins with), plane (one of its own), down(p) and struck(p) for whoever sent it
F.add = (who, o) => {
  const c = typeof who === 'string' ? CREW[who] : who, p = o.plane || spare(K.me); if (!p || !c) return null; p.pos.copy(o.pos); p.pPos.copy(p.pos); p.health = 100; p.tough = (c.hp / 100) * (K.slow ? 1.8 : 1); p.lastShooter = null; p.ctl.thr = 0.8; p.airborne();
  const B = (p.bot = { who: c, name: c.name, t: 0, mt: 0, age: 0, side: rnd() < 0.5 ? 1 : -1, squad: o.squad || 'army', step, big: 1, gap: c.gap, quick: c.quick, moves: c.moves, easy: c.easy, flares: c.flares, rockets: c.rockets || 0, hunted: 0, gunT: 0, burst: 0, hp: 100, down: o.down, struck: o.struck, aimAt: o.aimAt || null, cool: 2, quiet: !!o.quiet, floor: o.floor }); start(p, B, o.dir, o.speed || 130); p.pQ.copy(p.q); p.aim = null; p.mode = 'air'; if (p.look.root) { p.look.root.position.copy(p.pos); p.look.root.quaternion.copy(p.q); } /* (its guns are there at once, not where it was parked) */
  if (p.wear) p.wear(c.coat); begin(p, o.move || 'merge', K); bots.push(p); return p;
};
F.free = () => parked().length; // how many an event could still ask for
F.drop = (p) => { const i = bots.indexOf(p); if (i >= 0) bots.splice(i, 1); if (F.turn === p) { F.turn = null; F.rest = 3; } if (F.prey === p) F.prey = null; };
const leave = (p) => { F.drop(p); p.bot = null; p.reset(); };
function send(g, me) { // out of the haze in front of him, where he sees them come
  const who = F.list[0]; if (!who) return false; const mate = bots.find((b) => b.bot.squad === 'army'), side = mate ? -mate.bot.side : rnd() < 0.5 ? 1 : -1; let a = K.h + side * 0.3; if (mate) _a.copy(mate.pos).addScaledVector(_s.set(mate.bot.dir.z, 0, -mate.bot.dir.x), 70 * side); else { for (let i = 0; i < 7; i++) { a = K.h + side * (0.25 + i * 0.4) * (i % 2 ? -1 : 1); _a.set(me.x + Math.sin(a) * 1350, 0, me.z + Math.cos(a) * 1350); if (_a.x > -2500 && _a.x < 1800 && Math.abs(_a.z) < 2100) break; } _a.y = clamp(me.y + 45, 110, 520); }
  const p = F.add(who, { pos: _a, dir: _v.copy(me).sub(_a).normalize(), quiet: !!mate }); if (!p) return false; p.bot.side = side; F.list.shift(); F.stat.came.push(g.police.law.t); if (HWX.rescue && HWX.rescue.saved[p.bot.name]) { p.bot.thanks = 11; begin(p, 'wing', K); talk(p.bot.name, THANKS[p.bot.name] || THANKS.Dobbs, 4.5); } else if (!mate) say(p.bot.who, 'hello', true); else p.bot.greet = 5; if (F.wave === 3 && HWX.ace && HWX.ace.friend() && !F.helped) { F.helped = 1; F.helpT = 9; } return true;
}

// ---------- whose turn is it ----------
const PREY = { straight: 1, weave: 1, breaks: 1, zigzag: 1, barrel: 1, climb: 1, dive: 1, loop: 1, brake: 1, route: 1, flee: 1, dazed: 1 }, HUNT = { swing: 1, stalk: 1, gun: 1, over: 1, joust: 1 };
function go(p, name) { const B = p.bot; if (name === 'pick') name = K.slow ? 'cross' : pick(p, K); if (p.tough < 100) p.tough = (B.who.hp / 100) * (K.slow ? 1.8 : 1); /* a helicopter turns on the spot and holds its guns on them: they would last three seconds */ begin(p, name, K); F.stat.moves[name] = (F.stat.moves[name] || 0) + 1; if (name === 'gun') { F.stat.runs++; say(B.who, 'hunting'); } if (name === 'dazed') say(B.who, 'over', true); if (name === 'front' && F.turn === p) { F.turn = null; F.rest = 2.5 + rnd() * 2.5; B.cool = 9; } }
function turns(g, dt) {
  F.rest -= dt; const team = bots.filter((p) => !p.bot.lead && !p.bot.thanks && p.bot.squad !== 'gone' && p.bot.squad !== 'friend'); if (!team.length) { F.turn = F.prey = null; return; } const ok = g.police.lethal() || team[0].bot.squad !== 'army';
  if (!F.prey || !bots.includes(F.prey)) F.prey = team.find((p) => p !== F.turn && p.bot.who.bait) || team.find((p) => p !== F.turn) || team[0];
  for (const p of team) {
    const B = p.bot; B.cool -= dt; if (B.move === 'home' || B.move === 'merge') continue; const mine = F.prey === p, eager = B.who.nerve && ok && F.rest <= 0 && !F.turn && B.cool <= 0; picture(K, p);
    if (K.slow) { if (B.move !== 'cross' && B.move !== 'pass' && B.move !== 'front') go(p, 'cross'); if (B.move === 'pass' && !F.turn) F.turn = p; if (B.move === 'pass' && F.turn !== p) go(p, 'cross'); if (B.move === 'cross' && F.turn === p) { F.turn = null; F.rest = 3; } continue; }
    if (B.move === 'cross' || B.move === 'pass') go(p, 'front');
    if (F.turn === p) { if (B.move === 'dazed' || PREY[B.move]) { F.turn = null; F.rest = 4 + rnd() * 3; B.cool = 8; F.prey = p; } continue; }
    if (mine) { if (B.move === 'wing') go(p, 'front'); if (K.d > 620 && PREY[B.move] && B.move !== 'loop' && !B.low) go(p, 'front'); /* he does not follow: back to him */ B.idle = K.ahead < 0.8 ? (B.idle || 0) + dt : 0; if (B.idle > (B.who.lazy || 1.6) && PREY[B.move] && !B.low && B.move !== 'loop') { B.idle = 0; go(p, 'front'); } B.calm = B.hunted > 0.5 ? 0 : (B.calm || 0) + dt; if (eager && team.length === 1 && (B.hunted > Math.min(5, B.who.nerve) || B.calm > 8)) { F.turn = p; B.hunted = B.calm = 0; go(p, rnd() < 0.55 ? 'swing' : 'joust'); } }
    else if (eager && F.prey.bot.t > B.who.nerve) { F.turn = p; go(p, rnd() < 0.75 ? 'swing' : 'joust'); } else if (!HUNT[B.move] && B.move !== 'wing' && B.move !== 'dazed') go(p, 'wing');
  }
}

// ---------- their weapons ----------
function guns(g, p, B, dt) {
  B.gunT -= dt; if (!B.shoot || B.gunT > 0 || K.d > 780 || K.k < 0.965) return; if (!B.burst) { B.burst = 12; B.miss = B.who.miss * (0.8 + 0.7 * rnd()); B.sweep = rnd() * 6.28; } B.burst--; B.gunT = B.burst ? 0.07 : 1.1 + rnd() * 0.8;
  // the shells walk towards him: the first ones pass well beside him, the last ones as near as this pilot can shoot. Hard turns make him harder to hit
  const c = g.player.craft, off = B.miss * (K.slow ? 0.6 : 1) * (0.35 + B.burst * 0.13) + Math.min(9, Math.abs(K.bend) * K.vm * 0.09), from = p.look.world(p.look.A.gun, V()), tgt = B.aimAt || K; PILOT.pos.copy(p.pos); PILOT.renderPos.copy(p.pos); const dir = V().copy(tgt.me || tgt.pos).addScaledVector(tgt.vel, K.d / 1500); _s.set(Math.cos(B.sweep), Math.sin(B.sweep), 0).applyQuaternion(p.q); dir.addScaledVector(_s, off).sub(from).normalize();
  const A = HWX.army.stat; A.air = (A.air || 0) + 1; if (HWX.airarms.shoot(PILOT, p, from, dir, { damage: 44, range: 900 }) === c) A.airHit = (A.airHit || 0) + 1; if (HWX.airSound) HWX.airSound.pass(from, dir, off); if (B.burst % 3 === 0) g.audio.play('gun_rifle', { pos: from, vol: 0.7 });
}
// a missile at the player, but never one that arrives before he can do something about it (about three seconds: it starts slower than reckoned here). It can be shaken off: features/seeker.js
function missile(p) {
  const T = HWX.g.player, c = T.state === 'craft' ? T.craft : null; if (!c || !c.vel) return null; const s = p.vel.length(), from = p.look.world([p.lr ? -2.5 : 2.5, 1.2, 0.6], V()), d = from.distanceTo(T.renderPos), max = clamp(c.vel.length() + 130, 230, 330), los = _s.copy(T.renderPos).sub(from).divideScalar(d || 1); p.lr = !p.lr;
  if (d / Math.max(60, (max + s + 40) / 2 - c.vel.dot(los)) < 2.5) return null; PILOT.pos.copy(p.pos); PILOT.renderPos.copy(p.pos);
  return HWX.ordnance.fire({ kind: 'missile', pos: from, dir: V().set(0, 0, 1).applyQuaternion(p.q), speed: s + 40, max, power: 1.1, by: PILOT, from: p, life: 9, turn: 0.9, pull: 150, view: 0.95, shy: 1, who: c, target: () => (T.state === 'craft' && T.craft === c ? T.renderPos : null) });
}
F.missile = missile;
// his missile comes: whoever has flares left throws them in the last second and turns away
function fool(p, B) { const g = HWX.g; for (const o of HWX.ordnance.list) { if (o.by !== g.player || o.who !== p || o.lost || o.asked || !((o.tgo ?? 9) < 1.25)) continue; o.asked = 1; if (B.flares <= 0) continue; B.flares--; lose(o, 'flares'); if (HWX.flares) HWX.flares.pop(p); if (HWX.airarms.fooled) HWX.airarms.fooled(p); if (!HUNT[B.move] && !B.low) go(p, 'breaks'); say(B.who, 'fool'); } }

// ---------- one of them, one frame ----------
function one(g, p, dt, hunt) {
  const B = p.bot; B.t += dt; B.mt += dt; picture(K, p); p.engineOn = true; p.power = B.v > B.s + 4 || B.v > 170 ? 1 : 0.55; p.surf.el = clamp(B.n * 0.12 - 0.1, -1, 1); p.surf.ail = clamp(B.r * 0.3, -1, 1); p.arms = Math.min(4, B.rockets); B.big = 1 + 0.45 * clamp((K.d - 70) / 170, 0, 1);
  if (B.thanks && (B.thanks -= dt) <= 0) { B.squad = 'gone'; F.prey = F.prey === p ? null : F.prey; begin(p, 'home', K); if (hunt) after(g); return false; } // he has pulled this one out of the sea (features/air/rescue.js)
  if (B.greet && (B.greet -= dt) <= 0) { B.greet = 0; say(B.who, 'hello', true); }
  if (B.squad === 'gone' || (!hunt && B.squad === 'army')) { if (B.move !== 'home') begin(p, 'home', K); B.gone = (B.gone || 0) + dt; if (K.d > 1900 || B.gone > 25) { leave(p); return true; } } else { B.gone = 0; if (B.move === 'home' && hunt && B.squad === 'army') begin(p, 'front', K); }
  const n = think(p, K, dt); if (n) go(p, n); if (B.launch) { B.launch = 0; if (!B.sent && B.rockets > 0 && missile(p)) { B.sent = B.mt; B.rockets--; F.stat.missiles++; } }
  if (K.ahead > 0.9 && K.d < 600) { B.hunted += dt; if (B.hunted > 3 && B.hunted - dt <= 3) say(B.who, 'hunted'); } else B.hunted = Math.max(0, B.hunted - dt * 0.3);
  if (p.health < B.hp - 0.5) { const bad = p.health < 32 && B.hp >= 32; if (bad || B.hp > 99) say(B.who, 'hit', bad); B.hp = p.health; if (PREY[B.move] && !B.low && (bad || (B.hurtT || 0) < B.t - 3)) { B.hurtT = B.t; go(p, bad ? 'flee' : pick(p, K)); } }
  if (K.slow && p.health < (B.hpT ?? 100) - 0.5 && !(B.jink > -1.6)) { B.jink = 1.7; B.dodge = p.pos.y > K.me.y + 10 || p.pos.y < 70 ? 1 : -1; } B.hpT = p.health; if (B.jink > -9) B.jink -= dt; // shot at by a helicopter: up or down, out of the stream
  fool(p, B); if (hunt || B.squad !== 'army') guns(g, p, B, dt); return false;
}
function fell(g, p, hunt) { // shot down, or flown into something
  const B = p.bot, his = p.lastShooter === g.player, mate = bots.find((b) => b !== p && b.bot && b.bot.squad === B.squad); p.bot = null; F.drop(p); F.stat.down++; F.last = g.police.law.t; say(B.who, 'out', true); if (mate && mate.bot.who.say.alone && his) mate.bot.greet = 0; if (HWX.airdown) HWX.airdown.fell(p, B, his); if (B.down) return void B.down(p, his); if (B.squad !== 'army' && B.squad !== 'friend') return; if (B.squad === 'friend') return; if (his && !hunt) g.hud.notify('Fighter shot down.');
  if (hunt) after(g);
}
// one of the army less: how does it go on?
function after(g) {
  const left = bots.filter((b) => b.bot.squad === 'army').length + F.due; if (left) { F.rest = 5; return; }
  if (F.wave >= WAVES.length) { F.won = 1; g.hud.notify('That was the last fighter. No more will come.'); if (HWX.airdown) HWX.airdown.won(); return; } F.pause = PAUSE[0] + rnd() * (PAUSE[1] - PAUSE[0]); F.said = 0; g.hud.notify(text(size(g), 'Fighter down. The next one is on its way.', 'Two fighters down. More are on the way.'));
}

// ---------- every frame, called by army.js. hunt: five stars and in the air, airT: for how long ----------
export function fighters(dt, me, vel, hunt, airT) {
  const g = HWX.g, P = g.police, c = g.player.craft; radioTick(dt); if (!P.wanted) { F.wave = F.due = F.pause = F.said = F.won = F.helped = 0; F.list = []; for (const p of bots) if (p.bot.squad === 'army') p.bot.squad = 'gone'; /* for good: with new stars the war begins anew, not with whoever was left */ if (!bots.length) { F.turn = null; F.rest = 0; forget(); } }
  // the picture of him: speed, heading (it turns at most as fast as they can fly round him), how hard he turns and brakes
  K.me.copy(me); K.vel.copy(vel); const vm = vel.length(), was = last.v.length(); K.vm = vm; K.slow = vm < 66; if (c) { const y = vm > 10 ? Math.atan2(vel.x, vel.z) : c.isPlane ? c.attitude().yaw : c.yawA || 0; K.h = F.on ? K.h + clamp(angWrap(y - K.h) * 1.6, -0.5, 0.5) * dt : y; if (F.on && dt > 0 && vm > 20 && was > 20) { K.bend += (Math.acos(clamp(vel.dot(last.v) / (vm * was), -1, 1)) / dt - K.bend) * Math.min(1, dt * 5); K.slowing += ((was - vm) / dt - K.slowing) * Math.min(1, dt * 4); } } F.on = !!c; last.v.copy(vel); K.F.set(Math.sin(K.h), 0, Math.cos(K.h)); K.R.set(-K.F.z, 0, K.F.x);
  if (F.helpT > 0 && (F.helpT -= dt) <= 0 && hunt) HWX.ace.help();
  turns(g, dt); for (const p of [...bots]) { const who = p.bot && p.bot.who, back = p.bot && p.bot.squad === 'army'; if (p.bot && !p.dead && !p.crashed && p.mode !== 'dead' && p.mode !== 'water') { if (one(g, p, dt, hunt) && back && P.wanted && F.wave) { /* flew home because he landed: this one still owes him a fight */ F.due++; F.list.push(who); } } else fell(g, p, hunt); }
  if (!hunt || F.busy) return; if (F.pause > 0) { F.pause -= dt; if (F.pause < 24 && F.pause + dt >= 24) talk('Fort Brava', TOWER[F.wave - 1] || TOWER[0], 4.5); if (F.pause < 9 && !F.said) { F.said = 1; g.hud.notify('New fighters will be here in a moment.'); g.audio.play('wanted', {}); } return; }
  if (airT < 9) return; if (!F.due && !bots.length && F.wave < WAVES.length) { F.list = WAVES[F.wave].slice(0, size(g)); F.wave++; F.due = F.list.length; F.nextT = 0; if (F.wave === 1) g.hud.notify(text(F.due, 'A fighter of the army is coming after you.', 'Two fighters of the army are coming after you.')); if (HWX.airdown) HWX.airdown.wave(F.wave); }
  if (F.due && bots.length < size(g) && P.law.t > (F.nextT || 0)) { F.nextT = P.law.t + 0.8; if (send(g, me)) F.due--; }
}

// the roofs of the town: the light map of the town keeps one height for every four metres
// (the highest of the four corners round a place: a wing is wider than a number)
HWX.boot.push((g) => { const at = (x, z) => { const B = g.world.light && g.world.light.bake; if (!B || !B.C) return 0; const c = B.cell * B.k, i = Math.floor((x - B.x0) / c), j = Math.floor((z - B.z0) / c); return i < 0 || j < 0 || i >= B.sw || j >= B.sd ? 0 : B.C[j * B.sw + i]; }; mapFrom((x, z) => Math.max(at(x - 4, z - 4), at(x + 4, z - 4), at(x - 4, z + 4), at(x + 4, z + 4))); });
// on the map: they and the police helicopter
HWX.boot.push((g) => { const old = g.hud.blips; if (old) g.hud.blips = function (...a) { const o = old.apply(this, a), H = g.police.heli; for (const p of bots) o.push({ x: p.pos.x, z: p.pos.z, kind: 'police' }); if (H && H.on) o.push({ x: H.pos.x, z: H.pos.z, kind: 'police' }); return o; }; });
