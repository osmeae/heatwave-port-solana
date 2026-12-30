import { angWrap, clamp, damp } from '../core/utils.js';
import { HWX } from '../core/hooks.js';
import { Ped } from '../game/peds.js';

// Small things that make somebody look alive: the player's idle movements, stepping round others, bouncing off a wall at a sprint.
// (How the body moves is in entities/characters.js and gait.js, how the keys move the player in game/locomotion.js.)

HWX.pUpd.push((p, e) => {
  if (p.state !== 'foot' || !(e > 0)) return false;
  // slope under the player: leaning into it, slower uphill
  const M = p._mv, dx = p.curP.x - p.prevP.x, dz = p.curP.z - p.prevP.z, h = Math.hypot(dx, dz), r = h > 0.004 ? (p.curP.y - p.prevP.y) / h : 0;
  if (M) { M.sl = damp(M.sl, p.grounded && Math.abs(r) < 0.75 ? r : 0, 4, e); if (p.c) p.c._slope = M.sl; }
  if (p._jl !== undefined && (p._jl += e) > 0.6) p._jl = undefined;
  return false;
});

// standing around for a while: look round, scratch the head, shake a leg. Any key ends it.
const FIDGET = { m: ['m_idle_look_around_02', 'm_idle_shake_leg_01', 'm_idle_scratch_head_01', 'm_idle_stretch_arms_01', 'm_idle_touch_face_01', 'm_idle_look_around_02'], f: ['f_idle_move_leg_01', 'f_idle_touch_hair_01', 'f_idle_touch_face_01', 'f_idle_shake_leg_01', 'f_idle_touch_hair_01'] };
HWX.tick.push((g, e) => {
  const p = g.player, c = p && p.c; if (!c || p.state !== 'foot' || c.ragdoll) return;
  const busy = !p.grounded || p.aiming || p.wantSpeed > 0 || c.moveSpeed > 0.2 || (p.weapon !== 'fists' && p.weapon !== undefined) || c.hit || p._lock > 0;
  if (busy) { p.stillT = 0; if (p.fidget && c.gesture === p.fidget) c.stopGesture(0.18); p.fidget = null; return; }
  p.stillT = (p.stillT || 0) + e; if (p.fidget && c.gesture !== p.fidget) p.fidget = null;
  if (!c.gesture && p.stillT > (p.fidgetAt || 7)) { p.stillT = 0; p.fidgetAt = 6 + Math.random() * 9; const L = FIDGET[c.sex]; p.fidget = c.playGesture(L[Math.floor(Math.random() * L.length)], false, 0.5, false, true); }
});

// friends who walk side by side do not go round each other: whole groups steered off the pavement that way, a little further with every step
const boss = p => (p.hw && p.hw.k === 'f' ? p.hw.L : p),
  together = (a, b) => boss(a) === boss(b);
function hwAvoid(p, e, dx, dz) {
  let S = p.sys,
    pl = S && S.g && S.g.player,
    lx = dz,
    lz = -dx,
    best = 0,
    side = 0,
    slow = 1,
    vs = Math.max(p.speed, 0.6),
    chk = (ox, oz, vx, vz, R) => {
      let rx = ox - p.pos.x,
        rz = oz - p.pos.z;
      if (rx * rx + rz * rz > 30 || rx * dx + rz * dz < -0.2) {
        return;
      }
      let wx = vx - dx * vs,
        wz = vz - dz * vs,
        w2 = wx * wx + wz * wz,
        tc = w2 > 1e-4 ? clamp(-(rx * wx + rz * wz) / w2, 0, 3) : 0,
        cx = rx + wx * tc,
        cz = rz + wz * tc,
        dc = Math.hypot(cx, cz);
      if (dc > R || tc > 2.8) {
        return;
      }
      let u = (1 - dc / R) * (1 - tc / 2.8);
      if (u > best) {
        best = u;
        let L = cx * lx + cz * lz;
        side = Math.abs(L) < 0.12 ? -1 : -Math.sign(L);
        slow = vx * dx + vz * dz > 0.3 && Math.hypot(vx, vz) < vs ? 1 - 0.25 * u : 1;
      }
    };
  for (let o of S.list) {
    if (o === p || !o.alive || o.state === 'down' || together(p, o)) {
      continue;
    }
    chk(o.pos.x, o.pos.z, Math.sin(o.heading) * o.speed, Math.cos(o.heading) * o.speed, 0.9);
  }
  if (pl && pl.state === 'foot') {
    chk(pl.renderPos.x, pl.renderPos.z, pl.vel.x, pl.vel.z, 1.05);
  }
  p._av = damp(p._av || 0, side * Math.min(0.75, best * 1.4), best > 0 ? 6 : 2.5, e);
  p._avk = damp(p._avk || 1, slow, 4, e);
  return p._av;
}

