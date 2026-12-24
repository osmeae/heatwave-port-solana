import * as THREE from 'three';
import { HWX } from '../core/hooks.js';
import { GROUPS } from '../world/physics.js';
import { clamp, damp, angWrap } from '../core/utils.js';

/*HWX:weapons*/
/* r13 crosshair: live aim reticle. Bundle scope: L=Vector3, bh=clamp, Ch=damp, Th=wrapAngle, vv=collision groups. */
const HWXH = (HWX.crosshair = (() => {
  const X = {
    ownAim: false,
    u: 0,
    v: 0,
    Lu: 0,
    Lv: 0,
    Ku: 0,
    Kv: 0,
    Kvu: 0,
    Kvv: 0,
    Tu: 0,
    Tv: 0,
    bloom: 0,
    spread: 0.02,
    gap: 6,
    sx: 0,
    sy: 0,
    ax: 0,
    ay: 0,
    ex: 0,
    ey: 0,
    eyeShot: false,
    ox: 0,
    oy: 0,
    ovx: 0,
    ovy: 0,
    mode: 'off',
    tgt: ``,
    hitT: 0,
    kill: false,
    mx: null,
    my: null,
    cursor: false,
    py: null,
    pp: null,
    testSpread: null,
    shots: 0,
    errs: 0,
    rect: null,
    rectT: 9,
    aimP: new THREE.Vector3(),
    dir: new THREE.Vector3(),
    eye: new THREE.Vector3(),
    O: new THREE.Vector3(),
    hit: new THREE.Vector3(),
    from: new THREE.Vector3(),
    what: null,
    ped: null,
    car: null,
    blocked: false,
    W: new THREE.Vector3(),
    el: null,
    last: {},
  };
  const F = new THREE.Vector3(),
    R = new THREE.Vector3(),
    U = new THREE.Vector3(),
    V1 = new THREE.Vector3(),
    V2 = new THREE.Vector3(),
    V3 = new THREE.Vector3(),
    P = new THREE.Vector3();
  const G = () => HWX.g;
  const armedKind = p => {
    const w = HWX.weapon;
    if (w && w.kind) {
      return w.kind === 'gun' ? 'gun' : w.kind;
    }
    return p.weapon === 'pistol' ? 'gun' : 'melee';
  };
  function basis(c) {
    R.setFromMatrixColumn(c.matrixWorld, 0).normalize();
    U.setFromMatrixColumn(c.matrixWorld, 1).normalize();
    F.setFromMatrixColumn(c.matrixWorld, 2).normalize().negate();
  }
  X.aimDir = function (out) {
    const c = G().cam.cam;
    basis(c);
    return out.copy(F).addScaledVector(R, X.u).addScaledVector(U, X.v).normalize();
  };
  /* camera aim ray: same contract as w2.aimPoint (writes cam.aim, cached per camera frame) but along the live aim offset and blocked by props too */
  function camRay(cam, p, out) {
    const g = G(),
      c = cam.cam,
      d = X.aimDir(X.dir),
      veh = p.state === 'car' && p.vehicle ? p.vehicle : null;
    V1.copy(veh ? veh.group.position : p.renderPos);
    V1.y += veh ? 1 : 1.2;
    let skip = Math.max(0.3, V1.sub(c.position).dot(d) - 0.5);
    if (!(skip < 60)) {
      skip = 0.5;
    }
    const r = X.eye.copy(c.position).addScaledVector(d, skip);
    let i = 200;
    const a = g.physics.ray(r.x, r.y, r.z, d.x, d.y, d.z, 200, GROUPS.STATIC | GROUPS.CAR | GROUPS.PROP, undefined, veh ? veh.body : undefined);
    if (a) {
      i = a.toi;
    }
    const o = g.weapons.rayPeds(r, d, i, p);
    if (o) {
      i = o.t;
    }
    return out.copy(r).addScaledVector(d, i);
  }
  X.install = function (g) {
    const cam = g.cam,
      proto = Object.getPrototypeOf(cam);
    if (cam.aimPoint !== proto.aimPoint) {
      return;
    }
    X.ownAim = true;
    cam.aimPoint = function (e) {
      if (this.aimFrame === this.frame) {
        return this.aim;
      }
      this.aimFrame = this.frame;
      try {
        return camRay(this, e || g.player, this.aim);
      } catch (x) {
        X.errs++;
        X.lastErr = x;
        this.aimFrame = -1;
        return proto.aimPoint.call(this, e);
      }
    };
  };
  /* where the pistol shot really lands: same muzzle + ray as the player's fire code (v2.footInput -> n4.fire) */
  /* a gun pushed into a wall would fire from inside it: start the shot at the last free point between chest and muzzle instead */
  function unclip(p, a, out) {
    const g = G(),
      s = P.copy(p.renderPos);
    s.y += 1.35;
    const d = V3.copy(a).sub(s),
      l = d.length();
    out.copy(a);
    if (!(l > 1e-4) || p.state !== 'foot') {
      return out;
    }
    d.multiplyScalar(1 / l);
    const h = g.physics.ray(s.x, s.y, s.z, d.x, d.y, d.z, l, GROUPS.STATIC | GROUPS.CAR | GROUPS.PROP);
    if (h) {
      out.copy(s).addScaledVector(d, Math.max(0, h.toi - 0.06));
    }
    return out;
  }
  X.unclip = unclip;
  /* shot origin: the muzzle, or (gun jammed against cover within 1 m) the eye line, so the bullet still goes where the reticle is */
  function origin(p, m, aim, out) {
    const g = G();
    unclip(p, m, out);
    X.eyeShot = false;
    if (aim !== g.cam.aim) {
      return out;
    }
    const d = V3.copy(aim).sub(out),
      l = d.length();
    if (!(l > 0.06) || d.dot(X.dir) < 0.3) {
      out.copy(X.eye);
      X.eyeShot = true;
      return out;
    }
    d.multiplyScalar(1 / l);
    const veh = p.vehicle ? p.vehicle.body : undefined,
      h = g.physics.ray(out.x, out.y, out.z, d.x, d.y, d.z, Math.min(l, 1), GROUPS.STATIC | GROUPS.CAR | GROUPS.PROP, undefined, veh);
    if (h && h.toi < l - 0.05) {
      out.copy(X.eye);
      X.eyeShot = true;
    }
    return out;
  }
  X.origin = origin;
  function solveShot(p, aim) {
    const g = G(),
      b = p.c && p.c.bones && p.c.bones.rhand;
    X.what = null;
    X.ped = null;
    X.car = null;
    X.blocked = false;
    if (!b) {
      X.from.copy(aim);
      X.hit.copy(aim);
      return X.hit;
    }
    const t = b.getWorldPosition(V1),
      i = V2.copy(aim).sub(t).normalize(),
      m = X.O.copy(t)
        .addScaledVector(i, 0.22)
        .add(V3.set(0, 0.05, 0)),
      a = origin(p, m, aim, X.from);
    const o = V2.copy(aim).sub(a).normalize(),
      veh = p.vehicle ? p.vehicle.body : undefined,
      l = g.physics.ray(a.x, a.y, a.z, o.x, o.y, o.z, 220, GROUPS.STATIC | GROUPS.CAR | GROUPS.PROP, undefined, veh);
    let u = l ? l.toi : 220;
    if (l) {
      X.what = 'world';
      X.car = g.vehicles.byCollider.get(l.collider.handle) || null;
    }
    const f = g.weapons.rayPeds(a, o, u, null);
    if (f) {
      u = f.t;
      X.what = 'ped';
      X.ped = f.ped;
      X.car = null;
    }
    X.hit.copy(a).addScaledVector(o, u);
    X.blocked = X.hit.distanceTo(aim) > 0.05 && u < aim.distanceTo(a) - 0.05;
    return X.hit;
  }
  /* bullet spread for the built-in pistol (radians-ish, same units as n4.fire opts.spread) */
  function pistolSpread(p, dt) {
    const sp = Math.hypot(p.vel.x, p.vel.z),
      m = clamp(sp / 5.5, 0, 1.25),
      aim = p.aiming;
    X.bloom = damp(X.bloom, 0, 4.5, dt);
    return clamp((aim ? 0.005 : 0.019) + m * (aim ? 0.007 : 0.015) + (p.grounded ? 0 : aim ? 0.014 : 0.024) + X.bloom, 0.003, 0.075);
  }
  function spring(s, k, tx, ty, w, dt) {
    /* critically damped 2D spring, sub-stepped */ let n = Math.max(1, Math.ceil(dt * 240)),
      h = dt / n;
    for (let q = 0; q < n; q++) {
      s[k + 'vx'] += (-2 * w * s[k + 'vx'] - w * w * (s[k + 'x'] - tx)) * h;
      s[k + 'vy'] += (-2 * w * s[k + 'vy'] - w * w * (s[k + 'y'] - ty)) * h;
      s[k + 'x'] += s[k + 'vx'] * h;
      s[k + 'y'] += s[k + 'vy'] * h;
    }
  }
  const KS = {
    rx: 0,
    ry: 0,
    rvx: 0,
    rvy: 0,
    ox: 0,
    oy: 0,
    ovx: 0,
    ovy: 0,
  };
  X.ks = KS;
  X.onShot = function (p) {
    const g = G();
    if (X.shotF === g.cam.frame) {
      return;
    }
    X.shotF = g.cam.frame;
    const aim = p.aiming;
    X.shots++;
    X.bloom = Math.min(0.03, X.bloom + (aim ? 0.006 : 0.012));
    const k = aim ? 0.36 : 0.6;
    KS.rvy += k;
    KS.rvx += (Math.random() - 0.5) * k * 0.5;
  };
  X.hitMark = function (kill) {
    X.hitT = 0.24;
    X.kill = (X.kill && X.hitT > 0.1) || !!kill;
  };
  function project(w, c, rect, out) {
    P.copy(w).applyMatrix4(c.matrixWorldInverse);
    if (P.z > -0.05) {
      return null;
    }
    P.applyMatrix4(c.projectionMatrix);
    out.x = rect.left + (P.x + 1) * 0.5 * rect.width;
    out.y = rect.top + (1 - P.y) * 0.5 * rect.height;
    return out;
  }
  const S1 = {
      x: 0,
      y: 0,
    },
    S2 = {
      x: 0,
      y: 0,
    };
  const CSS = `#hud .hud-xh,#hud .hud-dot{display:none!important}
#hwxh{position:absolute;left:0;top:0;width:0;height:0;pointer-events:none;opacity:0;transition:opacity .12s;will-change:transform}
#hwxh i,#hwxh u{position:absolute;left:-1px;top:-4px;width:2px;height:8px;border-radius:1px;background:#fff;box-shadow:0 0 2px rgba(0,0,0,.85);transition:background-color .12s,opacity .12s}
#hwxh b{position:absolute;left:-1.5px;top:-1.5px;width:3px;height:3px;border-radius:50%;background:#fff;box-shadow:0 0 2px #000;transition:background-color .12s}
#hwxh s{position:absolute;left:0;top:0;width:0;height:0;border:1.5px solid #ffb02e;border-radius:50%;opacity:0;box-shadow:0 0 2px rgba(0,0,0,.7);transition:opacity .12s}
#hwxh u{top:-5px;height:10px;opacity:0}
#hwxh.dot i{opacity:0}#hwxh.dot b{opacity:.9;transform:scale(1.35)}
#hwxh.tp i,#hwxh.tp b,#hwxh.tc i,#hwxh.tc b{background:#ff5a48}#hwxh.tp i{width:3px;left:-1.5px;height:11px;top:-6px}#hwxh.tc i{width:3px;left:-1.5px}
#hwxh.tv i,#hwxh.tv b{background:#ffb02e}#hwxh.tv s{opacity:.85}
#hwxh.tb i{background:#c9c4d2;height:3px;top:-1px;width:7px;left:-3.5px}#hwxh.tb b{background:#c9c4d2;border-radius:0;transform:rotate(45deg) scale(1.6)}
#hwxh.kill u{background:#ff3b30}`;
  X.build = function (g) {
    try {
      const d = document,
        st = d.createElement('style');
      st.textContent = CSS;
      d.head.appendChild(st);
      const el = d.createElement('div');
      el.id = 'hwxh';
      const ti = [],
        hu = [];
      for (let k = 0; k < 4; k++) {
        const e = d.createElement('i');
        el.appendChild(e);
        ti.push(e);
      }
      const dot = d.createElement('b');
      el.appendChild(dot);
      const ring = d.createElement('s');
      el.appendChild(ring);
      for (let k = 0; k < 4; k++) {
        const e = d.createElement('u');
        el.appendChild(e);
        hu.push(e);
      }
      ((g.hud && g.hud.root) || d.body).appendChild(el);
      X.el = {
        el,
        ti,
        hu,
        dot,
        ring,
      };
      addEventListener('mousemove', e => {
        X.mx = e.clientX;
        X.my = e.clientY;
      });
      addEventListener('mouseout', e => {
        if (!e.relatedTarget) {
          X.mx = null;
        }
      });
      addEventListener('resize', () => (X.rectT = 9));
    } catch (x) {
      X.errs++;
      X.lastErr = x;
    }
  };
  function draw(show, dotOnly, x, y, gap, tgt, rot) {
    const E = X.el;
    if (!E) {
      return;
    }
    const s = X.last;
    const op = show ? 1 : 0;
    if (op !== s.op) {
      E.el.style.opacity = op;
      s.op = op;
    }
    if (!show) {
      return;
    }
    const cls = (dotOnly ? 'dot ' : ``) + (tgt ? 't' + tgt : ``) + (X.hitT > 0 && X.kill ? ' kill' : ``);
    if (cls !== s.cls) {
      E.el.className = cls;
      s.cls = cls;
    }
    const rx = Math.round(x * 10) / 10,
      ry = Math.round(y * 10) / 10;
    if (rx !== s.x || ry !== s.y) {
      E.el.style.transform = `translate3d(${rx}px,${ry}px,0)`;
      s.x = rx;
      s.y = ry;
    }
    const gq = Math.round(gap * 4) / 4;
    if (gq !== s.g || rot !== s.r) {
      s.g = gq;
      s.r = rot;
      for (let k = 0; k < 4; k++) {
        E.ti[k].style.transform = `rotate(${k * 90 + rot}deg) translate(0,${-(gq + 4)}px)`;
      }
      const rr = gq + 7;
      E.ring.style.width = E.ring.style.height = 2 * rr + 'px';
      E.ring.style.left = E.ring.style.top = -rr + 'px';
    }
    const h = X.hitT > 0 ? Math.min(1, X.hitT / 0.12) : 0,
      hq = Math.round(h * 20) / 20;
    if (hq !== s.h) {
      s.h = hq;
      const o = gq + 9 + (1 - h) * 5;
      for (let k = 0; k < 4; k++) {
        E.hu[k].style.opacity = hq;
        E.hu[k].style.transform = `rotate(${45 + k * 90}deg) translate(0,${-o}px)`;
      }
    }
  }
  X.tick = function (g, dt) {
    const p = g.player,
      cam = g.cam,
      c = cam.cam,
      inp = g.input,
      W = HWX.weapon;
    if (!c || !p || dt <= 0) {
      return;
    }
    if ((X.rectT += dt) > 1 || !X.rect) {
      X.rectT = 0;
      try {
        const r = g.engine.renderer.domElement.getBoundingClientRect();
        X.rect =
          r && r.width > 0
            ? {
                left: r.left,
                top: r.top,
                width: r.width,
                height: r.height,
              }
            : {
                left: 0,
                top: 0,
                width: innerWidth,
                height: innerHeight,
              };
      } catch (x) {
        X.rect = {
          left: 0,
          top: 0,
          width: innerWidth,
          height: innerHeight,
        };
      }
    }
    const rect = X.rect,
      kind = armedKind(p),
      foot = p.state === 'foot',
      car = p.state === 'car' && !!p.vehicle;
    X.cursor =
      X.ownAim && X.mx != null && !inp.locked && inp.device === 'keys' && !(g.touch && g.touch.enabled) && g.state === 'play' && !g.paused && !(g.hud && (g.hud.mapOpen || g.hud.cursor));
    /* aim offset: cursor target or centre, + walk sway, + camera-turn lag, + recoil spring */
    const th = 1 / c.projectionMatrix.elements[5],
      asp = c.projectionMatrix.elements[5] / c.projectionMatrix.elements[0];
    let tu = 0,
      tv = 0;
    if (X.cursor) {
      tu = (((X.mx - rect.left) / rect.width) * 2 - 1) * th * asp;
      tv = (1 - ((X.my - rect.top) / rect.height) * 2) * th;
    } else if (foot && p.grounded && kind === 'gun') {
      const m = clamp(Math.hypot(p.vel.x, p.vel.z) / 5.5, 0, 1.2) * (p.aiming ? 0.0012 : 0.0032),
        ph = ((p.c && p.c.phase) || 0) * Math.PI * 2;
      tu = m * Math.sin(ph);
      tv = m * 0.55 * Math.sin(2 * ph);
    }
    X.Tu = damp(X.Tu, tu, X.cursor ? 60 : 10, dt);
    X.Tv = damp(X.Tv, tv, X.cursor ? 60 : 10, dt);
    const lm = X.cursor ? 0 : p.aiming ? 0.007 : 0.016;
    if (X.py != null && lm > 0) {
      X.Lu += angWrap(cam.yaw - X.py);
      X.Lv += cam.pitch - X.pp;
      X.Lu = clamp(X.Lu, -4 * lm, 4 * lm);
      X.Lv = clamp(X.Lv, -4 * lm, 4 * lm);
    } else {
      X.Lu = X.Lv = 0;
    }
    X.py = cam.yaw;
    X.pp = cam.pitch;
    X.Lu = damp(X.Lu, 0, 16, dt);
    X.Lv = damp(X.Lv, 0, 16, dt);
    spring(KS, 'r', 0, 0, 15, dt);
    const lu = lm ? lm * Math.tanh(X.Lu / lm) : 0,
      lv = lm ? lm * Math.tanh(X.Lv / lm) : 0;
    X.u = clamp(X.Tu + lu + KS.rx, -0.95 * th * asp, 0.95 * th * asp);
    X.v = clamp(X.Tv + lv + KS.ry, -0.95 * th, 0.95 * th);
    /* edge pan when the mouse is free (pointer lock refused/unavailable): the camera turns toward the cursor */
    if (X.cursor && foot) {
      const nx = X.u / (th * asp),
        ny = X.v / th,
        ex = Math.abs(nx) > 0.42 ? Math.sign(nx) * ((Math.abs(nx) - 0.42) / 0.58) ** 2 : 0,
        ey = Math.abs(ny) > 0.6 ? Math.sign(ny) * ((Math.abs(ny) - 0.6) / 0.4) ** 2 : 0;
      if (ex) {
        cam.yaw -= ex * 2.2 * dt;
      }
      if (ey) {
        cam.pitch = clamp(cam.pitch - ey * 1.4 * dt, -1, 1.25);
      }
    }
    /* spread */
    const fb = !W;
    X.spread =
      foot && fb
        ? pistolSpread(p, dt)
        : ((X.bloom = damp(X.bloom, 0, 4.5, dt)), W && W.spread ? (Math.max(0, +W.spread() || 0) * Math.PI) / 180 : 0.02);
    /* visibility */
    let show = false,
      dotOnly = true;
    const active = p.aiming || p.fireHold > 0;
    if (foot && (kind === 'gun' || kind === 'throw')) {
      show = true;
      dotOnly = !active;
    } else if (car && W && W.kind === 'gun' && active) {
      show = true;
      dotOnly = false;
    }
    X.hitT = Math.max(0, X.hitT - dt);
    if (X.hitT <= 0) {
      X.kill = false;
    }
    if (!show) {
      X.mode = 'off';
      draw(false);
      X.cursorStyle(false);
      return;
    }
    /* solve: camera aim point (cached per frame, the exact value the next shot will use) then the real impact point */
    const aim = cam.aimPoint(p);
    X.aimP.copy(aim);
    let w = null;
    if (W && W.aimPoint) {
      try {
        w = W.aimPoint();
      } catch (x) {
        w = null;
      }
    }
    if (foot && kind === 'gun') {
      solveShot(p, aim);
    } else {
      X.hit.copy(aim);
      X.what = null;
      X.ped = null;
      X.car = null;
      X.blocked = false;
    }
    X.W.copy(w && w.isVector3 ? w : X.hit);
    let tgt = X.what === 'ped' ? (X.ped && X.ped.role === 'cop' ? 'c' : 'p') : X.car ? 'v' : ``;
    if (X.blocked && X.what !== 'ped' && !X.car) {
      tgt = 'b';
    }
    X.tgt = tgt;
    /* screen: exact projection of the aim ray + spring-smoothed obstruction offset (zero when nothing is in the way) */
    V3.copy(c.position).addScaledVector(X.dir, 10);
    const A = project(V3, c, rect, S1) || {
      x: rect.left + rect.width / 2,
      y: rect.top + rect.height / 2,
    };
    const B = project(X.W, c, rect, S2);
    let dx = B ? B.x - A.x : 0,
      dy = B ? B.y - A.y : 0;
    if (Math.hypot(dx, dy) < 0.75) {
      dx = dy = 0;
    }
    const dm = Math.min(rect.width, rect.height) * 0.45,
      dl = Math.hypot(dx, dy);
    if (dl > dm) {
      dx *= dm / dl;
      dy *= dm / dl;
    }
    spring(KS, 'o', dx, dy, 48, dt);
    if (Math.hypot(KS.ox - dx, KS.oy - dy) < 1) {
      KS.ox = dx;
      KS.oy = dy;
      KS.ovx = KS.ovy = 0;
    }
    X.ax = A.x;
    X.ay = A.y;
    X.sx = A.x + KS.ox;
    X.sy = A.y + KS.oy;
    X.ex = A.x + dx;
    X.ey = A.y + dy;
    /* gap from spread (px), springy: opens fast, closes slower */
    const gt = Math.max(3, Math.tan(X.spread) * c.projectionMatrix.elements[5] * rect.height * 0.5);
    X.gap = damp(X.gap, gt, gt > X.gap ? 28 : 10, dt);
    X.mode = dotOnly ? 'dot' : 'full';
    draw(true, dotOnly, X.sx, X.sy, X.gap, tgt, tgt === 'c' ? 45 : 0);
    X.cursorStyle(X.cursor);
  };
  X.cursorStyle = function (on) {
    if (on === X.cs) {
      return;
    }
    X.cs = on;
    try {
      G().engine.renderer.domElement.style.cursor = on ? 'none' : ``;
    } catch (x) {}
  };
  X.wrap = function (g) {
    const W = g.weapons,
      f0 = W.fire;
    W.fire = function (e, t, n, r) {
      const p = g.player;
      let o = r;
      if (e === p) {
        if (!HWX.weapon && r && 'spread' in r) {
          o = Object.assign({}, r, {
            spread: X.testSpread != null ? X.testSpread : X.spread,
          });
          try {
            t = origin(p, t, n, new THREE.Vector3());
          } catch (x) {
            X.errs++;
            X.lastErr = x;
          }
        }
        try {
          X.onShot(p);
        } catch (x) {}
      }
      const res = f0.call(this, e, t, n, o);
      if (e === p && res && res.point) {
        try {
          if (res.what === 'ped') {
            X.hitMark(res.ped && res.ped.alive === false);
          } else if (res.what === 'world') {
            const d = V1.copy(res.point).sub(t).normalize(),
              s = V2.copy(res.point).addScaledVector(d, -0.25),
              h = g.physics.ray(s.x, s.y, s.z, d.x, d.y, d.z, 0.5, GROUPS.CAR);
            if (h && g.vehicles.byCollider.get(h.collider.handle)) {
              X.hitMark(false);
            }
          }
          if (X.onRes) {
            X.onRes(e, t, n, o, res);
          }
        } catch (x) {
          X.errs++;
          X.lastErr = x;
        }
      }
      return res;
    };
    const h = g.hud,
      hm = h.hitMarker;
    h.hitMarker = function (e) {
      if (e) {
        X.hitMark(false);
      }
      return hm.apply(this, arguments);
    };
  };
  HWX.boot.push(g => {
    try {
      X.install(g);
      X.wrap(g);
      X.build(g);
    } catch (x) {
      X.errs++;
      X.lastErr = x;
      console.error(x);
    }
  });
  HWX.tick.push((g, dt) => {
    try {
      X.tick(g, dt);
    } catch (x) {
      if (X.errs++ < 3) {
        console.error(x);
      }
    }
  });
  return X;
})());
