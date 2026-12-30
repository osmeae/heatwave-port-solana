// What the street events of this folder share. Each event is one file that calls add(kind, def) (HWX.life.add, features/life.js: one event at a time).
//   places    lane(), crossing(), kerb(): somewhere near him that he cannot see right now, ahead of him if possible
//   people    actor(): one person with a brain of the event · ring(): onlookers made of the ordinary public · gunner(): somebody who shoots at foes
//   cars      wheel(): a car with a driver · detour(): traffic goes round closed lanes · board(): somebody runs to the player's car and gets in
//   money     cash: bank notes that fall, lie about and are picked up by walking or driving through them
//   leave(E)  the end: cars and people of the event that he can still see stay, drive off or walk away, and go when nobody looks
import * as THREE from 'three';
import { HWX } from '../../core/hooks.js';
import { clamp, damp, angDamp } from '../../core/utils.js';
import { beachHeight } from '../../world/citymesh.js';
import { MAP } from '../../world/citygen.js';

export const rnd = Math.random, hyp = Math.hypot, PI = Math.PI, TAU = PI * 2, V = THREE.Vector3;
export const pick = (a) => a[Math.floor(rnd() * a.length)], between = (a, b) => a + rnd() * (b - a);
export const G = () => HWX.g, K = () => HWX.life.kit, lean = () => !!HWX.g.engine.q.hwPh;
export const me = () => K().ppos(), myCar = () => { const p = G().player; return p.state === 'car' && p.vehicle ? p.vehicle : null; }, onFoot = () => G().player.state === 'foot';
export const flat = (a, b) => hyp(a.x - b.x, a.z - b.z), away = (o) => flat(o, me());
export const good = (v) => !!v && !v.stowed && G().vehicles.list.includes(v), up = (p) => !!p && p.alive && p.state !== 'down' && G().peds.list.includes(p);
export const say = (t, sec = 4) => K().say(t, sec), voice = (who, t, sec = 4) => say(`<b>${who}</b>&ensp;“${t}”`, sec);
export const star = (n, at) => { if (G().police.wanted >= n) return; const l = law.least; law.least = 0; /* (a story's star comes even while the police are on strike) */ try { G().police.crime('mission', at || me(), n); } finally { law.least = l; } };
export const style = (n, label) => HWX.rush?.style?.(n, label);
export const shot = (name, pos, g = 0.5, o = {}) => { const M = G().audio.mix; if (M && G().audio.ctx && !G().audio.paused) try { M.shot(name, { g, pos, ref: 10, far: 220, send: 0.15, ...o }); } catch { /* no sound yet */ } };
export const seesIt = (x, z, y = 1.2, far = 190) => { const c = G().engine.camera.position; return hyp(x - c.x, z - c.z) < far && G().traffic.hwSeen(x, z, y); };
export const ground = (x, z, y = 3) => (x > MAP.beachX0 ? beachHeight(x, z) : K().gy(x, z, y));
const _v = new V(), _w = new V();

// ---------------- an event ----------------
export const add = (kind, def) => HWX.life.add(kind, def);
// the frame that all events have: phases (E.st, E.stT), a list of things to do when it ends
export function open(kind, title, x, z, o) { const E = K().newEv(kind, title, x, z, o); E.stT = 0; E.end = []; E.rel = true; E.shots = 0; return E; }
export const phase = (E, st) => { E.st = st; E.stT = 0; };
export const close = (E, why, msg) => K().endEv(E, msg || null, why);
export const every = (E, key, sec, dt) => { E[key] = (E[key] || 0) + dt; if (E[key] < sec) return false; E[key] = 0; return true; };
// the player shoots near by, or something blows up
export const violence = (E, r = 60) => { if (E.shots && E.shotD < r) return true; E.shots = 0; return false; };

// ---------------- places ----------------
// where he is going: his movement, or where he looks when he stands
function heading() { const v = myCar(), p = G().player, l = v ? v.velocity() : p.vel || _w.set(0, 0, 0), s = hyp(l.x, l.z); if (s > 3) return { x: l.x / s, z: l.z / s, s }; const d = G().engine.camera.getWorldDirection(_v), h = hyp(d.x, d.z) || 1; return { x: d.x / h, z: d.z / h, s: 0 }; }
// a point on a lane, min to max metres away; ok(lane, t, x, z) may refuse. inner / outer: which lane of the road
export function lane({ min = 90, max = 190, len = 40, pad = 10, ok, free = 9, side, ahead = 1, seen = false } = {}) {
  if (onFoot() && !seen) { min = Math.max(42, min * 0.6); max = Math.max(95, max * 0.6); } // who walks does not get there otherwise
  const g = G(), p = me(), h = heading(); let best = null, bs = -1e9;
  for (const l of g.traffic.lanes) {
    if (l.len < len || (side === 'inner' && l.k) || (side === 'outer' && l.k !== l.lanes - 1)) continue; const mx = (l.ax + l.bx) / 2 - p.x, mz = (l.az + l.bz) / 2 - p.z; if (hyp(mx, mz) > max + l.len / 2) continue;
    for (let i = 0; i < 3; i++) {
      const t = pad + rnd() * (l.len - 2 * pad), x = l.ax + l.ux * t, z = l.az + l.uz * t, dx = x - p.x, dz = z - p.z, d = hyp(dx, dz); if (d < min || d > max) continue;
      const s = ((dx * h.x + dz * h.z) / d) * ahead * (h.s > 8 ? 1.6 : 0.8) - (Math.abs(d - (min + max) / 2) / max) + rnd() * 0.7; if (s < bs) continue;
      if ((ok && !ok(l, t, x, z)) || !K().carFree(x, z, free) || (!seen && seesIt(x, z))) continue; bs = s; best = { l, t, x, z, yaw: l.yaw, d };
    }
  }
  return best;
}
// a crossing of two roads
export function crossing({ min = 90, max = 200, arms = 4, wide = 0 } = {}) {
  if (onFoot()) { min *= 0.6; max *= 0.7; }
  const p = me(), h = heading(); let best = null, bs = -1e9;
  for (const n of G().traffic.nodes) { const dx = n.x - p.x, dz = n.z - p.z, d = hyp(dx, dz); if (d < min || d > max || n.x < -735 || n.adj.length < arms || Math.min(n.hx || 6, n.hz || 6) < wide || seesIt(n.x, n.z)) continue; const s = ((dx * h.x + dz * h.z) / d) * (h.s > 8 ? 1.5 : 0.7) + rnd() * 0.8; if (s > bs) { bs = s; best = n; } }
  return best;
}
// the pavement beside a lane: k metres beyond the kerb
export function kerb(q, k = 1.6) { const l = q.l, half = l.rd.half, s = l.axis === 'z' ? Math.sign(q.x - l.rd.pos) || 1 : Math.sign(q.z - l.rd.pos) || 1, nx = l.axis === 'z' ? s : 0, nz = l.axis === 'z' ? 0 : s; return { x: l.axis === 'z' ? l.rd.pos + s * (half + k) : q.x, z: l.axis === 'z' ? q.z : l.rd.pos + s * (half + k), nx, nz }; }
export const block = (x, z) => { let b = null, bd = 1e9; for (const q of G().city.blocks) { const d = hyp(Math.max(q.x0 - x, 0, x - q.x1), Math.max(q.z0 - z, 0, z - q.z1)); if (d < bd) { bd = d; b = q; } } return b; };

