// Detective Inez Varela. From three stars on she takes the last word in a chase herself, in her own black car. She remembers how you got away last time, and she changes:
// angry after the first defeats, then something like respect. Beating her: wreck the car, get far away from it, or stay out of everybody's sight for a while.
import { HWX } from '../../core/hooks.js';
import { registerSave } from '../../core/save.js';
import { clamp, flat, junction, mark, pullOut, rnd, stand, steer } from './kit.js';
import { pick } from './crew.js';
import { beacon } from './props.js';
import { soon } from './soon.js';

const NAME = 'Varela', FULL = 'Detective Inez Varela', DARK = '#0b0c10';
// her cars, one after the other: each time you wreck one she comes back in something better
const CARS = [{ type: 'muscle', hull: 130, name: 'a black Brawler' }, { type: 'muscle', hull: 160, name: 'the same Brawler. She had it repaired' }, { type: 'coupe', hull: 140, name: 'a black Kestrel' }, { type: 'swat', hull: 250, name: 'an armoured truck' }, { type: 'coupe', hull: 200, name: 'her own Kestrel. Her very own' }];
const HELLO = [
  ['This is Detective Varela. Take a good look at my car.', 'Everybody back. This one is mine. Varela here.'],
  ['You again. I ironed my shirt for this.', 'Remember me? I remember you.'],
  ['I had to explain that last car to three people.', 'I dreamt about your number plate. It was not a nice dream.'],
  ['They laughed at me in the canteen. You will not.', 'I sold my boat for this car. Drive well.'],
  ['Good evening. Shall we?', 'I told them to save you for me.', 'You are the best part of my week. Do not tell anyone.'],
];
// what she says when she remembers the end of the last chase
const RECALL = { sea: 'Last time you swam. I brought a towel.', air: 'No helicopter today, I hope. I get airsick.', swap: 'New car, same driver. You cannot repaint a face.', foot: 'Last time you ran into a crowd. I know your shoes now.', park: 'I looked into two hundred parked cars. Two hundred.', wreck: 'You owe me a car.', far: 'You were faster last time. I had that fixed.', bust: 'You sat so quietly in my back seat last time.' };
const TAUNT = ['Is that all?', 'You brake too early. Always.', 'I know this corner better than you.', 'Look in your mirror. Hello.', 'You drive like my mother. She is a good driver.', 'Left? Again left?'];
// written on the phone some time after the chase
const TEXTS = { wreck: ['I am standing at a bus stop. In the rain. Think about that.', 'Insurance says no. I say: see you soon.'], far: ['I know where you buy your snacks.', 'Nice driving. Sleep badly.', 'I found your street. Too many parked cars. I will find the right one.'], won: ['The coffee at the station is free. Come back any time.', 'You left your sunglasses in my car. They suit me.'] };
const LOSE = { wreck: ['…I liked that car.', 'All right. All right! That one was yours.', 'Do you know what this COSTS?'], far: ['Go then. Run. I have your number.', 'My engine is boiling. Yours is not. Unfair.'], gone: ['Where… no. NO!', 'You are behind me, are you not. …No?'] };
const RESPECT = ['That was beautiful. I hate that.', 'Honestly? Well done. I will still get you.', 'Nobody drives like you. Come and work for us.'];
const WIN = ['Out of the car. Slowly. I waited for this.', 'And that is that. Good night.', 'Sit in the back. Mind your head.'];

const blank = () => ({ met: 0, beat: 0, lost: 0, how: '', pension: 11, chases: 0 });

export class Nemesis {
  constructor(police) {
    this.P = police; this.g = police.g; this.u = null; this.S = null; this.used = 0; this.s = blank();
    registerSave('varela', { save: () => ({ ...this.s, pension: police.drivers.pension }), load: (d) => { const b = blank(); if (d && typeof d === 'object') { for (const k of ['met', 'beat', 'lost', 'chases']) b[k] = clamp(Math.round(+d[k]) || 0, 0, 9999); b.pension = clamp(Math.round(+d.pension) || 11, 1, 11); b.how = RECALL[d.how] ? d.how : ''; } this.s = b; police.drivers.pension = b.pension; }, reset: () => { this.s = blank(); police.drivers.pension = 11; } });
  }
  boot() { if (HWX.rivals && HWX.rivals.add) HWX.rivals.add({ id: 'varela', name: FULL, line: 'Waits at the end of every big police chase.', col: '#d23b3b', state: () => { const s = this.s; return { won: s.beat, of: Math.max(5, s.beat), text: !s.met ? 'Three stars or more, and she will find you.' : s.beat ? `You beat her ${s.beat === 1 ? 'once' : s.beat + ' times'}. Next time: ${this.car.name}.` : 'She is not worried about you. Yet.' }; } }); }
  get car() { return CARS[Math.min(CARS.length - 1, this.s.beat % 5 === 0 && this.s.beat ? CARS.length - 1 : this.s.beat)]; }
  ready() { return !this.u && !this.used && this.g.player.state === 'car'; }
  say(t, pri = 3) { this.C.voice(NAME, t, 1, pri); }
  get C() { return HWX.chase; }

