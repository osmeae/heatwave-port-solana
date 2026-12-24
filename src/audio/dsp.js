// Tools for making sounds as plain number arrays: noise, filters, ringing bodies, rooms. No Web Audio and no three.js in here, so the same
// code runs in the page, in a worker and in Node (tests/sound/), where every sound can be written to a file and measured.
export const TAU = Math.PI * 2;
export const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
export const db = (d) => Math.pow(10, d / 20);
export const mk = (sec, sr) => new Float32Array(Math.max(1, Math.round(sec * sr)));

// small fast random numbers (xorshift); the same seed gives the same sound on every machine
export function rng(seed) {
  let s = (Math.imul(seed | 0, 2654435761) ^ 0x9e3779b9) | 0 || 1;
  const f = () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return (s >>> 0) / 4294967296; };
  f.pm = (a = 1) => (f() * 2 - 1) * a; // plus or minus a
  f.in = (a, b) => a + f() * (b - a);
  f.gauss = () => f() + f() + f() + f() + f() + f() - 3; // about normal, sigma 0.7
  f.pick = (l) => l[Math.floor(f() * l.length)];
  for (let i = 0; i < 6; i++) f(); return f;
}

export function noise(n, R, kind = 'white') {
  const a = new Float32Array(n); let b0 = 0, b1 = 0, b2 = 0, l = 0;
  if (kind === 'white') for (let i = 0; i < n; i++) a[i] = R() * 2 - 1;
  else if (kind === 'pink') for (let i = 0; i < n; i++) { const w = R() * 2 - 1; b0 = 0.99765 * b0 + w * 0.099046; b1 = 0.963 * b1 + w * 0.2965164; b2 = 0.57 * b2 + w * 1.0526913; a[i] = (b0 + b1 + b2 + w * 0.1848) * 0.22; }
  else for (let i = 0; i < n; i++) { l = (l + 0.02 * (R() * 2 - 1)) / 1.02; a[i] = l * 3.5; }
  return a;
}

// second-order filter (the usual cookbook formulas)
export class BQ {
  constructor(type, f, q = 0.7071, gain = 0, sr = 48000) { this.x = this.y = 0; this.set(type, f, q, gain, sr); }
  set(type, f, q, gain, sr) {
    const w = TAU * clamp(f, 5, sr * 0.49) / sr, c = Math.cos(w), al = Math.sin(w) / (2 * q), A = Math.pow(10, gain / 40); let b0, b1, b2, a0 = 1 + al, a1 = -2 * c, a2 = 1 - al;
    if (type === 'lp') { b1 = 1 - c; b0 = b2 = b1 / 2; } else if (type === 'hp') { b1 = -(1 + c); b0 = b2 = -b1 / 2; } else if (type === 'bp') { b0 = al; b1 = 0; b2 = -al; }
    else if (type === 'notch') { b0 = b2 = 1; b1 = a1; } else if (type === 'pk') { b0 = 1 + al * A; b1 = a1; b2 = 1 - al * A; a0 = 1 + al / A; a2 = 1 - al / A; }
    else { const s = 2 * Math.sqrt(A) * al, k = type === 'ls' ? 1 : -1; // shelves
      b0 = A * (A + 1 - k * (A - 1) * c + s); b1 = 2 * k * A * (A - 1 - k * (A + 1) * c); b2 = A * (A + 1 - k * (A - 1) * c - s); a0 = A + 1 + k * (A - 1) * c + s; a1 = -2 * k * (A - 1 + k * (A + 1) * c); a2 = A + 1 + k * (A - 1) * c - s; }
    this.b0 = b0 / a0; this.b1 = b1 / a0; this.b2 = b2 / a0; this.a1 = a1 / a0; this.a2 = a2 / a0; return this;
  }
  run(v) { const o = this.b0 * v + this.x; this.x = this.b1 * v - this.a1 * o + this.y; this.y = this.b2 * v - this.a2 * o; return o; }
}
// filter a whole array in place; the frequency may move: f = (seconds) => Hz
export function filt(a, sr, type, f, q = 0.7071, gain = 0) {
  const move = typeof f === 'function', F = new BQ(type, move ? f(0) : f, q, gain, sr);
  for (let i = 0; i < a.length; i++) { if (move && (i & 31) === 0) F.set(type, f(i / sr), q, gain, sr); a[i] = F.run(a[i]); }
  return a;
}
// the same for a loop: runs over its end first, so that the start fits the end
export function filtLoop(a, sr, type, f, q = 0.7071, gain = 0) { const F = new BQ(type, f, q, gain, sr), n = a.length; for (let i = Math.max(0, n - Math.round(sr * 0.4)); i < n; i++) F.run(a[i]); for (let i = 0; i < n; i++) a[i] = F.run(a[i]); return a; }

