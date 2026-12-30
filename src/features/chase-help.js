// Help for whoever has an enemy in front of him: the circle sticks to it a little, the nose follows without lagging behind, and the speed settles so that he stays behind it at a distance
// where it is big on the screen. It only touches the circle and the lever, never the path itself; W, S or a clear move of the mouse always win.
// Knows neither scene nor page (tests/dogfight-node.mjs flies with it). HWX.chaseHelp: what it is doing, for the camera (zoom) and the sight.
import { HWX } from '../core/hooks.js';
import { flightMath } from './flight-model.js';
import { roofAt } from '../game/airpilot.js';

const { clamp, wrap } = flightMath, GAP = 110, CONE = 0.3, FAR = 950; // metres behind it · how far off the circle it still helps (rad) · how far away
export const H = (HWX.chaseHelp = { T: null, k: 0, zoom: 0, d: 0, on: false, ly: 0, lp: 0, vy: 0, vp: 0, rest: 0, said: 0 });
// everything that may be hunted: fighters, and what the events in the air put up (HWX.airGame: objects with pos and vel)
// (not who only talks to him, helps him or flies home)
const GAME = []; export const prey = () => { GAME.length = 0; if (HWX.fighters) for (const p of HWX.fighters.bots) if (p.bot && !p.bot.guest && p.bot.squad !== 'gone' && p.bot.squad !== 'friend') GAME.push(p); if (HWX.airGame) for (const o of HWX.airGame) if (!o.dead) GAME.push(o); return GAME; };

// C: the circle of flight-steer.js · p: his aircraft · I: { th: W/S (+1, 0, -1), mouse: mouse steering, busy: a turn, a roll or a missile, keys: he presses a direction key, strong: more help (stick, thumb), off: he wants no help, land: he is on his way down to a runway and does not shoot }
export function chaseHelp(H, C, p, dt, I) {
  if (H.mine) p.slow = H.mine = 0; const L = prey(); H.on = false; if (I.off || I.land || p.mode !== 'air' || !L.length || !p.S.army) { H.T = null; H.k = Math.max(0, H.k - dt * 3); H.zoom *= Math.exp(-3 * dt); return; }
  // which one? The one nearest to the circle; the present one keeps its place
  let best = null, bs = 1e9; for (const t of L) { const x = t.pos.x - p.pos.x, y = t.pos.y - p.pos.y, z = t.pos.z - p.pos.z, d = Math.hypot(x, y, z); if (d > FAR || d < 25) continue; const a = Math.hypot(wrap(Math.atan2(x, z) - C.yaw), Math.asin(y / d) - C.pitch), s = a * (t === H.T ? 0.6 : 1) + d * 0.0001; if (a < (I.strong ? CONE * 1.35 : CONE) && s < bs) { bs = s; best = t; } }
  if (best !== H.T) { H.T = best; H.fresh = true; } if (!best) { H.k = Math.max(0, H.k - dt * 2.5); H.zoom += (0 - H.zoom) * Math.min(1, dt * 1.6); H.rest = I.th ? 1 : Math.max(0, H.rest - dt); if (p.aim && !I.busy) aimAt(p, C.yaw, C.pitch); H.hunt = Math.max(0, (H.hunt || 0) - dt); if (!H.rest && H.hunt > 0 && p.ctl.thr < 0.97) speed(H, p, dt, 118); /* he has just lost it: the speed at which one turns best. Not for whoever wants to land or to get away */ return; }
  const T = best, x = T.pos.x - p.pos.x, y = T.pos.y - p.pos.y, z = T.pos.z - p.pos.z, d = Math.hypot(x, y, z), yaw = Math.atan2(x, z), pit = Math.asin(y / d); H.d = d; H.on = true; H.hunt = 12; H.k = Math.min(1, H.k + dt * 2.5);
  if (H.fresh) { H.fresh = false; H.ly = yaw; H.lp = pit; H.vy = H.vp = 0; } const vy = clamp(wrap(yaw - H.ly) / dt, -1, 1), vp = clamp((pit - H.lp) / dt, -1, 1), s = 1 - Math.exp(-9 * dt); H.vy += (vy - H.vy) * s; H.vp += (vp - H.vp) * s; H.ly = yaw; H.lp = pit; // how fast it wanders across the sky
  if (I.busy) return;
  if (I.mouse) { // the circle goes along with it, and drifts onto it when he is nearly there
    const ey = wrap(yaw - C.yaw), ep = pit - C.pitch, a = Math.hypot(ey, ep), near = 1 - clamp((a - 0.06) / (CONE - 0.06), 0, 1), g = H.k * (0.35 + 0.55 * near); C.yaw = wrap(C.yaw + H.vy * g * dt + clamp(ey, -0.12, 0.12) * near * 2.2 * dt); C.pitch = clamp(C.pitch + H.vp * g * dt + clamp(ep, -0.12, 0.12) * near * 2.2 * dt, -1.25, 1.2);
    if (p.aim) aimAt(p, C.yaw + H.vy * 0.7 * near, C.pitch + H.vp * 0.42 * near, T); // the aircraft needs a moment to follow the circle: give it that moment
  } else if (!I.keys) { p.aim = p.aimV ||= p.pos.clone(); aimAt(p, yaw + H.vy * 0.7, pit + H.vp * 0.42, T); } // keys, stick, thumb: let go near it, and the nose finds it
  // the speed: the one in front sets it. He gives power or brakes himself, and the help waits a moment
  if (I.th) { H.rest = 1; H.zoom += (0 - H.zoom) * Math.min(1, dt * 2); return; } H.rest = Math.max(0, H.rest - dt); const off = Math.abs(wrap(yaw - Math.atan2(p.vel.x, p.vel.z))), tv = T.vel ? (T.vel.x * x + T.vel.y * y + T.vel.z * z) / d : 0;
  const behind = off < 0.6 && tv > 25; H.zoom += ((behind && d < 700 ? 7 : 0) - H.zoom) * Math.min(1, dt * 1.6); if (H.rest > 0 || off > 0.9) return;
  speed(H, p, dt, clamp((behind ? tv : 112) + (d - (T.bot ? T.bot.gap : T.gap || GAP)) * (d > GAP ? 0.3 : 0.7), 80, 285));
}
function speed(H, p, dt, want) {
  const e = want - p.vel.length(); p.ctl.thr = clamp(p.ctl.thr + clamp((e > 0 ? 0.35 + e * 0.02 : 0.35 + e * 0.03) - p.ctl.thr, -1.6 * dt, 1.6 * dt), 0, 1); H.brake = clamp(-e / 14, 0, 1); p.slow = Math.max(p.slow || 0, H.brake); H.mine = 1;
}
// a tower in the way? Whoever stares at the one in front of him does not see it: the nose goes up in time (between the towers of an avenue there is nothing in the way)
function room(p, T) { let h = 0; const vy = p.vel.y, fall = vy < 0 ? (vy * vy) / 62 : 0, low = T && T.pos.y < 15 ? 3 : 15; for (let i = 0; i <= 6; i++) h = Math.max(h, roofAt(p.pos.x + p.vel.x * i * 0.36, p.pos.z + p.vel.z * i * 0.36) - Math.max(0, vy) * i * 0.3); return clamp(((h > 0 ? h + 13 : low) + fall - p.pos.y) / 24, 0, 1); }
function aimAt(p, yaw, pit, T) { const u = room(p, T); if (u > 0) pit = Math.max(pit, 0.15 + u * 0.75); const c = Math.cos(pit); p.aim.set(Math.sin(yaw) * c, Math.sin(pit), Math.cos(yaw) * c); }
