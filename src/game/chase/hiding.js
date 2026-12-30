// Getting lost on purpose. Out of sight, two things count:
//   where you are   a car that stands among parked cars, a car that rolls along with the others, a person in a crowd: nobody looks twice (`kind`, `k` = how well they still recognise you)
//   what you do     racing, sliding, crashing, driving on the pavement: people on the street ring the police, and the search begins again where you are now (`noise`, a tip)
// So the way out is a cool head. Before, whoever simply kept his foot down was free after twenty seconds.
import { HWX } from '../../core/hooks.js';

const flat = (a, b) => Math.hypot(a.x - b.x, a.z - b.z), rnd = Math.random;
const K = { parked: 0.12, traffic: 0.36, crowd: 0.2 }, NEAR = { parked: 9, traffic: 14, crowd: 6 }; // NEAR: whoever is further away (metres) does not recognise him at all

export class Hiding {
  constructor(police) { this.P = police; this.g = police.g; this.kind = ''; this.k = 1; this.noise = 0; this.t = 0; this.calm = 0; this.stillT = 0; this.tips = 0; this.need = 3; this.gap = 0; }
  reset() { this.kind = ''; this.k = 1; this.noise = this.calm = this.stillT = 0; this.gap = 6; }
  get close() { return this.kind ? NEAR[this.kind] : 1e9; }
  tick(dt) {
    const P = this.P; if (!P.wanted) { if (this.kind || this.noise) this.reset(); return; } if ((this.t -= dt) > 0) return; const h = 0.4; this.t = h; if (this.gap > 0) this.gap -= h;
    const p = this.g.player, car = p.state === 'car' ? p.vehicle : null, sp = P.speed(), me = P.body(); this.loud = car ? this.racket(car, sp, me) : 0; this.calm = this.loud ? 0 : this.calm + h; this.stillT = sp < 0.4 ? this.stillT + h : 0; this.kind = P.seen ? '' : this.where(p, car, sp, me); this.k = this.kind ? K[this.kind] : 1;
    if (P.seen || !car || !P.search.who) { this.noise = Math.max(0, this.noise - h * 0.5); return; }
    this.noise = this.loud && this.witness(me) ? this.noise + h * this.loud : Math.max(0, this.noise - h * 0.6); if (this.noise < this.need || this.gap > 0) return; this.tip(car, me);
  }
  // how much somebody at the kerb would talk about this car (0 = not at all)
  racket(v, sp, me) {
    const l = v.velocity(), f = v.forward(), slide = Math.abs(l.x * f.z - l.z * f.x), r = this.P.law.roadAt(me.x, me.z), lim = r ? (r.type === 'avenue' ? 15.5 : 11.5) : 9; let n = 0; if (sp > lim * 1.35 + 2) n += Math.min(1.4, sp / 24); if (slide > 4 && sp > 7) n += 0.6; if (!r && sp > 6 && me.x < 430) n += 0.5; if (v.lastImpact && performance.now() - v.lastImpact.t < 1200) n += 1; return n;
  }
  witness(me) { for (const c of this.g.traffic.cars) if (!c.cop && !c.crashed && c.path && flat(c.v.group.position, me) < 45) return true; for (const q of this.g.peds.list) if (q.alive && q.role === 'civ' && flat(q.pos, me) < 32) return true; return false; }
  tip(car, me) {
    const P = this.P, S = P.search, was = S.hide, C = HWX.chase; this.noise = 0; this.need = 3 + rnd() * 3; this.gap = 5; this.tips++; const fits = S.match() > 0.3; S.told(me, fits ? P.law.suspect() : S.who, P.pace(this.v ||= me.clone())); S.hide = was * 0.45; if (P.spawnT > 1.5) P.spawnT = 1.5;
    C.say(`Caller on ${C.where()}: ${fits ? C.desc(car) : 'some car'}, ${['driving like a lunatic', 'far too fast', 'nearly hit my dog', 'on the wrong side of everything'][Math.floor(rnd() * 4)]}.`, 0, 2);
  }
  where(p, car, sp, me) {
    if (car) {
      if (car.T.L > 9.5 || car.turret || car.isPolice) return ''; if (this.stillT > 1.2) { let n = 0; for (const v of this.g.vehicles.list) if (v !== car && !v.stowed && !v.dead && !v.isPolice && !v.driver && Math.abs(v.speed || 0) < 0.3 && !(v.ai && v.ai.path) && flat(v.group.position, me) < 9.5) n++; return n >= 1 ? 'parked' : ''; }
      if (this.calm < 3 || sp < 2.5) return ''; let n = 0; for (const c of this.g.traffic.cars) if (c.path && !c.cop && flat(c.v.group.position, me) < 62) n++; return n >= 2 && this.P.law.roadAt(me.x, me.z) ? 'traffic' : '';
    }
    if (p.state !== 'foot' || sp > 2.4 || p.weapon !== 'fists') return ''; let n = 0; for (const q of this.g.peds.list) if (q.alive && q.role !== 'cop' && q.state !== 'down' && flat(q.pos, me) < 7.5) n++; return n >= 4 ? 'crowd' : '';
  }
}
