// Sirens and horns: who wants to get past, and what the other drivers do about it. In the end a lane of 3.2 metres or more is free through the middle.
//   siren behind    from 100 m on: the inner lane drives against the median, the outer one against the kerb. With one lane they turn into a free parking bay and stop
//                   there, or keep as far right as the parked cars allow, slowly. In a queue at a red light everybody closes up and rolls a little over the line,
//                   because a car only gets aside while it rolls
//   siren right behind for three seconds or more    it is meant for me: find room at the side, stop there with the hazard lights on, and go on when it is over
//   siren ahead     the oncoming side slows down and keeps to its right (not behind a median)
//   siren across    wait before the junction; whoever wants to turn left in front of it waits too
//   your horn       35 to 60 m ahead of you, the faster the further: over into the other lane if there is a gap, else to the side like for a siren. Some take a little longer to notice
//   a flat tyre     the same way to the side; then the driver gets out
// car.yt: seconds it still gives way, car.yo: metres to the left (+) or right (-) of its lane, car.ycap: top speed meanwhile, car.yx: seconds it waits at the line,
// car.yr: metres it may roll over the line, car.yh / yl: how long it has heard it, and how long it takes to react,
// car.yb: seconds a siren has been right behind it, car.pull: on its way to the side, or standing there (car.still), car.yu: on its way back out of a parking bay
import { ROADTYPES } from '../world/citygen.js';

const LONG = 3, NEAR = 17, CREEP = 3.4; // seconds and metres behind a car until its driver knows who is meant; crawling speed

// the road a siren drives on: in a junction the one that fits its direction
function roadOf(T, s) {
  const z = Math.abs(s.fz) > Math.abs(s.fx); let b = null, bd = 99;
  for (const r of T.g.city.roads) { if ((r.axis === 'z') !== z) continue; const d = Math.abs((z ? s.x : s.z) - r.pos), a = z ? s.z : s.x; if (d < r.half + 3 && d < bd && a > r.a0 - 12 && a < r.a1 + 12) { b = r; bd = d; } }
  return b;
}
const POOL = [];
export function alarms(T, h = 0) {
  const A = (T.loud ||= []), g = T.g, me = g.player && g.player.state === 'car' ? g.player.vehicle : null; A.length = 0;
  for (const v of g.vehicles.list) {
    if (v.dead || v.stowed || !(v.siren || v === me)) continue; const own = v === me;
    if (own && v.horn) v.hornAt = T.time; const horn = own && !v.siren && T.time - (v.hornAt ?? -9) < 1.1; if (!v.siren && !horn) continue; // a tap is heard as well as a long one
    const sp = v.ai ? v.ai.speed : Math.abs(v.speed || 0); if (!own && sp < 2.5) continue; // standing with the lights on: nobody wants to get past
    if (own && !horn) { v.calm = sp < 1 && Math.abs(v.throttle) < 0.2 ? (v.calm || 0) + h : 0; if (v.calm > 7) continue; }
    const s = (POOL[A.length] ||= {}), q = v.group.quaternion, p = v.group.position, x = 2 * (q.x * q.z + q.w * q.y), z = 1 - 2 * (q.x * q.x + q.y * q.y), l = Math.hypot(x, z) || 1;
    s.v = v; s.horn = horn; s.x = p.x; s.z = p.z; s.fx = x / l; s.fz = z / l; s.R = horn ? Math.min(60, 35 + sp) : Math.min(100, 60 + sp * 2); s.rd = roadOf(T, s); A.push(s);
  }
  return A;
}

