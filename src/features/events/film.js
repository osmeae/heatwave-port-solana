// A film is being shot: a closed street, lamps, a camera on a crane, a ramp in front of a row of parked cars, and a stuntman who has just read the script again. Whoever drives
// over the ramp is in the film: metres pay. Whoever drives through the set or starts shooting is in it as well, the director calls that acting. The film comes out later.
import { HWX } from '../../core/hooks.js';
import { add, open, phase, clear, close, wheel, actor, leave, thing, solid, blocks, detour, violence, shot, roar, voice, style, stop, turnTo, flee, cheer, pick, rnd, hyp, away, up, me, myCar, lean, glow, onFoot, seesIt, G, K, V } from './stage.js';

const TITLES = ['BRAKE A LEG', 'THE LAST GEAR', 'NO REFUNDS', 'HEAT RISES, CARS DO NOT', 'MY DENTIST DRIVES'], WHO = 'Renzo Vale';
const later = { t: 0, title: '', cash: 0 };
const RAMP = { len: 11, h: 2.5, w: 4 };

// a long free stretch of an avenue's inner lane
function place() {
  const p = me(), foot = onFoot(), out = []; for (const l of G().traffic.lanes) { if (l.k !== 0 || l.lanes < 2 || l.len < 88 || l.ax < -735) continue; const t = 34, x = l.ax + l.ux * t, z = l.az + l.uz * t, d = hyp(x - p.x, z - p.z); if (d < (foot ? 62 : 95) || d > (foot ? 170 : 300) || seesIt(x, z) || seesIt(x + l.ux * 30, z + l.uz * 30)) continue; out.push({ l, x, z, s: -Math.abs(d - (foot ? 80 : 130)) / 60 + rnd() * 0.8 }); }
  return out.sort((a, b) => b.s - a.s)[0];
}
add('film', {
  w: (c) => (c.h >= 7 && c.h < 24 ? 1.2 : 0.2) * (c.car ? 1.3 : 0.7), wanted: [0, 0], later,
  async begin() {
    const q = place(); if (!q) return null; const l = q.l, E = open('film', 'Film shoot', q.x, q.z, { ic: '★', col: '#ffd84a', max: 260, far: 260 }); E.q = q; E.yaw = l.yaw; E.title = pick(TITLES); const at = (a, s) => [q.x + l.ux * a + l.uz * s, q.z + l.uz * a - l.ux * s]; E.at = at; const o = l.rd.half - Math.abs((l.axis === 'z' ? q.x : q.z) - l.rd.pos) + 1.1; E.side = o; // o: to the pavement on the right · a: metres along the street, s: to the left of it
    E.shut = new Set(G().traffic.lanes.filter((o) => o.rd === l.rd && o.dir === l.dir && o.from === l.from)); const inside = G().traffic.cars.filter((c) => E.shut.has(c.path)); if (inside.some((c) => seesIt(c.v.pos.x, c.v.pos.z))) { close(E, 'seen'); return null; } inside.forEach(clear); // nobody vanishes before his eyes
    const [rx, rz] = at(0, 0), gy = K().gy(rx, rz, 3), R = RAMP, W = R.w / 2;
    const ramp = this.ramp(E, rx, gy, rz, l.yaw); E.objs.push(ramp); const D = G().physics.R.ColliderDesc.convexHull(new Float32Array([-W, 0, -R.len / 2, W, 0, -R.len / 2, -W, R.h, R.len / 2, W, R.h, R.len / 2, -W, 0, R.len / 2, W, 0, R.len / 2])); solid(E, D, rx, gy, rz, l.yaw);
    { const b = { x: rx - l.ux * 4, z: rz - l.uz * 4, r: 4 }; blocks.add(b); E.end.push(() => blocks.delete(b)); } E.row = []; const cars = ['sedan', 'taxi', 'hatch', 'estate', 'cuv'], n = lean() ? 2 : 4; for (let i = 0; i < n; i++) { const [x, z] = at(R.len / 2 + 3.2 + i * 2.35, 0), v = await wheel(E, pick(cars), x, z, l.yaw + Math.PI / 2, { driver: false }); if (!v) return null; v.stays = true; v.film = 1; K().park(v); E.row.push(v); }
    const [tx, tz] = at(-27, -3.3); E.set = this.set(E, at, gy); { const v = await wheel(E, 'muscle', tx, tz, l.yaw, { driver: false, paint: '#d7b12f' }); if (!v) return null; v.stays = true; K().park(v); E.stunt = v; }
    const P = (a, s) => { const [x, z] = at(a, s); return { x, z }; }; E.dir = await actor(E, { ...P(-9, -o), h: l.yaw + 1.57, male: 1, dress: [0x15161a, 0x9d8a64, 0x4b3323], guilt: 1, brain: (e, dt) => this.crew(E, e, dt, 'dir') }); if (!E.dir) { if (!E.dead) close(E, 'spawn'); return null; }
    await actor(E, { ...P(-3, -o - 0.6), h: l.yaw, dress: [0x2b543a, 0x232428, 0x1f1f22], guilt: 1, brain: (e, dt) => this.crew(E, e, dt, 'cam') }); if (!lean()) await actor(E, { ...P(-24.5, -o), h: l.yaw, male: 1, dress: [0xb0301f, 0xb0301f, 0xe8e4da], guilt: 1, brain: (e, dt) => this.crew(E, e, dt, 'stunt') }); if (E.dead) return null; E.loose = 1; phase(E, 'wait'); return E;
  },
  ramp(E, x, y, z, yaw) { const R = RAMP, W = R.w / 2, L = R.len / 2, k = new (K().MK)(); k.at(0, 0, 0); const wood = 0xc79a5c, n = 9; for (let i = 0; i < n; i++) { const a = -L + (i / n) * R.len, b = -L + ((i + 1) / n) * R.len - 0.03, ya = (i / n) * R.h, yb = ((i + 1) / n) * R.h - 0.01; k.quad([-W, ya, a], [-W, yb, b], [W, yb, b], [W, ya, a], [0, 1, -R.h / R.len], i % 2 ? wood : 0xb98a4e); } for (const s of [-1, 1]) { k.tri([s * W, 0, -L], [s * W, R.h, L], [s * W, 0, L], [s, 0, 0], 0x7a5a34); for (let i = 1; i < 5; i++) k.box(s * W - 0.05, 0, -L + i * 2.2 - 0.06, s * W + 0.05, (i * 2.2 * R.h) / R.len, -L + i * 2.2 + 0.06, 0x5a4226); } k.quad([-W, 0, L], [W, 0, L], [W, R.h, L], [-W, R.h, L], [0, 0, 1], 0x4a3824); for (let i = 0; i < 6; i++) { const a = -L + 1.6 + i * 1.4, h = ((a + L) / R.len) * R.h + 0.012, h2 = ((a + 0.6 + L) / R.len) * R.h + 0.012; k.tri([-0.6, h, a], [0.6, h, a], [0, h2 + 0.09, a + 0.8], [0, 1, 0], 0xe8e4da); } const m = k.mesh(); m.position.set(x, y, z); m.rotation.y = yaw; K().scene().add(m); return m; },
  // camera on a crane, two lamps, a tent for the coffee, barriers
  set(E, at, gy) {
    const [x, z] = at(-3, -E.side - 1.4), yaw = E.yaw; thing(E, x, gy, z, yaw, (k) => { k.box(-0.9, 0, -0.9, 0.9, 0.35, 0.9, 0x23262b).cyl(0, 0.35, 0, 0.14, 0.12, 1.5, 8, 0x3a3f46).box(-0.3, 1.8, -0.4, 0.3, 2.1, 0.4, 0x17191d); }); const arm = thing(E, x, gy + 2, z, yaw + 0.9, (k) => { k.box(-0.09, -0.09, -1.8, 0.09, 0.09, 5.2, 0xd8b52c).box(-0.35, -0.35, -2.4, 0.35, 0.35, -1.7, 0x23262b).box(-0.2, -0.55, 4.9, 0.2, -0.1, 5.5, 0x101215).cylz(0, -0.32, 5.5, 5.72, 0.12, 0.15, 10, 0x05070a); }); arm.rotation.x = -0.3; E.arm = arm;
    for (const [a, s] of [[-7, -E.side - 1.8], [9, -E.side - 1.8]]) { const [lx, lz] = at(a, s); thing(E, lx, K().gy(lx, lz, 3), lz, yaw + (a < 0 ? 1.2 : 1.9), (k) => { for (const q of [0, 2.1, 4.2]) k.box(Math.sin(q) * 0.5 - 0.03, 0, Math.cos(q) * 0.5 - 0.03, Math.sin(q) * 0.5 + 0.03, 1, Math.cos(q) * 0.5 + 0.03, 0x2a2c30); k.cyl(0, 0.6, 0, 0.04, 0.04, 2.6, 6, 0x2a2c30).box(-0.5, 3, -0.18, 0.5, 3.7, 0.12, 0x17191d); k.glow().quad([-0.44, 3.05, 0.13], [0.44, 3.05, 0.13], [0.44, 3.65, 0.13], [-0.44, 3.65, 0.13], [0, 0, 1], [5, 4.7, 4.1]); k.glow(false); }); }
    for (const [a, s] of [[-33, -3.4], [-20, -3.6], [-8, -3.7]]) { const [bx, bz] = at(a, s); thing(E, bx, gy, bz, yaw, (k) => { k.box(-0.95, 0.55, -0.03, 0.95, 0.8, 0.03, 0xe8e4da).box(-0.6, 0.56, -0.035, -0.2, 0.79, 0.035, 0xc8322a).box(0.2, 0.56, -0.035, 0.6, 0.79, 0.035, 0xc8322a).box(-0.8, 0, -0.25, -0.72, 0.55, 0.25, 0x5a5e64).box(0.72, 0, -0.25, 0.8, 0.55, 0.25, 0x5a5e64); }); }
  },
  crew(E, e, dt, who) {
    if (e.state === 'flee') e.state = 'walk'; const car = myCar(), p = me(); if (E.st === 'over' && who !== 'dir') { if (E.panic) return void flee(e, dt, p, 4.8); }
    // out of the way when somebody comes at them
    if (car && Math.abs(car.speed) > 6 && hyp(car.pos.x - e.pos.x, car.pos.z - e.pos.z) < 11 + Math.abs(car.speed) * 0.35) { const v = car.velocity(), l = hyp(v.x, v.z) || 1, dx = e.pos.x - car.pos.x, dz = e.pos.z - car.pos.z; if ((dx * v.x + dz * v.z) / l > 0) { const s = Math.sign(dx * v.z - dz * v.x) || 1; if (Math.abs((dx * v.z - dz * v.x) / l) < 2.8) return void e.steer(dt, e.pos.x + (s * v.z / l) * 4, e.pos.z - (s * v.x / l) * 4, 5, 14); } }
    if (hyp(e.home.x - e.pos.x, e.home.z - e.pos.z) > 0.7) return void e.steer(dt, e.home.x, e.home.z, 2, 7); stop(e, dt); if (who === 'cam') { const [x, z] = E.at(6, 0); turnTo(e, dt, x, z); e.c.playGesture('m_take_picture', true, 0.3); return; } turnTo(e, dt, away(e.pos) < 45 ? p.x : E.row[0].pos.x, away(e.pos) < 45 ? p.z : E.row[0].pos.z, 4);
    if ((e.gT = (e.gT ?? rnd()) - dt) <= 0) { e.gT = 3 + rnd() * 4; cheer(e, who === 'stunt' ? ['m_idle_nervous_01', 'm_gestic_shrug_01', 'm_idle_scratch_head_01'] : E.took ? ['m_cheer_01', 'm_claphands_01'] : ['m_gestic_talk_angry_01', 'm_gestic_talk_excited_02', 'm_wave_01']); }
  },
  tick(E, dt) {
    if (E.st === 'init' || !E.dir) return; E.stT += dt; detour(E, dt); const d = away(E), car = myCar(); if (E.arm) E.arm.rotation.y = E.yaw + 0.75 + 0.5 * Math.sin(E.t * 0.35);
    if (E.st === 'wait') {
      if (!E.told && d < 105) { E.told = 1; K().ping(); voice(WHO, car ? pick(['You! With the car! Hit my ramp!', 'Finally, somebody with a face! The ramp! GO!']) : pick(['You there! Take the yellow car and hit my ramp!', 'My stuntman has a cold. In his feet. You drive!']), 6); if (!car) E.blip.ic = '★'; }
      if (violence(E, 45) || !up(E.dir)) return this.chaos(E); if (E.row.some((v) => v.dead)) return this.chaos(E); const jump = car && this.takeoff(E, car); if (jump) { phase(E, 'air'); E.v0 = Math.abs(car.speed); E.jx = car.pos.x; E.jz = car.pos.z; E.top = 0; shot('m_rise', null, 0.1, { bus: 'ui' }); voice(WHO, pick(['ACTION!', 'YES! YES! YES!', 'Do not blink! NOBODY blink!']), 2); return; }
      if (car && !E.rammed && E.row.some((v) => v.lastImpact && v.lastImpact.w === car && v.lastImpact.f > 4)) { E.rammed = 1; K().award(200, 2, 1, 'Unplanned scene'); voice(WHO, 'That was not in the script. KEEP it!', 4); roar(E, 0.5); } if (E.stT > 170) return close(E, 'wrapped'); return;
    }
    if (E.st === 'air') {
      const S = car && car.dyn; if (!car) return this.land(E, null); E.top = Math.max(E.top, car.pos.y); if (rnd() < dt * 8) { const [x, z] = E.at(-3, -E.side - 1.4); glow(new V(x, 3, z), new V(), 0.07, 0.8, 1, [6, 6, 7, 1], [3, 3, 4, 0], 0); } if (E.stT > 0.45 && S && S.air < 0.05 && car.pos.y < E.top - 0.4 || E.stT > 6) return this.land(E, car); return;
    }
    if (E.st === 'cut') { if (E.stT > 1.3 && !E.told2) { E.told2 = 1; const m = E.dist; voice(WHO, m > 24 ? pick(['CUT! Print it! I am crying!', 'CUT! Forget the script, THIS is cinema!']) : m > 13 ? 'Cut! Good! Now with more fear! Again!' : pick(['Cut! It is a comedy now. I love it!', 'Cut! The cars died beautifully.']), 5); } if (E.stT > 5) { if (E.takes >= 3 || E.best > 34) return close(E, 'in the can'); E.told2 = 0; for (const v of E.row) if (v.dead) return close(E, 'in the can'); phase(E, 'wait'); E.told = 1; } return; }
    if (E.st === 'over') { if (E.stT > 10) return close(E, 'chaos'); }
  },
  // over the edge of the ramp with some speed?
  takeoff(E, car) { const l = E.q.l, dx = car.pos.x - E.q.x, dz = car.pos.z - E.q.z, a = dx * l.ux + dz * l.uz, s = Math.abs(dx * l.uz - dz * l.ux), w = car.velocity(); return a > RAMP.len / 2 - 0.4 && a < RAMP.len / 2 + 7 && s < RAMP.w && car.pos.y > RAMP.h * 0.6 && w.x * l.ux + w.z * l.uz > 7; },
  land(E, car) {
    const m = car ? hyp(car.pos.x - E.jx, car.pos.z - E.jz) : 0; E.dist = m; E.best = Math.max(E.best || 0, m); E.takes = (E.takes || 0) + 1; E.took = 1; phase(E, 'cut'); const over = m > RAMP.len / 2 + E.row.length * 2.35 - 1; const cash = Math.round((150 + m * 22 + (over ? 450 : 0)) / (E.takes > 1 ? 2 : 1) / 10) * 10; K().award(cash, over ? 7 : 3, 0, `Take ${E.takes}: ${m.toFixed(0)} m`); roar(E, over ? 1.2 : 0.6); if (m > 12) style(Math.round(m * 12), `Film jump ${m.toFixed(0)} m`); K().bump('film'); if (!later.t) { later.t = 420 + rnd() * 240; later.title = E.title; later.cash = 0; } later.cash += over ? 600 : 250;
  },
  chaos(E) { if (E.st === 'over') return; phase(E, 'over'); E.panic = 1; E.max = E.t + 14; if (up(E.dir) && !E.dir.hitByMe) { voice(WHO, pick(['KEEP ROLLING! This is REAL!', 'Do not cut! Nobody CUTS!']), 4); K().award(250, 0, 2, 'Realism bonus'); if (!later.t) { later.t = 420; later.title = E.title; later.cash = 300; } } },
  clean(E) { leave(E); },
});
HWX.tick.push((g, dt) => { if (!later.t || g.state !== 'play') return; if ((later.t -= dt) > 0 || g.police.wanted || (g.missions && (g.missions.active || g.missions.hwAct)) || HWX.life.ev) { later.t = Math.max(0.01, later.t); return; } later.t = 0; g.hud.big(`“${later.title}”`, 'In cinemas now. The best stunt is yours.', true); g.audio.play('mission_pass', {}); K().award(later.cash, 6, 0, 'Your share of the film'); });
