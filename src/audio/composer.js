// Writes songs for the radio: key, chords, sections, a tune that is stated, answered and repeated, patterns for every player. All of it original:
// it comes from the rules below and a random number. Plain data, no sound. Steps are sixteenth notes.
import { rng, clamp } from './dsp.js';

const C = { m: [0, 3, 7], M: [0, 4, 7], m7: [0, 3, 7, 10], M7: [0, 4, 7, 11], m9: [0, 3, 7, 10, 14], M9: [0, 4, 7, 11, 14], d7: [0, 4, 7, 10], d9: [0, 4, 7, 10, 14], sus: [0, 5, 7], add9: [0, 4, 7, 14], madd9: [0, 3, 7, 14], s9: [0, 5, 10, 14], m6: [0, 3, 7, 9] };
const ch = (s) => s.split(' ').map((x) => { const [r, k] = x.split(':'); return { r: +r, k, n: C[k] }; });
const STYLE = {
  synth: { bpm: [102, 112], swing: 0.5, keys: [45, 47, 48, 50, 52, 43], scale: [0, 2, 3, 5, 7, 10], low: 67, high: 86,
    verse: ['0:madd9 8:add9 3:add9 10:sus', '0:madd9 10:add9 8:M7 10:M', '0:m7 5:m7 8:M7 10:M', '0:madd9 0:madd9 8:M7 3:add9'], chorus: ['8:add9 10:M 0:madd9 0:m7', '8:M7 3:add9 10:add9 0:madd9', '5:m7 8:add9 3:add9 10:M'],
    cells: [[[0, 6], [6, 6], [12, 4], [16, 6], [22, 2], [24, 7]], [[0, 3], [3, 3], [6, 6], [14, 2], [16, 3], [19, 3], [22, 9]], [[4, 2], [6, 2], [8, 4], [12, 4], [16, 8], [26, 2], [28, 4]], [[0, 8], [8, 4], [12, 4], [16, 12]], [[0, 4], [4, 2], [6, 4], [10, 6], [16, 4], [20, 2], [22, 9]]],
    form: [['intro', 4], ['build', 4], ['verse', 8], ['lift', 4], ['chorus', 8], ['verse', 8], ['lift', 4], ['chorus', 8], ['break', 8], ['chorus', 8], ['chorus', 8], ['outro', 4]] },
  chill: { bpm: [80, 90], swing: 0.58, keys: [48, 50, 51, 53, 55, 46], scale: [0, 2, 4, 7, 9], low: 67, high: 84,
    verse: ['0:M9 9:m9 2:m9 7:s9', '5:M9 4:m7 9:m9 7:s9', '2:m9 7:d9 0:M9 9:m7', '0:M9 4:m7 5:M9 7:s9'], chorus: ['5:M9 7:s9 4:m7 9:m9', '5:M9 5:m6 0:M9 9:m7', '2:m9 4:m7 5:M9 7:s9'],
    cells: [[[2, 2], [4, 2], [6, 6], [18, 2], [20, 2], [22, 8]], [[0, 4], [6, 2], [8, 6], [20, 4], [26, 5]], [[3, 3], [6, 2], [8, 4], [14, 2], [16, 9]], [[0, 3], [3, 3], [6, 7], [19, 3], [22, 7]]],
    form: [['intro', 4], ['verse', 8], ['chorus', 8], ['verse', 8], ['break', 4], ['chorus', 8], ['verse', 8], ['chorus', 8], ['outro', 4]] },
  funk: { bpm: [112, 119], swing: 0.54, keys: [40, 42, 43, 45, 47], scale: [0, 3, 5, 7, 10], low: 69, high: 86,
    verse: ['0:m9 0:m9 5:d9 5:d9', '0:m7 10:d9 0:m7 10:d9', '0:m9 5:d9 0:m9 5:d9'], chorus: ['8:M9 7:m7 0:m9 0:m9', '5:m9 10:d9 3:M9 8:M7', '8:M7 10:d7 0:m9 3:M9'],
    cells: [[[0, 2], [3, 2], [6, 2], [10, 1], [11, 3], [16, 2], [19, 2], [22, 4]], [[2, 1], [3, 1], [6, 2], [8, 3], [14, 2], [16, 1], [18, 1], [19, 3], [24, 4]], [[0, 1], [2, 1], [4, 2], [7, 1], [8, 3], [16, 1], [18, 1], [20, 2], [23, 1], [24, 5]], [[0, 3], [3, 3], [6, 4], [16, 3], [19, 3], [22, 6]]],
    form: [['intro', 4], ['build', 4], ['verse', 8], ['chorus', 8], ['verse', 8], ['chorus', 8], ['break', 8], ['chorus', 8], ['chorus', 8], ['outro', 4]] },
};
// which players are in, by section: drums (0 none, 1 light, 2 full), bass, chords, arpeggio or guitar, tune (1 answer, 2 full), extra colour
const PLAY = { intro: [0, 0, 1, 1, 0, 0], build: [1, 1, 1, 1, 0, 0], verse: [2, 1, 1, 1, 1, 0], lift: [1, 1, 1, 1, 0, 1], chorus: [2, 1, 1, 1, 2, 1], break: [0, 0, 1, 1, 1, 0], outro: [1, 1, 1, 0, 0, 0] };

