// How every car drives, in numbers a person can check with tests/handling.js. The physics itself is in carphysics.js.
//   grip   cornering at full steering on dry road, in g        brake  full braking, in g
//   tail   rear grip / front grip: 1.2 = very safe, 1.05 = the tail steps out easily
//   roll, dive, squat   degrees the body leans at full cornering / full braking / 0.5 g of pulling away
//   hz, damp   how the body moves on its springs: bounces per second, and how fast that dies (0.45 = one soft rebound)
//   slipF, slipR   slip angle of the best grip in degrees (small = sharp, large = lazy)
//   zero100, top   seconds from 0 to 100 km/h and top speed in km/h: engine power and air drag are worked out from these two
//   deep, fade, hang   a drift with the gas down: deepest slide angle in degrees with the key held, degrees per second lost with the key up,
//          and how loose the gas keeps the tail (0 = the front wheels pull the car straight again)
//   circle   radius in metres of the tightest turn, measured at the outer front wheel (like in a car brochure)
const NORMAL = { grip: 1.4, brake: 1.13, tail: 1.16, roll: 2.9, dive: 2.1, squat: 1.1, hz: 1.6, damp: 0.46, slipF: 7.6, slipR: 6.4, zero100: 7, top: 175, circle: 5.8, lift: 0.0004 };
const SPORT = { ...NORMAL, grip: 1.8, brake: 1.36, tail: 1.14, roll: 2, dive: 1.6, squat: 1, hz: 2.05, damp: 0.52, slipF: 6.6, slipR: 5.8, circle: 5.9, lift: 0.0009 };
const TRUCK = { ...NORMAL, grip: 1.07, brake: 0.86, tail: 1.2, roll: 3.4, dive: 2.3, squat: 1.3, hz: 1.5, damp: 0.5, slipF: 8.6, slipR: 7.2, circle: 6.4, lift: 0.0002 };

const DRIFT = { rwd: { deep: 42, fade: 2, hang: 0.8, swing: 1.6, whip: 0, wide: 0, burn: 1.1 }, awd: { deep: 28, fade: 6, hang: 0.75, swing: 1.6, whip: 0, wide: 0.16, burn: 1.05 }, fwd: { deep: 12, fade: 20, hang: 0, swing: 2.1, whip: 26, wide: 0, burn: 0 } };

const HEAVY = { deep: 16, fade: 12, hang: 0.25 }; // lorries and buses had the pull of a saloon car (0-100 in 6.6 s) and slid like one

const CARS = {
  sedan: { zero100: 6.8, top: 176 },
  taxi: { grip: 1.36, brake: 1.09, roll: 3.2, zero100: 7.4, top: 168 },
  police: { grip: 1.5, brake: 1.18, roll: 2.4, hz: 1.8, zero100: 4.4, top: 208 },
  hatch: { grip: 1.42, brake: 1.15, roll: 3, zero100: 7.1, top: 158, circle: 5.3 },
  suv: { ...TRUCK, grip: 1.2, brake: 1.02, roll: 3.4, zero100: 7.4, top: 166, circle: 6 },
  muscle: { grip: 1.42, brake: 1.13, tail: 1.07, roll: 2.8, squat: 1.8, zero100: 3.9, top: 214, circle: 6 },
  coupe: { ...SPORT, grip: 1.75, brake: 1.32, zero100: 3.1, top: 236 },
  ferrari: { ...SPORT, grip: 1.9, brake: 1.36, tail: 1.12, roll: 1.7, dive: 1.4, zero100: 2.6, top: 280 },
  concept: { ...SPORT, grip: 1.95, brake: 1.36, tail: 1.18, roll: 1.6, dive: 1.3, zero100: 2.7, top: 270 },
  pickup: { ...TRUCK, grip: 1.09, brake: 0.85, tail: 1.15, zero100: 8.2, top: 158, circle: 7 },
  jeep: { ...TRUCK, grip: 1.22, brake: 0.98, roll: 3.2, zero100: 8, top: 148, circle: 6.6 },
  mtruck: { ...TRUCK, ...HEAVY, grip: 0.95, brake: 0.74, roll: 3, hz: 1.4, zero100: 24, top: 104, circle: 9.4 },
  tank: { ...TRUCK, grip: 1.05, brake: 0.95, roll: 1.2, dive: 1.6, squat: 1.6, hz: 1.35, damp: 0.7, zero100: 40, top: 64, circle: 9 },
  van: { ...TRUCK, grip: 1.04, brake: 0.83, roll: 3.5, zero100: 12, top: 142, circle: 6.9 },
  estate: { grip: 1.36, brake: 1.1, zero100: 7.6, top: 172 },
  cuv: { grip: 1.32, brake: 1.08, roll: 3.2, zero100: 8.2, top: 162, circle: 5.7 },
  classic: { grip: 1.17, brake: 0.92, tail: 1.1, roll: 4.4, dive: 3, squat: 2, hz: 1.25, damp: 0.36, slipF: 9, slipR: 7.8, zero100: 8.8, top: 158, circle: 6.4 }, // long, soft and heavy
  truck: { ...TRUCK, ...HEAVY, grip: 0.93, brake: 0.76, roll: 3.2, hz: 1.4, zero100: 19, top: 112, circle: 8.4 },
  ambulance: { ...TRUCK, grip: 1.12, brake: 0.95, roll: 3.2, zero100: 9.5, top: 158, circle: 6.9 },
  fireengine: { ...TRUCK, ...HEAVY, grip: 0.98, brake: 0.82, roll: 3, hz: 1.4, zero100: 15, top: 128, circle: 8.4 },
  sweeper: { ...TRUCK, ...HEAVY, grip: 0.93, brake: 0.76, roll: 3, hz: 1.4, zero100: 34, top: 48, circle: 8.4 },
  bus: { ...TRUCK, ...HEAVY, grip: 0.86, brake: 0.72, roll: 2.6, hz: 1.3, damp: 0.55, zero100: 25, top: 104, circle: 10.4 },
};

