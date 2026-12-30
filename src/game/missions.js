import * as THREE from 'three';
import { clamp } from '../core/utils.js';
import { hwMis } from './missions2.js';
import { hwPh } from '../core/vendor-hooks.js';
import { HWX } from '../core/hooks.js';

// Three jobs around the island, started by walking into a yellow marker.
export class Missions {
  constructor(game) { this.g = game; this.done = []; this.active = null; this.t = 0; this.markerMeshes = []; }

  async init(done) {
    this.done = [...done];
    let g = this.g,
      city = g.city,
      blk = (d, k = 0) => city.blocks.filter(b => b.district === d)[k],
      mid = blk('midtown', 3) || blk('midtown'),
      hav = blk('havana', 6) || blk('havana');
    this.defs = [
      {
        id: 'joyride',
        label: '1',
        title: 'SOLANA DRIVE JOYRIDE',
        x: 404.6,
        z: 50,
        reward: 5e3,
        intro: 'A collector left his <b>red supercar</b> on Solana Drive. Take it for a lap of the island before he notices.',
      },
      {
        id: 'wheelman',
        label: '2',
        title: 'HOT PROPERTY',
        x: mid.x0 + 2,
        z: mid.z0 + 2,
        reward: 8e3,
        intro: 'Steal the <b>Prototype X</b> from downtown and bring it to the garage on the west docks. It is wired to the police.',
      },
      {
        id: 'heat',
        label: '3',
        title: 'TURN UP THE HEAT',
        x: hav.x0 + 2,
        z: hav.z0 + 2,
        reward: 6e3,
        intro: 'Someone ratted you out. <b>Lose the cops.</b>',
      },
    ];
    let geo = new THREE.CylinderGeometry(1.2, 1.2, 2.2, 32, 1, true);
    geo.translate(0, 1.1, 0);
    this.markerMat = new THREE.ShaderMaterial({
      uniforms: {
        uT: {
          value: 0,
        },
        uK: {
          value: 1, // less at night, when the camera opens up four times as wide (update)
        },
        uC: {
          value: new THREE.Color(3.2, 2.4, 0.4),
        },
      },
      transparent: true,
      depthWrite: false,
      side: 2,
      blending: 2,
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader:
        'uniform float uT; uniform float uK; uniform vec3 uC; varying vec2 vUv; void main(){ float a = pow(max(1.0 - vUv.y, 0.0), 1.6) * (0.55 + 0.25 * sin(uT * 3.0 + vUv.y * 8.0)); gl_FragColor = vec4(uC * (a * uK), a); }',
    });
    this.markerGeo = geo;
    this.cpGeo = new THREE.CylinderGeometry(7, 7, 7, 40, 1, true);
    this.cpGeo.translate(0, 3.5, 0);
    this.cpMat = this.markerMat.clone();
    this.cpMat.uniforms.uK = this.markerMat.uniforms.uK;
    this.cpMat.uniforms.uC.value = new THREE.Color(3.2, 2, 0.3);
    this.group = new THREE.Group();
    g.engine.scene.add(this.group);
    (() => {
      try {
        hwMis(this);
      } catch (x) {
        console.error(x);
      }
    })();
    this.refreshMarkers();
  }

  refreshMarkers() {
    for (const m of this.markerMeshes) m.removeFromParent();
    this.markerMeshes = [];
    if (this.active) return;
    for (const d of this.defs) { const m = new THREE.Mesh(this.markerGeo, this.markerMat); m.position.set(d.x, 0.16, d.z); m.renderOrder = 8; this.group.add(m); this.markerMeshes.push(m); }
  }

  markers() {
    if (!this.active) {
      return this.defs.map(d => ({
        x: d.x,
        z: d.z,
        label: d.label,
      }));
    }
    let a = this.active,
      out = [];
    if (a.def.run) {
      return a.def.run.marks(this, a);
    }
    if (a.target && a.targetKind !== 'car') {
      out.push({
        x: a.target.x,
        z: a.target.z,
        kind: a.targetKind || 'checkpoint',
      });
    }
    if (a.car && !a.inCar && !a.car.dead) {
      out.push({
        x: a.car.group.position.x,
        z: a.car.group.position.z,
        kind: 'car',
      });
    }
    return out;
  }

