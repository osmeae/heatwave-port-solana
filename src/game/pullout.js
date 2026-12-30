// The arrest of somebody who sits in a car that stands. An officer walks up to the door, takes the handle, opens it, reaches in, pulls the player out, turns him to the
// car and puts the cuffs on. Only then he is arrested (game.bust). Until he is pulled off the seat (COMMIT) he gets away by driving off.
//   1 or 2 stars   as soon as the car stands     3 stars and more   after it has stood for three seconds; the others keep him covered and hold their fire meanwhile
//   soldiers       cover, but never come to the door: at five stars that is left to the police
//   no room at the driver's door (a wall, another car): the passenger's door. No room at either: an officer beside the car counts to two and a half, like before
// Only bad driving: that stays a ticket through the window (police.js arrest).
import * as THREE from 'three';
import { GROUPS } from '../world/physics.js';
import { HWX } from '../core/hooks.js';
import { angWrap, clamp, damp, smooth } from '../core/utils.js';
import { rotWorld, solveTwoBone } from '../entities/characters.js';
import { Glide } from '../entities/entering.js';

export const OPEN = 0.45, GRAB = 0.95, COMMIT = 1.9, OUT = 2.45, CUFF = 3.15, DONE = 3.5; // seconds after the hand is on the door
const V = () => new THREE.Vector3(), _a = V(), _b = V(), _c = V(), _d = V(), _e = V(), _f = V(), _r = V(), UP = new THREE.Vector3(0, 1, 0);
const RIGHT = ['rup', 'rfore', 'rhand', 1], LEFT = ['lup', 'lfore', 'lhand', -1];
const lerp = (a, b, k) => a + (b - a) * k;

export class Pullout {
  constructor(police) { this.P = police; this.g = police.g; this.cop = null; this.v = null; this.stage = ''; this.t = 0; this.still = 0; this.rest = 0; this.side = 1; this.no = { 1: 0, '-1': 0 }; this.old = false; this.stat = { tries: 0, busts: 0, away: 0, lost: 0 }; this.hands = () => this.reachOut(); this.was = null; }

  get busy() { return this.stage !== ''; }
  get hold() { return this.stage !== ''; } // the others do not shoot: one of them stands at the car
  get out() { return this.stage === 'out' || this.stage === 'held'; }
  get share() { return this.stage === 'door' ? clamp(this.t / OUT, 0, 1) * 0.98 : this.stage === 'out' ? 0.99 : 0; } // for the bar under the stars

  // may somebody be pulled out of this car at all?
  fits(p) { const v = p.vehicle; return p.state === 'car' && !!v && !v.turret && !v.dead && !v.stowed && v.T.L < 9.5 && this.P.wanted > 0 && !this.P.law.onlyTraffic && this.g.deathT === undefined && v.worldDir(0, 1, 0).y > 0.7; }
  // room for two people beside this door, and ground to stand on (behind the parapet of a bridge there is only air)
  room(v, e) {
    const G = v.group, z = v.model.seatZ ?? 0, w = v.T.W / 2, ph = this.g.physics, y0 = G.position.y; G.updateWorldMatrix(true, false);
    for (const q of [z + 0.1, z - 0.85]) {
      G.localToWorld(_a.set(0, 0, q)); G.localToWorld(_b.set(e * (w + 1.45), 0, q)); const dx = _b.x - _a.x, dz = _b.z - _a.z, l = Math.hypot(dx, dz) || 1;
      for (const y of [0.4, 0.95]) if (ph.ray(_a.x, y0 + y, _a.z, dx / l, 0, dz / l, l, GROUPS.STATIC | GROUPS.CAR, undefined, v.body)) return false;
      const x = lerp(_a.x, _b.x, 0.8), zz = lerp(_a.z, _b.z, 0.8), h = ph.ray(x, y0 + 0.9, zz, 0, -1, 0, 2.2, GROUPS.STATIC); if (!h || h.ny < 0.7) return false;
    }
    return true;
  }
  sideFor(v) { const t = this.P.law.t; for (const e of [1, -1]) if (!(this.no[e] > t) && this.room(v, e)) return e; return 0; }
  // the officer who is there first
  nearest(v, e) {
    let b = null, bd = 26; const D = v.doorWorld(e || 1);
    for (const c of this.P.cops) { if (!c.alive || c.state === 'down' || c.duty || c.soldier || c.gone || c.noWay || c.hopT > 0 || Math.abs(c.pos.y - v.group.position.y) > 2.2) continue; const d = Math.hypot(c.pos.x - D.x, c.pos.z - D.z); if (d < bd) { bd = d; b = c; } }
    return b;
  }

