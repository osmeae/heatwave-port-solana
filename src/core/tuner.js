// The brain behind "Auto": finds out what this computer can carry and keeps the game steady, minute after minute. It starts from the promise of the
// card's name (or from what worked last time), then only believes what it measures: when frames arrive, how long the processor and the
// graphics card work on one. No three.js, no browser, no clock of its own: core/autotune.js feeds it and turns the knobs, tests/tuner-sim.mjs
// lets it play against made-up machines.
//
// Two ladders (core/quality.js) lead from the best picture to the cheapest: one for the graphics card, one for the processor, each step the
// least visible one for what it saves. Which side is full decides which ladder moves. Down goes fast, up goes slowly, and a step up that went
// wrong is taken back at once and not tried again for a while, twice as long each time: so nothing flickers.
// The rule (the player asked for it): the picture comes first. Every device starts with as much as it can probably carry, a little more rather than less, and something is taken away only when
// pictures really come late for more than a second, never because a card merely looks busy. TASTE holds the numbers of that rule.
// Who is to blame? A page sees its own work and, sometimes, a clock of the card. It never sees the browser's part of the work (handing hundreds of draws to the card, carrying the finished
// picture from one graphics chip to the other in a Mac with two). When pictures come late and neither clock is full, nothing is guessed: for half a second the picture is made much smaller
// (listen, heard). Does it help? Then pixels are the trouble, and the graphics ladder goes down. Does it not? Then the picture stays sharp, and the canvas or the number of draws goes down instead.
// (Before, the graphics ladder went down to its very end for nothing: a third of the screen, blurry, and just as late.)
// The rhythm (`div`: draw every n-th picture of the screen) is slowed down only when the cheapest picture is still too much: a steady 30 is better
// than a wobbling 40, and 72 on a 144 Hz screen better than something between 80 and 140.
import { cpuCost, effectsLoss, gpuCost, knobsOf, ladder, loss, merge, nameOf, outMin, preset, topOf } from './quality.js';

const RATES = [30, 48, 50, 60, 72, 75, 85, 90, 100, 120, 144, 165, 180, 200, 240, 360], WAIT = 18, LONGEST = 600; // seconds before a failed step is tried again
// late: share of late pictures that one notices · start / again: share of the time of a picture that the first start and later ones may fill · keep: what a step down leaves filled · fill: how far a step up may go
export const TASTE = { late: 0.14, busy: 0.36, startG: 1.12, startC: 0.98, againG: 0.92, againC: 0.86, keepG: 0.93, keepC: 0.88, roomG: 0.86, fillG: 0.93, roomC: 0.74, fillC: 0.85, calm: 4 };
const N = 128, snap = (ms) => { const f = 1000 / ms; for (const r of RATES) if (Math.abs(f / r - 1) < 0.045) return 1000 / r; return ms; }, known = (ms) => RATES.some((r) => Math.abs(1000 / ms / r - 1) < 0.005);
const sorted = new Float64Array(N);
function share(a, n, p) { if (!n) return 0; for (let i = 0; i < n; i++) { const v = a[i]; let j = i; while (j > 0 && sorted[j - 1] > v) { sorted[j] = sorted[j - 1]; j--; } sorted[j] = v; } return sorted[Math.min(n - 1, Math.floor(n * p))]; } // the value that a share p of all stays under

