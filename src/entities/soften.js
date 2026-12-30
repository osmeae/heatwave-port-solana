// Nothing with weight changes its speed from one picture to the next. A body is put together from recordings, gestures, weapons, hits and hands that reach for things, and
// wherever one of these begins or ends, the pose used to jump. Instead of a cross-fade in every one of those places (which is late and mushy), the finished pose passes
// through here: as long as it moves the way a body can move, nothing happens and nothing costs time. When it jumps, the difference is noted and paid back softly over a
// tenth of a second, while the new movement already runs. No garbage; about 2 microseconds for the upper body of one person.
const exp = Math.exp, sqrt = Math.sqrt;

// Points (feet, hips): three numbers each. limit = how much the speed may change (m/s per second), back = how quickly the difference is paid back.
export class SoftPoint {
  constructor() { this.live = false; this.p = new Float64Array(3); this.v = new Float64Array(3); this.o = new Float64Array(3); this.u = new Float64Array(3); this.on = false; } // where it is, its speed, the difference still to be paid back, the speed of that
  // (x, y, z) = where it should be; afterwards p = where it is
  to(x, y, z, limit, back, dt) {
    if (!this.live || !(dt > 1e-4) || dt > 0.12) return this.set(x, y, z); const { p, v, o, u } = this, m = limit * dt; g3[0] = x; g3[1] = y; g3[2] = z; let a = 0;
    if (this.on) { const e = exp(-back * dt); let s = 0; for (let k = 0; k < 3; k++) { const t = (u[k] + back * o[k]) * dt; u[k] = (u[k] - back * t) * e; o[k] = (o[k] + t) * e; s += Math.abs(o[k]) + Math.abs(u[k]) * 0.05; } if (s < 1e-4) this.on = false; }
    if (!this.on) o[0] = o[1] = o[2] = u[0] = u[1] = u[2] = 0;
    for (let k = 0; k < 3; k++) { a3[k] = (g3[k] + o[k] - p[k]) / dt - v[k]; a += a3[k] * a3[k]; } a = sqrt(a); const f = a > m ? m / a : 1; if (a > m) this.on = true;
    for (let k = 0; k < 3; k++) { const n = v[k] + a3[k] * f; p[k] += n * dt; if (a > m) { o[k] = p[k] - g3[k]; u[k] += n - v[k]; } v[k] = n; }
  }
  set(x, y, z) { const { p, v, o, u } = this; this.live = true; this.on = false; p[0] = x; p[1] = y; p[2] = z; for (let k = 0; k < 3; k++) v[k] = o[k] = u[k] = 0; }
  // held by something else right now: only remember where it is and how fast it goes
  track(x, y, z, dt) { if (!this.live || !(dt > 1e-4) || dt > 0.12) return this.set(x, y, z); const { p, v } = this; this.rebase(); v[0] = (x - p[0]) / dt; v[1] = (y - p[1]) / dt; v[2] = (z - p[2]) / dt; p[0] = x; p[1] = y; p[2] = z; }
  // the goal is counted from here on: same place, same speed, nothing left to pay back
  rebase() { this.on = false; for (let k = 0; k < 3; k++) this.o[k] = this.u[k] = 0; }
}
const g3 = new Float64Array(3), a3 = new Float64Array(3);

