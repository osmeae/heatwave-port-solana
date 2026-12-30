// The police are behind him, and an old friend drives a blue lorry with its doors open and the ramp down. Whoever gets rid of his shadows for a moment and drives up into it is gone:
// a few streets further on he rolls out again, in another colour, with other plates and without a star.
import { HWX } from '../../core/hooks.js';
import { add, open, phase, close, lane, wheel, away2, leave, thing, fix, shot, voice, style, blows, pick, hyp, flat, good, myCar, G, K, V } from './stage.js';

const WHO = 'Abuela Rosa', PRICE = 600, COLOURS = ['#e9e6df', '#121316', '#1d4f91', '#e06a1a', '#a7acb2', '#2f6b34', '#6a2a7a'], _l = new V();
let since = 0; // seconds of this chase

add('hideout', {
  at: 'car', wanted: [2, 4], w: () => (since > 22 && myCar() && !myCar().turret && myCar().T.L < 6 ? 3 : 0), get since() { return since; }, set since(x) { since = x; },
  async begin() {
    const car = myCar(); if (!car || !G().vehicles.ready('truck')) return null; const w = car.velocity(), s = hyp(w.x, w.z), f = car.forward(), hx = s > 4 ? w.x / s : f.x, hz = s > 4 ? w.z / s : f.z; let q = null; for (let i = 0; i < 5 && !q; i++) q = lane({ min: 70, max: 170 + i * 30, side: 'inner', len: 40, ahead: 2, ok: (l) => l.ux * hx + l.uz * hz > (i < 3 ? 0.7 : -0.2) }); if (!q) return null;
    const E = open('hideout', 'A way out', q.x, q.z, { ic: 'R', col: '#5aa9ff', max: 120, far: 420 }); const v = await wheel(E, 'truck', q.x, q.z, q.yaw, { paint: '#2f6fb0', health: 3000, name: G().lib.templates.has('Female_Adult_13') ? 'Female_Adult_13' : pick(G().peds.civF), dress: [0x7b4a63, 0x757880, 0x4b3323] }); if (!v) return null; E.v = v; v.body.setLinvel({ x: q.l.ux * 9, y: 0, z: q.l.uz * 9 }, true); E.A = away2(v, 350, 1100) || away2(v);
    const L = v.T.L / 2, H = v.T.H; fix(E, v, thing(E, 0, 0, 0, 0, (k) => { k.quad([-1.02, 0.95, -L - 0.03], [1.02, 0.95, -L - 0.03], [1.02, H - 0.25, -L - 0.03], [-1.02, H - 0.25, -L - 0.03], [0, 0, -1], 0x08090b); for (const x of [-1, 1]) { k.box(x * 1.14 - 0.04, 0.95, -L - 1.05, x * 1.14 + 0.04, H - 0.25, -L, 0x2a5f98); k.quad([x * 0.95 - 0.28, 0.12, -L - 3.1], [x * 0.95 + 0.28, 0.12, -L - 3.1], [x * 0.95 + 0.28, 1, -L], [x * 0.95 - 0.28, 1, -L], [0, 1, -0.28], 0x8a8f96); } k.glow(); for (const x of [-0.7, 0, 0.7]) k.box(x - 0.09, H - 0.36, -L - 0.07, x + 0.09, H - 0.28, -L - 0.03, [0.5, 3.4, 1]); for (let i = 0; i < 4; i++) for (const x of [-1, 1]) k.box(x * 0.6 - 0.03, 1.1, -L - 0.05 + 0, x * 0.6 + 0.03, 1.1 + i * 0.4, -L - 0.035, [0.05, 0.3, 0.12]); k.glow(false); }));
    phase(E, 'go'); return E;
  },
  tick(E, dt) {
    if (E.st === 'init' || !E.v) return; E.stT += dt; const v = E.v, g = G(), car = myCar(); if (!good(v)) return close(E, 'gone'); E.blip.x = E.x = v.pos.x; E.blip.z = E.z = v.pos.z; blows(v);
    if (E.st === 'go') {
      if (!E.told && E.stT > 0.6) { E.told = 1; K().ping(); voice(WHO, pick(['The blue lorry, darling. Drive in!', 'I have a lorry with open doors. Hurry up!', 'You need to disappear? Blue lorry. Now!']), 6); }
      if (v.dead || v.health < 700) return close(E, 'wrecked', 'There goes your way out.'); if (!g.police.wanted) { voice(WHO, 'You did it alone? I drove here for nothing.', 4); return close(E, 'not needed'); } if (!E.A || K().drive(v, E.A, dt, 13.5)) E.A = away2(v, 250, 1100) || E.A; if (Math.abs(v.speed) < 1) E.stk = (E.stk || 0) + dt; if (E.stk > 9) return close(E, 'stuck');
      if (!car || car === v) return; const l = v.group.worldToLocal(_l.copy(car.pos)), L = v.T.L / 2, f = v.forward(), c = car.forward(), gap = -l.z - L - car.T.L / 2; if (gap > -1 && gap < 3.6 && Math.abs(l.x) < 1.35 && f.x * c.x + f.z * c.z > 0.88 && Math.abs(car.speed) > 2) this.enter(E, car);
    }
    if (E.st === 'out' && E.stT > 5) return close(E, 'vanished');
  },
  enter(E, car) {
    const g = G(), near = g.police.units.filter((u) => !u.v.dead && !u.empty && flat(u.v.pos, car.pos) < 17).length; if (near) { if (E.t - (E.no || -9) > 5) { E.no = E.t; voice(WHO, pick(['Not with guests! Lose them first!', 'He looks right at us! Another round!']), 3); } return; }
    let q = null; for (let i = 0; i < 8 && !q; i++) q = lane({ min: 320, max: 640 + i * 60, side: 'outer', len: 60, pad: 20, ahead: 0, free: 14 }); if (!q) return; if (HWX.curtain) HWX.curtain.take(); shot('door_close', null, 0.5, { bus: 'ui' }); shot('land', null, 0.3, { bus: 'ui', wait: 0.2 });
    const v = E.v; for (const [o, d] of [[car, 0], [v, 15]]) { const x = q.x + q.l.ux * d, z = q.z + q.l.uz * d; o.body.setTranslation({ x, y: 0.25, z }, true); o.body.setRotation({ x: 0, y: Math.sin(q.yaw / 2), z: 0, w: Math.cos(q.yaw / 2) }, true); o.body.setLinvel({ x: q.l.ux * (d ? 7 : 5), y: 0, z: q.l.uz * (d ? 7 : 5) }, true); o.body.setAngvel({ x: 0, y: 0, z: 0 }, true); o.snapshot(); o.update(0.001, 1); }
    g.cam.yaw = q.yaw; if (g.hud.moved) g.hud.moved(car.pos); car.repair(); if (car.model.paint) { const was = car.model.paint.color.getHexString(); car.model.paint.color.set(pick(COLOURS.filter((c) => c.slice(1) !== was))); } g.police.escape(); since = 0; const pay = Math.min(PRICE, Math.max(0, Math.floor(g.player.money))); if (pay) K().award(-pay, 0, 0, 'Petrol and paint'); K().award(0, 5, 0, 'Vanished'); K().bump('hideout'); style(450, 'Vanished');
    phase(E, 'out'); E.A = away2(v, 200, 700); v.goes = E.A || undefined; voice(WHO, pick(['New colour, new plates. You were never here.', 'You smell of police. Wash the car.', 'Same time tomorrow? I have a lorry now.']), 5);
  },
  clean(E) { leave(E); },
});
HWX.tick.push((g, dt) => { if (g.state !== 'play') return; since = g.police.wanted >= 2 ? since + dt : 0; });
