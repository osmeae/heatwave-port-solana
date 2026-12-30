import * as THREE from 'three';
import { MAP } from '../world/citygen.js';
import { beachHeight } from '../world/citymesh.js';
import { clamp, lerp, damp, angWrap, angDamp, rng, smooth } from '../core/utils.js';
import { HWX } from '../core/hooks.js';
import { hwPh } from '../core/vendor-hooks.js';
import { Character } from '../entities/characters.js';
import { Runner } from './runner.js';
import { fit, gait, gesture } from './gaits.js';

// People on the streets: real scanned avatars walking the sidewalk loops around every block, crossing at the
// crosswalks with the lights, strolling the promenade and the beach, standing around chatting on the phone.
// They react: dodge speeding cars, scatter from gunfire, get knocked flying by cars (ragdoll physics).
const CIVS_M = ['Male_Adult_01', 'Male_Adult_02', 'Male_Adult_06', 'Male_Adult_08', 'Male_Adult_09', 'Male_Adult_10', 'Male_Adult_11', 'Male_Adult_14', 'Male_Adult_16', 'Male_Adult_20', 'Sports_Male_01', 'Sports_Male_04', 'Business_Male_06', 'Delivery_Male_01', 'Construction_Male_02'];
const CIVS_F = ['Female_Adult_01', 'Female_Adult_02', 'Female_Adult_03', 'Female_Adult_05', 'Female_Adult_08', 'Female_Adult_13', 'Female_Adult_17', 'Female_Party_01', 'Female_Party_02', 'Sports_Female_01', 'Sports_Female_02', 'Business_Female_01'];
const BEACH = ['Sports_Female_01', 'Sports_Male_04', 'Sports_Male_01', 'Female_Party_01', 'Female_Adult_02', 'Male_Adult_14', 'Female_Party_02', 'Male_Adult_01', 'Sports_Female_02'];
const _v = new THREE.Vector3(), _w = new THREE.Vector3(), AIM = { x: 0, z: 0 };

const TALKS = ['_gestic_talk_neutral_04', '_gestic_talk_neutral_05', '_gestic_talk_relaxed_01', '_gestic_talk_excited_01', '_gestic_talk_excited_02'], LISTENS = ['_gestic_listen_neutral_01', '_gestic_listen_accept_01', '_gestic_listen_relaxed_01', '_gestic_laugh_low', '_idle_neutral_01'];
const ALONE = ['_cell_phone_talk_01', '_cell_phone_textmessage', '_cell_phone_textmessage', '_idle_look_around_01', '_idle_waiting_02', '_idle_touch_face_01'], pickOf = (L, r) => L[Math.floor(r() * L.length)];

// Everything that is written onto a person at some time or other. All of it exists from the start and in one order: objects that get their fields in different orders
// are different kinds of things to the engine, and whatever loops over all people runs half as fast
const LATER = 'ring line seg hw brain cross crossY acc idleT lookP lookU fleeT fleeFrom dodgeT aside waitT hopT hopL hopV _li _gt _gp _lk _sf _bt keep known hwL hwEv hwSide hwCall noCall onRemove onHurt onDeath robbed eye eyeT gaze hv ht haste bolt dash home way chat says turnT led drT waT oGo gyT gyV gyX gyZ bumps bumpT buT starT gunT armT aimed fast fr metT phoneT chatty umb rainD shoved low hwDog seenCar shy drunk gl glP want0 goal runT _sv away kn'.split(' ');

export class Ped {
  constructor(sys, c, role = 'civ') {
    this.sys = sys; this.c = c; this.role = role; this.isPed = true;
    this.pos = c.root.position; this.heading = 0; this.health = 100; this.alive = true; this.state = 'walk';
    this.speed = 0; this.want = 1.3; this.t = 0; this.onRoad = false; this.lod = 0; this.skip = 0; this.fear = 0;
    this.y = 0.15; this.downT = 0; this.deadT = 0; this.attacker = null;
    for (const k of LATER) this[k] = undefined;
    this.act = null; // what he does right now because something happened (features/acts.js): { k, tick(p, dt) -> goes on?, end(p) }
    const r = Math.random; this.ch = { nerve: r(), curious: r(), hurry: r(), talk: r(), k: 0.88 + r() * 0.26 }; // his character: nobody reacts like his neighbour
  }
  get dead() { return !this.alive; }

  setPose() { this.c.root.position.copy(this.pos); this.c.root.rotation.y = this.heading; this.c.heading = this.heading; }

  // walk toward a point; returns remaining distance
  steer(dt, tx, tz, speed, turn = 7) {
    const dx = tx - this.pos.x, dz = tz - this.pos.z, d = Math.hypot(dx, dz);
    if (d > 0.05) {
      const prev = this.heading;
      this.heading = angDamp(this.heading, Math.atan2(dx, dz), turn, dt);
      this.c.turnRate = angWrap(this.heading - prev) / Math.max(dt, 1e-3);
      const facing = Math.cos(angWrap(Math.atan2(dx, dz) - this.heading));
      this.speed = damp(this.speed, speed * clamp(facing, 0.25, 1), 5, dt);
      const step = Math.min(this.speed * dt, d);
      this.pos.x += Math.sin(this.heading) * step; this.pos.z += Math.cos(this.heading) * step;
    } else this.speed = damp(this.speed, 0, 8, dt);
    return d;
  }

  damage(amount, from, dir, point) {
    if (!this.alive) { if (this.c.ragdoll && dir) this.c.ragdoll.impulse(dir.clone().multiplyScalar(40)); return; }
    let a = amount;
    if (point) { const head = this.c.bones.head.getWorldPosition(_w); if (point.y > head.y - 0.12 && point.distanceTo(head) < 0.3) a *= 3; }
    this.health -= a;
    this.attacker = from;
    if (this.health <= 0) this.die(dir ? dir.clone().multiplyScalar(Math.min(70, a * 1.5)).add(new THREE.Vector3(0, 10, 0)) : null, from);
    else { this.sys.panic(this.pos, from, point ? 30 : 9); this.flee(from ? from.renderPos || from.pos : this.pos); if (this.onHurt) this.onHurt(from); }
  }

