import * as THREE from 'three';
import { next as nextStrike } from '../entities/strikes.js';
import { Spring } from '../entities/spring.js';
import { hwLean } from '../core/vendor-hooks.js';
import { HWX } from '../core/hooks.js';
import { registerSave } from '../core/save.js';
import { padLine } from '../game/prompts.js';
import { GROUPS, membership } from '../world/physics.js';
import { clamp, damp, smooth } from '../core/utils.js';
import { rotWorld, solveTwoBone } from '../entities/characters.js';

/*HWX:plane*/
const HWW = (() => {
  const V3 = THREE.Vector3,
    QT = THREE.Quaternion,
    M4 = THREE.Matrix4,
    COL = THREE.Color,
    VEC2 = THREE.Vector2,
    MESH = THREE.Mesh,
    BGEO = THREE.BufferGeometry,
    F32 = THREE.Float32BufferAttribute,
    CYL = THREE.CylinderGeometry,
    LATHE = THREE.LatheGeometry,
    SPH = THREE.SphereGeometry,
    TOR = THREE.TorusGeometry,
    STDM = THREE.MeshStandardMaterial,
    BASM = THREE.MeshBasicMaterial,
    LINEM = THREE.LineBasicMaterial,
    LINE = THREE.Line,
    INSTM = THREE.InstancedMesh,
    CTEX = THREE.CanvasTexture,
    CIRC = THREE.CircleGeometry;
  const UP = new V3(0, 1, 0),
    DEG = Math.PI / 180;
  /* ---------------- weapon table (invented names) ---------------- */
  const W = {
    fists: {
      slot: 1,
      name: 'Fists',
      short: 'FISTS',
      kind: 'melee',
    },
    pistol: {
      slot: 2,
      name: 'Tern-9 Sidearm',
      short: 'TERN-9',
      kind: 'gun',
      clip: 12,
      res0: 60,
      max: 240,
      dmg: 34,
      rate: 0.2,
      auto: 0,
      hip: 1.7,
      ads: 0.4,
      bloom: 0.8,
      bmax: 3.5,
      brec: 7,
      kick: 0.012,
      climb: 0.004,
      reload: 1.4,
      range: 220,
      snd: 'gun',
      price: 400,
      ammoPrice: 60,
      pack: 24,
    },
    bat: {
      slot: 3,
      name: 'Hickory Bat',
      short: 'BAT',
      kind: 'melee',
      dmg: 42,
      swing: 0.66,
      hitT: 0.47,
      reach: 1.9,
      price: 120,
    },
    machete: {
      slot: 4,
      name: 'Cane Machete',
      short: 'MACHETE',
      kind: 'melee',
      dmg: 70,
      swing: 0.5,
      hitT: 0.5,
      reach: 1.75,
      price: 180,
    },
    smg: {
      slot: 5,
      name: 'Wasp-9 SMG',
      short: 'WASP-9',
      kind: 'gun',
      two: 1,
      clip: 30,
      res0: 120,
      max: 600,
      dmg: 19,
      rate: 0.072,
      auto: 1,
      hip: 3.4,
      ads: 1.2,
      bloom: 0.42,
      bmax: 4.5,
      brec: 9,
      kick: 0.004,
      climb: 0.0028,
      reload: 1.9,
      range: 150,
      fo: [22, 80, 0.45],
      snd: 'smg',
      price: 1400,
      ammoPrice: 90,
      pack: 60,
    },
    shotgun: {
      slot: 6,
      name: 'Harbor 12 Pump',
      short: 'HARBOR 12',
      kind: 'gun',
      two: 1,
      clip: 6,
      res0: 24,
      max: 96,
      dmg: 17,
      pellets: 9,
      rate: 0.9,
      auto: 0,
      hip: 4.6,
      ads: 3.6,
      bloom: 0,
      bmax: 0,
      brec: 9,
      kick: 0.035,
      climb: 0.018,
      reload: 0.55,
      shell: 1,
      range: 70,
      fo: [7, 32, 0.2],
      snd: 'shotgun',
      price: 1800,
      ammoPrice: 80,
      pack: 12,
    },
    rifle: {
      slot: 7,
      name: 'Kestrel AR',
      short: 'KESTREL',
      kind: 'gun',
      two: 1,
      clip: 30,
      res0: 90,
      max: 420,
      dmg: 31,
      rate: 0.105,
      auto: 1,
      hip: 2.6,
      ads: 0.42,
      bloom: 0.32,
      bmax: 3.6,
      brec: 7,
      kick: 0.0065,
      climb: 0.0042,
      reload: 2.2,
      range: 320,
      fo: [70, 230, 0.6],
      snd: 'rifle',
      price: 2900,
      ammoPrice: 120,
      pack: 60,
    },
    sniper: {
      slot: 8,
      name: 'Longreach SR',
      short: 'LONGREACH',
      kind: 'gun',
      two: 1,
      scope: 1,
      clip: 5,
      res0: 20,
      max: 80,
      dmg: 140,
      rate: 1.25,
      auto: 0,
      hip: 7,
      ads: 0.04,
      bloom: 0,
      bmax: 0,
      brec: 9,
      kick: 0.05,
      climb: 0.03,
      reload: 2.6,
      range: 650,
      snd: 'sniper',
      price: 4200,
      ammoPrice: 150,
      pack: 10,
    },
    grenade: {
      slot: 9,
      name: 'Frag Grenade',
      short: 'GRENADES',
      kind: 'throw',
      clip: 1,
      res0: 3,
      max: 10,
      price: 700,
      ammoPrice: 250,
      pack: 3,
    },
  };
  const ORDER = ['fists', 'pistol', 'bat', 'machete', 'smg', 'shotgun', 'rifle', 'sniper', 'grenade'];
  /* grip geometry per long gun (gun frame: x forward, y up, z right; origin = right-hand grip centre; fg = middle of the left fist, 17 mm above the underside of the fore-end) */
  const GRIP = {
    smg: {
      butt: [-0.29, 0.045],
      fg: [0.19, 0.012],
      muz: [0.335, 0.063],
      eject: [0.06, 0.075],
    },
    shotgun: {
      butt: [-0.345, -0.005],
      fg: [0.29, 0.026],
      muz: [0.7, 0.068],
      eject: [0.12, 0.07],
    },
    rifle: {
      butt: [-0.335, 0.025],
      fg: [0.22, 0.05],
      muz: [0.61, 0.06],
      eject: [0.04, 0.075],
    },
    sniper: {
      butt: [-0.395, -0.005],
      fg: [0.18, 0.036],
      muz: [0.85, 0.07],
      eject: [0.0, 0.08],
    },
  };
  const DUMMY = {
    clip: 0,
    reserve: 0,
  };
  /* ---------------- tiny geometry kit ---------------- */
  const cr2 = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  function earclip(P) {
    let n = P.length,
      A = 0;
    for (let i = 0; i < n; i++) {
      let a = P[i],
        b = P[(i + 1) % n];
      A += a[0] * b[1] - b[0] * a[1];
    }
    let ix = [...Array(n).keys()];
    if (A < 0) {
      ix.reverse();
    }
    let out = [],
      guard = 0;
    const inT = (p, a, b, c) => cr2(a, b, p) >= -1e-12 && cr2(b, c, p) >= -1e-12 && cr2(c, a, p) >= -1e-12;
    while (ix.length > 3 && guard++ < 800) {
      let ok = false;
      for (let i = 0; i < ix.length; i++) {
        let ia = ix[(i + ix.length - 1) % ix.length],
          ib = ix[i],
          ic = ix[(i + 1) % ix.length],
          a = P[ia],
          b = P[ib],
          c = P[ic];
        if (cr2(a, b, c) <= 1e-12) {
          continue;
        }
        let bad = false;
        for (let j of ix) {
          if (j !== ia && j !== ib && j !== ic && inT(P[j], a, b, c)) {
            bad = true;
            break;
          }
        }
        if (bad) {
          continue;
        }
        out.push([ia, ib, ic]);
        ix.splice(i, 1);
        ok = true;
        break;
      }
      if (!ok) {
        break;
      }
    }
    if (ix.length === 3) {
      out.push(ix);
    }
    return {
      tris: out,
      ccw: A >= 0,
    };
  }
  class GK {
    constructor() {
      this.P = [];
      this.N = [];
      this.C = [];
      this.fp = [];
    }
    col(h) {
      let c = new COL().setHex(h);
      return [c.r, c.g, c.b];
    }
    tri(a, b, c, col, hint) {
      let ux = b[0] - a[0],
        uy = b[1] - a[1],
        uz = b[2] - a[2],
        vx = c[0] - a[0],
        vy = c[1] - a[1],
        vz = c[2] - a[2],
        nx = uy * vz - uz * vy,
        ny = uz * vx - ux * vz,
        nz = ux * vy - uy * vx,
        l = Math.hypot(nx, ny, nz);
      if (l < 1e-14) {
        return;
      }
      nx /= l;
      ny /= l;
      nz /= l;
      if (hint && nx * hint[0] + ny * hint[1] + nz * hint[2] < 0) {
        let t = b;
        b = c;
        c = t;
        nx = -nx;
        ny = -ny;
        nz = -nz;
      }
      for (let p of [a, b, c]) {
        this.P.push(p[0], p[1], p[2]);
        this.N.push(nx, ny, nz);
        this.C.push(col[0], col[1], col[2]);
      }
    }
    quad(a, b, c, d, col, hint) {
      this.tri(a, b, c, col, hint);
      this.tri(a, c, d, col, hint);
    }
    /* side-profile polygon extruded across z0..z1 with a small chamfer */
    prism(poly, z0, z1, hex, bev = 0.0025, M) {
      let col = this.col(hex),
        n = poly.length,
        { tris, ccw } = earclip(poly),
        P = ccw ? poly : [...poly].reverse(),
        T = ccw ? tris : tris.map(t => t.map(i => n - 1 - i)),
        b = Math.min(bev, (z1 - z0) * 0.3),
        ins = P.map((v, i) => {
          let a = P[(i + n - 1) % n],
            c = P[(i + 1) % n],
            d1 = [v[0] - a[0], v[1] - a[1]],
            d2 = [c[0] - v[0], c[1] - v[1]],
            l1 = Math.hypot(...d1) || 1,
            l2 = Math.hypot(...d2) || 1,
            n1 = [-d1[1] / l1, d1[0] / l1],
            n2 = [-d2[1] / l2, d2[0] / l2],
            m = [n1[0] + n2[0], n1[1] + n2[1]],
            ml = Math.hypot(...m) || 1;
          m = [m[0] / ml, m[1] / ml];
          let k = b / Math.max(0.35, m[0] * n1[0] + m[1] * n1[1]);
          return [v[0] + m[0] * k, v[1] + m[1] * k];
        }),
        q = (v, zz) => {
          let p = [v[0], v[1], zz];
          return M ? M(p) : p;
        },
        cz = (z0 + z1) / 2;
      for (let t of T) {
        this.tri(q(ins[t[0]], z1), q(ins[t[1]], z1), q(ins[t[2]], z1), col, M ? null : [0, 0, 1]);
        this.tri(q(ins[t[0]], z0), q(ins[t[2]], z0), q(ins[t[1]], z0), col, M ? null : [0, 0, -1]);
      }
      for (let i = 0; i < n; i++) {
        let j = (i + 1) % n,
          a = P[i],
          c = P[j],
          dx = c[0] - a[0],
          dy = c[1] - a[1],
          l = Math.hypot(dx, dy) || 1,
          out = [dy / l, -dx / l, 0];
        this.quad(q(a, z1 - b), q(c, z1 - b), q(c, z0 + b), q(a, z0 + b), col, M ? null : out);
        if (b > 0) {
          this.quad(q(ins[i], z1), q(ins[j], z1), q(c, z1 - b), q(a, z1 - b), col, M ? null : [out[0], out[1], 1]);
          this.quad(q(ins[i], z0), q(ins[j], z0), q(c, z0 + b), q(a, z0 + b), col, M ? null : [out[0], out[1], -1]);
        }
      }
      if (!M) {
        this.fp.push(poly.map(v => [v[0], v[1]]));
      }
      return this;
    }
    box(x0, x1, y0, y1, z0, z1, hex, bev) {
      return this.prism(
        [
          [x0, y0],
          [x1, y0],
          [x1, y1],
          [x0, y1],
        ],
        z0,
        z1,
        hex,
        bev,
      );
    }
    geo(g, hex, m4, fp) {
      let c = hex.call ? null : this.col(hex),
        G = g.index ? g.toNonIndexed() : g;
      if (m4) {
        G.applyMatrix4(m4);
      }
      let p = G.attributes.position,
        nn = G.attributes.normal;
      for (let i = 0; i < p.count; i++) {
        this.P.push(p.getX(i), p.getY(i), p.getZ(i));
        this.N.push(nn.getX(i), nn.getY(i), nn.getZ(i));
        let cc = c || this.col(hex(p.getX(i), p.getY(i), p.getZ(i)));
        this.C.push(cc[0], cc[1], cc[2]);
      }
      g.dispose();
      if (G !== g) {
        G.dispose();
      }
      if (fp) {
        this.fp.push(fp);
      }
      return this;
    }
    /* cylinder along x from x0 (radius r0) to x1 (radius r1), centred at (y,z) */
    cyl(r0, r1, x0, x1, y, zz, hex, seg = 10, rot = 0) {
      let m = new M4().makeRotationZ(-Math.PI / 2);
      if (rot) {
        m.premultiply(new M4().makeRotationX(rot));
      }
      m.premultiply(new M4().makeTranslation((x0 + x1) / 2, y, zz));
      return this.geo(
        new CYL(r1, r0, x1 - x0, seg, 1),
        hex,
        m,
        zz === 0 || Math.abs(zz) < 0.02
          ? [
              [x0, y - r0],
              [x1, y - r1],
              [x1, y + r1],
              [x0, y + r0],
            ]
          : null,
      );
    }
    /* vertical cylinder (along y) */
    vcyl(r, y0, y1, x, zz, hex, seg = 8) {
      return this.geo(new CYL(r, r, y1 - y0, seg, 1), hex, new M4().makeTranslation(x, (y0 + y1) / 2, zz), [
        [x - r, y0],
        [x + r, y0],
        [x + r, y1],
        [x - r, y1],
      ]);
    }
    /* lathe around x: prof=[[x,r],...] */
    lathe(prof, hex, seg = 12, y = 0, zz = 0) {
      let pts = prof.map(([x, r]) => new VEC2(Math.max(r, 1e-4), x)),
        m = new M4().makeRotationZ(-Math.PI / 2).premultiply(new M4().makeTranslation(0, y, zz));
      let fp = [...prof.map(([x, r]) => [x, y + r]), ...[...prof].reverse().map(([x, r]) => [x, y - r])];
      return this.geo(new LATHE(pts, seg), hex, m, fp);
    }
    /* the magazine: a piece of its own while it is being changed */
    mag(...a) {
      this.magPart = a;
      return this.bare ? this : this.prism(...a);
    }
    build() {
      let g = new BGEO();
      g.setAttribute('position', new F32(this.P, 3));
      g.setAttribute('normal', new F32(this.N, 3));
      g.setAttribute('color', new F32(this.C, 3));
      g.computeBoundingSphere();
      g.computeBoundingBox();
      return g;
    }
  }
  /* ---------------- procedural models ---------------- */
  const C_MET = 0x2a2c30,
    C_BLK = 0x18191b,
    C_GRY = 0x4a4d52,
    C_STEEL = 0x9ea3a8,
    C_WOOD = 0x7b4a27,
    C_WOODD = 0x5a3419,
    C_OLIVE = 0x4f5638,
    C_TAN = 0x9c8660,
    C_BRASS = 0xb08a3e;
  const MODELS = {
    smg(k) {
      /* compact 9 mm SMG, folding wire stock */
      k.prism(
        [
          [-0.07, 0.03],
          [0.2, 0.03],
          [0.235, 0.045],
          [0.235, 0.1],
          [-0.05, 0.1],
          [-0.07, 0.085],
        ],
        -0.022,
        0.022,
        C_GRY,
      );
      k.box(-0.06, 0.2, 0.1, 0.108, -0.008, 0.008, C_BLK, 0.001); /* top rail */
      k.box(0.17, 0.19, 0.108, 0.128, -0.004, 0.004, C_BLK, 0.001);
      k.box(-0.045, -0.025, 0.108, 0.124, -0.009, 0.009, C_BLK, 0.001);
      /* sights */
      k.cyl(0.017, 0.017, 0.235, 0.3, 0.063, 0, C_BLK, 10);
      k.cyl(0.0085, 0.0085, 0.3, 0.322, 0.063, 0, C_MET, 8);
      k.cyl(0.012, 0.012, 0.31, 0.335, 0.063, 0, C_BLK, 8);
      k.prism(
        [
          [-0.028, 0.032],
          [0.024, 0.032],
          [0.006, -0.088],
          [-0.05, -0.082],
        ],
        -0.016,
        0.016,
        C_BLK,
        0.004,
      ); /* grip */
      k.mag(
        [
          [0.045, 0.032],
          [0.088, 0.032],
          [0.094, -0.16],
          [0.052, -0.165],
        ],
        -0.0125,
        0.0125,
        C_BLK,
        0.002,
      ); /* mag */
      k.prism(
        [
          [0.04, -0.035],
          [0.045, -0.035],
          [0.045, 0.032],
          [0.012, 0.032],
          [0.012, 0.026],
          [0.04, 0.026],
        ],
        -0.004,
        0.004,
        C_BLK,
        0.001,
      );
      k.prism(
        [
          [0.012, 0.0],
          [0.022, 0.0],
          [0.036, -0.03],
          [0.026, -0.03],
        ],
        -0.002,
        0.002,
        C_MET,
        0.0007,
      ); /* trigger */
      k.prism(
        [
          [0.16, 0.03],
          [0.235, 0.03],
          [0.235, 0.0],
          [0.17, -0.012],
        ],
        -0.02,
        0.02,
        C_BLK,
        0.004,
      ); /* front grip pad */
      k.cyl(0.0045, 0.0045, -0.28, -0.07, 0.088, -0.016, C_MET, 6);
      k.cyl(0.0045, 0.0045, -0.28, -0.07, 0.088, 0.016, C_MET, 6);
      k.cyl(0.0045, 0.0045, -0.28, -0.07, 0.035, 0, C_MET, 6);
      k.prism(
        [
          [-0.3, 0.0],
          [-0.275, 0.0],
          [-0.275, 0.1],
          [-0.3, 0.104],
        ],
        -0.022,
        0.022,
        C_BLK,
        0.004,
      ); /* butt plate */
      k.box(0.09, 0.13, 0.07, 0.082, 0.021, 0.025, C_MET, 0.001); /* ejection port */
    },
    shotgun(k) {
      /* pump-action 12 ga, wood furniture */
      k.prism(
        [
          [0.03, 0.0],
          [0.25, 0.0],
          [0.25, 0.085],
          [0.045, 0.088],
          [0.02, 0.07],
        ],
        -0.021,
        0.021,
        C_MET,
      );
      k.cyl(0.0125, 0.0115, 0.25, 0.7, 0.068, 0, C_MET, 12);
      k.cyl(0.011, 0.011, 0.25, 0.6, 0.03, 0, C_MET, 10);
      k.cyl(0.013, 0.013, 0.6, 0.612, 0.03, 0, C_MET, 10);
      k.box(0.672, 0.678, 0.08, 0.088, -0.003, 0.003, C_STEEL, 0.001);
      k.box(0.55, 0.575, 0.08, 0.09, -0.004, 0.004, C_MET, 0.001);
      k.prism(
        [
          [0.06, 0.0],
          [0.13, 0.0],
          [0.13, -0.012],
          [0.115, -0.045],
          [0.07, -0.045],
          [0.06, -0.03],
        ],
        -0.005,
        0.005,
        C_MET,
        0.001,
      );
      k.prism(
        [
          [0.045, -0.003],
          [0.032, 0.075],
          [-0.06, 0.07],
          [-0.33, 0.05],
          [-0.345, 0.055],
          [-0.352, -0.07],
          [-0.33, -0.082],
          [-0.14, -0.045],
          [-0.03, -0.035],
        ],
        -0.0195,
        0.0195,
        C_WOOD,
        0.005,
      );
      k.box(-0.36, -0.346, -0.075, 0.06, -0.021, 0.021, C_BLK, 0.003); /* recoil pad */
    },
    pump(k) {
      k.lathe(
        [
          [0.0, 0.016],
          [0.01, 0.021],
          [0.17, 0.021],
          [0.18, 0.016],
        ],
        C_WOODD,
        12,
        0,
        0,
      );
      for (let i = 0; i < 7; i++) {
        k.lathe(
          [
            [0.02 + i * 0.02, 0.0215],
            [0.027 + i * 0.02, 0.0222],
            [0.034 + i * 0.02, 0.0215],
          ],
          C_WOODD,
          10,
          0,
          0,
        );
      }
    },
    rifle(k) {
      /* 5.56 carbine */
      k.prism(
        [
          [-0.105, 0.03],
          [0.165, 0.03],
          [0.165, 0.1],
          [-0.095, 0.1],
        ],
        -0.019,
        0.019,
        C_BLK,
      );
      k.prism(
        [
          [-0.085, -0.012],
          [0.11, -0.012],
          [0.115, 0.03],
          [-0.09, 0.03],
        ],
        -0.017,
        0.017,
        C_BLK,
        0.003,
      );
      k.box(-0.09, 0.4, 0.1, 0.113, -0.011, 0.011, C_BLK, 0.001);
      for (let i = 0; i < 14; i++) {
        k.box(-0.08 + i * 0.034, -0.065 + i * 0.034, 0.113, 0.119, -0.011, 0.011, C_BLK, 0.0005);
      }
      k.cyl(0.027, 0.027, 0.165, 0.42, 0.06, 0, C_BLK, 8, Math.PI / 8);
      k.cyl(0.009, 0.009, 0.42, 0.56, 0.06, 0, C_MET, 8);
      k.cyl(0.013, 0.012, 0.56, 0.612, 0.06, 0, C_BLK, 8);
      k.prism(
        [
          [0.405, 0.06],
          [0.425, 0.06],
          [0.422, 0.115],
          [0.408, 0.115],
        ],
        -0.004,
        0.004,
        C_BLK,
        0.001,
      );
      k.box(0.4, 0.43, 0.08, 0.088, -0.012, 0.012, C_BLK, 0.001);
      k.prism(
        [
          [-0.07, 0.113],
          [-0.03, 0.113],
          [-0.035, 0.135],
          [-0.065, 0.135],
        ],
        -0.009,
        0.009,
        C_BLK,
        0.001,
      );
      k.prism(
        [
          [-0.03, 0.002],
          [0.012, 0.002],
          [-0.012, -0.1],
          [-0.058, -0.094],
        ],
        -0.0155,
        0.0155,
        C_BLK,
        0.004,
      );
      k.mag(
        [
          [0.032, -0.008],
          [0.08, -0.008],
          [0.105, -0.14],
          [0.064, -0.15],
        ],
        -0.013,
        0.013,
        C_GRY,
        0.003,
      );
      k.prism(
        [
          [0.015, -0.01],
          [0.024, -0.01],
          [0.034, -0.035],
          [0.025, -0.035],
        ],
        -0.002,
        0.002,
        C_MET,
        0.0007,
      );
      k.prism(
        [
          [-0.02, -0.04],
          [0.03, -0.04],
          [0.03, -0.012],
          [-0.02, -0.012],
        ],
        -0.0035,
        0.0035,
        C_BLK,
        0.001,
      );
      k.cyl(0.016, 0.016, -0.25, -0.1, 0.063, 0, C_BLK, 10);
      k.prism(
        [
          [-0.19, 0.088],
          [-0.33, 0.088],
          [-0.345, 0.075],
          [-0.345, -0.048],
          [-0.3, -0.052],
          [-0.21, 0.025],
          [-0.19, 0.03],
        ],
        -0.019,
        0.019,
        C_BLK,
        0.005,
      );
      k.box(0.07, 0.12, 0.06, 0.088, 0.018, 0.023, C_MET, 0.001);
    },
    sniper(k) {
      /* bolt-action marksman rifle, olive stock, 8x scope */
      k.prism(
        [
          [0.57, 0.066],
          [0.57, 0.032],
          [0.12, 0.018],
          [0.06, 0.0],
          [0.04, -0.012],
          [0.012, -0.1],
          [-0.04, -0.1],
          [-0.042, -0.02],
          [-0.07, -0.005],
          [-0.2, -0.02],
          [-0.37, -0.062],
          [-0.39, -0.078],
          [-0.4, 0.055],
          [-0.3, 0.067],
          [-0.08, 0.06],
          [0.0, 0.066],
          [0.1, 0.07],
        ],
        -0.021,
        0.021,
        C_OLIVE,
        0.006,
      );
      k.box(-0.405, -0.392, -0.08, 0.058, -0.022, 0.022, C_BLK, 0.003);
      k.cyl(0.018, 0.018, -0.07, 0.17, 0.078, 0, C_MET, 12);
      k.cyl(0.0125, 0.0095, 0.17, 0.79, 0.078, 0, C_MET, 10);
      k.cyl(0.0155, 0.0155, 0.79, 0.85, 0.078, 0, C_BLK, 8);
      k.cyl(0.0035, 0.0035, -0.03, 0.0, 0.078, 0.03, C_MET, 6, Math.PI / 2); /* bolt */
      k.geo(new SPH(0.009, 8, 6), C_MET, new M4().makeTranslation(-0.03, 0.078, 0.058));
      k.geo(
        new CYL(0.0035, 0.0035, 0.04, 6, 1),
        C_MET,
        new M4().makeRotationX(Math.PI / 2).premultiply(new M4().makeTranslation(-0.03, 0.078, 0.038)),
      );
      k.lathe(
        [
          [-0.115, 0.021],
          [-0.07, 0.021],
          [-0.05, 0.0155],
          [0.17, 0.0155],
          [0.22, 0.026],
          [0.3, 0.026],
          [0.305, 0.022],
        ],
        C_BLK,
        14,
        0.142,
        0,
      );
      k.vcyl(0.011, 0.155, 0.172, 0.06, 0, C_BLK, 10);
      k.geo(new CYL(0.011, 0.011, 0.02, 10, 1), C_BLK, new M4().makeRotationX(Math.PI / 2).premultiply(new M4().makeTranslation(0.06, 0.142, 0.022)));
      k.box(-0.035, -0.012, 0.09, 0.13, -0.016, 0.016, C_BLK, 0.002);
      k.box(0.13, 0.153, 0.09, 0.13, -0.016, 0.016, C_BLK, 0.002);
      k.mag(
        [
          [0.02, -0.012],
          [0.07, -0.012],
          [0.07, -0.06],
          [0.02, -0.06],
        ],
        -0.012,
        0.012,
        C_BLK,
        0.002,
      );
      k.prism(
        [
          [0.0, -0.01],
          [0.01, -0.01],
          [0.02, -0.03],
          [0.012, -0.03],
        ],
        -0.002,
        0.002,
        C_MET,
        0.0007,
      );
      k.cyl(0.005, 0.005, 0.33, 0.52, 0.006, -0.012, C_BLK, 6);
      k.cyl(0.005, 0.005, 0.33, 0.52, 0.006, 0.012, C_BLK, 6);
    },
    bat(k) {
      /* tapered wooden bat; origin = top hand (x .17 from knob) */
      k.lathe(
        [
          [-0.17, 0.0],
          [-0.168, 0.022],
          [-0.158, 0.026],
          [-0.15, 0.016],
          [0.06, 0.0145],
          [0.15, 0.017],
          [0.3, 0.026],
          [0.42, 0.032],
          [0.62, 0.034],
          [0.66, 0.03],
          [0.675, 0.012],
          [0.678, 0.0],
        ],
        x => (x < 0.07 && x > -0.152 ? 0x232325 : C_TAN),
        12,
      );
    },
    machete(k) {
      /* single-edge blade + moulded handle */
      k.lathe(
        [
          [-0.075, 0.0],
          [-0.073, 0.016],
          [-0.06, 0.017],
          [-0.03, 0.0145],
          [0.0, 0.016],
          [0.04, 0.0175],
          [0.062, 0.016],
          [0.066, 0.0],
        ],
        0x1d1d1f,
        9,
      );
      k.prism(
        [
          [0.063, 0.012],
          [0.075, 0.02],
          [0.075, -0.03],
          [0.063, -0.022],
        ],
        -0.012,
        0.012,
        0x1d1d1f,
        0.002,
      );
      k.prism(
        [
          [0.072, 0.013],
          [0.38, 0.021],
          [0.44, 0.016],
          [0.475, 0.0],
          [0.47, -0.025],
          [0.43, -0.045],
          [0.3, -0.044],
          [0.072, -0.022],
        ],
        -0.0022,
        0.0022,
        C_STEEL,
        0.0016,
      );
      k.vcyl(0.004, -0.0, 0.0, 0.0, 0, C_STEEL, 4);
    },
    grenade(k) {
      k.lathe(
        [
          [-0.038, 0.0],
          [-0.034, 0.018],
          [-0.02, 0.03],
          [0.0, 0.033],
          [0.02, 0.03],
          [0.032, 0.02],
          [0.038, 0.012],
          [0.041, 0.0],
        ],
        x => C_OLIVE,
        12,
      );
      k.cyl(0.011, 0.011, 0.038, 0.058, 0, 0, C_GRY, 8);
      k.prism(
        [
          [0.055, 0.009],
          [0.06, 0.014],
          [-0.01, 0.038],
          [-0.02, 0.036],
        ],
        -0.007,
        0.007,
        C_GRY,
        0.001,
      );
      k.geo(new TOR(0.009, 0.0016, 5, 10), C_STEEL, new M4().makeTranslation(0.06, -0.01, 0.0));
    },
  };
  /* ---------------- state ---------------- */
  let g = null,
    mat = null,
    matUnlit = null,
    geos = {},
    meshes = {},
    icons = {},
    spots = [],
    counter = null,
    nades = [],
    casings = null,
    arcLine = null,
    css = null;
  const S = {
    cur: 'fists',
    spread: 0,
    aimPt: new V3(),
    aimOk: false,
    aimF: -1,
    zoom: 0,
    camYaw: null,
    camPitch: null,
    wheel: null,
    pick: null,
    shop: null,
    brand: 0,
    aimCop: 0,
    aimCivT: 0,
    qT: -1,
    flash: 0,
  };
  function geoFor(id) {
    if (geos[id]) {
      return geos[id];
    }
    let k = new GK(),
      [base, part] = id.split('-'); // 'rifle-bare' = without its magazine, 'rifle-mag' = only that
    if (part) {
      k.bare = true;
      if (base === 'pistol') {
        k.magPart = [[[-0.014, 0.05], [0.014, 0.05], [0.014, -0.05], [-0.014, -0.05]], -0.009, 0.009, C_BLK, 0.002];
      } else {
        MODELS[base](k);
      }
      if (part === 'mag') {
        let q = k.magPart;
        k = new GK();
        k.prism(...q);
      }
      return (geos[id] = k.build());
    }
    MODELS[id](k);
    geos[id] = k.build();
    if (!icons[id]) {
      icons[id] = svgFrom(k.fp);
    }
    return geos[id];
  }
  function material() {
    if (mat) {
      return mat;
    }
    mat = new STDM({
      vertexColors: true,
      roughness: 0.55,
      metalness: 0.2,
    });
    try {
      g.world.setupMaterial(mat);
    } catch (e) {}
    return mat;
  }
  function meshFor(id) {
    let m = meshes[id];
    if (m) {
      return m;
    }
    m = meshes[id] = new MESH(geoFor(id), material());
    m.matrixAutoUpdate = false;
    m.castShadow = !lean();
    m.visible = false;
    m.frustumCulled = false;
    g.engine.scene.add(m);
    if (id === 'shotgun') {
      let p = (meshes.pump = new MESH(geoFor('pump'), material()));
      p.matrixAutoUpdate = false;
      p.castShadow = !lean();
      p.visible = false;
      p.frustumCulled = false;
      g.engine.scene.add(p);
    }
    return m;
  }
  const lean = () => {
    try {
      return g.engine.qualityName === 'low' || (typeof hwLean == 'function' && hwLean());
    } catch (e) {
      return true;
    }
  };
  /* ---------------- SVG icons from the side profiles ---------------- */
  function svgFrom(fp) {
    let x0 = 1 / 0,
      x1 = -1 / 0,
      y0 = 1 / 0,
      y1 = -1 / 0;
    for (let p of fp) {
      for (let [x, y] of p) {
        x0 = Math.min(x0, x);
        x1 = Math.max(x1, x);
        y0 = Math.min(y0, y);
        y1 = Math.max(y1, y);
      }
    }
    let s = Math.min(58 / (x1 - x0 || 1), 34 / (y1 - y0 || 1)),
      ox = 32 - ((x0 + x1) / 2) * s,
      oy = 20 + ((y0 + y1) / 2) * s;
    return (
      '<svg viewBox="0 0 64 40"><g fill="#fff">' +
      fp.map(p => '<path d="M' + p.map(([x, y]) => (ox + x * s).toFixed(1) + ' ' + (oy - y * s).toFixed(1)).join('L') + 'z"/>').join(``) +
      '</g></svg>'
    );
  }
  const FIST_SVG =
    '<svg viewBox="0 0 64 40"><path fill="#fff" d="M18 12c2-3 6-3 8 0 2-3 6-3 8 0 2-3 6-3 8 0 3-1 6 1 6 4v8c0 7-5 12-12 12H27c-6 0-10-4-11-9l-3-8c-1-3 2-5 5-3z"/></svg>';
  const PISTOL_SVG =
    '<svg viewBox="0 0 64 40"><path fill="#fff" d="M6 8h44l3 3h6v6H25l-3 3v4l-5 12H7l5-14-6-2z"/><path fill="#fff" d="M22 20h6l-1 6h-5z" opacity=".7"/></svg>';
  function icon(id) {
    if (id === 'fists') {
      return FIST_SVG;
    }
    if (id === 'pistol') {
      return PISTOL_SVG;
    }
    if (!icons[id]) {
      let k = new GK();
      MODELS[id](k);
      icons[id] = svgFrom(k.fp);
    }
    return icons[id];
  }
  /* ---------------- sound: made in src/audio, asked for by name ---------------- */
  const CUE = { smg: 'gun_smg', rifle: 'gun_rifle', shotgun: 'gun_shotgun', sniper: 'gun_sniper', whoosh: 'swing' }; // mag, pump, equip, pin, clink, bat, blade, clang keep their names
  function snd(name, pos, vol = 1, o) {
    if (g && g.audio) g.audio.play(CUE[name] || name, { pos, vol, mine: !!CUE[name], ...o });
  }
  /* ---------------- player weapon state ---------------- */
  function initPlayer(p) {
    if (p.hwA) {
      return;
    }
    p.hwA = {};
    p.hwOwn = new Set(['fists', 'pistol']);
    for (let id of ORDER) {
      let d = W[id];
      if (d.kind !== 'melee') {
        p.hwA[id] = {
          clip: id === 'pistol' ? p.ammo.clip : d.clip,
          reserve: id === 'pistol' ? p.ammo.reserve : d.res0,
        };
      }
    }
    p.hwA.pistol = p.ammo;
    p.hwRl = 0;
    p.hwBloom = 0;
    p.hwPort = new Spring();
    p.hwLag = new Spring();
    p.hwEq = 0;
    p.hwTh = null;
    p.hwPump = 0;
    p.hwBuf = 0;
  }
  function owned(p) {
    return ORDER.filter(id => p.hwOwn.has(id) && (id !== 'grenade' || p.hwA.grenade.clip > 0));
  }
  function equip(p, id, quiet) {
    if (!W[id] || !p.hwOwn.has(id) || (p.weapon === id && !quiet)) {
      return;
    }
    /* the hand goes to where the thing is carried and comes back with it: hip, back or belt */
    if (id !== 'fists' && p.state === 'foot' && p.c && !p.c.ragdoll) {
      p.hwDraw = { t: 0, dur: W[id].two || id === 'bat' ? 0.44 : 0.34, was: p.weapon };
    } else {
      p.hwDraw = null;
    }
    p.weapon = id;
    p.ammo = p.hwA[id] || DUMMY;
    p.hwRl = 0;
    p.reloadT = 0;
    p.c && (p.c.hit = null);
    p.hwTh = null;
    p.hwEq = W[id].kind === 'gun' && W[id].two ? 0.32 : 0.18;
    p.hwBloom = 0;
    if (!quiet) {
      snd('equip', null, 0.7);
    }
    syncHWX(p);
  }
  function cycle(p, dir) {
    let o = owned(p),
      i = o.indexOf(p.weapon);
    if (o.length) {
      equip(p, o[((i < 0 ? 0 : i) + dir + o.length) % o.length]);
    }
  }
  function syncHWX(p) {
    let d = W[p.weapon] || W.fists,
      X = HWX.weapon;
    X.id = p.weapon;
    X.name = d.name;
    X.kind = d.kind;
    X.scoped = false;
  }
  function give(p, id, ammo, msg) {
    initPlayer(p);
    let d = W[id],
      had = p.hwOwn.has(id);
    p.hwOwn.add(id);
    if (d.kind !== 'melee') {
      let a = p.hwA[id];
      if (id === 'grenade') {
        a.clip = Math.min(d.max, a.clip + (ammo ?? d.res0));
      } else {
        a.reserve = Math.min(d.max, a.reserve + (ammo ?? (had ? d.pack : d.res0)));
      }
    }
    if (!had) {
      equip(p, id);
    }
    snd('equip', null, 1);
    try {
      g.audio.play('pickup', {});
    } catch (e) {}
    if (msg) {
      g.hud.notify(msg);
    }
    if (g.persist) {
      g.persist();
    }
  }
  /* ---------------- input: switching (called from footInput) ---------------- */
  function sel(p, inp, dt) {
    initPlayer(p);
    if (S.shop) {
      shopKeys(p, inp);
      return;
    }
    for (let k = 1; k <= 9; k++) {
      if (inp.hit(`` + k)) {
        let id = ORDER[k - 1];
        if (p.hwOwn.has(id) && (id !== 'grenade' || p.hwA.grenade.clip > 0)) {
          equip(p, id);
        } else {
          g.hud.notify(`You don't have the ${W[id].name} yet. Find it at a marked spot or buy it at the gun counter.`);
        }
      }
    }
    if (inp.mouse.wheel && !S.wheel) {
      cycle(p, inp.mouse.wheel > 0 ? 1 : -1);
    }
    let qd = inp.down('q'),
      touchQ = inp.touch.buttons.has('q');
    if (inp.hit('q')) {
      S.qT = 0;
    }
    if (S.qT >= 0) {
      if (qd) {
        S.qT += dt;
        if (S.qT > 0.28 && !S.wheel && !S.pick) {
          if (touchQ || (g.touch && g.touch.enabled)) {
            openPick(p);
          } else {
            openWheel(p);
          }
        }
      } else {
        if (S.wheel) {
          closeWheel(p, true);
        } else {
          if (S.qT < 0.28 && !S.pick) {
            cycle(p, 1);
          }
        }
        S.qT = -1;
      }
    }
    if (S.wheel) {
      S.wheel.x += inp.mouse.dx;
      S.wheel.y += inp.mouse.dy;
      let l = Math.hypot(S.wheel.x, S.wheel.y);
      if (l > 60) {
        S.wheel.x *= 60 / l;
        S.wheel.y *= 60 / l;
      }
      inp.mouse.dx = inp.mouse.dy = 0;
      inp.touch.lx = inp.touch.ly = 0;
      drawWheel(p);
    }
    if (S.pickId) {
      let id = S.pickId;
      S.pickId = null;
      equip(p, id);
    }
  }
  /* ---------------- weapon wheel (desktop, hold Q) and picker (touch, hold WEAPON) ---------------- */
  function openWheel(p) {
    S.wheel = {
      x: 0,
      y: 0,
      sel: p.weapon,
      slow: g.slowmo === 1,
    };
    if (S.wheel.slow) {
      g.slowmo = 0.3;
    }
    let el = S.wheelEl;
    if (!el) {
      el = S.wheelEl = document.createElement('div');
      el.className = 'hww-wheel';
      let h = ``;
      ORDER.forEach((id, i) => {
        let a = (i / ORDER.length) * Math.PI * 2 - Math.PI / 2;
        h += `<div class="hww-sl" data-id="${id}" style="left:${50 + 38 * Math.cos(a)}%;top:${50 + 38 * Math.sin(a)}%"><i>${icon(id)}</i><b>${W[id].short}</b><small></small><em>${i + 1}</em></div>`;
      });
      el.innerHTML = '<div class="hww-ring"></div>' + h + '<div class="hww-name"></div>';
      document.body.appendChild(el);
    }
    el.style.display = 'block';
    drawWheel(p);
  }
  function drawWheel(p) {
    let w = S.wheel,
      el = S.wheelEl;
    if (!w || !el) {
      return;
    }
    if (Math.hypot(w.x, w.y) > 22) {
      let a = Math.atan2(w.y, w.x) + Math.PI / 2,
        i = Math.round((a / (Math.PI * 2)) * ORDER.length + ORDER.length) % ORDER.length,
        id = ORDER[i];
      if (p.hwOwn.has(id) && (id !== 'grenade' || p.hwA.grenade.clip > 0)) {
        w.sel = id;
      }
    }
    el.querySelectorAll('.hww-sl').forEach(s => {
      let id = s.dataset.id,
        own = p.hwOwn.has(id) && (id !== 'grenade' || p.hwA.grenade.clip > 0),
        a = p.hwA[id];
      s.classList.toggle('own', own);
      s.classList.toggle('on', id === w.sel);
      let left = own && a ? (id === 'grenade' ? `× ${a.clip}` : `${a.clip + a.reserve}`) : ``;
      if (s.left !== left) {
        s.left = left;
        s.querySelector('small').textContent = left;
      }
    });
    if (w.shown !== w.sel) {
      w.shown = w.sel;
      el.querySelector('.hww-name').textContent = W[w.sel].name;
    }
  }
  function closeWheel(p, apply) {
    let w = S.wheel;
    S.wheel = null;
    if (S.wheelEl) {
      S.wheelEl.style.display = 'none';
    }
    if (w && w.slow && g.slowmo < 1) {
      g.slowmo = 1;
    }
    if (apply && w) {
      equip(p, w.sel);
    }
  }
  function openPick(p) {
    let el = S.pickEl;
    if (!el) {
      el = S.pickEl = document.createElement('div');
      el.className = 'hww-pick';
      document.body.appendChild(el);
      el.addEventListener('pointerdown', e => {
        e.preventDefault();
        e.stopPropagation();
        let t = e.target.closest('[data-id]');
        if (t) {
          S.pickId = t.dataset.id;
        }
        closePick();
      });
    }
    el.innerHTML = owned(p)
      .map(id => `<div class="hww-pt${id === p.weapon ? ' on' : ``}" data-id="${id}"><i>${icon(id)}</i><b>${W[id].short}</b></div>`)
      .join(``);
    el.style.display = 'flex';
    S.pick = performance.now();
  }
  function closePick() {
    S.pick = null;
    if (S.pickEl) {
      S.pickEl.style.display = 'none';
    }
  }
  /* ---------------- shooting ---------------- */
  const TMP = [new V3(), new V3(), new V3(), new V3(), new V3(), new V3()],
    TQ = new QT(),
    TM = new M4();
  function frameOf(p) {
    let h = p.heading;
    return {
      F: new V3(Math.sin(h), 0, Math.cos(h)),
      Rt: new V3(-Math.cos(h), 0, Math.sin(h)),
    };
  }
  function muzzle(p, id) {
    let m = meshes[id];
    if (W[id].two && m && m.visible && p.hwGun) {
      let gr = GRIP[id],
        e = m.matrix.elements;
      return unwall(p, new V3(gr.muz[0], gr.muz[1], 0).applyMatrix4(m.matrix));
    }
    let own = id === 'pistol' && p.c.aimW > 0.8 && !(p.hwRl > 0) && g.weapons.guns.get(p);
    if (own && own.visible) {
      return unwall(p, new V3(0.188, 0.068, 0).applyMatrix4(own.matrix));
    }
    let h = p.c.bones.rhand.getWorldPosition(new V3()),
      cam = g.cam,
      a = cam.aimPoint(p),
      d = a.clone().sub(h).normalize();
    return unwall(p, h.addScaledVector(d, W[id].two ? 0.55 : 0.22).add(new V3(0, 0.05, 0)));
  }
  /* close to a wall the barrel pokes through it: the shot starts on this side */
  function unwall(p, m) {
    let c = p.renderPos,
      x = m.x - c.x,
      z = m.z - c.z,
      l = Math.hypot(x, z),
      h = l > 0.05 ? g.physics.ray(c.x, m.y, c.z, x / l, 0, z / l, l, GROUPS.STATIC) : null;
    if (h) {
      let k = Math.max(0, h.toi - 0.04) / l;
      m.x = c.x + x * k;
      m.z = c.z + z * k;
    }
    return m;
  }
  function spreadNow(p) {
    let d = W[p.weapon];
    if (!d || d.kind !== 'gun') {
      return 0;
    }
    let v = Math.hypot(p.vel.x, p.vel.z),
      base = p.aiming ? d.ads : d.hip;
    return base + p.hwBloom + Math.min(1, v / 4) * (p.aiming ? d.ads * 0.8 + 0.3 : d.hip * 0.35) + (p.grounded ? 0 : 2.5);
  }
  function cone(dir, deg) {
    if (deg <= 0) {
      return dir;
    }
    let r = deg * DEG * Math.sqrt(Math.random()),
      a = Math.random() * Math.PI * 2,
      u = Math.abs(dir.y) < 0.95 ? UP : new V3(1, 0, 0),
      x = new V3().crossVectors(dir, u).normalize(),
      y = new V3().crossVectors(x, dir);
    return dir
      .clone()
      .multiplyScalar(Math.cos(r))
      .addScaledVector(x, Math.sin(r) * Math.cos(a))
      .addScaledVector(y, Math.sin(r) * Math.sin(a))
      .normalize();
  }
  function shootRay(p, o, dir, d, dmg, fx) {
    let G = g,
      ex = p.vehicle ? p.vehicle.body : undefined,
      hit = G.physics.ray(o.x, o.y, o.z, dir.x, dir.y, dir.z, d.range, GROUPS.STATIC | GROUPS.CAR | GROUPS.PROP, undefined, ex),
      u = hit ? hit.toi : d.range,
      what = hit ? 'world' : null,
      ph = G.weapons.rayPeds(o, dir, u, null);
    if (ph) {
      u = ph.t;
      what = 'ped';
    }
    const ty = HWX.tyreRay ? HWX.tyreRay(o, dir, u, p.vehicle) : null; // a wheel in the way (features/carshot.js)
    if (ty && (what !== 'ped' || ty.t < u)) {
      u = ty.t;
      what = 'tyre';
    }
    let pt = o.clone().addScaledVector(dir, u),
      fall = d.fo ? clamp(1 - ((u - d.fo[0]) / (d.fo[1] - d.fo[0])) * (1 - d.fo[2]), d.fo[2], 1) : 1,
      D = dmg * fall;
    if (fx) {
      G.fx.tracer(o, pt);
    }
    if (what === 'ped') {
      let pd = ph.ped;
      pd.damage(D, p, dir, pt);
      G.fx.blood(pt, dir);
      if (d.pellets || d.dmg > 100) {
        G.fx.blood(pt, dir);
      } else {
        0;
      }
      if (pd.alive && pd.state !== 'down' && ((d === W.shotgun && u < 9) || d === W.sniper)) {
        try {
          pd.knockDown(
            dir
              .clone()
              .multiplyScalar(d === W.sniper ? 5 : 3.5)
              .add(new V3(0, 1.2, 0)),
            dir.clone().multiplyScalar(d === W.sniper ? 60 : 40),
          );
        } catch (e) {}
      }
      if (pd.role === 'cop') {
        G.police.crime('assaultcop', pd.pos);
      }
    } else if (what === 'tyre') {
      HWX.shootTyre(ty.v, ty.i, pt, dir, p, D);
    } else if (what === 'world') {
      let v = G.vehicles.byCollider.get(hit.collider.handle),
        n = new V3(hit.nx, hit.ny, hit.nz);
      if (v) {
        if (HWX.cb) {
          HWX.cb.car(v, pt, dir, d.pellets ? 3 : 6);
        } else {
          G.fx.sparks(pt, d.pellets ? 3 : 6);
        }
        if (HWX.shootCar) {
          HWX.shootCar(v, o, dir, pt, D, p);
        } else {
          v.health -= D * 1.4;
        }
        v.lastShooter = p;
        if (fx) {
          snd('clink', pt, 0.6);
        }
        if (fx) {
          G.audio.play('bullet_metal', {
            pos: pt,
          });
        }
        if (v.ai && !v.ai.crashed && v.kinematic && Math.random() < 0.4) {
          v.ai.speed *= 0.3;
        }
        if (v.driver && v.driver.isPed && v.driver.damage) {
          v.driver.damage(D * 0.5, p, dir, pt);
        }
        if (v.police && v.crew) {
          for (let c of v.crew) {
            if (c.alive && c.inCar) {
              c.alert = true;
            }
          }
        }
      } else {
        G.fx.impact(pt, n, hit.user && hit.user.kind);
        if (fx && Math.random() < 0.5) {
          G.audio.play('ricochet', {
            pos: pt,
            vol: 0.5,
          });
        }
      }
    }
    if (HWX.shot) {
      HWX.shot(p, o, pt, what);
    }
    return {
      what,
      pt,
    };
  }
  function fireGun(p, d, cam) {
    let id = p.weapon,
      a = p.ammo;
    if (a.clip <= 0) {
      snd('equip', p.renderPos, 0.6);
      g.audio.play('dry', {
        pos: p.renderPos,
      });
      p.fireCD = 0.3;
      if (a.reserve > 0) {
        startReload(p);
      }
      return;
    }
    a.clip--;
    p.fireCD = d.rate + (d.auto && p.fireCD > -0.034 ? p.fireCD : 0); // what is left of the last frame counts, so 30 and 120 frames a second fire equally fast
    p.fireHold = 1.4;
    p.hwRl = 0;
    p.hwSince = 0;
    let tgt = cam.aimPoint(p).clone(),
      o = muzzle(p, id),
      dir = tgt.clone().sub(o);
    if (dir.lengthSq() < 1e-6) {
      dir.copy(cam.forwardVec(new V3()));
    }
    dir.normalize();
    let sp = spreadNow(p),
      n = d.pellets || 1,
      best = null;
    for (let i = 0; i < n; i++) {
      let r = shootRay(p, o, cone(dir, sp), d, d.dmg, !d.pellets || i < 3);
      if (r.what === 'ped') {
        best = r;
      }
    }
    g.fx.muzzle(o, dir);
    if (d.pellets) {
      g.fx.muzzle(o, dir);
    }
    snd(d.snd || 'smg', o, 1, { mine: true });
    p.hwBloom = Math.min(d.bmax, p.hwBloom + d.bloom);
    p.c.recoil(d.pellets || d === W.sniper ? 2 : id === 'pistol' ? 1 : 0.62);
    cam.kick(d.kick);
    cam.pitch = clamp(cam.pitch - d.climb * (p.aiming ? 1 : 0.6), -1, 1.25);
    cam.yaw += (Math.random() - 0.5) * d.climb * 0.5;
    if (d === W.shotgun) {
      p.hwPump = 0.001;
    }
    casing(p, id);
    g.peds.panic(o, p, d === W.sniper ? 90 : 60);
    g.police.crime('gunfire', o);
    g.hud.hitMarker(!!best);
    if (a.clip === 0 && a.reserve > 0) {
      p.hwRlQ = d === W.shotgun ? 0.75 : 0.25;
    }
  }
  function startReload(p) {
    let d = W[p.weapon],
      a = p.ammo;
    if (!d || d.kind !== 'gun' || p.hwRl > 0 || a.clip >= d.clip || a.reserve <= 0) {
      return;
    }
    p.hwRl = d.shell ? d.reload + 0.25 : d.reload;
    p.hwRlT = p.hwRl;
    if (d.shell) {
      snd('equip', p.renderPos, 0.6);
    } else {
      if (p.weapon === 'pistol') {
        snd('reload', p.renderPos, 1, { len: d.reload });
      } else {
        snd('reload', p.renderPos, 1, { len: d.reload });
      }
    }
  }
  function tickReload(p, dt) {
    if ((p.hwRlQ > 0 && ((p.hwRlQ -= dt), p.hwRlQ <= 0) && startReload(p), !(p.hwRl > 0))) {
      return;
    }
    let d = W[p.weapon],
      a = p.ammo;
    if (!d || d.kind !== 'gun') {
      p.hwRl = 0;
      return;
    }
    p.hwRl -= dt;
    if (p.hwRl <= 0) {
      if (d.shell) {
        if (a.reserve > 0 && a.clip < d.clip) {
          a.clip++;
          a.reserve--;
          snd('insert', p.renderPos, 1);
        }
        if (a.clip < d.clip && a.reserve > 0) {
          p.hwRl = d.reload;
          p.hwRlT = d.reload;
        } else {
          p.hwRl = 0;
          snd('pump', p.renderPos, 0.9);
          p.hwPump = 0.001;
        }
      } else {
        let n = Math.min(d.clip - a.clip, a.reserve);
        a.clip += n;
        a.reserve -= n;
        p.hwRl = 0;
        snd('equip', p.renderPos, 0.9);
      }
    }
  }
  /* ---------------- attack (called from footInput) ---------------- */
  function attack(p, dt, inp, cam) {
    initPlayer(p);
    if (S.shop || S.wheel) {
      return;
    }
    let id = p.weapon,
      d = W[id] || W.fists,
      press = inp.mouse.leftPressed || inp.hit('fire'),
      held = inp.mouse.left || inp.down('fire');
    if (p.hwEq > 0) {
      p.hwEq -= dt;
    }
    if (press) {
      p.hwBuf = 0.15;
    }
    if (p.hwBuf > 0) {
      p.hwBuf -= dt;
    }
    if (d.kind === 'gun') {
      if (inp.hit('r') || inp.hit('reload')) {
        startReload(p);
      }
      let want = d.auto ? held || p.hwBuf > 0 : p.hwBuf > 0;
      if (want && p.fireCD <= 0 && p.hwEq <= 0) {
        if (p.hwRl > 0 && d.shell && p.ammo.clip > 0) {
          p.hwRl = 0;
        }
        if (!(p.hwRl > 0)) {
          p.hwBuf = 0;
          fireGun(p, d, cam);
        }
      }
    } else if (d.kind === 'melee') {
      /* one blow after the other (entities/strikes.js): the next one starts out of the swing of the last */
      let hit = p.c.hit,
        free = !hit || (hit.t > hit.K.dur * (id === 'fists' ? 0.6 : 0.8) && hit.done);
      if (p.hwBuf > 0 && free && p.hwEq <= 0) {
        p.hwBuf = 0;
        let K = nextStrike(p.c, id);
        p.strike(K);
        if (id !== 'fists') p.fireHold = Math.max(p.fireHold, 0.5);
        p.hwWh = K.dur * K.at * 0.55;
      }
    } else if (d.kind === 'throw') {
      if (p.hwBuf > 0 && !p.hwTh && p.hwEq <= 0 && p.hwA.grenade.clip > 0) {
        p.hwBuf = 0;
        p.hwTh = {
          t: p.aiming && p.c.aimW > 0.7 ? 0.3 : 0, // the arm is up already
          out: false,
        };
        p.fireHold = Math.max(p.fireHold, 0.9);
        snd('pin', p.renderPos, 1);
      }
    }
  }
  /* melee hit test */
  function meleeHit(p, d) {
    let G = g,
      { F, Rt } = frameOf(p),
      yaw = G.cam.yaw,
      fw = new V3(Math.sin(yaw), 0, Math.cos(yaw));
    if (fw.dot(F) < 0.3) {
      fw.copy(F);
    }
    let o = p.renderPos.clone().add(new V3(0, 1.15, 0)),
      best = null,
      bd = 1 / 0;
    for (let pd of G.peds.list) {
      if ((!pd.alive && pd.state !== 'dead') || pd.state === 'down' || pd.state === 'dead') {
        continue;
      }
      let r = pd.pos.clone().sub(p.renderPos);
      r.y = 0;
      let dist = r.length();
      if (dist > d.reach + 0.35 || dist < 0.01) {
        continue;
      }
      if (r.divideScalar(dist).dot(fw) < 0.45) {
        continue;
      }
      if (dist < bd) {
        bd = dist;
        best = pd;
      }
    }
    if (best) {
      let K = p.c.hit && p.c.hit.K,
        dir = best.pos.clone().sub(p.renderPos).setY(0).normalize().applyAxisAngle(UP, K ? K.side * 0.8 : 0).normalize(), // a swing from the right pushes to the left
        pt = best.pos.clone().add(new V3(0, 1.25, 0));
      snd(d === W.bat ? 'bat' : 'blade', pt, 1);
      best.damage(d.dmg, p, dir, pt);
      if (d === W.machete) {
        G.fx.blood(pt, dir);
        G.fx.blood(pt, fw);
      } else {
        G.audio.play('punch', {
          pos: pt,
          vol: 0.8,
        });
      }
      if (best.alive && (d === W.bat ? best.health < 70 || Math.random() < 0.55 : best.health < 40 || Math.random() < 0.25)) {
        best.knockDown(
          dir
            .clone()
            .multiplyScalar(d === W.bat ? 3.6 : 2.4)
            .add(new V3(0, 1.4, 0)),
          dir.clone().multiplyScalar(d === W.bat ? 55 : 30),
        );
      }
      if (best.role === 'cop') {
        G.police.crime('assaultcop', best.pos);
      } else {
        G.police.crime('assault', best.pos);
      }
      G.peds.panic(best.pos, p, 18);
      G.cam.shake(d === W.bat ? 0.32 : 0.22);
      return;
    }
    for (let hy of [1.1, 0.6]) {
      let s = p.renderPos.clone().add(new V3(0, hy, 0)),
        h = G.physics.ray(s.x, s.y, s.z, fw.x, 0, fw.z, d.reach + 0.2, GROUPS.STATIC | GROUPS.CAR | GROUPS.PROP);
      if (!h) {
        continue;
      }
      let pt = s.addScaledVector(fw, h.toi),
        v = G.vehicles.byCollider.get(h.collider.handle);
      if (v) {
        v.health -= d.dmg * (d === W.bat ? 2.2 : 1.2);
        G.fx.sparks(pt, d === W.bat ? 3 : 8);
        snd('clang', pt, 1);
        G.audio.play('crash', {
          pos: pt,
          vol: 0.25,
        });
        v.lastShooter = p;
        v.alarmT = 6;
      } else {
        G.fx.impact(pt, new V3(h.nx, h.ny, h.nz));
        snd(d === W.bat ? 'bat' : 'clang', pt, 0.7);
      }
      G.cam.shake(0.18);
      return;
    }
  }
  /* ---------------- grenades ---------------- */
  const GR = 9.81;
  function throwVel(p, out) {
    let cam = g.cam,
      f = cam.forwardVec(new V3());
    return out
      .copy(f)
      .multiplyScalar(p.aiming ? 17 : 15)
      .add(new V3(0, p.aiming ? 4.6 : 4, 0));
  }
  function spawnNade(p) {
    let h = unwall(p, p.c.bones.rhand.getWorldPosition(new V3())),
      v = throwVel(p, new V3()),
      m = new MESH(geoFor('grenade'), material());
    m.castShadow = !lean();
    m.matrixAutoUpdate = true;
    m.scale.setScalar(1.15);
    m.position.copy(h);
    g.engine.scene.add(m);
    nades.push({
      pos: h,
      vel: v,
      t: 0,
      m,
      spin: new V3(Math.random() * 12 - 6, Math.random() * 12 - 6, Math.random() * 12 - 6),
      rest: false,
    });
    p.hwA.grenade.clip--;
  }
  function stepNades(dt) {
    for (let i = nades.length - 1; i >= 0; i--) {
      let n = nades[i];
      n.t += dt;
      let sub = Math.ceil(dt / 0.012);
      for (let k = 0; k < sub && !n.rest; k++) {
        let h = dt / sub;
        n.vel.y -= GR * h;
        let sp = n.vel.length();
        if (sp < 1e-4) {
          continue;
        }
        let dir = TMP[0].copy(n.vel).divideScalar(sp),
          hit = g.physics.ray(n.pos.x, n.pos.y, n.pos.z, dir.x, dir.y, dir.z, sp * h + 0.045, GROUPS.STATIC | GROUPS.CAR | GROUPS.PROP);
        if (hit) {
          let nn = TMP[1].set(hit.nx, hit.ny, hit.nz);
          if (nn.lengthSq() < 0.5) {
            nn.copy(dir).negate();
          }
          n.pos.addScaledVector(dir, Math.max(0, hit.toi - 0.045));
          let vn = n.vel.dot(nn);
          if (vn < 0) {
            n.vel.addScaledVector(nn, -vn * 1.38);
            n.vel.multiplyScalar(0.62);
            let vel = Math.abs(vn);
            if (vel > 1.5) {
              snd('clink', n.pos, Math.min(1, vel / 8));
            }
          }
          if (nn.y > 0.6 && n.vel.length() < 0.6) {
            n.rest = true;
            n.vel.set(0, 0, 0);
          }
        } else {
          n.pos.addScaledVector(n.vel, h);
        }
        if (n.pos.y < -5) {
          n.t = 99;
        }
      }
      n.m.position.copy(n.pos);
      if (!n.rest) {
        n.m.rotation.x += n.spin.x * dt;
        n.m.rotation.y += n.spin.y * dt;
        n.m.rotation.z += n.spin.z * dt;
      }
      if (n.t > 2.7) {
        nades.splice(i, 1);
        n.m.removeFromParent();
        if (n.pos.y > -4) {
          let P = n.pos.clone().add(new V3(0, 0.15, 0));
          g.onExplosion(P, 0.8, null);
          g.police.crime('explosion', P);
          g.peds.panic(P, g.player, 70);
        }
      }
    }
  }
  function predictLanding(p, out) {
    let pos = p.c.bones.rhand.getWorldPosition(TMP[2]).clone(),
      v = throwVel(p, TMP[3]).clone(),
      pts = [pos.clone()];
    for (let i = 0; i < 60; i++) {
      let h = 0.05;
      v.y -= GR * h;
      let s = v.length(),
        dir = v.clone().divideScalar(s),
        hit = g.physics.ray(pos.x, pos.y, pos.z, dir.x, dir.y, dir.z, s * h, GROUPS.STATIC | GROUPS.CAR | GROUPS.PROP);
      if (hit) {
        pos.addScaledVector(dir, hit.toi);
        pts.push(pos.clone());
        break;
      }
      pos.addScaledVector(v, h);
      pts.push(pos.clone());
      if (pos.y < -3) {
        break;
      }
    }
    out.copy(pos);
    return pts;
  }
  /* ---------------- shell casings (desktop presets only) ---------------- */
  function casing(p, id) {
    if ((!W[id].two && id !== 'pistol') || (W[id].two && !meshes[id])) {
      return;
    }
    if (!casings) {
      let k = new GK();
      k.cyl(0.0055, 0.0055, -0.012, 0.012, 0, 0, C_BRASS, 6);
      let m = new INSTM(k.build(), material(), 24);
      m.count = 24;
      m.frustumCulled = false;
      m.castShadow = false;
      g.engine.scene.add(m);
      casings = {
        m,
        i: 0,
        list: Array.from(
          {
            length: 24,
          },
          () => ({
            t: 9,
            p: new V3(),
            v: new V3(),
            r: 0,
            rv: 0,
            y0: 0,
          }),
        ),
      };
      for (let i = 0; i < 24; i++) {
        TM.makeScale(0, 0, 0);
        m.setMatrixAt(i, TM);
      }
    }
    let c = casings.list[casings.i];
    casings.i = (casings.i + 1) % 24;
    let mm = meshes[id],
      src =
        id === 'pistol'
          ? p.c.bones.rhand.getWorldPosition(new V3()).add(new V3(0, 0.08, 0))
          : new V3(...GRIP[id].eject, 0.03).applyMatrix4(mm.matrix);
    c.p.copy(src);
    let { Rt, F } = frameOf(p);
    c.v
      .copy(Rt)
      .multiplyScalar(2 + Math.random())
      .addScaledVector(F, -0.6 + Math.random() * 0.4)
      .add(new V3(0, 2 + Math.random(), 0));
    c.t = 0;
    c.r = Math.random() * 6;
    c.rv = 15 + Math.random() * 10;
    c.y0 = p.renderPos.y + 0.02;
    c.b = 0;
  }
  function stepCasings(dt) {
    if (!casings) {
      return;
    }
    let m = casings.m,
      any = false;
    for (let i = 0; i < 24; i++) {
      let c = casings.list[i];
      if (c.t > 2.5) {
        if (c.t < 9) {
          c.t = 9;
          TM.makeScale(0, 0, 0);
          m.setMatrixAt(i, TM);
          any = true;
        }
        continue;
      }
      c.t += dt;
      any = true;
      c.v.y -= GR * dt;
      c.p.addScaledVector(c.v, dt);
      c.r += c.rv * dt;
      if (c.p.y < c.y0) {
        c.p.y = c.y0;
        if (c.v.y < -1 && c.b < 3) {
          c.b++;
          if (c.b === 1) {
            snd('clink', c.p, 0.15);
          }
        }
        c.v.y = -c.v.y * 0.35;
        c.v.x *= 0.5;
        c.v.z *= 0.5;
        c.rv *= 0.5;
      }
      TQ.setFromAxisAngle(TMP[4].set(0.3, 1, 0.2).normalize(), c.r);
      TM.compose(c.p, TQ, TMP[5].set(1, 1, 1));
      m.setMatrixAt(i, TM);
    }
    if (any) {
      m.instanceMatrix.needsUpdate = true;
    }
  }
  /* ---------------- pose: IK for long guns, melee swings, throws ---------------- */
  function handFrame(bone, X, Y, Zz, w = 1) {
    TM.makeBasis(X, Y, Zz);
    TQ.setFromRotationMatrix(TM);
    let pq = bone.parent.getWorldQuaternion(new QT()).invert(),
      q = pq.multiply(TQ);
    if (w < 1) {
      bone.quaternion.slerp(q, w);
    } else {
      bone.quaternion.copy(q);
    }
    bone.updateMatrixWorld(true);
  }
  const ortho = (a, b) => a.clone().addScaledVector(b, -a.dot(b)).normalize();
  function setMesh(m, O, s, u, lv) {
    let l = lv || new V3().crossVectors(s, u).normalize();
    TM.makeBasis(s, u, l).setPosition(O);
    m.matrix.copy(TM);
    m.matrixWorldNeedsUpdate = true;
    m.visible = true;
  }
  const lerpV = (a, b, t) => a.clone().lerp(b, t),
    ss = t => t * t * (3 - 2 * t);
  function keyAt(keys, t) {
    let i = 0;
    for (; i < keys.length - 2 && t > keys[i + 1][0]; i++);
    let A = keys[i],
      B = keys[i + 1],
      k = clamp((t - A[0]) / (B[0] - A[0] || 1), 0, 1);
    k = ss(k);
    return A.slice(1).map((v, j) => v.map((x, q) => x + (B[j + 1][q] - x) * k));
  }
  function local(o, F, Rt, v) {
    return o.clone().addScaledVector(Rt, v[0]).addScaledVector(UP, v[1]).addScaledVector(F, v[2]);
  }
  function localDir(F, Rt, v) {
    return new V3().addScaledVector(Rt, v[0]).addScaledVector(UP, v[1]).addScaledVector(F, v[2]).normalize();
  }
  const THR_R = [
      [0, [0.2, -0.05, 0.15]],
      [0.16, [0.36, -0.08, -0.12]],
      [0.32, [0.3, 0.3, -0.3]],
      [0.48, [0.22, 0.42, 0.35]],
      [0.75, [-0.05, -0.12, 0.42]],
      [1, [0.22, -0.25, 0.1]],
    ],
    THR_L = [
      [0, [-0.2, -0.1, 0.15]],
      [0.3, [-0.12, 0.15, 0.5]],
      [0.48, [-0.2, 0.0, 0.3]],
      [0.75, [-0.22, -0.15, 0.12]],
      [1, [-0.22, -0.3, 0.05]],
    ];
  /* changing the magazine: where its lower end sits in the gun, and the way of the left hand: gun, belt, gun. t runs from 0 to 1 */
  const MAGS = { smg: [0.073, -0.1625], rifle: [0.0845, -0.145], sniper: [0.045, -0.06], pistol: [-0.015, -0.052] },
    MAG_T = [0, 0.13, 0.2, 0.37, 0.46, 0.63, 0.72, 0.92, 1];
  function fetchMag(t, home, seat, u, B, F, Rt) {
    let belt = B.pelvis.getWorldPosition(new V3()).addScaledVector(Rt, -0.18).addScaledVector(F, 0.14).add(new V3(0, 0.03, 0)),
      K = [home, seat, seat, belt, belt, seat.clone().addScaledVector(u, -0.11), seat, home, home],
      i = 0;
    while (i < MAG_T.length - 2 && t > MAG_T[i + 1]) {
      i++;
    }
    return lerpV(K[i], K[i + 1], ss(clamp((t - MAG_T[i]) / (MAG_T[i + 1] - MAG_T[i]), 0, 1)));
  }
  function pistolReload(p, c, B, F, Rt, chest) {
    let rl = p.hwRl > 0 ? clamp(1 - p.hwRl / p.hwRlT, 0, 1) : -1;
    p.hwRlK = 0;
    if (rl < 0) {
      return;
    }
    let k = (p.hwRlK = ss(clamp(rl / 0.16, 0, 1)) * (1 - ss(clamp((rl - 0.84) / 0.16, 0, 1)))),
      dir = localDir(F, Rt, [-0.22, 0.38, 0.9]),
      top = ortho(UP, dir).applyAxisAngle(dir, 0.35),
      X = dir.clone().multiplyScalar(0.966).addScaledVector(top, -0.257),
      Z = dir.clone().multiplyScalar(0.257).addScaledVector(top, 0.966),
      Y = new V3().crossVectors(Z, X),
      Sr = B.rup.getWorldPosition(new V3()),
      Sl = B.lup.getWorldPosition(new V3()),
      O = local(chest, F, Rt, [0.09, -0.02, 0.34]);
    solveTwoBone(B.rup, B.rfore, B.rhand, O.clone().addScaledVector(X, -0.078).addScaledVector(Y, -0.034), Sr.addScaledVector(Rt, 0.4).add(new V3(0, -0.5, 0)), k);
    handFrame(B.rhand, X, Y, Z, k);
    O = B.rhand.getWorldPosition(new V3()).addScaledVector(X, 0.078).addScaledVector(Y, 0.034);
    let l = new V3().crossVectors(dir, top),
      seat = O.clone().addScaledVector(dir, MAGS.pistol[0]).addScaledVector(top, MAGS.pistol[1] + 0.017),
      Yl = top.clone().multiplyScalar(0.9).addScaledVector(l, 0.35).normalize(),
      Xl = ortho(l.clone().multiplyScalar(0.75).addScaledVector(dir, 0.65), Yl),
      at = fetchMag(rl, seat.clone().addScaledVector(l, -0.05), seat, top, B, F, Rt),
      w = ss(clamp(rl / 0.12, 0, 1)) * (1 - ss(clamp((rl - 0.84) / 0.16, 0, 1)));
    solveTwoBone(B.lup, B.lfore, B.lhand, at.clone().addScaledVector(Xl, -0.07).addScaledVector(Yl, -0.03), Sl.addScaledVector(Rt, -0.3).add(new V3(0, -0.6, 0)), w);
    handFrame(B.lhand, Xl, Yl, new V3().crossVectors(Xl, Yl), w);
    if (rl > 0.17 && rl < 0.72 && !(rl > 0.37 && rl < 0.46)) {
      setMesh(meshFor('pistol-mag'), at.addScaledVector(top, 0.033), dir, top, l);
    }
  }
  /* taking a weapon: where it is carried (long ones and the bat on the back, the rest at the right hip) and how far the movement is (-1 = nothing under way) */
  function holster(p, B, F, Rt, id) {
    return W[id].two || id === 'bat'
      ? B.spine2.getWorldPosition(new V3()).addScaledVector(Rt, 0.2).addScaledVector(F, -0.1).add(new V3(0, 0.2, 0))
      : B.pelvis.getWorldPosition(new V3()).addScaledVector(Rt, 0.21).addScaledVector(F, -0.03).add(new V3(0, 0.0, 0));
  }
  function drawing(p, dt) {
    let D = p.hwDraw;
    if (!D) {
      return -1;
    }
    D.t += (dt / D.dur) * (p.c.aimW > 0.3 ? 1.6 : 1);
    if (D.t >= 1) {
      p.hwDraw = null;
      return -1;
    }
    return D.t;
  }
  /* what he had before is still in the hand until it gets there */
  function oldInHand(p, B) {
    let id = p.hwDraw && p.hwDraw.was,
      d = W[id];
    if (!d || id === 'fists' || id === 'pistol' || id === 'grenade') {
      return;
    }
    let q = B.rhand.getWorldQuaternion(new QT()),
      X = new V3(1, 0, 0).applyQuaternion(q),
      Y = new V3(0, 1, 0).applyQuaternion(q),
      Z = new V3(0, 0, 1).applyQuaternion(q),
      b = d.two ? X : Z.multiplyScalar(0.8).addScaledVector(X, 0.6).normalize();
    setMesh(meshFor(id), B.rhand.getWorldPosition(new V3()).addScaledVector(X, 0.075).addScaledVector(Y, 0.035), b, ortho(d.two ? Z : Y, b));
  }
  /* pistol, machete, bat, grenade: one hand, on top of whatever the arms do */
  function drawShort(p, dt, id, B, F, Rt) {
    let t = drawing(p, dt);
    if (t < 0) {
      return false;
    }
    let w = Math.min(ss(clamp(t / 0.36, 0, 1)), 1 - ss(clamp((t - 0.46) / 0.54, 0, 1))),
      S0 = B.rup.getWorldPosition(new V3()),
      H = holster(p, B, F, Rt, id);
    rotWorld(B.spine1, UP, -0.16 * w);
    solveTwoBone(B.rup, B.rfore, B.rhand, H, S0.addScaledVector(Rt, 0.35).addScaledVector(F, -0.45).add(new V3(0, -0.15, 0)), w);
    if (t < 0.42) {
      oldInHand(p, B);
    }
    return t < 0.42;
  }
  /* what the fingers are closed around (entities/grip.js) */
  function holds(p, d, c) {
    let id = p.weapon,
      busy = HWX.climb && HWX.climb.active(p);
    c.holdR = busy ? null : id === 'fists' ? (c.hit ? 'fist' : null) : d.kind === 'gun' ? 'grip' : d.kind !== 'throw' ? 'fist' : p.hwA.grenade.clip > 0 && !(p.hwTh && p.hwTh.out) ? 'ball' : null;
    c.holdL = busy ? null : d.kind === 'gun' ? (d.two || p.hwRl > 0 ? 'under' : c.aimW > 0.4 ? 'wrap' : null) : (id === 'bat' || id === 'fists') && c.hit ? 'fist' : null;
  }
  function hideAll() {
    for (let k in meshes) {
      meshes[k].visible = false;
    }
  }
  /* the right hand was moved after the weapon had been laid into it (Character.soften): the weapon goes along */
  const FM = new THREE.Matrix4();
  function follow(from, to) {
    FM.copy(from).invert().premultiply(to);
    for (const k in meshes) {
      if (meshes[k].visible) {
        meshes[k].matrix.premultiply(FM);
        meshes[k].matrixWorldNeedsUpdate = true;
      }
    }
  }
  function pose(p, dt) {
    if (!p.hwA) {
      return;
    }
    let st = p.state,
      id = p.weapon,
      d = W[id],
      c = p.c,
      B = c && c.bones;
    p.hwGun = false;
    if (!B || !B.rup || st !== 'foot' || !d || c.ragdoll) {
      hideAll();
      if (c) {
        c.holdR = c.holdL = null;
      }
      if (arcLine) {
        arcLine.visible = false;
      }
      p.hwTh = null;
      return;
    }
    hideAll();
    holds(p, d, c);
    let { F, Rt } = frameOf(p),
      chest = B.spine2.getWorldPosition(new V3());
    if (id === 'pistol') {
      p.hwAway = drawShort(p, dt, id, B, F, Rt);
      pistolReload(p, c, B, F, Rt, chest);
    }
    if (d.kind === 'gun' && d.two) {
      let w = c.aimW,
        gr = GRIP[id],
        tw = -(0.15 + (id === 'smg' ? 0.27 : id === 'rifle' ? 0.55 : 0.65) * w); // long guns: turned sideways, or the left hand does not reach the fore-end
      rotWorld(B.spine, UP, tw * 0.3);
      rotWorld(B.spine1, UP, tw * 0.35);
      rotWorld(B.spine2, UP, tw * 0.35);
      rotWorld(B.neck, UP, -tw * 0.45);
      rotWorld(B.head, UP, -tw * 0.5);
      let Fp = F.clone().applyAxisAngle(UP, tw),
        Rp = Rt.clone().applyAxisAngle(UP, tw),
        aimT = g.cam.aimPoint(p),
        Sr = B.rup.getWorldPosition(new V3()),
        Pk = Sr.clone()
          .addScaledVector(Fp, 0.07)
          .addScaledVector(Rp, -0.045)
          .add(new V3(0, -0.035, 0)),
        sA = aimT.clone().sub(Pk).normalize(),
        pitchA = Math.asin(clamp(sA.y, -1, 1));
      if (Math.abs(pitchA) > 0.01 && w > 0.01) {
        rotWorld(B.spine1, Rp, pitchA * 0.18 * w);
        rotWorld(B.spine2, Rp, pitchA * 0.18 * w);
        rotWorld(B.head, Rp, -pitchA * 0.2 * w);
      }
      rotWorld(B.head, F, 0.13 * w); /* the cheek at the stock */
      Sr = B.rup.getWorldPosition(new V3());
      Pk = Sr.clone()
        .addScaledVector(Fp, 0.07)
        .addScaledVector(Rp, -0.045)
        .add(new V3(0, -0.035, 0));
      sA = aimT.clone().sub(Pk).normalize();
      let sC = F.clone().multiplyScalar(Math.cos(0.62)).addScaledVector(UP, -Math.sin(0.62)).applyAxisAngle(UP, 0.42).normalize(),
        s = lerpV(sC, sA, w).normalize();
      s = s
        .clone()
        .addScaledVector(UP, c.kick * 0.075)
        .normalize();
      let u = ortho(UP, s),
        l = new V3().crossVectors(s, u).normalize();
      /* carried: across the front, muzzle down; running: held high in front of the chest, swinging with the steps. The gun lags behind when he turns */
      let run = p.hwPort.to(c.runW > 0.5 ? 1 : 0, 9, dt),
        st6 = c.gw * (1 - w),
        side = Math.sin(6.2832 * c.phase) * st6,
        bob = Math.cos(12.566 * c.phase) * st6,
        lag = p.hwLag.to(clamp((c.turnRate || 0) * -0.035, -0.3, 0.3) * (1 - 0.8 * w), 11, dt),
        OC = chest
          .clone()
          .addScaledVector(Rt, 0.12 - 0.02 * run + side * (0.012 + 0.03 * run))
          .addScaledVector(F, 0.2 + 0.04 * run)
          .add(new V3(0, -0.2 + 0.07 * run - bob * (0.006 + 0.014 * run), 0)),
        OA = Pk.clone().addScaledVector(s, -gr.butt[0]).addScaledVector(u, -gr.butt[1]),
        O = lerpV(OC, OA, w).addScaledVector(s, -c.kick * 0.042);
      if (run > 0.01 && w < 0.99) {
        s = s.lerp(localDir(F, Rt, [-0.66 + side * 0.1, 0.6 + bob * 0.05, 0.46]), run * (1 - w)).normalize();
        u = ortho(UP, s);
        l = new V3().crossVectors(s, u).normalize();
      }
      if (Math.abs(lag) + st6 > 0.002) {
        s = s.applyAxisAngle(UP, lag).applyAxisAngle(l, side * 0.035);
        u = ortho(UP, s);
        l = new V3().crossVectors(s, u).normalize();
      }
      let dr = drawing(p, dt),
        lh = 1;
      if (dr >= 0) {
        /* over the shoulder: the gun comes round from the back, the second hand takes hold of it on the way */
        let k = ss(clamp((dr - 0.42) / 0.58, 0, 1));
        lh = ss(clamp((dr - 0.55) / 0.4, 0, 1));
        O = lerpV(holster(p, B, F, Rt, id), O, k);
        s = localDir(F, Rt, [0.25, 0.92, -0.3]).lerp(s, k).normalize();
        u = ortho(Math.abs(s.y) > 0.93 ? F.clone().negate() : UP, s);
        l = new V3().crossVectors(s, u).normalize();
      }
      let rl = p.hwRl > 0 && !d.shell ? clamp(1 - p.hwRl / p.hwRlT, 0, 1) : -1;
      if (rl >= 0) {
        /* a new magazine: the gun comes closer, its nose up, the left side turned to the hand that does the work */
        let k = ss(clamp(rl / 0.14, 0, 1)) * (1 - ss(clamp((rl - 0.82) / 0.18, 0, 1)));
        s = s.clone().applyAxisAngle(l, 0.3 * k).applyAxisAngle(UP, 0.18 * k).normalize();
        u = ortho(UP, s).applyAxisAngle(s, 0.3 * k);
        l = new V3().crossVectors(s, u).normalize();
        O.add(new V3(0, -0.05 * k * w, 0)).addScaledVector(F, -0.03 * k * w);
      }
      let gA = u.clone().multiplyScalar(Math.cos(0.26)).addScaledVector(s, Math.sin(0.26)),
        Yr = l.clone().negate(),
        Xr = new V3().crossVectors(Yr, gA).normalize(),
        Zr = new V3().crossVectors(Xr, Yr),
        Wr = O.clone().addScaledVector(Xr, -0.075).addScaledVector(Yr, -0.035);
      solveTwoBone(
        B.rup,
        B.rfore,
        B.rhand,
        Wr,
        Sr.clone()
          .addScaledVector(Rp, 0.45)
          .add(new V3(0, -0.35 - 0.2 * (1 - w), 0))
          .addScaledVector(Fp, -0.1),
        1,
      );
      handFrame(B.rhand, Xr, Yr, Zr);
      let Wa = B.rhand.getWorldPosition(new V3());
      O = Wa.addScaledVector(Xr, 0.075).addScaledVector(Yr, 0.035);
      let pump = 0;
      if (p.hwPump > 0) {
        p.hwPump += dt;
        let t = p.hwPump / 0.42;
        if (t > 1) {
          p.hwPump = 0;
        } else {
          pump = Math.sin(Math.PI * clamp((t - 0.35) / 0.65, 0, 1));
        }
      }
      if (d.shell && p.hwRl > 0) {
        pump = Math.max(pump, 0.15);
      }
      let fgx = gr.fg[0] - pump * 0.085,
        FG = O.clone().addScaledVector(s, fgx).addScaledVector(u, gr.fg[1]),
        Yl = u.clone().multiplyScalar(0.9).addScaledVector(l, 0.35).normalize(),
        Xl = ortho(l.clone().multiplyScalar(0.75).addScaledVector(s, 0.65), Yl),
        Zl = new V3().crossVectors(Xl, Yl),
        Wl = FG.clone().addScaledVector(Xl, -0.07).addScaledVector(Yl, -0.03);
      let mg = null;
      if (rl >= 0) {
        let P1 = O.clone().addScaledVector(s, MAGS[id][0]).addScaledVector(u, MAGS[id][1] + 0.017);
        FG = fetchMag(rl, FG, P1, u, B, F, Rt);
        Wl = FG.clone().addScaledVector(Xl, -0.07).addScaledVector(Yl, -0.03);
        if (rl > 0.17 && rl < 0.72) {
          mg = O.clone().add(FG).sub(P1);
        }
      }
      if (d.shell && p.hwRl > 0) {
        let k = Math.sin(Math.PI * clamp(1 - p.hwRl / p.hwRlT, 0, 1));
        Wl = O.clone()
          .addScaledVector(s, 0.12)
          .addScaledVector(u, -0.06)
          .addScaledVector(l, -0.03 * k)
          .add(new V3(0, -0.05 * k, 0));
      }
      let Sl = B.lup.getWorldPosition(new V3());
      solveTwoBone(
        B.lup,
        B.lfore,
        B.lhand,
        Wl,
        Sl.clone()
          .add(new V3(0, -0.6, 0))
          .addScaledVector(Rp, -0.15)
          .addScaledVector(Fp, 0.15),
        lh,
      );
      handFrame(B.lhand, Xl, Yl, Zl, lh);
      let m = meshFor(id);
      setMesh(m, O, s, u, l);
      if (dr >= 0 && dr < 0.42) {
        m.visible = false; // still on his back
        oldInHand(p, B);
        return;
      }
      {
        let G2 = geoFor(mg ? id + '-bare' : id);
        if (m.geometry !== G2) {
          m.geometry = G2;
        }
        if (mg && !(rl > 0.37 && rl < 0.46)) {
          setMesh(meshFor(id + '-mag'), mg, s, u, l);
        }
      }
      p.hwGun = true;
      if (meshes.pump && id === 'shotgun') {
        let PO = O.clone()
          .addScaledVector(s, 0.255 - pump * 0.085)
          .addScaledVector(u, 0.03);
        setMesh(meshes.pump, PO, s, u, l);
      }
      S.lastS = s;
      S.lastO = O;
      return;
    }
    if (d.kind === 'melee' && id !== 'fists') {
      let away = drawShort(p, dt, id, B, F, Rt),
        m = meshFor(id),
        sw = c.hit && c.hit.K.blade ? smooth(0, 0.2, c.hit.t / c.hit.K.dur) * smooth(0, 0.2, 1 - c.hit.t / c.hit.K.dur) : 0;
      let hq = B.rhand.getWorldQuaternion(new QT()),
        X = new V3(1, 0, 0).applyQuaternion(hq),
        Y = new V3(0, 1, 0).applyQuaternion(hq),
        Zz = new V3(0, 0, 1).applyQuaternion(hq),
        hp = B.rhand.getWorldPosition(new V3()),
        G0 = hp.addScaledVector(X, 0.075).addScaledVector(Y, 0.035),
        b = (id === 'bat' ? Zz.clone().multiplyScalar(0.8).addScaledVector(X, 0.6) : Zz.clone().multiplyScalar(0.55).addScaledVector(X, 0.83)).lerp(Zz, sw).normalize(), // (carried loosely, held firmly in a blow)
        uu = id === 'machete' ? ortho(Y.clone().negate(), b) : ortho(Y, b);
      if (id === 'machete') {
        uu = ortho(new V3().crossVectors(b, Y).normalize().negate(), b);
      }
      if (!away) setMesh(m, G0, b, uu);
      return;
    }
    if (d.kind === 'throw') {
      let away = drawShort(p, dt, id, B, F, Rt),
        th = p.hwTh,
        m = meshFor('grenade'),
        Sr = B.rup.getWorldPosition(new V3());
      if (p.aiming && c.aimW > 0.02 && !(th && th.t < 0.3)) {
        /* ready to throw: the arm drawn back, the other hand shows the way */
        let w = ss(clamp(c.aimW, 0, 1)),
          Sl = B.lup.getWorldPosition(new V3());
        rotWorld(B.spine1, UP, -0.3 * w);
        solveTwoBone(B.rup, B.rfore, B.rhand, local(chest, F, Rt, [0.34, 0.2, -0.2]), Sr.clone().addScaledVector(Rt, 0.5).add(new V3(0, -0.25, 0)).addScaledVector(F, -0.15), w);
        solveTwoBone(B.lup, B.lfore, B.lhand, local(chest, F, Rt, [-0.2, 0.02, 0.56]), Sl.clone().addScaledVector(Rt, -0.4).add(new V3(0, -0.4, 0)), w);
        Sr = B.rup.getWorldPosition(new V3());
      }
      if (th) {
        th.t += dt / 0.8;
        let t = th.t,
          wgt = clamp(Math.min(t / 0.1, (1 - t) / 0.2), 0, 1),
          hr = local(chest, F, Rt, keyAt(THR_R, t)[0]),
          hl = local(chest, F, Rt, keyAt(THR_L, t)[0]);
        solveTwoBone(
          B.rup,
          B.rfore,
          B.rhand,
          hr,
          Sr.clone()
            .addScaledVector(Rt, 0.5)
            .add(new V3(0, -0.2, 0))
            .addScaledVector(F, -0.2),
          wgt,
        );
        let Sl = B.lup.getWorldPosition(new V3());
        solveTwoBone(
          B.lup,
          B.lfore,
          B.lhand,
          hl,
          Sl.clone()
            .addScaledVector(Rt, -0.4)
            .add(new V3(0, -0.4, 0)),
          wgt,
        );
        rotWorld(B.spine1, UP, (t < 0.45 ? -1 : 1) * Math.sin(Math.PI * clamp(t * 1.4, 0, 1)) * 0.3 * wgt);
        if (!th.out && t >= 0.5) {
          th.out = true;
          spawnNade(p);
          snd('whoosh', p.renderPos, 0.8);
        }
        if (t >= 1) {
          p.hwTh = null;
          if (p.hwA.grenade.clip <= 0) {
            p.hwOwn.has('grenade');
            equip(p, 'fists');
          }
        }
      }
      let hq = B.rhand.getWorldQuaternion(new QT()),
        X = new V3(1, 0, 0).applyQuaternion(hq),
        Y = new V3(0, 1, 0).applyQuaternion(hq),
        G0 = B.rhand.getWorldPosition(new V3()).addScaledVector(X, 0.07).addScaledVector(Y, 0.045);
      if ((!th || !th.out) && p.hwA.grenade.clip > 0 && !away) {
        setMesh(m, G0, X, ortho(Y, X));
      } else {
        m.visible = false;
      }
    }
  }
  /* ---------------- HUD ---------------- */
  function hud(H, r, n) {
    initPlayer(n);
    let id = n.weapon,
      d = W[id] || W.fists,
      a = n.ammo,
      k = id + '|' + (d.kind === 'gun' ? a.clip + '/' + a.reserve + (n.hwRl > 0 ? 'r' : ``) : id === 'grenade' ? a.clip : ``);
    if (k === H.hwKey) {
      return;
    }
    H.hwKey = k;
    r.icon.innerHTML = icon(id);
    r.ammo.innerHTML =
      `<small class="hww-n">${d.name}</small>` +
      (d.kind === 'gun' ? (n.hwRl > 0 ? 'RELOADING' : `${a.clip} <span class="hww-r">/ ${a.reserve}</span>`) : id === 'grenade' ? `× ${a.clip}` : ``);
  }
  function xh(p) {
    let d = W[p.weapon];
    return !!d && d.kind !== 'melee' && !(S.zoom > 0.6);
  }
  function aimable(p) {
    let d = W[p.weapon];
    return !!d && d.kind !== 'melee' && !S.shop && !S.wheel && !(p.hwTh && p.hwTh.out);
  }
  /* runs right after the stock HUD update: weapon label/ammo, and the stock crosshair for non-pistol guns */
  function hudAfter(H) {
    let n = g.player,
      r = H.el;
    if (!r || !n || !n.hwA || g.state !== 'play') {
      return;
    }
    if (H.lastWeapon !== S.hudSeen) {
      S.hudSeen = H.lastWeapon;
      H.hwKey = null;
    }
    hud(H, r, n);
    if (S.legacyXh && r.xh && r.dot) {
      let d = W[n.weapon],
        other = d && n.weapon !== 'pistol' && d.kind !== 'melee';
      if (S.zoom > 0.6) {
        r.xh.style.opacity = 0;
        r.dot.style.opacity = 0;
      } else if (other && n.state === 'foot') {
        let u = n.aiming || n.fireHold > 0;
        r.xh.style.opacity = +!!u;
        r.dot.style.opacity = u ? 0 : 0.8;
      } else if (d && d.kind === 'melee' && n.state === 'foot') {
        r.xh.style.opacity = 0;
        r.dot.style.opacity = 0;
      }
    }
  }
  /* ---------------- world: pickup spots and the gun counter ---------------- */
  const SPOTS = [
    ['bat', 91, 221, 'park'],
    ['machete', -214, 98, 'parking'],
    ['smg', -248, -232, 'plaza'],
    ['shotgun', 90, -20, 'gas'],
    ['rifle', -96, -406, 'plaza'],
    ['sniper', -377, 554, 'park'],
    ['grenade', 91, 340, 'park'],
  ];
  function clearSpot(x, zz) {
    let P = g.physics,
      M = GROUPS.STATIC | GROUPS.PROP | GROUPS.CAR;
    for (let r = 0; r < 40; r += 2) {
      for (let a = 0; a < (r ? 12 : 1); a++) {
        let px = x + Math.cos((a / 12) * 6.283) * r,
          pz = zz + Math.sin((a / 12) * 6.283) * r,
          h = P.ray(px, 8, pz, 0, -1, 0, 10, M);
        if (!h || h.ny < 0.9) {
          continue;
        }
        let y = 8 - h.toi;
        if (y < -0.3 || y > 0.7) {
          continue;
        }
        let ok = true;
        for (let k = 0; k < 8 && ok; k++) {
          let c = Math.cos((k / 8) * 6.283),
            s = Math.sin((k / 8) * 6.283);
          for (let hy of [0.4, 1.4]) {
            if (P.ray(px, y + hy, pz, c, 0, s, 1.4, M)) {
              ok = false;
              break;
            }
          }
          let d = P.ray(px + c * 1.2, y + 2.5, pz + s * 1.2, 0, -1, 0, 3.5, M);
          if (!d || Math.abs(y + 2.5 - d.toi - y) > 0.25) {
            ok = false;
          }
        }
        if (ok && !P.ray(px, y + 0.2, pz, 0, 1, 0, 6, M)) {
          return new V3(px, y, pz);
        }
      }
    }
    return null;
  }
  let beamGeo = null,
    beamMat = null,
    ringGeo = null,
    ringMat = null;
  function buildSpots() {
    let lv = lean();
    beamGeo = new CYL(0.32, 0.32, 1, 12, 1, true);
    beamGeo.translate(0, 0.5, 0);
    beamMat = new BASM({
      color: 0xffa23a,
      transparent: true,
      opacity: 0.16,
      depthWrite: false,
      blending: 2,
      fog: false,
    });
    ringGeo = new CIRC(0.95, 24);
    ringGeo.rotateX(-Math.PI / 2);
    ringMat = new BASM({
      color: 0xffb24a,
      transparent: true,
      opacity: 0.45,
      depthWrite: false,
      blending: 2,
    });
    for (let [id, x, zz] of SPOTS) {
      let p = clearSpot(x, zz);
      if (!p) {
        continue;
      }
      let disp = new MESH(geoFor(id), material());
      disp.scale.setScalar(id === 'grenade' ? 2.4 : 1.6);
      disp.position.set(p.x, p.y + 1.05, p.z);
      disp.castShadow = false;
      let beam = new MESH(beamGeo, beamMat);
      beam.scale.set(1, lv ? 10 : 16, 1);
      beam.position.copy(p);
      beam.renderOrder = 8;
      let ring = new MESH(ringGeo, ringMat);
      ring.position.set(p.x, p.y + 0.04, p.z);
      ring.renderOrder = 8;
      for (let o of [disp, beam, ring]) {
        o.visible = false;
        g.engine.scene.add(o);
      }
      spots.push({
        id,
        p,
        disp,
        beam,
        ring,
        cd: 0,
      });
    }
    let cp = clearSpot(401, 92);
    if (cp) {
      counter = buildCounter(cp);
    }
  }
  function buildCounter(p) {
    let k = new GK();
    k.box(-1.3, 1.3, 0, 1.05, -0.35, 0.35, 0x6b4a2e, 0.01);
    k.box(-1.36, 1.36, 1.05, 1.1, -0.42, 0.42, 0xd9d2c3, 0.008);
    k.box(-1.25, -1.15, 0, 2.6, 0.9, 1, 0x2b2e33, 0.01);
    k.box(1.15, 1.25, 0, 2.6, 0.9, 1, 0x2b2e33, 0.01);
    k.box(-1.5, 1.5, 2.6, 2.7, -0.55, 1.15, 0xb33a2a, 0.02);
    k.box(-1.25, 1.25, 1.1, 2.6, 1, 1.06, 0x3a3f46, 0.005);
    for (let i = 0; i < 4; i++) {
      k.box(-1.0 + i * 0.55, -0.62 + i * 0.55, 1.6, 1.68, 0.86, 0.98, 0x50555c, 0.005);
    }
    let geo = k.build(),
      m = new MESH(geo, material());
    m.position.copy(p);
    m.rotation.y = -Math.PI / 2;
    m.castShadow = !lean();
    m.receiveShadow = true;
    g.engine.scene.add(m);
    let racks = [];
    ['rifle', 'shotgun', 'smg'].forEach((id, i) => {
      let r = new MESH(geoFor(id), material());
      r.position.set(-0.75 + i * 0.75, 1.95 - i * 0.0, 0.93);
      r.rotation.z = 0.0;
      r.scale.setScalar(1);
      m.add(r);
      racks.push(r);
    });
    let cv = document.createElement('canvas');
    cv.width = 256;
    cv.height = 48;
    let x = cv.getContext('2d');
    x.fillStyle = '#b33a2a';
    x.fillRect(0, 0, 256, 48);
    x.fillStyle = '#fff';
    x.font = '800 30px Inter,Arial,sans-serif';
    x.textAlign = 'center';
    x.textBaseline = 'middle';
    x.fillText('SOLANA SURPLUS', 128, 26);
    let tx = new CTEX(cv);
    tx.colorSpace = THREE.SRGBColorSpace;
    let sg = new MESH(
      new CYL(1, 1, 1, 4, 1),
      new BASM({
        map: tx,
      }),
    );
    sg.geometry.dispose();
    sg.geometry = new THREE.PlaneGeometry(2.9, 0.54);
    sg.position.set(0, 2.65, -0.56);
    sg.rotation.y = Math.PI;
    m.add(sg);
    try {
      let ph = g.physics,
        R = ph.R,
        body = ph.world.createRigidBody(
          R.RigidBodyDesc.fixed()
            .setTranslation(p.x, p.y + 0.55, p.z)
            .setRotation({
              x: 0,
              y: Math.sin(-Math.PI / 4),
              z: 0,
              w: Math.cos(-Math.PI / 4),
            }),
        );
      ph.world.createCollider(R.ColliderDesc.cuboid(1.3, 0.55, 0.35).setCollisionGroups(membership(GROUPS.STATIC, 65535)), body);
    } catch (e) {}
    let face = new V3(-1, 0, 0);
    return {
      p,
      m,
      stand: p.clone().addScaledVector(face, -1.3),
      face,
    };
  }
  function tickWorld(dt) {
    let p = g.player;
    if (!p || !p.hwA) {
      return;
    }
    if (!S.built && (S.bf = (S.bf || 0) + 1) > 2) {
      S.built = 1;
      try {
        buildSpots();
      } catch (e) {
        console.error(e);
      }
    }
    let pos = p.renderPos,
      t = performance.now() / 1e3;
    for (let s of spots) {
      let d2 = (s.p.x - pos.x) ** 2 + (s.p.z - pos.z) ** 2,
        near = d2 < 220 * 220,
        show = near && s.cd <= 0;
      s.disp.visible = show && d2 < 90 * 90;
      s.beam.visible = show;
      s.ring.visible = show && d2 < 60 * 60;
      if (s.cd > 0) {
        s.cd -= dt;
      }
      if (show) {
        s.disp.rotation.y = t * 1.4;
        s.disp.position.y = s.p.y + 1.05 + Math.sin(t * 2) * 0.08;
        if (d2 < 1.6 * 1.6 && p.state === 'foot' && Math.abs(pos.y - s.p.y) < 1.5) {
          let first = !p.hwOwn.has(s.id),
            d = W[s.id];
          give(
            p,
            s.id,
            first ? d.res0 : d.pack,
            first ? `Picked up the <b>${d.name}</b>.${useIt(d)}` : `+${d.pack} ${d.name} ammo`,
          );
          s.cd = first ? 150 : 150;
          if (g.persist) {
            g.persist();
          }
        }
      }
    }
    if (counter) {
      let d2 = (counter.p.x - pos.x) ** 2 + (counter.p.z - pos.z) ** 2,
        near = d2 < 3.2 * 3.2 && p.state === 'foot';
      if (near !== S.nearShop) {
        S.nearShop = near;
        shopPrompt(near);
      }
      if (!near && S.shop) {
        closeShop();
      }
    }
  }
  /* shop */
  function shopItems(p) {
    return ORDER.filter(id => id !== 'fists')
      .map(id => {
        let d = W[id],
          own = p.hwOwn.has(id),
          gun = d.kind !== 'melee';
        return {
          id,
          d,
          own,
          label: own ? (gun ? `${d.short} ammo +${d.pack}` : `${d.short} (owned)`) : d.name,
          price: own ? (gun ? d.ammoPrice : 0) : d.price,
          ok: own ? gun : true,
          full: own && gun && (id === 'grenade' ? p.hwA[id].clip : p.hwA[id].reserve) >= d.max,
        };
      })
      .map(it => (it.full && (it.label = `${it.d.short} ammo FULL`), it));
  }
  function shopPrompt(on) {
    let el = S.promptEl;
    if (!el) {
      el = S.promptEl = document.createElement('div');
      el.className = 'hww-prompt';
      el.addEventListener('pointerdown', e => {
        e.preventDefault();
        e.stopPropagation();
        if (S.shop) {
          closeShop();
        } else {
          openShop();
        }
      });
      document.body.appendChild(el);
    }
    el.innerHTML = g.touch && g.touch.enabled ? 'Browse the guns' : '<b>E</b>Browse the guns';
    el.style.display = on ? 'block' : 'none';
  }
  function openShop() {
    let p = g.player;
    if (S.shop || !S.nearShop) {
      return;
    }
    S.shop = true;
    let el = S.shopEl;
    if (!el) {
      el = S.shopEl = document.createElement('div');
      el.className = 'hww-shop';
      document.body.appendChild(el);
      el.addEventListener('pointerdown', e => {
        e.preventDefault();
        e.stopPropagation();
        let t = e.target.closest('[data-id]');
        if (t) {
          buy(g.player, t.dataset.id);
        } else {
          if (e.target.closest('.hww-x')) {
            closeShop();
          }
        }
      });
    }
    drawShop(p);
    el.style.display = 'block';
  }
  function drawShop(p) {
    let el = S.shopEl;
    if (el) {
      el.innerHTML =
        '<h3>SOLANA SURPLUS</h3><div class="hww-list">' +
        shopItems(p)
          .map(
            it =>
              `<div class="hww-it${it.ok ? `` : ' off'}${p.money < it.price ? ' poor' : ``}" data-id="${it.id}"><em>${it.d.slot}</em><i>${icon(it.id)}</i><span>${it.label}</span><b>${it.ok ? '$' + it.price : '—'}</b></div>`,
          )
          .join(``) +
        `</div><p>${padLine() || (g.touch && g.touch.enabled ? 'Tap an item to buy' : 'Press 2 to 9 to buy, E or Esc to close')} · cash $${p.money.toLocaleString('en-US')}</p><div class="hww-x">CLOSE</div>`;
    }
  }
  function closeShop() {
    S.shop = false;
    if (S.shopEl) {
      S.shopEl.style.display = 'none';
    }
  }
  function buy(p, id) {
    let it = shopItems(p).find(i => i.id === id);
    if (!it || !it.ok) {
      return;
    }
    if (it.full) {
      g.hud.notify(`You can't carry any more ${it.d.name} ammo.`);
      return;
    }
    if (p.money < it.price) {
      g.hud.notify(`Not enough cash for the ${it.d.name}.`);
      g.audio.play('menu', {});
      return;
    }
    p.money -= it.price;
    give(
      p,
      id,
      it.own ? it.d.pack : it.d.res0,
      it.own ? `Bought ${it.d.pack} rounds for the ${it.d.name}.` : `Bought the <b>${it.d.name}</b>.${useIt(it.d)}`,
    );
    drawShop(p);
  }
  const useIt = d => (g.input.device === 'keys' ? ` Press <b>${d.slot}</b> to use it.` : g.input.device === 'touch' ? ' Tap <b>WEAPON</b> to change to it.' : '');
  function shopKeys(p, inp) {
    for (let k = 2; k <= 9; k++) {
      if (inp.hit(`` + k)) {
        buy(p, ORDER[k - 1]);
      }
    }
    if (inp.hit('escape')) {
      closeShop();
    }
    inp.mouse.leftPressed = false;
    inp.touch.pressed.delete('fire');
  }
  /* ---------------- police / civilians react to weapons ---------------- */
  function tickReact(dt) {
    let p = g.player,
      d = W[p.weapon];
    if (p.state !== 'foot' || !d || (d.kind === 'melee' && p.weapon === 'fists')) {
      S.brand = 0;
      S.aimCop = 0;
      return;
    }
    let P = g.police;
    if (P.wanted > 0) {
      S.brand = 0;
      S.aimCop = 0;
      return;
    }
    let pos = p.renderPos,
      heavy = (d.kind === 'gun' && d.two) || (d.kind === 'melee' && p.c.hit) || (p.aiming && d.kind !== 'melee'),
      seen = null;
    if (heavy) {
      for (let c of P.cops) {
        if (!c.alive || c.state === 'down') {
          continue;
        }
        let dd = c.pos.distanceTo(pos);
        if (dd > (p.aiming ? 30 : 16)) {
          continue;
        }
        let e = c.pos.clone().add(new V3(0, 1.6, 0)),
          t = pos
            .clone()
            .add(new V3(0, 1.3, 0))
            .sub(e),
          l = t.length(),
          h = g.physics.ray(e.x, e.y, e.z, t.x / l, t.y / l, t.z / l, l, GROUPS.STATIC);
        if (!h) {
          seen = c;
          break;
        }
      }
    }
    S.brand = seen ? S.brand + dt * (p.aiming ? 1.6 : 1) : Math.max(0, S.brand - dt * 0.5);
    if (S.brand > 2.2) {
      S.brand = 0;
      g.hud.notify(`A cop saw your ${d.name}.`);
      P.crime('brandish', seen.pos);
    }
    if (p.aiming && d.kind === 'gun') {
      let cam = g.cam,
        o = cam.cam.position,
        dir = cam.cam.getWorldDirection(new V3()),
        h = g.weapons.rayPeds(o, dir, 80, null);
      if (h && h.ped.alive) {
        if (h.ped.role === 'cop') {
          S.aimCop += dt;
          if (S.aimCop > 0.9) {
            S.aimCop = 0;
            P.crime('aimcop', h.ped.pos);
          }
        } else {
          if ((S.aimCivT -= dt) <= 0) {
            S.aimCivT = 1.2;
            if (h.ped.flee && !(HWX.notice && h.ped.role === 'civ' && !h.ped.brain)) {
              // (passers-by decide for themselves: hands up, on their knees, or run. features/notice.js)
              h.ped.flee(pos);
            }
            if (h.ped.role === 'civ' && !h.ped.hwSide) {
              P.crime('threat', h.ped.pos, h.ped);
            }
          }
        }
      }
    }
  }
  /* ---------------- touch reload button + CSS ---------------- */
  function ensureCSS() {
    if (css) {
      return;
    }
    css = document.createElement('style');
    css.textContent = `
.hud-wpn .ammo small.hww-n{display:block;font:800 10px Inter,sans-serif;letter-spacing:.12em;opacity:.8;margin-bottom:1px}.hud-wpn .ammo{text-align:right;line-height:1.1}.hud-wpn .hww-r{opacity:.65;font-weight:700}
.hww-wheel{position:fixed;left:50%;top:50%;width:min(440px,80vmin);height:min(440px,80vmin);transform:translate(-50%,-50%);z-index:25;display:none;pointer-events:none;font-family:Inter,sans-serif;color:#fff}
.hww-ring{position:absolute;inset:0;border-radius:50%;background:radial-gradient(circle,rgba(0,0,0,.25) 0 26%,rgba(0,0,0,.62) 27% 64%,rgba(0,0,0,0) 65%)}
.hww-sl{position:absolute;width:88px;margin:-34px 0 0 -44px;text-align:center;opacity:.32;transition:transform .08s}.hww-sl i svg{width:56px;height:34px;display:block;margin:0 auto}.hww-sl b{display:block;font:800 10px Inter,sans-serif;letter-spacing:.08em}.hww-sl small{display:block;font:700 10px Inter,sans-serif;opacity:.8}.hww-sl em{position:absolute;left:6px;top:-2px;font:800 10px Inter,sans-serif;opacity:.7;font-style:normal}
.hww-sl.own{opacity:.85}.hww-sl.on{opacity:1;transform:scale(1.18)}.hww-sl.on i svg{filter:drop-shadow(0 0 6px #ffd84a)}.hww-sl.on b{color:#ffd84a}
.hww-name{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);font:400 22px Anton,Impact,sans-serif;letter-spacing:.04em;text-shadow:0 2px 4px #000;white-space:nowrap}
.hww-pick{position:fixed;right:max(14px,env(safe-area-inset-right));bottom:calc(max(16px,env(safe-area-inset-bottom)) + 150px);display:none;flex-wrap:wrap;justify-content:flex-end;gap:6px;max-width:min(330px,70vw);z-index:12;pointer-events:auto}
.hww-pt{width:74px;height:52px;border-radius:10px;border:2px solid rgba(255,255,255,.45);background:rgba(0,0,0,.55);color:#fff;text-align:center;font:800 9px Inter,sans-serif;letter-spacing:.05em;touch-action:none}.hww-pt.on{border-color:#ffd84a}.hww-pt i svg{width:46px;height:28px;display:block;margin:3px auto 1px;pointer-events:none}.hww-pt b{pointer-events:none}
.hww-rl{position:absolute;right:calc(max(14px,env(safe-area-inset-right)) + 232px);bottom:calc(max(16px,env(safe-area-inset-bottom)) + 8px);width:50px!important;height:50px!important;font-size:9px!important;display:none;pointer-events:auto}
.hww-scope{position:fixed;inset:0;z-index:9;pointer-events:none;opacity:0;background:radial-gradient(circle at 50% 50%,rgba(0,0,0,0) 0 calc(min(42vw,42vh) - 2px),#050505 calc(min(42vw,42vh) + 1px))}
.hww-scope:before,.hww-scope:after{content:"";position:absolute;left:50%;top:50%;background:rgba(0,0,0,.85)}.hww-scope:before{width:min(84vw,84vh);height:2px;transform:translate(-50%,-50%)}.hww-scope:after{height:min(84vw,84vh);width:2px;transform:translate(-50%,-50%)}
.hww-scope i{position:absolute;left:50%;top:50%;width:6px;height:6px;margin:-3px;border-radius:50%;background:#d22}
.hww-prompt{position:fixed;left:50%;bottom:calc(max(22px,env(safe-area-inset-bottom)) + 120px);transform:translateX(-50%);background:rgba(0,0,0,.72);border-left:3px solid #ffd84a;padding:9px 14px;font:600 14px Inter,sans-serif;color:#fff;z-index:11;display:none;pointer-events:auto;border-radius:3px}.hww-prompt b{color:#ffd84a}
.touch .hww-prompt{bottom:auto;top:calc(max(8px,env(safe-area-inset-top)) + 96px);font-size:13px;padding:12px 20px;border:2px solid rgba(255,255,255,.45);border-radius:24px}
.hww-shop{position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);width:min(440px,92vw);max-height:86vh;overflow:auto;background:rgba(12,14,18,.92);border-top:4px solid #b33a2a;border-radius:6px;padding:14px 16px 12px;z-index:26;display:none;pointer-events:auto;color:#fff;font:600 13px Inter,sans-serif;box-shadow:0 10px 40px #000}
.hww-shop h3{margin:0 0 8px;font:400 26px Anton,Impact,sans-serif;letter-spacing:.05em}.hww-it{display:grid;grid-template-columns:18px 54px 1fr auto;align-items:center;gap:8px;padding:6px 6px;border-bottom:1px solid rgba(255,255,255,.08);cursor:pointer}.hww-it em{font-style:normal;opacity:.6}.hww-it i svg{width:50px;height:30px;display:block}.hww-it b{color:#7fdc8a}.hww-it.off{opacity:.35}.hww-it.poor b{color:#e06a5a}.hww-shop p{opacity:.75;font-size:12px;margin:8px 0 6px}.hww-x{display:inline-block;padding:8px 14px;background:rgba(255,255,255,.12);border-radius:4px;font-weight:800;letter-spacing:.08em;cursor:pointer}
`;
    document.head.appendChild(css);
  }
  function touchUI() {
    let T = g.touch;
    if (!T || !T.enabled || S.rlEl) {
      return;
    }
    let b = (S.rlEl = document.createElement('div'));
    b.className = 'tc-b hww-rl';
    b.textContent = 'RELOAD';
    b.addEventListener('pointerdown', e => {
      e.preventDefault();
      e.stopPropagation();
      g.input.touch.pressed.add('reload');
      b.classList.add('on');
    });
    let up = () => b.classList.remove('on');
    b.addEventListener('pointerup', up);
    b.addEventListener('pointercancel', up);
    (T.root || document.body).appendChild(b);
  }
  /* ---------------- scope (marksman rifle) ---------------- */
  function tickScope(dt) {
    let p = g.player,
      cam = g.cam,
      want = p.state === 'foot' && p.weapon === 'sniper' && p.aiming && p.c.aimW > 0.75 && !(p.hwRl > 0);
    S.zoom = damp(S.zoom, +want, want ? 10 : 16, dt);
    let el = S.scopeEl;
    if (!el && S.zoom > 0.01) {
      el = S.scopeEl = document.createElement('div');
      el.className = 'hww-scope';
      el.innerHTML = '<i></i>';
      document.body.appendChild(el);
    }
    if (el) {
      el.style.opacity = S.zoom > 0.7 ? Math.min(1, (S.zoom - 0.7) / 0.2) : 0;
    }
    HWX.weapon.scoped = S.zoom > 0.7;
    if (S.zoom > 0.005) {
      let f = cam.fov + (13 - cam.fov) * S.zoom;
      cam.cam.fov = f;
      cam.cam.updateProjectionMatrix();
      cam.cam.updateMatrixWorld();
      let r = p.c.root,
        hide = S.zoom >= 0.85;
      if (hide && r.visible) {
        r.visible = false;
        S.hidRoot = r;
      } else {
        if (!hide && S.hidRoot) {
          S.hidRoot.visible = true;
          S.hidRoot = null;
        }
      }
      if (meshes.sniper) {
        meshes.sniper.visible = meshes.sniper.visible && !hide;
      }
    } else {
      if (S.hidRoot) {
        S.hidRoot.visible = true;
        S.hidRoot = null;
      }
    }
  }
  /* ---------------- save ---------------- */
  function saveData() {
    let p = g.player;
    if (!p || !p.hwA) {
      return null;
    }
    let a = {};
    for (let id in p.hwA) {
      a[id] = [p.hwA[id].clip, p.hwA[id].reserve];
    }
    return {
      own: [...p.hwOwn],
      a,
      cur: p.weapon,
    };
  }
  function loadData(p, s) {
    if (!s || !Array.isArray(s.own)) {
      return;
    }
    initPlayer(p);
    for (let id of s.own) {
      if (W[id]) {
        p.hwOwn.add(id);
      }
    }
    for (let id in s.a || {}) {
      if (p.hwA[id] && Array.isArray(s.a[id])) {
        p.hwA[id].clip = clamp(+s.a[id][0] || 0, 0, id === 'grenade' ? W[id].max : W[id].clip); // grenades have no magazine: clip is how many there are
        p.hwA[id].reserve = clamp(+s.a[id][1] || 0, 0, W[id].max);
      }
    }
    if (s.cur && p.hwOwn.has(s.cur)) {
      equip(p, s.cur, true);
    }
  }
  /* ---------------- HWX contract ---------------- */
  HWX.weapon = {
    id: 'fists',
    name: 'Fists',
    kind: 'melee',
    scoped: false,
    spread() {
      let p = g && g.player;
      return p && p.hwA ? spreadNow(p) : 0;
    },
    aimPoint() {
      let p = g && g.player;
      if (!p || !p.hwA || p.state !== 'foot') {
        return null;
      }
      let d = W[p.weapon];
      if (!d || d.kind === 'melee') {
        return null;
      }
      let f = g.cam.frame;
      if (S.aimF === f) {
        return S.aimOk ? S.aimPt : null;
      }
      S.aimF = f;
      try {
        if (d.kind === 'throw') {
          predictLanding(p, S.aimPt);
          S.aimOk = true;
        } else {
          let t = g.cam.aimPoint(p),
            o = muzzle(p, p.weapon),
            dir = t.clone().sub(o),
            l = dir.length();
          if (l < 0.01) {
            S.aimPt.copy(t);
          } else {
            dir.divideScalar(l);
            let h = g.physics.ray(o.x, o.y, o.z, dir.x, dir.y, dir.z, l, GROUPS.STATIC | GROUPS.CAR | GROUPS.PROP);
            S.aimPt.copy(h && h.toi < l - 0.3 ? o.addScaledVector(dir, h.toi) : t);
          }
          S.aimOk = true;
        }
      } catch (e) {
        S.aimOk = false;
      }
      return S.aimOk ? S.aimPt : null;
    },
  };
  /* ---------------- hooks ---------------- */
  HWX.boot.push(G => {
    g = G;
    let p = G.player;
    initPlayer(p);
    ensureCSS();
    try {
      let U0 = G.hud.update;
      S.legacyXh = /weapon===`pistol`&&\(n\.aiming/.test(U0.toString());
      G.hud.update = function (e) {
        U0.call(this, e);
        try {
          hudAfter(this);
        } catch (x) {
          if (!S.hErr) {
            S.hErr = 1;
            console.error(x);
          }
        }
      };
    } catch (e) {}
    let start = saveData();
    registerSave('wpn', {
      save: saveData,
      reset: () => {
        p.hwOwn = new Set(start.own);
        for (let id in start.a) {
          [p.hwA[id].clip, p.hwA[id].reserve] = start.a[id];
        }
        equip(p, 'fists', true);
      },
      load: d => loadData(p, d),
    });
    syncHWX(p);
    let PZ = G.pause.bind(G);
    G.pause = function (e) {
      if (e && S.shop && G.input.hit('escape')) {
        closeShop();
        return;
      }
      return PZ(e);
    };
    let B0 = G.hud.blips.bind(G.hud);
    G.hud.blips = function () {
      let t = B0();
      for (let s of spots) {
        if (s.cd <= 0) {
          t.push({
            x: s.p.x,
            z: s.p.z,
            kind: 'hwgun',
            own: G.player.hwOwn.has(s.id),
          });
        }
      }
      if (counter) {
        t.push({
          x: counter.p.x,
          z: counter.p.z,
          kind: 'hwshop',
        });
      }
      return t;
    };
    let BL = G.hud.blip.bind(G.hud);
    G.hud.blip = function (e, x, y, r, i = 1) {
      if (r.kind !== 'hwgun' && r.kind !== 'hwshop') {
        return BL(e, x, y, r, i);
      }
      e.save();
      e.translate(x, y);
      let s = 5.5 * i;
      e.fillStyle = r.kind === 'hwshop' ? '#b33a2a' : r.own ? 'rgba(255,162,58,.55)' : '#ffa23a';
      e.strokeStyle = '#140a00';
      e.lineWidth = 2;
      e.beginPath();
      e.roundRect(-s, -s, 2 * s, 2 * s, 2);
      e.fill();
      e.stroke();
      e.fillStyle = '#140a00';
      e.font = `800 ${Math.round(8 * i)}px Inter`;
      e.textAlign = 'center';
      e.textBaseline = 'middle';
      e.fillText(r.kind === 'hwshop' ? '$' : '+', 0, 0.5);
      e.restore();
    };
  });
  HWX.pPost.push((p, dt) => {
    try {
      pose(p, dt);
    } catch (e) {
      if (!S.pErr) {
        S.pErr = 1;
        console.error(e);
      }
    }
  });
  HWX.tick.push((G, dt) => {
    let p = G.player;
    if (!p || !p.hwA) {
      return;
    }
    tickReload(p, dt);
    if (p.hwWh > 0 && (p.hwWh -= dt) <= 0 && p.c.hit) snd('whoosh', p.renderPos, p.weapon === 'fists' ? 0.45 : 1); // the air, just before it lands
    p.hwSince = (p.hwSince || 0) + dt;
    if (p.hwSince > ((W[p.weapon] && W[p.weapon].rate) || 0.2) * 1.6) {
      p.hwBloom = Math.max(0, p.hwBloom - dt * ((W[p.weapon] && W[p.weapon].brec) || 6));
    }
    if (p.state !== 'foot') {
      if (S.wheel) {
        closeWheel(p, false);
      }
    }
    stepNades(dt);
    stepCasings(dt);
    tickWorld(dt);
    tickScope(dt);
    tickReact(dt);
    touchUI();
    if ((G.input.hit('b') || (S.nearShop && G.input.hit('e'))) && p.state === 'foot') {
      if (S.shop) {
        closeShop();
      } else {
        if (S.nearShop) {
          openShop();
        }
      }
    }
    if (S.pick && performance.now() - S.pick > 5e3) {
      closePick();
    }
    if (S.rlEl) {
      let d = W[p.weapon],
        show =
          G.touch.root &&
          G.touch.root.style.display !== 'none' &&
          p.state === 'foot' &&
          d &&
          d.kind === 'gun' &&
          p.ammo.clip < d.clip &&
          p.ammo.reserve > 0;
      S.rlEl.style.display = show ? 'flex' : 'none';
    }
    let d = W[p.weapon];
    if (d && d.kind === 'throw' && p.state === 'foot' && p.aiming) {
      if (!arcLine) {
        let gg = new BGEO();
        gg.setAttribute('position', new F32(new Float32Array(62 * 3), 3));
        arcLine = new LINE(
          gg,
          new LINEM({
            color: 0xffd84a,
            transparent: true,
            opacity: 0.75,
            depthWrite: false,
          }),
        );
        arcLine.frustumCulled = false;
        G.engine.scene.add(arcLine);
      }
      let pts = predictLanding(p, TMP[5]),
        pa = arcLine.geometry.attributes.position;
      for (let i = 0; i < 62; i++) {
        let q = pts[Math.min(i, pts.length - 1)];
        pa.setXYZ(i, q.x, q.y, q.z);
      }
      pa.needsUpdate = true;
      arcLine.geometry.setDrawRange(0, pts.length);
      arcLine.visible = true;
    } else {
      if (arcLine) {
        arcLine.visible = false;
      }
    }
  });
  HWX.cam.push((C, dt, p) => {
    if (S.zoom > 0.05 && C.hwPY != null) {
      let k = clamp(C.cam.fov / C.fov, 0.15, 1);
      C.yaw = C.hwPY + (C.yaw - C.hwPY) * k;
      C.pitch = C.hwPP + (C.pitch - C.hwPP) * k;
    }
    C.hwPY = C.yaw;
    C.hwPP = C.pitch;
    return false;
  });
  return {
    sel,
    attack,
    aimable,
    hud,
    xh,
    W,
    ORDER,
    give,
    model: (id) => [geoFor(id), material()], // for soldiers
    hideAll,
    equip,
    follow,
    meleeHit,
    S,
    meshFor,
    geoFor,
    icon,
    snd,
    pose,
    saveData,
    loadData,
    spots: () => spots,
    counter: () => counter,
    nades: () => nades,
  };
})();

HWX.arsenal = HWW;

export { HWW };
