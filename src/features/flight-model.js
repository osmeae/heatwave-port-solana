// How a fixed-wing aircraft flies. Real forces decide where it GOES (lift curve with a soft stall, induced drag, ground effect,
// propeller thrust, wheels on springs); a gentle "helping hand" decides where it POINTS (coordinated turns, automatic trim,
// self-levelling, flare help). Nothing here knows the game or the scene, so tests/flight-node.mjs can fly it in plain Node.
// Body axes: +z nose, +y up, +x LEFT. Rates w: x = nose up, y = nose left, z = roll right. bank > 0 = right wing down.
import { Vector3, Quaternion } from 'three';

const PI = Math.PI, RHO = 1.225, GR = 9.81, D2R = PI / 180;
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const lerp = (a, b, t) => a + (b - a) * t;
const damp = (a, b, k, dt) => b + (a - b) * Math.exp(-k * dt);
const sstep = (a, b, x) => { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };
const wrap = (a) => { a = (a + PI) % (2 * PI); if (a < 0) a += 2 * PI; return a - PI; };
// move x toward t by at most d
const toward = (x, t, d) => (x < t ? Math.min(t, x + d) : Math.max(t, x - d));

// ---------------------------------------------------------------- the two aircraft, as numbers
// turn = the hard turn (A/D held, or the circle far to the side): steepest bank, how fast the nose comes round (rad/s), and how many g a helping hand may add to
// what the wing gives (a fighter at 500 km/h would need twelve seconds to turn round without it); bleed = how hard (m/s2) a turn brakes one that is too fast to turn tightly
// gear/hull points are relative to the centre of gravity, wheels at their loaded (standing) height
export const GULL = {
  id: 'gull', name: 'Gull 200', mass: 950, S: 14.2, span: 10.4, inc: 0.035,
  cl0: 0.2, cla: 4.7, alphaS: 0.3, clFlap: 0.45, cd0: 0.033, cdFlap: 0.085, k: 0.055, cy: 0.5,
  power: 149e3, eta: 0.8, tStatic: 4000, rpmIdle: 750, rpmMax: 2650,
  nMax: 3.9, nMin: -1.2, rollRate: 1.85, vRoll: 38, levelMax: 0.95, turn: { bank: 68 * D2R, rate: 0.47, hand: 1 }, aimBank: 66 * D2R,
  accP: 7, accR: 9, accY: 5, kw: 9, ka: 4.2, kb: 3, slip: 0.2, qRef: 520,
  I: [4200, 2600, 2300], gearH: 1.0, pitchMax: 13 * D2R, tail: false,
  gear: [{ p: [1.25, -1, -0.45], k: 38e3, c: 4400, rest: 0.1, max: 0.24, brake: 1 }, { p: [-1.25, -1, -0.45], k: 38e3, c: 4400, rest: 0.1, max: 0.24, brake: 1 }, { p: [0, -1, 1.9], k: 18.5e3, c: 2900, rest: 0.095, max: 0.19, steer: 1 }],
  hull: [{ n: 'tipL', p: [5.2, 0.25, 0.1], max: 4.5 }, { n: 'tipR', p: [-5.2, 0.25, 0.1], max: 4.5 }, { n: 'tail', p: [0, 0.12, -4.45], max: 6 }, { n: 'belly', p: [0, -0.34, 0.3], max: 7 }, { n: 'cowl', p: [0, -0.32, 2.45], max: 4.5 }, { n: 'prop', p: [0, -0.75, 2.86], max: 4.5 }, { n: 'canopy', p: [0, 1.1, 0.1], max: 2.5 }],
  sinkHard: 4.4, sinkBend: 6.8, sinkCrash: 9.6, ceil: 1000, wheelbase: 2.35, vne: 105,
};
export const KESTREL = {
  id: 'kestrel', name: 'Kestrel S2', mass: 820, S: 10.8, span: 8, inc: 0.012,
  cl0: 0.04, cla: 4.75, alphaS: 0.335, clFlap: 0.25, cd0: 0.0335, cdFlap: 0.07, k: 0.06, cy: 0.75,
  power: 238e3, eta: 0.81, tStatic: 6400, rpmIdle: 800, rpmMax: 2750,
  nMax: 7.2, nMin: -4, rollRate: 4.1, vRoll: 48, levelMax: 1.7, turn: { bank: 74 * D2R, rate: 0.54, hand: 1.2 }, aimBank: 76 * D2R,
  accP: 13, accR: 24, accY: 8, kw: 13, ka: 6, kb: 4, slip: 0.34, qRef: 560,
  I: [3600, 2100, 1700], gearH: 1.12, pitchMax: 11 * D2R, tail: true,
  gear: [{ p: [0.86, -1.12, 0.62], k: 38e3, c: 4300, rest: 0.09, max: 0.22, brake: 1 }, { p: [-0.86, -1.12, 0.62], k: 38e3, c: 4300, rest: 0.09, max: 0.22, brake: 1 }, { p: [0, -0.46, -4.05], k: 22e3, c: 1900, rest: 0.05, max: 0.15, steer: 1 }],
  hull: [{ n: 'tipL', p: [3.95, 0.02, 0.05], max: 4.5 }, { n: 'tipR', p: [-3.95, 0.02, 0.05], max: 4.5 }, { n: 'tail', p: [0, -0.12, -4.2], max: 6 }, { n: 'belly', p: [0, -0.6, 0.3], max: 7 }, { n: 'cowl', p: [0, -0.5, 1.9], max: 4.5 }, { n: 'prop', p: [0, -0.94, 2.42], max: 4.5 }, { n: 'canopy', p: [0, 0.86, -0.7], max: 2.5 }],
  sinkHard: 4.5, sinkBend: 6.9, sinkCrash: 9.6, ceil: 1000, wheelbase: 4.67, vne: 125,
};

