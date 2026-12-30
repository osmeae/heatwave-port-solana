import * as THREE from 'three';
import { HWX } from '../core/hooks.js';
import { GROUPS } from '../world/physics.js';
import { clamp, damp, angDamp, angWrap } from '../core/utils.js';
import { registerSave, requestSave } from '../core/save.js';
import { VEHICLE_NAMES } from '../entities/vehicles.js';

// How a crime becomes stars. Every crime is worth heat points, but it only counts when somebody notices it: an officer who sees
// or hears it (at once), or a bystander or driver who needs a few seconds to phone it in and can be stopped. Heat adds up,
// turns into stars at fixed marks and cools down while you behave.
export const STARS_AT = [0, 10, 30, 70, 130, 210];
const HEAT_MAX = 270;
export const starsFor = (heat) => { let n = 0; while (n < 5 && heat >= STARS_AT[n + 1]) n++; return n; };

// heat · see / hear: metres · look: seconds a bystander must watch before it registers · phone: seconds on the phone ·
// min: stars at once when an officer sees it · cop: only the police care · gap: seconds in which repeats belong to the same incident,
// adding `more` heat each up to `moreMax` · callers: bystanders who reach for a phone
export const CRIMES = {
  bump: { label: 'Careless driving', heat: 3, see: 45, cop: 1, traffic: 1, gap: 4, fine: 60 },
  speeding: { label: 'Speeding', heat: 4, see: 65, cop: 1, traffic: 1, gap: 5, fine: 80 },
  redlight: { label: 'Running a red light', heat: 4, see: 65, cop: 1, traffic: 1, gap: 3, fine: 80 },
  pavement: { label: 'Driving on the pavement', heat: 5, see: 65, cop: 1, traffic: 1, gap: 4, fine: 120 },
  reckless: { label: 'Dangerous driving', heat: 7, see: 60, cop: 1, traffic: 1, gap: 6, fine: 150 },
  brandish: { label: 'Carrying a weapon openly', heat: 7, see: 30, cop: 1, min: 1, gap: 10, fine: 100 },
  threat: { label: 'Threatening someone', heat: 7, see: 28, look: 0.9, phone: 6, min: 1, gap: 9, fine: 120 },
  assault: { label: 'Assault', heat: 8, see: 34, hear: 7, look: 0.5, phone: 6, min: 1, fine: 180 },
  cartheft: { label: 'Car theft', heat: 14, see: 36, look: 1.2, phone: 6, min: 1, fine: 300 },
  carjack: { label: 'Carjacking', heat: 20, see: 45, hear: 12, look: 0.4, phone: 6, min: 1, callers: 2, fine: 500 },
  copcar: { label: 'Stealing a police car', heat: 32, see: 60, look: 0.4, phone: 5, min: 2, fine: 900 },
  airtheft: { label: 'Aircraft theft', heat: 30, see: 70, hear: 30, look: 1, phone: 6, min: 2, fine: 1200 },
  hitped: { label: 'Hit and run', heat: 16, see: 55, hear: 16, look: 0.3, phone: 5.5, min: 1, callers: 2, fine: 400 },
  robbery: { label: 'Robbery', heat: 34, see: 30, look: 0, phone: 4, min: 2, alarm: 4, violent: 1, fine: 900 },
  gunfire: { label: 'Shots fired', heat: 12, see: 75, hear: 60, look: 0.2, phone: 5, min: 1, gap: 12, more: 1.2, moreMax: 12, callers: 2, violent: 1, fine: 300 },
  wound: { label: 'Shooting someone', heat: 22, see: 60, hear: 14, look: 0.2, phone: 5, min: 2, callers: 2, violent: 1, fine: 900 },
  killped: { label: 'Killing', heat: 36, see: 60, hear: 14, look: 0.2, phone: 5, min: 2, callers: 2, violent: 1, kill: 1, fine: 1500 },
  runover: { label: 'Fatal hit and run', heat: 32, see: 60, hear: 18, look: 0.2, phone: 5, min: 2, callers: 2, kill: 1, fine: 1300 },
  explosion: { label: 'Explosion', heat: 44, see: 140, hear: 150, look: 0.4, phone: 5, min: 2, gap: 2, callers: 3, violent: 1, fine: 1200 },
  ramcop: { label: 'Ramming a police car', heat: 12, see: 90, cop: 1, min: 1, gap: 5, more: 4, moreMax: 8, fine: 400 },
  aimcop: { label: 'Pointing a gun at an officer', heat: 14, see: 60, cop: 1, min: 1, gap: 9, violent: 1, fine: 400 },
  assaultcop: { label: 'Attacking an officer', heat: 32, see: 90, cop: 1, min: 2, violent: 1, fine: 900 },
  armytheft: { label: 'Stealing from the army', heat: 90, see: 200, cop: 1, min: 5, fine: 9000 },
  trespass: { label: 'Breaking into an army base', heat: 40, see: 200, cop: 1, min: 3, fine: 2500 },
  airspace: { label: 'Flying over an army base', heat: 40, see: 200, cop: 1, min: 3, fine: 2500 },
  armyattack: { label: 'Attacking the army', heat: 60, see: 200, cop: 1, min: 3, violent: 1, fine: 6000 },
  copshot: { label: 'Shooting at a police car', heat: 14, see: 120, hear: 60, look: 0.3, phone: 5, min: 2, gap: 8, more: 3, moreMax: 12, violent: 1, fine: 600 },
  copwreck: { label: 'Blowing up a police car', heat: 34, see: 140, hear: 150, look: 0.3, phone: 5, min: 2, violent: 1, fine: 2500 },
  downheli: { label: 'Shooting down a police helicopter', heat: 90, see: 200, cop: 1, min: 4, violent: 1, kill: 1, fine: 6000 },
  killcop: { label: 'Killing an officer', heat: 80, see: 120, hear: 30, cop: 1, min: 3, violent: 1, kill: 1, fine: 3000 },
};
const HOW = {
  officer: 'seen by an officer', heard: 'heard by an officer', witness: 'reported by a witness', driver: 'reported by a driver',
  victim: 'reported by the victim', found: 'found by the police', alarm: 'the shop alarm went off', radio: 'an officer stopped answering the radio', tower: 'reported by the airport tower',
};

