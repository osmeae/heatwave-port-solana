// Where may the player (or the car) stand when a game is continued? Always on firm ground: never in a wall, in water, in the air,
// on a roof without stairs, or on the road in front of a car. Works on the static city, which is complete once the title shows.
import * as THREE from 'three';
import { GROUPS, membership } from '../world/physics.js';
import { MAP, WEST, BASE, LANE, ROADTYPES } from '../world/citygen.js';
import { roadY } from '../world/isle.js';
import { HWX } from '../core/hooks.js';
import { clamp, angWrap } from '../core/utils.js';

export const START = { x: 405.5, y: 0.17, z: 26, h: -Math.PI / 2 }; // where a new game begins
const RINGS = [0, 0.7, 1.5, 2.5, 3.5, 5, 7, 9, 12, 15, 19, 24, 30, 38, 48, 60];
const NO_TURN = { x: 0, y: 0, z: 0, w: 1 };
const GROUND = new Set(['ground', 'curb', 'sand', 'ramp', 'pad']); // things one stands on, not in
const LOW = -0.57, HIGH = 0.9; // street level, beach and jetties; anything higher is a roof or a car
const topAt = (x, z) => Math.max(HIGH, roadY(x, z) + 0.5); // … but the bridge to Isla Brava is a road
const ok = (...n) => n.every((v) => typeof v === 'number' && Number.isFinite(v));

export function siteAt(x, y, z) { // the shop, club, flat or car park around a point
  const l = (HWX.interiors && HWX.interiors.sites) || [];
  return l.find((s) => { try { return s.inside(x, y, z); } catch { return false; } }) || null;
}
export function roadAt(g, x, z, pad = 0) {
  for (const r of g.city.roads) { const [d, a] = r.axis === 'z' ? [Math.abs(x - r.pos), z] : [Math.abs(z - r.pos), x]; if (d < r.half + pad && a > r.a0 - pad && a < r.a1 + pad) return r; }
  return null;
}
export function floorAt(g, x, y, z, up = 1.1, down = 3) { // height of the ground below a point, null = nothing there
  const h = g.physics.ray(x, y + up, z, 0, -1, 0, up + down, GROUPS.STATIC);
  return h ? y + up - h.toi : null;
}
const wet = (x, z, floor) => !!HWX.water && floor < MAP.seaY + 0.13 && HWX.water.isWater(x, z);
// invisible walls that only stop cars, and the ground itself, are no obstacle
const solid = (g) => (c) => { const u = g.physics.handles.get(c.handle); return !(u && GROUND.has(u.kind)) && (c.collisionGroups() & 0xffff) !== GROUPS.CAR; };
function hits(g, shape, x, y, z, rot = NO_TURN, groups = GROUPS.STATIC | GROUPS.PROP, body = undefined) {
  return !!g.physics.world.intersectionWithShape({ x, y, z }, rot, shape, g.physics.R.QueryFilterFlags.EXCLUDE_SENSORS, membership(0xffff, groups), undefined, body, solid(g));
}
const inCar = (g, x, z, r) => g.vehicles.list.some((v) => { // cars are checked by position: some were placed a moment ago
  if (v.stowed) return false; const p = v.group.position, dx = x - p.x, dz = z - p.z, d2 = dx * dx + dz * dz; if (d2 > 30) return false;
  const f = v.forward(); return Math.abs(dx * f.z - dz * f.x) < v.T.W / 2 + r && Math.abs(dx * f.x + dz * f.z) < v.T.L / 2 + r;
});

// height to stand at, or null
function standable(g, x, y, z, { road = true, high = topAt(x, z) } = {}) {
  if (road && roadAt(g, x, z, 0.35)) return null;
  const f = floorAt(g, x, y, z); if (f === null || f > high || f < LOW - 3.2 || (f < LOW && !siteAt(x, f + 0.5, z)) || wet(x, z, f)) return null;
  const s = (g.svCapsule ||= new g.physics.R.Capsule(0.5, 0.34));
  return hits(g, s, x, f + 0.94, z) || inCar(g, x, z, 0.45) ? null : f;
}
function ring(g, x, y, z, max, opt = {}) {
  for (const r of RINGS) {
    if (r > max) break; if (r < (opt.min || 0)) continue;
    const n = r ? clamp(Math.ceil((r * 6.28) / 2.2), 8, 22) : 1;
    for (let i = 0; i < n; i++) { const a = (i / n) * 6.2832 + r, qx = x + Math.sin(a) * r, qz = z + Math.cos(a) * r, f = standable(g, qx, y, qz, opt); if (f !== null) return { x: qx, y: f + 0.03, z: qz, moved: r > 1.6 }; }
  }
  return null;
}