  die(impulse, from, vel) {
    if (!this.alive) return;
    this.alive = false; this.health = 0; this.state = 'dead'; this.onRoad = false; this.deadT = 0;
    this.c.root.updateMatrixWorld(true);
    this.c.startRagdoll(this.sys.g.physics, vel || new THREE.Vector3(Math.sin(this.heading) * this.speed, 0, Math.cos(this.heading) * this.speed), impulse);
    this.sys.g.audio.play(this.c.g === 'f' ? 'scream_f' : 'scream_m', { pos: this.pos, vol: 0.5 });
    if (this.onDeath) this.onDeath(from);
    this.sys.onPedKilled(this, from);
  }

  knockDown(vel, impulse) {
    if (!this.alive || this.state === 'down') return;
    this.state = 'down'; this.downT = 0; this.onRoad = false;
    this.c.root.updateMatrixWorld(true);
    this.c.startRagdoll(this.sys.g.physics, vel, impulse);
  }

  flee(from, time = 10 + Math.random() * 8) {
    if (!this.alive || this.state === 'down' || this.role !== 'civ') return;
    if (this.act) { const A = this.act; this.act = null; if (A.end) A.end(this, A); }
    const X = this.state === 'cross' && this.cross; if (X && Math.hypot(X.tx - this.pos.x, X.tz - this.pos.z) < Math.hypot(X.sx - this.pos.x, X.sz - this.pos.z)) this.ring = { b: X.toB, o: this.ring.o, ci: X.toCi, dir: 1 }; // more than half across: on to the other side
    this.state = 'flee'; this.fleeT = time; this.fleeFrom = from.clone ? from.clone() : new THREE.Vector3(from.x, 0, from.z); this.home = null; this.onRoad = false; this.bolt = null; this.dash = this.ring && this.ch.nerve > 0.35 && Math.random() < 0.55;
    this.c.stopGesture(0.2);
    // run along the sidewalk loop in the direction that leads away
    if (this.ring) {
      const nx = this.ringCorner(this.ring.ci), dx = nx.x - this.pos.x, dz = nx.z - this.pos.z;
      const ax = this.pos.x - this.fleeFrom.x, az = this.pos.z - this.fleeFrom.z;
      if (dx * ax + dz * az < 0) { const d = this.ring.dir; this.ring.ci = (this.ring.ci - d + 4) % 4; this.ring.dir = -d; }
    }
    if (this.line) this.line.dir = Math.sign(this.pos.z - this.fleeFrom.z) || 1;
  }

  ringCorner(ci) {
    const b = this.ring.b, o = this.ring.o;
    return ci === 0 ? { x: b.x0 + o, z: b.z0 + o } : ci === 1 ? { x: b.x1 - o, z: b.z0 + o } : ci === 2 ? { x: b.x1 - o, z: b.z1 - o } : { x: b.x0 + o, z: b.z1 - o };
  }

  update(dt) {
    let sys = this.sys,
      c = this.c;
    if (((this.t += dt), this.state === 'dead')) {
      this.deadT += dt;
      c.update(dt);
      if (c.ragdoll && c.ragdoll.settled && !c.ragdoll.frozen) {
        c.ragdoll.freeze();
      }
      return;
    }
    if (this.state === 'down') {
      if (((this.downT += dt), c.update(dt), c.ragdoll && (c.ragdoll.settled || this.downT > 6) && this.downT > 1.5)) {
        let p = c.ragdoll.pelvisPos(new THREE.Vector3()),
          gy = p.x > MAP.beachX0 ? beachHeight(p.x, p.z) : sys.g.physics.groundY(p.x, p.z, p.y + 0.5); // (from his hips down: under a balcony the roof was taken for the ground)
        c.endRagdoll(gy);
        this.heading = c.heading;
        this.pos.set(p.x, gy, p.z);
        this.y = gy;
        this.state = 'walk';
        const car = this.robbed;
        this.robbed = null;
        if (this.role === 'civ' && !car) {
          this.flee(this.attacker && this.attacker.renderPos ? this.attacker.renderPos : this.pos.clone().add(new THREE.Vector3(1, 0, 0)), 12);
        }
        this.reattach();
        if (car) HWX.acts.start(this, 'owner', { v: car }); // you threw him out of it
      }
      return;
    }
    const ox = this.pos.x, oz = this.pos.z;
    if (this.chat) { if (this.state !== 'idle' || this.brain) this.chat = this.says = false; else if (!this.act && (this.turnT -= dt) <= 0) sys.turnTalk(this); }
    if (this.brain) {
      this.brain(dt);
    } else {
      sys.civBrain(this, dt);
    }
    const j = this.aside;
    if (j) {
      // jumping out of the way of a car
      const m = Math.min(dt, j.t);
      this.pos.x += j.x * m;
      this.pos.z += j.z * m;
      if ((j.t -= dt) <= 0) this.aside = null;
    }
    this.y = damp(this.y, sys.groundAt(this), 14, dt);
    if (this.hopT > 0 && this.role !== 'cop') this.hopT -= dt; // (here and not where he runs: whoever thinks of something else in the middle of a jump comes down all the same)
    const up = this.hopT > 0 ? Math.sin(Math.min(1, this.hopT / (this.hopL || 0.62)) * Math.PI) : 0;
    this.pos.y = this.y + up * 0.95;
    if (up || c.airborne) {
      // over a wall or a bench: the legs tuck up, instead of running on in the air
      const on = up > 0.1;
      if (on && !c.airborne) c.jumpLeg = c.phase > 0.5 ? 1 : 0;
      c.airborne = on ? 1 : 0;
      c.air = on ? damp(c.air, 1, 14, dt) : 0;
      c.rise = on ? this.hopT / (this.hopL || 0.62) * 2 - 1 : 0;
      if (!on) c.dip = 0.55;
    }
    let hit = sys.touched(this.pos) ? sys.g.vehicleHitting(this.pos, 0.25, null) : null;
    if (hit) {
      let sp = hit.rel.length(),
        vel = hit.rel
          .clone()
          .multiplyScalar(0.9)
          .add(new THREE.Vector3(0, Math.min(sp * 0.3, 4.5), 0));
      sys.g.audio.play('bodyhit', {
        pos: this.pos,
        vol: Math.min(1, sp / 14),
      });
      this.attacker = hit.v.driver || null;
      if (sp > 9) {
        this.die(null, hit.v.driver, vel);
      } else {
        this.health -= sp * 6;
        if (this.health <= 0) {
          this.die(null, hit.v.driver, vel);
        } else {
          this.knockDown(vel);
        }
      }
      if (hit.v.driver === sys.g.player) {
        sys.g.police.crime(this.alive ? 'hitped' : 'killped', this.pos, this);
      }
    } else {
      this.hwSep(dt);
      if (this.role === 'cop') { if (sys.g.police.officers) sys.g.police.officers.stay(this, ox, oz); }
      else if (this.loose()) sys.runner.hold(this, ox, oz);
      this.setPose();
      c.speed = this.speed;
      (() => {
        let P = this.sys.g.player,
          Q = P && P.renderPos,
          v = P && P.state === 'car',
          d = Q ? Math.hypot(Q.x - this.pos.x, Q.z - this.pos.z) : 99;
        this._li ??= Math.random() < 0.55;
        this._gt = d < (v ? 11 : 7) ? (this._gt || 0) + dt : 0;
        if (this.eyeT > this.t && this.eye) { c.look = this.eye; return; } // somebody or something else has caught his eye
        c.look =
          this._li && this.state !== 'flee' && d > 0.7 && d < (v ? 11 : 7) && this._gt % (this._gp || (this._gp = 7 + Math.random() * 6)) < 2.4
            ? (this._lk || (this._lk = new THREE.Vector3())).set(Q.x, Q.y + (v ? 1.1 : 1.55), Q.z)
            : null;
      })();
      c.update(dt);
      let G = this.role === 'cop' && this.sys.g.weapons.guns.get(this);
      if (G && G.visible) {
        this.sys.g.weapons.placeGun(this, c, c.aim, true);
      }
    }
  }

