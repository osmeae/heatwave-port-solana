// Starts every side job by going to its marker, plays it with a simple helper and reports how it ended.   python3 tests/kit.py js @tests/sidejobs.js
const S = HWX.mis, p = g.player, V = p.renderPos.constructor, out = []; g.cheats.god = true; if (HWX.life) HWX.life.on = 0; hour(12); let big = ''; const b0 = g.hud.big.bind(g.hud); g.hud.big = (a, b, c) => { if (a) big = a + (b ? ' / ' + b : ''); return b0(a, b, c); };
const tp = (x, z) => { p.teleport(new V(x, g.physics.groundY(x, z, 3) + 0.05, z), 0); g.cam.inited = false; }, put = (v, x, z) => { v.body.setTranslation({ x, y: g.physics.groundY(x, z, 6) + 0.35, z }, true); v.body.setLinvel({ x: 0, y: 0, z: 0 }, true); v.body.setAngvel({ x: 0, y: 0, z: 0 }, true); };
const foes = () => S.en.filter((e) => e.alive && e.hwSide === 'gang');
for (const d of S.acts) {
  if (d.id === 'gp') continue; HWX.saves.clearWorld(); await run(0.5); const e0 = S.err || 0, m0 = p.money; big = ''; let car = null;
  if (d.car) { tp(d.x + 30, d.z + 3); await run(0.6); car = g.vehicles.spawn('muscle', d.x + 33, 0.1, d.z + 3, 0, {}); p.enterCar(car); await run(2.4); put(car, d.x, d.z); await run(1.2); } else { tp(d.x + 6, d.z); await run(1.2); tp(d.x, d.z); await run(1); }
  const A = S.act; if (!A || A.def.id !== d.id) { out.push(`FAIL ${d.name}: did not start (state ${p.state}, at ${p.renderPos.toArray().map(Math.round)}, marker ${Math.round(d.x)},${Math.round(d.z)}, active ${A && A.def.id})`); if (car) { p.exitCar(); await run(1); g.vehicles.remove(car); } continue; }
  let n = 0; for (let i = 0; i < 500 && S.act === A; i++) { const t0 = A.el || 0; if (car && A.target && !(A.go > 0) && (d.id !== 'courier' || (A.n || 0) < 4)) { put(car, A.target.x, A.target.z); n++; await run(0.4); } else if (foes().length) { const e = foes()[0]; e.damage(90, p, e.pos.clone().sub(p.renderPos).normalize(), e.pos.clone().add({ x: 0, y: 1.2, z: 0 })); n++; await run(0.8); } else await run(1); }
  out.push(`${S.act === A || (S.err || 0) > e0 ? 'FAIL' : 'ok  '} ${d.name}: ${big.replace(/\s+/g, ' ')}, ${n} points, pay ${p.money - m0}${(S.err || 0) > e0 ? ', ERROR ' + S.errMsg : ''}${S.act === A ? ', still running' : ''}`); if (car) { if (p.vehicle === car) p.exitCar(); await run(1); g.vehicles.remove(car); }
}
HWX.saves.clearWorld(); return out.join('\n');
