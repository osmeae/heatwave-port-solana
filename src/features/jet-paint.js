// Coats for the Razorbill: the pilots of game/aircrew.js fly in their own colours, and the ace in a painted aircraft that one can win.
//   coatOf(g, kit, [r, g, b])   the factory paint seen through a colour: same picture, same shader, no memory
//   coatOf(g, kit, 'varga')     a picture of its own, painted once when it is needed for the first time
import * as THREE from 'three';
import { paintMat } from './flight-kit.js';
import { hwPh } from '../core/vendor-hooks.js';
import { paintVarga } from './aircraft-fighter.js';

const made = new Map();
export function coatOf(g, kit, coat) {
  const key = typeof coat === 'string' ? coat : coat.map((x) => x.toFixed(2)).join(); if (made.has(key)) return made.get(key); let m;
  if (coat === 'varga') { const lean = hwPh() || g.engine.qualityName === 'low'; m = paintMat(g, paintVarga(lean ? 0.5 : 1), lean); }
  else { const o = kit.paint; m = new THREE.MeshStandardMaterial({ map: o.map, roughness: o.roughness, metalness: o.metalness, envMapIntensity: o.envMapIntensity, color: new THREE.Color(...coat) }); m.alphaTest = o.alphaTest; g.world.setupMaterial(m); }
  made.set(key, m); return m;
}
