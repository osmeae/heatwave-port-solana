// How people on foot get somewhere in a hurry without going through houses: muggers, gang members, somebody whose car was taken, passers-by in a panic.
//   hold(p, x, z)            he was at x, z a moment ago: whatever pushed him since then (his feet, a car he jumps away from, a friend), he slides along walls
//   go(p, dt, x, z, speed)   run to a place along the walking map (game/nav.js), round parked cars and other people, over low walls and benches. Returns the
//                            distance that is left; p.way.lost = there is no way, or he is stuck: choose another place
//   away(p, from)            a good place to run to: far from `from`, round a corner, reachable, and not past the one he runs from
//   back(p, dt, speed)       to the pavement of his block (people come down in gardens, on squares and in the road); true = he is there
// Officers have their own way of walking (game/officers.js) on the same map.
import { GROUPS, membership } from '../world/physics.js';
import { MAP } from '../world/citygen.js';
import { angWrap, clamp, damp, lerp } from '../core/utils.js';

const STATICS = membership(0xffff, GROUPS.STATIC), rnd = Math.random, SIDE = 0.27;

export class Runner {
  constructor(g) { this.g = g; this.at = { x: 0, y: 0, z: 0 }; this.plans = 3; this.stat = { plans: 0, slid: 0, freed: 0, stuck: 0, hops: 0 }; }
  get nav() { return this.g.police.officers.nav; }
  // new ways cost up to a few milliseconds: not more than a handful a second, the others keep running where they run
  tick(dt) { this.plans = Math.min(3, this.plans + dt * 6); }

  // ---------------- walls ----------------
  hold(p, x, z) {
    const q = p.pos, P = this.g.physics; if (p.hopT > 0) return false; let hit = false;
    for (let k = 0; k < 2; k++) {
      const dx = q.x - x, dz = q.z - z, d = Math.hypot(dx, dz); if (d < 1e-4) return hit; if (d > 3) break; // (put somewhere else)
      const h = P.ray(x, q.y + 0.7, z, dx / d, 0, dz / d, d + 0.2, GROUPS.STATIC); if (!h) break;
      if (h.toi < 0.005) return this.free(p); // he was inside something already
      hit = true; if (k) { q.x = x; q.z = z; break; }
      const n = dx * h.nx + dz * h.nz; if (n < 0) { q.x -= h.nx * n; q.z -= h.nz * n; }
    }
    // room for the shoulders
    const at = this.at; at.x = q.x; at.y = q.y + 0.95; at.z = q.z; const o = P.world.projectPoint(at, false, undefined, STATICS); if (!o) return hit;
    const ex = q.x - o.point.x, ez = q.z - o.point.z, e = Math.hypot(ex, ez), dy = Math.abs(o.point.y - at.y);
    if (o.isInside) return this.free(p); if (dy > 0.12 || e < 1e-3 || e >= SIDE) return hit;
    q.x += (ex / e) * (SIDE - e); q.z += (ez / e) * (SIDE - e); this.stat.slid++; return hit;
  }
  // somebody who is inside something solid: out by the nearest side, or to the nearest place where one can stand
  free(p) {
    const q = p.pos, at = this.at, W = this.g.physics.world;
    for (let k = 0; k < 3; k++) {
      at.x = q.x; at.y = q.y + 0.95; at.z = q.z; const o = W.projectPoint(at, false, undefined, STATICS); if (!o || !o.isInside) return k > 0;
      const ex = o.point.x - q.x, ez = o.point.z - q.z, e = Math.hypot(ex, ez); if (e < 1e-3 || e > 0.9 || Math.abs(o.point.y - at.y) > 0.3) break;
      q.x += (ex / e) * (e + SIDE); q.z += (ez / e) * (e + SIDE);
    }
    const s = this.near(q.x, q.z); if (s) { q.x = s.x; q.z = s.z; this.stat.freed++; } return true;
  }
  near(x, z, R = 9) { for (let r = 1; r < R; r++) for (let i = 0, n = 6 + r * 4; i < n; i++) { const a = (i / n) * 6.283, s = this.nav.spot(x + Math.sin(a) * r, z + Math.cos(a) * r); if (s && Math.abs(this.nav.floor(s.x, s.z)) < 0.9) return s; } return null; }

