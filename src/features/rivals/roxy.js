// ROXY REDLINE, street racer. She turns up beside you, says what she thinks of your car, and races you to the flag from wherever you are: three seconds after your yes.
//   first a sprint, then a longer one in which she has nitro, then for the keys of her car: and this time she has called the police on both of you
import { HWX } from '../../core/hooks.js';
import { VEHICLE_NAMES } from '../../entities/vehicles.js';
import { Racer, wayThrough, findWay, finish as wayAgain } from './racer.js';
import * as C from './common.js';

const { hyp, pick } = C, FAST = /coupe|ferrari|concept|muscle/;
export const me = {
  id: 'roxy', name: 'ROXY REDLINE', first: 'Roxy', col: '#ff4a63', job: 'Street racer', at: 'car', car: { id: 'vendetta', type: 'coupe', name: 'Vendetta', col: '#d3102a', second: '#f4f1ea', glow: '#ff2038', hot: 1.2 },
  rules: ['First to the flag.', 'Longer, and she has nitro.', 'For her car. No rules.'], pay: [[600, 8], [1200, 12], [2500, 25]],
  hello(S, v) {
    const n = VEHICLE_NAMES[v.type] || 'car', T = v.type;
    if (S.wrecked) return pick(['New bumper. Same me. You paid nothing for the old one.', 'You broke my car. I forgive you after I beat you.']);
    if (S.last === 'lost') return pick(['Back for more? I like that. I like winning, too.', 'I told everyone about last time. Everyone.']);
    if (S.last === 'fled') return pick(['Ran away from me last time. Fuel this time?', 'Still scared, or did you just forget something at home?']);
    if (S.m === 1) return 'One win and you drive like you own the street. Again. Longer.'; if (S.m === 2) return 'Last one. My keys against your pride. No rules.';
    return /bus|truck|van/.test(T) ? `A ${n}. Does it come with a retirement plan?` : /taxi/.test(T) ? 'Taxi! Take me to the finish line. Slowly, as always.' : /police/.test(T) ? 'A police car. Cute. Does it do anything but parking?' : FAST.test(T) ? `Nice ${n}. Shame about the driver.` : pick([`My aunt has a ${n}. She drives it faster.`, 'That thing has cup holders, right? Hold your cup.']);
  },
  yes: ['Race her', 'Race her again', 'Race for her car'],
  won: ['Fine. Fine! The light was red for me.', 'Twice?! I need a faster car. Or a slower you.', 'The Vendetta is yours. Treat her badly, she likes it.'], lost: ['Bye, sweetheart. Wave at my tail lights.', 'Did you stop for a coffee?', 'So close. No. Not close.'],
  hit: 'You owe me a bumper. And a hood. And a car.', bust: 'Say hi to the desk sergeant. He knows me.', gone: 'Where did you go? I was having fun.',
};

