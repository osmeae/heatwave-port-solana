// The car you drive, and the cars around you.
import { clamp, db } from './dsp.js';
import { ENGINES } from './engines.js';

const mix = (a, b, t) => a + (b - a) * t, ss = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }, soft = (v, to, k, dt) => v + (to - v) * (1 - Math.exp(-k * dt));
// What sits under the bonnet. e: engine, pitch: a little higher or lower than the recorded one, loud: dB, open: how freely the exhaust sings (0-1),
// pops: petrol going off in the exhaust when the foot comes off, spool: turbo, horn, start: speed of the starter, heavy: a truck
const KIND = {
  sedan: { e: 'four', pitch: 0.96 }, taxi: { e: 'four', pitch: 0.92 }, estate: { e: 'four', pitch: 0.94 }, hatch: { e: 'four', pitch: 1.1, loud: 0.5, open: 0.55, horn: 'horn_small' }, cuv: { e: 'four', pitch: 0.9, loud: -0.5 },
  police: { e: 'vee', pitch: 1.04, loud: -1, open: 0.45 }, suv: { e: 'six', pitch: 0.95, horn: 'horn_big' }, pickup: { e: 'vee', pitch: 0.92, loud: 0, open: 0.4, horn: 'horn_big', start: 0.9 },
  muscle: { e: 'vee', loud: 3, open: 0.85, pops: 0.35, start: 0.92 }, classic: { e: 'vee', pitch: 0.84, loud: 0.5, open: 0.5, pops: 0.08, roof: 0, horn: 'horn_big', start: 0.85 },
  ferrari: { e: 'race', loud: 3, open: 1, pops: 1, start: 1.12 }, coupe: { e: 'turbo', loud: 1.5, open: 0.8, pops: 0.55, spool: 1 }, concept: { e: 'motor' },
  van: { e: 'diesel', loud: 0, open: 0.4, horn: 'horn_big', start: 0.86 }, swat: { e: 'heavy', pitch: 1.25, loud: 1, open: 0.5, horn: 'horn_big', start: 0.8, heavy: 1 }, truck: { e: 'heavy', pitch: 1.06, loud: 1.5, open: 0.55, horn: 'horn_air', start: 0.76, heavy: 1 }, bus: { e: 'heavy', loud: 1, open: 0.4, horn: 'horn_air', start: 0.72, heavy: 1 },
};
export const kindOf = (v) => KIND[v.type] || (v.T && v.T.fast ? KIND.coupe : v.T && v.T.mass > 3500 ? KIND.truck : v.T && v.T.mass > 2000 ? KIND.suv : KIND.sedan);
export const hornOf = (v) => (v && v.type ? kindOf(v).horn : (v && v.T && v.T.mass > 2000 && 'horn_big')) || 'horn_car';

