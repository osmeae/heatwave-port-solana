// After the title screen is up, everything the first picture did not need comes in: sharper textures, the rest of the cast, the police, spare skies.
// One small piece at a time so playing is never disturbed. A piece that fails is skipped: whoever needs it later asks for it again.
import { assets, RANK } from './assets.js';
import { limit, nap } from './boot.js';
import { caughtUp, nextFrame } from './gpu.js';

export class Stream {
  constructor(game) { this.g = game; this.items = []; this.done = []; this.finished = false; window.__stream = this; }
  add(name, fn, files = []) { this.items.push({ name, fn, files }); }
  async calm() { const g = this.g; await nextFrame(); if (g.state === 'play' && !this.hurry) { await nap(90); await nextFrame(); } }
  // pictures that were left for later (sharper versions, far walls): the most visible first
  takeLater() {
    if (!assets.later.length) return; const R = assets.renderer, L = assets.later.splice(0).sort((a, b) => a.rank - b.rank);
    this.items.unshift(...L.map((l) => ({ name: l.path, files: [l.path], fn: async () => { const put = await l.run(); await nextFrame(); put(); if (R) await caughtUp(R); } })));
  }
  async run() {
    for (;;) {
      this.takeLater(); if (!this.items.length) break;
      const it = this.items.shift(), t0 = performance.now(); for (const n of [it, ...this.items.slice(0, 5)]) assets.want(n.files, RANK.SOON); // downloads run ahead of the work
      try { await limit(Promise.resolve(it.fn()), 120000, it.name); this.done.push([it.name, Math.round(performance.now() - t0)]); } catch (x) { this.done.push([it.name, 'skipped: ' + (x && x.message)]); console.warn('[game] later: ' + it.name + ': ' + (x && x.message)); }
      if (!this.hurry) await this.calm();
    }
    this.finished = true;
  }
}

// While the first picture is being made only the first people are unpacked. Anyone else who is asked for waits here until the stream gets to them.
export class Held {
  constructor(first) { this.first = new Set(first); this.asked = new Map(); }
  has(n) { return this.first.has(n); }
  // Nobody waits here forever: if the background loading has not come round a few seconds after the start, the asker simply loads it now.
  wait(n) { let a = this.asked.get(n); if (!a) { let go; a = new Promise((r) => { go = () => { this.first.add(n); r(); }; }); a.go = go; this.asked.set(n, a); const late = () => { if (assets.live) go(); else setTimeout(late, 6000); }; setTimeout(late, 6000); } return a; }
}
