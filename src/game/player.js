import * as THREE from 'three';
import { GROUPS, membership } from '../world/physics.js';
import { clamp, lerp, damp, angWrap, angDamp, smooth } from '../core/utils.js';
import { HWX } from '../core/hooks.js';
import { hwSprL, hwMove, hwJump, hwKcc } from './locomotion.js';
import { MAP } from '../world/citygen.js';
import { GetIn, Glide, pullDoor, OUT_L, OUT_R } from '../entities/entering.js';
import { TankClimb } from '../entities/tankclimb.js';
import { Spring } from '../entities/spring.js';

// Without Shift people walk (the walking clips are made for about 1.5 m/s). A stick or a thumb pushed all the way jogs; Shift, A or the run button runs.
const STROLL = 1.25, WALK = 1.8, JOG = 3.8, SPRINT = 6.7, AIMWALK = 1.9;
const _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _m = new THREE.Matrix4();

// The player on foot (Rapier kinematic character controller + mocap body) and behind the wheel.
export class Player {
  constructor(game) {
    this.g = game; this.state = 'foot';
    this.vel = new THREE.Vector3(); this.vy = 0; this.grounded = true; this.airT = 0; this.heading = 0;
    this.health = 100; this.armor = 0; this.money = 500; this.weapon = 'fists'; this.hasPistol = true;
    this.ammo = { clip: 12, reserve: 60 }; this.fireCD = 0; this.fireHold = 0; this.reloadT = 0;
    this.vehicle = null; this.enterT = 0; this.realSpeed = 0; this.aiming = false; this.downT = 0;
    this.prevP = new THREE.Vector3(); this.curP = new THREE.Vector3(); this.renderPos = new THREE.Vector3();
    this.invuln = 0; this.fallStart = 0;
  }

  async init(avatar, pos, heading) {
    const g = this.g, R = g.physics.R, W = g.physics.world;
    this.c = this.embody(await g.lib.spawn(avatar));
    g.engine.scene.add(this.c.root);
    const bd = R.RigidBodyDesc.kinematicPositionBased().setTranslation(pos.x, pos.y, pos.z);
    this.body = W.createRigidBody(bd);
    this.collider = W.createCollider(R.ColliderDesc.capsule(0.55, 0.3).setTranslation(0, 0.86, 0).setCollisionGroups(membership(GROUPS.PLAYER, GROUPS.STATIC)), this.body);
    const cc = (this.cc = W.createCharacterController(0.03));
    cc.enableAutostep(0.42, 0.2, true); cc.enableSnapToGround(0.45);
    cc.setMaxSlopeClimbAngle(0.9); cc.setMinSlopeSlideAngle(0.95); cc.setApplyImpulsesToDynamicBodies(true); cc.setCharacterMass(85);
    this.heading = heading || 0;
    this.teleport(pos, this.heading);
  }

  // the player's body looks closely at the ground: feet on kerbs, stairs and slopes
  embody(c) {
    const ph = this.g.physics;
    c.isPlayer = true; c.tilts = true; c.lateSoft = true;
    c.ground = (x, z, y) => { const h = ph.ray(x, y + 0.6, z, 0, -1, 0, 1.3, this.entry || this.leaving ? GROUPS.STATIC : GROUPS.STATIC | GROUPS.CAR); /* (at the door of a car nobody steps onto its sill: the feet went up to the hips there) */ return h && h.ny > 0.45 ? y + 0.6 - h.toi : y; };
    c.onStep = () => { if (this.state === 'foot' && this.grounded && c.moveSpeed > 0.5) this.g.audio.footstep(this.renderPos, c.moveSpeed); };
    return c;
  }

  async setAvatar(name) {
    if (this._avP === name) {
      return;
    }
    this._avP = name; if (this.g.assets) this.g.assets.playAs('chars/' + name + '.glb');
    let k = (this._avK = (this._avK || 0) + 1),
      c = await this.g.lib.spawn(name).finally(() => {
        if (k === this._avK) {
          this._avP = null;
        }
      }),
      old = this.c;
    if (k !== this._avK) {
      c.dispose2();
      return;
    }
    if (this.state === 'down' && old.ragdoll) {
      this.getUp();
    }
    this.embody(c);
    c.heading = old.heading;
    c.root.position.copy(old.root.position);
    c.root.rotation.y = old.root.rotation.y;
    if (old.root.parent) {
      old.root.parent.add(c.root);
    }
    old.dispose2();
    this.c = c;
    if (this.state === 'car' && this.vehicle) {
      this.seatIn(this.vehicle);
    }
  }

  get pos() { return this.renderPos; }
  get inCar() { return this.state === 'car'; }
  get onFoot() { return this.state === 'foot'; }

