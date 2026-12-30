// Cars around the listener: the nearest few get a voice (engine, tyres, pitch change while passing), police cars a siren.
import { clamp, db } from './dsp.js';
import { ENGINES } from './engines.js';
import { kindOf, hornOf } from './carvoice.js';

const ss = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }, soft = (v, to, k, dt) => v + (to - v) * (1 - Math.exp(-k * dt)), TOP = [6, 11, 17, 24, 33, 48, 90];
const velOf = (v, o) => { const l = v.kinematic ? v.kinVel : v.body && v.body.linvel(); o.x = l ? l.x : 0; o.y = l && !v.kinematic ? l.y : 0; o.z = l ? l.z : 0; return o; };

class Passing {
  constructor(mx) { this.mx = mx; this.v = null; this.n = null; this.p = {}; this.w = {}; this.g = 0; }
  start(v) {
    const mx = this.mx, c = mx.ctx, K = kindOf(v), lane = K.e === 'motor' ? null : mx.bank.lane(K.e), tyre = mx.bank.get('wash', 0); if ((!lane && K.e !== 'motor') || !tyre) return false;
    const g = (to) => { const n = c.createGain(); n.gain.value = 0; n.connect(to); return n; }, src = (b, to) => { const s = c.createBufferSource(); s.buffer = b; s.loop = true; s.connect(to); s.start(c.currentTime, Math.random() * b.duration); return s; }; this.v = v; this.K = K; this.lane = lane; this.y = 0.1; this.gas = 0.2; this.sp = 0; this.first = true;
    const pan = mx.panner(mx.place(v.group.position.x, v.group.position.y, v.group.position.z, 5, 130, this.p)); pan.connect(mx.bus.world.in); const out = g(pan), lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = -3; lp.connect(out); const e = c.createGain(); e.gain.value = 0.22; out.connect(e); e.connect(mx.verbIn);
    const g3 = g(lp), n = (this.n = { pan, out, lp, e, g3, s3: src(tyre, g3) }); if (lane) { n.g1 = g(lp); n.g2 = g(lp); n.s1 = src(lane[0].b, n.g1); n.s2 = src(lane[1].b, n.g2); } mx.made++; return true;
  }
  stop() { if (this.sq) { this.sq.end(); this.sq = null; } this.sl = 0; const n = this.n; if (!n) return; this.n = null; this.v = null; this.mx.set(n.out.gain, 0, 0.05); const t = this.mx.ctx.currentTime + 0.3; for (const s of [n.s1, n.s2, n.s3]) if (s) s.stop(t); n.s3.onended = () => { for (const k in n) if (n[k]) n[k].disconnect(); }; }
  update(dt) {
    const v = this.v, mx = this.mx, n = this.n, q = v.group.position, p = mx.place(q.x, q.y + 0.6, q.z, 5, 130, this.p), w = velOf(v, this.w), sp = Math.hypot(w.x, w.z), K = this.K, k = this.first ? 0.02 : 0.07; this.first = false;
    if (v.dead || v.stowed) { mx.put(n.out.gain, 0, 0.1); return; } const dop = mx.doppler(p, w.x, w.y, w.z), acc = clamp((sp - this.sp) / Math.max(dt, 0.01), -8, 8); this.sp = soft(this.sp, sp, 8, dt);
    if (!v.kinematic && v.rpm && v.dyn) { this.y = soft(this.y, clamp((v.rpm - 850) / (v.T.fast ? 6550 : 5150), 0, 1), 9, dt); this.gas = soft(this.gas, v.dyn.gas, 9, dt); }
    else { let g = 0; while (sp > TOP[g]) g++; const lo = g ? TOP[g - 1] * 0.55 : 0; this.y = soft(this.y, sp < 0.4 ? 0 : 0.12 + 0.24 * clamp((sp - lo) / (TOP[g] - lo), 0, 1) + clamp(acc, 0, 3) * 0.05 + (v.revT > 0 ? 0.55 : 0), v.revT > 0 ? 9 : 4, dt); this.gas = soft(this.gas, clamp(0.16 + acc * 0.28 + sp * 0.006, 0.03, 1), 5, dt); }
    // police and racers slide too; heavy cars let the air out of their brakes when they stop
    const S = v.kinematic ? null : v.dyn; let sl = v.kinematic && v.peel > 0 ? 6 : 0; if (S && S.slide) for (let i = 0; i < 4; i++) if (S.touch[i] && S.rho[i] > 0.9 && S.surf[i] !== 'grass' && S.surf[i] !== 'sand') sl = Math.max(sl, S.slide[i]); this.sl = soft(this.sl || 0, sl, sl > (this.sl || 0) ? 12 : 7, dt);
    if (this.sl > 1.2 || this.sq) { const L = (this.sq ||= mx.loop('squeal', { filter: true, place: true, send: 0.3 })); L.set(ss(1.5, 7, this.sl) * 0.5 * p.g * (this.wall ? 0.4 : 1), (0.84 + 0.012 * Math.min(12, this.sl)) * dop, p.lp, 0.05); L.at(p, 0.05); if (!L.on && this.sl < 0.3) { L.end(); this.sq = null; } }
    if (K.heavy) { if (sp > 3) this.roll = true; else if (sp < 0.4 && this.roll) { this.roll = false; mx.shot('airbrake', { pos: q, g: 0.4, ref: 7, far: 110, send: 0.15 }); } }
    if (n.s1) {
      const E = ENGINES[K.e], rpm = (E.idle + this.y * (E.red - E.idle)) * (K.pitch || 1), [a, b] = this.lane, x = ss(Math.log(a.rpm * 1.15), Math.log(b.rpm * 0.9), Math.log(rpm)), L = db(-17 + 11 * this.y + 6 * this.gas + (K.loud || 0) * 0.8 + (K.heavy ? 3.5 : 0)), idle = v.driver || v.ai || v.police || sp > 0.5 ? 1 : 0;
      mx.put(n.s1.playbackRate, clamp((rpm / a.rpm) * dop, 0.3, 4), 0.045, 0.003); mx.put(n.s2.playbackRate, clamp((rpm / b.rpm) * dop, 0.3, 4), 0.045, 0.003); mx.put(n.g1.gain, (1 - x) * L * idle, k); mx.put(n.g2.gain, x * L * idle, k);
    }
    mx.put(n.s3.playbackRate, clamp((0.75 + sp * 0.014) * dop, 0.5, 1.8), 0.05); mx.put(n.g3.gain, 1.1 * Math.pow(Math.min(1.5, sp / 26), 1.45) * (K.heavy ? 1.5 : 1), k); mx.put(n.lp.frequency, clamp(p.lp * (this.wall ? 0.12 : 1), 260, 15000), 0.08); mx.put(n.out.gain, p.g * (this.wall ? 0.45 : 1), k); mx.aim(n.pan, p, 0.04);
  }
}

