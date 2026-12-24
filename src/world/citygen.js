import { rng, clamp } from '../core/utils.js';

// Port Solana layout: an island city in the Miami Beach mould.
// +X is east (the Atlantic), -Z is north. Units: metres.
export const MAP = {
  x0: -800,
  x1: 430,
  z0: -840,
  z1: 840,
  beachX0: 430,
  shoreX: 586,
  seaY: -0.68,
  promenadeX0: 409,
  promenadeX1: 430,
};

// Land beyond the west quay: the airfield, and south of it Isla Brava (terminal, race circuit, funfair) behind a canal. CROSS: where the canal bridge is.
export const AIRLAND = { x0: -1610, x1: -800, z0: -230, z1: 120, y: 0.05 };
export const WEST = { x0: -1610, x1: -872, z0: 120, z1: 590, y: 0.05 };
export const BASE = { x0: -1610, x1: -960, z0: -600, z1: -230, y: 0.05 }, LANE = { x0: -960, x1: -800, z0: -272, z1: -230, y: 0.05 }; // Fort Brava, the army base north of the airfield, and the strip of land with the road to its gate
export const onFort = (x, z, m = 0) => z < BASE.z1 + m && ((x > BASE.x0 - m && x < BASE.x1 + m && z > BASE.z0 - m) || (x > LANE.x0 && x < LANE.x1 + m && z > LANE.z0 - m));
export const CROSS = { z: 160, half: 7, x0: -872, x1: -800 };
export const westPlace = (x, z) => (x > -801 ? null : z < -231 ? 'fort' : z < 116 ? 'airport' : z < 246 ? 'terminal' : x > -1014 ? 'funland' : 'speedway');

const XROADS = [
  {
    pos: -740,
    type: 'street',
  },
  {
    pos: -590,
    type: 'street',
  },
  {
    pos: -440,
    type: 'avenue',
  },
  {
    pos: -290,
    type: 'street',
  },
  {
    pos: -140,
    type: 'street',
  },
  {
    pos: 20,
    type: 'avenue',
  },
  {
    pos: 160,
    type: 'street',
  },
  {
    pos: 285,
    type: 'avenue',
    name: 'Coral Avenue',
  },
  {
    pos: 396,
    type: 'drive',
    name: 'Solana Drive',
  },
];
const ZROADS = [
  {
    pos: -800,
    type: 'street',
  },
  {
    pos: -680,
    type: 'street',
  },
  {
    pos: -560,
    type: 'street',
  },
  {
    pos: -440,
    type: 'street',
  },
  {
    pos: -320,
    type: 'avenue',
    name: 'Harbor Boulevard',
  },
  {
    pos: -200,
    type: 'street',
  },
  {
    pos: -80,
    type: 'street',
  },
  {
    pos: 40,
    type: 'street',
  },
  {
    pos: 160,
    type: 'avenue',
    name: 'Heron Way',
  },
  {
    pos: 280,
    type: 'street',
  },
  {
    pos: 400,
    type: 'street',
  },
  {
    pos: 520,
    type: 'street',
  },
  {
    pos: 640,
    type: 'avenue',
    name: 'Palm Boulevard',
  },
  {
    pos: 760,
    type: 'street',
  },
];
export const ROADTYPES = {
  avenue: { lanes: 2, lw: 3.4, median: 3.2, parking: 0, side: 5.0 },
  street: { lanes: 1, lw: 3.6, median: 0, parking: 2.4, side: 4.2 },
  drive: { lanes: 1, lw: 3.6, median: 0, parking: 2.6, side: 4.6 },
};
export function roadHalf(t) { const r = ROADTYPES[t]; return r.median / 2 + r.lanes * r.lw + r.parking; } // carriageway half width
export function roadOuter(t) { return roadHalf(t) + ROADTYPES[t].side; }