export class Tuner {
  // env: see quality.js · mode: 'auto' or the name of a quality · guess: { g, c } speed of card and processor against the yardstick · saved: what save() returned last time
  constructor({ env, mode = 'auto', guess = { g: 0.5, c: 0.8 }, saved = null, period = 1000 / 60 }) {
    this.env = env; this.mode = mode; this.speed = { g: guess.g, c: guess.c }; this.sure = false; this.period = snap(period); this.againAt = this.longN = 0; this.guessC = guess.c; this.now = 0; this.changes = 0; this.why = 'start'; this.busy = false; this.timer = undefined; this.odd = 0;
    this.iv = new Float64Array(N); this.cpu = new Float64Array(N); this.gpu = new Float64Array(N); this.raw = new Float64Array(64); this.rn = 0; this.idleRaw = new Float64Array(16); this.in = 0; this.lastT = -1; this.lastDraw = -1; this.probe = 0; this.probeAt = 3; this.probeWait = 2;
    this.guess = guess.g; this.test = null; this.drv = 0; /* how much the browser gets done for a ms, in the units of cpuCost; 0: has never been the trouble */ this.deaf = this.keen = 0; this.quiet = this.eager = 45; this.large = 60; this.largeAt = this.drvAt = 0; this.no = this.since = 0; this.proof = null; this.heardOf = []; // until when it is known that pixels are not / are the trouble
    if (saved && saved.v === 2 && saved.g > 0 && saved.c > 0) { this.speed = { g: saved.g, c: saved.c }; this.sure = true; if (saved.d > 0) { this.drv = saved.d; this.deaf = 40; } if (saved.hz >= 55 && known(snap(1000 / saved.hz))) this.period = snap(1000 / saved.hz); this.speed.c = Math.max(saved.c, guess.c * 0.3); /* (what older versions noted for the processor was mostly waiting) */ }
    this.best = this.period;
    this.fast = WAIT; this.fastAt = 0; this.wait = { g: WAIT, c: WAIT }; this.upAt = { g: 0, c: 0 }; this.trouble = { g: -99, c: -99 }; this.luck = 0; this.honest = 0; this.id = 0; this.div = 1; this.rhythm(); this.div = this.base; this.build(); this.place(); this.reset(true);
  }