// ---------------- people ----------------
// o: as mkPed in features/life.js, plus dress: [top, trousers, shoes] as 0xrrggbb, cop: an officer, join: rather somebody who walks by anyway
export async function actor(E, o) {
  const p = await K().mkPed({ role: 'hwl', ev: E, ...(o.cop ? { names: [pick(['Police_Male_03', 'Police_Male_06', 'Police_Male_07'])] } : {}), ...o, brain: (e, dt) => (e.act || o.brain)(e, dt), init: (e) => {
    if (o.dress) { const L = paint(o.dress); e.c.dress(L); } e.home = { x: o.x, z: o.z, h: o.h || 0 };
    e.onHurt = (from) => { if (from === G().player) { e.hitByMe = true; if (o.cop) G().police.crime('mission', e.pos, 2); } if (o.hurt) o.hurt(e, from); };
    e.onDeath = (from) => { if (from === G().player) { if (o.cop) G().police.crime('mission', e.pos, 3); else if (o.guilt) G().police.crime('killped', e.pos, e); } if (o.dead) o.dead(e, from); };
    if (o.init) o.init(e); } });
  if (p) { if (o.cop) p.badge = 1; E.peds.push(p); if (E.dead) { K().dropPed(p); return null; } } return p;
}
let looks = 9e6; const LIN = (h) => [(h >> 16) & 255, (h >> 8) & 255, h & 255].map((x) => Math.pow(x / 255, 2.2)), paint = (d) => ({ id: looks++, c: d.map((h) => (h === null || h === undefined ? null : LIN(h))), skin: [1, 1, 1], plain: 1 });
export const stop = (e, dt) => { e.speed = damp(e.speed, 0, 8, dt); }, turnTo = (e, dt, x, z, k = 6) => { e.heading = angDamp(e.heading, Math.atan2(x - e.pos.x, z - e.pos.z), k, dt); };
export const cheer = (e, names) => e.c.playGesture(pick(names || ['m_cheer_01', 'm_cheer_02', 'm_claphands_01', 'm_wave_01']), true, 0.3);
// runs away from a point, along walls
export function flee(e, dt, from, sp = 4.9) {
  if (e.c.gesture) e.c.stopGesture(0.2); const dx = e.pos.x - from.x, dz = e.pos.z - from.z, l = hyp(dx, dz) || 1; let a = Math.atan2(dx, dz); const free = (q) => !G().physics.ray(e.pos.x, e.pos.y + 0.7, e.pos.z, Math.sin(q), 0, Math.cos(q), 2.2, 1);
  if ((e.turnT = (e.turnT || 0) - dt) <= 0) { e.turnT = 0.35; e.goA = a; const s = e.hand || (e.hand = rnd() < 0.5 ? 1 : -1); for (const q of [0, 0.7, -0.7, 1.4, -1.4, 2.2, -2.2]) if (free(a + q * s)) { e.goA = a + q * s; if (Math.abs(q) > 1) e.hand = Math.sign(q * s); break; } }
  a = e.goA; e.steer(dt, e.pos.x + Math.sin(a) * 5, e.pos.z + Math.cos(a) * 5, sp, 9); return l;
}
// somebody who shoots: at the nearest of foes() he can see; keeps to his post when he has one
export function gunner(E, e, dt, foes, { hurt = 9, mine = 5, range = 45, post = true, pace = 3.4 } = {}) {
  const g = G(), c = e.c, P = g.player; let t = null, bd = range; if ((e.pickT = (e.pickT || 0) - dt) <= 0) { e.pickT = 0.5 + rnd() * 0.3; for (const f of foes()) { const q = f === P ? me() : f.pos, d = q ? flat(q, e.pos) : 1e9; if (d < bd && g.police.lineOfSight(e.pos, q)) { bd = d; t = f; } } e.foe = t; }
  t = e.foe; if (t && t !== P && !up(t)) t = e.foe = null; if (t === P && /dead|busted/.test(P.state)) t = null;
  if (!t) { c.aimW = damp(c.aimW || 0, 0.0, 6, dt); g.weapons.placeGun(e, c, null, true); if (post && e.post && flat(e.pos, e.post) > 0.6) e.steer(dt, e.post.x, e.post.z, pace, 8); else stop(e, dt); return false; }
  const q = t === P ? me() : t.pos; if (post && e.post && flat(e.pos, e.post) > 0.8) e.steer(dt, e.post.x, e.post.z, pace, 8); else { stop(e, dt); turnTo(e, dt, q.x, q.z, 9); }
  c.aimW = damp(c.aimW || 0, 1, 8, dt); const a = (c.aim ||= new V()).set(q.x, q.y + (t === P && P.state === 'car' ? 0.8 : 1.15), q.z); g.weapons.placeGun(e, c, a, true);
  if ((e.fireT = (e.fireT ?? 0.4 + rnd()) - dt) <= 0 && c.aimW > 0.85) { e.fireT = 0.45 + rnd() * 0.9; const h = c.bones.rhand.getWorldPosition(new V()), d = _v.copy(a).sub(h).normalize(); g.weapons.fire(e, h.clone().addScaledVector(d, 0.25), a, { damage: t === P ? mine : hurt, spread: 0.035 + flat(e.pos, q) * 0.0016 }); }
  return true;
}
export const lowerGun = (e, dt, show) => { e.c.aimW = damp(e.c.aimW || 0, 0, 6, dt); if (e.c.aimW < 0.02) e.c.aim = null; G().weapons.placeGun(e, e.c, null, !!show); };

