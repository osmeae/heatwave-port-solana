// The shape of the coast and the movement of the water, written once for everybody: the sand mesh and its physics, the sea shader, the
// sand shader (where the swash runs up), boats and swimmers. The functions exist twice, in JavaScript and in GLSL, and must stay the same:
// what is seen has to be what a boat floats on. No three.js in here, so it can be tested in Node (tests/shore-node.mjs).
import { MAP, AIRLAND, WEST, BASE, LANE } from './citygen.js';

export const SEA = MAP.seaY, LINE = 582.4; // height of the calm sea; x of the waterline of a straight beach
export const BEACH = { x0: MAP.beachX0 - 2.0713, x1: MAP.shoreX + 170.1931, z0: -936.3719, z1: 983.7183 }; // where there is sand (dry or under water). Crooked numbers on purpose: the physics misses a ray that runs exactly along a grid line
const mid = (r) => [(r.x0 + r.x1) / 2, (r.z0 + r.z1) / 2, (r.x1 - r.x0) / 2, (r.z1 - r.z0) / 2], APT = mid(AIRLAND), WST = mid(WEST), ARMY = [mid(BASE), mid(LANE)]; // airfield island and Isla Brava: middle and half sizes
const sat = (x) => (x < 0 ? 0 : x > 1 ? 1 : x), sm = (a, b, x) => { x = sat((x - a) / (b - a)); return x * x * (3 - 2 * x); }, { sin, cos, abs, max, min, exp, sqrt, floor, hypot } = Math;
const mod = (a, b) => a - b * floor(a / b), g2 = (x, a, w) => { x = (x - a) / w; return exp(-x * x); };

// ---------- the ground ----------
// how far the waterline lies seaward (+) or landward (-) of the straight one
export function coast(z) { return 5 * sin(z * 0.0052 + 0.6) + 3.2 * sin(z * 0.0131 + 2.1) + 1.1 * sin(z * 0.047 + 0.4) + 0.4 * sin(z * 0.113 + 1.9); }
// position across the beach: 582.4 is the waterline everywhere. Both ends of the beach curve back to the town
export function across(x, z) { const n = max(0, -z - 836), s = max(0, z - 912); return x - coast(z) * sm(470, 560, x) + n * n * 0.024 + s * s * 0.034; }
// 0 on the beach paths through the dunes, 1 between them: one path at the end of every street, a narrow one half way
export function duneGap(z) { const a = abs(mod(z - 40 + 60, 120) - 60), b = abs(mod(z - 100 + 60, 120) - 60); return sm(2.6, 7.5, a) * sm(1.4, 5, b) * sm(838, 800, abs(z)); }
export function dune(x, z) { return (0.85 + 0.3 * sin(z * 0.071 + 1) + 0.16 * sin(z * 0.19)) * duneGap(z) * g2(x, 440.6 + 0.9 * sin(z * 0.043), 4.3) * sm(431.2, 434.5, x); }
// height of the sand: dunes, a flat dry beach, the sloping beach face, a trough, a sand bank, deeper and deeper
function sand(x, z) {
  const u = across(x, z), f = max(0, u - 556), k = 4;
  let h = 0.15 + 0.13 * sm(431, 462, x) - 0.2 * sm(480, 560, u) - 0.034 * (f * f) / (f + k);
  h += 0.5 * g2(u, 652, 15) - 0.22 * g2(u, 622, 12) - 0.036 * max(0, u - 664);
  if (x < 462) h += dune(x, z);
  if (u < 556) h += 0.03 * sin(x * 0.21 + z * 0.13) * sin(z * 0.17 - x * 0.05) * sm(446, 462, x) * sm(560, 530, u);
  return h;
}
// what surrounds the town (north and south) and the airfield island: a strip of rocks, sand and green that falls away under water.
// s: metres outside the edge, open: how much wider the strip gets (where the beach begins)
export function skirtWidth(q, open) { return 11 + 4.5 * sin(q * 0.031 + 0.5) + 2.8 * sin(q * 0.083 + 1.1) + 1.5 * sin(q * 0.21) + open * 11; }
function skirt(s, w) { return s <= 0 ? 0.06 : s < w ? 0.06 - (0.74 * s * s) / (w * w) * (0.45 + 0.55 * s / w) : -0.68 - (s - w) * 0.085 - (s - w) * (s - w) * 0.0012; }
export function bed(x, z) {
  if (x >= MAP.x0 && x <= MAP.beachX0 && abs(z) <= MAP.z1) return 0.15;
  let h = -30; const az = abs(z), box = (r) => { const a = abs(x - r[0]) - r[2], b = abs(z - r[1]) - r[3]; return hypot(max(a, 0), max(b, 0)) + min(max(a, b), 0); };
  if (x > MAP.beachX0 - 1 || (x > 405 && az > MAP.z1 - 0.01)) h = sand(x, z) - 0.035 * max(0, 430 - x);
  if (x < 500 && az > MAP.z1 - 0.01) { const s = az - MAP.z1 + 1.8 * max(0, -786 - x) + 2 * max(0, x - 430), w = skirtWidth(x + (z < 0 ? 0 : 300), sm(300, 432, x) * (z < 0 ? 6.3 : 11.6)); if (s < 190) h = max(h, skirt(s, w)); }
  if (x < -780) { const dx = abs(x - APT[0]) - APT[2], dz = abs(z - APT[1]) - APT[3], ex = abs(x - WST[0]) - WST[2], ez = abs(z - WST[1]) - WST[3], s = min(hypot(max(dx, 0), max(dz, 0)) + min(max(dx, dz), 0) + 3 * max(0, x + 806), hypot(max(ex, 0), max(ez, 0)) + min(max(ex, ez), 0), box(ARMY[0]), box(ARMY[1])); if (s < 160) h = max(h, skirt(s - 0.5, skirtWidth(x - z + 90, 0.25))); }
  return h;
}

