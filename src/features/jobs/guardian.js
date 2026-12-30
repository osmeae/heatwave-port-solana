// Guardian Angel: he lies on a roof with a rifle, a witness walks through the street below, and somebody in the crowd wants her dead. Nobody wears a red arrow: the voice in his ear
// says what the killer looks like, and he has to find them. The last one walks right beside her the whole time.
import { HWX, J, g, P, at, rnd, hyp, say, order, stage, quiet, win, fail, bar, fate, draw, lane, kerb, street, car, okCar, stop, chase, dropDriver, V, S, clamp, ray, THREE } from './kit.js';
import { Mate } from './people.js';

const WHO = 'Agent Sato';
const KILL = [{ id: 'builder', m: 'Construction_Male_02', w: '"The builder. Orange vest. There is no building site here."', a: 'the builder' }, { id: 'suit', m: 'Business_Male_06', w: '"The man in the suit. He has looked at his watch nine times."', a: 'the man in the suit' }, { id: 'parcel', m: 'Delivery_Male_01', w: '"The parcel man. That parcel is ticking the wrong way."', a: 'the parcel man' }, { id: 'jogger', m: 'Sports_Male_01', w: '"The jogger. He is not sweating. Nobody jogs like that."', a: 'the jogger' }];
const WRONG = ['"That was the BAKER!"', '"That was a tourist! From Ohio! He had a hat!"', '"No! That one was only ugly!"'], GOOD = ['"Clean. Next."', '"He will not finish his coffee."', '"I saw his soul leave. It was in a hurry."'];

