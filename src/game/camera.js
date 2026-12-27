import * as THREE from 'three';
import { GROUPS } from '../world/physics.js';
import { clamp, lerp, damp, angWrap, angDamp, smooth } from '../core/utils.js';
import { hwCS } from '../core/camshake.js';
import { HWX } from '../core/hooks.js';
import { membership } from '../world/physics.js';
import { footCamera } from './footcam.js';

const _f = new THREE.Vector3(), _r = new THREE.Vector3(), _t = new THREE.Vector3(), _d = new THREE.Vector3(), _w = new THREE.Vector3();

// Third-person orbit camera on foot (over-the-shoulder when aiming) and a spring-damped chase camera in cars.
// Both pull in when something solid is between the camera and the player.
export class GameCamera {
  constructor(game) {
    this.g = game; this.cam = game.engine.camera;
    this.yaw = Math.PI; this.pitch = 0.16; this.curDist = 4.3; this.shoulder = 0; this.lift = 0;
    this.pos = new THREE.Vector3(); this.mode = 0; this.lastLook = 10; this.shakeA = 0; this.kickA = 0; this.fov = 58;
    this.aim = new THREE.Vector3(); this.aimFrame = -1; this.frame = 0; this.carMode = 0; this.target = new THREE.Vector3();
    this.smoothTarget = new THREE.Vector3(); this.inited = false; this.baseFov = 58;
  }

  shake(a) {
    let m = hwCS();
    this.shakeA = Math.min(1, this.shakeA + a * (m === 0 ? 0 : m === 2 ? 0.85 : 0.6));
  }
  kick(a) { this.kickA += a; }

  update(dt, input) {
    this.frame++;
    let p = this.g.player,
      look = input.look();
    {
      let z = this.cam.fov / this.fov;
      this.fovRate = 4;
      if (p.state === 'foot' && p.aiming && z >= 0.95) z = 0.85; // a calmer hand while aiming
      if (p.state === 'foot' && z < 0.95) {
        z = Math.max(0.15, z);
        look.dx *= z;
        look.dy *= z;
      }
    }
    if (
      (Math.abs(look.dx) + Math.abs(look.dy) > 1e-5 ? (this.lastLook = 0) : (this.lastLook += dt),
      (this.yaw -= look.dx),
      (this.pitch = clamp(this.pitch + look.dy, -1, 1.25)),
      p.state !== 'foot' && p.state !== 'swim' && (input.hit('v') || input.hit('c') || input.hit('camera')) && (this.carMode = (this.carMode + 1) % 3), // (on foot nothing showed it: the next car then began in another view)
      (this.kickA = damp(this.kickA, 0, 14, dt)),
      HWX.cam.some(f => f(this, dt, p, input)) || (p.state === 'car' && p.vehicle ? this.carCam(dt, p.vehicle) : this.footCam(dt, p)),
      this.shakeA > 0.001)
    ) {
      let s = this.shakeA * this.shakeA * 0.12,
        t = performance.now() / 1e3;
      this.cam.position.x += (Math.sin(t * 41.3) * 0.75 + Math.sin(t * 67.9 + 2) * 0.25) * s;
      this.cam.position.y += (Math.sin(t * 47.1 + 1) * 0.75 + Math.sin(t * 73.7) * 0.25) * s;
      this.cam.position.z += Math.sin(t * 37.3 + 2) * s * 0.5;
      this.shakeA = damp(this.shakeA, 0, 5, dt);
    }
    let fovT = this.fovTarget || this.baseFov;
    this.fov = damp(this.fov, fovT, this.fovRate || 4, dt);
    if (Math.abs(this.cam.fov - this.fov) > 0.01) {
      this.cam.fov = this.fov;
      this.cam.updateProjectionMatrix();
    }
    this.cam.updateMatrixWorld();
  }

  forwardVec(out) { const cp = Math.cos(this.pitch); return out.set(Math.sin(this.yaw) * cp, -Math.sin(this.pitch), Math.cos(this.yaw) * cp); }

  footCam(dt, p) { footCamera(this, dt, p, this.site || null); } // footcam.js

