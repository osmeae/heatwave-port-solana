// The fighters of the army: they hunt whoever flies at five stars.
//   waves    two at a time (one on phones). When both are down there is a pause with a message, then the next two. After the third wave nobody comes any more until he has
//            lost his stars and earned them again. Lands he, they fly home; takes he off again, those that were left come back.
//   flying   one attacks while the other waits its turn far out in front of him. An attack: turn in from 700 to 1200 m, one missile, a burst of the gun, break off early,
//            then fly on ahead of him for some seconds, where he can see it, turn and shoot (`show`); then back to waiting. A pause, and the other one's turn.
//            They steer round him: nobody comes closer than about 200 m on purpose, and nobody sits on his tail.
import * as THREE from 'three';
import { HWX } from '../core/hooks.js';
import { clamp, angWrap } from '../core/utils.js';

const V = () => new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0), _to = V(), _dir = V(), _g = V(), _n = V(), _v = V(), _r = V(), _u = V(), _s = V(), _q = new THREE.Quaternion(), rnd = Math.random, NEAR = 215, FAST = 0.47;
const WAVES = 3, PAUSE = [62, 86], bots = [], M = { h: 0, on: false }; // M.h: which way he flies, but it turns at most as fast as they can fly round him: whoever goes in circles does not whirl them about
const PILOT = { role: 'cop', soldier: 1, pos: V(), renderPos: V(), c: null };
const F = (HWX.fighters = { bots, wave: 0, due: 0, pause: 0, turn: null, rest: 0, said: 0, stat: { came: [], down: 0, runs: 0, missiles: 0 } });
const size = (g) => (g.police.lean ? 1 : 2), text = (n, one, two) => (n === 1 ? one : two);

// ---------- coming and going ----------
function send(g, me, vel) {
  const J = (HWX.planes || []).filter((p) => p.S.id === 'razor' && !p.pilot && !p.bot && !p.dead && p.mode === 'park' && p.pos.distanceTo(me) > 160); if (!J.length) return false; const p = J[(rnd() * J.length) | 0], side = bots.length && bots[0].bot ? -bots[0].bot.side : rnd() < 0.5 ? 1 : -1;
  // out of the haze ahead of him, on the side where the other one is not; over the sea or the hills when the map ends there
  let best = -1; for (let i = 0; i < 9; i++) { const a = M.h + side * (0.45 + i * 0.35), x = clamp(me.x + Math.sin(a) * 1750, -3600, 2900), z = clamp(me.z + Math.cos(a) * 1750, -3100, 3100), d = Math.hypot(x - me.x, z - me.z); if (d > best + 60) { best = d; p.pos.set(x, 0, z); } if (d > 1500) break; }
  p.pos.y = clamp(me.y + 90 + rnd() * 60, 210, 620); const y = Math.atan2(me.x - p.pos.x, me.z - p.pos.z) + side * 0.5, v0 = clamp(vel.length() + 40, 130, 220); p.q.setFromAxisAngle(UP, y); p.vel.set(Math.sin(y) * v0, 0, Math.cos(y) * v0); p.w.set(0, 0, 0); p.pPos.copy(p.pos); p.pQ.copy(p.q); p.health = 100; p.lastShooter = null; p.ctl.thr = 0.8; p.airborne();
  p.bot = { t: 0, mode: 'hold', mt: 0, side, gun: 0, burst: 0, shot: 0, ahead: 0, up: 0, see: 0, aim: V().copy(p.vel).normalize(), way: V() }; bots.push(p); F.stat.came.push(g.police.law.t); return true;
}
function drop(p) { const i = bots.indexOf(p); if (i >= 0) bots.splice(i, 1); if (F.turn === p) { F.turn = null; F.rest = 3; } }