// ---------- the waves ----------
// four long waves: direction (towards), wave number, speed (rad/s), height; from the open sea towards the beach
const W = [[-0.96, 0.28, 0.1366, 1.157, 0.12], [-0.8, -0.6, 0.2167, 1.458, 0.07], [-0.99, 0.12, 0.3696, 1.904, 0.042], [-0.62, 0.78, 0.598, 2.42, 0.022]];
const T = 6.6, SLOPE = 0.034, KA = 9.81 * SLOPE, KB = 9.81 * 0.15, KC = 2 / KA, KD = sqrt(KB); // seconds between breakers; how long a wave needs from distance d to the shore
export const travel = (d) => KC * (sqrt(KA * max(d, 0) + KB) - KD);
const jit = (z) => 0.012 * z + 1.1 * sin(z * 0.0113 + 0.7) + 0.7 * sin(z * 0.031 + 2.2) + 0.35 * sin(z * 0.083 + 4);
// height of breaker number n along the shore: it breaks here and not there, and some are small
export const crest = (n, z) => (0.78 + 0.22 * sin(n * 0.9)) * (0.6 + 0.3 * sin(z * 0.023 + n * 2.39 + sin(n * 1.7) * 2) + 0.14 * sin(z * 0.071 + n) * sin(z * 0.17 + n * 3.1));
// how open to the sea a spot is: 1 off the beach, little in the bay
export const exposure = (x, z) => 0.16 + 0.84 * sm(430, 640, x) * (1 - 0.5 * sm(1100, 900, abs(z)) * sm(560, 430, x));
const swell = (x, z, t, a) => { let h = 0; for (const w of W) h += w[4] * sin((x * w[0] + z * w[1]) * w[2] - t * w[3]); return h * a; };
const shape = (f, steep) => { const s = sm(0.5 - 0.34 + 0.24 * steep, 0.5, f) * (1 - sm(0.5, 0.94, f)); return s; };
// breakers rolling in: height above the calm sea at `depth`, d metres off the waterline
function surf(d, z, t, depth) {
  const P = (t + travel(d) + jit(z)) / T, n = floor(P), f = P - n, k = f + ((0.5 * sin(z * 0.019 + n * 1.9) + 0.3 * sin(z * 0.057 + n * 2.7)) / T) * 4 * f * (1 - f);
  const E = crest(n, z), H = min(0.5 * E, 0.52 * depth + 0.03) * (1 - sm(45, 95, d)); return H * (shape(k, sm(60, 24, d)) - 0.9 * f * (1 - f));
}
// height of the sea at a spot, the same as the shader draws it
export function seaHeight(x, z, t, y = bed(x, z)) {
  const depth = SEA - y; if (depth <= 0.02) return SEA; let h = swell(x, z, t, min(1, depth * 0.32) * exposure(x, z));
  const d = across(x, z) - LINE; if (d > 0 && d < 95 && z > -900 && z < 940) h += surf(d, z, t, depth);
  return SEA + h;
}
// how far up the beach the water runs right now (metres above the waterline), s: part of the run 0..1, n: number of the wave
export function swash(z, t) { const p = (t + jit(z)) / T - 0.5, n = floor(p), s = p - n; return { n, s, run: runup(n, z) * sin(Math.PI * Math.pow(s, 0.62)) }; }
export const runup = (n, z) => 6.4 * (0.42 + 0.62 * crest(n, z)) * (0.9 + 0.1 * sin(z * 0.31 + n * 2));

