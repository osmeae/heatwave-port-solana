// Steal to Order: a collector wants three cars, one a call. He only knows what somebody saw. Each is kept differently: parked with an alarm, driven by its owner, on the back of a lorry with guards.
// Undamaged pays best, and with the third one the collection is full: he gives one back, in gold.
import { HWX, J, g, P, at, far, rnd, hyp, say, order, goal, stage, law, win, fail, bar, fate, draw, lane, kerb, street, car, okCar, roam, stop, dropDriver, sees, V, S, L, gy, light, dark, beep, quiet } from './kit.js';
import { Mate } from './people.js';

const WHO = 'Silvio Vane, collector', CARS = [['ferrari', 'Flamenco GT', '#b0141c', 'red'], ['classic', 'Miramar', '#2f8f8a', 'turquoise'], ['coupe', 'Kestrel', '#e8b21c', 'yellow'], ['muscle', 'Brawler', '#e06a1c', 'orange'], ['ferrari', 'Flamenco GT', '#f0f0ea', 'white'], ['muscle', 'Brawler', '#5a2a8a', 'purple']];
const KEPT = [{ id: 'alarm' }, { id: 'driven' }, { id: 'date' }], LAST = [{ id: 'lorry' }, { id: 'guarded' }];
const SCR = ['"I heard that. I HEARD that. That was the paint."', '"Every scratch costs you three hundred. I count them."', '"My mother polishes better than you drive."', '"No no no no. Gently. GENTLY."'];
const no = () => (HWX.mis.sv.best.orderN || 0) % 3; // how many of the three he has

