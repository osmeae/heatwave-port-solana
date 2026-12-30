// Runs a car test file without Chrome: real Rapier, the real src/entities/vehicles.js, the real car input of the player, no pictures, no town.
//   node tests/handling-node.mjs [file.js] [cars=sedan,van] [only=turn,brake]        (default file: tests/handling.js)
//   node tests/handling-node.mjs only=drift                                          drifts with W, A, D and Space, each car judged in the last column (5 s)
//   HW_SRC=/other/copy/src node tests/handling-node.mjs …                            the same test on another version of the game, to compare
//   node tests/handling-node.mjs tests/car-ai.js town=1 [mode=chase] [sec=240]       with the real streets, buildings, traffic and police (no people)
// Same helpers as tests/kit.py where they make sense: step(n, dt), run(sec, fn), key(k, down). `g.node` is true here, so test files can tell the difference.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { registerHooks } from 'node:module';

// Vite makes the modules called `virtual:…`, `…?url` and `…?worker` while it builds; here an empty one is enough, no file of the game is loaded
registerHooks({ resolve: (n, c, next) => (n.startsWith('virtual:') || /\?(url|worker)/.test(n) ? { url: 'data:text/javascript,export const FILES = {}, SKY_META = {}, PICTURES = {};export default class {};', shortCircuit: true } : next(n, c)) });
const here = path.dirname(fileURLToPath(import.meta.url)), args = process.argv.slice(2), file = args.find((a) => a.endsWith('.js')) || path.join(here, 'handling.js');
globalThis.window = globalThis; globalThis.matchMedia = () => ({ matches: false }); globalThis.addEventListener = () => {};
globalThis.location = { search: '?' + args.filter((a) => a.includes('=')).join('&') };
const any = () => { const f = function () {}; return new Proxy(f, { get: (t, k) => (k === Symbol.toPrimitive ? () => '' : k === 'then' ? undefined : k in t && k !== 'name' && k !== 'length' ? t[k] : (t[k] = any())), set: (t, k, v) => ((t[k] = v), true), apply: () => any() }); }; // stands in for the page, the sound and the screen
globalThis.document = { createElement: () => Object.assign(any(), { getContext: () => null }), createTextNode: any, addEventListener() {}, getElementById: () => null, querySelector: () => null, body: any(), head: any(), documentElement: any() };
const root = path.resolve(process.env.HW_SRC || path.join(here, '..', 'src')), src = (p) => import(path.join(root, p));

const THREE = await import(path.join(root, '..', 'node_modules/three/build/three.module.js'));
const { HWX } = await src('core/hooks.js'), { Physics } = await src('world/physics.js'), { Vehicles, HERO } = await src('entities/vehicles.js'), { CAR_TYPES } = await src('entities/carmodels.js'), { Player } = await src('game/player.js');

const keys = new Set(), touch = { active: false, mx: 0, my: 0, lx: 0, ly: 0, buttons: new Set(), pressed: new Set() };
const TOWN = /[?&]town/.test(location.search), g = (window.__game = HWX.g = { node: true, state: 'play', cheats: {}, settings: {}, sky: { night: 0, lum: 1 }, audio: { play() {}, nextStation() {} }, engine: { scene: new THREE.Scene(), camera: new THREE.PerspectiveCamera(), qualityName: 'low', q: {} }, world: { setupMaterial() {}, releaseMaterial() {}, props: { updateSignals() {} } } });
g.input = { touch, down: (k) => keys.has(k), hit: () => false, look: () => ({ dx: 0, dy: 0 }) };
const ph = (g.physics = new Physics()); await ph.init(); ph.staticBody = ph.world.createRigidBody(ph.R.RigidBodyDesc.fixed());

const cars = (g.vehicles = new Vehicles(g)); cars.heroModels = { concept: true };
cars.drawWheels = () => {};
cars.makeModel = (type) => { // only what the physics needs: the wheels stand where carmodels.js puts them
  const T = HERO[type] || CAR_TYPES[type], group = new THREE.Group(), x0 = T.W / 2 - 0.14, wheels = [[x0, T.wb / 2, 1], [-x0, T.wb / 2, 1], [x0, -T.wb / 2, 0], [-x0, -T.wb / 2, 0]].map(([x, z, f]) => { const pivot = new THREE.Group(), spin = new THREE.Group(); pivot.position.set(x, T.r, z); pivot.add(spin); group.add(pivot); return { pivot, spin, front: !!f, x, z, r: T.r }; });
  return { group, wheels, T, paint: null, lights: null, bar: null, body: null, steerPos: new THREE.Vector3(0.36, 1, 0.3), seatZ: 0, seatY: 0.4, floorY: 0.3 };
};
g.player = Object.assign(Object.create(Player.prototype), { g, state: 'car', vehicle: null, renderPos: new THREE.Vector3(), vel: new THREE.Vector3() });
g.onCarImpact = null;

