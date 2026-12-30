// Sounds of a fight in the air that are not engines: the radio with somebody's voice (a hum of syllables behind a hiss, everybody has his own pitch; the words stand on the screen),
// shells that pass, aircraft and houses that go by, the crack of the sound barrier, a gun that is too hot.
import { HWX } from '../core/hooks.js';
import { burst } from './flight-audio.js';

const S = (HWX.airSound = { t: 0, passT: 0, n: 0 }), rnd = Math.random, PITCH = { Dobbs: 205, Pickle: 235, Salt: 228, Pepper: 132, 'Major Krol': 88, Finch: 165, Varga: 196 };
const A = () => { const a = HWX.g && HWX.g.audio; return a && a.ctx && !a.paused && a.sfx && a.white ? a : null; };
S.radio = (name, line = '') => {
  const a = A(); if (!a) return; const x = a.ctx, t0 = x.currentTime + 0.06, n = Math.min(13, Math.max(4, Math.round((line.length || 40) / 6))), len = n * 0.125 + 0.1, base = PITCH[name] || 120 + ((name || '').length * 37) % 110;
  burst(a, { f: 2600, f1: 1900, q: 1.2, len: 0.07, vol: 0.22 }); // the button of the microphone
  const o = x.createOscillator(), f = x.createBiquadFilter(), h = x.createBiquadFilter(), g = x.createGain(), hs = a.noise(a.white, false), hg = x.createGain(); o.type = 'sawtooth'; f.type = 'bandpass'; f.Q.value = 2.4; h.type = 'highpass'; h.frequency.value = 420; g.gain.value = 0; o.connect(f); f.connect(h); h.connect(g); g.connect(a.sfx); hs.connect(hg); hg.gain.value = 0.012; hg.connect(h);
  for (let i = 0; i < n; i++) { const t = t0 + i * 0.125 * (0.85 + rnd() * 0.3); o.frequency.setTargetAtTime(base * (1.12 - 0.2 * (i / n) + rnd() * 0.22), t, 0.02); f.frequency.setTargetAtTime([620, 900, 1250, 1700, 760][(rnd() * 5) | 0], t, 0.018); g.gain.setTargetAtTime(0.2, t, 0.012); g.gain.setTargetAtTime(rnd() < 0.2 ? 0.0 : 0.05, t + 0.07, 0.016); }
  g.gain.setTargetAtTime(0, t0 + len, 0.02); o.start(t0); hs.start(t0); o.stop(t0 + len + 0.2); hs.stop(t0 + len + 0.2); setTimeout(() => A() && burst(a, { f: 2200, q: 1.4, len: 0.05, vol: 0.18 }), len * 1000 + 60);
};
// a shell went past him; off = how near (m)
S.pass = (from, dir, off) => { if (off > 26 || S.passT > 0) return; S.passT = 0.085; const g = HWX.g, k = 1 - off / 30; g.audio.play('whiz', { vol: 0.35 + 0.5 * k }); if (off < 12) g.cam.shake(0.05 * k); };
S.whoosh = (k = 1) => { const a = A(); if (a) burst(a, { kind: 'pink', type: 'bandpass', f: 900, f1: 210, q: 0.6, len: 0.42, att: 0.06, vol: 1.5 * k }); };
S.flyby = (pos, k = 1) => { const a = A(); if (!a) return; burst(a, { pos, kind: 'brown', type: 'lowpass', f: 900, f1: 160, q: 0.4, len: 1.15, att: 0.12, vol: 2.6 * k }); burst(a, { pos, kind: 'pink', f: 2100, f1: 520, q: 1.1, len: 0.8, att: 0.1, vol: 1.1 * k }); };
S.boom = () => { const a = A(); if (!a) return; burst(a, { kind: 'white', f: 900, f1: 200, q: 0.4, len: 0.16, vol: 1.7 }); burst(a, { kind: 'brown', type: 'lowpass', f: 170, f1: 50, q: 0.5, len: 1.1, vol: 2.8 }); };
S.hiss = () => { const a = A(); if (a) burst(a, { kind: 'white', f: 4200, f1: 1500, q: 0.8, len: 0.8, att: 0.03, vol: 0.5 }); };
HWX.tick.push((g, dt) => { if (S.passT > 0) S.passT -= dt; });
