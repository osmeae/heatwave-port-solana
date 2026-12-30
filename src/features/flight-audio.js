// Sound of aircraft, made live like everything else in the game: engine firing + propeller blades, wind, stall horn, tyres, rotor thump.
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
class Voice {
  constructor(g) { this.g = g; this.on = false; this.quiet = 0; }
  get A() { return this.g.audio; }
  node(n) { this.nodes.push(n); return n; }
  gain(v, to) { const n = this.node(this.x.createGain()); n.gain.value = v; if (to) n.connect(to); return n; }
  filt(type, f, q, to) { const n = this.node(this.x.createBiquadFilter()); n.type = type; n.frequency.value = f; n.Q.value = q; if (to) n.connect(to); return n; }
  osc(type, f, to) { const n = this.node(this.x.createOscillator()); n.type = type; n.frequency.value = f; n.connect(to); n.start(); return n; }
  noise(kind, to) { const n = this.node(this.A.noise(this.A[kind], true)); n.connect(to); n.start(); return n; }
  set(p, v, k = 0.08) { p.setTargetAtTime(v, this.x.currentTime, k); }
  start() { const A = this.A; if (!A || !A.ctx || !A.sfx || !A.pink) return false; this.x = A.ctx; this.nodes = []; const pan = (this.pan = this.node(this.x.createStereoPanner())); pan.connect(A.sfx); this.out = this.gain(0, pan); this.build(); this.on = true; return true; }
  stop() { if (!this.on) return; for (const n of this.nodes) { try { if (n.stop) n.stop(); } catch (e) {} try { n.disconnect(); } catch (e) {} } this.nodes = null; this.on = false; }
  // common part: fade out and free the nodes when nothing is to be heard
  gate(want, dt) { if (!want) { this.quiet += dt; if (this.on) { this.set(this.out.gain, 0, 0.15); if (this.quiet > 3) this.stop(); } return false; } this.quiet = 0; return this.on || this.start(); }
  place(pos, mine, ref, max) { if (mine) { this.set(this.pan.pan, 0); return 1; } const s = this.A.spatial(pos, ref, max); if (!s) return 0; this.set(this.pan.pan, s.pan); return Math.min(1, s.gain); }
}