export function env(a, sr, f) { for (let i = 0; i < a.length; i++) a[i] *= f(i / sr); return a; }
// loudness curve: linear attack, then falling with a time constant (or two: a quick one and a slow one)
export const hit = (att, tau, slow = 0, share = 0) => (t) => (t < att ? t / att : (1 - share) * Math.exp(-(t - att) / tau) + (share ? share * Math.exp(-(t - att) / slow) : 0));
export function mul(a, g) { for (let i = 0; i < a.length; i++) a[i] *= g; return a; }
export function add(dst, src, at = 0, g = 1, from = 0) { const o = at | 0; for (let i = Math.max(0, -o), n = Math.min(src.length - from, dst.length - o); i < n; i++) dst[o + i] += src[from + i] * g; return dst; }
export function drive(a, k, bias = 0) { const o = Math.tanh(bias), s = 1 / Math.max(1e-6, Math.tanh(k)); for (let i = 0; i < a.length; i++) a[i] = (Math.tanh(a[i] * k + bias) - o) * s; return a; }
export function peak(a) { let m = 0; for (let i = 0; i < a.length; i++) { const v = a[i] < 0 ? -a[i] : a[i]; if (v > m) m = v; } return m; }
export function rms(a) { let e = 0; for (let i = 0; i < a.length; i++) e += a[i] * a[i]; return Math.sqrt(e / a.length); }
export const norm = (a, p = 1) => mul(a, p / (peak(a) || 1));
export const level = (a, r) => mul(a, r / (rms(a) || 1));
export function fade(a, sr, i = 0.001, o = 0.01) { const n = a.length, p = Math.min(n, Math.round(i * sr)), q = Math.min(n, Math.round(o * sr)); for (let k = 0; k < p; k++) a[k] *= k / p; for (let k = 0; k < q; k++) a[n - 1 - k] *= k / q; return a; }
export function dcCut(a, sr, f = 18) { const r = 1 - (TAU * f) / sr; let x = 0, y = 0; for (let i = 0; i < a.length; i++) { const v = a[i]; y = v - x + r * y; x = v; a[i] = y; } return a; }
// makes a seamless loop: the last `sec` seconds are blended into the start (equal power, because noise does not line up)
export function loopify(a, sr, sec = 0.5) {
  const x = Math.min(a.length >> 1, Math.round(sec * sr)), n = a.length - x, o = a.slice(0, n);
  for (let i = 0; i < x; i++) { const k = i / x; o[i] = a[i] * Math.sin(k * Math.PI / 2) + a[n + i] * Math.cos(k * Math.PI / 2); } return o;
}
// plays an array at another speed (cubic interpolation)
export function speed(a, k) {
  const n = Math.max(1, Math.floor((a.length - 3) / k)), o = new Float32Array(n);
  for (let i = 0; i < n; i++) { const p = i * k + 1, j = p | 0, t = p - j, A = a[j - 1], B = a[j], C = a[j + 1], D = a[j + 2]; o[i] = B + 0.5 * t * (C - A + t * (2 * A - 5 * B + 4 * C - D + t * (3 * (B - C) + D - A))); } return o;
}

