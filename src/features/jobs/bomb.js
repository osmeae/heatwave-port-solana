// Don't Slow Down: a bomb hangs under his car. It goes off when he is too slow, and "too slow" becomes faster and faster. The voice on the phone enjoys itself. The end is a ramp at the sea.
import { HWX, J, g, P, at, far, rnd, say, order, goal, stage, law, win, fail, bar, fate, draw, kmh, myCar, V, S, THREE, clamp, gy, GROUPS, lane, quiet, dark } from './kit.js';
import { Mate } from './people.js';
import { membership } from '../../world/physics.js';

const WHO = 'The Clockmaker', TWIST = [{ id: 'police' }, { id: 'sleeper' }, { id: 'faster' }, { id: 'gate' }, { id: 'flat' }];
const SLOW = ['"Tick, tick, tick..."', '"Oh, that is slow. That is VERY slow."', '"I can hear your brakes. So can the bomb."', '"Faster, or you will fly."'];
const FINE = ['"You are good at this. How annoying."', '"I built this one on a Sunday. Do you like it?"', '"Everybody else was in pieces by now."', '"Mind the bus. I like that bus."', '"Do not look for the off switch. I ate it."'];
const SLEEP = [['Man on your back seat', '"Mmh? Is this... is this my stop?"'], ['Man on your back seat', '"What is that ticking?"'], ['Man on your back seat', '"WHY IS THE CAR TICKING?"']];

// a wooden ramp for the last metres: it stands there only for this job
export function ramp(A, x, z, yaw, Ln = 11, W = 5.2, H = 2.3) {
  const K = S(), k = new K.KB(), y = gy(x, z) - 0.06, c = Math.cos(yaw - Math.PI / 2), s = Math.sin(yaw - Math.PI / 2); k.at(x, y, z, yaw - Math.PI / 2); k.prism([[0, 0], [Ln, 0], [Ln, H], [Ln - 0.2, H]], -W / 2, W / 2, 0x9a7444); for (let i = 1; i < 11; i++) k.box((Ln * i) / 11 - 0.05, (H * i) / 11 - 0.1, -W / 2, (Ln * i) / 11 + 0.05, (H * i) / 11 + 0.035, W / 2, 0x6f5230); for (const e of [-1, 1]) for (let i = 0; i < 5; i++) k.box(1 + i * 2, 0.2 + (H * (1 + i * 2)) / Ln, e * (W / 2 - 0.2) - 0.16, 1.9 + i * 2, 0.05 + (H * (1.9 + i * 2)) / Ln + 0.22, e * (W / 2 - 0.2) + 0.16, i % 2 ? 0xd6402f : 0xf2efe6);
  const m = new THREE.Mesh(k.geo(), K.mat()); m.castShadow = m.receiveShadow = true; g().engine.scene.add(m); const pts = []; for (const [a, b] of [[0, 0], [Ln, 0], [Ln, H]]) for (const e of [-W / 2, W / 2]) pts.push(x + a * c + e * s, y + b, z - a * s + e * c);
  const R = g().physics.R, d = R.ColliderDesc.convexHull(new Float32Array(pts)); let col = null; if (d) { d.setFriction(0.9).setCollisionGroups(membership(GROUPS.STATIC, 0xffff)); col = g().physics.world.createCollider(d, g().physics.staticBody); g().physics.handles.set(col.handle, { kind: 'ramp', static: true }); }
  A.drops.push(() => { let n = 0; const gone = () => { m.removeFromParent(); m.geometry.dispose(); if (col) { g().physics.handles.delete(col.handle); g().physics.world.removeCollider(col, false); } }; const wait = () => { if (far({ x, z }) > 90 || n++ > 200) gone(); else setTimeout(wait, 1500); }; wait(); });
}
// where one gets into the water at full speed: over the beach in the east, or off the quay in the west. [x, z, direction, the point where one leaves the street]
export const SEA = [[-725, 1], [-580, 1], [-460, 1], [-350, 1], [-190, 1], [-100, 1], [60, 1], [250, 1], [320, 1], [420, 1], [560, 1], [670, 1], [-680, 0], [-560, 0], [-350, 0], [310, 0], [400, 0], [520, 0]].map(([z, east]) => (east ? { x: 553, z, yaw: Math.PI / 2, gate: 402 } : { x: -788, z, yaw: -Math.PI / 2, gate: -746 }));
function seaEnd() { const c = at(); let best = null, b = -1e9; for (const e of SEA) { let clear = true; const s = Math.sign(e.x - e.gate), n = Math.min(34, Math.abs(e.x - e.gate) - 1); if (Math.hypot(e.gate - c.x, e.z - c.z) < 480) for (const o of [-1.8, 0, 1.8]) for (const y of [0.75, 1.3]) if (g().physics.ray(e.gate, y, e.z + o, s, 0, 0, n, GROUPS.STATIC)) clear = false; const w = -Math.abs(Math.hypot(e.gate - c.x, e.z - c.z) - 380) - (clear ? 0 : 900); if (w > b) { b = w; best = e; } } return best; }

