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
import { beachLife } from './beachlife.js';
import { rng } from '../core/utils.js';
import { HWX } from '../core/hooks.js';
import { layDecals } from './ground.js';
import { planPort } from './port.js';
import { terminalPark, workYards } from './carparks.js';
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
    planPort(cb, colliders, P2, cb.rich); terminalPark(P2, rng(3107), cb.rich); workYards(P2, cb.rich);
    layDecals(city, cb, P2, cb.rich);
    const sand = await makeSand(this.assets, this);
    for (const g of [buildBeach(this.group, sand), buildEdges(this.group, sand)]) while (!g.next().done) await tick();
    if (cb.rich) P2.sg.flat(sideFrame(-798, -38, -784, -2, 'e'), 13, 23, -0.1, 6.75, 8.15, SIGNS.hotel.find((s) => s[4] === 'SOLANA FREIGHT'), 2);
    let beach = buildBeachProps(cb, colliders, rng(77));
    P2.umbrellas.push(...beach.umbrellas);
    { const own = new ChunkedBuilder(150); beachLife({ get: (x, z, key) => own.get(0, z, key) }, colliders, P2, beach, cb.rich); this.sandLife = own.emit(this.group, { vcolor: M.vcolor }).map((m) => ({ m, c: m.geometry.boundingSphere.center, r: m.geometry.boundingSphere.radius })); }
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
      for (const f of P2.fountains) for (const [r, y] of [[f.r - 0.36, 0.47], [(1.1 * f.r) / 3, 1.42], [(0.55 * f.r) / 3, 2.23]]) { const g = new THREE.CircleGeometry(r, 24); g.rotateX(-Math.PI / 2); g.translate(f.x, f.y + y, f.z); P.push(g); }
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
    HWX.townNotes = { ...Object.fromEntries(['decks', 'crowns', 'yards', 'trees', 'palms', 'gasLots', 'parkLots', 'lotMasts', 'lotBoards'].map((k) => [k, P2[k] || []])), port: P2.port, roofItems: [...P2.items.filter((i) => i.type === 'ac' && i.roof).map((i) => [i.x, i.y, i.z, 0.9]), ...P2.tanks.map((t) => [t.x, t.y, t.z, 1.8])] }; // for features/west/topside.js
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
    for (const u of P.umbrellas) if (!u.own) umbrella(cb.get(u.x, u.z, 'vcolor'), u);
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
    // fountains: a basin with a broad rim, a foot, two bowls one above the other; the water comes with the pools
    for (const f of P.fountains) {
      const g = cb.get(f.x, f.z, 'white'), n = 24, C = (r, y, i) => [f.x + Math.cos((i / n) * Math.PI * 2) * r, f.y + y, f.z + Math.sin((i / n) * Math.PI * 2) * r], ring = (r0, y0, r1, y1) => { for (let i = 0; i < n; i++) { const a = C(r0, y0, i + 1), b = C(r0, y0, i); g.quad(a, b, C(r1, y1, i), C(r1, y1, i + 1), [i * 0.5, y0, i * 0.5 + 0.5, y0, i * 0.5 + 0.5, y1, i * 0.5, y1]); } };
      ring(f.r, 0, f.r, 0.5); ring(f.r, 0.5, f.r + 0.08, 0.52); ring(f.r + 0.08, 0.52, f.r + 0.08, 0.62); ring(f.r + 0.08, 0.62, f.r - 0.4, 0.62); ring(f.r - 0.4, 0.62, f.r - 0.35, 0.05);
      const k = f.r / 3; ring(0.62 * k, 0.05, 0.3 * k, 0.5); ring(0.3 * k, 0.5, 0.24 * k, 1.0); ring(0.24 * k, 1.0, 1.2 * k, 1.38); ring(1.2 * k, 1.38, 1.2 * k, 1.46); ring(1.2 * k, 1.46, 1.08 * k, 1.46); ring(1.08 * k, 1.46, 0.2 * k, 1.28); ring(0.2 * k, 1.28, 0.15 * k, 1.95); ring(0.15 * k, 1.95, 0.62 * k, 2.2); ring(0.62 * k, 2.2, 0.62 * k, 2.26); ring(0.62 * k, 2.26, 0.54 * k, 2.26); ring(0.54 * k, 2.26, 0.09, 2.14); ring(0.09, 2.14, 0.03, 2.5);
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
    for (const q of this.sandLife || []) { const d = Math.hypot(q.c.x - camPos.x, q.c.y - camPos.y, q.c.z - camPos.z) - q.r; q.m.visible = d < 330 * this.engine.q.drawDist; q.m.castShadow = d < 12; }
    if (this.nature) this.nature.update(dt, camPos);
    this.light.update(dt, sky);
    this.props.updateLights(camPos, on, sky.night); this.props.updateSiren(camPos, on);
    this.props.updateVisibility(camPos, this.engine.q.drawDist);
  }
}
