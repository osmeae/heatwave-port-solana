import * as THREE from 'three';
import { GROUPS, membership } from '../world/physics.js';
import { HWX } from '../core/hooks.js';
import { rng } from '../core/utils.js';
import { letGo } from '../world/geom.js';

(() => {
  /* interiors: underground car park + walk-in shop interiors (lazy-built, baked vertex lighting) */
  const T3 = {
    Geo: THREE.BufferGeometry,
    Attr: THREE.BufferAttribute,
    Mesh: THREE.Mesh,
    Group: THREE.Group,
    Basic: THREE.MeshBasicMaterial,
    Std: THREE.MeshStandardMaterial,
    Tex: THREE.CanvasTexture,
    V3: THREE.Vector3,
  };
  const SG = GROUPS.STATIC,
    YG = membership;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v),
    lerp = (a, b, t) => a + (b - a) * t,
    damp = (a, b, r, dt) => b + (a - b) * Math.exp(-r * dt);
  const IX = (HWX.interiors = {
    tickMax: 0,
    sites: [],
    k: 0,
    zone: null,
    builds: 0,
    disposes: 0,
    live: 0,
    err: null,
    cuts: 0,
    carves: 0,
  });
  /* ---------- mesh builder (world space, per-vertex colour, optional baked light) ---------- */
  class MB {
    constructor(uv) {
      this.p = [];
      this.n = [];
      this.c = [];
      this.i = [];
      this.uv = uv ? [] : null;
    }
    v(x, y, z, n, c, u, w) {
      this.p.push(x, y, z);
      this.n.push(n[0], n[1], n[2]);
      this.c.push(c[0], c[1], c[2]);
      if (this.uv) {
        this.uv.push(u, w);
      }
      return this.p.length / 3 - 1;
    }
    face(o, ax, ay, n, col, step, uvr) {
      const la = Math.hypot(ax[0], ax[1], ax[2]),
        lb = Math.hypot(ay[0], ay[1], ay[2]);
      if (la < 1e-5 || lb < 1e-5) {
        return;
      }
      const nu = step ? Math.max(1, Math.ceil(la / step - 1e-6)) : 1,
        nv = step ? Math.max(1, Math.ceil(lb / step - 1e-6)) : 1;
      const fl = (ax[1] * ay[2] - ax[2] * ay[1]) * n[0] + (ax[2] * ay[0] - ax[0] * ay[2]) * n[1] + (ax[0] * ay[1] - ax[1] * ay[0]) * n[2] < 0,
        b = this.p.length / 3;
      for (let j = 0; j <= nv; j++) {
        for (let i = 0; i <= nu; i++) {
          const u = i / nu,
            w = j / nv;
          this.v(
            o[0] + ax[0] * u + ay[0] * w,
            o[1] + ax[1] * u + ay[1] * w,
            o[2] + ax[2] * u + ay[2] * w,
            n,
            typeof col === 'function' ? col(u, w) : col,
            uvr ? uvr[0] + (uvr[2] - uvr[0]) * u : 0,
            uvr ? uvr[1] + (uvr[3] - uvr[1]) * w : 0,
          );
        }
      }
      for (let j = 0; j < nv; j++) {
        for (let i = 0; i < nu; i++) {
          const a = b + j * (nu + 1) + i,
            c = a + nu + 1;
          if (fl) {
            this.i.push(a, c, a + 1, a + 1, c, c + 1);
          } else {
            this.i.push(a, a + 1, c, a + 1, c + 1, c);
          }
        }
      }
    }
    tri(a, b, c, n, col) {
      const e1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]],
        e2 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]],
        d = (e1[1] * e2[2] - e1[2] * e2[1]) * n[0] + (e1[2] * e2[0] - e1[0] * e2[2]) * n[1] + (e1[0] * e2[1] - e1[1] * e2[0]) * n[2];
      const i0 = this.v(a[0], a[1], a[2], n, col, 0, 0),
        i1 = this.v(b[0], b[1], b[2], n, col, 0, 0),
        i2 = this.v(c[0], c[1], c[2], n, col, 0, 0);
      if (d < 0) {
        this.i.push(i0, i2, i1);
      } else {
        this.i.push(i0, i1, i2);
      }
    }
    box(x0, y0, z0, x1, y1, z1, col, step = 0, skip = 0) {
      const dx = x1 - x0,
        dy = y1 - y0,
        dz = z1 - z0;
      if (!(skip & 1)) {
        this.face([x1, y0, z0], [0, 0, dz], [0, dy, 0], [1, 0, 0], col, step);
      }
      if (!(skip & 2)) {
        this.face([x0, y0, z0], [0, 0, dz], [0, dy, 0], [-1, 0, 0], col, step);
      }
      if (!(skip & 4)) {
        this.face([x0, y1, z0], [dx, 0, 0], [0, 0, dz], [0, 1, 0], col, step);
      }
      if (!(skip & 8)) {
        this.face([x0, y0, z0], [dx, 0, 0], [0, 0, dz], [0, -1, 0], col, step);
      }
      if (!(skip & 16)) {
        this.face([x0, y0, z1], [dx, 0, 0], [0, dy, 0], [0, 0, 1], col, step);
      }
      if (!(skip & 32)) {
        this.face([x0, y0, z0], [dx, 0, 0], [0, dy, 0], [0, 0, -1], col, step);
      }
    }
    cyl(cx, y0, cz, r, h, col, seg = 8, cap = 3) {
      for (let k = 0; k < seg; k++) {
        const a0 = (k / seg) * 6.2832,
          a1 = ((k + 1) / seg) * 6.2832,
          am = (a0 + a1) / 2,
          x0 = cx + Math.cos(a0) * r,
          z0 = cz + Math.sin(a0) * r,
          x1 = cx + Math.cos(a1) * r,
          z1 = cz + Math.sin(a1) * r;
        this.face([x0, y0, z0], [x1 - x0, 0, z1 - z0], [0, h, 0], [Math.cos(am), 0, Math.sin(am)], col, 0);
        if (cap & 1) {
          this.tri([cx, y0 + h, cz], [x0, y0 + h, z0], [x1, y0 + h, z1], [0, 1, 0], col);
        }
        if (cap & 2) {
          this.tri([cx, y0, cz], [x0, y0, z0], [x1, y0, z1], [0, -1, 0], col);
        }
      }
    }
    get empty() {
      return this.i.length === 0;
    }
    geo(lit, nrm) {
      const it = this.bake(lit, nrm);
      let r;
      while (!(r = it.next()).done);
      return r.value;
    }
    *bake(lit, nrm) {
      const N = this.p.length / 3,
        P = new Float32Array(this.p),
        C = new Float32Array(N * 3);
      for (let k = 0; k < N; k++) {
        if (lit && k % 600 === 599) {
          yield;
        }
        let r = this.c[k * 3],
          g = this.c[k * 3 + 1],
          b = this.c[k * 3 + 2];
        if (lit) {
          const m = lit(P[k * 3], P[k * 3 + 1], P[k * 3 + 2], this.n[k * 3], this.n[k * 3 + 1], this.n[k * 3 + 2]);
          r *= m[0];
          g *= m[1];
          b *= m[2];
        }
        C[k * 3] = r;
        C[k * 3 + 1] = g;
        C[k * 3 + 2] = b;
      }
      const G = new T3.Geo();
      G.setAttribute('position', new T3.Attr(P, 3));
      G.setAttribute('color', new T3.Attr(C, 3));
      if (nrm) {
        G.setAttribute('normal', new T3.Attr(new Float32Array(this.n), 3));
      }
      if (this.uv) {
        G.setAttribute('uv', new T3.Attr(new Float32Array(this.uv), 2));
      }
      G.setIndex(new T3.Attr(N > 65535 ? new Uint32Array(this.i) : new Uint16Array(this.i), 1));
      G.computeBoundingSphere();
      G.computeBoundingBox();
      return G;
    }
  }
  /* baked lighting: ambient + wrapped point lights + simple room AO */
  function lighter(o) {
    const out = [0, 0, 0];
    for (const q of o.lights) {
      q.cut = (q.rad * 5) ** 2;
    }
    return (x, y, z, nx, ny, nz) => {
      let r = o.amb[0],
        g = o.amb[1],
        b = o.amb[2];
      for (const q of o.lights) {
        const dx = q.x - x,
          dy = q.y - y,
          dz = q.z - z,
          d2 = dx * dx + dy * dy + dz * dz;
        if (d2 > q.cut) {
          continue;
        }
        const d = Math.sqrt(d2) + 1e-4;
        let nd = ((dx * nx + dy * ny + dz * nz) / d + 0.3) / 1.3;
        if (nd <= 0) {
          continue;
        }
        const a = (q.i * nd) / (1 + d2 / (q.rad * q.rad));
        r += q.r * a;
        g += q.g * a;
        b += q.b * a;
      }
      const f = o.ao ? o.ao(x, y, z, nx, ny, nz) : 1;
      out[0] = r * f;
      out[1] = g * f;
      out[2] = b * f;
      return out;
    };
  }
  function roomAO(R, blk) {
    return (x, y, z, nx, ny, nz) => {
      let f = 1;
      const dw = Math.max(0, Math.min(x - R.x0, R.x1 - x, z - R.z0, R.z1 - z));
      if (ny > 0.5) {
        if (y < R.y0 + 0.06) {
          f *= 1 - 0.34 * Math.exp(-dw / 0.45);
          for (const b of blk) {
            const ex = Math.max(b[0] - x, 0, x - b[3]),
              ez = Math.max(b[2] - z, 0, z - b[5]),
              e = Math.hypot(ex, ez);
            if (e < 0.55) {
              f *= lerp(b[6] ?? 0.42, 1, e / 0.55);
            }
          }
        }
      } else if (ny < -0.5) {
        f *= 1 - 0.25 * Math.exp(-dw / 0.6);
      } else {
        f *= (1 - 0.3 * Math.exp(-Math.max(0, y - R.y0) / 0.35)) * (1 - 0.12 * Math.exp(-Math.max(0, R.y1 - y) / 0.3));
      }
      return f;
    };
  }
  /* ---------- shared materials + sign atlas (created on first use) ---------- */
  let MAT = null;
  const AT = {};
  function atlas() {
    const cv = document.createElement('canvas');
    cv.width = 512;
    cv.height = 512;
    const x = cv.getContext('2d');
    const E = [
      [0, 0, 'FRUTERIA', '#1f7a3a', '#fff7d6'],
      [0, 1, 'OPEN', '#1a0a0a', '#ff4a3a'],
      [1, 0, 'DINER', '#b3171d', '#fff3d1'],
      [1, 1, 'GYM', '#141414', '#ffd21f'],
      [2, 2, 'HOTEL MIRADOR', '#2a1b10', '#f3cf7a'],
      [3, 2, 'P  PARKING', '#1d4fb3', '#ffffff'],
      [4, 0, 'EXIT', '#13843a', '#ffffff'],
      [4, 1, 'LEVEL -1', '#20242a', '#ffffff'],
      [5, 2, 'ENTRANCE  ·  MAX 2.5 m', '#f2c21b', '#111111'],
      [6, 0, 'RECEPTION', '#2a1b10', '#f3cf7a'],
      [6, 1, 'ELEVATORS', '#2a1b10', '#f3cf7a'],
      [7, 0, 'EXIT ONLY', '#b3171d', '#ffffff'],
      [7, 1, 'FRESH FRUIT', '#f2f0e6', '#1f7a3a'],
      ...(IX.moreSigns || []),
    ];
    for (const [r, h, t, bg, fg] of E) {
      const x0 = h === 2 ? 0 : h * 256,
        w = h === 2 ? 512 : 256;
      try {
        x.fillStyle = bg;
        x.fillRect(x0, r * 32, w, 32);
        x.fillStyle = fg;
        x.font = 'bold 22px Arial,Helvetica,sans-serif';
        x.textAlign = 'center';
        x.textBaseline = 'middle';
        x.fillText(t, x0 + w / 2, r * 32 + 17);
      } catch {}
      AT[t] = [x0 / 512, 1 - ((r + 1) * 32) / 512, (x0 + w) / 512, 1 - (r * 32) / 512];
    }
    IX.atlasE = E;
    IX.AT = AT;
    const tx = new T3.Tex(cv);
    tx.colorSpace = 'srgb';
    tx.anisotropy = 2;
    return tx;
  }
  function mats(g) {
    if (MAT) {
      return MAT;
    }
    const tx = atlas();
    MAT = {
      base: new T3.Basic({
        vertexColors: true,
      }),
      glow: new T3.Basic({
        vertexColors: true,
      }),
      glass: new T3.Basic({
        color: 0x8fb8cc,
        transparent: true,
        opacity: 0.3,
        depthWrite: false,
      }),
      signI: new T3.Basic({
        map: tx,
      }),
      signX: new T3.Basic({
        map: tx,
      }),
      dark: new T3.Basic({
        color: 0x050607,
      }),
      ext: new T3.Std({
        vertexColors: true,
        roughness: 0.9,
        metalness: 0,
      }),
    };
    try {
      g.world.setupMaterial(MAT.ext);
    } catch {}
    return MAT;
  }
  function mesh(G, m, ro) {
    const M = new T3.Mesh(G, m);
    M.matrixAutoUpdate = false;
    M.updateMatrix();
    M.userData.hwx = 1;
    if (m === MAT.ext) {
      M.receiveShadow = true;
    }
    if (ro != null) {
      M.renderOrder = ro;
    }
    return M;
  }
  function signQuad(mb, c, n, w, h, key) {
    const uv = AT[key];
    if (!uv) {
      return;
    }
    const r = [n[2], 0, -n[0]];
    mb.face([c[0] - (r[0] * w) / 2, c[1] - h / 2, c[2] - (r[2] * w) / 2], [r[0] * w, 0, r[2] * w], [0, h, 0], n, [1, 1, 1], 0, uv);
  }
  /* ---------- geometry cutting (removes city triangles inside boxes, splits the ones that cross) ---------- */
  function clipPoly(P, ax, v, keepLess) {
    const o = [];
    for (let i = 0; i < P.length; i++) {
      const a = P[i],
        b = P[(i + 1) % P.length],
        da = keepLess ? v - a.p[ax] : a.p[ax] - v,
        db = keepLess ? v - b.p[ax] : b.p[ax] - v;
      if (da >= 0) {
        o.push(a);
      }
      if (da >= 0 !== db >= 0) {
        const t = da / (da - db);
        o.push({
          p: [a.p[0] + (b.p[0] - a.p[0]) * t, a.p[1] + (b.p[1] - a.p[1]) * t, a.p[2] + (b.p[2] - a.p[2]) * t],
          w: [a.w[0] + (b.w[0] - a.w[0]) * t, a.w[1] + (b.w[1] - a.w[1]) * t, a.w[2] + (b.w[2] - a.w[2]) * t],
        });
      }
    }
    return o;
  }
  function cutCity(g, boxes) {
    const grp = g.world.group,
      t0 = performance.now();
    let n = 0;
    grp.traverse(m => {
      if (!m.isMesh || m.isInstancedMesh || m.isSkinnedMesh || m.userData.hwx) {
        return;
      }
      const G = m.geometry;
      if (!G || !G.index || !G.attributes.position) {
        return;
      }
      m.updateMatrixWorld();
      const E = m.matrixWorld.elements;
      if (
        Math.abs(E[0] - 1) +
          Math.abs(E[5] - 1) +
          Math.abs(E[10] - 1) +
          Math.abs(E[1]) +
          Math.abs(E[2]) +
          Math.abs(E[4]) +
          Math.abs(E[6]) +
          Math.abs(E[8]) +
          Math.abs(E[9]) >
        1e-6
      ) {
        return;
      }
      if (!G.boundingBox) {
        G.computeBoundingBox();
      }
      const bb = G.boundingBox,
        ox = E[12],
        oy = E[13],
        oz = E[14];
      const bs = boxes
        .filter(
          b =>
            (!b.keys || b.keys.includes(m.userData.key)) &&
            b.x1 - ox > bb.min.x &&
            b.x0 - ox < bb.max.x &&
            b.y1 - oy > bb.min.y &&
            b.y0 - oy < bb.max.y &&
            b.z1 - oz > bb.min.z &&
            b.z0 - oz < bb.max.z,
        )
        .map(b => [b.x0 - ox, b.y0 - oy, b.z0 - oz, b.x1 - ox, b.y1 - oy, b.z1 - oz]);
      if (!bs.length) {
        return;
      }
      const pa = G.attributes.position.array,
        ix = G.index.array,
        names = Object.keys(G.attributes),
        A = names.map(k => G.attributes[k]);
      const N0 = G.attributes.position.count,
        nv = names.map(() => []),
        ni = [];
      let vc = N0,
        changed = false;
      const emit = (i0, i1, i2, w) => {
        for (let k = 0; k < A.length; k++) {
          const a = A[k],
            s = a.itemSize,
            r = a.array;
          for (let c = 0; c < s; c++) {
            let x = r[i0 * s + c] * w[0] + r[i1 * s + c] * w[1] + r[i2 * s + c] * w[2];
            if (!(r instanceof Float32Array)) {
              x = Math.round(x);
            }
            nv[k].push(x);
          }
        }
        return vc++;
      };
      for (let t = 0; t < ix.length; t += 3) {
        const i0 = ix[t],
          i1 = ix[t + 1],
          i2 = ix[t + 2],
          a0 = i0 * 3,
          a1 = i1 * 3,
          a2 = i2 * 3;
        const xa = Math.min(pa[a0], pa[a1], pa[a2]),
          xb = Math.max(pa[a0], pa[a1], pa[a2]),
          ya = Math.min(pa[a0 + 1], pa[a1 + 1], pa[a2 + 1]),
          yb = Math.max(pa[a0 + 1], pa[a1 + 1], pa[a2 + 1]),
          za = Math.min(pa[a0 + 2], pa[a1 + 2], pa[a2 + 2]),
          zb = Math.max(pa[a0 + 2], pa[a1 + 2], pa[a2 + 2]);
        let hit = null;
        for (const b of bs) {
          if (xb > b[0] && xa < b[3] && yb > b[1] && ya < b[4] && zb > b[2] && za < b[5]) {
            (hit || (hit = [])).push(b);
          }
        }
        if (!hit) {
          ni.push(i0, i1, i2);
          continue;
        }
        changed = true;
        const V = [
          [pa[a0], pa[a0 + 1], pa[a0 + 2]],
          [pa[a1], pa[a1 + 1], pa[a1 + 2]],
          [pa[a2], pa[a2 + 1], pa[a2 + 2]],
        ];
        let pieces = [
          [
            {
              p: V[0],
              w: [1, 0, 0],
            },
            {
              p: V[1],
              w: [0, 1, 0],
            },
            {
              p: V[2],
              w: [0, 0, 1],
            },
          ],
        ];
        for (const b of hit) {
          const nx = [];
          for (let P of pieces) {
            for (let ax = 0; ax < 3; ax++) {
              const lo = clipPoly(P, ax, b[ax], true);
              if (lo.length > 2) {
                nx.push(lo);
              }
              P = clipPoly(P, ax, b[ax], false);
              if (P.length < 3) {
                break;
              }
              const hi = clipPoly(P, ax, b[ax + 3], false);
              if (hi.length > 2) {
                nx.push(hi);
              }
              P = clipPoly(P, ax, b[ax + 3], true);
              if (P.length < 3) {
                break;
              }
            }
          }
          pieces = nx;
        }
        for (const P of pieces) {
          for (let k = 1; k + 1 < P.length; k++) {
            const a = P[0].p,
              bq = P[k].p,
              c = P[k + 1].p,
              cr = [
                (bq[1] - a[1]) * (c[2] - a[2]) - (bq[2] - a[2]) * (c[1] - a[1]),
                (bq[2] - a[2]) * (c[0] - a[0]) - (bq[0] - a[0]) * (c[2] - a[2]),
                (bq[0] - a[0]) * (c[1] - a[1]) - (bq[1] - a[1]) * (c[0] - a[0]),
              ];
            if (Math.hypot(cr[0], cr[1], cr[2]) < 1e-7) {
              continue;
            }
            ni.push(emit(i0, i1, i2, P[0].w), emit(i0, i1, i2, P[k].w), emit(i0, i1, i2, P[k + 1].w));
          }
        }
      }
      if (!changed) {
        return;
      }
      const NG = new T3.Geo();
      names.forEach((k, j) => {
        const a = A[j];
        const arr = new a.array.constructor(a.array.length + nv[j].length);
        arr.set(a.array);
        arr.set(nv[j], a.array.length);
        const at = new a.constructor(arr, a.itemSize, a.normalized);
        NG.setAttribute(k, at);
      });
      NG.setIndex(new T3.Attr(vc > 65535 ? new Uint32Array(ni) : new Uint16Array(ni), 1));
      for (const gr of G.groups) {
        NG.addGroup(gr.start, gr.count, gr.materialIndex);
      }
      NG.computeBoundingBox();
      NG.computeBoundingSphere();
      m.geometry = letGo(NG);
      G.dispose();
      n++;
    });
    IX.cuts += n;
    IX.cutMs = (IX.cutMs || 0) + performance.now() - t0;
    return n;
  }
  /* ---------- colliders ---------- */
  function P(g) {
    return g.physics;
  }
  let BODY = null;
  function body(g) {
    return BODY || ((BODY = P(g).world.createRigidBody(P(g).R.RigidBodyDesc.fixed())), (IX.bodyH = BODY.handle), BODY);
  }
  function col(g, cx, cy, cz, hx, hy, hz, kind = 'interior', rz = 0, fr = 0.6) {
    const R = P(g).R,
      d = R.ColliderDesc.cuboid(hx, hy, hz).setTranslation(cx, cy, cz);
    if (rz) {
      d.setRotation({
        x: 0,
        y: 0,
        z: Math.sin(rz / 2),
        w: Math.cos(rz / 2),
      });
    }
    d.setFriction(fr).setCollisionGroups(YG(SG, 65535));
    const c = P(g).world.createCollider(d, body(g));
    P(g).handles.set(c.handle, {
      kind,
      static: true,
    });
    return c;
  }
  function colBox(g, x0, y0, z0, x1, y1, z1, kind, fr) {
    return col(
      g,
      (x0 + x1) / 2,
      (y0 + y1) / 2,
      (z0 + z1) / 2,
      Math.max(0.005, (x1 - x0) / 2),
      Math.max(0.005, (y1 - y0) / 2),
      Math.max(0.005, (z1 - z0) / 2),
      kind,
      0,
      fr,
    );
  }
  function slopeCol(g, xa, ya, xb, yb, z0, z1, hy = 0.3, kind = 'ramp') {
    const l = Math.hypot(xb - xa, yb - ya),
      th = Math.atan2(yb - ya, xb - xa),
      mx = (xa + xb) / 2,
      my = (ya + yb) / 2;
    return col(g, mx + Math.sin(th) * hy, my - Math.cos(th) * hy, (z0 + z1) / 2, l / 2 + 0.01, hy, (z1 - z0) / 2, kind, th, 1);
  }
  function carve(g, b, kinds) {
    const W = P(g).world,
      H = P(g).handles,
      hit = [];
    W.forEachCollider(c => {
      const u = H.get(c.handle);
      if (!u || !kinds.includes(u.kind)) {
        return;
      }
      const s = c.shape;
      if (!s || !s.halfExtents) {
        return;
      }
      const q = c.rotation();
      if (Math.abs(q.x) + Math.abs(q.y) + Math.abs(q.z) > 1e-4) {
        return;
      }
      const t = c.translation(),
        h = s.halfExtents,
        a = [t.x - h.x, t.y - h.y, t.z - h.z, t.x + h.x, t.y + h.y, t.z + h.z];
      if (a[3] > b[0] + 1e-4 && a[0] < b[3] - 1e-4 && a[4] > b[1] + 1e-4 && a[1] < b[4] - 1e-4 && a[5] > b[2] + 1e-4 && a[2] < b[5] - 1e-4) {
        hit.push([c, a, u]);
      }
    });
    for (const [c, a, u] of hit) {
      const fr = c.friction(),
        gr = c.collisionGroups(),
        par = c.parent();
      H.delete(c.handle);
      W.removeCollider(c, false);
      IX.carves++;
      const k = [Math.max(a[0], b[0]), Math.max(a[1], b[1]), Math.max(a[2], b[2]), Math.min(a[3], b[3]), Math.min(a[4], b[4]), Math.min(a[5], b[5])],
        ps = [];
      ps.push(
        [a[0], a[1], a[2], k[0], a[4], a[5]],
        [k[3], a[1], a[2], a[3], a[4], a[5]],
        [k[0], a[1], a[2], k[3], a[4], k[2]],
        [k[0], a[1], k[5], k[3], a[4], a[5]],
        [k[0], a[1], k[2], k[3], k[1], k[5]],
        [k[0], k[4], k[2], k[3], a[4], k[5]],
      );
      for (const p of ps) {
        if (p[3] - p[0] < 0.01 || p[4] - p[1] < 0.01 || p[5] - p[2] < 0.01) {
          continue;
        }
        const R = P(g).R,
          d = R.ColliderDesc.cuboid((p[3] - p[0]) / 2, (p[4] - p[1]) / 2, (p[5] - p[2]) / 2).setTranslation(
            (p[0] + p[3]) / 2,
            (p[1] + p[4]) / 2,
            (p[2] + p[5]) / 2,
          );
        d.setFriction(fr).setCollisionGroups(gr);
        const nc = W.createCollider(d, par || body(g));
        H.set(nc.handle, {
          ...u,
        });
      }
    }
    return hit.length;
  }
  /* ---------- colours ---------- */
  const C = {
    white: [0.86, 0.86, 0.84],
    conc: [0.5, 0.5, 0.49],
    concD: [0.36, 0.36, 0.36],
    yel: [0.86, 0.66, 0.1],
    blk: [0.06, 0.06, 0.07],
    red: [0.72, 0.1, 0.1],
    blue: [0.17, 0.33, 0.56],
    green: [0.15, 0.5, 0.25],
    wood: [0.42, 0.25, 0.13],
    woodL: [0.62, 0.44, 0.26],
    metal: [0.6, 0.62, 0.65],
    metalD: [0.18, 0.19, 0.21],
    cream: [0.9, 0.85, 0.72],
    chrome: [0.78, 0.8, 0.84],
  };
  const mix = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
  /* ================= CAR PARK ================= */
  const S0 = 0.16,
    F = -3.6,
    CE = -1,
    GX0 = -249,
    GX1 = -181,
    GZ0 = 53.5,
    GZ1 = 136.5,
    RX0 = -279.8,
    RX1 = -249,
    LR = RX1 - RX0,
    TR = 5,
    MR = (S0 - F) / (LR - TR),
    AX0 = -284.4;
  const RAMPS = [
    {
      z0: 59,
      z1: 66,
      entry: true,
    },
    {
      z0: 124,
      z1: 131,
      entry: false,
    },
  ];
  const yR = s => (s < TR ? S0 - (MR * s * s) / (2 * TR) : s < LR - TR ? S0 - (MR * TR) / 2 - MR * (s - TR) : F + (MR * (LR - s) ** 2) / (2 * TR));
  const PILZ = [71, 87, 103, 119],
    PILX = [-242, -233.9, -225.8, -217.7, -209.6, -201.5, -193.4, -188];
  const AISLES = [62.5, 79, 95, 111, 127.5];
  function bootGarage(g) {
    const lot = (g.city.lots || []).find(
      l =>
        l.type === 'parking' &&
        Math.abs(l.x0 - RX0) < 0.6 &&
        Math.abs(l.z0 - 50.2) < 0.6 &&
        Math.abs(l.x1 + 150.2) < 0.6 &&
        Math.abs(l.z1 - 146.6) < 0.6,
    );
    if (!lot) {
      return null;
    }
    const M = mats(g),
      site = {
        name: 'CAR PARK',
        kind: 'garage',
        icon: 'P',
        col: '#2f6fd6',
        x: -215,
        z: 95,
        cx: -215,
        cz: 95,
        buildR: 150,
        dropR: 200,
        ext: new T3.Group(),
        group: null,
        doors: [],
      };
    /* --- physics --- */
    for (const r of RAMPS) {
      carve(g, [RX0, -3, r.z0, RX1, 2, r.z1], ['ground', 'curb']);
      carve(g, [AX0 - 0.4, 0.001, r.z0 - 1.2, RX0, 2, r.z1 + 1.2], ['curb']);
      slopeCol(g, AX0 - 1, -S0 / 4.6, RX0, S0, r.z0 - 1.2, r.z1 + 1.2, 0.3, 'ramp');
      const N = 16;
      for (let i = 0; i < N; i++) {
        const s0 = (LR * i) / N,
          s1 = (LR * (i + 1)) / N;
        slopeCol(g, RX0 + s0, yR(s0), RX0 + s1, yR(s1), r.z0, r.z1, 0.35, 'ramp');
      }
      colBox(g, RX0, F - 0.4, r.z0 - 0.4, RX1, S0 + 0.9, r.z0, 'building');
      colBox(g, RX0, F - 0.4, r.z1, RX1, S0 + 0.9, r.z1 + 0.4, 'building');
    }
    colBox(g, GX0 - 0.4, F - 0.5, GZ0 - 0.4, GX1 + 0.4, F, GZ1 + 0.4, 'ground', 1);
    colBox(g, GX0 - 0.4, F, GZ0 - 0.4, GX0, CE, 59, 'building');
    colBox(g, GX0 - 0.4, F, 66, GX0, CE, 124, 'building');
    colBox(g, GX0 - 0.4, F, 131, GX0, CE, GZ1 + 0.4, 'building');
    colBox(g, GX1, F, GZ0 - 0.4, GX1 + 0.4, CE, GZ1 + 0.4, 'building');
    colBox(g, GX0, F, GZ0 - 0.4, GX1, CE, GZ0, 'building');
    colBox(g, GX0, F, GZ1, GX1, CE, GZ1 + 0.4, 'building');
    for (const r of RAMPS) {
      colBox(g, GX0, S0 - 0.02, r.z0, GX0 + 0.4, S0 + 0.9, r.z1, 'building');
    }
    for (const z of PILZ) {
      for (const x of PILX) {
        colBox(g, x - 0.3, F, z - 0.3, x + 0.3, CE, z + 0.3, 'building');
      }
    }
    /* --- city visuals: holes for ramps and driveway aprons --- */
    const cuts = [];
    for (const r of RAMPS) {
      cuts.push(
        {
          x0: RX0,
          x1: RX1,
          y0: -0.3,
          y1: 0.6,
          z0: r.z0,
          z1: r.z1,
        },
        {
          x0: AX0 - 0.25,
          x1: RX0 + 0.02,
          y0: 0.02,
          y1: 0.6,
          z0: r.z0 - 1.2,
          z1: r.z1 + 1.2,
        },
      );
    }
    CUTQ.push(...cuts);
    /* --- permanent exterior meshes --- */
    const mb = new MB(),
      sg = new MB(true);
    for (const r of RAMPS) {
      const N = 31,
        wz = r.z1 - r.z0;
      for (let i = 0; i < N; i++) {
        const s0 = (LR * i) / N,
          s1 = (LR * (i + 1)) / N,
          x0 = RX0 + s0,
          x1 = RX0 + s1,
          y0 = yR(s0),
          y1 = yR(s1),
          n = [y0 - y1, x1 - x0, 0],
          nl = Math.hypot(n[0], n[1]);
        n[0] /= nl;
        n[1] /= nl;
        const sh = i % 2 ? [0.4, 0.4, 0.41] : [0.42, 0.42, 0.43];
        mb.face([x0, y0, r.z0], [x1 - x0, y1 - y0, 0], [0, 0, wz], n, sh, 0);
        for (const zz of [r.z0 + 0.15, r.z1 - 0.3]) {
          mb.face([x0, y0 + 0.012, zz], [x1 - x0, y1 - y0, 0], [0, 0, 0.15], n, C.yel, 0);
        }
        for (const [zw, nz] of [
          [r.z0, 1],
          [r.z1, -1],
        ]) {
          mb.face(
            [x0, Math.min(y0, y1) - 0.05, zw],
            [x1 - x0, 0, 0],
            [0, S0 + 0.9 - Math.min(y0, y1) + 0.05, 0],
            [0, 0, nz],
            C.conc.map(v => v * 1.15),
            0,
          );
        }
      }
      for (const [zo, zi] of [
        [r.z0 - 0.4, r.z0],
        [r.z1 + 0.4, r.z1],
      ]) {
        mb.box(RX0, S0, Math.min(zo, zi), RX1, S0 + 0.9, Math.max(zo, zi), [0.62, 0.62, 0.6], 0, zo < zi ? 16 | 8 : 32 | 8);
      }
      mb.box(RX1, S0 - 0.02, r.z0, RX1 + 0.4, S0 + 0.9, r.z1, [0.62, 0.62, 0.6], 0, 8 | 16 | 32 | 2);
      mb.face(
        [RX1, CE, r.z0],
        [0, 0, r.z1 - r.z0],
        [0, S0 + 0.9 - CE, 0],
        [-1, 0, 0],
        C.conc.map(v => v * 1.1),
        0,
      );
      for (let k = 0; k < 14; k++) {
        const z0 = r.z0 + k * 0.5;
        mb.face([RX1 - 0.01, CE, z0], [0, 0, 0.5], [0, 0.3, 0], [-1, 0, 0], k % 2 ? C.blk : C.yel, 0);
      }
      signQuad(sg, [RX1 - 0.02, CE + 0.6, (r.z0 + r.z1) / 2], [-1, 0, 0], 5.6, 0.55, r.entry ? 'ENTRANCE  ·  MAX 2.5 m' : 'EXIT ONLY');
      /* driveway apron */
      const az0 = r.z0 - 1.2,
        az1 = r.z1 + 1.2,
        ap = x => Math.max(0, (S0 * (x - AX0)) / (RX0 - AX0));
      mb.face([AX0, 0, az0], [RX0 - AX0, S0, 0], [0, 0, az1 - az0], [-S0 / 4.6, 1, 0], [0.62, 0.61, 0.58], 0);
      for (const [zz, nz] of [
        [az0, 1],
        [az1, -1],
      ]) {
        for (let k = 0; k < 4; k++) {
          const xa = lerp(AX0 - 0.2, RX0, k / 4),
            xb = lerp(AX0 - 0.2, RX0, (k + 1) / 4);
          mb.face([xa, ap(xa) - 0.02, zz], [xb - xa, 0, 0], [0, 0.15 - ap(xa) + 0.04, 0], [0, 0, nz], [0.55, 0.55, 0.53], 0);
        }
      }
      /* sign on post facing the street */
      const pz = r.z0 - 0.2;
      mb.box(RX0 + 0.1, S0 + 0.9, pz - 0.07, RX0 + 0.24, 3.45, pz + 0.07, C.metalD);
      mb.box(RX0 + 0.05, 2.35, pz - 1.3, RX0 + 0.12, 3.45, pz + 1.3, C.metalD);
      signQuad(sg, [RX0 + 0.04, 2.9, pz], [-1, 0, 0], 2.5, 1, r.entry ? 'P  PARKING' : 'EXIT ONLY');
      /* dark backing seen through portal while the interior is not built */
    }
    const ext = mesh(mb.geo(null, true), M.ext),
      sgm = mesh(sg.geo(), M.signX);
    site.ext.add(ext, sgm);
    const bk = new MB();
    for (const r of RAMPS) {
      bk.face([GX0 + 0.02, F, r.z0], [0, 0, r.z1 - r.z0], [0, CE - F, 0], [-1, 0, 0], [0, 0, 0], 0);
    }
    site.backing = mesh(bk.geo(), M.dark);
    site.ext.add(site.backing);
    /* barrier arm at the entry */
    const bar = new MB(),
      bx = -277.6;
    for (let k = 0; k < 12; k++) {
      bar.box(-0.05, -0.05, -(k + 1) * 0.5, 0.05, 0.05, -k * 0.5, k % 2 ? C.white.map(v => v * 1.1) : C.red);
    }
    const arm = new T3.Mesh(bar.geo(null, true), M.ext);
    arm.receiveShadow = true;
    const piv = new T3.Group();
    piv.position.set(bx, S0 + 1, RAMPS[0].z1 - 0.35);
    piv.add(arm);
    site.ext.add(piv);
    const post = new MB();
    post.box(bx - 0.15, 0, RAMPS[0].z1 - 0.55, bx + 0.15, S0 + 1.1, RAMPS[0].z1 - 0.2, C.yel);
    site.ext.add(mesh(post.geo(null, true), M.ext));
    site.arm = {
      piv,
      a: 0,
      x: bx,
      z: 62.5,
    };
    g.engine.scene.add(site.ext);
    /* parked cars underground: extra spots for traffic.populateParked (y via hwY) + drop street/lot spots over the ramps */
    const tr = g.traffic;
    if (tr && tr.parkedSpots) {
      const bad = s => RAMPS.some(r => s.x > AX0 - 4 && s.x < RX1 + 1 && s.z > r.z0 - 3.2 && s.z < r.z1 + 3.2);
      for (let i = tr.parkedSpots.length - 1; i >= 0; i--) {
        const s = tr.parkedSpots[i];
        if (!s.hwY && bad(s)) {
          if (s.used) {
            try {
              g.vehicles.remove(s.used);
            } catch {}
            s.used = null;
          }
          tr.parkedSpots.splice(i, 1);
        }
      }
      const rnd = rng(4242),
        rows = [[56.5], [68.2], [73.8], [84.2], [89.8], [100.2], [105.8], [116.2], [121.8], [133.5]];
      const U = [];
      for (const [z] of rows) {
        for (let i = 0; i < 20; i++) {
          if (rnd() < 0.075) {
            U.push({
              x: -242 + 2.7 * (i + 0.5),
              z,
              yaw: rnd() < 0.5 ? 0 : Math.PI,
              used: null,
              lot: true,
              hwY: F + 0.05,
              hwG: 1,
            });
          }
        }
      }
      tr.parkedSpots.unshift(...U);
    }
    site.inside = (x, y, z) => x > GX0 - 0.3 && x < GX1 + 0.3 && z > GZ0 - 0.3 && z < GZ1 + 0.3 && y < CE - 0.2;
    site.camIn = (x, y, z) =>
      site.inside(x, y, z) || (x > RX0 + 2 && x <= GX0 + 0.3 && y < S0 - 0.4 && RAMPS.some(r => z > r.z0 - 0.2 && z < r.z1 + 0.2));
    site.ceil = (x, z) => (x > GX0 - 0.05 && x < GX1 + 0.05 && z > GZ0 - 0.05 && z < GZ1 + 0.05 ? CE : null);
    site.kAt = (x, y, z) => {
      if (x > GX0 - 0.1 && x < GX1 && z > GZ0 && z < GZ1 && y < CE) {
        return 1;
      }
      if (x > RX0 && x < GX0 && RAMPS.some(r => z > r.z0 - 0.5 && z < r.z1 + 0.5)) {
        return clamp((-0.6 - y) / 2.6, 0, 1) * (0.5 + 0.5 * clamp((x - RX0) / LR, 0, 1));
      }
      return 0;
    };
    site.Ein = 0.52;
    site.sunCut = 0.93;
    site.envCut = 0.55;
    site.camMax = 3.4;
    site.label = 'CAR PARK  ·  LEVEL -1';
    site.build = () => buildGarage(g, site);
    return site;
  }
  function* buildGarage(g, site) {
    const M = mats(g),
      grp = new T3.Group(),
      lights = [],
      R = {
        x0: GX0,
        x1: GX1,
        y0: F,
        y1: CE,
        z0: GZ0,
        z1: GZ1,
      },
      blk = [];
    const LC = [0.95, 1, 1.06];
    for (const z of AISLES) {
      for (const x of [-245.5, -238, -230, -222, -214, -206, -198, -190, -184.5]) {
        lights.push({
          x,
          y: CE - 0.3,
          z,
          r: LC[0],
          g: LC[1],
          b: LC[2],
          i: 1.3,
          rad: 2.3,
        });
      }
    }
    for (const x of [-245.5, -184.5]) {
      for (const z of [56, 70.75, 87, 103, 119, 133.75]) {
        lights.push({
          x,
          y: CE - 0.3,
          z,
          r: LC[0],
          g: LC[1],
          b: LC[2],
          i: 1.3,
          rad: 2.3,
        });
      }
    }
    for (const r of RAMPS) {
      lights.push({
        x: GX0 - 2,
        y: CE + 0.5,
        z: (r.z0 + r.z1) / 2,
        r: 1.1,
        g: 1.08,
        b: 1,
        i: 2.2,
        rad: 4.5,
      });
    }
    for (const z of PILZ) {
      for (const x of PILX) {
        blk.push([x - 0.3, F, z - 0.3, x + 0.3, CE, z + 0.3, 0.5]);
      }
    }
    const lit = lighter({
        amb: [0.075, 0.078, 0.09],
        lights,
        ao: roomAO(R, blk),
      }),
      mb = new MB(),
      gl = new MB(),
      sg = new MB(true),
      FY = F + 0.002;
    yield;
    for (let z = GZ0; z < GZ1 - 0.01; z += 12) {
      mb.face([GX0, FY, z], [GX1 - GX0, 0, 0], [0, 0, Math.min(12, GZ1 - z)], [0, 1, 0], [0.31, 0.31, 0.32], 1.2);
      yield;
    }
    mb.face([GX0, CE, GZ0], [GX1 - GX0, 0, 0], [0, 0, GZ1 - GZ0], [0, -1, 0], [0.56, 0.56, 0.57], 2);
    const wall = (o, ax, n) => {
      mb.face(o, ax, [0, 1.05, 0], n, [0.17, 0.3, 0.5], 2);
      mb.face([o[0], F + 1.05, o[2]], ax, [0, 0.12, 0], n, C.yel, 2);
      mb.face([o[0], F + 1.17, o[2]], ax, [0, CE - F - 1.17, 0], n, [0.6, 0.6, 0.58], 2);
    };
    const wf = (o, ax, n) => wall([o[0], F, o[2]], ax, n);
    yield;
    wf([GX0, 0, GZ0], [0, 0, 59 - GZ0], [1, 0, 0]);
    wf([GX0, 0, 66], [0, 0, 58], [1, 0, 0]);
    wf([GX0, 0, 131], [0, 0, GZ1 - 131], [1, 0, 0]);
    yield;
    wf([GX1, 0, GZ0], [0, 0, GZ1 - GZ0], [-1, 0, 0]);
    wf([GX0, 0, GZ0], [GX1 - GX0, 0, 0], [0, 0, 1]);
    wf([GX0, 0, GZ1], [GX1 - GX0, 0, 0], [0, 0, -1]);
    yield;
    for (const z of PILZ) {
      for (const x of PILX) {
        mb.box(x - 0.3, F, z - 0.3, x + 0.3, F + 1, z + 0.3, C.yel, 0, 12);
        mb.box(x - 0.3, F + 1, z - 0.3, x + 0.3, CE, z + 0.3, [0.7, 0.7, 0.68], 1, 12);
        for (const zz of [z - 0.31, z + 0.31]) {
          mb.face([x - 0.3, F + 0.15, zz], [0.6, 0, 0], [0, 0.12, 0], [0, 0, zz < z ? -1 : 1], C.blk, 0);
        }
      }
    }
    yield;
    const LY = F + 0.006,
      line = (x0, z0, x1, z1, c) => mb.face([x0, LY, z0], [x1 - x0, 0, 0], [0, 0, z1 - z0], [0, 1, 0], c, 3);
    const rowsZ = [
      [GZ0 + 0.6, 59],
      [66, 76],
      [82, 92],
      [98, 108],
      [114, 124],
      [131, GZ1 - 0.6],
    ];
    for (const [z0, z1] of rowsZ) {
      yield;
      for (let i = 0; i <= 20; i++) {
        const x = -242 + 2.7 * i;
        line(x - 0.05, z0, x + 0.05, z1, C.white);
      }
    }
    for (const [z0, z1] of rowsZ.slice(1, 5)) {
      line(-242, (z0 + z1) / 2 - 0.05, -188, (z0 + z1) / 2 + 0.05, C.white);
    }
    yield;
    for (const z of AISLES) {
      for (let x = -240; x < -190; x += 4) {
        line(x, z - 0.06, x + 2, z + 0.06, C.yel);
      }
    }
    const arrow = (x, z, dx, dz) => {
      const px = -dz,
        pz = dx,
        P = (a, b) => [x + dx * a + px * b, LY + 0.001, z + dz * a + pz * b];
      mb.face(P(-1, -0.15), [dx * 1.3, 0, dz * 1.3], [px * 0.3, 0, pz * 0.3], [0, 1, 0], C.white, 0);
      mb.tri(P(0.3, -0.5), P(0.3, 0.5), P(1.1, 0), [0, 1, 0], C.white);
    };
    for (const x of [-236, -212, -196]) {
      arrow(x, 62.5, 1, 0);
      arrow(x, 127.5, -1, 0);
    }
    for (const z of [72, 104]) {
      arrow(-245.5, z, 0, 1);
      arrow(-184.5, z, 0, 1);
    }
    arrow(-245.5, 120, 0, 1);
    arrow(-184.5, 88, 0, 1);
    yield;
    for (const q of lights) {
      if (q.i < 2) {
        gl.box(q.x - 0.65, CE - 0.1, q.z - 0.07, q.x + 0.65, CE - 0.02, q.z + 0.07, [5, 5.2, 5.4]);
        mb.box(q.x - 0.7, CE - 0.04, q.z - 0.12, q.x + 0.7, CE, q.z + 0.12, C.metalD);
      }
    }
    for (const z of [GZ0 + 0.5, GZ1 - 0.5]) {
      mb.box(GX0, CE - 0.32, z - 0.06, GX1, CE - 0.2, z + 0.06, C.red, 8);
    }
    for (const r of RAMPS) {
      const zc = (r.z0 + r.z1) / 2;
      mb.box(GX0 + 3, CE - 0.55, zc - 0.04, GX0 + 3.04, CE - 0.02, zc + 0.04, C.metalD);
      mb.box(GX0 + 2.6, CE - 0.95, zc - 1, GX0 + 3, CE - 0.5, zc + 1, C.metalD, 0);
      signQuad(sg, [GX0 + 3.02, CE - 0.72, zc], [1, 0, 0], 1.9, 0.38, r.entry ? 'LEVEL -1' : 'EXIT');
      if (!r.entry) {
        for (const x of [-230, -205]) {
          mb.box(x - 0.02, CE - 0.95, zc - 1, x + 0.02, CE - 0.5, zc + 1, C.metalD);
          signQuad(sg, [x + 0.03, CE - 0.72, zc], [1, 0, 0], 1.9, 0.38, 'EXIT');
          signQuad(sg, [x - 0.03, CE - 0.72, zc], [-1, 0, 0], 1.9, 0.38, 'EXIT');
        }
      }
    }
    signQuad(sg, [GX1 - 0.03, F + 1.9, 95], [-1, 0, 0], 2.6, 0.5, 'LEVEL -1');
    signQuad(sg, [GX0 + 0.03, F + 1.9, 95], [1, 0, 0], 2.6, 0.5, 'LEVEL -1');
    yield;
    const bg = yield* mb.bake(lit);
    yield;
    const g2 = gl.geo();
    yield;
    grp.add(mesh(bg, M.base), mesh(g2, M.glow), mesh(sg.geo(), M.signI));
    return grp;
  }
  /* ================= WALK-IN INTERIORS ================= */
  const SHOPS = [
    {
      key: 'store',
      name: 'FRUTERIA',
      label: 'FRUTERIA  ·  CORNER STORE',
      icon: 'S',
      col: '#2fa65a',
      front: 's',
      dx: -116.6,
      fz: 146.3,
      lx0: -11,
      lx1: 11,
      D: 15,
      H: 3.5,
      dw: 1.7,
      dh: 2.5,
      fill: fillStore,
    },
    {
      key: 'diner',
      name: 'DINER',
      label: 'DINER',
      icon: 'D',
      col: '#e0563a',
      front: 's',
      dx: -230.5,
      fz: -90.5,
      lx0: -13,
      lx1: 13,
      D: 15,
      H: 3.5,
      dw: 1.7,
      dh: 2.5,
      fill: fillDiner,
    },
    {
      key: 'gym',
      name: 'GYM',
      label: 'GYM',
      icon: 'G',
      col: '#b052d6',
      front: 'n',
      dx: -527.5,
      fz: 290.5,
      lx0: -12,
      lx1: 15.5,
      D: 16,
      H: 3.8,
      dw: 1.7,
      dh: 2.5,
      fill: fillGym,
    },
    {
      key: 'hotel',
      name: 'HOTEL MIRADOR',
      label: 'HOTEL MIRADOR  ·  LOBBY',
      icon: 'H',
      col: '#d6a02f',
      front: 's',
      dx: -181.1,
      fz: -212.7,
      lx0: -16,
      lx1: 16,
      D: 18,
      H: 4.8,
      dw: 1.6,
      dh: 2.7,
      doors: [-1.05, 1.05],
      fill: fillHotel,
    },
  ];
  const Y0 = 0.15;
  function frame(d) {
    const rx = d.front === 's' ? 1 : -1,
      iz = d.front === 's' ? -1 : 1;
    const W = {
      rx,
      iz,
      x: l => d.dx + rx * l,
      z: l => d.fz + iz * l,
      n: n => [rx * n[0], n[1], iz * n[2]],
      bb: (a, y0, b, c, y1, e) => {
        const xa = W.x(a),
          xb = W.x(c),
          za = W.z(b),
          zb = W.z(e);
        return [Math.min(xa, xb), y0, Math.min(za, zb), Math.max(xa, xb), y1, Math.max(za, zb)];
      },
      skip: s => {
        let o = s & (4 | 8);
        if (s & 1) {
          o |= rx > 0 ? 1 : 2;
        }
        if (s & 2) {
          o |= rx > 0 ? 2 : 1;
        }
        if (s & 16) {
          o |= iz > 0 ? 16 : 32;
        }
        if (s & 32) {
          o |= iz > 0 ? 32 : 16;
        }
        return o;
      },
      box: (mb, a, y0, b, c, y1, e, col, step = 0, skip = 0) => {
        const q = W.bb(a, y0, b, c, y1, e);
        mb.box(q[0], q[1], q[2], q[3], q[4], q[5], col, step, W.skip(skip));
      },
      face: (mb, o, ax, ay, n, col, step = 0, uv) =>
        mb.face([W.x(o[0]), o[1], W.z(o[2])], [rx * ax[0], ax[1], iz * ax[2]], [rx * ay[0], ay[1], iz * ay[2]], W.n(n), col, step, uv),
      cyl: (mb, lx, y0, lz, r, h, col, seg = 8, cap = 3) => mb.cyl(W.x(lx), y0, W.z(lz), r, h, col, seg, cap),
      sign: (mb, lx, y, lz, n, w, h, key) => signQuad(mb, [W.x(lx), y, W.z(lz)], W.n(n), w, h, key),
      P: (lx, y, lz) => [W.x(lx), y, W.z(lz)],
    };
    return W;
  }
  function bootShop(g, d) {
    const W = frame(d),
      M = mats(g),
      y1 = Y0 + d.H;
    const site = {
      name: d.name,
      kind: 'shop',
      key: d.key,
      icon: d.icon,
      col: d.col,
      label: d.label,
      d,
      W,
      buildR: 70,
      dropR: 100,
      group: null,
      ext: new T3.Group(),
      doors: [],
    };
    const c = W.P((d.lx0 + d.lx1) / 2, 0, d.D / 2);
    site.x = site.cx = c[0];
    site.z = site.cz = c[2];
    const ops = d.doors || [0];
    carve(g, W.bb(d.lx0, 0, 0.4, d.lx1, y1, d.D), ['building']);
    for (const o of ops) {
      carve(g, W.bb(o - d.dw / 2, 0, -0.3, o + d.dw / 2, Y0 + d.dh, 0.6), ['building']);
    }
    // The post between two doors is round, and a hand's breadth off the middle: who walks straight at it slips past and does not stand there
    for (let i = 1; i < ops.length; i++) {
      const x0 = ops[i - 1] + d.dw / 2,
        x1 = ops[i] - d.dw / 2,
        m = W.P((x0 + x1) / 2 + 0.04, 0, 0.2),
        R = P(g).R;
      carve(g, W.bb(x0, 0, -0.3, x1, Y0 + d.dh, 0.6), ['building']);
      const c = P(g).world.createCollider(
        R.ColliderDesc.cylinder(d.dh / 2, (x1 - x0) / 2)
          .setTranslation(m[0], Y0 + d.dh / 2, m[2])
          .setCollisionGroups(YG(SG, 65535)),
        body(g),
      );
      P(g).handles.set(c.handle, {
        kind: 'building',
      });
    }
    {
      const rb = W.bb(d.lx0 + 0.02, -0.25, 0.45, d.lx1 - 0.02, Y0 + 0.6, d.D - 0.02);
      CUTQ.push({
        x0: rb[0],
        y0: rb[1],
        z0: rb[2],
        x1: rb[3],
        y1: rb[4],
        z1: rb[5],
      });
    }
    CUTQ.push(
      ...ops.map(o => {
        const b = W.bb(o - d.dw / 2, Y0 + 0.004, -0.4, o + d.dw / 2, Y0 + d.dh, 0.5);
        return {
          x0: b[0],
          y0: b[1],
          z0: b[2],
          x1: b[3],
          y1: b[4],
          z1: b[5],
        };
      }),
    );
    const mb = new MB(),
      bk = new MB(),
      gs = new MB(),
      sg = new MB(true);
    for (const o of ops) {
      const a = o - d.dw / 2,
        b = o + d.dw / 2,
        t = Y0 + d.dh;
      W.face(mb, [a, Y0, 0], [0, 0, 0.4], [0, d.dh, 0], [1, 0, 0], C.metalD);
      W.face(mb, [b, Y0, 0], [0, 0, 0.4], [0, d.dh, 0], [-1, 0, 0], C.metalD);
      W.face(mb, [a, t, 0], [d.dw, 0, 0], [0, 0, 0.4], [0, -1, 0], C.metalD);
      W.face(mb, [a, Y0 + 0.004, -0.02], [d.dw, 0, 0], [0, 0, 0.44], [0, 1, 0], [0.3, 0.3, 0.32]);
      W.box(mb, a - 0.1, Y0, -0.06, a, t + 0.1, 0, C.metalD, 0, 32 | 8);
      W.box(mb, b, Y0, -0.06, b + 0.1, t + 0.1, 0, C.metalD, 0, 32 | 8);
      W.box(mb, a, t, -0.06, b, t + 0.1, 0, C.metalD, 0, 32 | 8);
      W.face(bk, [a, Y0, 0.42], [d.dw, 0, 0], [0, d.dh, 0], [0, 0, -1], [0, 0, 0]);
      for (const s of [-1, 1]) {
        const grp = new T3.Group(),
          lm = new MB(),
          lg = new MB(),
          hw = d.dw / 2;
        const lx0 = s < 0 ? a : o,
          lx1 = s < 0 ? o : b;
        W.box(lm, lx0, Y0, 0.18, lx1, Y0 + 0.1, 0.22, C.metalD);
        W.box(lm, lx0, t - 0.08, 0.18, lx1, t, 0.22, C.metalD);
        W.box(lm, s < 0 ? lx1 - 0.05 : lx0, Y0 + 0.1, 0.18, s < 0 ? lx1 : lx0 + 0.05, t - 0.08, 0.22, C.metalD);
        W.box(lm, s < 0 ? lx1 - 0.12 : lx0 + 0.08, Y0 + 0.95, 0.14, s < 0 ? lx1 - 0.08 : lx0 + 0.12, Y0 + 1.35, 0.26, C.chrome);
        W.box(lg, lx0, Y0 + 0.1, 0.19, lx1, t - 0.08, 0.21, [1, 1, 1]);
        grp.add(mesh(lm.geo(null, true), M.ext), mesh(lg.geo(), M.glass, 2));
        for (const ch of grp.children) {
          ch.matrixAutoUpdate = false;
        }
        site.ext.add(grp);
        site.doors.push({
          grp,
          dir: [W.rx * s, 0],
          hw: hw - 0.05,
          open: 0,
          ox: W.x(o),
          oz: W.z(0.2),
        });
      }
    }
    W.sign(sg, ops[ops.length - 1] + d.dw / 2 + 0.75, Y0 + 1.6, -0.03, [0, 0, -1], 0.9, 0.32, 'OPEN');
    site.ext.add(mesh(mb.geo(null, true), M.ext), mesh(sg.geo(), M.signX));
    site.backing = mesh(bk.geo(), M.dark);
    site.ext.add(site.backing);
    g.engine.scene.add(site.ext);
    const room = W.bb(d.lx0, Y0, 0.4, d.lx1, y1, d.D);
    site.room = room;
    site.inside = (x, y, z) => x > room[0] - 0.05 && x < room[3] + 0.05 && z > room[2] - 0.05 && z < room[5] + 0.05 && y < y1 + 0.4 && y > -1;
    site.ceil = (x, z) => (x > room[0] - 0.3 && x < room[3] + 0.3 && z > room[2] - 0.3 && z < room[5] + 0.3 ? y1 : null);
    site.kAt = (x, y, z) => (x > room[0] && x < room[3] && z > room[2] && z < room[5] && y < y1 ? 1 : 0);
    site.Ein = 0.5;
    site.sunCut = 0.6;
    site.envCut = 0.3;
    site.camMax = 2.9;
    site.build = () => buildShop(g, site);
    return site;
  }
  function* buildShop(g, site) {
    const d = site.d,
      W = site.W,
      M = mats(g),
      y1 = Y0 + d.H,
      grp = new T3.Group();
    const ctx = {
      g,
      W,
      d,
      mb: new MB(),
      gl: new MB(),
      sg: new MB(true),
      lights: [],
      blk: [],
      cols: [],
      y1,
      L: (lx, y, lz, c, i, rad) => {
        const p = W.P(lx, y, lz);
        ctx.lights.push({
          x: p[0],
          y: p[1],
          z: p[2],
          r: c[0],
          g: c[1],
          b: c[2],
          i,
          rad,
        });
      },
      solid: (a, y0, b, c, yt, e, col, opt = {}) => {
        W.box(ctx.mb, a, y0, b, c, yt, e, col, opt.step || 0, opt.skip || 0);
        if (opt.nc) {
          return;
        }
        const q = W.bb(a, y0, b, c, yt, e);
        if (!opt.noAO) {
          ctx.blk.push([q[0], q[1], q[2], q[3], q[4], q[5], opt.ao]);
        }
        if (!opt.vis) {
          ctx.cols.push([q, opt.kind || 'interior']);
        }
      },
    };
    const ops = d.doors || [0];
    const R = {
      x0: site.room[0],
      x1: site.room[3],
      y0: Y0,
      y1,
      z0: site.room[2],
      z1: site.room[5],
    };
    /* shell: floor/ceiling/walls (front wall has door holes) */
    const mb = ctx.mb,
      fx = d.fill(ctx, 'pre').next().value || {};
    const wcol = fx.wall || C.cream,
      band = fx.band;
    const wallF = (o, ax, n) => {
      if (band) {
        W.face(mb, o, ax, [0, band[0], 0], n, band[1], 1);
        W.face(mb, [o[0], Y0 + band[0], o[2]], ax, [0, d.H - band[0], 0], n, wcol, 1);
      } else {
        W.face(mb, o, ax, [0, d.H, 0], n, wcol, 1);
      }
    };
    wallF([d.lx0, Y0, d.D], [d.lx1 - d.lx0, 0, 0], [0, 0, -1]);
    wallF([d.lx0, Y0, 0.4], [0, 0, d.D - 0.4], [1, 0, 0]);
    wallF([d.lx1, Y0, 0.4], [0, 0, d.D - 0.4], [-1, 0, 0]);
    let cx = d.lx0;
    for (const o of ops) {
      wallF([cx, Y0, 0.4], [o - d.dw / 2 - cx, 0, 0], [0, 0, 1]);
      W.face(mb, [o - d.dw / 2, Y0 + d.dh, 0.4], [d.dw, 0, 0], [0, d.H - d.dh, 0], [0, 0, 1], wcol, 1);
      cx = o + d.dw / 2;
    }
    wallF([cx, Y0, 0.4], [d.lx1 - cx, 0, 0], [0, 0, 1]);
    W.face(mb, [d.lx0, y1, 0.4], [d.lx1 - d.lx0, 0, 0], [0, 0, d.D - 0.4], [0, -1, 0], fx.ceil || [0.88, 0.88, 0.86], 1);
    yield;
    if (fx.floor) {
      fx.floor();
    } else {
      W.face(mb, [d.lx0, Y0 + 0.012, 0.4], [d.lx1 - d.lx0, 0, 0], [0, 0, d.D - 0.4], [0, 1, 0], [0.6, 0.6, 0.6], 1);
    }
    yield;
    yield* d.fill(ctx, 'main');
    yield;
    yield;
    const lit = lighter({
      amb: (fx.amb || [0.55, 0.53, 0.5]).map(v => v * 0.8),
      lights: ctx.lights,
      ao: roomAO(R, ctx.blk),
    });
    const bg = yield* mb.bake(lit);
    yield;
    grp.add(mesh(bg, M.base));
    if (!ctx.gl.empty) {
      grp.add(mesh(ctx.gl.geo(), M.glow));
    }
    if (!ctx.sg.empty) {
      grp.add(mesh(ctx.sg.geo(), M.signI));
    }
    site.cols = ctx.cols.map(([q, k]) => colBox(g, q[0], q[1], q[2], q[3], q[4], q[5], k));
    return grp;
  }
  /* tiled floor helper */
  function tiles(ctx, sz, ca, cb, area) {
    const { W, d, mb } = ctx,
      [a0, b0, a1, b1] = area || [d.lx0, 0.4, d.lx1, d.D];
    for (let a = a0; a < a1 - 1e-6; a += sz) {
      for (let b = b0; b < b1 - 1e-6; b += sz) {
        const ia = Math.round((a - a0) / sz),
          ib = Math.round((b - b0) / sz);
        W.face(
          mb,
          [a, Y0 + 0.012, b],
          [Math.min(sz, a1 - a), 0, 0],
          [0, 0, Math.min(sz, b1 - b)],
          [0, 1, 0],
          typeof ca === 'function' ? ca(ia, ib) : (ia + ib) % 2 ? ca : cb,
          0,
        );
      }
    }
  }
  const PROD = [
    [0.85, 0.15, 0.12],
    [0.95, 0.75, 0.1],
    [0.15, 0.45, 0.8],
    [0.2, 0.65, 0.3],
    [0.9, 0.45, 0.12],
    [0.95, 0.95, 0.9],
    [0.55, 0.2, 0.6],
    [0.1, 0.3, 0.2],
    [0.8, 0.3, 0.45],
  ];
  function* fillStore(ctx, ph) {
    const { W, d, mb, gl, sg } = ctx;
    if (ph === 'pre') {
      return {
        wall: [0.92, 0.9, 0.82],
        band: [1.1, [0.2, 0.55, 0.32]],
        amb: [0.62, 0.62, 0.6],
        floor: () => tiles(ctx, 0.6, [0.86, 0.86, 0.84], [0.74, 0.76, 0.74]),
      };
    }
    for (let a = -8; a <= 8; a += 4) {
      for (const b of [3, 7, 11]) {
        W.box(gl, a - 0.6, Y0 + d.H - 0.04, b - 0.3, a + 0.6, Y0 + d.H - 0.005, b + 0.3, [4.2, 4.2, 4]);
        ctx.L(a, Y0 + d.H - 0.25, b, [1, 1, 0.97], 1.1, 2.8);
      }
    }
    let r = rng(11);
    for (const gx of [-5.4, -1.8, 1.8]) {
      yield;
      const z0 = 4,
        z1 = 11.5;
      ctx.solid(gx - 0.45, Y0, z0, gx + 0.45, Y0 + 0.12, z1, C.metalD, {});
      ctx.solid(gx - 0.05, Y0 + 0.12, z0, gx + 0.05, Y0 + 1.65, z1, [0.75, 0.75, 0.72], {
        nc: 1,
      });
      ctx.cols.push([W.bb(gx - 0.45, Y0, z0, gx + 0.45, Y0 + 1.7, z1), 'interior']);
      for (const sd of [-1, 1]) {
        for (let k = 0; k < 4; k++) {
          const y = Y0 + 0.15 + k * 0.4;
          W.box(mb, sd < 0 ? gx - 0.45 : gx + 0.05, y, z0, sd < 0 ? gx - 0.05 : gx + 0.45, y + 0.03, z1, [0.8, 0.8, 0.78]);
          for (let z = z0 + 0.05; z < z1 - 0.3;) {
            const w = 0.2 + r() * 0.35,
              h = 0.18 + r() * 0.17,
              cl = PROD[Math.floor(r() * PROD.length)];
            W.box(mb, sd < 0 ? gx - 0.4 : gx + 0.1, y + 0.03, z, sd < 0 ? gx - 0.12 : gx + 0.38, y + 0.03 + h, z + w - 0.03, cl);
            z += w;
          }
        }
      }
      W.box(mb, gx - 0.45, Y0 + 1.65, z0, gx + 0.45, Y0 + 1.72, z1, [0.2, 0.55, 0.32]);
    }
    yield; /* produce stands */
    for (const [a, b] of [
      [6, 2.4],
      [8.6, 2.4],
      [6, 5.6],
      [8.6, 5.6],
    ]) {
      ctx.solid(a - 1, Y0, b - 0.9, a + 1, Y0 + 0.75, b + 0.9, C.woodL, {});
      for (let i = 0; i < 4; i++) {
        for (let j = 0; j < 3; j++) {
          const cl = [
            [0.95, 0.5, 0.08],
            [0.85, 0.12, 0.1],
            [0.9, 0.8, 0.15],
            [0.3, 0.6, 0.15],
          ][(i + j + Math.floor(a + b)) % 4];
          W.box(mb, a - 0.95 + i * 0.5, Y0 + 0.75, b - 0.85 + j * 0.58, a - 0.5 + i * 0.5, Y0 + 0.9, b - 0.32 + j * 0.58, cl);
        }
      }
    }
    W.sign(sg, 7.3, Y0 + 2.6, 0.42, [0, 0, 1], 2.2, 0.42, 'FRESH FRUIT');
    /* checkout counter */
    ctx.solid(-9, Y0, 1.6, -6, Y0 + 1, 2.4, [0.25, 0.45, 0.3], {});
    W.box(mb, -9.05, Y0 + 1, 1.55, -5.95, Y0 + 1.05, 2.45, [0.85, 0.85, 0.82]);
    W.box(mb, -8.6, Y0 + 1.05, 1.8, -8, Y0 + 1.3, 2.2, C.metalD);
    W.box(gl, -8.55, Y0 + 1.32, 1.85, -8.05, Y0 + 1.55, 1.9, [0.6, 1.6, 2.4]);
    ctx.solid(-10.9, Y0, 1.2, -10.3, Y0 + 1.9, 3.2, C.metalD, {});
    for (let k = 0; k < 5; k++) {
      for (let z = 1.3; z < 3.1; z += 0.18) {
        W.box(mb, -10.85 + 0, Y0 + 0.3 + k * 0.32, z, -10.35, Y0 + 0.42 + k * 0.32, z + 0.14, PROD[(k * 3 + Math.round(z * 7)) % PROD.length]);
      }
    }
    yield; /* drink coolers along back wall */
    ctx.solid(-10, Y0, d.D - 0.9, 8, Y0 + 2.15, d.D, [0.85, 0.86, 0.88], {});
    for (let a = -9.9; a < 7.9; a += 1.2) {
      W.box(gl, a + 0.05, Y0 + 0.15, d.D - 0.92, a + 1.1, Y0 + 2.05, d.D - 0.9, [1.7, 2, 2.3]);
      for (let k = 0; k < 4; k++) {
        W.box(
          mb,
          a + 0.1,
          Y0 + 0.25 + k * 0.45,
          d.D - 0.89,
          a + 1.05,
          Y0 + 0.5 + k * 0.45,
          d.D - 0.88,
          PROD[(k + Math.round(a * 3)) & 7].map(v => v * 1.2),
        );
      }
    }
    ctx.L(-1, Y0 + 1.2, d.D - 1.2, [0.8, 0.95, 1.1], 0.8, 2.2);
    W.sign(sg, 0, Y0 + 2.8, d.D - 0.02, [0, 0, -1], 3.2, 0.6, 'FRUTERIA');
    /* ice cream chest + snack rack near door */
    ctx.solid(9.6, Y0, 9, 10.8, Y0 + 0.9, 12, [0.92, 0.93, 0.95], {});
    W.box(gl, 9.65, Y0 + 0.9, 9.05, 10.75, Y0 + 0.92, 11.95, [1.2, 1.6, 2]);
  }
  function* fillDiner(ctx, ph) {
    const { W, d, mb, gl, sg } = ctx;
    if (ph === 'pre') {
      return {
        wall: [0.94, 0.88, 0.74],
        band: [1.05, [0.68, 0.1, 0.12]],
        amb: [0.5, 0.46, 0.42],
        ceil: [0.9, 0.88, 0.82],
        floor: () => tiles(ctx, 0.5, [0.08, 0.08, 0.09], [0.9, 0.9, 0.88]),
      };
    }
    const warm = [1.1, 0.95, 0.75];
    /* counter + stools */
    ctx.solid(-11, Y0, 9.4, 4, Y0 + 1.05, 10.2, [0.68, 0.1, 0.12], {});
    W.box(mb, -11.05, Y0 + 1.05, 9.3, 4.05, Y0 + 1.1, 10.3, [0.88, 0.88, 0.86]);
    W.box(mb, -11, Y0 + 0.95, 9.35, 4, Y0 + 1, 9.4, C.chrome);
    for (let a = -10.2; a < 3.6; a += 1.2) {
      W.cyl(mb, a, Y0, 8.7, 0.05, 0.72, C.chrome, 6, 0);
      W.cyl(mb, a, Y0 + 0.68, 8.7, 0.22, 0.1, [0.8, 0.1, 0.12], 8);
      ctx.cols.push([W.bb(a - 0.2, Y0, 8.5, a + 0.2, Y0 + 0.78, 8.9), 'pole']);
      ctx.blk.push([...W.bb(a - 0.18, Y0, 8.52, a + 0.18, Y0 + 0.7, 8.88), 0.6]);
    }
    /* back bar, kitchen pass, menu */
    ctx.solid(-11, Y0, d.D - 1.2, 5, Y0 + 0.95, d.D, [0.6, 0.6, 0.62], {});
    W.box(mb, -11, Y0 + 0.95, d.D - 1.2, 5, Y0 + 1, d.D, [0.85, 0.85, 0.85]);
    W.box(mb, -10, Y0 + 1.4, d.D - 0.06, 4, Y0 + 2.6, d.D, [0.15, 0.15, 0.16]);
    W.box(gl, -9.8, Y0 + 1.5, d.D - 0.07, 3.8, Y0 + 2.5, d.D - 0.06, [1.6, 1.4, 1.1]);
    for (let a = -9; a < 4; a += 2.2) {
      W.box(mb, a, Y0 + 1, d.D - 0.9, a + 0.5, Y0 + 1.25, d.D - 0.4, C.chrome);
    }
    W.sign(sg, -3, Y0 + 2.95, d.D - 0.02, [0, 0, -1], 2.4, 0.5, 'DINER');
    for (let a = -9; a <= 3; a += 3) {
      W.box(mb, a - 0.01, Y0 + 2.6, 9.79, a + 0.01, Y0 + d.H, 9.81, C.metalD);
      W.cyl(gl, a, Y0 + 2.35, 9.8, 0.22, 0.25, [5, 4, 2.8], 8);
      ctx.L(a, Y0 + 2.2, 9.8, warm, 0.9, 2.2);
    }
    yield; /* booths along the right wall */
    for (let b = 2.5; b < 13; b += 3.2) {
      ctx.solid(10.7, Y0, b, 12.9, Y0 + 0.74, b + 1, [0.85, 0.85, 0.83], {
        kind: 'pole',
      });
      W.box(mb, 10.75, Y0 + 0.72, b - 0.05, 12.85, Y0 + 0.76, b + 1.05, C.chrome);
      for (const s of [-1, 1]) {
        const z0 = s < 0 ? b - 1 : b + 1.05,
          z1 = s < 0 ? b - 0.05 : b + 2;
        ctx.solid(10.6, Y0, z0, 12.98, Y0 + 0.45, z1, [0.75, 0.1, 0.12], {
          kind: 'pole',
        });
        ctx.solid(10.6, Y0 + 0.45, s < 0 ? z0 : z1 - 0.25, 12.98, Y0 + 1.25, s < 0 ? z0 + 0.25 : z1, [0.7, 0.08, 0.1], {
          kind: 'pole',
        });
      }
      W.box(mb, 12.7, Y0 + 2.2, b + 0.4, 12.98, Y0 + 2.6, b + 0.6, C.metalD);
      W.cyl(gl, 12.3, Y0 + 2.25, b + 0.5, 0.18, 0.2, [5, 4, 2.8], 6);
      ctx.L(11.8, Y0 + 2, b + 0.5, warm, 0.8, 2);
    }
    yield; /* tables with chairs */
    for (const [a, b] of [
      [-8, 3.5],
      [-4.5, 3.5],
      [3, 3.5],
      [-6.5, 6.4],
      [-2.6, 6.6],
      [6, 6],
    ]) {
      yield;
      W.cyl(mb, a, Y0 + 0.72, b, 0.5, 0.05, [0.9, 0.9, 0.88], 10);
      W.cyl(mb, a, Y0, b, 0.06, 0.72, C.chrome, 6, 0);
      ctx.cols.push([W.bb(a - 0.45, Y0, b - 0.45, a + 0.45, Y0 + 0.76, b + 0.45), 'pole']);
      ctx.blk.push([...W.bb(a - 0.35, Y0, b - 0.35, a + 0.35, Y0 + 0.7, b + 0.35), 0.55]);
      for (const [ox, oz] of [
        [-0.8, 0],
        [0.8, 0],
        [0, -0.8],
        [0, 0.8],
      ]) {
        if (b + oz < 1.2) {
          continue;
        }
        const cx = a + ox,
          cz = b + oz;
        W.box(mb, cx - 0.22, Y0 + 0.42, cz - 0.22, cx + 0.22, Y0 + 0.47, cz + 0.22, [0.8, 0.1, 0.12]);
        for (const [px, pz] of [
          [-0.18, -0.18],
          [0.18, -0.18],
          [-0.18, 0.18],
          [0.18, 0.18],
        ]) {
          W.box(mb, cx + px - 0.02, Y0, cz + pz - 0.02, cx + px + 0.02, Y0 + 0.42, cz + pz + 0.02, C.chrome);
        }
        const bx = ox ? Math.sign(ox) * 0.2 : 0,
          bz = oz ? Math.sign(oz) * 0.2 : 0;
        W.box(
          mb,
          cx + bx - (bx ? 0.02 : 0.22),
          Y0 + 0.47,
          cz + bz - (bz ? 0.02 : 0.22),
          cx + bx + (bx ? 0.02 : 0.22),
          Y0 + 0.95,
          cz + bz + (bz ? 0.02 : 0.22),
          [0.75, 0.08, 0.1],
        );
        ctx.cols.push([W.bb(cx - 0.22, Y0, cz - 0.22, cx + 0.22, Y0 + 0.9, cz + 0.22), 'pole']);
      }
    }
    for (let a = -9; a <= 9; a += 4.5) {
      for (const b of [3, 6.5]) {
        W.cyl(gl, a, Y0 + d.H - 0.06, b, 0.35, 0.05, [4.5, 4, 3.2], 10);
        ctx.L(a, Y0 + d.H - 0.3, b, warm, 1, 2.8);
      }
    }
    /* jukebox */
    ctx.solid(-12.9, Y0, 2, -12.2, Y0 + 1.5, 3.1, [0.55, 0.12, 0.1], {});
    W.box(gl, -12.2, Y0 + 0.6, 2.1, -12.18, Y0 + 1.4, 3, [3, 1.6, 0.8]);
    ctx.L(-11.8, Y0 + 1, 2.55, [1.2, 0.6, 0.3], 0.6, 1.5);
  }
  function* fillGym(ctx, ph) {
    const { W, d, mb, gl, sg } = ctx;
    if (ph === 'pre') {
      return {
        wall: [0.32, 0.33, 0.35],
        band: [1.2, [0.16, 0.16, 0.17]],
        amb: [0.4, 0.41, 0.44],
        ceil: [0.2, 0.2, 0.22],
        floor: () => {
          tiles(ctx, 1, [0.13, 0.13, 0.14], [0.11, 0.11, 0.12]);
          W.face(mb, [3, Y0 + 0.018, 9], [8, 0, 0], [0, 0, 5], [0, 1, 0], [0.12, 0.25, 0.5], 1);
        },
      };
    }
    const cool = [0.95, 1, 1.1];
    for (let a = -9; a <= 13; a += 5.5) {
      for (const b of [3.5, 8.5, 13]) {
        W.box(gl, a - 1, Y0 + d.H - 0.05, b - 0.07, a + 1, Y0 + d.H - 0.01, b + 0.07, [5, 5.2, 5.5]);
        ctx.L(a, Y0 + d.H - 0.25, b, cool, 1.1, 2.8);
      }
    }
    /* mirror wall on the left (lx0) */
    W.face(mb, [d.lx0 + 0.02, Y0 + 0.3, 2], [0, 0, 12], [0, 2.4, 0], [1, 0, 0], [0.55, 0.62, 0.7], 1);
    W.box(mb, d.lx0, Y0 + 0.25, 1.95, d.lx0 + 0.04, Y0 + 0.3, 14.05, C.chrome);
    /* dumbbell rack along the mirror */
    ctx.solid(d.lx0 + 0.3, Y0, 3, d.lx0 + 1, Y0 + 0.8, 12, C.metalD, {});
    for (let z = 3.2; z < 11.9; z += 0.45) {
      for (const y of [0.45, 0.82]) {
        const s = 0.12 + (z - 3) * 0.012;
        W.cyl(mb, d.lx0 + 0.5, Y0 + y - 0.02, z + 0.2 - s, 0.09 + (z - 3) * 0.006, 0.04 + s, [0.12, 0.12, 0.13], 8);
        W.box(mb, d.lx0 + 0.4, Y0 + y + 0.02, z + 0.18, d.lx0 + 0.9, Y0 + y + 0.06, z + 0.22, C.chrome);
      }
    }
    yield; /* benches */
    for (const b of [4, 8, 12]) {
      ctx.solid(-7.2, Y0, b - 0.65, -6.9, Y0 + 0.45, b + 0.65, [0.15, 0.15, 0.16], {
        kind: 'pole',
      });
      W.box(mb, -7.3, Y0 + 0.45, b - 0.65, -6.8, Y0 + 0.53, b + 0.65, [0.55, 0.08, 0.1]);
      for (const s of [-1, 1]) {
        ctx.solid(-7.8, Y0, b + s * 0.6 - 0.05, -7.75, Y0 + 1.25, b + s * 0.6 + 0.05, C.metalD, {
          kind: 'pole',
        });
      }
      W.box(mb, -7.9, Y0 + 1.2, b - 1.1, -7.85, Y0 + 1.24, b + 1.1, C.chrome);
    }
    /* squat rack */
    for (const [a, b] of [
      [-2.4, 4],
      [-0.6, 4],
      [-2.4, 5.6],
      [-0.6, 5.6],
    ]) {
      ctx.solid(a - 0.05, Y0, b - 0.05, a + 0.05, Y0 + 2.3, b + 0.05, [0.85, 0.15, 0.12], {
        kind: 'pole',
      });
    }
    W.box(mb, -2.45, Y0 + 2.25, 4, -0.55, Y0 + 2.3, 5.6, [0.85, 0.15, 0.12]);
    W.cyl(mb, -1.5, Y0 + 1.35, 3.4, 0.02, 0.02, C.chrome, 4);
    W.box(mb, -3, Y0 + 1.33, 4.78, 0, Y0 + 1.37, 4.82, C.chrome);
    for (const a of [-2.8, -0.2]) {
      W.cyl(mb, a, Y0 + 1.1, 4.8, 0.22, 0.05, C.blk, 10);
    }
    yield; /* treadmills by the front window */
    for (let a = 4; a < 14; a += 2.2) {
      ctx.solid(a - 0.45, Y0, 1.6, a + 0.45, Y0 + 0.22, 3.6, [0.14, 0.14, 0.15], {});
      W.box(mb, a - 0.38, Y0 + 0.22, 1.7, a + 0.38, Y0 + 0.24, 3.4, [0.05, 0.05, 0.05]);
      for (const s of [-1, 1]) {
        W.box(mb, a + s * 0.4 - 0.04, Y0 + 0.22, 1.6, a + s * 0.4 + 0.04, Y0 + 1.25, 1.7, C.metalD);
      }
      W.box(mb, a - 0.45, Y0 + 1.2, 1.45, a + 0.45, Y0 + 1.4, 1.75, C.metalD);
      W.box(gl, a - 0.25, Y0 + 1.25, 1.75, a + 0.25, Y0 + 1.37, 1.76, [0.6, 1.6, 2.6]);
    }
    /* heavy bags + mats */
    for (const b of [9.5, 12.5]) {
      W.box(mb, 6.97, Y0 + 2.5, b - 0.03, 7.03, Y0 + d.H, b + 0.03, C.metalD);
      W.cyl(mb, 7, Y0 + 0.9, b, 0.2, 1.6, [0.6, 0.08, 0.08], 10);
      ctx.cols.push([W.bb(6.8, Y0 + 0.9, b - 0.2, 7.2, Y0 + 2.5, b + 0.2), 'pole']);
    }
    W.box(mb, 3, Y0 + 0.003, 9, 11, Y0 + 0.05, 14, [0.12, 0.25, 0.5]);
    W.sign(sg, 1, Y0 + 2.6, d.D - 0.02, [0, 0, -1], 2.6, 0.6, 'GYM');
    W.box(gl, -0.4, Y0 + 2.25, d.D - 0.03, 2.4, Y0 + 2.27, d.D - 0.01, [4, 3.4, 0.6]);
    /* water cooler + lockers */
    ctx.solid(d.lx1 - 3, Y0, d.D - 0.55, d.lx1 - 0.2, Y0 + 1.9, d.D, [0.3, 0.35, 0.42], {});
    for (let a = d.lx1 - 3; a < d.lx1 - 0.3; a += 0.46) {
      W.box(mb, a + 0.02, Y0 + 0.1, d.D - 0.56, a + 0.42, Y0 + 1.8, d.D - 0.55, [0.36, 0.42, 0.5]);
    }
    ctx.solid(d.lx1 - 0.6, Y0, 8, d.lx1 - 0.2, Y0 + 1.2, 8.4, [0.85, 0.88, 0.92], {});
    W.cyl(mb, d.lx1 - 0.4, Y0 + 1.2, 8.2, 0.14, 0.4, [0.4, 0.6, 0.9], 8);
  }
  function* fillHotel(ctx, ph) {
    const { W, d, mb, gl, sg } = ctx;
    if (ph === 'pre') {
      return {
        wall: [0.86, 0.8, 0.68],
        band: [1.2, [0.36, 0.22, 0.12]],
        amb: [0.6, 0.55, 0.48],
        ceil: [0.93, 0.91, 0.86],
        floor: () => {
          tiles(ctx, 1, (i, j) => {
            const a = -16 + i,
              b = 0.4 + j;
            return a > -5 && a < 6 && b > 4 && b < 12 ? [0.55, 0.12, 0.14] : (i + j) % 2 ? [0.86, 0.84, 0.78] : [0.8, 0.78, 0.72];
          });
        },
      };
    }
    const warm = [1.1, 0.97, 0.8];
    for (let a = -12; a <= 12; a += 6) {
      for (const b of [4, 9, 14]) {
        W.cyl(gl, a, Y0 + d.H - 0.08, b, 0.4, 0.06, [4.4, 4, 3.2], 10);
        ctx.L(a, Y0 + d.H - 0.4, b, warm, 1.15, 3.2);
      }
    }
    /* chandelier */
    W.box(mb, -0.01, Y0 + 3.6, 8 - 0.01, 0.01, Y0 + d.H, 8.01, C.metalD);
    for (let k = 0; k < 8; k++) {
      const an = (k / 8) * 6.283;
      W.box(
        gl,
        Math.cos(an) * 0.7 - 0.06,
        Y0 + 3.5,
        8 + Math.sin(an) * 0.7 - 0.06,
        Math.cos(an) * 0.7 + 0.06,
        Y0 + 3.68,
        8 + Math.sin(an) * 0.7 + 0.06,
        [6, 5.2, 3.6],
      );
    }
    ctx.L(0, Y0 + 3.3, 8, warm, 1.3, 3.4);
    /* reception desk + backlit sign */
    ctx.solid(-11, Y0, 12.4, -3, Y0 + 1.1, 13.4, C.woodL, {});
    W.box(mb, -11.1, Y0 + 1.1, 12.3, -2.9, Y0 + 1.16, 13.5, [0.2, 0.18, 0.16]);
    W.box(gl, -10.9, Y0 + 0.15, 12.38, -3.1, Y0 + 0.2, 12.4, [3.5, 2.8, 1.6]);
    W.box(mb, -9, Y0 + 1.16, 12.6, -8.5, Y0 + 1.5, 13.1, C.metalD);
    W.box(mb, -5.5, Y0 + 1.16, 12.6, -5, Y0 + 1.5, 13.1, C.metalD);
    W.box(mb, -7.4, Y0 + 1.16, 12.6, -7.1, Y0 + 1.25, 12.75, [0.85, 0.75, 0.3]);
    W.box(mb, -12, Y0 + 1.6, d.D - 0.08, -2, Y0 + 3.4, d.D, [0.25, 0.16, 0.09]);
    W.box(gl, -11.8, Y0 + 1.65, d.D - 0.09, -2.2, Y0 + 1.69, d.D - 0.08, [3.6, 3, 2]);
    W.sign(sg, -7, Y0 + 2.65, d.D - 0.1, [0, 0, -1], 7, 0.75, 'HOTEL MIRADOR');
    W.sign(sg, -7, Y0 + 1.95, d.D - 0.1, [0, 0, -1], 2.2, 0.25, 'RECEPTION');
    ctx.L(-7, Y0 + 2.4, d.D - 1, warm, 0.8, 2.6);
    yield; /* elevators */
    for (let k = 0; k < 4; k++) {
      const a = 2.5 + k * 3;
      W.box(mb, a - 0.85, Y0, d.D - 0.12, a + 0.85, Y0 + 2.65, d.D, [0.42, 0.3, 0.18]);
      W.box(mb, a - 0.65, Y0, d.D - 0.14, a + 0.65, Y0 + 2.45, d.D - 0.12, [0.72, 0.73, 0.75]);
      W.box(mb, a - 0.005, Y0, d.D - 0.15, a + 0.005, Y0 + 2.45, d.D - 0.14, C.metalD);
      W.box(gl, a - 0.25, Y0 + 2.5, d.D - 0.15, a + 0.25, Y0 + 2.6, d.D - 0.14, [3, 1.4, 0.3]);
      W.box(mb, a + 0.95, Y0 + 1.05, d.D - 0.06, a + 1.07, Y0 + 1.3, d.D - 0.02, C.chrome);
      W.box(gl, a + 0.98, Y0 + 1.1, d.D - 0.065, a + 1.04, Y0 + 1.16, d.D - 0.06, [3, 3, 3.4]);
    }
    W.sign(sg, 7, Y0 + 3.2, d.D - 0.02, [0, 0, -1], 2.6, 0.32, 'ELEVATORS');
    /* columns */
    for (const a of [-6, 6]) {
      for (const b of [5, 11]) {
        W.cyl(mb, a, Y0, b, 0.38, d.H, [0.88, 0.85, 0.78], 12, 0);
        W.cyl(mb, a, Y0, b, 0.45, 0.3, [0.36, 0.22, 0.12], 12, 1);
        ctx.cols.push([W.bb(a - 0.4, Y0, b - 0.4, a + 0.4, Y0 + d.H, b + 0.4), 'building']);
        ctx.blk.push([...W.bb(a - 0.4, Y0, b - 0.4, a + 0.4, Y0 + 2, b + 0.4), 0.5]);
      }
    }
    yield; /* lounge: sofas, armchairs, coffee table, rug */
    const sofa = (a, b, w, dz, face) => {
      const z0 = b - dz / 2,
        z1 = b + dz / 2;
      ctx.solid(a - w / 2, Y0, z0, a + w / 2, Y0 + 0.45, z1, [0.2, 0.3, 0.36], {
        kind: 'pole',
      });
      if (face > 0) {
        ctx.solid(a - w / 2, Y0 + 0.45, z0, a + w / 2, Y0 + 0.9, z0 + 0.22, [0.18, 0.27, 0.33], {
          kind: 'pole',
        });
      } else {
        ctx.solid(a - w / 2, Y0 + 0.45, z1 - 0.22, a + w / 2, Y0 + 0.9, z1, [0.18, 0.27, 0.33], {
          kind: 'pole',
        });
      }
    };
    sofa(-11, 4.2, 2.4, 0.9, 1);
    sofa(-11, 8.3, 2.4, 0.9, -1);
    ctx.solid(-11.6, Y0, 5.6, -10.4, Y0 + 0.42, 6.9, [0.3, 0.18, 0.1], {
      kind: 'pole',
    });
    W.box(mb, -11.62, Y0 + 0.42, 5.58, -10.38, Y0 + 0.45, 6.92, [0.12, 0.1, 0.09]);
    for (const b of [4.6, 7.9]) {
      ctx.solid(-14.6, Y0, b - 0.45, -13.7, Y0 + 0.45, b + 0.45, [0.55, 0.35, 0.2], {
        kind: 'pole',
      });
      ctx.solid(-15, Y0 + 0.45, b - 0.45, -14.6, Y0 + 0.95, b + 0.45, [0.5, 0.32, 0.18], {
        kind: 'pole',
      });
    }
    W.box(mb, -14.9, Y0 + 0.012, 3, -8.5, Y0 + 0.026, 9.5, [0.4, 0.33, 0.25]);
    /* planters */
    for (const [a, b] of [
      [-15, 1.4],
      [15, 1.4],
      [-15, d.D - 1.2],
      [1, 12.6],
      [14.8, 9],
    ]) {
      ctx.solid(a - 0.45, Y0, b - 0.45, a + 0.45, Y0 + 0.7, b + 0.45, [0.35, 0.22, 0.14], {});
      for (let k = 0; k < 5; k++) {
        const an = k * 1.26;
        W.box(
          mb,
          a + Math.cos(an) * 0.25 - 0.25,
          Y0 + 0.7 + k * 0.15,
          b + Math.sin(an) * 0.25 - 0.25,
          a + Math.cos(an) * 0.25 + 0.25,
          Y0 + 1.3 + k * 0.15,
          b + Math.sin(an) * 0.25 + 0.25,
          [0.12, 0.42, 0.18],
        );
      }
    }
    /* luggage trolley */
    ctx.solid(12.5, Y0, 3, 13.9, Y0 + 0.15, 3.8, [0.85, 0.7, 0.25], {
      kind: 'pole',
    });
    for (const a of [12.55, 13.85]) {
      W.box(mb, a - 0.03, Y0, 3.38, a + 0.03, Y0 + 1.8, 3.42, [0.85, 0.7, 0.25]);
    }
    W.box(mb, 12.55, Y0 + 1.75, 3.37, 13.85, Y0 + 1.81, 3.43, [0.85, 0.7, 0.25]);
    W.box(mb, 12.7, Y0 + 0.15, 3.1, 13.3, Y0 + 0.8, 3.7, [0.2, 0.25, 0.5]);
  }
  /* ================= runtime ================= */
  let BOOTED = false,
    mapDone = null;
  const CUTQ = [];
  function drawMap(g) {
    const h = g.hud;
    if (!h || !h.mapImg || mapDone === h.mapImg) {
      return;
    }
    mapDone = h.mapImg;
    try {
      const x = h.mapImg.getContext('2d'),
        B = h.mapB || {
          X0: -880,
          Z0: -900,
          S: 1,
        };
      for (const s of IX.sites) {
        const px = (s.x - B.X0) * B.S,
          pz = (s.z - B.Z0) * B.S;
        x.fillStyle = s.col;
        x.strokeStyle = '#000';
        x.lineWidth = 2;
        x.beginPath();
        x.arc(px, pz, 9, 0, 6.2832);
        x.fill();
        x.stroke();
        x.fillStyle = '#fff';
        x.font = 'bold 12px Arial,sans-serif';
        x.textAlign = 'center';
        x.textBaseline = 'middle';
        x.fillText(s.icon, px, pz + 1);
      }
    } catch {}
  }
  function boot(g) {
    if (BOOTED) {
      return;
    }
    BOOTED = true;
    IX.bootMs = [];
    let t = performance.now();
    try {
      const gs = bootGarage(g);
      if (gs) {
        IX.sites.push(gs);
      }
    } catch (e) {
      IX.err = String((e && e.stack) || e);
      console.error(e);
    }
    IX.bootMs.push(Math.round(performance.now() - t));
    for (const d of SHOPS) {
      t = performance.now();
      try {
        IX.sites.push(bootShop(g, d));
      } catch (e) {
        IX.err = String((e && e.stack) || e);
        console.error(e);
      }
      IX.bootMs.push(Math.round(performance.now() - t));
    }
    try {
      cutCity(g, CUTQ);
    } catch (e) {
      IX.err = String((e && e.stack) || e);
      console.error(e);
    }
    drawMap(g);
  }
  function disposeGroup(grp) {
    grp.traverse(o => {
      if (o.geometry) {
        o.geometry.dispose();
      }
    });
    if (grp.parent) {
      grp.parent.remove(grp);
    }
  }
  const TV = new T3.V3(),
    TV2 = new T3.V3();
  function tick(g, dt) {
    if (!BOOTED || !IX.sites.length) {
      return;
    }
    drawMap(g);
    const pl = g.player,
      pp = pl.vehicle && pl.state === 'car' ? pl.vehicle.group.position : pl.renderPos,
      cam = g.engine.camera.position;
    /* lazy build / dispose (one build per frame) */
    let built = false;
    for (const s of IX.sites) {
      const dd = Math.hypot(pp.x - s.cx, pp.z - s.cz);
      if (!s.group && !s.job && dd < s.buildR && !built && pl.state !== 'craft' && !IX.sites.some(q => q.job)) {
        s.job = s.build();
        s.jobT = 0;
      }
      if (s.job) {
        built = true;
        if (dd > s.dropR + 20) {
          s.job = null;
          continue;
        }
        try {
          const t0 = performance.now();
          let r;
          do {
            r = s.job.next();
          } while (!r.done && performance.now() - t0 < (IX.budget || 3.5));
          s.jobT += performance.now() - t0;
          s.jobF = (s.jobF || 0) + 1;
          if (r.done) {
            s.job = null;
            s.group = r.value;
            g.engine.scene.add(s.group);
            IX.builds++;
            if (s.backing) {
              s.backing.visible = false;
            }
          }
        } catch (e) {
          s.job = null;
          IX.err = String((e && e.stack) || e);
          console.error(e);
          s.buildR = -1;
        }
      } else if (s.group && dd > s.dropR) {
        disposeGroup(s.group);
        s.group = null;
        IX.disposes++;
        if (s.backing) {
          s.backing.visible = true;
        }
        if (s.cols) {
          for (const c of s.cols) {
            g.physics.handles.delete(c.handle);
            g.physics.world.removeCollider(c, false);
          }
          s.cols = null;
        }
      }
    }
    IX.live = IX.sites.filter(s => s.group).length;
    /* doors + barrier */
    for (const s of IX.sites) {
      for (const dr of s.doors) {
        const near = (Math.hypot(pp.x - dr.ox, pp.z - dr.oz) < 3.2 && Math.abs(pp.y - 0.9) < 3) || !!(g.police && g.police.cops.some(c => c.alive && Math.hypot(c.pos.x - dr.ox, c.pos.z - dr.oz) < 2.6 && Math.abs(c.pos.y) < 2));
        dr.open = damp(dr.open, near ? 1 : 0, near ? 7 : 4, dt);
        dr.grp.position.set(dr.dir[0] * dr.hw * dr.open, 0, 0);
        dr.grp.updateMatrix();
      }
      if (s.arm) {
        const a = s.arm,
          near = Math.hypot(pp.x - a.x, pp.z - a.z) < 16 && pp.y > -2;
        a.a = damp(a.a, near ? 1 : 0, near ? 3 : 1.5, dt);
        a.piv.rotation.x = a.a * 1.45;
        a.piv.updateMatrix();
      }
    }
    /* indoor light: exposure, sun and sky light, interior material brightness */
    let kt = 0,
      zs = null;
    for (const s of IX.sites) {
      const k = s.kAt(cam.x, cam.y, cam.z);
      if (k > kt) {
        kt = k;
        zs = s;
      }
    }
    if (zs) {
      IX.ksite = zs;
    }
    IX.k = damp(IX.k, kt, kt > IX.k ? 3.5 : 2.5, dt);
    const z = IX.ksite,
      k = IX.k,
      sky = g.sky,
      E0 = sky.exposure;
    if (z && k > 0.001) {
      sky.exposure = lerp(E0, z.Ein, k);
      try {
        const cs = sky.csm;
        if (cs && cs.lights) {
          for (const q of cs.lights) {
            q.intensity *= 1 - z.sunCut * k;
          }
        }
      } catch {}
      g.engine.scene.environmentIntensity *= 1 - z.envCut * k;
      const b = g.engine.bloom;
      if (b && b.luminanceMaterial) {
        b.luminanceMaterial.threshold = 0.9 / sky.exposure;
      }
    }
    if (MAT) {
      const Ein = z ? z.Ein : 0.58,
        f = lerp(Math.pow(Ein / Math.max(0.05, E0), 0.7), 1, k);
      MAT.base.color.setScalar(f);
      MAT.glow.color.setScalar(f);
      MAT.signI.color.setScalar(2 * f);
      MAT.glass.color.setRGB(0.56 * f, 0.72 * f, 0.8 * f);
      MAT.signX.color.setScalar(clamp(0.8 / Math.max(0.05, sky.exposure), 0.18, 2.4));
    }
    /* area label when the player walks or drives in */
    let ps = null;
    for (const s of IX.sites) {
      if (s.inside(pp.x, pp.y, pp.z)) {
        ps = s;
        break;
      }
    }
    if (ps !== IX.zone) {
      IX.zone = ps;
      if (ps && g.state === 'play' && g.hud) {
        g.hud.area(ps.label || ps.name);
      }
    }
  }
  /* camera: closer, never through the ceiling or walls while inside */
  const CV = new T3.V3(),
    CV2 = new T3.V3(),
    CV3 = new T3.V3();
  function cam(cc, dt, pl, inp) {
    if (!BOOTED) {
      return false;
    }
    const veh = pl.state === 'car' && pl.vehicle ? pl.vehicle : null;
    if (!veh && pl.state !== 'foot' && pl.state !== 'down' && pl.state !== 'dead') {
      return false;
    }
    const p = veh ? veh.group.position : pl.renderPos;
    let s = null;
    for (const q of IX.sites) {
      if ((q.camIn || q.inside)(p.x, p.y + (veh ? 0 : 0.9), p.z)) {
        s = q;
        break;
      }
    }
    if (!s) {
      IX.camSite = null;
      IX.cap = null;
      return false;
    }
    IX.camSite = s;
    const C0 = cc.cam.position;
    if (veh) {
      cc.carCam(dt, veh);
      if (cc.carMode === 2) {
        return true;
      }
      const dir = cc.cam.getWorldDirection(CV),
        look = CV2.copy(C0).addScaledVector(dir, 8);
      const T = veh.T || {
          H: 1.5,
        },
        pv = CV3.set(p.x, p.y + T.H * 0.7 + 0.35, p.z);
      let off = C0.clone().sub(pv),
        dl = off.length(),
        mx = s.kind === 'garage' ? 6.2 : 5;
      IX.cd = IX.cd == null ? Math.min(dl, mx) : damp(IX.cd, Math.min(dl, mx), 5, dt);
      if (dl > IX.cd) {
        C0.copy(pv).addScaledVector(off, IX.cd / dl);
      }
      const ce = s.ceil(p.x, p.z),
        cc2 = s.ceil(C0.x, C0.z);
      if (ce != null) {
        const tgt = ce - 0.35;
        IX.cap = IX.cap == null ? Math.max(C0.y, tgt) : damp(IX.cap, tgt, 8, dt);
        if (cc2 != null) {
          IX.cap = Math.min(IX.cap, tgt);
        }
        if (C0.y > IX.cap) {
          C0.y = IX.cap;
        }
      }
      cc.cam.lookAt(look);
      return true;
    }
    IX.cd = null;
    cc.site = s; // game/footcam.js keeps the camera below this ceiling and inside these walls
    cc.footCam(dt, pl);
    cc.site = null;
    return true;
  }
  IX.api = {
    MB,
    lighter,
    roomAO,
    mats,
    mesh,
    signQuad,
    SHOPS,
    tiles,
    colBox,
    C,
    PROD,
    Y0,
    F,
    CE,
    T3,
    getMAT: () => MAT,
  };
  HWX.boot.push(g => boot(g));
  HWX.tick.push((g, dt) => {
    const t0 = performance.now();
    try {
      tick(g, dt);
    } catch (e) {
      IX.err = String((e && e.stack) || e);
    }
    const ms = performance.now() - t0;
    if (ms > IX.tickMax) {
      IX.tickMax = ms;
    }
  });
  HWX.cam.push((cc, dt, pl, inp) => {
    try {
      return cam(cc, dt, pl, inp);
    } catch (e) {
      IX.err = String((e && e.stack) || e);
      return false;
    }
  });
})();