// Onlookers: n people in a ring round x, z, on foot, from the ordinary public. The cheap ones far away and the full ones near the player are the same people (features/crowd-swap.js),
// so they come, run away and go on like everybody else. fit(x, z) refuses places. animate() lets those near him cheer, film and dance.
export function ring(E, x, z, r0, r1, n, fit, at) { // at(): a place to try, if they do not stand in a ring
  const C = HWX.crowd; E.ring = { x, z, r0: r0 - 2.5, r1: r1 + 3, A: [] }; if (!C || !C.stand) return 0; if (lean()) n = Math.min(n, 9);
  for (let i = 0, k = 0; i < n && k < n * 4; k++) { const a = rnd() * TAU, r = between(r0, r1), S = at && at(), px = S ? S.x : x + Math.sin(a) * r, pz = S ? S.z : z + Math.cos(a) * r; if ((fit && !fit(px, pz)) || E.ring.A.some((q) => hyp(q.x - px, q.z - pz) < 0.75) || !K().clearAt(px, pz, ground(px, pz), 0.35)) continue; const q = C.stand(px, ground(px, pz), pz, S ? S.h : Math.atan2(x - px, z - pz), 400, block(px, pz)); if (!q) break; E.ring.A.push({ q, gen: q.gen, x: px, z: pz }); i++; }
  E.end.push(() => scatter(E, 0)); return E.ring.A.length;
}
const MOODS = { party: ['m_cheer_01', 'm_cheer_02', 'm_claphands_01', 'm_take_picture', 'm_take_picture', 'm_dancing_neutral', 'm_dancing_sexy', 'm_wave_01'], watch: ['m_take_picture', 'm_gestic_talk_excited_02', 'm_gestic_listen_neutral_01', 'm_idle_waiting_01', 'm_take_picture', 'm_claphands_01'], fear: ['m_idle_nervous_01', 'm_take_picture', 'm_gestic_talk_excited_02'], cheer: ['m_cheer_01', 'm_cheer_02', 'm_claphands_01', 'm_wave_01'] };
export function animate(E, dt, mood = 'party', x, z) {
  const R = E.ring; if (!R || !every(E, 'animT', 0.4, dt)) return; const list = MOODS[mood];
  for (const p of G().peds.list) {
    if (p.role !== 'civ' || !p.alive || p.brain || p.state !== 'idle') continue; const d = hyp(p.pos.x - R.x, p.pos.z - R.z); if (d < R.r0 || d > R.r1) continue;
    p.onRoad = p.y < 0.08; p.lookP = (p.lookP || new V()).set(x ?? R.x, 0, z ?? R.z); p.lookU = p.t + 1; p.idleT = Math.max(p.idleT, 3); if (p.showE !== E || p.mood !== mood || (p.showT -= 0.4) <= 0) { p.showE = E; p.mood = mood; p.showT = 3 + rnd() * 7; p.c.playGesture(pick(list), true, 0.4); }
  }
}
// the show is over: they go their way (0), or run (from a point)
export function scatter(E, from) {
  const R = E.ring; if (!R) return; E.ring = null; for (const { q, gen } of R.A) if (q.on && q.gen === gen) { q.st = 0.5 + rnd() * 5; q.stay = 0; }
  for (const p of G().peds.list) if (p.role === 'civ' && p.alive && !p.brain && p.state === 'idle' && hyp(p.pos.x - R.x, p.pos.z - R.z) < R.r1) { p.showE = null; p.onRoad = false; p.idleT = 0.4 + rnd() * 4; }
  if (from) G().peds.panic(_v.set(from.x, 0, from.z).clone(), null, R.r1 + 20);
}
// people near by come running to a place on the road (money!): borrowed for a while. n at most
export function lure(E, x, z, r, n, brain) {
  const g = G(), W = HWX.crowd && HWX.crowd.swap, out = (E.lured ||= []); for (const p of g.peds.list) { if (out.length >= n) break; if (p.role !== 'civ' || !p.alive || p.brain || p.hwEv || p.onRemove || p.state === 'down' || p.state === 'flee' || flat(p.pos, { x, z }) > r || (W && !W.plain(p))) continue; p.hw = null; p.cross = null; p.state = 'walk'; p.c.stopGesture(0.2); p.brain = (dt) => { if (p.state === 'flee' || E.dead) return free(p); brain(p, dt); }; out.push(p); }
  if (!E.lureEnd) { E.lureEnd = 1; E.end.push(() => { for (const p of E.lured) free(p); }); } return out.length;
}
function free(p) { p.brain = null; p.onRoad = false; p.crossY = undefined; if (!p.alive) return; p.c.stopGesture(0.3); if (p.state === 'walk') G().peds.assignNearestRing(p); }