const COLOURS = [[12, 'red'], [38, 'orange'], [66, 'yellow'], [165, 'green'], [195, 'teal'], [255, 'blue'], [320, 'purple'], [361, 'red']];
export function carText(v) {
  if (!v) return null;
  const c = v.model && v.model.paint && v.model.paint.color, name = VEHICLE_NAMES[v.type] || 'car';
  if (!c || v.isPolice || v.type === 'taxi') return { type: v.type, col: '', txt: name };
  const s = c.getHSL({}), col = s.l < 0.1 ? 'black' : s.s < 0.2 ? (s.l > 0.62 ? 'white' : 'silver') : COLOURS.find((e) => s.h * 360 < e[0])[1];
  return { type: v.type, col, txt: col + ' ' + name };
}
const LOOKS = [[/^Business_M/, 'man in a suit'], [/^Business_F/, 'woman in office clothes'], [/^Sports_M/, 'man in sports clothes'], [/^Sports_F/, 'woman in sports clothes'], [/^Delivery/, 'man in work clothes'], [/^Female_Party/, 'woman in a party dress'], [/^Female/, 'woman in street clothes']];
export const lookText = (name) => (LOOKS.find((e) => e[0].test(name)) || [0, 'man in street clothes'])[1];

const blank = () => ({ v: 1, n: {}, busted: 0, tickets: 0, escaped: 0, top: 0, fines: 0 });
const num = (x, max = 1e9) => (Number.isFinite(+x) ? clamp(Math.round(+x), 0, max) : 0);
const _a = new THREE.Vector3(), _b = new THREE.Vector3();
const flat = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

