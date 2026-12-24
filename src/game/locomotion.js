// The player's movement on foot: starting, braking, turning, jumping, sliding along walls, the sprint switch on touch screens.
import { angDamp, angWrap, clamp } from '../core/utils.js';

// How the keys become movement. The first step comes at once, speed builds up like a real body (quick to a jog, slower to a sprint), braking takes
// a step or two, and a runner bends his path instead of turning on the spot. e = seconds, (u, d) = wanted direction (world x, z), f = how far the
// stick is pushed, g = wanted speed, a = where the camera looks.
const accel = (s) => (s < 2 ? 17 : s < 4 ? 17 - 3.2 * (s - 2) : Math.max(4.2, 10.6 - 2.6 * (s - 4)));
function hwMove(p, e, u, d, f, g, a) {
  if (!(e > 0)) return;
  const M = p._mv || (p._mv = { s: Math.hypot(p.vel.x, p.vel.z), a: 0, w: 0, sl: 0 }), V = p.vel, y = p.heading, aim = p.aiming || p.fireHold > 0, go = f > 0.001;
  let s = Math.hypot(V.x, V.z); const s0 = s; if (s < 1e-2) M.w *= 0.5;
  if (p.grounded) {
    const real = p.realSpeed ?? s; if (s > real + 1.6) { const k = (real + 1.6) / s; V.x *= k; V.z *= k; s *= k; } // running against a wall
    const G = go ? g * (1 - clamp(M.sl * 1.1, 0, 0.35)) : 0, tx = u * G, tz = d * G;
    if (go && !aim && s < 0.95 && G > 1) { const k = 0.95; V.x += (u * k - V.x) * 0.85; V.z += (d * k - V.z) * 0.85; s = Math.hypot(V.x, V.z); } // the first step
    const wx = s > 0.15 ? V.x / s : u, wz = s > 0.15 ? V.z / s : d, ex = tx - V.x, ez = tz - V.z, al = ex * wx + ez * wz, cx = ex - al * wx, cz = ez - al * wz, cl = Math.hypot(cx, cz);
    const up = aim ? 13 : accel(s), dn = !go ? Math.min(s > 4.5 ? 11.5 : 14, 3 + s * 13) : aim ? 15 : 21, side = aim ? 15 : s > 5 ? 19 : 25;
    const da = clamp(al * (al > 0 ? 9.5 : 16), -dn, up) * e, dc = Math.min(cl, side * e); V.x += wx * (Math.abs(da) > Math.abs(al) ? al : da) + (cl > 1e-5 ? (cx / cl) * dc : 0); V.z += wz * (Math.abs(da) > Math.abs(al) ? al : da) + (cl > 1e-5 ? (cz / cl) * dc : 0);
    if (!go && Math.hypot(V.x, V.z) < 0.06) V.x = V.z = 0;
    if (aim) { p.heading = angDamp(p.heading, a, 18, e); M.w = 0; }
    else { // the body turns towards the wanted way, slower the faster it goes; in a full reverse it brakes first
      const q = go ? angWrap(Math.atan2(u, d) - p.heading) : 0, ad = Math.abs(q), wm = (s < 1.6 ? 13.5 : s < 4 ? 13.5 - 1.75 * (s - 1.6) : Math.max(5.6, 9.3 - 1.35 * (s - 4))) * (ad > 2.1 && s > 3 ? 0.4 : 1), wd = clamp(q * 15, -wm, wm); M.w += clamp(wd - M.w, -150 * e, 150 * e); if (go && Math.abs(M.w * e) > ad && M.w * q > 0) M.w = q / e; if (!go) M.w *= Math.exp(-18 * e); p.heading = angWrap(p.heading + M.w * e);
    }
    s = Math.hypot(V.x, V.z); M.a = (s - s0) / e;
  } else {
    if (go) { let dx = u * g - V.x, dz = d * g - V.z; const l = Math.hypot(dx, dz), A = 4 * e; if (l > A) { dx *= A / l; dz *= A / l; } V.x += dx; V.z += dz; if (!aim) p.heading = angWrap(p.heading + clamp(angWrap(Math.atan2(u, d) - p.heading) * 4, -2.5, 2.5) * e); }
    if (aim) p.heading = angDamp(p.heading, a, 18, e); M.a = 0; M.w *= Math.exp(-6 * e);
  }
  M.s = Math.hypot(V.x, V.z); p.wantSpeed = go ? g : 0; p.turnRate = angWrap(p.heading - y) / Math.max(e, 0.001);
  if (p._jp > 0) { // the knees bend for a moment before a standing jump
    p._jp -= e; const c = p.c; if (c) c.dip = Math.max(c.dip || 0, 0.5 * Math.min(1, 1 - p._jp / p._jp0 + 0.4));
    if (p._jp <= 0 || !p.grounded) hwLaunch(p);
  }
}

function hwJump(p) {
  if (p._jp > 0) {
    return;
  }
  let v = p._mv ? p._mv.s : Math.hypot(p.vel.x, p.vel.z),
    t = v < 1 ? 0.05 : v < 2.6 ? 0.03 : 0;
  p.jb = 0;
  if (t > 0 && p.grounded) {
    p._jp = p._jp0 = t;
  } else {
    hwLaunch(p);
  }
}

function hwLaunch(p) {
  p._jp = 0;
  p.jb = 0;
  p.coy = 0;
  p.vy = 5;
  p.grounded = false;
  p._jl = 0;
  if (p.c) { p.c.jumpLeg = p.c.phase > 0.5 ? 1 : 0; p.c.dip = 0; } // the free leg swings up
  p.g.audio.play('jump', {
    pos: p.renderPos,
  });
}

function hwKcc(p, r, f, m) {
  let c = p.cc,
    C = p.collider;
  c.computeColliderMovement(C, r, f, m);
  if (!p.grounded || r.y > 0) {
    return;
  }
  let w = r.x * r.x + r.z * r.z;
  if (w < 1e-6) {
    return;
  }
  let o = c.computedMovement(),
    h = o.x * o.x + o.z * o.z;
  if (h >= 0.25 * w) {
    return;
  }
  c.computeColliderMovement(
    C,
    {
      x: r.x,
      y: 0,
      z: r.z,
    },
    f,
    m,
  );
  let q = c.computedMovement();
  if (!(q.x * q.x + q.z * q.z > h * 1.21 + 1e-8)) {
    c.computeColliderMovement(C, r, f, m);
  }
}

function hwSprL(p, t, e, f) {
  let T = t.touch;
  if (!T || !T.active || p.aiming) {
    p._spL = false;
    p._spH = 0;
  } else {
    let h = T.buttons.has('sprint');
    if (h) {
      p._spH = (p._spH || 0) + e;
    } else {
      if (p._spH > 0) {
        p._spL = p._spH < 0.3 && !p._spL;
        p._spH = 0;
      }
    }
    p._spI = f < 0.2 ? (p._spI || 0) + e : 0;
    if (p._spI > 0.5) {
      p._spL = false;
    }
  }
  let v = !!p._spL;
  if (v !== !!p._spV) {
    p._spV = v;
    try {
      let B = p._spB || (p._spB = document.querySelector('.tc-b[data-k=sprint]'));
      if (B && B.classList) {
        B.classList.toggle('on', v);
      }
    } catch (_) {}
  }
  return v;
}

export { hwMove, hwJump, hwLaunch, hwKcc, hwSprL };
