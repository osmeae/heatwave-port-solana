// The radio: three stations, each with a small band that plays the songs of audio/composer.js on the instruments of audio/instruments.js.
// Notes are handed to the audio clock a fifth of a second ahead. Stations go on while you do not listen.
import { clamp } from './dsp.js';
import { compose } from './composer.js';
import { RECIPES } from './recipes.js';
import { HWX } from '../core/hooks.js';

export const STATIONS = [{ name: 'SOLAR 102.4', genre: 'Synthwave', style: 'synth', loud: 0.52 }, { name: 'TIDE 103.7', genre: 'Chillwave', style: 'chill', loud: 0.62 }, { name: 'GROOVE 105.9', genre: 'Disco Funk', style: 'funk', loud: 0.55 }];
const rnd = Math.random;

// one station while it can be heard: its own mixing desk and the place in the song
class Deck {
  constructor(radio, st) {
    const A = radio.a, c = A.ctx, g = (v, to) => { const n = c.createGain(); n.gain.value = v; if (to) n.connect(to); this.nodes.push(n); return n; }, q = (type, f, to, Q = -3) => { const n = c.createBiquadFilter(); n.type = type; n.frequency.value = f; n.Q.value = Q; n.connect(to); this.nodes.push(n); return n; }; this.nodes = []; this.radio = radio; this.c = c; this.bank = A.bank; this.st = st;
    // like a record: a light compressor holds the band together, then the volume of the station
    this.out = g(0, radio.pan); this.out.gain.setTargetAtTime(st.loud, c.currentTime, 0.12); const glue = c.createDynamicsCompressor(); glue.threshold.value = -20; glue.knee.value = 14; glue.ratio.value = 2.4; glue.attack.value = 0.014; glue.release.value = 0.2; glue.connect(this.out); this.nodes.push(glue); const bus = g(0.5, glue);
    const wet = g(0.9, bus), verb = c.createConvolver(); if (radio.hall) { verb.normalize = false; verb.buffer = radio.hall; } verb.connect(wet); this.nodes.push(verb); const send = g(1, verb), chill = st.style === 'chill';
    const beat = 0.35, dl = c.createDelay(1), dr = c.createDelay(1), fb = g(0.36, dl); dl.delayTime.value = beat; dr.delayTime.value = beat; this.dl = dl; this.dr = dr; const pl = c.createStereoPanner(), pr = c.createStereoPanner(); pl.pan.value = -0.7; pr.pan.value = 0.7; const lp = q('lowpass', 3200, pl); dl.connect(lp); dl.connect(dr); dr.connect(pr); dr.connect(fb); const eo = g(0.5, bus); pl.connect(eo); pr.connect(eo); pl.connect(send); this.nodes.push(dl, dr, pl, pr); const echo = g(1, dl);
    const chan = (v, rev, dly, pump) => { const n = g(v, pump ? this.pump : bus); if (rev) { const s = g(rev, send); n.connect(s); } if (dly) { const s = g(dly, echo); n.connect(s); } return n; }; this.pump = g(1, bus);
    this.drums = chan(1, 0.05, 0, 0); this.bass = chan(1, 0, 0, 0); this.chords = chan(1, chill ? 0.3 : 0.26, 0, 1); this.color = chan(1, 0.2, 0.24, 1); this.lead = chan(1, 0.26, 0.3, 0); this.warm = chill ? q('lowpass', 5600, this.chords) : this.chords;
    if (chill) { const b = this.bank.get('m_vinyl', 0); if (b) { const s = c.createBufferSource(); s.buffer = b; s.loop = true; s.connect(g(0.1, bus)); s.start(); this.vinyl = s; } }
  }
  load(song, bar) { this.song = song; this.bar = bar; this.step = 0; this.t = this.c.currentTime + 0.06; const beat = 60 / song.bpm; this.dl.delayTime.value = beat * 0.75; this.dr.delayTime.value = beat * 0.75; this.sec = null; }
  end() { this.out.gain.setTargetAtTime(0, this.c.currentTime, 0.03); const n = this.nodes, v = this.vinyl; setTimeout(() => { if (v) try { v.stop(); } catch (e) {} for (const x of n) x.disconnect(); }, 900); }

