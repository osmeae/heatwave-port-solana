// Throats: people, dogs and gulls. A voice is a buzz or a hiss sent through a mouth; the mouth is three or four resonances that move.
import { TAU, mk, noise, filt, env, add, hit, mul, norm, level, fade, BQ, clamp, drift, burst } from './kit.js';
import { drive } from './dsp.js';

const VOWELS = [[730, 1150, 2500], [560, 1850, 2550], [310, 2250, 2950], [480, 930, 2400], [340, 850, 2300], [640, 1250, 2450], [420, 2000, 2650]];
// one sound of the mouth. pitch(t), open(t) in seconds; F: resonances [Hz, width, gain], may be functions of t; breath: share of hiss; rough: tearing of the voice
export function throat(d, sr, R, at, sec, { pitch, loud, F, breath = 0.08, rough = 0, tilt = 0.5, g = 1 }) {
  const n = Math.min(Math.round(sec * sr), d.length - Math.round(at * sr)), o = Math.round(at * sr); if (n < 8) return d; const B = F.map(([f, w]) => new BQ('bp', typeof f === 'function' ? f(0) : f, (typeof f === 'function' ? f(0) : f) / w, 0, sr)); let p = R(), lp = 0, sub = 0, jit = 0;
  for (let i = 0; i < n; i++) {
    const t = i / sr; if ((i & 31) === 0) { for (let k = 0; k < F.length; k++) { const f = F[k][0]; if (typeof f === 'function') B[k].set('bp', f(t), f(t) / F[k][1], 0, sr); } jit = R.pm(1); }
    const f0 = pitch(t) * (1 + jit * (0.006 + rough * 0.05)); p += f0 / sr; if (p >= 1) { p -= 1; sub = R.pm(rough); } const u = p < 0.62 ? Math.sin(Math.PI * p / 0.62) ** 2 : 0, x = (u - lp) * (1 - tilt) * 6 + u * tilt; lp = u; // air through the vocal cords
    const s = x * (1 + sub) + (R() * 2 - 1) * (breath + breath * 2 * u); let y = 0; for (let k = 0; k < B.length; k++) y += B[k].run(s) * F[k][2]; d[o + i] += y * loud(t) * g;
  } return d;
}
const bump = (len, a = 0.03, r = 0.06) => (t) => clamp(t / a, 0, 1) * clamp((len - t) / r, 0, 1);

// Somebody talking, too far away to be understood: syllables, breaths, sentences that rise and fall
export function speak(R, sr, sec, { f0 = 120, size = 1, pace = 4.6, hiss = 0.5, pause = 0.3, bright = 1 } = {}) {
  const d = mk(sec, sr); let t = R.in(0, 0.6), line = 1, left = R.in(5, 14), v = R.pick(VOWELS);
  while (t < sec - 0.3) {
    if (left-- <= 0) { t += R.in(0.25, 1.4) * (pause / 0.3); left = R.in(4, 16); line = R.in(1, 1.18); if (t > sec - 0.35) break; } line *= 0.985; const len = R.in(0.6, 1.35) / pace, w = R.pick(VOWELS), a = v, stress = R() < 0.3 ? 1.35 : R.in(0.6, 1), up = R() < 0.1 ? 1.25 : 1, len2 = Math.min(len * 1.05, sec - t - 0.02), p0 = f0 * line * stress ** 0.35;
    if (R() < hiss) { const s = R() < 0.4; burst(d, sr, R, Math.max(0, t - 0.03), { type: 'bp', f: s ? R.in(4200, 6200) : R.in(1600, 3200), q: 1.1, att: s ? 0.025 : 0.004, tau: s ? 0.04 : 0.014, g: R.in(0.05, 0.16) * bright }); }
    throat(d, sr, R, t, len2, { pitch: (x) => p0 * (1 + (up - 1) * (x / len2) + 0.05 * Math.sin(x * 9)), loud: bump(len2, 0.035, len2 * 0.5), breath: 0.05, tilt: 0.55, g: stress, F: [0, 1, 2].map((k) => [(x) => (a[k] + (w[k] - a[k]) * clamp((x / len2) * 1.7 - 0.2, 0, 1)) * size, [90, 130, 190][k], [1, 0.62, 0.34 * bright][k]]) }); v = w; t += len * R.in(0.85, 1.15);
  } return d;
}
// scream: pitch shoots up, hangs there trembling, breaks down; the voice tears
export function scream(R, sr, { f0 = 980, size = 1, sec = 0.9 } = {}) {
  const d = mk(sec + 0.35, sr), top = f0 * R.in(0.92, 1.12), len = sec * R.in(0.85, 1.05), w = R.in(5.5, 8), wob = R.in(0.01, 0.03), peakAt = R.in(0.12, 0.22);
  throat(d, sr, R, 0.005, len, { pitch: (t) => top * (t < peakAt ? 0.62 + 0.38 * Math.sin((t / peakAt) * Math.PI / 2) : 1 - 0.3 * Math.pow((t - peakAt) / (len - peakAt), 1.8)) * (1 + wob * Math.sin(TAU * w * t)), loud: (t) => clamp(t / 0.05, 0, 1) * Math.pow(clamp((len - t) / (len * 0.55), 0, 1), 0.8), breath: 0.35, rough: 0.55, tilt: 0.2, F: [[980 * size, 210, 1], [1650 * size, 260, 0.8], [2950 * size, 320, 0.75], [4100 * size, 500, 0.35]] });
  return norm(drive(norm(d), 1.8));
}
export function bark(R, sr, big = 0.5) { // 0 = small dog, 1 = big dog
  const d = mk(0.42, sr), f = 640 - 390 * big, len = 0.13 + 0.07 * big; throat(d, sr, R, 0.002, len, { pitch: (t) => f * (0.75 + 0.6 * Math.sin(Math.PI * Math.min(1, t / len * 0.9 + 0.1))) * R.in(0.99, 1.01), loud: (t) => clamp(t / 0.012, 0, 1) * Math.exp(-t / (len * 0.42)), breath: 0.55, rough: 0.8, tilt: 0.35, F: [[900 - 380 * big, 240, 1], [1900 - 700 * big, 340, 0.8], [3300 - 900 * big, 600, 0.4]] }); burst(d, sr, R, 0, { type: 'bp', f: 1500 - 500 * big, q: 0.8, att: 0.006, tau: 0.03, g: 0.16 }); return norm(drive(norm(d), 1.5));
}
export function gullCall(R, sr, laugh) {
  const n = laugh ? 4 + ((R() * 4) | 0) : 1 + ((R() * 2) | 0), d = mk(laugh ? n * 0.21 + 0.5 : n * 0.55 + 0.4, sr), f = R.in(860, 1120); let t = 0.01;
  for (let i = 0; i < n; i++) { const len = laugh ? R.in(0.12, 0.17) : R.in(0.34, 0.46), top = f * (laugh ? 1.18 - i * 0.045 : 1.12); throat(d, sr, R, t, len, { pitch: (x) => top * (x < len * 0.25 ? 0.82 + 0.72 * (x / len) : 1 - 0.34 * (x / len - 0.25)), loud: bump(len, 0.02, len * 0.55), breath: 0.12, rough: 0.28, tilt: 0.12, g: 1 - i * 0.07, F: [[1350, 300, 0.7], [2350, 420, 1], [3700, 600, 0.55]] }); t += laugh ? len + R.in(0.035, 0.06) : len + R.in(0.08, 0.2); }
  return norm(fade(d, sr, 0, 0.03));
}
