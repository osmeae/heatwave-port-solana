// The enemy fighters without the game around them: the real flight model and the real pilot (src/game/fighters.js) against a player who flies a given path. Seconds
// instead of minutes, for tuning.   node tests/fighters-node.mjs [sec=600] [from=heli|jet] [way=calm|straight|weave|chase|turn] [kill=0] [shoot=1] [trace=1] [seed=1]
import { registerHooks } from 'node:module';
import * as THREE from 'three';
const Q = Object.fromEntries(process.argv.slice(2).map((a) => a.split('='))), sec = +(Q.sec || 600), H = 1 / 60;
let sd = +(Q.seed || 1) * 7919; Math.random = () => ((sd = (sd * 16807) % 2147483647) / 2147483647);
registerHooks({ resolve: (n, c, next) => (n.startsWith('virtual:') || /\?(url|worker)/.test(n) ? { url: 'data:text/javascript,export const FILES = {}, SKY_META = {}, PICTURES = {};export default class {};', shortCircuit: true } : next(n, c)) }); globalThis.location ||= { search: '' }; globalThis.window = globalThis; globalThis.document ||= { createElement: () => ({ style: {} }) };
const { HWX } = await import('../src/core/hooks.js'), { FlightModel, RAZOR } = await import('../src/features/flight-model.js'), V = THREE.Vector3;
class Jet extends FlightModel {
  constructor(i) { super(RAZOR); this.i = i; this.look = { A: { gun: [0, 0, 0] }, world: (p, o) => o.set(p[0], p[1], p[2]).applyQuaternion(this.q).add(this.pos) }; this.pPos = new V(); this.pQ = new THREE.Quaternion(); this.reset(); }
  reset() { this.mode = 'park'; this.pos.set(-1500 - 30 * this.i, 0, -484); this.vel.set(0, 0, 0); this.bot = null; this.dead = this.crashed = false; this.health = 100; this.ctl.thr = 0; }
  airborne() { this.calm(); this.mode = 'air'; this.airT = 9; this.power = this.ctl.thr; this.engineOn = true; } ray(x, y, z, dx, dy, dz, max) { return dy < -1e-3 && y / -dy < max ? { t: y / -dy, ny: 1 } : null; }
}
HWX.planes = Array.from({ length: 6 }, (_, i) => new Jet(i)); let t = 0, shots = 0; const said = [], ord = [];
const pos = new V(-300, Q.from === 'jet' ? 420 : 130, 700), vel = new V(), from = Q.from || 'heli', v0 = from === 'jet' ? 165 : 42, me = { pos, vel, yawA: 0, isPlane: from === 'jet', attitude: () => ({ yaw }), S: {} }; let yaw = 0.4, w = 0;
const g = (HWX.g = { player: { state: 'craft', craft: me, renderPos: pos }, police: { wanted: 5, seen: true, lean: Q.lean === '1', lethal: () => true, law: { t: 0 } }, hud: { notify: (x) => said.push(`${Math.round(t)} s ${x}`) }, audio: { play() {} } });
HWX.army = { stat: {} }; HWX.airarms = { shoot: () => (shots++, null) }; HWX.ordnance = { fire: (o) => { ord.push(t); return o; } };
g.physics = { ray: () => null }; const { steer, meets } = await import('../src/features/seeker.js'), mine = [], shot = { n: 0, hit: 0, lost: [] }; let lockT = 0, lockO = null, gunT = 0;
const { fighters } = await import('../src/game/fighters.js'), F = HWX.fighters, near = [], wins = [], S = { min: 1e9, close: 0, tail: 0, front: 0, alive: 0, crash: 0, dive: 1e9 }; let win = null, kills = 0; const track = new Map();
for (let i = 0; i < sec / H; i++) {
  t = i * H; g.police.law.t = t; let want = 0; const c = HWX.planes.filter((p) => p.bot); let n = null, nd = 1e9; for (const p of c) { const d = p.pos.distanceTo(pos); if (d < nd) { nd = d; n = p; } }
  const turnTo = (x, z, m) => { const a = Math.atan2(x - pos.x, z - pos.z), e = Math.atan2(Math.sin(a - yaw), Math.cos(a - yaw)); return Math.max(-m, Math.min(m, e * 1.5)); }, big = from === 'jet';
  if (Q.way === 'chase' && n) want = turnTo(n.pos.x, n.pos.z, big ? 0.45 : 0.75); else if (Q.way === 'weave') want = Math.sin(t * 0.5) * 0.4; else if (Q.way === 'turn') want = big ? 0.3 : 0.5; else want = Math.sin(t * 0.05) * 0.1; if (Q.way !== 'turn' && (Math.abs(pos.x + 300) > 1300 || Math.abs(pos.z) > 1300) && !(Q.way === 'chase' && n)) want = turnTo(-300, 0, 0.3);
  w += Math.max(-0.05, Math.min(0.05, want - w)); yaw += w * H; vel.set(Math.sin(yaw) * v0, 0, Math.cos(yaw) * v0); pos.addScaledVector(vel, H);
  for (const p of HWX.planes) if (p.bot || p.mode === 'air') { p.fly(H); if (!Number.isFinite(p.pos.x)) throw new Error('nan'); if (p.crashed && !p.dead) { S.crash++; p.dead = true; p.mode = 'dead'; if (Q.trace) said.push(`${Math.round(t)} s CRASH ${p.bot && p.bot.mode} ${p.vel.y.toFixed(0)} m/s down`); } if (p.pos.y < 2) { p.crashed = p.dead = true; S.crash++; p.mode = 'dead'; } }
  if (i % 2 === 0) fighters(H * 2, pos, vel, true, t);
  if (+Q.shoot && n) { // his missiles: the target within 15 degrees of the nose and 1150 m, a second to lock, one every four seconds
    const r = n.pos.clone().sub(pos), d = r.length(), cos = (r.x * Math.sin(yaw) + r.z * Math.cos(yaw)) / d; if (cos > 0.965 && d < 1150 && d > 60) { if (lockO !== n) { lockO = n; lockT = 0; } lockT += H; } else lockO = null; gunT -= H;
    if (lockO && lockT > 1 && gunT <= 0) { gunT = 4; const v = r.clone().normalize(); mine.push({ p: pos.clone(), v: v.multiplyScalar(42 + v0), t: 0, max: Math.max(270, v0 + 190), life: 8, turn: 2.4, who: n, target: () => (n.dead || !n.bot ? null : n.pos), near: 1e9, d0: d, mode: n.bot.mode }); shot.n++; }
  }
  for (const o of [...mine]) { o.t += H; steer(o, H); const s = o.v.length(); if (s < o.max) o.v.multiplyScalar(Math.min(o.max, s + 150 * H) / s); const w = o.who, u = w.bot ? meets(o, w.pos, w.vel, 6.4, H) : -1; if (w.bot) o.near = Math.min(o.near, o.p.distanceTo(w.pos)); if (u >= 0) { shot.hit++; w.dead = true; w.mode = 'dead'; w.lastShooter = g.player; } else if (o.t > o.life) shot.lost.push(`${o.mode}${Math.round(o.d0)}>${Math.round(o.near)}`); if (u >= 0 || o.t > o.life || !w.bot) mine.splice(mine.indexOf(o), 1); o.p.addScaledVector(o.v, H); }
  let ahead = false; for (const p of HWX.planes) if (p.bot) { const r = p.pos.clone().sub(pos), d = r.length(), k = (r.x * Math.sin(yaw) + r.z * Math.cos(yaw)) / d; S.min = Math.min(S.min, d); S.dive = Math.min(S.dive, p.pos.y); if (d < 200) S.close += H; if (k < -0.6 && d < 500) S.tail += H; if (k > 0.82 && d > 150 && d < 1500) ahead = true; S.alive += H; const a = track.get(p.bot) || track.set(p.bot, []).get(p.bot); if (i % 120 === 0) a.push(`${Math.round(d)}${p.bot.mode[0]}${k > 0.82 ? '^' : k < -0.6 ? 'v' : ''}`); p.bot.age = (p.bot.age || 0) + H; if (+Q.kill && p.bot.age > +Q.kill) { p.dead = true; p.mode = 'dead'; p.lastShooter = g.player; kills++; } } else if (p.dead && (p.wait = (p.wait || 0) + H) > 28) { p.wait = 0; p.reset(); }
  if (ahead) { S.front += H; win ||= { t0: t }; win.t1 = t; } else if (win && t - win.t1 > 0.5) { wins.push(win.t1 - win.t0); win = null; }
}
if (win) wins.push(win.t1 - win.t0); void near;
console.log(`${from} ${Q.way || 'calm'}, ${sec} s: nearest ${Math.round(S.min)} m, <200 m ${S.close.toFixed(1)} s, on his tail ${S.tail.toFixed(1)} s, in front ${Math.round((100 * S.front) / sec)} %, windows ≥6 s ${wins.filter((x) => x >= 6).length} (per minute ${((wins.filter((x) => x >= 6).length * 60) / sec).toFixed(1)}), longest ${Math.max(0, ...wins).toFixed(0)} s, alive ${(S.alive / sec).toFixed(1)}, came ${F.stat.came.length} (${((F.stat.came.length * 600) / sec).toFixed(0)} in ten minutes), missiles ${ord.length} (every ${(sec / Math.max(1, ord.length)).toFixed(0)} s), gun ${shots}, runs ${F.stat.runs}, crashed ${S.crash}, lowest ${Math.round(S.dive)} m, kills ${kills}`);
if (+Q.shoot) console.log(`  he fired ${shot.n}, ${shot.hit} hit; missed: ${shot.lost.join(' ')}`); if (Q.why) console.log((F.stat.why || []).join(' ')); if (Q.trace) { for (const [, a] of track) console.log('  ' + a.slice(0, +(Q.len || 90)).join(' ')); for (const x of said) console.log('  ' + x); }
process.exit(0);
