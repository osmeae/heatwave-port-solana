// At night: a crossing is closed, cars turn donuts in a ring of people who film, a boot full of loudspeakers, red flares. Whoever drives in gets the floor: every full turn with
// smoking tyres pays, more and more, until the police come. On foot: stand still in the middle while they circle round you.
import { HWX } from '../../core/hooks.js';
import { add, open, shine, clear, phase, close, violence, crossing, wheel, away2, actor, ring, animate, scatter, detour, leave, glide, unglide, blocks, shot, roar, Drone, glow, smoke, say, voice, star, style, stop, turnTo, cheer, flee, pick, rnd, hyp, away, good, me, myCar, onFoot, lean, G, K, V, TAU, PI, every, seesIt } from './stage.js';

import { spin } from './donut.js';

const HOSTS = ['Tico', 'Mama Diesel', 'Jax', 'Lil Torque'], RIDES = [['muscle', '#d7b12f'], ['coupe', '#7c2ad8'], ['muscle', '#c2411e'], ['coupe', '#19b5a5'], ['muscle', '#e8e4da'], ['classic', '#c23a6a'], ['coupe', '#e02a3a']], R = 5.1, EDGE = 8.6, IN = 6.4, wrap = (a) => a - TAU * Math.round(a / TAU), _p = new V(), _v = new V();
let show = null; // the event whose cars move on the floor (one sub-step at a time)

