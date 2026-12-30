// The drivers of the police cars at work: who sits in which car, their mistakes, what a crash does to a police car, and the moment when one is out of the chase.
// A police car has a `hull` of its own (100): hard blows use it up, whoever caused them. At zero it stands there smoking and is out. Before, a wrecked police
// car backed off and came again for ever, and nothing the player did to them counted.
import * as THREE from 'three';
import { HWX } from '../../core/hooks.js';
import { hwCS } from '../../core/camshake.js';
import { CREW, choose, pick } from './crew.js';

const _a = new THREE.Vector3(), rnd = Math.random, HULL = { swat: 230, police: 100 };

export class Drivers {
  constructor(police, chase) { this.P = police; this.g = police.g; this.C = chase; this.last = ''; this.pension = 11; this.slow = null; this.slowCd = 0; this.sayT = 0; this.stat = { wrecks: 0, mine: 0, slips: 0, crashes: 0 }; }

  // a unit gets its driver
  seat(u, who) {
    if (u.army || (u.who && !who) || /jeep|mtruck|tank/.test(u.v.type)) return; const q = who ? [who, CREW[who]] : choose(this.P, Math.max(1, this.P.wanted), u.v.type === 'swat', this.last);
    u.hull = u.hull0 = HULL[u.v.type] || 90; if (!q) return; u.id = q[0]; u.who = q[1]; this.last = q[0]; u.errT = 5 + rnd() * 6;
  }
  text(u, kind) {
    const c = u.who, L = c && c[kind]; if (!L) return ''; let t = pick(L); if (L.length > 1 && t === this.lastText) t = pick(L); this.lastText = t;
    const v = this.g.player.vehicle; if (t.includes('{n}')) { if (!this.counted) { this.counted = this.pension; this.pension = this.pension <= 1 ? 11 : this.pension - 1; } t = t.replace('{n}', this.counted).replace('1 days', this.counted === 1 ? '1 day' : '1 days'); }
    return t.replace('{c}', v ? v.T.name : 'one');
  }
  // over the radio, and as words over the car when it is near enough to see
  say(u, kind, pri = 1) {
    if (!u.who || (pri < 2 && this.sayT > 0)) return false; const t = this.text(u, kind); if (!t) return false; this.sayT = pri > 1 ? 4 : 7; this.C.voice(u.who.n, t, 0, pri); return true;
  }

  // ---------------- crashes ----------------
  // called by chase.js for every hard blow: v = the car that felt it, dv = how much speed it lost at once (m/s), o = what it hit
  hit(v, dv, o) {
    const P = this.P, u = P.units.find((q) => q.v === v); if (!u || u.out || u.empty || u.army || v.driver || v.dead) return; const me = this.g.player.vehicle, mine = !!me && o === me;
    if (dv < 5) return; if (mine) u.byT = P.law.t; this.stat.crashes++; const near = !!me && v.group.position.distanceTo(P.body()) < 70;
    u.hull -= Math.max(0, dv - (mine ? 4.5 : u.lured ? 5 : 7)) * (mine ? 9.5 : u.lured ? 8 : 6) * (P.wanted > 4 ? 0.75 : 1); // (what he did to them, and what he made them do, counts more than their own kerbs)
    if (u.hull <= 0) return this.wreck(u, mine || P.law.t - (u.byT ?? -99) < 4 || !!u.lured);
    if (near && dv > 8 && rnd() < 0.7) this.say(u, 'crash');
  }
  wreck(u, mine) {
    const P = this.P, v = u.v, C = this.C; u.out = 1; u.order = null; u.outT = 0; this.stat.wrecks++; v.throttle = 0; v.handbrake = true; if (!v.dead) v.health = Math.min(v.health, 190); // (190: black smoke; below 100 it would burn)
    const d = v.group.position.distanceTo(P.body()), near = d < 90, seen = near && P.inView(v.group.position); if (P.chief) P.chief.wrecked(u, mine, near);
    if (near) { C.burst(v); if (!this.say(u, 'wreck', 2)) this.sayT = 0; }
    if (!near || !this.g.player.vehicle) return; if (mine) this.stat.mine++;
C.score(mine ? `TAKEDOWN · ${u.who ? u.who.n.toUpperCase() : 'POLICE'}` : `${u.who ? u.who.n.toUpperCase() : 'POLICE'} CRASHED OUT`, mine ? 70 : 35, mine ? 70 : 35); if (seen && d < 45) this.moment();
  }
  // a breath of slow motion: the picture stays where it is, the wheel stays in his hands. Not for those who switched camera effects off
  moment(sec = 0.55, to = 0.4) { if (hwCS() < 1 || this.slowCd > 0 || this.slow || this.g.slowmo !== 1 || this.g.deathT !== undefined) return; this.slow = { t: 0, sec, to, now: 1 }; this.slowCd = 14; }
  slowTick(real) {
    if (this.slowCd > 0) this.slowCd -= real; const S = this.slow; if (!S) return; const g = this.g; if (g.slowmo !== S.now || g.deathT !== undefined) { this.slow = null; return; } // somebody else has the clock now
    S.t += real; const k = S.t < 0.08 ? 1 - (S.t / 0.08) * (1 - S.to) : S.t < S.sec ? S.to : Math.min(1, S.to + ((S.t - S.sec) / 0.25) * (1 - S.to)); g.slowmo = S.now = k; if (k >= 1 && S.t > S.sec) { g.slowmo = 1; this.slow = null; }
  }

  // ---------------- every frame: mistakes ----------------
  tick(dt) {
    const P = this.P; if (this.sayT > 0) this.sayT -= dt; if (!P.wanted) { this.counted = 0; return; }
    for (const u of P.units) {
      if (u.out) { u.outT += dt; if (u.outT > 0.9 && u.v.siren) u.v.siren = false; continue; }
      if (!u.who || u.order || u.deployed || u.empty || u.v.dead || u.v.driver) continue; const c = u.who; if (u.slipT > 0) { u.slipT -= dt; continue; } if (!c.err || (u.errT -= dt) > 0) continue;
      u.errT = (6 + rnd() * 9) / (0.35 + c.err); const v = u.v, d = v.group.position.distanceTo(P.body()); if (v.speed < 13 || d > 80 || d < 9) continue;
      u.slipT = 0.45 + rnd() * 0.4; u.slipS = rnd() < 0.5 ? -1 : 1; this.stat.slips++; // a moment of not looking: the wheel goes the wrong way
    }
  }
  forget() { this.slow = null; }
}
