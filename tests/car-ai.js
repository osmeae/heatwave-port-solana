// HEATWAVE: cars driven by the computer, before / after a change of the car physics.
//   python3 tests/kit.py js @tests/car-ai.js --timeout 1500 [--query 'mode=traffic|chase|both&sec=240&stars=3']
// A scripted "player" drives laps through the town with real keys (taps A and D, W, S) in normal traffic for `sec` seconds, then does it again
// with the police after him. Counts crashes, stuck and spinning cars, cars off the road, and how well the police keep up.
const Q = new URLSearchParams(location.search), SEC = +(Q.get('sec') || 240), MODE = Q.get('mode') || 'both', STARS = +(Q.get('stars') || 3), DEG = 180 / Math.PI;
{ let s = 12345 + 777 * +(Q.get('seed') || 0); Math.random = () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const P = g.player, wrapA = (a) => Math.atan2(Math.sin(a), Math.cos(a)), hyp = Math.hypot;
g.cheats.god = true; g.bust = () => {}; g.audio.update = () => {}; g.missions.update = () => {};
const onRoad = (x, z, pad = 3.5) => { for (const r of g.city.roads) { const d = r.axis === 'z' ? Math.abs(x - r.pos) : Math.abs(z - r.pos), a = r.axis === 'z' ? z : x; if (d < r.half + pad && a > r.a0 - 8 && a < r.a1 + 8) return true; } return false; };

// the lap: avenues and two narrow streets, right-hand lane, corners rounded with a 9 m radius
const LAP = [[285, 160], [285, -320], [20, -320], [20, 40], [160, 40], [160, 160]];
function makePath(off, nar) {
  const pts = [], n = LAP.length, seg = LAP.map((a, i) => { const b = LAP[(i + 1) % n], L = hyp(b[0] - a[0], b[1] - a[1]), ux = (b[0] - a[0]) / L, uz = (b[1] - a[1]) / L, o = Math.abs(a[0] - b[0]) < 1 ? (a[0] === 160 ? nar : off) : (a[1] === 40 ? nar : off); return { ux, uz, px: a[0] - uz * o, pz: a[1] + ux * o }; });
  for (let i = 0; i < n; i++) { const s = seg[i], t = seg[(i + 1) % n], den = s.ux * t.uz - s.uz * t.ux, k = ((t.px - s.px) * t.uz - (t.pz - s.pz) * t.ux) / den; s.end = [s.px + s.ux * k, s.pz + s.uz * k]; }
  for (let i = 0; i < n; i++) {
    const s = seg[i], a = seg[(i + n - 1) % n].end, b = s.end, t = seg[(i + 1) % n], c = 9, L = hyp(b[0] - a[0], b[1] - a[1]);
    for (let d = c; d < L - c; d += 3) pts.push([a[0] + s.ux * d, a[1] + s.uz * d, 1e9]);
    for (let k = 0; k <= 5; k++) { const q = k / 5, p0 = [b[0] - s.ux * c, b[1] - s.uz * c], p2 = [b[0] + t.ux * c, b[1] + t.uz * c], u = 1 - q; pts.push([u * u * p0[0] + 2 * u * q * b[0] + q * q * p2[0], u * u * p0[1] + 2 * u * q * b[1] + q * q * p2[1], c]); }
  }
  return pts;
}
const PATHS = [makePath(6.7, 1.8), makePath(3.3, 1.8), makePath(-3.3, -1.8)]; // outer lane, inner lane, wrong side to get past a jam

function board() {
  for (const v of [...g.vehicles.list]) if (hyp(v.group.position.x - 291, v.group.position.z - 100) < 14) g.vehicles.remove(v);
  const v = g.vehicles.spawn('sedan', 291.7, 0.05, 100, Math.PI, { paint: '#7c8187' }); v.mission = true; P.vehicle = v; v.driver = P; P.state = 'car'; P.collider.setEnabled(false); P.seatIn(v); g.onEnterVehicle(v); return v;
}
// drives like a person with a keyboard: decides 10 times a second, presses A or D while the car turns too little, lets go when it is enough
const D = { i: 0, lane: 0, t: 0, stuck: 0, rev: 0, laneT: 0 };
function drive(v, vmax, dt) {
  D.t -= dt; if (D.t > 0) return; D.t = 0.1;
  const p = v.group.position, pts = PATHS[D.lane], n = pts.length, vel = v.velocity(), sp = hyp(vel.x, vel.z);
  let best = D.i, bd = 1e9; for (let k = -6; k < 22; k++) { const j = (D.i + k + n) % n, d = hyp(pts[j][0] - p.x, pts[j][1] - p.z); if (d < bd) { bd = d; best = j; } }
  if (bd > 40) pts.forEach((q, j) => { const d = hyp(q[0] - p.x, q[1] - p.z); if (d < bd) { bd = d; best = j; } });
  D.i = best; D.off = bd;
  // pick the lane with the most room: how far ahead does each path run into a car?
  const free = PATHS.map((q) => { let j = 0, jd = 1e9, m = q.length; q.forEach((a, k) => { const d = hyp(a[0] - p.x, a[1] - p.z); if (d < jd) { jd = d; j = k; } }); let run = 0; const near = g.vehicles.list.filter((o) => o !== v && !o.stowed && hyp(o.group.position.x - p.x, o.group.position.z - p.z) < 60); while (run < 48) { const a = q[j], b = q[(j + 1) % m]; if (run > 4 && near.some((o) => { const w = o.velocity(), t = Math.min(run / Math.max(sp, 6), 2.5), f = o.forward(), dx = a[0] - o.group.position.x - w.x * t, dz = a[1] - o.group.position.z - w.z * t; return Math.abs(dx * f.x + dz * f.z) < o.T.L / 2 + 1 && Math.abs(dx * f.z - dz * f.x) < o.T.W / 2 + 1.25; })) break; run += Math.max(0.3, hyp(b[0] - a[0], b[1] - a[1])); j = (j + 1) % m; } return run; });
  { const best = free.map((r, k) => Math.min(r, 48) - (k === 2 ? 9 : 0) + (k === D.lane ? 8 : 0)); const k = best.indexOf(Math.max(...best)); if (k !== D.lane && (D.laneT -= 0.1) < 0) { D.lane = k; D.laneT = 0.5; } else if (k === D.lane) D.laneT = Math.min(D.laneT, 0.3); }
  const Ld = 6 + sp * 0.42; let j = best, acc = 0; while (acc < Ld) { const a = pts[j], b = pts[(j + 1) % n]; acc += hyp(b[0] - a[0], b[1] - a[1]); j = (j + 1) % n; }
  let vt = vmax, s = 0; for (let k = 0, q = best; k < 40; k++) { const a = pts[q], b = pts[(q + 1) % n]; s += hyp(b[0] - a[0], b[1] - a[1]); q = (q + 1) % n; if (b[2] < 100) vt = Math.min(vt, Math.sqrt(9.2 * 9.2 + 2 * 6.5 * Math.max(0, s - 3))); }
  const yaw = v.yaw(), ang = wrapA(Math.atan2(pts[j][0] - p.x, pts[j][1] - p.z) - yaw), want = (2 * Math.sin(ang) / Ld) * Math.max(sp, 2), have = v.body.angvel().y;
  const f = v.forward(), ray = g.physics.ray(p.x + f.x * 2.7, p.y + 0.7, p.z + f.z * 2.7, f.x, 0, f.z, 6 + sp * 1.3, 0x3, undefined, v.body);
  if (ray) { const o = g.vehicles.byCollider.get(ray.collider.handle), ov = o ? Math.max(0, o.velocity().dot(f)) : 0; vt = Math.min(vt, Math.max(2.5, Math.sqrt(ov * ov + 2 * 5.5 * Math.max(0, ray.toi - 3)))); }
  if (sp < 0.8 && vt > 2) D.stuck += 0.1; else D.stuck = 0; if (D.stuck > 1.2) { D.rev = 1.3; D.stuck = 0; }
  if (D.rev > 0) { D.rev -= 0.1; key('w', false); key('s', true); key('a', ang < 0); key('d', ang > 0); return; }
  const e = want - have, th = 0.06 + 0.8 / Math.max(sp, 6); key('a', e > th); key('d', e < -th); key('w', sp < vt - 0.4); key('s', sp > vt + 1.6);
}
const seen = new WeakSet(), imp = { all: 0, me: 0, cop: 0, traffic: 0, hard: 0 };
const oi = g.onCarImpact; g.onCarImpact = function (v, dv, o, dup) { if (!dup) { imp.all++; if (dv > 9) imp.hard++; if (v === P.vehicle || o === P.vehicle) imp.me++; if (v.police || (o && o.police)) imp.cop++; if ((v.ai || (o && o.ai)) && !v.police) imp.traffic++; } return oi.call(this, v, dv, o, dup); };

async function trial(name, stars, vmax) {
  for (const k in imp) imp[k] = 0;
  const v = board(); D.i = 0; D.lane = 0; const M = { n: 0, dist: 0, off: 0, slide: 0, offroad: 0, stuck: 0, spin: 0 }, C = { n: 0, spin: 0, off: 0, stuck: 0, flip: 0, near: 0, d: 0, close: 0, units: new Set(), slide: 0, sp: 0 }, T = { stuck: 0, crashed: new Set(), jam: 0 }; let last = v.group.position.clone(), tel = 0, still = 0, caught = 0;
  for (let i = 0; i < SEC * 60; i++) {
    v.health = 1000; v.hwFlat = 0; if (stars) { g.police.wanted = stars; g.police.searchT = Math.min(g.police.searchT, 1); g.police.seen = true; g.police.lastKnown.copy(P.renderPos); }
    if (P.state !== 'car') { tel++; P.state = 'foot'; if (v.stowed || v.dead) { caught += 100; break; } P.vehicle = v; v.driver = P; P.state = 'car'; P.seatIn(v); }
    drive(v, vmax, 1 / 60); step(1, 1 / 60); if (i % 60 === 0) await new Promise((r) => setTimeout(r, 0));
    still = Math.abs(v.speed) < 2 ? still + 1 / 60 : 0;
    if (still > 7) { // boxed in for good: count it, clear the street and start again further down the road
      caught++; still = 0; for (const u of [...g.police.units]) g.police.removeUnit(u); D.i = (D.i + 40) % PATHS[0].length; D.lane = 0; D.rev = 0; const a = PATHS[0][D.i], b = PATHS[0][(D.i + 1) % PATHS[0].length]; for (const o of [...g.vehicles.list]) if (o !== v && hyp(o.group.position.x - a[0], o.group.position.z - a[1]) < 14) g.vehicles.remove(o);
      v.reset(a[0], 0.05, a[1], Math.atan2(b[0] - a[0], b[1] - a[1]), {}); v.driver = P; v.mission = true; v.prevP.copy(v.group.position); last.copy(v.group.position);
    }
    if (i % 15) continue;
    const p = v.group.position, vel = v.velocity(), sp = hyp(vel.x, vel.z), beta = (q) => { const l = q.velocity(), f = q.forward(); return hyp(l.x, l.z) > 3 ? Math.abs(Math.atan2(l.x * f.z - l.z * f.x, l.x * f.x + l.z * f.z)) * DEG : 0; };
    M.n++; M.dist += hyp(p.x - last.x, p.z - last.z); last.copy(p); M.off += Math.min(D.off, 20); if (!onRoad(p.x, p.z)) M.offroad++; if (sp < 0.8) M.stuck++; if (beta(v) > 50) M.spin++; M.slide = Math.max(M.slide, beta(v) > 120 ? 0 : beta(v));
    for (const u of g.police.units) { const q = u.v; if (u.rb || u.deployed || q.dead || q.stowed || q.driver) continue; const o = q.group.position, d = o.distanceTo(p), b = beta(q), s = hyp(q.velocity().x, q.velocity().z); C.units.add(u); C.n++; C.sp += s; if (b > 50 && q.speed > 0) C.spin++; if (!onRoad(o.x, o.z)) C.off++; if (s < 0.8 && d > 18) C.stuck++; if (q.worldDir(0, 1, 0).y < 0.5) C.flip++; C.d += Math.min(d, 300); if (d < 35) C.near++; }
    if (g.police.units.some((u) => !u.rb && !u.v.dead && u.v.group.position.distanceTo(p) < 40)) C.close++;
    for (const q of g.vehicles.list) if (q.ai && q.ai.crashed) T.crashed.add(q); for (const c of g.traffic.cars) if (c.blockedT > 6) T.jam++;
  }
  ['w', 'a', 's', 'd'].forEach((k) => key(k, false)); const pc = (a, b) => (b ? ((100 * a) / b).toFixed(1) : '-') + '%';
  const r = [`${name}: ${SEC} s, me: ${(M.dist / 1000).toFixed(2)} km (${((M.dist / SEC) * 3.6).toFixed(0)} km/h), ${(M.off / M.n).toFixed(2)} m off my line, off road ${pc(M.offroad, M.n)}, standing ${pc(M.stuck, M.n)}, sliding>50deg ${pc(M.spin, M.n)}, thrown out ${tel}, boxed in ${caught}`, `  impacts: all ${imp.all} (hard ${imp.hard}), mine ${imp.me}, traffic ${imp.traffic}; traffic cars wrecked ${T.crashed.size}, waiting>6 s ${(T.jam / M.n).toFixed(2)} on average`];
  if (stars) r.push(`  police: ${C.units.size} units used, ${(C.n / M.n).toFixed(1)} at a time, ${((C.sp / C.n) * 3.6).toFixed(0)} km/h, ${(C.d / C.n).toFixed(0)} m away, within 35 m ${pc(C.near, C.n)}, someone within 40 m ${pc(C.close, M.n)}, sliding>50deg ${pc(C.spin, C.n)}, off road ${pc(C.off, C.n)}, stuck ${pc(C.stuck, C.n)}, on the roof ${pc(C.flip, C.n)}, impacts with police ${imp.cop}, PIT ${HWX.chase.st.pit}/${HWX.chase.st.pitTry}, blocks ${HWX.chase.st.rb}`);
  g.police.wanted = 0; g.police.clear(); P.vehicle = null; v.driver = null; g.engine.scene.add(P.c.root); g.vehicles.remove(v); return r.join('\n');
}
const out = [];
if (MODE !== 'chase') out.push(await trial('NORMAL TRAFFIC', 0, 19));
if (MODE !== 'traffic') out.push(await trial(`CHASE ${STARS} STARS`, STARS, 27));
return out.join('\n');