add('takeover', {
  w: (c) => (c.h >= 20.5 || c.h < 4.5 ? 1.7 : 0), wanted: [0, 0],
  async begin() {
    const n = crossing({ min: 95, max: 215, wide: 6 }) || crossing({ min: 95, max: 260, wide: 6 }); if (!n) return null; const E = open('takeover', 'Street takeover', n.x, n.z, { ic: '♪', col: '#ff3d9a', max: 190, far: 240 }); E.n = n; E.turns = 0; E.combo = 0; E.host = pick(HOSTS);
    E.shut = new Set(n.ins); for (const c of [...G().traffic.cars]) { const q = hyp(c.v.pos.x - n.x, c.v.pos.z - n.z); if (q < 17 || (q < 34 && !seesIt(c.v.pos.x, c.v.pos.z))) clear(c); }
    const list = RIDES.slice().sort(() => rnd() - 0.5), N = lean() ? 2 : 3; E.show = []; for (let i = 0; i < N; i++) { const a = PI / 4 + [0, PI, PI / 2][i], r = i === 2 ? 11.8 : EDGE, x = n.x + Math.sin(a) * r, z = n.z + Math.cos(a) * r, v = await wheel(E, list[i][0], x, z, i === 2 ? a : a + PI, { paint: list[i][1], health: 1400 }); if (!v) return null; if (i < 2) glide(v); E.show.push({ v, a, i, w: 0, r: EDGE, b: PI, home: a, L: [null, null] }); }
    for (const i of n.ins) { const b = { x: i.ax + i.ux * (i.stopS + 1.2), z: i.az + i.uz * (i.stopS + 1.2), r: 1 }; blocks.add(b); E.end.push(() => blocks.delete(b)); } // nobody drives over the crossing
    ring(E, n.x, n.z, 10.9, 14.2, lean() ? 9 : 28, (x, z) => { const a = Math.abs(wrap(4 * Math.atan2(x - n.x, z - n.z))) / 4; const q = Math.abs(wrap(Math.atan2(x - n.x, z - n.z) - PI * 0.75)); return a > 0.24 && q > 0.3; }); // the four streets stay open: he drives in there
    const q = E.show[2] || E.show[1]; E.mc = await actor(E, { x: n.x + Math.sin(q.a) * 15, z: n.z + Math.cos(q.a) * 15, h: q.a + PI, male: 1, dress: [0xe8e4da, 0x17181b, 0xd8d4cc], hp: 60, brain: (e, dt) => this.mc(E, e, dt) }); if (E.dead) return null;
    E.flares = [0.3, 1.27, 1.87, 2.84, 3.44, 4.41, 5.01, 5.98].filter((a, i) => !lean() || i % 2).map((a) => new V(n.x + Math.sin(a) * 9.9, 0.06, n.z + Math.cos(a) * 9.9)); E.beat = new (K().Beat)(q.v.pos.x, q.v.pos.z, 126, 'party', 230); E.scream = new Drone('squeal', { ref: 13, far: 230 }); E.end.push(() => { E.scream.stop(); if (show === E) show = null; }); show = E;
    E.loose = 1; phase(E, 'show'); return E;
  },
  tick(E, dt) {
    if (E.st === 'init' || !E.flares) return; E.stT += dt; const d = away(E), g = G(), car = myCar(); if (E.beat) E.beat.tick(); detour(E, dt); if (E.st !== 'over') animate(E, dt, 'party');
    if (!E.told && d < 120) { E.told = 1; K().ping(); say('<b>Street takeover</b> ahead. Drive into the ring and show them.', 5); }
    if (E.st !== 'over' && every(E, 'sweepT', 0.6, dt)) for (const c of [...g.traffic.cars]) if (hyp(c.v.pos.x - E.n.x, c.v.pos.z - E.n.z) < 13 && !seesIt(c.v.pos.x, c.v.pos.z)) clear(c); // somebody was on the crossing already
    if (d < 130) this.lights(E, dt);
    if (E.mc && !E.mc.alive && !E.mc.hitByMe) E.mc = null; // run over by somebody: the show goes on
    if (E.st !== 'over' && (violence(E, 55) || (E.mc && !E.mc.alive) || E.show.some((s) => s.v.dead))) { scatter(E, me()); return this.over(E, 'shots'); }
    if (E.st === 'show') { if (car && d < 12.5 && Math.abs(car.speed) < 26) { phase(E, 'his'); E.yaw = car.yaw(); E.quiet = 0; voice(E.host, pick(['New face! The floor is yours!', 'Okay, stranger. Make it smoke!', 'Clear the middle! Let us see it!']), 4); g.hud.help('Full gas and full steering: every full turn pays.', 7); }
      if (onFoot() && d < 2.2) { E.brave = (E.brave || 0) + dt; if (E.brave > 5 && !E.paid) { E.paid = 1; roar(E, 1); K().award(250, 3, 0, 'Nerves of steel'); style(250, 'Nerves of steel'); voice(E.host, 'He did not even blink!', 4); } } else E.brave = 0; if (E.stT > 120) return this.over(E, 'police'); return; }
    if (E.st === 'his') this.floor(E, dt, car, d);
    if (E.st === 'over') { if (E.stT > 6.5 && !E.star && E.how === 'police') { E.star = 1; if (d < 26) star(1); } if (E.stT > 9) return close(E, E.how); }
  },
  // his turn: how far the car goes round while its tyres slide
  floor(E, dt, car, d) {
    if (!car || d > 17) { E.gone = (E.gone || 0) + dt; if (E.gone > 5) { E.gone = 0; E.combo = 0; phase(E, 'show'); if (E.turns >= 3) return this.over(E, 'police'); } return; } E.gone = 0; const y = car.yaw(), dy = wrap(y - E.yaw), S = car.dyn, slide = car.slip > 0.22 || (S && Math.max(...S.slide) > 1.6); E.yaw = y;
    if (slide && Math.abs(dy) > dt * 0.5 && d < 15) { E.dir = Math.sign(dy); E.sum = Math.sign(E.sum || dy) === Math.sign(dy) ? (E.sum || 0) + dy : dy; E.quiet = 0; } else E.quiet += dt; if (E.quiet > 1.3) { E.combo = 0; E.sum = 0; }
    if (Math.abs(E.sum || 0) >= TAU) { E.sum -= Math.sign(E.sum) * TAU; E.turns++; E.combo = Math.min(5, E.combo + 1); const m = 60 + 40 * E.combo; K().award(m, E.turns % 3 ? 0 : 1, 0, `Donut ×${E.combo}`); roar(E, 0.5 + 0.18 * E.combo); if (E.combo > 1) style(40 * E.combo, `Donut ×${E.combo}`); if (E.turns === 4) voice(E.host, pick(['Who IS this?', 'He is melting the road!', 'Somebody give him a medal!']), 3); for (const p of G().peds.list) if (p.showE === E) p.showT = Math.min(p.showT, rnd()); if (E.turns === 1) K().bump('donut'); }
    if (E.turns >= 10 || (E.stT > 55 && E.turns > 1) || E.stT > 80) { K().award(E.turns >= 10 ? 1000 : 300, E.turns >= 10 ? 8 : 4, 2, E.turns >= 10 ? 'King of the crossing' : 'The crowd loved it'); if (E.turns >= 10) { style(500, 'King of the crossing'); HWX.rivals?.add?.({ id: 'host', name: E.host, line: 'Nobody turns more donuts than me.' }); } this.over(E, 'police'); }
  },
  over(E, how) {
    if (E.st === 'over') return; E.how = how; E.loose = 0; phase(E, 'over'); E.beat && E.beat.stop(); E.beat = null; const from = { x: E.n.x, z: E.n.z }; if (how === 'police') { shot('siren_wail', { x: E.x + 90, y: 2, z: E.z + 40 }, 0.9, { ref: 60, far: 500, len: 5 }); voice(E.host, pick(['Cops! Everybody out!', 'Blue lights! Go, go, go!']), 4); scatter(E, from); } E.max = E.t + 14;
    for (const s of E.show) if (good(s.v) && !s.v.dead) { unglide(s.v); if (s.v.kinematic) s.v.makeDynamic(); s.v.goes = away2(s.v, 150, 520) || undefined; s.free = 1; }
  },
  mc(E, e, dt) { if (E.st === 'over') { if (e.state === 'flee') e.state = 'walk'; return void flee(e, dt, E.n, 4.8); } stop(e, dt); turnTo(e, dt, E.n.x, E.n.z); if ((e.gT = (e.gT || 0) - dt) <= 0) { e.gT = 4 + rnd() * 4; cheer(e, ['m_cheer_01', 'm_dancing_neutral', 'm_claphands_01', 'm_gestic_talk_excited_02']); } },
  lights(E, dt) {
    for (const f of E.flares) { for (let i = rnd(); i < dt * 34; i++) glow(_p.set(f.x, f.y + 0.05, f.z), _v.set((rnd() - 0.5) * 1.5, 1.2 + rnd() * 1.6, (rnd() - 0.5) * 1.5), 0.16 + rnd() * 0.22, 0.22, -0.1, [8, 0.9, 0.5, 1], [3, 0.1, 0.05, 0], 1, 3); for (let i = rnd(); i < dt * 5; i++) smoke(_p.set(f.x, f.y + 0.2, f.z), _v.set((rnd() - 0.5) * 0.5, 0.8, (rnd() - 0.5) * 0.5), 3.2, 0.25, 1.9, [0.75, 0.16, 0.12, 0.42], [0.4, 0.2, 0.2, 0], 0.4, -0.12); }
    if (G().sky.lamps > 0.2) shine(E, E.n.x, 2.7, E.n.z, [1, 0.42, 0.2], 3.6 + 1.2 * Math.sin(E.t * 23) + Math.sin(E.t * 41), 20); // the flares light the floor
    let k = 0; for (const s of E.show) k = Math.max(k, s.w * (s.r < 6.5 ? 1 : 0)); if (E.st !== 'over') E.scream.at({ x: E.n.x, y: 0.4, z: E.n.z }, 0.42 * Math.min(1, k / 1.6), 0.94 + 0.05 * Math.sin(E.t * 2.3)); else E.scream.at(E.n, 0);
  },
  clean(E) { scatter(E, 0); leave(E); },
});

