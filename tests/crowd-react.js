// What cheap people do near the player, and whether they stay the same when they become full persons: hw js @tests/crowd-react.js --q high --hour 14 [--query only=car]
if (g.engine.qualityName === 'low') { g.engine.setQuality('high'); hour(14); } // (without --q the runner starts at Low and at the hour of the game: hardly anybody is about then, and half of the checks have nobody to look at)
const V = g.player.pos.constructor, C = HWX.crowd, K = g.peds, P = g.player, W = C.swap, out = [], ok = (n, c, x = '') => out.push(`${c ? 'ok' : 'FAIL'}   ${n}${x !== '' ? '  ' + x : ''}`), only = (new URLSearchParams(location.search).get('only') || '').split(',').filter(Boolean), part = async (n, f) => { if (only.length && !only.includes(n)) return; try { await f(); } catch (e) { ok(n, false, String((e && e.stack) || e).slice(0, 300)); } };
const go = async (sec, fn) => { for (let i = 0; i < sec * 60; i++) { step(1, 1 / 60); if (i % 2 === 0) await new Promise((r) => setTimeout(r, 0)); if (fn && fn(i / 60) === false) break; } }, free = () => { for (const p of K.list.slice()) if (W.plain(p)) K.removePed(p); }, few = (n) => { const f = C.nCap; C.nCap = n; return () => (C.nCap = f); };
const place = async (x, z, h = 0) => { P.teleport(new V(x, 0.3, z), h); g.cam.yaw = h; g.police.clear(); await go(1.5); }, cheap = (r) => C.ag.filter((a) => a.on && a.dd < r);
await go(1);

await part('same', async () => { // hand over: same place, clothes, direction, step
  await place(420, 40); const seen = [], S = K.spawnPed; K.spawnPed = function (n, f, at) { const a = at && at.col ? at : null; let r = null; return S.call(this, n, (p) => { f(p); if (a) r = { a, p, tn: a.tn, lk: a.lk, k: a.k + (a.st > 0 ? 's' : ''), v: a.v, d: Math.hypot(p.pos.x - a.x, p.pos.z - a.z), turn: p.heading - a.h }; }, at).then((p) => { if (r) { r.gait = p.c.gait; r.name = p.c.T.name; r.wears = p.c.outfit; seen.push(r); } return p; }); };
  const kinds = new Set(); for (const [x, z] of [[420, 40], [505, -100], [-946, 300], [-133, -250]]) { free(); await place(x, z); await go(4); } K.spawnPed = S;
  for (const s of seen) kinds.add(s.k); const far = Math.max(...seen.map((s) => s.d)), turn = Math.max(...seen.map((s) => Math.abs(s.turn))), walk = seen.filter((s) => s.v > 0.5 && !/s/.test(s.k));
  ok('many were handed over, of every kind', seen.length > 60 && kinds.size >= 5, `${seen.length}: ${[...kinds].join(' ')}`); ok('at the same place', far < 0.05, far.toFixed(2) + ' m'); ok('in the same direction', turn < 0.05, turn.toFixed(2)); ok('the same body and clothes', seen.every((s) => s.name === s.tn && s.wears === s.lk)); ok('in the middle of the step', walk.every((s) => s.gait === 1), `${walk.length} walking`);
});

await part('room', async () => { // only 6 full persons: everybody else stays as a cheap one, right next to the player too
  await place(-946, 330); await go(3); const back = few(6); await go(6); const real = K.list.filter((p) => p.role === 'civ' && p.alive && !p.brain).length, near = cheap(30); ok('places taken away: the full ones become cheap', real <= 7, `${real} full, ${near.length} cheap within 30 m`); ok('cheap people stay near the player', near.length >= 4);
  const d = K.list.filter((p) => W.plain(p)).map((p) => p.pos.distanceTo(P.renderPos)).sort((a, b) => a - b), far = d[d.length - 1], n0 = near.filter((a) => !a.out && a.dd < far * 0.6).length; ok('the nearest ones are the full ones', n0 <= 2, `farthest full one ${far.toFixed(0)} m, ${n0} cheap ones in view much nearer`);
  let on = 0, n = 0; await go(6, (t) => { if (Math.round(t * 60) % 30) return; for (const a of cheap(30)) { n++; for (const b of C.ag) if (b.on && b !== a && Math.hypot(a.x - b.x, a.z - b.z) < 0.3) { on++; break; } } }); ok('nobody stands inside somebody', on <= n * 0.02, `${on} of ${n}`); back();
});

await part('shots', async () => {
  await place(500, 20); await go(2); const back = few(5); await go(4); const near = cheap(45), d0 = near.map((a) => a.dd); K.panic(P.pos.clone(), P, 50); await go(3); const ran = near.filter((a, i) => a.on && a.fl > 0 && a.dd > d0[i] - 1).length, gone = near.filter((a) => !a.on).length; ok('cheap people run from shots', near.length > 3 && ran + gone >= near.length * 0.8, `${ran} of ${near.length} run away, ${gone} became full ones`); back();
});

