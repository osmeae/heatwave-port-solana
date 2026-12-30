// The commander: turns a chase into a story. Before, police cars arrived in a steady stream and did the same things in any order; now somebody leads them.
//   open    the call goes out, the first car looks for contact
//   run     plain pursuit: they are behind you, nothing else
//   plan    one plan (plans.js) out of a dozen, called out over the radio so that you can outthink it, and marked on the small map
//   rest    whatever came of it: the cars hang back, nobody new arrives, you can breathe
//   …run and plan again, harder; then the climax: from three stars on that is the detective (nemesis.js), below it two plans at once
//   tired   the last chance: they are out of cars and out of ideas. Now it is easy to get lost. Whoever stays anyway gets the next act
// A plan you beat, and every police car that is wrecked, `wear`s them down: the search afterwards is shorter (search.js asks `ease`).
import { HWX } from '../../core/hooks.js';
import { Ahead } from './ahead.js';
import { PLANS } from './plans.js';
import { CHIEF, pick } from './crew.js';
import { soon, soonTick } from './soon.js';

const RUN = [0, 6, 8, 8, 7, 5], REST = [0, 8, 7, 6.5, 6, 4.5], ACT = [0, 1, 2, 2, 3, 3], rnd = Math.random;
const LINES = {
  rest: ['Regroup. Everybody breathe.', 'Back to your cars. We try again.', 'Hang back. Do not lose them.', 'Who is still driving? Hands up.'],
  tired: ['We are out of cars. Somebody? Anybody?', 'I have three cars left and two have doors.', 'Last chance, people. Do not blink.', 'If we lose them now, we lose them.'],
  again: ['New shift, new cars. Go!', 'Fresh cars are here. No excuses!'],
  beat: ['How?! HOW?', 'That was a good plan. It WAS.', 'Who is paying for this?', 'I am too old for this driver.', 'Fine. Next idea.', 'Write nothing down. Nobody saw that.'],
  hit: ['Now! NOW! Get in there!', 'Got them! Close in!', 'Yes! Finish it!'],
  miss: ['They turned off. Of course they did.', 'Wrong street, people. Move!', 'They heard us. Change the channel!'],
};
export { LINES };

export class Commander {
  constructor(police, chase) {
    this.P = police; this.g = police.g; this.C = chase; this.ahead = new Ahead(police); this.marks = []; this.seenAt = {}; this.n = 0; this.log = []; this.stat = {}; this.only = null; this.reset();
  }
  reset() { this.drop(); this.phase = ''; this.t = 0; this.done = 0; this.act = 0; this.climax = 0; this.wear = 0; this.chase = null; this.tryT = 0; this.star = 0; this.quietT = 0; this.callT = 5; this.called = 0; this.nearT = 4; }
  get on() { return this.P.wanted > 0 && this.phase !== ''; }
  // the helicopter comes when the first plan has failed, not at once: until then a corner taken well is enough to be gone
  get sky() { return this.P.wanted > 3 || this.done > 0 || this.act > 0 || this.climax || this.g.player.state !== 'car' || (this.chase && this.chase.t > 45); }
  // how much shorter they search (1 = as long as ever)
  get ease() { return 1 + Math.min(1.1, this.wear * 0.17) + (this.phase === 'tired' ? 0.55 : 0); }
  get hang() { return this.phase === 'rest' || this.phase === 'tired' || !!(this.plan && PLANS[this.plan.kind].hang); } // the others stay well behind
  get hold() { return this.phase === 'rest' || this.phase === 'tired' || (!!this.plan && this.g.player.state === 'car'); } // nobody new sets off
  get pits() { return this.phase === 'run' && this.P.wanted > 3; } // pushes without a plan: only from four stars on
  say(line, pri = 3) { this.C.voice(CHIEF, line, 1, pri); }

