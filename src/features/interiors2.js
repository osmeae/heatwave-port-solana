import { HWX } from '../core/hooks.js';
import { registerSave } from '../core/save.js';
import { rng } from '../core/utils.js';
import { padLine } from '../game/prompts.js';

(() => {
  /* interiors round 15: people inside, things to do, three more places, spray bay, terminal life, day/night through windows */
  const IX = HWX.interiors,
    A = IX && IX.api;
  if (!A) {
    return;
  }
  const { MB, lighter, roomAO, mats, mesh, signQuad, SHOPS, tiles, colBox, C, PROD, Y0, F, CE, T3 } = A;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v),
    lerp = (a, b, t) => a + (b - a) * t,
    damp = (a, b, r, dt) => b + (a - b) * Math.exp(-r * dt);
  const angTo = (a, b) => {
    let d = (b - a) % 6.2832;
    if (d > 3.1416) {
      d -= 6.2832;
    }
    if (d < -3.1416) {
      d += 6.2832;
    }
    return d;
  };
  const S = (IX.x = {
    budget: 3,
    places: [],
    cur: null,
    menu: null,
    act: null,
    peds: 0,
    spawnQ: [],
    err: null,
    uses: {},
    fitT: 0,
    own: {
      apt: false,
    },
    robs: 0,
    tickMax: 0,
    music: null,
  });
  let G = null,
    rnd = Math.random;
  const isPh = () => {
    try {
      return !!(G && G.engine.q.hwPh);
    } catch {
      return false;
    }
  };
  const err = e => {
    S.err = String((e && e.stack) || e).slice(0, 400);
  };
  /* extra sign texts for the shared sign atlas (rows 8-15) */
  IX.moreSigns = [
    [8, 2, 'EL FARO  CLUB', '#1a0a1f', '#ff5ad9'],
    [9, 0, 'BAR', '#1a0a1f', '#5ae8ff'],
    [9, 1, 'DJ', '#1a0a1f', '#ffd25a'],
    [10, 2, 'BOUTIQUE SOL', '#f4f1ea', '#1f3a5a'],
    [11, 0, 'FITTING ROOM', '#1f3a5a', '#ffffff'],
    [11, 1, 'SALE', '#c8202a', '#ffffff'],
    [12, 0, 'APARTMENT 1A', '#2a2420', '#f3e3c0'],
    [12, 1, 'SPRAY BAY', '#1b1b1b', '#ff8a1f'],
    [13, 0, 'SOLAR RAIDERS', '#120a2a', '#ffd84a'],
    [13, 1, 'POOL', '#0f3a22', '#ffffff'],
    [14, 0, 'COLD SODA', '#c8202a', '#ffffff'],
    [14, 1, 'FOR SALE', '#ffffff', '#c8202a'],
    [15, 0, 'CAFE', '#3a2414', '#ffe2b0'],
    [15, 1, 'JUKEBOX', '#3a0a0a', '#ffcf5a'],
  ];
  /* own materials (created on first build) */
  let MW = null;
  function mw() {
    if (MW) {
      return MW;
    }
    MW = {
      win: new T3.Basic({
        color: 0xbfd6ea,
      }),
      sun: new T3.Basic({
        color: 0xffe6b0,
        transparent: true,
        opacity: 1,
        depthWrite: false,
      }),
      club: new T3.Basic({
        vertexColors: true,
      }),
    };
    MW.sun.blending = 2;
    return MW;
  }
  /* ============ new places (same shell builder as the round-13 shops) ============ */
  function winPanes(ctx, d) {
    /* storefront windows on the inside of the front wall + sun patches on the floor; colour follows the sky every frame */
    const { W } = ctx,
      wm = d._win || (d._win = new MB()),
      sm = d._sun || (d._sun = new MB()),
      ops = d.doors || [0],
      segs = [];
    let a = d.lx0 + 0.7;
    for (const o of ops) {
      const e = o - d.dw / 2 - 0.5;
      if (e - a > 1.2) {
        segs.push([a, e]);
      }
      a = o + d.dw / 2 + 0.5;
    }
    if (d.lx1 - 0.7 - a > 1.2) {
      segs.push([a, d.lx1 - 0.7]);
    }
    for (const [s0, s1] of segs) {
      const n = Math.max(1, Math.round((s1 - s0) / 2.3)),
        w = (s1 - s0) / n;
      for (let k = 0; k < n; k++) {
        const p0 = s0 + k * w + 0.06,
          p1 = s0 + (k + 1) * w - 0.06;
        W.face(wm, [p0, Y0 + 0.95, 0.415], [p1 - p0, 0, 0], [0, 1.55, 0], [0, 0, 1], [1, 1, 1]);
        W.box(ctx.mb, p0 - 0.06, Y0 + 0.88, 0.4, p1 + 0.06, Y0 + 0.95, 0.48, C.metalD);
        W.box(ctx.mb, p0 - 0.06, Y0 + 2.5, 0.4, p1 + 0.06, Y0 + 2.56, 0.46, C.metalD);
        W.face(sm, [p0 + 0.15, Y0 + 0.02, 0.6], [p1 - p0 - 0.3, 0, 0], [0, 0, 1.6], [0, 1, 0], [1, 1, 1]);
      }
    }
  }
  function* fillClub(ctx, ph) {
    const { W, d, mb, gl, sg } = ctx;
    if (ph === 'pre') {
      return {
        wall: [0.2, 0.15, 0.24],
        band: [1.1, [0.1, 0.07, 0.12]],
        amb: [0.16, 0.13, 0.2],
        ceil: [0.07, 0.07, 0.09],
        floor: () => tiles(ctx, 1, [0.11, 0.1, 0.13], [0.08, 0.08, 0.1]),
      };
    }
    const fx = (d._fx = new MB());
    for (const [a, b, c] of [
      [-6, 6, [1.4, 0.35, 1.3]],
      [6, 6, [0.35, 1.2, 1.5]],
      [1, 12, [1, 0.5, 1.6]],
      [-6, 14, [1.4, 0.4, 1]],
      [7, 14, [0.5, 1.1, 1.6]],
    ]) {
      ctx.L(a, Y0 + 3.6, b, c, 1.25, 3.6);
    }
    ctx.L(-11.3, Y0 + 2.6, 11, [1.25, 0.95, 0.7], 1.2, 3);
    ctx.L(1, Y0 + 2.2, 18.2, [0.7, 0.7, 1.7], 1, 2.6);
    W.box(gl, d.lx0 + 0.02, Y0 + 3.5, 1, d.lx0 + 0.06, Y0 + 3.58, d.D - 1, [2.6, 0.45, 2.3]);
    W.box(gl, d.lx1 - 0.06, Y0 + 3.5, 1, d.lx1 - 0.02, Y0 + 3.58, d.D - 1, [0.35, 2.2, 2.6]);
    W.box(gl, d.lx0 + 1, Y0 + 3.5, d.D - 0.06, d.lx1 - 1, Y0 + 3.58, d.D - 0.02, [2.4, 1.4, 0.4]);
    yield; /* dance floor: lit tiles that pulse with the music (own material) */
    const P4 = [
      [1.7, 0.35, 1.5],
      [0.35, 1.5, 1.9],
      [1.8, 1.25, 0.35],
      [0.45, 1.8, 0.55],
    ];
    for (let i = 0; i < 10; i++) {
      for (let j = 0; j < 8; j++) {
        W.face(fx, [-4 + i + 0.04, Y0 + 0.017, 8 + j + 0.04], [0.92, 0, 0], [0, 0, 0.92], [0, 1, 0], P4[(i * 3 + j * 5 + ((i * j) % 3)) % 4]);
      }
    }
    W.box(mb, -4.08, Y0, 7.92, 6.08, Y0 + 0.02, 16.08, C.chrome);
    W.box(mb, 0.99, Y0 + 3.9, 11.99, 1.01, Y0 + d.H, 12.01, C.metalD);
    W.cyl(gl, 1, Y0 + 3.6, 12, 0.24, 0.3, [2.2, 2.2, 2.4], 10);
    yield; /* bar + back shelf with bottles */
    ctx.solid(-11.2, Y0, 6, -9.9, Y0 + 1.06, 16, [0.28, 0.12, 0.2], {});
    W.box(mb, -11.3, Y0 + 1.06, 5.9, -9.8, Y0 + 1.11, 16.1, [0.12, 0.1, 0.1]);
    W.box(gl, -9.89, Y0 + 0.14, 6, -9.87, Y0 + 0.2, 16, [2.4, 0.5, 2.2]);
    ctx.solid(d.lx0, Y0, 6, d.lx0 + 0.45, Y0 + 0.95, 16, [0.16, 0.1, 0.1], {});
    W.box(gl, d.lx0 + 0.01, Y0 + 1.2, 6, d.lx0 + 0.03, Y0 + 2.4, 16, [1.5, 0.85, 0.4]);
    for (const y of [Y0 + 0.95, Y0 + 1.6]) {
      for (let b = 6.15; b < 15.85; b += 0.21) {
        const c = PROD[Math.floor(b * 13) % PROD.length];
        W.box(
          mb,
          d.lx0 + 0.12,
          y,
          b,
          d.lx0 + 0.2,
          y + 0.28 + ((b * 7) % 1) * 0.06,
          b + 0.08,
          c.map(v => v * 1.3),
        );
      }
    }
    W.box(mb, d.lx0, Y0 + 1.58, 6, d.lx0 + 0.3, Y0 + 1.6, 16, [0.6, 0.7, 0.75]);
    W.sign(sg, d.lx0 + 0.035, Y0 + 2.9, 11, [1, 0, 0], 1.6, 0.4, 'BAR');
    for (const b of [6.8, 8.1, 9.4, 12.6, 13.9, 15.2]) {
      W.cyl(mb, -9.25, Y0, b, 0.04, 0.75, C.chrome, 6, 0);
      W.cyl(mb, -9.25, Y0 + 0.72, b, 0.2, 0.08, [0.55, 0.1, 0.45], 8);
      ctx.cols.push([W.bb(-9.45, Y0, b - 0.2, -9.05, Y0 + 0.8, b + 0.2), 'pole']);
    }
    yield; /* DJ booth, speakers, sign */
    ctx.solid(-1.5, Y0, 17.4, 3.5, Y0 + 1.1, 18.4, [0.1, 0.1, 0.12], {});
    W.box(gl, -1.5, Y0 + 0.3, 17.37, 3.5, Y0 + 0.36, 17.4, [0.3, 1.6, 2.4]);
    W.box(mb, -1, Y0 + 1.1, 17.6, 0.6, Y0 + 1.16, 18.2, C.metalD);
    W.box(mb, 1.4, Y0 + 1.1, 17.6, 3, Y0 + 1.16, 18.2, C.metalD);
    W.cyl(gl, -0.2, Y0 + 1.16, 17.9, 0.22, 0.02, [1.6, 1.6, 1.8], 12);
    W.cyl(gl, 2.2, Y0 + 1.16, 17.9, 0.22, 0.02, [1.6, 1.6, 1.8], 12);
    for (const a of [-3.4, 5.4]) {
      ctx.solid(a - 0.6, Y0, 18.5, a + 0.6, Y0 + 1.9, 19.7, [0.06, 0.06, 0.07], {});
      for (const y of [0.5, 1.3]) {
        W.box(mb, a - 0.3, Y0 + y - 0.3, 18.46, a + 0.3, Y0 + y + 0.3, 18.5, [0.2, 0.2, 0.22]);
      }
    }
    W.sign(sg, 1, Y0 + 3.15, d.D - 0.02, [0, 0, -1], 4.6, 0.6, 'EL FARO  CLUB');
    W.sign(sg, 1, Y0 + 1.55, 17.38, [0, 0, -1], 0.8, 0.3, 'DJ');
    yield; /* lounge sofas + low tables on the right, high tables */
    for (const [b0, b1] of [
      [2, 7.5],
      [9.5, 15],
    ]) {
      ctx.solid(11.5, Y0, b0, 12.45, Y0 + 0.45, b1, [0.4, 0.08, 0.34], {
        kind: 'pole',
      });
      ctx.solid(12.15, Y0 + 0.45, b0, 12.5, Y0 + 1.1, b1, [0.32, 0.06, 0.27], {
        kind: 'pole',
      });
    }
    for (const b of [3.6, 6, 11.1, 13.5]) {
      W.cyl(mb, 10.4, Y0, b, 0.42, 0.42, [0.15, 0.15, 0.17], 10);
      ctx.cols.push([W.bb(9.98, Y0, b - 0.42, 10.82, Y0 + 0.44, b + 0.42), 'pole']);
    }
    for (const b of [10, 13.5]) {
      W.cyl(mb, 7.6, Y0, b, 0.05, 1.05, C.chrome, 6, 0);
      W.cyl(mb, 7.6, Y0 + 1.02, b, 0.36, 0.04, [0.2, 0.2, 0.22], 10);
      ctx.cols.push([W.bb(7.25, Y0, b - 0.35, 7.95, Y0 + 1.06, b + 0.35), 'pole']);
    }
    for (let a = -8; a <= 8; a += 4) {
      W.cyl(gl, a, Y0 + d.H - 0.05, 3, 0.12, 0.04, [1.4, 0.6, 1.6], 8);
    }
  }
  function* fillBout(ctx, ph) {
    const { W, d, mb, gl, sg } = ctx;
    if (ph === 'pre') {
      return {
        wall: [0.95, 0.94, 0.91],
        band: [0.14, [0.22, 0.22, 0.24]],
        amb: [0.66, 0.65, 0.63],
        ceil: [0.96, 0.96, 0.95],
        floor: () => tiles(ctx, 0.9, [0.6, 0.45, 0.31], [0.56, 0.42, 0.29]),
      };
    }
    for (let a = -8; a <= 8; a += 4) {
      for (const b of [3, 7, 11]) {
        W.box(gl, a - 0.5, Y0 + d.H - 0.04, b - 0.5, a + 0.5, Y0 + d.H - 0.005, b + 0.5, [4, 4, 3.8]);
        ctx.L(a, Y0 + d.H - 0.25, b, [1.06, 1, 0.94], 1, 2.9);
      }
    }
    winPanes(ctx, d);
    const GC = [
      [0.85, 0.2, 0.25],
      [0.15, 0.3, 0.6],
      [0.95, 0.85, 0.7],
      [0.1, 0.1, 0.12],
      [0.3, 0.55, 0.35],
      [0.95, 0.6, 0.2],
      [0.6, 0.25, 0.55],
      [0.9, 0.9, 0.92],
    ];
    yield; /* clothing rails */
    for (const a0 of [-5.5, 3.2]) {
      for (const b of [4.6, 8.2]) {
        W.box(mb, a0 - 1.55, Y0 + 1.55, b - 0.02, a0 + 1.55, Y0 + 1.58, b + 0.02, C.chrome);
        for (const s of [-1, 1]) {
          W.box(mb, a0 + s * 1.55 - 0.02, Y0, b - 0.25, a0 + s * 1.55 + 0.02, Y0 + 1.58, b + 0.25, C.chrome);
        }
        for (let k = 0; k < 12; k++) {
          const x = a0 - 1.38 + k * 0.25,
            c = GC[(((k + Math.round(a0 + b)) % 8) + 8) % 8];
          W.box(mb, x - 0.03, Y0 + 0.72, b - 0.23, x + 0.03, Y0 + 1.5, b + 0.23, c);
        }
        ctx.cols.push([W.bb(a0 - 1.6, Y0, b - 0.3, a0 + 1.6, Y0 + 1.6, b + 0.3), 'interior']);
        ctx.blk.push([...W.bb(a0 - 1.6, Y0, b - 0.3, a0 + 1.6, Y0 + 1, b + 0.3), 0.6]);
      }
    }
    /* centre display table with folded stacks */
    ctx.solid(-1.2, Y0, 10.2, 1.2, Y0 + 0.8, 11.4, [0.55, 0.4, 0.27], {});
    for (let k = 0; k < 6; k++) {
      const a = -1.05 + k * 0.38;
      W.box(mb, a, Y0 + 0.8, 10.4, a + 0.32, Y0 + 0.8 + 0.06 * (2 + (k % 3)), 10.9, GC[k % GC.length]);
    }
    yield; /* mannequins by the windows */
    for (const [a, b, c] of [
      [-8.6, 2.1, GC[0]],
      [8.6, 2.1, GC[1]],
      [-2.6, 2.3, GC[5]],
    ]) {
      W.cyl(mb, a, Y0, b, 0.3, 0.08, [0.9, 0.9, 0.9], 10);
      W.cyl(mb, a, Y0 + 0.08, b, 0.035, 0.75, C.chrome, 6, 0);
      W.box(mb, a - 0.2, Y0 + 0.82, b - 0.12, a + 0.2, Y0 + 1.45, b + 0.12, c);
      W.box(mb, a - 0.17, Y0 + 0.4, b - 0.1, a + 0.17, Y0 + 0.84, b + 0.1, [0.15, 0.15, 0.2]);
      W.cyl(mb, a, Y0 + 1.45, b, 0.05, 0.08, [0.93, 0.92, 0.9], 6, 0);
      W.cyl(mb, a, Y0 + 1.52, b, 0.11, 0.22, [0.93, 0.92, 0.9], 8);
      ctx.cols.push([W.bb(a - 0.3, Y0, b - 0.3, a + 0.3, Y0 + 1.7, b + 0.3), 'pole']);
    }
    /* cash counter + shelf */
    ctx.solid(5.6, Y0, 10.6, 10, Y0 + 1, 11.4, [0.9, 0.9, 0.9], {});
    W.box(mb, 5.55, Y0 + 1, 10.55, 10.05, Y0 + 1.05, 11.45, [0.45, 0.32, 0.22]);
    W.box(mb, 8.6, Y0 + 1.05, 10.8, 9.1, Y0 + 1.3, 11.2, C.metalD);
    W.box(gl, 8.65, Y0 + 1.32, 10.85, 9.05, Y0 + 1.5, 10.9, [0.6, 1.6, 2.4]);
    ctx.solid(5.2, Y0, 13.55, 10.8, Y0 + 2.1, 14, [0.85, 0.85, 0.84], {});
    for (const y of [0.5, 1.1, 1.6]) {
      for (let k = 0; k < 11; k++) {
        W.box(mb, 5.3 + k * 0.5, Y0 + y, 13.6, 5.7 + k * 0.5, Y0 + y + 0.22, 13.95, GC[(k * 3 + Math.round(y * 5)) % GC.length]);
      }
    }
    yield; /* mirror wall + fitting booths on the left */
    W.face(mb, [d.lx0 + 0.02, Y0 + 0.25, 3.6], [0, 0, 3.8], [0, 2.2, 0], [1, 0, 0], [0.62, 0.7, 0.78], 1);
    W.box(mb, d.lx0, Y0 + 0.2, 3.5, d.lx0 + 0.05, Y0 + 0.25, 7.5, C.chrome);
    W.box(mb, d.lx0, Y0 + 2.45, 3.5, d.lx0 + 0.05, Y0 + 2.5, 7.5, C.chrome);
    for (const b of [9.4, 11.4, 13.4]) {
      ctx.solid(d.lx0, Y0, b - 0.04, d.lx0 + 1.6, Y0 + 2.2, b + 0.04, [0.9, 0.88, 0.84], {});
    }
    for (const [b0, b1, c] of [
      [9.45, 11.35, [0.55, 0.12, 0.18]],
      [11.45, 13.35, [0.15, 0.28, 0.5]],
    ]) {
      W.face(mb, [d.lx0 + 1.6, Y0 + 0.15, b0], [0, 0, b1 - b0], [0, 2, 0], [1, 0, 0], c, 0);
    }
    W.sign(sg, d.lx0 + 1.65, Y0 + 2.45, 11.4, [1, 0, 0], 1.8, 0.3, 'FITTING ROOM');
    W.sign(sg, -3, Y0 + 2.65, d.D - 0.02, [0, 0, -1], 4.2, 0.55, 'BOUTIQUE SOL');
    W.sign(sg, 0, Y0 + 2.75, 0.42, [0, 0, 1], 1.2, 0.32, 'SALE');
    for (const [a, b] of [
      [-10.4, 1.2],
      [10.4, 13],
    ]) {
      ctx.solid(a - 0.35, Y0, b - 0.35, a + 0.35, Y0 + 0.6, b + 0.35, [0.85, 0.85, 0.82], {});
      for (let k = 0; k < 5; k++) {
        const an = k * 1.26;
        W.box(
          mb,
          a + Math.cos(an) * 0.2 - 0.2,
          Y0 + 0.6 + k * 0.14,
          b + Math.sin(an) * 0.2 - 0.2,
          a + Math.cos(an) * 0.2 + 0.2,
          Y0 + 1.1 + k * 0.14,
          b + Math.sin(an) * 0.2 + 0.2,
          [0.14, 0.45, 0.2],
        );
      }
    }
  }
  function* fillApt(ctx, ph) {
    const { W, d, mb, gl, sg } = ctx;
    if (ph === 'pre') {
      return {
        wall: [0.9, 0.86, 0.79],
        band: [0.1, [0.32, 0.23, 0.16]],
        amb: [0.62, 0.59, 0.54],
        ceil: [0.94, 0.93, 0.91],
        floor: () => tiles(ctx, 1, [0.56, 0.41, 0.28], [0.53, 0.39, 0.27]),
      };
    }
    for (const [a, b] of [
      [-4, 4],
      [-4, 9.5],
      [5, 4],
      [5.5, 9.5],
    ]) {
      W.cyl(gl, a, Y0 + d.H - 0.05, b, 0.3, 0.04, [3.6, 3.3, 2.7], 10);
      ctx.L(a, Y0 + d.H - 0.3, b, [1.1, 0.98, 0.84], 1.05, 3);
    }
    winPanes(ctx, d);
    yield; /* living: TV wall, sofa, rug, coffee table */
    ctx.solid(-7.95, Y0, 3.3, -7.5, Y0 + 0.5, 5.7, [0.24, 0.17, 0.12], {});
    W.box(mb, -7.98, Y0 + 0.85, 3.5, -7.92, Y0 + 1.85, 5.5, C.blk);
    W.box(gl, -7.91, Y0 + 0.9, 3.56, -7.9, Y0 + 1.8, 5.44, [0.45, 0.75, 1.2]);
    ctx.L(-7, Y0 + 1.3, 4.5, [0.6, 0.8, 1.2], 0.6, 2);
    ctx.solid(-4.4, Y0, 3, -3.5, Y0 + 0.45, 6.2, [0.3, 0.36, 0.42], {
      kind: 'pole',
    });
    ctx.solid(-3.75, Y0 + 0.45, 3, -3.45, Y0 + 1.05, 6.2, [0.27, 0.33, 0.39], {
      kind: 'pole',
    });
    for (const b of [2.85, 6.35]) {
      ctx.solid(-4.4, Y0, b - 0.15, -3.45, Y0 + 0.65, b + 0.15, [0.27, 0.33, 0.39], {
        kind: 'pole',
      });
    }
    W.box(mb, -7.3, Y0 + 0.012, 2.8, -4.5, Y0 + 0.024, 6.4, [0.55, 0.28, 0.22]);
    W.cyl(mb, -6, Y0, 4.6, 0.42, 0.42, [0.3, 0.22, 0.15], 10);
    ctx.cols.push([W.bb(-6.42, Y0, 4.18, -5.58, Y0 + 0.44, 5.02), 'pole']);
    yield; /* kitchen along the back wall, dining table */
    ctx.solid(-8, Y0, 10.9, -2.2, Y0 + 0.92, 12, [0.86, 0.85, 0.82], {});
    W.box(mb, -8, Y0 + 0.92, 10.85, -2.2, Y0 + 0.97, 12, [0.18, 0.18, 0.2]);
    W.box(mb, -8, Y0 + 1.55, 11.6, -2.2, Y0 + 2.25, 12, [0.62, 0.48, 0.34]);
    ctx.solid(-2.1, Y0, 11, -1.1, Y0 + 1.95, 12, [0.9, 0.9, 0.92], {});
    W.box(mb, -1.2, Y0 + 0.9, 10.97, -1.15, Y0 + 1.6, 11, C.chrome);
    W.box(gl, -6.2, Y0 + 0.975, 11.2, -5.4, Y0 + 0.98, 11.7, [0.5, 0.15, 0.05]);
    W.cyl(mb, -4.5, Y0 + 0.72, 8.4, 0.55, 0.05, [0.5, 0.36, 0.24], 12);
    W.cyl(mb, -4.5, Y0, 8.4, 0.06, 0.72, C.metalD, 6, 0);
    ctx.cols.push([W.bb(-5.05, Y0, 7.85, -3.95, Y0 + 0.77, 8.95), 'pole']);
    for (const a of [-5.4, -3.6]) {
      W.box(mb, a - 0.22, Y0 + 0.45, 8.18, a + 0.22, Y0 + 0.5, 8.62, [0.42, 0.3, 0.2]);
      for (const [px, pz] of [
        [-0.18, -0.18],
        [0.18, -0.18],
        [-0.18, 0.18],
        [0.18, 0.18],
      ]) {
        W.box(mb, a + px - 0.02, Y0, 8.4 + pz - 0.02, a + px + 0.02, Y0 + 0.45, 8.4 + pz + 0.02, [0.35, 0.25, 0.17]);
      }
      ctx.cols.push([W.bb(a - 0.22, Y0, 8.18, a + 0.22, Y0 + 0.9, 8.62), 'pole']);
    }
    yield; /* bedroom corner: bed, nightstand lamp, wardrobe */
    ctx.solid(4.6, Y0, 7.9, 7.9, Y0 + 0.5, 11.8, [0.92, 0.9, 0.86], {
      kind: 'pole',
    });
    ctx.solid(4.5, Y0, 11.75, 8, Y0 + 1.15, 12, [0.42, 0.29, 0.2], {});
    W.box(mb, 4.6, Y0 + 0.5, 7.9, 7.9, Y0 + 0.57, 10.3, [0.2, 0.36, 0.56]);
    for (const a of [5.4, 7.1]) {
      W.box(mb, a - 0.55, Y0 + 0.5, 10.9, a + 0.55, Y0 + 0.66, 11.6, [0.97, 0.97, 0.95]);
    }
    ctx.solid(3.6, Y0, 11, 4.4, Y0 + 0.55, 11.8, [0.42, 0.29, 0.2], {});
    W.cyl(gl, 4, Y0 + 0.75, 11.4, 0.16, 0.3, [3.2, 2.6, 1.6], 8);
    ctx.L(4, Y0 + 1, 11.2, [1.2, 0.95, 0.65], 0.9, 2);
    ctx.solid(7.4, Y0, 2.6, 8, Y0 + 2.2, 6.2, [0.55, 0.4, 0.28], {});
    W.box(mb, 7.38, Y0 + 0.1, 4.39, 7.4, Y0 + 2.1, 4.41, [0.3, 0.2, 0.13]);
    for (const b of [4.2, 4.6]) {
      W.box(mb, 7.33, Y0 + 1, b - 0.02, 7.38, Y0 + 1.3, b + 0.02, C.chrome);
    }
    for (const [a, b] of [
      [-7.3, 1.2],
      [7.2, 1.2],
      [-1, 11.5],
    ]) {
      ctx.solid(a - 0.3, Y0, b - 0.3, a + 0.3, Y0 + 0.55, b + 0.3, [0.75, 0.72, 0.68], {});
      for (let k = 0; k < 5; k++) {
        const an = k * 1.26;
        W.box(
          mb,
          a + Math.cos(an) * 0.18 - 0.18,
          Y0 + 0.55 + k * 0.13,
          b + Math.sin(an) * 0.18 - 0.18,
          a + Math.cos(an) * 0.18 + 0.18,
          Y0 + 1 + k * 0.13,
          b + Math.sin(an) * 0.18 + 0.18,
          [0.15, 0.45, 0.2],
        );
      }
    }
    W.box(mb, -0.01, Y0 + 1.2, 11.98, 1.6, Y0 + 2.2, 12, [0.2, 0.35, 0.5]);
    W.box(mb, 1.7, Y0 + 1.3, 11.98, 2.8, Y0 + 2.1, 12, [0.75, 0.45, 0.2]);
    const sm = (d._sale = new MB(true));
    W.sign(sm, 2.8, Y0 + 1.7, 0.43, [0, 0, 1], 1.6, 0.32, 'FOR SALE');
  }
  const NEW = [
    {
      key: 'club',
      name: 'EL FARO CLUB',
      label: 'EL FARO  ·  CLUB',
      icon: 'C',
      col: '#d63aa8',
      front: 's',
      dx: -7.35,
      fz: 29.5,
      lx0: -12.5,
      lx1: 12.5,
      D: 20,
      H: 4.2,
      dw: 1.7,
      dh: 2.5,
      fill: fillClub,
      music: 2,
      noWin: 1,
    },
    {
      key: 'bout',
      name: 'BOUTIQUE SOL',
      label: 'BOUTIQUE SOL  ·  CLOTHES',
      icon: 'B',
      col: '#3ab0d6',
      front: 'n',
      dx: -8.45,
      fz: -69.4,
      lx0: -11,
      lx1: 11,
      D: 14,
      H: 3.6,
      dw: 1.7,
      dh: 2.5,
      fill: fillBout,
    },
    {
      key: 'apt',
      name: 'APARTMENT 1A',
      label: 'APARTMENT 1A  ·  SAFEHOUSE',
      icon: 'A',
      col: '#8a8a8a',
      front: 'n',
      dx: 133.2,
      fz: 50.5,
      lx0: -8,
      lx1: 8,
      D: 12,
      H: 3.1,
      dw: 1.4,
      dh: 2.3,
      fill: fillApt,
    },
  ];
  /* extras for the round-13 shops: windows, arcade, pool table, jukebox sign, vending machine */
  function vend(ctx, a, b, face) {
    const { W, mb, gl, sg } = ctx,
      s = face; /* face: +1 = front faces +b, -1 = faces -b */
    const b0 = s > 0 ? b - 0.8 : b,
      b1 = s > 0 ? b : b + 0.8;
    ctx.solid(a - 0.5, Y0, b0, a + 0.5, Y0 + 1.9, b1, [0.75, 0.1, 0.12], {});
    W.box(gl, a - 0.42, Y0 + 0.75, s > 0 ? b + 0.001 : b - 0.011, a + 0.05, Y0 + 1.75, s > 0 ? b + 0.011 : b - 0.001, [1.6, 1.7, 1.8]);
    for (let k = 0; k < 4; k++) {
      for (let j = 0; j < 3; j++) {
        W.box(
          mb,
          a - 0.38 + j * 0.14,
          Y0 + 0.85 + k * 0.23,
          s > 0 ? b + 0.012 : b - 0.03,
          a - 0.28 + j * 0.14,
          Y0 + 1.02 + k * 0.23,
          s > 0 ? b + 0.03 : b - 0.012,
          PROD[(k * 3 + j) % PROD.length],
        );
      }
    }
    W.box(mb, a + 0.12, Y0 + 1.1, s > 0 ? b : b - 0.02, a + 0.4, Y0 + 1.4, s > 0 ? b + 0.02 : b, C.metalD);
    W.box(mb, a - 0.4, Y0 + 0.2, s > 0 ? b : b - 0.02, a + 0.4, Y0 + 0.42, s > 0 ? b + 0.02 : b, C.blk);
    W.sign(sg, a, Y0 + 1.82, s > 0 ? b + 0.02 : b - 0.02, [0, 0, s], 0.9, 0.2, 'COLD SODA');
    ctx.L(a, Y0 + 1.2, b + s * 0.8, [1, 0.95, 0.95], 0.5, 1.3);
  }
  const MORE = {
    store: function* (ctx) {
      const { W, d } = ctx;
      winPanes(ctx, d);
    },
    diner: function* (ctx) {
      const { W, d, mb, gl, sg } = ctx;
      winPanes(ctx, d);
      /* two arcade cabinets on the left wall */
      for (const b of [4.6, 5.7]) {
        ctx.solid(-12.95, Y0, b - 0.42, -12.25, Y0 + 1.75, b + 0.42, [0.12, 0.08, 0.25], {});
        W.box(gl, -12.24, Y0 + 1.02, b - 0.3, -12.22, Y0 + 1.5, b + 0.3, [0.6, 1.4, 2.2]);
        W.box(mb, -12.25, Y0 + 0.86, b - 0.35, -11.95, Y0 + 0.92, b + 0.35, C.blk);
        for (const o of [-0.12, 0.12]) {
          W.cyl(mb, -12.08, Y0 + 0.92, b + o, 0.03, 0.06, [0.9, 0.15, 0.1], 6);
        }
        W.sign(sg, -12.2, Y0 + 1.62, b, [1, 0, 0], 0.78, 0.18, 'SOLAR RAIDERS');
      }
      ctx.L(-11.5, Y0 + 1.4, 5.1, [0.6, 0.9, 1.4], 0.6, 1.6);
      W.sign(sg, -12.15, Y0 + 1.62, 2.55, [1, 0, 0], 0.7, 0.16, 'JUKEBOX');
      yield; /* pool table in the back corner */
      ctx.solid(6.05, Y0 + 0.55, 11.3, 8.65, Y0 + 0.82, 12.7, [0.3, 0.18, 0.1], {});
      W.box(mb, 6.25, Y0 + 0.82, 11.5, 8.45, Y0 + 0.84, 12.5, [0.08, 0.38, 0.2]);
      for (const [a, b] of [
        [6.15, 11.4],
        [8.55, 11.4],
        [6.15, 12.6],
        [8.55, 12.6],
      ]) {
        ctx.solid(a - 0.07, Y0, b - 0.07, a + 0.07, Y0 + 0.55, b + 0.07, [0.25, 0.15, 0.08], {
          kind: 'pole',
        });
      }
      for (let k = 0; k < 7; k++) {
        W.cyl(mb, 7.6 + (k % 3) * 0.1, Y0 + 0.84, 11.9 + Math.floor(k / 3) * 0.09, 0.028, 0.05, PROD[k], 6);
      }
      W.cyl(mb, 6.8, Y0 + 0.84, 12, 0.028, 0.05, [0.95, 0.95, 0.92], 6);
      W.box(mb, 6.5, Y0 + 0.86, 12.25, 8, Y0 + 0.88, 12.28, [0.75, 0.6, 0.35]);
      W.cyl(gl, 7.35, Y0 + 2.6, 12, 0.3, 0.12, [3.5, 3, 2], 10);
      ctx.L(7.35, Y0 + 2.3, 12, [1.15, 1, 0.8], 1, 2);
      W.sign(sg, 7.35, Y0 + 2.9, d.D - 0.02, [0, 0, -1], 1.2, 0.3, 'POOL');
    },
    gym: function* (ctx) {
      const { W, d } = ctx;
      winPanes(ctx, d);
      vend(ctx, 9.95, 15.2, -1);
    },
    hotel: function* (ctx) {
      const { W, d } = ctx;
      winPanes(ctx, d);
      vend(ctx, 14.9, 15.6, -1);
    },
  };
  /* ============ people ============
   spec: a,b local spot; y = local facing in degrees (0 = into the room); an = what they do; p = also on phones; g = m/f; w = walk loop; sit = seat height */
  const NPC = {
    store: [
      {
        a: -7.5,
        b: 0.95,
        y: 0,
        an: 'idle',
        p: 1,
        staff: 1,
      },
      {
        a: 4.3,
        b: 4.2,
        y: 90,
        an: 'wait',
        g: 'f',
      },
      {
        a: 0,
        b: 3,
        an: 'walk',
        p: 1,
        w: [
          [0, 3],
          [0, 12.6],
          [-3.6, 12.6],
          [-3.6, 3.1],
        ],
      },
    ],
    diner: [
      {
        a: -3,
        b: 11.25,
        y: 180,
        an: 'idle',
        p: 1,
        staff: 1,
      },
      {
        a: -9.5,
        b: 8.05,
        an: 'walk',
        p: 1,
        g: 'f',
        w: [
          [-9.5, 8.05],
          [4.4, 8.05],
          [4.4, 2.1],
          [4.4, 8.05],
        ],
      },
      {
        a: -6.6,
        b: 8.72,
        y: 0,
        an: 'sit',
        sit: 0.78,
      },
      {
        a: -5.4,
        b: 8.72,
        y: 0,
        an: 'sit',
        sit: 0.78,
        p: 1,
      },
      {
        a: 11.8,
        b: 2,
        y: 0,
        an: 'sit',
        sit: 0.45,
      },
      {
        a: 11.8,
        b: 4,
        y: 180,
        an: 'sit',
        sit: 0.45,
        g: 'f',
      },
      {
        a: 9.55,
        b: 12,
        y: -90,
        an: 'wait',
      },
    ],
    gym: [
      {
        a: 4,
        b: 2.6,
        y: 180,
        an: 'run',
        who: 'sport',
      },
      {
        a: 12.8,
        b: 2.6,
        y: 180,
        an: 'run',
        p: 1,
        who: 'sport',
        g: 'f',
      },
      {
        a: 6.3,
        b: 10.4,
        y: 90,
        an: 'talk',
        p: 1,
        who: 'sport',
        staff: 1,
      },
      {
        a: -10,
        b: 7.2,
        y: -90,
        an: 'cheer',
        who: 'sport',
      },
      {
        a: -6.2,
        b: 8.1,
        y: -90,
        an: 'talk',
      },
    ],
    hotel: [
      {
        a: -7,
        b: 14.15,
        y: 180,
        an: 'idle',
        p: 1,
        staff: 1,
        who: 'biz',
      },
      {
        a: -9.6,
        b: 14.15,
        y: 180,
        an: 'phone',
        who: 'biz',
        g: 'f',
      },
      {
        a: 2.4,
        b: 3.2,
        y: 90,
        an: 'talk',
        p: 1,
      },
      {
        a: 3.35,
        b: 3.2,
        y: -90,
        an: 'talk',
      },
      {
        a: 12.2,
        b: 4.7,
        y: -90,
        an: 'wait',
      },
      {
        a: -11,
        b: 4.4,
        y: 0,
        an: 'sit',
        sit: 0.45,
        who: 'biz',
      },
      {
        a: 0,
        b: 2.2,
        an: 'walk',
        p: 1,
        w: [
          [0, 2.2],
          [0, 6.6],
          [5.5, 15.4],
          [0, 6.6],
        ],
      },
    ],
    club: [
      {
        a: -11.62,
        b: 11,
        y: 90,
        an: 'idle',
        p: 1,
        staff: 1,
      },
      {
        a: 1,
        b: 19.25,
        y: 180,
        an: 'dance',
        p: 1,
      },
      {
        a: 0,
        b: 10.2,
        y: 0,
        an: 'dance',
        p: 1,
      },
      {
        a: 3.2,
        b: 12.2,
        y: -30,
        an: 'dance',
        g: 'f',
        p: 1,
      },
      {
        a: -2.1,
        b: 13.4,
        y: 20,
        an: 'dance',
        g: 'f',
      },
      {
        a: 4.6,
        b: 9.6,
        y: -10,
        an: 'dance',
      },
      {
        a: -8.6,
        b: 8,
        y: -90,
        an: 'talk',
      },
      {
        a: 11.85,
        b: 3.4,
        y: -90,
        an: 'sit',
        sit: 0.45,
        g: 'f',
      },
      {
        a: 11.85,
        b: 5.2,
        y: -90,
        an: 'sit',
        sit: 0.45,
      },
      {
        a: 6.9,
        b: 10,
        y: 90,
        an: 'talk',
        g: 'f',
      },
    ],
    bout: [
      {
        a: 8,
        b: 12.4,
        y: 180,
        an: 'idle',
        p: 1,
        staff: 1,
        g: 'f',
      },
      {
        a: -5.5,
        b: 3.75,
        y: 0,
        an: 'wait',
        g: 'f',
        p: 1,
      },
      {
        a: -8.6,
        b: 3,
        y: 180,
        an: 'phone',
      },
      {
        a: 0,
        b: 2.4,
        an: 'walk',
        g: 'f',
        w: [
          [0, 2.4],
          [1.2, 9.4],
          [-1.8, 9.4],
          [-2.6, 6.3],
        ],
      },
    ],
    garage: [
      {
        x: -186.8,
        z: 55.4,
        hy: -Math.PI / 2,
        an: 'wait',
        staff: 1,
      },
    ],
    terminal: [
      {
        x: -847.6,
        z: 43.25,
        hy: Math.PI / 2,
        an: 'idle',
        p: 1,
        staff: 1,
        who: 'biz',
      },
      {
        x: -847.6,
        z: 28.25,
        hy: Math.PI / 2,
        an: 'idle',
        staff: 1,
        who: 'biz',
        g: 'f',
      },
      {
        x: -861.5,
        z: 52.5,
        hy: Math.PI,
        an: 'idle',
        p: 1,
        staff: 1,
      },
      {
        x: -843.1,
        z: 28.3,
        hy: -Math.PI / 2,
        an: 'wait',
        g: 'f',
      },
      {
        x: -842.2,
        z: 28.6,
        hy: -Math.PI / 2,
        an: 'phone',
      },
      {
        x: -850.6,
        z: -8,
        an: 'walk',
        p: 1,
        w: [
          [-850.6, -8],
          [-850.6, 21],
          [-845, 21.5],
          [-850.6, 21],
        ],
      },
      {
        x: -835.4,
        z: -5,
        an: 'walk',
        g: 'f',
        w: [
          [-835.4, -5],
          [-835.4, 46],
          [-838, 47],
        ],
      },
      {
        x: -862.1,
        z: -5.49,
        hy: Math.PI / 2,
        an: 'sit',
        sit: 0.48,
      },
      {
        x: -862.1,
        z: 3.19,
        hy: Math.PI / 2,
        an: 'sit',
        sit: 0.48,
        g: 'f',
        p: 1,
      },
      {
        x: -856.5,
        z: 47.6,
        hy: Math.PI / 2,
        an: 'phone',
      },
    ],
  };
  const GEST = {
    talk: ['m_gestic_talk_neutral_04', 'f_gestic_talk_neutral_04'],
    phone: ['m_cell_phone_talk_02', 'f_cell_phone_talk_01'],
    wait: ['m_waiting_walk', 'f_idle_waiting_02'],
    dance: ['m_dancing_sexy', 'm_dancing_sexy'],
    run: ['m_run_slow_01', 'f_run_slow_01'],
    cheer: ['m_cheer_02', 'm_cheer_02'],
    angry: ['m_gestic_talk_angry_01', 'f_idle_angry_02'],
    excite: ['m_gestic_talk_excited_02', 'f_gestic_talk_neutral_04'],
  };
  function gest(c, an) {
    if (an === 'sit') {
      c.sit();
      return;
    }
    const L = GEST[an];
    if (!L) {
      c.stopGesture(0.3);
      return;
    }
    c.playGesture(L[c.g === 'f' ? 1 : 0], true, 0.35);
  }
  function names(sp) {
    const P = G.peds,
      T = G.lib.templates,
      all = [...(P.civM || []), ...(P.civF || [])].filter(n => T.has(n));
    let L = all;
    if (sp.who === 'sport') {
      L = all.filter(n => /Sports/.test(n));
    } else if (sp.who === 'biz') {
      L = all.filter(n => /Business/.test(n));
    }
    if (sp.g) {
      L = (L.length ? L : all).filter(n => (sp.g === 'f' ? /Female/.test(n) : !/Female/.test(n)));
    }
    return L.length ? L : all.length ? all : [G.player.c.T.name];
  }
  function pedBrain(p, dt) {
    const sp = p.ixS;
    if (!p.alive) {
      return;
    }
    if (p.ixScare > 0) {
      p.ixScare -= dt;
      p.speed = damp(p.speed, 0, 6, dt);
      if (p.ixScare <= 0) {
        gest(p.c, sp.an === 'walk' ? 'wait' : sp.an);
      }
      return;
    }
    if (sp.w) {
      const w = sp.wW,
        q = w[p.ixI % w.length];
      if (p.ixWait > 0) {
        p.ixWait -= dt;
        p.speed = damp(p.speed, 0, 6, dt);
        if (p.ixWait <= 0) {
          p.c.stopGesture(0.4);
          p.ixI++;
        }
        return;
      }
      const dd = p.steer(dt, q[0], q[1], p.want, 6);
      if (dd < 0.3) {
        p.ixWait = 1.5 + rnd() * 5;
        if (rnd() < 0.6) {
          gest(p.c, rnd() < 0.5 ? 'wait' : 'phone');
        }
      }
      return;
    }
    p.speed = damp(p.speed, 0, 6, dt);
    p.heading += angTo(p.heading, p.ixH) * (1 - Math.exp(-3 * dt));
  }
  function spawnNpcs(pl) {
    if (pl.peds || !G.peds || !G.peds.spawnPed) {
      return;
    }
    pl.peds = [];
    pl.gen = (pl.gen || 0) + 1;
    const ph = isPh();
    let L = pl.specs.filter(s => !ph || s.p);
    L = L.slice(0, ph ? 4 : 10);
    for (const sp of L) {
      S.spawnQ.push({
        pl,
        sp,
        gen: pl.gen,
      });
    }
  }
  function spawnOne(j) {
    const { pl, sp } = j;
    if (pl.gen !== j.gen || !pl.peds) {
      return;
    }
    if (G.peds.list.filter(q => q.role === 'ix').length >= (isPh() ? 6 : 16)) {
      return;
    }
    const y = pl.floorY ?? Y0;
    S.peds++;
    const pr = G.peds.spawnPed(names(sp), p => {
      p.role = 'ix';
      p.pos.set(sp.x, y, sp.z);
      p.y = y;
      p.heading = sp.hy ?? 0;
    }, sp);
    function on(p) {
      if (!p) {
        return;
      }
      if (pl.gen !== j.gen || !pl.peds) {
        G.peds.removePed(p);
        return;
      }
      p.ixS = sp;
      p.ixH = sp.hy ?? 0;
      p.ixI = 1;
      p.away = !!pl.site && IX.zone !== pl.site && p.pos.distanceTo(G.engine.camera.position) > 25;
      p.ixWait = 0;
      p.want = 0.95 + rnd() * 0.3;
      p.ixPl = pl;
      if (sp.sit) {
        p.ixY = y + sp.sit - 0.49; // the seat that belongs to the movement is 49 cm high (they sank into the sofa to the chest)
      }
      p.brain = dt => {
        try {
          pedBrain(p, dt);
        } catch (e) {
          err(e);
        }
      };
      const U = p.update;
      let acc = 0,
        n = 0;
      p.update = function (e) {
        if (this.state === 'down' || this.state === 'dead' || !this.alive) {
          acc = 0;
          return U.call(this, e);
        }
        acc += e;
        const c = G.engine.camera.position,
          d = Math.hypot(c.x - this.pos.x, c.z - this.pos.z),
          inn = pl.site ? IX.zone === pl.site : d < 45,
          ph = isPh();
        const r = (inn ? (d < 4 ? 1 : d < 10 ? 2 : d < 18 ? 3 : 4) : d < 25 ? 5 : 10) + (ph ? 1 : 0);
        this.away = !inn && d > 25; // not drawn (peds.js reads it every frame: they flickered behind the shop windows)
        if (this.away) {
          this.c.root.visible = false;
        }
        if (++n < r || (r > 1 && S.budget <= 0 && n < r * 3)) {
          return;
        }
        n = 0;
        S.budget--;
        U.call(this, acc);
        acc = 0;
      };
      p.onRemove = () => {
        const i = pl.peds ? pl.peds.indexOf(p) : -1;
        if (i >= 0) {
          pl.peds.splice(i, 1);
        }
      };
      p.onHurt = a => {
        if (a === G.player) {
          G.police.crime('assault', p.pos, p);
        }
        scare(pl);
      };
      p.onDeath = a => {
        if (a === G.player) {
          G.police.crime('killped', p.pos, p);
        }
        scare(pl);
      };
      if (sp.an !== 'walk') {
        gest(p.c, sp.an);
      }
      pl.peds.push(p);
    }
    if (pr && pr.then) {
      pr.then(on).catch(err);
    }
  }
  function dropNpcs(pl) {
    const L = pl.peds;
    pl.peds = null;
    pl.gen = (pl.gen || 0) + 1;
    if (!L) {
      return;
    }
    for (const p of [...L]) {
      try {
        if (G.peds.list.includes(p)) {
          G.peds.removePed(p);
        }
      } catch (e) {
        err(e);
      }
    }
  }
  function scare(pl, t = 6) {
    for (const p of pl.peds || []) {
      if (p.alive && p.state !== 'down') {
        p.ixScare = t;
        gest(p.c, 'angry');
      }
    }
  }
  /* ============ interactions ============ */
  const money = n => '$' + n.toLocaleString('en-US');
  function pay(n) {
    const p = G.player;
    if (p.money < n) {
      G.hud.notify(`Not enough cash: this costs ${money(n)}.`);
      try {
        G.audio.play('menu', {
          vol: 0.4,
        });
      } catch {}
      return false;
    }
    p.money -= n;
    return true;
  }
  function heal(n) {
    const p = G.player;
    p.health = Math.min(100, p.health + n);
  }
  function ding() {
    try {
      G.audio.play('pickup', {});
    } catch {}
  }
  function eat(label, price, hp) {
    return {
      label,
      price,
      fn: () => {
        if (G.player.health >= 100 && hp > 0) {
          G.hud.notify('You are already at full health.');
          return;
        }
        if (pay(price)) {
          heal(hp);
          ding();
          G.hud.notify(`${label}: +${hp} health`);
          S.uses.eat = (S.uses.eat || 0) + 1;
        }
      },
    };
  }
  function robItem(pl) {
    return {
      label: 'Hold up the till (crime)',
      price: 0,
      crime: 1,
      fn: () => rob(pl),
    };
  }
  function rob(pl) {
    const p = G.player,
      w = HWX.weapon;
    if (!w || p.weapon === 'fists' || w.kind === 'throw') {
      G.hud.notify('The clerk laughs. You need a weapon in your hand to rob the till.');
      return;
    }
    if ((pl.robT || 0) > 0) {
      G.hud.notify('The till is empty. Come back later.');
      return;
    }
    scare(pl, 8);
    startAct({
      name: 'rob',
      dur: 2.6,
      text: '',
      tick: t => {},
      end: () => {
        const cash = Math.round(60 + rnd() * (pl.robMax || 160));
        p.money += cash;
        pl.robT = 300;
        S.robs++;
        G.police.crime('robbery', p.renderPos);
        try {
          G.peds.panic(p.renderPos, p, 30);
        } catch {}
        ding();
        G.hud.notify(`You grabbed ${money(cash)} from the till. The alarm is going off!`);
      },
    });
  }
  const LOOKS = [
    ['Male_Adult_04', 'Dario · classic'],
    ['Female_Adult_12', 'Maya · classic'],
    ['Business_Male_06', 'Sharp suit'],
    ['Business_Female_01', 'Office chic'],
    ['Sports_Male_01', 'Track suit'],
    ['Sports_Female_01', 'Running gear'],
    ['Male_Adult_14', 'Weekend casual'],
    ['Female_Party_01', 'Party dress'],
    ['Sports_Male_04', 'Gym kit'],
    ['Female_Party_02', 'Night out'],
    ['Male_Adult_01', 'Street tee'],
    ['Female_Adult_02', 'Summer casual'],
    ['Delivery_Male_01', 'Work wear'],
    ['Female_Adult_05', 'Linen look'],
  ];
  function looks(price) {
    const T = G.lib.templates,
      ph = isPh(),
      cur = G.player.c && G.player.c.T && G.player.c.T.name;
    return LOOKS.filter(([n]) => !ph || T.has(n) || n === 'Male_Adult_04' || n === 'Female_Adult_12')
      .slice(0, 8)
      .map(([n, l]) => ({
        label: l + (n === cur ? ' (wearing)' : ''),
        price: n === cur ? 0 : price,
        fn: () => {
          if (n === cur) {
            return;
          }
          if (price && !pay(price)) {
            return;
          }
          startAct({
            name: 'outfit',
            dur: 2.2,
            fade: 1,
            text: 'Changing…',
            mid: () => {
              try {
                G.player
                  .setAvatar(n)
                  .then(() => {
                    G.settings.avatar = n;
                    G.persist();
                  })
                  .catch(err);
              } catch (e) {
                err(e);
              }
            },
            end: () => {
              G.hud.notify(`New look: ${l}`);
              S.uses.outfit = (S.uses.outfit || 0) + 1;
            },
          });
        },
      }));
  }
  function sleep(price, where) {
    return () => {
      if (G.police.wanted > 0) {
        G.hud.notify('You can’t sleep with the police after you. Lose them first.');
        try {
          G.audio.play('menu', {
            vol: 0.4,
          });
        } catch {}
        return;
      }
      if (price && !pay(price)) {
        return;
      }
      startAct({
        name: 'sleep',
        dur: 4.2,
        fade: 1,
        text: 'Sleeping…',
        mid: () => {
          const sk = G.sky,
            h = sk.hour,
            to = h >= 20 || h < 6 ? 8 : (h + 7) % 24;
          sk.hour = to;
          try {
            sk.update(0, true);
          } catch {}
          G.player.health = 100;
          try {
            G.police.clear();
          } catch {}
          G.persist();
          S.uses.sleep = (S.uses.sleep || 0) + 1;
        },
        end: () =>
          G.hud.notify(
            `Game saved at ${where}. It's ${String(Math.floor(G.sky.hour)).padStart(2, '0')}:${String(Math.floor((G.sky.hour % 1) * 60)).padStart(2, '0')}.`,
          ),
      });
    };
  }
  function workout(pl, spot) {
    return () => {
      if (!pay(10)) {
        return;
      }
      const V = G.player.pos.constructor;
      G.player.teleport(new V(spot[0], spot[1], spot[2]), spot[3]);
      startAct({
        name: 'gym',
        dur: 8,
        start: () => gest(G.player.c, 'run'),
        end: () => {
          G.player.c.stopGesture(0.4);
          S.fitT = 420;
          G.player.armor = Math.min(100, (G.player.armor || 0) + 20);
          heal(15);
          S.uses.gym = (S.uses.gym || 0) + 1;
          G.hud.notify('Pumped! +20 armour, +15 health, and your health tops itself up for the next 7 minutes.');
        },
      });
    };
  }
  function flight() {
    if (!pay(150)) {
      return;
    }
    const K = [
      [-850, 30, 20],
      [-640, 120, -180],
      [-300, 150, -330],
      [40, 150, -200],
      [300, 130, 60],
      [470, 110, 300],
      [220, 150, 560],
      [-160, 170, 420],
      [-420, 150, 120],
      [-760, 80, 10],
      [-850, 40, 20],
    ];
    const cr = (t, o) => {
      const n = K.length - 1,
        u = clamp(t, 0, 0.9999) * n,
        i = Math.floor(u),
        f = u - i,
        p0 = K[Math.max(0, i - 1)],
        p1 = K[i],
        p2 = K[i + 1],
        p3 = K[Math.min(n, i + 2)];
      for (let k = 0; k < 3; k++) {
        o[k] =
          0.5 *
          (2 * p1[k] +
            (-p0[k] + p2[k]) * f +
            (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * f * f +
            (-p0[k] + 3 * p1[k] - 3 * p2[k] + p3[k]) * f * f * f);
      }
      return o;
    };
    const a = [0, 0, 0],
      b = [0, 0, 0],
      D = 26;
    startAct({
      name: 'flight',
      dur: D,
      fade: 1,
      fin: 0.9,
      fout: 0.9,
      text: 'Boarding flight SL-21 · scenic tour of Port Solana',
      cam: (cc, t) => {
        const u = clamp((t - 0.9) / (D - 1.8), 0, 1);
        cr(u, a);
        cr(Math.min(1, u + 0.025), b);
        cc.cam.position.set(a[0], a[1], a[2]);
        cc.cam.lookAt(b[0], b[1] - 28, b[2]);
        cc.cam.updateMatrixWorld();
      },
      end: () => {
        const V = G.player.pos.constructor;
        G.player.teleport(new V(-837, 0.2, 20), Math.PI / 2);
        G.sky.hour = (G.sky.hour + 1) % 24;
        G.cam.inited = false;
        S.uses.flight = (S.uses.flight || 0) + 1;
        G.hud.notify('Welcome back to Solana Airfield.');
      },
    });
  }
  function dance() {
    startAct({
      name: 'dance',
      dur: 10,
      start: () => gest(G.player.c, 'dance'),
      end: () => {
        G.player.c.stopGesture(0.4);
        heal(5);
        S.uses.dance = (S.uses.dance || 0) + 1;
        G.hud.notify('The crowd loved it. +5 health');
      },
    });
  }
  function pool() {
    if (!pay(10)) {
      return;
    }
    startAct({
      name: 'pool',
      dur: 5,
      fade: 1,
      text: 'Racking up a frame of pool…',
      end: () => {
        const w = rnd() < 0.55;
        if (w) {
          G.player.money += 22;
        }
        S.uses.pool = (S.uses.pool || 0) + 1;
        G.hud.notify(w ? 'You sank the 8-ball. Won $22.' : 'Scratched on the 8-ball. Better luck next time.');
      },
    });
  }
  function arcade() {
    if (!pay(1)) {
      return;
    }
    startAct({
      name: 'arcade',
      dur: 4,
      start: () => gest(G.player.c, 'excite'),
      end: () => {
        G.player.c.stopGesture(0.3);
        const s = Math.round(rnd() * 40) * 500 + 2500,
          hi = s >= 19000;
        if (hi) {
          G.player.money += 15;
        }
        S.uses.arcade = (S.uses.arcade || 0) + 1;
        G.hud.notify(`SOLAR RAIDERS: ${s.toLocaleString('en-US')} points${hi ? '. New high score! +$15' : ''}`);
      },
    });
  }
  function jukebox(pl) {
    return () => {
      if (!pay(1)) {
        return;
      }
      const k = (pl.site.music == null ? -1 : pl.site.music) + 1;
      pl.site.music = k > 2 ? null : k;
      S.uses.juke = (S.uses.juke || 0) + 1;
      G.hud.notify(pl.site.music == null ? 'Jukebox off.' : 'Jukebox: ' + ['synthwave', 'chillwave', 'disco funk'][pl.site.music]);
      try {
        if (G.audio.stationPopup && pl.site.music != null) {
          G.hud.radio(['FLASH 102.4', 'WAVE 103', 'FEVER 105'][pl.site.music], 'JUKEBOX');
        }
      } catch {}
    };
  }
  function respray() {
    const v = G.player.vehicle,
      P = [
        ['Pearl white', '#e9e6df'],
        ['Midnight black', '#121316'],
        ['Racing red', '#b0141c'],
        ['Ocean blue', '#1d4f91'],
        ['Lime green', '#6cbf2a'],
        ['Sunset orange', '#e06a1a'],
        ['Silver', '#a7acb2'],
      ];
    const wanted = G.police.wanted > 0,
      price = wanted ? 250 : 150;
    return P.map(([l, c]) => ({
      label: l,
      price,
      fn: () => {
        if (!G.player.vehicle || G.player.vehicle !== v) {
          return;
        }
        if (!pay(price)) {
          return;
        }
        startAct({
          name: 'respray',
          dur: 3.6,
          fade: 1,
          car: 1,
          text: 'Respraying…',
          mid: () => {
            try {
              v.repair();
              if (v.model.paint) {
                v.model.paint.color.set(c);
              }
            } catch (e) {
              err(e);
            }
            const w = G.police.wanted;
            if (w > 0) {
              G.police.clear();
            }
            S.uses.respray = (S.uses.respray || 0) + 1;
          },
          end: () => G.hud.notify(`Fresh ${l.toLowerCase()} paint.${wanted ? ' The police lost track of you.' : ''}`),
        });
      },
    }));
  }
  function buyApt() {
    if (S.own.apt) {
      return;
    }
    if (!pay(2500)) {
      return;
    }
    S.own.apt = true;
    aptSpawn();
    G.persist();
    ding();
    G.hud.big('APARTMENT 1A', 'Your safehouse: sleep to save, change clothes, respawn here', true, 5);
  }
  function aptSpawn() {
    const pl = S.places.find(p => p.key === 'apt');
    if (!pl || !G.hospitals || pl.spawnAdded) {
      return;
    }
    const V = G.player.pos.constructor,
      q = pl.site.W.P(0, 0.2, 3);
    pl.spawnAdded = new V(q[0], q[1], q[2]);
    G.hospitals.push(pl.spawnAdded);
  }
  /* per-place interaction points (local a,b for shops) */
  function IA(pl) {
    const k = pl.key,
      ia = [];
    const add = (a, b, r, txt, touch, go, opt = {}) =>
      ia.push({
        a,
        b,
        r,
        txt,
        touch,
        go,
        ...opt,
      });
    const menu = (title, items) => () => openMenu(title, typeof items === 'function' ? items() : items);
    if (k === 'store') {
      add(
        -7.5,
        3.05,
        1.5,
        'Buy food',
        'FOOD',
        menu('FRUTERIA', () => [eat('Snack bar', 3, 15), eat('Fresh fruit cup', 6, 35), eat('Sandwich & juice', 10, 60), robItem(pl)]),
      );
      add(-1, 13.4, 1.6, 'Cold drink · $2', 'DRINK', () => eat('Cold drink', 2, 10).fn());
    }
    if (k === 'diner') {
      add(
        -2.4,
        8.15,
        1.5,
        'Order food',
        'ORDER',
        menu('DINER', () => [eat('Coffee', 3, 15), eat('Burger & fries', 12, 60), eat('Full breakfast', 18, 100), robItem(pl)]),
      );
      add(-11.55, 5.15, 1.1, 'Play SOLAR RAIDERS · $1', 'PLAY', arcade);
      add(7.35, 10.55, 1.4, 'Play pool · $10', 'POOL', pool);
      add(-11.55, 2.55, 1, 'Jukebox · $1', 'MUSIC', jukebox(pl));
    }
    if (k === 'gym') {
      add(8.4, 4.35, 1.5, 'Work out · $10 day pass', 'TRAIN', workout(pl, [...pl.site.W.P(8.4, 0.45, 2.6), pl.hY(180)]));
      add(9.95, 14.35, 1.2, 'Soda · $2', 'SODA', () => eat('Soda', 2, 10).fn());
    }
    if (k === 'hotel') {
      add(-7, 11.6, 1.6, 'Rent a room · $120 (sleep till morning, save)', 'ROOM', sleep(120, 'Hotel Mirador'));
      add(14.9, 14.75, 1.2, 'Soda · $2', 'SODA', () => eat('Soda', 2, 10).fn());
    }
    if (k === 'club') {
      add(
        -9.25,
        11,
        1.4,
        'Bar',
        'BAR',
        menu('EL FARO · BAR', () => [
          eat('Soda', 2, 10),
          eat('Mojito', 6, 15),
          {
            label: 'Round for the dance floor',
            price: 20,
            fn: () => {
              if (pay(20)) {
                scareFn(pl, 'cheer');
                G.hud.notify('The dance floor cheers for you!');
              }
            },
          },
          robItem(pl),
        ]),
      );
      add(1, 11.5, 3.2, 'Dance', 'DANCE', dance);
    }
    if (k === 'bout') {
      add(
        -9.9,
        5.5,
        1.5,
        'Try on outfits · $80',
        'CLOTHES',
        menu('BOUTIQUE SOL', () => looks(80)),
      );
    }
    if (k === 'apt') {
      add(0, 2.2, 1.7, 'Buy this apartment · $2,500', 'BUY', buyApt, {
        ok: () => !S.own.apt,
      });
      add(6.2, 7.2, 1.5, 'Sleep & save', 'SLEEP', sleep(0, 'your apartment'), {
        ok: () => S.own.apt,
      });
      add(
        6.7,
        4.4,
        1.3,
        'Wardrobe · change outfit',
        'CLOTHES',
        menu('WARDROBE', () => looks(0)),
        {
          ok: () => S.own.apt,
        },
      );
    }
    if (k === 'garage') {
      ia.push({
        box: [-197.2, 53.6, -188.4, 59.4],
        y: F,
        car: 1,
        txt: () => `Respray this car · ${money(G.police.wanted > 0 ? 250 : 150)}${G.police.wanted > 0 ? ' (lose the police)' : ''}`,
        touch: 'PAINT',
        go: () => openMenu('SPRAY BAY', respray()),
      });
    }
    if (k === 'terminal') {
      ia.push({
        x: -843.7,
        z: 43.25,
        y: 0.05,
        r: 1.7,
        txt: 'Check-in · buy a ticket',
        touch: 'TICKET',
        go: menu('SOLANA AIRFIELD · CHECK-IN', [
          {
            label: 'Scenic flight over Port Solana',
            price: 150,
            fn: flight,
          },
        ]),
      });
      ia.push({
        x: -861.5,
        z: 49.75,
        y: 0.05,
        r: 1.5,
        txt: 'Cafe · coffee $3',
        touch: 'COFFEE',
        go: () => eat('Coffee', 3, 15).fn(),
      });
      ia.push({
        x: -866,
        z: 18.5,
        y: 0.05,
        r: 1.2,
        txt: 'Soda · $2',
        touch: 'SODA',
        go: () => eat('Soda', 2, 10).fn(),
      });
    }
    return ia;
  }
  function scareFn(pl, an) {
    for (const p of pl.peds || []) {
      if (p.alive && p.ixS && p.ixS.an === 'dance') {
        gest(p.c, an);
        p.ixScare = 4;
      }
    }
  }
  /* ============ terminal extras (vending machine), built when the player is near ============ */
  function buildTerminal(pl) {
    const M = mats(G),
      mb = new MB(),
      gl = new MB(),
      sg = new MB(true),
      x = -867.4,
      z = 18.5,
      y = 0.05;
    mb.box(x, y, z - 0.5, x + 0.8, y + 1.9, z + 0.5, [0.75, 0.1, 0.12]);
    gl.box(x + 0.8, y + 0.75, z - 0.42, x + 0.81, y + 1.75, z + 0.05, [1.6, 1.7, 1.8]);
    for (let k = 0; k < 4; k++) {
      for (let j = 0; j < 3; j++) {
        mb.box(
          x + 0.8,
          y + 0.85 + k * 0.23,
          z - 0.38 + j * 0.14,
          x + 0.83,
          y + 1.02 + k * 0.23,
          z - 0.28 + j * 0.14,
          PROD[(k * 3 + j) % PROD.length],
        );
      }
    }
    mb.box(x + 0.8, y + 1.1, z + 0.12, x + 0.82, y + 1.4, z + 0.4, C.metalD);
    mb.box(x + 0.8, y + 0.2, z - 0.4, x + 0.82, y + 0.42, z + 0.4, C.blk);
    signQuad(sg, [x + 0.83, y + 1.82, z], [1, 0, 0], 0.9, 0.2, 'COLD SODA');
    signQuad(sg, [-861.5, 3.6, 55.6], [0, 0, -1], 1.6, 0.4, 'CAFE');
    const lit = lighter({
        amb: [0.8, 0.8, 0.8],
        lights: [
          {
            x: x + 1.5,
            y: 2.5,
            z,
            r: 1,
            g: 1,
            b: 1,
            i: 0.8,
            rad: 2,
          },
        ],
      }),
      grp = new T3.Group();
    grp.add(mesh(mb.geo(lit), M.base), mesh(gl.geo(), M.glow), mesh(sg.geo(), M.signI));
    G.engine.scene.add(grp);
    pl.grp = grp;
    pl.cols = [colBox(G, x, y, z - 0.5, x + 0.8, y + 1.9, z + 0.5, 'interior')];
  }
  function dropTerminal(pl) {
    if (pl.grp) {
      pl.grp.traverse(o => o.geometry && o.geometry.dispose());
      pl.grp.removeFromParent();
      pl.grp = null;
    }
    for (const c of pl.cols || []) {
      G.physics.handles.delete(c.handle);
      G.physics.world.removeCollider(c, false);
    }
    pl.cols = null;
  }
  /* spray bay in the car park (added to the car park's lazily built group) */
  function bayMeshes(grp) {
    const M = mats(G),
      mb = new MB(),
      gl = new MB(),
      sg = new MB(true),
      x0 = -197.2,
      x1 = -188.4,
      z0 = 53.6,
      z1 = 59.4,
      y = F + 0.004;
    for (let k = 0; k < 12; k++) {
      const xa = x0 + (k * (x1 - x0)) / 12;
      mb.face([xa, y + 0.004, z1 - 0.25], [(x1 - x0) / 12, 0, 0], [0, 0, 0.18], [0, 1, 0], k % 2 ? C.blk : [0.95, 0.55, 0.1], 0);
    }
    mb.face([x0, y + 0.002, z0], [x1 - x0, 0, 0], [0, 0, z1 - z0 - 0.3], [0, 1, 0], [0.34, 0.3, 0.28], 1);
    for (const x of [x0, x1]) {
      mb.box(x - 0.08, F, z0, x + 0.08, CE - 0.05, z0 + 0.15, [0.95, 0.55, 0.1]);
      mb.box(x - 0.03, F + 0.05, z0 + 0.2, x + 0.03, CE - 0.3, z1 - 0.6, [0.55, 0.58, 0.62]);
    }
    mb.box(x0, CE - 0.4, z0, x1, CE - 0.25, z0 + 0.15, [0.95, 0.55, 0.1]);
    for (const x of [x0 + 1.5, (x0 + x1) / 2, x1 - 1.5]) {
      gl.box(x - 0.6, CE - 0.08, z0 + 1.2, x + 0.6, CE - 0.02, z1 - 1.2, [5, 4.8, 4.4]);
    }
    mb.box(x1 - 1.6, F, z0 + 0.05, x1 - 0.5, F + 1.3, z0 + 0.6, [0.2, 0.22, 0.25]);
    gl.box(x1 - 1.4, F + 0.9, z0 + 0.6, x1 - 0.7, F + 1.15, z0 + 0.61, [2.4, 0.9, 0.2]);
    signQuad(sg, [(x0 + x1) / 2, F + 2.1, z0 + 0.03], [0, 0, 1], 3.2, 0.6, 'SPRAY BAY');
    const lit = lighter({
      amb: [0.4, 0.4, 0.42],
      lights: [
        [x0 + 2, 56.5],
        [x1 - 2, 56.5],
      ].map(([x, z]) => ({
        x,
        y: CE - 0.3,
        z,
        r: 1.1,
        g: 1.08,
        b: 1.02,
        i: 1.4,
        rad: 3,
      })),
    });
    grp.add(mesh(mb.geo(lit), M.base), mesh(gl.geo(), M.glow), mesh(sg.geo(), M.signI));
  }
  /* ============ UI: prompt, menu, fade ============ */
  let UI = null;
  function ui() {
    if (UI) {
      return UI;
    }
    const css = document.createElement('style');
    css.textContent = `
.hwi-prompt{position:fixed;left:50%;bottom:calc(max(22px,env(safe-area-inset-bottom)) + 168px);transform:translateX(-50%);background:rgba(0,0,0,.74);border-left:3px solid #5ad1ff;padding:9px 14px;font:600 14px Inter,sans-serif;color:#fff;z-index:12;display:none;pointer-events:auto;border-radius:3px;white-space:nowrap;cursor:pointer}.hwi-prompt b{color:#5ad1ff;margin-right:6px}
.touch .hwi-prompt{bottom:auto;top:calc(max(8px,env(safe-area-inset-top)) + 146px);font-size:13px;padding:12px 20px;border:2px solid rgba(255,255,255,.45);border-radius:24px}
.hwi-menu{position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);width:min(420px,92vw);max-height:84vh;overflow:auto;background:rgba(12,14,18,.93);border-top:4px solid #5ad1ff;border-radius:6px;padding:14px 16px 12px;z-index:27;display:none;pointer-events:auto;color:#fff;font:600 13px Inter,sans-serif;box-shadow:0 10px 40px rgba(0,0,0,.5)}
.hwi-menu h3{margin:0 0 10px;font:800 15px Inter,sans-serif;letter-spacing:.08em}.hwi-it{display:flex;align-items:center;gap:10px;padding:10px 10px;margin:4px 0;background:rgba(255,255,255,.06);border-radius:4px;cursor:pointer}
.hwi-it em{font-style:normal;color:#5ad1ff;width:16px}.hwi-it span{flex:1}.hwi-it b{color:#9fe8a0}.hwi-it.crime b,.hwi-it.crime span{color:#ff8a7a}.hwi-it.poor b{color:#ff6a5a}.hwi-menu p{margin:10px 0 2px;opacity:.7;font-weight:500}
.hwi-x{display:inline-block;margin-top:8px;padding:8px 14px;background:rgba(255,255,255,.12);border-radius:4px;font-weight:800;letter-spacing:.08em;cursor:pointer}
.hwi-fade{position:fixed;inset:0;background:#000;opacity:0;display:none;z-index:25;pointer-events:none;color:#fff;font:700 18px Inter,sans-serif;align-items:center;justify-content:center;text-align:center;letter-spacing:.04em}`;
    document.head.appendChild(css);
    const pr = document.createElement('div');
    pr.className = 'hwi-prompt';
    pr.addEventListener('pointerdown', e => {
      e.preventDefault();
      e.stopPropagation();
      S.tapQ = true;
    });
    document.body.appendChild(pr);
    const mn = document.createElement('div');
    mn.className = 'hwi-menu';
    mn.addEventListener('pointerdown', e => {
      e.preventDefault();
      e.stopPropagation();
      const t = e.target.closest('[data-i]');
      if (t) {
        S.pickQ = +t.dataset.i;
      } else {
        if (e.target.closest('.hwi-x')) {
          S.pickQ = -1;
        }
      }
    });
    document.body.appendChild(mn);
    const fd = document.createElement('div');
    fd.className = 'hwi-fade';
    document.body.appendChild(fd);
    UI = {
      pr,
      mn,
      fd,
      pt: '',
    };
    return UI;
  }
  function openMenu(title, items) {
    if (!items || !items.length) {
      return;
    }
    S.menu = {
      title,
      items,
    };
    drawMenu();
    try {
      G.audio.play('menu', {
        vol: 0.5,
      });
    } catch {}
  }
  function drawMenu() {
    const u = ui(),
      m = S.menu;
    if (!m) {
      u.mn.style.display = 'none';
      return;
    }
    const tch = G.touch && G.touch.enabled,
      cash = G.player.money;
    u.mn.innerHTML =
      `<h3>${m.title}</h3>` +
      m.items
        .map(
          (it, i) =>
            `<div class="hwi-it${it.crime ? ' crime' : ''}${it.price > cash ? ' poor' : ''}" data-i="${i}"><em>${tch ? '' : i + 1}</em><span>${it.label}</span><b>${it.crime ? '' : it.price ? money(it.price) : 'free'}</b></div>`,
        )
        .join('') +
      `<p>${padLine() || (tch ? 'Tap to choose' : 'Press 1–' + m.items.length + ' to choose · E or Esc to close')} · cash ${money(cash)}</p><div class="hwi-x">CLOSE</div>`;
    u.mn.style.display = 'block';
  }
  function closeMenu() {
    S.menu = null;
    if (UI) {
      UI.mn.style.display = 'none';
    }
  }
  function pick(i) {
    const m = S.menu;
    if (!m) {
      return;
    }
    const it = m.items[i];
    if (!it) {
      return;
    }
    closeMenu();
    try {
      it.fn();
    } catch (e) {
      err(e);
    }
  }
  /* activities: short timed things (eating needs none); fade = black screen in the middle */
  function startAct(o) {
    S.act = {
      t: 0,
      fin: 0.6,
      fout: 0.7,
      ...o,
    };
    try {
      if (o.start) {
        o.start();
      }
    } catch (e) {
      err(e);
    }
  }
  function endAct(ok) {
    const a = S.act;
    if (!a) {
      return;
    }
    S.act = null;
    if (UI) {
      UI.fd.style.opacity = 0;
      UI.fd.style.display = 'none';
    }
    try {
      if (ok) {
        if (a.end) {
          a.end();
        }
      } else {
        if (a.cancel) {
          a.cancel();
        }
        if (G.player.c && a.name !== 'outfit') {
          G.player.c.stopGesture(0.3);
        }
      }
    } catch (e) {
      err(e);
    }
  }
  function tickAct(dt) {
    const a = S.act;
    if (!a) {
      return;
    }
    const p = G.player;
    if (
      G.deathT !== undefined ||
      p.state === 'dead' ||
      p.state === 'busted' ||
      p.state === 'down' ||
      (a.car ? p.state !== 'car' : p.state !== 'foot') ||
      G.state !== 'play'
    ) {
      endAct(false);
      return;
    }
    a.t += dt;
    if (a.fade) {
      const u = ui();
      u.fd.style.display = 'flex';
      const o = a.t < a.fin ? a.t / a.fin : a.t > a.dur - a.fout ? (a.dur - a.t) / a.fout : 1;
      u.fd.style.opacity = clamp(a.cam ? (a.t < a.fin ? o : a.t > a.dur - a.fout ? 1 - o : 0) : o, 0, 1);
      u.fd.textContent = a.cam && a.t > a.fin ? '' : a.text || '';
      if (!a.midDone && a.t >= a.fin) {
        a.midDone = 1;
        try {
          if (a.mid) {
            a.mid();
          }
        } catch (e) {
          err(e);
        }
      }
    }
    try {
      if (a.tick) {
        a.tick(a.t, dt);
      }
    } catch (e) {
      err(e);
    }
    if (a.t >= a.dur) {
      endAct(true);
    }
  }
  /* ============ places ============ */
  function mkPlace(site) {
    const d = site.d,
      W = site.W,
      key = site.key || 'garage',
      pl = {
        key,
        site,
        cx: site.cx,
        cz: site.cz,
        peds: null,
        floorY: site.kind === 'garage' ? F : Y0,
      };
    pl.hY = deg => {
      const r = (deg * Math.PI) / 180,
        p0 = W.P(0, 0, 0),
        p1 = W.P(Math.sin(r), 0, Math.cos(r));
      return Math.atan2(p1[0] - p0[0], p1[2] - p0[2]);
    };
    pl.specs = (NPC[key] || []).map(s => {
      if (s.x != null) {
        return {
          ...s,
        };
      }
      const q = W.P(s.a, 0, s.b);
      return {
        ...s,
        x: q[0],
        z: q[2],
        hy: pl.hY(s.y || 0),
        wW:
          s.w &&
          s.w.map(([a, b]) => {
            const r = W.P(a, 0, b);
            return [r[0], r[2]];
          }),
      };
    });
    pl.ia = IA(pl).map(o => {
      if (o.box || o.x != null) {
        return o;
      }
      const q = W.P(o.a, 0, o.b);
      return {
        ...o,
        x: q[0],
        z: q[2],
        y: pl.floorY,
      };
    });
    pl.live = () => !!site.group;
    return pl;
  }
  function extSign(s) {
    const M = mats(G),
      W = s.W,
      k = s.d.key,
      sg = new MB(true),
      T = {
        apt: ['APARTMENT 1A', 1.4, 0.28, 2.95],
      }[k];
    if (k === 'apt') {
      for (const c of s.ext.children) {
        if (c.isMesh && c.material === M.signX && c.geometry.attributes.position.count <= 4) {
          c.visible = false;
        }
      }
    }
    if (T) {
      signQuad(sg, W.P(0, Y0 + T[3], -0.07), W.n([0, 0, -1]), T[1], T[2], T[0]);
    }
    if (!sg.empty) {
      s.ext.add(mesh(sg.geo(), M.signX));
    }
  }
  function boot(g) {
    G = g;
    rnd = rng(1515);
    S.closeMenu = closeMenu;
    registerSave('home', {
      save: () => ({ apt: S.own.apt, uses: S.uses, robs: S.robs, fit: Math.round(S.fitT) }),
      reset: () => {
        S.own.apt = false;
        S.uses = {};
        S.robs = S.fitT = 0;
        const pl = S.places.find(p => p.key === 'apt');
        if (pl && pl.spawnAdded) {
          G.hospitals.splice(G.hospitals.indexOf(pl.spawnAdded), 1);
          pl.spawnAdded = null;
        }
      },
      load: d => {
        S.own.apt = !!d.apt;
        for (const k in d.uses || {}) {
          if (Number.isFinite(d.uses[k])) {
            S.uses[k] = d.uses[k];
          }
        }
        S.robs = +d.robs || 0;
        S.fitT = clamp(+d.fit || 0, 0, 420);
        if (S.own.apt) {
          aptSpawn();
        }
      },
    });
    const PZ = g.pause.bind(g);
    g.pause = function (e) {
      if (e && S.menu && g.input.hit('escape')) {
        closeMenu();
        return;
      }
      return PZ(e);
    };
    for (const site of IX.sites) {
      try {
        const pl = mkPlace(site);
        S.places.push(pl);
        const b0 = site.build;
        site.build = function* () {
          const grp = yield* b0();
          try {
            post(site, grp);
          } catch (e) {
            err(e);
          }
          return grp;
        };
      } catch (e) {
        err(e);
      }
    }
    if (HWX.airport) {
      const pl = {
        key: 'terminal',
        cx: -850,
        cz: 20,
        floorY: 0.05,
        peds: null,
        specs: NPC.terminal.map(s => ({
          ...s,
          wW: s.w,
        })),
        grp: null,
      };
      pl.ia = IA(pl);
      pl.live = () => pl.on;
      S.places.push(pl);
    }
    /* clear street props and parked cars out of the new doorways */
    for (const pl of S.places) {
      const s = pl.site;
      if (!s || !s.d || !NEW.includes(s.d)) {
        continue;
      }
      const q = s.W.P(0, 0, -2.2);
      try {
        if (HWX.props && HWX.props.clear) {
          HWX.props.clear(q[0], q[2], 2.4);
        }
      } catch {}
      const tr = g.traffic;
      if (tr && tr.parkedSpots) {
        for (let i = tr.parkedSpots.length - 1; i >= 0; i--) {
          const p = tr.parkedSpots[i];
          if (Math.hypot(p.x - q[0], p.z - q[2]) < 4) {
            if (p.used) {
              g.vehicles.remove(p.used);
            }
            tr.parkedSpots.splice(i, 1);
          }
        }
      }
    }
    {
      const tr = g.traffic;
      if (tr && tr.parkedSpots) {
        for (let i = tr.parkedSpots.length - 1; i >= 0; i--) {
          const p = tr.parkedSpots[i];
          if (p.hwY != null && p.z < 60 && p.x > -198.5) {
            if (p.used) {
              g.vehicles.remove(p.used);
            }
            tr.parkedSpots.splice(i, 1);
          }
        }
      }
    }
    for (const pl of S.places) {
      const s = pl.site;
      if (!s || !NEW.includes(s.d)) {
        continue;
      }
      try {
        extSign(s);
      } catch (e) {
        err(e);
      }
    }
    /* robbing: bigger tills where it makes sense */
    for (const pl of S.places) {
      pl.robMax =
        {
          store: 140,
          diner: 200,
          club: 260,
        }[pl.key] || 150;
    }
    HWX.cam.unshift((cc, dt) => {
      const a = S.act;
      if (!a || !a.cam || a.t < a.fin) {
        return false;
      }
      try {
        a.cam(cc, a.t);
      } catch (e) {
        err(e);
      }
      return true;
    });
  }
  function post(site, grp) {
    const d = site.d,
      M = mw();
    if (site.kind === 'garage') {
      bayMeshes(grp);
      return;
    }
    if (d._win && !d._win.empty) {
      const m = mesh(d._win.geo(), M.win);
      grp.add(m);
    }
    d._win = null;
    if (d._sun && !d._sun.empty) {
      const m = mesh(d._sun.geo(), M.sun, 3);
      grp.add(m);
    }
    d._sun = null;
    if (d._fx && !d._fx.empty) {
      grp.add(mesh(d._fx.geo(), M.club));
    }
    d._fx = null;
    if (d._sale && !d._sale.empty) {
      const m = mesh(d._sale.geo(), mats(G).signI);
      grp.add(m);
      site.sale = m;
    }
    d._sale = null;
  }
  /* shop descriptors: wrap the round-13 fills to add windows + extras; add the new shops */
  const fresh = d => {
    d._win = d._sun = d._fx = d._sale = null;
  };
  for (const d of [...SHOPS, ...NEW]) {
    const ex = MORE[d.key],
      f0 = d.fill;
    d.fill = function* (ctx, ph) {
      if (ph === 'pre') {
        return yield* f0(ctx, ph);
      }
      fresh(d);
      yield* f0(ctx, ph);
      if (ex) {
        yield;
        yield* ex(ctx);
      }
    };
  }
  SHOPS.push(...NEW);
  /* ============ per frame ============ */
  const TV = {
    x: 0,
    y: 0,
    z: 0,
  };
  function nearIA() {
    const p = G.player,
      inCar = p.state === 'car' && p.vehicle,
      pos = inCar ? p.vehicle.group.position : p.renderPos;
    if (!inCar && p.state !== 'foot') {
      return null;
    }
    let best = null,
      bd = 1e9;
    for (const pl of S.places) {
      if (!pl.live() || Math.abs(pos.x - pl.cx) > 120 || Math.abs(pos.z - pl.cz) > 120) {
        continue;
      }
      for (const o of pl.ia) {
        if (!!o.car !== !!inCar || (o.ok && !o.ok())) {
          continue;
        }
        if (o.box) {
          const b = o.box;
          if (pos.x > b[0] && pos.x < b[2] && pos.z > b[1] && pos.z < b[3] && Math.abs(pos.y - o.y) < 1.5 && Math.abs(p.vehicle.speed || 0) < 1.5) {
            best = o;
            bd = 0;
          }
          continue;
        }
        const d = Math.hypot(pos.x - o.x, pos.z - o.z);
        if (d < o.r && Math.abs(pos.y - o.y) < 1.6 && d < bd) {
          bd = d;
          best = o;
        }
      }
    }
    return best || (inCar ? null : doorAt(pos));
  }
  // Every shop door does something: no door in town is only painted. type 0 cafe 1 clothes 2 barber 3 pharmacy 4 electronics 5 market 6 food 7 services
  const SHOPKIND = ['Café', 'Clothes', 'Barber', 'Pharmacy', 'Electronics', 'Market', 'Restaurant', 'Bank and services'];
  const wantedOff = (o) => ({ ...o, ok: () => G.police.wanted > 0 });
  function wares(d) {
    const P = G.police,
      hidden = () => !P.seen;
    if (d.menu) return d.menu.map(m => (m.play ? game(m) : eat(...m)));
    switch (d.type) {
      case 0:
        return [eat('Cafecito', 3, 10), eat('Guava pastry', 5, 20), eat('Breakfast plate', 12, 60)];
      case 1:
        return looks(60);
      case 2:
        return [
          {
            label: P.wanted > 0 ? 'Haircut and shave (nobody knows this face)' : 'Haircut and shave',
            price: 25,
            fn: () => {
              if (P.wanted > 0 && !hidden()) return void G.hud.notify('Not while the police are watching.');
              if (!pay(25)) return;
              startAct({
                name: 'barber',
                dur: 2.4,
                fade: 1,
                text: 'Snip, snip…',
                mid: () => {
                  heal(5);
                  if (P.wanted > 0 && P.search && P.search.who) P.search.who = { ...P.search.who, look: 'before the haircut' };
                },
                end: () => G.hud.notify(P.wanted > 0 ? 'The description of the police no longer fits you.' : 'Fresh cut.'),
              });
            },
          },
        ];
      case 3:
        return [eat('Plasters and painkillers', 9, 35), eat('First-aid kit', 24, 100)];
      case 4:
        return [
          {
            label: 'Prepaid phone: a friend at the station loses one star',
            price: 180,
            fn: () => {
              if (P.wanted <= 0) return void G.hud.notify('You are not wanted. Keep your money.');
              if (P.wanted > 3) return void G.hud.notify('Your friend says: too hot, not even for you.');
              if (!hidden()) return void G.hud.notify('Not while the police are watching.');
              if (!pay(180)) return;
              ding();
              P.drop();
            },
          },
          eat('Energy drink from the fridge', 3, 12),
        ];
      case 5:
        return [eat('Bottle of water', 2, 8), eat('Fruit cup', 6, 35), eat('Sandwich and juice', 10, 60)];
      case 6:
        return [eat('Soda', 2, 10), eat('Plate of tacos', 9, 45), eat('Full menu', 17, 100)];
      default:
        return [game({ name: 'Scratch card', price: 5, odds: [[0.001, 1500], [0.025, 60], [0.18, 10]] })];
    }
  }
  function game(m) {
    return {
      label: m.name,
      price: m.price,
      fn: () => {
        if (!pay(m.price)) return;
        let r = Math.random(),
          won = 0;
        for (const [p, x] of m.odds) {
          if (r < p) {
            won = x;
            break;
          }
          r -= p;
        }
        if (won) {
          G.player.money += won;
          ding();
        }
        G.hud.notify(won ? `You win ${money(won)}!` : m.lose || 'No luck this time.');
      },
    };
  }
  let doorGrid = null;
  function doorAt(pos) {
    if (!doorGrid) {
      doorGrid = new Map();
      for (const d of (G.world.P && G.world.P.doors) || []) {
        const k = Math.floor(d.x / 16) * 4096 + Math.floor(d.z / 16);
        if (!doorGrid.has(k)) doorGrid.set(k, []);
        doorGrid.get(k).push(d);
      }
    }
    let best = null,
      bd = 1.9;
    const cx = Math.floor(pos.x / 16),
      cz = Math.floor(pos.z / 16);
    for (let i = cx - 1; i <= cx + 1; i++)
      for (let j = cz - 1; j <= cz + 1; j++)
        for (const d of doorGrid.get(i * 4096 + j) || []) {
          const x = pos.x - d.x,
            z = pos.z - d.z,
            f = x * d.nx + z * d.nz,
            s = Math.abs(x * d.nz - z * d.nx);
          if (f > -0.6 && f < 1.7 && s < (d.w || 1) / 2 + 0.7 && f + s * 0.5 < bd && Math.abs(pos.y - (d.y || 0.15)) < 1) {
            bd = f + s * 0.5;
            best = d;
          }
        }
    if (!best) return null;
    const h = G.sky ? G.sky.hour : 12,
      late = h < 6 ? h + 24 : h,
      shut = best.hour > 0.5 && late >= best.hour && late >= 12,
      n = best.name || SHOPKIND[best.type];
    return (best.o = {
      x: best.x,
      z: best.z,
      y: pos.y,
      r: 2,
      txt: shut ? `${n}: closed until 6:00` : n,
      touch: shut ? 'CLOSED' : 'SHOP',
      go: () => {
        if (shut) return void G.hud.notify(`${n}: closed. Opens at 6 in the morning.`);
        try {
          G.audio.play('bell', { vol: 0.5 });
        } catch {}
        openMenu(n.toUpperCase(), wares(best));
      },
    });
  }
  void wantedOff;
  function tick(g, dt) {
    if (!G) {
      return;
    }
    const t0 = performance.now();
    const p = g.player;
    /* places: live state, people */
    for (const pl of S.places) {
      if (pl.key === 'terminal') {
        const d = Math.hypot(p.renderPos.x - pl.cx, p.renderPos.z - pl.cz),
          on = d < (pl.on ? 110 : 85) && p.state !== 'craft';
        if (on !== !!pl.on) {
          pl.on = on;
          if (on) {
            buildTerminal(pl);
          } else {
            dropTerminal(pl);
          }
        }
      }
      const live = pl.live();
      if (live && !pl.peds) {
        spawnNpcs(pl);
      } else if (!live && pl.peds) {
        dropNpcs(pl);
      }
      if (pl.robT > 0) {
        pl.robT -= dt;
      }
      if (pl.peds) {
        for (const q of pl.peds) {
          if (q.alive && q.ixY != null && q.state !== 'down' && q.state !== 'dead') {
            q.pos.y = q.ixY;
          }
        }
      }
    }
    S.budget = isPh() ? 1 : 3;
    S.spawnT = (S.spawnT || 0) - dt;
    if (S.spawnQ.length && S.spawnT <= 0) {
      S.spawnT = isPh() ? 0.25 : 0.12;
      spawnOne(S.spawnQ.shift());
    }
    /* prompt */
    const u = ui(),
      busy = S.menu || S.act || g.state !== 'play' || g.paused;
    S.cur = busy ? null : nearIA();
    const tch = g.touch && g.touch.enabled,
      o = S.cur,
      txt = o ? (typeof o.txt === 'function' ? o.txt() : o.txt) : '',
      html = o ? (tch ? `<b>${o.touch}</b>${txt}` : `<b>E</b>${txt}`) : '';
    if (html !== u.pt) {
      u.pt = html;
      u.pr.innerHTML = html;
      u.pr.style.display = html ? 'block' : 'none';
    }
    if (S.menu && (g.deathT !== undefined || (p.state !== 'foot' && p.state !== 'car'))) {
      closeMenu();
    }
    if (S.menu && S.menuCash !== p.money) {
      S.menuCash = p.money;
      drawMenu();
    }
    tickAct(dt);
    /* gym perk: health tops itself up while pumped */
    if (S.fitT > 0) {
      S.fitT -= dt;
      const h = g.hud;
      if (h && h.regT > 6 && p.health > 0 && p.health < 100 && g.deathT === undefined) {
        p.health = Math.min(100, p.health + dt * 2.5);
      }
    }
    /* apartment FOR SALE sign */
    for (const pl of S.places) {
      if (pl.site && pl.site.sale) {
        pl.site.sale.visible = !S.own.apt;
      }
    }
    /* music inside the club / with the diner jukebox on */
    const z = IX.zone,
      want = z ? (z.music != null ? z.music : z.d && z.d.music != null ? z.d.music : null) : null,
      au = g.audio;
    try {
      let mf = null,
        mv = 0;
      if (want != null && p.state === 'foot') {
        mf = want;
        mv = 0.8;
      } else if (p.state === 'foot' && !z && p.renderPos) {
        let bd = 1e9,
          bm = null;
        for (const s of IX.sites) {
          const m = s.music != null ? s.music : s.d && s.d.music != null ? s.d.music : null;
          if (m == null) {
            continue;
          }
          const d = Math.hypot(p.renderPos.x - s.x, p.renderPos.z - s.z);
          if (d < bd) {
            bd = d;
            bm = m;
          }
        }
        if (bm != null && bd < 38) {
          mf = bm;
          mv = 0.6 * (1 - bd / 38) ** 2;
        }
      }
      if (mf != null) {
        if (S.music == null) {
          S.prevSt = au.station;
        }
        if (au.station !== mf) {
          au.station = mf;
        }
        S.music = mf;
        if (au.ctx && au.musicDuck) {
          const tc = au.ctx.currentTime;
          au.hwOn = tc;
          au.musicDuck.gain.setTargetAtTime(mv, tc, 0.4);
          if (au.musicFilter) {
            au.musicFilter.frequency.setTargetAtTime(want != null ? 7e3 : 300, tc, 0.25);
          }
        }
      } else if (S.music != null) {
        S.music = null;
        if (au.ctx && au.musicFilter) {
          au.musicFilter.frequency.setTargetAtTime(9e3, au.ctx.currentTime, 0.2);
        }
        if (p.state !== 'car' && S.prevSt != null) {
          au.station = S.prevSt;
        }
      }
    } catch (e) {
      err(e);
    }
    /* light: day/night through windows, warmer interiors at night, pulsing club floor */
    const MAT = A.getMAT(),
      sky = g.sky;
    if (MAT && MW) {
      const n = clamp(sky.night, 0, 1),
        day = (1 - n) * clamp(sky.lum * 1.3, 0, 1),
        f = MAT.base.color.r;
      MAT.base.color.setRGB(f * lerp(1, 0.97, n), f * lerp(1, 0.91, n), f * lerp(1, 0.8, n));
      const fc = sky.fogColor,
        k = f * (0.55 + 1.5 * day);
      MW.win.color.setRGB(fc.r * k + 0.16 * n * f, fc.g * k + 0.11 * n * f, fc.b * k + 0.06 * n * f);
      const sc = sky.sunColor,
        sv = 0.3 * day * f * clamp(sky.sunDir.y * 3, 0, 1);
      MW.sun.color.setRGB(sc.r * sv, sc.g * sv, sc.b * sv);
      const tt = performance.now() / 1e3,
        bt = 0.75 + 0.25 * Math.max(0, Math.sin(tt * 6.2)),
        h = (tt * 0.05) % 1;
      MW.club.color.setHSL(h, 0.5, 0.5).multiplyScalar(1.6 * bt * f);
    }
    const ms = performance.now() - t0;
    if (ms > S.tickMax) {
      S.tickMax = ms;
    }
  }
  /* input: E (or the touch chip) uses the nearest thing; menus and activities freeze the player */
  function pIn(p, dt, inp) {
    if (!G) {
      return false;
    }
    const hitE = inp.hit('e') || (inp.hit('enter') && !!S.menu),
      tap = S.tapQ;
    S.tapQ = false;
    const freeze = () => {
      if (p.vel) {
        p.vel.x = 0;
        p.vel.z = 0;
      }
      p.aiming = false;
      if (p.state === 'car' && p.vehicle) {
        const v = p.vehicle;
        v.throttle = 0;
        v.steer = 0;
        v.handbrake = true;
      }
      return true;
    };
    if (S.act) {
      return freeze();
    }
    if (S.menu) {
      const k = S.pickQ;
      S.pickQ = null;
      if (k != null) {
        if (k < 0) {
          closeMenu();
        } else {
          pick(k);
        }
      } else {
        for (let i = 1; i <= 9; i++) {
          if (inp.hit('' + i)) {
            pick(i - 1);
            break;
          }
        }
        if ((hitE || inp.hit('escape')) && S.menu) {
          closeMenu();
        }
      }
      inp.pressed.delete('e');
      inp.pressed.delete('f');
      inp.pressed.delete('enter');
      return freeze();
    }
    const o = S.cur;
    if (o && (hitE || tap) && (p.state === 'foot' || (o.car && p.state === 'car'))) {
      inp.pressed.delete('e');
      inp.pressed.delete('f');
      inp.pressed.delete('enter');
      try {
        o.go();
      } catch (e) {
        err(e);
      }
      return freeze();
    }
    return false;
  }
  HWX.boot.push(g => {
    try {
      boot(g);
    } catch (e) {
      err(e);
      console.error(e);
    }
  });
  HWX.tick.push((g, dt) => {
    try {
      tick(g, dt);
    } catch (e) {
      err(e);
    }
  });
  HWX.pIn.push((p, dt, inp) => {
    try {
      return pIn(p, dt, inp);
    } catch (e) {
      err(e);
      return false;
    }
  });
})();
