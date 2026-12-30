import * as THREE from 'three';
import { HWX } from '../core/hooks.js';
import { hwPh } from '../core/vendor-hooks.js';
import { MAP } from '../world/citygen.js';
import { smooth, clamp, rng, damp, angWrap, angDamp } from '../core/utils.js';
import { beachHeight } from '../world/citymesh.js';
import { membership, GROUPS } from '../world/physics.js';
import { hullOf } from '../entities/carhull.js';
import { kitRace, kitYacht, kitRib, COATS } from './boatkits.js';
import { JETTIES, BERTHS, HARBOURS, DECK_Y } from '../world/harbours.js';
import { seat as seatPerson } from '../game/patrol.js';

// the bigger kinds: how they move (the same numbers as KD below)
const MORE = {
  race: { kit: kitRace, vmax: 43, acc: 9.2, revMax: 5, revAcc: 3, yawMax: 0.66, yawSpd: 3.1, pl0: 9, pl1: 17, hump: 0.1, vh: 9, vhw: 4, trim: 0.032, lat0: 1.8, lat1: 0.52, roll: 0.024, rollMax: 0.26, draft: 0.5, camD: 14.2, tgtH: 1.55, hp: 1300, jet: 0, hz: [30, 118], lift: 0.2, beam: 2.6 },
  yacht: { kit: kitYacht, vmax: 17.5, acc: 3.7, revMax: 4, revAcc: 1.7, yawMax: 0.42, yawSpd: 1.7, pl0: 8, pl1: 15, hump: 0.06, vh: 8, vhw: 3.5, trim: 0.02, lat0: 1.4, lat1: 0.9, roll: 0.02, rollMax: 0.12, draft: 0.95, camD: 22, tgtH: 3.4, hp: 3200, jet: 0, hz: [22, 80], lift: 0.12, beam: 4.5 },
  rib: { kit: kitRib, vmax: 32, acc: 8.4, revMax: 4.8, revAcc: 3, yawMax: 1.2, yawSpd: 5, pl0: 5, pl1: 10, hump: 0.1, vh: 5.5, vhw: 2.8, trim: 0.03, lat0: 2, lat1: 0.6, roll: 0.05, rollMax: 0.36, draft: 0.38, camD: 10, tgtH: 1.5, hp: 900, jet: 0, hz: [38, 140], lift: 0.13, beam: 2.55 },
};
// boats that are under way with somebody at the wheel: [kind, colour, share of full power, way round …]
const CRUISES = [
  ['run', 0, 0.42, [[668, -420], [700, -40], [676, 380], [800, 420], [860, 0], [800, -460]]], ['jet', 1, 0.6, [[640, -120], [672, 10], [648, 170], [720, 200], [748, 20], [710, -140]]], ['jet', 2, 0.55, [[650, 260], [700, 330], [652, 430], [730, 470], [770, 340]]],
  ['yacht', 0, 0.55, [[980, -760], [1040, 0], [980, 780], [1260, 800], [1300, 0], [1240, -780]]], ['race', 0, 0.5, [[-560, 985], [0, 950], [420, 1010], [380, 1150], [-100, 1120], [-600, 1140]]], ['skiff', 1, 0.45, [[-872, -330], [-876, -560], [-872, -790], [-908, -780], [-912, -560], [-906, -340]]],
  ['yacht', 1, 0.5, [[-1760, -520], [-1740, 60], [-1770, 620], [-1980, 640], [-2010, 40], [-1960, -540]]], ['run', 2, 0.45, [[-1560, -700], [-1000, -690], [-1010, -820], [-1580, -830]]],
];
// where the waters of Port Solana end. A line of yellow buoys marks it; behind it the sea gets rough and every boat turns back
export const SEA = { x0: -2250, x1: 1520, z0: -1480, z1: 1480 };

