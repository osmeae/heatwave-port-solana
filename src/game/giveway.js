// Sirens and horns: who wants to get past, and what the other drivers do about it.
//   siren behind    pull over (outer lane to the kerb, inner lane to the median), crawl, and go on when it has passed
//   siren ahead     the oncoming side slows down and keeps to its right
//   siren across    wait before the junction
//   your horn       the driver right in front of you makes room after a moment; some take longer to notice
// car.yt: seconds it still gives way, car.yo: metres to the left (+) or right (-) of its lane, car.ycap: top speed meanwhile, car.yx: seconds it waits at the line
import { ROADTYPES } from '../world/citygen.js';

export function alarms(T) {
  const A = (T.loud ||= []), g = T.g, me = g.player && g.player.vehicle; A.length = 0;
  for (const v of g.vehicles.list) {
    if (v.dead || v.stowed) continue; const own = v === me, horn = own && v.horn && !v.siren; if (!v.siren && !horn) continue;
    const sp = v.ai ? v.ai.speed : Math.abs(v.speed || 0); if (!own && sp < 2.5) continue; // standing with the lights on: nobody wants to get past
    const e = v.group.matrixWorld.elements, l = Math.hypot(e[8], e[10]) || 1; A.push({ v, horn, x: e[12], z: e[14], fx: e[8] / l, fz: e[10] / l, R: horn ? 24 : Math.min(85, 36 + sp * 2) });
  }
  return A;
}

export function giveWay(car, A, h) {
  if (car.yt > 0) car.yt -= h; if (car.yx > 0) car.yx -= h;
  if (A.length && !car.cop && (car.yq = (car.yq || 0) - h) <= 0) {
    car.yq = 0.12; const p = car.v.group.position, y = car.hwY || 0, cx = Math.sin(y), cz = Math.cos(y); let heard = false;
    for (const s of A) {
      if (s.v === car.v) continue; const dx = p.x - s.x, dz = p.z - s.z, ahead = dx * s.fx + dz * s.fz; if (ahead < -6 || ahead > s.R) continue;
      const side = Math.abs(dx * s.fz - dz * s.fx), same = cx * s.fx + cz * s.fz;
      if (same > 0.5) {
        if (side > (s.horn ? 3.4 : 9)) continue;
        if (s.horn) { heard = true; car.yh = (car.yh || 0) + 0.12; car.yw ??= 0.2 + Math.random() * 0.9; if (car.yh < car.yw) continue; car.yt = 3.4; car.ycap = 99; }
        else { car.yt = 1.8; car.ycap = ahead < 30 ? 1.6 : 4.5; }
      } else if (s.horn) continue;
      else if (same < -0.5) { if (side < 13 && !(car.yt > 0.6)) { car.yt = 0.9; car.ycap = 6; } }
      else if (ahead > 3 && side < 45) car.yx = 0.8;
    }
    if (!heard && car.yh) { car.yh = Math.max(0, car.yh - 0.06); if (!car.yh) car.yw = undefined; }
  }
  const P = car.path; if (!(car.yt > 0) || !P || P.kind !== 'lane') { car.yo = 0; return; }
  const R = ROADTYPES[P.rd.type]; car.yo = R.lanes > 1 ? (P.k ? -0.7 : 0.62) : -0.72;
}
