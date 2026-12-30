// A driver who races through the town: a smooth line through the streets, as fast as the tyres allow round every corner, brakes on time, slips past traffic (the reflexes of
// entities/cardriver.js), uses the gap to decide how hard to try, and now and then makes a mistake a person would make. He never gets better tyres than anybody else.
import { HWX } from '../../core/hooks.js';
import { carSpec } from '../../entities/carspec.js';

const hyp = Math.hypot, cl = (x, a, b) => (x < a ? a : x > b ? b : x), wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

// ---------- the way: node after node of the road net, as points every few metres ----------
// lanes from node to node; at a junction the lane bends round in a wide, even curve
export function wayThrough(nodes, from) {
  const L = []; for (let i = 0; i + 1 < nodes.length; i++) { const l = (nodes[i].outs || []).filter((q) => q.to === nodes[i + 1]).sort((a, b) => a.k - b.k)[0]; if (l) L.push(l); } if (!L.length) return null;
  const P = from ? [[from.x, from.z]] : [], put = (x, z) => { const q = P[P.length - 1]; if (!q || hyp(q[0] - x, q[1] - z) > 2.2) P.push([x, z]); };
  const line = (ax, az, bx, bz) => { const d = hyp(bx - ax, bz - az), n = Math.max(1, Math.round(d / 6)); for (let i = 1; i <= n; i++) put(ax + ((bx - ax) * i) / n, az + ((bz - az) * i) / n); };
  let x = P.length ? P[0][0] : L[0].ax, z = P.length ? P[0][1] : L[0].az; if (!P.length) put(x, z);
  for (let i = 0; i < L.length; i++) {
    const l = L[i], m = L[i + 1], cut = m ? Math.min(11, l.len * 0.35) : 0, s0 = i || !from ? 0 : cl((x - l.ax) * l.ux + (z - l.az) * l.uz, 0, l.len), ex = l.bx - l.ux * cut, ez = l.bz - l.uz * cut; if (i === 0 && from && s0 + 14 < l.len - cut) line(x, z, l.ax + l.ux * (s0 + 14), l.az + l.uz * (s0 + 14)); const q = P[P.length - 1]; line(q[0], q[1], ex, ez); if (!m) break;
    const c2 = Math.min(11, m.len * 0.35), sx = m.ax + m.ux * c2, sz = m.az + m.uz * c2, D = l.ux * m.uz - l.uz * m.ux; let cx = (ex + sx) / 2, cz = (ez + sz) / 2; if (Math.abs(D) > 0.2) { const t = ((sx - ex) * m.uz - (sz - ez) * m.ux) / D; cx = ex + l.ux * t; cz = ez + l.uz * t; }
    for (let k = 1; k <= 7; k++) { const t = k / 7, a = (1 - t) * (1 - t), b = 2 * t * (1 - t), c = t * t; put(a * ex + b * cx + c * sx, a * ez + b * cz + c * sz); }
  }
  return finish(P);
}
// distances, how tight every point is
export function finish(P) { const S = [0]; for (let i = 1; i < P.length; i++) S.push(S[i - 1] + hyp(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1])); const R = P.map((p, i) => { const a = P[Math.max(0, i - 2)], b = P[Math.min(P.length - 1, i + 2)], t = Math.abs(wrap(Math.atan2(b[0] - p[0], b[1] - p[1]) - Math.atan2(p[0] - a[0], p[1] - a[1]))); return t < 0.03 ? 1e4 : hyp(b[0] - a[0], b[1] - a[1]) / 2 / t; }); return { P, S, R, len: S[S.length - 1] }; }