  // ---------------- to a place ----------------
  stop(p, dt) { p.speed = damp(p.speed, 0, 8, dt); }
  plan(p, W, x, z, d) {
    const q = p.pos, N = this.nav; W.x = x; W.z = z; W.t = 1.3 + rnd() * 0.8; W.i = 0; this.plans--; this.stat.plans++;
    if (d < 38 && N.clearLine(q.x, q.z, x, z)) { W.pts = null; W.left = 0; return; }
    const r = N.path(q.x, q.z, x, z); W.pts = r.pts; W.left = r.full ? 0 : r.left; if (!r.full) W.t += 1.5; if (!r.full && !r.far && r.pts.length < 2) W.lost = true;
  }
  go(p, dt, x, z, speed) {
    const q = p.pos, W = (p.way ||= { t: 0, i: 0, left: 0, pts: null }), d = Math.hypot(x - q.x, z - q.z); if (d < 0.35 && !(p.hopT > 0)) { this.stop(p, dt); return d; }
    const other = W.x === undefined || Math.hypot(x - W.x, z - W.z) > 2.5; if (other) { W.lost = false; W.bad = 0; }
    if (((W.t -= dt) <= 0 || other) && (this.plans >= 1 || W.x === undefined)) this.plan(p, W, x, z, d);
    let wx = x, wz = z, hop = 0; const L = W.pts;
    if (L) {
      while (W.i < L.length - 1 && Math.hypot(L[W.i].x - q.x, L[W.i].z - q.z) < (L[W.i].hop || L[W.i + 1].hop ? 0.45 : 0.9 + speed * 0.06)) W.i++;
      // corners are not run to the point: as soon as the next stretch is free he heads there
      if ((W.c = (W.c || 0) - dt) <= 0 && W.i < L.length - 1 && !L[W.i].hop && !L[W.i + 1].hop) { W.c = 0.22; if (this.nav.clearLine(q.x, q.z, L[W.i + 1].x, L[W.i + 1].z)) W.i++; }
      const w = L[W.i]; if (!w) { W.lost = true; this.stop(p, dt); return d; } wx = w.x; wz = w.z; hop = w.hop;
      if (W.i === L.length - 1 && W.left && Math.hypot(wx - q.x, wz - q.z) < 0.8) { if (Math.hypot(q.x - x, q.z - z) < 2.2) return d; W.t = 0; if (W.left < 50 && ++W.bad > 2) W.lost = true; }
    }
    let hx = wx - q.x, hz = wz - q.z; const l = Math.hypot(hx, hz) || 1; hx /= l; hz /= l;
    if (hop && !(p.hopT > 0) && l < 1.6) { p.hopV = Math.max(speed, 3.4); p.hopT = p.hopL = clamp((l + 0.3) / p.hopV, 0.45, 0.62); this.stat.hops++; }
    if (p.hopT > 0) speed = Math.max(speed, p.hopV || 3.4); else { const s = this.dodge(p, dt, hx, hz, l, speed); if (s) { const a = hx * 0.45 + hz * s, b = hz * 0.45 - hx * s; hx = a; hz = b; } }
    p.steer(dt, q.x + hx * 4, q.z + hz * 4, speed, p.hopT > 0 ? 3 : 10);
    // wanted to move but did not
    if ((W.ck = (W.ck || 0) + dt) > 0.8) { const m = Math.hypot(q.x - (W.cx ?? 1e9), q.z - (W.cz ?? 1e9)); W.ck = 0; W.cx = q.x; W.cz = q.z; if (m < 0.4 && l > 0.8) { this.stat.stuck++; W.bad = (W.bad || 0) + 1; W.side = rnd() < 0.5 ? 1 : -1; W.st = 0.6; W.t = 0; if (W.bad > 2) W.lost = true; } else if (m > 2) W.bad = 0; }
    return Math.max(d, 0.36);
  }
  // round cars and people that are in the way: -1, 1 = which side, 0 = straight on
  dodge(p, dt, hx, hz, l, speed) {
    const q = p.pos, W = p.way, P = this.g.physics; if ((W.st = (W.st || 0) - dt) > 0) return W.side;
    if ((W.dt = (W.dt || 0) - dt) > 0) return 0; W.dt = 0.1;
    const h = P.ray(q.x, q.y + 0.65, q.z, hx, 0, hz, Math.min(0.9 + speed * 0.22, l), GROUPS.CAR);
    if (h) { const A = P.ray(q.x, q.y + 0.65, q.z, hz, 0, -hx, 1.5, GROUPS.STATIC | GROUPS.CAR), B = P.ray(q.x, q.y + 0.65, q.z, -hz, 0, hx, 1.5, GROUPS.STATIC | GROUPS.CAR); W.side = A && !B ? -1 : B && !A ? 1 : h.nx * hz - h.nz * hx > 0 ? 1 : -1; W.st = 0.45; return W.side; }
    for (const o of this.g.peds.list) { if (o === p || !o.alive || o.state === 'down') continue; const x = o.pos.x - q.x, z = o.pos.z - q.z, a = x * hx + z * hz; if (a < 0.2 || a > 0.8 + speed * 0.4) continue; const s = x * hz - z * hx; if (Math.abs(s) > 0.62) continue; W.side = s > 0 ? -1 : 1; W.st = 0.16; return W.side; }
    return 0;
  }

