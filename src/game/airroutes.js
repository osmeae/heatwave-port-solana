// Low ways through the town for aircraft that run from you: down the avenues between the towers, under the long bridge, along the beach. Whoever follows gets the best view of the city.
//   Each way is a list of points [x, height, z]. They are straight where it is narrow: the avenues are 32 to 38 m wide between the towers, a fighter needs ten.
import { BRIDGE, deckY } from '../world/farmap.js';

const L = BRIDGE.L, BX = (BRIDGE.bx - BRIDGE.ax) / L, BZ = (BRIDGE.bz - BRIDGE.az) / L, n = Math.ceil(L / 62), span = (k) => ((k + 1) / n) * L; // middle between two piers (they stand at (k + .5) / n, see world/physics.js)
export const UNDER = [10, 14, 18].map((k) => { const d = span(k); return { x: BRIDGE.ax + BX * d, z: BRIDGE.az + BZ * d, top: deckY(d), nx: -BZ, nz: BX }; }); // openings of the bridge high enough to fly through
const under = (u, s) => ({ id: 'bridge', name: 'the bridge', pts: [[-700, 60], [-330, 16], [-120, 6.2], [0, 5.6], [120, 6.4], [330, 30], [620, 90]].map(([d, y]) => [u.x + u.nx * d * s, y, u.z + u.nz * d * s]) });
const lane = (id, name, x, low = 36) => [1, -1].map((s) => ({ id, name, pts: [[620, 110], [300, 60], [-110, low + 6], [-215, low], [-500, low], [-790, low], [-900, 60], [-1200, 130]].map(([z, y]) => [x, y, z]).slice()[s > 0 ? 'slice' : 'reverse']() }));
const street = (id, name, z, low = 36) => [1, -1].map((s) => ({ id, name, pts: [[480, 90], [200, 62], [-160, low + 10], [-290, low], [-520, low], [-735, low], [-880, 50], [-1150, 120]].map(([x, y]) => [x, y, z]).slice()[s > 0 ? 'slice' : 'reverse']() }));
export const ROUTES = [
  ...lane('canyon', 'the avenue', -440), ...lane('canyon', 'the avenue', -590), ...lane('canyon', 'the avenue', -290.5), ...street('canyon', 'the avenue', -320), ...street('canyon', 'the avenue', -441, 38),
  ...UNDER.flatMap((u) => [under(u, 1), under(u, -1)]),
  ...[1, -1].map((s) => ({ id: 'beach', name: 'the beach', pts: [[640, 60, 760], [628, 18, 480], [622, 11, 200], [622, 10, -100], [626, 12, -420], [640, 50, -760]][s > 0 ? 'slice' : 'reverse']() })),
];
for (const r of ROUTES) { r.s = [0]; for (let i = 1; i < r.pts.length; i++) { const a = r.pts[i - 1], b = r.pts[i]; r.s.push(r.s[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2])); } r.len = r.s[r.s.length - 1]; }

// a point on the way, s metres from its start (straight on beyond the end)
export function point(r, s, out) { let i = 1; while (i < r.pts.length - 1 && r.s[i] < s) i++; const a = r.pts[i - 1], b = r.pts[i], t = (s - r.s[i - 1]) / (r.s[i] - r.s[i - 1]); return out.set(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t); }
// nearest place on a way: metres from its start, how far beside it, and which way it runs there. Used by `find` and while joining
const _q = { s: 0, off: 0, x: 0, z: 0 };
export function nearest(r, pos) { let b = 1e9; for (let i = 1; i < r.pts.length; i++) { const a = r.pts[i - 1], c = r.pts[i], x = c[0] - a[0], z = c[2] - a[2], l = Math.hypot(x, z) || 1, t = Math.max(i === 1 ? -9 : 0, Math.min(1, ((pos.x - a[0]) * x + (pos.z - a[2]) * z) / (l * l))), d = Math.hypot(pos.x - a[0] - x * t, pos.z - a[2] - z * t); if (d < b - 0.01) { b = d; _q.s = r.s[i - 1] + t * (r.s[i] - r.s[i - 1]); _q.off = d; _q.x = x / l; _q.z = z / l; } } return _q; }
// a way that an aircraft can join: near enough, not across its path, and with enough of it left. skip = the one it took last
export function find(pos, dir, skip, rnd = Math.random) {
  let best = null, bs = 1e9; for (const r of ROUTES) { if (r === skip || (skip && r.id === skip.id && rnd() < 0.5)) continue; const n = nearest(r, pos), k = dir.x * n.x + dir.z * n.z; if (n.off > 380 || k < 0.3 || n.s < -650 || r.len - n.s < 620) continue; const s = n.off * 1.2 + (1 - k) * 260 + Math.max(0, -n.s) * 0.5 + rnd() * 260 - (r.id === 'bridge' ? 120 : 0); if (s < bs) { bs = s; best = r; } }
  return best;
}
