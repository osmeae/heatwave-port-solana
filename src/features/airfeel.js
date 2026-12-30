// The feeling of speed and height: vapour behind everybody's wing tips in hard turns, wisps of cloud to fly through, spray over the sea, houses and other aircraft that rush by, the crack of the sound
// barrier, and a camera that trembles when the ground is near. Everything here uses the particles, ribbons and shaders the game has anyway; a weak machine or phone gets less of it.
import * as THREE from 'three';
import { HWX } from '../core/hooks.js';
import { hwPh } from '../core/vendor-hooks.js';
import { hwCS } from '../core/camshake.js';
import { Vapour } from './flight-fx.js';
import { flightMats, day } from './flight-kit.js';

const V = () => new THREE.Vector3(), _a = V(), _b = V(), _r = V(), rnd = Math.random, clamp = (x, a, b) => (x < a ? a : x > b ? b : x), sst = (a, b, x) => { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };
const S = (HWX.airfeel = { near: 0, side: 1, look: 0, whooshT: 0, ribbons: [], path: 0, boomT: 0, by: new Map(), stat: { whoosh: 0, flyby: 0, boom: 0, cloud: 0, spray: 0 } });

// ---------- the ribbons of the others ----------
function ribbons(g, dt, bots) {
  const cam = g.engine.camera.position; for (let i = 0; i < 3; i++) { const p = bots[i], R = S.ribbons[i]; if (!p) { if (R) R.update(dt, [_a, _b], 0, cam); continue; } const r = R || (S.ribbons[i] = new Vapour(g.engine.scene, flightMats(g).air.clone(), 1.1)); if (r.who !== p) { r.who = p; r.m.visible = false; r.alive = 0; } r.m.material.color.setScalar(day(g) * 1.35); r.update(dt, p.look.A.tips.map((q, j) => p.look.world(q, j ? _b : _a)), sst(3.2, 5.5, Math.abs(p.bot.n)), cam); }
}
// ---------- what rushes by ----------
function houses(g, p, v, dt) {
  S.near = Math.max(0, S.near - dt * 1.6); S.whooshT -= dt; if (v < 45) return; if ((S.look -= dt) > 0) return; S.look = 0.05; S.side = -S.side; _r.set(p.vel.z, 0, -p.vel.x).normalize().multiplyScalar(S.side); const h = p.ray(p.pos.x, p.pos.y, p.pos.z, _r.x, 0, _r.z, 34); if (!h || h.kind === 'pole') { if (p.agl < 12) S.near = Math.max(S.near, 0.5 * sst(45, 110, v)); return; }
  S.near = Math.max(S.near, (1 - h.t / 40) * sst(45, 110, v)); if (S.whooshT > 0) return; S.whooshT = 0.32; S.stat.whoosh++; HWX.airSound.whoosh((1 - h.t / 40) * sst(45, 120, v)); g.cam.shake(0.1 * (1 - h.t / 40)); if (h.t < 15 && v > 65 && !((S.closeT || 0) > S.clock)) { S.closeT = S.clock + 4; if (HWX.rush && HWX.rush.style) HWX.rush.style(40, 'Close shave'); }
}
function others(g, p) { // another aircraft passes: loud and short
  for (const b of HWX.fighters.bots) { const d = b.pos.distanceTo(p.pos), o = S.by.get(b) || { d, t: -9 }; if (d < 95 && d > o.d && S.clock - o.t > 3 && _a.copy(b.vel).sub(p.vel).length() > 45) { o.t = S.clock; S.stat.flyby++; HWX.airSound.flyby(b.pos, 1 - d / 160); g.cam.shake(0.22 * (1 - d / 120)); } o.d = d; S.by.set(b, o); } if (S.by.size > 9) S.by.clear();
}
// ---------- air one can see ----------
function clouds(g, p, v, dt) { // wisps some seconds ahead of him; they are there for a moment and give the empty sky a scale
  if (hwPh() || g.engine.qualityName === 'low' || p.pos.y < 55 || p.pos.y > 1100) return; S.path += v * dt; if (S.path < 70) return; S.path = 0; const a = rnd() * 6.28, r = 16 + rnd() * 60; _a.copy(p.vel).divideScalar(v); _b.crossVectors(_a, _r.set(0, 1, 0)).normalize(); _r.crossVectors(_b, _a); _a.multiplyScalar(230 + rnd() * 160).add(p.pos).addScaledVector(_b, Math.cos(a) * r).addScaledVector(_r, Math.sin(a) * r * 0.7); if (_a.y < 50) return; const n = rnd() < 0.35 ? 3 : 1; S.stat.cloud += n;
  for (let i = 0; i < n; i++) g.fx.smoke.emit(_b.copy(_a).add(_r.set((rnd() - 0.5) * 16, (rnd() - 0.5) * 6, (rnd() - 0.5) * 16)), _r.set(0, 0, 0), 5.5, 9 + rnd() * 13, 5, [1, 1, 1, 0.2 + rnd() * 0.14], [1, 1, 1, 0], 0, 0);
}
function spray(g, p, v, dt) { // skimming the sea: a white tail behind him, and drops on the way
  const wet = p.gnd && p.gnd.water; if (!wet || p.agl > 17 || v < 42) return; S.stat.spray++; const k = (1 - p.agl / 18) * sst(42, 100, v); S.near = Math.max(S.near, k * 0.7); _b.copy(p.vel).divideScalar(v); for (let i = 0; i < 90 * dt * k + rnd(); i++) { const s = rnd() < 0.5 ? 1 : -1; _a.copy(p.pos).addScaledVector(_b, -7 - rnd() * v * dt).add(_r.set(-_b.z * s * (1 + rnd() * 2.6), 0, _b.x * s * (1 + rnd() * 2.6))); _a.y = p.gnd.y + 0.2; g.fx.smoke.emit(_a, _r.set(-_b.z * s * 5 + _b.x * v * 0.12, 5 + 9 * rnd() * k, _b.x * s * 5 + _b.z * v * 0.12), 1.1 + rnd() * 0.6, 0.7, 3.6, [0.95, 0.98, 1, 0.5 * k + 0.12], [0.95, 0.98, 1, 0], 0.8, 8); }
}
function barrier(g, p, v, dt) { S.boomT -= dt; if (v > 258 && !S.fast && S.boomT <= 0) { S.fast = true; S.boomT = 25; S.stat.boom++; HWX.airSound.boom(); g.cam.shake(0.4); _b.copy(p.vel).divideScalar(v); _r.crossVectors(_b, _a.set(0, 1, 0)).normalize(); const U = V().crossVectors(_r, _b); for (let i = 0; i < 26; i++) { const a = (i / 26) * 6.28; _a.copy(p.pos).addScaledVector(_b, 1).addScaledVector(_r, Math.cos(a) * 3.4).addScaledVector(U, Math.sin(a) * 3.4); g.fx.smoke.emit(_a, V().copy(p.vel).multiplyScalar(0.985).addScaledVector(_r, Math.cos(a) * 9).addScaledVector(U, Math.sin(a) * 9), 0.55, 1.6, 4, [1, 1, 1, 0.75], [1, 1, 1, 0], 0); } } else if (v < 235) S.fast = false; }

S.clock = 0; S.cam = (cc, C, p, dt) => { const k = S.near * [0, 0.55, 1][hwCS()]; if (k > 0.01) { const t = S.clock; C.rotateY((Math.sin(t * 57) + Math.sin(t * 31 + 1)) * 0.0021 * k); C.rotateX((Math.sin(t * 49 + 2) + Math.sin(t * 27)) * 0.0024 * k); } if (HWX.airdown) HWX.airdown.cam(cc, C); void dt; };
HWX.tick.push((g, dt) => {
  if (g.state !== 'play' || g.paused || !(dt > 0)) return; S.clock += dt; const F = HWX.fighters; if (F && (F.bots.length || S.had)) { ribbons(g, dt, F.bots); S.had = F.bots.length > 0 || S.ribbons.some((r) => r && r.m.visible); }
  const c = g.player.state === 'craft' ? g.player.craft : null, p = c && c.isPlane && c.mode === 'air' ? c : null; if (!p) { S.near = 0; return; } const v = p.vel.length() || 1; houses(g, p, v, dt); if (F && F.bots.length) others(g, p); clouds(g, p, v, dt); spray(g, p, v, dt); if (p.S.army) barrier(g, p, v, dt);
});
