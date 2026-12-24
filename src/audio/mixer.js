// The mixing desk: groups of sounds with their own volume, one gentle limiter at the end, echo of the place, position in the stereo picture,
// distance, walls in between, and a limit on how much plays at once. Everything that plays goes through shot() or loop().
import { clamp } from './dsp.js';

const BUSES = ['engine', 'world', 'weapon', 'voice', 'ui'];
export const SOUND = 343; // metres per second

export class Mixer {
  constructor(ctx, bank, { lean = false } = {}) {
    this.ctx = ctx; this.bank = bank; this.lean = lean; this.max = lean ? 26 : 60; this.live = 0; this.made = 0; this.loops = new Set(); this.hrtf = false; this.wall = null; this.last = new Map();
    this.lx = this.ly = this.lz = 0; this.vx = this.vy = this.vz = 0; this.r = [1, 0, 0]; this.f = [0, 0, -1]; this.u = [0, 1, 0]; this.inside = 0; this.canyon = 0.5; this.duckT = 0;
    const g = (v, to) => { const n = ctx.createGain(); n.gain.value = v; if (to) n.connect(to); return n; }, q = (type, f, to, Q = -3) => { const n = ctx.createBiquadFilter(); n.type = type; n.frequency.value = f; n.Q.value = Q; if (to) n.connect(to); return n; };
    // end of the chain: rumble that no speaker plays is taken out, a limiter that only wakes up for real bangs, and a soft ceiling as a safety net
    const clip = ctx.createWaveShaper(), cv = new Float32Array(2049); for (let k = 0; k < 2049; k++) { const u = (k / 1024 - 1) * 2, a = Math.abs(u); cv[k] = Math.sign(u) * (a < 0.7 ? a : 0.7 + 0.24 * Math.tanh((a - 0.7) / 0.24)); } clip.curve = cv; clip.connect(ctx.destination);
    const lim = (this.lim = ctx.createDynamicsCompressor()); lim.threshold.value = -9; lim.knee.value = 6; lim.ratio.value = 14; lim.attack.value = 0.003; lim.release.value = 0.18;
    const half = g(0.5, clip); this.post = g(0.62, half); lim.connect(this.post); this.master = g(1, q('highpass', 26, lim)); // `half`: the curve above covers twice the range
    this.water = q('lowpass', 20000, this.master); // the ears are under water
    this.sfx = g(1, this.water); this.amb = g(0.7, this.water); this.music = g(1); this.musicDuck = g(0, this.master); this.musicFilter = q('lowpass', 9000, this.musicDuck, 0); this.music.connect(this.musicFilter);
    this.bus = {}; for (const b of BUSES) { const out = g(1, this.sfx), mute = b === 'ui' || b === 'engine' ? null : q('lowpass', 20000, out); this.bus[b] = { in: mute || out, out, mute }; } // out: ducking; mute: walls or car windows around the listener
    const air = g(1, this.amb); this.bus.air = { out: air, mute: (this.airF = q('lowpass', 20000, air)), in: this.airF };
    // echo: what is sent here comes back from house fronts, or from the walls of a room
    this.verbIn = g(1); this.street = { g: g(0, null), c: null }; this.hall = { g: g(0, null), c: null }; this.verbIn.connect(this.street.g); this.verbIn.connect(this.hall.g); this.wet = g(1, this.sfx);
  }
  echoes(street, hall) { const c = this.ctx; for (const [k, chans] of [[this.street, street], [this.hall, hall]]) { if (!chans || k.c) continue; const b = c.createBuffer(chans.length, chans[0].length, c.sampleRate); chans.forEach((a, i) => b.copyToChannel(a, i)); const v = c.createConvolver(); v.normalize = false; v.buffer = b; k.g.connect(v); v.connect(this.wet); k.c = v; } }

