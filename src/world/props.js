import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { rng, clamp } from '../core/utils.js';
import { LAMPS } from './isle.js';
import { makeFoliage, PlantField, plantGeometry } from './foliage.js';
import { plantTown } from './planting.js';
import { PLANTS } from './plants.js';
import { makeStreet, streetModels, furnish, stillMeshes } from './furniture.js';
import { GB, ChunkedBuilder } from './geom.js';
import { ROADTYPES } from './citygen.js';
import { hwPh, hwPlain } from '../core/vendor-hooks.js';
import { tick } from '../core/boot.js';
import { HWX } from '../core/hooks.js';

const CHUNK = 320;
// prop types: which nodes of the Poly Haven model to keep, and a scale
const PROP_DEFS = {
  hydrant: { file: 'fire_hydrant', include: /^fire_hydrant(_cap_0[1-3])?$/, scale: 1, col: 0.25 },
  ac: { file: 'exterior_aircon_unit', include: /^exterior_aircon_unit$/, scale: 1 },
  cafe: { file: 'outdoor_table_chair_set_01', scale: 1 },
  chair: { file: 'plastic_monobloc_chair_01', scale: 1 },
  barrier: { file: 'concrete_road_barrier_02', scale: 1, col: 0.8 },
  picnic: { file: 'wooden_picnic_table', scale: 1 },
  lifebuoy: { file: 'lifebuoy', scale: 1 },
  crate: { file: 'wooden_crate_01', include: /^wooden_crate_01$/, scale: 1.4 },
  barrel: { file: 'Barrel_01', scale: 1, col: 0.3 },
  box: { file: 'cardboard_box_01', scale: 1.3 },
  covered: { file: 'covered_car', scale: 1.05, col: 1 },
};

export class Props {
  constructor(world, assets, mats) {
    this.world = world; this.assets = assets; this.mats = mats;
    this.group = new THREE.Group(); this.group.name = 'props';
    this.models = {}; this.chunks = [];
    this.lamps = []; this.signals = []; this.instanced = [];
  }

