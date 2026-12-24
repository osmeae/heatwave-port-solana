// Get into each small aircraft, hold W and nothing else: does it reach the sky, whatever the airliner is doing?   python3 tests/kit.py js @tests/taxi.js [--query 'only=roll']
const out = [], pl = g.player, only = new URLSearchParams(location.search).get('only'); for (let w = 0; w < 600 && (HWX.planes.length < 4 || !HWX.west.air); w++) { await run(0.1); await new Promise((r) => (typeof R === 'object' ? R.real.st : setTimeout)(r, 15)); }
hour(12); g.cheats.god = true; const A = HWX.west.air, f = (v) => ['x', 'y', 'z'].map((k) => v[k].toFixed(0)).join(',');
const until = async (sec, fn) => { let t = 0; await run(sec, (q) => { t = q; return !fn(); }); return t; };
for (const [k, mode] of [[0, 'away'], [1, 'approach far'], [2, 'approach near'], [3, 'roll'], [1, 'taxi'], [3, 'hold'], [2, 'out'], [0, 'takeoff']]) {
  if (only && mode !== only) continue; const p = HWX.planes[k]; HWX.saves.clearWorld(); pl.teleport(pl.renderPos.clone().set(-1000, 0.2, 30), 0); await run(0.5); for (const q of HWX.planes) q.reset(); await run(0.3);
  // bring the airliner into the wanted state
  if (mode === 'away') { A.mode = 'away'; A.t = 500; } else if (/approach/.test(mode)) { A.mode = 'away'; A.t = 0; await run(0.2); A.x = mode === 'approach near' ? -1640 : -3600; } else { if (A.mode === 'away' || A.mode === 'around') { A.mode = 'away'; A.t = 0; await run(0.2); A.x = -1700; } const next = mode === 'taxi' ? () => A.mode === 'taxi' && A.z > -100 : mode === 'out' ? () => A.mode === 'out' && A.x < -1380 : () => A.mode === mode; await until(400, () => { if (A.mode === 'gate') A.t = 0; return next(); }); }
  const m0 = A.mode; pl.teleport(p.pos.clone().add({ x: 3, y: -0.9, z: 2 }), 0); await run(0.3); HWX.planeEnter(p); await run(0.2); let air = 0, wait = 0, near = 1e9, where = ''; key('w', true);
  const t = await until(200, () => { const d = Math.hypot(A.x - p.pos.x, A.y - p.pos.y, A.z - p.pos.z); if (A.mode !== 'away' && d < near) { near = d; where = `${A.mode} ${f(A)} / ${f(p.pos)}`; } if (p.taxi && p.vel.length() < 0.3) wait += 1 / 30; if (p.mode === 'air') air += 1 / 30; else air = 0; return p.dead || air > 14; }); key('w', false);
  out.push(`${!p.dead && air > 14 ? 'ok  ' : 'FAIL'} ${p.S.name}, airliner: ${m0} (${mode}): ${p.dead ? 'CRASHED ' + p.crashWhy : 'in the air'} after ${t.toFixed(0)} s, stood still ${wait.toFixed(0)} s, at ${f(p.pos)}, closest to the airliner ${near > 1e8 ? '-' : near.toFixed(0) + ' m (' + where + ')'}`); if (pl.craft) p.ejectPilot(false);
}
HWX.saves.clearWorld(); return out.join('\n');