// the two cars on the floor: out of their corner, round and round with the nose to the middle, and back to the edge when somebody else has the floor
HWX.sub.push((g, h) => {
  const E = show; if (!E || E.dead || E.st === 'init' || g.paused) return; const n = E.n, his = E.st === 'his', P = g.player, car = his && P.state === 'car' ? P.vehicle : null;
  if (car && hyp(car.pos.x - n.x, car.pos.z - n.z) < 13) E.spin = spin(car, n, h, E.spin || 0); else E.spin = 0;
  for (const s of E.show) {
    if (s.i > 1 || s.free || !good(s.v)) continue; if (!s.v.kinematic || s.v.driver) { unglide(s.v); continue; } const on = !his, inner = s.r < IN; if (on) s.out = 0; else if (inner && Math.abs(wrap(s.home - s.a)) < 0.12) s.out = 1; // in and out straight along the radius: beside the ring stands the car with the music
    const w1 = inner && !s.out ? (on ? 2.05 : 1.1) : 0, r1 = on || !s.out ? R : EDGE; s.w += (w1 - s.w) * Math.min(1, h * (w1 ? 1.3 : 9)); s.r += Math.sign(r1 - s.r) * Math.min(Math.abs(r1 - s.r), h * (inner && on ? 1.1 : 2.8)); s.a += s.w * h; const lean2 = Math.min(1, s.w / 1.4), want = lean2 * (PI / 2 + 0.95) + (1 - lean2) * PI; s.b += (want - s.b) * Math.min(1, h * 3); const x = n.x + Math.sin(s.a) * s.r, z = n.z + Math.cos(s.a) * s.r, y = s.a + s.b; s.v.setKinematicPose(x, 0, z, y, h); s.v.kinSteer = -0.5 * lean2;
    if (lean2 > 0.5 && s.v.pos.distanceToSquared(g.engine.camera.position) < 22000) { const T = s.v.T, sn = Math.sin(y), cs = Math.cos(y); g.fx.dt = g.fx.dt || h; for (let k = 0; k < 2; k++) { const sx = (k ? -1 : 1) * (T.W / 2 - 0.15), bz = -T.wb / 2, wx = x + cs * sx + sn * bz, wz = z - sn * sx + cs * bz, q = s.L[k]; if (q) { if (hyp(q.x - wx, q.z - wz) > 0.35) { const p = new V(wx, 0.016, wz); g.fx.skidQuad(q, p, 0.24, 0.8); s.L[k] = p; } } else s.L[k] = new V(wx, 0.016, wz); if (rnd() < h * (lean() ? 9 : 24)) smoke(_p.set(wx, 0.15, wz), _v.set(Math.cos(s.a) * s.r * s.w * 0.22 + (rnd() - 0.5) * 1.2, 0.7 + rnd() * 0.5, -Math.sin(s.a) * s.r * s.w * 0.22 + (rnd() - 0.5) * 1.2), 1.9 + rnd() * 1.4, 0.6, 3.4, [0.93, 0.93, 0.95, 0.5], [0.95, 0.95, 0.97, 0], 1, -0.15); } } else s.L[0] = s.L[1] = null;
  }
});
