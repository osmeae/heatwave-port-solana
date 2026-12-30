// A driver who runs from the police, and a notebook about the chase. Used by tests/chases.js (read in as text: every line must stand by itself).
//   const F = flight(g, HWX, { type, top, wit })   top = m/s on the straight, wit = 0 just drives, 1 hides when nobody sees him
//   F.start(x, z, yaw) · F.on = true/false · F.log = [[second, what]] · F.stats
function flight(g, HWX, opt = {}) {
  const P = g.police, pl = g.player, T = g.traffic, V3 = pl.renderPos.constructor, wrapA = (a) => Math.atan2(Math.sin(a), Math.cos(a)), hyp = Math.hypot;
  const F = { on: false, straight: false, v: null, to: null, from: null, rev: 0, stuck: 0, still: 0, side: 1, sideT: 0, dist: 0, last: null, top: opt.top || 27, wit: opt.wit || 0, log: [], t: 0, plan: null };
  const roadOf = (n, m) => (Math.abs(n.x - m.x) < Math.abs(n.z - m.z) ? 'z' : 'x');
  const next = (n, from, dir) => { // the next junction: straight on, or away from the nearest police car, never back
    let best = null, bs = -1e9; for (const e of n.adj) { const m = e.n || e.to || e; const node = m.x !== undefined ? m : null; if (!node || node === from) continue; const dx = node.x - n.x, dz = node.z - n.z, l = hyp(dx, dz); if (l < 5) continue; let s = Math.random() * 1.3 + ((dx * dir.x + dz * dir.z) / l) * (F.straight ? 9 : 0.7);
      for (const u of P.units) { if (u.v.dead || u.empty) continue; const p = u.v.group.position, d = hyp(p.x - node.x, p.z - node.z); if (d < 70) s -= (70 - d) / 45; } if (node.x < -760 && !opt.west) s -= 2; if (node.adj.length < 2) s -= 3; if (s > bs) { bs = s; best = node; } } return best || from; };
  F.start = (x, z, yaw, type = opt.type || 'sedan') => { if (pl.vehicle) pl.exitCar(); for (const v of [...g.vehicles.list]) if (hyp(v.group.position.x - x, v.group.position.z - z) < 12) g.vehicles.remove(v); const v = g.vehicles.spawn(type, x, 0.05, z, yaw, { paint: '#7c8187' }); v.hwMine = true; pl.state = 'foot'; pl.vehicle = v; v.driver = pl; pl.state = 'car'; pl.collider.setEnabled(false); pl.seatIn(v); g.onEnterVehicle(v); F.v = v; F.to = F.from = null; F.last = null; F.rev = F.stuck = F.still = 0; F.dist = 0; return v; };
  const drive = (dt) => {
    const v = pl.vehicle, p = v.group.position, sp = v.speed, f = v.forward(), yaw = v.yaw(); if (F.last) F.dist += Math.min(20, hyp(p.x - F.last.x, p.z - F.last.z)); (F.last ||= new V3()).copy(p);
    if (!F.to) { let b = null, bs = -1e9; for (const n of T.nodes) { const dx = n.x - p.x, dz = n.z - p.z, l = hyp(dx, dz); if (l < 8 || l > 260) continue; const s = (dx * f.x + dz * f.z) / l - l / 150; if (s > bs) { bs = s; b = n; } } F.to = b; F.from = T.nearestNode(p); F.nx = null; }
    const n = F.to; if (!F.nx) F.nx = next(n, F.from, { x: Math.sign(Math.round((n.x - F.from.x) / 30)), z: Math.sign(Math.round((n.z - F.from.z) / 30)) });
    const ax = roadOf(F.from, n) === 'z', left = ax ? Math.abs(n.z - p.z) : Math.abs(n.x - p.x), dir = Math.sign(ax ? n.z - F.from.z : n.x - F.from.x) || 1, r = ax ? n.xr : n.zr, wide = r && r.type === 'avenue', turn = roadOf(n, F.nx) !== roadOf(F.from, n), vt = turn ? 9 : 40;
    if (left < (turn ? 9 : 12) || (ax ? (p.z - n.z) * dir > 0 : (p.x - n.x) * dir > 0)) { F.from = n; F.to = F.nx; F.nx = null; F.off = 0; return; }
    // lane, and round whatever stands there
    if ((F.sideT -= dt) <= 0) { F.sideT = 0.15; const base = ax ? -dir : dir, pos = r ? r.pos : ax ? n.x : n.z, half = (r ? r.half : 6) - 1.2; let bl = 0, bc = 1e9; const look = 14 + sp * 1.5; for (const k of wide ? [3.4, 6.4, -3.4, -6.4] : [2.2, 0, -2.2, 4.2, -4.2]) { if (Math.abs(k) > half) continue; const lat = k * base; let c = Math.abs(k - (wide ? 4 : 2)) * 0.25 + (wide && k < 0 ? 3 : 0) + Math.abs(lat - (F.lat || 0)) * 0.3; for (const o of g.vehicles.list) { if (o === v || o.stowed) continue; const q = o.group.position, along = ((ax ? q.z : q.x) - (ax ? p.z : p.x)) * dir, la = (ax ? q.x : q.z) - pos; if (along < -2 || along > look) continue; const oh = o.forward(), par = Math.abs(ax ? oh.z : oh.x), hw = o.T.W / 2 * par + o.T.L / 2 * (1 - par) + v.T.W / 2 + 0.35; if (Math.abs(la - lat) < hw) c += 9 * (1.2 - along / look); } if (c < bc) { bc = c; bl = lat; } } F.lat = bl; F.pos = pos; F.jam = bc > 6; }
    const ah = Math.min(left + 3, 7 + sp * 0.75), tx = ax ? F.pos + F.lat : p.x + dir * ah, tz = ax ? p.z + dir * ah : F.pos + F.lat, ang = wrapA(Math.atan2(tx - p.x, tz - p.z) - yaw), cap = Math.sqrt(vt * vt + 15 * Math.max(0, left - 11)), want = Math.min(F.top, cap, F.jam ? Math.max(11, F.top * 0.6) : 99) * (1 - Math.min(Math.abs(ang), 1.2) / 2);
    v.handbrake = false; v.brake = 0;
    if (F.rev > 0) { F.rev -= dt; v.throttle = -1; v.steer = F.revS; return; }
    v.steer = Math.max(-1, Math.min(1, ang * 2.3)); v.throttle = Math.max(-1, Math.min(1, (want - sp) * 0.4));
    F.still = Math.abs(sp) < 1.2 ? F.still + dt : 0; if (F.still > 0.9) { F.still = 0; F.rev = 1.1 + Math.random() * 0.7; F.revS = -Math.sign(ang || 1) * (Math.random() < 0.8 ? 1 : -1); if (++F.stuck % 4 === 3) { const k = F.from; F.from = F.to; F.to = k; F.nx = null; } }
  };
  HWX.pIn.unshift((p, dt) => { if (!F.on || p.state !== 'car' || !p.vehicle) return false; if (F.hide) { F.hide(p.vehicle, dt); return true; } drive(dt); return true; });
  F.say = (w) => F.log.push([+F.t.toFixed(1), w]);
  return F;
}
