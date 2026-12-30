// What the town looks like, as far as numbers can tell: cars seen from the air (features/airtown.js), shadows of clouds, the backs of signs.
//   python3 tests/kit.py js @tests/looks.js
const out = [], ok = (n, c, d = '') => out.push((c ? 'ok   ' : 'FAIL ') + n + (d === '' ? '' : ': ' + d)), V3 = g.player.renderPos.constructor, was = g.noDraw, E = g.engine; g.cheats.god = true;
const look = async (y, h) => { hour(h); cam(40, y, 260, -100, 0, -80); await run(0.2); g.noDraw = false; const T = HWX.airTown; if (T) { T.wait = 0; for (let i = 0; i < 3; i++) T.update(1 / 30); } g.noDraw = was; return T; };
let T = await look(12, 13); ok('nobody is up there: nothing is built', !T);
T = await look(140, 13); ok('from the air: cars', T && T.mesh.visible && T.nr > 150 && T.n > T.nr, T && `${T.nr} drive, ${T.n - T.nr} stand, out to ${Math.round(T.reach)} m`);
if (T) {
  const M = T.mesh.instanceMatrix.array, F = T.A[4].array, P = g.player.renderPos; let near = 0, odd = 0, off = 0; const xr = g.world.city.roads.filter((r) => r.axis === 'z').map((r) => r.pos), zr = g.world.city.roads.filter((r) => r.axis === 'x').map((r) => r.pos), by = (l, v) => Math.min(...l.map((q) => Math.abs(q - v)));
  for (let i = 0; i < T.nr; i++) { const x = M[i * 16 + 12], z = M[i * 16 + 14]; if (F[i * 4] > 0.02 && Math.hypot(x - P.x, z - P.z) < 170) near++; if (!Number.isFinite(x + z)) odd++; if (Math.min(by(xr, x), by(zr, z)) > 8) off++; }
  ok('none of them near the player, where the real ones drive', near === 0, near); ok('all of them on a street', off === 0 && odd === 0, off + ' beside, ' + odd + ' nowhere');
  const x0 = M[12], z0 = M[14]; g.noDraw = false; T.wait = 9; T.at.copy(E.camera.position); for (let i = 0; i < 30; i++) T.update(1 / 30); g.noDraw = was; const d = Math.hypot(M[12] - x0, M[14] - z0); ok('they drive', d > 8 && d < 20, d.toFixed(1) + ' m in a second');
  g.noDraw = false; const t = performance.now(); for (let i = 0; i < 240; i++) T.update(1 / 60); const ms = (performance.now() - t) / 240; g.noDraw = was; ok('they cost next to nothing', ms < 0.6, ms.toFixed(2) + ' ms per picture here');
  await look(140, 22); ok('at night: lamps on the road and in the eye', T.m === T.nr * 2 && T.B[1].array[0] >= 0, T.m); T = await look(20, 13); g.noDraw = false; T.update(1 / 30); g.noDraw = was; ok('gone again near the ground', !T.mesh.visible && !T.fx.visible);
}
// clouds: strongest at noon, none at night, in rain and indoors
const K = g.world.light.u.clK.value; cam(null); const at = async (h) => { hour(h); await run(0.1); return K.w; }; const noon = await at(13), night = await at(22), dawn = await at(7); ok('shadows of clouds only by day', noon > 0.3 && night === 0 && dawn === 0, [noon, dawn, night].map((v) => v.toFixed(2)).join(' '));
{ const w = g.sky.weather, r = HWX.rain.level; HWX.rain.level = 1; HWX.rain.left = 99; hour(13); await run(0.2); ok('none in the rain', K.w < 0.06, K.w.toFixed(3)); HWX.rain.level = r; HWX.rain.left = 0; g.sky.weather = w; }
return out.join('\n');
