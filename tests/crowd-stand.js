// Do people stand on the ground, and not inside things? hw js @tests/crowd-stand.js --q high --hour 14 [--query only=beach&say]
// Everybody within 70 m, full persons and cheap ones, at 16 places: height of the ground under them, solid things at hip height, somebody else in the same spot, walking on the spot.
if (g.engine.qualityName === 'low') { g.engine.setQuality('high'); hour(14); } // (without --q the runner starts at Low and at the hour of the game: hardly anybody is about then, and half of the checks have nobody to look at)
const PL = { drive: [403, 20], promenade: [420, 60], beach: [500, 60], beachS: [510, 420], beachN: [505, -420], coral: [292, 60], midtown: [152, -60], downtown: [-133, -250], plaza: [-222, -230], havana: [-215, 47], houses: [-60, 471], park: [38, 200], funland: [-946, 330], terminal: [-1260, 150], stand: [-1220, 262], airport: [-826, 10] };
const V = g.player.pos.constructor, C = HWX.crowd, K = g.peds, Q = new URLSearchParams(location.search), only = (Q.get('only') || '').split(',').filter(Boolean), out = [], S = { n: 0, high: 0, deep: 0, wall: 0, pair: 0, spot: 0 }, ex = [], ph = g.physics, D8 = [[1, 0], [-1, 0], [0, 1], [0, -1]];
g.player.damage = () => {}; for (const n in PL) {
  if (only.length && !only.includes(n)) continue; const [x, z] = PL[n]; g.player.teleport(new V(x, 0.4, z), 0); await run(9); const s = { n: 0, high: 0, deep: 0, wall: 0, pair: 0, spot: 0 }, say = (k, q, x1) => { s[k]++; if (ex.length < 40 && Q.has('say')) ex.push(`${n} ${k} ${q.t} at ${q.x.toFixed(1)}, ${q.y.toFixed(2)}, ${q.z.toFixed(1)} ${x1 || ''}`); }, was = new Map();
  for (let r = 0; r < 6; r++) {
    const L = [...C.ag.filter((a) => a.on && a.dd < 70).map((a) => ({ x: a.x, y: a.y, z: a.z, v: a.v, t: 'cheap' + a.k, id: a, go: !(a.st > 0) && !(a.cr && !a.crGo) && !a.lead })), ...K.list.filter((p) => p.alive && p.role === 'civ' && !p.brain && p.state !== 'down').map((p) => ({ x: p.pos.x, y: p.pos.y, z: p.pos.z, v: p.speed, t: 'full ' + p.state + (p.hw ? ' ' + p.hw.k : ''), id: p, go: p.state === 'walk' && !p.hw }))]; s.n += L.length;
    for (const q of L) {
      const gy = g.peds.groundY(q.x, q.z), dy = q.y - gy; if (dy > 0.14) say('high', q, dy.toFixed(2) + (q.id.ring ? ' ring ' + q.id.ring.b.i + ',' + q.id.ring.b.j + ' to ' + q.id.ring.ci + (q.id.onRoad ? ' road' : '') + ' age ' + q.id.t.toFixed(0) + (q.id.was || '') : '')); if (dy < -0.14 && dy > -0.75) say('deep', q, dy.toFixed(2));
      let near = 0; for (const [a, b] of D8) { const w = ph.ray(q.x + a * 0.6, q.y + 1, q.z + b * 0.6, -a, 0, -b, 0.6, 1); if (w && w.toi < 0.58) near++; } if (near >= 3 || dy < -0.75) say('wall', q, dy.toFixed(2));
      if (Math.hypot(q.x - x, q.z - z) < 40) for (const o of L) if (o !== q && Math.abs(o.x - q.x) < 0.3 && Math.hypot(o.x - q.x, o.z - q.z) < 0.3) { say('pair', q, o.t); break; }
      const w = was.get(q.id); if (w && w.go && q.go && w.v > 0.8 && q.v > 0.8 && Math.hypot(w.x - q.x, w.z - q.z) < 0.35) say('spot', q); was.set(q.id, q);
    } await run(1);
  }
  out.push(`${n.padEnd(10)} ${JSON.stringify(s).replace(/"/g, '')}`); for (const k in S) S[k] += s[k];
}
for (const [k, t, most] of [['high', 'nobody floats', 0.01], ['deep', 'nobody stands in the ground', 0.01], ['wall', 'nobody walks inside things', 0.02], ['pair', 'nobody stands inside somebody', 0.01], ['spot', 'nobody walks on the spot', 0.01]]) out.push(`${S[k] <= S.n * most ? 'ok' : 'FAIL'}   ${t}  ${S[k]} of ${S.n}`); return [...out, ...ex].join('\n');
