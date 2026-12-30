// A lorry without brakes comes down the street, horn blaring, through everything in its way. Get in front and brake it with your own car, shoot its tyres, jump across from
// your window and steer it into the sand, or enjoy the crash. What it carries differs: a street full of rubber ducks, oranges, melons, or a load of fireworks.
import { add, open, phase, clear, close, wheel, leave, use, bail, smoke, glow, shot, Drone, voice, style, stop, turnTo, cheer, flee, flats, pick, between, rnd, hyp, flat, away, good, me, myCar, G, K, V } from './stage.js';
import { spill, loads } from './cargo.js';

const TOP = 24, _p = new V(), _v = new V(), SAYS = { ducks: 'Forty thousand rubber ducks. My boss will quack.', oranges: 'Those oranges were for a wedding!', melons: 'Melons! They come back up, they always do!', fireworks: 'It is FIREWORKS! RUN!' };

// a long straight road that passes him, and from which end it comes
function run() {
  const g = G(), p = me(), R = []; for (const r of g.city.roads) { if (r.axis !== 'z' && r.axis !== 'x') continue; const along = r.axis === 'z' ? p.z : p.x, off = Math.abs((r.axis === 'z' ? p.x : p.z) - r.pos); if (r.a1 - r.a0 < 700 || along < r.a0 || along > r.a1 || off > 70 || (r.axis === 'z' ? r.pos : 0) < -735) continue;
    for (const s of [1, -1]) { const from = along - s * between(170, 260), left = s > 0 ? r.a1 - along : along - r.a0, back = s > 0 ? from - r.a0 : r.a1 - from; if (left < 330 || back < 6) continue; const l = g.traffic.lanes.filter((q) => q.rd === r && q.dir === s && q.k === 0)[0]; if (!l) continue; const lat = r.axis === 'z' ? l.ax : l.az, x = r.axis === 'z' ? lat : from, z = r.axis === 'z' ? from : lat; if (g.traffic.hwSeen(x, z, 2) && hyp(x - p.x, z - p.z) < 230) continue; R.push({ r, s, x, z, lat, end: s > 0 ? r.a1 : r.a0, yaw: l.yaw, score: -off + left * 0.05 + rnd() * 30 }); } }
  return R.sort((a, b) => b.score - a.score)[0] || null;
}
add('lorry', {
  w: (c) => (c.car ? 1.3 : 0.7), wanted: [0, 2],
  async begin() {
    const q = run(); if (!q || !G().vehicles.ready('truck')) return null; for (const c of [...G().traffic.cars]) if (flat(c.v.pos, q) < 14) clear(c);
    const E = open('lorry', 'Runaway lorry', q.x, q.z, { ic: '!', col: '#ff8a3d', max: 120, far: 380 }); E.q = q; E.load = this.next || pick(loads); this.next = null; const v = await wheel(E, 'truck', q.x, q.z, q.yaw, { paint: pick(['#b8452f', '#2f5f8a', '#d8a32c', '#4f7a52']), health: 2600 }); if (!v) return null; E.v = v; v.body.setLinvel({ x: Math.sin(q.yaw) * TOP * 0.8, y: 0, z: Math.cos(q.yaw) * TOP * 0.8 }, true); E.horn = new Drone('horn_air', { ref: 26, far: 420 }); E.end.push(() => { E.horn.stop(); this.free(E); }); v.stays = true; v.blunt = true; /* no brakes means no brakes: the reflexes of our drivers dodged the traffic, and that took it into the lamp posts */ E.end.push(() => { v.blunt = false; }); phase(E, 'run'); return E;
  },
  left(E) { const p = E.v.pos, q = E.q; return (q.end - (q.r.axis === 'z' ? p.z : p.x)) * q.s; },
  tick(E, dt) {
    if (E.st === 'init') return; E.stT += dt; const v = E.v, g = G(), P = g.player; if (!good(v)) return close(E, 'gone'); const p = v.pos, d = away(p), car = myCar(), sp = Math.abs(v.speed); E.blip.x = E.x = p.x; E.blip.z = E.z = p.z;
    if (E.st === 'run' || E.st === 'his') {
      const beat = (E.t * 0.8) % 1 < 0.62 && sp > 5; E.horn.at(p, beat ? 0.9 : 0, 0.98); v.horn = beat; if (d < 90 && sp > 5) for (let i = rnd(); i < dt * 26; i++) smoke(v.group.localToWorld(_p.set((rnd() < 0.5 ? -1 : 1) * (v.T.W / 2 - 0.2), 0.35, (rnd() < 0.5 ? 1 : -1) * v.T.wb * 0.45)), _v.set((rnd() - 0.5) * 0.7, 0.9, (rnd() - 0.5) * 0.7), 1.7, 0.35, 1.8, [0.62, 0.62, 0.64, 0.4], [0.7, 0.7, 0.72, 0], 0.7, -0.2);
      if (!E.told && d < 150) { E.told = 1; K().ping(); voice('Lorry driver', 'No brakes! NO BRAKES!', 5); if (car) g.hud.help('Get in front and <b>brake</b>, or drive beside the cab.', 7); }
      if (v.dead) return this.crash(E, 'blown up'); if (v.lastImpact && v.lastImpact.t !== E.impT) { E.impT = v.lastImpact.t; const w = v.lastImpact.w; if ((!w || w.T.mass > 7000) && v.lastImpact.f > 9 && E.stT > 1) return this.crash(E, 'wall'); /* a tank is a wall */ if (w && E.st === 'run' && w !== car) { const f = v.forward(), k = Math.max(sp, (E.was || 0) * 0.84); if (w.kinematic) { G().onTrafficCrash(w); w.makeDynamic(); } const ax = E.q.r.axis === 'z', ux = f.x * 0.4 + (ax ? 0 : E.q.s * 0.6), uz = f.z * 0.4 + (ax ? E.q.s * 0.6 : 0), n = hyp(ux, uz) || 1; v.body.setLinvel({ x: (ux / n) * k, y: 0, z: (uz / n) * k }, true); const a = v.body.angvel(); v.body.setAngvel({ x: a.x * 0.3, y: a.y * 0.25, z: a.z * 0.3 }, true); /* (a parked car used to turn it into the next house, long before it reached him) */ shot('bodyhit', p, 0.5); if (d < 60) G().cam.shake(0.3); } } E.was = Math.max(sp, (E.was || 0) - 6 * dt); // other cars do not stop it, they fly
    }
    if (E.st === 'run') {
      const q = E.q, f = v.forward(), ax = q.r.axis === 'z', ah = 20 + sp * 0.4, tx = ax ? q.lat : p.x + q.s * ah, tz = ax ? p.z + q.s * ah : q.lat, dx = tx - p.x, dz = tz - p.z, m = Math.atan2(dx * f.z - dz * f.x, dx * f.x + dz * f.z); v.steer = Math.max(-1, Math.min(1, m * 2.4 - v.body.angvel().y * 0.55));
      let push = 0; const slow = flats(v) > 1 ? 0.24 : 0; if (car && car !== v) { const w = car.velocity(), ox = car.pos.x - p.x, oz = car.pos.z - p.z, al = ox * f.x + oz * f.z, si = Math.abs(ox * f.z - oz * f.x), rel = sp - (w.x * f.x + w.z * f.z); E.front = al > 2 && al < v.T.L / 2 + car.T.L / 2 + 1.6 && si < 2.1 && rel > -0.6 ? 0.5 : (E.front || 0) - dt; if (E.front > 0) { push = 1; E.helped = (E.helped || 0) + dt; if (E.front === 0.5 && car.T.mass < 7000) this.heavy(E, v, car, f, sp, dt); if (sp > 6) this.sparks(v, car, dt); if (sp < 15 && !E.yes) { E.yes = 1; voice('Lorry driver', 'It works! Hold on! HOLD ON!', 3); } } else E.vt = 0;
        E.beside = Math.abs(al - v.T.L * 0.3) < 2.6 && si > 1.6 && si < 4.6 && Math.abs(rel) < 5 && sp > 7 && car.driver === P && P.state === 'car'; if (E.beside) use('Jump across', () => { if (E.st === 'run' && P.vehicle === car) this.jump(E, car); }); }
      v.throttle = slow ? 0 : push ? 0.3 : sp < TOP ? 0.9 : 0.1; /* the gas sticks: it is his brakes that stop the two of them, 7 to 10 seconds */ v.brake = slow; v.handbrake = false; if (sp < 2.2 && E.stT > 3) return this.saved(E, E.helped > 0.6 ? 'braked' : flats(v) > 1 ? 'tyres' : 'stuck');
      if (this.left(E) < 85 || E.stT > 75) { voice('Lorry driver', 'Every man for himself!', 3); bail(E, v, { hp: 90, brain: (e, t) => this.driver(E, e, t) }).then((e) => { E.man = e; if (e) e.knockDown(_v.set(v.velocity().x * 0.5, 1.5, v.velocity().z * 0.5)); }); phase(E, 'loose'); } return;
    }
    // he sits at the wheel himself: no brakes, the gas sticks. Sand, grass, flat tyres or a hill of parked cars stop it
    if (E.st === 'his') { if (P.vehicle !== v) { this.free(E); phase(E, 'loose'); return; } const S = v.dyn && v.dyn.surf, soft = S && S.some((q) => q === 'sand' || q === 'grass'); E.soft = soft; if (soft) E.sandT = (E.sandT || 0) + dt; const L = v.body.linvel(); if (soft || flats(v) > 1) { const k = Math.exp(-0.55 * dt); v.body.setLinvel({ x: L.x * k, y: L.y, z: L.z * k }, true); } if (sp < 2.4 && E.stT > 2) { this.free(E); return this.saved(E, 'steered'); } if (E.stT > 70) { this.free(E); return this.crash(E, 'long'); } return; }
    if (E.st === 'loose') { v.throttle = 0.7; v.brake = 0; v.steer = 0; if (v.dead || E.stT > 4 || (v.lastImpact && v.lastImpact.t !== E.impT && v.lastImpact.f > 6)) return this.crash(E, 'end of the road'); return; }
    if (E.st === 'bye') { if (E.boomT > 0) { for (let i = rnd(); i < dt * 30; i++) smoke(v.group.localToWorld(_p.set((rnd() - 0.5) * 1.5, 1.3, v.T.L / 2 - 0.5)), _v.set((rnd() - 0.5), 1.6 + rnd(), (rnd() - 0.5)), 1.6, 0.5, 2.4, [0.14, 0.13, 0.12, 0.6], [0.3, 0.3, 0.3, 0], 0.7, -0.4); if ((E.boomT -= dt) <= 0 && !v.dead && myCar() !== v) v.explode(); } if (E.stT > 9) return close(E, E.how); }
  },
  // twenty tons push on: with him on the brake it loses 3.2 m/s in a second and not more, which makes seven seconds of holding it straight
  heavy(E, v, car, f, sp, dt) {
    E.vt = Math.max(sp, (E.vt || sp) - 3.2 * dt); if (sp < E.vt - 0.05) { const L = v.body.linvel(); v.body.setLinvel({ x: f.x * E.vt, y: L.y, z: f.z * E.vt }, true); }
    const w = car.body.linvel(), u = v.velocity(), o = (car.pos.x - v.pos.x) * f.z - (car.pos.z - v.pos.z) * f.x, k = -(o * 2.4 + ((w.x - u.x) * f.z - (w.z - u.z) * f.x) * 1.4) * dt; car.body.setLinvel({ x: w.x + f.z * k, y: w.y, z: w.z - f.x * k }, true); // the bumpers hold on to each other a little: he does not slip off at once
  },
  // bumper on bumper
  sparks(v, car, dt) { if (rnd() < dt * 7) { G().cam.shake(0.07); G().audio.play('crunch', { pos: v.pos, vol: 0.12 }); } for (let i = rnd(); i < dt * 40; i++) glow(v.group.localToWorld(_p.set((rnd() - 0.5) * 1.7, 0.55 + rnd() * 0.2, v.T.L / 2 + 0.05)), _v.set((rnd() - 0.5) * 5, 1 + rnd() * 2.5, (rnd() - 0.5) * 5).add(car.velocity().multiplyScalar(0.8)), 0.3 + rnd() * 0.3, 0.05, 0, [9, 5, 1.6, 1], [4, 1.2, 0.2, 0], 0.5, 6); },
  jump(E, car) {
    const g = G(), P = g.player, v = E.v, w = car.velocity(); E.jumped = 1; g.hud.hideHelp(); P.forceOut(); g.onExitVehicle(car); /* (exitCar(true) would roll him over the road) */ car.body.setLinvel({ x: w.x, y: 0, z: w.z }, true); car.throttle = 0; const c = v.wheelman; if (c) { v.wheelman = null; K().seatIn(v, c, -1); } P.enterCar(v); P.entry = null; P.seatIn(v); P.state = 'car'; g.onEnterVehicle(v); shot('bodyhit', v.pos, 0.6); g.cam.shake(0.4); style(500, 'Jumped across'); voice('Lorry driver', 'You drive! I can not look!', 4); g.hud.help('No brakes. Steer it into <b>sand</b> or <b>grass</b>.', 7);
    for (const [k, get] of [['brake', () => 0], ['handbrake', () => false], ['throttle', () => (E.soft || Math.abs(v.speed) < 7 ? 0 : 0.55)]]) Object.defineProperty(v, k, { get, set() {}, configurable: true, enumerable: true }); E.stuck = 1; phase(E, 'his');
  },
  free(E) { if (!E.stuck) return; E.stuck = 0; const v = E.v; for (const k of ['brake', 'handbrake', 'throttle']) { delete v[k]; v[k] = k === 'handbrake' ? false : 0; } },
  // it stands: the doors at the back fly open anyway
  saved(E, how) {
    const v = E.v; phase(E, 'bye'); E.how = how; E.horn.at(v.pos, 0); v.horn = false; K().park(v); const mine = how !== 'stuck' && how !== 'tyres' || v.lastShooter === G().player; if (mine) { K().award(how === 'steered' ? 1600 : 1000, 8, 0, 'Lorry stopped'); K().bump('lorry'); style(400, 'Runaway stopped'); } if (E.load !== 'fireworks') this.pour(E, 2);
    const c = E.chars.find((q) => q.hwSeat && q.hwSeat.v === v); if (c) { v.wheelman = c; bail(E, v, { hp: 90, brain: (e, t) => this.driver(E, e, t) }).then((e) => { E.man = e; }); } voice('Lorry driver', mine ? pick(['You absolute lunatic. Thank you!', 'I am never driving again. Ever.', 'I aged ten years. You were beautiful.']) : 'It stopped. By itself. It is a miracle.', 5);
  },
  pour(E, k) { const v = E.v, f = v.forward(), w = v.velocity(), b = v.group.localToWorld(_p.set(0, 1.5, -v.T.L * 0.42)); spill(E.load, b.x, b.y, b.z, w.x * 0.9 - f.x * k, w.z * 0.9 - f.z * k, 80); },
  // against a wall: the doors fly open and the load with them, he falls out and runs, and then it burns
  crash(E, why) {
    const v = E.v; if (E.st === 'bye') return; this.free(E); phase(E, 'bye'); E.how = why; E.horn.at(v.pos, 0); v.horn = false; const near = away(v.pos) < 140, w = v.velocity().multiplyScalar(0.25), c = v.wheelman || E.chars.find((q) => q.hwSeat && q.hwSeat.v === v); this.pour(E, -4); if (near) { G().cam.shake(0.5); if (E.told) voice('Lorry driver', SAYS[E.load], 5); } if (why === 'long' || v.dead) { if (c && v.dead) { v.wheelman = null; K().dropChar(c); E.chars = E.chars.filter((q) => q !== c); } return; }
    E.boomT = 1.5; if (c) { v.wheelman = c; bail(E, v, { hp: 90, brain: (e, t) => (E.boomT > 0 || e.t < 6 ? flee(e, t, v.pos, 4.6) : this.driver(E, e, t)) }).then((e) => { E.man = e; if (e) e.knockDown(_v.set(w.x, 1.5, w.z)); }); }
  },
  driver(E, e, dt) { if (e.state === 'flee') e.state = 'walk'; const p = me(); stop(e, dt); turnTo(e, dt, p.x, p.z); if ((e.gT = (e.gT ?? 1) - dt) <= 0) { e.gT = 4; cheer(e, E.how === 'braked' || E.how === 'steered' ? ['m_cheer_01', 'm_wave_01', 'm_claphands_01'] : ['m_gestic_talk_angry_01', 'm_gestic_shrug_01', 'm_idle_nervous_01']); } },
  clean(E) { E.v && (E.v.horn = false); leave(E); },
});