  // away from the strip of pavement where nothing stands in the way: here he has to look out for walls
  loose() { return this.state !== 'cross' && (this.ring ? !!this.brain || !this.sys.runner.on(this) : !!this.brain || !!this.act || this.state === 'flee' || !!this.aside); }

  hwSep(e) {
    let P = this.sys.g.player,
      Q = P && P.state === 'foot' && P.renderPos,
      x0 = this.pos.x,
      z0 = this.pos.z,
      R = this.ring,
      b = R && R.b,
      f = (X, Z) => Math.min(X - b.x0, b.x1 - X, Z - b.z0, b.z1 - Z),
      c = Math.cos(this.heading),
      s = -Math.sin(this.heading);
    if (Q) {
      let x = x0 - Q.x,
        z = z0 - Q.z,
        d = Math.hypot(x, z);
      if (d < 0.62 && d > 1e-4 && Math.abs(Q.y - this.pos.y) < 1.2) {
        let k = 0.62 - d,
          w = (x * c + z * s < 0 ? -0.5 : 0.5) * (this.t < this._sf ? -1 : 1);
        this.pos.x += (x / d + w * c) * k;
        this.pos.z += (z / d + w * s) * k;
        if (HWX.notice && this.role === 'civ' && !this.act && !this.brain && this.state !== 'flee') HWX.notice.bump(this, Math.min(1, (P.realSpeed || 0) / 6));
        else if (!HWX.notice && this.role === 'civ' && this.state === 'walk' && !(this.t < this._bt)) {
          this._bt = this.t + 2.5;
          this.state = 'idle';
          this.idleT = 0.9 + Math.random() * 0.6;
          this.lookP = Q.clone();
          this.lookU = this.t + this.idleT;
        }
      }
    }
    for (let o of this.sys.list) {
      if (o === this || !o.alive || o.state === 'down') {
        continue;
      }
      let x = this.pos.x - o.pos.x,
        z = this.pos.z - o.pos.z,
        d = x * x + z * z;
      if (d < 0.36 && d > 1e-6) {
        d = Math.sqrt(d);
        let m = Math.min((0.6 - d) * 0.5, e * 0.9);
        this.pos.x += (x / d + 0.5 * c) * m;
        this.pos.z += (z / d + 0.5 * s) * m;
      }
    }
    if (b && !this.onRoad && this.state !== 'cross') {
      let m0 = f(x0, z0),
        m1 = f(this.pos.x, this.pos.z);
      if ((m1 < 1.85 && m1 < m0) || (m1 > 2.9 && m1 > m0)) {
        this._sf = this.t + 1.5;
        if (Math.min(this.pos.x - b.x0, b.x1 - this.pos.x) < Math.min(this.pos.z - b.z0, b.z1 - this.pos.z)) {
          this.pos.x = x0;
        } else {
          this.pos.z = z0;
        }
      }
    }
  }

  reattach() {
    // after getting up, find the nearest sidewalk loop to carry on
    this.sys.assignNearestRing(this);
  }
}

export class Peds {
  constructor(game) { this.g = game; this.list = []; this.soon = []; this.r = rng(321); this.spawning = 0; this.free = []; this.blocksIJ = new Map(); this.runner = new Runner(game); this.mov = []; this.movP = []; }

  async init(status) {
    let g = this.g,
      city = g.city;
    for (let b of city.blocks) {
      b.i = parseInt(b.roads.w.id.slice(1));
      b.j = parseInt(b.roads.n.id.slice(1));
      this.blocksIJ.set(b.i + ',' + b.j, b);
    }
    this.nodeAt = new Map();
    for (let n of g.traffic.nodes) {
      this.nodeAt.set(n.x + ',' + n.z, n);
    }
    let q = g.engine.q,
      nVar = q.peds >= 40 ? 99 : q.peds >= 30 ? 14 : 8;
    if (q.hwPh) {
      this.civM = ['Business_Male_06', 'Sports_Male_01', 'Male_Adult_16', 'Male_Adult_20'];
      this.civF = ['Sports_Female_01', 'Business_Female_01', 'Sports_Female_02', 'Female_Adult_17'];
    } else {
      this.civM = CIVS_M.slice(0, Math.ceil(nVar * 0.55));
      this.civF = CIVS_F.slice(0, Math.ceil(nVar * 0.45));
    }
    // A few people now; the rest of the cast joins while the title screen is up (join() below, called by core/stream.js)
    this.late = [];
    if (g.firstCast) {
      const pick = L => {
        const now = [...L.filter(n => g.firstCast.includes(n)), ...L.filter(n => !g.firstCast.includes(n))].slice(0, q.hwPh ? 2 : 4);
        this.late.push(...L.filter(n => !now.includes(n)));
        return now;
      };
      this.civM = pick(this.civM);
      this.civF = pick(this.civF);
    }
    if (g.lib.hold) for (const n of [...this.civM, ...this.civF]) g.lib.hold.first.add(n); // needed right now, so not held back
    let names = new Set([...this.civM, ...this.civF]),
      i = 0;
    for (let n of names) {
      try {
        await g.lib.template(n);
      } catch (x) {
        console.warn('[game] ' + x.message);
        this.civM = this.civM.filter(e => e !== n);
        this.civF = this.civF.filter(e => e !== n);
      }
      i++;
      if (status) {
        status('Waking up the locals… ' + i + '/' + names.size);
      }
    }
  }

