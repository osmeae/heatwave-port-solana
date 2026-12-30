// Donuts with two keys. In the open the car runs wide with the gas down, or stands with the handbrake on: a keyboard has no feeling in the foot. In the ring of a takeover the game
// has it for him: gas and full steering at low speed, and the tail comes round and round on the spot. No imports: tested in Node (tests/donut-node.js).
//   spin(v, c, h, k)   v: his car, c: { x, z } the middle, h: seconds, k: 0..1 how much of it has set in; returns the new k
export function spin(v, c, h, k) {
  const b = v.body, l = b.linvel(), w = b.angvel(), sp = Math.hypot(l.x, l.z), s = Math.sign(v.steer), on = v.throttle > 0.4 && Math.abs(v.steer) > 0.55 && sp < 15 && v.grounded !== false;
  k = Math.max(0, Math.min(1, k + (on ? h * 1.8 : -h * 3))); if (!on || k <= 0) return k;
  const p = b.translation(), y = v.yaw(), a = y - s * 0.92 * k, want = 2.2 + 2.2 * k, f = Math.min(1, h * 16) * k, dx = c.x - p.x, dz = c.z - p.z, d = Math.hypot(dx, dz), pull = Math.min(2.2, d * 0.35) / (d || 1);
  b.setLinvel({ x: l.x + (Math.sin(a) * want + dx * pull - l.x) * f, y: l.y, z: l.z + (Math.cos(a) * want + dz * pull - l.z) * f }, true); b.setAngvel({ x: w.x, y: w.y + (s * 2.75 - w.y) * Math.min(1, h * 18) * k, z: w.z }, true); return k;
}
