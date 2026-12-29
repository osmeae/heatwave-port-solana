// Help with landing. Whoever heads for a runway and wants to come down (no power, or pointing at it) is drawn gently to its middle line and to a shallow way
// down, gets the right speed by itself, touches down softly and rolls out straight with the brakes on. Any firm input ends it at once: power, a turn, a pull
// upwards, a big move of the mouse. Works on the circle and the lever only (what the pilot could do himself), so nothing is ever taken out of his hands.
// Knows neither the scene nor the page: tests/landing-node.mjs lands with it 400 times in a few seconds.
import { flightMath } from './flight-model.js';

const { clamp, damp, wrap, D2R } = flightMath;
// strip: { x, z = its start as seen when landing, yaw = the way one lands, len, w, glide = how steep (radians), clear = [distance, height] of towers under the way,
//          lo, hi = how far to the right (minus) and left one may be, where houses stand beside the way }
export const newHelp = () => ({ on: false, near: null, rest: 0, t: 0, meant: 0, side: 0, pull: 0, keys: 0, up: 0, gas: 0, shut: 9, ease: 0, away: 0, trim: 0.25, roll: null, high: 0, off: 0, dist: 0, spot: { x: 0, y: 0, z: 0 }, said: '', words: '' });

const TOUCH = 75; // metres behind the start of the runway: here the wheels should meet it
function look(s, p, o) { // where is the aircraft, seen from this runway
  const dx = p.pos.x - s.x, dz = p.pos.z - s.z, sn = Math.sin(s.yaw), cs = Math.cos(s.yaw); o.s = dx * sn + dz * cs; o.l = dx * cs - dz * sn; o.turn = wrap(Math.atan2(p.vel.x, p.vel.z) - s.yaw); o.strip = s; return o;
}
const O = {}, B = {};
// height the way down has at this distance
const wayY = (s, d) => { const g = Math.tan(s.glide || 4 * D2R) * Math.max(0, d); return s.clear && d > s.clear[0] ? Math.max(g, s.clear[1]) : g; };
export const landSpeed = (p) => p.vsLand * 1.27;

