import { PADS } from '../world/fort.js';
import * as THREE from 'three';
import { HWX } from '../core/hooks.js';
import { MAP } from '../world/citygen.js';
import { hwLean } from '../core/vendor-hooks.js';
import { membership, GROUPS } from '../world/physics.js';
import { smooth, clamp, angWrap, angDamp, damp } from '../core/utils.js';
import { hwCS } from '../core/camshake.js';
import { buildHeli, rotorDisc, GUN } from './heli-shape.js';
import { Board } from './flight-hud.js';
import { Glow } from './flight-fx.js';
import { RotorVoice } from './flight-audio.js';
import { day, flightMats, boardMat, paintMat } from './flight-kit.js';

/*HWX:boat*/ (() => {
  // ---- Hawkline H2 procedural model (bundle-scope names: Hr BufferGeometry, Ar Float32BufferAttribute, gi Mesh, Bn Group, z Color)
  function hwGB(alpha) {
    const P = [],
      N = [],
      C = [],
      I = [];
    const b = {
      P,
      N,
      C,
      I,
      v(x, y, zz, nx, ny, nz, c) {
        P.push(x, y, zz);
        N.push(nx, ny, nz);
        C.push(c[0], c[1], c[2]);
        if (alpha) {
          C.push(c.length > 3 ? c[3] : 1);
        }
        return P.length / 3 - 1;
      },
      tri(a, bb, cc) {
        I.push(a, bb, cc);
      },
      quad(a, bb, cc, d) {
        I.push(a, bb, cc, a, cc, d);
      },
      // superellipse loft along z. secs: [z, cy, w, h, nTop, nBot]; colorFn(z,s,c)->rgb; maskFn(z,s,c)->bool (keep quad)
      loft(secs, seg, colorFn, maskFn, inset, flip) {
        const rows = [],
          ns = secs.length;
        for (let i = 0; i < ns; i++) {
          const [zz, cy, w0, h0, nT, nB] = secs[i],
            w = Math.max(0.002, w0 - (inset || 0)),
            h = Math.max(0.002, h0 - (inset || 0)),
            r = [];
          for (let j = 0; j <= seg; j++) {
            const t = (j / seg) * Math.PI * 2,
              c = Math.cos(t),
              s = Math.sin(t),
              n = s >= 0 ? nT : nB,
              e = 2 / n;
            r.push([Math.sign(c) * Math.pow(Math.abs(c), e) * w, cy + Math.sign(s) * Math.pow(Math.abs(s), e) * h, zz, s, c]);
          }
          rows.push(r);
        }
        const idx = [];
        for (let i = 0; i < ns; i++) {
          const ri = [];
          for (let j = 0; j <= seg; j++) {
            const p = rows[i][j],
              pa = rows[Math.min(ns - 1, i + 1)][j],
              pb = rows[Math.max(0, i - 1)][j],
              pl = rows[i][(j + 1) % (seg + 1) || 1],
              pr = rows[i][j === 0 ? seg - 1 : j - 1];
            let ax = pa[0] - pb[0],
              ay = pa[1] - pb[1],
              az = pa[2] - pb[2];
            if (Math.hypot(ax, ay, az) < 1e-5) {
              ax = 0;
              ay = 0;
              az = 1;
            }
            const bx = pl[0] - pr[0],
              by = pl[1] - pr[1],
              bz = pl[2] - pr[2];
            let nx = ay * bz - az * by,
              ny = az * bx - ax * bz,
              nz = ax * by - ay * bx;
            const L0 = Math.hypot(nx, ny, nz) || 1;
            nx /= L0;
            ny /= L0;
            nz /= L0;
            if (flip) {
              nx = -nx;
              ny = -ny;
              nz = -nz;
            }
            ri.push(b.v(p[0], p[1], p[2], nx, ny, nz, colorFn(p[2], p[3], p[4], p[1])));
          }
          idx.push(ri);
        }
        for (let i = 0; i < ns - 1; i++) {
          for (let j = 0; j < seg; j++) {
            const zc = (rows[i][j][2] + rows[i + 1][j][2]) / 2,
              tc = ((j + 0.5) / seg) * Math.PI * 2;
            if (maskFn && !maskFn(zc, Math.sin(tc), Math.cos(tc))) {
              continue;
            }
            const a = idx[i][j],
              bb = idx[i][j + 1],
              cc = idx[i + 1][j + 1],
              d = idx[i + 1][j];
            if (flip) {
              b.quad(a, d, cc, bb);
            } else {
              b.quad(a, bb, cc, d);
            }
          }
        }
        return b;
      },
      tube(pts, rad, seg, col) {
        let prevN = null;
        const rings = [];
        for (let i = 0; i < pts.length; i++) {
          const p = pts[i],
            q = pts[Math.min(pts.length - 1, i + 1)],
            o = pts[Math.max(0, i - 1)];
          let tx = q[0] - o[0],
            ty = q[1] - o[1],
            tz = q[2] - o[2];
          const tl = Math.hypot(tx, ty, tz) || 1;
          tx /= tl;
          ty /= tl;
          tz /= tl;
          let nx, ny, nz;
          if (!prevN) {
            const a = Math.abs(ty) < 0.9 ? [0, 1, 0] : [1, 0, 0];
            nx = a[1] * tz - a[2] * ty;
            ny = a[2] * tx - a[0] * tz;
            nz = a[0] * ty - a[1] * tx;
          } else {
            const d = prevN[0] * tx + prevN[1] * ty + prevN[2] * tz;
            nx = prevN[0] - d * tx;
            ny = prevN[1] - d * ty;
            nz = prevN[2] - d * tz;
          }
          const nl = Math.hypot(nx, ny, nz) || 1;
          nx /= nl;
          ny /= nl;
          nz /= nl;
          prevN = [nx, ny, nz];
          const bx = ty * nz - tz * ny,
            by = tz * nx - tx * nz,
            bz = tx * ny - ty * nx,
            r = [];
          for (let j = 0; j <= seg; j++) {
            const a = (j / seg) * Math.PI * 2,
              c = Math.cos(a),
              s = Math.sin(a),
              dx = nx * c + bx * s,
              dy = ny * c + by * s,
              dz = nz * c + bz * s;
            r.push(b.v(p[0] + dx * rad, p[1] + dy * rad, p[2] + dz * rad, dx, dy, dz, col));
          }
          rings.push(r);
        }
        for (let i = 0; i < rings.length - 1; i++) {
          for (let j = 0; j < seg; j++) {
            b.quad(rings[i][j], rings[i + 1][j], rings[i + 1][j + 1], rings[i][j + 1]);
          }
        }
        return b;
      },
      // box with optional rotation about y (yaw) and x (pitch)
      box(cx, cy, cz, sx, sy, sz, col, ry, rx) {
        const cyw = Math.cos(ry || 0),
          syw = Math.sin(ry || 0),
          cp = Math.cos(rx || 0),
          sp = Math.sin(rx || 0);
        const T = (x, y, zz) => {
          const y1 = y * cp - zz * sp,
            z1 = y * sp + zz * cp;
          return [cx + x * cyw + z1 * syw, cy + y1, cz - x * syw + z1 * cyw];
        };
        const F = [
          [
            [1, 0, 0],
            [0, 1, 0],
            [0, 0, 1],
          ],
          [
            [-1, 0, 0],
            [0, 1, 0],
            [0, 0, -1],
          ],
          [
            [0, 1, 0],
            [0, 0, 1],
            [1, 0, 0],
          ],
          [
            [0, -1, 0],
            [0, 0, -1],
            [1, 0, 0],
          ],
          [
            [0, 0, 1],
            [-1, 0, 0],
            [0, 1, 0],
          ],
          [
            [0, 0, -1],
            [1, 0, 0],
            [0, 1, 0],
          ],
        ];
        const hs = [sx / 2, sy / 2, sz / 2];
        for (const [n, u, w] of F) {
          const k = [];
          for (const [a, c] of [
            [-1, -1],
            [1, -1],
            [1, 1],
            [-1, 1],
          ]) {
            const x = (n[0] + u[0] * a + w[0] * c) * hs[0],
              y = (n[1] + u[1] * a + w[1] * c) * hs[1],
              zz = (n[2] + u[2] * a + w[2] * c) * hs[2];
            const p = T(x, y, zz),
              q = T(n[0], n[1], n[2]),
              o = T(0, 0, 0);
            k.push(b.v(p[0], p[1], p[2], q[0] - o[0], q[1] - o[1], q[2] - o[2], col));
          }
          n[2] ? b.quad(k[0], k[3], k[2], k[1]) : b.quad(k[0], k[1], k[2], k[3]); // all six sides look outwards
        }
        return b;
      },
      // convex polygon (2D pts) extruded: plane 'zy' (thickness along x) or 'xz' (thickness along y)
      slab(pts, plane, off, th, col) {
        const M = (a, c, d) => (plane === 'zy' ? [off + d, c, a] : [a, off + d, c]);
        const nrm = plane === 'zy' ? [1, 0, 0] : [0, 1, 0];
        for (const sd of [1, -1]) {
          const k = pts.map(([a, c]) => {
            const p = M(a, c, (sd * th) / 2);
            return b.v(p[0], p[1], p[2], nrm[0] * sd, nrm[1] * sd, nrm[2] * sd, col);
          });
          for (let i = 1; i < k.length - 1; i++) {
            if (sd > 0) {
              b.tri(k[0], k[i], k[i + 1]);
            } else {
              b.tri(k[0], k[i + 1], k[i]);
            }
          }
        }
        for (let i = 0; i < pts.length; i++) {
          const [a0, c0] = pts[i],
            [a1, c1] = pts[(i + 1) % pts.length];
          let ea = a1 - a0,
            ec = c1 - c0;
          const el = Math.hypot(ea, ec) || 1;
          const na = ec / el,
            nc = -ea / el;
          const n3 = plane === 'zy' ? [0, nc, na] : [na, 0, nc];
          const q = [M(a0, c0, th / 2), M(a1, c1, th / 2), M(a1, c1, -th / 2), M(a0, c0, -th / 2)].map(p =>
            b.v(p[0], p[1], p[2], n3[0], n3[1], n3[2], col),
          );
          b.quad(q[0], q[3], q[2], q[1]);
        }
        return b;
      },
      // cylinder along an axis ('x','y','z') centred at (cx,cy,cz)
      cyl(cx, cy, cz, r0, r1, len, seg, axis, col, caps) {
        const pt = (a, rr, h) => {
          const c = Math.cos(a) * rr,
            s = Math.sin(a) * rr;
          return axis === 'y' ? [cx + c, cy + h, cz + s] : axis === 'x' ? [cx + h, cy + c, cz + s] : [cx + c, cy + s, cz + h];
        };
        const nr = a => {
          const c = Math.cos(a),
            s = Math.sin(a);
          return axis === 'y' ? [c, 0, s] : axis === 'x' ? [0, c, s] : [c, s, 0];
        };
        const lo = [],
          hi = [];
        for (let j = 0; j <= seg; j++) {
          const a = (j / seg) * Math.PI * 2,
            n = nr(a),
            p0 = pt(a, r0, -len / 2),
            p1 = pt(a, r1, len / 2);
          lo.push(b.v(p0[0], p0[1], p0[2], n[0], n[1], n[2], col));
          hi.push(b.v(p1[0], p1[1], p1[2], n[0], n[1], n[2], col));
        }
        for (let j = 0; j < seg; j++) {
          if (axis === 'y') {
            b.quad(lo[j], hi[j], hi[j + 1], lo[j + 1]);
          } else {
            b.quad(lo[j], lo[j + 1], hi[j + 1], hi[j]);
          }
        }
        if (caps) {
          for (const [h, rr, sd] of [
            [len / 2, r1, 1],
            [-len / 2, r0, -1],
          ]) {
            const an = axis === 'y' ? [0, sd, 0] : axis === 'x' ? [sd, 0, 0] : [0, 0, sd],
              cp = pt(0, 0, h),
              c0 = b.v(cp[0], cp[1], cp[2], an[0], an[1], an[2], col),
              r = [];
            for (let j = 0; j <= seg; j++) {
              const p = pt((j / seg) * Math.PI * 2, rr, h);
              r.push(b.v(p[0], p[1], p[2], an[0], an[1], an[2], col));
            }
            for (let j = 0; j < seg; j++) {
              if (sd > 0 !== (axis !== 'y')) {
                b.tri(c0, r[j + 1], r[j]);
              } else {
                b.tri(c0, r[j], r[j + 1]);
              }
            }
          }
        }
        return b;
      },
      // flat ring / disc in the xz plane (normal +y), per-vertex colour by radius
      ring(cx, cy, cz, r0, r1, seg, colFn, rsteps) {
        const rs = rsteps || [r0, r1],
          rows = [];
        for (const rr of rs) {
          const r = [];
          for (let j = 0; j <= seg; j++) {
            const a = (j / seg) * Math.PI * 2;
            r.push(b.v(cx + Math.cos(a) * rr, cy, cz + Math.sin(a) * rr, 0, 1, 0, colFn(rr, a)));
          }
          rows.push(r);
        }
        for (let i = 0; i < rows.length - 1; i++) {
          for (let j = 0; j < seg; j++) {
            b.quad(rows[i][j], rows[i][j + 1], rows[i + 1][j + 1], rows[i + 1][j]);
          }
        }
        return b;
      },
      geo() {
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
        g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
        g.setAttribute('color', new THREE.Float32BufferAttribute(C, alpha ? 4 : 3));
        g.setIndex(I);
        g.computeBoundingSphere();
        return g;
      },
    };
    return b;
  }
  function hwPadGeo() {
    const p = hwGB(),
      CON = [0.62, 0.62, 0.6],
      Y = [0.95, 0.75, 0.12],
      W = [0.94, 0.94, 0.92];
    p.cyl(0, 0.07, 0, 7.7, 7.6, 0.14, 40, 'y', CON, true);
    p.ring(0, 0.17, 0, 6.0, 6.4, 40, () => Y);
    p.box(-1.1, 0.168, 0, 0.55, 0.01, 4.0, W);
    p.box(1.1, 0.168, 0, 0.55, 0.01, 4.0, W);
    p.box(0, 0.168, 0, 1.7, 0.01, 0.55, W);
    return p.geo();
  }

  // ---- Hawkline H2 flyable helicopter (bundle scope: L Vector3, Ht Quaternion, Bn Group, gi Mesh, ii MeshBasicMaterial, bh clamp, Sh smoothstep, Ch damp, Eh angle damp, Th wrap)
  const HW_NAME = 'Hawkline H2',
    hwS = {
      list: [],
      err: 0,
      subs: 0,
      roofDone: new Set(),
      mats: null,
      geo: {},
      ui: null,
      hud: null,
      promptT: 0,
      frame: 0,
      g: null,
    },
    hwQ = new THREE.Quaternion(),
    hwQ2 = new THREE.Quaternion(),
    hwA = new THREE.Vector3(),
    hwB = new THREE.Vector3(),
    hwC = new THREE.Vector3(),
    hwUP = new THREE.Vector3(),
    hwFW = new THREE.Vector3(),
    hwLF = new THREE.Vector3(),
    hwF = new THREE.Vector3(),
    hwW = new THREE.Vector3(),
    hwE = new THREE.Vector3();
  function hwLog(e) {
    if (hwS.err++ < 4) {
      console.error('[heli]', e);
    }
  }
  function hwWaterY(x, z) {
    let w = HWX.water;
    if (w && typeof w.isWater == 'function') {
      try {
        if (!w.isWater(x, z)) {
          return null;
        }
        let s = typeof w.surfaceY == 'function' ? w.surfaceY(x, z) : w.surfaceY;
        return Number.isFinite(s) ? s : MAP.seaY;
      } catch (e) {
        hwLog(e);
      }
    }
    return x > MAP.shoreX ? MAP.seaY : null;
  }
  function hwMatsGet(g) {
    return (hwS.mats ||= { vc: g.world.mats.m.vcolor, ...flightMats(g), kits: {} });
  }
  // shape and paint of one livery, built once
  function hwKit(g, liv) {
    let M = hwMatsGet(g),
      K = M.kits[liv];
    if (K) {
      return K;
    }
    let lean = hwLean() || g.engine.qualityName === 'low',
      A = buildHeli(liv, { lean, tex: lean ? 0.5 : 1 }),
      G = hwS.geo;
    G.disc ||= rotorDisc(5.35, 4, 0.3, lean ? 48 : 72);
    G.tdisc ||= rotorDisc(0.8, 2, 0.08, 24);
    hwS.board ||= new Board('heli');
    hwS.dial ||= boardMat(g, hwS.board);
    K = M.kits[liv] = { A, paint: paintMat(g, A.canvas, lean) };
    A.canvas = null;
    return K;
  }
  // make a rooftop landable: building colliders reach the parapet top, the visible roof is lower
  function hwRoofFix(g, col) {
    if (hwS.roofDone.has(col.handle)) {
      return;
    }
    hwS.roofDone.add(col.handle);
    let he = col.halfExtents && col.halfExtents();
    if (!he || he.y < 2.5 || he.x < 3 || he.z < 3) {
      return;
    }
    let t = col.translation(),
      top = t.y + he.y,
      bot = t.y - he.y,
      lot = g.city && g.city.lots && g.city.lots.find(l => t.x > l.x0 && t.x < l.x1 && t.z > l.z0 && t.z < l.z1);
    if (!lot) {
      return;
    }
    let p =
      lot.type === 'midrise' || lot.type === 'shop'
        ? 1
        : lot.type === 'deco'
          ? Math.min(he.x, he.z) < 4.3
            ? 0.5
            : 1.1
          : lot.type === 'tower'
            ? bot < 0.6
              ? 0.8
              : 1.2
            : 0;
    if (!p) {
      return;
    }
    let par = col.parent(),
      pt = par
        ? par.translation()
        : {
            x: 0,
            y: 0,
            z: 0,
          },
      R = g.physics.R,
      w = g.physics.world,
      u = g.physics.handles.get(col.handle),
      grp = col.collisionGroups(),
      rx = t.x - pt.x,
      ry = t.y - pt.y,
      rz = t.z - pt.z,
      k = 0.14,
      hy = p / 2;
    col.setHalfExtents({
      x: he.x,
      y: he.y - p / 2,
      z: he.z,
    });
    col.setTranslationWrtParent({
      x: rx,
      y: ry - p / 2,
      z: rz,
    });
    for (let [ox, oz, ex, ez] of [
      [he.x - k, 0, k, he.z],
      [-he.x + k, 0, k, he.z],
      [0, he.z - k, he.x, k],
      [0, -he.z + k, he.x, k],
    ]) {
      let c = w.createCollider(
        R.ColliderDesc.cuboid(ex, hy, ez)
          .setTranslation(rx + ox, ry + he.y - hy, rz + oz)
          .setCollisionGroups(grp)
          .setFriction(col.friction()),
        par,
      );
      if (u) {
        g.physics.handles.set(c.handle, u);
      }
    }
  }
  const HARD = 1.06; // steepest bank in a turn, radians
  var HwHeli = class {
    constructor(g, sp) {
      let m = hwMatsGet(g),
        kit = hwKit(g, sp.liv),
        A = kit.A,
        G = hwS.geo;
      this.kit = kit;
      this.g = g;
      this.home = sp;
      this.liv = sp.liv;
      this.health = 1e3;
      this.rpm = 0;
      this.ctl = {
        pitch: 0,
        yaw: 0,
        roll: 0,
        col: 0,
      };
      this.pilot = null;
      this.prevP = new THREE.Vector3();
      this.curP = new THREE.Vector3();
      this.prevQ = new THREE.Quaternion();
      this.curQ = new THREE.Quaternion();
      this.lastV = new THREE.Vector3();
      this.vel = new THREE.Vector3();
      this.agl = 0;
      this.speed = 0;
      this.yawA = sp.yaw || 0;
      this.rotA = 0;
      this.trA = 0;
      this.t = Math.random() * 100;
      this.seed = Math.random() * 6.28;
      this.mass = 1350;
      this.idleT = 0;
      this.subN = 0;
      let grp = (this.group = new THREE.Group()),
        L0 = !hwLean(),
        near = (this.near = new THREE.Group()),
        mk = (geo, mat, par, at) => {
          let e = new THREE.Mesh(geo, mat);
          e.receiveShadow = L0;
          if (at) {
            e.position.set(...at);
          }
          par.add(e);
          return e;
        };
      grp.add(near);
      mk(A.body, kit.paint, near);
      mk(A.cabin, m.vc, near);
      mk(A.panel, hwS.dial, near);
      this.cyc = A.cyclic.at.map(a => mk(A.cyclic.geo, m.vc, near, a));
      this.col = A.coll.at.map(a => mk(A.coll.geo, m.vc, near, a));
      mk(A.glass, m.glass, near).renderOrder = 2;
      // simple version for the distance; close by it only throws the shadow (layer 1 = shadow cameras)
      this.far = mk(A.far, kit.paint, grp);
      this.far.castShadow = L0;
      if (A.arms) {
        // the army's: a gun that turns with the aim (features/airarms.js sets `aimed`), and rocket heads that vanish one by one
        let w = A.arms,
          yaw = (this.gunYaw = mk(w.yaw, kit.paint, near, GUN.at)),
          up = (this.gunUp = mk(w.pitch, kit.paint, yaw, [0, GUN.drop, 0])),
          tips = new THREE.BufferGeometry();
        this.gunBars = mk(w.barrels, kit.paint, up);
        for (let k of ['position', 'normal', 'uv']) {
          tips.setAttribute(k, w.tips.attributes[k]);
        }
        tips.setIndex(w.tips.index);
        tips.boundingSphere = w.tips.boundingSphere;
        this.tips = mk(tips, kit.paint, near);
        this.aimed = { y: 0, p: 0, spin: 0, v: 0 };
      }
      let rp = (this.rotor = new THREE.Group());
      rp.position.set(0, 3.12, -0.1);
      grp.add(rp);
      this.blades = mk(A.rotor, kit.paint, rp);
      this.blades.castShadow = L0;
      this.discMat = m.air.clone();
      this.disc = mk(G.disc, this.discMat, rp, [0, 0.07, 0]);
      this.disc.renderOrder = 3;
      this.disc.visible = this.disc.receiveShadow = false;
      let tp = (this.tailRotor = new THREE.Group());
      tp.position.set(0.2, 2.55, -6.05);
      grp.add(tp);
      this.tBlades = mk(A.tail, kit.paint, tp);
      this.tDisc = mk(G.tdisc, this.discMat, tp);
      this.tDisc.rotation.set(0, 0, Math.PI / 2);
      this.tDisc.renderOrder = 3;
      this.tDisc.visible = this.tDisc.receiveShadow = false;
      this.glow = new Glow([
        ...A.lamps.map(([p, c]) => [...p, ...c, 0.1]),
        ...A.beacons.map(p => [...p, 0, 0, 0, 0.3]),
        [...A.landing, 0, 0, 0, 0.4, [0, -0.25, 1, 4]],
      ]);
      grp.add(this.glow.pts);
      this.voice = new RotorVoice(g);
      this.lod(false);
      g.engine.scene.add(grp);
      this.makeBody(sp.x, sp.y, sp.z, sp.yaw || 0);
    }
    makeBody(x, y, z, yaw) {
      let g = this.g,
        R = g.physics.R,
        w = g.physics.world;
      hwQ.setFromAxisAngle(hwA.set(0, 1, 0), yaw);
      let b = (this.body = w.createRigidBody(
          R.RigidBodyDesc.dynamic()
            .setTranslation(x, y, z)
            .setRotation({
              x: hwQ.x,
              y: hwQ.y,
              z: hwQ.z,
              w: hwQ.w,
            })
            .setLinearDamping(0.02)
            .setAngularDamping(1.2)
            .setCanSleep(true)
            .setCcdEnabled(true),
        )),
        gr = membership(GROUPS.CAR, GROUPS.STATIC | GROUPS.CAR | GROUPS.PROP | GROUPS.DEBRIS),
        M = this.mass,
        cols = (this.cols = []),
        add = (d, main) => {
          d.setCollisionGroups(gr)
            .setFriction(main === 2 ? 0.9 : 0.5)
            .setRestitution(0.05);
          if (!main) {
            d.setDensity(0);
          }
          if (main) {
            d.setActiveEvents(R.ActiveEvents.CONTACT_FORCE_EVENTS);
            d.setContactForceEventThreshold(M * 6);
          }
          let c = w.createCollider(d, b);
          cols.push(c);
          g.vehicles.byCollider.set(c.handle, this);
          g.physics.handles.set(c.handle, {
            kind: 'heli',
            static: false,
          });
          return c;
        };
      let cab = R.ColliderDesc.roundCuboid(0.5, 0.52, 1.52, 0.22).setTranslation(0, 1.5, 0.55);
      cab.setMassProperties(
        M,
        {
          x: 0,
          y: 1.45,
          z: 0.05,
        },
        {
          x: 3600,
          y: 3800,
          z: 1150,
        },
        {
          x: 0,
          y: 0,
          z: 0,
          w: 1,
        },
      );
      add(cab, 1);
      add(R.ColliderDesc.cuboid(0.4, 0.26, 1.15).setTranslation(0, 2.45, -0.3));
      add(R.ColliderDesc.cuboid(0.2, 0.22, 2.6).setTranslation(0, 1.95, -3.6));
      add(R.ColliderDesc.cuboid(0.05, 0.62, 0.38).setTranslation(0, 2.7, -6.12));
      if (this.gunUp) {
        add(R.ColliderDesc.cuboid(1.74, 0.2, 0.66).setTranslation(0, 0.98, -0.5)); // stub wings and pods
      }
      add(R.ColliderDesc.cuboid(0.06, 0.07, 1.7).setTranslation(1.05, 0.07, 0.05), 2);
      add(R.ColliderDesc.cuboid(0.06, 0.07, 1.7).setTranslation(-1.05, 0.07, 0.05), 2);
      let t = b.translation(),
        r = b.rotation();
      this.prevP.set(t.x, t.y, t.z);
      this.curP.copy(this.prevP);
      this.prevQ.set(r.x, r.y, r.z, r.w);
      this.curQ.copy(this.prevQ);
      this.lastV.set(0, 0, 0);
      this.vInit = false;
      this.group.position.copy(this.curP);
      this.group.quaternion.copy(this.curQ);
      this.group.updateMatrixWorld(true);
    }
    removeBody() {
      let g = this.g;
      if (!this.body) {
        return;
      }
      for (let c of this.cols) {
        g.vehicles.byCollider.delete(c.handle);
        g.physics.handles.delete(c.handle);
      }
      g.physics.world.removeRigidBody(this.body);
      this.body = null;
      this.cols = [];
    }
    // full repair and put back on its pad
    reset() {
      this.hwDown = 0;
      let s = this.home,
        y = s.y;
      if (this.pilot) {
        hwRelease(this.pilot, this, false);
      }
      this.removeBody();
      this.health = 1e3;
      this.rpm = 0;
      this.dead = this.rotorBroken = this.tailLost = this.drowned = false;
      this.arms = undefined;
      this.deadT = 0;
      this.idleT = 0;
      this.wreck(false);
      this.blades.visible = this.tBlades.visible = true;
      this.needSnap = 3;
      this.makeBody(s.x, y + 0.6, s.z, s.yaw || 0);
    }
    // back to its pad; one from a cheat has none and is put away until the next time
    goHome() {
      if (this.home.home !== 'cheat') {
        return this.reset();
      }
      if (this.pilot) {
        return undefined;
      }
      this.removeBody();
      this.group.visible = false;
      this.voice.update(null, 0.1);
    }
    lod(near) {
      if (near === this.isNear) {
        return;
      }
      this.isNear = near;
      this.near.visible = near;
      this.far.layers.set(near ? 1 : 0);
    }
    wreck(on) {
      this.burnt = on;
      this.far.material = on ? hwS.mats.wreck : this.kit.paint;
      this.glow.pts.visible = !on;
      if (on) {
        this.lod(false);
      }
    }
    waterY() {
      let p = this.curP;
      return hwWaterY(p.x, p.z);
    }
    // physics substep
    step(dt) {
      let g = this.g,
        b = this.body;
      if (!b) {
        return;
      }
      let t = b.translation(),
        r = b.rotation();
      this.prevP.set(t.x, t.y, t.z);
      this.prevQ.set(r.x, r.y, r.z, r.w);
      this.subN++;
      if (this.needSnap) {
        if (--this.needSnap > 0) {
          b.setLinvel(
            {
              x: 0,
              y: 0,
              z: 0,
            },
            true,
          );
          return undefined;
        }
        let h = g.physics.ray(t.x, t.y + 40, t.z, 0, -1, 0, 90, GROUPS.STATIC | GROUPS.PROP, undefined, b);
        if (h) {
          let y = t.y + 40 - h.toi + 0.02;
          b.setTranslation(
            {
              x: t.x,
              y,
              z: t.z,
            },
            true,
          );
          b.setLinvel(
            {
              x: 0,
              y: 0,
              z: 0,
            },
            true,
          );
          b.setAngvel(
            {
              x: 0,
              y: 0,
              z: 0,
            },
            true,
          );
          this.prevP.set(t.x, y, t.z);
          this.home.y = y - 0.02;
        }
        b.sleep();
        this.vInit = false;
        this.agl = 0;
        this.speed = 0;
        this.vel.set(0, 0, 0);
        return;
      }
      let pil = !!this.pilot;
      if (b.isSleeping() && !pil && this.rpm <= 0 && (!this.dead || this.deadT > 15)) {
        this.vInit = false;
        return undefined;
      }
      let v = b.linvel(),
        M = this.mass,
        GR = 9.81;
      hwQ.set(r.x, r.y, r.z, r.w);
      hwUP.set(0, 1, 0).applyQuaternion(hwQ);
      hwFW.set(0, 0, 1).applyQuaternion(hwQ);
      hwLF.set(1, 0, 0).applyQuaternion(hwQ);
      if (!Number.isFinite(t.x + t.y + t.z + v.x + v.y + v.z)) {
        hwLog('non-finite heli state, resetting');
        return this.reset();
      }
      // impacts from velocity jumps
      {
        let dv = Math.hypot(v.x - this.lastV.x, v.y - this.lastV.y, v.z - this.lastV.z);
        if (this.vInit && dv > 4.2) {
          this.impact(dv, t);
        }
        this.lastV.set(v.x, v.y, v.z);
        this.vInit = true;
      }
      // height above whatever is below
      let h = g.physics.ray(t.x, t.y + 0.6, t.z, 0, -1, 0, 120, GROUPS.STATIC | GROUPS.CAR | GROUPS.PROP, undefined, b),
        agl = h ? h.toi - 0.6 : 120,
        wy = hwWaterY(t.x, t.z);
      if (h && h.user && h.user.kind === 'building' && agl < 9) {
        hwRoofFix(g, h.collider);
      }
      if (wy !== null && t.y - wy < agl) {
        agl = Math.max(0, t.y - wy);
        h = null;
      }
      this.agl = agl;
      this.groundHit = h;
      let on = pil && !this.dead && !this.drowned && this.health > 0;
      this.rpm = on
        ? Math.min(1, this.rpm + dt * (this.rpm < 0.6 ? 0.34 : 0.22))
        : Math.max(0, this.rpm - dt * (this.rotorBroken ? 0.9 : this.drowned ? 0.5 : 0.085));
      let eff = this.rotorBroken ? 0 : smooth(0.55, 1, this.rpm),
        c = this.ctl,
        gnd = agl < 0.3,
        upY = Math.max(0.31, hwUP.y),
        th = 0;
      // collective: hold or change climb rate
      if (eff > 0) {
        if (pil && on) {
          if (gnd && c.col <= 0.05 && Math.hypot(v.x, v.z) < 3) {
            th = M * GR * 0.25;
          } else {
            let vt = c.col > 0 ? c.col * 10 : c.col * 8.5;
            if (vt < 0) {
              vt = Math.max(vt, -(0.9 + 0.55 * agl));
            }
            if (t.y > 620) {
              vt = Math.min(vt, (660 - t.y) * 0.25);
            }
            let ay = clamp(2.4 * (vt - v.y), -7, 9);
            th = (M * (GR + ay)) / upY;
          }
        } else {
          th = M * GR * 0.8;
        }
      }
      th = clamp(th, 0, 3.2 * M * GR) * eff;
      if (agl < 5 && eff > 0) {
        th += M * GR * 0.1 * (1 - agl / 5) * eff * (v.y < 0 ? 1 : 0.4);
      }
      hwF.copy(hwUP).multiplyScalar(th);
      let T = (this.t += dt);
      // gentle drift while hovering
      if (eff > 0.5 && agl > 2) {
        let k = M * 0.15 * eff;
        hwF.x += k * (Math.sin(T * 0.31 + this.seed) + 0.6 * Math.sin(T * 0.83 + this.seed * 2));
        hwF.z += k * (Math.sin(T * 0.27 + this.seed * 3) + 0.6 * Math.sin(T * 0.71 + this.seed));
        hwF.y += k * 0.6 * Math.sin(T * 1.13 + this.seed);
      }
      // air drag and side-slip damping
      let hs = Math.hypot(v.x, v.z),
        psi = Math.atan2(hwFW.x, hwFW.z),
        sp = Math.sin(psi),
        cp = Math.cos(psi),
        fwd = v.x * sp + v.z * cp,
        lat = v.x * cp - v.z * sp;
      hwF.x -= 1.4 * v.x * hs;
      hwF.z -= 1.4 * v.z * hs;
      hwF.y -= 1.1 * v.y * Math.abs(v.y);
      if (eff > 0.3 && !gnd) {
        // side-slip turns into forward speed, so banked turns carve instead of skidding
        let k = M * (0.55 + 0.75 * Math.min(1, Math.abs(c.yaw)) * Math.min(1, hs / 25)) * eff, // a hard turn takes the speed along into the new direction
          kf = fwd > 2 ? Math.abs(lat) * k * 0.8 : 0;
        hwF.x += -cp * lat * k + sp * kf;
        hwF.z += sp * lat * k + cp * kf;
      }
      // map bounds
      {
        let k = M * 0.5,
          x0 = -2600,
          x1 = 1900,
          z0 = -2200,
          z1 = 2200;
        if (t.x < x0) {
          hwF.x += ((x0 - t.x) * 2 - v.x) * k;
        }
        if (t.x > x1) {
          hwF.x += ((x1 - t.x) * 2 - v.x) * k;
        }
        if (t.z < z0) {
          hwF.z += ((z0 - t.z) * 2 - v.z) * k;
        }
        if (t.z > z1) {
          hwF.z += ((z1 - t.z) * 2 - v.z) * k;
        }
        this.outside = t.x < x0 || t.x > x1 || t.z < z0 || t.z > z1;
        if (t.y > 668) {
          hwF.y -= (t.y - 668) * M * 2;
        }
      }
      // floating after ditching
      if (wy !== null && t.y < wy + 0.2) {
        let d = clamp(wy + 0.2 - t.y, 0, 2);
        hwF.y += M * GR * d * 1.25;
        hwF.x -= v.x * M * 1.2;
        hwF.z -= v.z * M * 1.2;
        hwF.y -= v.y * M * 1.6;
        if (t.y < wy + 0.12 && !this.drowned) {
          this.drowned = true;
          this.health = Math.min(this.health, 300);
          for (let i = 0; i < 30; i++) {
            g.fx.smoke.emit(
              hwA.set(t.x, wy + 0.2, t.z),
              hwB.set((Math.random() - 0.5) * 8, 2 + Math.random() * 4, (Math.random() - 0.5) * 8),
              1.4,
              0.6,
              2.5,
              [0.9, 0.95, 1, 0.6],
              [0.9, 0.95, 1, 0],
              1.2,
              6,
            );
          }
          g.audio.play('crash', {
            pos: this.curP,
            vol: 0.6,
          });
          if (this.pilot === g.player) {
            g.hud.notify(`The ${HW_NAME} ditched in the water.`);
          }
        }
      }
      b.resetForces(true);
      b.addForce(
        {
          x: hwF.x,
          y: hwF.y,
          z: hwF.z,
        },
        true,
      ); // attitude
      let th0 = Math.asin(clamp(-hwFW.y, -1, 1)),
        ph0 = Math.asin(clamp(hwLF.y, -1, 1)),
        w = b.angvel();
      if (pil && on && eff > 0.3 && !(gnd && c.col <= 0.05)) {
        // turning at speed banks by just the angle that keeps it from skidding; hands off it levels, brakes and hovers
        // (S at speed is the brake: the nose goes up much further than for flying backwards)
        let yr = c.yaw * 1.5 * (1 - 0.34 * Math.min(1, hs / 50)),
          tD = c.pitch ? c.pitch * (c.pitch * fwd < 0 ? 0.45 + 0.27 * Math.min(1, Math.abs(fwd) / 14) : 0.45) : clamp(-fwd * 0.055, -0.52, 0.52),
          pD = clamp(-Math.atan((Math.max(0, fwd) * yr) / 9.81) * 0.95 - c.roll * 0.42 + (c.roll ? 0 : clamp(lat * 0.045, -0.3, 0.3)), -HARD, HARD),
          wx = 3.4 * (tD - th0),
          wz = 3.4 * (pD - ph0);
        this.load = clamp((1 / upY - 1) * 1.6 + Math.max(0, -v.y - 2) * 0.09 + Math.max(0, c.col) * 0.4 + Math.abs(tD) * 0.3, 0, 1.2);
        hwW.copy(hwLF).multiplyScalar(wx).addScaledVector(hwFW, wz);
        hwW.y += yr;
        let k = Math.min(1, dt * 9);
        b.setAngvel(
          {
            x: w.x + (hwW.x - w.x) * k,
            y: w.y + (hwW.y - w.y) * k,
            z: w.z + (hwW.z - w.z) * k,
          },
          true,
        );
      } else if (this.tailLost && this.rpm > 0.3) {
        b.setAngvel(
          {
            x: w.x,
            y: w.y + (3.2 * this.rpm - w.y) * Math.min(1, dt * 2),
            z: w.z,
          },
          true,
        );
      }
      // rotor and tail strikes
      if (!this.rotorBroken && this.rpm > 0.3 && this.subN % 2 == 0) {
        let W = g.physics.world,
          R = g.physics.R,
          fl = R.QueryFilterFlags.EXCLUDE_SENSORS,
          gr = membership(65535, GROUPS.STATIC | GROUPS.CAR | GROUPS.PROP);
        hwA.set(0, 3.12, -0.1).applyQuaternion(hwQ).add(t);
        let hit = W.intersectionWithShape(hwA, r, (hwS.rShape ||= new R.Cylinder(0.12, 5.3)), fl, gr, undefined, b);
        if (hit) {
          this.rotorStrike();
        } else if (!this.tailLost) {
          hwA.set(0.2, 2.55, -6.05).applyQuaternion(hwQ).add(t);
          if (W.intersectionWithShape(hwA, r, (hwS.tShape ||= new R.Ball(0.75)), fl, gr, undefined, b)) {
            this.tailStrike();
          }
        }
      }
      this.vel.set(v.x, v.y, v.z);
      this.speed = Math.hypot(v.x, v.y, v.z);
      this.yawA = psi;
      if (t.y < -25) {
        this.reset();
      }
    }
    impact(dv, t) {
      let g = this.g,
        d = dv - 3.5,
        dmg = d * d * 9 + d * 20;
      if (!this.dead) {
        this.health -= dmg;
      }
      this.lastHit = performance.now();
      let p = hwA.set(t.x, t.y + 0.6, t.z),
        vol = clamp((dv - 3) / 14, 0.15, 1);
      g.audio.play('crash', {
        pos: p,
        vol,
      });
      if (dv > 6) {
        g.fx.sparks(p, 10);
      }
      let P = this.pilot;
      if (P === g.player) {
        g.cam.shake(Math.min(1, vol * 0.8));
        if (dv > 10) {
          P.damage((dv - 10) * 6, null, null, 'fall');
        }
      }
      if (this.health <= 0 && !this.dead) {
        this.explode();
      }
    }
    rotorStrike() {
      let g = this.g;
      this.rotorBroken = true;
      this.blades.visible = false;
      this.disc.visible = false;
      this.health = Math.min(this.health, 420) - 150;
      let p = this.rotor.getWorldPosition(hwB);
      g.fx.sparks(p, 30);
      g.audio.play('crash', {
        pos: p,
        vol: 1,
      });
      if (this.pilot === g.player) {
        g.cam.shake(1);
        g.hud.notify('Rotor strike!');
      }
      let b = this.body;
      if (b) {
        b.applyTorqueImpulse(
          {
            x: (Math.random() - 0.5) * 9e3,
            y: 6e3,
            z: (Math.random() - 0.5) * 9e3,
          },
          true,
        );
      }
    }
    tailStrike() {
      let g = this.g;
      this.tailLost = true;
      this.tBlades.visible = false;
      this.tDisc.visible = false;
      this.health -= 200;
      let p = this.tailRotor.getWorldPosition(hwB);
      g.fx.sparks(p, 16);
      g.audio.play('crash', {
        pos: p,
        vol: 0.8,
      });
      if (this.pilot === g.player) {
        g.hud.notify('Tail rotor hit!');
      }
    }
    explode() {
      let g = this.g,
        P = this.pilot;
      this.dead = true;
      this.deadT = 0;
      this.health = 0;
      if (P) {
        hwRelease(P, this, true);
      }
      let p = this.group.localToWorld(hwB.set(0, 1.6, 0)).clone();
      g.onExplosion(p, 1.4, this);
      this.wreck(true);
      this.disc.visible = this.tDisc.visible = this.tBlades.visible = false;
      this.rotorBroken = true;
      this.blades.visible = false;
      this.rpm = 0;
      let b = this.body;
      if (b) {
        b.wakeUp();
        b.applyImpulse(
          {
            x: 0,
            y: this.mass * 5,
            z: 0,
          },
          true,
        );
        b.applyTorqueImpulse(
          {
            x: 2500,
            y: 1500,
            z: -2000,
          },
          true,
        );
      }
    }
    onImpact(f, o) {
      if (this.body && this.body.isSleeping() && f > this.mass * 8) {
        this.body.wakeUp();
      }
    }
    // one render frame
    visual(dt, alpha) {
      if (this.vf === hwS.frame || !this.body) {
        return;
      }
      this.vf = hwS.frame;
      let g = this.g,
        t = this.body.translation(),
        r = this.body.rotation();
      this.curP.set(t.x, t.y, t.z);
      this.curQ.set(r.x, r.y, r.z, r.w);
      let G = this.group;
      G.position.lerpVectors(this.prevP, this.curP, alpha);
      G.quaternion.slerpQuaternions(this.prevQ, this.curQ, alpha);
      let rpm = this.rpm,
        c = this.ctl,
        mine = this.pilot === g.player,
        d2 = G.position.distanceToSquared(g.engine.camera.position),
        n = g.sky.night;
      if (!this.burnt) {
        this.lod(mine || d2 < (this.isNear ? 19600 : 14400));
      }
      G.visible = d2 < 5e6;
      // slow: real blades; fast: a veil that flickers slowly, as the eye sees it
      let o = this.rotorBroken ? 0 : smooth(0.35, 0.8, rpm);
      this.rotA = (this.rotA + dt * (o < 0.95 ? rpm * 24 : 2.6)) % 6.2832;
      this.rotor.rotation.set(c.pitch * 0.05 * o, this.rotA, 0);
      this.trA = (this.trA + dt * (o < 0.95 ? rpm * 60 : 4)) % 6.2832;
      this.tailRotor.rotation.x = this.trA;
      this.discMat.opacity = o;
      this.discMat.color.setScalar(day(g));
      this.disc.visible = o > 0.02 && !this.rotorBroken;
      this.tDisc.visible = o > 0.02 && !this.tailLost;
      this.blades.visible = !this.rotorBroken && o < 0.95;
      this.tBlades.visible = !this.tailLost && !this.dead && o < 0.95;
      this.disc.rotation.set(c.pitch * 0.05, 0, -c.roll * 0.05);
      if (this.gunUp && this.isNear) {
        let a = this.aimed,
          k = this.arms === undefined ? 8 : this.arms;
        a.spin = (a.spin + a.v * dt) % 6.2832;
        a.v = Math.max(0, a.v - dt * 40);
        if (!mine) {
          a.y = damp(a.y, 0, 2, dt);
          a.p = damp(a.p, 0, 2, dt);
        }
        this.gunYaw.rotation.y = a.y;
        this.gunUp.rotation.x = -a.p;
        this.gunBars.rotation.z = a.spin;
        if (k !== this.tipN) {
          this.tipN = k;
          this.tips.visible = k > 0;
          this.tips.geometry.setDrawRange(0, (this.tips.geometry.index.count / 8) * k);
        }
      }
      if (this.isNear) {
        for (let e of this.cyc) {
          e.rotation.set(c.pitch * 0.16, 0, c.roll * -0.16 - c.yaw * 0.04);
        }
        for (let e of this.col) {
          e.rotation.x = -0.1 - c.col * 0.16;
        }
      }
      if (!this.burnt) {
        let L = this.glow,
          on = rpm > 0.03 || !!this.pilot,
          b = on && (performance.now() / 1e3 + this.seed) % 1.1 < 0.12 ? 3.2 : 0,
          k = on && (n > 0.25 || g.sky.lum < 0.12) ? 4 : 0;
        L.colour(3, b, b * 0.06, b * 0.04);
        L.colour(4, b, b * 0.06, b * 0.04);
        L.colour(5, k, k * 0.94, k * 0.8);
        L.pts.visible = on || n > 0.3;
        if (L.pts.visible) {
          L.set(g.engine, 0.55 + n);
        }
      }
      if (mine && (this.dashT = (this.dashT || 0) - dt) <= 0) {
        this.dashT = g.cam.carMode === 2 ? 0.05 : 0.3; // (its own clock: it once shared boardT with getting in, and nobody ever got in)
        if (hwS.board.draw(this.reading())) {
          hwS.dial.map.needsUpdate = true;
        }
        hwS.dial.emissiveIntensity = 0.16 + 0.34 * n;
      }
      G.updateMatrixWorld();
    }
    // numbers for the instruments
    reading() {
      let o = (this.rd ||= { kind: 'heli', name: HW_NAME }),
        r = HWX.airport && HWX.airport.runway,
        P = this.group.position,
        f = hwA.set(0, 0, 1).applyQuaternion(this.group.quaternion),
        l = hwB.set(1, 0, 0).applyQuaternion(this.group.quaternion),
        h = (180 - Math.atan2(f.x, f.z) * 57.2958 + 720) % 360;
      o.kmh = Math.hypot(this.vel.x, this.vel.z) * 3.6;
      o.alt = P.y - MAP.seaY - 0.7;
      o.agl = this.agl;
      o.vs = this.vel.y;
      o.hdg = h;
      o.pitch = Math.asin(clamp(f.y, -1, 1)) * 57.2958;
      o.bank = Math.asin(clamp(l.y, -1, 1)) * 57.2958;
      o.thr = clamp(this.ctl.col, -1, 1);
      o.rpm = this.rpm * 100;
      o.n = 1;
      o.flap = 0;
      o.health = clamp(this.health / 10, 0, 100);
      o.inside = this.g.cam.carMode === 2;
      o.note = this.rpm < 0.98 && !this.rotorBroken ? `ROTOR ${Math.round(this.rpm * 100)}%` : ``;
      if (r) {
        let dx = (r.x0 + r.x1) / 2 - P.x,
          dz = r.z - P.z;
        o.home ||= {};
        o.home.dist = Math.hypot(dx, dz);
        o.home.dir = (((180 - Math.atan2(dx, dz) * 57.2958 - h) % 360) + 360) % 360;
      }
      return o;
    }
    // per frame logic: effects, smoke, respawn
    tick(dt) {
      if (!this.body) {
        return;
      }
      let g = this.g,
        P = this.group.position,
        cam = g.engine.camera.position,
        d2 = P.distanceToSquared(cam);
      if (!this.dead && ((this.health < 150 && !this.drowned) || this.rotorBroken) && this.health > 0) {
        this.health -= dt * (this.rotorBroken ? 30 : 14);
        if (this.health <= 0) {
          this.explode();
        }
      }
      if (d2 < 4e4) {
        let fx = g.fx;
        // smoke from the engine when damaged
        if ((this.health < 450 && !this.drowned) || (this.dead && this.deadT < 25)) {
          let e = clamp(1 - this.health / 450, 0, 1),
            s = this.group.localToWorld(hwC.set(0, 2.5, -1.5));
          for (let k = Math.random(); k < Math.min(1, 0.5 + e) * dt * 60; k++) {
            fx.smoke.emit(
              s,
              hwB.set((Math.random() - 0.5) * 0.8, 1.6, (Math.random() - 0.5) * 0.8),
              2.4,
              0.5,
              2.6,
              this.health < 200 ? [0.1, 0.1, 0.1, 0.6] : [0.7, 0.7, 0.72, 0.35],
              [0.3, 0.3, 0.3, 0],
              0.6,
              -0.4,
            );
          }
          if (this.health < 120 || (this.dead && this.deadT < 15)) {
            for (let k = Math.random(); k < dt * 90; k++) {
              fx.add.emit(
                s,
                hwB.set((Math.random() - 0.5) * 1.2, 2 + Math.random() * 1.5, (Math.random() - 0.5) * 1.2),
                0.5 + Math.random() * 0.3,
                0.6 + Math.random() * 0.6,
                -0.3,
                [7, 3.5, 0.9, 1],
                [2, 0.4, 0.05, 0],
                1.5,
                -1,
              );
            }
          }
        }
        // rotor wash: dust on the ground, spray on water
        if (this.rpm > 0.45 && !this.rotorBroken && this.agl < 14) {
          let a = (1 - this.agl / 14) * smooth(0.45, 1, this.rpm),
            wy = this.waterY(),
            gy = P.y - this.agl,
            col = wy !== null && Math.abs(gy - wy) < 0.6 ? [0.9, 0.95, 1, 0.45 * a] : [0.78, 0.72, 0.6, 0.3 * a];
          for (let k = Math.random(); k < a * dt * 40; k++) {
            let an = Math.random() * 6.283,
              rr = 2 + Math.random() * 3;
            fx.smoke.emit(
              hwC.set(P.x + Math.cos(an) * rr, gy + 0.25, P.z + Math.sin(an) * rr),
              hwB.set(Math.cos(an) * 9 * a, 0.6, Math.sin(an) * 9 * a),
              1.1,
              0.5,
              2.2,
              col,
              [col[0], col[1], col[2], 0],
              1.4,
              -0.1,
            );
          }
        }
      }
      if (this.dead) {
        this.deadT += dt;
        if (this.deadT > 30 && d2 > 22500) {
          this.goHome();
        }
      } else if (!this.pilot) {
        let h = this.home;
        this.idleT += dt;
        if (this.idleT > 90 && d2 > 122500 && Math.hypot(P.x - h.x, P.z - h.z) > 20) {
          this.goHome();
        }
      } else {
        this.idleT = 0;
      }
      this.sound(dt, d2);
    }
    landed() {
      return !this.dead && this.agl < 1.2 && this.speed < 2.5 && this.body && this.cabinUp();
    }
    cabinUp() {
      return hwA.set(0, 1, 0).applyQuaternion(this.group.quaternion).y > 0.7;
    }
    sound(dt, d2) {
      let mine = this.pilot === this.g.player;
      this.voice.update(
        d2 < 6e5 && {
          pos: this.group.position,
          mine,
          inside: mine && this.g.cam.carMode === 2,
          rpm: this.rpm,
          load: this.load || 0,
          V: this.speed,
          dead: this.dead,
          broken: this.rotorBroken,
          paused: this.g.paused,
        },
        dt,
      );
    }
  };
  // ---- player integration
  function hwSeatOffset(c) {
    let R = c.root;
    c.sit();
    c.speed = 0;
    c.aimW = 0;
    c.aim = null;
    c.punchT = 0;
    R.position.set(0, 0, 0);
    R.rotation.set(0, 0, 0);
    c.heading = 0;
    R.updateMatrixWorld(true);
    c.mixer.update(0);
    c.model.updateMatrixWorld(true);
    return c.bones.pelvis.getWorldPosition(new THREE.Vector3());
  }
  function hwBoard(p, h) {
    let g = p.g;
    p.state = 'craft';
    p.craft = h;
    h.pilot = p;
    h.idleT = 0;
    h.boardT = 0;
    h.boardFrom = p.renderPos.clone();
    p.vel.set(0, 0, 0);
    p.vy = 0;
    p.aiming = false;
    p.collider.setEnabled(false);
    if (h.body) {
      h.body.wakeUp();
    }
    h.ctl.pitch = h.ctl.yaw = h.ctl.roll = h.ctl.col = 0;
    h.seatOff = null;
    p.c.look = null;
    if (!h.stolen) {
      h.stolen = true;
      g.police.crime('assault', p.renderPos);
    }
    for (let f of HWX.enter) {
      try {
        f(p, h);
      } catch (e) {
        hwLog(e);
      }
    }
    g.hud.vehicleName(HW_NAME);
    hwUI(g, true);
    let T = g.input.touch.active;
    if (!HWX.hints && (h.helpN = hwS.helpN = (hwS.helpN || 0) + 1) <= 3) {
      g.hud.help(
        T
          ? 'Hold <b>UP</b> to lift off once the rotor spins up. Left stick: tilt and turn. <b>DOWN</b> to descend, <b>CAR</b> to get out.'
          : 'Hold <b>Space</b> to lift off once the rotor spins up, <b>Shift</b> to descend. <b>W/S</b> fly forward/back, <b>A/D</b> turn, <b>Q/E</b> slide, <b>mouse</b> turns the nose (<b>T</b>: keys only), <b>V</b> cockpit, <b>F</b> get out.',
        9,
      );
    }
  }
  // let the player out; crash=true when thrown out by an explosion
  function hwRelease(p, h, crash) {
    let g = p.g,
      c = p.c;
    h.pilot = null;
    p.craft = null;
    hwUI(g, false);
    if (p.state !== 'craft') {
      c.drive = null;
      return undefined;
    }
    let G = h.group,
      q = G.quaternion,
      side = 1,
      door = null;
    for (let s of [-1, 1]) {
      let D = G.localToWorld(new THREE.Vector3(s * 1.75, 0.15, 0.6)),
        P = G.localToWorld(new THREE.Vector3(0, 1.2, 0.6)),
        hit = g.physics.ray(P.x, P.y, P.z, D.x - P.x, D.y + 0.9 - P.y, D.z - P.z, 1, GROUPS.STATIC | GROUPS.CAR, undefined, h.body);
      if (!hit) {
        door = D;
        side = s;
        break;
      }
    }
    if (!door) {
      door = G.localToWorld(new THREE.Vector3(0, 2.9, 0.6));
    }
    let air = h.agl > 1.5 && !crash,
      yaw = Math.atan2(hwA.set(0, 0, 1).applyQuaternion(q).x, hwA.z);
    if (!air) {
      let gy = g.physics.groundY(door.x, door.z, door.y + 2.5);
      door.y = Math.max(door.y, gy + 0.02);
    }
    c.stopGesture(0.2);
    c.drive = null;
    c.root.rotation.set(0, 0, 0);
    p.collider.setEnabled(true);
    p.teleport(door, yaw);
    p.state = 'foot';
    p.grounded = !air;
    p.airT = 0;
    let v = h.vel;
    if (air) {
      p.vel.set(v.x, 0, v.z);
      p.vy = v.y;
      if (h.agl > 7 && HWX.chute) {
        HWX.chute.give(p, v);
      }
    }
    for (let f of HWX.exit) {
      try {
        f(p, h);
      } catch (e) {
        hwLog(e);
      }
    }
    if (crash) {
      p.knockDown(hwA.set(v.x * 0.5 + side * 4, 6, v.z * 0.5).clone(), null, 0);
    } else {
      if (!air && Math.hypot(v.x, v.z) > 7) {
        p.knockDown(hwA.set(v.x * 0.9, 1.5, v.z * 0.9).clone(), null, Math.max(0, Math.hypot(v.x, v.z) - 10) * 2);
      }
    }
  }
  function hwNearest(p, maxD) {
    let best = null,
      bd = maxD;
    for (let h of hwS.list) {
      if (h.dead || h.pilot || !h.body) {
        continue;
      }
      let P = h.group.localToWorld(hwA.set(0, 1, 0.6)),
        d = Math.hypot(P.x - p.renderPos.x, P.z - p.renderPos.z);
      if (Math.abs(P.y - 1 - p.renderPos.y) < 2.5 && d < bd) {
        bd = d;
        best = h;
      }
    }
    return best
      ? {
          h: best,
          d: bd,
        }
      : null;
  }
  HWX.heliNear = (p, d) => { let n = hwNearest(p, d); return n && n.h.landed() ? n : null; }; // for the sign and the key (game/rides.js)
  // touch buttons and the flight HUD
  function hwUI(g, fly) {
    let S = hwS.ui;
    if (!S) {
      S = hwS.ui = {};
      let st = document.createElement('style');
      st.textContent =
        '.tc .hwh{display:none}.tc.hwfly .tc-btns>.tc-b{display:none}.tc.hwfly .tc-btns>.tc-b[data-k="enter"]{display:flex;grid-column:1;grid-row:2}.tc.hwfly .tc-btns>.hwh{display:flex;grid-column:3}.tc.hwfly.guns .tc-btns>.tc-b:is([data-k="fire"],[data-k="rocket"],[data-k="flare"]){display:flex}.tc.hwfly .tc-btns>.hwh.up{grid-row:1}.tc.hwfly .tc-btns>.hwh.dn{grid-row:2}';
      document.head.appendChild(st);
    }
    let T = g.touch && g.touch.root;
    if (T && !S.btns) {
      let box = T.querySelector('.tc-btns'),
        t = g.input.touch;
      S.btns = [];
      for (let [k, lab, cl] of [
        ['hwup', 'UP', 'up'],
        ['hwdn', 'DOWN', 'dn'],
      ]) {
        let e = document.createElement('div');
        e.className = 'tc-b hwh ' + cl;
        e.dataset.k = k;
        e.textContent = lab;
        let off = () => (e.classList.remove('on'), t.buttons.delete(k));
        e.addEventListener('pointerdown', r => {
          r.preventDefault();
          r.stopPropagation();
          e.classList.add('on');
          t.buttons.add(k);
          t.pressed.add(k);
          e.setPointerCapture(r.pointerId);
        });
        e.addEventListener('pointerup', off);
        e.addEventListener('pointercancel', off);
        if (box) {
          box.appendChild(e);
        }
        S.btns.push(e);
      }
    }
    if (T) {
      T.classList.toggle('hwfly', fly);
    }
    if (!fly) {
      g.input.touch.buttons.delete('hwup');
    }
    if (!fly) {
      g.input.touch.buttons.delete('hwdn');
    }
    S.fly = hwS.flying = fly;
  }
  function hwHudTick(g, h, dt) {
    let H = HWX.flightHud;
    if (!H || !H.el) {
      return;
    }
    let T = g.input.touch.active,
      v = h.vel.y,
      on = (performance.now() / 280) % 2 < 1.3;
    H.warn(
      h.rotorBroken ? 'ROTOR LOST' : h.drowned ? 'SINKING' : h.outside ? 'TURN BACK' : h.agl < 26 && v < -6.5 ? (on ? 'TOO FAST DOWN' : ' ') : h.health < 250 ? 'ENGINE DAMAGE' : '',
      !h.rotorBroken && !(h.agl < 26 && v < -6.5),
    );
    if (h.agl < 1 && h.rpm > 0.9) {
      H.tip('hup', T ? 'Hold <b>UP</b> to lift off' : 'Hold <b>Space</b> to lift off', 5, 2);
    } else if (h.agl > 6 && g.settings.flyMouse !== false && !T) {
      H.tip('hfly', '<b>W</b> flies where you look · <b>A/D</b> turn · <b>Q/E</b> slide · let go to brake and hover', 6, 2);
    } else if (h.agl > 6) {
      H.tip('hfly', T ? 'Stick up to fly, sideways to turn, let go to brake and hover' : '<b>W/S</b> forward and back · <b>A/D</b> turn · let go to brake and hover', 6, 2);
    }
    H.update(dt, h.reading());
  }
  // ---- camera
  function hwCam(cc, dt, p, inp) {
    let h = p.craft,
      g = cc.g,
      G = h.group,
      P = G.position,
      v = h.vel,
      hs = Math.hypot(v.x, v.z),
      yaw = h.yawA;
    cc.wasCar = true;
    cc.carInit = false;
    cc.fovTarget = cc.baseFov + clamp((hs - 15) * 0.12, 0, 6);
    let ms = !(g.touch && g.touch.enabled) && g.settings.flyMouse !== false,
      lead = ms && (hs > 5 || h.push) && !h.keyT && !h.freeT,
      tm = performance.now() / 1e3,
      rest = cc.lastLook - (h.gunUp ? 4 : 0), // how long the view has been left alone; with a gun it stays much longer where the pilot put it
      sh = [0, 0.6, 1][hwCS()] * (0.0007 + 0.0012 * (h.load || 0)) * h.rpm;
    if (cc.carMode === 2) {
      if (!lead && rest > 1.4) {
        cc.yaw = angDamp(cc.yaw, yaw, 3, dt);
        cc.pitch = damp(cc.pitch, 0.2, 3, dt);
      }
      let E = h.kit.A.eye,
        ly = clamp(angWrap(cc.yaw - yaw), -2.3, 2.3);
      h.lookY = cc.hwIn ? damp(h.lookY, ly, 14, dt) : ly;
      cc.hwIn = 1;
      cc.fovTarget = cc.baseFov + 9;
      cc.cam.position.copy(G.localToWorld(hwA.set(E[0], E[1], E[2])));
      cc.cam.quaternion
        .copy(G.quaternion)
        .multiply(hwQ.setFromAxisAngle(hwA.set(0, 1, 0), Math.PI + h.lookY + Math.sin(tm * 83) * sh))
        .multiply(hwQ2.setFromAxisAngle(hwB.set(1, 0, 0), clamp(0.2 - cc.pitch, -1.1, 1) - 0.13 + Math.sin(tm * 97) * sh));
      return;
    }
    cc.hwIn = 0;
    if (lead) {
      if (rest > 1.6) {
        cc.pitch = damp(cc.pitch, clamp(0.2 - v.y * 0.012, 0.05, 0.42), 1.2, dt);
      }
    } else if (h.keyT || h.freeT || (rest > 1.2 && (hs > 2 || rest > 3))) {
      if (h.keyT || h.freeT > 1) {
        cc.yaw = angDamp(cc.yaw, yaw + h.ctl.yaw * (h.keyT ? 0.3 : 0), 5, dt); // looks a little into the turn, not behind it
      }
      let ty = hs > 6 ? yaw + angWrap(Math.atan2(v.x, v.z) - yaw) * 0.35 : yaw;
      cc.yaw = angDamp(cc.yaw, ty, hs > 20 ? 2.6 : 1.8, dt);
      cc.pitch = damp(cc.pitch, clamp(0.2 - v.y * 0.012, 0.05, 0.42), 1.5, dt);
    }
    let D = (cc.carMode === 1 ? 19 : 12.5) + Math.min(9, hs * 0.13),
      over = h.gunUp ? (cc.carMode === 1 ? 3.6 : 2.6) : 0; // with a gun: the view goes past above the rotor, or the helicopter hides what you aim at
    cc.hwD = damp(cc.hwD || D, D, 2.5, dt);
    let tg = hwE.copy(P).add(hwC.set(0, 2.3 + over, 0)),
      f = cc.forwardVec(hwF),
      u = hwW.copy(f).negate(),
      d = cc.hwD,
      W = g.physics.world,
      hit = W.castShape(
        tg,
        {
          x: 0,
          y: 0,
          z: 0,
          w: 1,
        },
        u,
        (cc.hwHB ||= new g.physics.R.Ball(0.4)),
        0,
        d,
        false,
        undefined,
        membership(65535, GROUPS.STATIC | GROUPS.CAR),
        undefined,
        h.body,
      );
    d = Math.max(2.2, hit ? Math.min(d, hit.time_of_impact) : d);
    cc.hwCD = d < (cc.hwCD ?? 1 / 0) ? d : damp(cc.hwCD, d, 3, dt);
    let pos = hwB.copy(tg).addScaledVector(u, cc.hwCD);
    if (pos.y < P.y - h.agl + 0.6) {
      pos.y = P.y - h.agl + 0.6;
    }
    cc.cam.position.copy(pos);
    cc.cam.up.set(0, 1, 0);
    cc.cam.lookAt(hwA.copy(tg).addScaledVector(f, 10));
    cc.cam.rotateZ(-clamp(Math.asin(clamp(hwA.set(1, 0, 0).applyQuaternion(G.quaternion).y, -1, 1)), -1, 1) * 0.1 + Math.sin(tm * 71) * sh);
  }
  // ---- hooks
  HWX.boot.push(g => {
    try {
      hwS.g = g;
      hwS.place = () => {
        let A = HWX.airport,
          pads = A && Array.isArray(A.helipads) ? A.helipads : [];
        // city pad: a concrete helipad in Heron Park (checked clear of trees and buildings)
        let cx = 61.4,
          cz = 376.2;
        {
          let ok = (x, z) => {
            let W = g.physics.world,
              R = g.physics.R,
              gy = g.physics.groundY(x, z, 60),
              hit = W.intersectionWithShape(
                {
                  x,
                  y: gy + 7.5,
                  z,
                },
                {
                  x: 0,
                  y: 0,
                  z: 0,
                  w: 1,
                },
                new R.Cylinder(7, 8.5),
                R.QueryFilterFlags.EXCLUDE_SENSORS,
                membership(65535, GROUPS.STATIC | GROUPS.PROP),
                undefined,
                undefined,
                c => {
                  let u = g.physics.handles.get(c.handle);
                  return !(u && (u.kind === 'ground' || u.kind === 'curb' || u.kind === 'sand'));
                },
              );
            return !hit;
          };
          if (!ok(cx, cz)) {
            for (let [x, z] of [
              [121.4, 316.2],
              [-527.8, -631.8],
            ]) {
              if (ok(x, z)) {
                cx = x;
                cz = z;
                break;
              }
            }
          }
        }
        let gy = g.physics.groundY(cx, cz, 60),
          pad = new THREE.Mesh(hwPadGeo(), hwMatsGet(g).vc);
        pad.receiveShadow = !hwLean();
        pad.scale.set(1, 0.6, 1);
        pad.position.set(cx, gy - 0.02, cz);
        g.engine.scene.add(pad);
        pad.updateMatrixWorld(true);
        {
          let R = g.physics.R,
            W = g.physics.world,
            b = W.createRigidBody(R.RigidBodyDesc.fixed().setTranslation(cx, gy + 0.02, cz)),
            c = W.createCollider(R.ColliderDesc.cylinder(0.05, 7.6).setCollisionGroups(membership(GROUPS.STATIC, 65535)).setFriction(0.9), b);
          g.physics.handles.set(c.handle, {
            kind: 'pad',
            static: true,
          });
          hwS.pad = {
            x: cx,
            z: cz,
            y: gy + 0.07,
            mesh: pad,
          };
        }
        hwS.list.push(
          new HwHeli(g, {
            x: cx,
            y: gy + 0.8,
            z: cz,
            yaw: Math.PI * 0.75,
            liv: 'city',
            home: 'city',
          }),
        );
        // airport helipad: first one whose rotor disc is clear (nudged a little if a lamp or wall is in the way)
        let clear = (x, y, z) => {
          let R = g.physics.R,
            h = g.physics.ray(x, y + 30, z, 0, -1, 0, 60, GROUPS.STATIC | GROUPS.PROP),
            gy = h ? y + 30 - h.toi : y;
          return Math.abs(gy - y) < 3 &&
            !g.physics.world.intersectionWithShape(
              {
                x,
                y: gy + 3.2,
                z,
              },
              {
                x: 0,
                y: 0,
                z: 0,
                w: 1,
              },
              (hwS.cShape ||= new R.Cylinder(0.6, 5.8)),
              R.QueryFilterFlags.EXCLUDE_SENSORS,
              membership(65535, GROUPS.STATIC | GROUPS.CAR | GROUPS.PROP),
            )
            ? gy
            : null;
        };
        for (let i = 0; i < pads.length; i++) {
          let q = pads[i];
          if (!q || !Number.isFinite(q.x) || !Number.isFinite(q.z)) {
            continue;
          }
          let qy = Number.isFinite(q.y) ? q.y : 0.1,
            spot = null;
          for (let r of [0, 3, 6]) {
            for (let k = 0; k < (r ? 8 : 1) && !spot; k++) {
              let a = (k / 8) * 6.283,
                x = q.x + Math.cos(a) * r,
                z = q.z + Math.sin(a) * r,
                y = clear(x, qy, z);
              if (y !== null) {
                spot = {
                  x,
                  y,
                  z,
                };
              }
            }
            if (spot) {
              break;
            }
          }
          if (!spot) {
            continue;
          }
          let h = new HwHeli(g, {
            x: spot.x,
            y: spot.y + 0.6,
            z: spot.z,
            yaw: Number.isFinite(q.yaw) ? q.yaw : Math.PI / 2,
            liv: 'air',
            home: 'airport',
          });
          h.needSnap = 3;
          hwS.list.push(h);
          break;
        }
        hwS.list.find(h => h.home.home === 'city').needSnap = 3;
      };
      // explosions near a helicopter damage it
      let oe = g.onExplosion;
      g.onExplosion = function (e, t, n) {
        oe.call(this, e, t, n);
        try {
          let r = 9 * (t || 1);
          for (let h of hwS.list) {
            if (h === n || !h.body || h.dead) {
              continue;
            }
            let d = h.group.position.distanceTo(e);
            if (d > r) {
              continue;
            }
            let o = 1 - d / r,
              dir = hwA.copy(h.group.position).sub(e);
            dir.y = Math.abs(dir.y) + 1.5;
            dir.normalize();
            h.body.wakeUp();
            h.body.applyImpulse(
              {
                x: dir.x * h.mass * 6 * o,
                y: dir.y * h.mass * 6 * o,
                z: dir.z * h.mass * 6 * o,
              },
              true,
            );
            h.health -= 500 * o;
            if (h.health <= 0) {
              h.explode();
            }
          }
        } catch (x) {
          hwLog(x);
        }
      };
      // traffic should not brake for a helicopter flying overhead
      let tr = g.traffic,
        co = tr.collectObstacles;
      tr.collectObstacles = function () {
        let o = co.apply(this, arguments),
          p = g.player;
        if (p && p.state === 'craft' && p.craft instanceof HwHeli) {
          let h = p.craft,
            i = o.findIndex(e => e.player && e.foot);
          if (i >= 0) {
            o.splice(i, 1);
          }
          if (h.agl < 3) {
            o.push({
              x: h.group.position.x,
              z: h.group.position.z,
              r: 3.5,
              vx: h.vel.x,
              vz: h.vel.z,
              player: true,
            });
          }
        }
        return o;
      };
      // minimap blips
      let hud = g.hud,
        bl = hud.blips,
        bp = hud.blip;
      hud.blips = function () {
        let o = bl.apply(this, arguments);
        for (let h of hwS.list) {
          if (!(h.dead || h.pilot || !h.body)) {
            o.push({
              x: h.group.position.x,
              z: h.group.position.z,
              kind: 'heli',
              label: 'H',
            });
          }
        }
        return o;
      };
      hud.blip = function (e, t, n, r, i = 1) {
        if (r.kind !== 'heli') {
          return bp.apply(this, arguments);
        }
        e.fillStyle = '#3d7bff';
        e.strokeStyle = '#04122e';
        e.lineWidth = 2;
        e.beginPath();
        e.arc(t, n, 7 * i, 0, 6.29);
        e.fill();
        e.stroke();
        e.fillStyle = '#fff';
        e.font = `800 ${Math.round(9 * i)}px Inter`;
        e.textAlign = 'center';
        e.textBaseline = 'middle';
        e.fillText('H', t, n + 0.5);
      };
    } catch (e) {
      hwLog(e);
    }
  });
  HWX.sub.push((g, dt) => {
    // place pads and helicopters once the physics scene has been stepped (queries are stale before that)
    if (hwS.place && ++hwS.subs > 1) {
      let f = hwS.place;
      hwS.place = null;
      try {
        f();
      } catch (e) {
        hwLog(e);
      }
    }
    for (let h of hwS.list) {
      try {
        h.step(dt);
      } catch (e) {
        hwLog(e);
      }
    }
  });
  HWX.pIn.push((p, dt, inp, cam) => {
    try {
      let h = p.craft;
      if (h instanceof HwHeli) {
        if (p.state !== 'craft') {
          return false;
        }
        let c = h.ctl,
          T = inp.touch,
          d = k => inp.down(k);
        if (h.boardT < 0.55) {
          c.col = c.pitch = c.yaw = c.roll = 0;
          return true;
        }
        let pit = (d('w') || d('arrowup') ? 1 : 0) - (d('s') || d('arrowdown') ? 1 : 0),
          yw = (d('a') || d('arrowleft') ? 1 : 0) - (d('d') || d('arrowright') ? 1 : 0),
          rl = (d('q') ? 1 : 0) - (d('e') ? 1 : 0),
          cl = (d(' ') || d('space') || d('hwup') ? 1 : 0) - (d('shift') || d('z') || d('hwdn') ? 1 : 0);
        if (T.active) {
          pit = clamp(pit + T.my, -1, 1);
          yw = clamp(yw - T.mx, -1, 1);
        }
        let S = p.g.settings,
          M = !T.active && S.flyMouse !== false,
          hv = Math.hypot(h.vel.x, h.vel.z);
        if (inp.hit('t') && !T.active) {
          S.flyMouse = !M;
          p.g.persist();
          if (HWX.flightHud) {
            HWX.flightHud.tipT = 0;
            HWX.flightHud.tip('style', M ? 'Keys only: <b>A/D</b> turn, the mouse looks around' : 'Mouse steering: the nose turns to where you look', 4, 99);
          }
        }
        h.push = !!(pit || rl);
        h.keyT = yw ? 0.35 : Math.max(0, (h.keyT || 0) - dt);
        h.freeT = inp.mouse.right ? 1 : h.freeT > 0 ? (h.freeT < 1.7 ? h.freeT + dt : 0) : 0;
        if (M && !yw && !h.keyT && !h.freeT && (hv > 5 || h.push)) {
          let e = angWrap(cam.yaw - h.yawA);
          yw = Math.abs(e) > 0.02 ? clamp(e * 1.7, -1, 1) : 0;
        }
        c.pitch = damp(c.pitch, pit, pit ? 5 : 8, dt);
        c.yaw = damp(c.yaw, yw, yw ? 5 : 8, dt);
        c.roll = damp(c.roll, rl, 6, dt);
        c.col = damp(c.col, cl, 6, dt);
        if (Math.abs(c.pitch) < 0.02 && !pit) {
          c.pitch = 0;
        }
        if (Math.abs(c.roll) < 0.02 && !rl) {
          c.roll = 0;
        }
        if (inp.hit('f') || inp.hit('enter')) {
          hwRelease(p, h, false);
        }
        return true;
      }
      if (p.state === 'foot' && (inp.hit('f') || inp.hit('e') || inp.hit('enter'))) {
        let r = HWX.ride(p);
        if (r && r.kind === 'heli') {
          hwBoard(p, r.it);
          return true;
        }
      }
    } catch (e) {
      hwLog(e);
    }
    return false;
  });
  HWX.pPhys.push(p => p.state === 'craft' && p.craft instanceof HwHeli);
  HWX.pUpd.push((p, dt, alpha) => {
    try {
      let h = p.craft;
      if (!(h instanceof HwHeli)) {
        return false;
      }
      if (p.state !== 'craft' || h.pilot !== p) {
        hwRelease(p, h, false);
        return false;
      }
      h.visual(dt, alpha);
      let c = p.c,
        G = h.group;
      if (!h.seatOff || h.seatC !== c) {
        if (h.boardT < 0.55) {
          h.boardT += dt;
          let D = G.localToWorld(hwA.set(-1.6, 0, 0.6)),
            k = smooth(0, 0.45, h.boardT);
          p.renderPos.lerpVectors(h.boardFrom, D, k);
          p.heading = angDamp(p.heading, Math.atan2(D.x - h.boardFrom.x, D.z - h.boardFrom.z), 10, dt);
          c.root.position.copy(p.renderPos);
          c.root.rotation.y = p.heading;
          c.heading = p.heading;
          c.speed = h.boardT < 0.45 ? 3 : 0;
          if (h.boardT < 0.55) {
            return true;
          }
        }
        h.seatOff = hwSeatOffset(c);
        h.seatC = c;
        g_audioDoor(p.g);
      }
      c.root.quaternion.copy(G.quaternion);
      c.root.position.copy(G.localToWorld(hwA.set(-0.36 - h.seatOff.x, 1.2 - h.seatOff.y, 0.62 - h.seatOff.z)));
      c.root.updateMatrixWorld(true);
      let dr =
          c.drive ||
          (c.drive = {
            F: new THREE.Vector3(),
            L: new THREE.Vector3(),
            R: new THREE.Vector3(),
            elbowL: new THREE.Vector3(),
            elbowR: new THREE.Vector3(),
          }),
        cp = h.ctl;
      dr.F.copy(G.localToWorld(hwA.set(-0.36, 0.9, 1.05)));
      dr.R.copy(G.localToWorld(hwA.set(-0.37 + cp.roll * 0.06 + cp.yaw * 0.015, 1.3, 1.0 + cp.pitch * 0.07)));
      dr.L.copy(G.localToWorld(hwA.set(-0.09, 1.15 + cp.col * 0.06, 0.8)));
      dr.elbowL.copy(G.localToWorld(hwA.set(0.05, 1.05, 0.45)));
      dr.elbowR.copy(G.localToWorld(hwA.set(-0.75, 1.05, 0.5)));
      let P = G.localToWorld(hwA.set(0, 1.3, 0.4));
      p.renderPos.copy(P);
      p.curP.copy(P);
      p.prevP.copy(P);
      p.heading = h.yawA;
      c.heading = h.yawA;
      c.speed = 0;
      c.look = null;
      c.aimW = 0;
      c.aim = null;
      return true;
    } catch (e) {
      hwLog(e);
      return false;
    }
  });
  function g_audioDoor(g) {
    try {
      if (g.audio.ctx) {
        g.audio.play('door', {});
      }
    } catch {}
  }
  HWX.cam.push((cc, dt, p, inp) => {
    if (!(p.craft instanceof HwHeli) || p.state !== 'craft') {
      return false;
    }
    try {
      hwCam(cc, dt, p, inp);
      return true;
    } catch (e) {
      hwLog(e);
      return false;
    }
  });
  HWX.tick.push((g, dt) => {
    let a = g.physics.alpha,
      p = g.player;
    for (let h of hwS.list) {
      try {
        h.visual(dt, a);
        h.tick(dt);
      } catch (e) {
        hwLog(e);
      }
    }
    try {
      if (p.craft instanceof HwHeli && p.state !== 'craft') {
        hwRelease(p, p.craft, false);
      }
      let h = p.craft;
      if (h instanceof HwHeli) {
        hwHudTick(g, h, dt);
      } else if (p.state === 'foot' && g.state === 'play') {
        hwS.promptT -= dt;
        let n = hwNearest(p, 4.5);
        if (n && n.h.landed() && hwS.promptT <= 0) {
          hwS.promptT = 12;
          g.hud.help(g.input.touch.active ? `Tap <b>CAR</b> to fly the ${HW_NAME}.` : `Press <b>F</b> to fly the ${HW_NAME}.`, 4);
        }
      }
      if (hwS.ui && hwS.ui.fly && !(p.craft instanceof HwHeli)) {
        hwUI(g, false);
      }
    } catch (e) {
      hwLog(e);
    }
    hwS.frame++;
  });
  HWX.heli = hwS;
  // the army's own, on their pads at the base
  hwS.park = (liv) => { for (const [x, z] of PADS) { const G = hwS.g || HWX.g, h = new HwHeli(G, { x, y: G.physics.groundY(x, z, 3) + 0.6, z, yaw: Math.PI, liv, home: 'army' }); h.needSnap = 3; hwS.list.push(h); } };
  // already flying, with this player at the controls (cheats, where nothing can land)
  hwS.lift = (h, p, x, y, z, yaw, v) => {
    if (h.dead) {
      h.reset();
    }
    hwS.hover(h, x, y, z, yaw, v);
    hwBoard(p, h);
    h.boardT = 1; // he sits already
  };
  // hangs in the air at this place, level and with the rotor at speed
  hwS.hover = (h, x, y, z, yaw, v) => {
    h.needSnap = 0;
    h.rpm = 1;
    hwQ.setFromAxisAngle(hwA.set(0, 1, 0), yaw);
    h.body.setTranslation({ x, y, z }, true);
    h.body.setRotation({ x: hwQ.x, y: hwQ.y, z: hwQ.z, w: hwQ.w }, true);
    h.body.setLinvel(v ? { x: v.x, y: 0, z: v.z } : { x: 0, y: 0, z: 0 }, true);
    h.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    h.prevP.set(x, y, z);
    h.curP.copy(h.prevP);
    h.prevQ.copy(hwQ);
    h.curQ.copy(hwQ);
    h.group.position.copy(h.curP);
    h.group.quaternion.copy(hwQ);
    h.group.updateMatrixWorld(true);
    h.vInit = false;
    h.agl = 30;
    h.yawA = yaw;
  };
  // the pilot leaves it at once, unhurt; one that was flying goes home (cheats that take him somewhere else)
  hwS.out = p => {
    let h = p.craft,
      up = h.agl > 1.5;
    hwRelease(p, h, false);
    if (up) {
      h.goHome();
    }
  };
  // everything whole again, wherever it is
  hwS.mend = h => {
    h.health = 1e3;
    h.rotorBroken = h.tailLost = false;
    h.arms = undefined;
    h.blades.visible = h.tBlades.visible = true;
  };
  // a helicopter at a place of your choice (cheats); the same one is used again as long as nobody sits in it
  hwS.bring = (x, y, z, yaw, liv = 'air') => {
    const s = { x, y, z, yaw, liv, home: 'cheat' };
    let h = hwS.list.find(e => e.home && e.home.home === 'cheat' && e.liv === liv && !e.pilot);
    if (h) {
      h.home = s;
      h.reset();
    } else {
      h = new HwHeli(hwS.g || HWX.g, s);
      h.needSnap = 3;
      hwS.list.push(h);
    }
    h.mine = h.stolen = true; // nobody misses it
    return h;
  };
})();
