// The Armoured Truck: it rolls through the town with a guard car, and how it is opened is up to him: ram it, shoot the doors, blow them off, or throw the driver out and take it whole.
// Then the bags burst over the road, and the whole street runs for them.
import { HWX, J, g, P, at, far, rnd, hyp, say, order, goal, stage, quiet, law, win, fail, bar, fate, draw, lane, street, car, okCar, roam, chase, stop, dropDriver, sees, V, S, L, THREE, clamp, lean, boom, myCar, gy } from './kit.js';

const PLAN = [{ id: 'escort' }, { id: 'decoy' }, { id: 'plain' }], BAG = 1100;

// ---------- money bags: thrown out of the back, they bounce, lie about, and people pick them up ----------
let GEO = null; const M4 = new THREE.Matrix4(), Q = new THREE.Quaternion(), ONE = new THREE.Vector3(1, 1, 1), NIL = new THREE.Vector3(1e-4, 1e-4, 1e-4);
export class Bags {
  constructor(A, n) { if (!GEO) { const k = new (S().KB)(); k.at(0, 0, 0); k.box(-0.3, 0, -0.2, 0.3, 0.36, 0.2, 0x3c5a3a); k.box(-0.32, 0.32, -0.05, 0.32, 0.4, 0.05, 0x263a25); k.box(-0.2, 0.06, 0.19, 0.2, 0.26, 0.21, 0xe8dfc0); k.box(-0.09, 0.4, -0.03, 0.09, 0.48, 0.03, 0x263a25); GEO = k.geo(); } this.A = A; this.l = []; this.m = new THREE.InstancedMesh(GEO, S().mat(), n); this.m.count = 0; this.m.frustumCulled = false; this.m.castShadow = !lean(); g().engine.scene.add(this.m); this.got = 0; this.lost = 0; A.drops.push(() => { for (const b of this.l) if (b.man) freeMan(b); this.m.removeFromParent(); this.m.dispose(); }); }
  throw(q, vel) { if (this.l.length >= this.m.instanceMatrix.count) return; this.l.push({ x: q.x, y: q.y, z: q.z, vx: vel.x, vy: vel.y, vz: vel.z, a: rnd() * 6, w: (rnd() - 0.5) * 9, t: 0, man: null, state: 'air' }); this.m.count = this.l.length; }
  get open() { return this.l.filter((b) => b.state !== 'got' && b.state !== 'lost').length; }
  tick(dt) {
    const p = P(), c = at(), r = p.state === 'car' ? 3.4 : 1.9; let i = 0;
    for (const b of this.l) {
      b.t += dt; if (b.state === 'air') { b.vy -= 13 * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt; b.a += b.w * dt; const f = gy(b.x, b.z, b.y + 2) + 0.02; if (b.y < f) { b.y = f; if (b.vy < -2.4) { b.vy *= -0.38; b.vx *= 0.62; b.vz *= 0.62; } else { b.state = 'lie'; } } }
      if (b.state === 'run') { const e = b.man; if (!e || !e.alive || e.state === 'down' || !g().peds.list.includes(e)) { b.state = 'air'; b.vx = b.vz = 0; b.vy = 2; if (e) { b.x = e.pos.x; b.y = e.pos.y + 0.8; b.z = e.pos.z; } freeMan(b); } else { b.x = e.pos.x; b.y = e.pos.y + 0.72; b.z = e.pos.z; b.a = e.heading; if ((b.rt = (b.rt || 0) + dt) > 40 || (far(b) > 75 && !sees(b.x, b.z))) { b.state = 'lost'; /* (he is gone for good after a while: the job must not hang on one runner) */ this.lost++; freeMan(b); } } }
      else if (b.state === 'lie' && !b.man && b.t > 1.4 && (b.look = (b.look || 0) - dt) <= 0) { b.look = 0.4 + rnd() * 0.7; this.call(b); }
      if ((b.state === 'lie' || (b.state === 'air' && b.t > 0.5) || (b.state === 'run' && p.state !== 'car')) && hyp(b.x - c.x, b.z - c.z) < r && Math.abs(b.y - c.y) < 2.5) { if (b.state === 'run') { const e = b.man; freeMan(b); if (e && e.knockDown) { e.knockDown(V((e.pos.x - c.x) * 2, 1, (e.pos.z - c.z) * 2)); say(this.A, 'Passer-by', draw('thief', ['"I was only holding it for you!"', '"Finders keepers! Ow!"', '"I have a mortgage!"']), true); } } b.state = 'got'; this.got++; g().audio.play('pickup', {}); if (this.A.onBag) this.A.onBag(b); }
      if (b.state === 'got' || b.state === 'lost') M4.compose(_p.set(0, -50, 0), Q.identity(), NIL); else { Q.setFromAxisAngle(_u, b.a); M4.compose(_p.set(b.x, b.y, b.z), Q, ONE); } this.m.setMatrixAt(i++, M4);
    }
    this.m.instanceMatrix.needsUpdate = true;
  }
  // somebody of the street sees the bag, runs to it and runs off with it
  call(b) {
    let best = null, bd = 46; for (const e of g().peds.list) { if (e.role !== 'civ' || !e.alive || e.state === 'down' || e.brain || e.hwL || e.hwEv) continue; const d = hyp(e.pos.x - b.x, e.pos.z - b.z); if (d < bd) { bd = d; best = e; } } if (!best) { const n = (this.more = this.more || 0); if (n >= (lean() ? 2 : 6)) return; const w = L().walkSpot(16, 52); if (!w || sees(w.x, w.z)) return; best = S().person(w.x, w.z, { side: 'ally', fem: n % 2, secret: 1 }); if (!best) return; this.more++; best.role = 'civ'; } else if (rnd() < 0.15) return; const e = best; b.man = e; e.hwEv = 1; e.onRoad = true; e.c.stopGesture(0.2); let grab = 0, out = null;
    e.brain = (dt) => { e.crossY = undefined; if (b.man !== e) return; if (b.state === 'lie') { const d = S().moveTo(e, dt, b.x, b.z, 4.6 + (b.k ||= rnd()), true); if (d < 0.8) { e.speed *= 0.8; if ((grab += dt) > 0.35) { b.state = 'run'; const c = at(), l = hyp(e.pos.x - c.x, e.pos.z - c.z) || 1; out = { x: (e.pos.x - c.x) / l, z: (e.pos.z - c.z) / l }; if (rnd() < 0.4) g().audio.play('streak', { pos: e.pos, vol: 0.4 }); } } } else if (out) { const c = at(), l = hyp(e.pos.x - c.x, e.pos.z - c.z) || 1; if (l < 14) { out.x = (e.pos.x - c.x) / l; out.z = (e.pos.z - c.z) / l; } S().moveTo(e, dt, e.pos.x + out.x * 6, e.pos.z + out.z * 6, 5.4, true); } };
  }
}
const _p = new THREE.Vector3(), _u = new THREE.Vector3(0, 1, 0);
function freeMan(b) { const e = b.man; b.man = null; if (!e || !g().peds.list.includes(e)) return; e.hwEv = 0; if (!e.alive) return; if (e.hwSide) { S().letGo(e, true); return; } e.brain = null; e.onRoad = false; if (e.state !== 'down') { e.state = 'walk'; g().peds.assignNearestRing(e); e.flee(at(), 8); } }

