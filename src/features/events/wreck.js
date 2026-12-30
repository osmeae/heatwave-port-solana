// A car lies on its roof and burns, and somebody is still inside. The fire grows; pull them out in time and the car blows up behind the two of you. Who it was shows afterwards,
// and some of them pay back later: the officer makes a star disappear, the accountant's boss sends money, the crook repays you in his own way.
import { HWX } from '../../core/hooks.js';
import { add, open, phase, close, lane, kerb, wheel, actor, leave, use, fire, shot, Drone, voice, say, style, stop, turnTo, cheer, flee, pick, rnd, hyp, away, good, me, onFoot, animate, ring, scatter, lean, G, K, V } from './stage.js';
import { runOff } from './thief.js';

const WHO = {
  boss: { who: 'Sweaty man', dress: [0xaebfd2, 0x34363b, 0x1f1f22], male: 1, line: 'I count money for people. They will hear of this.', pay: [300, 7], later: { sec: 150, text: 'My accountant is alive. My books are not.', from: 'Unknown number', cash: 2500 } },
  cop: { who: 'Officer Reyes', cop: 1, line: 'I owe you one. A big one.', pay: [0, 10], favour: 1 },
  chef: { who: 'Chef Coco', dress: [0xf4f1ea, 0x232428, 0x1f1f22], line: 'My soup! It was in the boot!', pay: [250, 6] },
  crook: { who: 'Skinny kid', dress: [0x64222d, 0x2d3c5a, 0xd9d8d4], male: 1, line: 'You saved my life! Is that your car?', pay: [80, 5], rob: 1 },
  star: { who: 'Lola Vance', dress: [0xc9a227, 0x15161a, 0x15161a], fem: 1, line: 'Did anybody film that? Please say no.', pay: [900, 8] },
};
const LATER = []; // what comes back to him later: { t, fn }
let favour = 0;

