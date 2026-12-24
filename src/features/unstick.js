// Nobody stays inside a wall. Who ends up in something solid (thrown there, got out of a car under an arcade, straddles a fence) is put on the nearest free spot after a second.
import { HWX } from '../core/hooks.js';

let wait = 0, inside = 0, cap = null; const UP = { x: 0, y: 0, z: 0, w: 1 }, at = { x: 0, y: 0, z: 0 };
const solid = (g, x, y, z) => { at.x = x; at.y = y + 0.95; at.z = z; return !!g.physics.world.intersectionWithShape(at, UP, cap, undefined, (0xffff << 16) | 1); };
const RINGS = [0.35, 0.6, 0.9, 1.3, 1.8, 2.5, 3.5, 5, 7, 10, 14];

HWX.tick.push((g, dt) => {
  if ((wait += dt) < 0.4) return; const step = wait; wait = 0; const p = g.player, S = HWX.swim, C = HWX.climb;
  if (g.state !== 'play' || p.state !== 'foot' || p.c.ragdoll || p.leaving || (C && C.on) || (S && (S.on || S.out > 0)) || !p.collider.isEnabled()) { inside = 0; return; }
  cap ||= new g.physics.R.Capsule(0.42, 0.17); const P = p.renderPos; if (!solid(g, P.x, P.y, P.z)) { inside = 0; return; } if ((inside += step) < 1.1) return; inside = 0;
  for (const r of RINGS) for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2 + r, x = P.x + Math.sin(a) * r, z = P.z + Math.cos(a) * r; for (const up of [1.2, 0.2, -1.5]) { // from above his head, from his knees, and below the floor he hangs over
      const y = g.physics.groundY(x, z, P.y + up); if (Math.abs(y - P.y) > (r < 2 ? 1.2 : 5) || solid(g, x, y + 0.04, z)) continue;
      const q = { x, y: y + 0.04, z }; p.body.setTranslation(q, true); p.body.setNextKinematicTranslation(q); for (const v of [p.prevP, p.curP, p.renderPos]) v.set(q.x, q.y, q.z); p.vel.set(0, 0, 0); p.vy = 0; HWX.freed = (HWX.freed || 0) + 1; return;
    }
  }
});
