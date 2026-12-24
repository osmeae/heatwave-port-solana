import * as THREE from 'three';
import { HWX } from '../core/hooks.js';
import { MAP, CROSS } from '../world/citygen.js';
import { T2 } from '../world/isle.js';
import { PAINT_UV } from '../world/ground.js';
import { DISTRICT_NAMES } from '../game/game.js';
import { hwPh } from '../core/vendor-hooks.js';
import { ChunkedBuilder, GB } from '../world/geom.js';
import { membership, GROUPS } from '../world/physics.js';
import { Glow } from './flight-fx.js';

/*HWX:bugs*/ globalThis.hwApX = function (p) {
  var A = HWX.airport && HWX.airport.land;
  if (A && p.x < MAP.x0 - 1 && (p.z < A.z0 - 4 || p.z > A.z1 + 4 || p.x < A.x0 - 4)) return -1e5; // on the long bridge or an islet: nobody is pushed off there
  return A && (p.x < MAP.x0 - 1 || (p.z > A.z0 + 1.5 && p.z < A.z1 - 1.5) || Math.abs(p.z - CROSS.z) < 6.7) ? A.x0 + 1.5 : MAP.x0 + 1.5;
};

globalThis.hwApZ = function (p, r) {
  var A = HWX.airport && HWX.airport.land;
  if (A && p.x < MAP.x0 - 1 && p.x > A.x0 - 4 && p.z > A.z0 - 4 && p.z < A.z1 + 4) {
    r.z = Math.max(A.z0 + 1.5 - p.z, Math.min(p.x < CROSS.x0 ? 1e5 : A.z1 - 1.5 - p.z, r.z)); // (in the south the airfield goes over into Isla Brava)
  }
};

