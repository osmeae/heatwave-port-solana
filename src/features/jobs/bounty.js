// Bounty: a man on the run who never gives up. He drives, he jumps out, he runs, he takes the next car, and he talks all the time. Alive pays double, and he offers money too.
import { yes, HWX, J, g, P, at, far, rnd, hyp, say, order, stage, law, win, fail, bar, fate, draw, lane, street, car, okCar, roam, stop, dropDriver, seatDriver, sees, V, S, clamp, quiet, pick, beep } from './kit.js';
import { Mate } from './people.js';

const WHO = 'Marshal June Tolliver';
const MEN = [{ id: 'socks', n: 'Eddie "Socks" Moran', m: 'Male_Adult_01', why: 'He sold the same bridge to nine people.' }, { id: 'pearl', n: 'Pearl "The Dentist" Quist', m: 'Female_Adult_03', why: 'She stole four hundred gold teeth.' }, { id: 'duke', n: 'Duke Fontaine', m: 'Male_Adult_08', why: 'He robbed a police station. The coffee money.' }, { id: 'twins', n: 'Benny Lomax', m: 'Male_Adult_02', why: 'He faked his death. Three times. Badly.' }];
const RUN = ['"You will never... huff... take me..."', '"I have asthma! This is MURDER!"', '"Is it the money? I have money! A bit!"', '"Shop! Fence! Pigeon! Ow!"', '"My mum thinks I am a DENTIST!"'], DRIVE = ['"This is a RENTAL!"', '"Leave me alone! I am having a bad WEEK!"', '"I can see you in the mirror, you know!"', '"You drive like my ex-wife!"'];

