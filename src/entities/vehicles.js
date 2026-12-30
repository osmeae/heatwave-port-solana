import { Doors } from './cardoors.js';
import * as THREE from 'three';
import { CAR_TYPES, pickPaint, makeProceduralCar, paintMaterial, lightMaterials, useFleet } from './carmodels.js';
import { CarFleet } from './carfleet.js';
import { GROUPS, membership } from '../world/physics.js';
import { clamp, lerp, damp } from '../core/utils.js';
import { hwPh } from '../core/vendor-hooks.js';
import { hwFrz } from '../core/device.js';
import { hwAge } from './carmodels.js';
import { HWX } from '../core/hooks.js';
import { angWrap } from '../core/utils.js';
import { springRate } from './carspec.js';
import { makeState, resetState, stepCar } from './carphysics.js';
import { Turret } from './tankmodel.js';
import { carHull, boxPlan, outside } from './carhull.js';
import { hasKit } from './carkit.js';

// Cars with real rigid-body physics: Rapier moves the body and casts the suspension rays, carphysics.js does springs, tyres, steering,
// engine and brakes, carspec.js holds the numbers of every car. Traffic cars glide kinematically on their lanes and become full physics
// objects the moment something hits them hard.
export const HERO = {
  concept: {
    name: 'Prototype X',
    file: 'cars/concept.glb',
    L: 4.4,
    W: 2,
    H: 1.25,
    wb: 2.8,
    r: 0.38,
    clear: 0.13,
    mass: 1500,
    power: 2,
    top: 85,
    steer: 0.5,
    drive: 'awd',
    fast: true,
    flip: false,
    wheelNames: ['WheelFrontL', 'WheelFrontR', 'WheelRearL', 'WheelRearR'],
    paint: /^Paint/,
    steerNode: 'InteriorSteeringWheel01',
    belt: 0.78,
  },
};
export const VEHICLE_NAMES = Object.fromEntries([...Object.entries(CAR_TYPES).map(([k, t]) => [k, t.name]), ...Object.entries(HERO).map(([k, t]) => [k, t.name])]);

const UP = new THREE.Vector3(0, 1, 0);
const _v = new THREE.Vector3(), _q = new THREE.Quaternion(), _qp = new THREE.Quaternion(), _e = new THREE.Euler();
const SAG = (type, T) => 9.81 / (4 * springRate(type, T)); // how far the springs give under the weight of the car

const PRESSED = 0.34; // what a tank leaves of the height of a car
export class Vehicles {
  constructor(game) {
    this.game = game; this.list = []; this.byCollider = new Map(); this.pool = new Map();
    this.R = game.physics.R; this.world = game.physics.world;
  }

  async init() {
    let W = this.game.world;
    if (!this.fleet) useFleet((this.fleet = new CarFleet(this.game))); // draws all cars, see carfleet.js
    this.heroModels = this.heroModels || {};
    for (let [k2, h] of Object.entries(HERO).filter(([k]) => !this.heroModels[k] && ((!hwPh() && this.game.state !== 'loading') || this.hwWant === k))) {
      let g = await this.game.assets.gltf(h.file);
      this.heroModels[k2] = g.scene;
      g.scene.traverse(o => {
        if (!o.isMesh) {
          return;
        }
        o.castShadow = true;
        o.receiveShadow = true;
        let ms = Array.isArray(o.material) ? o.material : [o.material];
        for (let m of ms) {
          if (m.name === 'License') {
            m.map = null;
            m.color.set(1118481);
          }
          if (/glass/i.test(m.name)) {
            m.transparent = true;
            m.opacity = Math.min(m.opacity, 0.55);
            m.depthWrite = false;
          }
          W.setupMaterial(m);
        }
      });
    }
  }

  makeModel(type, paint) {
    if (HERO[type]) {
      let H = HERO[type],
        root = new THREE.Group(),
        model = this.heroModels[type].clone(true),
        pm = paintMaterial(this.game.world, paint);
      model.traverse(o => {
        if (o.isMesh && H.paint.test(o.material.name || ``)) {
          o.material = pm;
        }
      });
      if (H.flip) {
        model.rotation.y = Math.PI;
      }
      root.add(model);
      root.updateMatrixWorld(true);
      let wheels = [];
      H.wheelNames.forEach((n2, i) => {
        let w = model.getObjectByName(n2);
        if (!w) {
          return;
        }
        let box = new THREE.Box3().setFromObject(w, true),
          c2 = box.getCenter(new THREE.Vector3()),
          pivot = new THREE.Group();
        pivot.position.copy(c2);
        root.add(pivot);
        let spin = new THREE.Group();
        pivot.add(spin);
        root.updateMatrixWorld(true);
        spin.attach(w);
        wheels.push({
          pivot: pivot,
          spin: spin,
          front: i < 2,
          x: c2.x,
          z: c2.z,
          r: (box.max.y - box.min.y) / 2,
        });
      });
      let lights = lightMaterials(this.game.world);
      model.traverse(o => {
        if (!o.isMesh) {
          return;
        }
        let n = o.material.name || ``;
        if (/tail|brake/i.test(n)) {
          o.material = lights.tail;
        } else {
          if (/headlight|projector/i.test(n)) {
            o.material = lights.head;
          }
        }
      });
      let sw = model.getObjectByName(H.steerNode),
        steerPos = new THREE.Vector3(0.36, H.belt + 0.28, 0.25);
      if (sw) {
        let b = new THREE.Box3().setFromObject(sw);
        if (!b.isEmpty()) {
          steerPos = b.getCenter(new THREE.Vector3());
        }
      }
      return {
        group: root,
        wheels: wheels,
        T: H,
        paint: pm,
        lights: lights,
        bar: null,
        steerPos: steerPos,
        seatZ: steerPos.z - 0.4,
        seatX: steerPos.x,
        seatY: Math.max(H.clear + 0.04, Math.min(H.belt - 0.22, H.H - 1.08)),
        floorY: H.clear + 0.02,
        hero: true,
      };
    }
    return makeProceduralCar(type, this.game.world, null, paint);
  }

