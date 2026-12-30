// The rush (features/rush.js): every daring move once as it should count, and once as it must not. Cars are put on a street and pushed; the detectors only see the result.
// hw js @tests/rush.js [--query 'only=near,drift']        or without the page, in seconds: node tests/handling-node.mjs tests/rush.js town=1 [only=near]
if (g.node) { await new Promise((f) => setTimeout(f, 60)); const n = HWX.boot.length; HWX.life ||= { sv: { rep: 0 }, earn(c, r) { g.player.money += c; this.sv.rep += r; } }; await load('features/rush.js'); g.player.money = 0; g.input.pad = { rumble() {} }; for (const f of HWX.boot.slice(n)) f(g); for (const k of ['move', 'end', 'tick', 'hide']) HWX.rush.panel[k] = () => {}; g.player.health = 100; g.hud.mapOpen = false; { const P = g.physics, c = P.world.createCollider(P.R.ColliderDesc.cuboid(400, 1, 70).setTranslation(-1200, -1, -60).setFriction(0.9).setCollisionGroups((0x0001 << 16) | 0xffff), P.staticBody); P.handles.set(c.handle, { kind: 'road', surf: 'road', static: true }); } g.player.snapshot = () => {}; }
const Q = new URLSearchParams(location.search), ONLY = (Q.get('only') || '').split(',').filter(Boolean), out = [], ok = (n, c, x = '') => out.push(`${c ? 'ok' : 'FAIL'}   ${n}  ${x}`), R = HWX.rush, p = g.player, V = p.renderPos.constructor;
await run(1); if (HWX.life) HWX.life.on = 0; g.cheats.god = true; if (g.node) g.traffic.populate = () => {}; const said = []; R.on((t, m) => { if (t === 'move') said.push(m.id); }); const has = (id) => said.includes(id), clear = () => { said.length = 0; R.chain.clear(); R.cars.rest = new WeakMap(); };
const T = g.traffic, quiet = () => { for (const v of [...g.vehicles.list]) if (v !== p.vehicle && !v.keep && !v.stowed && v.group.position.distanceTo(p.renderPos) < 260) { if (v.ai) T.removeCar(v.ai); v.ai = null; try { g.vehicles.remove(v); } catch (e) {} } }; T.spawnCar = () => null; const pp = T.populateParked; T.populateParked = () => {};
// a long street with two lanes each way
const L = T.lanes.filter((l) => l.lanes >= 2 && l.k === 0 && l.len > 90 && Math.abs(l.ax) < 380 && Math.abs(l.az) < 700).sort((a, b) => b.len - a.len)[0], opp = T.lanes.filter((l) => l.rd === L.rd && l.dir !== L.dir && l.k === 0 && Math.abs((l.ax - L.bx) * L.uz - (l.az - L.bz) * L.ux) < 14).sort((a, b) => Math.hypot(a.ax - L.bx, a.az - L.bz) - Math.hypot(b.ax - L.bx, b.az - L.bz))[0];
const at = (s, side = 0) => ({ x: L.ax + L.ux * s + L.uz * side, z: L.az + L.uz * s - L.ux * side }); // side + = right of the direction? (checked below)
const place = (v, q, yaw, sp) => { v.body.setTranslation({ x: q.x, y: g.physics.groundY(q.x, q.z, 3) + 0.08, z: q.z }, true); v.body.setRotation({ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) }, true); v.body.setAngvel({ x: 0, y: 0, z: 0 }, true); v.body.setLinvel({ x: Math.sin(yaw) * sp, y: 0, z: Math.cos(yaw) * sp }, true); };
const me = g.vehicles.spawn('coupe', at(5).x, 0.2, at(5).z, L.yaw, {}); me.keep = 1; if (g.node) { p.vehicle = me; me.driver = p; p.state = 'car'; } else { p.teleport(new V(at(5).x + 2.5, 0.2, at(5).z), 0); await run(0.2); p.enterCar(me); await run(3); } if (p.state !== 'car') return 'FAIL cannot get in ' + p.state;
const other = (type = 'sedan') => { const v = g.vehicles.spawn(type, -1500, 0.3, -110, 0, {}); v.keep = 1; v.hwL = 1; v.mission = true; return v; }, A = other(), B = other();
const roll = async (sec, sp, cars = [], fn) => { quiet(); for (let t = 0; t < sec; t += 1 / 30) { const push = (v, yaw, s) => { const l = v.body.linvel(); v.body.setLinvel({ x: Math.sin(yaw) * s, y: l.y, z: Math.cos(yaw) * s }, true); v.body.setAngvel({ x: 0, y: 0, z: 0 }, true); }; push(me, L.yaw, sp); for (const [v, yaw, s] of cars) push(v, yaw, s); if (fn) fn(t); step(1, 1 / 30); } await run(0.4); };
const go = (n) => !ONLY.length || ONLY.includes(n), far = () => { place(A, { x: -1500, z: -110 }, 0, 0); place(B, { x: -1480, z: -110 }, 0, 0); };
const W = me.T.W / 2 + A.T.W / 2; // side by side, touching

