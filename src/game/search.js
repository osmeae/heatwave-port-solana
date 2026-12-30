import * as THREE from 'three';
import { HWX } from '../core/hooks.js';
import { GROUPS } from '../world/physics.js';
import { clamp } from '../core/utils.js';
import { Hiding } from './chase/hiding.js';

// What the police know. They act on what somebody sees right now, or else on the last place, direction and description they
// have. Out of sight, a search area grows around that place and the stars go one by one.
export const STEP = [0, 20, 20, 25, 27, 34]; // seconds out of sight until this star goes (20 s for one star, two minutes for five)
const FAR = [1, 1, 1, 1.05, 1.2, 1.5]; // how much further they see: more eyes, field glasses, at five stars the army's heat cameras
const KEEP = 1.8;                            // seconds without a clear view before they have lost you
const _d = new THREE.Vector3();
const flat = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

export class Search {
  constructor(police) {
    this.P = police; this.g = police.g; this.who = null; this.dir = new THREE.Vector3(); this.hide = 0; this.recog = 0;
    this.lookT = 0; this.lostT = 0; this.key = 0; this.there = false; this.nearT = 0; this.E = []; this.pool = []; this.n = 0; this.hiding = new Hiding(police);
  }
  get hidden() { return this.hiding.kind; }
  reset() { this.hiding.reset(); this.who = null; this.dir.set(0, 0, 0); this.hide = this.recog = this.lostT = 0; this.key++; }

  // ---------------- who can see at all ----------------
  put(pos, yaw, up, range, kind, ref) {
    const e = this.pool[this.n] || (this.pool[this.n] = {}); this.n++;
    e.pos = pos; e.yaw = yaw; e.up = up; e.range = range * FAR[this.P.wanted]; e.kind = kind; e.ref = ref; this.E.push(e);
  }
  eyes() {
    const P = this.P; this.E.length = 0; this.n = 0;
    for (const u of P.units) if (!u.deployed && !u.empty && !u.v.dead && !u.v.stowed && !u.v.driver) this.put(u.v.group.position, u.v.yaw(), 1.15, 120, 'car', u);
    for (const c of P.cops) if (c.alive && c.state !== 'down') this.put(c.pos, c.heading, 1.6, 85, 'cop', c);
    if (P.sea && P.sea.L.length) P.sea.eyes((...a) => this.put(...a));
    if (P.patrol) for (const c of P.patrol.cars) if (!c.v.dead && !c.v.stowed) this.put(c.v.group.position, c.v.yaw(), 1.15, 100, 'patrol', c);
    if (P.heli && P.heli.on && !P.heli.left) this.put(P.heli.pos, 0, -1, 150, 'heli', P.heli);
    return this.E;
  }
  // darkness hides, headlights give away
  light() {
    const n = clamp(this.g.sky.night || 0, 0, 1) * (this.P.wanted > 4 ? 0.35 : 1), p = this.g.player;
    return 1 - 0.45 * n + (n > 0.3 && p.state === 'car' && p.vehicle && Math.abs(p.vehicle.speed) > 2 ? 0.2 : 0);
  }
  clear(a, upA, b, upB) {
    const x = b.x - a.x, y = b.y + upB - a.y - upA, z = b.z - a.z, d = Math.hypot(x, y, z);
    return d < 1 || !this.g.physics.ray(a.x, a.y + upA, a.z, x / d, y / d, z / d, d - 0.6, GROUPS.STATIC);
  }
  // wide: they are already watching you, so they turn their heads after you
  canSee(e, wide) {
    if (e.kind === 'heli') return !!e.ref.spot;
    const me = this.P.body(), p = this.g.player, dx = me.x - e.pos.x, dz = me.z - e.pos.z, h = Math.hypot(dx, dz), d = Math.hypot(h, me.y - e.pos.y);
    if (d > e.range * this.light() * (wide ? 1.2 : 1)) return false;
    if (p.state === 'swim' && HWX.swim && HWX.swim.dep > 0.45 && d > 5) return false; // under water
    if (h > (e.kind === 'patrol' ? 32 : e.kind === 'car' ? 14 : 7) && (dx * Math.sin(e.yaw) + dz * Math.cos(e.yaw)) / h < (wide ? -0.35 : 0.3)) return false;
    return this.clear(e.pos, e.up, me, p.state === 'swim' ? 0.9 : p.state === 'car' ? 0.95 : 1.2);
  }

