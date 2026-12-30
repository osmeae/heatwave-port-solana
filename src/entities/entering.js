// Getting in and out of a car. In: walk round the car to the nearer front door, hand on the handle, the door swings open (cardoors.js), duck under the
// roof into the seat through the opening (from the passenger side the body slides across), pull the door shut. Whoever sat there is thrown out as soon as the
// door is open. Out: the door opens, the body comes out of the seat and stands up beside the car, the door falls shut behind it.
import * as THREE from 'three';
import { GROUPS } from '../world/physics.js';
import { clamp, smooth, angWrap } from '../core/utils.js';
import { rotWorld, solveTwoBone } from './characters.js';
import { J } from './motion.js';

const V = () => new THREE.Vector3(), _a = V(), _b = V(), _c = V(), _d = V(), _x = V(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _q3 = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0);

// remembers how the body is posed right now, relative to `ref` (a car), and lets it glide from there into whatever it does next
export class Glide {
  constructor(c, ref) { this.c = c; this.ref = ref; c.root.updateMatrixWorld(true); this.J = c.joints.map((j, i) => (i && j ? j.quaternion.clone() : null)); const h = c.joints[0]; this.p = h.getWorldPosition(V()); this.q = h.getWorldQuaternion(new THREE.Quaternion()); this.f = [c.joints[J.lfoot], c.joints[J.rfoot]].map((j) => j && j.getWorldPosition(V())); this.g = [new THREE.Quaternion(), new THREE.Quaternion()].map((q, i) => { const j = c.joints[i ? J.rfoot : J.lfoot]; return j ? j.getWorldQuaternion(q) : q; }); if (ref) { ref.updateWorldMatrix(true, false); for (let i = 0; i < 2; i++) if (this.f[i]) { ref.worldToLocal(this.f[i]); this.g[i].premultiply(ref.getWorldQuaternion(_q).invert()); } ref.worldToLocal(this.p); this.q.premultiply(ref.getWorldQuaternion(_q).invert()); } }
  // k: 0 = the remembered pose, 1 = the new one. duck: how much the body bends to pass under a roof; side: which way
  // bow: metres the hips swing towards the front of the car on the way, round the post behind the door
  // steps: [leg that goes first (0 left, 1 right), its beginning and end, beginning and end of the other one]: the feet leave their places one after the other
  apply(k, duck = 0, side = 1, bow = 0, steps = null) {
    const c = this.c; c.root.updateMatrixWorld(true); const F = steps && this.ref && this.f[0] && this.f[1] ? feetNow(c, k, steps, this) : null, h = c.joints[0], kj = smooth(0.1, 0.92, k), kp = smooth(0, 1, k);
    for (let i = 1; i < c.joints.length; i++) { const j = c.joints[i], q = this.J[i]; if (j && q) { _q.copy(j.quaternion); j.quaternion.copy(q).slerp(_q, kj); } }
    h.getWorldPosition(_a); h.getWorldQuaternion(_q); _b.copy(this.p); _q2.copy(this.q); if (this.ref) { this.ref.localToWorld(_b); _q2.premultiply(this.ref.getWorldQuaternion(_q3)); } _b.lerp(_a, kp); _q2.slerp(_q, kp); const arc = Math.sin(Math.PI * k); _b.y += arc * ((this.hop || 0) - 0.13 * duck); if (bow && this.ref) { const e = this.ref.matrixWorld.elements; _b.x += e[8] * bow * arc; _b.z += e[10] * bow * arc; }
    const par = h.parent; par.updateWorldMatrix(true, false); h.position.copy(par.worldToLocal(_b)); h.quaternion.copy(par.getWorldQuaternion(_q3).invert().multiply(_q2)); h.updateMatrixWorld(true);
    if (duck > 0 && arc > 0.02 && this.ref) { const w = arc * duck, e = this.ref.matrixWorld.elements; rotWorld(c.bones.spine1, _x.set(e[8], e[9], e[10]).normalize(), 0.42 * w * side); rotWorld(c.bones.spine1, _x.set(e[0], e[1], e[2]).normalize(), 0.38 * w); rotWorld(c.bones.neck, _x, 0.3 * w); }
    if (F) for (let i = 0; i < 2; i++) { // each foot on its own way; the knees bend up and forward, as they do on the way into a seat
      const a = i ? J.rthigh : J.lthigh, T = c.joints[a], K = c.joints[a + 1], A = c.joints[a + 2], e = this.ref.matrixWorld.elements; this.ref.localToWorld(_a.copy(F[i])); T.getWorldPosition(_c); K.getWorldPosition(_d); _x.addVectors(_c, _a).multiplyScalar(0.5); _x.x += e[8] * 0.5; _x.y += 0.55; _x.z += e[10] * 0.5; _d.lerp(_x, 0.6 * arc); solveTwoBone(T, K, A, _a, _d, 1);
      A.quaternion.copy(A.parent.getWorldQuaternion(_q3).invert().multiply(_q2.copy(TURN[i]).premultiply(this.ref.getWorldQuaternion(_q)))); A.updateMatrixWorld(true);
    }
    c.root.hwOld = true;
  }
}
// Where the feet are on the way between two poses, in the space of the car: carried by one leg until the other one has arrived
const WAY = [V(), V()], TURN = [new THREE.Quaternion(), new THREE.Quaternion()], LIFT = 0.2;
function feetNow(c, k, [first, a0, a1, b0, b1], G) {
  G.ref.updateWorldMatrix(true, false); for (let i = 0; i < 2; i++) { const j = c.joints[i ? J.rfoot : J.lfoot], u = i === first ? smooth(a0, a1, k) : smooth(b0, b1, k); G.ref.worldToLocal(j.getWorldPosition(_a)); WAY[i].copy(G.f[i]).lerp(_a, u); WAY[i].y += Math.sin(Math.PI * u) * LIFT; TURN[i].copy(G.g[i]).slerp(j.getWorldQuaternion(_q).premultiply(G.ref.getWorldQuaternion(_q2).invert()), u); } return WAY;
}

