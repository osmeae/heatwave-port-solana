// Somebody runs into the road and wants into his car. Who it is and what is behind them differs every time: a bride who runs away with the wedding behind her, a star with the
// photographers on her heels, a baby on the way, a grandmother who wants to feel alive, a quiet man with a bag. It takes the place of the stranded driver.
import * as THREE from 'three';
import { HWX } from '../../core/hooks.js';
import { add, open, phase, close, lane, kerb, actor, board, unboard, wheel, leave, fix, wears, shot, glow, say, voice, star, style, stop, turnTo, cheer, pick, between, rnd, flat, hyp, away, good, up, me, myCar, lean, blows, hunt, G, K, V } from './stage.js';
import { loft, curve } from './loft.js';

const _p = new V(), _v = new V(), WHITE = 0xf4f1ea, TULLE = 0xd6cfc2, INK = 0x15161a;
const kmh = (v) => Math.abs(v.speed) * 3.6;

// ---------- who it is ----------
const TALES = {
  bride: {
    who: 'Valentina', names: ['Female_Adult_05', 'Female_Adult_01', 'Female_Adult_08'], dress: [TULLE, TULLE, TULLE], wear: veil, title: 'Runaway bride', hail: 'Stop! Please! Just drive!',
    seated: ['I said “I do” to the wrong brother!', 'Drive! My mother is in that car!', 'He cried during the vows. Drive!'], hunters: [['classic', '#f2efe8', [INK, INK, INK], cans]], late: 5, win: [1500, 6, 'A wedding ring, slightly used'], bye: 'Keep the ring. He can keep the toaster.',
    offer: { from: 'The groom', line: 'Stop the car and I pay you <b>$2,500</b>!', yes: 'Give her back', pay: 2500, cry: 'Traitor! I was starting to like you!' },
  },
  star: {
    who: 'Lola Vance', names: ['Female_Party_02', 'Female_Party_01', 'Female_Adult_03'], dress: [0xc9a227, INK, INK], title: 'A star on the run', hail: 'You! I need a car. Yours is fine.',
    seated: ['Photographers. Like pigeons, but with lawyers.', 'Do not look back. That is how they get you.', 'You do know who I am? Good. Drive.'], hunters: [['hatch', '#2f6fb0', null, camera], ['cuv', '#b98d35', null, camera]], late: 1.5, win: [900, 9, 'Lola Vance likes your driving'], bye: 'I will tell them you are my new stunt driver.',
  },
  baby: {
    who: 'Marisol', names: ['Female_Adult_02', 'Female_Adult_13', 'Female_Adult_17'], dress: null, title: 'A baby on the way', hail: 'Hospital! Now! NOW!', seated: ['It is coming! IT IS COMING!', 'Breathe, he says. You breathe!', 'If this child is born on your seats, I am sorry.'], to: 'hospital', win: [700, 9, 'Just in time'],
    bye: ['It is a girl! Her name is Turbo.', 'A boy! We name him after your car.', 'Twins. TWINS! Thank you!'], miss: 'Too late. It is a boy. You need new seats.',
  },
  granny: {
    who: 'Abuela Rosa, 81', names: ['Female_Adult_13', 'Female_Adult_01'], dress: [0x7b4a63, 0x757880, 0x4b3323], title: 'A lady wants a lift', hail: 'Young man! Are you going fast?', seated: ['My son drives 40. Forty! Show me something.', 'My doctor says no excitement. My doctor is asleep.'], thrill: 1, win: [1100, 8, 'The best Tuesday in years'], bye: 'Same time tomorrow?',
    more: ['Faster! I have seen snails with more ambition!', 'Ha! My husband drove like that. He is dead.', 'Do that again!', 'I can feel my knees! Both of them!'], slow: 'My wheelchair is faster than this.',
  },
  bag: {
    who: 'Quiet man', names: ['Business_Male_06', 'Male_Adult_08'], dress: [INK, INK, INK], title: 'Somebody waves', hail: 'Taxi? No? You are now.', seated: ['Drive. Normal. I am never here.', 'Eyes on the road. Not on the bag.'], heat: 2, win: [2400, 5, 'He counts out some very new notes'], bye: 'You never saw me. I saw you, though.', found: 'They know. Lose them.',
  },
};
// the veil hangs from her head; the gown goes with her while she is on her feet (in the car it would come through the doors)
const VEIL = [[0, 0.175, -0.02, 0.01, 0.01, TULLE], [0, 0.155, -0.03, 0.08, 0.09, TULLE], [0, 0.06, -0.06, 0.112, 0.1, TULLE], [0, -0.14, -0.1, 0.15, 0.075, TULLE], [0, -0.42, -0.17, 0.2, 0.05, TULLE], [0, -0.6, -0.2, 0.22, 0.04, TULLE]], GOWN = [[0, 1.06, 0, 0.14, 0.105, TULLE], [0, 0.95, 0, 0.165, 0.135, TULLE], [0, 0.72, 0, 0.25, 0.24, TULLE], [0, 0.42, 0, 0.37, 0.38, TULLE], [0, 0.14, 0, 0.47, 0.5, TULLE], [0, 0.05, 0, 0.5, 0.53, TULLE]];
function veil(c, sits) {
  const mk = (R, n) => { const k = new (K().MK)(); k.at(0, 0, 0); loft(k, curve(R, 3), n); return k.mesh(!sits); }, m = mk(VEIL, 10), h = c.bones.head, q = new THREE.Quaternion(); c.root.updateMatrixWorld(true); h.getWorldQuaternion(q).invert(); h.add(m); m.quaternion.copy(q).multiply(c.root.getWorldQuaternion(new THREE.Quaternion())); const w = h.getWorldPosition(new V()); m.position.copy(h.worldToLocal(w.add(new V(0, 0.08, 0)))); m.scale.setScalar(1 / h.getWorldScale(new V()).x);
  wears(c, m); if (sits) return; const g2 = mk(GOWN, 18); c.root.add(g2); wears(c, g2);
}
// tin cans on strings, a bow on the bonnet
function cans(E, v) { const L = v.T.L / 2, k = new (K().MK)(); k.at(0, 0, 0); for (let i = 0; i < 7; i++) { const x = -0.6 + i * 0.2, z = -L - 0.7 - rnd() * 1.1; k.cylx(x - 0.055, x + 0.055, 0.06, z, 0.045, 8, i % 2 ? 0xb8bcc0 : 0xb5402f).box(x - 0.006, 0.09, z, x + 0.006, 0.1, -L, 0xe8e4da); } k.box(-0.62, v.T.H * 0.62, L * 0.3, 0.62, v.T.H * 0.62 + 0.03, L * 0.36, WHITE); fix(E, v, k.mesh(false)); E.canT = 0; }
function camera(E, v) { v.press = 1; }

