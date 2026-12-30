// The Getaway: a crew runs out of a bank with bags, jumps into his car, and he drives. What the police know is different every time, the crew argues all the way,
// and now and then one of them wants all of it for himself: brake hard and he goes through the door.
import { HWX, J, g, P, at, far, rnd, say, order, goal, stage, quiet, law, win, fail, bar, fate, draw, lane, street, clearRoad, boom, kmh, myCar, okCar, V, S, L, beep, dark } from './kit.js';
import { Mate } from './people.js';

const PLAN = [{ id: 'hot' }, { id: 'quiet' }, { id: 'trap' }];
const TALK = {
  go: [['Dez', '"GO! GO! What are you waiting for?"'], ['Nico', '"Drive! They have a guard with a gun!"'], ['Bitsy', '"Go go go, I dropped a shoe, GO!"']],
  hit: [['Bitsy', '"My GRANDMA drives better!"'], ['Nico', '"That was a wall. That was a WALL."'], ['Dez', '"Not into things. AROUND things."'], ['Bitsy', '"I am going to be sick on the money."']],
  fast: [['Nico', '"Is that a hundred and forty?!"'], ['Bitsy', '"Wheee! Do that again!"'], ['Dez', '"Better. Now do not kill us."']],
  chase: [['Nico', '"They are right behind us. Why are they right behind us?"'], ['Dez', '"Down a side street. Lose them!"'], ['Bitsy', '"I counted it. Then I lost count. It is a LOT."'], ['Nico', '"I never liked this plan. I said so. In writing."'], ['Dez', '"Nobody shoots the windscreen this time, Nico."'], ['Bitsy', '"Does anybody else smell burning?"']],
  calm: [['Dez', '"See? A quiet drive with friends."'], ['Bitsy', '"Can we stop for tacos?"'], ['Nico', '"My share buys a boat. A small one."'], ['Bitsy', '"Whose shoe is this?"']],
};
const talk = (A, k, now) => { const [w, t] = draw('crew' + k, TALK[k]), m = A.crew.find((e) => e.name === w && !e.dead && e.at === 'seat') || A.crew.find((e) => !e.dead && e.at === 'seat'); if (m) say(A, m.name, t, now); };

function bank() { // a real bank if one is near, else any shop door; and the place at the kerb in front of it
  const D = g().world.P.doors, c = at(); let best = null, bs = -1e9; for (const d of D) { if (d.y || d.x < -745) continue; const l = far(d, c); if (l < 70 || l > 520) continue; const s = (d.type === 7 ? 260 : 0) - Math.abs(l - 190) + rnd() * 90; if (s < bs) continue; const n = L().nearLane(d.x + d.nx * 6, d.z + d.nz * 6, 13, (e) => e.k === e.lanes - 1); if (!n || n.t < 7 || n.t > n.l.len - 7) continue; bs = s; best = { d, n }; } return best;
}
const alive = (A) => A.crew.filter((m) => !m.dead), inside = (A) => A.crew.filter((m) => m.at === 'seat' && !m.dead);
const cops = (max) => { let b = null, bd = max; for (const u of g().police.units) { if (u.v.dead || u.v.stowed) continue; const q = u.v.group.position, d = far(q); if (d < bd) { bd = d; b = q; } } return b; };

