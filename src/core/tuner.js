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
// The rhythm (`div`: draw every n-th picture of the screen) is slowed down only when the cheapest picture is still too much: a steady 30 is better
// than a wobbling 40, and 72 on a 144 Hz screen better than something between 80 and 140.
import { cpuCost, effectsLoss, gpuCost, knobsOf, ladder, loss, merge, nameOf, preset, topOf } from './quality.js';

const RATES = [30, 48, 50, 60, 72, 75, 85, 90, 100, 120, 144, 165, 180, 200, 240, 360], WAIT = 18, LONGEST = 600; // seconds before a failed step is tried again
// late: share of late pictures that one notices · start / again: share of the time of a picture that the first start and later ones may fill · keep: what a step down leaves filled · fill: how far a step up may go
export const TASTE = { late: 0.14, busy: 0.36, startG: 1.12, startC: 0.98, againG: 0.92, againC: 0.86, keepG: 0.93, keepC: 0.88, roomG: 0.86, fillG: 0.93, roomC: 0.74, fillC: 0.85, calm: 4 };
const N = 128, snap = (ms) => { const f = 1000 / ms; for (const r of RATES) if (Math.abs(f / r - 1) < 0.045) return 1000 / r; return ms; };
const sorted = new Float64Array(N);
function share(a, n, p) { if (!n) return 0; for (let i = 0; i < n; i++) { const v = a[i]; let j = i; while (j > 0 && sorted[j - 1] > v) { sorted[j] = sorted[j - 1]; j--; } sorted[j] = v; } return sorted[Math.min(n - 1, Math.floor(n * p))]; } // the value that a share p of all stays under

export class Tuner {
  // env: see quality.js · mode: 'auto' or the name of a quality · guess: { g, c } speed of card and processor against the yardstick · saved: what save() returned last time
  constructor({ env, mode = 'auto', guess = { g: 0.5, c: 0.8 }, saved = null, period = 1000 / 60 }) {
    this.env = env; this.mode = mode; this.speed = { g: guess.g, c: guess.c }; this.sure = false; this.period = snap(period); this.now = 0; this.changes = 0; this.why = 'start'; this.busy = false; this.timer = undefined; this.odd = 0;
    this.iv = new Float64Array(N); this.cpu = new Float64Array(N); this.gpu = new Float64Array(N); this.raw = new Float64Array(64); this.rn = 0; this.idleRaw = new Float64Array(16); this.in = 0; this.lastT = -1; this.lastDraw = -1; this.probe = 0; this.probeAt = 3; this.probeWait = 2;
    if (saved && saved.v === 1 && saved.g > 0 && saved.c > 0) { this.speed = { g: saved.g, c: saved.c }; this.sure = true; if (saved.hz) this.period = snap(1000 / saved.hz); }
    this.fast = WAIT; this.fastAt = 0; this.wait = { g: WAIT, c: WAIT }; this.upAt = { g: 0, c: 0 }; this.trouble = { g: -99, c: -99 }; this.luck = 0; this.honest = 0; this.id = 0; this.div = 1; this.rhythm(); this.div = this.base; this.build(); this.place(); this.reset(true);
  }

