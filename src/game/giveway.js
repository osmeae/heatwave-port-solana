// Sirens and horns: who wants to get past, and what the other drivers do about it.
//   siren behind    step aside (outer lane towards the kerb, inner lane towards the median) and keep rolling, a little slower
//   siren right behind for three seconds or more    it is meant for me: find room at the side, stop there with the hazard lights on, and go on when it is over
//   siren ahead     the oncoming side slows down and keeps to its right
//   siren across    wait before the junction
//   your horn       the driver right in front of you makes room after a moment; some take longer to notice
//   a flat tyre     the same way to the side; then the driver gets out
// car.yt: seconds it still gives way, car.yo: metres to the left (+) or right (-) of its lane, car.ycap: top speed meanwhile, car.yx: seconds it waits at the line,
// car.yb: seconds a siren has been right behind it, car.pull: on its way to the side, or standing there (car.still)
import { ROADTYPES } from '../world/citygen.js';

const LONG = 3, NEAR = 17; // seconds and metres behind a car until its driver knows who is meant

export function alarms(T) {
  const A = (T.loud ||= []), g = T.g, me = g.player && g.player.vehicle; A.length = 0;
  for (const v of g.vehicles.list) {
    if (v.dead || v.stowed) continue; const own = v === me, horn = own && v.horn && !v.siren; if (!v.siren && !horn) continue;
    const sp = v.ai ? v.ai.speed : Math.abs(v.speed || 0); if (!own && sp < 2.5) continue; // standing with the lights on: nobody wants to get past
    const e = v.group.matrixWorld.elements, l = Math.hypot(e[8], e[10]) || 1; A.push({ v, horn, x: e[12], z: e[14], fx: e[8] / l, fz: e[10] / l, R: horn ? 24 : Math.min(85, 36 + sp * 2) });
  }
  return A;
}

// is the strip `off` metres beside this car free, from `a` behind to `b` ahead of it?
function free(T, car, off, a, b) {
  const p = car.v.group.position, y = car.hwY || 0, fx = Math.sin(y), fz = Math.cos(y), L = off - (car.oc || 0);
  for (const v of T.g.vehicles.list) {
    if (v === car.v || v.stowed) continue; const q = v.group.position, dx = q.x - p.x, dz = q.z - p.z, w = dx * fx + dz * fz; if (w < a - v.T.L / 2 || w > b + v.T.L / 2) continue;
    if (Math.abs(dx * fz - dz * fx - L) < 1.95) return false;
  }
  return true;
}

// on the way to the side of the road and what happens there; returns false when it is over
function pullOver(T, car, h) {
  const U = car.pull, P = car.path, R = P && P.kind === 'lane' ? ROADTYPES[P.rd.type] : null; U.t += h;
  if (U.go === undefined) { // look for room while rolling on slowly
    car.yt = 0.5; car.ycap = 6; if (!R) return true; const rest = P.stopS - car.s, inner = R.lanes > 1 && !P.k, kerb = R.lanes > 1 ? -0.78 : -0.9; car.yo = inner ? 0.62 : kerb; if (rest < 5 || ((rest < 14 || car.s < 7 + car.v.T.L / 2) && U.t < 12)) return true; // too close to a junction: after it (they used to stop on the crossing)
    const w = R.lanes > 1 ? (inner ? -(R.lw + 0.78) : kerb) : R.parking ? -(R.lw + R.parking) / 2 : kerb; if (w === kerb || free(T, car, w, -8, 10)) U.go = w; else if (U.t > 6) U.go = car.yo; else return true;
  }
  if (!U.there) { car.yt = 0.5; car.ycap = 4.2; car.yo = U.go; if (R && (Math.abs((car.oc || 0) - U.go) < 0.18 || U.t > 14)) { U.there = 1; U.s = 0; } return true; }
  car.yo = U.go; car.yt = 0.5; car.ycap = 4.2; car.still = true; U.s += h;
  if (U.flat) { if (U.s > 2.2 && car.speed < 0.1) { car.still = false; car.pull = null; T.g.traffic.driverOut(car.v); } return true; }
  const v = U.by, p = car.v.group.position, q = v.group.position, dx = q.x - p.x, dz = q.z - p.z, y = car.hwY || 0, on = v.siren && !v.dead && !v.stowed && dx * Math.sin(y) + dz * Math.cos(y) < 9 && dx * dx + dz * dz < 900; // still behind me, or beside me
  U.gone = on ? 0 : (U.gone || 0) + h; if ((U.gone > 2 || U.s > 60) && (free(T, car, 0, -16, 5) || U.gone > 9)) { car.still = false; car.pull = null; car.yb = -7; car.yo = 0; car.yt = 0; return false; }
  return true;
}

export function giveWay(car, A, h, T) {
  if (car.yt > 0) car.yt -= h; if (car.yx > 0) car.yx -= h;
  if (A.length && !car.cop && (car.yq = (car.yq || 0) - h) <= 0) {
    car.yq = 0.12; const p = car.v.group.position, y = car.hwY || 0, cx = Math.sin(y), cz = Math.cos(y); let heard = false, tail = null;
    for (const s of A) {
      if (s.v === car.v) continue; const dx = p.x - s.x, dz = p.z - s.z, ahead = dx * s.fx + dz * s.fz; if (ahead < -6 || ahead > s.R) continue;
      const side = Math.abs(dx * s.fz - dz * s.fx), same = cx * s.fx + cz * s.fz;
      if (same > 0.5) {
        if (side > (s.horn ? 3.4 : 9)) continue;
        if (s.horn) { heard = true; car.yh = (car.yh || 0) + 0.12; car.yw ??= 0.2 + Math.random() * 0.9; if (car.yh < car.yw) continue; car.yt = 3.4; car.ycap = 99; }
        else { car.yt = 1.6; car.ycap = ahead < 34 ? 7.5 : 11; if (ahead > 2 && ahead < NEAR && side < 2.6) tail = s; }
      } else if (s.horn) continue;
      else if (same < -0.5) { if (side < 13 && !(car.yt > 0.6)) { car.yt = 0.9; car.ycap = 6; } }
      else if (ahead > 3 && side < 45) car.yx = 0.8;
    }
    if (!heard && car.yh) { car.yh = Math.max(0, car.yh - 0.06); if (!car.yh) car.yw = undefined; }
    if (tail) { car.yb = (car.yb || 0) + 0.12; if (car.yb >= LONG && !car.pull && !car.ot) car.pull = { t: 0, by: tail.v }; } else if (car.yb) car.yb = car.yb > 0 ? Math.max(0, car.yb - 0.08) : Math.min(0, car.yb + 0.12);
  } else if (car.yb && !A.length) car.yb = 0;
  if (car.flat && !car.pull) car.pull = { t: 0, flat: 1 };
  if (car.pull && T && pullOver(T, car, h)) return;
  const P = car.path; if (!(car.yt > 0) || !P || P.kind !== 'lane') { car.yo = 0; return; }
  const R = ROADTYPES[P.rd.type]; car.yo = R.lanes > 1 ? (P.k ? -0.7 : 0.62) : -0.72;
}
