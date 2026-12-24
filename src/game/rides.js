// What the key "get in" would get you into right now. One answer for the sign on the screen (features/hints.js) and for the key itself
// (player.js, plane.js, heli.js, boats.js): they used to measure on their own, and with a car parked next to a plane the sign said
// "Fly" while the key took you back into the car. Distances are to the outside of the thing; an aircraft wins against a car that stands beside it.
import { HWX } from '../core/hooks.js';

const FROM_AIRCRAFT = 1.6, REACH = 2.6;
export function rideAt(p) {
  if (p.state !== 'foot' && p.state !== 'swim') return null; const g = p.g, P = p.renderPos; let best = null;
  const add = (kind, name, d, it, plus = 0) => { const s = d - plus; if (!best || s < best.s) best = { kind, name, d, s, it }; };
  if (p.state === 'foot') {
    const v = g.vehicles.nearest(P, REACH, (x) => !x.dead && x.driver !== p); if (v) add('car', '', Math.max(0, v.group.position.distanceTo(P) - v.T.W / 2), v);
    const h = HWX.heliNear && HWX.heliNear(p, 4.8); if (h) add('heli', 'Fly the helicopter', Math.max(0, h.d - 1.2), h.h, FROM_AIRCRAFT);
    const a = HWX.planeNear && HWX.planeNear(P, 4.2); if (a) add('plane', `Fly the ${a.p.S.name}`, a.d, a.p, FROM_AIRCRAFT);
  }
  const f = p.state === 'foot' && HWX.funNear && HWX.funNear(p); if (f) add('fun', `Ride the ${f.r.name}`, f.d, f.r);
  const b = HWX.boat && HWX.boat.near && HWX.boat.near(p, 3); if (b) add('boat', `Drive the ${b.b.name}`, b.d ?? 1, b.b);
  return best;
}
HWX.ride = rideAt;
