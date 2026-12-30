import { HWX } from '../core/hooks.js';
import { membership, GROUPS } from '../world/physics.js';
import { beachY } from '../world/ocean.js';
import { touches } from '../entities/carhull.js';

/*HWX:move*/ /*HWX:carlook*/ (() => {
  const SOFT = 1024;
  const PR = 0.32;
  HWX.ph = [];
  const P = (HWX.props = {
    ready: false,
    n: {},
    live: 0,
    removed: 0,
    dyn: [],
    knocked: 0,
    reset: 0,
    unstuck: 0,
  });
  const SPEC = {
    cafe: {
      sh: 0,
      fx: 0.47,
      fz: 0.48,
      fy: 1,
      light: 1,
      mass: 28,
    },
    chair: {
      sh: 0,
      fx: 0.46,
      fz: 0.46,
      fy: 1,
      light: 1,
      mass: 5,
    },
    plant: {
      sh: 1,
      fr: 0.3,
      fy: 1,
      light: 1,
      mass: 25,
    },
    trash: {
      sh: 1,
      fr: 0.44,
      fy: 1,
      light: 1,
      mass: 34,
    },
    news: { sh: 0, fx: 0.48, fz: 0.45, fy: 1, light: 1, mass: 70 },
    meter: { sh: 1, fr: 0.3, fy: 1, light: 1, mass: 20 },
    drum: { sh: 1, fr: 0.47, fy: 1, light: 1, mass: 16 },
    pallet: { sh: 0, fx: 0.48, fz: 0.48, fy: 1, light: 1, mass: 22 },
    pallets: { sh: 0, fx: 0.48, fz: 0.48, fy: 1, light: 1, mass: 150 },
    reel: { sh: 0, fx: 0.46, fz: 0.36, fy: 1, light: 1, mass: 130 },
    cone: { sh: 1, fr: 0.34, fy: 1, light: 1, mass: 4 },
    cooler: { sh: 0, fx: 0.48, fz: 0.48, fy: 1, light: 1, mass: 9 },
    trolley: { sh: 0, fx: 0.42, fz: 0.44, fy: 1, light: 1, mass: 18 },
    trolleys: { sh: 0, fx: 0.46, fz: 0.48, fy: 1 },
    forklift: { sh: 0, fx: 0.44, fz: 0.36, fy: 1 },
    bench: {
      sh: 0,
      fx: 0.49,
      fz: 0.47,
      fy: 1,
      light: 1,
      mass: 75,
    },
    hydrant: {
      sh: 1,
      fr: 0.3,
      fy: 1,
    },
    ubox: {
      sh: 0,
      fx: 0.46,
      fz: 0.46,
      fy: 1,
    },
    barrier: {
      sh: 0,
      fx: 0.46,
      fz: 0.46,
      fy: 1,
    },
    barrel: {
      sh: 1,
      fr: 0.45,
      fy: 1,
      light: 1,
      mass: 30,
    },
    crate: {
      sh: 0,
      fx: 0.47,
      fz: 0.47,
      fy: 1,
      light: 1,
      mass: 18,
    },
    box: {
      sh: 0,
      fx: 0.47,
      fz: 0.47,
      fy: 1,
      light: 1,
      mass: 3,
    },
    picnic: {
      sh: 0,
      fx: 0.45,
      fz: 0.45,
      fy: 1,
      light: 1,
      mass: 60,
    },
    covered: {
      sh: 0,
      fx: 0.46,
      fz: 0.47,
      fy: 1,
    },
    shrub: {
      sh: 1,
      fr: 0.24,
      fy: 0.75,
      soft: 1,
    },
    shrub2: {
      sh: 1,
      fr: 0.24,
      fy: 0.75,
      soft: 1,
    },
    ac: {
      sh: 0,
      fx: 0.47,
      fz: 0.47,
      fy: 1,
      roof: 1,
    },
  };
  const KINDS = ['prop', 'palm', 'pole', 'building'];
  let G, R, W, body, V3, Q4, M4, GH;
  let SF = new Float32Array(12 * 8192),
    nSF = 0,
    SG = new Uint8Array(8192),
    SK = new Uint8Array(8192),
    SR = new Uint8Array(8192),
    SON = new Uint8Array(8192),
    CL = [];
  function grow() {
    let o = SF;
    SF = new Float32Array(o.length * 2);
    SF.set(o);
    let d = a => {
      let b = new Uint8Array(a.length * 2);
      b.set(a);
      return b;
    };
    SG = d(SG);
    SK = d(SK);
    SR = d(SR);
    SON = d(SON);
  }
  function addSF(o, grp, kind, roof, name) {
    if (nSF >= SG.length) {
      grow();
    }
    let i = nSF++,
      b = i * 12,
      q = o.q || {
        x: 0,
        y: Math.sin((o.yaw || 0) / 2),
        z: 0,
        w: Math.cos((o.yaw || 0) / 2),
      };
    SF[b] = o.sh;
    SF[b + 1] = o.x;
    SF[b + 2] = o.y;
    SF[b + 3] = o.z;
    SF[b + 4] = o.hx || 0;
    SF[b + 5] = o.hy;
    SF[b + 6] = o.hz || 0;
    SF[b + 7] = o.r || 0;
    SF[b + 8] = q.x;
    SF[b + 9] = q.y;
    SF[b + 10] = q.z;
    SF[b + 11] = q.w;
    SG[i] = grp;
    SK[i] = kind;
    SR[i] = roof ? 1 : 0;
    SON[i] = 1;
    CL[i] = null;
    if (name) {
      P.n[name] = (P.n[name] || 0) + 1;
      lastN = name;
    }
    return i;
  }
  function descSF(i) {
    let b = i * 12,
      s = SF[b],
      d =
        s === 1
          ? R.ColliderDesc.cylinder(SF[b + 5], SF[b + 7])
          : s === 2
            ? R.ColliderDesc.capsule(SF[b + 5], SF[b + 7])
            : R.ColliderDesc.cuboid(SF[b + 4], SF[b + 5], SF[b + 6]);
    return d
      .setRotation({
        x: SF[b + 8],
        y: SF[b + 9],
        z: SF[b + 10],
        w: SF[b + 11],
      })
      .setFriction(0.6);
  }
  function mkSF(i) {
    if (CL[i] || !SON[i]) {
      return;
    }
    let b = i * 12,
      c = W.createCollider(
        descSF(i)
          .setTranslation(SF[b + 1], SF[b + 2], SF[b + 3])
          .setCollisionGroups(GH[SG[i]]),
        body,
      );
    G.physics.handles.set(c.handle, {
      kind: KINDS[SK[i]],
      static: true,
    });
    CL[i] = c;
    P.live++;
    LIVE.push(i);
  }
  function rmSF(i) {
    let c = CL[i];
    if (!c) {
      return;
    }
    G.physics.handles.delete(c.handle);
    W.removeCollider(c, false);
    CL[i] = null;
    P.live--;
  }
  const SC = 32;
  let sx0 = 0,
    sz0 = 0,
    snx = 1,
    snz = 1,
    sStart = null,
    sItems = null,
    sStamp = null,
    sId = 0;
  const LIVE = [];
  function buildSGrid() {
    let x0 = 1e9,
      z0 = 1e9,
      x1 = -1e9,
      z1 = -1e9;
    for (let i = 0; i < nSF; i++) {
      let x = SF[i * 12 + 1],
        z = SF[i * 12 + 3];
      if (x < x0) {
        x0 = x;
      }
      if (z < z0) {
        z0 = z;
      }
      if (x > x1) {
        x1 = x;
      }
      if (z > z1) {
        z1 = z;
      }
    }
    sx0 = Math.floor(x0 / SC) * SC;
    sz0 = Math.floor(z0 / SC) * SC;
    snx = Math.ceil((x1 - sx0) / SC) + 1;
    snz = Math.ceil((z1 - sz0) / SC) + 1;
    let cnt = new Int32Array(snx * snz + 1),
      cell = i => Math.floor((SF[i * 12 + 1] - sx0) / SC) * snz + Math.floor((SF[i * 12 + 3] - sz0) / SC);
    for (let i = 0; i < nSF; i++) {
      cnt[cell(i) + 1]++;
    }
    for (let i = 0; i < snx * snz; i++) {
      cnt[i + 1] += cnt[i];
    }
    sStart = cnt;
    sItems = new Int32Array(nSF);
    let f = new Int32Array(snx * snz);
    for (let i = 0; i < nSF; i++) {
      let c = cell(i);
      sItems[sStart[c] + f[c]++] = i;
    }
    sStamp = new Uint32Array(nSF);
  }
  function stream(src) {
    sId++;
    for (let s of src) {
      let r = s[3] * 1.25,
        ax = Math.max(0, Math.floor((s[0] - r - sx0) / SC)),
        bx = Math.min(snx - 1, Math.floor((s[0] + r - sx0) / SC)),
        az = Math.max(0, Math.floor((s[2] - r - sz0) / SC)),
        bz = Math.min(snz - 1, Math.floor((s[2] + r - sz0) / SC)),
        hi = s[1] > 3.5;
      for (let a = ax; a <= bx; a++) {
        for (let b = az; b <= bz; b++) {
          let c = a * snz + b;
          for (let k = sStart[c], e = sStart[c + 1]; k < e; k++) {
            let i = sItems[k];
            if (sStamp[i] === sId || !SON[i]) {
              continue;
            }
            let rr = SR[i] ? (hi ? Math.min(r, 90) : 0) : r;
            if (!rr) {
              continue;
            }
            let d = (SF[i * 12 + 1] - s[0]) ** 2 + (SF[i * 12 + 3] - s[2]) ** 2;
            if (d > rr * rr) {
              continue;
            }
            if (CL[i]) {
              sStamp[i] = sId;
            } else if (d < (rr / 1.25) ** 2) {
              sStamp[i] = sId;
              mkSF(i);
            }
          }
        }
      }
    }
    for (let k = LIVE.length - 1; k >= 0; k--) {
      let i = LIVE[k];
      if (!CL[i] || sStamp[i] !== sId) {
        rmSF(i);
        LIVE[k] = LIVE[LIVE.length - 1];
        LIVE.pop();
      }
    }
    P.liveMax = Math.max(P.liveMax || 0, P.live);
  }
  let OB = new Float32Array(8192 * 10),
    nOB = 0,
    REF = [],
    OBK = [],
    lastN = 'fixture';
  function addOb(x, z, hx, hz, yaw, y0, y1, fl, ref) {
    if ((nOB + 1) * 10 > OB.length) {
      let o = new Float32Array(OB.length * 2);
      o.set(OB);
      OB = o;
    }
    let i = nOB * 10,
      b = fl & 1;
    OB[i] = x;
    OB[i + 1] = z;
    OB[i + 2] = hx;
    OB[i + 3] = b ? hz : hx;
    OB[i + 4] = Math.cos(yaw || 0);
    OB[i + 5] = Math.sin(yaw || 0);
    OB[i + 6] = y0;
    OB[i + 7] = y1;
    OB[i + 8] = b ? Math.hypot(hx, hz) : hx;
    OB[i + 9] = fl | 4;
    REF[nOB] = ref || null;
    OBK[nOB] = lastN;
    return nOB++;
  }
  const CS = 8;
  let gx0 = 0,
    gz0 = 0,
    gnx = 1,
    gnz = 1,
    cStart = null,
    cItems = null,
    stamp = null,
    qid = 0;
  function buildGrid() {
    let x0 = 1e9,
      z0 = 1e9,
      x1 = -1e9,
      z1 = -1e9;
    for (let i = 0; i < nOB; i++) {
      let x = OB[i * 10],
        z = OB[i * 10 + 1];
      if (x < x0) {
        x0 = x;
      }
      if (z < z0) {
        z0 = z;
      }
      if (x > x1) {
        x1 = x;
      }
      if (z > z1) {
        z1 = z;
      }
    }
    gx0 = Math.floor(x0 / CS) * CS - CS * 2;
    gz0 = Math.floor(z0 / CS) * CS - CS * 2;
    gnx = Math.ceil((x1 - gx0) / CS) + 3;
    gnz = Math.ceil((z1 - gz0) / CS) + 3;
    let cnt = new Int32Array(gnx * gnz + 1),
      pass = f => {
        for (let i = 0; i < nOB; i++) {
          let r = OB[i * 10 + 8] + 1.2,
            ax = Math.max(0, Math.floor((OB[i * 10] - r - gx0) / CS)),
            bx = Math.min(gnx - 1, Math.floor((OB[i * 10] + r - gx0) / CS)),
            az = Math.max(0, Math.floor((OB[i * 10 + 1] - r - gz0) / CS)),
            bz = Math.min(gnz - 1, Math.floor((OB[i * 10 + 1] + r - gz0) / CS));
          for (let a = ax; a <= bx; a++) {
            for (let b = az; b <= bz; b++) {
              f(a * gnz + b, i);
            }
          }
        }
      };
    pass(c => cnt[c + 1]++);
    for (let i = 0; i < gnx * gnz; i++) {
      cnt[i + 1] += cnt[i];
    }
    cStart = cnt;
    cItems = new Int32Array(cnt[gnx * gnz]);
    let fill = new Int32Array(gnx * gnz);
    pass((c, i) => {
      cItems[cStart[c] + fill[c]++] = i;
    });
    stamp = new Uint32Array(nOB);
    OB = OB.slice(0, nOB * 10);
  }
  function near(x, z, r, f) {
    if (!cStart) {
      return;
    }
    qid++;
    let ax = Math.max(0, Math.floor((x - r - gx0) / CS)),
      bx = Math.min(gnx - 1, Math.floor((x + r - gx0) / CS)),
      az = Math.max(0, Math.floor((z - r - gz0) / CS)),
      bz = Math.min(gnz - 1, Math.floor((z + r - gz0) / CS));
    for (let a = ax; a <= bx; a++) {
      for (let b = az; b <= bz; b++) {
        let c = a * gnz + b;
        for (let k = cStart[c], e = cStart[c + 1]; k < e; k++) {
          let i = cItems[k];
          if (stamp[i] !== qid) {
            stamp[i] = qid;
            f(i);
          }
        }
      }
    }
  }
  const SD = {
    d: 0,
    nx: 0,
    nz: 0,
  };
  function sdist(i, x, z) {
    let o = i * 10,
      dx = x - OB[o],
      dz = z - OB[o + 1];
    if (!(OB[o + 9] & 1)) {
      let l = Math.hypot(dx, dz) || 1e-4;
      SD.nx = dx / l;
      SD.nz = dz / l;
      SD.d = l - OB[o + 2];
      return SD.d;
    }
    let c = OB[o + 4],
      s = OB[o + 5],
      lx = dx * c - dz * s,
      lz = dx * s + dz * c,
      qx = Math.abs(lx) - OB[o + 2],
      qz = Math.abs(lz) - OB[o + 3],
      nlx,
      nlz;
    if (qx > 0 || qz > 0) {
      let ax = Math.max(qx, 0),
        az = Math.max(qz, 0),
        l = Math.hypot(ax, az) || 1e-4;
      nlx = (Math.sign(lx) * ax) / l;
      nlz = (Math.sign(lz) * az) / l;
      SD.d = l;
    } else {
      if (qx > qz) {
        nlx = Math.sign(lx) || 1;
        nlz = 0;
        SD.d = qx;
      } else {
        nlx = 0;
        nlz = Math.sign(lz) || 1;
        SD.d = qz;
      }
    }
    SD.nx = nlx * c + nlz * s;
    SD.nz = -nlx * s + nlz * c;
    return SD.d;
  }
  let _m, _q, _v, _s, _o;
  function setInst(p, pos, q) {
    _s.set(p.sc, p.sc, p.sc);
    _m.compose(pos, q, _s);
    for (let m of p.meshes) {
      m.setMatrixAt(p.idx, _m);
      m.instanceMatrix.needsUpdate = true;
    }
  }
  function knock(p, vx, vy, vz, wx, wy, wz) {
    if (p.st !== 1) {
      return;
    }
    rmSF(p.sf);
    SON[p.sf] = 0;
    OB[p.ob * 10 + 9] &= -5;
    let q = {
        x: 0,
        y: Math.sin(p.yaw / 2),
        z: 0,
        w: Math.cos(p.yaw / 2),
      },
      b = W.createRigidBody(
        R.RigidBodyDesc.dynamic()
          .setTranslation(p.x, p.y + p.hy + 0.02, p.z)
          .setRotation(q)
          .setLinvel(vx, vy, vz)
          .setAngvel({
            x: wx,
            y: wy,
            z: wz,
          })
          .setLinearDamping(0.12)
          .setAngularDamping(0.35)
          .setCcdEnabled(true)
          .setCanSleep(true),
      ),
      d = (p.sh === 1 ? R.ColliderDesc.cylinder(p.hy, p.r) : R.ColliderDesc.cuboid(p.hx, p.hy, p.hz))
        .setMass(p.mass)
        .setFriction(0.7)
        .setRestitution(0.12)
        .setCollisionGroups(GH.dy),
      c = W.createCollider(d, b);
    G.physics.handles.set(c.handle, {
      kind: 'prop',
    });
    p.body = b;
    p.dcol = c;
    p.st = 2;
    p.t = 0;
    p.still = 0;
    p.damp = 0;
    P.dyn.push(p);
    P.knocked++;
  }
  function restore(p) {
    if (p.body) {
      G.physics.handles.delete(p.dcol.handle);
      W.removeRigidBody(p.body);
      p.body = p.dcol = null;
    }
    _v.set(p.x, p.y, p.z);
    _q.set(0, Math.sin(p.yaw / 2), 0, Math.cos(p.yaw / 2));
    setInst(p, _v, _q);
    for (let m of p.meshes) {
      m.computeBoundingSphere();
    }
    p.st = 1;
    SON[p.sf] = 1;
    OB[p.ob * 10 + 9] |= 4;
    P.reset++;
    nextStream = 0;
  }
  function boot(g) {
    G = g;
    R = g.physics.R;
    W = g.physics.world;
    let Z = g.world.props,
      WP = g.world.P || {},
      t0 = performance.now();
    if (!Z || !Z.inst) {
      return;
    }
    let anyMesh = Z.instanced[0] || g.engine.scene;
    V3 = anyMesh.position.constructor;
    Q4 = anyMesh.quaternion.constructor;
    M4 = anyMesh.matrix.constructor;
    _m = new M4();
    _q = new Q4();
    _v = new V3();
    _s = new V3();
    _o = new V3();
    GH = [membership(GROUPS.STATIC, 65535), membership(GROUPS.STATIC | GROUPS.PROP, 65535 & ~GROUPS.CAR), membership(SOFT, 65535 & ~GROUPS.CAR)];
    GH.dy = membership(GROUPS.PROP, GROUPS.STATIC | GROUPS.CAR | GROUPS.PROP | GROUPS.RAGDOLL | GROUPS.DEBRIS);
    body = W.createRigidBody(R.RigidBodyDesc.fixed());
    let before = W.colliders.len();
    let byGeo = new Map();
    for (let m of Z.instanced) {
      if (m.isInstancedMesh) {
        if (!byGeo.has(m.geometry)) {
          byGeo.set(m.geometry, []);
        }
        byGeo.get(m.geometry).push(m);
      }
    }
    let roofAC = new Set();
    for (let it of WP.items || []) {
      if (it.type === 'ac' && it.roof) {
        roofAC.add(Math.round(it.x * 10) + ',' + Math.round(it.z * 10));
      }
    }
    let own = new Set();
    for (let [, e] of Z.inst) {
      let m = Z.models[e.type];
      if (m && m.col) {
        for (let a of e.list) {
          own.add(Math.round(a[0] * 100) + ',' + Math.round(a[2] * 100));
        }
      }
    }
    let olds = [],
      palmOld = [],
      poles = [],
      others = [];
    W.forEachCollider(c => {
      let u = g.physics.handles.get(c.handle);
      if (!u) {
        return;
      }
      if (u.kind === 'palm') {
        palmOld.push(c);
      } else if (u.kind === 'pole') {
        poles.push(c);
      } else if (u.kind === 'prop') {
        let t = c.translation();
        if (own.has(Math.round(t.x * 100) + ',' + Math.round(t.z * 100))) {
          olds.push(c);
        } else {
          others.push(c);
        }
      }
    });
    let rec = (c, kind) => {
      let t = c.translation(),
        r = c.rotation(),
        st = c.shapeType(),
        o = {
          x: t.x,
          y: t.y,
          z: t.z,
          q: {
            x: r.x,
            y: r.y,
            z: r.z,
            w: r.w,
          },
        };
      if (st === R.ShapeType.Cylinder) {
        o.sh = 1;
        o.hy = c.halfHeight();
        o.r = c.radius();
      } else if (st === R.ShapeType.Cuboid) {
        let h = c.halfExtents();
        o.sh = 0;
        o.hx = h.x;
        o.hy = h.y;
        o.hz = h.z;
      } else {
        return false;
      }
      addSF(o, 0, kind, 0, KINDS[kind]);
      let yw = 2 * Math.atan2(r.y, r.w);
      if (o.sh) {
        addOb(t.x, t.z, o.r, 0, 0, t.y - o.hy, t.y + o.hy, 0, null);
      } else {
        addOb(t.x, t.z, o.hx, o.hz, yw, t.y - o.hy, t.y + o.hy, 1, null);
      }
      return true;
    };
    let drop = c => {
      g.physics.handles.delete(c.handle);
      W.removeCollider(c, false);
      P.removed++;
    };
    for (let c of olds) {
      drop(c);
    }
    for (let c of poles) {
      if (rec(c, 2)) {
        drop(c);
      }
    }
    lastN = 'fixture';
    for (let c of others) {
      let t = c.translation(),
        r = c.rotation(),
        st = c.shapeType();
      if (st === R.ShapeType.Cuboid) {
        let h = c.halfExtents();
        if (h.y < 6) {
          addOb(t.x, t.z, h.x, h.z, 2 * Math.atan2(r.y, r.w), t.y - h.y, t.y + h.y, 1, null);
        }
      } else if (st === R.ShapeType.Cylinder) {
        let hh = c.halfHeight();
        addOb(t.x, t.z, c.radius(), 0, 0, t.y - hh, t.y + hh, 0, null);
      }
    }
    P.light = [];
    for (let [, e] of Z.inst) {
      let m = Z.models[e.type],
        sp = SPEC[e.type];
      if (!m || !sp) {
        continue;
      }
      let qs = m.parts.map(pt => {
          let a = byGeo.get(pt.geo) || [],
            i = a.findIndex(x => x.count === e.list.length);
          return i < 0 ? null : a.splice(i, 1)[0];
        }),
        meshes = qs.every(Boolean) ? qs : null,
        lt = sp.light && meshes;
      e.list.forEach((a, idx) => {
        let [x, y, z, yaw, sc] = a;
        sc = sc || 1;
        if (sp.roof && !roofAC.has(Math.round(x * 10) + ',' + Math.round(z * 10))) {
          return;
        }
        let S = m.size,
          hy = (S.y * sc * sp.fy) / 2,
          p = {
            type: e.type,
            x,
            y,
            z,
            yaw: yaw || 0,
            sc,
            sh: sp.sh,
            hy,
            hx: sp.sh ? 0 : S.x * sc * sp.fx,
            hz: sp.sh ? 0 : S.z * sc * sp.fz,
            r: sp.sh ? Math.max(0.08, Math.min(S.x, S.z) * sc * sp.fr) : 0,
            mass: sp.mass,
            meshes,
            idx,
            st: 0,
          };
        p.sf = addSF(
          {
            sh: p.sh,
            x,
            y: y + hy,
            z,
            hx: p.hx,
            hy,
            hz: p.hz,
            r: p.r,
            yaw: p.yaw,
          },
          sp.soft ? 2 : lt ? 1 : 0,
          0,
          sp.roof,
          e.type,
        );
        if (sp.roof) {
          return;
        }
        p.ob = addOb(x, z, sp.sh ? p.r : p.hx, p.hz, p.yaw, y, y + hy * 2, (sp.sh ? 0 : 1) | (lt ? 2 : 0) | (sp.soft ? 8 : 0), lt ? p : null);
        if (lt) {
          p.st = 1;
          P.light.push(p);
        }
      });
    }
    if (Z.palms && Z.palms.every(p => p.A)) {
      /* trunks lean: a capsule from the foot (A) to the crown or 4.6 m (B), radius R (world/planting.js) */
      for (let c of palmOld) {
        drop(c);
      }
      for (let p of Z.palms) {
        let A = p.A,
          B = p.B,
          dx = B[0] - A[0],
          dy = B[1] - A[1],
          dz = B[2] - A[2],
          L = Math.hypot(dx, dy, dz),
          rr = Math.max(0.14, p.R),
          q = {
            x: dz / L,
            y: 0,
            z: -dx / L,
            w: 1 + dy / L,
          },
          qq = Math.hypot(q.x, q.z, q.w);
        q.x /= qq;
        q.z /= qq;
        q.w /= qq;
        addSF(
          {
            sh: 2,
            x: (A[0] + B[0]) / 2,
            y: (A[1] + B[1]) / 2,
            z: (A[2] + B[2]) / 2,
            hy: L / 2,
            r: rr,
            q,
          },
          0,
          1,
          0,
          'palm',
        );
        let m1 = p.at(1);
        addOb(m1[0], m1[2], rr, 0, 0, p.y, B[1], 0, null);
      }
    } else {
      for (let c of palmOld) {
        if (rec(c, 1)) {
          drop(c);
        }
      }
    }
    for (let b of Z.bushes || []) {
      addSF({ sh: 1, x: b.x, y: b.y + b.h / 2, z: b.z, hy: b.h / 2, r: b.r }, 2, 0, 0, 'shrub');
      addOb(b.x, b.z, b.r, 0, 0, b.y, b.y + b.h, 8, null);
    }
    for (let u of WP.umbrellas || []) {
      addSF(
        {
          sh: 1,
          x: u.x,
          y: u.y + 1.15,
          z: u.z,
          hy: 1.15,
          r: 0.07,
        },
        2,
        0,
        0,
        'umbrella',
      );
      addOb(u.x, u.z, 0.07, 0, 0, u.y, u.y + 2.3, 8, null);
    }
    let bch = g.world.beach || {},
      gy = typeof beachY == 'function' ? beachY : x => g.physics.groundY(x, 0, 5);
    for (let l of bch.loungers || []) {
      let y = gy(l.x, l.z);
      addSF(
        {
          sh: 0,
          x: l.x,
          y: y + 0.165,
          z: l.z,
          hx: 0.95,
          hy: 0.165,
          hz: 0.32,
          yaw: l.yaw,
        },
        2,
        0,
        0,
        'lounger',
      );
      addOb(l.x, l.z, 0.95, 0.32, l.yaw, y, y + 0.33, 9, null);
    }
    for (let t of bch.towers || []) {
      let x0 = t.x - 5,
        x1 = t.x - 1.5,
        G0 = gy(t.x - 5, t.z) - 0.03,
        y1 = 2.1,
        th = Math.atan2(y1 - G0, x1 - x0),
        L = Math.hypot(x1 - x0, y1 - G0) / 2;
      addSF(
        {
          sh: 0,
          x: (x0 + x1) / 2 + Math.sin(th) * 0.05,
          y: (G0 + y1) / 2 - Math.cos(th) * 0.05,
          z: t.z,
          hx: L,
          hy: 0.05,
          hz: 0.5,
          q: {
            x: 0,
            y: 0,
            z: Math.sin(th / 2),
            w: Math.cos(th / 2),
          },
        },
        0,
        3,
        0,
        'ramp',
      );
      addOb((x0 + x1) / 2, t.z, L, 0.5, 0, G0, y1, 1, null);
    }
    for (let h of WP.hedges || []) {
      let hx = (h.x1 - h.x0) / 2,
        hz = (h.z1 - h.z0) / 2,
        x = (h.x0 + h.x1) / 2,
        z = (h.z0 + h.z1) / 2;
      addSF(
        {
          sh: 0,
          x,
          y: 0.15 + h.h / 2,
          z,
          hx,
          hy: h.h / 2,
          hz,
        },
        0,
        0,
        0,
        'hedge',
      );
      addOb(x, z, hx, hz, 0, 0.15, 0.15 + h.h, 1, null);
    }
    for (let c of WP.canopies || []) {
      addSF(
        {
          sh: 0,
          x: c.x,
          y: 5.75,
          z: c.z,
          hx: c.w / 2 + 0.3,
          hy: 0.45,
          hz: c.d / 2 + 0.3,
        },
        0,
        3,
        0,
        'canopy',
      );
    }
    for (let t of WP.tanks || []) {
      addSF(
        {
          sh: 1,
          x: t.x,
          y: t.y + 3,
          z: t.z,
          hy: 3,
          r: 1.6,
        },
        0,
        3,
        1,
        'tank',
      );
    }
    for (let b of HWX.ph) {
      addSF(
        {
          sh: 0,
          x: b[0],
          y: b[1],
          z: b[2],
          hx: b[3],
          hy: b[4],
          hz: b[5],
        },
        0,
        3,
        1,
        'roofbox',
      );
    }
    HWX.roofObst = HWX.ph.filter((b) => b[1] - b[4] > 3).map((b) => [b[0] - b[3], b[2] - b[5], b[0] + b[3], b[2] + b[5], b[1] - b[4]]); // for features/west/topside.js
    HWX.ph.length = 0;
    SF = SF.slice(0, nSF * 12);
    SG = SG.slice(0, nSF);
    SK = SK.slice(0, nSF);
    SR = SR.slice(0, nSF);
    SON = SON.slice(0, nSF);
    buildGrid();
    buildSGrid();
    let pl = g.player;
    if (pl && pl.cc && !pl.cc.hwSoft) {
      let cc = pl.cc,
        f0 = cc.computeColliderMovement.bind(cc);
      cc.computeColliderMovement = (c, m, fl, gr, pr) => f0(c, m, fl, gr === undefined ? gr : gr | SOFT, pr);
      cc.hwSoft = 1;
    }
    let oe = g.onExplosion;
    if (oe && !g.hwPropBoom) {
      g.hwPropBoom = 1;
      g.onExplosion = function (e, t, n) {
        let r = oe.apply(this, arguments);
        try {
          let pw = t || 1,
            R0 = 9 * Math.sqrt(pw);
          near(e.x, e.z, R0, i => {
            let p = REF[i];
            if (!p || p.st !== 1) {
              return;
            }
            let dx = p.x - e.x,
              dz = p.z - e.z,
              d = Math.hypot(dx, dz) || 0.1;
            if (d > R0) {
              return;
            }
            let k = (1 - d / R0) * 14 * pw * Math.min(1, 60 / p.mass);
            knock(p, (dx / d) * k, k * 0.7 + 2, (dz / d) * k, (Math.random() - 0.5) * 8, (Math.random() - 0.5) * 4, (Math.random() - 0.5) * 8);
          });
        } catch (x) {}
        return r;
      };
    }
    P.items = nSF;
    P.obstacles = nOB;
    nextStream = 0;
    update(g);
    P.ready = true;
    P.ms = Math.round(performance.now() - t0);
    P.before = before;
    P.after = W.colliders.len();
  }
  let nextStream = 0,
    lastPX = 1e9,
    lastPZ = 1e9;
  const SRC = [];
  function update(g) {
    let pp = g.player.pos,
      cp = g.cam && g.cam.cam && g.cam.cam.position;
    SRC.length = 0;
    SRC.push([pp.x, pp.y, pp.z, 120]);
    if (cp && Math.hypot(cp.x - pp.x, cp.z - pp.z) > 8) {
      SRC.push([cp.x, cp.y, cp.z, 90]);
    }
    for (let v of g.vehicles.list) {
      if (v.stowed || v.kinematic || !v.body) {
        continue;
      }
      let t = v.body.translation(),
        dd = (t.x - pp.x) ** 2 + (t.z - pp.z) ** 2;
      if (dd > 110 * 110 && dd < 400 * 400) {
        let l = v.body.linvel();
        if (l.x * l.x + l.z * l.z > 1) {
          SRC.push([t.x, 0, t.z, 30]);
        }
      }
    }
    stream(SRC);
    lastPX = pp.x;
    lastPZ = pp.z;
  }
  // Cars drive through light things: a bin, a chair or a parking meter is only pushed away in the step in which the drawn car touches it. (There used to
  // be a margin of 0.3 m plus 2.5 steps of way all around the car: at 100 km/h things flew off that were 1.5 m beside it, and the car was braked.)
  function sub(g, dt) {
    if (!P.ready || !P.light.length) return;
    const pp = g.player.pos;
    for (const v of g.vehicles.list) {
      if (v.stowed || !v.body || !v.T) continue;
      const lv = v.kinematic ? v.kinVel || { x: 0, y: 0, z: 0 } : v.body.linvel(), sp = Math.hypot(lv.x, lv.z);
      if (sp < 0.3) continue;
      const t = v.body.translation();
      if ((t.x - pp.x) ** 2 + (t.z - pp.z) ** 2 > 4e4) continue;
      const q = v.body.rotation(), fx = 2 * (q.x * q.z + q.w * q.y), fz = 1 - 2 * (q.x * q.x + q.y * q.y), rx = 1 - 2 * (q.y * q.y + q.z * q.z), rz = 2 * (q.x * q.z - q.w * q.y);
      const nx = t.x + lv.x * dt, nz = t.z + lv.z * dt, M = v.T.mass || 1400; // where the car stands after this step
      near(nx, nz, Math.hypot(v.T.W, v.T.L) / 2 + 0.4, i => {
        const p = REF[i];
        if (!p || p.st !== 1 || p.y > t.y + v.T.H || p.y + p.hy * 2 < t.y + v.T.clear) return;
        const dx = p.x - nx, dz = p.z - nz, lx = dx * rx + dz * rz, lz = dx * fx + dz * fz, c = Math.cos(p.yaw), s = Math.sin(p.yaw);
        if (!touches(v.plan, lx, lz, p.r, p.hx, p.hz, c * rx - s * rz, c * fx - s * fz, s * rx + c * rz, s * fx + c * fz)) return;
        const k = sp > 3.5 ? 1.12 : 0.6, sd = Math.sign(lx) || 1, up = Math.min(5, 1 + sp * 0.12) * Math.min(1, 40 / p.mass + 0.3);
        knock(p, lv.x * k + rx * sd * sp * 0.18, up, lv.z * k + rz * sd * sp * 0.18, (Math.random() - 0.5) * sp * 0.6, (Math.random() - 0.5) * sp * 0.4, (Math.random() - 0.5) * sp * 0.6);
        if (!v.kinematic) { const f = Math.min(0.5, (p.mass * 1.1) / (M + p.mass)); v.body.setLinvel({ x: lv.x * (1 - f), y: lv.y, z: lv.z * (1 - f) }, true); }
        if (sp > 4 && g.audio) { try { g.audio.play(p.mass > 40 ? 'crash' : 'bodyhit', { pos: new V3(p.x, p.y + 0.5, p.z), vol: Math.min(0.8, sp / 25) * (p.mass > 40 ? 0.5 : 1) }); } catch (x) {} }
      });
    }
  }
  let tick0 = 0,
    stuckT = 0;
  const PST = new Set(['walk', 'flee', 'cross', 'idle', 'wait']);
  function tick(g, dt) {
    if (!P.ready) {
      return;
    }
    let pp = g.player.pos,
      cp = g.cam && g.cam.cam ? g.cam.cam.position : pp;
    if ((nextStream -= dt) <= 0 || Math.abs(pp.x - lastPX) + Math.abs(pp.z - lastPZ) > 25) {
      nextStream = 0.2;
      update(g);
    }
    tick0 += dt;
    let bs = tick0 > 0.4;
    if (bs) {
      tick0 = 0;
    }
    for (let k = P.dyn.length - 1; k >= 0; k--) {
      let p = P.dyn[k],
        b = p.body;
      if (!b) {
        P.dyn.splice(k, 1);
        continue;
      }
      let t = b.translation(),
        r = b.rotation();
      p.t += dt;
      if (!(t.y > -8) || !Number.isFinite(t.x + t.y + t.z)) {
        restore(p);
        P.dyn.splice(k, 1);
        continue;
      }
      _q.set(r.x, r.y, r.z, r.w);
      _o.set(0, -p.hy, 0).applyQuaternion(_q);
      _v.set(t.x + _o.x, t.y + _o.y, t.z + _o.z);
      setInst(p, _v, _q);
      if (p.t > 1.5 && !p.damp) {
        p.damp = 1;
        b.setLinearDamping(0.6);
        b.setAngularDamping(1.4);
      }
      let lv = b.linvel();
      p.still = b.isSleeping() || Math.hypot(lv.x, lv.y, lv.z) < 0.3 ? p.still + dt : 0;
      let far = (t.x - pp.x) ** 2 + (t.z - pp.z) ** 2;
      if ((p.still > 4 && (far > 130 * 130 || (P.dyn.length > 40 && far > 45 * 45 && p.t > 20))) || (p.t > 12 && far > 160 * 160)) {
        restore(p);
        P.dyn.splice(k, 1);
        continue;
      }
      if (bs && p.still < 1.5) {
        p.meshes.forEach(m => m.computeBoundingSphere());
      }
    }
    let peds = g.peds && g.peds.list;
    if (peds) {
      for (let q of peds) {
        if (!q.alive || !PST.has(q.state)) {
          continue;
        }
        let x = q.pos.x,
          z = q.pos.z;
        if ((x - cp.x) ** 2 + (z - cp.z) ** 2 > 2e4) {
          continue;
        }
        let hd = q.heading,
          hx = Math.sin(hd),
          hz = Math.cos(hd),
          y = q.pos.y,
          mv = (q.speed || 0) * dt;
        near(x, z, 1.6, i => {
          let o = i * 10;
          if (!(OB[o + 9] & 4) || OB[o + 6] > y + 1.9 || OB[o + 7] < y + 0.1) {
            return;
          }
          let d = sdist(i, q.pos.x, q.pos.z);
          if (d > PR + 1.1) {
            return;
          }
          let nx = SD.nx,
            nz = SD.nz;
          if (d < PR) {
            q.pos.x += nx * (PR - d);
            q.pos.z += nz * (PR - d);
          }
          let ap = -(hx * nx + hz * nz);
          if (ap > 0.1 && mv > 0) {
            let tx = -nz,
              tz = nx,
              dt2 = tx * hx + tz * hz;
            if (dt2 < 0 || (dt2 === 0 && i & 1)) {
              tx = -tx;
              tz = -tz;
            }
            let w = Math.min(1, (1 - Math.max(0, d - PR) / 1.1) * ap * 1.3);
            q.pos.x += tx * mv * w;
            q.pos.z += tz * mv * w;
            let want = Math.atan2(tx * w + hx * (1 - w), tz * w + hz * (1 - w)),
              dh = Math.atan2(Math.sin(want - q.heading), Math.cos(want - q.heading));
            q.heading += dh * Math.min(1, dt * 5 * w);
            if (q.c) {
              q.c.heading = q.heading;
              q.c.root.rotation.y = q.heading;
            }
          }
        });
      }
    }
    if (g.player.state === 'foot' && (stuckT += dt) > 0.25) {
      stuckT = 0;
      let b = g.player.body,
        t = b.translation(),
        px = t.x,
        pz = t.z,
        mx = 0,
        mz = 0;
      near(px, pz, 2, i => {
        let o = i * 10;
        if (!(OB[o + 9] & 4) || OB[o + 6] > t.y + 1.5 || OB[o + 7] < t.y + 0.3) {
          return;
        }
        let d = sdist(i, px, pz);
        if (d < 0.18) {
          mx += SD.nx * (0.36 - d);
          mz += SD.nz * (0.36 - d);
        }
      });
      if (mx || mz) {
        g.player.teleport(new V3(px + mx, t.y + 0.05, pz + mz), g.player.heading);
        P.unstuck++;
      }
    }
  }
  P.clear = (x, z, r) => {
    let n = 0;
    near(x, z, r + 2, i => {
      let o = i * 10,
        p = REF[i];
      if (!(OB[o + 9] & 4) || sdist(i, x, z) > r) {
        return;
      }
      OB[o + 9] &= -5;
      n++;
      if (p) {
        if (p.body) {
          restore(p);
        }
        p.st = 0;
        OB[o + 9] &= -5;
        _s.set(0, 0, 0);
        _m.compose(_v.set(p.x, -50, p.z), _q.set(0, 0, 0, 1), _s);
        for (let m of p.meshes) {
          m.setMatrixAt(p.idx, _m);
          m.instanceMatrix.needsUpdate = true;
        }
      }
    });
    for (let i = 0; i < nSF; i++) {
      let b = i * 12;
      if (SON[i] && SK[i] !== 3 && (SF[b + 1] - x) ** 2 + (SF[b + 3] - z) ** 2 < r * r) {
        rmSF(i);
        SON[i] = 0;
      }
    }
    return n;
  };
  P.blocked = (x, z, r = 0.4, y = 0) => {
    let hit = false;
    near(x, z, r + 2, i => {
      let o = i * 10;
      if (!(hit || !(OB[o + 9] & 4) || OB[o + 6] > y + 1.8 || OB[o + 7] < y + 0.1)) {
        if (sdist(i, x, z) < r) {
          hit = OBK[i];
        }
      }
    });
    return hit;
  };
  P.knock = knock;
  // round what stands in the way, for the cheap people of the crowd (features/crowd-swap.js): the sideways speed (out.x, out.z) that takes somebody who walks in direction (hx, hz) past it
  P.around = (x, z, y, hx, hz, v, out) => {
    out.x = out.z = 0;
    near(x, z, 1.7, i => {
      const o = i * 10;
      if (!(OB[o + 9] & 4) || OB[o + 6] > y + 1.9 || OB[o + 7] < y + 0.1) return;
      const d = sdist(i, x, z), nx = SD.nx, nz = SD.nz;
      if (d > PR + 1.2) return;
      if (d < PR) { out.x += nx * (PR - d) * 5; out.z += nz * (PR - d) * 5; }
      const ap = -(hx * nx + hz * nz);
      if (ap <= 0.1 || v < 0.1) return;
      let tx = -nz, tz = nx;
      if (tx * hx + tz * hz < 0 || (Math.abs(tx * hx + tz * hz) < 0.02 && i & 1)) { tx = -tx; tz = -tz; }
      const w = Math.min(1, (1 - Math.max(0, d - PR) / 1.2) * ap * 1.4);
      out.x += (tx - hx * 0.6) * v * w;
      out.z += (tz - hz * 0.6) * v * w;
    });
    return out;
  };
  // the nearest thing one can tip over: bins, newspaper boxes, chairs … (somebody who is chased throws it behind him)
  P.loose = (x, z, r = 1.4) => {
    let best = null, bd = r;
    near(x, z, r + 1, i => {
      const p = REF[i];
      if (!p || p.st !== 1 || !p.mass || p.mass > 80) return;
      const d = Math.hypot(p.x - x, p.z - z);
      if (d < bd) { bd = d; best = p; }
    });
    return best;
  };
  HWX.boot.push(g => {
    try {
      boot(g);
    } catch (e) {
      console.error('props boot', e);
    }
  });
  HWX.sub.push(sub);
  HWX.tick.push(tick);
})();