// ---------- one of them flies ----------
// the way to a place ahead of him that moves along with him: `far` metres in front, swinging `wide` metres to both sides, `high` up. Fills _dir, returns the speed
function slot(p, me, vm, hx, hz, far, wide, high) {
  const B = p.bot, x = p.pos.x - me.x, z = p.pos.z - me.z, along = x * hx + z * hz, lat = x * hz - z * hx; if (along < 160) wide = Math.max(wide, vm > 90 ? 640 : 450); /* overtaking: well out to the side, where he sees it, not over his tail */ else if (lat * B.side > wide * 0.75) B.side *= -1; let f = vm + clamp((far - along) * 0.14, -45, 95), q = clamp((B.side * wide - lat) * 0.3, -95, 95); const l = Math.hypot(f, q); if (l < 92) { const m = Math.sqrt(Math.max(0, 8464 - f * f)); q = (q < 0 ? -1 : 1) * m; } /* a jet cannot hover: what is too much goes to the side */
  _dir.set(hx * f + hz * q, clamp((high - p.pos.y) * 0.25, -45, 45), hz * f - hx * q); const v = _dir.length(); _dir.divideScalar(v || 1); return clamp(v, 90, 265);
}
// bends _dir round something that would come nearer than R within five seconds, on the side where it already is
function round(p, w, wv, R, side) {
  _r.copy(w).sub(p.pos); const x = _r.x, z = _r.z; _u.copy(wv).sub(p.vel); const t = clamp(-_r.dot(_u) / (_u.lengthSq() || 1), 0, 5), q = _r.addScaledVector(_u, t).length(); if (q > R) return 0;
  _r.y *= 0.5; if (q < 12) _r.set(z, -40, -x).multiplyScalar(side); _dir.addScaledVector(_r.normalize(), -(1.6 - q / R) * (t < 2 ? 1.5 : 1)).normalize(); return 1;
}
const to = (B, m) => { B.mode = m; B.mt = 0; B.ahead = 0; B.shot = m === 'run' ? 0 : B.shot; };
function fly(g, p, dt, me, vel, hunt) {
  const B = p.bot, P = g.police, s = p.vel.length() || 1, d = _to.copy(me).sub(p.pos).length() || 1, vm = vel.length(); B.t += dt; B.mt += dt; p.ctl.brake = 0; p.engineOn = p.engineK > 0; p.arms = B.shot ? 3 : 4;
  if (!hunt) { B.aim.set(p.pos.x - me.x, 0.12 * d + 60, p.pos.z - me.z).normalize(); p.ctl.thr = 1; p.aim = B.aim; if (d > 1900 || B.gone > 25) { drop(p); p.bot = null; p.reset(); } B.gone = (B.gone || 0) + dt; return; } B.gone = 0;
  _to.divideScalar(d); const hx = Math.sin(M.h), hz = Math.cos(M.h), ahead = -(_to.x * hx + _to.z * hz), nose = _n.set(0, 0, 1).applyQuaternion(p.q), k = nose.dot(_to), flat = me.y < 420 ? Math.max(150, me.y) : Math.max(420, me.y - 220); /* (height they fly at. Above 420 m they stay lower than he is, or whoever chases them climbs with them for ever) */ // ahead: 1 = right in front of him, -1 = behind him
  let v = 140, sharp = 0.3;
  if (B.mode === 'hold') { // to and fro across his way, about a kilometre ahead of him
    v = slot(p, me, vm, hx, hz, vm > 90 ? 1450 : 1220, 480, flat + 70); sharp = 0.4;
    if (!F.turn && F.rest <= 0 && B.t > 4 && B.mt > 2 && d > (ahead > 0.4 ? 1000 : 700) && d < 2300 && P.lethal()) { to(B, 'run'); F.turn = p; F.stat.runs++; }
  } else if (B.mode === 'run') { // straight at the place where he will be
    _dir.copy(_to).multiplyScalar(d).addScaledVector(vel, Math.min(d / 300, 3) * 0.8).normalize(); v = k < 0.9 ? 165 : clamp(vm + 70, 125, 235); /* (it turns tightest at 160 m/s) */ sharp = 0.6; const close = -_to.dot(_v.copy(vel).sub(p.vel)), off = clamp(close * 1.8 + 190, ahead < -0.3 ? 560 : 340, 850); /* (behind him it turns off early: nobody hangs on his tail) */
    if (B.mt > 8 && k < 0.1 && ahead > 0.3) { to(B, 'show'); F.rest = 0; F.turn = null; } // he is right behind it and it cannot get round: on ahead, the other one's turn
    else if ((d < off && (k > 0.85 || vm < 90)) || (B.shot && d < off + 130) || B.mt > 17) { // away: to the side where he is going, never over or through him
      _s.crossVectors(UP, _to).normalize(); if (_s.x * hx + _s.z * hz < 0) _s.negate(); if (ahead > 0.25) B.way.set(hx, 0, hz).multiplyScalar(0.9).add(_s); else B.way.set(me.x + hx * 1100 + _s.x * 330, flat + 60, me.z + hz * 1100 + _s.z * 330).sub(p.pos).normalize().addScaledVector(_s, 0.35); B.way.y = 0.16; B.way.normalize(); B.side = _s.x * hz - _s.z * hx > 0 ? 1 : -1; to(B, 'break');
    }
  } else if (B.mode === 'break') { _dir.copy(B.way); v = clamp(vm + 80, 140, 240); sharp = 0.5; if (B.mt > 2.6) to(B, 'show'); }
  else { // 'show': calmly ahead of him, a little faster than he is, so that he can turn to it and shoot
    v = slot(p, me, vm, hx, hz, Math.min(1000, 420 + B.ahead * 80), 130, flat + 25); if (ahead > 0.8 && d < 1500) B.ahead += dt;
    if (B.ahead > 7.5 || B.mt > 15) { to(B, 'hold'); if (F.turn === p) { F.turn = null; F.rest = 1.5 + rnd() * 3; } }
  }
  // would it come too close to him or to its friend within the next seconds? Then round him, on the side where it already is
  if (B.mode !== 'run' || d < 420 || k < 0.85) { const o = bots.length > 1 ? bots[bots[0] === p ? 1 : 0] : null; if (round(p, me, vel, NEAR + 35, B.side) | (o ? round(p, o.pos, o.vel, 90, B.side) : 0)) sharp = 0.55; }
  // the ground and the houses: look along the way, now and then
  if ((B.see -= dt) <= 0) { B.see = 0.2; const l = s * 3.2, h = p.ray(p.pos.x, p.pos.y, p.pos.z, p.vel.x / s, p.vel.y / s, p.vel.z / s, l) || p.ray(p.pos.x, p.pos.y, p.pos.z, _dir.x, Math.min(_dir.y, 0), _dir.z, s * 2); B.up = h ? 1 : p.pos.y + p.vel.y * 2.5 < 95 || (p.gnd && p.agl < 70) ? 0.6 : 0; } if (B.up) { if (B.up === 1 || p.vel.y < -25) _dir.set(p.vel.x, 0, p.vel.z).normalize(); _dir.y = Math.max(_dir.y, 0.6 * B.up); _dir.normalize(); sharp = 0.6; /* (first up, then round) */ } if (p.pos.y > 1500) _dir.y = Math.min(_dir.y, -0.1);
  // turn as fast as a jet turns: the wanted direction stays a little ahead of the way it flies
  _v.copy(p.vel).divideScalar(s); const w = Math.acos(clamp(_v.dot(_dir), -1, 1)); if (w > sharp) { if (w > 2.9) _dir.addScaledVector(_s.crossVectors(UP, _v), 0.4 * B.side).normalize(); const n = Math.sin(w) || 1, q = sharp / w; _v.multiplyScalar(Math.sin((1 - q) * w) / n).addScaledVector(_dir, Math.sin(q * w) / n); B.aim.lerp(_v.normalize(), Math.min(1, dt * 6)).normalize(); } else B.aim.lerp(_dir, Math.min(1, dt * 5)).normalize();
  // the autopilot of the flight model turns gently (15 degrees a second). Banked over, a fighter does 27: the rest is added here
  const y0 = Math.atan2(p.vel.x, p.vel.z), e = angWrap(Math.atan2(_dir.x, _dir.z) - y0), is = angWrap(y0 - (B.y0 ?? y0)) / (dt || 1); B.y0 = y0; const over = -Math.sign(e) * p.attitude().bank, add = clamp(clamp(e * 1.3, -FAST, FAST) - is, -0.3, 0.3); if (over > 0.7 && add * e > 0) { _q.setFromAxisAngle(UP, add * dt); p.vel.applyQuaternion(_q); p.q.premultiply(_q); B.y0 += add * dt; }
  p.aim = B.aim; p.ctl.thr = clamp(0.45 + (v - s) * 0.045, 0.12, 1); if (B.mode !== 'run' || (!P.seen && d > 900)) return;
  if (!B.shot && B.mt > 0.8 && d < Math.max(1200, 4.4 * -_to.dot(_v.copy(vel).sub(p.vel))) && k > 0.93 && missile(p)) { B.shot = 1; F.stat.missiles++; }
  PILOT.pos.copy(p.pos); PILOT.renderPos.copy(p.pos); B.gun -= dt; if (B.gun > 0 || k < 0.993 || d > 640) return; if (!B.burst) B.burst = 10; B.gun = --B.burst > 0 ? 0.075 : 1.6 + rnd(); const c = g.player.craft, from = p.look.world(p.look.A.gun, V()), dir = V().copy(me).addScaledVector(vel, d / 900).sub(from).normalize(), miss = 0.006 + 0.00001 * d + Math.min(0.02, (Math.abs(p.n - 1) + (c && c.n ? Math.abs(c.n - 1) : 0.6)) * 0.0028), A = HWX.army.stat;
  dir.x += (rnd() - 0.5) * miss; dir.y += (rnd() - 0.5) * miss; dir.z += (rnd() - 0.5) * miss; dir.normalize(); A.air = (A.air || 0) + 1; if (HWX.airarms.shoot(PILOT, p, from, dir, { damage: 34, range: 800 }) === c) A.airHit = (A.airHit || 0) + 1; if (B.burst % 3 === 0) g.audio.play('gun_rifle', { pos: from, vol: 0.6 });
}