// Private jet: a lot of thrust, high speeds, folds its legs away. vf: how much faster everything happens than in the small ones (flaps)
export const LUMEN = {
  id: 'lumen', name: 'Lumen 650', airBrake: 0.17, mass: 5200, S: 24, span: 15, inc: 0.03, jet: true, vT: 178, vf: 1.62, cam: 1.95, fold: true,
  cl0: 0.26, cla: 5, alphaS: 0.3, clFlap: 0.95, cd0: 0.0245, cdFlap: 0.075, k: 0.05, cy: 0.6,
  power: 3e6, eta: 1, tStatic: 27500, rpmIdle: 800, rpmMax: 2700,
  nMax: 4.2, nMin: -1.4, rollRate: 2.1, vRoll: 60, levelMax: 1, turn: { bank: 62 * D2R, rate: 0.34, hand: 2.4 }, aimBank: 66 * D2R,
  accP: 6.5, accR: 9, accY: 4.6, kw: 8, ka: 4, kb: 3, slip: 0.16, qRef: 1300,
  I: [52000, 60000, 26000], gearH: 1.62, pitchMax: 12 * D2R, tail: false,
  gear: [{ p: [1.42, -1.62, -0.9], k: 205e3, c: 23e3, rest: 0.106, max: 0.26, brake: 1 }, { p: [-1.42, -1.62, -0.9], k: 205e3, c: 23e3, rest: 0.106, max: 0.26, brake: 1 }, { p: [0, -1.62, 5.4], k: 92e3, c: 13e3, rest: 0.08, max: 0.2, steer: 1 }],
  hull: [{ n: 'tipL', p: [7.4, -0.3, -2], max: 4.5 }, { n: 'tipR', p: [-7.4, -0.3, -2], max: 4.5 }, { n: 'tail', p: [0, 0.35, -6.7], max: 6 }, { n: 'belly', p: [0, -0.86, 0.3], max: 7 }, { n: 'cowl', p: [0, -0.6, 6.9], max: 4.5 }, { n: 'prop', p: [0, -0.35, 7.6], max: 4.5 }, { n: 'canopy', p: [0, 1.1, 1], max: 2.5 }],
  sinkHard: 4.8, sinkBend: 7.3, sinkCrash: 10, ceil: 1400, wheelbase: 6.3, vne: 175,
};
// Fighter: as much thrust as weight, turns so tightly that the wing tips draw white lines, needs a long runway only for landing
export const RAZOR = {
  id: 'razor', name: 'VX-9 Razorbill', airBrake: 0.32, mass: 8600, S: 28, span: 9.7, inc: 0.02, jet: true, vT: 330, vf: 1.75, cam: 1.72, fold: true, army: true, burner: true,
  cl0: 0.06, cla: 4.3, alphaS: 0.42, clFlap: 1.15, cd0: 0.0235, cdFlap: 0.085, k: 0.095, cy: 0.7,
  power: 9e6, eta: 1, tStatic: 98000, rpmIdle: 900, rpmMax: 2700,
  nMax: 8.6, nMin: -3, lat: 7, rollRate: 4.4, vRoll: 78, levelMax: 1.5, turn: { bank: 75 * D2R, rate: 0.66, hand: 6, bleed: 15 }, aimBank: 80 * D2R,
  accP: 10, accR: 19, accY: 6, kw: 11, ka: 5, kb: 3.6, slip: 0.18, qRef: 1700,
  I: [62000, 70000, 17000], gearH: 1.55, pitchMax: 13 * D2R, tail: false,
  gear: [{ p: [1.3, -1.55, -0.7], k: 332e3, c: 37e3, rest: 0.11, max: 0.28, brake: 1 }, { p: [-1.3, -1.55, -0.7], k: 332e3, c: 37e3, rest: 0.11, max: 0.28, brake: 1 }, { p: [0, -1.55, 4.5], k: 126e3, c: 17.8e3, rest: 0.09, max: 0.22, steer: 1 }],
  hull: [{ n: 'tipL', p: [4.85, 0.05, -2.3], max: 4.5 }, { n: 'tipR', p: [-4.85, 0.05, -2.3], max: 4.5 }, { n: 'tail', p: [0, -0.38, -5.8], max: 6 }, { n: 'belly', p: [0, -1.0, 0.3], max: 7 }, { n: 'cowl', p: [0, -0.2, 7.4], max: 4.5 }, { n: 'prop', p: [0, 0.05, 8.7], max: 4.5 }, { n: 'canopy', p: [0, 1.25, 4], max: 2.5 }],
  sinkHard: 5.4, sinkBend: 8, sinkCrash: 11, ceil: 1800, wheelbase: 5.2, vne: 310,
};
// Two big propellers and a long high wing: slow, strong, lands on a beach
export const PELICAN = {
  id: 'pelican', name: 'Pelican T2', mass: 4200, S: 33.5, span: 16.8, inc: 0.04, vf: 1.1, cam: 1.72,
  cl0: 0.3, cla: 5, alphaS: 0.3, clFlap: 0.75, cd0: 0.044, cdFlap: 0.1, k: 0.05, cy: 0.6,
  power: 98e4, eta: 0.8, tStatic: 19500, rpmIdle: 700, rpmMax: 2100,
  nMax: 3.6, nMin: -1.2, rollRate: 1.35, vRoll: 42, levelMax: 0.8, turn: { bank: 58 * D2R, rate: 0.35, hand: 1.3 }, aimBank: 58 * D2R,
  accP: 5.5, accR: 7, accY: 4.2, kw: 8, ka: 3.8, kb: 2.8, slip: 0.18, qRef: 620,
  I: [40000, 46000, 30000], gearH: 1.72, pitchMax: 13 * D2R, tail: false,
  gear: [{ p: [1.62, -1.72, -0.75], k: 170e3, c: 19e3, rest: 0.104, max: 0.28, brake: 1 }, { p: [-1.62, -1.72, -0.75], k: 170e3, c: 19e3, rest: 0.104, max: 0.28, brake: 1 }, { p: [0, -1.72, 4.27], k: 80e3, c: 12e3, rest: 0.078, max: 0.22, steer: 1 }],
  hull: [{ n: 'tipL', p: [8.3, 1.3, 0.3], max: 4.5 }, { n: 'tipR', p: [-8.3, 1.3, 0.3], max: 4.5 }, { n: 'tail', p: [0, 0.4, -7.2], max: 6 }, { n: 'belly', p: [0, -0.98, 0.3], max: 7 }, { n: 'cowl', p: [0, -0.7, 5.3], max: 4.5 }, { n: 'prop', p: [0, -0.4, 5.7], max: 4.5 }, { n: 'canopy', p: [0, 1.1, 1], max: 2.5 }],
  sinkHard: 5, sinkBend: 7.6, sinkCrash: 10.2, ceil: 1100, wheelbase: 5.02, vne: 120,
};