  intro() {
    this.g.hud.subtitle('Welcome to <b>Port Solana</b>. Yellow markers are jobs: walk into one. Or just grab a car.', 8);
  }

  start(d) {
    let g = this.g;
    this.again = null;
    if (HWX.mis) HWX.mis.again = null;
    this.active = {
      def: d,
      t: 0,
      stage: 0,
    };
    this.next = null;
    this.refreshMarkers();
    this.dropMark();
    g.hud.big(d.title, this.done.includes(d.id) ? 'Replay · 25% pay' : 'Mission', true);
    g.hud.subtitle(d.intro, clamp(d.intro.replace(/<[^>]+>/g, '').length / 15, 6, 12)); // long enough to be read
    g.audio.play('checkpoint', {});
    let a = this.active;
    if (d.id === 'joyride') {
      const z = [72, 79, 86, 65, 58].find((q) => !this.mine(399.5, q, 6)) ?? 72; // never where the player has parked his own car
      this.clearAt(399.5, z, 5.5);
      let v = g.vehicles.spawn('ferrari', 399.5, 0.05, z, Math.PI, {
        paint: '#b0141c',
      });
      v.mission = true;
      a.car = v;
      a.route = [
        [396, 160],
        [396, 400],
        [396, 640],
        [285, 640],
        [20, 640],
        [20, 400],
        [20, 160],
        [20, -80],
        [20, -320],
        [160, -320],
        [285, -320],
        [396, -320],
        [396, -80],
        [396, 40],
      ];
      a.target = new THREE.Vector3(v.group.position.x, 0, v.group.position.z);
      a.targetKind = 'car';
    } else if (d.id === 'wheelman') {
      let spots = g.city.parking.filter(p => p.x < -150 && p.z < -350 && !this.mine(p.x, p.z, 6)),
        sp = spots[Math.floor(Math.random() * spots.length)] || {
          x: -431,
          z: -560,
          yaw: 0,
        };
      if (g.traffic) {
        for (let s of g.traffic.parkedSpots) {
          if (Math.hypot(s.x - sp.x, s.z - sp.z) < 3 && s.used) {
            g.vehicles.remove(s.used);
            s.used = null;
            s.blocked = true;
          }
        }
      }
      this.clearAt(sp.x, sp.z, 4.5);
      let v = g.vehicles.spawn(g.vehicles.heroModels.concept ? 'concept' : 'coupe', sp.x, 0.05, sp.z, sp.yaw, {
        paint: '#1c1c22',
        parked: true,
      });
      v.mission = true;
      a.car = v;
      a.target = new THREE.Vector3(sp.x, 0, sp.z);
      a.targetKind = 'car';
      a.garage = new THREE.Vector3(-772, 0.15, -20);
    } else {
      if (d.id === 'heat') {
        g.police.crime('mission', g.player.renderPos, 3);
        g.hud.subtitle('Someone ratted you out. <b>Lose the cops:</b> break line of sight and get out of the red search area.', 8);
      }
    }
    if (d.run) {
      d.run.start(this, a);
    }
  }

  // can the jobs board be opened now? (a phone shows its button only on foot)
  atBoard() {
    const g = this.g, st = g.player.state;
    return !g.police.wanted && (st === 'foot' || (st === 'car' && g.input.device !== 'touch'));
  }
  // is the player's own car (the last one he drove) standing here?
  mine(x, z, r) {
    const v = this.g.player.lastCar || this.g.player.vehicle;
    return !!v && !v.stowed && !v.dead && Math.hypot(v.group.position.x - x, v.group.position.z - z) < r;
  }
  // room for a car of the job
  clearAt(x, z, r) {
    const g = this.g;
    for (const c of [...g.vehicles.list]) if (!c.stowed && c !== g.player.vehicle && Math.hypot(c.group.position.x - x, c.group.position.z - z) < r) g.vehicles.remove(c);
  }
  // the line on the map belongs to the job now: a marker set before would lead somewhere else
  dropMark() {
    const m = this.g.hud.maps;
    if (m && m.mark) { m.mark = null; m.path = null; m.pathT = 0; }
  }
  // a job that cannot begin like this says why; shown while the player is in its light
  sign(name, why) {
    const n = name.toLowerCase().replace(/(^|[\s-])\S/g, (c) => c.toUpperCase()), t = { out: '<b>F</b> Get out to start: ', car: 'Come back with a car: ', stop: 'Stop here to start: ', law: 'Lose the police first: ' }[why];
    this.g.hud.prompt('job', t + n, why === 'stop' ? 1.4 : 0.3, why === 'out' ? 'f' : 'none');
  }