  // a person whose model has arrived can now be met on the streets
  join(n) {
    const L = CIVS_F.includes(n) ? this.civF : this.civM;
    if (!L.includes(n)) L.push(n);
  }

  groundY(x, z) {
    if (x > MAP.beachX0) return beachHeight(x, z);
    return this.g.physics.groundY(x, z, 3);
  }
  // sidewalks are 15 cm up, roads at 0, beach follows the sand
  groundAt(p) {
    if (p.line && p.line.beach) return beachHeight(p.pos.x, p.pos.z);
    if (p.role !== 'cop' && (p.brain || p.act || p.bolt || p.home) && (p.ring || !p.line) && p.pos.x > MAP.x0) return this.footY(p); // anywhere in the town: across the road, in a garden, on a square
    if (p.ring && !p.brain && p.role === 'civ') return this.kerbY(p.pos.x, p.pos.z, p.ring.b, p.cross); // up on the block he belongs to, down on the road next to it
    if (p.state === 'cross' || p.onRoad) return p.crossY !== undefined ? p.crossY : 0;
    if (p.role === 'cop' && p.brain && p.mode !== 'beat' && this.g.police.officers) return this.g.police.officers.ground(p); // also on the pier, in shops, under the ground
    if (p.pos.x > MAP.beachX0) return beachHeight(p.pos.x, p.pos.z);
    if (p.ring || p.line) return 0.15;
    if (!p.gyT || p.t - p.gyT > 0.3) { p.gyT = p.t; p.gyV = this.g.physics.groundY(p.pos.x, p.pos.z, p.pos.y + 1.2); }
    return p.gyV;
  }

  // the ground under somebody who may be anywhere in the town: up on a block, down on the road; steps and slopes up to 40 cm, but not the bench he passes
  footY(p) {
    const { x, z } = p.pos; if (p.gyT !== undefined && p.t >= p.gyT && (p.t - p.gyT < 0.1 || (Math.abs(x - p.gyX) < 0.1 && Math.abs(z - p.gyZ) < 0.1))) return p.gyV; p.gyT = p.t; p.gyX = x; p.gyZ = z; if (x > MAP.beachX0) return (p.gyV = beachHeight(x, z)); let y = 0; for (const b of this.g.city.blocks) if (x > b.x0 && x < b.x1 && z > b.z0 && z < b.z1) { y = 0.15; break; }
    const h = this.g.physics.ray(x, y + 0.45, z, 0, -1, 0, 1.2, 1); return (p.gyV = h && h.toi > 0.02 ? y + 0.45 - h.toi : y);
  }

  // height of the ground for somebody who walks round block b, or crosses over from it to X.toB
  kerbY(x, z, b, X) { const on = (q) => x > q.x0 && x < q.x1 && z > q.z0 && z < q.z1; return on(b) || (X && on(X.toB)) ? 0.15 : 0; }

  // Of several models the one that nobody near this place has: friends who walk side by side as twins spoil the whole street.
  // `soon`: people who are still being made
  unlike(names, at) {
    const N = names.length; let k = Math.floor(this.r() * N); if (N < 2 || !at) return names[k];
    let best = names[k], far = -1;
    for (let i = 0; i < N && far < 900; i++, k = (k + 1) % N) {
      const n = names[k]; let d = 900;
      for (const q of this.list) if (q.alive && q.c.T.name === n) d = Math.min(d, (q.pos.x - at.x) ** 2 + (q.pos.z - at.z) ** 2);
      for (const q of this.soon) if (q.n === n) d = Math.min(d, (q.x - at.x) ** 2 + (q.z - at.z) ** 2);
      if (d > far) { far = d; best = n; }
    }
    return best;
  }

  // setup(p) puts the person in place and may dress him; `p.known`: he must look as in his picture (the driver of a car that was just pulled out of it)
  async spawnPed(names, setup, at) {
    this.spawning++;
    const name = this.unlike(names, at), w = { n: name, x: at ? at.x : 1e6, z: at ? at.z : 1e6 };
    this.soon.push(w);
    try {
      const c = await this.g.lib.spawn(name);
      const p = new Ped(this, c, 'civ');
      setup(p);
      if (!c.outfit && !p.known) c.dress();
      gait(c, p.want);
      p.setPose();
      this.g.engine.scene.add(c.root);
      this.list.push(p);
      return p;
    } finally { this.spawning--; this.soon.splice(this.soon.indexOf(w), 1); }
  }

  // the same at once, for a body that is loaded already: somebody who is being hit cannot wait
  spawnNow(name, setup) {
    const T = this.g.lib.templates.get(name); if (!T) return null;
    const p = new Ped(this, new Character(this.g.lib, T), 'civ'); setup(p); if (!p.c.outfit) p.c.dress(); p.setPose(); this.g.engine.scene.add(p.c.root); this.list.push(p); return p;
  }

  pickNames(d) { return d === 'beach' ? BEACH.filter((n) => this.civM.includes(n) || this.civF.includes(n)) : this.r() < 0.55 ? this.civM : this.civF; }

