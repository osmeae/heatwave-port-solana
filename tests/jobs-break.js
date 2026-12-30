// Ways to break jobs: walks far away from every story job right after its start (none may stay and block the others, nothing may be left behind), and street events that take long:
// the reward must still come.   node run.mjs js @…/tests/jobs-break.js --q low [--query 'only=redeye,mug']
const M = g.missions, S = HWX.mis, p = g.player, V = p.renderPos.constructor, out = [], Q = new URLSearchParams(location.search), only = (Q.get('only') || '').split(',').filter(Boolean); if (HWX.life) HWX.life.on = 0; hour(12);
const big = [], b0 = g.hud.big.bind(g.hud); g.hud.big = (a, b, c) => { if (a) big.push(a + (b ? ' / ' + b : '')); return b0(a, b, c); };
const tp = (x, z, y) => { p.teleport(new V(x, (y ?? g.physics.groundY(x, z, 3)) + 0.05, z), 0); g.cam.inited = false; }, tap = async (k) => { key(k, true); await run(0.12); key(k, false); };
const put = (v, x, z, y) => { v.body.setTranslation({ x, y: (y ?? g.physics.groundY(x, z, 6)) + 0.35, z }, true); v.body.setLinvel({ x: 0, y: 0, z: 0 }, true); v.body.setAngvel({ x: 0, y: 0, z: 0 }, true); };
const getIn = async (v) => { if (p.vehicle === v) return true; const q = v.group.position, s = v.yaw(); tp(q.x + Math.cos(s) * 2, q.z - Math.sin(s) * 2, q.y); await run(0.3); await tap('f'); await run(2.2); if (p.vehicle !== v) { p.enterCar(v); await run(2.2); } return p.vehicle === v; };
const foes = () => S.en.filter((e) => e.alive && e.hwSide === 'gang');
const obj = () => { const e = document.querySelector('.hud-obj'); return e.classList.contains('on') ? e.querySelector('span').textContent : ''; };
const tmr = () => { const e = document.querySelector('.hud-timer'); return e.style.display === 'none' ? '' : e.textContent; };
const left = () => { const L = []; if (S.en.length) L.push('people ' + S.en.length); if (S.props.length) L.push('props'); if (S.beacons.length) L.push('beacons'); if (M.cpMesh && M.cpMesh.visible) L.push('checkpoint light'); if (tmr()) L.push('timer ' + tmr()); if (obj()) L.push('goal "' + obj() + '"'); if (S.quiet) L.push('quiet law'); if (S.run) L.push('S.run'); if (S.act) L.push('S.act'); if (M.hwAct) L.push('hwAct'); if (S.boat) L.push('boat'); if (S.pad) L.push('pad'); if (S.rings) L.push('rings'); if (S.pend) L.push('pend ' + S.pend); if (S.exitPad) L.push('exitPad'); if (!M.markerMeshes.length) L.push('NO markers'); if (g.hud.blips().some((b) => b.kind === 'hwfoe' || b.kind === 'checkpoint' || b.kind === 'car')) L.push('blips'); return L.join(', ') || 'clean'; };
const begin = async (d) => { S.exitPad && (S.exitPad.t = 0); HWX.saves.clearWorld(); g.police.clear(); p.health = 100; await run(0.5); M.refreshMarkers(); d.wait = false; tp(d.x + 6, d.z); await run(1); d.wait = false; tp(d.x, d.z); await run(0.8); if (!M.active) { M.start(d); return 'forced'; } return ''; };
g.cheats.god = true;
for (const d of M.defs) { if (only.length && !only.includes(d.id)) continue; big.length = 0; const f = await begin(d), a = M.active; await run(1); const m0 = p.money; const sx = d.x < -300 ? 300 : -590, sz = d.z > 0 ? -450 : 400; tp(sx, sz); await run(18, () => M.active === a);
  const gone = M.active !== a; await run(5); out.push(`${d.id}${f}: ${gone ? 'ended: ' + big.at(-1) : 'STILL RUNNING t=' + a.t.toFixed(0) + ' goal "' + obj() + '" foes ' + foes().length + ' list ' + S.en.length}; ${gone ? left() : ''} money ${p.money - m0}`); }

const jobs = out.splice(0);
// street events that go on for long: does the player get what they were promised? (the chase and the ride are new ones, see tests/events.js)
g.cheats.god = true; const L = HWX.life; L.on = 1; await run(1); const feed = []; const f0 = g.hud.feed.bind(g.hud); g.hud.feed = (h, i, s) => { feed.push(String(h).replace(/<[^>]+>/g, '')); return f0(h, i, s); }; const subs = []; const s0 = g.hud.subtitle.bind(g.hud); g.hud.subtitle = (h, d) => { subs.push(String(h).replace(/<[^>]+>/g, '')); return s0(h, d); };
const start = async (k) => { for (let i = 0; i < 25; i++) { g.police.clear(); if (L.ev) L.end(); L.dir.busy = 0; const pr = L.start(k); let E; pr.then((e) => { E = e || null; }); await run(3, () => E === undefined); if (E) return E; await run(0.5); } return null; };
const go = (o) => tp(o.x, o.z);
hour(14); tp(300, 40); await run(1);
const T = { 
 mug: async () => { const E = await start('mug'); if (!E) return 'did not start'; E.t = 75; go({ x: E.s.x + 6, z: E.s.z }); await run(1.5); const m = E.mug; m.damage(999, p, new V(1, 0, 0), m.pos.clone()); await run(1); const w0 = p.money; if (E.pk) go(E.pk); await run(0.6); const st = E.st; tp(E.vic ? E.vic.pos.x + 7 : 0, E.vic ? E.vic.pos.z : 0); await run(48, () => !E.dead); return `state after grab ${st}, end: ${L.last && L.last.why} at ${E.t.toFixed(0)} s, money ${p.money - w0}; vic ${E.vic && E.vic.c.g}`; },
 cashvan: async () => { const E = await start('cashvan'); if (!E) return 'did not start'; E.t = 118; const w0 = p.money; if (E.gd) tp(E.gd.pos.x + 1.5, E.gd.pos.z); await run(0.5); await tap('e'); const st = E.st; await run(20, () => !E.dead); return `state ${st}, end ${L.last && L.last.why} at ${E.t.toFixed(0)} s, money ${p.money - w0}`; },
};
for (const k in T) { if (only.length && !only.includes(k)) continue; feed.length = subs.length = 0; out.push(`${k}: ${await T[k]()} | said: ${subs.slice(-2).join(' / ')} | feed: ${feed.slice(-3).join(' / ')}`); if (L.ev) L.end(); await run(1); }
if (L.err) out.push('life errors ' + L.err + ' ' + L.errMsg); return [...jobs, ...out].join("\n");