await part('car', async () => { // a car on the beach, straight at people who walk there, with hardly any full persons
  await place(505, -160); await go(2); const back = few(5); await go(2); const jumped = new Set(); let through = 0, hits = 0, n = 0; const H = g.police.crime.bind(g.police); g.police.crime = (k, ...a) => { if (/ped/.test(k)) hits++; return H(k, ...a); };
  for (let r = 0; r < 4; r++) {
    const t = C.ag.filter((a) => a.on && !a.pend && a.k === 1 && a.beach && !(a.st > 0) && a.dd > 12 && a.dd < 70 && !(a.fl > 0)).sort((x, y) => x.dd - y.dd)[0]; if (!t) continue; n++; const v = g.vehicles.spawn('muscle', t.x, t.y + 0.7, t.z - 34, 0, {}); v.driver = P; await go(0.4);
    await go(3, () => { const q = v.group.position; v.body.setLinvel({ x: Math.max(-3, Math.min(3, (t.x - q.x) * (t.z > q.z ? 1 : 0))), y: v.body.linvel().y, z: 15 }, true); v.body.setAngvel({ x: 0, y: 0, z: 0 }, true); P.renderPos.set(q.x, q.y, q.z); P.body.setTranslation({ x: q.x, y: q.y + 3, z: q.z }, true); for (const a of C.ag) if (a.on) { if (a.jump > 0) jumped.add(a); if (a.dd < 20 && Math.abs(a.x - q.x) < 0.7 && Math.abs(a.z - q.z) < 1.6) through++; } }); v.driver = null; g.vehicles.remove(v); await go(0.5);
  } g.police.crime = H; const run = K.list.filter((p) => p.role === 'civ' && (p.state === 'flee' || p.state === 'down' || !p.alive)).length;
  ok('cheap people jump out of the way of a car', n > 1 && jumped.size + run >= n, `${n} runs, ${jumped.size} jumped, ${run} full ones ran or fell, ${hits} hit`); ok('the car does not drive through cheap people', through <= 6, `${through} pictures`); back();
});

await part('blast', async () => { await place(424, 100); await go(2); const back = few(5); await go(4); const a = cheap(60).filter((q) => q.dd > 14 && !q.st).sort((x, y) => x.dd - y.dd)[0]; if (!a) { ok('somebody to blow up', false); back(); return; } const x = a.x, z = a.z; g.onExplosion(new V(x + 1.5, 0.5, z), 1, null); await go(0.6); const hurt = K.list.filter((p) => p.role === 'civ' && (p.state === 'down' || !p.alive) && Math.hypot(p.pos.x - x, p.pos.z - z) < 14).length; ok('an explosion throws cheap people about', hurt >= 1, `${hurt} thrown`); back(); });

await part('aim', async () => {
  await place(418, 20); HWX.arsenal.give(P, 'pistol', 30); P.weapon = 'pistol'; await go(2); const back = few(5); await go(3); const c = g.engine.camera.position.clone(), clear = (a) => { const x = a.x - c.x, y = a.y + 1 - c.y, z = a.z - c.z, l = Math.hypot(x, y, z); return !g.physics.ray(c.x, c.y, c.z, x / l, y / l, z / l, l, 3); }, t = C.ag.filter((a) => a.on && !a.out && a.cl > 40 && a.cl < 110 && !a.lead && !a.led && clear(a)).sort((a, b) => a.cl - b.cl)[0]; if (!t) { ok('somebody to aim at', false); back(); return; }
  const g0 = t.gen, tn = t.tn; let p = null; mouse(2, true); await go(1, () => { if (!p && t.gen !== g0) p = K.list.filter((q) => q.c.T.name === tn).sort((a, b) => a.t - b.t)[0]; const q = p ? p.pos : t; cam(c.x, c.y, c.z, q.x, q.y + 1, q.z); }); ok('whoever is under the crosshair has a body', !!p, p ? `from ${p.pos.distanceTo(c).toFixed(0)} m, ${p.c.root.visible ? 'visible' : 'invisible'}` : `${t.cl.toFixed(0)} m, aiming ${P.aiming}`);
  if (p) { await go(2.5, () => cam(c.x, c.y, c.z, p.pos.x, p.pos.y + 1, p.pos.z)); ok('and he keeps it while he is aimed at', K.list.includes(p) && p.c.root.visible); const d = p.pos.clone().setY(p.pos.y + 1).sub(c), L = d.length(), r = g.weapons.rayPeds(c, d.divideScalar(L), L + 5, null); ok('and a bullet finds him', !!r && r.ped.alive && K.list.includes(r.ped) && r.t <= L); } mouse(2, false); cam(null); back();
});

await part('ways', async () => { // people of the funfair and the terminal stay on their ways when they are frightened or fall
  await place(-946, 330); await go(3); const L = K.list.filter((p) => W.plain(p) && p.seg); const V0 = new V(-946, 0, 335); K.panic(V0, P, 60); const f = L[0]; if (f) f.knockDown(new V(1, 2, 0)); await go(19); const off = L.filter((p) => p.alive && K.list.includes(p) && (p.ring || Math.abs(p.pos.x + 946) > 60)); ok('they stay where they belong after a fright', L.length > 5 && !off.length, `${L.length} people, ${off.length} left for the town`); ok('and walk again', L.filter((p) => K.list.includes(p) && p.alive && p.hw && p.hw.k === 'seg').length >= L.length * 0.6);
});

ok('no errors in the crowd', !C.st.err, `${C.st.err} ${C.st.terr || C.st.uerr || C.st.perr || ''}`); return out.join('\n');