  // ---------- where we are ----------
  build() {
    this.proof = null; // (it speaks of steps of the ladder before)
    const { env, mode } = this, auto = mode === 'auto', best = auto ? topOf(env) : preset(mode, env.phone), top = knobsOf(best); // a quality the player chose keeps its look: first go the things nobody misses, then a little of the size of the picture, then the rhythm
    this.G = ladder(top, env, 'gpu', !auto); this.C = ladder(top, env, 'cpu', !auto); this.fine = 0; for (let i = 0; i < this.G.length && loss(this.G[i], env) < loss(this.G[0], env) + 1.3; i++) this.fine = i; this.gi = Math.min(this.gi || 0, this.G.length - 1); this.ci = Math.min(this.ci || 0, this.C.length - 1);
  }
  rhythm() { let b = 1; while (1000 / (this.period * (b + 1)) >= 54) b++; this.base = b; this.slowest = Math.max(1, Math.floor(36 / this.period)); this.crawl = Math.max(1, Math.floor(52 / this.period)); this.div = Math.min(this.div, this.crawl); }
  // how far down the ladders a rhythm may go: a blurry picture (the last part of the ladder) is no better than a steady 30, so it comes after it
  endG(div = this.div) { return div < this.base ? this.fine : div < this.slowest ? this.G.soft : this.G.length - 1; }
  endC(div = this.div) { return div < this.slowest && div >= this.base ? this.C.soft : this.C.length - 1; }
  get budget() { return this.period * this.div; }
  at(gi, ci) { return merge(this.G[gi], this.C[ci]); }
  get knobs() { const k = this.at(this.gi, this.ci), t = this.test; if (!t) return k; if (t.kind === 'pr' || this.env.full) return { ...k, pr: Math.max(0.35, k.pr * 0.6) }; const out = Math.max(outMin(this.env), k.out * 0.66); return { ...k, out, pr: Math.min(k.pr, out) }; }
  // the processor's load of the step (gi, ci) in ms: the game's own work, or the browser's where that is known to be more
  loadC(c, gi = this.gi, ci = this.ci) { const own = ((c - 0.8) * this.costC(gi, ci)) / this.costC() + 0.8; return this.drv ? Math.max(own, this.costC(gi, ci) / this.drv) : own; }
  costG(gi = this.gi, ci = this.ci) { return gpuCost(this.at(gi, ci), this.env); }
  costC(gi = this.gi, ci = this.ci) { return cpuCost(this.at(gi, ci), this.env); }
  // the best steps that should fit, from the speeds known so far
  place() {
    for (;; this.div++) {
      const B = Math.min(this.budget, 1000 / 28), g = B * (this.sure ? TASTE.againG : TASTE.startG) * this.speed.g, c = Math.min((B * (this.sure ? TASTE.againC : TASTE.startC) - 0.8) * this.speed.c, this.drv ? B * 0.95 * this.drv : 1e9); let gi = 0, ci = 0;
      const eg = this.endG(), ec = this.endC(); while (ci < ec && this.costC(0, ci) > c) ci++; while (gi < eg && this.costG(gi, ci) > g) gi++; while (ci > 0 && this.costC(gi, ci - 1) <= c) ci--;
      this.gi = gi; this.ci = ci; if (this.div >= this.slowest || this.div < this.base || (this.costG() <= g * 1.12 && this.costC() <= c * 1.12)) return;
    }
  }
  // forget what was measured (a new state, a hidden tab, a loading break)
  reset(fresh) { this.n = this.gn = this.late = 0; this.sum = 0; this.id++; this.hold = 5; this.bad = 0; this.calm = 0; if (fresh) { this.fresh = 6; this.watch = null; this.lastDraw = this.lastT = -1; } }
  setEnv(env) { this.test = null; this.env = this.env.most ? { ...env, most: this.env.most } : env; this.build(); this.place(); this.upAt.g = this.upAt.c = 0; this.why = 'window'; this.changes++; this.reset(true); }
  // (what was measured is known by now, so no hopeful start; and beliefs from the old picture do not hold for the new one: "Auto" after a slow Ultra kept them, and lagged)
  setMode(mode) { if (mode === this.mode) return; this.test = null; this.mode = mode; if (this.now > 8) this.sure = true; this.period = this.best; this.rhythm(); this.drv = this.deaf = this.keen = this.no = this.odd = this.stuck = this.long = 0; this.quiet = this.eager = 45; this.wait = { g: WAIT, c: WAIT }; this.fast = WAIT; this.fastAt = 0; this.speed.c = Math.max(this.speed.c, this.guessC * 0.3); this.div = this.base; this.gi = this.ci = 0; this.build(); this.place(); this.upAt.g = this.upAt.c = 0; this.why = 'choice'; this.changes++; this.reset(true); }
  say() { const k = this.at(this.gi, this.ci); return { name: this.mode === 'auto' ? nameOf(k, this.env) : this.mode, percent: Math.round((k.pr / this.env.dpr) * 100), shown: Math.round((Math.max(k.out, k.pr) / this.env.dpr) * 100), fps: Math.round(1000 / this.budget), hz: Math.round(1000 / this.period) }; }
  save() { return { v: 2, g: +this.speed.g.toFixed(4), c: +this.speed.c.toFixed(4), ...(this.drv ? { d: +this.drv.toFixed(4) } : {}), hz: Math.round(1000 / this.best), low: !!this.env.lean }; }

