// What one sees when an aircraft is hit in a fight: sparks, pieces that break off, a wreck that falls, the pilot under his parachute, and a short glance at it all. Also the titles and the money of the air war.
//   spark(what, at, mine)  a shell has hit an aircraft in the air        fell(p, B, his)  it is lost (called by game/fighters.js, B = its pilot)
//   wave(n) / won()        a new pair comes / all of them are down       eject(pos, vel, name)  a pilot under a parachute; those who fall into the sea wait there (S.sea)
import * as THREE from 'three';
import { HWX } from '../core/hooks.js';
import { hwPh } from '../core/vendor-hooks.js';
import { canopyGeo } from './parachute.js';
import { Geo, lin } from './aircraft-shape.js';

const V = () => new THREE.Vector3(), _a = V(), _b = V(), _c = V(), _q = new THREE.Quaternion(), _m = new THREE.Matrix4(), _s = V(), UP = new THREE.Vector3(0, 1, 0), rnd = Math.random, clamp = (x, a, b) => (x < a ? a : x > b ? b : x), MAX = 28;
const S = (HWX.airdown = { bits: [], chutes: [], sea: [], glance: 0, at: V(), last: -99, t: 0, mesh: null, shown: 0 });
const PAY = { rookie: [250, 1], pair: [600, 3], wing: [400, 2], major: [2000, 6], raider: [500, 3], ace: [0, 0] };

// ---------- pieces ----------
function build(g) { const G = new Geo(true), c = lin('#8b949a'), d = lin('#2b2f33'); G.box([0, 0, 0], [0.62, 0.05, 0.34], c); G.box([0.2, 0.03, 0.22], [0.2, 0.04, 0.2], d); S.mesh = new THREE.InstancedMesh(G.build(), g.world.mats.m.vcolor, MAX); S.mesh.count = 0; S.mesh.frustumCulled = false; S.mesh.name = 'airbits'; g.engine.scene.add(S.mesh); }
function bit(at, vel, size, smoke) { if (S.bits.length >= MAX) S.bits.shift(); S.bits.push({ p: at.clone(), v: vel.clone().multiplyScalar(0.72).add(_c.set((rnd() - 0.5) * 22, rnd() * 14 - 2, (rnd() - 0.5) * 22)), ax: V().set(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).normalize(), w: 5 + rnd() * 12, a: rnd() * 6, s: size, t: 0, smoke, puff: 0 }); }
S.spark = (what, at, mine) => {
  const g = HWX.g, d = at.distanceTo(g.engine.camera.position), k = 1 + Math.min(2.4, d / 130), vel = what.vel || _b.set(0, 0, 0); for (let i = 0; i < 4; i++) g.fx.add.emit(at, _a.copy(vel).multiplyScalar(0.8).add(_c.set((rnd() - 0.5) * 26, (rnd() - 0.4) * 20, (rnd() - 0.5) * 26)), 0.22 + rnd() * 0.25, 0.13 * k, 0, [11, 7, 2.6, 1], [5, 1.4, 0.2, 0], 0.6, 9); g.fx.add.emit(at, vel, 0.07, 1.5 * k, 0.6, [9, 5, 1.6, 1], [5, 1.4, 0.2, 0], 0);
  if (!mine || !what.bot || S.t - (what.bot.bitT || -9) < 0.28) return; what.bot.bitT = S.t; bit(at, vel, 0.6 + rnd() * 1.1, rnd() < 0.4); g.fx.smoke.emit(at, _a.copy(vel).multiplyScalar(0.5), 1.4, 0.8 * k, 2.6 * k, [0.16, 0.15, 0.15, 0.8], [0.4, 0.4, 0.4, 0], 0.8, -0.3);
};

