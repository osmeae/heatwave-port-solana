// People of the jobs who ride along: they walk to the car, open the door, sit down, lean out and shoot, are thrown out, get out by themselves.
import { Ped } from '../../game/peds.js';
import { Character, rotWorld } from '../../entities/characters.js';
import { Glide } from '../../entities/entering.js';
import { V, g, S, P, rnd, hyp, far, rows, T0, HWX } from './kit.js';
import { damp, angDamp } from '../../core/utils.js';

T0.Character = Character;
const _a = V(), _b = V();
// seats: 0 wheel, 1 beside it, 2 and 3 behind (left, right). Local axes of a car: +z forward, +x left, where the driver sits
const seat = (v, k) => { const M = v.model, r = rows(v)[0], x = M.seatX ?? 0.38, y = M.seatY ?? 0.6; return k < 2 ? { side: k ? -1 : 1, x: k ? -x : x, y, z: M.seatZ ?? 0, front: 1 } : { side: k === 2 ? 1 : -1, x: k === 2 ? x : -x, y: r ? Math.min(y, r[1] + 0.19) : y, z: r ? r[0] + 0.12 : (M.seatZ ?? 0) - 0.8 }; };
const doorOf = (v, s, out = 0.6) => v.group.localToWorld(V(s.side * (v.T.W / 2 + out), 0, s.z + (s.front ? 0.1 : 0.05)));

