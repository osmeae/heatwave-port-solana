// What drivers do when their car is hit. Until now the driver was simply gone and an empty car stood in the road for good. Now he gets a fright, and then it depends on who he is:
//   drives on       rolls back into his lane and joins the traffic again. So streets no longer fill up with wrecks after ten minutes of careless driving
//   gets out        comes to your door, or to you, and tells you what he thinks of you; then he gets back in and drives on. He runs when you hit him or draw a gun
//   goes mad        chases you and rams you back, until he feels better, loses you, or his car gives up. One at a time, and not every minute
//   runs away       the car burns, lies on its side, shots were fired
// While all this happens his car is a real one with full physics (`v.ai` = the entry M here, without a `path`); `adopt` turns it into gliding traffic again, at the very place and angle it has.
import { clamp, angWrap } from '../core/utils.js';
import { ROADTYPES } from '../world/citygen.js';
import { DRIVERS } from './drivers.js';
import { HWX } from '../core/hooks.js';

const pick = (a) => a[Math.floor(Math.random() * a.length)], hyp = Math.hypot;
const SAY = {
  out: ['"My car! Are you blind?"', '"Hey! I only paid it off last week!"', '"Do you see this dent? Do you SEE it?"', '"My mother is going to kill me."', '"I want your name. And your mother\'s name."', '"The brake is the wide one, genius."'],
  heavy: ['"Lady, gentleman, whatever: that is a BUS."', '"Forty people on board. Forty witnesses."', '"I have a schedule. You are not on it."'],
  tourist: ['"Excuse me! Is this how you drive here?"', '"We came for the beach, not for this!"', '"It is a RENTAL!"'],
  learner: ['"It was my first lesson..."', '"I had the indicator on! I think."'],
  mad: ['"Nobody does that to my car!"', '"Oh, you want to play? Let\'s play!"', '"I waxed it this MORNING!"', '"Come back here! I know that you see me!"', '"That was the last straw today!"'],
  even: ['"Now we are even!"', '"Ha! How does THAT feel?"', '"There. I feel better."'],
  lost: ['"Yeah, run! Coward!"', '"I will remember that car!"'],
  guard: ['"The boss will have our heads."', '"Forget it. We were never here."', '"Next time we buy the armoured one."'],
  back: ['"Unbelievable. Unbelievable."', '"I am too old for this town."', '"Learn to drive!"'],
};

export class Tempers {
  constructor(T) { this.T = T; this.g = T.g; this.list = []; this.madAt = -200; this.outAt = -60; this.fearAt = -60; }
  get now() { return this.T.time; }

  // a car of the traffic has been hit and is a real car now
  hit(v, car) {
    const M = { v, mind: 1, path: null, crashed: false, speed: v.kinSpeed || 0, braking: true, hornT: 0, who: car.who || DRIVERS.calm, name: car.driverChar && car.driverChar.c.T && car.driverChar.c.T.name, driverChar: null, st: 'shock', t: 0, all: 0, wait: 0.7 + Math.random() * 1.1, cop: car.cop };
    if (car.driverChar) { M.driverChar = car.driverChar; M.driverChar.car = M; car.driverChar = null; } v.ai = M; this.list.push(M); return M;
  }
  drop(M) { const i = this.list.indexOf(M); if (i >= 0) this.list.splice(i, 1); if (M.driverChar) this.T.unassignDriver(M); if (M.ped) { M.ped.brain = null; if (M.ped.alive && M.ped.state !== 'flee' && M.ped.state !== 'down') this.walkOff(M.ped); M.ped = null; } }
  // nobody at the wheel any more: an empty car with its hazard lights on
  leave(M, run) { const v = M.v; this.drop(M); v.throttle = v.steer = 0; v.brake = 0.4; if (v.ai === M) v.ai = { crashed: true, braking: false }; if (run) this.g.peds.spawnFleeing(v.doorWorld(1), v.group.position, M.name); (this.T.hwHz ||= new Map()).set(v, 40); }
  walkOff(p) { p.onRoad = false; p.crossY = undefined; p.c.stopGesture(0.4); p.state = 'walk'; p.onRemove = null; this.g.peds.assignNearestRing(p); }
  say(M, kind) { if (this.g.player.renderPos.distanceToSquared(M.v.group.position) < 1600 && this.g.hud.notify) this.g.hud.notify(pick(SAY[kind])); }

