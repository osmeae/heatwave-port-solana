// Who sits at the wheel of the cars in the street. Every driver has a character, and that is where most of the variety comes from: how close he follows, how fast he goes, how long he
// thinks, how soon he leans on the horn, what he does when a siren comes, when somebody cuts him up, rams him or points a gun at him (game/giveway.js, game/tempers.js).
// pace: share of the speed limit · gap: seconds behind the car in front · near: metres between bumpers in a queue · pull: how hard he pulls away (m/s²) · slow: seconds he thinks before he does something
// wait: seconds until he sounds the horn behind somebody who stands there · hot: how easily he loses his temper, 0 to 1 · weave: overtakes on wide roads
export const DRIVERS = {
  calm:    { share: 34, pace: 0.92, gap: 1.4, near: 2.4, pull: 1.5, slow: [0.5, 1.2], wait: 4, hot: 0.1 },
  hurried: { share: 20, pace: 1.18, gap: 0.8, near: 1.7, pull: 2.3, slow: [0.3, 0.7], wait: 1.2, hot: 0.55, weave: true },
  tourist: { share: 12, pace: 0.7, gap: 1.8, near: 3, pull: 1.1, slow: [0.8, 1.5], wait: 7, hot: 0 },
  showoff: { share: 6, pace: 1.24, gap: 0.9, near: 1.9, pull: 4.2, slow: [0.3, 0.6], wait: 1.5, hot: 0.7, weave: true },
  learner: { share: 6, pace: 0.64, gap: 2.1, near: 3.4, pull: 0.9, slow: [1, 1.5], wait: 99, hot: 0 },
  worker:  { share: 14, pace: 1.02, gap: 1.1, near: 2, pull: 1.6, slow: [0.4, 0.9], wait: 2.5, hot: 0.35 },
  cabbie:  { share: 0, pace: 1.1, gap: 0.9, near: 1.7, pull: 2.1, slow: [0.3, 0.6], wait: 1, hot: 0.4, weave: true },
  heavy:   { share: 0, pace: 0.9, gap: 1.5, near: 2.6, pull: 0.95, slow: [0.5, 1], wait: 4, hot: 0.05 },
};
const NAMES = Object.keys(DRIVERS), FAST = { muscle: 1, coupe: 1, ferrari: 1, concept: 1 };
for (const k of NAMES) DRIVERS[k].id = k;

// a character that fits the car: sports cars draw show-offs, taxis have their own kind, nobody learns to drive in a lorry
export function driverFor(type, r) {
  if (type === 'taxi') return DRIVERS.cabbie; if (type === 'bus' || type === 'truck') return DRIVERS.heavy; if (type === 'van' || type === 'pickup') return r() < 0.7 ? DRIVERS.worker : DRIVERS.calm;
  if (FAST[type] && r() < 0.62) return DRIVERS.showoff; const plain = type === 'hatch' || type === 'sedan';
  let sum = 0; for (const k of NAMES) sum += k === 'learner' && !plain ? 0 : DRIVERS[k].share; sum *= r(); for (const k of NAMES) if (!(k === 'learner' && !plain) && (sum -= DRIVERS[k].share) <= 0 && DRIVERS[k].share) return DRIVERS[k]; return DRIVERS.calm;
}
export const between = (a, r) => a[0] + (a[1] - a[0]) * r;
