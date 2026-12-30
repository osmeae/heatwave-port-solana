// What the jobs of this folder are built from: how a job begins and ends, who speaks, cars that drive by themselves, places on the streets, money.
// A job is an object for HWX.jobs.add({ … }):
//   id, name, ic, col     as on the board      line   what it is, in one sentence a friend would understand
//   from, calls, yes      who rings, what they say (one of several), the word on the sign      w(ctx) how well it fits now, 0 = not at all
//   need                  'car' (a car is lent to somebody on foot), 'foot', 'air', '' = anything      lend  which car
//   start(A) update(A, dt) end(A, ok) shot(A, from, to, what) marks(A)      A = this one run; whatever hangs in A.cars, A.mates, A.drops is cleared away at the end
import * as THREE from 'three';
import { HWX } from '../../core/hooks.js';
import { GROUPS } from '../../world/physics.js';
import { clamp } from '../../core/utils.js';
import { car as lendCar } from '../cheats.js';

export const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), rnd = Math.random, hyp = Math.hypot, sgn = Math.sign;
export const g = () => HWX.g, S = () => HWX.mis.kit, L = () => HWX.life.kit, P = () => HWX.g.player;
export const at = () => S().ppos(), myCar = () => (P().state === 'car' && P().vehicle && !P().vehicle.dead ? P().vehicle : null);
export const far = (a, b = at()) => hyp(a.x - b.x, a.z - b.z), gy = (x, z, y = 6) => S().gy(x, z, y), kmh = (v) => Math.round(Math.abs(v.speed) * 3.6);
export const lean = () => !!g().engine.q.hwPh;
export const sees = (x, z, y = 1) => far({ x, z }, g().engine.camera.position) < 220 && g().traffic.hwSeen(x, z, y);

// ---------- chance without repetition: everything in a list comes once before anything comes again ----------
const decks = new Map();
export function draw(key, list) { key += list.length; let d = decks.get(key); if (!d || !d.length) { d = list.map((_, i) => i).sort(() => rnd() - 0.5); if (d.length > 1 && d[0] === (decks.get(key + '!') ?? -1)) d.push(d.shift()); } const i = d.shift(); decks.set(key, d); decks.set(key + '!', i); return list[i]; }
export const pick = (l) => l[Math.floor(rnd() * l.length)];

// ---------- the list of jobs, and one run ----------
export const J = (HWX.jobs = { list: [], run: null, err: 0, errMsg: '', drops: [], force: {} }); // force: a test may fix what is drawn by lot, { bomb: 'police' }
export const fate = (job, key, list) => { const f = J.force[job + '.' + key]; return f !== undefined ? list.find((e) => (e.id ?? e) === f) ?? list[0] : draw(job + key, list); };
const oops = (x) => { J.err++; J.errMsg = String((x && x.stack) || x).slice(0, 400); console.error(x); };
const waiting = []; // (HWX.mis is there only after the start of the game)
J.add = (def) => { J.list.push(def); if (HWX.mis) enter(def); else waiting.push(def); };
function enter(def) {
  HWX.mis.addJob(def, {
    start(A) { J.run = A; Object.assign(A, { cars: [], mates: [], drops: [], talk: [], talkT: 0, st: '', stT: 0, clock: 0 }); try { def.start(A); } catch (x) { oops(x); fail(A, 'The line went dead.'); } },
    update(A, dt) { A.clock += dt; A.stT += dt; try { speak(A, dt); for (const R of A.cars) crewOf(R, dt); for (const m of A.mates) m.tick(dt); def.update(A, dt); } catch (x) { oops(x); fail(A, 'The line went dead.'); } },
    end(A, ok, why) { J.run = null; try { if (def.end) def.end(A, ok, why); } catch (x) { oops(x); } bar(null); for (const m of A.mates) m.leave(); for (const R of A.cars) park(R); for (const d of A.drops) try { d(); } catch (x) { oops(x); } },
    shot(A, a, b, what) { if (def.shot) def.shot(A, a, b, what); }, marks: (A) => (def.marks ? def.marks(A) : A.target ? [{ x: A.target.x, y: A.target.y, z: A.target.z, kind: 'checkpoint' }] : []),
  });
}
HWX.boot.push(() => { for (const d of waiting.splice(0)) enter(d); });
export const stage = (A, st) => { A.st = st; A.stT = 0; };
export const quiet = (on) => S().quietLaw(on);
export const law = (n) => g().police.crime('mission', at(), n);