export class Mate {
  // o: name (how the others call him), model or fem, x, z, yaw, hp, side 'ally' | 'gang'
  constructor(A, o) { this.A = A; this.o = o; this.name = o.name || 'Man'; this.at = 'foot'; this.t = 0; this.cool = 0.5; this.w = 0; const p = S().person(o.x, o.z, { side: 'ally', hp: 160, ...o, brain: (e, dt) => this.think(e, dt), dead: (e, by) => { this.dead = true; this.by = by; if (o.dead) o.dead(this, by); } }); this.ped = p; this.c = p && p.c; this.mode = 'idle'; if (!p) this.dead = true; A.mates.push(this); }
  get pos() { return this.at === 'seat' ? this.v.group.position : this.ped ? this.ped.pos : _a.set(0, -99, 0); }
  // ---------- on foot ----------
  think(e, dt) {
    this.t += dt; const c = e.c, G = g(); if (this.mode !== 'fight') { c.aimW = damp(c.aimW || 0, 0, 7, dt); G.weapons.placeGun(e, c, null, false); }
    if (this.mode === 'board') return this.board(e, dt); if (this.mode === 'go') { const d = S().moveTo(e, dt, this.to.x, this.to.z, this.speed || 4.4); if (d < 0.6 && this.then) { const f = this.then; this.then = null; f(this); } return; }
    if (this.mode === 'fight' && this.foe) { const q = this.foe.pos || this.foe; return S().shoot(e, dt, q, far(q, e.pos)); }
    if (this.brain) return this.brain(this, e, dt); e.speed = damp(e.speed, 0, 7, dt); const q = this.look; if (q) e.heading = angDamp(e.heading, Math.atan2(q.x - e.pos.x, q.z - e.pos.z), 5, dt);
  }
  go(x, z, speed, then) { if (this.ped) this.ped.c.stopGesture(0.25); this.mode = 'go'; this.to = { x, z }; this.speed = speed; this.then = then; }
  stand(look) { this.mode = 'idle'; this.look = look; }
  gesture(k, loop = true) { if (this.c && this.at === 'foot') try { this.c.playGesture(k, loop, 0.35); } catch { /* a body without this movement */ } }
  into(v, place) { if (this.dead || this.at !== 'foot') return; this.ped.c.stopGesture(0.2); this.mode = 'board'; this.v = v; this.place = place; this.bt = 0; this.hand = 0; }
  board(e, dt) {
    const v = this.v, s = seat(v, this.place); this.bt += dt; if (v.dead || v.stowed) { this.mode = 'idle'; return; } const l = v.group.worldToLocal(_a.copy(e.pos)), w = v.T.W / 2 + 0.55, h = v.T.L / 2 + 0.5, near = Math.abs(v.speed) < 3; let d = doorOf(v, s);
    if (l.x * s.side < v.T.W / 2 - 0.1) { const k = l.z > 0 && s.front ? 1 : -1, c = V((Math.abs(l.z) < h - 0.15 ? sgnOr(l.x) : s.side) * w, 0, k * h); d = v.group.localToWorld(c); } // round the car, not through it
    const D = hyp(d.x - e.pos.x, d.z - e.pos.z), at = near && l.x * s.side > v.T.W / 2 - 0.2 && Math.abs(l.z - s.z) < 0.55 && l.x * s.side < v.T.W / 2 + 1.1;
    if (at || this.hand) { e.speed = damp(e.speed, 0, 12, dt); e.heading = angDamp(e.heading, v.yaw() - s.side * 1.3, 10, dt); if (!this.hand) { this.real = v.door(s.side, 0.9); if (!this.real) g().audio.play('door', { pos: e.pos }); } if ((this.hand += dt) > (this.real ? 0.34 : 0.16)) this.ready = 1; return; }
    e.steer(dt, d.x, d.z, near ? Math.min(5.4, 1.4 + D * 2) : 6.2, 11); if (this.bt > 14 && near) this.ready = 2; // stuck behind something: nobody waits for that
  }
  // ---------- in the car ----------
  sit(plain) {
    const v = this.v, c = this.c, e = this.ped, s = seat(v, this.place), G = g(), i = G.peds.list.indexOf(e); G.weapons.dropGun(e); if (i >= 0) G.peds.list.splice(i, 1); const k = HWX.mis.en.indexOf(e); if (k >= 0) HWX.mis.en.splice(k, 1);
    this.glide = plain ? null : new Glide(c, v.group); this.gk = 0; this.ped = null; this.at = 'seat'; this.mode = 'ride'; c.aim = null; c.aimW = 0; c.vel = null; c.want = undefined; c.speed = 0; c.punchT = 0; c.sit(); v.group.add(c.root); c.root.rotation.set(0, 0, 0); c.root.position.set(0, 0, 0); c.heading = 0; c.root.updateMatrixWorld(true); c.mixer.update(0); c.model.updateMatrixWorld(true);
    const q = c.root.worldToLocal(c.bones.pelvis.getWorldPosition(_b)).multiplyScalar(c.root.scale.x); c.root.position.set(s.x - q.x, s.y - q.y, s.z - q.z); this.s = s; G.audio.play('door_close', { pos: v.group.position, vol: 0.7 }); if (this.o.seated) this.o.seated(this);
  }
  tick(dt) {
    if (this.at === 'foot' && this.ready) { const k = this.ready; this.ready = 0; if (this.mode === 'board' && this.ped && this.ped.alive && this.ped.state !== 'down') this.sit(k > 1); } // (not in the middle of his own step)
    if (this.rise && this.at === 'foot') { if ((this.rk += dt / 0.5) >= 1 || !this.ped || this.ped.state === 'down' || this.v.stowed) this.rise = null; else this.rise.apply(this.rk, 1, this.s.side, this.s.front ? 0.25 : 0); } // out of the seat, not out of nothing
    if (this.at !== 'seat') return; const v = this.v, c = this.c; if (v.stowed || !g().vehicles.list.includes(v)) return this.gone();
    if (v.dead && !this.dead) { this.dead = true; if (this.o.dead) this.o.dead(this, null); return this.gone(); }
    const want = this.foe && this.foe.pos ? 1 : 0; this.w = damp(this.w, want, 7, dt); c.aimW = this.w > 0.02 ? this.w : 0; if (want) this.fire(dt); else if (this.gun) { this.gun = false; g().weapons.dropGun(this); }
    c.update(dt); { const e = v.group.matrixWorld.elements, b = c.bones; _a.set(e[0], e[1], e[2]); if (b.lthigh) { rotWorld(b.lthigh, _a, -0.42); rotWorld(b.rthigh, _a, -0.42); } } // the chair of the movement is higher than a car seat: his feet came out below the car
    if (this.glide) { this.gk += dt / 0.55; if (this.gk >= 1) this.glide = null; else this.glide.apply(this.gk, 1, -this.s.side, this.s.front ? 0.25 : 0); }
  }
  // out of the window with the pistol
  fire(dt) {
    const v = this.v, c = this.c, q = this.foe.pos, G = g(), p = _b.set(q.x, q.y + (this.foe.up ?? 0.8), q.z); c.aim = v.group.worldToLocal((this.aimV || (this.aimV = V())).copy(p)); this.gun = true; this.vehicle = v; G.weapons.placeGun(this, c, p, true);
    if ((this.cool -= dt) > 0 || this.w < 0.85) return; this.cool = 0.32 + rnd() * 0.6 + (rnd() < 0.2 ? 1 : 0); const h = c.bones.rhand.getWorldPosition(V()), d = p.clone().sub(h).normalize(); h.addScaledVector(d, 0.45); G.weapons.fire(this, h, p.clone(), { damage: this.o.dmg || 16, spread: 0.03 }); c.kick = 1; if (this.o.hit) this.o.hit(this);
  }
  // back on his own feet beside the car. vel: thrown out
  out(vel) {
    if (this.at !== 'seat') return this.ped; const G = g(), v = this.v, c = this.c, s = this.s; G.weapons.dropGun(this); this.gun = false; const q = doorOf(v, s, vel ? 0.9 : 0.55), y = G.physics.groundY(q.x, q.z, v.group.position.y + 1.6), gl = vel ? null : new Glide(c, v.group); if (!vel) v.door(s.side, 0.8); c.root.removeFromParent(); c.stopGesture(0.2); c.aimW = 0; c.aim = null; c.drive = null;
    const e = new Ped(G.peds, c, this.o.side === 'gang' ? 'gang' : 'ally'); e.hwSide = this.o.side || 'ally'; e.o = this.o; e.pos.set(q.x, Number.isFinite(y) ? y : v.group.position.y, q.z); e.y = e.pos.y; e.heading = v.yaw() + (s.side * Math.PI) / 2; e.health = this.o.hp || 120; e.brain = (dt) => this.think(e, dt); e.onDeath = (by) => { this.dead = true; if (this.o.dead) this.o.dead(this, by); };
    e.setPose(); G.engine.scene.add(c.root); G.peds.list.push(e); HWX.mis.en.push(e); this.ped = e; this.at = 'foot'; this.mode = 'idle'; this.rise = gl; this.rk = 0; if (vel) e.knockDown(vel, null); return e;
  }
  gone() { if (this.at === 'seat') { g().weapons.dropGun(this); this.c.root.removeFromParent(); this.c.dispose2(); } this.at = 'gone'; this.c = this.ped = null; }
  // the job is over: who sits gets out, who stands strolls away
  leave() { if (this.at === 'seat') { if (P().state === 'dead' || Math.abs(this.v.speed) > 5 || this.v.dead) return this.gone(); this.out(); } if (this.at === 'foot' && this.ped) { const e = this.ped; if (this.dead) return; S().letGo(e, false); } this.at = 'gone'; }
}
const sgnOr = (x) => (x < 0 ? -1 : 1);
