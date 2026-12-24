// Materials and small helpers that planes and helicopters share.
import * as THREE from 'three';
import { clamp } from '../core/utils.js';

export const day = (g) => clamp(0.1 + g.sky.lum * 1.1, 0.1, 1.15); // brightness for things that are not lit by the sun (propeller disc, vapour)
let M = null;
export function flightMats(g) {
  if (M) return M; const W = g.world, m = W.mats.m;
  M = { cabin: m.vcolor, wreck: m.darkmetal, glass: new THREE.MeshStandardMaterial({ color: 0x1a2a33, roughness: 0.03, metalness: 0.25, transparent: true, opacity: 0.4, depthWrite: false, envMapIntensity: 2.4 }), air: new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide }) };
  W.setupMaterial(M.glass); return M;
}
// the live picture on an instrument board; it glows a little so it can be read at night
export function boardMat(g, board) { const t = new THREE.CanvasTexture(board.canvas); t.colorSpace = THREE.SRGBColorSpace; t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; const m = new THREE.MeshStandardMaterial({ map: t, emissiveMap: t, emissive: 0xffffff, emissiveIntensity: 0.2, roughness: 0.55 }); g.world.setupMaterial(m); return m; }
// one painted picture = one material for the whole outside of an aircraft (alpha test: the helicopter's windows are holes in the picture;
// the planes use the same setting so that everything shares one shader)
export function paintMat(g, canvas, lean) { const t = new THREE.CanvasTexture(canvas); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = lean ? 2 : 8; t.userData.hwS = 1; const m = new THREE.MeshStandardMaterial({ map: t, roughness: 0.3, metalness: 0.03, envMapIntensity: 1.1 }); m.alphaTest = 0.5; g.world.setupMaterial(m); return m; }
