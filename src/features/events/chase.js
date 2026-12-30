// Robbers with the police behind them come right past him. He can help them (they call him, or he just rams the patrol cars), stop them for the police, pick the money
// off the road that flies out of their open doors, or take the car with the loot in it.
import { HWX } from '../../core/hooks.js';
import { add, open, phase, close, passBy, wheel, follow, away2, blows, byMe, flats, bail, leave, actor, gunner, flee, dead, cash, voice, say, star, style, shot, pick, between, rnd, flat, away, good, up, me, myCar, lean, hunt, G, K, V } from './stage.js';

const NAMES = ['Nico', 'Big Sal', 'Rico Fuentes', 'Dee', 'Marlo'], CARS = [['van', '#3a3f45', 1], ['muscle', '#1b1d22', 0], ['coupe', '#5a1820', 0], ['taxi', null, 0], ['suv', '#20242b', 1], ['pickup', '#6b2f22', 1]], DARK = [0x17181b, 0x1c1d22, 0x101012];

add('getaway', {
  w: (c) => (c.car ? 1.5 : 0.8), wanted: [0, 1],
  async begin() {
    const R = passBy(); if (!R) return null; const [type, paint, spill] = pick(CARS.filter((c) => G().vehicles.ready(c[0]))) || CARS[1];
    const E = open('getaway', 'Police chase', R.A[0], R.A[1], { ic: '!', col: '#3c6ee0', max: 260, far: 330 }); E.who = pick(NAMES); E.spill = spill ? 46 : rnd() < 0.3 ? 30 : 0; E.loot = Math.round(between(18, 34)) * 100; E.calls = rnd() < 0.6;
    E.van = await wheel(E, type, R.A[0], R.A[1], R.yaw, { paint, dress: DARK, health: 1500 }); if (!E.van) return null; E.A = follow(R.pts, { aggr: 1, flee: 1 }); E.cops = [];
    const n = lean() ? 1 : 2; for (let i = 0; i < n; i++) { const at = i ? [R.l.ax + R.l.ux * 0.5, R.l.az + R.l.uz * 0.5] : R.B; if (i && !K().carFree(at[0], at[1], 6.5)) break; const v = await wheel(E, 'police', at[0], at[1], R.yaw); if (!v) return null; v.siren = true; E.cops.push({ v, C: { pts: [], i: 0, rt: 0, aggr: 1 } }); }
    phase(E, 'run'); return E;
  },
  tick(E, dt) {
    if (E.st === 'init') return; E.stT += dt; const v = E.van, g = G(), P = g.player; if (!good(v)) return close(E, 'gone'); const at = v.pos; E.blip.x = at.x; E.blip.z = at.z; E.x = at.x; E.z = at.z;
    const mine = P.vehicle === v, d = away(at); blows(v); this.police(E, dt, mine || E.st === 'halt' ? 0 : 1);
    if (mine && E.st !== 'mine') { phase(E, 'mine'); E.max = E.t + 300; star(2); E.far = 1e9; say('The loot is in the back. <b>Lose the police.</b>', 5); for (const e of E.peds) e.fearOf = at; }
    if (E.st === 'run') {
      if (!E.told && d < 130) { E.told = 1; E.near = 1; K().ping(); if (!E.calls) say(E.spill ? 'Robbers on the run, and their <b>money is flying out</b>.' : 'Robbers on the run. <b>Stop them</b>, or help them.', 5); }
      if (E.calls && !E.asked && d < 75 && myCar() && E.told) { E.asked = 1; if (HWX.offer && HWX.offer({ id: 'rob', from: E.who, now: 1, line: 'You, get those cops off us! <b>Half is yours.</b>', yes: 'Help the robbers', sec: 9, ok: () => !E.dead && E.st === 'run', go: () => { E.side = 'rob'; voice(E.who, 'Ram them! We keep driving!', 4); }, pass: () => {} })) { /* he decides */ } }
      const lost = E.cops.length && E.cops.every((c) => c.out); if (lost) return this.thanks(E, dt);
      const q = Math.min(...E.cops.map((c) => (c.out ? 1e3 : flat(c.v.pos, at)))), pace = q > 200 ? 25 : q > 60 ? 15 : q > 34 ? 20 : q < 12 ? 27 : 24; // the police stay on their heels: that is what he should see come past
      if (K().drive(v, E.A, dt, E.side === 'rob' ? Math.min(21, pace) : pace)) E.A = away2(v, 250, 600) || E.A; this.shoot(E, dt); if (E.spill > 0 && Math.abs(v.speed) > 6 && d < 160 && (E.spT = (E.spT || 0) - dt) <= 0) { E.spT = 0.22; E.spill--; const f = v.forward(); cash.label = 'Off the road'; cash.drop(at.x - f.x * 2.6, at.y + 1.2, at.z - f.z * 2.6, 20 + ((rnd() * 30) | 0), -f.x * 2 + (rnd() - 0.5) * 3, 2 + rnd() * 2, -f.z * 2 + (rnd() - 0.5) * 3); }
      E.slow = E.stT > 6 && Math.abs(v.speed) < 1.2 ? (E.slow || 0) + dt : 0;
      if (v.health < 560 || v.dead || E.slow > 4 || (v.blow || 0) > 36 || (flats(v) > 1 && Math.abs(v.speed) < 9)) { E.byMe = byMe(v); phase(E, 'halt'); dead(v); if (E.byMe) style(200, 'Chase stopped'); return; }
      if (d > 300 || E.stT > 110) return close(E, 'escaped', E.told ? 'The robbers got away.' : null); return;
    }
    if (E.st === 'halt') { dead(v); if (Math.abs(v.speed) < 1.5 || E.stT > 4) this.stopped(E); return; }
    if (E.st === 'over') return this.over(E, dt);
    if (E.st === 'bag') { if (E.pk && !E.air && K().pickTick(E.pk, dt)) { K().dropPick(E, E.pk); E.pk = null; g.audio.play('pickup', {}); const m = Math.round(E.loot / 2); K().award(m, 4, 6, 'Your share'); K().bump('getaway'); return close(E, 'share'); } if (E.air) this.fly(E, dt); if (E.stT > 45 || (E.pk && away(E.pk) > 170)) return close(E, 'left share'); if (E.A && K().drive(v, E.A, dt, 24)) E.A = away2(v) || E.A; return; }
    if (E.st === 'mine') {
      if (!mine) { E.out = (E.out || 0) + dt; if (E.out > 14 || d > 60) return close(E, 'left it', 'You left the loot behind.'); } else E.out = 0; E.quiet = P.vehicle === v && g.police.wanted === 0 ? (E.quiet || 0) + dt : 0;
      if (E.quiet > 1.5 && E.stT > 6) { K().award(E.loot, 6, 10, 'The whole loot'); style(400, 'Clean getaway'); K().bump('getaway'); return close(E, 'took it all'); }
    }
  },
  // patrol cars: behind the van; out = wrecked, stuck or left behind
  police(E, dt, after) {
    for (const c of E.cops) {
      const v = c.v; if (c.out || !good(v)) { c.out = c.out || 1; continue; } const b = blows(v); if (b > 5 && !c.hit && v.blowN) { c.hit = 1; star(E.side === 'rob' ? 2 : 1, v.pos); if (E.side !== 'rob' && E.st === 'run') E.side = 'rob', voice(E.who, 'Ha! Who is that lunatic? I love him!', 4); }
      const gap = flat(v.pos, E.van.pos); c.far = gap > 135 ? (c.far || 0) + dt : 0; c.stk = Math.abs(v.speed) < 0.8 && gap > 25 ? (c.stk || 0) + dt : 0;
      if (E.st !== 'mine' && (v.dead || v.health < 520 || b > 24 || c.far > 5 || c.stk > 9 || flats(v) > 1)) { c.out = b > 5 || v.lastShooter === G().player ? 2 : 1; dead(v); if (c.out === 2) { style(150, 'Patrol car out'); shot('chatter', v.pos, 0.3); } continue; }
      if (after) hunt(v, c.C, E.van, dt); else if (E.st === 'mine') hunt(v, c.C, E.van, dt, 0, 26); else if (gap > 11 && !c.stood) hunt(v, c.C, E.van, dt, 12); else { c.stood = 1; K().park(v); }
    }
  },
  // the man beside the driver leans out and shoots at whoever comes too close
  shoot(E, dt) {
    if ((E.gunT = (E.gunT ?? 2) - dt) > 0) return; E.gunT = between(0.35, 1.7); const v = E.van, c = E.cops.find((q) => !q.out && flat(q.v.pos, v.pos) < 40), car = myCar(), foe = byMe(v) && E.side !== 'rob' && car && away(v.pos) < 40 ? car : c && c.v; if (!foe) return;
    const m = v.group.localToWorld(new V(-(v.T.W / 2 + 0.25), Math.min(1.25, v.T.H * 0.8), -0.2)), t = foe.pos.clone(); t.y += 0.8; G().weapons.fire((E.arm ||= { vehicle: v, pos: v.pos, renderPos: v.pos, role: 'hwl' }), m, t, { damage: 7, spread: 0.05 });
  },
  // the police are off their back: a bag comes flying out of the window
  thanks(E, dt) {
    const v = E.van, d = away(v.pos), mineDone = E.cops.some((c) => c.out === 2); if (!mineDone) return close(E, 'escaped', d < 130 ? 'The police lost them.' : null);
    if (E.A) K().drive(v, E.A, dt, d > 26 ? 7 : 12); E.wait = (E.wait || 0) + dt; if (d > 34 && E.wait < 14) return; const p = me(), f = v.forward(); phase(E, 'bag'); E.spill = 0; voice(E.who, pick(['Beautiful! Catch!', 'You drive like my mother! Catch!', 'Half, as promised. Go!']), 4);
    E.pk = K().pickup(v.pos.x, v.pos.z, 'bag'); const l = Math.max(1, d), k = Math.min(1, 9 / l); E.air = { t: 0, x: v.pos.x, z: v.pos.z, y: v.pos.y + 1.2, tx: v.pos.x + (p.x - v.pos.x) * k - f.x * 3, tz: v.pos.z + (p.z - v.pos.z) * k - f.z * 3 }; E.blip.ic = '$';
  },
  fly(E, dt) { const a = E.air, k = E.pk; a.t = Math.min(1, a.t + dt / 0.8); const x = a.x + (a.tx - a.x) * a.t, z = a.z + (a.tz - a.z) * a.t; k.x = x; k.z = z; k.m.position.set(x, K().gy(x, z, 2.5) + 0.05 + Math.sin(a.t * Math.PI) * 1.8 + (1 - a.t) * 1.1, z); k.m.rotation.x = (1 - a.t) * 7; k.b.position.set(x, K().gy(x, z, 2.5), z); if (a.t >= 1) { E.air = null; shot('bodyhit', k.m.position, 0.4); E.blip.x = x; E.blip.z = z; } },
  // the van stands: the driver runs, the other one makes a stand
  stopped(E) {
    phase(E, 'over'); E.max = E.t + 90; const v = E.van, p = v.pos, near = away(p) < 110, P = G().player; E.show = near; for (const q of E.cops) if (!q.out && near) this.crew(E, q);
    bail(E, v, { hp: 45, brain: (e, dt) => flee(e, dt, E.cops[0] && good(E.cops[0].v) ? E.cops[0].v.pos : p, 4.9) }).then((e) => { E.runner = e; });
    const d = v.doorWorld(-1); actor(E, { x: d.x, z: d.z, h: v.yaw() - 1.57, male: 1, dress: DARK, hp: 70, brain: (e, dt) => { if (!gunner(E, e, dt, () => [...(E.officers || []), ...(E.byMe ? [P] : [])], { mine: 5 }) && E.stT > 14) flee(e, dt, p); } }).then((e) => { E.shooter = e; });
    if (near) { const at = v.group.localToWorld(new V(0, 0, -(v.T.L / 2 + 1.6))); E.pk = K().pickup(at.x, at.z, 'bag'); E.blip.ic = '$'; say(E.byMe ? 'Got them. The <b>loot</b> lies behind the car.' : 'They crashed. The <b>loot</b> lies behind the car.', 4); }
  },
  crew(E, q) { const v = q.v; q.crew = 1; for (const s of [1, -1]) { const d = v.doorWorld(s); const go = (e) => { if (e) (E.officers ||= []).push(e); }; if (s === 1) bail(E, v, { cop: 1, hp: 100, brain: (e, dt) => this.officer(E, e, dt) }).then(go); else if (!lean()) actor(E, { x: d.x, z: d.z, h: v.yaw(), cop: 1, brain: (e, dt) => this.officer(E, e, dt) }).then(go); } },
  officer(E, e, dt) { const mad = e.hitByMe || (E.kept && G().police.wanted > 0); if (!gunner(E, e, dt, () => [E.shooter, E.runner && away(E.runner.pos) < 60 ? E.runner : null, mad ? G().player : null].filter(Boolean), { hurt: 12, mine: 4 })) { const q = E.van.pos; if (flat(e.pos, q) > 5.5) e.steer(dt, q.x, q.z, 3.2, 7); } },
  over(E, dt) {
    const cop = (E.officers || []).find((e) => up(e) && !e.hitByMe), g = G();
    if (E.pk) { E.blip.x = E.pk.x; E.blip.z = E.pk.z; if (K().pickTick(E.pk, dt)) { K().dropPick(E, E.pk); E.pk = null; g.audio.play('pickup', {}); E.bag = { x: me().x, z: me().z, t: 0 }; if (cop) say('Bring it to an <b>officer</b>, or keep it and run.', 5); } }
    if (E.bag) { const B = E.bag; B.t += dt; if (cop) { E.blip.x = cop.pos.x; E.blip.z = cop.pos.z; E.blip.ic = 'P'; if (flat(cop.pos, me()) < 3.4 && B.t > 0.6) { K().bump('getaway'); K().award(Math.round(E.loot * 0.3), 7, 0, 'Reward'); voice('Officer', pick(['Not a bill missing? I am impressed.', 'Good work. You will be in the paper.', 'The bank says thank you. So do I.']), 4); return close(E, 'handed'); } }
      if (!cop || B.t > 35 || Math.hypot(me().x - B.x, me().z - B.z) > 32) { E.kept = 1; K().award(E.loot, 0, 10, 'Kept the loot'); if (cop) star(2, cop.pos); return close(E, 'kept'); } }
    else if (E.stT > 55 || (!E.pk && E.stT > 8) || away(E.van.pos) > 180) { if (!E.show) return close(E, 'stopped far'); return close(E, 'left bag'); }
  },
  clean(E) { if (E.pk) K().dropPick(E, E.pk); for (const c of E.cops || []) if (good(c.v)) c.v.siren = false; leave(E); },
});

