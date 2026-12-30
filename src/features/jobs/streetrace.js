// The two street races: four cars, real traffic, real corners. The others drive the same streets with the same physics; who is far ahead takes it easier,
// who is far behind tries harder. Every race has its own twist, and the winner may keep the car of the one who bet it.
import { HWX, J, g, P, at, far, rnd, hyp, say, order, car, okCar, park, fate, law, lean, dropDriver, L, S, V, clearRoad } from './kit.js';

const FIELD = [['coupe', '#c81f1a', 'Rico'], ['muscle', '#1646b8', 'Juno'], ['coupe', '#f2a20c', 'Dutch'], ['muscle', '#12805a', 'Mina'], ['classic', '#6a2a9a', 'Pops']];
const TWIST = [{ id: 'slip', say: ['Rico', '"Winner keeps my car. Loser walks. Do not scratch it."'] }, { id: 'cops', say: ['Juno', '"Heads up, somebody told the police where we race."'] }, { id: 'rain', say: ['Pops', '"Smell that? Rain. Now it is a real race."'] }, { id: 'tyre', say: ['Dutch', '"No rules. Touch me and I touch you back."'] }];
const place = ['', '1st', '2nd', '3rd', '4th'];

function course(R) { // the points of the whole way, along the lanes
  const T = g().traffic, out = []; let from = { x: R.x, z: R.z }; for (const [x, z] of R.route) { const to = { x, z }, a = T.nearestNode(from), b = T.nearestNode(to); if (a !== b) { const r = T.route(a, b); if (r) out.push(...L().lanePts(r, true)); } else out.push([x, z]); from = to; } const e = R.route[R.route.length - 1]; out.push(e); return out;
}
const lit = (A) => { S().dropBeacons(); const c = A.R.route[A.ci], n = A.R.route[A.ci + 1]; if (!c) return; S().beacon(c[0], 0.05, c[1], 'cp', 1.2); if (n) S().beacon(n[0], 0.05, n[1], 'blue', 0.5); A.target = { x: c[0], z: c[1] }; };
const along = (R, r, q) => { const c = r.ci >= R.route.length ? null : R.route[r.ci]; return r.ci * 1e4 - (c ? hyp(q.x - c[0], q.z - c[1]) : 0); };

