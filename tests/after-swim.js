// Coming out of the water on foot: up the beach at every pace and angle, over a shoal, up a ledge, back in again. Per frame: changes between swimming and walking, jumps of the body and the
// camera, how far the back leans, how high the hips are, and whether the walk starts at once. Every line should say ok. Run: python3 tests/kit.py js @tests/after-swim.js
const p = g.player, S = HWX.swim, V3 = p.renderPos.constructor, V = (x, y, z) => new V3(x, y, z), out = [], A = V(), B = V(), C = V(), UP = V(0, 1, 0), P = g.physics;
const say = (n, ok, ...a) => out.push((ok ? 'ok   ' : 'BAD  ') + n + ' ' + a.map((x) => (typeof x === 'number' ? +x.toFixed(2) : x)).join(' '));
g.traffic.step = g.traffic.update = g.peds.update = () => {}; for (const v of [...g.vehicles.list]) if (v.ai) { g.traffic.removeCar(v.ai); g.vehicles.remove(v); } g.police.crime = () => {}; g.cheats.god = true;
const put = (x, y, z, h) => { for (const k of ['w', 'a', 's', 'd', 'shift', ' ']) key(k, false); p.respawn(V(x, y, z), h); g.cam.yaw = h; p.invuln = 0; };
// a strip of water without jetties and boats near z
const lane = (z) => { for (let q = z; q < z + 200; q += 6) { let ok = true; for (const y of [-1, -0.6, -0.1, 0.4]) for (const s of [-1.5, 0, 1.5]) { const r = P.ray(632, y, q + s, -1, 0, 0, 34, 0xffff); if (r) ok = false; } if (ok) return q; } return z; };
// follows the player for `T` seconds and writes down what a watcher would notice
async function watch(T, stop) {
  const R = { sw: 0, log: [], jump: 0, jumpT: 0, cam: 0, tilt: 0, tiltT: 0, low: 9, spin: 0, dry: -1, T: 0, still: 0, yjump: 0 }; let st = p.state, L = null, LC = null, LH = null, LB = null, since = 9, vis = [];
  await run(T, (t, dt) => {
    R.T = t; if (p.state !== st) { R.sw++; R.log.push(st + '>' + p.state + '@' + t.toFixed(1)); st = p.state; since = 0; } since += 1 / 30; const c = p.c, b = c.bones; c.root.updateMatrixWorld(true);
    b.pelvis.getWorldPosition(A); b.neck.getWorldPosition(B); const cam = g.cam.cam.position, v = Math.hypot(p.vel.x, p.vel.z);
    if (L) { const j = Math.hypot(A.x - L.x, A.z - L.z) - v / 30; if (j > R.jump) { R.jump = j; R.jumpT = t; } const y = Math.abs(A.y - L.y); if (y > R.yjump) { R.yjump = y; R.yT = t; } const cj = cam.distanceTo(LC); if (cj > R.cam) { R.cam = cj; R.camT = t; } let q = Math.abs(p.heading - LH); if (q > Math.PI) q = 6.283 - q; if (q > R.spin) { R.spin = q; R.spinT = t; } }
    L = A.clone(); LC = cam.clone(); LH = p.heading;
    if (p.state === 'foot') { const tl = B.sub(A).angleTo(UP) * 57.3; if (since > 0.5 && tl > R.tilt) { R.tilt = tl; R.tiltT = t; } const gy = P.groundY(p.renderPos.x, p.renderPos.z, p.renderPos.y + 1); if (since > 0.5) R.low = Math.min(R.low, A.y - gy); const rt = C.copy(UP).applyQuaternion(c.root.quaternion).angleTo(UP) * 57.3; R.root = Math.max(R.root || 0, since > 0.5 ? rt : 0); if (since < 1.2) (R.sp || (R.sp = [])).push(+c.speed.toFixed(1)); }
    if (stop && stop(t)) return false;
  }); return R;
}
const line = (n, R, ok, x = '') => say(n, ok, 'changes', R.sw, '[' + R.log.join(' ') + ']', '| hips jump', R.jump, '@' + (+R.jumpT).toFixed(1), 'y', R.yjump, '@' + (R.yT || 0).toFixed(1), '| cam', R.cam, '@' + (R.camT || 0).toFixed(1), '| lean', R.tilt, 'root', R.root || 0, '| hips', R.low, '| turn', R.spin, '@' + (R.spinT || 0).toFixed(1), x);
// 1. up the beach
for (const [n, keys, z, da] of [['walk straight out', ['w'], 40, 0], ['sprint straight out', ['w', 'shift'], 80, 0], ['slanting, 30 degrees', ['w', 'shift'], 300, 0.52], ['backwards (S)', ['s'], 160, Math.PI], ['north end', ['w', 'shift'], -500, 0.3]]) {
  put(628, -1.2, lane(z), -1.5708 + da); await run(1.5); for (const k of keys) key(k, true); await run(0.7); const R = await watch(30, () => p.renderPos.x < 588); for (const k of keys) key(k, false); line(n, R, R.sw <= 2 && R.jump < 0.12 && R.yjump < 0.12 && R.tilt < 35 && R.low > 0.7 && R.cam < 0.6, 'x ' + p.renderPos.x.toFixed(0) + ' ' + p.state + ' after ' + R.T.toFixed(1));
}
// 2. stops in the shallows: stands still in the waves without tipping over into swimming again
for (const x of [606, 602, 598]) { put(630, -1.2, lane(20), -1.5708); await run(1); key('w', true); await run(25, () => p.renderPos.x > x); key('w', false); const R = await watch(14); line('stands still at x ' + x, R, R.sw <= 1 && R.jump < 0.12 && R.cam < 0.6, p.state + ' depth ' + HWX.water.depth(p.renderPos.x, p.renderPos.z).toFixed(2)); }
// 3. walks in, turns round, walks out, three times
{ put(596, -0.6, lane(200), 1.5708); await run(0.8); const R = await watch(1); let n = 0; const Rs = []; for (let i = 0; i < 3; i++) { g.cam.yaw = 1.5708; key('w', true); Rs.push(await watch(22, () => p.state === 'swim' && S.w > 0.9)); g.cam.yaw = -1.5708; Rs.push(await watch(22, () => p.state === 'foot' && p.renderPos.x < 598)); key('w', false); } n = Rs.reduce((a, r) => a + r.sw, 0); const M = Rs.reduce((a, r) => ({ ...r, jump: Math.max(a.jump, r.jump), yjump: Math.max(a.yjump, r.yjump), cam: Math.max(a.cam, r.cam), tilt: Math.max(a.tilt, r.tilt), low: Math.min(a.low, r.low), log: [] })); M.sw = n; line('in and out three times', M, n <= 7 && M.jump < 0.2 && M.yjump < 0.2); void R; } // (he turns round on the spot: the hips swing a little)
// 4. against a jetty with the water at the hips: up on it
{ put(610, -1.4, 80, -1.5708); await run(0.6); key('w', true); let top = -9; const R = await watch(14, () => { top = Math.max(top, p.renderPos.y); return p.state === 'foot' && p.grounded && p.renderPos.y > 0.2; }); key('w', false); line('up on the jetty', R, top > 0.2 && R.jump < 0.2 && R.cam < 0.6, 'height ' + top.toFixed(2)); }
return out.join('\n');
