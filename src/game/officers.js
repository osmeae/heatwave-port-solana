import * as THREE from 'three';
import { HWX } from '../core/hooks.js';
import { GROUPS, membership } from '../world/physics.js';
import { angDamp, clamp, damp, lerp, smooth } from '../core/utils.js';
import { Nav, BELOW } from './nav.js';
import { job, peek, peekAt } from './chase/jobs.js';

// Officers on foot: they order you to stop and arrest you, shoot when the level or your behaviour allows it, look for you where
// they last saw you, and get back into their car when you drive off.
const _h = new THREE.Vector3(), _d = new THREE.Vector3(), _t = new THREE.Vector3(), _m = new THREE.Vector3(), _c = new THREE.Vector3();
const flat = (a, b) => Math.hypot(a.x - b.x, a.z - b.z), STATICS = membership(0xffff, GROUPS.STATIC);
const SAY = {
  stop: ['Police! Stop right there!', 'Stop! Hands where I can see them!', 'Police! Don’t move!', 'Stay where you are!'],
  car: ['Turn off the engine!', 'Out of the car, now!', 'Hands on the wheel!'],
  gun: ['Drop the weapon!', 'Put the gun down!'],
  hold: ['Come down from there!', 'There is no way out!', 'Come out with your hands up!'],
  water: ['Come out of the water!', 'Swim back to shore!'],
  search: ['Check that alley!', 'They can’t be far.', 'Anything?', 'Look behind the cars!'],
  give: ['Easy. Keep your hands up.', 'Good. Don’t move.'],
  empty: ['Empty.', 'Nobody in here.', 'Only a sandwich.', 'Clear. Next one.'],
};
const pick = (a) => a[Math.floor(Math.random() * a.length)];

const HARD = [1, 1, 1, 1.1, 1.35, 1.75]; // how much more a hit costs, star by star

export class Officers {
  constructor(police) { this.P = police; this.g = police.g; this.nav = new Nav(police.g); this.rankT = 0; this.sayT = 0; this.stat = { shots: 0, held: 0, stuck: 0, freed: 0, boarded: 0 }; }

  say(cop, kind, gap = 5) {
    if (this.sayT > 0 || cop.d > 45 || !this.P.ui) return;
    this.sayT = gap; this.P.ui.bark(cop, pick(SAY[kind]));
  }
  tick(dt) { const I = HWX.interiors, n = I ? (I.builds || 0) + (I.disposes || 0) : 0; if (n !== this.seenN) { this.seenN = n; this.nav.chunks.clear(); } // new walls and furniture
    this.nav.t += dt; this.sayT -= dt; if ((this.rankT -= dt) <= 0) { this.rankT = 0.4; this.rank(); } }

  // who is closest, and who may shoot: never more than the level allows, and the right to shoot does not hop around
  rank() {
    const P = this.P, me = P.body(), L = P.cops.filter((c) => c.alive && c.state !== 'down');
    for (const c of L) c.d = flat(c.pos, me);
    L.sort((a, b) => a.d - b.d);
    let n = 0; const max = P.response.guns, may = (c) => c.mode === 'fight' && c.los && c.d < 44;
    L.forEach((c, i) => { c.rank = i; if (c.token) { if (may(c) && n < max) n++; else c.token = false; } });
    for (const c of L) { if (n >= max) break; if (!c.token && may(c)) { c.token = true; c.aimT = Math.min(c.aimT || 0, 0.8); c.fireT = Math.max(c.fireT || 0, 0.7 + Math.random() * 0.6); n++; } }
  }

