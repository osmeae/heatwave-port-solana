// The story jobs of game/missions.js and missions2.js, told a little better: somebody reacts, something turns on the way, and the one who sent him says what came of it.
import { HWX, g, P, far, lane, car, chase, okCar, park, S, L } from './kit.js';

const DONE = {
  joyride: ['Mara Quell', '"He is back from lunch. He is hugging the parking meter. Beautiful work."'], wheelman: ['Mara Quell', '"Only one in the world, and it is in MY garage. I sleep in it tonight."'], heat: ['Mara Quell', '"They are still looking. In the wrong town. You are fast."'],
  docks: ['Mara Quell', '"My docks. My boats. My smell of fish. Take his rifle, he will not need it."'], highground: ['Mara Quell', '"Varga cancelled dinner for three. I heard why."'], witness: ['Inez Roca', '"The lawyers have biscuits. I tell them everything. Thank you."'],
  tiderunner: ['Captain Odile Marsh', '"His cash floats past my window. I use a net. Your share is dry."'], skydrop: ['Dr. Lena Abara', '"It beats! It actually beats! You just saved a grumpy old man."'], redeye: ['Mara Quell', '"Seven rings. My last pilot found four. And a chimney."'],
  lastlevel: ['Mara Quell', '"Bulletproof AND heated seats? Varga has taste. Had."'], turf: ['Mara Quell', '"The plaza is ours. Somebody plays the trumpet already. Listen!"'],
};
const say = (who, line, sec = 5) => g().hud.subtitle(`<b>${who}</b>&ensp;${line}`, sec);
// what happens on the way: id → list of [when(a), what(a, B)], each once
const BEATS = {
  joyride: [
    [(a) => a.stage === 1, (a, B) => { const q = a.car.doorWorld(1), f = a.car.forward(), e = S().person(q.x - f.x * 9 + 3, q.z - f.z * 9, { side: 'ally', model: 'Business_Male_06', brain: (e, dt) => { const c = a.car.group.position; if (B.t0 === undefined) B.t0 = B.t; if (B.t - B.t0 < 14) S().moveTo(e, dt, c.x, c.z, 5.6, true); else { e.speed *= 0.9; if (!B.sat) { B.sat = 1; e.c.playGesture('m_gestic_talk_angry_01', true, 0.3); } } } }); B.owner = e; B.say = [1.2, 'The owner', '"HEY! That is not... I was only getting a SANDWICH!"']; }],
    [(a) => a.cp === 6, (a, B) => { const n = lane(60, 140, { ahead: -1.4, hide: 1, room: 6 }) || lane(60, 220, { hide: 1 }); if (n) { B.hunt = car(B, 'suv', n, { paint: '#17191c', hp: 1000 }); B.hunt.v.body.setLinvel({ x: Math.sin(n.yaw) * 15, y: 0, z: Math.cos(n.yaw) * 15 }, true); } say('The owner', '"My brother has a car too, you know! A BIG one!"'); }],
    [(a) => a.cp === 11, () => say('Mara Quell', '"Three more corners. He is on the phone to his insurance. Smile."')],
  ],
  wheelman: [[(a) => a.stage === 1 && a.t > 25, () => say('Mara Quell', '"It has a tracker, by the way. Did I not say? Drive."')], [(a) => a.stage === 1 && far(a.garage) < 260, () => say('Mara Quell', '"I can hear it from here. It sounds expensive."')]],
  heat: [[(a) => a.t > 9, () => say('Mara Quell', '"Corners, alleys, a car park. They cannot follow what they cannot see."')], [(a) => a.t > 55, () => say('Mara Quell', '"Still alive? I had a bet on forty seconds."')]],
  docks: [[(a) => a.st === 1, () => say('Teo Varga', '"Who is that? WHO IS THAT? Shoot him! Then ask him!"')]],
  highground: [[(a) => a.alarm, () => say('Mara Quell', '"They heard you. Now it is a race."')]],
  tiderunner: [[(a) => a.meter > 0.55, () => say('Captain Odile Marsh', '"Closer! I can see him sweat from here!"')]],
  skydrop: [[(a) => a.st === 1 && a.t > 20, () => say('Dr. Lena Abara', '"Gently, please. It is a heart, not a football."')]],
};
let B = null, tail = null;
export function finished(def, ok) { // the last word, and the name he makes for himself
  if (def.call || !DONE[def.id]) return; if (!ok) return; L().award(0, 12, 0, 'Story'); if (HWX.rush && HWX.rush.style) HWX.rush.style(200, 'Story job done'); tail = { t: 0.5, l: DONE[def.id] };
}
HWX.tick.push((G, dt) => {
  if (G.state !== 'play') return; if (tail && (tail.t -= dt) <= 0) { say(...tail.l, 6); tail = null; }
  const a = G.missions && G.missions.active; if (B && B.a !== a) { for (const R of B.cars) park(R); if (B.owner && G.peds.list.includes(B.owner)) S().letGo(B.owner); B = null; } if (!a) return; const l = BEATS[a.def.id]; if (!B) { if (!l) return; B = { a, t: 0, i: 0, cars: [] }; }
  B.t += dt; if (B.i < l.length && G.deathT === undefined && l[B.i][0](a)) { try { l[B.i][1](a, B); } catch (x) { console.error(x); } B.i++; } if (B.say && (B.say[0] -= dt) <= 0) { say(B.say[1], B.say[2]); B.say = null; }
  const R = B.hunt; if (R) { if (!okCar(R.v)) { B.hunt = null; return; } const v = P().vehicle; if (v) { const q = v.group.position, w = v.velocity(); chase(R, { x: q.x, z: q.z, vel: w }, dt, 30, 0.3); } if (R.c) { R.c.drive = R.v.gripPoints(); R.c.update(dt); } }
});

