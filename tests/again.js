// The jobs board: give up a job, and try a failed one again right at its marker. Bodies out of sight do not pile up. Street food is not sold to the healthy.
const R = { click: (e) => e.click() }, M = g.missions, X = HWX.mis, p = g.player, P = g.police, out = [], ok = (n, c, x = '') => out.push(`${c ? 'ok  ' : 'BAD '} ${n} ${x}`), V = p.renderPos.constructor;
P.patrol.off = true; if (HWX.life) HWX.life.on = 0; const rows = () => [...document.querySelectorAll('.hwm-jobs .r')], sub = () => g.hud.el.sub.textContent;
const first = async () => { if (!X.jobsOpen) { key('j', true); await run(0.1); key('j', false); } await run(0.3); const r = rows()[0], t = r.textContent; return [r, t]; };
for (const d of M.defs) {
  p.teleport(new V(d.x, 0.3, d.z), 0); await run(0.3); if (!M.active) M.start(d); await run(1); let [r, t] = await first(); ok(`${d.id}: give up is offered`, /Give up/.test(t) && t.includes(d.title), t); R.click(r); await run(0.4); ok(`${d.id}: over`, !M.active && !X.jobsOpen && M.again && M.again.d === d);
  P.clear(); P.reset(); if (p.state !== 'foot') { ok(`${d.id}: on foot after giving up`, false, p.state); break; } await run(1.5); [r, t] = await first(); ok(`${d.id}: try again is offered`, /Try again/.test(t) && t.includes(d.title), t); R.click(r); await run(0.5);
  ok(`${d.id}: runs again at the marker`, M.active && M.active.def === d && Math.hypot(p.renderPos.x - d.x, p.renderPos.z - d.z) < 4 && !M.again, `${p.renderPos.toArray().map((e) => e.toFixed(1))} marker ${d.x},${d.z} camera ${g.engine.camera.position.distanceTo(p.renderPos).toFixed(1)} m`); M.fail('test'); P.clear(); P.reset(); await run(0.5);
}
let hint = false; await run(9, () => { if (/another go/i.test(sub())) hint = true; }); ok('the hint comes once', hint); hint = false; await run(9, () => { if (/another go/i.test(sub()) && g.hud.v.sub) hint = true; });
// other rows still lead to their job
X.jobs(true); await run(0.3); const n = rows().findIndex((r) => r.textContent.includes(M.defs[3].title) && !r.dataset.do); R.click(rows()[n]); await run(0.3); const mk = g.hud.maps.mark; ok('a row further down marks its own job', mk && Math.hypot(mk.x - M.defs[3].x, mk.z - M.defs[3].z) < 1, JSON.stringify(mk && [mk.x, mk.z]));
// while wanted or in a car: no
M.again = { d: M.defs[0], t: 9 }; P.crime('mission', p.renderPos, 2); X.retry(); ok('not while wanted', !M.active); P.clear(); P.reset(); const c = g.vehicles.spawn('sedan', p.renderPos.x + 3, 0.2, p.renderPos.z, 0, {}); await run(0.5); p.enterCar(c); await run(3); X.retry(); await run(1); ok('also from a car that stands: he gets out and starts', !!M.active && p.state === 'foot', p.state); if (M.active) { X.giveUp ? X.giveUp() : M.cleanup(true); await run(1); }
// side job
let r0, t0; P.clear(); P.reset(); await run(0.5); HWX.jobs.start('truck'); await run(1); [r0, t0] = await first(); ok('truck: give up is offered', /Give up/.test(t0), t0); R.click(r0); await run(0.6); ok('truck: over', !X.act && X.again && X.again.id === 'truck'); P.clear(); P.reset(); await run(1); [r0, t0] = await first(); ok('truck: try again is offered', /Try again/.test(t0), t0); R.click(r0); await run(0.6); ok('truck: runs again', X.act && X.act.def.id === 'truck'); if (X.act) X.quit();
out.push('races: ' + X.acts.map((q) => q.id).join(' ') + ', by phone: ' + X.calls.map((q) => q.id).join(' '));
return out.join('\n');
