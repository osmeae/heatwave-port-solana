// Shells and missiles: what tanks, jets and the army's helicopter fire. They really fly (and fall), hit whatever is in the way and blow up there.
//   HWX.ordnance.fire({ kind: 'shell' | 'missile', pos, dir, speed, drop, power, by, from, target, turn, life, vel })
//     drop: metres per second² it falls · by: who fired (the player, a soldier) · from: the vehicle, which its own shell does not hurt · target(): where to steer to, turn: how fast (rad/s)
//     who: the aircraft or car it follows, shy: it can be shaken off (see seeker.js)
// A missile or shell of the player that hits an aircraft brings it down, whichever it is (O.kill). What he hits is told to the law in game/airspace.js.
import * as THREE from 'three';
import { GROUPS } from '../world/physics.js';
import { HWX } from '../core/hooks.js';
import { steer, meets, velocityOf } from './seeker.js';

const V = () => new THREE.Vector3(), _d = V(), _a = V(), _b = V(), _n = V(), Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1), HIT = GROUPS.STATIC | GROUPS.CAR | GROUPS.PROP;
const SMOKE0 = [0.9, 0.89, 0.86, 0.62], SMOKE1 = [0.74, 0.74, 0.74, 0];
const O = (HWX.ordnance = { list: [], idle: { shell: [], missile: [] }, hits: 0 });

let mats = null;
function model(kind) {
  const old = O.idle[kind].pop(); if (old) { old.visible = true; return old; }
  mats ||= { hot: new THREE.MeshBasicMaterial({ color: new THREE.Color(9, 5.2, 1.6), fog: false }), body: new THREE.MeshStandardMaterial({ color: 0xb9bbb4, roughness: 0.5, metalness: 0.3 }), fire: new THREE.MeshBasicMaterial({ color: new THREE.Color(14, 7, 2.2), fog: false }) };
  const m = new THREE.Group(), add = (g, mat, z) => { const o = new THREE.Mesh(g, mat); o.position.z = z; m.add(o); return o; }, cone = (r0, r1, l, n) => { const g = new THREE.CylinderGeometry(r1, r0, l, n); g.rotateX(Math.PI / 2); return g; };
  if (kind === 'shell') add(cone(0.02, 0.055, 1.5, 6), mats.hot, -0.4); else { add(cone(0.075, 0.075, 1.9, 10), mats.body, 0); add(cone(0.075, 0.01, 0.35, 10), mats.body, 1.12); add(cone(0.02, 0.07, 0.7, 8), mats.fire, -1.3); const f = new THREE.BoxGeometry(0.62, 0.012, 0.22); add(f, mats.body, -0.78); const u = add(f, mats.body, -0.78); u.rotation.z = Math.PI / 2; }
  m.traverse((o) => { o.frustumCulled = false; }); m.name = kind; return m;
}