// ---------- the engine loops of one kind, all running in step, blended by speed and throttle ----------
export class EngineCore {
  constructor(mx, set) {
    const c = mx.ctx, g = (v, to) => { const n = c.createGain(); n.gain.value = v; if (to) n.connect(to); return n; }, q = (type, f, to, Q = -3) => { const n = c.createBiquadFilter(); n.type = type; n.frequency.value = f; n.Q.value = Q; n.connect(to); return n; };
    this.mx = mx; this.set = set; set.used = (set.used || 0) + 1; this.nodes = []; const keep = (n) => { this.nodes.push(n); return n; };
    this.out = keep(g(0, mx.bus.engine.in)); this.echo = keep(g(0, mx.verbIn)); this.out.connect(this.echo);
    // exhaust: pipe end; engine bay: through the bonnet. Inside the car the body drones with the low part.
    this.exG = keep(g(1, this.out)); this.exL = keep(q('lowpass', 6000, this.exG)); this.boom = keep(q('peaking', 88, this.exL, 1)); this.boom.gain.value = 0;
    this.bayG = keep(g(0.6, this.out)); this.bayL = keep(q('lowpass', 6000, this.bayG)); const split = keep(c.createChannelSplitter(2)); split.connect(this.boom, 0); split.connect(this.bayL, 1);
    const t0 = c.currentTime + 0.01, rate = 0.3; this.parts = set.parts.map((p) => { const s = c.createBufferSource(), v = g(0, split); s.buffer = p.b; s.loop = true; s.playbackRate.value = rate; s.connect(v); s.start(t0); keep(s); keep(v); return { s, v, rpm: p.rpm, gas: p.gas, w: 0 }; });
    this.bands = [...new Set(this.parts.map((p) => p.rpm))].sort((a, b) => a - b); this.steps = []; for (const p of this.parts) { let b = this.steps.find((x) => Math.abs(x.rpm / p.rpm - 1) < 0.004); if (!b) this.steps.push((b = { rpm: p.rpm, p: [] })); b.p[p.gas] = p; } this.steps.sort((a, b) => a.rpm - b.rpm); this.r = 0;
  }
  run(rpm, gas) {
    const mx = this.mx, S = this.steps, n = S.length; let i = 0; while (i < n - 2 && rpm > S[i + 1].rpm) i++; const x = clamp(Math.log(rpm / S[i].rpm) / Math.log(S[i + 1].rpm / S[i].rpm), 0, 1), on = Math.sqrt(gas), off = Math.sqrt(1 - gas);
    const move = Math.abs(rpm - this.r) > this.r * 0.0008; if (move) this.r = rpm;
    for (let k = 0; k < n; k++) { const w = k === i ? 1 - x : k === i + 1 ? x : 0; for (const p of S[k].p) { if (!p) continue; const v = w * (p.gas ? on : off); if (Math.abs(v - p.w) > 0.008 || (v === 0 && p.w)) { p.w = v; mx.set(p.v.gain, v, 0.025); } if (move) mx.set(p.s.playbackRate, rpm / p.rpm, 0.018); } }
  }
  end() { this.set.used--; for (const p of this.parts) try { p.s.stop(); } catch (e) {} for (const n of this.nodes) n.disconnect(); }
}

export class OwnCar {
  constructor(mx) {
    this.mx = mx; this.v = null; this.core = null; this.rpm = 850; this.gear = 1; this.gas = 0; this.state = 'off'; this.t = 0; this.heat = 0; this.boost = 0; this.out = 0; this.kerb = [0, 0, 0, 0]; this.len = [0, 0, 0, 0]; this.next = 20; this.cool = 0; this.pops = []; this.dead = null; this.wasBrk = false; this.hb = false;
    const L = (n, o) => mx.loop(n, { bus: 'engine', ...o }); this.roll = L('roll', { filter: true }); this.rumble = L('rumble', { filter: true }); this.wetroad = L('wetroad'); this.grass = L('grass', { filter: true }); this.sand = L('sand', { filter: true }); this.wind = L('wind', { filter: true });
    this.sqF = L('squeal', { filter: true, send: 0.2 }); this.sqR = L('squeal', { filter: true, send: 0.2 }); this.skid = L('skid', { filter: true, send: 0.25 }); this.scrape = L('scrape', { filter: true, send: 0.2 }); this.spool = L('spool'); this.horns = {}; this.motor = null;
    this.all = [this.roll, this.rumble, this.wetroad, this.grass, this.sand, this.wind, this.sqF, this.sqR, this.skid, this.scrape, this.spool];
  }
  // running: the engine was already on (a car taken from traffic)
  enter(v, running) { this.v = v; this.K = kindOf(v); this.E = ENGINES[this.K.e]; this.cut(); this.gear = v.gear || 1; this.gas = 0; this.heat = this.boost = 0; this.pops.length = 0; this.state = running || !this.E ? 'on' : 'wait'; this.t = 0; this.rpm = running && this.E ? this.E.idle : 0; this.len = v.dyn ? Array.from(v.dyn.len) : [0, 0, 0, 0]; }
  leave(keep) { this.v = null; if (this.state !== 'off') this.state = keep ? 'coast' : 'stop'; this.t = 0; for (const l of this.all) l.set(0); for (const h in this.horns) this.horns[h].set(0); if (this.motor) this.motor.forEach((m) => m.set(0)); }
  cut() { if (this.core) { this.core.end(); this.core = null; } }
  one(name, g, o) { return this.mx.shot(name, { bus: 'engine', g, prio: 2, ...o }); }

