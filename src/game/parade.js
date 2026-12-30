// Things worth a second look in the ordinary traffic, one at a time, every few minutes: a club of old cars out for a cruise, a black car with guards in front and behind (there is a briefcase
// on its back seat), and the street sweeper on its round. They are plain cars of the traffic (`car.troop` = the group), only the way they take and the way they keep together is decided here.
import { ROADTYPES } from '../world/citygen.js';
import { HWX } from '../core/hooks.js';
import { start } from './giveway.js';

const near2 = (a, b) => (a.x - b.x) ** 2 + (a.z - b.z) ** 2;
const CRUISE = { id: 'cruise', pace: 0.62, gap: 0.8, near: 2.2, pull: 1.3, slow: [0.4, 0.9], wait: 99, hot: 0.1 }, GUARD = { id: 'guard', pace: 1.08, gap: 0.5, near: 1.8, pull: 2, slow: [0.3, 0.5], wait: 3, hot: 0.9 }, BROOM = { id: 'broom', pace: 0.24, gap: 1.5, near: 3, pull: 0.7, slow: [0.6, 1], wait: 99, hot: 0 };
const CHROME = ['#b8232a', '#1f6f78', '#e9dfc6', '#2b4a9b', '#d98a2b', '#5b1f3a', '#7fb4a2'], BLACK = '#0b0c0f';
const KINDS = {
  classics: { who: CRUISE, step: 9.5, cars: (n) => Array.from({ length: n }, (_, i) => [i === 2 ? 'muscle' : 'classic', CHROME[(i * 3 + Math.floor(Math.random() * 2)) % 7]]) },
  limo: { who: GUARD, step: 8.5, cars: () => [['suv', BLACK], ['sedan', BLACK], ['suv', BLACK]] },
  sweeper: { who: BROOM, step: 0, cars: () => [['sweeper', undefined]] },
};

export class Parade {
  constructor(T) { this.T = T; this.g = T.g; this.now = null; this.next = 45 + Math.random() * 40; this.bag = []; this.lookT = 0; this.seen = {}; }

  // sends a group on its way: it starts where nobody looks and comes past the player
  start(kind, near = 0) {
    const T = this.T, g = this.g, me = g.player.renderPos, G = T.rescue.laneBy(me.x, me.z, 45), D = KINDS[kind]; if (!G) return null; const field = T.rescue.field(G.l), cars = D.cars(g.engine.q.hwPh ? 3 : 4 + Math.floor(Math.random() * 2)); if (cars.some(([t]) => !g.vehicles.ready(t))) return null; // (a phone is still building them)
    const need = (cars.length - 1) * D.step + 10, slow = kind === 'sweeper', L = [];
    for (const l of T.lanes) {
      const d = field.get(l); if (d === undefined || l.len < need + 16 || (l.lanes > 1 && !l.k)) continue; const s = need + (l.len - need - 14) * Math.random(), way = l === G.l ? G.s - s : d + l.len - s, x = l.ax + l.ux * s, z = l.az + l.uz * s, r2 = (x - me.x) ** 2 + (z - me.z) ** 2;
      if (way < (near || (slow ? 40 : 80)) || way > (slow ? 190 : kind === 'classics' ? 290 : 420) || r2 < 60 * 60 || r2 > 215 * 215 || l.cars.some((c) => c.s > s - need && c.s < s + 14)) continue; let hid = true; for (let i = 0; i < cars.length && hid; i++) hid = !T.hwSeen(x - l.ux * i * D.step, z - l.uz * i * D.step, 1.2); if (hid || r2 > 170 * 170) L.push({ l, s });
    }
    if (!L.length) return null; const S = L[Math.floor(Math.random() * L.length)], U = { kind, field, cars: [], way: new Map(), t: 0, toot: 3, near: 0 };
    cars.forEach(([type, paint], i) => { const c = T.spawnCar(S.l, S.s - i * D.step, { type, paint, who: D.who, troop: U }); U.cars.push(c); if (kind === 'limo' && i === 1) U.limo = c.v; });
    for (const c of U.cars) c.next = this.turnFor(S.l, c) || c.next; this.now = U; return U;
  }
  // the first one chooses the way, the others follow him: past the player first, then wherever he likes
  turnFor(lane, car) {
    const U = car.troop; if (U.way.has(lane)) return U.way.get(lane); let best = null, bd = 1e9; if (!U.past) for (const c of lane.outs) { const d = U.field.get(c.to); if (d !== undefined && d + c.to.len < bd) { bd = d + c.to.len; best = c; } }
    if (!best) { const big = car.v.T.L > 6, o = lane.outs.filter((c) => !big || c.turn !== 'right'); best = o.find((c) => c.turn === 'straight' && Math.random() < 0.75) || o[Math.floor(Math.random() * o.length)] || lane.outs[0]; } if (best) U.way.set(lane, best); return best;
  }