  populate(center, initial = false) {
    let g = this.g,
      target = g.engine.q.peds;
    if (this.list.filter(p => p.role === 'civ' && p.alive).length + this.spawning >= target) {
      return;
    }
    let camF = g.engine.camera.getWorldDirection(new THREE.Vector3()),
      n2 = initial ? target : 2;
    for (let tries = 0; tries < 30 && n2 > 0; tries++) {
      let k2 = this.r(),
        spot = null;
      if (k2 < 0.72) {
        let b = this.g.city.blocks[Math.floor(this.r() * this.g.city.blocks.length)];
        if (b.district === 'park' && this.r() < 0.5) {
          continue;
        }
        let o = 1.95 + this.r() * 0.7,
          ci = Math.floor(this.r() * 4),
          dir = this.r() < 0.5 ? 1 : -1,
          tmp = {
            ring: {
              b: b,
              o: o,
              ci: ci,
              dir: dir,
            },
          },
          a = Ped.prototype.ringCorner.call(tmp, ci),
          bb = Ped.prototype.ringCorner.call(tmp, (ci + dir + 4) % 4),
          f = this.r();
        spot = {
          x: lerp(a.x, bb.x, f),
          z: lerp(a.z, bb.z, f),
          kind: 'ring',
          ring: {
            b: b,
            o: o,
            ci: (ci + dir + 4) % 4,
            dir: dir,
          },
          d: b.district,
        };
      } else if (k2 < 0.86) {
        let x = g.city.promenade.x0 + 1.5 + this.r() * 3.5;
        spot = {
          x: x,
          z: MAP.z0 + 20 + this.r() * (MAP.z1 - MAP.z0 - 40),
          kind: 'line',
          line: {
            x: x,
            dir: this.r() < 0.5 ? 1 : -1,
          },
          d: 'deco',
        };
      } else {
        let x = MAP.beachX0 + 30 + this.r() * (MAP.shoreX - MAP.beachX0 - 40);
        spot = {
          x: x,
          z: MAP.z0 + 20 + this.r() * (MAP.z1 - MAP.z0 - 40),
          kind: 'line',
          line: {
            x: x,
            dir: this.r() < 0.5 ? 1 : -1,
            beach: true,
          },
          d: 'beach',
        };
      }
      let dx = spot.x - center.x,
        dz = spot.z - center.z,
        d2 = Math.hypot(dx, dz);
      if (
        (initial ? d2 < 6 || d2 > 105 : d2 < 45 || d2 > 145) ||
        (!initial &&
          ((dx * camF.x + dz * camF.z) / d2 > 0.3
            ? d2 < 85 ||
              ((q, k) => (q ? k < 137 : d2 > 115))(
                g.traffic.hwSeen(spot.x, spot.z, 1.2),
                Math.hypot(spot.x - g.engine.camera.position.x, spot.z - g.engine.camera.position.z),
              )
            : d2 > 115))
      ) {
        continue;
      }
      n2--;
      let group = this.r() < 0.16,
        s2 = spot;
      this.spawnPed(this.pickNames(s2.d), p => {
        p.pos.set(s2.x, s2.kind === 'line' && s2.line.beach ? beachHeight(s2.x, s2.z) : 0.15, s2.z);
        p.y = p.pos.y;
        if (s2.kind === 'ring') {
          p.ring = {
            ...s2.ring,
          };
        } else {
          p.line = {
            ...s2.line,
          };
        }
        p.want = s2.line && s2.line.beach ? 1.1 + this.r() * 0.3 : 1.25 + this.r() * 0.35;
        p.heading = s2.ring ? (q => Math.atan2(q.x - s2.x, q.z - s2.z))(Ped.prototype.ringCorner.call(s2, s2.ring.ci)) : this.r() * 6.28;
        if (group) {
          this.makeIdle(p, 25 + this.r() * 40, 'talk');
        } else {
          if (this.r() < 0.12) {
            this.makeIdle(p, 8 + this.r() * 18);
          }
        }
      }).then(p => {
        if (group && p) {
          this.spawnPed(this.pickNames(s2.d), q => {
            q.pos.set(s2.x + Math.sin(p.heading) * 1.1, p.pos.y, s2.z + Math.cos(p.heading) * 1.1);
            q.y = q.pos.y;
            q.heading = p.heading + Math.PI;
            if (p.ring) {
              q.ring = {
                ...p.ring,
                dir: -p.ring.dir,
                ci: (p.ring.ci - p.ring.dir + 4) % 4,
              };
            } else {
              q.line = {
                ...p.line,
              };
            }
            q.want = p.want;
            this.makeIdle(q, p.idleT, 'talk');
          });
        }
      });
    }
  }

  makeIdle(p, t, kind) {
    p.state = 'idle';
    p.idleT = t;
    p.chat = kind === 'talk';
    p.turnT = 0;
    if (p.chat) this.turnTalk(p);
    else gesture(p.c, pickOf(ALONE, this.r));
  }
  // Friends take turns: one talks, the others listen, nod or laugh, and they look at each other. (Everybody used to talk at the same time, for a minute, at the air)
  turnTalk(p) {
    p.turnT = 3.5 + this.r() * 6; let o = null, d = 2.2, talks = 0; for (const q of this.list) { if (q === p || !q.chat || q.state !== 'idle') continue; const l = q.pos.distanceTo(p.pos); if (l > 2.2) continue; if (q.says) talks++; if (l < d) { d = l; o = q; } }
    p.says = !talks && this.r() < 0.8; gesture(p.c, pickOf(p.says ? TALKS : LISTENS, this.r), 0.5); if (o) { p.eye = (p.eye || new THREE.Vector3()).set(o.pos.x, o.pos.y + 1.58, o.pos.z); p.eyeT = p.t + p.turnT * (0.6 + this.r() * 0.4); }
  }

