import * as THREE from 'three';
import { ChunkedBuilder, GB } from './geom.js';
import { ROADTYPES, MAP } from './citygen.js';
import { bed } from './shore.js';
import { ROAD_ATTR, PAINT_UV, groundRect } from './ground.js';
import { PORT } from './port.js';

const CURB = 0.15;
const WHITE = [0.62, 0.62, 0.59], YELLOW = [0.66, 0.44, 0.06];

// Streets, sidewalks with rounded kerbs, road paint, medians, lot ground, beach and sea walls.
export function buildGround(e, t, n) {
  let { xr: r, zr: i, nodes: a, blocks: o } = e;
  // carriageways between the junctions, with a ramp towards the stop lines (see aRoad in ground.js), and the junctions themselves
  const TYPE = { street: 1, avenue: 2, drive: 3 };
  for (let rd of [...r, ...i]) {
    const z = rd.axis === 'z', cross = a.filter(n => (z ? n.x === rd.pos : n.z === rd.pos)).map(n => (z ? [n.z - n.hz, n.z + n.hz] : [n.x - n.hx, n.x + n.hx])).sort((p, q) => p[0] - q[0]);
    for (let k = 0; k + 1 < cross.length; k++) {
      const c0 = cross[k][1], c1 = cross[k + 1][0], m = Math.min(16, (c1 - c0) / 2), S = [c0, c0 + m, c1 - m, c1];
      for (let q = 0; q < 3; q++) { if (S[q + 1] - S[q] < 0.05) continue; const f = (x, w) => { const al = z ? w : x; return [z ? x - rd.pos : w - rd.pos, rd.half, TYPE[rd.type] + (z ? 0 : 8), Math.max(0, 1 - Math.min(al - c0, c1 - al) / m)]; }, u = t.get(z ? rd.pos : (S[q] + S[q + 1]) / 2, z ? (S[q] + S[q + 1]) / 2 : rd.pos, 'road', ROAD_ATTR); if (z) groundRect(u, rd.pos - rd.half, S[q], rd.pos + rd.half, S[q + 1], 0, f); else groundRect(u, S[q], rd.pos - rd.half, S[q + 1], rd.pos + rd.half, 0, f); }
    }
  }
  for (const n of a) groundRect(t.get(n.x, n.z, 'road', ROAD_ATTR), n.x - n.hx, n.z - n.hz, n.x + n.hx, n.z + n.hz, 0, x => [x - n.x, n.hx, 4, 0]);
  let s = (x, z) => t.get(x, z, 'paint'),
    c = 0.012,
    l = (b, x0, z0, x1, z1, w, col) => {
      let dx = x1 - x0,
        dz = z1 - z0,
        L = Math.hypot(dx, dz) || 1,
        nx = ((-dz / L) * w) / 2,
        nz = ((dx / L) * w) / 2;
      b.quad([x0 - nx, c, z0 - nz], [x0 + nx, c, z0 + nz], [x1 + nx, c, z1 + nz], [x1 - nx, c, z1 - nz], PAINT_UV, col);
    },
    u = (x0, z0, x1, z1, w, col, dash = 3, gap = 6) => {
      let L = Math.hypot(x1 - x0, z1 - z0),
        ux = (x1 - x0) / L,
        uz = (z1 - z0) / L;
      for (let s2 = 0; s2 < L; s2 += dash + gap) {
        let e = Math.min(s2 + dash, L);
        l(s(x0 + ux * s2, z0 + uz * s2), x0 + ux * s2, z0 + uz * s2, x0 + ux * e, z0 + uz * e, w, col);
      }
    },
    d = rd => {
      let cross = a
          .filter(n => (rd.axis === 'z' ? n.x === rd.pos : n.z === rd.pos))
          .map(n => ({
            a: rd.axis === 'z' ? n.z : n.x,
            h: rd.axis === 'z' ? n.hz : n.hx,
            n: n,
          }))
          .sort((p, q) => p.a - q.a),
        out = [];
      for (let i = 0; i < cross.length - 1; i++) {
        out.push({
          a0: cross[i].a + cross[i].h,
          a1: cross[i + 1].a - cross[i + 1].h,
          n0: cross[i].n,
          n1: cross[i + 1].n,
        });
      }
      return out;
    };
  e.segments = [];
  for (let rd of [...r, ...i]) {
    let T = ROADTYPES[rd.type];
    for (let s2 of d(rd)) {
      let P = (a, o) => (rd.axis === 'z' ? [rd.pos + o, a] : [a, rd.pos + o]),
        a0 = s2.a0 + 3.2,
        a1 = s2.a1 - 3.2;
      if (!(a1 - a0 < 4)) {
        if (
          (e.segments.push({
            rd: rd,
            a0: s2.a0,
            a1: s2.a1,
            n0: s2.n0,
            n1: s2.n1,
          }),
          T.median > 0)
        ) {
          let m0 = s2.a0 + 9,
            m1 = s2.a1 - 9;
          if (m1 - m0 > 6) {
            let hw = T.median / 2 - 0.15,
              [x0, z0] = P(m0, -hw),
              [x1, z1] = P(m1, hw),
              X0 = Math.min(x0, x1),
              X1 = Math.max(x0, x1),
              Z0 = Math.min(z0, z1),
              Z1 = Math.max(z0, z1);
            t.get((X0 + X1) / 2, (Z0 + Z1) / 2, 'grass').hrect(X0, Z0, X1, Z1, 0.16999999999999998);
            let k = t.get((X0 + X1) / 2, (Z0 + Z1) / 2, 'curb');
            k.wall(X0, Z1, X1, Z1, 0, 0.16999999999999998);
            k.wall(X1, Z1, X1, Z0, 0, 0.16999999999999998);
            k.wall(X1, Z0, X0, Z0, 0, 0.16999999999999998);
            k.wall(X0, Z0, X0, Z1, 0, 0.16999999999999998);
            n.push({
              x: (X0 + X1) / 2,
              y: CURB / 2,
              z: (Z0 + Z1) / 2,
              hx: (X1 - X0) / 2,
              hy: 0.08499999999999999,
              hz: (Z1 - Z0) / 2,
              kind: 'curb',
            });
            (e.medians = e.medians || []).push({
              rd: rd,
              x0: X0,
              z0: Z0,
              x1: X1,
              z1: Z1,
            });
          }
          for (let sg of [-1, 1]) {
            let o = sg * (T.median / 2 + T.lw),
              [x0, z0] = P(a0, o),
              [x1, z1] = P(a1, o);
            u(x0, z0, x1, z1, 0.12, WHITE, 3, 7);
          }
          for (let sg of [-1, 1]) {
            let o = sg * (T.median / 2 + 0.15),
              [x0, z0] = P(s2.a0 + 4.3, o),
              [x1, z1] = P(s2.a1 - 4.3, o);
            l(s((x0 + x1) / 2, (z0 + z1) / 2), x0, z0, x1, z1, 0.12, YELLOW);
          }
        } else {
          for (let o of [-0.13, 0.13]) {
            let [x0, z0] = P(a0 + 1.1, o),
              [x1, z1] = P(a1 - 1.1, o);
            l(s((x0 + x1) / 2, (z0 + z1) / 2), x0, z0, x1, z1, 0.11, YELLOW);
          }
          if (T.parking) {
            for (let sg of [-1, 1]) {
              let o = sg * T.lw,
                [x0, z0] = P(a0, o),
                [x1, z1] = P(a1, o);
              l(s((x0 + x1) / 2, (z0 + z1) / 2), x0, z0, x1, z1, 0.11, WHITE);
            }
          }
        }
        for (let [end, dirSign] of [
          [s2.a0, 1],
          [s2.a1, -1],
        ]) {
          let half = rd.half - (T.parking || 0),
            cw0 = end + dirSign * 0.6,
            cw1 = end + dirSign * 3.4;
          for (let o = -rd.half + 0.5; o < rd.half - 0.3; o += 1.1) {
            let [x0, z0] = P(Math.min(cw0, cw1), o + 0.3),
              [x1, z1] = P(Math.max(cw0, cw1), o + 0.3);
            l(s(x0, z0), x0, z0, x1, z1, 0.55, WHITE);
          }
          let sl = end + dirSign * 4,
            side = rd.axis === 'z' ? dirSign : -dirSign,
            o0 = side > 0 ? T.median / 2 : -half,
            o1 = side > 0 ? half : -T.median / 2,
            [x0, z0] = P(sl, o0),
            [x1, z1] = P(sl, o1);
          l(s(x0, z0), x0, z0, x1, z1, 0.45, WHITE);
        }
      }
    }
  }
  for (let b of o) {
    let outer = roundedRect(b.x0, b.z0, b.x1, b.z1, 4.5, 6),
      inner = [
        [b.ix0, b.iz0],
        [b.ix1, b.iz0],
        [b.ix1, b.iz1],
        [b.ix0, b.iz1],
      ],
      tri = THREE.ShapeUtils.triangulateShape(
        outer.map(p => new THREE.Vector2(p[0], p[1])),
        [inner.map(p => new THREE.Vector2(p[0], p[1]))],
      ),
      all = outer.concat(inner),
      g = t.get(b.cx, b.cz, 'walk', ROAD_ATTR),
      base = g.vc, tone = { deco: 1, collins: 2, downtown: 2 }[b.district] || 0;
    for (let p of all) {
      g.set('aRoad', [inner.includes(p) ? 4.4 : 0, 1, tone, 0]).vert(p[0], CURB, p[1], 0, 1, 0, p[0], -p[1]);
    }
    for (let t2 of tri) {
      let A = all[t2[0]],
        Bp = all[t2[1]],
        C = all[t2[2]];
      if ((Bp[0] - A[0]) * (C[1] - A[1]) - (Bp[1] - A[1]) * (C[0] - A[0]) < 0) {
        g.tri(base + t2[0], base + t2[1], base + t2[2]);
      } else {
        g.tri(base + t2[0], base + t2[2], base + t2[1]);
      }
    }
    let k2 = t.get(b.cx, b.cz, 'curb', ROAD_ATTR),
      u = 0;
    for (let i = 0; i < outer.length; i++) {
      let p = outer[i],
        q = outer[(i + 1) % outer.length];
      k2.set('aRoad', [0, 1, i % 7 === 6 ? 0 : (b.cx * 7 + b.cz + i) % 3 < 1.4 ? 1 : 2, 0]); // the round corners are painted: no parking
      u += k2.wall(q[0], q[1], p[0], p[1], 0, CURB, u);
    }
    groundRect(t.get(b.cx, b.cz, 'road', ROAD_ATTR), b.x0, b.z0, b.x1, b.z1, -0.004, () => [20, 1, 4, 0]);
    t.get(b.cx, b.cz, 'concrete').hrect(b.ix0, b.iz0, b.ix1, b.iz1, 0.148);
    let sw = (x0, z0, x1, z1) =>
      n.push({
        x: (x0 + x1) / 2,
        y: CURB / 2 - 0.05,
        z: (z0 + z1) / 2,
        hx: Math.abs(x1 - x0) / 2,
        hy: 0.125,
        hz: Math.abs(z1 - z0) / 2,
        kind: 'curb',
      });
    sw(b.x0 + 1, b.z0, b.x1 - 1, b.z1);
    sw(b.x0, b.z0 + 1, b.x1, b.z1 - 1);
  }
  let f = {
      x0: MAP.x0,
      x1: MAP.beachX0,
      z0: MAP.z0,
      z1: MAP.z1,
    },
    p = r[r.length - 1],
    m = i[0].pos - i[0].half,
    h = i[i.length - 1].pos + i[i.length - 1].half,
    g = r[0].pos - r[0].half,
    _ = p.pos + p.half,
    v = (x0, z0, x1, z1, key = 'pavers') => {
      for (let x = x0; x < x1 - 0.01; x += 120) {
        for (let z = z0; z < z1 - 0.01; z += 120) {
          const b = t.get(x + 1, z + 1, key, key === 'road' ? ROAD_ATTR : undefined); if (key === 'road') b.set('aRoad', [0, 0, 0, 0]);
          b.hrect(x, z, Math.min(x + 120, x1), Math.min(z + 120, z1), CURB);
        }
      }
      n.push({
        x: (x0 + x1) / 2,
        y: CURB / 2 - 0.05,
        z: (z0 + z1) / 2,
        hx: (x1 - x0) / 2,
        hy: 0.125,
        hz: (z1 - z0) / 2,
        kind: 'curb',
      });
    };
  v(f.x0, f.z0, _, m - 4.5);
  v(g, m - 4.5, _, m, 'walk');
  v(f.x0, h + 4.5, _, f.z1);
  v(g, h, _, h + 4.5, 'walk');
  v(f.x0, m - 4.5, PORT.apron, h + 4.5, 'concrete'); // the port: concrete where the cranes roll, asphalt behind it
  v(PORT.apron, m - 4.5, g - 4.5, h + 4.5, 'road');
  v(g - 4.5, m - 4.5, g, h + 4.5, 'walk');
  let y = (x0, z0, x1, z1) => {
    t.get((x0 + x1) / 2, (z0 + z1) / 2, 'curb').wall(x0, z0, x1, z1, 0, CURB);
  };
  y(g, m, _, m);
  y(_, h, g, h);
  y(g, h, g, m);
  let b = (x0, z0, x1, z1) => {
    t.get((x0 + x1) / 2, (z0 + z1) / 2, 'concrete').wall(x0, z0, x1, z1, MAP.seaY - 2, CURB);
  };
  b(f.x0, f.z1, f.x0, f.z0);
  b(f.x0, f.z0, MAP.beachX0, f.z0);
  b(MAP.beachX0, f.z1, f.x0, f.z1);
  let x = _,
    S = MAP.beachX0;
  for (let z = f.z0; z < f.z1; z += 100) {
    let z1 = Math.min(z + 100, f.z1);
    t.get(x + 2, z + 50, 'walk').hrect(x, z, x + 4.6, z1, CURB);
    t.get(x + 7, z + 50, 'pavers').hrect(x + 4.6, z, x + 10.6, z1, CURB);
    t.get((x + S) / 2, z + 50, 'grass').hrect(x + 10.6, z, S, z1, CURB);
  }
  y(x, m, x, h);
  e.promenade = {
    x0: x + 4.6,
    x1: S,
  };
  n.push({
    x: (x + S) / 2,
    y: CURB / 2 - 0.05,
    z: 0,
    hx: (S - x) / 2,
    hy: 0.125,
    hz: (f.z1 - f.z0) / 2,
    kind: 'curb',
  });
  n.push({
    x: (f.x0 + f.x1) / 2,
    y: -0.5,
    z: 0,
    hx: (f.x1 - f.x0) / 2,
    hy: 0.5,
    hz: (f.z1 - f.z0) / 2,
    kind: 'ground',
  });
  n.push({
    x: (x + S) / 2,
    y: CURB / 2 - 0.05,
    z: 0,
    hx: (S - x) / 2,
    hy: 0.125,
    hz: (f.z1 - f.z0) / 2,
    kind: 'curb',
  });
}

export function roundedRect(x0, z0, x1, z1, r, seg) {
  const pts = [];
  const corner = (cx, cz, a0) => { for (let i = 0; i <= seg; i++) { const a = a0 + (i / seg) * (Math.PI / 2); pts.push([cx + Math.cos(a) * r, cz + Math.sin(a) * r]); } };
  // counter-clockwise in x/z as seen from above with -z up: go around NW -> NE -> SE -> SW
  corner(x1 - r, z0 + r, -Math.PI / 2);
  corner(x1 - r, z1 - r, 0);
  corner(x0 + r, z1 - r, Math.PI / 2);
  corner(x0 + r, z0 + r, Math.PI);
  return pts;
}

// height of the sand for people, props and boats (its shape: world/shore.js). Without z: a beach without dunes and bends
export function beachHeight(x, z) { return x <= MAP.beachX0 ? CURB : z === undefined ? bed(x, 40) - (x > 520 ? 0.02 : 0) : bed(x, z); }
