// Shells and missiles: what tanks, jets and the army's helicopter fire. They really fly (and fall), hit whatever is in the way and blow up there.
//   HWX.ordnance.fire({ kind: 'shell' | 'missile', pos, dir, speed, drop, power, by, from, target, turn, life, vel })
//     drop: metres per second² it falls · by: who fired (the player, a soldier) · from: the vehicle, which its own shell does not hurt · target(): where to steer to, turn: how fast (rad/s)
import * as THREE from 'three';
import { GROUPS } from '../world/physics.js';
import { HWX } from '../core/hooks.js';

const V = () => new THREE.Vector3(), _d = V(), _a = V(), _b = V(), _q = new THREE.Quaternion(), Z = new THREE.Vector3(0, 0, 1), HIT = GROUPS.STATIC | GROUPS.CAR | GROUPS.PROP;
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
  m.position.copy(o.p); m.quaternion.setFromUnitVectors(Z, _d.copy(o.v).normalize()); g.engine.scene.add(m); O.list.push(o); return o;
};
O.boom = (o, P, v) => {
  const g = HWX.g, me = o.by === g.player; O.hits++; O.last = P.clone();
  if (v) { if (v.kinematic) v.makeDynamic(); v.health -= v.T.armour ? 230 : 800; if (me) v.lastShooter = g.player; }
  if (me) for (const c of g.vehicles.list) if (!c.stowed && c.group.position.distanceToSquared(P) < 81 * o.power * o.power) c.lastShooter = g.player;
  g.onExplosion(P, o.power, o.from || null); if (HWX.boat && HWX.boat.blast) HWX.boat.blast(P, 9 * o.power, 1);
  if (me) { if (!(o.from && g.player.vehicle === o.from)) g.police.crime('explosion', P); g.peds.panic(P, g.player, 70); }
  for (const p of HWX.planes || []) if (!p.dead && p !== o.from) { const d = p.pos.distanceTo(P), R = 10 * o.power; if (d < R) p.hurt((125 * (1 - d / R) + 12) * (me ? 1 : 0.55), 0.8); }
  if (o.done) o.done(P, v);
};
function end(i) { const o = O.list[i]; O.list.splice(i, 1); o.m.removeFromParent(); o.m.visible = false; O.idle[o.kind].push(o.m); }
O.clear = () => { while (O.list.length) end(0); };

// things that fly are not in the physics world the rays look at: near enough is a hit
const flying = [];
function targets() { flying.length = 0; const g = HWX.g; for (const h of (HWX.heli && HWX.heli.list) || []) if (!h.dead && h.group.visible !== false) flying.push([h, h.group.position, 2.6]); for (const p of HWX.planes || []) if (!p.dead && p.pos) flying.push([p, p.pos, 3.4]); const c = g.police && g.police.heli; if (c && c.on && c.group) flying.push([c, c.group.position, 2.8]); if (HWX.army && HWX.army.air) for (const a of HWX.army.air) if (a.group && !a.dead) flying.push([a, a.group.position, 3]); }
O.targets = () => { targets(); return flying; };

O.step = (dt) => {
  const g = HWX.g; if (!O.list.length) return; targets();
  for (let i = O.list.length - 1; i >= 0; i--) {
    const o = O.list[i]; o.t += dt; if (o.t > o.life) { if (o.kind === 'missile') O.boom(o, o.p.clone(), null); end(i); continue; }
    if (o.target && o.t > 0.12) { const T = o.target(); if (T) { _a.copy(T).sub(o.p); const l = _a.length(); _a.divideScalar(l || 1); const s = o.v.length(); _d.copy(o.v).divideScalar(s); const w = Math.acos(Math.max(-1, Math.min(1, _d.dot(_a)))); if (w > 1e-4 && w < 1.6) _d.lerp(_a, Math.min(1, (o.turn * dt) / w)).normalize(); o.v.copy(_d).multiplyScalar(s); } }
    if (o.kind === 'missile') { const s = o.v.length(); if (s < 330) o.v.multiplyScalar(Math.min(330, s + 190 * dt) / s); } o.v.y -= o.drop * dt;
    const l = o.v.length() * dt; _d.copy(o.v).normalize(); let far = l, at = null, car = null; const skip = o.from && o.from.body;
    const h = g.physics.ray(o.p.x, o.p.y, o.p.z, _d.x, _d.y, _d.z, l + 0.2, HIT, undefined, skip); if (h) { far = Math.max(0, h.toi - 0.15); at = _b.copy(o.p).addScaledVector(_d, far).clone(); car = g.vehicles.byCollider.get(h.collider.handle) || null; }
    const ped = g.weapons.rayPeds(o.p, _d, far, o.by); if (ped) { far = ped.t; at = o.p.clone().addScaledVector(_d, far); car = null; }
    for (const [who, p, r] of flying) { if (who === o.from || who === o.by) continue; _a.copy(p).sub(o.p); const t = Math.max(0, Math.min(far, _a.dot(_d))); if (_a.addScaledVector(_d, -t).lengthSq() < r * r) { far = t; at = o.p.clone().addScaledVector(_d, t); car = null; if (who.shot) who.shot(o); } }
    const me = g.player; if (o.by !== me && me.state !== 'car') { _a.copy(me.renderPos); _a.y += 1; _a.sub(o.p); const t = Math.max(0, Math.min(far, _a.dot(_d))); if (_a.addScaledVector(_d, -t).lengthSq() < 0.8) { far = t; at = o.p.clone().addScaledVector(_d, t); car = null; } }
    if (!at && o.p.y + o.v.y * dt < -0.4 && HWX.water && HWX.water.isWater(o.p.x, o.p.z)) at = o.p.clone().setY(0.2);
    if (at) { O.boom(o, at, car); end(i); continue; }
    o.p.addScaledVector(o.v, dt); o.m.position.copy(o.p); o.m.quaternion.setFromUnitVectors(Z, _d); o.puff += l;
    if (o.kind === 'missile') while (o.puff > 2.2) { o.puff -= 2.2; g.fx.smoke.emit(_a.copy(o.p).addScaledVector(_d, -1.6 - o.puff), _b.set((Math.random() - 0.5) * 0.7, 0.3, (Math.random() - 0.5) * 0.7), 1.5, 0.35, 1.5, [0.85, 0.85, 0.85, 0.5], [0.7, 0.7, 0.7, 0], 0.8); }
    if (o.p.y > 900 || Math.abs(o.p.x) > 5000 || Math.abs(o.p.z) > 5000) end(i);
  }
};
HWX.tick.push((g, dt) => { if (g.state === 'play' && !g.paused) O.step(Math.min(dt, 0.05)); });
