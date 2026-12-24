// Picture helpers for aircraft. Load once in the first picture's JS:  python3 tests/kit.py shot a.jpg "$(cat tests/flight-shots.js); return FS.park(0, 35, 11, 2.2)" b.jpg "return FS.cockpit(0)"
window.FS = (() => {
  const g = window.__game, HWX = window.HWX, pl = g.player, V3 = pl.pos.constructor; let AP = null;
  g.cheats.god = true;
  HWX.pIn.unshift((pp, dt, inp) => { if (!AP || !pp.craft) return false; AP(pp.craft, dt); return true; });
  const st = document.createElement('style'); document.head.appendChild(st);
  const hud = (on) => { st.textContent = on ? '' : '#hud,#hwtag,.tc,.hw-chip,[class^="hwl-"],[id^="hwl"],[id^="hwpl"],[id^="hwfl"]{display:none!important}'; };
  hud(false);
  const D = Math.PI / 180;
  // camera that flies along: offset from the aircraft in metres (x, y, z of the world), looking at it
  let FOL = null; const cu = g.cam.update; g.cam.update = (dt, inp) => { if (!FOL) return cu(dt, inp); const o = FOL(), c = g.engine.camera; c.fov = 40; c.updateProjectionMatrix(); c.position.set(o.p.x + o.o[0], o.p.y + o.o[1], o.p.z + o.o[2]); c.lookAt(o.p.x, o.p.y + (o.o[3] || 0), o.p.z); c.updateMatrixWorld(); };
  const follow = (o, get) => { FOL = o ? () => ({ o, p: get() }) : null; };
  const off = () => { AP = null; if (pl.craft && pl.craft.ejectPilot) pl.craft.ejectPilot(false); };
  // walk-around view: az = degrees round from the nose (0 = straight ahead, 90 = its left side), dist and eye height in metres, look height
  const orbit = (pos, yaw, az, dist, h, ly = 1.1, fwd = 0) => { const a = yaw + az * D, tx = pos.x + Math.sin(yaw) * fwd, tz = pos.z + Math.cos(yaw) * fwd; cam(tx + Math.sin(a) * dist, pos.y + h, tz + Math.cos(a) * dist, tx, pos.y + ly, tz); };
  const spot = { x: -1100, z: -120 };
  const park = async (k, az, dist, h, ly, fwd) => { off(); follow(null); hud(false); const p = HWX.planes[k]; p.reset(); if (p.place) p.place(spot.x - k * 30, 0.05, spot.z, 0.6); pl.teleport(new V3(p.pos.x - 30, 0.1, p.pos.z + 40), 0); await run(0.4); orbit(new V3(p.pos.x, 0.05, p.pos.z), p.gr.yaw, az, dist, h, ly, fwd); };
  const board = async (k) => { AP = null; const p = HWX.planes[k]; if (pl.craft !== p) { off(); p.reset(); pl.teleport(new V3(p.pos.x + 2, 0.1, p.pos.z + 2), 0); await run(0.4); HWX.planeEnter(p); await run(1); } return p; };
  // in the air: position, heading (deg, 0 = +z), speed, bank, pitch; mode = 0 chase, 1 far, 2 cockpit
  const fly = async (k, o = {}) => {
    const p = await board(k), Q = p.q.constructor; cam(null); follow(null); hud(!!o.hud); g.cam.carMode = o.mode ?? 0; const yaw = (o.yaw ?? 90) * D, b = (o.bank || 0) * D, th = (o.pitch ?? 2) * D, v = o.v ?? 52;
    const place = () => { p.mode = 'air'; p.q.setFromAxisAngle(new V3(0, 1, 0), yaw).multiply(new Q().setFromAxisAngle(new V3(1, 0, 0), -th)).multiply(new Q().setFromAxisAngle(new V3(0, 0, 1), b)); p.pos.set(o.x ?? -300, o.y ?? 250, o.z ?? 0); p.vel.set(Math.sin(yaw), (o.vy ?? 0) / v, Math.cos(yaw)).multiplyScalar(v); p.w.set(0, 0, 0); p.pPos.copy(p.pos); p.pQ.copy(p.q); p.ground = null; p.groundT = 0; p.engineOn = true; p.ctl.thr = o.thr ?? 0.75; p.rpm = 2300; if (p.airborne) p.airborne(); p.syncBody(true); };
    place(); let I = 0; if (o.real) { AP = null; for (const k2 of o.keys || []) key(k2, true); await run(o.t ?? 2.5, (t) => { if (o.mouse && t < 0.5) { g.input.mouse.dx += o.mouse[0]; g.input.mouse.dy += o.mouse[1]; } }); return `v ${(p.vel.length() * 3.6).toFixed(0)} h ${p.pos.y.toFixed(0)} bank ${(p.attitude().bank * 57.3).toFixed(0)}`; } AP = (c, dt) => { const a = c.attitude(), t = c.ctl; t.thr = o.thr ?? 0.75; t.rud = 0; t.brake = 0; t.ail = Math.max(-1, Math.min(1, (b - a.bank) * 2.2 - (c.w.z || 0) * 0.35)); I = Math.max(-0.6, Math.min(0.6, I + ((o.vy ?? 0) - c.vel.y) * dt * 0.05)); t.el = o.el ?? Math.max(-1, Math.min(1, ((o.vy ?? 0) - c.vel.y) * 0.09 + I)); };
    await run(o.t ?? 2.5); if (o.at) follow(o.at, () => p.parts.root.position);
    return `v ${(p.vel.length() * 3.6).toFixed(0)} h ${p.pos.y.toFixed(0)}`;
  };
  const heliPark = async (i, az, dist, h, ly = 1.6, fwd = -1) => { off(); follow(null); hud(false); const c = HWX.heli.list[i]; c.reset(); await run(0.6); pl.teleport(new V3(c.group.position.x - 14, c.group.position.y + 0.1, c.group.position.z + 24), 0); await run(0.4); const f = new V3(0, 0, 1).applyQuaternion(c.group.quaternion); orbit(c.group.position, Math.atan2(f.x, f.z), az, dist, h, ly, fwd); };
  const heliFly = async (i, o = {}) => { off(); const c = HWX.heli.list[i]; hud(!!o.hud); cam(null); follow(null); if (pl.craft !== c) { c.reset(); await run(0.8); pl.teleport(new V3(c.group.position.x - 2.2, c.group.position.y, c.group.position.z), 0); await run(0.4); key('f', true); await run(0.1); key('f', false); await run(1); } c.rpm = 1; const y = (o.yaw ?? 90) * D; c.body.setTranslation({ x: o.x ?? -1100, y: o.y ?? 60, z: o.z ?? -60 }, true); c.body.setRotation({ x: 0, y: Math.sin(y / 2), z: 0, w: Math.cos(y / 2) }, true); c.vInit = false; g.cam.yaw = y; g.cam.carMode = o.mode ?? 0; await run(0.3); key('w', true); await run(o.t ?? 3); if (o.keys) for (const k2 of o.keys) key(k2, true); if (o.keys) await run(1.2); if (o.at) follow(o.at, () => c.group.position); return `v ${(Math.hypot(c.vel.x, c.vel.z) * 3.6).toFixed(0)} h ${c.group.position.y.toFixed(0)} state ${pl.state}`; };
  // hanging under the parachute
  const jump = async (o = {}) => { const p = await board(o.k ?? 0); await fly(o.k ?? 0, { y: o.y ?? 260, x: o.x ?? -560, z: o.z ?? 60, yaw: 90, v: 45, t: 0.6 }); AP = null; p.ejectPilot(false, p.vel.clone()); hud(true); await run(o.t ?? 1); if (o.open) HWX.chute.deploy(pl); await run(o.t2 ?? 0.1); return `chute ${HWX.chute.S.open.toFixed(2)} agl ${HWX.chute.S.agl.toFixed(0)} vy ${HWX.chute.S.v.y.toFixed(1)}`; };
  return { hud, jump, follow, park, board, fly, heliPark, heliFly, orbit, off, get p() { return HWX.planes; } };
})();