// ---------------- cars ----------------
export async function wheel(E, type, x, z, yaw, { paint, driver = true, dress, name, health } = {}) {
  const v = K().mkCar(type, x, z, yaw, paint); E.cars.push(v); if (health) v.health = health; v.hwEv = 1; v.blow = v.blowN = 0; v.blowT = v.lastImpact ? v.lastImpact.t : 0; v.stays = v.goes = undefined; if (type === 'police') v.police = true;
  if (driver) { const c = await K().mkChar(name || (type === 'police' ? pick(['Police_Male_03', 'Police_Male_06']) : pick(G().peds.civM))); if (c) { if (E.dead) { K().dropChar(c); return null; } if (dress) c.dress(paintLook(dress)); K().seatIn(v, c); E.chars.push(c); v.wheelman = c; } }
  return E.dead ? null : v;
}
export const paintLook = (d) => paint(d);
// takes the driver out and puts him on his feet beside the car
export async function bail(E, v, o) {
  const c = v.wheelman; if (!c) return null; v.wheelman = null; const name = c.T.name, L = c.outfit, d = v.doorWorld(1); K().dropChar(c); E.chars = E.chars.filter((q) => q !== c); v.door(1, 1.5); shot('door_open', d, 0.5);
  return actor(E, { x: d.x, z: d.z, h: v.yaw() + PI / 2, names: [name], ...o, init: (e) => { if (L) e.c.dress(L); if (o.init) o.init(e); } });
}
// a car of the traffic goes away, driver and all (traffic.removeCar alone leaves it standing there, without a driver, for ever)
export const clear = (c) => { G().traffic.removeCar(c); c.v.ai = null; G().vehicles.remove(c.v); };
// closed lanes: whoever would turn into one goes another way, whoever is in it already drives out
export function detour(E, dt) { const S = E.shut; if (!S || !every(E, 'detT', 0.3, dt)) return; for (const c of G().traffic.cars) { const n = c.next; if (!n || !S.has(n.to) || c.path.kind !== 'lane') continue; const o = (c.path.outs || []).filter((q) => !S.has(q.to)); if (o.length) c.next = pick(o); } }
export const follow = (pts, o) => ({ pts, i: 0, ...o });
// A road through the town for a car that stands or drives anywhere on a street: first along the lane it is in (the one it looks along, if there is a choice), so that it does not
// cut across a verge with palms, then on by lanes. past: a place it should come by; else anywhere min to max metres away
export function away2(v, min = 260, max = 620, past) {
  const T = G().traffic, p = v.pos, f = v.forward(); let L = null, bs = -1e9, best = null, bd = -1e9;
  for (const l of T.lanes) { const dx = p.x - l.ax, dz = p.z - l.az, t = dx * l.ux + dz * l.uz, o = Math.abs(dx * l.uz - dz * l.ux); if (t < -8 || t > l.len - 4 || o > 11) continue; const s = (f.x * l.ux + f.z * l.uz) * 3 - o; if (s > bs) { bs = s; L = { l, t }; } }
  if (!L) { const q = K().farRoute(v, min, max); return q ? follow(legs(q.route), { aggr: 1, flee: 1 }) : null; }
  const { l, t } = L, far = T.nodes.filter((n) => { const d = flat(n, p); return d > min && d < max; }); for (let i = 0; i < 12 && far.length; i++) { const n = far.splice(Math.floor(rnd() * far.length), 1)[0], r = n === l.to ? null : T.route(l.to, n); if (!r || r.length < 2 || r[1] === l.from) continue; const s = rnd() * 30 + ((n.x - p.x) * l.ux + (n.z - p.z) * l.uz) * 0.08 - (past ? r.reduce((m, q, k) => (k ? Math.min(m, toLine(past, r[k - 1], q)) : m), 400) * 2 : 0); if (s > bd) { bd = s; best = r; } }
  if (!best) return null; const pts = []; for (let d = Math.max(0, t) + 12; d < l.len - 5; d += 18) pts.push([l.ax + l.ux * d, l.az + l.uz * d]); return follow([...pts, ...legs(best)], { aggr: 1, flee: 1 });
}
const toLine = (p, a, b) => { const x = b.x - a.x, z = b.z - a.z, k = clamp(((p.x - a.x) * x + (p.z - a.z) * z) / (x * x + z * z || 1), 0, 1); return hyp(p.x - a.x - x * k, p.z - a.z - z * k); };
// Drives after another car. Straight at it as long as nothing stands between them; else along the way it has gone itself (a trail of points), because a straight line round a corner
// ends in a house. C: { aggr: 1 } to begin with. cap: not faster than this
export function hunt(v, C, prey, dt, cap = 0, vmax = 30) {
  const o = v.pos, t = prey.pos, d = flat(o, t), L = (C.trail ||= [[t.x, t.z]]), e = L[L.length - 1]; if (hyp(e[0] - t.x, e[1] - t.z) > 6) L.push([t.x, t.z]);
  if ((C.seeT = (C.seeT || 0) - dt) <= 0) { C.seeT = 0.35; C.see = d < 9 || (d < 65 && !G().physics.ray(o.x, o.y + 0.9, o.z, (t.x - o.x) / d, 0, (t.z - o.z) / d, d - 3, 1)); }
  if (C.see) { const w = prey.velocity(); C.pts = [[t.x + w.x * 0.5, t.z + w.z * 0.5]]; C.i = 0; C.on = false; if (L.length > 12) C.trail = L.slice(-6); }
  else if (!C.on) { let b = 0, bd = 1e9; L.forEach((q, i) => { const r = hyp(q[0] - o.x, q[1] - o.z); if (r < bd) { bd = r; b = i; } }); if (bd < 90) { C.on = true; C.pts = L; C.i = b; } else { K().chase(v, C, prey, dt, cap); return; } }
  C.cap = cap; K().drive(v, C, dt, vmax);
}
// the lanes from crossing to crossing, a point every 25 m
function legs(r) { const pts = []; for (let i = 0; i + 1 < r.length; i++) { const l = (r[i].outs || []).filter((q) => q.to === r[i + 1]).sort((a, b) => a.k - b.k)[0]; if (!l) { pts.push([r[i + 1].x, r[i + 1].z]); continue; } for (let d = Math.min(6, l.len * 0.2); d < l.len - 5; d += 25) pts.push([l.ax + l.ux * d, l.az + l.uz * d]); pts.push([l.bx - l.ux * 5, l.bz - l.uz * 5]); } return pts; }