// ---------- the pilot gets out ----------
let CH = null; function chuteGeo() { if (CH) return CH; const c = canopyGeo(), G = new Geo(true), suit = lin('#4a4f3a'), hat = lin('#e9e6de'), dark = lin('#1b1c1f'); G.pill([0, -5.35, 0], [0.2, 0.32, 0.15], 0.6, suit, 10); G.pill([0, -4.88, 0.02], [0.13, 0.15, 0.14], 1, hat, 10); for (const s of [1, -1]) { G.tube([[s * 0.16, -5.15, 0], [s * 0.24, -4.8, 0], [s * 0.22, -4.45, 0]], 0.05, 6, suit); G.tube([[s * 0.1, -5.6, 0], [s * 0.12, -6.0, 0.12], [s * 0.12, -6.4, 0.02]], 0.07, 6, suit); G.pill([s * 0.12, -6.46, 0.06], [0.06, 0.05, 0.13], 0.6, dark, 6); } CH = { c, m: G.build() }; return CH; }
S.eject = (pos, vel, name) => {
  const g = HWX.g; if (S.chutes.length > 2) end(S.chutes.shift()); const G = chuteGeo(), M = g.world.mats.m.vcolor, root = new THREE.Group(), c = new THREE.Mesh(G.c, M), m = new THREE.Mesh(G.m, M); c.castShadow = true; c.visible = false; root.add(c, m); root.position.copy(pos); g.engine.scene.add(root);
  const o = { root, c, name, v: vel.clone().multiplyScalar(0.35).setY(34), t: 0, open: 0, yaw: rnd() * 6.28, down: 0 }; S.chutes.push(o); for (let i = 0; i < 8; i++) g.fx.smoke.emit(_a.copy(pos).addScaledVector(UP, i * 0.7), _b.set((rnd() - 0.5) * 3, -4, (rnd() - 0.5) * 3), 1.6, 0.5, 2, [0.95, 0.95, 0.95, 0.7], [0.9, 0.9, 0.9, 0], 1); return o;
};
function end(o) { o.root.removeFromParent(); o.gone = true; }
function hang(g, o, dt) {
  o.t += dt; const p = o.root.position, W = HWX.water;
  if (!o.down) { if (o.t < 1.1) o.v.y -= 26 * dt; else { o.open = Math.min(1, o.open + dt / 0.9); const k = 1 - Math.exp(-1.6 * o.open * dt); o.v.x += (Math.sin(o.yaw) * 5 - o.v.x) * k; o.v.z += (Math.cos(o.yaw) * 5 - o.v.z) * k; o.v.y += (-5.2 - o.v.y) * k - 9.8 * (1 - o.open) * dt; } p.addScaledVector(o.v, dt); if ((o.look = (o.look || 0) - dt) <= 0) { o.look = 0.4; const s = W && W.isWater && W.isWater(p.x, p.z) ? W.surfaceY(p.x, p.z) : -99; o.wet = s > -50; o.floor = o.wet ? s : g.physics.groundY(p.x, p.z, p.y) || 0; } if (p.y - 6.3 < o.floor) { o.down = o.t; if (o.wet) { S.sea.push({ x: p.x, z: p.z, name: o.name, t: S.t }); if (S.sea.length > 2) S.sea.shift(); } } }
  const c = o.c; c.visible = o.open > 0.03 && !(o.down && o.t - o.down > 1.6); const e = o.open, f = o.down ? clamp(1 - (o.t - o.down) / 1.5, 0.04, 1) : 1; c.scale.set(0.15 + 0.85 * e, f, 0.3 + 0.7 * e); if (o.down) c.position.y = -4.5 * (1 - f); o.root.rotation.set(Math.sin(o.t * 1.3) * 0.12 * e * f, o.yaw, Math.sin(o.t * 0.9 + 1) * 0.16 * e * f);
  if ((o.down && o.t - o.down > (o.wet ? 3 : 9)) || o.t > 75 || p.distanceTo(g.player.renderPos) > 2200) return end(o); o.root.visible = p.distanceToSquared(g.engine.camera.position) < 2.2e6;
}

