// What drivers do on an ordinary day, looked at five times a second for each car: they dawdle or jump at a green light, hoot at whoever sleeps in front of them, overtake on wide roads,
// flash their lights, stop to let a passenger out or to deliver something, slow down to look at the sea, and get out of the way of guns and fire. Who does what: DRIVERS in drivers.js.
import { ROADTYPES } from '../world/citygen.js';
import { change, start } from './giveway.js';

const near2 = (a, b) => (a.x - b.x) ** 2 + (a.z - b.z) ** 2;

export class Habits {
  constructor(T) { this.T = T; this.g = T.g; this.stopAt = 12; this.hootAt = -9; this.bids = []; }
  hoot(car, how, wait = 0.5) { const t = this.T.time; if (car.hornT > 0 || t - this.hootAt < wait) return false; this.hootAt = t; car.hornT = 2.2 + Math.random() * 3; this.g.audio.horn(car.v, how); return true; }

  // ---------- once per physics step, for the one that stands first at a light (called from Traffic.idm): true while he does not go although he could ----------
  asleep(car, sig, toLine) {
    if (sig === 0) { if (toLine < 4 && car.speed < 0.4) car.sawRed = 1; car.nap = undefined; return false; }
    if (!car.sawRed || car.troop) return false; const w = car.who, r = Math.random();
    if (car.nap === undefined) car.nap = w.id === 'learner' ? (r < 0.5 ? 2.5 + r * 5 : 0.9) : w.id === 'tourist' ? (r < 0.3 ? 3 : 0.8) : w.id === 'showoff' || w.id === 'cabbie' ? 0.1 : w.id === 'hurried' ? 0.2 : 0.3 + r * 0.9;
    if ((car.nap -= 1 / 60) > 0) return true; car.sawRed = 0; if (w.id === 'showoff' && car.next && car.next.turn === 'straight') { car.burst = 3.4; car.v.peel = 0.9; } return false;
  }