  // ---------- where we are ----------
  build() {
    const { env, mode } = this, auto = mode === 'auto', best = auto ? topOf(env) : preset(mode, env.phone), top = knobsOf(best); // a quality the player chose keeps its look: first go the things nobody misses, then a little of the size of the picture, then the rhythm
    this.G = ladder(top, env, 'gpu', !auto); this.C = ladder(top, env, 'cpu', !auto); this.fine = 0; for (let i = 0; i < this.G.length && loss(this.G[i], env) < loss(this.G[0], env) + 1.3; i++) this.fine = i; this.gi = Math.min(this.gi || 0, this.G.length - 1); this.ci = Math.min(this.ci || 0, this.C.length - 1);
  }
  rhythm() { let b = 1; while (1000 / (this.period * (b + 1)) >= 54) b++; this.base = b; this.slowest = Math.max(1, Math.floor(36 / this.period)); this.crawl = Math.max(1, Math.floor(52 / this.period)); this.div = Math.min(this.div, this.crawl); }
  // how far down the ladders a rhythm may go: a blurry picture (the last part of the ladder) is no better than a steady 30, so it comes after it
  endG(div = this.div) { return div < this.base ? this.fine : div < this.slowest ? this.G.soft : this.G.length - 1; }
  endC(div = this.div) { return div < this.slowest && div >= this.base ? this.C.soft : this.C.length - 1; }
  get budget() { return this.period * this.div; }
  at(gi, ci) { return merge(this.G[gi], this.C[ci]); }
  get knobs() { return this.at(this.gi, this.ci); }
  costG(gi = this.gi, ci = this.ci) { return gpuCost(this.at(gi, ci), this.env); }
  costC(gi = this.gi, ci = this.ci) { return cpuCost(this.at(gi, ci), this.env); }
  // the best steps that should fit, from the speeds known so far
  place() {
    for (;; this.div++) {
      const B = Math.min(this.budget, 1000 / 28), g = B * (this.sure ? TASTE.againG : TASTE.startG) * this.speed.g, c = (B * (this.sure ? TASTE.againC : TASTE.startC) - 0.8) * this.speed.c; let gi = 0, ci = 0;
      const eg = this.endG(), ec = this.endC(); while (ci < ec && this.costC(0, ci) > c) ci++; while (gi < eg && this.costG(gi, ci) > g) gi++; while (ci > 0 && this.costC(gi, ci - 1) <= c) ci--;
      this.gi = gi; this.ci = ci; if (this.div >= this.slowest || this.div < this.base || (this.costG() <= g * 1.12 && this.costC() <= c * 1.12)) return;
    }
  }
  // forget what was measured (a new state, a hidden tab, a loading break)
  reset(fresh) { this.n = this.gn = this.late = 0; this.sum = 0; this.id++; this.hold = 5; this.bad = 0; this.calm = 0; if (fresh) { this.fresh = 6; this.watch = null; this.lastDraw = this.lastT = -1; } }
  setEnv(env) { this.env = env; this.build(); this.place(); this.upAt.g = this.upAt.c = 0; this.why = 'window'; this.changes++; this.reset(true); }
  setMode(mode) { if (mode === this.mode) return; this.mode = mode; this.div = this.base; this.gi = this.ci = 0; this.build(); this.place(); this.upAt.g = this.upAt.c = 0; this.why = 'choice'; this.changes++; this.reset(true); }
  say() { const k = this.knobs; return { name: this.mode === 'auto' ? nameOf(k, this.env) : this.mode, percent: Math.round((k.pr / this.env.dpr) * 100), fps: Math.round(1000 / this.budget), hz: Math.round(1000 / this.period) }; }
  save() { return { v: 1, g: +this.speed.g.toFixed(4), c: +this.speed.c.toFixed(4), hz: Math.round(1000 / this.period), low: !!this.env.lean }; }