  set(p, v, k = 0.06) { p.setTargetAtTime(v, this.ctx.currentTime, k); }
  put(p, v, k, tol = 0.012) { const w = p._v; if (w !== undefined && Math.abs(v - w) <= Math.abs(w) * tol + 1e-6) return; p._v = v; p.setTargetAtTime(v, this.ctx.currentTime, k); } // the same, but only for real changes
  // ears: called once per frame with the camera
  listen(cam, dt) {
    const p = cam.position, q = cam.quaternion, { x, y, z, w } = q; if (dt > 0) { const k = Math.min(1, dt * 8); let vx = (p.x - this.lx) / dt, vy = (p.y - this.ly) / dt, vz = (p.z - this.lz) / dt; if (vx * vx + vy * vy + vz * vz > 14400) vx = vy = vz = 0; this.vx += (vx - this.vx) * k; this.vy += (vy - this.vy) * k; this.vz += (vz - this.vz) * k; }
    this.lx = p.x; this.ly = p.y; this.lz = p.z; const r = this.r, u = this.u, f = this.f;
    r[0] = 1 - 2 * (y * y + z * z); r[1] = 2 * (x * y + z * w); r[2] = 2 * (x * z - y * w); u[0] = 2 * (x * y - z * w); u[1] = 1 - 2 * (x * x + z * z); u[2] = 2 * (y * z + x * w); f[0] = -2 * (x * z + y * w); f[1] = -2 * (y * z - x * w); f[2] = -(1 - 2 * (x * x + y * y));
  }
  // Where is it? ref: metres at which it has its own loudness; far: metres at which it is gone. Falls by half per doubled distance, like in the open.
  place(x, y, z, ref = 6, far = 160, o = {}) {
    const dx = x - this.lx, dy = y - this.ly, dz = z - this.lz, d = Math.sqrt(dx * dx + dy * dy + dz * dz); o.d = d; if (d >= far) { o.g = 0; return o; }
    const k = 1 / Math.max(d, 0.01), side = (dx * this.r[0] + dy * this.r[1] + dz * this.r[2]) * k, front = (dx * this.f[0] + dy * this.f[1] + dz * this.f[2]) * k, up = (dx * this.u[0] + dy * this.u[1] + dz * this.u[2]) * k, near = Math.min(1, d / 2.5), e = 1 - d / far;
    o.g = (ref / Math.max(ref, d)) * Math.min(1, e * 2.5); o.pan = side * 0.82 * near; o.x = side * near; o.y = up * near; o.z = -front * near - (1 - near); o.back = front < 0 ? -front * near : 0; o.lp = 19000 / (1 + d / 42) * (1 - 0.35 * o.back); o.k = k; o.dx = dx; o.dy = dy; o.dz = dz; return o;
  }
  // pitch change of something moving with (vx, vy, vz)
  doppler(o, vx, vy, vz) { const a = (this.vx * o.dx + this.vy * o.dy + this.vz * o.dz) * o.k, b = (vx * o.dx + vy * o.dy + vz * o.dz) * o.k; return clamp((SOUND + a) / (SOUND + b), 0.72, 1.4); }
  panner(o) {
    const c = this.ctx; if (this.hrtf && o.d > 1.5) { const p = c.createPanner(); p.panningModel = 'HRTF'; p.distanceModel = 'linear'; p.rolloffFactor = 0; this.aim(p, o); return p; }
    const p = c.createStereoPanner(); p.pan.value = clamp(o.pan || 0, -1, 1); return p;
  }
  aim(p, o, k = 0) { if (k && Math.abs((o.pan || 0) - (p._p ?? 9)) < 0.015 && Math.abs((o.back || 0) - (p._b ?? 9)) < 0.05) return; p._p = o.pan || 0; p._b = o.back || 0; // the listener never moves in Web Audio terms: directions are worked out here
    if (p.pan) { if (k) this.set(p.pan, clamp(o.pan, -1, 1), k); else p.pan.value = clamp(o.pan, -1, 1); return; }
    if (p.positionX) { if (k) { this.set(p.positionX, o.x, k); this.set(p.positionY, o.y, k); this.set(p.positionZ, o.z - 0.05, k); } else { p.positionX.value = o.x; p.positionY.value = o.y; p.positionZ.value = o.z - 0.05; } } else p.setPosition(o.x, o.y, o.z - 0.05);
  }

