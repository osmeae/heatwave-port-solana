// What can be turned up and down, how much each step hurts the eye, and roughly what it costs. Plain data and arithmetic, no three.js and no
// browser: the game (core/autotune.js), the brain (core/tuner.js) and the simulation (tests/tuner-sim.mjs) all use this one table.
//
// A set of knobs: pr         pixels of the 3D picture per CSS pixel, out: pixels of the canvas per CSS pixel; from pr to out it is upscaled (core/upscale.js)
//                 ao         samples of the contact shade, 0 = none       shadow     size of a shadow map       shadowRate 0..2: how rarely far ones are redrawn
//                 reach      how far sun shadows go (share of the full distance)   bloom 2 full, 1 half size     mirror     size of what cars mirror, 0 = sky only
//                 blades     share of the grass blades                   drawDist   how far small things are drawn       detail     1 = full, 2 = coarser models twice as near
//                 peds, traffic   how many people and cars
export const QUALITY = {
  ultra: { pixelRatio: 2, shadowSize: 4096, shadowRate: 0, reach: 1, cascades: 3, ao: 24, bloom: 2, mirror: 256, blades: 1, drawDist: 1, detail: 1, peds: 60, traffic: 46, lampLights: 14, smaa: true, sharpen: 1 },
  high: { pixelRatio: 1.5, shadowSize: 2048, shadowRate: 0, reach: 1, cascades: 3, ao: 16, bloom: 2, mirror: 128, blades: 1, drawDist: 0.9, detail: 1, peds: 48, traffic: 38, lampLights: 10, smaa: true, sharpen: 1 },
  medium: { pixelRatio: 1.25, shadowSize: 2048, shadowRate: 1, reach: 1, cascades: 3, ao: 16, bloom: 1, mirror: 0, blades: 1, drawDist: 0.75, detail: 1.15, peds: 36, traffic: 30, lampLights: 6, smaa: true, sharpen: 1 },
  low: { pixelRatio: 1, shadowSize: 1024, shadowRate: 0, reach: 1, cascades: 2, ao: 0, bloom: 1, mirror: 0, blades: 0, drawDist: 0.6, detail: 1.3, peds: 24, traffic: 22, lampLights: 3, smaa: false, sharpen: 1, lean: 1 },
};
const PHONE = { pixelRatio: 1.5, shadowSize: 2048, cascades: 1, ao: 0, bloom: 0, mirror: 0, blades: 0, smaa: false, drawDist: 0.5, detail: 1.3, peds: 14, traffic: 13, lampLights: 2, lean: 1, hwPh: 1 };
// Phones and tablets with enough memory (hwRich in core/vendor-hooks.js; passed as phone = 2) get the shaders of a computer with a smaller top: contact shade,
// glow, smooth edges, surface detail, two shadow maps, grass. RICH: the same phones when they turned out too slow for that (light shaders, but sharp and full).
const FINE = { pixelRatio: 2, shadowSize: 2048, shadowRate: 1, reach: 1, cascades: 2, ao: 16, bloom: 1, mirror: 128, blades: 1, smaa: true, drawDist: 0.82, detail: 1, peds: 28, traffic: 24, lampLights: 4, hwPh: 1 };
const LESS = { medium: { pixelRatio: 1.4, shadowSize: 1536, ao: 8, mirror: 0, blades: 0.55, drawDist: 0.68, detail: 1.15, peds: 20, traffic: 18 }, high: { pixelRatio: 1.7, peds: 24, traffic: 20, drawDist: 0.75 } };
const RICH = { shadowSize: 2048, drawDist: 0.7, detail: 1.15, peds: 22, traffic: 20 };
// the best that the light kind of picture can do on a computer: how much of it a machine gets is measured
export const LIGHT_TOP = { pixelRatio: 2, shadowSize: 2048, drawDist: 0.8, detail: 1, peds: 36, traffic: 30 };
// the settings of a quality; phones (and the safe start) get their own light set whatever is chosen
export function preset(name, phone) { const q = { ...(QUALITY[name] || QUALITY.high) }; if (!phone) return q; if (phone === 2 && name !== 'low') return { ...q, ...FINE, ...LESS[name] }; const n = { low: 0, medium: 1, high: 2, ultra: 3 }[name] || 0; return { ...q, ...PHONE, pixelRatio: [1.25, 1.5, 1.75, 2][n], drawDist: Math.min(q.drawDist, PHONE.drawDist), peds: Math.min(q.peds, PHONE.peds), traffic: Math.min(q.traffic, PHONE.traffic), shadowRate: 0, reach: 1 }; }
// the most that "Auto" may ask of a device
export const topOf = (env) => (env.phone ? (env.lean ? { ...preset('ultra', true), ...(env.phone === 2 ? RICH : {}) } : preset('ultra', 2)) : env.lean ? { ...preset('low'), ...LIGHT_TOP } : QUALITY.ultra);
const PASSES = (k, env) => (env.lean ? (env.phone ? 1 : 2) : (env.phone ? [1.8, 1.45, 1.25] : [2.5, 1.75, 1.4])[k.shadowRate]); // shadow maps drawn per picture

