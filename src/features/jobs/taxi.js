// Taxi from Hell: one passenger with a character and a wish, in the back of his car. Everybody pays by how he drives, and no two want the same.
// A passenger is { id, name, model | fem, wait, ask, where, start(A), tick(A, dt, v), end(A) }; A.tip 0..2 goes up and down, the words follow.
import { HWX, J, g, at, far, rnd, hyp, say, order, goal, stage, law, win, fail, bar, fate, draw, lane, kerb, street, car, okCar, chase, kmh, myCar, V, clamp, boom, dropDriver, clearRoad } from './kit.js';
import { Mate } from './people.js';

const spot = (min, max, o) => lane(min, max, { outer: 1, room: 7, ...o }) || lane(min * 0.6, max * 1.8, { outer: 1, room: 5 });
const beside = (q, w = 2.9) => { const c = kerb(q.l); return { x: q.x + c.x * w, z: q.z + c.z * w }; };
const mood = (A, d) => { A.tip = clamp(A.tip + d, 0, 2); };
const quip = (A, key, list, now = true, gap = 5) => { if (A.clock - (A.q || -9) < gap) return; A.q = A.clock; say(A, A.man.name, draw('taxi' + key, list), now); };
const drift = (v) => { const f = v.forward(), w = v.velocity(), s = Math.hypot(w.x, w.z); return s < 9 ? 0 : Math.acos(clamp((w.x * f.x + w.z * f.z) / s, -1, 1)); };
const crash = (A, v) => { const h = A.hp - v.health; A.hp = v.health; return h > 25 ? h : 0; };