  // cut up once too often: he comes after you although nobody has touched him
  snap(car) { const v = car.v, g = this.g; if (g.player.state !== 'car' || (g.missions && g.missions.active) || g.police.wanted || v.T.heavy) return; v.makeDynamic(); const M = v.ai; if (!M || !M.mind) return; this.madAt = this.now; M.by = g.player.vehicle; M.st = 'mad'; M.t = 0; M.n = 0; M.far = 0; this.say(M, 'mad'); }

  // the fright is over: what now?
  choose(M) {
    const v = M.v, g = this.g, p = g.player, me = p.state === 'car' ? p.vehicle : null, d = p.renderPos.distanceTo(v.group.position), up = v.worldDir(0, 1, 0).y, fear = this.now - this.fearAt < 6 || (g.police.wanted || 0) >= 3, mine = (M.by && M.by === (me || p.lastCar)) || (me && M.by && M.by === me);
    if (v.dead) return this.drop(M); if (v.health < 230 || up < 0.6) return this.leave(M, v.health > 0); if (M.cop) return this.go(M);
    if (fear) { M.fear = 1; return Math.random() < 0.25 && d < 60 ? this.leave(M, true) : this.go(M); }
    if (mine && d < 60) {
      const hot = M.who.hot * (1 + 0.5 * ((M.v.hits = (M.v.hits || 0) + 1) - 1));
      if (me && !me.T.heavy && !me.T.armour && !v.T.heavy && this.now - this.madAt > 100 && Math.random() < hot && !this.list.some((q) => q.st === 'mad') && !(g.missions && g.missions.active)) { this.madAt = this.now; M.st = 'mad'; M.t = 0; M.n = 0; M.far = 0; this.say(M, 'mad'); g.audio.horn(v, [0.9]); return; }
      if (this.now - this.outAt > 14 && Math.random() < 0.55 && !g.engine.q.hwPh && this.getOut(M)) return;
    }
    this.go(M);
  }
  go(M) { M.st = 'go'; M.t = 0; M.stuck = M.back = 0; }

