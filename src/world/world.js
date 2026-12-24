import * as THREE from 'three';
import { generateCity, MAP } from './citygen.js';
import { buildGround } from './citymesh.js';
import { buildBeach, buildEdges, makeSand } from './beach.js';
import { buildBuildings } from './buildings.js';
import { Materials } from './materials.js';
import { Props } from './props.js';
import { ChunkedBuilder, GB } from './geom.js';
import { makeWater, buildSea } from './ocean.js';
import { buildBeachProps, umbrella } from './beachkit.js';
import { rng } from '../core/utils.js';
import { HWX } from '../core/hooks.js';
import { layDecals } from './ground.js';
import { SignSet, sideFrame } from './wallkit.js';
import { SIGNS } from './sign-atlas.js';
import { hwFlk } from '../entities/carmodels.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { hwPh } from '../core/vendor-hooks.js';
import { CityLight } from './citylight.js';
import { Nature } from './nature.js';
import { LawnMap, Blades } from './lawn.js';
import { tick } from '../core/boot.js'; // short pauses while building, so the loading screen stays alive

// Builds the whole island: layout -> meshes -> colliders, and keeps shared shader uniforms.
export class World {
  constructor(engine, assets, sky, physics) {
    this.engine = engine; this.assets = assets; this.sky = sky; this.physics = physics;
    this.uniforms = { uTime: { value: 0 }, uNight: { value: 0 }, uNeon: { value: 1 }, uDay: { value: 1 }, uHour: { value: 12 } };
    this.setup = new Set(); this.light = new CityLight(this); // baked light of the town, part of every lit shader
    sky.openAt = (p) => this.light.open(p); sky.shadeAt = (p) => this.light.shade(p);
    this.group = new THREE.Group(); this.group.name = 'city';
    engine.scene.add(this.group);
  }

  // every lit material goes through here: cascaded shadows + our own shader hooks
  setupMaterial(m) {
    if (!m || this.setup.has(m)) return;
    this.setup.add(m);
    this.applySetup(m);
  }
  applySetup(m) {
    this.sky.csm.setupMaterial(m);
    const csmHook = m.onBeforeCompile;
    const hooks = (m.userData.hooks || []).filter((h) => typeof h === 'function'); // (a cloned material has only empty copies of them)
    m.onBeforeCompile = (sh, r) => { csmHook.call(m, sh, r); for (const h of hooks) h(sh, r); this.light.hook(sh, m); };
    m.needsUpdate = true;
  }
  resetupAll() {
    let q = !(this.engine && this.engine.qualityName === 'low');
    for (let m of this.setup) {
      if (m.userData.hwP) {
        m.normalMap = q ? hwFlk() : null;
        m.normalScale.setScalar(m.userData.hwB ? 0 : m.metalness > 0.3 ? 0.14 : 0.04);
      }
      this.applySetup(m);
    }
  }
  releaseMaterial(m) { if (!m) return; this.setup.delete(m); if (this.sky.csm && this.sky.csm.shaders) this.sky.csm.shaders.delete(m); m.dispose(); }