// out of the car at once and on his feet, for somebody who is about to stand somewhere else (behind a soft cut)
export function onFoot() { const p = P(); if (p.state === 'car' && p.vehicle) { p.vehicle.body.setLinvel({ x: 0, y: 0, z: 0 }, true); p.exitCar(true); } if (p.state === 'down') p.getUp(); return p.state === 'foot'; }
// why this job cannot begin right now; '' when it can
J.why = (def) => {
  const G = g(), p = P(), st = p.state; if (G.deathT !== undefined || !['foot', 'car', 'craft', 'swim'].includes(st)) return 'Not now.'; if (HWX.mis.act || G.missions.active || G.missions.hwAct) return 'One job at a time.'; if (HWX.interiors && HWX.interiors.zone) return 'Go outside first.';
  const fly = st === 'craft' && !p.craft.isBoat; if (def.need === 'air') return fly ? (def.ready ? def.ready() : '') : 'Get into the air first: any plane or helicopter.';
  if (st !== 'foot' && st !== 'car') return fly ? 'Land first.' : 'Come ashore first.'; if (G.police.wanted && !def.hot) return 'Lose the police first.'; if (def.need === 'foot' && st !== 'foot') { if (Math.abs(p.vehicle.speed) > 4) return 'Stop the car first.'; } return def.ready ? def.ready() : '';
};
J.start = (id, again) => {
  const def = J.list.find((d) => d.id === id); if (!def) return false; const no = J.why(def); if (no) { g().hud.notify(no); return false; }
  const p = P(); if (def.need === 'foot' && p.state === 'car') p.exitCar(); if (HWX.offer.now) HWX.offer.drop();
  if (def.need === 'car' && (!myCar() || p.vehicle.turret || (def.seats && seatsOf(p.vehicle) < def.seats))) { const r = lendCar(def.lend || 'muscle'); if (typeof r === 'string') { g().hud.notify(r); return false; } J.lent = p.lastCar; } else J.lent = null;
  return HWX.mis.begin(def);
};
const text = (s) => String(s).replace(/<[^>]+>/g, '');
export function win(A, title, cash, rep, note = '', style = 0) {
  if (HWX.mis.act !== A) return; const kit = L(), paid = cash > 0 ? kit.award(cash, rep, 0, A.def.name) : 0; if (HWX.rush && HWX.rush.style && style) HWX.rush.style(style, A.def.name);
  const id = A.def.id, score = A.score || paid || 1, nb = S().setBest(id, Math.round(score), A.def.lower); kit.bump('job'); const t = fresh(A); S().endAct(true, title, `${note ? note + ' ' : ''}${paid ? '+' + kit.money(paid) : ''}${nb && A.best0 ? ' · your best' : ''}`); lastWord(t);
}
// the end of a job wipes what was said before; the last line of the story comes after it
const fresh = (A) => (A.clock - A.said0 < 0.2 ? A.talk[A.talk.length - 1] : null), lastWord = (t) => { if (t && t[0]) g().hud.subtitle(`<b>${t[0]}</b>&ensp;${t[1]}`, 5); };
export function fail(A, why) { if (HWX.mis.act !== A) return; const t = fresh(A); quiet(false); S().endAct(false, why); lastWord(t); }

// the Y of a sign (the same button on a controller that answers calls)
export const yes = () => { const I = g().input; if (!I.hit('y') && !(I.device === 'pad' && I.hit('n'))) return false; I.pressed.delete('y'); I.pressed.delete('n'); return true; };

// ---------- who speaks: one line after the other, as long as it takes to read ----------
export function say(A, who, line, now = false) { if (now) { A.talk.length = 0; A.talkT = 0; } A.talk.push([who, line]); A.said0 = A.clock; }
export const quietNow = (A) => A.talk.length === 0 && A.talkT <= 0;
function speak(A, dt) { if ((A.talkT -= dt) > 0 || !A.talk.length) return; const [who, line] = A.talk.shift(), sec = clamp(text(line).length / 15 + 0.9, 2.2, 6); g().hud.subtitle(who ? `<b>${who}</b>&ensp;${line}` : line, sec + 0.3); A.talkT = sec; }
export const order = (A, html) => { A.obj = html; };

// ---------- a bar in the box with the order: fuse, fear, height. Written only when it changes ----------
let el = null, last = '';
export function bar(k, col = '#ffcf4a') { const box = g().hud.el.obj; if (k === null) { if (el) el.style.display = 'none'; last = ''; return; } if (!el) { el = document.createElement('i'); el.style.cssText = 'position:absolute;left:0;bottom:0;height:.26em;width:100%;transform-origin:0 0;border-radius:0 .2em .2em 0'; box.style.position = 'relative'; box.style.overflow = 'hidden'; } if (el.parentNode !== box) box.appendChild(el); const s = clamp(k, 0, 1).toFixed(2) + col; if (s === last) return; last = s; el.style.display = 'block'; el.style.background = col; el.style.transform = `scaleX(${s.slice(0, 4)})`; }

