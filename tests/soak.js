// Ten minutes of driving through the whole town, day and night: does anything keep growing? Used by  python3 tests/perf.py soak --q high --full
// (GL draws are off, but every texture and buffer is really handed over, so the ledger is true). Prints one line a minute.
const E = g.engine, R = E.renderer, V = g.view, out = ['min   hour  textures targets buffers total MB | geometries programs  JS heap MB  people cars'], P3 = g.player.renderPos.constructor, C = g.city; g.noDraw = false; HWX.life && 0;
const xs = C.xr.map((r) => r.pos), zs = C.zr.map((r) => r.pos), v = g.vehicles.spawn('coupe', 288.5, 0.35, 540, Math.PI, {}); hour(8); await run(1);
g.player.vehicle = v; v.driver = g.player; g.player.collider.setEnabled(false); g.player.seatIn(v); g.player.state = 'car'; g.onEnterVehicle(v); v.body.wakeUp(); g.sky.timeScale = 24 / (MINUTES * 60) * 1.05;
let ix = Math.floor(xs.length / 2), iz = 0, dir = 1, t = 0; const total = MINUTES * 60, line = (m) => { const q = window.__gpuMem(), i = R.info; if (window.gc) gc(); out.push([m.toFixed(0).padStart(3), g.sky.hour.toFixed(1).padStart(6), q.textures | 0, q.targets | 0, q.buffers | 0, q.total | 0, '|', i.memory.geometries, i.programs.length, performance.memory ? (performance.memory.usedJSHeapSize / 1048576) | 0 : 0, g.peds.list.length, g.vehicles.list.length].join('  ')); };
let z = zs[0]; line(0);
while (t < total) { // up one avenue, down the next one
  z += dir * 16 / 30 * 2; if (z > zs[zs.length - 1] || z < zs[0]) { dir = -dir; ix = (ix + 1) % xs.length; z = Math.max(zs[0], Math.min(zs[zs.length - 1], z)); }
  v.body.setTranslation({ x: xs[ix] - 3 * dir, y: 0.02, z }, true); v.body.setRotation({ x: 0, y: dir > 0 ? 0 : 1, z: 0, w: dir > 0 ? 1 : 0 }, true); v.body.setLinvel({ x: 0, y: 0, z: 32 * dir }, true); v.body.setAngvel({ x: 0, y: 0, z: 0 }, true); v.health = 1000; g.player.health = 100; if (g.police.clear && ((t * 30) | 0) % 300 === 0) g.police.clear();
  const k = Math.floor(t / 60); step(1, 1 / 30, Math.round(t * 30) % 6 === 0); t += 1 / 30; if (Math.round(t * 30) % 15 === 0) await new Promise((r) => setTimeout(r, 0)); if (Math.floor(t / 60) > k) { await new Promise((r) => setTimeout(r, 300)); line(k + 1); }
}
return out.join('\n');