  tick(dt) {
    const P = this.P, p = this.g.player; if (this.rest > 0) this.rest -= dt;
    if (this.out) return this.after(dt);
    const v = p.vehicle, sp = P.speed(); if (!this.fits(p) || (v !== this.v && this.v && this.busy)) { if (this.busy) this.end('lost'); this.still = 0; this.v = null; return; }
    if (this.v !== v) { this.v = v; this.still = 0; this.no[1] = this.no[-1] = 0; }
    const gas = Math.abs(v.throttle) > 0.3 && P.gasT < 6; this.still = sp < 0.8 && P.actT > 3.5 && !gas ? this.still + dt : sp > 1.6 || gas ? 0 : this.still;
    if (this.busy) return this.go(dt, p, v, sp);
    if (this.rest > 0 || this.still < (P.surrendering ? 0.3 : P.wanted < 3 ? 0.5 : 3)) return;
    if (!P.seen && P.search.hidden) return; // nobody knows that he sits in this one (chase/hiding.js)
    if ((this.lookT = (this.lookT || 0) - dt) > 0) return; this.lookT = 0.25;
    const side = this.sideFor(v), cop = this.nearest(v, side); if (!cop) return;
    this.side = side; this.both = this.room(v, -side || 1); this.cop = cop; this.old = !side; this.stage = 'walk'; this.t = this.walkT = 0; this.said = false; this.at = { x: v.group.position.x, z: v.group.position.z }; this.stat.tries++; cop.mode = 'door'; cop.path = null; cop.pathT = 0; cop.goalT = 0; cop.token = false;
  }

  // on the way to the door and at it, as long as he can still drive off
  go(dt, p, v, sp) {
    const c = this.cop, P = this.P; if (!c.alive || c.state === 'down' || c.gone || !P.cops.includes(c)) return this.end('lost');
    const moved = Math.hypot(v.group.position.x - this.at.x, v.group.position.z - this.at.z), hands = this.stage === 'door';
    if (hands ? sp > 1.7 || moved > 0.9 : sp > 2.5 || moved > 4) return this.end('away', sp);
    if (!hands) {
      if ((this.walkT += dt) > 10 || (c.noWay && this.walkT > 2)) { this.no[this.side || 1] = P.law.t + 12; return this.end('lost'); }
      if (this.old) { const d = v.gapTo(c.pos.x, c.pos.z); if (d < 1.5) P.cuffN++; return; }
      const D = this.spot(v, _a, 'handle'), d = Math.hypot(D.x - c.pos.x, D.z - c.pos.z); if (d < 2.4) this.warn();
      if (d > 0.45) return; if (!this.room(v, this.side)) { this.no[this.side] = P.law.t + 6; return this.end('lost'); }
      this.stage = 'door'; this.t = 0; this.at.x = v.group.position.x; this.at.z = v.group.position.z; this.x0 = v.group.worldToLocal(c.pos.clone()); this.h0 = angWrap(c.heading - v.yaw()); this.take(c); this.warn(); if (P.officers) P.officers.say(c, P.surrendering ? 'give' : 'car', 3); return;
    }
    const t0 = this.t; this.t += dt; if (t0 < OPEN && this.t >= OPEN) this.real = v.door(this.side) || (this.g.audio.play('door', { pos: c.pos }), false);
    if (this.t >= COMMIT) this.pull(p, v);
  }
  warn() { if (this.said || this.P.surrendering) return; this.said = true; this.g.hud.notify('An officer is at your door. Drive!'); }