  async loadModels() {
    for (let [k, d] of Object.entries(PROP_DEFS)) {
      await tick();
      let g = await this.assets.gltf('props/' + d.file + '.glb').catch(x => console.warn('[game] ' + x.message));
      if (!g) continue; // a file that will not load: the street does without this kind of prop
      g.scene.updateMatrixWorld(true);
      let byMat = new Map();
      g.scene.traverse(o => {
        if (!o.isMesh || (d.include && !d.include.test(o.name) && !(o.parent && d.include.test(o.parent.name)))) {
          return;
        }
        let geo = o.geometry.clone();
        // packed places are whole numbers for -1 to 1: moved or enlarged beyond that they are cut off (the concrete barriers stood in the ground, squashed)
        const pk = geo.attributes.position; if (pk.normalized) { const F = new Float32Array(pk.count * 3); for (let i = 0; i < pk.count; i++) { F[i * 3] = pk.getX(i); F[i * 3 + 1] = pk.getY(i); F[i * 3 + 2] = pk.getZ(i); } geo.setAttribute('position', new THREE.BufferAttribute(F, 3)); }
        geo.applyMatrix4(o.matrixWorld);
        for (let a of Object.keys(geo.attributes)) {
          if (!['position', 'normal', 'uv'].includes(a)) {
            geo.deleteAttribute(a);
          }
        }
        if (!geo.attributes.uv) {
          geo.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(geo.attributes.position.count * 2), 2));
        }
        let key = o.material.uuid;
        if (!byMat.has(key)) {
          byMat.set(key, {
            mat: o.material,
            geos: [],
          });
        }
        byMat.get(key).geos.push(geo.index ? geo.toNonIndexed() : geo);
      });
      let parts = [],
        box = new THREE.Box3();
      for (let { mat: mat, geos: geos } of byMat.values()) {
        let m = mergeGeometries(geos, false);
        m.computeBoundingBox();
        box.union(m.boundingBox);
        parts.push({
          geo: m,
          mat: mat,
        });
      }
      let cx = (box.min.x + box.max.x) / 2,
        cz = (box.min.z + box.max.z) / 2,
        y0 = box.min.y;
      for (let p of parts) {
        p.geo.translate(-cx, -y0, -cz);
        p.geo.scale(d.scale, d.scale, d.scale);
        p.mat.side = 0;
        this.world.setupMaterial(p.mat);
      }
      let size = box.getSize(new THREE.Vector3()).multiplyScalar(d.scale);
      this.models[k] = {
        parts: parts,
        size: size,
        col: d.col,
      };
      if (hwPh()) {
        this.assets.gltfs.delete('props/' + d.file + '.glb');
      }
    }
    // all plants: one picture, one material (foliage.js); a pot is a prop like any other, because cars knock it over
    this.leaves = await makeFoliage(this.assets, this.world);
    this.field = new PlantField(this.leaves);
    const pot = plantGeometry(PLANTS.pot.lods[0](), 0, 1e6); pot.computeBoundingBox();
    this.street = await makeStreet(this.assets, this.world); Object.assign(this.models, streetModels(this.street));
    this.models.plant = { parts: [{ geo: pot, mat: this.leaves }], size: new THREE.Vector3(0.6, 1.3, 0.6) };
  }

  // ------------- placement -------------
  place(city, P) {
    let r2 = rng(4242);
    this.inst = new Map();
    let add = (type, x, y, z, yaw = 0, s2 = 1) => {
      let ck = Math.floor(x / CHUNK) + ',' + Math.floor(z / CHUNK) + '|' + type,
        a = this.inst.get(ck);
      if (!a) {
        this.inst.set(
          ck,
          (a = {
            type: type,
            list: [],
          }),
        );
      }
      a.list.push([x, y, z, yaw, s2]);
    };
    this.add = add;
    for (let it of P.items) {
      if (it.type === 'ac' && !it.roof) {
        if (
          !this.world.colliders.some(
            c =>
              c.kind === 'building' &&
              Math.abs(it.x - Math.sin(it.yaw) * 0.5 - c.x) < c.hx &&
              Math.abs(it.z - Math.cos(it.yaw) * 0.5 - c.z) < c.hz &&
              it.y < c.y + c.hy + 0.3,
          )
        ) {
          add('ac', it.x, it.y - 0.3, it.z, it.yaw);
        }
      } else {
        add(it.type, it.x, it.y, it.z, it.yaw);
      }
    }
    for (let b2 of city.blocks) {
      let edges = [
        {
          x0: b2.x0,
          z0: b2.z0,
          x1: b2.x1,
          z1: b2.z0,
          nx: 0,
          nz: -1,
          rd: b2.roads.n,
        },
        {
          x0: b2.x1,
          z0: b2.z0,
          x1: b2.x1,
          z1: b2.z1,
          nx: 1,
          nz: 0,
          rd: b2.roads.e,
        },
        {
          x0: b2.x1,
          z0: b2.z1,
          x1: b2.x0,
          z1: b2.z1,
          nx: 0,
          nz: 1,
          rd: b2.roads.s,
        },
        {
          x0: b2.x0,
          z0: b2.z1,
          x1: b2.x0,
          z1: b2.z0,
          nx: -1,
          nz: 0,
          rd: b2.roads.w,
        },
      ];
      for (let e2 of edges) {
        let L = Math.hypot(e2.x1 - e2.x0, e2.z1 - e2.z0),
          ux = (e2.x1 - e2.x0) / L,
          uz = (e2.z1 - e2.z0) / L,
          side = ROADTYPES[e2.rd.type].side,
          lampYaw = Math.atan2(e2.nx, e2.nz);
        for (let s = 14; s < L - 10; s += 32) {
          let x = e2.x0 + ux * s - e2.nx * 0.7,
            z = e2.z0 + uz * s - e2.nz * 0.7;
          this.lamps.push({
            x: x,
            z: z,
            yaw: lampYaw,
            h: e2.rd.type === 'avenue' ? 9.5 : 8,
          });
        }
        if (e2.rd.type !== 'avenue' && (b2.district === 'midtown' || b2.district === 'downtown')) {
          const R = this._st || (this._st = rng(777)); // shade trees in the streets of the inner city
          for (let s = 9 + R() * 6; s < L - 8; s += R.range(13, 22)) { const x = e2.x0 + ux * s - e2.nx * 0.85, z = e2.z0 + uz * s - e2.nz * 0.85; if (!this.lamps.some(l => Math.abs(l.x - x) + Math.abs(l.z - z) < 3)) P.palms.push({ x, y: 0.15, z, h: R.range(6, 9), s: R(), out: [e2.nx, e2.nz], street: true }); }
        }
        if (e2.rd.type === 'avenue' || b2.district === 'deco' || b2.district === 'collins' || b2.district === 'residential') {
          for (let s = 8 + r2() * 6; s < L - 8; s += r2.range(11, 16)) {
            let x = e2.x0 + ux * s - e2.nx * 1.4,
              z = e2.z0 + uz * s - e2.nz * 1.4;
            if (!this.lamps.some(l => Math.abs(l.x - x) + Math.abs(l.z - z) < 3)) {
              P.palms.push({
                x: x + e2.nx * 0.6,
                y: 0.15,
                z: z + e2.nz * 0.6,
                h: r2.range(8, 13),
                s: r2(),
                out: [e2.nx, e2.nz],
                avenue: e2.rd.type === 'avenue',
              });
            }
          }
        }
        if (((this._hy = -99), (this._pl = P.palms), L > 40)) {
          let s = r2.range(10, L - 10),
            Q = [...this.lamps.slice(-12), ...this._pl.slice(-30)];
          for (
            let k = 0;
            k < 4 && Q.some(q => Math.abs(q.x - (e2.x0 + ux * s - e2.nx * 0.55)) + Math.abs(q.z - (e2.z0 + uz * s - e2.nz * 0.55)) < 1.2);
            k++
          ) {
            s += s < L / 2 ? 1.4 : -1.4;
          }
          this._hy = s;
          add('hydrant', e2.x0 + ux * s - e2.nx * 0.55, 0.15, e2.z0 + uz * s - e2.nz * 0.55, lampYaw + Math.PI / 2);
          for (let s2 of [6, L - 6]) {
            if (r2() < 0.6) {
              add('trash', e2.x0 + ux * s2 - e2.nx * (side - 0.7), 0.15, e2.z0 + uz * s2 - e2.nz * (side - 0.7), lampYaw);
            }
          }
          if (r2() < 0.4) {
            let s3 = r2.range(15, L - 15);
            add('ubox', e2.x0 + ux * s3 - e2.nx * (side - 0.5), 0.15, e2.z0 + uz * s3 - e2.nz * (side - 0.5), lampYaw);
          }
          if (r2() < 0.35) {
            let s4 = r2.range(15, L - 15);
            add('bench', e2.x0 + ux * s4 - e2.nx * (side - 0.8), 0.15, e2.z0 + uz * s4 - e2.nz * (side - 0.8), lampYaw + Math.PI);
          }
          r2(); r2(); // (keeps the rest of the street as it was)
        }
        if (this.world.engine.q.drawDist > 0.6 && e2.rd.type !== 'avenue' && b2.district === 'havana') {
          let R = this._tr || (this._tr = rng(9091));
          for (let q = 10 + R() * 6; q < L - 10; q += R.range(19, 27)) {
            let x = e2.x0 + ux * q - e2.nx * 0.8,
              z = e2.z0 + uz * q - e2.nz * 0.8;
            if (!(Math.abs(q - this._hy) < 2.5 || this.lamps.some(t => Math.abs(t.x - x) + Math.abs(t.z - z) < 3.5))) {
              P.palms.push({
                x,
                y: 0.15,
                z,
                h: R.range(6, 8),
                s: R(),
                out: [e2.nx, e2.nz],
              });
            }
          }
        }
      }
    }
    for (let m of city.medians || []) {
      let along = m.x1 - m.x0 > m.z1 - m.z0,
        L = along ? m.x1 - m.x0 : m.z1 - m.z0;
      for (let s = 6; s < L - 4; s += 13) {
        P.palms.push({
          x: along ? m.x0 + s : (m.x0 + m.x1) / 2,
          y: 0.17,
          z: along ? (m.z0 + m.z1) / 2 : m.z0 + s,
          h: r2.range(9, 13),
          s: r2(),
          median: true,
        });
      }
    }
    let pr = city.promenade;
    for (let z = city.map.z0 + 10; z < city.map.z1 - 10; z += 12) {
      P.palms.push({
        x: pr.x0 + 8 + r2() * 2,
        y: 0.15,
        z: z + r2() * 4,
        h: r2.range(9, 14),
        s: r2(),
      });
      if (r2() < 0.6) {
        P.palms.push({
          x: pr.x1 - 2 - r2() * 3,
          y: 0.15,
          z: z + 5 + r2() * 4,
          h: r2.range(7, 12),
          s: r2(),
        });
      }
      if (r2() < 0.45) {
        add('bench', pr.x0 + 5.6, 0.15, z + 6, -Math.PI / 2);
      }
      if (r2() < 0.25) {
        add('trash', pr.x0 + 5.6, 0.15, z + 2, 0);
      }
    }
    for (let z = city.map.z0 + 30; z < city.map.z1 - 30; z += 38) {
      this.lamps.push({
        x: pr.x0 + 6.2,
        z: z,
        yaw: -Math.PI / 2,
        h: 6,
        promenade: true,
      });
    }
    if (this.world.engine.q.drawDist > 0.6) {
      for (let t = city.map.z0 + 24; t < city.map.z1 - 24; t += 36) {
        if ((t < -64 || t > 24) && Math.abs(t - 160) > 9) {
          this.lamps.push({
            x: city.map.x0 + 48,
            z: t,
            yaw: -Math.PI / 2,
            h: 9.5,
          });
        }
      }
    }
    for (const l of LAMPS) this.lamps.push({ ...l });
    for (const [x, z] of (P.port && P.port.lamps) || []) for (const yaw of [Math.PI / 2, -Math.PI / 2]) this.lamps.push({ x, z, yaw, h: 12 }); // light masts of the port
    plantTown(city, P, this.world, this.field, this.world.engine.q.drawDist > 0.6);
    this.palms = P.palms;
    this.bushes = P.bushes;
    for (let n2 of city.nodes) {
      if (!n2.signal) {
        continue;
      }
      let hx = n2.hx,
        hz = n2.hz;
      this.signals.push({
        n: n2,
        x: n2.x - hx - 1.6,
        z: n2.z - hz - 1.6,
        yaw: 0,
        axis: 'z',
        armLen: hx * 0.85,
      });
      this.signals.push({
        n: n2,
        x: n2.x + hx + 1.6,
        z: n2.z + hz + 1.6,
        yaw: Math.PI,
        axis: 'z',
        armLen: hx * 0.85,
      });
      this.signals.push({
        n: n2,
        x: n2.x + hx + 1.6,
        z: n2.z - hz - 1.6,
        yaw: -Math.PI / 2,
        axis: 'x',
        armLen: hz * 0.85,
      });
      this.signals.push({
        n: n2,
        x: n2.x - hx - 1.6,
        z: n2.z + hz + 1.6,
        yaw: Math.PI / 2,
        axis: 'x',
        armLen: hz * 0.85,
      });
    }
    furnish(city, P, this, this.world, this.world.engine.q.drawDist > 0.6);
  }

  // ------------- meshes -------------
  async build(colliders) {
    this.mats.m;
    let g = this.group,
      dummy = new THREE.Object3D(),
      byType = {};
    for (let { type: type, list: list } of this.inst.values()) {
      (byType[type] = byType[type] || []).push(list);
    }
    for (let [ck, { type: type, list: list }] of this.inst) {
      await tick();
      let model = this.models[type];
      if (model) {
        for (let part of model.parts) {
          let im = new THREE.InstancedMesh(part.geo, part.mat, list.length);
          for (let i2 = 0; i2 < list.length; i2++) {
            let [x, y, z, yaw, s] = list[i2];
            dummy.position.set(x, y, z);
            dummy.rotation.set(0, yaw, 0);
            dummy.scale.setScalar(s);
            dummy.updateMatrix();
            im.setMatrixAt(i2, dummy.matrix);
          }
          im.castShadow = !['ac', 'box', 'crate', 'stop', 'cone', 'cooler', 'pallet', 'trolley'].includes(type);
          im.receiveShadow = true;
          im.computeBoundingSphere();
          im.userData.far = ['hydrant', 'trash', 'ubox', 'chair', 'box', 'crate', 'barrel', 'news', 'meter', 'drum', 'pallet', 'cone', 'cooler', 'trolley', 'stop', 'pallets', 'reel', 'trolleys'].includes(type)
            ? 110
            : ['ac', 'cafe', 'plant', 'bench'].includes(type)
              ? 170
              : 400;
          im.matrixAutoUpdate = false;
          im.updateMatrix();
          g.add(im);
          this.instanced.push(im);
        }
        if (model.col) {
          for (let [x, y, z, yaw] of list) {
            let sz = model.size;
            colliders.push({
              x: x,
              y: y + sz.y / 2,
              z: z,
              hx: Math.max(sz.x, 0.3) * 0.4,
              hy: sz.y / 2,
              hz: Math.max(sz.z, 0.3) * 0.4,
              yaw: yaw,
              kind: 'prop',
              light: type !== 'covered',
            });
          }
        }
      }
    }
    if (this.still) { colliders.push(...this.still.bodies); this.stillMeshes = stillMeshes(this.still, this.street); for (const m of this.stillMeshes) g.add(m); }
    await this.buildPalms(colliders);
    await tick();
    this.buildLamps(colliders);
    await tick();
    this.buildSignals(colliders);
  }

  // trunks stand in the way of cars and people; what one sees is in this.field
  async buildPalms(colliders) {
    for (const p of this.palms) colliders.push({ x: (p.A[0] + p.B[0]) / 2, y: p.y + 2, z: (p.A[2] + p.B[2]) / 2, hx: 0.22, hy: 2, hz: 0.22, kind: 'palm', cyl: true });
    for (const g = this.field.build(); !g.next().done;) await tick();
    this.group.add(this.field.root);
  }

  buildLamps(colliders) {
    let pole = new THREE.CylinderGeometry(0.07, 0.12, 1, 8);
    pole.translate(0, 0.5, 0);
    let arm = new THREE.CylinderGeometry(0.045, 0.06, 1, 6);
    arm.rotateZ(Math.PI / 2);
    arm.translate(0.5, 0, 0);
    let head = new THREE.SphereGeometry(0.5, 12, 6);
    head.scale(0.75, 0.22, 0.38);
    let lens = new THREE.CircleGeometry(0.3, 12);
    lens.rotateX(Math.PI / 2);
    lens.scale(1.2, 1, 0.65);
    let promPole = new THREE.CylinderGeometry(0.06, 0.09, 1, 8);
    promPole.translate(0, 0.5, 0);
    let globe = new THREE.SphereGeometry(0.28, 12, 8);
    this.lampLensMat = new THREE.MeshStandardMaterial({
      color: 1118481,
      emissive: 0xffd9a8,
      emissiveIntensity: 0,
      roughness: 0.3,
    });
    this.lampLensMat.userData.clLens = true; this.lampLensMat.customProgramCacheKey = () => 'lamp-lens';
    this.world.setupMaterial(this.lampLensMat);
    let M2 = this.mats.m,
      street = this.lamps.filter(l => !l.promenade),
      prom = this.lamps.filter(l => l.promenade),
      mk = (geo, mat, list, fn) => {
        let im = new THREE.InstancedMesh(geo, mat, list.length),
          d = new THREE.Object3D();
        list.forEach((l, i) => {
          fn(d, l);
          d.updateMatrix();
          im.setMatrixAt(i, d.matrix);
        });
        im.castShadow = mat !== this.lampLensMat;
        im.receiveShadow = true;
        im.computeBoundingSphere();
        im.frustumCulled = false;
        im.layers.set(2);
        im.userData.far = 5e3;
        this.group.add(im);
        return im;
      };
    mk(pole, M2.darkmetal, street, (d, l) => {
      d.position.set(l.x, 0.15, l.z);
      d.rotation.set(0, 0, 0);
      d.scale.set(1, l.h, 1);
    });
    mk(arm, M2.darkmetal, street, (d, l) => {
      d.position.set(l.x, l.h + 0.1, l.z);
      d.rotation.set(0, l.yaw - Math.PI / 2, 0);
      d.scale.set(2.4, 1, 1);
    });
    mk(head, M2.darkmetal, street, (d, l) => {
      d.position.set(l.x + Math.sin(l.yaw) * 2.6, l.h + 0.08, l.z + Math.cos(l.yaw) * 2.6);
      d.rotation.set(0, l.yaw - Math.PI / 2, 0);
      d.scale.set(1, 1, 1);
    });
    mk(lens, this.lampLensMat, street, (d, l) => {
      d.position.set(l.x + Math.sin(l.yaw) * 2.6, l.h - 0.03, l.z + Math.cos(l.yaw) * 2.6);
      d.rotation.set(0, l.yaw - Math.PI / 2, 0);
      d.scale.set(1, 1, 1);
    });
    mk(promPole, M2.darkmetal, prom, (d, l) => {
      d.position.set(l.x, 0.15, l.z);
      d.rotation.set(0, 0, 0);
      d.scale.set(1, l.h, 1);
    });
    mk(globe, this.lampLensMat, prom, (d, l) => {
      d.position.set(l.x, l.h + 0.3, l.z);
      d.scale.set(1, 1, 1);
    });
    this.lampSpots();
    for (let l of this.lamps) {
      colliders.push({
        x: l.x,
        y: l.h / 2,
        z: l.z,
        hx: l.promenade ? 0.09 : 0.12,
        hy: l.h / 2,
        hz: l.promenade ? 0.09 : 0.12,
        kind: 'pole',
        cyl: true,
      });
    }
    this.buildBeams();
  }

  // where the light of each street lamp sits
  lampSpots() {
    for (const l of this.lamps) { const k = l.promenade ? 0 : 2.6; l.lx = l.x + Math.sin(l.yaw) * k; l.lz = l.z + Math.cos(l.yaw) * k; l.ly = l.promenade ? l.h + 0.3 : l.h - 0.1; }
  }

  // The town's own light is baked (world/citylight.js). What moves: one real spot light for the player's headlights (the plane borrows it as
  // landing light), and flat pools of light on the road in front of and behind every car that has its lamps on, all in one draw call.
  buildBeams() {
    const E = this.world.engine; this.lightPool = [];
    if (E.qualityName !== 'low' && !hwPlain()) { const s = new THREE.SpotLight(0xfff1dc, 0, 60, 0.6, 0.9, 1.5); s.castShadow = false; this.group.add(s, s.target); this.lightPool.push(s); }
    const P = new THREE.PlaneGeometry(1, 1); P.rotateX(-Math.PI / 2);
    const M = new THREE.ShaderMaterial({
      uniforms: { uI: { value: 0 } }, transparent: true, depthWrite: false, blending: 2, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
      vertexShader: 'varying vec2 vQ; varying vec3 vC; void main(){ vQ = position.xz; vC = instanceColor; gl_Position = projectionMatrix * viewMatrix * instanceMatrix * vec4(position, 1.0); }',
      fragmentShader: `uniform float uI; varying vec2 vQ; varying vec3 vC; void main(){ float k;
  if (vC.g > 0.25 * vC.r) { float d = (vQ.y + 0.5) * 22.0, x = vQ.x * 15.0, w = 0.5 + 0.21 * d; k = (exp(-(x - 0.7) * (x - 0.7) / (w * w)) + exp(-(x + 0.7) * (x + 0.7) / (w * w))) * smoothstep(0.1, 3.2, d) * (1.0 - smoothstep(9.0, 22.0, d)) / (1.0 + 0.012 * d * d) * (1.0 - smoothstep(0.38, 0.5, abs(vQ.x))); }
  else { float r = length(vQ * vec2(1.0, 1.15)); k = 1.0 - smoothstep(0.0, 0.5, r); k *= k; }
  gl_FragColor = vec4(vC * k * uI, 1.0); }`,
    });
    const B = (this.beams = new THREE.InstancedMesh(P, M, 96)); B.setColorAt(0, new THREE.Color()); B.count = 0; B.visible = false; B.frustumCulled = false; B.renderOrder = 2; B.instanceMatrix.setUsage(THREE.DynamicDrawUsage); B.instanceColor.setUsage(THREE.DynamicDrawUsage); B.matrixAutoUpdate = false; B.updateMatrix(); this.group.add(B);
  }

  buildSignals(colliders) {
    let M = this.mats.m,
      pole = new THREE.CylinderGeometry(0.11, 0.14, 6.2, 8);
    pole.translate(0, 3.1, 0);
    let arm = new THREE.CylinderGeometry(0.07, 0.09, 1, 6);
    arm.rotateZ(Math.PI / 2);
    arm.translate(0.5, 0, 0);
    let housing = new THREE.BoxGeometry(0.36, 1.1, 0.3),
      lensG = new THREE.CircleGeometry(0.11, 12);
    this.sigLensMat = new THREE.MeshStandardMaterial({
      color: 328965,
      emissive: 0xffffff,
      emissiveIntensity: 1,
      roughness: 0.25,
      toneMapped: true,
    });
    // the glow takes the lamp's own colour (red, amber, green or off); without this all three lamps shone white
    (this.sigLensMat.userData.hooks ||= []).push((sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n#ifdef USE_COLOR\n totalEmissiveRadiance *= vColor.rgb;\n#elif defined(USE_INSTANCING_COLOR)\n totalEmissiveRadiance *= vColor.rgb;\n#endif'); });
    this.sigLensMat.customProgramCacheKey = () => 'signal lens'; // or three.js would reuse another material's program
    this.world.setupMaterial(this.sigLensMat);
    let S = this.signals,
      N = S.length,
      d2 = new THREE.Object3D(),
      ip = new THREE.InstancedMesh(pole, M.darkmetal, N),
      ia = new THREE.InstancedMesh(arm, M.darkmetal, N),
      ih = new THREE.InstancedMesh(housing, M.darkmetal, N * 2),
      lenses = [0, 1, 2].map(() => new THREE.InstancedMesh(lensG, this.sigLensMat, N * 2));
    S.forEach((s2, i2) => {
      d2.position.set(s2.x, 0.15, s2.z);
      d2.rotation.set(0, s2.yaw, 0);
      d2.scale.set(1, 1, 1);
      d2.updateMatrix();
      ip.setMatrixAt(i2, d2.matrix);
      let ax = Math.cos(s2.yaw),
        az = -Math.sin(s2.yaw);
      d2.position.set(s2.x, 6, s2.z);
      d2.rotation.set(0, s2.yaw, 0);
      d2.scale.set(s2.armLen, 1, 1);
      d2.updateMatrix();
      ia.setMatrixAt(i2, d2.matrix);
      for (let k = 0; k < 2; k++) {
        let off = k === 0 ? s2.armLen * 0.55 : s2.armLen * 0.95,
          hx = s2.x + ax * off,
          hz = s2.z + az * off;
        d2.position.set(hx, 5.55, hz);
        d2.rotation.set(0, s2.yaw, 0);
        d2.scale.set(1, 1, 1);
        d2.updateMatrix();
        ih.setMatrixAt(i2 * 2 + k, d2.matrix);
        for (let c = 0; c < 3; c++) {
          let fx = -Math.sin(s2.yaw) * 0.16,
            fz = -Math.cos(s2.yaw) * 0.16;
          d2.position.set(hx + fx, 5.92 - c * 0.36, hz + fz);
          d2.rotation.set(0, s2.yaw + Math.PI, 0);
          d2.updateMatrix();
          lenses[c].setMatrixAt(i2 * 2 + k, d2.matrix);
          lenses[c].setColorAt(i2 * 2 + k, new THREE.Color(0, 0, 0));
        }
      }
      colliders.push({
        x: s2.x,
        y: 3,
        z: s2.z,
        hx: 0.15,
        hy: 3,
        hz: 0.15,
        kind: 'pole',
        cyl: true,
      });
    });
    for (let m of [ip, ia, ih, ...lenses]) {
      m.layers.set(2);
      m.castShadow = m.material !== this.sigLensMat;
      m.receiveShadow = true;
      m.computeBoundingSphere();
      m.frustumCulled = false;
      this.group.add(m);
    }
    this.sigLenses = lenses;
  }

  // traffic light colours from the junction controllers (state per signal: 0 red, 1 amber, 2 green)
  updateSignals(stateOf) {
    if (!this.sigLenses) return;
    const R = new THREE.Color(5, 0.15, 0.05), A = new THREE.Color(5, 2.0, 0.05), G = new THREE.Color(0.1, 4, 1.6), off = new THREE.Color(0.02, 0.02, 0.02);
    this.signals.forEach((s, i) => {
      const st = stateOf(s.n, s.axis);
      for (let k = 0; k < 2; k++) {
        this.sigLenses[0].setColorAt(i * 2 + k, st === 0 ? R : off);
        this.sigLenses[1].setColorAt(i * 2 + k, st === 1 ? A : off);
        this.sigLenses[2].setColorAt(i * 2 + k, st === 2 ? G : off);
      }
    });
    for (const l of this.sigLenses) l.instanceColor.needsUpdate = true;
  }

  // night: lamp lenses glow (each lamp starts at its own moment, see clLamp in citylight.js), cars throw light on the road
  updateLights(camPos, on, night) {
    this.lampLensMat.emissiveIntensity = 0.04 + 9 * on; if (HWX.g) on = HWX.g.sky.dusk ?? on; // from here on it is about cars: they have light in a power cut too
    const B = this.beams, g = HWX.g, spot = this.lightPool[0]; if (!B || !g || !g.vehicles) return;
    const own = g.player && g.player.state === 'car' ? g.player.vehicle : null; let n = 0, lead = 0;
    if (on > 0.02) for (const v of g.vehicles.list) {
      if (n > 92) break; const L = v.model && v.model.lights; if (!L || v.stowed || v.dead || L.head.emissiveIntensity < 3 || !v.T) continue;
      const p = v.group.position, dx = p.x - camPos.x, dz = p.z - camPos.z, far = Math.hypot(dx, dz); if (far > 150) continue;
      if (v.model.fleet) { if (v === own) lead = Math.min(1, on) * (L.head.emissiveIntensity / 7); continue; } // their light on the road comes from entities/carfx.js
      const e = v.group.matrixWorld.elements; if (e[5] < 0.8) continue; const fl = Math.hypot(e[8], e[10]) || 1, fx = e[8] / fl, fz = e[10] / fl, half = v.T.L / 2, k = Math.min(1, (150 - far) / 40) * on * (L.head.emissiveIntensity / 7);
      this.beam(n++, p.x + fx * (half + 10.2), p.y + 0.035, p.z + fz * (half + 10.2), fx, fz, 14, 21, 0.1 * k, 0.09 * k, 0.074 * k);
      const r = (L.tail.emissiveIntensity / 8) * k; if (r > 0.05 && far < 90) this.beam(n++, p.x - fx * (half + 1.5), p.y + 0.035, p.z - fz * (half + 1.5), fx, fz, 4.6, 4.4, 0.34 * r, 0.012 * r, 0.006 * r);
      if (v === own) lead = k;
    }
    B.count = n; B.visible = n > 0; B.material.uniforms.uI.value = 1; if (n) { B.instanceMatrix.needsUpdate = true; B.instanceColor.needsUpdate = true; }
    if (spot) {
      spot.intensity = 0; spot.distance = 60; spot.angle = 0.4; spot.penumbra = 1;
      if (lead > 0) { const e = own.group.matrixWorld.elements, h = own.T.L / 2 - 0.1, x = e[12] + e[8] * h, y = e[13] + e[9] * h + 0.72, z = e[14] + e[10] * h; spot.position.set(x, y, z); spot.target.position.set(x + e[8] * 20, y + e[9] * 20 - 0.9, z + e[10] * 20); spot.target.updateMatrixWorld(); spot.intensity = 210 * lead * (0.4 + 0.6 * night); }
    }
  }
  // the nearest car with its siren on throws red and blue light on the street; it borrows the last effect light while no shot or blast needs it
  updateSiren(camPos, on) {
    const g = HWX.g, F = g && g.fx && g.fx.lights, q = F && F[F.length - 1]; if (!q || q.t > 0) return; let best = null, bd = 75 * 75;
    for (const v of g.vehicles.list) if (v.siren && !v.dead && !v.stowed) { const d = v.group.position.distanceToSquared(camPos); if (d < bd) { bd = d; best = v; } }
    if (!best) { if (q.siren) { q.l.intensity = 0; q.siren = false; } return; }
    const red = Math.sin((performance.now() / 1e3) * 17) > 0, e = best.group.matrixWorld.elements, s = red ? 0.32 : -0.32; q.siren = true; q.l.distance = 34; q.l.color.setRGB(red ? 1 : 0.05, red ? 0.05 : 0.14, red ? 0.04 : 1); q.l.intensity = 12 + 78 * on;
    q.l.position.set(e[12] + e[0] * s, e[13] + best.T.H + 0.55, e[14] + e[2] * s);
  }
  beam(i, x, y, z, fx, fz, w, l, r, g, b) { const B = this.beams, m = B.instanceMatrix.array, o = i * 16, c = B.instanceColor.array; m[o] = fz * w; m[o + 2] = -fx * w; m[o + 5] = 1; m[o + 8] = fx * l; m[o + 10] = fz * l; m[o + 12] = x; m[o + 13] = y; m[o + 14] = z; m[o + 15] = 1; c[i * 3] = r; c[i * 3 + 1] = g; c[i * 3 + 2] = b; }

  // hide small props far away
  updateVisibility(camPos, drawDist) {
    for (const im of this.instanced) {
      const s = im.boundingSphere; if (!s) continue;
      const d = Math.hypot(s.center.x - camPos.x, s.center.z - camPos.z) - s.radius;
      im.visible = d < (im.userData.far || 400) * drawDist;
    }
    for (const m of this.stillMeshes || []) m.visible = m.geometry.boundingBox.distanceToPoint(camPos) < m.hwFar * drawDist;
  }
}
