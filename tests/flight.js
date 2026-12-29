async () => {
  // Flight numbers, flown by a test pilot (nothing is drawn):  python3 tests/kit.py js @tests/flight.js [--query 'only=takeoff,stall']
  // Works on the plane through its controls only (ctl.thr/el/ail/rud/brake) or through real keys, so it can be run on any version of the flight model.
  // Sections: takeoff climb top roll turn hands stall glide land taxi cam mouse heli
  const g = window.__game, HWX = window.HWX, T = window.__THREE || null;
  const q = new URLSearchParams(location.search), only = (q.get('only') || '').split(',').filter(Boolean), kind = +(q.get('plane') || 0);
  const want = (n) => !only.length || only.includes(n);
  let waited = 0; for (; waited < 400 && !HWX.planes[kind]; waited++) { await run(0.1); await new Promise((r) => setTimeout(r, 15)); } // (they are built one after the other after the start)
  const p = HWX.planes[kind], pl = g.player, V3 = p.pos.constructor, Q = p.q.constructor;
  const R = (x, d = 1) => (x == null || !Number.isFinite(x) ? String(x) : +x.toFixed(d)), deg = (r) => (r * 180) / Math.PI, out = [];
  const log = (...a) => out.push(a.join(' '));
  g.cheats.god = true;
  for (const c of [...g.vehicles.list]) if (!c.stowed && c.group.position.x < -780) g.vehicles.remove(c);
  // test pilot: when AP is set it owns the controls, otherwise the real keyboard does
  let AP = null; const oneG = 9.81;
  HWX.pIn.unshift((pp, dt, inp) => { if (!AP || !pp.craft) return false; AP(pp.craft, dt); return true; });
  const free = (c) => { c.el = c.ail = c.rud = c.brake = 0; };
  const board = async () => {
    AP = null; for (const k of ['w', 's', 'a', 'd', 'q', 'e', ' ', 'space', 'arrowup', 'arrowdown', 'shift', 'control']) key(k, false);
    if (pl.craft !== p) {
      if (pl.craft && pl.craft.ejectPilot) pl.craft.ejectPilot(false);
      p.reset(); pl.teleport(new V3(p.pos.x + 3, p.pos.y - 0.9, p.pos.z + 2), 0); await run(0.3); HWX.planeEnter(p);
    }
    await run(1.2);
  };
  const onRunway = async () => { if (pl.craft === p) { p.ejectPilot(false); } p.reset(); await run(0.2); pl.teleport(new V3(p.pos.x + 3, 0.1, p.pos.z + 2), 0); await run(0.3); HWX.planeEnter(p); await run(1.2); };
  // put it in the air: height, speed (m/s), bank and pitch in degrees, throttle
  const air = async (o) => {
    if (p.dead || pl.craft !== p) await onRunway();
    const e = new p.pos.constructor(); AP = (c) => { free(c.ctl); c.ctl.thr = o.thr ?? 0.7; };
    p.mode = 'air'; const yaw = o.yaw ?? -Math.PI / 2, b = ((o.bank || 0) * Math.PI) / 180, th = ((o.pitch ?? 2) * Math.PI) / 180, ga = ((o.gamma || 0) * Math.PI) / 180;
    const qy = new Q().setFromAxisAngle(new V3(0, 1, 0), yaw), qp = new Q().setFromAxisAngle(new V3(1, 0, 0), -th), qb = new Q().setFromAxisAngle(new V3(0, 0, 1), b);
    p.q.copy(qy).multiply(qp).multiply(qb); p.pos.set(o.x ?? -300, o.y, o.z ?? 700); p.vel.set(Math.sin(yaw) * Math.cos(ga), Math.sin(ga), Math.cos(yaw) * Math.cos(ga)).multiplyScalar(o.v);
    p.w.set(0, 0, 0); p.health = 100; p.stallT = 0; if (p.gear) for (const e of p.gear) e.bent = false; p.pPos.copy(p.pos); p.pQ.copy(p.q); p.ground = null; p.groundT = 0; p.syncBody(true); p.ctl.thr = o.thr ?? 0.7; p.engineOn = true; p.rpm = 2200;
    if (p.airborne) p.airborne();
    free(p.ctl);
  };
  const att = () => p.attitude(), spd = () => p.vel.length(), kmh = () => spd() * 3.6;
  const stat = () => `v ${R(kmh(), 0)} km/h  h ${R(p.pos.y, 0)} m  vs ${R(p.vel.y)}  pitch ${R(deg(att().pitch), 0)}  bank ${R(deg(att().bank), 0)}`;
  // hold a bank and a climb rate like a careful pilot
  const holdBank = (deg0, vs = 0) => (c, dt) => {
    c.ctl.ail = Math.max(-1, Math.min(1, (deg0 * Math.PI) / 180 / c.S.turn.bank)); // (the stick says how far to bank)
    c._i = Math.max(-0.6, Math.min(0.6, (c._i || 0) + (vs - c.vel.y) * dt * 0.05)); c.ctl.el = Math.max(-1, Math.min(1, (vs - c.vel.y) * 0.09 + c._i));
  };

  if (want('takeoff')) {
    for (const mode of ['pull at 95 km/h', 'hands off']) {
      await onRunway(); const x0 = p.pos.x; let t0 = 0, done = null, tp = 0; key('w', true);
      await run(40, (t) => {
        if (mode !== 'hands off' && kmh() > 95) key('arrowdown', true);
        if (p.mode === 'air' && !done) { done = { t, d: Math.abs(p.pos.x - x0), v: kmh() }; key('arrowdown', false); tp = t; }
        return !(done && (p.pos.y > 16 || t > tp + 12));
      });
      log('TAKE-OFF', mode + ':', done ? `run ${R(done.d, 0)} m, ${R(done.t)} s, lift-off ${R(done.v, 0)} km/h; over 15 m after ${R(Math.abs(p.pos.x - x0), 0)} m; then ${stat()}` : 'never lifted off, ' + stat());
      key('w', false);
    }
  }
  if (want('climb')) {
    for (const el of [0, 0.3, 0.6, 1]) {
      await air({ y: 150, v: 45, thr: 1 }); AP = (c) => { free(c.ctl); c.ctl.thr = 1; c.ctl.el = el; c.ctl.ail = Math.max(-0.4, Math.min(0.4, -c.attitude().bank * 2)); };
      await run(12); const y0 = p.pos.y; let mn = 99; await run(10, () => { mn = Math.min(mn, spd()); });
      log('CLIMB full power, elevator', el + ':', `${R((p.pos.y - y0) / 10, 1)} m/s at ${R(kmh(), 0)} km/h, pitch ${R(deg(att().pitch), 0)}, stalled ${!!p.stalled}`);
    }
  }
  if (want('top')) {
    await air({ y: 250, v: 60, thr: 1 }); AP = holdBank(0, 0); p.ctl.thr = 1; await run(45); log('TOP SPEED level:', stat());
    await air({ y: 300, v: 55, thr: 0.7 }); AP = null; p.ctl.thr = 0.7; await run(40); log('CRUISE 70% hands off 40 s:', stat());
    await air({ y: 700, v: 60, pitch: -40, gamma: -40, thr: 1 }); AP = (c) => { free(c.ctl); c.ctl.el = -0.6; c.ctl.thr = 1; }; let mx = 0; await run(8, () => { mx = Math.max(mx, kmh()); return p.pos.y > 120; }); log('DIVE full power:', R(mx, 0), 'km/h');
  }
  if (want('roll')) {
    for (const v of [40, 55, 75]) {
      await air({ y: 400, v, thr: 0.8 }); await run(1.5); let acc = 0, pb = att().bank, y0 = p.pos.y, mn = 1e9, tt = 0, wm = 0; AP = null; await run(4); key('d', true); await run(0.07); key('d', false); await run(0.07); key('d', true);
      await run(12, (t) => { const b = att().bank; let d = b - pb; if (d > Math.PI) d -= 2 * Math.PI; if (d < -Math.PI) d += 2 * Math.PI; acc += d; pb = b; mn = Math.min(mn, p.pos.y); wm = Math.max(wm, Math.abs(p.w.z)); tt = t; return Math.abs(acc) < 2 * Math.PI - 0.5 && !p.dead; });
      key('d', false); log('ROLL 360 at', R(v * 3.6, 0), 'km/h:', `${R(tt, 1)} s, peak ${R(deg(wm), 0)} deg/s, height ${R(p.pos.y - y0, 0)} m, turned ${R(deg(acc), 0)} deg`);
    }
  }
  if (want('turn')) {
    for (const [b, v] of [[30, 50], [45, 50], [60, 55]]) {
      await air({ y: 300, v, thr: 0.8 }); p._i = 0; AP = holdBank(b, 0); await run(8); const c0 = { yaw: att().yaw, y: p.pos.y }; let s = 0, py = att().yaw, V = 0, n = 0, bs = 0, beta = 0;
      await run(10, () => { let d = att().yaw - py; if (d > Math.PI) d -= 2 * Math.PI; if (d < -Math.PI) d += 2 * Math.PI; s += d; py = att().yaw; V += spd(); n++; bs += deg(att().bank); const l = new V3(-1, 0, 0).applyQuaternion(p.q); beta = Math.max(beta, Math.abs(deg(Math.asin(l.dot(p.vel) / Math.max(1, spd()))))); });
      V /= n; const rate = Math.abs(s) / 10; log('TURN', b + ' deg:', `held ${R(bs / n, 0)}, ${R(deg(rate), 1)} deg/s, radius ${R(V / rate, 0)} m at ${R(V * 3.6, 0)} km/h (ideal ${R((V * V) / (oneG * Math.tan((b * Math.PI) / 180)), 0)} m), height ${R(p.pos.y - c0.y, 0)} m, max slip ${R(beta)} deg`);
    }
    // the same with keys only: hold D for 1 s then let go
    await air({ y: 300, v: 50, thr: 0.8 }); AP = null; key('d', true); await run(1); const b1 = deg(att().bank); await run(0.5); key('d', false); const b2 = deg(att().bank); const y0 = p.pos.y; let s = []; await run(6, (t) => { if (Math.abs(t - Math.round(t)) < 0.017) s.push(R(deg(att().bank), 0)); }); log('KEY D 1.5 s:', `bank after 1 s ${R(b1, 0)}, 1.5 s ${R(b2, 0)}, then each second ${s.join(' ')}, height ${R(p.pos.y - y0, 0)} m`);
    await air({ y: 300, v: 50, thr: 0.8 }); AP = null; key('d', true); await run(5); log('KEY D held 5 s:', stat()); key('d', false);
  }
  if (want('hands')) {
    for (const [b, th] of [[30, 2], [60, 0], [170, 0], [0, -35], [0, 40]]) {
      await air({ y: 400, v: 50, bank: b, pitch: th, gamma: b ? 0 : th, thr: 0.7 }); AP = null; const s = []; let mnv = 999, mxv = 0, y0 = p.pos.y, jm = 0, wx = p.w.x; await run(20, (t) => { const j = Math.abs(p.w.x - wx) * 30; wx = p.w.x; jm = Math.max(jm, j); mnv = Math.min(mnv, kmh()); mxv = Math.max(mxv, kmh()); if (Math.abs((t % 2.5)) < 0.017) s.push(`${R(deg(att().bank), 0)}/${R(deg(att().pitch), 0)}/${R(p.pos.y - y0, 0)}`); });
      log(`HANDS OFF from bank ${b} pitch ${th} (bank/pitch/height every 2.5 s):`, s.join('  '), `| speed ${R(mnv, 0)}-${R(mxv, 0)} km/h, pitch accel max ${R(deg(jm), 0)} deg/s2`);
    }
    await air({ y: 300, v: 50, thr: 0.7 }); AP = null; await run(5); let hs = [], v0 = p.vel.y; await run(30, (t) => { hs.push(p.vel.y); }); log('LEVEL hands off 30 s: climb rate', R(Math.min(...hs)), 'to', R(Math.max(...hs)), 'm/s,', stat());
  }
  if (want('stall')) {
    for (const thr of [0, 1]) {
      await air({ y: 500, v: 40, thr }); p._i = 0; let vs = null, y0 = 0, buff = null; AP = (c, dt) => { holdBank(0, 0)(c, dt); c.ctl.thr = thr; c.ctl.el = Math.min(1, Math.max(c.ctl.el, thr ? 0.9 : 0)); };
      await run(60, () => { if (!buff && (p.buffet > 0.05)) buff = kmh(); if (p.stalled && !vs) { vs = kmh(); y0 = p.pos.y; } return !vs && !p.dead; });
      if (!vs) { log('STALL throttle', thr + ':', 'no stall in 60 s', stat()); continue; }
      AP = (c) => { free(c.ctl); c.ctl.thr = thr; c.ctl.el = 1; }; let mb = 0, mp = 0, ws = 0; await run(4, () => { mb = Math.max(mb, Math.abs(deg(att().bank))); mp = Math.min(mp, deg(att().pitch)); ws = Math.max(ws, -p.vel.y); }); const s1 = stat();
      const yR = p.pos.y; AP = (c) => { free(c.ctl); c.ctl.thr = 1; }; let low = p.pos.y, tr = 0; await run(20, (t) => { low = Math.min(low, p.pos.y); tr = t; return !(p.vel.y > 0 && !p.stalled && t > 0.5); });
      log('STALL throttle', thr + ':', `at ${R(vs, 0)} km/h (buffet from ${buff ? R(buff, 0) : '-'}); stick held back 4 s: max bank ${R(mb, 0)}, lowest nose ${R(mp, 0)}, sink ${R(ws)} m/s, now ${s1}; let go: level after ${R(tr)} s, lost ${R(yR - low, 0)} m more (total ${R(y0 - low, 0)} m)`);
    }
  }
  if (want('glide')) {
    for (const el of [0, 0.25]) { await air({ y: 600, v: 45, thr: 0 }); AP = (c) => { free(c.ctl); c.ctl.thr = 0; c.ctl.el = el; if (q.get('dead')) c.engineOn = false; }; await run(20); const a = p.pos.clone(); await run(12); const dh = a.y - p.pos.y, dd = Math.hypot(a.x - p.pos.x, a.z - p.pos.z); log('GLIDE idle, elevator', el + ':', `${R(dd / dh)} : 1 at ${R(kmh(), 0)} km/h, sink ${R(dh / 12)} m/s`); }
  }
  if (want('land')) {
    const s = []; for (const [v, sink] of [[30, 1], [30, 2], [30, 3], [30, 4], [30, 5], [30, 6], [30, 8], [45, 2], [60, 1]]) {
      await air({ y: 1.0 + 0.05 + sink * 0.25, x: -950, z: -120, v, thr: 0, pitch: 3, gamma: 0 }); p.vel.y = -sink; const h0 = p.health; let bounce = 0, was = 0; await run(4, () => { if (p.mode === 'ground' && !was) was = 1; if (was && p.mode === 'air') bounce = 1; return !p.dead; });
      s.push(`${R(v * 3.6, 0)}km/h/${sink}m/s:${p.dead ? 'CRASH(' + p.crashWhy + ')' : p.mode + ' health ' + R(p.health, 0) + (p.gear != null && p.gear.bent ? ' bent gear' : '') + (bounce ? ' bounced' : '')}`);
    } log('LANDING', s.join('  '));
    // side drift, banked, nose low
    const s2 = []; for (const [nm, o] of [['bank 12', { bank: 12 }], ['bank 25', { bank: 25 }], ['nose -8', { pitch: -8 }], ['nose +14', { pitch: 14 }], ['drift 8 m/s', { drift: 8 }], ['belly on grass', { z: -180 }]]) { await air({ y: 1.9, x: -950, z: o.z ?? -120, v: 31, thr: 0, pitch: o.pitch ?? 3, bank: o.bank || 0 }); p.vel.y = -1.5; if (o.drift) p.vel.z += o.drift; await run(5, () => !p.dead); s2.push(`${nm}:${p.dead ? 'CRASH(' + p.crashWhy + ')' : p.mode + ' ' + R(p.health, 0)}`); } log('ODD LANDINGS', s2.join('  '));
    // a normal approach by keys: 700 m out, 40 m up, idle, hold the glide path with the elevator, flare at 6 m
    const va = Math.max(34, p.vs * 1.25); await air({ y: 45, x: -300, z: -120, v: va * 1.2, thr: 0.35 }); let td = null; p._i = 0; AP = (c, dt) => { const h = c.agl ?? c.pos.y, vs = h > 9 ? -Math.max(1.5, (c.pos.y - 1) / Math.max(4, (c.pos.x + 900) / Math.max(20, spd()))) : -0.9; holdBank(0, Math.max(-6, vs))(c, dt); c.ctl.thr = h > 8 ? (spd() < va ? 0.6 : 0.12) : 0; if (c.mode === 'ground') { c.ctl.el = 0; c.ctl.brake = 1; c.ctl.thr = 0; } };
    let st = 0, vt = 0, xt = 0; await run(70, (t) => { if (p.mode === 'ground' && !td) { td = t; vt = kmh(); xt = p.pos.x; } st = t; return !p.dead && !(td && spd() < 0.3); }); log('APPROACH:', p.dead ? 'CRASH ' + p.crashWhy + ' at ' + p.pos.toArray().map((q) => R(q, 0)) + (td ? ', touched at x ' + R(xt, 0) + ' with ' + R(vt, 0) + ' km/h' : ', still flying') : `touch at ${R(vt, 0)} km/h after ${R(td)} s, x ${R(xt, 0)}, stopped after ${R(Math.abs(p.pos.x - xt), 0)} m, health ${R(p.health, 0)}`);
  }
  if (want('taxi')) {
    await onRunway(); AP = (c) => { free(c.ctl); c.ctl.thr = 0.12; }; await run(15); log('TAXI 12% throttle 15 s:', R(kmh(), 0), 'km/h'); AP = (c) => { free(c.ctl); c.ctl.thr = 0.12; c.ctl.rud = 1; }; let y0 = att().yaw, s = 0, py = y0; await run(4, () => { let d = att().yaw - py; if (d > Math.PI) d -= 2 * Math.PI; if (d < -Math.PI) d += 2 * Math.PI; s += d; py = att().yaw; }); log('TAXI full rudder:', R(deg(s) / 4, 0), 'deg/s at', R(kmh(), 0), 'km/h, radius', R(spd() / (Math.abs(s) / 4), 1), 'm');
    await onRunway(); AP = (c) => { free(c.ctl); c.ctl.thr = 1; }; await run(20, () => kmh() < 85); const x0 = p.pos.x, v0 = kmh(); AP = (c) => { free(c.ctl); c.ctl.thr = 0; c.ctl.brake = 1; }; let tt = 0; await run(30, (t) => { tt = t; return spd() > 0.2; }); log('BRAKES from', R(v0, 0), 'km/h:', R(Math.abs(p.pos.x - x0), 0), 'm,', R(tt), 's');
  }
  if (want('cam')) {
    // camera: how far the plane wanders on screen and how fast the picture turns
    await air({ y: 300, v: 50, thr: 0.8 }); AP = null; await run(3); const c = g.engine.camera, f = new V3(), pf = new V3(); c.getWorldDirection(pf); let mx = 0, my = 0, w = 0, dd = [1e9, 0]; const f3 = (r) => { const a = p.parts.root.position.clone().project(c); mx = Math.max(mx, Math.abs(a.x)); my = Math.max(my, Math.abs(a.y)); c.getWorldDirection(f); w = Math.max(w, deg(f.angleTo(pf)) * 30); pf.copy(f); const d = c.position.distanceTo(p.parts.root.position); dd = [Math.min(dd[0], d), Math.max(dd[1], d)]; };
    key('d', true); await run(2, f3); key('d', false); key('arrowdown', true); await run(2, f3); key('arrowdown', false); await run(4, f3); log('CAMERA in a roll and pull:', `plane off centre x ${R(mx, 2)} y ${R(my, 2)}, view turns max ${R(w, 0)} deg/s, distance ${R(dd[0])}-${R(dd[1])} m`);
  }
  if (want('mouse')) {
    await air({ y: 300, v: 50, thr: 0.8 }); AP = null; const s = []; let y0 = att().yaw; await run(6, (t) => { if (t < 0.4) g.input.mouse.dx += 60; if (Math.abs(t % 1) < 0.017) s.push(`${R(deg(att().bank), 0)}/${R(deg(att().yaw - y0), 0)}`); }); log('MOUSE flick right (bank/heading each s):', s.join('  '));
    await air({ y: 300, v: 50, thr: 0.8 }); AP = null; const s2 = []; await run(6, (t) => { if (t < 0.4) g.input.mouse.dy += 40; if (Math.abs(t % 1) < 0.017) s2.push(`${R(deg(att().pitch), 0)}/${R(p.pos.y - 300, 0)}`); }); log('MOUSE pull back (pitch/height each s):', s2.join('  '));
  }
  if (want('heli')) {
    AP = null; if (pl.craft === p) p.ejectPilot(false); for (let i = 0; i < 100 && !HWX.heli.list.length; i++) { await run(0.1); await new Promise((r) => setTimeout(r, 20)); } const h = HWX.heli.list.find((x) => x.home.home === 'airport') || HWX.heli.list[0]; const ks = [' ', 'space', 'shift', 'w', 's', 'a', 'd', 'q', 'e']; const off = () => ks.forEach((k) => key(k, false));
    const P = () => h.group.position, hv = () => Math.hypot(h.vel.x, h.vel.z) * 3.6; const get = async () => { off(); if (pl.craft !== h) { if (h.dead || h.health < 900 || h.rotorBroken) { h.reset(); await run(1); } for (let i = 0; i < 3; i++) { pl.teleport(new V3(P().x - 2.2, P().y, P().z), 0); await run(0.6); } key('f', true); await run(0.1); key('f', false); await run(1); } return pl.craft === h; };
    if (!(await get())) log('HELI could not enter', JSON.stringify([pl.state, h.agl, h.speed])); else {
      let t1 = 0; key('space', true); await run(12, (t) => { t1 = t; return h.agl < 1.5; }); log('HELI lift-off after', R(t1), 's from cold'); const y0 = P().y; await run(6); log('HELI climb', R((P().y - y0) / 6), 'm/s'); off(); await run(3);
      const a = P().clone(), va = h.vel.length(); await run(20); log('HELI hover hands off 20 s:', `drift ${R(Math.hypot(P().x - a.x, P().z - a.z))} m, height ${R(P().y - a.y)} m, speed ${R(h.vel.length() * 3.6, 0)} km/h`);
      h.body.setTranslation({ x: -1200, y: 60, z: 700 }, true); h.vInit = false; await run(3); key('w', true); let y1 = P().y; await run(18); const vm = hv(); log('HELI forward full:', `${R(vm, 0)} km/h, height ${R(P().y - y1, 0)} m`); const b = P().clone(), yb = P().y; off(); let ts = 0; await run(30, (t) => { ts = t; return hv() > 5; }); log('HELI hands-off stop:', `${R(Math.hypot(P().x - b.x, P().z - b.z), 0)} m, ${R(ts)} s, height ${R(P().y - yb, 0)} m`);
      key('w', true); await run(12); off(); const cc = P().clone(); key('s', true); await run(20, (t) => { ts = t; return hv() > 8 && t < 19; }); log('HELI stick-back stop:', `${R(Math.hypot(P().x - cc.x, P().z - cc.z), 0)} m, ${R(ts)} s, height ${R(P().y - cc.y, 0)} m`); off(); await run(4);
      const yw = h.yawA; let s = 0, py = h.yawA; key('a', true); await run(4, () => { let d = h.yawA - py; if (d > Math.PI) d -= 2 * Math.PI; if (d < -Math.PI) d += 2 * Math.PI; s += d; py = h.yawA; }); off(); log('HELI pedal turn', R(deg(s) / 4, 0), 'deg/s'); await run(2); let mxs = 0; key('shift', true); await run(60, () => { mxs = Math.max(mxs, -h.vel.y); return h.agl > 0.3; }); off(); await run(1); log('HELI descent max', R(mxs), 'm/s, landed health', R(h.health, 0), 'agl', R(h.agl)); }
  }
  g.cheats.god = false;
  return out.join('\n');
}