  // the civilian walking brain
  civBrain(p, dt) {
    if ((this.g, p.state === 'idle')) {
      p.speed = damp(p.speed, 0, 6, dt);
      if (p.t < p.lookU) {
        p.heading = angDamp(p.heading, Math.atan2(p.lookP.x - p.pos.x, p.lookP.z - p.pos.z), 4, dt);
      }
      p.idleT -= dt;
      if (p.idleT <= 0) {
        p.c.stopGesture(0.5);
        p.state = 'walk';
      }
      this.dodge(p, dt);
      return;
    }
    if (p.state === 'flee') {
      p.fleeT -= dt;
      if (p.fleeT <= 0) {
        p.state = 'walk';
        p.bolt = null;
        p.haste = { t: p.t + 5 + this.r() * 8, v: 2 }; // still in a hurry for a while
      } else if (this.boltOff(p, dt)) {
        this.dodge(p, dt);
        return;
      }
    }
    if (!p.cross && (p.state === 'wait' || p.state === 'cross')) { p.state = 'walk'; p.onRoad = false; } // sent to a crossing by something else, without saying which one
    let run = p.state === 'flee',
      sp = run ? (4.8 + (p.c.g === 'f' ? -0.4 : 0.3)) * p.ch.k : p.haste && p.haste.t > p.t ? Math.max(p.want, p.haste.v) : p.want;
    fit(p.c, sp);
    if (p.state === 'wait') {
      p.speed = damp(p.speed, 0, 6, dt);
      let ok = this.crossingClear(p.cross);
      if (((p.waitT = (p.waitT || 0) + dt), ok || p.waitT > 45)) {
        p.state = 'cross';
        p.onRoad = true;
        p.waitT = 0;
      } else {
        let dx = p.cross.tx - p.pos.x,
          dz = p.cross.tz - p.pos.z;
        p.heading = angDamp(p.heading, Math.atan2(dx, dz), 5, dt);
      }
    } else if (p.state === 'cross') {
      let X = p.cross,
        ready = this.crossingClear(X),
        d = p.steer(dt, X.tx, X.tz, ready ? sp * 1.05 : Math.max(sp, clamp(sp * 1.5, 2.3, 3.6)), 9);
      p.crossY = Math.hypot(X.tx - X.sx, X.tz - X.sz) - d < 1.1 || d < 1.1 ? 0.15 : 0;
      if (d < 0.3) {
        p.state = run ? 'flee' : 'walk';
        p.onRoad = false;
        p.crossY = undefined;
        if (p.haste && p.haste.v > 2.8) p.haste = null; // safe on the kerb
        p.ring = {
          b: X.toB,
          o: p.ring.o,
          ci: X.toCi,
          dir: this.r() < 0.5 ? 1 : -1,
        };
        p.ring.ci = (p.ring.ci + p.ring.dir + 4) % 4;
      }
    } else {
      if (p.ring) {
        // off the pavement (thrown out of a car, got up in a garden or on a square): first back to it, by a way that exists. He used to run straight for the corner, through the houses
        if (!this.runner.back(p, dt, run ? sp : Math.max(sp, 1.5))) {
          this.dodge(p, dt);
          return;
        }
        let tgt = p.ringCorner(p.ring.ci),
          left = Math.hypot(tgt.x - p.pos.x, tgt.z - p.pos.z);
        this.drift(p, dt, tgt);
        this.ahead(p, tgt, left);
        p.steer(dt, AIM.x, AIM.z, sp, run ? 10 : 6);
        if (left < 0.35 + sp * dt) {
          let here = p.ring.ci;
          if (!run && this.r() < 0.3) {
            let X = this.planCrossing(p, here);
            if (X) {
              p.cross = X;
              p.state = 'wait';
              p.waitT = 0;
              return;
            }
          }
          p.ring.ci = (here + p.ring.dir + 4) % 4;
          if (!run && this.r() < 0.04) {
            this.makeIdle(p, 6 + this.r() * 12);
          }
        }
      } else if (p.line) {
        let L = p.line,
          tz = p.pos.z + L.dir * 6;
        if (Math.abs(p.pos.x - L.x) > 0.5) L.x += (p.pos.x - L.x) * Math.min(1, dt);
        p.steer(dt, L.x, tz, sp, 5);
        if ((L.dir > 0 && p.pos.z > MAP.z1 - 20) || (L.dir < 0 && p.pos.z < MAP.z0 + 20)) {
          L.dir = -L.dir;
        }
        if (!run && this.r() < dt * 0.01) {
          this.makeIdle(p, 10 + this.r() * 20);
        }
      } else {
        this.assignNearestRing(p);
      }
      this.dodge(p, dt);
    }
  }

  // Along the pavement, not in a straight line to the next corner: the point he walks to lies a few metres ahead on his own line, and that line moves
  ahead(p, tgt, left) {
    const x = tgt.x - p.pos.x, z = tgt.z - p.pos.z, k = Math.min(1, 4.5 / Math.max(left, 0.1));
    if (Math.abs(x) > Math.abs(z)) { AIM.x = p.pos.x + x * k; AIM.z = tgt.z; } else { AIM.x = tgt.x; AIM.z = p.pos.z + z * k; }
  }
  // people wander a little to the left and the right, and make room for each other before they touch: everybody to his own right
  drift(p, dt) {
    if ((p.drT = (p.drT ?? this.r() * 0.3) - dt) > 0) return; p.drT = 0.28; const R = p.ring; if (p.state === 'flee') return;
    if ((p.waT = (p.waT ?? this.r() * 6) - 0.28) <= 0) { p.waT = 3.5 + this.r() * 7; p.oGo = 1.95 + this.r() * (p.led > p.t - 1 ? 0.25 : 0.75); }
    const s = Math.sin(p.heading), c = Math.cos(p.heading), out = R.dir > 0 ? 1 : -1; // (walking round the block with dir 1 the kerb is on the left)
    for (const o of this.list) {
      if (o === p || !o.alive || o.state === 'down' || !(o.speed < 9)) continue; const x = o.pos.x - p.pos.x, z = o.pos.z - p.pos.z, a = x * s + z * c; if (a < 0.5 || a > 5) continue; const l = x * c - z * s; if (Math.abs(l) > 0.75 || (p.hw && p.hw.L === o) || (o.hw && o.hw.L === p)) continue;
      const meets = Math.cos(o.heading - p.heading) < -0.3 && o.speed > 0.3; if (!meets && o.speed > p.speed - 0.2) continue;
      p.oGo = Math.min(p.led > p.t - 1 ? 2.3 : 2.8, Math.max(1.9, R.o + (meets ? out : l > 0 ? out : -out) * 0.5)); p.waT = 3;
      if (meets && !(p.eyeT > p.t) && this.r() < 0.5) { p.eye = (p.eye || new THREE.Vector3()).set(o.pos.x, o.pos.y + 1.6, o.pos.z); p.eyeT = p.t + 0.9; } // a short look at who comes along
      break;
    }
    const P = this.g.player, q = P.state === 'foot' && P.renderPos; if (q) { const x = q.x - p.pos.x, z = q.z - p.pos.z, a = x * s + z * c, l = x * c - z * s; if (a > 0.4 && a < 4.5 && Math.abs(l) < 0.8 && Math.abs(q.y - p.pos.y) < 1.2) { p.oGo = Math.min(2.9, Math.max(1.8, R.o + (R.o > 2.5 ? -1 : R.o < 2.1 ? 1 : l > 0 ? out : -out) * 0.9)); p.waT = 2.5; } } // round you as well
    if (!(p.eyeT > p.t) && this.r() < 0.045) for (const o of this.list) { const x = o.pos.x - p.pos.x, z = o.pos.z - p.pos.z, d = x * x + z * z; if (o === p || !o.alive || d > 70 || d < 1 || x * s + z * c < 0.3 * Math.sqrt(d) || this.r() < 0.5) continue; p.eye = (p.eye || new THREE.Vector3()).set(o.pos.x, o.pos.y + 1.5, o.pos.z); p.eyeT = p.t + 0.8 + this.r() * 1.1; break; } // people look at people
    if (p.oGo) R.o += Math.max(-0.14, Math.min(0.14, p.oGo - R.o));
  }
  // In a panic not everybody follows the pavement: some run across the street or into the next alley (game/runner.js), look back, and stop when they are far enough
  boltOff(p, dt) {
    const R = this.runner; if (p.dash && R.plans >= 2 && !p.hw) { p.dash = false; let n = 0; for (const q of this.list) if (q.bolt) n++; if (n < (hwPh() ? 2 : 6)) { R.plans -= 2; p.bolt = R.away(p, p.fleeFrom, { tries: 10 }); } }
    if (!p.bolt) return false; const d = R.go(p, dt, p.bolt.x, p.bolt.z, 5.1 * p.ch.k); p.eye = R.glance(p, p.fleeFrom, dt); p.eyeT = p.eye ? p.t + 0.1 : 0;
    if (d < 1.4 || p.way.lost) { p.bolt = null; p.home = null; this.assignNearestRing(p); if (p.ring) this.runner.turnOff(p, p.fleeFrom); } return true;
  }