// want: { x, y, z } from the save. -> { x, y, z, moved, site }
export function footSpot(g, want, { min = 0 } = {}) {
  const start = { ...START, moved: true };
  if (!want || !ok(want.x, want.y, want.z) || Math.abs(want.x) > 4000 || Math.abs(want.z) > 4000) return start;
  let { x, y, z } = want;
  const site = siteAt(x, y + 0.5, z);
  if (site) {
    const f = floorAt(g, x, y, z); // furniture is only built when somebody comes near, and the spot was fine when the game was saved
    if (f !== null && !min) { const s = ring(g, x, y, z, 5, { road: false }); if (s && siteAt(s.x, s.y + 0.5, s.z) === site) return { ...s, site, moved: false }; }
    if (site.W) { const d = site.W.P(0, 0.2, -1.8); x = d[0]; z = d[2]; } // out at the door
    y = 0.2;
  }
  const isle = x < WEST.x1 + 40 && x > WEST.x0 - 60 && z > WEST.z0 - 4 && z < WEST.z1 + 60, fort = z < BASE.z1 - 2 && x < MAP.x0 - 1 && x > BASE.x0 - 60 && z > BASE.z0 - 60, air = isle ? WEST : fort ? (x > LANE.x0 && z > LANE.z0 - 60 ? LANE : BASE) : HWX.airport && HWX.airport.land, onAir = air && x < air.x1 - 1 + (isle ? 41 : 0) && x > air.x0 - 60 && z > air.z0 - 60 && z < air.z1 + 60;
  if (onAir && !(roadY(x, z) > HIGH && roadY(x, z) < y + 1)) { x = clamp(x, air.x0 + 6, air.x1 - 6); z = clamp(z, air.z0 + 6, air.z1 - 6); if (floorAt(g, x, Math.min(y, 1), z) === null) y = air.y; }
  let s = ring(g, x, y, z, 14, { min }) || (y > 1 || y < -1 ? ring(g, x, 0.3, z, 14, { min }) : null);
  if (!s && x > MAP.beachX0) s = ring(g, Math.min(x, 555), 0.2, clamp(z, MAP.z0 - 60, MAP.z1 + 60), 24); // swam or floated: up the beach
  if (!s) { const p = g.respawnPoint({ x, z }); s = ring(g, p.x, 0.3, p.z, onAir ? 60 : 38) || (onAir ? null : ring(g, p.x, 0.3, p.z, 60)); }
  return s ? { ...s, moved: Math.hypot(s.x - want.x, s.z - want.z) > 1.6 || Math.abs(s.y - want.y) > 1.2 } : start;
}

// is this pose fine for a car of this kind? -> floor height or null
function carFits(g, x, y, z, yaw, T) {
  const s = Math.sin(yaw), c = Math.cos(yaw), hs = [];
  for (const [a, b] of [[1, 1], [-1, 1], [1, -1], [-1, -1], [0, 0]]) { const lx = a * T.W * 0.45, lz = b * T.L * 0.42, f = floorAt(g, x + lx * c + lz * s, y, z - lx * s + lz * c, 0.9, 1.6); if (f === null) return null; hs.push(f); }
  const lo = Math.min(...hs), hi = Math.max(...hs), f = hs.reduce((a, b) => a + b) / 5;
  if (hi - lo > (hi > HIGH ? 0.75 : 0.5) || hi > topAt(x, z) || (lo < LOW && !siteAt(x, lo + 0.5, z)) || wet(x, z, lo)) return null;
  const box = new g.physics.R.Cuboid(T.W / 2, (T.H - 0.45) / 2, T.L / 2), q = { x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) };
  return hits(g, box, x, hi + 0.4 + (T.H - 0.45) / 2, z, q) ? null : f;
}
const nearCars = (g, x, z, r, f = () => true) => g.vehicles.list.filter((v) => !v.stowed && Math.hypot(v.group.position.x - x, v.group.position.z - z) < r && f(v));