export class Law {
  constructor(police) {
    this.P = police; this.g = police.g; this.t = 0; this.heat = 0; this.lastT = -99; this.violentT = -99; this.kills = 0;
    this.open = []; this.later = []; this.witnesses = []; this.charges = []; this.victims = new WeakMap(); this.last = null;
    this.boost = 0; this.askT = 0; this.fast = 0; this.pave = 0; this.wild = 0; this.roadT = 0; this.node = null;
    this.record = blank();
    this.part = {
      save: () => this.record,
      load: (d) => { const r = blank(); if (d && typeof d === 'object') { for (const k in d.n || {}) if (CRIMES[k]) r.n[k] = num(d.n[k]); for (const k of ['busted', 'tickets', 'escaped', 'fines']) r[k] = num(d[k]); r.top = num(d.top, 5); } this.record = r; },
      reset: () => { this.record = blank(); },
    };
    registerSave('police', this.part);
  }

  // forget the present case (after an arrest, an escape, a night's sleep)
  close() { this.heat = 0; this.kills = 0; this.charges.length = 0; this.violentT = -99; this.open.length = 0; this.later.length = 0; this.victims = new WeakMap(); for (const w of [...this.witnesses]) this.stop(w, ''); }

  // what somebody looking at the player would tell the police
  suspect() {
    const p = this.g.player, v = p.state === 'car' || p.state === 'enter' ? p.vehicle : null, look = p.c && p.c.T ? p.c.T.name : '';
    return { look, car: carText(v), craft: p.state === 'craft' ? (p.craft.isBoat ? 'boat' : p.craft.isPlane ? 'plane' : 'helicopter') : null };
  }
  describe(s = this.P.search.who) { return !s ? 'nobody saw the suspect' : s.car ? s.car.txt : s.craft ? 'suspect in a ' + s.craft : lookText(s.look); }

  // ---------------- a crime happens ----------------
  commit(kind, pos, victim) {
    const p = this.g.player;
    if (kind === 'mission') return this.force(typeof victim === 'number' ? victim : 3);
    let v = victim && typeof victim === 'object' ? victim : null;
    if (kind === 'assault' && !v && p.state === 'craft') kind = 'airtheft'; // boarding the helicopter reports itself as an assault
    if (!v && (kind === 'assault' || kind === 'assaultcop' || kind === 'killcop')) { let bd = 1.8; for (const q of this.g.peds.list) { const d = flat(q.pos, pos); if (d < bd) { bd = d; v = q; } } }
    if (kind === 'assault' && v && v.role === 'cop') kind = 'assaultcop';
    if (kind === 'killped' && p.state === 'car') kind = 'runover';
    const def = CRIMES[kind]; if (!def) return;
    const air = !!(HWX.flying && HWX.flying(p)); // done from an aircraft: then everybody in the street looks up, and it can be seen from far away
    let add = def.heat;
    if (v) { // hurting, then killing the same person is one story: only what is new counts
      const o = this.victims.get(v);
      if (o) { if (o.kill || this.t - o.t < 0.5) { if (!def.kill || o.kill) return; } add = def.kill ? Math.max(10, add - o.sum) : o.kind === kind ? def.heat * 0.25 : Math.max(2, add - o.sum); o.sum += add; o.t = this.t; o.kind = kind; o.kill = !!def.kill; }
      else this.victims.set(v, { sum: add, t: this.t, kind, kill: !!def.kill });
    }
    if (def.kill && kind !== 'killcop' && ++this.kills > 3) add *= 0.67;
    add += this.boost; this.boost = 0;
    this.lastT = this.t;
    if (def.gap) {
      const r = this.open.find((q) => q.kind === kind && this.t - q.t0 < def.gap);
      if (r) { // the same incident goes on
        if (air) { r.air = 1; if (!r.done) r.pos.copy(pos); } // (it flies on: what counts is where it shoots now)
        const more = Math.min(def.more || 0, (def.moreMax || 0) - r.extra); r.t = this.t; r.n++;
        if (more > 0 && (!r.done || this.P.seen || this.anyone(pos, def.hear || 20))) { r.extra += more; if (r.done) this.warm(more); else r.heat += more; }
        if (!r.done) this.notice(r);
        if (kind === 'explosion') this.casualties(pos); // a second blast right after the first has its own victims
        return;
      }
    }
    const rec = { kind, def, heat: add, pos: pos.clone(), t: this.t, t0: this.t, n: 1, extra: 0, v, done: false, air };
    this.open.push(rec);
    this.notice(rec);
    if (kind === 'explosion') this.casualties(pos);
    if (kind === 'robbery' && v && !rec.done) this.victimCalls(rec);
    if (kind === 'assault' || kind === 'hitped') this.gawk(rec);
    return rec;
  }
  // people an explosion of yours killed count too
  casualties(pos) { for (const q of this.g.peds.list) if (!q.alive && q.deadT < 0.15 && flat(q.pos, pos) < 14 && !this.victims.has(q) && !q.hwSide) this.P.crime(q.role === 'cop' ? 'killcop' : 'killped', q.pos, q); }
  anyone(pos, r) { return this.g.peds.list.some((q) => q.alive && q.role !== 'cop' && flat(q.pos, pos) < r); }
  warm(h) { this.heat = Math.min(HEAT_MAX, this.heat + h); if (starsFor(this.heat) > this.P.wanted && this.P.wanted) this.P.raise(starsFor(this.heat)); }