// ---------- places on the streets ----------
export const kerb = (l) => (l.axis === 'z' ? { x: sgn(l.ax - l.rd.pos) || 1, z: 0 } : { x: 0, z: sgn(l.az - l.rd.pos) || 1 }); // from the lane towards its pavement
// a point on a lane between `min` and `max` metres away. o: from, ahead (prefers what lies in front), len, hide (nobody sees it), outer (the lane at the kerb), f(l) more wishes
export function lane(min, max, o = {}) {
  const a = o.from || at(), v = myCar(), c = g().cam.yaw, f = o.dir || (v ? v.forward() : { x: Math.sin(c), z: Math.cos(c) }); let best = null, bs = -1e9;
  for (const l of g().traffic.lanes) {
    if (l.len < (o.len || 30) || (o.outer && l.k !== l.lanes - 1) || (o.f && !o.f(l))) continue; const mx = l.ax + l.ux * l.len * 0.5, mz = l.az + l.uz * l.len * 0.5; if (hyp(mx - a.x, mz - a.z) > max + l.len) continue;
    for (let i = 0; i < 3; i++) { const t = 8 + rnd() * (l.len - 16), x = l.ax + l.ux * t, z = l.az + l.uz * t, dx = x - a.x, dz = z - a.z, d = hyp(dx, dz); if (d < min || d > max) continue; const s = (o.ahead || 0) * ((dx * f.x + dz * f.z) / d) + rnd() - (o.way ? (l.ux * o.way.x + l.uz * o.way.z < 0.5 ? 2 : 0) : 0); if (s <= bs || (o.hide && sees(x, z)) || !L().carFree(x, z, o.room || 8)) continue; bs = s; best = { l, t, x, z, yaw: l.yaw, d, y: gy(x, z, 5) }; }
  }
  return best;
}
export const street = (q) => { const r = g().city.roads.slice().sort((a, b) => Math.abs((a.axis === 'z' ? q.x : q.z) - a.pos) - Math.abs((b.axis === 'z' ? q.x : q.z) - b.pos))[0]; return r ? r.name : 'the next street'; };
export function light(A, x, z, kind = 'cp', scale = 0.6, y) { const m = S().beacon(x, (y ?? gy(x, z, 5)) + 0.03, z, kind, scale); A.lit = m; return m; }
export const dark = (A) => { if (A.lit) { A.lit.removeFromParent(); A.lit = null; } };
export function goal(A, q, kind = 'cp', scale = 0.6) { dark(A); A.target = q ? { x: q.x, y: q.y, z: q.z } : null; if (q) light(A, q.x, q.z, kind, scale, q.y); }