  // The cars near the player that move, looked at once a frame: everybody used to ask every vehicle of the town for himself, twice
  moving(c) {
    const A = this.mov, P = this.movP; A.length = 0;
    for (const v of this.g.vehicles.list) {
      if (v.stowed || !v.T) continue; const q = v.group.position; if (Math.abs(q.x - c.x) > 160 || Math.abs(q.z - c.z) > 160) continue; const w = v.velocity(), s = Math.hypot(w.x, w.z); if (s < 2.5) continue;
      const m = (P[A.length] ||= {}); m.v = v; m.x = q.x; m.y = q.y; m.z = q.z; m.vx = w.x; m.vz = w.z; m.s = s; m.r = (v.T.L / 2 + 1.2) ** 2; A.push(m);
    }
  }
  touched(q) { for (const m of this.mov) { const x = q.x - m.x, z = q.z - m.z; if (x * x + z * z < m.r) return true; } return false; }

  // jump out of the way of a car coming at you
  dodge(p, dt) {
    if (p.dodgeT > 0) { p.dodgeT -= dt; return; }
    for (const m of this.mov) {
      if (m.s < 5) continue;
      const dx = p.pos.x - m.x, dz = p.pos.z - m.z;
      if (dx * dx + dz * dz > 160) continue;
      const v = m.v, vel = m, sp = m.s;
      const along = (dx * m.vx + dz * m.vz) / sp; if (along < 0 || along > 12) continue;
      const lat = Math.abs(dx * m.vz - dz * m.vx) / sp;
      if (lat < 2.2) {
        const side = Math.sign(dx * vel.vz - dz * vel.vx) || 1;
        const nx = vel.vz / sp * side, nz = -vel.vx / sp * side;
        p.aside = { t: 0.42, x: nx * 4.6, z: nz * 4.6 }; // (a jump to the side, not a jerk of 20 cm every quarter of a second)
        p.dodgeT = 0.5;
        if (p.role === 'civ' && p.state !== 'flee') { p.flee(v.group.position); if (this.r() < 0.4) this.g.audio.play(p.c.g === 'f' ? 'scream_f' : 'scream_m', { pos: p.pos, vol: 0.35 }); }
        return;
      }
    }
  }

  planCrossing(p, ci) {
    const b = p.ring.b, o = p.ring.o;
    const opts = [];
    const add = (di, dj, toCi, road, sideRoad) => { const nb = this.blocksIJ.get((b.i + di) + ',' + (b.j + dj)); if (nb) opts.push({ nb, toCi, road, sideRoad }); };
    if (ci === 0) { add(0, -1, 3, b.roads.n, b.roads.w); add(-1, 0, 1, b.roads.w, b.roads.n); }
    if (ci === 1) { add(0, -1, 2, b.roads.n, b.roads.e); add(1, 0, 0, b.roads.e, b.roads.n); }
    if (ci === 2) { add(0, 1, 1, b.roads.s, b.roads.e); add(1, 0, 3, b.roads.e, b.roads.s); }
    if (ci === 3) { add(0, 1, 0, b.roads.s, b.roads.w); add(-1, 0, 2, b.roads.w, b.roads.s); }
    if (!opts.length) return null;
    const X = opts[Math.floor(this.r() * opts.length)];
    const s = p.ringCorner(ci);
    const tmp = { ring: { b: X.nb, o } };
    const t = Ped.prototype.ringCorner.call(tmp, X.toCi);
    const node = X.road.axis === 'z' ? this.nodeAt.get(X.road.pos + ',' + X.sideRoad.pos) : this.nodeAt.get(X.sideRoad.pos + ',' + X.road.pos);
    return { sx: s.x, sz: s.z, tx: t.x, tz: t.z, toB: X.nb, toCi: X.toCi, road: X.road, node };
  }

  crossingClear(X) {
    if (!X) return true; // the plan to cross was dropped meanwhile (seen after a teleport): do not stop the whole frame
    const tr = this.g.traffic, cx = (X.sx + X.tx) / 2, cz = (X.sz + X.tz) / 2;
    for (const s of tr.loud || []) { if (s.horn) continue; const x = cx - s.x, z = cz - s.z, a = x * s.fx + z * s.fz; if (a > -8 && a < 85 && Math.abs(x * s.fz - z * s.fx) < 16) return false; } // a siren comes this way: nobody steps off the kerb
    if (X.node) { const w = tr.walkSignal(X.node, X.road.axis); if (w === 1) return true; if (w === 0) return false; }
    // no light: look both ways
    const mx = (X.sx + X.tx) / 2, mz = (X.sz + X.tz) / 2;
    for (const v of this.g.vehicles.list) {
      if (v.stowed) continue;
      const dx = v.group.position.x - mx, dz = v.group.position.z - mz, d = Math.hypot(dx, dz);
      if (d > 26) continue;
      const vel = v.velocity(), sp = Math.hypot(vel.x, vel.z);
      if (sp > 1.5 && (vel.x * -dx + vel.z * -dz) > 0) return false;
      if (d < 7 && sp > 0.5) return false;
    }
    return true;
  }

