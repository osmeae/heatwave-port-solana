// Lets the tuner (src/core/tuner.js) play against made-up computers: node tests/tuner-sim.mjs [name part] [--log]
// Every machine gets its own hidden costs (other proportions than the tuner's own table), a screen with a rhythm, a queue between processor and
// card, noise, hitches, places in town that cost more or less, heat. Printed: what it settles at, how fast, how often it changes afterwards,
// how many pictures come late, and "flips": the same step up and down again within 20 seconds, which the eye would see as flicker.
import { Tuner } from '../src/core/tuner.js';
import { guessCard } from '../src/core/quality.js';
const helps = (card, phone) => !phone && !/Apple (M|A)\d/i.test(card || ''); // as in src/core/prepass.js

const rnd = (s) => () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const MAC = { w: 1536, h: 864, dpr: 2 };
export const MACHINES = [
  { name: 'MacBook Pro 16 (Radeon Pro 5300M, Retina, 60 Hz)', ...MAC, hz: 60, card: 'ANGLE (AMD, ANGLE Metal Renderer: AMD Radeon Pro 5300M, Unspecified Version)', g: 0.95, c: 1, cores: 12, timer: true, px: 1.15, geo: 1.4 },
  { name: 'the same without a card clock (Safari, Firefox)', ...MAC, hz: 60, card: '', g: 0.95, c: 0.9, cores: 8, timer: false, px: 1.15, geo: 1.4 },
  { name: 'MacBook Pro 16 on Intel UHD 630 (Retina, 60 Hz)', ...MAC, hz: 60, card: 'ANGLE (Intel Inc., ANGLE Metal Renderer: Intel(R) UHD Graphics 630, Unspecified Version)', g: 0.14, c: 0.95, cores: 12, timer: true, px: 1, geo: 0.8, out: 1.3 },
  { name: 'MacBook Pro M3 Pro (120 Hz)', w: 1512, h: 860, dpr: 2, hz: 120, card: 'ANGLE (Apple, ANGLE Metal Renderer: Apple M3 Pro, Unspecified Version)', g: 2.1, c: 1.9, cores: 12, timer: true, px: 0.8, geo: 1.2 },
  { name: 'old laptop, Intel HD 4000, 1366x768', w: 1366, h: 650, dpr: 1, hz: 60, card: 'ANGLE (Intel, Intel(R) HD Graphics 4000 Direct3D11 vs_5_0 ps_5_0)', g: 0.08, c: 0.42, cores: 4, timer: true, px: 1.2, geo: 1 },
  { name: 'gaming PC, GTX 1660, 144 Hz, 1080p', w: 1920, h: 970, dpr: 1, hz: 144, card: 'ANGLE (NVIDIA, NVIDIA GeForce GTX 1660 Direct3D11 vs_5_0 ps_5_0, D3D11)', g: 1.5, c: 1.25, cores: 12, timer: true, px: 0.9, geo: 0.9 },
  { name: 'mid-range phone that gets hot (90 Hz)', w: 851, h: 393, dpr: 2.75, hz: 90, card: 'phone', phone: true, lean: true, g: 0.17, c: 0.5, cores: 8, timer: false, px: 1.1, geo: 1, heat: (t) => 1 + 0.6 * Math.min(1, Math.max(0, t - 60) / 300) },
  { name: 'new phone with memory (120 Hz)', w: 393, h: 760, dpr: 3, hz: 120, card: 'phone', phone: 2, lean: false, g: 0.55, c: 1.1, cores: 8, timer: false, px: 0.8, geo: 1 },
  { name: 'iPhone 14 held sideways (60 Hz), gets warm', w: 750, h: 340, dpr: 3, hz: 60, card: 'phone', phone: 2, lean: false, g: 0.42, c: 1.1, cores: 6, timer: false, px: 0.8, geo: 1, heat: (t) => 1 + 0.35 * Math.min(1, Math.max(0, t - 240) / 400) },
  { name: 'good phone from some years ago (60 Hz)', w: 800, h: 360, dpr: 3, hz: 60, card: 'phone', phone: 2, lean: false, g: 0.2, c: 0.6, cores: 8, timer: false, px: 1, geo: 1 },
  { name: 'the same with the light shaders', w: 800, h: 360, dpr: 3, hz: 60, card: 'phone', phone: 2, lean: true, g: 0.2, c: 0.6, cores: 8, timer: false, px: 1, geo: 1 },
  { name: 'office PC, Iris Xe, 4K screen at 150%', w: 2560, h: 1300, dpr: 1.5, hz: 60, card: 'ANGLE (Intel, Intel(R) Iris(R) Xe Graphics Direct3D11 vs_5_0 ps_5_0, D3D11)', g: 0.3, c: 1.1, cores: 8, timer: true, px: 1, geo: 1 },
  // machines that wait for something no clock shows
  { name: 'Radeon Mac, browser slow with draws', ...MAC, hz: 60, card: 'ANGLE (AMD, ANGLE Metal Renderer: AMD Radeon Pro 5300M, Unspecified Version)', g: 0.95, c: 1, cores: 12, timer: false, px: 1.15, geo: 1.4, drv: 2.2 },
  { name: 'the same, and a clock that says full', ...MAC, hz: 60, card: 'ANGLE (AMD, ANGLE Metal Renderer: AMD Radeon Pro 5300M, Unspecified Version)', g: 0.95, c: 1, cores: 12, timer: true, px: 1.15, geo: 1.4, drv: 2.2, lie: (g, P) => Math.max(g, P * 1.3) },
  { name: 'the same, very slow with draws', ...MAC, hz: 60, card: 'ANGLE (AMD, ANGLE Metal Renderer: AMD Radeon Pro 5300M, Unspecified Version)', g: 0.95, c: 1, cores: 12, timer: false, px: 1.15, geo: 1.4, drv: 3.6 },
  { name: 'Radeon Mac, slow way to the screen', ...MAC, hz: 60, card: 'ANGLE (AMD, ANGLE Metal Renderer: AMD Radeon Pro 5300M, Unspecified Version)', g: 0.95, c: 1, cores: 12, timer: true, px: 1.15, geo: 1.4, copy: 4.2 },
  { name: 'UHD 630 Mac, no clock', ...MAC, hz: 60, card: 'ANGLE (Intel Inc., ANGLE Metal Renderer: Intel(R) UHD Graphics 630, Unspecified Version)', g: 0.14, c: 0.95, cores: 12, timer: false, px: 1, geo: 0.8, out: 1.3 },
  { name: 'UHD 630 Mac, slow with draws too', ...MAC, hz: 60, card: 'ANGLE (Intel Inc., ANGLE Metal Renderer: Intel(R) UHD Graphics 630, Unspecified Version)', g: 0.14, c: 0.95, cores: 12, timer: false, px: 1, geo: 0.8, out: 1.3, drv: 2.4 },
  { name: 'fast card, slow processor (1440p)', w: 2560, h: 1300, dpr: 1, hz: 60, card: 'ANGLE (NVIDIA, NVIDIA GeForce RTX 3070)', g: 3, c: 0.5, cores: 4, timer: true, px: 1, geo: 1 },
];