(() => {
  const Y = 0.05,
    LAND = {
      x0: -1610,
      x1: -800,
      z0: -230,
      z1: 120,
      y: Y,
    };
  const RW = {
      x0: -1520,
      x1: -900,
      z: -120,
      w: 45,
      y: Y,
    },
    TW = {
      z: -66,
      w: 18,
      x0: -1509,
      x1: -880,
    };
  const APR = {
    x0: -1004,
    x1: -868,
    z0: -57,
    z1: 52,
  };
  const TER = {
    x0: -868,
    x1: -832,
    z0: -16,
    z1: 56,
    h: 9.5,
  };
  const HANG = [
    {
      x: -982,
      z0: 52,
      z1: 88,
      w: 36,
    },
    {
      x: -940,
      z0: 52,
      z1: 88,
      w: 36,
    },
  ];
  const PADS = [
    {
      x: -895,
      z: -36,
      y: Y,
      r: 7.5,
    },
    {
      x: -895,
      z: -8,
      y: Y,
      r: 7.5,
    },
  ];
  const TWR = {
    x: -1030,
    z: 30,
  };
  const SOCK = {
    x: -1240,
    z: -165,
  };
  DISTRICT_NAMES.airport = 'Solana Airfield';
  const A = (HWX.airport = {
    name: 'Solana Airfield',
    land: LAND,
    runway: {
      ...RW,
      heading: 0,
      yawEast: Math.PI / 2,
      yawWest: -Math.PI / 2,
      numbers: ['09', '27'],
    },
    taxiway: TW,
    connectors: [
      {
        x: -1500,
        z0: -97.5,
        z1: -75,
      },
      {
        x: -1210,
        z0: -97.5,
        z1: -75,
      },
      {
        x: -912,
        z0: -97.5,
        z1: -75,
      },
    ],
    apron: {
      x: -930,
      z: 0,
      y: Y,
      yaw: Math.PI,
      x0: APR.x0,
      x1: APR.x1,
      z0: APR.z0,
      z1: APR.z1,
    },
    stands: [
      {
        x: -930,
        z: 0,
        yaw: Math.PI,
      },
      {
        x: -970,
        z: 0,
        yaw: Math.PI,
      },
    ],
    helipads: PADS.map(p => ({
      x: p.x,
      z: p.z,
      y: p.y,
      r: p.r,
      yaw: -Math.PI / 2,
    })),
    hangars: HANG.map(h => ({
      x: h.x,
      z: (h.z0 + h.z1) / 2,
      w: h.w,
      d: h.z1 - h.z0,
      doorZ: h.z0,
      yaw: Math.PI,
      spawn: {
        x: h.x,
        z: h.z0 + 16,
        y: Y,
        yaw: Math.PI,
      },
    })),
    terminal: {
      ...TER,
      doors: [
        {
          x: -832,
          z: 2,
        },
        {
          x: -832,
          z: 20,
        },
        {
          x: -832,
          z: 38,
        },
        {
          x: -868,
          z: 8,
        },
        {
          x: -868,
          z: 32,
        },
      ],
    },
    tower: {
      x: TWR.x,
      z: TWR.z,
      h: 26,
    },
    entrance: {
      x: -760,
      z: -80,
      yaw: -Math.PI / 2,
    },
    spawns: {
      plane: {
        x: -1500,
        z: -120,
        y: Y,
        yaw: Math.PI / 2,
      },
      planeEast: {
        x: -924,
        z: 26,
        y: Y,
        yaw: Math.PI,
      },
      planeStunt: {
        x: -908,
        z: 26,
        y: Y,
        yaw: Math.PI,
      },
      planeTwin: { x: -975, z: 18, y: Y, yaw: Math.PI },
      planeJet: { x: -948, z: 16, y: Y, yaw: Math.PI },
      planeStand: {
        x: -970,
        z: 0,
        y: Y,
        yaw: Math.PI,
      },
      heli: {
        x: -895,
        z: -36,
        y: Y,
        yaw: -Math.PI / 2,
      },
      car: {
        x: -818,
        z: -50,
        y: Y,
        yaw: 0,
      },
      foot: {
        x: -828,
        z: 20,
        y: 0.15,
        yaw: -Math.PI / 2,
      },
    },
    isLand: (x, z) => x >= LAND.x0 && x <= LAND.x1 && z >= LAND.z0 && z <= LAND.z1,
    inArea: (x, z) => x < LAND.x1 - 1 && x >= LAND.x0 - 40 && z >= LAND.z0 - 40 && z <= LAND.z1 + 40,
    groundY: (x, z) => (x >= LAND.x0 && x <= LAND.x1 && z >= LAND.z0 && z <= LAND.z1 ? Y : null),
    // inside the airfield but off the tarmac
    grass: (x, z) => A.isLand(x, z) && x < -870 && !((z > -143 && z < -97 && x > RW.x0 - 40 && x < RW.x1 + 30) || (z > TW.z - 9 && z < TW.z + 9 && x > TW.x0) || (x > APR.x0 && z > APR.z0) || (x > T2.ax0 && x < T2.ax1 && z > T2.az0 && z < T2.z1) || A.connectors.some(c => Math.abs(x - c.x) < 9 && z > c.z0 && z < c.z1)),
    built: false,
  });
  const R1 = e => {
    let s = e | 0;
    return () => (s = (s * 16807) % 2147483647) / 2147483647;
  };
  // (a generator: every `yield` lets the loading screen breathe)
  function* build(g) {
    const ph = typeof hwPh == 'function' && hwPh(),
      rich = !ph && g.engine.q.drawDist > 0.6,
      W = g.world,
      M = W.mats.m,
      P = g.physics,
      RA = P.R,
      WD = P.world;
    const root = new THREE.Group();
    root.name = 'airport';
    const det = new THREE.Group();
    det.name = 'airport-detail';
    root.add(det);
    const glassT = new THREE.MeshStandardMaterial({
      color: 0xa9c3cf,
      roughness: 0.06,
      metalness: 0.1,
      transparent: true,
      opacity: 0.26,
      depthWrite: false,
      side: 2,
      envMapIntensity: 1.2,
    });
    W.setupMaterial(glassT);
    const fenceM = new THREE.MeshStandardMaterial({
      color: 0x80868b,
      roughness: 0.55,
      metalness: 0.4,
      transparent: true,
      opacity: 0.32,
      depthWrite: false,
      side: 2,
    });
    W.setupMaterial(fenceM);
    const paint = M.paint; // (not a clone: a cloned material loses its shader changes, and then plain paint is invisible)
    const light = new THREE.MeshBasicMaterial({
      vertexColors: true,
      toneMapped: false,
    });
    const panel = new THREE.MeshBasicMaterial({
      color: 0xfff6e6,
      toneMapped: false,
    });
    const CW = ph ? 512 : 1024,
      CH = CW / 2,
      cv = document.createElement('canvas');
    cv.width = CW;
    cv.height = CH;
    {
      const c = cv.getContext('2d'),
        k = CW / 1024;
      c.scale(k, k);
      const F = (t, x, y, sz, col, al = 'center', w = 900) => {
        c.fillStyle = col;
        c.font = `800 ${sz}px Inter, Arial, sans-serif`;
        c.textAlign = al;
        c.textBaseline = 'middle';
        c.fillText(t, x, y, w);
      };
      const plane = (x, y, s, col) => {
        c.save();
        c.translate(x, y);
        c.scale(s, s);
        c.fillStyle = col;
        c.beginPath();
        c.moveTo(0, -30);
        c.lineTo(4, -24);
        c.lineTo(4, -8);
        c.lineTo(30, 6);
        c.lineTo(30, 12);
        c.lineTo(4, 4);
        c.lineTo(3, 20);
        c.lineTo(11, 27);
        c.lineTo(11, 31);
        c.lineTo(0, 27);
        c.lineTo(-11, 31);
        c.lineTo(-11, 27);
        c.lineTo(-3, 20);
        c.lineTo(-4, 4);
        c.lineTo(-30, 12);
        c.lineTo(-30, 6);
        c.lineTo(-4, -8);
        c.lineTo(-4, -24);
        c.closePath();
        c.fill();
        c.restore();
      };
      c.fillStyle = '#1d4f91';
      c.fillRect(0, 0, 512, 192);
      c.strokeStyle = '#fff';
      c.lineWidth = 6;
      c.strokeRect(8, 8, 496, 176);
      plane(70, 70, 1.15, '#fff');
      F('SOLANA', 300, 62, 58, '#fff');
      F('AIRFIELD', 300, 124, 58, '#fff');
      c.fillStyle = '#fff';
      c.beginPath();
      c.moveTo(40, 150);
      c.lineTo(80, 128);
      c.lineTo(80, 142);
      c.lineTo(130, 142);
      c.lineTo(130, 158);
      c.lineTo(80, 158);
      c.lineTo(80, 172);
      c.closePath();
      c.fill();
      F('1 KM', 440, 160, 30, '#fff');
      c.fillStyle = '#0b0f14';
      c.fillRect(512, 0, 512, 192);
      F('DEPARTURES', 560, 22, 24, '#ffd24a', 'left');
      plane(536, 22, 0.42, '#ffd24a');
      const rows = [
        ['10:15', 'PALM KEY', 'S1 204', 'BOARDING'],
        ['10:40', 'ISLA VERDE', 'S1 318', 'ON TIME'],
        ['11:05', 'BAHIA ROJA', 'GA 71', 'ON TIME'],
        ['11:30', 'CAYO GRANDE', 'S1 422', 'DELAYED'],
        ['12:10', 'MARINA BAY', 'GA 12', 'ON TIME'],
      ];
      rows.forEach((r, i) => {
        const y = 58 + i * 28;
        c.fillStyle = i % 2 ? '#131a22' : '#0f151c';
        c.fillRect(516, y - 13, 504, 26);
        F(r[0], 522, y, 19, '#f4f1e8', 'left');
        F(r[1], 600, y, 19, '#f4f1e8', 'left');
        F(r[2], 790, y, 19, '#9fc2ff', 'left');
        F(r[3], 1016, y, 19, r[3] == 'DELAYED' ? '#ff7b5a' : '#7ee08a', 'right');
      });
      c.fillStyle = '#ecebe6';
      c.fillRect(0, 192, 1024, 128);
      plane(92, 256, 1.3, '#1d4f91');
      F('SOLANA AIRFIELD', 560, 258, 92, '#1b2b44', 'center', 820);
      for (let i = 0; i < 8; i++) {
        c.fillStyle = '#1d4f91';
        c.fillRect(i * 64 + 2, 322, 60, 60);
        F(String(i + 1), i * 64 + 32, 353, 44, '#fff');
      }
      c.fillStyle = '#1d4f91';
      c.fillRect(512, 320, 512, 64);
      F('CHECK-IN', 768, 353, 46, '#fff');
      for (let i = 0; i < 2; i++) {
        c.fillStyle = '#f4f2ec';
        c.fillRect(i * 128, 384, 128, 128);
        F(String(i + 1), i * 128 + 64, 452, 110, '#1b2b44');
      }
      for (let i = 0; i < 2; i++) {
        c.fillStyle = '#ffd24a';
        c.fillRect(256, 384 + i * 64, 256, 64);
        F('GATE A' + (i + 1), 384, 416 + i * 64, 40, '#111');
      }
      c.fillStyle = '#1d4f91';
      c.fillRect(512, 384, 256, 64);
      F('TERMINAL  ↑', 640, 416, 34, '#fff');
      c.fillStyle = '#5a3a22';
      c.fillRect(768, 384, 256, 64);
      F('CAFÉ', 896, 416, 42, '#ffe7c2');
      c.fillStyle = '#1d4f91';
      c.fillRect(512, 448, 512, 64);
      F('DEPARTURES  ·  ARRIVALS', 768, 480, 40, '#fff');
    }
    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    tex.needsUpdate = true;
    const sign = new THREE.MeshStandardMaterial({
      map: tex,
      emissiveMap: tex,
      emissive: 0xffffff,
      emissiveIntensity: 0.1,
      roughness: 0.6,
    });
    W.setupMaterial(sign);
    const board = new THREE.MeshBasicMaterial({
      map: tex,
      toneMapped: false,
    });
    const MATS = {
      grass: M.grass,
      road: M.asphalt,
      concrete: M.concrete,
      walk: M.sidewalk,
      curb: M.curb,
      paint,
      white: M.white,
      vcolor: M.vcolor,
      corrugated: M.corrugated,
      metal: M.metal,
      darkmetal: M.darkmetal,
      glass: M.glass,
      terrazzo: M.terrazzo,
      glassT,
      fence: fenceM,
      light,
      panel,
      sign,
      board,
    };
    const U = new ChunkedBuilder(400),
      UD = new ChunkedBuilder(400);
    let tgt = U;
    const G = (x, z, k) => tgt.get(x, z, k);
    // plain paint has its own mark in the uvs (see makeDecalMaterial): with positions in metres as uvs all lines on the airfield were invisible
    const rect = (k, x0, z0, x1, z1, y, c) =>
      k === 'paint'
        ? Q(k, [x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0], [0, 1, 0], c)
        : G((x0 + x1) / 2, (z0 + z1) / 2, k).hrect(Math.min(x0, x1), Math.min(z0, z1), Math.max(x0, x1), Math.max(z0, z1), y, c);
    const box = (k, x, y, z, w, h, d, c, bot) => G(x, z, k).box(x, y, z, w, h, d, c, !bot);
    const obox = (k, x, y, z, hw, hh, hd, yaw, c) => G(x, z, k).obox(x, y, z, hw, hh, hd, yaw, c);
    const wall = (k, x0, z0, x1, z1, y0, y1, c) => G((x0 + x1) / 2, (z0 + z1) / 2, k).wall(x0, z0, x1, z1, y0, y1, 0, c);
    const wall2 = (k, x0, z0, x1, z1, y0, y1, c, c2) => {
      wall(k, x0, z0, x1, z1, y0, y1, c);
      wall(k, x1, z1, x0, z0, y0, y1, c2 || c);
    };
    const Q = (k, a, b, cc, d, out, col) => {
      let n = [
        (b[1] - a[1]) * (d[2] - a[2]) - (b[2] - a[2]) * (d[1] - a[1]),
        (b[2] - a[2]) * (d[0] - a[0]) - (b[0] - a[0]) * (d[2] - a[2]),
        (b[0] - a[0]) * (d[1] - a[1]) - (b[1] - a[1]) * (d[0] - a[0]),
      ];
      if (out && n[0] * out[0] + n[1] * out[1] + n[2] * out[2] < 0) {
        let t = b;
        b = d;
        d = t;
      }
      const ay = Math.abs(n[1]) > Math.max(Math.abs(n[0]), Math.abs(n[2])),
        ax = Math.abs(n[0]) > Math.abs(n[2]);
      const u = p => (ay ? [p[0], -p[2]] : ax ? [p[2], p[1]] : [p[0], p[1]]);
      const uu = k === 'paint' ? PAINT_UV : [...u(a), ...u(b), ...u(cc), ...u(d)];
      G((a[0] + cc[0]) / 2, (a[2] + cc[2]) / 2, k).quad(a, b, cc, d, uu, col);
    };
    const SQ = (k, x, y, z, w, h, yaw, ax, ay, aw, ah) => {
      const s = Math.sin(yaw),
        c = Math.cos(yaw),
        rx = c,
        rz = -s;
      const hw = w / 2,
        hh = h / 2;
      const p = (u, v) => [x + rx * u + s * 0.005, y + v, z + rz * u + c * 0.005];
      const u0 = ax / 1024,
        u1 = (ax + aw) / 1024,
        v1 = 1 - ay / 512,
        v0 = 1 - (ay + ah) / 512;
      G(x, z, k).quad(p(-hw, -hh), p(hw, -hh), p(hw, hh), p(-hw, hh), [u0, v0, u1, v0, u1, v1, u0, v1]);
    };
    const prism = (k, x, z, r, y0, y1, n, c, cap = true, rot = 0) => {
      const b = G(x, z, k);
      for (let i = 0; i < n; i++) {
        const a0 = rot + (i / n) * Math.PI * 2,
          a1 = rot + ((i + 1) / n) * Math.PI * 2;
        b.wall(x + Math.cos(a1) * r, z + Math.sin(a1) * r, x + Math.cos(a0) * r, z + Math.sin(a0) * r, y0, y1, i * r, c);
      }
      if (cap) {
        const o = b.vc;
        b.vert(x, y1, z, 0, 1, 0, x, -z, c);
        for (let i = 0; i <= n; i++) {
          const a = rot + (i / n) * Math.PI * 2;
          b.vert(x + Math.cos(a) * r, y1, z + Math.sin(a) * r, 0, 1, 0, x + Math.cos(a) * r, -(z + Math.sin(a) * r), c);
        }
        for (let i = 0; i < n; i++) {
          b.tri(o, o + i + 2, o + i + 1);
        }
      }
    };
    const disc = (k, x, z, r, y, n, c, down) => {
      const b = G(x, z, k),
        o = b.vc;
      b.vert(x, y, z, 0, down ? -1 : 1, 0, x, -z, c);
      for (let i = 0; i <= n; i++) {
        const a = (i / n) * Math.PI * 2;
        b.vert(x + Math.cos(a) * r, y, z + Math.sin(a) * r, 0, down ? -1 : 1, 0, x + Math.cos(a) * r, -(z + Math.sin(a) * r), c);
      }
      for (let i = 0; i < n; i++) {
        if (down) {
          b.tri(o, o + i + 1, o + i + 2);
        } else {
          b.tri(o, o + i + 2, o + i + 1);
        }
      }
    };
    const ring = (k, x, z, r0, r1, y, n, c) => {
      for (let i = 0; i < n; i++) {
        const a0 = (i / n) * Math.PI * 2,
          a1 = ((i + 1) / n) * Math.PI * 2;
        Q(
          k,
          [x + Math.cos(a0) * r0, y, z + Math.sin(a0) * r0],
          [x + Math.cos(a1) * r0, y, z + Math.sin(a1) * r0],
          [x + Math.cos(a1) * r1, y, z + Math.sin(a1) * r1],
          [x + Math.cos(a0) * r1, y, z + Math.sin(a0) * r1],
          [0, 1, 0],
          c,
        );
      }
    };
    const CL = [],
      SG = membership(GROUPS.STATIC, 65535),
      CARW = membership(GROUPS.STATIC, GROUPS.CAR);
    const col = (x, y, z, hx, hy, hz, kind = 'building', yaw = 0, grp = SG, fr = 0.6, q) =>
      CL.push({
        x,
        y,
        z,
        hx,
        hy,
        hz,
        kind,
        yaw,
        grp,
        fr,
        q,
      });
    const cyl = (x, y, z, r, hy, kind = 'pole') =>
      CL.push({
        x,
        y,
        z,
        r,
        hy,
        kind,
        cyl: 1,
        grp: SG,
        fr: 0.6,
      });
    const bcol = (x0, y0, z0, x1, y1, z1, kind) =>
      col((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, Math.abs(x1 - x0) / 2, Math.abs(y1 - y0) / 2, Math.abs(z1 - z0) / 2, kind);
    const segcol = (x0, z0, x1, z1, y0, y1, th, kind) => {
      const L = Math.hypot(x1 - x0, z1 - z0);
      col((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, L / 2, (y1 - y0) / 2, th / 2, kind, Math.atan2(-(z1 - z0), x1 - x0));
    };
    const PY = Y + 0.015; // paint height
    const WH = [0.88, 0.88, 0.86],
      YE = [0.95, 0.74, 0.12],
      RD = [0.78, 0.16, 0.12],
      BK = [0.08, 0.08, 0.08];
    const paved = [];
    const pv = (k, x0, z0, x1, z1, y = Y) => {
      paved.push([x0, z0, x1, z1]);
      rect(k, x0, z0, x1, z1, y);
    };
    pv('road', RW.x0 - 40, -142.5, RW.x1 + 30, -97.5); // runway incl. blast pads
    pv('road', TW.x0, TW.z - 9, TW.x1, TW.z + 9);
    for (const c of A.connectors) {
      pv('road', c.x - 9, c.z0, c.x + 9, c.z1);
    }
    pv('concrete', APR.x0, APR.z0, APR.x1, APR.z1);
    for (const h of HANG) {
      pv('concrete', h.x - h.w / 2, h.z0, h.x + h.w / 2, h.z1);
    }
    pv('concrete', -964, 52, -958, 58);
    pv('road', -922, 52, -868, 58);
    pv('road', -922, 58, -824, 112);
    pv('road', -824, -86, -800, -74);
    pv('road', -824, -74, -812, 112);
    pv('terrazzo', TER.x0, TER.z0, TER.x1, TER.z1, Y + 0.004);
    pv('walk', -832, TER.z0, -824, TER.z1, 0.15);
    pv('walk', -868, -22, -824, -16, 0.15); // path along the terminal's south end
    pv('concrete', TWR.x - 8, TWR.z - 8, TWR.x + 8, TWR.z + 8);
    pv('concrete', T2.ax0, T2.az0, T2.ax1, T2.z0); // apron of the big terminal (the building itself: west/terminal.js)
    pv('road', -1424, 108, -1412, LAND.z1);
    paved.push([T2.x0, T2.z0, T2.x1, LAND.z1], [-898, 112, -886, LAND.z1]);
    {
      const xs = new Set([LAND.x0, LAND.x1]),
        zs = new Set([LAND.z0, LAND.z1]);
      for (const p of paved) {
        xs.add(p[0]);
        xs.add(p[2]);
        zs.add(p[1]);
        zs.add(p[3]);
      }
      const X = [...xs].filter(x => x >= LAND.x0 && x <= LAND.x1).sort((a, b) => a - b),
        Z = [...zs].filter(z => z >= LAND.z0 && z <= LAND.z1).sort((a, b) => a - b);
      for (let j = 0; j < Z.length - 1; j++) {
        let run = null;
        const zc = (Z[j] + Z[j + 1]) / 2;
        for (let i = 0; i <= X.length - 1; i++) {
          const ok =
            i < X.length - 1 &&
            (() => {
              const xc = (X[i] + X[i + 1]) / 2;
              return !paved.some(p => xc > p[0] && xc < p[2] && zc > p[1] && zc < p[3]);
            })();
          if (ok && run === null) {
            run = X[i];
          }
          if ((!ok || X[i + 1] - run > 200) && run !== null) {
            const xe = X[i];
            for (let a = run; a < xe - 0.01; a += 200) {
              rect('grass', a, Z[j], Math.min(a + 200, xe), Z[j + 1], Y);
            }
            run = ok ? X[i] : null;
          }
        }
      }
    }
    for (const [x0, z0, x1, z1] of [
      [-832, TER.z0, -824, TER.z1],
      [-868, -22, -824, -16],
    ]) {
      wall('curb', x1, z1, x1, z0, Y, 0.15);
      wall('curb', x0, z0, x1, z0, Y, 0.15);
      wall('curb', x1, z1, x0, z1, Y, 0.15);
    }
    col(-828, 0.05, 20, 4, 0.1, 36, 'curb');
    col(-846, 0.05, -19, 22, 0.1, 3, 'curb');
    {
      const d = 6,
        yb = -2.4;
      Q('concrete', [LAND.x0, Y, LAND.z0], [LAND.x0, Y, LAND.z1], [LAND.x0 - d, yb, LAND.z1 + d], [LAND.x0 - d, yb, LAND.z0 - d], [-1, 1, 0]);
      Q('concrete', [CROSS.x0, Y, LAND.z1], [LAND.x1, Y, LAND.z1], [LAND.x1, yb, LAND.z1 + d], [CROSS.x0, yb, LAND.z1 + d], [0, 1, 1]); // north end of the canal
      for (let x = LAND.x0; x < LAND.x1; x += 200) {
        const xe = Math.min(x + 200, LAND.x1),
          xa = x === LAND.x0 ? LAND.x0 - d : x;
        Q('concrete', [x, Y, LAND.z0], [xe, Y, LAND.z0], [xe, yb, LAND.z0 - d], [xa, yb, LAND.z0 - d], [0, 1, -1]);
      }
      if (rich) {
        const r = R1(411);
        tgt = UD;
        for (let i = 0; i < 150; i++) {
          const side = (r() * 3) | 0,
            t = r();
          let x, z;
          if (side === 0) {
            x = LAND.x0 - 2 - r() * 3;
            z = LAND.z0 + t * (LAND.z1 - LAND.z0);
          } else {
            x = side === 1 ? CROSS.x0 + 2 + t * 60 : LAND.x0 + t * (LAND.x1 - LAND.x0 - 6);
            z = side === 1 ? LAND.z1 + 2 + r() * 3 : LAND.z0 - 2 - r() * 3;
          }
          const s = 0.6 + r() * 1.1,
            gc = 0.45 + r() * 0.2;
          prism('vcolor', x, z, s, -1.6, -1.6 + s * (0.9 + r() * 0.7), 5 + ((r() * 3) | 0), [gc, gc * 0.97, gc * 0.92], true, r() * 6);
        }
        tgt = U;
      }
    }
    const SL = [];
    {
      const hx = (LAND.x1 - LAND.x0) / 2,
        hz = (LAND.z1 - LAND.z0) / 2;
      SL.push({
        d: RA.ColliderDesc.cuboid(hx, 0.5, hz)
          .setTranslation(LAND.x0 + hx, Y - 0.5, LAND.z0 + hz)
          .setFriction(1),
        kind: 'ground',
      });
      const v = new Float32Array([
          -744.5,
          0,
          -86,
          -746,
          0.15,
          -86,
          -746,
          0.15,
          -74,
          -744.5,
          0,
          -74,
          -800,
          0.15,
          -86,
          -806,
          Y,
          -86,
          -806,
          Y,
          -74,
          -800,
          0.15,
          -74,
        ]),
        ix = new Uint32Array([0, 2, 1, 0, 3, 2, 4, 6, 5, 4, 7, 6]);
      SL.push({
        d: RA.ColliderDesc.trimesh(v, ix).setFriction(1),
        kind: 'curb',
      });
      const w = (x, z, hx, hz) =>
        SL.push({
          d: RA.ColliderDesc.cuboid(hx, 4.75, hz).setTranslation(x, -2.25, z).setCollisionGroups(CARW),
          kind: null,
          car: 1,
        });
      w(LAND.x0 - 1, (LAND.z0 + LAND.z1) / 2, 1, hz + 2);
      w((CROSS.x0 + LAND.x1) / 2, LAND.z1 + 1, (LAND.x1 - CROSS.x0) / 2, 1);
      w((LAND.x0 + LAND.x1) / 2, LAND.z0 - 1, hx, 1);
      let old = null;
      WD.forEachCollider(c => {
        if (old) {
          return;
        }
        const t = c.translation();
        if (Math.abs(t.x - (MAP.x0 - 1.5)) < 0.01 && Math.abs(t.z) < 0.01 && Math.abs(t.y + 2.25) < 0.01 && c.collisionGroups() === CARW) {
          old = c;
        }
      });
      if (old) {
        const he = old.halfExtents(),
          z0 = -he.z,
          z1 = he.z;
        P.handles.delete(old.handle);
        WD.removeCollider(old, false);
        w(MAP.x0 - 1.5, (z0 + LAND.z0) / 2, 1, (LAND.z0 - z0) / 2);
        for (const [a, b] of [[LAND.z1, CROSS.z - 6.2], [CROSS.z + 6.2, z1]]) w(MAP.x0 - 1.5, (a + b) / 2, 1, (b - a) / 2); // between them: the bridge to Isla Brava
      }
    }
    {
      rect('road', -800, -86, -746, -74, 0.162);
      Q('road', [-744.5, 0.004, -86], [-744.5, 0.004, -74], [-746, 0.162, -74], [-746, 0.162, -86], [0, 1, 0]);
      Q('road', [-800, 0.162, -86], [-800, 0.162, -74], [-806, Y + 0.002, -74], [-806, Y + 0.002, -86], [0, 1, 0]);
      const ln = (x0, z0, x1, z1, w, c, y = PY, dash = 0, gap = 0) => {
        const L = Math.hypot(x1 - x0, z1 - z0),
          ux = (x1 - x0) / L,
          uz = (z1 - z0) / L,
          nx = (-uz * w) / 2,
          nz = (ux * w) / 2;
        const st = dash ? dash + gap : L;
        for (let s = 0; s < L - 0.01; s += st) {
          const e = Math.min(L, s + (dash || L));
          const a = [x0 + ux * s, z0 + uz * s],
            b = [x0 + ux * e, z0 + uz * e];
          Q('paint', [a[0] - nx, y, a[1] - nz], [b[0] - nx, y, b[1] - nz], [b[0] + nx, y, b[1] + nz], [a[0] + nx, y, a[1] + nz], [0, 1, 0], c);
        }
      };
      A._ln = ln;
      for (const o of [-0.13, 0.13]) {
        ln(-746.5, -80 + o, -800, -80 + o, 0.11, YE, 0.174);
        ln(-806, -80 + o, -818 + o, -80 + o, 0.11, YE);
        ln(-818 + o, -80 + o, -818 + o, 108, 0.11, YE);
      }
      for (const o of [-5.6, 5.6]) {
        ln(-746.5, -80 + o, -800, -80 + o, 0.12, WH, 0.174);
      }
      ln(-806, -85.6, -823.6, -85.6, 0.12, WH);
      ln(-823.6, -85.6, -823.6, -16, 0.12, WH);
      ln(-812.4, -74.4, -812.4, 108, 0.12, WH);
      ln(-806, -74.4, -812.4, -74.4, 0.12, WH);
      for (let z = -12; z < 54; z += 2.2) {
        ln(-823.4, z, -821.6, z + 1.4, 0.25, WH);
      }
      for (let i = 0; i <= 12; i++) {
        const x = -863 + i * 2.7;
        ln(x, 80, x, 85, 0.12, WH);
        ln(x, 85, x, 90, 0.12, WH);
      }
      ln(-863, 85, -830.6, 85, 0.15, WH);
      const sp = g.traffic && g.traffic.parkedSpots;
      if (sp) {
        for (let i = 0; i < 12; i++) {
          const x = -863 + i * 2.7 + 1.35;
          sp.push(
            {
              x,
              z: 82.4,
              yaw: 0,
              used: null,
              lot: true,
            },
            {
              x,
              z: 87.6,
              yaw: Math.PI,
              used: null,
              lot: true,
            },
          );
        }
      }
      for (let i = 0; i < 12; i++) {
        const x = -863 + i * 2.7 + 1.35;
        box('concrete', x, Y + 0.06, 80.5, 1.6, 0.12, 0.2);
        box('concrete', x, Y + 0.06, 89.5, 1.6, 0.12, 0.2);
      }
    }
    const ln = A._ln;
    delete A._ln;
    {
      const z = RW.z;
      for (const s of [-1, 1]) {
        ln(RW.x0, z + s * 21.85, RW.x1, z + s * 21.85, 0.9, WH);
      }
      for (const [xa, dir] of [
        [RW.x0, 1],
        [RW.x1, -1],
      ]) {
        ln(xa + dir * 0.2, z - 21, xa + dir * 0.2, z + 21, 1.6, WH); // threshold bar
        for (let k = 0; k < 5; k++) {
          for (const s of [-1, 1]) {
            const zz = z + s * (2.7 + 3.6 * k);
            ln(xa + dir * 4, zz, xa + dir * 34, zz, 1.8, WH);
          }
        }
        for (const s of [-1, 1]) {
          ln(xa + dir * 120, z + s * 5.5, xa + dir * 150, z + s * 5.5, 4, WH);
        } // aiming point
        for (const s of [-1, 1]) {
          for (const o of [3, 5.4]) {
            ln(xa + dir * 80, z + s * o, xa + dir * 95, z + s * o, 1.2, WH);
          }
        } // touchdown zone
        const bl = dir > 0 ? 40 : 30;
        for (let c = 8; c < bl; c += 10) {
          for (const s of [-1, 1]) {
            ln(xa - dir * c, z, xa - dir * (c + 8), z + s * 16, 1.2, YE);
          }
        }
      }
      for (let x = RW.x0 + 60; x < RW.x1 - 60; x += 40) {
        ln(x, z, Math.min(x + 24, RW.x1 - 60), z, 0.9, WH);
      }
      const D = {
        0: ['111', '101', '101', '101', '111'],
        9: ['111', '101', '111', '001', '111'],
        2: ['111', '001', '111', '100', '111'],
        7: ['111', '001', '001', '010', '010'],
      };
      const digits = (str, xb, dir) => {
        const ch = 2.6,
          cw = 1.6,
          gap = 3;
        const tw = 2 * 3 * cw + gap;
        const right = dir > 0 ? 1 : -1;
        [...str].forEach((d, k) => {
          const rows = D[d];
          for (let r = 0; r < 5; r++) {
            for (let c = 0; c < 3; c++) {
              if (rows[r][c] !== '1') {
                continue;
              }
              const xa = xb + dir * (4 - r) * ch,
                xb2 = xb + dir * (5 - r) * ch;
              const zl = z - (right * tw) / 2 + right * (k * (3 * cw + gap) + c * cw),
                zr = zl + right * cw;
              rect('paint', Math.min(xa, xb2), Math.min(zl, zr), Math.max(xa, xb2), Math.max(zl, zr), PY, WH);
            }
          }
        });
      };
      digits('09', RW.x0 + 42, 1);
      digits('27', RW.x1 - 42, -1);
      ln(TW.x0 + 9, TW.z, TW.x1, TW.z, 0.3, YE);
      for (const c of A.connectors) {
        ln(c.x, TW.z, c.x, c.z0 + 1, 0.3, YE);
        for (const [o, da] of [
          [0, 0],
          [0.6, 0],
          [1.4, 1],
          [2, 1],
        ]) {
          ln(c.x - 8.5, -79 - o, c.x + 8.5, -79 - o, 0.25, YE, PY, da ? 1 : 0, da ? 0.9 : 0);
        }
      }
      for (const s of A.stands) {
        ln(s.x, TW.z, s.x, s.z + 2, 0.3, YE);
        ln(s.x - 3, s.z + 3, s.x + 3, s.z + 3, 0.5, YE);
      }
      for (const h of HANG) {
        ln(h.x, TW.z, h.x, h.z0 - 1, 0.3, YE);
      }
      ln(-874, APR.z0, -874, APR.z1, 0.25, RD);
      ln(APR.x0 + 1, APR.z1 - 1, -922, APR.z1 - 1, 0.25, RD);
      for (const p of PADS) {
        const r = p.r;
        ln(p.x - r, p.z - r, p.x + r, p.z - r, 0.5, WH);
        ln(p.x + r, p.z - r, p.x + r, p.z + r, 0.5, WH);
        ln(p.x + r, p.z + r, p.x - r, p.z + r, 0.5, WH);
        ln(p.x - r, p.z + r, p.x - r, p.z - r, 0.5, WH);
        ring('paint', p.x, p.z, 5, 5.5, PY, 28, YE);
        ln(p.x - 2.25, p.z - 1.6, p.x + 2.25, p.z - 1.6, 0.8, WH);
        ln(p.x - 2.25, p.z + 1.6, p.x + 2.25, p.z + 1.6, 0.8, WH);
        ln(p.x, p.z - 1.6, p.x, p.z + 1.6, 0.8, WH);
      }
    }
    {
      const { x0, x1, z0, z1, h } = TER,
        ex = 0.15;
      const doorsE = [2, 20, 38],
        doorsW = [8, 32],
        dw = 4,
        dh = 3.2;
      const facade = (x, doors, out) => {
        let z = z0;
        const segs = [];
        for (const d of [...doors, 1e9]) {
          const za = Math.min(d - dw / 2, z1);
          if (za > z) {
            segs.push([z, za]);
          }
          z = d + dw / 2;
          if (z >= z1) {
            break;
          }
        }
        for (const [a, b] of segs) {
          Q('glassT', [x, Y, a], [x, Y, b], [x, h, b], [x, h, a], [out, 0, 0]);
          col(x, h / 2, (a + b) / 2, 0.15, h / 2, (b - a) / 2);
        }
        for (const d of doors) {
          Q('glassT', [x, dh, d - dw / 2], [x, dh, d + dw / 2], [x, h, d + dw / 2], [x, h, d - dw / 2], [out, 0, 0]);
          col(x, (dh + h) / 2, d, 0.15, (h - dh) / 2, dw / 2);
          box('darkmetal', x, dh + 0.08, d, 0.3, 0.16, dw + 0.3);
          for (const s of [-1, 1]) {
            box('darkmetal', x, dh / 2, d + s * (dw / 2 + 0.08), 0.3, dh, 0.16);
          }
        }
        for (let zz = z0; zz <= z1 + 0.01; zz += 3) {
          if (doors.some(d => Math.abs(zz - d) < dw / 2 + 0.1)) {
            continue;
          }
          box('darkmetal', x, h / 2, zz, 0.22, h, 0.12);
        }
        for (const yy of [dh, 6.4]) {
          for (const [a, b] of segs) {
            box('darkmetal', x, yy, (a + b) / 2, 0.2, 0.1, b - a);
          }
        }
        box('darkmetal', x, Y + 0.1, (z0 + z1) / 2, 0.3, 0.2, z1 - z0);
      };
      facade(x1, doorsE, 1);
      facade(x0, doorsW, -1);
      for (const z of [z0, z1]) {
        box('white', (x0 + x1) / 2, 2.6, z, x1 - x0, 5.2, 0.4);
        box('white', (x0 + x1) / 2, 9.05, z, x1 - x0, 0.9, 0.4);
        const s = z === z0 ? -1 : 1;
        Q('glassT', [x0, 5.2, z + s * 0.21], [x1, 5.2, z + s * 0.21], [x1, 8.6, z + s * 0.21], [x0, 8.6, z + s * 0.21], [0, 0, s]);
        for (let xx = x0 + 3; xx < x1; xx += 3) {
          box('darkmetal', xx, 6.9, z, 0.12, 3.4, 0.45);
        }
        col((x0 + x1) / 2, h / 2, z, (x1 - x0) / 2, h / 2, 0.2);
      }
      box('white', (x0 + x1) / 2, h + 0.3, (z0 + z1) / 2, x1 - x0 + 2, 0.6, z1 - z0 + 2, null, 1);
      rect('concrete', x0 - 0.6, z0 - 0.6, x1 + 0.6, z1 + 0.6, h + 0.62);
      for (const [a, b, c, d] of [
        [x0 - 1, z0 - 1, x1 + 1, z0 - 1],
        [x1 + 1, z0 - 1, x1 + 1, z1 + 1],
        [x1 + 1, z1 + 1, x0 - 1, z1 + 1],
        [x0 - 1, z1 + 1, x0 - 1, z0 - 1],
      ]) {
        wall2('white', a, b, c, d, h + 0.6, h + 1.4);
        rect('white', Math.min(a, c) - 0.2, Math.min(b, d) - 0.2, Math.max(a, c) + 0.2, Math.max(b, d) + 0.2, h + 1.4);
      }
      col((x0 + x1) / 2, h + 0.3, (z0 + z1) / 2, (x1 - x0) / 2 + 1, 0.3, (z1 - z0) / 2 + 1, 'building');
      for (const [px, pz, w, d] of [
        [-856, 10, 6, 4],
        [-845, 34, 4, 4],
        [-850, -6, 3, 3],
      ]) {
        box('metal', px, h + 1.6, pz, w, 2, d);
        col(px, h + 1.6, pz, w / 2, 1, d / 2);
      }
      {
        const b = G((x0 + x1) / 2, (z0 + z1) / 2, 'white');
        b.hrect(x0, z0, x1, z1, h - 0.01, null, true);
      }
      SQ('sign', x1 + 1.02, h + 1, (z0 + z1) / 2 - 6, 30, 3.75, Math.PI / 2, 0, 192, 1024, 128);
      SQ('sign', x0 - 1.02, h + 1, (z0 + z1) / 2, 30, 3.75, -Math.PI / 2, 0, 192, 1024, 128);
      box('white', x1 + 4, 5.4, (z0 + z1) / 2, 8.4, 0.35, z1 - z0 - 4);
      col(x1 + 4, 5.4, (z0 + z1) / 2, 4.2, 0.18, (z1 - z0) / 2 - 2);
      for (let z = z0 + 4; z < z1 - 2; z += 12) {
        box('darkmetal', x1 + 7.6, 2.7, z, 0.25, 5.3, 0.25);
        cyl(x1 + 7.6, 2.7, z, 0.18, 2.7);
      }
      SQ('sign', x1 + 8.22, 4.85, (z0 + z1) / 2, 10, 1.25, Math.PI / 2, 512, 448, 512, 64);
      tgt = UD;
      for (const cx of [-858, -840]) {
        for (let z = z0 + 6; z < z1 - 2; z += 12) {
          if (cx === -840 && false) {
            continue;
          }
          prism('white', cx, z, 0.38, Y, h, 8, null, false);
          cyl(cx, h / 2, z, 0.38, h / 2, 'building');
        }
      }
      for (let i = 0; i < 8; i++) {
        const z = 25.25 + i * 3;
        box('vcolor', -845.3, 0.55, z, 1.4, 1.05, 2.2, [0.9, 0.88, 0.84]);
        box('darkmetal', -845.3, 1.09, z, 1.45, 0.04, 2.25);
        box('darkmetal', -846.4, 0.25, z + 1.5, 1, 0.45, 0.8);
        SQ('sign', -848.6, 2.75, z, 0.7, 0.7, Math.PI / 2, i * 64 + 2, 322, 60, 60);
      }
      box('vcolor', -849, 1.8, 36, 0.4, 3.6, 26, [0.12, 0.43, 0.5]);
      SQ('sign', -848.78, 3.95, 36, 7, 0.875, Math.PI / 2, 512, 320, 512, 64);
      col(-845.3, 0.55, 35.75, 0.7, 0.55, 12);
      col(-849, 1.8, 36, 0.2, 1.8, 13);
      const seatRow = (x, za, zb) => {
        const n = Math.floor((zb - za) / 0.62);
        box('metal', x, 0.3, (za + zb) / 2, 0.12, 0.08, zb - za);
        for (let z = za + 1; z < zb; z += 2.4) {
          box('metal', x, 0.15, z, 0.5, 0.3, 0.08);
        }
        for (const s of [-1, 1]) {
          for (let i = 0; i < n; i++) {
            const z = za + 0.31 + i * 0.62;
            box('vcolor', x + s * 0.33, 0.44, z, 0.52, 0.08, 0.52, [0.13, 0.32, 0.58]);
            obox('vcolor', x + s * 0.06, 0.78, z, 0.03, 0.3, 0.25, 0, [0.11, 0.28, 0.52]);
            if (i % 2 === 0) {
              box('metal', x + s * 0.33, 0.6, z - 0.31, 0.5, 0.04, 0.05);
            }
          }
        }
        col(x, 0.5, (za + zb) / 2, 0.65, 0.5, (zb - za) / 2);
      };
      seatRow(-862.5, -12, 12);
      seatRow(-853, -12, 12);
      seatRow(-862.5, 40, 48);
      for (const z of [30.6, 33.4]) {
        box('metal', -861.5, 1.1, z - 0.5, 0.5, 2.2, 0.12);
        box('metal', -861.5, 1.1, z + 0.5, 0.5, 2.2, 0.12);
        box('metal', -861.5, 2.25, z, 0.5, 0.15, 1.12);
        col(-861.5, 1.1, z - 0.5, 0.25, 1.1, 0.06, 'pole');
        col(-861.5, 1.1, z + 0.5, 0.25, 1.1, 0.06, 'pole');
      }
      box('vcolor', -861.2, 0.65, 27.8, 2, 1.3, 1.2, [0.78, 0.8, 0.82]);
      box('darkmetal', -861.2, 0.72, 27.8, 5, 0.06, 0.7);
      col(-861.2, 0.65, 27.8, 2.5, 0.65, 0.6);
      box('darkmetal', -839, 3.1, 11, 0.3, 2.4, 4.6);
      for (const s of [-1, 1]) {
        box('darkmetal', -839, 0.95, 11 + s * 1.9, 0.15, 1.9, 0.15);
      }
      SQ('board', -838.84, 3.1, 11, 4.4, 1.65, Math.PI / 2, 512, 0, 512, 192);
      SQ('board', -839.16, 3.1, 11, 4.4, 1.65, -Math.PI / 2, 512, 0, 512, 192);
      col(-839, 2.1, 11, 0.15, 2.1, 2.3);
      box('vcolor', -861.5, 0.55, 51, 5, 1.1, 0.9, [0.45, 0.29, 0.18]);
      box('vcolor', -861.5, 1.12, 51, 5.1, 0.05, 1, [0.9, 0.87, 0.8]);
      col(-861.5, 0.55, 51, 2.5, 0.55, 0.45);
      SQ('sign', -861.5, 3.2, 55.78, 4, 1, Math.PI, 768, 384, 256, 64);
      for (const [tx, tz] of [
        [-856, 47],
        [-853, 51],
        [-856, 52.5],
      ]) {
        prism('metal', tx, tz, 0.06, Y, 0.72, 6, null, false);
        disc('vcolor', tx, tz, 0.42, 0.74, 12, [0.92, 0.92, 0.9]);
        cyl(tx, 0.37, tz, 0.42, 0.37, 'pole');
      }
      for (const [z, i] of [
        [8, 0],
        [32, 1],
      ]) {
        SQ('sign', x0 + 0.2, 4.1, z, 2.4, 0.6, Math.PI / 2, 256, 384 + i * 64, 256, 64);
        SQ('sign', x0 - 0.2, 4.1, z, 2.4, 0.6, -Math.PI / 2, 256, 384 + i * 64, 256, 64);
      }
      for (const [px, pz] of [
        [-836, -10],
        [-836, 50],
        [-866, -13],
        [-866, 53],
      ]) {
        box('vcolor', px, 0.4, pz, 1.2, 0.7, 1.2, [0.32, 0.3, 0.28]);
        prism('vcolor', px, pz, 0.5, 0.75, 1.9, 7, [0.2, 0.42, 0.18]);
        col(px, 0.6, pz, 0.6, 0.6, 0.6);
      }
      for (let x = x0 + 4; x < x1 - 1; x += 6) {
        for (let z = z0 + 4; z < z1 - 1; z += 6) {
          const b = G(x, z, 'panel');
          b.hrect(x - 0.7, z - 0.7, x + 0.7, z + 0.7, h - 0.04, null, true);
        }
      }
      tgt = U;
    }
    const RR = (18 * 18 + 25) / 10,
      archY = (h, x) => 8 + 5 - RR + Math.sqrt(RR * RR - (x - h.x) * (x - h.x));
    yield;
    HANG.forEach((hg, hi) => {
      const x0 = hg.x - 18,
        x1 = hg.x + 18,
        z0 = hg.z0,
        z1 = hg.z1,
        N = 10,
        OUT = [0.74, 0.77, 0.8],
        IN = [0.55, 0.58, 0.6],
        RF = [0.63, 0.66, 0.69];
      const ax = [];
      for (let i = 0; i <= N; i++) {
        const x = x0 + (36 * i) / N;
        ax.push([x, archY(hg, x)]);
      }
      for (let i = 0; i < N; i++) {
        const [xa, ya] = ax[i],
          [xb, yb] = ax[i + 1];
        Q('corrugated', [xa, ya, z0 - 1], [xb, yb, z0 - 1], [xb, yb, z1 + 0.6], [xa, ya, z1 + 0.6], [0, 1, 0], RF);
        Q('corrugated', [xa, ya - 0.05, z0 - 1], [xb, yb - 0.05, z0 - 1], [xb, yb - 0.05, z1 + 0.6], [xa, ya - 0.05, z1 + 0.6], [0, -1, 0], IN);
        const L = Math.hypot(xb - xa, yb - ya);
        col((xa + xb) / 2, (ya + yb) / 2, (z0 + z1) / 2, L / 2, 0.15, (z1 - z0) / 2 + 0.8, 'building', 0, SG, 0.6, {
          x: 0,
          y: 0,
          z: Math.sin(Math.atan2(yb - ya, xb - xa) / 2),
          w: Math.cos(Math.atan2(yb - ya, xb - xa) / 2),
        });
        Q('corrugated', [xa, 0, z1], [xb, 0, z1], [xb, yb, z1], [xa, ya, z1], [0, 0, 1], OUT);
        Q('corrugated', [xa, Y, z1 - 0.05], [xb, Y, z1 - 0.05], [xb, yb, z1 - 0.05], [xa, ya, z1 - 0.05], [0, 0, -1], IN);
        Q('corrugated', [xa, 7.2, z0], [xb, 7.2, z0], [xb, yb, z0], [xa, ya, z0], [0, 0, -1], OUT);
        Q('corrugated', [xa, 7.2, z0 + 0.05], [xb, 7.2, z0 + 0.05], [xb, yb, z0 + 0.05], [xa, ya, z0 + 0.05], [0, 0, 1], IN);
      }
      for (const x of [x0, x1]) {
        const s = x === x0 ? -1 : 1;
        Q('corrugated', [x, 0, z0], [x, 0, z1], [x, 8, z1], [x, 8, z0], [s, 0, 0], OUT);
        Q('corrugated', [x - s * 0.05, Y, z0], [x - s * 0.05, Y, z1], [x - s * 0.05, 8, z1], [x - s * 0.05, 8, z0], [-s, 0, 0], IN);
        col(x, 4, (z0 + z1) / 2, 0.15, 4, (z1 - z0) / 2);
      }
      col(hg.x, 6, z1, 18, 6, 0.15);
      col(hg.x, 9.8, z0, 16.8, 2.6, 0.15);
      for (const s of [-1, 1]) {
        box('white', hg.x + s * 17.39, 3.6, z0, 1.18, 7.2, 0.5);
        col(hg.x + s * 17.4, 3.6, z0, 0.6, 3.6, 0.25);
      }
      box('darkmetal', hg.x, 7.35, z0 - 0.1, 35.96, 0.3, 0.5);
      box('darkmetal', hg.x, Y + 0.02, z0, 34, 0.04, 0.3);
      SQ('sign', hg.x, 10.6, z0 - 0.06, 3.2, 3.2, Math.PI, hi * 128, 384, 128, 128);
      tgt = UD;
      for (const zz of [z0 + 9, z0 + 18, z0 + 27]) {
        for (let i = 0; i < N; i++) {
          const [xa, ya] = ax[i],
            [xb, yb] = ax[i + 1];
          Q('darkmetal', [xa, ya - 0.45, zz - 0.12], [xb, yb - 0.45, zz - 0.12], [xb, yb - 0.1, zz - 0.12], [xa, ya - 0.1, zz - 0.12], [0, 0, -1]);
          Q('darkmetal', [xa, ya - 0.45, zz + 0.12], [xb, yb - 0.45, zz + 0.12], [xb, yb - 0.1, zz + 0.12], [xa, ya - 0.1, zz + 0.12], [0, 0, 1]);
        }
        box('darkmetal', hg.x, 8.2, zz, 36, 0.12, 0.12);
      }
      for (const zz of [z0 + 6, z0 + 18, z0 + 30]) {
        box('light', hg.x, 11.2, zz, 6, 0.12, 0.3, [1, 0.96, 0.85]);
      }
      box('light', hg.x, 13.25, (z0 + z1) / 2, 0.3, 0.3, 0.3, [1, 0.15, 0.1]);
      box('vcolor', hg.x - 12, 0.75, z1 - 6, 2.2, 1.1, 3.4, [0.95, 0.75, 0.12]);
      box('vcolor', hg.x - 12, 1.6, z1 - 5, 1.6, 0.7, 1.4, [0.15, 0.15, 0.16]);
      col(hg.x - 12, 0.9, z1 - 6, 1.1, 0.9, 1.7);
      box('vcolor', hg.x + 14, 0.55, z1 - 4, 1.2, 1.1, 0.7, [0.75, 0.12, 0.1]);
      col(hg.x + 14, 0.55, z1 - 4, 0.6, 0.55, 0.35);
      tgt = U;
    });
    {
      const { x, z } = TWR;
      box('white', x, 2.5, z, 10, 5, 10);
      for (const s of [-1, 1]) {
        Q('glass', [x - 5.02, 1.4, z + s * 4], [x - 5.02, 1.4, z + s * 1], [x - 5.02, 3.6, z + s * 1], [x - 5.02, 3.6, z + s * 4], [-1, 0, 0]);
      }
      Q('glass', [x + 5.02, 0, z - 1], [x + 5.02, 0, z + 1], [x + 5.02, 2.4, z + 1], [x + 5.02, 2.4, z - 1], [1, 0, 0]);
      rect('concrete', x - 5.4, z - 5.4, x + 5.4, z + 5.4, 5.02);
      prism('concrete', x, z, 2.4, 5, 21.6, 8, null, false, Math.PI / 8);
      prism('white', x, z, 5, 21.6, 22.1, 8, null, true, Math.PI / 8);
      for (let i = 0; i < 8; i++) {
        const a0 = Math.PI / 8 + (i / 8) * Math.PI * 2,
          a1 = Math.PI / 8 + ((i + 1) / 8) * Math.PI * 2,
          r0 = 4.6,
          r1 = 5.15;
        Q(
          'glass',
          [x + Math.cos(a0) * r0, 22.1, z + Math.sin(a0) * r0],
          [x + Math.cos(a1) * r0, 22.1, z + Math.sin(a1) * r0],
          [x + Math.cos(a1) * r1, 25.6, z + Math.sin(a1) * r1],
          [x + Math.cos(a0) * r1, 25.6, z + Math.sin(a0) * r1],
          [Math.cos((a0 + a1) / 2), 0, Math.sin((a0 + a1) / 2)],
        );
        box('darkmetal', x + Math.cos(a0) * 4.88, 23.85, z + Math.sin(a0) * 4.88, 0.14, 3.5, 0.14);
      }
      prism('white', x, z, 5.5, 25.6, 26.2, 8, null, true, Math.PI / 8);
      box('darkmetal', x, 28.2, z, 0.16, 4, 0.16);
      box('light', x, 30.3, z, 0.3, 0.3, 0.3, [1, 0.15, 0.1]);
      box('metal', x + 2, 26.9, z + 1.5, 1.2, 1.2, 1.2);
      col(x, 2.5, z, 5, 2.5, 5);
      cyl(x, 13.3, z, 2.4, 8.3, 'building');
      cyl(x, 23.9, z, 5.2, 2.3, 'building');
    }
    {
      const posts = rich ? 3 : 6,
        FH = 2.5;
      const fence = (x0, z0, x1, z1) => {
        const L = Math.hypot(x1 - x0, z1 - z0),
          ux = (x1 - x0) / L,
          uz = (z1 - z0) / L;
        tgt = UD;
        for (let s = 0; s <= L + 0.01; s += posts) {
          box('metal', x0 + ux * s, FH / 2 + Y, z0 + uz * s, 0.08, FH + 0.1, 0.08);
        }
        for (const yy of [0.15, FH]) {
          box('metal', (x0 + x1) / 2, yy + Y, (z0 + z1) / 2, Math.abs(ux) * L + 0.06, 0.05, Math.abs(uz) * L + 0.06);
        }
        for (let s = 0; s < L - 0.01; s += 60) {
          const e = Math.min(L, s + 60);
          Q(
            'fence',
            [x0 + ux * s, Y + 0.15, z0 + uz * s],
            [x0 + ux * e, Y + 0.15, z0 + uz * e],
            [x0 + ux * e, FH + Y, z0 + uz * e],
            [x0 + ux * s, FH + Y, z0 + uz * s],
            [-uz, 0, ux],
          );
        }
        tgt = U;
        segcol(x0, z0, x1, z1, 0, FH + 0.2, 0.16, 'pole');
      };
      fence(-1580, -200, -846, -200);
      fence(-1580, -200, -1580, 112);
      fence(-1580, 112, -1424, 112);
      fence(-1412, 112, T2.x0, 112);
      fence(T2.x1, 112, -1000, 112);
      fence(-1000, 88, -1000, 112);
      fence(-964, 52, -958, 52);
      fence(-922, 52, -907, 52);
      fence(-889, 52, -868, 52);
      fence(-846, -200, -846, -22);
      box('white', -884, 1.4, 55.5, 2.6, 2.8, 2.4);
      for (const [a, b, c, d, o] of [
        [-885.31, 54.4, -885.31, 56.6, [-1, 0, 0]],
        [-882.69, 54.4, -882.69, 56.6, [1, 0, 0]],
      ]) {
        Q('glass', [a, 1.2, b], [c, 1.2, d], [c, 2.4, d], [a, 2.4, b], o);
      }
      box('darkmetal', -884, 2.9, 55.5, 3, 0.2, 2.8);
      col(-884, 1.45, 55.5, 1.3, 1.45, 1.2);
      box('vcolor', -907.5, 0.6, 52, 0.4, 1.2, 0.4, [0.9, 0.9, 0.88]);
      col(-907.5, 0.6, 52, 0.2, 0.6, 0.2, 'pole');
      for (let i = 0; i < 6; i++) {
        box('vcolor', -907.5, 1.35 + i * 0.9 + 0.45, 52, 0.12, 0.9, 0.12, i % 2 ? [0.95, 0.95, 0.92] : [0.85, 0.12, 0.1]);
      }
    }
    {
      const LW = [1, 0.92, 0.72],
        GR = [0.25, 1, 0.4],
        RE = [1, 0.16, 0.1],
        BL = [0.25, 0.45, 1],
        AM = [1, 0.82, 0.55];
      tgt = UD;
      const lamp = (x, z, c, h = 0.32) => {
        prism('darkmetal', x, z, 0.09, Y, Y + h, 6, null, false);
        tgt = U;
        box('light', x, Y + h + 0.06, z, 0.2, 0.12, 0.2, c);
        tgt = UD;
      };
      const st = rich ? 31 : 62;
      for (let x = RW.x0; x <= RW.x1 + 0.1; x += st) {
        for (const s of [-1, 1]) {
          lamp(x, RW.z + s * 23.6, LW);
        }
      }
      for (let z = RW.z - 20; z <= RW.z + 20.1; z += rich ? 4 : 8) {
        lamp(RW.x0 - 2, z, GR);
        lamp(RW.x1 + 2, z, GR);
        lamp(RW.x0 + 3, z, RE);
        lamp(RW.x1 - 3, z, RE);
      }
      for (let x = TW.x0 + 12; x < APR.x0; x += rich ? 30 : 60) {
        lamp(x, TW.z + 10.4, BL);
      }
      for (let x = TW.x0; x < TW.x1; x += rich ? 30 : 60) {
        lamp(x, TW.z - 10.4, BL);
      }
      for (const c of A.connectors) {
        for (const s of [-1, 1]) {
          for (let z = c.z0 + 3; z < c.z1; z += 10) {
            lamp(c.x + s * 10.4, z, BL);
          }
        }
      }
      for (let x = RW.x0 - 70; x <= RW.x0 - 10; x += 10) {
        const bar = x === RW.x0 - 40 ? 7 : 2;
        for (let k = -bar; k <= bar; k++) {
          lamp(x, RW.z + k * 1.1, LW, 0.9);
        }
        box('darkmetal', x, Y + 0.9, RW.z, 0.1, 0.08, bar * 2.2 + 0.4);
        col(x, 0.5, RW.z, 0.1, 0.45, bar * 1.1 + 0.2, 'pole');
      }
      for (const [px, sgn] of [
        [RW.x0 + 130, -1],
        [RW.x1 - 130, 1],
      ]) {
        for (let i = 0; i < 4; i++) {
          const z = RW.z + sgn * (30 + i * 8) * -1;
          box('metal', px, Y + 0.55, z, 0.7, 0.5, 1.1);
          for (const s of [-0.3, 0.3]) {
            box('darkmetal', px + s, Y + 0.15, z, 0.08, 0.3, 0.08);
          }
          const f = px < -1200 ? -1 : 1;
          SQ('light', px + f * 0.36, Y + 0.62, z, 0.9, 0.18, f > 0 ? Math.PI / 2 : -Math.PI / 2, 0, 0, 1, 1);
          box('light', px + f * 0.36, Y + 0.66, z, 0.04, 0.12, 0.9, i < 2 ? [1, 1, 1] : RE);
          box('light', px + f * 0.36, Y + 0.5, z, 0.04, 0.12, 0.9, RE);
          col(px, 0.45, z, 0.35, 0.4, 0.55);
        }
      }
      for (const [mx, mz, face] of [
        [APR.x0 - 2, APR.z1 + 2, [1, -1]],
        [APR.x0 - 2, APR.z0 - 3, [1, 1]],
        [-872, APR.z0 - 3, [-1, 1]],
      ]) {
        prism('darkmetal', mx, mz, 0.28, Y, 18, 8, null, false);
        box('darkmetal', mx, 18.2, mz, 2.4, 0.5, 0.9);
        box('light', mx + face[0] * 0.3, 17.8, mz + face[1] * 0.3, 2.2, 0.3, 0.6, AM);
        cyl(mx, 9, mz, 0.3, 9);
      }
      for (const h of HANG) {
        box('light', h.x, 7.75, h.z0 - 0.4, 14, 0.08, 0.15, AM);
      }
      tgt = U;
    }
    // light dots that can be seen from the air: runway edge and ends, approach line with running flashes, glide slope lights, taxiway, pads, tower
    const dots = [],
      WL = [1, 0.9, 0.7],
      runs = [],
      papi = [];
    {
      const y = Y + 0.4,
        put = (x, z, c, s = 0.42, dir, yy = y) => dots.push([x, yy, z, ...c, s, dir]) - 1,
        W1 = [-1, 0.06, 0, 2.2],
        E1 = [1, 0.06, 0, 2.2];
      for (let x = RW.x0; x <= RW.x1 + 0.1; x += 31) {
        for (const s of [-1, 1]) {
          put(x, RW.z + s * 23.6, WL);
        }
      }
      for (let z = RW.z - 21; z <= RW.z + 21.1; z += 4.2) {
        put(RW.x0 - 2, z, [0.1, 1, 0.35], 0.5, W1);
        put(RW.x1 + 2, z, [0.1, 1, 0.35], 0.5, E1);
        put(RW.x0 + 1, z, [1, 0.1, 0.06], 0.42, E1);
        put(RW.x1 - 1, z, [1, 0.1, 0.06], 0.42, W1);
      }
      for (const [x0, d, n, dir] of [
        [RW.x0 - 10, -10, 7, W1],
        [RW.x1 + 9, 8, 6, E1],
      ]) {
        for (let i = 0; i < n; i++) {
          const x = x0 + d * i;
          for (let k = i === 3 ? -4 : -1; k <= (i === 3 ? 4 : 1); k++) {
            put(x, RW.z + k * 2, WL, 0.45, dir, d < 0 ? Y + 1.05 : y);
          }
          (runs[d < 0 ? 0 : 1] ||= []).push(put(x, RW.z, [0, 0, 0], 1.1, dir, d < 0 ? Y + 1.2 : y));
        }
      }
      for (const [x, sgn, dir] of [
        [RW.x0 + 130, 1, W1],
        [RW.x1 - 130, -1, E1],
      ]) {
        for (let i = 0; i < 4; i++) {
          papi.push({ i: put(x, RW.z + sgn * (30 + i * 8), [1, 1, 1], 0.75, dir, Y + 0.7), x, d: -sgn, a: Math.tan(((2.6 + (3 - i) * 0.55) * Math.PI) / 180) });
        }
      }
      for (let x = TW.x0; x < TW.x1; x += 30) {
        put(x, TW.z - 10.4, [0.12, 0.3, 1], 0.3);
        if (x + 12 < APR.x0) {
          put(x + 12, TW.z + 10.4, [0.12, 0.3, 1], 0.3);
        }
      }
      for (const p of PADS) {
        for (let i = 0; i < 12; i++) {
          put(p.x + Math.cos((i / 12) * 6.283) * 6.6, p.z + Math.sin((i / 12) * 6.283) * 6.6, [0.2, 1, 0.45], 0.26);
        }
      }
      A.beam = put(TWR.x, TWR.z, [0, 0, 0], 2.4, null, 30.4);
      put(TWR.x, TWR.z, [1, 0.1, 0.05], 0.5, null, 29.6);
    }
    const glow = new Glow(dots);
    root.add(glow.pts);
    const sock = new THREE.Group();
    {
      const { x, z } = SOCK;
      tgt = U;
      prism('metal', x, z, 0.09, Y, 7, 8, null, true);
      cyl(x, 3.5, z, 0.12, 3.5);
      box('concrete', x, Y + 0.1, z, 1.2, 0.2, 1.2);
      const b = new GB(),
        n = 12,
        L = 3.6,
        segs = 5;
      for (let s = 0; s < segs; s++) {
        const t0 = s / segs,
          t1 = (s + 1) / segs,
          r0 = 0.45 - 0.25 * t0,
          r1 = 0.45 - 0.25 * t1,
          c = s % 2 ? [0.96, 0.96, 0.94] : [0.98, 0.42, 0.08];
        for (let i = 0; i < n; i++) {
          const a0 = (i / n) * Math.PI * 2,
            a1 = ((i + 1) / n) * Math.PI * 2;
          const p = (t, r, a) => [t * L, Math.sin(a) * r, Math.cos(a) * r];
          const P0 = p(t0, r0, a0),
            P1 = p(t0, r0, a1),
            P2 = p(t1, r1, a1),
            P3 = p(t1, r1, a0);
          b.quad(P0, P1, P2, P3, [0, 0, 1, 0, 1, 1, 0, 1], c);
          b.quad(
            P3,
            P2,
            P1,
            P0,
            [0, 0, 1, 0, 1, 1, 0, 1],
            c.map(v => v * 0.6),
          );
        }
      }
      const sm = new THREE.Mesh(b.build(), M.vcolor);
      sm.castShadow = true;
      sock.add(sm);
      sock.position.set(x, 6.7, z);
      root.add(sock);
      const fr = new THREE.Mesh(
        (() => {
          const f = new GB();
          f.box(-0.05, 0, 0, 0.1, 0.1, 0.95);
          f.box(0.2, -0.3, 0, 0.04, 0.6, 0.04);
          return f.build();
        })(),
        M.metal,
      );
      sock.add(fr);
    }
    {
      const sx = -760;
      for (const z of [-95.5, -89.5]) {
        box('metal', sx, 2.3, z, 0.14, 4.6, 0.14);
        cyl(sx, 2.3, z, 0.1, 2.3);
      }
      box('darkmetal', sx + 0.13, 3.45, -92.5, 0.12, 2.5, 7.4);
      SQ('sign', sx + 0.2, 3.45, -92.5, 7, 2.6, Math.PI / 2, 0, 0, 512, 192);
      box('metal', -826, 1.6, -62, 0.12, 3.2, 0.12);
      cyl(-826, 1.6, -62, 0.08, 1.6);
      box('darkmetal', -826, 3, -62.06, 3.2, 0.85, 0.1);
      SQ('sign', -826, 3, -62.12, 3, 0.75, Math.PI, 512, 384, 256, 64);
      box('metal', -806, 1.6, -91, 0.12, 3.2, 0.12);
      cyl(-806, 1.6, -91, 0.08, 1.6);
      box('darkmetal', -805.89, 3.1, -91, 0.1, 1.4, 3.4);
      SQ('sign', -805.83, 3.1, -91, 3.2, 1.2, Math.PI / 2, 0, 0, 512, 192);
    }
    if (rich) {
      tgt = UD;
      for (let i = 0; i < 4; i++) {
        const x = -880,
          z = -8 + i * 3.2;
        box('vcolor', x, 0.75, z, 2.6, 0.08, 1.4, [0.25, 0.27, 0.3]);
        box('vcolor', x, 0.95, z, 2.4, 0.35, 1.3, [0.75, 0.6, 0.35]);
        for (const [a, b] of [
          [-1.1, -0.6],
          [1.1, -0.6],
          [-1.1, 0.6],
          [1.1, 0.6],
        ]) {
          box('darkmetal', x + a, 0.35, z + b, 0.12, 0.6, 0.12);
        }
        col(x, 0.6, z, 1.3, 0.55, 0.7);
      }
      box('vcolor', -880, 0.8, -12.6, 2.4, 1.1, 1.6, [0.95, 0.75, 0.12]);
      col(-880, 0.8, -12.6, 1.2, 0.8, 0.8);
      tgt = U;
    }
    const onM = (m, o) => {
      if (/glassT|fence|light|panel|sign|board|paint/.test(o.key)) {
        m.castShadow = false;
      }
      if (o.key === 'paint') m.userData.treatAsOpaque = true;
      m.userData.hwAir = 1;
    };
    yield;
    U.emit(root, MATS, {
      onMesh: onM,
    });
    UD.emit(det, MATS, {
      onMesh: onM,
    });
    g.engine.scene.add(root);
    yield;
    const body = WD.createRigidBody(RA.RigidBodyDesc.fixed());
    const handles = [];
    for (const s of SL) {
      const c = WD.createCollider(s.d, s.car ? undefined : body);
      if (s.kind) {
        P.handles.set(c.handle, {
          kind: s.kind,
          static: true,
        });
      }
      if (!s.car) {
        c.setCollisionGroups(SG);
      }
      handles.push(c);
    }
    for (const e of CL) {
      let d = e.cyl ? RA.ColliderDesc.cylinder(e.hy, e.r) : RA.ColliderDesc.cuboid(e.hx, e.hy, e.hz);
      d.setTranslation(e.x, e.y, e.z);
      if (e.q) {
        d.setRotation(e.q);
      } else {
        if (e.yaw) {
          d.setRotation({
            x: 0,
            y: Math.sin(e.yaw / 2),
            z: 0,
            w: Math.cos(e.yaw / 2),
          });
        }
      }
      d.setFriction(e.fr || 0.6);
      d.setCollisionGroups(e.grp || SG);
      const c = WD.createCollider(d, body);
      P.handles.set(c.handle, {
        kind: e.kind,
        static: true,
      });
      handles.push(c);
    }
    {
      const S = ph ? 0.5 : 1,
        X0 = -1640,
        Z0 = -260,
        X1 = -740,
        Z1 = 140,
        c = document.createElement('canvas');
      c.width = Math.round((X1 - X0) * S);
      c.height = Math.round((Z1 - Z0) * S);
      const x = c.getContext('2d');
      const f = (x0, z0, x1, z1, col) => {
        x.fillStyle = col;
        x.fillRect((x0 - X0) * S, (z0 - Z0) * S, (x1 - x0) * S, (z1 - z0) * S);
      };
      f(LAND.x0 - 4, LAND.z0 - 4, LAND.x1, LAND.z1 + 4, '#a39f92');
      f(LAND.x0, LAND.z0, LAND.x1, LAND.z1, '#6f9a57');
      f(RW.x0 - 40, -142.5, RW.x1 + 30, -97.5, '#45484d');
      f(TW.x0, TW.z - 9, TW.x1, TW.z + 9, '#55585e');
      for (const cc of A.connectors) {
        f(cc.x - 9, cc.z0, cc.x + 9, cc.z1, '#55585e');
      }
      f(APR.x0, APR.z0, APR.x1, APR.z1, '#80848a');
      f(-922, 52, -824, 112, '#6a6d72');
      f(T2.ax0, T2.az0, T2.ax1, T2.z0, '#80848a');
      f(-1424, 108, -1412, 122, '#cfd1d4');
      f(-824, -86, -800, -74, '#cfd1d4');
      f(-824, -74, -812, 112, '#cfd1d4');
      f(-800, -86, -746, -74, '#cfd1d4');
      for (const h of HANG) {
        f(h.x - 18, h.z0, h.x + 18, h.z1, '#8b8f96');
      }
      f(TER.x0, TER.z0, TER.x1, TER.z1, '#b4b8be');
      f(TWR.x - 5, TWR.z - 5, TWR.x + 5, TWR.z + 5, '#b4b8be');
      for (let xx = RW.x0 + 60; xx < RW.x1 - 60; xx += 40) {
        f(xx, RW.z - 0.8, xx + 24, RW.z + 0.8, '#e8e8e4');
      }
      f(RW.x0, -140, RW.x0 + 3, -100, '#e8e8e4');
      f(RW.x1 - 3, -140, RW.x1, -100, '#e8e8e4');
      x.fillStyle = '#e8e8e4';
      for (const p of PADS) {
        x.beginPath();
        x.arc((p.x - X0) * S, (p.z - Z0) * S, 6 * S, 0, 6.29);
        x.fill();
      }
      A.mm = c;
      A.mmX = X0;
      A.mmZ = Z0;
      A.mmW = X1 - X0;
      A.mmH = Z1 - Z0;
      A.mapDraw = (ctx, o, W0, MZ0) => {
        ctx.drawImage(c, (X0 - W0) * o, (Z0 - MZ0) * o, (X1 - X0) * o, (Z1 - Z0) * o);
      };
    }
    let t = 0;
    const cpos = new THREE.Vector3();
    A.tick = (g, dt) => {
      t += dt;
      const n = W.uniforms.uNight.value,
        k = 0.55 + n * 2.9;
      light.color.setRGB(k, k, k);
      panel.color.setRGB(0.9 + n * 0.5, 0.88 + n * 0.45, 0.84 + n * 0.4);
      sign.emissiveIntensity = 0.08 + n * 0.55;
      cpos.copy(g.engine.camera.position);
      const dx = Math.max(LAND.x0 - cpos.x, 0, cpos.x - LAND.x1),
        dz = Math.max(LAND.z0 - cpos.z, 0, cpos.z - LAND.z1),
        d = Math.hypot(dx, dz);
      det.visible = d < (rich ? 650 : 380);
      root.visible = d < 3200;
      if (root.visible) {
        glow.set(g.engine, 0.16 + n * 1.35);
        // glide slope: more red than white = too low, more white than red = too high, two and two = just right
        for (const q of papi) {
          const dx = (cpos.x - q.x) * -q.d,
            w = dx > 1 ? (cpos.y - Y) / dx > q.a : true;
          glow.colour(q.i, 1.5, w ? 1.4 : 0.1, w ? 1.2 : 0.06);
        }
        const f = Math.floor(t * 9) % 14;
        for (const r of runs) {
          r.forEach((i, k) => {
            const v = r.length - 1 - k === f && n > 0.1 ? 3 : 0;
            glow.colour(i, v, v, v);
          });
        }
        const b = (t * 0.42) % 1,
          bk = Math.max(0, 1 - Math.abs(b - 0.25) * 22) * 3,
          gk = Math.max(0, 1 - Math.abs(b - 0.75) * 22) * 3;
        glow.colour(A.beam, bk, bk + gk, bk + gk * 0.35);
      }
      if (d < 500) {
        const wind = 0.9 + 0.5 * Math.sin(t * 0.13) + 0.25 * Math.sin(t * 0.71 + 1.3);
        sock.rotation.y = -0.6 + 0.25 * Math.sin(t * 0.05) + 0.06 * Math.sin(t * 1.7);
        sock.rotation.z = -(1 - Math.min(1, wind)) * 1.1 - 0.05 * Math.sin(t * 2.3);
      }
    };
    A.group = root;
    A.colliders = handles.length;
    A.built = true;
    A.dispose = () => {
      for (const c of handles) {
        try {
          WD.removeCollider(c, false);
        } catch (e) {}
      }
      root.traverse(o => {
        if (o.geometry) {
          o.geometry.dispose();
        }
      });
      root.removeFromParent();
      tex.dispose();
    };
  }
  HWX.boot.push(function* (g) {
    try {
      yield* build(g);
    } catch (e) {
      console.error('airport', e);
    }
  });
  HWX.tick.push((g, dt) => {
    if (A.built) {
      A.tick(g, dt);
    }
  });
})();
