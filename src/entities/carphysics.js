import { GROUPS, membership } from '../world/physics.js';
import { HWX } from '../core/hooks.js';
import { carSpec, pull, SHIFT, ROLL } from './carspec.js';
import { reflexes } from './cardriver.js';

// The driving physics of one car, called once per physics sub-step (1/60 s).
// Rapier keeps the body, the collisions and the four suspension rays. Springs, tyres, steering, gearbox and brakes are worked out here and
// handed back as ONE push and ONE twist per step: that is steadier and costs fewer calls than a dozen forces.
//
// The steering is the important part. A held key does not ask for a wheel angle, it asks for the front tyres to work at their best slip angle.
// The wheels are therefore turned relative to the direction in which the front axle is really moving: that is always the tightest turn the
// tyres can give, at any speed, and it points the wheels into a slide by itself when the tail steps out.
const RAYS = membership(0xffff, GROUPS.STATIC | GROUPS.CAR | GROUPS.PROP);
const G = 9.81, SUB = 4; // tyres react faster than 60 times a second, so their part of the step is cut into four
const KP = 0.1; // wheel slip of the best braking or pulling grip (10 %)
const SOFT = 1.5; // m/s; slip is measured against at least this speed, so nothing blows up at a standstill
const GRIP = 1.085; // tyre friction needed per g of cornering (inner and outer wheels do not share the load evenly)
const SURF = { road: 1, hard: 1, grass: 0.62, sand: 0.55 }, DRAG = { grass: 0.5, sand: 1.1 };