const _F = new Vector3(), _U = new Vector3(), _L = new Vector3(), _vb = new Vector3(), _vh = new Vector3(), _f = new Vector3(), _ld = new Vector3(), _r = new Vector3(), _vp = new Vector3(),
  _om = new Vector3(), _M = new Vector3(), _n = new Vector3(), _t = new Vector3(), _ax = new Vector3(), _q = new Quaternion();

export class FlightModel {
  constructor(spec) {
    this.S = spec;
    this.pos = new Vector3(); this.vel = new Vector3(); this.q = new Quaternion(); this.w = new Vector3();
    this.ctl = { thr: 0, el: 0, ail: 0, rud: 0, brake: 0 }; // what the pilot asks for
    this.through = false;    // the pilot asks for a whole roll (double tap): then sideways means "roll", otherwise "turn"
    this.landing = false;    // the landing help is at work: flaps out early, and it looks after the speed itself
    this.slow = 0;           // air brakes, 0..1 (the landing help uses them on whoever comes in too fast)
    this.sharp = false;      // the player's own aircraft: turns harder than its wing alone would let it (features/plane.js)
    this.aim = null;         // unit vector "fly there" (mouse steering) or null
    this.helps = true;       // flare help, stall care near the ground, steep-bank stop (off when nobody is on board)
    this.gear = spec.gear.map((g) => ({ ...g, comp: 0, load: 0, on: false, gy: 0 }));
    this.calm();
  }
  // forget everything the last flight left behind
  calm() {
    this.st = { el: 0, ail: 0, rud: 0 }; this.surf = { el: 0, ail: 0, rud: 0, flap: 0 }; this.power = 0; this.engineK = 1;
    this.alpha = this.beta = this.stall = this.buffet = this.wow = this.rough = this.gust = 0; this.n = 1; this.stalled = this.through = false; this.turnK = this.feed = this.airT = this.stallT = this.revT = 0;
    this.gam = this.gamHold = 0; this.slow = 0; this.landing = false; this.steepT = 0; this.dropDir = 1; this.turnSide = 1; this.agl = 99; this.gnd = null; this.probeN = 0; this.steer = 0; this.w.set(0, 0, 0);
    for (const g of this.gear) { g.comp = 0; g.load = 0; g.on = false; }
  }
  // ---- to be filled in by the game
  groundAt() { return { y: 0, nx: 0, ny: 1, nz: 0, water: false }; }
  onTouch() {} onScrape() {} onHard() {} onBend() {} crash() { this.crashed = true; } ditch() { this.crash('water'); }

