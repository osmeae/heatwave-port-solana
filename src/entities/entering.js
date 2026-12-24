// Getting in and out of a car. In: walk round the car to the nearer front door, hand on the handle, the door swings open (cardoors.js), duck under the
// roof into the seat through the opening (from the passenger side the body slides across), pull the door shut. Whoever sat there is thrown out as soon as the
// door is open. Out: the door opens, the body comes out of the seat and stands up beside the car, the door falls shut behind it.
import * as THREE from 'three';
import { GROUPS } from '../world/physics.js';
import { clamp, smooth, angWrap } from '../core/utils.js';
import { rotWorld, solveTwoBone } from './characters.js';

const V = () => new THREE.Vector3(), _a = V(), _b = V(), _c = V(), _d = V(), _x = V(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _q3 = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0);

// remembers how the body is posed right now, relative to `ref` (a car), and lets it glide from there into whatever it does next
export class Glide {
  constructor(c, ref) { this.c = c; this.ref = ref; c.root.updateMatrixWorld(true); this.J = c.joints.map((j, i) => (i && j ? j.quaternion.clone() : null)); const h = c.joints[0]; this.p = h.getWorldPosition(V()); this.q = h.getWorldQuaternion(new THREE.Quaternion()); if (ref) { ref.updateWorldMatrix(true, false); ref.worldToLocal(this.p); this.q.premultiply(ref.getWorldQuaternion(_q).invert()); } }
  // k: 0 = the remembered pose, 1 = the new one. duck: how much the body bends to pass under a roof; side: which way
  // bow: metres the hips swing towards the front of the car on the way, round the post behind the door
  apply(k, duck = 0, side = 1, bow = 0) {
    const c = this.c, h = c.joints[0], kj = smooth(0.1, 0.92, k), kp = smooth(0, 1, k); c.root.updateMatrixWorld(true);
    for (let i = 1; i < c.joints.length; i++) { const j = c.joints[i], q = this.J[i]; if (j && q) { _q.copy(j.quaternion); j.quaternion.copy(q).slerp(_q, kj); } }
    h.getWorldPosition(_a); h.getWorldQuaternion(_q); _b.copy(this.p); _q2.copy(this.q); if (this.ref) { this.ref.localToWorld(_b); _q2.premultiply(this.ref.getWorldQuaternion(_q3)); } _b.lerp(_a, kp); _q2.slerp(_q, kp); const arc = Math.sin(Math.PI * k); _b.y -= arc * 0.13 * duck; if (bow && this.ref) { const e = this.ref.matrixWorld.elements; _b.x += e[8] * bow * arc; _b.z += e[10] * bow * arc; }
    const par = h.parent; par.updateWorldMatrix(true, false); h.position.copy(par.worldToLocal(_b)); h.quaternion.copy(par.getWorldQuaternion(_q3).invert().multiply(_q2)); h.updateMatrixWorld(true);
    if (duck > 0 && arc > 0.02 && this.ref) { const w = arc * duck, e = this.ref.matrixWorld.elements; rotWorld(c.bones.spine1, _x.set(e[8], e[9], e[10]).normalize(), 0.42 * w * side); rotWorld(c.bones.spine1, _x.set(e[0], e[1], e[2]).normalize(), 0.38 * w); rotWorld(c.bones.neck, _x, 0.3 * w); }
    c.root.hwOld = true;
  }
}

