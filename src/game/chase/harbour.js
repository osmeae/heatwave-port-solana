// The harbour patrol. Whoever flees in a boat (or swims far out) is not alone any more: from two stars on boats that are out there anyway get a blue light and come after you, one
// behind you, one across your bow. They belong to the boats of features/boats.js: here is only somebody else at the wheel (`auto.steer`).
import { HWX } from '../../core/hooks.js';
import { clamp, damp, angWrap } from '../../core/utils.js';
import { pick } from './crew.js';

const rnd = Math.random, NAME = 'Sergeant Moss';
const SAY = { join: ['Harbour patrol. I get seasick, so make this quick.', 'Harbour patrol. Yes, we have boats. Two.', 'Moss here. The sea is ours. Mostly.'], cut: ['Across their bow! Hold on to your hat!', 'I will cut them off. I hate waves.'], sunk: ['We are… swimming now. All of us.', 'The boat is gone. My sandwich was in it.'], lost: ['Gone. I will be sick now.', 'They are over the horizon. Good.'] };

export class Harbour {
  constructor(police) { this.P = police; this.g = police.g; this.L = []; this.t = 0; this.stat = { came: 0, sunk: 0, rams: 0 }; }
  get sea() { const p = this.g.player; return (p.state === 'craft' && p.craft && p.craft.isBoat) || (p.state === 'swim' && p.renderPos.x > 620); }
  boats() { return (HWX.boat && HWX.boat.sys && HWX.boat.sys.boats) || []; }
  eyes(put) { for (const q of this.L) if (!q.b.sunk) put(q.at, q.b.yaw, 1.6, 150, 'car', q); } // (search.js: they see like a car)