  // ---------- the rhythm of the screen ----------
  // Called at every animation frame with its time in ms. True: draw a picture now.
  due(t) {
    const d = t - this.lastT; if (this.lastT < 0 || d <= 0 || d > 250) { this.lastT = this.lastDraw = t; this.idle = false; this.n = this.gn = this.late = 0; this.sum = 0; this.hold = Math.max(this.hold, 3); return true; } // first one, or back from a pause
    this.lastT = t; this.now += d / 1000; if (this.idle) { this.idleRaw[this.in++ % 16] = d; if (this.in >= (this.div > 1 ? 6 : 3)) this.screen(); } this.raw[this.rn++ % 64] = d; if (this.rn % 32 === 0) this.guessRate();
    if (this.probe > 0) { this.probe--; this.idle = true; return false; }
    if (t - this.lastDraw < (this.div - 0.5) * this.period) { this.idle = true; return false; }
    this.idle = false; return true;
  }
  // Only what screens really do is believed: one of the known rates, 30 at the least (battery saver), and only when it is seen again and again. Safari wakes the page when the card is done, not with the
  // beat of the screen: a Mac under load was taken for a screen of 15, 34, 38, 72, 111 or 180 Hz, and with "a 15 Hz screen" 15 pictures a second were fine. A slower rate is asked about again every half minute.
  // The shortest steps seen are the screen's own. Shorter than believed: a faster screen. Never as short as believed: either everything is late, or the
  // screen (or a battery saver) got slower. To tell the two apart two pictures are left out: with nothing to draw the next step comes on time.
  guessRate() {
    const n = Math.min(64, this.rn), lo = share(this.raw, n, 0.1); let s = 0, k = 0; for (let i = 0; i < n; i++) if (Math.abs(this.raw[i] - lo) < 0.05 * lo + 0.6) { s += this.raw[i]; k++; } const ms = snap(s / k), sure = n >= 64 && k > n * 0.3 && known(ms); // (a bunch of quick steps after a long one is no faster screen)
    if (ms < this.period * 0.93 && sure) { if (this.quick && Math.abs(this.quick / ms - 1) < 0.05) { if (++this.quickN >= (this.now < 8 ? 1 : 2)) { this.quick = 0; this.setPeriod(ms); } } else { this.quick = ms; this.quickN = 0; } return; } this.quick = 0;
    if (this.div === 1 && this.now > this.probeAt && (lo > this.period * 1.12 || (this.period > this.best * 1.1 && this.now > this.againAt))) { this.againAt = this.now + 30; this.ask(); }
  }
  ask() { if (this.div !== 1 || this.probe || this.now < this.probeAt) return false; this.probe = 4; this.in = 0; this.probeAt = this.now + this.probeWait; this.probeWait = Math.min(60, this.probeWait * 2); return true; }
  screen() {
    this.in = Math.min(this.in, 16); const quick = snap(share(this.idleRaw, this.in, 0)), ms = snap(share(this.idleRaw, this.in, 0.3)); this.in = 0;
    if (this.period > this.best * 1.1 && quick < this.period * 0.8) { this.long = 0; this.probeAt = this.now + 20; return this.setPeriod(this.best); } // one quick step with nothing to draw: the screen was never that slow, or no longer is
    if (quick > this.period * 1.12 && ms > this.period * 1.12 && ms < 34.5 && known(ms) && quick > ms * 0.9) { if (this.long && Math.abs(this.long / ms - 1) < 0.06 && ++this.longN >= 2) { this.long = 0; this.setPeriod(ms); } else { if (!this.long || Math.abs(this.long / ms - 1) >= 0.06) this.longN = 0; this.long = ms; this.probeAt = Math.min(this.probeAt, this.now + 1); } } else this.long = 0;
  }
  setPeriod(ms) { const B = this.budget; this.best = Math.min(this.best, ms); this.period = ms; this.div = Math.max(1, Math.round(B / ms)); this.rhythm(); if (this.div > this.base || ms > 25) this.div = this.base; this.probeWait = 2; this.why = Math.round(1000 / ms) + ' Hz screen'; this.changes++; this.reset(true); } // the picture itself stays; from here on it is measured again

  // ---------- measuring ----------
  // After every drawn frame: its time t, how long the processor worked on it. gpuTime(ms, id) follows some frames later where the browser can measure it.
  frame(t, cpu) {
    const iv = t - this.lastDraw; this.lastDraw = t; if (!(iv > 0 && iv < 250)) return false; if (this.hold > 0) { this.hold--; return false; }
    const i = this.n % N; this.iv[i] = iv; this.cpu[i] = cpu; this.n++; this.sum += iv; if (iv > (this.div + 0.5) * this.period) this.late++;
    return this.sum >= (this.fresh > 0 ? 260 : 480) && this.n >= (this.fresh > 0 ? 8 : 12) ? this.decide() : false;
  }
  gpuTime(ms, id) { if (id !== this.id || !(ms > 0.05 && ms < 400)) return; this.gpu[this.gn++ % N] = ms; }

