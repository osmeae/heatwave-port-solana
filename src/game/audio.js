import { address } from '../core/assets.js';
import * as THREE from 'three';
import { clamp, rng } from '../core/utils.js';
import { bed } from '../world/shore.js';
import { MAP } from '../world/citygen.js';
import { GROUPS } from '../world/physics.js';
import { hwLean } from '../core/vendor-hooks.js';
import { HWX } from '../core/hooks.js';
import { Mixer } from '../audio/mixer.js';
import { Bank } from '../audio/bank.js';
import { OwnCar, kindOf } from '../audio/carvoice.js';
import { Traffic } from '../audio/traffic.js';
import { City } from '../audio/city.js';
import { Cues } from '../audio/cues.js';
import { BoatVoice } from '../audio/boatvoice.js';
import { Radio, STATIONS } from '../audio/radio.js';
import { FIRST, LATER } from '../audio/recipes.js';
import SoundWorker from '../audio/worker.js?worker&inline';

// Everything you hear. This file is the door for the rest of the game: play(name, { pos, vol }), footstep, horn, enterCar, exitCar, nextStation.
// The sounds are worked out by a worker (audio/recipes.js: every sound is a small calculation), kept in audio/bank.js and mixed in audio/mixer.js.
// Voices that go on: audio/carvoice.js (your car), traffic.js (other cars, sirens), city.js (the town), radio.js (music).
// Other modules may still build their own nodes with noise(), spatial(), out() and env(), and connect them to `sfx`.
const _v = new THREE.Vector3(), _d = new THREE.Vector3();
export class AudioSys {
  constructor(game) {
    this.g = game; this.ctx = null; this.mix = null; this.station = 0; this.inCar = false; this.car = null; this.paused = false; this.r = rng(77); this.at = new THREE.Vector3(); this.used = []; this.lean = hwLean();
    this.bank = new Bank({ lean: this.lean, spawn: () => new SoundWorker() }); this.asked = false; this.ms = 0;
    if ((navigator.hardwareConcurrency || 2) > 3) this.stock(); // enough processor cores: the sounds are ready when the title appears
  }
  stock() { if (this.asked) return; this.asked = true; this.bank.make(FIRST); this.bank.ask({ engine: 'four' }); this.bank.make(LATER); }

  // called by the click that starts the game: browsers allow sound only then
  start() {
    if (this.ctx) return void this.wake(); const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    try { this.ctx = new AC({ latencyHint: 'interactive' }); } catch (e) { try { this.ctx = new AC(); } catch (x) { return; } } const c = this.ctx; try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch (e) {} // phones: play although the ring switch is off
    this.stock(); this.bank.ctx = c; const m = (this.mix = new Mixer(c, this.bank, { lean: this.lean })); this.master = m.master; this.sfx = m.sfx; this.amb = m.amb; this.music = m.music; this.musicDuck = m.musicDuck; this.musicFilter = m.musicFilter; this.verbIn = m.verbIn;
    m.wall = (p, d) => this.behindWall(p, d); this.white = this.noiseBuf('white'); this.pink = this.noiseBuf('pink'); this.brown = this.noiseBuf('brown'); this.own = new OwnCar(m); this.traffic = new Traffic(m, this.g); this.city = new City(m, this.g, this.traffic); this.cues = new Cues(this); this.boat = new BoatVoice(m); this.radioDesk = new Radio(this);
    this.bank.onEcho = ([a, b, h]) => { m.echoes(a, b); const k = c.createBuffer(2, h[0].length, c.sampleRate); h.forEach((x, i) => k.copyToChannel(x, i)); this.radioDesk.hall = k; }; this.bank.ask({ echo: c.sampleRate }); setTimeout(() => this.bank.real(new URL(address('audio/real.json'), document.baseURI).href), 1500); this.setVolumes(this.g.settings); this.wake();
    // a phone call, another tab or a locked screen can stop the sound: the next touch or key brings it back
    this.poke = () => { if (!this.paused && this.ctx.state !== 'running') this.wake(); }; for (const e of ['pointerdown', 'keydown', 'touchend']) window.addEventListener && window.addEventListener(e, this.poke, { passive: true });
  }
  wake() { try { const p = this.ctx.resume(); if (p && p.catch) p.catch(() => {}); } catch (e) {} }
  setVolumes(s) { if (!this.ctx) return; const m = this.mix, f = (p, v) => m.set(p, v, 0.03); if (!this.paused) f(this.master.gain, s.master); f(this.music.gain, s.music); f(this.sfx.gain, s.sfx); m.ambLevel = 0.7 * s.sfx; m._s = -1; }
  pause(p) {
    if (!this.ctx) return; const c = this.ctx, m = this.master.gain, t = c.currentTime; this.paused = p; clearTimeout(this.hwPT); m.cancelScheduledValues(t);
    if (p) { m.setTargetAtTime(0, t, 0.015); this.hwPT = setTimeout(() => { if (this.paused) { try { const q = c.suspend(); if (q && q.catch) q.catch(() => {}); } catch (e) {} } }, 110); } else { this.wake(); m.setTargetAtTime(this.g.settings.master, c.currentTime, 0.04); }
  }