  // speed (m/s) at which the wing gives up in level flight
  get vs() { const S = this.S, f = this.surf.flap; return Math.sqrt((2 * S.mass * GR) / (RHO * S.S * (S.cl0 + S.clFlap * f + S.cla * (S.alphaS - 0.03 * f) * 0.9))); }
  get vsLand() { const S = this.S; return Math.sqrt((2 * S.mass * GR) / (RHO * S.S * (S.cl0 + S.clFlap + S.cla * (S.alphaS - 0.03) * 0.9))); } // the same with the flaps all the way down
  attitude() {
    const F = _t.set(0, 0, 1).applyQuaternion(this.q), yaw = Math.atan2(F.x, F.z), fy = F.y, U = _t.set(0, 1, 0).applyQuaternion(this.q), uy = U.y, ly = _t.set(1, 0, 0).applyQuaternion(this.q).y;
    return { yaw, pitch: Math.asin(clamp(fy, -1, 1)), bank: Math.atan2(ly, uy), Fy: fy, Uy: uy };
  }
  // lift coefficient: straight line, a rounded top, then it slides down into a flat plate
  CL(a, flap = 0) {
    const S = this.S, c0 = S.cl0 + S.clFlap * flap, as = S.alphaS - 0.03 * flap;
    if (a < 0) { const an = -a, bs = as * 0.85; if (an < bs * 0.85) return c0 + S.cla * a; const y = c0 - S.cla * bs * 0.85, d = (an - bs * 0.85) / bs; return d < 0.3 ? y - S.cla * bs * (d - (d * d) / 0.3) : lerp(y, -Math.sin(2 * Math.min(an, 1.5)) * 0.9, sstep(0.3, 1.1, d)); }
    const x = a / as; if (x < 0.8) return c0 + S.cla * a;
    const y = c0 + S.cla * as * 0.8, d = x - 0.8, top = y + S.cla * as * 0.1; if (d < 0.2) return y + S.cla * as * (d - d * d * 2.5);
    return lerp(top * lerp(1, 0.78, sstep(0.2, 0.55, d)), Math.sin(2 * Math.min(a, 1.5)) * 0.95, sstep(0.6, 1.6, d));
  }
  thrust(V) {
    const S = this.S, p = this.power * this.engineK;
    if (S.jet) { // a jet pushes almost the same at any speed. With the lever closed the air brakes come out by themselves, and braking on the runway turns the thrust round
      const air = p < 0.2 && this.engineOn ? 0.05 * (1 - p / 0.2) * 0.5 * RHO * V * V * S.S : 0, back = this.wow > 0.5 && this.ctl.brake && p < 0.2 ? 0.42 * S.tStatic * sstep(6, 26, V) : 0; return (this.engineOn ? p * S.tStatic * Math.max(0, 1 - Math.max(V, 0) / S.vT) : 0) - air - back;
    }
    if (!this.engineOn || p < 0.01) return -0.022 * 0.5 * RHO * V * V * S.S; // a turning propeller without power brakes a little
    const a = 1 / S.tStatic, b = Math.max(V, 0) / (S.power * S.eta); return p / Math.sqrt(a * a + b * b) - (1 - p) * 0.02 * 0.5 * RHO * V * V * S.S;
  }

  // ground under the body and under each wheel (rays are cheap, but only needed near the ground)
  probe() {
    this.probeN--; const p = this.pos;
    if (!this.gnd || this.agl < 30 || this.probeN <= 0) { this.gnd = this.groundAt(p.x, p.z, p.y + 2); this.probeN = 8; }
    this.agl = Math.max(0, p.y - this.gnd.y - this.S.gearH);
    if (this.agl < 4) for (const g of this.gear) { _r.set(g.p[0], g.p[1], g.p[2]).applyQuaternion(this.q); const h = this.groundAt(p.x + _r.x, p.z + _r.z, p.y + 1.2); g.gy = h.y; g.water = h.water; }
  }

  // one physics step
  fly(dt) {
    const S = this.S, c = this.ctl, st = this.st, sf = this.surf;
    this.probe();
    // engine follows the lever with a little delay
    const pw = this.engineOn ? Math.max(clamp(c.thr, 0, 1), this.feed) : 0; /* feed: more power by itself while a hard turn eats the speed */ this.power = damp(this.power, pw, pw > this.power ? 2 : 3, dt);
    // stick: rate limited, so a key press never kicks
    st.el = toward(st.el, clamp(c.el, -1, 1), dt * (Math.abs(c.el) < Math.abs(st.el) ? 6 : 4.2)); st.ail = toward(st.ail, clamp(c.ail, -1, 1), dt * (Math.abs(c.ail) < Math.abs(st.ail) ? 8 : 5.5)); st.rud = toward(st.rud, clamp(c.rud, -1, 1), dt * 4);
    // flaps look after themselves: some for take-off, all for landing, none for speed
    const V = this.vel.length(), Vc = (V * 3.6) / (S.vf || 1), land = this.power < 0.62 && this.agl < 160 && this.gam < 0.05; const fT = this.landing && this.wow < 0.5 ? (V < 2.2 * this.vsLand ? 1 : 0.4) : this.wow > 0.5 ? (c.thr > 0.3 ? 0.4 : 0) : Vc < 132 && land ? 1 : Vc < 118 ? 0.4 : Vc > 150 || !land ? 0 : sf.flap;
    sf.flap = toward(sf.flap, fT, dt * (this.wow > 0.5 ? 1.4 : this.landing ? 0.8 : 0.45));
    const near = this.agl < 4 + Math.max(0, -this.vel.y) * dt * 3, n = near ? 4 : 1;
    let on = 0; for (let i = 0; i < n; i++) { on = Math.max(on, this.part(dt / n, near)); if (this.crashed) return; }
    this.wow = damp(this.wow, on, on ? 14 : 9, dt); this.airT = on ? 0 : this.airT + dt;
  }