if (go('near')) {
  for (const [name, gap, sp, osp, park, want] of [['close past a slower car', 0.5, 27, 9, 0, 1], ['past at walking speed', 0.5, 3, 0, 0, 0], ['past a parked car at speed', 0.5, 27, 0, 1, 0], ['past with two metres of room', 2.2, 27, 9, 0, 0], ['driving along beside it at the same speed', 0.5, 22, 21, 0, 0]]) {
    far(); place(me, at(8), L.yaw, sp); place(A, at(8 + 14, W + gap), L.yaw, osp); A.parked = !!park; await run(1.3); clear(); place(me, at(8), L.yaw, sp); place(A, at(8 + 14, W + gap), L.yaw, osp); await roll(sp > 20 ? 1.6 : 4, sp, [[A, L.yaw, osp]]); A.parked = false; ok('near miss: ' + name, has('near') === !!want, said.join(' ') || 'nothing'); }
  far(); clear(); place(me, at(6), L.yaw, 20); place(A, at(56, -(W + 0.6)), L.yaw + Math.PI, 14); await run(0); await roll(1.8, 20, [[A, L.yaw + Math.PI, 14]]); ok('head-on: an oncoming car at arm\'s length', has('head'), said.join(' '));
  far(); clear(); place(me, at(6), L.yaw, 26); place(A, at(24, W + 0.5), L.yaw, 8); place(B, at(24, -(W + 0.5)), L.yaw, 8); await roll(1.6, 26, [[A, L.yaw, 8], [B, L.yaw, 8]]); ok('threaded: between two cars', has('squeeze'), said.join(' '));
  far(); clear(); A.isPolice = true; place(me, at(6), L.yaw, 26); place(A, at(24, W + 0.5), L.yaw, 8); await roll(1.6, 26, [[A, L.yaw, 8]]); A.isPolice = false; ok('a police car dodged', has('cop') && !has('near'), said.join(' '));
}
if (go('crash')) {
  far(); clear(); place(me, at(6), L.yaw, 24); R.chain.hit('x', 'TEST', 300); const m0 = p.money; place(A, at(26), L.yaw, 0); A.body.setBodyType(1, true); for (let i = 0; i < 40; i++) step(1, 1 / 30); await run(0.5); A.body.setBodyType(0, true); ok('a hard crash breaks the chain and keeps a third', !R.chain.on && p.money > m0 && p.money - m0 < 60, `$${p.money - m0}, chain ${R.chain.on}`);
  ok('... and running into it is no near miss', !has('near'), said.join(' ')); me.repair();
}
if (go('wrong') && opp) {
  const o = opp, q = { x: o.bx - o.ux * 6, z: o.bz - o.uz * 6 }; far(); clear(); quiet(); const back = o.yaw + Math.PI; for (const [n, w, z] of [['on the other side', 1, 22], ['at walking pace there', 0, 6]]) { place(me, q, back, z); await run(0.05); clear(); for (let i = 0; i < 90; i++) { me.body.setLinvel({ x: Math.sin(back) * z, y: 0, z: Math.cos(back) * z }, true); me.body.setAngvel({ x: 0, y: 0, z: 0 }, true); step(1, 1 / 30); } me.body.setLinvel({ x: 0, y: 0, z: 0 }, true); await run(0.6); ok('wrong side: ' + n, has('wrong') === !!w, said.join(' ') || 'nothing'); }
  place(me, at(5), L.yaw, 22); await run(0.05); clear(); await roll(3, 22); ok('wrong side: not in the right lane', !has('wrong'), said.join(' ') || 'nothing');
}
// open ground for the wild ones: the airfield
const field = [-1200, -60], open = (sp, yaw = Math.PI / 2, dx = 0) => { place(me, { x: field[0] + dx, z: field[1] }, yaw, sp); g.cam.inited = false; };
if (go('drift')) {
  p.teleport; open(0); await run(1.5); clear(); await run(2); ok('drift: not while standing', !has('drift'), said.join(' ') || 'nothing');
  open(22); await run(0.05); clear(); key('w', 1); await run(0.6); key('a', 1); key('space', 1); await run(0.35); key('space', 0); await run(1.6); key('a', 0); await run(1.4); key('w', 0); ok('drift: gas, handbrake and a long slide', has('drift'), said.join(' ') || 'nothing');
  open(18); await run(1.3); clear(); key('w', 1); key('a', 1); await run(2.2); key('a', 0); key('w', 0); ok('drift: a plain curve is none', !has('drift'), said.join(' ') || 'nothing');
}
if (go('turn')) {
  open(17); await run(1.3); open(17); clear(); key('a', 1); key('space', 1); await run(1.1); key('space', 0); key('a', 0); key('w', 1); await run(2); key('w', 0); ok('handbrake turn: half round and away', has('hbturn') || has('drift'), said.join(' ') || 'nothing');
  open(17); await run(1.3); clear(); key('space', 1); await run(1.6); key('space', 0); ok('handbrake turn: only braking is none', !has('hbturn') && !has('jturn'), said.join(' ') || 'nothing');
}
if (go('air')) {
  open(24); await run(1.3); clear(); me.body.setLinvel({ x: 24, y: 7, z: 0 }, true); await run(2.6); ok('air: a real jump, landed on the wheels', has('air'), said.join(' ') || 'nothing');
  open(24); await run(1.3); clear(); me.body.setLinvel({ x: 24, y: 1.6, z: 0 }, true); await run(1.6); ok('air: a hop over a bump is none', !has('air'), said.join(' ') || 'nothing');
  open(22); await run(1.3); clear(); me.body.setLinvel({ x: 22, y: 10, z: 0 }, true); me.body.setAngvel({ x: 6.9, y: 0, z: 0 }, true); await run(3); ok('air: once round its own axis', has('roll'), said.join(' ') || 'nothing'); me.repair();
  open(22); await run(1.3); clear(); me.body.setLinvel({ x: 22, y: 9, z: 0 }, true); me.body.setAngvel({ x: 2.6, y: 0, z: 0 }, true); await run(2.4); ok('air: landed on the roof is nothing', !has('air') && !has('roll'), said.join(' ') || 'nothing');
}
if (go('speed')) {
  open(52, Math.PI / 2, -330); await run(0.05); clear(); key('w', 1); for (let i = 0; i < 130; i++) { const l = me.body.linvel(); me.body.setLinvel({ x: 52, y: l.y, z: 0 }, true); step(1, 1 / 30); } key('w', 0); me.body.setLinvel({ x: 0, y: 0, z: 0 }, true); await run(0.6); ok('flat out: over 160 for a while', has('speed'), said.join(' ') || 'nothing');
  open(33, Math.PI / 2, -300); await run(1.3); clear(); await run(3); ok('flat out: 120 is not enough', !has('speed'), said.join(' ') || 'nothing');
}
if (go('takedown')) {
  open(20); await run(1.3); clear(); A.isPolice = true; A.health = 1000; place(A, { x: field[0] + 60, z: field[1] }, Math.PI / 2, 0); open(24, Math.PI / 2, 40); for (let i = 0; i < 60; i++) step(1, 1 / 30); const t1 = has('takedown'); A.health = 0; await run(1); ok('takedown: a pursuer I rammed goes up in flames', !t1 && has('takedown'), said.join(' ') || 'nothing'); A.isPolice = false;
  B.isPolice = true; clear(); place(B, { x: field[0] + 90, z: field[1] + 40 }, 0, 0); await run(0.3); B.health = 0; await run(0.6); ok('takedown: not when I never touched it', !has('takedown'), said.join(' ') || 'nothing'); B.isPolice = false; me.repair(); far();
}
if (go('chain')) {
  const C = R.chain; clear(); open(0); await run(1.5); clear(); const m0 = p.money, r0 = HWX.life.sv.rep; R.style(40, 'NEAR MISS'); await run(0.4); const a = C.score; R.style(40, 'NEAR MISS'); await run(0.4); const b = C.score; R.style(40, 'DRIFT'); const c = C.score; ok('the same move again counts less, a new one lifts the whole chain', b - a < 30 && c > 2 * b * 0.95, `${a} ${b} ${c}`); if (!g.node) ok('the display stands there', R.panel.el.classList.contains('on') && /DRIFT/.test(R.panel.el.textContent), R.panel.el.textContent);
  await run(6); ok('after a few calm seconds it is banked: cash and rep', !C.on && p.money > m0 && HWX.life.sv.rep > r0, `$${p.money - m0}, rep ${HWX.life.sv.rep - r0}`); await run(3); if (!g.node) ok('the display goes', !R.panel.el.classList.contains('on')); R.style(60, 'TAKEDOWN'); R.style(60, 'COP WRECKED'); ok('two modules see the same takedown: it counts once', C.n === 1, C.n); C.clear();
}
const E = R.ears.length; ok('nobody was hurt by an error', E >= 1 && !HWX.life.err, HWX.life.errMsg);
return out.join('\n');