  // ---------- on foot ----------
  getOut(M) {
    const v = M.v, g = this.g, D = v.doorWorld(1); if (g.physics.ray(v.group.position.x, 0.9, v.group.position.z, D.x - v.group.position.x, 0, D.z - v.group.position.z, 1, 1)) return false;
    this.outAt = this.now; M.st = 'out'; M.t = 0; M.ped = null; M.gone = 0; const names = M.name ? [M.name] : g.peds.civM; if (v.door) v.door(1, 1.4);
    g.peds.spawnPed(names, (q) => { q.pos.set(D.x, 0, D.z); q.y = 0; q.heading = v.yaw() + Math.PI / 2; q.onRoad = true; q.crossY = 0; q.ring = q.line = null; q.known = !!M.name; q.want = 1.9; q.brain = (dt) => this.brain(M, q, dt); q.onRemove = () => { M.ped = null; }; }).then((q) => { if (!q) { if (M.st === 'out') this.go(M); return; } if (M.st !== 'out' || !this.list.includes(M)) { q.brain = null; g.peds.removePed(q); return; } M.ped = q; if (M.driverChar) this.T.unassignDriver(M); g.audio.play('door_close', { pos: D, wait: 1.2 }); });
    return true;
  }
  // round the cars, not through them: the next corner of the car that stands in the way, or the goal itself
  walk(q, dt, x, z, sp) {
    let gx = x, gz = z; for (const v of this.g.vehicles.list) {
      if (v.stowed) continue; const p = v.group.position; if ((p.x - q.pos.x) ** 2 + (p.z - q.pos.z) ** 2 > 60) continue; const f = v.forward(), l = hyp(f.x, f.z) || 1, fx = f.x / l, fz = f.z / l, W = v.T.W / 2 + 0.42, L = v.T.L / 2 + 0.42, loc = (X, Z) => { const dx = X - p.x, dz = Z - p.z; return [dx * fz - dz * fx, dx * fx + dz * fz]; }, [ax, az] = loc(q.pos.x, q.pos.z), [bx, bz] = loc(x, z);
      let t0 = 0, t1 = 1; for (const [a, b, h] of [[ax, bx, W - 0.06], [az, bz, L - 0.06]]) { const d = b - a; if (Math.abs(d) < 1e-6) { if (Math.abs(a) > h) t1 = -1; continue; } let u = (-h - a) / d, w = (h - a) / d; if (u > w) [u, w] = [w, u]; t0 = Math.max(t0, u); t1 = Math.min(t1, w); } if (t0 >= t1 || t1 < 0.02) continue; // the straight line does not cross this car
      let best = 1e9; for (const [cx, cz] of [[W, L], [W, -L], [-W, L], [-W, -L]]) { if (Math.sign(cx) !== Math.sign(ax || 1) && Math.abs(az) < L - 0.05 && Math.abs(ax) >= W - 0.1) continue; if (Math.sign(cz) !== Math.sign(az || 1) && Math.abs(ax) < W - 0.05 && Math.abs(az) >= L - 0.1) continue; const near = hyp(cx - ax, cz - az); if (near < 0.35) continue; const c = near + hyp(cx - bx, cz - bz); if (c < best) { best = c; gx = p.x + fz * cx + fx * cz; gz = p.z - fx * cx + fz * cz; } } break;
    }
    q.steer(dt, gx, gz, sp, 8); return hyp(x - q.pos.x, z - q.pos.z);
  }
  brain(M, q, dt) {
    const g = this.g, p = g.player, v = M.v, me = p.state === 'car' ? p.vehicle : null, who = p.renderPos, d = hyp(who.x - q.pos.x, who.z - q.pos.z); q.crossY = q.pos.y > 0.4 ? undefined : 0; M.pt = (M.pt || 0) + dt;
    if (this.armed(q) || this.now - this.fearAt < 2) { q.brain = null; M.ped = null; q.onRemove = null; q.onRoad = false; q.crossY = undefined; g.peds.assignNearestRing(q); q.flee(who, 14); return this.leave(M, false); }
    if (!M.home) {
      if (M.pt < 0.8) { q.speed = 0; return; } const run = me ? Math.abs(me.speed) : p.state === 'foot' ? 0 : 9; if (d > 24 || run > 5 || M.pt > 22 || p.state === 'dead') { M.home = 1; if (M.said) { this.say(M, d > 18 || run > 5 ? 'lost' : 'back'); q.c.stopGesture(0.3); } return; }
      let x = who.x, z = who.z; if (me) { const D = me.doorWorld(1); x = D.x; z = D.z; } const far = me ? 0.7 : 1.7, left = hyp(x - q.pos.x, z - q.pos.z); // to the driver's door, or up to him
      if (left > far + (M.said ? 1.2 : 0) && M.pt < 14) { M.stand = 0; this.walk(q, dt, x, z, 2); return; }
      q.speed = Math.max(0, q.speed - 6 * dt); const want = Math.atan2(who.x - q.pos.x, who.z - q.pos.z); q.heading += angWrap(want - q.heading) * Math.min(1, 6 * dt); q.look = who;
      if (!M.said) { M.said = 1; M.pt = Math.max(M.pt, 6); this.say(M, SAY[M.who.id] && Math.random() < 0.6 ? M.who.id : 'out'); q.c.playGesture(q.c.g === 'f' ? 'f_idle_angry_02' : 'm_gestic_talk_angry_01', true, 0.3); } else if (M.pt > 15 && Math.random() < dt * 0.6) M.pt = 23; return;
    }
    const D = v.doorWorld(1), left = this.walk(q, dt, D.x, D.z, 2); M.ht = (M.ht || 0) + dt; if (left < 0.45 || M.ht > 14) { if (left > 3) { M.ped = null; q.brain = null; this.walkOff(q); return this.leave(M, false); } if (v.door) v.door(1, 0.7); g.audio.play('door_close', { pos: D, wait: 0.6 }); M.ped = null; q.onRemove = null; q.brain = null; g.peds.removePed(q); this.go(M); }
  }
  // does the player threaten him? A gun in the hand, close by, and pointed roughly at him
  armed(q) { const p = this.g.player, w = this.g.weapons; if (p.state !== 'foot') return false; const a = p.aiming || (w && w.aiming); if (!a) return false; const dx = q.pos.x - p.renderPos.x, dz = q.pos.z - p.renderPos.z, l = hyp(dx, dz), f = this.g.engine.camera.getWorldDirection(this._f ||= p.renderPos.clone()); return l < 25 && (f.x * dx + f.z * dz) / (l || 1) > 0.9; }

