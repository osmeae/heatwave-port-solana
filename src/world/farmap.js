// The country around Port Solana: where there is land beyond the town, how deep the water is, how densely a place is built. Plain numbers,
// no three.js. The sea shader draws all of it from one small map (a texel is 94 m, but it holds distances to the coast, so the coast stays
// sharp), and world/faraway.js puts towers, trees and bridges on it. Everything lies outside the area where one can fly.
import { MAP } from './citygen.js';

const { sin, max, min, sqrt, abs } = Math, len = (a, b) => sqrt(a * a + b * b), sat = (x) => (x < 0 ? 0 : x > 1 ? 1 : x), sm = (a, b, x) => { x = sat((x - a) / (b - a)); return x * x * (3 - 2 * x); };
export const FAR = { x: -1500, z: -300, half: 12032, n: 256 };
// islands: from, to, radius at both ends, how built up (0 wild, 0.5 gardens and houses, 1 city), marsh 0..1, name
export const ISLES = [
  [120, -2660, -260, -8200, 440, 560, 0.62, 0, 'north'], [-1560, -3350, -1720, -4300, 300, 360, 0.5, 0, 'bay-n'], [-2950, -1480, -3230, -1740, 165, 185, 0.45, 0, 'star'],
  [-300, 2760, 60, 3560, 330, 420, 0.04, 0.1, 'heron'], [240, 4900, -620, 7900, 420, 520, 0.3, 0.1, 'long'], [-1180, 9100, -1330, 9350, 230, 210, 0.2, 0.3, 'k1'], [-1900, 9950, -2100, 10120, 220, 190, 0.2, 0.3, 'k2'], [-2700, 10700, -2900, 10850, 210, 190, 0.1, 0.4, 'k3'],
  [-3700, 1240, -3480, 1250, 150, 165, 0.5, 0, 'v1'], [-3180, 1255, -2980, 1262, 160, 150, 0.5, 0, 'v2'], [-2720, 1270, -2640, 1272, 150, 140, 0.5, 0, 'v3'], [-3420, 330, -2880, 210, 170, 190, 0.95, 0, 'port'],
  [3900, 2740, 4050, 2660, 150, 120, 0, 0, 'cay'], [5200, -3900, 5320, -4100, 170, 130, 0, 0, 'cay2'],
  [-4900, -800, -4250, -350, 700, 560, 1, 0, 'downtown'],
];
const COAST = -4420; // the mainland lies west of this line
export const ISLETS = [[-1890, 905, 78], [-2030, -930, 66], [-1560, 1390, 52], [-1230, -1010, 46]]; // mangroves in the bay, near enough to be flown over: too small for the map, the sea shader knows them one by one; real trees and ground (planting.js, physics.js)

// The long bridge over the bay starts at the end of a street of the town: from, to, width. deckY: height of the road, d metres from the town
export const BRIDGE = { ax: -801.5, az: 640, bx: -2560, bz: 1268, w: 19 }; BRIDGE.L = len(BRIDGE.bx - BRIDGE.ax, BRIDGE.bz - BRIDGE.az);
export const deckY = (d) => { const e = min(d, BRIDGE.L - d) / 260, r = e > 1 ? 1 : e < 0 ? 0 : e; return max(d < 500 ? 0.17 : 3.7, 0.17 + 13 * r * r * (3 - 2 * r)); };