export const SHORE_GLSL = `
const float SEAY = ${SEA}, SHT = ${T};
float shG(float x, float a, float w){ x = (x - a) / w; return exp(-x * x); }
float shCoast(float z){ return 5.0 * sin(z * 0.0052 + 0.6) + 3.2 * sin(z * 0.0131 + 2.1) + 1.1 * sin(z * 0.047 + 0.4) + 0.4 * sin(z * 0.113 + 1.9); }
float shU(vec2 p){ float n = max(0.0, -p.y - 836.0), s = max(0.0, p.y - 912.0); return p.x - shCoast(p.y) * smoothstep(470.0, 560.0, p.x) + n * n * 0.024 + s * s * 0.034; }
float shJit(float z){ return 0.012 * z + 1.1 * sin(z * 0.0113 + 0.7) + 0.7 * sin(z * 0.031 + 2.2) + 0.35 * sin(z * 0.083 + 4.0); }
float shCrest(float n, float z){ return (0.78 + 0.22 * sin(n * 0.9)) * (0.6 + 0.3 * sin(z * 0.023 + n * 2.39 + sin(n * 1.7) * 2.0) + 0.14 * sin(z * 0.071 + n) * sin(z * 0.17 + n * 3.1)); }
float shRun(float n, float z){ return 6.4 * (0.42 + 0.62 * shCrest(n, z)) * (0.9 + 0.1 * sin(z * 0.31 + n * 2.0)); }
// x: how far up the beach the water is now (m), y: part of the run 0..1, z: number of the wave
vec3 shSwash(float z, float t){ float p = (t + shJit(z)) / SHT - 0.5, n = floor(p), s = p - n; return vec3(shRun(n, z) * sin(3.14159 * pow(s, 0.62)), s, n); }
`;
// for the sea only: sea floor, long waves, breakers
export const WAVES_GLSL = `
float shSand(vec2 p, float u){ float f = max(0.0, u - 556.0), h = 0.28 - 0.2 * smoothstep(480.0, 560.0, u) - 0.034 * f * f / (f + 4.0);
  return h + 0.5 * shG(u, 652.0, 15.0) - 0.22 * shG(u, 622.0, 12.0) - 0.036 * max(0.0, u - 664.0); }
float shWid(float q, float o){ return 11.0 + 4.5 * sin(q * 0.031 + 0.5) + 2.8 * sin(q * 0.083 + 1.1) + 1.5 * sin(q * 0.21) + o * 11.0; }
float shSkirt(float s, float w){ return s <= 0.0 ? 0.06 : s < w ? 0.06 - 0.74 * s * s / (w * w) * (0.45 + 0.55 * s / w) : -0.68 - (s - w) * 0.085 - (s - w) * (s - w) * 0.0012; }
float shBox(vec2 p, vec4 r){ vec2 d = abs(p - r.xy) - r.zw; return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0); }
float shBed(vec2 p, float u){ float h = -30.0, az = abs(p.y); if (p.x > 429.0 || (p.x > 405.0 && az > 839.99)) h = shSand(p, u) - 0.035 * max(0.0, 430.0 - p.x);
  if (p.x < 500.0 && az > 839.99) { float s = az - 840.0 + 1.8 * max(0.0, -786.0 - p.x) + 2.0 * max(0.0, p.x - 430.0); if (s < 190.0) h = max(h, shSkirt(s, shWid(p.x + (p.y < 0.0 ? 0.0 : 300.0), smoothstep(300.0, 432.0, p.x) * (p.y < 0.0 ? 6.3 : 11.6)))); }
  if (p.x < -780.0) { vec2 d = abs(p - vec2(${APT[0]}.0, ${APT[1]}.0)) - vec2(${APT[2]}.0, ${APT[3]}.0); vec2 e = abs(p - vec2(${WST[0].toFixed(1)}, ${WST[1].toFixed(1)})) - vec2(${WST[2].toFixed(1)}, ${WST[3].toFixed(1)}); float s = min(length(max(d, 0.0)) + min(max(d.x, d.y), 0.0) + 3.0 * max(0.0, p.x + 806.0), length(max(e, 0.0)) + min(max(e.x, e.y), 0.0)); ${ARMY.map((r) => `s = min(s, shBox(p, vec4(${r.map((v) => v.toFixed(1)).join(', ')})));`).join(' ')} if (s < 160.0) h = max(h, shSkirt(s - 0.5, shWid(p.x - p.y + 90.0, 0.25))); }
  return h; }
float shOpen(vec2 p){ return 0.16 + 0.84 * smoothstep(430.0, 640.0, p.x) * (1.0 - 0.5 * smoothstep(1100.0, 900.0, abs(p.y)) * smoothstep(560.0, 430.0, p.x)); }
// xy: slope, z: height
vec3 shSwell(vec2 p, float t){ vec3 r = vec3(0.0);
${W.map((w) => `  { vec2 d = vec2(${w[0].toFixed(3)}, ${w[1].toFixed(3)}); float a = dot(p, d) * ${w[2].toFixed(4)} - t * ${w[3].toFixed(4)}; r += vec3(d * cos(a) * ${(w[4] * w[2]).toFixed(5)}, sin(a) * ${w[4].toFixed(4)}); }`).join('\n')}
  return r; }
float shShape(float f, float k){ return smoothstep(0.16 + 0.24 * k, 0.5, f) * (1.0 - smoothstep(0.5, 0.94, f)); }
// breakers: x height, y slope towards the sea, z white water of the roller, w what the breaker leaves behind
vec4 shSurf(float d, float z, float t, float depth){
  float c = sqrt(${KA.toFixed(5)} * d + ${KB.toFixed(5)}), P = (t + ${KC.toFixed(5)} * (c - ${KD.toFixed(5)}) + shJit(z)) / SHT, n = floor(P), f = P - n;
  float k = f + (0.5 * sin(z * 0.019 + n * 1.9) + 0.3 * sin(z * 0.057 + n * 2.7)) / SHT * 4.0 * f * (1.0 - f), steep = smoothstep(60.0, 24.0, d), out1 = 1.0 - smoothstep(45.0, 95.0, d);
  float E = shCrest(n, z), lim = 0.52 * depth + 0.03, H = min(0.5 * E, lim) * out1, s0 = shShape(k, steep), s1 = shShape(k + 0.02, steep);
  float brk = smoothstep(0.0, 0.15, 0.5 * E - lim * 0.7), b0 = smoothstep(0.0, 0.15, 0.5 * shCrest(n - 1.0, z) - lim * 0.7), roll = smoothstep(0.4, 0.455, k) * (1.0 - smoothstep(0.5, 0.56, k));
  float age = (k - 0.5) * SHT, trail = k > 0.5 ? brk * exp(-age * 0.42) : b0 * exp(-(age + SHT) * 0.42);
  return vec4(H * (s0 - 0.9 * f * (1.0 - f)), H * ((s1 - s0) / 0.02 - 0.9 * (1.0 - 2.0 * f)) / (SHT * c), roll * brk, trail); }
`;
