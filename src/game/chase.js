import { surfaceWest, roadY } from '../world/isle.js';
import * as THREE from 'three';
import { HWX } from '../core/hooks.js';
import { hwLean } from '../core/vendor-hooks.js';
import { Vehicle } from '../entities/vehicles.js';
import { DISTRICT_NAMES } from './game.js';
import { districtOf } from '../world/citygen.js';
import { hwCS } from '../core/camshake.js';
import { GROUPS } from '../world/physics.js';
import { angWrap } from '../core/utils.js';
import { carText } from './crime.js';
import { say } from './prompts.js';

function hwChase(P) {
  'use strict';

  /* ===== round-15 chase: speed feel, tyre/scrape/dirt fx, crumple + debris + crash cam, fire fuse, stunt bonuses, smarter police (PIT, box-in, roadblocks + spikes, SKYLARK helicopter, scanner chatter, shrinking search zone). Bundle scope: L=Vector3, gi=Mesh, Bn=Group, xa=Box, Ca=Cylinder, so=Lathe, lo=Sphere, co=Plane, Sa=Circle, sa=LineSegments, Yi=LineBasicMat, So=StdMat, ii=BasicMat, bo=ShaderMat, Hr=BufferGeo, Dr=BufferAttr, Hi=InstancedMesh, zn=Object3D, R=Matrix4, Ht=Quat, z=Color ===== */
  if (HWX.chase) {
    return;
  }
  const g = P.g,
    V3 = THREE.Vector3,
    PI = Math.PI,
    rnd = Math.random,
    hyp = Math.hypot,
    cl = (x, a, b) => (x < a ? a : x > b ? b : x),
    now = () => C.t;
  const C = (HWX.chase = {
    P,
    copGrip: 0.68,
    t: 0,
    ms: 0,
    msMax: 0,
    acc: 0,
    last: 0,
    subMs: 0,
    err: 0,
    errMsg: ``,
    st: {
      nm: 0,
      drift: 0,
      air: 0,
      cash: 0,
      pit: 0,
      pitTry: 0,
      box: 0,
      rb: 0,
      spk: 0,
      heli: 0,
      cc: 0,
      dent: 0,
      deb: 0,
      scrape: 0,
      fuse: 0,
      radio: 0,
    },
    on: 1,
  });
  const lean = () => !!(g.engine && g.engine.q && g.engine.q.hwPh) || hwLean();
  const bad = x => {
    C.err++;
    if (!C.errMsg) {
      C.errMsg = String((x && x.stack) || x).slice(0, 300);
    }
  };
  const T0 = new V3(),
    T1 = new V3(),
    T2 = new V3(),
    T3 = new V3(),
    UP = new V3(0, 1, 0);
  const pcar = () => {
    let p = g.player;
    return p && p.state === 'car' && p.vehicle && !p.vehicle.stowed ? p.vehicle : null;
  };
  const fwdXZ = (v, o) => {
    let f = v.forward();
    f.y = 0;
    let l = Math.hypot(f.x, f.z) || 1;
    return o.set(f.x / l, 0, f.z / l);
  };
  HWX.boot.push(boot);
  C.surface = surface; // entities/carphysics.js: grip on grass and sand
  C.dbg = () => ({
    SK,
    DB,
    HL,
    RB,
    dents,
    S,
    CC,
    H,
    placeRB,
    clearRB,
    zoneR,
    pitHit,
    heliOn,
    heliTick,
    spikeMesh,
    layStrip,
    dent,
    crash,
  });
  /* ---------------- roads + surfaces ---------------- */
  function roadAt(x, z, pad = 0) {
    let R = g.city && g.city.roads;
    if (!R) {
      return null;
    }
    let best = null,
      bd = 1e9;
    for (let r of R) {
      let d, a;
      if (r.axis === 'z') {
        d = Math.abs(x - r.pos);
        a = z;
      } else {
        d = Math.abs(z - r.pos);
        a = x;
      }
      if (a < r.a0 - 2 || a > r.a1 + 2) {
        continue;
      }
      if (d < r.half + pad && d < bd) {
        bd = d;
        best = r;
      }
    }
    return best;
  }
  function nearRoad(x, z) {
    let R = g.city && g.city.roads,
      best = null,
      bd = 1e9;
    if (!R) {
      return null;
    }
    for (let r of R) {
      let d = r.axis === 'z' ? Math.abs(x - r.pos) + Math.max(0, r.a0 - z, z - r.a1) : Math.abs(z - r.pos) + Math.max(0, r.a0 - x, x - r.a1);
      if (d < bd) {
        bd = d;
        best = r;
      }
    }
    return best;
  }
  const surfC = new Map();
  function surface(x, z) {
    let k = (Math.round(x / 3) + 4096) * 8192 + Math.round(z / 3) + 4096,
      s = surfC.get(k);
    if (s) {
      return s;
    }
    if (x > 432 && x < 592) {
      s = 'sand';
    } else if (roadAt(x, z, x < -801 ? 0.3 : 4.2)) {
      s = 'road';
    } else if (x < -805) {
      s = surfaceWest(x, z);
    } else {
      s = 'hard';
      for (let b of g.city.blocks) {
        if (x > b.x0 && x < b.x1 && z > b.z0 && z < b.z1) {
          if (b.district === 'park') {
            s = 'grass';
          }
          break;
        }
      }
    }
    if (surfC.size > 12e3) {
      surfC.clear();
    }
    surfC.set(k, s);
    return s;
  }
  /* ---------------- sounds: made in src/audio, asked for by name ---------------- */
  const CUE = { pop: 'tyrepop', thud: 'land' };
  const sfx = (kind, pos, vol = 1) => { if (g.audio) g.audio.play(CUE[kind] || kind, { pos, vol }); };
  /* ---------------- HUD: popups, live meter, status, scanner, fire warning ---------------- */
  let H = null;
  function hud() {
    if (H) {
      return H;
    }
    let root = document.getElementById('hud') || document.body,
      st = document.createElement('style');
    st.textContent = `.hwc-pop{position:absolute;right:max(7vw,calc(env(safe-area-inset-right) + 18px));top:34%;text-align:right;pointer-events:none;opacity:0;transform:translateY(12px) skewX(-8deg);transition:opacity .25s,transform .35s cubic-bezier(.2,1.4,.4,1)}
.hwc-pop b{display:block;font:italic 400 34px/1 Anton,Impact,sans-serif;letter-spacing:.03em;background:linear-gradient(180deg,#fff2c4 0%,#ffd84a 38%,#ff7a3d 72%,#e8336b 100%);-webkit-background-clip:text;background-clip:text;color:transparent;filter:drop-shadow(0 2px 0 #3a0d24) drop-shadow(0 0 10px rgba(255,110,60,.45))}
.hwc-pop i{display:inline-block;margin-top:3px;font:800 14px Inter,sans-serif;font-style:normal;letter-spacing:.12em;color:#7fdc8a;text-shadow:0 1px 3px #000;padding:2px 8px;border-radius:3px;background:rgba(10,20,30,.55);border-left:3px solid #ff7a3d}
.hwc-pop.on{opacity:1;transform:translateY(0) skewX(-8deg)}
.hwc-meter{position:absolute;right:max(7vw,calc(env(safe-area-inset-right) + 18px));top:calc(34% - 44px);font:italic 400 22px Anton,Impact,sans-serif;letter-spacing:.06em;color:#fff;text-shadow:0 2px 4px #000,0 0 12px rgba(255,122,61,.7);opacity:0;transition:opacity .2s;transform:skewX(-8deg)}
.hwc-meter small{font:800 12px Inter,sans-serif;letter-spacing:.16em;color:#ffd84a;margin-left:6px}
.hwc-sc{position:absolute;left:50%;top:calc(max(22px,env(safe-area-inset-top)) + 66px);transform:translateX(-50%);max-width:min(560px,86vw);display:flex;gap:9px;align-items:center;background:rgba(6,14,26,.72);border:1px solid rgba(120,200,255,.25);border-radius:3px;padding:6px 12px 6px 8px;font:600 13px/1.35 Inter,sans-serif;color:#dff3ff;text-shadow:0 1px 2px #000;opacity:0;transition:opacity .3s}
.hwc-sc em{font:800 10px Inter,sans-serif;font-style:normal;letter-spacing:.2em;color:#06101c;background:#58c8ff;padding:3px 6px;border-radius:2px;white-space:nowrap}
.hwc-sc.hot em{background:#ff5a5a;color:#fff}
.hwc-fire{position:absolute;left:50%;top:24%;transform:translateX(-50%);text-align:center;opacity:0;transition:opacity .2s;pointer-events:none}
.hwc-fire b{display:block;font:400 clamp(30px,5vw,52px)/1 Anton,Impact,sans-serif;letter-spacing:.05em;color:#ff6a2a;-webkit-text-stroke:1.5px #2a0600;text-shadow:0 0 18px rgba(255,90,20,.8)}
.hwc-fire small{font:800 14px Inter,sans-serif;letter-spacing:.18em;text-shadow:0 1px 3px #000}
.touch .hwc-sc{top:calc(max(8px,env(safe-area-inset-top)) + 96px)}.touch .hwc-pop{top:28%}.touch .hwc-meter{top:calc(28% - 40px)}
@media (max-width:600px){.hwc-pop b{font-size:26px}.hwc-sc{font-size:12px}}`;
    if (document.head) {
      document.head.appendChild(st);
    } else {
      root.appendChild(st);
    }
    let mk = (c, h) => {
      let d = document.createElement('div');
      d.className = c;
      if (h) {
        d.innerHTML = h;
      }
      root.appendChild(d);
      return d;
    };
    H = {
      pops: [0, 1, 2].map(() => mk('hwc-pop', '<b></b><i></i>')),
      pi: 0,
      meter: mk('hwc-meter'),
      sc: mk('hwc-sc', '<em>SPD</em><span></span>'),
      fire: mk('hwc-fire', '<b>ENGINE FIRE</b><small></small>'),
      q: [],
      scT: 0,
      scGap: 0,
      mk: ``,
      fk: ``,
    };
    H.scS = H.sc.querySelector('span');
    H.fireS = H.fire.querySelector('small');
    return H;
  }
  function popup(a, b) {
    let h = hud(),
      d = h.pops[h.pi++ % h.pops.length];
    for (let o of h.pops) {
      if (o !== d && o.classList.contains('on')) {
        o.style.top = `calc(34% + ${(o.hwN = (o.hwN || 0) + 1) * 58}px)`;
      }
    }
    d.querySelector('b').textContent = a;
    d.querySelector('i').textContent = b;
    d.style.top = ``;
    d.hwN = 0;
    d.classList.remove('on');
    void d.offsetWidth;
    d.classList.add('on');
    g.hud.later.set('pop' + h.pops.indexOf(d), 2.2, () => {
      d.classList.remove('on');
      d.hwN = 0;
    });
  }
  function meter(txt) {
    let h = hud();
    if (txt !== h.mk) {
      h.mk = txt;
      if (txt) {
        h.meter.innerHTML = txt;
        h.meter.style.opacity = 1;
      } else {
        h.meter.style.opacity = 0;
      }
    }
  }
  /* scanner chatter */
  const CALL = ['Coastline 3', 'Coastline 7', 'Palm 12', 'Marina 4', 'Sol 21', 'Harbor 9', 'Sol 5'];
  function radio(msg, hot = 0, pri = 1) {
    let h = hud();
    if (h.q.length > 2) {
      if (pri < 1) {
        return;
      }
      h.q.shift();
    }
    h.q.push({
      msg,
      hot,
    });
    C.st.radio++;
  }
  function radioTick(dt) {
    let h = H;
    if (!h) {
      return;
    }
    h.scT -= dt;
    h.scGap -= dt;
    if (h.scT <= 0 && h.sc.style.opacity != 0) {
      h.sc.style.opacity = 0;
    }
    if (h.q.length && h.scGap <= 0) {
      let m = h.q.shift();
      h.scS.textContent = m.msg;
      h.sc.classList.toggle('hot', !!m.hot);
      h.sc.style.opacity = 1;
      h.scT = 3.8;
      h.scGap = 2.7;
      sfx('radio', null, 0.9);
      if (g.audio && g.audio.ctx) {
        g.audio.hwDuck2 = g.audio.ctx.currentTime + 3.6;
      }
    }
  }
  function desc(v) {
    return v ? carText(v).txt : 'suspect on foot';
  }
  function dirOf(vx, vz) {
    return Math.abs(vx) > Math.abs(vz) ? (vx > 0 ? 'east' : 'west') : vz < 0 ? 'north' : 'south';
  }
  function where() {
    let p = P.lastKnown,
      v = P.search.dir,
      R = (g.city && g.city.roads) || [],
      best = null,
      bs = -1;
    for (let r of R) {
      let d = r.axis === 'z' ? Math.abs(p.x - r.pos) : Math.abs(p.z - r.pos),
        a = r.axis === 'z' ? p.z : p.x;
      if (d > r.half + 3 || a < r.a0 - 3 || a > r.a1 + 3) {
        continue;
      }
      let s = Math.abs(r.axis === 'z' ? v.z : v.x) + 0.1;
      if (s > bs) {
        bs = s;
        best = r;
      }
    }
    if (!best) {
      let r = nearRoad(p.x, p.z),
        d = r ? (r.axis === 'z' ? Math.abs(p.x - r.pos) : Math.abs(p.z - r.pos)) : 1e9;
      best = d < 30 ? r : null;
    }
    return best ? best.name : p.x < -801 ? 'the airfield' : p.x > 430 ? 'the beach' : DISTRICT_NAMES[districtOf(p.x, p.z)] || 'the city';
  }
  /* ---------------- particles: streaks, debris ---------------- */
  let SK = null,
    DB = null;
  function streaks() {
    if (SK) {
      return SK;
    }
    let n = lean() ? 30 : 64,
      pos = new Float32Array(n * 6),
      geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
    let mat = new THREE.LineBasicMaterial({
        color: new THREE.Color(1, 0.97, 0.9),
        transparent: true,
        opacity: 0,
        blending: 2,
        depthWrite: false,
        toneMapped: false,
      }),
      m = new THREE.LineSegments(geo, mat);
    m.frustumCulled = false;
    m.renderOrder = 11;
    m.visible = false;
    g.engine.scene.add(m);
    SK = {
      m,
      pos,
      n,
      p: new Float32Array(n * 3),
      a: 0,
    };
    for (let i = 0; i < n; i++) {
      skSpawn(i, true);
    }
    return SK;
  }
  function skSpawn(i, any) {
    let p = SK.p,
      a = rnd() * PI * 2,
      r = 2.4 + rnd() * 5.5;
    p[i * 3] = Math.cos(a) * r;
    p[i * 3 + 1] = Math.max(-0.9, Math.sin(a) * r * 0.6 + 0.8);
    p[i * 3 + 2] = -(any ? 2 + rnd() * 40 : 26 + rnd() * 18);
  }
  function debris() {
    if (DB) {
      return DB;
    }
    let n = lean() ? 20 : 44,
      geo = new THREE.BoxGeometry(0.26, 0.035, 0.17),
      mat = new THREE.MeshStandardMaterial({
        color: 16777215,
        roughness: 0.55,
        metalness: 0.35,
      });
    if (g.world.setupMaterial) {
      g.world.setupMaterial(mat);
    }
    let m = new THREE.InstancedMesh(geo, mat, n);
    m.frustumCulled = false;
    m.castShadow = false;
    m.count = n;
    let o = new THREE.Object3D();
    o.scale.setScalar(0);
    o.updateMatrix();
    for (let i = 0; i < n; i++) {
      m.setMatrixAt(i, o.matrix);
      m.setColorAt(i, new THREE.Color(0.2, 0.2, 0.2));
    }
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    g.engine.scene.add(m);
    DB = {
      m,
      n,
      i: 0,
      o,
      live: 0,
      P: Array.from(
        {
          length: n,
        },
        () => ({
          p: new V3(),
          v: new V3(),
          q: new THREE.Quaternion(),
          ax: new V3(1, 0, 0),
          w: 0,
          life: 0,
          f: 0,
          s: 1,
        }),
      ),
    };
    return DB;
  }
  function spawnDebris(v, at, dir, k) {
    let D = debris(),
      cnt = Math.min(lean() ? 5 : 10, Math.round(k)),
      c = v.model && v.model.paint ? v.model.paint.color : null,
      vel = v.velocity();
    for (let j = 0; j < cnt; j++) {
      let i = (D.i = (D.i + 1) % D.n),
        q = D.P[i];
      q.p.copy(at).add(T0.set(rnd() - 0.5, rnd() * 0.5, rnd() - 0.5));
      q.v
        .copy(vel)
        .multiplyScalar(0.55)
        .addScaledVector(dir, -(2 + rnd() * 4))
        .add(T0.set((rnd() - 0.5) * 5, 2.5 + rnd() * 4.5, (rnd() - 0.5) * 5));
      q.ax.set(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).normalize();
      q.w = (rnd() - 0.5) * 24;
      q.q.setFromAxisAngle(q.ax, rnd() * 6);
      q.life = 3.5 + rnd() * 2.5;
      q.f = v.group.position.y + 0.03;
      q.s = 0.6 + rnd() * 0.9;
      D.m.setColorAt(i, j % 3 === 2 || !c ? T1.set(0.05, 0.05, 0.055) : j % 3 === 1 ? T1.set(0.55, 0.55, 0.57) : c);
    }
    if (D.m.instanceColor) {
      D.m.instanceColor.needsUpdate = true;
    }
    C.st.deb += cnt;
  }
  const QQ = new THREE.Quaternion();
  function debrisTick(dt) {
    if (!DB) {
      return;
    }
    let D = DB,
      o = D.o,
      live = 0,
      ch = 0;
    for (let i = 0; i < D.n; i++) {
      let q = D.P[i];
      if (q.life <= 0) {
        if (q.s > 0) {
          q.s = 0;
          o.scale.setScalar(0);
          o.position.set(0, -99, 0);
          o.updateMatrix();
          D.m.setMatrixAt(i, o.matrix);
          ch = 1;
        }
        continue;
      }
      live++;
      ch = 1;
      q.life -= dt;
      q.v.y -= 9.8 * dt;
      q.p.addScaledVector(q.v, dt);
      if (q.p.y < q.f) {
        q.p.y = q.f;
        q.v.y = Math.abs(q.v.y) > 1.2 ? -q.v.y * 0.32 : 0;
        q.v.x *= 0.6;
        q.v.z *= 0.6;
        q.w *= 0.55;
      }
      q.q.multiply(QQ.setFromAxisAngle(q.ax, q.w * dt));
      o.position.copy(q.p);
      o.quaternion.copy(q.q);
      o.scale.setScalar(q.s * Math.min(1, q.life * 1.5));
      o.updateMatrix();
      D.m.setMatrixAt(i, o.matrix);
    }
    if (ch) {
      D.m.instanceMatrix.needsUpdate = true;
    }
    D.live = live;
  }
  function glass(at, n) {
    let F = g.fx;
    if (!F || !F.add) {
      return;
    }
    for (let i = 0; i < n; i++) {
      F.add.emit(
        at,
        T0.set((rnd() - 0.5) * 7, 1.5 + rnd() * 4, (rnd() - 0.5) * 7),
        0.5 + rnd() * 0.7,
        0.035 + rnd() * 0.03,
        0,
        [2.4, 2.8, 3.2, 1],
        [0.3, 0.4, 0.5, 0],
        0.6,
        9.8,
      );
    }
  }
  function sparksDir(at, vel, n, k = 1) {
    let F = g.fx;
    if (!F || !F.add) {
      return;
    }
    for (let i = 0; i < n; i++) {
      F.add.emit(
        at,
        T0.copy(vel)
          .multiplyScalar(0.35 + rnd() * 0.3)
          .add(T1.set((rnd() - 0.5) * 3 * k, 0.6 + rnd() * 2.6, (rnd() - 0.5) * 3 * k)),
        0.18 + rnd() * 0.32,
        0.04 + rnd() * 0.03,
        0,
        [7, 4.2, 1.4, 1],
        [3, 0.9, 0.15, 0],
        0.9,
        9.8,
      );
    }
  }
  /* ---------------- crumple ---------------- */
  const dents = [];
  function dent(v, at, dir, depth) {
    let m = v.model;
    if (!m || !m.body || !m.body.geometry || m.hero) {
      return;
    }
    let gm = m.body.geometry,
      d = v.hwDent;
    if (!d) {
      let lim = lean() ? 2 : 4;
      while (dents.length >= lim) {
        let o = dents.find(x => x !== pcar()) || dents[0];
        undent(o);
      }
      let geo = gm.clone();
      d = v.hwDent = {
        orig: gm,
        geo,
        meshes: [],
        sum: 0,
      };
      v.group.traverse(o => {
        if (o.isMesh && o.geometry === gm) {
          o.geometry = geo;
          d.meshes.push(o);
        }
      });
      dents.push(v);
    }
    let pa = d.geo.attributes.position,
      arr = pa.array,
      lp = v.group.worldToLocal(T2.copy(at)),
      ld = T3.copy(dir).applyQuaternion(QQ.copy(v.group.quaternion).invert()),
      R = 0.95,
      R2 = R * R,
      n = pa.count,
      dd = Math.min(depth, 0.24 - d.sum * 0.5);
    if (dd < 0.01) {
      return;
    }
    ld.y *= 0.3;
    ld.normalize();
    for (let i = 0; i < n; i++) {
      let x = arr[i * 3] - lp.x,
        y = arr[i * 3 + 1] - lp.y,
        zz = arr[i * 3 + 2] - lp.z,
        q = x * x + y * y * 1.6 + zz * zz;
      if (q > R2) {
        continue;
      }
      let w = 1 - Math.sqrt(q) / R;
      w *= w * dd;
      arr[i * 3] += ld.x * w;
      arr[i * 3 + 1] += ld.y * w - w * 0.15;
      arr[i * 3 + 2] += ld.z * w;
    }
    pa.needsUpdate = true;
    d.sum += dd;
    C.st.dent++;
  }
  // under the tracks of a tank: every panel buckles (the same way for points that lie together, so nothing tears open)
  C.crumple = (v) => {
    v.group.updateMatrixWorld(true); dent(v, v.group.localToWorld(T1.set(0, v.T.H * 0.8, 0)), v.forward().clone(), 0.2); const d = v.hwDent; if (!d) return;
    const P = d.geo.attributes.position, a = P.array, H = v.T.H, s = Math.sin, q = (Math.abs(v.group.position.x * 7) % 6) + 0.1;
    for (let i = 0; i < a.length; i += 3) { const x = a[i], y = a[i + 1], z = a[i + 2], k = 0.35 + 0.65 * Math.min(1, Math.max(0, y / H)); a[i] = x + k * (0.13 * s(z * 4.3 + y * 2.1 + q) * s(y * 5.2 - z * 1.7 + 1) + 0.06 * s(z * 11 + x * 7 + q)); a[i + 1] = y + k * (0.3 * s(x * 4.1 + q) * s(z * 3.3 + x * 1.9 + 2) + 0.14 * s(z * 9.1 - x * 6.3 + q * 2)) - (Math.abs(x) < v.T.W * 0.36 ? 0.16 * H * Math.max(0, y / H - 0.55) : 0); a[i + 2] = z + k * (0.12 * s(x * 3.7 + y * 4.4 + q) + 0.05 * s(x * 10 + z * 6)); }
    P.needsUpdate = true; d.geo.computeVertexNormals(); d.sum = 1;
  };
  function undent(v) {
    let d = v && v.hwDent;
    if (!d) {
      return;
    }
    for (let o of d.meshes) {
      if (o.geometry === d.geo) {
        o.geometry = d.orig;
      }
    }
    d.geo.dispose();
    v.hwDent = null;
    let i = dents.indexOf(v);
    if (i >= 0) {
      dents.splice(i, 1);
    }
  }
  /* ---------------- crash moments ---------------- */
  const CC = {
    t: 0,
    cd: 0,
    pos: new V3(),
    look: new V3(),
    sm: 1,
    v: null,
  };
  function crash(e, dv, o, D) {
    if (D || !e || e.stowed) {
      return;
    }
    let cam = g.engine.camera.position,
      d2 = e.group.position.distanceToSquared(cam);
    if (d2 > 14400) {
      return;
    }
    let me = pcar(),
      mine = e === me || (o && o === me);
    let vv = e.body.linvel(),
      q = e.lastVel || vv,
      dir = T2.set(q.x - vv.x, 0, q.z - vv.z),
      at = new V3();
    if (dir.lengthSq() < 0.5) {
      dir.copy(e.forward()).negate();
    }
    dir.normalize();
    {
      let f = e.forward(),
        T = e.T,
        a = Math.abs(dir.x * f.x + dir.z * f.z),
        s = Math.sqrt(Math.max(0, 1 - a * a)),
        k = Math.min(T.L / 2 / Math.max(a, 0.01), T.W / 2 / Math.max(s, 0.01));
      at.copy(e.group.position).addScaledVector(dir, k * 0.92);
      at.y += T.clear + 0.45;
    }
    let dirC = dir.clone();
    if (dv > 7) {
      dent(e, at, T1.copy(dirC).negate(), cl((dv - 6) * 0.022, 0, 0.2));
      spawnDebris(e, at, dirC, (dv - 6) * 0.7);
    }
    if (dv > 9.5) {
      glass(T1.copy(at).add(T0.set(0, 0.5, 0)), lean() ? 8 : 16);
      if (dv > 11) {
        sfx('glass', at, cl((dv - 9) / 12, 0.3, 1));
      }
      sfx('crunch', at, cl((dv - 8) / 14, 0.25, 1));
    }
    if (mine) {
      if (dv > 4 && S.dr.on) {
        S.dr.on = 0;
        if (S.dr.t > 0.8) {
          popup('SPUN OUT', 'DRIFT LOST');
        }
        meter(``);
      }
      if (dv > 4) {
        S.chain = 0;
      }
      if (dv > 14.5 && hwCS() > 1 && CC.cd <= 0 && CC.t <= 0 && g.slowmo === 1 && g.deathT === undefined && me && !me.dead) {
        crashCam(me, dirC);
      }
    }
  }
  function crashCam(v, dir) {
    let cam = g.cam,
      c = g.engine.camera.position,
      p = v.group.position,
      f = fwdXZ(v, T0),
      side = T1.set(-f.z, 0, f.x);
    if (side.dot(dir) > 0) {
      side.negate();
    }
    let want = T2.copy(p).addScaledVector(side, 5.2).addScaledVector(f, 2.5);
    want.y = p.y + 1.5;
    let ry = g.physics.ray(p.x, p.y + 1.2, p.z, want.x - p.x, want.y - p.y - 1.2, want.z - p.z, 1, GROUPS.STATIC, undefined, v.body);
    if (ry && ry.toi < 0.9) {
      CC.pos.copy(c);
    } else {
      CC.pos.copy(want);
    }
    CC.t = 1.15;
    CC.real = 0;
    CC.cd = 9;
    CC.v = v;
    CC.sm = 1;
    C.st.cc++;
    cam.shake(0.6);
  }
  function ccTick(dtReal) {
    if (CC.cd > 0) {
      CC.cd -= dtReal;
    }
    if (CC.t <= 0) {
      return;
    }
    CC.real += dtReal;
    let k = CC.real,
      s = k < 0.12 ? 1 - (k / 0.12) * 0.72 : k < 0.75 ? 0.28 : Math.min(1, 0.28 + ((k - 0.75) / 0.4) * 0.72);
    if (g.slowmo !== CC.sm || g.deathT !== undefined || !pcar()) {
      if (g.slowmo === CC.sm && g.slowmo !== 1) {
        g.slowmo = 1;
      }
      CC.t = 0;
      CC.sm = 1;
      return;
    }
    g.slowmo = CC.sm = s;
    if (k >= 1.15) {
      CC.t = 0;
      g.slowmo = 1;
      CC.sm = 1;
      g.cam.carInit = false;
    }
  }
  function ccCam(cc, dt, pl) {
    if (CC.t <= 0 || pl.state !== 'car' || !pl.vehicle) {
      return false;
    }
    let v = pl.vehicle,
      p = v.group.position,
      cam = cc.cam;
    cam.position.lerp(CC.pos, 0.25);
    CC.look.lerp(T0.copy(p).add(T1.set(0, 0.6, 0)), CC.real < 0.05 ? 1 : 0.4);
    cam.lookAt(CC.look);
    cc.fovTarget = cc.baseFov - 6;
    return true;
  }
  /* ---------------- stunt score ---------------- */
  const S = {
    chain: 0,
    chainT: 0,
    win: [],
    dr: {
      on: 0,
      t: 0,
      sc: 0,
      off: 0,
    },
    air: {
      t: 0,
      y0: 0,
      ym: 0,
    },
    nm: new Map(),
    nmCd: new WeakMap(),
    fov: 0,
  };
  function award(label, base, extra) {
    let t = now();
    S.chain = t - S.chainT < 5 ? Math.min(5, S.chain + 1) : 1;
    S.chainT = t;
    let hot = P.wanted > 0,
      mult = S.chain + (hot ? 1 : 0);
    S.win = S.win.filter(x => t - x.t < 60);
    let got = S.win.reduce((a, x) => a + x.c, 0),
      cash = Math.max(0, Math.min(Math.round(base * mult), 600 - got));
    S.win.push({
      t,
      c: cash,
    });
    if (cash > 0) {
      g.player.money += cash;
      C.st.cash += cash;
    }
    popup(label, (cash > 0 ? '+$' + cash : 'MAXED') + (mult > 1 ? '  ×' + mult : ``) + (hot ? '  HOT' : ``) + (extra ? '  ' + extra : ``));
    sfx('chime', null, 0.8);
    S.fov = Math.min(6, S.fov + 3);
  }
  function stunts(v, dt) {
    let lv = v.body.linvel(),
      sp = Math.hypot(lv.x, lv.z),
      f = fwdXZ(v, T0);
    /* drift */
    let fs = lv.x * f.x + lv.z * f.z,
      lat = lv.x * f.z - lv.z * f.x,
      beta = Math.atan2(Math.abs(lat), Math.max(fs, 0.01)),
      D = S.dr;
    if (v.grounded && fs > 8.5 && beta > 0.3 && beta < 1.9) {
      if (!D.on) {
        D.on = 1;
        D.t = 0;
        D.sc = 0;
      }
      D.t += dt;
      D.sc += sp * beta * dt;
      D.off = 0;
      if (D.t > 0.6) {
        meter(`DRIFT ${D.t.toFixed(1)}s<small>×${Math.max(1, S.chain) + (P.wanted > 0 ? 1 : 0)}</small>`);
      }
    } else if (D.on) {
      D.off += dt;
      if (beta > 2.2 && sp > 4) {
        D.on = 0;
        meter(``);
        if (D.t > 1) {
          popup('SPUN OUT', 'DRIFT LOST');
        }
      } else if (D.off > 0.35 || fs < 5) {
        D.on = 0;
        meter(``);
        if (D.t >= 1.1) {
          C.st.drift++;
          award(`DRIFT ${D.t.toFixed(1)}s`, Math.min(160, 8 + D.t * 12 + D.sc * 0.45));
        }
      }
    }
    /* air */
    let A = S.air,
      y = v.group.position.y;
    if (!v.grounded && !v.dead) {
      if (A.t === 0) {
        A.y0 = y;
        A.ym = y;
      }
      A.t += dt;
      A.ym = Math.max(A.ym, y);
      if (A.t > 0.55 && !D.on) {
        meter(`AIR ${A.t.toFixed(1)}s<small>${Math.max(0, A.ym - A.y0).toFixed(1)} M</small>`);
      }
    } else if (A.t > 0) {
      let t = A.t,
        h = Math.max(0, A.ym - Math.min(A.y0, y));
      A.t = 0;
      if (!D.on) {
        meter(``);
      }
      if (t > 0.75) {
        let up = v.worldDir(0, 1, 0).y;
        if (up > 0.6) {
          C.st.air++;
          award(`AIRTIME ${t.toFixed(1)}s`, Math.min(220, 10 + t * 45 + h * 5), h > 1.5 ? h.toFixed(0) + ' M' : ``);
        } else {
          popup('BAD LANDING', 'NO BONUS');
        }
        g.cam.shake(Math.min(0.5, t * 0.25));
        sfx('thud', null, Math.min(1, t * 0.6));
      }
    }
    /* near miss */
    if (sp > 14) {
      let p = v.group.position,
        rt = T1.set(-f.z, 0, f.x),
        W1 = v.T.W / 2,
        L1 = v.T.L / 2;
      for (let o of g.vehicles.list) {
        if (o === v || o.stowed || o.dead) {
          continue;
        }
        let op = o.group.position,
          dx = op.x - p.x,
          dz = op.z - p.z;
        if (dx * dx + dz * dz > 110) {
          continue;
        }
        let lon = dx * f.x + dz * f.z,
          la = dx * rt.x + dz * rt.z,
          of = o.forward(),
          par = Math.abs(of.x * f.x + of.z * f.z),
          hw = (o.T.W / 2) * par + (o.T.L / 2) * (1 - par),
          gap = Math.abs(la) - W1 - hw,
          ov = Math.abs(lon) < L1 + (o.T.L / 2) * par + (o.T.W / 2) * (1 - par),
          ovl = o.velocity(),
          rel = Math.hypot(lv.x - ovl.x, lv.z - ovl.z),
          m = S.nm.get(o);
        if (ov && gap > -0.05 && gap < 1.25 && rel > 8.5) {
          if (m) {
            m.g = Math.min(m.g, gap);
          } else {
            S.nm.set(o, {
              g: gap,
              t: now(),
              rel,
              head: ovl.x * f.x + ovl.z * f.z < -3,
            });
          }
        } else if (m && !ov) {
          S.nm.delete(o);
          let hit = v.lastImpact && v.lastImpact.w === o && performance.now() - v.lastImpact.t < 900;
          if (!hit && now() - (S.nmCd.get(o) || -99) > 6) {
            S.nmCd.set(o, now());
            C.st.nm++;
            award(m.head ? 'HEAD-ON DODGE' : o.isPolice ? 'COP DODGE' : 'NEAR MISS', (m.head ? 30 : 18) + (1.25 - m.g) * 14);
          }
        }
      }
    }
    for (let [o, m] of S.nm) {
      if (now() - m.t > 3 || o.stowed) {
        S.nm.delete(o);
      }
    }
  }
  /* ---------------- per-car fx: scrape, dirt, brakes, flats, fire ---------------- */
  let scrapeI = 0,
    dirtI = 0;
  function carFx(v, dt, mine) {
    let lv = v.body.linvel(),
      sp = Math.hypot(lv.x, lv.z),
      T = v.T,
      p = v.group.position,
      F = g.fx;
    /* wall / car scrape */
    if (v.contactT > 0) {
      v.hwScr = 0.15;
    }
    v.hwScr = (v.hwScr || 0) - dt;
    if (v.hwScr > 0 && sp > 4 && !v.kinematic) {
      // Sparks fly where the metal really touches: the place comes from the physics. (Rays used to look for something up to 0.45 m beside the car.)
      let best = null, W = g.physics.world;
      for (let c of v.belt ? [v.collider, v.collider2, v.belt] : [v.collider, v.collider2]) {
        W.contactPairsWith(c, o => {
          if (best || !((o.collisionGroups() >>> 16) & (GROUPS.STATIC | GROUPS.CAR | GROUPS.BUMPER))) return;
          W.contactPair(c, o, m => {
            if (!best && m.numSolverContacts() > 0 && Math.abs(m.normal().y) < 0.75) best = m.solverContactPoint(0);
          });
        });
      }
      if (best) {
        let at = T2.set(best.x, best.y, best.z);
        sparksDir(at, T3.set(-lv.x, 0, -lv.z), mine ? (lean() ? 3 : 5) : 2);
        if (mine) {
          scrapeI = Math.max(scrapeI, cl(sp / 18, 0.35, 1));
          C.st.scrape += dt;
        }
      }
    }
    if (!mine || !F) {
      return;
    }
    /* dirt + sand + grass spray from the driven wheels */
    let sf = surface(p.x, p.z);
    if ((sf === 'sand' || sf === 'grass') && v.grounded && sp > 3.5) {
      let f = fwdXZ(v, T0),
        n = lean() ? 1 : 2,
        col = sf === 'sand' ? [0.82, 0.72, 0.52, 0.75] : [0.34, 0.4, 0.18, 0.85],
        c1 = sf === 'sand' ? [0.85, 0.78, 0.62, 0] : [0.3, 0.32, 0.16, 0];
      for (let w of v.wheelDefs || []) {
        if (w.front && v.T.drive === 'rwd') {
          continue;
        }
        let at = v.group.localToWorld(T2.set(w.x, 0.05, w.z - 0.2));
        for (let k = 0; k < n; k++) {
          F.smoke.emit(
            at,
            T3.set(
              -f.x * sp * (0.15 + rnd() * 0.2) + (rnd() - 0.5) * 1.6,
              1.2 + rnd() * 2.6 + (v.slip || 0) * 2,
              -f.z * sp * (0.15 + rnd() * 0.2) + (rnd() - 0.5) * 1.6,
            ),
            0.55 + rnd() * 0.5,
            0.12 + rnd() * 0.1,
            0.5,
            col,
            c1,
            1.4,
            7.5,
          );
        }
      }
      if (sf === 'sand' && rnd() < dt * 8) {
        F.smoke.emit(
          T2.copy(p).addScaledVector(f, -T.L * 0.5),
          T3.set(-f.x * 2, 1, -f.z * 2),
          2 + rnd(),
          0.6,
          3,
          [0.85, 0.78, 0.62, 0.25],
          [0.85, 0.8, 0.66, 0],
          1,
          -0.05,
        );
      }
      dirtI = cl(sp / 22, 0, 1);
    } else {
      dirtI = 0;
    }
    /* hard braking at speed: light smoke at the fronts */
    if (v.brakeLevel > 0.8 && sp > 13 && v.grounded && rnd() < dt * 14) {
      for (let w of v.wheelDefs || []) {
        if (w.front) {
          F.smoke.emit(
            v.group.localToWorld(T2.set(w.x, 0.12, w.z)),
            T3.set((rnd() - 0.5) * 0.6, 0.5 + rnd() * 0.5, (rnd() - 0.5) * 0.6),
            1.2 + rnd(),
            0.35,
            2.2,
            [0.86, 0.86, 0.88, 0.22],
            [0.9, 0.9, 0.92, 0],
            1,
            -0.12,
          );
        }
      }
    }
    /* flat tyres: rim sparks */
    if (v.hwFlat && sp > 7 && v.grounded && rnd() < dt * 18) {
      let w = (v.wheelDefs || [])[Math.floor(rnd() * 4)];
      if (w) {
        sparksDir(v.group.localToWorld(T2.set(w.x, 0.08, w.z)), T3.set(-lv.x, 0, -lv.z), 2, 0.6);
      }
    }
  }
  /* ---------------- police: chase tactics ---------------- */
  const BOXS = [
    [1, 0],
    [0, -1],
    [0, 1],
    [-1, 0],
  ];
  const taken = [null, null, null, null],
    BP = { x: 0, z: 0 };
  // place i of the box round his car. On the driver's side there stays room to open the door (pullout.js)
  function boxAt(i, cp, f, rt, T, gap, w) {
    const s = BOXS[i],
      side = s[1] < 0 ? 1.9 : w >= 4 ? 0.8 : 1.4;
    BP.x = cp.x + f.x * s[0] * (T.L / 2 + gap) + rt.x * s[1] * (T.W + side);
    BP.z = cp.z + f.z * s[0] * (T.L / 2 + gap) + rt.z * s[1] * (T.W + side);
  }
  // does the straight way from o to q lead through the car at cp?
  function throughHim(o, q, cp, f, rt, T) {
    for (let k = 1; k < 8; k++) {
      const x = o.x + ((q.x - o.x) * k) / 8 - cp.x,
        z = o.z + ((q.z - o.z) * k) / 8 - cp.z;
      if (Math.abs(x * f.x + z * f.z) < T.L / 2 + 1.4 && Math.abs(x * rt.x + z * rt.z) < T.W / 2 + 1.1) return true;
    }
    return false;
  }
  let pitCD = 0,
    boxT = 0;
  function steerTo(u, v, tx, tz, tsp, e) {
    let o = v.group.position,
      l = v.yaw(),
      dx = tx - o.x,
      dz = tz - o.z,
      lx = dx * Math.cos(l) - dz * Math.sin(l),
      lz = dx * Math.sin(l) + dz * Math.cos(l),
      m = Math.atan2(lx, lz),
      h = v.speed;
    if (Math.abs(m) > 2 && Math.hypot(dx, dz) < 12) {
      v.throttle = -0.8;
      v.steer = -Math.sign(m);
      v.brake = 0;
      v.handbrake = false;
      return m;
    }
    v.steer = cl(m * 2.2, -1, 1);
    v.throttle = cl((tsp - h) * 0.4, -1, 1);
    v.brake = tsp < 0.5 && h > 0.5 ? 1 : 0;
    v.handbrake = false;
    return m;
  }
  /* keep route-following cruisers in the right-hand lane instead of on the centre line (avenue medians, palms) */
  function laneKeep() {
    let pl = g.player;
    for (let u of P.units) {
      let v = u.v;
      if (u.rb || u.deployed || u.empty || v.dead || v.driver || v.stowed || v.hwEv || u.revT > 0 || !u.route || !u.route.length) {
        continue;
      }
      let n = u.route[u.ri];
      if (!n) {
        continue;
      }
      let o = v.group.position,
        tg = u.leave ? u.exit || pl.renderPos : !P.seen && u.goal ? u.goal : pl.renderPos,
        s = Math.hypot(tg.x - o.x, tg.z - o.z);
      if (s < 60 && u.los && !(u.laneT > 0)) {
        continue;
      }
      let dx = n.x - o.x,
        dz = n.z - o.z,
        d = Math.hypot(dx, dz);
      if (d < 10) {
        continue;
      }
      if (!n.lane && alongRoad(u, v, o, n, dx, dz)) {
        continue;
      }
      let r = roadAt(o.x, o.z, 2),
        k = n.lane ? 0 : r && r.half > 7 ? 4 : 2.7, // points that already lie in their lane
        tx = n.x + (-dz / d) * k,
        tz = n.z + (dx / d) * k,
        l = v.yaw(),
        ax = tx - o.x,
        az = tz - o.z,
        lx = ax * Math.cos(l) - az * Math.sin(l),
        lz = ax * Math.sin(l) + az * Math.cos(l),
        m = Math.atan2(lx, lz);
      v.steer = cl(m * 2.2 + (u.avoid || 0) * 0.7, -1, 1);
    }
  }
  // Along the street and not straight at the next junction: after a corner that point is a hundred metres away, and on the way there they cut across the pavement into lamps and
  // palms. Aims at a place a little ahead in the right-hand lane of the road that leads to junction n. Where traffic has made room for the siren (giveway.js) the free lane is in
  // the middle, so there it drives between the others. false: not on a road, somebody else has to steer
  function alongRoad(u, v, o, n, dx, dz) {
    const z = Math.abs(dz) > Math.abs(dx),
      r = z ? n.xr : n.zr;
    if (!r || r.pos === undefined) return false;
    const to = Math.sign(z ? dz : dx) || 1,
      right = z ? -to : to,
      lat = (z ? o.x : o.z) - r.pos,
      wide = r.type === 'avenue',
      left = Math.abs(z ? dz : dx);
    if (Math.abs(lat) > 16) return false;
    let side = right;
    if (wide && lat * right < -1 && left > 26) side = -right; // on the wrong side of the median: over it stand palms, so change sides at the next junction
    if (C.t > (u.midT || 0)) {
      u.midT = C.t + 0.3;
      u.mid = 0;
      if (v.siren)
        for (const c of g.traffic.cars) {
          const p = c.v.group.position,
            a = ((z ? p.z : p.x) - (z ? o.z : o.x)) * to,
            q = (z ? p.x : p.z) - r.pos;
          if (a > 4 && a < 48 && Math.abs(q) < r.half && (!wide || q * side > 0)) {
            u.mid = 1;
            break;
          }
        }
    }
    const k = side * (wide ? (u.mid ? 5 : 4) : u.mid ? 0.5 : 2.7),
      far = Math.min(left + 4, (8 + Math.abs(v.speed) * 0.7) * (Math.abs(lat - k) > 4 ? 0.7 : 1)),
      l = v.yaw(),
      ax = z ? k - lat : to * far,
      az = z ? to * far : k - lat,
      m = Math.atan2(ax * Math.cos(l) - az * Math.sin(l), ax * Math.sin(l) + az * Math.cos(l));
    v.steer = cl(m * 2.2 + (u.avoid || 0) * 0.7, -1, 1);
    return true;
  }
  function tactics(e) {
    let car = pcar(),
      w = P.wanted;
    pitCD -= e;
    if (!car || !w) {
      return;
    }
    let cp = car.group.position,
      lv = car.body.linvel(),
      vs = Math.hypot(lv.x, lv.z),
      f = fwdXZ(car, T0),
      rt = T1.set(-f.z, 0, f.x),
      T = car.T,
      el = [];
    for (let u of P.units) {
      let v = u.v;
      if (u.rb || u.deployed || u.empty || u.leave || v.dead || v.driver || v.stowed || v.hwEv) {
        continue;
      }
      u.pitCD = (u.pitCD || 0) - e;
      let op = v.group.position,
        dx = op.x - cp.x,
        dz = op.z - cp.z,
        lon = dx * f.x + dz * f.z,
        lat = dx * rt.x + dz * rt.z,
        d = Math.hypot(dx, dz);
      u.d = d;
      /* PIT */
      if (u.pit > 0) {
        u.pit -= e;
        let s = Math.sign(u.pitS),
          tx = cp.x - f.x * T.L * 0.32 + rt.x * s * T.W * 0.42,
          tz = cp.z - f.z * T.L * 0.32 + rt.z * s * T.W * 0.42;
        steerTo(u, v, tx, tz, vs + 3.5, e);
        v.steer = cl(v.steer * 1.4, -1, 1);
        let touch = (v.contactT > 0 && v.contactWith === car) || (car.contactT > 0 && car.contactWith === v);
        if (touch && car.grounded) {
          pitHit(car, s, T);
          u.pit = 0;
          u.pitCD = 12;
        } else if (u.pit <= 0 || d > 9) {
          u.pit = 0;
        }
        continue;
      }
      if (u.ps > 0) {
        u.ps -= e;
        let s = Math.sign(u.pitS);
        steerTo(u, v, cp.x - f.x * 2 + rt.x * s * 2.8, cp.z - f.z * 2 + rt.z * s * 2.8, vs + cl((-3 - lon) * 0.8, -3, 5), e);
        if (!(lon > -7.5 && lon < 1.2 && Math.abs(lat) > 1.3 && Math.abs(lat) < 4.6) || pitCD > 0) {
          continue;
        }
        u.ps = 0;
        u.pit = 1.7;
        u.pitS = lat;
        pitCD = 7;
        C.st.pitTry++;
        radio(`${u.cs || (u.cs = CALL[Math.floor(rnd() * CALL.length)])}: lining up a PIT on the ${desc(car)}.`, 1);
        continue;
      } else if (w >= 2 && P.seen && vs > 10 && pitCD <= 0 && u.pitCD <= 0 && lon > -18 && lon < -3 && Math.abs(lat) < 3) {
        u.pitCD = 2;
        if (rnd() < (w >= 3 ? 0.75 : 0.5)) {
          u.ps = 3.5;
          u.pitS = lat || (rnd() < 0.5 ? -1 : 1);
        }
        continue;
      }
      if (
        w >= 2 &&
        P.seen &&
        vs > 9 &&
        vs < 42 &&
        pitCD <= 0 &&
        u.pitCD <= 0 &&
        lon > -7.5 &&
        lon < 1.2 &&
        Math.abs(lat) > 1.3 &&
        Math.abs(lat) < 4.6 &&
        Math.abs(v.speed - vs) < 7
      ) {
        u.pitCD = 1.2;
        if (rnd() < (w >= 3 ? 0.6 : 0.35)) {
          u.pit = 1.7;
          u.pitS = lat;
          pitCD = 7;
          C.st.pitTry++;
          radio(`${u.cs || (u.cs = CALL[Math.floor(rnd() * CALL.length)])}: lining up a PIT on the ${desc(car)}.`, 1);
        }
        continue;
      }
      /* box-in when the suspect is slow */
      if (vs < (w >= 4 ? 10 : w >= 2 ? 6 : 1.5) && d < 32 && P.seen) {
        el.push(u);
      }
    }
    if (el.length) {
      el.sort((a, b) => a.d - b.d);
      boxT += e;
      taken.fill(null);
      const gap = w >= 4 ? 2.6 : 3.3; // tactical units close the box tighter
      el.slice(0, 4).forEach(u => {
        let v = u.v,
          op = v.group.position,
          best = 0,
          bc = 1e9;
        // the place it reaches without driving through him. (The first one always wanted to stand in front of him: whoever came from behind pushed his standing car down the street at 25 km/h)
        for (let i = 0; i < 4; i++) {
          if (taken[i]) continue;
          boxAt(i, cp, f, rt, T, gap, w);
          let q = Math.hypot(BP.x - op.x, BP.z - op.z) + (u.box === i + 1 ? -3 : 0) + [0, 2.5, 1, 0.5][i] + (throughHim(op, BP, cp, f, rt, T) ? 60 : 0);
          if (q < bc) { bc = q; best = i; }
        }
        taken[best] = u;
        boxAt(best, cp, f, rt, T, gap, w);
        let tx = BP.x,
          tz = BP.z,
          dd = Math.hypot(tx - op.x, tz - op.z);
        if (bc > 50 && vs < 1.5) { tx = op.x; tz = op.z; dd = 0; } // no way round him: stay where you are and get out
        if (dd < 2.4) {
          v.throttle = 0;
          v.brake = 1;
          v.steer = 0;
          v.handbrake = false;
        } else {
          steerTo(u, v, tx, tz, Math.min(13, Math.sqrt(7 * Math.max(0, dd - 1.2))), e);
        }
        u.box = best + 1;
      });
      if (boxT > 1 && el.length >= 2 && !C.boxSaid) {
        C.boxSaid = 1;
        C.st.box++;
        radio('Box the suspect in! Box them in!', 1);
      }
    } else {
      boxT = 0;
      C.boxSaid = 0;
    }
  }
  function pitHit(car, s, T) {
    let f = fwdXZ(car, T2),
      rt = T3.set(-f.z, 0, f.x),
      m = T.mass,
      Iy = (m * (T.L * T.L + T.W * T.W)) / 12,
      rx = -f.x * T.L * 0.35,
      rz = -f.z * T.L * 0.35,
      Fx = -rt.x * Math.sign(s),
      Fz = -rt.z * Math.sign(s),
      ty = rz * Fx - rx * Fz,
      dw = Math.sign(ty) * 1.55;
    car.body.applyTorqueImpulse(
      {
        x: 0,
        y: Iy * dw,
        z: 0,
      },
      true,
    );
    car.body.applyImpulse(
      {
        x: Fx * m * 0.9,
        y: 0,
        z: Fz * m * 0.9,
      },
      true,
    );
    C.st.pit++;
    g.cam.shake(0.35);
    radio('PIT! PIT! Suspect is spinning!', 1, 2);
  }
  const zoneR = () => P.searchRadius();
  /* ---------------- roadblocks + spike strips ---------------- */
  const RB = [];
  let rbCD = 12,
    SPK = [];
  function spikeMesh() {
    let s = SPK.find(x => !x.used);
    if (s) {
      return s;
    }
    let G = new THREE.Group(),
      mat = new THREE.MeshStandardMaterial({
        color: 1315860,
        roughness: 0.7,
        metalness: 0.2,
      }),
      mt = new THREE.MeshStandardMaterial({
        color: 12105912,
        roughness: 0.35,
        metalness: 0.9,
      }),
      y = new THREE.MeshStandardMaterial({
        color: 15775744,
        roughness: 0.6,
      });
    [mat, mt, y].forEach(m => g.world.setupMaterial && g.world.setupMaterial(m));
    let base = new THREE.Mesh(new THREE.BoxGeometry(1, 0.035, 0.32), mat);
    base.position.y = 0.02;
    G.add(base);
    let N = 150,
      teeth = new THREE.InstancedMesh(new THREE.CylinderGeometry(0, 0.028, 0.1, 4), mt, N);
    teeth.count = 0;
    teeth.frustumCulled = false;
    G.add(teeth);
    let caps = [new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.08, 0.36), y), new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.08, 0.36), y)];
    caps.forEach(c => {
      c.position.y = 0.04;
      G.add(c);
    });
    s = {
      G,
      base,
      teeth,
      caps,
      N,
      used: 0,
    };
    SPK.push(s);
    return s;
  }
  function layStrip(s, cx, cz, axis, len) {
    let o = new THREE.Object3D(),
      n = Math.min(s.N, Math.floor(len / 0.24) * 2);
    s.base.scale.set(len, 1, 1);
    s.teeth.count = n;
    for (let i = 0; i < n; i++) {
      o.position.set(-len / 2 + 0.12 + Math.floor(i / 2) * 0.24, 0.085, i % 2 ? 0.08 : -0.08);
      o.rotation.set(i % 2 ? 0.35 : -0.35, 0, 0);
      o.updateMatrix();
      s.teeth.setMatrixAt(i, o.matrix);
    }
    s.teeth.instanceMatrix.needsUpdate = true;
    s.caps[0].position.x = -len / 2;
    s.caps[1].position.x = len / 2;
    s.G.position.set(cx, g.physics.groundY(cx, cz, 4) + 0.005, cz);
    s.G.rotation.set(0, axis === 'z' ? 0 : PI / 2, 0);
    s.G.visible = true;
    s.used = 1;
    g.engine.scene.add(s.G);
  }
  function placeRB(car) {
    C.rbTry = (C.rbTry || 0) + 1;
    let p = car.group.position,
      lv = car.body.linvel(),
      r = roadAt(p.x, p.z, 1);
    if (!r) {
      C.rbF = 'road';
      return false;
    }
    let alongV = r.axis === 'z' ? lv.z : lv.x;
    if (Math.abs(alongV) < 9) {
      C.rbF = 'slow';
      return false;
    }
    let dir = Math.sign(alongV),
      a0 = r.axis === 'z' ? p.z : p.x,
      D = (lean() ? 140 : 150) + rnd() * 40,
      at = q => (r.axis === 'z' ? [r.pos, q] : [q, r.pos]);
    if (g.traffic.hwSeen(...at(a0 + dir * D), 1)) {
      D = 235 + rnd() * 45; // cars must not pop up in front of you
    }
    let s = a0 + dir * D;
    if (s < r.a0 + 20 || s > r.a1 - 20) {
      C.rbF = 'end';
      return false;
    }
    {
      let nb = null,
        nd = 1e9;
      for (let n of g.traffic.nodes) {
        let on = r.axis === 'z' ? Math.abs(n.x - r.pos) < 2 : Math.abs(n.z - r.pos) < 2,
          q = (r.axis === 'z' ? n.z : n.x) - s;
        if (on && Math.abs(q) < Math.abs(nd)) {
          nd = q;
          nb = n;
        }
      }
      if (nb && Math.abs(nd) < 26) {
        let s2 = s + (nd > 0 ? -1 : 1) * (26 - Math.abs(nd));
        if ((s2 - a0) * dir < 110) {
          C.rbF = 'node';
          return false;
        }
        s = s2;
        for (let n of g.traffic.nodes) {
          let on = r.axis === 'z' ? Math.abs(n.x - r.pos) < 2 : Math.abs(n.z - r.pos) < 2;
          if (on && Math.abs((r.axis === 'z' ? n.z : n.x) - s) < 24) {
            C.rbF = 'node2';
            return false;
          }
        }
      }
    }
    let P2 = (lat, lon) => (r.axis === 'z' ? [r.pos + lat, s + lon] : [s + lon, r.pos + lat]),
      ry = r.axis === 'z' ? (dir > 0 ? 0 : PI) : dir > 0 ? PI / 2 : -PI / 2,
      half = r.half,
      cars = [],
      w = P.wanted,
      med = (g.city.medians || []).some(m =>
        r.axis === 'z'
          ? Math.abs((m.x0 + m.x1) / 2 - r.pos) < 1 && s > m.z0 - 5 && s < m.z1 + 5
          : Math.abs((m.z0 + m.z1) / 2 - r.pos) < 1 && s > m.x0 - 5 && s < m.x1 + 5,
      ),
      side = Math.sign((r.axis === 'z' ? p.x : p.z) - r.pos) || 1,
      L0 = med ? side * 1.75 : -(half - 0.3),
      L1 = side * (half - 0.3),
      lo = Math.min(L0, L1),
      hi = Math.max(L0, L1),
      cl0 = med
        ? [
            [side * (half - 2.7), 1.2, 0],
            [side * 3.3, -1.2, dir * 6.5],
          ]
        : [
            [-(half - 2.5), 1.2, 0],
            [half - 2.5, -1.2, 0],
          ];
    for (let [lat, , lo2] of cl0) {
      let [x, zz] = P2(lat, lo2);
      if (g.vehicles.list.some(o => !o.stowed && o !== car && Math.hypot(o.group.position.x - x, o.group.position.z - zz) < 5)) {
        C.rbF = 'busy';
        return false;
      }
    }
    cl0.forEach(([lat, yo, lo2], i) => {
      if (lean() && i && w < 4) {
        return;
      }
      let [x, zz] = P2(lat, lo2),
        v = g.vehicles.spawn('police', x, (x < -744 ? roadY(x, zz) : 0) + 0.05, zz, ry + yo, {});
      v.police = true;
      v.siren = true;
      v.isPolice = true;
      let u = P.makeUnit(v, lean() ? 1 : 2);
      u.rb = 1;
      try {
        let q = P.deployCops(u);
        if (q && q.catch) {
          q.catch(bad);
        }
      } catch (x) {
        bad(x);
      }
      cars.push(u);
    });
    let mid = (lo + hi) / 2,
      b = {
        r,
        s,
        dir,
        cars,
        t: 0,
        spike: null,
        x: P2(mid, 0)[0],
        z: P2(mid, 0)[1],
      };
    if (w >= 4 || rnd() < 0.6) {
      let k = spikeMesh(),
        [x, zz] = P2(mid, -dir * 8.5);
      layStrip(k, x, zz, r.axis, hi - lo);
      b.spike = {
        k,
        x,
        z: zz,
        axis: r.axis,
        half: (hi - lo) / 2,
        hit: new WeakSet(),
      };
    }
    RB.push(b);
    C.st.rb++;
    radio(`All units: roadblock up on ${r.name}${b.spike ? ', spike strip down' : ``}. Suspect ${dirOf(lv.x, lv.z)}bound.`, 1, 2);
    return true;
  }
  const watched = (x, z) => { let d = Math.hypot(x - g.player.renderPos.x, z - g.player.renderPos.z); return d < 16 || (d < 170 && g.traffic.hwSeen(x, z, 0.8)); };
  // the block is over. Nothing vanishes before the player's eyes: cars he can see go on as ordinary patrol cars, a strip he can see stays until he looks away
  function clearRB(b) {
    for (let u of b.cars) {
      if (!P.units.includes(u)) {
        continue;
      }
      let o = u.v.group.position;
      if (!u.v.dead && watched(o.x, o.z)) {
        u.rb = 0;
        continue;
      }
      let crew = (u.v.crew || []).slice();
      P.removeUnit(u);
      for (let c of crew) {
        if (c.alive && !P.inView(c.pos) && c.pos.distanceTo(g.player.renderPos) > 45) {
          g.peds.removePed(c);
        }
      }
    }
    b.cars = [];
    if (b.spike && watched(b.spike.x, b.spike.z)) {
      b.old = 1;
      return;
    }
    let i = RB.indexOf(b);
    if (i >= 0) {
      RB.splice(i, 1);
    }
    if (b.spike) {
      let k = b.spike.k;
      k.G.removeFromParent();
      k.G.visible = false;
      k.used = 0;
    }
  }
  function rbTick(dt) {
    rbCD -= dt;
    let car = pcar(),
      p = g.player.renderPos;
    for (let b of [...RB]) {
      b.t += dt;
      let along = (b.r.axis === 'z' ? p.z : p.x) - b.s,
        d = Math.hypot(p.x - b.x, p.z - b.z);
      if (b.old || !P.wanted || b.t > 80 || d > 340 || along * b.dir > 95) {
        clearRB(b);
      }
    }
    if (car && P.seen && rbCD <= 0 && RB.filter(b => !b.old).length < (lean() ? 1 : P.response.block || 0) && P.wanted >= 3) {
      rbCD = placeRB(car) ? (lean() ? 40 : 28) + rnd() * 8 : 2;
    }
  }
  function spikeSub() {
    let car = pcar();
    if (!car || car.hwFlat || car.T.solid) { // (a tank has no tyres)
      return;
    }
    for (let b of RB) {
      let k = b.spike;
      if (!k) {
        continue;
      }
      let p = car.group.position;
      if (Math.abs(p.x - k.x) + Math.abs(p.z - k.z) > k.half + 8) {
        continue;
      }
      for (let w of car.wheelDefs || []) {
        let q = car.group.localToWorld(T2.set(w.x, 0, w.z)),
          al = k.axis === 'z' ? q.z - k.z : q.x - k.x,
          la = k.axis === 'z' ? q.x - k.x : q.z - k.z;
        if (Math.abs(al) < 0.32 && Math.abs(la) < k.half) {
          flat(car);
          return;
        }
      }
    }
  }
  function flat(car) {
    for (let i = 0; i < 4; i++) car.puncture(i);
    C.st.spk++;
    sfx('pop', car.group.position, 1);
    sparksDir(car.group.position, T0.set(0, 0, 0), 10);
    g.hud.notify('Tyres shredded! The car will be hard to handle: lose the cops, then get a respray or swap cars.');
    radio('Spikes got him! Suspect is on the rims.', 1, 2);
  }
  function hbAssist() {
    let c = pcar();
    if (!c || c.dyn || !c.handbrake || c.driver !== g.player || c.dead || !c.grounded) { // c.dyn: carphysics.js turns the car by itself
      return;
    }
    let r = c.speed;
    if (r < 9) {
      return;
    }
    let T = c.T,
      u = c.worldDir(0, 1, 0),
      f = Math.min(1, (r - 9) / 3) * cl((32 - r) / 8, 0, 1),
      q = c.steer * T.mass * (T.L * T.L + T.W * T.W) * 0.3 * f;
    c.body.addTorque(
      {
        x: u.x * q,
        y: u.y * q,
        z: u.z * q,
      },
      true,
    );
  }
  function flatSub(e) {
    let car = pcar();
    if (!car || !car.hwFlat) {
      return;
    }
    let lv = car.body.linvel(),
      m = car.T.mass,
      n = [0, 1, 2, 3].reduce((s, i) => s + (car.flats >> i & 1), 0), // how many tyres are flat
      k = 0.055 * n;
    car.body.addForce(
      {
        x: -lv.x * m * k,
        y: 0,
        z: -lv.z * m * k,
      },
      true,
    );
    let sp = Math.hypot(lv.x, lv.z),
      q = Math.sin(C.t * 8.3) * Math.sin(C.t * 3.1) * m * 0.24 * n * Math.min(1, sp / 20);
    car.body.addTorque(
      {
        x: 0,
        y: q,
        z: 0,
      },
      true,
    );
  }
  /* ---------------- SKYLARK police helicopter ---------------- */
  let HL = null;
  function heliMesh() {
    let G = new THREE.Group(),
      W = new THREE.MeshStandardMaterial({
        color: 15790320,
        roughness: 0.38,
        metalness: 0.25,
      }),
      N = new THREE.MeshStandardMaterial({
        color: 1585995,
        roughness: 0.42,
        metalness: 0.3,
      }),
      K = new THREE.MeshStandardMaterial({
        color: 1118481,
        roughness: 0.6,
        metalness: 0.5,
      }),
      Gl = new THREE.MeshStandardMaterial({
        color: 660250,
        roughness: 0.08,
        metalness: 0.6,
      }),
      Sx = new THREE.MeshStandardMaterial({
        color: 15707955,
        roughness: 0.5,
      });
    [W, N, K, Gl, Sx].forEach(m => g.world.setupMaterial && g.world.setupMaterial(m));
    let prof = [
        [0, -2.1],
        [0.55, -1.9],
        [0.95, -1.3],
        [1.05, -0.3],
        [1, 0.6],
        [0.7, 1.4],
        [0.32, 2.05],
        [0, 2.2],
      ].map(([r, y]) => ({
        x: r,
        y,
      })),
      body = new THREE.Mesh(new THREE.LatheGeometry(prof, 14), W);
    body.rotation.x = PI / 2;
    body.scale.set(1, 1, 0.9);
    G.add(body);
    let belly = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 8, 0, PI * 2, PI * 0.5, PI * 0.5), N);
    belly.scale.set(1.06, 0.82, 2.05);
    belly.position.set(0, -0.06, -0.15);
    G.add(belly);
    let glass = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 8, 0, PI * 2, 0, PI * 0.5), Gl);
    glass.scale.set(0.9, 0.72, 1.12);
    glass.rotation.x = 0.42;
    glass.position.set(0, 0.16, 0.95);
    G.add(glass);
    let boom = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.36, 4.2, 8), W);
    boom.rotation.x = -PI / 2;
    boom.position.set(0, 0.35, -3.7);
    G.add(boom);
    let stripe = new THREE.Mesh(new THREE.CylinderGeometry(0.37, 0.37, 0.4, 10), Sx);
    stripe.rotation.x = PI / 2;
    stripe.position.set(0, 0.36, -1.85);
    stripe.scale.set(1, 1, 1);
    G.add(stripe);
    let fin = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.05, 0.75), N);
    fin.position.set(0, 0.85, -5.6);
    fin.rotation.x = -0.35;
    G.add(fin);
    let hs = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.05, 0.38), N);
    hs.position.set(0, 0.4, -5.1);
    G.add(hs);
    for (let s of [-1, 1]) {
      let sk = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 3.1, 6), K);
      sk.rotation.x = PI / 2;
      sk.position.set(s * 0.85, -1.18, 0.1);
      G.add(sk);
      for (let zz of [-0.7, 0.8]) {
        let st = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.62, 5), K);
        st.position.set(s * 0.72, -0.9, zz);
        st.rotation.z = s * 0.35;
        G.add(st);
      }
    }
    let mast = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.12, 0.4, 8), K);
    mast.position.set(0, 1.05, 0.15);
    G.add(mast);
    let rot = new THREE.Group();
    rot.position.set(0, 1.28, 0.15);
    for (let i = 0; i < 4; i++) {
      let b = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.03, 5.4), K);
      b.position.z = 2.7;
      let a = new THREE.Group();
      a.rotation.y = (i * PI) / 2;
      a.add(b);
      rot.add(a);
    }
    G.add(rot);
    let disc = new THREE.Mesh(
      new THREE.CircleGeometry(5.4, 28),
      new THREE.MeshBasicMaterial({
        color: 1118481,
        transparent: true,
        opacity: 0.12,
        depthWrite: false,
        side: 2,
      }),
    );
    disc.rotation.x = -PI / 2;
    disc.position.set(0, 1.28, 0.15);
    G.add(disc);
    let tr = new THREE.Group();
    tr.position.set(0.12, 0.85, -5.75);
    for (let i = 0; i < 2; i++) {
      let b = new THREE.Mesh(new THREE.BoxGeometry(0.03, 1.1, 0.12), K);
      b.rotation.x = (i * PI) / 2;
      tr.add(b);
    }
    G.add(tr);
    let lamp = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, 0.3, 10), K);
    lamp.position.set(0, -0.95, 1.55);
    G.add(lamp);
    let nav = [
      [0.0, -1.2, 0, 16711680],
      [1.06, 0.1, -0.4, 16711680],
      [-1.06, 0.1, -0.4, 65280],
      [0, 1.45, -5.55, 16777215],
    ].map(([x, y, zz, c]) => {
      let m = new THREE.MeshBasicMaterial({
          color: c,
        }),
        o = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.09, 0.09), m);
      o.position.set(x, y, zz);
      G.add(o);
      return o;
    });
    G.scale.setScalar(1.05);
    let bm = new THREE.ShaderMaterial({
      uniforms: {
        uI: {
          value: 0.5,
        },
      },
      vertexShader:
        'varying float vY; varying vec3 vN; varying vec3 vV; void main(){ vY=-position.y; vec4 w=modelViewMatrix*vec4(position,1.0); vN=normalize(normalMatrix*normal); vV=normalize(-w.xyz); gl_Position=projectionMatrix*w; }',
      fragmentShader:
        'uniform float uI; varying float vY; varying vec3 vN; varying vec3 vV; void main(){ float e=pow(abs(dot(vN,vV)),1.6); float a=uI*(0.06+0.22*pow(1.0-vY,2.0))*e; gl_FragColor=vec4(vec3(1.0,0.96,0.86)*a,a); }',
      transparent: true,
      depthWrite: false,
      blending: 2,
      side: 2,
      toneMapped: false,
    });
    let beam = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 1, 1, 20, 1, true).translate(0, -0.5, 0), bm);
    beam.frustumCulled = false;
    beam.renderOrder = 12;
    let pm = new THREE.ShaderMaterial({
      uniforms: {
        uI: {
          value: 0.5,
        },
      },
      vertexShader: 'varying vec2 vU; void main(){ vU=uv*2.0-1.0; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
      fragmentShader:
        'uniform float uI; varying vec2 vU; void main(){ float r=length(vU); float a=uI*smoothstep(1.0,0.55,r)*(0.55+0.45*smoothstep(0.7,0.0,r)); gl_FragColor=vec4(vec3(1.0,0.95,0.82)*a,a); }',
      transparent: true,
      depthWrite: false,
      blending: 2,
      toneMapped: false,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4,
    });
    let pool = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), pm);
    pool.rotation.x = -PI / 2;
    pool.frustumCulled = false;
    pool.renderOrder = 3;
    return {
      G,
      rot,
      tr,
      nav,
      beam,
      pool,
      bm,
      pm,
      disc,
    };
  }
  let HM = null;
  function heliOn() {
    let p = g.player.renderPos;
    if (!HL) {
      HL = {
        m: HM || heliMesh(),
        pos: new V3(),
        vel: new V3(),
        beamAt: new V3(),
        aim: new V3(),
        on: 0,
        spot: 0,
        yaw: 0,
        th: rnd() * 6,
        ph: 0,
        gyT: 0,
        gy: 0,
        alt: 60,
        altT: 0,
        spotT: 0,
        lostSaid: 0,
        snd: null,
        left: 0,
        sky: 1, // for the missiles: this one flies (features/ordnance.js)
        n: 2,
      };
      HL.group = HL.m.G;
      HL.fall = heliFall;
      const others = HWX.shot;
      HWX.shot = (p, o, pt, what) => {
        if (others) {
          others(p, o, pt, what);
        }
        heliShot(p, o, pt);
      };
    }
    wreckOff();
    HL.health = 700;
    HL.dead = false;
    HL.hwDown = 0;
    // it flies to the player only when somebody sees him, else to the last place they know; and it does not turn up in the middle of the picture
    let c = P.seen ? p : P.lastKnown,
      a = rnd() * PI * 2;
    for (let i = 0; i < 12; i++, a += PI / 6) {
      let x = c.x + Math.cos(a) * 300,
        z = c.z + Math.sin(a) * 300;
      if (Math.hypot(x - p.x, z - p.z) > 240 && !g.traffic.hwSeen(x, z, 95)) {
        break;
      }
    }
    P.heli = HL;
    HL.aimT = 0;
    HL.pos.set(c.x + Math.cos(a) * 300, 95, c.z + Math.sin(a) * 300);
    HL.vel.set(0, 0, 0);
    HL.beamAt.set(HL.pos.x, 0, HL.pos.z);
    HL.gyT = 0;
    HL.on = 1;
    HL.left = 0;
    HL.spot = 0;
    HL.arr = 0;
    HL.fuel = 95 + 15 * P.wanted; // seconds over the town before it has to fly back
    let s = g.engine.scene;
    s.add(HL.m.G, HL.m.beam, HL.m.pool);
    C.st.heli++;
  }
  // shot down: it burns, spins and falls, and blows up where it lands. The next one takes its time, and the third is the last one of this chase
  const wreck = { on: 0, t: 0, v: new V3(), spin: 0, down: 0, mats: null, old: new Map(), dark: null };
  function heliFall(by) {
    if (!HL || !HL.on || HL.dead) {
      return;
    }
    let m = HL.m,
      at = HL.pos.clone(),
      mine = by === g.player;
    HL.dead = true;
    HL.health = 0;
    HL.on = HL.spot = 0;
    m.beam.removeFromParent();
    m.pool.removeFromParent();
    m.disc.visible = m.rot.visible = false;
    if (!wreck.dark) {
      wreck.dark = new THREE.MeshStandardMaterial({ color: 0x15120f, roughness: 0.95, metalness: 0.1 });
      if (g.world.setupMaterial) {
        g.world.setupMaterial(wreck.dark); // the same shader as the paint of the machine itself
      }
    }
    m.G.traverse(o => {
      if (o.isMesh && o !== m.disc) {
        wreck.old.set(o, o.material);
        o.material = wreck.dark;
      }
    });
    wreck.on = 1;
    wreck.t = wreck.down = 0;
    wreck.v.copy(HL.vel);
    wreck.spin = (rnd() < 0.5 ? -1 : 1) * (2.6 + rnd() * 1.6);
    heliSnd();
    g.onExplosion(at, 1.3, null);
    C.hlDown = (C.hlDown || 0) + 1;
    C.st.heliDown = (C.st.heliDown || 0) + 1;
    C.hlT = -(41 + rnd() * 15); // plus the nine seconds every one of them needs: 50 to 65 s
    if (mine) {
      P.crime('downheli', at, HL);
      g.hud.notify('Police helicopter shot down.');
    }
    radio(`SKYLARK ${HL.n} is down! ${C.hlDown < 3 ? 'The next helicopter needs a minute.' : 'No more helicopters, stay on the ground!'}`, 1, 2);
    HL.n++;
  }
  // bullets from the ground: it has no body in the physics world, so the line of each shot is compared with where it flies
  function heliShot(p, o, pt) {
    if (!HL.on || HL.dead || p !== g.player) {
      return;
    }
    let d = T1.copy(pt).sub(o),
      l = d.length() || 1,
      t = cl(T2.copy(HL.pos).sub(o).dot(d.divideScalar(l)), 0, l);
    if (T2.copy(o).addScaledVector(d, t).distanceToSquared(HL.pos) > 5.3) {
      return;
    }
    HL.health -= ({ sniper: 160, rifle: 45, shotgun: 20, pistol: 34 }[p.weapon] || 28);
    g.fx.sparks(T2.clone(), 6);
    sfx('bullet_metal', HL.pos, 0.8);
    g.hud.hitMarker(true);
    P.crime('assaultcop', HL.pos, HL);
    if (HL.health <= 0) {
      heliFall(p);
    }
  }
  function wreckTick(dt) {
    if (!wreck.on) {
      return;
    }
    let G = HL.m.G,
      p = G.position,
      fx = g.fx;
    wreck.t += dt;
    if (!wreck.down) {
      wreck.v.y -= 9.81 * dt;
      wreck.v.x *= 1 - 0.25 * dt;
      wreck.v.z *= 1 - 0.25 * dt;
      p.addScaledVector(wreck.v, dt);
      G.rotateY(wreck.spin * dt);
      G.rotateX(0.35 * dt);
      let y = g.physics.groundY(p.x, p.z, p.y + 3),
        W = HWX.water,
        sea = W && W.isWater && W.isWater(p.x, p.z) && y < W.seaY + 0.2;
      if (sea) {
        y = W.seaY;
      }
      if (p.y < y + 1.1) {
        p.y = y + 0.9;
        wreck.down = wreck.t;
        wreck.sea = sea;
        if (sea) {
          HWX.gunfx.burst(p.clone(), UP, 'water', 1.6);
          g.audio.play('splash', { pos: p, vol: 1 });
        } else {
          g.onExplosion(p.clone(), 1.2, null);
        }
      }
    } else if (wreck.sea) {
      p.y -= 0.8 * dt;
    }
    if (!wreck.sea) {
      for (let k = Math.random(); k < dt * 30; k++) {
        fx.smoke.emit(p, T3.set((rnd() - 0.5) * 1.5, 2, (rnd() - 0.5) * 1.5), 3.2, 1.2, 4.2, [0.07, 0.065, 0.06, 0.85], [0.25, 0.24, 0.23, 0], 0.6, -0.5);
      }
      for (let k = Math.random(); k < dt * 34; k++) {
        fx.add.emit(p, T3.set((rnd() - 0.5) * 2, 2.2, (rnd() - 0.5) * 2), 0.5, 1.5, -0.3, [7, 3.4, 0.9, 1], [2, 0.4, 0.05, 0], 1.4, -1);
      }
    }
    if (wreck.down && wreck.t - wreck.down > (wreck.sea ? 6 : 22)) {
      wreckOff();
    }
  }
  function wreckOff() {
    if (!wreck.on) {
      return;
    }
    let m = HL.m;
    wreck.on = 0;
    for (let [o, k] of wreck.old) {
      o.material = k;
    }
    wreck.old.clear();
    m.disc.visible = m.rot.visible = true;
    m.G.removeFromParent();
  }
  function heliOff() {
    if (!HL || !HL.on) {
      return;
    }
    HL.on = 0;
    HL.spot = 0;
    HL.m.G.removeFromParent();
    HL.m.beam.removeFromParent();
    HL.m.pool.removeFromParent();
    heliSnd();
  }
  function heliSnd() {
    const M = g.audio && g.audio.mix; if (!M) return; const L = (C.rotor ||= M.loop('rotor', { filter: true, place: true, send: 0.3 })); if (!HL.on) return L.set(0, 1, 0, 0.3);
    const p = M.place(HL.pos.x, HL.pos.y, HL.pos.z, 42, 900, (C.rp ||= {})), v = HL.vel; L.set(p.g * 0.8, M.doppler(p, v.x, v.y, v.z), p.lp, 0.12); L.at(p, 0.1);
  }
  function heliTick(dt) {
    let w = P.wanted,
      st = g.player.state,
      air = st === 'craft' && !g.player.craft.isBoat && g.player.renderPos.y > 12,
      need = w >= 3 || (w === 2 && !C.refuel && (st === 'craft' || st === 'swim' || g.player.renderPos.x > 600));
    if (need && HL && HL.on && HL.left && HL.fuel > 0) {
      HL.left = 0;
    }
    wreckTick(dt);
    if (need && !(HL && HL.on) && (C.hlDown || 0) < 3) {
      C.hlT = (C.hlT || 0) + dt;
      if (C.hlT > 9) {
        heliOn();
        C.hlT = 0;
      }
    } else if (!need) {
      C.hlT = w ? Math.min(C.hlT || 0, 0) : 0;
      C.refuel = w ? C.refuel : 0;
    }
    if (!w) {
      C.hlDown = 0;
    }
    if (!HL || !HL.on) {
      return;
    }
    if (!w) {
      C.refuel = 0;
    }
    if (!need) {
      HL.left = 1;
    }
    if (!HL.left && (HL.fuel -= dt) <= 0) {
      HL.left = 1;
      C.hlT = -95;
      C.refuel = 1;
      radio(`SKYLARK ${HL.n}: low on fuel, returning to base. Ground units, stay on the suspect.`, 0, 2);
    }
    let p = g.player.renderPos,
      pl = g.player,
      tgt = T0;
    if (HL.left) {
      tgt.set(HL.pos.x + HL.vel.x * 3 + (HL.pos.x - p.x), HL.pos.y + 20, HL.pos.z + HL.vel.z * 3 + (HL.pos.z - p.z));
    } else if (P.seen || HL.spot) {
      let car = pcar(),
        v = car ? car.body.linvel() : pl.vel;
      tgt.set(p.x + v.x * 1.3, 0, p.z + v.z * 1.3);
    } else {
      HL.ph += dt * 0.45;
      let who = P.search.who,
        R = who && (who.car || who.craft) ? zoneR() * 0.55 : Math.min(zoneR() * 0.55, 14 + 3 * P.searchT), // a runner cannot be far yet
        sd = P.search.dir, // somebody in a car or boat has gone on in the meantime
        ah = Math.hypot(sd.x, sd.z) > 6 ? Math.min(P.searchT, 16) * 0.85 : 0;
      tgt.set(P.lastKnown.x + sd.x * ah + Math.cos(HL.ph) * R, 0, P.lastKnown.z + sd.z * ah + Math.sin(HL.ph * 1.3) * R);
    }
    HL.th += dt * 0.3;
    let orb = HL.left ? 0 : air ? 95 : 26, // beside an aircraft it keeps its distance
      dx = tgt.x + Math.cos(HL.th) * orb - HL.pos.x,
      dz = tgt.z + Math.sin(HL.th) * orb - HL.pos.z;
    if ((HL.altT -= dt) <= 0) {
      HL.altT = 0.4;
      let la = T1.set(HL.pos.x + HL.vel.x * 2.5, 0, HL.pos.z + HL.vel.z * 2.5),
        y0 = Math.min(320, HL.pos.y + 45),
        r1 = g.physics.ray(la.x, y0, la.z, 0, -1, 0, y0 + 8, GROUPS.STATIC),
        r2 = g.physics.ray(HL.pos.x, y0, HL.pos.z, 0, -1, 0, y0 + 8, GROUPS.STATIC),
        top = Math.max(r1 ? y0 - r1.toi : 0, r2 ? y0 - r2.toi : 0);
      HL.alt = Math.max(48, top + 30, air && !HL.left ? Math.min(190, p.y + 10) : 0);
    }
    let dd = Math.hypot(dx, dz) || 1,
      vmax = HL.left ? 40 : dd > 110 ? 52 : 36,
      want = Math.min(vmax, dd * 0.55),
      ax = ((dx / dd) * want - HL.vel.x) * 1.1,
      az = ((dz / dd) * want - HL.vel.z) * 1.1,
      am = Math.hypot(ax, az);
    if (am > 9) {
      ax *= 9 / am;
      az *= 9 / am;
    }
    HL.vel.x += ax * dt;
    HL.vel.z += az * dt;
    HL.vel.y = cl((HL.alt - HL.pos.y) * 0.8, -8, 15);
    HL.pos.addScaledVector(HL.vel, dt);
    let m = HL.m,
      G = m.G,
      hs = Math.hypot(HL.vel.x, HL.vel.z),
      yawT = hs > 6 ? Math.atan2(HL.vel.x, HL.vel.z) : Math.atan2(p.x - HL.pos.x, p.z - HL.pos.z);
    HL.yaw += angWrap(yawT - HL.yaw) * (1 - Math.exp(-1.6 * dt));
    G.position.copy(HL.pos);
    G.rotation.set(0, 0, 0);
    G.rotateY(HL.yaw);
    let fz = ax * Math.sin(HL.yaw) + az * Math.cos(HL.yaw),
      fx = ax * Math.cos(HL.yaw) - az * Math.sin(HL.yaw);
    G.rotateX(cl(fz * 0.03 + hs * 0.006, -0.35, 0.35));
    G.rotateZ(cl(-fx * 0.03, -0.3, 0.3));
    m.rot.rotation.y += dt * 42;
    m.tr.rotation.x += dt * 60;
    let bl = Math.sin(C.t * 6) > 0.6;
    m.nav[0].visible = bl;
    /* beam */
    G.updateMatrixWorld();
    let lamp = T1.set(0, -1.05, 1.6).applyMatrix4(G.matrixWorld),
      sway = HL.spot ? 0.6 : 3;
    HL.aim.set(tgt.x + Math.sin(C.t * 0.9) * sway, 0, tgt.z + Math.cos(C.t * 1.3) * sway);
    if (HL.left) {
      HL.aim.copy(HL.beamAt);
    }
    HL.beamAt.lerp(HL.aim, 1 - Math.exp(-(HL.spot ? 3.2 : 1.6) * dt));
    if ((HL.gyT -= dt) <= 0) {
      HL.gyT = 0.25;
      HL.gy = g.physics.groundY(HL.beamAt.x, HL.beamAt.z, Math.min(220, HL.pos.y - 2));
    }
    HL.beamAt.y = HL.gy;
    let bv = T2.copy(HL.beamAt).sub(lamp),
      len = bv.length(),
      Rp = 7;
    m.beam.position.copy(lamp);
    m.beam.quaternion.setFromUnitVectors(T3.set(0, -1, 0), bv.normalize());
    m.beam.scale.set(Rp, len, Rp);
    let ni = 0.3 + 0.7 * cl(g.sky.night * 1.4 + (g.sky.lum < 0.3 ? 0.4 : 0), 0, 1);
    m.bm.uniforms.uI.value = ni * (HL.left ? 0.4 : 1);
    m.pm.uniforms.uI.value = ni * 0.75 * (HL.left ? 0.4 : 1);
    m.pool.position.set(HL.beamAt.x, HL.gy + 0.06, HL.beamAt.z);
    m.pool.scale.set(Rp * 2, Rp * 2, 1);
    /* spotting */
    if ((HL.spotT -= dt) <= 0) {
      HL.spotT = 0.3;
      let was = HL.spot,
        d2 = Math.hypot(p.x - HL.beamAt.x, p.z - HL.beamAt.z),
        dh = Math.hypot(p.x - HL.pos.x, p.z - HL.pos.z),
        afloat = st === 'craft' && g.player.craft.isBoat,
        day = 1 - 0.6 * cl(g.sky.night, 0, 1),
        near =
          !HL.left &&
          (afloat
            ? dh < 300 * day // a wake on open water is seen from far away
            : dh < (air ? 190 : 130) && (d2 < Rp + 1.5 || ((P.seen || was || air) && dh < (air ? 185 : 70)) || (P.speed() > 3.2 && dh < 78 * day)));
      if (near) {
        let ty = p.y + 1.2,
          ex = p.x - lamp.x,
          ey = ty - lamp.y,
          ez = p.z - lamp.z,
          l = Math.hypot(ex, ey, ez);
        HL.spot = !g.physics.ray(lamp.x, lamp.y, lamp.z, ex / l, ey / l, ez / l, l - 1, GROUPS.STATIC);
      } else {
        HL.spot = 0;
      }
      if (HL.spot && !was && !P.seen && P.search.recog > 0.6) {
        radio(`SKYLARK ${HL.n}: eyes on the suspect, ${where()}!`, 1, 2);
      }
      if (!HL.arr && Math.hypot(HL.pos.x - p.x, HL.pos.z - p.z) < 120) {
        HL.arr = 1;
        radio(`SKYLARK ${HL.n} overhead.`, 0, 2);
      }
    }
    /* a marksman on board at five stars, or when you are out of everybody else's reach */
    HL.aimT = HL.spot && P.seen && P.lethal() && !P.pull.hold && (w >= 5 || air || st === 'craft' || st === 'swim') ? (HL.aimT || 0) + dt : 0;
    if (HL.aimT > 2.2 && (HL.shT = (HL.shT || 0) - dt) <= 0) {
      HL.shT = w >= 5 ? 0.9 + rnd() * 0.7 : 1.9 + rnd() * 1.3;
      let sh = HL.gun || (HL.gun = { role: 'cop', renderPos: HL.pos, pos: HL.pos }),
        car = pcar(),
        at = new V3(p.x, p.y + (car ? 0.9 : 1.1), p.z),
        r = g.weapons.fire(sh, lamp.clone(), at, { damage: w >= 5 ? 13 : 8, spread: Math.max(0.012, 0.05 - HL.aimT * 0.004) + Math.min(P.speed(), 30) * 0.0012 });
      if (car && r.what === 'world' && r.point.distanceTo(car.group.position) < 3 && rnd() < 0.2) {
        pl.damage(5, sh, null, 'gun');
      }
    }
    heliSnd();
    let away = Math.hypot(HL.pos.x - p.x, HL.pos.z - p.z);
    if (HL.left && (away > 900 || (away > 380 && !g.traffic.hwSeen(HL.pos.x, HL.pos.z, HL.pos.y)))) {
      heliOff();
    }
  }
  /* ---------------- burning engine ---------------- */
  function fireTick(dt) {
    let h = H || hud(),
      car = pcar(),
      on = car && !car.dead && car.health < 100,
      k = ``;
    if (on) {
      let left = Math.max(0, (car.hwFz || 12) - car.burnT);
      k = `` + Math.ceil(left);
      if ((C.fireB = (C.fireB || 0) - dt) <= 0) {
        C.fireB = left < 3 ? 0.33 : 1;
        sfx('warn', null, 1);
      }
      if (k !== h.fk) {
        h.fireS.innerHTML = 'BAIL OUT · ' + k + ' S &nbsp;' + say(g.input.device === 'touch' ? '[t:EXIT]' : '[f]');
      }
    }
    if (k !== h.fk) {
      h.fk = k;
      h.fire.style.opacity = on ? 1 : 0;
    }
    if (g.audio && g.audio.mix) (C.fireL ||= g.audio.mix.loop('fire', { bus: 'engine' })).set(on ? 0.32 : 0, 1, 0, 0.15);
  }
  /* ---------------- boot + hooks ---------------- */
  let lastW = 0,
    lastSeen = 0,
    flav = 0,
    lastUnits = 0;
  function boot() {
    try {
      /* fire fuse: a wrecked car burns for a few seconds before it blows (chain reactions faster) */
      let PU = Vehicle.prototype.update;
      Vehicle.prototype.update = function (e, t, n) {
        if (!this.dead && !this.stowed && this.health <= 0) {
          if (!this.hwFz) {
            this.hwFz = this.burnT + (this.hwBlast ? 0.35 + rnd() * 0.6 : this.hwShot && this.driver !== g.player ? 0.7 + rnd() * 0.9 : 3.6);
            C.st.fuse++;
          }
          this.health = 0.5;
        }
        PU.call(this, e, t, n);
        if (this.hwFz && !this.dead && !this.stowed && this.burnT > this.hwFz) {
          this.explode();
        }
      };
      let PR = Vehicle.prototype.reset;
      Vehicle.prototype.reset = function (...a) {
        undent(this);
        if (HWX.carHoles) HWX.carHoles.clear(this);
        this.hwFz = 0;
        this.hwBlast = 0;
        this.hwMine = 0;
        return PR.apply(this, a);
      };
      Vehicle.prototype.onRepair = function () { undent(this); if (HWX.carHoles) HWX.carHoles.clear(this); };
      let PD = Vehicle.prototype.dispose;
      Vehicle.prototype.dispose = function (...a) {
        undent(this);
        return PD.apply(this, a);
      };
      let oi = g.onCarImpact;
      g.onCarImpact = function (e, t, n, D) {
        let r = oi.call(this, e, t, n, D);
        try {
          crash(e, t, n, D);
        } catch (x) {
          bad(x);
        }
        return r;
      };
      let oe = g.onExplosion;
      g.onExplosion = function (e, t, n) {
        try {
          let R = 9 * t;
          for (let v of g.vehicles.list) {
            if (v !== n && !v.stowed && v.group.position.distanceTo(e) < R) {
              v.hwBlast = 1;
            }
          }
        } catch (x) {}
        return oe.call(this, e, t, n);
      };
      let os = P.step;
      P.step = function (e) {
        os.call(this, e);
        let t0 = performance.now();
        try {
          laneKeep();
          tactics(e);
        } catch (x) {
          bad(x);
        }
        C.acc += performance.now() - t0;
      };
      let oc = P.clear;
      P.clear = function (...a) {
        for (let b of [...RB]) {
          clearRB(b);
        }
        let r = oc.apply(this, a);
        if (HL && HL.on) {
          HL.left = 1;
        }
        return r;
      };
      let ob = g.bust;
      g.bust = function (...a) {
        if (P.wanted > 0) {
          radio('Suspect in custody. Nice work, everyone.', 0, 2);
        }
        return ob.apply(this, a);
      };
      HWX.sub.push((G, e) => {
        let t0 = performance.now();
        try {
          hbAssist();
          spikeSub();
          flatSub(e);
        } catch (x) {
          bad(x);
        }
        C.acc += performance.now() - t0;
      });
      HWX.cam.push((cc, dt, pl) => {
        try {
          return ccCam(cc, dt, pl);
        } catch (x) {
          bad(x);
          return false;
        }
      });
      HWX.tick.push(tick);
      hud();
      /* desktop: build the chase meshes now so their shaders compile with the boot warm-up instead of hitching mid-chase */
      if (!lean() && g.engine.qualityName !== 'low') {
        let sc = g.engine.scene,
          K = streaks(),
          Dd = debris(),
          sp = spikeMesh();
        HM = heliMesh();
        K.m.visible = true;
        layStrip(sp, 0, 0, 'z', 4);
        sp.G.position.y = -300;
        for (let o of [HM.G, HM.beam, HM.pool]) {
          o.position.set(0, -300, 0);
          sc.add(o);
        }
        C.warm = [HM.G, HM.beam, HM.pool, sp];
      }
    } catch (x) {
      bad(x);
    }
  }
  function tick(G, dt) {
    let t0 = performance.now();
    try {
      if (C.warm && C.t > 0.4) {
        for (let o of C.warm) {
          if (o.G) {
            o.G.removeFromParent();
            o.used = 0;
          } else {
            if (!(HL && HL.on)) {
              o.removeFromParent();
            }
          }
        }
        C.warm = null;
      }
      let real = g.slowmo > 0 ? dt / g.slowmo : dt;
      C.t += dt;
      ccTick(Math.min(real, 0.1));
      let car = pcar(),
        pl = g.player,
        cam = g.cam,
        c3 = g.engine.camera;
      /* fx for all near cars, stunts for the player's car */
      for (let v of g.vehicles.list) {
        if (!v.stowed && (v.contactT > 0 || v.hwScr > 0) && v !== car && v.group.position.distanceToSquared(c3.position) < 3600) {
          carFx(v, dt, false);
        }
      }
      scrapeI = Math.max(0, scrapeI - dt * 3);
      if (car) {
        carFx(car, dt, true);
        stunts(car, dt);
      }
      if (!car) {
        if (S.dr.on) {
          S.dr.on = 0;
        }
        S.air.t = 0;
        meter(``);
      }
      debrisTick(dt);
      /* speed feel: subtle shake, streaks, fov punch */
      S.fov = Math.max(0, S.fov - dt * 5);
      let sp = car ? Math.hypot(car.body.linvel().x, car.body.linvel().z) : 0;
      cam.hwFx = S.fov * (hwCS() > 1 ? 0.3 : 0);
      if (car && CC.t <= 0) {
        let sf = surface(car.group.position.x, car.group.position.z),
          off = (sf === 'sand' || sf === 'grass') && car.grounded ? 0.018 : 0,
          a = (off * cl((sp - 3) / 15, 0, 1) * (cam.carMode === 2 ? 0.45 : 1) + (car.hwFlat ? 0.006 * cl(sp / 12, 0, 1) : 0)) * [0, 0.3, 0.6][hwCS()],
          tt = C.t;
        if (a > 0.0015) {
          c3.position.x += Math.sin(tt * 29.3) * a * 0.4;
          c3.position.y += (Math.sin(tt * 33.1 + 1) + Math.sin(tt * 52.7) * 0.4) * a;
          c3.position.z += Math.sin(tt * 25.9 + 2) * a * 0.2;
          c3.updateMatrixWorld();
        }
      }
      let K = streaks(),
        op = car && CC.t <= 0 && hwCS() > 1 ? cl((sp - 30) / 30, 0, 1) * (0.06 + 0.04 * (1 - g.sky.night)) : 0;
      K.a += (op - K.a) * Math.min(1, dt * 4);
      K.m.visible = K.a > 0.01;
      if (K.m.visible) {
        K.m.material.opacity = K.a;
        let p = K.p,
          o = K.pos,
          mw = c3.matrixWorld,
          len = 0.6 + sp * 0.045;
        for (let i = 0; i < K.n; i++) {
          p[i * 3 + 2] += sp * 1.25 * dt;
          if (p[i * 3 + 2] > -1.5) {
            skSpawn(i, false);
          }
          T0.set(p[i * 3], p[i * 3 + 1], p[i * 3 + 2]).applyMatrix4(mw);
          T1.set(p[i * 3], p[i * 3 + 1], p[i * 3 + 2] - len).applyMatrix4(mw);
          o.set([T0.x, T0.y, T0.z, T1.x, T1.y, T1.z], i * 6);
        }
        K.m.geometry.attributes.position.needsUpdate = true;
      }
      C.scrape = car && !car.dead ? scrapeI : 0; /* heard in audio/carvoice.js */
      fireTick(dt);
      /* police */
      let w = P.wanted;
      rbTick(dt);
      heliTick(dt);
      if (w > lastW) {
        let L = P.law.last,
          v = P.search.dir,
          who = P.search.who,
          d = who ? P.law.describe(who) : 'no description yet',
          r = where(),
          dr = Math.hypot(v.x, v.z) > 2 ? `, ${dirOf(v.x, v.z)}bound` : ``;
        radio(
          [
            ``,
            `Dispatch: ${L && !lastW ? L.def.label.toLowerCase() : 'trouble'}, ${r}. ${who ? 'Look for: ' + d : 'No description yet'}.`,
            `Suspect is dangerous. ${d[0].toUpperCase() + d.slice(1)}, ${r}${dr}.`,
            `All units: ${d}, ${r}${dr}. Sending air support and roadblocks.`,
            `Tactical units to ${r}. Suspect is armed and dangerous.`,
            `Every unit in Port Solana to ${r}. Stop that suspect: ${d}!`,
          ][w] || ``,
          w >= 3,
          2,
        );
      }
      if (w && lastW && lastSeen && !P.seen) {
        radio(`Lost visual on the suspect. Searching around ${where()}.`, 0, 1);
      }
      if (w && !lastSeen && P.seen && lastW === w && C.t - (C.seenSaid || -99) > 8) {
        C.seenSaid = C.t;
        let v = P.search.dir;
        radio(`Visual! Suspect ${dirOf(v.x, v.z)}bound on ${where()}.`, 1, 1);
      }
      if (!w && lastW && g.deathT === undefined) {
        radio(P.ended === 'ticket' ? 'Driver has a ticket. All units resume patrol.' : 'We lost the suspect. All units resume patrol.', 0, 2);
      }
      let un = P.units.filter(u => !u.rb && !u.v.dead).length;
      if (un > lastUnits && w && lastW && rnd() < 0.5) {
        radio(`${CALL[Math.floor(rnd() * CALL.length)]} joining the pursuit.`, 0, 0);
      }
      lastUnits = un;
      if (w && P.seen && car && (flav -= dt) <= 0) {
        flav = 13 + rnd() * 8;
        if (sp > 20) {
          radio(`Suspect doing ${Math.round(sp * 3.6)} on ${where()}!`, 0, 0);
        }
      }
      lastW = w;
      lastSeen = P.seen;
      radioTick(dt);
    } catch (x) {
      bad(x);
    }
    let ms = performance.now() - t0 + C.acc;
    C.acc = 0;
    C.ms = C.ms * 0.97 + ms * 0.03;
    C.msMax = Math.max(C.msMax, ms);
    C.last = ms;
  }
}

export { hwChase };
