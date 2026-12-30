// Somebody steals HIS car while he is away from it: the glass breaks, the alarm howls, and off it goes, right past him if the street allows it. Get it back: by car, with
// bullets in the tyres, or by standing in the way. The thief drops what was in his pockets. If he gets away, the car is left somewhere and the map shows where.
import { HWX } from '../../core/hooks.js';
import { add, open, phase, close, actor, leave, away2, blows, flats, shot, say, voice, style, flee, pick, rnd, hyp, away, good, me, onFoot, seesIt, G, K } from './stage.js';

const LINES = ['Nice car! Bad lock!', 'Thanks for the lift!', 'I leave you the bus stop!', 'You should not have parked here!'], FOUND = { t: 0, v: null, b: null };
let mine = null; // the car he drove last. (player.lastCar forgets it when it was left in a driving lane, and that is where he leaves most of them)
const target = () => { const v = mine; if (!v || !good(v) || v.dead || v.driver || (v.ai && v.ai.path) || v.turret || v.isPolice || v.army || v.T.L > 7 || v.health < 350 || (v.flats || 0) > 1 || Math.abs(v.speed) > 1 || v.worldDir(0, 1, 0).y < 0.8) return null; const d = away(v.pos); return d > 16 && d < 130 ? v : null; };

add('thief', {
  target, w: () => (onFoot() && target() ? 3 : 0), wanted: [0, 1], at: 'foot',
  async begin() {
    const v = target(); if (!v) return null; const p = v.pos, f = v.forward(), r = { x: f.z, z: -f.x }; let at = null; for (const [s, b] of [[9, -4], [9, 5], [12, 0], [-9, -5], [-9, 5], [4, -14], [4, 14], [-4, 14]]) { const x = p.x + r.x * s + f.x * b, z = p.z + r.z * s + f.z * b, y = K().gy(x, z, 3); if (y > -0.3 && y < 0.8 && K().clearAt(x, z, y, 0.5) && !G().physics.ray(x, y + 0.8, z, (p.x - x) / hyp(p.x - x, p.z - z), 0, (p.z - z) / hyp(p.x - x, p.z - z), hyp(p.x - x, p.z - z) - 2.4, 1)) { if (!at || !seesIt(x, z)) at = { x, z }; if (!seesIt(x, z)) break; } }
    if (!at) return null; const E = open('thief', 'Your car', p.x, p.z, { ic: '!', col: '#ff5a3a', max: 200, far: 520 }); E.v = v; E.at = { x: p.x, z: p.z }; E.man = await actor(E, { ...at, h: Math.atan2(p.x - at.x, p.z - at.z), male: 1, join: 1, dress: [0x2a3856, 0x232428, 0xd9d8d4], hp: 60, brain: (e, dt) => this.man(E, e, dt) }); if (!E.man) { if (!E.dead) close(E, 'spawn'); return null; } phase(E, 'sneak'); return E;
  },
  man(E, e, dt) {
    if (e.state === 'flee') e.state = 'walk'; const v = E.v; if (E.st === 'out' || !good(v) || v.driver) return void flee(e, dt, me(), 5.1); const d = v.doorWorld(1), far = hyp(d.x - e.pos.x, d.z - e.pos.z);
    if (far > 0.7) { e.steer(dt, d.x, d.z, away(e.pos) < 14 ? 4.6 : 2.3, 8); return; } e.speed = 0; e.heading = v.yaw() - Math.PI / 2; E.pick = (E.pick || 0) + dt; if (!E.glass) { E.glass = 1; G().audio.play('glass', { pos: v.pos, vol: 0.9 }); v.alarmT = 9; v.door(1, 1.6); } if (E.pick > 1.1) this.go(E, e);
  },
  async go(E, e) { if (E.st !== 'sneak') return; const name = e.c.T.name, L = e.c.outfit; K().dropPed(e); E.peds = []; E.man = null; return this.drive(E, name, L); },
  async drive(E, name, L) { phase(E, 'in'); const v = E.v; const c = await K().mkChar(name); if (!c) return close(E, 'spawn'); if (E.dead) return K().dropChar(c); if (L) c.dress(L); K().seatIn(v, c); E.chars.push(c); v.wheelman = c; v.parked = false; v.ai = null; v.brake = 0; v.handbrake = false; v.body.wakeUp(); v.blow = 0; v.mission = true; phase(E, 'run'); E.hp = v.health; E.A = this.way(E); K().ping(); say('Somebody is <b>stealing your car</b>!', 5); shot('starter', v.pos, 0.4); },
  // past him if the streets allow it: he should see it
  way(E) { const p = me(), first = !E.A; return away2(E.v, first ? 60 : 260, first ? 420 : 620, first && away(E.v.pos) > 25 ? p : null) || away2(E.v, 160, 700); },
  tick(E, dt) {
    if (E.st === 'init') return; E.stT += dt; const v = E.v, P = G().player; if (!good(v)) return close(E, 'gone'); E.blip.x = v.pos.x; E.blip.z = v.pos.z; const d = away(v.pos), s = Math.abs(v.speed);
    if (E.st === 'sneak') { if (P.vehicle === v || E.stT > 40) return close(E, 'too late'); if (E.man && !E.man.alive) { K().award(120, 4, 0, 'Car thief stopped'); return close(E, 'stopped early'); } return; }
    if (E.st === 'run') {
      if (P.vehicle === v) return this.back(E, 'jumped in'); if (!E.A || K().drive(v, E.A, dt, 21)) E.A = this.way(E); if (d < 16 && !E.taunt && s > 4) { E.taunt = 1; voice('Car thief', pick(LINES), 3.5); G().audio.horn(v); } E.stk = s < 1 && E.stT > 4 ? (E.stk || 0) + dt : 0; blows(v);
      if (v.dead) { K().award(0, 0, 0, 'Your car is gone'); return close(E, 'wrecked', 'There goes your car. And the thief.'); } if ((v.blow || 0) > 17 || flats(v) > 0 && s < 12 || v.health < E.hp - 320 || E.stk > 7) return this.out(E); if (d > 330 || E.stT > 110) { this.lost(E); return close(E, 'escaped', 'He got away. Your car will turn up <b>on the map</b>.'); } return;
    }
    if (E.st === 'out') { K().park(v); if (P.vehicle === v) return this.back(E, 'back'); if (E.pk && K().pickTick(E.pk, dt)) { K().dropPick(E, E.pk); E.pk = null; K().award(140 + ((rnd() * 200) | 0), 0, 0, 'His wallet'); } if (E.stT > 45 || d > 160) return close(E, 'left'); }
  },
  // it stands: he falls out of the door and runs
  out(E) { const v = E.v, c = v.wheelman; phase(E, 'out'); K().park(v); v.alarmT = 0; if (!c) return; v.wheelman = null; const name = c.T.name, L = c.outfit, d = v.doorWorld(1); K().dropChar(c); E.chars = []; v.door(1, 2); actor(E, { x: d.x, z: d.z, h: v.yaw() + 1.57, names: [name], hp: 50, brain: (e, dt) => this.man(E, e, dt), init: (e) => L && e.c.dress(L), dead: (e, by) => { if (by === G().player && !E.pk) E.pk = K().pickup(e.pos.x + 0.6, e.pos.z, 'wallet'); }, hurt: (e) => { if (!E.pk) E.pk = K().pickup(e.pos.x, e.pos.z, 'wallet'); } }).then((e) => { E.man = e; }); if (away(v.pos) < 90) voice('Car thief', pick(['Okay, okay! Keep it!', 'It pulls to the left anyway!', 'I only wanted to park it better!']), 3.5); },
  back(E, how) { const v = E.v; v.mission = false; v.alarmT = 0; K().award(150, 6, 0, 'Car recovered'); style(200, 'Not today'); K().bump('thief'); close(E, how); },
  lost(E) { const v = E.v; v.mission = false; G().player.lastCar = v; K().park(v); FOUND.v = v; FOUND.t = 240; },
  clean(E) { if (E.pk) K().dropPick(E, E.pk); const v = E.v; E.cars = []; if (v) { if (good(v)) G().player.lastCar = v; v.mission = false; if (v.wheelman) { for (const c of E.chars) K().dropChar(c); E.chars = []; v.wheelman = null; } if (good(v) && G().player.vehicle !== v) K().park(v); } leave(E); },
});
// somebody else's thief (the crook from the burning car): he is at the car already
export async function runOff(v, name, look) { const E = open('thief', 'Your car', v.pos.x, v.pos.z, { ic: '!', col: '#ff5a3a', max: 200, far: 520 }); E.v = v; E.at = { x: v.pos.x, z: v.pos.z }; await HWX.life.EVS.thief.drive(E, name, look); return E; }
// where the lost car stands now: a mark on the map for four minutes
HWX.tick.push((g, dt) => {
  const p = g.player; if (p.state === 'car' && p.vehicle) mine = p.vehicle; else if (mine && !good(mine)) mine = null;
  if (!FOUND.v) return; const v = FOUND.v, B = HWX.life.bl; if ((FOUND.t -= dt) <= 0 || !good(v) || v.driver || away(v.pos) < 9) { B.delete(FOUND.b); FOUND.v = FOUND.b = null; return; }
  if (!FOUND.b) { FOUND.b = { x: v.pos.x, z: v.pos.z, col: '#8dff9a', ic: 'C' }; B.add(FOUND.b); } FOUND.b.x = v.pos.x; FOUND.b.z = v.pos.z;
});