  teleport(p, heading) {
    this.body.setTranslation(
      {
        x: p.x,
        y: p.y,
        z: p.z,
      },
      true,
    );
    this.body.setNextKinematicTranslation({
      x: p.x,
      y: p.y,
      z: p.z,
    });
    // his collision shape follows now, not after the next physics step: still being up at the jet he came from, it was pushed out of that jet, and the push threw him 100 m into the air at the new place
    this.g.physics.world.propagateModifiedBodyPositionsToColliders();
    this.prevP.copy(p);
    this.curP.copy(p);
    this.renderPos.copy(p);
    this.vel.set(0, 0, 0);
    this.vy = 0;
    this._ry = undefined;
    if (heading !== undefined) {
      this.heading = heading;
    }
    this.c.root.position.copy(p);
    this.c.root.rotation.y = this.heading;
    this.c.heading = this.heading;
  }

  snapshot() { const t = this.body.translation(); this.prevP.set(t.x, t.y, t.z); }

  // -------- input (once per frame) --------
  handleInput(dt, input, cam) {
    if (
      (this.g,
      (this.fireCD -= dt),
      (this.fireHold -= dt),
      (this.invuln -= dt),
      this.reloadT > 0 && ((this.reloadT -= dt), this.reloadT <= 0))
    ) {
      let n = Math.min(12 - this.ammo.clip, this.ammo.reserve);
      this.ammo.clip += n;
      this.ammo.reserve -= n;
    }
    if (!HWX.pIn.some(f => f(this, dt, input, cam))) {
      if (this.state === 'foot' && this.leaving && this.leaveW && this.leaveT < 0.52) {
        this.vel.set(0, 0, 0); this.wantSpeed = 0; this.turnRate = 0; this.aiming = false; if (this._mv) this._mv.s = this._mv.a = 0; // still climbing out
      } else if (this.state === 'foot') {
        this.footInput(dt, input, cam);
      } else {
        if (this.state === 'car') {
          this.carInput(dt, input, cam);
        }
      }
    }
  }

  footInput(dt, input, cam) {
    let g3 = this.g,
      ax = input.axis(),
      cy = cam.yaw,
      fx = Math.sin(cy),
      fz = Math.cos(cy),
      rx = -Math.cos(cy),
      rz = Math.sin(cy),
      wx = fx * ax.y + rx * ax.x,
      wz = fz * ax.y + rz * ax.x,
      mag = Math.min(1, Math.hypot(wx, wz));
    if (mag > 0.001) {
      wx /= mag;
      wz /= mag;
    }
    HWX.arsenal.sel(this, input, dt);
    let pistol = HWX.arsenal.aimable(this);
    this.aiming = pistol && (input.mouse.right || input.down('aim'));
    let sprint = (hwSprL(this, input, dt, mag) || input.down('shift') || input.down('sprint')) && !this.aiming,
      walk = input.down('alt'), keys = input.device === 'keys', jog = g3.settings.pace === 'jog',
      target = this.aiming ? AIMWALK * mag : sprint ? SPRINT * mag : walk ? STROLL * mag : keys ? (jog ? JOG : WALK) * mag : mag < (input.device === 'touch' ? 0.93 : 0.72) && !jog ? WALK * Math.min(1, 0.45 + mag * 0.77) : JOG * mag,
      k = 0;
    if (this.fireHold > 0 && !this.aiming && mag > 0.001) target = Math.min(target, (wx * fx + wz * fz > 0.6 ? 4.6 : 2.4) * mag); // shooting from the hip he faces the way he shoots: nobody sprints sideways
    hwMove(this, dt, wx, wz, mag, target, cy);
    if (
      ((input.hit(' ') || input.hit('space') || input.hit('jump')) && (this.jb = 0.15),
      (this.jb = (this.jb || 0) - dt),
      (this.coy = this.grounded ? 0.12 : (this.coy || 0) - dt),
      this.jb > 0 && this.coy > 0 && this.vy <= 0 && !this.aiming)
    ) {
      hwJump(this);
    }
    HWX.arsenal.attack(this, dt, input, cam);
    this.closeIn(dt, mag);
    if (input.hit('f') || input.hit('e') || input.hit('enter')) {
      let v = g3.vehicles.nearest(this.renderPos, 2.6, v => !v.dead && v.driver !== this);
      if (v) {
        this.enterCar(v);
      }
    }
  }