  // ---------- the rhythm of the screen ----------
  // Called at every animation frame with its time in ms. True: draw a picture now.
  due(t) {
    const d = t - this.lastT; if (this.lastT < 0 || d <= 0 || d > 250) { this.lastT = this.lastDraw = t; this.idle = false; this.n = this.gn = this.late = 0; this.sum = 0; this.hold = Math.max(this.hold, 3); return true; } // first one, or back from a pause
    this.lastT = t; this.now += d / 1000; if (this.idle) { this.idleRaw[this.in++ % 16] = d; if (this.in >= (this.div > 1 ? 6 : 3)) this.screen(); } this.raw[this.rn++ % 64] = d; if (this.rn % 32 === 0) this.guessRate();
    if (this.probe > 0) { this.probe--; this.idle = true; return false; }
    if (t - this.lastDraw < (this.div - 0.5) * this.period) { this.idle = true; return false; }
    this.idle = false; return true;
  }
  // The shortest steps seen are the screen's own. Shorter than believed: a faster screen. Never as short as believed: either everything is late, or the
  // screen (or a battery saver) got slower. To tell the two apart two pictures are left out: with nothing to draw the next step comes on time.
  guessRate() {
    const n = Math.min(64, this.rn), lo = share(this.raw, n, 0.1); let s = 0, k = 0; for (let i = 0; i < n; i++) if (this.raw[i] < lo * 1.35) { s += this.raw[i]; k++; } const ms = snap(s / k);
    if (ms < this.period * 0.93) { if (this.quick && Math.abs(this.quick / ms - 1) < 0.05) { this.quick = 0; this.setPeriod(ms); } else this.quick = ms; return; } this.quick = 0;
    if (this.div === 1 && lo > this.period * 1.12 && this.now > this.probeAt) this.ask();
  }
  ask() { if (this.div !== 1 || this.probe || this.now < this.probeAt) return false; this.probe = 3; this.in = 0; this.probeAt = this.now + this.probeWait; this.probeWait = Math.min(60, this.probeWait * 2); return true; }
  screen() { this.in = Math.min(this.in, 16); const ms = snap(share(this.idleRaw, this.in, 0.3)); this.in = 0; if (ms > this.period * 1.12) { if (this.div === 1 || (this.long && Math.abs(this.long / ms - 1) < 0.06)) { this.long = 0; this.setPeriod(ms); } else this.long = ms; } else this.long = 0; }
  setPeriod(ms) { const B = this.budget; this.period = ms; this.div = Math.max(1, Math.round(B / ms)); this.rhythm(); if (this.div > this.base || ms > 25) this.div = this.base; this.probeWait = 2; this.why = Math.round(1000 / ms) + ' Hz screen'; this.changes++; this.reset(true); } // the picture itself stays; from here on it is measured again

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
    const n = Math.min(this.n, N), sec = this.sum / 1000, late = this.late / this.n, iv = this.sum / this.n, B = this.budget, cms = share(this.cpu, n, 0.75), c = cms + 0.8, timed = this.gn >= 4 && this.timer !== false, g = timed ? share(this.gpu, Math.min(this.gn, N), 0.75) : 0, gl = g / B, cl = c / B;
    this.n = this.gn = this.late = 0; this.sum = 0; this.last = { late, iv, cpu: cms, gpu: g, gl, cl }; if (this.fresh > 0) this.fresh -= sec;
    this.speed.c += (this.costC() / Math.max(0.5, cms) - this.speed.c) * 0.25; if (g) this.speed.g += (this.costG() / g - this.speed.g) * 0.35;
    const lateBad = late > (this.busy ? TASTE.busy : TASTE.late); const end = this.div >= this.slowest && this.gi === this.G.length - 1; let gBad = lateBad && (g ? gl > 0.74 : cl < 0.78), cBad = lateBad && cl > 0.7;
    if (lateBad && !gBad && !cBad) { if (++this.odd >= 4) { this.odd = 0; if (g && gl < 0.55) this.timer = false; gBad = true; } } else if (!lateBad) this.odd = 0; // late although neither side looks full: something else on this computer, or a clock that lies
    if (late > 0.9 && cl < 0.9 && this.ask()) { this.hold = 6; return false; } // every single picture late: perhaps the screen itself has slowed down (battery saver)? Ask before anything is taken away
    if (gBad || cBad) return this.tooMuch(gBad, cBad, late, iv, g, c, B, end);