  hit(name, t, v, { to = this.drums, m = 0, len = 0, pan = 0, rate = 1, rel = 0.07 } = {}) {
    const N = RECIPES[name] && RECIPES[name].notes; let i; if (N) { i = clamp(Math.round((m - N[0]) / (N[1] - N[0])), 0, N.length - 1); rate = Math.pow(2, (m - N[i]) / 12); } const b = this.bank.get(name, i); if (!b || v < 0.004) return; const c = this.c, s = c.createBufferSource(), g = c.createGain(), nodes = [s, g]; s.buffer = b; s.playbackRate.value = rate; g.gain.value = v; s.connect(g); let n = g; if (pan) { const p = c.createStereoPanner(); p.pan.value = pan; g.connect(p); n = p; nodes.push(p); } n.connect(to); t = Math.max(t, c.currentTime); s.start(t);
    if (len) { g.gain.setValueAtTime(v, t + len); g.gain.setTargetAtTime(0, t + len, rel); s.stop(t + len + rel * 7); } s.onended = () => { for (const x of nodes) x.disconnect(); };
  }
  duck(t, d) { const p = this.pump.gain; p.setTargetAtTime(d, t, 0.008); p.setTargetAtTime(1, t + 0.07, 0.085); }

  play(ahead) {
    const c = this.c; if (this.t < c.currentTime - 0.12) { const miss = Math.floor((c.currentTime - this.t) / (60 / this.song.bpm / 4)); this.t = c.currentTime + 0.04; this.step += miss; while (this.step > 15) { this.step -= 16; this.bar++; } }
    while (this.t < c.currentTime + ahead) {
      const S = this.song; if (this.bar >= S.bars) { this.load(this.radio.next(this.st), 0); continue; } const spb = 60 / S.bpm / 4, s = this.step; if (!this.sec || this.bar >= this.sec.at + this.sec.bars || this.bar < this.sec.at) this.sec = S.secs.find((x) => this.bar >= x.at && this.bar < x.at + x.bars); const late = s % 2 ? (S.swing - 0.5) * 2 * spb : 0; this[S.style](S, this.sec, this.bar - this.sec.at, s, this.t + late, spb); this.t += spb; if (++this.step > 15) { this.step = 0; this.bar++; }
    }
  }
  h(t) { return t + (rnd() - 0.5) * 0.006; } // nobody plays exactly on the grid
  v(x) { return x * (0.92 + rnd() * 0.16); }
  bassline(S, sec, b, s, t, spb, name, vol, pop) { const l = sec.k === 'chorus' ? S.bassC : S.bassV, x = sec.prog[b % 4]; for (let i = 0; i < l.length; i += 2) if (l[i] === s) { let n = l[i + 1]; if (n === 3 && x.n[1] === 4) n = 4; const next = i + 2 < l.length ? l[i + 2] : 16, root = S.key - 12 + x.r - (S.key - 12 + x.r > 45 ? 12 : 0); this.hit(pop && n >= 10 ? pop : name, this.h(t), this.v(vol * (s % 4 === 0 ? 1 : 0.86)), { to: this.bass, m: root + n, len: Math.max(0.05, (next - s) * spb * (pop ? 0.72 : 0.88)), rel: 0.025 }); } }
  tune(S, sec, b, s, t, spb, vol, only) { const at = (b % 8) * 16 + s; for (const n of sec.tune) if (n.s === at && (!only || (b % 4 >= 2 && sec.k !== 'break') || (sec.k === 'break' && b % 4 < 3))) { this.hit(S.lead, this.h(t), this.v(vol * n.v), { to: this.lead, m: n.m, len: n.len * spb * 0.92, rel: 0.09 }); if (sec.last) this.hit(S.lead, t, vol * 0.3, { to: this.lead, m: n.m + 12 > 90 ? n.m : n.m + 12, len: n.len * spb * 0.9 }); } }
  fill(sec, b) { return b === sec.bars - 1 && sec.play[0] > 0; }