  carCam(dt, v) {
    this.wasCar = true;
    let T = v.T,
      vp = v.group.position,
      vel = v.velocity(),
      speed = Math.hypot(vel.x, vel.z);
    this.followCar(dt, v, vel, speed);
    this.fovTarget = this.baseFov + clamp((speed - 9) * 0.17, 0, 8) + (this.hwFx || 0);
    if (this.carMode === 2) {
      let M = v.model, local = T.heavy && M.seatZ ? new THREE.Vector3(M.seatX, M.seatY + 0.78, M.seatZ + 0.3) : new THREE.Vector3(0, T.H * 0.82, T.L * 0.12); // truck and bus: at the wheel, not in the load
      this.cam.position.copy(v.group.localToWorld(local));
      let f = new THREE.Vector3(0, 0, 1).applyQuaternion(v.group.quaternion);
      f.y *= 0.5;
      let rf = f.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), this.look0 + this.lead * 0.7 + this.slideS * 0.5 * this.drift); // from the seat one looks half way towards the path of a drifting car
      this.cam.lookAt(
        this.cam.position
          .clone()
          .add(rf.multiplyScalar(10))
          .add(new THREE.Vector3(0, -this.pitch * 3, 0)),
      );
      this.carInit = false;
      return;
    }
    let dist = (this.carMode === 1 ? T.L * 1.35 + 5.5 : T.L * 0.95 + 3.4) + clamp(speed * 0.02, 0, 1.2) + this.pull,
      height = T.H * 0.7 + 0.35,
      target = _t.copy(vp).add(_w.set(0, height, 0)),
      fwd = this.forwardVec(_f),
      back = _d.copy(fwd).negate(),
      d = dist,
      hit = this.g.physics.ray(target.x, target.y, target.z, back.x, back.y, back.z, d + 0.3, GROUPS.STATIC, undefined, v.body),
      Mq = this.g.physics.world.castShape(
        target,
        {
          x: 0,
          y: 0,
          z: 0,
          w: 1,
        },
        back,
        (this.hwBall ||= new this.g.physics.R.Ball(0.32)),
        0,
        d,
        false,
        undefined,
        membership(65535, GROUPS.STATIC),
        undefined,
        v.body,
        (this.hwThin ||= e => {
          let t = this.g.physics.handles.get(e.handle);
          return !((t && (t.kind === 'pole' || t.kind === 'palm')) || e.collisionGroups() === 65538);
        }),
      );
    this.hwV = Math.max(1, Math.min(hit && this.hwThin(hit.collider) ? hit.toi - 0.3 : d, Mq ? Mq.time_of_impact : d));
    this.carColD = this.hwV < (this.carColD ?? 1 / 0) ? this.hwV : damp(this.carColD, this.hwV, 4, dt);
    d = Math.min(d, this.carColD);
    let desired = target.clone().addScaledVector(back, d);
    desired.y = Math.max(desired.y + clamp(1 - d / dist, 0, 1) * T.H * 0.7, vp.y + 0.6);
    let Gq = v.group.quaternion,
      Gi = Gq.clone().invert();
    if (!this.carInit) {
      this.pos.copy(desired);
      this.hPrev = desired.clone();
      this.hT = this.cam.position.distanceToSquared(desired) > 400 ? 1 : 0;
      this.hP0 = this.cam.position.clone().sub(vp).applyQuaternion(Gi);
      this.hL0 = this.cam.position.clone().addScaledVector(this.cam.getWorldDirection(new THREE.Vector3()), 8).sub(vp).applyQuaternion(Gi);
      this.carInit = true;
    }
    if (this.pos.distanceToSquared(desired) > 400) {
      this.pos.copy(desired);
      this.hPrev.copy(desired);
    }
    {
      let a = Math.exp(-21 * dt),
        k = 1 / (21 * Math.max(dt, 1e-4));
      for (let q of ['x', 'z']) {
        let w = (desired[q] - this.hPrev[q]) * k;
        this.pos[q] = desired[q] - w + (this.pos[q] - this.hPrev[q] + w) * a;
      }
    }
    this.hPrev.copy(desired);
    this.pos.y = damp(this.pos.y, desired.y, 9, dt);
    this.cam.position.copy(this.pos);
    let look = target.clone().addScaledVector(fwd, 6);
    if (((look.y -= 0.25), this.hT < 1)) {
      this.hT = Math.min(1, this.hT + dt / 0.7);
      let q = this.hT * this.hT * (3 - 2 * this.hT);
      this.cam.position.lerpVectors(this.hP0.clone().applyQuaternion(Gq).add(vp), this.pos, q);
      this.cam.position.y += Math.sin(Math.PI * q) * 0.5;
      look.lerpVectors(this.hL0.clone().applyQuaternion(Gq).add(vp), look, q);
    }
    this.cam.lookAt(look);
  }

  // Where the car camera looks. It follows the car like a soft spring without trailing behind in long bends, looks a little into the turn,
  // and lies between the nose of the car and its real path in a slide. In a drift it stays near the path: one sees the way ahead, a little into
  // the turn, and the car standing across the picture. The mouse only adds an offset on top of that: a small nudge no longer
  // stops the camera from following, and the offset melts away when the mouse rests.
  followCar(dt, v, vel, speed) {
    const q = v.group.quaternion, yaw = Math.atan2(2 * (q.x * q.z + q.w * q.y), 1 - 2 * (q.x * q.x + q.y * q.y)); // the drawn car, not the physics body: that one is up to a step ahead
    const fresh = this.camCar !== v || !this.carInit && this.carMode !== 2, h = Math.max(dt, 1e-4);
    if (fresh) { this.camCar = v; this.base = yaw; this.baseR = 0; this.carYaw = yaw; this.turnS = 0; this.lead = 0; this.pull = 0; this.look0 = angWrap(this.yaw - yaw); this.outYaw = this.yaw; this.speedS = speed; }
    const turn = clamp(angWrap(yaw - this.carYaw) / h, -4, 4); this.carYaw = yaw;
    this.turnS = damp(this.turnS, turn, 12, dt);
    this.lead = damp(this.lead, clamp(this.turnS * 0.24, -0.14, 0.14) * smooth(4, 13, speed) * (v.speed < 0 ? 0 : 1), 5, dt);
    const slide = speed > 4 && v.speed > 0 ? angWrap(Math.atan2(vel.x, vel.z) - yaw) : 0;
    const wide = Math.abs(slide), drift = smooth(0.07, 0.3, wide) * (1 - smooth(1.05, 1.5, wide)) * Math.min(1, ((v.dyn && v.dyn.loose) || 0) * 1.6), was = fresh ? 0 : this.slideS || 0;
    this.slideS = damp(was, clamp(slide, -1.2, 1.2) * (0.45 + 0.35 * drift), 8 + 6 * drift, dt); this.drift = drift;
    const pan = this.turnS + drift * clamp((this.slideS - was) / h, -4, 4); // how fast the aim itself turns
    const aim = yaw + this.slideS + this.lead, n = Math.ceil(dt / 0.009); // small steps: the same feel at 30 and at 144 frames a second
    for (let i = 0; i < n; i++) {
      const e = angWrap(aim - pan * dt * (1 - (i + 1) / n) - this.base), k = speed > 1 ? 6.5 : 4;
      this.baseR += (k * k * e + 2 * k * (pan - this.baseR)) * (dt / n); this.base += this.baseR * (dt / n);
    }
    // the mouse
    this.look0 = angWrap(this.look0 + angWrap(this.yaw - this.outYaw));
    const back = smooth(0.8, 2.4, this.lastLook) * (speed > 1.5 || this.lastLook > 3 ? 1 : 0);
    this.look0 *= Math.exp(-3.2 * back * dt); this.pitch = damp(this.pitch, this.carMode === 1 ? 0.22 : 0.14, 2.4 * back, dt);
    this.yaw = this.outYaw = this.base + this.look0;
    // a touch of push and pull: further back when the car pulls away, closer when it brakes
    this.speedS = damp(this.speedS, speed, 3.5, dt); this.pull = damp(this.pull, clamp((speed - this.speedS) * 0.11, -0.45, 0.4), 6, dt);
  }

  // where the screen centre points (bullets go here)
  aimPoint(p) {
    if (this.aimFrame === this.frame) return this.aim;
    this.aimFrame = this.frame;
    const o = this.cam.position, f = this.cam.getWorldDirection(_w);
    const start = o.clone().addScaledVector(f, Math.max(0.5, this.curDist * 0.9));
    let best = 200;
    const hit = this.g.physics.ray(start.x, start.y, start.z, f.x, f.y, f.z, 200, GROUPS.STATIC | GROUPS.CAR);
    if (hit) best = hit.toi;
    const ph = this.g.weapons.rayPeds(start, f, best, p);
    if (ph) best = ph.t;
    this.aim.copy(start).addScaledVector(f, best);
    return this.aim;
  }
}