  // ---------- small tools for modules that build a sound themselves ----------
  noiseBuf(kind) { const c = this.ctx, n = c.sampleRate * 2, b = c.createBuffer(1, n, c.sampleRate), d = b.getChannelData(0); let b0 = 0, b1 = 0, b2 = 0, l = 0; for (let i = 0; i < n; i++) { const w = Math.random() * 2 - 1; if (kind === 'white') d[i] = w; else if (kind === 'pink') { b0 = 0.997 * b0 + w * 0.029591; b1 = 0.985 * b1 + w * 0.032534; b2 = 0.95 * b2 + w * 0.048056; d[i] = (b0 + b1 + b2 + w * 0.05) * 2.2; } else { l = (l + 0.02 * w) / 1.02; d[i] = l * 3.5; } } return b; }
  noise(buf = this.white, loop = true) { const s = this.ctx.createBufferSource(); s.buffer = buf; s.loop = loop; if (loop) s.loopStart = Math.random() * 0.5; else { const start = s.start, o = Math.random() * 0.35; s.start = (w = 0, f) => start.call(s, w, f ?? o); } return s; }
  spatial(pos, ref = 8, maxD = 160) { if (!pos) return { gain: 1, pan: 0 }; const cam = this.g.engine.camera, d = cam.position.distanceTo(pos); if (d > maxD) return null; _v.set(1, 0, 0).applyQuaternion(cam.quaternion); _d.copy(pos).sub(cam.position).normalize(); return { gain: ((ref * ref) / (ref * ref + d * d)) * clamp(1 - d / maxD, 0, 1) * 1.6, pan: clamp(_d.dot(_v), -1, 1) * 0.85, d }; }
  out(sp, verb = 0) {
    const c = this.ctx, g = c.createGain(), p = c.createStereoPanner(), d = sp.d || 0, all = [g, p]; p.pan.value = sp.pan; if (d > 22) { const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = Math.max(650, 14e3 / (1 + (d - 22) / 28)); f.Q.value = -3; g.connect(f); f.connect(p); all.push(f); } else g.connect(p);
    p.connect(this.mix.bus.world.in); if (verb) { const s = c.createGain(); s.gain.value = verb * 0.5 * Math.min(2.4, 1 + d / 70); g.connect(s); s.connect(this.verbIn); all.push(s); } this.used.push([c.currentTime + 9, all]); return g; // taken out again after nine seconds
  }
  env(param, t, a, peak, d, end = 0.0001) { param.cancelScheduledValues(t); param.setValueAtTime(0.0001, t); param.linearRampToValueAtTime(peak, t + a); param.exponentialRampToValueAtTime(Math.max(end, 0.0001), t + a + d); }