  // a job makes you wanted, whatever anyone saw
  force(n, why = 'mission') {
    n = clamp(Math.round(n), 1, 5); const P = this.P;
    this.heat = Math.max(this.heat, STARS_AT[n]); this.charges.push({ kind: why, fine: CRIMES[why] ? CRIMES[why].fine : 150 * n });
    P.search.told(P.body(), this.suspect(), P.pace(_a)); P.raise(n); P.search.sight();
  }

  // ---------------- who notices? ----------------
  notice(rec) {
    const { def, kind } = rec, P = this.P, S = P.search, me = P.body();
    let heard = false;
    for (const e of S.eyes()) {
      const d = flat(e.pos, rec.pos);
      if (d < def.see * 1.3 && (S.canSee(e, true) || (rec.air && this.above(e.pos, e.up, me)))) return this.report(rec, 'officer');
      if (def.hear && d < def.hear * 1.5) heard = true;
    }
    if (kind === 'assaultcop' || kind === 'downheli') return this.report(rec, 'officer'); // the victim has a radio
    if (kind === 'killcop') { if (P.wanted || heard) return this.report(rec, 'heard'); this.later.push({ t: this.t + 6, rec, how: 'radio' }); return; }
    if (heard) return this.report(rec, 'heard');
    if (def.cop) return;
    if (def.alarm && !rec.v) { if (!this.later.some((l) => l.rec === rec)) this.later.push({ t: this.t + def.alarm, rec, how: 'alarm' }); return; }
    // nobody about who could call? A machine that shoots at the town is seen from the tower of the airport after a while (not out at sea)
    if (rec.air && !rec.tower && def.violent && rec.pos.distanceTo(me) > 8 && !(HWX.water && HWX.water.isWater && HWX.water.isWater(rec.pos.x, rec.pos.z))) { rec.tower = 1; this.later.push({ t: this.t + 9, rec, how: 'tower' }); }
    // someone already looking or on the phone tells this one as well
    let told = false;
    for (const w of this.witnesses) if (!w.recs.includes(rec) && (w.sees || (def.hear && flat(w.pos(), rec.pos) < def.hear))) { w.recs.push(rec); told = true; } else if (w.recs.includes(rec)) told = true;
    if (told || this.witnesses.length >= 3) return;
    const L = [];
    for (const q of this.g.peds.list) {
      if (!q.alive || q.state === 'down' || q.role === 'cop' || q === rec.v || q.hwCall || q.noCall > this.t || q.hwSide || !q.c.root.visible) continue;
      const d = flat(q.pos, rec.pos); if (d < Math.max(def.see, def.hear || 0)) L.push({ ped: q, d, eye: q.pos, up: 1.6 });
    }
    for (const c of this.g.traffic.cars) {
      if (c.crashed || !c.path || c.cop || c.hwCall || c.noCall > this.t) continue;
      const d = flat(c.v.group.position, rec.pos); if (d < def.see * 0.8 && d > 4) L.push({ car: c, d: d + 12, eye: c.v.group.position, up: 1.1 });
    }
    L.sort((a, b) => a.d - b.d);
    let want = (def.callers || 1) - this.witnesses.length, k = 0;
    for (const o of L) {
      if (want <= 0 || k++ > 11) break;
      const sees = rec.air ? this.above(o.eye, o.up, me) : o.d < def.see * S.light() && this.looks(o, me, def) && S.clear(o.eye, o.up, me, 1.1);
      if (!sees && !(def.hear && o.d < def.hear)) continue;
      this.witness(o, rec, sees); want--;
    }
  }
  // an aircraft up there that shoots: nothing in the way, and not too far to make it out
  above(eye, up, me) { return Math.hypot(eye.x - me.x, eye.y - me.y, eye.z - me.z) < 900 && this.P.search.clear(eye, up, me, 1.1); }
  // is that person facing the scene (or is it loud enough to turn round for)?
  looks(o, me, def) {
    if (o.d < Math.max(7, def.hear || 0)) return true;
    const yaw = o.ped ? o.ped.heading : o.car.v.yaw(), a = Math.abs(angWrap(Math.atan2(me.x - o.eye.x, me.z - o.eye.z) - yaw));
    return a < (o.ped ? 1.9 : 1.4);
  }

