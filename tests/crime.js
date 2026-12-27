async () => {
  // Crime and police scenarios. Prints stars (and heat, when the build has it) over time and checks them.
  //   python3 tests/kit.py js @tests/crime.js                              every scenario (several minutes)
  //   python3 tests/kit.py js @tests/crime.js --query 'sc=punch,theft'     only some
  //   python3 tests/kit.py js @tests/crime.js --dist /some/older/build     the same scenarios on an older build (before / after)
  const g = window.__game, HWX = window.HWX, P = g.police, pl = g.player, V = pl.renderPos.constructor;
  const Q = new URLSearchParams(location.search), pick = (Q.get('sc') || 'all').split(','), SEED = +(Q.get('seed') || 1);
  const NEW = !!P.law, out = [], fails = [];
  const heat = () => (NEW ? Math.round(P.law.heat) : null);
  // repeatable runs: one seeded generator for everything that asks for a random number
  { let s = SEED * 7919; Math.random = () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), s | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  if (HWX.life) HWX.life.on = 0; // no random street events in the middle of a scenario
  const pop0 = g.peds.populate.bind(g.peds), tpop0 = g.traffic.populate.bind(g.traffic);
  let people = true;
  const noPeople = () => { people = false; g.peds.populate = () => {}; g.traffic.populate = () => {}; for (const p of [...g.peds.list]) if (p.role !== 'cop') g.peds.removePed(p); for (const c of [...g.traffic.cars]) { const v = c.v; g.traffic.removeCar(c); v.ai = null; g.vehicles.remove(v); } };
  const yesPeople = () => { people = true; g.peds.populate = pop0; g.traffic.populate = tpop0; pop0(pl.renderPos, true); tpop0(pl.renderPos, true); };
  const patrolOff = (off = true) => { if (P.patrol) { P.patrol.off = off; if (off) P.patrol.clear(); } };
  const calm = async () => {
    if (pl.vehicle) pl.exitCar();
    if (pl.state === 'dead' || pl.state === 'busted') { g.deathT = undefined; g.slowmo = 1; pl.respawn(pl.renderPos.clone(), 0); }
    P.clear(); if (P.reset) P.reset();
    for (const u of [...P.units]) P.removeUnit(u);
    for (const c of [...P.cops]) g.peds.removePed(c);
    if (P.heli && P.heli.on) { P.heli.left = 1; P.heli.pos.x += 9000; }
    if (HWX.arsenal) HWX.arsenal.equip(pl, 'fists', true); pl.health = 100; pl.armor = 0; g.cheats.god = false; pl.vel.set(0, 0, 0); key('w', false);
    await run(0.4);
  };
  const go = async (x, z, h = 0) => { if (pl.vehicle) pl.exitCar(); pl.teleport(new V(x, g.physics.groundY(x, z, 3) + 0.05, z), h); g.cam.yaw = h; g.cam.inited = false; await run(0.3); };
  const ped = async (x, z, face, name = 'Male_Adult_01') => { const p = await g.peds.spawnPed([name], (q) => { q.pos.set(x, g.physics.groundY(x, z, 3), z); q.y = q.pos.y; q.heading = face ?? 0; q.state = 'idle'; q.idleT = 1e9; }); return p; };
  const face = (a, b) => Math.atan2(b.x - a.x, b.z - a.z);
  // watch stars for some seconds; every change is written down
  const watch = async (sec, fn, every = 0) => {
    const L = [], t0 = P.wanted; let last = P.wanted, top = P.wanted, topH = heat() || 0, next = every; L.push('0s ★' + last + (NEW ? ' h' + heat() : ''));
    await run(sec, (t) => {
      if (P.wanted !== last || (every && t >= next)) { last = P.wanted; next = t + every; L.push(t.toFixed(t < 10 ? 1 : 0) + 's ★' + last + (NEW ? ' h' + heat() : '')); }
      top = Math.max(top, P.wanted); topH = Math.max(topH, heat() || 0);
      return fn ? fn(t) : undefined;
    });
    L.push('end ★' + P.wanted + (NEW ? ' h' + heat() : ''));
    return { L: L.join(' | '), top, topH, end: P.wanted };
  };
  const check = (ok, what) => { if (NEW && !ok) fails.push(what); return NEW ? (ok ? 'ok' : 'FAIL') : ''; };
  const line = (name, r, ok, note = '') => out.push(`${name.padEnd(34)} ${check(ok, name).padEnd(4)} top ★${r.top} ${NEW ? 'h' + r.topH : ''} ${note}\n    ${r.L}`);
  const S = {};
  const DOCK = [-772, 100], DOWN = [-429.3, -530], TOWN2 = [274.3, -66]; // quiet waterfront; pavements downtown and on Coral Avenue

  S.punch = async () => {
    noPeople(); await go(...DOCK, 0); const v = await ped(DOCK[0], DOCK[1] + 1.1, 0);
    g.weapons.punch(pl); const r = await watch(40);
    line('punch, empty alley', r, r.top === 0, 'victim ' + (v.alive ? 'alive' : 'dead'));
  };
  S.punch2 = async () => {
    noPeople(); await go(...DOCK, 0); await ped(DOCK[0], DOCK[1] + 1.1, 0); await ped(DOCK[0] + 1, DOCK[1] + 13, Math.PI);
    g.weapons.punch(pl); const r = await watch(20);
    line('one punch, one bystander', r, r.top <= 1);
  };
  const theft = async (withWitness, stop) => {
    noPeople(); await go(...DOCK, 0);
    const c = g.vehicles.spawn('sedan', DOCK[0] + 2.4, 0.2, DOCK[1] + 1, 0, { parked: true, paint: '#b32428' }); c.mission = false;
    let w = null; if (withWitness) w = await ped(DOCK[0] - 1, DOCK[1] + 17, Math.PI);
    pl.enterCar(c); let called = 0, tip = '';
    const r = await watch(26, (t) => {
      if (NEW && P.law.witnesses.length && !called) { called = t; tip = 'phone out at ' + t.toFixed(1) + 's'; }
      if (stop && called && t > called + 1 && w.alive && w.state !== 'down') { w.attacker = pl; w.damage(12, pl, new V(0, 0, 1), null); w.knockDown(new V(0, 2, 3), new V(0, 20, 30)); tip += ', knocked down at ' + t.toFixed(1) + 's'; stop = false; }
    });
    return { r, tip, c };
  };
  S.theft = async () => { const { r } = await theft(false); line('car theft, nobody around', r, r.top === 0); };
  S.theft2 = async () => { const { r, tip } = await theft(true); line('car theft, witness phones', r, r.top === 1, tip); };
  S.theft3 = async () => { const { r, tip } = await theft(true, true); line('car theft, witness stopped', r, r.top === 0, tip); };
  const shot = async () => g.weapons.fire(pl, pl.renderPos.clone().add(new V(0, 1.6, 0)), pl.renderPos.clone().add(new V(0, 60, 1)), { damage: 30 });
  S.shot = async () => { patrolOff(); await go(...DOWN, 0); yesPeople(); await run(1.5); await shot(); const n = g.peds.list.filter((p) => p.role === 'civ' && p.pos.distanceTo(pl.renderPos) < 60).length; const r = await watch(25); line('one shot in the air, downtown', r, r.top === 1, n + ' people within 60 m'); };
  S.shot2 = async () => { patrolOff(); noPeople(); await go(...DOCK, 0); await shot(); const r = await watch(25); line('one shot in the air, empty docks', r, r.top === 0); };
  S.kill = async () => {
    patrolOff(); noPeople(); await go(...TOWN2, 0); const v = await ped(TOWN2[0], TOWN2[1] + 8, Math.PI); for (let i = 0; i < 4; i++) await ped(TOWN2[0] + (i % 2 ? 1 : -1), TOWN2[1] + 18 + i * 4, Math.PI);
    await shot(); v.damage(300, pl, new V(0, 0, 1), v.pos.clone().add(new V(0, 1.2, 0))); const r = await watch(20);
    line('one killing, four witnesses', r, r.top === 2);
  };
  S.rampage = async () => {
    patrolOff(); noPeople(); g.cheats.god = true; await go(...TOWN2, 0); const L = []; for (let i = 0; i < 6; i++) L.push(await ped(TOWN2[0] + (i % 2 ? 1.5 : -1), TOWN2[1] + 7 + i * 2, Math.PI)); for (let i = 0; i < 5; i++) await ped(TOWN2[0] + (i % 2 ? 1 : -1), TOWN2[1] + 32 + i * 4, Math.PI);
    let i = 0; const r = await watch(30, (t) => { if (i < 6 && t > i * 1.5) { const v = L[i++]; shot(); v.damage(300, pl, new V(0, 0, 1), v.pos.clone().add(new V(0, 1.2, 0))); } }, 5);
    g.cheats.god = false; line('rampage, six killed', r, r.top === 4);
  };
  const officer = async (x, z, h) => { if (P.spawnOfficer) return P.spawnOfficer(x, z, h); const c = await g.lib.spawn('Police_Male_03'); const K = g.peds.list[0] ? g.peds.list[0].constructor : (await ped(x, z + 60)).constructor; const cop = new K(g.peds, c, 'cop'); cop.pos.set(x, 0.15, z); cop.y = 0.15; cop.heading = h; cop.brain = (dt) => P.copBrain(cop, dt); cop.onDeath = (f) => { if (f === pl) P.crime('killcop', cop.pos); }; cop.onHurt = (f) => { if (f === pl) P.crime('assaultcop', cop.pos); }; cop.setPose(); g.engine.scene.add(c.root); g.peds.list.push(cop); P.cops.push(cop); return cop; };
  S.copkill = async () => {
    patrolOff(); noPeople(); await go(...TOWN2, 0); const c = await officer(TOWN2[0], TOWN2[1] + 9, Math.PI); await run(0.3);
    await shot(); c.damage(400, pl, new V(0, 0, 1), c.pos.clone().add(new V(0, 1.2, 0))); const r = await watch(12);
    line('killing an officer', r, r.top === 3);
  };
  S.coppunch = async () => {
    patrolOff(); noPeople(); await go(...TOWN2, 0); const c = await officer(TOWN2[0], TOWN2[1] + 1.1, Math.PI); await run(0.3);
    g.weapons.punch(pl); const r = await watch(3); line('punching an officer', r, r.top === 2);
  };
  S.hitrun = async () => {
    patrolOff(); noPeople(); await go(DOCK[0] + 30, DOCK[1] + 20, 0); const c = g.vehicles.spawn('sedan', -740 + 1.8, 0.1, 60, 0, {}); pl.enterCar(c); await run(0.8);
    const v = await ped(-740 + 1.8, 88, Math.PI / 2); v.dodgeT = 1e9; // does not see it coming
    await ped(-740 + 8, 96, Math.PI);
    pl.carInput = () => { c.throttle = 1; c.steer = 0; }; const r = await watch(22, (t) => { if (t > 6) pl.carInput = () => { c.throttle = 0; c.brake = 1; }; }); delete pl.carInput;
    line('hit and run, one bystander', r, r.top >= 1 && r.top <= 2, 'victim ' + (v.alive ? 'hurt' : 'dead'));
  };
  S.robbery = async () => {
    patrolOff(); noPeople(); const s = HWX.interiors.sites.find((q) => q.key === 'store'); const at = s.W.P(-7.5, 0.4, 3.0); await go(at[0], at[2], 0); await run(3);
    pl.weapon = 'pistol'; await run(0.3); const X = HWX.interiors.x || HWX.interiors; const pol0 = P.wanted; const pl0 = (X.places || []).find((q) => q.key === 'store');
    if (NEW) P.crime('robbery', pl.renderPos); else P.crime('mission', pl.renderPos, 2);
    const r = await watch(25); line('shop robbery', r, r.top === 2);
  };
  S.patrol = async () => {
    noPeople(); patrolOff(); await go(20 + 5, -160, 0); const c = g.vehicles.spawn('sedan', 20 - 5.1, 0.1, -300, 0, { paint: '#1d2f52' }); pl.enterCar(c); await run(0.8);
    let u = null; if (P.patrol && P.patrol.placeCar) u = P.patrol.placeCar(20 - 1.9, -190, 0); // stands in the lane on Poinciana Avenue, facing south
    c.body.setLinvel({ x: 0, y: 0, z: 26 }, true); pl.carInput = () => { c.throttle = 1; c.steer = c.group.position.z > -230 && c.group.position.z < -200 ? -0.25 : 0; };
    const r = await watch(20, (t) => { if (c.group.position.z > 60) pl.carInput = () => { c.throttle = 0.2; }; }); delete pl.carInput;
    line('driving wildly past a patrol car', r, r.top === 1, u ? '' : '(this build has no patrol cars)');
  };
  // stay hidden until everything is gone; the police start 200+ m away, the player stands behind a building out of the circle's way
  S.hide = async () => {
    patrolOff(); noPeople(); const res = [];
    for (let n = 1; n <= 5; n++) {
      await calm(); await go(-700, 700, 0); P.crime('mission', pl.renderPos, n); await run(0.2);
      // vanish: nobody sees the move, so the police only know the old place
      pl.teleport(new V(-215, HWX.interiors.sites[0].kind === 'garage' ? -3.6 : 0.2, 95), 0); await run(0.1);
      let t1 = -1; const r = await watch(200, (t) => { if (P.wanted === 0) { t1 = t; return false; } }); res.push(`★${n} ${t1 < 0 ? 'never' : t1.toFixed(0) + ' s'}`); const w = [0, 20, 40, 65, 90, 120][n];
      check(t1 > w * 0.5 && t1 < w * 1.25, 'hide ' + n);
    }
    out.push('hidden until all stars are gone (far away, indoors)   ' + res.join('  '));
  };
  S.hide2 = async () => {
    patrolOff(); noPeople(); const res = [];
    for (let n = 1; n <= 5; n++) {
      await calm(); await go(-700, 700, 0); P.crime('mission', pl.renderPos, n); const u0 = P.spawnUnit; P.spawnUnit = () => null; // nobody comes: the plain timer
      await run(0.2); if (NEW) { P.loseSight(); P.lastKnown.x += 45; } let t1 = -1; // inside the circle
      await run(200, (t) => { if (P.heli && P.heli.on) P.heli.pos.set(9000, 90, 0); if (P.wanted === 0) { t1 = t; return false; } }); P.spawnUnit = u0; /* the helicopter must not find you either */ res.push(`★${n} ${t1 < 0 ? 'never' : t1.toFixed(0) + ' s'}`); const w = [0, 20, 40, 65, 90, 120][n]; check(Math.abs(t1 - w) < w * 0.15 + 3, 'hide2 ' + n);
    }
    out.push('hidden inside the circle, nobody finds you            ' + res.join('  '));
  };
  S.switch = async () => {
    patrolOff(); noPeople(); const res = [];
    for (const sw of [0, 1]) {
      await calm(); await go(-560, 420, 0); const a = g.vehicles.spawn('muscle', -560, 0.2, 424, 0, { paint: '#b32428' }), b = g.vehicles.spawn('hatch', -554, 0.2, 424, 0, { paint: '#6cbf2a' }); a.hwMine = b.hwMine = true;
      pl.enterCar(a); await run(1); P.crime('mission', pl.renderPos, 2); const u0 = P.spawnUnit; P.spawnUnit = () => null; await run(0.2); if (NEW) P.loseSight();
      await run(3); if (sw) { pl.exitCar(); await run(0.3); pl.enterCar(b); await run(1); }
      let t1 = -1; await run(120, (t) => { if (P.wanted === 0) { t1 = t; return false; } }); P.spawnUnit = u0; res.push(t1);
    }
    out.push(`switching cars unseen (2 stars)     ${check(res[1] < res[0] * 0.8, 'switch')} same car ${res[0].toFixed(0)} s, other car ${res[1].toFixed(0)} s`);
  };
  S.surrender = async () => {
    patrolOff(); noPeople(); await calm(); await go(20 + 11.5, -20, 0); pl.money = 2000; P.crime(NEW ? 'cartheft' : 'mission', pl.renderPos, NEW ? undefined : 1); if (NEW) P.law.force(1);
    let t1 = -1, shots = 0; const f0 = g.weapons.fire; g.weapons.fire = function (s) { if (s && s.role === 'cop') shots++; return f0.apply(this, arguments); };
    const r = await watch(75, (t) => { if (NEW && t > 1 && !P.surrendering && pl.state === 'foot') P.surrender(true); if (g.deathT !== undefined && t1 < 0) t1 = t; if (t1 > 0 && g.deathT === undefined) return false; });
    g.weapons.fire = f0; line('giving up at 1 star', r, t1 > 0 && shots === 0, `arrested after ${t1.toFixed(0)} s, shots fired at you ${shots}, fine $${2000 - pl.money}, health ${pl.health.toFixed(0)}`);
  };
  // drives the player's car around the street grid like a decent driver
  const autopilot = (c, top = 24) => {
    let route = [], ri = 0; const T = g.traffic;
    return () => {
      const o = c.group.position; if (ri >= route.length) { const far = T.nodes.filter((n) => Math.hypot(n.x - o.x, n.z - o.z) > 350); route = T.route(T.nearestNode(o), far[Math.floor(Math.random() * far.length)]); ri = 0; }
      const n = route[ri]; if (Math.hypot(n.x - o.x, n.z - o.z) < 13) { ri++; return; }
      const yaw = c.yaw(), dx = n.x - o.x, dz = n.z - o.z, d = Math.hypot(dx, dz), ox = (-dz / d) * 2.7, oz = (dx / d) * 2.7, ax = n.x + ox - o.x, az = n.z + oz - o.z, a = Math.atan2(ax * Math.cos(yaw) - az * Math.sin(yaw), ax * Math.sin(yaw) + az * Math.cos(yaw));
      const nx = route[ri + 1]; let v = top; if (nx) { const t = Math.abs(Math.atan2(dx * (nx.z - n.z) - dz * (nx.x - n.x), dx * (nx.x - n.x) + dz * (nx.z - n.z))); if (t > 0.4) v = Math.min(v, Math.sqrt(81 + 13 * Math.max(0, d - 10))); }
      if (Math.abs(a) > 0.6) v = Math.min(v, 8); c.steer = Math.max(-1, Math.min(1, a * 2.2)); c.throttle = Math.max(-1, Math.min(1, (v - c.speed) * 0.4)); c.handbrake = false;
      c.apSt = Math.abs(c.speed) < 1 ? (c.apSt || 0) + 1 : 0; if (c.apSt > 45) { c.throttle = -1; c.steer = -c.steer; if (c.apSt > 100) c.apSt = 0; }
    };
  };
  const crew = () => ({ units: P.units.length, live: P.units.filter((u) => !u.v.dead && !u.v.stowed).length, cops: P.cops.filter((c) => c.alive).length, cars: g.vehicles.list.filter((v) => v.isPolice).length });
  S.five = async () => {
    yesPeople(); await calm(); patrolOff(false); g.cheats.god = true; await go(24, -150, 0); const c = g.vehicles.spawn('sedan', 20 - 1.9, 0.1, -150, 0, { paint: '#a7abaf' }); c.hwMine = true; pl.enterCar(c); await run(0.8); P.crime('mission', pl.renderPos, 5); g.vehicles.keep = c;
    let mx = { units: 0, live: 0, cops: 0, cars: 0 }, err0 = (window.__errs && window.__errs.size) || 0, seenT = 0, n = 0, dmin = 1e9, near = 0; const ap = autopilot(c, 23); pl.carInput = () => ap();
    const r = await watch(120, (t) => { c.health = 1000; c.hwFlat = 0; if (c.dead) return false; const k = crew(); for (const q in mx) mx[q] = Math.max(mx[q], k[q]); n++; if (P.seen) seenT++; const d = Math.min(...P.units.filter((u) => !u.rb && !u.v.dead).map((u) => u.v.group.position.distanceTo(pl.renderPos)), 999); if (d < 40) near++; if (P.wanted < 5) P.crime('mission', pl.renderPos, 5); }, 30);
    delete pl.carInput; g.cheats.god = false; const cerr = HWX.chase ? HWX.chase.err : 0;
    line('five stars for two minutes', r, mx.units <= 12 && cerr === 0 && (P.errors || 0) === 0, `max ${JSON.stringify(mx)}, seen ${Math.round((100 * seenT) / n)}% of the time, a car within 40 m ${Math.round((100 * near) / n)}%, errors ${cerr}/${P.errors || 0}/${((window.__errs && window.__errs.size) || 0) - err0} ${HWX.chase ? HWX.chase.errMsg : ''} ${P.errMsg || ''}, roadblocks ${HWX.chase.st.rb}, spun by police ${HWX.chase.st.pit}, spikes hit ${HWX.chase.st.spk}, heli ${HWX.chase.st.heli}`);
  };
  S.mission = async () => {
    patrolOff(); noPeople(); const L = []; for (let n = 1; n <= 5; n++) { await calm(); await go(...DOCK, 0); P.crime('mission', pl.renderPos, n); await run(0.1); L.push(`asked ${n} got ★${P.wanted}`); check(P.wanted === n, 'mission ' + n); }
    await calm(); P.crime('mission', pl.renderPos, 3); await run(1); P.clear(); await run(0.2); L.push('after clear() ★' + P.wanted); check(P.wanted === 0, 'mission clear'); out.push('mission-forced stars                ' + L.join(', '));
  };

  // ---- what each level brings, on foot: the player stands in the open and does nothing
  S.levels = async () => {
    patrolOff(); noPeople(); const rows = [];
    for (const [n, arm] of [[1, 0], [2, 0], [2, 1], [3, 0], [4, 0], [5, 0]]) {
      await calm(); await go(30.5, -140, Math.PI / 2); HWX.arsenal.equip(pl, arm ? 'pistol' : 'fists', true); const hits = []; let now = 0, shots = 0, t0 = -1; const d0 = pl.damage, f0 = g.weapons.fire;
      pl.damage = (a, from) => { if (from && from.role === 'cop') { P.hurtNow += a; hits.push([now, a]); } }; g.weapons.fire = function (s) { if (s && s.role === 'cop') { shots++; if (t0 < 0) t0 = now; } return f0.apply(this, arguments); };
      P.crime('mission', pl.renderPos, n); let first = -1, bust = -1, mc = 0, mo = 0, trucks = 0, heli = -1, far = 1e9;
      await run(50, (t) => { now = t; const L = P.units.filter((u) => !u.v.dead); mc = Math.max(mc, L.length); mo = Math.max(mo, P.cops.filter((c) => c.alive).length); trucks = Math.max(trucks, L.filter((u) => u.swat).length); if (first < 0 && L.some((u) => u.v.group.position.distanceTo(pl.renderPos) < 30)) first = t; if (heli < 0 && P.heli && P.heli.on && P.heli.pos.distanceTo(pl.renderPos) < 120) heli = t; if (g.deathT !== undefined) { bust = t; return false; } });
      delete pl.damage; pl.damage = d0; g.weapons.fire = f0; const sum = (s) => hits.filter((h) => h[0] - t0 < s).reduce((a, h) => a + h[1], 0);
      rows.push(`    ★${n}${arm ? ' armed' : ''}: first car ${first.toFixed(0)} s, cars ${mc}${trucks ? ' (trucks ' + trucks + ')' : ''}, officers ${mo}, shots ${shots}${t0 >= 0 ? ` from ${t0.toFixed(0)} s, would cost ${sum(1).toFixed(0)}/${sum(3).toFixed(0)}/${sum(6).toFixed(0)}/${sum(12).toFixed(0)} health after 1/3/6/12 s` : ''}${bust >= 0 ? ', arrested at ' + bust.toFixed(0) + ' s' : ''}${heli >= 0 ? ', helicopter at ' + heli.toFixed(0) + ' s' : ''}`);
      if (n === 1 || (n === 2 && !arm)) check(shots === 0 && bust > 0, 'levels ' + n); else check(shots > 0 && sum(1) < 25, 'levels ' + n + (arm ? ' armed' : ''));
      g.deathT = undefined; g.slowmo = 1; if (pl.state === 'busted') pl.respawn(pl.renderPos.clone(), 0);
    }
    out.push('standing in the open, unarmed or armed\n' + rows.join('\n'));
  };
  // ---- the same in a car driven at town speed by a simple driver
  S.chase = async () => {
    patrolOff(); noPeople(); const rows = []; const st = () => ({ ...HWX.chase.st });
    for (let n = 1; n <= 5; n++) {
      await calm(); await go(24, -150, 0); const c = g.vehicles.spawn('sedan', 20 - 1.9, 0.1, -150, 0, { paint: '#a7abaf' }); c.hwMine = true; pl.enterCar(c); await run(0.7); const s0 = st(); let shots = 0; const f0 = g.weapons.fire; g.weapons.fire = function (s) { if (s && s.role === 'cop') shots++; return f0.apply(this, arguments); };
      P.crime('mission', pl.renderPos, n); let first = -1, near = 0, seen = 0, k = 0, dent = 0, h = c.health, mc = 0, ram = 0; const ap = autopilot(c, 22); pl.carInput = () => ap();
      await run(55, (t) => { k++; if (c.health < h) { dent += h - c.health; } c.health = 1000; h = 1000; c.hwFlat = 0; if (P.wanted && P.wanted < n) P.law.force(n); mc = Math.max(mc, P.liveUnits()); if (P.closest < 40) { near++; if (first < 0) first = t; } if (P.seen) seen++; if (c.contactWith && c.contactWith.isPolice && c.contactT > 0) ram++; if (g.deathT !== undefined || P.wanted === 0) return false; });
      delete pl.carInput; g.weapons.fire = f0; const s1 = st(); rows.push(`    ★${n}: first car near ${first.toFixed(0)} s, cars ${mc}, near you ${Math.round((100 * near) / k)}%, seen ${Math.round((100 * seen) / k)}%, touching you ${(ram / 30).toFixed(1)} s, damage ${dent.toFixed(0)}/1000, spins tried/done ${s1.pitTry - s0.pitTry}/${s1.pit - s0.pit}, roadblocks ${s1.rb - s0.rb}, helicopter ${s1.heli - s0.heli}, shots ${shots}${P.wanted === 0 ? ', lost them' : ''}`);
      g.deathT = undefined; g.slowmo = 1; if (n === 1) check(ram < 25 && shots === 0, 'chase 1 star: no ramming');
    }
    out.push('driving at 80 km/h through the streets\n' + rows.join('\n'));
  };
  // ---- recognised again: a cruiser comes across you 30 m ahead, looking your way
  S.again = async () => {
    patrolOff(); noPeople(); const res = [];
    for (const [name, other, hour0, dist] of [['same car', 0, 12, 30], ['same car, 70 m away', 0, 12, 70], ['same car at night, 45 m', 0, 0.5, 45], ['another car', 1, 12, 30]]) {
      await calm(); hour(hour0); await go(-560, 420, 0); const a = g.vehicles.spawn('muscle', -588.2, 0.2, 440, 0, { paint: '#b32428' }), b = g.vehicles.spawn('hatch', -584.5, 0.2, 440, 0, { paint: '#6cbf2a' }); a.hwMine = b.hwMine = true;
      pl.enterCar(a); await run(1); P.crime('mission', pl.renderPos, 2); const u0 = P.spawnUnit; P.spawnUnit = () => null; await run(0.2); P.loseSight(); if (other) { pl.exitCar(); await run(0.3); pl.enterCar(b); await run(1); } await run(2);
      const v = g.vehicles.spawn('police', -588.2, 0.1, 440 + dist, Math.PI, {}); v.isPolice = v.police = true; const u = P.makeUnit(v); u.rb = 1; const s0 = P.step; P.step = () => {}; v.brake = 1; let t1 = -1; await run(20, (t) => { if (P.seen) { t1 = t; return false; } }); P.step = s0; P.spawnUnit = u0; res.push(`${name} ${t1 < 0 ? 'not within 20 s' : t1.toFixed(1) + ' s'}`); if (!other) check(t1 > 0.3 && t1 < 9, 'again ' + name); else check(t1 < 0 || t1 > 5, 'again ' + name);
    }
    hour(12); out.push('seen again while they search            ' + res.join(', '));
  };
  S.ticket = async () => {
    patrolOff(); noPeople(); await calm(); await go(24, -150, 0); pl.money = 1000; const c = g.vehicles.spawn('sedan', 20 - 1.9, 0.1, -150, 0, {}); c.hwMine = true; pl.enterCar(c); await run(0.7); const u = P.patrol.placeCar(20 - 5.3, -172, 0); await run(0.3);
    const n0 = P.law.record.tickets;
    for (const k of ['speeding', 'redlight', 'pavement']) { P.crime(k, pl.renderPos); await run(0.2); } const r = await watch(45, () => P.wanted > 0 || undefined); await run(0.5);
    line('traffic offences only, pull over', r, r.top === 1 && P.law.record.tickets === n0 + 1 && g.deathT === undefined, `paid $${1000 - pl.money}, tickets ${P.law.record.tickets - n0}, still driving ${pl.state === 'car'}`);
  };
  S.save = async () => { const L = P.law.part; const a = JSON.stringify(L.save()); L.load({ n: { assault: '3', nonsense: 5, gunfire: NaN }, busted: -4, top: 99 }); const b = JSON.stringify(L.save()); L.load(null); L.load('x'); L.load(JSON.parse(a)); const same = JSON.stringify(L.save()) === a; out.push(`record saved and read back             ${check(same && !/nonsense/.test(b), 'save')} ${a.length} characters, damaged data becomes ${b}`); };

  // ---- odd places
  const at = async (name, n, sec, setup, want, each) => { patrolOff(); noPeople(); await calm(); const T = { n, note: '' }; await setup(T); const st0 = { ...P.officers.stat }; let shots = 0, bust = -1, near = 999; const f0 = g.weapons.fire; g.weapons.fire = function (s) { if (s && s.role === 'cop') shots++; return f0.apply(this, arguments); }; g.cheats.god = true; P.law.force(T.n); const r = await watch(sec, (t) => { if (each) each(t, T); if (P.wanted && P.wanted < T.n && !T.lose) P.law.force(T.n); for (const c of P.cops) if (c.alive) near = Math.min(near, c.pos.distanceTo(P.body())); if (g.deathT !== undefined) { bust = t; return false; } }); g.weapons.fire = f0; g.cheats.god = false; const s = P.officers.stat; const res = { bust, shots, near, r, heli: !!(P.heli && P.heli.on), cops: P.cops.filter((c) => c.alive).length }; g.deathT = undefined; g.slowmo = 1; out.push(`${name.padEnd(38)} ${check(want(res), name).padEnd(4)} ${bust >= 0 ? 'arrested at ' + bust.toFixed(0) + ' s' : 'not arrested'}, closest officer ${near.toFixed(1)} m, shots ${shots}, helicopter ${res.heli ? 'yes' : 'no'}, stuck ${s.stuck - st0.stuck}, freed ${s.freed - st0.freed}, back in car ${s.boarded - st0.boarded} ${T.note}`); };
  const roof = (x, z) => { const L = g.city.lots.filter((l) => l.type === 'midrise' && l.floors < 8).sort((a, b) => Math.hypot((a.x0 + a.x1) / 2 - x, (a.z0 + a.z1) / 2 - z) - Math.hypot((b.x0 + b.x1) / 2 - x, (b.z0 + b.z1) / 2 - z))[0]; const cx = (L.x0 + L.x1) / 2, cz = (L.z0 + L.z1) / 2; return new V(cx, g.physics.groundY(cx, cz, 150) + 0.1, cz); };
  S.roof = async () => at('on a roof, 1 star', 1, 45, async (T) => { const r = roof(...TOWN2); pl.teleport(r, 0); await run(0.5); T.note = 'roof at ' + r.y.toFixed(0) + ' m'; }, (q) => q.bust < 0);
  S.indoors = async () => at('inside the shop, 1 star', 1, 60, async () => { const s = HWX.interiors.sites.find((q) => q.key === 'store'), a = s.W.P(-3, 0.4, 10); await go(a[0], a[2], 0); await run(2.5); }, (q) => q.bust > 0);
  S.alley = async () => at('in a back garden, 1 star', 1, 60, async (T) => { const l = g.city.lots.filter((q) => q.type === 'house' && !q.pool)[6], z = l.front === 'n' ? l.z1 - 1.6 : l.z0 + 1.6; await go((l.x0 + l.x1) / 2, z, 0); await run(0.5); }, (q) => q.bust > 0);
  S.swim = async () => at('swimming off the beach, 2 stars', 2, 45, async (T) => { pl.teleport(new V(622, -0.4, 40), 0); await run(1.5); T.note = 'state ' + pl.state; }, (q) => q.heli);
  S.boat = async () => at('in a boat, 3 stars', 3, 50, async (T) => { const b = HWX.boat.boats.find((q) => !q.driver && !q.sunk); pl.teleport(new V(b.x, 1.2, b.z), 0); await run(0.4); key('f'); await run(0.2); key('f', false); await run(1); T.b = b; T.note = 'state ' + pl.state; }, (q) => q.heli, (t, T) => { if (t > 1 && T.b) { T.b.thr = 1; } });
  S.fly = async () => at('in the helicopter, 3 stars', 3, 60, async (T) => { const h = HWX.heli.list[0]; h.stolen = true; pl.teleport(h.group.position.clone().add(new V(2.2, 0.2, 0.6)), 0); await run(0.4); key('f'); await run(0.2); key('f', false); await run(1); T.note = 'state ' + pl.state; key(' ', true); await run(14); }, (q) => q.heli, (t, T) => { if (t > 6) key(' ', false); T.note = 'state ' + pl.state + ', height ' + pl.renderPos.y.toFixed(0) + ' m, police helicopter ' + (P.heli && P.heli.on ? P.heli.pos.distanceTo(pl.renderPos).toFixed(0) + ' m away, sees you ' + !!P.heli.spot : 'none'); });
  S.airfield = async () => at('on the airfield, 1 star', 1, 100, async () => { await go(-960, 10, 0); await run(0.5); }, (q) => q.bust > 0);
  S.play = async () => { yesPeople(); await calm(); patrolOff(false); g.cheats.god = false; await go(30.5, -140, 0); const e0 = (window.__errs && window.__errs.size) || 0; let t2 = 0, cars = 0, beat = 0; const r = await watch(60, (t) => { cars = Math.max(cars, P.patrol.cars.length); beat = Math.max(beat, P.cops.filter((c) => c.beat).length); if (t > t2) { t2 = t + 4; key('w', Math.random() < 0.8); g.cam.yaw += Math.random() * 1.5 - 0.7; } }); key('w', false); line('a minute of ordinary play', r, r.top === 0 && P.errors === 0, `patrol cars ${cars}, officers on the beat ${beat}, errors ${P.errors}/${HWX.chase.err}/${((window.__errs && window.__errs.size) || 0) - e0}`); };

  // ---- nine complete chases: 60 s of trouble at 1, 3 and 5 stars on foot, by car and by boat, then the player hides until it is over.
  //      A watchman notes cars and officers that get nowhere, appear in view, stand in walls or shoot through them.
  S.full = async () => {
    const rows = [], N = P.officers.nav, ph = g.physics, box = new ph.R.Ball(0.16), mask = (0xffff << 16) | 1, only = (Q.get('how') || 'foot,car,boat').split(','), lv = (Q.get('lv') || '1,3,5').split(',').map(Number);
    yesPeople();
    for (const how of only) for (const n of lv) {
      await calm(); patrolOff(false); g.cheats.god = true; pl.health = 100; let c = null, b = null, ap = null, path = null, pi = 0;
      if (how === 'boat') { b = HWX.boat.boats.find((q) => q.k.slot && !q.driver && !q.sunk && !q.used1 && !q.id.startsWith('berth') && !q.auto); b.used1 = 1; pl.teleport(new V(b.x, 1.2, b.z), 0); g.cam.inited = false; await run(0.6); key('f'); await run(0.2); key('f', false); await run(0.6); }
      else { await go(24 + (n - 1) * 40, -150, 0); tpop0(pl.renderPos, true); pop0(pl.renderPos, true); if (how === 'car') { const l = g.traffic.lanes.filter((q) => q.len > 70).sort((p, q) => Math.hypot(p.ax - pl.renderPos.x, p.az - pl.renderPos.z) - Math.hypot(q.ax - pl.renderPos.x, q.az - pl.renderPos.z))[0]; for (const o of [...g.traffic.cars]) if (o.v.group.position.distanceTo(pl.renderPos) < 45) { const v = o.v; g.traffic.removeCar(o); v.ai = null; g.vehicles.remove(v); } c = g.vehicles.spawn('sedan', l.ax + l.ux * 14, 0.1, l.az + l.uz * 14, l.yaw, { paint: '#a7abaf' }); c.hwMine = true; pl.enterCar(c); await run(0.8); ap = autopilot(c, 22); pl.carInput = () => ap(); } }
      const W = { popCar: 0, popCop: 0, popD: 999, stuckCar: 0, stuckCop: 0, wall: 0, thru: 0, shots: 0, hits: 0, busted: 0, near: 999, where: new Set() }, seenCars = new Set(P.units.map((u) => u.v)), seenCops = new Set(P.cops); let now = 0;
      const f0 = g.weapons.fire, d0 = pl.damage; let hit = false; pl.damage = function (a, from) { if (from && from.role === 'cop') { hit = true; W.hits++; } };
      g.weapons.fire = function (s, m, t, o) { hit = false; const from = m.clone(), r = f0.apply(this, arguments); if (s && s.role === 'cop') { W.shots++; const me = P.body(), x = me.x - from.x, y = me.y + 1 - from.y, z = me.z - from.z, d = Math.hypot(x, y, z), h = ph.ray(from.x, from.y, from.z, x / d, y / d, z / d, d - 1.2, 1); if (hit && h) W.thru++; } return r; };
      const eye = (o, y) => { const cp = g.engine.camera.position, d = cp.distanceTo(o); return d < 170 && g.traffic.hwSeen(o.x, o.z, y) ? d : 0; };
      const watchman = () => {
        for (const u of P.units) { const o = u.v.group.position; if (!seenCars.has(u.v)) { seenCars.add(u.v); const d = u.wasPatrol ? 0 : eye(o, 1.3); if (d) { W.popCar++; W.popD = Math.min(W.popD, d); W.where.add('car appears ' + d.toFixed(0) + ' m away'); } } if (u.deployed || u.parked || u.empty || u.rb || u.v.dead || u.v.driver || u.v.stowed || u.leave) { u.wT = 0; continue; } u.wT = (u.wT || 0) + 1 / 30; if (!u.wP || Math.hypot(o.x - u.wP.x, o.z - u.wP.z) > 5) { u.wP = o.clone(); u.wT = 0; } else if (u.wT > 11 && o.distanceTo(P.seen ? P.body() : u.goal || P.lastKnown) > 30) { u.wT = 0; W.stuckCar++; { const w = u.route[u.ri] || {}; W.where.add(`${how} t${now.toFixed(0)} car at ${o.x.toFixed(0)},${o.z.toFixed(0)} thr ${u.v.throttle.toFixed(1)} v ${u.v.speed.toFixed(1)} point ${w.x && w.x.toFixed(0)},${w.z && w.z.toFixed(0)}${w.end ? ' end' : ''} ${u.ri}/${u.route.length} block ${(u.block || 0).toFixed(1)} los ${+!!u.los} box ${u.box || 0} stucks ${u.stucks} me ${P.body().toArray().map((q) => q.toFixed(0))} seen ${+P.seen}`); } } }
        for (const q of P.cops) { if (!q.alive || q.state === 'down') continue; if (!seenCops.has(q)) { seenCops.add(q); if (!q.unit) { const d = eye(q.pos, 1.3); if (d) { W.popCop++; W.where.add('officer appears ' + d.toFixed(0) + ' m away'); } } } if (q.speed > 0.8 && !q.beat) { q.wT = (q.wT || 0) + 1 / 30; if (!q.wP || q.pos.distanceTo(q.wP) > 1.5) { q.wP = q.pos.clone(); q.wT = 0; } else if (q.wT > 6) { q.wT = 0; W.stuckCop++; W.where.add('officer ' + q.mode + ' at ' + q.pos.toArray().map((x) => x.toFixed(0))); } } else q.wT = 0; if (!(q.hopT > 0) && Math.random() < 0.1 && ph.world.intersectionWithShape({ x: q.pos.x, y: q.pos.y + 1.1, z: q.pos.z }, { x: 0, y: 0, z: 0, w: 1 }, box, undefined, mask)) { W.wall++; if (W.wall < 4) W.where.add('in a wall at ' + q.pos.toArray().map((x) => x.toFixed(1))); } W.near = Math.min(W.near, q.pos.distanceTo(P.body())); }
      };
      P.crime('mission', pl.renderPos, n); let first = -1, seen = 0, k = 0;
      await run(60, (t) => {
        now = t; k++; pl.health = 100; if (P.seen) seen++; if (Q.get('trace') && P.heli && P.heli.on && k % 90 === 0) { const h = P.heli.pos, me = pl.renderPos; W.where.add(`t${t.toFixed(0)} heli ${Math.hypot(h.x - me.x, h.z - me.z).toFixed(0)} m, y ${h.y.toFixed(0)}, spot ${+!!P.heli.spot} left ${P.heli.left} sp ${P.speed().toFixed(1)} last ${Math.hypot(P.lastKnown.x - me.x, P.lastKnown.z - me.z).toFixed(0)} m away, recog ${P.search.recog.toFixed(1)}`); } if (P.wanted && P.wanted < n) P.law.force(n); if (c) { c.health = 1000; c.hwFlat = 0; } if (b) { b.thr = 1; b.rud = Math.sin(t * 0.25) * 0.35; }
        if (how === 'foot') { key('shift', true); const o = pl.renderPos; if (!path || pi >= path.length || t > path.t) { const a = Math.random() * 6.28, r = N.path(o.x, o.z, o.x + Math.sin(a) * 45, o.z + Math.cos(a) * 45); path = r.pts; path.t = t + 9; pi = 0; } const w = path[pi]; if (w) { if (Math.hypot(w.x - o.x, w.z - o.z) < 1) pi++; g.cam.yaw = Math.atan2(w.x - o.x, w.z - o.z) + (g.cam.yawIsBack ? Math.PI : 0); key('w', true); } }
        watchman(); if (first < 0 && P.closest < 40) first = t; if (g.deathT !== undefined) { W.busted = t; return false; } if (P.wanted === 0) return false;
      });
      key('w', false); key('shift', false); delete pl.carInput; const mid = P.wanted;
      let end = 0; // now get away: out of sight in the car park, by boat far out
      if (!W.busted && P.wanted) { if (pl.state === 'car') { pl.exitCar(); await run(0.2); if (pl.state !== 'foot') pl.respawn(pl.renderPos.clone(), 0); } if (how !== 'boat') pl.teleport(new V(-215, -3.6, 95), 0); end = -1; await run(how === 'boat' ? 330 : 230, (t) => { if (b) { b.thr = 1; b.rud = 0; } watchman(); if (g.deathT !== undefined) { W.busted = 60 + t; end = t; return false; } if (P.wanted === 0) { end = t; return false; } }); }
      g.weapons.fire = f0; delete pl.damage; if (pl.damage !== d0) pl.damage = d0; g.cheats.god = false; g.deathT = undefined; g.slowmo = 1;
      if (end < 0) W.where.add(`never: state ${pl.state} at ${pl.renderPos.toArray().map((x) => x.toFixed(0))} seen ${P.seen} hide ${P.search.hide.toFixed(0)} rate ${P.search.hideRate()} heli ${P.heli && P.heli.on} officers ${P.cops.filter((q) => q.alive).map((q) => q.mode + ' ' + q.d.toFixed(0) + (q.los ? ' los' : '')).slice(0, 4)}`); if (pl.state !== 'foot') pl.respawn(new V(24, 0.4, -150), 0); const lim = how === 'boat' ? 320 : [0, 60, 0, 115, 0, 200][n], bad = W.popCar + W.popCop > 0 || W.stuckCar > 1 || W.stuckCop > 1 || W.thru > 0 || W.wall > 6 || (end < 0) || end > lim;
      rows.push(`    ${check(!bad, 'full ' + how + ' ' + n).padEnd(4)} ★${n} ${how.padEnd(4)}: near after ${first.toFixed(0)} s, seen ${Math.round((100 * seen) / k)}%, closest officer ${W.near.toFixed(0)} m, shots ${W.shots} (${W.hits} hit)${W.busted ? ', arrested at ' + W.busted.toFixed(0) + ' s' : ''}, over ${end < 0 ? 'NEVER' : end.toFixed(0) + ' s after hiding'}; stuck cars ${W.stuckCar}, stuck officers ${W.stuckCop}, appeared in view ${W.popCar}+${W.popCop}, in walls ${W.wall}, hits through walls ${W.thru}${W.where.size ? '\n         ' + [...W.where].slice(0, Q.get('trace') ? 40 : 7).join(' · ') : ''}`);
    }
    out.push('complete chases\n' + rows.join('\n'));
  };

  const all = Object.keys(S), list = pick[0] === 'all' ? all : pick; const t0 = performance.now();
  for (const k of list) { if (!S[k]) { out.push('no scenario ' + k + ' (' + all.join(', ') + ')'); continue; } const t = performance.now(); try { await calm(); await S[k](); } catch (e) { fails.push(k); out.push(k + ' ERROR ' + String((e && e.stack) || e).slice(0, 500)); } out[out.length - 1] += `   [${((performance.now() - t) / 1000).toFixed(0)} s]`; }
  if (NEW) out.push(fails.length ? 'FAILED: ' + fails.join(', ') : `ALL ${list.length} OK`);
  if (P.errMsg) out.push('police errors: ' + P.errors + ' ' + P.errMsg);
  return (NEW ? 'NEW BUILD' : 'OLD BUILD') + ' seed ' + SEED + '\n' + out.join('\n') + `\n(${((performance.now() - t0) / 1000).toFixed(0)} s)`;
}