export const GEARS = [3.4, 2.2, 1.6, 1.25, 1, 0.82]; // the same steps as the engine sound (game/audio.js)
const G = 9.81, RAD = Math.PI / 180;

const cache = new Map();
export function carSpec(type, T) {
  let s = cache.get(type);
  if (!s) cache.set(type, (s = build({ ...DRIFT[T.drive], ...(T.fast ? SPORT : T.H > 1.7 ? TRUCK : NORMAL), ...(CARS[type] || {}) }, T)));
  return s;
}

// spring rate per wheel and kilogram; also used for parked and traffic cars, so that every car sits at the same height
export const springRate = (type, T) => { const hz = (CARS[type] && CARS[type].hz) || (T.fast ? SPORT : T.H > 1.7 ? TRUCK : NORMAL).hz; return (2 * Math.PI * hz) ** 2 / 4; };

function build(s, T) {
  const m = T.mass, half = T.wb / 2, x = T.W / 2 - 0.14;
  s.m = m;
  s.k = (2 * Math.PI * s.hz) ** 2 / 4; s.sag = G / (4 * s.k);
  s.c = (2 * s.damp * 2 * Math.PI * s.hz) / 4;
  s.slipF *= RAD; s.slipR *= RAD; s.deep *= RAD; s.fade *= RAD; s.whip *= RAD; s.nimble = Math.min(1, 2.9 / T.wb) ** 1.5; // long cars swing more slowly
  // The leaning of the body comes from tyre forces acting `arm` metres below the centre of mass. We choose the arm that gives the wanted angle:
  // that shows the weight of the car but never lifts the inner wheels or tips a tall car over in normal driving.
  const kPitch = 4 * s.k * half * half; // per kg: turning force of the springs per radian
  s.armBrake = (kPitch * s.dive * RAD) / (s.brake * G); s.armGas = (kPitch * s.squat * RAD) / (0.5 * G);
  s.armRoll = Math.min(0.42, 0.62 * x / s.grip); // inner wheels keep about 40 % of their load
  const kRoll = (s.armRoll * s.grip * G) / (s.roll * RAD);
  s.bar = Math.max(0, (kRoll - 4 * s.k * x * x) / (8 * x * x)); // anti-roll bars make up the difference (per kg and metre)
  s.lock = 0; { // steering lock for the wanted turning circle at the outer front wheel
    const r = Math.sqrt(Math.max(1, s.circle * s.circle - T.wb * T.wb)) - x; s.lock = Math.atan(T.wb / r);
  }
  // engine: constant power through six gears, power from the 0-100 time, air drag from the top speed
  const vt = s.top / 3.6; s.red = GEARS.map((r) => (0.755 * T.top) / r);
  let lo = 20, hi = 1200; for (let i = 0; i < 24; i++) { const kw = (lo + hi) / 2; if (zeroTo100(s, kw * 1000, vt) > s.zero100) lo = kw; else hi = kw; }
  s.power = ((lo + hi) / 2) * 1000; s.drag = dragFor(s, s.power, vt);
  return s;
}

// pulling force at the wheels for a speed and gear: torque curve with a soft hump, a little weaker near the red line
const torque = (x) => 1 - 0.9 * (x - 0.62) * (x - 0.62);
export function pull(s, v, gear) {
  const red = s.red[gear], x = v / red, y = Math.min(1, Math.max(0, (v * 3.6 / s.top - 0.93) / 0.12)); // the last few km/h come softly
  return x > 1.04 ? 0 : Math.min((s.power * torque(x)) / (0.87 * red), 0.66 * s.grip * G * s.m) * (1 - y * y * (3 - 2 * y));
}
export const ROLL = 0.13; // rolling resistance in m/s2
const bestPull = (s, v) => { let f = 0; for (let i = 0; i < 6; i++) if (v <= s.red[i] * 0.99 || i === 5) f = Math.max(f, pull(s, v, i)); return f; };
function dragFor(s, power, vt) { const p = s.power; s.power = power; const f = bestPull(s, vt * 1.0) - s.m * ROLL; s.power = p; return Math.max(0.3, f / (vt * vt)); }
function zeroTo100(s, power, vt) { // simple forward run with gear changes
  const keep = s.power; s.power = power; const d = dragFor(s, power, vt), h = 0.01; let v = 0, t = 0, g = 0, cut = 0;
  while (v < 100 / 3.6 && t < 30) { if (v > s.red[g] * 0.985 && g < 5) { g++; cut = SHIFT; } cut -= h; const a = (pull(s, v, g) * (cut > 0 ? 0.35 : 1)) / s.m - (d * v * v) / s.m - ROLL; v += a * h; t += h; }
  s.power = keep; return t + 0.5; // pedal and engine need a moment too
}
export const SHIFT = 0.13; // seconds of less pull while changing up
