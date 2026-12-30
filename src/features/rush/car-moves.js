// What the player's car is doing, told from its real movement: near misses, slides, jumps ... One look per frame, no garbage, no rays.
// C = the chain (chain.js). Every rule says what must NOT count, because a wrong "NEAR MISS" spoils all the right ones.
import { HWX } from '../../core/hooks.js';

const FAST = 14, wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a)), hyp = Math.hypot;
const now = { x: 0, z: 0, fx: 0, fz: 1, vx: 0, vz: 0, sp: 0 };

export class CarMoves {
  constructor(chain) { this.C = chain; this.pass = new Map(); this.rest = new WeakMap(); this.bump = new WeakMap(); this.foes = new Map(); this.reset(); }
  reset() { this.car = null; this.pass.clear(); this.t = 0; this.off = 0; this.air = 0; this.side = { l: -9, r: -9 }; this.turn = null; this.ring = 0; this.wrongT = 0; this.wrong = false; this.tilt = 0; this.wheels2 = 0; }

  step(v, dt) {
    if (v !== this.car) { this.reset(); this.car = v; this.yaw = v.yaw(); this.settle = 0.3; }
    this.t += dt; const lv = v.body.linvel(), f = v.forward(), l = hyp(f.x, f.z) || 1, n = now, p = v.group.position;
    n.x = p.x; n.z = p.z; n.fx = f.x / l; n.fz = f.z / l; n.vx = lv.x; n.vz = lv.z; n.sp = hyp(lv.x, lv.z); const yaw = Math.atan2(n.fx, n.fz), dy = wrap(yaw - this.yaw); this.yaw = yaw;
    if (this.settle > 0) { this.settle -= dt; return; } // just got in, or just put somewhere
    if (v.dead || v.T.tank) return;
    if (v.contactT > 0 && v.contactWith) this.touched(v.contactWith, 0);
    this.slide(v, dt, dy); this.jump(v, dt, f, dy); if (v.grounded) { this.flatOut(v, dt); this.wrongSide(v, dt); this.lean(v, dt); this.around(v, dt, dy); } if (n.sp > FAST) this.near(v, dt); this.tidy();
  }

  // sideways with grip lost: the nose points well away from where the car goes
  slide(v, dt, dy) {
    const n = now, fs = n.vx * n.fx + n.vz * n.fz, lat = n.vx * n.fz - n.vz * n.fx, beta = Math.atan2(Math.abs(lat), Math.max(fs, 0.01));
    if (v.grounded && fs > 7.5 && beta > 0.3 && beta < 1.9) {
      this.off = 0; this.C.hold('drift', 'DRIFT', 6 + n.sp * beta * 1.5, dt, 0.7, 320); this.ring = this.ring * dy >= 0 ? this.ring + dy : dy; // once round in one slide: a doughnut
      if (Math.abs(this.ring) > 6.2) { this.ring = 0; this.C.hit('donut', 'DOUGHNUT', 45); }
    } else { this.ring = 0; if (this.C.live.has('drift') && beta > 2.2 && n.sp > 4) this.C.drop('drift'); } // swung right round: no drift any more
  }

  // all four wheels off the ground, and down again on them
  jump(v, dt, f, dy) {
    const y = v.group.position.y;
    if (!v.grounded) {
      if (!this.air) { this.y0 = this.yTop = y; this.roll = this.flip = this.spin = 0; this.v0 = now.sp; } this.air += dt; this.yTop = Math.max(this.yTop, y); const a = v.body.angvel(), s = v.worldDir(1, 0, 0);
      this.roll += (a.x * f.x + a.y * f.y + a.z * f.z) * dt; this.flip += (a.x * s.x + a.y * s.y + a.z * s.z) * dt; this.spin += dy; return;
    }
    if (!this.air) return; const t = this.air, high = Math.max(0, this.yTop - Math.min(this.y0, y)); this.air = 0;
    if (t < 0.62 || this.v0 < 6 || v.worldDir(0, 1, 0).y < 0.6 || (v.hwW && v.hwW.s > 0.2)) return; // a kerb, a wall, a landing on the roof or in the sea
    const turns = (x) => Math.floor((Math.abs(x) + 1) / 6.283); this.C.hit('air', t > 1.7 ? 'HUGE AIR' : 'BIG AIR', Math.min(230, 12 + t * 48 + high * 5)); this.landed = t;
    if (turns(this.roll)) this.C.hit('roll', 'BARREL ROLL', 160); if (turns(this.flip)) this.C.hit('flip', 'SOMERSAULT', 200); if (turns(this.spin)) this.C.hit('spin', 'FULL SPIN', 110);
  }

  flatOut(v, dt) { if (now.sp > 44) this.C.hold('speed', 'FLAT OUT', 8 + (now.sp - 44) * 0.9, dt, 2.2, 200); }

  // in a lane that belongs to the others
  wrongSide(v, dt) {
    const n = now; if ((this.wrongT -= dt) <= 0) {
      this.wrongT = 0.16; this.wrong = false; const T = HWX.g.traffic; if (n.sp > FAST && T && T.lanes) {
        let own = 1e9, other = 1e9; for (const l of T.lanes) { const s = (n.x - l.ax) * l.ux + (n.z - l.az) * l.uz; if (s < 4 || s > l.len - 4) continue; const d = Math.abs((n.x - l.ax) * l.uz - (n.z - l.az) * l.ux); if (d > 3) continue; const k = (n.vx * l.ux + n.vz * l.uz) / n.sp; if (k > 0.8) own = Math.min(own, d); else if (k < -0.8) other = Math.min(other, d); }
        this.wrong = other < 1.9 && other < own; // (between two lanes the nearer one counts; junctions belong to nobody)
      }
    }
    if (this.wrong) this.C.hold('wrong', 'WRONG SIDE', 7 + n.sp * 0.45, dt, 1.3, 220);
  }