  // ---------- deciding ----------
  decide() {
    const n = Math.min(this.n, N), sec = this.sum / 1000, late = this.late / this.n, iv = this.sum / this.n, B = this.budget, cms = share(this.cpu, n, 0.75), c = cms + 0.8, timed = this.gn >= 4 && this.timer !== false, /* (a clock that was caught lying counts for nothing) */ g = timed ? share(this.gpu, Math.min(this.gn, N), 0.75) : 0, gl = g / B, cl = c / B;
    this.n = this.gn = this.late = 0; this.sum = 0; this.last = { late, iv, cpu: cms, gpu: g, gl, cl }; if (this.fresh > 0) this.fresh -= sec;
    if (this.test) return this.heard(late, iv, c, B);
    const lateBad = late > (this.busy ? TASTE.busy : TASTE.late), deaf = this.now < this.deaf, mixed = lateBad && !g && !deaf; // mixed: without a clock of the card the processor's time may be nothing but waiting for the card (Safari): it says nothing about the processor then
    if (!mixed) this.speed.c += (this.costC() / Math.max(0.5, cms) - this.speed.c) * 0.25; if (g) this.speed.g += (this.costG() / g - this.speed.g) * 0.35;
    const end = this.div >= this.slowest && this.gi === this.G.length - 1, floor = this.gi >= this.endG() && this.ci >= this.endC() && this.div >= this.slowest; let gBad = lateBad && (g ? gl > 0.74 : false), cBad = lateBad && cl > 0.7;
    if (late > 0.9 && cl < 0.9 && this.ask()) { this.hold = 6; return false; } // every single picture late: perhaps the screen itself has slowed down (battery saver)? Ask before anything is taken away
    // "The processor is full" and no clock to say what it was waiting for: ask with a smaller picture before people and cars are taken away. (Before, Safari on a Mac stayed at a full, sharp picture with
    // the dearest shadows and 20 pictures a second for good: only the wrong ladder went down)
    if (cBad && mixed && !this.env.phone && !this.watch && !floor) { if (this.now < this.keen) { cBad = false; gBad = true; } else { if (++this.odd < (late > 0.45 ? 1 : 2)) return false; this.odd = 0; return this.listen('pr', late, iv); } }
    if (lateBad && this.watch) return this.tooMuch(gBad, cBad, late, iv, g, c, B, end);
    if (lateBad && !cBad && !(gBad && !deaf) && !floor) { /* (floor: nothing is left to take away, and a try would only make the picture jump) */ // late, and nobody looks full: ask with an experiment, or remember what the last one said
      if (deaf) return this.tooMuch(false, true, late, iv, g, Math.max(c, iv * 0.98), B, end, true); if (this.now < this.keen || this.env.phone) gBad = true; /* (a phone shows every change of size: there the steps down themselves are the experiment) */ else { if (++this.odd < (late > 0.45 ? 1 : this.busy ? 4 : 2)) return false; this.odd = 0; return this.listen('pr', late, iv); }
    } else if (!lateBad) this.odd = 0;
    if (gBad && !cBad && (g || this.env.phone) && this.lies(iv, B)) { this.timer = false; this.gi = this.proof.gi; this.proof = null; return this.listen('pr', late, iv); }
    if (gBad || cBad) return this.tooMuch(gBad, cBad, late, iv, g, c, B, end);

    this.bad = 0; if (late > 0.05) { this.calm *= 0.5; return false; } this.calm += sec; if (!g && this.calm > 10) this.speed.g = Math.max(this.speed.g, this.costG() / (B * 0.92));
    if (this.watch) { if (this.now < this.watch.until) return false; const w = this.watch; this.watch = null; this.luck++; if (w.side === 'g' && g && w.g) this.honest = (g / w.g - 1) < 0.35 * (this.costG() / w.cost - 1) ? 0 : this.now + 240; } // more work took more time: the clock is honest, no need to try blindly
    return this.roomLeft(g, c, B, gl, cl);
  }

