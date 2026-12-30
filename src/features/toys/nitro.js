// NITRO: hold Shift. Daring moves fill the bottle (features/rush.js calls HWX.toys.fuel), so whoever wants to stay fast has to stay cheeky. Cars and boats.
// The push is a real force on the body: it needs wheels on the road, and it fades above the top speed of the car, so nobody takes off.
import * as THREE from 'three';
import { HWX } from '../../core/hooks.js';
import { carSpec } from '../../entities/carspec.js';
import * as jet from './flame.js';

const V = () => new THREE.Vector3(), _p = V(), _b = V(), _v = V(), PUSH = 9.5, USE = 27, cl = (x, a, b) => (x < a ? a : x > b ? b : x);
export const nitro = { tank: 100, on: false, k: 0, free: false, loop: null, t: 0 };

// 0..1: how hard it pushes at this speed
const fade = (sp, top) => cl(1 - (sp - top * 1.08) / (top * 0.2), 0, 1);

// one physics sub-step
export function push(g, h) {
  if (!nitro.on) return; const p = g.player, v = p.state === 'car' ? p.vehicle : null, b = !v && p.state === 'craft' && p.craft && p.craft.isBoat ? p.craft : null;
  if (v && !v.dead && !v.stowed && !v.kinematic) { const f = v.forward(), l = v.body.linvel(), sp = Math.hypot(l.x, l.z), top = carSpec(v.type, v.T).top / 3.6, k = PUSH * v.T.mass * h * fade(sp, top) * (v.grounded ? 1 : 0.35); v.body.applyImpulse({ x: f.x * k, y: v.grounded ? 0 : f.y * k, z: f.z * k }, true); }
  else if (b) { const s = Math.sin(b.yaw), c = Math.cos(b.yaw), sp = b.vx * s + b.vz * c, k = 11 * h * fade(sp, b.k.vmax * 1.12) * (0.35 + 0.65 * (b.wet ?? 1)); b.vx += s * k; b.vz += c * k; }
}

// cars: a jet at every pipe (flame.js) and sparks that stay behind; boats: fire in the spray
const HOT = [[7, 4.6, 1.6, 1], [5, 1.3, 0.25, 0]], BLUE = [[1.5, 2.6, 8, 1], [2.4, 0.8, 5, 0]], GOLD = [[8, 6, 2.4, 1], [6, 2.2, 0.2, 0]];
function flames(g, dt, lean) {
  const p = g.player, v = p.state === 'car' ? p.vehicle : null, F = g.fx, n = lean ? 1 : 2; if (!F || !F.add) return; nitro.t += dt; const hot = nitro.free ? GOLD : BLUE;
  if (v) {
    jet.burn(v, dt, 0.35 + 0.75 * nitro.k, nitro.free ? [5, 2.6, 0.5] : [0.7, 1.5, 5]); if (lean || Math.random() > 0.5) return; const f = v.forward(), l = v.body.linvel(), q = jet.pipesOf(v), x = Math.random() < 0.5 ? q.x : -q.x;
    v.group.localToWorld(_p.set(x, q.y, q.z - 0.5)); _p.x += l.x * dt; _p.z += l.z * dt; const s = 9 + Math.random() * 9; _v.set(l.x - f.x * s + (Math.random() - 0.5) * 2, l.y + Math.random() * 1.6, l.z - f.z * s + (Math.random() - 0.5) * 2); F.add.emit(_p, _v, 0.16 + Math.random() * 0.2, 0.07, 0.02, HOT[0], HOT[1], 0.6, 4);
  } else if (p.craft && p.craft.isBoat) {
    const b = p.craft, s = Math.sin(b.yaw), c = Math.cos(b.yaw); for (const x of [0.4, -0.4]) { _p.set(b.x - s * (b.len / 2 + 0.1) + c * x, b.y + 0.55, b.z - c * (b.len / 2 + 0.1) - s * x); for (let i = 0; i < n; i++) { const k = 6 + Math.random() * 6; _v.set(b.vx - s * k, 0.4 + Math.random() * 0.6, b.vz - c * k); F.add.emit(_p, _v, 0.06 + Math.random() * 0.06, 0.44, 0.16, hot[0], hot[1], 0.4, 0); if (Math.random() < 0.5) F.add.emit(_p, _v, 0.12, 0.24, 0.36, HOT[0], HOT[1], 0.6, 0); } }
  }
}

// once per frame. want: the key is held; may: he has it and sits in something that can use it
export function tick(g, dt, want, may, lean) {
  const p = g.player, v = p.state === 'car' ? p.vehicle : null, N = nitro, go = may && want && (N.tank > 0.5 || N.free) && !(v && (v.dead || v.speed < -1)) && !(N.empty && want); if (!want) N.empty = false;
  if (go && !N.on) { N.on = true; g.audio.play('nitro_go', { pos: v ? v.group.position : null }); g.cam.shake(0.22); g.input.pad.rumble(0.8, 0.6, 180); if (g.fx.flash && v) g.fx.flash(_p.copy(v.group.position).addScaledVector(v.forward(), -v.T.L / 2 - 0.6).setY(v.group.position.y + 0.6), 0x6fb8ff, 14, 0.12, 9); }
  else if (!go && N.on) { N.on = false; g.audio.play('nitro_end', { pos: v ? v.group.position : null }); }
  if (N.on) { if (!N.free) { N.tank -= USE * dt; if (N.tank <= 0) { N.tank = 0; N.empty = true; } } flames(g, dt, lean); if ((N.rt = (N.rt || 0) - dt) <= 0) { N.rt = 0.1; g.input.pad.rumble(0.32, 0.5, 130); } } else if (may) N.tank = Math.min(100, N.tank + dt * 0.9);
  jet.tick(dt); N.k += ((N.on ? 1 : 0) - N.k) * Math.min(1, dt * (N.on ? 7 : 3.5)); if (N.k < 0.004) N.k = 0; if (HWX.chase) HWX.chase.push = N.k * 9; if (!v && N.k > 0.01) g.cam.hwFx = N.k * 7;
  const M = g.audio.mix; if (M) { if (N.k > 0.02 && !N.loop) N.loop = M.loop('nitro', { bus: 'engine', filter: true }); if (N.loop) N.loop.set(g.paused ? 0 : N.k * 0.34, 0.92 + 0.3 * N.k, 900 + 9000 * N.k); }
}