  spawn(type, x, y, z, yaw, opts = {}) {
    if (!CAR_TYPES[type] && !HERO[type]) type = 'sedan'; // an old save or a typo must never stop the game
    let paint =
        opts.paint ||
        pickPaint(type),
      free = this.pool.get(type),
      v;
    if (free && free.length) {
      v = free.pop();
      v.reset(x, y, z, yaw, {
        ...opts,
        paint: paint,
      });
    } else {
      v = new Vehicle(this, type, this.makeModel(type, paint), x, y, z, yaw, opts);
    }
    this.list.push(v);
    this.game.engine.scene.add(v.group);
    hwFrz(v.group);
    return v;
  }

  remove(v) {
    let i = this.list.indexOf(v);
    if (!(i < 0)) {
      this.list.splice(i, 1);
      if (this.game.onVehicleRemoved) {
        this.game.onVehicleRemoved(v);
      }
      if (v.model.hero || v.dead || !v.lived || (this.pool.get(v.type) || []).length >= 6) {
        v.dispose();
      } else {
        v.stow();
        if (!this.pool.has(v.type)) {
          this.pool.set(v.type, []);
        }
        this.pool.get(v.type).push(v);
      }
    }
  }

  // may a car of this kind turn up right now? Its shape has to be there: phones build the rarer kinds one by one behind the title screen
  ready(type) { return !this.fleet || hasKit(type); }
  snapshot() { for (const v of this.list) v.snapshot(); }
  // crash damage from how hard the car was actually stopped or shoved in one step
  impacts() {
    for (let v of this.list) {
      if (v.stowed || v.kinematic || !v.lastVel) {
        continue;
      }
      let l = v.body.linvel(),
        dv = Math.hypot(l.x - v.lastVel.x, l.y - v.lastVel.y, l.z - v.lastVel.z);
      if (dv > 5 && v.contactT > 0) {
        // Sheet metal takes a lot: a hard crash costs a seventh of the car at most, and crashes alone leave a smoking wreck that still drives.
        // Only bullets, fire and explosions finish it off, or a truly brutal hit when it is already at the end.
        const hit = Math.min(140, Math.max(0, dv - 6) * 6.5) * (v.police ? 0.6 : 1) * Math.min(1, 1500 / v.T.mass), last = 130;
        if (v.health > last) v.health = Math.max(last, v.health - hit); else if (dv > 27) v.health -= 35;
        let now = performance.now();
        if (!v.lastImpact || now - v.lastImpact.t > 150) {
          // a blow far below the centre of mass may tip a tall car over, it must not throw it into the air
          if (v.contactWith) { const w = v.body.angvel(), u = v.worldDir(0, 1, 0), k = w.x * u.x + w.y * u.y + w.z * u.z, x = w.x - u.x * k, y = w.y - u.y * k, z = w.z - u.z * k, q = Math.hypot(x, y, z), f = q > 2.4 ? 2.4 / q : 1; if (f < 1) v.body.setAngvel({ x: u.x * k + x * f, y: u.y * k + y * f, z: u.z * k + z * f }, true); }
          v.lastImpact = {
            f: dv,
            t: now,
            w: v.contactWith,
          };
          if (this.game.onCarImpact) {
            this.game.onCarImpact(
              v,
              dv,
              v.contactWith,
              !!(v.contactWith && v.contactWith.lastImpact && v.contactWith.lastImpact.w === v && now - v.contactWith.lastImpact.t < 150),
            );
          }
        }
      }
      v.contactT = Math.max(0, (v.contactT || 0) - 1);
    }
  }
  step(dt) { this.guard(dt); for (const v of this.list) v.physicsStep(dt); }

  // Rapier stops a fast body in time (CCD) at walls, poles and at bodies without CCD, but two bodies that both have it fly through each other. So only cars
  // that move get it, and of two that are about to meet only the faster one.
  guard(dt) {
    const L = (this.fast ||= []); L.length = 0;
    for (const v of this.list) { if (v.stowed) continue; const l = v.kinematic ? null : v.body.linvel(), s = l ? Math.hypot(l.x, l.y, l.z) : 0; v.ccd = s > 4; if (v.ccd) { v.ccdV = l; v.ccdS = s; v.ccdP = v.body.translation(); L.push(v); } }
    for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) { const a = L[i], b = L[j], dx = b.ccdP.x - a.ccdP.x, dz = b.ccdP.z - a.ccdP.z, r = (a.T.L + b.T.L) / 2 + 1 + Math.hypot(a.ccdV.x - b.ccdV.x, a.ccdV.z - b.ccdV.z) * dt * 3; if (dx * dx + dz * dz < r * r) (a.ccdS < b.ccdS ? a : b).ccd = false; }
    for (const v of this.list) if (!v.stowed && v.ccd !== v.ccdOn) { v.ccdOn = v.ccd; v.body.enableCcd(v.ccd); }
  }

  handleContacts(eventQueue) {
    eventQueue.drainContactForceEvents((e) => {
      const a = this.byCollider.get(e.collider1()), b = this.byCollider.get(e.collider2());
      const f = e.totalForceMagnitude();
      // (helicopters are in this list too; for a car they are an obstacle like a wall, not another car)
      if (a) a.onImpact(f, b && b.T ? b : undefined);
      if (b) b.onImpact(f, a && a.T ? a : undefined);
    });
    this.impacts();
  }

  update(dt, alpha, camPos) {
    for (const v of this.list) v.update(dt, alpha, camPos);
    this.drawWheels(camPos);
  }

  // the fleet is drawn by core/view.js right before the picture; this is only for the case that it could not start
  drawWheels(camPos) { if (this.fleet && camPos && !(this.game.view && this.game.view.ready) && this.game.state !== 'loading') this.fleet.all(camPos); }

  nearest(pos, maxD = 4, filter) {
    let best = null, bd = maxD;
    for (const v of this.list) {
      if (v.dead || v.stowed || (filter && !filter(v))) continue;
      const d = v.reach(pos);
      if (d < bd) { bd = d; best = v; }
    }
    return best;
  }
}