  // ---------------- where to run ----------------
  road(x, z) { for (const r of this.g.city.roads) { const c = r.axis === 'z' ? x : z, a = r.axis === 'z' ? z : x; if (Math.abs(c - r.pos) < r.half - 0.2 && a > r.a0 && a < r.a1) return r; } return null; }
  hidden(x, z, from) { const dx = from.x - x, dz = from.z - z, d = Math.hypot(dx, dz) || 1; return !!this.g.physics.ray(x, 1.65, z, dx / d, 0, dz / d, d, GROUPS.STATIC); }
  away(p, from, { near = 24, far = 48, tries = 16 } = {}) {
    const q = p.pos, N = this.nav, out = Math.atan2(q.x - from.x, q.z - from.z), dn = Math.hypot(q.x - from.x, q.z - from.z), C = [];
    for (let i = 0; i < tries; i++) {
      const a = out + (rnd() - 0.5) * (i < tries / 2 ? 2 : 5), r = lerp(near, far, rnd()), x = q.x + Math.sin(a) * r, z = q.z + Math.cos(a) * r; if (q.x > MAP.x0 && x < MAP.x0 + 3) continue;
      const s = N.spot(x, z), f = s && N.floor(s.x, s.z); if (!s || f > 1.1 || f < -0.5) continue; // (not into the sea)
     
      C.push({ x: s.x, z: s.z, v: Math.hypot(s.x - from.x, s.z - from.z) - dn - (this.road(s.x, s.z) ? 16 : 0) + (this.hidden(s.x, s.z, from) ? 14 : 0) + rnd() * 14 });
    }
    C.sort((a, b) => b.v - a.v);
    for (const c of C.slice(0, 4)) {
      const r = N.path(q.x, q.z, c.x, c.z); this.stat.plans++; if (r.left > 3 && !r.far) continue; let ok = true, x = q.x, z = q.z, s = 0; // not past the one he runs from
      for (const w of r.pts) { if (s > 26) break; const l = Math.hypot(w.x - x, w.z - z) || 1, t = clamp(((from.x - x) * (w.x - x) + (from.z - z) * (w.z - z)) / (l * l), 0, 1); if (Math.hypot(from.x - x - (w.x - x) * t, from.z - z - (w.z - z) * t) < Math.min(6, dn * 0.75)) { ok = false; break; } s += l; x = w.x; z = w.z; }
      if (!ok) continue; const W = (p.way ||= {}); Object.assign(W, { x: c.x, z: c.z, pts: r.pts, i: 0, t: 2.5, left: r.full ? 0 : r.left, lost: false, bad: 0, st: 0 }); return c;
    }
    return null;
  }

