// Makes the sounds on another processor core, so that the game never waits for them.
import { render, engineJobs, laneJob, echoes } from './recipes.js';
// sent as 16-bit numbers: half the memory while a sound waits for its first use
const pack = (a) => { let p = 1e-6; for (let i = 0; i < a.length; i++) { const v = a[i] < 0 ? -a[i] : a[i]; if (v > p) p = v; } const o = new Int16Array(a.length), k = 32767 / p; for (let i = 0; i < a.length; i++) o[i] = Math.round(a[i] * k); return [o, 1 / k]; };
const send = (m) => { m.k = m.ch.map((a, i) => { const [o, k] = pack(a); m.ch[i] = o; return k; }); self.postMessage(m, m.ch.map((a) => a.buffer)); };
self.onmessage = (e) => {
  const { list, engine, lane, echo, base, lean } = e.data;
  if (list) for (const [name, v] of list) { try { send({ name, v, ...render(name, v, base) }); } catch (x) { self.postMessage({ fail: name + ': ' + x }); } }
  if (engine) { let i = 0; for (const l of engineJobs(engine, base, lean)) send({ engine, i: i++, ...l }); self.postMessage({ engine, done: true }); }
  if (echo) self.postMessage({ echo: echoes(echo, lean) });
  if (lane) for (const hi of [0, 1]) send({ lane, hi, ...laneJob(lane, hi) });
  self.postMessage({ next: true });
};