  // env: { inside 0-1 (first person), wet 0-1, scrape 0-1, hood -1..1: the camera looks at the tail (-1) or the nose (1) }
  update(dt, env) {
    const v = this.v, mx = this.mx, S = v && v.dyn && v.dyn.s ? v.dyn : null; this.t += dt; if (!v && this.state === 'off') return;
    const K = this.K, E = this.E, roof = K.roof ?? 1, ins = env.inside * (0.35 + 0.65 * roof), sp = v ? (v.body ? Math.hypot(v.body.linvel().x, v.body.linvel().z) : Math.abs(v.speed || 0)) : 0, dead = v && v.dead;
    // ---------- engine ----------
    let gas = S ? S.gas : v ? Math.max(0, v.throttle || 0) : 0; const back = v && (v.speed < -0.4 || (S && S.back)); if (back) gas = Math.max(gas, -Math.min(0, v.throttle || 0) * 0.55); const cut = S && S.shift > 0.02; if (cut) gas *= 0.12; if (dead) gas = 0;
    if (E) this.engine(dt, v, S, gas, sp, env, ins, back, dead); else this.electric(dt, v, S, gas, sp, ins);
    if (!v) return;
    // ---------- tyres ----------
    let road = 0, green = 0, sandy = 0, on = 0; if (S) for (let i = 0; i < 4; i++) { if (!S.touch[i]) continue; on += 0.25; const k = S.surf[i]; if (k === 'grass') green += 0.25; else if (k === 'sand') sandy += 0.25; else road += 0.25; } else { on = v.grounded === false ? 0 : 1; road = on; }
    const wet = env.wet * (road ? 1 : 0), x = sp / 30, fl = Math.min(1, sp / 3), out = 1 - ins; if (!on) this.air = (this.air || 0) + dt;
    this.roll.set(road * 0.5 * fl * Math.pow(x, 1.25) * mix(0.42, 1, out) * (1 - 0.3 * wet), 0.72 + 0.32 * Math.min(1.6, x), mix(1300, 7000, out), 0.09);
    this.rumble.set((road + 0.9 * (green + sandy)) * fl * Math.pow(x, 1.15) * mix(0.62, 0.2, out) * (roof ? 1 : 0.7), 0.8 + 0.25 * Math.min(1.6, x) + 0.12 * green, 900, 0.09);
    this.wetroad.set(wet * road * 0.42 * Math.pow(Math.min(1.5, x), 1.2) * mix(0.4, 1, out), 0.85 + 0.2 * x, 0, 0.12); this.grass.set(green * 0.42 * fl * Math.pow(Math.min(1.6, x * 1.3), 0.8), 0.7 + 0.35 * Math.min(1.5, x), mix(1500, 9000, out), 0.07); this.sand.set(sandy * 0.44 * fl * Math.pow(Math.min(1.6, x * 1.4), 0.75), 0.65 + 0.45 * Math.min(1.5, x), mix(1700, 11000, out), 0.07);
    // rubber sliding: `rho` is slip against the best grip, `slide` how fast the rubber moves over the road, `held` a locked wheel (1) or one that spins with the gas (up to 0.5): a drift squeals, a locked wheel scrubs
    let f = 0, r = 0, lock = 0, dirt = 0; if (S) { for (let i = 0; i < 4; i++) { if (!S.touch[i]) continue; const s = ss(0.85, 1.75, S.rho[i]) * S.slide[i], hard = S.surf[i] !== 'grass' && S.surf[i] !== 'sand'; if (!hard) dirt = Math.max(dirt, S.slide[i]); else if (i < 2) f = Math.max(f, s); else r = Math.max(r, s); const held = S.spin[i] < sp * 0.25 ? 1 : 0.5 * ss(4, 14, S.spin[i] - Math.abs(sp)); if (hard && held && S.slide[i] > 2) lock = Math.max(lock, held * Math.min(1, S.slide[i] / 7)); } } else f = r = (v.slip || 0) * 5;
    const dry = 1 - 0.85 * env.wet, sg = (s) => ss(0.35, 4.5, s) * (0.55 + 0.45 * ss(4, 12, s)) * dry * mix(0.45, 1, out); this.f = soft(this.f || 0, f, f > (this.f || 0) ? 16 : 9, dt); this.rr = soft(this.rr || 0, r, r > (this.rr || 0) ? 16 : 9, dt); this.lk = soft(this.lk || 0, lock, lock > (this.lk || 0) ? 14 : 8, dt); const heavy = v.T && v.T.mass > 2000 ? 0.84 : 1, fq = mix(1500, 9000, out);
    this.sqF.set(sg(this.f) * 0.55 * (1 - 0.6 * this.lk), (0.98 + 0.012 * Math.min(12, this.f)) * heavy, fq, 0.04); this.sqR.set(sg(this.rr) * 0.6 * (1 - 0.55 * this.lk), (0.84 + 0.011 * Math.min(12, this.rr)) * heavy, fq, 0.04);
    this.skid.set((this.lk * 0.62 + ss(5, 12, Math.max(this.f, this.rr)) * 0.3) * dry * mix(0.45, 1, out) + Math.min(0.25, env.wet * 0.05 * Math.max(this.f, this.rr)), (0.86 + 0.02 * Math.min(12, Math.max(this.f, this.rr))) * heavy, fq, 0.045);
    if (dirt > 2 && (this.cool -= dt) < 0) { this.cool = 0.12; } this.wind.set(Math.min(0.62, Math.pow(sp / 52, 2) * (roof ? mix(0.62, 0.42, out) : 0.95)), 0.8 + 0.3 * Math.min(1.5, sp / 50), 420 + sp * (roof ? mix(16, 34, out) : 42), 0.15);
    this.scrape.set((env.scrape || 0) * 0.5 * mix(0.6, 1, out) + (v.hwFlat ? Math.min(0.16, sp * 0.008) : 0), 0.8 + 0.012 * Math.min(40, sp), 2600 + sp * 160, 0.03);
    // ---------- knocks through the wheels ----------
    if (S) {
      let hit = 0, low = 0; for (let i = 0; i < 4; i++) { const dk = Math.abs(S.kerb[i]) - this.kerb[i]; if (dk > 0.02 && S.touch[i]) hit = Math.max(hit, Math.min(1, dk / 0.12)); this.kerb[i] = Math.abs(S.kerb[i]); const d = (this.len[i] - S.len[i]) / Math.max(dt, 0.008); if (d > 0.75 && S.touch[i]) low = Math.max(low, Math.min(1, (d - 0.55) / 2.6)); this.len[i] = S.len[i]; }
      this.tk = (this.tk || 0) - dt; if (hit && this.tk <= 0) { this.tk = 0.09; this.one('kerb', (0.2 + 0.5 * hit) * Math.min(1, 0.35 + sp / 16), { rate: 0.9 + Math.random() * 0.2, lp: ins > 0.4 ? 900 : 0, gap: 0.05 }); if (sp > 6) this.one('bump', 0.45 * hit * Math.min(1, sp / 18), { wait: 0.02 }); } else if (low > 0.05 && this.tk <= 0) { this.tk = 0.11; this.one('bump', 0.12 + 0.6 * low, { rate: 0.88 + Math.random() * 0.24, lp: ins > 0.4 ? 1200 : 0 }); }
      if (S.land > 0.7 && !this.landed) { this.landed = true; const h = clamp((this.air || 0) / 1.1, 0.15, 1); this.one('land', 0.3 + 0.7 * h, { rate: 1.05 - 0.15 * h }); this.air = 0; } if (S.land < 0.3) this.landed = false; if (on) this.air = 0;
      if (road && sp > 4 && (this.next -= sp * dt) < 0) { this.next = 14 + Math.random() * 60; const g = (0.05 + 0.12 * Math.random()) * Math.min(1, sp / 18), w = S.wb / sp; this.one('joint', g, { lp: ins > 0.4 ? 700 : 2400 }); this.one('joint', g * 0.85, { wait: Math.min(0.5, w), rate: 0.95 }); }
      if (v.hwFlat && sp > 1.5 && (this.flap = (this.flap || 0) - sp * dt) < 0) { this.flap = 2.15; this.one('bump', 0.3 + 0.2 * Math.random(), { rate: 1.15 }); }
    }
    if (!!v.handbrake !== this.hb) { this.hb = !!v.handbrake; if (this.hb && sp < 25) this.one('ratchet', ins > 0.4 ? 0.12 : 0.045); else this.one('shift', 0.1, { rate: 1.5 }); }
    if (K.heavy) { const b = (S ? S.brk : 0) > 0.3; if (this.wasBrk && !b && sp < 3) this.one('airbrake', 0.28); this.wasBrk = b; }
    const h = K.horn || 'horn_car', H = (this.horns[h] ||= mx.loop(h, { bus: 'engine', filter: true, send: 0.35 })); H.set(v.horn && !dead ? 0.42 : 0, 1, mix(2600, 9000, out), v.horn ? 0.008 : 0.03);
  }

