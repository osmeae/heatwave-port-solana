// How a gliding car of the traffic moves across the road: like a car with a steering wheel. Before, it was pushed sideways like a tile, and its nose was turned to fit: cars slid while
// they stood, and stood askew by 30 degrees when they crept. Now it only gets aside while it rolls, on a line that a real car can drive, and the nose, the wheels and the lean follow from that.
// car.oc: metres to the left (+) or right (-) of the middle of its lane, car.oy: how far the nose points away from the lane (radians, + left), car.ok: how far the wheel is turned (1 / radius)
const cl = (x, a, b) => (x < a ? a : x > b ? b : x);
// yaw: the most the nose may point aside · push: sideways push in m/s² · turn: how fast the nose may turn (radians per second) · lock: tightest bend (1 / radius)
export const CALM = { yaw: 0.11, push: 1.3, turn: 0.26, lock: 0.12 }, SMART = { yaw: 0.2, push: 2, turn: 0.36, lock: 0.17 }, QUICK = { yaw: 0.25, push: 2.8, turn: 0.44, lock: 0.2 }, SQUEEZE = { yaw: 0.34, push: 2, turn: 0.5, lock: 0.23 }, OUT = { yaw: 0.36, push: 1.8, turn: 0.42, lock: 0.19 }, ROUND = { yaw: 0.72, push: 2.4, turn: 0.6, lock: 0.25 }; // QUICK: it is right behind him, SQUEEZE: aside in a queue, with a few metres to roll, OUT: out of a parking bay, ROUND: round something that stands close

// one step of `m` metres (negative: backwards) at `v` m/s towards `goal`
function move(o, goal, m, v, h, W) {
  const back = m < 0 ? -1 : 1, e = goal - o.oc, a = Math.abs(e), k = Math.min(W.lock, W.push / (v * v), W.turn / v);
  const want = back * Math.sign(e) * Math.min(W.yaw, Math.sqrt(1.1 * k * a), a / Math.max(1.2, v * 0.45)); // never so askew that it could not straighten up again in time
  const bend = cl((want - o.oy) / Math.max(0.7, v * 0.24), -k, k), r = (k / 0.22) * h; o.ok = cl(o.ok + cl(bend - o.ok, -r, r), -k, k);
  o.oy += o.ok * Math.abs(m); o.oc += Math.sin(o.oy) * m;
}
export function steer(car, goal, h, W) {
  car.oc ||= 0; car.oy ||= 0; car.ok ||= 0; const m = car.speed * h; if (Math.abs(m) < 1e-5) return; // a standing car stays where it is, and as it stands
  move(car, goal, m, Math.max(Math.abs(car.speed), 0.6), h, W); if (Math.abs(car.oc - goal) < 0.012 && Math.abs(car.oy) < 0.003) { car.oc = goal; car.oy = car.ok = 0; }
}

// Will it get past something on its way to `goal`? `a` metres ahead (middle to middle), `lat` metres left of the lane, half as long as `hl` and half as wide as `hw`. The same steps are played
// ahead, corner by corner. Returns the smallest gap in metres (negative: it would hit it)
const G = { oc: 0, oy: 0, ok: 0 };
export function gapOn(car, goal, a, lat, hl, hw, W, L = car.v.T.L / 2, B = car.v.T.W / 2) {
  G.oc = car.oc || 0; G.oy = car.oy || 0; G.ok = car.ok || 0; let best = 9; const v = Math.max(car.speed, 1.6), h = 0.35 / v;
  for (let s = 0; s < a + hl + L; s += 0.35) {
    if (a - s < hl + L + 0.6) { const c = Math.cos(G.oy), n = Math.sin(G.oy), dx = lat - G.oc, dz = a - s, A = Math.abs(n), C = Math.abs(c); // two boxes: the widest gap between them along the four directions of their sides
      best = Math.min(best, Math.max(Math.abs(dz) - hl - L * C - B * A, Math.abs(dx) - hw - L * A - B * C, Math.abs(dz * c + dx * n) - L - hl * C - hw * A, Math.abs(dx * c - dz * n) - B - hl * A - hw * C)); if (best < 0) return best; }
    move(G, goal, 0.35, v, h, W);
  }
  return best;
}

// where a point lies on a way: metres along it (s) and to the left of it (l). In a bend that is something else than ahead and beside
const SP = { s: 0, l: 0 };
export function onWay(P, x, z) {
  if (P.kind === 'lane') { const dx = x - P.ax, dz = z - P.az; SP.s = dx * P.ux + dz * P.uz; SP.l = dx * P.uz - dz * P.ux; return SP; } let best = 1e9;
  for (let i = 0; i < P.pts.length - 1; i++) { const a = P.pts[i], b = P.pts[i + 1], ux = b.x - a.x, uz = b.z - a.z, L = Math.hypot(ux, uz) || 1e-6, dx = x - a.x, dz = z - a.z, t = (dx * ux + dz * uz) / L, k = i === P.pts.length - 2 ? Math.max(0, t) : cl(t, 0, L), d = Math.hypot(dx - (ux / L) * k, dz - (uz / L) * k); if (d < best) { best = d; SP.s = P.acc[i] + k; SP.l = (dx * uz - dz * ux) / L; } }
  return SP;
}