  synth(S, sec, b, s, t, spb) {
    const P = sec.play, x = sec.prog[b % 4], notes = sec.prog.v[b % 4], big = sec.k === 'chorus', fill = this.fill(sec, b) && s >= 8; if (b === 0 && s === 0 && P[0]) { this.hit('m_crash', t, big ? 0.3 : 0.17, { pan: 0.2 }); } if ((sec.k === 'lift' || sec.k === 'break') && b === sec.bars - 1 && s === 0) this.hit('m_rise', t + 16 * spb - 2.2, 0.16, { to: this.lead });
    const kick = P[0] && (S.four || big ? s % 4 === 0 : s === 0 || s === 8 || s === 10) && !(fill && s > 11); if (kick) { this.hit('m_kick', t, 0.85); this.duck(t, 0.42); } if (P[0] > 1 && (s === 4 || s === 12) && !(fill && s > 11)) { this.hit('m_snare', t, 0.62); if (big) this.hit('m_clap', t, 0.22); } if (P[0] === 1 && sec.k === 'lift' && b > 1 && s % (b === 3 ? 2 : 4) === 0) this.hit('m_snare_dry', t, 0.12 + 0.02 * s);
    if (P[0] && s % 2 === 0) this.hit('m_hat', this.h(t), this.v(s % 4 === 2 ? 0.2 : 0.1), { pan: 0.18 }); else if (P[0] > 1) this.hit('m_hat', this.h(t), this.v(0.05), { pan: 0.18 }); if (big && s % 4 === 2) this.hit('m_hat_open', t, 0.1, { pan: 0.18, len: 0.12 }); if (fill && P[0] > 1 && [8, 10, 11, 12, 14, 15].includes(s)) this.hit('m_tom', t, this.v(0.5), { pan: s < 11 ? 0.4 : s < 14 ? 0 : -0.4, rate: s < 11 ? 1.15 : 1 });
    if (P[1]) this.bassline(S, sec, b, s, t, spb, 'm_bass_saw', 0.5); if (P[2] && s === 0) for (const m of notes) this.hit('m_pad', t, sec.k === 'break' ? 0.17 : 0.125, { to: this.chords, m, len: 15.4 * spb, rel: 0.22 }); if (big && sec.last && s === 0) for (const m of notes.slice(-2)) this.hit('m_strings', t, 0.07, { to: this.chords, m: m + 12, len: 15 * spb, rel: 0.2 });
    if (P[3]) { const up = notes.concat(notes.map((m) => m + 12)), n = up.length, i = b * 16 + s, k = [i % n, n - 1 - (i % n), Math.abs(((i + n - 1) % (2 * n - 2)) - (n - 1)), (i * 3) % n][S.arp]; this.hit('m_arp', this.h(t), this.v((i % S.arpAcc === 0 ? 0.15 : 0.085) * (big ? 0.85 : 1)), { to: this.color, m: up[k] + 12, len: spb * 0.8, rel: 0.05, pan: s % 2 ? 0.35 : -0.35 }); } if (P[4]) this.tune(S, sec, b, s, t, spb, big ? 0.27 : 0.16, P[4] === 1);
  }
  chill(S, sec, b, s, t, spb) {
    const P = sec.play, notes = sec.prog.v[b % 4], big = sec.k === 'chorus', fill = this.fill(sec, b) && s >= 12, d = P[0] || (sec.k === 'intro' && b > 1 ? 1 : 0);
    if (d && (s === 0 || s === 10 || (s === 7 && b % 2)) && !(b % 4 === 3 && s === 10)) { this.hit('m_kick_soft', this.h(t), s === 7 ? 0.42 : 0.72); this.duck(t, 0.7); } if (d > 1 && (s === 4 || s === 12)) { this.hit('m_rim', this.h(t), 0.3, { pan: -0.1 }); this.hit('m_clap', this.h(t + 0.006), big ? 0.34 : 0.24); } if (d && s % 2 === 0) this.hit('m_hat', this.h(t), this.v(s % 4 === 2 ? 0.2 : 0.11), { pan: 0.25 }); if (d > 1) this.hit('m_shaker', this.h(t), this.v(s % 4 === 0 ? 0.19 : 0.1), { pan: -0.3 }); if (d > 1 && b % 4 === 3 && s === 14) this.hit('m_hat_open', t, 0.08, { pan: 0.25, len: 0.18 }); if (fill && d > 1 && s % 2) this.hit('m_conga', this.h(t), this.v(0.2), { pan: 0.4 }); if (big && (s === 3 || s === 6 || s === 11) && b % 2) this.hit('m_conga', this.h(t), this.v(0.14), { pan: 0.4 });
    if (P[1]) this.bassline(S, sec, b, s, t, spb, 'm_bass_sub', 0.5); const hits = [[0, 7, 1, 10, 4, 0.62], [0, 5, 1, 6, 3, 0.55, 11, 4, 0.66], [2, 5, 0.8, 8, 7, 0.9]][S.comp]; if (P[2]) for (let i = 0; i < hits.length; i += 3) if (hits[i] === s) notes.forEach((m, j) => this.hit('m_keys', this.h(t + j * 0.011), this.v(0.17 * hits[i + 2]), { to: this.warm, m, len: hits[i + 1] * spb, rel: 0.16, pan: (j - 1.5) * 0.14 }));
    if ((big || sec.k === 'break' || sec.k === 'intro') && s === 0) for (const m of notes.slice(0, 3)) this.hit('m_pad', t, 0.06, { to: this.chords, m, len: 15.6 * spb, rel: 0.4 }); if (P[3] && !big && b % 2 && s % 4 === 2) this.hit('m_nylon', this.h(t), this.v(0.13), { to: this.color, m: notes[(s >> 2) % notes.length] + 12, len: 3 * spb, rel: 0.2, pan: 0.45 }); if (P[4]) this.tune(S, sec, b, s, t, spb, big ? 0.3 : 0.2, P[4] === 1);
  }
  funk(S, sec, b, s, t, spb) {
    const P = sec.play, notes = sec.prog.v[b % 4], big = sec.k === 'chorus', fill = this.fill(sec, b) && s >= 12, d = P[0] || (sec.k === 'break' && b > 3 ? 1 : 0); if (b === 0 && s === 0 && P[0] > 1) this.hit('m_crash', t, 0.2, { pan: -0.25 }); if (sec.k === 'break' && b === 7 && s === 0) this.hit('m_rise', t + 16 * spb - 2.2, 0.13, { to: this.lead });
    if (d && s % 4 === 0) { this.hit('m_kick_club', t, 0.82); this.duck(t, 0.6); } if (d > 1 && (s === 4 || s === 12)) { this.hit('m_snare_dry', this.h(t), 0.44); this.hit('m_clap', t, 0.24); } if (d > 1 && (s === 7 || s === 9 || (s === 15 && b % 2)) && !fill) this.hit('m_snare_dry', this.h(t), this.v(0.07)); if (d) { if (s % 4 === 2) this.hit('m_hat_open', t, this.v(big ? 0.17 : 0.1), { pan: 0.2, len: 0.1, rel: 0.02 }); else this.hit('m_hat', this.h(t), this.v(s % 2 ? 0.07 : 0.12), { pan: 0.2 }); } if (fill && d > 1) this.hit('m_snare_dry', t, this.v(0.2 + (s - 12) * 0.07));
    if (d > 1 || sec.k === 'intro' || sec.k === 'break') { const g = { 2: 1, 3: 1, 6: 2, 7: 1, 10: 0, 11: 0, 14: 1, 15: 1 }[s]; if (g !== undefined) { const N = ['m_conga', this.h(t), this.v(g === 2 ? 0.2 : 0.15)]; const bk = this.bank.get(N[0], g); if (bk) this.hit(N[0], N[1], N[2], { pan: g ? 0.42 : -0.35, rate: [0.76, 1, 1.26][g] }); } } if (big && s % 4 === 2) this.hit('m_tamb', this.h(t), 0.13, { pan: -0.3 }); if (big && S.bell && s % 4 === 0) this.hit('m_cowbell', t, 0.07, { pan: 0.5 });
    if (P[1] || (sec.k === 'break' && b > 1)) this.bassline(S, sec, b, s, t, spb, 'm_bass_fing', 0.62, 'm_bass_pop'); const gt = ['x.xXx.xXx.xXX.xX', 'X.xx.xXx..xXx.X.', '..Xx.X..x.Xx.Xx.'][S.comp][s]; if (P[3] && gt !== '.') notes.slice(-3).forEach((m, j) => this.hit(gt === 'X' ? 'm_guitar' : 'm_scratch', t + j * 0.0055, this.v(gt === 'X' ? 0.1 : 0.06), { to: this.color, m: m + (m < 60 ? 12 : 0), len: spb * (gt === 'X' ? 0.9 : 0.4), rel: 0.02, pan: -0.5 }));
    if (P[2] && (s === 0 || s === 6 || (s === 11 && b % 2))) notes.forEach((m, j) => this.hit('m_keys', this.h(t), this.v(s ? 0.075 : 0.1), { to: this.chords, m, len: (s === 0 ? 5 : 2) * spb, rel: 0.05, pan: 0.3 })); if (big && s === 0) notes.slice(-3).forEach((m) => this.hit('m_strings', t, 0.062, { to: this.chords, m: m + 12, len: 15 * spb, rel: 0.12 })); if (big && b % 4 === 3 && [8, 11, 14].includes(s)) notes.forEach((m) => this.hit('m_brass', t, 0.075, { to: this.color, m: m + 12, len: spb * 1.6, rel: 0.04 })); if (P[4]) this.tune(S, sec, b, s, t, spb, (S.lead === 'm_brass' ? 0.24 : 0.17) * (big ? 1 : 0.75), P[4] === 1);
  }
}