add('lift', {
  w: (c) => (c.car ? 2 : 0), wanted: [0, 1], tales: TALES,
  async begin() {
    const car = myCar(); if (!car || car.turret || car.T.L > 7) return null; const q = lane({ min: 85, max: 190, side: 'outer', ahead: 1.6, len: 40 }); if (!q) return null; const k = kerb(q, 1.1);
    this.seen ||= []; const names = Object.keys(TALES).filter((n) => !this.seen.includes(n)), kind = this.next && TALES[this.next] ? this.next : pick(names.length ? names : Object.keys(TALES)); this.next = null; this.seen = [kind, ...this.seen].slice(0, 3); const S = TALES[kind];
    const E = open('lift', S.title, k.x, k.z, { ic: '?', col: '#29e6ff', max: 420, far: 260 }); E.S = S; E.tale = kind; E.k = k; E.q = q;
    E.who = await actor(E, { x: k.x, z: k.z, h: Math.atan2(-k.nx, -k.nz), names: [pick(S.names.filter((n) => G().lib.templates.has(n)).concat(S.names.every((n) => !G().lib.templates.has(n)) ? G().peds.civF : []))], ...(S.dress ? { dress: S.dress } : {}), guilt: 1, brain: (e, dt) => this.waits(E, e, dt) }); if (!E.who) { if (!E.dead) close(E, 'spawn'); return null; }
    if (S.wear) try { S.wear(E.who.c); } catch (x) { console.warn(x); } phase(E, 'wait'); return E;
  },
  // on the pavement; into the road with both arms when he comes; to the car when it slows down
  waits(E, e, dt) {
    const car = myCar(), k = E.k, d = car ? flat(car.pos, e.pos) : 1e9; if (e.state === 'flee' || e.hitByMe) { e.role = 'civ'; close(E, 'scared'); return; }
    if (E.st === 'board' && car && car === E.car) { e.c.stopGesture(0.15); if (board(E, e, car, dt)) phase(E, 'in'); else if (d > 26 || E.stT > 9) phase(E, 'wait'); return; }
    const out = d < 60 && d > 5, tx = k.x - k.nx * (out ? 2.1 : 0), tz = k.z - k.nz * (out ? 2.1 : 0); e.onRoad = out; if (hyp(tx - e.pos.x, tz - e.pos.z) > 0.5) { e.c.stopGesture(0.2); e.steer(dt, tx, tz, 3.4, 9); } else { stop(e, dt); const p = me(); turnTo(e, dt, p.x, p.z); e.c.playGesture(d < 110 ? 'm_wave_01' : 'm_idle_nervous_01', true, 0.25); }
  },
  tick(E, dt) {
    if (E.st === 'init') return; E.stT += dt; const S = E.S, car = myCar(), e = E.who;
    if (E.st === 'wait' || E.st === 'board') {
      if (E.st === 'wait' && !up(e)) return close(E, 'gone'); E.blip.x = e.pos.x; E.blip.z = e.pos.z; const d = car ? flat(car.pos, e.pos) : 1e9; if (!E.told && away(e.pos) < 75) { E.told = 1; K().ping(); shot('grunt', e.pos, 0.2); voice(S.who.split(',')[0], S.hail, 5); }
      if (E.st === 'wait' && car && d < 15 && Math.abs(car.speed) < 6 && !car.turret) { E.car = car; phase(E, 'board'); } if (E.st === 'wait' && E.stT > 75) return close(E, 'ignored'); if (E.told && E.st === 'wait') { E.pass = d < 14 ? 1 : E.pass; if (E.pass && d > 70) return close(E, 'passed by'); } return;
    }
    if (E.st === 'in') { E.mate = E.riders && E.riders[0]; if (E.mate) this.off(E); else if (E.stT > 6) return close(E, 'no seat'); return; }
    if (E.st === 'go') return this.go(E, dt, car);
    if (E.st === 'bye') { if (E.stT > 3) return close(E, E.how); }
  },
  // the door is shut: what is it about?
  off(E) {
    const S = E.S, car = E.car; phase(E, 'go'); E.far = 1e9; E.joy = 0; E.h0 = car.health; voice(S.who, pick(S.seated), 5); if (S.wear) try { S.wear(E.mate, true); } catch { /* without */ }
    if (S.to) { const g = G(), p = me(), H = (g.hospitals || []).map((h) => ({ h, d: hyp(h.x - p.x, h.z - p.z) })).filter((q) => q.d > 260).sort((a, b) => a.d - b.d)[0]; if (!H) { E.how = 'none'; return phase(E, 'bye'); } E.to = H.h; E.left = H.d / 11 + 22; E.goal = new THREE.Mesh(g.missions.cpGeo, g.missions.cpMat); E.goal.position.set(H.h.x, K().gy(H.h.x, H.h.z, 3) + 0.05, H.h.z); E.goal.renderOrder = 8; K().scene().add(E.goal); E.objs.push(E.goal); E.blip.ic = 'H'; E.blip.x = H.h.x; E.blip.z = H.h.z; E.end.push(() => g.hud.timer(null)); }
    E.hunters = []; E.lost = 0;
  },
  // they come out of a street behind him
  async hunt(E) {
    E.called = 1; const S = E.S, car = E.car, f = car.forward(); for (const [type, paint, dress, extra] of S.hunters.slice(0, lean() ? 1 : 2)) {
      let q = null; for (let i = 0; i < 6 && !q; i++) q = lane({ min: 34, max: 95 + i * 18, len: 24, pad: 6, ahead: -1.5, free: 7, ok: (l, t, x, z) => (x - car.pos.x) * f.x + (z - car.pos.z) * f.z < 0 && l.ux * (car.pos.x - x) + l.uz * (car.pos.z - z) > 0 }); if (!q || E.dead) break;
      const v = await wheel(E, type, q.x, q.z, q.yaw, { paint, dress, health: 900 }); if (!v) return; v.body.setLinvel({ x: q.l.ux * 11, y: 0, z: q.l.uz * 11 }, true); extra(E, v); E.hunters.push({ v, C: { pts: [], i: 0, rt: 0, aggr: 1 }, far: 0 });
    }
    E.came = E.hunters.length ? 1 : 2; if (E.came === 1) say(E.tale === 'bride' ? 'The <b>wedding</b> is behind you. Lose them.' : 'The <b>photographers</b> are behind you. Lose them.', 4);
  },
  go(E, dt, car) {
    const S = E.S, g = G(); if (!car || car !== E.car || !good(E.car)) return this.alone(E); const s = kmh(car), nm = S.who.split(',')[0]; if (car.health < E.h0 - 90) { E.h0 = car.health; E.bumps = (E.bumps || 0) + 1; if (!S.thrill && E.bumps % 2) voice(nm, pick(['Ow! My head!', 'Was that a person?', 'You have a licence? Do not answer.']), 3); else if (S.thrill) E.joy += 6; }
    if (S.to) { E.left -= dt; g.hud.timer(Math.max(0, E.left)); if (E.stT > 7 && (E.moan = (E.moan ?? 0) - dt) <= 0) { E.moan = 11 + rnd() * 5; shot('scream_f', car.pos, 0.18, { bus: 'voice' }); voice(nm, pick(['Aaaah!', 'Was that a speed bump?!', 'Red light? What red light!']), 2.5); } const d = hyp(E.to.x - car.pos.x, E.to.z - car.pos.z); if (d < 14 && s < 14) { g.hud.timer(null); return this.done(E, 'saved', pick(S.bye)); } if (E.left <= 0) { g.hud.timer(null); shot('scream_f', car.pos, 0.3, { bus: 'voice' }); K().award(150, 3, 0, 'For the cleaning'); return this.done(E, 'late', S.miss, true); } return; }
    if (S.thrill) { const air = car.dyn && car.dyn.air > 0.25, slide = car.slip > 0.4 && s > 35; if (s > 105) E.joy += dt * (3 + (s - 105) * 0.06); if (slide) E.joy += dt * 9; if (air) E.joy += dt * 28; E.dull = s < 45 ? (E.dull || 0) + dt : 0; const step = Math.floor(E.joy / 22); if (step > (E.step || 0) && E.joy < 100) { E.step = step; voice('Abuela Rosa', S.more[(step - 1) % S.more.length], 3); shot('ui_streak', null, 0.08, { bus: 'ui', rate: 1 + step * 0.12 }); } if (E.dull > 16 && !E.told2) { E.told2 = 1; voice('Abuela Rosa', S.slow, 3); } if (E.dull > 40 || E.stT > 200) { K().award(60, 1, 0, 'A tip and a sweet'); return this.done(E, 'dull', 'Let me out. I walk.', true); } if (E.joy >= 100) { style(400, 'Thrill ride'); return this.done(E, 'thrilled', S.bye); } return; }
    if (S.heat) { if (!E.found && E.stT > 9) { E.found = 1; star(S.heat, car.pos); voice(nm, S.found, 4); } E.calm = E.found && g.police.wanted === 0 ? (E.calm || 0) + dt : 0; if (E.calm > 2) { style(300, 'Shook them off'); return this.done(E, 'delivered', S.bye); } if (E.stT > 330) return this.done(E, 'long', 'I walk from here.', true); return; }
    if (!E.called && E.stT > S.late) { this.hunt(E); } if (!E.came) return;
    let near = 0; for (const h of E.hunters) { const v = h.v; if (h.out || !good(v)) continue; const d = flat(v.pos, car.pos), b = blows(v); h.far = d > 130 ? h.far + dt : 0; h.stk = Math.abs(v.speed) < 0.8 && d > 14 ? (h.stk || 0) + dt : 0; if (v.dead || v.health < 380 || b > 30 || h.far > 3 || h.stk > 7) { h.out = 1; v.stays = true; K().park(v); if (b > 8) style(150, 'Took one out'); continue; } near++; hunt(v, h.C, car, dt, d < 9 ? Math.max(4, Math.abs(car.speed)) : 0); v.siren = false;
      if (v.press && d < 28 && (h.fT = (h.fT ?? 0.6) - dt) <= 0) { h.fT = between(0.25, 1.3); const a = v.group.localToWorld(_p.set(rnd() < 0.5 ? -0.7 : 0.7, v.T.H * 0.85, v.T.L * 0.28)); glow(a, _v.set(0, 0, 0), 0.07, 0.9, 2, [6, 6, 7, 1], [3, 3, 4, 0], 0); if (g.sky.lamps > 0.3) g.fx.flash(a, 0xeaf0ff, 90, 0.07, 18); shot('ui_tick', a, 0.3, { rate: 0.7 }); }
      if (E.canT !== undefined && Math.abs(v.speed) > 5 && d < 60 && (E.canT -= dt) <= 0) { E.canT = 0.09 + rnd() * 0.16; shot('clink', v.pos, 0.35, { rate: 0.6 + rnd() * 0.5, gap: 0.05 }); if (rnd() < 0.4) g.fx.sparks(v.group.localToWorld(_p.set((rnd() - 0.5), 0.05, -v.T.L / 2 - 1)), 1); } }
    if (S.offer && !E.asked && E.stT > 13 && near && HWX.offer && !HWX.offer.now) { E.asked = 1; const O = S.offer; HWX.offer({ id: 'groom', from: O.from, now: 1, line: O.line, yes: O.yes, sec: 8, ok: () => !E.dead && E.st === 'go', go: () => { K().award(O.pay, -4, 4, 'Paid by the groom'); this.done(E, 'sold', O.cry, true); }, pass: () => {} }); }
    if (!near && E.hunters.length) { E.lost += dt; if (E.lost > 1.2) { style(250, 'Lost them'); return this.done(E, 'free', S.bye); } } if (E.came === 2 && E.stT > 25) return this.done(E, 'free', S.bye); if (E.stT > 210) return this.done(E, 'long', S.bye);
  },
  // it is over: say goodbye when the car is slow enough
  done(E, how, words, poor) { const S = E.S; if (E.st !== 'go') return; E.how = how; phase(E, 'bye'); voice(S.who.split(',')[0], words, 5); if (!poor) { K().bump('lift'); K().award(S.win[0], S.win[1], S.heat ? 6 : 0, S.win[2]); } E.max = E.t + 25; E.out = 0; this.hop(E); },
  hop(E) { const c = E.mate, v = E.car; if (!c) return; const go = () => { if (!c.root.parent) return; unboard(E, c, v, { init: (e) => { if (E.S.wear) E.S.wear(e.c); }, brain: (e, dt) => { if (!E.dead) { stop(e, dt); const p = me(); turnTo(e, dt, p.x, p.z); if (E.how !== 'sold' && E.how !== 'dull') cheer(e, ['m_wave_01', 'm_cheer_01']); } } }); }; if (good(v) && Math.abs(v.speed) > 4) { E.hopWait = go; E.stT = -20; } else go(); },
  alone(E) { const c = E.mate; phase(E, 'bye'); E.how = 'left alone'; if (c) { voice(E.S.who.split(',')[0], pick(['Hey! And me?', 'Typical. Men and their feet.', 'I can not even drive!']), 3); unboard(E, c, E.car); } },
  clean(E) { for (const c of [...(E.riders || [])]) if (good(E.car) && E.car.pos) unboard2(E, c); leave(E); },
});
// the event ends while somebody still sits in his car (he died, took a job …): they get out where the car stands
function unboard2(E, c) { const v = E.car, d = v.doorWorld(-1), name = c.T.name, L = c.outfit; K().dropChar(c); E.chars = E.chars.filter((q) => q !== c); K().mkPed({ x: d.x, z: d.z, h: v.yaw(), names: [name], init: (e) => { if (L) e.c.dress(L); } }).then((e) => e && K().dropPed(e, true)); }
// whoever waits for the car to stop gets out as soon as it is slow
HWX.tick.push(() => { const E = HWX.life && HWX.life.ev; if (!E || !E.hopWait) return; if (!good(E.car) || Math.abs(E.car.speed) < 4 || E.stT > -8) { const f = E.hopWait; E.hopWait = null; E.stT = 0; f(); } });