  // ---------- what the game calls ----------
  // name: see audio/cues.js. o: { pos, vol, mine: fired or done by the player, ... }
  play(name, o = {}) { if (!this.ctx || this.paused || !this.mix) return; try { if (!this.cues.play(name, o.pos, o.vol ?? 1, o) && this.bank.count(name)) this.mix.shot(name, { g: 0.4 * (o.vol ?? 1), pos: o.pos }); } catch (e) { this.bad(e); } }
  bad(e) { if (!this.err) { this.err = String((e && e.stack) || e).slice(0, 400); console.error('[game] sound:', e); } }
  horn(v, how) { if (this.ctx && !this.paused && v && v.group) try { this.traffic.horn(v, how); } catch (e) { this.bad(e); } }
  get engine() { return this.own; } // .rpm and .gear of the car being driven
  isMine(p) { const v = this.car; if (!v || !p) return false; const q = v.group.position; return (q.x - p.x) ** 2 + (q.z - p.z) ** 2 < 14; }
  behindWall(p, d) { const P = this.g.physics, m = this.mix; if (!P || d < 5 || d > 420) return false; const k = 1 / d, h = P.ray(m.lx, m.ly, m.lz, (p.x - m.lx) * k, (Math.max(p.y, 1) + 0.4 - m.ly) * k, (p.z - m.lz) * k, d - 2.5, GROUPS.STATIC); return !!h && (!h.user || h.user.kind === 'building'); }

  // what lies under a foot
  ground(pos, wet = 1) {
    const g = this.g, X = HWX.interiors; if (X && X.zone) return X.zone.carpet ? 'carpet' : 'tile'; const y = pos.y; if (pos.x > MAP.beachX0) { if (pos.x > 470 && y > bed(pos.x, pos.z) + 0.3) return 'wood'; const sea = HWX.water && HWX.water.depth(pos.x, pos.z); return sea > 0.03 ? 'wet' : 'sand'; }
    const s = HWX.chase && HWX.chase.surface ? HWX.chase.surface(pos.x, pos.z) : 'hard'; if (s === 'grass' && y < 0.9) return 'grass'; return wet && HWX.rain && HWX.rain.wet > 0.35 && Math.random() < HWX.rain.wet ? 'wet' : 'hard';
  }
  // other: somebody else's foot
  footstep(pos, speed, other = false) {
    if (!this.ctx || this.paused || !this.mix) return; try {
      const s = this.ground(pos), run = clamp((speed - 1.2) / 5, 0, 1), M = this.mix, g = (0.1 + 0.2 * run) * (other ? 0.7 : 1) * ({ sand: 0.9, grass: 0.95, carpet: 0.8, wet: 1.05 }[s] || 1); M.shot('step_' + s, { pos, g, ref: other ? 2.6 : 3.4, far: other ? 22 : 40, prio: other ? 0 : 1, rate: (1.07 - 0.12 * run) * (0.94 + Math.random() * 0.12), send: s === 'tile' ? 0.35 : 0.05 + 0.12 * M.canyon, block: 0 });
      if (!other && run > 0.2 && (this.rus = (this.rus || 0) + 1) % 2 === 0) M.shot('cloth', { pos, g: 0.02 + 0.045 * run, ref: 3.4, far: 20, prio: 0, rate: 0.9 + Math.random() * 0.25, block: 0 });
    } catch (e) { this.bad(e); }
  }

  enterCar(v) { const running = !!(v._run || Math.abs(v.speed || 0) > 0.8); this.inCar = true; this.car = v; if (this.own) { this.own.enter(v, running); if (!(v.doors && v.doors.on)) this.play('door_close', { heavy: v.T && v.T.mass > 2000 }); } v._run = true; this.stationPopup(); }
  exitCar(v) { const fast = v && Math.abs(v.speed || 0) > 4; this.inCar = false; this.car = null; if (this.own) this.own.leave(fast); if (v) v._run = fast; if (this.ctx && !fast && !(v && v.doors && v.doors.on)) { this.play('door', { vol: 0.9 }); this.play('door_close', { wait: 0.5, vol: 0.8, heavy: v && v.T && v.T.mass > 2000 }); } }
  nextStation() { this.station = (this.station + 1) % (STATIONS.length + 1); this.stationPopup(); this.play('menu', { vol: 0.5 }); if (this.radioDesk) this.radioDesk.turned(); }
  stationPopup() { const s = STATIONS[this.station]; if (this.g.hud) this.g.hud.radio(s ? s.name : 'RADIO OFF', s ? s.genre : ''); }

