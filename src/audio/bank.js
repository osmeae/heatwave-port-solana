// The stock of sounds. They are worked out by a worker while the game loads and wait here as plain arrays until they are first played.
import { level, loopify } from './dsp.js';
import { RECIPES, render, engineJobs, laneJob, echoes } from './recipes.js';

const BLEND = { gun_pistol: 0.45, gun_rifle: 0.5, gun_sniper: 0.5, step_hard: 0.45, step_wood: 0.6, mag_in: 0.5, dry: 0.5 };
export class Bank {
  constructor({ lean = false, spawn = null } = {}) {
    this.lean = lean; this.base = lean ? 24000 : 32000; this.raw = new Map(); this.buf = new Map(); this.lastV = new Map(); this.extra = new Map(); this.engines = new Map(); this.lanes = new Map(); this.ctx = null; this.fails = []; this.jobs = []; this.w = null; this.busy = 0; this.rush = new Set();
    if (spawn) try { this.w = spawn(); this.w.onmessage = (e) => { if (e.data.next) { this.busy--; this.pump(); } else this.take(e.data); }; this.w.onerror = (e) => { if (e && e.preventDefault) e.preventDefault(); this.noWorker(); }; } catch (e) { this.w = null; }
  }
  count(name) { const r = RECIPES[name]; return !r || r.n === 0 ? 0 : Math.max(1, this.lean && !r.all ? Math.ceil((r.n || 1) * 0.6) : r.n || 1); }
  // names in the order in which they are needed. The worker gets two jobs at a time, so that something asked for in the meantime can jump the queue
  make(names) { for (const n of names) if (RECIPES[n]) for (let v = 0; v < this.count(n); v++) this.jobs.push({ list: [[n, v]] }); this.pump(); }
  ask(m) { this.jobs.unshift(m); this.pump(); }
  pump() { if (!this.w) { if (this.jobs.length) this.byHand(); return; } while (this.jobs.length && this.busy < 2) { const m = this.jobs.shift(); m.base = this.base; m.lean = this.lean; this.busy++; this.w.postMessage(m); } }
  hurry(name) { if (this.rush.has(name)) return; this.rush.add(name); const mine = [], rest = []; for (const j of this.jobs) (j.list && j.list[0][0] === name ? mine : rest).push(j); if (mine.length) this.jobs = mine.concat(rest); }
  // no workers here: the page does it itself, one small piece at a time. Pieces already received are not made again.
  noWorker() { if (!this.w) return; try { this.w.terminate(); } catch (e) {} this.w = null; const have = (n, v) => this.raw.has(n + v) || this.buf.has(n + v); for (const n in RECIPES) for (let v = 0; v < this.count(n); v++) if (!have(n, v) && !this.jobs.some((j) => j.list && j.list[0][0] === n && j.list[0][1] === v)) this.jobs.push({ list: [[n, v]] }); for (const [k, e] of this.engines) if (!e.ready) { e.parts.length = 0; this.jobs.unshift({ engine: k }); } for (const [k, l] of this.lanes) if (!l[0] || !l[1]) this.jobs.unshift({ lane: k }); if (!this.echoed && this.ctx) this.jobs.unshift({ echo: this.ctx.sampleRate }); this.byHand(); }
  byHand() {
    if (this.hand) return; const self = this;
    this.hand = (function* () {
      while (self.jobs.length) {
        const m = self.jobs.shift(); if (m.list) for (const [name, v] of m.list) { if (self.raw.has(name + v) || self.buf.has(name + v)) continue; self.take({ name, v, ...render(name, v, self.base) }); yield; }
        if (m.engine) { let i = 0; for (const l of engineJobs(m.engine, self.base, true)) { self.take({ engine: m.engine, i: i++, ...l }); yield; } self.take({ engine: m.engine, done: true }); } if (m.lane) for (const hi of [0, 1]) { self.take({ lane: m.lane, hi, ...laneJob(m.lane, hi) }); yield; }
        if (m.echo) { self.take({ echo: echoes(m.echo, self.lean) }); yield; }
      }
    })();
    const mine = this.hand, run = () => { if (this.hand !== mine) return; if (mine.next().done) { this.hand = null; if (this.jobs.length) this.byHand(); return; } setTimeout(run, 30); }; setTimeout(run, 0);
  }
  all() { while (this.hand) { const g = this.hand; while (!g.next().done); this.hand = null; if (this.jobs.length) this.byHand(); } } // tests: everything now
  take(m) {
    if (m.fail) return void this.fails.push(m.fail); if (m.echo) { this.echoed = true; return void (this.onEcho && this.onEcho(m.echo)); } if (m.name) return void this.raw.set(m.name + m.v, m);
    if (m.engine) { let e = this.engines.get(m.engine); if (!e) this.engines.set(m.engine, (e = { parts: [], ready: false })); if (m.done) e.ready = true; else e.parts.push(m); }
    if (m.lane) { let l = this.lanes.get(m.lane); if (!l) this.lanes.set(m.lane, (l = [])); l[m.hi] = m; }
  }
  toBuffer(m) { if (m.b) return m.b; const b = this.ctx.createBuffer(m.ch.length, m.ch[0].length, m.sr); m.ch.forEach((a, i) => { const d = b.getChannelData(i); if (m.k) { const k = m.k[i]; for (let j = 0; j < a.length; j++) d[j] = a[j] * k; } else d.set(a); }); m.ch = null; return (m.b = b); }
  // Real recordings (public/assets/audio/real.json, all CC0): footsteps, cloth, steel parts, three shots, birds, wind. They replace the calculated sound
  // of the same name, or are laid over it (BLEND: share of the recording). Without them everything still has a sound.
  async real(url) {
    try {
      const j = await (await fetch(url)).json(); for (const part of [j.short, j.loops]) {
        const t = atob(part.mp3), u = new Uint8Array(t.length); for (let i = 0; i < t.length; i++) u[i] = t.charCodeAt(i); const b = await new Promise((ok, no) => { const p = this.ctx.decodeAudioData(u.buffer, ok, no); if (p && p.catch) p.catch(no); }), d = b.getChannelData(0), sr = b.sampleRate;
        for (const n in part.at) { const list = []; for (const [at, len] of part.at[n]) { // decoders add a few milliseconds of silence: look for the true start
          let i = Math.max(0, Math.round((at - 0.03) * sr)), top = 0; const z = Math.min(d.length, Math.round((at + len + 0.06) * sr)), loop = part === j.loops; for (let k = i; k < z; k++) top = Math.max(top, Math.abs(d[k])); if (!loop) { while (i < z && Math.abs(d[i]) < top * 0.02) i++; i = Math.max(0, i - 24); } else i = Math.round((at + 0.04) * sr); let a = d.slice(i, Math.min(z, i + Math.round((loop ? len - 0.05 : len) * sr))); if (loop) a = level(loopify(a, sr, 1.2), 0.1); else { const f = Math.min(a.length, 400); for (let k = 0; k < f; k++) a[a.length - 1 - k] *= k / f; for (let k = 0; k < a.length; k++) a[k] /= top || 1; } list.push({ sr, ch: [a] }); }
          this.extra.set(n, list); }
      }
    } catch (e) { this.noReal = String(e).slice(0, 120); }
  }
  // calculated and recorded shot in one, several different ones
  blend(name, share) { const list = this.extra.get(name), out = []; for (let v = 0; v < this.count(name); v++) { const m = this.raw.get(name + v), r = list[v % list.length]; if (!m) return false; const a = r.ch[0], n = Math.round(Math.max(a.length, (m.ch[0].length * r.sr) / m.sr)), o = new Float32Array(n), q = m.sr / r.sr, k = m.k ? m.k[0] : 1, s = m.ch[0], rate = 0.96 + 0.08 * ((v * 0.37) % 1); let top = 0; for (let i = 0; i < n; i++) { const p = i * q, j = p | 0, t = p - j, w = i * rate, x = w | 0, y = w - x; const c = j + 1 < s.length ? (s[j] + (s[j + 1] - s[j]) * t) * k : 0, d = x + 1 < a.length ? a[x] + (a[x + 1] - a[x]) * y : 0; o[i] = c * (1 - share) + d * share; top = Math.max(top, Math.abs(o[i])); } for (let i = 0; i < n; i++) o[i] /= top || 1; out.push({ sr: r.sr, ch: [o] }); } this.extra.set(name, out); return true; }
  // a sound by name; without a number: any variant except the last one
  get(name, v) {
    const x = this.extra.get(name); if (x && this.ctx) { const sh = BLEND[name]; if (sh && !x.mixed) { if (!this.buf.has(name + 0) && this.blend(name, sh)) this.extra.get(name).mixed = true; else if (this.buf.has(name + 0)) this.extra.delete(name); } const l = this.extra.get(name); if (l && (!sh || l.mixed)) { const n = l.length; if (v === undefined) { v = (Math.random() * n) | 0; if (n > 1 && v === this.lastV.get(name)) v = (v + 1) % n; this.lastV.set(name, v); } return this.toBuffer(l[v % n]); } }
    const n = RECIPES[name] ? this.count(name) : 0; if (!n || !this.ctx) return null;
    if (v === undefined) { v = (Math.random() * n) | 0; if (n > 1 && v === this.lastV.get(name)) v = (v + 1) % n; this.lastV.set(name, v); } else v %= n;
    const k = name + v; let b = this.buf.get(k); if (b) return b; const m = this.raw.get(k); if (!m) { this.hurry(name); if (n > 1) for (let i = 0; i < n; i++) if (this.buf.has(name + i)) return this.buf.get(name + i); return null; } if (m.ch[0].length > 5e4) { if (this.heavy) return null; this.heavy = true; } b = this.toBuffer(m); /* one long sound per frame is unpacked */ this.raw.delete(k); this.buf.set(k, b); return b;
  }
  // the loops of an engine, or null while they are being made. Two engines are kept
  engine(kind) {
    const e = this.engines.get(kind); if (!e) { this.engines.set(kind, { parts: [], ready: false }); this.ask({ engine: kind }); for (const [k, o] of this.engines) if (k !== kind && this.engines.size > 3 && o.ready && !o.used) { this.engines.delete(k); break; } return null; }
    if (!e.ready) return null; for (const p of e.parts) if (!p.b) { this.toBuffer(p); return this.w || this.hand ? null : this.engine(kind); } return e; // one loop per frame, so that no frame is late
  }
  lane(kind) { const l = this.lanes.get(kind); if (!l) { this.lanes.set(kind, []); this.ask({ lane: kind }); return null; } if (!l[0] || !l[1]) return null; this.toBuffer(l[0]); this.toBuffer(l[1]); return l; }
}
