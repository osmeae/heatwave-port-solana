// Plans that close the road: a car across the lane, a wall of cars with a way through, a car trailer that was left there with its ramp down, a crossing that is shut before his eyes,
// two cars that drive side by side and get slower and slower.
import { clamp, crews, eta, flying, junction, left, along, mark, nameOf, off, parked, rnd, stand, steer, struck } from './kit.js';
import { trailerAt } from './props.js';

// how a wall was passed: over it, through it, or between the cars
const how = (S) => (S.air ? 'FLEW OVER THE BLOCK' : S.bump ? 'SMASHED THROUGH' : 'THREADED THE BLOCK');
// a place on his road where a wall can stand: beyond the next junction, so that he can turn off, not on a crossing, not where he sees it appear
function site(ctx, len = 0) {
  const { W, D } = ctx; if (!W || W.sp < 9) return null; const lo = Math.max(150, W.sp * 5.2);
  for (let s = lo + len; ; s += 7) { if (s > W.end - 25 || s > 420) return null; if (W.nodes.some((j) => Math.abs(j.d - s) < 24 + len * 0.6)) continue; const p = D.ahead.at(W, s, 3); if (s < 268 && D.ahead.seen(p.x, p.z)) continue; if (!W.nodes.some((j) => j.d > 40 && j.d < s - 20) && s < 300) continue; return s; }
}
// where cars of a wall stand: [metres right of the middle, turned by, metres further on]. The lanes between the parked cars, or his half of an avenue
function places(W, kind) {
  const wide = W.r.type === 'avenue', m = wide ? 5 : 0, e = rnd() < 0.5 ? 1 : -1;
  if (kind === 'gap') return { L: [[m + e * 1.15, 1.35 * e, 0]], gap: m - e * 2.6 };
  return wide ? { L: [[m + 2.05, 1.15, 0], [m - 2.05, -1.15, 0.6]], gap: m } : { L: [[1.3, 1.35, 0], [-1.3, -1.35, 5]], gap: 0 }; // nose to nose, the weak point is the middle; between parked cars one behind the other
}
function wall(S, ctx, kind, s, type) {
  const { W, D } = ctx, q = places(W, kind), yaw = D.ahead.yaw(W), cars = []; S.s = s; S.gap = q.gap;
  for (const [k, turn, on] of q.L) { const u = D.put(D.ahead.at(W, s + on, k), yaw + turn, parked, { box: [W, 1.6, 2.4], crew: D.P.lean ? 1 : 2, type }); if (!u) { for (const c of cars) D.P.removeUnit(c); return false; } u.rb = 1; cars.push(u); S.units.push(u); }
  S.block = D.C.addBlock({ r: W.r, s: W.a + W.dir * s, dir: W.dir, cars, ...D.ahead.at(W, s, q.gap) });
  mark(S, D.ahead.at(W, s, W.r.type === 'avenue' ? 5 : 0), 'wall', 'ROADBLOCK'); return true;
}
function wallTick(S, dt, D) {
  const l = left(S, D, S.s); crews(S, D, l, S.then); if (!S.lit && l < 260) { S.lit = 1; for (const u of S.units) u.v.siren = true; }
  if (l < 26 && l > -14) { if (flying(D)) S.air = 1; if (struck(S, D, 3)) S.bump = 1; } if (l < -9 && !off(S, D)) { S.how = how(S); return 'beat'; }
  if (off(S, D) && l > 12) return 'miss'; if (along(S, D) < -6 && l > 25) return 'miss'; if (l < 30 && D.P.speed() < 1.5) { S.stop = (S.stop || 0) + dt; if (S.stop > 2.5) return 'hit'; } else S.stop = 0;
}

