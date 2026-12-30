// Money falls from the sky. A small aircraft with a coughing engine comes in low and loses its load over the street: notes flutter down, people run onto the road and grab, cars
// stop. Then its owners come for it, the police want to "count" it, or nobody comes at all. Once in a while it is confetti with a phone number on it, and that number answers.
import { add, open, phase, close, lane, wheel, actor, bail, gunner, flee, leave, lure, cash, blows, star, style, voice, say, shot, Drone, smoke, stop, pick, rnd, hyp, good, up, me, myCar, lean, G, K, V } from './stage.js';

const _p = new V(), _v = new V(), OWNERS = ['Don Ramiro', 'The Bishop', 'Miss Clean'], SUIT = [0x1f2128, 0x1f2128, 0x101012];
let plane = null;
function build() { const k = new (K().MK)(); k.at(0, 0, 0); k.cylz(0, 0, -3.4, 1.2, 0.34, 0.72, 10, 0xe8e2d2, 1.05).cylz(0, 0, 1.2, 2.7, 0.72, 0.5, 10, 0xc23a2a).cylz(0, 0, 2.7, 3.1, 0.2, 0.06, 8, 0x2a2c30).box(-5.4, 0.62, -0.1, 5.4, 0.74, 1.5, 0xe8e2d2).box(-1.7, 0.1, -3.7, 1.7, 0.18, -2.9, 0xe8e2d2).box(-0.05, 0.1, -3.8, 0.05, 1.35, -2.9, 0xc23a2a).box(-0.6, 0.35, 0.2, 0.6, 0.72, 1.3, 0x1a2a38).box(0.6, -0.35, -1.6, 0.78, 0.4, -0.2, 0x17191d).cylx(-1.05, -0.95, -1.05, 1.1, 0.3, 8, 0x17181b).cylx(0.95, 1.05, -1.05, 1.1, 0.3, 8, 0x17181b).box(-1, -1.05, 1.05, 1, -0.98, 1.15, 0x5a5e64); const m = k.mesh(false); m.hwKeep = 1; const b = new (K().MK)(); b.at(0, 0, 0); b.box(-1.15, -0.06, 3, 1.15, 0.06, 3.03, 0x17181b); const pr = b.mesh(false); m.add(pr); m.prop = pr; return m; }