function hbAssist() { // the old handbrake helper of game/chase.js; gone once the cars do this themselves
  const c = g.player.vehicle; if (!c || cars.ownHandbrake || !c.handbrake || c.dead || !c.grounded || c.speed < 9) return;
  const T = c.T, u = c.worldDir(0, 1, 0), f = Math.min(1, (c.speed - 9) / 3) * Math.max(0, Math.min(1, (32 - c.speed) / 8)), q = c.steer * T.mass * (T.L * T.L + T.W * T.W) * 0.3 * f; c.body.addTorque({ x: u.x * q, y: u.y * q, z: u.z * q }, true);
}
cars.ownHandbrake = !!(await src('entities/vehicles.js')).Vehicle.prototype.physicsStep.toString().includes('stepCar');
if (TOWN) { // streets, kerbs, houses, trees and lamps as in world.js, but only their colliders
  const { generateCity } = await src('world/citygen.js'), { joinIsle } = await src('world/isle.js'), { buildGround } = await src('world/citymesh.js'), { buildBuildings } = await src('world/buildings.js'), { ChunkedBuilder } = await src('world/geom.js'), { Traffic } = await src('game/traffic.js'), { Police } = await src('game/police.js'), { GameCamera } = await src('game/camera.js');
  HWX.ph = []; const city = (g.city = generateCity(7)), col = [], cb = new ChunkedBuilder(400), P2 = (g.world.P = Object.fromEntries('neon signs items umbrellas awnings tanks beacons palms pools hedges parkedCars fountains parks canopies doors beds shutters decals graffiti spill'.split(' ').map((k) => [k, []]))); P2.sg = any(); P2.aw = any(); cb.rich = true;
  buildGround(city, cb, col); await buildBuildings(city, cb, col, P2, async () => {}); for (const p of P2.palms) { const [x, z] = Array.isArray(p) ? [p[0], p[2] ?? p[1]] : [p.x, p.z]; if (Number.isFinite(x) && Number.isFinite(z)) col.push({ cyl: true, x, y: 2, z, hx: 0.2, hy: 2, hz: 0.2, kind: 'palm' }); } await ph.addStatic(col);
  Object.assign(g, { hud: any(), audio: any(), fx: any(), weapons: any(), lib: any(), engine: Object.assign(g.engine, { q: { traffic: 26, peds: 0 }, qualityName: 'high' }), settings: {}, slowmo: 1, onVehicleRemoved(v) { g.traffic.forget(v); g.police.forget(v); }, onTrafficCrash(v) { g.traffic.onCrash(v); }, onCarImpact() {}, onExplosion() {}, bust() {}, onEnterVehicle() {}, missions: {}, peds: { list: [], panic() {}, spawnFleeing() {}, onCrash() {}, ejectDriver() {}, removePed() {} } });
  g.sky.hour = 12; g.cam = new GameCamera(g); g.cam.cam.position.set(300, 6, 100); joinIsle(city); g.traffic = new Traffic(g); g.traffic.init(); g.traffic.updateDrivers = () => {}; g.police = new Police(g); g.police.init(); g.police.deployCops = async (u) => { u.deployed = true; };
  g.player.c = { root: new THREE.Object3D() }; g.player.collider = { setEnabled() {} }; g.player.seatIn = () => {}; g.player.renderPos.set(290, 0, 100); g.traffic.populate(g.player.renderPos, true); HWX.boot.filter((f) => !/hwBld|class/.test(f.toString().slice(0, 60))).forEach((f) => { try { f(g); } catch (e) { console.error('boot', String(e).slice(0, 90)); } });
}
window.ms = { cars: 0, world: 0, n: 0 };
g.frame = (dt) => {
  const p = g.player; if (p.vehicle && p.state === 'car') p.carInput(dt, g.input, null);
  let t = 0;
  ph.step(dt, (h) => { cars.snapshot(); if (TOWN) { g.traffic.step(h); g.police.step(h); }  const a = performance.now(); cars.step(h); hbAssist(); for (const f of HWX.sub) f(g, h); t = performance.now(); window.ms.cars += t - a; window.ms.n++; }, () => { window.ms.world += performance.now() - t; cars.handleContacts(ph.eventQueue); });
  cars.update(dt, ph.alpha, null);
  if (TOWN) { if (p.vehicle) p.renderPos.copy(p.vehicle.group.position); g.cam.update(dt, g.input); g.traffic.update(dt); g.police.update(dt); for (const f of HWX.tick) f(g, dt); }
};
window.step = (n = 1, dt = 1 / 30) => { for (let i = 0; i < n; i++) g.frame(dt); };
window.run = async (sec, fn) => { for (let i = 0; i < Math.round(sec * 30); i++) { g.frame(1 / 30); if (fn && fn(i / 30) === false) break; } };
window.load = src; // test files can load more modules of the game
window.key = (k, d = true) => (d ? keys.add(k) : keys.delete(k));

const AsyncFunction = Object.getPrototypeOf(async () => {}).constructor, body = readFileSync(file, 'utf8');
const out = await new AsyncFunction('g', 'HWX', 'THREE', body)(g, HWX, THREE);
console.log(typeof out === 'string' ? out : JSON.stringify(out, null, 1));
process.exit(0);
