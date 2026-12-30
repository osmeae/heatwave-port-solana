// Your car comes to you. VALET: somebody drives it round the corner, stops beside you, gets out and walks away. AIR DROP (later): it falls out of the sky under a parachute.
// The garage: the car you drove last, and the cars won from the rivals (features/rivals.js), which keep their paint, their glow and their extra power.
import * as THREE from 'three';
import { HWX } from '../../core/hooks.js';
import { GROUPS } from '../../world/physics.js';
import { Vehicle, VEHICLE_NAMES } from '../../entities/vehicles.js';
import { Geo, lin } from '../aircraft-shape.js';

const V = () => new THREE.Vector3(), hyp = Math.hypot, pick = (a) => a[Math.floor(Math.random() * a.length)]; let g = null;
export const garage = { cars: [], sel: 0, own: null }; // cars: won ones { id, type, col, second, glow, hot, name }; own: the last ordinary one { type, col }
export const init = (G) => { g = G; };
export const list = () => [...(garage.own ? [{ ...garage.own, id: 'own', name: 'Your ' + (VEHICLE_NAMES[garage.own.type] || 'car') }] : []), ...garage.cars];
export const chosen = () => { const l = list(); return l.find((c) => c.id === garage.sel) || l[l.length - 1] || null; };

// ---------- what makes a won car special ----------
let glowGeo = null; const dressed = new Set();
function glowMesh(hex) { // a soft light on the road under the car: a flat ring of colour that fades outwards, added to what is there
  if (!glowGeo) { const P = [], C = [], n = 28, ring = [[0.62, 0.8, 0], [1.0, 0.98, 1], [1.75, 1.32, 0]]; for (let r = 0; r < 2; r++) for (let i = 0; i < n; i++) { const a = (i / n) * 6.283, b = ((i + 1) / n) * 6.283, [ax, az, ak] = ring[r], [bx, bz, bk] = ring[r + 1], p = (t, x, z) => [Math.sin(t) * x, 0, Math.cos(t) * z]; for (const [q, k] of [[p(a, ax, az), ak], [p(a, bx, bz), bk], [p(b, bx, bz), bk], [p(a, ax, az), ak], [p(b, bx, bz), bk], [p(b, ax, az), ak]]) { P.push(...q); C.push(k, k, k); } } glowGeo = new THREE.BufferGeometry(); glowGeo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); glowGeo.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); glowGeo.computeBoundingSphere(); }
  const m = new THREE.Mesh(glowGeo, new THREE.MeshBasicMaterial({ color: hex, vertexColors: true, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -5, polygonOffsetUnits: -5 })); m.renderOrder = 4; return m;
}
export function dress(v, d) {
  undress(v); const M = v.model.paint; if (M && M.color && d.col) M.color.set(d.col); if (M && M.second && d.second) M.second.set(d.second); if (M && M.userData) { if (M.userData.hwDU) M.userData.hwDU.value = 0; M.userData.hwAg = 0; }
  v.hot = d.hot || 1; v.tough = d.tough || 0; v.named = d.name; v.wonId = d.id; if (d.glow && !(g.engine.q && g.engine.q.hwPh)) { const m = glowMesh(d.glow); m.scale.set(v.T.W * 0.56, 1, v.T.L * 0.53); m.position.y = 0.05; v.group.add(m); v.glowM = m; } dressed.add(v); return v;
}
function undress(v) { if (v.glowM) { v.glowM.removeFromParent(); v.glowM.material.dispose(); v.glowM = null; } v.hot = 1; v.tough = 0; v.named = v.wonId = null; dressed.delete(v); }
{ const r = Vehicle.prototype.reset; Vehicle.prototype.reset = function (...a) { if (this.glowM || this.named) undress(this); this.oily = 0; return r.apply(this, a); }; } // cars are used again for others
export function pushHot(h) { for (const v of dressed) if (v.hot > 1 && !v.kinematic && !v.stowed && !v.dead && v.driver && v.grounded && v.engineForce > 0) { const f = v.forward(), k = v.engineForce * (v.hot - 1) * h; v.body.applyImpulse({ x: f.x * k, y: 0, z: f.z * k }, true); } }