  // One sound. o: { bus, g, rate, pos, ref, far, lp, send, wait, from, len, pan, prio 0-3, travel, soft, gap }
  shot(name, o = {}) {
    const c = this.ctx, prio = o.prio ?? 1; if (this.live >= this.max * (prio > 2 ? 1.25 : prio > 1 ? 1 : prio ? 0.8 : 0.55)) return null;
    const now = c.currentTime; if (o.gap) { if (now - (this.last.get(name) ?? -9) < o.gap) return null; this.last.set(name, now); }
    let g = o.g ?? 1, pl = null, lp = o.lp || 0, at = now + (o.wait || 0), send = o.send ?? 0;
    if (o.pos) { pl = this.place(o.pos.x, o.pos.y, o.pos.z, o.ref, o.far, (this._p ||= {})); if (!pl.g) return null; g *= pl.g; if (pl.d > 14) lp = Math.min(lp || 2e4, pl.lp); if (pl.d > 4 && o.block !== 0 && this.wall && this.wall(o.pos, pl.d)) { g *= 0.4; lp = Math.min(lp || 2e4, 950); send *= 1.5; } if (o.travel && pl.d > 25) at += pl.d / SOUND; }
    if (g < 0.0012) return null; const b = this.bank.get(name, o.v); if (!b) return null;
    if (this.log) this.log.push([+at.toFixed(2), name, +g.toFixed(3), pl ? Math.round(pl.d) : 0]); const s = c.createBufferSource(); s.buffer = b; if (o.rate) s.playbackRate.value = o.rate; const nodes = [s]; let n = s; const link = (m) => { n.connect(m); n = m; nodes.push(m); return m; };
    if (lp && lp < 15000) { const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = Math.max(180, lp); f.Q.value = -3; link(f); }
    const v = c.createGain(); v.gain.value = g; link(v); if (o.soft) { v.gain.setValueAtTime(0, at); v.gain.linearRampToValueAtTime(g, at + o.soft); }
    if (send > 0) { const e = c.createGain(); e.gain.value = send * (pl ? Math.min(2.2, 1 + pl.d / 60) : 1); v.connect(e); e.connect(this.verbIn); nodes.push(e); }
    if (pl) link(this.panner(pl)); else if (o.pan) { const p = c.createStereoPanner(); p.pan.value = o.pan; link(p); } n.connect(o.bus === 'music' ? this.music : this.bus[o.bus || 'world'].in);
    const from = o.from || 0; if (o.len) { s.start(at, from, o.len + 0.05); v.gain.setValueAtTime(g, at + Math.max(0, o.len - (o.out || 0.02))); v.gain.linearRampToValueAtTime(0, at + o.len); } else s.start(at, from);
    this.live++; this.made++; s.onended = () => { this.live--; for (const m of nodes) m.disconnect(); }; return { s, v, at, len: b.duration / (o.rate || 1) };
  }
  loop(name, o) { const l = new Loop(this, name, o); this.loops.add(l); return l; }

  // pushes the other groups down for a moment so that something important is heard, and lets them come back slowly
  duck(buses, amount, hold, back = 0.5) { const t = this.ctx.currentTime; for (const b of buses) { const p = b === 'music' ? (this.duckMusic ||= this.musicGate()) : this.bus[b].out.gain; if (p.hold > t + hold && p.low <= amount) continue; p.hold = t + hold; p.low = amount; if (p.cancelAndHoldAtTime) p.cancelAndHoldAtTime(t); else p.cancelScheduledValues(t); p.setTargetAtTime(amount, t, 0.012); p.setTargetAtTime(1, t + hold, back / 3); } }
  musicGate() { const n = this.ctx.createGain(); this.musicDuck.disconnect(); this.musicDuck.connect(n); n.connect(this.master); return n.gain; }

