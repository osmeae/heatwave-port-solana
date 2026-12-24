// Recipes for everything a car does besides its engine: tyres, wind, bumps, scrapes, doors, horns, starter. See bank.js for how they are used.
import { TAU, mk, noise, filt, env, add, ring, tap, plate, hit, mul, norm, level, fade, loopify, BQ, clamp, thump, thud, burst, strike, metal, scatter, glassTones, drift, bed } from './kit.js';
import { drive, dcCut, rng } from './dsp.js';

// Tyres that slide on asphalt: blocks of rubber stick and let go some hundred times a second. Two or three patches sing at their own pitch, never steady.
function squeal(R, sr, { f = 820, rough = 0.5, hiss = 0.25, sec = 3 }) {
  const n = Math.round((sec + 0.4) * sr), o = new Float32Array(n), air = filt(filt(noise(n, R), sr, 'bp', f * 1.25, 0.8), sr, 'pk', f * 2.4, 1.2, 5);
  for (const [k, w, seed] of [[1, 1, 3], [1.17, 0.7, 7], [0.84, 0.55, 5]]) {
    const wob = drift(n, sr, R, 7 + seed), jit = drift(n, sr, R, 90), on = drift(n, sr, R, 2.2 + seed * 0.4), gr = drift(n, sr, R, 38); let p = R() * TAU;
    for (let i = 0; i < n; i++) { p += (TAU * f * k * (1 + (wob[i] - 0.5) * 0.13 + (jit[i] - 0.5) * 0.1 * rough)) / sr; const a = w * clamp(on[i] * 2.2 - 0.55, 0, 1) * (1 - rough * 0.75 * gr[i]); o[i] += Math.tanh(2.4 * Math.sin(p) + 0.9 * Math.sin(2 * p + 0.6) + air[i] * rough * 3) * a; }
  }
  filt(o, sr, 'hp', f * 0.72, 0.7); filt(o, sr, 'pk', 1500, 0.9, 3); filt(o, sr, 'lp', 5200, 0.6); level(o, 0.1); add(o, level(air, 0.1), 0, hiss); return level(loopify(o, sr, 0.4), 0.1);
}
// two horn discs: a buzzing membrane with a plate in front of it that rings around 2-3 kHz
function horn(sr, notes, { peak = 2300, wide = 0.75, base = 0.25, dirt = 0.02, sec = 1 }) {
  const n = Math.round(sec * sr), o = new Float32Array(n), R = rng(notes[0]);
  for (const [f, g] of notes) for (let h = 1; f * h < Math.min(sr * 0.45, 9000); h++) { const F = Math.round(f * h * sec) / sec, l = Math.log2(F / peak) / wide, a = g * (base / h + Math.exp(-l * l) * 0.5) * R.in(0.6, 1.25), ph = h * h * 0.7 + R() * 0.6; for (let i = 0; i < n; i++) o[i] += a * Math.sin((TAU * F * i) / sr + ph); }
  if (dirt) { const q = noise(n, R); for (let i = 0; i < n; i++) o[i] += q[i] * dirt * 6; } return level(drive(norm(o), 1.2), 0.1);
}
const stereo = (f) => [f(0), f(1)];