  // A blow (entities/strikes.js) looks for somebody in front: he turns to him and steps in while the arm is being drawn back
  strike(K) {
    const g = this.g, h = this.heading, c = g.cam.yaw, R = this.renderPos; let best = null, bd = 2.7; this.g.audio.play('swing', { pos: R, vol: 0.5 });
    for (const q of g.peds.list) { if (!q.alive || q.state === 'down') continue; const x = q.pos.x - R.x, z = q.pos.z - R.z, d = Math.hypot(x, z); if (d > 2.7 || d < 0.05 || Math.abs(q.pos.y - R.y) > 1) continue; const a = Math.atan2(x, z), off = Math.min(Math.abs(angWrap(a - h)), Math.abs(angWrap(a - c)) + 0.3); if (off < 1.15 && d + off < bd) { bd = d + off; best = q; } }
    this.lunge = { q: best, t: K.dur * 0.6, near: this.weapon === 'fists' ? 0.92 : 1.25 };
  }
  closeIn(dt, mag) {
    const L = this.lunge, H = this.c.hit; if (!L) return; if (!H || (L.t -= dt) <= 0 || !this.grounded) { this.lunge = null; return; } const V = this.vel;
    if (!L.q || !L.q.alive || L.q.state === 'down') { if (mag < 0.1 && !H.done) { const v = 0.9 * (1 - H.t / (H.K.dur * H.K.at)); V.x += (Math.sin(this.heading) * v - V.x) * 0.3; V.z += (Math.cos(this.heading) * v - V.z) * 0.3; } return; }
    const x = L.q.pos.x - this.renderPos.x, z = L.q.pos.z - this.renderPos.z, d = Math.hypot(x, z) || 1; this.heading = angDamp(this.heading, Math.atan2(x, z), 20, dt); if (!H.done) { const v = clamp((d - L.near) * 9, -1.5, 4.2), k = 1 - Math.exp(-22 * dt); V.x += ((x / d) * v - V.x) * k; V.z += ((z / d) * v - V.z) * k; }
  }

  carInput(dt, input, cam) {
    const v = this.vehicle, g = this.g;
    if (!v) return;
    const up = input.down('w') || input.down('arrowup') || input.down('gas'), dn = input.down('s') || input.down('arrowdown') || input.down('brake');
    let thr = (up ? 1 : 0) - (dn ? 1 : 0);
    if (input.touch.active && Math.abs(input.touch.my) > 0.2) thr = clamp(thr + input.touch.my, -1, 1);
    // Pedals move fast (the brakes and the engine build up their force in carphysics.js); from gas to brake there is no detour.
    if (thr * v.throttle < 0) v.throttle = 0;
    v.throttle += clamp(thr - v.throttle, -dt * (thr < 0 ? 16 : 12), dt * 9);
    let st = (input.down('a') || input.down('arrowleft') ? 1 : 0) - (input.down('d') || input.down('arrowright') ? 1 : 0);
    if (input.touch.active) st = clamp(st - input.touch.mx * (0.6 + 0.4 * Math.abs(input.touch.mx)), -1, 1); // stick: proportional, a little finer near the middle
    v.steer = st; // the wheel itself is turned by carphysics.js, at a fixed 60 steps a second
    v.handbrake = input.down(' ') || input.down('space') || input.down('handbrake');
    const horn = input.down('h') || input.down('horn');
    if (v.isPolice) { // a tap switches the siren, holding the key sounds the horn
      if (horn) this.hornT = (this.hornT || 0) + dt; else { if (this.hornT > 0 && this.hornT < 0.3) { v.siren = !v.siren; g.audio.play('menu', { vol: 0.4 }); } this.hornT = 0; }
      v.horn = horn && this.hornT > 0.3;
    } else v.horn = horn;
    if (input.hit('r') || input.hit('radio')) g.audio.nextStation();
    if (input.hit('f') || input.hit('e') || input.hit('enter')) this.exitCar();
  }

  // -------- per physics step --------
  physicsStep(h) {
    if (HWX.pPhys.some(f => f(this, h)) || this.state !== 'foot') {
      return;
    }
    let g = this.g,
      R = g.physics.R;
    this.vy -= 15 * h;
    let desired = {
        x: this.vel.x * h,
        y: this.vy * h,
        z: this.vel.z * h,
      };
    {
      let ox = this.vel.x * h,
        oz = this.vel.z * h,
        lx = Math.abs(ox) + 3 * h,
        lz = Math.abs(oz) + 3 * h;
      if (Math.abs(desired.x - ox) > lx) {
        desired.x = this.grounded ? ox + clamp(desired.x - ox, -lx, lx) : ox;
      }
      if (Math.abs(desired.z - oz) > lz) {
        desired.z = this.grounded ? oz + clamp(desired.z - oz, -lz, lz) : oz;
      }
    }
    hwKcc(this, desired, R.QueryFilterFlags.EXCLUDE_SENSORS, membership(65535, GROUPS.STATIC | GROUPS.CAR | GROUPS.PROP));
    let mv = this.cc.computedMovement(),
      wasGround = this.grounded;
    this.grounded = this.cc.computedGrounded();
    if (this.grounded) {
      if (!wasGround) {
        HWX.falls.landQ(this, g);
      }
      if (this.vy < 0) {
        this.vy = -0.5;
      }
    } else {
      if (mv.y > desired.y + 1e-4 && this.vy > 0) {
        this.vy = 0;
      }
    }
    // held by something steep on both sides (a car and a wall): he does not fall, so he must not gather speed for a deadly fall, and he can walk and jump out of it
    this.hang = !this.grounded && this.vy < -1.5 && mv.y > desired.y * 0.2 ? (this.hang || 0) + h : 0;
    if (this.hang > 0.12) {
      this.vy = -1.6;
      this.grounded = true;
    }
    this.realSpeed = Math.hypot(mv.x, mv.z) / h;
    let t = this.body.translation(),
      nx = t.x + mv.x,
      ny = t.y + mv.y,
      nz = t.z + mv.z;
    if (ny < -6) {
      let r = g.respawnPoint(t);
      nx = r.x;
      ny = r.y;
      nz = r.z;
      this.vy = 0;
    }
    this.body.setNextKinematicTranslation({
      x: nx,
      y: ny,
      z: nz,
    });
  }