const STREET_NAMES = ['1st Street', '3rd Street', '5th Street', '7th Street', '9th Street', '11th Street', '13th Street', '15th Street', '17th Street', '19th Street', '21st Street', '23rd Street', '25th Street', '27th Street'];
const AVE_NAMES = [
  'Dockside Road',
  'Cypress Road',
  'Banyan Avenue',
  'Seagrape Avenue',
  'Tamarind Avenue',
  'Poinciana Avenue',
  'Sabal Avenue',
  'Coral Avenue',
  'Solana Drive',
];

export function generateCity(seed = 7) {
  const r = rng(seed);
  const xr = XROADS.map((d, i) => ({ ...d, axis: 'z', id: 'x' + i, name: d.name || AVE_NAMES[i] }));
  const zr = ZROADS.map((d, i) => ({ ...d, axis: 'x', id: 'z' + i, name: d.name || STREET_NAMES[i] }));
  // N-S roads run the full height of the land; E-W roads run from the west edge to Ocean Drive
  for (const rd of zr) { rd.half = roadHalf(rd.type); rd.outer = roadOuter(rd.type); }
  for (const rd of xr) { rd.half = roadHalf(rd.type); rd.outer = roadOuter(rd.type); rd.a0 = zr[0].pos - zr[0].half; rd.a1 = zr[zr.length - 1].pos + zr[zr.length - 1].half; }
  for (const rd of zr) { rd.a0 = xr[0].pos; rd.a1 = xr[xr.length - 1].pos; }
  const roads = [...xr, ...zr];
  // intersections
  const nodes = [];
  for (const a of xr) for (const b of zr) {
    if (b.pos < a.a0 || b.pos > a.a1 || a.pos < b.a0 || a.pos > b.a1) continue;
    const big = a.type === 'avenue' || b.type === 'avenue';
    nodes.push({ id: nodes.length, x: a.pos, z: b.pos, xr: a, zr: b, signal: big || r() < 0.35, hx: a.half, hz: b.half, phase: r() * 30 });
  }
  // blocks between consecutive roads
  const blocks = [];
  for (let i = 0; i < xr.length - 1; i++) for (let j = 0; j < zr.length - 1; j++) {
    const A = xr[i], Bx = xr[i + 1], C = zr[j], D = zr[j + 1];
    const b = { x0: A.pos + A.half, x1: Bx.pos - Bx.half, z0: C.pos + C.half, z1: D.pos - D.half, side: { w: A.type, e: Bx.type, n: C.type, s: D.type } };
    b.ix0 = A.pos + A.outer; b.ix1 = Bx.pos - Bx.outer; b.iz0 = C.pos + C.outer; b.iz1 = D.pos - D.outer; // inside the sidewalks
    b.cx = (b.x0 + b.x1) / 2; b.cz = (b.z0 + b.z1) / 2;
    b.district = districtOf(b.cx, b.cz);
    b.roads = { w: A, e: Bx, n: C, s: D };
    blocks.push(b);
  }
  const lots = [];
  for (const b of blocks) subdivide(b, r, lots);
  // parked car spots along streets with parking lanes
  const parking = [];
  for (const rd of roads) {
    const T = ROADTYPES[rd.type]; if (!T.parking) continue;
    const off = rd.half - T.parking / 2;
    for (const s of [-1, 1]) {
      for (let a = rd.a0 + 20; a < rd.a1 - 20; a += 6.2) {
        if (nodes.some((n) => (rd.axis === 'z' ? Math.abs(n.z - a) : Math.abs(n.x - a)) < (rd.axis === 'z' ? n.hz : n.hx) + 12 && (rd.axis === 'z' ? n.x === rd.pos : n.z === rd.pos))) continue;
        if (r() < 0.45) continue;
        const x = rd.axis === 'z' ? rd.pos + s * off : a, z = rd.axis === 'z' ? a : rd.pos + s * off;
        parking.push({ x, z, yaw: rd.axis === 'z' ? (s < 0 ? Math.PI : 0) : (s > 0 ? Math.PI / 2 : -Math.PI / 2) });
      }
    }
  }
  return { roads, xr, zr, nodes, blocks, lots, parking, map: MAP };
}