  // ---------------- cars for a plan ----------------
  // The number of cars never grows: a plan gets what is free, and then cars that nobody sees and that are no use where they are
  hire(n) {
    const P = this.P, max = P.response.cars + (P.wanted === 1 ? 0 : P.lean || P.wanted === 2 ? 1 : 2), L = () => P.units.filter((u) => !u.v.dead && !u.out && !u.empty && !u.v.driver); let k = 0;
    while (L().length + n > max && k++ < 6) {
      const me = P.body(); let b = null, bd = 55; for (const u of L()) { const d = u.v.group.position.distanceTo(me); if (d > bd && !u.order && !u.army && !u.nemesis && !P.inView(u.v.group.position)) { bd = d; b = u; } }
      if (!b) return false; for (const c of P.cops.filter((q) => q.unit === b)) this.g.peds.removePed(c); P.removeUnit(b);
    }
    return true;
  }
  // a police car at a place of ahead.js, dark and waiting. order(u, h) drives it from now on (sixty times a second)
  put(p, yaw, order, o = {}) {
    if (!p || !(o.box ? this.ahead.freeBox(o.box, p) : this.ahead.free(p, o.room))) return null; const P = this.P, type = o.type || 'police', v = this.g.vehicles.spawn(type, p.x, p.y + 0.05, p.z, yaw, o.paint ? { paint: o.paint } : type === 'swat' ? { paint: '#16191e' } : {});
    v.isPolice = v.police = true; v.siren = !!o.siren; v.brake = 1; const u = P.makeUnit(v, o.crew ?? 2); u.order = order; u.swat = type === 'swat' ? 1 : 0; if (type === 'swat') v.health = 1800; u.d0 = Math.hypot(p.x - P.body().x, p.z - P.body().z); if (o.who) P.drivers.seat(u, o.who); return u;
  }
  // the plan is over for this car: it joins the others
  free(u) { if (u) { u.order = null; u.lured = 0; u.v.brake = 0; if (!u.out && !u.v.dead) u.v.siren = true; } }

  // ---------------- a plan begins and ends ----------------
  weigh(k, ctx) {
    const D = PLANS[k], w = this.P.wanted; if (this.only && !this.only.includes(k)) return 0; if (w < D.stars[0] || w > D.stars[1]) return 0; let s = D.w ? D.w(ctx) : 1; if (!s) return 0;
    const ago = this.n - (this.seenAt[k] ?? -99); return s * (ago < 2 ? 0.02 : ago < 4 ? 0.25 : ago < 7 ? 0.7 : 1); // what one has just seen stays away
  }
  begin(kind, quiet) {
    const p = this.g.player, W = this.ahead.way(), ctx = { W, w: this.P.wanted, D: this, P: this.P, g: this.g, sp: this.P.speed(), quiet: !!quiet }; if (p.state !== 'car' || !p.vehicle) return null;
    const L = (kind ? [kind] : Object.keys(PLANS)).map((k) => [k, kind ? 1 : this.weigh(k, ctx)]).filter((q) => q[1] > 0);
    for (let tries = 0; tries < 4 && L.length; tries++) {
      let r = rnd() * L.reduce((a, q) => a + q[1], 0), i = 0; while (i < L.length - 1 && (r -= L[i][1]) > 0) i++; const [k] = L.splice(i, 1)[0], S = { kind: k, t: 0, W, units: [], marks: [], quiet: !!quiet };
      let ok = false; try { ok = PLANS[k].begin(S, ctx); } catch (e) { console.error(e); } if (!ok) { for (const u of S.units) this.P.removeUnit(u); continue; } // (nobody has seen them yet)
      this.plan = S; this.seenAt[k] = ++this.n; if (S.line && !quiet) this.say(S.line); return S;
    }
    return null;
  }
  end(res) {
    const S = this.plan; if (!S) return; this.plan = null; this.quietT = 0; const D = PLANS[S.kind]; for (const u of S.units) if (this.P.units.includes(u) && !u.out) { if (u.rb) u.order = null; else this.free(u); } if (D.end) try { D.end.call(S, res); } catch (e) { console.error(e); }
    const q = (this.stat[S.kind] ||= { n: 0, beat: 0, hit: 0, miss: 0, off: 0 }); q.n++; q[res]++; this.log.push({ plan: S.kind, res, t: +(this.chase ? this.chase.t : 0).toFixed(1), how: S.how || '' });
    const R = this.chase; if (R) R.plans.push([S.kind, res]);
    if (res === 'beat') { this.wear += 1; if (R) R.beat++; this.C.score(S.how || D.won, 60 + 25 * this.P.wanted, 60 + 15 * this.P.wanted); }
    else if (res === 'miss') { this.wear += 0.5; this.C.score('OUTSMARTED THEM', 30, 30); }
    if (S.kind !== 'duel' && res !== 'off') soon(0.9, () => this.on && this.say(pick(LINES[res]), 2));
    if (this.climax && res !== 'off') { this.climax = 0; this.done = 0; this.act++; this.enter('tired'); soon(4.5, () => this.phase === 'tired' && this.say(pick(LINES.tired), 2)); return; }
    this.done += res === 'off' ? 0 : 1; this.enter('rest'); if (res === 'off') this.t = 2;
  }
  drop() { const S = this.plan; this.quietT = 0; if (!S) return; this.plan = null; for (const u of S.units) if (this.P.units && this.P.units.includes(u) && !u.rb) this.free(u); const D = PLANS[S.kind]; if (D.end) try { D.end.call(S, 'off'); } catch (e) { console.error(e); } }

