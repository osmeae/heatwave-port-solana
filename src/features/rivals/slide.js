// KAITO SLOW, drifter. He never hurries. He slides up, bows, and asks who has more style: whoever has made more points with daring moves when the time is up.
//   first 45 seconds, then a minute against much more, then "one breath": a single chain that must not break
import { HWX } from '../../core/hooks.js';
import { Racer, wayThrough, findWay } from './racer.js';
import * as C from './common.js';

const { pick } = C;
export const me = {
  id: 'kaito', name: 'KAITO SLOW', first: 'Kaito', col: '#b18bff', job: 'Drifter', at: 'car', car: { id: 'lavendel', type: 'muscle', name: 'Lavender', col: '#5a2fd0', second: '#e9dcff', glow: '#9a5cff', hot: 1.4 },
  rules: ['More style points in 45 seconds.', 'One minute. He is awake now.', 'One chain, one breath: 2,000 without a crash.'], pay: [[600, 8], [1200, 12], [2500, 25]],
  hello(S) { if (S.wrecked) return 'The dent is beautiful. I named it after you.'; if (S.last === 'lost') return 'You were loud last time. Style is quiet. Try again.'; if (S.last === 'fled') return 'You left before the tea was ready.'; return ['Fast is easy. Beautiful is hard. Show me beautiful.', 'You learned something. Now forget it and slide.', 'Last lesson. One chain. One breath. If it breaks, you break.'][S.m]; },
  yes: ['Show him', 'Show him more', 'One breath'], won: ['Hm. My tyres are crying. Happy tears.', 'The street bowed to you. I saw it.', 'Take Lavender. She only knows sideways.'], lost: ['Much noise, little rain.', 'The road was willing. You were not.', 'It broke. So does everything. Come back.'],
  hit: 'You drove into my peace. And my door.', bust: 'The police have no style. But they have you.', gone: 'You left in the middle of a sentence. It was a good one.',
};
const LEN = [45, 60, 100], HIS = [650, 2300, 0], ONE = 2000, need = (S) => ONE - Math.min(600, (S.l || 0) * 200); // he asks less of somebody who has lost before

export function start(E, S) {
  const v = C.myCar(); if (!v) return false; E.st = 'duel'; E.left = LEN[S.m]; E.all = LEN[S.m]; E.his = 0; E.mine = 0; E.top = 0; E.R = null; E.t1 = 0; const R = HWX.rush; R.chain.bank(); E.off = R.on((t, m) => { if (t === 'bank' || t === 'lost') { E.mine += m.score; E.top = Math.max(E.top, t === 'bank' ? m.score : 0); if (t === 'lost' && S.m === 2) E.broke = 1; } }); C.speak(me, S.m === 2 ? 'Breathe in.' : 'Begin. No hurry. Well, a little hurry.', 2.4); return true;
}
export function tick(E, S, dt) {
  const v = C.myCar(), g = C.G(), r = E.rv; E.t1 += dt; if (!v) { if ((E.out = (E.out || 0) + dt) > 7) return 'fled'; } else E.out = 0; const c = HWX.rush.chain, now = E.mine + c.score;
  // he slides through the same streets, near you, round every corner with the tail out
  if (!E.R || E.R.done) { const nodes = findWay(r, 900, (n) => (r.group.position.x < -790 ? n.x < -820 : n.x > -770)), w = nodes && wayThrough(nodes, r.group.position); E.R = w ? new Racer(r, w, { skill: 0.92, slips: 99 }) : null; }
  if (E.R) { const far = v ? r.group.position.distanceTo(v.group.position) : 0; E.R.step(dt, far > 160 ? 120 : 0); const slip = Math.abs(r.steer) > 0.75 && r.speed > 8; if (slip) { r.handbrake = r.speed > 9 && (E.hb = ((E.hb || 0) + dt) % 0.9) < 0.3; r.throttle = 1; r.brake = 0; if (Math.random() < 0.6) C.smoke(r); } } else C.kit().drive(r, (E.A ||= { pts: [[r.group.position.x, r.group.position.z]], i: 0 }), dt, 10);
  E.left -= dt; const k = 1 - Math.max(0, E.left) / E.all; if (HIS[S.m]) { const w = HIS[S.m] * (1 - Math.min(0.3, (S.l || 0) * 0.1)), jump = Math.floor(k * 9) / 9 + (k * 9 % 1 > 0.55 ? (((k * 9) % 1) - 0.55) / 0.45 / 9 : 0); E.his = w * Math.min(1, jump); } // his points come slide by slide
  E.x = v ? v.group.position.x : E.x; E.z = v ? v.group.position.z : E.z; E.blip.x = r.group.position.x; E.blip.z = r.group.position.z; const T = Math.max(0, Math.ceil(E.left)), n = (x) => Math.round(x).toLocaleString('en-US');
  if (S.m === 2) { C.strip.show(me, `${T}`, `${n(c.score)} / ${n(need(S))}`, [k, Math.min(1, c.score / need(S))]); if (c.on && c.score >= need(S)) return 'won'; if (E.broke) return 'lost'; if (E.top) { if (E.top > 60 && E.t1 - (E.sigh ?? -99) > 14) { E.sigh = E.t1; C.speak(me, pick(['You breathed out. Again.', 'So short a breath. Once more.', 'The chain is a river. Do not stop it.']), 2.2); } E.top = 0; } if (E.left <= 0 && !c.on) return 'lost'; if (E.left < -20) return 'lost'; return ''; }
  C.strip.show(me, `${T}`, `${n(now)} : ${n(E.his)}`, [E.his / HIS[S.m], now / HIS[S.m]]); if (E.left <= 0 && (!c.on || E.left < -12)) return now > E.his ? 'won' : 'lost'; if (!E.said && k > 0.5) { E.said = 1; C.speak(me, now > E.his ? pick(['Oh. You brought a paintbrush.', 'Interesting. I will wake up.']) : pick(['Slower. You will be faster.', 'The corner is your friend. Hug it.']), 2.6); } return '';
}
export function end(E) { if (E.off) E.off(); E.off = null; }
export function sub() {}
