// What stays of a chase: the numbers of this one, the line on the screen when it is over, what it pays, and what the radio says about it a little later.
import { HWX } from '../../core/hooks.js';
import { carText } from '../crime.js';
import { pick } from './crew.js';

const clock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`, many = (n, one, more) => `${n} ${n === 1 ? one : more}`;
const WORDS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'], word = (n) => WORDS[n] || String(n), Cap = (s) => s[0].toUpperCase() + s.slice(1);

export class Aftermath {
  constructor(police) { this.P = police; this.g = police.g; this.R = null; this.best = null; this.newsT = 0; this.last = null; }
  start() { const C = HWX.chase; return (this.R = { t: 0, top: this.P.wanted, dist: 0, max: 0, beat: 0, wrecks: 0, names: [], plans: [], near0: C.st.nm, cash0: C.st.cash, swaps: 0, car: this.g.player.vehicle, how: '', was: null, quiet: 0 }); }
  tick(dt) {
    if (this.newsT > 0 && (this.newsT -= dt) <= 0) this.news(); const R = this.R, P = this.P, p = this.g.player; if (!R || !P.wanted) return; R.t += dt; R.top = Math.max(R.top, P.wanted); const sp = P.speed(); if (sp < 90) { R.dist += sp * dt; R.max = Math.max(R.max, p.state === 'car' ? sp : 0); }
    if (p.state === 'car' && p.vehicle) { if (R.car && R.car !== p.vehicle) { R.swaps++; R.left = R.car; } R.car = p.vehicle; if (R.left === p.vehicle) R.left = null; } else if (p.state === 'foot' && R.car && P.seen === false) R.left = R.car; if (p.state === 'swim' || (p.state === 'craft' && p.craft && p.craft.isBoat)) R.how = 'sea'; else if (HWX.flying && HWX.flying(p)) R.how = 'air'; else if (!P.seen) { const h = P.search.hidden;  if (h === 'parked') R.how = 'park'; else if (h === 'crowd') R.how = 'foot'; else if (R.swaps) R.how = 'swap'; else R.how = 'far'; }
  }
  // you got away
  won() {
    const R = this.R, C = HWX.chase, g = this.g; this.R = null; if (!R) return; this.P.nemesis.closed(R.how || 'far'); const near = C.st.nm - R.near0; this.last = { ...R, near, won: 1 }; if (R.t < 12 && !R.beat) { g.hud.notify('You got away.'); return; }
    const pay = Math.min(2500, 40 * R.top * R.top + 70 * R.wrecks + 60 * R.beat + 12 * near + Math.min(300, R.t)), rep = Math.min(12, R.top + R.beat + Math.floor(R.wrecks / 2)), parts = [clock(R.t)];
    if (R.wrecks) parts.push(many(R.wrecks, 'police car wrecked', 'police cars wrecked')); if (R.beat) parts.push(many(R.beat, 'trap beaten', 'traps beaten')); if (near > 1 && parts.length < 3) parts.push(`${near} near misses`); if (R.max > 38 && parts.length < 4) parts.push(`${Math.round(R.max * 3.6)} km/h`);
    g.hud.big('YOU GOT AWAY', parts.join('  ·  '), true); if (HWX.life && HWX.life.kit && HWX.life.on) HWX.life.kit.award(pay, rep, 0, 'Escape ' + '★'.repeat(R.top)); else g.player.money += pay; if (R.t > 45 || R.wrecks) this.newsT = 16 + Math.random() * 10;
  }
  lost() { const R = this.R; this.R = null; if (!R) return; this.last = { ...R, near: 0, won: 0 }; this.P.nemesis.closed('bust'); if (R.t > 60 || R.wrecks > 1) this.newsT = 30; }
  gone() { if (this.R) { this.R = null; this.P.nemesis.closed(''); } }
  news() {
    const L = this.last, g = this.g; if (!L || this.P.wanted || g.state !== 'play' || g.player.state === 'dead' || (g.missions && g.missions.active)) return; this.last = null; const car = L.car && !L.car.stowed ? carText(L.car).txt : 'a car nobody can describe', s = this.P.nemesis.s, T = [];
    if (!L.won) T.push(`Police caught the driver of ${car} after ${clock(L.t)}. ${L.wrecks ? Cap(word(L.wrecks)) + ' patrol cars did not make it.' : 'The mayor is pleased.'}`);
    else {
      if (L.wrecks > 1) T.push(`${Cap(word(L.wrecks))} patrol cars are scrap tonight. The driver of ${car} is still out there.`, `The city needs ${word(L.wrecks)} new police cars. The mayor asks for donations.`); if (L.wrecks === 1) T.push(`One police car is scrap. The driver of ${car} got away.`);
      if (L.plans.some((p) => p[0] === 'ramp' && p[1] === 'beat')) T.push('A car flew over a police roadblock today. The owner of the trailer says sorry.'); if (L.plans.some((p) => p[0] === 'duel' && p[1] === 'beat')) T.push(`Detective Varela lost a chase again. ${s.beat > 2 ? 'She has stopped answering our calls.' : 'She says: “I had something in my eye.”'}`);
      if (L.names.includes('Pim')) T.push('A young officer wrecked a police car today. His mother called us. She is proud.'); if (L.names.includes('Bellamy')) T.push('Sergeant Bellamy is fine. His car is not. His pension is on the way.'); if (L.how === 'park') T.push('The police looked into two hundred parked cars today. They missed one.'); if (L.how === 'sea') T.push('The police want to buy boats now. The budget says: one paddle.'); if (!T.length) T.push(`Police lost ${car} after ${clock(L.t)}. They ask you to call. They ask nicely.`);
    }
    g.hud.subtitle(`<b>Solana Radio News</b>&ensp;${pick(T)}`, 7); if (HWX.chase) g.audio.play('radio', {});
  }
}