  // -------- per frame --------
  update(dt, alpha) {
    let g = this.g,
      c = this.c,
      t2 = this.body.translation();
    if ((this.curP.set(t2.x, t2.y, t2.z), HWX.pUpd.some(f => f(this, dt, alpha)))) {
    } else if (this.state === 'foot') {
      this.renderPos.lerpVectors(this.prevP, this.curP, alpha);
      c.root.position.copy(this.renderPos);
      c.heading = this.heading;
      c.root.rotation.y = this.heading;
      // the body gets the way really travelled in the last physics step, so walls and pushes show in the steps at once
      const gv = this.goVel || (this.goVel = new THREE.Vector3()), step = this.g.physics.world.timestep, locked = this._lock > 0;
      gv.set((this.curP.x - this.prevP.x) / step, 0, (this.curP.z - this.prevP.z) / step).clampLength(0, 14);
      c.vel = gv;
      c.want = this.grounded && !locked ? this.wantSpeed : undefined;
      c.turnRate = damp(c.turnRate || 0, this.turnRate || 0, 14, dt);
      if (this.grounded && this.airT > 0.12) {
        const k = Math.min(1, this.airT);
        c.dip = Math.max(c.dip || 0, Math.min(0.9, 0.22 + 0.75 * k));
        c.jolt(Math.sin(this.heading), Math.cos(this.heading), 0.6 + 1.6 * k);
      }
      this.airT = this.grounded ? 0 : this.airT + dt;
      const up = !this.grounded && (this.vy > 0.5 || this.airT > 0.1);
      c.airborne = up ? 1 : 0;
      if (c.air !== (this.airS ||= new Spring()).x) this.airS.set(c.air || 0); c.air = this.airS.to(up ? 1 : 0, up ? 27 : 19, dt); if (!up && c.air < 0.004) c.air = this.airS.set(0);
      c.speed = this.grounded ? gv.length() : Math.hypot(this.vel.x, this.vel.z) * 0.6;
      c.aimW = damp(c.aimW, this.aiming || this.fireHold > 0 ? 1 : 0, 15, dt);
      c.aim = this.weapon === 'pistol' && c.aimW > 0.01 ? g.cam.aimPoint(this) : null; c.eyes = !c.aim && c.aimW > 0.01 && this.weapon !== 'fists' ? g.cam.aimPoint(this) : null; c.rise = this.grounded ? 0 : this.vy / 5;
      // the head follows the view
      if (c.aimW < 0.3) { const L = g.cam.cam.getWorldDirection(this._lk || (this._lk = new THREE.Vector3())); L.y *= 0.5; L.multiplyScalar(20).add(this.renderPos); L.y += 1.6; c.look = L; } else c.look = null;
      const H = c.hit; // a blow lands in the middle of its movement, not when the button is pressed
      if (H && !H.done && H.t >= H.K.dur * H.K.at) { H.done = true; if (this.weapon === 'fists') g.weapons.punch(this, H.K); else if (HWX.weapon && HWX.weapon.kind === 'melee') HWX.arsenal.meleeHit(this, HWX.arsenal.W[this.weapon]); }
      if (this.invuln <= 0) {
        let hit = g.vehicleHitting(this.renderPos, 0.27, null);
        if (hit) {
          this.hitByCar(hit.v, hit.rel);
        }
      }
    } else if (this.state === 'enter' || (this.state === 'busted' && this.entry)) {
      this.updateEnter(dt);
    } else if (this.state === 'car') {
      let v = this.vehicle;
      if (!v || v.stowed) {
        this.forceOut();
      } else {
        c.drive = v.gripPoints();
        c.look = g.cam.cam.getWorldDirection(this._lk || (this._lk = new THREE.Vector3())).multiplyScalar(30).add(v.group.position);
        this.renderPos.copy(v.group.position);
        this.curP.copy(v.group.position);
        if (v.dead) {
          this.die(new THREE.Vector3(0, 6, 0), 'explosion');
        }
      }
    } else if (this.state === 'down' || this.state === 'dead') {
      let rd = c.ragdoll;
      if (rd && !rd.frozen) {
        rd.pelvisPos(this.renderPos);
      }
      this.downT += dt;
      if (this.state === 'down' && rd && rd.settled && this.downT > 1.2) {
        this.getUp();
      }
    }
    c.update(dt, g.cam.cam.position);
    if (this.entry && (this.state === 'enter' || this.state === 'busted')) this.entry.post();
    else if (this.leaving) { this.leaveT += dt; const k = (this.leaveT - this.leaveW) / this.leaveD; if (k >= 1 || c.ragdoll || (this.state !== 'foot' && this.state !== 'busted')) this.leaving = null; else { this.leaving.apply(Math.max(0, k), this.leaveUp ? 0 : 1, -this.leaveS, this.leaveW ? 0.3 : 0, this.leaveUp ? null : this.leaveS > 0 ? OUT_L : OUT_R); if (this.leaveW && this.leaveCar && this.leaveCar.doors) pullDoor(this, this.leaveCar, this.leaveS, k < 0 ? smooth(0, this.leaveW, this.leaveT) : 1 - smooth(0.1, 0.5, k), true); } }
    else if (this.settle) { this.settleT += dt; const k = this.settleT / this.settleD; if (k >= 1 || c.ragdoll || this.state !== 'craft') this.settle = null; else this.settle.apply(k, 0, 1, 0, OUT_L); }
    else if (this.state === 'car' && this.vehicle && this.vehicle.doors && this.vehicle.doors.on) pullDoor(this, this.vehicle, this.doorS || 1);
    HWX.pPost.forEach(f => f(this, dt));
    if (!c.ragdoll) { const h = c.bones.rhand; if (h) { c.root.updateMatrixWorld(true); _m.copy(h.matrixWorld); } if (c.soften()) { c.root.updateMatrixWorld(true); if (h) HWX.arsenal.follow(_m, h.matrixWorld); } } // the very last word: no jumps, whoever posed him; what he holds goes along with the hand
  }

