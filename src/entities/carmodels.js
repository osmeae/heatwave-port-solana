import * as THREE from 'three';
import { TYPES } from './cardesign.js';
import { carKit } from './carkit.js';
import { CarPaint, PAINTS, pickPaint, wear } from './carpaint.js';
import { dentMesh } from './carfleet.js';

// The kinds of cars and the model object each car carries. Shapes: cardesign.js + carbuild.js. Colours and shader: carpaint.js. Drawing: carfleet.js.
// Local axes: +z forward, +y up, +x is the car's left (driver side).
export const CAR_TYPES = TYPES;
export { PAINTS, pickPaint };

// A car is not a set of meshes: the fleet draws all cars of a kind together. The model holds what makes this one special (paint, lamps,
// wheel positions) under the same names a mesh model would have, so that physics, police, crashes and missions need not care.
class CarModel {
  constructor(type, paint) {
    const K = carKit(type), T = K.T, D = K.D; this.fleet = true; this.kit = K; this.T = T; this.group = new THREE.Group(); this.paint = new CarPaint(type, paint, D.second); this.dentMesh = null; this.lights = { head: { emissiveIntensity: 0.25, dispose() {} }, tail: { emissiveIntensity: 0.3, dispose() {} } };
    this.bar = T.livery === 'police' ? { userData: { red: { emissiveIntensity: 0, dispose() {} }, blue: { emissiveIntensity: 0, dispose() {} } } } : null;
    this.steerPos = new THREE.Vector3(...K.wheelPos); this.seatX = K.seat[0]; this.seatY = K.seat[1]; this.seatZ = K.seat[2]; this.floorY = K.floorY; const x = T.W / 2 - 0.14; // the physics' wheels; drawn a little further in, see CarFleet.wheels
    this.wheels = [[x, T.wb / 2, 1], [-x, T.wb / 2, 1], [x, -T.wb / 2, 0], [-x, -T.wb / 2, 0]].map(([wx, z, front]) => { const pivot = new THREE.Group(), spin = new THREE.Group(); pivot.position.set(wx, T.r, z); pivot.add(spin); this.group.add(pivot); return { pivot, spin, front: !!front, x: wx, z, r: T.r, flip: wx < 0 }; });
    if (T.axles === 3) for (const i of [2, 3]) { const w = this.wheels[i], pivot = new THREE.Group(), spin = new THREE.Group(); pivot.position.set(w.x, T.r, w.z - 1.22); pivot.add(spin); this.group.add(pivot); this.wheels.push({ ...w, pivot, spin, z: w.z - 1.22, of: i }); } // turns and springs like the wheel in front of it
  }
  // only a crash asks for it (game/chase.js bends its corners)
  get body() { if (!this.dentMesh && CarModel.fleet) { this.dentMesh = dentMesh(CarModel.fleet, this.kit); this.group.add(this.dentMesh); } return this.dentMesh; }
}
export function makeProceduralCar(type, world, shared, paint) { return new CarModel(type, paint); }
export const useFleet = (fleet) => { CarModel.fleet = fleet; };

// ---------- materials for loaded models (the prototype) ----------
export function lightMaterials(world) {
  const head = new THREE.MeshStandardMaterial({ color: 0x222222, emissive: 0xfff2dd, emissiveIntensity: 0.4, roughness: 0.1, metalness: 0.5 });
  const tail = new THREE.MeshStandardMaterial({ color: 0x300404, emissive: 0xff1a0a, emissiveIntensity: 0.6, roughness: 0.2 });
  world.setupMaterial(head); world.setupMaterial(tail);
  return { head, tail };
}
export function paintMaterial(world, hex, type) {
  const c = new THREE.Color(hex), metal = c.getHSL({}).s > 0.15 || (c.r + c.g + c.b) / 3 < 0.6, m = new THREE.MeshPhysicalMaterial({ color: c, roughness: metal ? 0.34 : 0.46, metalness: metal ? 0.6 : 0, clearcoat: 1, clearcoatRoughness: 0.05 });
  m.userData.hwP = 1; hwAge(m, type, metal); if (!(world.engine && world.engine.qualityName === 'low')) { m.normalMap = hwFlk(); m.normalScale.setScalar(metal ? 0.14 : 0.04); } world.setupMaterial(m); return m;
}
var hwFlkT = null;

function hwFlk() {
  if (hwFlkT) {
    return hwFlkT;
  }
  let N = 64,
    d = new Uint8Array(N * N * 4);
  for (let k = 0; k < N * N; k++) {
    let a = Math.random() * 6.2832,
      r = Math.sqrt(Math.random()) * 0.55;
    d[k * 4] = 128 + 127 * r * Math.cos(a);
    d[k * 4 + 1] = 128 + 127 * r * Math.sin(a);
    d[k * 4 + 2] = 128 + 127 * Math.sqrt(1 - r * r);
    d[k * 4 + 3] = 255;
  }
  hwFlkT = new THREE.DataTexture(d, N, N);
  hwFlkT.wrapS = hwFlkT.wrapT = 1e3;
  hwFlkT.repeat.set(36, 30);
  hwFlkT.magFilter = 1006;
  hwFlkT.minFilter = 1008;
  hwFlkT.generateMipmaps = true;
  hwFlkT.anisotropy = 4;
  hwFlkT.needsUpdate = true;
  return hwFlkT;
}

// a car leaves the garage: new or old, clean or dirty
function hwAge(m, ty, met) {
  if (m instanceof CarPaint) return wear(m, ty);
  const a = Math.random() * 0.3; m.userData.hwAg = a; m.roughness = (met ? 0.34 : 0.46) + 0.22 * a; m.clearcoat = 1; m.clearcoatRoughness = 0.03 + 0.2 * a * a;
}

export { hwFlk, hwAge };