export const CAR = {
  // ---------- loops ----------
  roll: { loop: 1, make: (R, sr) => stereo(() => bed(sr, R, 3.6, [['hp', 260, 0.6], ['pk', 900, 0.9, 7], ['lp', 1500, 0.5], ['lp', 5200, 0.6]], { wave: 0.12, hz: 5 })) }, // tread on asphalt
  rumble: { loop: 1, sr: 0.5, make: (R, sr) => stereo(() => bed(sr, R, 3.2, [['hp', 38, 0.7], ['pk', 82, 1.4, 5], ['pk', 212, 3, 7], ['lp', 300, 0.55]], { kind: 'pink', wave: 0.2, hz: 7 })) }, // what comes through the body
  wetroad: { loop: 1, make: (R, sr) => [bed(sr, R, 2.8, [['hp', 1900, 0.6], ['pk', 4200, 0.8, 4], ['lp', 9000, 0.6]], { wave: 0.25, hz: 9 })] },
  grass: { loop: 1, make: (R, sr) => { const a = bed(sr, R, 3, [['hp', 240, 0.6], ['pk', 620, 0.8, 5], ['lp', 2600, 0.5]], { wave: 0.4, hz: 14 }), b = bed(sr, R, 3, [['hp', 2200, 0.6], ['lp', 7000, 0.6]], { wave: 0.5, hz: 22 }); return [level(add(a, b, 0, 0.28), 0.1)]; } },
  sand: { loop: 1, make: (R, sr) => { const n = Math.round(3 * sr), g = new Float32Array(n); for (let i = 0; i < 5200; i++) { const p = (R() * n) | 0, a = Math.pow(R(), 3), m = 3 + ((R() * 22) | 0); for (let k = 0; k < m; k++) g[(p + k) % n] += R.pm(a) * (1 - k / m); } filt(g, sr, 'pk', 2600, 0.8, 5); filt(g, sr, 'hp', 500, 0.6); const b = bed(sr, R, 3, [['hp', 90, 0.6], ['pk', 330, 0.8, 5], ['lp', 900, 0.55]], { wave: 0.35, hz: 11 }); return [level(add(level(g, 0.075), b, 0, 0.8), 0.1)]; } },
  squeal: { loop: 1, make: (R, sr) => [squeal(R, sr, { f: 860, rough: 0.45, hiss: 0.3 })] }, // cornering hard
  skid: { loop: 1, make: (R, sr) => { const a = squeal(R, sr, { f: 590, rough: 0.95, hiss: 0.95 }), b = bed(sr, R, a.length / sr, [['hp', 420, 0.6], ['pk', 1100, 0.8, 6], ['lp', 3800, 0.5]], { wave: 0.3, hz: 30 }); return [level(add(a, b, 0, 0.75), 0.1)]; } }, // wheels locked or spinning
  wind: { loop: 1, sr: 0.75, make: (R, sr) => stereo(() => bed(sr, R, 5, [['hp', 90, 0.5], ['lp', 1100, 0.4], ['lp', 5000, 0.5]], { kind: 'pink', wave: 0.22, hz: 1.6 })) },
  scrape: { loop: 1, make: (R, sr) => { const n = Math.round(2.4 * sr), e = noise(n, R), g = drift(n, sr, R, 46), s = drift(n, sr, R, 6), o = new Float32Array(n); for (let i = 0; i < n; i++) e[i] *= Math.pow(g[i], 2.2) * (0.45 + s[i]); ring(o, e, sr, 0, plate(R, 760, 13, 0.07, { bright: 0.93, up: 1.45 }), 1); for (let i = 0; i < n; i++) o[i] = o[i] * 0.8 + e[i] * 0.25; filt(o, sr, 'hp', 380, 0.7); return [level(loopify(drive(norm(o), 2.2), sr, 0.3), 0.1)]; } },
  spool: { loop: 1, make: (R, sr) => [bed(sr, R, 2.2, [['bp', 5200, 3.2], ['pk', 7400, 3, 5]], { wave: 0.2, hz: 12 })] }, // turbo: mostly air
  // electric motor at 20 m/s: teeth of the reduction gear and poles of the motor, each tone with a bit of air around it
  motor: { loop: 1, make: (R, sr) => { const sec = 2.5, n = Math.round(sec * sr), o = new Float32Array(n), w = drift(n, sr, R, 6), w2 = drift(n, sr, R, 3.4); for (const [f, a] of [[172, 0.5], [344, 1], [516, 0.35], [692, 0.6], [1032, 0.42], [1376, 0.16], [2064, 0.1]]) { const F = Math.round(f * sec) / sec, h = R() * TAU; for (let i = 0; i < n; i++) o[i] += a * Math.sin((TAU * F * i) / sr + h) * (0.7 + 0.6 * (f % 344 ? w[i] : w2[i])); } add(o, bed(sr, R, sec, [['bp', 700, 1.1], ['hp', 250, 0.7]]), 0, 2.2); return [level(o, 0.1)]; } },
  motor_low: { loop: 1, sr: 0.5, make: (R, sr) => { const sec = 4, n = Math.round(sec * sr), o = new Float32Array(n), w = [0, 1, 2].map(() => drift(n, sr, R, 0.8)); [[196, 0.7], [294, 1], [392, 0.5], [588.25, 0.22]].forEach(([f, a], k) => { for (let i = 0; i < n; i++) o[i] += a * (0.55 + 0.45 * w[k % 3][i]) * Math.sin((TAU * f * i) / sr + 0.35 * Math.sin((TAU * i * 5) / sr)); }); return [level(o, 0.1)]; } },
  // ---------- horns (looped while pressed) ----------
  horn_car: { loop: 1, make: (R, sr) => [horn(sr, [[404, 1], [508, 0.95]], { base: 0.55 })] },
  horn_small: { loop: 1, make: (R, sr) => [horn(sr, [[466, 1]], { peak: 2700, wide: 0.6, base: 0.6 })] },
  horn_big: { loop: 1, make: (R, sr) => [horn(sr, [[342, 1], [430, 0.9]], { peak: 1700, wide: 0.9, base: 0.5 })] },
  horn_air: { loop: 1, make: (R, sr) => [horn(sr, [[151, 1], [189, 0.9], [226, 0.8]], { peak: 760, wide: 1.25, base: 0.5, dirt: 0.03 })] },
  // ---------- single sounds ----------
  starter: { n: 2, make: (R, sr, v) => { const s = 0.78 + v * 0.16, d = mk(s + 0.12, sr), n = d.length, T0 = 0.128 + v * 0.01, q = filt(noise(n, R), sr, 'bp', 1700, 0.6); let p = 0; // the motor slows down at every compression
    for (let i = 0; i < n; i++) { const t = i / sr, c = ((t - 0.05) / T0) % 1, sp = t < 0.05 ? t / 0.05 : 0.8 + 0.28 * Math.abs(Math.sin(Math.PI * c)), e = clamp((t - 0.02) / 0.03, 0, 1) * clamp((s - t) / 0.05, 0, 1); p += (TAU * 236 * sp) / sr; d[i] = e * ((0.5 * Math.sin(p) + 0.8 * Math.sin(2 * p) + 0.55 * Math.sin(3 * p + 1) + 0.4 * Math.sin(5 * p) + 0.22 * Math.sin(8 * p)) * (0.55 + 0.45 * sp) * 0.5 + q[i] * 1.1 * (0.5 + 0.5 * Math.cos(TAU * c))); }
    for (let k = 0; k < 7 && k * T0 + 0.2 < s; k++) thump(d, sr, 0.06 + k * T0 + T0 * 0.5, 95, 52, 0.03, 0.75); strike(d, sr, R, 0.004, [[1150, 1, 0.03], [2300, 0.8, 0.02], [420, 1, 0.04]], 1.4); return [norm(drive(d, 1.1))]; } },
  pop: { n: 6, make: (R, sr, v) => { const d = mk(0.34, sr), g = R.in(0.5, 1); burst(d, sr, R, 0, { type: 'lp', f: [5200, 900], att: 0.0002, tau: 0.007 + 0.005 * g, g: 1.4 }); thud(d, sr, R, 0, R.in(120, 150), 0.02 + 0.01 * g, 0.75, 0.7); if (v % 2) burst(d, sr, R, R.in(0.03, 0.07), { type: 'lp', f: [3600, 900], att: 0.0003, tau: 0.007, g: 0.8 }); const D = Math.round(sr * R.in(0.0062, 0.0088)); for (let i = D; i < d.length; i++) d[i] -= d[i - D] * 0.5; return [norm(fade(drive(d, 1.4), sr, 0, 0.05))]; } }, // unburnt petrol going off in the hot exhaust
  blowoff: { n: 2, make: (R, sr, v) => { const d = mk(0.55, sr); burst(d, sr, R, 0, { type: 'bp', f: [4200, 1500], q: 0.9, att: 0.018, tau: 0.09, slow: 0.16, share: 0.3, g: 1 }); if (v) for (let i = 0; i < d.length; i++) d[i] *= 0.62 + 0.38 * Math.sin((TAU * 27 * i) / sr); return [norm(fade(d, sr, 0, 0.1))]; } },
  shift: { n: 3, make: (R, sr) => { const d = mk(0.18, sr); thud(d, sr, R, 0, R.in(76, 88), 0.02, 1, 0.35); strike(d, sr, R, 0.004, [[R.in(600, 680), 0.8, 0.04], [R.in(1250, 1450), 0.6, 0.03], [2500, 0.3, 0.016]], 0.7, 0.8); return [norm(d)]; } },
  joint: { n: 4, make: (R, sr) => { const d = mk(0.16, sr); thud(d, sr, R, 0, R.in(82, 98), 0.016, 1, 0.3); return [norm(d)]; } }, // seams and covers in the road
  bump: { n: 5, make: (R, sr) => { const d = mk(0.42, sr); thud(d, sr, R, 0, R.in(58, 72), 0.036, 1.1, 0.25); for (let k = 0; k < 6; k++) strike(d, sr, R, R.in(0.006, 0.1), [[R.in(300, 480), 0.8, 0.07], [R.in(800, 1300), 0.6, 0.05], [R.in(1900, 2800), 0.35, 0.025]], R.in(0.08, 0.35), 0.9); return [norm(d)]; } },
  kerb: { n: 4, make: (R, sr) => { const d = mk(0.34, sr); thud(d, sr, R, 0, R.in(84, 104), 0.03, 1, 0.6); strike(d, sr, R, 0.002, [[R.in(360, 430), 0.8, 0.12], [R.in(920, 1150), 0.7, 0.1], [R.in(2200, 2700), 0.4, 0.06]], 0.4, 0.6); return [norm(d)]; } },
  land: { n: 3, make: (R, sr) => { const d = mk(0.8, sr); thud(d, sr, R, 0, R.in(46, 54), 0.075, 1.3, 0.3); thud(d, sr, R, R.in(0.15, 0.19), 66, 0.04, 0.5, 0.3); for (let k = 0; k < 12; k++) strike(d, sr, R, R.in(0.01, 0.3), [[R.in(260, 520), 0.9, 0.09], [R.in(900, 1700), 0.8, 0.06], [R.in(2300, 3800), 0.6, 0.035]], R.in(0.08, 0.4), 0.6); return [norm(drive(d, 1.3))]; } },
  door_open: { n: 2, make: (R, sr) => { const d = mk(0.5, sr); for (const [t, g] of [[0, 0.6], [0.045, 1]]) { strike(d, sr, R, t, [[R.in(720, 860), 0.8, 0.045], [R.in(1500, 1800), 1, 0.03], [R.in(2700, 3300), 0.7, 0.022], [5200, 0.3, 0.012]], g, 0.35); burst(d, sr, R, t, { f: 2600, tau: 0.005, g: 0.4 * g }); thud(d, sr, R, t, 190, 0.012, 0.35 * g, 0.5); } burst(d, sr, R, 0.06, { type: 'bp', f: 520, q: 0.6, att: 0.03, tau: 0.05, g: 0.3 }); return [norm(d)]; } },
  door_close: { n: 3, make: (R, sr) => { const d = mk(0.55, sr); burst(d, sr, R, 0, { type: 'bp', f: 480, q: 0.5, att: 0.045, tau: 0.012, g: 0.12 }); const t = 0.05; thud(d, sr, R, t, R.in(84, 96), 0.034, 1.2, 0.42); ring(d, tap(sr, 1), sr, t, plate(R, 212, 9, 0.14, { bright: 0.8 }), 0.42);
    for (const [a, g] of [[t + 0.004, 0.6], [t + 0.019, 0.45]]) strike(d, sr, R, a, [[1450, 0.8, 0.03], [2350, 1, 0.022], [3700, 0.55, 0.014]], g, 0.35); return [norm(drive(d, 1.15))]; } },
  ratchet: { n: 2, make: (R, sr) => { const d = mk(0.42, sr); for (let k = 0, t = 0; k < 7; k++, t += R.in(0.03, 0.044)) strike(d, sr, R, t, [[1900 * R.in(0.95, 1.05), 1, 0.012], [3300, 0.8, 0.01], [820, 0.6, 0.016]], R.in(0.6, 1), 0.3); return [norm(d)]; } },
  airbrake: { n: 2, make: (R, sr) => { const d = mk(0.9, sr); burst(d, sr, R, 0, { type: 'hp', f: 1700, q: 0.6, att: 0.004, tau: 0.13, slow: 0.3, share: 0.2, g: 1 }); thump(d, sr, 0, 160, 90, 0.02, 0.4); return [norm(fade(d, sr, 0, 0.2))]; } },
  tyrepop: { n: 2, make: (R, sr) => { const d = mk(0.9, sr); burst(d, sr, R, 0, { type: 'lp', f: [5200, 900], att: 0.0003, tau: 0.014, g: 1.3 }); thud(d, sr, R, 0, 92, 0.03, 0.8, 0.7); burst(d, sr, R, 0.012, { type: 'bp', f: [2600, 900], q: 0.6, att: 0.01, tau: 0.14, slow: 0.25, share: 0.3, g: 0.28 }); return [norm(d)]; } },
};