// ---------- cars that drive by themselves: R = { v, c: who sits at the wheel } ----------
export function car(A, type, q, o = {}) {
  const v = g().vehicles.spawn(type, q.x, (q.y ?? gy(q.x, q.z)) + 0.06, q.z, q.yaw || 0, o.paint ? { paint: o.paint } : {}); Object.assign(v, { mission: true, throttle: 0, brake: 0, steer: 0 }); if (o.hp) v.health = o.hp;
  const R = { v, D: { pts: [], i: 0, rt: 0, aggr: 1, flee: 1 }, c: null, hp0: v.health, soft: o.soft ?? 1.8 }; if (o.driver !== false) seatDriver(R, o.driver); A.cars.push(R); return R;
}
export function seatDriver(R, name) { const G = g(), l = G.peds.civM, T = G.lib.templates.get(name) || G.lib.templates.get(pick(l)); if (!T) return; const c = new T0.Character(G.lib, T); c.dress(); L().seatIn(R.v, c); R.c = c; R.n = 0; R.acc = 0; }
export const T0 = {}; // the class of people, handed in by people.js
export const dropDriver = (R) => { const c = R.c; R.c = null; if (c) { c.root.removeFromParent(); c.dispose2(); } };
export const okCar = (v) => !!v && !v.stowed && !v.dead && g().vehicles.list.includes(v);
// a hit between two cars counts more than in the traffic of the town (there a car stands seventy of them): soft = how much
function crewOf(R, dt) { const I = R.v.lastImpact; if (R.soft && I && I.w && I.w.T && I.t !== R.kt) { R.kt = I.t; if (!R.v.dead) R.v.health = Math.max(Math.min(R.v.health, 210), R.v.health - I.f * I.f * R.soft); /* never into flames: a wreck in a job stands there and smokes */ } const c = R.c; if (!c) return; if (R.v.stowed || R.v.dead || P().vehicle === R.v) return dropDriver(R); const d = far(R.v.group.position, g().engine.camera.position); R.acc += dt; if (++R.n < (d < 30 ? 2 : d < 80 ? 5 : 20)) return; c.drive = R.v.gripPoints(); c.update(Math.min(R.acc, 0.4)); R.n = R.acc = 0; }
export const stop = (R) => { const v = R.v; v.throttle = 0; v.steer = 0; v.brake = 1; v.handbrake = Math.abs(v.speed) < 2; };
// along the streets to a point that may move
export function chase(R, q, dt, vmax = 26, lead = 0.5) {
  const v = R.v, D = R.D, o = v.group.position, d = far(q, o), T = g().traffic; v.handbrake = false; v.brake = 0;
  if (d < 45 || !D.pts.length) { const w = q.vel || { x: 0, z: 0 }; D.pts = [[q.x + w.x * lead, q.z + w.z * lead]]; D.i = 0; } else if ((D.rt -= dt) <= 0) { D.rt = 1.4; const r = T.route(T.nearestNode(o), T.nearestNode(q)); D.pts = (r ? L().lanePts(r, true) : []).concat([[q.x, q.z]]); D.i = 0; }
  return L().drive(v, D, dt, vmax);
}
// through the town without an end, away from `from`
export function roam(R, dt, vmax = 22, from = null) { const v = R.v, D = R.D; v.handbrake = false; v.brake = 0; if (!D.pts.length || L().drive(v, D, dt, vmax)) { let d = null; if (from) { const o = v.group.position, l = far(from, o) || 1; d = { x: (o.x - from.x) / l, z: (o.z - from.z) / l }; } const f = L().farRoute(v, 220, 700, d) || L().farRoute(v, 120, 700, { x: rnd() - 0.5, z: rnd() - 0.5 }); if (f) { D.pts = L().lanePts(f.route, true); D.i = 0; } } }
// a car nobody needs any more stays where one can see it, and goes when nobody looks
const litter = (HWX.jobs.litter = []);
export function park(R) { const v = R.v; dropDriver(R); if (!v || v.stowed || !g().vehicles.list.includes(v)) return; v.mission = false; v.hwL = 0; v.siren = false; if (P().vehicle === v || P().lastCar === v) return; stop(R); v.handbrake = true; litter.push(v); }
let sweep = 0;
HWX.tick.push((G, dt) => { if ((sweep -= dt) > 0 || !litter.length || G.state !== 'play') return; sweep = 1; for (let i = litter.length - 1; i >= 0; i--) { const v = litter[i], q = v.group.position; if (v.stowed || v.mission || !G.vehicles.list.includes(v) || P().vehicle === v || P().lastCar === v || P().entry) { if (!P().entry) litter.splice(i, 1); continue; } if (far(q) > 60 && !sees(q.x, q.z, q.y + 1)) { litter.splice(i, 1); G.vehicles.remove(v); } } });

// ---------- seats behind the front ones ----------
export const rows = (v) => (v.model.kit && v.model.kit.D.seats && v.model.kit.D.seats.rows) || [];
export const seatsOf = J.seats = (v) => (v.turret || (v.T.heavy && v.type !== 'bus') ? 0 : 1 + (rows(v).length ? 2 : 0)); // for passengers

// ---------- bangs ----------
// room on the road: the traffic there leaves (parked cars stay)
export const clearRoad = (x, z, r) => { for (const v of [...g().vehicles.list]) if (v.ai && v !== P().vehicle && far({ x, z }, v.group.position) < r) g().vehicles.remove(v); };
export const boom = (q, power = 1, from = null) => g().onExplosion(V(q.x, q.y ?? gy(q.x, q.z) + 0.6, q.z), power, from);
export const ray = (a, b, up = 1.2) => { const x = b.x - a.x, y = b.y - a.y, z = b.z - a.z, l = hyp(x, y, z) || 1; return !g().physics.ray(a.x, a.y + up, a.z, x / l, y / l, z / l, l - 0.5, GROUPS.STATIC); };
export const beep = (vol = 1, rate = 1) => g().audio.play('checkpoint', { vol, rate });
export { clamp, GROUPS, HWX, THREE };