  tick(dt) {
    const P = this.P; for (const q of [...this.L]) this.keep(q, dt); if ((this.t -= dt) > 0) return; this.t = 2; const want = P.wanted >= 2 && this.sea ? (P.wanted > 3 && !P.lean ? 2 : 1) : 0;
    if (!want) { for (const q of [...this.L]) if (!P.wanted || !this.sea) q.home = 1; return; } if (this.L.length >= want || P.searchT > 25) return; const me = P.body(); let b = null, bd = 1e9; // a boat of a kind that can keep up, that nobody sees, not one with a person in it that the player knows
    for (const o of this.boats()) { if (o.driver || o.sunk || o.army || o.mine || o.auto?.cop || !/run|rib|race/.test(o.kind)) continue; const d = Math.hypot(o.x - me.x, o.z - me.z); if (d < 60 || (d < 260 && P.g.traffic.hwSeen(o.x, o.z, 1.2))) continue; const e = d - (o.kind === 'race' && P.speed() > 27 ? 5000 : 0); if (e < bd) { bd = e; b = o; } } if (!b) return; bd = Math.hypot(b.x - me.x, b.z - me.z); // (after a racer only a racer has a chance)
    const q = { b, was: b.auto, slot: { x: b.x, z: b.z, yaw: b.yaw }, at: P.body().clone(), side: this.L.length ? 1 : 0, t: 0, cut: 0, cd: 5 };
    if (bd > (P.g.traffic.hwSeen(b.x, b.z, 1.2) ? 420 : 150)) { const p = this.spot(me); if (p) { b.x = b.px = p.x; b.z = b.pz = p.z; b.yaw = b.pyaw = Math.atan2(me.x - p.x, me.z - p.z); b.vx = Math.sin(b.yaw) * 22; b.vz = Math.cos(b.yaw) * 22; } } // too far to come in time: it comes from the horizon
    b.moored = false; b.auto = { way: [[me.x, me.z]], i: 0, power: 0.95, cop: q, steer: (o, h) => this.drive(q, h) }; this.L.push(q); this.stat.came++; if (!this.said) { this.said = 1; HWX.chase.voice(NAME, pick(SAY.join), 1, 2); }
  }
  // ahead of him to one side: two boats that meet head-on pass each other and that was it
  spot(me) { const W = HWX.water, v = this.P.pace(this.v ||= me.clone()), a0 = Math.atan2(v.x, v.z); for (let i = 0; i < 16; i++) { const a = a0 + (i % 2 ? 1 : -1) * (0.75 + Math.floor(i / 2) * 0.33), x = me.x + Math.sin(a) * 330, z = me.z + Math.cos(a) * 330; if (W && W.bedY && [0, 18, -18].every((k) => W.bedY(x + k, z) < W.seaY - 2.2 && W.bedY(x, z + k) < W.seaY - 2.2)) return { x, z }; } return null; }
  drive(q, h) {
    const b = q.b, P = this.P, me = P.body(), v = P.pace(this.w ||= me.clone()), sp = Math.hypot(v.x, v.z), d = Math.hypot(me.x - b.x, me.z - b.z); q.cd -= h; let x, z, pw = 1;
    if (q.home || !P.wanted) { x = q.slot.x; z = q.slot.z; pw = 0.6; } else if (!P.seen) { q.go = (q.go || 0) - h; if (q.go <= 0) { q.go = 9; const a = rnd() * 6.28, r = 40 + rnd() * P.searchRadius(); q.gx = P.lastKnown.x + Math.sin(a) * r; q.gz = P.lastKnown.z + Math.cos(a) * r; } x = q.gx; z = q.gz; pw = 0.7; }
    else if (q.cut > 0) { q.cut -= h; x = me.x + v.x * 0.9; z = me.z + v.z * 0.9; } // straight at the place where he will be
    else { const k = clamp(d / 24, 0.4, 3), s = q.side ? 1 : -1, l = sp > 3 ? 1 / sp : 0, w = d < 60 ? 9 * s : 0; x = me.x + v.x * k + v.z * l * w; z = me.z + v.z * k - v.x * l * w; if (d < 46 && q.cd <= 0) { q.cd = 9 + rnd() * 5; q.cut = 2.4; this.stat.rams++; if (rnd() < 0.4) HWX.chase.voice(NAME, pick(SAY.cut), 1, 1); } if (d < 12 && sp < 4) pw = 0.15; }
    const e = angWrap(Math.atan2(x - b.x, z - b.z) - b.yaw), fx = Math.sin(b.yaw), fz = Math.cos(b.yaw), W = HWX.water; let shore = 0; if (W && W.bedY) { const n = 12 + Math.hypot(b.vx, b.vz) * 1.3, wet = (a) => W.bedY(b.x + Math.sin(b.yaw + a) * n, b.z + Math.cos(b.yaw + a) * n) < W.seaY - 1.1; if (!wet(0)) shore = wet(0.7) ? 1 : wet(-0.7) ? -1 : 2; } // land ahead: turn away, or stop
    if (d > 45 && Math.abs(e) < 0.4 && !shore && P.seen && !q.home && Math.hypot(b.vx, b.vz) > 15) { b.vx += fx * 2.4 * h; b.vz += fz * 2.4 * h; } // (a police engine: a little more than the same boat has elsewhere)
    b.steer = damp(b.steer, clamp(shore === 2 ? 1 : shore || e * 1.9, -1, 1), 6, h); b.thr = damp(b.thr, shore === 2 ? -0.5 : pw * (Math.abs(e) > 1.1 ? 0.55 : 1) * (shore ? 0.5 : 1), 3, h);
  }
  keep(q, dt) {
    const b = q.b, P = this.P; q.t += dt; q.at.set(b.rx ?? b.x, b.y, b.rz ?? b.z); const F = this.g.fx, d = q.at.distanceTo(P.body()); if (!q.home && d < 420 && F && F.add && (q.bl = (q.bl || 0) - dt) <= 0) { q.bl = 0.13; q.red = !q.red; const s = d * 0.004; for (let i = 0; i < 2; i++) F.add.emit({ x: q.at.x + Math.cos(b.yaw) * (q.red ? 0.3 : -0.3), y: b.y + 2.1, z: q.at.z - Math.sin(b.yaw) * (q.red ? 0.3 : -0.3) }, { x: b.vx, y: 0, z: b.vz }, 0.12, 0.32 + s, 0, q.red ? [9, 0.6, 0.4, 1] : [0.6, 1.4, 11, 1], q.red ? [3, 0, 0, 0] : [0, 0.2, 4, 0], 0, 0); }
    if (b.driver || b.sunk || !b.auto || b.auto.cop !== q) { this.L.splice(this.L.indexOf(q), 1); if (b.sunk && P.wanted) { this.stat.sunk++; HWX.chase.voice(NAME, pick(SAY.sunk), 1, 2); HWX.chase.score('TAKEDOWN · HARBOUR PATROL', 80, 80); P.chief.wear += 1; if (P.after.R) P.after.R.wrecks++; } return; }
    if (d > 520 && q.t > 25 && !q.home) { q.home = 1; if (P.wanted) HWX.chase.voice(NAME, pick(SAY.lost), 0, 1); } if (q.home && d > 260 && !this.g.traffic.hwSeen(q.at.x, q.at.z, 2)) { b.auto = q.was || null; if (!q.was) { b.moored = true; b.thr = b.steer = 0; } b.x = b.px = q.slot.x; b.z = b.pz = q.slot.z; b.yaw = b.pyaw = q.slot.yaw; b.vx = b.vz = 0; this.L.splice(this.L.indexOf(q), 1); this.said = 0; }
  }
}
