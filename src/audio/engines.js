// Engines, worked out from what an engine does: every cylinder lets a pressure pulse into the exhaust in firing order, no two pulses are quite
// alike, pipes and silencer ring in their own tones, the intake breathes when the throttle is open, valves and injectors tick.
// One engine is a set of loops at a few speeds, each with closed and open throttle. All loops hold the SAME turns of the crankshaft (same uneven
// pulses in the same order), so at play time they run in step and can be blended without beating. Left channel = exhaust, right = intake + engine bay.
import { TAU, BQ, clamp, rng, rms, mul, filtLoop } from './dsp.js';

// fire: crank angle of each exhaust pulse in one working cycle (720 degrees) and the pipe it goes into.
// head, pipe: metres of manifold and exhaust. mute: silencer (Hz above which it swallows sound) with closed / open throttle. rasp: hiss of the gas.
// air: [Hz, loudness, sharpness] of the intake. tick: valves and injectors. knock: diesel. vary: how much pulses differ, idle / pulling.
const even = (n, pipes = 1) => Array.from({ length: n }, (_, i) => [(720 / n) * i, i % pipes]);
export const ENGINES = {
  four: { idle: 760, red: 6300, fire: even(4), head: 0.5, pipe: 2.55, mute: [1100, 2300], rasp: 0.2, air: [[118, 0.7, 3], [265, 1, 3.5], [610, 0.5, 3], [1350, 0.22, 2]], tick: 0.55, vary: [0.22, 0.14], bands: [820, 1350, 2200, 3500, 5200] },
  six: { idle: 680, red: 6200, fire: even(6, 2), head: 0.55, pipe: 3.4, mute: [950, 2000], rasp: 0.17, air: [[105, 0.8, 3], [225, 1, 3], [520, 0.45, 3], [1100, 0.2, 2]], tick: 0.4, vary: [0.17, 0.09], bands: [740, 1250, 2050, 3300, 5000] },
  // big V8: each bank fires unevenly (90-180-270 degrees apart); that is the burble
  vee: { idle: 640, red: 6000, fire: [[0, 0], [90, 1], [180, 1], [270, 0], [360, 1], [450, 0], [540, 0], [630, 1]], head: 0.8, pipe: 3.0, split: 0.3, mute: [900, 2200], rasp: 0.2, air: [[82, 1, 2.6], [190, 0.8, 3], [430, 0.5, 2.5], [980, 0.22, 2]], tick: 0.3, vary: [0.24, 0.08], bands: [680, 1150, 1900, 3100, 4700] },
  // sports V8 with a flat crank: both banks fire evenly, short open pipes, revs high
  race: { idle: 950, red: 8500, fire: even(8, 2), head: 0.42, pipe: 1.7, split: 0.2, mute: [1900, 4600], rasp: 0.3, air: [[210, 0.6, 2.5], [480, 1, 3.2], [1050, 0.8, 3], [2300, 0.35, 2]], tick: 0.35, vary: [0.15, 0.05], bands: [1000, 1700, 2800, 4400, 6700] },
  turbo: { idle: 820, red: 7300, fire: even(6), head: 0.4, pipe: 2.3, mute: [1300, 3000], rasp: 0.32, air: [[150, 0.6, 2.5], [340, 0.8, 3], [820, 0.6, 2.5], [1900, 0.35, 1.6]], tick: 0.4, vary: [0.16, 0.09], bands: [880, 1500, 2450, 3900, 6000] },
  diesel: { idle: 780, red: 4300, fire: even(4), head: 0.7, pipe: 3.6, mute: [800, 1300], rasp: 0.16, air: [[95, 0.8, 3], [240, 0.7, 3], [700, 0.3, 2]], tick: 0.5, knock: 1, vary: [0.15, 0.12], bands: [800, 1350, 2150, 3400] },
  heavy: { idle: 580, red: 2500, fire: even(6), head: 0.9, pipe: 4.4, mute: [700, 1100], rasp: 0.18, air: [[62, 1, 2.5], [150, 0.7, 3], [420, 0.35, 2]], tick: 0.35, knock: 0.85, vary: [0.12, 0.11], bands: [600, 950, 1450, 2100] },
};
const TURNS = 40; // working cycles in one loop: long enough that nobody hears it repeat

