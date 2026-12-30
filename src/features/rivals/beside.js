// Pulling up beside the player and staying there: first along the way he drove himself (so round the same corners and never over a median), then level with his door.
import { HWX } from '../../core/hooks.js';

const hyp = Math.hypot, cl = (x, a, b) => (x < a ? a : x > b ? b : x), wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a)), kit = () => HWX.life.kit;
// which side has room for a second car: a lane of the same way, else the free road on his left. 1 = his left
export function sideOf(v) { const o = v.group.position, f = v.forward(); for (const s of [1, -1]) if (kit().nearLane(o.x + f.z * 3.4 * s, o.z - f.x * 3.4 * s, 1.9, (l) => l.ux * f.x + l.uz * f.z > 0.75)) return s; return 1; }

// E.rv drives; `me` is the player's car. True while the two are side by side. `spot` finds a new place behind him (rivals/common.js behind())
export function shadow(E, me, dt, spot, top = 58) {
  const g = HWX.g, v = E.rv, o = me.group.position, f = me.forward(), q = v.group.position, l = hyp(f.x, f.z) || 1, fx = f.x / l, fz = f.z / l, dx = q.x - o.x, dz = q.z - o.z, far = hyp(dx, dz), sp = me.speed, tr = (E.trail ||= []), last = tr[tr.length - 1];
  if (!last || hyp(last[0] - o.x, last[1] - o.z) > 3.5) { tr.push([o.x, o.z]); if (tr.length > 90) tr.shift(); }
  // the side is chosen from afar; once she is next to him it is the one she is on, or she would push through him
  const now = dx * fz - dz * fx; if (E.side === undefined || (far > 15 && (E.sideT = (E.sideT || 0) - dt) <= 0)) { E.sideT = 1.2; E.side = sideOf(me); } else if (far < 9 && Math.abs(now) > 0.9) E.side = Math.sign(now);
  const s = E.side * (me.T.W / 2 + v.T.W / 2 + 1.2), ahead = dx * fx + dz * fz, across = now, vf = v.forward(), same = vf.x * fx + vf.z * fz;
  // lost him, or stuck somewhere, and nobody is looking: she comes round the corner behind him again
  E.lag = far > 60 || (far > 16 && v.speed < 1.5 && Math.abs(sp) < 4) ? (E.lag || 0) + dt : 0; if (E.lag > 3.5) { E.lag = 0; const n = !g.traffic.hwSeen(q.x, q.z, 1.2) && spot(); if (n) { v.body.setTranslation({ x: n.x, y: Math.max(0, g.physics.groundY(n.x, n.z, 8)) + 0.15, z: n.z }, true); v.body.setRotation({ x: 0, y: Math.sin(n.yaw / 2), z: 0, w: Math.cos(n.yaw / 2) }, true); const k = Math.max(6, Math.abs(sp)); v.body.setLinvel({ x: Math.sin(n.yaw) * k, y: 0, z: Math.cos(n.yaw) * k }, true); v.body.setAngvel({ x: 0, y: 0, z: 0 }, true); E.trail = [[o.x, o.z]]; E.A = null; return false; } }
  if (far > 17 || same < 0.8 || Math.abs(across) > 7) { // on his trail
    v.hwL = 1; const A = (E.A ||= { pts: [], i: 0, rt: 0 }); if ((A.rt -= dt) <= 0) {
      A.rt = 0.4; A.i = 0; let b = -1, d = 26; for (let i = 0; i < tr.length; i++) { const e = hyp(tr[i][0] - q.x, tr[i][1] - q.z); if (e < d) { d = e; b = i; } } const end = [[o.x - fx * 6 + fz * s, o.z - fz * 6 - fx * s], [o.x + fx * 2 + fz * s, o.z + fz * 2 - fx * s]];
      if (b >= 0) A.pts = [...tr.slice(b + 1).filter((p) => hyp(p[0] - o.x, p[1] - o.z) > 11), ...end]; else { const T = g.traffic, r = far > 60 && T.route(T.nearestNode(q), T.nearestNode(o)); A.pts = [...(r && r.length > 2 ? kit().lanePts(r, true) : []), ...end]; } }
    if (kit().drive(v, A, dt, Math.min(top, Math.max(5, sp + cl((far - 5) * 0.7, 3, 17)))) && Math.abs(sp) > 1) v.brake = 0; return false; }
  v.hwL = 0; // so close the reflexes of a careful driver would push her away from him
  const lead = 7 + Math.abs(sp) * 0.5, tx = o.x + fx * lead + fz * s, tz = o.z + fz * lead - fx * s, m = wrap(Math.atan2(tx - q.x, tz - q.z) - v.yaw()), off = Math.abs(across - s), want = Math.max(0, sp + cl(-ahead * 0.75 + 0.4, -7, 12)), u = want - v.speed;
  if (Math.abs(sp) < 0.6 && ahead > -1.8 - Math.min(2, off)) { v.throttle = 0; v.brake = 1; v.steer = 0; } else { v.steer = cl(m * 2.1, -1, 1); v.throttle = cl(u * 0.4, 0, 1); v.brake = u < -0.8 ? cl(-u * 0.3, 0, 1) : 0; }
  v.handbrake = false; return Math.abs(ahead) < 4 && off < 2.8 && Math.abs(v.speed - sp) < 4.5;
}