// Somebody runs to the player's car and gets in. side: -1 the front seat beside him, -2 behind him on the right. Call it every frame; true = he sits (E.riders)
export function board(E, e, v, dt, side = -1) {
  if (e.inCar) return true; const d = v.doorWorld(-1); if (side === -2) d.addScaledVector(v.forward(), -0.85); const far = hyp(d.x - e.pos.x, d.z - e.pos.z);
  if (far > 0.95) { e.steer(dt, d.x, d.z, far > 3 ? 5.2 : 3, 10); return false; } if (Math.abs(v.speed) > 3.5) return false; e.inCar = 1; const name = e.c.T.name, L = e.c.outfit; if (side === -1) v.door(-1, 1.1); shot('door_open', d, 0.6); shot('door_close', d, 0.5, { wait: 1 });
  K().dropPed(e); E.peds = E.peds.filter((q) => q !== e);
  K().mkChar(name).then((c) => { if (!c) return; if (E.dead || !good(v)) return K().dropChar(c); if (L) c.dress(L); K().seatIn(v, c, -1); if (side === -2) c.root.position.z -= 0.86; c.rides = v; E.chars.push(c); (E.riders ||= []).push(c); }); return true;
}
export async function unboard(E, c, v, o) { const name = c.T.name, L = c.outfit, d = v.doorWorld(-1); K().dropChar(c); E.chars = E.chars.filter((q) => q !== c); E.riders = (E.riders || []).filter((q) => q !== c); if (good(v)) v.door(-1, 1.3); shot('door_open', d, 0.6); return actor(E, { x: d.x, z: d.z, h: v.yaw() - PI / 2, names: [name], role: 'civ', ...o, init: (e) => { if (L) e.c.dress(L); if (o && o.init) o.init(e); } }); }

// ---------------- money ----------------
const N = 170, BIG = 2.1, _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _s = new V(), ZERO = new V(0, 0, 0);
export const cash = (HWX.eventCash = {
  L: [], im: null, sum: 0, sumT: 0, got: 0, n: 0,
  // one note bundle: value in $, thrown with speed (vx, vy, vz)
  drop(x, y, z, worth, vx = 0, vy = 0, vz = 0) { if (this.L.length >= (lean() ? 60 : N)) this.L.shift(); this.L.push({ x, y, z, vx, vy, vz, worth, a: rnd() * TAU, b: rnd() * TAU, w: 2 + rnd() * 5, on: 0, t: 0 }); },
  tick(dt) {
    const L = this.L; if (!L.length) { if (this.im && this.im.visible) this.im.visible = false; this.pay(dt); return; } if (!this.im) this.build(); this.im.visible = true;
    const p = me(), car = myCar(), r = car ? 2.3 : 1.35; let i = 0;
    for (let k = L.length - 1; k >= 0; k--) {
      const c = L[k]; c.t += dt; if (!c.on) { const drag = Math.exp(-1.7 * dt); c.vx *= drag; c.vz *= drag; c.vy = Math.max(c.y > 9 ? -4.2 : -1.9, c.vy - 7 * dt); if (c.y < 9 && c.vy < -1.9) c.vy = Math.min(-1.9, c.vy + 14 * dt); c.x += (c.vx + Math.sin(c.a) * 0.9) * dt; c.z += (c.vz + Math.cos(c.b) * 0.9) * dt; c.y += c.vy * dt; c.a += c.w * dt; c.b += c.w * 0.7 * dt; if ((c.gt = (c.gt || 0) - dt) <= 0) { c.gt = 0.3; c.gy = ground(c.x, c.z, Math.max(1.5, c.y + 0.3)); } if (c.y < c.gy + 0.05) { c.y = c.gy + 0.045; c.on = 1; c.a = c.b = 0; c.h = rnd() * TAU; } }
      if (Math.abs(c.y - p.y) < 2.6 && hyp(c.x - p.x, c.z - p.z) < r) { this.sum += c.worth; this.sumT = 0.9; this.n++; L.splice(k, 1); shot('ui_pick', null, 0.05, { bus: 'ui', gap: 0.07 }); continue; } if (c.t > 75) L.splice(k, 1);
    }
    for (const c of L) { if (c.on) _q.setFromEuler(_e.set(0, c.h, 0)); else _q.setFromEuler(_e.set(c.a, c.b, c.a * 0.5)); _m.compose(_s.set(c.x, c.y, c.z), _q, BB); this.im.setMatrixAt(i++, _m); } this.im.count = i; this.im.instanceMatrix.needsUpdate = true; this.pay(dt);
  },
  // the sum is told when he stops picking up for a moment, not for every note
  pay(dt) { if (this.sum > 0 && (this.sumT -= dt) <= 0) { const m = K().award(this.sum, 0, 0, this.label || 'Picked up'); K().bump('found', m || 0); this.got += this.sum; this.sum = 0; } },
  build() { const k = new (K().MK)(); k.at(0, 0, 0); k.box(-0.085, 0, -0.04, 0.085, 0.012, 0.04, 0x3f8347, [0.2, 0.46, 0.23]); k.box(-0.03, 0.011, -0.026, 0.03, 0.014, 0.026, [0.46, 0.62, 0.36]); this.im = new THREE.InstancedMesh(k.geo(k.s), K().vmat(), N); this.im.frustumCulled = false; this.im.castShadow = false; this.im.count = 0; this.im.name = 'hwCash'; K().scene().add(this.im); },
  // somebody else picks up the nearest one within r of a point; true = he got it
  take(x, z, r = 0.8) { for (let k = 0; k < this.L.length; k++) { const c = this.L[k]; if (c.on && hyp(c.x - x, c.z - z) < r) { this.L.splice(k, 1); return true; } } return false; },
  nearest(x, z, r = 40) { let b = null, bd = r; for (const c of this.L) { const d = hyp(c.x - x, c.z - z); if (d < bd && c.y < 3) { bd = d; b = c; } } return b; },
  clear() { this.L.length = 0; },
});
const BB = new V(BIG, BIG, BIG);

