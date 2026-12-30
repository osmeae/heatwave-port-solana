// How somebody else's aircraft flies: a point that turns, with a body that leans the way a real one would. No game and no scene in here, so tests/dogfight-node.mjs can use it.
// The flight model of the player's own aircraft is far too careful for this: its autopilot turns 15 degrees a second and cannot fly a loop or a barrel roll on purpose.
//   fly(p, B, dt)   moves the plane p for one step the way its pilot B wants it:
//     B.want  unit vector, where to · B.v  speed wanted (m/s) · B.rate  how fast it may turn (rad/s) · B.spin  rolls round its nose (rad/s) or 0
//   The wings always lean into the pull, a loop is flown on the back, a dive is started by rolling over: all of that comes out of one rule, "lift points where the path bends".
import * as THREE from 'three';

const V = () => new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0), _ax = V(), _w = V(), _a = V(), _l = V(), _n = V(), _q = new THREE.Quaternion(), _m = new THREE.Matrix4(), _x = V();
export const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const PULL = 1.05; // a turn never bends harder than this (rad/s), whatever a manoeuvre asks for

export function start(p, B, dir, speed) { B.dir = V().copy(dir).normalize(); B.up = V().copy(UP).addScaledVector(B.dir, -B.dir.y).normalize(); B.w = V(); B.want = B.dir.clone(); B.v = B.s = speed; B.rate = 0.6; B.spin = 0; B.r = 0; B.n = 1; p.vel.copy(B.dir).multiplyScalar(speed); pose(p, B); }

function pose(p, B) { // nose a little above the path: the wing needs an angle to pull
  const al = clamp(0.02 + 0.016 * B.n, -0.05, 0.15); _n.copy(B.dir).multiplyScalar(Math.cos(al)).addScaledVector(B.up, Math.sin(al)); _l.copy(B.up).addScaledVector(_n, -_n.dot(B.up)).normalize(); _x.crossVectors(_l, _n); p.q.setFromRotationMatrix(_m.makeBasis(_x, _l, _n));
}

export function fly(p, B, dt) {
  const D = B.dir, U = B.up;
  // speed first: fast changes, these are fighters in a game, but never a jump
  B.s += clamp(B.v - B.s, -(B.brakes || 34) * dt, 30 * dt);
  // the path bends towards the wanted direction; the bend itself builds up in a quarter of a second
  const ang = Math.acos(clamp(D.dot(B.want), -1, 1)), rate = Math.min(PULL, B.rate, ang * 3); _ax.crossVectors(D, B.want); if (_ax.lengthSq() < 1e-8) _ax.copy(U).cross(D); if (_ax.lengthSq() < 1e-8) _ax.set(0, 1, 0); _w.copy(_ax.normalize()).multiplyScalar(rate); B.w.lerp(_w, 1 - Math.exp(-6 * dt));
  const w = B.w.length(); if (w > 1e-5) D.applyQuaternion(_q.setFromAxisAngle(_ax.copy(B.w).divideScalar(w), w * dt)).normalize();
  // which way must the wing lift? Where the path bends, plus against the weight
  _a.crossVectors(B.w, D).multiplyScalar(B.s); _l.copy(_a); _l.y += 9.81; _l.addScaledVector(D, -_l.dot(D)); const pull = _l.length(); B.n = pull / 9.81;
  U.addScaledVector(D, -U.dot(D)).normalize(); let want = 0;
  if (B.spin) want = B.spin; else if (pull > 2.5) { _l.divideScalar(pull); if (_l.dot(U) < 0 && pull < 14) { B.n = -B.n; _l.negate(); } /* a gentle push over the top: nobody rolls on his back for that */ const c = clamp(U.dot(_l), -1, 1), e = Math.atan2(_ax.crossVectors(U, _l).dot(D), c); want = clamp(e * 5, -4.6, 4.6); }
  B.r += (want - B.r) * (1 - Math.exp(-9 * dt)); U.applyQuaternion(_q.setFromAxisAngle(D, B.r * dt)).normalize();
  p.vel.copy(D).multiplyScalar(B.s); p.pos.addScaledVector(p.vel, dt); pose(p, B); p.n = B.n; p.w.set(0, 0, 0);
}

// ---------- room to fly ----------
// height of the roofs, from the light map of the town (world/citylight-bake.js keeps it: one number per 4 m). Outside of it there is nothing higher than a mast
let world = null; export const mapFrom = (f) => { world = f; };
export function roofAt(x, z) { return world ? world(x, z) : 0; }
// the highest thing on the way of the next `sec` seconds
export function ahead(p, B, sec) { let h = 0; for (let i = 1; i <= 6; i++) { const t = (sec * i) / 6; h = Math.max(h, roofAt(p.pos.x + p.vel.x * t, p.pos.z + p.vel.z * t), roofAt(p.pos.x + B.want.x * B.s * t, p.pos.z + B.want.z * B.s * t)); } return h; }
