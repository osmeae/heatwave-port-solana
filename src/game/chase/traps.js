// Plans that try to hit him, puncture him or fool him: two cars out of the side streets, one that comes too early, spikes thrown across the lane, an unmarked car in the traffic,
// the armoured truck head-on, a push at the back wheel, silence before a trap, fast interceptors, and the duel with the detective.
import { CHIEF, pick } from './crew.js';
import { along, clamp, crews, eta, flat, junction, left, mark, nameOf, off, parked, pullOut, rnd, stand, steer, struck } from './kit.js';
import { beacon } from './props.js';

// out of the side street straight at the place where he will be
function charge(S, D, u, h, p) {
  const v = u.v; if (!S.go || (u.wait || 0) > S.t - S.goT) return stand(v); const q = v.group.position, l = Math.hypot(S.aim.x - q.x, S.aim.z - q.z), past = (q.x - S.aim.x) * p.hx + (q.z - S.aim.z) * p.hz > 0;
  if (past || u.past) { if (!u.past) { u.past = 1; u.pastT = 0; } u.pastT += h; if (u.pastT > 1.1) { D.free(u); u.lured = 1; return; } v.throttle = 0; v.brake = 0.6; v.steer = u.pastT < 0.5 ? (p.e > 0 ? -0.8 : 0.8) : 0; v.handbrake = u.pastT < 0.7; return; }
  steer(u, l > 9 ? S.aim.x : q.x + p.hx * 9, l > 9 ? S.aim.z : q.z + p.hz * 9, 32, h);
}
const aimAt = (S, D) => { const k = clamp(D.ahead.side(S.W, D.P.body()), -7, 7); S.aim = D.ahead.at(S.W, S.s, k); };

