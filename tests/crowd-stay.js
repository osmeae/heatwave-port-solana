// Does anybody vanish while the player comes closer? hw js @tests/crowd-stay.js --q high --hour 14 --query 'part=0/4&go=walk,run,drive,fast,fly'
// Every frame all people on the screen are written down, whichever system draws them (features/crowd.js: instanced; game/peds.js: full persons), and matched with those of the
// frame before. Whoever is gone although his place is still in the picture, within 120 m and not behind a building, has vanished; whoever stands there out of nothing has popped up.
// place: where the way begins, the direction, height of the ground
if (g.engine.qualityName === 'low') { g.engine.setQuality('high'); hour(14); } // (without --q the runner starts at Low and at the hour of the game: hardly anybody is about then, and half of the checks have nobody to look at)
const PLACES = { drive: [403, -150, 0, 1], promenade: [420, -60, 0, 1], beach: [505, -230, 0, 1], sea2beach: [575, 60, -1, 0], coral: [292, -120, 0, 1], midtown: [152, -190, 0, 1], downtown: [-133, -370, 0, 1], plaza: [-222, -330, 0, 1], havana: [-140, 47.6, -1, 0], houses: [-60, 471.5, -1, 0], park: [38, 90, 0, 1], funland: [-946, 236, 0, 1], terminal: [-1405, 157, 1, 0], stand: [-1300, 285, 1, -0.16], airport: [-826, -90, 0, 1], marina: [500, -640, 1, 0], fort: [-920, -250, -1, 0], port: [-770, -60, 0, 1] };
const GO = { walk: [1.5, 34], run: [6, 18], drive: [15, 11], fast: [30, 8], fly: [45, 7] }, Q = new URLSearchParams(location.search), V = g.player.c.root.position.constructor, DT = 1 / 30;
let names = Object.keys(PLACES); if (Q.get('only')) names = names.filter((n) => Q.get('only').split(',').includes(n)); if (Q.get('part')) { const [a, b] = Q.get('part').split('/').map(Number); names = names.filter((_, i) => i % b === a); }
const modes = (Q.get('go') || 'walk,run,drive,fast,fly').split(','), C = HWX.crowd, cam0 = g.engine.camera, P = g.player, H = HWX.view, T = { peds: 0, crowd: 0, n: 0, near: 0, far: 0, most: 0 }, peak = { near: 0 }, TP = [], TC = [], mid = (L) => L.sort((a, b) => a - b)[L.length >> 1] || 0;
// what the people cost
{ const f = g.peds.update; g.peds.update = function (dt) { const t = performance.now(); f.call(this, dt); const e = performance.now() - t; T.peds += e; TP.push(e); }; const i = HWX.tick.findIndex((q) => /plx/.test(q.toString())); const h = HWX.tick[i]; HWX.tick[i] = (a, b) => { const t = performance.now(); h(a, b); const e = performance.now() - t; T.crowd += e; TC.push(e); T.n++; }; }
g.traffic.panic = () => {}; P.handleInput = () => {}; P.physicsStep = () => {}; P.snapshot = () => {}; P.update = () => {}; P.damage = () => {};
const at = new V(), v = new V(), seen = (x, y, z, m) => { v.set(x, y, z).project(cam0); return v.z < 1 && Math.abs(v.x) < m && Math.abs(v.y) < m; };
function people() { // everybody who is drawn: [x, y, z, kind, who]
  const L = []; for (const w of C.vr) for (const s of w.sets) { const e = s.mesh.instanceMatrix.array; for (let i = 0; i < s.mesh.count; i++) L.push([e[i * 16 + 12], e[i * 16 + 13], e[i * 16 + 14], 'far', null]); }
  for (const p of g.peds.list) if (p.c.root.parent && p.c.root.visible) L.push([p.pos.x, p.pos.y, p.pos.z, p.role === 'cop' ? 'cop' : 'near', p]); return L.filter((q) => Math.hypot(q[0] - cam0.position.x, q[1] - cam0.position.y, q[2] - cam0.position.z) < 150);
}
const rows = [], sum = {}, where = {}, log = [], pop = [], close = [];
for (const n of names) for (const m of modes) {
  const [x0, z0, dx, dz] = PLACES[n], [speed, sec] = GO[m], fly = m === 'fly', l = Math.hypot(dx, dz), far = 120; let s = 0, prev = null, was = new Map(); const put = () => {
    const x = x0 + (dx / l) * s, z = z0 + (dz / l) * s, y = fly ? Math.max(9, 62 - s * 0.2) : x > 430 ? HWX.crowd.ground?.(x, z) ?? 0.4 : 0.17; at.set(x, y, z); P.body.setTranslation(at, true); P.renderPos.copy(at); P.prevP.copy(at); P.curP.copy(at); P.c.root.position.copy(at); const b = fly ? 14 : m === 'walk' || m === 'run' ? 3.2 : 7, h = fly ? 4 : m === 'walk' || m === 'run' ? 1.9 : 2.6;
    cam(x - (dx / l) * b, y + h, z - (dz / l) * b, x + (dx / l) * 30, y + (fly ? -9 : 1.1), z + (dz / l) * 30);
  };
  // stand still first, as somebody does who has been here for a while
  put(); const R = { n, m, van: 0, pop: 0, jump: 0, person: 0, dist: [0, 0, 0, 0] }; for (let i = 0; i < 260; i++) { step(1, DT); if (i % 12 === 0) await new Promise((r) => setTimeout(r, 0)); }
  for (let i = 0; i < sec / DT; i++) {
    if (Q.has('tune') && i % 60 === 0) g.engine.q.peds = i % 120 ? 48 : 20; // the tuner at work
    s += speed * DT; put(); step(1, DT); cam0.updateMatrixWorld(); const now = people(), c = cam0.position, d = (q) => Math.hypot(q[0] - c.x, q[1] - c.y, q[2] - c.z); peak.near = Math.max(peak.near, g.peds.list.filter((p) => p.alive && p.role === 'civ').length);
    if (prev) {
      const pairs = []; prev.forEach((a, j) => now.forEach((b, k) => { if (a[4] && a[4] === b[4]) pairs.push([-1, j, k]); else if (Math.abs(a[0] - b[0]) < 0.8 && Math.abs(a[2] - b[2]) < 0.8) pairs.push([Math.hypot(a[0] - b[0], a[2] - b[2]), j, k]); })); pairs.sort((a, b) => a[0] - b[0]); const A = new Set(), B = new Set(); for (const [e, j, k] of pairs) { if (A.has(j) || B.has(k)) continue; A.add(j); B.add(k); if (e > 0.32 && seen(...prev[j], 0.95)) R.jump++; }
      const open = (q, m1) => seen(q[0], q[1] + 1, q[2], m1) && !H.hidden(q[0], q[1] + 0.95, q[2], 0.8);
      prev.forEach((a, j) => { if (!A.has(j) && d(a) < far && !(a[4] && a[4].ixI) && open(a, 0.96)) { R.van++; R.dist[Math.min(3, Math.floor(d(a) / 30))]++; const k = a[3] + '>' + Math.round(d(a) / 10) * 10; where[k] = (where[k] || 0) + 1; if (log.length < 14) log.push(`${n}/${m} t=${(i * DT).toFixed(1)} ${a[3]} at ${a[0].toFixed(1)}, ${a[2].toFixed(1)} from ${d(a).toFixed(0)} m${a[4] ? ' state ' + a[4].state : ''}`); } });
      now.forEach((b, k) => { if (!B.has(k) && d(b) < 60 && open(b, 0.9) && !(b[4] && b[4].ixI) && !(b[3] === 'far' && C.ag.some((q) => was.get(q) === q.gen && Math.hypot(q.x - b[0], q.z - b[2]) < 0.1))) { // (people inside shops, and whoever comes out from behind a building, do not count)
        R.pop++; if (pop.length < 14) pop.push(`popped ${n}/${m} t=${(i * DT).toFixed(1)} ${b[3]} at ${b[0].toFixed(1)}, ${b[2].toFixed(1)} from ${d(b).toFixed(0)} m${b[4] ? ' ' + [b[4].state, b[4].hw && b[4].hw.k, b[4].brain ? 'brain' : '', b[4].ixI ? 'room' : '', b[4].t.toFixed(2)].join(' ') : ''}`); } }); R.person += now.filter((q) => d(q) < far && seen(q[0], q[1] + 1, q[2], 0.96)).length * DT;
    }
    if (i % 10 === 0 && m !== 'fly') { let c1 = 1e9; for (const q of now) if (q[3] === 'far') c1 = Math.min(c1, seen(q[0], q[1] + 1, q[2], 0.96) ? d(q) : 1e9); if (c1 < 1e9) close.push(c1); }
    was = new Map(C.ag.filter((q) => q.on).map((q) => [q, q.gen])); prev = now; if (i % 6 === 0) await new Promise((r) => setTimeout(r, 0)); // (here new persons arrive, as between two pictures in the browser)
  }
  rows.push(`${n.padEnd(10)} ${m.padEnd(5)} vanished ${String(R.van).padStart(4)} (0-30 m ${R.dist[0]}, -60 ${R.dist[1]}, -90 ${R.dist[2]}, -120 ${R.dist[3]})  popped up ${R.pop}  jumped ${R.jump}  on screen ${(R.person / sec).toFixed(0)}`); const S = (sum[m] ||= [0, 0, 0, 0]); S[0] += R.van; S[1] += R.pop; S[2] += R.jump; S[3] += R.person;
}
let all = 0, pops = 0, L = rows; for (const m in sum) { all += sum[m][0]; pops += sum[m][1]; L.push(`TOTAL ${m}: vanished ${sum[m][0]}, popped up ${sum[m][1]}, jumped ${sum[m][2]}, ${sum[m][3].toFixed(0)} person-seconds on the screen`); }
if (Q.has('log')) L.push(...log, ...pop, JSON.stringify(where)); close.sort((a, b) => a - b); L.push(`nearest cheap person on the screen: ${(close[close.length >> 1] || 0).toFixed(0)} m usually, ${(close[(close.length * 0.05) | 0] || 0).toFixed(0)} m in the closest 5%`, `cost per frame: full people ${(T.peds / T.n).toFixed(2)} ms, far crowd ${(T.crowd / T.n).toFixed(2)} ms (typical frame ${mid(TP).toFixed(2)} + ${mid(TC).toFixed(2)} ms); most full people at once ${peak.near} of ${C.nCap}; errors ${C.st.err} ${C.st.terr || C.st.perr || C.st.uerr || ''}`);
L.push(`${all === 0 ? 'ok' : 'FAIL'}   nobody vanishes in view (${all})`, `${pops <= names.length * modes.length * 0.5 ? 'ok' : 'FAIL'}   nobody stands there out of nothing within 60 m (${pops})`, `${C.st.err ? 'FAIL' : 'ok'}   no errors in the crowd`); return L.join('\n');