  // ---------------- bystanders with phones ----------------
  witness(o, rec, sees = true, how) {
    const { ped = null, car = null } = o, d = rec.def;
    const w = { ped, car, recs: [rec], how: how || (car ? 'driver' : 'witness'), phase: 'look', look: d.look || 0, left: d.phone || 6, dur: d.phone || 6, life: 0, away: 0, lost: 0, sees, seeT: 0.3, at: this.P.body().clone(), who: sees ? this.suspect() : null, vel: this.P.pace(new THREE.Vector3()), own: false, pos: () => (ped ? ped.pos : car.v.group.position) };
    (ped || car).hwCall = w;
    this.witnesses.push(w);
    // passers-by do what a caller does; staff and people in street events keep their own behaviour and only hold the phone
    if (ped && !ped.brain && ped.role === 'civ') { w.own = true; ped.hw = null; ped.brain = (dt) => this.act(w, dt); }
    return w;
  }
  act(w, dt) {
    const q = w.ped, sys = this.g.peds, me = this.P.body(); if (q.act) HWX.acts.stop(q); // (whatever he was looking at: now he makes the call)
    if (w.phase === 'away' || q.onRoad) { if (w.phase === 'away') { q.fleeT = 3; if (!q.onRoad && q.state !== 'flee') q.flee(me, 6); } else if (q.state !== 'cross' && q.state !== 'wait') q.state = 'cross'; sys.civBrain(q, dt); return; }
    q.speed = damp(q.speed, 0, 7, dt);
    q.heading = angDamp(q.heading, Math.atan2(w.at.x - q.pos.x, w.at.z - q.pos.z), 4, dt);
    sys.dodge(q, dt);
  }
  talk(w, on) {
    const c = w.ped && w.ped.c; if (!c) return;
    if (on) { c.playGesture(c.g === 'f' ? 'f_cell_phone_talk_01' : 'm_cell_phone_talk_02', true, 0.3); if (w.own) { w.ped.state = 'idle'; w.ped.idleT = 99; } } else c.stopGesture(0.3);
  }
  tickWitness(w, dt) {
    const P = this.P, q = w.ped, me = P.body();
    w.life += dt;
    if (q && (!q.alive || q.state === 'down')) return this.stop(w, 'stopped');
    if (q ? this.g.peds.list.indexOf(q) < 0 : w.car.v.stowed || !w.car.path || w.car.crashed) return this.stop(w, q ? '' : 'stopped');
    if (w.life > 45) return this.stop(w, '');
    const o = w.pos(), d = flat(o, me), air = w.recs.some((r) => r.air); // (they do not need to watch a helicopter for long to know what it did)
    if ((w.seeT -= dt) <= 0) {
      w.seeT = 0.35; w.sees = air ? this.above(o, q ? 1.6 : 1.1, me) : d < 80 && P.search.clear(o, q ? 1.6 : 1.1, me, 1.1);
      if (w.sees) { w.at.copy(me); w.who = this.suspect(); P.pace(w.vel); }
    }
    if (q && this.scares(q, d)) return this.stop(w, 'scared');
    if (w.phase === 'look') {
      if (w.sees || w.look <= 0 || air) w.look -= dt; else if ((w.lost += dt) > 1) return this.stop(w, ''); // you were gone before it sank in
      if (w.look <= 0) { w.phase = q && w.own && d < 13 && w.recs.some((r) => r.def.violent || r.def.kill) ? 'away' : 'call'; if (w.phase === 'call') this.talk(w, true); }
    } else if (w.phase === 'away') {
      w.away += dt;
      if (d > 17 || (!w.sees && d > 7) || w.away > 6) { w.phase = 'call'; this.talk(w, true); }
    } else {
      if (q && w.own && q.state === 'flee') { if (d < 12) { w.phase = 'away'; w.away = 2.5; this.talk(w, false); return; } this.talk(w, true); }
      w.left -= dt;
      if (w.left <= 0) { const L = w.recs.filter((r) => !r.done); this.stop(w, 'done'); if (L.length) for (const r of L) this.report(r, w.how, w); }
    }
  }
  // a weapon in the face, a gun pointed at them or a car coming at them makes people drop the phone
  scares(q, d) {
    const p = this.g.player;
    if (d > 32) return false;
    if (p.state === 'foot') {
      const W = HWX.weapon, armed = p.weapon !== 'fists';
      if ((armed && d < 4.5) || (d < 1.6 && Math.hypot(p.vel.x, p.vel.z) > 3)) return true;
      if (p.aiming && armed && W && W.kind === 'gun') { const c = this.g.engine.camera; c.getWorldDirection(_a); _b.set(q.pos.x - c.position.x, q.pos.y + 1.2 - c.position.y, q.pos.z - c.position.z); const l = _b.length() || 1; return _a.dot(_b) / l > 0.993; }
    } else if (p.state === 'car' && p.vehicle && d < 10) { const v = p.vehicle.velocity(); const s = Math.hypot(v.x, v.z), x = q.pos.x - p.renderPos.x, z = q.pos.z - p.renderPos.z; return s > 6 && x * v.x + z * v.z > 0 && Math.abs(x * v.z - z * v.x) / s < 2.6; }
    return false;
  }
  stop(w, why) {
    const i = this.witnesses.indexOf(w); if (i < 0) return;
    this.witnesses.splice(i, 1); (w.ped || w.car).hwCall = null;
    if (this.P.ui) this.P.ui.dropIcon(w, why);
    if (why === 'scared' || why === 'stopped') (w.ped || w.car).noCall = this.t + 90;
    const q = w.ped;
    if (q) {
      if (q.alive && q.state !== 'down') this.talk(w, false);
      if (w.own) { q.brain = null; if (q.alive && q.state !== 'down') { if (!q.onRoad) q.state = 'walk'; if (!q.ring && !q.line) this.g.peds.assignNearestRing(q); if (why === 'scared' || flat(q.pos, this.P.body()) < 14) q.flee(this.P.body(), 9); } }
    }
  }
  // the driver you threw out calls the police as soon as he feels safe
  victimCalls(rec) { this.later.push({ t: this.t + 0.8, rec, find: 1 }); }