class Siren {
  constructor(mx) { this.mx = mx; this.v = null; this.L = ['siren_wail', 'siren_yelp', 'siren_pierce'].map((n) => mx.loop(n, { filter: true, place: true, send: 0.5 })); this.p = {}; this.w = {}; this.mode = 0; this.t = 0; this.rate = 0.97 + Math.random() * 0.06; }
  update(dt, mine, wall) {
    const v = this.v, mx = this.mx; if (!v) { for (const l of this.L) l.set(0, 1, 0, 0.12); return; } const q = v.group.position, p = mx.place(q.x, q.y + 1.5, q.z, 15, 620, this.p), w = velOf(v, this.w), d = mx.doppler(p, w.x, w.y, w.z) * this.rate;
    // officers change the tone: long wails on the way, quick yelps when they are close or push through traffic
    if ((this.t -= dt) < 0) { this.t = 3 + Math.random() * 5; const near = p.d < 45; this.mode = near ? (Math.random() < 0.72 ? 1 : Math.random() < 0.5 ? 2 : 0) : Math.random() < 0.75 ? 0 : 1; }
    this.L.forEach((l, i) => { l.set(i === this.mode ? p.g * (mine ? 0.3 : 0.62) * (wall ? 0.5 : 1) : 0, d, wall ? 1100 : p.lp, 0.07); l.at(p); });
  }
}