export class Radio {
  constructor(a) { this.a = a; this.deck = null; this.on = STATIONS.map(() => null); this.seed = (Math.random() * 1e6) | 0; this.pan = a.ctx.createStereoPanner(); this.pan.connect(a.music); this.hall = null; this.lv = -1; this.club = false; }
  next(st) { const i = STATIONS.indexOf(st), S = compose(st.style, (this.seed += 7919)); const cs = S.secs.filter((x) => x.k === 'chorus'); cs[cs.length - 1].last = true; if (this.on[i]) { this.on[i].song = S; } return S; }
  turned() { const M = this.a.mix; if (M && this.a.inCar) M.shot('m_tune', { bus: 'music', g: 0.12, prio: 3 }); }
  // one drum or note for somebody else's party (features/life.js): goes to `to`
  hit(name, t, v, to, m, len) { const D = (this.guest ||= Object.assign(Object.create(Deck.prototype), { c: this.a.ctx, bank: this.a.bank })); D.hit(name, t, v, { to, m, len }); }
  update(dt) {
    const A = this.a, c = A.ctx, now = c.currentTime, M = A.mix, club = !A.inCar && now - (A.hwOn ?? -9) < 0.5, st = STATIONS[A.station], hear = (A.inCar || club) && st; // hwOn: a club or a jukebox keeps the music on (features/interiors2.js)
    const talk = now < (A.hwDuck2 || 0) ? 0.55 : 1, lv = A.inCar && st ? talk : club ? -2 : 0; if (lv !== this.lv) { this.lv = lv; if (lv > -2) M.set(A.musicDuck.gain, lv, lv ? 0.12 : 0.15); }
    if (!hear) { if (this.deck && (this.rest = (this.rest || 0) + dt) > 1.2) { this.keep(); this.deck.end(); this.deck = null; } return; } this.rest = 0;
    if (!this.deck || this.deck.st !== st) { if (this.deck) { this.keep(); this.deck.end(); } if (!A.bank.get('m_kick', 0) || !A.bank.get('m_keys', 0)) { this.deck = null; return; } const i = STATIONS.indexOf(st), D = (this.deck = new Deck(this, st)); let o = this.on[i]; if (!o) { const song = this.next(st), at = song.secs.filter((x) => x.k === 'verse' || x.k === 'chorus' || x.k === 'build'); o = this.on[i] = { song, bar: at[(Math.random() * Math.min(3, at.length)) | 0].at, t: now }; } const go = Math.floor(((now - o.t) * o.song.bpm) / 240); D.load(o.song, o.bar + go < o.song.bars ? o.bar + go : 0); }
    // music from a club door comes from there
    if (club && (this.pt = (this.pt || 0) - dt) < 0) { this.pt = 0.15; const X = HWX.interiors; let best = null, bd = 45; if (X && !X.zone && X.sites) for (const s of X.sites) { if (s.music == null && !(s.d && s.d.music != null)) continue; const d = Math.hypot(s.x - M.lx, s.z - M.lz); if (d < bd) { bd = d; best = s; } } const p = best ? M.place(best.x, 2, best.z, 8, 60, (this.pp ||= {})) : null; M.set(this.pan.pan, p ? clamp(p.pan, -0.9, 0.9) : 0, 0.15); this.off = !!p; } else if (this.off && A.inCar) { this.off = false; M.set(this.pan.pan, 0, 0.1); }
    this.deck.play(0.22);
  }
  keep() { const D = this.deck, i = STATIONS.indexOf(D.st); this.on[i] = { song: D.song, bar: D.bar, t: this.a.ctx.currentTime }; }
}