  // -------- vehicles --------
  enterCar(v) {
    const g = this.g;
    if (v.ai) this.victim = g.traffic.hold(v); // whoever sits there stays until the door is open
    if (v.driver && v.driver !== this && v.driver.isPed) g.peds.ejectDriver(v);
    v.makeDynamic(); v.parked = false; v.brake = 0; v.handbrake = false; v.body.wakeUp(); // (a cruiser's crew leaves the brakes on)
    if (v.isPolice) g.police.crime('copcar', v.group.position);
    this.vehicle = v; v.driver = this;
    this.state = 'enter'; this.enterT = 0; this.leaving = null;
    this.entry = v.turret ? new TankClimb(this, v) : new GetIn(this, v); this.c.stopGesture(0.15);
    this.vel.set(0, 0, 0); this.aiming = false;
    this.collider.setEnabled(false);
  }

  // pulled out of the car by the arm: lands on the road beside it, gets up and runs
  throwOut(side) {
    const V = this.victim, v = V.v; this.victim = null; this.g.traffic.unassignDriver(V); if (side < 0) v.door(1, 1.1); const s = v.doorWorld(1), b = v.forward(); s.addScaledVector(b, -0.9);
    this.g.peds.spawnFleeing(s, v.group.position, V.name, (p) => { if (HWX.acts && Math.random() < 0.7) p.robbed = v; const o = v.worldDir(1, 0, 0); if (p.knockDown) p.knockDown(new THREE.Vector3(o.x * 2.6 - b.x * 0.8, 1.1, o.z * 2.6 - b.z * 0.8)); });
  }

  updateEnter(dt) {
    this.enterT += dt; const v = this.vehicle, c = this.c; if (this.entry && this.entry.tank) return this.climb(dt);
    if (!v || v.stowed || v.dead) { if (this.victim) { this.g.traffic.unassignDriver(this.victim); this.victim = null; } this.entry = null; c.vel = null; c.want = undefined; this.collider.setEnabled(true); return this.forceOut(); }
    c.aimW = damp(c.aimW, 0, 14, dt); c.aim = null; c.punchT = 0; c.air = c.airborne = 0;
    if (this.entry.step(dt)) { if (this.victim) this.throwOut(this.entry.side); this.doorS = this.entry.side; this.entry = null; this.state = 'car'; this.g.onEnterVehicle(v); }
  }