  // ---------- experiments ----------
  // the card's clock says "full", but steps down the graphics ladder shorten nothing: a clock that lies
  lies(iv, B) { const p = this.proof; if (!p || this.now - p.at > 25) { this.proof = { at: this.now, iv, cost: this.costG(), gi: this.gi }; return false; } const r = this.costG() / p.cost; return r < 0.8 && iv > B * 1.1 && iv > p.iv * (1 - (1 - r) * 0.3); }
  // for half a second with a much smaller picture ('pr') or canvas ('out')
  listen(kind, late, iv) { this.test = { kind, late, iv, calm: this.now - (this.since || 0) }; return this.changed('trying what helps'); }
  heard(late, iv, c, B) {
    const t = this.test, was = Math.max(0.02, t.iv / B - 1), now = Math.max(0, iv / B - 1), yes = now < was * 0.55 || late < t.late * 0.4; this.test = null; this.heardOf.push([Math.round(this.now), t.kind, +t.iv.toFixed(1), +iv.toFixed(1), yes ? 1 : 0]); if (this.heardOf.length > 12) this.heardOf.shift();
    if (yes && t.kind === 'pr') { this.no = 0; this.keen = this.now + this.eager; this.eager = Math.min(LONGEST, this.eager * 2); this.deaf = 0; this.speed.g = this.costG() / t.iv; const a = this.gi; if (!this.down('g', Math.min(0.96, Math.max(t.late < 0.7 && t.calm > 6 ? 0.8 : 0.5, (TASTE.keepG * B) / t.iv))) && this.div < this.slowest) { this.gi = a; return this.slower(t.iv, 0); } return this.changed('pixels are the trouble'); }
    if (yes) { this.no = 0; const o = this.at(this.gi, this.ci).out; this.env = { ...this.env, most: Math.max(outMin(this.env), o * 0.82) }; this.largeAt = this.now + this.large; this.build(); this.gi = Math.min(this.gi, this.endG()); return this.changed('canvas too large'); }
    if (t.kind === 'pr' && !this.env.full && this.at(this.gi, this.ci).out > outMin(this.env) * 1.12) return this.listen('out', t.late, t.iv);
    if (++this.no < 2) { this.odd = 0; return this.changed('no difference'); } // once more: perhaps the player only drove into a fuller street
    // not the pixels: give the picture back what was taken from it, and hand the browser fewer things to draw
    this.no = 0; this.deaf = this.now + this.quiet; this.quiet = Math.min(LONGEST, this.quiet * 2); this.speed.g = Math.max(this.speed.g, this.guess * 0.75); let gi = 0; const eg = this.endG(), load = Math.max(c, t.iv * 0.98); this.drv = this.costC() / load; while (gi < eg && this.costG(gi) > B * TASTE.keepG * this.speed.g) gi++; this.gi = Math.min(gi, this.gi); this.upAt.g = this.now;
    const b = this.ci; if (!this.down('c', Math.min(0.96, Math.max(0.5, (0.95 * B) / load))) && this.div < this.slowest) { this.ci = b; return this.slower(0, c); } return this.changed('too many things to draw');
  }