  think(cop) {
    const P = this.P, p = this.g.player, me = P.body(), sp = P.speed(), u = cop.unit;
    cop.d = flat(cop.pos, me); cop.dy = me.y - cop.pos.y;
    const was = cop.mode, moving = p.state === 'car' || p.state === 'craft', car = u && !u.v.dead && !u.v.stowed && !u.v.driver && flat(u.v.group.position, cop.pos) < 70;
    let m;
    if (P.pull.cop === cop) m = 'door'; // he opens the car the player sits in
    else if (cop.duty && !HWX.army.hot) m = 'beat'; // guards of the army base stay there
    else if (!P.wanted) m = cop.beat ? 'beat' : 'leave';
    else if (p.state === 'dead' || p.state === 'busted') m = 'stand';
    else if (P.seen || (cop.los && (!P.search.hidden || P.search.recog > 0.25))) m = car && ((moving && sp > 7 && cop.d > 28) || (cop.d > 80 && !P.nearest(u))) ? 'leave' : P.surrendering ? 'arrest' : P.lethal() ? 'fight' : 'arrest';
    else { cop.lostT = was !== 'search' || cop.first ? 0 : (cop.lostT || 0) + 0.25; m = car && cop.lostT > 17 ? 'leave' : 'search'; } // the clock starts when they have looked at the place itself
    if (m !== was) { cop.mode = m; cop.path = null; cop.pathT = 0; cop.goalT = 0; cop.cover = null; if (m === 'fight') { cop.aimT = 0; cop.fireT = 0.9 + Math.random() * 0.8; } }
  }

  // nobody walks into a wall, or is pushed into one by a colleague or a car they jump away from: they slide along it
  stay(cop, x, z) {
    const q = cop.pos; if (cop.hopT > 0 || cop.d > 90) return;
    for (let k = 0; k < 2; k++) {
      const dx = q.x - x, dz = q.z - z, d = Math.hypot(dx, dz); if (d < 1e-4) return;
      const h = this.g.physics.ray(x, q.y + 0.8, z, dx / d, 0, dz / d, d + 0.2, GROUPS.STATIC); if (!h || h.toi < 0.01) return; // free, or already inside something: let them out
      if (k) { q.x = x; q.z = z; break; }
      const n = dx * h.nx + dz * h.nz; q.x -= h.nx * n; q.z -= h.nz * n;
    }
    // room for the shoulders
    const at = (this.at ||= { x: 0, y: 0, z: 0 }); at.x = q.x; at.y = q.y + 0.95; at.z = q.z;
    const p = this.g.physics.world.projectPoint(at, false, undefined, STATICS); if (!p) return;
    const ex = q.x - p.point.x, ez = q.z - p.point.z, e = Math.hypot(ex, ez), dy = Math.abs(p.point.y - at.y);
    if (dy > 0.12 || e < 1e-3 || (!p.isInside && e >= 0.27) || (p.isInside && e > 0.6)) return;
    const m = p.isInside ? -(e + 0.27) : 0.27 - e; q.x += (ex / e) * m; q.z += (ez / e) * m;
  }
  // their feet follow the floor they walk on, not the furniture they pass
  ground(cop) {
    if (cop.hopT > 0) return cop.y;
    if (cop.gyT !== undefined && cop.t - cop.gyT < 0.12) return cop.gyV;
    const q = cop.pos, f = this.nav.floor(q.x, q.z, q.y < BELOW ? 1 : 0), b = f !== null && Math.abs(f - cop.y) < 1.3 ? f : cop.y, h = this.g.physics.ray(q.x, b + 0.6, q.z, 0, -1, 0, 2.4, GROUPS.STATIC);
    cop.gyT = cop.t; return (cop.gyV = h && h.toi > 0.02 ? b + 0.6 - h.toi : b);
  }

