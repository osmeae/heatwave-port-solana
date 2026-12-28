// Weapons in the hands without a browser: the real pose code of features/arsenal.js on the real people, drawn by the small software renderer of people-lib.mjs.
//   node tests/guns-node.mjs OUT.png [name] [weapons …] [--close] [--aim | --low]        name: Male_Adult_04 (Dario) or Female_Adult_12 (Maya)
// Without weapon names all of them. Every row: a weapon from the front left, front right, behind (--close: right hand from both sides, left hand from both sides).
import fs from 'node:fs'; import { Sheet, person, lib, THREE, ROOT } from './people-lib.mjs';
globalThis.innerWidth ??= 800; globalThis.innerHeight ??= 600; globalThis.addEventListener ??= () => {}; globalThis.matchMedia ??= () => ({ matches: false }); globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };
const { HWX } = await import('../src/core/hooks.js'), { HWW } = await import('../src/features/arsenal.js'), { Weapons } = await import('../src/game/weapons.js');
const { GLTFLoader } = await import('three/examples/jsm/loaders/GLTFLoader.js'), { MeshoptDecoder } = await import('three/examples/jsm/libs/meshopt_decoder.module.js');
const V = (x, y, z) => new THREE.Vector3(x, y, z);
async function pistolFile() {
  const j = JSON.parse(fs.readFileSync(ROOT + '/public/assets/props/service_pistol.gltf.json')), bin = Buffer.from(j.buffers[0].uri.split(',')[1], 'base64'); j.buffers[0].uri = undefined; delete j.textures; delete j.images; j.materials = j.materials.map((m) => ({ name: m.name })); if (j.extensionsRequired) j.extensionsRequired = j.extensionsRequired.filter((e) => !/texture/.test(e));
  const L = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder); L.register((p) => ({ name: 'BIN', beforeRoot() { p.cache.add('buffer:0', Promise.resolve(bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.length))); return null; } })); return new Promise((ok, no) => L.parse(j, '', ok, no));
}
// a game that is just big enough for the weapons
export async function range(name) {
  const c = await person(name), scene = new THREE.Scene(), aim = V(0.2, 1.45, 25); c.isPlayer = true; scene.add(c.root);
  const p = { c, state: 'foot', weapon: 'fists', heading: 0, vel: V(0, 0, 0), renderPos: c.root.position, ammo: { clip: 12, reserve: 60 }, money: 0, aiming: false, fireHold: 0, grounded: true };
  const g = { player: p, engine: { scene, qualityName: 'high', camera: new THREE.PerspectiveCamera() }, world: { setupMaterial() {} }, cam: { frame: 1, aimPoint: () => aim, forwardVec: (o) => o.set(0, 0, 1), cam: new THREE.PerspectiveCamera(), yaw: 0, pitch: 0, fov: 58 }, physics: { ray: () => null }, audio: { play() {} }, hud: { update() {}, blips: () => [], blip() {}, notify() {} }, pause() {}, input: { hit: () => false, device: 'keys' }, police: { wanted: 1 }, assets: { gltf: () => pistolFile() }, peds: { list: [] }, state: 'play' }; HWX.g = g;
  const w = (g.weapons = new Weapons(g)); await w.init(); for (const f of HWX.boot.splice(0)) try { f(g); } catch (e) { if (process.env.LOUD) console.error(e); }
  for (const id of HWW.ORDER) p.hwOwn.add(id); p.hwA.grenade.clip = 5; const post = [...HWX.pPost];
  const R = { c, p, g, aim, meshes: () => { const L = []; scene.traverse((o) => { if (o.isMesh && !o.isSkinnedMesh && o.visible) L.push(o); }); return L; }, tick(n = 1, dt = 1 / 60, f) { for (let i = 0; i < n; i++) { c.aim = p.weapon === 'pistol' && c.aimW > 0.01 ? aim : null; c.eyes = !c.aim && c.aimW > 0.01 && p.weapon !== 'fists' ? aim : null; c.aimW += ((p.aiming || p.fireHold > 0 ? 1 : 0) - c.aimW) * (1 - Math.exp(-15 * dt)); p.fireHold -= dt; c.vel = p.vel; c.want = Math.hypot(p.vel.x, p.vel.z); c.root.position.addScaledVector(p.vel, dt); c.update(dt); for (const q of post) q(p, dt); w.update(dt); if (p.hwRl > 0) p.hwRl -= dt; if (f) f(i); } } };
  R.equip = (id) => { HWW.equip(p, id, true); p.hwEq = 0; }; return R;
}
export { HWW, HWX, Sheet, THREE, V };
if (process.argv[1].endsWith('guns-node.mjs')) {
  const a = process.argv.slice(2), close = a.includes('--close'), low = !a.includes('--aim'), up = !a.includes('--low'), w = a.filter((x) => !x.startsWith('--')), out = w.shift(), name = /^(Male|Female|Police)_/.test(w[0] || '') ? w.shift() : 'Male_Adult_04', ids = w.length ? w : HWW.ORDER, r = await range(name), modes = [...(low ? [false] : []), ...(up ? [true] : [])];
  const S = new Sheet(close ? 4 : 4, ids.length * modes.length, close ? 300 : 260, close ? 300 : 340);
  for (const id of ids) for (const aim of modes) {
    r.equip(id); r.p.aiming = aim && HWW.W[id].kind !== 'melee'; r.tick(60); const c = r.c, o = { meshes: r.meshes() }, h = c.bones.rhand.getWorldPosition(V(0, 0, 0)), l = c.bones.lhand.getWorldPosition(V(0, 0, 0)), P = c.root.position; h.z += 0.08; l.z += 0.05;
    if (close) for (const [q, s] of [[h, 1.9], [h, -1.4], [l, 1.4], [l, -1.9]]) S.shot([c], { at: [q.x + Math.sin(s) * 0.75, q.y + 0.1, q.z + Math.cos(s) * 0.75], to: [q.x, q.y, q.z], fov: 32 }, o);
    else for (const s of [0.9, -0.9, 2.6, -1.57]) S.shot([c], { at: [P.x + Math.sin(s) * 2.9, 1.35, P.z + Math.cos(s) * 2.9], to: [P.x, 1.0, P.z], fov: 38 }, o);
  }
  S.save(out); console.log(out); process.exit(0);
}