const KEYS = { pixelRatio: 'pr', shadowSize: 'shadow' }, NAMES = ['pixelRatio', 'ao', 'shadowSize', 'shadowRate', 'reach', 'bloom', 'mirror', 'blades', 'drawDist', 'detail', 'peds', 'traffic'];
export function knobsOf(q) { const k = { out: 2 }; for (const n of NAMES) k[KEYS[n] || n] = q[n]; return k; }

// steps of every knob from best to cheapest, and how much each of them hurts: 1 = seen only side by side, 3 = seen when one knows it, 6 = seen by everyone
const LEVELS = {
  ao: [[24, 0], [16, 0.3], [8, 1.3], [0, 6]], shadow: [[4096, 0], [2048, 1], [1536, 3.2], [1024, 6]], shadowRate: [[0, 0], [1, 0.7], [2, 2]], reach: [[1, 0], [0.8, 1], [0.6, 3]], bloom: [[2, 0], [1, 0.5]], mirror: [[256, 0], [128, 0.3], [0, 3.2]],
  blades: [[1, 0], [0.55, 1], [0, 4]], drawDist: [[1, 0], [0.9, 0.6], [0.82, 1.3], [0.75, 2.2], [0.68, 3.4], [0.62, 4.8]], detail: [[1, 0], [1.15, 0.2], [1.35, 0.8], [1.7, 2], [2.1, 4]], peds: [[60, 0], [48, 0.5], [36, 1.8], [28, 3.4], [20, 6]], traffic: [[46, 0], [38, 0.4], [30, 1.4], [24, 2.8], [18, 5]],
};
const LEAN = { ...LEVELS, shadow: [[2048, 0], [1024, 0.8], [768, 2.8]], reach: [[1, 0], [0.75, 2]], ao: [], bloom: [], mirror: [], blades: [], drawDist: [[0.8, 0], [0.7, 0.6], [0.6, 1.4], [0.5, 2.6], [0.42, 4.4]], detail: [[1, 0], [1.15, 0.3], [1.3, 0.8], [1.7, 2], [2.2, 3.8]], peds: [[36, 0], [28, 0.9], [22, 1.8], [18, 2.8], [14, 4.2], [10, 6]], traffic: [[30, 0], [22, 1.2], [17, 2.4], [13, 3.8], [9, 5.8]] };
const PR_STEP = 0.945, OUT_STEP = 0.82, MOST = 1 / 0.55, MOST_OVER = 1 / 0.36; // each step of the picture size saves about a tenth of the pixels; upscaling does no more than 55% -> 100% (over time: 36%)
const table = (env) => (env.lean ? LEAN : LEVELS), rising = (n) => n === 'shadowRate' || n === 'detail';
const lossAt = (L, v, up) => { for (let i = 0; i < L.length; i++) { const [a, l] = L[i]; if (up ? v <= a : v >= a) { if (!i || v === a) return l; const [b, m] = L[i - 1]; return m + ((l - m) * (v - b)) / (a - b); } } return L.length ? L[L.length - 1][1] : 0; };