J.add({
  id: 'guardian', name: 'Guardian Angel', ic: '+', col: '#2f8f8a', need: 'foot', from: WHO, yes: 'I watch over her',
  line: 'You on a roof, a witness below, killers in the crowd. Find them in time',
  calls: ['"A witness walks to court in one minute. There is a roof. Bring your eyes."', '"I need an angel with a rifle. Are you busy?"', '"She insists on walking. Four people want her dead. Help me."'],
  sorry: ['"Court is closed today. Another go?"', '"I look good in black, but still. Again?"'],
  w: (c) => (c.at === 'foot' ? 1.5 : 0.5),
  start(A) {
    A.set = KILL.slice().sort(() => rnd() - 0.5).slice(0, 2); A.last = fate('guardian', 'end', [{ id: 'bodyguard' }, { id: 'van' }]).id; for (const k of [...A.set.map((e) => e.m), 'Business_Female_01']) if (!g().lib.templates.get(k)) g().lib.template(k).catch(() => {});
    const w = place(); if (!w) return fail(A, 'No good roof here.'); A.w = w; A.home = { x: at().x, z: at().z }; const p = P(), pc = w.perch; quiet(true);
    if (HWX.curtain) HWX.curtain.take(); p.teleport(V(pc.x, pc.y, pc.z), pc.yaw); g().cam.yaw = pc.yaw; g().cam.pitch = 0.1; A.up = 1; const own = p.hwOwn && p.hwOwn.has('sniper'); S().giveGun('sniper', own ? 10 : 15); try { HWX.arsenal.equip(p, 'sniper'); } catch { /* he keeps what he has */ }
    stage(A, 'wait'); say(A, WHO, `"Good roof. She comes out down there, on ${street(w.a)}. Green scarf. Do not shoot her."`);
  },
  update(A, dt) {
    const p = P(), W = A.w; if (p.renderPos.y < W.perch.y - 4 && A.st !== 'over') return fail(A, 'You left the roof.'); const aim = g().input.device === 'touch' ? '<b>AIM</b>' : '<b>right mouse</b>';
    if (A.st === 'wait') { order(A, `Look down through the scope (${aim})`); if (A.stT > 3.5 && (A.set.every((k) => g().lib.templates.get(k.m)) || A.stT > 9)) this.go(A); return; }
    const e = A.lady.ped; if (A.lady.dead || !e) return fail(A, 'The witness is dead.'); bar(clamp(e.health / A.hp, 0, 1), e.health > A.hp * 0.5 ? '#7ac27a' : '#ff5a3a'); A.target = { x: e.pos.x, y: e.pos.y, z: e.pos.z };
    for (const k of A.k) this.killer(A, k, dt); const left = A.k.filter((k) => !k.done).length; order(A, A.hint ? `Find <b>${A.hint}</b> before he reaches her` : 'Watch her. They will come');
    const way = 1 - hyp(e.pos.x - W.b.x, e.pos.z - W.b.z) / W.len; if (A.next < 4 && way > [0.1, 0.38, 0.62, 0.84][A.next] && !left) this.wave(A, A.next++); if (way > 0.97 && !left && A.next >= 4) { stage(A, 'over'); say(A, WHO, A.wrong ? '"She lives. The baker sends his regards."' : '"She is in. Not one innocent. You ARE an angel."', true); win(A, 'GUARDIAN ANGEL', Math.max(1500, 5200 - 900 * (A.wrong || 0)), 13, A.wrong ? `${A.wrong} mistakes.` : 'Not one mistake.', 200); }
  },
  go(A) {
    const W = A.w; stage(A, 'walk'); A.k = []; A.next = 0; A.hp = 75; const y = Math.atan2(W.b.x - W.a.x, W.b.z - W.a.z); A.lady = new Mate(A, { name: 'Witness', model: 'Business_Female_01', fem: 1, x: W.a.x, z: W.a.z, yaw: y, hp: 75 }); if (A.lady.dead) return fail(A, 'She did not come.'); scarf(A, A.lady.c);
    A.lady.brain = (m, e, dt) => { const danger = A.k.some((k) => k.gun && !k.done); e.want = danger ? 0 : 1.35; if (danger) { e.speed *= 1 - Math.min(1, dt * 6); if (!m.duck) { m.duck = 1; g().audio.play('scream_f', { pos: e.pos }); } } else { m.duck = 0; S().moveTo(e, dt, W.b.x, W.b.z, 1.35, true); } }; if (A.last === 'bodyguard') { A.guard = new Mate(A, { name: 'Bodyguard', model: 'Male_Adult_11', x: W.a.x - W.n.x * 1.1, z: W.a.z - W.n.z * 1.1, yaw: y, hp: 100 }); A.guard.brain = (m, e, dt) => { const l = A.lady.ped; if (l) S().moveTo(e, dt, l.pos.x + W.n.x * 1.1, l.pos.z + W.n.z * 1.1, 1.6, true); }; A.guard.o.dead = () => { if (!A.turned) this.oops(A); }; } say(A, WHO, A.guard ? '"There she is. And that is her bodyguard, he is with us."' : '"There she is. Alone. She insisted."', true);
  },
  wave(A, n) {
    const W = A.w, l = A.lady.ped.pos, f = W.f; if (n < 2) { const k = A.set[n % A.set.length], s = rnd() < 0.5 ? 1 : -1, d = 24 + rnd() * 8; this.add(A, k.m, l.x + f.x * d + W.n.x * (s > 0 ? 0 : 0.4), l.z + f.z * d + W.n.z * (s > 0 ? 0 : 0.4), k.a, 1.5); say(A, WHO, k.w, true); return; }
    if (n === 2) { say(A, WHO, '"Car! Two men! That is not a taxi!"', true); A.hint = 'the two from the car'; const q = { x: l.x + f.x * 34 + W.n.x * 4.4, z: l.z + f.z * 34 + W.n.z * 4.4, yaw: Math.atan2(-f.x, -f.z) }; g().missions.clearAt(q.x, q.z, 3.6); const c = car(A, 'sedan', { x: q.x + f.x * 30, z: q.z + f.z * 30, yaw: q.yaw }, { paint: '#101114' }); c.D.flee = 1; A.van = { c, q, t: 0 }; A.k.push({ car: 1, t: 0 }); return; }
    if (A.guard && !A.guard.dead) { A.turned = 1; this.turn(A); } else this.add(A, A.set[0].m, l.x + f.x * 26, l.z + f.z * 26, 'the last one: ' + A.set[0].a, 2.4), say(A, WHO, '"One more! He is running! He is RUNNING!"', true);
  },
  turn(A) { A.hint = 'HER BODYGUARD'; say(A, WHO, '"Wait. The bodyguard. The BODYGUARD has a gun! SHOOT HIM!"', true); const m = A.guard; A.k.push({ m, near: 99, wait: 3.4, t: 0, own: 1 }); },
  add(A, model, x, z, hint, sp) { const m = new Mate(A, { name: 'Killer', model, x, z, hp: 70, side: 'ally' }); if (m.dead) return; m.ped.o.secret = 1; A.hint = hint; A.k.push({ m, sp, t: 0, near: 9 }); },
  // walks up to her like anybody else; close enough he draws, and three seconds later he shoots
  killer(A, k, dt) {
    if (k.done) return; k.t += dt; if (k.car) { const v = A.van, c = v.c; v.t += dt; if (!k.out) { const d = hyp(c.v.group.position.x - v.q.x, c.v.group.position.z - v.q.z); if (okCar(c.v) && d > 6 && v.t < 9) return void chase(c, v.q, dt, 13, 0); stop(c); k.out = 1; for (const s of [1, -1]) { const w = c.v.doorWorld(s); c.v.door(s, 1.5); this.add(A, 'Male_Adult_0' + (s > 0 ? 1 : 6), w.x, w.z, 'the two from the car', 3.6); } dropDriver(c); k.done = 1; } return; }
    const m = k.m, l = A.lady.ped; if (m.dead || !m.ped) { k.done = 1; if (!k.own || A.turned) { say(A, WHO, draw('ggood', GOOD), true); if (HWX.rush && HWX.rush.style) HWX.rush.style(60, 'One shot'); } if (A.k.every((e) => e.done)) A.hint = ''; return; } if (!l) return; const e = m.ped, d = hyp(e.pos.x - l.pos.x, e.pos.z - l.pos.z);
    if (!k.gun) { if (!k.own) m.brain = (q, x, h) => S().moveTo(x, h, l.pos.x, l.pos.z, k.sp, true); if (d < (k.own ? 99 : k.near) && k.t > (k.own ? 1.2 : 0.5)) { k.gun = 1; k.t = 0; m.brain = null; m.mode = 'fight'; m.foe = { pos: l.pos }; e.fireT = k.own ? 3.4 : 2.6; e.wpn = 'pistol'; e.o.secret = 0; e.hwSide = 'gang'; e.alert = true; e.o.showAll = 1; if (!k.own) say(A, WHO, '"GUN! He has a GUN!"', true); } }
  },
  shot(A, a, b, what) { if (what !== 'ped' || !A.lady) return; let n = null, bd = 1.6; for (const e of g().peds.list) { const d = hyp(e.pos.x - b.x, e.pos.z - b.z) + Math.abs(e.pos.y + 1 - b.y) * 0.4; if (d < bd) { bd = d; n = e; } } if (!n) return; if (n === A.lady.ped) { A.lady.ped.health = 0; say(A, WHO, '"That was HER! THAT WAS HER!"', true); return fail(A, 'You shot the witness.'); } if (n.role === 'civ') this.oops(A); },
  oops(A) { A.wrong = (A.wrong || 0) + 1; say(A, WHO, draw('gwrong', WRONG), true); if (A.wrong >= 3) fail(A, 'Three innocents. She walked home by herself.'); },
  end(A) { quiet(false); const w = A.w; if (w && A.up) HWX.mis.exitPad = { top: { x: w.perch.x, y: w.perch.y, z: w.perch.z }, base: w.perch.base, t: 150 }; },
});
// a stretch of pavement that can be seen from a roof nearby
function place() {
  for (let i = 0; i < 9; i++) { const n = lane(30 + i * 8, 170 + i * 25, { outer: 1, len: 58, room: 0 }); if (!n) continue; const l = n.l, k = kerb(l), off = (t) => ({ x: l.ax + l.ux * t + k.x * 4.4, z: l.az + l.uz * t + k.z * 4.4 }), t0 = 7, t1 = Math.min(l.len - 7, t0 + 62), a = off(t0), b = off(t1), m = off((t0 + t1) / 2); if (g().physics.groundY(m.x, m.z, 3) > 0.6) continue; const pc = S().perchFor(m); if (!pc) continue; let seen = 0; for (let j = 0; j <= 6; j++) { const q = off(t0 + ((t1 - t0) * j) / 6); if (ray({ x: pc.x, y: pc.y, z: pc.z }, { x: q.x, y: 0.1, z: q.z }, 1.6)) seen++; } if (seen < 6) continue; const L = hyp(b.x - a.x, b.z - a.z); return { a, b, len: L, perch: pc, f: { x: (b.x - a.x) / L, z: (b.z - a.z) / L }, n: { x: -k.x, z: -k.z } }; }
  return null;
}
// the green scarf by which one knows her
let SC = null;
function scarf(A, c) {
  const b = c.bones.neck; if (!b) return; if (!SC) { const k = new (S().KB)(); for (let i = 0; i < 9; i++) { const t = (i / 9) * 6.283; k.at(Math.sin(t) * 0.078, 0, Math.cos(t) * 0.078, t); k.box(-0.034, -0.035, -0.02, 0.034, 0.035, 0.02, 0x12a055); } k.at(0.03, -0.12, 0.1, 0); k.box(-0.035, -0.1, -0.01, 0.035, 0.12, 0.012, 0x12a055); SC = k.geo(); }
  const m = new THREE.Mesh(SC, S().mat()), q = V(); g().engine.scene.add(m); A.drops.push(() => m.removeFromParent()); A.scarf = () => { b.getWorldPosition(q); m.position.copy(q).y += 0.03; m.rotation.y = c.heading; m.visible = c.root.visible !== false; };
}
HWX.tick.push(() => { const A = J.run; if (A && A.scarf && A.lady && A.lady.c) A.scarf(); });