export class GetIn {
  constructor(p, v) {
    this.p = p; this.v = v; this.t = 0; this.stage = 0; this.glide = null; const T = v.T, G = v.group, w = T.W / 2, l = T.L / 2, z = (v.model.seatZ ?? 0) - 0.05; G.updateWorldMatrix(true, false); const s = G.worldToLocal(V().copy(p.renderPos));
    // the nearer front door that is not blocked by a wall
    const wall = (e) => { const P = G.position, D = G.localToWorld(_d.set(e * (w + 0.45), 0.9, z)); return p.g.physics.ray(P.x, D.y, P.z, D.x - P.x, 0, D.z - P.z, 1, GROUPS.STATIC, undefined, v.body); }; let side = Math.abs(s.x) < 0.3 ? 1 : Math.sign(s.x); if (wall(side) && !wall(-side)) side = -side; this.side = side;
    const hx = w + 0.4, hz = l + 0.42, P = [[s.x, s.z]], D = [side * (w + 0.42), z - 0.36]; if (Math.abs(s.x) < hx - 0.02 && Math.abs(s.z) < hz - 0.02) { const ox = hx - Math.abs(s.x), oz = hz - Math.abs(s.z); if (ox < oz) P.push([Math.sign(s.x || side) * hx, s.z]); else P.push([s.x, Math.sign(s.z || 1) * hz]); }
    const e = P[P.length - 1]; if (e[0] * side < hx - 0.05) { const f = Math.sign(e[1] || 1); if (e[0] * side < -w) P.push([-side * hx, f * hz]); P.push([side * hx, f * hz]); } P.push(D); this.P = P; this.L = [0]; for (let i = 1; i < P.length; i++) this.L.push(this.L[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1])); this.len = this.L[this.L.length - 1]; const v0 = Math.hypot(p.vel.x, p.vel.z); this.walk = clamp(this.len / Math.max(3.4, Math.min(5.4, v0 + 1.2, 2.4 + this.len)), 0.08, 0.62); this.y0 = p.renderPos.y; this.h = p.heading;
  }
  at(u, o) { let d = u * this.len, i = 1; while (i < this.L.length - 1 && d > this.L[i]) i++; const a = this.P[i - 1], b = this.P[i], k = clamp((d - this.L[i - 1]) / Math.max(1e-4, this.L[i] - this.L[i - 1]), 0, 1); return o.set(a[0] + (b[0] - a[0]) * k, 0, a[1] + (b[1] - a[1]) * k); }
  // returns true when the player sits
  step(dt) {
    const { p, v, side } = this, c = p.c, G = v.group; this.t += dt; const OPEN = this.real ? 0.3 : 0.14, IN = (side > 0 ? 0.38 : 0.5) + (this.real ? 0.2 : 0);
    if (this.stage < 2) {
      const u = clamp(this.t / this.walk, 0, 1), k = u < 1 ? 1 - Math.pow(1 - u, 1.35) : 1, loc = this.at(k, _a); G.localToWorld(_b.copy(loc)); _b.y = this.y0; const vx = (_b.x - p.renderPos.x) / Math.max(dt, 1e-3), vz = (_b.z - p.renderPos.z) / Math.max(dt, 1e-3), sp = Math.hypot(vx, vz); p.renderPos.copy(_b); p.curP.copy(_b); p.prevP.copy(_b);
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
    const c = this.p.c; if (this.stage === 2) { this.glide.apply(this.k || 0, 1, -this.side, this.real ? 0.3 : 0); if (this.real && this.k > 0.7) pullDoor(this.p, this.v, this.side, smooth(0.7, 0.95, this.k)); return; }
    if (this.hand > 0) { const T = this.v.T, r = this.side > 0; if (this.real) this.v.doors.grip(this.side, _a); else this.v.group.localToWorld(_a.set(this.side * (T.W / 2 + 0.05), Math.min(0.92, T.H * 0.62), (this.v.model.seatZ ?? 0) - 0.42)); const b = c.bones, up = r ? b.rup : b.lup, fo = r ? b.rfore : b.lfore, ha = r ? b.rhand : b.lhand; if (up && fo && ha) { ha.getWorldPosition(_b); _b.lerp(_a, smooth(0, 1, this.hand)); up.getWorldPosition(_c); _d.copy(_c).addScaledVector(UP, -0.7); solveTwoBone(up, fo, ha, _b, _d, 1); } }
  }
}