// env: { w, h, dpr, lean, phone, once, full }: window in CSS pixels, pixels per CSS pixel of the screen; lean: the light shaders of Low; once: every point is painted
// only once (core/prepass.js); over: many small pictures become a big one (core/temporal.js); full: the player wants every pixel of the screen, whatever it costs; most: the largest canvas that
// this machine brings to the screen in time (found out by core/tuner.js)
// The smallest canvas: 1.25 on fine screens, 1 on ordinary ones, less only on huge ones (a 4K monitor without scaling)
export const outMin = (env) => Math.min(env.dpr, env.dpr >= 1.5 ? 1.25 : Math.min(1, Math.max(0.6, Math.sqrt(2.1e6 / (env.w * env.h)))));
// The size of the picture that still looks sharp once core/upscale.js has made it bigger: two thirds of a fine screen in both directions, four fifths of an ordinary one.
// Below it everybody says "blurry", and an Ultra that looks blurry has no point.
// Where the picture is put together over time (env.over, core/temporal.js) half of a fine screen and three fifths of an ordinary one look the same as that.
export const sharpOf = (env) => (env.over ? Math.max(Math.min(env.dpr, 2) * 0.5, Math.min(env.dpr, 1.1) * 0.62) : Math.max(Math.min(env.dpr, 2) / 1.5, Math.min(env.dpr, 1.1) * 0.8));
// What core/temporal.js costs against core/upscale.js (counted for an Intel UHD 630) and how sharp it looks. up: the big step, small: the 3D picture with its cheaper light (world/leanlight.js),
// both as a share of the old cost; looks: a 3D picture of this size looks at least as sharp as one of `looks` times the size (each way) used to, also while walking and turning
export const WORTH = { up: 0.95, small: 0.73, looks: 1.4 };
// nobody sees more than ~1.7 pixels per CSS pixel; below that the loss grows with the size of a pixel. A canvas smaller than the screen is stretched by the browser, softly: worse than a smaller picture
export function loss(k, env, pictureOnly) {
  const T = table(env); let l = 5 * Math.max(0, (Math.min(env.dpr, 1.7) / Math.min(k.out, k.pr * (env.over ? WORTH.looks : 1))) ** 2 - 1) + 4 * Math.max(0, (Math.min(env.dpr, 2) / k.out) ** 2 - 1); if (pictureOnly) return l;
  for (const n in T) if (T[n].length) l += lossAt(T[n], k[n], rising(n)); return l;
}
export const effectsLoss = (k, env) => loss(k, env) - loss(k, env, true);

// ---- what a frame costs, in ms on the yardstick machine (graphics: Radeon Pro 5300M; processor: its Intel i7). Only the proportions matter,
// the speed of the real machine is measured while playing.
export function gpuCost(k, env) {
  const A = (env.w * env.h) / 1e6, M = A * k.pr * k.pr, O = A * k.out * k.out, L = env.lean, passes = PASSES(k, env), V = env.over;
  let ms = 0.35 + 0.35 * k.drawDist + 0.3 / k.detail + (L ? 1.5 : env.once ? 1.6 : 2.2) * (V ? WORTH.small : 1) * M + (env.once ? 0.35 : 0) + passes * (0.08 + 0.14 * k.reach + 0.28 * (k.shadow / 2048) ** 2) + 0.012 * (k.peds + k.traffic) + 0.25 * k.blades;
  if (k.ao) ms += M * (0.35 + 0.25 * (0.55 + 0.075 * k.ao)); if (k.bloom) ms += M * (k.bloom > 1 ? 0.16 : 0.07); if (k.mirror) ms += k.mirror > 128 ? 0.25 : 0.12;
  return ms + M * (L ? 0.2 : 0.45) + O * (V ? 0.2 * WORTH.up : k.pr < k.out * 0.985 ? (L ? 0.15 : 0.2) : 0.07);
}
export function cpuCost(k, env) {
  const passes = PASSES(k, env);
  return 2.1 + 1.0 * k.drawDist + 0.35 / k.detail + passes * (0.12 + 0.12 * k.reach) + 0.024 * k.peds + 0.03 * k.traffic + (k.ao ? 0.35 : 0) + (k.mirror ? 0.08 : 0) + 0.1 * k.blades + (env.lean ? 0 : 0.5);
}

