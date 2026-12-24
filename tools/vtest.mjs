// Headless vehicle tuning: drives procedural cars in Rapier on flat ground and reports performance numbers.
import RAPIER from '@dimforge/rapier3d-compat';
import { Vehicles } from '../src/entities/vehicles.js';
await RAPIER.init();
const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 }); world.timestep = 1 / 60;
const ground = world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
world.createCollider(RAPIER.ColliderDesc.cuboid(5000, 1, 5000).setTranslation(0, -1, 0).setFriction(1), ground);
// a kerb to bump over
world.createCollider(RAPIER.ColliderDesc.cuboid(5, 0.075, 50).setTranslation(30, 0.075, 0), ground);
const game = { physics: { R: RAPIER, world }, world: { setupMaterial() {} }, sky: { night: 0, lum: 1 }, engine: { scene: { add() {} } } };
const sys = new Vehicles(game); sys.shared = { glass: {}, trim: {}, plastic: {}, chrome: {}, tyre: {}, rim: {}, rimDark: {}, interior: {}, plate: {} };
const types = process.argv.slice(2).length ? process.argv.slice(2) : ['sedan', 'coupe', 'suv', 'van'];
const eq = new RAPIER.EventQueue(true);
for (const type of types) {
  const v = sys.spawn(type, 0, 0.6, 0, 0, { paint: '#ff0000' });
  v.driver = {};
  const run = (secs, ctl) => { for (let i = 0; i < secs * 60; i++) { ctl(i / 60); sys.step(1 / 60); world.step(eq); } };
  // settle
  run(1.5, () => { v.throttle = 0; });
  const y0 = v.body.translation().y;
  let t100 = null, t = 0;
  run(14, (tt) => { v.throttle = 1; t = tt; if (t100 === null && v.speed > 27.78) t100 = tt; });
  const top = v.speed;
  // brake from current speed to 100 km/h then measure braking distance from 100
  v.unflip(); run(1, () => { v.throttle = 0; });
  for (let i = 0; i < 1200 && v.speed < 27.78; i++) { v.throttle = 1; sys.step(1 / 60); world.step(eq); }
  const v0 = v.speed; const p0 = v.body.translation(); let stopT = 0;
  let bd = 0;
  run(8, (tt) => { v.throttle = v.speed > 0.5 ? -1 : 0; const p1 = v.body.translation(); bd = Math.max(bd, Math.hypot(p1.x - p0.x, p1.z - p0.z)); if (v.speed > 0.3) stopT = tt; });
  // cornering: 60 km/h then full steer for 4 s
  v.unflip();
  run(6, () => { v.throttle = v.speed < 16.7 ? 1 : 0.2; v.steer = 0; });
  let maxRoll = 0, minUp = 1;
  run(4, () => { v.throttle = 0.4; v.steer = 1; const r = v.body.rotation(); const up = v.worldDir(0, 1, 0); minUp = Math.min(minUp, up.y); });
  const yawRate = v.body.angvel().y;
  // handbrake turn
  run(3, () => { v.throttle = 1; v.steer = 0; });
  run(1.5, () => { v.throttle = 0.5; v.steer = 1; v.handbrake = true; });
  v.handbrake = false;
  const lv = v.body.linvel();
  console.log(type, 'rideH', (y0).toFixed(3), '0-100', t100 ? t100.toFixed(2) + 's' : '>14s', 'top', (top * 3.6).toFixed(0) + 'km/h', 'brake', (v0*3.6).toFixed(0) + '->0', bd.toFixed(1) + 'm', 'corner minUp', minUp.toFixed(2), 'yawRate', yawRate.toFixed(2), 'slide', Math.hypot(lv.x, lv.z).toFixed(1));
  sys.remove(v);
}