  // a slice of a step; returns 1 while a main wheel carries weight
  part(h, near) {
    const S = this.S, q = this.q, v = this.vel, w = this.w, st = this.st, sf = this.surf, m = S.mass, fl = sf.flap;
    const F = _F.set(0, 0, 1).applyQuaternion(q), U = _U.set(0, 1, 0).applyQuaternion(q), L = _L.set(1, 0, 0).applyQuaternion(q), V = v.length(), qb = 0.5 * RHO * V * V, qS = qb * S.S;
    _q.copy(q).invert(); const vb = _vb.copy(v).applyQuaternion(_q);
    const alpha = V > 0.5 ? Math.atan2(-vb.y, Math.max(vb.z, 0.1)) : 0, beta = V > 0.5 ? Math.atan2(vb.x, Math.max(Math.abs(vb.z), 0.1)) : 0;
    const aw = alpha + S.inc, as = S.alphaS - 0.03 * fl, ax = aw / as, cl = this.CL(aw, fl);
    const stall = V > 6 && this.wow < 0.5 ? sstep(1, 1.2, ax) : 0; this.buffet = V > 8 && this.wow < 0.5 ? sstep(0.8, 1.02, ax) : 0; this.stall = stall; this.stalled = stall > 0.35;
    this.alpha = alpha; this.beta = beta;
    // ---------------- forces
    const f = _f.set(0, 0, 0), hb = clamp((this.agl + S.gearH * 0.9) / S.span, 0.05, 2), ge = ((16 * hb) ** 2) / (1 + (16 * hb) ** 2) * 0.55 + 0.45 * Math.min(1, hb * 1.1 + 0.2), sep = sstep(1.1, 2.2, Math.abs(ax));
    let nz = 0;
    if (V > 0.5) {
      const vh = _vh.copy(v).divideScalar(V), ld = _ld.crossVectors(vh, L); if (ld.lengthSq() > 1e-6) ld.normalize(); // lift: at right angles to the airflow
      const li = qS * cl; nz = li / (m * GR); f.addScaledVector(ld, li);
      f.addScaledVector(vh, -qS * (S.cd0 + S.cdFlap * fl + (S.airBrake || 0.12) * this.slow + S.k * Math.min(1, ge) * cl * cl + 0.13 * stall + 0.07 * sstep(0.8, 1.7, V / S.vne) + sep * 1.1 * Math.sin(aw) ** 2 + 0.55 * beta * beta));
      f.addScaledVector(L, -qS * S.cy * beta);
    }
    this.n = damp(this.n, nz, 12, h);
    const T = this.thrust(V); f.addScaledVector(F, T); f.y -= m * GR; this.T = T; if (this.through && this.helps && f.y < 0 && this.wow < 0.5 && Math.abs(st.el) < 0.05) f.y *= 0.15; // a whole roll costs next to no height
    // ---------------- what the aircraft should do now
    const gam = V > 1 ? Math.asin(clamp(v.y / V, -1, 1)) : 0, cg = Math.cos(gam), Vq = Math.max(V, 8), bank = Math.atan2(L.y, U.y), lev = Math.hypot(L.y, U.y), cb = Math.cos(bank), pitch = Math.asin(clamp(F.y, -1, 1)), psi = Math.atan2(v.x, v.z);
    this.gam = gam;
    const eff = clamp(qb / S.qRef, 0, 1.1), wash = this.power * 0.28 * clamp(1 - V / 45, 0, 1), effP = Math.min(1.1, eff + wash), vsN = this.vs, vr = V / vsN;
    const elU = Math.abs(st.el) > 0.03, aiU = Math.abs(st.ail) > 0.05, ruU = Math.abs(st.rud) > 0.05, low = this.helps ? 1 - sstep(8, 35, this.agl) : 0, auto = this.helps;
    let bankC = 0, need = cg, side = 0, nc; // wanted bank, wanted vertical and sideways pull (in g)
    // a held A or D: a steep, steady turn, never a roll. The bank is as steep as the wing can carry at this speed and the wing tips allow near the ground
    const key = aiU && auto && !this.through, TN = S.turn, most = key || (this.aim && this.sharp) ? this.steepest(cg, qS, fl, as) : 0;
    // climb angle the engine can pay for at a safe speed: hands-off flight never stalls and a dead engine glides
    const drag = qS * (S.cd0 + S.cdFlap * fl + S.k * cl * cl), gE = Math.asin(clamp((T - drag) / (m * GR), -0.4, 0.75)), gLim = gE + (V - (this.landing ? 1.1 : 1.32) * vsN) * (this.landing ? 0.05 : 0.022);
    if (this.aim && auto && !elU && (!aiU || key)) {
      const A = this.aim, gA = clamp(Math.asin(clamp(A.y, -1, 1)), -1.3, 1.25); let e = wrap(psi - Math.atan2(A.x, A.z)); if (Math.abs(e) > 2.6) e = Math.abs(e) * this.turnSide; else this.turnSide = e < 0 ? -1 : 1;
      const wide = Math.hypot(A.x, A.z); e *= sstep(0.05, 0.3, wide); // looking straight up or down has no heading
      const gd = clamp(S.ka * 0.42 * (Math.min(gA, gLim) - gam), -0.95, 0.95); need = clamp(cg + (V * gd) / GR, -0.8, S.nMax * 0.85); this.gamHold = gam;
      if (key) { bankC = st.ail * most; nc = need / Math.max(cb, 0.24); }
      else {
        const lm = this.sharp ? (V * TN.rate) / GR : S.lat || 4, lat = clamp((V * S.ka * 0.24 * e * cg) / GR, -lm, lm), bm = this.sharp ? Math.min(S.aimBank, most) : S.aimBank;
        side = this.sharp ? lat : 0; bankC = clamp(Math.atan2(lat, Math.max(0.3, need)), -bm, bm); nc = need * cb + clamp(lat, -Math.abs(need) * 2.4 - 0.4, Math.abs(need) * 2.4 + 0.4) * Math.sin(bank);
      }
    } else {
      // no aim: keep the present climb or descent, and let it settle slowly toward level flight
      if (this.wow > 0.5) this.gamHold = this.power > 0.6 ? 0.13 : gam; else if (elU) this.gamHold = gam; else this.gamHold = damp(this.gamHold, 0, this.gamHold < 0 ? 0.42 : 0.075, h);
      let gT = Math.min(this.gamHold, gLim); if (!auto) gT = -0.3; const gd = clamp(1.5 * (gT - gam), -0.4, 0.5);
      need = cg + (elU ? 0 : (V * gd) / GR); const k = sstep(0.15, 0.42, cb); nc = k * (need / Math.max(cb, 0.33)) + (1 - k) * need * cb;
      bankC = auto ? -st.rud * 0.24 : 0.7 * this.dropDir; if (key) { bankC = st.ail * most; nc = need / Math.max(cb, 0.24); }
    }
    if (key) side = (st.ail * Math.abs(st.ail) * V * TN.rate) / GR;
    this.hand(h, f, side, need, bank, bankC, V, vsN, this.ctl.thr);
    // soft ceiling
    if (this.pos.y > S.ceil && nc > 0 && gam > -0.02) nc = lerp(nc, Math.min(nc, 0.75), clamp((this.pos.y - S.ceil) / 60, 0, 1));
    let aMax = as * 0.88;
    if (elU && key) { need = cg + st.el * (st.el > 0 ? 1.2 : 0.55); nc = Math.min(need / Math.max(cb, 0.24), S.nMax); aMax = as * 0.93; } // nose keys in a hard turn: climb or dive in it, and neither stall nor turn outwards
    else if (elU) { nc = st.el > 0 ? lerp(nc, Math.max(nc, S.nMax), st.el) : lerp(nc, Math.min(nc, S.nMin), -st.el); if (st.el > 0) aMax = as * lerp(0.88, lerp(1.17, 0.94, low), sstep(0.35, 1, st.el)); }
    // flare help: over land, wings level, slow the descent as the ground comes up (pushing the stick turns it off)
    if (low > 0 && this.gnd && !this.gnd.water && this.agl < 9 && !this.noFlare && st.el > -0.25 && Math.abs(bank) < 0.5 && this.wow < 0.5 && v.y < 0) {
      const vT = -(0.55 + 0.34 * this.agl), nf = (1 + clamp((vT - v.y) * 1.5, 0, 9) / GR) / Math.max(cb, 0.5); if (v.y < vT && nf > nc) { nc = nf; aMax = Math.max(aMax, as * 0.93); this.flare = 0.3; }
    }
    this.flare = Math.max(0, (this.flare || 0) - h);
    const aC = clamp(((nc * m * GR) / (qS + 60) - S.cl0 - S.clFlap * fl) / S.cla, -as * 0.72, aMax);
    // ---- pitch rate: follow the flight path plus close the gap in angle of attack
    const pathUp = f.dot(U) / (m * Vq), fade = sstep(0.4, 0.85, vr), aS = clamp(V / (vsN * 1.25), 0.4, 1.15);
    let wx = pathUp + S.ka * aS * (aC - aw) - stall * (0.2 + 0.25 * Math.sin(this.stallT * 2.6) * clamp(this.stallT, 0, 1)); wx = lerp(-0.7 * lev * Math.sign(vb.z || 1), wx, fade);
    // ---- roll rate
    const steep = Math.abs(st.el) > 0.25 && (lev < 0.6 || U.y < 0.25); this.steepT = steep ? 0.25 : Math.max(0, this.steepT - h);
    let wz;
    if (aiU && !key) {
      wz = st.ail * S.rollRate * clamp(V / S.vRoll, 0.4, 1);
    } else {
      const mx = key ? S.rollRate : this.aim ? S.rollRate * 0.92 : S.levelMax * 1.3; wz = clamp((this.aim || key ? 3.4 : 2.4) * wrap(bankC - bank), -mx, mx) * sstep(0.1, 0.5, lev);
      if (this.steepT > 0 && !aiU) wz = 0;
    }
    if (Math.abs(st.ail) < 0.08) this.through = false;
    this.stallT = stall > 0.3 ? this.stallT + h : Math.max(0, this.stallT - h * 2); if (this.stallT > 0 && this.stallT <= h * 1.01) this.dropDir = Math.abs(bank) > 0.06 ? Math.sign(bank) : this.gust > 0 ? 1 : -1;
    if (stall > 0) wz = wz * (1 - 0.45 * stall) + this.dropDir * stall * 0.5 * Math.cos(this.stallT * 2.1) * clamp(this.stallT * 1.5, 0, 1);
    this.gust = Math.sin((this.pos.x + this.pos.z * 1.7) * 0.05);
    // ---- yaw: the automatic rudder keeps the nose in the airflow, the pedals push it out
    let wy = f.dot(L) / (m * Vq) + S.kb * aS * (beta + st.rud * S.slip) * fade;
    const wow = this.wow;
    if (wow > 0.02) {
      // rolling on the wheels: nose stays down until there is speed, then a light pull (or patience) lifts it
      const tT = S.tail ? (vr > 1.12 ? 5.5 * D2R : vr > 0.42 ? 0.5 * D2R : null) : vr > 1.17 && this.power > 0.45 ? 6 * D2R : null, lim = S.pitchMax - (S.tail ? 0 : 0);
      let gx = elU ? st.el * 0.55 : tT == null ? (S.tail || this.gear[2].on ? 0 : -0.14) : clamp(1.6 * (tT - pitch), -0.35, 0.16); gx = Math.min(gx, 4 * (lim - pitch)); wx = lerp(wx, gx, wow); wz = lerp(wz, clamp(-1.5 * bank, -0.5, 0.5), wow);
    }
    // ---------------- turn it, with limits set by the airflow over the tail
    const aP = S.accP * effP, aR = S.accR * eff, aY = S.accY * effP; let dx = clamp((wx - w.x) * S.kw, -aP, aP), dz = clamp((wz - w.z) * S.kw * 1.1, -aR, aR), dy = clamp((wy - w.y) * S.kw, -aY, aY);
    const cmdAil = clamp(dz / (S.rollRate * S.kw) + wz / S.rollRate * 0.55, -1, 1), kS = Math.min(1, h * 9);
    sf.ail += (cmdAil - sf.ail) * kS; sf.el += (clamp(st.el * 0.72 + dx * 0.05 + (aC - 0.05) * 0.5 * fade, -1, 1) - sf.el) * kS; sf.rud += (clamp(st.rud * 0.85 + dy * 0.08 + (wow > 0.5 ? 0 : -beta * 1.2), -1, 1) - sf.rud) * kS;
    let main = 0;
    if (near) {
      main = this.contacts(h, f, F, U, L, V); if (this.crashed) return 0; const Mb = _M.applyQuaternion(_q); dx -= Mb.x / S.I[0]; dz += Mb.z / S.I[2]; dy += Mb.y / S.I[1];
      if (main) dy += clamp((this.yawC - w.y) * 9, -5, 5) - clamp((wy - w.y) * S.kw, -aY, aY) * 0.9;
    } else for (const g of this.gear) { g.comp = damp(g.comp, 0, 10, h); g.on = false; g.load = 0; }
    v.addScaledVector(f, h / m); this.pos.addScaledVector(v, h);
    w.x = clamp(w.x + dx * h, -3.5, 3.5); w.y = clamp(w.y + dy * h, -2.5, 2.5); w.z = clamp(w.z + dz * h, -6, 6);
    const r = _ax.set(-w.x, w.y, w.z), an = r.length(); if (an > 1e-7) q.multiply(_q.setFromAxisAngle(r.divideScalar(an), an * h)).normalize();
    return main;
  }