J.add({
  id: 'bomb', name: "Don't Slow Down", ic: '!', col: '#d6402f', need: 'car', lend: 'muscle', from: 'Unknown number', yes: 'Try me',
  line: 'A bomb under your car. Slow down and it goes off',
  calls: ['"Nice car. I put something under it. Shall we play?"', '"Do you like speed? Good. There is a bomb under your seat."', '"Tick, tick. That is not the engine. Do you want to play?"'],
  sorry: ['"Boom! Again, again, again!"', '"I have more bombs. Do you have more cars?"', '"You flew like a pancake. Another go?"'],
  ready: () => (at().x < -860 ? 'Not on the island: come over to the town.' : ''), w: (c) => (c.at === 'car' ? (c.sp > 12 ? 1.8 : 1.2) : 0),
  start(A) {
    A.fuse = A.full = 6; A.min = 50; A.car = J.lent || myCar(); stage(A, 'go'); A.list = [fate('bomb', 'twist', TWIST).id]; if (!('bomb.twist' in J.force)) { let t; do t = fate('bomb', 'twist', TWIST).id; while (t === A.list[0]); A.list.push(t); }
    say(A, WHO, J.lent ? '"That car there is yours. The bomb too. Get in and drive over 50."' : '"It hates standing still. Get over 50. You have ten seconds."');
    const m = (A.lamp = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.09, 0.2), new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 0.25, 0.1) }))); m.position.set(0, A.car.T.clear + 0.16, -A.car.T.L / 2 - 0.02); A.car.group.add(m); A.drops.push(() => { m.removeFromParent(); m.geometry.dispose(); m.material.dispose(); });
  },
  update(A, dt) {
    const v = myCar(), p = P(), c = A.car; if (A.st === 'fly') return this.fly(A, dt); if (!g().vehicles.list.includes(c) || c.stowed) return fail(A, 'The car is gone.');
    const wet = c.hwW && c.hwW.s > 0.15; if (A.st === 'sea' && wet) return this.off(A); if (c.dead) return fail(A, 'It did not like that crash.');
    if (v !== c) { if (A.st === 'go' && J.lent && p.state !== 'car' && A.stT < 40 && far(c.group.position) < 60) { order(A, 'Get in the <b>car</b>'); if (p.state !== 'enter') return; return; } if (p.state === 'enter') return; return A.st === 'sea' && far(A.target) < 75 ? this.off(A) : this.bang(A, 'You got out. The bomb did not.'); }
    const s = kmh(v), slow = s < A.min; A.tick = (A.tick || 0) - dt; if (A.tick <= 0) { A.tick = slow ? 0.12 + 0.35 * (A.fuse / A.full) : 1; g().audio.play(slow ? 'warn' : 'menu', { vol: slow ? 1 : 0.55 }); A.lamp.visible = !A.lamp.visible; }
    if (A.st === 'go') { A.t0 ??= A.stT; const left = 10 - (A.stT - A.t0); g().hud.timer(left); order(A, `Get over <b>${A.min} km/h</b>`); bar(left / 10, '#ff5a3a'); if (!slow) { g().hud.timer(null); stage(A, 'run'); say(A, WHO, '"Good. Now stay up there. I will keep raising it."', true); A.next = 14; A.raise = 11; } else if (left <= 0) this.bang(A, 'Too slow.'); return; }
    A.fuse = clamp(A.fuse + (slow ? -dt : dt * 0.3), 0, A.full); bar(A.fuse / A.full, slow ? '#ff3a2a' : '#ffcf4a'); if (A.fuse <= 0) return this.bang(A, 'Too slow.'); if (slow && !A.said && A.fuse < 4.5) { A.said = 1; say(A, WHO, draw('bombslow', SLOW), true); } if (!slow) A.said = 0;
    const need = `<b>${A.min} km/h</b>`; order(A, slow ? `FASTER! Over ${need} or boom` : A.gate ? `Through my gate (${Math.round(far(A.target))} m), over ${need}` : A.st === 'sea' ? `Over ${need}: up the <b>ramp</b>, into the sea` : `Stay over ${need}`);
    if (A.fastT > 0 && (A.fastT -= dt) <= 0) { A.min = A.old; A.raise = 8; }
    if ((A.raise -= dt) <= 0 && A.st === 'run') { A.raise = 13; A.min = Math.min(A.min + 6, A.top || 92); }
    if (A.gate) { if (far(A.target) < 11) { g().audio.play('checkpoint', {}); A.gate = 0; A.fuse = A.full; goal(A, null); say(A, WHO, '"Through the letterbox! I am almost proud."', true); } else if ((A.gate -= dt) <= 0) { A.gate = 0; goal(A, null); A.fuse = Math.min(A.fuse, 2.2); say(A, WHO, '"You missed it. I make the fuse shorter now."', true); } }
    if (A.st === 'sea' && far(A.sea) < 150 && (A.shooT = (A.shooT || 0) - dt) <= 0) { A.shooT = 1.5; this.shoo(A.sea); }
    if (A.st === 'run') { if (A.stT > A.next && !A.gate) { const k = A.list.shift(); A.next = A.stT + 27; if (k) this.twist(A, k, v); else this.sea(A); } else if (A.talk.length === 0 && A.talkT < -9) say(A, WHO, draw('bombfine', FINE)); }
    if (A.man && A.man.at === 'seat' && (A.manT -= dt) <= 0 && A.lines.length) { const l = A.lines.shift(); A.manT = 5; say(A, l[0], l[1], true); }
  },
  twist(A, k, v) {
    if (k === 'police') { law(2); say(A, WHO, '"I told the police that you stole this car. Oops."', true); }
    if (k === 'faster') { const old = A.min; A.min = Math.min(old + 22, 112); say(A, WHO, `"Ooh, I am in a mood. ${A.min}! For ten seconds!"`, true); A.raise = 99; A.old = old; A.fastT = 11; A.fuse = Math.max(A.fuse, 4.5); A.next = A.stT + 28; }
    if (k === 'flat') { v.puncture(rnd() < 0.5 ? 2 : 3); A.min -= 8; A.top = 74; say(A, WHO, '"I also loosened a tyre. Which one? Guess!"', true); }
    if (k === 'gate') { const n = lane(170, 330, { ahead: 2.4, room: 5 }); if (n) { goal(A, n, 'cp', 1.1); A.gate = far(n) / 13 + 6; say(A, WHO, '"There is a yellow gate ahead. Drive through it. Now."', true); } else this.twist(A, 'police', v); }
    if (k === 'sleeper') { const q = v.group.position, back = HWX.jobs.seats(v) > 1, m = (A.man = new Mate(A, { name: 'The sleeper', model: 'Male_Adult_09', x: q.x, z: q.z })); if (m.dead) return this.twist(A, 'police', v); m.v = v; m.place = back ? 3 : 1; m.sit(true); A.lines = SLEEP.map((l) => (back ? l : [l[0].replace('back', 'other'), l[1]])); A.manT = 0; }
  },
  sea(A) {
    const E = (A.sea = seaEnd()), { x, z } = E; stage(A, 'sea'); ramp(A, x, z, E.yaw); goal(A, { x, z }, 'cp', 0.8); A.min = Math.min(A.min, 72); A.fuse = A.full; S().beacon(E.gate, 0.05, z, 'blue', 0.8);
    this.shoo(E); say(A, WHO, '"Last station: the sea. I built you a ramp. Do not brake now."', true); if (A.man && A.man.at === 'seat') say(A, 'The sleeper', '"I CANNOT SWIM. Well, a little."');
  },
  // nobody sunbathes in front of a ramp when a car with a bomb is coming
  shoo(E) { const s = Math.sign(E.x - E.gate); for (const e of g().peds.list) if (e.role === 'civ' && e.alive && Math.abs(e.pos.z - E.z) < 9 && (e.pos.x - E.gate) * s > 0) e.flee({ x: e.pos.x - 4 * s, y: 0, z: E.z }, 9); },
  // off the ramp, or jumped out next to it: from here on it goes off by itself
  off(A) { if (A.st === 'fly') return; stage(A, 'fly'); goal(A, null); quiet(true); bar(null); g().hud.timer(null); A.boom = 1.1; order(A, 'Get away from the car!'); if (A.man && A.man.at === 'seat') { A.man.out(A.car.velocity().multiplyScalar(0.7).setY(4)); } if (g().fx && P().vehicle === A.car) say(A, WHO, '"OUT! OUT! Swim, little fish!"', true); },
  fly(A, dt) {
    const c = A.car, p = P(); if ((A.boom -= dt) > 0) return; if (p.vehicle === c && A.stT < 3.4) return; // three seconds to climb out; who stays is thrown out
    const god = g().cheats.god; g().cheats.god = true; if (p.vehicle === c) p.exitCar(true); const q = c.group.position; c.explode(); const W = HWX.water; if (HWX.gunfx && HWX.gunfx.burst && W.isWater(q.x, q.z)) for (const k of [1.6, 1.1]) HWX.gunfx.burst(V(q.x + rnd() * 2, W.seaY, q.z + rnd() * 2), V(0, 1, 0), 'water', k); g().audio.play('splash_big', { pos: q, vol: 1 }); g().cheats.god = god;
    if (p.state === 'dead') return; say(A, WHO, A.man ? '"Both of you? BOTH? I need a bigger bomb."' : '"Bravo! I will send you another one."', true); A.score = 0; win(A, 'STILL IN ONE PIECE', 4200 + (A.man ? 1200 : 0), 10, A.man ? 'And the sleeper lives.' : '', 200);
  },
  // it goes off under him: he is blown out of the seat, black and alive, and can try again at once
  bang(A, why) { const c = A.car, p = P(), G = g(), god = G.cheats.god; goal(A, null); dark(A); G.cheats.god = true; const v = c.velocity(); if (p.vehicle === c) p.exitCar(true); c.mission = false; c.explode(); if (p.state !== 'dead') p.knockDown(v.multiplyScalar(0.5).setY(9.5), null, 0); G.cheats.god = god; p.health = Math.min(p.health, 30); fail(A, why); },
  end(A) { if (A.car && !A.car.dead) A.car.mission = false; if (A.car && A.car.dead) J.litter.push(A.car); quiet(false); },
});