  // ---------- once per frame ----------
  update(dt) {
    if (!this.ctx || this.paused || !this.mix) return; const t0 = performance.now(), g = this.g, p = g.player, M = this.mix; if (this.poke && this.ctx.state === 'interrupted') return;
    try {
      if (this.inCar && p.vehicle !== this.car) { this.inCar = false; this.car = null; this.own.leave(false); } M.listen(g.engine.camera, dt); this.at.set(M.lx, M.ly, M.lz); this.feel(dt); const E = this.sit, v = this.car;
      this.own.update(dt, E); this.traffic.update(dt, v); this.city.update(dt, E); this.people(dt); M.update(dt); this.radioDesk.update(dt); if (this.used.length && this.used[0][0] < this.ctx.currentTime) for (const n of this.used.shift()[1]) n.disconnect();
    } catch (e) { this.bad(e); } this.ms = this.ms * 0.97 + (performance.now() - t0) * 0.03;
  }
  // where are we: indoors, in the car, in the rain, falling, between house fronts?
  feel(dt) {
    const g = this.g, p = g.player, M = this.mix, E = (this.sit ||= { inside: 0, first: false, car: false, wet: 0, rain: 0, scrape: 0, hood: -1, fall: 0 }), X = HWX.interiors, R = HWX.rain, v = this.car, first = !!(v && g.cam && g.cam.carMode === 2), room = X ? clamp(X.k || 0, 0, 1) : 0, C = HWX.chase;
    E.first = first && kindOf(v).roof !== 0; E.car = !!v; E.inside = room; E.rain = R ? clamp((R.level - 0.45) / 0.55, 0, 1) : 0; E.wet = R ? R.wet : 0; E.scrape = C ? C.scrape || 0 : 0; E.fall = p.state === 'foot' && p.airT > 0.7 ? clamp((-(p.vy || 0) - 6) / 30, 0, 1) : 0; M.inside = room;
    if (v) { const f = v.group.quaternion, q = v.group.position, dx = M.lx - q.x, dz = M.lz - q.z, l = Math.hypot(dx, dz) || 1, fx = 2 * (f.x * f.z + f.w * f.y), fz = 1 - 2 * (f.x * f.x + f.y * f.y); E.hood = (dx * fx + dz * fz) / l; }
    this.cab = (this.cab || 0) + ((E.first ? 1 : 0) - (this.cab || 0)) * Math.min(1, dt * 7); const k = Math.max(room, this.cab * 0.8); M.shut(k, room > this.cab ? 420 : 900, room > this.cab ? 0.3 : 0.4); this.carEnv = E; E.insideCar = this.cab;
    if ((this.pt = (this.pt || 0) - dt) <= 0 && g.physics) { // one look around per eighth of a second: how closely do the houses stand?
      this.pt = 0.125; const F = (this.fronts ||= new Float32Array(8).fill(0.4)), i = (this.fi = ((this.fi || 0) + 3) & 7), a = i * 0.7854 + 0.2, h = g.physics.ray(M.lx, M.ly + 1.5, M.lz, Math.cos(a), 0.04, Math.sin(a), 60, GROUPS.STATIC); F[i] = h && h.user && h.user.kind === 'building' ? clamp(1.25 - h.toi / 48, 0, 1) : 0; let s = 0; for (let j = 0; j < 8; j++) s += F[j]; M.canyon += (clamp(s / 5, 0, 1) - M.canyon) * 0.25;
      M.hrtf = !this.lean && /high|ultra/.test(g.engine.qualityName || '') && g.settings.hrtf !== false;
    }
  }
  // feet of the people close by
  people(dt) { if ((this.ft = (this.ft || 0) - dt) > 0) return; this.ft = 0.5; const M = this.mix; for (const q of this.g.peds.list) { const c = q.c; if (!c || c.onStep || !q.pos) continue; const dx = q.pos.x - M.lx, dz = q.pos.z - M.lz; if (dx * dx + dz * dz > 500) continue; c.onStep = () => { if (!q.alive || c.moveSpeed < 0.5) return; const a = q.pos.x - M.lx, b = q.pos.z - M.lz; if (a * a + b * b < 420) this.footstep(q.pos, c.moveSpeed, true); }; } }
  under(on) { if (this.mix) { this.mix.set(this.mix.water.frequency, on ? 420 : 20000, 0.06); (this.deep ||= this.mix.loop('underwater', { bus: 'ui' })).set(on ? 0.3 : 0, 1, 0, 0.12); } }
}
export { STATIONS };