const make = (d, x, y, z, yaw) => { const v = g.vehicles.spawn(d.type, x, y, z, yaw, { paint: d.col }); v.hwMine = true; if (d.id !== 'own') dress(v, d); return v; };
const mine = (v) => { v.hwL = 0; v.mission = false; v.hwMine = true; v.siren = false; g.player.lastCar = v; };
const LINES = ['Fuelled up. Try not to scratch it.', 'She pulls to the left. That was me.', 'Keys are in it. So is my sandwich.', 'No tip? Again?', 'I took the long way. Sorry about the tyres.', 'Clean, warm and only a little stolen.', 'Bring it back in one piece. Or don\'t.'];

// ---------- the valet ----------
export const job = { on: null };
export function valet() {
  const p = g.player, d = chosen(), K = HWX.life && HWX.life.kit; if (!d || !K) return 'Drive a car first. Then it can be brought to you.'; if (p.state !== 'foot') return 'Get out first.'; if (HWX.interiors && HWX.interiors.zone) return 'Go outside first.'; if (job.on) return 'It is on its way.';
  const P = p.renderPos, old = p.lastCar; if (old && !old.stowed && !old.dead && old.group.position.distanceTo(P) < 22 && (old.wonId || 'own') === d.id) return 'It stands right there.';
  const L = K.nearLane(P.x, P.z, 230); if (!L) return 'No street near you.'; const T = g.traffic, l = L.l, far = hyp(L.x - P.x, L.z - P.z), t = Math.max(3, Math.min(l.len - 3, L.t)); let from = l, s = t - 95, before = [];
  while (s < 4 && before.length < 4) { const q = T.lanes.filter((a) => a.to === from.from && a !== from && !(a.ux * from.ux + a.uz * from.uz < -0.5)); if (!q.length) break; before.unshift([from.ax + from.ux * 3, from.az + from.uz * 3]); from = pick(q); before.unshift([from.bx - from.ux * 4, from.bz - from.uz * 4]); s += from.len + 14; }
  s = Math.max(4, Math.min(from.len - 4, s)); let x = from.ax + from.ux * s, z = from.az + from.uz * s; for (let k = 0; k < 6 && (!K.carFree(x, z, 6) || T.hwSeen(x, z, 1)); k++) { s = Math.max(4, s - 12); x = from.ax + from.ux * s; z = from.az + from.uz * s; }
  if (old && !old.stowed && old !== p.vehicle && (old.wonId || 'own') === d.id && !old.driver && !T.hwSeen(old.group.position.x, old.group.position.z, 1)) g.vehicles.remove(old); // it is this very car that comes
  const v = make(d, x, K.gy(x, z, 3) + 0.06, z, from.yaw); v.hwL = 1; v.mission = true; const J = (job.on = { v, d, t: 0, st: 'come', far, c: null, A: { pts: [...before, [l.ax + l.ux * t, l.az + l.uz * t]], i: 0, arr: 3.2 }, x: l.ax + l.ux * t, z: l.az + l.uz * t }); if (d.health) v.health = d.health;
  K.mkChar(pick(g.peds.civM)).then((c) => { if (!c) return; if (job.on !== J || J.st !== 'come') return void K.dropChar(c); J.c = c; K.seatIn(v, c); }); J.blip = { x, z, col: '#29e6ff', ic: 'V' }; HWX.life.bl.add(J.blip); K.say(`<b>Valet</b>&ensp;${far > 45 ? 'I can get as close as the street. Look at the map.' : 'On my way. Stay where you are.'}`, 3.5); return '';
}
function leave(J) { // the driver gets out on his side and is just another passer-by from now on
  const K = HWX.life.kit, v = J.v, c = J.c; if (!c) return; J.c = null; const name = c.name, w = v.doorWorld(1); K.dropChar(c); v.door(1, 1.1); g.audio.play('door', { pos: v.group.position }); K.mkPed({ x: w.x, z: w.z, y: w.y, h: v.yaw(), names: name ? [name] : undefined, want: 1.5, male: 1 }).then((e) => { if (e) setTimeout(() => { try { K.dropPed(e, true); } catch (x) {} }, 400); });
}
function valetTick(dt) {
  const J = job.on; if (!J) return; const K = HWX.life.kit, v = J.v; J.t += dt; const over = v.stowed || v.dead || g.player.state === 'dead' || g.player.state === 'busted', q = v.group.position, P = g.player.renderPos;
  if (J.c) { J.lod = (J.lod || 0) + dt; if (J.lod > 0.05) { try { J.c.drive = v.gripPoints(); J.c.update(J.lod); } catch (x) {} J.lod = 0; } }
  const end = () => { HWX.life.bl.delete(J.blip); job.on = null; if (J.c) K.dropChar(J.c); }; if (over || v.driver === g.player) { if (v.driver === g.player) mine(v); return end(); } J.blip.x = q.x; J.blip.z = q.z;
  if (J.st === 'come') {
    const d = hyp(J.x - q.x, J.z - q.z), me = hyp(P.x - q.x, P.z - q.z); J.A.cap = Math.max(3, Math.min(17, 2 + d * 0.62)); const there = K.drive(v, J.A, dt, 17) || d < 3.4 || (me < 5.5 && d < 14);
    if (there || J.t > 26) { if (!there) { const r = HWX.cheats.room(v.T.L * 0.5 + 0.35, 3.4); if (r && !g.traffic.hwSeen(q.x, q.z, 1)) { v.body.setTranslation({ x: r.x, y: r.y + 0.06, z: r.z }, true); v.body.setLinvel({ x: 0, y: 0, z: 0 }, true); } } J.st = 'stop'; J.t2 = 0; }
  } else { K.park(v); J.t2 += dt; if (J.t2 > 0.7 && !J.said) { J.said = 1; leave(J); K.say(`<b>Valet</b>&ensp;${pick(LINES)}`, 3.5); g.audio.horn(v); } if (J.t2 > 1.4) { v.brake = 0; v.handbrake = false; mine(v); end(); } }
}