  // small trouble: people stop and stare instead of running
  gawk(rec) {
    let n = 0;
    for (const q of this.g.peds.list) {
      if (n >= 4) break;
      if (q.role !== 'civ' || !q.alive || q.brain || q.onRoad || q.state !== 'walk' || q.hw) continue;
      const d = flat(q.pos, rec.pos); if (d < 9 || d > 30) continue;
      this.g.peds.makeIdle(q, 3 + Math.random() * 4); q.lookP = rec.pos; q.lookU = q.t + q.idleT; n++;
    }
  }

  // ---------------- the police hear about it ----------------
  report(rec, how, w) {
    if (rec.done) return;
    rec.done = true; rec.how = how;
    const P = this.P, d = rec.def, S = P.search, was = P.wanted;
    this.heat = Math.min(HEAT_MAX, this.heat + rec.heat);
    let n = starsFor(this.heat);
    if (how === 'officer' && (d.min || 0) > n) { n = d.min; this.heat = Math.max(this.heat, STARS_AT[n]); }
    if (d.violent || d.kill) this.violentT = this.t;
    this.charges.push({ kind: rec.kind, fine: d.fine }); if (this.charges.length > 60) this.charges.shift();
    this.record.n[rec.kind] = (this.record.n[rec.kind] || 0) + 1; this.last = rec;
    if (P.ui) P.ui.feed(d.label, HOW[how] || '');
    if (n > 0 || was) {
      if (how === 'officer') S.sight(); // they are looking at you right now
      else if (w) S.told(w.at, w.who, w.vel);
      else if (!P.seen && how !== 'found') S.told(rec.pos, how === 'alarm' ? this.suspect() : null, null);
    }
    P.raise(n);
    requestSave('police record');
  }