// A limb that is on its way past the goal is braked: without this a quick hand flew a forearm's length too far before it came back.
const BRAKE = 30;
// Joints: rotations as four numbers each. Per joint: L last rotation, W last turning speed, O difference still to be paid back (axis times angle), U its speed.
export class SoftPose {
  constructor(n) { this.n = n; this.L = new Float64Array(n * 4); this.W = new Float64Array(n * 3); this.O = new Float64Array(n * 3); this.U = new Float64Array(n * 3); this.on = new Uint8Array(n); this.live = false; this.worst = 0; }
  reset() { this.live = false; }
  // Q = the rotations the joints should have, R = the ones they get. limit in rad/s per second. Returns 1 when there is a difference.
  joint(i, Q, R, limit, back, dt) {
    const L = this.L, W = this.W, O = this.O, U = this.U, a = i * 4, b = i * 3; let x = Q[a], y = Q[a + 1], z = Q[a + 2], w = Q[a + 3];
    if (this.live) {
      if (this.on[i]) { // the rest of an old difference
        const e = exp(-back * dt); let s = 0; if (O[b] * U[b] + O[b + 1] * U[b + 1] + O[b + 2] * U[b + 2] > 0) { const q = exp(-BRAKE * dt); U[b] *= q; U[b + 1] *= q; U[b + 2] *= q; } for (let k = b; k < b + 3; k++) { const t = (U[k] + back * O[k]) * dt; U[k] = (U[k] - back * t) * e; O[k] = (O[k] + t) * e; s += O[k] * O[k] + U[k] * U[k] * 1e-3; }
        if (s < 1e-9) { this.on[i] = 0; O[b] = O[b + 1] = O[b + 2] = U[b] = U[b + 1] = U[b + 2] = 0; }
        else { const an = sqrt(O[b] * O[b] + O[b + 1] * O[b + 1] + O[b + 2] * O[b + 2]), h = an > 1e-6 ? Math.sin(an / 2) / an : 0.5, ex = O[b] * h, ey = O[b + 1] * h, ez = O[b + 2] * h, ew = Math.cos(an / 2), nx = ew * x + ex * w + ey * z - ez * y, ny = ew * y + ey * w + ez * x - ex * z, nz = ew * z + ez * w + ex * y - ey * x; w = ew * w - ex * x - ey * y - ez * z; x = nx; y = ny; z = nz; }
      }
      // how fast does that turn it?
      const lx = L[a], ly = L[a + 1], lz = L[a + 2], lw = L[a + 3]; let dw = w * lw + x * lx + y * ly + z * lz, dx = x * lw - w * lx - y * lz + z * ly, dy = y * lw - w * ly - z * lx + x * lz, dz = z * lw - w * lz - x * ly + y * lx; if (dw < 0) { dx = -dx; dy = -dy; dz = -dz; dw = -dw; }
      const sn = sqrt(dx * dx + dy * dy + dz * dz), f = (sn > 0.25 ? (2 * Math.atan2(sn, dw)) / sn : 2 + (sn * sn) / 3) / dt; let vx = dx * f, vy = dy * f, vz = dz * f; const ax = vx - W[b], ay = vy - W[b + 1], az = vz - W[b + 2], c = sqrt(ax * ax + ay * ay + az * az), m = limit * dt;
      if (c > m) {
        const k = m / c, wx = W[b], wy = W[b + 1], wz = W[b + 2]; vx = wx + ax * k; vy = wy + ay * k; vz = wz + az * k; const an = sqrt(vx * vx + vy * vy + vz * vz) * dt, h = an > 1e-7 ? (Math.sin(an / 2) / an) * dt : dt / 2, ex = vx * h, ey = vy * h, ez = vz * h, ew = Math.cos(an / 2);
        x = ew * lx + ex * lw + ey * lz - ez * ly; y = ew * ly + ey * lw + ez * lx - ex * lz; z = ew * lz + ez * lw + ex * ly - ey * lx; w = ew * lw - ex * lx - ey * ly - ez * lz;
        // the new difference: from what is wanted to what he does
        const gx = Q[a], gy = Q[a + 1], gz = Q[a + 2], gw = Q[a + 3]; let rw = w * gw + x * gx + y * gy + z * gz, rx = x * gw - w * gx - y * gz + z * gy, ry = y * gw - w * gy - z * gx + x * gz, rz = z * gw - w * gz - x * gy + y * gx; if (rw < 0) { rx = -rx; ry = -ry; rz = -rz; rw = -rw; }
        const r = sqrt(rx * rx + ry * ry + rz * rz), t = r > 1e-6 ? (2 * Math.atan2(r, rw)) / r : 2; O[b] = rx * t; O[b + 1] = ry * t; O[b + 2] = rz * t; U[b] = vx - (wx - U[b]); U[b + 1] = vy - (wy - U[b + 1]); U[b + 2] = vz - (wz - U[b + 2]); this.on[i] = 1;
      }
      W[b] = vx; W[b + 1] = vy; W[b + 2] = vz;
      const l = 1 / sqrt(x * x + y * y + z * z + w * w); x *= l; y *= l; z *= l; w *= l;
    } else { W[b] = W[b + 1] = W[b + 2] = O[b] = O[b + 1] = O[b + 2] = U[b] = U[b + 1] = U[b + 2] = 0; this.on[i] = 0; }
    L[a] = R[a] = x; L[a + 1] = R[a + 1] = y; L[a + 2] = R[a + 2] = z; L[a + 3] = R[a + 3] = w; return this.on[i];
  }
}