  enter(ph) {
    this.phase = ph; const w = this.P.wanted; this.t = ph === 'run' ? RUN[w] * (0.75 + rnd() * 0.6) : ph === 'rest' ? REST[w] * (0.85 + rnd() * 0.4) : ph === 'tired' ? 26 : ph === 'open' ? 26 : 0; this.tryT = 0; if (ph === 'tired' && this.C.heliHome) this.C.heliHome();
  }

  // ---------------- every frame ----------------
  tick(dt) {
    const P = this.P, p = this.g.player, w = P.wanted; soonTick(dt);
    if (!w) { if (this.phase) this.reset(); return; }
    if (!this.phase) { this.reset(); this.chase = P.after ? P.after.start() : null; this.enter('open'); this.star = w; }
    if (w > this.star) { this.star = w; if (this.phase === 'rest' || this.phase === 'tired') this.enter('run'); } // new trouble wakes them up
    const S = this.plan, car = p.state === 'car' && !!p.vehicle && !p.vehicle.turret;
    if (S) {
      S.t += dt; let r = 'off'; if (S.u && !S.u.nemesis && !P.units.includes(S.u)) r = 'miss'; else if (car && p.state !== 'dead') { try { r = PLANS[S.kind].tick(S, dt, this); } catch (e) { console.error(e); r = 'off'; } } if (!r && S.t > (PLANS[S.kind].max || 32)) r = 'off';
      if (!r && !S.go && !S.lit) { S.idle = P.speed() < 4 ? (S.idle || 0) + dt : 0; if (S.idle > 5 || S.t > 24) r = 'off'; } // he does not come this way at all: think of something else
      if (r === 'miss' && S.t < 2.6) r = 'off'; // he turned off before the order was even out: that was no trick of his
      if (r) this.end(r); return;
    }
    if (P.pull.busy || P.surrendering) return;
    const near = P.seen && P.closest < 60; if (this.phase === 'open') { this.t -= dt; if (near || this.t <= 0) this.enter('run'); else if (!P.seen) { this.calls(dt); this.closer(dt); } return; }
    if (this.phase === 'run') {
      if (P.seen || P.searchT < 4) this.t -= dt; if (this.t > 0 || !car || (!P.seen && P.searchT > 7)) return; if ((this.tryT -= dt) > 0) return; this.tryT = 0.7;
      if (this.done >= ACT[w]) this.climax = 1; if (this.climax && w >= 3 && P.nemesis.ready() && this.begin('duel')) return; this.begin(); return;
    }
    this.t -= dt * (P.seen ? 1 : 0.6); if (this.t > 0) return;
    if (this.phase === 'rest') this.enter('run'); else { this.enter('run'); this.t = 4; if (P.seen) this.say(pick(LINES.again)); }
  }
  // Until the first contact: a car at the other end of the town does not help. When nobody is near him, one that nobody sees gives its place to one that waits nearer (police.js, lurk)
  closer(dt) {
    if ((this.nearT = (this.nearT ?? 4) - dt) > 0) return; this.nearT = 2.2; const P = this.P, me = P.body(); let b = null, bd = 170;
    for (const u of P.units) { if (u.v.dead || u.v.driver || u.out) continue; const d = u.v.group.position.distanceTo(me); if (d < 140 || u.order) return; if (d > bd && !u.deployed && !u.army && !P.inView(u.v.group.position)) { bd = d; b = u; } }
    if (!b) return; P.removeUnit(b); P.spawnT = Math.min(P.spawnT, 0.2);
  }
  // Before the first car has found him, people on the street say where he went. (A chase of three stars could be over without one policeman in sight)
  calls(dt) {
    const P = this.P, S = P.search, me = P.body(), p = this.g.player; if ((this.callT -= dt) > 0 || this.called > 2) return; this.callT = 1; const d = Math.hypot(me.x - P.lastKnown.x, me.z - P.lastKnown.z); if (d < 45 || S.hidden || P.speed() < 5 || S.inside() || !S.hiding.witness(me)) return; this.callT = 6; this.called++;
    S.told(me, P.law.suspect(), P.pace(this.v ||= me.clone())); const v = S.dir; this.C.say(`Caller: ${P.law.describe()}, ${this.C.where()}${Math.hypot(v.x, v.z) > 3 ? `, going ${this.C.dirOf(v.x, v.z)}` : ''}.`, 0, 2); P.spawnT = Math.min(P.spawnT, 0.5);
  }
  // somebody is out (drivers.js)
  wrecked(u, mine, near) { this.wear += mine ? 0.7 : 0.35; const R = this.chase; if (R) { R.wrecks++; if (u.who) R.names.push(u.who.n); } if (u.nemesis && this.P.nemesis) this.P.nemesis.beaten('wreck'); if (near && rnd() < 0.4) soon(2.6, () => this.on && this.say(pick(LINES.beat), 1)); }
}