// a missile at the player, but never one that arrives before he can do something about it (about three seconds: it starts slower than reckoned here). It can be shaken off: features/seeker.js
function missile(p) {
  const T = HWX.g.player, c = T.state === 'craft' ? T.craft : null; if (!c || !c.vel) return null; const s = p.vel.length(), from = p.look.world([p.lr ? -2.5 : 2.5, 1.2, 0.6], V()), d = from.distanceTo(T.renderPos), max = clamp(c.vel.length() + 130, 230, 330), los = _s.copy(T.renderPos).sub(from).divideScalar(d || 1); p.lr = !p.lr;
  if (d / Math.max(60, (max + s + 40) / 2 - c.vel.dot(los)) < 2.5) return null; PILOT.pos.copy(p.pos); PILOT.renderPos.copy(p.pos);
  return HWX.ordnance.fire({ kind: 'missile', pos: from, dir: V().set(0, 0, 1).applyQuaternion(p.q), speed: s + 40, max, power: 1.1, by: PILOT, from: p, life: 9, turn: 0.9, pull: 150, view: 0.95, shy: 1, who: c, target: () => (T.state === 'craft' && T.craft === c ? T.renderPos : null) });
}
F.missile = missile;

// ---------- every frame, called by army.js. hunt: five stars and in the air, airT: for how long ----------
export function fighters(dt, me, vel, hunt, airT) {
  const g = HWX.g, P = g.police, t = P.law.t, c = g.player.craft; if (!P.wanted) { F.wave = F.due = F.pause = F.said = 0; if (!bots.length) { F.turn = null; F.rest = 0; } }
  if (c) { const y = vel.x * vel.x + vel.z * vel.z > 100 ? Math.atan2(vel.x, vel.z) : c.isPlane ? c.attitude().yaw : c.yawA || 0; M.h = M.on ? M.h + clamp(angWrap(y - M.h) * 0.8, -0.2, 0.2) * dt : y; } M.on = !!c; F.rest -= dt;
  for (const p of [...bots]) { // shot down, or flown into something
    if (p.bot && !p.dead && !p.crashed && p.mode !== 'dead' && p.mode !== 'water') { fly(g, p, dt, me, vel, hunt); if (!p.bot && P.wanted) F.due++; continue; } const his = p.lastShooter === g.player; p.bot = null; drop(p); F.stat.down++; F.last = t; if (his && !hunt) g.hud.notify('Fighter shot down.');
    if (!hunt) continue; const left = bots.length + F.due; if (left) { g.hud.notify(text(left, 'Fighter down. One is left.', 'Fighter down.')); continue; }
    if (F.wave >= WAVES) { g.hud.notify('That was the last fighter. No more will come.'); continue; } F.pause = PAUSE[0] + rnd() * (PAUSE[1] - PAUSE[0]); F.said = 0; g.hud.notify(text(size(g), 'Fighter down. The next one is on its way.', 'Two fighters down. More are on the way.'));
  }
  if (!hunt) return; if (F.pause > 0) { F.pause -= dt; if (F.pause < 12 && !F.said) { F.said = 1; g.hud.notify('New fighters will be here in a moment.'); g.audio.play('wanted', {}); } return; }
  if (airT < 9) return; if (!F.due && !bots.length && F.wave < WAVES) { F.wave++; F.due = size(g); F.nextT = 0; if (F.wave === 1) g.hud.notify(text(F.due, 'A fighter of the army is coming after you.', 'Two fighters of the army are coming after you.')); }
  if (F.due && bots.length < size(g) && t > (F.nextT || 0)) { F.nextT = t + 2.5; if (send(g, me, vel)) F.due--; }
}

// on the map: they and the police helicopter
HWX.boot.push((g) => { const old = g.hud.blips; if (old) g.hud.blips = function (...a) { const o = old.apply(this, a), H = g.police.heli; for (const p of bots) o.push({ x: p.pos.x, z: p.pos.z, kind: 'police' }); if (H && H.on) o.push({ x: H.pos.x, z: H.pos.z, kind: 'police' }); return o; }; });
