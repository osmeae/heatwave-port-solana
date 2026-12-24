// The boat you steer: engine with its exhaust at the waterline, water rushing past the hull, spray, horn. features/boats.js says how it goes.
import { clamp, db } from './dsp.js';
import { ENGINES } from './engines.js';
import { EngineCore } from './carvoice.js';

export class BoatVoice {
  constructor(mx) { this.mx = mx; this.core = null; this.kind = ''; this.rpm = 0; this.gas = 0; this.quiet = 0; const L = (n, o) => mx.loop(n, { bus: 'engine', ...o }); this.hull = L('surf', { filter: true }); this.spray = L('wetroad'); this.wind = L('wind', { filter: true }); this.horn = L('horn_big', { filter: true, send: 0.3 }); }
  // b: null, or { hz: engine range from boats.js (big boats turn slowly), thr 0-1, speed, max, wet 0-1 (hull in the water), plane 0-1, horn }
  update(dt, b) {
    const mx = this.mx; if (!b) { for (const l of [this.hull, this.spray, this.wind, this.horn]) l.set(0, 1, 0, 0.12); if (this.core) { this.rpm *= Math.exp(-dt * 2.5); this.core.run(Math.max(90, this.rpm), 0); mx.set(this.core.out.gain, this.rpm > 150 ? 0.05 : 0, 0.15); if ((this.quiet += dt) > 2) { this.core.end(); this.core = null; this.kind = ''; } } return; }
    this.quiet = 0; const e = b.hz[1] < 120 ? 'heavy' : b.hz[1] < 190 ? 'vee' : 'four', E = ENGINES[e], sn = clamp(b.speed / b.max, 0, 1), t = b.thr; if (!this.core || this.kind !== e) { const set = mx.bank.engine(e); if (set) { if (this.core) this.core.end(); this.core = new EngineCore(mx, set); this.kind = e; this.rpm = E.idle * 0.6; } }
    const air = b.wet < 0.6 ? 0.3 * t : 0, want = E.idle + clamp(0.06 + 0.5 * t + 0.4 * sn + air, 0, 1) * (E.red * 0.86 - E.idle); this.rpm += (want - this.rpm) * (1 - Math.exp(-dt * (air ? 9 : 3.5))); this.gas += (t - this.gas) * (1 - Math.exp(-dt * 8)); const C = this.core;
    if (C) { const rel = (this.rpm - E.idle) / (E.red - E.idle), wob = 1 + 0.012 * Math.sin((this.w = (this.w || 0) + dt) * 7) * (1 - sn); C.run(this.rpm * wob * (e === 'four' ? 1.08 : 0.94), this.gas * 0.9); mx.set(C.out.gain, db(-15 + 8 * rel + 5 * this.gas) * (b.wet > 0.5 ? 1 : 1.35), 0.06); mx.set(C.exL.frequency, 700 + 2600 * rel + (b.wet > 0.5 ? 0 : 2500), 0.08); mx.set(C.bayL.frequency, 3500 + 2500 * this.gas, 0.1); mx.set(C.bayG.gain, 0.55, 0.1); mx.set(C.echo.gain, 0.05, 0.2); }
    const w = b.wet > 0.5 ? 1 : 0.15; this.hull.set((0.05 + 0.42 * Math.pow(sn, 1.1)) * w, 0.9 + 0.5 * sn, 1600 + 5200 * sn, 0.12); this.spray.set(0.2 * sn * b.plane * w, 0.8 + 0.3 * sn, 0, 0.12); this.wind.set(Math.min(0.5, (b.speed / 34) ** 2 * 0.4), 0.9 + 0.3 * sn, 500 + b.speed * 38, 0.15); this.horn.set(b.horn ? 0.4 : 0, 0.52, 3000, b.horn ? 0.02 : 0.05);
  }
}