  // ---------------- what they know ----------------
  sight() { // they have eyes on you
    const P = this.P;
    P.seen = true; P.searchT = 0; this.lostT = 0; this.hide = 0; this.recog = 0;
    P.lastKnown.copy(P.body()); P.pace(this.dir); this.who = P.law.suspect();
  }
  told(pos, who, vel) { // a caller or a tip
    const P = this.P; if (P.seen && P.wanted) return;
    P.lastKnown.copy(pos); if (vel) this.dir.copy(vel); else this.dir.set(0, 0, 0);
    if (who) this.who = who;
    P.searchT = 0; this.hide = 0; this.key++; this.there = false; this.nearT = 0;
  }
  lose() { const P = this.P; P.seen = false; P.searchT = 0; this.hide = 0; this.recog = 0; this.lostT = 0; this.key++; this.there = false; this.nearT = 0; }

  // how well you still fit the description (1 = exactly the person or car they look for)
  match() {
    const w = this.who, s = this.P.law.suspect();
    if (!w) return 0.4;
    if (s.craft) return w.craft === s.craft ? 1 : 0.35;
    if (s.car) return !w.car ? 0.15 : s.car.type === w.car.type && s.car.col === w.car.col ? 1 : s.car.type === w.car.type ? 0.35 : 0.12;
    return s.look !== w.look ? 0.2 : w.car || w.craft ? 0.7 : 1;
  }
  // they come across the car you left behind: now they know that you are on foot, or in another one
  found() {
    const P = this.P, w = this.who, p = this.g.player, v = P.after.R && P.after.R.left; if (!w || !w.car || !v || v.stowed || v.dead || v === p.vehicle) return; const o = v.group.position;
    for (const e of this.E) if (e.kind !== 'heli' && flat(e.pos, o) < 22 && this.clear(e.pos, e.up, o, 1)) { P.after.R.left = null; const s = P.law.suspect(); this.who = { ...s, car: null }; HWX.chase.say(`We have the ${w.car.txt}. It is empty! They are on foot, or in another car.`, 0, 2); if (flat(P.body(), o) < 260) { P.lastKnown.copy(o); this.dir.set(0, 0, 0); this.key++; } return; }
  }
  inside() { const I = HWX.interiors; return !!(I && I.zone); }

  // how fast one observer recognises you, per second
  rate(e, me) {
    const p = this.g.player, d = Math.hypot(e.pos.x - me.x, e.pos.y - me.y, e.pos.z - me.z), m = this.match();
    if (m < 0.2 && d > 32) return 0; // the wrong car, too far away to see the face
    const sp = this.P.speed(), calm = p.state === 'car' ? (sp < 0.5 ? 0.6 : sp > 20 ? 1.5 : 1) : sp > 5 ? 1.4 : sp < 2 ? 0.75 : 1;
    return (e.kind === 'heli' ? 1.5 : 1.4 * clamp(1.15 - d / (e.range * this.light()), 0.12, 1)) * m * calm * (d < 8 ? 2.5 : 1) * (d < 4.5 ? 1 : this.hiding.k); // (among parked cars, in the traffic, in a crowd: chase/hiding.js)
  }

  look(h) {
    const P = this.P, me = P.body(); let clear = false, best = 0, near = 1e9;
    for (const e of this.eyes()) {
      const s = this.canSee(e, P.seen || this.recog > 0.3);
      if (e.kind === 'cop') e.ref.los = s; else if (e.kind !== 'heli') e.ref.sees = s;
      if (!s) continue;
      clear = true;
      if (!P.seen) { best = Math.max(best, this.rate(e, me)); near = Math.min(near, flat(e.pos, me)); }
    }
    if (P.seen) {
      if (HWX.army && HWX.army.radarOn && HWX.army.radarOn()) clear = true;
      if (clear) { this.lostT = 0; P.lastKnown.copy(me); P.pace(this.dir); this.who = P.law.suspect(); }
      else if ((this.lostT += h) > KEEP) this.lose();
      return;
    }
    // one parked car among many, one car in the traffic, one head in the crowd: from a distance it stays a vague feeling
    if (best > 0 && near > this.hiding.close) this.recog = this.recog > 0.2 ? Math.max(0.2, this.recog - 0.3 * h) : Math.min(0.2, this.recog + best * h);
    else this.recog = best > 0 ? this.recog + best * h : Math.max(0, this.recog - 0.35 * h);
    if (this.recog >= 1) this.sight();
  }