// is the strip `off` metres beside the lane of this car free, from `a` behind to `b` ahead of it? Whoever comes up fast from behind needs more room (`polite`: seconds)
function free(T, car, off, a, b, polite = 1.6) {
  const p = car.v.group.position, y = car.hwY || 0, fx = Math.sin(y), fz = Math.cos(y), L = off - (car.oc || 0), me = car.speed;
  for (const v of T.g.vehicles.list) {
    if (v === car.v || v.stowed) continue; const q = v.group.position, dx = q.x - p.x, dz = q.z - p.z, w = dx * fx + dz * fz; if (w > b + v.T.L / 2 || w < a - 45 || Math.abs(dx * fz - dz * fx - L) > (car.v.T.W + v.T.W) / 2 + 0.2) continue;
    if (w > a - v.T.L / 2 - Math.max(0, ((v.kinematic ? v.kinSpeed || 0 : Math.abs(v.speed)) - me) * polite)) return false;
  }
  return true;
}
// how far this car can go to the right of the middle of its lane, from `a` to `b` metres along it: up to the parked cars, or the kerb. People in the road count too
function room(T, car, R, a, b) {
  const p = car.v.group.position, y = car.hwY || 0, fx = Math.sin(y), fz = Math.cos(y), W = car.v.T.W / 2, now = -(car.oc || 0), edge = R.lw / 2 + (R.lanes > 1 ? 0.24 : R.parking - 0.12); let m = edge - W;
  const at = (q, half, hl) => { const dx = q.x - p.x, dz = q.z - p.z, w = dx * fx + dz * fz; if (w < a - hl || w > b + hl) return; const r = dz * fx - dx * fz + now; if (r - half > now - 0.2 && r - half < m + W + 0.16) m = r - half - W - 0.16; }; // r: metres right of the lane
  for (const v of T.g.vehicles.list) if (v !== car.v && !v.stowed && (!v.ai || !v.ai.path || v.ai.still)) at(v.group.position, v.T.W / 2, v.T.L / 2);
  if (T.g.peds) for (const q of T.g.peds.list) if (q.alive && Math.abs(q.pos.x - p.x) + Math.abs(q.pos.z - p.z) < 26) at(q.pos, 0.35, 0.4);
  return m;
}
const mate = (T, P) => (P.mate ??= T.lanes.find((l) => l !== P && l.rd === P.rd && l.from === P.from && l.to === P.to) || 0); // the other lane
// over into the other lane of a wide road
function change(T, car, R) {
  const P = car.path, L = car.v.T.L / 2; if (P.lanes < 2 || car.cleared || car.ot || car.gx || P.len - car.s < 24 || car.s < 8 + L || car.v.T.L > 6) return false;
  const Q = mate(T, P), off = P.k ? R.lw : -R.lw; if (!Q || !free(T, car, off, -L - 5, L + 7)) return false;
  P.cars.splice(P.cars.indexOf(car), 1); car.path = Q; let i = 0; while (i < Q.cars.length && Q.cars[i].s < car.s) i++; Q.cars.splice(i, 0, car); car.oc = (car.oc || 0) - off; car.yo = 0; car.next = T.chooseNext(Q, car); return true;
}

// on the way to the side of the road and what happens there; returns false when it is over
function pullOver(T, car, h) {
  const U = car.pull, P = car.path, R = P && P.kind === 'lane' ? ROADTYPES[P.rd.type] : null, L = car.v.T.L / 2; U.t += h; car.yr = 0;
  if (U.go === undefined) { // look for room while rolling on slowly
    car.yt = 0.5; car.ycap = 6; if (!R) return true; const rest = P.stopS - car.s, inner = R.lanes > 1 && !P.k; aside(T, car, R); if (rest < 5 || ((rest < 14 || car.s < 7 + L) && U.t < 12)) return true; // too close to a junction: after it (they used to stop on the crossing)
    if (inner) { if (change(T, car, R) || U.t <= 6) return true; U.go = car.yo; } else U.go = R.lanes > 1 ? car.yo : -Math.max(0, room(T, car, R, -L - 1, L + 3 + car.speed));
  }
  if (!U.there) {
    car.yt = 0.5; car.ycap = 4.2; if (R && R.lanes < 2) U.go = Math.max(U.go, -Math.max(0, room(T, car, R, -L - 0.5, L + 1.5 + car.speed * 0.5))); car.yo = U.go; // somebody parks there after all: less far
    if (R && (Math.abs((car.oc || 0) - U.go) < 0.18 || U.t > 14)) { U.there = 1; U.s = 0; } return true;
  }
  car.yo = U.go; car.yt = 0.5; car.ycap = 4.2; car.still = true; U.s += h;
  if (U.flat) { if (U.s > 2.2 && car.speed < 0.1) { car.still = false; car.pull = null; T.g.traffic.driverOut(car.v); } return true; }
  const v = U.by, p = car.v.group.position, q = v.group.position, dx = q.x - p.x, dz = q.z - p.z, y = car.hwY || 0, on = v.siren && !v.dead && !v.stowed && dx * Math.sin(y) + dz * Math.cos(y) < 9 && Math.abs(dx * Math.cos(y) - dz * Math.sin(y)) < 14 && dx * dx + dz * dz < (U.bay && U.s < 14 ? 12100 : 900); // still behind me, or beside me
  U.gone = on ? 0 : (U.gone || 0) + h; const way = U.gone > (U.bay ? 0.8 : 2) || U.s > 60;
  if (way && (free(T, car, 0, -L - 4, L + 4, U.gone > 5 ? 0.7 : 1.6) || U.gone > 11)) { car.still = false; car.pull = null; car.yb = -7; car.yu = car.oc < -1.5 ? 9 : 0; car.yo = 0; car.yt = 0; return false; }
  return true;
}