  // walk or run to a point: straight when the way is clear, else along a route; around parked cars; free yourself when stuck
  moveTo(cop, x, z, speed, dt, y = 0) {
    const q = cop.pos, down = q.y < BELOW, low = down || y < BELOW ? 1 : 0;
    if (low && down !== y < BELOW) { // the underground car park has two ramps: first to the top or bottom of the nearer one, then along it
      const r = Math.abs(q.z - 62.5) < Math.abs(q.z - 127.5) ? 62.5 : 127.5, on = Math.abs(q.z - r) < 3.6 && q.x > -290 && q.x < -247 && (q.x < -273 || q.y < -0.15);
      const l = this.walk(cop, down === on ? -288 : -244, r, speed, dt, 1); return Math.max(5, l);
    }
    return this.walk(cop, x, z, speed, dt, low, y);
  }
  walk(cop, x, z, speed, dt, low, y = 0) {
    const q = cop.pos, d = Math.hypot(x - q.x, z - q.z);
    if (d < 0.35) { cop.speed = damp(cop.speed, 0, 8, dt); return d; }
    cop.pathT = (cop.pathT || 0) - dt;
    if (cop.pathT <= 0 || Math.hypot(x - cop.tx, z - cop.tz) > 4) {
      cop.pathT = 1 + Math.random() * 0.6; cop.tx = x; cop.tz = z; cop.sx = q.x; cop.sz = q.z;
      if (d < 38 && !(low && q.y - y > 1.5) && this.nav.clearLine(q.x, q.z, x, z, low)) { cop.path = null; cop.blocked = 0; } else { const r = this.nav.path(q.x, q.z, x, z, low); cop.path = r.pts; cop.pi = 0; cop.blocked = r.full ? 0 : r.left; if (!r.full && !r.far) cop.pathT += 1.5; }
      cop.noWay = 0;
    }
    let wx = x, wz = z;
    if (cop.path) {
      while (cop.pi < cop.path.length - 1 && Math.hypot(cop.path[cop.pi].x - q.x, cop.path[cop.pi].z - q.z) < (cop.path[cop.pi].hop || cop.path[cop.pi + 1].hop ? 0.4 : 0.8)) cop.pi++;
      const w = cop.path[cop.pi]; if (!w) { cop.speed = damp(cop.speed, 0, 8, dt); return cop.blocked || d; }
      wx = w.x; wz = w.z;
      if (w.hop && !(cop.hopT > 0) && Math.hypot(wx - q.x, wz - q.z) < 1.5) { cop.hopV = Math.max(speed, 3.2); cop.hopT = cop.hopL = clamp((Math.hypot(wx - q.x, wz - q.z) + 0.25) / cop.hopV, 0.45, 0.62); } // over the wall, and all the way: whoever landed too early stood in it
      if (cop.hopT > 0) speed = Math.max(speed, cop.hopV || 3.2);
      if (cop.blocked && cop.pi === cop.path.length - 1 && Math.hypot(wx - q.x, wz - q.z) < 0.8) { // the end of this way: look for the next one, or there is none
        if (Math.hypot(q.x - cop.sx, q.z - cop.sz) > 3) cop.pathT = 0; else cop.noWay = 1;
        cop.speed = damp(cop.speed, 0, 8, dt); return Math.max(1, cop.blocked);
      }
    }
    let hx = wx - q.x, hz = wz - q.z; const l = Math.hypot(hx, hz) || 1; hx /= l; hz /= l;
    if ((cop.sideT = (cop.sideT || 0) - dt) <= 0 && !(cop.hopT > 0)) {
      const hit = this.g.physics.ray(q.x, q.y + 0.65, q.z, hx, 0, hz, Math.min(1.5, l), GROUPS.CAR);
      if (hit) { // go round the end of the car that is nearer to where we are heading
        const L = this.g.physics.ray(q.x, q.y + 0.65, q.z, hz, 0, -hx, 1.6, GROUPS.STATIC | GROUPS.CAR), R = this.g.physics.ray(q.x, q.y + 0.65, q.z, -hz, 0, hx, 1.6, GROUPS.STATIC | GROUPS.CAR);
        cop.side = L && !R ? -1 : R && !L ? 1 : hit.nx * hz - hit.nz * hx > 0 ? 1 : -1; cop.sideT = 0.7;
      }
    }
    if (cop.sideT > 0) { const s = cop.side; const ax = hx * 0.2 + hz * s, az = hz * 0.2 - hx * s; hx = ax; hz = az; }
    cop.steer(dt, q.x + hx * 3, q.z + hz * 3, speed, 9);
    // wanted to move but did not
    if ((cop.ckT = (cop.ckT || 0) + dt) > 1) {
      const m = Math.hypot(q.x - (cop.ckX ?? 1e9), q.z - (cop.ckZ ?? 1e9)); cop.ckT = 0; cop.ckX = q.x; cop.ckZ = q.z;
      if (m < 0.45 && l > 1) { this.stat.stuck++; cop.stuck = (cop.stuck || 0) + 1; cop.side = Math.random() < 0.5 ? 1 : -1; cop.sideT = 0.8; cop.pathT = 0; if (cop.stuck > 5 && !this.P.inView(q)) { this.stat.freed++; this.aboard(cop, true); } } else cop.stuck = 0;
    }
    return d;
  }