const FLAT = 0.075; // metres a corner sinks when the air is out of its tyre

export class Vehicle {
  constructor(sys, type, model, x, y, z, yaw, opts) {
    this.sys = sys;
    this.type = type;
    this.T = model.T;
    this.model = model;
    this.group = model.group;
    this.wheels = model.wheels;
    this.isPolice = type === 'police';
    let R = sys.R,
      T = this.T,
      q = new THREE.Quaternion().setFromAxisAngle(UP, yaw),
      bd = R.RigidBodyDesc.dynamic()
        .setTranslation(x, y, z)
        .setRotation({
          x: q.x,
          y: q.y,
          z: q.z,
          w: q.w,
        })
        .setLinearDamping(0)
        .setAngularDamping(0.6)
        .setCanSleep(true)
        .setCcdEnabled(false); // see Vehicles.guard
    this.body = sys.world.createRigidBody(bd);
    // the solid shape follows the drawn car (carhull.js); only without a drawn one (tests in Node) it is a box
    let hull = carHull(type, T, model), hh = T.deck ? (T.deck - T.clear - 0.18) / 2 : (T.H - T.clear) * 0.42 - 0.05,
      cd = hull && R.ColliderDesc.convexHull(hull.low),
      cy = cd ? 0 : T.clear + 0.18 + hh,
      m = T.mass;
    if (!cd) { hull = null; cd = R.ColliderDesc.cuboid(T.W / 2 - 0.04, hh, T.L / 2 - 0.05).setTranslation(0, cy, 0); }
    cd.setFriction(0.45).setRestitution(0.1);
    this.plan = hull ? hull.plan : boxPlan(T); // outline on the ground: what stands inside it is touched
    cd.setMassProperties(
      m,
      {
        x: 0,
        y: T.H * 0.38 - cy,
        z: 0.05,
      },
      {
        x: (m * (T.L * T.L + 0.8)) / 12,
        y: (m * (T.L * T.L + T.W * T.W)) / 12,
        z: (m * (T.W * T.W + 0.8)) / 12,
      },
      {
        x: 0,
        y: 0,
        z: 0,
        w: 1,
      },
    );
    cd.setActiveEvents(R.ActiveEvents.CONTACT_FORCE_EVENTS);
    cd.setContactForceEventThreshold(m * 6);
    const bd3 = hull && R.ColliderDesc.convexHull(hull.belt); // see below
    cd.setCollisionGroups(membership(GROUPS.CAR, GROUPS.STATIC | (bd3 ? 0 : GROUPS.CAR) | GROUPS.PROP | GROUPS.RAGDOLL | GROUPS.DEBRIS));
    this.collider = sys.world.createCollider(cd, this.body);
    let cab = hull && hull.cab && R.ColliderDesc.convexHull(hull.cab);
    if (!cab) cab = (T.deck ? R.ColliderDesc.cylinder(T.cab, T.W / 2 - 0.42) : R.ColliderDesc.cuboid(T.W / 2 - 0.2, 0.18, T.L * 0.2)).setTranslation(0, T.tank ? 2.215 - T.cab : T.deck ? T.H - T.cab - 0.08 : T.H - 0.2, 0); // deck: the turret of a tank turns, so it is round, and as high as its roof is drawn
    cab.setMass(1).setActiveEvents(R.ActiveEvents.CONTACT_FORCE_EVENTS).setContactForceEventThreshold(m * 6)
      .setCollisionGroups(membership(GROUPS.CAR | GROUPS.BUMPER, GROUPS.STATIC | GROUPS.CAR | GROUPS.RAGDOLL | GROUPS.BUMPER));
    this.collider2 = sys.world.createCollider(cab, this.body);
    sys.byCollider.set(this.collider.handle, this);
    sys.byCollider.set(this.collider2.handle, this);
    // The drawn lower body is a wedge: a low car slid under a high one, lifted it and lost no speed. So vehicles meet each other with a belt: the outline
    // of the car as an upright wall, as high for a sports car as for a bus. Belts only meet belts and cabins; the lower body meets everything else.
    this.belt = null;
    if (bd3) {
      const meet = (d) => { const c = sys.world.createCollider(d.setDensity(0).setFriction(0.4).setRestitution(0.1).setActiveEvents(R.ActiveEvents.CONTACT_FORCE_EVENTS).setContactForceEventThreshold(m * 6).setCollisionGroups(membership(GROUPS.BUMPER, GROUPS.BUMPER)), this.body); sys.byCollider.set(c.handle, this); return c; };
      this.belt = meet(bd3);
      if (hull.tall) this.collider.setCollisionGroups(membership(GROUPS.CAR | GROUPS.BUMPER, GROUPS.STATIC | GROUPS.PROP | GROUPS.RAGDOLL | GROUPS.DEBRIS | GROUPS.BUMPER)); // a flying car must not pass through the load of a lorry
    }
    this.prevP = new THREE.Vector3(x, y, z);
    this.prevQ = q.clone();
    this.curP = new THREE.Vector3();
    this.curQ = new THREE.Quaternion();
    this.makeController();
    if (T.tank) this.turret = new Turret(this);
    this.reset(x, y, z, yaw, opts, true);
  }

