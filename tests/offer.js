// Somebody calls (features/offer.js), and events that other modules add to the street director (HWX.life.add).
const out = [], ok = (n, c, x = '') => out.push(`${c ? 'ok' : 'FAIL'}   ${n}  ${x}`), L = HWX.life; await run(16);
let yes = 0, no = ''; const ask = (o) => HWX.offer({ id: 't', from: 'Test', line: 'Are you there?', yes: 'Answer', now: 1, go: () => yes++, pass: (w) => { no = w; }, ...o });
ok('a call comes through', ask({ sec: 4 })); await run(0.5); ok('the sign says so', /Answer/.test(g.hud.pr.innerHTML) && g.hud.pr.on, g.hud.pr.textContent); key('y', 1); await run(0.1); key('y', 0); ok('Y takes it', yes === 1 && !HWX.offer.now);
ok('nobody answers', ask({ sec: 2 })); await run(3); ok('then it ends by itself', no === 'no' && !HWX.offer.now, no); ask({ ok: () => false }); await run(0.4); ok('a call that makes no sense any more ends', no === 'gone', no);
L.end(); if (HWX.hints) HWX.hints.goalAt = null; let began = 0, done = 0; L.add('testair', { at: 'air', w: () => 1e6, begin: async () => null }); L.add('testfoot', { w: () => 1e6, begin: async () => { began++; const p = L.kit.ppos(); return L.kit.newEv('testfoot', 'Test', p.x, p.z, { max: 3 }); }, tick() {}, clean() { done++; } });
L.dir.next = 0; for (let i = 0; i < 40 && !began; i++) await run(0.5); ok('an added event comes by itself, one for the air does not come on foot', began === 1 && L.last?.kind !== 'testair'); await run(4); ok('it ends after its time', done === 1 && !L.ev); ok('no errors in the events', !L.err, L.errMsg);
return out.join('\n');