  brain(cop, dt) {
    const P = this.P, p = this.g.player, c = cop.c, me = P.body();
    if (cop.job) { if (cop.hopT > 0) cop.hopT -= dt; job(this, cop, dt); return; } // the sergeant with his hand up, spikes: chase/jobs.js
    if ((cop.thinkT = (cop.thinkT ?? Math.random() * 0.25) - dt) <= 0) { cop.thinkT = 0.25; this.think(cop); }
    if (cop.hopT > 0) cop.hopT -= dt;
    const still = P.speed() < 0.8, gun = P.wanted >= 2 || P.threatened;
    let aim = false, face = true;
    if ((cop.mode === 'arrest' || cop.mode === 'fight') && cop.d < 40 && P.feet.think(cop, dt)) { if (cop.taseT > 0) this.g.weapons.placeGun(cop, c, c.aim, true); return; } // a dive, or the stun gun: chase/onfoot.js
    switch (cop.mode) {
      case 'arrest': aim = this.arrest(cop, dt, me, still) && gun; break;
      case 'door': face = false; P.pull.brain(cop, dt); break;
      case 'fight': aim = true; this.fight(cop, dt, me); break;
      case 'search': face = false; this.searchAround(cop, dt); break;
      case 'leave': face = false; this.leave(cop, dt); break;
      case 'beat': face = false; if (cop.duty) HWX.army.duty(cop, dt); else this.walkBeat(cop, dt); break;
      default: cop.speed = damp(cop.speed, 0, 6, dt);
    }
    if (cop.gone) return; // just got back into the car: a pistol placed now would stay in the scene for ever
    if (face && cop.speed < 1.2) cop.heading = angDamp(cop.heading, Math.atan2(me.x - cop.pos.x, me.z - cop.pos.z), 8, dt);
    const sees = aim && cop.los && cop.d < 46;
    c.aimW = damp(c.aimW, sees && cop.speed < 3 ? 1 : 0, 8, dt);
    if (sees) (c.aim ||= new THREE.Vector3()).set(me.x, me.y + (p.state === 'car' ? 0.85 : p.state === 'swim' ? 0.9 : 1.15), me.z); else if (c.aimW < 0.05) c.aim = null;
    if (cop.mode === 'fight') this.shoot(cop, dt);
    this.g.weapons.placeGun(cop, c, c.aim, cop.soldier || (gun && cop.mode !== 'beat' && cop.mode !== 'leave' && cop.mode !== 'door'));
    if (cop.mode !== 'door' && (cop.speed > 0.5 || cop.mode !== 'arrest')) this.g.peds.dodge(cop, dt);
  }