// Struck things. Every body rings in its own set of tones; `exc` is the push that excites them (a short click = hard, a longer bump = soft).
// list: [frequency, loudness, seconds until the tone is 60 dB down]
export function ring(dst, exc, sr, at, list, g = 1) {
  const o = Math.round(at * sr), n = dst.length - o;
  for (const [f, a, t60] of list) {
    if (!(f > 15 && f < sr * 0.47)) continue; const r = Math.pow(0.001, 1 / (t60 * sr)), w = TAU * f / sr, c = 2 * r * Math.cos(w), r2 = r * r, k = a * g * Math.sin(w) * 1.0; let y1 = 0, y2 = 0; const m = Math.min(n, exc.length + Math.round(t60 * sr * 1.15));
    for (let i = 0; i < m; i++) { const y = (i < exc.length ? exc[i] * k : 0) + c * y1 - r2 * y2; y2 = y1; y1 = y; dst[o + i] += y; }
  }
  return dst;
}
// the push itself: a half sine of `ms` milliseconds, or a tiny noise burst
export function tap(sr, ms, R = null) { const n = Math.max(2, Math.round((ms / 1000) * sr)), a = new Float32Array(n); let s = 0; for (let i = 0; i < n; i++) { const e = Math.sin(Math.PI * (i + 0.5) / n); s += e; a[i] = e * (R ? R.pm(1.6) : 1); } return mul(a, 1 / (R ? Math.sqrt(s) : s)); }
// tones of a plate, pan or shell: thick near `f`, spread upwards like real sheet metal
export function plate(R, f, n, t60, o = {}) { const l = [], up = o.up || 1.62, bright = o.bright ?? 0.8; for (let i = 0; i < n; i++) { const k = Math.pow(1 + i * 0.62 * R.in(0.8, 1.2), up / 1.25); l.push([f * k * (1 + R.pm(0.03)), Math.pow(bright, i) * R.in(0.35, 1) * (R() < 0.5 ? -1 : 1), t60 * R.in(0.5, 1.2) / Math.pow(k, 0.55)]); } return l; }

// Echo of a place: eight delay lines feeding each other. Gives [left, right] of `sec` seconds.
export function room(src, sr, { sec = 1.5, t60 = 1.2, size = 1, damp = 4500, low = 60, pre = 0, taps = null, build = 0 } = {}) {
  const n = Math.round(sec * sr), L = new Float32Array(n), Rr = new Float32Array(n), base = [0.0297, 0.0371, 0.0411, 0.0437, 0.0531, 0.0613, 0.0683, 0.0797], D = base.map((b) => Math.max(8, Math.round(b * size * sr))), B = D.map((d) => new Float32Array(d)), g = D.map((d) => Math.pow(0.001, d / (t60 * sr))), z = new Float32Array(8), y = new Float32Array(8), p = new Int32Array(8), k = Math.exp(-TAU * damp / sr), o = Math.round(pre * sr), T = (taps || []).map(([t, a, pan]) => [Math.round(t * sr), a * Math.cos((pan + 1) * Math.PI / 4), a * Math.sin((pan + 1) * Math.PI / 4)]);
  for (let i = 0; i < n; i++) {
    const x = i - o >= 0 && i - o < src.length ? src[i - o] : 0; let s = 0; for (let j = 0; j < 8; j++) { const v = B[j][p[j]]; z[j] = v * (1 - k) + z[j] * k; y[j] = z[j] * g[j]; s += y[j]; } s *= 0.25;
    for (let j = 0; j < 8; j++) { B[j][p[j]] = y[j] - s + x * (j & 1 ? -0.5 : 0.5); if (++p[j] === D[j]) p[j] = 0; }
    L[i] += y[0] - y[2] + y[4] - y[6]; Rr[i] += y[1] - y[3] + y[5] - y[7];
  }
  if (build) for (let i = 0; i < n; i++) { const e = Math.min(1, i / (build * sr)); L[i] *= e; Rr[i] *= e; } // the far part of an echo builds up slowly
  for (const [d, a, b] of T) for (let i = 0; i < src.length && i + d < n; i++) { L[i + d] += src[i] * a; Rr[i + d] += src[i] * b; }
  for (const c of [L, Rr]) { filt(c, sr, 'hp', low); fade(c, sr, 0, 0.12); } return [L, Rr];
}