// ---------- the air drop ----------
let canopy = null; const drop = { on: null };
function chute() {
  if (!canopy) { const G = new Geo(true), A = ['#ff2e86', '#f6f3ea'].map(lin), dark = lin('#1a1024'), n = 14, R = 5.2, P = (a, k, up) => { const t = 1.22 * k, r = Math.sin(t) * R * (1 - 0.05 * k * Math.abs(Math.sin(a * n * 0.5))), y = Math.cos(t) * R * 0.82 + up; return [Math.sin(a) * r, y, Math.cos(a) * r]; };
    for (let i = 0; i < n; i++) { const a0 = (i / n) * 6.2832, a1 = ((i + 1) / n) * 6.2832; for (const top of [true, false]) G.surf(2, 5, (u, w) => P(a0 + (a1 - a0) * u, 0.08 + 0.92 * w, top ? 0 : -0.06), top ? A[i % 2] : A[i % 2].map((x) => x * 0.6), { dir: [0, top ? 1 : -1, 0] }); const e = P(a0, 1, 0); G.tube([e, [Math.sin(a0) * 0.9, -4.6, Math.cos(a0) * 1.7]], 0.014, 3, dark, false); } canopy = G.build(); }
  const m = new THREE.Mesh(canopy, g.world.mats.m.vcolor); m.castShadow = true; g.engine.scene.add(m); return m;
}
export function airdrop() {
  const p = g.player, d = chosen(); if (!d) return 'Drive a car first.'; if (p.state !== 'foot') return 'Get out first.'; if (HWX.interiors && HWX.interiors.zone) return 'Go outside first.'; if (drop.on || job.on) return 'It is on its way.';
  const T = { ferrari: 4.5 }[d.type] || HWX.vehicleSize(d.type), s = HWX.cheats.room(T * 0.5 + 0.7, 7); if (!s || g.physics.ray(s.x, s.y + 2, s.z, 0, 1, 0, 110, GROUPS.STATIC)) return valet(); const old = p.lastCar; if (old && !old.stowed && !old.driver && (old.wonId || 'own') === d.id && !g.traffic.hwSeen(old.group.position.x, old.group.position.z, 1)) g.vehicles.remove(old);
  const v = make(d, s.x, s.y + 95, s.z, s.yaw); v.mission = true; drop.on = { v, s, t: 0, m: null, open: 0, vy: -24 }; g.audio.play('whiz', { vol: 0.8 }); HWX.life.kit.say('<b>Valet</b>&ensp;Look up.', 2.5); return '';
}
function dropTick(dt) {
  const D = drop.on; if (!D) return; D.t += dt; const v = D.v, q = v.group.position, h = q.y - D.s.y; if (v.stowed || v.dead) { if (D.m) D.m.removeFromParent(); drop.on = null; return; }
  if (!D.down) { if (h < 52 && !D.m) { D.m = chute(); g.audio.play('swing', { pos: q, vol: 1 }); } if (D.m) D.open = Math.min(1, D.open + dt * 2.2); const want = D.m ? -(6 + 20 * (1 - D.open)) : -34; D.vy += (want - D.vy) * Math.min(1, dt * 3); if (h < 0.9 || (v.grounded && D.t > 1)) { D.down = 0.01; mine(v); g.cam.shake(0.5); g.audio.play('land', { pos: q, vol: 1 }); g.fx.dust(q, 6); } }
  else { D.down += dt; }
  if (D.m) { const e = D.open, k = D.down ? Math.max(0, 1 - D.down / 1.5) : 1, w = D.t * 2.1; D.m.position.set(q.x + Math.sin(w) * 0.3 + (D.down ? D.down * 3 : 0), q.y + v.T.H + 4.6 - (1 - k) * 4.4, q.z + Math.cos(w * 0.8) * 0.3); D.m.scale.set((0.25 + 0.75 * e) * (0.5 + 0.5 * k), Math.max(0.04, (1.3 - 0.3 * e) * k), (0.25 + 0.75 * e) * (0.5 + 0.5 * k)); D.m.rotation.y = w * 0.1; if (k <= 0) { D.m.removeFromParent(); drop.on = null; } } else if (D.down > 1) drop.on = null;
}
export function dropSub() { const D = drop.on; if (!D || D.down) return; const b = D.v.body, a = b.angvel(); b.setLinvel({ x: 0, y: D.vy, z: 0 }, true); b.setAngvel({ x: a.x * 0.9, y: 0.25, z: a.z * 0.9 }, true); }

export function tick(dt) {
  valetTick(dt); dropTick(dt); const p = g.player, v = p.state === 'car' ? p.vehicle : null; // remember what he drives
  if (v && !v.dead && !v.T.tank && !v.wonId && (v !== garage.last || (garage.at = (garage.at || 0) - dt) < 0)) { garage.at = 6; garage.last = v; if (!v.mission) garage.own = { type: v.type, col: v.model.paint && v.model.paint.color ? '#' + v.model.paint.color.getHexString() : '' }; } if (v && v.wonId) garage.sel = v.wonId; else if (v && !v.mission) garage.sel = 'own';
  const n = g.sky ? (g.sky.lamps ?? g.sky.night ?? 0) : 0; for (const w of dressed) if (w.glowM) w.glowM.material.opacity = 0.16 + 0.6 * n;
}
export function clear() { if (job.on) { HWX.life.bl.delete(job.on.blip); if (job.on.c) HWX.life.kit.dropChar(job.on.c); job.on = null; } if (drop.on) { if (drop.on.m) drop.on.m.removeFromParent(); drop.on = null; } }