export function districtOf(x, z) {
  if (x > 300) return 'deco';                 // Ocean Drive strip
  if (x > 170) return 'collins';              // big hotels and condos
  if (z < -200 && x < -60) return 'downtown';
  if (z < -200) return 'midtown';
  if (z > 400) return 'residential';
  if (x > -60 && z > 160 && z < 400) return 'park';
  if (x < -60) return 'havana';
  return 'midtown';
}

const DECO_COLORS = [[1.0, 0.68, 0.74], [0.52, 0.88, 0.78], [1.0, 0.88, 0.55], [0.6, 0.8, 1.0], [0.82, 0.66, 0.98], [0.98, 0.97, 0.92], [1.0, 0.74, 0.52], [0.6, 0.95, 0.92], [1.0, 0.6, 0.62]];
const STUCCO = [[0.95, 0.93, 0.88], [0.92, 0.86, 0.76], [0.86, 0.9, 0.92], [0.97, 0.9, 0.82], [0.88, 0.84, 0.8], [0.94, 0.94, 0.95]];
const HAVANA = [[1.0, 0.7, 0.4], [0.4, 0.75, 0.82], [0.95, 0.52, 0.5], [1.0, 0.86, 0.4], [0.6, 0.82, 0.52], [0.8, 0.6, 0.9], [0.96, 0.96, 0.92], [0.95, 0.45, 0.35]];
const DECO_NAMES = [
  'THE SOLANA',
  'SEABREEZE',
  'THE PALMETTO',
  'THE GULL',
  'AZURE',
  'MIRAMAR',
  'LAGUNA',
  'SHORELINE',
  'MOONGLOW',
  'LIGHTHOUSE',
  'THE ORCHID',
  'COASTLINER',
  'CORAL REEF',
  'SANDPIPER',
  'WAVECREST',
  'NEPTUNE',
  'THE EGRET',
  'THE HIBISCUS',
  'SAILFISH',
  'SUNSET',
  'BAHAMA',
  'PALM COURT',
  'HALCYON',
  'EL PARAISO',
];