    this.bad = 0; if (late > 0.05) { this.calm *= 0.5; return false; } this.calm += sec; if (!g && this.calm > 10) this.speed.g = Math.max(this.speed.g, this.costG() / (B * 0.92));
    if (this.watch) { if (this.now < this.watch.until) return false; const w = this.watch; this.watch = null; this.luck++; if (w.side === 'g' && g && w.g) this.honest = (g / w.g - 1) < 0.35 * (this.costG() / w.cost - 1) ? 0 : this.now + 240; } // more work took more time: the clock is honest, no need to try blindly
    return this.roomLeft(g, c, B, gl, cl);
  }

  tooMuch(gBad, cBad, late, iv, g, c, B, end) {
    this.calm = 0; this.bad++; const w = this.watch; if (w) { if (late > (end ? 0.4 : TASTE.late) || (this.bad > 1 && !end)) return this.undo(); return false; }
    if (this.bad < (late > 0.45 || this.fresh > 0 ? 1 : this.busy ? 4 : 3)) return false;
    for (const [x, bad] of [['g', gBad], ['c', cBad]]) if (bad) { this.wait[x] = this.lastUp && this.lastUp.side === x && this.now - this.lastUp.at < 60 ? Math.min(LONGEST, this.wait[x] * 2) : Math.max(WAIT / 2, this.wait[x] * (this.now - this.trouble[x] > 180 ? 0.5 : 1)); this.upAt[x] = this.now + this.wait[x]; this.trouble[x] = this.now; } // the last step up did not last: longer until the next one
    const load = g || iv, a = this.gi, b = this.ci; if (!g) this.speed.g = this.costG() / iv; let ok = true;
    if (gBad) ok = this.down('g', Math.min(0.96, Math.max(0.5, (TASTE.keepG * B) / load))) && ok; if (cBad) ok = this.down('c', Math.min(0.96, Math.max(0.5, (TASTE.keepC * B) / c))) && ok;
    this.stuck = ok || late < 0.45 ? 0 : (this.stuck || 0) + 1; // a steady 20 is the very last way out: only when even the cheapest picture misses every other one of 30
    if (!ok && (this.div < this.slowest || (this.div < this.crawl && this.stuck > 5))) { this.stuck = 0; this.gi = a; this.ci = b; return this.slower(gBad ? load : 0, c); }
    if (this.gi === a && this.ci === b) return false; this.luck = 0; return this.changed(gBad ? (cBad ? 'both sides full' : 'graphics card full') : 'processor full');
  }
  // down the ladder until the wanted share of the present cost is reached; false: not even the last step is enough
  down(s, ratio) {
    const L = s === 'g' ? this.G : this.C, i = s === 'g' ? 'gi' : 'ci', cost = () => (s === 'g' ? this.costG() : this.costC()), c0 = cost(), end = s === 'g' ? this.endG() : this.endC(); let k = this[i]; const from = k;
    while (k < end) { this[i] = ++k; if (cost() <= c0 * ratio) return true; } return k > from && cost() <= c0 * Math.min(1, ratio * 1.1);
  }
  slower(g, c) {
    this.div++; const B = this.budget, cg = this.costG(), cc = this.costC(); this.fast = Math.min(LONGEST, this.lastUp && this.lastUp.side === 'r' && this.now - this.lastUp.at < 90 ? this.fast * 2 : this.fast); this.fastAt = this.now + this.fast; this.lastUp = null;
    if (g) this.speed.g = cg / g; this.speed.c = cc / Math.max(0.5, c - 0.8); this.place(); /* (it may go slower still) */ this.luck = 0; return this.changed('slower rhythm');
  }
  undo() {
    const w = this.watch; this.watch = null; this.luck = 0; this.gi = w.gi; this.ci = w.ci; if (w.side === 'r') { this.div = w.div; this.fast = Math.min(LONGEST, this.fast * 2); this.fastAt = this.now + this.fast; } else { const s = w.side; this.wait[s] = Math.min(LONGEST, this.wait[s] * 2); this.upAt[s] = this.now + this.wait[s]; this.trouble[s] = this.now; }
    this.lastUp = null; this.fresh = 0; return this.changed('taken back');
  }

  roomLeft(g, c, B, gl, cl) {
    const eager = this.fresh > 0, saver = this.period > 25 ? 0.5 : 1; const may = (s) => eager || this.now > this.upAt[s]; // a battery saver holds the screen at 30: enjoy the rest, do not fill it with work
    if (this.busy && !eager) return false; const kg = this.costG(), kc = this.costC(), most = eager ? 1.7 : 1.16;
    // (blind: no card clock, and the best picture has long been on time: only a try can tell if the trouble is over; first as it is, after a failure with a cheaper picture)
    // the rhythm: back to the normal one as soon as the machine can do it, faster than that only with (nearly) nothing taken away
    if (this.div > 1 && this.now > this.fastAt && this.calm > (this.div > this.base ? 12 : eager ? 1 : 8) && (this.div > this.base || this.gi <= this.fine) && saver === 1) {
      const B2 = B - this.period, room = g || kg / this.speed.g, blind = !g && this.gi === 0 && this.calm > 15, last = this.endG(this.div - 1); let j = this.gi; if (!blind || this.fast > WAIT) while (j < last && (room * this.costG(j)) / kg > B2 * 0.78) j++; let i = this.ci; const end = this.div > this.base ? this.endC(this.div - 1) : this.ci; while (i < end && ((c - 0.8) * this.costC(j, i)) / kc + 0.8 > B2 * 0.72) i++;
      const tight = this.div > this.slowest ? 1.15 : 1; if ((blind || (room * this.costG(j, i)) / kg <= B2 * 0.8 * tight) && ((c - 0.8) * this.costC(j, i)) / kc + 0.8 <= B2 * 0.75 * tight) { this.up('r', j, i, this.div - 1); return this.changed('faster rhythm'); }
    }
    if (this.ci > 0 && may('c') && cl < TASTE.roomC * saver && this.calm > (eager ? 0.2 : TASTE.calm)) { let i = this.ci; while (i > 0 && ((c - 0.8) * this.costC(this.gi, i - 1)) / kc + 0.8 < B * TASTE.fillC * saver && this.costC(this.gi, i - 1) < kc * most) i--; if (i < this.ci) { this.up('c', this.gi, i, this.div); return this.changed('processor has room'); } }
    if (this.gi === 0 || !may('g')) return false;
    if (g && gl < TASTE.roomG * saver) { if (this.calm < (eager ? 0.2 : TASTE.calm)) return false; let j = this.gi; while (j > 0 && (g * this.costG(j - 1)) / kg < B * TASTE.fillG * saver && this.costG(j - 1) < kg * most) j--; if (j < this.gi) { this.up('g', j, this.ci, this.div); return this.changed('graphics card has room'); } }
    // nothing to measure with, or a card that slows its own clock when it is bored and always looks busy: try a step and watch
    if (saver < 1 || (g && (gl > 0.92 || this.now < this.honest)) || this.calm < (eager ? 0.6 : 12 / (1 + Math.min(3, this.luck)))) return false; const j = Math.max(0, this.gi - 1 - Math.min(3, this.luck)); let q = this.gi; while (q > j && (q === this.gi || this.costG(q - 1) < kg * (eager ? 1.5 : 1.25))) q--; if (q === this.gi) return false; this.up('g', q, this.ci, this.div); return this.changed('trying more');
  }
  up(side, gi, ci, div) { this.watch = { side, g: this.last.gpu, cost: this.costG(), gi: this.gi, ci: this.ci, div: this.div, until: this.now + (this.fresh > 0 ? 0.8 : 3.5) }; this.lastUp = { side, at: this.now }; this.gi = gi; this.ci = ci; this.div = div; }
  changed(why) { this.why = why; this.changes++; const f = this.fresh, w = this.watch; this.reset(false); this.fresh = f; this.watch = w; return true; }
}
export { effectsLoss };
