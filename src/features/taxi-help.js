// From the stand to the sky by holding one key: whoever only gives power is rolled to the runway, lined up and kept on its middle line until the wheels
// leave the ground. Own steering ends the help at once. An airliner that is landing, taking off or crossing goes first.
import { HWX } from '../core/hooks.js';
import { clamp } from '../core/utils.js';

const wrap = (a) => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };
// on the stand for small aircraft, nose to the north
export function taxiStart(p) {
  const P = p.pos, near = p.mode === 'ground' && Math.abs(wrap(p.attitude().yaw - Math.PI)) < 1.1; if (near && P.x > -1430 && P.x < -1000 && P.z > -520 && P.z < -436) { p.taxi = { x: P.x, line: 0, said: 0, rz: -548, x0: -1430, x1: -1000, z0: -528, base: 1 }; return true; } // the army's own runway
  p.taxi = p.mode === 'ground' && P.x > -1010 && P.x < -880 && P.z > -100 && P.z < 48 && Math.abs(wrap(p.attitude().yaw - Math.PI)) < 1.1 ? { x: P.x, line: 0, said: 0, rz: -120, x0: -1010, x1: -880, z0: -100 } : null; return !!p.taxi;
}
const air = () => HWX.west && HWX.west.air;
// it is on the runway, about to be, or on its way across in front of us (it comes in from the west, turns off at the east end and rolls back past the stands)
const first = (A, x) => !!A && ((A.mode === 'approach' && A.x > -1720) || A.mode === 'roll' || (A.mode === 'taxi' && A.x > x - 45) || (A.mode === 'takeoff' && A.x < -700) || (A.mode === 'hold' && A.t > -12) || (A.mode === 'out' && A.x < -1436 && A.z < -92));

// c = the controls of this frame, own = the pilot steers, tell(text) = one line for the pilot
export function taxiHelp(p, dt, own, tell) {
  const T = p.taxi, c = p.ctl; if (!T) return; const P = p.pos, v = p.vel.length();
  // steering ends the help; after a mere tap (under half a second) that leaves the aircraft slow and on the apron it comes back by itself
  if (own) { T.own = (T.own || 0) + dt; T.off = 1.2; } if (p.mode !== 'ground' || T.own > 0.5 || (T.off > 0 && (T.line || v > 14 || P.x < T.x0 || P.x > T.x1 || P.z < T.z0))) { p.taxi = null; return; }
  if (T.off > 0 && !own && (T.off -= dt) <= 0) T.x = P.x; const mine = T.off > 0 ? c.rud : null;
  const yaw = p.attitude().yaw, RZ = T.rz, south = P.z - RZ, look = T.line ? 26 + v * 1.1 : 15 + v * 0.5;
  // the way: straight north, round the corner, then west along the middle line
  const x = T.line || south <= look ? (south > 3 && !T.line ? T.x - (look - Math.max(0, south)) : P.x - look) : T.x, z = T.line || south <= look ? RZ : P.z - look, off = wrap(Math.atan2(x - P.x, z - P.z) - yaw);
  c.rud = mine ?? clamp(off * (T.line ? 1.5 : 2.4), -1, 1); if (c.thr <= 0 && v < 0.5) return;
  if (!T.line && Math.abs(wrap(yaw + Math.PI / 2)) < 0.07 && Math.abs(south) < 3) { T.line = 1; tell('Lined up. Full power: it lifts off by itself', 6); }
  if (T.line) return; const A = air(); let want = south > 62 ? 11 : 6.5;
  if (!T.base && P.z > -46 && P.z < -28 && first(A, P.x)) { // (south of the way the airliner takes, and far enough from it that it does not stop for us)
    want = 0; if ((T.said -= dt) <= 0) { T.said = 6; tell('An airliner goes first. It takes a moment', 5); } }
  c.thr = Math.min(c.thr, v < want ? clamp(0.22 + (want - v) * 0.1, 0, 0.6) : 0); if (v > want + 1.2 || !want) c.brake = 1;
}
