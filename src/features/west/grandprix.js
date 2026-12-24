// The races on the speedway: six cars, three laps. The others drive with the same physics as the player: they look for the fast line, brake
// for bends as late as their nerve allows, go round slower cars (reflexes in entities/cardriver.js) and wait for or chase the player a little.
import { HWX } from '../../core/hooks.js';
import { trackPath, trackAt } from '../../world/isle.js';

const LAPS = 3, FIELD = [['coupe', 0xc81f1a, 'Vega', 0.985], ['muscle', 0x1646b8, 'Duke', 0.955], ['coupe', 0xf2a20c, 'Marisol', 0.94], ['muscle', 0x12805a, 'Ortiz', 0.915], ['coupe', 0x6a2a9a, 'Finn', 0.89]];
const cl = (x, a, b) => (x < a ? a : x > b ? b : x), wrap = (a) => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };
const place = ['', '1st', '2nd', '3rd', '4th', '5th', '6th'];

export function racing(W, g) {
  const T = trackPath(), w = (i) => ((i % T.N) + T.N) % T.N; let R = null, rest = [];
  const put = (v, x, z, yaw) => { const s = Math.sin(yaw / 2), c = Math.cos(yaw / 2); v.body.setTranslation({ x, y: 0.12, z }, true); v.body.setRotation({ x: 0, y: s, z: 0, w: c }, true); v.body.setLinvel({ x: 0, y: 0, z: 0 }, true); v.body.setAngvel({ x: 0, y: 0, z: 0 }, true); if (v.prevP) { v.prevP.set(x, 0.12, z); v.prevQ.set(0, s, 0, c); } v.group.position.set(x, 0.12, z); v.throttle = v.steer = 0; };
  const lamps = (n, green) => W.lamps && W.lamps.forEach((m, i) => (green ? m.material.color.setRGB(0.1, 3.4, 0.5) : i < n ? m.material.color.setRGB(4.2, 0.12, 0.06) : m.material.color.setRGB(0.11, 0.02, 0.015)));
  const clear = (list) => { for (const c of list) if (c.v && ((c.v.hwL = 0), (c.v.mission = false), !c.v.dead) && c.v !== g.player.vehicle && !c.v.driver) try { g.vehicles.remove(c.v); } catch { /* already gone */ } };
  const progress = (c, x, z) => { const q = trackAt(x, z, c.i); let d = q.i - c.i; if (d > T.N / 2) d -= T.N; else if (d < -T.N / 2) d += T.N; c.p += d; c.i = q.i; c.off = q.d; c.side = q.side; };

  function drive(c, dt) {
    const v = c.v; if (v.dead) return; const o = v.group.position, sp = v.speed, yaw = v.yaw(); progress(c, o.x, o.z);
    if (R.go > 0) { v.throttle = 0; v.brake = 1; v.handbrake = true; return; } v.handbrake = false;
    if (c.done && sp < 3 && c.i > 40) { v.throttle = 0; v.brake = 1; return; }
    const ahead = Math.round((5 + Math.max(0, sp) * 0.42) / T.ds), j = w(c.i + ahead), px = T.x[j] + Math.cos(T.yaw[j]) * cl(T.o[j] + c.lane, -5.2, 5.2), pz = T.z[j] - Math.sin(T.yaw[j]) * cl(T.o[j] + c.lane, -5.2, 5.2), a = wrap(Math.atan2(px - o.x, pz - o.z) - yaw);
    let lim = 1e9; for (let q = 1; q < 6; q++) lim = Math.min(lim, T.v[w(c.i + q)]); lim *= c.skill * c.pace * (c.v.type === 'muscle' ? 0.95 : 1); if (c.done) lim = Math.min(lim, c.done > 6 ? 0 : 16);
    v.steer = cl(a * 2.4, -1, 1); const e = lim - sp; v.throttle = cl(e * 0.55, -1, 1); v.brake = 0; if (Math.abs(a) > 0.6 && sp > 14) v.throttle = Math.min(v.throttle, 0.1);
    if (c.back > 0) { c.back -= dt; v.throttle = -1; v.steer = -Math.sign(a) || 1; } else if (Math.abs(sp) < 1.4 && !c.done) { if ((c.stuck += dt) > 1.6) { c.stuck = 0; c.back = 1.3; c.tries++; } } else { c.stuck = Math.max(0, c.stuck - dt); if (sp > 9) c.tries = 0; }
    if (c.tries > 2 || c.off > 24 || (v.flipT || 0) > 2) { const k = w(c.i - 2); if (Math.hypot(T.x[k] - g.player.renderPos.x, T.z[k] - g.player.renderPos.z) > 12) { put(v, T.x[k], T.z[k], T.yaw[k]); c.tries = 0; c.stuck = 0; } }
  }
  const order = () => [R.me, ...R.cars].sort((a, b) => (a.done && b.done ? a.place - b.place : a.done ? -1 : b.done ? 1 : b.p - a.p));

  window.__track = T; W.gp = {
    laps: LAPS, get race() { return R; },
    start(A, api) {
      clear(rest); rest = []; const p = g.player, v = p.vehicle; if (!v) return api.endAct(false, 'NO CAR', 'Come back with a car.');
      const S = W.grid, spot = S[5]; put(v, spot.x, spot.z, spot.yaw); v.health = Math.max(v.health, 1000); g.cam.yaw = spot.yaw;
      for (const o of g.vehicles.list) if (o !== v && !o.stowed && o.group.position.z > 288 && trackAt(o.group.position.x, o.group.position.z).d < 9 && !o.ai) try { g.vehicles.remove(o); } catch { /* it stays */ }
      R = { go: 5.4, t: 0, cars: [], me: { me: 1, i: spot.i, p: spot.i - T.N, off: 0 }, out: 0, lost: 0, lap: 0, best: 0, lapT: 0, fin: 0 };
      FIELD.forEach(([type, paint, name, skill], i) => { const s = S[i], c = g.vehicles.spawn(type, s.x, 0.12, s.z, s.yaw, { paint }); c.hwL = 1; c.mission = true; c.brake = 1; R.cars.push({ v: c, name, skill, pace: 1, lane: [0.6, -0.8, 1.2, -1.4, 0.2][i], i: s.i, p: s.i - T.N, stuck: 0, back: 0, tries: 0, off: 0, done: 0 }); });
      api.quietLaw(true); g.hud.subtitle(`<b>Solana Grand Prix</b>: ${LAPS} laps. Follow the track, stay off the grass.`, 5);
    },
    update(A, dt, api) {
      if (!R) return; const p = g.player, v = p.vehicle, me = R.me;
      if (R.go > 0) {
        const n0 = Math.ceil(R.go); R.go -= dt; const n = Math.ceil(R.go); lamps(cl(6 - n, 0, 5)); if (n !== n0 && n > 0) g.audio.play('checkpoint', { vol: 0.5 }); if (v) { v.throttle = 0; v.brake = 1; v.handbrake = true; }
        if (R.go <= 0) { lamps(5, true); g.hud.big('GO!', '', true); g.audio.play('checkpoint', {}); R.goT = 0; if (v) { v.brake = 0; v.handbrake = false; } } A.obj = `<b>GRAND PRIX</b> wait for the lamps to turn green`; for (const c of R.cars) drive(c, dt); return;
      }
      R.t += dt; R.lapT += dt; if ((R.goT += dt) > 4 && R.goT - dt <= 4) lamps(0);
      if (p.state !== 'car' || !v) { if ((R.out += dt) > 10) return api.endAct(false, 'RACE OVER', 'You left the car.'); } else R.out = 0; if (v && v.dead) return api.endAct(false, 'RACE OVER', 'The car is wrecked.');
      if (v) { const o = v.group.position, lap0 = Math.floor(me.p / T.N); progress(me, o.x, o.z); const lap = Math.floor(me.p / T.N); if (lap > lap0 && lap > R.lap) { R.lap = lap; if (lap > 0 && (!R.best || R.lapT < R.best)) { if (R.best || lap === 1) g.hud.notify(`Lap ${lap}: ${api.fmt(R.lapT)}`); R.best = R.lapT; } R.lapT = 0; g.audio.play('checkpoint', {}); if (lap === LAPS - 1) g.hud.big('LAST LAP', '', true); }
        if (me.off > 140 && R.lost > 3) return api.endAct(false, 'RACE OVER', 'You left the track.'); // far away: he does not want to race, so nobody fetches him back
        if (me.off > 19) { if ((R.lost += dt) > 7) { const k = me.i; put(v, T.x[k], T.z[k], T.yaw[k]); g.cam.yaw = T.yaw[k]; R.lost = 0; } } else R.lost = 0; }
      for (const c of R.cars) { // a little slower far in front of the player, a little faster far behind
        const gap = (c.p - me.p) * T.ds; c.pace += ((gap > 70 ? 0.93 : gap > 25 ? 0.975 : gap < -60 ? 1.06 : gap < -20 ? 1.025 : 1) - c.pace) * dt * 0.7; drive(c, dt); if (c.done) c.done += dt; else if (c.p >= LAPS * T.N) { c.done = 0.01; c.place = ++R.fin; }
      }
      const O = order(), pos = O.indexOf(me) + 1, lapN = cl(Math.floor(me.p / T.N) + 1, 1, LAPS), next = O[pos - 2], gap = next ? Math.max(0, ((next.p - me.p) * T.ds) / Math.max(18, v ? v.speed : 18)) : 0;
      g.hud.timer(R.t); A.obj = R.lost > 1 ? '<b>Back to the track!</b>' : `<b>LAP ${lapN}/${LAPS}</b> · <b>${place[pos]}</b> of ${O.length}${next && !next.done ? ` · ${next.name} +${gap.toFixed(1)} s` : ''}`; const t = w(me.i + 34); A.target = { x: T.x[t], z: T.z[t] };
      if (me.p >= LAPS * T.N) { R.fin++; const n = R.fin, pay = api.pay([0, 6000, 3500, 2000, 800, 500, 300][n]), nb = api.setBest('gp', n, true); rest = R.cars; for (const c of rest) c.v.mission = false; const best = R.best; R.over = 1; api.endAct(true, n === 1 ? 'WINNER!' : `${place[n].toUpperCase()} PLACE`, `${nb ? 'New best! ' : ''}+$${pay.toLocaleString('en-US')} · best lap ${api.fmt(best)}`); }
    },
    end() { if (!R) return; if (!R.over) { clear(R.cars); } else { const L = rest; W.after = { L, t: 14 }; for (const c of L) { c.done ||= 0.01; } } if (g.player.vehicle) { g.player.vehicle.handbrake = false; g.player.vehicle.brake = 0; } lamps(0); W.last = R; R = R.over ? { ...R, go: 0 } : null; if (R) W.coast = R; R = null; },
  };
  // after the finish the others roll out and leave
  W.ticks.push((gm, dt) => { const a = W.after; if (!a) return; R = W.coast; for (const c of a.L) { c.done += dt; try { drive(c, dt); } catch { /* removed */ } } R = null; if ((a.t -= dt) <= 0) { clear(a.L); W.after = null; rest = []; } });
  void HWX;
}
