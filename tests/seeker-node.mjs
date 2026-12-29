// Can a missile be shaken off, and when? The real seeking head (src/features/seeker.js) against a target that flies as the helicopter and the jet really turn
// (measured in the game: 34 m/s² sideways at 48 m/s, reached in about 0.6 s; jets 30 degrees a second).   node tests/seeker-node.mjs [n=200]
import * as THREE from 'three';
import { registerHooks } from 'node:module';
globalThis.window ||= globalThis; globalThis.location ||= { search: '' }; globalThis.document ||= { createElement: () => ({ style: {}, getContext: () => null }), addEventListener() {} };
registerHooks({ resolve: (n, c, next) => (n.startsWith('virtual:') || /\?(url|worker)/.test(n) ? { url: 'data:text/javascript,export const FILES = {}, SKY_META = {}, PICTURES = {};export default class {};', shortCircuit: true } : next(n, c)) }); // (what Vite makes while it builds)
const Q = Object.fromEntries(process.argv.slice(2).map((a) => a.split('='))), N = +(Q.n || 200); let sd = 77; const rnd = () => ((sd = (sd * 16807) % 2147483647) / 2147483647), between = (a, b) => a + (b - a) * rnd(), V = THREE.Vector3; let bad = 0;
const { HWX } = await import('../src/core/hooks.js'); HWX.g = { physics: { ray: () => null } }; const { steer, meets } = await import('../src/features/seeker.js');
const CRAFT = { helicopter: { v: 48, pull: +(Q.hp || 34), rise: 0.42, y: 160, r: 2.6, body: 4 }, jet: { v: 165, pull: 86, rise: 0.25, y: 420, r: 3.4, body: 6 } };
// press: how many seconds before it arrives he turns, hold: for how long
function one(S, press, hold, dt) {
  const yaw0 = between(-3, 3), p = new V(0, S.y, 0), vel = new V(), who = { isPlane: 1, vel }, D = between(700, 1150), off = yaw0 + [Math.PI, 2.4, Math.PI / 2, -2.4][Math.floor(rnd() * 4)] + between(-0.2, 0.2), from = new V(Math.sin(off) * D, S.y + between(0, 70), Math.cos(off) * D), dir = p.clone().sub(from).normalize().applyAxisAngle(new V(0, 1, 0), between(-0.1, 0.1)), max = Math.min(330, Math.max(230, S.v + 130)), o = { kind: 'missile', p: from, v: dir.multiplyScalar(210), t: 0, max, life: 9, turn: 0.9, pull: 150, view: 0.95, shy: 1, who, drop: 0, target: () => p };
  let yaw = yaw0, a = 0, t0 = 0, near = 1e9; const side = rnd() < 0.5 ? 1 : -1; vel.set(Math.sin(yaw) * S.v, 0, Math.cos(yaw) * S.v); for (let t = 0; t < 10; t += dt) {
    if (!t0 && o.tgo !== undefined && o.tgo < press && o.t > 0.3) t0 = t || 1e-3; const on = t0 && t - t0 < hold; a += ((on ? S.pull * side : 0) - a) * (1 - Math.exp(-dt / S.rise)); yaw += (a / S.v) * dt; vel.set(Math.sin(yaw) * S.v, 0, Math.cos(yaw) * S.v); p.addScaledVector(vel, dt); o.t += dt; if (o.t > o.life) break; steer(o, dt); const s = o.v.length(); if (s < max) o.v.multiplyScalar(Math.min(max, s + 150 * dt) / s);
    if (meets(o, p, vel, o.lost ? S.body : S.r + 1, dt) >= 0) return { hit: 1, t, near: 0 }; o.p.addScaledVector(o.v, dt); near = Math.min(near, o.p.distanceTo(p)); if (o.lost && o.lostT > 1.6) break;
  } return { hit: 0, near, why: o.lost };
}
for (const [name, S] of Object.entries(CRAFT)) for (const dt of [1 / 30, 1 / 60]) {
  const row = (press, hold) => { let miss = 0, t = 1e9, nr = 0; for (let i = 0; i < N; i++) { const r = one(S, press, hold, dt); if (!r.hit) { miss++; nr += r.near; } else t = Math.min(t, r.t); } return { k: miss / N, t, near: nr / Math.max(1, miss) }; }, line = (list, hold) => list.map((x) => { const r = row(x, hold); return `${x} s ${Math.round(r.k * 100)}%`; }).join(' · ');
  const st = row(0, 0), ok = row(1.5, 9), early = row(5, 1.2); console.log(`${name}, ${Math.round(1 / dt)} pictures a second: straight ahead ${Math.round(st.k * 100)} % miss him (first hit after ${st.t.toFixed(1)} s) · turn held from … before: ${line([4, 3, 2.4, 2, 1.8, 1.5, 1.2, 1, 0.8, 0.6, 0.4], 9)} · passing at ${Math.round(ok.near)} m · too early and over again (5 s before, for 1.2 s): ${Math.round(early.k * 100)} %`);
  for (const [t, c] of [['straight ahead it hits', st.k < 0.15], ['at least 2.5 s to react', st.t >= 2.5], ['a hard turn in time saves him', ok.k >= 0.85], ['too early does not', early.k < 0.5]]) { console.log((c ? 'ok    ' : 'FAIL  ') + name + ': ' + t); if (!c) bad++; }
}
process.exit(bad ? 1 : 0);