  begin(S, c) {
    const { D } = c, q = junction(c, 3, 11, 1, 25), K = this.P.swatOk || this.car.type !== 'swat' ? this.car : CARS[2]; if (!q || !D.hire(1)) return false; const p = q.s[0], u = D.put(p, p.yaw, (u, h) => this.drive(u, h), { type: K.type, paint: DARK, crew: 1 }); if (!u) return false;
    u.nemesis = 1; u.fast = 1; u.unmarked = 1; u.hull = u.hull0 = K.hull; u.who = { n: NAME, err: 0, pace: 1.1, corner: 1.05, pit: 1, ram: 1, back: 6, crash: ['Tsk.', 'That was my GOOD side.'], wreck: null }; this.u = u; this.S = S; S.N = this; S.units.push(u); S.s = q.j.d; this.used = 1; this.mode = 'wait'; this.mt = 0; this.gone = this.far = this.close = 0; this.tauntT = 7; this.p = p; this.last = '';
    const s = this.s; S.line = s.how && rnd() < 0.7 && s.met ? RECALL[s.how] : pick(HELLO[Math.min(HELLO.length - 1, s.met)]); S.hello = S.line; S.line = ''; s.met++; this.say(S.hello); mark(S, p, 'nemesis', 'DETECTIVE VARELA'); return true;
  }
  // she drives like somebody who wants to stop you and not to hurt you: beside you, a push, back again, a bold move past you, and the brakes
  drive(u, h) {
    const v = u.v, S = this.S, D = this.P.chief, g = this.g, car = g.player.vehicle; if (!S || !car) return stand(v); const o = v.group.position, me = this.P.body(); this.mt += h;
    if (this.mode === 'wait') { const l = S.s - D.ahead.gone(S.W, me); if (l > Math.max(5, car.speed * 1.15) && Math.abs(D.ahead.side(S.W, me)) < 20) return stand(v); this.mode = 'join'; this.mt = 0; v.siren = true; beacon(g, v); }
    if (this.mode === 'join') { if (this.mt < 7 && D.ahead.on(S.W, me, 14) && !pullOut(D, S.W, S.s, this.p, u, h, 14)) return; this.mode = 'hunt'; this.mt = 0; }
    const f = car.forward(), sp = car.speed, dx = o.x - me.x, dz = o.z - me.z, lon = dx * f.x + dz * f.z, lat = dx * -f.z + dz * f.x, d = Math.hypot(dx, dz);
    if (d > 34 || !this.P.seen) { u.order = null; this.mode = 'hunt'; this.mt = 0; return; } // far: the ordinary way through the streets (police.js); tick() below takes the wheel again
    const at = (a, b, q) => steer(u, me.x + f.x * a - f.z * b, me.z + f.z * a + f.x * b, q, h), s = Math.sign(lat) || 1, w = 2.6;
    if (this.mode === 'hunt') { at(-7, 0, sp + clamp((-7 - lon) * 0.7, -4, 9)); if (this.mt > 2.2 && lon > -11) { this.mode = rnd() < 0.62 ? 'side' : 'pass'; this.mt = 0; this.sd = rnd() < 0.5 ? 1 : -1; } }
    else if (this.mode === 'side') { at(4, this.sd * w, sp + clamp((-1 - lon) * 0.9, -4, 7)); if (Math.abs(lon + 1) < 1.6 && Math.abs(lat) < 3.4 && this.mt > 0.8) { this.mode = 'slam'; this.mt = 0; this.sd = s; } if (this.mt > 5) { this.mode = 'hunt'; this.mt = 0; } }
    else if (this.mode === 'slam') { steer(u, me.x + f.x * 7 - f.z * this.sd * 0.5, me.z + f.z * 7 + f.x * this.sd * 0.5, sp + 2, h); if (this.mt > 0.85) { this.mode = 'back'; this.mt = 0; } }
    else if (this.mode === 'back') { at(-13, 0, sp + clamp((-13 - lon) * 0.7, -7, 4)); if (this.mt > 3.2) { this.mode = 'hunt'; this.mt = 0; } }
    else if (this.mode === 'pass') { at(9, this.sd * (lon < 4 ? w : 0.6), sp + clamp((8 - lon) * 0.8, -3, 10)); if (lon > 6.5) { this.mode = 'brake'; this.mt = 0; } if (this.mt > 7) { this.mode = 'hunt'; this.mt = 0; } }
    else if (this.mode === 'brake') { at(9, 0, Math.max(3, sp - 7)); if (this.mt > 1.5 || lon < 1) { this.mode = 'back'; this.mt = 0; } }
  }
  tick(S, dt, D) {
    const u = this.u; if (!u) return 'off'; if (!this.P.units.includes(u)) { if (!this.close) return 'off'; return this.done('far'); } if (u.out || u.v.dead) return this.done('wreck'); const o = u.v.group.position, d = flat(o, this.P.body()); S.mark.x = o.x; S.mark.z = o.z; if (this.mode === 'wait' && S.t > 16) return 'off'; if (this.mode === 'wait') return; S.go = 1;
    if (!u.order && d < 30 && this.P.seen) { u.order = (u, h) => this.drive(u, h); u.route.length = 0; } if (d < 38) this.close = 1;
    if (!this.close) return S.t > 34 || (!this.P.seen && S.t > 20) ? 'off' : undefined; // (nobody has beaten her who never saw her: she tries again later)
    this.far = d > 150 ? this.far + dt : 0; this.gone = !this.P.seen ? this.gone + dt : 0; if (this.far > 3.5) return this.done('far'); if (this.gone > 8) return this.done('gone');
    if (d < 40 && (this.tauntT -= dt) <= 0) { this.tauntT = 11 + rnd() * 8; this.say(pick(TAUNT), 1); } if (S.t > 70) return this.done('far');
  }
  done(how) { this.S.how = how === 'wreck' ? 'VARELA IS OUT' : 'LOST VARELA'; this.how = how; return 'beat'; }
  beaten(how) { this.how = how; }
  over(res) {
    const s = this.s, u = this.u; this.u = null; this.S = null; if (res === 'off' && !this.close) { s.met = Math.max(0, s.met - 1); if (!this.again) { this.again = 1; this.used = 0; } if (u) { u.order = null; if (this.P.inView(u.v.group.position)) u.leave = 1; else this.P.removeUnit(u); } return; } // he took another street and never saw her: she tries once more
    if (res === 'beat') { s.beat++; s.how = this.how === 'wreck' ? 'wreck' : 'far'; const t = s.beat > 3 && rnd() < 0.5 ? pick(RESPECT) : pick(LOSE[this.how] || LOSE.far); this.say(t); if (HWX.rush && HWX.rush.style) HWX.rush.style(150, 'BEAT VARELA'); if (HWX.life && HWX.life.kit) HWX.life.kit.award(this.how === 'wreck' ? 600 : 350, 6, 2, this.how === 'wreck' ? 'Wrecked the detective\'s car' : 'Lost the detective'); if (u && !u.out && !u.v.dead) { u.leave = 1; u.exit = null; u.order = null; } } else if (u) u.order = null;
  }
  write(kind) { const M = HWX.rivals && HWX.rivals.message; if (M) soon(35 + rnd() * 40, () => { if (!this.P.wanted) M(FULL, pick(TEXTS[kind]), '#d23b3b'); }); }
  // the end of the whole chase. how: sea, air, swap, foot, park, bust…
  closed(how) { const s = this.s; this.used = this.again = 0; s.chases++; if (how === 'bust' && this.u) { s.lost++; this.say(pick(WIN)); this.write('won'); } else if (this.how) this.write(this.how === 'wreck' ? 'wreck' : 'far'); if (how && RECALL[how] && (how === 'bust' || this.how !== 'wreck')) s.how = how; if (how !== 'bust' || this.u) this.how = ''; this.u = null; this.S = null; }
}