O.fire = (s) => {
  const g = HWX.g, m = model(s.kind || 'shell'), o = { kind: 'shell', speed: 190, drop: 0, power: 1.1, life: 5, turn: 0, ...s, t: 0, m, p: s.pos.clone(), v: s.dir.clone().multiplyScalar(s.speed || 190), puff: 0 }; if (s.vel) o.v.add(s.vel);
  m.position.copy(o.p); m.quaternion.setFromUnitVectors(Z, _d.copy(o.v).normalize()); g.engine.scene.add(m); O.list.push(o); O.fired = (O.fired || 0) + 1; return o;
};
// one hit is enough: it burns, falls and is counted
O.kill = (w, by) => { if (!w || w.dead) return; w.lastShooter = by; if (w.bot && w.bot.struck) return void w.bot.struck(w, by); /* (the ace takes more than one) */ HWX.gunfx.fireball(w.pos || w.group.position, velocityOf(w, _a).clone(), 1); if (w.isPlane) { w.health = 0; w.crash('shot'); } else if (w.explode) w.explode(); else if (w.fall) w.fall(by); };
O.boom = (o, P, v, who = null) => {
  const g = HWX.g, me = o.by === g.player; O.hits++; O.last = P.clone();
  if (v) { if (v.kinematic) v.makeDynamic(); v.health -= !v.T ? (me ? 800 : 300) : v.T.armour ? 230 : 800; /* (v can be a helicopter: no T. His own survives one missile, badly damaged, as the jet does) */ if (me) v.lastShooter = g.player; }
  if (me) for (const c of g.vehicles.list) if (!c.stowed && c.group.position.distanceToSquared(P) < 81 * o.power * o.power) c.lastShooter = g.player;
  { const F = HWX.gunfx, W = HWX.water, sea = W && W.isWater && P.y < W.seaY + 1.2 && W.isWater(P.x, P.z), h = !sea && F.floor(P, _n); if (sea) F.burst(_a.set(P.x, W.seaY, P.z), Y, 'water', o.power); else if (h && !v) F.burst(_a.set(P.x, P.y + 0.8 - h.toi, P.z), _n, F.kindAt(P, h.user), o.power); else if (v) F.burst(P, Y, 'metal', o.power * 0.7); } // earth, dust or water goes up with it
  g.onExplosion(P, o.power, o.from || null); if (HWX.boat && HWX.boat.blast) HWX.boat.blast(P, 9 * o.power, 1);
  if (me && !(HWX.airPass && P.y > 25)) { if (!(o.from && g.player.vehicle === o.from)) g.police.crime('explosion', P); g.peds.panic(P, g.player, 70); }
  for (const p of HWX.planes || []) if (!p.dead && p !== o.from) { const d = p.pos.distanceTo(P), R = 10 * o.power; if (d < R && !(me && p === who)) { if (me) p.lastShooter = g.player; p.hurt((125 * (1 - d / R) + 12) * (me ? 1 : 0.55), 0.8); } }
  if (me && who && who !== o.from) O.kill(who, g.player); if (me && HWX.airspace) HWX.airspace.struck(who || v, P, true);
  if (me && o.kind === 'missile' && (who || v) && HWX.airarms) HWX.airarms.tell((who || v).dead || (who || v).health <= 0);
  if (o.done) o.done(P, v);
};
// the aircraft a ray has hit, if it is one (their bodies count as solid ground for everybody else)
O.planeOf = (h) => { const b = h && h.collider.parent(); if (b) for (const p of HWX.planes || []) if (p.body && p.body.handle === b.handle) return p; return null; };
function end(i) { const o = O.list[i]; O.list.splice(i, 1); o.m.removeFromParent(); o.m.visible = false; O.idle[o.kind].push(o.m); }
O.clear = () => { while (O.list.length) end(0); };

// things that fly are not in the physics world the rays look at: near enough is a hit
const flying = [];
function targets() { flying.length = 0; const g = HWX.g; for (const h of (HWX.heli && HWX.heli.list) || []) if (!h.dead && h.group.visible !== false) flying.push([h, h.group.position, 2.6]); for (const p of HWX.planes || []) if (!p.dead && p.pos) flying.push([p, p.pos, 3.4]); const c = g.police && g.police.heli; if (c && c.on && c.group) flying.push([c, c.group.position, 2.8]); if (HWX.army && HWX.army.air) for (const a of HWX.army.air) if (a.group && !a.dead) flying.push([a, a.group.position, 3]); for (const a of HWX.airGame || []) if (!a.dead) flying.push([a, a.pos, a.r || 3]); }
O.targets = () => { targets(); return flying; };