  reset(x, y, z, yaw, opts = {}, first = false) {
    let R = this.sys.R;
    this.throttle = 0;
    this.brake = 0;
    this.steer = 0;
    this.handbrake = false;
    this.steerS = 0;
    this.horn = false;
    this.health = 1e3;
    this.dead = false;
    this.burnT = 0;
    this.fixTyres(); this.hwShot = 0; this.doors = null; this.army = false; if (this.turret) this.turret.reset();
    this.stowed = false;
    this.driver = null;
    this.ai = null;
    this.siren = false;
    this.speed = 0;
    this.kinSpeed = 0;
    this.kinSteer = 0;
    resetState(this.dyn, this.rest);
    this.hwR = this.hwRv = this.hwPt = this.hwPtv = this.hwPa = 0;
    this.hwPv0 = this.kinYaw = undefined;
    this.kinYawRate = 0;
    this.parked = !!opts.parked;
    this.mission = this.police = false; this.wheelman = null; this.isPolice = this.type === 'police'; this.hwL = 0; this.hwW = this.lastShooter = null; // cars are used again for others: nothing of the last life may stay
    this.slip = 0;
    this.grounded = true;
    this.lastImpact = null;
    this.flipT = 0;
    this.kinematic = !!opts.kinematic;
    this.body.setEnabled(true);
    this.body.setBodyType(this.kinematic ? R.RigidBodyType.KinematicPositionBased : R.RigidBodyType.Dynamic, true);
    let q = _q.setFromAxisAngle(UP, yaw);
    if (
      (this.body.setTranslation(
        {
          x: x,
          y: y,
          z: z,
        },
        true,
      ),
      this.body.setRotation(
        {
          x: q.x,
          y: q.y,
          z: q.z,
          w: q.w,
        },
        true,
      ),
      this.kinematic ||
        (this.body.setLinvel(
          {
            x: 0,
            y: 0,
            z: 0,
          },
          true,
        ),
        this.body.setAngvel(
          {
            x: 0,
            y: 0,
            z: 0,
          },
          true,
        )),
      this.prevP.set(x, y, z),
      this.prevQ.copy(q),
      this.group.position.set(x, y, z),
      this.group.quaternion.copy(q),
      (this.group.visible = true),
      !first && opts.paint && this.model.paint)
    ) {
      this.model.paint.color.set(opts.paint);
      let hsl = this.model.paint.color.getHSL({}),
        k = this.model.paint.color,
        metallic = hsl.s > 0.15 || (k.r + k.g + k.b) / 3 < 0.6;
      this.model.paint.metalness = metallic ? 0.6 : 0;
      this.model.paint.roughness = metallic ? 0.34 : 0.46;
      this.model.paint.clearcoat = 1;
      if (this.model.paint.normalScale) {
        this.model.paint.normalScale.setScalar(metallic ? 0.14 : 0.04);
      }
      hwAge(this.model.paint, this.type, metallic);
    }
    if (this.parked) {
      this.body.sleep();
    }
  }

  stow() {
    this.stowed = true; this.driver = null; this.ai = null; this.siren = false;
    this.group.removeFromParent(); this.body.setEnabled(false);
  }

  makeController() {
    if (this.vc) return;
    const T = this.T;
    const vc = (this.vc = this.sys.world.createVehicleController(this.body));
    vc.indexUpAxis = 1;
    try { vc.indexForwardAxis = 2; } catch (e) { vc.setIndexForwardAxis = 2; }
    this.rest = 0.32;
    const track = T.W / 2 - 0.12, sag = (this.sag = SAG(this.type, T));
    this.wheelDefs = this.wheels.length ? this.wheels.filter((w) => w.of === undefined).map((w) => ({ x: w.x, z: w.z, front: w.front, r: w.r || T.r })) : [[track, T.wb / 2, 1], [-track, T.wb / 2, 1], [track, -T.wb / 2, 0], [-track, -T.wb / 2, 0]].map(([x, z, f]) => ({ x, z, front: !!f, r: T.r }));
    this.wheelDefs.forEach((w, i) => { // Rapier only casts the rays: its own springs and friction are switched off
      vc.addWheel({ x: w.x, y: w.r + this.rest - sag, z: w.z }, { x: 0, y: -1, z: 0 }, { x: -1, y: 0, z: 0 }, this.rest, w.r);
      vc.setWheelMaxSuspensionTravel(i, 0.3);
      for (const f of ['SuspensionStiffness', 'SuspensionCompression', 'SuspensionRelaxation', 'FrictionSlip', 'SideFrictionStiffness']) vc['setWheel' + f](i, 0);
    });
    this.dyn = makeState(this);
  }

  // how far a place on the ground is outside the drawn car (metres; negative: under it)
  gapTo(x, z) { const p = this.group.position, f = this.forward(), l = Math.hypot(f.x, f.z) || 1, dx = x - p.x, dz = z - p.z, fx = f.x / l, fz = f.z / l; return outside(this.plan, dx * fz - dz * fx, dx * fx + dz * fz); }

  // how far somebody has to go to it. Measured from the middle; a lorry or a bus is so long that its driver's door was out of reach that way, so there from its outside
  reach(p) { const d = this.group.position.distanceTo(p) - this.T.W * 0.5; return this.T.L < 6 ? d : Math.min(d, Math.max(0, this.gapTo(p.x, p.z)) + Math.max(0, Math.abs(p.y - this.group.position.y) - 1)); }

  // opens a front door (1: the driver's, left); hold: seconds until it shuts by itself. false: this car has none that open
  door(side, hold = 0, how = 1) { return !this.dead && !this.stowed && !this.turret && (this.doors ||= new Doors(this)).open(side, hold, how); }