  // one after the other, once a second
  tick(dt) {
    if ((this.lookT -= dt) > 0) return; const h = 1 - this.lookT; this.lookT = 1; const T = this.T, g = this.g, me = g.player.renderPos, U = this.now;
    if (!U) { if ((this.next -= h) > 0 || g.state !== 'play' || (g.missions && g.missions.active) || (g.police.wanted || 0) > 2 || g.player.state === 'dead' || me.x < -700 || (HWX.interiors && HWX.interiors.zone) || !g.vehicles.ready || T.few) return; if (!this.bag.length) this.bag = ['classics', 'limo', 'sweeper'].sort(() => Math.random() - 0.5); if (this.start(this.bag[0])) { this.bag.shift(); this.next = 110 + Math.random() * 90; } else { this.bag.push(this.bag.shift()); this.next = 4; } return; }
    U.t += h; if (U.limo && !U.taken && g.player.vehicle === U.limo && g.player.state === 'car') this.briefcase(U);
    U.cars = U.cars.filter((c) => c.v.ai === c && c.path && !c.v.stowed); if (!U.cars.length || U.t > 400) { this.now = null; for (const c of U.cars) c.troop = null; return; }
    const a = U.cars[0], z = U.cars[U.cars.length - 1], d2 = near2(a.v.group.position, me); if (d2 < 45 * 45) { U.near = 1; if (!this.seen[U.kind] && U.kind === 'limo' && g.player.state !== 'dead') { this.seen.limo = 1; g.hud.notify('Black cars, dark glass. Somebody rich is in the middle one.'); } } else if (U.near && d2 > 80 * 80) U.past = 1;
    const far = U.cars.length > 1 && near2(a.v.group.position, z.v.group.position) > (12 * U.cars.length) ** 2; a.aggr = KINDS[U.kind].who.pace * (far ? 0.35 : 1); for (const c of U.cars) if (c !== a) c.aggr = Math.max(1, KINDS[U.kind].who.pace * 1.25); // the first one waits for the last one, the others close up
    if (U.kind === 'classics' && (U.toot -= h) < 0 && d2 < 40 * 40) { U.toot = 14 + Math.random() * 12; U.cars.forEach((c, i) => { if (Math.random() < 0.7) g.audio.horn(c.v, [0.02 + 0.1 * (i % 2), 0.12]); }); }
    if (U.kind === 'sweeper') this.sweep(U, a, h);
  }

  // slowly along the kerb with the beacon on. On a narrow street it pulls in when a queue has formed behind it, and lets everybody past
  sweep(U, a, h) {
    const P = a.path, lane = P.kind === 'lane', R = lane && ROADTYPES[P.rd.type]; a.aggr = lane ? BROOM.pace * (P.lanes > 1 ? 1 : 1.3) : 0.6; a.broom = lane && a.speed > 0.5; if (a.way) return; a.sig = 2; if (!lane) return; a.yo = -Math.max(0, R.lw / 2 - a.v.T.W / 2 - 0.12);
    let n = 0; for (const c of P.cars) if (c.s < a.s && a.s - c.s < 34 && c.speed < 4.5) n++; U.queue = n ? (U.queue || 0) + h * n : 0; if (P.lanes < 2 && U.queue > 6 && P.stopS - a.s > 40 && a.s > 12) { U.queue = 0; const W = start(a, 5, false, null); W.slow = 0; W.dur = 6; }
  }

  // the brushes turn up a little dust. (every frame, only near by)
  dust(dt) {
    const U = this.now, a = U && U.kind === 'sweeper' && U.cars[0]; if (!a || !a.broom || a.v.stowed || near2(a.v.group.position, this.g.player.renderPos) > 1600 || Math.random() > dt * 9) return;
    const p = a.v.group.position, f = a.v.forward(), s = Math.random() < 0.7 ? -1 : 1, V = (this.V ||= p.clone()), W = (this.W ||= p.clone()); V.set(p.x + f.z * s * 1.25 + f.x * 0.3, 0.12, p.z - f.x * s * 1.25 + f.z * 0.3); W.set(f.z * s * 0.7 + (Math.random() - 0.5) * 0.4, 0.25 + Math.random() * 0.3, -f.x * s * 0.7 + (Math.random() - 0.5) * 0.4); this.g.fx.smoke.emit(V, W, 1.1 + Math.random() * 0.7, 0.22, 1, [0.62, 0.56, 0.46, 0.2], [0.68, 0.62, 0.52, 0], 0.9, -0.05);
  }

  // you sit in the limousine: the money is yours, and the guards are not amused
  briefcase(U) {
    const g = this.g, T = this.T; U.taken = 1; if (HWX.life && HWX.life.award) HWX.life.award(900 + Math.round(Math.random() * 14) * 50, 8, 8, 'Briefcase on the back seat'); g.hud.notify('"Stop that car! My papers are in there!"');
    for (const c of [...U.cars]) { const v = c.v; if (v === U.limo || v.ai !== c || v.dead || g.engine.q.hwPh) continue; v.makeDynamic(); const M = v.ai; if (!M || !M.mind) continue; M.by = U.limo; M.who = GUARD; M.st = 'mad'; M.t = M.n = M.far = 0; M.hits = 6; M.long = 55; }
  }
}