  // the steepest bank that still holds the height: what the wing can lift at this speed, and room for the wing tip near the ground
  steepest(cg, qS, fl, as) {
    const S = this.S, nA = (qS * (S.cl0 + S.clFlap * fl + S.cla * as * 0.8)) / (S.mass * GR), T = S.turn; if (nA < 1.02) return 0.12;
    return Math.max(0.12, Math.min(T.bank, Math.acos(clamp(cg / Math.min(nA * 0.96, S.nMax), 0, 1)), Math.asin(clamp((this.agl * 0.8 + 0.7) / (S.span / 2), 0, 1))));
  }
  // the helping hand of a hard turn: side = wanted sideways pull in g (right is plus). What the banked wing does not give is added, but only as far as the
  // aircraft really leans that way; and the engine gets more power by itself, so that a long turn never ends in a stall
  hand(h, f, side, need, bank, bankC, V, vsN, thr) {
    const S = this.S, T = S.turn, v = this.vel, s = Math.sign(side), lean = side ? sstep(0.25, 0.85, (bank * s) / Math.max(0.2, Math.abs(bankC))) : 0, hard = side && this.wow < 0.5 ? lean * sstep(0.5, 1.4, Math.abs(side)) : 0;
    this.turnK = damp(this.turnK, hard, hard > this.turnK ? 8 : 5, h); this.feed = this.turnK > 0.15 && thr > 0.1 ? this.turnK * clamp((2.05 * vsN - V) / (0.35 * vsN), 0, 1) : this.turnK > 0.15 ? this.turnK * clamp((1.45 * vsN - V) / (0.12 * vsN), 0, 1) * 0.8 : 0;
    if (T.bleed && this.turnK > 0.1) f.addScaledVector(v, (-S.mass * T.bleed * this.turnK * sstep(2.4, 3.6, V / vsN)) / V);
    if (!hard) return; const x = clamp(Math.abs(side) - need * Math.tan(clamp(bank * s, 0, 1.4)), 0, T.hand) * lean; if (x <= 0) return;
    const F = S.mass * GR * x * s, l = Math.hypot(v.x, v.z) || 1; f.x -= (v.z / l) * F; f.z += (v.x / l) * F;
  }

