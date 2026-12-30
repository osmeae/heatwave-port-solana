// What the gadgets do: oil on the road, the blast of the horn, the jammer, the spring under the car, new plates. Each one returns '' when it worked, or a short line that says why not.
import * as THREE from 'three';
import { HWX } from '../../core/hooks.js';
import { GROUPS } from '../../world/physics.js';

const V = () => new THREE.Vector3(), _a = V(), _b = V(), hyp = Math.hypot, rnd = (a, b) => a + Math.random() * (b - a);
let g = null; export const FX = { slicks: [], rings: [], jam: 0, sprung: 0, stats: { oiled: 0, blasted: 0, over: 0 } };
export const init = (G) => { g = G; };
export const car = () => { const p = g.player; return p.state === 'car' && p.vehicle && !p.vehicle.dead && !p.vehicle.stowed ? p.vehicle : null; };
const boat = () => { const p = g.player; return p.state === 'craft' && p.craft && p.craft.isBoat ? p.craft : null; };
const hunter = (v) => !!(v.isPolice || v.police || v.hwFoe) && v !== g.player.vehicle && !v.dead && !v.stowed;

// ---------- oil: a black pool behind the car. Whoever is after you and drives into it loses his grip for two seconds ----------
let oilMat = null, oilGeo = null;
function pool() {
  if (!oilGeo) { // an uneven puddle with a few drops around it
    const P = [], blob = (cx, cz, r, n, w) => { const e = []; for (let i = 0; i < n; i++) { const a = (i / n) * 6.283, k = r * (1 + w * Math.sin(a * 3 + cx * 9) + w * 0.6 * Math.sin(a * 5 + 2 + cz * 7)); e.push([cx + Math.cos(a) * k, cz + Math.sin(a) * k]); } for (let i = 0; i < n; i++) { const q = e[i], s = e[(i + 1) % n]; P.push(cx, 0, cz, s[0], 0, s[1], q[0], 0, q[1]); } };
    blob(0, 0, 1, 26, 0.13); blob(0.95, 0.75, 0.24, 10, 0.1); blob(-1.05, 0.4, 0.17, 9, 0.1); blob(0.3, -1.2, 0.2, 9, 0.12); blob(-0.7, -1, 0.11, 8, 0.1); oilGeo = new THREE.BufferGeometry(); oilGeo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); oilGeo.computeBoundingSphere();
    oilMat = new THREE.MeshBasicMaterial({ color: 0x07060b, transparent: true, opacity: 0.86, depthWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
  }
  const m = new THREE.Mesh(oilGeo, oilMat); m.renderOrder = 3; g.engine.scene.add(m); return m;
}
export function oil() {
  const v = car(); if (!v) return 'Needs a car.'; if (!v.grounded) return 'Wheels on the road first.'; const f = v.forward(), p = v.group.position; g.audio.play('oil', {}); let n = 0;
  for (const d of [1.6, 5, 8.4]) { const x = p.x - f.x * (v.T.L / 2 + d) + rnd(-0.5, 0.5), z = p.z - f.z * (v.T.L / 2 + d) + rnd(-0.5, 0.5), h = g.physics.ray(x, p.y + 1.6, z, 0, -1, 0, 3.4, GROUPS.STATIC); if (!h || h.ny < 0.8) continue; const m = pool(), y = p.y + 1.6 - h.toi + 0.02; m.position.set(x, y, z); m.rotation.y = rnd(0, 6.28); m.scale.setScalar(0.05); FX.slicks.push({ m, x, y, z, r: rnd(2, 2.7), t: -n * 0.16 }); n++; }
  while (FX.slicks.length > 9) { FX.slicks.shift().m.removeFromParent(); } return n ? '' : 'No road behind you.';
}
function slickTick(dt) {
  for (let i = FX.slicks.length - 1; i >= 0; i--) {
    const s = FX.slicks[i]; s.t += dt; const k = s.t < 0 ? 0.05 : s.t < 0.5 ? 0.05 + 0.95 * (1 - (1 - s.t * 2) ** 2) : s.t > 26 ? Math.max(0.01, 1 - (s.t - 26) / 3) : 1; s.m.scale.set(s.r * k, 1, s.r * k); if (s.t > 29) { s.m.removeFromParent(); FX.slicks.splice(i, 1); continue; }
    if (s.t < 0.1) continue; for (const v of g.vehicles.list) { if (!hunter(v) || v.kinematic || v.oily > 0.6) continue; const q = v.group.position, dx = q.x - s.x, dz = q.z - s.z; if (dx * dx + dz * dz > (s.r + 1.4) ** 2 || Math.abs(q.y - s.y) > 1.2) continue; const l = v.body.linvel(), sp = hyp(l.x, l.z); if (sp < 6) continue; v.oily = 2.1; FX.stats.oiled++; const w = v.body.angvel(); v.body.setAngvel({ x: w.x, y: (Math.random() < 0.5 ? -1 : 1) * Math.min(3.4, 1.4 + sp * 0.07), z: w.z }, true); HWX.rush.style(70, 'OILED'); g.audio.play('skid', { pos: q, vol: 0.8 }); }
  }
}

// ---------- the horn that moves things ----------
let ringGeo = null, ringMat = null;
export function horn() {
  const v = car(); if (!v) return 'Needs a car.'; const p = v.group.position, f = v.forward(), R = 26; g.audio.play('shock', {}); g.cam.shake(0.75); g.input.pad.rumble(1, 1, 420); let n = 0;
  for (const o of [...g.vehicles.list]) {
    if (o === v || o.stowed || o.T.tank || (o.mission && !hunter(o) && !o.hwL)) continue; const q = o.group.position, dx = q.x - p.x, dz = q.z - p.z, d = hyp(dx, dz); if (d > R || Math.abs(q.y - p.y) > 4) continue; const front = (dx * f.x + dz * f.z) / (d || 1), k = (1 - d / R) * (front > 0.2 ? 1 : 0.55) * Math.min(1.15, 1700 / o.T.mass + 0.12);
    if (o.kinematic) { o.makeDynamic(); if (o.ai && g.traffic.onCrash) g.traffic.onCrash(o); } o.parked = false; const l = o.body.linvel(), w = o.body.angvel(); o.body.setLinvel({ x: l.x * 0.5 + (dx / (d || 1)) * (6 + 15 * k), y: l.y + 1.6 + 4.4 * k, z: l.z * 0.5 + (dz / (d || 1)) * (6 + 15 * k) }, true); o.body.setAngvel({ x: w.x + rnd(-1.6, 1.6) * k, y: w.y + rnd(-2.6, 2.6), z: w.z + rnd(-1.6, 1.6) * k }, true); if (hunter(o)) { n++; HWX.rush.cars.touched(o, 9); }
  }
  for (const e of g.peds.list) { if (!e.alive || e.state === 'down') continue; const dx = e.pos.x - p.x, dz = e.pos.z - p.z, d = hyp(dx, dz); if (d > 15) continue; if (e.role === 'cop' && e.knockDown) e.knockDown(new THREE.Vector3((dx / d) * 6, 2.6, (dz / d) * 6)); else if (e.flee) { try { e.flee(p); } catch (x) {} } }
  if (!ringGeo) { ringGeo = new THREE.RingGeometry(0.82, 1, 40, 1); ringGeo.rotateX(-Math.PI / 2); ringMat = new THREE.MeshBasicMaterial({ color: 0xbfe6ff, transparent: true, opacity: 0.6, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, side: THREE.DoubleSide }); }
  for (const [h, w] of [[0.15, 0], [0.9, 0.05]]) { const m = new THREE.Mesh(ringGeo, ringMat.clone()); m.position.set(p.x, p.y + h, p.z); m.renderOrder = 8; g.engine.scene.add(m); FX.rings.push({ m, t: -w, R }); }
  for (let i = 0; i < 26; i++) { const a = (i / 26) * 6.283; _a.set(p.x + Math.sin(a) * 2.6, p.y + 0.15, p.z + Math.cos(a) * 2.6); g.fx.smoke.emit(_a, _b.set(Math.sin(a) * 19, 0.6, Math.cos(a) * 19), 0.75, 0.7, 2.6, [0.86, 0.84, 0.8, 0.4], [0.86, 0.84, 0.8, 0], 2.2, -0.1); } FX.stats.blasted += n; if (n) HWX.rush.style(45 + n * 25, 'SHOCKWAVE'); return '';
}
function ringTick(dt) { for (let i = FX.rings.length - 1; i >= 0; i--) { const r = FX.rings[i]; r.t += dt; const k = Math.max(0, r.t) / 0.42; if (k >= 1) { r.m.removeFromParent(); r.m.material.dispose(); FX.rings.splice(i, 1); continue; } const s = 1.5 + r.R * (1 - (1 - k) ** 2.2); r.m.scale.set(s, 1, s); r.m.material.opacity = 0.62 * (1 - k); } }

// ---------- the spring: up it goes, over a road block or a queue ----------
export function leap() {
  const v = car(), b = boat(); if (!v && !b) return 'Needs a car or a boat.';
  if (b) { if (b.y > 1.4 + (HWX.water ? HWX.water.surfaceY(b.x, b.z) : 0)) return 'Not in the air.'; b.vy = 8.5; b.y += 0.15; }
  else { if (!v.grounded) return 'Not in the air.'; const l = v.body.linvel(), w = v.body.angvel(), up = v.worldDir(0, 1, 0); if (up.y < 0.6) return 'Not from here.'; v.body.setLinvel({ x: l.x, y: Math.max(l.y, 0) + 8.8, z: l.z }, true); v.body.setAngvel({ x: w.x * 0.2, y: w.y * 0.35, z: w.z * 0.2 }, true); FX.sprung = 2.2; }
  g.audio.play('spring', {}); g.cam.shake(0.4); g.input.pad.rumble(1, 0.4, 220); const p = v ? v.group.position : _a.set(b.x, b.y, b.z); for (let i = 0; i < 12; i++) { const a = (i / 12) * 6.283; g.fx.smoke.emit(_a.set(p.x + Math.sin(a), p.y + 0.1, p.z + Math.cos(a)), _b.set(Math.sin(a) * 7, 0.4, Math.cos(a) * 7), 0.6, 0.5, 1.8, [0.85, 0.85, 0.85, 0.45], [0.85, 0.85, 0.85, 0], 2.4, 0); } return '';
}
// In the air after a spring the car keeps its nose level by itself. A and D roll it instead, S turns it over backwards: once round and down on the wheels is worth a lot
function springTick(dt) {
  const v = car(); if (!v || FX.sprung <= 0) { FX.sprung = 0; return; } FX.sprung -= dt; if (v.grounded) { if (FX.sprung < 1.9) FX.sprung = 0; return; }
  const u = v.worldDir(0, 1, 0), f = v.forward(), s = v.worldDir(1, 0, 0), w = v.body.angvel(), I = g.input, x = I.axis().x, roll = Math.abs(x) > 0.5 ? Math.sign(x) * 4.7 : 0, flip = !roll && FX.sprung < 1.95 && I.down('s') ? -4.7 : 0, k = Math.min(1, dt * 9);
  const r = (roll || -s.y * 3) - (w.x * f.x + w.y * f.y + w.z * f.z), q = (flip || (u.y > 0 ? f.y * 3 : 0)) - (w.x * s.x + w.y * s.y + w.z * s.z); // turning speed around the long axis, and around the axles
  v.body.setAngvel({ x: w.x + (f.x * r + s.x * q) * k, y: w.y + (f.y * r + s.y * q) * k, z: w.z + (f.z * r + s.z * q) * k }, true);
  const p = v.group.position; for (const o of g.vehicles.list) { if (o === v || o.stowed || o === FX.jumped) continue; const q = o.group.position; if (Math.abs(q.x - p.x) < 1.6 && Math.abs(q.z - p.z) < 2.4 && p.y - q.y > 1) { FX.jumped = o; FX.stats.over++; HWX.rush.style(85, 'LEAPFROG'); } }
}

// ---------- the jammer: the police helicopter and radar see nothing for a while, and whoever hunts by eye has to come close ----------
export function jam() { FX.jam = 16; g.audio.play('jam', {}); g.input.pad.rumble(0.3, 1, 260); return ''; }
function jamTick(dt) {
  if (!FX.wrapped && g.police.search) { FX.wrapped = true; const S = g.police.search, see = S.canSee; S.canSee = function (e, wide) { if (FX.jam > 0) { if (e.kind === 'heli') return false; const m = g.police.body(); if (hyp(m.x - e.pos.x, m.z - e.pos.z) > 38) return false; } return see.call(this, e, wide); }; }
  if (FX.jam <= 0) return; FX.jam -= dt; const H = g.police.heli; if (H && H.on) H.spot = false;
}

// ---------- new paint, new plates: the description they have is worthless, if nobody watched ----------
const COATS = ['#ff3d8b', '#17c3b2', '#f6c319', '#5b3df5', '#f2f2ee', '#ff6a1f', '#101216', '#2f8bff', '#8fe03a', '#b3122a']; let coat = Math.floor(Math.random() * COATS.length);
export function plates() {
  const v = car(), P = g.police; if (!v) return 'Needs a car.'; if (v.T.tank || !v.model.paint || !v.model.paint.color) return 'Not on this one.'; if (P.wanted && P.seen) return 'Not while they are watching you.'; coat = (coat + 1) % COATS.length; FX.coat = { v, t: 0, from: v.model.paint.color.clone(), to: new THREE.Color(COATS[coat]) }; v.plate = (v.plate || 0) + 1; g.audio.play('plates', {});
  const p = v.group.position; for (let i = 0; i < 26; i++) g.fx.add.emit(_a.set(p.x + rnd(-1, 1), p.y + rnd(0.3, 1.3), p.z + rnd(-2, 2)), _b.set(rnd(-1.4, 1.4), rnd(0.6, 2.4), rnd(-1.4, 1.4)), rnd(0.35, 0.8), 0.06, 0, [3, 3, 4, 1], [1, 1, 2, 0], 1, 1.5);
  if (P.wanted) { const n = P.wanted; if (P.search) { P.search.who = null; P.search.hide = 0; } P.drop(); g.hud.notify(n > 1 ? 'New plates: one star less. They look for the old car.' : 'New plates: nobody knows this car.', 'shield'); HWX.rush.style(60, 'NEW FACE'); } return '';
}
function coatTick(dt) { const c = FX.coat; if (!c) return; c.t += dt * 1.8; const k = Math.min(1, c.t); if (c.v.stowed) FX.coat = null; else { c.v.model.paint.color.copy(c.from).lerp(c.to, k * k * (3 - 2 * k)); if (k >= 1) FX.coat = null; } }

// ---------- a harder shell and tyres that mend themselves ----------
export function shell(dt) {
  const v = car(); if (!v) { FX.shellV = null; return; } if (v !== FX.shellV) { FX.shellV = v; FX.hp = v.health; FX.flatT = 0; } if (v.health < FX.hp - 0.5 && v.health > 5) v.health = FX.hp - (FX.hp - v.health) * (v.tough || 0.5); FX.hp = v.health;
  if (v.flats) { if (!FX.flatT) g.hud.notify('Your tyres mend themselves: hold on.', 'car'); FX.flatT += dt; if (FX.flatT > 3.2) { v.fixTyres(); FX.flatT = 0; g.audio.play('tacks', { vol: 0.3 }); } } else FX.flatT = 0;
}

export function tick(dt) { slickTick(dt); ringTick(dt); springTick(dt); jamTick(dt); coatTick(dt); for (const v of g.vehicles.list) if (v.oily > 0) v.oily -= dt; }
export function clear() { for (const s of FX.slicks) s.m.removeFromParent(); FX.slicks.length = 0; FX.jam = 0; FX.sprung = 0; }
