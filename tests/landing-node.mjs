// A clumsy pilot lands, over and over, in plain Node (seconds, no browser):  node tests/landing-node.mjs [n=30] [gull,kestrel,pelican,lumen,razor] [mouse,keys] [help=0] [fun] [say]
// He reacts after 0.3 s, corrects late and by the wrong amount, starts 20 degrees and up to 250 m off, much too fast, closes the throttle at some point, pulls up a
// little or not at all, brakes late. Counts how often the aircraft stands on the airfield afterwards, whole. "fun": does the landing help keep out of the way?
import { Vector3 } from 'three';
const arg = (k, d) => { const a = process.argv.slice(2).find((x) => x.startsWith(k + '=')); return a ? a.slice(k.length + 1) : d; }, has = (k) => process.argv.includes(k), pick = (all) => { const l = process.argv.slice(2).flatMap((x) => x.split(',')).filter((x) => all.includes(x)); return l.length ? l : all; };
const MODEL = arg('model', '../src/features/flight-model.js'), STEER = arg('steer', '../src/features/flight-steer.js'), HELP = arg('help', '../src/features/landing-help.js');
const M = await import(MODEL), { steerPlane, newSteer } = await import(STEER), L = HELP === '0' ? null : await import(HELP), { clamp, damp, wrap, D2R } = M.flightMath, N = +arg('n', 30), H = 1 / 60;
let seed = 1; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }, u = (a, b) => a + (b - a) * rnd(), deg = (r) => (r * 180) / Math.PI;
// the airfield: runway along +z from 0 to 620 m, 45 m wide, paved 40 m further, grass beside it, the sea 90 m before it, a fence 46 m behind it
const STRIP = { x: 0, z: 0, yaw: 0, len: 620, w: 45 };
class Rig extends M.FlightModel {
  constructor(S) { super(S); this.health = 100; this.mode = 'air'; this.sharp = true; this.ev = []; this.water = { y: -0.6, nx: 0, ny: 1, nz: 0, water: true }; this.land = { y: 0, nx: 0, ny: 1, nz: 0, water: false, rough: false }; }
  groundAt(x, z) { if (z < -90) return this.water; this.land.rough = Math.abs(x) > 22.5 || z < -40 || z > 660; return this.land; }
  onTouch(i, s, v) { this.landT = 0; this.ev.push(`touch ${s.toFixed(1)}`); } onHard(s) { this.health -= (s - this.S.sinkHard) * 14; this.ev.push('hard ' + s.toFixed(1)); } onBend(i, s) { this.health -= 26; this.bent = true; this.ev.push('bent ' + s.toFixed(1)); }
  onScrape(e, sp, h) { if (sp < 1) return; if (e.n === 'prop') { this.engineOn = false; this.health -= 20; this.ev.push('prop'); } this.health -= sp * h * 1.1; if (this.health <= 0) this.crash('scrape'); }
  crash(w) { this.crashed = true; this.why = w; } ditch() { this.crash('sea'); }
  step(h) { this.fly(h); if (!this.crashed) this.mode = this.wow > 0.5 || this.gear.some((e) => e.brake && e.on) ? 'ground' : 'air'; }
}
function approach(S, mouse, k) {
  seed = 7919 * (k + 1) + S.mass; for (let i = 0; i < 5; i++) rnd(); const p = new Rig(S), C = newSteer(), HL = L && L.newHelp(), I = { ail: 0, el: 0, rud: 0, tap: '', mx: 0, my: 0, lx: 0, ly: 0, stick: null, hold: false, mouse, inv: 1, back: null }, vs = p.vs, big = S.mass > 3000 ? 1.35 : 1;
  const D = u(1300, 2000) * big, x0 = u(-250, 250), y0 = u(90, 180) * big, head = Math.atan2(-x0, D) + u(-20, 20) * D2R, v0 = vs * u(1.55, 1.95); p.pos.set(x0, y0 + S.gearH, -D); p.q.set(0, Math.sin(head / 2), 0, Math.cos(head / 2)); p.vel.set(Math.sin(head) * v0, 0, Math.cos(head) * v0); p.engineOn = true; p.ctl.thr = p.power = 0.62; p.airT = 9; p.wow = 0;
  const P = { think: 0, wx: 0, wy: 0, cutAt: u(500, 1200) * big, lever: u(0, 0.25), flareAt: u(3, 11), flare: rnd() < 0.75 ? u(0, 4) * D2R : null, brakeT: u(0.5, 1.3), bias: u(-40, 160), see: [], ail: 0, el: 0, slowT: 0, thr: 0 };
  let t = 0, td = null, dt = 1 / 60, tap = 0, helped = 0; const note = (x) => { if (has('say')) console.log(`   ${t.toFixed(1)} s z ${p.pos.z.toFixed(0)} x ${p.pos.x.toFixed(0)} h ${p.agl.toFixed(0)} v ${(p.vel.length() * 3.6).toFixed(0)} ${x}`); };
  while (t < 170 && !p.crashed) {
    t += dt; const v = p.vel.length(), onG = p.mode === 'ground'; if (onG && td === null) { td = t; note('touch down, sink ' + (p.touchSink || 0).toFixed(1)); } if (td !== null && v < 0.6) break;
    // what he saw 0.3 s ago
    P.see.push({ x: p.pos.x, y: p.pos.y - S.gearH, z: p.pos.z, h: Math.atan2(p.vel.x, p.vel.z), g: Math.asin(clamp(p.vel.y / Math.max(v, 1), -1, 1)), v, onG, yaw: p.attitude().yaw }); const E = P.see.length > 18 ? P.see.shift() : P.see[0];
    const far = -E.z, tz = far > 300 ? 60 + P.bias : 620, dz = Math.max(30, tz - E.z), wantH = Math.atan2(-E.x, dz), low = far < 60 || E.y < P.flareAt, dn = Math.atan2(E.y, Math.max(40, 60 + P.bias - E.z)); let wantP = dn < 2.2 * D2R && far > 200 ? 0 : -clamp(dn, 0, 13 * D2R); if (low) wantP = E.y < P.flareAt ? (P.flare ?? wantP) : Math.max(wantP, -5 * D2R);
    I.mx = I.my = 0; I.tap = ''; let el = 0, ail = 0;
    if (!E.onG) {
      if (mouse) { // looks, decides, moves the circle there, not quite far enough or too far
        if ((P.think -= dt) <= 0) { P.think = u(0.4, 1.1); const ex = wrap(wantH - wrap(C.yaw)), ey = wantP - C.pitch; P.wx = Math.abs(ex) > 2 * D2R ? ex * u(0.7, 1.3) + u(-1, 1) * D2R : 0; P.wy = Math.abs(ey) > 1.2 * D2R || low ? ey * u(0.7, 1.3) + u(-0.7, 0.7) * D2R : 0; }
        const s = 1.4 * dt, mx = clamp(P.wx, -s, s), my = clamp(P.wy, -s, s); I.mx = -mx; I.my = -my; P.wx -= mx; P.wy -= my;
      } else { // keys: a press as long as the error looks big, then he waits and looks again
        if ((P.think -= dt) <= 0) { P.think = u(0.6, 1.2); const ex = wrap(wantH - E.h), ey = wantP - E.g; P.ail = -Math.sign(ex); P.wx = Math.abs(ex) > 3 * D2R ? clamp(Math.abs(deg(ex)) / S.turn_, 0.08, 1.6) * u(0.7, 1.3) : 0; P.el = Math.sign(ey); P.wy = Math.abs(ey) > 1.5 * D2R ? clamp(Math.abs(deg(ey)) * 0.035, 0.06, 0.5) * u(0.7, 1.3) : 0; }
        if ((P.wx -= dt) > 0) { ail = P.ail; P.think = Math.max(P.think, 0.35); } if ((P.wy -= dt) > 0) el = P.el;
      }
    } else if (p.mode === 'ground') { const ex = wrap(Math.atan2(-E.x, Math.max(120, 620 - E.z)) - E.yaw); if (P.ail ? ex * -P.ail < 1.5 * D2R : Math.abs(ex) > 4 * D2R) P.ail = P.ail ? 0 : -Math.sign(ex); ail = P.ail; }
    if (ail && ail !== I.ail) I.tap = ail > 0 ? 'd' : 'a'; I.ail = ail; I.el = el;
    // the lever: S from some distance on, a little W when it says "too slow"
    let th = 0; if (td === null && far < P.cutAt && p.ctl.thr > P.lever && P.slowT <= 0) th = -1; if (td !== null && p.ctl.thr > 0) th = -1; if (td === null && E.v < p.vs * 1.12 && E.y > 12) P.slowT = 0.6; if ((P.slowT -= dt) > 0) th = 1;
    p.ctl.thr = clamp(p.ctl.thr + th * dt * 0.62, 0, 1); p.ctl.brake = td !== null && t > td + P.brakeT ? 1 : 0; steerPlane(C, p, dt, I); C.on = true;
    if (L) { L.landingHelp(HL, C, p, dt, { strips: [STRIP], th, I }); if (HL.on) helped += dt; if (HL.said && HL.said !== P.said) { P.said = HL.said; note(HL.said); } }
    if (has('trace') && Math.floor(t) !== Math.floor(t - dt)) note(`${HL && HL.on ? 'ON ' : '-- '} high ${HL.high.toFixed(1)} off ${HL.off.toFixed(0)} path ${deg(p.gam).toFixed(1)} circle ${deg(C.pitch).toFixed(1)}/${deg(C.yaw).toFixed(0)} bank ${deg(p.attitude().bank).toFixed(0)} thr ${p.ctl.thr.toFixed(2)} slow ${p.slow.toFixed(1)} flap ${p.surf.flap.toFixed(1)} ax ${((p.alpha + S.inc) / S.alphaS).toFixed(2)} ${HL.words}`);
    p.step(H);
  }
  const x = p.pos.x, z = p.pos.z, on = Math.abs(x) < 45 && z > -90 && z < 700, why = p.crashed ? 'crash ' + p.why : td === null ? 'never landed' : p.bent ? 'gear bent' : p.health < 80 ? 'damaged' : !on ? (z >= 700 ? 'ran off the end' : Math.abs(x) >= 45 ? 'off to the side' : 'short') : Math.abs(x) > 24 || z > 665 ? 'grass' : 'runway';
  note(`${why} x ${x.toFixed(0)} z ${z.toFixed(0)} ${p.ev.join(' ')}`); return { ok: why === 'runway' || why === 'grass', why, sink: p.touchSink || 0, hp: p.health, x, z, t, helped: helped / t };
}
// ---------- he does not want to land: the help must stay away, or let go at once
function fun(name, S, set, act, judge, sec = 14) {
  const p = new Rig(S), C = newSteer(), HL = L.newHelp(), I = { ail: 0, el: 0, rud: 0, tap: '', mx: 0, my: 0, lx: 0, ly: 0, stick: null, hold: false, mouse: true, inv: 1, back: null }, o = { z: -900, x: 0, h: 60, v: 1.9, thr: 0.7, head: 0, down: 0, ...set }; p.pos.set(o.x, o.h + S.gearH, o.z); const v = o.v * p.vs, g = -o.down * D2R; p.q.set(0, Math.sin(o.head / 2), 0, Math.cos(o.head / 2)); p.vel.set(Math.sin(o.head) * Math.cos(g) * v, Math.sin(g) * v, Math.cos(o.head) * Math.cos(g) * v); p.engineOn = true; p.ctl.thr = p.power = o.thr; p.airT = 9; const R = { on: 0, t0: null, y0: p.pos.y, off: null, p, C, HL, lo: 1e9 };
  if (o.down) { C.on = true; C.yaw = C.fy = C.hy = o.head; C.pitch = g; } for (let t = 0; t < sec && !p.crashed; t += H) { I.mx = I.my = I.ail = I.el = 0; I.tap = ''; const th = act(I, t, R) || 0; p.ctl.thr = clamp(p.ctl.thr + th * H * 0.62, 0, 1); p.ctl.brake = 0; steerPlane(C, p, H, I); C.on = true; L.landingHelp(HL, C, p, H, { strips: [STRIP], th, I }); if (HL.on) { R.on += H; R.t0 ??= t; R.off = null; } else if (R.t0 !== null) R.off ??= t; p.step(H); R.lo = Math.min(R.lo, p.agl); }
  const [good, text] = judge(R); console.log(`${good && !p.crashed ? 'ok  ' : 'FAIL'} ${S.id}, ${name}: ${text}${p.crashed ? ', CRASHED ' + p.why : ''}`);
}
if (has('fun')) for (const S of [M.GULL, M.KESTREL, M.PELICAN, M.LUMEN, M.RAZOR]) {
  const off = (r) => [r.on === 0, `help on for ${r.on.toFixed(1)} s, lowest ${r.lo.toFixed(0)} m`], big = S.mass > 3000 ? 2 : 1;
  fun('over the runway at 100 m', S, { h: 100 }, () => 0, off); fun('low along the runway for fun', S, { h: 9, z: -200, thr: 0.85 }, () => 0, off, 9); fun('diving at the runway with power, then along it', S, { h: 90, z: -900 * big, down: 5, thr: 0.9 }, (I, t, r) => { if (r.p.agl < 25 && r.C.pitch < 0) I.my = -0.02; }, off);
  fun('across the runway', S, { h: 40, z: -300, x: -500, head: 0.9, thr: 0.5, down: 2 }, () => 0, off, 8);
  fun('dead engine, 1100 m before the runway', S, { h: 105 * big, z: -1000 * big, x: 40, thr: 0.5, v: 1.6, sec: 1 }, (I, t, r) => { r.p.engineOn = false; if (r.p.mode === 'ground') r.t0 ??= t; return t < 0.3 ? -1 : 0; }, (r) => [r.p.mode === 'ground' && r.p.health > 85 && Math.abs(r.p.pos.x) < 24 && r.p.pos.z > -90 && r.p.pos.z < 660, `${r.p.mode} at ${r.p.pos.z.toFixed(0)} m, ${r.p.pos.x.toFixed(0)} m beside the middle, touched with ${(r.p.touchSink || 0).toFixed(1)} m/s, health ${r.p.health.toFixed(0)}`], 70);
  // in the help's hands, then he changes his mind
  const come = { h: 70 * big, z: -1000 * big, x: 30, down: 3, thr: 0.5, v: 1.6 }, let_go = (r) => [r.t0 !== null && r.t0 < 2 && r.off !== null && r.off < 4.6, `on after ${r.t0?.toFixed(1)} s, his move at 3.5 s, let go at ${r.off?.toFixed(1)} s, lowest ${r.lo.toFixed(0)} m, then ${(r.p.vel.length() * 3.6).toFixed(0)} km/h, ${r.p.agl.toFixed(0)} m, path ${deg(r.p.gam).toFixed(0)}`];
  fun('W: he flies on', S, come, (I, t) => (t < 0.3 ? -1 : t > 3.5 ? 1 : 0), (r) => { const q = let_go(r); return [q[0] && r.p.vel.length() > r.p.vs * 1.2 && r.lo > 15, q[1]]; }, 16); fun('A held: he turns away', S, come, (I, t) => { if (t > 3.5) I.ail = -1; return t < 0.3 ? -1 : t > 6 ? 1 : 0; }, let_go, 9); fun('mouse to the side', S, come, (I, t) => { if (t > 3.5 && t < 3.8) I.mx = 0.03; return t < 0.3 ? -1 : t > 5 ? 1 : 0; }, let_go, 6); fun('nose up', S, come, (I, t) => { if (t > 3.5 && t < 4.3) I.el = 1; return t < 0.3 ? -1 : t > 5 ? 1 : 0; }, let_go, 6);
}
if (!has('fun')) { let all = 0, good = 0; for (const id of pick(['gull', 'kestrel', 'pelican', 'lumen', 'razor'])) for (const st of pick(['mouse', 'keys'])) {
  const S = { ...M[id.toUpperCase()], turn_: { gull: 22, kestrel: 28, pelican: 16, lumen: 14, razor: 26 }[id] }, r = []; for (let k = 0; k < N; k++) r.push(approach(S, st === 'mouse', k)); const g = r.filter((q) => q.ok), c = {}; for (const q of r) c[q.why] = (c[q.why] || 0) + 1; all += N; good += g.length;
  console.log(`${id.padEnd(8)} ${st.padEnd(6)} safe ${String(g.length).padStart(3)} of ${N} (${Math.round((g.length / N) * 100)} %)  ${Object.entries(c).map(([a, b]) => `${a} ${b}`).join(', ')}  | sink at touch-down ${(g.reduce((a, q) => a + q.sink, 0) / (g.length || 1)).toFixed(1)}`);
} console.log(`ALL ${good} of ${all} (${Math.round((good / all) * 100)} %)`); }