// a way of about `want` metres that starts the way the car is pointing and does not come back over its own streets
export function findWay(v, want, near) {
  const T = HWX.g.traffic, o = v.group.position, f = v.forward(), ok = (n) => !near || near(n); let start = null, bd = 1e9; // the end of the lane he is in, or of the nearest one that goes his way
  for (const l of T.lanes) { const s = cl((o.x - l.ax) * l.ux + (o.z - l.az) * l.uz, 0, l.len), way = l.ux * f.x + l.uz * f.z; if (way < 0.3 || !ok(l.to)) continue; const d = hyp(l.ax + l.ux * s - o.x, l.az + l.uz * s - o.z) + (1 - way) * 25 + (l.len - s < 12 ? 15 : 0); if (d < bd && d < 90) { bd = d; start = l.to; } } if (!start) return null; let best = null;
  for (let k = 0; k < 26; k++) {
    const N = [start], used = new Set(); let dir = [f.x, f.z], len = hyp(start.x - o.x, start.z - o.z), turns = 0; const goal = want * (0.92 + Math.random() * 0.16);
    while (len < goal && N.length < 40) { const a = N[N.length - 1], C = []; for (const l of a.outs) { const key = l.rd && l.rd.name ? l.rd.name + Math.round((a.x + l.to.x) / 6) + ',' + Math.round((a.z + l.to.z) / 6) : a.x + ',' + l.to.x; if (l.k !== 0 || used.has(key) || !ok(l.to)) continue; const s = l.ux * dir[0] + l.uz * dir[1]; if (s < -0.5) continue; C.push([l, key, s > 0.8 ? 1 + Math.random() * 1.1 : 0.7 + Math.random() * 1.5]); } if (!C.length) break; C.sort((p, q) => q[2] - p[2]); const [l, key] = C[0]; used.add(key); if (l.ux * dir[0] + l.uz * dir[1] < 0.7) turns++; dir = [l.ux, l.uz]; len += l.len + 14; N.push(l.to); }
    const e = N[N.length - 1], score = -Math.abs(len - want) / want + Math.min(turns, 6) * 0.05 + Math.min(0.5, hyp(e.x - o.x, e.z - o.z) / 1600) - (len < want * 0.75 ? 2 : 0); if (!best || score > best.score) best = { N, score, len };
  }
  return best && best.len > want * 0.6 ? best.N : null;
}

export const along = (W, x, z, i = 0, back = 6, ahead = 30) => { let b = i, d = 1e9; for (let k = Math.max(0, i - back); k < Math.min(W.P.length, i + ahead); k++) { const q = hyp(W.P[k][0] - x, W.P[k][1] - z); if (q < d) { d = q; b = k; } } return { i: b, s: W.S[b], d }; };

