// Climbing with the second jump: walls, ledges and fences from 0.5 to 2.7 m, thick and thin, standing, walking, running, straight and at an angle, early and late second press, moved wall edges, cars,
// a low ceiling, a corner. Per try: does it start, where does he end, does the body jump, go into the wall, or leave the edge with the hands, is the camera calm, does control come back at once.
// Every line should say ok. Run: python3 tests/kit.py js @tests/climb.js
const p = g.player, P = g.physics, R = P.R, W = P.world, C = HWX.climb, V3 = p.renderPos.constructor, V = (x, y, z) => new V3(x, y, z), out = [], A = V(), B = V(), D = V();
const say = (n, ok, ...a) => out.push((ok ? 'ok   ' : 'BAD  ') + n + ' ' + a.map((x) => (typeof x === 'number' ? +x.toFixed(2) : x)).join(' '));
g.traffic.step = g.traffic.update = g.peds.update = () => {}; for (const v of [...g.vehicles.list]) if (v.ai) { g.traffic.removeCar(v.ai); g.vehicles.remove(v); } g.police.crime = () => {}; g.cheats.god = true;
const X0 = -1300, Z0 = -150, Y0 = P.groundY(X0, Z0, 5), boxes = []; // the free apron of the airfield
const box = (h, deep, z = 0, wide = 4, y = 0) => { const c = W.createCollider(R.ColliderDesc.cuboid(wide, (h - y) / 2, deep / 2).setTranslation(X0, Y0 + (h + y) / 2, Z0 + 3 + deep / 2 + z).setCollisionGroups((1 << 16) | 0xffff), P.staticBody); boxes.push(c); return c; };
const clear = () => { while (boxes.length) W.removeCollider(boxes.pop(), true); };
const press = async () => { key(' ', true); await run(0.05); key(' ', false); };
// one try: from `from` metres before the wall, `keys` held, first jump at `d` metres from the wall, second press `wait` seconds later
async function go({ from = 0.9, keys = [], d = 0.8, wait = 0.22, angle = 0, h = 1.8, deep = 1 }) {
  for (const k of ['w', 'shift', ' ']) key(k, false); const face = Z0 + 3; p.respawn(V(X0 - Math.tan(angle) * from, Y0 + 0.03, face - from), angle); g.cam.yaw = angle; g.cam.pitch = 0.16; p.invuln = 0; await run(0.5); const n0 = C.count; for (const k of keys) key(k, true);
  await run(4, () => face - p.renderPos.z > d + 0.001 && keys.length); await press(); await run(wait - 0.05); await press();
  const Q = { jump: 0, cam: 0, inside: 0, hand: 0, foot: 0, kind: '-', t: 0, back: -1, spin: 0, yj: 0, blend: 0 }; let L = null, LC = null, LR = null, was = false, endT = 0, LQ = null;
  await run(3.2, (t) => {
    const b = p.c.bones, on = C.on && p.state === 'foot'; p.c.root.updateMatrixWorld(true); b.pelvis.getWorldPosition(A); const cam = g.cam.cam.position; if (on && !was) { Q.kind = C.plan.kind; Q.plan = C.plan; Q.t0 = t; }
    if (L && (on || was || (endT && t - endT < 0.5))) { const j = A.distanceTo(L); if (j > Q.jump) { Q.jump = j; Q.jumpT = t - (Q.t0 || 0); } Q.cam = Math.max(Q.cam, cam.distanceTo(LC)); const q = b.pelvis.getWorldQuaternion(new (g.engine.camera.quaternion.constructor)()); if (LQ) { const an = 2 * Math.acos(Math.min(1, Math.abs(q.dot(LQ)))); if (an > Q.spin) { Q.spin = an; Q.spinT = t - (Q.t0 || 0); } } LQ = q; }
    if (on) { const w = C.plan, u = C.t / C.dur; // the trunk and the head against the wall
      for (const n of ['pelvis', 'spine1', 'head', 'lcalf', 'rcalf', 'lfoot', 'rfoot']) { b[n].getWorldPosition(B); const s = (B.x - w.X) * w.fx + (B.z - w.Z) * w.fz, dn = w.top - B.y, deepIn = w.kind === 'over' || (w.kind === 'vault' && w.deep < 0.55) ? Math.min(s, w.deep + 0.02 - s) : s; const into = Math.min(deepIn, dn); if (into > Q.inside) { Q.inside = into; Q.who = n; Q.whoU = u; } }
      if (w.H > 0.85 && u > 0.31 && u < (w.kind === 'vault' || w.kind === 'step' ? 0.5 : 0.7)) { let m = 9; for (const n of ['lhand', 'rhand']) { b[n].getWorldPosition(B); m = Math.min(m, Math.hypot((B.x - w.X) * w.fx + (B.z - w.Z) * w.fz - 0.03, B.y - w.top - 0.03)); } if (m > Q.hand) { Q.hand = m; Q.handU = u; } } }
    if (was && !on) { endT = t; Q.t = t - Q.t0; Q.end = p.renderPos.clone(); } L = A.clone(); LC = cam.clone(); was = on; if (endT && t - endT > 0.9) return false; if (!Q.kind || (Q.kind === '-' && t > 1.3)) return false;
  });
  for (const k of keys) key(k, false); Q.n = C.count - n0; Q.x = p.renderPos.x - X0; Q.y = p.renderPos.y - Y0; Q.z = p.renderPos.z - face; Q.sp = Math.hypot(p.vel.x, p.vel.z); return Q;
}
const txt = (Q) => [Q.kind, 'end y ' + Q.y.toFixed(2), 'z ' + Q.z.toFixed(2), '| ' + Q.t.toFixed(2) + ' s', '| jump ' + Q.jump.toFixed(2) + '@' + (Q.jumpT || 0).toFixed(2), 'turn ' + (Q.spin * 57).toFixed(0) + '@' + (Q.spinT || 0).toFixed(2), 'cam ' + Q.cam.toFixed(2), '| inside ' + Q.inside.toFixed(2) + ' ' + (Q.who || '') + '@' + (Q.whoU || 0).toFixed(2), '| hand ' + Q.hand.toFixed(2) + '@' + (Q.handU || 0).toFixed(2)].join(' ');
const there = (Q, h, deep) => (deep >= 0.55 ? Math.abs(Q.y - h) < 0.12 || Q.z > deep : Q.z > deep), fine = (Q, h, deep) => (Q.n === 0 && h <= 1.05 ? there(Q, h, deep) : Q.n === 1) && Q.jump < 0.3 && Q.cam < 0.45 && Q.inside < 0.12 && Q.hand < 0.16 && Q.spin < 0.5 && there(Q, h, deep);
// 1. heights, thick wall (standing on top) and thin wall (over it), standing in front of it
for (const deep of [2, 0.2]) for (const h of [0.6, 0.9, 1.2, 1.6, 2.0, 2.4, 2.7]) { clear(); box(h, deep); const Q = await go({ h, deep }); say((deep > 1 ? 'thick ' : 'thin  ') + h, fine(Q, h, deep), txt(Q)); }
// 2. walking and running at it, straight and slanting
for (const [n, keys, angle, d] of [['walk', ['w'], 0, 1], ['run', ['w', 'shift'], 0, 1.8], ['run 30 degrees', ['w', 'shift'], 0.52, 1.8], ['walk 45 degrees', ['w'], 0.78, 1]]) for (const [h, deep] of [[1, 0.2], [1, 2], [2, 0.2], [2.2, 2]]) { clear(); box(h, deep, 0, 9); const Q = await go({ from: 5, keys, angle, d, h, deep, wait: n[0] === 'r' ? 0.18 : 0.24 }); say(n + ' ' + h + (deep > 1 ? ' thick' : ' thin'), fine(Q, h, deep), txt(Q)); }
// 3. the second press early and late, and with the wall just out of reach
for (const wait of [0.1, 0.3, 0.45, 0.6]) { clear(); box(2, 1); const Q = await go({ h: 2, deep: 1, wait }); say('second press after ' + wait, wait > 0.55 ? true : fine(Q, 2, 1), txt(Q)); }
// 4. nothing to climb: too high, a low ceiling above the edge, no wall
clear(); box(3.9, 1); { const Q = await go({ h: 3.9 }); say('3.9 m is too high', Q.n === 0, Q.n); } clear(); box(1.6, 1); box(4, 1, 0, 4, 2.1); { const Q = await go({ h: 1.6 }); say('no room under a ceiling', Q.n === 0, Q.n); } clear(); { const Q = await go({}); say('no wall, a plain jump', Q.n === 0 && Q.y < 0.1, Q.n); }
// 5. on a car and off again
{ clear(); const v = g.vehicles.spawn('suv', X0, Y0 + 0.4, Z0 + 4, Math.PI / 2, {}); await run(1); const Q = await go({ from: 0.75, h: 1.78 }); say('up on a car', Q.n === 1 && Q.jump < 0.3 && Q.cam < 0.45 && (Q.y > 0.8 || Q.z > 1), txt(Q)); g.vehicles.remove(v); }
clear(); return out.join('\n');
