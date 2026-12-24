// Feet. A foot that carries weight stays exactly where it was put down; everything else (stride length, starting, stopping, turning, kerbs) is
// built around that rule. Two modes that melt into each other:
//   going      the walk or run clip sets the rhythm. Strides are scaled to the real speed and pointed where the person really goes, so strafing,
//              walking backwards and turning work with the same clips. While a foot is in its ground phase it is held in place, first at the
//              heel, then at the ball.
//   standing   both feet stay put. When the body has moved or turned too far away from one of them, that foot takes a small step.
import { X, shift, reach, toChild, yawJoint, turnJoint, soles } from './body.js';
import { J } from './motion.js';
import { clamp, smooth, damp, angWrap } from '../core/utils.js';

const FOOT = [J.lfoot, J.rfoot], TOE = [J.ltoe, J.rtoe], HIP = [J.lthigh, J.rthigh], KNEE = [J.lcalf, J.rcalf], mod1 = (x) => ((x % 1) + 1) % 1;
// one foot. on: carries weight, held at (x, z, yaw); ox, oz, oy: how far that is from where the clip has it; st: 0..1 a small step under way
const foot = () => ({ on: false, ref: 1, x: 0, z: 0, yaw: 0, ox: 0, oz: 0, oy: 0, sx: 0, sz: 0, sy: 0, u0: 0, prog: 0, st: 0, sd: 0.3, fx: 0, fz: 0, fy: 0, fh: 0, h: 0, g: 0, g1: 0, gT: 0, cy: 0, tilt: 0, px: 0, pz: 0, mx: 0, mz: 0, my: 0, ax: 0, ay: 0, az: 0 });
export class Feet {
  constructor() { this.f = [foot(), foot()]; this.live = false; this.hipG = 0; this.drop = 0; this.lx = 0; this.lz = 0; this.cool = 0; this.last = 1; }
  reset() { this.live = false; }
}
// what the clip wants, per foot: heel x y z, ball x y z, lowest point, shift from stride scaling x z, ankle x z
const W = [new Float64Array(11), new Float64Array(11)];