  // two wheels on one side in the air, or driving on something as steep as a roof
  lean(v, dt) {
    const S = v.dyn, up = v.worldDir(0, 1, 0).y, L = S.touch[0] || S.touch[2], R = S.touch[1] || S.touch[3], sp = now.sp;
    this.wheels2 = sp > 8 && !!L !== !!R && up > 0.35 && up < 0.985 ? this.wheels2 + dt : 0; if (this.wheels2 > 0.45) this.C.hold('two', 'TWO WHEELS', 55, dt, 0, 240);
    this.tilt = sp > 9 && L && R && up < 0.76 ? this.tilt + dt : 0; if (this.tilt > 0.3) this.C.hold('wall', 'WALL RIDE', 60, dt, 0, 260);
  }

  // half round on the handbrake and away again, or half round out of reverse
  around(v, dt, dy) {
    const n = now, fs = n.vx * n.fx + n.vz * n.fz, T = this.turn;
    if (!T) { if (v.handbrake && Math.abs(fs) > 9 && Math.abs(dy) < 0.12) this.turn = { t: 0, a: 0, dx: n.vx / n.sp, dz: n.vz / n.sp, back: fs < 0 }; else if (fs < -8 && Math.abs(v.steer) > 0.5) this.turn = { t: 0, a: 0, dx: n.vx / n.sp, dz: n.vz / n.sp, back: true }; return; }
    T.t += dt; T.a += dy; if (T.t > 3.4 || (T.t > 1 && Math.abs(T.a) < 0.7)) { this.turn = null; return; }
    const straight = n.sp > 3.5 && fs / n.sp > 0.8, way = (n.vx * T.dx + n.vz * T.dz) / (n.sp || 1);
    if (Math.abs(T.a) > 2.5 && straight && (T.back ? way > 0.5 : way < -0.3)) { this.turn = null; this.C.hit(T.back ? 'jturn' : 'hbturn', T.back ? 'J-TURN' : 'HANDBRAKE TURN', T.back ? 75 : 50); }
  }

  // Past another vehicle with less than about a metre between the two, much faster than it. Parked cars never count: a row of them would fill the screen.
  near(v) {
    const n = now, rx = -n.fz, rz = n.fx, W = v.T.W / 2, L = v.T.L / 2;
    for (const o of HWX.g.vehicles.list) {
      if (o === v || o.stowed || o.dead || o.parked) continue; const q = o.group.position, dx = q.x - n.x, dz = q.z - n.z; if (dx * dx + dz * dz > 110 || Math.abs(q.y - v.group.position.y) > 2.2) continue;
      const k = o.kinematic ? o.kinVel : o.body.linvel(), ox = k ? k.x : 0, oz = k ? k.z : 0; if (!o.ai && !o.police && !o.hwL && hyp(ox, oz) < 1) continue; // left standing by somebody
      const e = o.forward(), par = Math.abs(e.x * n.fx + e.z * n.fz), across = 1 - par, lon = dx * n.fx + dz * n.fz, la = dx * rx + dz * rz, gap = Math.abs(la) - W - (o.T.W / 2) * par - (o.T.L / 2) * across, beside = Math.abs(lon) < L + (o.T.L / 2) * par + (o.T.W / 2) * across, rel = hyp(n.vx - ox, n.vz - oz); let m = this.pass.get(o);
      if (beside && gap > -0.05 && gap < 1.2 && rel > 9) { if (m) { m.gap = Math.min(m.gap, gap); m.t = this.t; } else this.pass.set(o, { gap, t: this.t, rel, right: la > 0, head: ox * n.fx + oz * n.fz < -3, cross: par < 0.5 }); }
      else if (m && !beside) { this.pass.delete(o); if (this.t - (this.bump.get(o) ?? -99) < 1.2 || this.t - (this.rest.get(o) ?? -99) < 6) continue; this.rest.set(o, this.t); this.missed(o, m); }
    }
  }
  missed(o, m) {
    const P = 15 + (1.2 - Math.max(0, m.gap)) * 17 + Math.min(16, m.rel * 0.35), S = this.side, me = m.right ? 'r' : 'l', other = m.right ? 'l' : 'r', between = this.t - S[other] < 0.45; S[me] = this.t;
    if (between) { S.l = S.r = -9; return void this.C.hit('squeeze', 'THREADED', 85); }
    if (o.isPolice || o.police) return void this.C.hit('cop', 'COP DODGE', P * 1.4); if (m.head) return void this.C.hit('head', 'HEAD-ON', P * 1.7); this.C.hit('near', m.gap < 0.4 ? 'PAINT SWAP' : m.cross ? 'CROSSFIRE' : 'NEAR MISS', P);
  }
  tidy() { for (const [o, m] of this.pass) if (this.t - m.t > 1.5 || o.stowed) this.pass.delete(o); }

  // ---------- pursuers put out of the race ----------
  // Whoever touched the player's car in the last seconds and then ends on its roof, in flames or in a wall is his work.
  touched(o, hard) { this.bump.set(o, this.t); if (o && (o.isPolice || o.police || o.hwFoe) && !o.dead) this.foes.set(o, { t: this.t, hard }); }
  wrecked(o) { if (this.foes.delete(o)) this.C.hit('takedown', 'TAKEDOWN', 95); }
  watch() { for (const [o, m] of this.foes) { if (this.t - m.t > 5 || o.stowed) this.foes.delete(o); else if (o.dead || o.health <= 1 || (o.group.quaternion && 1 - 2 * (o.group.quaternion.x ** 2 + o.group.quaternion.z ** 2) < 0.25)) this.wrecked(o); } }
}