  async build(onStatus) {
    let t0 = performance.now(),
      city = (this.city = generateCity(7));
    const crop = new URLSearchParams(location.search).get('crop'); // tests only: "x,z,radius" builds just the lots around one spot
    if (crop) {
      const [cx, cz, R] = crop.split(',').map(Number);
      city.lots = city.lots.filter(L => L.x1 > cx - R && L.x0 < cx + R && L.z1 > cz - R && L.z0 < cz + R);
    }
    if (onStatus) {
      onStatus('Laying the streets…');
    }
    let mats = (this.mats = new Materials(this.assets, this));
    await mats.init();
    let M = mats.m,
      water = await makeWater(this.assets, this, {}),
      poolMat = await makeWater(this.assets, this, {
        pool: true,
      });
    water.userData.clSea = true;
    this.neonMat = new THREE.MeshBasicMaterial({
      vertexColors: true,
      toneMapped: false,
    });
    this.neonMat.onBeforeCompile = sh => {
      sh.uniforms.uNeon = this.uniforms.uNeon;
      // a tube never gets thinner than a pixel of the picture (it would fall apart into dashes), only weaker
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float hwPx; varying float vThin;').replace('#include <begin_vertex>', '#include <begin_vertex>\n{ float w = max(0.0, 0.62 * hwPx * distance((modelMatrix * vec4(position, 1.0)).xyz, cameraPosition) - 0.032); transformed += normal * w; vThin = max(0.45, 0.032 / (0.032 + w)); }');
      sh.fragmentShader = sh.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
uniform float uNeon; varying float vThin;`,
        )
        .replace(
          '#include <dithering_fragment>',
          `#include <dithering_fragment>
gl_FragColor.rgb *= uNeon * vThin;`,
        );
    };
    let materials = {
        road: M.asphalt,
        walk: M.sidewalk,
        curb: M.curb,
        concrete: M.concrete,
        grass: M.grass,
        pavers: M.pavers,
        paint: M.paint,
        facade: M.facade,
        roof: M.roofFlat,
        white: M.white,
        vcolor: M.vcolor,
        clay: M.clay,
        terrazzo: M.terrazzo,
        darkmetal: M.darkmetal,
        metal: M.metal,
        neon: this.neonMat,
        planks: M.planks,
        glass: M.glass,
        corrugated: ((M.corrugated.vertexColors = true), M.corrugated),
      },
      colliders = (this.colliders = []),
      cb = new ChunkedBuilder(400);
    cb.rich = this.engine.q.drawDist > 0.6;
    await tick();
    buildGround(city, cb, colliders);
    await tick();
    if (onStatus) {
      onStatus('Raising buildings…');
    }
    let P2 = (this.P = {
      neon: [],
      signs: [],
      items: [],
      umbrellas: [],
      awnings: [],
      tanks: [],
      beacons: [],
      palms: [],
      pools: [],
      hedges: [],
      parkedCars: [],
      fountains: [],
      parks: [],
      canopies: [],
      sg: new SignSet(), // signs and stickers
      aw: new SignSet(), // awnings and railings: the same picture, but they throw shadows
      doors: [], // shop doors one can knock at: x, z, facing nx, nz, type, closing hour (features/interiors2.js)
      beds: [], shutters: [], decals: [], graffiti: [], spill: [], // where the ground and wall decals may go
    });
    await buildBuildings(city, cb, colliders, P2, tick);
    layDecals(city, cb, P2, cb.rich);
    const sand = await makeSand(this.assets, this);
    for (const g of [buildBeach(this.group, sand), buildEdges(this.group, sand)]) while (!g.next().done) await tick();
    if (cb.rich) {
      let R = rng(5150),
        C = [
          [0.75, 0.25, 0.18],
          [0.2, 0.38, 0.68],
          [0.2, 0.55, 0.35],
          [0.9, 0.5, 0.18],
          [0.7, 0.72, 0.74],
          [0.15, 0.55, 0.6],
          [0.92, 0.92, 0.9],
          [0.5, 0.16, 0.16],
          [0.9, 0.75, 0.2],
        ],
        B = (x, y, z, w, h, beach, k, o) => cb.get(Math.max(x, MAP.x0 + 1), z, k).box(x, y, z, w, h, beach, o);
      for (let z0 = MAP.z0 + 25; z0 < MAP.z1 - 75; z0 += 78) {
        if ((z0 + 62 > -75 && z0 < 35) || Math.abs(z0 + 31 - 640) < 42 || (z0 + 62 > 144 && z0 < 176) || R() < 0.2) { // (free: airfield road, bridge, the road to Isla Brava)
          continue;
        }
        for (let b of [-783.5, -764.5]) {
          for (let k = 0; k < 4; k++) {
            let x = b + (k - 1.5) * 2.6;
            for (let w = 0; w < 4; w++) {
              if (R() < 0.2) {
                continue;
              }
              let L = R() < 0.7 ? 12.2 : 6.1,
                z = z0 + w * 15 + L / 2,
                H = 1 + Math.floor(R() * R() * 3.4);
              for (let j = 0; j < H; j++) {
                B(x, 1.44 + j * 2.6, z, 2.44, 2.58, L, 'corrugated', R.pick(C));
              }
              colliders.push({
                x,
                y: 0.15 + H * 1.3,
                z,
                hx: 1.22,
                hy: H * 1.3,
                hz: L / 2,
                kind: 'building',
              });
            }
          }
        }
      }
      for (let z of [-560, 180, 600]) {
        let k = R.pick([
          [0.8, 0.18, 0.14],
          [0.15, 0.3, 0.6],
          [0.9, 0.62, 0.12],
        ]);
        for (let x of [-798.5, -790.5]) {
          for (let s of [-7, 7]) {
            B(x, 19.15, z + s, 1, 38, 1, 'vcolor', k);
            colliders.push({
              x,
              y: 19.15,
              z: z + s,
              hx: 0.5,
              hy: 19,
              hz: 0.5,
              kind: 'building',
            });
          }
          B(x, 38.1, z, 1.2, 1.2, 15, 'vcolor', k);
        }
        for (let s of [-7, 7]) {
          B(-794.5, 12, z + s, 9, 1, 1, 'vcolor', k);
        }
        B(-807.5, 39.3, z, 65, 2.2, 3.2, 'vcolor', k);
        B(-784, 42.2, z, 9, 3.6, 6, 'vcolor', [0.92, 0.92, 0.9]);
        B(-820, 37.5, z, 3, 1.4, 3.6, 'vcolor', [0.2, 0.2, 0.22]);
      }
      for (let z = MAP.z0 + 8; z < MAP.z1 - 8; z += z === -96 ? 32 : 16) {
        if (z > 148 && z < 172) continue;
        B(-799.2, 0.5, z, 0.32, 0.7, 0.32, 'darkmetal');
        colliders.push({
          x: -799.2,
          y: 0.5,
          z,
          hx: 0.16,
          hy: 0.35,
          hz: 0.16,
          kind: 'pole',
          cyl: true,
        });
      }
      B(-791, 4.65, -20, 14, 9, 36, 'corrugated', [0.8, 0.82, 0.84]);
      B(-783.95, 2.9, -20, 0.1, 5.5, 10, 'darkmetal');
      colliders.push({
        x: -791,
        y: 4.65,
        z: -20,
        hx: 7,
        hy: 4.5,
        hz: 18,
        kind: 'building',
      });
      P2.sg.flat(sideFrame(-798, -38, -784, -2, 'e'), 13, 23, -0.06, 6.6, 8, SIGNS.hotel.find((s) => s[4] === 'SOLANA FREIGHT'), 2);
    }
    let beach = buildBeachProps(cb, colliders, rng(77));
    P2.umbrellas.push(...beach.umbrellas);
    this.beach = beach;
    await tick();
    this.buildDetails(cb, P2, colliders);
    await tick();
    this.lawns = new LawnMap(cb, colliders, P2.pools);
    cb.emit(this.group, materials);
    await tick();
    this.sea = buildSea(this, water);
    this.group.add(this.sea);
    this.nature = new Nature(this);
    {
      let P = [];
      for (let p of P2.pools) {
        let g = new THREE.PlaneGeometry(p.x1 - p.x0, p.z1 - p.z0);
        g.rotateX(-Math.PI / 2);
        g.translate((p.x0 + p.x1) / 2, p.y + 0.01, (p.z0 + p.z1) / 2);
        P.push(g);
      }
      let m = P.length ? mergeGeometries(P) : null;
      if (m) {
        let t = new THREE.Mesh(m, poolMat);
        t.receiveShadow = true;
        this.group.add(t);
      }
    }
    if (onStatus) {
      onStatus('Planting palms…');
    }
    let props = (this.props = new Props(this, this.assets, mats));
    await props.loadModels();
    props.place(city, P2);
    HWX.townNotes = { ...Object.fromEntries(['decks', 'crowns', 'yards', 'trees', 'palms', 'gasLots', 'parkLots'].map((k) => [k, P2[k] || []])), roofItems: [...P2.items.filter((i) => i.type === 'ac' && i.roof).map((i) => [i.x, i.y, i.z, 0.9]), ...P2.tanks.map((t) => [t.x, t.y, t.z, 1.8])] }; // for features/west/topside.js
    await props.build(colliders);
    this.group.add(props.group);
    this.blades = new Blades(props.leaves, this.lawns);
    this.group.add(this.blades.root);
    await tick();
    this.buildSigns(P2);
    for (const m of this.group.children) if (m.userData.key === 'paint') m.userData.treatAsOpaque = true; // flat pictures: no extra ambient-occlusion passes for them
    await tick();
    if (onStatus) {
      onStatus('Solid ground…');
    }
    await this.physics.addStatic(colliders);
  }

  buildDetails(cb, P, colliders) {
    // neon tubes
    for (const t of P.neon) {
      const g = cb.get(t.a[0], t.a[2], 'neon');
      const dx = t.b[0] - t.a[0], dy = t.b[1] - t.a[1], dz = t.b[2] - t.a[2], L = Math.hypot(dx, dy, dz);
      const c = t.c.map((v) => v * (t.w ? 4 : 5));
      // a thin square tube, good enough at street distance with bloom
      const w = t.w || 0.032;
      const up = Math.abs(dy) > 0.9 * L;
      const ox = up ? w : 0, oz = up ? 0 : w, oy = up ? 0 : w;
      g.quad([t.a[0] - ox, t.a[1] - oy, t.a[2] - oz], [t.b[0] - ox, t.b[1] - oy, t.b[2] - oz], [t.b[0] + ox, t.b[1] + oy, t.b[2] + oz], [t.a[0] + ox, t.a[1] + oy, t.a[2] + oz], [0, 0, 1, 0, 1, 1, 0, 1], c);
      g.quad([t.a[0] + ox, t.a[1] + oy, t.a[2] + oz], [t.b[0] + ox, t.b[1] + oy, t.b[2] + oz], [t.b[0] - ox, t.b[1] - oy, t.b[2] - oz], [t.a[0] - ox, t.a[1] - oy, t.a[2] - oz], [0, 0, 1, 0, 1, 1, 0, 1], c);
      const ox2 = up ? 0 : 0, oz2 = up ? w : 0, oy2 = up ? 0 : 0;
      if (up) {
        g.quad([t.a[0], t.a[1], t.a[2] - w], [t.b[0], t.b[1], t.b[2] - w], [t.b[0], t.b[1], t.b[2] + w], [t.a[0], t.a[1], t.a[2] + w], [0, 0, 1, 0, 1, 1, 0, 1], c);
        g.quad([t.a[0], t.a[1], t.a[2] + w], [t.b[0], t.b[1], t.b[2] + w], [t.b[0], t.b[1], t.b[2] - w], [t.a[0], t.a[1], t.a[2] - w], [0, 0, 1, 0, 1, 1, 0, 1], c);
      }
    }
    // beach and cafe umbrellas
    for (const u of P.umbrellas) umbrella(cb.get(u.x, u.z, 'vcolor'), u);
    // rooftop water tanks
    for (const t of P.tanks) {
      const g = cb.get(t.x, t.z, 'planks'), R = 1.6, H = 3.4, n = 12;
      for (let i = 0; i < n; i++) {
        const a0 = (i / n) * Math.PI * 2, a1 = ((i + 1) / n) * Math.PI * 2;
        g.wall(t.x + Math.cos(a1) * R, t.z + Math.sin(a1) * R, t.x + Math.cos(a0) * R, t.z + Math.sin(a0) * R, t.y + 2, t.y + 2 + H, i * 0.84);
      }
      const k = cb.get(t.x, t.z, 'darkmetal');
      for (const [ox, oz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) k.box(t.x + ox, t.y + 1, t.z + oz, 0.15, 2, 0.15);
      k.box(t.x, t.y + 2 + H + 0.3, t.z, 3.2, 0.6, 3.2);
    }
    // fountains
    for (const f of P.fountains) {
      const g = cb.get(f.x, f.z, 'white'), n = 20;
      for (let i = 0; i < n; i++) {
        const a0 = (i / n) * Math.PI * 2, a1 = ((i + 1) / n) * Math.PI * 2;
        g.wall(f.x + Math.cos(a1) * f.r, f.z + Math.sin(a1) * f.r, f.x + Math.cos(a0) * f.r, f.z + Math.sin(a0) * f.r, f.y, f.y + 0.6);
        g.wall(f.x + Math.cos(a0) * (f.r - 0.35), f.z + Math.sin(a0) * (f.r - 0.35), f.x + Math.cos(a1) * (f.r - 0.35), f.z + Math.sin(a1) * (f.r - 0.35), f.y, f.y + 0.6);
      }
      g.box(f.x, f.y + 1.2, f.z, 0.6, 2.4, 0.6);
      (this.fountains = this.fountains || []).push(f);
    }
    // gas station canopy light panels
    for (const c of P.canopies) cb.get(c.x, c.z, 'neon').hrect(c.x - c.w / 2, c.z - c.d / 2, c.x + c.w / 2, c.z + c.d / 2, c.y, [3.2, 3.1, 2.9], true);
    // aircraft warning beacons on towers
    for (const b of P.beacons) cb.get(b.x, b.z, 'neon').box(b.x, b.y, b.z, 0.35, 0.35, 0.35, [8, 0.3, 0.2]);
  }

  // signs, stickers, awnings and railings: two meshes with one material and one picture (tex/signs.webp)
  buildSigns(P) { const m = this.mats.m.signs; this.group.add(P.sg.mesh(m, 'signs', false), P.aw.mesh(m, 'awnings', true)); }

  update(dt, camPos) {
    this.uniforms.uTime.value += dt;
    const sky = this.sky, on = sky.lamps;
    this.uniforms.uNight.value = Math.max(sky.night, on * 0.9);
    this.uniforms.uDay.value = Math.min(1, sky.lum * 1.2);
    this.uniforms.uHour.value = sky.hour;
    this.uniforms.uNeon.value = 0.12 + on * 0.66;
    if (this.nature) this.nature.update(dt, camPos);
    this.light.update(dt, sky);
    this.props.updateLights(camPos, on, sky.night); this.props.updateSiren(camPos, on);
    this.props.updateVisibility(camPos, this.engine.q.drawDist);
  }
}