J.add({
  id: 'crew', name: 'The Getaway', ic: '$', col: '#3f8f5a', need: 'car', seats: 3, lend: 'sedan', from: 'Dez Calloway', yes: 'I drive',
  line: 'Three robbers, one car, you drive. One of them may be a rat',
  calls: ['"Two minutes, one bank, three bags. I need somebody who can drive."', '"My driver has the hiccups. We are in the bank. Come NOW."', '"You have a car. I have a bank. See where this goes?"'],
  sorry: ['"We walk home. In handcuffs. Another go?"', '"I will find another driver. You are the other driver. Again?"', '"Bitsy cried. Are you happy? Another go?"'],
  w: (c) => (c.at === 'car' ? 1.3 : 0.6),
  start(A) {
    const b = bank(); if (!b) return fail(A, 'No bank around here is worth it.'); const { d, n } = b; A.door = { x: d.x + d.nx * 0.9, z: d.z + d.nz * 0.9 }; A.n = d; A.at0 = { x: n.x, z: n.z }; A.plan = fate('crew', 'plan', PLAN).id; A.rat = fate('crew', 'rat', A.plan === 'trap' ? [{ id: 'Nico' }, { id: 'Bitsy' }] : [{ id: '' }, { id: 'Nico' }, { id: '' }, { id: 'Bitsy' }]).id; A.lent = J.lent; A.crew = [];
    goal(A, { x: n.x, z: n.z }); stage(A, 'come'); A.limit = 48 + far(A.at0) / 8; say(A, 'Dez', `"We are inside. ${d.type === 7 ? 'The bank' : 'The shop'} on ${street(d)}. Stop right at the door."`);
  },
  update(A, dt) {
    const v = myCar(), G = g(); this.hits(A, v, dt);
    if (A.st === 'come') {
      const d = far(A.at0), fit = v && !v.turret && J.seats(v) >= 3, L0 = A.lent && okCar(A.lent) ? A.lent.group.position : null; order(A, fit ? `Stop at the <b>${A.n.type === 7 ? 'bank' : 'shop'}</b> door` : L0 ? 'Take the <b>car</b> Dez left you: four doors' : 'Get a <b>car</b> with four doors'); A.target = !fit && L0 ? { x: L0.x, z: L0.z } : A.at0; G.hud.timer(A.limit - A.stT); if (A.stT > A.limit) return fail(A, 'They came out. Nobody was there.');
      if (d < 75 && !A.ring) { A.ring = 1; clearRoad(A.at0.x, A.at0.z, 16); } if (A.ring && d < 90 && (A.beep = (A.beep || 0) - dt) <= 0) { A.beep = 0.55; G.audio.play('warn', { vol: 0.35 }); }
      if (d < 15 && v && Math.abs(v.speed) < 2.5) { if (v.turret || HWX.jobs.seats(v) < 3) return void (A.told || (A.told = 1, say(A, 'Dez', '"Three of us! Where do we sit? Get a proper car!"', true))); this.out(A, v); }
      return;
    }
    if (A.st === 'board') {
      order(A, 'Wait for the crew...'); G.hud.timer(null); const n = inside(A).length; if (v !== A.car || far(A.door) > 55) { if ((A.away = (A.away || 0) + dt) > 3) return fail(A, 'You left them at the bank.'); if (!A.hey) { A.hey = 1; say(A, 'Dez', '"HEY! COME BACK!"', true); } } else A.away = 0;
      if (!A.guard && A.stT > 2.2) { A.guard = 1; const e = S().person(A.door.x, A.door.z, { side: 'gang', model: 'Police_Male_03', alert: true, mode: 'push', hp: 60, wpn: 'pistol' }); if (e) e.o.showAll = 1; }
      if (n === alive(A).length && n || (A.stT > 13 && n)) this.drive(A); return;
    }
    if (A.st === 'drive') return this.run(A, dt, v); if (A.st === 'burn') return this.burn(A, dt, v);
  },
  out(A, v) {
    A.car = v; dark(A); A.target = null; stage(A, 'board'); quiet(true); const D = A.n, ax = -D.nz, az = D.nx; [['Dez', 'Male_Adult_11', 1], ['Bitsy', 'Female_Adult_05', 3], ['Nico', 'Male_Adult_06', 2]].forEach(([name, model, place], i) => { const m = new Mate(A, { name, model, fem: name === 'Bitsy', x: A.door.x + ax * (i - 1) * 0.9, z: A.door.z + az * (i - 1) * 0.9, yaw: Math.atan2(D.nx, D.nz), hp: 170, dmg: 14, bag: 1, seated: () => beep(0.5) }); if (m.dead) return; A.crew.push(m); m.into(v, place); });
    talk0(A); beep(1); G0(A);
  },
  drive(A) {
    stage(A, 'drive'); A.bags = inside(A).length; quiet(false); const n = lane(430, 900, { outer: 1, ahead: 0.6, room: 6 }) || lane(250, 1200, { outer: 1 }); A.to = n; A.d0 = far(n); goal(A, n); talk(A, 'go', true);
    if (A.plan === 'hot') { law(3); } if (A.plan === 'trap') { law(4); say(A, 'Dez', '"They were WAITING for us! Somebody talked!"'); say(A, 'Nico', '"Why does everybody look at me?"'); } if (A.plan === 'quiet') { say(A, 'Dez', '"Nobody pressed the alarm. Drive like a bus. Under eighty."'); A.calm = 1; }
    A.ratT = 24 + rnd() * 12; A.chat = 9; A.hp = A.car.health;
  },
  hits(A, v, dt) { // how hard he braked, or what he hit: speed lost within half a second
    const s = v ? Math.abs(v.speed) : 0; (A.sp ||= []).push(s); if (A.sp.length > Math.max(6, 0.45 / Math.max(dt, 0.008))) A.sp.shift(); A.jolt = Math.max(...A.sp) - s;
  },
  run(A, dt, v) {
    const G = g(), W = G.police.wanted, D = far(A.to), n = inside(A).length; if (!n) return fail(A, 'Nobody left to pay you.'); if (!okCar(A.car)) return fail(A, 'That was the car. And the money.');
    if (v !== A.car) { A.away = (A.away || 0) + dt; order(A, 'Get back in the <b>car</b>'); if (A.away > 14 || far(A.car.group.position) > 90) return fail(A, 'You left the crew behind.'); return; } A.away = 0;
    if (v.health < A.hp - 130) { A.hp = v.health; talk(A, 'hit', true); } if (A.calm && !W) { if (kmh(v) > 88 || A.jolt > 8) { A.calm = 0; law(3); say(A, 'Dez', '"And NOW they know. Thank you very much."', true); } else if (A.stT > 34 && !A.slip) { A.slip = 1; if (rnd() < 0.6) { A.calm = 0; say(A, 'Bitsy', '"Is this thing load..." BANG.', true); boom({ x: at().x + v.forward().x * -14, z: at().z + v.forward().z * -14, y: 0.5 }, 0.5); law(3); } } }
    const c = W ? cops(48) : null; for (const m of A.crew) if (m.at === 'seat' && !m.dead && m !== A.traitor) m.foe = c ? { pos: c, up: 0.9 } : null;
    if ((A.chat -= dt) <= 0 && !A.traitor) { A.chat = 11 + rnd() * 7; talk(A, W ? (kmh(v) > 125 ? 'fast' : 'chase') : 'calm'); } if (A.rat && !A.traitor && !A.ratDone && A.stT > A.ratT && D > 90) this.turn(A, v);
    if (A.traitor) return this.betrayed(A, dt, v);
    order(A, W ? `Lose the police, then <b>${street(A.to)}</b>` : D < 40 ? 'Stop in the light' : `Drive to <b>${street(A.to)}</b>${A.calm ? ', slowly' : ''}`);
    if (D < 9 && Math.abs(v.speed) < 3) { if (W) { if (!A.no || A.stT - A.no > 7) { A.no = A.stT; say(A, 'Dez', '"Not with the police on our tail!"', true); } } else this.there(A, v); }
  },
  turn(A, v) { const m = A.crew.find((e) => e.name === A.rat && e.at === 'seat' && !e.dead); A.ratDone = 1; if (!m || inside(A).length < 2) return; A.traitor = m; A.tT = 13; m.foe = { get pos() { return P().c.bones.head.getWorldPosition(A.hv || (A.hv = V())); }, up: 0 }; m.cool = 99; m.o.dmg = 0; say(A, m.name, m.name === 'Nico' ? '"Change of plan. The money is mine. Stop the car."' : '"Sorry, boys. I have a sister in Rio. Stop the car."', true); say(A, 'Dez', '"HIT THE BRAKES! He has no seat belt!"'.replace('He', m.name === 'Bitsy' ? 'She' : 'He')); },
  betrayed(A, dt, v) {
    const m = A.traitor; m.cool = 99; A.tT -= dt; bar(A.tT / 13, '#ff5a3a'); order(A, `<b>Brake hard</b> or crash: throw ${m.name} out!`);
    if (A.tT < 12 && A.jolt > 7.5 && A.sp.length > 4) { const f = v.velocity(), s = V(m.s.side, 0, 0).applyQuaternion(v.group.quaternion); bar(null); v.door(m.s.side, 1.4); m.out(f.multiplyScalar(0.55).addScaledVector(s, 6).addScaledVector(v.forward(), A.jolt * 0.5).setY(3)); m.threw = 1; g().audio.play(m.name === 'Bitsy' ? 'scream_f' : 'scream_m', { pos: at() }); A.traitor = null; A.saved = 1; say(A, 'Dez', '"And that is why we wear seat belts."', true); if (HWX.rush && HWX.rush.style) HWX.rush.style(120, 'Thrown out'); return; }
    if (A.tT <= 0) { bar(null); m.foe = null; A.traitor = null; if (Math.abs(v.speed) > 6) { m.out(v.velocity().multiplyScalar(0.6).setY(2)); } else m.out(); A.bags--; m.threw = 1; P().damage(22, null, null, 'gun'); g().audio.play('gun_npc', { pos: at() }); say(A, 'Dez', '"One bag gone. Next time, BRAKE!"', true); if (m.ped) { m.brain = (q, e, dt2) => { const c = at(), a = Math.atan2(e.pos.x - c.x, e.pos.z - c.z); S().moveTo(e, dt2, e.pos.x + Math.sin(a) * 8, e.pos.z + Math.cos(a) * 8, 5.2); }; } }
  },
  there(A, v) {
    A.pay = Math.max(1, A.bags) * 2400 + (A.saved ? 1500 : 0) + (A.calm ? 2500 : 0); goal(A, null); const c = v.group.position; for (const m of inside(A)) { m.foe = null; m.out(); m.go(m.pos.x + (m.pos.x - c.x) * 5, m.pos.z + (m.pos.z - c.z) * 5, 3.2, () => m.stand(c)); }
    if (A.lent !== v) { say(A, 'Dez', A.calm ? '"Not one scratch. Are you even from here?"' : '"Beautiful. Horrible. Same time next week?"', true); return win(A, 'CLEAN AWAY', A.pay, 12, `${A.bags} bags.`, 200); }
    stage(A, 'burn'); say(A, 'Dez', '"No evidence. Get out and walk away from the car. Slowly."', true); quiet(true);
    const n = lane(14, 45, { room: 5 }) || L().nearLane(c.x, c.z, 60); if (n) { const x = n.x, z = n.z; A.prize = g().vehicles.spawn(fate('crew', 'prize', ['coupe', 'ferrari', 'muscle']), x, n.y ? n.y + 0.06 : 0.1, z, n.yaw ?? n.l.yaw, { paint: '#0c0c10' }); A.prize.mission = true; A.prize.parked = false; A.prize.handbrake = true; }
  },
  burn(A, dt, v) {
    const c = A.car.group.position, d = far(c); order(A, v === A.car ? 'Get out of the car' : 'Walk away from the <b>car</b>'); if (!A.fuse) { if (v !== A.car && d > 8) { A.fuse = 0.01; g().audio.play('pin', {}); } else if (A.stT > 25) A.fuse = 0.01; return; }
    if ((A.fuse += dt) > 1.5) { if (P().vehicle === A.car) P().exitCar(true); A.car.mission = false; HWX.jobs.litter.push(A.car); A.car.explode(); if (A.prize) { const q = A.prize; q.mission = false; HWX.jobs.litter.push(q); g().hud.maps.setMark(q.group.position.x, q.group.position.z, 'Your new car'); } say(A, 'Dez', '"The black one is yours. I never saw you."', true); win(A, 'NO EVIDENCE', A.pay, 14, `${A.bags} bags and a new car.`, 250); }
  },
  end(A, ok) { quiet(false); if (A.prize && !ok) HWX.jobs.litter.push(A.prize), (A.prize.mission = false); if (!ok && J.lent && J.lent !== P().vehicle && J.lent.mission) J.lent.mission = false; },
});
const talk0 = (A) => say(A, 'Dez', '"Doors! Doors! DOORS!"', true), G0 = (A) => { for (const m of A.crew) m.ped && (m.ped.fear = 0); };
