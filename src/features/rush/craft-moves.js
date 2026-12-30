// Daring moves in the air, on the water, under the parachute and on foot. Rays are few and spread over the frames.
import { HWX } from '../../core/hooks.js';
import { GROUPS } from '../../world/physics.js';

const hyp = Math.hypot, S = GROUPS.STATIC;
// where everybody flies low and slow: the airfield with its way in, and the army's strip. Low there is just landing
const field = (x, z) => x < -815 && x > -1720 && z > -600 && z < 110;

export class AirMoves {
  constructor(chain) { this.C = chain; this.reset(); }
  reset() { this.c = null; this.n = 0; this.under = 0; this.gapT = 0; this.gap = 0; this.rollA = 0; this.high = 0; this.flew = 0; this.lowT = 0; this.roof = this.roof || new Map(); this.t = 0; this.next = 0; this.seen = new Map(); }
  step(c, dt) {
    if (c !== this.c) { this.reset(); this.c = c; this.warm = 1.5; } this.t += dt; const g = HWX.g, P = g.physics, q = c.pos || c.group.position, v = c.vel, sp = v ? hyp(v.x, v.z) : 0, plane = !!c.isPlane; if (!v || c.dead || c.drowned) return;
    const flying = plane ? c.mode === 'air' : c.agl > 1.5, a = plane ? c.attitude() : null; let bank = 0; if (a) bank = a.bank; else { const Q = c.group.quaternion; bank = Math.acos(Math.max(-1, Math.min(1, 1 - 2 * (Q.x * Q.x + Q.z * Q.z)))); }
    if (!flying) { this.touchDown(c, q, sp, plane); this.under = this.gap = this.lowT = 0; return; } this.flew += sp * dt; if (this.warm > 0) { this.warm -= dt; return; }
    const agl = Number.isFinite(c.agl) ? c.agl : q.y, lim = plane ? 15 : 9, near = field(q.x, q.z);
    // skimming: low AND fast, for more than a moment, not where one lands
    if (agl < lim && agl > 0.4 && sp > (plane ? 42 : 24) && !(near && sp < 110)) this.C.hold('low', 'LOW FLYING', (9 + (lim - agl) * 1.6) * (sp > 90 ? 1.5 : 1), dt, plane ? 1.1 : 1.6, 300);
    // full rolls close to the ground
    if (plane && a) { const w = bank - (this.b0 ?? bank); this.b0 = bank; this.rollA += Math.atan2(Math.sin(w), Math.cos(w)); this.rollA *= 1 - Math.min(1, dt * 0.25); if (Math.abs(this.rollA) > 5.9) { this.rollA = 0; if (agl < 90) this.C.hit('lowroll', 'LOW ROLL', 90); } }
    if (sp < (plane ? 34 : 20)) return; this.n = (this.n + 1) % 3; const k = 1 / sp, fx = v.x * k, fz = v.z * k;
    if (this.n === 0) { // something overhead, sea or street below: under a bridge, a pier, a crane
      const h = q.y < 45 ? P.ray(q.x, q.y + 2.2, q.z, 0, 1, 0, 26, S, undefined, c.body || undefined) : null; if (h && agl > 0.5) this.under = Math.max(this.under, this.t); else if (this.under && this.t - this.under > 0.12) { this.under = 0; this.C.hit('under', 'UNDER THE BRIDGE', 170); }
    } else if (this.n === 1 && q.y > 5) { // walls close on both sides at once: between two towers
      const x = -fz, z = fx, l = P.ray(q.x + x * 9, q.y, q.z + z * 9, x, 0, z, 34, S), r = l && P.ray(q.x - x * 9, q.y, q.z - z * 9, -x, 0, -z, 34, S); if (l && r) { this.gap += dt * 3; this.edge = Math.max(this.edge || 0, Math.abs(bank)); if (this.gap > 0.12 && this.t > this.next) { this.next = this.t + 2.5; const e = this.edge > 1.0 && plane, tight = l.toi + r.toi < 30; this.C.hit(e ? 'knife' : 'gap', e ? 'KNIFE EDGE' : 'BETWEEN THE TOWERS', (e ? 190 : 100) * (tight ? 1.3 : 1)); } } else this.gap = this.edge = 0;
    } else this.others(c, q, v);
  }
  // another aircraft passes within a wing's length or two
  others(c, q, v) {
    for (const list of [HWX.planes || [], (HWX.heli && HWX.heli.list) || []]) for (const o of list) {
      if (o === c || o.dead || !o.vel || o.mode === 'park' || o.mode === 'ground' || (o.agl !== undefined && o.agl < 3 && !o.isPlane)) continue; const p = o.pos || o.group.position, d = hyp(p.x - q.x, p.y - q.y, p.z - q.z), m = this.seen.get(o); if (d < 24 && hyp(v.x - o.vel.x, v.y - o.vel.y, v.z - o.vel.z) > 30) { this.seen.set(o, { d: Math.min(d, m ? m.d : 99), t: this.t, on: true }); continue; }
      if (m && m.on && d > 32) { m.on = false; if (this.t - (m.last || -99) > 8) { m.last = this.t; this.C.hit('sky', 'SKY MISS', 70 + (24 - m.d) * 3); } }
    }
  }
  touchDown(c, q, sp, plane) {
    if (!plane && this.flew > 90 && sp < 1.6 && c.agl < 0.7) { this.flew = 0; const key = Math.round(q.x / 25) + ',' + Math.round(q.z / 25); if (q.y > 14 && !(this.roof.get(key) > this.t - 120)) { this.roof.set(key, this.t); this.C.hit('roof', 'ROOFTOP LANDING', 80); } } else if (plane) this.flew = 0;
  }
}