export function play(m, { seconds = 720, log = false, saved = null, events = [], mode = 'auto', full = false } = {}) {
  const r = rnd(m.name.length * 7919 + 5), env = { w: m.w, h: m.h, dpr: m.dpr, lean: !!m.lean, phone: m.phone || false, once: helps(m.card, m.phone), over: !m.phone && !m.old, full }, guess = guessCard(m.card, m.cores, 8); if (guess.low && mode === 'auto') env.lean = true; if (mode !== 'auto') env.lean = m.phone === true;
  const T = new Tuner({ env, guess, saved, mode }), hist = []; let P = 1000 / m.hz, saver = 1, t = 0, cpuEnd = 0, gpuFree = 0, drvFree = 0, outFree = 0, place = 0.9, want = 0.9, nextPlace = 45, late = 0, shown = 0, last = -1, seen = 0; const queue = [], answers = [], fl = [];
  const costG = (k) => { const e = T.env, A = (e.w * e.h) / 1e6, M = A * k.pr * k.pr, O = A * k.out * k.out, n = e.lean ? 1.3 : [2.5, 1.75, 1.6][k.shadowRate]; return m.geo * (0.9 + 0.3 * k.drawDist + 0.3 / k.detail + 0.012 * (k.peds + k.traffic)) + m.px * M * (e.lean ? 1.7 : e.once ? 1.95 : 2.6) * (e.over ? 0.78 : 1) + (e.once && !e.lean ? 0.35 * m.geo : 0) + n * (0.15 + 0.25 * (k.shadow / 2048) ** 2) * m.geo + (k.ao ? M * (0.5 + 0.02 * k.ao) : 0) + M * (k.bloom ? 0.1 * k.bloom : 0) + O * (m.out || 1) * (e.over ? 0.2 : k.pr < k.out * 0.985 ? 0.2 : 0.08) + 0.3; };
  const costC = (k) => 3.4 + 0.03 * k.peds + 0.025 * k.traffic + 0.7 * k.drawDist + 0.3 / k.detail + (T.env.lean ? 0.3 : [2.5, 1.75, 1.6][k.shadowRate] * 0.35 + (k.ao ? 0.7 : 0) + 0.6);
  const state = () => `${T.gi}/${T.ci}/${T.div}`; let now = state(); hist.push([0, now]);
  while (t < seconds * 1000) {
    t += P * saver; const s = t / 1000; for (const e of events) if (!e.done && s > e.at) { e.done = true; if (e.hz) P = 1000 / e.hz; if (e.saver) saver = e.saver; if (e.env) { T.setEnv({ ...T.env, ...e.env }); now = state(); hist.push([s, now]); } if (e.hidden) t += 30000; }
    if (s > nextPlace) { want = 0.8 + 0.42 * r(); nextPlace = s + 15 + 30 * r(); } place += (want - place) * Math.min(1, P / 2500); while (queue.length && queue[0] <= t) queue.shift(); if (cpuEnd > t || queue.length > 1) continue; // still busy: the browser leaves this step out
    if (!T.due(t + (r() - 0.5) * 0.4)) continue; const k = T.knobs, hot = m.heat ? m.heat(s) : 1, hitch = r() < 0.004 ? 18 * r() : 0, cpu = (costC(k) / m.c) * (0.9 + 0.2 * place) * Math.sqrt(hot) * (0.94 + 0.16 * r()) + hitch, gpu = (costG(k) / m.g) * place * hot * (0.97 + 0.06 * r());
    // drv: the browser hands the draws to the card, in a process of its own (ms per unit of costC); copy: ms per million canvas pixels to bring the picture to the chip with the screen
    cpuEnd = t + cpu + 0.6; drvFree = Math.max(cpuEnd, drvFree) + (m.drv ? m.drv * (costC(k) - 1) * place * (0.97 + 0.06 * r()) : 0); gpuFree = Math.max(drvFree, gpuFree) + gpu; outFree = Math.max(gpuFree, outFree) + (m.copy || 0) * ((T.env.w * T.env.h) / 1e6) * k.out * k.out; queue.push(outFree); if (s > 40) { shown++; if (last > 0 && t - last > T.budget + P * 0.5) late++; } last = t; if (s > 40) fl.push(T.knobs.pr);
    if (m.timer) answers.push([(m.lie ? m.lie(gpu, P) : gpu) * (0.98 + 0.04 * r()), T.id]); if (answers.length > 3) T.gpuTime(...answers.shift()); const changed = T.frame(t, cpu); seen++;
    if (changed || state() !== now) { now = state(); hist.push([s, now]); if (log) console.log(s.toFixed(1).padStart(6), now.padEnd(9), T.why.padEnd(24), `load card ${(T.last.gl * 100).toFixed(0)}% cpu ${(T.last.cl * 100).toFixed(0)}% late ${(T.last.late * 100).toFixed(0)}%`, `true ${gpu.toFixed(1)}/${cpu.toFixed(1)} ms`, JSON.stringify(T.say())); }
  }
  // settled: from here on it stays within two steps of where it is a while later
  const num = (s) => s.split('/').map(Number), mid = num((hist.filter((h) => h[0] < 45).pop() || hist[0])[1]); let settle = 0; for (const [s, h] of hist) { if (s > 45) break; const q = num(h); if (Math.abs(q[0] - mid[0]) > 2 || Math.abs(q[1] - mid[1]) > 2 || q[2] !== mid[2]) settle = -1; else if (settle < 0) settle = s; }
  let flips = 0; for (let i = 2; i < hist.length; i++) if (hist[i][0] > 45 && hist[i][1] === hist[i - 2][1] && hist[i][0] - hist[i - 1][0] < 20) flips++; const after = hist.filter((h) => h[0] > 45).length, w = T.say(), lo = Math.min(...fl), hi = Math.max(...fl);
  return { beats: hist.filter((h, i) => i && h[0] > 45 && h[1].split('/')[2] !== hist[i - 1][1].split('/')[2]).length / ((seconds - 45) / 60), avg: fl.reduce((a, b) => a + b, 0) / Math.max(1, fl.length), fpsAvg: shown / (seconds - 40), T, name: m.name, text: `${w.name}${T.env.lean ? ' (light)' : ''} ${w.percent}%, ${w.fps} fps`, settle: settle.toFixed(1) + ' s', range: `${Math.round((lo / m.dpr) * 100)}-${Math.round((hi / m.dpr) * 100)}%`, perMin: (after / ((seconds - 45) / 60)).toFixed(1), flips, late: ((late / Math.max(1, shown)) * 100).toFixed(1) + '%', changes: T.changes };
}