// where to: against the median, against the kerb, or as far right as the parked cars allow
function aside(T, car, R) {
  const P = car.path, W = car.v.T.W / 2, L = car.v.T.L / 2;
  if (R.lanes > 1) car.yo = (P.k ? -1 : 1) * Math.max(0.2, R.lw / 2 - W + 0.24); else {
    let m = room(T, car, R, -L - 0.5, L + 2.5 + car.speed * 0.8); const c = R.lw / 2 - W + 0.3; if (m > c) m = Math.max(c, Math.min(2.2, room(T, car, R, -L - 0.5, L + 7 + car.speed * 1.6))); // into the parking lane only where it stays free for a while
    car.yo = -Math.max(0, m);
  }
}

// a bus beside a van leaves 2.4 metres between them: whoever is further back lets the other one go ahead
function beside(T, car, cap) {
  const P = car.path, Q = mate(T, P); if (!Q) return cap;
  for (const c of Q.cars) if (c.s >= car.s && c.s - car.s < (c.v.T.L + car.v.T.L) / 2 + 1 && c.v.T.W + car.v.T.W > 4.06) return Math.max(0.1, Math.min(cap, c.speed - 1.6));
  return cap;
}

const along = (rd, x, z) => (rd.axis === 'z' ? z : x);
// what this car hears. Fills `H`: 2 = make room for somebody behind (tail: right behind), 1 = somebody comes towards me, -1 = the horn is meant for the lane beside me
const H = { kind: 0, horn: false, d: 0, tail: null, by: null };
function listen(car, A) {
  const P = car.path, lane = P.kind === 'lane' ? P : null, rd = lane ? P.rd : P.from.rd, dir = lane ? P.dir : P.from.dir, p = car.v.group.position; H.kind = 0; H.tail = H.by = null; H.horn = false; H.d = 999;
  for (const s of A) {
    if (s.v === car.v) continue; const dx = p.x - s.x, dz = p.z - s.z; if (dx * dx + dz * dz > (s.R + 20) ** 2) continue; let ahead = dx * s.fx + dz * s.fz, side = dx * s.fz - dz * s.fx; const S = s.rd;
    if (!S) { const y = car.hwY || 0, same = Math.sin(y) * s.fx + Math.cos(y) * s.fz; if (ahead > -6 && ahead < s.R && Math.abs(side) < 9 && same > 0.5 && !s.horn) { H.kind = 2; H.d = Math.min(H.d, ahead); H.by = s.v; } continue; } // off the road (a car park, the beach)
    const to = along(S, s.fx, s.fz) > 0 ? 1 : -1;
    if (rd.axis === S.axis && Math.abs(rd.pos - S.pos) < 1) { // on my road. (Heron Way and Isla Way are one)
      ahead = (along(S, p.x, p.z) - along(S, s.x, s.z)) * to; side = S.axis === 'z' ? p.x - s.x : p.z - s.z; if (ahead < -6 || ahead > s.R) continue; const median = ROADTYPES[S.type].median;
      if (dir === to) {
        if (median && Math.sign((S.axis === 'z' ? s.x : s.z) - S.pos) !== Math.sign((S.axis === 'z' ? p.x : p.z) - S.pos)) continue; // he drives on the other side of the median
        if (s.horn && Math.abs(side) > 2.7) { if (Math.abs(side) < 5 && !H.kind) { H.kind = -1; H.horn = true; H.d = ahead; } continue; }
        if (ahead < H.d || H.kind < 2) { H.kind = 2; H.horn = s.horn; H.d = ahead; H.by = s.v; } if (!s.horn && ahead > 2 && ahead < NEAR && Math.abs(side) < 2.6 + Math.abs(car.oc || 0)) H.tail = s.v;
      } else { if (lane && !s.horn && car.next && car.next.turn === 'left' && P.stopS - car.s < 45) car.yx = 0.8; if (!median && H.kind < 1) { H.kind = 1; H.horn = s.horn; H.d = ahead; } }
    } else if (lane && !s.horn && P.stopS - car.s < 55) { const n = P.to, k = (along(S, n.x, n.z) - along(S, s.x, s.z)) * to; if (Math.abs((S.axis === 'z' ? n.x : n.z) - S.pos) < 1 && k > -3 && k < s.R) car.yx = 0.8; } // it is about to cross the junction in front of me
  }
}