  // ---------------- back to the pavement ----------------
  // how far inside the kerb of his block he is; people belong between 1.7 and 3.2 metres (houses begin at 4.2)
  inset(p) { const b = p.ring.b, q = p.pos; return Math.min(q.x - b.x0, b.x1 - q.x, q.z - b.z0, b.z1 - q.z); }
  on(p) { const m = this.inset(p); return m > 1.45 && m < 3.35; }
  back(p, dt, speed) {
    if (this.on(p)) { p.home = null; return true; } const b = p.ring.b, o = 2.3, q = p.pos;
    if (!p.home || (p.way && p.way.lost)) { // the nearest side of the block; when no way leads there, the next one
      const x = clamp(q.x, b.x0 + o, b.x1 - o), z = clamp(q.z, b.z0 + o, b.z1 - o), n = p.home ? p.home.n + 1 : 0, S = [[x, b.z0 + o], [b.x1 - o, z], [x, b.z1 - o], [b.x0 + o, z]].sort((A, B) => Math.hypot(A[0] - q.x, A[1] - q.z) - Math.hypot(B[0] - q.x, B[1] - q.z)); if (n > 5) { const s = S[0]; if (!this.g.traffic.hwSeen(q.x, q.z, 1)) { q.x = s[0]; q.z = s[1]; p.home = null; return true; } }
      const s = S[n % 4]; p.home = { x: s[0], z: s[1], n }; if (p.way) p.way.lost = false;
    }
    this.go(p, dt, p.home.x, p.home.z, speed); if (!this.on(p)) return false; p.home = null; this.turnOff(p, p.fleeFrom); return true;
  }
  // which corner next: away from the danger, else the way he is looking
  turnOff(p, from) {
    const b = p.ring.b, q = p.pos, m = this.inset(p), side = m === q.z - b.z0 ? 0 : m === b.x1 - q.x ? 1 : m === b.z1 - q.z ? 2 : 3, A = side, B = (side + 1) % 4; // corners at the two ends of this side
    const a = p.ringCorner(A), c = p.ringCorner(B), f = from && p.state === 'flee' ? from : null, w = (k) => (f ? (k.x - q.x) * (q.x - f.x) + (k.z - q.z) * (q.z - f.z) : (k.x - q.x) * Math.sin(p.heading) + (k.z - q.z) * Math.cos(p.heading));
    if (w(c) >= w(a)) { p.ring.ci = B; p.ring.dir = 1; } else { p.ring.ci = A; p.ring.dir = -1; }
  }
  // the head turns to one side and back: is he still behind me?
  glance(p, at, dt) {
    const S = (p.gl ||= { t: 0.8 + rnd() * 1.5, on: 0 }); S.t -= dt; if (S.t <= 0) { S.on = S.on ? 0 : 1; S.t = S.on ? 0.55 + rnd() * 0.3 : 1.5 + rnd() * 2; S.s = angWrap(Math.atan2(at.x - p.pos.x, at.z - p.pos.z) - p.heading) > 0 ? 1 : -1; }
    if (!S.on) return null; const a = p.heading + S.s * 1.08, L = (p.glP ||= p.pos.clone()); return L.set(p.pos.x + Math.sin(a) * 6, p.pos.y + 1.5, p.pos.z + Math.cos(a) * 6);
  }
}