  checkpointMesh(p) {
    if (!this.cpMesh) { this.cpMesh = new THREE.Mesh(this.cpGeo, this.cpMat); this.cpMesh.renderOrder = 8; this.group.add(this.cpMesh); }
    this.cpMesh.visible = !!p; if (p) this.cpMesh.position.set(p.x, 0, p.z);
  }

  onEnterVehicle(v) {
    let a = this.active;
    if (a && a.car === v) {
      a.inCar = true;
      if (a.def.id === 'joyride' && a.stage === 0) {
        a.stage = 1;
        a.cp = 0;
        a.timeLeft = 170;
        this.nextCheckpoint();
        this.g.hud.subtitle('Drive through the <b>yellow checkpoints</b> before the clock runs out.', 6);
      }
      if (a.def.id === 'wheelman' && a.stage === 0) {
        a.stage = 1;
        a.timeLeft = 210;
        a.target = a.garage.clone();
        a.targetKind = 'checkpoint';
        this.checkpointMesh(a.target);
        this.g.police.crime('mission', v.group.position, 2);
        this.g.hud.subtitle('Get it to the <b>garage on the west docks</b> and stop in the yellow marker. Damage cuts your pay.', 6);
      }
    }
  }
  onExitVehicle(v) {
    let a = this.active;
    if (a && a.car === v) {
      a.inCar = false;
      if (a.stage >= 1 && this.g.deathT === undefined) {
        this.g.hud.subtitle('Get back in the car.', 3);
      }
    }
  }

  nextCheckpoint() {
    const a = this.active;
    const [x, z] = a.route[a.cp];
    a.target = new THREE.Vector3(x, 0, z); a.targetKind = 'checkpoint';
    this.checkpointMesh(a.target);
  }

