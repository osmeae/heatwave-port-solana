async () => {
  // How the camera on foot behaves, in numbers: python3 tests/kit.py js @tests/ui-camera.js
  // in a wall / player hidden / inside a person = share of frames; pop = biggest sudden jump of the camera towards or away from the player (m per frame)
  const g = window.__game, W = g.physics.world, R = g.physics.R, C = g.engine.camera, p = g.player, ball = new R.Ball(0.1), Q = { x: 0, y: 0, z: 0, w: 1 }, out = {};
  const look = (dx, dy = 0) => { g.input.mouse.dx += dx; g.input.mouse.dy += dy; };
  const solid = (c) => { const t = g.physics.handles.get(c.handle); return !(t && (t.kind === 'pole' || t.kind === 'palm')); }, SG = (0xffff << 16) | 1;
  const spots = [], IX = HWX.interiors && HWX.interiors.sites || [];
  for (const L of g.city.lots.filter((l) => /shop|midrise|deco|tower/.test(l.type)).filter((l, i) => i % 23 === 0).slice(0, 9)) spots.push(['street wall', L.front === 'e' ? L.x1 + 1 : L.front === 'w' ? L.x0 - 1 : (L.x0 + L.x1) / 2, L.front === 's' ? L.z1 + 1 : L.front === 'n' ? L.z0 - 1 : (L.z0 + L.z1) / 2]);
  for (const s of IX) if (s.room) spots.push(['room', (s.room[0] + s.room[3]) / 2, (s.room[2] + s.room[5]) / 2]);
  const run1 = async (name, x, z, sec, act) => {
    const y = g.physics.groundY(x, z, name === 'room' ? 2.4 : 3) + 0.05; p.teleport(p.renderPos.clone().set(x, y, z), 0); g.cam.inited = false; await run(name === 'room' ? 3 : 0.6); const o = out[name] ||= { n: 0, wall: 0, hidden: 0, person: 0, pop: 0, jerk: 0 }; let pd = null, py = null, pv = null;
    await run(sec, (t) => {
      act(t); if (t > 0.4 && t < 0.45) g.cam.inited = false; if (!Number.isFinite(C.position.x + C.position.y + C.position.z)) throw new Error('camera position is not a number in ' + name); const c = C.position, h = p.renderPos; o.n++; let inW = false; W.intersectionsWithShape(c, Q, ball, (k) => { if (solid(k)) { inW = true; return false; } return true; }, undefined, SG); if (inW) o.wall++;
      if (name === 'room' && HWX.interiors.zone) o.zone = (o.zone || 0) + 1; const dx = h.x - c.x, dy = h.y + 1.5 - c.y, dz = h.z - c.z, d = Math.hypot(dx, dy, dz), r = new R.Ray(c, { x: dx / d, y: dy / d, z: dz / d }), hit = W.castRay(r, d - 0.35, true, undefined, SG, undefined, undefined, solid); if (hit) o.hidden++;
      for (const q of g.peds.list) if (Math.hypot(q.pos.x - c.x, q.pos.z - c.z) < 0.34 && c.y - q.pos.y < 1.95 && c.y - q.pos.y > 0) { o.person++; break; }
      if (pd !== null && Math.abs(d - pd) > 0.8) { const car = W.castRay(new R.Ray({ x: h.x, y: h.y + 1.4, z: h.z }, { x: -dx / d, y: -dy / d, z: -dz / d }), 5, true, undefined, (0xffff << 16) | 2); (o.why ||= {})[car ? 'car' : 'wall'] = ((o.why || {})[car ? 'car' : 'wall'] || 0) + 1; }
      if (pd !== null) o.pop = Math.max(o.pop, Math.abs(d - pd)); pd = d; const v = py === null ? null : c.y - py; if (pv !== null && v !== null && Math.abs(v - pv) > o.jerk) { o.jerk = Math.abs(v - pv); o.at = [t.toFixed(2), p.state, h.y.toFixed(2), c.y.toFixed(2), g.cam.pitch.toFixed(2), d.toFixed(2)].join(' '); } pv = v; py = c.y;
    });
  };
  for (const [n, x, z] of spots) { let k = 0; await run1(n, x, z, 7, (t) => { look(((k++ % 90) < 60 ? 26 : -8), k % 120 < 60 ? 1.5 : -1.5); key('w', t % 3 < 1.6); }); key('w', false); }
  // kerbs: straight across a road and back up the other side
  await run1('kerbs', 406, 26, 5, (t) => { g.cam.yaw = -Math.PI / 2; key('w', true); }); key('w', false);
  // a crowd: people stand all around
  { p.teleport(p.renderPos.clone().set(412, 0.2, 60), 0); await run(3); g.peds.populate(p.renderPos, true); await run(2); const l = g.peds.list.filter((q) => q.alive).slice(0, 10); out.people = l.length; await run1('crowd', 412, 60, 8, (t) => { g.cam.pitch = -0.08; l.forEach((q, i) => { q.pos.set(p.renderPos.x + Math.cos(i * 0.63) * (1.6 + (i % 3) * 1.1), p.renderPos.y, p.renderPos.z + Math.sin(i * 0.63) * (1.6 + (i % 3) * 1.1)); }); look(22); }); }
  const people = out.people; delete out.people;
  return `people in the crowd: ${people}\n` + Object.entries(out).map(([n, o]) => `${n.padEnd(12)} in a wall ${(100 * o.wall / o.n).toFixed(1)}%  player hidden ${(100 * o.hidden / o.n).toFixed(1)}%  inside a person ${(100 * o.person / o.n).toFixed(1)}%  biggest pop ${o.pop.toFixed(2)} m  height jerk ${(o.jerk * 1000).toFixed(0)} mm  jumps over 0.8 m: ${JSON.stringify(o.why || 0)}  ${o.zone ? 'frames in a room ' + Math.round(100 * o.zone / o.n) + '%' : ''}`).join('\n');
}