export class Racer {
  // skill 0.8 .. 1.1: how much of the grip and the top speed he dares to use     slips: seconds between mistakes
  constructor(v, way, o = {}) { this.v = v; this.W = way; this.skill = o.skill ?? 1; this.slips = o.slips ?? 20; this.i = 0; this.s = 0; this.t = 0; this.off = o.off || 0; this.stuck = 0; this.back = 0; this.jams = 0; this.err = null; this.next = this.slips * (0.6 + Math.random() * 0.8); this.push = 0; this.free = o.free; this.spec = carSpec(v.type, v.T); this.done = false; v.hwL = 1; }
  // lead: metres he is in front of the other one (minus = behind); undefined = he drives for himself
  step(dt, lead) {
    const v = this.v, W = this.W, o = v.group.position, sp = Math.abs(v.speed), S = this.spec; this.t += dt; const a = along(W, o.x, o.z, this.i); this.i = a.i; this.s = a.s; this.off0 = a.d; if (this.s > W.len - 9) { this.done = true; v.throttle = 0; v.brake = 0.7; v.steer = 0; return true; }
    if (v.body.isSleeping && v.body.isSleeping()) v.body.wakeUp();
    // he fights when he is behind and takes a breath when he is far in front, a little, like everybody
    let will = this.skill; if (lead !== undefined) { will *= lead > 12 ? 1 - Math.min(0.42, (lead - 12) / 330) : 1 + Math.min(0.12, Math.max(0, -lead) / 600); this.push = lead < -28 ? 1 : lead > 25 ? 0 : this.push; }
    // mistakes: a corner taken too fast, or a moment of doubt
    if ((this.next -= dt) <= 0) { this.next = this.slips * (0.6 + Math.random() * 0.8); this.err = { t: 1.6 + Math.random(), kind: Math.random() < 0.55 ? 'late' : 'lift' }; } if (this.err && (this.err.t -= dt) <= 0) this.err = null;
    const E = this.err, g0 = S.grip * 9.81 * 0.74 * will * will * (E && E.kind === 'late' ? 1.5 : 1), brk = S.brake * 9.81 * 0.62; let lim = (S.top / 3.6) * Math.min(1.05, 0.9 * will) * (E && E.kind === 'lift' ? 0.62 : 1);
    for (let k = a.i; k < W.P.length && W.S[k] - a.s < 130; k++) { const c = Math.sqrt(g0 * Math.min(400, W.R[k])), d = Math.max(0, W.S[k] - a.s - 5), u = Math.sqrt(c * c + 2 * brk * d); if (u < lim) lim = u; }
    // the point he looks at, further ahead when he is fast
    const see = 5.5 + sp * 0.43; let k = a.i; while (k < W.P.length - 1 && W.S[k] - a.s < see) k++; let tx = W.P[k][0], tz = W.P[k][1]; const q = W.P[Math.max(0, k - 1)], dx0 = tx - q[0], dz0 = tz - q[1], dl = hyp(dx0, dz0) || 1; tx += (-dz0 / dl) * this.off; tz += (dx0 / dl) * this.off; if (Math.abs(this.off) > 0.05 && a.s > 60) this.off *= Math.exp(-dt * 0.5);
    const yaw = v.yaw(), m = wrap(Math.atan2(tx - o.x, tz - o.z) - yaw); if (Math.abs(m) > 1.1) lim = Math.min(lim, 7);
    if (this.back > 0) { this.back -= dt; v.throttle = -1; v.steer = -Math.sign(m) * (this.jams > 1 ? this.side : 1); v.brake = 0; v.handbrake = false; return false; }
    v.steer = cl(m * (sp > 20 ? 2 : 2.6), -1, 1); v.handbrake = Math.abs(m) > 1.25 && v.speed > 12; const u = lim - v.speed; v.throttle = cl(u * 0.5, 0, 1); v.brake = u < -1.5 ? cl(-u * 0.22, 0, 1) : 0;
    if (sp < 1.4 && lim > 4) { this.stuck += dt; if (this.stuck > 1.3) { this.stuck = 0; this.back = 0.9 + 0.45 * Math.min(4, this.jams) + Math.random() * 0.5; this.side = this.jams % 2 ? -1 : 1; this.jams++; } } else if (sp > 4) { this.stuck = 0; this.calm = (this.calm || 0) + dt; if (this.calm > 4) this.jams = 0; } else this.calm = 0;
    if ((this.jams > 2 || a.d > 26 || v.worldDir(0, 1, 0).y < 0.3) && (this.free || !HWX.g.traffic.hwSeen(o.x, o.z, 1.2))) this.rescue(); // hopeless, and nobody looks: he goes on a little further up the road
    return false;
  }
  rescue() { if (this.put(this.i + 3, 7)) { this.jams = 0; this.stuck = 0; if (this.v.flats) this.v.fixTyres(); this.saved = (this.saved || 0) + 1; } }
  // Far behind and out of sight he knows a shorter way: he comes back into the race some way behind the other one, never where one can see it. True = he did
  chase(q, lead, dt) {
    if (lead > -95 || (this.cut = (this.cut ?? 4) - dt) > 0) return false; this.cut = 1; const W = this.W, a = along(W, q.x, q.z, 0, 0, W.P.length); if (a.d > 45 || a.s - this.s < 95) return false; const s = a.s - 58 - Math.random() * 14; let k = this.i; while (k < W.P.length - 3 && W.S[k] < s) k++; if (!this.put(k, 24)) return false; this.cut = 9; this.cuts = (this.cuts || 0) + 1; return true;
  }
  // onto the way at point k, at this speed, unless somebody is looking or a car stands there
  put(k, sp) {
    const g = HWX.g, W = this.W, v = this.v; k = Math.min(W.P.length - 2, k); const p = W.P[k], n = W.P[k + 1], yaw = Math.atan2(n[0] - p[0], n[1] - p[1]), o = v.group.position; if (!this.free && (g.traffic.hwSeen(p[0], p[1], 1.2) || g.traffic.hwSeen(o.x, o.z, 1.2))) return false; for (const c of g.vehicles.list) if (c !== v && !c.stowed && hyp(c.group.position.x - p[0], c.group.position.z - p[1]) < 5.5) return false;
    v.body.setTranslation({ x: p[0], y: Math.max(0, g.physics.groundY(p[0], p[1], 6)) + 0.15, z: p[1] }, true); v.body.setRotation({ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) }, true); v.body.setLinvel({ x: Math.sin(yaw) * sp, y: 0, z: Math.cos(yaw) * sp }, true); v.body.setAngvel({ x: 0, y: 0, z: 0 }, true); this.i = k; this.s = W.S[k]; return true;
  }
}
