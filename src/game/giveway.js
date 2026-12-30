// Sirens and horns: who wants to get past, and what the other drivers do about it. In the end a lane of 3.2 metres or more is free through the middle.
//   siren behind    from 70 to 150 m on, the faster it comes the sooner: the inner lane drives against the median, the outer one against the kerb. With one lane they stop in a free parking bay if one comes soon, or keep right,
//                   along the parked cars, slowly. In a queue at a red light everybody closes up and rolls a little over the line, because a car only gets aside while it rolls (what crosses there waits for the siren too)
//   siren right behind for three seconds or more    it is meant for me: find room at the side, stop there with the hazard lights on, and go on when it is over
//   siren ahead     the oncoming side slows down and keeps to its right (not behind a median)
//   siren across    wait before the junction, green light or not; whoever wants to turn left in front of it waits too
//   your horn       38 to 100 m ahead of you, the faster the further: over into the other lane if there is a gap, else to the side like for a siren
//   a flat tyre     the same way to the side; then the driver gets out
//   an errand       a taxi lets somebody out, a van delivers (kind 5, begun in habits.js): to the side, hazard lights, and on after a while
// Every driver decides ONCE (`car.way`): hear → over (out of the way) → back. What he has decided stays, whatever the siren does meanwhile: he goes over in one bend, stays there until it has
// been quiet for some seconds, and comes back in one bend, the first one first. (They used to work out a new place eight times a second, into every gap between two parked cars and out again.)
//   way.st: 'hear' (he has not understood yet) | 'over' | 'stay' (stands at the side) | 'wake' (follows it, the cheeky one) | 'back'   way.go: metres to the left (+) or right (-) of his lane   way.quiet: seconds since he heard it last
// For the rest of the traffic: car.yo = where he steers to, car.yt > 0 = he makes room, car.ycap = top speed meanwhile, car.yx = seconds he waits at the line, car.yr = metres he may roll over it,
// car.still = he stands at the side with the hazard lights on, car.yu = on the way back out of a parking bay, car.sig = the indicator he has put on (1 left, -1 right)
import { ROADTYPES } from '../world/citygen.js';
import { between } from './drivers.js';

const LONG = 3, NEAR = 17, CREEP = 3.4; // seconds and metres behind a car until its driver knows who is meant; crawling speed

// the road a siren drives on: in a junction the one that fits its direction
function roadOf(T, s) {
  const z = Math.abs(s.fz) > Math.abs(s.fx); let b = null, bd = 99;
  for (const r of T.g.city.roads) { if ((r.axis === 'z') !== z) continue; const d = Math.abs((z ? s.x : s.z) - r.pos), a = z ? s.z : s.x; if (d < r.half + 3 && d < bd && a > r.a0 - 12 && a < r.a1 + 12) { b = r; bd = d; } }
  return b;
}
const POOL = [];
export function alarms(T, h = 0) {
  const A = (T.loud ||= []), g = T.g, me = (T.me = g.player && g.player.state === 'car' ? g.player.vehicle : null); A.length = 0;
  for (const v of g.vehicles.list) {
    if (v.dead || v.stowed || !(v.siren || v === me)) continue; const own = v === me;
    if (own && v.horn) v.hornAt = T.time; const horn = own && !v.siren && T.time - (v.hornAt ?? -9) < 1.1; if (!v.siren && !horn) continue; // a tap is heard as well as a long one
    const sp = v.ai ? v.ai.speed : Math.abs(v.speed || 0); if (!own) { if (sp > 2.5) v.pushT = T.time; else if (!(T.time - (v.pushT ?? -99) < 6)) continue; } // standing with the lights on: nobody wants to get past. A short stop in the traffic does not count
    if (own && !horn) { v.calm = sp < 1 && Math.abs(v.throttle) < 0.2 ? (v.calm || 0) + h : 0; if (v.calm > 7) continue; }
    const s = (POOL[A.length] ||= {}), q = v.group.quaternion, p = v.group.position, x = 2 * (q.x * q.z + q.w * q.y), z = 1 - 2 * (q.x * q.x + q.y * q.y), l = Math.hypot(x, z) || 1;
    s.v = v; s.horn = horn; s.x = p.x; s.z = p.z; s.fx = x / l; s.fz = z / l; s.R = horn ? Math.min(100, 38 + sp * 2.8) : Math.min(150, 70 + sp * 3.6); s.rd = roadOf(T, s); A.push(s);
  }
  return A;
}