/*HWX:swim*/ (() => {
  const BOATKIT = (() => {
    const V3 = THREE.Vector3,
      BGeo = THREE.BufferGeometry,
      BAttr = THREE.BufferAttribute,
      BoxG = THREE.BoxGeometry,
      CylG = THREE.CylinderGeometry,
      SphG = THREE.SphereGeometry,
      TorG = THREE.TorusGeometry,
      M4 = THREE.Matrix4,
      QT = THREE.Quaternion,
      EU = THREE.Euler;
    const PI = Math.PI,
      cl = (v, a, b) => (v < a ? a : v > b ? b : v),
      sm = (a, b, x) => {
        x = cl((x - a) / (b - a), 0, 1);
        return x * x * (3 - 2 * x);
      },
      lerp = (a, b, t) => a + (b - a) * t;
    function Bld() {
      this.p = [];
      this.c = [];
      this.g = [];
      this.part = 0;
    }
    Bld.prototype.np = function () {
      return ++this.part;
    };
    Bld.prototype.tri = function (a, b, c, col, ref, away) {
      const ux = b[0] - a[0],
        uy = b[1] - a[1],
        uz = b[2] - a[2],
        vx = c[0] - a[0],
        vy = c[1] - a[1],
        vz = c[2] - a[2];
      const nx = uy * vz - uz * vy,
        ny = uz * vx - ux * vz,
        nz = ux * vy - uy * vx;
      if (nx * nx + ny * ny + nz * nz < 1e-14) {
        return;
      }
      if (ref) {
        let d = nx * ((a[0] + b[0] + c[0]) / 3 - ref[0]) + ny * ((a[1] + b[1] + c[1]) / 3 - ref[1]) + nz * ((a[2] + b[2] + c[2]) / 3 - ref[2]);
        if (away === false) {
          d = -d;
        }
        if (d < 0) {
          const t = b;
          b = c;
          c = t;
        }
      }
      this.p.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
      for (let k = 0; k < 3; k++) {
        this.c.push(col[0], col[1], col[2]);
      }
      this.g.push(this.part);
    };
    Bld.prototype.quad = function (a, b, c, d, col, ref, away) {
      this.tri(a, b, c, col, ref, away);
      this.tri(a, c, d, col, ref, away);
    };
    Bld.prototype.geo = function (g, m, col) {
      const P = g.attributes.position,
        I = g.index,
        v = new V3(),
        pts = [];
      for (let i = 0; i < P.count; i++) {
        v.fromBufferAttribute(P, i);
        if (m) {
          v.applyMatrix4(m);
        }
        pts.push([v.x, v.y, v.z]);
      }
      const n = I ? I.count : P.count;
      this.np();
      for (let t = 0; t < n; t += 3) {
        const a = I ? I.getX(t) : t,
          b = I ? I.getX(t + 1) : t + 1,
          c = I ? I.getX(t + 2) : t + 2;
        this.tri(pts[a], pts[b], pts[c], col);
      }
      g.dispose();
    };
    Bld.prototype.box = function (x, y, zz, w, h, d, col, ry, rx, rz) {
      const m = new M4().compose(new V3(x, y, zz), new QT().setFromEuler(new EU(rx || 0, ry || 0, rz || 0, 'YXZ')), new V3(1, 1, 1));
      this.geo(new BoxG(w, h, d), m, col);
    };
    Bld.prototype.tube = function (a, b, r, col, seg) {
      const A = new V3(a[0], a[1], a[2]),
        B = new V3(b[0], b[1], b[2]),
        d = B.clone().sub(A),
        len = d.length();
      if (len < 1e-4) {
        return;
      }
      const q = new QT().setFromUnitVectors(new V3(0, 1, 0), d.multiplyScalar(1 / len));
      const m = new M4().compose(A.clone().add(B).multiplyScalar(0.5), q, new V3(1, 1, 1));
      this.geo(new CylG(r, r, len, seg || 8, 1, true), m, col);
    };
    Bld.prototype.ball = function (x, y, zz, r, col, sx, sy, sz, ws, hs) {
      const m = new M4().compose(new V3(x, y, zz), new QT(), new V3(sx || 1, sy || 1, sz || 1));
      this.geo(new SphG(r, ws || 12, hs || 8), m, col);
    };
    Bld.prototype.cyl = function (x, y, zz, r0, r1, h, col, seg, rx, rz, open) {
      const m = new M4().compose(new V3(x, y, zz), new QT().setFromEuler(new EU(rx || 0, 0, rz || 0, 'XYZ')), new V3(1, 1, 1));
      this.geo(new CylG(r0, r1, h, seg || 10, 1, !!open), m, col);
    };
    Bld.prototype.loft = function (secs, col, caps) {
      this.np();
      const n = secs[0].p.length;
      for (let i = 0; i < secs.length - 1; i++) {
        const A = secs[i],
          B = secs[i + 1];
        for (let k = 0; k < n; k++) {
          const k2 = (k + 1) % n,
            a = [A.p[k][0], A.p[k][1], A.z],
            b = [A.p[k2][0], A.p[k2][1], A.z],
            c = [B.p[k2][0], B.p[k2][1], B.z],
            d = [B.p[k][0], B.p[k][1], B.z];
          const cx = A.c ? A.c[0] : 0,
            cy = A.c ? A.c[1] : 0;
          this.quad(a, b, c, d, A.col || col, [cx, cy, (A.z + B.z) / 2]);
        }
      }
      if (caps) {
        for (const S of [secs[0], secs[secs.length - 1]]) {
          this.np();
          let cx = 0,
            cy = 0;
          for (const p of S.p) {
            cx += p[0];
            cy += p[1];
          }
          cx /= n;
          cy /= n;
          const o = S === secs[0] ? 1 : -1;
          for (let k = 0; k < n; k++) {
            const k2 = (k + 1) % n;
            this.tri([cx, cy, S.z], [S.p[k][0], S.p[k][1], S.z], [S.p[k2][0], S.p[k2][1], S.z], S.col || col, [cx, cy, S.z + o]);
          }
        }
      }
    };
    Bld.prototype.prism = function (prof, x0, x1, col) {
      this.np();
      const n = prof.length;
      let cz = 0,
        cy = 0;
      for (const p of prof) {
        cz += p[0];
        cy += p[1];
      }
      cz /= n;
      cy /= n;
      const cx = (x0 + x1) / 2;
      for (let k = 0; k < n; k++) {
        const k2 = (k + 1) % n,
          a = prof[k],
          b = prof[k2];
        this.quad([x0, a[1], a[0]], [x1, a[1], a[0]], [x1, b[1], b[0]], [x0, b[1], b[0]], col, [cx, cy, cz]);
      }
      this.np();
      for (let k = 1; k < n - 1; k++) {
        this.tri([x0, prof[0][1], prof[0][0]], [x0, prof[k][1], prof[k][0]], [x0, prof[k + 1][1], prof[k + 1][0]], col, [cx, cy, cz]);
        this.tri([x1, prof[0][1], prof[0][0]], [x1, prof[k][1], prof[k][0]], [x1, prof[k + 1][1], prof[k + 1][0]], col, [cx, cy, cz]);
      }
    };
    Bld.prototype.build = function (crease) {
      const P = new Float32Array(this.p),
        C = new Float32Array(this.c),
        nt = P.length / 9,
        N = new Float32Array(P.length),
        fn = new Float32Array(nt * 3),
        fa = new Float32Array(nt * 3),
        cc = Math.cos(((crease || 48) * PI) / 180);
      for (let f = 0; f < nt; f++) {
        const o = f * 9,
          ux = P[o + 3] - P[o],
          uy = P[o + 4] - P[o + 1],
          uz = P[o + 5] - P[o + 2],
          vx = P[o + 6] - P[o],
          vy = P[o + 7] - P[o + 1],
          vz = P[o + 8] - P[o + 2];
        let nx = uy * vz - uz * vy,
          ny = uz * vx - ux * vz,
          nz = ux * vy - uy * vx;
        const l = Math.hypot(nx, ny, nz) || 1;
        fa[f * 3] = nx;
        fa[f * 3 + 1] = ny;
        fa[f * 3 + 2] = nz;
        fn[f * 3] = nx / l;
        fn[f * 3 + 1] = ny / l;
        fn[f * 3 + 2] = nz / l;
      }
      const M = new Map(),
        q = v => Math.round(v * 2e3);
      for (let v = 0; v < nt * 3; v++) {
        const k = this.g[(v / 3) | 0] + '|' + q(P[v * 3]) + ',' + q(P[v * 3 + 1]) + ',' + q(P[v * 3 + 2]);
        let a = M.get(k);
        if (!a) {
          M.set(k, (a = []));
        }
        a.push(v);
      }
      for (const a of M.values()) {
        for (const v of a) {
          const f = (v / 3) | 0;
          let x = 0,
            y = 0,
            zz = 0;
          for (const u of a) {
            const h = (u / 3) | 0;
            if (fn[h * 3] * fn[f * 3] + fn[h * 3 + 1] * fn[f * 3 + 1] + fn[h * 3 + 2] * fn[f * 3 + 2] >= cc) {
              x += fa[h * 3];
              y += fa[h * 3 + 1];
              zz += fa[h * 3 + 2];
            }
          }
          const l = Math.hypot(x, y, zz) || 1;
          N[v * 3] = x / l;
          N[v * 3 + 1] = y / l;
          N[v * 3 + 2] = zz / l;
        }
      }
      const g = new BGeo();
      g.setAttribute('position', new BAttr(P, 3));
      g.setAttribute('normal', new BAttr(N, 3));
      g.setAttribute('color', new BAttr(C, 3));
      g.computeBoundingSphere();
      g.computeBoundingBox();
      return g;
    };
    function rrect(w, h, r, cy, n) {
      n = n || 3;
      const p = [],
        hw = w / 2,
        hh = h / 2;
      r = Math.min(r, hw * 0.99, hh * 0.99);
      for (const [cx2, cy2, a0] of [
        [hw - r, hh - r, 0],
        [-hw + r, hh - r, PI / 2],
        [-hw + r, -hh + r, PI],
        [hw - r, -hh + r, PI * 1.5],
      ]) {
        for (let i = 0; i <= n; i++) {
          const a = a0 + ((i / n) * PI) / 2;
          p.push([cx2 + Math.cos(a) * r, (cy || 0) + cy2 + Math.sin(a) * r]);
        }
      }
      return p;
    }
    function rbox(B, x, y, zz, w, h, d, r, col, tz) {
      const s = [],
        tz0 = tz || 0;
      for (const [f, k] of [
        [-0.5, 0.82],
        [-0.5 + (r / d) * 0.35, 0.95],
        [-0.5 + r / d, 1],
        [0.5 - r / d, 1],
        [0.5 - (r / d) * 0.35, 0.95],
        [0.5, 0.82],
      ]) {
        const sc = k;
        s.push({
          z: zz + f * d,
          p: rrect(w * (sc * 0.5 + 0.5), h * (sc * 0.3 + 0.7), r, 0).map(p => [x + p[0], y + p[1] + tz0 * f]),
          c: [x, y + tz0 * f],
        });
      }
      B.loft(s, col, true);
    }
    function hull(B, o) {
      const N = o.N || 26,
        st = [];
      for (let i = 0; i <= N; i++) {
        const u = 1 - Math.pow(1 - i / N, 1.25),
          zz = -o.L / 2 + u * o.L,
          bw = u < o.bs ? 1 : Math.sqrt(Math.max(0, 1 - ((u - o.bs) / (1 - o.bs)) ** 2.2));
        const b = (o.B / 2) * bw * (0.93 + 0.07 * sm(0, 0.22, u)),
          ysh = o.F + o.sb * Math.pow(u, 2.3) - 0.03 * (1 - sm(0, 0.12, u)),
          yk = -o.T + (o.T + o.F * 0.7 + o.sb * 0.8) * Math.pow(sm(o.ks, 1, u), 1.7),
          beta = o.dT + (o.dB - o.dT) * sm(0.25, 0.97, u);
        const c = b * o.ck;
        let yc = yk + c * Math.tan(beta);
        yc = Math.min(yc, ysh - 0.12 * bw - 0.02);
        st.push({
          u,
          zz,
          b,
          c,
          ysh,
          yk,
          yc,
          beta,
          bw,
        });
      }
      const WL = o.wl || 0.04,
        BT = o.bt || 0.11,
        cols = o.col;
      const sec = s => {
        const yc = s.yc,
          lip = Math.min(yc + 0.02, s.ysh),
          Hs = [lip, cl(WL, lip, s.ysh), cl(BT, lip, s.ysh), cl(s.ysh - o.s1, lip, s.ysh), cl(s.ysh - o.s0, lip, s.ysh), s.ysh];
        const tx = y => {
          const t = cl((y - yc) / Math.max(0.01, s.ysh - yc), 0, 1);
          return s.c + (s.b - s.c) * (1 - (1 - t) * (1 - t));
        };
        const pts = [
          [0, s.yk],
          [s.c * 0.5, s.yk + s.c * 0.5 * Math.tan(s.beta) * 0.96],
          [s.c, yc],
          [s.c + 0.035 * s.bw, lip],
        ];
        for (let j = 1; j < Hs.length; j++) {
          pts.push([tx(Hs[j]) + 0.035 * s.bw * (1 - j / Hs.length), Hs[j]]);
        }
        return pts;
      };
      const S = st.map(sec),
        np = S[0].length;
      const band = (y0, y1, s) => {
        const y = (y0 + y1) / 2;
        return y < WL + 0.005
          ? cols.bottom
          : y < BT + 0.005
            ? cols.boot
            : y > s.ysh - o.s1 - 0.005 && y < s.ysh - o.s0 + 0.005
              ? cols.stripe
              : cols.hull;
      };
      B.np();
      for (let i = 0; i < N; i++) {
        const A = S[i],
          C = S[i + 1],
          sa = st[i],
          sc2 = st[i + 1];
        for (let k = 0; k < np - 1; k++) {
          const col = k < 2 ? cols.bottom : k === 2 ? cols.bottom : band(Math.min(A[k][1], C[k][1]), Math.max(A[k + 1][1], C[k + 1][1]), sa);
          for (const sx of [1, -1]) {
            const ax = [sx * A[k][0], A[k][1], sa.zz],
              bx = [sx * A[k + 1][0], A[k + 1][1], sa.zz],
              cx = [sx * C[k + 1][0], C[k + 1][1], sc2.zz],
              dx = [sx * C[k][0], C[k][1], sc2.zz];
            const ref = [0, ((sa.ysh + sa.yk) / 2) * 0.6 + 0.1, (sa.zz + sc2.zz) / 2];
            B.quad(ax, bx, cx, dx, col, ref);
          }
        }
      }
      B.np();
      {
        const s = st[0],
          A = S[0],
          cy = (s.ysh + s.yk) / 2,
          ring = [];
        for (let k = np - 1; k >= 0; k--) {
          ring.push([A[k][0], A[k][1]]);
        }
        for (let k = 1; k < np; k++) {
          ring.push([-A[k][0], A[k][1]]);
        }
        for (let k = 0; k < ring.length - 1; k++) {
          const y = (ring[k][1] + ring[k + 1][1]) / 2;
          B.tri(
            [0, cy, s.zz],
            [ring[k][0], ring[k][1], s.zz],
            [ring[k + 1][0], ring[k + 1][1], s.zz],
            y < WL ? cols.bottom : y < BT ? cols.boot : cols.transom || cols.hull,
            [0, cy, s.zz + 1],
          );
        }
      }
      return {
        st,
        S,
        tx: (s, y) => {
          const t = cl((y - s.yc) / Math.max(0.01, s.ysh - s.yc), 0, 1);
          return s.c + (s.b - s.c) * (1 - (1 - t) * (1 - t));
        },
      };
    }
    function at(H, zz) {
      const st = H.st;
      for (let i = 0; i < st.length - 1; i++) {
        if (zz <= st[i + 1].zz) {
          const t = (zz - st[i].zz) / (st[i + 1].zz - st[i].zz),
            a = st[i],
            b = st[i + 1];
          const o = {};
          for (const k of ['b', 'c', 'ysh', 'yk', 'yc', 'beta', 'bw', 'u']) {
            o[k] = lerp(a[k], b[k], t);
          }
          o.zz = zz;
          return o;
        }
      }
      return st[st.length - 1];
    }
    function interior(B, H, o) {
      const th = 0.05,
        col = o.col,
        z0 = -o.L / 2 + 0.03,
        z1 = o.ws,
        n = Math.max(4, Math.round((z1 - z0) / 0.35)),
        zs = [];
      for (let i = 0; i <= n; i++) {
        zs.push(z0 + ((z1 - z0) * i) / n);
      }
      const ins = zs.map(zz => {
        const s = at(H, zz),
          ys = o.sole,
          pts = [];
        for (let j = 0; j <= 4; j++) {
          const y = lerp(ys, s.ysh, j / 4);
          pts.push([Math.max(0.05, H.tx(s, y) - th), y]);
        }
        return {
          s,
          pts,
        };
      });
      B.np();
      for (let i = 0; i < n; i++) {
        for (let k = 0; k < 4; k++) {
          for (const sx of [1, -1]) {
            const A = ins[i],
              C = ins[i + 1];
            B.quad(
              [sx * A.pts[k][0], A.pts[k][1], zs[i]],
              [sx * A.pts[k + 1][0], A.pts[k + 1][1], zs[i]],
              [sx * C.pts[k + 1][0], C.pts[k + 1][1], zs[i + 1]],
              [sx * C.pts[k][0], C.pts[k][1], zs[i + 1]],
              col.liner,
              [sx * 20, A.pts[k][1], zs[i]],
            );
          }
        }
      }
      B.np();
      for (let i = 0; i < n; i++) {
        const A = ins[i],
          C = ins[i + 1],
          ya = o.sole,
          ref = [0, ya - 1, (zs[i] + zs[i + 1]) / 2];
        const xa2 = A.pts[0][0],
          xc = C.pts[0][0];
        for (let k = 0; k < 6; k++) {
          const f0 = -1 + k / 3,
            f1 = -1 + (k + 1) / 3;
          B.quad(
            [xa2 * f0, ya, zs[i]],
            [xa2 * f1, ya, zs[i]],
            [xc * f1, ya, zs[i + 1]],
            [xc * f0, ya, zs[i + 1]],
            k % 2 ? col.sole : col.sole2 || col.sole,
            ref,
          );
        }
      }
      B.np();
      for (let i = 0; i < n; i++) {
        for (const sx of [1, -1]) {
          const A = ins[i],
            C = ins[i + 1],
            sa = A.s,
            sc = C.s;
          B.quad(
            [sx * (H.tx(sa, sa.ysh) + 0.035 * sa.bw * 0.17), sa.ysh, zs[i]],
            [sx * A.pts[4][0], sa.ysh, zs[i]],
            [sx * C.pts[4][0], sc.ysh, zs[i + 1]],
            [sx * (H.tx(sc, sc.ysh) + 0.035 * sc.bw * 0.17), sc.ysh, zs[i + 1]],
            col.cap,
            [sx * A.pts[4][0] * 0.5, sa.ysh - 1, zs[i]],
          );
        }
      }
      B.np();
      {
        const A = ins[0];
        for (let k = 0; k < 4; k++) {
          B.quad(
            [-A.pts[k][0], A.pts[k][1], z0],
            [A.pts[k][0], A.pts[k][1], z0],
            [A.pts[k + 1][0], A.pts[k + 1][1], z0],
            [-A.pts[k + 1][0], A.pts[k + 1][1], z0],
            col.liner,
            [0, A.pts[k][1], z0 - 1],
          );
        }
      }
      B.np();
      {
        const A = ins[n];
        for (let k = 0; k < 4; k++) {
          B.quad(
            [-A.pts[k][0], A.pts[k][1], z1],
            [A.pts[k][0], A.pts[k][1], z1],
            [A.pts[k + 1][0], A.pts[k + 1][1], z1],
            [-A.pts[k + 1][0], A.pts[k + 1][1], z1],
            col.liner,
            [0, A.pts[k][1], z1 + 1],
          );
        }
      }
      deck(B, H, o.ws, o.L / 2 - 0.002, o.crown || 0.07, col.deck);
      return ins;
    }
    function deck(B, H, z0, z1, crown, col, cap) {
      const n = Math.max(3, Math.round((z1 - z0) / 0.25)),
        rows = [];
      for (let i = 0; i <= n; i++) {
        const zz = z0 + (z1 - z0) * Math.pow(i / n, 0.85),
          s = at(H, zz),
          b = H.tx(s, s.ysh) + 0.035 * s.bw * 0.17,
          r = [];
        for (let j = 0; j <= 6; j++) {
          const f = -1 + j / 3;
          r.push([f * b, s.ysh + crown * s.bw * (1 - f * f), zz]);
        }
        rows.push(r);
      }
      B.np();
      for (let i = 0; i < n; i++) {
        for (let j = 0; j < 6; j++) {
          B.quad(rows[i][j], rows[i][j + 1], rows[i + 1][j + 1], rows[i + 1][j], col, [rows[i][j][0] * 0.5, rows[i][j][1] - 2, rows[i][j][2]]);
        }
      }
    }
    function windscreen(B, G, H, o) {
      const zw = o.ws,
        s = at(H, zw),
        b = H.tx(s, s.ysh) - 0.06,
        h = o.wsH,
        n = 10,
        base = [],
        top = [];
      for (let i = 0; i <= n; i++) {
        const f = -1 + (2 * i) / n,
          xx = f * b * (o.wsW || 1),
          zz = zw + o.wsC * (1 - f * f) - 0.02,
          ss2 = at(H, zz),
          yb = ss2.ysh + (o.crown || 0.07) * ss2.bw * (1 - f * f * 0.9) * 0.8;
        base.push([xx, yb, zz]);
        top.push([xx * (o.wsTop || 0.94), yb + h, zz - h * o.wsRake]);
      }
      G.np();
      for (let i = 0; i < n; i++) {
        G.quad(base[i], base[i + 1], top[i + 1], top[i], [1, 1, 1], [0, base[i][1] + h * 0.3, zw - 3]);
      }
      for (let i = 0; i < n; i++) {
        B.tube(top[i], top[i + 1], 0.018, o.col.frame, 6);
      }
      B.tube(base[0], top[0], 0.02, o.col.frame, 6);
      B.tube(base[n], top[n], 0.02, o.col.frame, 6);
      if (o.wsMid) {
        const m = n / 2;
        B.tube(base[m], top[m], 0.012, o.col.frame, 6);
      }
      return {
        base,
        top,
      };
    }
    function outboard(B, s, col, low, leg) {
      B.box(0, -0.04 * s, 0.03 * s, 0.24 * s, 0.3 * s, 0.14 * s, low);
      rbox(B, 0, 0.42 * s, -0.32 * s, 0.42 * s, 0.5 * s, 0.62 * s, 0.12 * s, col, 0.04 * s);
      B.box(0, 0.15 * s, -0.32 * s, 0.37 * s, 0.07 * s, 0.52 * s, low);
      B.box(0, 0.66 * s, -0.36 * s, 0.18 * s, 0.012 * s, 0.26 * s, [0.55, 0.56, 0.58]);
      for (const sx of [1, -1]) {
        B.box(sx * 0.212 * s, 0.38 * s, -0.34 * s, 0.004 * s, 0.05 * s, 0.4 * s, col === low ? [0.8, 0.8, 0.8] : [0.75, 0.1, 0.12]);
      }
      B.prism(
        [
          [-0.16 * s, 0.12 * s],
          [-0.5 * s, 0.12 * s],
          [-0.42 * s, -leg],
          [-0.2 * s, -leg],
        ],
        -0.065 * s,
        0.065 * s,
        low,
      );
      B.box(0, -leg, -0.3 * s, 0.27 * s, 0.02 * s, 0.46 * s, low);
      B.cyl(0, -leg - 0.09 * s, -0.3 * s, 0.065 * s, 0.065 * s, 0.42 * s, low, 8, PI / 2);
      B.ball(0, -leg - 0.09 * s, -0.09 * s, 0.065 * s, low, 1, 1, 1.5, 8, 6);
      B.prism(
        [
          [-0.2 * s, -leg - 0.12 * s],
          [-0.42 * s, -leg - 0.12 * s],
          [-0.4 * s, -leg - 0.3 * s],
          [-0.3 * s, -leg - 0.3 * s],
        ],
        -0.012 * s,
        0.012 * s,
        low,
      );
      B.cyl(0, -leg - 0.09 * s, -0.53 * s, 0.035 * s, 0.03 * s, 0.07 * s, low, 8, PI / 2);
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * PI * 2;
        B.box(
          Math.cos(a) * 0.1 * s,
          -leg - 0.09 * s + Math.sin(a) * 0.1 * s,
          -0.53 * s,
          0.08 * s,
          0.17 * s,
          0.012 * s,
          [0.6, 0.6, 0.56],
          0,
          0.35,
          a + PI / 2,
        );
      }
    }
    function wheel(B, col) {
      B.np();
      const t = new TorG(0.17, 0.017, 6, 18);
      B.geo(t, null, col);
      B.cyl(0, 0, 0, 0.035, 0.035, 0.06, col, 8, PI / 2);
      for (let i = 0; i < 3; i++) {
        const a = PI / 2 + (i * PI * 2) / 3;
        B.tube([0, 0, 0], [Math.cos(a) * 0.16, Math.sin(a) * 0.16, 0], 0.011, [0.7, 0.7, 0.72], 6);
      }
    }
    function seatB(B, x, y, zz, w, col, col2, back) {
      rbox(B, x, y + 0.06, zz, w, 0.13, 0.5, 0.05, col);
      if (back !== false) {
        B.loft(
          [0, 1, 2, 3]
            .map(i => {
              const t = i / 3,
                yy = y + 0.12 + t * 0.55,
                zb = zz - 0.24 - t * 0.13;
              return {
                z: zb,
                p: rrect(w * (0.96 - t * 0.06), 0.1, 0.04, 0).map(p => [x + p[0], yy + p[1]]),
              };
            })
            .map((s2, i, a) => s2),
          col,
          true,
        );
        B.box(x, y + 0.4, zz - 0.33, w * 0.9, 0.5, 0.05, col2, 0, -0.23);
      }
      B.box(x, y - 0.12, zz, w * 0.55, 0.2, 0.35, [0.75, 0.75, 0.77]);
    }
    const PAL = {
      runabout: {
        hull: [0.93, 0.94, 0.95],
        bottom: [0.07, 0.1, 0.18],
        boot: [0.07, 0.1, 0.18],
        stripe: [0.04, 0.36, 0.47],
        transom: [0.93, 0.94, 0.95],
        liner: [0.9, 0.9, 0.87],
        sole: [0.78, 0.79, 0.78],
        sole2: [0.74, 0.75, 0.74],
        deck: [0.92, 0.93, 0.93],
        cap: [0.85, 0.86, 0.86],
        frame: [0.12, 0.12, 0.13],
        seat: [0.92, 0.89, 0.82],
        seat2: [0.04, 0.34, 0.45],
        eng: [0.06, 0.06, 0.07],
        rail: [0.82, 0.83, 0.85],
        dash: [0.14, 0.15, 0.16],
      },
      skiff: {
        hull: [0.9, 0.91, 0.89],
        bottom: [0.12, 0.3, 0.24],
        boot: [0.95, 0.95, 0.93],
        stripe: [0.18, 0.42, 0.38],
        transom: [0.9, 0.91, 0.89],
        liner: [0.86, 0.86, 0.83],
        sole: [0.72, 0.73, 0.7],
        sole2: [0.69, 0.7, 0.67],
        deck: [0.88, 0.88, 0.85],
        cap: [0.25, 0.26, 0.27],
        frame: [0.2, 0.2, 0.21],
        seat: [0.78, 0.68, 0.5],
        seat2: [0.6, 0.5, 0.35],
        eng: [0.9, 0.9, 0.88],
        rail: [0.8, 0.81, 0.82],
        dash: [0.88, 0.88, 0.86],
      },
      jet: {
        hull: [0.95, 0.95, 0.94],
        bottom: [0.18, 0.19, 0.2],
        boot: [0.18, 0.19, 0.2],
        stripe: [0.95, 0.62, 0.05],
        transom: [0.2, 0.2, 0.21],
        deck: [0.95, 0.95, 0.94],
        body: [0.97, 0.66, 0.06],
        body2: [0.95, 0.95, 0.94],
        seat: [0.07, 0.07, 0.08],
        seat2: [0.25, 0.25, 0.27],
        mat: [0.2, 0.21, 0.22],
        frame: [0.12, 0.12, 0.13],
        rail: [0.15, 0.15, 0.16],
      },
    };
    function kitRunabout() {
      const B = new Bld(),
        G = new Bld(),
        E = new Bld(),
        W = new Bld(),
        c = PAL.runabout,
        o = {
          L: 7.2,
          B: 2.5,
          F: 0.86,
          T: 0.46,
          sb: 0.3,
          bs: 0.5,
          ks: 0.42,
          ck: 0.84,
          dT: 0.37,
          dB: 0.82,
          s0: 0.11,
          s1: 0.22,
          col: c,
          wl: 0.05,
          bt: 0.13,
        };
      const H = hull(B, o),
        io = {
          L: o.L,
          ws: 0.75,
          sole: 0.15,
          col: c,
          crown: 0.09,
        };
      interior(B, H, io);
      const wsc = windscreen(B, G, H, {
        ws: 0.74,
        wsH: 0.5,
        wsC: 0.42,
        wsRake: 0.65,
        wsTop: 0.9,
        col: c,
        crown: 0.09,
        wsMid: false,
      });
      B.prism(
        [
          [0.72, 0.15],
          [0.18, 0.15],
          [0.18, 0.78],
          [0.36, 0.98],
          [0.72, 1.02],
        ],
        -1.02,
        -0.38,
        c.liner,
      );
      B.prism(
        [
          [0.72, 0.15],
          [0.22, 0.15],
          [0.22, 0.74],
          [0.4, 0.95],
          [0.72, 1.0],
        ],
        0.38,
        1.02,
        c.liner,
      );
      B.prism(
        [
          [0.36, 0.98],
          [0.18, 0.78],
          [0.21, 0.76],
          [0.39, 0.95],
        ].map(p => [p[0], p[1] + 0.012]),
        -0.98,
        -0.42,
        c.dash,
      );
      seatB(B, -0.7, 0.48, -0.18, 0.62, c.seat, c.seat2);
      seatB(B, 0.7, 0.48, -0.18, 0.62, c.seat, c.seat2);
      rbox(B, 0, 0.5, -2.85, 2.05, 0.16, 0.62, 0.06, c.seat);
      B.box(0, 0.32, -2.85, 2.05, 0.34, 0.6, c.liner);
      B.loft(
        [0, 1, 2].map(i => ({
          z: -3.18 + i * 0.03,
          p: rrect(2.1, 0.12, 0.05, 0).map(p => [p[0], 0.75 + i * 0.16 + p[1]]),
        })),
        c.seat,
        true,
      );
      B.box(0, 0.9, -3.2, 2.1, 0.5, 0.08, c.seat2, 0, 0.12);
      B.box(0, 1.14, -3.27, 0.4, 0.03, 0.3, c.cap);
      const rail = [];
      for (let i = 0; i <= 6; i++) {
        const zz = 1.55 + (i * (3.45 - 1.55)) / 6,
          s = at(H, zz),
          b = H.tx(s, s.ysh) - 0.07;
        rail.push([b, s.ysh + 0.45 - i * 0.03, zz]);
      }
      for (const sx of [1, -1]) {
        for (let i = 0; i < 6; i++) {
          B.tube([sx * rail[i][0], rail[i][1], rail[i][2]], [sx * rail[i + 1][0], rail[i + 1][1], rail[i + 1][2]], 0.016, c.rail, 6);
        }
        for (const i of [0, 2, 4, 6]) {
          const s = at(H, rail[i][2]);
          B.tube([sx * rail[i][0], s.ysh + 0.05, rail[i][2]], [sx * rail[i][0], rail[i][1], rail[i][2]], 0.014, c.rail, 6);
        }
      }
      {
        const a = [rail[6][0], rail[6][1], rail[6][2]],
          b2 = [-rail[6][0], rail[6][1], rail[6][2]],
          t = [0, rail[6][1] - 0.02, 3.56];
        B.tube(a, t, 0.016, c.rail, 6);
        B.tube(b2, t, 0.016, c.rail, 6);
      }
      for (const [x, zz] of [
        [1.02, -2.7],
        [-1.02, -2.7],
        [1.0, 2.1],
        [-1.0, 2.1],
      ]) {
        const s = at(H, zz);
        B.box(x * 0.95, s.ysh + 0.04, zz, 0.05, 0.05, 0.22, c.rail);
      }
      B.ball(0, at(H, 3.4).ysh + 0.12, 3.4, 0.05, [0.9, 0.2, 0.2], 1, 0.6, 1, 8, 6);
      B.box(0, 0.84, -3.585, 2.2, 0.035, 0.07, c.cap);
      outboard(E, 1.15, c.eng, [0.1, 0.1, 0.11], 1.22);
      wheel(W, [0.1, 0.1, 0.11]);
      return {
        name: 'Marlin 24',
        hull: B.build(48),
        glass: G.build(60),
        eng: E.build(48),
        wheel: W.build(40),
        engAt: [0, 0.78, -3.6],
        wheelAt: [-0.7, 0.93, 0.17],
        wheelTilt: 0.62,
        seat: [-0.7, 0.71, -0.17],
        floorY: 0.15,
        H,
        o,
        dims: {
          L: 7.2,
          B: 2.5,
          top: 1.5,
        },
      };
    }
    function kitSkiff() {
      const B = new Bld(),
        G = new Bld(),
        E = new Bld(),
        W = new Bld(),
        c = PAL.skiff,
        o = {
          L: 5.3,
          B: 2.05,
          F: 0.72,
          T: 0.3,
          sb: 0.22,
          bs: 0.48,
          ks: 0.5,
          ck: 0.86,
          dT: 0.2,
          dB: 0.6,
          s0: 0.0,
          s1: 0.07,
          col: c,
          wl: 0.03,
          bt: 0.1,
        };
      const H = hull(B, o);
      interior(B, H, {
        L: o.L,
        ws: 1.72,
        sole: 0.08,
        col: c,
        crown: 0.05,
      });
      for (const sx of [1, -1]) {
        const pts = [];
        for (let i = 0; i <= 12; i++) {
          const zz = -2.6 + (i * (2.6 + 1.72)) / 12,
            s = at(H, zz);
          pts.push([sx * (H.tx(s, s.ysh) + 0.05), s.ysh - 0.03, zz]);
        }
        for (let i = 0; i < 12; i++) {
          B.tube(pts[i], pts[i + 1], 0.035, c.cap, 6);
        }
      }
      B.prism(
        [
          [0.55, 0.08],
          [-0.05, 0.08],
          [-0.05, 0.84],
          [0.12, 1.08],
          [0.55, 1.04],
        ],
        -0.36,
        0.36,
        c.dash,
      );
      B.box(0, 0.97, 0.03, 0.5, 0.2, 0.012, [0.14, 0.15, 0.16], 0, 0.58);
      G.np();
      {
        const y0 = 1.07,
          y1 = 1.36;
        G.quad([-0.35, y0, 0.16], [0.35, y0, 0.16], [0.33, y1, 0], [-0.33, y1, 0], [1, 1, 1], [0, y0, 2]);
      }
      B.tube([-0.35, 1.07, 0.16], [-0.33, 1.36, 0], 0.012, c.frame, 6);
      B.tube([0.35, 1.07, 0.16], [0.33, 1.36, 0], 0.012, c.frame, 6);
      B.tube([-0.33, 1.36, 0], [0.33, 1.36, 0], 0.014, c.frame, 6);
      rbox(B, 0, 0.32, -0.65, 0.75, 0.48, 0.52, 0.07, [0.92, 0.92, 0.9]);
      rbox(B, 0, 0.6, -0.65, 0.75, 0.08, 0.5, 0.04, c.seat);
      rbox(B, 0, 0.42, -2.25, 1.6, 0.14, 0.42, 0.05, c.seat);
      B.box(0, 0.2, -2.25, 1.55, 0.26, 0.4, c.liner);
      for (const sx of [1, -1]) {
        for (const k of [0, 1]) {
          B.tube([sx * 0.33, 0.75, 0.05 - k * 0.2], [sx * 0.42, 1.2, -0.05 - k * 0.2], 0.022, [0.75, 0.76, 0.78], 6);
        }
      }
      B.box(0, 0.3, 1.35, 0.9, 0.04, 0.5, c.deck);
      B.ball(0, at(H, 2.5).ysh + 0.06, 2.5, 0.04, c.rail, 1, 0.8, 1.6, 8, 6);
      for (const [x, zz] of [
        [0.86, -2.2],
        [-0.86, -2.2],
        [0.75, 1.5],
        [-0.75, 1.5],
      ]) {
        const s = at(H, zz);
        B.box(x, s.ysh + 0.03, zz, 0.05, 0.04, 0.18, c.rail);
      }
      outboard(E, 0.82, c.eng, [0.2, 0.21, 0.22], 0.9);
      wheel(W, [0.12, 0.12, 0.13]);
      return {
        name: 'Pelican 17',
        hull: B.build(48),
        glass: G.build(60),
        eng: E.build(48),
        wheel: W.build(40),
        engAt: [0, 0.62, -2.65],
        wheelAt: [0, 0.96, -0.1],
        wheelTilt: 0.58,
        seat: [0, 0.74, -0.62],
        floorY: 0.08,
        H,
        o,
        dims: {
          L: 5.3,
          B: 2.05,
          top: 1.4,
        },
      };
    }
    function kitJet() {
      const B = new Bld(),
        G = new Bld(),
        E = new Bld(),
        W = new Bld(),
        c = PAL.jet,
        o = {
          L: 3.3,
          B: 1.22,
          F: 0.4,
          T: 0.26,
          sb: 0.12,
          bs: 0.52,
          ks: 0.45,
          ck: 0.8,
          dT: 0.36,
          dB: 0.7,
          s0: 0.0,
          s1: 0.1,
          col: c,
          wl: 0.04,
          bt: 0.1,
          N: 22,
        };
      const H = hull(B, o);
      deck(B, H, -1.65 + 0.003, 1.649, 0.03, c.mat);
      const sec = (zz, w, h, y0, r) => ({
        z: zz,
        p: rrect(w, h, r, 0).map(p => [p[0], y0 + h / 2 + p[1]]),
        c: [0, y0 + h / 2],
      });
      B.loft(
        [
          sec(-1.55, 0.66, 0.18, 0.38, 0.06),
          sec(-1.45, 0.7, 0.24, 0.38, 0.08),
          sec(-0.9, 0.7, 0.26, 0.4, 0.08),
          sec(-0.2, 0.66, 0.26, 0.42, 0.08),
          sec(0.25, 0.72, 0.32, 0.4, 0.1),
        ],
        c.body2,
        true,
      );
      B.loft(
        [
          sec(-1.4, 0.42, 0.1, 0.62, 0.05),
          sec(-1.3, 0.46, 0.13, 0.62, 0.06),
          sec(-0.5, 0.48, 0.15, 0.64, 0.07),
          sec(0.05, 0.42, 0.13, 0.64, 0.06),
          sec(0.16, 0.3, 0.08, 0.64, 0.04),
        ],
        c.seat,
        true,
      );
      B.loft(
        [
          sec(0.15, 1.0, 0.3, 0.42, 0.1),
          sec(0.35, 1.0, 0.36, 0.42, 0.12),
          sec(0.8, 0.92, 0.34, 0.44, 0.12),
          sec(1.2, 0.7, 0.24, 0.46, 0.1),
          sec(1.5, 0.4, 0.12, 0.46, 0.05),
          sec(1.62, 0.12, 0.05, 0.45, 0.02),
        ],
        c.body,
        true,
      );
      B.loft([sec(0.32, 0.8, 0.08, 0.78, 0.04), sec(0.5, 0.7, 0.1, 0.8, 0.05), sec(0.62, 0.5, 0.06, 0.82, 0.03)], c.body2, true);
      for (const sx of [1, -1]) {
        const pts = [];
        for (let i = 0; i <= 10; i++) {
          const zz = -1.6 + (i * 3) / 10,
            s = at(H, zz);
          pts.push([sx * (H.tx(s, s.ysh) + 0.02), s.ysh - 0.02, zz]);
        }
        for (let i = 0; i < 10; i++) {
          B.tube(pts[i], pts[i + 1], 0.03, c.stripe, 6);
        }
      }
      B.cyl(0, -0.02, -1.72, 0.09, 0.11, 0.22, [0.25, 0.25, 0.27], 10, PI / 2);
      B.box(0, -0.2, -1.2, 0.32, 0.03, 0.7, [0.3, 0.3, 0.32]);
      B.box(0, 0.5, -1.75, 0.5, 0.12, 0.12, c.body);
      G.np();
      {
        const y0 = 0.84,
          y1 = 1.0;
        G.quad([-0.25, y0, 0.62], [0.25, y0, 0.62], [0.2, y1, 0.5], [-0.2, y1, 0.5], [1, 1, 1], [0, y0, 2]);
      }
      W.np();
      W.cyl(0, 0, 0, 0.022, 0.022, 0.76, [0.1, 0.1, 0.11], 8, 0, PI / 2);
      for (const sx of [1, -1]) {
        W.cyl(sx * 0.33, 0, 0, 0.03, 0.03, 0.13, c.seat2, 8, 0, PI / 2);
      }
      W.box(0, -0.03, 0, 0.16, 0.06, 0.1, c.body2);
      W.box(0, -0.12, 0.06, 0.08, 0.2, 0.08, [0.1, 0.1, 0.11], 0, 0.4);
      return {
        name: 'Skipjet',
        hull: B.build(48),
        glass: G.build(60),
        eng: null,
        wheel: W.build(40),
        engAt: null,
        wheelAt: [0, 1.0, 0.22],
        wheelTilt: -0.25,
        bars: true,
        seat: [0, 0.87, -0.45],
        floorY: 0.4,
        H,
        o,
        dims: {
          L: 3.3,
          B: 1.22,
          top: 1.0,
        },
      };
    }
    return {
      Bld,
      rrect,
      rbox,
      hull,
      at,
      kitRunabout,
      kitSkiff,
      kitJet,
      PAL,
      interior,
      deck,
      windscreen,
      outboard,
      wheel,
      seatB,
    };
  })();
  const HX = HWX,
    TAU = Math.PI * 2;
  const KD = {
    run: {
      kit: 'kitRunabout',
      vmax: 30,
      acc: 7.6,
      revMax: 4.6,
      revAcc: 2.8,
      yawMax: 0.92,
      yawSpd: 4.2,
      pl0: 6.5,
      pl1: 12.5,
      hump: 0.13,
      vh: 6.5,
      vhw: 3.2,
      trim: 0.035,
      lat0: 1.9,
      lat1: 0.62,
      roll: 0.042,
      rollMax: 0.34,
      draft: 0.46,
      camD: 10.5,
      tgtH: 1.45,
      hp: 1000,
      jet: 0,
      hz: [34, 128],
      slot: [11, 1],
      lift: 0.14,
      beam: 2.5,
    },
    skiff: {
      kit: 'kitSkiff',
      vmax: 19,
      acc: 5.4,
      revMax: 3.8,
      revAcc: 2.6,
      yawMax: 1.05,
      yawSpd: 3.6,
      pl0: 5,
      pl1: 9.5,
      hump: 0.09,
      vh: 5,
      vhw: 2.6,
      trim: 0.03,
      lat0: 2.1,
      lat1: 0.75,
      roll: 0.034,
      rollMax: 0.26,
      draft: 0.36,
      camD: 8.6,
      tgtH: 1.35,
      hp: 800,
      jet: 0,
      hz: [42, 150],
      slot: [-3, 1],
      lift: 0.1,
      beam: 2.05,
    },
    jet: {
      kit: 'kitJet',
      vmax: 27,
      acc: 9.6,
      revMax: 2.8,
      revAcc: 2.4,
      yawMax: 1.5,
      yawSpd: 6.5,
      pl0: 3.5,
      pl1: 7.5,
      hump: 0.07,
      vh: 4,
      vhw: 2.2,
      trim: 0.02,
      lat0: 1.6,
      lat1: 0.5,
      roll: 0.06,
      rollMax: 0.55,
      draft: 0.28,
      camD: 6.4,
      tgtH: 1.25,
      hp: 500,
      jet: 1,
      hz: [62, 230],
      slot: [-14, -1],
      lift: 0.08,
      beam: 1.22,
    },
  };
  Object.assign(KD, MORE);
  const DECK = 0.25,
    PX0 = 546,
    PX1 = 600,
    TX1 = 603.6,
    PW = 1.5,
    TW = 20,
    RX0 = 536;
  let g = null,
    S = null;
  const V1 = new THREE.Vector3(),
    V2 = new THREE.Vector3(),
    V3b = new THREE.Vector3(),
    V4 = new THREE.Vector3();
  const phone = () => {
    try {
      return hwPh();
    } catch (e) {
      return false;
    }
  };
  function waterBase(x, z) {
    const W = HX.water;
    if (W && W.surfaceY) {
      try {
        const v = +W.surfaceY(x, z);
        if (isFinite(v) && Math.abs(v - MAP.seaY) < 1.5) {
          return {
            y: v,
            ext: 1,
          };
        }
      } catch (e) {}
    }
    return {
      y: MAP.seaY,
      ext: 0,
    };
  }
  function wave(x, z, t) {
    const a = 0.025 + 0.085 * smooth(600, 780, x);
    return a * (0.6 * Math.sin(0.23 * x + 1.35 * t + 0.11 * z) + 0.4 * Math.sin(0.19 * z - 1.05 * t + 0.07 * x));
  }
  function waterY(x, z, t) {
    const b = waterBase(x, z);
    return b.y + (b.ext ? 0 : wave(x, z, t));
  }
  function floorY(x, z) { // the ground, under water too
    return HX.water ? HX.water.bedY(x, z) : beachHeight(x, z);
  }
  function pack(G) {
    const C = G.attributes.color,
      N = G.attributes.normal;
    if (C) {
      const a = C.array;
      let mx = 0;
      for (let i = 0; i < a.length; i++) {
        if (a[i] > mx) {
          mx = a[i];
        }
      }
      if (mx <= 1) {
        const u = new Uint8Array(a.length);
        for (let i = 0; i < a.length; i++) {
          u[i] = Math.round(a[i] * 255);
        }
        G.setAttribute('color', new THREE.BufferAttribute(u, 3, true));
      }
    }
    if (N) {
      const a = N.array,
        q = new Int8Array(a.length);
      for (let i = 0; i < a.length; i++) {
        q[i] = Math.round(clamp(a[i], -1, 1) * 127);
      }
      G.setAttribute('normal', new THREE.BufferAttribute(q, 3, true));
    }
    return G;
  }
  function inDeck(x, z, pad = 0) {
    for (const r of S.rects) {
      if (x > r.x0 - pad && x < r.x1 + pad && z > r.z0 - pad && z < r.z1 + pad) {
        return r;
      }
    }
    return null;
  }
  function obbAxes(b) {
    const s = Math.sin(b.yaw),
      c = Math.cos(b.yaw);
    return {
      f: [s, c],
      l: [c, -s],
      hl: b.len / 2,
      hb: b.beam / 2,
    };
  }
  function projOBB(b, o, ax) {
    return Math.abs(o.f[0] * ax[0] + o.f[1] * ax[1]) * o.hl + Math.abs(o.l[0] * ax[0] + o.l[1] * ax[1]) * o.hb;
  }
  function satRect(b, r) {
    const o = obbAxes(b),
      cx = (r.x0 + r.x1) / 2,
      cz = (r.z0 + r.z1) / 2,
      hx = (r.x1 - r.x0) / 2,
      hz = (r.z1 - r.z0) / 2,
      dx = b.x - cx,
      dz = b.z - cz;
    let best = 1e9,
      n = null;
    for (const ax of [[1, 0], [0, 1], o.f, o.l]) {
      const pb = projOBB(b, o, ax),
        pr = Math.abs(ax[0]) * hx + Math.abs(ax[1]) * hz,
        d = dx * ax[0] + dz * ax[1],
        ov = pb + pr - Math.abs(d);
      if (ov <= 0) {
        return null;
      }
      if (ov < best) {
        best = ov;
        n = d < 0 ? [-ax[0], -ax[1]] : [ax[0], ax[1]];
      }
    }
    return {
      d: best,
      n,
    };
  }
  function satBB(a, b) {
    const oa = obbAxes(a),
      ob = obbAxes(b),
      dx = a.x - b.x,
      dz = a.z - b.z;
    let best = 1e9,
      n = null;
    for (const ax of [oa.f, oa.l, ob.f, ob.l]) {
      const d = dx * ax[0] + dz * ax[1],
        ov = projOBB(a, oa, ax) + projOBB(b, ob, ax) - Math.abs(d);
      if (ov <= 0) {
        return null;
      }
      if (ov < best) {
        best = ov;
        n = d < 0 ? [-ax[0], -ax[1]] : [ax[0], ax[1]];
      }
    }
    return {
      d: best,
      n,
    };
  }
  function pickZ() {
    const W = g.world,
      um = (W.beach && W.beach.umbrellas) || [],
      tw = (W.beach && W.beach.towers) || [],
      cs = W.colliders || [];
    const bad = z => {
      for (const u of um) {
        if (u.x > RX0 - 6 && Math.abs(u.z - z) < 5) {
          return true;
        }
      }
      for (const t of tw) {
        if (t.x > RX0 - 8 && Math.abs(t.z - z) < 8) {
          return true;
        }
      }
      for (const c of cs) {
        if (c.x + c.hx < RX0 - 2 || c.x - c.hx > TX1 + 0.5) {
          continue;
        }
        const zl = c.z - c.hz,
          zh = c.z + c.hz;
        if (c.x - c.hx < PX1) {
          if (zh > z - 3 && zl < z + 3) {
            return true;
          }
        } else if (zh > z - TW - 1 && zl < z + TW + 1) {
          return true;
        }
      }
      return false;
    };
    for (let i = 0; i < 60; i++) {
      const z = 90 + (i & 1 ? -1 : 1) * Math.ceil(i / 2) * 4;
      if (!bad(z)) {
        return z;
      }
    }
    return 90;
  }
  function buildMarina() {
    const BK = S.BK,
      B = new BK.Bld(),
      Zm = S.Zm,
      OX = 570,
      ph = phone();
    const r = rng(4242),
      wc = () => {
        const k = 0.85 + r() * 0.25;
        return [0.47 * k, 0.36 * k, 0.25 * k];
      };
    const yd = DECK,
      ramp = x => {
        const t = (x - RX0) / (PX0 - RX0);
        return S.y0 + (yd - S.y0) * t;
      };
    const pw = ph ? 0.3 : 0.22;
    for (let x = PX0; x < PX1 - 0.05; x += pw) {
      B.box(x + pw * 0.45 - OX, yd - 0.035, 0, pw * 0.9, 0.07, PW * 2, wc());
    }
    for (let z = -TW; z < TW - 0.05; z += pw) {
      B.box((PX1 + TX1) / 2 - OX, yd - 0.035, z + pw * 0.45, TX1 - PX1, 0.07, pw * 0.9, wc());
    }
    const ang = Math.atan2(yd - S.y0, PX0 - RX0),
      rl = Math.hypot(yd - S.y0, PX0 - RX0);
    for (let s = 0; s < rl - 0.05; s += pw) {
      const x = RX0 + (s + pw * 0.45) * Math.cos(ang),
        y = S.y0 + (s + pw * 0.45) * Math.sin(ang) - 0.035;
      B.box(x - OX, y, 0, pw * 0.9, 0.07, PW * 2, wc(), 0, 0, ang);
    }
    const dk = [0.3, 0.24, 0.17],
      pl = [0.36, 0.3, 0.22];
    for (const z of [-PW + 0.06, PW - 0.06]) {
      B.box((PX0 + PX1) / 2 - OX, yd - 0.17, z, PX1 - PX0, 0.2, 0.12, dk);
      B.box((RX0 + PX0) / 2 - OX, (S.y0 + yd) / 2 - 0.17, z, rl, 0.2, 0.12, dk, 0, 0, ang);
    }
    for (const x of [PX1 + 0.06, TX1 - 0.06]) {
      B.box(x - OX, yd - 0.17, 0, 0.12, 0.2, TW * 2, dk);
    }
    B.box(TX1 - 0.034 - OX, yd - 0.12, 0, 0.08, 0.16, TW * 2, [0.42, 0.34, 0.24]);
    const pile = (x, z) => {
      const gy = floorY(x, z) - 0.35,
        top = yd - 0.012,
        h = top - gy;
      B.cyl(x - OX, gy + h / 2, z, 0.13, 0.15, h, pl, ph ? 6 : 8);
    };
    for (let x = PX0 + 1; x < PX1; x += 3.4) {
      for (const z of [-PW + 0.02, PW - 0.02]) {
        pile(x, z);
      }
    }
    for (let z = -TW + 0.3; z <= TW - 0.3; z += 3.3) {
      pile(PX1 + 0.15, z);
      pile(TX1 - 0.12, z);
    }
    for (let z = -TW + 0.3; z <= TW - 0.3; z += 3.3) {
      B.box((PX1 + TX1) / 2 - OX, yd - 0.2, z, TX1 - PX1, 0.16, 0.14, dk);
    }
    for (let z = -TW + 1.6; z < TW; z += 2.6) {
      B.cyl(TX1 + 0.09 - OX, yd - 0.32, z, 0.11, 0.11, 0.62, [0.08, 0.08, 0.09], ph ? 6 : 10);
    }
    const cleat = (x, z, rot) => {
      B.box(x - OX, yd + 0.045, z, 0.09, 0.09, 0.09, [0.6, 0.62, 0.64]);
      B.box(x - OX, yd + 0.1, z, rot ? 0.34 : 0.06, 0.04, rot ? 0.06 : 0.34, [0.66, 0.68, 0.7]);
    };
    for (const k of Object.values(KD)) {
      if (!k.slot) continue;
      const z = k.slot[0];
      cleat(TX1 - 0.18, z - 1.9, 0);
      cleat(TX1 - 0.18, z + 1.9, 0);
    }
    for (const z of [-TW + 0.4, TW - 0.4]) {
      B.cyl(TX1 - 0.35 - OX, yd + 0.22, z, 0.12, 0.14, 0.44, [0.12, 0.12, 0.13], 10);
      B.cyl(TX1 - 0.35 - OX, yd + 0.46, z, 0.17, 0.17, 0.06, [0.12, 0.12, 0.13], 10);
    }
    const post = (x, y, z) => B.cyl(x - OX, y + 0.5, z, 0.05, 0.055, 1, [0.86, 0.86, 0.82], 6);
    for (let x = PX0; x < PX1 - 1; x += 3.4) {
      for (const z of [-PW + 0.07, PW - 0.07]) {
        post(x, yd, z);
      }
    }
    for (const z of [-PW + 0.07, PW - 0.07]) {
      B.tube([PX0 - OX, yd + 0.96, z], [PX1 - 3.4 - OX + ((PX1 - PX0) % 3.4), yd + 0.96, z], 0.025, [0.86, 0.86, 0.82], 6);
      B.tube([PX0 - OX, yd + 0.55, z], [PX1 - 3.4 - OX + ((PX1 - PX0) % 3.4), yd + 0.55, z], 0.018, [0.75, 0.7, 0.6], 5);
    }
    const lamps = [];
    for (const p of [
      [PX0 + 0.5, PW - 0.25],
      [(PX0 + PX1) / 2, -PW + 0.25],
      [PX1 - 0.5, PW - 0.25],
      [TX1 - 0.5, -TW + 0.7],
      [TX1 - 0.5, TW - 0.7],
    ]) {
      B.cyl(p[0] - OX, yd + 1.5, p[1], 0.05, 0.07, 3, [0.16, 0.17, 0.18], 8);
      B.box(p[0] - OX, yd + 3.02, p[1], 0.22, 0.06, 0.22, [0.16, 0.17, 0.18]);
      lamps.push([p[0] - OX, yd + 2.86, p[1]]);
    }
    B.cyl(PX0 + 2 - OX, yd + 0.6, -PW + 0.2, 0.04, 0.04, 1.2, [0.85, 0.85, 0.85], 6);
    B.geo(
      new THREE.TorusGeometry(0.3, 0.07, 6, 16),
      new THREE.Matrix4().compose(new THREE.Vector3(PX0 + 2 - OX, yd + 0.95, -PW + 0.15), new THREE.Quaternion(), new THREE.Vector3(1, 1, 1)),
      [0.95, 0.42, 0.12],
    );
    for (let a = 0; a < 4; a++) {
      const q = (a * Math.PI) / 2 + 0.4;
      B.box(PX0 + 2 - OX + Math.cos(q) * 0.3 * 0.9, yd + 0.95 + Math.sin(q) * 0.3 * 0.9, -PW + 0.15, 0.09, 0.09, 0.16, [0.95, 0.95, 0.95], 0, 0, q);
    }
    {
      const kx = RX0 - 4.5,
        kz = -PW - 3.2,
        wz = Zm + kz, // the drawing is moved to the jetty, the solid body and the floor must stand there too (they stood at z = -4.7, an invisible block on the beach)
        ky = floorY(kx, wz);
      B.box(kx - OX, ky + 1.1, kz, 2.4, 2.2, 2, [0.92, 0.9, 0.84]);
      B.box(kx - OX, ky + 2.3, kz, 3, 0.14, 2.6, [0.12, 0.45, 0.6]);
      B.box(kx - OX + 1.21, ky + 1.25, kz, 0.04, 0.8, 1.4, [0.18, 0.22, 0.26]);
      B.box(kx - OX + 1.3, ky + 0.95, kz, 0.3, 0.06, 1.6, [0.75, 0.7, 0.6]);
      S.rects.push({
        x0: kx - 1.2,
        x1: kx + 1.2,
        z0: wz - 1,
        z1: wz + 1,
        top: ky + 2.2,
        land: 1,
      });
      S.kiosk = {
        x: kx,
        y: ky + 1.1,
        z: wz,
      };
    }
    const geo = pack(B.build(30)),
      mesh = new THREE.Mesh(geo, S.mats.wood);
    mesh.position.set(OX, 0, Zm);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    S.root.add(mesh);
    const LB = new BK.Bld();
    for (const p of lamps) {
      LB.ball(p[0], p[1], p[2], 0.13, [2.6, 2.2, 1.6], 1, 1.15, 1, 10, 8);
    }
    const lm = new THREE.Mesh(LB.build(80), g.world.neonMat);
    lm.position.copy(mesh.position);
    S.root.add(lm);
    S.mesh = [mesh, lm];
  }
  function addColliders() {
    const P = g.physics,
      RA = P.R,
      w = P.world,
      bd = P.staticBody || w.createRigidBody(RA.RigidBodyDesc.fixed()),
      Zm = S.Zm,
      add = (d, kind) => {
        d.setCollisionGroups(membership(GROUPS.STATIC, 65535)).setFriction(0.8);
        const c = w.createCollider(d, bd);
        if (P.handles) {
          P.handles.set(c.handle, {
            kind,
            static: true,
          });
        }
        S.cols.push(c);
      };
    add(RA.ColliderDesc.cuboid((PX1 - PX0) / 2, 0.2, PW).setTranslation((PX0 + PX1) / 2, DECK - 0.2, Zm), 'ground');
    add(RA.ColliderDesc.cuboid((TX1 - PX1) / 2, 0.2, TW).setTranslation((PX1 + TX1) / 2, DECK - 0.2, Zm), 'ground');
    const ang = Math.atan2(DECK - S.y0, PX0 - RX0),
      hl = Math.hypot(DECK - S.y0, PX0 - RX0) / 2 + 0.05,
      mx = (RX0 + PX0) / 2,
      my = (S.y0 + DECK) / 2;
    add(
      RA.ColliderDesc.cuboid(hl, 0.2, PW)
        .setTranslation(mx + 0.2 * Math.sin(ang), my - 0.2 * Math.cos(ang), Zm)
        .setRotation({
          x: 0,
          y: 0,
          z: Math.sin(ang / 2),
          w: Math.cos(ang / 2),
        }),
      'ground',
    );
    if (S.kiosk) {
      add(RA.ColliderDesc.cuboid(1.2, 1.1, 1).setTranslation(S.kiosk.x, S.kiosk.y, S.kiosk.z), 'building');
    }
  }
  function kitOf(kind, v) { // every kind and colour is built once
    const key = kind + v, K = (S.kits ||= new Map());
    if (K.has(key)) return K.get(key);
    const k = KD[kind], P = S.BK.PAL, name = { run: 'runabout', skiff: 'skiff', jet: 'jet' }[kind];
    let kit;
    if (typeof k.kit === 'function') kit = k.kit(S.BK, v);
    else {
      const old = P[name], coat = COATS[kind] && COATS[kind][v];
      if (coat) P[name] = { ...old, ...coat };
      kit = S.BK[k.kit]();
      P[name] = old;
    }
    for (const n of ['hull', 'glass', 'eng', 'wheel']) if (kit[n]) kit[n] = pack(kit[n]);
    K.set(key, kit);
    return kit;
  }
  function makeBoat(id, kind = id, v = 0) {
    const k = KD[kind],
      kit = kitOf(kind, v),
      grp = new THREE.Group();
    grp.rotation.order = 'YXZ';
    grp.name = 'boat-' + id;
    const add = (geo, mat, par = grp) => {
      const m = new THREE.Mesh(geo, mat);
      m.castShadow = true;
      m.receiveShadow = true;
      par.add(m);
      return m;
    };
    add(kit.hull, S.mats.boat);
    const fine = [],
      gm = add(kit.glass, S.mats.glass);
    fine.push(gm);
    gm.castShadow = false;
    gm.renderOrder = 2;
    let eng = null;
    if (kit.eng) {
      eng = new THREE.Object3D();
      eng.position.set(...kit.engAt);
      grp.add(eng);
      fine.push(add(kit.eng, S.mats.boat, eng));
    }
    const wp = new THREE.Object3D();
    wp.position.set(...kit.wheelAt);
    wp.rotation.order = 'XYZ';
    wp.rotation.x = kit.wheelTilt;
    grp.add(wp);
    const wm = add(kit.wheel, S.mats.boat, wp);
    wm.castShadow = false;
    fine.push(wm);
    const sl = S.slots[id],
      b = {
        isBoat: true,
        id,
        kind,
        fine,
        k,
        kit,
        name: kit.name,
        group: grp,
        eng,
        wp,
        len: kit.dims.L,
        beam: kit.dims.B,
        x: sl.x,
        z: sl.z,
        y: MAP.seaY,
        vy: 0,
        yaw: sl.yaw,
        yr: 0,
        vx: 0,
        vz: 0,
        pitch: 0,
        pr: 0,
        bank: 0,
        br: 0,
        thr: 0,
        steer: 0,
        hp: k.hp,
        u: 0,
        p: 0,
        pen: 0,
        wet: 1,
        px: sl.x,
        pz: sl.z,
        py: MAP.seaY,
        pyaw: sl.yaw,
        ppitch: 0,
        pbank: 0,
        rx: sl.x,
        ry: MAP.seaY,
        rz: sl.z,
        ryaw: sl.yaw,
        moored: true,
        driver: null,
        sunk: 0,
        sinkT: 0,
        abT: 0,
        hitCD: 0,
        wk: null,
        sprayA: 0,
      };
    S.root.add(grp);
    const P = g.physics,
      RA = P.R;
    b.body = P.world.createRigidBody(RA.RigidBodyDesc.kinematicPositionBased().setTranslation(b.x, b.y, b.z));
    const pts = hullOf('boat ' + (b.kind || '') + b.beam + 'x' + b.len, grp, -0.2, 1.1, b.beam / 2 + 0.05); // the drawn hull with its pointed bow, not a box
    b.col = P.world.createCollider(
      ((pts && RA.ColliderDesc.convexHull(pts)) || RA.ColliderDesc.cuboid(b.beam / 2 - 0.05, 0.45, b.len / 2 - 0.1).setTranslation(0, 0.25, 0)).setCollisionGroups(membership(GROUPS.PROP, 65535)),
      b.body,
    );
    if (P.handles) {
      P.handles.set(b.col.handle, {
        kind: 'boat',
        boat: b,
      });
    }
    return b;
  }
  function respawn(b) {
    const sl = S.slots[b.id];
    Object.assign(b, {
      x: sl.x,
      z: sl.z,
      y: MAP.seaY,
      vy: 0,
      yaw: sl.yaw,
      yr: 0,
      vx: 0,
      vz: 0,
      pitch: 0,
      pr: 0,
      bank: 0,
      br: 0,
      thr: 0,
      steer: 0,
      hp: b.k.hp,
      moored: true,
      sunk: 0,
      sinkT: 0,
      abT: 0,
      pen: 0,
      wet: 1,
      wk: null,
    });
    b.px = b.x;
    b.pz = b.z;
    b.py = b.y;
    b.pyaw = b.yaw;
    b.ppitch = 0;
    b.pbank = 0;
    b.group.visible = true;
    b.col.setEnabled(true);
    b.mine = false;
    if (S.autos[b.id]) {
      b.auto = { ...S.autos[b.id], i: 1 };
      b.moored = false;
    }
  }
  function damage(b, n, pos) {
    if (b.sunk) {
      return;
    }
    b.hp -= n;
    if (b.hp <= 0) {
      b.hp = 0;
      sink(b);
    }
  }
  function sink(b) {
    if (b.sunk) {
      return;
    }
    b.sunk = 1;
    b.sinkT = 0;
    const p = g.player;
    if (b.driver === p) {
      exitBoat(p, 'sink');
    }
    if (g.audio) {
      g.audio.play('crash', {
        pos: V1.set(b.x, b.y, b.z),
        vol: 0.8,
      });
    }
    if (g.hud && b === S.last && g.hud.notify) {
      g.hud.notify(`The ${b.name} is sinking`);
    }
  }
  function stepBoat(b, dt, t) {
    const k = b.k;
    b.px = b.x;
    b.pz = b.z;
    b.py = b.y;
    b.pyaw = b.yaw;
    b.ppitch = b.pitch;
    b.pbank = b.bank;
    const s = Math.sin(b.yaw),
      c = Math.cos(b.yaw);
    let u = b.vx * s + b.vz * c,
      w = b.vx * c - b.vz * s;
    if (b.sunk) {
      b.sinkT += dt;
      b.vx *= Math.exp(-dt * 1.5);
      b.vz *= Math.exp(-dt * 1.5);
      b.x += b.vx * dt;
      b.z += b.vz * dt;
      b.y -= dt * (0.12 + b.sinkT * 0.05);
      b.pitch = damp(b.pitch, 0.35, 0.6, dt);
      b.bank = damp(b.bank, 0.2, 0.5, dt);
      b.y = Math.max(b.y, floorY(b.x, b.z) - 0.2);
      return;
    }
    const drv = !!b.driver || !!b.auto,
      thr = drv ? b.thr : 0,
      steer = drv ? b.steer : 0,
      p = smooth(k.pl0, k.pl1, Math.abs(u));
    b.p = p;
    const wy = waterY(b.x, b.z, t),
      pts = [
        [0.42, 0.3],
        [0, 1],
        [-0.42, 1],
      ];
    let pen = 0,
      pb = 0,
      ps = 0;
    for (const [fz, dd] of pts) {
      const lz = fz * b.len,
        gx = b.x + s * lz,
        gz = b.z + c * lz,
        e = floorY(gx, gz) - (wy - k.draft * dd * (1 - 0.3 * p));
      if (e > pen) {
        pen = e;
      }
      if (fz > 0) {
        pb = Math.max(pb, e);
      } else {
        if (fz < 0) {
          ps = Math.max(ps, e);
        }
      }
    }
    const pen0 = b.pen;
    b.pen = pen;
    const wetF = 1 - smooth(0.08, 0.45, pen),
      wetR = 1 - smooth(0.5, 1.1, pen);
    b.wet = wetF;
    let a = 0;
    if (thr > 0) {
      a = k.acc * thr * wetF;
    } else if (thr < 0) {
      a = u > 0.6 ? -k.acc * 0.85 * -thr : -k.revAcc * -thr * wetR;
    }
    const drag =
      (u > 0 ? (k.acc * u * u) / (k.vmax * k.vmax) : ((k.revAcc * u * u) / (k.revMax * k.revMax)) * -1) +
      0.1 * u +
      (u > 0 && thr > 0 ? k.acc * 0.22 * Math.exp(-(((u - k.vh) / k.vhw) ** 2)) * (1 - p) : 0);
    u += (a - drag) * dt;
    {
      const w0 = w;
      w *= Math.exp(-dt * (k.lat0 + (k.lat1 - k.lat0) * p));
      u += Math.sign(u) * Math.abs(w0 - w) * 0.75;
    }
    if (pen > 0) {
      const up = b.vx * s + b.vz * c,
        uphill = b.vx < 0 === up > 0 ? 1 : 0,
        f = Math.exp(-dt * (0.4 + (uphill && Math.abs(b.vx) > 0.3 ? 9 : 2.2) * pen));
      u *= f;
      w *= Math.exp(-dt * (1 + 12 * pen));
    }
    b.vx = s * u + c * w;
    b.vz = c * u - s * w;
    if (pen > 0.9 && b.vx < 0) {
      b.vx *= Math.exp(-dt * 12);
    }
    const au = Math.abs(u);
    let auth;
    if (k.jet) {
      auth = Math.min(1, 0.12 + 0.88 * Math.abs(thr)) * smooth(0.2, 2.5, au + 2.2 * Math.abs(thr));
    } else {
      auth = Math.min(1, smooth(0.3, 4, au) + 0.35 * Math.abs(thr) * (1 - smooth(0, 3, au)));
    }
    auth *= wetR * (1 - 0.45 * smooth(10, 26, au));
    const ytg = steer * k.yawMax * auth * (u < -0.3 ? -1 : 1);
    b.yr += (ytg - b.yr) * (1 - Math.exp(-k.yawSpd * dt));
    if (pen > 0.3) {
      b.yr *= Math.exp(-dt * 6 * pen);
    }
    b.yaw += b.yr * dt;
    if (!drv) {
      if (b.moored) {
        const sl = S.slots[b.id];
        b.vx += (1.6 * (sl.x - b.x) - 2.2 * b.vx) * dt;
        b.vz += (1.6 * (sl.z - b.z) - 2.2 * b.vz) * dt;
        b.yr += (2 * angWrap(sl.yaw - b.yaw) - 2.5 * b.yr) * dt;
      } else {
        b.yr *= Math.exp(-dt * 0.8);
      }
    }
    b.x += b.vx * dt;
    b.z += b.vz * dt;
    const accel = a - drag,
      wl = b.len * 0.4,
      wp = Math.atan2(waterY(b.x + s * wl, b.z + c * wl, t) - waterY(b.x - s * wl, b.z - c * wl, t), 2 * wl),
      wr = -Math.atan2(waterY(b.x + c * b.beam * 0.5, b.z - s * b.beam * 0.5, t) - waterY(b.x - c * b.beam * 0.5, b.z + s * b.beam * 0.5, t), b.beam);
    let ptg =
      (u > 0 ? k.hump * Math.exp(-(((u - k.vh) / k.vhw) ** 2)) * (thr > 0 ? 1 : 0.4) : 0) +
      k.trim * p +
      clamp(accel * 0.006, -0.03, 0.05) +
      wp * (1 - 0.5 * p) +
      (drv && thr < 0 && u < -1 ? -0.02 : 0);
    if (pen > 0) {
      ptg += clamp((((ps - pb) * -1) / b.len) * 1.2, -0.25, 0.25) + (pb > 0 ? 0.05 : 0);
    }
    b.pr += (30 * (ptg - b.pitch) - 8 * b.pr) * dt;
    b.pitch += b.pr * dt;
    const btg = clamp(k.roll * b.yr * u, -k.rollMax, k.rollMax) + wr * (1 - 0.4 * p) + (drv ? 0.02 * Math.sign(S.slots[b.id].x - b.x) * 0 : 0);
    b.br += (22 * (btg - b.bank) - 6 * b.br) * dt;
    b.bank += b.br * dt;
    const ytgt = wy + k.lift * p - 0.02 * (1 - p) * Math.min(1, Math.abs(thr)) * smooth(1, k.vh, au) + pen * 0.85;
    if (b.y > ytgt + 0.04) {
      b.vy -= 9.8 * dt;
    } else {
      b.vy += (45 * (ytgt - b.y) - 9 * b.vy) * dt;
    }
    b.y += b.vy * dt;
    if (b.y < ytgt - 0.06 && b.vy < -2.2) {
      b.vy *= 0.35;
      S.fxQ.push([b, 'slam', Math.min(1, -b.vy / 5)]);
    }
    if (pen > 0) {
      const sp = Math.hypot(b.vx, b.vz);
      if (pen > 0.2 && pen0 <= 0.2 && sp > 6 && b.hitCD <= 0) {
        b.hitCD = 1;
        damage(b, (sp - 6) * 12);
        S.fxQ.push([b, 'beach', Math.min(1, sp / 18)]);
      }
    }
    if (b.y < floorY(b.x, b.z) - 0.1) {
      b.y = floorY(b.x, b.z) - 0.1;
    }
    b.hitCD -= dt;
    { // behind the buoys: rough sea, and the boat is turned round whatever you steer (the wall further out is only for the case that this fails)
      const out = Math.max(SEA.x0 - b.x, b.x - SEA.x1, SEA.z0 - b.z, b.z - SEA.z1), r = clamp((out + 60) / 160, 0, 1);
      b.out = out;
      if (r > 0) { b.vy += Math.sin(t * 2.1 + b.x * 0.05) * r * 7 * dt; b.pr += Math.sin(t * 1.7 + b.z * 0.06) * r * 1.5 * dt; b.br += Math.sin(t * 1.3 + b.x * 0.04) * r * 1.8 * dt; }
      const W = 420; b.x = clamp(b.x, SEA.x0 - W, SEA.x1 + W); b.z = clamp(b.z, SEA.z0 - W, SEA.z1 + W);
    }
    if (!isFinite(b.x + b.z + b.y + b.yaw + b.vx + b.vz + b.pitch + b.bank)) {
      respawn(b);
    }
  }
  // ---------- boats under way ----------
  function cruise(b, dt, d2) {
    const A = b.auto, W = A.way, t = W[A.i]; if (A.steer) return A.steer(b, dt); // somebody else is at the wheel (game/chase/harbour.js)
    let x = t[0] - b.x, z = t[1] - b.z;
    if (Math.hypot(x, z) < (b.len > 9 ? 45 : 22)) { A.i = (A.i + 1) % W.length; return; }
    if (d2 > 250000) return;
    // keep clear of the others and of a swimmer in front
    const s = Math.sin(b.yaw), c = Math.cos(b.yaw), look = (o, r) => { const dx = o.x - b.x, dz = o.z - b.z, f = dx * s + dz * c, l = dx * c - dz * s; return f > 0 && f < 34 + r && Math.abs(l) < r + 3 ? (l >= 0 ? -1 : 1) : 0; };
    let away = 0;
    for (const o of S.boats) if (o !== b && !o.sunk) away ||= look(o, (o.beam + b.beam) / 2 + 2);
    if (g.player.state === 'swim') away ||= look(g.player.renderPos, 4);
    const e = angWrap(Math.atan2(x, z) - b.yaw);
    b.steer = damp(b.steer, clamp(away ? away * 0.9 : e * 1.7, -1, 1), 5, dt);
    b.thr = damp(b.thr, A.power * (Math.abs(e) > 1 ? 0.6 : 1) * (away ? 0.5 : 1), 2, dt);
  }
  function glide(b, dt) {
    const t = b.auto.way[b.auto.i], x = t[0] - b.x, z = t[1] - b.z, l = Math.hypot(x, z) || 1, v = b.k.vmax * b.auto.power * 0.9;
    b.vx = (x / l) * v; b.vz = (z / l) * v; b.x += b.vx * dt; b.z += b.vz * dt; b.yaw += clamp(angWrap(Math.atan2(x, z) - b.yaw), -0.6 * dt, 0.6 * dt);
    b.y = waterY(b.x, b.z, S.t) + b.k.lift * 0.6; b.px = b.x; b.pz = b.z; b.py = b.y; b.pyaw = b.yaw; b.pitch = b.ppitch = 0.03; b.bank = b.pbank = 0;
  }
  // somebody sits at the wheel while you are near enough to see it
  const CREW = ['Male_Adult_01', 'Female_Adult_01', 'Male_Adult_06', 'Female_Adult_05', 'Sports_Male_01', 'Sports_Female_01'];
  function crew(b, d2) {
    if (b.auto && !b.man && !b.manBusy && d2 < 14400 && S.men < 3) {
      const L = g.lib, names = CREW.filter((n) => L.has ? L.has(n) : true), n = names[Math.floor(Math.random() * names.length)] || 'Male_Adult_01';
      b.manBusy = 1; S.men++;
      L.spawn(n).then((c) => { b.manBusy = 0; if (!b.auto || b.sunk) { S.men--; c.dispose2 && c.dispose2(); return; } b.man = c; const kt = b.kit; seatPerson(c, { group: b.group, model: { seatX: Math.abs(kt.seat[0]), seatY: kt.seat[1], seatZ: kt.seat[2] }, T: {} }, kt.seat[0] < 0 ? -1 : 1); }).catch(() => { b.manBusy = 0; S.men--; });
    } else if (b.man && (d2 > 26000 || !b.auto)) dropMan(b);
    if (b.man) { b.man.drive = grips(b); b.man.update(S.dt || 0.016, g.cam.cam.position); }
  }
  function dropMan(b) { const c = b.man; b.man = null; S.men--; if (!c) return; c.drive = null; c.root.removeFromParent(); if (c.dispose2) c.dispose2(); }
  // the player climbs in: whoever was there jumps into the water
  function overboard(b) {
    if (!b.auto) return; b.auto = null; const c = b.man, at = b.group.localToWorld(new THREE.Vector3(b.beam / 2 + 1.2, 0.4, -0.5));
    if (c) { dropMan(b); at.y = waterY(at.x, at.z, S.t) + 0.3; g.audio.play('splash', { pos: at, vol: 0.9 }); for (let i = 0; i < 26; i++) g.fx.smoke.emit(at.clone(), new THREE.Vector3((Math.random() - 0.5) * 5, 2 + Math.random() * 4, (Math.random() - 0.5) * 5), 0.9, 0.25, 1.4, [0.93, 0.96, 1, 0.6], [0.93, 0.96, 1, 0], 1, 7); g.hud.subtitle('"Hey! That is my boat!"', 2.5); }
    g.police.crime('cartheft', at);
  }

  function collide(dt) {
    const L0 = S.boats,
      RF =
        S.rfts ||
        (S.rfts =
          HX.swim && HX.swim.rafts
            ? [
                [648, -262, 0.3],
                [652, 318, -0.4],
              ].map(r => ({
                x: r[0],
                z: r[1],
                yaw: r[2],
                len: 3.5,
                beam: 3.5,
              }))
            : []);
    for (const b of L0) {
      if (b.sunk || b.asleep) {
        continue;
      }
      for (const r of S.rects) {
        if (r.land) {
          continue;
        }
        const h = satRect(b, r);
        if (h) {
          hit(b, h.n, h.d, null);
        }
      }
      for (const r of RF) {
        if (Math.abs(b.x - r.x) + Math.abs(b.z - r.z) > b.len + 6) {
          continue;
        }
        const h = satBB(b, r);
        if (h) {
          hit(b, h.n, h.d, null);
        }
      }
    }
    for (let i = 0; i < L0.length; i++) {
      for (let j = i + 1; j < L0.length; j++) {
        const a = L0[i],
          b = L0[j];
        if (a.sunk || b.sunk || (a.asleep && b.asleep)) {
          continue;
        }
        if (Math.hypot(a.x - b.x, a.z - b.z) > (a.len + b.len) / 2 + 1) {
          continue;
        }
        const h = satBB(a, b);
        if (h) {
          hit(a, h.n, h.d, b);
        }
      }
    }
  }
  function hit(b, n, d, o) {
    const nx = n[0],
      nz = n[1];
    if (o) {
      const ma = b.k.hp,
        mb = o.k.hp,
        fa = mb / (ma + mb);
      b.x += nx * d * fa;
      b.z += nz * d * fa;
      o.x -= nx * d * (1 - fa);
      o.z -= nz * d * (1 - fa);
      const rv = (b.vx - o.vx) * nx + (b.vz - o.vz) * nz;
      if (rv < 0) {
        const j = -1.3 * rv;
        b.vx += nx * j * fa;
        b.vz += nz * j * fa;
        o.vx -= nx * j * (1 - fa);
        o.vz -= nz * j * (1 - fa);
        if (-rv > 3 && b.hitCD <= 0) {
          b.hitCD = 0.5;
          o.hitCD = 0.5;
          damage(b, (-rv - 3) * 25);
          damage(o, (-rv - 3) * 25);
          S.fxQ.push([b, 'bump', Math.min(1, -rv / 12)]);
        }
      }
      return;
    }
    b.x += nx * d;
    b.z += nz * d;
    const vn = b.vx * nx + b.vz * nz;
    if (vn < 0) {
      const tx = -nz,
        tz = nx,
        vt = b.vx * tx + b.vz * tz;
      b.vx = tx * vt * 0.75 - nx * vn * 0.25;
      b.vz = tz * vt * 0.75 - nz * vn * 0.25;
      const s = Math.sin(b.yaw),
        c = Math.cos(b.yaw),
        fw = s * nx + c * nz;
      b.yr += clamp(-vn * 0.08 * (s * nz - c * nx) * Math.sign(fw || 1), -1, 1);
      if (-vn > 2.5 && b.hitCD <= 0) {
        b.hitCD = 0.5;
        damage(b, (-vn - 2.5) * 30);
        S.fxQ.push([b, 'bump', Math.min(1, -vn / 12)]);
      }
    }
  }
  function sub(G, dt) {
    if (!S) {
      return;
    }
    S.t += dt;
    const me = G.player.renderPos;
    for (const b of S.boats) {
      const d2 = (b.x - me.x) ** 2 + (b.z - me.z) ** 2;
      if (b.auto) cruise(b, dt, d2);
      if (!b.driver && ((b.moored && d2 > 48400) || (b.auto && !b.auto.steer && d2 > 250000))) { // nobody near: it lies still, or just goes its way
        if (b.auto) glide(b, dt);
        else if (!b.asleep) { b.asleep = 1; b.px = b.x; b.pz = b.z; b.py = b.y; b.pyaw = b.yaw; b.ppitch = b.pitch; b.pbank = b.bank; b.vx = b.vz = b.vy = b.yr = 0; }
        continue;
      }
      b.asleep = 0;
      stepBoat(b, dt, S.t);
    }
    collide(dt);
    const p = G.player,
      q = S.q || (S.q = new THREE.Quaternion());
    for (const b of S.boats) {
      q.setFromAxisAngle(V1.set(0, 1, 0), b.yaw);
      b.body.setNextKinematicTranslation({
        x: b.x,
        y: b.y,
        z: b.z,
      });
      b.body.setNextKinematicRotation(q);
      if (b.sunk && b.col.isEnabled()) {
        b.col.setEnabled(false);
      }
    }
    if (p && p.craft && p.craft.isBoat && p.state === 'craft') {
      const b = p.craft;
      p.body.setNextKinematicTranslation({
        x: b.x,
        y: b.y + 0.4,
        z: b.z,
      });
    }
  }
  function render(alpha) {
    if (S.rf === S.frame) {
      return;
    }
    S.rf = S.frame;
    const a = clamp(alpha, 0, 1);
    for (const b of S.boats) {
      b.rx = b.px + (b.x - b.px) * a;
      b.rz = b.pz + (b.z - b.pz) * a;
      b.ry = b.py + (b.y - b.py) * a;
      b.ryaw = b.pyaw + angWrap(b.yaw - b.pyaw) * a;
      const rp = b.ppitch + (b.pitch - b.ppitch) * a,
        rb = b.pbank + (b.bank - b.pbank) * a;
      const G = b.group;
      G.position.set(b.rx, b.ry, b.rz);
      G.rotation.set(-rp, b.ryaw, -rb);
      if (b.sunk && b.sinkT > 9) {
        G.visible = false;
      }
      const st = b.driver ? b.steer : 0;
      if (b.eng) {
        b.eng.rotation.y = -st * 0.5;
      }
      b.wp.rotation.set(b.kit.wheelTilt, b.kit.bars ? st * 0.45 : 0, b.kit.bars ? 0 : -st * 1.7);
      const far = G.position.distanceToSquared(g.cam.cam.position), near = far < 67600;
      if (b.isNear !== near) { b.isNear = near; for (const m of b.fine) m.visible = near; }
      if (!b.sunk) G.visible = far < (g.cam.cam.position.y > 30 ? 2.6e6 : 7e5);
      if (b.asleep && b.still) continue;
      b.still = b.asleep;
      G.updateMatrixWorld(true);
    }
  }
  function grips(b) {
    const kt = b.kit,
      wp = b.wp,
      m = wp.matrixWorld,
      G = b.group,
      r = 0.17;
    let Lp, Rp;
    if (kt.bars) {
      Lp = new THREE.Vector3(0.31, 0, -0.02).applyMatrix4(m);
      Rp = new THREE.Vector3(-0.31, 0, -0.02).applyMatrix4(m);
    } else {
      const aL = Math.PI * 0.18,
        aR = Math.PI * 0.82;
      Lp = new THREE.Vector3(Math.cos(aL) * r, Math.sin(aL) * r, -0.02).applyMatrix4(m);
      Rp = new THREE.Vector3(Math.cos(aR) * r, Math.sin(aR) * r, -0.02).applyMatrix4(m);
    }
    const w = kt.wheelAt,
      sx = kt.seat[0];
    return {
      F: G.localToWorld(new THREE.Vector3(sx, kt.floorY, kt.seat[2] + 0.15)),
      L: Lp,
      R: Rp,
      elbowL: G.localToWorld(new THREE.Vector3(w[0] + 0.42, w[1] - 0.38, w[2] - 0.42)),
      elbowR: G.localToWorld(new THREE.Vector3(w[0] - 0.42, w[1] - 0.38, w[2] - 0.42)),
    };
  }
  function reach(p, b) {
    if (b.sunk) {
      return 99;
    }
    const dx = p.renderPos.x - b.rx,
      dz = p.renderPos.z - b.rz,
      s = Math.sin(b.ryaw),
      c = Math.cos(b.ryaw),
      lz = dx * s + dz * c,
      lx = dx * c - dz * s,
      dy = p.renderPos.y - b.ry;
    if (dy < -2.4 || dy > 2.6) {
      return 99;
    }
    return Math.hypot(Math.max(0, Math.abs(lx) - b.beam / 2), Math.max(0, Math.abs(lz) - b.len / 2));
  }
  function nearest(p, maxd) {
    let best = null,
      bd = maxd;
    for (const b of S.boats) {
      if (b.driver) {
        continue;
      }
      const d = reach(p, b);
      if (d < bd) {
        bd = d;
        best = b;
      }
    }
    return best
      ? {
          b: best,
          d: bd,
        }
      : null;
  }
  function enterBoat(p, b) {
    p.state = 'craft';
    p.craft = b;
    p.vehicle = null;
    p.vel.set(0, 0, 0);
    p.collider.setEnabled(false);
    overboard(b);
    b.driver = p;
    b.moored = false;
    b.abT = 0;
    b.thr = 0;
    b.steer = 0;
    S.last = b;
    S.camInit = 0;
    S.enterT = 0;
    S.enterFrom = p.renderPos.clone();
    S.seatC = null;
    if (p.c.stopGesture) {
      p.c.stopGesture(0.2);
    }
    const h = g.hud;
    if (h && h.vehicleName) {
      h.vehicleName(b.name);
    }
    if (!S.helped && h && h.help && !HX.hints) {
      S.helped = 1;
      h.help(
        g.input.touch.active
          ? 'Stick up/down: <b>throttle / reverse</b>, left/right: <b>steer</b>. Tap <b>BOAT</b> to get out.'
          : '<b>W</b>/<b>S</b> throttle / reverse, <b>A</b>/<b>D</b> steer, <b>H</b> horn, <b>V</b> camera, <b>F</b> get out.',
        7,
      );
    }
    for (const f of HX.enter) {
      try {
        f(g, b, 'boat');
      } catch (e) {
        console.error(e);
      }
    }
  }
  function deckPoint(x, z) {
    let best = null,
      bd = 1e9;
    for (const r of S.rects) {
      if (r.land) {
        continue;
      }
      const cx = clamp(x, r.x0 + 0.6, r.x1 > 600 ? 602.7 : r.x1 - 0.6),
        cz = clamp(z, r.z0 + 0.6, r.z1 - 0.6),
        d = Math.hypot(cx - x, cz - z);
      if (d < bd) {
        bd = d;
        best = new THREE.Vector3(cx, r.top + 0.03, cz);
      }
    }
    return {
      p: best,
      d: bd,
    };
  }
  function exitBoat(p, why) {
    const b = p.craft;
    if (!b || !b.isBoat) {
      return;
    }
    const c = p.c,
      sp = Math.hypot(b.vx, b.vz),
      s = Math.sin(b.yaw),
      co = Math.cos(b.yaw);
    const side = b.kit.seat[0] < -0.1 ? -1 : b.kit.seat[0] > 0.1 ? 1 : (S.exitSide = -(S.exitSide || 1)),
      off = b.beam / 2 + 0.75,
      sx = b.x + co * side * off,
      sz = b.z - s * side * off;
    let tp = null,
      mode = 'water';
    const dk = deckPoint(b.x, b.z);
    if (why !== 'sink' && dk.d < b.beam / 2 + 3.2 && sp < 5) {
      tp = dk.p;
      mode = 'deck';
    } else {
      const fy = floorY(sx, sz),
        wy = waterY(sx, sz, S.t);
      if (fy > wy - 0.35 && sx < MAP.shoreX + 4) {
        tp = new THREE.Vector3(sx, Math.max(fy, p.g.physics.groundY(sx, sz, fy + 3)) + 0.03, sz);
        mode = 'land';
      } else if (HX.water && HX.water.surfaceY) {
        tp = new THREE.Vector3(sx, wy - 1.1, sz);
      } else {
        tp = deckPoint(sx, sz).p;
        mode = 'deck';
        if (g.hud && g.hud.help) {
          g.hud.help("Swimming isn't available here, so you climb out at the marina.", 4);
        }
      }
    }
    const land = tp && mode !== 'water', hd = b.yaw + (mode === 'deck' ? 0 : (side * Math.PI) / 2);
    if (land) {
      p.hopOff(tp, hd);
    } else {
      g.engine.scene.add(c.root);
    }
    if (c.stopGesture) {
      c.stopGesture(0.2);
    }
    c.drive = null;
    p.craft = null;
    b.driver = null;
    b.thr = 0;
    b.steer = 0;
    b.abT = 0;
    p.collider.setEnabled(true);
    p.state = 'foot';
    if (!land) {
      p.teleport(tp, hd);
    }
    p.vel.set(0, 0, 0);
    if (mode === 'water') {
      const sw = HX.swim;
      try {
        if (sw && typeof sw.start === 'function') {
          sw.start(p);
        }
        if (sw && typeof sw.enter === 'function') {
          sw.enter(p);
        }
      } catch (e) {
        console.error(e);
      }
    }
    const sl = S.slots[b.id];
    if (Math.hypot(b.x - sl.x, b.z - sl.z) < 8 && sp < 4) {
      b.moored = true;
    }
    g.cam.wasCar = true;
    g.cam.carInit = false;
    S.enterT = -1;
    for (const f of HX.exit) {
      try {
        f(g, b, 'boat', mode);
      } catch (e) {
        console.error(e);
      }
    }
    return mode;
  }
  function detach(p) {
    const b = p.craft;
    if (!b || !b.isBoat) {
      return;
    }
    const c = p.c;
    if (c.root.parent !== g.engine.scene) {
      c.root.updateMatrixWorld(true);
      g.engine.scene.attach(c.root);
      c.root.rotation.set(0, b.yaw, 0);
      c.heading = b.yaw;
    }
    c.drive = null;
    b.driver = null;
    b.thr = 0;
    b.steer = 0;
    p.craft = null;
    S.enterT = -1;
  }
  function pIn(p, dt, inp, cam) {
    if (!S) {
      return false;
    }
    const ex = inp.hit('f') || inp.hit('e') || inp.hit('enter');
    if (p.craft && p.craft.isBoat) {
      const b = p.craft;
      if (p.state !== 'craft') {
        return false;
      }
      let th =
        (inp.down('w') || inp.down('arrowup') || inp.down('gas') ? 1 : 0) - (inp.down('s') || inp.down('arrowdown') || inp.down('brake') ? 1 : 0);
      if (inp.touch.active && Math.abs(inp.touch.my) > 0.15) {
        th = clamp(th + inp.touch.my, -1, 1);
      }
      let st = (inp.down('a') || inp.down('arrowleft') ? 1 : 0) - (inp.down('d') || inp.down('arrowright') ? 1 : 0);
      if (inp.touch.active) {
        st = clamp(st - inp.touch.mx, -1, 1);
      }
      if (S.enterT < 0.55) {
        th = 0;
        st = 0;
      }
      if (b.out > 0 || (b.back && b.out > -90)) { // turned back
        if (!b.back) { b.back = 1; g.hud.subtitle('<b>End of the coastal waters.</b> A storm is coming in, your boat turns back.', 5); }
        const e = angWrap(Math.atan2((SEA.x0 + SEA.x1) / 2 - b.x, (SEA.z0 + SEA.z1) / 2 - b.z) - b.yaw);
        st = clamp(e * 1.6, -1, 1); th = Math.abs(e) > 1.2 ? 0.55 : 0.85;
      } else b.back = 0;
      b.thr = damp(b.thr, th, th === 0 ? 5 : Math.sign(th) !== Math.sign(b.thr) ? 6 : 2.6, dt);
      b.steer = damp(b.steer, st, st === 0 ? 6 : 4, dt);
      S.horn = inp.down('h') || inp.down('horn');
      if (ex && S.enterT >= 0.55) {
        exitBoat(p, 'key');
      }
      return true;
    }
    if (ex && (p.state === 'foot' || p.state === 'swim') && p.state !== 'craft') {
      const n = nearest(p, 1.9);
      if (!n) {
        return false;
      }
      const car = g.vehicles.nearest(p.renderPos, 2.6, e => !e.dead && e.driver !== p);
      if (car && n.d > 0.6) {
        return false;
      }
      if (p.state === 'swim' && HX.swim && typeof HX.swim.stop === 'function') {
        try {
          HX.swim.stop(p);
        } catch (e) {
          console.error(e);
        }
      }
      enterBoat(p, n.b);
      return true;
    }
    return false;
  }
  function pPhys(p, dt) {
    return !!(S && p.craft && p.craft.isBoat && p.state === 'craft');
  }
  function pUpd(p, dt, alpha) {
    if (!S) {
      return false;
    }
    render(g.physics.alpha);
    if (!(p.craft && p.craft.isBoat)) {
      return false;
    }
    if (p.state !== 'craft') {
      detach(p);
      return false;
    }
    const b = p.craft,
      c = p.c;
    if (S.enterT >= 0 && S.enterT < 0.55) {
      S.enterT += dt;
      const sp = b.group.localToWorld(new THREE.Vector3(...b.kit.seat)),
        q = smooth(0, 0.5, S.enterT);
      V1.lerpVectors(S.enterFrom, sp, q);
      V1.y += Math.sin(Math.PI * q) * 0.55 - 0.85 * q;
      p.renderPos.copy(V1);
      c.root.position.copy(V1);
      const hd = Math.atan2(sp.x - S.enterFrom.x, sp.z - S.enterFrom.z);
      p.heading = angDamp(p.heading, S.enterT < 0.35 ? hd : b.ryaw, 10, dt);
      c.root.rotation.y = p.heading;
      c.heading = p.heading;
      c.speed = S.enterT < 0.4 ? 2.4 : 0;
      if (S.enterT >= 0.3) {
        // the last step: over the side and into the seat (game/player.js), while the boat already answers
        S.seatC = null;
        p.settleIn(b.group, 0.4);
      } else {
        return true;
      }
    }
    if (S.seatC !== c) {
      const kt = b.kit;
      p.seatIn({
        group: b.group,
        model: {
          seatX: kt.seat[0],
          seatY: kt.seat[1],
          seatZ: kt.seat[2],
        },
        T: {},
      });
      S.seatC = c;
      S.enterT = 0.55;
    }
    c.drive = grips(b);
    c.speed = 0;
    p.renderPos.set(b.rx, b.ry, b.rz);
    p.curP.copy(p.renderPos);
    p.prevP.copy(p.renderPos);
    p.heading = b.ryaw;
    return true;
  }
  function cam(cc, dt, p, inp) {
    if (!S || !(p.craft && p.craft.isBoat && p.state === 'craft')) {
      return false;
    }
    const b = p.craft,
      k = b.k,
      C = cc.cam,
      sp = Math.hypot(b.vx, b.vz),
      u = b.vx * Math.sin(b.yaw) + b.vz * Math.cos(b.yaw);
    cc.wasCar = true;
    cc.carInit = false;
    let lead = b.ryaw;
    if (sp > 3 && u > 0) {
      lead = b.ryaw + angWrap(Math.atan2(b.vx, b.vz) - b.ryaw) * 0.4;
    }
    if (cc.lastLook > 1 && (sp > 1.5 || cc.lastLook > 3)) {
      cc.yaw = angDamp(cc.yaw, lead, sp > 12 ? 2.5 : 1.7, dt);
      cc.pitch = damp(cc.pitch, cc.carMode === 1 ? 0.2 : 0.12, 2, dt);
    }
    cc.fovTarget = cc.baseFov + clamp((sp - 8) * 0.36, 0, 12);
    if (cc.carMode === 2) {
      const kt = b.kit,
        e = b.group.localToWorld(V1.set(kt.seat[0], kt.seat[1] + (kt.bars ? 0.78 : 0.62), kt.seat[2] + 0.06)); // through the windscreen: its frame stood across the horizon
      C.position.copy(e);
      const f = new THREE.Vector3(0, 0, 1).applyQuaternion(b.group.quaternion);
      f.y *= 0.4;
      const lk = cc.lastLook < 1.5 ? angWrap(cc.yaw - b.ryaw) : 0;
      f.applyAxisAngle(V2.set(0, 1, 0), lk);
      C.lookAt(
        V3b.copy(e)
          .addScaledVector(f, 10)
          .add(V2.set(0, -cc.pitch * 3 - 1.1, 0)),
      );
      cc.close = true; // hands and wheel are nearer than the usual 30 cm
      S.camInit = 0;
      return true;
    }
    const D = (cc.carMode === 1 ? k.camD * 1.45 : k.camD) + clamp(sp * 0.03, 0, 1.4) - (b.len > 9 ? 0 : clamp(b.thr * 0.5, 0, 0.5)),
      tg = V1.set(b.rx, b.ry + k.tgtH, b.rz),
      d = cc.forwardVec(V2),
      h = V3b.copy(tg).addScaledVector(d, -D);
    const wy = waterY(h.x, h.z, S.t);
    h.y = Math.max(h.y, wy + 0.7, floorY(h.x, h.z) + 0.6);
    const r = inDeck(h.x, h.z, 0.6);
    if (r) {
      h.y = Math.max(h.y, r.top + 0.9);
    }
    if (!S.camInit) {
      S.cp = C.position.clone();
      S.camInit = 1;
      S.cT = C.position.distanceToSquared(h) > 900 ? 1 : 0;
      S.c0 = C.position.clone();
    }
    const ax = Math.exp(-12 * dt);
    S.cp.x = h.x + (S.cp.x - h.x) * ax;
    S.cp.z = h.z + (S.cp.z - h.z) * ax;
    S.cp.y = damp(S.cp.y, h.y, 6, dt);
    if (S.cp.distanceToSquared(h) > 900) {
      S.cp.copy(h);
    }
    const look = V4.copy(tg).addScaledVector(d, 5);
    look.y -= 0.3;
    if (S.cT < 1) {
      S.cT = Math.min(1, S.cT + dt / 0.8);
      const q = S.cT * S.cT * (3 - 2 * S.cT);
      C.position.lerpVectors(S.c0, S.cp, q);
    } else {
      C.position.copy(S.cp);
    }
    C.lookAt(look);
    S.roll = damp(S.roll || 0, clamp(b.bank * 0.3, -0.1, 0.1), 5, dt); // the picture leans into the turn, and shakes a little at speed
    const j = smooth(14, 40, sp) * 0.0045 * Math.min(1, b.wet);
    C.rotateZ(-S.roll + Math.sin(S.t * 31) * j);
    C.rotateX(Math.sin(S.t * 37 + 1) * j);
    return true;
  }
  function initWake() {
    const n = phone() ? 240 : 620,
      pos = new Float32Array(n * 4 * 3),
      dir = new Float32Array(n * 4 * 4),
      inf = new Float32Array(n * 4 * 2),
      idx = new Uint16Array(n * 6);
    for (let i = 0; i < n; i++) {
      const o = i * 4;
      idx.set([o, o + 1, o + 2, o + 1, o + 3, o + 2], i * 6);
    }
    const G = new THREE.BufferGeometry();
    G.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(35048));
    G.setAttribute('aDir', new THREE.BufferAttribute(dir, 4).setUsage(35048));
    G.setAttribute('aInf', new THREE.BufferAttribute(inf, 2).setUsage(35048));
    G.setIndex(new THREE.BufferAttribute(idx, 1));
    const M = new THREE.ShaderMaterial({
      uniforms: {
        uTime: {
          value: 0,
        },
        uLight: {
          value: 1,
        },
      },
      transparent: true,
      side: THREE.DoubleSide, // (the strip faces down: seen from above it was thrown away and nobody ever saw a wake)
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
      // a strip of foam behind every boat: white water where the propeller was, which dies away soon, and the two arms of the bow wave, which spread and last.
      // It lies flat while the sea moves up and down, so it is held towards the camera (same place in the picture) and no wave swallows it
      vertexShader: `attribute vec4 aDir;attribute vec2 aInf;uniform float uTime;varying float vA;varying float vG;varying vec2 vW;varying float vS;
void main(){vG=max(uTime-aInf.x,0.);vec3 p=position;float spr=aDir.w+vG*(0.7+aInf.y*1.5);p.x+=aDir.x*aDir.z*spr;p.z+=aDir.y*aDir.z*spr;
vA=aInf.y*smoothstep(0.,.1,vG+.05);vS=aDir.z;vW=p.xz;vec4 mv=viewMatrix*vec4(p,1.);float l=length(mv.xyz);mv.xyz*=1.-min(.25,1.3/l);gl_Position=projectionMatrix*mv;}`,
      fragmentShader: `${phone() ? '#define LEAN' : ''}
uniform float uLight;uniform float uTime;varying float vA;varying float vG;varying vec2 vW;varying float vS;
float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5);}
float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+1.),f.x),f.y);}
void main(){float e=abs(vS),old=clamp(1.-vG/7.,0.,1.);
#ifdef LEAN
vec2 q=vW;float f1=n(q*1.2+uTime*.1),f2=n(q*3.6-uTime*.07),fo=f1*.55+f2*.45;
#else
vec2 q=vW+.55*vec2(n(vW*.8+3.1),n(vW*.8+17.3));float f1=n(q*1.2+uTime*.1),f2=n(q*3.6-uTime*.07),fo=f1*.46+f2*.32+n(q*9.3)*.22;
#endif
float mid=1.-smoothstep(.1,.78+.5*(f1-.5),e),arm=smoothstep(.52,.86,e)*(1.-smoothstep(.88,1.,e));
float cover=max(mid*(.66*exp(-vG*1.1)+.36*old),arm*.62*pow(old,.8));
float a=vA*smoothstep(1.-cover,1.42-cover,fo+.06)*smoothstep(0.,.35,cover);if(a<.01)discard;gl_FragColor=vec4(mix(vec3(.5,.76,.8),vec3(1.06,1.1,1.1),smoothstep(.1,.7,a))*(.74+.42*f2)*uLight,a*.92);}`,
    });
    const mesh = new THREE.Mesh(G, M);
    mesh.frustumCulled = false;
    mesh.renderOrder = 1;
    S.root.add(mesh);
    S.wake = {
      n,
      pos,
      dir,
      inf,
      G,
      M,
      i: 0,
      dirty: 0,
    };
  }
  function wakeSeg(b, t) {
    const W = S.wake;
    if (!W) {
      return;
    }
    const s = Math.sin(b.yaw),
      c = Math.cos(b.yaw),
      bx = b.x - s * b.len * 0.45,
      bz = b.z - c * b.len * 0.45,
      last = b.wk;
    const sp = Math.hypot(b.vx, b.vz),
      inten = clamp(sp / 14, 0, 1) * 0.9 + 0.1 * Math.abs(b.thr);
    if (!last || Math.hypot(bx - last.x, bz - last.z) > 4) {
      b.wk = {
        x: bx,
        z: bz,
        t,
        i: inten,
        w: b.beam * 0.35,
        c,
        s,
        y: waterBase(bx, bz).y + 0.03,
      };
      return;
    }
    if (Math.hypot(bx - last.x, bz - last.z) < (phone() ? 1.6 : 1.1)) {
      return;
    }
    const y = waterBase(bx, bz).y + 0.03,
      i = W.i;
    W.i = (W.i + 1) % W.n;
    const o = i * 4;
    const seg = (k, x, z, tt, ii, w, sd, c, s, y) => {
      const q = o + k;
      W.pos[q * 3] = x;
      W.pos[q * 3 + 1] = y;
      W.pos[q * 3 + 2] = z;
      W.dir[q * 4] = c;
      W.dir[q * 4 + 1] = -s;
      W.dir[q * 4 + 2] = sd;
      W.dir[q * 4 + 3] = w;
      W.inf[q * 2] = tt;
      W.inf[q * 2 + 1] = ii;
    };
    const w0 = b.beam * 0.35;
    seg(0, last.x, last.z, last.t, last.i, last.w, -1, last.c, last.s, last.y);
    seg(1, last.x, last.z, last.t, last.i, last.w, 1, last.c, last.s, last.y);
    seg(2, bx, bz, t, inten, w0, -1, c, s, y);
    seg(3, bx, bz, t, inten, w0, 1, c, s, y);
    W.dirty = 1;
    b.wk = {
      x: bx,
      z: bz,
      t,
      i: inten,
      w: w0,
      c,
      s,
      y,
    };
  }
  function spray(b, dt) {
    const F = g.fx && g.fx.smoke;
    if (!F) {
      return;
    }
    const sp = Math.hypot(b.vx, b.vz);
    if (sp < 2.5 || b.wet < 0.5 || b.sunk) {
      return;
    }
    const ph = phone(),
      s = Math.sin(b.yaw),
      c = Math.cos(b.yaw),
      wy = waterBase(b.x, b.z).y;
    const way = () => { const q = Math.random() * dt; return V4.set(-b.vx * q, 0, -b.vz * q); }; // somewhere on the way since the last picture, or the drops stand on the water like a string of beads
    const rate = (ph ? 0.5 : 1) * (sp / b.k.vmax) * (b.k.jet ? 170 : 150) * (0.4 + 0.6 * b.p);
    b.sprayA += rate * dt;
    while (b.sprayA >= 1) {
      b.sprayA -= 1;
      const r = Math.random,
        side = r() < 0.5 ? -1 : 1,
        fz = b.len * (0.02 + 0.28 * r()), out = side * (1.5 + sp * 0.12) * (0.35 + 1.1 * r()),
        lx = side * b.beam * 0.5;
      const P = V1.set(b.x + s * fz + c * lx, wy + 0.05, b.z + c * fz - s * lx),
        vel = V2.set(c * out + b.vx * (0.3 + 0.4 * r()), 0.5 + sp * 0.11 * r(), -s * out + b.vz * (0.3 + 0.4 * r()));
      F.emit(P.add(way()), vel, 0.7 + 0.5 * r(), 0.07 + 0.16 * r(), 1.4, [0.95, 0.975, 0.99, 0.5], [0.93, 0.96, 0.98, 0], 1.2, 7);
    }
    const tw = Math.abs(b.yr) * sp;
    if (tw > 5 && Math.random() < (ph ? 0.4 : 0.9)) {
      const side = b.yr > 0 ? -1 : 1,
        P = V1.set(b.x - s * b.len * 0.3 + c * side * b.beam * 0.55, wy + 0.1, b.z - c * b.len * 0.3 - s * side * b.beam * 0.55);
      F.emit(
        P.add(way()),
        V2.set(c * side * sp * 0.35, 1.6 + Math.random(), -s * side * sp * 0.35),
        0.9,
        0.12 + 0.26 * Math.random(),
        2.2,
        [0.94, 0.96, 0.98, 0.32],
        [0.9, 0.93, 0.96, 0],
        1.4,
        6,
      );
    }
    if (b.thr > 0.4 && sp > 5 && Math.random() < (ph ? 0.35 : 0.8)) {
      const P = V1.set(b.x - s * b.len * 0.55, wy + 0.15, b.z - c * b.len * 0.55);
      P.x += c * (Math.random() - 0.5) * b.beam * 0.5; P.z -= s * (Math.random() - 0.5) * b.beam * 0.5;
      F.emit(
        P.add(way()),
        V2.set(
          -s * 2 + b.vx * 0.4 + (Math.random() - 0.5),
          1.8 + Math.random() * 2.2 * (b.k.jet ? 1.5 : 1),
          -c * 2 + b.vz * 0.4 + (Math.random() - 0.5),
        ),
        0.8,
        0.4,
        1.8,
        [0.96, 0.98, 0.99, 0.6],
        [0.9, 0.93, 0.96, 0],
        1.3,
        8,
      );
    }
  }
  function burst(b, kind, a) {
    const F = g.fx && g.fx.smoke,
      wy = waterBase(b.x, b.z).y;
    if (F) {
      const n = phone() ? 6 : 14;
      for (let i = 0; i < n * a + 3; i++) {
        const q = Math.random() * TAU,
          r = b.len * 0.3;
        F.emit(
          V1.set(b.x + Math.cos(q) * r, wy + 0.1, b.z + Math.sin(q) * r),
          V2.set(Math.cos(q) * 2.5 * a + b.vx * 0.3, 2 + 3 * a * Math.random(), Math.sin(q) * 2.5 * a + b.vz * 0.3),
          1,
          0.6,
          2,
          [0.93, 0.95, 0.97, 0.4],
          [0.9, 0.93, 0.96, 0],
          1.4,
          7,
        );
      }
    }
    const A = g.audio;
    if (A && A.ctx && !A.paused) {
      if (kind === 'bump' || kind === 'beach') {
        A.play('crash', {
          pos: V1.set(b.x, b.y, b.z),
          vol: 0.35 + 0.5 * a,
        });
      }
      A.play(a > 0.45 ? 'splash_big' : 'splash', { pos: V1.set(b.x, b.y, b.z), vol: 0.4 + 0.6 * a });
    }
    if (b.driver === g.player && kind !== 'slam') {
      g.cam.shake(0.15 + 0.4 * a);
    } else if (b.driver === g.player) {
      g.cam.shake(0.05 + 0.12 * a);
    }
  }
  /* sound: audio/boatvoice.js */
  function updAudio(dt) {
    const A = g.audio, p = g.player, b = p.craft && p.craft.isBoat && p.state === 'craft' ? p.craft : null;
    if (!A || !A.boat) return;
    A.boat.update(dt, b && S.enterT >= 0.55 ? { hz: b.k.hz, thr: Math.abs(b.thr), speed: Math.hypot(b.vx, b.vz), max: b.k.vmax, wet: b.wet, plane: b.p, horn: S.horn } : null);
  }
  function hudEls() {
    const h = g.hud;
    if (!h || !h.el || !h.el.speed) {
      return null;
    }
    if (S.hel) {
      return S.hel;
    }
    const br = h.el.speed.parentNode,
      sp = document.createElement('div');
    sp.className = 'hud-speed';
    sp.style.display = 'none';
    sp.innerHTML = '0<small>KM/H</small>';
    const dm = document.createElement('div');
    dm.className = 'hud-dmg';
    dm.style.display = 'none';
    const di = document.createElement('i');
    dm.appendChild(di);
    br.appendChild(sp);
    br.appendChild(dm);
    return (S.hel = {
      sp,
      dm,
      di,
      k: -1,
    });
  }
  function updHud(dt) {
    const p = g.player,
      b = p.craft && p.craft.isBoat && p.state === 'craft' ? p.craft : null,
      E = hudEls();
    if (E) {
      E.sp.style.display = b ? 'block' : 'none';
      E.dm.style.display = b ? 'block' : 'none';
      if (b) {
        const k = Math.round(Math.hypot(b.vx, b.vz) * 3.6);
        if (k !== E.k) {
          E.k = k;
          E.sp.firstChild.nodeValue = k;
        }
        E.di.style.width = clamp((b.hp / b.k.hp) * 100, 0, 100) + '%';
        E.di.style.background = b.hp < b.k.hp * 0.3 ? '#e0473a' : '#e8a33d';
      }
    }
    let near = null;
    if ((!b && p.state === 'foot') || p.state === 'swim') {
      const n = nearest(p, 3);
      near = n && n.b;
    }
    S.hintCD -= dt;
    if (near && S.hintCD <= 0 && g.hud && g.hud.help && g.state === 'play') {
      S.hintCD = 25;
      g.hud.help(g.input.touch.active ? `Tap <b>BOAT</b> to drive the <b>${near.name}</b>` : `Press <b>F</b> to drive the <b>${near.name}</b>`, 3.5);
    }
  }
  function tick(G, dt) {
    if (!S) {
      return;
    }
    const p = G.player;
    S.dt = dt;
    if (S.todo.length && (S.todoT -= dt) <= 0 && !(window.__stream && !window.__stream.finished)) {
      S.todoT = 0.12;
      const [id, kind, v, auto] = S.todo.shift(), b = makeBoat(id, kind, v);
      if (auto) { S.autos[id] = auto; b.auto = { ...auto }; b.moored = false; }
      if (kind === 'rib') b.army = 1;
      S.boats.push(b);
    }
    render(G.physics.alpha);
    S.frame++;
    for (const b of S.boats) if (b.auto || b.man) crew(b, (b.x - p.renderPos.x) ** 2 + (b.z - p.renderPos.z) ** 2);
    if (p.craft && p.craft.isBoat && p.state !== 'craft') {
      detach(p);
    }
    for (const q of S.fxQ.splice(0)) {
      burst(q[0], q[1], q[2]);
    }
    const W = S.wake;
    if (W) {
      W.M.uniforms.uTime.value = S.t;
      const fl = G.fx && G.fx.smoke && G.fx.smoke.mat.uniforms.uLight;
      W.M.uniforms.uLight.value = fl ? Math.max(0.25, fl.value) : 1;
    }
    for (const b of S.boats) {
      if (b.sunk) {
        if (b.sinkT > 9) {
          const sl = S.slots[b.id];
          if (p.renderPos.distanceTo(V1.set(sl.x, 0, sl.z)) > 45 && p.renderPos.distanceTo(V1.set(b.x, 0, b.z)) > 30) {
            respawn(b);
          }
        }
        continue;
      }
      const sp = Math.hypot(b.vx, b.vz);
      if (sp > 1.5 && b.wet > 0.4) {
        wakeSeg(b, S.t);
      } else {
        b.wk = null;
      }
      if (p.renderPos.distanceToSquared(V1.set(b.x, b.y, b.z)) < 160 * 160) {
        spray(b, dt);
      }
      if (!b.driver && !b.moored && !b.auto) {
        const sl = S.slots[b.id],
          ds = Math.hypot(b.x - sl.x, b.z - sl.z);
        if (ds < 5 && sp < 2) {
          b.moored = true;
          b.abT = 0;
        } else if (ds > 40) {
          b.abT += dt;
          if (b.abT > 45 && p.renderPos.distanceTo(V1.set(b.x, b.y, b.z)) > 120 && p.renderPos.distanceTo(V1.set(sl.x, 0, sl.z)) > 45) {
            respawn(b);
          }
        }
      }
    }
    if (W && W.dirty) {
      W.dirty = 0;
      for (const a of ['position', 'aDir', 'aInf']) {
        W.G.attributes[a].needsUpdate = true;
      }
    }
    updAudio(dt);
    updHud(dt);
  }
  function boot(G) {
    g = G;
    const BK = BOATKIT;
    S = {
      BK,
      boats: [],
      rects: [],
      cols: [],
      fxQ: [],
      t: 0,
      frame: 0,
      rf: -1,
      men: 0,
      enterT: -1,
      hintCD: 0,
      todo: [],
      autos: {},
      todoT: 1.5,
      root: new THREE.Group(),
    };
    S.root.name = 'marina';
    G.engine.scene.add(S.root);
    S.Zm = pickZ();
    S.y0 = floorY(RX0, S.Zm);
    const Zm = S.Zm;
    S.rects.push(
      {
        x0: PX0,
        x1: PX1,
        z0: Zm - PW,
        z1: Zm + PW,
        top: DECK,
      },
      {
        x0: PX1,
        x1: TX1,
        z0: Zm - TW,
        z1: Zm + TW,
        top: DECK,
      },
    );
    S.slots = {};
    for (const id in KD) {
      if (!KD[id].slot) continue;
      const sl = KD[id].slot,
        bm = KD[id].beam;
      S.slots[id] = {
        x: TX1 + 0.3 + bm / 2,
        z: Zm + sl[0],
        yaw: sl[1] > 0 ? 0 : Math.PI,
      };
    }
    const W = G.world,
      mk = o => {
        const m = new THREE.MeshStandardMaterial(o);
        W.setupMaterial(m);
        return m;
      };
    S.mats = {
      boat: mk({
        vertexColors: true,
        roughness: 0.38,
        metalness: 0.04,
      }),
      wood: mk({
        vertexColors: true,
        roughness: 0.9,
        metalness: 0,
      }),
      glass: mk({
        color: new THREE.Color(0.55, 0.68, 0.76),
        roughness: 0.05,
        metalness: 0.3,
        transparent: true,
        opacity: 0.42,
        depthWrite: false,
      }),
    };
    buildMarina();
    addColliders();
    for (const id in KD) {
      if (KD[id].slot) S.boats.push(makeBoat(id));
    }
    for (const j of JETTIES) {
      const h = j.w / 2, alongX = j.z0 === j.z1;
      S.rects.push({ x0: Math.min(j.x0, j.x1) - (alongX ? 0 : h), x1: Math.max(j.x0, j.x1) + (alongX ? 0 : h), z0: Math.min(j.z0, j.z1) - (alongX ? h : 0), z1: Math.max(j.z0, j.z1) + (alongX ? h : 0), top: DECK_Y });
    }
    const inner = PX1 - 0.3;
    const all = [['jet', inner - KD.jet.beam / 2, Zm + 13, 0, 2], ['skiff', inner - KD.skiff.beam / 2, Zm - 12, Math.PI, 1], ...BERTHS];
    all.forEach(([kind, x, z, yaw, v], i) => {
      const id = 'berth' + i;
      S.slots[id] = { x, z, yaw };
      S.todo.push([id, kind, v]);
    });
    if (!phone()) CRUISES.forEach(([kind, v, power, way], i) => {
      const id = 'cruise' + i;
      S.slots[id] = { x: way[0][0], z: way[0][1], yaw: Math.atan2(way[1][0] - way[0][0], way[1][1] - way[0][1]) };
      S.todo.push([id, kind, v, { way, i: 1, power }]);
    });
    S.todo.sort((a, b) => (a[1] + a[2] < b[1] + b[2] ? -1 : 1)); // the same kind one after the other: its shape is built once
    initWake();
    const oe = G.onExplosion;
    if (oe) {
      G.onExplosion = function (e, t, n) {
        const r = oe.apply(this, arguments);
        try {
          const rad = 9 * t;
          for (const b of S.boats) {
            const dx = b.x - e.x,
              dz = b.z - e.z,
              d = Math.hypot(dx, dz, b.y - e.y);
            if (d > rad) {
              continue;
            }
            const o = 1 - d / rad;
            damage(b, 450 * o * (b.k.hp / 1000));
            b.vx += (dx / (d || 1)) * 8 * o;
            b.vz += (dz / (d || 1)) * 8 * o;
            b.vy += 3 * o;
          }
        } catch (x) {
          console.error(x);
        }
        return r;
      };
    }
    const P = G.player,
      od = P.die;
    P.die = function () {
      try {
        if (this.craft && this.craft.isBoat) {
          detach(this);
        }
      } catch (x) {
        console.error(x);
      }
      return od.apply(this, arguments);
    };
    const or = P.respawn;
    if (or) {
      P.respawn = function () {
        try {
          if (this.craft && this.craft.isBoat) {
            detach(this);
          }
        } catch (x) {
          console.error(x);
        }
        return or.apply(this, arguments);
      };
    }
    HX.boat = {
      sys: S,
      boats: S.boats,
      exit: p => exitBoat(p, 'api'),
      near: nearest, // for the sign next to a boat (features/hints.js)
      harbours: HARBOURS,
      home: respawn, // puts a boat back at its place at the jetty
      // a free racer out on the water, with this player at the wheel (cheats)
      launch: (p, x, z, yaw) => {
        const F = S.boats.filter(q => !q.driver && !q.army), b = F.find(q => q.kind === 'race' && q.moored) || F.find(q => q.kind === 'race') || F.find(q => q.kind !== 'yacht');
        if (!b) {
          return null;
        }
        respawn(b);
        Object.assign(b, { x, z, yaw, px: x, pz: z, pyaw: yaw, moored: false, mine: true });
        enterBoat(p, b);
        return b;
      },
      marina: {
        x: (PX0 + TX1) / 2,
        z: Zm,
        deckY: DECK,
      },
    };
  }
  const EK = new Map(),
    safe = (n, f) =>
      function () {
        try {
          return f.apply(this, arguments);
        } catch (e) {
          const k = n + String(e && e.message);
          const c = (EK.get(k) || 0) + 1;
          EK.set(k, c);
          if (c === 1 || c % 600 === 0) {
            console.error('[boat] ' + n + ' error', e);
          }
          return false;
        }
      };
  HX.boot.push(G => {
    try {
      boot(G);
    } catch (e) {
      console.error('boat boot', e);
      S = null;
    }
  });
  HX.sub.push(
    safe('sub', (G, dt) => {
      if (S) {
        sub(G, dt);
      }
    }),
  );
  HX.tick.push(
    safe('tick', (G, dt) => {
      if (S) {
        tick(G, dt);
      }
    }),
  );
  HX.pIn.unshift(safe('in', pIn));
  HX.pPhys.push(safe('phys', pPhys));
  HX.pUpd.unshift(safe('upd', pUpd));
  HX.cam.unshift(safe('cam', cam));
})();