J.add({
  id: 'truck', name: 'The Armoured Truck', ic: '$', col: '#5d6873', need: '', from: 'Mara Quell', yes: "I'm on it",
  line: 'Open it however you like. Then beat the whole street to the money',
  calls: ['"An armoured truck, two guards, no luck. How you open it is your business."', '"Fourteen bags of casino money drive past you. Rude, really."', '"The casino moves its cash today. Bring anything heavy."'],
  sorry: ['"Fourteen bags. You brought me none. Another go?"', '"The casino sends flowers. Again?"'],
  w: (c) => (c.at === 'car' ? 1.4 : 0.7),
  start(A) {
    A.plan = fate('truck', 'plan', PLAN).id; const q = lane(120, 300, { ahead: 1, hide: 1, room: 14, len: 60 }) || lane(90, 420, { room: 12, len: 45 }); if (!q) return fail(A, 'The truck took another way.'); this.convoy(A, q); stage(A, 'hunt'); A.cap = 13.5;
    say(A, 'Mara Quell', `"It is on ${street(q)}. ${A.plan === 'escort' ? 'A guard car follows it.' : 'Nobody guards it. Odd.'} Ram it, shoot it, blow it up, take it."`);
  },
  convoy(A, q) {
    const R = (A.truck = car(A, 'truck', q, { paint: '#39424a', hp: 2600, soft: 0, driver: 'Business_Male_06' })); R.D.flee = 0; A.hp = R.v.health; A.doors = 100; if (g().traffic.hwHz) g().traffic.hwHz.set(R.v, 600); A.drops.push(sign(R.v));
    if (A.plan === 'escort' || A.second) { const l = q.l, t = q.t - 15; if (t > 3) { const E = (A.guard = car(A, 'suv', { x: l.ax + l.ux * t, z: l.az + l.uz * t, yaw: q.yaw }, { paint: '#23292f', hp: 1100, driver: 'Business_Male_06' })); E.D.flee = 0; } }
  },
  update(A, dt) {
    const R = A.truck, v = R.v, q = v.group.position, mine = P().vehicle === v; if (A.bags) A.bags.tick(dt); if (A.st === 'bags') return this.rain(A, dt); if (!g().vehicles.list.includes(v)) return fail(A, 'The truck is gone.');
    A.blip = q; const d = far(q); if (d > 420) return fail(A, 'You lost the truck.'); if (A.stT > 280) return fail(A, 'It reached the casino.');
    if (mine) return this.stolen(A, dt, v);
    const alarmed = A.doors < 100 || v.health < A.hp - 40; if (alarmed && !A.alarm) { A.alarm = 1; A.cap = 21; R.D.flee = 1; say(A, 'Truck driver', draw('truckd', ['"HEY! I have a pension, you know!"', '"Not today! I had ONE day left!"', '"Dispatch? Somebody is hitting me. With a car!"']), true); for (const e of A.guards || []) S().alert(e); }
    if (R.c) roam(R, dt, A.cap, A.alarm ? at() : null); else stop(R); this.hurt(A, v, dt); this.escort(A, dt);
    const near = d < 60; order(A, near ? `Open the <b>truck</b>: ram, shoot or blow the back doors` : `Catch the <b>armoured truck</b> (${Math.round(d)} m)`); bar(near || A.alarm ? clamp(A.doors, 0, 100) / 100 : null, '#9fb4c4');
    const stuck = R.c && A.stT > 5 && Math.abs(v.speed) < 1; A.jam = stuck ? (A.jam || 0) + dt : 0; if (A.jam > 1.2 && P().state === 'foot' && d < 14 && !A.told) { A.told = 1; say(A, 'Mara Quell', '"It stands still! Pull the driver out and take the wheel."', true); }
    if (A.doors <= 0 || v.dead) this.burst(A, v);
  },
  // what counts as knocking: every loss of health of the truck, most of it from behind
  hurt(A, v, dt) {
    const c = at(), f = v.forward(), q = v.group.position, l = hyp(c.x - q.x, c.z - q.z) || 1, back = ((c.x - q.x) * f.x + (c.z - q.z) * f.z) / l < -0.3, lost = A.hp - v.health, me = myCar(), I = me && me.lastImpact; let k = 0;
    if (I && I.w === v && I.t !== A.it) { A.it = I.t; k = I.f * Math.min(4, me.T.mass / 1300) * (back ? 1.35 : 0.7); A.rams = (A.rams || 0) + 1; } if (lost > 0.5) k += (lost / 9) * (back ? 1.5 : 1); // the lorry hardly feels a car: what counts is how hard the car was stopped
    if (k) { A.doors -= k; if (k > 8) { g().audio.play('clang', { pos: q, vol: 0.9 }); g().fx.sparks(V(q.x - f.x * v.T.L * 0.5, q.y + 1.3, q.z - f.z * v.T.L * 0.5), 10); } } A.hp = v.health; if (v.health < 900) v.health = A.hp = 900;
  },
  shot(A, a, b, what) { const v = A.truck && A.truck.v; if (!v || what !== 'world' || A.st !== 'hunt') return; const l = v.group.worldToLocal(V(b.x, b.y, b.z)); if (Math.abs(l.x) < 1.3 && l.z < -v.T.L / 2 + 0.7 && l.z > -v.T.L / 2 - 0.6) { A.doors -= 7; g().fx.sparks(b, 5); } },
  escort(A, dt) {
    const E = A.guard; if (!E || !okCar(E.v)) return; const w = A.truck.v.group.position, me = myCar(), d = far(E.v.group.position); if (!E.c) return stop(E);
    if (A.alarm && d < 60 && (Math.abs(E.v.speed) < 2.2 || P().state === 'foot') && !E.out && (E.w = (E.w || 0) + dt) > 0.7) { E.out = 1; dropDriver(E); stop(E); A.guards = [1, -1].map((s) => { const q = E.v.doorWorld(s); return S().person(q.x, q.z, { side: 'gang', model: 'Business_Male_06', alert: true, mode: 'push', wpn: s > 0 ? 'smg' : 'pistol', hp: 90 }); }).filter(Boolean); return; }
    if (A.alarm && me) { const q = me.group.position, vel = me.velocity(); q.vel = undefined; chase(E, { x: q.x, z: q.z, vel }, dt, 27); } else { const f = A.truck.v.forward(); chase(E, { x: w.x - f.x * 13, z: w.z - f.z * 13 }, dt, A.cap + 2, 0); }
  },
  stolen(A, dt, v) { // the driver flew out of the window, the truck is his: whole pay at the lockup, if the police let him
    if (!A.took) { A.took = 1; dropDriver(A.truck); bar(null); quiet(false); law(3); const q = lane(350, 800, { outer: 1, ahead: 0.5 }) || lane(200, 1200, {}); goal(A, q); A.to = q; say(A, 'Mara Quell', '"You took the WHOLE truck? I love you. Lockup, now!"', true); if (HWX.rush && HWX.rush.style) HWX.rush.style(100, 'Truckjacking'); }
    const D = far(A.to), W = g().police.wanted; order(A, W ? 'Lose the police with the <b>truck</b>' : `Take it to <b>${street(A.to)}</b>`); v.health = Math.max(v.health, 300); if (D < 9 && Math.abs(v.speed) < 3 && !W) { say(A, 'Mara Quell', '"All of it. Not one bag missing. Marry me."', true); goal(A, null); win(A, 'THE WHOLE TRUCK', 15 * BAG, 16, '', 250); }
  },
  burst(A, v) {
    const G = g(), f = v.forward(), q = v.group.position, back = V(q.x - f.x * (v.T.L / 2 + 0.3), q.y + 1.4, q.z - f.z * (v.T.L / 2 + 0.3)); bar(null); boom({ x: back.x, y: back.y, z: back.z }, 0.35, v); G.audio.play('clang', { pos: back, vol: 1 }); A.alarm = 1; if (HWX.rush && HWX.rush.style) HWX.rush.style(100, 'Doors off');
    if (A.plan === 'decoy' && !A.second) { A.second = 1; A.empty = 1; papers(back, f); say(A, 'Mara Quell', '"It is full of... parking tickets?! It is a decoy! The real one turns up behind you."', true); const old = A.truck, n = lane(110, 260, { room: 12, len: 45, hide: 1 }) || lane(80, 420, { room: 12 }); old.gone = 1; if (old.c) { dropDriver(old); } stop(old); A.alarm = 0; A.guard = null; A.cap = 15; if (!n) return fail(A, 'The real truck got away.'); this.convoy(A, n); stage(A, 'hunt'); return; }
    stage(A, 'bags'); const n = lean() ? 9 : 14; A.bags = new Bags(A, n); A.left = n; A.spill = 0; A.src = v; quiet(false); law(3); say(A, 'Mara Quell', '"MONEY! On the road! Before the whole street gets it!"', true); A.onBag = () => L().award(BAG, 1, 0, `Bag ${A.bags.got}`); G.hud.big('CASH ON THE ROAD', '', true, 2);
  },
  rain(A, dt) {
    const v = A.src, B = A.bags, R = A.truck; if (A.left > 0 && (A.spill -= dt) <= 0) { A.spill = v.dead ? 0.05 : 0.42; A.left--; const f = v.forward(), q = v.group.position, w = v.velocity(); B.throw(V(q.x - f.x * (v.T.L / 2 + 0.2), q.y + 1.5, q.z - f.z * (v.T.L / 2 + 0.2)), V(w.x * 0.5 - f.x * 2 + (rnd() - 0.5) * 5, 2.4 + rnd() * 2, w.z * 0.5 - f.z * 2 + (rnd() - 0.5) * 5)); }
    if (!v.dead && R.c && P().vehicle !== v) roam(R, dt, 17, at()); else if (P().vehicle !== v) stop(R); const n = B.open + A.left; A.blip = null; A.target = null; order(A, `Grab the bags: <b>${B.got}</b> yours, <b>${n}</b> on the road`); if (A.guard && okCar(A.guard.v)) this.escort(A, dt);
    const c = at(); let near = 1e9; for (const b of B.l) if (b.state === 'lie' || b.state === 'run') near = Math.min(near, hyp(b.x - c.x, b.z - c.z)); A.lonely = near > 130 ? (A.lonely || 0) + dt : 0;
    if ((!n || A.stT > 95 || A.lonely > 9) && A.stT > 4) { if (!B.got) return fail(A, 'Everybody is rich now. Except you.'); const all = B.got >= B.l.length - 1; say(A, 'Mara Quell', B.lost > 3 ? `"${B.lost} bags walked home with strangers. This town!"` : '"Clean road, full pockets. Now vanish."', true); A.score = B.got * BAG; win(A, all ? 'EVERY LAST BAG' : 'FILTHY RICH', 1500 + (all ? 3500 : 0), 6, `${B.got} bags.`, 100 + B.got * 10); }
  },
  marks(A) { const l = []; if (A.st === 'hunt' && A.took) return A.to ? [{ x: A.to.x, z: A.to.z, kind: 'checkpoint' }] : l; if (A.st === 'hunt' && A.blip) l.push({ x: A.blip.x, z: A.blip.z, kind: 'checkpoint' }); if (A.bags) for (const b of A.bags.l) if (b.state === 'lie' || b.state === 'run' || b.state === 'air') l.push({ x: b.x, z: b.z, kind: b.state === 'run' ? 'hwfoe' : 'hwtok' }); return l; },
  end() { quiet(false); },
});
// a yellow stripe and a $ on the box, so that one knows it among the other trucks
let SG = null, SM = null;
function sign(v) {
  if (!SG) { const T = v.T, k = new (S().KB)(); k.at(0, 0, 0); for (const s of [-1, 1]) { k.box(s * (T.W / 2 + 0.005) - 0.012, 1.02, -T.L / 2 + 0.1, s * (T.W / 2 + 0.005) + 0.012, 1.3, T.L * 0.16, 0xf0b429); for (const [a, b, c, d] of [[-0.42, 1.62, 0.42, 1.78], [-0.42, 2.02, 0.42, 2.18], [-0.42, 2.42, 0.42, 2.58], [-0.42, 2.02, -0.26, 2.58], [0.26, 1.62, 0.42, 2.18], [-0.07, 1.45, 0.07, 2.75]]) k.box(s * (T.W / 2 + 0.008) - 0.012, b, -1.1 + Math.min(a * -s, c * -s), s * (T.W / 2 + 0.008) + 0.012, d, -1.1 + Math.max(a * -s, c * -s), 0xf0b429); } k.box(-0.9, 1.02, -T.L / 2 - 0.03, 0.9, 1.3, -T.L / 2 + 0.01, 0xf0b429); SG = k.geo(); SM = S().mat(); }
  const m = new THREE.Mesh(SG, SM); v.group.add(m); return () => m.removeFromParent();
}
// the wrong truck: hundreds of parking tickets in the air
function papers(q, f) { const fx = g().fx; for (let i = 0; i < 70; i++) fx.smoke.emit(V(q.x, q.y, q.z), V(-f.x * 5 + (rnd() - 0.5) * 7, 2 + rnd() * 5, -f.z * 5 + (rnd() - 0.5) * 7), 3 + rnd() * 2.5, 0.09, 0, [1, 0.98, 0.9, 1], [1, 0.98, 0.9, 0], 1.4, 1.6); }