if (typeof Ped < 'u') {
  const S = Ped.prototype.steer;
  Ped.prototype.steer = function (e, t, n, r, i = 7) {
    let a = t - this.pos.x,
      o = n - this.pos.z,
      s = Math.hypot(a, o);
    if (s > 0.5 && r > 0.2 && r < 4 && this.alive && e > 0 && this.sys && this.sys.list) {
      let v = hwAvoid(this, e, a / s, o / s);
      if (Math.abs(v) > 0.01) {
        let h = Math.atan2(a, o) + v * Math.min(1, s / 1.5);
        t = this.pos.x + Math.sin(h) * s;
        n = this.pos.z + Math.cos(h) * s;
      }
      r *= this._avk || 1;
    }
    if (r > 0.6 && r < 2.1) this.c.pace = r; // which walk suits him (entities/characters.js)
    // Bodies have weight: nobody spins round from one picture to the next or stands still at once. What the steering wants is reached with a limited push.
    const h0 = this.heading, v0 = this.speed, d = S.call(this, e, t, n, r, i);
    if (e > 1e-3 && e < 0.1 && this.alive) {
      const w = angWrap(this.heading - h0) / e, was = this._tw || 0, more = Math.abs(w) > Math.abs(was) && w * was >= 0, k = (more ? 55 : 130) * e; this._tw = was + clamp(w - was, -k, k); this.heading = angWrap(h0 + this._tw * e); this.c.turnRate = this._tw;
      this.speed = v0 + clamp(this.speed - v0, -11 * e, 8.5 * e);
    } else this._tw = 0;
    return d;
  };
}

HWX.tick.push((g, e) => {
  let p = g.player;
  if (!p || p.state !== 'foot') {
    if (p) {
      p._wps = 0;
    }
    return;
  }
  let rs = p.realSpeed || 0,
    pr = p._wps || 0;
  p._wps = Math.max(rs, pr - 25 * e);
  let F = globalThis.HWFALL;
  if (!F || !F.on || p._lock > 0 || !p.grounded || pr < 4.8 || rs > 1.6 || p.aiming || p.c.blend) {
    return;
  }
  let c = p.cc,
    n = c.numComputedCollisions(),
    vx = p.vel.x,
    vz = p.vel.z,
    sp = Math.hypot(vx, vz),
    hit = 0;
  if (sp < 3) {
    return;
  }
  for (let k = 0; k < n; k++) {
    let C = c.computedCollision(k),
      N = C && C.normal1;
    if (N && Math.abs(N.y) < 0.5 && (N.x * vx + N.z * vz) / sp < -0.7) {
      hit = 1;
      break;
    }
  }
  if (!hit || g.vehicles.nearest(p.renderPos, 2.9, v => !v.dead)) {
    return;
  }
  let k = clamp((pr - 4.8) / 2, 0, 1),
    b = 0.8 + 0.6 * k;
  F.stumble(p.c, -vx, -vz, 0.45 + 0.3 * k, 0.55);
  p._lock = 0.28;
  p._lv = {
    x: (-vx / sp) * b,
    z: (-vz / sp) * b,
    k: 6,
  };
  if (p._mv) {
    p._mv.s = 0;
    p._mv.a = 0;
  }
  g.audio.play('bodyhit', {
    pos: p.renderPos,
    vol: 0.2,
  });
});