  tooMuch(gBad, cBad, late, iv, g, c, B, end, drv) {
    this.calm = 0; this.bad++; const w = this.watch; if (w) { if (late > (end ? 0.4 : TASTE.late) || (this.bad > 1 && !end)) return this.undo(); return false; }
    if (this.bad < (late > 0.45 || this.fresh > 0 ? 1 : this.busy ? 4 : 3)) return false;
    for (const [x, bad] of [['g', gBad], ['c', cBad]]) if (bad) { this.wait[x] = this.lastUp && this.lastUp.side === x && this.now - this.lastUp.at < 60 ? Math.min(LONGEST, this.wait[x] * 2) : Math.max(WAIT / 2, this.wait[x] * (this.now - this.trouble[x] > 180 ? 0.5 : 1)); this.upAt[x] = this.now + this.wait[x]; this.trouble[x] = this.now; } // the last step up did not last: longer until the next one
    const load = g || iv, a = this.gi, b = this.ci; if (!g && gBad) this.speed.g = this.costG() / iv; if (drv) this.drv = this.drv ? Math.min(this.drv * 1.05, this.costC() / c) : this.costC() / c; let ok = true;
    if (gBad) ok = this.down('g', Math.min(0.96, Math.max(!g && late < 0.7 && this.now - this.since > 6 ? 0.8 : 0.5, (TASTE.keepG * B) / load))) && ok; /* (without a clock the waiting time says more than the work: small steps once it ran well) */ if (cBad) ok = this.down('c', Math.min(0.96, Math.max(0.5, ((drv ? 0.95 : TASTE.keepC) * B) / c))) && ok;
    this.stuck = ok || late < 0.45 ? 0 : (this.stuck || 0) + 1; // a steady 20 is the very last way out: only when even the cheapest picture misses every other one of 30
    if (!ok && (this.div < this.slowest || (this.div < this.crawl && this.stuck > 5))) { this.stuck = 0; this.gi = a; this.ci = b; return this.slower(gBad ? load : 0, gBad && !cBad && !g ? 0 : c); }
    if (this.gi === a && this.ci === b) return false; this.luck = 0; return this.changed(gBad ? (cBad ? 'both sides full' : 'graphics card full') : drv ? 'too many things to draw' : 'processor full');
  }
  // down the ladder until the wanted share of the present cost is reached; false: not even the last step is enough
  down(s, ratio) {
    const L = s === 'g' ? this.G : this.C, i = s === 'g' ? 'gi' : 'ci', cost = () => (s === 'g' ? this.costG() : this.costC()), c0 = cost(), end = s === 'g' ? this.endG() : this.endC(); let k = this[i]; const from = k;
    while (k < end) { this[i] = ++k; if (cost() <= c0 * ratio) return true; } return k > from && cost() <= c0 * Math.min(1, ratio * 1.1);
  }
  slower(g, c) {
    this.div++; const B = this.budget, cg = this.costG(), cc = this.costC(); this.fast = Math.min(LONGEST, this.lastUp && this.lastUp.side === 'r' && this.now - this.lastUp.at < 90 ? this.fast * 2 : this.fast); this.fastAt = this.now + this.fast; this.lastUp = null;
    if (g) this.speed.g = cg / g; if (c && (!this.drv || c < B * 0.7)) this.speed.c = cc / Math.max(0.5, c - 0.8); this.place(); /* (it may go slower still) */ this.luck = 0; return this.changed('slower rhythm');
  }
  undo() {
    const w = this.watch; this.watch = null; this.luck = 0; if (w.drv) { this.drv = w.drv; this.div = w.div; this.freeAt = this.now + (this.freeWait = Math.min(LONGEST, (this.freeWait || 60) * 2)); } else if (this.drv && w.side !== 'g') this.drv = Math.min(this.drv, this.costC() / Math.max(1, this.last.iv)); if (w.side === 'm') { this.env = { ...this.env, most: w.most }; this.build(); this.large = Math.min(LONGEST, this.large * 2); this.largeAt = this.now + this.large; } this.gi = w.gi; this.ci = w.ci; if (w.side === 'm') this.div = w.div; else if (w.side === 'r') { this.div = w.div; this.fast = Math.min(LONGEST, this.fast * 2); this.fastAt = this.now + this.fast; } else { const s = w.side; this.wait[s] = Math.min(LONGEST, this.wait[s] * 2); this.upAt[s] = this.now + this.wait[s]; this.trouble[s] = this.now; }
    this.lastUp = null; this.fresh = 0; return this.changed('taken back');
  }