  // places beside the car, in the car's own space: at the handle, reaching in, stepping back with him, behind him
  spot(v, o, what) {
    const w = v.T.W / 2, z = v.model.seatZ ?? 0; let x = w + 0.6, a = z;
    switch (what) {
      case 'handle': a = Math.min(this.handleZ(v) - 0.28, z - 0.3); break; // the officer: at the handle, behind the edge of the door
      case 'reach': x = w + 0.62; a = z - 0.42; break;                       // reaching in
      case 'back': x = w + 1.32; a = z - 0.45; break;                        // a step back with him
      case 'behind': x = w + 0.93; a = z - 0.98; break;                      // behind him
      case 'man': x = w + 0.62; a = z + 0.08; break;                         // the player: beside the open door
      default: x = w + 0.36; a = z - 0.92;                                   // against the car
    }
    return v.group.localToWorld(o.set(this.side * x, 0, a));
  }
  // where the second officer stands meanwhile: at the other door, or behind the car when a wall is there. Not in the way of the first one
  cover(v, o) { const s = -this.side || 1, w = v.T.W / 2; return v.group.localToWorld(this.both ? o.set(s * (w + 0.8), 0, (v.model.seatZ ?? 0) - 0.4) : o.set(-s * 0.7, 0, -v.T.L / 2 - 1.8)); }
  handleZ(v) { const D = v.doors && v.doors.cut; return D ? D.handle[2] : (v.model.seatZ ?? 0) - 0.42; }

  // the officer belongs to us now: his hands are placed after his body has been posed
  take(c) { if (c.c.after !== this.hands) { this.was = c.c.after; c.c.after = this.hands; } c.c.aim = null; c.speed = 0; c.path = null; }
  letGo(c) { if (c && c.c && c.c.after === this.hands) c.c.after = this.was || null; this.was = null; if (c && c.mode === 'door') { c.mode = 'stand'; c.thinkT = 0; } }

  // called instead of his own thinking (officers.js, mode 'door')
  brain(cop, dt) {
    const v = this.v, O = this.P.officers; if (!v || cop !== this.cop) { cop.thinkT = 0; cop.speed = damp(cop.speed, 0, 6, dt); return; }
    cop.c.aimW = damp(cop.c.aimW, 0, 10, dt); if (cop.c.aimW < 0.05) cop.c.aim = null;
    if (this.stage === 'walk') {
      const me = this.P.body(); let D; if (this.old) { D = _a; const f = v.forward(), s = (cop.pos.x - me.x) * f.x + (cop.pos.z - me.z) * f.z > 0 ? 1 : -1; D.set(me.x + f.x * s * (v.T.L / 2 + 0.7), 0, me.z + f.z * s * (v.T.L / 2 + 0.7)); } else D = this.spot(v, _a, 'handle');
      const d = Math.hypot(D.x - cop.pos.x, D.z - cop.pos.z); O.moveTo(cop, D.x, D.z, d > 5 ? 5.4 : d > 1.6 ? 3.4 : 1.7, dt, me.y); if (cop.speed < 1) cop.heading += clamp(angWrap(Math.atan2(me.x - cop.pos.x, me.z - cop.pos.z) - cop.heading), -7 * dt, 7 * dt); return;
    }
    // at the car he stands where we put him
    const t = this.t, y = v.yaw(), s = this.side, G = v.group, x0 = cop.pos.x, z0 = cop.pos.z; let look;
    if (this.stage === 'door') { const h = this.spot(v, _a, 'handle'), r = this.spot(v, _b, 'reach'), k = smooth(0, 0.3, t), m = smooth(OPEN + 0.2, GRAB + 0.15, t); G.localToWorld(_c.copy(this.x0)); _c.lerp(h, k).lerp(r, m); look = -s * (1.5 - 0.5 * m); }
    else { const r = this.spot(v, _b, 'reach'), b = this.spot(v, _d, 'back'), e = this.spot(v, _e, 'behind'); _c.copy(r).lerp(b, smooth(COMMIT, OUT - 0.1, t)).lerp(e, smooth(OUT, CUFF, t)); look = lerp(-s * 1.0, -s * Math.PI / 2, smooth(OUT, CUFF, t)); }
    cop.pos.x = _c.x; cop.pos.z = _c.z; cop.speed = Math.min(2.2, Math.hypot(cop.pos.x - x0, cop.pos.z - z0) / Math.max(dt, 1e-3)); const hd = y + look; cop.heading += clamp(angWrap(hd - cop.heading), -8 * dt, 8 * dt);
  }