  // ---------- at the wheel ----------
  // steers the real car to a point; backs out when it is stuck. Returns the distance
  drive(M, x, z, sp, dt) {
    const v = M.v, p = v.group.position, yaw = v.yaw(), dx = x - p.x, dz = z - p.z, side = dx * Math.cos(yaw) - dz * Math.sin(yaw), ahead = dx * Math.sin(yaw) + dz * Math.cos(yaw), m = Math.atan2(side, ahead), d = hyp(dx, dz), s = v.speed; if (v.body.isSleeping()) v.body.wakeUp(); v.parked = false; v.handbrake = false;
    if (M.back > 0) { M.back -= dt; v.throttle = -0.7; v.brake = 0; v.steer = clamp(-m * 1.4, -1, 1); M.speed = s; M.braking = false; return d; }
    v.steer = clamp(m * 2, -1, 1); const want = sp * (1 - Math.min(Math.abs(m), 1.2) / 1.9); v.throttle = clamp((want - s) * 0.4, -1, 1); v.brake = 0; M.braking = v.throttle < -0.2; M.speed = s;
    if (Math.abs(s) < 0.7 && v.throttle > 0.2) { if ((M.stuck += dt) > 1.3) { M.stuck = 0; M.back = 1.1 + Math.random() * 0.6; M.tries = (M.tries || 0) + 1; } } else M.stuck = Math.max(0, M.stuck - dt); if (Math.abs(m) > 2 && Math.abs(s) < 3 && !(M.back > 0)) M.back = 1.2; return d;
  }
  // the lane this car could join from here: the nearest one that runs roughly the way it points
  laneAt(v, wide = 3.6, turn = 1) {
    const p = v.group.position, yaw = v.yaw(); let best = null, bd = 1e9; for (const l of this.T.lanes) { const dx = p.x - l.ax, dz = p.z - l.az, s = dx * l.ux + dz * l.uz; if (s < 0 || s > l.len) continue; const lat = dx * l.uz - dz * l.ux; if (Math.abs(lat) > wide) continue; const a = angWrap(yaw - l.yaw); if (Math.abs(a) > turn) continue; const k = Math.abs(lat) + Math.abs(a) * 3; if (k < bd) { bd = k; best = { l, s, lat, a }; } } return best;
  }
  go_(M, dt) {
    const v = M.v, T = this.T; M.t += dt; if (v.dead) return this.drop(M); if (v.health < 200) return this.leave(M, true); if (M.t > 22 || M.tries > 4) return this.leave(M, false);
    const at = this.laneAt(v); if (at && !v.flats && v.worldDir(0, 1, 0).y > 0.96 && at.s > v.T.L / 2 + 1 && at.l.len - at.s > 10 && v.speed > -0.3 && M.back <= 0 && Math.abs(at.a) < 0.95 && this.T.adopt(M, at)) return;
    const w = at || this.laneAt(v, 14, 3.2); if (!w) return M.t > 6 ? this.leave(M, false) : undefined; const s = Math.min(w.l.len - 2, w.s + 9); this.drive(M, w.l.ax + w.l.ux * s, w.l.az + w.l.uz * s, M.fear ? 11 : 4.5, dt); void T;
  }
  mad(M, dt) {
    const v = M.v, g = this.g, p = g.player, me = p.state === 'car' ? p.vehicle : null; M.t += dt; if (v.dead) return this.drop(M);
    if (v.health < 260) { if (HWX.rush && HWX.rush.style) HWX.rush.style(150, 'ROAD RAGE ENDED'); return this.leave(M, true); }
    const d = p.renderPos.distanceTo(v.group.position); if (this.now - this.fearAt < 1.5) { M.fear = 1; return this.go(M); }
    if (!me) { if (p.state === 'foot' && d < 26) { if (d < 8 || M.t > 24) { v.throttle = 0; v.brake = 1; if (Math.abs(v.speed) < 1) { if (!this.getOut(M)) this.go(M); } } else this.drive(M, p.renderPos.x + (v.group.position.x - p.renderPos.x) / d * 5, p.renderPos.z + (v.group.position.z - p.renderPos.z) / d * 5, 7, dt); return; } this.say(M, 'lost'); return this.go(M); } // you got out? He does too, and he does not run you over
    const w0 = me.velocity(), px = me.group.position.x - v.group.position.x, pz = me.group.position.z - v.group.position.z, u = v.velocity(), close = ((u.x - w0.x) * px + (u.z - w0.z) * pz) / (d || 1), on = d < (v.T.L + me.T.L) / 2 + 1; M.rest = (M.rest || 0) - dt; if (on && M.rest <= 0 && (M.was || 0) - close > 1.8) { M.n++; M.rest = 1.5; M.back = 0.9; g.audio.horn(v, [0.4]); } M.was = close; /* that was a hit: he backs off for another run */ M.far = d > 75 ? M.far + dt : 0;
    if (M.n >= (M.hits || 3) || M.t > (M.long || 26) || M.far > 3) { if (M.long) { if (!this.list.some((q) => q !== M && q.long && q.st === 'mad')) { this.say(M, 'guard'); if (HWX.life && HWX.life.award) HWX.life.award(0, 4, 0, 'Shook off the guards'); } } else if (M.n) this.say(M, 'even'); else { this.say(M, 'lost'); if (HWX.life && HWX.life.award) HWX.life.award(0, 2, 0, 'Shook off an angry driver'); } return this.go(M); }
    const w = w0, lead = clamp(d / 22, 0, 0.9), my = hyp(w.x, w.z); this.drive(M, me.group.position.x + w.x * lead, me.group.position.z + w.z * lead, Math.min(v.T.top * 0.72, Math.max(9, my + (d > 14 ? 9 : 5))), dt); if (M.t % 4 < dt) g.audio.horn(v, Math.random() < 0.5 ? [0.7] : [0.14, 0.14, 0.4]); v.ai.flash = 0.5;
  }

