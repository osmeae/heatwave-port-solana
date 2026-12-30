// BORIS "THE INVOICE" KELLER, bounty hunter in an armoured car. He comes when your heat is high, unasked, and collects. Bullets bounce off, he is heavier and he never gets tired; from the second time on he may block your road:
// he can only be beaten cleverly. Every hard crash he makes (a wall, a truck, his own sister's car) costs him one of three plates. He honks and charges in a straight line: step aside at the last moment.
// Oil, the shock horn and explosions help, deep water ends it at once. If he pins you, he takes a tenth of your cash and leaves.
import * as THREE from 'three';
import { HWX } from '../../core/hooks.js';
import * as C from './common.js';

const { hyp, pick, cl } = C, V = () => new THREE.Vector3(), _a = V();
export const me = {
  id: 'boris', name: 'BORIS "THE INVOICE"', first: 'Boris', col: '#f0b429', job: 'Bounty hunter', at: 'car', wild: true, car: { id: 'ledger', type: 'suv', name: 'Ledger', col: '#0c0c10', second: '#d9a31a', glow: '#ffb52e', hot: 1.6, tough: 0.3 },
  rules: ['His armour breaks only when he crashes. Dodge!', 'He kills your nitro when he is close.', 'Two of them. Make them meet.'], pay: [[800, 10], [1500, 14], [3000, 28]],
  hello(S) { if (S.wrecked || S.last === 'won') return S.m === 2 ? 'Good evening. This time I brought my sister. Family rates.' : 'Good evening. There is a new invoice. The old car is on it.'; if (S.last === 'lost') return 'Good evening. It is the first of the month again.'; if (S.last === 'fled') return 'Good evening. You left without paying. That costs extra.'; return 'Good evening. My name is Keller. You are overdue.'; },
  won: ['I will... send this... to accounting.', 'Three plates. Nine thousand each. I weep.', 'Paid in full. The Ledger is yours. The tyres are on credit.'], lost: ['Thank you for your payment. Drive safely.', 'A pleasure doing business.', 'Family dinner is on you tonight.'], hit: 'My lawyer calls it vandalism. I call it Tuesday.', bust: 'The police took my customer. How rude.', gone: 'You left without paying. There is now a late fee.',
};
export const names = ['Male_Adult_06', 'Male_Adult_01'];
function charge(E, B, dt, S) { // one armoured car: aims where you will be, charges, overshoots, turns round
  const v = B.v, t = C.myCar() || null, g = C.G(), o = v.group.position, P = t ? t.group.position : g.player.renderPos, l = t ? t.body.linvel() : { x: 0, z: 0 }, d = hyp(P.x - o.x, P.z - o.z), sp = v.speed; if (v.body.isSleeping()) v.body.wakeUp(); v.health = 1000; if (v.flats) v.fixTyres();
  if (B.wait > 0) { B.wait = d < 58 ? 0 : B.wait - dt; C.kit().park(v); return d; } // he stands across your road and lets you come
  const lead = cl(d / 30, 0, 1.15), tx = P.x + l.x * lead, tz = P.z + l.z * lead, yaw = v.yaw(), m = Math.atan2(Math.sin(Math.atan2(tx - o.x, tz - o.z) - yaw), Math.cos(Math.atan2(tx - o.x, tz - o.z) - yaw));
  if (v.oily > 0 || B.daze > 0) { B.daze = Math.max(0, (B.daze || 0) - dt); v.throttle = 0.3; v.steer = Math.sin(E.t1 * 5); v.brake = 0; return d; }
  if (Math.abs(sp) < 1.3) { if ((B.st = (B.st || 0) + dt) > 1.1) { B.st = 0; B.back = 1.1 + Math.random() * 0.6; } } else B.st = 0; // against a wall: out backwards
  if (B.back > 0) { B.back -= dt; v.throttle = -1; v.steer = -Math.sign(m); v.brake = 0; B.push = 0; return d; }
  if (d > 75) { const A = (B.A ||= { pts: [], i: 0 }); if ((A.rt = (A.rt || 0) - dt) <= 0) { A.rt = 0.9; const T = g.traffic, r = T.route(T.nearestNode(o), T.nearestNode(P)); A.pts = (r && r.length > 1 ? C.kit().lanePts(r, true) : []).concat([[P.x, P.z]]); A.i = 0; } C.kit().drive(v, A, dt, 48); B.push = Math.abs(m) < 0.4 ? 1 : 0; return d; }
  // the bull: lined up and near enough he honks, puts his head down and goes straight on, wherever that ends. This is the moment to step aside
  if (B.rush > 0) { B.rush -= dt; const e = Math.atan2(Math.sin(B.dir - yaw), Math.cos(B.dir - yaw)); v.throttle = 1; v.brake = 0; v.handbrake = false; v.steer = cl(e * 2.2, -0.4, 0.4); B.push = 1.8; if (Math.random() < 0.5) C.flame(v); return d; } B.rest = Math.max(0, (B.rest || 0) - dt);
  if (d < 42 && d > 10 && Math.abs(m) < 0.3 && sp > 6 && B.rest <= 0) { B.rush = 1.5 + d / 34; B.dir = Math.atan2(tx - o.x, tz - o.z); B.rest = B.rush + 2.4; g.audio.horn(v); return d; }
  // behind him already? Out with the handbrake and round
  v.steer = cl(m * 2.4, -1, 1); const away = Math.abs(m) > 1.5; v.handbrake = away && sp > 9; v.throttle = away && sp > 14 ? 0 : 1; v.brake = away && sp > 16 ? 0.7 : 0; B.push = Math.abs(m) < 0.3 && d > 7 ? 1 : 0; return d;
}
function plate(E, B, S) { // one more off
  if (E.t1 - (E.at ?? -9) < 2 || E.pl <= 0) return; E.at = E.t1; E.pl--; B.daze = 1.4; const g = C.G(), p = B.v.group.position; g.audio.play('clang', { pos: p, vol: 1 }); g.audio.play('crunch', { pos: p, vol: 0.8 }); g.fx.sparks(p.clone().setY(p.y + 0.9), 34); g.cam.shake(0.3); if (HWX.chase && HWX.chase.crumple && E.pl === 0) HWX.chase.crumple(B.v); HWX.rush.style(70, 'ARMOUR OFF'); if (E.pl > 0) C.speak(me, E.pl === 2 ? pick(['That was a wall. Not you. Noted.', 'Ah. Company property.']) : pick(['Please stop standing in front of hard things!', 'One plate left. I am counting. I always count.']), 2.6);
}
export function begin(E, S) {
  const v = C.myCar(); if (!v) return false; const cut = S.m > 0 && Math.random() < 0.6 ? C.ahead() : null, s = cut || C.behind(55, 150); if (!s) return false; const K = C.kit(), mk = (x, z, yaw) => { const c = K.mkCar(me.car.type, x, z, yaw, me.car.col); HWX.toys.dress(c, me.car); c.hwFoe = true; c.hot = 1.35; E.cars.push(c); const B = { v: c }; E.B.push(B); C.crew(E, c, names); return B; }; E.B = []; mk(s.x, s.z, s.yaw).wait = cut ? 9 : 0; E.rv = E.B[0].v; if (S.m === 2) { const q = C.behind(85, 190); if (q) mk(q.x, q.z, q.yaw); } E.pl = 3; E.t1 = 0; E.x = s.x; E.z = s.z; E.st = 'hunt'; E.pin = 0; return true;
}
export function start() { return true; }
export function tick(E, S, dt) {
  const g = C.G(), v = C.myCar(), P = v ? v.group.position : g.player.renderPos; E.t1 += dt; E.x = P.x; E.z = P.z; if (!E.hi && E.B[0].v.group.position.distanceTo(P) < 60) { E.hi = 1; C.speak(me, me.hello(S), 4.4); g.audio.horn(E.B[0].v); } if (E.hi === 1 && E.t1 > 9) { E.hi = 2; g.hud.subtitle(S.m === 2 ? 'Two armoured cars. <b>Make them hit each other.</b>' : '<b>He honks, then he charges.</b> Step aside: three crashes break his armour.', 4.4); }
  let near = 1e9; for (const B of E.B) { const c = B.v; if (c.stowed) continue; near = Math.min(near, charge(E, B, dt, S)); if ((c.hwW && c.hwW.s > 0.5) || c.group.position.y < -1.6) { E.pl = 0; HWX.rush.style(120, 'GONE SWIMMING'); } }
  if (S.m > 0 && near < 26 && v) { if (HWX.toys.nitro.tank > 2 && !E.emp) { E.emp = 1; C.speak(me, 'Nitro is not tax deductible. I switched it off.', 2.8); } C.drainNitro(dt, 60); }
  E.blip.x = E.B[0].v.group.position.x; E.blip.z = E.B[0].v.group.position.z; C.strip.show(me, '', near > 900 ? '' : `${Math.round(near / 5) * 5} m`, null, E.pl); if (E.pl <= 0) return 'won';
  // pinned: he stands against you and you do not move
  E.pin = near < 5.2 && (!v || Math.abs(v.speed) < 1.8) ? E.pin + dt : Math.max(0, E.pin - dt * 0.7); if (E.pin > 3.2) { const p = g.player, take = Math.min(2500, Math.round(p.money * 0.1)); p.money -= take; g.hud.notify(`Boris took $${take.toLocaleString('en-US')}.`, 'bag'); return 'lost'; }
  // you think you have lost him: twice he knows a shorter way and stands across the next street
  if (near > 230 && v && (E.cuts || 0) < 2 && (E.gone = (E.gone || 0) + dt) > 4) { E.gone = 2; const q = C.ahead(90, 200), c = E.B[0]; if (q && !g.traffic.hwSeen(c.v.group.position.x, c.v.group.position.z, 1.2)) { E.cuts = (E.cuts || 0) + 1; E.gone = 0; C.place(c.v, q.x, q.z, q.yaw); c.wait = 9; c.back = c.rush = 0; C.speak(me, pick(['There is always a shorter way. It costs extra.', 'You turned left. I knew you would turn left.']), 3); } } else if (near < 200) E.gone = 0;
  if (near > 330) { if ((E.lost = (E.lost || 0) + dt) > 9) return 'fled'; } else E.lost = 0; return E.t1 > 200 ? 'fled' : '';
}
// what he runs into (called from game's impact hook)
export function impact(E, S, car, dv, other) {
  const B = E.B && E.B.find((b) => b.v === car); if (!B || E.st !== 'hunt') return; const you = C.G().player.vehicle; if (other && other === you) return; const twin = other && E.B.some((b) => b.v === other); if (dv < (twin ? 5 : 7.5)) return; const P = you ? you.group.position : C.G().player.renderPos, q = B.v.group.position; if (!twin && !(B.rest > 0) && hyp(P.x - q.x, P.z - q.z) > 42) return; // what he runs into far behind you is not your doing
  plate(E, B, S); if (twin && !E.met) { E.met = 1; C.speak(me, 'Ingrid! Look where you are going!', 2.4); } if (E.pl <= 0) E.pl = 0;
}
export function blast(E, S, pos, r) { for (const B of E.B || []) if (B.v.group.position.distanceTo(pos) < r) plate(E, B, S); }
export function end(E) { for (const B of E.B || []) { B.v.hwFoe = false; } }
export function sub(E, h) { for (const B of E.B || []) if (B.push) C.boost(B.v, h, 3.2 * B.push); void _a; }