  // the officer's hands: on the handle, then on the arm and shoulder of the man, then at his wrists
  reachOut() {
    const cop = this.cop, v = this.v, p = this.g.player, b = cop && cop.c.bones; if (!cop || !v || !b || this.stage === 'walk' || this.stage === '' || cop.c.ragdoll) return; const t = this.t, s = this.side, C = cop.c, m = p.c.bones; C.root.updateMatrixWorld(true);
    C.root.getWorldDirection(_f); _r.crossVectors(_f, UP); // forwards and to the right
    const near = s > 0 ? RIGHT : LEFT, other = s > 0 ? LEFT : RIGHT;
    const put = (A, at, w, low = 0.55) => { if (w < 0.01) return; b[A[2]].getWorldPosition(_b); _b.lerp(at, w); b[A[0]].getWorldPosition(_c); _c.addScaledVector(UP, -low).addScaledVector(_r, A[3] * 0.25); solveTwoBone(b[A[0]], b[A[1]], b[A[2]], _b, _c, 1); };
    if (t < GRAB + 0.1) { // facing the car the hand towards its front has the handle
      const w = smooth(0, 0.28, t) * (1 - smooth(GRAB - 0.05, GRAB + 0.1, t)); if (!(this.real && v.doors && v.doors.cut)) v.group.localToWorld(_a.set(s * (v.T.W / 2 + 0.05), Math.min(0.92, v.T.H * 0.62), this.handleZ(v))); else v.doors.grip(s, _a); put(other, _a, w);
    }
    if (t > GRAB - 0.1 && t < CUFF && m.lup) { // the arm and the shoulder on this side of him
      const w = smooth(GRAB - 0.1, GRAB + 0.4, t) * (1 - smooth(OUT + 0.1, CUFF - 0.1, t)), U = s > 0 ? m.lup : m.rup, F = s > 0 ? m.lfore : m.rfore, k = smooth(GRAB, COMMIT, t); const bow = -w * (1 - smooth(COMMIT, OUT, t)); rotWorld(b.spine1, _r, 0.34 * bow); rotWorld(b.spine, _r, 0.2 * bow);
      U.getWorldPosition(_d); F.getWorldPosition(_e); put(near, _a.copy(_d).lerp(_e, 0.35).addScaledVector(UP, 0.03), w); put(other, _a.copy(_d).lerp(_e, 0.95), w * k);
    }
    if (t > OUT && m.lhand) { const w = smooth(OUT + 0.15, CUFF, t); rotWorld(b.spine1, _r, -0.16 * w); m.lhand.getWorldPosition(_d); m.rhand.getWorldPosition(_e); _d.add(_e).multiplyScalar(0.5); put(near, _a.copy(_d).addScaledVector(_r, near[3] * 0.07), w); put(other, _a.copy(_d).addScaledVector(_r, other[3] * 0.07), w); }
  }

  // off the seat: from here on he is arrested
  pull(p, v) {
    const g = this.g, c = p.c, G = new Glide(c, v.group), s = this.side; this.P.gaveUp = this.P.surrendering; this.P.surrendering = false; v.driver = null; v.throttle = v.steer = 0; v.horn = false; v.handbrake = true; v.brake = 0; g.engine.scene.add(c.root); c.stopGesture(0); c.acts.length = 0; c.look = null; c.drive = null; p.vehicle = null; p.entry = null; p.collider.setEnabled(true);
    this.y0 = v.group.position.y; this.stage = 'out'; const at = this.spot(v, V(), 'man'); at.y = this.floor(at); p.teleport(at, v.yaw() + s * 0.9); p.state = 'busted'; p.aiming = false; p.grounded = true; c.feet.reset(); g.onExitVehicle(v);
    p.leaving = G; p.leaveT = 0; p.leaveW = 0.001; p.leaveD = OUT - COMMIT; p.leaveS = s; p.leaveUp = false; if (this.real && v.doors) v.doors.hold[s] = 25;
  }
  floor(at) { const h = this.g.physics.ray(at.x, this.y0 + 0.9, at.z, 0, -1, 0, 2.5, GROUPS.STATIC); return h ? this.y0 + 0.9 - h.toi : this.y0; }