  // ---------------- arrest ----------------
  arrest(cop, dt, me, still) {
    const P = this.P, p = this.g.player, inCar = p.state === 'car' && p.vehicle, off = Math.abs(cop.dy) > 2.2, high = off && !(me.y < BELOW && !cop.noWay);
    let x = me.x, z = me.z, reach = 1.5;
    if (inCar && still) { const D = P.pull.busy ? P.pull.cover(p.vehicle, _t) : p.vehicle.doorWorld(cop.rank === 1 ? -1 : 1); x = D.x; z = D.z; reach = 1; } else if (p.state === 'craft') reach = 3.4;
    const d = Math.hypot(x - cop.pos.x, z - cop.pos.z);
    if (p.state === 'swim') this.say(cop, 'water', 7); else if (high || (cop.noWay && d < 30)) this.say(cop, 'hold', 7); else if (P.surrendering) this.say(cop, 'give', 6); else if (d < 24) this.say(cop, inCar ? 'car' : p.weapon !== 'fists' ? 'gun' : 'stop');
    if (!off && d < reach + 0.35 && (still || P.surrendering) && (inCar || p.state === 'craft' || P.search.clear(cop.pos, 1.1, me, 1.1))) { cop.speed = damp(cop.speed, 0, 10, dt); P.cuffN++; return cop.rank !== 0; }
    if (cop.rank > 1 && still && d < 5) { cop.speed = damp(cop.speed, 0, 8, dt); return true; } // two are enough, the others cover them
    if (high && d < 9) { cop.speed = damp(cop.speed, 0, 8, dt); return true; }
    const fast = !still && P.feet.aim(cop, me, _t); if (fast) { x = _t.x; z = _t.z; } // cutting him off instead of all running in one line
    this.moveTo(cop, x, z, fast || (d > 8 || !still ? 5.5 : d > 3 ? 3 : 1.7), dt, me.y);
    return still && d < 9;
  }