const warpX = (x, z) => x + 130 * sin(z * 0.0021 + 1.3) + 55 * sin(z * 0.0057 + 0.4) + 24 * sin(z * 0.0131 + x * 0.004), warpZ = (x, z) => z + 130 * sin(x * 0.0019 + 2) + 55 * sin(x * 0.0061 + 1) + 24 * sin(x * 0.0142 + z * 0.005);
// the line between the bay and the open sea: along the outer beaches of the islands
const RIM = [[-14000, -500], [-8200, 250], [-2660, 600], [-900, 430], [900, 430], [3000, 380], [4900, 640], [7900, -150], [9200, -950], [10000, -1700], [10800, -2600], [14000, -5000]];
export function rim(z) { let i = 0; while (i < RIM.length - 2 && RIM[i + 1][0] < z) i++; const a = RIM[i], b = RIM[i + 1]; return a[1] + ((b[1] - a[1]) * (z - a[0])) / (b[0] - a[0]); }
// s: metres inside the coast (negative: out on the water), depth of the water, built 0..1, marsh 0..1
export function country(x, z, out = {}) {
  const X = warpX(x, z), Z = warpZ(x, z); let s = -1e9, built = 0, marsh = 0;
  for (const [ax, az, bx, bz, r0, r1, b, m] of ISLES) {
    const dx = bx - ax, dz = bz - az, small = r0 < 200, px = (small ? x : X) - ax, pz = (small ? z : Z) - az, t = sat((px * dx + pz * dz) / (dx * dx + dz * dz)), d = r0 + (r1 - r0) * t - len(px - dx * t, pz - dz * t);
    if (d > s) { s = d; built = b; marsh = m; }
  }
  const w = COAST - X + 260 * sin(z * 0.0009 + 0.8) + 90 * sin(z * 0.0033); // mainland: city at the bay, then suburbs, then fields and marsh
  if (w > s) { s = w; const inland = sm(3200, 5400, w + 700 * sin(z * 0.0006 + 2)); built = built === 1 && w < 1200 ? 0.8 : 0.58 * (1 - inland); marsh = inland * (0.35 + 0.65 * sm(5200, 7000, w)); }
  // water: the open sea falls away, the bay is shallow with a dredged channel along the docks and out past both ends of the town
  const sea = 9 + max(0, x - rim(z) - 330) * 0.021 + 1.4 * sin(x * 0.0031 + z * 0.0017) + 1.1 * sin(z * 0.0043 - x * 0.0012), a = X * 0.0027 + 1.7 * sin(Z * 0.0011 + 0.5), b = Z * 0.0023 + 1.9 * sin(X * 0.0013 + 2.2), flat = 2.9 + 0.8 * sin(a) * sin(b + 1.1) + 0.5 * sin(a * 0.43 - b * 0.71 + 2) + 0.35 * sin(a * 2.7 + 1.4 * sin(b * 1.9));
  const cut = (d, w2) => sm(w2, w2 * 0.45, abs(d)), ship = max(cut(x + 915 + 40 * sin(z * 0.002), 150) * sm(1750, 1500, abs(z)), cut(z + 1330 + 0.05 * x, 170) * sm(-1100, -850, x), cut(z - 1430 - 0.04 * x, 170) * sm(-1100, -850, x));
  const open = sm(-130, 330, x - rim(z)); let depth = flat * (1 - open) + min(30, sea) * open; depth = depth + (9 - depth) * ship * (1 - open);
  if (open < 1 && abs(z) > MAP.z1) depth = min(depth, 6 + 9 * open + 5 * ship);
  depth = min(depth, 0.35 + max(0, -s) * (s < -260 ? 0.03 : 0.016)); // shoals around every coast
  out.s = s; out.depth = max(depth, 0.05); out.built = built; out.marsh = marsh; out.open = open; return out;
}
// the map for the shader: half floats, 4 per texel (distance to the coast in 100 m, depth, built, marsh on land / openness on water)
export function* farMap(half) {
  const { n, half: H } = FAR, a = new Uint16Array(n * n * 4), c = {}; let q = 0;
  for (let j = 0; j < n; j++) { const z = FAR.z - H + ((j + 0.5) / n) * 2 * H; for (let i = 0; i < n; i++) { country(FAR.x - H + ((i + 0.5) / n) * 2 * H, z, c); a[q++] = half(max(-20, min(20, c.s / 100))); a[q++] = half(c.depth); a[q++] = half(c.built); a[q++] = half(c.s > 0 ? c.marsh : c.open); } if (j % 16 === 15) yield; }
  return a;
}