// ---------------- the E key ----------------
// what E does right here: tell it every frame while it is true. It comes before the player's own keys, or E would open the door of the burning car (or let him step out of his own at 80 km/h)
let USE = null, useAt = -9;
export function use(label, fn) { USE = fn; useAt = performance.now(); G().hud.prompt('use', `<b>E</b> ${label}`, 0.3); }
HWX.pIn.unshift((p, dt, inp) => { if (!USE) return false; if (performance.now() - useAt > 250) { USE = null; return false; } if (inp.hit('e')) { for (const s of [inp.pressed, inp.touch.pressed, inp.pad.hits]) s.delete('e'); /* (a finger and a controller press it elsewhere) */ const f = USE; USE = null; try { f(); } catch (x) { console.error(x); } } return false; });

// ---------------- things ----------------
export function thing(E, x, y, z, yaw, build, shadow = true) { const k = new (K().MK)(); k.at(0, 0, 0); build(k); const m = k.mesh(shadow); m.position.set(x, y, z); m.rotation.y = yaw; K().scene().add(m); E.objs.push(m); return m; }
// something that belongs to a car (tin cans, a float) and stays on it as long as the car is there, also after the event
const WORN = []; export function fix(E, v, m) { E.objs = E.objs.filter((o) => o !== m); m.removeFromParent(); m.position.set(0, 0, 0); m.rotation.set(0, 0, 0); v.group.add(m); WORN.push({ v, m }); return m; }
// the same for something a person wears (a veil): people are used again as well, so it comes off as soon as this one has left the scene
export function wears(c, m) { WORN.push({ c, m }); return m; }
function undress(all) { for (let i = WORN.length - 1; i >= 0; i--) { const w = WORN[i]; if (!all && (w.c ? w.c.root.parent : good(w.v))) continue; w.m.removeFromParent(); w.m.traverse((o) => { if (o.geometry) o.geometry.dispose(); }); WORN.splice(i, 1); } }
export const worn = () => WORN.length;
// a solid body that stands there only during the event. shape: Rapier collider description, already placed
export function solid(E, desc, x, y, z, yaw) { const P = G().physics, R = P.R, b = P.world.createRigidBody(R.RigidBodyDesc.fixed().setTranslation(x, y, z).setRotation({ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) })); desc.setFriction(0.8).setCollisionGroups((1 << 16) | 0xffff); const c = P.world.createCollider(desc, b); P.handles.set(c.handle, { kind: 'event', static: true }); let there = true; const kill = () => { if (!there) return; there = false; P.handles.delete(c.handle); P.world.removeRigidBody(b); }; E.end.push(kill); return kill; }
export const smoke = (p, v, life, s0, grow, c0, c1, drag = 0.8, grav = -0.2) => G().fx.smoke.emit(p, v, life, s0, grow, c0, c1, drag, grav);
export const glow = (p, v, life, s0, grow, c0, c1, drag = 1, grav = 0) => G().fx.add.emit(p, v, life, s0, grow, c0, c1, drag, grav);
export function fire(p, dt, k = 1, w = 0.5) { for (let i = rnd(); i < dt * 60 * k; i++) glow(_v.set(p.x + (rnd() - 0.5) * w, p.y + rnd() * 0.3, p.z + (rnd() - 0.5) * w), _w.set((rnd() - 0.5) * 0.7, 1.8 + rnd() * 1.6, (rnd() - 0.5) * 0.7), 0.4 + rnd() * 0.35, 0.5 + rnd() * 0.7 * Math.min(2, k), -0.2, [7, 3.3, 0.8, 1], [2, 0.4, 0.05, 0], 1.4, -1); for (let i = rnd(); i < dt * 16 * k; i++) smoke(_v.set(p.x, p.y + 0.9, p.z), _w.set((rnd() - 0.5) * 0.8, 2.2 + rnd(), (rnd() - 0.5) * 0.8), 3, 0.7, 3.4, [0.07, 0.065, 0.06, 0.65], [0.22, 0.21, 0.2, 0], 0.5, -0.5); }
// One of the four lights that shots and blasts use, kept on for a show at night as long as it is told so every frame (no light of its own: that would cost every material)
const _c = new THREE.Color();
export function shine(E, x, y, z, col, k, dist = 18) {
  if (lean()) return; let q = E.lampL; if (!q) { q = G().fx.lights.find((o) => o.t <= 0 && !o.siren); if (!q) return; E.lampL = q; } if (q.siren) return void (E.lampL = null);
  q.l.position.set(x, y, z); q.l.color.copy(_c.setRGB(...col)); q.l.distance = dist; q.i0 = q.l.intensity = k; q.t = q.dur = 0.1; q.l.visible = true;
}
// a sound that goes on at a place, as long as it is told so every frame
export class Drone { constructor(name, o = {}) { this.name = name; this.o = { ref: 12, far: 260, ...o }; this.p = {}; } at(pos, g = 0.5, rate = 1) { const A = G().audio, M = A.mix; if (!M || !A.ctx) return; const L = (this.l ||= M.loop(this.name, { filter: true, place: true, send: 0.3, ...(this.o.bus ? { bus: this.o.bus } : {}) })), q = M.place(pos.x, pos.y, pos.z, this.o.ref, this.o.far, this.p); L.set(g * q.g, rate, q.lp); L.at(q); } stop() { if (this.l) { this.l.end(); this.l = null; } } }