J.add({
  id: 'bounty', name: 'Alive Pays Double', ic: '★', col: '#c06a2a', need: '', from: WHO, yes: 'I get him',
  line: 'Catch somebody who runs, drives, steals and never stops talking',
  calls: ['"I have a runaway close to you. Alive pays double."', '"My deputies are tired. My runaway is not. Are you?"', '"Somebody slippery just passed you. Bring me the slippery one."'],
  sorry: ['"He sent me a postcard already. Another go?"', '"He is slippery. Told you. Again?"'],
  w: () => 1.2,
  start(A) {
    A.m = fate('bounty', 'man', MEN); A.turns = fate('bounty', 'cars', [{ id: 1 }, { id: 2 }]).id; A.twist = fate('bounty', 'twist', [{ id: 'bribe' }, { id: 'marshal' }, { id: 'none' }]).id; const n = lane(60, 150, { ahead: 1.6, room: 9, len: 45 }) || lane(50, 260, { room: 8 }); if (!n) return fail(A, 'The trail is cold.');
    this.wheels(A, car(A, pick(['hatch', 'sedan', 'cuv']), n, { paint: pick(['#c86a1c', '#3a7a4a', '#7a2a5a']), hp: 1000, driver: A.m.m })); say(A, WHO, `"${A.m.n}, on ${street(n)}, in a car that is not ${/Female/.test(A.m.m) ? 'hers' : 'his'}. ${A.m.why}"`); A.chat = 8;
  },
  wheels(A, R) { A.R = R; A.man = null; stage(A, 'drive'); A.h0 = R.v.health; A.slow = 0; R.D.flee = 1; R.D.aggr = 1; },
  get(A) { return A.R && A.st === 'drive' ? A.R.v.group.position : A.man ? A.man.pos : at(); },
  update(A, dt) {
    const q = this.get(A), d = far(q), name = A.m.n.split(' ')[0]; A.target = A.st === 'hand' || A.st === 'take' ? A.target : { x: q.x, y: q.y, z: q.z }; if (A.dead) return this.lost(A); if ((A.chat -= dt) <= 0 && d < 60 && (A.st === 'drive' || A.st === 'foot')) { A.chat = 9 + rnd() * 6; say(A, name, draw('bounty' + A.st, A.st === 'drive' ? DRIVE : RUN), true); }
    if (A.st !== 'take' && A.st !== 'hand') { A.gone = d > 170 && !sees(q.x, q.z, q.y + 1) ? (A.gone || 0) + dt : 0; if (A.gone > 9 || d > 380) return fail(A, `${name} got away.`); if (A.clock > 290) return fail(A, `${name} took the night bus.`); }
    if (A.st === 'drive') {
      const R = A.R, v = R.v; roam(R, dt, A.stT < 2.5 ? 13 : 25, at()); order(A, `Stop <b>${name}</b>: ram the car, shoot the tyres (${Math.round(d)} m)`); bar(clamp((v.health - 430) / (A.h0 - 430), 0, 1), '#e0813a'); A.slow = A.stT > 4 && Math.abs(v.speed) < 1.6 ? A.slow + dt : Math.max(0, A.slow - dt); const flat = v.flats && A.stT > 5 && Math.abs(v.speed) < 5;
      if (v.health < 430 || v.dead || A.slow > 1.8 || flat || P().vehicle === v) this.jump(A, v); return;
    }
    if (A.st === 'foot') return this.foot(A, dt, q, d, name); if (A.st === 'take') return this.take(A, dt, name); if (A.st === 'hand') return this.hand(A, dt, name);
  },
  jump(A, v) {
    const R = A.R; stop(R); dropDriver(R); if (v.dead) { A.dead = 1; return; } const s = V(v.doorWorld(1).x - at().x, 0, v.doorWorld(1).z - at().z).length() > V(v.doorWorld(-1).x - at().x, 0, v.doorWorld(-1).z - at().z).length() ? 1 : -1, w = v.doorWorld(s); v.door(s, 1.2); bar(null);
    A.man = new Mate(A, { name: A.m.n, model: A.m.m, x: w.x, z: w.z, yaw: v.yaw(), hp: 130, side: 'ally', dead: () => { A.dead = 1; } }); if (A.man.dead) { A.dead = 0; return fail(A, 'Gone without a trace.'); } A.man.ped.o.secret = 1; { const e = A.man.ped, die = e.die.bind(e); e.die = (imp, from, vel) => { if (!vel || Math.hypot(vel.x, vel.z) > 21) return die(imp, from, vel); e.health = Math.max(e.health, 40); e.knockDown(vel); }; } /* a car knocks this one over, it takes a very fast one to kill him */ A.man.brain = (m, e, dt) => this.think(A, e, dt); stage(A, 'foot'); A.turns--; A.breath = 1; A.goalCar = null; say(A, A.m.n.split(' ')[0], draw('bjump', ['"Feet! Do not fail me now!"', '"Nice car. Bye car!"', '"PLAN B! Plan B is RUNNING!"']), true);
  },
  // away from him, round corners, and if there is a car to take, towards it
  think(A, e, dt) {
    if (A.st !== 'foot') { e.speed *= 0.85; return; } const c = at(), dx = e.pos.x - c.x, dz = e.pos.z - c.z, d = hyp(dx, dz) || 1; A.breath = clamp(A.breath + (d > 22 ? 0.1 : -0.045) * dt, 0, 1); const sp = 4.4 + 1.9 * A.breath; let tx = e.pos.x + (dx / d) * 9, tz = e.pos.z + (dz / d) * 9;
    if (A.turns > 0 && A.stT > 5 && !A.goalCar && (A.look = (A.look || 0) - dt) <= 0) { A.look = 0.7; let b = null, bd = 46; for (const k of g().traffic.cars) { const v = k.v, q = v.group.position, l = hyp(q.x - e.pos.x, q.z - e.pos.z); if (l < bd && Math.abs(v.speed) < 7 && !v.T.heavy && hyp(q.x - c.x, q.z - c.z) > 9 && ((q.x - e.pos.x) * dx + (q.z - e.pos.z) * dz) / (l * d) > -0.2) { bd = l; b = v; } } if (b) { A.goalCar = b; A.carT = 0; } }
    if (A.goalCar) { const v = A.goalCar, w = v.doorWorld(1); A.carT += dt; if (v.stowed || v.dead || P().vehicle === v || A.carT > 9 || hyp(w.x - e.pos.x, w.z - e.pos.z) > 60) A.goalCar = null; else { tx = w.x; tz = w.z; if (hyp(w.x - e.pos.x, w.z - e.pos.z) < 1.5) A.take = v; /* after his own step */ if (v.ai) v.ai.speed *= Math.max(0, 1 - dt * 2.5); } }
    else { A.weave = (A.weave || 0) + dt; const s = Math.sin(A.weave * 1.3) * 0.6; tx += (-dz / d) * s * 6; tz += (dx / d) * s * 6; }
    S().moveTo(e, dt, tx, tz, sp, true);
  },
  steal(A, v) {
    const m = A.man, G = g(); G.audio.play('scream_f', { pos: v.group.position, vol: 0.7 }); const w = v.doorWorld(1); if (v.ai) { G.traffic.release(v, true); } v.makeDynamic(); v.parked = false; v.door(1, 0.9); G.peds.spawnFleeing(w, v.group.position, null, (p) => p.knockDown && p.knockDown(V((rnd() - 0.5) * 3, 1, (rnd() - 0.5) * 3))); G.peds.removePed(m.ped); m.at = 'gone'; A.mates = A.mates.filter((e) => e !== m);
    const R = { v, D: { pts: [], i: 0, rt: 0, aggr: 1, flee: 1 }, c: null, hp0: v.health }; v.mission = true; v.brake = 0; v.handbrake = false; v.health = Math.max(v.health, 900); seatDriver(R, A.m.m); A.cars.push(R); this.wheels(A, R); A.slow = -3; say(A, A.m.n.split(' ')[0], draw('bsteal', ['"Police business! Out! Is this automatic?"', '"Sorry, lady! I will bring it back! NOT!"', '"Ooh, heated seats!"']), true);
  },
  foot(A, dt, q, d, name) {
    if (A.take) { const v = A.take; A.take = A.goalCar = null; if (!v.stowed && !v.dead && A.man.ped && A.man.ped.state !== 'down') return this.steal(A, v); }
    const p = P(), e = A.man.ped; if (!e) return; order(A, p.state === 'car' ? `Bump ${name} gently, or get out and <b>tackle</b>` : `Catch <b>${name}</b>: knock down or aim up close`); bar(A.breath, '#e0813a'); if (e.state === 'down') { A.downT = (A.downT || 0) + dt; if (d < 5 && p.state === 'foot' && Math.abs(p.vy || 0) < 3) this.caught(A, name); return; }
    if (p.state === 'foot' && ((d < 11 && p.aiming && HWX.weapon && HWX.weapon.kind === 'gun') || (d < 1.7 && A.stT > 1.2))) { A.held = (A.held || 0) + dt; if (d < 1.7 || A.held > 0.9) this.caught(A, name); } else A.held = 0;
  },
  caught(A, name) { stage(A, 'take'); bar(null); const e = A.man.ped; A.man.brain = null; A.man.stand(at()); if (e.state !== 'down') { e.speed = 0; } g().hud.big('GOT HIM', '', true, 1.8); say(A, name, draw('bgot', ['"Fine. FINE. Mind the shirt."', '"I was about to give up anyway. Ask anyone."', '"You win. Do you have water?"']), true); if (A.twist === 'bribe') { A.bribe = 3500; } A.wait = 0; },
  take(A, dt, name) { // the marshal's car comes by itself; until then he talks
    const e = A.man.ped; A.wait += dt; if (!e) return; const d = far(e.pos); if (e.state !== 'down' && !A.hands) { A.hands = 1; A.man.gesture('m_gestic_talk_neutral_04'); } if (d > 45) { A.man.brain = (m, x, h) => this.think(A, x, h); stage(A, 'foot'); A.breath = 1; say(A, name, '"You looked away! AMATEUR!"', true); return; }
    if (A.bribe && A.wait > 2.4) { if (!A.asked) { A.asked = 1; say(A, name, `"Look away for $${A.bribe.toLocaleString('en-US')}? I know your face, you need it."`, true); } g().hud.prompt('job', '<b>Y</b> Take the money and look away', 0.3, 'y'); if (yes()) { e.o.secret = 1; A.man.brain = (m, x, h) => S().moveTo(x, h, x.pos.x + (x.pos.x - at().x), x.pos.z + (x.pos.z - at().z), 5.5, true); say(A, WHO, '"I have binoculars, you know. I SAW that."', true); win(A, 'YOU LOOKED AWAY', A.bribe, 1, 'The marshal knows.', 0); law(2); return; } }
    if (!A.car && A.wait > 1) { const n = lane(50, 130, { hide: 1, room: 7 }) || lane(40, 200, {}); if (!n) return void (A.wait = 0.5); A.car = car(A, 'police', n, { driver: 'Police_Male_03', hp: 1500 }); A.car.v.hwEv = 1; A.car.v.siren = true; A.car.D.flee = 0; A.car.v.police = true; }
    order(A, `Watch <b>${name}</b> until the marshal comes`); if (!A.car) return; const c = A.car.v.group.position, D = hyp(c.x - e.pos.x, c.z - e.pos.z); if (D > 9 && A.wait < 40) { chaseTo(A.car, e.pos, dt, D < 25 ? 9 : 24); return; } stop(A.car); if (e.state === 'down' && A.wait < 45) return;
    stage(A, 'hand'); A.man.into(A.car.v, J.seats(A.car.v) > 1 ? 3 : 1); say(A, WHO, '"In you get, sunshine."', true);
  },
  hand(A, dt, name) {
    const m = A.man, v = A.car.v; order(A, `<b>${name}</b> gets in...`); stop(A.car); if (m.at !== 'seat' && A.stT < 12) return; if (A.stT < 2) return; if (A.twist === 'marshal' && !A.again && okCar(v)) { // the best trick he has: he takes the police car
      A.again = 1; m.gone(); A.mates = A.mates.filter((e) => e !== m); dropDriver(A.car); const w = v.doorWorld(1), e = S().person(w.x, w.z, { side: 'ally', model: 'Police_Male_03', hp: 200, brain: () => {} }); if (e) { e.knockDown(V(1, 1.5, 1)); } const R = A.car; A.car = null; seatDriver(R, A.m.m); v.health = 1300; A.turns = 0; this.wheels(A, R); A.slow = -3; A.wait = 0; A.twist = 'none'; A.hands = 0; say(A, WHO, '"HEY! He stole my CAR! He stole my car! GO!"', true); say(A, name, '"WOO-HOO! How do you turn on the lights?"'); beep(1); return; }
    say(A, WHO, '"Alive, and still talking. Here is your money. Earplugs are extra."', true); v.hwEv = 0; win(A, 'ALIVE', 5600 + (A.again ? 1800 : 0), 12, A.again ? 'And you brought the car back.' : 'Double pay.', 180);
  },
  lost(A) { say(A, WHO, '"I said ALIVE pays double. Dead pays the parking."', true); win(A, 'DEAD', 1900, 2, 'Half the money, no thanks.', 20); },
  end(A) { quiet(false); if (A.car) { A.car.v.siren = false; A.car.v.hwEv = 0; } },
});
import { chase as chaseTo } from './kit.js';