export class Traffic {
  constructor(mx, game) { this.mx = mx; this.g = game; const n = mx.lean ? 3 : 7; this.voices = Array.from({ length: n }, () => new Passing(mx)); this.sirens = Array.from({ length: mx.lean ? 2 : 3 }, () => new Siren(mx)); this.t = 0; this.wt = 0; this.wi = 0; this.wash = 0; this.pick = []; this.cops = []; this.tmp = {}; }
  update(dt, own) {
    const mx = this.mx, list = this.g.vehicles.list; if ((this.t -= dt) <= 0) {
      this.t = 0.22; const P = this.pick, C = this.cops; P.length = C.length = 0; let wash = 0;
      for (const v of list) {
        if (v.stowed) continue; const q = v.group.position, dx = q.x - mx.lx, dy = q.y - mx.ly, dz = q.z - mx.lz, d2 = dx * dx + dy * dy + dz * dz; if (v.siren && d2 < 384400) { v._sd = d2; C.push(v); } if (v.alarmT > 0 && !v.dead) { v.alarmT -= 0.22; if ((v._al = !v._al) && d2 < 32400) mx.shot(hornOf(v), { g: 0.5, pos: q, ref: 8, far: 180, len: 0.2, soft: 0.01, out: 0.03, send: 0.3, v: 0, prio: 1 }); } // somebody hit it with a bat
        if (v === own || v.dead || d2 > 48400) continue;
        const sp = v.kinematic ? v.kinSpeed || 0 : Math.abs(v.speed || 0), on = v.ai || v.driver || v.police || sp > 0.5; if (!on) continue; const K = kindOf(v), l = (0.25 + sp * 0.06) * (K.heavy ? 1.8 : 1) / Math.max(6, Math.sqrt(d2)); if (d2 < 15000) { v._sl = l * (this.voices.some((s) => s.v === v) ? 1.35 : 1); P.push(v); } if (d2 > 900 && sp > 1) wash += sp * (K.heavy ? 2 : 1) / (900 + d2);
      }
      this.far = wash; P.sort((a, b) => b._sl - a._sl); P.length = Math.min(P.length, this.voices.length); for (const s of this.voices) if (s.v && !P.includes(s.v)) s.stop(); for (const v of P) if (!this.voices.some((s) => s.v === v)) { const s = this.voices.find((x) => !x.n); if (s) s.start(v); }
      C.sort((a, b) => a._sd - b._sd); C.length = Math.min(C.length, this.sirens.length); for (const s of this.sirens) if (s.v && !C.includes(s.v)) s.v = null; for (const v of C) if (!this.sirens.some((s) => s.v === v)) { const s = this.sirens.find((x) => !x.v); if (s) { s.v = v; s.t = 0; s.mode = 0; } }
    }
    // walls in between: one look per tenth of a second, in turn
    if ((this.wt -= dt) <= 0 && mx.wall) { this.wt = 0.05; const all = this.voices.length + this.sirens.length, s = (this.wi = (this.wi + 1) % all) < this.voices.length ? this.voices[this.wi] : this.sirens[this.wi - this.voices.length]; if (s.v) s.wall = s.v !== own && mx.wall(s.v.group.position, s.p.d || 0); }
    this.odd = !this.odd; for (let i = this.odd ? 1 : 0; i < this.voices.length; i += 2) if (this.voices[i].n) this.voices[i].update(dt * 2); // every other frame is enough
    for (const s of this.sirens) s.update(dt, s.v === own, s.wall);
  }
  // somebody leans on the horn: once, twice, or long. `how`: seconds of each blow, else it is left to chance
  horn(v, how) {
    const mx = this.mx, q = v.group.position, name = hornOf(v), r = Math.random(), kin = how || (r < 0.45 ? [0.32] : r < 0.75 ? [0.14, 0.3] : [0.75 + Math.random() * 0.5]), rate = 0.97 + ((v._hr ??= Math.random()) * 0.07); let t = 0; for (const len of kin) { mx.shot(name, { bus: 'world', g: 0.75, pos: q, ref: 9, far: 260, send: 0.35, rate, len, wait: t, soft: 0.012, out: 0.04, prio: 1, v: 0 }); t += len + 0.09; }
  }
}