// a crowd that shouts for joy: a burst of voices and clapping hands
export function roar(pos, k = 1) {
  const A = G().audio, c = A.ctx; if (!c || A.paused) return; const sp = A.spatial(new V(pos.x, (pos.y || 0) + 1.4, pos.z), 14, 190); if (!sp || !A.white) return; const t = c.currentTime, o = A.out(sp, 0.5), len = 1.3 + k;
  for (const [f, q, v] of [[620, 1.6, 0.5], [1150, 2.2, 0.34], [2400, 1.2, 0.13]]) { const s = A.noise(A.white, false), b = c.createBiquadFilter(), e = c.createGain(); b.type = 'bandpass'; b.Q.value = q; b.frequency.setValueAtTime(f * 0.85, t); b.frequency.linearRampToValueAtTime(f * 1.12, t + 0.35); b.frequency.linearRampToValueAtTime(f * 0.8, t + len); e.gain.setValueAtTime(1e-4, t); e.gain.linearRampToValueAtTime(v * k * Math.min(1, sp.gain), t + 0.18); e.gain.setTargetAtTime(1e-4, t + len * 0.45, len * 0.22); s.connect(b); b.connect(e); e.connect(o); s.start(t); s.stop(t + len + 0.6); }
  for (let i = 0; i < 9 * k; i++) shot('m_clap', pos, 0.07 + rnd() * 0.09, { wait: 0.1 + rnd() * len, rate: 0.85 + rnd() * 0.5, prio: 0 });
}
// a car that is moved along a figure instead of driven (the show cars of a takeover). It becomes an ordinary car when something hits it hard
// (velocity() says nothing: the crowd would run away from a car that goes round and round in front of it)
const NONE = new V(); export function glide(v) { v.velocity = () => NONE.clone(); v.body.setBodyType(G().physics.R.RigidBodyType.KinematicPositionBased, true); v.kinematic = true; v.kinYaw = v.yaw(); v.kinVel = null; v.throttle = 0; v.brake = 0; }
export const unglide = (v) => { if (Object.hasOwn(v, 'velocity')) delete v.velocity; };

// ---------------- what traffic stops for ----------------
// things on the road that are neither a car nor a person (birds, a ramp): { x, z, r }
export const blocks = new Set();
HWX.boot.push((g) => { const T = g.traffic, was = T.collectObstacles; T.collectObstacles = function () { const L = was.call(this); for (const b of blocks) L.push({ x: b.x, z: b.z, r: b.r || 0.5, vx: 0, vz: 0 }); return L; }; });

// ---------------- the law looks away ----------------
// deaf(kind) = this crime is nobody's business right now (donuts at a takeover, a stunt for a film). least: with fewer stars than this nobody comes (the police strike)
export const law = { least: 0, stopped: 0, deaf: (kind) => !!(HWX.life.ev && HWX.life.ev.loose && /^(bump|speeding|redlight|pavement|reckless)$/.test(kind)) };
HWX.boot.push((g) => {
  const P = g.police, C = P.crime.bind(P), R = P.raise.bind(P);
  P.crime = (kind, pos, victim) => { try { if (law.deaf(kind)) return undefined; } catch { /* as always */ } return C(kind, pos, victim); };
  P.raise = (n) => { if (law.least && Math.round(n) < law.least) { law.stopped++; return undefined; } return R(n); };
});