  update(dt) {
    let g = this.g,
      p = g.player;
    this.markerMat.uniforms.uT.value += dt;
    this.markerMat.uniforms.uK.value = Math.min(1, 0.45 / (this.g.sky.exposure || 0.45));
    this.cpMat.uniforms.uT.value += dt;
    for (let m of this.markerMeshes) {
      m.rotation.y += dt;
    }
    if (!this.active) {
      let A = this.again;
      if (A && A.t < 9 && g.deathT === undefined && this.atBoard() && (A.t += dt) >= 6) {
        A.t = 9;
        g.hud.subtitle(`Want another go? Open the jobs board (<b>${g.input.device === 'touch' ? 'JOBS' : 'J'}</b>) and choose <b>Try again</b>.`, 6);
      }
      const N = this.next; // after a job: which one comes next, once
      if (N && g.deathT === undefined && this.atBoard() && (N.t += dt) >= 6.5) {
        this.next = null;
        g.hud.subtitle(`Next job: <b>${N.d.title.toLowerCase().replace(/(^|[\s-])\S/g, (c) => c.toUpperCase())}</b>. The jobs board (<b>${g.input.device === 'touch' ? 'JOBS' : 'J'}</b>) shows the way.`, 7);
      }
      if (!this.markerMeshes.length) {
        this.mUp = false;
        return;
      }
      let U = !this.mUp;
      this.mUp = true;
      for (let d of this.defs) {
        let D = Math.hypot(p.renderPos.x - d.x, p.renderPos.z - d.z);
        if (d.id === 'wheelman' && D < 150 && !g.vehicles.hwWant && hwPh() && !g.vehicles.heroModels.concept) {
          g.vehicles.hwWant = 'concept';
          g.vehicles.init().catch(() => {
            g.vehicles.hwWant = null;
          });
        }
        if (U) {
          d.wait = D < 3;
        }
        if (D > 3 && (p.state !== 'car' || D > 5)) {
          d.wait = false;
        }
        if (g.deathT === undefined && !d.wait && ((D < 1.6 && p.state === 'foot') || (D < 4.5 && p.state === 'car'))) {
          if (g.police.wanted) {
            this.sign(d.title, 'law');
          } else if (p.state === 'car') {
            this.sign(d.title, 'out');
          } else {
            this.start(d);
            return;
          }
        }
      }
      return;
    }
    if (g.deathT !== undefined) {
      return;
    }
    let a = this.active,
      d = a.def;
    if (((a.t += dt), a.timeLeft !== undefined && ((a.timeLeft -= dt), g.hud.timer(Math.max(0, a.timeLeft)), a.timeLeft <= 0))) {
      return this.fail('Out of time.');
    }
    if (a.car && a.car.dead) {
      return this.fail('The car was destroyed.');
    }
    if (d.run) {
      return d.run.update(this, a, dt);
    }
    if (a.car && !a.inCar) {
      let D = a.car.group.position.distanceTo(p.renderPos);
      if (a.d0 === undefined) {
        a.d0 = D;
      }
      if (D > (a.stage ? 200 : a.d0 + 180)) {
        return this.fail(a.stage ? 'You left the car behind.' : 'You walked away from the job.');
      }
    }
    if (d.id === 'joyride' && a.stage === 1 && p.vehicle === a.car && a.car.group.position.distanceTo(a.target) < 9) {
      if ((g.audio.play('checkpoint', {}), a.cp++, (a.timeLeft += 4), a.cp >= a.route.length)) {
        return this.pass();
      }
      this.nextCheckpoint();
    }
    if (d.id === 'wheelman' && a.stage === 1 && p.vehicle === a.car && a.car.group.position.distanceTo(a.target) < 7 && Math.abs(a.car.speed) < 4) {
      if (g.police.wanted > 0) {
        if (a.t - (a.warned || -9) > 6) {
          a.warned = a.t;
          g.hud.subtitle('Lose the cops first, or they will follow you into the garage.', 4);
        }
      } else {
        return this.pass(Math.round(d.reward * clamp(a.car.health / 1e3, 0.4, 1)));
      }
    }
    if (d.id === 'heat' && g.police.wanted === 0 && a.t > 2) {
      return this.pass();
    }
  }

  pass(reward) {
    let g = this.g,
      d = this.active.def,
      r = Math.round((reward || d.reward) * (this.done.includes(d.id) ? 0.25 : 1));
    g.player.money += r;
    g.hud.big('MISSION PASSED', '+$' + r.toLocaleString('en-US'), true);
    g.hud.timer(null);
    g.audio.play('mission_pass', {});
    if (!this.done.includes(d.id)) {
      this.done.push(d.id);
      const n = this.defs.find((q) => !this.done.includes(q.id));
      this.next = n ? { d: n, t: 0 } : null;
    }
    const def = this.active.def;
    this.cleanup(false);
    g.persist();
    if (HWX.mis && HWX.mis.onEnd) HWX.mis.onEnd(def, true);
  }

  fail(reason) {
    let g = this.g;
    if (this.active) {
      this.again = { d: this.active.def, t: 0 }; // the jobs board offers it once more (missions2.js)
      g.hud.big('MISSION FAILED', reason, false);
      if (g.deathT === undefined) g.audio.play('wasted', { vol: 0.35 });
      g.hud.timer(null);
      const d = this.active.def;
      this.cleanup(true);
      if (HWX.mis && HWX.mis.onEnd) HWX.mis.onEnd(d, false, reason);
    }
  }

  cleanup(failed) {
    let a = this.active,
      g = this.g;
    if (a && a.def.run) {
      a.def.run.clean(this, a, failed);
    }
    this.active = null;
    if (a) g.hud.subtitle(''); // an order of a job that is over
    this.checkpointMesh(null);
    if (a && a.car) {
      a.car.mission = false;
    }
    setTimeout(() => this.refreshMarkers(), 4e3);
  }

  onEnterVehicleHook() {}
}