J.race = {
  start(A, R, api) {
    Object.assign(A, { R, api, cars: [], mates: [], drops: [], talk: [], talkT: 0, ci: 0, go: 4, el: 0, outT: 0, done: 0, clock: 0 }); const v = P().vehicle, G = g(); const n = R.route[0], l = hyp(n[0] - R.x, n[1] - R.z) || 1, fx = (n[0] - R.x) / l, fz = (n[1] - R.z) / l, yaw = Math.atan2(fx, fz);
    clearRoad(R.x, R.z, 42);
    v.body.setTranslation({ x: R.x, y: S().gy(R.x, R.z, 4) + 0.3, z: R.z }, true); v.body.setRotation({ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) }, true); v.body.setLinvel({ x: 0, y: 0, z: 0 }, true); v.body.setAngvel({ x: 0, y: 0, z: 0 }, true); G.cam.yaw = yaw; v.health = Math.max(v.health, 900);
    const pts = course(R), side = [[-3.6, 0], [0, -8.5], [-3.6, -8.5]], who = FIELD.slice().sort(() => rnd() - 0.5).slice(0, lean() ? 2 : 3); A.rivals = who.map(([type, paint, name], i) => { const [s, b] = side[i], x = R.x + fz * s + fx * b, z = R.z - fx * s + fz * b; G.missions.clearAt(x, z, 3.4); const c = car(A, type, { x, z, yaw }, { paint, hp: 2400, soft: 0 }); c.D.pts = pts; c.name = name; c.skill = [30.5, 28.5, 26.5][i] + rnd() * 1.5; c.ci = 0; c.pace = 1; return c; });
    A.twist = fate('race', 'twist', TWIST); if (A.twist.id === 'slip') { A.bet = A.rivals.find((r) => r.name === 'Rico') || A.rivals[0]; } const T = A.twist.say; say(A, T[0] === 'Rico' && A.bet ? A.bet.name : (A.rivals.find((r) => r.name === T[0]) || A.rivals[0]).name, T[1]); lit(A); api.quietLaw(true);
  },
  update(A, dt) {
    const p = P(), v = p.vehicle, R = A.R, G = g(); A.clock += dt; if ((A.talkT -= dt) <= 0 && A.talk.length) { const [w, t] = A.talk.shift(); G.hud.subtitle(`<b>${w}</b>&ensp;${t}`, 4); A.talkT = 4; }
    for (const r of A.rivals) if (r.c) { r.n++; r.acc += dt; if (r.n > (far(r.v.group.position) < 40 ? 2 : 12)) { r.c.drive = r.v.gripPoints(); r.c.update(Math.min(r.acc, 0.4)); r.n = r.acc = 0; } }
    if (A.go > 0) { const k = Math.ceil(A.go); A.go -= dt; const k2 = Math.ceil(A.go); if (v) { v.throttle = 0; v.brake = 1; v.handbrake = true; } for (const r of A.rivals) { r.v.brake = 1; r.v.throttle = 0; } if (k2 !== k && k2 < 4) { if (k2 > 0) G.hud.big(String(k2), '', true, 0.9); else { G.hud.big('GO!', '', true, 1.2); if (v) { v.brake = 0; v.handbrake = false; } } G.audio.play('checkpoint', {}); } order(A, `<b>${R.name.toUpperCase()}</b> wait for it...`); return; }
    A.el += dt; G.hud.timer(A.el); if (p.state !== 'car' || !v) { if ((A.outT += dt) > 8) return A.api.endAct(false, 'You left the car.'); } else A.outT = 0; if (v && v.dead) return A.api.endAct(false, 'The car is wrecked.'); const me = at(), mine = along(R, A, me); if (A.el > R.par[2] * 2.4) return A.api.endAct(false, 'Too slow.', 'They have gone home.');
    for (const r of A.rivals) {
      if (r.fin) { r.v.throttle = 0; r.v.brake = 1; continue; } if (!okCar(r.v)) { if (!r.out) { r.out = 1; say(A, '', `<b>${r.name}</b> is out of the race.`); } continue; } const q = r.v.group.position, c = R.route[r.ci]; if (hyp(q.x - c[0], q.z - c[1]) < 15) { r.ci++; if (r.ci >= R.route.length) { r.fin = ++A.done; r.t = A.el; continue; } }
      r.p = along(R, r, q); const gap = (r.ci - A.ci) * 120 + (hyp(...sub(me, R.route[A.ci])) - hyp(...sub(q, R.route[r.ci]))), want = gap > 90 ? 0.8 : gap > 30 ? 0.92 : gap < -120 ? 1.22 : gap < -40 ? 1.1 : 1; r.pace += (want - r.pace) * dt * 0.6; L().drive(r.v, r.D, dt, r.skill * r.pace);
      if ((r.D.stucks || 0) > 2 || (r.v.flipT || 0) > 2.5) { if (far(q) > 55 && !G.traffic.hwSeen(q.x, q.z, 1)) { const b = r.ci ? R.route[r.ci - 1] : [R.x, R.z]; r.v.body.setTranslation({ x: b[0], y: 0.4, z: b[1] }, true); r.v.body.setRotation({ x: 0, y: Math.sin(Math.atan2(c[0] - b[0], c[1] - b[1]) / 2), z: 0, w: Math.cos(Math.atan2(c[0] - b[0], c[1] - b[1]) / 2) }, true); r.D.stucks = 0; } }
    }
    const pos = 1 + A.rivals.filter((r) => !r.out && (r.fin || r.p > mine)).length, c = R.route[A.ci];
    if (!A.mid && A.ci >= Math.floor(R.route.length * 0.4)) { A.mid = 1; const t = A.twist.id; if (t === 'cops') { A.api.quietLaw(false); law(2); say(A, 'Police radio', '"Street race on the circuit. All units, they are doing a hundred and sixty."'); } if (t === 'rain' && HWX.rain) HWX.rain.now(120); if (t === 'tyre') for (const r of A.rivals) r.D.aggr = 1; }
    if (v && hyp(v.group.position.x - c[0], v.group.position.z - c[1]) < 12) { A.ci++; G.audio.play('checkpoint', {}); if (A.ci >= R.route.length) return finish(A, 1 + A.done); lit(A); }
    if (pos !== A.pos) { if (A.pos && pos === 1) say(A, A.rivals[0].name, '"Hey! That was my corner!"', true); A.pos = pos; } order(A, `<b>${place[pos]}</b> of ${1 + A.rivals.length} · checkpoint <b>${A.ci + 1}</b>/${R.route.length}`);
  },
  end(A) { for (const r of A.rivals || []) { if (A.keep === r) { dropDriver(r); r.v.mission = false; r.v.brake = 1; HWX.jobs.litter.push(r.v); } else park(r); } if (P().vehicle) { P().vehicle.handbrake = false; P().vehicle.brake = 0; } },
};
const sub = (q, c) => (c ? [q.x - c[0], q.z - c[1]] : [0, 0]);
function finish(A, n) {
  const { api, R } = A, t = A.el, nb = api.setBest(A.def.id, +t.toFixed(2), true), cash = L().award([0, 3500, 1500, 700, 200][n] || 200, [0, 10, 4, 2, 1][n] || 1, 0, R.name); if (n === 1 && HWX.rush && HWX.rush.style) HWX.rush.style(150, 'Street race won'); let note = '';
  if (n === 1 && A.twist.id === 'slip' && okCar(A.bet.v)) { const q = at(), v = A.bet.v, f = P().vehicle ? P().vehicle.forward() : V(0, 0, 1), x = q.x + f.x * 9 + f.z * 3, z = q.z + f.z * 9 - f.x * 3; g().missions.clearAt(x, z, 3); v.body.setTranslation({ x, y: 0.4, z }, true); v.body.setLinvel({ x: 0, y: 0, z: 0 }, true); v.repair(); A.keep = A.bet; note = `${A.bet.name}'s car is yours. `; }
  api.endAct(true, n === 1 ? 'YOU WIN' : `${place[n].toUpperCase()} PLACE`, `${note}${api.fmt(t)}${nb ? ' · your best' : ''} · +${L().money(cash)}`);
}