  // -------- tank: up and in through the hatch, or out of it and down (entities/tankclimb.js) --------
  climb(dt) {
    const E = this.entry, v = E.v, c = this.c, me = v.driver === this; c.aimW = damp(c.aimW, 0, 14, dt); c.aim = null; c.punchT = 0;
    if (v.stowed || v.dead || (!E.out && !me)) { const boom = v.dead && !v.stowed; this.endClimb(); if (boom && this.state !== 'dead' && E.on) this.knockDown(new THREE.Vector3((Math.random() - 0.5) * 4, 5, (Math.random() - 0.5) * 4)); return; }
    if (!E.out) { v.throttle = v.steer = 0; v.brake = 1; } if (!E.step(dt)) return; c.poser = null; v.turret.busy = false; c.airborne = 0; c.want = undefined; c.vel = null; this.entry = null;
    if (!E.out) { v.brake = 0; if (this.victim) this.throwOut(1); this.doorS = 1; this.seatIn(v); c.root.visible = false; this.state = 'car'; this.g.onEnterVehicle(v); return; }
    // down on the ground: from here on the ordinary walk has him
    const at = E.spot ? v.group.localToWorld(new THREE.Vector3(...E.spot)) : c.root.position.clone(), vel = v.velocity(), sp = Math.hypot(vel.x, vel.z); this.land(at, 0.3); if (this.state === 'busted') return; this.state = 'foot'; c.dip = E.spot ? 0.75 : 0; if (sp > 4) { if (sp > 12.5) this.knockDown(vel.multiplyScalar(0.9).setY(1.5), null, Math.max(0, sp - 10) * 2); else HWX.falls.exitRoll(this, vel, sp); }
  }
  // the body stands at p from now on and melts out of the pose it is in
  land(p, time) {
    const c = this.c; this.g.engine.scene.add(c.root); const G = new Glide(c, null); c.poser = null; c.airborne = 0; c.air = 0; c.want = undefined; c.vel = null; c.root.rotation.set(0, this.heading, 0); c.feet.reset(); this.collider.setEnabled(true); this.teleport(p, this.heading); this.grounded = true; this.airT = 0; this._apx = p.y; if (this._mv) this._mv.s = this._mv.a = 0; this.leaving = G; this.leaveT = this.leaveW = 0; this.leaveD = time; this.leaveS = 1; this.leaveUp = true; c.root.visible = true;
  }
  // out of a seat that is no car (boat, plane) and down beside it: a hop. (He used to sit in one picture and stand three metres away in the next.)
  hopOff(p, heading) { const c = this.c, h = c.joints[0].getWorldPosition(new THREE.Vector3()), d = Math.hypot(p.x - h.x, p.z - h.z); this.g.engine.scene.attach(c.root); c.stopGesture(0); c.drive = null; this.settle = null; this.heading = c.heading = heading; this.land(p, clamp(0.28 + 0.08 * d, 0.32, 0.55)); this.leaving.hop = Math.min(0.35, 0.1 + 0.08 * d); }
  // and into it: the body goes from the pose it is in now into the seat of ref. Call it right before he is put there
  settleIn(ref, time) { this.settle = new Glide(this.c, ref); this.settleT = 0; this.settleD = time; }
  // he lets go of the tank, wherever he is on it. floor: he must stand at once (arrested), else he falls
  endClimb(floor = false) {
    const E = this.entry, v = E.v, on = E.on; if (v.driver === this) v.driver = null; v.brake = 0; this.vehicle = null; this.entry = null; if (this.victim) { this.g.traffic.unassignDriver(this.victim); this.victim = null; } const G = this.c.root.position.y, p = E.letGo(); if (floor) { const h = this.g.physics.ray(p.x, p.y + 0.4, p.z, 0, -1, 0, 6, GROUPS.STATIC | GROUPS.CAR); if (h) p.y += 0.42 - h.toi; }
    this.land(p, on ? 0.35 : 0.15); if (!floor && on && Math.abs(G - p.y) < 0.1) { this.grounded = false; this.vy = 0; } if (this.state === 'enter') this.state = 'foot';
  }

  seatIn(v) {
    let c = this.c;
    c.sit(); c.vel = null; c.want = undefined;
    c.speed = 0;
    c.aimW = 0;
    c.aim = null;
    c.punchT = 0;
    v.group.add(c.root);
    c.root.position.set(0, 0, 0);
    c.root.rotation.set(0, 0, 0);
    c.heading = 0;
    c.root.updateMatrixWorld(true);
    c.mixer.update(0);
    c.model.updateMatrixWorld(true);
    let pelvis = c.bones.pelvis.getWorldPosition(new THREE.Vector3()),
      pl = c.root.worldToLocal(pelvis),
      seat = new THREE.Vector3(v.model.seatX ?? 0.38, v.model.seatY ?? Math.min((v.T.belt || 0.8) - 0.22, (v.T.H || 9) - 1), v.model.seatZ ?? 0);
    c.root.position.set(seat.x - pl.x, seat.y - pl.y, seat.z - pl.z);
    c.root.updateMatrixWorld(true);
  }