export class SeaMoves {
  constructor(chain) { this.C = chain; this.reset(); }
  reset() { this.b = null; this.air = 0; this.t = 0; this.pass = new Map(); this.slideT = 0; }
  step(b, dt) {
    if (b !== this.b) { this.reset(); this.b = b; } this.t += dt; const sp = hyp(b.vx, b.vz), W = HWX.water, sea = W && W.surfaceY ? W.surfaceY(b.x, b.z) : 0;
    if (b.y > sea + 0.75 && b.pen <= 0) { this.air += dt; this.top = Math.max(this.top || 0, b.y - sea); } else { if (this.air > 0.55 && sp > 8) this.C.hit('sea', this.air > 1.3 ? 'FLYING BOAT' : 'BOAT JUMP', 20 + this.air * 65); this.air = this.top = 0; }
    const s = Math.sin(b.yaw), c = Math.cos(b.yaw), lat = Math.abs(b.vx * c - b.vz * s); if (lat > 4.2 && sp > 13) this.C.hold('carve', 'POWER SLIDE', 8 + lat * 2.2, dt, 0.7, 200); if (sp > 26) this.C.hold('speed', 'FULL THROTTLE', 6 + (sp - 26) * 2, dt, 3, 160);
    if (sp > 11) for (const o of HWX.boat.boats) { if (o === b || o.sunk) continue; const dx = o.x - b.x, dz = o.z - b.z, d = hyp(dx, dz); if (d > 26) continue; const f = dx * s + dz * c, l = Math.abs(dx * c - dz * s), gap = l - (b.beam + (o.beam || 2)) / 2, beside = Math.abs(f) < (b.len + o.len) / 2, m = this.pass.get(o); if (beside && gap < 3 && hyp(b.vx - o.vx, b.vz - o.vz) > 9) this.pass.set(o, { gap: Math.min(gap, m ? m.gap : 9), t: this.t, last: m && m.last, on: true, hp: m ? m.hp : b.hp }); else if (m && m.on && !beside) { m.on = false; if (b.hp >= m.hp && this.t - (m.last || -99) > 8) { m.last = this.t; this.C.hit('near', 'NEAR MISS', 30 + (3 - m.gap) * 10); } } }
  }
}

// parachute: opened late, landed on a roof, right beside a car, or on the marker he set on the map
export class ChuteMoves {
  constructor(chain) { this.C = chain; this.on = false; }
  step(p) {
    const Q = HWX.chute && HWX.chute.S; if (!Q) return; if (Q.on) { if (!this.on) { this.on = true; this.low = 0; this.y0 = p.curP.y; this.mark = null; } if (Q.out && !this.low) this.low = Q.agl; this.agl = Q.agl; const m = HWX.g.hud.maps && HWX.g.hud.maps.mark; if (m) this.mark = { x: m.x, z: m.z }; return; }
    if (!this.on) return; this.on = false; if (p.state !== 'foot' || HWX.g.deathT !== undefined || this.y0 - p.curP.y < 25) return; const P = p.curP;
    if (this.low > 1 && this.low < 60) this.C.hit('pull', 'LAST SECOND', 60 + (60 - this.low) * 1.6);
    if (this.mark && hyp(this.mark.x - P.x, this.mark.z - P.z) < 9) return void this.C.hit('precise', 'BULLSEYE', 190);
    if (HWX.g.vehicles.nearest(P, 3.2, (v) => !v.dead)) return void this.C.hit('precise', 'DOOR TO DOOR', 130); if (P.y > 9) return void this.C.hit('precise', 'ROOFTOP LANDING', 120);
  }
}

// on foot: a car misses him by a hair
export class FootMoves {
  constructor(chain) { this.C = chain; this.m = new Map(); this.t = 0; }
  step(p, dt) {
    this.t += dt; const P = p.renderPos; if (p.state !== 'foot') return void (this.m.size && this.m.clear());
    for (const v of HWX.g.vehicles.list) {
      if (v.stowed || v.parked || v.dead) continue; const q = v.group.position, dx = P.x - q.x, dz = P.z - q.z; if (dx * dx + dz * dz > 40) continue; const k = v.kinematic ? v.kinVel : v.body.linvel(), sp = k ? hyp(k.x, k.z) : 0, m = this.m.get(v); const f = v.forward(), lon = dx * f.x + dz * f.z, lat = Math.abs(dx * f.z - dz * f.x), gap = lat - v.T.W / 2;
      if (Math.abs(lon) < v.T.L / 2 && gap < 0.95 && gap > 0 && sp > 9.5 && P.y - q.y < 1.4) this.m.set(v, { t: this.t, last: m ? m.last : -99, on: true, hp: m && m.on ? m.hp : p.health, sp }); else if (m && m.on && lon < -v.T.L / 2) { m.on = false; if (p.health >= m.hp && this.t - m.last > 10) { m.last = this.t; this.C.hit('matador', 'MATADOR', 40 + m.sp); } }
    }
  }
}