  // ---------------- every frame ----------------
  tick(dt) {
    const P = this.P;
    this.t += dt;
    for (const w of [...this.witnesses]) this.tickWitness(w, dt);
    for (const l of [...this.later]) {
      if (this.t < l.t) continue;
      this.later.splice(this.later.indexOf(l), 1);
      if (!l.find) this.report(l.rec, l.how);
      else if (!l.rec.done && this.witnesses.length < 3) { const o = l.rec.v, q = o && o.isPed ? (o.alive && o.state !== 'down' && !o.hwCall && !o.brain ? o : null) : this.g.peds.nearest(l.rec.pos, 9, (e) => e.role === 'civ' && e.t < 3 && e.state === 'flee' && !e.hwCall && !e.brain); if (q) { const w = this.witness({ ped: q }, l.rec, true, 'victim'); w.phase = 'away'; w.look = 0; } }
    }
    // shots and killings: if the first caller was stopped somebody else takes over, and bodies are found when the police get there
    if ((this.askT -= dt) <= 0) {
      this.askT = 1.2;
      for (const r of [...this.open]) {
        if (r.done || !(r.def.violent || r.def.kill)) continue;
        if (this.t - r.t < 13 && !this.witnesses.some((w) => w.recs.includes(r)) && !this.later.some((l) => l.rec === r)) this.notice(r);
        else if (r.def.kill && P.wanted && P.search.eyes().some((e) => e.kind !== 'heli' && flat(e.pos, r.pos) < 32 && P.search.clear(e.pos, e.up, r.pos, 0.7))) this.report(r, 'found');
      }
    }
    for (let i = this.open.length - 1; i >= 0; i--) { const r = this.open[i]; if (this.t - r.t > (r.def.kill && !r.done ? 200 : 30)) this.open.splice(i, 1); }
    if (!P.wanted && this.heat > 0 && this.t - this.lastT > 3 && !this.witnesses.length) { this.heat = Math.max(0, this.heat - dt * 0.45); if (!this.heat) this.close(); }
    if ((this.roadT -= dt) <= 0) { this.traffic(0.2); this.roadT = 0.2; }
  }

