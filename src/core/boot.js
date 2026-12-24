// Start-up helpers: small slices with pauses (so the page always answers), named steps with time limits, and the numbers
// behind the progress bar. The loading screen itself lives in index.html and works even when this file never arrives.
import { hwBC } from './device.js';

const SLICE = 20; // ms of work in one go before the browser gets a turn
const screen = () => window.__load || { bar() {}, say() {}, note() {}, stop() {}, done() {} };

// Pauses use message events, not timers: a hidden tab slows timers down to one a second, and loading would crawl.
const channel = new MessageChannel(); let queue = [], began = performance.now();
channel.port1.onmessage = () => { const q = queue; queue = []; began = performance.now(); for (const f of q) f(); };
export function pause() { return new Promise((r) => { queue.push(r); if (queue.length === 1) channel.port2.postMessage(0); }); }
// call often inside long loops: `await tick()` pauses only when the current slice is used up
export function tick(ms = SLICE) { return performance.now() - began > ms ? pause() : undefined; }
export const nap = (ms) => new Promise((r) => setTimeout(r, ms));

// waits for a promise, but never longer than ms
export function limit(promise, ms, what = 'step') {
  let t; const late = new Promise((_, no) => { t = setTimeout(() => no(new Error(what + ' took too long')), ms); });
  return Promise.race([promise, late]).finally(() => clearTimeout(t));
}

// What each part of a start weighs in the progress bar (roughly its share of the time on an ordinary laptop).
const WEIGHTS = { graphics: 3, download: 34, city: 13, sky: 3, physics: 3, people: 6, cars: 7, features: 8, shaders: 14, textures: 5, picture: 4 };

export class Boot {
  constructor() { this.steps = []; this.parts = {}; this.total = Object.values(WEIGHTS).reduce((a, b) => a + b, 0); this.said = ''; this.waits = 0; window.__boot = this; }
  // how far one part is, 0..1; the bar only ever moves forward
  part(name, f) {
    f = Math.max(this.parts[name] || 0, Math.min(1, f)); this.parts[name] = f;
    let s = 0; for (const k in WEIGHTS) s += WEIGHTS[k] * (this.parts[k] || 0);
    screen().bar(0.04 + 0.95 * (s / this.total));
  }
  // `crumb`: the short form for the breadcrumb trail, when the text itself holds changing numbers
  say(text, crumb = text) { if (text !== this.said && !window.__err) { this.said = text; screen().say(text); hwBC(crumb); } }
  // while something waits for downloads, the loading text shows how much has arrived
  async waitFor(p) { this.waits++; try { return await p; } finally { this.waits--; } }
  // notes when a part inside a step begins (the part before it ends there); shown by tests/loading.py
  mark(name) { const t = performance.now(); if (this.open) this.open.t1 = t; this.open = name ? { name: '· ' + name, t0: t } : null; if (name) this.steps.push(this.open); }
  // Runs one named step. When it fails: `otherwise(error)` supplies something to go on with; without it the error stops the start.
  async step(name, fn, otherwise) {
    const s = { name, t0: performance.now() }; this.steps.push(s); hwBC(name);
    try { return await fn(s); }
    catch (x) { s.note = 'fallback: ' + (x && x.message); if (!otherwise) throw x; console.warn('[game] ' + name + ': ' + (x && x.message)); return await otherwise(x); }
    finally { s.t1 = performance.now(); if (name in WEIGHTS) this.part(name, 1); }
  }
}
// The graphics driver stopped during play and did not come back by itself (when it does, the page reloads)
export function driverStopped() {
  setTimeout(() => {
    const d = document.createElement('div'); d.style.cssText = 'position:fixed;inset:0;z-index:99;display:flex;flex-direction:column;gap:18px;align-items:center;justify-content:center;background:#0b0712ee;color:#fff;font:16px/1.5 Inter,system-ui,sans-serif;text-align:center;padding:24px';
    d.innerHTML = '<div>The graphics driver stopped. Your progress is saved.</div><button class="startbtn" style="margin:0">RESTART</button>'; d.querySelector('button').onclick = () => location.reload(); document.body.appendChild(d);
  }, 4000);
}
export { screen as loadingScreen };