  // ---------------- losing them ----------------
  tick(dt) {
    const P = this.P; this.hiding.tick(dt); if (P.wanted && !P.seen) this.found();
    if (!P.wanted) { P.seen = false; this.recog = this.hide = 0; return; }
    if ((this.lookT -= dt) <= 0) { this.lookT = 0.2; this.look(0.2); }
    if (P.seen) return;
    P.searchT += dt;
    // they are there when somebody has looked at the place itself; a car waiting outside for long counts as well
    if (!this.there) { let near = false; for (const e of this.E) { const d = flat(e.pos, P.lastKnown); if (d < 55) near = true; if (e.kind === 'heli' ? d < 60 : d < 28 && this.clear(e.pos, e.up, P.lastKnown, 1)) { this.there = true; break; } } if (near && (this.nearT += dt) > 22) this.there = true; }
    this.hide += dt * this.hideRate();
    if (this.hide >= STEP[P.wanted]) { this.hide = 0; P.drop(); }
  }
  // another car, other clothes, a roof over your head or being far from the search area all help; being stared at stops the clock
  // waiting at the scene until the first car turns up is not getting away
  get waiting() { const P = this.P; return !this.there && P.searchT < (P.cops.some((c) => c.alive && c.first) ? 120 : P.units.some((u) => u.first && !u.v.dead) ? 75 : 40) && flat(P.body(), P.lastKnown) < 40; }
  hideRate() {
    const P = this.P;
    if (this.recog > 0.25 || this.waiting) return 0;
    let r = 1;
    if (flat(this.P.body(), this.P.lastKnown) > this.radius() * 1.05) r *= 1.35;
    if (this.match() < 0.5) r *= 1.6;
    if (P.chief.phase === 'open' && P.wanted > 1) r *= 0.5; // nobody has even found him yet: that is no escape
    if (this.inside()) r *= 1.4;
    if (this.hidden) r *= 1.25;
    return Math.min(r, 2.2) * P.chief.ease; // (worn down by what you did to them: chase/commander.js)
  }
  get left() { return Math.max(0, (STEP[this.P.wanted] - this.hide) / (this.hideRate() || 1)); }
  radius() {
    const P = this.P, max = 66 + 26 * P.wanted;
    return P.seen ? max : Math.min(max, 26 + (this.who && (this.who.car || this.who.craft) ? 10 : 4.5) * P.searchT);
  }
  // 1 right after they lost you, thinning out towards 0 as they give up
  heatOf() { const w = this.P.wanted; let all = 0, gone = this.hide; for (let i = 1; i <= w; i++) all += STEP[i]; return clamp(1 - gone / (all || 1), 0, 1); }

  // where should this patrol look next? First the last known place, then spread out over the area, mostly the way you were heading
  goal(u) {
    const P = this.P, o = u.v.group.position, t = P.law.t;
    if (u.goal && u.goalK === this.key && t < u.goalT && (u.first ? u.footK !== this.key && (u.parkT || 0) < 4 && flat(u.goal, o) > (u.walk ? 9 : 15) : flat(u.goal, o) > 15)) return u.goal;
    u.goal ||= new THREE.Vector3();
    const news = u.goalK !== this.key; u.first = 0;
    u.goalK = this.key; u.goalT = t + 14 + Math.random() * 6;
    if (news && P.units.filter((q) => q !== u && q.first && q.goalK === this.key && !q.v.dead).length < 2) { u.first = 1; u.walk = !(this.who && (this.who.craft || (this.who.car && P.ways.stop(P.lastKnown).d < 11))); u.goalT = t + 75; return u.goal.copy(P.lastKnown); } // a car on the road is looked for by car, everybody else on foot
    const R = this.radius() * 1.1, ahead = Math.min(6 + P.searchT, 14) * 0.6;
    _d.copy(P.lastKnown).addScaledVector(this.dir, ahead);
    let best = null, bs = -1e9;
    for (const n of this.g.traffic.nodes) {
      const a = flat(n, P.lastKnown); if (a > Math.max(R, 95)) continue;
      let s = Math.random() * 1.2 - flat(n, _d) / (R + 40);
      for (const q of P.units) if (q !== u && q.goal) s -= Math.max(0, 1 - flat(q.goal, n) / 90);
      if (flat(n, o) < 20) s -= 1;
      if (s > bs) { bs = s; best = n; }
    }
    return best ? u.goal.set(best.x, 0, best.z) : u.goal.copy(P.lastKnown);
  }
}