// into a tank: step up to its side, jump onto the hull, up onto the turret, and drop through the hatch
export class ClimbIn {
  constructor(p, v) {
    this.p = p; this.v = v; this.t = 0; this.i = 0; const G = v.group, T = v.T; G.updateWorldMatrix(true, false); const s = G.worldToLocal(V().copy(p.renderPos)), side = s.x < 0 ? -1 : 1, on = s.y > 0.9; this.side = side;
    const z = clamp(s.z, -2.6, 2.2), A = V().set(side * Math.max(Math.abs(s.x), T.W / 2 + 0.5), s.y, z), B = V().set(side * 1.62, T.deck + 0.03, clamp(z, -0.9, 0.9)), H = V(); v.turret.hatch(H, 0.06); G.worldToLocal(H); const C = V().copy(H).lerp(B, 0.18); C.y = H.y;
    this.path = on ? [[s.clone(), C, 0.42, 0.5], [C, H, 0.18, 0]] : [[s.clone(), A, Math.max(0.12, s.distanceTo(A) / 3.4), 0], [A, B, 0.52, 0.65], [B, C, 0.46, 0.45], [C, H, 0.16, 0]]; const I = V().copy(H); I.y -= 1.75; this.path.push([H, I, 0.5, -1]);
  }
  step(dt) {
    const { p, v } = this, c = p.c, G = v.group; this.t += dt; let P = this.path[this.i]; while (this.t >= P[2]) { this.t -= P[2]; if (++this.i >= this.path.length) { p.renderPos.copy(G.position); p.seatIn(v); c.root.visible = false; return true; } P = this.path[this.i]; if (P[3] < 0) p.g.audio.play('door', { pos: p.renderPos }); }
    const [a, b, T, arc] = P, k = clamp(this.t / T, 0, 1), e = arc < 0 ? k * k : arc ? k : smooth(0, 1, k), o = _a.copy(a).lerp(b, e); if (arc > 0) o.y += arc * 4 * k * (1 - k) * 0.55; const x = _b.copy(b).sub(a); G.localToWorld(o); const vx = (o.x - p.renderPos.x) / Math.max(dt, 1e-3), vz = (o.z - p.renderPos.z) / Math.max(dt, 1e-3), up = (o.y - p.renderPos.y) / Math.max(dt, 1e-3);
    p.renderPos.copy(o); p.curP.copy(o); p.prevP.copy(o); if (Math.hypot(x.x, x.z) > 0.12) { const w = Math.atan2(x.x, x.z) + v.yaw(); p.heading = angWrap(p.heading + clamp(angWrap(w - p.heading), -11 * dt, 11 * dt)); } c.root.position.copy(o); c.root.rotation.y = c.heading = p.heading; c.vel = this.vel || (this.vel = V()); c.vel.set(arc > 0 ? 0 : vx, 0, arc > 0 ? 0 : vz); c.speed = arc ? 0 : Math.hypot(vx, vz); c.want = arc ? 0 : c.speed; c.air = arc > 0 ? 1 : 0; c.airborne = arc > 0 ? 1 : 0; c.vy = arc > 0 ? clamp(up, -4, 4) : 0; return false;
  }
  post() {}
}

// sitting inside with the door still open: the near hand reaches for it and lets go when it is shut
export function pullDoor(p, v, side, w = 1) {
  const D = v.doors; if (!D || !D.cut || D.a[side] < 0.06) return false; const b = p.c.bones, r = side < 0, up = r ? b.rup : b.lup, fo = r ? b.rfore : b.lfore, ha = r ? b.rhand : b.lhand; if (!up || !fo || !ha) return false; D.grip(side, _a, true); ha.getWorldPosition(_b); up.getWorldPosition(_c); const far = _c.distanceTo(_a); if (side < 0 && far > 1) return false;
  _b.lerp(_a, w * smooth(0.06, 0.3, D.a[side])); _d.copy(_c).addScaledVector(UP, -0.6); solveTwoBone(up, fo, ha, _b, _d, 1); return true;
}