const cl = (x, a, b) => (x < a ? a : x > b ? b : x);
const ss = (a, b, x) => { const t = cl((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const to = (x, y, d) => (x < y ? Math.min(y, x + d) : Math.max(y, x - d)); // move x towards y by at most d
const curve = (p) => (p < 1 ? p * (2 - p) : 1 - 0.14 * (1 - 1 / (1 + 0.5 * (p - 1) * (p - 1)))); // grip against slip: a rounded peak at 1, then a gentle fall
const wish = (s) => 1 - Math.sqrt(1 - 0.985 * s); // slip that gives the share s (0-1) of the full cornering force

const P = { x: 0, y: 0, z: 0 }, Q = { x: 0, y: 0, z: 0, w: 1 }, L = { x: 0, y: 0, z: 0 }, A = { x: 0, y: 0, z: 0 }, N = { x: 0, y: 0, z: 0 }, J = { x: 0, y: 0, z: 0 }, K = { x: 0, y: 0, z: 0 };
const f4 = () => new Float64Array(4), load = f4(), cap = f4(), cosA = f4(), sinA = f4(), drive = f4(), stop = f4(), comp = f4(), Nx = f4(), Ny = f4(), Nz = f4();

export function makeState(v) {
  const s = carSpec(v.type, v.T), c = v.body.localCom(), d = v.wheelDefs, S = {
    s, cy: c.y, cz: c.z, x: d.map((w) => w.x - c.x), z: d.map((w) => w.z - c.z), r: d.map((w) => w.r),
    len: f4(), len0: f4(), kerb: f4(), spin: f4(), rho: f4(), slide: f4(), mu: f4(), touch: [1, 1, 1, 1], surf: ['road', 'road', 'road', 'road'],
    I: (s.m * (v.T.L * v.T.L + v.T.W * v.T.W)) / 12, look: 0, back: false,
    // all of these change every step; starting them as fractions keeps the object in one shape for the JavaScript engine
    key: 0.5, ask: 0.5, steer: 0.5, steer0: 0.5, gas: 0.5, brk: 0.5, gear: 0, shift: 0.5, wait: 0.5, loose: 0.5, upset: 0.5, rNext: 0.5, rWant: 0.5, air: 0.5, land: 0.5, rpm: 0.5, lat: 0.5, long: 0.5, path: 0.5, still: 0.5, inSteer: 0.5, inGas: 0.5, think: Math.random() * 0.1 + 0.001, dodge: 0.5, dodging: false, wantSteer: 0.5, slowDown: 0.5,
  };
  v.gear = 1; v.rpm = 850.5;
  S.a = (S.z[0] + S.z[1]) / 2; S.b = -(S.z[2] + S.z[3]) / 2; S.wb = S.a + S.b;
  S.load0 = [0, 1, 2, 3].map((i) => (s.m * G * (i < 2 ? S.b : S.a)) / S.wb / 2);
  resetState(S, v.rest); return S;
}
export function resetState(S, rest, speed = 0, steer = 0) {
  S.len.fill(rest - S.s.sag); S.len0.set(S.len); S.kerb.fill(0); S.touch.fill(1); S.spin.fill(speed); S.rho.fill(0); S.slide.fill(0); S.mu.fill(1); S.surf.fill('road');
  S.key = 0; S.ask = 0; S.steer = S.steer0 = steer; S.gas = 0; S.brk = 0; S.gear = 0; S.shift = 0; S.wait = 0; S.back = false; S.loose = 0; S.upset = 0; S.rNext = NaN; S.rWant = 0; S.air = 0; S.land = 0; S.rpm = 850; S.lat = 0; S.long = 0; S.path = 0; S.still = 9; S.dodge = 0; S.dodging = false; S.slowDown = 0;
}

// what a wheel stands on. One wheel is looked up per step: that is every wheel 15 times a second, plenty for grass and sand
function ground(v, S, i, x, z) {
  const c = v.vc.wheelGroundObject(i), h = c && v.sys.game.physics.handles.get(c.handle), k = (h && h.surf) || (h && h.kind === 'sand' ? 'sand' : h && HWX.chase && HWX.chase.surface ? HWX.chase.surface(x, z) : 'road');
  S.surf[i] = k; S.mu[i] = SURF[k] || 1;
}

export function stepCar(v, dt) {
  const S = v.dyn, s = S.s, b = v.body, vc = v.vc, m = s.m, T = v.T, me = v.driver, ai = !me;
  b.translation(P); b.rotation(Q); b.linvel(L); b.angvel(A);
  const x2 = Q.x + Q.x, y2 = Q.y + Q.y, z2 = Q.z + Q.z, xx = Q.x * x2, xy = Q.x * y2, xz = Q.x * z2, yy = Q.y * y2, yz = Q.y * z2, zz = Q.z * z2, wx = Q.w * x2, wy = Q.w * y2, wz = Q.w * z2;
  const Xx = 1 - yy - zz, Xy = xy + wz, Xz = xz - wy, Yx = xy - wz, Yy = 1 - xx - zz, Yz = yz + wx, Zx = xz + wy, Zy = yz - wx, Zz = 1 - xx - yy; // the car's left, up and forward in the world
  const sp = Math.sqrt(L.x * L.x + L.z * L.z), ahead = L.x * Zx + L.y * Zy + L.z * Zz, all = Math.sqrt(sp * sp + L.y * L.y);
  v.speed = ahead < 0 ? -all : all;
  S.inSteer = v.steer; S.inGas = v.throttle; if (ai && !v.blunt && (v.police || v.hwL || (v.ai && v.ai.mind)) && !v.dead) reflexes(v, S, dt);

  // ---------- springs ----------
  vc.updateVehicle(dt, undefined, RAYS);
  const rest = v.rest, kerbRate = cl(Math.abs(ahead) * 3, 8, 30); let on = 0, nx = 0, ny = 0, nz = 0, Fx = 0, Fy = 0, Fz = 0, Mx = 0, My = 0, Mz = 0;
  for (let i = 0; i < 4; i++) {
    S.len0[i] = S.len[i]; let len = vc.wheelSuspensionLength(i); const hit = len !== null && len < rest && vc.wheelIsInContact(i); load[i] = 0;
    if (!hit) { S.len[i] = to(S.len[i], rest, dt * 1.5); S.kerb[i] = 0; S.touch[i] = 0; continue; }
    vc.wheelContactNormal(i, N); const up = Math.max(0.3, N.x * Yx + N.y * Yy + N.z * Yz), lx = S.x[i], lz = S.z[i], ly = S.r[i] + rest - s.sag - S.cy;
    const rx = Xx * lx + Yx * ly + Zx * lz, ry = Xy * lx + Yy * ly + Zy * lz, rz = Xz * lx + Yz * ly + Zz * lz; // from the centre of mass to the top of the spring
    const vn = (L.x + A.y * rz - A.z * ry) * N.x + (L.y + A.z * rx - A.x * rz) * N.y + (L.z + A.x * ry - A.y * rx) * N.z, rate = -vn / up; // how fast the spring is pressed together
    // A kerb is a sudden step for a ray, but a round, soft tyre climbs it over some distance: hide the step and let it in gradually.
    const jump = S.touch[i] ? S.len[i] - S.kerb[i] - rate * dt - len : 0; let k = S.kerb[i] * Math.exp(-kerbRate * dt); const grow = S.kerb[i] - k;
    if (Math.abs(jump) > 0.028 && Math.abs(jump) < 0.4) k = cl(k + jump, -0.2, 0.2); S.kerb[i] = k; S.touch[i] = 1; len = Math.min(rest, len + k);
    S.len[i] = len; const c = rest - len, deep = c - s.sag - 0.1, r = cl(rate + cl(grow / dt, -1.2, 1.2) * 0.35, -4, 5);
    load[i] = (s.k * c + (deep > 0 ? s.k * 5 * deep : 0) + s.c * (r > 0 ? 0.85 : 1.15) * (deep > 0 ? 1.6 : 1) * (S.land > 0 ? 1.9 : 1) * r) * m; comp[i] = c;
    Nx[i] = N.x; Ny[i] = N.y; Nz[i] = N.z; on++; nx += N.x; ny += N.y; nz += N.z;
  }
  for (let i = 0; i < 4; i += 2) if (S.touch[i] && S.touch[i + 1]) { const f = s.bar * m * (comp[i] - comp[i + 1]); load[i] += f; load[i + 1] -= f; } // anti-roll bars
  v.grounded = on > 0; if (on && S.air > 0.2) S.land = 0.8; S.land = Math.max(0, S.land - dt); S.air = on ? 0 : S.air + dt;

  // ---------- pedals ----------
  let cmd = v.dead ? 0 : S.inGas, brk = v.brake > 0 ? v.brake : 0, gas = 0, rev = 0;
  const parked = (ai && !v.police && (!v.ai || v.ai.crashed)) || v.dead, hb = v.handbrake || false;
  if (cmd > 0.02) { S.back = false; S.wait = 0; if (ahead < -0.5) brk = Math.max(brk, cmd); else gas = cmd; }
  else if (cmd < -0.02) { // S brakes first; reverse goes in only after the car has stood still for a moment
    if (!S.back) { if (ahead > 0.35) { S.wait = 0; } else S.wait += dt; if (S.wait > (ai ? 0.07 : 0.24)) S.back = true; else brk = Math.max(brk, -cmd); }
    if (S.back) rev = -cmd;
  } else { S.back = false; S.wait = 0; if (parked) brk = Math.max(brk, 0.3); }
  S.gas = to(S.gas, gas, dt * (gas > S.gas ? 9 : 14)); S.brk = to(S.brk, brk, dt * (brk > S.brk ? 9.5 : 16));
  v.brakeLevel = S.brk; if (S.brk > 0.3) S.gas = Math.min(S.gas, 0.2);

  if (!on) { // in the air: nothing to push against
    for (let i = 0; i < 4; i++) { S.spin[i] = hb && i > 1 ? 0 : S.spin[i] * 0.998; S.rho[i] = S.slide[i] = 0; }
    b.setAngvel({ x: A.x * 0.995, y: A.y * 0.995, z: A.z * 0.995 }, true); v.slip = 0; S.rNext = NaN; S.steer0 = S.steer; steerWheels(v, S, dt, ahead, 0, 0, 0, hb); return;
  }
  { const l = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1; nx /= l; ny /= l; nz /= l; }

  // ---------- the car seen from above: speed forward (U), to the left (V), turning to the left (R) ----------
  const zn = Zx * nx + Zy * ny + Zz * nz; let fx = Zx - nx * zn, fy = Zy - ny * zn, fz = Zz - nz * zn; const fl = Math.sqrt(fx * fx + fy * fy + fz * fz) || 1; fx /= fl; fy /= fl; fz /= fl;
  const lx = ny * fz - nz * fy, ly = nz * fx - nx * fz, lz = nx * fy - ny * fx;
  let U = L.x * fx + L.y * fy + L.z * fz, V = L.x * lx + L.y * ly + L.z * lz, R = A.x * nx + A.y * ny + A.z * nz; const U0 = U, V0 = V, R0 = R;
  if (S.rNext === S.rNext) { const d = Math.abs(R - S.rNext); if (d > 0.35) S.upset = Math.min(1.5, S.upset + d); } // somebody hit us: let the car spin like a real one for a moment
  S.upset = Math.max(0, S.upset - dt / 0.9); const hurt = Math.min(1, S.upset);
  { const i = (S.look = (S.look + 1) & 3); if (load[i] > 0) ground(v, S, i, P.x + Xx * S.x[i] + Zx * S.z[i], P.z + Xz * S.x[i] + Zz * S.z[i]); }

  // ---------- grip of each tyre ----------
  // Real load shift is used, but only partly: enough that braking helps the front tyres to turn, not so much that the tail gets light and lets go.
  // `loose` is the drift: the handbrake breaks the tail loose, the gas keeps it loose while the car slides, and it grips again when you let go.
  const tailway = Math.atan2(V - S.b * R, Math.max(Math.abs(U), 1)), angle = me && S.loose > 0 ? Math.abs(Math.atan2(V, U)) : 0;
  if (hb && sp > 3.5) { S.loose = Math.min(1, S.loose + dt / 0.08); S.still = 0; }
  else if (me ? s.hang > 0 && S.gas > 0.4 && sp > 5 && S.loose > 0.25 && linked(S, angle, dt) : S.gas > 0.5 && Math.abs(tailway) > 0.16 && sp > 5 && S.loose > 0.4) S.loose = to(S.loose, me ? s.hang : 0.8, dt * 1.5);
  else S.loose = Math.max(0, S.loose - dt / (me ? (s.hang ? (S.still > 0 ? 0.35 : 0.7) : 0.9) : 0.45));
  const cop = v.police && ai ? 1 + 0.2 * ((HWX.chase && HWX.chase.copGrip) || 0.68) : 1, all4 = GRIP * s.grip * cop * (v.dead ? 0.5 : 1) * (1 - S.loose * S.gas * (me ? s.wide + 0.3 * Math.max(0, 1 - 1.1 / s.grip) : Math.max(0, 1 - 1.1 / s.grip))); // drifting with the gas down is wide and fast, not a sharp brake
  let sum = 0, capSum = 0, mu = 0, soft = 0;
  for (let i = 0; i < 4; i++) {
    const n0 = S.load0[i]; let n = Math.min(load[i], 2.2 * n0); if (!(load[i] > 0)) { cap[i] = load[i] = 0; continue; }
    n = n0 * Math.min(1, n / (0.25 * n0)) * 0.4 + n * 0.6; const rear = i > 1;
    cap[i] = all4 * (v.flats >> i & 1 ? 0.62 : 1) * (v.oily > 0 ? 0.14 : 1) * S.mu[i] * (rear ? s.tail * (1 - (me && !(hb && S.gas < 0.4) ? 0.1 : 0.2 + 0.1 * S.gas) * S.loose) * (1 - 0.55 * hurt) : 1) * n * (1.12 - 0.12 * (n / n0)); sum += load[i] = Math.min(load[i], m * 32); capSum += cap[i]; mu += S.mu[i]; soft += (DRAG[S.surf[i]] || 0) * load[i];
  }
  mu /= on; soft /= sum || 1;

  // ---------- steering ----------
  let turn = steerWheels(v, S, dt, U, V, R, mu, hb);
  if (v.flats) for (let i = 0; i < 4; i++) if (v.flats >> i & 1) turn += Math.sign(S.x[i]) * (i < 2 ? 0.045 : 0.02) * Math.min(1, U / 14); // the driver has to hold against it

  // ---------- engine, gearbox, brakes ----------
  const slow = Math.abs(U), force = v.dead ? 0 : gearbox(v, S, dt, U), nd = T.drive === 'awd' ? 4 : 2, shiftBack = me ? 0.65 * S.loose : 0; // in a drift all wheel drive sends its power to the rear wheels
  const coast = (slow > 0.6 && !hb ? (0.42 + 0.017 * slow) * (1 - Math.min(1, S.gas * 5)) * (rev ? 0 : 1) : 0) + ROLL; // engine braking when off the gas
  const brakes = S.brk * s.brake * G * Math.sqrt(cop) * (0.32 + 0.68 * ss(0, 3.4, slow)); // the pedal eases off before the car stops, so it settles instead of snapping
  for (let i = 0; i < 4; i++) {
    const rear = i > 1, driven = T.drive === 'awd' || (T.drive === 'rwd' ? rear : !rear), share = sum ? load[i] / sum : 0;
    drive[i] = driven && cap[i] > 0 ? (force / nd) * (nd === 4 ? (rear ? 1.2 + shiftBack : 0.8 - shiftBack) : 1) : 0; if (drive[i] > 0 && v.flats >> i & 1) drive[i] = Math.min(drive[i], 0.7 * cap[i]); if (rev && driven) drive[i] = (-rev * 0.36 * m * G * cl(1 - slow / 9.5, 0, 1) * 1.3) / nd;
    stop[i] = m * share * (brakes * (rear ? 0.9 : 1.08) + soft + (v.flats >> i & 1 ? 0.07 * G * Math.min(1, slow / 4) : 0)) + (driven ? (m * coast) / nd : 0); if (hb && rear) stop[i] = 2.2 * cap[i] + 200; // a flat tyre drags, and pulls the car to its side
  }

  // ---------- standing still: hold the car exactly, also on a slope ----------
  const stand = slow < 0.4 && Math.abs(V) < 0.4 && Math.abs(R) < 0.5 && S.gas < 0.03 && !rev && !(T.tank && v.steer); let Jf = 0, Jl = 0, Jr = 0;
  if (T.tank && !stand) {
    // two tracks: each pushes or brakes on its own side, so it turns by driving them at different speeds, even on the spot. Sideways it hardly slides at all.
    const lim = 0.95 * capSum * dt, back = U < -0.4 ? -1 : 1, st = v.dead ? 0 : v.steer * back, a = (v.dead ? 0 : S.gas * 3.3 * cl(1.06 - (slow / T.top) ** 2, 0, 1)) - rev * 3.2 * cl(1 - slow / 7, 0, 1); let u = U + a * dt; const d = (brakes + coast + soft * 0.4 + Math.abs(st) * 0.045 * slow + (hb ? 6 : 0)) * dt; u = u > 0 ? Math.max(0, u - d) : Math.min(0, u + d);
    Jf = cl(m * (u - U + G * fy * dt * (S.gas || rev ? 0 : 1)), -lim, lim); Jl = cl(m * (G * ly * dt - V * Math.min(1, 12 * dt)), -lim, lim); const want = st * (0.95 - 0.028 * slow) * (S.mu[0] > 0 ? 1 : 0); Jr = S.I * cl(9 * (want - R), -5, 5) * dt;
    for (let i = 0; i < 4; i++) { S.spin[i] = U - R * S.x[i]; S.rho[i] = 0; S.slide[i] = 0; }
  } else if (stand) {
    Jf = m * (G * fy * dt - 0.16 * U); Jl = m * (G * ly * dt - 0.16 * V); Jr = -0.2 * S.I * R; const j = Math.sqrt(Jf * Jf + Jl * Jl), lim = 0.9 * capSum * dt; if (j > lim) { Jf *= lim / j; Jl *= lim / j; }
    for (let i = 0; i < 4; i++) { S.spin[i] = 0; S.rho[i] = 0; S.slide[i] = 0; }
  } else {
    // ---------- tyres ----------
    const h = dt / SUB, launch = T.power > 1.2 && slow < 7 && S.gas > 0.9, burn = me && !hb ? s.burn * Math.min(1, S.loose * 1.4) * Math.tan(Math.min(0.8, angle)) : 0; let th = 0; // burn: the driven wheels of a drifting car spin so much that they push it along its path instead of holding it back
    for (let i = 0; i < 4; i++) { const d = i < 2 ? S.steer : 0, w = i < 2 && Math.abs(d) > 0.03 && slow < 12 ? Math.atan(S.wb / (S.wb / Math.tan(d) - S.x[i])) : d; cosA[i] = Math.cos(w); sinA[i] = Math.sin(w); } // the inner wheel turns a little more
    for (let k = 0; k < SUB; k++) {
      const fb = U + V * th, lb = V - U * th; let Ff = 0, Fl = 0, M = 0;
      for (let i = 0; i < 4; i++) {
        const c = cap[i]; if (c <= 0) { S.spin[i] = hb && i > 1 ? 0 : S.spin[i]; S.rho[i] = S.slide[i] = 0; continue; }
        const du = fb - R * S.x[i], dv = lb + R * S.z[i], cs = cosA[i], sn = sinA[i], uw = du * cs + dv * sn, vw = dv * cs - du * sn; // speed of the contact patch along and across the wheel
        const ref = Math.max(Math.abs(uw), SOFT), kx = 1 / (KP * ref), sy = vw / ((i < 2 ? s.slipF : s.slipR) * ref); let w = S.spin[i], sx = (w - uw) * kx, p = Math.sqrt(sx * sx + sy * sy);
        // wheel speed: solved together with the tyre force (implicit), so that it stays calm at any speed; I is the wheel and drive line as kilograms at the tread
        const gx = (c * (p > 1e-3 ? curve(p) / p : 2)) * kx, I = 14 + (drive[i] ? 40 / (1 + S.gear) : 0); w = (w + (h / I) * (drive[i] + gx * uw)) / (1 + (h / I) * gx);
        const db = (h * stop[i]) / (I + h * gx); w = w > 0 ? Math.max(0, w - db) : Math.min(0, w + db);
        if (!(hb && i > 1)) { // anti-lock brakes and gentle traction control: keep some grip for turning
          const room = Math.sqrt(Math.max(0.2, 1.25 - sy * sy)) / kx, more = launch ? 3.2 : S.loose > 0.05 && i > 1 ? 1 + 3 * S.loose : 0.9;
          w = uw >= 0 ? cl(w, uw - room, uw + (burn && i > 1 ? Math.max(room * more, burn * Math.abs(vw)) : room * more)) : cl(w, uw - room * more, uw + room);
        }
        sx = (w - uw) * kx; p = Math.sqrt(sx * sx + sy * sy); const q = c * (p > 1e-3 ? curve(p) / p : 2), a = q * sx, e = -q * sy, f = a * cs - e * sn, l = a * sn + e * cs;
        S.spin[i] = w; S.rho[i] = p; S.slide[i] = Math.sqrt((w - uw) * (w - uw) + vw * vw); Ff += f; Fl += l; M += S.z[i] * l - S.x[i] * f;
      }
      const jf = (Ff - Fl * th) * h, jl = (Fl + Ff * th) * h; U += jf / m; V += jl / m; R += (M * h) / S.I; th += R * h; Jf += jf; Jl += jl; Jr += M * h;
    }
    // ---------- steadying hand: helps the car to follow the wheel and stops it from fish-tailing. Off with the handbrake and after a hit ----------
    const help = v.oily > 0 ? 0 : (1 - S.loose) * (1 - hurt) * cl(on / 4, 0, 1);
    if (help > 0 && slow > 2) {
      const tail = tailway * Math.sign(U0), lim = 1.25 * s.slipR, over = Math.abs(tail) > lim ? tail - Math.sign(tail) * lim : 0;
      const g = 1.2 + 0.105 * slow + 6.5 * (1 - ss(7, 14, slow)); // quick at town speeds, calm at high speed
      Jr += S.I * dt * help * cl(g * (turn - R0) + 14 * over, -7, 7);
    }
    if (me && S.loose > 0.05 && sp > 3) { const own = Math.min(1, S.loose * 1.6) * (1 - hurt); Jr += own * (S.I * dt * slide(S, dt, hb, sp, U0, V0, R0) - Jr); }
    else if (S.loose > 0.05 && sp > 3) {
      // The handbrake throws the tail out: turn towards the held key at a lively but catchable rate.
      if (hb) { const r = S.ask * 2.1 * ss(3, 8, sp); if (r * (r - R0) > 0) Jr += S.I * dt * cl(4 * (r - R0), -3.4, 3.4); }
      // In a drift with the gas down the steering sets how the slide angle changes: into the turn = deeper (up to about 40 degrees),
      // nothing = it fades slowly, the other way = straighten up. That is slow enough to be played with two keys.
      else {
        const way = Math.atan2(V0, U0), path = (G * (S.lat * Math.cos(way) - S.long * Math.sin(way))) / sp, in1 = tailway * U0 < 0 ? 1 : -1, into = S.ask * in1, deg = Math.abs(tailway);
        const rate = into > 0.1 ? 1.3 * into * (1 - deg / 0.74) : into < -0.1 ? 2.2 * into : -0.2, hold = S.gas > 0.5 && deg > 0.12 ? Math.min(1, S.loose * 1.3) : 0.4 * S.loose;
        Jr += S.I * dt * hold * cl(7 * (path + in1 * rate - R0), -8, 8);
      }
    }
  }
  S.rNext = R0 + Jr / S.I; S.lat = Jl / (m * dt * G); S.long = Jf / (m * dt * G);

  // ---------- add everything up ----------
  for (let i = 0; i < 4; i++) {
    if (!(load[i] > 0)) continue; const y = rest - s.sag - S.cy - S.len[i], x = S.x[i], z = S.z[i], rx = Xx * x + Yx * y + Zx * z, ry = Xy * x + Yy * y + Zy * z, rz = Xz * x + Yz * y + Zz * z, f = load[i] * dt;
    const a = Nx[i] * f, c = Ny[i] * f, d = Nz[i] * f; Fx += a; Fy += c; Fz += d; Mx += ry * d - rz * c; My += rz * a - rx * d; Mz += rx * c - ry * a;
  }
  const push = m * s.lift * sp * sp * dt * (on / 4), air = Math.min(0.02, (s.drag * all * dt) / m) * m; // pressed onto the road at speed; air drag
  const arm = Jf > 0 === U0 >= 0 ? Math.min(s.armGas, (0.5 * G * S.b * m * dt) / (Math.abs(Jf) + 1)) : s.armBrake; // the lean of the body, see carspec.js; the front wheels stay on the road
  J.x = Fx + fx * Jf + lx * Jl - nx * push - L.x * air; J.y = Fy + fy * Jf + ly * Jl - ny * push - L.y * air; J.z = Fz + fz * Jf + lz * Jl - nz * push - L.z * air;
  K.x = Mx + nx * Jr + fx * Jl * s.armRoll - lx * Jf * arm; K.y = My + ny * Jr + fy * Jl * s.armRoll - ly * Jf * arm; K.z = Mz + nz * Jr + fz * Jl * s.armRoll - lz * Jf * arm;
  const wake = !stand || !!me || Math.abs(v.throttle) > 0.02; b.applyImpulse(J, wake); b.applyTorqueImpulse(K, wake);

  // ---------- for sound, smoke and skid marks: how fast the tyres scrub over the road ----------
  let scrub = 0; for (let i = 0; i < 4; i++) if (S.rho[i] > 0.75 && S.slide[i] > scrub) scrub = S.slide[i];
  v.slip = Math.max(cl((scrub - 1.1) / 8, 0, 1), S.brk > 0.8 && sp > 8 ? 0.35 : 0, T.power > 1.2 && force > 0 && slow < 6 && S.gas > 0.9 ? 0.6 : 0); v.engineForce = force;
}

// The drift of the player's car. The keys do not turn the car, they set how fast the slide angle changes; which way the car goes and how fast
// is left to the tyres. So it can be played with keys that are only on or off: a tap moves the angle by a few degrees, holding A takes a left
// slide to its deepest angle (never further), holding D takes it through the middle into a right slide, letting go of everything ends it softly.
// Returns the turning force in rad/s2. b = slide angle, + = the nose points left of the way the car goes.
function slide(S, dt, hb, sp, U, V, R) {
  const s = S.s, way = Math.atan2(V, U), side = way > 0 ? -1 : 1, deg = Math.abs(way), into = cl(S.inSteer, -1, 1) * side, gas = ss(0.15, 0.6, S.gas);
  S.path += ((G * (S.lat * Math.cos(way) - S.long * Math.sin(way))) / sp - S.path) * (1 - Math.exp(-dt / 0.06)); // how fast the way of the car bends
  let rate, most = 7;
  if (hb) { rate = into * (gas * s.swing + (1 - gas) * Math.max(1.6, 2.1 - S.path * Math.sign(S.inSteer))) * ss(3, 5 + 3 * gas, sp) * (into > 0 ? 1 - gas * ss(0.7, 1, deg) : 1); most = 9; } // with the gas down it stops at about 50 degrees, without it the car swings right round
  else {
    const free = 1 - Math.abs(into), turn = into > 0 ? into * Math.max(1.6 * (1 - deg / (s.deep + s.whip * S.loose)), -0.7) : 1.7 * into; // the key: deeper, or out of the slide and on to the other side
    const rest = -free * (s.fade + 0.85 * Math.max(0, S.path * side)) * Math.min(1, deg / 0.1), end = -Math.min(0.9, deg / 0.45); // no key: the nose stays about where it points and the car comes round to it; no gas: it ends in about 0.8 s
    rate = end + (turn + rest - end) * gas; most = 3.6 + 3.4 * gas;
  }
  return cl(8 * (S.path + side * rate * s.nimble - R), -most * s.nimble, most * s.nimble);
}
// Is this still a drift? Yes while the car is sideways, and for a moment more when a key is held: that is a slide on its way to the other side.
function linked(S, angle, dt) { S.still = angle > 0.14 ? 0 : S.still + dt; return S.still < (Math.abs(S.ask) > 0.5 ? 0.5 : 0.12); }

// Turns the front wheels and returns the turning rate the driver is asking for (radians per second).
function steerWheels(v, S, dt, U, V, R, mu, hb) {
  const s = S.s, slow = Math.abs(U), cmd = cl(S.inSteer, -1, 1);
  // a key is only on or off: build the wish up quickly but smoothly (a little calmer at high speed), let go faster
  const out = Math.abs(cmd) > Math.abs(S.key) && cmd * S.key >= 0; S.key = to(S.key, cmd, dt * (out ? 7.5 - 0.055 * Math.min(slow, 45) : 10)); S.ask += (S.key - S.ask) * (1 - Math.exp(-30 * dt));
  if (Math.abs(S.ask) < 1e-3 && !cmd) S.ask = 0; const a = S.ask, sg = a < 0 ? -1 : 1, n = Math.abs(a); let d, want = 0;
  if (U > 1.2) {
    const front = Math.atan2(V + S.a * R, U), tail = Math.atan2(V - S.b * R, U), side = tail * sg; // direction in which the front axle and the tail are moving
    const slip = ss(s.slipR, 2.2 * s.slipR, Math.abs(tail)), counter = front * slip * (hb ? 0.5 : 0.92) * (1 - 0.6 * Math.min(1, S.upset)); // hands off in a slide: the wheels follow the road
    const deep = side < 0 && !(v.driver && !hb && S.loose > 0.05) ? 1 - ss(0.5, 0.85, -side) * (hb ? 0.35 : 0.9) : 1; // holding the key in a long drift must not spin the car round
    const base = counter + (front - counter) * ss(0, 0.3, n), best = base + sg * s.slipF * wish(n) * deep, lock = n * s.lock;
    d = sg > 0 ? Math.min(best, Math.max(lock, counter)) : Math.max(best, Math.min(-lock, counter));
    const grip = (s.grip * G + s.lift * U * U) * mu * (1 - 0.25 * S.brk) * 0.985 * n; want = sg * Math.min((U * Math.tan(Math.min(lock, 1.2))) / S.wb, grip / Math.max(U, 3));
  } else { d = (a * s.lock) / (1 + (U < 0 ? (U / 6) ** 2 : 0)); want = (U * Math.tan(d)) / S.wb; }
  S.steer0 = S.steer; S.steer = to(S.steer, cl(d, -s.lock, s.lock), dt * 6.5); v.steerS = S.steer; S.rWant += (want - S.rWant) * (1 - Math.exp(-dt / 0.05)); return S.rWant;
}

// Six gears with a short dip while changing up. Returns the pull of the engine at the wheels.
function gearbox(v, S, dt, U) {
  const s = S.s, slow = Math.abs(U), g = S.gear; S.shift = Math.max(0, S.shift - dt);
  if (g < 5 && slow > s.red[g] * 0.985 && S.shift <= 0) { S.gear++; S.shift = SHIFT; } else if (g > 0 && slow < s.red[g - 1] * (0.5 + 0.33 * S.gas)) S.gear--;
  let x = slow / s.red[S.gear]; if (v.driver && S.loose > 0.05 && v.T.drive !== 'fwd') x += 0.7 * Math.min(1, S.loose * 1.6) * S.gas * Math.max(0, Math.min(1, (S.spin[2] + S.spin[3]) / 2 / s.red[S.gear]) - x); // in a drift the engine is heard at the speed of the spinning wheels
  const idle = S.gear ? 0 : S.gas * 0.4 * Math.max(0, 1 - slow / 7); S.rpm = 850 + (v.T.fast ? 6550 : 5150) * Math.max(x, idle);
  v.gear = S.gear + 1; v.rpm = S.rpm; return S.gas > 0 && !S.back ? pull(s, slow, S.gear) * S.gas * (S.shift > 0.03 ? 0.35 : 1) : 0;
}
