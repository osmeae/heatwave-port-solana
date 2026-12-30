// No Brakes: a bus full of pensioners rolls towards the sea and cannot stop. Get in front of it, let it push, and brake for both. What counts is how many metres of town are left.
import { J, g, at, far, rnd, hyp, say, order, stage, quiet, win, fail, bar, draw, lane, car, stop, dropDriver, V, L, clamp, myCar, kmh, beep } from './kit.js';
import { Mate } from './people.js';
import { SEA } from './bomb.js';

const DRV = 'Bus driver', FAR = ['"The pedal goes to the FLOOR! Nothing happens!"', '"I am steering with my KNEES! Do not ask!"', '"That was a red light! That was ALL of them!"', '"Somebody stop this thing! Somebody else!"'], TOUCH = ['"YES! Push back! PUSH BACK!"', '"It works! It works! It smells terrible but it WORKS!"', '"Do not let go now! Mrs. Baker is praying!"'], AHEAD = ['"You are in front! Now slow down, SLOWLY!"', '"Do not run away! BRAKE!"'];

J.add({
  id: 'bus', name: 'No Brakes', ic: 'B', col: '#3f7fb0', need: 'car', lend: 'suv', from: 'Bus driver, Line 9', yes: 'I stop you',
  line: 'A bus without brakes rolls to the sea. Stop it with your own car',
  calls: ['"Hello? I drive the number 9 bus. I have NO BRAKES. Hello?"', '"Do you have a strong bumper? Please say yes. PLEASE."'],
  sorry: ['"They all swam home. They are very angry. Another go?"', '"The fish have a bus now. Another go?"'],
  w: (c) => (c.at === 'car' ? 1.4 : 0.3), ready: () => (at().x < -780 ? 'The bus is on the other side of the water.' : ''),
  start(A) {
    const T = g().traffic, len = (r) => { let s = 0; for (let i = 1; i < r.length; i++) s += hyp(r[i].x - r[i - 1].x, r[i].z - r[i - 1].z); return s; }; let best = null, bs = 1e9;
    for (let i = 0; i < 8; i++) { const q = lane(40, 150, { ahead: 0.8, room: 14, len: 50, hide: i < 5 }); if (!q) continue; const a = T.nearestNode({ x: q.l.bx, z: q.l.bz }); for (const e of SEA) { const b = T.nearestNode({ x: e.gate < 0 ? -740 : 396, z: e.z }), r = a && b ? T.route(a, b) : null; if (!r || r.length < 3) continue; const l = len(r), s = Math.abs(l - 1150) + rnd() * 120 + (i > 4 ? 200 : 0); if (l > 760 && s < bs) { bs = s; best = { q, r, e }; } } }
    if (!best) return fail(A, 'The bus rolled the other way.'); const { q, r, e } = best, R = (A.bus = car(A, 'bus', q, { paint: '#e0a020', soft: 0, hp: 9000, driver: 'Male_Adult_08' })); A.e = e; R.D.pts = [[q.l.bx, q.l.bz], ...L().lanePts(r, true), [e.gate, e.z], [e.x + Math.sin(e.yaw) * 60, e.z]]; R.D.i = 0; R.D.flee = 1; R.D.aggr = 1; R.v.body.setLinvel({ x: Math.sin(q.yaw) * 11, y: 0, z: Math.cos(q.yaw) * 11 }, true); if (g().traffic.hwHz) g().traffic.hwHz.set(R.v, 600);
    A.total = this.leftOf(A); A.v0 = 14; A.lost = 0; A.chat = 6; stage(A, 'roll'); quiet(true); say(A, DRV, '"Yellow bus! Thirty old people! We are rolling to the SEA! Get in FRONT of us!"');
  },
  leftOf(A) { const D = A.bus.D, o = A.bus.v.group.position; let x = o.x, z = o.z, s = 0; for (let i = D.i; i < D.pts.length - 1; i++) { s += hyp(D.pts[i][0] - x, D.pts[i][1] - z); [x, z] = D.pts[i]; } return Math.max(0, s + Math.abs(A.e.x - A.e.gate)); },
  update(A, dt) {
    const R = A.bus, v = R.v, q = v.group.position, me = myCar(), G = g(); A.target = { x: q.x, y: q.y, z: q.z }; if (!G.vehicles.list.includes(v)) return fail(A, 'The bus is gone.'); if (A.st === 'out') return this.out(A, dt);
    const l = me ? v.group.worldToLocal(V().copy(me.group.position)) : null, gap = l ? l.z - v.T.L / 2 - me.T.L / 2 : 99, front = !!l && Math.abs(l.x) < 1.9 && gap > -1 && gap < 14, push = front && gap < 0.75 && Math.abs(Math.sin(me.yaw() - v.yaw())) < 0.75; if (v.hwW && v.hwW.s > 0.2) { G.audio.play('splash_big', { pos: q, vol: 1 }); say(A, DRV, '"Everybody out! Mrs. Baker first! She has a swimming medal!"', true); return fail(A, 'The bus is a boat now.'); }
    if (!me) { order(A, 'Get in a <b>car</b> and get in front of the bus'); } A.left = this.leftOf(A); A.v0 = Math.min(22, A.v0 + dt * 0.2); const end = R.D.i >= R.D.pts.length - 1;
    if (end) { v.steer = clamp((A.e.z - q.z) * Math.sin(A.e.yaw) * -0.05, -0.4, 0.4); v.throttle = push ? 0 : 0.5; v.brake = 0; } else L().drive(v, R.D, dt, A.v0); v.handbrake = false; v.brake = 0; if (R.D.revT > 0 && !end) { /* stuck behind something: it does have a reverse gear */ } else if (v.throttle < 0 && Math.abs(v.speed) > 5) v.throttle = Math.max(-0.35, v.throttle);
    // half way down it wakes up again: now the other pedal is stuck
    if ((!A.surged && A.hold > 1.5 && Math.abs(v.speed) < 6.5) || (A.surged === 1 && !(A.surge > 0) && A.hold > 8 && Math.abs(v.speed) < 3)) { A.surged = (A.surged || 0) + 1; A.surge = A.surged > 1 ? 5 : 6.5; say(A, DRV, A.surged > 1 ? '"Mrs. Baker! Take your stick OFF the gas pedal! MRS. BAKER!"' : '"The GAS! Now the GAS PEDAL is stuck! HOLD US!"', true); beep(1); } if (A.surge > 0) { A.surge -= dt; if (rnd() < dt * 20) G.fx.smoke.emit(v.worldPoint(0.8, 0.5, -v.T.L / 2), V(rnd() - 0.5, 1.4, rnd() - 0.5), 1.8, 0.5, 2, [0.08, 0.08, 0.08, 0.7], [0.2, 0.2, 0.2, 0], 0.8, -0.3); }
    if (push) { v.throttle = A.surge > 0 ? 1 : 0; A.hold = (A.hold || 0) + dt; const w = v.velocity(), s = Math.hypot(w.x, w.z), br = me.brake > 0 || me.handbrake || me.throttle < 0; if (br && s > 0.4) { const k = Math.max(0, 1 - (dt * 0.45) / s); v.body.setLinvel({ x: w.x * k, y: v.body.linvel().y, z: w.z * k }, true); if (rnd() < dt * 30) G.fx.tyreSmoke && G.fx.smoke.emit(me.worldPoint((rnd() < 0.5 ? -1 : 1) * 0.8, 0.2, me.T.wb / 2), V((rnd() - 0.5) * 2, 0.8, (rnd() - 0.5) * 2), 1.1, 0.4, 1.8, [0.85, 0.85, 0.87, 0.5], [0.9, 0.9, 0.92, 0], 1, -0.1); if (rnd() < dt * 8) G.fx.sparks(v.worldPoint((rnd() - 0.5) * 1.6, 0.6, v.T.L / 2), 4); } if (!A.t1) { A.t1 = 1; say(A, DRV, TOUCH[0], true); beep(0.5); } }
    if ((A.chat -= dt) <= 0) { A.chat = 7 + rnd() * 4; say(A, DRV, draw('bus' + (push ? 'touch' : front ? 'ahead' : 'far'), push ? TOUCH : front ? AHEAD : FAR), true); }
    const d = far(q); order(A, !me ? 'Get in a <b>car</b>' : push ? `<b>BRAKE!</b> ${kmh(v)} km/h · <b>${Math.round(A.left / 10) * 10} m</b> to the sea` : `Get <b>in front</b> of the bus · <b>${Math.round(A.left / 10) * 10} m</b> to the sea`); bar(clamp(A.left / A.total, 0, 1), A.left < 300 ? '#ff5a3a' : '#6fb7e8'); if (d > 420) return fail(A, 'You lost the bus. How?');
    A.slow = Math.abs(v.speed) < 0.9 && A.stT > 4 && !(A.surge > 0) ? (A.slow || 0) + dt : 0; if (A.slow > (A.hold > 0.4 ? 0.5 : 2.6)) { if (!A.hold) { A.v0 = 12; R.D.revT = 1; A.slow = 0; return; } stage(A, 'out'); stop(R); v.handbrake = true; bar(null); A.metres = Math.round(A.left); beep(1); G.hud.big('STOPPED', `${A.metres} m before the sea`, true, 2.6); say(A, DRV, '"We stopped. We STOPPED! I need new trousers!"', true); }
  },
  // thirty old people, five of whom one sees
  out(A) {
    const v = A.bus.v; stop(A.bus); order(A, 'They get out'); if (!A.folk) { dropDriver(A.bus); v.door(-1, 3); const f = v.forward(), q = v.group.position; A.folk = ['Female_Adult_08', 'Male_Adult_09', 'Female_Adult_02', 'Male_Adult_08'].map((model, i) => { const s = 2.1 + (i % 2) * 0.9, b = 2.6 - i * 1.1, m = new Mate(A, { name: 'Passenger', model, x: q.x + f.z * -s + f.x * b, z: q.z + f.x * s + f.z * b }); if (m.dead) return m; m.stand(at()); m.gesture(i % 2 ? 'm_cheer_02' : 'm_gestic_talk_excited_02'); return m; }); }
    if (A.stT > 2.2 && !A.ida) { A.ida = 1; say(A, 'Grandma Ida', '"Oh, what a pity. It was just getting GOOD."', true); } if (A.stT > 4.6) { const m = A.metres; win(A, m < 60 ? 'ONE METRE OF LUCK' : 'EVERYBODY ALIVE', 3600 + Math.min(2600, m * 3) + (m < 60 ? 2000 : 0), 14, `${m} m before the sea.`, m < 60 ? 300 : 180); }
  },
  end() { quiet(false); },
});