if (process.argv[1].endsWith('tuner-sim.mjs')) {
  const pick = process.argv.slice(2).find((a) => !a.startsWith('--')), log = process.argv.includes('--log'), rows = [['machine', 'after 12 minutes', 'settled after', 'picture size', 'changes/min', 'flips', 'late pictures']];
  for (const m of MACHINES) if (!pick || m.name.includes(pick)) { const a = play(m, { log }); rows.push([a.name, a.text, a.settle, a.range, a.perMin, a.flips, a.late]); if (/60 Hz\)$|hot|UHD/.test(m.name)) { const b = play(m, { saved: a.T.save() }); rows.push(['  second start, remembered', b.text, b.settle, b.range, b.perMin, b.flips, b.late]); } }
  const M = MACHINES[0]; for (const [name, events] of [['  battery saver holds 30 from minute 2 to 5', [{ at: 120, saver: 2 }, { at: 300, saver: 1 }]], ['  plugged into a 144 Hz monitor at minute 2', [{ at: 120, hz: 144 }]], ['  window made small, then big again', [{ at: 100, env: { w: 800, h: 500 } }, { at: 200, env: { w: 1536, h: 864 } }]], ['  tab hidden twice', [{ at: 90, hidden: 1 }, { at: 200, hidden: 1 }]]]) if (!pick || name.includes(pick)) { const a = play(M, { events, log }); rows.push([name, a.text, a.settle, a.range, a.perMin, a.flips, a.late]); }
  const w = rows[0].map((_, i) => Math.max(...rows.map((r) => String(r[i]).length))); console.log(rows.map((r) => r.map((c, i) => String(c).padEnd(w[i])).join('  ')).join('\n'));
}
