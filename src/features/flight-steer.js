// From the pilot's hands to the controls of a plane: mouse, keys and stick become "fly there", "turn that way" and "nose up". Knows neither the scene nor
// the page, so tests/landing-node.mjs can put a clumsy pilot in front of it. How the aircraft answers is in flight-model.js.
//   A/D (or the stick sideways)   a hard, banked turn for as long as it is held; let go and it flies straight on
//   the same key tapped twice     one whole roll
//   mouse                         moves the circle the aircraft flies to; during a turn with A/D it still sets climb and dive
import { flightMath } from './flight-model.js';

const { clamp, damp, wrap, PI } = flightMath;
const LEAD = 0.2; // while turning the camera looks this far into the turn (radians)
const TAP = { quick: 0.28, rest: 0.4, bank: 0.55 }; // a roll: two presses this close together, after the keys were at rest, and not out of a turn

export const newSteer = () => ({ on: false, yaw: 0, pitch: 0, ly: 0, lp: 0, still: 9, keyT: 0, hy: 0, fy: 0, tapK: '', tapT: 9, restT: 9, wasRest: false, roll: 0, rolled: 0, rollT: 0, bank: 0, flick: 0, flickT: 9 });

// Is this a double tap? Whoever corrects a turn with quick presses must not find himself upside down.
function wantsRoll(C, I, dt, bank) {
  C.tapT += dt; let dir = 0; const down = I.ail !== 0;
  if (I.tap) { const s = I.tap === 'd' || I.tap === 'arrowright' ? 1 : -1; if (C.tapK === I.tap && C.tapT < TAP.quick && C.wasRest && bank * s < TAP.bank) dir = s; C.wasRest = C.restT > TAP.rest; C.tapK = I.tap; C.tapT = dir ? 9 : 0; }
  C.restT = down || I.tap ? 0 : C.restT + dt;
  // a stick has no taps: two flicks to the same side, all the way
  C.flickT += dt; const x = I.stick ? I.stick.mx : 0, s = Math.sign(x); if (Math.abs(x) > 0.88 && !C.out) { C.out = s; if (C.flick === s && C.flickT < 0.45 && bank * s < 0.8) dir = s; C.flick = dir ? 0 : s; C.flickT = 0; } else if (Math.abs(x) < 0.3) C.out = 0;
  return dir;
}