// is the strip `off` metres beside the lane of this car free, from `a` behind to `b` ahead of it? Whoever comes up fast from behind needs more room (`polite`: seconds)
export function free(T, car, off, a, b, polite = 1.6) {
  const p = car.v.group.position, y = car.path.kind === 'lane' ? car.path.yaw : car.hwY || 0, fx = Math.sin(y), fz = Math.cos(y), L = off - (car.oc || 0), me = car.speed;
  for (const v of T.g.vehicles.list) {
    if (v === car.v || v.stowed) continue; const q = v.group.position, dx = q.x - p.x, dz = q.z - p.z, w = dx * fx + dz * fz; if (w > b + v.T.L / 2 || w < a - 45 || Math.abs(dx * fz - dz * fx - L) > (car.v.T.W + v.T.W) / 2 + 0.2) continue;
    if (w > a - v.T.L / 2 - Math.max(0, ((v.kinematic ? v.kinSpeed || 0 : Math.abs(v.speed)) - me) * polite)) return false;
  }
  return true;
}
// how far this car can go to the right of the middle of its lane, from `a` to `b` metres along it: up to the parked cars, or the kerb. `people`: whoever stands in the road counts too
export function room(T, car, R, a, b, people = true) {
  const p = car.v.group.position, y = car.path.kind === 'lane' ? car.path.yaw : car.hwY || 0, fx = Math.sin(y), fz = Math.cos(y), W = car.v.T.W / 2, now = -(car.oc || 0), edge = R.lw / 2 + (R.lanes > 1 ? 0.24 : R.parking - 0.12); let m = edge - W;
  const at = (q, half, hl) => { const dx = q.x - p.x, dz = q.z - p.z, w = dx * fx + dz * fz; if (w < a - hl || w > b + hl) return; const r = dz * fx - dx * fz + now; if (r - half > now - 0.2 && r - half < m + W + 0.16) m = r - half - W - 0.16; }; // r: metres right of the lane
  for (const v of T.g.vehicles.list) if (v !== car.v && !v.stowed && v !== T.me && (!v.ai || !v.ai.path || v.ai.still)) { const g = v.group, k = v.T.L / 2 + 1; if (Math.abs((g.position.x - p.x) * fx + (g.position.z - p.z) * fz - (a + b) / 2) > (b - a) / 2 + k) continue; const q = g.quaternion, c = Math.min(1, Math.abs(2 * (q.x * q.z + q.w * q.y) * fx + (1 - 2 * (q.x * q.x + q.y * q.y)) * fz)), n = Math.sqrt(1 - c * c); at(g.position, (v.T.W * c + v.T.L * n) / 2, (v.T.L * c + v.T.W * n) / 2); } // (n: some stand askew)
  if (people && T.g.peds) for (const q of T.g.peds.list) if (q.alive && Math.abs(q.pos.x - p.x) + Math.abs(q.pos.z - p.z) < 26) at(q.pos, 0.35, 0.4);
  return m;
}
export const mate = (T, P) => (P.mate ??= T.lanes.find((l) => l !== P && l.rd === P.rd && l.from === P.from && l.to === P.to) || 0); // the other lane
// over into the other lane of a wide road. The car stays where it is: only its lane, and with it the place it steers to, is another one
export function change(T, car, R, ahead = 7, behind = 5) {
  const P = car.path, L = car.v.T.L / 2; if (P.lanes < 2 || car.cleared || car.ot || car.gx || P.len - car.s < 24 || car.s < 8 + L || car.v.T.L > 6) return false;
  const Q = mate(T, P), off = P.k ? R.lw : -R.lw; if (!Q || !free(T, car, off, -L - behind, L + ahead)) return false;
  P.cars.splice(P.cars.indexOf(car), 1); car.path = Q; let i = 0; while (i < Q.cars.length && Q.cars[i].s < car.s) i++; Q.cars.splice(i, 0, car); car.oc = (car.oc || 0) - off; car.yo = 0; car.next = T.chooseNext(Q, car); return true;
}
// nothing stands in the bay `ahead` metres further on: a tree, a table, a road works fence
function open(T, car, m, ahead) {
  const p = car.v.group.position, y = car.path.yaw, fx = Math.sin(y), fz = Math.cos(y), k = m + (car.oc || 0), L = car.v.T.L / 2, x = p.x - fz * k + fx * ahead, z = p.z + fx * k + fz * ahead, ph = T.g.physics;
  for (const w of [0.6, -0.6]) if (ph.ray(x - fz * w - fx * (L + 5), p.y + 0.5, z + fx * w - fz * (L + 5), fx, 0, fz, 2 * L + 7, 1)) return false;
  return !ph.ray(x + fz * k, p.y + 0.5, z - fx * k, -fz, 0, fx, Math.max(0.2, k - 0.2 + car.v.T.W / 2), 1);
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

// the way out for this driver, decided once: how far to the side, and the bay he will stop in, if there is one
function plan(T, car, W, R) {
  const P = car.path, B = car.v.T.W / 2, L = car.v.T.L / 2, rest = P.stopS - car.s; W.bay = 0;
  if (R.lanes > 1) { W.go = (P.k ? -1 : 1) * Math.max(0.2, R.lw / 2 - B + 0.24); return; } // against the median, against the kerb
  const far = Math.min(34, Math.max(8, rest)), m = room(T, car, R, -L - 0.5, L + far, false), side = R.lw / 2 - B + 0.12; W.go = -Math.max(0, m > side + 0.7 && W.kind === 2 && rest > 40 ? Math.min(2.3, m) : Math.min(side, m)); // along the parked cars; where nobody parks for a good stretch, over to the kerb
  if (W.kind !== 2 && W.kind !== 3 && !(W.kind === 5 && car.who.id === 'cabbie')) return; if (L > 3 || W.horn) return; // (a van has no time to look for a bay: it stops where it is)
  for (let x = Math.max(0, car.speed * 1.2); x < 26 && x + 15 + L < rest; x += 4) { // a gap at the kerb, long enough to swing in: at `x` he leaves the lane, 13 metres further on he stands in it
    if (car.s + x < 10 + L) continue; const m = room(T, car, R, x - 1, x + 13 + L + 1.5); if (m > 2.1 && open(T, car, m, x + 11)) { W.bay = m; W.from = car.s + x; W.at = car.s + x + 13; return; }
  }
}

// a bus beside a van leaves 2.4 metres between them: whoever is further back lets the other one go ahead
function beside(T, car, cap) {
  const P = car.path, Q = mate(T, P); if (!Q) return cap;
  for (const c of Q.cars) if (c.s >= car.s && c.s - car.s < (c.v.T.L + car.v.T.L) / 2 + 1 && c.v.T.W + car.v.T.W > 4.06) return Math.max(0.1, Math.min(cap, c.speed - 1.6));
  return cap;
}

export const start = (car, kind, horn, by, d = 99) => (car.way = { st: 'hear', kind, horn, by, d, t: 0, quiet: 0, go: 0, bay: 0, slow: between(car.who.slow, Math.random()) * (horn ? 0.6 : 1) * Math.max(0.45, Math.min(1, d / 70)), hold: 1.2 + Math.random() * 1.6, mood: Math.random() });
const done = (car) => { if (car.way && car.way.kind === 5) car.v.sys.game.traffic.habits.over(car); car.way = null; car.yo = car.yt = car.yr = 0; car.still = false; car.sig = 0; };

export function giveWay(car, A, h, T) {
  if (car.yx > 0) car.yx -= h; if (car.yu > 0 && (car.yu -= h, !car.oc)) car.yu = 0; const P = car.path; if (!P) return; let W = car.way;
  if (car.flat && !(W && W.kind === 4)) { W = start(car, 4, false, null); W.slow = 0.2; }
  if ((A.length || W) && !car.cop && (car.yq = (car.yq || 0) - h) <= 0) {
    car.yq = 0.12; H.kind = 0; H.tail = null; if (A.length) listen(car, A); const k = H.kind;
    if (k && W && W.kind === 5 && W.st !== 'stay') { done(car); W = null; } if (k && !W && !(k < 0 && !P.rd)) W = start(car, k, H.horn, H.by, H.d);
    if (W && W.kind < 4) {
      if (k) { W.quiet = 0; W.d = H.d; W.by = H.by || W.by; if (k === 2 && W.kind < 2 && W.st !== 'back') { W.kind = 2; W.horn = H.horn; if (W.st === 'over') W.new = 1; } else if (!H.horn) W.horn = false; } else W.quiet += 0.12;
      if (H.tail && H.tail !== W.forgot) { W.tail = (W.tail || 0) + 0.12; if (W.tail >= LONG && W.kind === 2 && !car.ot) { W.kind = 3; W.new = 1; W.by = H.tail; } } else if (W.tail) W.tail = Math.max(0, W.tail - 0.06);
    }
  }
  if (!W) { if (car.yt > 0) car.yt = car.yo = car.yr = 0; return; } W.t += h;
  const R = P.kind === 'lane' ? ROADTYPES[P.rd.type] : null, L = car.v.T.L / 2;

  if (W.st === 'hear') { // he has not understood yet, or he looks for where it comes from
    car.yo = 0; if (W.quiet > 0.7 && W.kind < 4) return done(car); if (W.t < W.slow || (!R && P.turn !== 'straight')) return;
    if (!R || car.s < 2) return; if (W.horn && W.kind === 2 && car.speed > 3 && P.stopS - car.s > 45 && W.d > 3.4 * Math.max(2, (W.by ? Math.abs(W.by.speed || 0) : 0) - car.speed) && change(T, car, R)) { done(car); car.yh = T.time; return; } if (car.yh && W.horn && T.time - car.yh < 5) return done(car);
    plan(T, car, W, R); W.st = 'over'; W.t = 0;
    const m = W.mood, who = car.who, siren = !W.horn && W.kind === 2; W.first = siren && who.hot < 0.2 && m < 0.07 ? 3 : m < 0.4 ? 1 : m < 0.8 ? 2 : 0; W.pre = [0, 0.5, 0.6, 1.5 + who.slow[1]][W.first]; // what he does first: he stands on the brake, he indicates, or he has no idea what to do and stops where he is
  }

  if (W.st === 'over') {
    if (P.kind === 'conn' && (P.turn !== 'straight' || W.kind === 5)) { done(car); return; } // he turns off: that is the best way to make room
    if (W.new && R) { W.new = 0; const was = W.go, bay = W.bay; if (!bay || W.at < car.s) { plan(T, car, W, R); if (!W.bay) W.go = Math.sign(W.go) * Math.max(Math.abs(W.go), R.lanes > 1 ? 0 : Math.min(Math.abs(was), 1)); } }
    if (R && W.rd !== P.id) { W.rd = P.id; if (R.lanes > 1) W.go = (P.k ? -1 : 1) * Math.abs(W.go); else if (W.bay && W.at !== undefined && W.lane !== undefined && W.lane !== P.id) W.bay = 0; W.lane = P.id; }
    if (R && R.lanes < 2 && (W.look = (W.look || 0) - h) <= 0) { W.look = 0.25; const m = room(T, car, R, -L - 0.3, L + 5 + car.speed * 1.1, false); if (!(W.bay && car.s > W.from - 1) && m < -W.go - 0.05) W.go = -Math.max(0, m); } // somebody has parked there meanwhile: less far
    const bay = W.bay && car.s >= W.from - 0.5, stop = W.kind > 2 && !W.bay && R && P.stopS - car.s > 5 && Math.abs((car.oc || 0) - W.go) < 0.2 && car.s > 7 + L;
    car.yo = bay ? -W.bay : W.go; car.yt = 0.3; car.yr = W.kind === 2 || W.kind < 0 ? (W.horn ? 4 : 6) : 0;
    if (W.pre > 0) { W.pre -= h; car.yo = 0; car.sig = W.first === 2 ? Math.sign(W.go) : W.first === 3 ? (W.pre % 0.9 < 0.45 ? 1 : -1) : 0; if (W.first !== 2) { car.ycap = W.first === 3 ? 0 : 1.5; return; } } else car.sig = 0;
    if (W.kind === 2 && !W.horn && !W.past && W.d < -1 && W.quiet < 0.2) { W.past = 1; if (car.who.hot > 0.5 && W.mood > 0.45 && R && R.lanes < 2 && W.by && Math.abs(W.by.speed || 0) > 6) { W.st = 'wake'; W.t = 0; car.sig = 0; return; } }
    const siren = !W.horn, near = W.d; let cap = W.kind === 1 ? (siren ? 6.5 : 99) : W.kind < 0 ? 99 : W.kind > 2 ? 4.2 : !siren ? 12 : near < 32 ? CREEP : near < 62 ? 6 : 9;
    if (W.bay && R) { const left = W.at - car.s; cap = Math.min(cap === CREEP ? 4.6 : cap, left < 0.4 ? 0 : Math.sqrt(2 * 1.5 * left) + 0.5); if (left < 0.5 || (left < 4 && car.speed < 0.1)) { W.st = 'stay'; W.t = 0; } } // rolls to its place
    else if (stop) { W.st = 'stay'; W.t = 0; }
    if (R && R.lanes > 1 && siren && W.kind === 2) cap = beside(T, car, cap); car.ycap = cap;
    if (!siren && W.kind === 2) { car.hwW = Math.max(car.hwW || 0, 9.2); if (car.stopT > 0) car.stopT = 1; } // he stood there although he could go
    if (W.kind < 4 && W.quiet > W.hold && back(T, car, W, L)) return; if (W.kind === 4 && W.t > 25) { W.st = 'stay'; W.t = 0; }
    return;
  }

  if (W.st === 'stay') { // at the side: the hazard lights are on
    car.yo = W.bay ? -W.bay : W.go; car.yt = 0.3; car.ycap = 4.2; car.yr = 0; car.still = true;
    if (W.kind === 5) { if (!W.out && W.t > 1) T.habits.arrived(car); if (W.t > W.dur && !(W.man && W.t < 45) && back(T, car, W, L)) { T.habits.over(car); car.still = false; } return; }
    if (W.kind === 4) { if (W.t > 2.2 && car.speed < 0.1) { done(car); T.driverOut(car.v); } return; }
    if (W.kind === 3) { const v = W.by, p = car.v.group.position, q = v.group.position, on = v.siren && !v.dead && !v.stowed && (p.x - q.x) ** 2 + (p.z - q.z) ** 2 < 900; if (!on || W.t > 40) { W.kind = 2; W.quiet = Math.max(W.quiet, on ? 9 : 0.8); W.forgot = v; W.tail = 0; } return; } // it was meant for him: he waits until it is gone
    if (W.quiet > W.hold && (back(T, car, W, L) || W.quiet > 14)) { car.still = false; } else if (W.t > 45 && back(T, car, W, L)) car.still = false; return;
  }

  if (W.st === 'wake') { // a selfish one: right behind the siren, down the middle that it has opened, past everybody who still waits at the side
    const v = W.by, p = car.v.group.position, q = v.group.position, d = Math.hypot(p.x - q.x, p.z - q.z); car.yt = 0; car.yr = 0; car.ycap = 99; car.hwPan = 0.5;
    if (!R || !v.siren || v.dead || v.stowed || d > 60 || W.t > 14 || P.stopS - car.s < 26) { W.st = 'back'; W.t = 0; W.kind = 0; } else car.yo = 1.25; return;
  }

  if (W.st === 'back') { car.yo = car.yt = car.yr = 0; if (Math.abs(car.oc || 0) < 0.06) done(car); else if (W.quiet < 0.2 && W.d < 60 && W.kind === 2 && !W.again && W.t < 2.2 && R && Math.abs(car.oc) > 0.6 * Math.abs(W.go)) { W.again = 1; W.st = 'over'; W.t = 0; W.bay = 0; W.go = Math.max(-1, Math.min(1, W.go)); } } // another one comes right behind
}

// back into the lane, the first one first, when nobody comes
function back(T, car, W, L) {
  const P = car.path, i = P.cars.indexOf(car), a = P.cars[i + 1]; if (a && a.way && a.way.st !== 'back' && a.way.st !== 'hear' && a.s - car.s < 24 && W.quiet < 7 && !(a.way.kind > 2)) return false; // (he waits for the one in front of him)
  if (!free(T, car, 0, -L - 3, L + 1, W.quiet > 6 ? 0.7 : 1.5) && W.quiet < 12) return false; W.st = 'back'; W.t = 0; car.still = false; car.yu = car.oc < -1.5 ? 9 : 0; car.tight = car.yu > 0 && P.kind === 'lane' && room(T, car, ROADTYPES[P.rd.type], L, L + 7, false) < -car.oc - 0.3; car.yo = car.yt = car.yr = 0; return true;
}