const FARES = [
  { id: 'star', name: 'Vivienne Lark', model: 'Female_Party_01', wait: 'a film star', ask: '"Drive, darling. Photographers. They eat people."', min: 480, max: 900,
    start(A) { A.pap = []; A.papT = 7; A.flash = 0; },
    tick(A, dt, v) {
      if ((A.papT -= dt) <= 0 && A.pap.length < 2) { A.papT = A.pap.length ? 99 : 24; const f = v.forward(), n = lane(45, 110, { ahead: -2, hide: 1, room: 6, way: f }) || lane(60, 150, { hide: 1, room: 6 }); if (n) { const R = car(A, A.pap.length ? 'suv' : 'hatch', n, { paint: '#2b2d33', hp: 700 }); R.t = 0; A.pap.push(R); say(A, 'Vivienne Lark', A.pap.length > 1 ? '"Another one! With a long lens!"' : '"There! Behind us! The grey one! Lose him!"', true); } }
      let on = 0; for (const R of A.pap) { if (!okCar(R.v)) { if (!R.told) { R.told = 1; mood(A, 0.35); say(A, 'Vivienne Lark', '"HA! Print THAT on page one!"', true); if (HWX.rush && HWX.rush.style) HWX.rush.style(80, 'Paparazzo down'); dropDriver(R); } continue; } if (R.off) { continue; } const q = v.group.position, d = far(R.v.group.position); chase(R, { x: q.x, z: q.z, vel: v.velocity() }, dt, 30, 0.2); if (d < 14) { on = 1; if ((R.t -= dt) <= 0) { R.t = 0.7 + rnd(); g().fx.flash(R.v.group.position.clone().setY(1.6), 0xffffff, 60, 0.12, 24); g().audio.play('menu', { vol: 0.8 }); A.flash++; mood(A, -0.045); } } if (d > 130 && R.seen) { R.off = 1; mood(A, 0.3); say(A, 'Vivienne Lark', '"Gone! You are wasted on this car, darling."', true); } if (d < 60) R.seen = 1; }
      order(A, on ? 'Shake the <b>photographers</b> off, or ram them' : `<b>${A.placeName}</b>${A.flash ? ` · ${A.flash} photos taken` : ''}`); },
    bye: (A) => (A.flash > 14 ? '"I shall be on every cover. With my mouth open."' : A.flash ? '"Hardly any photos. You are a miracle."' : '"Not one picture! Marry me. No? Then money."') },
  { id: 'groom', name: 'Milo', model: 'Business_Male_06', wait: 'a man in a wedding suit', ask: '"My wedding! It starts in two minutes! GO!"', min: 620, max: 980,
    start(A) { A.limit = A.D0 / 13 + 26; A.ringAt = rnd() < 0.6 ? 0.25 + rnd() * 0.2 : 9; A.cold = !A.ringAt || rnd() < 0.35; },
    tick(A, dt, v) {
      A.limit -= dt; g().hud.timer(A.limit); const k = 1 - far(A.target) / A.D0; if (!A.ring && k > A.ringAt) { A.ring = 1; const n = spot(70, 190); if (n) { A.back = A.target; goal(A, n); A.limit += far(n) / 9 + 14; say(A, 'Milo', `"The RING! It is at my mother's, on ${street(n)}! Quick!"`, true); } }
      if (A.back && far(A.target) < 13 && Math.abs(v.speed) < 5) { goal(A, A.back); A.back = null; g().audio.play('pickup', {}); say(A, 'Milo', '"She threw it. She also threw a sandwich. GO!"', true); }
      if (A.limit <= 0 && !A.late) { A.late = 1; mood(A, -0.9); say(A, 'Milo', '"She is saying yes to my brother right now. RIGHT now."', true); } if (kmh(v) > 120) quip(A, 'gfast', ['"Yes! YES! She likes brave men!"', '"I cannot feel my legs! Do not stop!"'], true, 14); order(A, A.back ? 'Fetch the <b>ring</b>' : `To the <b>wedding</b>, ${A.placeName}`); },
    end(A) { g().hud.timer(null); const c = A.target; A.guests = [0, 1, 2, 3].map((i) => { const m = new Mate(A, { name: 'Guest', fem: i % 2 === 0, x: c.x + kx(A) * 4.2 + kz(A) * (i - 1.5) * 1.3, z: c.z + kz(A) * 4.2 + kx(A) * (i - 1.5) * 1.3 }); m.stand(at()); m.gesture('m_cheer_02'); return m; }); for (let i = 0; i < 40; i++) g().fx.smoke.emit(V(c.x + (rnd() - 0.5) * 6, 3 + rnd() * 2, c.z + (rnd() - 0.5) * 6), V((rnd() - 0.5) * 2, 1, (rnd() - 0.5) * 2), 2.5 + rnd(), 0.05, 0, [1, 1, 1, 1], [1, 0.9, 0.95, 0], 0.6, 1.2); },
    bye: (A) => (A.late ? '"Well. The buffet is still open."' : A.cold ? '"On second thoughts... no. Fine. YES. I am going in!"' : '"You are my best man now! Sorry, Greg!"') },
  { id: 'robber', name: 'A quiet man', model: 'Male_Adult_06', wait: 'a quiet man', ask: '"Just one stop on the way. Keep the engine running."', min: 420, max: 800,
    start(A) { const n = spot(110, 260, { ahead: 0.8 }); if (n) { A.back = A.target; goal(A, n); } },
    tick(A, dt, v) {
      if (A.back && A.sub !== 'in' && A.sub !== 'run') { order(A, `He needs a minute on <b>${street(A.target)}</b>. Stop there`); if (far(A.target) < 12 && Math.abs(v.speed) < 2) { A.sub = 'in'; A.subT = 0; A.man.out(); const p = A.man.pos, s = V(-1, 0, 0).applyQuaternion(v.group.quaternion); A.man.go(p.x + s.x * 7, p.z + s.z * 7, 1.6, (m) => m.stand(at())); say(A, 'A quiet man', '"Back in a second."', true); } return; }
      if (A.sub === 'in') { order(A, 'Wait for him. Engine on'); A.subT += dt; if (A.subT > 6 && !A.bang) { A.bang = 1; const q = A.man.pos; g().audio.play('gun_shotgun', { pos: q }); g().audio.play('scream_f', { pos: q }); g().audio.play('warn', { vol: 0.8 }); } if (A.subT > 7.2) { A.sub = 'run'; A.man.name = 'A loud man'; A.man.into(v, A.place); say(A, 'A loud man', '"DRIVE! DRIVE DRIVE DRIVE!"', true); law(3); } if (far(A.man.pos) > 60) fail(A, 'You left him in the shop.'); return; }
      if (A.sub === 'run') { if (A.man.at !== 'seat') return void order(A, 'Let him in!'); A.sub = 'gone'; goal(A, A.back); A.stay = 0; A.back = null; mood(A, 0.5); }
      const W = g().police.wanted; order(A, W ? 'Lose the police. He is not smiling' : `Now to <b>${A.placeName}</b>`); if (W) quip(A, 'rob', ['"I said ONE stop. You are doing great, by the way."', '"Do you take a card? I have forty of them now."', '"They got my good side on camera. I think."'], false, 13); },
    law: 1, bye: () => '"You saw nothing. Here is half of nothing."', bonus: 2600 },
  { id: 'granny', name: 'Grandma Ida, 84', model: 'Female_Adult_08', wait: 'an old lady', ask: '"I have buried three husbands. SCARE me."', min: 700, max: 1100,
    start(A) { A.fear = 0.15; A.best = 0; A.nap = 0; A.air = 0; },
    tick(A, dt, v) {
      const s = kmh(v), d = drift(v), up = v.group.position.y - 0.4 > (v.T.clear || 0.2) + 0.7; let k = s > 95 ? (s - 95) / 900 : -0.025; if (d > 0.35) k += 0.08; if (up && s > 40) { k += 0.25; quip(A, 'gair', ['"WHEEEE! Wheels are for cowards!"'], true, 9); } const c = crash(A, v); if (c) { k = 0; A.fear += Math.min(0.12, c / 900); quip(A, 'gcrash', ['"HA! Hit another one!"', '"My hip! My good hip! AGAIN!"', '"Harold drove like that. Once."']); }
      if (near(A, v)) { A.fear += 0.045; quip(A, 'gnear', ['"I could smell his breakfast!"', '"Closer! CLOSER!"', '"That mirror was optional anyway."'], true, 6); if (HWX.rush && HWX.rush.style && rnd() < 0.3) HWX.rush.style(20, 'For Ida'); }
      A.fear = clamp(A.fear + k * dt, 0, 1); bar(A.fear, A.fear > 0.7 ? '#ff5a3a' : '#ffcf4a'); A.best = Math.max(A.best, A.fear); if (d > 0.35) quip(A, 'gdrift', ['"Sideways! Like my second wedding!"', '"This is how I lost my licence!"'], true, 10); if (A.fear < 0.05) { if ((A.nap += dt) > 9) { A.nap = 0; quip(A, 'gnap', ['"Zzz... wake me when something happens."', '"My bus driver is wilder than you."', '"I am knitting. That is how scared I am."'], true, 6); mood(A, -0.15); } }
      if (A.fear >= 1 && !A.done) { A.done = 1; mood(A, 1); say(A, 'Grandma Ida', '"STOP! No, don\'t! Oh, my heart! MARVELLOUS!"', true); if (HWX.rush && HWX.rush.style) HWX.rush.style(150, 'Grandma screamed'); } order(A, A.done ? `She is happy. Now <b>${A.placeName}</b>` : `Scare her: speed, drifts, near misses, jumps`); },
    enough: (A) => A.done, bye: (A) => (A.done ? '"Same time tomorrow? If I live."' : '"I have had worse frights in the bath."') },
  { id: 'exam', name: 'Mr. Pringle, examiner', model: 'Male_Adult_08', wait: 'a man with a clipboard', ask: '"Your driving test. Fifty at most. I write everything down."', min: 420, max: 700,
    start(A) { A.err = 0; A.turnAt = 24 + rnd() * 8; },
    tick(A, dt, v) {
      const s = kmh(v), c = crash(A, v); if (A.sub !== 'hunt') {
        if (s > 56 && (A.over = (A.over || 0) + dt) > 1.2) { A.over = -3; A.err++; mood(A, -0.12); quip(A, 'exfast', ['"Fifty. Not two hundred and fifty."', '"I am writing. I am writing A LOT."'], true, 3); } if (c) { A.err++; mood(A, -0.15); quip(A, 'excrash', ['"That was a car. It had right of way."', '"Interesting. Mirrors are for looking, not removing."'], true, 3); } if (v.handbrake && s > 30) quip(A, 'exhand', ['"We call that a CRIME, not a corner."']);
        order(A, `Drive nicely: under <b>50</b> · mistakes <b>${A.err}</b>`); if (A.stT > A.turnAt) { const n = lane(38, 90, { ahead: 2, room: 6 }) || lane(40, 150, {}); if (!n) { A.turnAt += 5; return; } A.sub = 'hunt'; A.prey = car(A, 'coupe', n, { paint: '#d7b12f', hp: 900 }); A.preyT = 0; goal(A, null); say(A, 'Mr. Pringle', '"Wait. The yellow car. That is my wife\'s NEW BOYFRIEND."', true); say(A, 'Mr. Pringle', '"Forget the test. RAM HIM."'); } return; }
      const R = A.prey; A.preyT += dt; const q = R.v.group.position; if (okCar(R.v) && R.v.health > 430) { roam2(R, dt, A.preyT < 3 ? 11 : 24); A.target = { x: q.x, y: q.y, z: q.z }; order(A, 'Ram the <b>yellow car</b>!'); bar(clamp((R.v.health - 430) / 470, 0, 1), '#d7b12f'); if (c) quip(A, 'exram', ['"AGAIN! For the garden furniture!"', '"Full marks! FULL MARKS!"', '"That was for Tuesday, Kevin!"'], true, 3); if (far(q) > 260 || A.preyT > 80) { A.sub = 'end'; mood(A, -0.4); this.finish(A, '"He got away. So did my marriage."'); } return; }
      if (!A.beat) { A.beat = 1; stop2(R); mood(A, 1); if (HWX.rush && HWX.rush.style) HWX.rush.style(120, 'Justice for Pringle'); this.finish(A, '"KEVIN! ...You pass. With distinction."'); } },
    finish(A, l) { bar(null); say(A, 'Mr. Pringle', l, true); A.early = 1; }, bye: () => '"Do not tell the ministry."', bonus: 900 },
  { id: 'spy', name: 'Agent Nobody', model: 'Male_Adult_11', wait: 'a man behind a newspaper', ask: '"Follow the red car. Not too close. I am not here."', min: 0, max: 0,
    start(A) { const n = lane(35, 90, { ahead: 2, room: 6 }) || lane(40, 160, {}); if (!n) { A.early = 1; return; } A.prey = car(A, 'coupe', n, { paint: '#b0141c', hp: 3000 }); A.watch = 0; A.lost = 0; A.see = 0; goal(A, null); },
    tick(A, dt, v) {
      const R = A.prey; if (!R) return; const q = R.v.group.position, d = far(q); A.target = { x: q.x, y: q.y, z: q.z }; if (!okCar(R.v)) return fail(A, 'You were told to FOLLOW it.');
      if (A.sub !== 'run') { roam2(R, dt, 15); const close = d < 16, gone = d > 105; if (close) { A.see += dt; quip(A, 'spclose', ['"Too close! I can read his tie!"', '"Back off! He looked in the mirror!"']); } else A.see = Math.max(0, A.see - dt * 0.4); if (gone) { A.lost += dt; quip(A, 'spfar', ['"We are losing him. So is my career."', '"Where? WHERE?"']); } else { A.lost = 0; A.watch += dt; } bar(1 - A.see / 7, '#6fb7e8'); order(A, `Follow the <b>red car</b>: 20 to 100 m · <b>${Math.max(0, Math.ceil(34 - A.watch))}</b> s`); if (A.lost > 12) return fail(A, 'The red car is gone.'); if (A.see > 7 || A.watch > 34) { A.sub = 'run'; A.runT = 0; bar(null); say(A, 'Agent Nobody', A.see > 7 ? '"He saw us! Stop him! STOP HIM!"' : '"He threw a bag into the canal! That is enough. STOP HIM!"', true); if (A.see <= 7) mood(A, 0.5); R.v.health = 1100; } return; }
      A.runT += dt; roam2(R, dt, 28, at()); order(A, 'Stop the <b>red car</b>'); bar(clamp((R.v.health - 420) / 680, 0, 1), '#b0141c'); if (R.v.health < 420) { stop2(R); boom({ x: q.x, y: q.y + 0.8, z: q.z }, 0.4, R.v); mood(A, 0.6); A.early = 1; say(A, 'Agent Nobody', '"Got him. You never saw me. Who said that?"', true); } else if (d > 300 || A.runT > 90) { A.early = 1; mood(A, -0.5); say(A, 'Agent Nobody', '"He is over the border by now."', true); } },
    bye: () => '"This taxi does not exist."', bonus: 900 },
];
const roam2 = (R, dt, sp, from) => ROAM(R, dt, sp, from), stop2 = (R) => { dropDriver(R); STOP(R); };
import { roam as ROAM, stop as STOP } from './kit.js';
const kx = (A) => (A.kb ? A.kb.x : 1), kz = (A) => (A.kb ? A.kb.z : 0);
// another car passed at speed within a hand's breadth
function near(A, v) { if (Math.abs(v.speed) < 17) return false; const q = v.group.position; for (const c of g().traffic.cars) { const o = c.v.group.position, d = hyp(o.x - q.x, o.z - q.z); if (d < 3.6 && c.v !== A.nearV) { A.nearV = c.v; return true; } } return false; }