  // driving offences: only in front of a patrol, and only while nobody is after you yet
  traffic(h) {
    const P = this.P, p = this.g.player, v = p.state === 'car' ? p.vehicle : null;
    if (!v || P.wanted || (this.g.missions && this.g.missions.active)) { this.fast = this.pave = this.wild = 0; this.node = null; return; }
    const o = v.group.position, l = v.velocity(), sp = Math.hypot(l.x, l.z), T = this.g.traffic;
    let node = null; for (const n of T.nodes) if (Math.abs(o.x - n.x) < n.hx && Math.abs(o.z - n.z) < n.hz) { node = n; break; }
    const entered = node && node !== this.node; this.node = node;
    let near = 999; for (const e of P.search.eyes()) near = Math.min(near, flat(e.pos, o));
    if (near > 85) { this.fast = this.pave = this.wild = 0; return; }
    const road = this.roadAt(o.x, o.z), limit = road ? (road.type === 'avenue' ? 15.5 : road.type === 'drive' ? 9.5 : 11.5) : 99;
    this.fast = road && sp > limit * 1.55 + 2 ? this.fast + h : 0;
    this.pave = !road && !node && sp > 3 && this.onPavement(o.x, o.z) ? this.pave + h : 0;
    // sliding about, racing past them within arm's reach, or driving against the traffic
    const f = v.forward(), slide = Math.abs(l.x * f.z - l.z * f.x), z = road && road.axis === 'z', off = road ? (z ? o.x - road.pos : road.pos - o.z) : 0, against = road && !node && sp > 11 && off * Math.sign(z ? l.z : l.x) > 1.3 && Math.abs(z ? l.z : l.x) > sp * 0.8;
    const wild = (slide > 4 && sp > 8) || (near < 28 && road && sp > limit * 1.45 + 2) ? 1 : against ? 0.35 : 0; this.wild = wild ? this.wild + h * wild : Math.max(0, this.wild - h * 0.5);
    if (this.wild > 0.45) P.crime('reckless', o);
    if (entered && sp > 5 && T.signal(node, Math.abs(l.z) > Math.abs(l.x) ? 'z' : 'x') === 0) P.crime('redlight', o);
    if (this.fast > 0.7) { this.boost = clamp((sp - limit * 1.6) * 0.45, 0, 8); P.crime('speeding', o); this.boost = 0; } // the faster, the worse
    if (this.pave > 0.7) P.crime('pavement', o);
  }
  roadAt(x, z, pad = 0) { for (const r of this.g.city.roads) { const d = r.axis === 'z' ? Math.abs(x - r.pos) : Math.abs(z - r.pos), a = r.axis === 'z' ? z : x; if (d < r.half + pad && a > r.a0 - 3 && a < r.a1 + 3) return r; } return null; }
  onPavement(x, z) { for (const r of this.g.city.roads) { const d = r.axis === 'z' ? Math.abs(x - r.pos) : Math.abs(z - r.pos), a = r.axis === 'z' ? z : x; if (d > r.half + 0.4 && d < r.outer && a > r.a0 && a < r.a1) return true; } return false; }

  // ---------------- arrest: what it costs ----------------
  get onlyTraffic() { return this.charges.length > 0 && this.charges.every((c) => CRIMES[c.kind] && CRIMES[c.kind].traffic); }
  fine(money, gaveUp) { let s = 50; for (const c of this.charges) s += c.fine; if (gaveUp) s *= 0.7; return Math.min(Math.floor(money), Math.round(Math.min(s, 8000) / 10) * 10); }
  chargeText(max = 3) {
    const m = new Map(); for (const c of this.charges) { const l = c.kind === 'mission' ? 'A job gone wrong' : CRIMES[c.kind].label; m.set(l, (m.get(l) || 0) + 1); }
    const L = [...m].sort((a, b) => b[1] - a[1]).map(([l, n]) => l + (n > 1 ? ' ×' + n : '')); return L.length > max ? L.slice(0, max).join(', ') + ' and more' : L.join(', ');
  }
}