export class PropVoice extends Voice {
  build() {
    const x = this.x, sh = this.node(x.createWaveShaper()), c = new Float32Array(512); for (let i = 0; i < 512; i++) c[i] = Math.tanh((i / 256 - 1) * 2.2); sh.curve = c;
    this.cab = this.filt('lowpass', 6000, 0.3, this.out); this.eg = this.gain(0, this.cab); this.lp = this.filt('lowpass', 600, 0.9, this.eg); sh.connect(this.lp); const mix = this.gain(0.55, sh);
    this.o1 = this.osc('sawtooth', 40, this.gain(0.5, mix)); this.o2 = this.osc('sawtooth', 20, this.gain(0.42, mix)); this.o3 = this.osc('square', 60, (this.g3 = this.gain(0.22, mix)));
    // propeller: noise chopped by the passing blades
    this.pg = this.gain(0, this.cab); const am = this.gain(0.4, this.pg); this.pf = this.filt('bandpass', 420, 0.6, am); this.noise('pink', this.pf); this.lfo = this.osc('sine', 60, this.gain(0.55, am.gain));
    this.wg = this.gain(0, this.out); this.wf = this.filt('bandpass', 700, 0.6, this.wg); this.noise('pink', this.wf); this.rg = this.gain(0, this.out); this.rf = this.filt('lowpass', 140, 0.4, this.rg); this.noise('brown', this.rf);
    this.hg = this.gain(0, this.out); const hf = this.filt('bandpass', 1450, 2.2, this.hg); this.osc('sawtooth', 742, hf); this.osc('sawtooth', 751, hf); this.fg = this.gain(0, this.cab); this.osc('triangle', 236, this.fg);
  }
  // s: { pos, mine, inside, rpm, thr, on, V, buffet, stall, rough, flapMove, dead, sick, paused, max }
  update(s, dt) {
    if (!this.gate(s && !s.dead && (s.rpm > 30 || s.V > 4), dt)) return; const k = this.place(s.pos, s.mine, 16, 520), f = Math.max(6, s.rpm / 30), cough = s.sick ? 0.55 + 0.45 * Math.random() : 1;
    this.set(this.out.gain, s.paused ? 0 : k * (s.mine ? 0.9 : 1), 0.1); this.set(this.cab.frequency, s.inside ? 950 : s.mine ? 5200 : 2600, 0.12);
    this.set(this.o1.frequency, f * (0.985 + 0.03 * (s.sick ? Math.random() : 0.5)), 0.05); this.set(this.o2.frequency, f / 2, 0.05); this.set(this.o3.frequency, f * 1.503, 0.05); this.set(this.lfo.frequency, f * 1.5, 0.05); this.set(this.lp.frequency, 180 + s.thr * 1250 + s.rpm * 0.16, 0.08);
    this.set(this.eg.gain, s.on ? (0.17 + 0.26 * s.thr) * clamp(s.rpm / 700, 0, 1) * cough : 0, 0.07); this.set(this.g3.gain, 0.1 + 0.2 * s.thr); this.set(this.pg.gain, clamp(s.rpm / 2600, 0, 1) ** 2 * (0.12 + 0.26 * s.thr) * (s.inside ? 0.45 : 1)); this.set(this.pf.frequency, 300 + s.rpm * 0.14);
    this.set(this.wg.gain, s.mine ? Math.min(0.6, (s.V / 95) ** 2 * 0.5 + s.buffet * 0.12) * (s.inside ? 0.6 : 1) : 0, 0.15); this.set(this.wf.frequency, 420 + s.V * 11, 0.2); this.set(this.rg.gain, s.mine ? s.rough * 0.75 + s.buffet * 0.5 : 0, 0.06); this.set(this.rf.frequency, 90 + s.V * 3); this.set(this.hg.gain, s.mine && s.stall ? 0.085 : 0, 0.03); this.set(this.fg.gain, s.mine && s.flapMove ? 0.014 : 0, 0.05);
  }
}
// two small jet engines: a whine that climbs with the speed of the fans, and a roar that comes with the thrust
export class JetVoice extends Voice {
  build() {
    this.cab = this.filt('lowpass', 7000, 0.3, this.out); this.rg = this.gain(0, this.cab); this.rf = this.filt('lowpass', 420, 0.5, this.rg); this.noise('brown', this.rf); this.hg2 = this.gain(0, this.cab); this.hf = this.filt('bandpass', 1300, 0.45, this.hg2); this.noise('pink', this.hf);
    this.ug = this.gain(0, this.cab); this.uf = this.filt('bandpass', 2200, 0.9, this.ug); this.u1 = this.osc('sawtooth', 700, this.uf); this.u2 = this.osc('sawtooth', 1050, this.gain(0.45, this.uf)); this.u3 = this.osc('sine', 260, this.gain(0.5, this.ug));
    this.wg = this.gain(0, this.out); this.wf = this.filt('bandpass', 700, 0.6, this.wg); this.noise('pink', this.wf); this.gg = this.gain(0, this.out); this.gf = this.filt('lowpass', 140, 0.4, this.gg); this.noise('brown', this.gf); this.hg = this.gain(0, this.out); const h = this.filt('bandpass', 1450, 2.2, this.hg); this.osc('sawtooth', 742, h); this.osc('sawtooth', 751, h); this.fg = this.gain(0, this.cab); this.osc('triangle', 236, this.fg);
  }
  update(s, dt) {
    if (!this.gate(s && !s.dead && (s.rpm > 30 || s.V > 4), dt)) return; const k = this.place(s.pos, s.mine, 34, 1200), n = clamp(s.rpm / 2700, 0, 1), t = s.on ? s.thr : 0, cough = s.sick ? 0.6 + 0.4 * Math.random() : 1;
    this.set(this.out.gain, s.paused ? 0 : k * (s.mine ? 0.85 : 1), 0.12); this.set(this.cab.frequency, s.inside ? 1100 : s.mine ? 6500 : 3400, 0.12); this.set(this.u1.frequency, 190 + n * 1750, 0.12); this.set(this.u2.frequency, 285 + n * 2640, 0.12); this.set(this.u3.frequency, 95 + n * 610, 0.12); this.set(this.uf.frequency, 700 + n * 2300, 0.12); this.set(this.ug.gain, n * (0.05 - 0.02 * t) * cough, 0.1);
    this.set(this.rg.gain, (0.16 * n + 1.25 * t * t + 0.35 * t) * cough, 0.12); this.set(this.rf.frequency, 170 + 620 * t + s.V * 1.2, 0.15); this.set(this.hg2.gain, (0.05 * n + 0.34 * t) * cough * (s.inside ? 0.5 : 1), 0.12); this.set(this.hf.frequency, 800 + 1500 * t, 0.15);
    this.set(this.wg.gain, s.mine ? Math.min(0.6, (s.V / 150) ** 2 * 0.55 + s.buffet * 0.12) * (s.inside ? 0.7 : 1) : 0, 0.15); this.set(this.wf.frequency, 420 + s.V * 8, 0.2); this.set(this.gg.gain, s.mine ? s.rough * 0.8 + s.buffet * 0.5 : 0, 0.06); this.set(this.gf.frequency, 90 + s.V * 2); this.set(this.hg.gain, s.mine && s.stall ? 0.085 : 0, 0.03); this.set(this.fg.gain, s.mine && s.flapMove ? 0.014 : 0, 0.05);
  }
}
export class RotorVoice extends Voice {
  build() {
    // a sharp pulse per blade opens the noise: a deep "wop" and, when the rotor works hard, a slap on top
    const x = this.x, sh = this.node(x.createWaveShaper()), c = new Float32Array(512); for (let i = 0; i < 512; i++) { const u = i / 511; c[i] = Math.max(0, u * 2 - 1) ** 3; } sh.curve = c; this.lfo = this.osc('sine', 3, sh);
    const t = (this.tg = this.gain(0, this.out)), ta = this.gain(0.06, t); this.tf = this.filt('lowpass', 210, 1.2, ta); this.noise('brown', this.tf); const p1 = this.gain(1.35, ta.gain); sh.connect(p1); const s = (this.sg = this.gain(0, this.out)), sa = this.gain(0.03, s); this.noise('pink', this.filt('bandpass', 760, 0.8, sa)); const p2 = this.gain(1, sa.gain); sh.connect(p2);
    this.ug = this.gain(0, this.out); this.uf = this.filt('lowpass', 900, 0.4, this.ug); this.u1 = this.osc('triangle', 200, this.uf); this.u2 = this.osc('sawtooth', 100, this.gain(0.25, this.uf)); this.hiss = this.gain(0, this.out); this.noise('pink', this.filt('highpass', 2400, 0.3, this.hiss)); this.wg = this.gain(0, this.out); this.wf = this.filt('bandpass', 800, 0.7, this.wg); this.noise('pink', this.wf);
  }
  update(s, dt) {
    if (!this.gate(s && !s.dead && (s.rpm > 0.01 || s.mine), dt)) return; const k = this.place(s.pos, s.mine, 38, 750), r = s.rpm; this.set(this.out.gain, s.paused ? 0 : k * (s.broken ? 0.4 : 1), 0.08); this.set(this.lfo.frequency, 1.5 + r * 12.2, 0.1); const far = s.mine ? (s.inside ? 0.8 : 1) : 1.2;
    this.set(this.tg.gain, r * (1.15 + 0.35 * s.load) * far, 0.08); this.set(this.sg.gain, r * (0.1 + 0.55 * clamp(s.load, 0, 1)) * (s.inside ? 0.4 : 1), 0.12); this.set(this.u1.frequency, 170 + r * 720, 0.15); this.set(this.u2.frequency, 85 + r * 360, 0.15); this.set(this.uf.frequency, s.inside ? 700 : 1500); this.set(this.ug.gain, r * (s.mine ? 0.03 : 0.016), 0.15); this.set(this.hiss.gain, r * (s.inside ? 0.008 : 0.022), 0.15); this.set(this.wg.gain, s.mine ? Math.min(0.5, (s.V / 62) ** 2 * 0.42) : 0, 0.15); this.set(this.wf.frequency, 560 + s.V * 16, 0.2);
  }
}
// short sounds
export function burst(A, o) { const x = A && A.ctx; if (!x || A.paused) return; const s = o.pos ? A.spatial(o.pos, 14, 300) : { gain: 1, pan: 0 }; if (!s) return; const t = x.currentTime, out = A.out(s, 0.1), n = A.noise(A[o.kind || 'white'], false), f = x.createBiquadFilter(), g = x.createGain(); f.type = o.type || 'bandpass'; f.frequency.setValueAtTime(o.f, t); f.frequency.exponentialRampToValueAtTime(o.f1 || o.f, t + o.len); f.Q.value = o.q || 1; n.connect(f); f.connect(g); g.connect(out); A.env(g.gain, t, o.att || 0.004, o.vol * s.gain, o.len); n.start(t); n.stop(t + o.len + 0.1); }
export const chirp = (A, pos, v) => { const k = clamp(v / 45, 0.2, 1); burst(A, { pos, f: 1250 + v * 6, f1: 640, q: 9, len: 0.2, vol: 1.3 * k }); burst(A, { pos, kind: 'brown', type: 'lowpass', f: 190, q: 0.5, len: 0.16, vol: 0.9 * k }); };
export const starter = (A, pos) => { const x = A && A.ctx; if (!x || A.paused) return; for (let i = 0; i < 7; i++) setTimeout(() => burst(A, { pos, f: 420 + i * 22, q: 3, len: 0.09, vol: 0.4 }), i * 105); };
export const flutter = (A, pos) => { burst(A, { pos, kind: 'pink', type: 'lowpass', f: 900, f1: 260, q: 0.4, len: 0.75, att: 0.05, vol: 1.6 }); burst(A, { pos, kind: 'white', f: 1800, f1: 700, q: 0.8, len: 0.22, vol: 0.7 }); };
export const beep = (A, f = 940) => { const x = A && A.ctx; if (!x || A.paused) return; const t = x.currentTime, o = x.createOscillator(), g = x.createGain(); o.type = 'square'; o.frequency.setValueAtTime(f, t); o.frequency.linearRampToValueAtTime(f * 1.32, t + 0.17); o.connect(g); g.connect(A.sfx); A.env(g.gain, t, 0.01, 0.05, 0.2); o.start(t); o.stop(t + 0.3); };