export function giveWay(car, A, h, T) {
  if (car.yt > 0) car.yt -= h; if (car.yx > 0) car.yx -= h; if (car.yu > 0 && (car.yu -= h, !car.oc)) car.yu = 0;
  const P = car.path, R = P && P.kind === 'lane' ? ROADTYPES[P.rd.type] : null;
  if (A.length && !car.cop && P && (car.yq = (car.yq || 0) - h) <= 0) {
    car.yq = 0.12; listen(car, A); const k = H.kind;
    if (k) {
      car.yl ??= H.horn ? 0.25 + Math.random() * 0.5 : 0.1 + Math.random() * 0.5; car.yh = (car.yh || 0) + 0.12;
      if (car.yh >= car.yl) {
        const siren = !H.horn; car.yt = k === 1 ? 0.9 : siren ? 1.6 : 2.6; car.ycap = k === 1 ? (siren ? 6 : 99) : !siren ? 12 : H.d < 32 ? CREEP : H.d < 62 ? 6 : 9; car.yr = k === 2 || k < 0 ? 3 : 0;
        if (R && R.lanes > 1 && siren && k === 2) car.ycap = beside(T, car, car.ycap);
        if (!siren && k === 2) { car.hwW = Math.max(car.hwW || 0, 9.2); if (car.stopT > 0) car.stopT = 1; } // he stood there although he could go
        if (R && !car.pull && !(!siren && k === 2 && change(T, car, R))) {
          aside(T, car, R);
          const L = car.v.T.L / 2, bay = R.lanes < 2 && k === 2 && H.d > -2 && car.v.T.L < 6 && !car.ot && !(car.yb < 0) && car.s > 7 + L && P.stopS - car.s > 12 + car.speed; if (bay) { const m = room(T, car, R, -L - 1.5, L + 3.5 + car.speed * 1.5); if (m > 2.1 && open(T, car, m, R)) car.pull = { t: 0, by: H.by, go: -m, bay: 1 }; }
        }
      }
    } else if (car.yh && (car.yh = Math.max(0, car.yh - 0.08)) === 0) car.yl = undefined;
    if (H.tail) { car.yb = (car.yb || 0) + 0.12; if (car.yb >= LONG && !car.pull && !car.ot) car.pull = { t: 0, by: H.tail }; } else if (car.yb) car.yb = car.yb > 0 ? Math.max(0, car.yb - 0.08) : Math.min(0, car.yb + 0.12);
  } else if (car.yb && !A.length) car.yb = 0;
  if (car.flat && !car.pull) car.pull = { t: 0, flat: 1 };
  if (car.pull && T && pullOver(T, car, h)) return;
  if (!(car.yt > 0) || !P) { car.yo = car.yr = 0; return; }
  if (!R) { const F = P.from, w = ROADTYPES[F.rd.type]; car.yr = 0; car.yo = P.turn === 'straight' ? (w.lanes > 1 ? (F.k ? -0.7 : 0.7) : -0.8) : 0; car.ycap = 99; } // across a junction: straight on they stay where they are (they used to swing back into the middle there), and nobody dawdles
}

// nothing stands in the bay: a tree, a table, a road works fence
function open(T, car, m, R) {
  const p = car.v.group.position, y = car.hwY || 0, fx = Math.sin(y), fz = Math.cos(y), k = m + (car.oc || 0), L = car.v.T.L / 2, x = p.x - fz * k, z = p.z + fx * k, ph = T.g.physics; void R;
  for (const w of [0.6, -0.6]) if (ph.ray(x - fz * w - fx * (L + 0.5), p.y + 0.5, z + fx * w - fz * (L + 0.5), fx, 0, fz, 2 * L + 4 + car.speed, 1)) return false;
  return !ph.ray(p.x - fz, p.y + 0.5, p.z + fx, -fz, 0, fx, Math.max(0.2, k - 1 + car.v.T.W / 2), 1);
}
