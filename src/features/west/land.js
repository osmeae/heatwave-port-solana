// Isla Brava: the ground, the bridge over the canal, the roads, the car park, the garden in the middle and the sports car hire.
// The places themselves are in terminal.js, speedway.js and funland.js. The plan (where what is): world/isle.js.
import * as THREE from 'three';
import { WEST, CROSS } from '../../world/citygen.js';
import { ROADS, RD, T2, TRACK, FUN, BLOCK, LOT2, EXOTIC, LAMPS, deckY } from '../../world/isle.js';
import { membership, GROUPS } from '../../world/physics.js';
import { ROAD_ATTR, groundRect } from '../../world/ground.js';
import { Y, PY, WH, YE, dice } from './kit.js';

export const SQUARE = { x: -1096, z: 193, r: 9 }; // fountain in the garden

// a raised slab with kerb: pavement
export function slab(k, x0, z0, x1, z1, key = 'walk', h = 0.15) {
  k.rect(key, x0, z0, x1, z1, h); const b = k.at((x0 + x1) / 2, (z0 + z1) / 2, 'curb'); b.wall(x0, z1, x1, z1, Y, h); b.wall(x1, z1, x1, z0, Y, h); b.wall(x1, z0, x0, z0, Y, h); b.wall(x0, z0, x0, z1, Y, h);
  k.solid((x0 + x1) / 2, h - 0.15, (z0 + z1) / 2, (x1 - x0) / 2, 0.15, (z1 - z0) / 2, 'curb');
}
// a flat area with rectangles cut out of it, in as few pieces as possible
export function lawn(k, key, R, holes, y = Y) {
  const X = [...new Set([R[0], R[2], ...holes.flatMap((h) => [h[0], h[2]])])].filter((v) => v >= R[0] && v <= R[2]).sort((a, b) => a - b), Z = [...new Set([R[1], R[3], ...holes.flatMap((h) => [h[1], h[3]])])].filter((v) => v >= R[1] && v <= R[3]).sort((a, b) => a - b);
  for (let j = 0; j + 1 < Z.length; j++) { const zc = (Z[j] + Z[j + 1]) / 2; let run = null; for (let i = 0; i < X.length; i++) { const xc = (X[i] + X[i + 1]) / 2, ok = i + 1 < X.length && !holes.some((h) => xc > h[0] && xc < h[2] && zc > h[1] && zc < h[3]); if (ok && run === null) run = X[i]; if (run !== null && (!ok || X[i + 1] - run > 160)) { if (X[i] - run > 0.01) k.rect(key, run, Z[j], X[i], Z[j + 1], y); run = ok ? X[i] : null; } } }
}
// rows of parking bays along x; `face` = the way the nose points (+1 = south)
export function bays(k, spots, x0, x1, z, face, { w = 2.8, l = 5, share = 0.5, seed = 1, type } = {}) {
  const r = dice(seed * 7919), n = Math.floor((x1 - x0) / w); for (let i = 0; i <= n; i++) k.line(x0 + i * w, z, x0 + i * w, z + face * l, 0.11);
  k.line(x0, z + face * l, x0 + n * w, z + face * l, 0.11); for (let i = 0; i < n; i++) if (r() < share && spots) spots.push({ x: x0 + (i + 0.5) * w, z: z + face * 2.7, yaw: r() < 0.78 ? (face > 0 ? 0 : Math.PI) : face > 0 ? Math.PI : 0, used: null, lot: true, ...(type ? { type } : {}) });
}