export const blocks = {
  // one star: an old sergeant, his car across the lane, and a hand in the air
  halt: {
    stars: [1, 2], won: 'WAVED AT BELLAMY', w: (c) => (c.w === 1 ? 1.2 : 0.3),
    begin(S, c) {
      const { W, D } = c, s = site(c); if (!s || D.P.units.some((u) => u.id === 'bellamy') || !D.hire(1)) return false; const k = W.r.type === 'avenue' ? 6.1 : 1.6, u = D.put(D.ahead.at(W, s, k), D.ahead.yaw(W) + 1.35, parked, { box: [W, 1.6, 2.4], who: 'bellamy', crew: 1 }); if (!u) return false;
      u.rb = 1; u.halt = 1; S.units.push(u); S.s = s; S.gap = 0; S.block = D.C.addBlock({ r: W.r, s: W.a + W.dir * s, dir: W.dir, cars: [u], ...D.ahead.at(W, s, k) }); S.then = (o) => { if (o) { const p = D.ahead.at(W, s - 7, k); o.job = 'halt'; o.jobAt = { x: p.x, z: p.z }; S.man = o; } };
      mark(S, D.ahead.at(W, s, k), 'wall', 'POLICE STOP'); D.C.voice('Bellamy', 'I will stop them. I will simply raise my hand.', 1, 3); return true;
    },
    tick: (S, dt, D) => { const r = wallTick(S, dt, D); if (r === 'beat') S.how = S.bump ? 'SMASHED THROUGH' : 'WAVED AT BELLAMY'; return r; },
    end(S) { const o = S && S.man; if (o && o.job === 'halt') { o.job = null; if (o.c) o.c.after = o.was || null; } }, // he goes back to his car when it is over
  },
  // two cars nose to nose, or one car and a hole beside it
  wall: {
    stars: [3, 5], won: 'THROUGH THE BLOCK', w: () => 1,
    begin(S, c) { const { W, D } = c, s = site(c), gap = rnd() < 0.55; if (!s || !D.hire(gap ? 1 : 2)) return false; if (!wall(S, c, gap ? 'gap' : 'weak', s, gap && c.w > 3 ? 'swat' : 'police')) return false; S.line = W.r.isle ? 'Close the bridge! Nobody gets across!' : gap ? `Roadblock on ${nameOf(W.r)}. Mind the hole beside the car!` : `Roadblock on ${nameOf(W.r)}. Bumper to bumper!`; return true; },
    tick: wallTick,
  },
  // the same wall, but somebody left a car trailer in front of it. With the ramp down
  ramp: {
    stars: [3, 5], won: 'FLEW OVER THE BLOCK', w: (c) => (c.W && c.W.sp > 15 && !c.W.r.isle && !c.P.lean ? 1.3 : 0),
    begin(S, c) {
      const { W, D } = c, s = site(c, 14); if (!s || !D.hire(2)) return false; const k = W.r.type === 'avenue' ? 5 : 0, at = D.ahead.at(W, s - 15.5, k); if (!D.ahead.freeBox([W, 6.5, 1.7], at)) return false; if (!wall(S, c, 'weak', s)) return false; S.tow = trailerAt(D.g); S.tow.put(at.x, at.y, at.z, D.ahead.yaw(W)); S.block.tow = S.tow;
      S.line = pickLine(['Who left that trailer there? With the ramp DOWN?!', 'Roadblock is up. Why is there a ramp in front of it?', 'Move that trailer! Move it NOW!']); mark(S, D.ahead.at(W, s - 15, k), 'ramp', 'ROADBLOCK WITH A RAMP'); return true;
    },
    tick: wallTick,
  },
  // a crossing is shut before his eyes: from both side streets a car shoots out and stops across the road. The streets they came from are open now
  shut: {
    stars: [2, 5], won: 'SLIPPED THE GATE', w: () => 1.1,
    begin(S, c) {
      const { W, D } = c, q = junction(c, 5, 13, 2, 24); if (!q || !D.hire(2)) return false; S.j = q.j; S.s = q.j.d + 13; const wide = W.r.type === 'avenue';
      for (const p of q.s) { const end = D.ahead.at(W, S.s, wide ? (p.e > 0 ? 6.6 : 3) : p.e * 2.5); let u = null; u = D.put(p, p.yaw, (u, h) => gate(S, u, h, end, p, W), { crew: 2 }); if (!u) return false; S.units.push(u); }
      S.line = `Shut the crossing at ${nameOf(q.j.c)}. Both sides, on my word!`; mark(S, D.ahead.at(W, S.s, wide ? 5 : 0), 'wall', 'THEY SHUT THE CROSSING'); return true;
    },
    tick(S, dt, D) {
      const l = left(S, D, S.s); if (!S.go) { if (eta(S, D, S.s) < 4.6) { S.go = 1; S.goT = S.t; for (const u of S.units) u.v.siren = true; D.say('NOW! Shut it!'); } else if (off(S, D)) return 'miss'; return; }
      if (l < 20 && struck(S, D, 3)) S.bump = 1; if (l < -8 && !off(S, D)) { S.how = S.bump ? 'SMASHED THROUGH' : flying(D) ? 'FLEW OVER THE BLOCK' : 'SLIPPED THE GATE'; return 'beat'; }
      if (off(S, D)) return (S.how = 'TOOK THE SIDE STREET') && 'beat'; if (S.t - S.goT > 9 || along(S, D) < -5) return D.P.speed() < 4 ? 'hit' : 'miss';
    },
  },
  // two cars turn out in front of him, one in each lane, and get slower and slower
  roll: {
    stars: [2, 5], won: 'BROKE THE WALL', w: (c) => (c.W && c.W.end > 330 && c.W.sp > 12 ? 1 : 0),
    begin(S, c) {
      const { W, D } = c, q = junction(c, 5, 13, 2, 23); if (!q || W.end - q.j.d < 180 || !D.hire(2)) return false; S.j = q.j; S.s = q.j.d; const wide = W.r.type === 'avenue'; S.lane = wide ? [6.7, 3.4] : [2.1, -2.1];
      q.s.forEach((p, i) => { p.e > 0 ? (p.k = S.lane[0]) : (p.k = S.lane[1]); const u = D.put(p, p.yaw, (u, h) => roller(S, D, u, h, p, W), { crew: 2 }); if (u) S.units.push(u); }); if (S.units.length < 2) return false;
      S.line = pickLine(['Two cars in front of them. Slow them down, side by side.', 'Moving roadblock. Nobody gets past you two!']); mark(S, D.ahead.at(W, S.s, 0), 'pair', 'MOVING ROADBLOCK'); return true;
    },
    tick(S, dt, D) {
      const me = D.P.body(), a = D.ahead.gone(S.W, me); if (!S.go) { if (eta(S, D, S.s) < 5) { S.go = 1; S.goT = S.t; for (const u of S.units) u.v.siren = true; } else if (off(S, D)) return 'miss'; return; }
      const L = S.units.filter((u) => !u.out && !u.v.dead); if (!L.length) { S.how = 'WRECKED THE WALL'; return 'beat'; } const u0 = L[0].v.group.position; S.mark.x = u0.x; S.mark.z = u0.z; const lead = Math.max(...L.map((u) => D.ahead.gone(S.W, u.v.group.position)));
      if (a > lead + 5 && !off(S, D)) return (S.how = 'BROKE THE WALL') && 'beat'; if (off(S, D) && a > S.s - 12) return (S.how = 'TOOK THE SIDE STREET') && 'beat'; if (off(S, D)) return 'miss';
      if (D.P.speed() < 3 && lead - a < 26) { S.stop = (S.stop || 0) + dt; if (S.stop > 1.6) return 'hit'; } else S.stop = 0; if (S.t - S.goT > 21) return 'off';
    },
  },
};
const pickLine = (L) => L[Math.floor(rnd() * L.length)];