  engine(dt, v, S, gas, sp, env, ins, back, dead) {
    const mx = this.mx, K = this.K, E = this.E; if (dead && this.state !== 'off') { this.state = 'stop'; }
    if (!this.core && this.state !== 'off') { const set = mx.bank.engine(K.e); if (set) this.core = new EngineCore(mx, set); }
    let want = 0, k = 9, idle = E.idle * (1 + 0.012 * Math.sin(this.t * 5.3) + 0.01 * Math.sin(this.t * 8.9)); const x = v ? clamp(((v.rpm || 850) - 850) / (v.T && v.T.fast ? 6550 : 5150), 0, 1.06) : 0;
    let y = v && S && !back ? this.autobox(S, sp, x, gas, dt) : x; if (v && S) { const T = v.T.drive === 'fwd' ? 0 : 2, w = Math.max(Math.abs(S.spin[T]), Math.abs(S.spin[T + 1])); if (w > Math.abs(v.speed) + 1.2 && gas > 0.2) y = clamp(Math.max(x, w / S.s.red[S.gear]), 0, 1.04); if (S.back || back) y = Math.max(y, Math.min(0.75, sp / 11)); if (S.touch && !(S.touch[0] || S.touch[1] || S.touch[2] || S.touch[3])) y = Math.min(1, y + gas * 0.35); }
    if (this.state === 'wait') { if (this.t > 0.12) { this.state = 'crank'; this.t = 0; this.one('starter', ins > 0.4 ? 0.1 : 0.14, { rate: K.start || 1 }); } }
    else if (this.state === 'crank') { const T = 0.74 / (K.start || 1); if (this.t > T || (gas > 0.1 && this.t > T * 0.7)) { this.state = 'on'; this.t = 0; this.rpm = E.idle * 0.45; this.flare = 1; } }
    else if (this.state === 'on') { want = idle + y * (E.red - E.idle); this.flare = Math.max(0, (this.flare || 0) - dt * 1.7); want = Math.max(want, idle * (1 + 1.15 * Math.sin(Math.PI * Math.min(1, this.flare)) * (this.flare > 0 ? 1 : 0))); k = this.flare > 0.3 ? 14 : 22; }
    else if (this.state === 'coast') { want = idle; k = 2.5; if (this.t > 6) { this.state = 'stop'; this.t = 0; } }
    else if (this.state === 'stop') { want = 0; k = 5.5; if (this.rpm < 90) { this.state = 'off'; this.rpm = 0; this.cut(); return; } }
    // the crankshaft has weight: it cannot jump from one speed to another
    const lim = (want > this.rpm ? 3.2 : 2.6) * E.red * dt, st = (want - this.rpm) * (1 - Math.exp(-k * dt)); this.rpm += clamp(st, -lim, lim); const g1 = gas; this.gas = soft(this.gas, g1, g1 > this.gas ? 22 : 16, dt); const C = this.core; if (!C) return;
    const run = this.state === 'on' || this.state === 'coast' || (this.state === 'stop' && this.rpm > 90), rel = clamp((this.rpm - E.idle) / (E.red - E.idle), 0, 1), load = this.gas; C.run(Math.max(60, this.rpm * (K.pitch || 1)), load);
    // loudness: closed throttle is quiet and grows a little with speed, open throttle is up to 12 dB louder
    const open = K.open ?? 0.3, low = -17 + 6 * rel + 3 * open, high = -9.5 + 7.5 * rel + 2.5 * open, L = db(mix(low, high, Math.pow(load, 0.6)) + (K.loud || 0)); const hood = env.hood || 0, out = 1 - ins, stopK = this.state === 'stop' ? ss(80, E.idle * 0.7, this.rpm) : 1;
    this.lev = run ? L * 1.12 * stopK : 0; mx.put(C.out.gain, this.lev * mix(0.8, 1, out), 0.03); mx.put(C.echo.gain, 0.16 * out, 0.2);
    mx.put(C.exG.gain, mix(0.95, 1.02 - 0.28 * hood, out), 0.1); mx.put(C.exL.frequency, mix(330 + 420 * load + 500 * open * rel, 2300 + 3500 * open + 7000 * load * (0.4 + 0.6 * open), out), 0.05); mx.put(C.boom.gain, ins * 6 * (K.roof ?? 1), 0.1); mx.put(C.bayG.gain, mix(0.85, 0.5 + 0.35 * hood, out), 0.1); mx.put(C.bayL.frequency, mix(1500 + 1500 * load, 6500 + 4000 * load, out), 0.05);
    if (!v || this.state !== 'on') return;
    // gear changes, pops, turbo
    const gr = S && !back ? this.g + 1 : v.gear || 1; if (gr !== this.gear) { const up = gr > this.gear; this.gear = gr; if (sp > 2) { this.one('shift', (up ? 0.12 : 0.08) * mix(1, 1.8, ins) * (1 + 0.6 * (K.pops || 0)), { rate: 0.9 + Math.random() * 0.2 }); if (up && rel > 0.6 && Math.random() < (K.pops || 0) * 0.8) this.pop(0.4 + 0.3 * rel, 0.03); } }
    this.heat = clamp(this.heat + (load > 0.6 ? dt * 0.9 * rel : -dt * 0.35), 0, 1); if (this.was > 0.55 && gas < 0.15 && !(S && S.shift > 0.02) && this.heat > 0.25 && (K.pops || 0) > 0) { const n = Math.round((2 + Math.random() * 7) * K.pops * (0.4 + this.heat)); for (let i = 0, t = 0.09; i < n; i++, t += 0.04 + Math.random() * 0.13) this.pop((0.2 + 0.5 * Math.random()) * (0.5 + 0.5 * this.heat), t); this.heat *= 0.3; } this.was = gas > 0.5 ? gas : (this.was || 0) * Math.exp(-dt * 9);
    if (K.spool) { const b = Math.min(1, load * ss(0.15, 0.6, rel)); if (this.boost > 0.55 && gas < 0.15) { this.one('blowoff', 0.16 + 0.12 * this.boost, { lp: ins > 0.4 ? 3500 : 0 }); this.boost = 0; } this.boost = soft(this.boost, b, b > this.boost ? 2.2 : 5, dt); this.spool.set(0.05 * this.boost * this.boost, 0.55 + 0.6 * this.boost); }
  }
  // The physics keeps the engine near its best speed all the time. A real automatic does that only with the foot down; rolling along it changes up
  // early and the engine murmurs. Returns engine speed, 0 = idle, 1 = red line.
  autobox(S, sp, x, gas, dt) {
    const red = S.s.red, last = red.length - 1, at = (g) => sp / (g <= last ? red[g] : red[last] * (g === last + 1 ? 1.22 : 1.48)); let g = this.g ?? S.gear; this.calm = gas < 0.6 ? (this.calm || 0) + dt : 0; this.hold = (this.hold || 0) - dt;
    if (gas >= 0.6 && this.calm === 0) g = S.gear; else if (this.hold <= 0) { const up = 0.3 + 0.45 * gas, wait = this.K.pops ? 1.5 : 0.7; if (g < last + 2 && at(g) > up && this.calm > wait) { g++; this.hold = 0.55; } else if (g > 0 && at(g) < 0.15 + 0.12 * gas) { g--; this.hold = 0.28; } } this.g = g; return g === S.gear ? x : at(g);
  }
  pop(g, wait) { this.one('pop', g * 0.62, { wait, rate: 0.85 + Math.random() * 0.35, send: 0.35 }); }

  // no engine: two soft tones of the motor that rise with speed and pull, a hum for pedestrians at walking pace, and silence
  electric(dt, v, S, gas, sp, ins) {
    if (!this.motor) this.motor = [this.mx.loop('motor', { bus: 'engine', filter: true }), this.mx.loop('motor_low', { bus: 'engine' })]; const pull = Math.max(gas, S ? S.brk * 0.7 : 0), on = v && !v.dead ? 1 : 0; this.rpm = 850 + sp * 90; this.gear = 1;
    this.motor[0].set(on * Math.min(1, sp / 2.5) * (0.028 + 0.12 * pull) * mix(1, 0.75, ins), Math.max(0.05, sp / 20), 2600 + 2500 * pull, 0.05); this.motor[1].set(on * 0.09 * (1 - ss(7, 11, sp)) * (0.5 + 0.5 * Math.min(1, sp / 2)), 0.85 + sp * 0.035, 0, 0.12);
  }
}