add('moneyrain', {
  w: () => 0.9, wanted: [0, 1],
  async begin() {
    const q = lane({ min: 30, max: 95, len: 45, pad: 14, free: 0, ahead: 1.6, seen: true, ok: (l) => l.rd.pos !== undefined && l.ax > -735 }); if (!q) return null; const E = open('moneyrain', 'Money from the sky', q.x, q.z, { ic: '$', col: '#3fbf5a', max: 170, far: 260 }); E.q = q; const a = q.yaw + (rnd() < 0.5 ? 0 : Math.PI);
    E.dx = Math.sin(a); E.dz = Math.cos(a); E.pl = (plane ||= build()); E.s = -330; E.h = 34; K().scene().add(E.pl); E.end.push(() => E.pl.removeFromParent()); E.hum = new Drone('motor', { ref: 34, far: 520 }); E.end.push(() => E.hum.stop()); E.how = this.next || pick(['owners', 'owners', 'police', 'none', 'phone']); this.next = null; cash.label = 'Out of the air'; phase(E, 'fly'); return E;
  },
  tick(E, dt) {
    if (E.st === 'init') return; E.stT += dt; if (E.s < 700) this.fly(E, dt);
    if (E.st === 'fly') { if (E.s > -190 && !E.told) { E.told = 1; K().ping(); say('That aircraft is <b>losing something</b>.', 4); } if (E.s > 45) { phase(E, 'rain'); } return; }
    if (E.st === 'rain') {
      if (!E.crowd && E.stT > 1.2) { E.crowd = 1; lure(E, E.x, E.z, 55, lean() ? 4 : 9, (p, t) => this.grab(E, p, t)); shot('scream_f', { x: E.x, y: 1, z: E.z }, 0.35, { bus: 'voice' }); } if (E.stT > 14 && !E.came) { E.came = 1; if (E.how === 'owners') this.owners(E); else if (E.how === 'police') { voice('Police radio', 'That money is evidence. All of it.', 4); shot('chatter', null, 0.12, { bus: 'voice' }); E.law = 1; } else if (E.how === 'phone') E.ring = 3; }
      if (E.law && cash.n > (E.lawN ??= cash.n) + 4 && !E.star) { E.star = 1; star(1); } if (E.ring && (E.ring -= dt) <= 0) { E.ring = 0; voice('Voice on the phone', 'Finders keepers. Tell nobody it was my wife’s idea.', 5); }
      if (E.cars.length) this.gang(E, dt); const left = cash.L.length; if (E.stT > 12 && (!left || E.stT > 75) && (E.stT > 90 || !(E.gun || []).some(up))) { if (cash.got > (E.got0 ?? 0) + 1500) style(200, 'Made it rain'); return close(E, 'over'); } }
  },
  fly(E, dt) {
    E.s += 52 * dt; const m = E.pl, x = E.x + E.dx * E.s, z = E.z + E.dz * E.s, y = E.h + 6 * Math.sin(E.s * 0.013) + Math.max(0, E.s - 60) * 0.12, w = 0.22 * Math.sin(E.t * 1.9); m.position.set(x, y, z); m.rotation.set(-0.03 - 0.05 * Math.cos(E.s * 0.013), Math.atan2(E.dx, E.dz), w, 'YXZ'); m.prop.rotation.z += dt * 38; const bad = Math.sin(E.t * 7) + Math.sin(E.t * 11.3) > 0.9; E.hum.at(m.position, bad ? 0.35 : 0.85, (bad ? 0.7 : 1.05) * 0.9);
    if (rnd() < dt * 22) smoke(_p.set(x - E.dx * 2, y, z - E.dz * 2), _v.set(E.dx * 6, 0.4, E.dz * 6), 2.4, 0.5, 2.6, [0.25, 0.25, 0.26, 0.5], [0.5, 0.5, 0.52, 0], 0.8, -0.1); if (E.s > -42 && E.s < 40 && (E.n = E.n || 0) < (lean() ? 55 : 150)) for (let i = rnd(); i < dt * (lean() ? 34 : 92); i++) { E.n++; const v = pick([20, 20, 20, 50, 50, 100]); cash.drop(x + (rnd() - 0.5) * 3, y - 0.8, z + (rnd() - 0.5) * 3, v, E.dx * 16 + (rnd() - 0.5) * 11, -4 - rnd() * 4, E.dz * 16 + (rnd() - 0.5) * 11); }
  },
  // people of the street: run to the nearest note, bend down, on to the next; some dance under it
  grab(E, p, dt) { const falling = E.stT < 6; const c = cash.nearest(p.pos.x, p.pos.z, 34); p.onRoad = p.y < 0.09; if (!c || (falling && !c.on)) { stop(p, dt); if (!p.c.gesture) p.c.playGesture(pick(['m_cheer_01', 'm_cheer_02', 'm_wave_01', 'm_dancing_neutral']), true, 0.25); if (!c && !falling) { p.state = 'walk'; p.brain = null; p.onRoad = false; G().peds.assignNearestRing(p); } return; } if ((p.bend = (p.bend || 0) - dt) > 0) { stop(p, dt); return; } if (p.c.gesture) p.c.stopGesture(0.2); if (p.steer(dt, c.x, c.z, 4.3, 9) < 0.7 && cash.take(p.pos.x, p.pos.z, 1)) { p.bend = 0.55; p.c.playGesture('m_crouch_idle', true, 0.15); } G().peds.dodge(p, dt); },
  async owners(E) {
    const who = (E.boss = pick(OWNERS)); let q = null; for (let i = 0; i < 5 && !q; i++) q = lane({ min: 75, max: 150 + i * 25, len: 30, free: 8, ahead: -0.3 }); if (!q) return; const v = await wheel(E, 'suv', q.x, q.z, q.yaw, { paint: '#121317', dress: SUIT, health: 1300 }); if (!v) return; E.suv = v; const T = G().traffic, r = T.route(T.nearestNode(v.pos), T.nearestNode(E)); E.A = { pts: K().lanePts(r, true).concat([[E.x, E.z]]), i: 0, aggr: 1, arr: 13 }; voice(who, 'That is MY money. Nobody moves!', 5);
  },
  gang(E, dt) {
    const v = E.suv; if (!v) return; if (E.gun) { if (E.gun.length && !E.gun.some(up) && !E.won) { E.won = 1; K().award(400, 5, 5, `${E.boss} sends nobody else`); } return; } if (!good(v) || v.dead) { E.gun = []; return; } blows(v); if (G().player.vehicle === v || K().drive(v, E.A, dt, 21) || hyp(v.pos.x - E.x, v.pos.z - E.z) < 16 || (E.drT = (E.drT || 0) + dt) > 22) { E.gun = []; K().park(v); v.stays = true; const br = (e, t) => this.owner(E, e, t), dead = () => K().award(90, 0, 2, 'One less');
      bail(E, v, { hp: 80, brain: br, dead }).then((e) => e && E.gun.push(e)); const d = v.doorWorld(-1); if (!lean()) actor(E, { x: d.x, z: d.z, male: 1, dress: SUIT, hp: 80, brain: br, dead }).then((e) => e && E.gun.push(e)); G().peds.panic(v.pos.clone(), null, 40); shot('gun_pistol', v.pos, 0.7, { bus: 'weapon', ref: 20, far: 500 }); }
  },
  // they want it back from whoever took most of it: him
  owner(E, e, dt) { if (e.state === 'flee') e.state = 'walk'; const P = G().player, rich = cash.n > 3 || e.hitByMe || myCar(); if (!gunner(E, e, dt, () => (rich ? [P] : []), { mine: 5, range: 40 })) { const c = cash.nearest(e.pos.x, e.pos.z, 30); if (c) { if (e.steer(dt, c.x, c.z, 3.4, 8) < 0.8) cash.take(e.pos.x, e.pos.z, 1); } else if (E.stT > 50) flee(e, dt, P.renderPos, 1.6); } },
  clean(E) { leave(E); },
});