function subdivide(b, r, lots) {
  const W = b.ix1 - b.ix0, D = b.iz1 - b.iz0;
  if (W < 12 || D < 12) return;
  const d = b.district;
  const push = (x0, z0, x1, z1, front, extra) => { const L = { x0, z0, x1, z1, front, district: d, block: b, seed: r() * 1e6 | 0, ...extra }; lots.push(L); return L; };
  if (d === 'park') { push(b.ix0, b.iz0, b.ix1, b.iz1, 's', { type: 'park' }); return; }
  if (d === 'deco') {
    // east half faces Ocean Drive (art deco hotels), west half faces Collins
    const mid = b.ix0 + W * 0.52;
    splitRun(b.iz0, b.iz1, r, 24, 40, (a, c, i, n) => push(mid, a, b.ix1, c, 'e', { type: 'deco', floors: r.int(3, 5), color: r.pick(DECO_COLORS), accent: r.pick(DECO_COLORS), name: DECO_NAMES[(lots.length * 7 + i) % DECO_NAMES.length], corner: i === 0 || i === n - 1 }));
    splitRun(b.iz0, b.iz1, r, 30, 50, (a, c) => push(b.ix0, a, mid - 2, c, 'w', { type: 'midrise', floors: r.int(4, 9), color: r.pick(STUCCO), style: 'stucco' }));
    return;
  }
  if (d === 'collins') {
    splitRun(b.iz0, b.iz1, r, 45, 70, (a, c) => {
      const tall = r() < 0.55;
      push(b.ix0, a, b.ix1, c, 'e', tall ? { type: 'tower', floors: r.int(12, 26), style: r() < 0.5 ? 'glass' : 'condo', color: r.pick(STUCCO) } : { type: 'midrise', floors: r.int(5, 10), color: r.pick(DECO_COLORS), style: 'stucco' });
    });
    return;
  }
  if (d === 'downtown') {
    const nx = W > 110 ? 2 : 1, nz = D > 90 ? 2 : 1;
    for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
      const x0 = b.ix0 + (W / nx) * i + (i ? 3 : 0), x1 = b.ix0 + (W / nx) * (i + 1) - (i < nx - 1 ? 3 : 0);
      const z0 = b.iz0 + (D / nz) * j + (j ? 3 : 0), z1 = b.iz0 + (D / nz) * (j + 1) - (j < nz - 1 ? 3 : 0);
      const k = r();
      if (k < 0.08) push(x0, z0, x1, z1, 's', { type: 'plaza' });
      else push(x0, z0, x1, z1, j ? 's' : 'n', { type: 'tower', floors: r.int(14, 46), style: r() < 0.62 ? 'glass' : 'office', color: r.pick(STUCCO) });
    }
    return;
  }
  if (d === 'residential') {
    // two rows of houses back to back, facing north and south streets
    const midz = b.iz0 + D / 2;
    for (const [z0, z1, front] of [[b.iz0, midz, 'n'], [midz, b.iz1, 's']]) {
      splitRun(b.ix0, b.ix1, r, 24, 34, (a, c) => push(a, z0, c, z1, front, { type: r() < 0.06 ? 'park' : 'house', floors: r() < 0.45 ? 2 : 1, color: r.pick(STUCCO.concat(DECO_COLORS)), pool: r() < 0.55 }), true);
    }
    return;
  }
  // havana and midtown: shops and low/mid-rise along the long sides
  const along = W >= D ? 'x' : 'z';
  if (r() < (d === 'midtown' ? 0.12 : 0.08)) { push(b.ix0, b.iz0, b.ix1, b.iz1, 's', { type: r() < 0.5 ? 'parking' : 'gas' }); return; }
  const dep = (along === 'x' ? D : W) / 2;
  for (const half of [0, 1]) {
    const f = along === 'x' ? (half ? 's' : 'n') : (half ? 'e' : 'w');
    const cb = (a, c) => {
      const t = d === 'midtown' ? (r() < 0.45 ? 'office' : 'midrise') : 'shop';
      const floors = d === 'midtown' ? r.int(3, 11) : r.int(1, 3);
      const extra = { type: t === 'shop' ? 'shop' : 'midrise', floors, color: d === 'havana' ? r.pick(HAVANA) : r.pick(STUCCO), style: t === 'office' ? 'office' : r() < 0.25 ? 'brick' : 'stucco' };
      if (along === 'x') push(a, half ? b.iz0 + dep : b.iz0, c, half ? b.iz1 : b.iz0 + dep, f, extra);
      else push(half ? b.ix0 + dep : b.ix0, a, half ? b.ix1 : b.ix0 + dep, c, f, extra);
    };
    if (along === 'x') splitRun(b.ix0, b.ix1, r, 18, 40, cb, true); else splitRun(b.iz0, b.iz1, r, 18, 40, cb, true);
  }
}

// split [a, b] into runs between min and max metres, with small gaps between buildings
function splitRun(a, b, r, mn, mx, cb, gaps) {
  const L = b - a; let n = Math.max(1, Math.round(L / ((mn + mx) / 2)));
  const cuts = [a];
  for (let i = 1; i < n; i++) cuts.push(a + (L * i) / n + (r() - 0.5) * (L / n) * 0.35);
  cuts.push(b);
  for (let i = 0; i < n; i++) {
    const g = gaps && r() < 0.35 ? 2.5 : 0;
    cb(cuts[i] + (i ? g / 2 : 0), cuts[i + 1] - (i < n - 1 ? g / 2 : 0), i, n);
  }
}