  // ---------- tyres ----------
  // flats: one bit per wheel (front left, front right, rear left, rear right). The physics only learns that this wheel is smaller now: the car sinks at
  // that corner and the drawn tyre stands squashed on its rim. What it does to the driving is in carphysics.js.
  puncture(i) {
    const w = this.wheelDefs && this.wheelDefs[i], bit = 1 << i; if (!w || i > 3 || this.T.solid || this.flats & bit) return false;
    this.flats |= bit; this.hwFlat = 1; if (this.vc) this.vc.setWheelRadius(i, w.r - FLAT); if (!this.kinematic && !this.stowed) this.body.wakeUp(); return true;
  }
  fixTyres() { if (this.flats && this.vc) for (let i = 0; i < 4; i++) this.vc.setWheelRadius(i, this.wheelDefs[i].r); this.flats = 0; this.hwFlat = 0; }
  repair() { this.health = 1000; this.burnT = 0; this.hwFz = 0; this.hwShot = 0; this.fixTyres(); if (this.onRepair) this.onRepair(); }

  makeDynamic() {
    if (!this.kinematic) {
      return;
    }
    let R = this.sys.R,
      vel = this.kinVel || {
        x: 0,
        y: 0,
        z: 0,
      };
    this.body.setBodyType(R.RigidBodyType.Dynamic, true);
    this.body.setLinvel(vel, true);
    this.body.setAngvel({ x: 0, y: this.kinYawRate || 0, z: 0 }, true);
    resetState(this.dyn, this.rest, this.kinSpeed || 0, this.kinSteer || 0);
    this.kinematic = false;
    this.lastVel = null;
    if (this.ai) {
      this.ai.crashed = true;
    }
    if (this.sys.game.onTrafficCrash) {
      this.sys.game.onTrafficCrash(this);
    }
  }

  // Gliding traffic is a wall for the physics: whoever hit it was stopped dead and it did not even move. Now that it is a real car, split the push
  // of that step between the two by their weight, as if both had been free all along.
  shareHit(o) {
    const m = this.T.mass, M = o.T.mass, k = m / (m + M), l = o.body.linvel(), a = o.lastVel, x = l.x - a.x, y = l.y - a.y, z = l.z - a.z, w = o.body.angvel(), b = o.lastAng, v = this.kinVel || { x: 0, z: 0 };
    o.body.setLinvel({ x: a.x + x * k, y: a.y + y * k, z: a.z + z * k }, true); o.body.setAngvel({ x: b.x + (w.x - b.x) * k, y: b.y + (w.y - b.y) * k, z: b.z + (w.z - b.z) * k }, true);
    const p = this.body.translation(), q = o.body.translation(), f = this.forward(), T = this.T, dx = q.x - p.x, dz = q.z - p.z, u = clamp(dx * f.x + dz * f.z, -T.L / 2, T.L / 2), s = clamp(dx * f.z - dz * f.x, -T.W / 2, T.W / 2); // where it was hit
    this.body.applyImpulseAtPoint({ x: -x * M * k, y: 0, z: -z * M * k }, { x: p.x + f.x * u + f.z * s, y: p.y + T.H * 0.38, z: p.z + f.z * u - f.x * s }, true);
    this.lastVel = { x: v.x, y: 0, z: v.z }; this.lastAng = { x: 0, y: this.kinYawRate || 0, z: 0 }; const spin = Math.abs(this.body.angvel().y - (this.kinYawRate || 0)); if (spin > 0.35) this.dyn.upset = Math.min(1.5, spin);
  }

  onImpact(f, other) {
    if (this.stowed) return;
    if (this.kinematic && f > this.T.mass * 12 && !(this.ai && other && other === this.ai.pv && !other.driver)) { this.makeDynamic(); if (other && !other.kinematic && other.lastVel) this.shareHit(other); } // (pv: an empty car it shoves aside, see traffic.js)
    if (this.parked && f > 1500) this.parked = false;
    if (other && other.T && other.T.armour && !this.T.armour && this.flatT === undefined && (!this.dead || other.T.tank)) this.crushed(other);
    if (other || !(this.contactT > 0)) this.contactWith = other || null; /* a car that was hit is not forgotten because a wheel touched the kerb in the same moment */ this.contactT = 2;
  }