// how the pulses of one engine differ, the same for every loop of it
function cast(E, turns, seed) {
  const R = rng(seed), n = E.fire.length, own = E.fire.map(() => R.pm(1)), late = E.fire.map(() => R.pm(1)), w = new Float32Array(turns * n), j = new Float32Array(turns * n); let slow = 0;
  for (let i = 0; i < w.length; i++) { slow = slow * 0.86 + R.gauss() * 0.3; w[i] = own[i % n] * 0.5 + slow * 0.55 + R.gauss() * 0.55; if (R() < 0.012) w[i] -= 2.2; j[i] = late[i % n] * 0.6 + R.gauss() * 0.7; } return { w, j };
}

// gas: 0 = foot off, 1 = foot down. Returns { sr, rpm, ex, bay }
export function engineLoop(kind, sr, rpm, gas, { turns = TURNS, seed = 11 } = {}) {
  const E = ENGINES[kind], F = E.fire, nf = F.length, n = Math.round((turns * 120 * sr) / rpm); rpm = (turns * 120 * sr) / n; // exact speed of a loop of whole samples
  const spc = n / turns, deg = spc / 720, C = cast(E, turns, seed), R = rng(seed + 7), rel = clamp((rpm - E.idle) / (E.red - E.idle), 0, 1), vary = (E.vary[0] + (E.vary[1] - E.vary[0]) * Math.max(gas, Math.min(1, rel * 1.6))) * (gas ? 1 : 1.25), pipes = 1 + Math.max(...F.map((f) => f[1]));
  const gust = new Float32Array(n), breath = new Float32Array(n), out = new Float32Array(n), bay = new Float32Array(n), put = (a, i, v) => { a[((i % n) + n) % n] += v; };

  // ---------- exhaust ----------
  const rise = Math.max(1.5, sr * (gas ? 0.00016 + 0.00012 * (1 - rel) : 0.0005)), fall = sr * (gas ? 0.0009 : 0.0013) + deg * 26, lift = deg * 175, strength = gas ? 1 : 0.62;
  const chan = Array.from({ length: pipes }, () => new Float32Array(n));
  for (let c = 0; c < turns; c++) for (let k = 0; k < nf; k++) {
    const q = c * nf + k, A = strength * Math.max(0.08, 1 + C.w[q] * vary * 1.4), t0 = (c + F[k][0] / 720) * spc + C.j[q] * deg * (gas ? 1.6 : 4.5) * (1 - 0.6 * rel), i0 = Math.ceil(t0), m = Math.round(Math.max(fall * 6, lift)), X = chan[F[k][1]], a = Math.exp(-1 / rise), b = Math.exp(-1 / fall); let ea = Math.exp(-(i0 - t0) / rise), eb = Math.exp(-(i0 - t0) / fall);
    for (let i = 0; i < m; i++) { const s = i < lift ? Math.sin((Math.PI * i) / lift) : 0; put(X, i0 + i, A * ((1 - ea) * eb + (gas ? 0.09 : 0.16) * s * s)); ea *= a; eb *= b; }
  }
  const warm = Math.min(n, Math.round(sr * 0.45)), sound = 430 + 90 * gas; // speed of sound in hot gas
  for (let p = 0; p < pipes; p++) {
    const X = chan[p], Dh = Math.max(4, Math.round((2 * E.head * (1 + p * 0.3) * sr) / sound)), Dp = Math.max(8, Math.round((2 * E.pipe * (1 + p * 0.17) * sr) / (sound - 60))), Dm = Math.round(sr * 0.0021), H = new Float32Array(Dh), Pp = new Float32Array(Dp), M = new Float32Array(Dm);
    const hiss = new BQ('bp', 1500, 0.45, 0, sr), top = E.mute[0] + (E.mute[1] - E.mute[0]) * (gas ? 0.55 + 0.45 * rel : 0.2 * rel), m1 = new BQ('lp', top * 1.5, 0.5, 0, sr), kl = 1 - Math.exp(-TAU * top / sr), m2 = new BQ('hp', 34, 0.7, 0, sr); let lh = 0, lp = 0, lo = 0, dcx = 0, last = 0, ih = 0, ip = 0, im = 0; const kd = 0.985, bend = 1 + 2.8 * gas;
    for (let s = -warm; s < n; s++) {
      const i = s < 0 ? s + n : s, q = X[i], v = q + E.rasp * (0.25 + gas * 0.75) * hiss.run(R() * 2 - 1) * Math.pow(q, 1.35) * 1.7;
      lh += (H[ih] - lh) * 0.55; const h = v - 0.36 * lh; H[ih] = h; if (++ih === Dh) ih = 0;
      lp += (Pp[ip] - lp) * 0.34; const w = h - 0.47 * lp; Pp[ip] = w; if (++ip === Dp) ip = 0;
      const mm = M[im]; M[im] = w; if (++im === Dm) im = 0; let y = w * 0.72 + mm * 0.38; dcx = y - last + kd * dcx; last = y; // what leaves the pipe is the change of the flow
      y = Math.tanh(dcx * bend) / bend; lo += (y - lo) * kl; y = m2.run(m1.run(lo) + (R() * 2 - 1) * Math.abs(lo) * 0.05); if (s >= 0) out[i] += y * (p ? 1 - (E.split || 0) : 1);
    }
  }

  // ---------- intake: every cylinder sucks for half a turn and stops with a slap when its valve shuts; the air box rings softly ----------
  const suck = deg * 190, slap = Math.max(3, sr * 0.0007);
  for (let c = 0; c < turns; c++) for (let k = 0; k < nf; k++) { const q = c * nf + k, i0 = Math.round((c + (F[k][0] + 238) / 720) * spc + C.j[q] * deg), A = 1 + C.w[q] * vary * 0.6; for (let i = 0; i < suck; i++) { const s = Math.sin((Math.PI * i) / suck); put(breath, i0 + i, -A * s * s); } for (let i = 0; i < slap * 5; i++) put(breath, i0 + Math.round(suck) + i, A * 0.42 * (1 - Math.exp(-i / 2)) * Math.exp(-i / slap)); }
  { const f = E.air.map(([hz, a, q]) => [new BQ('bp', hz, q * 0.42, 0, sr), a]), h1 = new BQ('bp', 800 + 900 * rel, 0.5, 0, sr); let last = 0; const g = gas ? 1 : 0.1; for (let s = -warm; s < n; s++) { const i = s < 0 ? s + n : s, b = breath[i], d = (b - last) * 9; last = b; let y = 0; const src = d + b * 0.25 + (R() * 2 - 1) * Math.abs(b) * 0.05; for (const [F1, a] of f) y += F1.run(src) * a; y += h1.run((R() * 2 - 1) * Math.abs(b)) * (0.2 + 0.25 * gas); if (s >= 0) gust[i] = y * g; } }

  // ---------- engine bay: valves, injectors, chain; the diesel knocks ----------
  const valve = [[880, 0.7], [1650, 1], [2600, 0.8], [3900, 0.4]].map(([f, a]) => [f * R.in(0.9, 1.1), a]), burst = (at, g, list, t60) => { const i0 = Math.round(at); for (const [f, a] of list) { const r = Math.pow(0.001, 1 / (t60 * sr)), w = (TAU * f) / sr, c = 2 * r * Math.cos(w); let y1 = 0, y2 = 0, x = a * g * Math.sin(w) * R.in(0.6, 1.3); for (let i = 0, m = Math.round(t60 * sr); i < m; i++) { const y = x + c * y1 - r * r * y2; x = 0; y2 = y1; y1 = y; put(bay, i0 + i, y); } } };
  if (sr > 12000) for (let c = 0; c < turns; c++) for (let k = 0; k < nf; k++) {
    const q = c * nf + k, t = (c + F[k][0] / 720) * spc; burst(t + deg * (3 + R.pm(3)), E.tick * R.in(0.25, 1), valve, 0.007); burst(t + deg * (96 + R.pm(4)), E.tick * R.in(0.2, 0.8), valve, 0.006);
    if (E.knock) burst(t - deg * 132 + C.j[q] * deg * 2, E.knock * (gas ? 1 : 1.25) * Math.max(0.2, 1 + C.w[q] * 0.35) * (1 - 0.45 * rel), [[620, 0.9], [1240, 1.1], [1980, 1], [2750, 0.8], [3900, 0.45]].map(([f, a]) => [f * (1 + 0.04 * Math.sin(k * 2.1)), a]), 0.011);
  }
  // loudness: the exhaust sets the scale, the rest keeps its share
  mul(out, 0.1 / (rms(out) || 1)); mul(gust, (gas ? 0.062 : 0.04) / (rms(gust) || 1)); mul(bay, ((E.knock ? 0.04 : 0.017) * (gas ? 1 : 0.9)) / (rms(bay) || 1)); if (!gas) mul(gust, 0.35);
  for (let i = 0; i < n; i++) bay[i] += gust[i]; filtLoop(bay, sr, 'hp', 45); return { sr, rpm, ex: out, bay };
}
export function engineSet(kind, sr, opts) { const E = ENGINES[kind], out = []; E.bands.forEach((rpm, i) => { for (const gas of [0, 1]) if (!(opts && opts.lean) || i % 2 === 0) out.push({ gas, ...engineLoop(kind, sr, rpm, gas, opts) }); }); return out; }