  exitCar(force = false) {
    if (this.entry && this.entry.tank) { if (!this.entry.out) this.endClimb(this.g.deathT !== undefined); return; } // arrested on the way up
    if (this.vehicle && this.vehicle.turret && !this.vehicle.dead) return this.leaveTank(this.vehicle, force);
    let v = this.vehicle,
      g = this.g,
      c = this.c;
    if (!v) {
      return;
    }
    let spd = Math.abs(v.speed),
      door = v.doorWorld(1);
    {
      let P = v.group.position,
        B = (e, y = 1, room = 0) => {
          let D = v.doorWorld(e), x = D.x - P.x, z = D.z - P.z;
          return g.physics.ray(P.x, P.y + y, P.z, x, 0, z, 1 + room / Math.hypot(x, z), GROUPS.STATIC | GROUPS.CAR, undefined, v.body);
        },
        // how bad is a side? 3 = blocked, 2 = a low wall (behind the parapet of a bridge there is only air), 1 = no room for the shoulders
        bad = e => (B(e) ? 3 : B(e, 0.45) ? 2 : B(e, 1, 0.32) || B(e, 0.45, 0.32) ? 1 : 0),
        l = bad(1),
        r = l && bad(-1);
      if (l > r) {
        door = v.doorWorld(-1);
      } else if (l === 3) {
        door = new THREE.Vector3(P.x, P.y + v.T.H + 0.05, P.z);
      }
    }
    v.driver = null;
    v.throttle = 0;
    v.steer = 0;
    v.handbrake = spd < 3;
    v.horn = false;
    const slow = spd <= 4 && !force; this.leaveUp = false; if (v.turret) this.c.root.visible = true; this.leaving = slow ? new Glide(c, v.group) : null; this.leaveT = 0; this.leaveS = v.group.worldToLocal(door.clone()).x >= 0 ? 1 : -1; const real = slow && v.door(this.leaveS, 0.85); this.leaveCar = v; this.leaveW = real ? 0.14 : 0; this.leaveD = real ? 0.56 : 0.4; // the body follows out of the seat
    g.engine.scene.add(c.root);
    c.stopGesture(slow ? 0 : 0.2); c.acts.length = 0; c.look = null;
    c.drive = null;
    this.vehicle = null;
    let vel = v.velocity();
    door.y = Math.max(door.y, g.physics.groundY(door.x, door.z, door.y + 2) + 0.02);
    this.collider.setEnabled(true);
    this.teleport(door, v.yaw());
    g.onExitVehicle(v);
    if (spd > 12.5 || force) {
      this.state = 'foot';
      this.knockDown(vel.multiplyScalar(0.9).add(new THREE.Vector3(0, 1.5, 0)), null, Math.max(0, spd - 10) * 2);
    } else {
      this.state = 'foot';
      if (spd > 4) {
        HWX.falls.exitRoll(this, vel, spd);
      }
    }
  }

  // force: at once, without climbing (cheats, the tank under water)
  leaveTank(v, force) {
    const g = this.g, c = this.c, wet = v.hwW && v.hwW.s > 0.3; v.driver = null; v.throttle = v.steer = 0; v.horn = false; v.brake = 0; v.handbrake = true; this.vehicle = null; c.drive = null; c.look = null; c.acts.length = 0; c.stopGesture(0); g.engine.scene.add(c.root); c.root.visible = true; this.heading = v.yaw();
    const E = force || wet ? null : new TankClimb(this, v, true); if (E && E.plan) { this.entry = E; this.state = 'enter'; this.enterT = 0; this.leaving = null; this.collider.setEnabled(false); } // out through the hatch
    else { if (HWX.curtain && !wet) HWX.curtain.take(); const p = wet ? v.turret.hatch(new THREE.Vector3(), 0.05) : TankClimb.beside(this, v); this.state = 'foot'; this.land(p, 0.01); }
    g.onExitVehicle(v);
  }

  forceOut() { if (this.entry && this.entry.tank) return this.endClimb(); const v = this.vehicle; if (v && v.driver === this) v.driver = null; /* or nobody could ever get into that car again */ this.vehicle = null; this.entry = null; this.g.engine.scene.add(this.c.root); this.collider.setEnabled(true); this.state = 'foot'; this.c.stopGesture(0); this.c.drive = null; }

  // -------- damage --------
  hitByCar(v, rel) {
    let sp = rel.length(),
      q = this.renderPos.x - v.group.position.x,
      w = this.renderPos.z - v.group.position.z,
      d = Math.hypot(q, w) || 1;
    if (sp < 4.5 || (sp < 8 && q * rel.x + w * rel.z < 1.5 * d)) {
      this.vel.x = rel.x + (q / d) * 2.5;
      this.vel.z = rel.z + (w / d) * 2.5;
      return;
    }
    this.damage(Math.max(0, sp - 3) * 6, v, null, 'car');
    if (this.health > 0) {
      this.knockDown(
        rel
          .clone()
          .multiplyScalar(0.85)
          .add(new THREE.Vector3(0, Math.min(sp * 0.35, 5), 0)),
      );
    }
    this.g.audio.play('bodyhit', {
      pos: this.renderPos,
      vol: Math.min(1, sp / 12),
    });
  }

  knockDown(vel, impulse, extraDamage = 0) {
    if (this.state === 'dead') return;
    if (extraDamage) this.damage(extraDamage, null, null, 'fall');
    if (this.state === 'dead') return;
    if (this.entry && this.entry.tank) this.endClimb(); this.leaving = null;
    this.state = 'down'; this.downT = 0; this.aiming = false;
    this.collider.setEnabled(false);
    this.c.root.updateMatrixWorld(true);
    this.c.startRagdoll(this.g.physics, vel, impulse);
  }