  // once per frame: silent loops are taken out, echo and walls follow the place
  update(dt) {
    this.bank.heavy = false; for (const l of this.loops) l.tick(dt); if ((this.t = (this.t || 0) - dt) > 0) return; this.t = 0.12; const i = this.inside;
    if (Math.abs(i - (this._i ?? -1)) + Math.abs(this.canyon - (this._c ?? -1)) > 0.02) { this._i = i; this._c = this.canyon; this.set(this.street.g.gain, (1 - i) * (0.14 + 0.5 * this.canyon), 0.3); this.set(this.hall.g.gain, i * 0.75, 0.2); }
  }
  // the listener sits behind something: 0 = open air, 1 = shut away. For sounds from outside only.
  shut(k, f = 700, g = 0.4) { if (Math.abs(k - (this._s ?? -1)) < 0.01 && f === this._sf) return; this._s = k; this._sf = f; const hz = 20000 * Math.pow(f / 20000, k), v = 1 - (1 - g) * k; for (const b of ['world', 'weapon', 'voice', 'air']) this.set(this.bus[b].mute.frequency, hz, 0.1); this.set(this.amb.gain, (this.ambLevel ?? 0.7) * v, 0.15); }
}

// A sound that goes on. It starts by itself when it gets loud enough, and its nodes are thrown away when it has been silent for a while.
export class Loop {
  constructor(mx, name, { bus = 'world', filter = false, place = false, send = 0, sync = false } = {}) { this.mx = mx; this.name = name; this.o = { bus, filter, place, send, sync }; this.on = false; this.quiet = 0; this.g = this.r = this.f = -1; }
  start() {
    const mx = this.mx, c = mx.ctx, b = mx.bank.get(this.name, 0); if (!b) return false; const s = (this.s = c.createBufferSource()); s.buffer = b; s.loop = true; let n = s; this.nodes = [s]; const link = (m) => { n.connect(m); n = m; this.nodes.push(m); return m; };
    if (this.o.filter) { const f = (this.fn = c.createBiquadFilter()); f.type = 'lowpass'; f.Q.value = -3; f.frequency.value = 12000; link(f); } const v = (this.v = c.createGain()); v.gain.value = 0; link(v);
    if (this.o.send) { const e = (this.e = c.createGain()); e.gain.value = this.o.send; v.connect(e); e.connect(mx.verbIn); this.nodes.push(e); }
    if (this.o.place) this.p = link(mx.panner(this.o.place === true ? { pan: 0, d: 0 } : this.o.place)); n.connect(mx.bus[this.o.bus].in); s.start(c.currentTime, Math.random() * b.duration); this.on = true; this.g = this.r = this.f = -1; mx.made++; return true;
  }
  // g: loudness, rate: speed, f: Hz of the lowpass, k: seconds of smoothing. Only real changes are sent to the audio engine.
  set(g, rate = 1, f = 0, k = 0.06) {
    if (g < 4e-4) { if (this.on && this.g !== 0) { this.g = 0; this.mx.set(this.v.gain, 0, Math.max(k, 0.03)); } return; } this.quiet = 0; if (!this.on && !this.start()) return;
    if (Math.abs(g - this.g) > this.g * 0.012) { this.g = g; this.mx.set(this.v.gain, g, k); } if (Math.abs(rate - this.r) > this.r * 0.002) { if (this.r < 0) this.s.playbackRate.value = rate; else this.mx.set(this.s.playbackRate, rate, Math.min(k, 0.05)); this.r = rate; }
    if (f && this.fn && Math.abs(f - this.f) > this.f * 0.02) { this.f = f; this.mx.set(this.fn.frequency, clamp(f, 60, 18000), k); }
  }
  at(o, k = 0.05) { if (this.on && this.p) this.mx.aim(this.p, o, k); }
  tick(dt) { if (this.on && this.g === 0 && (this.quiet += dt) > 2.5) this.stop(); }
  stop() { if (!this.on) return; this.on = false; try { this.s.stop(); } catch (e) {} for (const n of this.nodes) n.disconnect(); this.nodes = this.s = this.v = this.fn = this.p = this.e = null; }
  end() { this.stop(); this.mx.loops.delete(this); }
}
