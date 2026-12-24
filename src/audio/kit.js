// Building blocks shared by all recipes: thumps, bursts of noise, clicks, struck metal and glass. Times in seconds, frequencies in Hz.
import { TAU, mk, noise, filt, env, add, ring, tap, plate, hit, mul, norm, level, fade, loopify, BQ, clamp } from './dsp.js';

// deep thump whose pitch drops quickly, like a hit on something big and soft
export function thump(d, sr, at, f0, f1, tau, g, drop = 0.03, att = 0.002) {
  const o = Math.round(at * sr), n = Math.min(d.length - o, Math.round(tau * 7 * sr)); let p = 0;
  for (let i = 0; i < n; i++) { const t = i / sr; p += (TAU * (f1 + (f0 - f1) * Math.exp(-t / drop))) / sr; d[o + i] += Math.sin(p) * g * (t < att ? t / att : Math.exp(-(t - att) / tau)); } return d;
}
// a body being hit: a short drop in pitch, a handful of tones above it and a puff of noise. `hard` 0 = padded, 1 = stiff
export function thud(d, sr, R, at, f, tau, g, hard = 0.4) {
  thump(d, sr, at, f * 1.7, f, tau * 0.8, g * 0.5, 0.012, 0.0015); const m = []; for (const [k, a, t] of [[1.52, 0.55, 0.85], [2.2, 0.5, 0.7], [3.1, 0.42, 0.55], [4.6, 0.36, 0.42], [6.7, 0.28, 0.34], [9.5, 0.2, 0.26]]) m.push([f * k * R.in(0.93, 1.07), a * R.in(0.7, 1.2) * (0.55 + hard * 0.7), tau * t * 6.9]);
  ring(d, tap(sr, 2.2 - hard * 1.7), sr, at, m, g); burst(d, sr, R, at, { type: 'lp', f: f * (5 + 16 * hard), tau: tau * 0.4, g: g * (0.55 + 0.35 * hard) }); return burst(d, sr, R, at, { type: 'bp', f: 1300 + 2200 * hard, q: 0.5, tau: tau * 0.13 + 0.002, g: g * 0.5 * hard });
}
// burst of filtered noise. f may be [from, to]
export function burst(d, sr, R, at, { type = 'bp', f = 1000, q = 0.7, att = 0.001, tau = 0.05, slow = 0, share = 0, g = 1, kind = 'white', len = 0 }) {
  const n = Math.min(d.length - Math.round(at * sr), Math.round((len || att + Math.max(tau, slow) * 6.5) * sr)); if (n < 8) return d; const a = noise(n, R, kind), move = Array.isArray(f) ? (t) => f[0] * Math.pow(f[1] / f[0], clamp(t / (att + tau * 2.5), 0, 1)) : f;
  filt(a, sr, type, move, q); if (q <= 1 && type !== 'bp') filt(a, sr, type, move, q); env(a, sr, hit(att, tau, slow, share)); return add(d, a, at * sr, g);
}
// something hard and small hitting something: list of tones
export const strike = (d, sr, R, at, list, g, ms = 0.35) => ring(d, tap(sr, ms, null), sr, at, list, g);
export const metal = (d, sr, R, at, f, t60, g, n = 9, ms = 0.4, o) => ring(d, tap(sr, ms, null), sr, at, plate(R, f, n, t60, o), g);
// falling and sliding bits: many small strikes, getting rarer and quieter
export function scatter(d, sr, R, at, dur, count, one) { for (let i = 0; i < count; i++) { const k = Math.pow(R(), 1.7); one(at + k * dur, (1 - k * 0.8) * R.in(0.3, 1)); } return d; }
export const glassTones = (R, f = 2600) => { const l = []; for (let i = 0; i < 5; i++) l.push([f * R.in(0.8, 3.1), R.in(0.3, 1), R.in(0.04, 0.22)]); return l; };
// slowly changing random value between 0 and 1, `hz` changes per second, seamless over n samples
export function drift(n, sr, R, hz) { const k = Math.max(2, Math.round((n / sr) * hz)), v = Array.from({ length: k }, () => R()), o = new Float32Array(n); for (let i = 0; i < n; i++) { const p = (i / n) * k, j = p | 0, t = p - j, s = t * t * (3 - 2 * t); o[i] = v[j % k] * (1 - s) + v[(j + 1) % k] * s; } return o; }
// steady noise of a given colour as a seamless loop; shape: list of [filter type, Hz, q, dB]
export function bed(sr, R, sec, shape, { kind = 'white', wave = 0, hz = 2 } = {}) { const a = noise(Math.round((sec + 0.5) * sr), R, kind); for (const [t, f, q, g] of shape) filt(a, sr, t, f, q, g); const l = loopify(a, sr, 0.5); if (wave) { const w = drift(l.length, sr, R, hz); for (let i = 0; i < l.length; i++) l[i] *= 1 - wave + 2 * wave * w[i]; } return level(l, 0.1); }
export { TAU, mk, noise, filt, env, add, ring, tap, plate, hit, mul, norm, level, fade, loopify, BQ, clamp };