  // run over by a tank: every push folds more of the car
  crushed(tank) {
    const now = performance.now() / 1000, s = Math.abs(tank.speed); if (s < 1.6 || now < (this.crushT || 0)) return; this.crushT = now + 0.3; this.lastShooter = tank.driver || this.lastShooter; const G = this.sys.game, T = this.T;
    if (G.onCarImpact && !this.dead) G.onCarImpact(this, 9 + s * 0.6, tank, false);
    if (tank.T.tank && !T.heavy && !T.tank && T.mass < 5200 && this.driver !== G.player) return this.flatten(tank);
    this.health -= 130 + s * 24; const p = this.group.worldToLocal(tank.group.position.clone()); this.puncture((p.z > 0 ? 0 : 2) + (p.x > 0 ? 0 : 1));
  }
  // The tracks go over it: no fire, it is pressed flat and lies there like a low ramp that the tank climbs over
  flatten(tank) {
    const R = this.sys.R, T = this.T, G = this.sys.game, p = this.body.translation(), y = this.yaw(), was = this.dead; this.flatT = 0; this.dead = true; this.health = 0; this.siren = false; if (this.kinematic) this.makeDynamic(); if (this.ai) this.ai.crashed = true; for (let i = 0; i < 4; i++) this.puncture(i);
    this.body.setBodyType(R.RigidBodyType.Fixed, true); const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), y), f = G.physics.groundY(p.x, p.z, p.y + 1.2); this.body.setTranslation({ x: p.x, y: Math.abs(f - p.y) < 1 ? f : p.y, z: p.z }, true); this.body.setRotation(q, true);
    const P = [], O = this.plan; for (let i = 0; i < O.length; i += 2) P.push(O[i] * 1.04, 0.02, O[i + 1] * 1.02, O[i] * 0.7, PRESSED * T.H * 0.82, O[i + 1] * 0.6); const hull = R.ColliderDesc.convexHull(new Float32Array(P)); this.collider2.setEnabled(false); if (this.belt) this.belt.setEnabled(false); this.collider.setCollisionGroups(membership(GROUPS.CAR | GROUPS.STATIC, 0xffff)); if (hull) { this.collider.setShape(hull.shape); this.collider.setTranslationWrtParent({ x: 0, y: 0, z: 0 }); }
    if (HWX.chase && HWX.chase.crumple) HWX.chase.crumple(this); G.audio.play('crunch', { pos: this.group.position, vol: 1 }); if (tank.driver && !was) G.police.crime('explosion', this.group.position.clone());
  }

  snapshot() {
    if (this.stowed) return; this.lived = true; // (a body switched off before its first physics step can break when it is used again: such a car is not kept)
    const p = this.body.translation(), r = this.body.rotation();
    this.prevP.set(p.x, p.y, p.z); this.prevQ.set(r.x, r.y, r.z, r.w);
    if (!this.kinematic) { const l = this.body.linvel(); if (!this.lastVel) this.lastVel = { x: 0, y: 0, z: 0 }; this.lastVel.x = l.x; this.lastVel.y = l.y; this.lastVel.z = l.z; const w = this.body.angvel(), a = (this.lastAng ||= { x: 0, y: 0, z: 0 }); a.x = w.x; a.y = w.y; a.z = w.z; }
  }

  physicsStep(dt) {
    if (this.stowed || this.kinematic || !this.vc) return;
    if (this.body.isSleeping()) { // cars at rest cost nothing until somebody drives or hits them
      if (Math.abs(this.throttle) < 0.02 && !(this.driver && this.steer)) { this.dyn.len0.set(this.dyn.len); this.speed = this.slip = 0; return; }
      this.body.wakeUp();
    }
    this.body.resetForces(false);
    this.body.resetTorques(false);
    stepCar(this, dt);
    if (this.flipT > 0 || this.dyn.air > 0 || !this.grounded || Math.abs(this.speed) < 2) {
      const up = this.worldDir(0, 1, 0).y;
      if (up < 0.25 && Math.abs(this.speed) < 2 && (this.driver || (this.police && !this.dead))) {
        this.flipT += dt;
        if (this.flipT > 2.5) this.unflip();
      } else this.flipT = 0;
    }
  }

  unflip() {
    let p = this.body.translation(),
      r = this.body.rotation();
    _q.set(r.x, r.y, r.z, r.w);
    _e.setFromQuaternion(_q, 'YXZ');
    let q = new THREE.Quaternion().setFromAxisAngle(UP, _e.y),
      T = this.T,
      f = (T.H - T.clear) * 0.42 - 0.05,
      U = this.worldDir(0, 1, 0),
      X = Math.abs(this.worldDir(1, 0, 0).y),
      Z = Math.abs(this.worldDir(0, 0, 1).y),
      d = Math.min(
        U.y * (T.clear + 0.18 + f) - X * (T.W / 2 - 0.04) - Math.abs(U.y) * f - Z * (T.L / 2 - 0.05),
        U.y * (T.H - 0.2) - X * (T.W / 2 - 0.2) - Math.abs(U.y) * 0.18 - Z * T.L * 0.2,
      );
    this.body.setTranslation(
      {
        x: p.x,
        y: p.y + clamp(d + T.clear + 0.5, -1.5, 1.5),
        z: p.z,
      },
      true,
    );
    this.body.setRotation(
      {
        x: q.x,
        y: q.y,
        z: q.z,
        w: q.w,
      },
      true,
    );
    this.body.setLinvel(
      {
        x: 0,
        y: 0,
        z: 0,
      },
      true,
    );
    this.body.setAngvel(
      {
        x: 0,
        y: 0,
        z: 0,
      },
      true,
    );
    this.flipT = 0;
  }

  worldPoint(x, y, z) { const p = this.body.translation(), r = this.body.rotation(); _q.set(r.x, r.y, r.z, r.w); _v.set(x, y, z).applyQuaternion(_q); return { x: p.x + _v.x, y: p.y + _v.y, z: p.z + _v.z }; }
  worldDir(x, y, z) { const r = this.body.rotation(); _q.set(r.x, r.y, r.z, r.w); return new THREE.Vector3(x, y, z).applyQuaternion(_q); }
  forward() { return this.worldDir(0, 0, 1); }
  yaw() { const f = this.forward(); return Math.atan2(f.x, f.z); }
  velocity() { if (this.kinematic) return this.kinVel ? new THREE.Vector3(this.kinVel.x, 0, this.kinVel.z) : new THREE.Vector3(); const l = this.body.linvel(); return new THREE.Vector3(l.x, l.y, l.z); }
  get pos() { return this.group.position; }

  setKinematicPose(x, y, z, yaw, dt, pitch = 0) { // pitch: nose up, on a sloping road
    const q = _q.setFromAxisAngle(UP, yaw); if (pitch) q.multiply(_qp.set(-Math.sin(pitch / 2), 0, 0, Math.cos(pitch / 2)));
    const p = this.body.translation();
    // the speed it is driven at. A step to another place (traffic makes room, a car is used again somewhere else) is no speed: whoever got in just then was shot away at 170 m/s
    const vx = (x - p.x) / Math.max(dt, 1e-3), vz = (z - p.z) / Math.max(dt, 1e-3), o = this.kinVel;
    if (Math.hypot(vx, vz) > 75 || (o && !this.kinOdd && Math.hypot(vx - o.x, vz - o.z) > 9)) { this.kinOdd = true; this.kinVel ||= { x: 0, y: 0, z: 0 }; } else { this.kinOdd = false; this.kinVel = { x: vx, y: 0, z: vz }; }
    this.kinYawRate = angWrap(yaw - (this.kinYaw ?? yaw)) / Math.max(dt, 1e-3); this.kinYaw = yaw;
    this.body.setNextKinematicTranslation({ x, y, z });
    this.body.setNextKinematicRotation({ x: q.x, y: q.y, z: q.z, w: q.w });
    this.kinSpeed = Math.hypot(this.kinVel.x, this.kinVel.z);
  }

  update(dt, alpha = 1, camPos) {
    if (this.stowed) {
      return;
    }
    let p2 = this.body.translation(),
      r2 = this.body.rotation();
    this.curP.set(p2.x, p2.y, p2.z);
    this.curQ.set(r2.x, r2.y, r2.z, r2.w);
    this.group.position.lerpVectors(this.prevP, this.curP, alpha);
    this.group.quaternion.slerpQuaternions(this.prevQ, this.curQ, alpha);
    if (this.flatT !== undefined && this.flatT < 0.4) { this.flatT = Math.min(0.4, this.flatT + dt); const k = this.flatT / 0.4; this.group.scale.set(1 + 0.06 * k, 1 - (1 - PRESSED) * k * k * (3 - 2 * k), 1 + 0.03 * k); }
    let T2 = this.T; if (this.turret) this.turret.update(dt);
    if (!camPos || this.group.position.distanceToSquared(camPos) < 25600) {
      let vel = this.kinematic ? this.kinSpeed || 0 : this.speed,
        sag = this.sag;
      let Y = !this.kinematic // cars with full physics really lean on their springs; only gliding traffic needs a drawn lean
            ? 0
            : (angWrap(2 * Math.atan2(this.curQ.y, this.curQ.w) - 2 * Math.atan2(this.prevQ.y, this.prevQ.w)) / this.sys.world.timestep) *
              vel *
              (T2.fast ? 0.0026 : T2.H > 1.7 ? 0.006 : 0.0042),
        h = Math.min(dt, 0.05),
        W = (T2.fast ? 0.24 : T2.belt > 1 ? 0.4 : T2.L < 4.2 ? 0.3 : 0.48) / Math.max(dt, 0.004),
        D = Math.min(dt, 0.1);
      this.hwRv = (this.hwRv || 0) + (90 * (clamp(Y, -0.07, 0.07) - (this.hwR || 0)) - 13 * (this.hwRv || 0)) * h;
      this.hwR = (this.hwR || 0) + this.hwRv * h;
      if (this.hwR) {
        this.group.quaternion.multiply(_q.setFromAxisAngle(_v.set(0, 0, 1), this.hwR));
      }
      {
        let v = this.kinematic ? this.kinSpeed || 0 : this.speed || 0,
          A = dt > 1e-4 && this.hwPv0 !== undefined && Math.abs(v - this.hwPv0) < 6 ? clamp((v - this.hwPv0) / dt, -14, 14) : 0;
        this.hwPv0 = v;
        this.hwPa = (this.hwPa || 0) + (A - (this.hwPa || 0)) * Math.min(1, dt * 8);
        let T = !this.kinematic ? 0 : clamp(-this.hwPa * 0.004, -0.035, 0.035);
        this.hwPtv = (this.hwPtv || 0) + (70 * (T - (this.hwPt || 0)) - 11 * (this.hwPtv || 0)) * h;
        this.hwPt = clamp((this.hwPt || 0) + this.hwPtv * h, -0.05, 0.05);
        if (this.hwPt) {
          this.group.quaternion.multiply(_q.setFromAxisAngle(_v.set(1, 0, 0), this.hwPt));
        }
      }
      if (this.flats && this.kinematic) { // gliding traffic has no springs: lean towards the flat corner by hand
        let y = 0, r = 0, p = 0; for (let i = 0; i < 4; i++) if (this.flats & (1 << i)) { const w = this.wheelDefs[i]; y -= FLAT / 4; r -= (Math.sign(w.x) * FLAT) / (4 * Math.abs(w.x)); p += (Math.sign(w.z) * FLAT) / (4 * Math.abs(w.z)); }
        this.group.position.y += y; this.group.quaternion.multiply(_q.setFromAxisAngle(_v.set(0, 0, 1), r)).multiply(_q.setFromAxisAngle(_v.set(1, 0, 0), p));
      }
      const S = this.dyn;
      this.wheels.forEach((w, n) => {
        const i = w.of ?? n;
        if (!this.kinematic) { // wheel height and steering are blended between two physics steps exactly like the body, or they would tremble against the road
          const len = S.len0[i] + (S.len[i] - S.len0[i]) * alpha;
          w.spinA = (w.spinA || 0) + clamp(S.spin[i] / (w.r || T2.r), -W, W) * D;
          w.spin.rotation.x = w.spinA;
          w.pivot.rotation.y = w.front ? S.steer0 + (S.steer - S.steer0) * alpha : 0;
          w.pivot.position.y = (w.r || T2.r) + Math.min(this.rest - len - sag - w.x * this.hwR + w.z * (this.hwPt || 0), 0.09);
        } else {
          w.spinA = (w.spinA || 0) + clamp(vel / (w.r || T2.r), -W, W) * D;
          w.spin.rotation.x = w.spinA;
          w.pivot.rotation.y = (w.front && this.kinSteer) || 0;
          w.pivot.position.y = (w.r || T2.r) - w.x * this.hwR + w.z * (this.hwPt || 0);
        }
      });
    }
    if (this.doors && this.doors.on) this.doors.update(dt);
    let L2 = this.model.lights;
    if (L2) {
      let sky = this.sys.game.sky,
        dark = sky.night > 0.3 || sky.lum < 0.25,
        occupied = this.driver || this.wheelman || (this.ai && !this.ai.crashed); // (wheelman: somebody of a street event at the wheel, features/events)
      L2.head.emissiveIntensity =
        this.dead || this.health < 300
          ? 0
          : this.health < 450 && Math.sin(performance.now() * 0.023) * Math.sin(performance.now() * 0.0071) > 0.4
            ? 0.05
            : dark && occupied
              ? 7
              : 0.25;
      if (this.driver && this.driver === this.sys.game.player) {
        let D = this.sys.game.world.props.hlD,
          k = (L2.head.emissiveIntensity - 0.25) / 6.75,
          q = this.group.quaternion;
        if (D && k > 0 && this.sys.game.engine.qualityName !== 'low' && new THREE.Vector3(0, 1, 0).applyQuaternion(q).y > 0.8) {
          let f = new THREE.Vector3(0, 0, 1).applyQuaternion(q);
          f.y = 0;
          f.normalize();
          let p = this.group.position,
            h = this.T.L / 2 + 9.6;
          D.position.set(p.x + f.x * h, p.y + 0.03, p.z + f.z * h);
          D.rotation.set(0, Math.atan2(f.x, f.z), 0);
          D.material.uniforms.uI.value = k * Math.min(1, 0.3 + sky.night);
          D.userData.t = performance.now();
          D.visible = true;
        }
      }
      let braking =
        (this.throttle < -0.05 && this.speed > 0.5) ||
        (this.throttle > 0.05 && this.speed < -0.5) ||
        this.brake > 0.1 ||
        this.handbrake ||
        (this.ai && this.ai.braking);
      L2.tail.emissiveIntensity = this.dead ? 0 : braking ? 8 : dark && occupied ? 3.6 : 0.3;
    }
    if (this.model.bar) {
      let t2 = performance.now() / 1e3,
        on = this.siren,
        ph = Math.sin(t2 * 17) > 0;
      this.model.bar.userData.red.emissiveIntensity = on && ph ? 14 : 0.1;
      this.model.bar.userData.blue.emissiveIntensity = on && !ph ? 14 : 0.1;
    }
    if (this.dead) {
      this.deadT = (this.deadT || 0) + dt;
    }
    if (!this.dead && this.health < 100) {
      this.burnT += dt;
      if (this.health <= 0 || (this.health < 100 && this.burnT > (this.hwShot && this.driver !== this.sys.game.player ? 5 : 12))) {
        this.explode();
      }
    }
  }

  explode() {
    if (!this.dead) {
      this.dead = true;
      this.health = 0;
      if (this.kinematic) {
        this.makeDynamic();
      }
      this.body.wakeUp();
      this.body.applyImpulse(
        {
          x: (Math.random() - 0.5) * 2500,
          y: this.T.mass * 6.5,
          z: (Math.random() - 0.5) * 2500,
        },
        true,
      );
      this.body.applyTorqueImpulse(
        {
          x: (Math.random() - 0.5) * 3500,
          y: (Math.random() - 0.5) * 1500,
          z: (Math.random() - 0.5) * 3500,
        },
        true,
      );
      if (this.model.paint) {
        this.model.paint.color.setRGB(0.035, 0.03, 0.028);
        this.model.paint.metalness = 0.15;
        this.model.paint.roughness = 0.95;
        this.model.paint.clearcoat = 0;
        this.model.paint.normalScale.setScalar(0);
        this.model.paint.userData.hwB = 1;
      }
      if (this.ai) {
        this.ai.crashed = true;
      }
      this.siren = false;
      if (this.sys.game.onExplosion) {
        this.sys.game.onExplosion(this.group.position.clone().add(new THREE.Vector3(0, 0.8, 0)), 1, this);
      }
    }
  }

  seatLocal() { return new THREE.Vector3(0.38, this.T.clear + 0.22, this.model.seatZ ?? -0.1); }
  doorWorld(side = 1) { return this.group.localToWorld(new THREE.Vector3(side * (this.T.W / 2 + 0.6), 0, (this.model.seatZ ?? 0) + 0.15)); }
  gripPoints() {
    let sp = this.model.steerPos,
      st = (this.steerS || this.kinSteer || 0) * 1.8,
      r2 = 0.18,
      a1 = Math.PI * 0.8 + st,
      a2 = Math.PI * 0.2 + st,
      l = new THREE.Vector3(sp.x + Math.cos(a1) * r2, sp.y + Math.sin(a1) * r2 * 0.94, sp.z - 0.04 + Math.sin(a1) * r2 * 0.34),
      rr = new THREE.Vector3(sp.x + Math.cos(a2) * r2, sp.y + Math.sin(a2) * r2 * 0.94, sp.z - 0.04 + Math.sin(a2) * r2 * 0.34);
    return {
      F: this.group.localToWorld(new THREE.Vector3(0, this.model.floorY ?? this.T.clear + 0.205, 0)),
      L: this.group.localToWorld(rr),
      R: this.group.localToWorld(l),
      elbowL: this.group.localToWorld(new THREE.Vector3(sp.x + 0.45, sp.y - 0.35, sp.z - 0.45)),
      elbowR: this.group.localToWorld(new THREE.Vector3(sp.x - 0.45, sp.y - 0.35, sp.z - 0.45)),
    };
  }

  dispose() {
    this.group.removeFromParent();
    if (this.vc) {
      this.sys.world.removeVehicleController(this.vc);
    }
    this.sys.byCollider.delete(this.collider.handle);
    this.sys.byCollider.delete(this.collider2.handle); if (this.belt) this.sys.byCollider.delete(this.belt.handle);
    this.sys.world.removeRigidBody(this.body);
    let W = this.sys.game.world;
    if (this.model.paint) {
      W.releaseMaterial(this.model.paint);
    }
    if (this.model.lights) {
      W.releaseMaterial(this.model.lights.head);
      W.releaseMaterial(this.model.lights.tail);
    }
    if (this.model.bar && this.model.bar.userData && this.model.bar.userData.red) {
      W.releaseMaterial(this.model.bar.userData.red);
      W.releaseMaterial(this.model.bar.userData.blue);
    }
  }
}