// ---------- an aircraft is lost ----------
S.fell = (p, B, his) => {
  const g = HWX.g, d = p.pos.distanceTo(g.engine.camera.position), v = p.wr ? _b.copy(p.wr.v) : _b.copy(p.vel), near = d < 900; HWX.gunfx.fireball(p.pos, _c.copy(v), 1.15); if (near) for (let i = 0; i < (hwPh() ? 6 : 11); i++) bit(p.pos, v, 0.8 + rnd() * 2.2, i < 4); if (B.who.rank !== 'raider' || rnd() < 0.5) S.eject(p.pos, v, B.name);
  if (!his) return; const [cash, rep] = PAY[B.who.rank] || PAY.rookie, L = HWX.life && HWX.life.kit; if (L && cash) L.award(cash, rep, 0, `${B.name} shot down`); if (HWX.rush && HWX.rush.style) HWX.rush.style(150, 'Air kill'); if (HWX.airarms) HWX.airarms.tell(true); g.input.pad.rumble(0.7, 0.5, 300);
  if (d < 750 && (S.t - S.last > 14 || !HWX.fighters.bots.length)) glance(p, HWX.fighters.bots.length ? 0.75 : 1.25);
};
// a short glance: time slows down, the eyes go to the fire. Not for whoever has switched motion effects off
function glance(p, sec) { const g = HWX.g; if (g.settings.motion === 0 || g.slowmo !== 1 || g.deathT !== undefined) return; _a.copy(p.pos).sub(g.engine.camera.position).normalize(); if (_a.dot(g.engine.camera.getWorldDirection(_c)) < 0.55) return; S.last = S.t; S.glance = S.sec = sec; S.who = p; S.sm = 1; }
S.cam = (cc, C) => { if (S.glance <= 0 || !S.who) return; const k = clamp((S.sec - S.glance) / 0.18, 0, 1) * clamp(S.glance / 0.35, 0, 1); _m.lookAt(C.position, S.who.pos, UP); _q.setFromRotationMatrix(_m); C.quaternion.slerp(_q, 0.55 * k); cc.fovTarget -= 15 * k; };
function slow(g, real) { if (S.glance <= 0) return; if (g.slowmo !== S.sm || g.deathT !== undefined || g.player.state !== 'craft') { if (g.slowmo === S.sm) g.slowmo = 1; S.glance = 0; return; } S.glance -= real; const e = S.sec - S.glance; g.slowmo = S.sm = S.glance <= 0 ? 1 : S.glance < 0.35 ? 1 - 0.68 * (S.glance / 0.35) : Math.max(0.32, 1 - e * 5); }

// ---------- titles ----------
const TITLE = [['DOBBS AND PICKLE', 'First week on the job'], ['SALT AND PEPPER', 'The white one runs, the black one comes from behind'], ['MAJOR KROL', 'Forty years in the air. He knows every trick']];
S.wave = (n) => { const g = HWX.g, t = TITLE[n - 1]; if (t) g.hud.big(g.police.lean && n < 3 ? t[0].split(' AND ')[0] : t[0], t[1], false, 3.2); const c = g.player.craft; if (n > 1 && c && c.isPlane && c.health < 85) { c.health = Math.min(100, c.health + 40); if (c.health > 40) c.engineK = 1; g.hud.notify('You patched up the jet.'); } };
S.won = () => { const L = HWX.life && HWX.life.kit; HWX.g.hud.big('THE SKY IS YOURS', 'Nobody is left who dares to come up', true); if (L) L.award(2500, 10, 0, 'Air war won'); };

HWX.tick.push((g, dt) => {
  if (g.state !== 'play') return; S.t += dt; slow(g, g.slowmo > 0 ? dt / g.slowmo : dt); for (let i = S.chutes.length - 1; i >= 0; i--) { hang(g, S.chutes[i], dt); if (S.chutes[i].gone) S.chutes.splice(i, 1); }
  if (!S.bits.length) { if (S.shown) { S.shown = S.mesh.count = 0; } return; } if (!S.mesh) build(g); let n = 0;
  for (let i = S.bits.length - 1; i >= 0; i--) { const b = S.bits[i]; b.t += dt; if (b.t > 6 || b.p.y < -1) { if (b.p.y < 1) g.fx.smoke.emit(b.p.setY(0), _a.set(0, 7, 0), 0.9, 0.5, 1.6, [0.93, 0.97, 1, 0.6], [0.93, 0.97, 1, 0], 0.6, 9); S.bits.splice(i, 1); continue; } b.v.multiplyScalar(Math.exp(-0.35 * dt)); b.v.y -= 9.8 * dt; b.p.addScaledVector(b.v, dt); b.a += b.w * dt; S.mesh.setMatrixAt(n++, _m.compose(b.p, _q.setFromAxisAngle(b.ax, b.a), _s.setScalar(b.s))); if (b.smoke && b.t < 3 && (b.puff -= dt) <= 0) { b.puff = 0.05; g.fx.smoke.emit(b.p, _a.set(0, 0.5, 0), 1.7, 0.5 * b.s, 1.5 * b.s, [0.1, 0.1, 0.1, 0.75], [0.35, 0.35, 0.35, 0], 0.7, -0.3); if (b.t < 1.4) g.fx.add.emit(b.p, _a.set(0, 0, 0), 0.12, 0.9 * b.s, 0, [8, 3.4, 0.8, 1], [3, 0.7, 0.1, 0], 0); } }
  S.mesh.count = S.shown = n; S.mesh.instanceMatrix.needsUpdate = true;
});