O.step = (dt) => {
  const g = HWX.g; if (!O.list.length) return; targets();
  for (let i = O.list.length - 1; i >= 0; i--) {
    const o = O.list[i]; o.t += dt; if (o.t > o.life) { if (o.kind === 'missile') O.boom(o, o.p.clone(), null); end(i); continue; }
    steer(o, dt);
    if (o.kind === 'missile') { const s = o.v.length(), top = o.max || 330; if (s < top) o.v.multiplyScalar(Math.min(top, s + (o.max ? 150 : 190) * dt) / s); } o.v.y -= o.drop * dt;
    const l = o.v.length() * dt; _d.copy(o.v).normalize(); let far = l, at = null, car = null, who = null; const skip = o.from && o.from.body;
    const h = g.physics.ray(o.p.x, o.p.y, o.p.z, _d.x, _d.y, _d.z, l + 0.2, HIT, undefined, skip); if (h) { far = Math.max(0, h.toi - 0.15); at = _b.copy(o.p).addScaledVector(_d, far).clone(); car = g.vehicles.byCollider.get(h.collider.handle) || null; if (!car) who = O.planeOf(h); else if (!car.T) who = car; }
    const ped = g.weapons.rayPeds(o.p, _d, far, o.by); if (ped) { far = ped.t; at = o.p.clone().addScaledVector(_d, far); car = who = null; }
    for (const [w, p, r] of flying) { // both move: at these speeds the target is several metres farther on in the next frame
      if (w === o.from || w === o.by || (o.by !== g.player && (w.bot || w.sky))) continue; const R = o.who === w ? (o.lost ? r * 0.4 : r + (o.by === g.player ? 3 : 1)) : r, u = meets(o, p, velocityOf(w, _n), R, dt); if (u < 0 || u * l > far + 0.01) continue; far = u * l; at = o.p.clone().addScaledVector(_d, far); car = null; who = w;
    }
    const me = g.player; if (o.by !== me && me.state !== 'car') { _a.copy(me.renderPos); _a.y += 1; _a.sub(o.p); const t = Math.max(0, Math.min(far, _a.dot(_d))); if (_a.addScaledVector(_d, -t).lengthSq() < 0.8) { far = t; at = o.p.clone().addScaledVector(_d, t); car = who = null; } }
    if (!at && o.p.y + o.v.y * dt < -0.4 && HWX.water && HWX.water.isWater(o.p.x, o.p.z)) at = o.p.clone().setY(0.2);
    if (at) { O.boom(o, at, car, who); end(i); continue; }
    o.p.addScaledVector(o.v, dt); o.m.position.copy(o.p); o.m.quaternion.setFromUnitVectors(Z, _d); o.puff += l;
    // fire behind it (drawn long enough to be seen from far away) and a trail of smoke that stands in the air; far off fewer and bigger puffs
    if (o.kind === 'missile') { const far1 = o.p.distanceTo(g.engine.camera.position), gap = Math.max(1.5, Math.min(7, far1 * 0.018)); HWX.gunfx.streak(_a.copy(o.p).addScaledVector(_d, -4.4 - Math.random() * 1.6), _b.copy(o.p).addScaledVector(_d, -0.9), 0.17, 3, 1); g.fx.add.emit(_a.copy(o.p).addScaledVector(_d, -1.5), o.v, 0.07, 1.7, 0, [3.4, 1.7, 0.5, 0.8], [1.6, 0.5, 0.1, 0], 0); while (o.puff > gap) { o.puff -= gap; g.fx.smoke.emit(_a.copy(o.p).addScaledVector(_d, -1.8 - o.puff), _b.set((Math.random() - 0.5) * 0.9, 0.35, (Math.random() - 0.5) * 0.9), 2.1 + Math.random() * 0.9, 0.42 + gap * 0.12, 1.7 + gap * 0.35, SMOKE0, SMOKE1, 0.8); } }
    else HWX.gunfx.streak(_a.copy(o.p).addScaledVector(_d, -9), o.p, 0.09, 0, 1);
    if (o.p.y > 2600 || Math.abs(o.p.x) > 5000 || Math.abs(o.p.z) > 5000) end(i);
  }
};
HWX.tick.push((g, dt) => { if (g.state === 'play' && !g.paused) O.step(Math.min(dt, 0.05)); });