export const traps = {
  pincer: {
    stars: [2, 5], won: 'ESCAPED THE PINCER', w: (c) => (c.W && c.W.sp > 11 ? 1.2 : 0),
    begin(S, c) {
      const { D } = c, q = junction(c, 4.2, 11, 2, 25) || (c.quiet && junction(c, 3.4, 11, 1, 25)); if (!q || !D.hire(q.s.length)) return false; S.j = q.j; S.s = q.j.d; aimAt(S, D);
      for (const p of q.s) { const u = D.put(p, p.yaw, (u, h) => charge(S, D, u, h, p)); if (!u) return false; S.units.push(u); u.wait = u.who ? rnd() * 0.55 * u.who.err : 0; } S.tGo = 2.75; S.line = `Left and right at ${nameOf(q.j.c)}. Wait for it…`; mark(S, D.ahead.at(c.W, S.s, 0), 'pincer', 'TRAP AT THE CROSSING'); return true;
    },
    tick(S, dt, D) {
      const l = left(S, D, S.s); if (!S.go) { aimAt(S, D); if (l > 0 && eta(S, D, S.s) < S.tGo) { S.go = 1; S.goT = S.t; for (const u of S.units) { u.v.siren = true; u.lured = 1; } D.say(pick(['NOW!', 'GO! GO!', 'Take them!'])); } else if (off(S, D)) return 'miss'; else if (S.t > 14) return 'off'; return; }
      if (struck(S, D, 5)) S.hit = 1; if (S.hit && D.P.speed() < 5) return 'hit'; if (l < -16 && !off(S, D)) { S.how = S.hit ? 'SURVIVED THE PINCER' : 'ESCAPED THE PINCER'; return 'beat'; }
      if (off(S, D) && l > 12) return 'miss'; if (S.t - S.goT > 5.5) { S.how = 'LET THEM CRASH'; return S.hit ? 'hit' : 'beat'; }
    },
  },
  // Pim has an idea. The moment is never right
  dash: {
    stars: [1, 2], won: 'PIM MISSED', w: (c) => (c.W && c.W.sp > 9 ? 1.2 : 0),
    begin(S, c) {
      const { D } = c, q = junction(c, 4.2, 12, 1, 25); if (!q || D.P.units.some((u) => u.id === 'pim') || !D.hire(1)) return false; S.j = q.j; S.s = q.j.d; aimAt(S, D); const p = q.s[Math.floor(rnd() * q.s.length)], u = D.put(p, p.yaw, (u, h) => charge(S, D, u, h, p), { who: 'pim', crew: 1 }); if (!u) return false;
      S.units.push(u); S.tGo = rnd() < 0.5 ? 4.3 : 1.7; D.C.voice('Pim', pick(['I will wait here and surprise them!', 'Nobody told me to, but I have a plan!', 'Watch this, Sergeant!']), 1, 3); mark(S, D.ahead.at(c.W, S.s, 0), 'pincer', 'SOMEBODY WAITS AT THE CROSSING'); return true;
    },
    tick(S, dt, D) {
      const l = left(S, D, S.s); if (!S.go) { aimAt(S, D); if (l > 0 && eta(S, D, S.s) < S.tGo) { S.go = 1; S.goT = S.t; for (const u of S.units) { u.v.siren = true; u.lured = 1; } D.C.voice('Pim', S.tGo > 3 ? 'NOW! …Oh. Too early?' : 'NOW! …Oh. Too late?', 1, 3); } else if (off(S, D)) return 'miss'; else if (S.t > 14) return 'off'; return; }
      if (struck(S, D, 5)) S.hit = 1; if (l < -16 && !off(S, D)) return 'beat'; if (off(S, D) && l > 12) return 'miss'; if (S.t - S.goT > 6) return S.hit ? 'hit' : 'beat';
    },
  },
  // an officer at the kerb, a car behind him, and a strip of spikes that flies across the lane at the last moment. The other lane is free
  spikes: {
    stars: [2, 5], won: 'DODGED THE SPIKES', w: (c) => (c.g.player.vehicle.T.solid || c.g.player.vehicle.hwFlat ? 0 : 1.1),
    begin(S, c) {
      const { W, D } = c; if (!W || W.sp < 10 || !D.hire(1)) return false; let s = 0; for (let q = Math.max(150, W.sp * 5); q < 340 && q < W.end - 20; q += 3) { const p = D.ahead.at(W, q, W.r.half - 1.2); if (!W.nodes.some((j) => Math.abs(j.d - q) < 17) && (q > 265 || !D.ahead.seen(p.x, p.z)) && D.ahead.freeBox([W, 2.7, 1], p)) { s = q; break; } } if (!s) return false;
      const u = D.put(D.ahead.at(W, s, W.r.half - 1.2), D.ahead.yaw(W) + 0.25, parked, { box: [W, 2.7, 1], crew: 1 }); if (!u) return false; u.rb = 1; S.units.push(u); S.s = s - 5; S.block = D.C.addBlock({ r: W.r, s: W.a + W.dir * s, dir: W.dir, cars: [u], ...D.ahead.at(W, s, W.r.half - 1.2) });
      S.then = (o) => { S.man = o; if (o) { o.job = 'spikes'; o.jobAt = D.ahead.at(W, S.s, W.r.half + 0.2); } };
      S.line = pick([`Spikes on ${nameOf(W.r)}, right lane. Throw them late!`, 'Officer with spikes ahead. Right side of the road!']); mark(S, D.ahead.at(W, S.s, 3), 'spikes', 'SPIKES, RIGHT LANE'); return true;
    },
    tick(S, dt, D) {
      const l = left(S, D, S.s), v = D.g.player.vehicle, W = S.W; crews(S, D, l, S.then); if (!S.lit && l < 240) { S.lit = 1; S.units[0].v.siren = true; }
      if (!S.thrown) { if (off(S, D)) return 'miss'; if (eta(S, D, S.s) < 2.9 && l > 0) { S.thrown = 1; const wide = W.r.type === 'avenue', o = S.man && S.man.alive && S.man.state !== 'down'; if (!o) { S.how = 'NOBODY LEFT TO THROW'; return 'beat'; } S.man.job = 'throw'; S.man.jobT = 0; S.strip = D.C.strips.throw(D.ahead.at(W, S.s, W.r.half - 0.4), D.ahead.at(W, S.s, wide ? 4.7 : -0.35), W.Z); D.C.voice(S.units[0].who ? S.units[0].who.n : CHIEF, pick(['Spikes out!', 'Strip is down!']), 1, 3); } return; }
      if (S.strip && S.strip.hit === v) { S.how = ''; return 'hit'; } if (l < -7) { S.how = off(S, D) ? 'WENT ROUND THE SPIKES' : 'DODGED THE SPIKES'; return 'beat'; } if (off(S, D) && l > 10) return 'miss'; if (S.t > 30) return 'off';
    },
    end() { if (this.man) this.man.job = null; if (this.strip) this.strip.old = 1; },
  },
  // the friendly car beside him was one of theirs all the time
  undercover: {
    stars: [2, 5], won: 'SHOOK OFF THE UNMARKED CAR', w: (c) => (c.sp > 9 ? 1.1 : 0),
    begin(S, c) {
      const { W, D, g } = c; if (!W || !D.hire(1)) return false; let b = null, bs = 1e9; const me = D.P.body();
      for (const q of g.traffic.cars) { const v = q.v; if (q.cop || q.crashed || !q.path || v.mission || v.T.L > 5.3 || v.type === 'taxi' || v.siren) continue; const o = v.group.position, a = D.ahead.gone(W, o), f = v.forward(); if (a < 14 || a > 125 || !D.ahead.on(W, o, 0) || f.x * W.fx + f.z * W.fz < 0.9) continue; const s = Math.abs(a - 45); if (s < bs) { bs = s; b = q; } }
      let u = null, sp0 = 11, q = null; if (b) { const v = b.v; g.traffic.removeCar(b); v.ai = null; v.makeDynamic(); v.isPolice = v.police = true; v.siren = false; u = D.P.makeUnit(v, 2); sp0 = Math.max(9, v.speed); }
      else { q = junction(c, 3.4, 9, 1, 24); const T = ['sedan', 'cuv', 'suv', 'estate'].filter((t) => g.vehicles.ready(t)); if (!q) return false; S.s = q.j.d; u = D.put(q.s[0], q.s[0].yaw, null, { type: T[Math.floor(rnd() * T.length)] || 'sedan' }); if (!u) return false; } // nobody suitable in the traffic: it turns out of a street in front of him like anybody else
      u.unmarked = 1; S.units.push(u); S.u = u; u.hull = u.hull0 = 90;
      u.order = (u, h) => { if (S.go) return g.player.vehicle ? S.press(u, h) : stand(u.v); if (q && !S.in) { const l = S.s - D.ahead.gone(S.W, D.P.body()); if (l > 70 && !S.out) return stand(u.v); S.out = 1; if (!pullOut(D, S.W, S.s, q.s[0], u, h, 9.5)) return; S.in = 1; } const a = D.ahead.gone(S.W, u.v.group.position), p = D.ahead.at(S.W, a + 14, S.W.r.type === 'avenue' ? 5 : 2); steer(u, p.x, p.z, sp0, h); };
      S.press = (u, h) => { // beside him, then across his nose
        const w = u.v, o = w.group.position, m = g.player.vehicle, f = m.forward(), q = m.group.position, sp = m.speed, dx = o.x - q.x, dz = o.z - q.z, lon = dx * f.x + dz * f.z, lat = dx * -f.z + dz * f.x, s = Math.sign(lat) || 1, cut = lon > 1.5 && S.t - S.goT > 1.2; steer(u, q.x + f.x * (cut ? 9 : 5) - f.z * s * (cut ? 0.4 : 2.5), q.z + f.z * (cut ? 9 : 5) + f.x * s * (cut ? 0.4 : 2.5), sp + clamp((cut ? 4 : 3) - lon, -7, 7), h); if (cut && lon > 3) w.throttle = Math.min(w.throttle, -0.4); };
      const car = u.v.T.name; S.line = pick([`Unmarked car is in the traffic ahead. Wait until they are close.`, 'One of the cars in front of them is ours.']); S.reveal = `The ${car} is OURS! Go!`; mark(S, u.v.group.position, 'none', 'ONE OF THESE CARS IS POLICE'); return true;
    },
    tick(S, dt, D) {
      const me = D.P.body(), o = S.u.v.group.position, d = flat(o, me); if (S.u.out || S.u.v.dead) return (S.how = 'WRECKED THE UNMARKED CAR') && 'beat';
      if (!S.go) { if ((d < 17 && !(S.s && !S.out)) || ((S.s ? S.in : S.t > 3) && D.ahead.gone(S.W, o) < D.ahead.gone(S.W, me) + 9)) { S.go = 1; S.goT = S.t; S.u.v.siren = true; beacon(D.g, S.u.v); S.mark.kind = 'car'; S.text = 'UNMARKED CAR'; D.say(S.reveal); } else if (off(S, D) || S.t > 22 || d > 160) { return 'off'; } return; }
      S.mark.x = o.x; S.mark.z = o.z; S.far = d > 55 || D.ahead.gone(S.W, me) - D.ahead.gone(S.W, o) > 45 ? (S.far || 0) + dt : 0; if (S.far > 0.8) return 'beat'; if (D.P.speed() < 2.5 && d < 12) { S.stop = (S.stop || 0) + dt; if (S.stop > 1.8) return 'hit'; } else S.stop = 0; if (S.t - S.goT > 16) return 'beat';
    },
  },
  // three tonnes, head-on, on his lane. It cannot turn. That is the way out
  bull: {
    stars: [4, 5], won: 'DODGED THE TRUCK', hang: 1, w: (c) => (c.W && c.W.end > 260 && c.W.sp > 12 && c.P.swatOk ? 1.2 : 0),
    begin(S, c) {
      const { W, D } = c, q = junction(c, 8, 17, 1, 23); if (!q || !D.P.swatOk || !D.hire(1)) return false; S.j = q.j; S.s = q.j.d; const p = q.s[0], u = D.put(p, p.yaw, (u, h) => bull(S, D, u, h, p, W), { type: 'swat', crew: 2, who: 'tate', room: 6 }); if (!u) return false; S.units.push(u); S.u = u; u.lured = 1;
      D.C.voice('Tate', pick(['I am coming towards them. I am not turning.', 'Straight at them. Let us see who blinks.', 'Tell them to move. The truck cannot.']), 1, 3); mark(S, D.ahead.at(W, S.s, 0), 'bull', 'TRUCK HEAD-ON'); return true;
    },
    tick(S, dt, D) {
      const o = S.u.v.group.position, me = D.P.body(), a = D.ahead.gone(S.W, me), b = D.ahead.gone(S.W, o); S.mark.x = o.x; S.mark.z = o.z; if (S.u.out) return (S.how = 'TIPPED THE TRUCK') && 'beat';
      if (!S.go) { if (eta(S, D, S.s) < 10.5) { S.go = 1; S.goT = S.t; S.u.v.siren = true; } else if (off(S, D)) return 'miss'; return; } if (struck(S, D, 6)) S.hit = 1; if (S.hit && D.P.speed() < 4) return 'hit'; if (a > b + 8 && !off(S, D)) { S.how = S.hit ? 'TOOK THE TRUCK HEAD-ON' : 'DODGED THE TRUCK'; return 'beat'; } if (off(S, D) && Math.abs(a - b) > 14) return S.t - S.goT > 3 ? ((S.how = 'LEFT THE TRUCK BEHIND'), 'beat') : 'miss'; if (S.t - S.goT > 18) return 'off';
    },
  },
  // somebody who can do it is told to push his back wheel
  pit: {
    stars: [2, 5], won: 'SHOOK OFF THE PUSH', hang: 1, w: (c) => (c.sp > 13 && c.P.units.some((u) => fit(c, u)) ? 1.1 : 0),
    begin(S, c) { const L = c.P.units.filter((u) => fit(c, u)).sort((a, b) => flat(a.v.group.position, c.P.body()) - flat(b.v.group.position, c.P.body())); if (!L.length) return false; const u = (S.u = L[0]); S.units.push(u); u.push = 1; S.n0 = c.D.C.st.pit; D_line(S, u); mark(S, u.v.group.position, 'car', `${u.who ? u.who.n.toUpperCase() : 'A CAR'} WANTS TO SPIN YOU`); return true; },
    tick(S, dt, D) { const o = S.u.v.group.position, d = flat(o, D.P.body()); S.mark.x = o.x; S.mark.z = o.z; if (D.C.st.pit > S.n0) return 'hit'; if (S.u.out || S.u.v.dead) return (S.how = 'WRECKED THE PUSHER') && 'beat'; if (d > 60 || S.u.leave) { S.far = (S.far || 0) + dt; if (S.far > 1.5) return 'beat'; } else S.far = 0; if (S.t > 15) return d < 30 ? ((S.how = 'HELD THE LINE'), 'beat') : 'off'; },
    end() { this.u.push = 0; },
  },
  // the sirens stop. Everybody falls back. Then something comes out of a street
  hush: {
    stars: [2, 5], won: '', hang: 1, w: (c) => (c.W && c.W.sp > 12 && c.P.units.filter((u) => !u.rb && !u.out && !u.v.dead && !u.deployed).length >= 2 ? 0.8 : 0),
    begin(S, c) { S.line = pick(['All cars: sirens off. Fall back. Let them think it is over.', 'Everybody quiet. Lights off. Wait.']); S.wait = 6.5 + rnd() * 3; c.D.quietT = 1; mark(S, c.P.body(), 'none', 'WHERE DID THEY GO?'); return true; },
    tick(S, dt, D) { for (const u of D.P.units) if (!u.order && !u.rb && !u.out) u.v.siren = false; if (S.t < S.wait) return; const k = ['pincer', 'shut', 'undercover', 'bull']; S.try = (S.try || 0) - dt; if (S.try > 0) return; S.try = 0.4; for (const q of k.sort(() => rnd() - 0.5)) { if (q === 'bull' && D.P.wanted < 4) continue; D.plan = null; const N = D.begin(q, true); if (N) { N.after = 'hush'; D.quietT = 0; D.log.push({ plan: 'hush', res: 'set', t: 0 }); return; } D.plan = S; } if (S.t > S.wait + 6) return 'off'; },
  },
  // for people who are too fast for ordinary police cars
  fast: {
    stars: [3, 5], won: 'OUTRAN THE INTERCEPTOR', w: (c) => (c.sp > 34 || (c.g.player.vehicle.T.fast && c.sp > 24) ? 1.4 : 0),
    begin(S, c) {
      const { D } = c, q = junction(c, 3.2, 9, 1, 26); if (!q || !D.hire(1)) return false; S.s = q.j.d; const p = q.s[0]; const u = D.put(p, p.yaw, (u, h) => { if (!S.go) stand(u.v); else if (pullOut(D, S.W, S.s, p, u, h)) u.order = null; }, { type: 'coupe', paint: '#f2f4f7', who: 'okoro', crew: 1 }); if (!u) return false;
      u.fast = 1; u.unmarked = 1; S.u = u; S.units.push(u); S.line = 'They are too fast. Send the interceptor!'; mark(S, p, 'car', 'FAST INTERCEPTOR'); return true;
    },
    tick(S, dt, D) { const o = S.u.v.group.position, l = left(S, D, S.s), d = flat(o, D.P.body()); S.mark.x = o.x; S.mark.z = o.z; if (S.u.out || S.u.v.dead) return (S.how = 'WRECKED THE INTERCEPTOR') && 'beat'; if (!S.go) { if (l < 6) { S.go = 1; S.goT = S.t; S.u.v.siren = true; beacon(D.g, S.u.v); } else if (off(S, D)) return 'miss'; return; } S.far = d > 130 ? (S.far || 0) + dt : 0; if (S.far > 2) return 'beat'; if (D.P.speed() < 2.5 && d < 14) { S.stop = (S.stop || 0) + dt; if (S.stop > 2) return 'hit'; } else S.stop = 0; if (S.t - S.goT > 24) return ((S.how = 'KEPT THE INTERCEPTOR BUSY'), 'beat'); },
  },
  // the climax from three stars on: nemesis.js
  duel: {
    stars: [3, 5], won: 'BEAT THE DETECTIVE', max: 75, hang: 1, w: () => 0,
    begin(S, c) { return c.P.nemesis.begin(S, c); }, tick(S, dt, D) { return D.P.nemesis.tick(S, dt, D); }, end(res) { if (this.N) this.N.over(res); },
  },
};
const fit = (c, u) => !u.rb && !u.out && !u.order && !u.empty && !u.deployed && !u.army && !u.v.dead && !u.nemesis && u.who && u.who.pit > 0.3 && u.v.group.position.distanceTo(c.P.body()) < 42;
const D_line = (S, u) => { S.line = `${u.who ? u.who.n : 'Somebody'}, spin that car. Push the back wheel!`; };
// the truck: round the corner, then straight at him; the last twenty metres it cannot change its mind any more
function bull(S, D, u, h, p, W) {
  const v = u.v; if (!S.go) return stand(v); const q = v.group.position, a = D.ahead.gone(W, q), me = D.P.body(), b = D.ahead.gone(W, me); if (a > S.s - 9 && !S.round) { const near = Math.hypot(p.x - q.x, p.z - q.z) < 9, o = D.ahead.at(W, S.s - 15, D.ahead.side(W, me) * 0.5); steer(u, near ? q.x + p.hx * 9 : o.x, near ? q.z + p.hz * 9 : o.z, 8.5, h); return; } S.round = 1;
  if (a - b < 21 || S.set) { if (!S.set) { S.set = 1; S.dir = { x: v.forward().x, z: v.forward().z }; } if (a < b - 3) { if (!u.pastT) D.C.voice('Tate', pick(['Brakes! Brakes! …Those are the brakes.', 'It does not turn well. Nobody told me.']), 0, 2); u.pastT = (u.pastT || 0) + h; if (u.pastT > 2.6) { D.free(u); return; } v.throttle = -0.3; v.brake = 0.5; v.steer = 0.15; return; } steer(u, q.x + S.dir.x * 20, q.z + S.dir.z * 20, 24, h); return; }
  const o = D.ahead.at(W, Math.max(b + 6, a - 16), clamp(D.ahead.side(W, me), W.r.type === 'avenue' ? 2.6 : -4.5, W.r.half - 1.6)); steer(u, o.x, o.z, 21, h);
}
