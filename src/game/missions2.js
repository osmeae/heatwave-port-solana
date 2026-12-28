import { HOTLAP, GRID, hotLapRoute } from '../world/isle.js';
import * as THREE from 'three';
import { HWX } from '../core/hooks.js';
import { hwLean } from '../core/vendor-hooks.js';
import { membership, GROUPS } from '../world/physics.js';
import { Ped } from './peds.js';
import { damp, angDamp, angWrap, clamp } from '../core/utils.js';
import { MAP } from '../world/citygen.js';
import { registerSave } from '../core/save.js';
import { padLine } from './prompts.js';

function hwMis(M) {
  'use strict';

  /* ===== round-15 missions + side activities. Bundle scope: L=Vector3, gi=Mesh, Bn=Group, Ca=Cylinder, uo=Torus, So=StdMat, ii=BasicMat, Hr=BufferGeo, Ar=Float32Attr, Hi=InstancedMesh, R=Matrix4, Ht=Quat, G2=ped, Ch/Eh/bh/Th maths ===== */
  const g = M.g,
    V3 = THREE.Vector3,
    PI = Math.PI,
    TAU = PI * 2,
    rnd = Math.random,
    hyp = Math.hypot;
  const S = (HWX.mis = {
    M,
    run: null,
    act: null,
    en: [],
    cover: [],
    props: [],
    kills: 0,
    runId: 0,
    err: 0,
    errMsg: ``,
    tMax: 0,
    seed: 0,
    jobsOpen: false,
    ver: 15,
  });
  const lean = () => !!(g.engine.q && g.engine.q.hwPh) || hwLean();
  const P = () => g.player;
  /* ---------- save (part `side`, `hwm` in old saves) ---------- */
  const SV = (S.sv = {
    best: {},
    tok: [],
    jump: [],
    n: 0,
  });
  registerSave('side', {
    save: () => SV,
    reset: () => Object.assign(SV, { best: {}, tok: [], jump: [], n: 0 }),
    load: d => {
      if (d.best && typeof d.best === 'object') {
        for (let k in d.best) {
          if (Number.isFinite(d.best[k])) {
            SV.best[k] = d.best[k];
          }
        }
      }
      if (Array.isArray(d.tok)) {
        SV.tok = [...new Set(d.tok.filter(x => Number.isInteger(x) && x >= 0 && x < 200))];
      }
      if (Array.isArray(d.jump)) {
        SV.jump = [...new Set(d.jump.filter(x => typeof x === 'string'))];
      }
      SV.n = +d.n || 0;
    },
  });
  /* ---------- tiny vertex-colour mesh kit (one shared material) ---------- */
  let MAT = null;
  const mat = () =>
    MAT ||
    (MAT = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.82,
      metalness: 0.06,
    }));
  class KB {
    constructor() {
      this.p = [];
      this.n = [];
      this.c = [];
      this.t = [1, 0, 0, 0, 0];
    }
    at(x, y, z, yaw = 0) {
      this.t = [Math.cos(yaw), Math.sin(yaw), x, y, z];
      return this;
    }
    v(x, y, z) {
      let [c, s, tx, ty, tz] = this.t;
      return [tx + x * c + z * s, ty + y, tz - x * s + z * c];
    }
    nv(x, y, z) {
      let [c, s] = this.t;
      return [x * c + z * s, y, -x * s + z * c];
    }
    quad(a, b, c, d, n, col) {
      this.tri(a, b, c, n, col);
      this.tri(a, c, d, n, col);
    }
    box(x0, y0, z0, x1, y1, z1, col) {
      let c = col;
      this.quad([x0, y1, z0], [x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [0, 1, 0], shade(c, 1.08));
      this.quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1], c);
      this.quad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [0, 0, -1], shade(c, 0.9));
      this.quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [1, 0, 0], shade(c, 0.95));
      this.quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [-1, 0, 0], shade(c, 0.85));
      return this;
    }
    /* prism along z with a 2D profile in (x,y), counter-clockwise */
    prism(pts, z0, z1, col) {
      let n = pts.length;
      for (let i = 0; i < n; i++) {
        let a = pts[i],
          b = pts[(i + 1) % n],
          dx = b[0] - a[0],
          dy = b[1] - a[1],
          l = hyp(dx, dy) || 1;
        this.quad([a[0], a[1], z1], [a[0], a[1], z0], [b[0], b[1], z0], [b[0], b[1], z1], [dy / l, -dx / l, 0], shade(col, 0.9 + 0.12 * (-dx / l)));
      }
      for (let i = 1; i < n - 1; i++) {
        let a = pts[0],
          b = pts[i],
          c = pts[i + 1];
        this.tri([a[0], a[1], z1], [b[0], b[1], z1], [c[0], c[1], z1], [0, 0, 1], col);
        this.tri([a[0], a[1], z0], [c[0], c[1], z0], [b[0], b[1], z0], [0, 0, -1], shade(col, 0.9));
      }
      return this;
    }
    tri(a, b, c, n, col) {
      let k = hexc(col),
        N = this.nv(...n),
        A = this.v(...a),
        B = this.v(...b),
        C = this.v(...c),
        ux = B[0] - A[0],
        uy = B[1] - A[1],
        uz = B[2] - A[2],
        vx = C[0] - A[0],
        vy = C[1] - A[1],
        vz = C[2] - A[2];
      if ((uy * vz - uz * vy) * N[0] + (uz * vx - ux * vz) * N[1] + (ux * vy - uy * vx) * N[2] < 0) {
        let t = B;
        B = C;
        C = t;
      }
      for (let q of [A, B, C]) {
        this.p.push(...q);
        this.n.push(...N);
        this.c.push(...k);
      }
    }
    disc(r, y, seg, colf) {
      for (let i = 0; i < seg; i++) {
        let a0 = (i / seg) * TAU,
          a1 = ((i + 1) / seg) * TAU;
        this.tri([0, y, 0], [Math.sin(a1) * r, y, Math.cos(a1) * r], [Math.sin(a0) * r, y, Math.cos(a0) * r], [0, 1, 0], colf);
      }
      return this;
    }
    geo() {
      let G = new THREE.BufferGeometry();
      G.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(this.p), 3));
      G.setAttribute('normal', new THREE.Float32BufferAttribute(new Float32Array(this.n), 3));
      G.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(this.c), 3));
      G.computeBoundingSphere();
      return G;
    }
  }
  const HC = new Map();
  function hexc(h) {
    if (Array.isArray(h)) {
      return h;
    }
    let k = HC.get(h);
    if (!k) {
      let c = new THREE.Color().setHex(h);
      k = [c.r, c.g, c.b];
      HC.set(h, k);
    }
    return k;
  }
  function shade(h, f) {
    let k = hexc(h);
    return [k[0] * f, k[1] * f, k[2] * f];
  }
  /* ---------- cover props: containers, crate stacks, jersey barriers, dumpsters ---------- */
  const PROP = {
    box: (k, o) => {
      let w = o.hx,
        d = o.hz,
        c = o.col || 0x7a5a36;
      k.box(-w, 0, -d, w, o.h, d, c);
      return o;
    },
    container: (k, o) => {
      let w = o.hx,
        d = o.hz,
        h = (o.h = 2.6),
        c = o.col || 0x9b3b2a,
        r = shade(c, 0.78);
      k.box(-w, 0, -d, w, h, d, c);
      for (let i = -w + 0.35; i < w - 0.2; i += 0.62) {
        k.box(i, 0.12, -d - 0.03, i + 0.16, h - 0.12, -d, r);
        k.box(i, 0.12, d, i + 0.16, h - 0.12, d + 0.03, r);
      }
      k.box(-w - 0.05, 0, -d - 0.05, -w + 0.12, h, d + 0.05, shade(c, 0.62));
      k.box(w - 0.12, 0, -d - 0.05, w + 0.05, h, d + 0.05, shade(c, 0.62));
      k.box(-w, h - 0.08, -d - 0.05, w, h + 0.02, d + 0.05, shade(c, 0.7));
      k.box(w + 0.04, 0.3, -0.08, w + 0.07, h - 0.3, 0.08, 0x3a3a3a);
      return o;
    },
    crates: (k, o) => {
      let s = o.s || 1.15,
        c = o.col || 0x9a7444,
        b = shade(c, 0.72);
      o.hx = o.hz = s;
      o.h = s * 2;
      for (let [dx, dz, y] of [
        [-s / 2, -s / 2, 0],
        [s / 2, -s / 2, 0],
        [-s / 2, s / 2, 0],
        [s / 2, s / 2, 0],
        [-s / 2, -s / 2, s],
        [s / 2, s / 2, s],
        [s / 2, -s / 2, s],
        [-s / 2, s / 2, s],
      ]) {
        k.box(dx - s / 2 + 0.02, y, dz - s / 2 + 0.02, dx + s / 2 - 0.02, y + s - 0.03, dz + s / 2 - 0.02, c);
        k.box(dx - s / 2, y, dz - s / 2, dx + s / 2, y + 0.09, dz + s / 2, b);
        k.box(dx - s / 2, y + s - 0.12, dz - s / 2, dx + s / 2, y + s - 0.03, dz + s / 2, b);
      }
      return o;
    },
    barrier: (k, o) => {
      let l = o.hz || 1.5,
        c = o.col || 0xb9b5ab;
      o.hx = 0.32;
      o.hz = l;
      o.h = 0.95;
      k.prism(
        [
          [-0.32, 0],
          [0.32, 0],
          [0.32, 0.08],
          [0.12, 0.28],
          [0.08, 0.95],
          [-0.08, 0.95],
          [-0.12, 0.28],
          [-0.32, 0.08],
        ],
        -l,
        l,
        c,
      );
      k.box(-0.33, 0.55, -l * 0.6, 0.33, 0.62, -l * 0.2, 0xd8a21c);
      return o;
    },
    dumpster: (k, o) => {
      o.hx = 0.95;
      o.hz = 1.6;
      o.h = 1.35;
      let c = o.col || 0x2f5a3a;
      k.box(-0.95, 0.12, -1.6, 0.95, 1.25, 1.6, c);
      k.box(-1, 1.2, -1.65, 1, 1.35, 1.65, shade(c, 0.7));
      for (let x of [-0.7, 0.7]) {
        for (let zz of [-1.3, 1.3]) {
          k.box(x - 0.08, 0, zz - 0.08, x + 0.08, 0.14, zz + 0.08, 0x222222);
        }
      }
      return o;
    },
  };
  function buildProps(list) {
    let k = new KB(),
      W = g.physics.world,
      Rp = g.physics.R,
      cols = [],
      cov = [],
      ns = list.length ? nearStatic(list[0].x, list[0].z, 90) : [];
    for (let o of list) {
      let f = PROP[o.t || 'box'];
      o.yaw = o.yaw || 0;
      let k2 = new KB();
      k2.at(o.x, o.y || 0, o.z, o.yaw);
      f(k2, o);
      let sw0 = Math.abs(Math.sin(o.yaw)) > 0.7,
        ex = sw0 ? o.hz : o.hx,
        ez = sw0 ? o.hx : o.hz,
        yb = o.y || 0;
      if (ns.some(b => b.y1 > yb + 0.35 && b.y0 < yb + o.h && Math.abs(b.x - o.x) < b.hx + ex + 0.2 && Math.abs(b.z - o.z) < b.hz + ez + 0.2)) {
        o.skip = 1;
        continue;
      }
      k.p.push(...k2.p);
      k.n.push(...k2.n);
      k.c.push(...k2.c);
      let y = (o.y || 0) + o.h / 2,
        d = Rp.ColliderDesc.cuboid(o.hx, o.h / 2, o.hz)
          .setTranslation(o.x, y, o.z)
          .setRotation({
            x: 0,
            y: Math.sin(o.yaw / 2),
            z: 0,
            w: Math.cos(o.yaw / 2),
          })
          .setFriction(0.7)
          .setCollisionGroups(membership(GROUPS.STATIC, 65535));
      let c = W.createCollider(d, g.physics.staticBody);
      g.physics.handles.set(c.handle, {
        kind: 'prop',
        static: true,
      });
      cols.push(c);
      /* cover footprint as axis-aligned box (yaw 0 or 90 only matters) */
      let sw = Math.abs(Math.sin(o.yaw)) > 0.7;
      if (o.h > 0.8) {
        cov.push({
          x: o.x,
          z: o.z,
          hx: sw ? o.hz : o.hx,
          hz: sw ? o.hx : o.hz,
          h: o.h,
          y: o.y || 0,
          busy: null,
        });
      }
    }
    let m = new THREE.Mesh(k.geo(), mat());
    m.castShadow = !lean();
    m.receiveShadow = true;
    g.engine.scene.add(m);
    let rec = {
      m,
      cols,
    };
    S.props.push(rec);
    S.cover.push(...cov);
    return rec;
  }
  function eachNear(cx, cz, r, f) {
    let W = g.physics.world;
    try {
      if (W.collidersWithAabbIntersectingAabb) {
        W.collidersWithAabbIntersectingAabb(
          {
            x: cx,
            y: 60,
            z: cz,
          },
          {
            x: r,
            y: 200,
            z: r,
          },
          c => (f(c), true),
        );
        return;
      }
    } catch (e) {}
    W.forEachCollider(f);
  }
  function nearStatic(cx, cz, r) {
    let o = [],
      Rp = g.physics.R;
    try {
      eachNear(cx, cz, r, c => {
        let p = c.translation();
        if (Math.abs(p.x - cx) > r || Math.abs(p.z - cz) > r || c.shapeType() !== Rp.ShapeType.Cuboid) {
          return;
        }
        let u = g.physics.handles.get(c.handle);
        if (!u || !u.static || u.kind === 'ground' || u.kind === 'sand' || u.kind === 'curb') {
          return;
        }
        let h = c.halfExtents(),
          q = c.rotation(),
          ax = Math.abs(q.x) < 0.02 && Math.abs(q.z) < 0.02 && (Math.abs(q.y) < 0.02 || Math.abs(Math.abs(q.y) - 1) < 0.02),
          sw = Math.abs(q.x) < 0.02 && Math.abs(q.z) < 0.02 && Math.abs(Math.abs(q.y) - 0.7071) < 0.02,
          hx = h.x,
          hz = h.z;
        if (sw) {
          hx = h.z;
          hz = h.x;
        } else if (!ax) {
          hx = hz = hyp(h.x, h.z);
        }
        o.push({
          x: p.x,
          z: p.z,
          hx,
          hz,
          y0: p.y - h.y,
          y1: p.y + h.y,
          kind: u.kind,
          ax: ax || sw,
        });
      });
    } catch (e) {}
    return o;
  }
  function worldCover(cx, cz, r, y = 0) {
    let n = 0;
    for (let b of nearStatic(cx, cz, r)) {
      let h = b.y1 - b.y0;
      if (!b.ax || b.y0 > y + 0.6 || b.y0 < y - 1 || h < 1.1 || h > 16 || b.hx < 0.25 || b.hz < 0.25 || b.hx > 8 || b.hz > 8) {
        continue;
      }
      S.cover.push({
        x: b.x,
        z: b.z,
        hx: b.hx,
        hz: b.hz,
        h,
        y: b.y0,
        busy: null,
      });
      n++;
    }
    return n;
  }
  function freeAt(x, zz, y = 0, pad = 0.3) {
    for (let cv of S.cover) {
      if (Math.abs(y - cv.y) < 1.6 && Math.abs(x - cv.x) < cv.hx + pad && Math.abs(zz - cv.z) < cv.hz + pad) {
        return false;
      }
    }
    return true;
  }
  function dropProps() {
    for (let r of S.props) {
      r.m.removeFromParent();
      r.m.geometry.dispose();
      for (let c of r.cols) {
        try {
          g.physics.handles.delete(c.handle);
          g.physics.world.removeCollider(c, false);
        } catch (e) {}
      }
    }
    S.props = [];
    S.cover = [];
  }
  /* ---------- markers / beacons (reuse the mission marker shader) ---------- */
  let MK = {};
  function mkMat(name, r, gg, b) {
    return (
      MK[name] ||
      (MK[name] = (() => {
        let m = M.markerMat.clone();
        m.uniforms.uC.value = new THREE.Color(r, gg, b);
        m.uniforms.uT = M.markerMat.uniforms.uT;
        return m;
      })())
    );
  }
  function beacon(x, y, zz, kind = 'cp', scale = 1) {
    let m = new THREE.Mesh(M.cpGeo, kind === 'red' ? mkMat('red', 3.2, 0.5, 0.4) : kind === 'blue' ? mkMat('blue', 0.5, 1.6, 3.2) : M.cpMat);
    m.position.set(x, y, zz);
    m.scale.set(scale, 1, scale);
    m.renderOrder = 8;
    M.group.add(m);
    S.beacons.push(m);
    return m;
  }
  S.beacons = [];
  function dropBeacons() {
    for (let m of S.beacons) {
      m.removeFromParent();
    }
    S.beacons = [];
  }
  /* enemy tags: one instanced mesh of small downward cones */
  let TAG = null;
  const TM = new THREE.Matrix4(),
    TQ = new THREE.Quaternion();
  function tags() {
    if (!TAG) {
      let G = new THREE.CylinderGeometry(0, 0.16, 0.32, 4, 1);
      G.rotateX(PI);
      G.translate(0, 0, 0);
      TAG = new THREE.InstancedMesh(
        G,
        new THREE.MeshBasicMaterial({
          color: 0xff3a2a,
          transparent: true,
          opacity: 0.85,
          depthWrite: false,
        }),
        24,
      );
      TAG.frustumCulled = false;
      TAG.renderOrder = 9;
      TAG.count = 0;
      g.engine.scene.add(TAG);
    }
    return TAG;
  }
  /* ---------- helpers ---------- */
  const gy = (x, z, y = 40) => {
    let r = g.physics.groundY(x, z, y);
    return Number.isFinite(r) ? r : 0;
  };
  const ppos = () => {
    let p = P();
    return p.state === 'car' && p.vehicle
      ? p.vehicle.group.position
      : p.state === 'craft' && p.craft
        ? p.craft.group
          ? p.craft.group.position
          : p.craft.pos || p.renderPos
        : p.renderPos;
  };
  const fmt = s => {
    s = Math.max(0, s);
    let m = Math.floor(s / 60),
      r = s - m * 60;
    return m + ':' + (r < 10 ? '0' : ``) + r.toFixed(1);
  };
  const money = n => '$' + Math.round(n).toLocaleString('en-US');
  function los(a, b, ay = 1.5, by = 1.2) {
    let x = a.x,
      y = a.y + ay,
      zz = a.z,
      dx = b.x - x,
      dy = b.y + by - y,
      dz = b.z - zz,
      d = hyp(dx, dy, dz);
    return d < 1 || !g.physics.ray(x, y, zz, dx / d, dy / d, dz / d, d - 0.4, GROUPS.STATIC);
  }
  function quietLaw(on) {
    S.quiet = on;
  }
  /* police: shots fired during a job are not reported, and gang members are not civilians */
  function wrapLaw() {
    if (g.police.hwMis) {
      return;
    }
    g.police.hwMis = 1;
    let C0 = g.police.crime.bind(g.police);
    g.police.crime = function (e, t, n) {
      if (S.quiet && (e === 'gunfire' || e === 'explosion' || e === 'brandish' || e === 'threat' || e === 'aimcop')) {
        return;
      }
      if (n && n.hwSide && (e === 'hitped' || e === 'killped' || e === 'assault')) {
        return;
      }
      return C0(e, t, n);
    };
  }
  /* ---------- enemies: ped bodies from the existing ped/police code, with a cover-taking brain ---------- */
  const WPN = {
    pistol: {
      dmg: 7,
      cd: [0.7, 1.15],
      spr: 0.022,
      burst: 1,
      range: 34,
    },
    smg: {
      dmg: 5,
      cd: [1.1, 1.6],
      spr: 0.035,
      burst: 4,
      bcd: 0.09,
      range: 28,
    },
    shotgun: {
      dmg: 7,
      cd: [1.2, 1.7],
      spr: 0.06,
      pel: 4,
      range: 16,
    },
    rifle: {
      dmg: 8,
      cd: [0.9, 1.3],
      spr: 0.016,
      burst: 3,
      bcd: 0.13,
      range: 60,
    },
  };
  async function gang(x, zz, o = {}) {
    S.pend = (S.pend || 0) + 1;
    try {
      return await gang0(x, zz, o);
    } finally {
      S.pend--;
    }
  }
  async function gang0(x, zz, o = {}) {
    let id = S.runId,
      list =
        o.side === 'ally'
          ? g.peds.civF && g.peds.civF.length
            ? g.peds.civF
            : g.peds.civM
          : g.peds.civM && g.peds.civM.length
            ? g.peds.civM
            : ['Male_Adult_01'],
      name = o.model || list[S.seed++ % list.length],
      c;
    try {
      c = await g.lib.spawn(name);
    } catch (e) {
      return null;
    }
    if (id !== S.runId || (!S.run && !S.act)) {
      try {
        c.dispose2();
      } catch (e) {}
      return null;
    }
    let e = new Ped(g.peds, c, o.side === 'ally' ? 'ally' : 'gang'),
      y = o.y ?? gy(x, zz, 2);
    e.hwSide = o.side || 'gang';
    e.pos.set(x, y, zz);
    e.y = y;
    e.heading = o.yaw ?? 0;
    e.health = o.hp || 100;
    e.hp0 = e.health;
    e.armed = e.hwSide === 'gang';
    e.wpn = o.wpn || 'pistol';
    e.fireT = 0.6 + rnd() * 0.9;
    e.losT = rnd() * 0.3;
    e.mode = o.mode || 'hide';
    e.mT = 0;
    e.alert = !!o.alert;
    e.wake = o.wake || 22;
    e.sight = o.sight || 45;
    e.post = new V3(x, y, zz);
    e.o = o;
    e.cv = null;
    e.hwRun = id;
    e.brain = dt => {
      try {
        (o.brain || brain)(e, dt);
      } catch (x) {
        S.err++;
        S.errMsg = String((x && x.stack) || x).slice(0, 300);
      }
    };
    e.onDeath = k => {
      S.kills++;
      if (o.dead) {
        o.dead(e, k);
      }
      g.weapons.dropGun(e);
      if (e.cv) {
        e.cv.busy = null;
      }
    };
    e.onHurt = k => {
      alert(e);
      if (o.hurt) {
        o.hurt(e, k);
      }
    };
    e.onRemove = () => {
      g.weapons.dropGun(e);
      let i = S.en.indexOf(e);
      if (i >= 0) {
        S.en.splice(i, 1);
      }
    };
    e.setPose();
    g.engine.scene.add(c.root);
    g.peds.list.push(e);
    S.en.push(e);
    return e;
  }
  function alert(e) {
    if (e.alert) {
      return;
    }
    e.alert = true;
    e.mT = rnd() * 0.4;
    for (let q of S.en) {
      if (q !== e && q.alive && q.hwSide === e.hwSide && q.pos.distanceTo(e.pos) < 26 && !q.alert) {
        q.alert = true;
        q.mT = 0.3 + rnd() * 0.6;
      }
    }
  }
  function dropEnemies() {
    /* the living leave at once; on desktop the fallen stay until the ped manager tidies them away out of sight */ for (let e of [...S.en]) {
      try {
        if (e.alive || lean()) {
          g.peds.removePed(e);
        } else {
          e.brain = null;
          e.onRemove = () => g.weapons.dropGun(e);
        }
      } catch (x) {}
    }
    S.en = [];
    if (TAG) {
      TAG.count = 0;
    }
  }
  const alive = (f = 'gang') => S.en.filter(e => e.alive && e.hwSide === f);
  function tgtOf(e) {
    let v = S.vip;
    if (v && v.alive && !v.hwHide && e.hwSide === 'gang' && (e.vipT = (e.vipT || 0) - 0) <= 0) {
      let dv = v.pos.distanceTo(e.pos),
        dp = ppos().distanceTo(e.pos);
      if (dv < dp * 0.8 && dv < 30) {
        return v.pos;
      }
    }
    return ppos();
  }
  function coverSpots(cv, t, side) {
    let ux = cv.x - t.x,
      uz = cv.z - t.z,
      ul = hyp(ux, uz) || 1;
    ux /= ul;
    uz /= ul;
    let ext = Math.abs(ux) * cv.hx + Math.abs(uz) * cv.hz,
      px = -uz * side,
      pz = ux * side,
      lat = Math.abs(px) * cv.hx + Math.abs(pz) * cv.hz;
    return {
      hx: cv.x + ux * (ext + 0.75) + px * Math.min(lat * 0.5, 1.2),
      hz: cv.z + uz * (ext + 0.75) + pz * Math.min(lat * 0.5, 1.2),
      kx: cv.x + ux * (ext + 0.55) + px * (lat + 0.85),
      kz: cv.z + uz * (ext + 0.55) + pz * (lat + 0.85),
    };
  }
  function pickCover(e, t) {
    let best = null,
      bs = 1e9;
    for (let cv of S.cover) {
      if (cv.busy && cv.busy !== e && cv.busy.alive) {
        continue;
      }
      if (cv.h < 1.1 && rnd() < 0.3) {
        continue;
      }
      let d = hyp(cv.x - e.pos.x, cv.z - e.pos.z),
        dt = hyp(cv.x - t.x, cv.z - t.z);
      if (d > 28 || dt < 5 || dt > e.sight + 10) {
        continue;
      }
      let s = d + Math.max(0, 12 - dt) * 2 + (cv.h < 1.4 ? 3 : 0);
      if (s >= bs) {
        continue;
      }
      let side = 0;
      for (let sd of [1, -1]) {
        let q = coverSpots(cv, t, sd);
        if (freeAt(q.hx, q.hz, cv.y)) {
          side = sd;
          break;
        }
      }
      if (!side) {
        continue;
      }
      bs = s;
      best = cv;
      best.sd = side;
    }
    if (e.cv) {
      e.cv.busy = null;
    }
    e.cv = best;
    if (best) {
      best.busy = e;
      e.side = best.sd || 1;
    }
    return best;
  }
  function moveTo(e, dt, x, zz, sp, on = false) { // on: the point is only one on the way, no slowing down
    let dx = x - e.pos.x,
      dz = zz - e.pos.z,
      d = hyp(dx, dz);
    if (d < 0.35) {
      e.speed = damp(e.speed, 0, 9, dt);
      return d;
    }
    let mx = dx / d,
      mz = dz / d;
    if (g.physics.ray(e.pos.x, e.pos.y + 0.5, e.pos.z, mx, 0, mz, 0.8, GROUPS.STATIC)) {
      let s = e.dodge || (e.dodge = rnd() < 0.5 ? 1 : -1),
        ax = -mz * s,
        az = mx * s;
      if (g.physics.ray(e.pos.x, e.pos.y + 0.5, e.pos.z, ax, 0, az, 0.8, GROUPS.STATIC)) {
        e.dodge = -s;
        ax = -ax;
        az = -az;
      }
      mx = ax;
      mz = az;
    } else {
      e.dodge = 0;
    }
    e.steer(dt, e.pos.x + mx * 3, e.pos.z + mz * 3, on ? sp : Math.min(sp, d * 2.2 + 0.6), 10);
    unstick(e);
    return d;
  }
  function unstick(e) {
    for (let cv of S.cover) {
      if (Math.abs(e.pos.y - cv.y) > 1.5) {
        continue;
      }
      let dx = e.pos.x - cv.x,
        dz = e.pos.z - cv.z,
        ox = cv.hx + 0.4 - Math.abs(dx),
        oz = cv.hz + 0.4 - Math.abs(dz);
      if (ox > 0 && oz > 0) {
        if (ox < oz) {
          e.pos.x += Math.sign(dx || 1) * ox;
        } else {
          e.pos.z += Math.sign(dz || 1) * oz;
        }
      }
    }
  }
  function shoot(e, dt, t, d) {
    let c = e.c,
      w = WPN[e.wpn] || WPN.pistol,
      ap = new V3(t.x, t.y + (P().state === 'car' && t === ppos() ? 0.8 : 1.15), t.z);
    e.heading = angDamp(e.heading, Math.atan2(t.x - e.pos.x, t.z - e.pos.z), 9, dt);
    c.aimW = damp(c.aimW || 0, 1, 8, dt);
    c.aim = ap;
    e.speed = damp(e.speed, 0, 9, dt);
    g.weapons.placeGun(e, c, ap, true);
    if (e.burstN > 0) {
      e.burstT -= dt;
      if (e.burstT > 0) {
        return;
      }
      e.burstN--;
      e.burstT = w.bcd || 0.1;
    } else {
      e.fireT -= dt;
      if (d > w.range + 6) {
        if (e.mode !== 'push') {
          e.mode = 'push';
          e.mT = 2 + rnd() * 2;
        }
        return;
      }
      if (e.fireT > 0 || c.aimW < 0.8) {
        return;
      }
      e.fireT = w.cd[0] + rnd() * (w.cd[1] - w.cd[0]);
      e.burstN = (w.burst || 1) - 1;
      e.burstT = w.bcd || 0.1;
    }
    let h = c.bones.rhand.getWorldPosition(new V3()),
      dir = ap.clone().sub(h).normalize(),
      m = h.clone().addScaledVector(dir, 0.25);
    /* hold fire if a friend is in the way */
    let f = g.weapons.rayPeds(m, dir, d, e);
    if (f && f.ped.hwSide === e.hwSide && f.ped.alive) {
      return;
    }
    let p = P(),
      mv = p.state === 'car' && p.vehicle ? Math.abs(p.vehicle.speed) : hyp(p.vel.x, p.vel.z),
      spr = w.spr + d * 0.0016 + mv * 0.005;
    for (let i = 0; i < (w.pel || 1); i++) {
      let r = g.weapons.fire(e, m, ap, {
        damage: w.dmg,
        spread: spr,
      });
      if (r && r.what === 'world' && p.state === 'car' && t === ppos() && rnd() < 0.12) {
        p.damage(3, e, null, 'gun');
      }
    }
  }
  function brain(e, dt) {
    let p = P(),
      c = e.c;
    if ((!S.run && !S.act) || p.state === 'dead' || p.state === 'busted' || g.deathT !== undefined) {
      e.speed = damp(e.speed, 0, 6, dt);
      c.aimW = damp(c.aimW || 0, 0, 6, dt);
      g.weapons.placeGun(e, c, null, false);
      return;
    }
    let t = tgtOf(e),
      d = hyp(t.x - e.pos.x, t.z - e.pos.z);
    e.losT -= dt;
    if (e.losT <= 0) {
      e.losT = 0.28 + rnd() * 0.12;
      e.los = los(e.pos, t);
    }
    if (!e.alert) {
      e.speed = damp(e.speed, 0, 6, dt);
      c.aimW = damp(c.aimW || 0, 0, 5, dt);
      g.weapons.placeGun(e, c, null, false);
      if (e.o.face != null) {
        e.heading = angDamp(e.heading, e.o.face, 2, dt);
      }
      if (d < e.wake || (e.los && d < e.sight && (e.seeT = (e.seeT || 0) + dt) > 0.9)) {
        alert(e);
      }
      return;
    }
    e.mT -= dt;
    let w = WPN[e.wpn] || WPN.pistol;
    if (e.mode === 'hide' || e.mode === 'peek') {
      let cv = e.cv;
      if (!cv || (e.reT = (e.reT || 0) - dt) <= 0) {
        e.reT = 1.2;
        let bad = !cv || hyp(cv.x - t.x, cv.z - t.z) < 5 || hyp(cv.x - t.x, cv.z - t.z) > e.sight + 12 || hyp(cv.x - e.pos.x, cv.z - e.pos.z) > 32;
        if (bad) {
          cv = pickCover(e, t);
        }
      }
      if (!cv) {
        e.mode = 'push';
      } else {
        let sp = coverSpots(cv, t, e.side);
        if (e.mode === 'hide') {
          let r = moveTo(e, dt, sp.hx, sp.hz, 4.6);
          c.aimW = damp(c.aimW || 0, r < 1 ? 0.35 : 0, 6, dt);
          c.aim = r < 1 ? new V3(sp.kx, t.y + 1.2, sp.kz) : null;
          g.weapons.placeGun(e, c, c.aim, true);
          if (r < 0.6) {
            e.heading = angDamp(e.heading, Math.atan2(t.x - e.pos.x, t.z - e.pos.z), 6, dt);
          }
          if (r < 0.6 && e.mT <= 0) {
            e.mode = 'peek';
            e.mT = 1.3 + rnd() * 1.3;
          }
        } else {
          let r = moveTo(e, dt, sp.kx, sp.kz, 3.2);
          if (e.los && r < 2.5) {
            e.noLos = 0;
            shoot(e, dt, t, d);
          } else if (r < 1) {
            e.noLos = (e.noLos || 0) + dt;
            c.aimW = damp(c.aimW || 0, 0.6, 6, dt);
            c.aim = new V3(t.x, t.y + 1.15, t.z);
            g.weapons.placeGun(e, c, c.aim, true);
            if (e.noLos > 0.6) {
              e.noLos = 0;
              let o = coverSpots(cv, t, -e.side);
              if (
                freeAt(o.kx, o.kz, cv.y) &&
                los(
                  {
                    x: o.kx,
                    y: e.pos.y,
                    z: o.kz,
                  },
                  t,
                )
              ) {
                e.side = -e.side;
                e.mT = Math.max(e.mT, 1.5);
              } else {
                e.mode = 'push';
                e.mT = 3 + rnd() * 2;
                cv.busy = null;
                e.cv = null;
              }
            }
          } else {
            g.weapons.placeGun(e, c, null, true);
          }
          if (e.mT <= 0 && e.mode === 'peek' && e.burstN <= 0) {
            e.mode = 'hide';
            e.mT = 0.9 + rnd() * 1.4;
          }
        }
      }
    } else {
      /* push: close to firing range, strafe a bit, re-seek cover now and then */
      if (e.los && d < w.range + 4) {
        e.strafe = (e.strafe || 0) - dt;
        if (e.strafe < -1.2) {
          e.strafe = 1 + rnd() * 1.2;
        }
        if (e.strafe > 0 && e.burstN <= 0 && e.fireT > 0.35) {
          let sx = -(t.z - e.pos.z) / d,
            sz = (t.x - e.pos.x) / d,
            s = e.sd || (e.sd = rnd() < 0.5 ? 1 : -1);
          moveTo(e, dt, e.pos.x + sx * s * 2, e.pos.z + sz * s * 2, 2.2);
          c.aimW = damp(c.aimW || 0, 1, 8, dt);
          c.aim = new V3(t.x, t.y + 1.15, t.z);
          g.weapons.placeGun(e, c, c.aim, true);
        } else {
          shoot(e, dt, t, d);
        }
      } else {
        let tx = t.x,
          tz = t.z;
        if (!e.los && d > 6 && S.path) {
          /* follow a breadcrumb toward the target */ let b = S.path;
          tx = b.x;
          tz = b.z;
        }
        moveTo(e, dt, tx, tz, d > 12 ? 4.8 : 2.6);
        c.aimW = damp(c.aimW || 0, 0, 6, dt);
        g.weapons.placeGun(e, c, null, true);
      }
      if (e.mT <= 0 && S.cover.length && !(e.los && d < w.range + 4)) {
        e.mT = 2 + rnd() * 2;
        e.mode = 'hide';
        e.cv = null;
      }
    }
  }
  /* VIP (escort) brain: follow the player's trail, keep close, ride along in the player's car */
  function vipBrain(e, dt) {
    let p = P(),
      c = e.c;
    if (e.hwHide) {
      let v = p.vehicle;
      if (!v || p.state !== 'car') {
        e.hwHide = false;
        e.onRoad = false;
        let q = v ? v.doorWorld(-1) : p.renderPos;
        e.pos.set(q.x, gy(q.x, q.z, (q.y || 0) + 2), q.z);
        e.y = e.pos.y;
      } else {
        e.pos.set(v.group.position.x, -30, v.group.position.z);
        e.onRoad = true;
        e.crossY = -30;
        e.y = -30;
        return;
      }
    }
    if (p.state === 'car' && p.vehicle && p.vehicle.group.position.distanceTo(e.pos) < 7 && Math.abs(p.vehicle.speed) < 3) {
      e.hwHide = true;
      g.hud.notify(`${e.o.name || 'She'} climbs in.`);
      return;
    }
    let tr = S.trail,
      tp = p.renderPos,
      d = hyp(tp.x - e.pos.x, tp.z - e.pos.z),
      gx = tp.x,
      gz = tp.z;
    if (tr && tr.length) {
      while (tr.length > 1 && hyp(tr[0].x - e.pos.x, tr[0].z - e.pos.z) < 1.4) {
        tr.shift();
      }
      let b = tr[0];
      if (d > 3) {
        gx = b.x;
        gz = b.z;
      }
    }
    let sp = d > 17 ? 6.4 : d > 9 ? 4.6 : d > 4.5 ? 2.4 : 0; // keeps up with somebody who runs
    if (sp > 0) {
      moveTo(e, dt, gx, gz, sp, d > 9);
    } else {
      e.speed = damp(e.speed, 0, 7, dt);
      e.heading = angDamp(e.heading, Math.atan2(tp.x - e.pos.x, tp.z - e.pos.z), 3, dt);
    }
  }
  /* ---------- mission flow helpers ---------- */
  function obj(a, html) {
    a.obj = a.back ? '<b>Get back</b> to the fight, or you lose it.' : html;
  }
  function newRun() {
    S.runId++;
    S.kills = 0;
    S.trail = null;
    S.vip = null;
    S.path = null;
  }
  function clean() {
    S.runId++;
    quietLaw(false);
    dropEnemies();
    dropProps();
    dropBeacons();
    S.vip = null;
    S.trail = null;
    if (S.boat) {
      S.boat.m.removeFromParent();
      S.boat = null;
    }
    if (S.pad) {
      S.pad.removeFromParent();
      S.pad.geometry.dispose();
      S.pad = null;
    }
    if (S.rings) {
      S.rings.forEach(r => r.removeFromParent());
      S.rings = null;
    }
  }
  function marksBase(a) {
    let t = [];
    if (a.target) {
      t.push({
        x: a.target.x,
        y: a.targetY,
        z: a.target.z,
        kind: a.targetKind || 'checkpoint',
      });
    }
    for (let e of S.en) {
      if (e.alive) {
        if (e.hwSide === 'gang') {
          if (e.alert || a.showAll) {
            t.push({
              x: e.pos.x,
              z: e.pos.z,
              kind: 'hwfoe',
            });
          }
        } else {
          t.push({
            x: e.pos.x,
            z: e.pos.z,
            kind: 'hwally',
          });
        }
      }
    }
    if (S.boat) {
      t.push({
        x: S.boat.x,
        z: S.boat.z,
        kind: 'hwfoe',
      });
    }
    return t;
  }
  function stdRun(o) {
    return {
      start(Mm, a) {
        newRun();
        S.run = a;
        try {
          o.start(a);
        } catch (x) {
          S.err++;
          S.errMsg = String(x.stack || x).slice(0, 300);
        }
      },
      update(Mm, a, dt) {
        if (S.run !== a) {
          S.run = a;
        }
        if (a.st === 0 && a.target) { // not begun yet: whoever goes far away has changed their mind (else the job would block all others)
          let D = hyp(ppos().x - a.target.x, ppos().z - a.target.z);
          a.w0 ??= D;
          if (D > a.w0 + 180) {
            return Mm.fail('You walked away from the job.');
          }
        }
        let t0 = performance.now();
        try {
          return o.update(a, dt);
        } catch (x) {
          S.err++;
          S.errMsg = String(x.stack || x).slice(0, 300);
          return Mm.fail('Something went wrong.');
        } finally {
          let ms = performance.now() - t0;
          if (ms > S.tMax) {
            S.tMax = ms;
            S.tMaxAt = a.def.id + ':' + a.st;
          }
        }
      },
      marks(Mm, a) {
        return (o.marks || marksBase)(a);
      },
      clean(Mm, a, failed) {
        try {
          if (o.clean) {
            o.clean(a, failed);
          }
        } catch (x) {}
        S.run = null;
        clean();
      },
    };
  }
  const ringOf = (cx, cz, r, n, y0) =>
    [...Array(n)].map((_, i) => {
      let a = (i / n) * TAU + 0.4;
      return [cx + Math.sin(a) * r, cz + Math.cos(a) * r];
    });
  /* scan the static colliders once for flat roofs (used by the sniper and heli jobs) */
  let ROOFS = null;
  function roofs() {
    if (ROOFS) {
      return ROOFS;
    }
    ROOFS = [];
    let W = g.physics.world,
      Rp = g.physics.R;
    try {
      W.forEachCollider(c => {
        let u = g.physics.handles.get(c.handle);
        if (!u || u.kind !== 'building' || c.shapeType() !== Rp.ShapeType.Cuboid) {
          return;
        }
        let q = c.rotation();
        if (Math.abs(q.y) > 0.01 && Math.abs(Math.abs(q.y) - 1) > 0.01) {
          return;
        }
        let p = c.translation(),
          h = c.halfExtents();
        if (h.x < 7 || h.z < 7 || h.y < 4) {
          return;
        }
        let top = p.y + h.y,
          r = g.physics.ray(p.x, top + 60, p.z, 0, -1, 0, 80, 65535);
        if (!r || Math.abs(top + 60 - r.toi - top) > 0.6) {
          return;
        }
        ROOFS.push({
          x: p.x,
          z: p.z,
          top,
          hx: h.x,
          hz: h.z,
        });
      });
    } catch (e) {}
    return ROOFS;
  }
  /* =================== NEW MISSIONS (labels 4-11) =================== */
  const N = (d, p) => (lean() ? p : d);
  function wave(list, o = {}) {
    for (let q of list) {
      gang(q[0], q[1], {
        wpn: q[2] || 'pistol',
        face: q[3],
        ...o,
        ...(q[4] || {}),
      });
    }
  }
  function inZone(p, c, r) {
    return hyp(p.x - c.x, p.z - c.z) < r;
  }
  function leftZone(a, c, r, msg) {
    let d = hyp(ppos().x - c.x, ppos().z - c.z);
    if (d > r) {
      M.fail(msg);
      return true;
    }
    a.back = d > r * 0.75; // obj() says so
    return false;
  }
  function giveGun(id, ammo) {
    try {
      HWX.arsenal.give(P(), id, ammo);
    } catch (e) {}
  }
  /* --- 4. Saltline Docks: clear the crew off the west docks --- */
  const DOCK = {
    x: -774,
    z: 70,
  };
  const dockRun = stdRun({
    start(a) {
      quietLaw(true);
      worldCover(DOCK.x, DOCK.z, 48);
      buildProps([
        {
          t: 'crates',
          x: -774,
          z: 56,
          s: 1,
        },
        {
          t: 'barrier',
          x: -773,
          z: 70,
          hz: 1.5,
        },
        {
          t: 'crates',
          x: -775,
          z: 86,
          s: 1,
        },
        {
          t: 'dumpster',
          x: -754,
          z: 58,
        },
        {
          t: 'barrier',
          x: -755,
          z: 84,
          hz: 1.5,
          yaw: PI / 2,
        },
        {
          t: 'crates',
          x: -793,
          z: 76,
          s: 1,
        },
        {
          t: 'barrier',
          x: -774,
          z: 36,
          hz: 1.5,
          yaw: PI / 2,
        },
      ]);
      let w1 = [
        [-773, 60, 'pistol', PI * 0.75],
        [-776, 78, 'smg', PI / 2],
        [-756, 52, 'pistol', PI / 2],
        [-792, 70, 'pistol', PI / 2],
        [-774, 96, 'smg', PI],
        [-756, 92, 'shotgun', PI],
      ];
      a.total = N(10, 7);
      a.w = 1;
      wave(w1.slice(0, N(6, 4)));
      a.st = 0;
      a.timeLeft = undefined;
      a.target = new V3(DOCK.x, 0, DOCK.z);
      a.targetKind = 'checkpoint';
      obj(a, 'Head to the <b>west docks</b> and clear out the Saltline crew.');
    },
    update(a, dt) {
      if (leftZone(a, DOCK, 230, 'You abandoned the docks.')) {
        return;
      }
      let n = alive().length,
        left = a.total - S.kills;
      if (a.st === 0 && (hyp(ppos().x - DOCK.x, ppos().z - DOCK.z) < 45 || S.kills || S.en.some(e => e.alert))) {
        a.st = 1;
        a.target = null;
        a.showAll = true; // from here on the map shows them all
      }
      if (a.w === 1 && S.kills >= N(3, 2) && n <= N(3, 2)) {
        a.w = 2;
        g.hud.subtitle('More of them are coming up from the <b>south pier</b>!', 4);
        wave(
          [
            [-774, 24, 'smg'],
            [-790, 28, 'pistol'],
            [-756, 26, 'rifle'],
          ].slice(0, N(3, 2)),
          {
            alert: true,
            mode: 'hide',
          },
        );
      }
      if (a.w === 2 && S.kills >= a.total - 1 && n === 0) {
        a.w = 3;
        g.hud.subtitle('<b>Teo Varga</b> himself steps out. Take him down.', 5);
        gang(-774, 104, {
          wpn: 'shotgun',
          hp: 220,
          alert: true,
          mode: 'hide',
          model: g.peds.civM && g.peds.civM[0],
        });
      }
      obj(a, a.st ? `Saltline crew left: <b>${Math.max(0, left)}</b>` : 'Head to the <b>west docks</b> and clear out the Saltline crew.');
      if (a.w === 3 && S.kills >= a.total && n === 0) {
        giveGun('rifle', 60);
        return M.pass();
      }
    },
  });
  /* --- 5. High Ground: sniper job from a rooftop --- */
  const PLZ = {
    x: -97,
    z: -407,
  };
  function perchFor(c) {
    let best = null,
      bs = 1e9,
      W = g.physics.world,
      Rp = g.physics.R,
      B = [];
    try {
      eachNear(c.x, c.z, 160, cl => {
        let u = g.physics.handles.get(cl.handle);
        if (!u || u.kind !== 'building' || cl.shapeType() !== Rp.ShapeType.Cuboid) {
          return;
        }
        let q = cl.rotation();
        if (Math.abs(q.y) > 0.01 && Math.abs(Math.abs(q.y) - 1) > 0.01) {
          return;
        }
        let p = cl.translation(),
          h = cl.halfExtents(),
          top = p.y + h.y;
        if (top < 8 || top > 62 || h.x < 5 || h.z < 5) {
          return;
        }
        let d = hyp(p.x - c.x, p.z - c.z);
        if (d < 160) {
          B.push({
            x: p.x,
            z: p.z,
            hx: h.x,
            hz: h.z,
            top,
          });
        }
      });
    } catch (e) {}
    for (let r of B) {
      for (let i = 0; i <= 6; i++) {
        for (let j = 0; j <= 6; j++) {
          let x = r.x - r.hx + 1.2 + ((2 * r.hx - 2.4) * i) / 6,
            zz = r.z - r.hz + 1.2 + ((2 * r.hz - 2.4) * j) / 6,
            d = hyp(x - c.x, zz - c.z);
          if (d < 45 || d > 125) {
            continue;
          }
          let k = g.physics.ray(x, r.top + 60, zz, 0, -1, 0, 80, 65535);
          if (!k || Math.abs(r.top + 60 - k.toi - r.top) > 0.4) {
            continue;
          }
          let pe = {
            x,
            y: r.top,
            z: zz,
          };
          if (
            !los(
              pe,
              {
                x: c.x,
                y: gy(c.x, c.z, 3),
                z: c.z,
              },
              1.7,
              1,
            )
          ) {
            continue;
          }
          let s = Math.abs(d - 70) + Math.abs(r.top - 20) * 0.7;
          if (s >= bs) {
            continue;
          }
          /* stairs: the street spot straight out from the nearest edge of this block */
          let base = null,
            ex = [
              [r.x - r.hx - 2.2, zz, x - (r.x - r.hx)],
              [r.x + r.hx + 2.2, zz, r.x + r.hx - x],
              [x, r.z - r.hz - 2.2, zz - (r.z - r.hz)],
              [x, r.z + r.hz + 2.2, r.z + r.hz - zz],
            ].sort((a, b) => a[2] - b[2]);
          for (let [bx, bz] of ex) {
            let y = gy(bx, bz, 4);
            if (y < 1.2 && !g.physics.ray(bx, y + 0.4, bz, 0, 1, 0, 2.5, GROUPS.STATIC)) {
              base = {
                x: bx,
                z: bz,
                y,
              };
              break;
            }
          }
          if (!base) {
            continue;
          }
          bs = s;
          best = {
            x,
            z: zz,
            y: r.top + 0.1,
            yaw: Math.atan2(c.x - x, c.z - zz),
            base,
            top: r.top,
          };
        }
      }
    }
    return best;
  }
  S.exitPad = null;
  const sniperRun = stdRun({
    start(a) {
      quietLaw(true);
      let pc = (a.perch = perchFor(PLZ));
      if (!pc) {
        let q = g.respawnPoint(new V3(PLZ.x + 62, 0, PLZ.z + 12)),
          y = gy(q.x, q.z, 3);
        a.perch = {
          x: q.x,
          z: q.z,
          y: y + 0.1,
          top: y,
          yaw: Math.atan2(PLZ.x - q.x, PLZ.z - q.z),
          base: {
            x: q.x,
            z: q.z,
            y,
          },
        };
      }
      a.st = 0;
      a.target = new V3(a.perch.base.x, 0, a.perch.base.z);
      a.targetKind = 'checkpoint';
      beacon(a.perch.base.x, a.perch.base.y, a.perch.base.z, 'cp', 0.32);
      a.tg = [];
      let spots = [
          [0, 0],
          [2.2, 1.4],
          [-1.8, 1.6],
        ],
        gd = [
          [4.5, -3],
          [-4, -3.5],
        ];
      for (let i = 0; i < 3; i++) {
        let [x, zz] = spots[i];
        gang(PLZ.x + x, PLZ.z + zz, {
          brain: tgtBrain,
          face: Math.atan2(-x, -zz),
          hp: 90,
          showAll: 1,
          dead: () => {
            a.alarm = true;
          },
          hurt: () => {
            a.alarm = true;
          },
        }).then(e => e && ((e.vipT = 1), a.tg.push(e)));
      }
      for (let [x, zz] of gd.slice(0, N(2, 1))) {
        gang(PLZ.x + x, PLZ.z + zz, {
          brain: tgtBrain,
          face: 0,
          hurt: () => {
            a.alarm = true;
          },
          dead: () => {
            a.alarm = true;
          },
        });
      }
      obj(a, 'Take the <b>service stairs</b> up to the rooftop.');
    },
    update(a, dt) {
      let p = P(),
        pc = a.perch;
      S.sniperAlarm = a.alarm;
      if (a.st === 0) {
        if (p.state === 'foot' && hyp(p.renderPos.x - pc.base.x, p.renderPos.z - pc.base.z) < 2.2) {
          if (HWX.curtain) HWX.curtain.take();
          p.teleport(new V3(pc.x, pc.y, pc.z), pc.yaw);
          g.cam.yaw = pc.yaw;
          g.cam.pitch = 0.08;
          a.st = 1;
          a.timeLeft = 90;
          a.target = new V3(PLZ.x, 0, PLZ.z);
          dropBeacons();
          let own = p.hwOwn && p.hwOwn.has('sniper');
          giveGun('sniper', own ? 5 : 10);
          try {
            HWX.arsenal.equip(p, 'sniper');
          } catch (e) {}
          g.hud.subtitle('Three <b>lieutenants</b> are meeting in the plaza. Scope in (' + (g.input.device === 'touch' ? '<b>AIM</b>' : '<b>right mouse</b>') + ') and take them out before they scatter.', 7);
        } else {
          obj(a, 'Take the <b>service stairs</b> up to the rooftop.');
        }
        return;
      }
      let tg = a.tg.filter(e => e.alive);
      if (a.tg.length === 3 && !tg.length) {
        S.exitPad = {
          top: {
            x: pc.x,
            y: pc.y,
            z: pc.z,
          },
          base: pc.base,
          t: 150,
        };
        return M.pass();
      }
      for (let e of tg) {
        if (hyp(e.pos.x - PLZ.x, e.pos.z - PLZ.z) > 80) {
          return M.fail('A lieutenant got away.');
        }
      }
      obj(a, a.alarm ? `They are running! Lieutenants left: <b>${tg.length}</b>` : `Lieutenants left: <b>${tg.length}</b>. Scope in and fire.`);
    },
    clean(a, failed) {
      if (failed && a.st >= 1 && a.perch) {
        S.exitPad = {
          top: {
            x: a.perch.x,
            y: a.perch.y,
            z: a.perch.z,
          },
          base: a.perch.base,
          t: 150,
        };
      }
    },
  });
  function tgtBrain(e, dt) {
    let c = e.c;
    c.aimW = damp(c.aimW || 0, 0, 6, dt);
    g.weapons.placeGun(e, c, null, false);
    if (!S.sniperAlarm) {
      e.speed = damp(e.speed, 0, 6, dt);
      if (e.o.face != null) {
        e.heading = angDamp(e.heading, e.o.face + Math.sin(e.t * 0.7 + e.pos.x) * 0.4, 2, dt);
      }
      return;
    }
    if (!e.esc) {
      let a = Math.atan2(e.pos.x - PLZ.x, e.pos.z - PLZ.z) + (rnd() - 0.5) * 0.8;
      e.esc = {
        x: e.pos.x + Math.sin(a) * 120,
        z: e.pos.z + Math.cos(a) * 120,
      };
    }
    moveTo(e, dt, e.esc.x, e.esc.z, 4.7);
  }
  /* --- 6. The Witness: escort on foot (or by car) --- */
  const DINER = {
      x: -230.5,
      z: -88,
    },
    HOTEL = {
      x: -181.1,
      z: -207.6,
    };
  const witRun = stdRun({
    start(a) {
      quietLaw(true);
      S.trail = [];
      a.st = 1; // begun at once: any way to the hotel is fine, as long as she is not left behind
      a.d0 = hyp(DINER.x - HOTEL.x, DINER.z - HOTEL.z);
      a.amb = 0;
      a.farT = 0;
      gang(DINER.x, DINER.z - 1.6, {
        side: 'ally',
        hp: 150,
        brain: vipBrain,
        name: 'Inez',
        dead: () => {
          a.vipDead = true;
        },
      }).then(e => {
        if (e) {
          S.vip = e;
          a.vip = e;
        }
      });
      a.target = new V3(HOTEL.x, 0, HOTEL.z);
      a.targetKind = 'checkpoint';
      beacon(HOTEL.x, gy(HOTEL.x, HOTEL.z, 3), HOTEL.z, 'cp', 0.4);
      obj(a, 'Walk <b>Inez</b> to the <b>Hotel Mirador</b>. She follows you.');
    },
    update(a, dt) {
      let p = P(),
        v = a.vip;
      if (a.vipDead) {
        return M.fail('Inez is dead.');
      }
      if (!v) {
        return;
      }
      let pp = p.renderPos,
        tr = S.trail;
      if (p.state === 'foot' && (!tr.length || hyp(pp.x - tr[tr.length - 1].x, pp.z - tr[tr.length - 1].z) > 1.5)) {
        tr.push({
          x: pp.x,
          z: pp.z,
        });
        if (tr.length > 200) {
          tr.shift();
        }
      }
      let vp = v.hwHide && p.vehicle ? p.vehicle.group.position : v.pos,
        dv = hyp(vp.x - ppos().x, vp.z - ppos().z);
      a.farT = dv > 60 ? a.farT + dt : 0;
      if (a.farT > 6) {
        return M.fail('You left Inez behind.');
      }
      let prog = 1 - hyp(vp.x - HOTEL.x, vp.z - HOTEL.z) / a.d0;
      let amb = k => {
        let dx = HOTEL.x - vp.x,
          dz = HOTEL.z - vp.z,
          l = hyp(dx, dz) || 1,
          ux = dx / l,
          uz = dz / l,
          n = N(3, 2);
        for (let i = 0; i < n; i++) {
          let s = (i - (n - 1) / 2) * 7,
            q = g.respawnPoint(new V3(vp.x + ux * 30 - uz * s, 0, vp.z + uz * 30 + ux * s));
          gang(q.x, q.z, {
            alert: true,
            mode: 'push',
            wpn: i === 1 ? 'smg' : 'pistol',
          });
        }
        g.hud.subtitle(k ? 'Another car of them! Keep <b>Inez</b> covered.' : '<b>Ambush!</b> Saltline gunmen ahead. Protect Inez.', 4);
      };
      if (a.amb === 0 && prog > 0.28) {
        a.amb = 1;
        amb(0);
      }
      if (a.amb === 1 && prog > 0.62 && alive().length === 0 && !S.pend) {
        a.amb = 2;
        amb(1);
      }
      obj(
        a,
        dv > 40
          ? 'Go back for <b>Inez</b>!'
          : alive().length
            ? `Protect <b>Inez</b>: gunmen left <b>${alive().length}</b>`
            : 'Lead <b>Inez</b> to the <b>Hotel Mirador</b>.' + (v.hwHide ? " She's in your car." : ``),
      );
      if (hyp(vp.x - HOTEL.x, vp.z - HOTEL.z) < 5.5 && !alive().filter(e => e.pos.distanceTo(vp) < 25).length) {
        if (v.hwHide) {
          if (p.state === 'car' && Math.abs(p.vehicle.speed) < 2) {
            return M.pass();
          }
          obj(a, 'Stop at the hotel door to let <b>Inez</b> out.');
        } else {
          return M.pass();
        }
      }
    },
  });
  /* --- 7. Tide Runner: boat chase out of the marina --- */
  const BOATR = [
    [700, 300],
    [820, 520],
    [760, 760],
    [650, 560],
    [700, 200],
    [860, -80],
    [780, -420],
    [650, -250],
    [700, 40],
  ];
  function sBoat() {
    let k = new KB();
    k.at(0, 0, 0, 0);
    k.prism(
      [
        [-1.1, 0.55],
        [-1.2, 0.2],
        [-0.5, -0.35],
        [0, -0.48],
        [0.5, -0.35],
        [1.2, 0.2],
        [1.1, 0.55],
      ],
      -3.2,
      2.6,
      0xeeeeea,
    );
    k.prism(
      [
        [-0.6, 0.55],
        [-0.2, -0.1],
        [0.2, -0.1],
        [0.6, 0.55],
      ],
      2.6,
      3.6,
      0xeeeeea,
    );
    k.box(-1.12, 0.42, -3.2, 1.12, 0.5, 3.6, 0x1f7c8c);
    k.box(-1.05, 0.55, -3.1, 1.05, 0.6, 2.6, 0xd9d2c3);
    k.box(-0.5, 0.6, -0.8, 0.5, 1.35, 0.2, 0x2a2e33);
    k.box(-0.55, 1.35, -0.15, 0.55, 1.75, 0.12, 0x223344);
    k.box(-0.3, 0.4, -3.7, 0.3, 1.3, -3.2, 0x18191b);
    return k.geo();
  }
  const boatRun = stdRun({
    start(a) {
      quietLaw(true);
      let m = new THREE.Mesh(sBoat(), mat());
      m.castShadow = !lean();
      g.engine.scene.add(m);
      S.boat = {
        m,
        x: 640,
        z: 140,
        yaw: 0,
        sp: 0,
        wi: 0,
        hp: 1,
      };
      a.st = 0;
      a.meter = 0;
      a.wait = 0;
      gang(640, 140, {
        brain: pilotBrain,
        face: 0,
        hp: 80,
        dead: () => {
          a.pilotDead = true;
        },
        showAll: 1,
      });
      obj(a, 'Grab a fast boat at the <b>marina</b> (the Marlin or the Skipjet).');
      a.target = new V3(600, 0, 90);
      a.targetKind = 'checkpoint';
    },
    marks(a) {
      let t = [];
      if (a.st === 0) {
        t.push({
          x: 600,
          z: 90,
          kind: 'checkpoint',
        });
      }
      if (S.boat) {
        if (a.st && !a.inB) { // no boat yet: the way to one, the courier is only a sign
          t.push({ x: 600, z: 90, kind: 'checkpoint' });
        }
        t.push({
          x: S.boat.x,
          z: S.boat.z,
          kind: a.st && a.inB ? 'checkpoint' : 'hwfoe',
        });
      }
      return t;
    },
    update(a, dt) {
      let p = P(),
        b = S.boat,
        inB = (a.inB = p.state === 'craft' && p.craft && p.craft.isBoat);
      stepBoat(b, dt, a);
      if (a.st === 0) {
        a.wait += dt;
        if (inB || a.wait > 45) {
          a.st = 1;
          a.timeLeft = 150;
          b.sp = 0.1;
          g.hud.subtitle('The courier hits the throttle! <b>Stay close</b> to fill the catch meter, or shoot the pilot.', 6);
        } else {
          return obj(a, 'Grab a fast boat at the <b>marina</b> (the Marlin or the Skipjet).');
        }
      }
      if (a.pilotDead) {
        b.dead = 1;
        if (b.sp < 2) {
          return M.pass();
        }
        return obj(a, 'The pilot is down. The boat is drifting...');
      }
      let bp = inB
          ? {
              x: p.craft.x,
              z: p.craft.z,
            }
          : ppos(),
        d = hyp(bp.x - b.x, bp.z - b.z);
      if (inB && d < 22) {
        a.meter += dt / 4;
      } else {
        a.meter = Math.max(0, a.meter - dt / 14);
      }
      if (inB && d < 3.5) {
        let ux = (b.x - bp.x) / (d || 1),
          uz = (b.z - bp.z) / (d || 1);
        b.x += ux * (3.5 - d);
        b.z += uz * (3.5 - d);
      }
      if (a.meter >= 1) {
        if (!a.pilotDead) {
          b.dead = 1;
        }
        return M.pass();
      }
      if (d > 250) {
        return M.fail('The courier got away.');
      }
      obj(
        a,
        !inB
          ? 'Get in a <b>boat</b> and chase the courier.'
          : d < 22
            ? `Stay with it! Catch <b>${Math.round(a.meter * 100)}%</b>`
            : `Chase the <b>speedboat</b> (${Math.round(d)} m). Catch <b>${Math.round(a.meter * 100)}%</b>`,
      );
    },
  });
  function stepBoat(b, dt, a) {
    if (!b) {
      return;
    }
    let tgt = BOATR[b.wi % BOATR.length],
      dx = tgt[0] - b.x,
      dz = tgt[1] - b.z,
      d = hyp(dx, dz);
    if (d < 30) {
      b.wi++;
    }
    let want = b.dead ? 0 : a.st >= 1 ? 14.5 : 0,
      ang = angWrap(Math.atan2(dx, dz) - b.yaw);
    b.yaw += clamp(ang, -0.65 * dt, 0.65 * dt);
    b.sp = damp(b.sp, want * (1 - Math.min(Math.abs(ang), 1) * 0.35), b.dead ? 0.6 : 1.2, dt);
    b.x += Math.sin(b.yaw) * b.sp * dt;
    b.z += Math.cos(b.yaw) * b.sp * dt;
    b.x = Math.max(b.x, 612);
    let sy = HWX.water && HWX.water.surfaceY ? HWX.water.surfaceY(b.x, b.z) : MAP.seaY;
    if (!Number.isFinite(sy)) {
      sy = MAP.seaY;
    }
    b.y = sy;
    let t = performance.now() / 1e3;
    b.m.position.set(b.x, sy + 0.05 + Math.sin(t * 2.1) * 0.06, b.z);
    b.m.rotation.set(-Math.min(b.sp, 15) * 0.012 + Math.sin(t * 1.7) * 0.02, b.yaw, Math.sin(t * 1.3) * 0.03, 'YXZ');
  }
  function pilotBrain(e, dt) {
    let b = S.boat;
    if (!b) {
      return;
    }
    let c = e.c,
      ox = -0.2,
      oz = -0.4;
    e.pos.set(b.x + Math.cos(b.yaw) * ox + Math.sin(b.yaw) * oz, b.y + 0.6, b.z - Math.sin(b.yaw) * ox + Math.cos(b.yaw) * oz);
    e.y = e.pos.y;
    e.onRoad = true;
    e.crossY = e.pos.y;
    e.heading = b.yaw;
    e.speed = 0;
    c.aimW = 0;
    g.weapons.placeGun(e, c, null, false);
  }
  /* --- 8. Sky Drop: helicopter delivery to a rooftop pad --- */
  function heliOf() {
    let hs = (HWX.heli && HWX.heli.list) || [];
    return hs
      .slice()
      .sort((p, q) => hyp(p.group.position.x - 61, p.group.position.z - 376) - hyp(q.group.position.x - 61, q.group.position.z - 376))[0];
  }
  function padRoof(h) {
    let o = {
        x: h ? h.group.position.x : 61,
        z: h ? h.group.position.z : 376,
      },
      best = null,
      bs = 1e9;
    for (let r of roofs()) {
      if (r.top < 22 || r.top > 75 || r.hx < 9 || r.hz < 9) {
        continue;
      }
      let d = hyp(r.x - o.x, r.z - o.z);
      if (d < 350 || d > 800) {
        continue;
      }
      let s = Math.abs(d - 560);
      if (s < bs) {
        bs = s;
        best = r;
      }
    }
    return best;
  }
  const heliRun = stdRun({
    start(a) {
      a.h = heliOf();
      a.st = 0;
      if (!a.h) {
        a.noHeli = 1;
        return;
      }
      let h = a.h;
      if ((h.health <= 0 || h.dead || (!h.pilot && hyp(h.group.position.x - h.home.x, h.group.position.z - h.home.z) > 150)) && h.reset) {
        h.reset();
      }
      let r = (a.roof = padRoof(h) || {
        x: -25.7,
        z: -234.1,
        top: 66.5,
        hx: 20,
        hz: 16,
      });
      let k = new KB();
      k.at(r.x, r.top + 0.03, r.z, 0);
      k.disc(6.2, 0, 24, 0x3a3d42);
      k.disc(5.6, 0.04, 24, 0xd8a21c);
      k.disc(5.2, 0.08, 24, 0x3a3d42);
      k.box(-1.6, 0.08, -2, -1, 0.12, 2, 0xeeeeee);
      k.box(1, 0.08, -2, 1.6, 0.12, 2, 0xeeeeee);
      k.box(-1, 0.08, -0.3, 1, 0.12, 0.3, 0xeeeeee);
      S.pad = new THREE.Mesh(k.geo(), mat());
      g.engine.scene.add(S.pad);
      beacon(r.x, r.top, r.z, 'blue', 0.9);
      a.target = new V3(h.group.position.x, 0, h.group.position.z);
      a.targetKind = 'checkpoint';
      obj(a, 'Get in the <b>Hawkline</b> helicopter in Heron Park.');
    },
    update(a, dt) {
      if (a.noHeli) {
        return M.fail('No helicopter available.');
      }
      let p = P(),
        h = a.h,
        r = a.roof,
        inH = p.state === 'craft' && p.craft === h;
      if (h.health <= 0 || h.dead || h.drowned) {
        return M.fail('The helicopter is wrecked.');
      }
      if (a.st === 0) {
        if (inH) {
          a.st = 1;
          a.timeLeft = 160;
          a.target = new V3(r.x, 0, r.z);
          a.targetY = r.top;
          g.hud.subtitle('Fly the cold-box to the <b>blue beacon</b> on the clinic tower and land on the pad.', 6);
        } else {
          return obj(a, 'Get in the <b>Hawkline</b> helicopter in Heron Park.');
        }
      }
      if (!inH) {
        a.outT = (a.outT || 0) + dt;
        if (a.outT > 40 || hyp(p.renderPos.x - h.group.position.x, p.renderPos.z - h.group.position.z) > 160) {
          return M.fail('You abandoned the helicopter.');
        }
        return obj(a, 'Get back in the <b>helicopter</b>.');
      }
      a.outT = 0;
      let q = h.group.position,
        d = hyp(q.x - r.x, q.z - r.z),
        onPad = d < 7 && Math.abs(q.y - r.top) < 3.2 && h.agl < 1.2 && h.speed < 2.5;
      a.padT = onPad ? (a.padT || 0) + dt : 0;
      if (a.padT > 1.2) {
        return M.pass();
      }
      obj(a, d < 40 ? 'Land on the <b>pad</b>. Gently.' : `Fly to the <b>blue beacon</b> (${Math.round(d)} m).`);
    },
  });
  /* --- 9. Red-Eye Run: plane rings over the city, land back at the airfield --- */
  const RING0 = [
    [-1420, 80],
    [-1020, 330],
    [-620, 440],
    [-250, 610],
    [120, 460],
    [-180, 230],
    [-560, 120],
  ];
  function ringAlt(x, zz) {
    let m = 0;
    for (let i = -2; i <= 2; i++) {
      for (let j = -2; j <= 2; j++) {
        let r = g.physics.ray(x + i * 30, 400, zz + j * 30, 0, -1, 0, 420, GROUPS.STATIC);
        if (r) {
          m = Math.max(m, 400 - r.toi);
        }
      }
    }
    return Math.max(70, m + 45);
  }
  const planeRun = stdRun({
    start(a) {
      let pl = (a.pl = HWX.planes && HWX.planes[0]);
      a.st = 0;
      if (!pl) {
        a.none = 1;
        return;
      }
      if ((pl.dead || pl.health <= 0 || (!pl.pilot && hyp(pl.pos.x - pl.spot.x, pl.pos.z - pl.spot.z) > 150)) && pl.reset) {
        pl.reset();
      }
      a.rings = RING0.map(([x, zz]) => ({
        x,
        z: zz,
        y: ringAlt(x, zz),
      }));
      S.rings = [];
      let RM = new THREE.MeshBasicMaterial({
          color: 0xffd84a,
          transparent: true,
          opacity: 0.85,
          depthWrite: false,
        }),
        RG = new THREE.TorusGeometry(16, 0.8, 6, 28);
      a.rings.forEach((r, i) => {
        let n = a.rings[i + 1] || {
            x: -900,
            z: -120,
          },
          p = a.rings[i - 1] || {
            x: -1200,
            z: -120,
          },
          m = new THREE.Mesh(RG, RM);
        m.position.set(r.x, r.y, r.z);
        m.rotation.y = Math.atan2(n.x - p.x, n.z - p.z);
        m.visible = false;
        m.renderOrder = 8;
        g.engine.scene.add(m);
        S.rings.push(m);
      });
      S.rings.rm = [RM, RG];
      a.target = new V3(pl.pos.x, 0, pl.pos.z);
      a.targetKind = 'checkpoint';
      obj(a, 'Get in the <b>Gull 200</b> on the apron.');
    },
    marks(a) {
      let t = [];
      if (a.st === 0 && a.pl) {
        t.push({
          x: a.pl.pos.x,
          z: a.pl.pos.z,
          kind: 'checkpoint',
        });
      } else if (a.st === 1) {
        let r = a.rings[a.ri];
        if (r) {
          t.push({
            x: r.x,
            y: r.y,
            z: r.z,
            kind: 'checkpoint',
          });
        }
      } else if (a.st === 2) {
        let w = HWX.airport && HWX.airport.runway;
        t.push({
          x: w ? (w.x0 + w.x1) / 2 : -1210,
          z: w ? w.z : -120,
          kind: 'checkpoint',
        });
      }
      return t;
    },
    update(a, dt) {
      if (a.none) {
        return M.fail('No plane available.');
      }
      let p = P(),
        pl = a.pl,
        inP = p.state === 'craft' && p.craft === pl;
      if (pl.dead || pl.health <= 0) {
        return M.fail('The plane is wrecked.');
      }
      if (a.st === 0) {
        if (inP) {
          a.st = 1;
          a.ri = 0;
          a.timeLeft = 300;
          S.rings.forEach((m, i) => (m.visible = i < 2));
          g.hud.subtitle('Take off and fly through the <b>yellow rings</b>, then land back on the runway.', 6);
        } else {
          return obj(a, 'Get in the <b>Gull 200</b> on the apron.');
        }
      }
      if (!inP) {
        if (a.st >= 1 && pl.mode === 'air') {
          return M.fail('You bailed out of the plane.');
        }
        a.outT = (a.outT || 0) + dt;
        if (a.outT > 40) {
          return M.fail('You abandoned the plane.');
        }
        return obj(a, 'Get back in the <b>plane</b>.');
      }
      a.outT = 0;
      if (a.st === 1) {
        let r = a.rings[a.ri],
          d = hyp(pl.pos.x - r.x, pl.pos.y - r.y, pl.pos.z - r.z);
        if (d < 21) {
          g.audio.play('checkpoint', {});
          S.rings[a.ri].visible = false;
          a.ri++;
          a.timeLeft += 8;
          if (a.ri < S.rings.length) {
            S.rings[a.ri].visible = true;
            if (S.rings[a.ri + 1]) {
              S.rings[a.ri + 1].visible = true;
            }
          }
          if (a.ri >= a.rings.length) {
            a.st = 2;
            g.hud.subtitle('Now bring it down on the <b>runway</b> at Solana Airfield.', 5);
          }
        }
        return obj(a, `Fly through ring <b>${Math.min(a.ri + 1, a.rings.length)}</b> of ${a.rings.length} (${Math.round(d)} m).`);
      }
      let w = (HWX.airport && HWX.airport.runway) || {
          x0: -1520,
          x1: -900,
          z: -120,
          w: 45,
        },
        on = pl.mode !== 'air' && pl.pos.x > w.x0 - 20 && pl.pos.x < w.x1 + 40 && Math.abs(pl.pos.z - w.z) < (w.w || 45) / 2 + 8;
      if (on && pl.vel.length() < 8) {
        return M.pass();
      }
      obj(a, on ? 'Brake to a stop.' : 'Land on the <b>runway</b>.');
    },
  });
  /* --- 10. Last Level: getaway out of the underground car park --- */
  const LOCK = {
      x: 164,
      z: -500,
    },
    CPF = -3.6;
  const getRun = stdRun({
    start(a) {
      quietLaw(true);
      a.st = 0;
      let bay = { x: -197, z: 95, yaw: -PI / 2 };
      if (M.mine(bay.x, bay.z, 5)) { // the player has parked his own car there: the next free bay of this level
        let L = g.traffic.parkedSpots.filter(s => s.hwY !== undefined && !M.mine(s.x, s.z, 5)).sort((q, r) => hyp(q.x - bay.x, q.z - bay.z) - hyp(r.x - bay.x, r.z - bay.z));
        if (L.length) bay = { x: L[0].x, z: L[0].z, yaw: L[0].yaw };
      }
      M.clearAt(bay.x, bay.z, 4.5);
      let v = g.vehicles.spawn('suv', bay.x, CPF + 0.05, bay.z, bay.yaw, {
        paint: '#2b2f33',
      });
      v.mission = true;
      a.car = v;
      buildProps([
        {
          t: 'crates',
          x: -229.85,
          z: 103,
          y: CPF,
          s: 1,
        },
        {
          t: 'crates',
          x: -213.65,
          z: 119,
          y: CPF,
          s: 1,
        },
        {
          t: 'barrier',
          x: -213.65,
          z: 87,
          y: CPF,
          hz: 1.4,
        },
        {
          t: 'crates',
          x: -237.95,
          z: 87,
          y: CPF,
          s: 1,
        },
      ]);
      wave(
        [
          [-238, 111, 'pistol', PI / 2],
          [-242, 80, 'smg', PI / 2],
          [-221, 126, 'pistol', PI],
        ].slice(0, N(3, 2)),
        {
          y: CPF + 0.02,
          wake: 16,
          sight: 30,
        },
      );
      a.target = new V3(bay.x, 0, bay.z);
      a.targetKind = 'car';
      obj(a, 'Go down to <b>level -1</b> of the car park and steal the <b>armoured SUV</b>.');
    },
    marks(a) {
      let t = marksBase(a);
      if (a.car && !a.inCar && !a.car.dead) {
        t.push({
          x: a.car.group.position.x,
          z: a.car.group.position.z,
          kind: 'car',
        });
      }
      return t;
    },
    update(a, dt) {
      let p = P(),
        v = a.car;
      if (a.st === 0) {
        if (p.vehicle === v) {
          a.st = 1;
          a.timeLeft = 240;
          a.target = new V3(LOCK.x, 0, LOCK.z);
          a.targetKind = 'checkpoint';
          beacon(LOCK.x, 0.05, LOCK.z, 'cp', 0.9);
          for (let e of S.en) {
            alert(e);
          }
          quietLaw(false);
          g.police.crime('mission', v.group.position, 2);
          g.hud.subtitle("The SUV has a tracker. Get out of the car park, <b>lose the cops</b> and park in Mara's lockup.", 6);
        } else {
          return obj(a, 'Go down to <b>level -1</b> of the car park and steal the <b>armoured SUV</b>.');
        }
      }
      if (p.vehicle !== v) {
        return obj(a, 'Get back in the <b>SUV</b>.');
      }
      let d = hyp(v.group.position.x - LOCK.x, v.group.position.z - LOCK.z);
      if (d < 7 && Math.abs(v.speed) < 4) {
        if (g.police.wanted > 0) {
          return obj(a, '<b>Lose the cops</b> before you park in the lockup.');
        }
        return M.pass(Math.round(12e3 * clamp(v.health / 1e3, 0.5, 1)));
      }
      obj(
        a,
        g.police.wanted > 0
          ? `Lose the cops and drive to the <b>lockup</b> (${Math.round(d)} m).`
          : `Drive to the <b>lockup</b> on Sabal Avenue (${Math.round(d)} m).`,
      );
    },
  });
  /* --- 11. Turf War: hold the plaza against three waves --- */
  const TURF = {
    x: -330,
    z: -593.5,
  };
  const turfRun = stdRun({
    start(a) {
      quietLaw(true);
      a.wv = 0;
      a.next = 3;
      a.left = 0;
      worldCover(TURF.x, TURF.z, 40);
      buildProps([
        {
          t: 'barrier',
          x: -336,
          z: -585,
          hz: 1.5,
        },
        {
          t: 'barrier',
          x: -322,
          z: -600,
          hz: 1.5,
          yaw: PI / 2,
        },
        {
          t: 'crates',
          x: -343,
          z: -602,
        },
        {
          t: 'crates',
          x: -317,
          z: -583,
        },
        {
          t: 'dumpster',
          x: -330,
          z: -610,
          yaw: PI / 2,
        },
        {
          t: 'barrier',
          x: -352,
          z: -592,
          hz: 1.5,
        },
        {
          t: 'barrier',
          x: -308,
          z: -594,
          hz: 1.5,
        },
        {
          t: 'crates',
          x: -345,
          z: -578,
          s: 1,
        },
        {
          t: 'crates',
          x: -312,
          z: -608,
          s: 1,
        },
      ]);
      obj(a, 'Hold the plaza. First wave in <b>3</b>...');
    },
    update(a, dt) {
      if (leftZone(a, TURF, 95, 'You gave up the plaza.')) {
        return;
      }
      let n = alive().length;
      if (a.next > 0) {
        a.next -= dt;
        if (a.next <= 0) {
          a.wv++;
          let dirs = [
              [0, 1],
              [1, 0],
              [0, -1],
              [-1, 0],
            ],
            cnt = [0, N(4, 3), N(5, 4), N(5, 4)][a.wv];
          for (let i = 0; i < cnt; i++) {
            let [dx, dz] = dirs[(i + a.wv) % 4],
              s = (i % 2 ? 1 : -1) * (3 + i * 2),
              x = TURF.x + dx * 36 - dz * s,
              zz = TURF.z + dz * 36 + dx * s;
            gang(x, zz, {
              alert: true,
              mode: 'hide',
              wpn: ['pistol', 'smg', 'pistol', 'shotgun', 'rifle'][i % 5],
              sight: 60,
            });
          }
          a.spawnT = 0;
          g.hud.subtitle(`Wave <b>${a.wv}</b> of 3: here they come!`, 3);
        } else {
          return obj(a, `Hold the plaza. Wave <b>${a.wv + 1}</b> in <b>${Math.ceil(a.next)}</b>...`);
        }
      }
      if (n === 0 && !S.pend && a.wv > 0 && a.spawnT > 1.5) {
        if (a.wv >= 3) {
          P().armor = 100;
          return M.pass();
        }
        a.next = 6;
        a.spawnT = 0;
        return;
      }
      a.spawnT = (a.spawnT || 0) + dt;
      obj(a, `Wave <b>${a.wv}</b> of 3: Saltline gunmen left <b>${n}</b>`);
    },
  });
  const NEWDEFS = [
    {
      id: 'docks',
      label: '4',
      title: 'SALTLINE DOCKS',
      x: -731.5,
      z: 136,
      reward: 12e3,
      run: dockRun,
      intro:
        '<b>Mara Quell</b> (fixer): "Teo Varga\'s Saltline crew took over the west docks and they\'re squeezing my drivers. Clear them out." Containers make good cover.',
    },
    {
      id: 'highground',
      label: '5',
      title: 'HIGH GROUND',
      x: -66,
      z: -392,
      reward: 9e3,
      run: sniperRun,
      intro:
        '<b>Mara</b>: "Three Saltline lieutenants meet in the plaza on 7th Street. Take the service stairs up to a rooftop and end the meeting from there."',
    },
    {
      id: 'witness',
      label: '6',
      title: 'THE WITNESS',
      x: -226,
      z: -87.5,
      reward: 1e4,
      run: witRun,
      intro:
        '<b>Inez Roca</b> saw the crew torch a warehouse. Walk her from the diner to the <b>Hotel Mirador</b>, where the lawyers wait. The crew will try to stop you.',
    },
    {
      id: 'tiderunner',
      label: '7',
      title: 'TIDE RUNNER',
      x: 530,
      z: 98,
      reward: 11e3,
      run: boatRun,
      intro: '<b>Captain Odile Marsh</b>: "A Saltline courier is running cash out of the marina on a speedboat. Take a fast boat and run him down."',
    },
    {
      id: 'skydrop',
      label: '8',
      title: 'SKY DROP',
      x: 50,
      z: 368,
      reward: 1e4,
      run: heliRun,
      intro:
        '<b>Dr. Lena Abara</b>: "This cold-box of medicine has to reach the clinic roof downtown before it spoils. The Hawkline is the only way up."',
    },
    {
      id: 'redeye',
      label: '9',
      title: 'RED-EYE RUN',
      x: -908,
      z: -100,
      reward: 14e3,
      run: planeRun,
      intro:
        '<b>Mara</b>: "A courier pouch has to cross the city by air. Fly the Gull 200 through the signal rings and land back at Solana Airfield."',
    },
    {
      id: 'lastlevel',
      label: '10',
      title: 'LAST LEVEL',
      x: -283,
      z: 50,
      reward: 12e3,
      run: getRun,
      intro:
        '<b>Mara</b>: "Teo\'s crew stashed an armoured SUV on level -1 of the car park. Steal it, shake everyone off and park it in my lockup on Sabal Avenue."',
    },
    {
      id: 'turf',
      label: '11',
      title: 'TURF WAR',
      x: -330,
      z: -578,
      reward: 13e3,
      run: turfRun,
      intro: 'The Saltline crew wants the <b>plaza on 5th Street</b> for their corner. Hold it against three waves. Use the barriers for cover.',
    },
  ];
  for (let d of NEWDEFS) {
    M.defs.push(d);
  }
  S.defs = NEWDEFS;
  /* =================== SIDE ACTIVITIES (repeatable, best scores saved) =================== */
  const RANGE = {
      x: 404.5,
      z: 99,
    },
    RT = [
      [440, 88],
      [446, 104],
      [454, 94],
      [460, 110],
      [468, 86],
      [474, 100],
      [482, 92],
      [488, 108],
    ];
  const RACES = {
    race1: {
      name: 'Solana Circuit',
      x: 289,
      z: 104,
      par: [55, 66, 80],
      pay: [2e3, 1200, 600],
      route: [
        [285, 40],
        [285, -80],
        [285, -200],
        [160, -200],
        [20, -200],
        [20, -80],
        [20, 40],
        [20, 160],
        [160, 160],
        [285, 160],
        [289, 104],
      ],
    },
    race2: {
      name: 'Dockside Dash',
      x: -736,
      z: -700,
      par: [62, 74, 90],
      pay: [2400, 1400, 700],
      route: [
        [-740, -560],
        [-740, -320],
        [-590, -320],
        [-590, -80],
        [-590, 160],
        [-740, 160],
        [-740, 400],
        [-740, 640],
      ],
    },
  };
  RACES.race3 = { name: 'Speedway Hot Lap', ...HOTLAP, par: [66, 76, 90], pay: [2600, 1500, 700], route: hotLapRoute(), track: 1 };
  const ACTS = [
    {
      id: 'range',
      name: 'Shooting Range',
      ic: 'R',
      col: '#e0563a',
      x: RANGE.x,
      z: RANGE.z,
      foot: 1,
      desc: 'Hit the pop-up targets in 45 s',
    },
    {
      id: 'race1',
      name: 'Street Race: Solana Circuit',
      ic: '⚑',
      col: '#3aa0e0',
      x: RACES.race1.x,
      z: RACES.race1.z,
      car: 1,
      desc: 'Time trial. Stop in the light with any car',
    },
    {
      id: 'race2',
      name: 'Street Race: Dockside Dash',
      ic: '⚑',
      col: '#3aa0e0',
      x: RACES.race2.x,
      z: RACES.race2.z,
      car: 1,
      desc: 'Time trial. Stop in the light with any car',
    },
    { id: 'gp', name: 'Solana Grand Prix', ic: '⚑', col: '#ff5a2a', x: GRID.x, z: GRID.z, car: 1, desc: 'Three laps against five racers. Stop in the light with a car' },
    { id: 'race3', name: 'Speedway Hot Lap', ic: '⚑', col: '#3aa0e0', x: HOTLAP.x, z: HOTLAP.z, car: 1, desc: 'One lap against the clock. Stop in the light with a car' },
    {
      id: 'courier',
      name: 'Courier Shift',
      ic: 'C',
      col: '#3ac27a',
      x: 330,
      z: 45,
      car: 1,
      desc: 'Parcels against the clock. Stop in the light with a car',
    },
    {
      id: 'ramp1',
      name: 'Gang Sweep: Havana',
      ic: '!',
      col: '#c23a3a',
      x: -520,
      z: 288,
      foot: 1,
      desc: 'Take out gang members in 60 s',
    },
    {
      id: 'ramp2',
      name: 'Gang Sweep: Midtown',
      ic: '!',
      col: '#c23a3a',
      x: 100,
      z: -568,
      foot: 1,
      desc: 'Take out gang members in 60 s',
    },
  ];
  S.acts = ACTS;
  let AM = [];
  const actMat = a =>
    mkMat('a_' + a.id, ...(a.id === 'range' ? [3.2, 1.1, 0.6] : a.car ? [0.6, 1.8, 3.2] : a.id === 'courier' ? [0.6, 3, 1.4] : [3.2, 0.5, 0.5]));
  function actMarkers(show) {
    for (let m of AM) {
      m.visible = show;
    }
  }
  function buildActMarkers() {
    for (let a of ACTS) {
      let m = new THREE.Mesh(a.car ? M.cpGeo : M.markerGeo, actMat(a));
      m.position.set(a.x, a.car ? 0.05 : 0.16, a.z);
      if (a.car) {
        m.scale.set(0.6, 0.5, 0.6);
      }
      m.renderOrder = 8;
      M.group.add(m);
      AM.push(m);
    }
  }
  function hideMissionMarkers() {
    for (let e of M.markerMeshes) {
      e.removeFromParent();
    }
    M.markerMeshes = [];
  }
  function startAct(d) {
    let p = P();
    newRun();
    let A = (S.act = {
      def: d,
      t: 0,
      score: 0,
      obj: ``,
    });
    M.hwAct = {
      def: {
        id: 'act',
      },
      obj: ``,
      stage: 0,
    };
    hideMissionMarkers();
    actMarkers(false);
    M.dropMark();
    M.next = null;
    g.audio.play('checkpoint', {});
    g.hud.big(d.name.toUpperCase(), 'Side job' + (SV.best[d.id] != null ? ` · best ${bestTxt(d.id)}` : ``), true);
    try {
      AST[d.id].start(A);
    } catch (x) {
      S.err++;
      S.errMsg = String(x.stack || x).slice(0, 300);
    }
  }
  function endAct(ok, msg, sub) {
    let A = S.act;
    if (!A) {
      return;
    }
    try {
      if (AST[A.def.id].end) {
        AST[A.def.id].end(A);
      }
    } catch (x) {}
    S.act = null;
    M.hwAct = null;
    clean();
    g.hud.timer(null);
    if (ok) {
      g.hud.big(msg, sub || ``, true);
    } else if (msg) { // (without a word when another game is loaded)
      const t = String(msg).replace(/[.!]+$/, ''), why = t.charAt(0).toUpperCase() + t.slice(1).toLowerCase();
      g.hud.big('MISSION FAILED', /^job (over|failed)$/i.test(t) && sub ? sub : why + '.' + (sub ? ' ' + sub : ``), false);
      g.hud.timers.big = setTimeout(() => g.hud.big(null), 4200);
      if (g.deathT === undefined) {
        g.audio.play('wasted', { vol: 0.35 });
      }
    }
    if (ok) {
      g.audio.play('mission_pass', {});
    }
    for (let d of ACTS) {
      d.wait = true;
    }
    setTimeout(() => {
      if (!(M.active || S.act)) {
        M.refreshMarkers();
        actMarkers(true);
      }
    }, 3500);
    g.persist();
  }
  S.endAct = endAct; // loading another save ends a side job quietly
  function bestTxt(id) {
    let b = SV.best[id];
    return b == null ? '-' : id.startsWith('race') ? fmt(b) : id === 'gp' ? ['', '1st', '2nd', '3rd', '4th', '5th', '6th'][b] : String(b);
  }
  function setBest(id, v, lower) {
    let b = SV.best[id],
      nb = b == null || (lower ? v < b : v > b);
    if (nb) {
      SV.best[id] = v;
    }
    return nb;
  }
  function pay(n) {
    n = Math.round(n);
    P().money += n;
    return n;
  }
  const API = { endAct, setBest, pay, fmt, quietLaw, bestTxt };
  const AST = {
    range: {
      start(A) {
        let p = P(),
          W = HWX.arsenal.W,
          cur = W[p.weapon];
        if (!cur || cur.kind !== 'gun') {
          if (p.hwOwn && p.hwOwn.has('pistol')) {
            HWX.arsenal.equip(p, 'pistol');
          } else {
            giveGun('pistol', 36);
          }
        }
        let id = p.weapon,
          a = p.hwA && p.hwA[id];
        if (a && W[id]) {
          a.reserve = Math.min(W[id].max, a.reserve + W[id].clip * 3);
        }
        buildRange();
        quietLaw(true); // nobody calls the police because of the shots at the range
        A.timeLeft = 45;
        A.spawnT = 0.8;
        A.hits = 0;
        A.shots = 0;
        for (let t of S.range.t) {
          t.up = 0;
          t.a = 0;
        }
        g.hud.subtitle('Shoot the <b>targets</b> on the beach as they pop up. Centre hits score more.', 5);
      },
      update(A, dt) {
        let p = P();
        A.timeLeft -= dt;
        g.hud.timer(Math.max(0, A.timeLeft));
        if (hyp(p.renderPos.x - RANGE.x, p.renderPos.z - RANGE.z) > 14 || p.state !== 'foot') {
          return endAct(false, 'RANGE ABANDONED', 'Stay at the stand.');
        }
        let R = S.range,
          up = R.t.filter(t => t.up > 0);
        A.spawnT -= dt;
        if (A.spawnT <= 0 && up.length < (A.timeLeft < 15 ? 4 : 3)) {
          A.spawnT = 0.45 + rnd() * 0.6;
          let c = R.t.filter(t => t.up <= 0 && t.cd <= 0);
          if (c.length) {
            c = c[Math.floor(rnd() * c.length)];
            c.up = A.timeLeft < 15 ? 1.5 : 2.1;
          }
        }
        for (let t of R.t) {
          t.cd -= dt;
          if (t.up > 0) {
            t.up -= dt;
            if (t.up <= 0) {
              t.cd = 0.5;
            }
          }
          t.a = damp(t.a, t.up > 0 ? 1 : 0, 14, dt);
          t.g.rotation.z = ((1 - t.a) * -PI) / 2;
        }
        for (let q of g.peds.list) {
          if (q.role === 'civ' && q.alive && q.pos.x > 410 && q.pos.x < 495 && q.pos.z > 80 && q.pos.z < 118) {
            q.pos.z = q.pos.z < 99 ? 79.5 : 118.5;
            if (q.flee) {
              q.flee(new V3(450, 0, 99), 6);
            }
          }
        }
        A.obj = `<b>RANGE</b> score <b>${A.score}</b> · hits ${A.hits} · best ${bestTxt('range')}`;
        if (A.timeLeft <= 0) {
          let nb = setBest('range', A.score),
            m = pay(A.score * 2);
          return endAct(true, `RANGE: ${A.score} POINTS`, (nb && A.score ? 'New best! ' : ``) + `+${money(m)}`);
        }
      },
      hit(A, t0, pt) {
        let R = S.range;
        A.shots++;
        for (let t of R.t) {
          if (t.up <= 0 || t.a < 0.7) {
            continue;
          }
          let c = t.c,
            dx = pt.x - t0.x;
          if (Math.abs(dx) < 1e-4) {
            continue;
          }
          let s = (c.x - t0.x) / dx;
          if (s < 0 || s > 1.02) {
            continue;
          }
          let y = t0.y + (pt.y - t0.y) * s,
            zz = t0.z + (pt.z - t0.z) * s,
            r = hyp(y - c.y, zz - c.z);
          if (r < 0.56) {
            let pts = r < 0.12 ? 25 : r < 0.3 ? 15 : 10;
            A.score += pts;
            A.hits++;
            t.up = 0;
            t.cd = 0.6;
            g.audio.play('bullet_metal', {
              pos: c,
            });
            if (g.hud.hitMarker) {
              g.hud.hitMarker(true);
            }
            if (g.fx && g.fx.sparks) {
              g.fx.sparks(new V3(c.x - 0.05, y, zz), 3);
            }
            return;
          }
        }
      },
    },
    race1: raceAct('race1'),
    race2: raceAct('race2'),
    race3: raceAct('race3'),
    // the race against others is made in features/west/grandprix.js
    gp: { start: (A) => HWX.west.gp.start(A, API), update: (A, dt) => HWX.west.gp.update(A, dt, API), end: () => HWX.west.gp.end() },
    courier: {
      start(A) {
        A.n = 0;
        A.cash = 0;
        A.outT = 0;
        nextDrop(A);
        g.hud.subtitle('Deliver parcels to the <b>yellow markers</b>. Each drop adds time.', 5);
      },
      update(A, dt) {
        let p = P(),
          v = p.vehicle;
        A.timeLeft -= dt;
        g.hud.timer(Math.max(0, A.timeLeft));
        if (p.state !== 'car') {
          A.outT += dt;
          if (A.outT > 15) {
            return endShift(A, 'You left the car.');
          }
        } else {
          A.outT = 0;
        }
        if (v && v.dead) {
          return endShift(A, 'The car is wrecked.');
        }
        if (A.timeLeft <= 0) {
          return endShift(A);
        }
        let d = A.drop;
        if (v && hyp(v.group.position.x - d.x, v.group.position.z - d.z) < 6.5 && Math.abs(v.speed) < 5) {
          A.n++;
          let m = pay(100 + 25 * A.n);
          A.cash += m;
          g.audio.play('checkpoint', {});
          g.hud.notify(`Parcel ${A.n} delivered +${money(m)}`);
          nextDrop(A);
          A.timeLeft = Math.min(A.timeLeft, 240); // time saved up may not make the shift endless
        }
        A.obj = `<b>COURIER</b> parcels <b>${A.n}</b> · next drop ${Math.round(hyp(ppos().x - d.x, ppos().z - d.z))} m · best ${bestTxt('courier')}`;
      },
    },
    ramp1: rampAct(),
    ramp2: rampAct(),
  };
  function endShift(A, why) {
    let nb = setBest('courier', A.n);
    endAct(
      A.n > 0,
      `SHIFT OVER: ${A.n} PARCEL${A.n === 1 ? `` : 'S'}`,
      (why ? why + ' ' : ``) + (nb && A.n ? 'New best! ' : ``) + `+${money(A.cash)}`,
    );
  }
  function nextDrop(A) {
    let p = ppos(),
      bs = g.city.blocks,
      c = null;
    for (let k = 0; k < 40 && !c; k++) {
      let b = bs[Math.floor(rnd() * bs.length)],
        cx = (b.x0 + b.x1) / 2,
        cz = (b.z0 + b.z1) / 2,
        d = hyp(cx - p.x, cz - p.z);
      if (d < 140 || d > 460) {
        continue;
      }
      let q = g.respawnPoint(new V3(cx, 0, cz));
      c = {
        x: q.x,
        z: q.z,
        d,
      };
    }
    if (!c) {
      c = {
        x: 20,
        z: 40,
        d: 300,
      };
    }
    A.drop = c;
    A.timeLeft = (A.timeLeft > 0 ? A.timeLeft : 0) + c.d / 10.5 + 12;
    dropBeacons();
    beacon(c.x, 0.05, c.z, 'cp', 0.6);
    A.target = c;
  }
  function raceAct(id) {
    let R = RACES[id];
    return {
      start(A) {
        A.ci = 0;
        A.go = 3.2;
        A.el = 0;
        A.outT = 0;
        A.timeLeft = undefined;
        g.hud.subtitle(`<b>${R.name}</b>: drive through the checkpoints as fast as you can.`, 4);
        showCp(A, R);
      },
      update(A, dt) {
        let p = P(),
          v = p.vehicle;
        if (A.go > 0) {
          let k = Math.ceil(A.go);
          A.go -= dt;
          let k2 = Math.ceil(A.go);
          if (k2 !== k) {
            if (k2 > 0) {
              g.hud.big(String(k2), ``, true);
            } else {
              g.hud.big('GO!', ``, true);
            }
            g.audio.play('checkpoint', {});
          }
          A.obj = `<b>${R.name.toUpperCase()}</b> get ready...`;
          return;
        }
        A.el += dt;
        g.hud.timer(A.el);
        if (p.state !== 'car') {
          A.outT += dt;
          if (A.outT > 10) {
            return endAct(false, 'RACE ABANDONED', 'You left the car.');
          }
        } else {
          A.outT = 0;
        }
        if (v && v.dead) {
          return endAct(false, 'RACE OVER', 'The car is wrecked.');
        }
        if (A.el > R.par[2] * 2.2) {
          return endAct(false, 'RACE OVER', 'Too slow.');
        }
        let c = R.route[A.ci];
        if (v && hyp(v.group.position.x - c[0], v.group.position.z - c[1]) < 11) {
          A.ci++;
          g.audio.play('checkpoint', {});
          if (A.ci >= R.route.length) {
            let t = A.el,
              m = t <= R.par[0] ? 0 : t <= R.par[1] ? 1 : t <= R.par[2] ? 2 : 3,
              nb = setBest(id, +t.toFixed(2), true),
              cash = pay(m < 3 ? R.pay[m] : 200);
            return endAct(
              true,
              ['GOLD', 'SILVER', 'BRONZE', 'FINISHED'][m] + ' · ' + fmt(t),
              (nb ? 'New best! ' : ``) + `+${money(cash)} · gold ${fmt(R.par[0])}`,
            );
          }
          showCp(A, R);
        }
        A.obj = `<b>${R.name.toUpperCase()}</b> checkpoint <b>${A.ci + 1}</b>/${R.route.length} · best ${bestTxt(id)}`;
      },
    };
  }
  function showCp(A, R) {
    dropBeacons();
    let c = R.route[A.ci];
    beacon(c[0], 0.05, c[1], 'cp', 1.2);
    let n = R.route[A.ci + 1];
    if (n) {
      beacon(n[0], 0.05, n[1], 'blue', 0.5);
    }
    A.target = {
      x: c[0],
      z: c[1],
    };
  }
  function rampAct() {
    return {
      start(A) {
        quietLaw(true);
        A.timeLeft = 60;
        A.spT = 0;
        giveGun('smg', 150);
        try {
          HWX.arsenal.equip(P(), 'smg');
        } catch (e) {}
        g.hud.subtitle('<b>GANG SWEEP!</b> Take out as many Saltline gang members as you can. Each kill adds a second.', 5);
        A.k0 = 0;
      },
      update(A, dt) {
        let p = P();
        A.timeLeft -= dt;
        g.hud.timer(Math.max(0, A.timeLeft));
        if (S.kills > A.k0) {
          let b = Math.min(S.kills - A.k0, Math.max(0, 25 - (A.bonus || 0)));
          A.timeLeft += b;
          A.bonus = (A.bonus || 0) + b;
          A.k0 = S.kills;
        }
        A.spT -= dt;
        let n = alive().length + (S.pend || 0);
        if (A.spT <= 0 && n < N(5, 3) && A.timeLeft > 3) {
          A.spT = 0.7;
          let a = rnd() * TAU,
            r = 24 + rnd() * 14,
            q = g.respawnPoint(new V3(p.renderPos.x + Math.sin(a) * r, 0, p.renderPos.z + Math.cos(a) * r));
          gang(q.x, q.z, {
            alert: true,
            mode: 'push',
            wpn: rnd() < 0.3 ? 'smg' : 'pistol',
            hp: 80,
          });
        }
        A.obj = `<b>GANG SWEEP</b> kills <b>${S.kills}</b> · best ${bestTxt(A.def.id)}`;
        if (A.timeLeft <= 0) {
          let k = S.kills,
            nb = setBest(A.def.id, k),
            m = pay(k * 80);
          return endAct(k > 0, `GANG SWEEP: ${k} DOWN`, (nb && k ? 'New best! ' : ``) + `+${money(m)}`);
        }
      },
    };
  }
  /* ---------- the range (built the first time, then kept: it is cheap) ---------- */
  function buildRange() {
    if (S.range) {
      return;
    }
    let k = new KB(),
      t = [],
      G = new THREE.Group();
    let BG = null;
    for (let [x, zz] of RT) {
      let y = gy(x, zz, 4);
      k.at(x, y, zz, 0);
      k.box(-0.06, 0, -0.06, 0.06, 0.85, 0.06, 0x6b4a2e);
      let grp = new THREE.Group();
      grp.position.set(x, y + 0.85, zz);
      if (!BG) {
        let b = new KB();
        b.at(0, 0, 0, 0); /* board in the y-z plane facing -x */
        for (let [r, c] of [
          [0.56, 0xf2efe6],
          [0.38, 0xc8352a],
          [0.2, 0xf2efe6],
          [0.08, 0xc8352a],
        ]) {
          for (let i = 0; i < 20; i++) {
            let a0 = (i / 20) * TAU,
              a1 = ((i + 1) / 20) * TAU,
              o = -0.02 - (0.56 - r) * 0.08;
            b.tri([o, 0.56, 0], [o, 0.56 + Math.cos(a0) * r, Math.sin(a0) * r], [o, 0.56 + Math.cos(a1) * r, Math.sin(a1) * r], [-1, 0, 0], c);
          }
        }
        b.box(0.0, 0, -0.04, 0.03, 0.56, 0.04, 0x3a3a3a);
        BG = b.geo();
      }
      let m = new THREE.Mesh(BG, mat());
      grp.add(m);
      G.add(grp);
      t.push({
        g: grp,
        c: new V3(x - 0.03, y + 0.85 + 0.56, zz),
        up: 0,
        a: 0,
        cd: 0,
      });
    }
    k.at(RANGE.x + 3.2, gy(RANGE.x + 3.2, RANGE.z, 3), RANGE.z, 0);
    k.box(-0.25, 0, -3, 0.25, 1.05, 3, 0x6b4a2e);
    k.box(-0.3, 1.05, -3.05, 0.3, 1.12, 3.05, 0xd9d2c3);
    let base = new THREE.Mesh(k.geo(), mat());
    base.receiveShadow = true;
    G.add(base);
    g.engine.scene.add(G);
    S.range = {
      G,
      t,
    };
  }
  function wrapFire() {
    HWX.shot = (p, o, pt, what) => {
      try {
        if (p !== g.player) {
          return;
        }
        if (S.act && S.act.def.id === 'range') {
          AST.range.hit(S.act, o, pt);
        }
        for (let e of S.en) {
          if (e.alive && !e.alert && e.hwSide === 'gang' && (e.pos.distanceTo(p.renderPos) < 45 || e.pos.distanceTo(pt) < 12)) {
            alert(e);
          }
        }
        if (S.run && S.run.def && S.run.def.id === 'highground' && hyp(pt.x - PLZ.x, pt.z - PLZ.z) < 9) {
          S.run.alarm = true;
        }
      } catch (x) {}
    };
  }
  /* ---------- stunt jumps: permanent ramps ---------- */
  const JUMPS = [
    {
      id: 'j1',
      x: -775,
      z: -430,
      fx: 0,
      fz: 1,
      name: 'Dockside Leap',
    },
    {
      id: 'j2',
      x: -775,
      z: 430,
      fx: 0,
      fz: -1,
      name: 'Pier Hopper',
    },
    {
      id: 'j3',
      x: 478,
      z: -470,
      fx: 0,
      fz: 1,
      name: 'Sandbar Launch',
    },
    {
      id: 'j4',
      x: 478,
      z: 470,
      fx: 0,
      fz: -1,
      name: 'Dune Flyer',
    },
    { id: 'j5', x: -1462, z: 394, fx: 0, fz: 1, name: 'Bus Jump' },
    { id: 'j6', x: -1398, z: 500, fx: 0, fz: -1, name: 'Infield Flyer' },
  ];
  const JL = 10,
    JW = 5,
    JH = 2.2;
  S.jumps = JUMPS;
  function buildJumps() {
    let k = new KB(),
      W = g.physics.world,
      Rp = g.physics.R;
    for (let j of JUMPS) {
      let y = gy(j.x, j.z, 4) - 0.02,
        yaw = Math.atan2(-j.fz, j.fx);
      j.y = y;
      k.at(j.x, y, j.z, yaw);
      k.prism(
        [
          [0, 0],
          [JL, 0],
          [JL, JH],
          [JL - 0.2, JH],
        ],
        -JW / 2,
        JW / 2,
        0x8f8a80,
      );
      for (let s of [-1, 1]) {
        k.prism(
          [
            [0, 0.01],
            [JL, 0.01],
            [JL, JH + 0.02],
            [JL - 0.2, JH + 0.02],
          ],
          (s * JW) / 2 - (s > 0 ? 0.35 : 0),
          (s * JW) / 2 + (s < 0 ? 0.35 : 0),
          0xd8a21c,
        );
      }
      k.box(JL - 0.05, 0, -JW / 2, JL + 0.25, JH, JW / 2, 0x55524c);
      let pts = [];
      for (let [x, yy] of [
        [0, 0],
        [JL, 0],
        [JL, JH],
        [JL + 0.25, 0],
        [JL + 0.25, JH],
      ]) {
        for (let zz of [-JW / 2, JW / 2]) {
          let c = Math.cos(yaw),
            s = Math.sin(yaw);
          pts.push(j.x + x * c + zz * s, y + yy, j.z - x * s + zz * c);
        }
      }
      try {
        let d = Rp.ColliderDesc.convexHull(new Float32Array(pts));
        if (d) {
          d.setFriction(0.9).setCollisionGroups(membership(GROUPS.STATIC, 65535));
          j.col = W.createCollider(d, g.physics.staticBody);
          g.physics.handles.set(j.col.handle, {
            kind: 'ramp',
            static: true,
          });
        }
      } catch (e) {}
    }
    let m = new THREE.Mesh(k.geo(), mat());
    m.receiveShadow = true;
    m.castShadow = !lean();
    g.engine.scene.add(m);
    S.jumpMesh = m;
  }
  let JS = null;
  function tickJumps(dt) {
    let p = P(),
      v = p.state === 'car' ? p.vehicle : null;
    if (!v) {
      JS = null;
      return;
    }
    let q = v.group.position;
    if (!JS) {
      for (let j of JUMPS) {
        let dx = q.x - j.x,
          dz = q.z - j.z,
          f = dx * j.fx + dz * j.fz,
          s = Math.abs(-dx * j.fz + dz * j.fx);
        if (f > JL - 3.5 && f < JL + 1.5 && s < JW / 2 + 0.6) {
          let vel = v.velocity(),
            sp = vel.x * j.fx + vel.z * j.fz;
          if (sp > 11) {
            JS = {
              j,
              x: q.x,
              z: q.z,
              t: 0,
              air: 0,
              ok: 0,
              top: q.y,
            };
          }
        }
      }
      return;
    }
    JS.t += dt;
    if (JS.t > 9) {
      JS = null;
      return;
    }
    let h = q.y - gy(q.x, q.z, q.y + 1);
    JS.top = Math.max(JS.top, q.y);
    if (JS.land == null) {
      if (h > 0.9) {
        JS.air += dt;
        JS.ok = 1;
      } else if (JS.ok && h < 0.6) {
        JS.land = hyp(q.x - JS.x, q.z - JS.z);
        JS.lt = 0;
      }
      return;
    }
    JS.lt += dt;
    if (JS.lt < 0.6) {
      return;
    }
    {
      let d = JS.land,
        up = new V3(0, 1, 0).applyQuaternion(v.group.quaternion).y,
        j = JS.j;
      JS = null;
      if (d > 20 && up > 0.6 && !v.dead) {
        let first = !SV.jump.includes(j.id),
          m = pay(first ? 800 : 150);
        if (first) {
          SV.jump.push(j.id);
        }
        let b = SV.best['jump_' + j.id];
        if (b == null || d > b) {
          SV.best['jump_' + j.id] = +d.toFixed(1);
        }
        g.hud.big(first ? 'UNIQUE STUNT JUMP' : 'STUNT JUMP', `${Math.round(d)} m · +${money(m)} · ${SV.jump.length}/${JUMPS.length} found`, true);
        g.audio.play('mission_pass', {});
        if (SV.jump.length === JUMPS.length && first) {
          pay(5e3);
          g.hud.notify('All stunt jumps done! +$5,000');
        }
        g.persist();
      } else if (d > 8) {
        g.hud.notify(up > 0.6 ? `Short jump: ${Math.round(d)} m. Hit the ramp faster.` : 'Stunt failed: land on your wheels.');
      }
      return;
    }
    if (JS && JS.t > 7) {
      JS = null;
    }
  }
  /* ---------- collectibles: 30 sun tokens ---------- */
  let TOK = null;
  function tokSpots() {
    let o = [],
      bs = g.city.blocks;
    for (let i = 0; i < bs.length && o.length < 18; i += 6) {
      let b = bs[i],
        c = [
          [b.x0 + 1.6, b.z0 + 1.6],
          [b.x1 - 1.6, b.z1 - 1.6],
          [b.x1 - 1.6, b.z0 + 1.6],
          [b.x0 + 1.6, b.z1 - 1.6],
        ][i % 4];
      o.push([c[0], c[1], null]);
    }
    o.push(
      [500, -210, null],
      [520, 610, null],
      [455, 30, null],
      [601, 92, null],
      [90, 330, null],
      [90, 222, null],
      [-790, -210, null],
      [-790, 620, null],
      [-205, 111, CPF],
      [-950, 40, null],
      [-1210, -60, null],
      [-97, -407, null],
    );
    return o;
  }
  function buildTokens() {
    let sp = tokSpots(),
      G = new THREE.CylinderGeometry(0.32, 0.32, 0.07, 18);
    G.rotateX(PI / 2);
    let m = new THREE.InstancedMesh(
      G,
      new THREE.MeshStandardMaterial({
        color: 0xffc83a,
        emissive: 0x6a3c00,
        metalness: 0.55,
        roughness: 0.32,
      }),
      sp.length,
    );
    m.frustumCulled = false;
    TOK = {
      m,
      p: sp.map(([x, zz, y]) => ({
        x,
        z: zz,
        y: (y ?? gy(x, zz, 4)) + 1.05,
      })),
    };
    S.tok = TOK;
    g.engine.scene.add(m);
    setTok(0);
  }
  function setTok(t) {
    let m = TOK.m;
    for (let i = 0; i < TOK.p.length; i++) {
      let p = TOK.p[i],
        got = SV.tok.includes(i);
      TQ.setFromAxisAngle(UPV, t * 2 + i);
      TM.compose(new V3(p.x, p.y + Math.sin(t * 2.4 + i) * 0.12, p.z), TQ, got ? ZER : ONE);
      m.setMatrixAt(i, TM);
    }
    m.instanceMatrix.needsUpdate = true;
  }
  const UPV = new V3(0, 1, 0),
    ONE = new V3(1, 1, 1),
    ZER = new V3(1e-4, 1e-4, 1e-4);
  function tickTokens(t) {
    if (!TOK) {
      return;
    }
    S.tokT = (S.tokT || 0) + 1;
    if (S.tokT % 2 === 0) {
      setTok(t);
    }
    let p = ppos(),
      r = P().state === 'car' ? 3 : 1.7;
    for (let i = 0; i < TOK.p.length; i++) {
      if (SV.tok.includes(i)) {
        continue;
      }
      let q = TOK.p[i];
      if (Math.abs(p.x - q.x) < r && Math.abs(p.z - q.z) < r && Math.abs(p.y + 1 - q.y) < 2.4) {
        SV.tok.push(i);
        let m = pay(250);
        g.audio.play('pickup', {});
        g.hud.notify(`Sun token ${SV.tok.length}/${TOK.p.length}  +${money(m)}`);
        if (SV.tok.length === TOK.p.length) {
          pay(1e4);
          g.hud.big('ALL SUN TOKENS', '+$10,000', true);
        }
        g.persist();
      }
    }
  }
  /* ---------- rooftop exit after the sniper job ---------- */
  function tickExit(dt) {
    let x = S.exitPad;
    if (!x) {
      return;
    }
    x.t -= dt;
    let p = P(),
      d = hyp(p.renderPos.x - x.top.x, p.renderPos.z - x.top.z);
    if (!x.m) {
      x.m = new THREE.Mesh(M.markerGeo, M.markerMat);
      x.m.position.set(x.top.x, x.top.y, x.top.z);
      x.m.renderOrder = 8;
      M.group.add(x.m);
    }
    if (p.state === 'foot' && d < 2.2 && Math.abs(p.renderPos.y - x.top.y) < 2.5 && g.deathT === undefined) {
      g.hud.prompt('use', '<b>E</b> Take the stairs down', 0.3); // never by itself: he stands right here when the job ends
      if (g.input.hit('e')) {
        if (HWX.curtain) HWX.curtain.take();
        p.teleport(new V3(x.base.x, x.base.y + 0.1, x.base.z), p.heading);
        g.cam.inited = false;
        x.t = 0;
      }
    }
    if ((x.t <= 0 || d > 60) && (Math.abs(p.renderPos.y - x.top.y) > 5 || x.top.y < 5)) { // stays while the player is up there: there is no other way down
      x.m.removeFromParent();
      S.exitPad = null;
    }
  }
  /* ---------- minimap + map blips ---------- */
  function blipsAdd(t) {
    if (!M.active && !S.act) {
      for (let a of ACTS) {
        t.push({
          x: a.x,
          z: a.z,
          kind: 'hwact',
          ic: a.ic,
          col: a.col,
        });
      }
      for (let j of JUMPS) {
        if (!SV.jump.includes(j.id)) {
          t.push({
            x: j.x,
            z: j.z,
            kind: 'hwjump',
          });
        }
      }
    }
    if (S.act) {
      for (let e of S.en) {
        if (e.alive) {
          t.push({
            x: e.pos.x,
            z: e.pos.z,
            kind: 'hwfoe',
          });
        }
      }
      if (S.act.target) {
        t.push({
          x: S.act.target.x,
          z: S.act.target.z,
          kind: 'checkpoint',
        });
      }
    }
    if (TOK) {
      let p = ppos();
      for (let i = 0; i < TOK.p.length; i++) {
        let q = TOK.p[i];
        if (!SV.tok.includes(i) && hyp(q.x - p.x, q.z - p.z) < 90) {
          t.push({
            x: q.x,
            z: q.z,
            kind: 'hwtok',
          });
        }
      }
    }
    if (S.exitPad) {
      t.push({
        x: S.exitPad.top.x,
        z: S.exitPad.top.z,
        kind: 'checkpoint',
      });
    }
    return t;
  }
  function drawBlip(e, x, y, r, i) {
    e.save();
    e.translate(x, y);
    if (r.kind === 'hwfoe' || r.kind === 'hwally') {
      e.fillStyle = r.kind === 'hwfoe' ? '#ff3a2a' : '#4ad66a';
      e.strokeStyle = '#1a0000';
      e.lineWidth = 1.5;
      e.beginPath();
      e.arc(0, 0, 4 * i, 0, 6.29);
      e.fill();
      e.stroke();
    } else if (r.kind === 'hwtok') {
      e.fillStyle = '#ffc83a';
      e.strokeStyle = '#3a2600';
      e.lineWidth = 1.5;
      e.beginPath();
      e.arc(0, 0, 3.4 * i, 0, 6.29);
      e.fill();
      e.stroke();
    } else if (r.kind === 'hwjump') {
      e.fillStyle = '#ff9a2a';
      e.strokeStyle = '#2a1400';
      e.lineWidth = 1.5;
      e.beginPath();
      e.moveTo(-5 * i, 4 * i);
      e.lineTo(5 * i, 4 * i);
      e.lineTo(5 * i, -4 * i);
      e.closePath();
      e.fill();
      e.stroke();
    } else {
      let s = 6 * i;
      e.fillStyle = r.col || '#3aa0e0';
      e.strokeStyle = '#0a0a0a';
      e.lineWidth = 2;
      e.beginPath();
      e.roundRect(-s, -s, 2 * s, 2 * s, 3 * i);
      e.fill();
      e.stroke();
      e.fillStyle = '#fff';
      e.font = `800 ${Math.round(8.5 * i)}px Inter,sans-serif`;
      e.textAlign = 'center';
      e.textBaseline = 'middle';
      e.fillText(r.ic || '?', 0, 0.5);
    }
    e.restore();
  }
  function hookHud() {
    let H = g.hud;
    if (!H || H.hwMis) {
      return;
    }
    H.hwMis = 1;
    let B0 = H.blips.bind(H);
    H.blips = function () {
      let t = B0();
      try {
        blipsAdd(t);
      } catch (x) {}
      return t;
    };
    let BL = H.blip.bind(H);
    H.blip = function (e, x, y, r, i = 1) {
      if (!r || typeof r.kind !== 'string' || !r.kind.startsWith('hw') || r.kind === 'hwgun' || r.kind === 'hwshop') {
        return BL(e, x, y, r, i);
      }
      drawBlip(e, x, y, r, i);
    };
  }
  /* ---------- jobs board (J / JOBS chip) ---------- */
  let JB = null;
  function jobs(open) {
    S.jobs = jobs;
    S.jobsOpen = open ?? !S.jobsOpen;
    if (!JB) {
      JB = document.createElement('div');
      JB.className = 'hwm-jobs';
      let st = document.createElement('style');
      st.textContent =
        '.hwm-jobs{position:fixed;left:max(18px,env(safe-area-inset-left));top:50%;transform:translateY(-50%);z-index:14;width:min(380px,calc(100vw - 36px));max-height:78vh;overflow:auto;background:rgba(8,10,14,.82);border:1px solid rgba(255,255,255,.14);border-radius:12px;padding:12px 14px;color:#fff;font:500 13px/1.35 Inter,sans-serif;pointer-events:auto;display:none}.hwm-jobs h4{margin:0 0 6px;font:400 22px Anton,Impact,sans-serif;letter-spacing:.03em;color:#ffd84a}.hwm-jobs h5{margin:10px 0 4px;font:700 11px Inter,sans-serif;letter-spacing:.12em;color:#9aa3ad}.hwm-jobs div.r{display:flex;gap:8px;align-items:center;padding:3px 0;border-bottom:1px solid rgba(255,255,255,.06)}.hwm-jobs i{font-style:normal;min-width:22px;height:22px;border-radius:11px;background:#ffd84a;color:#1a1200;font-weight:800;display:inline-flex;align-items:center;justify-content:center;font-size:11px}.hwm-jobs span{flex:1}.hwm-jobs em{font-style:normal;color:#9aa3ad;font-size:12px}.hwm-jobs .ok{color:#5fbf5c}.hwm-jobs p{margin:8px 0 0;color:#9aa3ad;font-size:12px}';
      document.head.appendChild(st);
      document.body.appendChild(JB);
      JB.addEventListener('click', () => jobs(false));
    }
    if (!S.jobsOpen) {
      JB.style.display = 'none';
      return;
    }
    let ds = M.defs,
      now = M.active ? M.active.def.title : S.act ? S.act.def.name : ``,
      h = `<h4>JOBS · PORT SOLANA</h4>${
        now
          ? `<div class="r" data-do="quit"><i>\u2715</i><span>Give up this job</span><em>${now}</em></div>`
          : M.again
            ? `<div class="r" data-do="retry"><i>\u21BB</i><span>Try again</span><em>${M.again.d.title}</em></div>`
            : ``
      }<h5>STORY MISSIONS · ${ds.filter(d => M.done.includes(d.id)).length}/${ds.length} DONE</h5>`;
    for (let d of ds) {
      h += `<div class="r"><i>${d.label}</i><span>${d.title}</span><em class="${M.done.includes(d.id) ? 'ok' : ``}">${M.done.includes(d.id) ? '✓ done' : money(d.reward)}</em></div>`;
    }
    h += '<h5>SIDE JOBS · REPEAT FOR CASH</h5>';
    for (let a of ACTS) {
      h += `<div class="r"><i style="background:${a.col};color:#fff">${a.ic}</i><span>${a.name}</span><em>${SV.best[a.id] != null ? 'best ' + bestTxt(a.id) : a.desc}</em></div>`;
    }
    h += `<h5>EXPLORE</h5><div class="r"><i style="background:#ffc83a">\u25CF</i><span>Sun tokens</span><em>${SV.tok.length}/${TOK ? TOK.p.length : 30}</em></div><div class="r"><i style="background:#ff9a2a">\u25E2</i><span>Stunt jumps</span><em>${SV.jump.length}/${JUMPS.length}</em></div>`;
    h += `<p>Choose a job to see the way there. ${padLine() || (g.touch && g.touch.enabled ? 'Tap here to close.' : 'J closes the board.')}</p>`;
    JB.innerHTML = h;
    JB.style.display = 'block';
  }
  /* first row of the board: stop the job that runs, or start the one that just failed once more, right at its marker */
  S.quit = () => {
    if (M.active) {
      M.fail('You gave up the job.');
    } else if (S.act) {
      endAct(false, 'JOB OVER', 'You gave up.');
    }
  };
  S.retry = () => {
    let A = M.again,
      p = P();
    if (!A || M.active || S.act) {
      return;
    }
    if (p.state === 'car' && p.vehicle && Math.abs(p.vehicle.speed) < 3 && !p.vehicle.turret) { // he failed in a car, mostly: no need to get out first
      p.exitCar();
      p.leaving = null;
      p.leaveW = 0;
    }
    let no = g.deathT !== undefined || p.state !== 'foot' ? (p.state === 'car' ? 'Stop first, then try again.' : 'You have to be on foot to try again.') : g.police.wanted ? 'Lose the police first, then try again.' : HWX.interiors && HWX.interiors.x && HWX.interiors.x.zone ? 'Go outside first, then try again.' : ``;
    if (no) {
      return g.hud.notify(no);
    }
    if (HWX.curtain) HWX.curtain.take();
    p.teleport(new V3(A.d.x, g.physics.groundY(A.d.x, A.d.z, 2.5) + 0.05, A.d.z), p.heading);
    g.cam.inited = false;
    M.start(A.d);
  };
  function touchChip() {
    if (S.chip !== undefined) {
      return;
    }
    S.chip = null;
    try {
      let top = g.touch && g.touch.root && g.touch.root.querySelector('.tc-top');
      if (!top) {
        return;
      }
      let c = document.createElement('div');
      c.className = 'tc-b';
      c.textContent = 'JOBS';
      c.addEventListener(
        'touchstart',
        e => {
          e.preventDefault();
          e.stopPropagation();
          jobs();
        },
        {
          passive: false,
        },
      );
      c.addEventListener('click', () => jobs());
      top.appendChild(c);
      S.chip = c;
    } catch (e) {}
  }
  /* ---------- per-frame driver ---------- */
  let booted = 0,
    clock = 0;
  HWX.tick.push((G, dt) => {
    let t0 = performance.now();
    try {
      if (G.state !== 'play') {
        return;
      }
      clock += dt;
      if (!booted) {
        booted = 1;
        wrapLaw();
        wrapFire();
        hookHud();
        buildActMarkers();
        buildJumps();
        buildTokens();
        touchChip();
        if (!SV.n) {
          SV.n = 1;
          if (!HWX.hints) setTimeout(
            () =>
              g.hud && g.hud.notify(g.touch && g.touch.enabled ? 'New: tap JOBS for missions and side jobs.' : 'New: press J for the jobs board.'),
            9e3,
          );
        }
      }
      hookHud();
      let p = P();
      if (S.act && M.markerMeshes.length) {
        hideMissionMarkers();
      }
      if (G.input.hit('j')) {
        jobs();
      }
      if (S.jobsOpen && (S.jobT = (S.jobT || 0) + dt) > 12) {
        S.jobT = 0;
        jobs(false);
      }
      if (!S.jobsOpen) {
        S.jobT = 0;
      }
      /* enemy tags */
      let T = tags(),
        n = 0;
      for (let e of S.en) {
        if (!e.alive || e.hwSide !== 'gang' || n >= 24 || (!e.alert && !(e.o && e.o.showAll))) {
          continue;
        }
        let d = e.pos.distanceTo(G.engine.camera.position);
        if (d > 90) {
          continue;
        }
        TQ.identity();
        let s = clamp(d / 22, 0.7, 2.2);
        TM.compose(new V3(e.pos.x, e.pos.y + 2.15 + Math.sin(clock * 4 + n) * 0.05, e.pos.z), TQ, new V3(s, s, s));
        T.setMatrixAt(n++, TM);
      }
      T.count = n;
      T.instanceMatrix.needsUpdate = true;
      tickTokens(clock);
      tickJumps(dt);
      tickExit(dt);
      for (let m of AM) {
        m.rotation.y += dt;
      }
      if (G.deathT !== undefined) {
        if (S.act && !S.over) {
          S.over = p.state === 'busted' ? 'You got busted.' : 'You died.';
        }
        return;
      }
      if (S.over) {
        let why = S.over;
        S.over = ``;
        if (S.act) {
          endAct(false, 'JOB FAILED', why);
          return;
        }
      }
      if (S.act) {
        let A = S.act;
        A.t += dt;
        AST[A.def.id].update(A, dt);
        if (M.hwAct) {
          M.hwAct.obj = A.obj;
        }
        return;
      }
      if (M.active) {
        actMarkers(false);
        return;
      }
      if (AM.length && !AM[0].visible && M.markerMeshes.length) {
        actMarkers(true);
      }
      for (let d of ACTS) {
        let q = d.car ? (p.vehicle && p.state === 'car' ? p.vehicle.group.position : null) : p.state === 'foot' ? p.renderPos : null,
          D = q ? hyp(q.x - d.x, q.z - d.z) : 1e9,
          R0 = d.car ? 5 : 1.6;
        if (D > R0 + 2) {
          d.wait = false;
        }
        if (d.car ? p.state === 'foot' && !d.wait && hyp(p.renderPos.x - d.x, p.renderPos.z - d.z) < 4.2 : p.state === 'car' && !d.wait && hyp(ppos().x - d.x, ppos().z - d.z) < 4.2) {
          M.sign(d.name, g.police.wanted ? 'law' : d.car ? 'car' : 'out');
        }
        if (q && D < R0 && !d.wait) {
          if (g.police.wanted) {
            M.sign(d.name, 'law');
          } else if (d.car && Math.abs(p.vehicle.speed) > 3) {
            M.sign(d.name, 'stop'); // passing by on the road is not a wish to race
          } else {
            startAct(d);
            break;
          }
        }
      }
    } catch (x) {
      S.err++;
      S.errMsg = String((x && x.stack) || x).slice(0, 300);
    } finally {
      let ms = performance.now() - t0;
      if (ms > S.tMax) {
        S.tMax = ms;
        S.tMaxAt = 'tick:' + (S.act ? S.act.def.id : booted);
      }
      S.tEma = (S.tEma || 0) * 0.97 + ms * 0.03;
    }
  });
}

export { hwMis };