  // standing beside the car: turned round, against it, hands behind the back
  after(dt) {
    const p = this.g.player, v = this.v, c = this.cop; if (p.state !== 'busted' || !v || v.stowed) return this.end('lost');
    this.t += dt; const t = this.t, s = this.side, k = smooth(OUT - 0.1, CUFF, t), at = this.spot(v, _a, 'man').lerp(this.spot(v, _b, 'car'), k); at.y = this.floor(at); const h = v.yaw() + lerp(s * 0.9, -s * Math.PI / 2, k);
    p.renderPos.copy(at); p.curP.copy(at); p.prevP.copy(at); p.body.setTranslation(at, true); p.body.setNextKinematicTranslation(at); p.heading = p.c.heading = h; p.c.root.position.copy(at); p.c.root.rotation.y = h; p.c.air = p.c.airborne = 0; p.c.vel = null; p.c.want = undefined; p.c.speed = 0;
    if (!c || !c.alive || c.state === 'down') { if (this.g.deathT === undefined) return this.end('lost'); this.letGo(c); this.cop = null; }
    if (this.stage === 'out' && t >= DONE) { this.stage = 'held'; this.stat.busts++; if (this.P.law.onlyTraffic) { this.end('lost'); this.P.ticket(); } else this.g.bust(); }
  }
  // his body, after everything else has posed it (HWX.pPost)
  pose(p) {
    const c = p.c, b = c.bones, v = this.v; if (!v || !this.busy || c.ragdoll || !b.spine1) return; const s = this.side, t = this.t;
    if (this.stage === 'door') { const w = smooth(GRAB + 0.25, COMMIT, t); if (w > 0) { const e = v.group.matrixWorld.elements; _a.set(e[8], e[9], e[10]).normalize(); rotWorld(b.spine1, _a, -s * 0.3 * w); rotWorld(b.spine2, _a, -s * 0.16 * w); } return; } // dragged towards the door
    if (!this.out) return; const w = smooth(OUT - 0.05, CUFF, t); if (w < 0.01) return; c.root.updateMatrixWorld(true); c.root.getWorldDirection(_f); _r.crossVectors(_f, UP);
    const low = clamp((1.75 - v.T.H) * 0.5, 0, 0.25); rotWorld(b.spine, _r, -(0.2 + low) * w); rotWorld(b.spine1, _r, -(0.24 + low) * w); rotWorld(b.neck, _r, 0.2 * w); rotWorld(b.neck, UP, -s * 0.5 * w); // the chest goes down to the car, the head turns aside
    b.pelvis.getWorldPosition(_d); _d.addScaledVector(UP, 0.1).addScaledVector(_f, -0.2);
    for (const [q, U, F, H] of [[1, b.rup, b.rfore, b.rhand], [-1, b.lup, b.lfore, b.lhand]]) { if (!U) continue; H.getWorldPosition(_b); _a.copy(_d).addScaledVector(_r, q * 0.045); _b.lerp(_a, w); U.getWorldPosition(_c); _c.addScaledVector(_f, -0.45).addScaledVector(_r, q * 0.45).addScaledVector(UP, -0.25); solveTwoBone(U, F, H, _b, _c, 1); }
  }

  // it is over. why: 'away' = he drove off, 'lost' = the officer is gone, the stars are gone, he got out by himself
  end(why, sp = 0) {
    const c = this.cop, v = this.v, p = this.g.player, was = this.stage, t = this.t; this.stage = ''; this.cop = null; this.still = 0; this.t = 0; this.old = false; this.letGo(c); this.rest = why === 'away' ? 1.2 : 0.6; if (this.stat[why] !== undefined && was !== 'held') this.stat[why]++;
    if (was === 'door' && v && v.doors) v.doors.hold[this.side] = why === 'away' ? 0.5 : 1.2; // it falls shut
    if (c && was === 'door' && why === 'away' && c.alive && c.state !== 'down') { // he was holding on to it
      const m = v.velocity(), o = v.worldDir(this.side, 0, 0); if (t > GRAB && c.knockDown) c.knockDown(_a.set(m.x * 0.7 + o.x * 1.6, 1, m.z * 0.7 + o.z * 1.6).clone()); else c.c.jolt(m.x || o.x, m.z || o.z, 2.2);
    }
    if ((was === 'out' || was === 'held') && p.state === 'busted' && this.g.deathT === undefined) { p.state = 'foot'; p.leaving = null; p.vy = 0; p.c.feet.reset(); } // the stars went away while he was being cuffed
  }
  // the case is closed, the game is loaded, or he wakes up at the station
  drop() { if (this.busy) this.end('lost'); this.v = null; this.still = this.rest = 0; }
}