  roomLeft(g, c, B, gl, cl) {
    const eager = this.fresh > 0, saver = this.period > 25 ? 0.5 : 1; const may = (s) => eager || this.now > this.upAt[s]; // a battery saver holds the screen at 30: enjoy the rest, do not fill it with work
    if (this.busy && !eager) return false; const kg = this.costG(), kc = this.costC(), most = eager ? 1.7 : 1.16;
    // The browser's part was the trouble, and all has been calm for a while: is it over? A look at the full town at the normal rhythm says so; if not, it is taken back at once
    if (this.drv && this.calm > 40 && this.now > (this.freeAt || 0)) { const d = this.drv; this.up('c', this.gi, 0, this.base); this.watch.drv = d; this.drv = 0; return this.changed('is it over?'); }
    if (this.drv && this.calm > 15 && this.now > this.drvAt) { this.drvAt = this.now + 15; this.drv *= 1.05; } // the browser's part may get easier again: nothing says so, only a try can tell
    if (this.env.most && this.calm > 20 && this.now > this.largeAt) { const o = this.env.most; this.up('m', this.gi, this.ci, this.div); this.watch.most = o; this.env = { ...this.env, most: o / 0.82 }; if (this.env.most >= Math.min(2, this.env.dpr) * 0.99) this.env.most = 0; this.build(); this.gi = Math.min(this.gi, this.endG()); return this.changed('a larger canvas'); }
    // (blind: no card clock, and the best picture has long been on time: only a try can tell if the trouble is over; first as it is, after a failure with a cheaper picture)
    // the rhythm: back to the normal one as soon as the machine can do it, faster than that only with (nearly) nothing taken away
    if (this.div > 1 && this.now > this.fastAt && this.calm > (this.div > this.base ? 12 : eager ? 1 : 8) && (this.div > this.base || this.gi <= this.fine) && saver === 1) {
      const B2 = B - this.period, room = g || kg / this.speed.g, blind = !g && this.gi === 0 && this.calm > 15, last = this.endG(this.div - 1); let j = this.gi; if (!blind || this.fast > WAIT) while (j < last && (room * this.costG(j)) / kg > B2 * 0.78) j++; let i = this.ci; const end = this.div > this.base ? this.endC(this.div - 1) : this.ci; while (i < end && this.loadC(c, j, i) > B2 * (this.drv ? 0.9 : 0.72)) i++;
      const tight = this.div > this.slowest ? 1.15 : 1; if ((blind || (room * this.costG(j, i)) / kg <= B2 * 0.8 * tight) && this.loadC(c, j, i) <= B2 * (this.drv ? 0.93 : 0.75) * tight) { this.up('r', j, i, this.div - 1); return this.changed('faster rhythm'); }
    }
    if (this.ci > 0 && may('c') && cl < TASTE.roomC * saver && this.calm > (eager ? 0.2 : TASTE.calm)) { let i = this.ci; while (i > 0 && this.loadC(c, this.gi, i - 1) < B * (this.drv ? 0.93 : TASTE.fillC) * saver && this.costC(this.gi, i - 1) < kc * most) i--; if (i < this.ci) { this.up('c', this.gi, i, this.div); return this.changed('processor has room'); } }
    if (this.gi === 0 || !may('g')) return false;
    if (g && gl < TASTE.roomG * saver) { if (this.calm < (eager ? 0.2 : TASTE.calm)) return false; let j = this.gi; while (j > 0 && (g * this.costG(j - 1)) / kg < B * TASTE.fillG * saver && (j === this.gi || this.costG(j - 1) < kg * most)) j--; /* (one step always, however large it is) */ if (j < this.gi) { this.up('g', j, this.ci, this.div); return this.changed('graphics card has room'); } }
    // nothing to measure with, or a card that slows its own clock when it is bored and always looks busy: try a step and watch
    if (saver < 1 || (g && ((gl > 0.92 && this.calm < 45) || this.now < this.honest)) || this.calm < (eager ? 0.6 : 12 / (1 + Math.min(3, this.luck)))) return false; const j = Math.max(0, this.gi - 1 - Math.min(3, this.luck)); let q = this.gi; while (q > j && (q === this.gi || this.costG(q - 1) < kg * (eager ? 1.5 : 1.25))) q--; if (q === this.gi) return false; this.up('g', q, this.ci, this.div); return this.changed('trying more');
  }
  up(side, gi, ci, div) { this.watch = { side, g: this.last.gpu, cost: this.costG(), gi: this.gi, ci: this.ci, div: this.div, until: this.now + (this.fresh > 0 ? 0.8 : 3.5) }; this.lastUp = { side, at: this.now }; this.gi = gi; this.ci = ci; this.div = div; }
  changed(why) { this.since = this.now; this.why = why; this.changes++; const f = this.fresh, w = this.watch; this.reset(false); this.fresh = f; this.watch = w; return true; }
}
export { effectsLoss };