add('wreck', {
  w: () => 1.2, wanted: [0, 1], WHO, later: LATER,
  async begin() {
    const q = lane({ min: 90, max: 190, side: 'outer', len: 45, pad: 14, ahead: 1.4 }); if (!q) return null; const k = kerb(q, 1.4), E = open('wreck', 'Burning car', q.x, q.z, { ic: '!', col: '#ff7a1a', max: 150, far: 230 }); E.k = k; const kind = this.next || pick(Object.keys(WHO)); this.next = null; E.S = WHO[kind];
    const yaw = q.yaw + (rnd() - 0.5) * 1.6, v = await wheel(E, pick(['sedan', 'hatch', 'estate', 'coupe']), q.x, q.z, yaw, { driver: false, health: 420 }); if (!v) return null; E.v = v; v.stays = true; v.body.setRotation(quat(yaw), true); v.body.setTranslation({ x: q.x, y: v.T.H + 0.12, z: q.z }, true); v.throttle = 0;
    if (G().traffic.hwHz) G().traffic.hwHz.set(v, 600); E.left = 44; E.crackle = new Drone('fire', { ref: 9, far: 120 }); E.end.push(() => E.crackle.stop()); ring(E, q.x, q.z, 9, 14, lean() ? 3 : 7, (x, z) => hyp(x - k.x, z - k.z) < 16 && (x - q.x) * k.nx + (z - q.z) * k.nz > 2); phase(E, 'burn'); return E;
  },
  tick(E, dt) {
    if (E.st === 'init' || !E.v) return; E.stT += dt; const v = E.v, d = away(v.pos), g = G(); if (!good(v)) return close(E, 'gone'); if (E.st !== 'bye') animate(E, dt, 'fear');
    if (E.st === 'burn' || E.st === 'pull') {
      if (d < 70 || E.told) E.left -= dt; const heat = 1 - E.left / 44; if (d < 140) fire(v.group.localToWorld(new V(0, 0.55, v.T.L * 0.34)), dt, 0.45 + 1.7 * heat, 0.8 + heat * 0.8); E.crackle.at(v.pos, 0.35 + 0.5 * heat); v.health = Math.max(150, 420 - heat * 260);
      if (!E.told && d < 80) { E.told = 1; K().ping(); voice('A voice', 'HELP! I am stuck! It is going to blow!', 5); } if (E.told && (E.knock = (E.knock ?? 1) - dt) <= 0) { E.knock = 0.5 + rnd() * 1.6; shot('hit_body', v.pos, 0.35, { rate: 0.7 }); if (rnd() < 0.25) shot(E.S.fem ? 'scream_f' : 'scream_m', v.pos, 0.3, { bus: 'voice' }); }
      if (v.dead || E.left <= 0) return this.boom(E, true);
      const P = g.player, near = onFoot() && v.gapTo(me().x, me().z) < 1.5; if (E.st === 'burn' && near) use('Pull them out', () => { phase(E, 'pull'); P.vel.set(0, 0, 0); }); if (E.st === 'pull') { if (!near) { P.c.stopGesture(0.2); return void phase(E, 'burn'); } P.c.playGesture('m_crouch_idle', true, 0.2); g.hud.prompt('use', 'Pulling…', 0.3); if (E.stT > 1.5) { P.c.stopGesture(0.2); this.out(E); } } return;
    }
    if (E.st === 'free') { E.left -= dt; fire(v.group.localToWorld(new V(0, 0.5, v.T.L * 0.3)), dt, 2.2, 1.6); E.crackle.at(v.pos, 0.9); if (E.left <= 0 || (d > 9 && E.stT > 1.8)) return this.boom(E, false); return; }
    if (E.st === 'thanks') { if (E.stT > 1.6 && !E.said) { E.said = 1; voice(E.S.who, E.S.line, 5); const [cash, rep] = E.S.pay; K().award(cash, rep, 0, 'Pulled from the fire'); K().bump('rescue'); this.after(E); } if (E.stT > 8) return close(E, 'saved'); return; }
    if (E.st === 'bye' && E.stT > 5) return close(E, 'too late');
  },
  async out(E) {
    const v = E.v, S = E.S; phase(E, 'free'); E.left = 4.6; const p = me(), dx = p.x - v.pos.x, dz = p.z - v.pos.z, l = hyp(dx, dz) || 1; shot('door_open', v.pos, 0.6); style(150, 'Into the fire'); voice(S.who, 'RUN!', 2);
    const e = await actor(E, { x: p.x + (dz / l) * 0.8, z: p.z - (dx / l) * 0.8, h: Math.atan2(dx, dz), ...(S.dress ? { dress: S.dress } : {}), cop: S.cop, male: S.male, fem: S.fem, guilt: !S.cop, hp: 90, brain: (q, dt) => this.saved(E, q, dt) }); E.man = e;
  },
  saved(E, e, dt) { const p = me(); if (e.state === 'flee') e.state = 'walk'; const from = E.v ? E.v.pos : p, d = hyp(e.pos.x - from.x, e.pos.z - from.z); if (E.st === 'free' || d < 11) return void flee(e, dt, from, 4.9); if (E.robs) { const c = E.robs, q = good(c) && !c.driver ? c.doorWorld(1) : null; if (!q) return void flee(e, dt, p, 4.8); if (hyp(q.x - e.pos.x, q.z - e.pos.z) > 0.8) return void e.steer(dt, q.x, q.z, 4.4, 9); return this.steal(E, e, c); } stop(e, dt); turnTo(e, dt, p.x, p.z); if ((e.gT = (e.gT ?? 0) - dt) <= 0) { e.gT = 4; cheer(e, ['m_claphands_01', 'm_wave_01', 'm_gestic_talk_excited_02']); } },
  // what the saved one does for him, or to him
  after(E) {
    const S = E.S, g = G(); if (S.favour) favour = 900; if (S.later) LATER.push({ t: S.later.sec, fn: () => { voice(S.later.from, S.later.text, 5); K().award(S.later.cash, 2, 2, 'A brown envelope'); } });
    if (S.rob) { const c = g.player.lastCar; if (good(c) && !c.driver && away(c.pos) < 60 && !c.turret && !c.dead) { E.robs = c; E.max = E.t + 30; } }
  },
  steal(E, e, v) { E.robs = null; const name = e.c.T.name, L = e.c.outfit; K().dropPed(e); E.peds = E.peds.filter((q) => q !== e); voice(E.S.who, 'Sorry! Life is short! You said so!', 4); close(E, 'robbed'); if (good(v) && !v.driver && !HWX.life.ev) runOff(v, name, L); },
  boom(E, lost) { const v = E.v; if (!v.dead) v.explode(); G().cam.shake(0.6); E.left = 0; if (lost) { phase(E, 'bye'); scatter(E, v.pos); if (E.told && away(v.pos) < 90) say('Too late.', 3); } else { phase(E, 'thanks'); E.max = E.t + 24; } },
  clean(E) { scatter(E, 0); leave(E); },
});
const quat = (yaw) => ({ x: Math.sin(yaw / 2), y: 0, z: Math.cos(yaw / 2), w: 0 }); // upside down, turned by yaw

HWX.tick.push((g, dt) => {
  if (!(dt > 0) || g.state !== 'play') return; for (let i = LATER.length - 1; i >= 0; i--) { const q = LATER[i]; if ((q.t -= dt) > 0 || g.police.wanted || (g.missions && (g.missions.active || g.missions.hwAct)) || g.player.state === 'dead') continue; LATER.splice(i, 1); K().ping(); q.fn(); }
  // the officer's favour: the next lonely star goes away by itself
  if (favour > 0) { favour -= dt; const P = g.police; if (P.wanted === 1 && P.law.t - P.law.lastT > 4) { favour = 0; P.escape(); voice('Officer Reyes', 'Wrong car, boys. Let that one go.', 5); K().ping(); } }
});
