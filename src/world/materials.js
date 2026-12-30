import * as THREE from 'three';
import { makeFacadeMaterial, weather } from './facade.js';
import { makeSignMaterial } from './wallkit.js';
import { groundMaterial, makeDecalMaterial } from './ground.js';
import { makeLawn } from './lawn.js';

// Physically based materials from Poly Haven scans, plus the procedural facade shader
// (windows with parallax room interiors, storefronts, curtain walls) used by every building.
export class Materials {
  constructor(assets, world) {
    this.assets = assets; this.world = world; this.m = {};
  }

  async tex(name, kind, scale = 1) {
    const t = await this.assets.texture(`tex/${name}_${kind}.webp`, { srgb: kind === 'diff' });
    return t;
  }

  async pbr(name, { ground = -1, scale = 2, color = 0xffffff, rough = 1, normalScale = 1, metal = 0, worn = 0 } = {}) {
    const [d, n, a] = await Promise.all([this.tex(name, 'diff'), this.tex(name, 'nor'), this.tex(name, 'arm')]);
    const rep = 1 / scale;
    const mk = (t) => { const c = t.clone(); c.repeat.set(rep, rep); c.needsUpdate = true; return c; };
    const m = new THREE.MeshStandardMaterial({ map: mk(d), normalMap: mk(n), roughnessMap: mk(a), metalnessMap: mk(a), aoMap: mk(a), aoMapIntensity: 0.8, color, roughness: rough, metalness: metal ? 1 : 0, normalScale: new THREE.Vector2(normalScale, normalScale) });
    if (!metal) m.metalnessMap = null;
    m.defines.HW_ARM = ''; // shade, gloss and metal are three colours of one picture: read once (world/leanlight.js)
    if (ground >= 0) groundMaterial(m, ground, this.world, await this.assets.texture('tex/grime.webp', { srgb: false }), ground ? null : await this.assets.texture('tex/asphalt_02_diff.webp'));
    if (worn) weather(m, await this.assets.texture('tex/grime.webp', { srgb: false }), { key: 'worn', amount: 1.5, rust: worn }); // sheds, hangars and containers stand by the salt water
    this.world.setupMaterial(m);
    return m;
  }

  async init() {
    let P = (n, o) => this.pbr(n, o),
      [asphalt, asphalt2, sidewalk, curb, concrete, grass, planks, roof, clay, terrazzo, pavers, container, corrugated] =
        await Promise.all([
          P('asphalt_01', {
            scale: 3.2,
            rough: 1,
            ground: 0,
          }),
          P('asphalt_02', {
            scale: 3,
          }),
          P('brushed_concrete_03', {
            scale: 2.2,
            ground: 1,
          }),
          P('brushed_concrete_03', {
            scale: 1.3,
            ground: 2,
          }),
          P('concrete_floor_worn_001', {
            scale: 3,
            ground: 3,
          }),
          makeLawn(this.assets, this.world),
          P('brown_planks_05', {
            scale: 2,
          }),
          P('bitumen', {
            scale: 6,
          }),
          P('clay_roof_tiles', {
            scale: 3,
          }),
          P('terrazzo_tiles', {
            scale: 2,
          }),
          P('herringbone_pavement_02', {
            scale: 2.5,
            ground: 4,
          }),
          P('container_side', {
            scale: 2.4,
          }),
          P('corrugated_iron', {
            scale: 1.2,
            worn: 0.75,
          }),
        ]);
    Object.assign(this.m, {
      asphalt: asphalt,
      asphalt2: asphalt2,
      sidewalk: sidewalk,
      curb: curb,
      concrete: concrete,
      grass: grass,
      planks: planks,
      roof: roof,
      clay: clay,
      terrazzo: terrazzo,
      pavers: pavers,
      container: container,
      corrugated: corrugated,
    });
    // one picture each: wall surfaces, rooms behind windows, signs, dirt (made by the scripts in tools/art)
    const pic = (n, o) => this.assets.texture(`tex/${n}.webp`, o), [wallD, wallN, rooms, signs, grime] = await Promise.all([pic('walls_diff'), pic('walls_nor', { srgb: false }), pic('rooms', { repeat: false }), pic('signs', { repeat: false }), pic('grime', { srgb: false })]);
    this.grime = grime;
    this.m.paint = makeDecalMaterial(await this.assets.texture('tex/decals.webp', { repeat: false }), grime, this.world); // road paint and every flat picture on streets and walls
    this.m.metal = new THREE.MeshStandardMaterial({
      color: 9080208,
      roughness: 0.45,
      metalness: 0.8,
    });
    this.world.setupMaterial(this.m.metal);
    this.m.darkmetal = new THREE.MeshStandardMaterial({
      color: 2763822,
      roughness: 0.55,
      metalness: 0.6,
    });
    this.world.setupMaterial(this.m.darkmetal);
    this.m.white = new THREE.MeshStandardMaterial({
      color: 0xe3e0d8,
      roughness: 0.75,
    });
    this.world.setupMaterial(weather(this.m.white, grime, { key: 1 }));
    this.m.trim = this.m.white; // cornices, sills, roof kit: instanced boxes with their own colours
    this.m.vcolor = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.8,
    });
    this.world.setupMaterial(weather(this.m.vcolor, grime, { key: 1 }));
    this.m.glass = new THREE.MeshStandardMaterial({
      color: 658962,
      roughness: 0.05,
      metalness: 0,
      envMapIntensity: 1.3,
    });
    this.world.setupMaterial(this.m.glass);
    this.m.emissive = new THREE.MeshBasicMaterial({
      vertexColors: true,
      toneMapped: false,
    });
    this.m.facade = makeFacadeMaterial({ wallD, wallN, rooms, grime }, this.world);
    this.m.signs = makeSignMaterial(signs, this.world);
    this.m.roofFlat = roof;
  }
}