// the lane the driver was in: right side of the road, going the way the car was pointing, clear of the crossings
function nearestLane(g, want) {
  let best = null, bc = Infinity;
  for (const l of g.traffic.lanes) {
    if (l.len < 26) continue;
    const t = clamp((want.x - l.ax) * l.ux + (want.z - l.az) * l.uz, 7, l.len - 11), d = Math.hypot(l.ax + l.ux * t - want.x, l.az + l.uz * t - want.z);
    if (d > bc) continue; const turn = Math.abs(angWrap(l.yaw - want.yaw)), cost = d + turn * 1.5 + (turn > 1.7 ? 5 : 0);
    if (cost < bc) { bc = cost; best = { l, t }; }
  }
  return best;
}
function lanePose(g, want, T) {
  const best = nearestLane(g, want), p = {}; if (!best) return null;
  for (const o of [0, 8, -8, 16, -16, 24, -24]) { // a wreck or a parked car may be in the way
    const t = clamp(best.t + o, 6, best.l.len - 9); g.traffic.pose(best.l, t, p);
    if (!nearCars(g, p.x, p.z, T.L / 2 + 3.4, (v) => !(v.ai && v.ai.path)).length && carFits(g, p.x, 0.2 + roadY(p.x, p.z), p.z, p.yaw, T) !== null) return { x: p.x, y: 0.05 + roadY(p.x, p.z), z: p.z, yaw: p.yaw, lane: best.l, moved: true };
  }
  return null;
}
// a car that was left in a driving lane goes to the kerb beside it, where it is in nobody's way
function kerbPose(g, want, T) {
  const b = nearestLane(g, want), R = b && ROADTYPES[b.l.rd.type]; if (!b || !R.parking || roadY(want.x, want.z) > HIGH) return null; // (no kerb on the bridge)
  const { l } = b, r = l.rd, side = Math.sign(l.axis === 'z' ? l.ax - r.pos : l.az - r.pos), off = r.pos + side * (r.half - R.parking / 2 + 0.1);
  for (const o of [0, 6.5, -6.5, 13, -13, 19.5, -19.5]) {
    const t = clamp(b.t + o, 14, l.len - 14), x = l.axis === 'z' ? off : l.ax + l.ux * t, z = l.axis === 'z' ? l.az + l.uz * t : off;
    if (!nearCars(g, x, z, T.L / 2 + 2.6, (v) => !(v.ai && v.ai.path)).length && carFits(g, x, 0.2 + roadY(x, z), z, l.yaw, T) !== null) return { x, y: 0.03 + roadY(x, z), z, yaw: l.yaw, moved: true };
  }
  return null;
}
// want: { x, y, z, yaw }; drive: the player sits in it. -> { x, y, z, yaw, moved, lane } or null when there is no room at all
export function carSpot(g, want, T, drive) {
  if (!want || !ok(want.x, want.y, want.z, want.yaw)) return null;
  const road = roadAt(g, want.x, want.z, -0.1), lane = road && Math.abs(road.axis === 'z' ? want.x - road.pos : want.z - road.pos) < road.half - ROADTYPES[road.type].parking * 0.7;
  if (lane && !drive) { const k = kerbPose(g, want, T); if (k) return k; }
  if (!(road && drive)) {
    const f = carFits(g, want.x, want.y, want.z, want.yaw, T);
    if (f !== null && !nearCars(g, want.x, want.z, T.L / 2 + 1.6, (v) => !(v.ai && v.ai.path) && inCar(g, want.x, want.z, T.W / 2)).length) return { x: want.x, y: f + 0.05, z: want.z, yaw: want.yaw, moved: false };
  }
  if (!drive) { // left somewhere impossible: the nearest free parking space
    let b = null, bd = 90; for (const s of g.traffic.parkedSpots) { const d = Math.hypot(s.x - want.x, s.z - want.z); if (!s.used && d < bd && s.hwY === undefined && !nearCars(g, s.x, s.z, 4).length) { bd = d; b = s; } }
    if (b) return { x: b.x, y: b.lot ? 0.17 : 0.03, z: b.z, yaw: b.yaw, moved: true };
  }
  return lanePose(g, want, T);
}
// takes moving traffic out of the way, so nobody drives into a player who has just appeared
export function clearTraffic(g, x, z, r) {
  for (const v of nearCars(g, x, z, r, (v) => v.ai && v.ai.path && !v.driver && !v.mission)) { g.traffic.removeCar(v.ai); v.ai = null; g.vehicles.remove(v); }
}
export const spotVec = (s) => new THREE.Vector3(s.x, s.y, s.z);