  tick(car, dt) { // dt: seconds since his last turn
    const T = this.T, g = this.g, v = car.v, P = car.path, w = car.who, t = T.time, me = g.player.renderPos, d2 = near2(v.group.position, me); if (!P || !w || car.cop || car.ems || car.troop) return;
    if (car.burst > 0) car.burst -= dt; if (car.cutT > 0) car.cutT -= dt; if (car.gawk > 0) car.gawk -= dt; if (v.revT > 0) v.revT -= dt; if (P.kind !== 'lane') return; const R = ROADTYPES[P.rd.type], rest = P.stopS - car.s - v.T.L / 2;

    // you point a gun at him from in front of the car
    if (d2 < 480 && !car.fear && g.player.aiming && g.player.state === 'foot' && g.player.weapon && car.v.T.L < 6 && T.tempers.armed({ pos: v.group.position })) car.fear = { x: me.x, z: me.z, t: 5, d: car.who.slow[0] * 0.5 };

    // at the red light beside you: he plays with the gas
    if (w.id === 'showoff' && car.sawRed && !(v.revT > 0) && d2 < 2500 && Math.random() < dt * 0.5) v.revT = 0.35 + Math.random() * 0.4;

    // somebody in front does not go although the light is green, or the road is free
    const i = P.cars.indexOf(car), a = P.cars[i + 1];
    if (car.speed < 0.3 && a && a.speed < 0.3 && a.s - car.s < 12) { const f = P.cars[P.cars.length - 1], open = f.nap > 0 || (f.blockedT > 1.2 && f.s - car.s < 40); car.bore = open ? (car.bore || 0) + dt : 0; if (car.bore > w.wait * 0.7) { if (this.hoot(car, car.bore > 5 ? [0.8] : Math.random() < 0.6 ? [0.12] : [0.12, 0.14])) car.bore = Math.max(0.1, w.wait * 0.7 - 2.5); } } else car.bore = 0;

    // overtaking: over into the other lane when the one in front dawdles
    const broom = a && a.sig === 2 && a.troop; if ((w.weave || broom) && P.lanes > 1 && !car.way && !car.ot && !car.gx && Math.abs(car.oc || 0) < 0.1 && car.speed > (broom ? 1.5 : 3) && rest > 48 && car.s > 14 && !(t - (car.wove || -9) < 5)) {
      const top = P.limit * car.aggr, slow = (a && a.s - car.s < 10 + car.speed * 1.6 && a.speed < top * 0.78) || (car.mine && car.speed < top * 0.7); if (slow && change(T, car, R, 9, 7)) { car.wove = t; if (w.id === 'hurried' && a && d2 < 1600) car.flash = 0.5; }
    }

    // a look at the sea, a wrong street, a pretty hotel
    if (w.id === 'tourist' && !car.way && !(car.gawk > 0) && v.group.position.x > 250 && car.speed > 5 && rest > 40 && Math.random() < dt * 0.035) car.gawk = 2 + Math.random() * 2.5;

    // stops at the side: taxis let somebody out, vans deliver
    if ((w.id === 'cabbie' || (w.id === 'worker' && v.type === 'van')) && !car.way && t > this.stopAt && d2 < 130 * 130 && d2 > 400 && car.speed > 4 && rest > 55 && car.s > 14 && (P.lanes < 2 || P.k) && !car.ot && !T.loud.length && (this.bids = this.bids.filter((c) => c.path && c.way && c.way.kind === 5)).length < 2) {
      this.stopAt = t + 16 + Math.random() * 16; const W = start(car, 5, false, null); W.slow = 0; W.dur = w.id === 'cabbie' ? 7 + Math.random() * 5 : 13 + Math.random() * 12; this.bids.push(car);
    }
  }
  // he stands: somebody gets out. Only where one can see it, and only with room for one more person
  arrived(car) {
    const g = this.g, v = car.v, W = car.way, cab = car.who.id === 'cabbie', side = -1, p = v.group.position; W.out = 1; if (car.troop || !g.peds.spawnPed || g.engine.q.hwPh || near2(p, g.player.renderPos) > 60 * 60 || g.peds.list.length > (g.engine.q.peds || 30) * 1.2) return; const f = v.forward(), at = (l, b) => ({ x: p.x + f.z * l + f.x * b, z: p.z - f.x * l + f.z * b }), W2 = v.T.W / 2;
    if (cab) { const D = at(side * (W2 + 0.55), -0.9); g.audio.play('door', { pos: p }); g.peds.spawnPed(Math.random() < 0.5 ? g.peds.civM : g.peds.civF, (q) => { q.pos.set(D.x, 0, D.z); q.y = 0; q.heading = v.yaw() - Math.PI / 2; q.onRoad = false; }).then((q) => { if (q) { g.peds.assignNearestRing(q); g.audio.play('door_close', { pos: D, wait: 0.9 }); } }); return; }
    if (v.door) v.door(1, 1.2); const D = v.doorWorld(1), back = at(W2 + 0.55, -v.T.L / 2 - 0.7), tail = at(0, -v.T.L / 2 - 0.8), kerb = at(-W2 - 3.4 + (car.oc || 0) * 0, -v.T.L / 2 - 1); const way = [back, tail, kerb, tail, back, D]; let k = 0, rest = 0; // the driver: round the back, a parcel to the pavement, and in again
    g.peds.spawnPed(['Delivery_Male_01'], (q) => { q.pos.set(D.x, 0, D.z); q.y = 0; q.heading = v.yaw() + 1.57; q.onRoad = true; q.crossY = 0; q.ring = q.line = null; q.known = true; W.man = q; q.onRemove = () => { if (W.man === q) W.man = null; }; const scared = () => g.traffic.time - g.traffic.tempers.fearAt < 2;
      q.brain = (dt) => { q.crossY = undefined; if (scared() || v.ai !== car || v.stowed) { q.brain = null; W.man = null; q.onRoad = false; g.peds.assignNearestRing(q); if (scared()) q.flee(g.player.renderPos, 12); return; } if (rest > 0) { rest -= dt; q.speed = 0; return; } const G = way[k]; if (!G) { q.onRemove = null; q.brain = null; g.peds.removePed(q); W.man = null; if (v.door) v.door(1, 0.6); return; } q.steer(dt, G.x, G.z, 1.5, 8); if (near2(q.pos, G) < 0.16) { rest = k === 1 ? 1.6 : k === 2 ? 2 : 0; k++; } }; }).then((q) => { if (q && (v.ai !== car || !car.way)) { q.brain = null; g.peds.assignNearestRing(q); } });
  }
  over(car) { const i = this.bids.indexOf(car); if (i >= 0) this.bids.splice(i, 1); }

  // a car burns in front of him, or somebody shoots: back, if the road behind is free. `m` metres, in a hurry
  flee(car, m = 16) { const T = this.T; if (car.rv > 0 || car.speed > 7 || !car.path || car.path.kind !== 'lane') return false; const free = T.behind(car); if (free < 6) return false; car.rv = Math.min(m, free - 1.5); car.rs = 6.5; car.far = 14; return true; }
}