// one half of the gate: straight out of the street, across the road, stop
function gate(S, u, h, end, p, W) {
  const v = u.v; if (!S.go) return stand(v); const q = v.group.position, d = Math.hypot(end.x - q.x, end.z - q.z), late = S.t - S.goT;
  if (u.shut || d < 3.2 || late > 5) { u.shut = 1; stand(v); v.handbrake = true; return; } const near = Math.hypot(p.x - q.x, p.z - q.z) < 9; steer(u, near ? q.x + p.hx * 9 + W.fx * 1.5 : end.x, near ? q.z + p.hz * 9 + W.fz * 1.5 : end.z, Math.min(15, 2.5 + Math.sqrt(11 * Math.max(0, d - 2.5))), h);
}
// one half of the moving wall: round the corner into its lane, then slower and slower; it leans over to the side where he tries it
function roller(S, D, u, h, p, W) {
  const v = u.v; if (!S.go) return stand(v); const q = v.group.position, a = D.ahead.gone(W, q), me = D.P.body(), b = D.ahead.gone(W, me), t = S.t - S.goT, turn = a < S.s + 5; if (turn && t < 4.5) { const o = D.ahead.at(W, S.s + 13, p.k), near = Math.hypot(p.x - q.x, p.z - q.z) < 8; steer(u, near ? q.x + p.hx * 9 : o.x, near ? q.z + p.hz * 9 : o.z, 9.5, h); return; }
  const wide = W.r.type === 'avenue', his = D.ahead.side(W, me), k = clamp(p.k + clamp(his - p.k, -1.7, 1.7) * (a - b < 40 ? 0.6 : 0), wide ? 2.7 : -4, wide ? 7.4 : 4), o = D.ahead.at(W, a + 9 + v.speed * 0.5, k), want = t < 7 ? 16 : Math.max(5, 16 - (t - 7) * 1.15);
  const other = S.units.find((w) => w !== u && !w.out), gap = other ? D.ahead.gone(W, other.v.group.position) - a : 0; steer(u, o.x, o.z, clamp(a - b > 55 ? Math.min(want, 9) : want + clamp(gap, -3, 3), 3, 24), h); // (they wait for him, and for each other)
}