// I = { ail, el, rud: keys (-1, 0, 1) · tap: the side key that went down in this frame · mx, my: mouse (radians) · lx, ly: finger or second stick (radians) · stick: { mx, my } or null
//       hold: only look around · mouse: mouse steering is on · inv: 1 or -1 · back: outside the map, { x, z } = the way home }
export function steerPlane(C, p, dt, I) {
  const c = p.ctl, T = I.stick, onG = p.mode === 'ground', air = p.mode === 'air', V0 = p.vel.length(), { mx, my, lx, ly, hold } = I, M = I.mouse; let { ail, el, rud } = I; const keyEl = el;
  if (Math.abs(mx) + Math.abs(my) + Math.abs(lx) + Math.abs(ly) > 1e-5) C.still = 0; else C.still += dt;
  const a = p.attitude(), r = wantsRoll(C, I, dt, a.bank); if (T) { ail += T.mx; el -= T.my * I.inv; }
  if (r && air && p.agl > 12 && !C.roll && !I.back) { C.roll = r; C.rolled = C.rollT = 0; C.bank = a.bank; }
  if (C.roll) { // once round, then it is a turn or straight flight again. The other key stops it
    C.rolled += wrap(a.bank - C.bank) * C.roll; C.bank = a.bank; C.rollT += dt; if (!air || I.back || ail * C.roll < -0.3 || C.rolled > 2 * PI - 0.5 || C.rollT > 9) C.roll = 0; else { ail = C.roll; p.through = true; }
  }
  if (!C.roll) p.through = false;
  if (onG) { rud = clamp(rud - ail, -1, 1); ail = 0; if (V0 > 14 && !T) rud *= 0.75; }
  if (C.wasG && !onG) { C.pitch = clamp(C.pitch + C.lp, -1, 1); C.yaw = wrap(C.yaw + C.ly); C.ly = C.lp = 0; } C.wasG = onG; // what you looked at on the runway is where you fly to
  const F = p.vel, sp = Math.max(V0, 1), fy = V0 > 12 ? Math.atan2(F.x, F.z) : a.yaw, fp = V0 > 12 ? Math.asin(clamp(F.y / sp, -1, 1)) : a.pitch; if (!C.on) { C.yaw = a.yaw; C.pitch = 0; C.ly = C.lp = 0; C.hy = a.yaw; C.fy = fy; C.keyT = 0; C.roll = 0; }
  const steer = M && air, turn = air && !I.back && !C.roll && Math.abs(ail) > 0.05 ? ail : 0;
  if (steer && !hold) { C.yaw = wrap(C.yaw - mx); C.pitch = clamp(C.pitch - my, -1.25, 1.2); C.ly = damp(C.ly, 0, 7, dt); C.lp = damp(C.lp, 0, 7, dt); }
  else { C.ly = wrap(C.ly - mx); C.lp = clamp(C.lp - my, -1.2, 1); if (!M || onG) if (C.still > (onG ? 2.2 : 1.3) && (!onG || V0 > 4) && !hold) { C.ly = damp(C.ly, 0, 2.2, dt); C.lp = damp(C.lp, 0, 2.2, dt); } }
  C.ly = wrap(C.ly - lx); C.lp = clamp(C.lp - ly, -1.2, 1); if (T && C.still > 1.3) { C.ly = damp(C.ly, 0, 2.2, dt); C.lp = damp(C.lp, 0, 2.2, dt); }
  if (I.back) { p.aim = (p.aimV ||= p.pos.clone()).set(I.back.x, 0, I.back.z).normalize(); ail = el = 0; C.keyT = 0.3; } // the pilot cannot hold against it
  else if (steer) {
    if (keyEl || T || C.roll) C.keyT = 0.22; else C.keyT -= dt;
    if (C.keyT <= 0) { p.aim = p.aimV ||= p.pos.clone(); const pt = C.pitch + (p.airT < 6 && C.pitch > -0.05 && c.thr > 0.6 && !C.seen ? 0.12 : 0); if (Math.abs(C.pitch) > 0.1) C.seen = true; p.aim.set(Math.sin(C.yaw) * Math.cos(pt), Math.sin(pt), Math.cos(C.yaw) * Math.cos(pt)); } else p.aim = null;
  } else p.aim = null;
  // while keys or a stick fly (and on the ground) the circle, and with it the camera, goes along with the aircraft: without lag, and looking a little into the turn
  if (!air) { C.yaw = wrap(C.yaw + wrap(a.yaw - C.hy)); C.yaw = a.yaw + damp(wrap(C.yaw - a.yaw), 0, 4, dt); C.pitch = damp(C.pitch, Math.max(0, a.pitch * 0.5), 3, dt); C.seen = false; }
  else if (!steer || C.keyT > 0 || turn) {
    const lead = -turn * LEAD, own = steer && turn && C.still < 0.3; C.yaw = wrap(C.yaw + wrap(fy - C.fy)); let off = wrap(C.yaw - fy); off = damp(off, lead, own ? 0.6 : steer ? 6 : 3.4, dt); if (own) off = clamp(off, lead - 0.5, lead + 0.5); C.yaw = wrap(fy + off);
    if (!(steer && turn) || C.keyT > 0) C.pitch += (clamp(fp, -1.2, 1.2) * (steer ? 1 : 0.8) - C.pitch) * (1 - Math.exp(-(steer ? 7 : 3.4) * dt));
  }
  C.hy = a.yaw; C.fy = fy;
  c.ail = clamp(ail, -1, 1); c.el = onG && p.taxi && Math.abs(el) < 0.2 ? 0 : clamp(el, -1, 1); c.rud = clamp(rud, -1, 1); if (onG && M && !el && V0 > p.vs * 0.98 && C.lp > 0.06) c.el = clamp(C.lp * 3, 0, 0.7);
  return { ail, el, rud, turn };
}