// c = the person. c.gw how much of the gait counts (0 standing … 1 going), c.phase the rhythm, c.dph its direction (+1 / -1), c.duty part of the
// cycle a foot is on the ground, c.kStride stride scale, c.legYaw how far hips and legs are turned towards the way, c.twist how far the hips lag
// behind when turning on the spot, c.goYaw direction of travel; all relative to the heading. c.ground(x, z, y): height of the ground, null = flat.
export function placeFeet(c, rig, dt) {
  const F = c.feet, R = c.root.position, sz = c.size, h = c.heading, sh = Math.sin(h), ch = Math.cos(h), gw = c.gw, air = c.airborne > 0.5, ground = air ? null : c.ground, y0 = R.y, tw = c.twist, ct = Math.cos(tw), stw = Math.sin(tw);
  const ly = c.legYaw, ex = Math.sin(ly), ez = Math.cos(ly), back = c.dph < 0, go = back ? angWrap(c.goYaw + Math.PI) : c.goYaw, gx = Math.sin(go), gz = Math.cos(go), k = c.kStride, sp = c.moveSpeed, going = c.going && gw > 0.02;
  const wx = (x, z) => R.x + sz * (x * ch + z * sh), wz = (x, z) => R.z + sz * (z * ch - x * sh), high = (x, z) => (ground ? ground(x, z, y0) : y0);
  if (!F.live) { F.hipG = y0; F.drop = F.lx = F.lz = 0; }
  F.cool -= dt; let landed = 0;
  for (let i = 0; i < 2; i++) {
    const w = W[i], a = FOOT[i] * 3; soles(rig, i, w); w[9] = X[a]; w[10] = X[a + 2];
    if (tw) for (const [p, q] of [[0, 2], [3, 5], [9, 10]]) { const x = w[p], z = w[q]; w[p] = x * ct - z * stw; w[q] = x * stw + z * ct; } // (the turned hips must not drag the resting place of the feet along)
    const z = w[3] * ex + w[5] * ez; w[6] = Math.min(w[1], w[4]); w[7] = gw * (z * k * gx - z * ex); w[8] = gw * (z * k * gz - z * ez);
  }
  for (let i = 0; i < 2; i++) {
    const f = F.f[i], w = W[i], ref = w[1] < w[4] - (f.ref ? 0.006 : -0.002) ? 0 : 1, ty = h + ly;
    if (F.live && ref !== f.ref) { // rolling from the heel onto the ball: hold the new point where it is now
      const p = f.ref * 3, q = ref * 3, x = w[q] - w[p], z = w[q + 2] - w[p + 2], co = Math.cos(f.oy), so = Math.sin(f.oy), dx = x * co + z * so - x, dz = z * co - x * so - z; f.x += sz * ((x + dx) * ch + (z + dz) * sh); f.z += sz * ((z + dz) * ch - (x + dx) * sh); f.ox += sz * (dx * ch + dz * sh); f.oz += sz * (dz * ch - dx * sh);
    } f.ref = ref;
    const px = w[ref * 3] + w[7], pz = w[ref * 3 + 2] + w[8], tx = wx(px, pz), tz = wz(px, pz), low = w[6];
    if (!F.live) { f.on = !air && low < 0.05; f.x = tx; f.z = tz; f.yaw = ty; f.ox = f.oz = f.oy = f.st = f.tilt = 0; f.g = f.g1 = high(tx, tz); f.cy = -low; f.gT = 0; f.prog = 0; f.u0 = 0; f.sx = f.sz = f.sy = 0; }
    let lift = false; const ph = mod1(c.phase - (i ? 0.5 : 0)), inside = ph < c.duty, u = inside ? 0 : (ph - c.duty) / (1 - c.duty), q = back ? 1 - u : u, o = F.f[1 - i];
    const put = () => { f.on = true; f.st = 0; f.h = 0; f.g = high(f.x, f.z); f.tilt = slope(c, f); landed |= 1 << i; };
    if (air) { if (f.on || f.st) lift = true; f.st = 0; }
    else if (f.st) { // a step of its own, not from the clip
      f.st = Math.min(1, f.st + dt / f.sd); const s = f.st * f.st * (3 - 2 * f.st), lead = (1 - f.st) * f.sd * (going ? 0.5 : 0.8), x = tx + c.vx * lead, z = tz + c.vz * lead; f.x = f.fx + (x - f.fx) * s; f.z = f.fz + (z - f.fz) * s; f.yaw = f.fy + angWrap(ty + clamp((c.turnRate || 0) * 0.08, -0.45, 0.45) - f.fy) * s; f.h = f.fh * (1 - s) + Math.sin(Math.PI * f.st) * (0.035 + 0.16 * Math.min(0.4, Math.hypot(tx - f.fx, tz - f.fz)));
      f.ox = f.x - tx; f.oz = f.z - tz; f.oy = angWrap(f.yaw - ty); if (f.st >= 1) { if (!going || inside) { put(); F.cool = 0.02; } else { f.st = 0; f.sx = f.ox; f.sz = f.oz; f.sy = f.oy; f.u0 = clamp(q, 0, 0.6); f.gT = 0; } } f.prog = f.st || q;
    } else if (going) { // in step with the clip
      f.prog = q; if (f.on) lift = !inside; else if (inside) { f.x = tx + f.ox; f.z = tz + f.oz; f.yaw = ty + f.oy; if (Math.hypot(f.ox, f.oz) > 0.14 * sz) step(f, tx, tz, 0.13); else put(); }
      if (!f.on && !lift && !f.st) { const s = 1 - smooth(f.u0, Math.min(0.96, f.u0 + 0.72 * (1 - f.u0)), q); f.ox = f.sx * s; f.oz = f.sz * s; f.oy = f.sy * s; }
    } else if (f.on) { // standing: too far off?
      if (low > 0.045) lift = true; // the clip itself lifts this foot
      else if (!o.st && o.on && F.cool <= 0) { const e = off(f, tx, tz, ty, sz), W1 = W[1 - i], r = o.ref * 3, e1 = off(o, wx(W1[r] + W1[7], W1[r + 2] + W1[8]), wz(W1[r] + W1[7], W1[r + 2] + W1[8]), ty, sz); if (e > 1 && e >= e1) step(f, tx, tz); }
    } else if (low < 0.03) { f.x = tx + f.ox; f.z = tz + f.oz; f.yaw = ty + f.oy; if (Math.hypot(f.ox, f.oz) > 0.1) step(f, tx, tz); else put(); }
    else { const s = Math.exp(-7 * dt); f.ox *= s; f.oz *= s; f.oy *= s; }
    if (f.on && !lift) { // held in place; when that would hurt, the foot is lifted and put down again further on
      f.ox = f.x - tx; f.oz = f.z - tz; f.oy = angWrap(f.yaw - ty); const d = Math.hypot(f.ox, f.oz); if (going ? d > (0.3 + 0.022 * sp) * sz || Math.abs(f.oy) > 0.95 : d > 0.55 * sz || Math.abs(f.oy) > 1.2) step(f, tx, tz, going ? 0.15 : 0);
    }
    if (lift) { f.on = false; f.st = 0; f.sx = f.ox; f.sz = f.oz; f.sy = f.oy; f.u0 = going ? clamp(f.prog, 0, 0.6) : 0; f.gT = 0; }
    f.mx = px + (f.ox * ch - f.oz * sh) / sz; f.mz = pz + (f.ox * sh + f.oz * ch) / sz; f.px = wx(f.mx, f.mz); f.pz = wz(f.mx, f.mz);
  }
  F.live = true;

  // ---- heights: every foot has its own ground, the hips follow calmly
  for (let i = 0; i < 2; i++) {
    const f = F.f[i]; if (f.on) { f.g1 = f.g; f.gT = 0; } else if (!ground) f.g1 = f.g = y0;
    else if (going || f.st) { const u = clamp(f.prog, 0, 1); if (f.gT === 0 || (f.gT === 1 && u > 0.55)) { const d = f.st ? 0 : ((1 - u) * (1 - c.duty) + 0.45 * c.duty) * c.period * sp * (f.gT ? 0.6 : 0.85), l = sp || 1; f.g1 = high(f.px + (c.vx / l) * d, f.pz + (c.vz / l) * d); f.gT++; } } // looks ahead to where it will land
  }
  const level = (f) => { if (f.on || air) return f.g; const u = f.st || clamp(f.prog, 0, 1); return f.g + (f.g1 - f.g) * (f.g1 > f.g ? smooth(0, 0.45, u) : smooth(0.35, 0.95, u)); };
  const g0 = level(F.f[0]), g1 = level(F.f[1]); let base = air ? y0 : Math.min(g0, g1) + 0.4 * Math.abs(g0 - g1); if (Math.abs(base - y0) > 0.55) base = y0;
  F.hipG = air || Math.abs(F.hipG - y0) > 0.7 ? damp(F.hipG, y0, 30, dt) : damp(F.hipG, base, base > F.hipG ? 11 : 9, dt);
  let mx = 0, mz = 0;
  for (let i = 0; i < 2; i++) { // the sole touches the ground exactly while the foot carries weight; in the air it clears it
    const f = F.f[i], w = W[i], low = w[6]; mx += f.mx - w[f.ref * 3] - w[7]; mz += f.mz - w[f.ref * 3 + 2] - w[8];
    const clear = going && !air && !f.st ? 0.042 * Math.sin(Math.PI * Math.pow(clamp(f.prog, 0, 1), 0.8)) : 0, want = f.on ? -low : f.st ? f.h - low : Math.max(clear - low, low < 0 ? -low : 0); f.cy = f.on ? damp(f.cy, want, 40, dt) : f.st ? want : damp(f.cy, want, 26, dt); if (low + f.cy < 0) f.cy = -low; f.my = (level(f) - y0) / sz + f.cy;
  }
  // standing with the feet away from under the body: the body moves over them
  const s0 = 1 - gw, hy = (F.hipG - y0) / sz; F.lx = damp(F.lx, clamp(mx * 0.32, -0.12, 0.12) * s0, 9, dt); F.lz = damp(F.lz, clamp(mz * 0.32, -0.14, 0.14) * s0, 9, dt); shift(F.lx, hy, F.lz);

  // ---- a leg must be able to reach: otherwise the hips come down
  let need = 0;
  for (let i = 0; i < 2; i++) {
    const f = F.f[i], w = W[i], r = f.ref * 3, hj = HIP[i] * 3, x = w[9] - w[r], z = w[10] - w[r + 2], co = Math.cos(f.oy), so = Math.sin(f.oy); f.ax = f.mx + x * co + z * so; f.az = f.mz + z * co - x * so; f.ay = X[FOOT[i] * 3 + 1] - hy + f.my;
    const L = (rig.len[KNEE[i]] + rig.len[FOOT[i]]) * 0.992, d2 = (f.ax - X[hj]) ** 2 + (f.az - X[hj + 2]) ** 2; if (f.on || f.st) need = Math.max(need, X[hj + 1] - f.ay - Math.sqrt(Math.max(0.05, L * L - d2)));
  }
  need = Math.min(need, 0.24); F.drop = damp(F.drop, need, need > F.drop ? 40 : 9, dt); if (F.drop > 1e-4) shift(0, -F.drop, 0);
  for (let i = 0; i < 2; i++) {
    const f = F.f[i], a = FOOT[i], t = f.oy - tw, yw = ly + f.oy; if (Math.abs(t) > 1e-3) yawJoint(a, t); if (f.on && Math.abs(f.tilt) > 0.01) turnJoint(a, Math.cos(yw), 0, -Math.sin(yw), -f.tilt);
    // the knee keeps its own side and otherwise looks where the foot looks
    const kn = KNEE[i] * 3, hp = HIP[i] * 3, n = a * 3, kx = X[kn] - (X[hp] + X[n]) / 2, ky = X[kn + 1] - (X[hp + 1] + X[n + 1]) / 2, kz = X[kn + 2] - (X[hp + 2] + X[n + 2]) / 2, co = Math.cos(t * 0.8), so = Math.sin(t * 0.8), m = 0.06;
    if (air) { const x = f.ax - X[hp], y = f.ay - X[hp + 1], z = f.az - X[hp + 2], d = Math.sqrt(x * x + y * y + z * z), q = (0.31 * (rig.len[KNEE[i]] + rig.len[a])) / d; if (q > 1 && d > 1e-3) { f.ax += x * (q - 1); f.ay += y * (q - 1); f.az += z * (q - 1); } } // a knee folds to about 145 degrees and no further (a jump out of a sprint asked for 173)
    reach(rig, HIP[i], KNEE[i], a, f.ax, f.ay, f.az, kx * co + kz * so + Math.sin(yw) * m, ky, kz * co - kx * so + Math.cos(yw) * m); toChild(rig, TOE[i]);
  }
  return landed;
}
// how badly a standing foot is out of place (1 = time for a step)
const off = (f, tx, tz, ty, sz) => Math.hypot(tx - f.x, tz - f.z) / (0.085 * sz) + Math.abs(angWrap(ty - f.yaw)) / 0.5;
function step(f, tx, tz, sd = 0) { f.st = 1e-4; f.on = false; f.fx = f.x; f.fz = f.z; f.fy = f.yaw; f.fh = 0; f.gT = 0; f.sd = sd || clamp(0.2 + 0.28 * Math.hypot(tx - f.x, tz - f.z), 0.2, 0.32); }
// from going into standing: the foot in the air finishes its way by itself
export function settle(c) { const F = c.feet; if (F.live) for (const f of F.f) if (!f.on && !f.st) { f.x = f.fx = f.px; f.z = f.fz = f.pz; f.yaw = f.fy = c.heading + c.legYaw + f.oy; f.fh = Math.max(0, f.my || 0); f.st = 0.25; f.sd = 0.26; f.gT = 0; } }
// how the ground rises under a foot, from heel to toe
function slope(c, f) { if (!c.ground || !c.tilts) return 0; const s = Math.sin(f.yaw) * 0.2, o = Math.cos(f.yaw) * 0.2, a = c.ground(f.x - s, f.z - o, c.root.position.y) - f.g; return Math.abs(a) > 0.11 ? 0 : Math.atan2(-a, 0.2); }