export function begin(E, S) { E.lv = S.m; }
// the player said yes: three, two, one
export function start(E, S) {
  const v = C.myCar(); if (!v) return false; const west = v.group.position.x < -790, near = (n) => (west ? n.x < -820 : n.x > -770), nodes = findWay(v, [1350, 1900, 1700][S.m], near) || findWay(v, 900, near); if (!nodes) return false; const way = wayThrough(nodes, E.rv.group.position); if (!way) return false;
  const pts = []; for (const k of way.len > 1000 ? [0.34, 0.68] : [0.5]) { let b = null; for (let i = 1; i < nodes.length - 1; i++) { const n = nodes[i]; let s = 1e9, at = 0; for (let q = 0; q < way.P.length; q += 2) { const d = hyp(way.P[q][0] - n.x, way.P[q][1] - n.z); if (d < s) { s = d; at = way.S[q]; } } const e = Math.abs(at - k * way.len); if (!b || e < b.e) b = { x: n.x, z: n.z, s: at, e }; } if (b && !pts.some((p) => hyp(p.x - b.x, p.z - b.z) < 60)) pts.push(b); }
  const e = way.P[way.P.length - 1]; pts.push({ x: e[0], z: e[1], s: way.len }); E.way = way; E.pts = pts; E.t0 = 2.6; E.st = 'count'; E.R = null; C.speak(me, pick(['Three seconds. Try to keep up.', 'On my count. I count fast.', 'Ready? No? Good.']), 2.4); return true;
}
// metres he still has to go, along the flags
const togo = (E, q) => { const p = E.F.at; return p ? hyp(p.x - q.x, p.z - q.z) * 1.12 + (E.way.len - p.s) : 0; };
export function tick(E, S, dt) {
  const v = C.myCar(), g = C.G(), r = E.rv;
  if (E.st === 'count') {
    const n = Math.ceil(E.t0 / 0.87); E.t0 -= dt; if (n > 0) C.strip.count(String(Math.min(3, n)), me.col); C.shadow(E, dt); if (n !== E.n && n > 0) { E.n = n; g.audio.play('menu', { vol: 0.9 }); } if (Math.abs(r.speed) < 2 && Math.random() < 0.5) C.smoke(r);
    if (E.t0 > 0) return ''; C.strip.count('GO', '#fff'); g.hud.later.set('rivalgo', 0.7, () => C.strip.count('')); g.audio.play('checkpoint', {}); E.st = 'race'; E.t1 = 0; E.F = new C.Flags(E.pts, me); const w = wayFrom(E, r); E.R = new Racer(r, w, { skill: [0.97, 1, 1.02][S.m] - Math.min(0.09, (S.l || 0) * 0.03), slips: [16, 21, 24][S.m] }); return '';
  }
  E.t1 += dt; if (!v) return E.t1 > 4 && (E.out = (E.out || 0) + dt) > 6 ? 'fled' : ''; E.out = 0; const q = v.group.position, h = r.group.position, mine = togo(E, q), hers = E.R.W.len - E.R.s, lead = mine - hers; // + = she is in front
  if (S.m === 2 && !E.cops && mine < E.way.len * 0.68) { E.cops = 1; C.speak(me, pick(['I may have called some friends. With sirens.', 'Oh, and I told the police where we are. Surprise!'])); g.police.raise(3); g.police.lastKnown.copy(q); }
  if (!E.said && Math.abs(lead) > 60 && E.t1 > 12) { E.said = 1; C.speak(me, lead > 0 ? pick(['Hello? Anybody back there?', 'I can see you! In my mirror. Tiny.']) : pick(['Hey! Wait! That is my line!', 'Enjoy it. I am right behind you.']), 3); } if (E.said === 1 && E.t1 > 34 && Math.abs(lead) < 18) { E.said = 2; C.speak(me, pick(['Move over, I was here first!', 'Ohh, now it is getting good.']), 2.6); }
  E.R.chase(q, lead, dt); const over = E.R.step(dt, lead); if (!E.wait && lead > 170) { E.wait = 1; C.speak(me, pick(['I stopped for a coffee. Want one?', 'Take your time. I am painting my nails.']), 2.8); } E.nos = S.m > 0 && E.R.push && Math.abs(r.speed) > 9 && !E.R.done ? 1 : 0; if (E.nos) C.flame(r); if (E.F.reach(q, 16) && E.F.done) return 'won'; if (over) return 'lost';
  const L = E.way.len; C.strip.show(me, lead > 0 ? '2nd' : '1st', `${Math.round(Math.abs(lead) / 5) * 5} m`, [1 - hers / L, 1 - mine / L]); E.x = q.x; E.z = q.z; E.blip.x = h.x; E.blip.z = h.z; if (E.t1 > 190) return 'fled'; return '';
}
const wayFrom = (E, r) => { const W = E.way, o = r.group.position, P = W.P.filter((p, i) => W.S[i] > 9); P.unshift([o.x, o.z]); return W.P.length > 6 && hyp(P[1][0] - o.x, P[1][1] - o.z) < 40 ? wayAgain(P) : W; };
export function sub(E, h) { if (E.nos) C.boost(E.rv, h, 6.5); }