  assignNearestRing(p) {
    let best = null,
      bd = 1 / 0;
    for (let b of this.g.city.blocks) {
      let x = clamp(p.pos.x, b.x0, b.x1),
        z = clamp(p.pos.z, b.z0, b.z1),
        d = (x - p.pos.x) ** 2 + (z - p.pos.z) ** 2;
      if (d < bd) {
        bd = d;
        best = b;
      }
    }
    if (p.pos.x > this.g.city.promenade.x0 - 2) {
      p.ring = null;
      p.line = {
        x: clamp(p.pos.x, this.g.city.promenade.x0 + 1, MAP.shoreX - 12),
        dir: this.r() < 0.5 ? 1 : -1,
        beach: p.pos.x > MAP.beachX0,
      };
    } else {
      if (best) {
        p.line = null;
        p.ring = (() => {
          let X = p.pos.x,
            Z = p.pos.z,
            m = Math.min(X - best.x0, best.x1 - X, Z - best.z0, best.z1 - Z),
            a = m === Z - best.z0 ? 0 : m === best.x1 - X ? 1 : m === best.z1 - Z ? 2 : 3,
            c = X < best.cx ? (Z < best.cz ? 0 : 3) : Z < best.cz ? 1 : 2;
          return {
            b: best,
            o: 2.25,
            ci: c,
            dir: c === (a + 1) % 4 ? 1 : c === a ? -1 : this.r() < 0.5 ? 1 : -1,
          };
        })();
      }
    }
  }

  // ---------------- reactions ----------------
  panic(pos, from, radius = 40) {
    let T = this.g.traffic;
    if (T) {
      for (let a of T.cars) {
        if (!a.crashed && a.path && a.v.group.position.distanceTo(pos) < radius * 0.8) {
          if (a.aggr < 1.2) {
            a.aggr = 1.22 + this.r() * 0.1;
          }
          if (a.hornT <= 0 && this.r() < 0.3) {
            a.hornT = 4 + this.r() * 3;
            this.g.audio.horn(a.v);
          }
        }
      }
    }
    for (let p of this.list) {
      if (p.role === 'civ' && p.alive && p.state !== 'down' && p.pos.distanceTo(pos) < radius && p.state !== 'flee') {
        p.flee(from && from.renderPos ? from.renderPos : pos);
        if (this.r() < 0.3) {
          this.g.audio.play(p.c.g === 'f' ? 'scream_f' : 'scream_m', {
            pos: p.pos,
            vol: 0.4,
          });
        }
      }
    }
  }
  explosion(pos, R) {
    for (const p of this.list) {
      const d = p.pos.distanceTo(pos);
      if (d < R) {
        const k = 1 - d / R, dir = p.pos.clone().sub(pos).setY(0).normalize();
        const vel = dir.multiplyScalar(12 * k).add(new THREE.Vector3(0, 7 * k, 0));
        if (p.alive) { p.health -= 160 * k; if (p.health <= 0) p.die(null, null, vel); else p.knockDown(vel); }
        else if (p.c.ragdoll && !p.c.ragdoll.frozen) p.c.ragdoll.impulse(vel.multiplyScalar(8));
      }
    }
    this.panic(pos, null, R * 5);
  }
  onPedKilled(p, from) { if (from === this.g.player && p.role === 'civ') this.g.police.crime('killped', p.pos, p); this.panic(p.pos, from, 30); }
  onCrash(v) {
    let p = v.group.position.clone();
    for (let q of this.list) {
      if (
        q.role === 'civ' &&
        q.alive &&
        q.state === 'walk' &&
        !q.onRoad &&
        !(q.t < q.lookU) &&
        q.pos.distanceTo(p) < 28 &&
        q.pos.distanceTo(p) > 2.5
      ) {
        this.makeIdle(q, 2.5 + this.r() * 4);
        q.lookP = p;
        q.lookU = q.t + q.idleT;
      }
    }
  }

  spawnFleeing(pos, from, N, then) {
    this.spawnPed(N ? [N] : this.r() < 0.5 ? this.civM : this.civF, p => {
      p.pos.copy(pos);
      p.pos.y = 0;
      p.y = 0;
      p.heading = Math.atan2(pos.x - from.x, pos.z - from.z);
      p.known = !!N;
    }).then(p => {
      if (p) {
        this.assignNearestRing(p);
        p.flee(from, 14);
        if (then) then(p);
      }
    });
  }
  ejectDriver(v) { if (v.driver && v.driver.isPed) { v.driver = null; } }

  // closest living person to a point (optionally in front of someone)
  nearest(pos, maxD, filter) {
    let best = null, bd = maxD;
    for (const p of this.list) { if (!p.alive || (filter && !filter(p))) continue; const d = p.pos.distanceTo(pos); if (d < bd) { bd = d; best = p; } }
    return best;
  }

  update(dt) {
    let g = this.g,
      center = g.player.renderPos,
      camPos = g.engine.camera.position;
    this.runner.tick(dt);
    this.moving(center);
    this.popT = (this.popT || 0) - dt;
    if (this.popT <= 0) {
      this.popT = 0.3;
      this.populate(center);
    }
    let lying = 0;
    for (const p of this.list) if (!p.alive) lying++;
    for (let i2 = this.list.length - 1; i2 >= 0; i2--) {
      let p = this.list[i2],
        d = p.pos.distanceTo(center);
      if (!p.alive && !p.hwSide && lying > (hwPh() ? 8 : 20) && p.deadT > 12 && d > 8 && !g.traffic.hwSeen(p.pos.x, p.pos.z, p.pos.y + 0.3)) { // too many bodies: the ones out of sight go first
        lying--;
        this.removePed(p);
        continue;
      }
      if (d > (p.role === 'civ' ? (p.alive ? (p.keep ? 260 : 150) : 120) : p.hwSide && p.alive ? 480 : 260) || /* people of a job stay until it ends */ (!p.alive && p.deadT > 90 && d > 40 && (p.deadT > 300 || !g.traffic.hwSeen(p.pos.x, p.pos.z, p.pos.y + 0.3)))) {
        this.removePed(p);
        continue;
      }
      let dc = p.pos.distanceTo(camPos);
      p.c.root.visible = (dc < 135 && !p.away) || (p.alive && HWX.crowd && p.keep > HWX.crowd.T && dc < 260); // (keep: under the crosshair of a long gun)
      let every = HWX.crowd && HWX.crowd.upS ? HWX.crowd.upS(p, dc) : dc < 40 ? 0 : dc < 80 ? 0.03 : dc < 135 ? 0.06 : 0.2;
      if (((p.acc = (p.acc ?? Math.random() * every) + dt), p.acc >= every || p.state === 'down' || p.state === 'dead')) {
        let t = p.acc;
        p.acc = 0;
        p.update(t);
      }
    }
  }

  removePed(p) {
    const i = this.list.indexOf(p); if (i >= 0) this.list.splice(i, 1);
    if (p.onRemove) p.onRemove();
    p.c.dispose2();
  }
}

export { BEACH };