  // wheels on springs, and the rest of the airframe if it gets that far. Adds forces to f, leaves the turning moment in _M
  contacts(h, f, F, U, L, V) {
    const S = this.S, v = this.vel, w = this.w, gd = this.gnd, n = _n.set(gd.nx, gd.ny, gd.nz), M = _M.set(0, 0, 0), c = this.ctl; let load = 0, main = 0, sink = 0, first = -1;
    _om.set(-w.x, w.y, w.z).applyQuaternion(this.q);
    const fwd = _t.copy(F).addScaledVector(n, -F.dot(n)); if (fwd.lengthSq() < 1e-4) fwd.set(0, 0, 1); fwd.normalize(); const u = v.dot(fwd);
    let brakeF = 0;
    for (let i = 0; i < this.gear.length; i++) {
      const g = this.gear[i], bent = g.bent ? 0.32 : 0; _r.set(g.p[0], g.p[1] - g.rest + bent, g.p[2]).applyQuaternion(this.q); const gap = this.pos.y + _r.y - g.gy;
      if (gap >= 0 || U.y < 0.2 || g.water) { g.comp = damp(g.comp, 0, 14, h); g.load = 0; g.on = false; continue; }
      const cp = -gap, cv = -(_vp.crossVectors(_om, _r).add(v).dot(n)); let N = g.k * Math.min(cp, g.max) + (cv > 0 ? g.c : g.c * 1.5) * cv; if (cp > g.max) N += (cp - g.max) * g.k * 5; N = clamp(N, 0, 14e4);
      if (!g.on && this.airT > 0.35) { sink = Math.max(sink, cv); first = i; } g.on = true; g.comp = cp; g.load = N; load += N; if (g.brake) main = 1;
      f.addScaledVector(n, N); M.add(_vp.crossVectors(_r, _ax.copy(n).multiplyScalar(N)));
      const mu = (gd.rough ? 0.055 : 0.022) + (g.bent ? 0.3 : 0) + (g.brake ? c.brake * (S.tail ? 0.5 : 0.78) : 0), fr = -mu * N * clamp(u / 0.35, -1, 1); brakeF += fr; f.addScaledVector(fwd, fr);
      // braking tips the nose down, but never over
      M.add(_vp.crossVectors(_r, _ax.copy(fwd).multiplyScalar(fr * (S.tail ? 0.12 : 0.55))));
    }
    if (first >= 0) {
      this.touchSink = sink; this.onTouch(first, sink, V);
      if (sink > S.sinkCrash) { this.crash('impact'); return 0; } if (sink > S.sinkBend) { const g = this.gear[first]; if (!g.bent) { g.bent = true; this.onBend(first, sink); } } else if (sink > S.sinkHard) this.onHard(sink);
    }
    if (load > 0) {
      // tyres do not slide sideways, and the steering wheel turns the nose
      const side = _ld.crossVectors(n, fwd), vs = v.dot(side); f.addScaledVector(side, -clamp(vs * S.mass * 5, -0.85 * load, 0.85 * load));
      const au = Math.abs(u); this.steer = damp(this.steer, this.st.rud * lerp(0.62, 0.035, sstep(2, 26, au)), 9, h); const align = au > 4 ? clamp((vs / au) * 2.2, -0.5, 0.5) : 0;
      this.yawC = (u / S.wheelbase) * Math.tan(this.steer) + align; if (au < 0.12 && c.thr < 0.05 && c.brake) { v.x *= 0.8; v.z *= 0.8; }
      // slow push back when the throttle is closed and the pilot keeps pulling it
      if (this.revT > 0.5 && u > -2) f.addScaledVector(fwd, -S.mass * 1.1); this.gNow = gd;
    } else this.yawC = w.y;
    this.rough = damp(this.rough, load > 0 ? clamp(V / 30, 0, 1) * (gd.rough ? 1 : 0.45) : 0, 8, h);
    // the airframe itself
    let hit = null, hs = 0;
    for (const e of S.hull) {
      if (e.n === 'prop' && !this.engineOn) continue; _r.set(e.p[0], e.p[1], e.p[2]).applyQuaternion(this.q); const gap = this.pos.y + _r.y - gd.y - ((_r.x) * n.x + (_r.z) * n.z) * -1; if (gap >= 0) continue;
      _vp.crossVectors(_om, _r).add(v); const cv = -_vp.dot(n);
      if (gd.water) { this.ditch(e.n, cv, V); return 0; }
      if (cv > e.max || (e.n === 'canopy' && V > 12)) { this.crash(e.n); return 0; }
      const N = clamp(-gap * 9e4 + cv * 7e3, 0, 9e4); f.addScaledVector(n, N); M.add(_ax.crossVectors(_r, _ld.copy(n).multiplyScalar(N)));
      const tv = _vp.addScaledVector(n, cv), sp = tv.length(); if (sp > 0.1) { const fr = Math.min(0.42 * N, sp * S.mass * 0.5); f.addScaledVector(tv, -fr / sp); M.add(_ax.crossVectors(_r, _ld.copy(tv).multiplyScalar((-fr / sp) * 0.35))); }
      if (sp >= hs) { hs = sp; hit = e; }
    }
    if (hit) { this.onScrape(hit, hs, h); if (hit.n === 'belly') main = main || (V < 3 ? 1 : 0); }
    return main;
  }
}

export const flightMath = { clamp, lerp, damp, sstep, wrap, toward, D2R, PI };