  // ---------------- gunfight ----------------
  fight(cop, dt, me) {
    const P = this.P, sw = cop.swat;
    if (this.g.player.weapon !== 'fists') this.say(cop, 'gun', 8);
    if (!cop.los) { cop.aimT = Math.max(0, (cop.aimT || 0) - dt * 2); this.moveTo(cop, me.x, me.z, 4.6, dt, me.y); return; }
    // behind the front or back end of their own car when it stands between them and you
    if ((cop.goalT = (cop.goalT || 0) - dt) <= 0) {
      cop.goalT = 2.4 + Math.random() * 2; cop.cover = null;
      const v = cop.unit && cop.unit.v, vp = v && v.group.position;
      if (v && !v.dead && !v.stowed && !v.driver && v.T.H < 1.9 && !(cop.shyT > cop.t) && Math.abs(v.speed) < 1 && flat(vp, cop.pos) < 13 && flat(vp, me) > 6 && flat(vp, me) < 42) {
        const f = v.forward(), s = (me.x - vp.x) * f.z - (me.z - vp.z) * f.x > 0 ? -1 : 1, e = (cop.id2 ??= Math.random() < 0.5 ? 1 : -1) * (v.T.L / 2 - 0.55), w = v.T.W / 2 + 0.55;
        cop.cover = { x: vp.x + f.z * s * w + f.x * e, z: vp.z - f.x * s * w + f.z * e };
        cop.cover = this.nav.spot(cop.cover.x, cop.cover.z);
      }
      if (!cop.cover && !(cop.shyT > cop.t)) cop.cover = this.behind(cop, me);
      if (!cop.cover) { const a = Math.atan2(cop.pos.x - me.x, cop.pos.z - me.z) + (Math.random() - 0.5) * 0.7 + (cop.role2 === 'left' ? 0.55 : cop.role2 === 'right' ? -0.55 : 0), r = clamp(cop.d, sw ? 9 : 12, sw ? 20 : 26); cop.cover = this.nav.spot(me.x + Math.sin(a) * r, me.z + Math.cos(a) * r); }
    }
    const k = cop.cover, d = k ? Math.hypot(k.x - cop.pos.x, k.z - cop.pos.z) : 0;
    if (d > 0.7) this.moveTo(cop, k.x, k.z, cop.d < 7 ? 3.4 : d > 5 && !cop.token ? 4.4 : 2.1, dt); else cop.speed = damp(cop.speed, 0, 8, dt);
  }
  // the far side of a parked car between him and you
  behind(cop, me) {
    let b = null, bd = 11; for (const v of this.g.vehicles.list) { if (v.stowed || v.dead || v.driver || v.T.H > 1.95 || Math.abs(v.speed || 0) > 0.4 || (v.ai && v.ai.path)) continue; const o = v.group.position, d = flat(o, cop.pos), m = flat(o, me); if (d > bd || m < 6 || m > 34 || m > cop.d + 2) continue; if (this.P.cops.some((c) => c !== cop && c.coverV === v)) continue; bd = d; b = v; }
    cop.coverV = b; if (!b) return null; const o = b.group.position, dx = o.x - me.x, dz = o.z - me.z, l = Math.hypot(dx, dz) || 1, r = b.T.W / 2 + 0.75 + (b.T.L - b.T.W) * 0.5 * Math.abs((dx * b.forward().x + dz * b.forward().z) / l); return this.nav.spot(o.x + (dx / l) * r, o.z + (dz / l) * r);
  }
  shoot(cop, dt) {
    const P = this.P, g = this.g, p = g.player, c = cop.c, W = g.weapons;
    if (!cop.los || !c.aim) return;
    if (P.pull.hold) { cop.fireT = Math.max(cop.fireT, 0.5); return; } // one of them is at the car: the others aim and wait
    cop.aimT = (cop.aimT || 0) + dt * (cop.speed > 1 ? 0.4 : 1); cop.fireT -= dt;
    if (!cop.token || cop.fireT > 0 || c.aimW < 0.8) return;
    const hand = c.bones.rhand.getWorldPosition(_h), dir = _d.copy(c.aim).sub(hand), l = dir.length() || 1; dir.divideScalar(l);
    const muzzle = _m.copy(hand).addScaledVector(dir, 0.28);
    _c.set(cop.pos.x, cop.pos.y + 1.35, cop.pos.z); const ax = muzzle.x - _c.x, ay = muzzle.y - _c.y, az = muzzle.z - _c.z, al = Math.hypot(ax, ay, az) || 1;
    if (g.physics.ray(_c.x, _c.y, _c.z, ax / al, ay / al, az / al, al, GROUPS.STATIC) || g.physics.ray(muzzle.x, muzzle.y, muzzle.z, dir.x, dir.y, dir.z, l - 0.6, GROUPS.STATIC)) { cop.fireT = 0.3; cop.goalT = 0; this.stat.held++; return; }
    // nor into a car or truck that stands in between: look for another place, away from the own car
    if (g.physics.ray(muzzle.x, muzzle.y, muzzle.z, dir.x, dir.y, dir.z, l - 0.6, GROUPS.CAR, undefined, p.vehicle ? p.vehicle.body : undefined)) { cop.fireT = 0.3; cop.goalT = 0; cop.shyT = cop.t + 8; this.stat.held++; return; }
    const ph = W.rayPeds(muzzle, dir, l, cop); // never through a passer-by or another officer
    if (ph) { cop.fireT = 0.4; cop.goalT = Math.min(cop.goalT, 0.3); this.stat.held++; return; }
    // the first shots go wide and get better the longer they have you in view; moving targets are hard to hit
    const sp = P.speed(), over = P.hurtNow > P.response.hurt ? 0.1 : 0;
    const spread = lerp(0.17, cop.swat ? 0.022 : 0.03, smooth(0, 4.5, cop.aimT)) + cop.d * 0.0006 + Math.min(sp, 30) * 0.0045 + over + (g.sky.night > 0.5 ? 0.01 : 0);
    const r = W.fire(cop, muzzle.clone(), c.aim.clone(), { damage: (cop.soldier ? 8 : cop.swat ? 7 : 6) * HARD[P.wanted], spread: spread * (cop.soldier ? 0.8 : 1) }); this.stat.shots++;
    const V = p.state === 'car' && p.vehicle;
    if (V && r.what === 'world' && r.point.distanceTo(V.group.position) < V.T.L / 2 + 0.5 && Math.random() < 0.14) p.damage(4 * HARD[P.wanted], cop, null, 'gun');
    cop.burst = cop.soldier ? ((cop.burst || 0) + 1) % 4 : cop.swat ? ((cop.burst || 0) + 1) % 3 : 0;
    cop.fireT = cop.burst ? (cop.soldier ? 0.1 : 0.14) : (cop.swat ? 1.7 : 1) + Math.random() * 0.7;
  }