  tick(dt) {
    if (!this.list.length) return; const g = this.g, P = g.player.renderPos;
    for (const M of [...this.list]) {
      const v = M.v; if (v.ai !== M || v.stowed || v.driver || M.crashed) { this.drop(M); continue; } M.all += dt; const d = v.group.position.distanceTo(P);
      if (d > 200 || (d > 110 && !this.T.hwSeen(v.group.position.x, v.group.position.z, 1))) { this.drop(M); v.ai = null; g.vehicles.remove(v); continue; }
      if (M.st === 'shock') { M.t += dt; M.by ||= v.contactWith; v.throttle = 0; v.steer = 0; v.brake = 0.75; M.speed = v.speed; M.braking = true; (this.T.hwHz ||= new Map()).set(v, 3); if (M.t > M.wait && Math.abs(v.speed) < 1.2) this.choose(M); else if (M.t > 7) this.choose(M); }
      else if (M.st === 'go') this.go_(M, dt); else if (M.st === 'mad') this.mad(M, dt);
      else if (M.st === 'out') { M.t += dt; v.throttle = 0; v.brake = 1; M.speed = 0; M.braking = true; (this.T.hwHz ||= new Map()).set(v, 3); if (M.ped && (!M.ped.alive || M.ped.state === 'down' || M.ped.state === 'flee')) { M.ped.brain = null; M.ped.onRemove = null; M.ped = null; this.leave(M, false); } else if (M.t > 60) this.leave(M, false); }
    }
  }
}

// back into the gliding traffic, from the very place and at the very angle where the car is now. `T`: the traffic, `at`: what laneAt() found
export function adopt(T, M, at) {
  const v = M.v, l = at.l, s = at.s, L = v.T.L / 2, R = ROADTYPES[l.rd.type]; if (Math.abs(at.lat) > R.lw / 2 + (R.parking || 0) + 1 || l.cars.some((c) => Math.abs(c.s - s) < L + c.v.T.L / 2 + 1.5) || (Math.abs(v.speed) > 1 && v.slip > 0.4)) return false;
  for (const o of T.g.vehicles.list) if (o !== v && !o.stowed && o.group.position.distanceToSquared(v.group.position) < (L + o.T.L / 2) ** 2 && Math.max(v.gapTo(o.group.position.x, o.group.position.z) - o.T.W / 2, 0) < 0.15) return false; // still in each other
  const who = M.who, car = { v, path: l, s, speed: Math.max(0, v.speed), who, aggr: who.pace * (0.95 + Math.random() * 0.1), next: null, stopT: 0, cleared: false, blockedT: 0, hornT: 2, crashed: false, braking: false, cop: M.cop, oc: at.lat, oy: at.a, ok: 0, hwB: l.yaw, hwY: l.yaw + at.a, hwPan: M.fear ? 9 : 0, far: 3 };
  const K = T.g.physics.R.RigidBodyType.KinematicPositionBased; v.throttle = v.steer = v.brake = 0; v.handbrake = false; v.kinVel = { x: 0, y: 0, z: 0 }; v.kinOdd = true; v.kinYaw = undefined; v.kinSpeed = car.speed; v.kinSteer = 0; v.hwPv0 = undefined; v.body.setBodyType(K, true); v.kinematic = true;
  const d = M.driverChar; M.driverChar = null; T.tempers.drop(M); v.ai = car; if (d) { d.car = car; car.driverChar = d; } l.cars.push(car); l.cars.sort((a, b) => a.s - b.s); car.next = T.chooseNext(l, car); T.cars.push(car); if (T.hwHz) T.hwHz.delete(v); return true;
}