// ---------------- the end ----------------
const STAY = [];
// call it in clean(E): whoever and whatever he can still see stays. A car with a driver drives off (go: false = it stays where it is), people of the event walk away
export function leave(E) {
  for (const f of E.end.splice(0)) try { f(); } catch (x) { console.error(x); } const mine = myCar();
  for (const v of E.cars.splice(0)) {
    unglide(v); if (v.kinematic && good(v)) v.makeDynamic();
    const chars = E.chars.filter((c) => c.hwSeat && c.hwSeat.v === v); if (v !== mine && good(v) && (seesIt(v.pos.x, v.pos.z, 1.2, 230) || away(v.pos) < 40)) { E.chars = E.chars.filter((c) => !chars.includes(c)); const go = v.wheelman && chars.includes(v.wheelman) && !v.dead && v.stays !== true, A = go ? v.goes || away2(v, 160, 520) : null; if (v.lights === undefined) v.siren = false; STAY.push({ v, chars, A, t: 0, out: 0 }); if (!A) K().park(v); }
    else E.cars.push(v);
  }
  const keep = E.cars.slice(); E.cars = keep;
  for (const p of E.peds.splice(0)) { if (p.role === 'hwl' && p.alive && G().peds.list.includes(p) && (seesIt(p.pos.x, p.pos.z, 1.2, 120) || away(p.pos) < 20)) { p.onHurt = p.badge ? p.onHurt : null; const from = { x: p.pos.x + (rnd() - 0.5), z: p.pos.z + (rnd() - 0.5) }; p.act = null; p.brain = (dt) => { lowerGun(p, dt, p.badge && p.foe); if (p.state === 'flee') p.state = 'walk'; if (p.cool === undefined) p.cool = 1 + rnd() * 3; if ((p.cool -= dt) > 0) return stop(p, dt); flee(p, dt, p.fearOf || from, p.fearOf ? 4.6 : 1.35); }; p.c.stopGesture(0.4); STAY.push({ p, t: 0, out: 0 }); } else E.peds.push(p); }
}
export const stayers = () => STAY.length;
let T = 0;
HWX.tick.push((g, dt) => {
  if (!(dt > 0) || g.state !== 'play' || !HWX.life || !HWX.life.kit) return; dt = Math.min(dt, 0.1); cash.tick(dt); if (WORN.length) undress(); if (!STAY.length) return; const busy = !!HWX.life.ev; T += dt; const look = T > 0.35; if (look) T = 0;
  for (let i = STAY.length - 1; i >= 0; i--) {
    const s = STAY[i], q = s.v ? s.v.pos : s.p.pos; s.t += dt; if (s.A && good(s.v) && !s.v.dead && s.v.driver !== g.player) { if (K().drive(s.v, s.A, dt, 17)) s.A = null; for (const c of s.chars) if (away(q) < 60) c.update(dt); }
    if (s.v && (!good(s.v) || s.v.driver === g.player || g.player.vehicle === s.v)) { for (const c of s.chars) K().dropChar(c); K().dropCar(s.v); STAY.splice(i, 1); continue; } if (s.p && (!s.p.alive || !g.peds.list.includes(s.p))) { K().dropPed(s.p); STAY.splice(i, 1); continue; }
    if (!look) continue; const d = away(q); s.out = seesIt(q.x, q.z, 1.2, 230) ? 0 : s.out + 0.35; if ((s.out > 1.2 && d > (busy ? 24 : 45)) || d > 230 || (s.out > 0 && STAY.length > 9)) { if (s.v) { for (const c of s.chars) K().dropChar(c); K().dropCar(s.v); } else { K().dropPed(s.p); } STAY.splice(i, 1); }
  }
});

// ---------------- driving events ----------------
// how hard the player's car has hit v so far (sum of metres per second)
export function blows(v) { const I = v.lastImpact, c = myCar(); if (I && I.t !== v.blowT) { v.blowT = I.t; if (c && (I.w === c || (c.lastImpact && c.lastImpact.w === v && Math.abs(c.lastImpact.t - I.t) < 200)) && I.f > 5) { v.blow = (v.blow || 0) + I.f; v.blowN = (v.blowN || 0) + 1; v.blowAt = I.t; } } return v.blow || 0; }
export const byMe = (v) => (v.blow || 0) > 6 || v.lastShooter === G().player, flats = (v) => { let n = 0; for (let b = v.flats || 0; b; b >>= 1) n += b & 1; return n; };
// a way through the town that leads past him: begins min to max metres away where he does not see it, comes by, and goes on for a while
export function passBy({ min = 110, max = 240, len = 45, second = 8 } = {}) {
  const g = G(), T = g.traffic, p = me(), h = heading(), at = { x: p.x + h.x * h.s * 5, z: p.z + h.z * h.s * 5 }, mid = T.nearestNode(at), C = []; if (!mid) return null;
  for (const n of T.nodes) { const d = hyp(n.x - p.x, n.z - p.z); if (d > min && d < max && n !== mid) C.push({ n, s: rnd() + (seesIt(n.x, n.z) ? 0 : 1) }); } C.sort((a, b) => b.s - a.s);
  for (const { n } of C.slice(0, 16)) {
    const a = T.route(n, mid), far = T.nearestNode({ x: p.x + (p.x - n.x) * 2.2, z: p.z + (p.z - n.z) * 2.2 }); if (!a || a.length < 2 || !far || far === mid) continue; const b = T.route(mid, far); if (!b || b.length < 2 || a.includes(b[1])) continue; const R = a.concat(b.slice(1));
    const l = n.outs.filter((q) => q.to === R[1] && q.len > len).sort((x, y) => x.k - y.k)[0]; if (!l) continue; const A = [l.ax + l.ux * 32, l.az + l.uz * 32], B = [l.ax + l.ux * second, l.az + l.uz * second]; if (hyp(A[0] - p.x, A[1] - p.z) < min * 0.7 || seesIt(A[0], A[1]) || !K().carFree(A[0], A[1], 9) || !K().carFree(B[0], B[1], 8)) continue;
    return { l, yaw: l.yaw, A, B, pts: K().lanePts(R, true) };
  }
  return null;
}
// a car that is out of the game: smoke, no siren, the engine is dead
export function dead(v) { v.siren = false; v.stays = true; K().park(v); }