export function* land(k, W) {
  const g = k.g, sp = (g.traffic && g.traffic.parkedSpots) || [], I = WEST, [A, B, C, D] = ROADS, cut = [];
  const pave = (key, x0, z0, x1, z1) => { cut.push([x0, z0, x1, z1]); k.rect(key, x0, z0, x1, z1, Y); };
  // ---------- roads ----------
  k.street('x', 160, B.pos + RD, D.pos - RD); k.street('x', 160, D.pos + RD, CROSS.x0, RD, 1, 0); cut.push([B.pos - RD, 154, CROSS.x0, 166]); k.street('x', 225, B.pos + RD, D.pos - RD); cut.push([B.pos - RD, 219, D.pos + RD, 231]);
  for (const r of [B, D]) { k.street('z', r.pos, 166, 219); cut.push([r.pos - RD, 166, r.pos + RD, 219]); for (const z of [160, 225]) k.rect('road', r.pos - RD, z - RD, r.pos + RD, z + RD, Y); } k.street('z', B.pos, 231, 258, RD, 1, 0); cut.push([B.pos - RD, 231, B.pos + RD, 258]); k.street('z', D.pos, 112, 154, RD, 0, 1); cut.push([D.pos - RD, 112, D.pos + RD, 154]); k.street('z', -1418, 120, 154, RD, 0, 0); cut.push([-1424, 120, -1412, 154]);
  const yy = (x0, z0, x1, z1) => { const s = x0 === x1 ? [0.13, 0] : [0, 0.13]; for (const e of [-1, 1]) k.line(x0 + e * s[0], z0 + e * s[1], x1 + e * s[0], z1 + e * s[1], 0.11, YE); }, ed = (x0, z0, x1, z1) => k.line(x0, z0, x1, z1, 0.12);
  yy(-1445, 160, -1424, 160); yy(-1412, 160, -902, 160); yy(-882, 160, -872, 160); yy(-1445, 225, -902, 225); yy(-1455, 170, -1455, 215); yy(-1455, 235, -1455, 256); yy(-892, 170, -892, 215); yy(-892, 114, -892, 150);
  ed(-1461, 154.4, -1424.4, 154.4); ed(-1411.6, 154.4, -898.4, 154.4); ed(-885.6, 154.4, -872, 154.4); ed(-1448.6, 165.6, -1176.4, 165.6); ed(-1163.6, 165.6, -1024, 165.6); ed(-906, 165.6, -898.4, 165.6); ed(-885.6, 165.6, -872, 165.6);
  ed(-1448.6, 219.4, -1176.4, 219.4); ed(-1163.6, 219.4, -898.4, 219.4); ed(-1448.6, 230.6, -956, 230.6); ed(-936, 230.6, -886.4, 230.6); for (const x of [-1460.6, -1449.4]) ed(x, 166, x, 219); ed(-1460.6, 154.4, -1460.6, 256); for (const x of [-897.6, -886.4]) { ed(x, 166, x, 219); ed(x, 114, x, 154); }
  for (const [x0, z0, x1, z1] of [[-882, 154.6, -882, 159.7], [-902, 160.3, -902, 165.4], [-897.4, 150, -892.3, 150], [-891.7, 170, -886.6, 170], [-897.4, 215, -892.3, 215], [-902, 225.3, -902, 230.4], [-1445, 219.6, -1445, 224.7], [-1454.7, 215, -1449.6, 215], [-1460.4, 170, -1455.3, 170], [-1445, 154.6, -1445, 159.7]]) k.line(x0, z0, x1, z1, 0.4);
  const zebra = (x, z, along) => { for (let o = -5.4; o < 5.5; o += 0.9) along ? k.line(x + o, z - 1.6, x + o, z + 1.6, 0.45) : k.line(x - 1.6, z + o, x + 1.6, z + o, 0.45); };
  for (const x of [-1340, -1260, -1180]) zebra(x, 160, false); zebra(-946, 225, false);
  yield;
  // ---------- the bridge ----------
  {
    const n = 36, X = (i) => CROSS.x1 - ((CROSS.x1 - CROSS.x0) * i) / n, z0 = 153.55, z1 = 166.45, v = [], ix = [], soffit = (x) => { const t = Math.abs((CROSS.x1 - x) / 36 - 1); return Math.max(-3.4, deckY(x) - 0.75 - 3.6 * t ** 2.6); };
    groundRect(k.t.get(-773, 160, 'road', ROAD_ATTR), -800, 154, -746, 166, 0.162, (x, z) => [z - 160, 6, 9, Math.max(0, 1 - (-746 - x) / 16)]); k.quad('road', [-744.5, 0.004, 154], [-744.5, 0.004, 166], [-746, 0.162, 166], [-746, 0.162, 154], [0, 1, 0]);
    yy2(k, -746.5, -800, 0.176); k.line(-750, 154.4, -800, 154.4, 0.12, WH, 0, 0, 0.176); k.line(-750, 165.6, -800, 165.6, 0.12, WH, 0, 0, 0.176); k.line(-750.5, 154.6, -750.5, 159.7, 0.4, WH, 0, 0, 0.176);
    v.push(-744.5, 0, 154, -744.5, 0, 166, -746, 0.158, 154, -746, 0.158, 166, -800, 0.158, 154, -800, 0.158, 166); ix.push(0, 2, 1, 1, 2, 3, 2, 4, 3, 3, 4, 5);
    for (let i = 0; i <= n; i++) { const x = X(i), y = deckY(x); v.push(x, y, z0, x, y, z1); if (i < n) { const o = 6 + i * 2; ix.push(o, o + 2, o + 1, o + 1, o + 2, o + 3); } }
    k.tris(v, ix, 'ground');
    for (let i = 0; i < n; i++) {
      const a = X(i), b = X(i + 1), ya = deckY(a), yb = deckY(b), sa = soffit(a), sb = soffit(b); { const q = k.t.get((a + b) / 2, 160, 'road', ROAD_ATTR), o = q.vc, n1 = Math.hypot(a - b, ya - yb), nx = -(ya - yb) / n1, ny = (a - b) / n1; for (const [x, y, z] of [[b, yb, 166], [a, ya, 166], [a, ya, 154], [b, yb, 154]]) { q.set('aRoad', [z - 160, 6, 9, 0]); q.vert(x, y, z, nx, ny, 0, x, -z); } q.idx.push(o, o + 1, o + 2, o, o + 2, o + 3); }
      for (const o of [-0.13, 0.13]) k.quad('paint', [a, ya + 0.02, 160 + o - 0.055], [a, ya + 0.02, 160 + o + 0.055], [b, yb + 0.02, 160 + o + 0.055], [b, yb + 0.02, 160 + o - 0.055], [0, 1, 0], YE);
      for (const [z, s] of [[z0, -1], [z1, 1]]) {
        const zi = z - s * 0.45, zo = z + s * 0.05; k.quad('white', [a, sa, zo], [b, sb, zo], [b, yb + 0.3, zo], [a, ya + 0.3, zo], [0, 0, s]); k.quad('white', [a, ya, zi], [b, yb, zi], [b, yb + 0.3, zi], [a, ya + 0.3, zi], [0, 0, -s]); k.quad('white', [a, ya + 0.3, zi], [b, yb + 0.3, zi], [b, yb + 0.3, zo], [a, ya + 0.3, zo], [0, 1, 0]);
        k.quad('white', [a, ya + 0.86, zi - s * 0.03], [b, yb + 0.86, zi - s * 0.03], [b, yb + 1.04, zi - s * 0.03], [a, ya + 1.04, zi - s * 0.03], [0, 0, -s]); k.quad('white', [a, ya + 0.86, zo], [b, yb + 0.86, zo], [b, yb + 1.04, zo], [a, ya + 1.04, zo], [0, 0, s]); k.quad('white', [a, ya + 1.04, zi - s * 0.03], [b, yb + 1.04, zi - s * 0.03], [b, yb + 1.04, zo], [a, ya + 1.04, zo], [0, 1, 0]);
        k.small(); for (const t of [0.17, 0.5, 0.83]) k.box('white', a + (b - a) * t, ya + (yb - ya) * t + 0.58, z - s * 0.2, 0.17, 0.58, 0.17); k.small(false);
      }
      k.quad('concrete', [a, sa, z0], [b, sb, z0], [b, sb, z1], [a, sa, z1], [0, -1, 0]);
    }
    for (let i = 0; i < 12; i++) { const a = X(i * 3), b = X(i * 3 + 3), ya = deckY(a), yb = deckY(b), l = Math.hypot(b - a, yb - ya) / 2 + 0.05, p = Math.atan2(yb - ya, b - a) + Math.PI; for (const z of [z0 + 0.2, z1 - 0.2]) k.solid((a + b) / 2, (ya + yb) / 2 + 0.52, z, l, 0.54, 0.25, 'building', 0, { x: 0, y: 0, z: Math.sin(p / 2), w: Math.cos(p / 2) }); k.solid((a + b) / 2, (ya + yb) / 2 - 0.45, 160, l, 0.38, 6.6, 'ground', 0, { x: 0, y: 0, z: Math.sin(p / 2), w: Math.cos(p / 2) }); }
    for (const x of [-799.6, -872.2]) for (const z of [z0 - 0.25, z1 + 0.25]) { const y = deckY(x); k.block('white', x, y + 0.75, z, 1.3, 1.6, 1.3); k.box('white', x, y + 1.62, z, 1.6, 0.16, 1.6); globe(k, W, x, y + 1.7, z, 1.6); }
    for (const x of [-818, -836, -854]) for (const [z, s] of [[z0, -1], [z1, 1]]) globe(k, W, x, deckY(x) + 1.04, z - s * 0.2, 2.6);
  }
  yield;
  // ---------- edges: cars stay on land ----------
  const CARW = membership(GROUPS.STATIC, GROUPS.CAR), P = g.physics, R = P.R, wall = (x0, z0, x1, z1) => { const c = P.world.createCollider(R.ColliderDesc.cuboid(Math.max(1, (x1 - x0) / 2), 4.75, Math.max(1, (z1 - z0) / 2)).setTranslation((x0 + x1) / 2, -2.25, (z0 + z1) / 2).setCollisionGroups(CARW)); void c; };
  wall(-871, 119, -871, 153.4); wall(-871, 166.6, -871, 592); wall(I.x0, 591, -872, 591); wall(-1611, 118, -1611, 592);
  k.solid((I.x0 + I.x1) / 2, Y - 0.5, (I.z0 + I.z1) / 2, (I.x1 - I.x0) / 2, 0.5, (I.z1 - I.z0) / 2, 'ground');
  // ---------- pavements ----------
  const S = (x0, z0, x1, z1) => { cut.push([x0, z0, x1, z1]); slab(k, x0, z0, x1, z1); };
  S(-1408, 148, -1112, 154); S(BLOCK.x0, 166, -1176, 169.5); S(-1164, 166, -1024, 169.5); S(BLOCK.x0, 216, -1400, 219); S(-1160, 216, BLOCK.x1, 219); S(-1449, 231, -956, 234); S(-936, 231, -886, 234); S(-1111, 151, -898, 154); S(-886, 151, -872, 154); S(-886, 166, -883, 231);
  // ---------- car park of the terminal ----------
  pave('road', -1176, 166, -1164, 219); pave('road', LOT2.x0, 169.5, LOT2.x1, 219);
  { const { x0, x1 } = LOT2, a = x0 + 6, b = x1 - 6; bays(k, sp, a, b, 172.5, 1, { share: 0.42, seed: 3 }); bays(k, sp, a, b, 189, -1, { share: 0.42, seed: 5 }); bays(k, sp, a, b, 191.4, 1, { share: 0.36, seed: 7 }); bays(k, sp, a, b, 208, -1, { share: 0.3, seed: 11 });
    for (const [u, w] of [[189, 191.4], [208, 211]]) { slab(k, a, u, b, w, 'grass', 0.17); } for (const x of [x0 + 40, x0 + 112, x0 + 184]) for (const z of [181, 200]) { k.line(x - 3, z, x + 1.4, z, 0.16); k.quad('paint', [x + 1.2, PY, z - 0.5], [x + 1.2, PY, z + 0.5], [x + 2.6, PY, z], [x + 2.6, PY, z], [0, 1, 0], WH); }
    for (const x of [x0 + 32, x0 + 104, x0 + 176]) for (const z of [190.2, 209.5]) mast(k, W, x, z, 9); }
  // ---------- sports car hire ----------
  {
    const { x0, x1, z0, z1 } = EXOTIC, X0 = -1016, X1 = -986, Z0 = 188, Z1 = 206; cut.push([x0, 166, x1, 216]); k.rect('pavers', x0, 166, x1, 216, Y);
    k.box('white', (X0 + X1) / 2, 5.3, (Z0 + Z1) / 2 - 1, X1 - X0 + 3, 0.9, Z1 - Z0 + 5); k.box('light', (X0 + X1) / 2, 4.83, (Z0 + Z1) / 2 - 1, X1 - X0, 0.04, Z1 - Z0, [0.95, 0.97, 1], true); k.rect('terrazzo', X0, Z0, X1, Z1, Y + 0.01);
    k.box('vcolor', (X0 + X1) / 2, 2.6, Z1 - 0.15, X1 - X0, 5, 0.3, [0.16, 0.17, 0.2]); k.body(X0, 0, Z1 - 0.3, X1, 5.6, Z1); for (const x of [X0, X1]) { k.quad('glassT', [x, Y, Z0], [x, Y, Z1], [x, 4.86, Z1], [x, 4.86, Z0], [1, 0, 0]); k.body(x - 0.03, 0, Z0, x + 0.03, 5, Z1); }
    for (const [a, b] of [[X0, -1005], [-997, X1]]) { k.quad('glassT', [a, Y, Z0], [b, Y, Z0], [b, 4.86, Z0], [a, 4.86, Z0], [0, 0, -1]); k.body(a, 0, Z0 - 0.03, b, 5, Z0 + 0.03); } for (const x of [X0, -1005, -997, X1]) for (const z of x === X0 || x === X1 ? [Z0, Z1] : [Z0]) k.box('darkmetal', x, 2.45, z, 0.16, 4.8, 0.16);
    k.solid((X0 + X1) / 2, 5.3, (Z0 + Z1) / 2 - 1, (X1 - X0) / 2 + 1.5, 0.45, (Z1 - Z0) / 2 + 2.5, 'building'); k.sign(W.cells.exotic, (X0 + X1) / 2, 6.6, Z0 - 2.6, 15, 1.9, Math.PI, 'board'); k.box('darkmetal', (X0 + X1) / 2, 6.6, Z0 - 2.4, 15.4, 2.2, 0.24);
    W.light((X0 + X1) / 2, 4.6, (Z0 + Z1) / 2, [60, 62, 66], 24, 'panel'); W.light((X0 + X1) / 2, 5, Z0 - 3, [40, 40, 44], 26, 'wall', 0, -1);
    sp.push({ x: -1010, z: 196, yaw: 2.6, used: null, lot: true, type: 'coupe', show: 1 }, { x: -992, z: 196, yaw: -2.6, used: null, lot: true, type: 'muscle', show: 1 }); for (let i = 0; i < 8; i++) { const x = -976 + i * 8.2; k.line(x - 2, 176, x - 2, 183, 0.12); k.line(x + 2, 176, x + 2, 183, 0.12); sp.push({ x, z: 179.4, yaw: Math.PI + 0.35, used: null, lot: true, type: i % 3 === 1 ? 'muscle' : i % 3 === 2 ? 'suv' : 'coupe', show: 1 }); }
    for (const x of [-980, -947, -914]) mast(k, W, x, 187, 7); for (const [a, b] of [[x0, X0 - 6], [-978, x1]]) hedge(k, a, z1 - 2.4, b, z1 - 1.6, 1.1);
  }
  yield;
  // ---------- garden with the fountain and the name of the island ----------
  {
    const { x, z, r } = SQUARE, ring = (q, y) => { const l = []; for (let i = 0; i < 40; i++) { const a = (i / 40) * Math.PI * 2; l.push([x + Math.cos(a) * q, z + Math.sin(a) * q]); } return l; };
    k.area('pavers', ring(19), [], Y + 0.012); for (const [a, b, c, d] of [[-1160, 191, -1114, 195], [-1078, 191, -1030, 195], [-1098, 169.5, -1094, 175], [-1098, 211, -1094, 216]]) k.rect('pavers', a, b, c, d, Y + 0.01);
    k.prism('white', x, z, r, Y, 0.62, 40, null, false); k.prism('white', x, z, r - 0.5, 0.62, 0.3, 40, null, false, r - 0.5); rim(k, x, z, r - 0.5, r, 0.62, 40); k.post(x, 0.3, z, r, 0.32, 'building'); k.area('glass', ring(r - 0.5), [], 0.42); k.prism('white', x, z, 2.2, 0.3, 1.5, 20, null, true, 1.2); k.prism('white', x, z, 0.5, 1.5, 3, 12, null, false, 0.4); k.prism('white', x, z, 1.7, 2.9, 3.2, 20, null, true, 2.1);
    W.fountain = { x, y: 3.2, z }; W.light(x, 2.6, z, [16, 40, 60], 22, 'ball');
    for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2 + 0.39; bench(k, x + Math.cos(a) * 14.5, z + Math.sin(a) * 14.5, Math.atan2(-Math.cos(a), -Math.sin(a))); }
    const nx = -1096, nz = 172.6; k.block('white', nx, 1.15, nz, 27, 2.2, 0.7); k.box('white', nx, 2.32, nz, 27.6, 0.16, 1.1); k.sign(W.cells.isle, nx, 1.2, nz - 0.36, 24, 1.8, Math.PI); k.sign(W.cells.isle, nx, 1.2, nz + 0.36, 24, 1.8, 0); for (const s of [-1, 1]) k.box('neon', nx, 2.43, nz + s * 0.5, 27.4, 0.05, 0.05, [0.1, 0.9, 1.4]); W.light(nx, 1.3, nz - 1.4, [22, 26, 34], 16, 'wall', 0, -1);
    k.small(); const f = dice(4711); for (const [a, b, c, d] of [[-1110, 170.4, -1100, 171.6], [-1092, 170.4, -1082, 171.6], [-1158, 189, -1118, 190.2], [-1158, 195.8, -1118, 197], [-1076, 189, -1032, 190.2], [-1076, 195.8, -1032, 197]]) for (let u = a; u < c; u += 0.55) for (let v2 = b; v2 < d; v2 += 0.55) { const s = 0.16 + f() * 0.14, c1 = [[0.9, 0.25, 0.35], [0.95, 0.75, 0.2], [0.9, 0.5, 0.75], [0.95, 0.93, 0.9]][Math.floor(f() * 4)]; k.obox('vcolor', u + f() * 0.3, Y + 0.12, v2 + f() * 0.3, s * 1.6, 0.24, s * 1.6, f() * 3, [0.16, 0.3, 0.12]); k.obox('vcolor', u + f() * 0.3, Y + 0.3, v2 + f() * 0.3, s, 0.14, s, f() * 3, c1); } k.small(false);
  }
  for (const l of LAMPS) { if (l.x > CROSS.x1) continue; const h = l.x > -899 || Math.abs(l.z - 153) < 1.2 || (l.z > 166 && l.z < 169.5) || (l.z > 216 && l.z < 219) || (l.z > 231 && l.z < 234) ? 0 : 1; if (h) k.box('concrete', l.x, Y + 0.06, l.z, 0.7, 0.14, 0.7); }
  // the big lawn; terminal, track and funfair cut their own ground out of it
  cut.push([T2.x0, 120, T2.x1, 148], [FUN.x0, FUN.z0, FUN.x1, FUN.z1], ...W.cuts); yield; lawn(k, 'grass', [I.x0, I.z0, I.x1, I.z1], cut);
}
const yy2 = (k, x0, x1, y) => { for (const o of [-0.13, 0.13]) k.line(x0, 160 + o, x1, 160 + o, 0.11, YE, 0, 0, y); };
export function rim(k, x, z, r0, r1, y, n, key = 'white', c) { const P = (a, r) => [x + Math.cos(a) * r, y, z + Math.sin(a) * r]; for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2, b = ((i + 1) / n) * Math.PI * 2; k.quad(key, P(a, r0), P(a, r1), P(b, r1), P(b, r0), [0, 1, 0], c); } }
export function globe(k, W, x, y, z, h) { k.prism('darkmetal', x, z, 0.07, y, y + h, 6, null, false, 0.05); k.prism('light', x, z, 0.16, y + h, y + h + 0.18, 8, [1, 0.82, 0.58], false, 0.24); k.prism('light', x, z, 0.24, y + h + 0.18, y + h + 0.44, 8, [1, 0.82, 0.58], true, 0.1); W.light(x, y + h + 0.3, z, [11, 8, 5], 17, 'ball'); }
export function mast(k, W, x, z, h, c = [1, 0.95, 0.86], e = 90) { k.prism('darkmetal', x, z, 0.11, Y, h, 6, null, false, 0.07); for (const s of [-1, 1]) { k.box('darkmetal', x + s * 0.7, h, z, 1.4, 0.1, 0.14); k.box('light', x + s * 1.2, h - 0.08, z, 0.6, 0.06, 0.34, c, true); } k.post(x, h / 2, z, 0.1, h / 2); W.light(x, h - 0.2, z, c.map((v) => v * e), h * 3.2, 'lamp'); }
export function bench(k, x, z, yaw) { const s = Math.sin(yaw), c = Math.cos(yaw); k.obox('planks', x, Y + 0.45, z, 1.9, 0.07, 0.46, yaw); k.obox('planks', x - s * 0.25, Y + 0.75, z - c * 0.25, 1.9, 0.4, 0.06, yaw); for (const o of [-0.75, 0.75]) k.obox('darkmetal', x + c * o, Y + 0.21, z - s * o, 0.08, 0.42, 0.42, yaw); k.solid(x, Y + 0.3, z, 0.95, 0.3, 0.25, 'prop', yaw); }
export function hedge(k, x0, z0, x1, z1, h) { k.box('grass', (x0 + x1) / 2, Y + h / 2, (z0 + z1) / 2, x1 - x0, h, z1 - z0); k.body(x0, 0, z0, x1, h, z1, 'prop'); }
void THREE; void TRACK;
