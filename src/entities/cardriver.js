import { GROUPS } from '../world/physics.js';
import { HWX } from '../core/hooks.js';

// Reflexes for cars driven by the computer (police, racers, getaway cars). The game code decides where they want to go and how fast. Ten times a second this
// plays a few steering choices two seconds ahead against all moving cars and the walls, takes the one closest to what the driver wants that is free, and
// brakes when none is. Police do not dodge the player: he is the one they are after. Nor does a driver in a rage (game/tempers.js).
const cl = (x, a, b) => (x < a ? a : x > b ? b : x);
const TRY = [0, 0.1, -0.1, 0.22, -0.22, 0.42, -0.42, 0.7, -0.7, 1, -1], SEE = 2.2, near = [];

function look(v, S, s) {
  const p = v.group.position, f = v.forward(), h = Math.hypot(f.x, f.z) || 1, fx = f.x / h, fz = f.z / h, me = v.sys.game.player, want = S.wantSteer, L = v.T.L / 2, W = v.T.W / 2, push = S.s.grip * 9;
  let n = 0;
  for (const o of v.sys.list) { // cars that could matter, seen from the driver's seat: left, ahead, their speed, half size
    if (o === v || o.stowed || ((v.police || (v.ai && v.ai.st === 'mad')) && me && o === me.vehicle)) continue;
    const x = o.group.position.x - p.x, z = o.group.position.z - p.z, ahead = x * fx + z * fz, left = x * fz - z * fx; if (ahead < -4 || ahead > 16 + s * SEE || Math.abs(left) > 40) continue;
    const w = o.kinematic ? o.kinVel : o.body.linvel(), wx = w ? w.x : 0, wz = w ? w.z : 0, g = o.forward(), par = Math.abs(g.x * fx + g.z * fz), c = near[n] || (near[n] = {}); n++;
    c.x = left; c.z = ahead; c.vx = wx * fz - wz * fx; c.vz = wx * fx + wz * fz; c.w = (o.T.W * par + o.T.L * (1 - par)) / 2 + W + 0.3; c.l = (o.T.L * par + o.T.W * (1 - par)) / 2 + L + 0.4;
  }
  let best = 0, bestCost = 1e9, hit = SEE, brake = 0; const reach = Math.max(s, 9);
  for (let i = -1; i < TRY.length; i++) {
    const c = i < 0 ? want : TRY[i], k = cl((c * push) / (s * s), -0.16, 0.16); if (i >= 0 && Math.abs(c - want) < 0.05) continue;
    let t = 0.1, a = 0, x = 0, z = 0, bang = SEE, who = null;
    for (; t < SEE && !who; t += 0.1) { // the path bends like a real one: the steering builds up in 0.2 s
      a = k * s * Math.max(0, t - 0.12); x += Math.sin(a) * s * 0.1; z += Math.cos(a) * s * 0.1; const wide = Math.abs(Math.sin(a)) * (L - W);
      for (let j = 0; j < n; j++) { const o = near[j]; if (Math.abs(o.z + o.vz * t - z) < o.l && Math.abs(o.x + o.vx * t - x) < o.w + wide) { who = o; bang = t; break; } }
    }
    if (n || Math.abs(c) > 0.3) { // walls, lamps and trees on the way to where this choice leads
      const a1 = (k * reach * 0.9) / 2, dx = Math.sin(a1), dz = Math.cos(a1), r = v.sys.game.physics.ray(p.x + fx * L, p.y + 0.75, p.z + fz * L, fz * dx + fx * dz, 0, -fx * dx + fz * dz, reach * 1.2, GROUPS.STATIC, undefined, v.body);
      if (r && r.toi / reach < bang) { bang = r.toi / reach; who = null; near.wall = r.toi; } else near.wall = 0;
    } else near.wall = 0;
    const map = HWX.chase && HWX.chase.surface, a2 = k * s * 0.8, off = map && i >= 0 && map(p.x + (fz * Math.sin(a2 / 2) + fx * Math.cos(a2 / 2)) * s, p.z + (fz * Math.cos(a2 / 2) - fx * Math.sin(a2 / 2)) * s) !== 'road' ? 0.6 : 0; // rather stay on the road
    const cost = Math.abs(c - want) + off + (bang < SEE ? 5 * (SEE - bang) : 0) - (Math.abs(c - S.dodge) < 0.12 && S.dodging ? 0.25 : 0);
    if (cost < bestCost) { bestCost = cost; best = c; hit = bang; const close = who ? s - who.vz : s, gap = who ? who.z - who.l : near.wall; brake = bang < SEE - 0.1 ? (close > 0 ? (close * close) / (2 * Math.max(0.8, gap - 1)) : 0) : 0; }
  }
  S.dodge = best; S.dodging = best !== want; S.slowDown = brake;
}

export function reflexes(v, S, dt) {
  const s = v.speed; S.wantSteer = cl(S.inSteer, -1, 1); if (s < 6) { S.dodging = false; S.slowDown = 0; return; }
  if ((S.think -= dt) <= 0) { S.think = 0.1; look(v, S, s); }
  if (S.dodging) S.inSteer = S.dodge;
  if (S.slowDown > 2.5) S.inGas = Math.min(S.inGas, -cl((S.slowDown - 1) / 9, 0.2, 1));
}
