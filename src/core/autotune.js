// The hands of the tuner. Lets the game draw when the rhythm says so, measures what a frame costs, asks the brain (core/tuner.js) and turns the
// knobs it wants. Nothing here compiles a shader; small changes are made at once, what the eye could catch glides or waits for a hidden moment.
import { hwLean, hwPh, hwRich } from './vendor-hooks.js';
import { guessCard } from './quality.js';
import { helps } from './prepass.js';
import { Tuner } from './tuner.js';
import { HWX } from './hooks.js';

const KEY = 'hwTune', NAMES = { ultra: 'Ultra', high: 'High', medium: 'Medium', low: 'Low' };
// "ANGLE (Intel Inc., ANGLE Metal Renderer: Intel(R) UHD Graphics 630, Unspecified Version)" -> "Intel UHD Graphics 630"
export const chipName = (card) => { let t = String(card || ''); const m = /Renderer: ([^,]+)/.exec(t) || /^ANGLE \([^,]+, ([^,]+)/.exec(t); if (m) t = m[1]; return t.replace(/\((R|TM)\)/gi, '').replace(/\s*(Direct3D|OpenGL|\(0x|vs_|\/).*$/i, '').replace(/\s+/g, ' ').trim().slice(0, 40); };
const read = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };

// the time the graphics card itself needs for a picture, where the browser tells (Chrome and Edge on computers mostly do). Answers come some frames later.
class CardClock {
  constructor(gl) { this.gl = gl; this.ext = null; try { this.ext = gl.getExtension('EXT_disjoint_timer_query_webgl2'); } catch { /* none */ } this.free = []; this.open = []; this.on = null; this.asked = this.got = 0; }
  begin(id) { if (!this.ext || this.on || this.open.length > 5) return; const q = this.free.pop() || { q: this.gl.createQuery(), id: 0 }; if (!q.q) { this.ext = null; return; } q.id = id; this.gl.beginQuery(this.ext.TIME_ELAPSED_EXT, q.q); this.on = q; }
  end() { if (!this.on) return; this.gl.endQuery(this.ext.TIME_ELAPSED_EXT); this.open.push(this.on); this.on = null; this.asked++; }
  read(tell) {
    const gl = this.gl; while (this.open.length) {
      const q = this.open[0]; if (!gl.getQueryParameter(q.q, gl.QUERY_RESULT_AVAILABLE)) { if (this.asked > 200 && !this.got) this.ext = null; return; } // promised, but never comes
      this.open.shift(); this.free.push(q); if (gl.getParameter(this.ext.GPU_DISJOINT_EXT)) continue; this.got++; tell(gl.getQueryParameter(q.q, gl.QUERY_RESULT) / 1e6, q.id);
    }
  }
}

export class AutoTune {
  constructor(game) { this.g = game; this.tuner = null; this.clock = null; this.far = null; this.c0 = 0; this.wait = null; HWX.tune = this; }

  // Before the engine exists: which kind of picture to load? Only Low has other shaders and smaller textures, everything else is decided while playing.
  first(card, cores, memory) { this.card = String(card || '').slice(0, 90); this.guess = guessCard(card, cores, memory); this.saved = read()[this.card] || null; const low = this.saved && this.saved.v === 2 ? this.saved.low : this.guess.low; return low ? 'low' : 'high'; }
  env() { return { w: Math.max(200, innerWidth), h: Math.max(200, innerHeight), dpr: window.devicePixelRatio || 1, lean: !!this.g.engine.q.lean, phone: hwRich() ? 2 : hwPh(), once: helps(this.card || this.g.gpu, hwPh()), over: !!this.g.engine.temporal, full: this.g.settings.sharp === 'full' }; }
  get auto() { const q = this.g.settings.quality; return !q || q === 'auto'; }

  // mode: 'auto' or a quality the player (or a test) has chosen
  // still: picture tests get the chosen quality in full
  start(mode, still) { this.guess ||= guessCard(''); this.tuner = new Tuner({ env: this.env(), mode, guess: still ? { g: 99, c: 99 } : this.guess, saved: still ? null : this.saved }); this.clock = this.g.engine.clock = new CardClock(this.g.engine.renderer.getContext()); this.apply(true); }
  setMode(mode) { const T = this.tuner; if (!T) return; T.env = this.env(); T.mode = ''; T.setMode(mode); this.apply(true); }

  // ---------- every animation frame ----------
  due(t) {
    const g = this.g, T = this.tuner; if (!T) return true; const calm = g.state !== 'play' || g.paused || g.hud.mapOpen; if (calm !== this.calm) { this.calm = calm; if (T.test) { T.test = null; this.apply(); } /* an experiment needs an undisturbed half second */ T.reset(g.state !== 'play'); } // another kind of picture
    let go = T.due(t); if (g.engine.pending) go = true; /* a new size is waiting to be drawn */ if (this.screenT === undefined || t - this.screenT > 1000) { this.screenT = t; const e = T.env, dpr = window.devicePixelRatio || 1; if (Math.abs(e.dpr - dpr) > 0.01) { g.engine.resize(); this.resized(); } } return go; // moved to another monitor
  }
  begin() { this.c0 = performance.now(); this.g.engine.clockId = this.tuner ? this.tuner.id : 0; }
  end(t) {
    const g = this.g, T = this.tuner; if (!T) return; const ms = performance.now() - this.c0; if (this.clock.ext) this.clock.read((v, id) => T.gpuTime(v, id)); T.busy = !!(window.__stream && !window.__stream.finished);
    if ((g.paused || g.hud.mapOpen) && g.state === 'play') { T.reset(false); return this.glide(1); } if (T.frame(t, ms)) this.apply(); this.glide(ms / 1000 + 0.012); if (T.now - (this.savedAt || 0) > 20) { this.savedAt = T.now; this.keep(); }
  }
  resized() { const T = this.tuner; if (!T) return; const e = this.env(), o = T.env; if (e.w === o.w && e.h === o.h && Math.abs(e.dpr - o.dpr) < 0.01 && e.lean === o.lean && e.full === o.full) return; T.setEnv(e); this.apply(true); }

  // ---------- turning the knobs ----------
  apply(now) {
    const g = this.g, E = g.engine, k = this.tuner.knobs, q = E.q, P = E.picture; if (P.pr !== k.pr || P.out !== k.out) { P.pr = k.pr; P.out = k.out; E.resize(); }
    q.shadowRate = k.shadowRate; q.shadowSize = k.shadow; q.reach = k.reach; q.mirror = k.mirror; q.peds = k.peds; q.traffic = k.traffic; if (E.bloom) E.composer.glow(k.bloom); E.setAO(k.ao, now); this.far = k; this.wait = k; if (now) this.glide(99);
  }
  // distances creep towards what is wanted, so that nothing pops up or vanishes in numbers; shadow sizes change when nobody can compare
  glide(dt) {
    const g = this.g, k = this.far, q = g.engine.q, V = g.view; if (!k) return; const to = (a, b, r) => (Math.abs(b - a) <= r ? b : a + Math.sign(b - a) * r); q.drawDist = to(q.drawDist, k.drawDist, dt * 0.03); q.blades = to(q.blades, k.blades, dt * 0.2); if (V) V.lodBias = to(V.lodBias, k.detail, dt * 0.08);
    const w = this.wait; if (!w || !g.sky || !g.sky.csm) return; const c = g.engine.camera.matrixWorld.elements, s = (this.seen ||= [0, 0, 0]), turn = c[8] * s[0] + c[9] * s[1] + c[10] * s[2]; s[0] = c[8]; s[1] = c[9]; s[2] = c[10]; this.waited = (this.waited || 0) + dt;
    if (dt > 1 || turn < 0.9992 || g.state !== 'play' || g.deathT !== undefined || this.waited > 12) { this.wait = null; this.waited = 0; g.sky.shadowSet(w.shadow, w.reach); }
  }
  keep() { try { const all = read(), s = this.tuner.save(), T = this.tuner; if (!T.sure && T.now < 8) return; s.low = this.lowNext(); all[this.card || ''] = s; const names = Object.keys(all); while (names.length > 6) delete all[names.shift()]; localStorage.setItem(KEY, JSON.stringify(all)); } catch { /* storage is blocked: the next start measures again */ } }
  // would the other kind of picture be right next time? Low when even its cheapest form is too slow, the full one when Low has a lot of room
  lowNext() { const T = this.tuner, l = T.last, was = read()[this.card]; if (T.mode !== 'auto' || !l) return !!(was || this.guess).low; /* Low by choice or after a broken start says nothing about Auto */ if (T.env.lean) return T.speed.g < (hwLean() ? 0.16 : 0.24) || this.guess.g < 0.03; /* (a phone on the light picture must find its way back too) */ return T.speed.g < 0.16 && T.gi >= T.G.soft; }

  // what is going on, in plain words (settings screen)
  words() { const T = this.tuner; if (!T) return ''; const s = T.say(), low = s.fps < 45 ? ', a steady ' + s.fps + ' pictures a second' : ''; if (hwLean()) return `${this.g.engine.q.lean ? 'light picture' : 'best picture'}, ${s.percent}% sharp, ${Math.round(this.g.fps || 0)} pictures a second${this.g.startTook ? '. This start took ' + this.g.startTook + ' seconds' : ''}`; const over = T.env.over && s.percent < s.shown; return `${T.mode === 'auto' && T.env.lean ? 'Light picture' : NAMES[s.name] || s.name}, ${over ? `${s.shown}% resolution, built from pictures of ${s.percent}%` : s.percent + '% resolution'}${low}${this.chip ? ', on ' + this.chip : ''}`; }
  get chip() { return chipName(this.card || this.g.gpu); }
  // A Mac with two graphics chips on which the browser took the slow one: the way to the fast one, as a line for the Terminal (settings screen)
  get slowChip() { const n = navigator; if (hwLean() || !/Macintosh/.test(n.userAgent) || !/Intel/.test(this.chip) || /Iris|Arc/.test(this.chip)) return ''; const b = /Edg\//.test(n.userAgent) ? 'Microsoft Edge' : n.brave ? 'Brave Browser' : /Chrome\//.test(n.userAgent) ? 'Google Chrome' : ''; return b && `open -a "${b}" --args --force-high-performance-gpu`; }
  // for the diary of the owner (core/diary.js): what the clocks and the experiments said
  report() { const T = this.tuner, l = T.last || {}, r = (v, d = 1) => +(v || 0).toFixed(d), s = T.say(); return { is: `${s.name}${T.env.lean ? ' light' : ''} ${s.percent}/${s.shown}% ${s.fps}/${s.hz}`, mode: T.mode, iv: r(l.iv), late: r(l.late, 2), cpu: r(l.cpu), gpu: r(l.gpu), clock: !!(this.clock && this.clock.ext) && T.timer !== false, at: `${T.gi}/${T.G.length - 1} ${T.ci}/${T.C.length - 1}`, drv: r(T.drv, 3), most: T.env.most || 0, why: T.why, tries: T.heardOf, ch: T.changes }; }
}