J.add({
  id: 'order', name: 'Steal to Order', ic: 'V', col: '#7a4ab0', need: '', from: WHO, yes: 'Find it',
  line: 'A collector wants three rare cars. Find them, take them, do not scratch them',
  calls: ['"I collect cars. Other people\'s. I have a photo for you."', '"There is a hole in my garage. Shall we fill it?"', '"Somebody owns a car that should be mine. Interested?"'],
  sorry: ['"I look at the empty space and I cry. Another go?"', '"You brought me a car-shaped potato. Again?"'],
  w: (c) => (c.at === 'foot' ? 1.4 : 0.9), best: () => `${HWX.mis.sv.best.orderN || 0} cars`,
  start(A) {
    A.i = no(); const [type, name, paint, col] = fate('order', 'car', CARS.map((c, i) => ({ id: i, c }))).c; Object.assign(A, { type, name, paint, col, how: fate('order', 'how', A.i === 2 ? LAST : KEPT).id }); if (type === 'classic' && g().vehicles.ready && !g().vehicles.ready(type)) A.type = 'coupe';
    const moving = A.how === 'driven' || A.how === 'lorry', q = moving ? lane(130, 330, { hide: 1, ahead: 0.8, room: 12, len: 45 }) || lane(90, 460, { room: 12 }) : lane(150, 380, { outer: 1, ahead: 0.7, room: 7, len: 40 }) || lane(90, 520, { outer: 1, room: 7 }); if (!q) return fail(A, 'Somebody else was faster.');
    A.q = q; stage(A, 'seek'); const seen = { x: q.x + (rnd() - 0.5) * 70, z: q.z + (rnd() - 0.5) * 70 }; A.seen = seen; A.target = null; light(A, q.x, q.z, 'blue', 0.01);
    if (A.how === 'lorry') this.lorry(A, q); else { const k = kerb(q.l), p = moving ? q : { x: q.x + k.x * 1.5, z: q.z + k.z * 1.5, yaw: q.yaw }; A.R = car(A, A.type, p, { paint, soft: 0, driver: moving ? 'Business_Male_06' : false }); if (!moving) { stop(A.R); A.R.v.parked = false; if (g().traffic.hwHz) g().traffic.hwHz.set(A.R.v, 600); } A.R.D.flee = 0; }
    A.v = A.R.v; if (A.how === 'guarded') A.men = [[2.6, 0.5], [-2.6, 1], [0, -4.4], [3.4, -3]].slice(0, 4).map(([x, z], i) => { const w = A.v.group.localToWorld(V(x, 0, z)); return S().person(w.x, w.z, { side: 'gang', mode: 'hide', wpn: ['pistol', 'smg', 'pistol', 'shotgun'][i], hp: 100, wake: 9, sight: 32, yaw: rnd() * 6 }); }).filter(Boolean);
    if (A.how === 'date') { const w = A.v.group.localToWorld(V(-3, 0, 0.6)); A.couple = [0, 1].map((i) => { const m = new Mate(A, { name: i ? 'Owner' : 'His date', fem: !i, x: w.x + i * 0.9, z: w.z + i * 0.3 }); return m; }); A.couple[0].stand(A.couple[1].pos); A.couple[1].stand(A.couple[0].pos); A.couple[1].gesture('m_gestic_talk_excited_02'); }
    const where = `<b>${street(q)}</b>`, a = /^[aeiou]/.test(col) ? 'An' : 'A'; say(A, WHO, { alarm: `"${a} ${col} ${name}. Parked on ${where}. The alarm is... enthusiastic."`, driven: `"${a} ${col} ${name}. The owner is driving it near ${where}. Badly."`, date: `"${a} ${col} ${name} near ${where}. The owner shows it to a lady."`, lorry: `"The last one! ${a} ${col} ${name}, on a rope behind a pickup, near ${where}."`, guarded: `"The last one! ${a} ${col} ${name} near ${where}. Four men sleep next to it."` }[A.how]);
  },
  lorry(A, q) { // the car stands on a flat trailer bed; the lorry has to stop first
    const T = (A.T = car(A, 'pickup', q, { paint: '#2f3338', hp: 1500, driver: 'Construction_Male_02' })); T.D.flee = 0; A.R = car(A, A.type, { x: q.x, y: 3, z: q.z, yaw: q.yaw }, { paint: A.paint, soft: 0, driver: false }); A.tow = 1; this.hang(A);
  },
  hang(A) { const t = A.T.v, v = A.R.v, f = t.forward(), o = t.group.position, l = t.T.L / 2 + v.T.L / 2 + 0.9; A.hx ??= o.x - f.x * l; A.hz ??= o.z - f.z * l; const bx = o.x - f.x * t.T.L * 0.5, bz = o.z - f.z * t.T.L * 0.5, dx = bx - A.hx, dz = bz - A.hz, d = hyp(dx, dz) || 1, r = v.T.L / 2 + 0.9; A.hx = bx - (dx / d) * r; A.hz = bz - (dz / d) * r; return Math.atan2(dx, dz); },
  update(A, dt) {
    const v = A.v, mine = P().vehicle === v, q = v.group.position, d = far(q), G = g(); if (!G.vehicles.list.includes(v)) return fail(A, 'The car is gone.'); if (v.dead) return fail(A, 'You were told not to scratch it.');
    if (A.st === 'seek' || A.st === 'take') {
      if (P().state === 'enter' && P().vehicle === v && !A.enter) { A.enter = 1; if (A.how === 'alarm') beep(1); }
      if (A.T) this.tow(A, dt, d); else if (A.R.c) { roam(A.R, dt, A.hit ? 27 : 12.5, A.hit ? at() : null); if (!A.hit && (v.health < 960 || (d < 9 && P().state === 'foot'))) { A.hit = 1; A.R.D.flee = 1; say(A, 'The owner', draw('ordown', ['"Do you know who my FATHER is?"', '"It is not even paid for!"', '"HELP! A poor person!"']), true); } }
      if (A.st === 'seek') { const ds = far(A.seen); order(A, ds > 85 ? `Look near <b>${street(A.q)}</b> for the <b>${A.col} ${A.name}</b>` : `It must be here: the <b>${A.col} ${A.name}</b>`); A.target = { x: A.seen.x, z: A.seen.z }; if (d < (A.R.c || A.T ? 70 : 38) && (sees(q.x, q.z, q.y + 0.8) || d < 20)) { stage(A, 'take'); beep(0.8); say(A, '', `There it is: the <b>${A.col} ${A.name}</b>.`, true); } A.d0 ??= ds; if (ds > A.d0 + 260) return fail(A, 'You went the other way.'); if (A.stT > 150) return fail(A, 'It drove out of town.'); if (A.R.c && far(A.seen) > 60 && (A.up = (A.up || 0) + dt) > 14) { A.up = 0; A.seen = { x: q.x + (rnd() - 0.5) * 60, z: q.z + (rnd() - 0.5) * 60 }; say(A, WHO, `"It was seen again, near <b>${street(q)}</b>."`); } }
      else { A.target = { x: q.x, y: q.y, z: q.z }; order(A, A.T && A.tow ? 'Stop the <b>pickup</b> that pulls it' : A.men && A.men.some((e) => e.alive) ? `Take the <b>${A.name}</b> from ${A.men.filter((e) => e.alive).length} guards` : A.R.c ? `Stop it and pull him out. <b>No scratches</b>` : `Get into the <b>${A.name}</b>`); if (d > 330) return fail(A, 'You lost it.'); }
      if (P().state === 'car' && mine) this.got(A, v); return;
    }
    if (A.st === 'home') {
      const D = far(A.to), W = G.police.wanted; if (!mine) { order(A, 'Get back in <b>his car</b>'); if ((A.out = (A.out || 0) + dt) > 25 || d > 160) return fail(A, 'You left it standing there.'); return; } A.out = 0;
      if (v.health < A.hp - 24) { const loss = Math.min(35, (A.hp - v.health) / 9); A.nice = Math.max(0, A.nice - loss); A.hp = v.health; if (loss > 2.5) say(A, WHO, draw('orscr', SCR), true); } bar(A.nice / 100, A.nice > 70 ? '#7ac27a' : A.nice > 35 ? '#ffcf4a' : '#ff5a3a');
      if (A.surprise && A.stT > A.surprise) { A.surprise = 0; this.extra(A, v); } if (A.hunt && okCar(A.hunt.v)) { const w = v.velocity(); hunt(A.hunt, { x: q.x, z: q.z, vel: w }, dt); }
      order(A, W ? 'Lose the police first' : `To <b>${street(A.to)}</b>, gently · <b>${Math.round(A.nice)}%</b> perfect`); if (D < 9 && Math.abs(v.speed) < 2.5 && !W) this.sold(A, v);
    }
  },
  tow(A, dt, d) {
    const T = A.T, t = T.v; if (!A.tow) return; if (T.c) roam(T, dt, A.hit ? 20 : 12, A.hit ? at() : null); if (t.health < 1420 && !A.hit) { A.hit = 1; T.D.flee = 1; say(A, 'Pickup driver', '"Boss! Somebody is kissing my truck!"', true); }
    const yaw = this.hang(A), v = A.v; v.body.setTranslation({ x: A.hx, y: gy(A.hx, A.hz, t.group.position.y + 1.5) + 0.32, z: A.hz }, true); v.body.setRotation({ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) }, true); const w = t.velocity(); v.body.setLinvel({ x: w.x, y: 0, z: w.z }, true); v.body.setAngvel({ x: 0, y: 0, z: 0 }, true); v.health = Math.max(v.health, 990);
    A.still = Math.abs(t.speed) < 1.2 && A.stT > 3 ? (A.still || 0) + dt : 0; if (t.health < 760 || t.dead || (A.still > 2.2 && A.hit) || !T.c || P().vehicle === t) { A.tow = 0; v.brake = 1; dropDriver(T); stop(T); const o = t.doorWorld(1), men = [o, t.doorWorld(-1)]; A.men = men.map((w2, i) => S().person(w2.x, w2.z, { side: 'gang', model: 'Construction_Male_02', alert: true, mode: 'push', wpn: i ? 'smg' : 'pistol', hp: 80 })).filter(Boolean); beep(1); say(A, WHO, '"The rope is off! Take her! TAKE HER!"', true); }
  },
  got(A, v) {
    stage(A, 'home'); dropDriver(A.R); v.health = Math.max(v.health, 900); A.hp = v.health; A.nice = A.hit && !A.T ? 88 : 100; quiet(false); for (const m of A.couple || []) { m.stand(at()); if (m.ped) m.ped.c.stopGesture(0.2); } if (A.couple) say(A, 'The owner', '"HEY! Baby, he... that is my... BABY WAIT!"', true); else if (A.how === 'driven') say(A, WHO, '"He walks now. It is healthy. Bring her home."', true); else say(A, WHO, '"I can hear the engine. Oh, she sings. Bring her home."', true);
    if (A.how === 'alarm') law(2); else if (rnd() < 0.5) law(1); const n = lane(420, 850, { outer: 1, ahead: 0.5, room: 6 }) || lane(250, 1300, { outer: 1 }); A.to = n; goal(A, n); A.surprise = A.how === 'alarm' ? 0 : 9 + rnd() * 7; v.mission = true;
  },
  extra(A, v) { const n = lane(60, 130, { ahead: -1.5, hide: 1, room: 6 }) || lane(60, 200, { hide: 1 }); if (!n) return; const R = (A.hunt = car(A, 'suv', n, { paint: '#17191c', hp: 900 })); R.D.aggr = 1; say(A, 'The owner', draw('orhunt', ['"I SEE YOU! That is my car! I have ANOTHER car!"', '"You picked the wrong man! I have five of these!"']), true); },
  sold(A, v) {
    const N = (HWX.mis.sv.best.orderN = (HWX.mis.sv.best.orderN || 0) + 1), last = A.i === 2, cash = Math.round((last ? 9000 : 4500) * (0.35 + 0.65 * (A.nice / 100))); goal(A, null); bar(null); const p = P(); if (p.vehicle === v) p.exitCar(); A.keep = v; v.mission = false;
    if (last) { const q = v.group.position, n = L().nearLane(q.x + v.forward().x * 13, q.z + v.forward().z * 13, 20); if (n) { g().missions.clearAt(n.x, n.z, 3); const c = g().vehicles.spawn('ferrari', n.x, gy(n.x, n.z) + 0.06, n.z, n.l.yaw, { paint: '#d9a520' }); J.litter.push(c); g().hud.maps.setMark(n.x, n.z, 'The golden Flamenco'); } }
    say(A, WHO, A.nice > 92 ? '"Not a mark. I may cry. I AM crying."' : A.nice > 50 ? '"A few scars. Like a pirate. I take it."' : '"What did you DO to her? Did you drive through a dentist?"', true); A.score = N; win(A, last ? 'THE COLLECTION IS FULL' : `CAR ${A.i + 1} OF 3`, cash, last ? 20 : 9, last ? 'The golden one is yours.' : `${Math.round(A.nice)}% perfect.`, last ? 300 : 120);
  },
  end(A) { quiet(false); dark(A); if (A.T) A.tow = 0; },
});
import { chase } from './kit.js';
const hunt = (R, q, dt) => chase(R, q, dt, 31, 0.35);
