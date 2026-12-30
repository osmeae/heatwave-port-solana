// Small tools that several plans share.
import { HWX } from '../../core/hooks.js';

export const rnd = Math.random, clamp = (x, a, b) => (x < a ? a : x > b ? b : x), flat = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
export const stand = (v) => { v.throttle = 0; v.brake = 1; v.steer = 0; v.handbrake = false; };
export const mark = (S, p, kind, text) => { S.mark = { x: p.x, z: p.z, kind }; S.text = text; };
export const parked = (u) => stand(u.v);
// the crew of a road block gets out when he comes nearer: people more than 260 m away are taken out of the game (peds.js), and a block without officers was cleared away
export function crews(S, D, l, then) {
  if (!S.crewed) { if (l > 235) return; S.crewed = 1; for (const u of S.units) D.P.deployCops(u).catch((e) => console.error(e)); }
  if (then && !S.met) { const o = D.P.cops.find((q) => S.units.includes(q.unit)); if (o) { S.met = 1; then(o); } } // (it takes them a moment to climb out)
}
const C = () => HWX.chase;
export const steer = (u, x, z, sp, h) => C().steerTo(u, u.v, x, z, sp, h);
// out of the side street and round the corner into his road; true when it is on it. (Left to the ordinary way through the streets they drove in circles on the crossing)
export function pullOut(D, W, s, p, u, h, sp = 12.5) { const o = u.v.group.position, near = Math.hypot(p.x - o.x, p.z - o.z) < p.back - 13, t = D.ahead.at(W, s + 24, W.r.type === 'avenue' ? 4 : 2); steer(u, near ? o.x + p.hx * 9 : t.x, near ? o.z + p.hz * 9 : t.z, sp, h); return D.ahead.gone(W, o) > s + 10; }
// metres of road left until place `s` of the plan's road, and how many seconds that is
export const left = (S, D, s) => s - D.ahead.gone(S.W, D.P.body());
export const along = (S, D) => { const v = D.P.pace(S.vv ||= D.P.body().clone()); return v.x * S.W.fx + v.z * S.W.fz; };
export const eta = (S, D, s) => left(S, D, s) / Math.max(6, along(S, D));
// has he left the road of the plan? (On a crossing he is still on it)
export const off = (S, D) => !D.ahead.on(S.W, D.P.body(), 10);
// a hard blow between his car and one of the plan's
export function struck(S, D, f = 4.5) { const v = D.g.player.vehicle, i = v && v.lastImpact; return !!i && i.f > f && i.w && performance.now() - i.t < 400 && S.units.some((u) => u.v === i.w); }
export const flying = (D) => { const v = D.g.player.vehicle; return !!v && !v.grounded && v.group.position.y > D.ahead.y(v.group.position.x, v.group.position.z) + 0.9; };
// the junction that suits: far enough to be fair, near enough to matter. sides: how many side streets must be there
export function junction(ctx, t0, t1, sides = 1, back = 25) {
  const { W, D } = ctx; if (!W) return null; const a = Math.max(80, W.sp * t0), b = Math.max(a + 70, W.sp * t1);
  for (const j of W.nodes) { if (j.d < a || j.d > b) continue; const s = [1, -1].map((e) => D.ahead.street(W, j, e, back)).filter((p) => p && D.ahead.free(p)); if (s.length >= sides) return { j, s }; }
  return null;
}
export const nameOf = (r) => (r ? r.name : 'the next street');