J.add({
  id: 'taxi', name: 'Taxi from Hell', ic: 'T', col: '#e0a020', need: 'car', seats: 1, lend: 'taxi', from: 'Rosa, Starline Cabs', yes: 'Send them',
  line: 'A film star, a groom, a grandma who wants to be scared: who gets in?',
  calls: ['"My driver ran away. Crying. Take one fare for me?"', '"You have a car and no fear. I have a customer nobody wants."', '"One fare. Good money. Do not ask why it is good money."'],
  sorry: ['"One star. ONE. Another go?"', '"She wrote a letter about you. Again?"', '"I had to buy him flowers. Again?"'],
  more: ['"The next one waves already. He looks worse. Take him?"', '"They ask for you by name now. Another fare?"', '"I have one more. He brought a goat. Interested?"'],
  w: (c) => (c.at === 'car' ? 1.5 : 0.5),
  start(A) {
    A.f = fate('taxi', 'fare', FARES); A.tip = 1; const n = spot(70, 200, { ahead: 1.4 }); if (!n) return fail(A, 'Nobody is waiting here.'); A.stopAt = n; A.kb = kerb(n.l); const b = beside(n, 3.4); goal(A, n, 'cp', 0.5); clearRoad(n.x, n.z, 9);
    A.man = new Mate(A, { name: A.f.name, model: A.f.model, fem: /Female/.test(A.f.model), x: b.x, z: b.z, yaw: Math.atan2(-A.kb.x, -A.kb.z), hp: 200, dead: () => { A.lostMan = 1; } }); if (A.man.dead) return fail(A, 'Nobody is waiting here.'); A.man.stand(n); A.man.gesture(A.man.c.g === 'f' ? 'f_idle_waiting_02' : 'm_waiting_walk');
    stage(A, 'fetch'); say(A, 'Rosa', `"${A.f.wait[0].toUpperCase() + A.f.wait.slice(1)}, on ${street(n)}. Good luck."`);
  },
  update(A, dt) {
    const v = myCar(), f = A.f; if (A.lostMan) return fail(A, 'The passenger is dead. No tip.');
    if (A.st === 'fetch') { const d = far(A.stopAt); order(A, v ? `Pick up <b>${f.wait}</b>` : 'Get in the <b>car</b>'); if (d > 420 || A.stT > 110) return fail(A, 'Somebody else took the fare.'); if (d < 26) A.man.stand(at()); if (d < 11 && v && Math.abs(v.speed) < 2.2 && !v.turret && J.seats(v)) { A.car = v; A.hp = v.health; A.place = J.seats(v) > 1 ? 3 : 1; A.man.into(v, A.place); goal(A, null); stage(A, 'in'); } return; }
    if (A.st === 'in') { order(A, 'Wait'); if (A.man.at === 'seat') { stage(A, 'ride'); if (f.max) { const n = spot(f.min, f.max, { ahead: 0.5 }) || spot(250, 1300); goal(A, n); A.kb = kerb(n.l); A.placeName = street(n); A.D0 = far(n); } say(A, f.name, f.ask, true); f.start(A); } else if (v !== A.car || far(A.man.pos) > 40) { if (A.stT > 5) return fail(A, 'You drove off without the passenger.'); } return; }
    if (!okCar(A.car)) return fail(A, 'The car is done. So is the tip.'); if (v !== A.car) { if (A.sub === 'in' || A.sub === 'run') { f.tick(A, dt, A.car); return; } order(A, 'Get back in the <b>car</b>'); if ((A.away = (A.away || 0) + dt) > 12) fail(A, 'You left the passenger behind.'); return; } A.away = 0;
    if (A.st === 'ride') { f.tick(A, dt, v); if (HWX.mis.act !== A) return; if (A.early) { if ((A.wait = (A.wait || 0) + dt) > 2.4 && (Math.abs(v.speed) < 3 || A.wait > 12)) this.drop(A, v); else order(A, 'Stop and let him out'); return; }
      if (A.target && !A.back && far(A.target) < 10 && Math.abs(v.speed) < 2.5 && f.max) { if (g().police.wanted && f.law) return; if (f.enough && !f.enough(A) && !A.nope) { A.nope = 1; quip(A, 'nope', ['"Already? I am not scared yet! ...Fine."']); } this.drop(A, v); } }
    if (A.st === 'bye' && A.stT > 2.6) { const pay = 900 + (A.D0 || 700) * 1.4 + (f.bonus || 0), tip = A.tip, cash = Math.round(pay * (0.35 + tip * 0.75)), stars = clamp(Math.round(1 + tip * 2), 1, 5); win(A, '★'.repeat(stars) + '☆'.repeat(5 - stars), cash, 3 + stars, stars > 4 ? 'Best driver in town.' : stars < 3 ? 'She calls you a cab.' : 'Tip included.', stars * 25); }
  },
  drop(A) { stage(A, 'bye'); bar(null); A.kb ||= { x: 1, z: 0 }; if (A.f.end) A.f.end(A); goal(A, null); say(A, A.f.name, A.f.bye(A), true); order(A, ''); if (A.man.at === 'seat') { A.man.out(); const q = A.man.pos, c = at(); A.man.go(q.x + (q.x - c.x) * 4, q.z + (q.z - c.z) * 4, 1.5); } },
  end(A) { g().hud.timer(null); },
});