const IN_L = [1, 0, 0.46, 0.4, 0.9], IN_R = [0, 0, 0.46, 0.4, 0.9]; // which leg, from when to when, and the other one
export const OUT_L = [0, 0, 0.45, 0.42, 0.95], OUT_R = [1, 0, 0.45, 0.42, 0.95];

export class GetIn {
  constructor(p, v) {
    this.p = p; this.v = v; this.t = 0; this.stage = 0; this.glide = null; const T = v.T, G = v.group, w = T.W / 2, l = T.L / 2, z = (v.model.seatZ ?? 0) - 0.05; G.updateWorldMatrix(true, false); const s = G.worldToLocal(V().copy(p.renderPos));
    // the nearer front door that is not blocked by a wall
    const wall = (e) => { const P = G.position, D = G.localToWorld(_d.set(e * (w + 0.45), 0.9, z)); return p.g.physics.ray(P.x, D.y, P.z, D.x - P.x, 0, D.z - P.z, 1, GROUPS.STATIC, undefined, v.body); }; let side = Math.abs(s.x) < 0.3 ? 1 : Math.sign(s.x); if (wall(side) && !wall(-side)) side = -side; this.side = side;
    const hx = w + 0.4, hz = l + 0.42, P = [[s.x, s.z]], D = [side * (w + 0.42), z - 0.36]; if (Math.abs(s.x) < hx - 0.02 && Math.abs(s.z) < hz - 0.02) { const ox = hx - Math.abs(s.x), oz = hz - Math.abs(s.z); if (ox < oz) P.push([Math.sign(s.x || side) * hx, s.z]); else P.push([s.x, Math.sign(s.z || 1) * hz]); }
    const e = P[P.length - 1]; if (e[0] * side < hx - 0.05) { const f = Math.sign(e[1] || 1); if (e[0] * side < -w) P.push([-side * hx, f * hz]); P.push([side * hx, f * hz]); } P.push(D); this.P = P; this.L = [0]; for (let i = 1; i < P.length; i++) this.L.push(this.L[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1])); this.len = this.L[this.L.length - 1]; const v0 = Math.hypot(p.vel.x, p.vel.z); this.walk = clamp(this.len / Math.max(3.3, Math.min(5.4, v0 + 1.2, 2.4 + this.len)), 0.08, 0.74); this.m0 = clamp((v0 * this.walk) / Math.max(0.05, this.len), 0.3, 1.8); /* (a little longer on the way than before, a little less time in front of an opening door) */ this.y0 = p.renderPos.y; this.h = p.heading;
  }
  at(u, o) { let d = u * this.len, i = 1; while (i < this.L.length - 1 && d > this.L[i]) i++; const a = this.P[i - 1], b = this.P[i], k = clamp((d - this.L[i - 1]) / Math.max(1e-4, this.L[i] - this.L[i - 1]), 0, 1); return o.set(a[0] + (b[0] - a[0]) * k, 0, a[1] + (b[1] - a[1]) * k); }
  // returns true when the player sits
  step(dt) {
    const { p, v, side } = this, c = p.c, G = v.group; this.t += dt; const OPEN = this.real ? 0.18 : 0.12, IN = (side > 0 ? 0.4 : 0.54) + (this.real ? 0.2 : 0);
    if (this.stage < 2) {
      const u = clamp(this.t / this.walk, 0, 1), m1 = 0.45, k = u < 1 ? ((this.m0 + m1 - 2) * u + 3 - 2 * this.m0 - m1) * u * u + this.m0 * u : 1, // (sets off, and is slower again at the door)
        loc = this.at(k, _a); G.localToWorld(_b.copy(loc)); _b.y = this.y0; const vx = (_b.x - p.renderPos.x) / Math.max(dt, 1e-3), vz = (_b.z - p.renderPos.z) / Math.max(dt, 1e-3), sp = Math.hypot(vx, vz); p.renderPos.copy(_b); p.curP.copy(_b); p.prevP.copy(_b);
      const yaw = v.yaw(), face = u < 0.82 && sp > 0.6 ? Math.atan2(vx, vz) : yaw - side * 1.15; p.heading = angWrap(p.heading + clamp(angWrap(face - p.heading), -13 * dt, 13 * dt)); c.root.position.copy(_b); c.root.rotation.y = c.heading = p.heading; c.vel = this.vel || (this.vel = V()); c.vel.set(vx, 0, vz); c.want = u < 0.95 ? Math.max(sp, 1.2) : 0; c.speed = sp;
      if (this.stage === 0 && this.t > this.walk - 0.04) { this.stage = 1; this.real = v.door(side); if (!this.real) p.g.audio.play('door', { pos: p.renderPos }); }
      if (this.stage === 1 && p.victim && this.t > this.walk + 0.16) p.throwOut(side);
      this.hand = clamp((this.t - this.walk + 0.1) / 0.12, 0, 1); if (this.t > this.walk + OPEN) { this.stage = 2; this.t = 0; c.root.updateMatrixWorld(true); this.glide = new Glide(c, G); c.want = undefined; c.vel = null; p.seatIn(v); }
      return false;
    }
    this.k = clamp(this.t / IN, 0, 1); c.drive = v.gripPoints(); G.localToWorld(p.renderPos.set(side * (v.T.W / 2 + 0.3) * (1 - this.k), 0, this.P[this.P.length - 1][1])); if (this.real && this.k > 0.86) v.doors.shut(side); return this.t >= IN;
  }
  // after the body has been posed
  post() {
    const c = this.p.c; if (this.stage === 2) { this.glide.apply(this.k || 0, 1, -this.side, this.real ? 0.3 : 0, this.side > 0 ? IN_L : IN_R); // (the leg next to the car goes first)
      if (this.real && this.k > 0.7) pullDoor(this.p, this.v, this.side, smooth(0.7, 0.95, this.k)); return; }
    if (this.hand > 0) { const T = this.v.T, r = this.side > 0; if (this.real) this.v.doors.grip(this.side, _a); else this.v.group.localToWorld(_a.set(this.side * (T.W / 2 + 0.05), Math.min(0.92, T.H * 0.62), (this.v.model.seatZ ?? 0) - 0.42)); const b = c.bones, up = r ? b.rup : b.lup, fo = r ? b.rfore : b.lfore, ha = r ? b.rhand : b.lhand; if (up && fo && ha) { ha.getWorldPosition(_b); _b.lerp(_a, smooth(0, 1, this.hand)); up.getWorldPosition(_c); _d.copy(_c).addScaledVector(UP, -0.7); solveTwoBone(up, fo, ha, _b, _d, 1); } }
  }
}

// sitting inside with the door still open: the near hand reaches for it and lets go when it is shut
// (push: getting out, he reaches for the shut door and pushes it open)
export function pullDoor(p, v, side, w = 1, push = false) {
  const D = v.doors; if (!D || !D.cut || (D.a[side] < 0.06 && !push)) return false; const b = p.c.bones, r = side < 0, up = r ? b.rup : b.lup, fo = r ? b.rfore : b.lfore, ha = r ? b.rhand : b.lhand; if (!up || !fo || !ha) return false; D.grip(side, _a, true); ha.getWorldPosition(_b); up.getWorldPosition(_c); const far = _c.distanceTo(_a); if (side < 0 && far > 1) return false;
  _b.lerp(_a, w * (push ? 1 : smooth(0.06, 0.3, D.a[side]))); _d.copy(_c).addScaledVector(UP, -0.6); solveTwoBone(up, fo, ha, _b, _d, 1); return true;
}
