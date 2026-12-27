import * as THREE from 'three';
import { MAP } from '../world/citygen.js';
import { HWX } from '../core/hooks.js';
import { GROUPS, membership } from '../world/physics.js';
import { BEACH, bed, seaHeight } from '../world/shore.js';
import { hwLean } from '../core/vendor-hooks.js';
import { clamp, damp, angDamp, angWrap, smooth } from '../core/utils.js';
import { rotateBoneWorld, solveTwoBone } from '../entities/characters.js';

(() => {
  /* ===== HWX swim: water, swimming, diving, climbing out, sinking cars ===== */
  const SEA = MAP.seaY,
    HX0 = BEACH.x0,
    HX1 = BEACH.x1,
    HZ0 = BEACH.z0,
    HZ1 = BEACH.z1,
    DEEP = SEA - 8,
    TOP = 0.95,
    SWIM_AT = 1.16, /* depth of the calm sea where walking turns into swimming… */
    STAND_AT = 0.98; /* …and where a swimmer puts his feet down: the difference keeps the waves from throwing him to and fro */
  const tNow = () => {
    let g = HWX.g,
      u = g && g.world && g.world.uniforms;
    return u && u.uTime ? u.uTime.value : performance.now() / 1e3;
  };
  let landC = new Map(),
    landOk = 0,
    G = null;
  function landAt(x, z) {
    /* outside the city and the beach: ask the physics world once per 8 m cell (airport and anything else built on the water) */
    let g = HWX.g,
      P = g && g.physics;
    if (!landOk || !P || !P.world) {
      return false;
    }
    let k = Math.round(x / 8) * 65536 + Math.round(z / 8),
      v = landC.get(k);
    if (v === undefined) {
      if (landC.size > 2e4) {
        landC.clear();
      }
      let h = wray(x, 40, z, 0, -1, 0, 60, GROUPS.STATIC, true); // (not an aircraft that floats or flies there: the sea under it counted as land from then on)
      v = !!h && 40 - h.toi > SEA - 0.25;
      landC.set(k, v);
    }
    return v;
  }
  function bedY(x, z) {
    if (x >= MAP.x0 && x <= MAP.beachX0 && z >= MAP.z0 && z <= MAP.z1) {
      return 0.15;
    }
    if (x >= HX0 && x <= HX1 && z >= HZ0 && z <= HZ1) {
      return Math.max(bed(x, z), DEEP);
    }
    const b = bed(x, z);
    if (b > DEEP) {
      return b; /* the rocks and shoals around town and airfield */
    }
    return landAt(x, z) ? 0.15 : DEEP;
  }
  function surfaceY(x, z) {
    return seaHeight(x, z, tNow(), bedY(x, z)); /* the same waves as in the picture */
  }
  const W = (HWX.water = {
    seaY: SEA,
    surfaceY,
    bedY,
    isWater: (x, z) => SEA - bedY(x, z) > 0.05,
    depth: (x, z) => Math.max(0, surfaceY(x, z) - bedY(x, z)),
  });
  /* ---------- shared temporaries ---------- */
  const V = () => new THREE.Vector3(),
    _a = V(),
    _b = V(),
    _c = V(),
    _d = V(),
    _e = V(),
    _f = V(),
    _g = V(),
    _h = V(),
    _F = V(),
    _R = V(),
    _A = V(),
    _N = V(),
    _U = new THREE.Vector3(0, 1, 0),
    _q = new THREE.Quaternion(),
    _q2 = new THREE.Quaternion(),
    _q3 = new THREE.Quaternion();
  const SWD = {
    swim: 1,
  }; /* marker put in c.drive: switches off the on-foot ground IK, leaning and head look */
  const S = (HWX.swim = {
    on: false,
    w: 0,
    wRate: 2,
    cy: 0,
    vy: 0,
    vel: new THREE.Vector3(),
    dive: 0,
    dep: 0,
    bed: DEEP,
    air: 1,
    stam: 1,
    ph: 0,
    clock: 0,
    climb: null,
    lx: 0,
    lz: 0,
    ix: 0,
    iz: 0,
    mag: 0,
    sprint: false,
    sprintKey: false,
    downKey: false,
    upKey: false,
    upHit: false,
    diveHit: false,
    push: 0,
    camT: new THREE.Vector3(),
    camInit: false,
    camUnder: false,
    hR: new THREE.Vector3(),
    hL: new THREE.Vector3(),
    hRy: 0,
    hLy: 0,
    out: 0,
    oy: 0,
    dy: 0,
    wet: 0,
    deepT: 0,
    ringT: 0,
    bubT: 2,
    lastUnder: 0,
    carMode: 0,
    enter(p, o) {
      p = p || (HWX.g && HWX.g.player);
      if (p) {
        begin(p, o && o.vy ? 'fall' : 'ext', (o && o.vy) || 0);
      }
    },
    exit(p) {
      p = p || (HWX.g && HWX.g.player);
      if (p && S.on) {
        end(p, true);
      }
    },
  });
  let ccSave = null,
    rayO = null;
  /* ray that ignores the invisible car-only walls */
  function wray(x, y, z, dx, dy, dz, len, mask, fixed) {
    let P = G.physics;
    if (!rayO) {
      rayO = new P.R.Ray(
        {
          x: 0,
          y: 0,
          z: 0,
        },
        {
          x: 0,
          y: -1,
          z: 0,
        },
      );
    }
    rayO.origin = {
      x,
      y,
      z,
    };
    rayO.dir = {
      x: dx,
      y: dy,
      z: dz,
    };
    let d = P.world.castRayAndGetNormal(rayO, len, true, fixed ? P.R.QueryFilterFlags.EXCLUDE_KINEMATIC : undefined, membership(GROUPS.PLAYER, mask));
    return d
      ? {
          toi: d.timeOfImpact,
          nx: d.normal.x,
          ny: d.normal.y,
          nz: d.normal.z,
        }
      : null;
  }
  function rayBed(x, z, from) {
    let h = wray(x, from, z, 0, -1, 0, 30, GROUPS.STATIC);
    return h ? from - h.toi : Math.min(bedY(x, z), from - 30);
  }
  /* ---------- sounds: made in src/audio, asked for by name ---------- */
  const CUE = { big: 'splash_big', car: 'splash_big' };
  function snd(kind, pos, vol = 1) {
    if (G && G.audio) G.audio.play(CUE[kind] || kind, { pos, vol });
  }
  function underAudio(on) {
    if (G.audio && G.audio.under) G.audio.under(on);
  }
  /* ---------- splash particles and wake rings ---------- */
  const C0 = [0.9, 0.95, 1, 0.85],
    C1 = [0.85, 0.92, 0.98, 0],
    F0 = [0.88, 0.96, 1, 0.55],
    F1 = [0.8, 0.9, 0.95, 0];
  function spray(x, y, z, n, up, spread, size = 0.22) {
    let P = G.fx && G.fx.smoke;
    if (!P) {
      return;
    }
    for (let i = 0; i < n; i++) {
      let a = Math.random() * 6.283,
        r = Math.random() * spread;
      P.emit(
        _a.set(x + Math.cos(a) * r * 0.3, y, z + Math.sin(a) * r * 0.3),
        _b.set(Math.cos(a) * r, up * (0.55 + Math.random() * 0.6), Math.sin(a) * r),
        0.55 + Math.random() * 0.5,
        size * (0.7 + Math.random() * 0.6),
        0.5,
        C0,
        C1,
        1.2,
        9.8,
      );
    }
  }
  function foam(x, y, z, n, s = 0.5) {
    let P = G.fx && G.fx.smoke;
    if (!P) {
      return;
    }
    for (let i = 0; i < n; i++) {
      P.emit(
        _a.set(x + (Math.random() - 0.5) * s, y + 0.05, z + (Math.random() - 0.5) * s),
        _b.set((Math.random() - 0.5) * 0.4, 0.05, (Math.random() - 0.5) * 0.4),
        0.9 + Math.random() * 0.6,
        0.35,
        0.9,
        F0,
        F1,
        1.5,
        0,
      );
    }
  }
  let rings = null,
    ringGeo = null,
    ringI = 0;
  function ring(x, z, r0, r1, life, op) {
    if (!G.engine) {
      return;
    }
    if (!rings) {
      /* soft white ring: 3 radii, alpha 0-1-0 */
      let N = 28,
        pos = [],
        col = [],
        idx = [],
        R = [0.62, 0.82, 1],
        Al = [0, 1, 0];
      for (let j = 0; j < 3; j++) {
        for (let i = 0; i <= N; i++) {
          let a = (i / N) * 6.2832;
          pos.push(Math.cos(a) * R[j], 0, Math.sin(a) * R[j]);
          col.push(1, 1, 1, Al[j]);
        }
      }
      for (let j = 0; j < 2; j++) {
        for (let i = 0; i < N; i++) {
          let a = j * (N + 1) + i,
            b = a + N + 1;
          idx.push(a, b, a + 1, a + 1, b, b + 1);
        }
      }
      ringGeo = new THREE.BufferGeometry();
      ringGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3));
      ringGeo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(col), 4));
      ringGeo.setIndex(idx);
      rings = [];
      for (let i = 0; i < (hwLean() ? 6 : 10); i++) {
        let m = new THREE.Mesh(
          ringGeo,
          new THREE.MeshBasicMaterial({
            color: 16777215,
            vertexColors: true,
            transparent: true,
            depthWrite: false,
            opacity: 0,
          }),
        );
        m.visible = false;
        m.renderOrder = 2;
        m.frustumCulled = false;
        m.userData.l = 0;
        G.engine.scene.add(m);
        rings.push(m);
      }
    }
    let m = rings[(ringI = (ringI + 1) % rings.length)];
    m.position.set(x, surfaceY(x, z) + 0.03, z);
    m.scale.setScalar(r0);
    m.visible = true;
    m.userData = {
      l: 0,
      life,
      r0,
      r1,
      op,
    };
    m.material.opacity = op;
  }
  function ringsUpdate(dt) {
    if (!rings) {
      return;
    }
    for (let m of rings) {
      if (!m.visible) {
        continue;
      }
      let u = m.userData;
      u.l += dt;
      let k = u.l / u.life;
      if (k >= 1) {
        m.visible = false;
        continue;
      }
      m.scale.setScalar(u.r0 + (u.r1 - u.r0) * (1 - (1 - k) * (1 - k)));
      m.material.opacity = u.op * (1 - k);
      m.position.y = surfaceY(m.position.x, m.position.z) + 0.03;
    }
  }
  /* ---------- under-water look ---------- */
  let uwPlane = null,
    uwDiv = null;
  function underLook(on, cam) {
    if (on === S.camUnder && !on) {
      return;
    }
    if (on && !uwPlane) {
      // the surface from below, and a dark wall all round far outside the view: the bright sky under the horizon would shine through the glow otherwise
      let g = new THREE.BufferGeometry();
      const q = [], R = 340, n = 24;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * 6.2832, b = ((i + 1) / n) * 6.2832, x = Math.cos(a) * R, z = Math.sin(a) * R, X = Math.cos(b) * R, Z = Math.sin(b) * R;
        q.push(0, 0, 0, x, 0, z, X, 0, Z, x, 0, z, x, -60, z, X, 0, Z, X, 0, Z, x, -60, z, X, -60, Z);
      }
      g.setAttribute('position', new THREE.Float32BufferAttribute(q, 3));
      uwPlane = new THREE.Mesh(
        g,
        new THREE.MeshBasicMaterial({
          color: 2054758,
          transparent: true,
          opacity: 1,
          depthWrite: false,
          side: THREE.DoubleSide,
          fog: false,
        }),
      );
      uwPlane.renderOrder = 3;
      uwPlane.frustumCulled = false;
      G.engine.scene.add(uwPlane);
      uwDiv = document.createElement('div');
      uwDiv.style.cssText =
        'position:fixed;inset:0;pointer-events:none;z-index:5;display:none;background:radial-gradient(ellipse at 50% 30%,rgba(40,150,150,0),rgba(2,26,36,.5));';
      document.body.appendChild(uwDiv);
    }
    const F = G.engine.fog && G.engine.fog.uniforms; // the water itself is drawn by world/fog.js
    if (F) {
      const L = clamp(G.sky.lum ?? 1, 0.03, 1);
      F.get('uWater').value = on ? 1 : 0;
      if (on) {
        F.get('uWaterY').value = surfaceY(cam.x, cam.z);
        F.get('uWaterT').value = S.clock || performance.now() / 1000;
        F.get('uWaterCol').value.setRGB(0.05 * L, 0.5 * L, 0.6 * L);
      }
    }
    if (uwPlane) {
      uwPlane.visible = on;
      if (on) {
        uwPlane.position.set(cam.x, surfaceY(cam.x, cam.z) + 0.005, cam.z);
      }
    }
    if (uwDiv) {
      uwDiv.style.display = on ? 'block' : 'none';
    }
    if (on !== S.camUnder) {
      S.camUnder = on;
      underAudio(on);
    }
  }
  /* ---------- HUD: breath and stamina, touch DIVE button ---------- */
  let hud = null,
    hudK = ``,
    diveBtn = null;
  function hudMake() {
    hud = document.createElement('div');
    hud.style.cssText =
      'position:fixed;left:50%;top:calc(max(20px,env(safe-area-inset-top)) + 50px);transform:translateX(-50%);display:none;flex-direction:column;gap:5px;pointer-events:none;z-index:11;font:800 10px Inter,system-ui,sans-serif;color:#fff;text-shadow:0 1px 2px #000;letter-spacing:.08em';
    hud.className = 'hws-hud';
    hud.innerHTML =
      '<div style="display:flex;align-items:center;gap:6px"><span style="width:34px;text-align:right">AIR</span><div style="width:130px;height:7px;background:rgba(0,0,0,.55);border-radius:3px;overflow:hidden"><i style="display:block;height:100%;width:100%;background:#5ec8ff"></i></div></div><div style="display:flex;align-items:center;gap:6px"><span style="width:34px;text-align:right">STAM</span><div style="width:130px;height:7px;background:rgba(0,0,0,.55);border-radius:3px;overflow:hidden"><i style="display:block;height:100%;width:100%;background:#ffd84a"></i></div></div>';
    document.body.appendChild(hud);
    let r = hud.children;
    hud._a = r[0];
    hud._s = r[1];
    hud._ai = r[0].querySelector('i');
    hud._si = r[1].querySelector('i');
  }
  function hudUpdate(p) {
    if (!hud) {
      hudMake();
    }
    let sw = S.on && p.state === 'swim',
      sa = sw && (S.air < 0.995 || S.dep > 0.45),
      ss = sw && S.stam < 0.995,
      k = (sa ? 1 : 0) + `` + (ss ? 1 : 0) + Math.round(S.air * 60) + '/' + Math.round(S.stam * 60) + (S.air < 0.25 ? 'w' : ``);
    if (k === hudK) {
      return;
    }
    hudK = k;
    hud.style.display = sa || ss ? 'flex' : 'none';
    hud._a.style.display = sa ? 'flex' : 'none';
    hud._s.style.display = ss ? 'flex' : 'none';
    hud._ai.style.width = (S.air * 100).toFixed(1) + '%';
    hud._ai.style.background = S.air < 0.25 ? '#ff5a4a' : '#5ec8ff';
    hud._si.style.width = (S.stam * 100).toFixed(1) + '%';
  }
  function diveBtnUpdate() {
    let T = G.touch;
    if (!T || !T.enabled || !T.root) {
      return;
    }
    if (!diveBtn) {
      let I = G.input.touch,
        b = (diveBtn = document.createElement('div'));
      b.className = 'tc-b hwdive';
      b.textContent = 'DIVE';
      b.style.cssText = 'position:absolute;display:none;pointer-events:auto;background:rgba(20,110,170,.45)';
      b.addEventListener('pointerdown', e => {
        e.preventDefault();
        e.stopPropagation();
        b.classList.add('on');
        I.buttons.add('dive');
        I.pressed.add('dive');
        try {
          b.setPointerCapture(e.pointerId);
        } catch (x) {}
      });
      let up = () => {
        b.classList.remove('on');
        I.buttons.delete('dive');
      };
      b.addEventListener('pointerup', up);
      b.addEventListener('pointercancel', up);
      T.root.appendChild(b);
    }
    let on = S.on && G.player.state === 'swim' && !S.climb;
    if (diveBtn._on !== on) {
      diveBtn._on = on;
      diveBtn.style.display = on ? 'flex' : 'none';
      if (!on) {
        diveBtn.classList.remove('on');
        G.input.touch.buttons.delete('dive');
      }
    }
  }
  /* ---------- swim state ---------- */
  function begin(p, how, vy = 0) {
    if (S.on && p.state === 'swim') {
      return;
    }
    let b = p.body.translation(),
      c = p.c;
    S.on = true;
    p.state = 'swim';
    S.cy = b.y + TOP;
    S.vy = how === 'fall' ? Math.max(vy, -22) : 0;
    S.vel.set(p.vel.x, 0, p.vel.z).multiplyScalar(how === 'fall' ? 0.5 : 0.75);
    S.w = 0;
    S.wRate = how === 'fall' ? 5 : 2.2;
    S.dive = 0;
    S.climb = null;
    S.push = 0;
    S.w = S.out > 0 ? S.out : 0;
    S.out = 0;
    S.deepT = 0;
    S.lx = b.x;
    S.lz = b.z;
    S.camInit = false;
    S.ph = Math.random();
    S.carMode = G.cam.carMode;
    let cc = p.cc;
    if (!ccSave) {
      ccSave = {
        snap: cc.snapToGroundDistance ? cc.snapToGroundDistance() : 0.45,
        step: cc.autostepEnabled ? cc.autostepEnabled() : true,
        sh: cc.autostepMaxHeight ? cc.autostepMaxHeight() : 0.42,
        sw: cc.autostepMinWidth ? cc.autostepMinWidth() : 0.2,
      };
      try {
        cc.disableSnapToGround();
        cc.disableAutostep();
      } catch (x) {}
    }
    p.vel.set(0, 0, 0);
    p.vy = 0;
    p.grounded = false;
    p.aiming = false;
    p.fireHold = 0;
    p.punchClock = -1;
    p.reloadT = 0;
    c.punchT = 0;
    c.aimW = 0;
    c.aim = null;
    if (c.stopGesture) {
      c.stopGesture(0.2);
    }
    c.drive = SWD;
    let sy = surfaceY(b.x, b.z);
    S.bed = rayBed(b.x, b.z, Math.min(b.y + TOP + 0.3, sy + 0.3)); /* not the depth of the last swim: it ended this one at once */
    if (how === 'fall') {
      let k = clamp(-vy / 9, 0.25, 1.6);
      spray(b.x, sy, b.z, Math.round(10 + 26 * k), 3 + 5 * k, 1.2 + 1.8 * k, 0.28);
      foam(b.x, sy, b.z, 8, 1.2);
      ring(b.x, b.z, 0.4, 2.2 + 2 * k, 1.4, 0.55);
      ring(b.x, b.z, 0.2, 1.3 + k, 1, 0.45);
      snd(k > 0.7 ? 'big' : 'splash', _c.set(b.x, sy, b.z), 0.6 + 0.4 * k);
    } else {
      ring(b.x, b.z, 0.3, 1.6, 1.3, 0.35);
    }
  }
  function end(p, toFoot) {
    if (!S.on) {
      return;
    }
    S.on = false;
    let c = p.c,
      cc = p.cc;
    if (ccSave) {
      try {
        cc.enableSnapToGround(ccSave.snap || 0.45);
        if (ccSave.step) {
          cc.enableAutostep(ccSave.sh || 0.42, ccSave.sw || 0.2, true);
        }
      } catch (x) {}
      ccSave = null;
    }
    if (c.drive === SWD) {
      c.drive = null;
    }
    c.root.quaternion.setFromAxisAngle(_U, p.heading);
    const ledge = !!S.climb;
    S.climb = null;
    S.out = 0;
    S.wet = 7;
    underLook(false, G.cam.cam.position);
    if (toFoot && p.state === 'swim') {
      const b = p.body.translation(), sp = Math.hypot(S.vel.x, S.vel.z);
      p.state = 'foot';
      p.vel.set(S.vel.x, 0, S.vel.z);
      p.realSpeed = sp;
      if (p._mv) {
        p._mv.s = sp;
        p._mv.a = p._mv.w = 0;
      }
      p.vy = -0.5;
      p.grounded = true;
      p.airT = 0;
      p.jb = 0;
      /* he walks from now on; the picture follows: out runs from 1 to 0 while the body comes up (pose), oy is the step between the height of the swimmer and the ground */
      if (!ledge && S.w > 0.02) {
        const gy = Math.max(rayBed(b.x, b.z, b.y + 1.3), b.y - 0.6);
        S.out = S.w;
        S.oy = clamp(p.renderPos.y - gy, -0.7, 0.7);
        p.body.setTranslation({ x: b.x, y: gy + 0.02, z: b.z }, true);
        p.body.setNextKinematicTranslation({ x: b.x, y: gy + 0.02, z: b.z });
        p.prevP.y = p.curP.y = gy + 0.02;
        p.renderPos.y = gy + 0.02;
      }
      c.root.position.copy(p.renderPos);
    }
  }
  /* feet in water while on foot: wading drag, walking or falling into deep water */
  function footWater(p, dt) {
    let b = p.body.translation();
    if (SEA - bedY(b.x, b.z) < 0.25) {
      S.wade = 0;
      return;
    }
    let sy = surfaceY(b.x, b.z),
      sub = sy - b.y;
    if (sub < 0.04) {
      S.wade = S.deepT = 0;
      return;
    }
    /* the calm sea at the chest, or a wave over the head that stays: a passing one only lifts him a little */
    S.deepT = sub > 1.5 ? (S.deepT || 0) + dt : 0;
    if (p.grounded ? SEA - b.y > SWIM_AT || S.deepT > 0.35 : sub > 1.6) {
      begin(p, 'walk');
      return;
    }
    if (p.grounded) {
      S.wade = sub;
      /* against a jetty or a quay with the water at the hips: up on it, as a swimmer does */
      const C = HWX.climb;
      S.push = sub > 0.45 && p.wantSpeed > 1 && p.realSpeed < 0.3 ? S.push + dt : 0;
      if (S.push > 0.35 && C && !C.on) {
        S.push = 0;
        const way = C.probe(p);
        if (way && way.kind === 'up') {
          C.start(p, way);
          return;
        }
      }
      if (sub > 0.25) {
        let k = Math.exp(-dt * clamp((sub - 0.25) / 0.7, 0, 1) * 5.5);
        p.vel.x *= k;
        p.vel.z *= k;
      }
    } else if (p.vy < 0 && sub > 0.1) {
      let bed = rayBed(b.x, b.z, sy + 0.3);
      if (SEA - bed > SWIM_AT && sy - bed > 1.1) {
        begin(p, 'fall', p.vy);
      }
    }
  }
  function swimStep(p, dt) {
    let b = p.body.translation();
    if (Math.abs(b.y + TOP - S.cy) > 2.5 || Math.hypot(b.x - S.lx, b.z - S.lz) > 3) {
      S.cy = b.y + TOP;
      S.vy = 0;
    } /* moved by someone else (teleport) */
    let sy = surfaceY(b.x, b.z);
    if (S.climb) {
      climbStep(p, dt, b);
      return;
    }
    S.w = Math.min(1, S.w + dt * S.wRate);
    let bed = S.bed;
    if (S.cy - sy > 1.3) {
      S.vel.multiplyScalar(0.6);
      end(p, true);
      p.grounded = false;
      p.vy = Math.min(0, S.vy);
      return;
    } /* lifted out of the water */
    if ((SEA - bed < STAND_AT && S.dive < 0.4 && S.dep < 0.6) || sy - bed < 0.5) {
      end(p, true);
      return;
    }
    let under = S.dep > 0.45;
    S.sprint = S.sprintKey && S.mag > 0.3 && S.stam > 0.03;
    let vmax = under ? (S.sprint ? 3.7 : 2.3) : S.sprint ? 3.9 : 2.1,
      tx = S.ix * vmax,
      tz = S.iz * vmax,
      cur = Math.hypot(S.vel.x, S.vel.z),
      k = Math.hypot(tx, tz) > cur ? (S.sprint ? 3 : 2.6) : 1.3;
    S.vel.x = damp(S.vel.x, tx, k, dt);
    S.vel.z = damp(S.vel.z, tz, k, dt);
    let sp = Math.hypot(S.vel.x, S.vel.z);
    let y0 = p.heading;
    if (sp > 0.25) {
      p.heading = angDamp(p.heading, Math.atan2(S.vel.x, S.vel.z), sp > 1.8 ? 3.6 : 4.4, dt);
    } else {
      if (S.mag < 0.05 && S.dep < 0.3) {
        p.heading = angDamp(p.heading, S.camYaw ?? p.heading, 0.6, dt);
      }
    }
    p.turnRate = angWrap(p.heading - y0) / Math.max(dt, 1e-3);
    if (S.diveHit && S.dive < 0.5) {
      S.dive = 1.6;
      S.diveHit = false;
      snd('splash', _c.set(b.x, sy, b.z), 0.5);
      ring(b.x, b.z, 0.3, 1.6, 1.1, 0.4);
    }
    const steer = under && S.mag > 0.3 && S.fwd > 0.3 && !S.downKey && !S.upKey && S.air > 0; // under water you swim where you look
    if (steer) {
      S.dive -= S.look * vmax * 1.05 * dt;
    } else if (S.downKey) {
      S.dive += 2.2 * dt;
    } else {
      if (S.upKey) {
        S.dive -= 3 * dt;
      } else {
        if (S.dive > 0) {
          S.dive -= (S.dive > 2 ? 0.45 : 0.75) * dt;
        }
      }
    }
    if (S.air <= 0 && !S.downKey) {
      S.dive -= 1.4 * dt;
    }
    S.dive = clamp(S.dive, 0, Math.max(0, Math.min(14, sy - bed - 0.95)));
    let sw = smooth(0.25, 1.1, sp),
      tcy = sy - 0.04 - 0.1 * (1 - sw) * (1 - smooth(0.1, 0.6, S.dive)) - S.dive,
      a = 8 * (tcy - S.cy) - 4.5 * S.vy - 0.4 * S.vy * Math.abs(S.vy);
    S.vy += a * dt;
    let mv = {
        x: S.vel.x * dt,
        y: S.vy * dt,
        z: S.vel.z * dt,
      },
      R = G.physics.R;
    p.cc.computeColliderMovement(
      p.collider,
      mv,
      R.QueryFilterFlags.EXCLUDE_SENSORS,
      membership(GROUPS.PLAYER, GROUPS.STATIC | GROUPS.CAR | GROUPS.PROP),
    );
    let m = p.cc.computedMovement();
    if (Math.abs(mv.y) > 1e-3 && Math.abs(m.y - mv.y) > Math.abs(mv.y) * 0.5) {
      S.vy *= 0.3;
    }
    let rs = Math.hypot(m.x, m.z) / dt;
    if (rs < sp * 0.6 && sp > 0.3) {
      S.vel.x = m.x / dt;
      S.vel.z = m.z / dt;
      S.push += dt;
    }
    if (rs >= sp * 0.6) {
      S.push = Math.max(0, S.push - dt * 2);
    }
    p.realSpeed = rs;
    let nx = clamp(b.x + m.x, Math.min(b.x, -3200), Math.max(b.x, 2400)),
      ny = b.y + m.y,
      nz = clamp(b.z + m.z, Math.min(b.z, -2400), Math.max(b.z, 2400));
    p.body.setNextKinematicTranslation({
      x: nx,
      y: ny,
      z: nz,
    });
    S.cy = ny + TOP;
    S.lx = nx;
    S.lz = nz;
    p.vel.set(S.vel.x, 0, S.vel.z);
    p.vy = S.vy;
    S.dep = Math.max(0, sy - 0.04 - S.cy);
  }
  /* ---------- climbing out onto a ledge (raft, jetty, quay) ---------- */
  function ledge(p, reach = 1.15) {
    let b = p.body.translation(),
      sy = surfaceY(b.x, b.z),
      o = _a.set(b.x, sy + 0.3, b.z),
      hx = Math.sin(p.heading),
      hz = Math.cos(p.heading),
      dx = S.mag > 0.3 ? S.ix / S.mag : hx,
      dz = S.mag > 0.3 ? S.iz / S.mag : hz;
    for (let k = 0; k < 4; k++) {
      let an = [0, 0.6, -0.6, 9][k],
        cx,
        cz;
      if (an === 9) {
        if (S.mag <= 0.3) {
          break;
        }
        cx = hx;
        cz = hz;
      } else {
        let c = Math.cos(an),
          s = Math.sin(an);
        cx = dx * c + dz * s;
        cz = dz * c - dx * s;
      }
      let h = wray(o.x, o.y, o.z, cx, 0, cz, reach, GROUPS.STATIC);
      if (!h || Math.abs(h.ny) > 0.6 || h.nx * cx + h.nz * cz > -0.4) {
        continue;
      }
      let nl = Math.hypot(h.nx, h.nz),
        F = _F.set(-h.nx / nl, 0, -h.nz / nl),
        h2 = wray(o.x, o.y, o.z, F.x, 0, F.z, reach + 0.4, GROUPS.STATIC);
      if (!h2) {
        continue;
      }
      let ex = o.x + F.x * h2.toi,
        ez = o.z + F.z * h2.toi,
        qx = ex + F.x * 0.55,
        qz = ez + F.z * 0.55,
        d = wray(qx, sy + 2.6, qz, 0, -1, 0, 2.6, GROUPS.STATIC);
      if (!d) {
        continue;
      }
      let H = sy + 2.6 - d.toi;
      if (H - sy < 0.12 || H - sy > 1.8 || d.ny < 0.7) {
        continue;
      }
      if (wray(qx, H + 0.08, qz, 0, 1, 0, 1.75, GROUPS.STATIC)) {
        continue;
      }
      let e2 = wray(o.x, H - 0.07, o.z, F.x, 0, F.z, h2.toi + 0.5, GROUPS.STATIC);
      if (e2 && e2.toi < h2.toi) {
        ex = o.x + F.x * e2.toi;
        ez = o.z + F.z * e2.toi;
      }
      /* the deck edge itself */
      p.heading = Math.atan2(F.x, F.z);
      return {
        E: new THREE.Vector3(ex, H, ez),
        F: F.clone(),
        H,
        Q: new THREE.Vector3(qx, H, qz),
        t: 0,
        C0: new THREE.Vector3(b.x, S.cy, b.z),
        sy,
      };
    }
    return null;
  }
  function climbStep(p, dt, b) {
    let K = S.climb;
    K.t += dt;
    let t = K.t,
      F = K.F,
      C = _a;
    let C1 = _b.set(K.E.x - F.x * 0.4, K.H - 0.3, K.E.z - F.z * 0.4),
      C2 = _c.set(K.E.x + F.x * 0.12, K.H + 0.3, K.E.z + F.z * 0.12);
    if (t < 0.45) {
      let k = smooth(0, 1, t / 0.45);
      C.lerpVectors(K.C0, C1, k);
    } else if (t < 0.9) {
      let k = smooth(0, 1, (t - 0.45) / 0.45);
      C.lerpVectors(C1, C2, k);
    } else {
      C.copy(C2);
    }
    if (t < 0.9) {
      S.w = 1;
      p.body.setNextKinematicTranslation({
        x: C.x,
        y: C.y - TOP,
        z: C.z,
      });
      S.cy = C.y;
    } else {
      let k = smooth(0, 1, (t - 0.9) / 0.4);
      S.w = 1 - k;
      let y = C2.y - TOP + (K.H + 0.02 - (C2.y - TOP)) * k,
        x = C2.x + (K.Q.x - C2.x) * k,
        z = C2.z + (K.Q.z - C2.z) * k;
      p.body.setNextKinematicTranslation({
        x,
        y,
        z,
      });
      S.cy = y + TOP;
      if (t >= 1.3) {
        S.vel.set(0, 0, 0);
        end(p, true);
        p.teleport(new THREE.Vector3(K.Q.x, K.H + 0.02, K.Q.z), p.heading);
        return;
      }
    }
    S.lx = C.x;
    S.lz = C.z;
    p.vel.set(0, 0, 0);
    if (!K.dr && t > 0.5) {
      K.dr = 1;
      snd('drip', C, 1);
      spray(C.x, K.sy, C.z, 6, 1.2, 0.6, 0.15);
    }
  }
  /* ---------- the swim pose (procedural, on the game's own rig) ---------- */
  function rigOf(c) {
    if (c.hwSwB) {
      return c.hwSwB;
    }
    let b = c.bones,
      n = e => c.model.getObjectByName(e),
      B = {
        ...b,
        ltoe: n('Bip01_L_Toe0'),
        rtoe: n('Bip01_R_Toe0'),
      };
    B.list = [
      'pelvis',
      'spine',
      'spine1',
      'spine2',
      'neck',
      'head',
      'lclav',
      'lup',
      'lfore',
      'lhand',
      'rclav',
      'rup',
      'rfore',
      'rhand',
      'lthigh',
      'lcalf',
      'lfoot',
      'rthigh',
      'rcalf',
      'rfoot',
    ]
      .map(k => b[k])
      .filter(Boolean);
    B.save = B.list.map(() => new THREE.Quaternion());
    B.ok = !!(
      b.pelvis &&
      b.spine &&
      b.spine1 &&
      b.spine2 &&
      b.neck &&
      b.head &&
      b.lup &&
      b.lfore &&
      b.lhand &&
      b.rup &&
      b.rfore &&
      b.rhand &&
      b.lthigh &&
      b.lcalf &&
      b.lfoot &&
      b.rthigh &&
      b.rcalf &&
      b.rfoot
    );
    return (c.hwSwB = B);
  }
  function aim(bone, child, dir) {
    if (!bone || !child) {
      return;
    }
    bone.getWorldPosition(_g);
    child.getWorldPosition(_h);
    _h.sub(_g);
    let l = _h.length();
    if (l > 1e-5) {
      rotateBoneWorld(bone, _h.multiplyScalar(1 / l), dir, 1);
    }
  }
  const cr = (p0, p1, p2, p3, t) => {
    let t2 = t * t,
      t3 = t2 * t;
    return 0.5 * (2 * p1 + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (3 * p1 - p0 - 3 * p2 + p3) * t3);
  };
  function path(K, ph, out) {
    /* Catmull-Rom through keyframes [phase,a,n,r] (closed loop) */
    ph = ((ph % 1) + 1) % 1;
    let i = 0;
    for (; i < K.length - 2 && K[i + 1][0] <= ph; i++);
    let k0 = K[i],
      k1 = K[i + 1],
      t = (ph - k0[0]) / Math.max(1e-4, k1[0] - k0[0]),
      km = K[i > 0 ? i - 1 : K.length - 2],
      kp = K[i + 2 < K.length ? i + 2 : 1];
    for (let j = 1; j < 4; j++) {
      out[j - 1] = cr(km[j], k0[j], k1[j], kp[j], t);
    }
    return out;
  }
  const CRAWL = [
      [0, 0.56, -0.04, 0.1],
      [0.12, 0.5, -0.24, 0.14],
      [0.32, 0.16, -0.46, 0.06],
      [0.52, -0.3, -0.3, 0.14],
      [0.62, -0.4, -0.02, 0.18],
      [0.8, 0.04, 0.24, 0.27],
      [1, 0.56, -0.04, 0.1],
    ],
    BREAST = [
      [0, 0.55, -0.05, 0.06],
      [0.25, 0.45, -0.1, 0.34],
      [0.45, 0.15, -0.3, 0.25],
      [0.6, 0.04, -0.28, 0.05],
      [0.8, 0.36, -0.12, 0.03],
      [1, 0.55, -0.05, 0.06],
    ];
  const hb = [0, 0, 0],
    O = {
      P: 0,
      arch: 0,
      roll: 0,
      head: [0, 0],
      hand: [
        [0, 0, 0],
        [0, 0, 0],
      ],
      pole: [
        [0, 0, 0],
        [0, 0, 0],
      ],
      th: [
        [0, 0, 0],
        [0, 0, 0],
      ],
      ca: [
        [0, 0, 0],
        [0, 0, 0],
      ],
      ft: [
        [0, 0, 0],
        [0, 0, 0],
      ],
    },
    M = JSON.parse(JSON.stringify(O));
  function clr(o) {
    o.P = o.arch = o.roll = 0;
    o.head[0] = o.head[1] = 0;
    for (let k of ['hand', 'pole', 'th', 'ca', 'ft']) {
      for (let s of o[k]) {
        s[0] = s[1] = s[2] = 0;
      }
    }
  }
  /* body-frame (a along spine, n toward the back, r sideways) -> heading frame (f,u,r) for pitch P */
  function bf(P, a, n, r, out) {
    let s = Math.sin(P),
      c = Math.cos(P);
    out[0] = a * s - n * c;
    out[1] = a * c + n * s;
    out[2] = r;
    return out;
  }
  function addv(dst, src, w) {
    dst[0] += src[0] * w;
    dst[1] += src[1] * w;
    dst[2] += src[2] * w;
  }
  const T3 = [0, 0, 0],
    T4 = [0, 0, 0];
  function modeCrawl(w, ph, spd) {
    if (w < 0.001) {
      return;
    }
    let P = 1.34,
      k = Math.sin(ph * 18.85),
      o = O;
    o.P += P * w;
    o.arch += 0.28 * w;
    o.roll += 0.42 * Math.sin(ph * 6.283 - 1.3) * w;
    o.head[0] += 0.62 * w;
    o.head[1] += 0.79 * w;
    for (let s = 0; s < 2; s++) {
      let q = ph + (s ? 0.5 : 0);
      path(CRAWL, q, hb);
      addv(o.hand[s], bf(P, hb[0], hb[1], hb[2], T3), w);
      let pw = smooth(0.56, 0.66, q % 1) - smooth(0.93, 1, q % 1);
      addv(o.pole[s], bf(P, 0.1 - 0.2 * pw, 0.25 + 0.3 * pw, 0.45 - 0.15 * pw, T3), w);
      let kk = s ? -k : k,
        b = 0.22 + 0.22 * Math.max(0, Math.sin(ph * 18.85 + (s ? 3.14 : 0) + 1.2));
      bf(P, -1, 0.16 * kk + 0.04, 0.05, T3);
      addv(o.th[s], T3, w);
      let cb = Math.cos(b),
        sb = Math.sin(b),
        n3 = bf(P, 0, 1, 0, T4);
      addv(o.ca[s], [T3[0] * cb + n3[0] * sb, T3[1] * cb + n3[1] * sb, T3[2] * cb], w);
      addv(o.ft[s], [T3[0] * 0.9 - n3[0] * 0.44, T3[1] * 0.9 - n3[1] * 0.44, T3[2]], w);
    }
  }
  function modeTread(w, t) {
    if (w < 0.001) {
      return;
    }
    let o = O,
      P = 0.12,
      om = t * 5.34;
    o.P += P * w;
    o.arch += 0.02 * w;
    o.head[0] += 0.1 * w;
    o.head[1] += 1 * w;
    for (let s = 0; s < 2; s++) {
      addv(o.hand[s], [0.3, -0.3 + 0.03 * Math.sin(om * 2), 0.2 + 0.13 * Math.sin(om)], w);
      addv(o.pole[s], [-0.05, -0.2, 0.5], w);
      let ps = om * 0.85 + (s ? 3.14 : 0);
      addv(o.th[s], [0.75 + 0.35 * Math.sin(ps), -1, 0.2 + 0.08 * Math.cos(ps)], w);
      addv(o.ca[s], [-0.55 + 0.3 * Math.cos(ps), -1, 0.08], w);
      addv(o.ft[s], [0.5, -0.6, 0.1], w);
    }
  }
  function modeUnder(w, ph, sw, vy, sp, t) {
    if (w < 0.001) {
      return;
    }
    let o = O,
      P = clamp(1.57 + Math.atan2(-vy, Math.max(sp, 0.35)) * 0.8, 0.75, 2.35);
    P = 0.45 + (P - 0.45) * Math.max(sw, Math.min(1, Math.abs(vy) / 1.2));
    o.P += P * w;
    o.arch += 0.12 * w;
    o.head[0] += Math.sin(P) * 0.8 * w + 0.1 * w;
    o.head[1] += (Math.cos(P) + 0.35) * w;
    let amp = 0.25 + 0.75 * Math.max(sw, Math.min(1, Math.abs(vy))),
      q = sw > 0.05 || Math.abs(vy) > 0.3 ? ph : t * 0.35;
    path(BREAST, q, hb);
    let kb = smooth(0.45, 0.8, q % 1) * (1 - smooth(0.82, 0.97, q % 1));
    for (let s = 0; s < 2; s++) {
      addv(o.hand[s], bf(P, 0.25 + (hb[0] - 0.25) * amp, -0.28 + (hb[1] + 0.28) * amp, 0.22 + (hb[2] - 0.22) * amp, T3), w);
      addv(o.pole[s], bf(P, -0.1, 0.12, 0.5, T3), w);
      let kv = kb * amp;
      bf(P, -1 + 0.45 * kv, -0.45 * kv, 0.05 + 0.3 * kv, T3);
      let l = Math.hypot(...T3);
      T3[0] /= l;
      T3[1] /= l;
      T3[2] /= l;
      addv(o.th[s], T3, w);
      let b = 0.15 + 1.6 * kv,
        n3 = bf(P, 0, 1, 0, T4),
        cb = Math.cos(b),
        sb = Math.sin(b);
      addv(o.ca[s], [T3[0] * cb + n3[0] * sb, T3[1] * cb + n3[1] * sb, T3[2] * cb], w);
      addv(o.ft[s], [T3[0] * 0.9 - n3[0] * 0.44, T3[1] * 0.9 - n3[1] * 0.44, T3[2]], w);
    }
  }
  function modeClimb(w, K, p) {
    let o = O,
      t = K.t,
      lean = t < 0.45 ? 0.18 : t < 0.9 ? 0.18 + 0.6 * smooth(0.45, 0.9, t) : 0.78;
    o.P += lean * w;
    o.arch += 0.05 * w;
    o.head[0] += 0.45 * w;
    o.head[1] += 0.9 * w;
    let kn = smooth(0.5, 0.85, t);
    for (let s = 0; s < 2; s++) {
      addv(o.pole[s], [-0.35, 0.1, 0.45], w);
      let up = s === 0 && kn > 0;
      addv(o.th[s], up ? [0.1 + 0.9 * kn, -1 + 0.95 * kn, 0.1] : [0.12, -1, 0.1], w);
      addv(o.ca[s], up ? [-0.2 - 0.5 * kn, -1, 0.05] : [0.05, -1, 0.05], w);
      addv(o.ft[s], [0.6, -0.4, 0], w);
    }
  }
  function pose(p, dt) {
    let c = p.c,
      B = rigOf(c);
    if (!B.ok) {
      return;
    }
    let w = S.out > 0 ? smooth(0, 1, S.out) : S.w;
    for (let i = 0; i < B.list.length; i++) {
      B.save[i].copy(B.list[i].quaternion);
    }
    let h = p.heading,
      F = _F.set(Math.sin(h), 0, Math.cos(h)),
      R = _R.set(-F.z, 0, F.x),
      sp = Math.hypot(S.vel.x, S.vel.z),
      under = smooth(0.35, 1, S.dep),
      sw = smooth(0.25, 1.1, sp);
    S.clock += dt;
    S.ph = (S.ph + dt * (S.dep > 0.45 ? 0.3 + 0.22 * sp : 0.16 + 0.3 * sp + (S.sprint ? 0.12 : 0))) % 1;
    clr(O);
    let K = S.climb;
    if (K) {
      modeClimb(1, K, p);
    } else {
      modeTread((1 - sw) * (1 - under), S.clock);
      modeCrawl(sw * (1 - under), S.ph, sp);
      modeUnder(under, S.ph, sw, S.vy, sp, S.clock);
    }
    let P = O.P * w,
      A = _A.copy(_U).multiplyScalar(Math.cos(P)).addScaledVector(F, Math.sin(P)),
      N = _N.copy(_U).multiplyScalar(Math.sin(P)).addScaledVector(F, -Math.cos(P));
    let fr = (v, o) => o.copy(F).multiplyScalar(v[0]).addScaledVector(_U, v[1]).addScaledVector(R, v[2]),
      root = c.root;
    _q.setFromAxisAngle(_U, h);
    _q2.setFromAxisAngle(R, -P);
    _q.premultiply(_q2);
    _q3.setFromAxisAngle(A, O.roll * w);
    _q.premultiply(_q3);
    root.quaternion.copy(_q);
    root.position.set(0, 0, 0);
    root.updateMatrixWorld(true);
    B.pelvis.getWorldPosition(_a);
    let Cw = _b.copy(p.renderPos);
    Cw.y += TOP + (S.out > 0 ? S.oy : 0);
    let Pv = _c.copy(Cw).addScaledVector(A, -0.426);
    _d.copy(Pv).sub(_a);
    root.position.copy(p.renderPos).lerp(_d, w);
    root.updateMatrixWorld(true);
    if (w < 0.002) {
      return;
    }
    let ar = O.arch,
      d = _e;
    aim(
      B.pelvis,
      B.spine,
      d
        .copy(A)
        .addScaledVector(N, ar * 0.1)
        .normalize(),
    );
    aim(
      B.spine,
      B.spine1,
      d
        .copy(A)
        .addScaledVector(N, ar * 0.3)
        .normalize(),
    );
    aim(
      B.spine1,
      B.spine2,
      d
        .copy(A)
        .addScaledVector(N, ar * 0.6)
        .normalize(),
    );
    aim(B.spine2, B.neck, d.copy(A).addScaledVector(N, ar).normalize());
    fr([O.head[0], O.head[1], 0], d).normalize();
    aim(B.neck, B.head, d);
    for (let s = 0; s < 2; s++) {
      let up = s ? B.lup : B.rup,
        fo = s ? B.lfore : B.rfore,
        ha = s ? B.lhand : B.rhand,
        sd = s ? -1 : 1;
      up.getWorldPosition(_f);
      let hv = O.hand[s],
        pv = O.pole[s];
      if (K) {
        let side = (s ? -1 : 1) * 0.24;
        _g.set(K.E.x + F.x * 0.14 + R.x * side, K.H + 0.03, K.E.z + F.z * 0.14 + R.z * side);
        if (K.t < 0.12) {
          let k = smooth(0, 0.12, K.t);
          _h.copy(_f).add(fr([0.3, 0.1, 0.25 * sd], _a));
          _g.lerpVectors(_h, _g, k);
        }
      } else {
        _g.copy(_f).add(fr([hv[0], hv[1], hv[2] * sd], _a));
      }
      _h.copy(_f).add(fr([pv[0], pv[1], pv[2] * sd], _a));
      solveTwoBone(up, fo, ha, _g, _h, 1);
    }
    for (let s = 0; s < 2; s++) {
      let th = s ? B.lthigh : B.rthigh,
        ca = s ? B.lcalf : B.rcalf,
        fo = s ? B.lfoot : B.rfoot,
        to = s ? B.ltoe : B.rtoe,
        sd = s ? -1 : 1;
      aim(th, ca, fr([O.th[s][0], O.th[s][1], O.th[s][2] * sd], d).normalize());
      aim(ca, fo, fr([O.ca[s][0], O.ca[s][1], O.ca[s][2] * sd], d).normalize());
      if (to) {
        aim(fo, to, fr([O.ft[s][0], O.ft[s][1], O.ft[s][2] * sd], d).normalize());
      }
    }
    if (w < 0.999) {
      for (let i = 0; i < B.list.length; i++) {
        let b = B.list[i];
        _q.copy(b.quaternion);
        b.quaternion.copy(B.save[i]).slerp(_q, w);
      }
    }
    root.updateMatrixWorld(true);
  }
  /* ---------- hooks ---------- */
  HWX.pIn.push((p, dt, inp, cam) => {
    G = p.g;
    if (p.state === 'car') {
      let v = p.vehicle,
        wt = v && v.hwW;
      if (!wt || !wt.s || (wt.s < 0.55 && wt.fill < 0.3)) {
        return false;
      }
      v.throttle = 0;
      v.steer = damp(v.steer, 0, 4, dt);
      v.handbrake = false;
      if (!wt.told) {
        wt.told = 1;
        G.hud.subtitle(`The car is filling with water — get out! (<b>${G.touch && G.touch.enabled ? 'CAR' : 'F'}</b>)`, 4);
      }
      if (inp.hit('f') || inp.hit('e') || inp.hit('enter') || (wt.fill > 0.55 && Math.abs(v.speed || 0) < 5)) {
        p.exitCar();
      }
      return true;
    }
    if (p.state !== 'swim') {
      return false;
    }
    if (!S.on) {
      begin(p, 'ext');
    }
    let ax = inp.axis(),
      a = cam.yaw,
      o = Math.sin(a),
      s = Math.cos(a),
      u = o * ax.y - s * ax.x,
      d = s * ax.y + o * ax.x,
      f = Math.min(1, Math.hypot(u, d));
    if (f > 0.001) {
      u /= Math.hypot(u, d);
      d /= Math.hypot(u, d);
    }
    S.ix = u * f;
    S.iz = d * f;
    S.mag = f;
    S.fwd = ax.y;
    const lk = cam.forwardVec(_c).y + 0.17; // the camera looks down a little by itself
    S.look = Math.abs(lk) < 0.09 ? 0 : clamp(lk - 0.09 * Math.sign(lk), -0.85, 0.85);
    S.camYaw = a;
    S.sprintKey = inp.down('shift') || inp.down('sprint');
    S.downKey = inp.down('c') || inp.down('dive');
    S.upKey = inp.down(' ') || inp.down('space') || inp.down('jump');
    S.upHit = inp.hit(' ') || inp.hit('space') || inp.hit('jump');
    if (inp.hit('c') || inp.hit('dive')) {
      S.diveHit = true;
    }
    if (!S.climb && S.w > 0.6 && S.dep < 0.35) {
      let fw = Math.sin(p.heading) * S.ix + Math.cos(p.heading) * S.iz;
      S.lt = (S.lt || 0) + 1;
      if (S.upHit || (fw > 0.5 && S.mag > 0.3 && (S.push > 0.25 || S.lt % 6 === 0))) {
        let K = ledge(p, S.upHit || S.push > 0.25 ? 1.15 : 0.7);
        if (K) {
          S.climb = K;
          S.vel.set(0, 0, 0);
          S.vy = 0;
          snd('splash', _c.set(K.C0.x, K.sy, K.C0.z), 0.5);
          ring(K.C0.x, K.C0.z, 0.3, 1.8, 1.2, 0.45);
        }
      }
    }
    return false;
  });
  HWX.pPhys.push((p, dt) => {
    G = p.g;
    if (p.state === 'foot') {
      footWater(p, dt);
      return false;
    }
    if (p.state !== 'swim') {
      return false;
    }
    if (!S.on) {
      begin(p, 'ext');
    }
    swimStep(p, dt);
    return false;
  });
  HWX.pUpd.push((p, dt, al) => {
    if (p.state === 'down' && p.downT > 1.6 && p.c.ragdoll) {
      /* knocked into the sea: start swimming where the body floats */
      let q = p.c.ragdoll.pelvisPos(_c),
        sy = surfaceY(q.x, q.z);
      if (sy - bedY(q.x, q.z) > 1.3 && q.y < sy + 0.2 && q.y > sy - 1.5) {
        p.getUp();
      }
    }
    if (p.state !== 'swim') {
      if (S.out > 0 && p.state === 'foot') {
        p.c.root.quaternion.setFromAxisAngle(_U, p.heading);
      }
      return false;
    }
    let c = p.c,
      b = p.body.translation();
    if (!S.on) {
      begin(p, 'ext');
    }
    p.renderPos.lerpVectors(p.prevP, p.curP, al);
    c.drive = SWD;
    c.speed = 0;
    c.air = 0;
    c.turnRate = 0;
    c.aimW = 0;
    c.aim = null;
    c.punchT = 0;
    c.look = null;
    c.heading = p.heading;
    c.root.position.copy(p.renderPos);
    c.root.quaternion.setFromAxisAngle(_U, p.heading);
    p.airT = 0;
    let sy = surfaceY(b.x, b.z);
    S.bed = rayBed(b.x, b.z, Math.min(b.y + TOP + 0.3, sy + 0.3));
    return false;
  });
  HWX.pPost.push((p, dt) => {
    if (S.out > 0 && !S.on) {
      /* coming up out of the water while he already walks */
      S.out = p.state === 'foot' && !p.c.ragdoll && !(HWX.climb && HWX.climb.on) ? Math.max(0, S.out - dt / 0.75) : 0;
      if (p.state === 'foot') {
        S.vel.set(p.vel.x, 0, p.vel.z);
        S.dep = 0;
        if (S.out > 0) {
          pose(p, dt);
        } else {
          p.c.root.quaternion.setFromAxisAngle(_U, p.heading);
          p.c.root.position.copy(p.renderPos);
          p.c.root.updateMatrixWorld(true);
        }
      }
    }
    if (!S.on || p.state !== 'swim') {
      return;
    }
    pose(p, dt);
    /* hand entry splashes and stroke sounds while at the surface */
    let c = p.c,
      B = rigOf(c);
    if (!B.ok || S.dep > 0.3 || S.climb) {
      return;
    }
    for (let s = 0; s < 2; s++) {
      let hp = s ? S.hL : S.hR;
      (s ? B.lhand : B.rhand).getWorldPosition(_a);
      let sy = surfaceY(_a.x, _a.z),
        y0 = s ? S.hLy : S.hRy,
        y1 = _a.y - sy;
      if (y0 > 0.03 && y1 <= 0.03 && Math.hypot(S.vel.x, S.vel.z) > 0.4) {
        spray(_a.x, sy, _a.z, S.sprint ? 5 : 3, 1.6, 0.6, 0.16);
        foam(_a.x, sy, _a.z, 2, 0.3);
        snd('stroke', _a, S.sprint ? 1 : 0.7);
      } else if (y0 < -0.02 && y1 >= -0.02 && Math.hypot(S.vel.x, S.vel.z) > 0.4) {
        spray(_a.x, sy, _a.z, 2, 1, 0.3, 0.12);
      }
      if (s) {
        S.hLy = y1;
      } else {
        S.hRy = y1;
      }
      hp.copy(_a);
    }
  });
  HWX.cam.push((cc, dt, p) => {
    if (p.state !== 'swim' || !S.on) {
      return false;
    }
    cc.carMode = S.carMode;
    let up = S.climb ? 0.45 : S.dep > 0.6 ? 0.35 : 0.55,
      T = _a.set(p.renderPos.x, p.renderPos.y + TOP + up, p.renderPos.z);
    if (!S.camInit) {
      S.camT.copy(cc.smoothTarget.distanceToSquared(T) < 25 ? cc.smoothTarget : T);
      S.camInit = true;
    }
    S.camT.x = damp(S.camT.x, T.x, 18, dt);
    S.camT.z = damp(S.camT.z, T.z, 18, dt);
    S.camT.y = damp(S.camT.y, T.y, 7, dt);
    let ud = S.dep > 0.6;
    cc.curDist = damp(cc.curDist, ud ? 3.3 : S.sprint ? 4.8 : 4.3, 4, dt);
    cc.shoulder = damp(cc.shoulder, 0, 8, dt);
    cc.fovTarget = cc.baseFov + (S.sprint ? 2 : 0);
    let o = cc.forwardVec(_b),
      bk = _c.copy(o).negate(),
      Tp = S.camT,
      l = cc.curDist,
      hit = wray(Tp.x, Tp.y, Tp.z, bk.x, bk.y, bk.z, l + 0.3, GROUPS.STATIC | GROUPS.CAR);
    if (hit) {
      l = Math.max(0.35, hit.toi - 0.3);
    }
    let cp = cc.cam.position.copy(Tp).addScaledVector(bk, l),
      sy = surfaceY(cp.x, cp.z);
    if (ud) {
      cp.y = Math.min(cp.y, sy - 0.3);
      let bd = bedY(cp.x, cp.z);
      cp.y = Math.max(cp.y, bd + 0.35);
    } else {
      cp.y = Math.max(cp.y, sy + 0.35);
    }
    cc.cam.lookAt(_d.copy(Tp).addScaledVector(o, 10));
    cc.smoothTarget.copy(Tp);
    cc.colD = cc.pedD = undefined;
    cc.lastD = l;
    return true;
  });
  HWX.sub.push((g, dt) => {
    G = g; /* cars in the sea float for a moment, flood and sink */
    for (let v of g.vehicles.list) {
      if (v.stowed || v.kinematic || !v.body) {
        continue;
      }
      let b = v.body.translation();
      if (SEA - bedY(b.x, b.z) < 0.2) {
        if (v.hwW) {
          v.hwW.s = 0; if (!(v.hwW.fill = Math.max(0, v.hwW.fill - dt * 0.2))) v.hwW.told = 0; // dry land: the water runs out again
        }
        continue;
      }
      let T = v.T,
        sy = surfaceY(b.x, b.z),
        fl = b.y + (T.clear || 0.15),
        hh = Math.max(0.5, (T.H || 1.4) - (T.clear || 0.15)),
        s = clamp((sy - fl) / hh, 0, 1);
      if (s <= 0.02) {
        if (v.hwW) {
          v.hwW.s = 0; if (!(v.hwW.fill = Math.max(0, v.hwW.fill - dt * 0.2))) v.hwW.told = 0; // dry land: the water runs out again
        }
        continue;
      }
      let w =
        v.hwW ||
        (v.hwW = {
          fill: 0,
          s: 0,
          t: 0,
          sp: 0,
          bub: 0,
        });
      if (!w.sp) {
        w.sp = 1;
        let lv = v.body.linvel(),
          k = Math.hypot(lv.x, lv.y * 1.6, lv.z);
        if (k > 2) {
          let z = clamp(k / 14, 0.3, 1.6);
          spray(b.x, sy, b.z, Math.round(16 + 30 * z), 3 + 4 * z, 2 + 3 * z, 0.35);
          foam(b.x, sy, b.z, 10, 2.5);
          ring(b.x, b.z, 1, 3.5 + 2 * z, 1.6, 0.5);
          snd('car', _c.set(b.x, sy, b.z), 0.5 + 0.5 * Math.min(1, z));
        }
      }
      w.s = s;
      w.t += dt;
      w.fill = clamp(w.fill + dt * (s > 0.3 ? 0.06 + 0.2 * s : -0.2), 0, 1); // below the doors nothing gets in
      let m = T.mass || 1400,
        lift = m * 9.81 * s * (1.3 - 1.06 * w.fill) * dt,
        fw = v.worldDir ? v.worldDir(0, 0, 1) : _d.set(0, 0, 0);
      v.body.applyImpulseAtPoint(
        {
          x: 0,
          y: lift,
          z: 0,
        },
        {
          x: b.x - fw.x * 0.45,
          y: b.y + 0.5,
          z: b.z - fw.z * 0.45,
        },
        true,
      );
      let lv = v.body.linvel(),
        dr = Math.exp(-dt * (0.25 + 1.1 * s)),
        dv = Math.exp(-dt * (1 + 2.5 * s));
      v.body.setLinvel(
        {
          x: lv.x * dr,
          y: lv.y * dv,
          z: lv.z * dr,
        },
        true,
      );
      let av = v.body.angvel(),
        da = Math.exp(-dt * 2.2 * s);
      v.body.setAngvel(
        {
          x: av.x * da,
          y: av.y * da,
          z: av.z * da,
        },
        true,
      );
      if (s > 0.55) {
        v.throttle = 0;
      }
      w.bub -= dt;
      if (w.bub < 0 && w.fill < 1 && s > 0.3 && s < 0.98) {
        w.bub = 0.25 + Math.random() * 0.4;
        foam(b.x + (Math.random() - 0.5) * 1.5, sy, b.z + (Math.random() - 0.5) * 2.5, 2, 0.6);
      }
    }
    /* bodies (ragdolls) float */
    let fl = r => {
      if (!r || r.frozen || !r.parts || !r.parts.pelvis) {
        return;
      }
      let q = r.parts.pelvis.body.translation();
      if (SEA - bedY(q.x, q.z) < 0.4) {
        return;
      }
      for (let k in r.parts) {
        let bd = r.parts[k].body,
          x = bd.translation(),
          sy = surfaceY(x.x, x.z);
        if (x.y > sy) {
          continue;
        }
        let ms = bd.mass(),
          s = Math.min(1, (sy - x.y) / 0.25);
        bd.applyImpulse(
          {
            x: 0,
            y: ms * 9.81 * 1.15 * s * dt,
            z: 0,
          },
          true,
        );
        let lv = bd.linvel(),
          k2 = Math.exp(-dt * 2.5);
        bd.setLinvel(
          {
            x: lv.x * k2,
            y: lv.y * k2,
            z: lv.z * k2,
          },
          true,
        );
      }
    };
    fl(g.player.c && g.player.c.ragdoll);
    for (let q of g.peds.list) {
      if (q.c && q.c.ragdoll) {
        fl(q.c.ragdoll);
      }
    }
  });
  let wakeD = 0;
  HWX.tick.push((g, dt) => {
    G = g;
    if (!landOk) {
      landOk = 1;
      landC.clear();
    }
    let p = g.player;
    if (S.on && p.state !== 'swim') {
      end(p, false);
    }
    /* peds and police keep out of the sea */
    for (let q of g.peds.list) {
      if (!q.alive || q.state === 'down' || q.state === 'dead') {
        continue;
      }
      let x = q.pos;
      if (x.x > 589 && SEA - bedY(x.x, x.z) > 0.35 && x.y < surfaceY(x.x, x.z) + 0.1) {
        x.x = 589;
      }
    }
    if (S.on && p.state === 'swim') {
      let under = S.dep > 0.45,
        b = p.renderPos;
      S.air = under ? Math.max(0, S.air - dt / 32) : Math.min(1, S.air + dt / 2.2);
      if (S.air <= 0 && under) {
        p.damage(9 * dt, null, null, 'drown');
      }
      S.stam = S.sprint ? Math.max(0, S.stam - dt / 14) : Math.min(1, S.stam + dt / 7);
      if (S.lastUnder && !under) {
        S.lastUnder = 0;
        let sy = surfaceY(b.x, b.z);
        ring(b.x, b.z, 0.3, 1.5, 1.2, 0.45);
        spray(b.x, sy, b.z, 5, 1.5, 0.6, 0.18);
        if (S.air < 0.75) {
          snd('gasp', _a.set(b.x, sy + 0.3, b.z), 1);
        }
      } else {
        if (under) {
          S.lastUnder = 1;
        }
      }
      if (under) {
        S.bubT -= dt;
        if (S.bubT < 0) {
          S.bubT = 1.2 + Math.random() * 2.2;
          snd('bubble', _a.copy(b).setY(b.y + TOP + 0.3), 0.8);
        }
      } else if (!S.climb) {
        let sp = Math.hypot(S.vel.x, S.vel.z);
        wakeD += sp * dt;
        S.ringT -= dt;
        let sy = surfaceY(b.x, b.z);
        if (sp > 0.5 && wakeD > (S.sprint ? 0.55 : 0.8)) {
          wakeD = 0;
          let F = _F.set(Math.sin(p.heading), 0, Math.cos(p.heading));
          ring(b.x + F.x * 0.3, b.z + F.z * 0.3, 0.35, 1.3 + sp * 0.4, 1.4, 0.32);
          foam(b.x - F.x * 0.8, sy, b.z - F.z * 0.8, S.sprint ? 3 : 2, 0.6);
        } else if (sp <= 0.5 && S.ringT < 0) {
          S.ringT = 1.3 + Math.random() * 0.6;
          ring(b.x, b.z, 0.35, 1.4, 1.6, 0.28);
        }
      }
    } else if (S.wet > 0 && p.state === 'foot' && !(S.wade > 0.5)) {
      S.wet -= dt;
      if (G.fx && G.fx.smoke && Math.random() < dt * 5 * S.wet) {
        const B = rigOf(p.c), q = [B.lhand, B.rhand, B.pelvis, B.lfore, B.rcalf][Math.floor(Math.random() * 5)];
        if (q) {
          q.getWorldPosition(_a);
          G.fx.smoke.emit(_a, _b.set(p.vel.x * 0.6, -0.3, p.vel.z * 0.6), 0.5, 0.035, 0, C0, C1, 0.2, 9.8);
        }
      }
    } else if (p.state === 'foot' && S.wade > 0.2 && p.grounded && p.realSpeed > 1) {
      wakeD += p.realSpeed * dt;
      if (wakeD > 0.7) {
        wakeD = 0;
        let b = p.renderPos,
          sy = surfaceY(b.x, b.z);
        spray(b.x, sy, b.z, p.realSpeed > 4 ? 5 : 3, 1.4 + p.realSpeed * 0.25, 0.7, 0.16);
        ring(b.x, b.z, 0.25, 1 + S.wade, 1, 0.3);
        snd('stroke', _a.set(b.x, sy, b.z), 0.6);
      }
    }
    /* camera below the surface (diving, or riding a sinking car) */
    let cp = g.cam.cam.position;
    underLook(SEA - bedY(cp.x, cp.z) > 0.3 && cp.y < surfaceY(cp.x, cp.z) - 0.03 && g.state === 'play', cp);
    ringsUpdate(dt);
    hudUpdate(p);
    diveBtnUpdate();
  });
  /* ---------- boot: sea floor beyond the beach, two swim rafts to dive from ---------- */
  HWX.boot.push(g => {
    G = g;
    let Ph = g.physics,
      R = Ph.R,
      w = Ph.world;
    let floor = R.ColliderDesc.cuboid(6e3, 1, 6e3)
      .setTranslation(0, DEEP - 1, 0)
      .setFriction(0.9)
      .setCollisionGroups(membership(GROUPS.STATIC, 65535));
    w.createCollider(floor, Ph.staticBody);
    /* anchored swim raft: plank deck on four floats with a ladder; merged into one mesh */
    let P = [],
      Nn = [],
      Cc = [],
      I = [],
      add = (geo, col, mx) => {
        if (mx[3]) {
          geo.rotateX(mx[3]);
        }
        if (mx[4]) {
          geo.rotateY(mx[4]);
        }
        if (mx[5]) {
          geo.rotateZ(mx[5]);
        }
        geo.translate(mx[0], mx[1], mx[2]);
        let g2 = geo,
          pa = g2.attributes.position,
          na = g2.attributes.normal,
          ix = g2.index,
          o = P.length / 3;
        for (let i = 0; i < pa.count; i++) {
          P.push(pa.getX(i), pa.getY(i), pa.getZ(i));
          Nn.push(na.getX(i), na.getY(i), na.getZ(i));
          Cc.push(col[0], col[1], col[2]);
        }
        if (ix) {
          for (let i = 0; i < ix.count; i++) {
            I.push(o + ix.getX(i));
          }
        } else {
          for (let i = 0; i < pa.count; i++) {
            I.push(o + i);
          }
        }
        geo.dispose();
      };
    let Mx = (x, y, z, rx = 0, ry = 0, rz = 0) => [x, y, z, rx, ry, rz],
      deck = 0.46;
    let wood = [0.62, 0.47, 0.32],
      wood2 = [0.55, 0.41, 0.28],
      white = [0.92, 0.92, 0.9],
      blue = [0.18, 0.42, 0.66],
      steel = [0.72, 0.74, 0.76];
    for (let i = 0; i < 9; i++) {
      let z = -1.6 + 0.18 + i * 0.355;
      add(new THREE.BoxGeometry(3.3, 0.07, 0.32), i % 2 ? wood : wood2, Mx(0, deck, z));
    }
    for (let s of [-1, 1]) {
      add(new THREE.BoxGeometry(3.4, 0.14, 0.12), white, Mx(0, deck - 0.08, s * 1.62));
      add(new THREE.BoxGeometry(0.12, 0.14, 3.3), white, Mx(s * 1.66, deck - 0.08, 0));
    }
    for (let s of [-1, 1]) {
      for (let t of [-1, 1]) {
        add(new THREE.CylinderGeometry(0.36, 0.36, 1.2, 12, 1), blue, Mx(s * 1.05, deck - 0.4, t * 1.05, 0, 0, Math.PI / 2));
      }
    }
    for (let s of [-1, 1]) {
      add(new THREE.BoxGeometry(3, 0.12, 0.1), wood2, Mx(0, deck - 0.2, s * 1.05));
    }
    for (let s of [-1, 1]) {
      add(new THREE.CylinderGeometry(0.025, 0.025, 1.7, 6, 1), steel, Mx(1.78, deck - 0.15, s * 0.24));
      add(new THREE.CylinderGeometry(0.025, 0.025, 0.5, 6, 1), steel, Mx(1.6, deck + 0.65, s * 0.24, 0, 0, Math.PI / 2));
    }
    for (let i = 0; i < 4; i++) {
      add(new THREE.CylinderGeometry(0.018, 0.018, 0.48, 6, 1), steel, Mx(1.78, deck - 0.75 + i * 0.28, 0, Math.PI / 2));
    }
    let geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(P), 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(Nn), 3));
    geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(Cc), 3));
    geo.setIndex(I);
    let mat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.82,
      metalness: 0,
    });
    if (g.world && g.world.setupMaterial) {
      g.world.setupMaterial(mat);
    }
    for (let [x, z, yaw] of [
      [648, -262, 0.3],
      [652, 318, -0.4],
    ]) {
      let m = new THREE.Mesh(geo, mat);
      m.position.set(x, SEA, z);
      m.rotation.y = yaw;
      m.castShadow = !hwLean();
      m.receiveShadow = true;
      g.engine.scene.add(m);
      let cd = R.ColliderDesc.cuboid(1.7, 0.1, 1.7)
        .setTranslation(x, SEA + deck - 0.06, z)
        .setRotation({
          x: 0,
          y: Math.sin(yaw / 2),
          z: 0,
          w: Math.cos(yaw / 2),
        })
        .setCollisionGroups(membership(GROUPS.STATIC, 65535));
      w.createCollider(cd, Ph.staticBody);
      let fb = R.ColliderDesc.cuboid(1.45, 0.35, 1.45)
        .setTranslation(x, SEA + deck - 0.5, z)
        .setRotation({
          x: 0,
          y: Math.sin(yaw / 2),
          z: 0,
          w: Math.cos(yaw / 2),
        })
        .setCollisionGroups(membership(GROUPS.STATIC, 65535));
      w.createCollider(fb, Ph.staticBody);
    }
    S.rafts = [
      [648, -262],
      [652, 318],
    ];
  });
})();