  // ---------------- looking for you, going back to the car, walking the beat ----------------
  searchAround(cop, dt) {
    const P = this.P, G = P.lastKnown, key = P.search.key;
    // first to the very place where you were last seen, then all around it
    if (cop.key !== key) { cop.key = key; cop.first = flat(G, cop.pos) < 380 ? 1 : 0; cop.goalT = 90; cop.left0 = 99; cop.gx = G.x; cop.gz = G.z; if (cop.door === -1) { const a = Math.atan2(cop.pos.x - G.x, cop.pos.z - G.z); cop.gx += Math.sin(a) * 3; cop.gz += Math.cos(a) * 3; } }
    if (cop.peek && peek(this, cop, dt)) return;
    if ((cop.goalT = (cop.goalT || 0) - dt) <= 0 || cop.left0 < 1.2 || (cop.first && cop.noWay)) {
      if (!cop.first && Math.random() < 0.65 && (cop.peek = peekAt(this, cop))) return;
      const r = 5 + Math.random() * 17, a = Math.random() * 6.28, bx = flat(G, cop.pos) < 45 ? G.x : cop.pos.x, bz = flat(G, cop.pos) < 45 ? G.z : cop.pos.z;
      if (cop.first && flat(G, cop.pos) < 25) P.search.there = true; // they have looked, and you are not there
      cop.first = 0; cop.gx = bx + Math.sin(a) * r; cop.gz = bz + Math.cos(a) * r; cop.goalT = 5 + Math.random() * 3; cop.left0 = 99;
      if (Math.random() < 0.3) this.say(cop, 'search', 9);
    }
    cop.left0 = this.moveTo(cop, cop.gx, cop.gz, cop.first && cop.d > 60 ? 5.4 : (cop.lostT || 0) < 4 ? 4.4 : 2.7, dt, Math.hypot(G.x - cop.gx, G.z - cop.gz) < 30 ? G.y : 0);
  }
  leave(cop, dt) {
    const u = cop.unit, v = u && u.v;
    if (!v || v.dead || v.stowed || v.driver || !this.P.units.includes(u) || flat(v.group.position, cop.pos) > 80) { cop.unit = null; this.walkBeat(cop, dt); return; }
    const D = v.doorWorld(cop.door || 1), left = this.moveTo(cop, D.x, D.z, this.P.wanted ? 5.6 : 2, dt); cop.boardT = (cop.boardT || 0) + dt;
    if (left < 2.2 && !cop.dooring) { cop.dooring = 1; v.door(cop.door || 1, 1.3); }
    if (left < 1.1 || (cop.boardT > 7 && !this.P.inView(cop.pos)) || cop.boardT > 14) this.aboard(cop);
  }
  // back in the car: the unit can drive again as soon as everybody who can is in
  aboard(cop, lost) {
    const P = this.P, u = cop.unit; this.stat.boarded++;
    cop.onRemove && (cop.gone = 1); this.g.peds.removePed(cop);
    if (!u || lost === undefined && !P.units.includes(u)) return;
    u.aboard = (u.aboard || 0) + 1;
    if (!P.cops.some((c) => c.unit === u && c.alive)) { u.crew = u.aboard; u.aboard = 0; u.deployed = false; u.stucks = 0; u.stuckT = 0; u.progT = 0; u.bestD = Infinity; u.v.crew = []; }
  }
  walkBeat(cop, dt) {
    const sys = this.g.peds;
    if (!cop.ring) { cop.want = 1.25; sys.assignNearestRing(cop); if (cop.line) { cop.ring = null; cop.steer(dt, cop.line.x, cop.pos.z + cop.line.dir * 5, 1.2, 5); return; } if (!cop.ring) return; }
    if ((cop.restT = (cop.restT ?? 6 + Math.random() * 20) - dt) < 0) { cop.speed = damp(cop.speed, 0, 5, dt); if (cop.restT < -6) cop.restT = 12 + Math.random() * 25; return; }
    const t = cop.ringCorner(cop.ring.ci); if (cop.steer(dt, t.x, t.z, 1.25, 5) < 0.4) cop.ring.ci = (cop.ring.ci + cop.ring.dir + 4) % 4;
  }
}