// ---- the ladder: from `top` to the cheapest set, one small step at a time; always the step that saves most for the least harm
const GPU = ['pr', 'out', 'ao', 'shadow', 'shadowRate', 'reach', 'bloom', 'mirror', 'blades', 'drawDist', 'detail', 'peds', 'traffic'], CPU = ['shadowRate', 'reach', 'drawDist', 'detail', 'peds', 'traffic', 'ao', 'mirror', 'blades'];
function lower(k, n, env, st) {
  if (n === 'pr') { let v = k.pr * PR_STEP; if (v < st.pr) v = k.pr > st.pr * 1.01 ? st.pr : 0; return !v || v * (env.over ? MOST_OVER : MOST) < k.out * 0.999 ? null : { ...k, pr: v }; }
  if (n === 'out') { const lo = outMin(env), v = Math.max(lo, k.out * OUT_STEP, k.pr); return st.first || k.out <= Math.max(lo, k.pr) * 1.02 ? null : { ...k, out: v }; }
  const up = rising(n); for (const [v, l] of table(env)[n] || []) if (up ? v > k[n] + 1e-6 : v < k[n] - 1e-6) return l > st.most ? null : { ...k, [n]: v }; return null;
}
// The ladder has three parts, and the tuner knows where they end (L.sharp, L.soft): first what nobody misses, with a sharp picture · then a slightly softer picture · then whatever helps.
// The last part comes only after the slower rhythm (core/tuner.js). chosen: a quality the player picked by hand keeps its look and its sharpness longer than "Auto" does.
export function ladder(top, env, kind, chosen) {
  const cost = kind === 'cpu' ? cpuCost : gpuCost, names = (kind === 'cpu' ? CPU : GPU).filter((n) => !env.full || (n !== 'pr' && n !== 'out')); let k = { ...top, out: Math.min(top.out || 2, env.dpr) }; k.pr = env.full ? k.out : Math.min(top.pr, k.out); if (env.most && !env.full && env.most < k.out) { k.out = Math.max(outMin(env), env.most); k.pr = Math.min(k.pr, k.out); } const L = [k], S = sharpOf(env);
  const V = env.over, parts = [{ first: 1, most: chosen ? 1.05 : 1.45, pr: S }, chosen ? { most: 1.45, pr: S * (V ? 0.9 : 0.87) } : { most: 9, pr: S * (V ? 0.9 : 0.72) }, { most: 9, pr: V ? S * (chosen ? 0.86 : 0.7) : 0 }]; // (never a third of the screen again: below half of it everybody reads "blurry", on the screen and in the settings)
  for (const st of parts) {
    for (let i = 0; i < 90; i++) {
      let best = null, r = 1e9; const c = cost(k, env), l = loss(k, env);
      for (const n of names) { const q = lower(k, n, env, st); if (!q) continue; const save = c - cost(q, env); if (save <= c * 0.003) continue; const v = (loss(q, env) - l + 0.01) / save; if (v < r) { r = v; best = q; } }
      if (!best) break; k = best; L.push(k);
    }
    if (st.first) L.sharp = L.length - 1; else if (L.soft === undefined) L.soft = L.length - 1;
  }
  return L;
}
// two ladders (graphics card, processor) are climbed on their own; every knob takes the cheaper of the two wishes
export function merge(a, b) { const k = {}; for (const n in a) k[n] = rising(n) ? Math.max(a[n], b[n]) : Math.min(a[n], b[n]); return k; }