// C: state of the steering (flight-steer.js), th: the pilot moves the lever (1 up, -1 down), I: his other inputs
export function landingHelp(H, C, p, dt, { strips, th, I, busy }) { // busy: he is shooting, or something stands in his way
  const c = p.ctl, V = p.vel.length(), air = p.mode === 'air', S = p.S, Va = landSpeed(p); H.rest -= dt; H.shut = th < 0 ? 0 : H.shut + dt; H.near = null; p.slow = 0; p.landing = false;
  if (p.mode === 'ground') return rollOut(H, C, p, dt, th, I, V); H.roll = null; if (!air || I.back) { H.on = false; return; }
  // the runway he is heading for
  let best = 1e9; for (const s of strips) { look(s, p, O); const d = TOUCH - O.s; if (Math.abs(O.turn) > (H.on ? 0.85 : 0.65) || O.s > s.len * (H.on ? 0.75 : 0.5) || d > 2700 || Math.abs(O.l) > Math.min(420, 45 + 0.42 * Math.max(0, d)) || (s.hi && d > 200 && (O.l < s.lo || O.l > s.hi)) || p.agl > 45 + d * 0.2 + (H.on ? 40 : 0)) continue; const q = Math.abs(O.l) + Math.abs(O.turn) * 300; if (q < best) { best = q; Object.assign(B, O); } }
  if (best === 1e9) { H.on = false; H.meant = 0; return; }
  const s = B.strip, d = TOUCH - B.s, yp = wayY(s, d); H.near = s; H.dist = Math.max(0, -B.s); H.off = B.l; H.high = p.agl - yp; const sn = Math.sin(s.yaw), cs = Math.cos(s.yaw); H.spot.x = s.x + sn * TOUCH; H.spot.z = s.z + cs * TOUCH; H.spot.y = p.pos.y - p.agl - S.gearH;
  // what the pilot does himself: a firm hand wins
  const slowLow = p.agl < 16 && V < p.vsLand * 1.75, k = Math.exp(-dt / 0.45); const hand = I.mouse && !I.stick && !I.hold ? 1 : 0; /* else the mouse only looks around */ H.side = H.side * k + Math.abs(I.mx) * hand; H.pull = H.pull * k + Math.max(0, -I.my) * hand; const ail = I.ail || (I.stick && Math.abs(I.stick.mx) > 0.35 ? I.stick.mx : 0), el = I.el || (I.stick && Math.abs(I.stick.my) > 0.45 ? -I.stick.my * I.inv : 0); H.keys = ail || C.roll ? H.keys + dt : 0; H.up = el > 0 ? H.up + dt : 0; H.gas = th > 0 ? H.gas + dt : 0;
  if (H.gas > 0.3 || C.roll || busy || H.keys > 1.1 || (H.side > 0.3 && !slowLow) || (!slowLow && (H.pull > 0.2 || H.up > 0.55))) { H.on = false; H.meant = 0; H.rest = H.gas > 0.3 || busy ? 5 : 1.6; H.away = H.gas > 0.3 ? 2.5 : 0; }
  if (H.away > 0) { H.away -= dt; if (th > 0 && C.still > 0.2 && C.pitch < 0.13) C.pitch += (0.13 - C.pitch) * (1 - Math.exp(-2.6 * dt)); } // power means up and away: the circle must not stay on the runway
  H.words = words(H, V, Va, d); if (H.rest > 0) return;
  if (!H.on) { // does he want to land? He gives little power, or the nose has pointed at the runway for a moment
    const down = -p.gam, hit = down > 1.3 * D2R ? p.agl / Math.tan(down) : 1e9, at = B.s + hit, point = at > -350 && at < s.len * 0.8 && Math.abs(B.l + Math.sin(B.turn) * hit) < 70 + hit * 0.1; H.meant = th <= 0 && ((p.gam < 0.03 && (c.thr < 0.26 || (c.thr < 0.55 && H.shut < 5))) || (point && c.thr < 0.8)) ? H.meant + dt : Math.max(0, H.meant - dt * 2);
    if (H.meant < 0.7) return; H.on = true; H.t = 0; H.V = V; H.trim = 0.25; H.said = 'on';
  }
  H.t += dt; p.landing = p.engineOn; /* with a dead engine it only shows the way and glides */ const hold = H.keys > 0 || H.up > 0 ? 0 : 1; H.ease = damp(H.ease, hold, hold ? 2.2 : 12, dt); if (H.t < dt * 1.5) H.ease = 0;
  // the way there: towards the middle line, and down to the point where the wheels should meet the runway
  const L = clamp(0.5 * d, V * 3.4, 600), wantYaw = wrap(s.yaw - clamp(Math.atan2(B.l, L), -0.5, 0.5)), gl = s.glide || 4 * D2R; let g = -gl - clamp(H.high / Math.max(V * 4, 90), -gl - 0.05, 0.11); if (d < V * 1.2 || p.agl < 6) g = -clamp(0.35 + p.agl * 0.34, 0.5, V * 0.12) / Math.max(V, 20);
  if (H.high < -4 && d > 300 && V < Va) g = Math.max(g, -0.02); const final = d < V * 14 ? 1 : 0.5, r = H.ease * (I.mouse && !I.stick ? (C.still < 0.25 ? 0.8 : 2.4) * final + (slowLow ? 1.5 : 0) : 4);
  const q = 1 - Math.exp(-r * dt); if (I.mouse && !I.stick) { C.yaw = wrap(C.yaw + wrap(wantYaw - C.yaw) * q); C.pitch += (g - C.pitch) * q; if (C.keyT <= 0 && !ail) aim(p, C.yaw, C.pitch); } else if (H.ease > 0.35 && !ail && !el) aim(p, wantYaw, g);
  // the lever: down to the speed for landing, and never below it
  if (th <= 0) { const far = Math.max(0, d - 220), Vt = Math.min(Math.sqrt(Va * Va + 2 * 1.5 * far), Math.max(Va, H.V)), low = p.agl < 5 && d < 260, want = low ? 0 : clamp(H.trim + (Vt - V) * 0.09, 0, 1); H.trim = clamp(H.trim + (Vt - V) * 0.02 * dt, 0.02, 0.6); if (p.engineOn) c.thr += clamp(want - c.thr, -dt * 0.8, dt * 0.9); p.slow = p.engineOn ? clamp((V - Vt) / (Va * 0.12), 0, 1) : H.high > 6 || d < 300 ? clamp((V - Vt * 1.2) / (Va * 0.12), 0, 1) : 0; }
}
function aim(p, yaw, g) { p.aim = p.aimV ||= p.pos.clone(); p.aim.set(Math.sin(yaw) * Math.cos(g), Math.sin(g), Math.cos(yaw) * Math.cos(g)); }

// one plain word about the way down
function words(H, V, Va, d) {
  if (d > 1900) return ''; const e = H.high / (18 + d * 0.035); if (V > Math.sqrt(Va * Va * 1.45 + 5 * Math.max(0, d - 300))) return 'SLOW DOWN'; if (d > 60 && e < -0.75) return 'TOO LOW'; if (e > 1) return 'TOO HIGH'; if (Math.abs(H.off) > 25 + d * 0.12) return H.off > 0 ? 'GO RIGHT' : 'GO LEFT'; return 'GOOD';
}

// on the wheels: straight along the runway with the brakes on, until it is slow. Power means that he wants to go up again
function rollOut(H, C, p, dt, th, I, V) {
  if (!H.roll) { if (!H.on || p.airT > 0.05 && !p.wow) return; H.roll = H.near || B.strip; H.on = false; H.gas = 0; } H.words = ''; const s = H.roll, c = p.ctl; if (th > 0 && (H.gas += dt) > 0.15) { H.roll = null; return; } if (th > 0) return;
  look(s, p, O); if (V < 2.5 || Math.abs(O.l) > 60) { H.roll = null; if (V < 2.5) H.said = 'down'; return; } c.thr = Math.max(0, c.thr - dt * 2); if (p.wow > 0.5 && V > 4) c.brake = 1;
  if (!I.ail && !I.rud && !(I.stick && Math.abs(I.stick.mx) > 0.2)) { const yaw = p.attitude().yaw, w = wrap(s.yaw - Math.atan2(O.l, 24 + V * 1.3) - yaw); c.rud = clamp(w * (V > 15 ? 5 : 2.4), -1, 1); }
}