const near = (m, pcs, lo, hi) => { let b = m, d = 99; for (let x = Math.max(lo, m - 7); x <= Math.min(hi, m + 7); x++) if (pcs.includes(((x % 12) + 12) % 12) && Math.abs(x - m) < d) { d = Math.abs(x - m); b = x; } return b; };
// chords laid out so that the hands move as little as possible
function voicings(prog, key, mid) { let c = mid; return prog.map((x) => { const v = x.n.slice(x.n.length > 4 ? 1 : 0).map((i) => { let m = key + x.r + i; while (m < c - 7) m += 12; while (m > c + 7) m -= 12; return m; }).sort((a, b) => a - b); for (let i = 1; i < v.length; i++) if (v[i] - v[i - 1] < 1) v[i] += 12; v.sort((a, b) => a - b); c = c * 0.5 + (v.reduce((a, b) => a + b, 0) / v.length) * 0.4 + mid * 0.1; return v; }); }
// Eight bars: said, answered, said again, closed. The second time the same moves are made over other chords: that is what makes a tune out of notes.
function tune(R, S, prog, key) {
  const A = R.pick(S.cells), B = R.pick(S.cells.filter((c) => c !== A)), walk = (n) => Array.from({ length: n }, () => (R() < 0.18 ? 0 : (R() < 0.5 ? -1 : 1) * (R() < 0.72 ? 1 : 2))), wa = walk(A.length), wb = walk(B.length).map((x, i) => (i < 3 ? Math.abs(x) : x)), sc = S.scale.map((x) => (x + key) % 12), out = []; let m = near(R.pick([74, 76, 79]), sc, S.low, S.high); const first = m;
  [[A, wa], [A, wa], [B, wb], [A, wa]].forEach(([cell, w], part) => { if (part === 3 || part === 1) m = near(first + (part === 1 ? R.pick([-2, 0, 3]) : 0), sc, S.low, S.high); if (part === 2) m = clamp(m + 5, S.low, S.high - 3);
    cell.forEach(([s, len], i) => { const at = part * 32 + s, x = prog[Math.floor(at / 16) % prog.length], pcs = x.n.map((n) => (key + x.r + n) % 12), end = i === cell.length - 1; let t = m; const mv = w[i]; if (i) for (let k = 0; k < Math.abs(mv); k++) { let y = t + Math.sign(mv); while (!sc.includes(((y % 12) + 12) % 12)) y += Math.sign(mv); t = y; } if (t > S.high) t -= 5; if (t < S.low) t += 5; if (len > 3 || s % 8 === 0 || end) t = near(t, pcs, S.low, S.high); if (end && part === 3) t = near(t, [(key + x.r) % 12, (key + x.r + 7) % 12], S.low, S.high); m = t; out.push({ s: at, m: t, len, v: (s % 4 === 0 ? 1 : 0.84) * (end ? 0.95 : 1) }); }); });
  return out;
}
const BASS = {
  synth: [[0, 0, 2, 0, 4, 0, 6, 0, 8, 0, 10, 0, 12, 0, 14, 12], [0, 0, 2, 12, 4, 0, 6, 12, 8, 0, 10, 12, 12, 0, 14, 12], [0, 0, 2, 0, 3, 0, 6, 0, 7, 0, 8, 0, 10, 0, 11, 0, 12, 0, 14, 7, 15, 12]], // pairs: step, tones above the root
  chill: [[0, 0, 7, 0, 10, 7, 14, 12], [0, 0, 6, 12, 10, 0, 13, 7], [0, 0, 3, 0, 10, 0, 15, 7]],
  funk: [[0, 0, 3, 0, 4, 12, 6, 10, 7, 12, 10, 0, 11, 3, 12, 5, 14, 7, 15, 10], [0, 0, 4, 12, 6, 0, 8, 0, 10, 7, 11, 10, 12, 12, 14, 10, 15, 7], [0, 0, 2, 12, 4, 0, 6, 12, 8, 0, 10, 12, 12, 0, 13, 7, 14, 12]],
};
export function compose(style, seed) {
  const S = STYLE[style], R = rng(seed), key = R.pick(S.keys), V = ch(R.pick(S.verse)), K = ch(R.pick(S.chorus)), T = tune(R, S, K, key), Tv = tune(R, S, V, key); let bar = 0;
  const secs = S.form.map(([k, bars]) => { const c = k === 'chorus' || k === 'lift', o = { k, bars, at: bar, prog: c ? K : V, tune: c ? T : Tv, play: PLAY[k] }; bar += bars; return o; }); for (const p of [V, K]) p.v = voicings(p, key, style === 'funk' ? 64 : style === 'chill' ? 62 : 60);
  return { style, seed, key, bpm: Math.round(R.in(...S.bpm)), swing: S.swing, secs, bars: bar, bassV: R.pick(BASS[style]), bassC: R.pick(BASS[style]), four: style === 'funk' || R() < 0.6, arp: (R() * 4) | 0, arpAcc: R() < 0.5 ? 3 : 4, R, comp: (R() * 3) | 0, lead: style === 'synth' ? 'm_lead' : style === 'chill' ? (R() < 0.55 ? 'm_vibes' : 'm_nylon') : R() < 0.5 ? 'm_brass' : 'm_lead', bell: R() < 0.4 };
}
export { STYLE };