  // nearest place around (x, y, z) where a person fits; null = right here, or nowhere near
  roomFor(x, y, z) {
    const P = this.g.physics, S = GROUPS.STATIC | GROUPS.CAR | GROUPS.PROP, cap = (this._cap ||= new P.R.Capsule(0.45, 0.24)), Q = { x: 0, y: 0, z: 0, w: 1 }, full = (a, b, c) => P.world.intersectionWithShape({ x: a, y: b + 0.8, z: c }, Q, cap, undefined, membership(0xffff, S)); if (!full(x, y, z)) return null;
    for (const r of [0.4, 0.8, 1.3, 1.9, 2.6]) for (let i = 0; i < 8; i++) { const a = x + Math.sin(i * 0.785) * r, c = z + Math.cos(i * 0.785) * r, h = P.ray(a, y + 1.6, c, 0, -1, 0, 3.4, S); if (h && h.toi > 0.02 && h.ny > 0.6 && !full(a, y + 1.6 - h.toi, c)) return [a, y + 1.6 - h.toi, c]; } return null;
  }

  getUp() {
    const g = this.g, c = this.c;
    const p = c.ragdoll.pelvisPos(new THREE.Vector3());
    let gy = g.physics.groundY(p.x, p.z, p.y + 1.5); const W = HWX.water; { const h = g.physics.ray(p.x, p.y + 0.35, p.z, 0, -1, 0, 2, GROUPS.STATIC | GROUPS.CAR); if (h && h.toi > 0.02) gy = Math.max(gy, p.y + 0.35 - h.toi); } // lying on a car or a tank: get up there, not on the road inside it
    if (W && gy < p.y - 1.2 && W.isWater(p.x, p.z)) gy = p.y - 0.95; // floating: not down to the sea bed
    c.endRagdoll(gy);
    this.heading = c.heading;
    this.collider.setEnabled(true);
    { const q = this.roomFor(p.x, gy, p.z); if (q) { p.x = q[0]; gy = q[1]; p.z = q[2]; } }
    this.teleport(new THREE.Vector3(p.x, gy + 0.02, p.z), this.heading);
    this.state = 'foot'; this.invuln = 1.5;
  }

  damage(amount, from, impulse, kind) {
    if (this.state === 'dead' || this.state === 'busted' || amount <= 0 || this.g.cheats.god) {
      return;
    }
    let a = amount;
    if (this.armor > 0 && kind !== 'fall') {
      let ab = Math.min(this.armor, a * 0.7);
      this.armor -= ab;
      a -= ab;
    }
    this.health -= a;
    if (this.state === 'foot' && kind !== 'fall' && impulse && HWX.cb) { // the body takes it, from the right side
      const l = Math.hypot(impulse.x, impulse.z) || 1; HWX.cb.flinch(this.c, impulse.x / l, impulse.z / l, clamp(amount / 16, 0.4, 1.1), Math.random() < 0.2 ? 1 : 0);
    }
    this.g.hud.hurt(Math.min(1, a / 30));
    if (this.health <= 0) {
      this.health = 0;
      this.die(impulse, kind);
    }
  }

  die(impulse, kind) {
    if (this.state === 'dead') return;
    const g = this.g, c = this.c; if (this.entry && this.entry.tank) this.endClimb(); this.leaving = null;
    if (this.vehicle) { const v = this.vehicle; v.driver = null; this.vehicle = null; g.engine.scene.add(c.root); const wp = v.group.localToWorld(new THREE.Vector3(0.38, 1, 0)); c.root.position.copy(wp); c.root.rotation.y = v.yaw(); c.heading = v.yaw(); c.stopGesture(0); c.drive = null; }
    this.state = 'dead'; this.downT = 0; this.health = 0; this.aiming = false;
    this.collider.setEnabled(false);
    c.root.updateMatrixWorld(true);
    if (!c.ragdoll) c.startRagdoll(g.physics, new THREE.Vector3(this.vel.x, 0, this.vel.z), impulse || new THREE.Vector3(0, 0, 0));
    g.onPlayerDeath(kind);
  }

  respawn(p, heading) {
    const c = this.c;
    if (c.ragdoll) { c.ragdoll.dispose(); c.ragdoll = null; }
    if (this.entry && this.entry.tank) this.endClimb(); c.poser = null; c.drive = null; c.root.visible = true; c.blend = null; c.feet.reset(); this.leaving = this.entry = this.settle = null;
    this.g.engine.scene.add(c.root); c.root.rotation.set(0, heading, 0); // (whoever died in a banked helicopter or on the roller coaster stood up crooked)
    this.health = 100; this.armor = 0; this.state = 'foot'; this.vehicle = null; this.invuln = 3;
    this.collider.setEnabled(true);
    this.teleport(p, heading);
  }
}