// which of the four names fits a set of knobs best (for the settings screen). What nobody misses hardly counts for the name
const nameLoss = (k, env) => { const T = table(env); let l = 0; for (const n in T) if (T[n].length) { const x = lossAt(T[n], k[n], rising(n)); l += x <= 1.45 ? x * 0.35 : x; } return l; };
export function nameOf(k, env) { if (env.lean) return 'low'; const l = nameLoss(k, env), at = (n) => nameLoss(knobsOf(env.phone ? preset(n, env.phone) : QUALITY[n]), env); return l < (at('ultra') + at('high')) / 2 ? 'ultra' : l < (at('high') + at('medium')) / 2 ? 'high' : l < at('medium') * 2 ? 'medium' : 'low'; }

// ---- what the name of a graphics card promises: how many yardstick-ms it does per real ms. Only the first guess, measuring decides.
const CARDS = [
  [/SwiftShader|llvmpipe|softpipe|Software|Basic Render|Mesa Offscreen/i, 0.01],
  [/RTX (4|5)0[789]0|RTX 3090|RX (79|90)\d0/i, 6], [/RTX (3|4|5)0[56]0|RTX (20|30)[678]0|GTX 1080|RX (6[789]|76|77|78)\d0/i, 3], [/RTX|GTX 1[06][567]0|RX (5[5-9]|6[456])\d0|Vega (56|64)|Radeon VII/i, 1.6], [/GTX (9[678]0|1050)|RX (4|5)[678]0|Quadro (P|T|RTX)|RTX? ?A\d000/i, 0.9],
  [/Apple M\d+ (Max|Ultra)/i, 2.6], [/Apple M\d+ Pro/i, 1.7], [/Apple M[3-9]/i, 1.3], [/Apple M[12]/i, 0.9], [/Apple A1[5-9]|Apple A2\d/i, 0.55],
  [/Pro 5[56]00M|Pro 5[56]00|Pro (Vega|W?[567]\d00)|Pro 580/i, 1.15], [/Pro 5300/i, 1], [/Pro (4|5)[56]\d|Radeon Pro/i, 0.6],
  [/Arc/i, 1.4], [/Iris\W*(\(R\)\W*)?Xe|Xe Graphics|UHD Graphics 7[5-9]\d|Intel(\(R\))?\s*Graphics(?!\s*\d)/i, 0.35], [/Iris/i, 0.2], [/UHD Graphics|HD Graphics (5|6)\d\d/i, 0.13], [/HD Graphics( [2-4]\d{3}|\s*$|\s*\(|\s*,| Family)|GMA|Media Accelerator/i, 0.05], [/Intel/i, 0.13],
  [/Radeon\W*(\(TM\)\W*)?([67][68]0M|8[0-9]0M)/i, 0.6], [/Radeon\W*(\(TM\)\W*)?(R[2-7]|HD \d)|Vega [3-9]\b|Vega 1[01]/i, 0.18], [/Radeon|AMD/i, 0.35],
  [/GeForce (8|9)\d{2,3}|GeForce G(T|TS)? ?\d{3}\b|GeForce \d{3}M?\b|GT [1-7]\d{2,3}\b|NVS|Quadro (K|FX)/i, 0.15], [/\bMX ?\d{3}/i, 0.4], [/GeForce|NVIDIA/i, 1],
  [/Adreno\W*(\(TM\)\W*)?(7[3-9]|8)\d/i, 0.4], [/Adreno|Mali|PowerVR|Vivante|VideoCore|Xclipse|Immortalis/i, 0.14], [/Apple/i, 0.6],
];
// low: start with the light kind of picture. An Intel UHD 630 is as fast at 30 pictures a second with it as with the full one at half the people, a third fewer pixels and no grass
export function guessCard(name, cores = 8, memory = 8) {
  name = String(name || ''); let g = 0.5; for (const [re, v] of CARDS) if (re.test(name)) { g = v; break; }
  const c = Math.min(1.1, 0.35 + cores * 0.08); return { g, c, low: g < 0.16 || (cores <= 2 && g < 0.5) || memory <= 2 };
}
