import * as THREE from 'three';
import { GROUPS } from '../world/physics.js';
import { Ped } from './peds.js';
import { clamp, rng } from '../core/utils.js';
import { HWX } from '../core/hooks.js';
import { roadY } from '../world/isle.js';
import { requestSave } from '../core/save.js';
import { hwChase } from './chase.js';
import { Law, STARS_AT } from './crime.js';
import { Search } from './search.js';
import { Ways } from './ways.js';
import { Officers } from './officers.js';
import { Patrol, seat } from './patrol.js';
import { Pullout } from './pullout.js';
import { solveTwoBone } from '../entities/characters.js';
import { WantedUI } from './wanted-ui.js';
import { Commander } from './chase/commander.js';
import { Drivers } from './chase/drivers.js';
import { Nemesis } from './chase/nemesis.js';
import { Aftermath } from './chase/aftermath.js';
import { Strips, beaconTick } from './chase/props.js';
import { torches } from './chase/torches.js';
import { Footwork } from './chase/onfoot.js';
import { Harbour } from './chase/harbour.js';
import { junction, pullOut, stand } from './chase/kit.js';

// The police: star level and what each level brings, cruisers and their crews, arrests.
// crime.js decides what counts as a crime and who noticed it, search.js what the police know, officers.js how they behave on
// foot, patrol.js the police in everyday life, chase.js car tactics and the helicopter, chase/ the commander, his plans, the drivers and the detective,
// wanted-ui.js what you see.
const COPS = ['Police_Male_03', 'Police_Male_06', 'Police_Male_07'];
const SWAT = ['Police_Male_02', 'Police_Female_01'];

// cars: on the street at the same time · wait: seconds until the first one sets off, then between cars · guns: officers who may
// shoot at the same time · near: how much faster than you they may come at your car (m/s) · foot: officers on foot at most ·
// hurt: how much health a second their bullets may cost you before the aim gets worse · heli, block, spikes, truck: what else comes
const RESPONSE = [
  { cars: 0, wait: [0, 0], guns: 0, near: 0, foot: 0, hurt: 0 },
  { cars: 2, wait: [3.5, 15], guns: 1, near: 0, foot: 4, hurt: 5 },
  { cars: 3, wait: [3, 11], guns: 2, near: 6, foot: 6, hurt: 8 },
  { cars: 4, wait: [2.5, 9], guns: 3, near: 9, foot: 7, hurt: 11, heli: 1, block: 1 },
  { cars: 5, wait: [2, 7], guns: 4, near: 11, foot: 8, hurt: 14, heli: 1, block: 1, truck: 1 },
  { cars: 8, wait: [1.2, 3.4], guns: 7, near: 14, foot: 13, hurt: 27, heli: 1, block: 2, truck: 1 }, // the army is there as well, see army.js
];
// who caught you (chase/crew.js), as the first sentence of the verdict
const CAUGHT = { bellamy: 'Sergeant Bellamy caught you. He says thank you for stopping.', pim: 'Pim caught you. Nobody is more surprised than Pim.', ortega: 'Ortega caught you. Quietly.', brandt: 'Brandt caught you and wants a photo.', lind: 'The Linds caught you. Both of them.', okoro: 'Okoro caught you.', tate: 'Tate caught you. With a truck.', varela: 'Detective Varela caught you. She is smiling.' };
const PLAIN = { pace: 1, corner: 1, back: 7, ram: 1, err: 0 }; // a driver nobody knows
const flat = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const _p = new THREE.Vector3(), _q = new THREE.Vector3();

export class Police {
  constructor(game) {
    this.g = game; this.wanted = 0; this.units = []; this.cops = []; this.searchT = 0; this.seen = false; this.lastKnown = new THREE.Vector3();
    this.spawnT = 0; this.r = rng(555); this.flash = 0; this.bustT = 0; this.cuffN = 0; this.exits = []; this.heli = null;
    this.surrendering = false; this.closest = 999; this.hurtNow = 0; this.threatT = -99; this.tidyT = 0; this.errors = 0; this.errMsg = ''; this.sentence = null;
  }
  init() {
    const q = this.g.engine.q, low = this.g.engine.qualityName === 'low' || q.hwPh;
    this.lean = !!q.hwPh; this.swatOk = !low;
    this.law = new Law(this); this.search = new Search(this); this.officers = new Officers(this); this.ways = new Ways(this); this.patrol = new Patrol(this); this.pull = new Pullout(this); this.ui = new WantedUI(this);
    try {
      hwChase(this);
    } catch (x) {
      console.error(x);
    }
    const C = HWX.chase; C.strips = new Strips(this.g, C); this.drivers = new Drivers(this, C); this.chief = new Commander(this, C); this.nemesis = new Nemesis(this); this.after = new Aftermath(this); this.feet = new Footwork(this); this.sea = new Harbour(this);
    for (const n of [...(q.hwPh ? COPS.slice(1) : COPS), ...(low ? [] : SWAT)]) this.g.lib.template(n);
    HWX.boot.push(() => this.boot());
  }
  // everything exists now: listen to what the player does
  boot() {
    const p = this.g.player, enter = p.enterCar.bind(p), hurt = p.damage.bind(p);
    p.enterCar = (v) => {
      const ai = v.ai && !v.ai.crashed && v.ai.path, was = { driver: !!ai && !v.ai.cop, unit: this.units.find((u) => u.v === v), patrol: this.patrol.cars.find((c) => c.v === v) };
      if (was.patrol) { was.unit = this.patrol.join(was.patrol); }
      enter(v); this.taken(v, was);
    };
    p.damage = (a, from, impulse, kind) => { if (from && from.role === 'cop') this.hurtNow += a; return hurt(a, from, impulse, kind); };
    // shooting somebody without killing them is a crime of its own
    const hit = Ped.prototype.damage, P = this;
    Ped.prototype.damage = function (amount, from, dir, point) {
      const alive = this.alive, r = hit.call(this, amount, from, dir, point), W = HWX.weapon;
      if (alive && this.alive && from === p && point && (this.role === 'civ' || this.role === 'ix') && !this.hwSide && (!W || W.kind === 'gun') && p.weapon !== 'fists') P.crime('wound', this.pos, this);
      return r;
    };
    // hands up: no walking, no driving, until you move again
    HWX.pIn.unshift((pl, dt, inp) => {
      const seat = pl.state === 'craft' || (pl.state === 'car' && pl.vehicle && pl.vehicle.turret); // in aircraft, boats and tanks X may be a weapon: see giveUp in features/airarms.js
      if (seat && HWX.giveUp ? HWX.giveUp(pl, dt, inp) : inp.hit('x')) this.surrender(!this.surrendering);
      if (this.surrendering && HWX.flying && HWX.flying(pl)) this.surrender(false); // nobody puts his hands up while he flies
      if (!this.surrendering) return false;
      const a = inp.axis();
      if (Math.hypot(a.x, a.y) > 0.5 || inp.mouse.leftPressed || inp.hit(' ') || inp.hit('jump') || inp.hit('fire') || inp.hit('f') || inp.hit('enter')) { this.surrender(false); return false; }
      if (pl.state === 'foot') { pl.vel.set(0, 0, 0); pl.aiming = false; return true; }
      if (pl.state === 'car' && pl.vehicle) { const v = pl.vehicle; v.throttle = 0; v.steer = 0; v.handbrake = false; v.brake = 1; return true; }
      return false;
    });
    HWX.pPost.push((pl, dt) => { this.handsUp(pl, dt); this.pull.pose(pl); });
    if (this.swatOk) { try { const v = this.g.vehicles.spawn('swat', 0, -60, -900, 0, { paint: '#16191e' }); this.g.vehicles.remove(v); } catch (x) { console.error(x); } } // build the truck now, not in the middle of a chase
    this.ui.mount(); this.nemesis.boot();
  }

  // ---------------- small helpers other modules use ----------------
  get searching() { return this.wanted > 0 && !this.seen; }
  get response() { const R = RESPONSE[this.wanted]; return this.lean ? { ...R, cars: Math.min(R.cars, 4), foot: Math.min(R.foot, 5), guns: Math.min(R.guns, 3) } : R; }
  get threatened() { return this.law.t - this.threatT < 8; }
  body() { const p = this.g.player; return p.state === 'car' && p.vehicle ? p.vehicle.group.position : p.renderPos; }
  pace(out) { const p = this.g.player, c = p.craft; if (p.state === 'car' && p.vehicle) { const l = p.vehicle.body.linvel(); return out.set(l.x, 0, l.z); } if (p.state === 'craft' && c) return c.vel ? out.set(c.vel.x || 0, 0, c.vel.z || 0) : out.set(c.vx || 0, 0, c.vz || 0); return p.state === 'swim' && HWX.swim ? out.copy(HWX.swim.vel) : out.set(p.vel.x, 0, p.vel.z); }
  speed() { this.pace(_p); return Math.hypot(_p.x, _p.z); }
  inView(pos) { const c = this.g.engine.camera.position; return pos.distanceTo(c) < 190 && this.g.traffic.hwSeen(pos.x, pos.z, (pos.y || 0) + 1.2); }
  liveUnits() { let n = 0; for (const u of this.units) if (!u.v.dead && !u.rb && !u.empty && !u.out && !u.v.driver) n++; return n; }
  lineOfSight(from, to) { return this.search.clear(from, 1.6, to, 1.2); }
  searchRadius() { return this.search.radius(); }
  loseSight() { this.search.lose(); }
  lethal() {
    const w = this.wanted, t = this.law.t, p = this.g.player, W = HWX.weapon;
    if (this.surrendering) return false;
    if (w >= 3 || t - this.threatT < (w === 1 ? 8 : 20)) return true;
    return w === 2 && ((p.state === 'foot' && p.weapon !== 'fists' && W && W.kind === 'gun') || t - this.law.violentT < 60);
  }

  // ---------------- star level ----------------
  crime(kind, pos, victim) { if ((kind === 'gunfire' || kind === 'assaultcop' || kind === 'killcop') && this.cops.some((c) => c.alive && c.d < 60)) this.threatT = this.law.t; return this.law.commit(kind, pos, victim); }
  raise(n) {
    const was = this.wanted; n = clamp(Math.round(n), 0, 5);
    if (n <= was) return;
    this.wanted = n; this.search.hide = 0; this.law.record.top = Math.max(this.law.record.top, n);
    this.g.hud.wantedUp(); this.g.audio.play('wanted', {}); this.ui.raised();
    if (was) this.spawnT = Math.min(this.spawnT, this.response.wait[0]);
    else { for (const u of this.units) u.leave = 0; this.patrol.respond(this.lastKnown); this.spawnT = this.response.wait[0] + Math.random() * 1.5; }
  }
  // hidden long enough: one star goes
  drop() {
    if (this.wanted <= 1) return this.escape();
    const n = --this.wanted; this.law.heat = STARS_AT[n] + 0.35 * (STARS_AT[n + 1] - STARS_AT[n]);
    this.g.audio.play('menu', { vol: 0.4 });
  }
  escape() {
    this.law.record.escaped++; this.after.won(); this.wanted = 0; this.g.audio.play('lost', {});
    this.clear(); requestSave('escaped the police');
  }
  // the case is closed: cars nobody is looking at vanish, the others switch off the siren and drive away
  clear() {
    this.after.gone(); this.chief.reset(); HWX.chase.strips.clear(); this.pull.drop(); this.ended = this.wanted ? 'clear' : this.ended; this.wanted = 0; this.seen = false; this.bustT = 0; this.threatT = -99; this.surrender(false); this.gaveUp = false; this.law.close(); this.search.reset();
    for (const u of [...this.units]) { if (u.v.dead || !this.inView(u.v.group.position)) this.removeUnit(u); else { u.leave = 1; u.exit = null; u.v.siren = false; } }
  }
  reset() { this.pull.drop(); this.law.close(); this.search.reset(); this.patrol.clear(); this.exits.length = 0; }

  forget(v) { const u = this.units.find((u) => u.v === v); if (u) this.units.splice(this.units.indexOf(u), 1); this.patrol.forget(v); }
  removeUnit(u) {
    const i = this.units.indexOf(u); if (i >= 0) this.units.splice(i, 1);
    this.patrol.unseat(u.v); u.v.police = false; u.v.siren = false;
    if (!u.v.driver) this.g.vehicles.remove(u.v);
  }
  makeUnit(v, crew = 2) {
    const u = { v, route: [], ri: 0, routeT: 0, stuckT: 0, revT: 0, crew, deployed: false, losT: 0, los: false, stucks: 0, bestD: Infinity, progT: 0, outN: 0, aboard: 0, order: null, out: 0, hull: 100 };
    v.crew = []; this.units.push(u); if (this.wanted && !v.army) this.drivers.seat(u); return u;
  }

  // a cruiser sets off on a real lane, out of sight, some hundred metres away, facing the right way
  // Somebody already waits in a side street that you are about to pass. He lets you go by, then the lights go on in your mirror. (A car that starts two hundred metres
  // behind you never arrives: at 100 km/h nobody saw a policeman for a whole chase of three stars.)
  // (27, 38, 50, 64: where the houses stand back from the corner he waits further inside the street)
  lurk() {
    const D = this.chief, W = D.ahead.way(9); if (!W || (!this.seen && this.searchT > 14 && D.phase !== 'open') || this.g.player.state !== 'car') return null; let q = null; for (const back of [27, 38, 50, 64]) if ((q = junction({ W, D }, 2.6, 8.5, 1, back))) break; if (!q) return null;
    const p = q.s[Math.floor(Math.random() * q.s.length)], s = q.j.d; let t = 0;
    return D.put(p, p.yaw, (u, h) => { t += h; const a = D.ahead.gone(W, this.body()), on = D.ahead.on(W, this.body(), 12); if (!u.go && a < s - 3 - this.speed() * 0.45 && on && t < 14) return stand(u.v); if (!u.go) { u.go = 1; u.v.siren = true; u.v.brake = 0; t = 0; } if (!on || t > 9 || pullOut(D, W, s, p, u, h)) { u.order = null; u.routeT = 0; } });
  }
  spawnUnit() {
    if (!(HWX.army && this.wanted > 4 && Math.random() < 0.5) && Math.random() < 0.85) { const u = this.lurk(); if (u) return u; }
    const g = this.g, T = g.traffic, me = this.body(), ref = this.seen ? me : this.lastKnown, R = this.response, C = [], v0 = this.pace(_q), sp = Math.hypot(v0.x, v0.z), near = this.lean ? 90 : 105, far = this.lean ? 180 : 225;
    for (const l of T.lanes) for (const k of [0.2, 0.5, 0.8]) {
      const x = l.ax + l.ux * l.len * k, z = l.az + l.uz * l.len * k, dx = x - ref.x, dz = z - ref.z, d = Math.hypot(dx, dz);
      if (d < near || d > far || Math.hypot(x - me.x, z - me.z) < near) continue;
      const to = (l.ux * -dx + l.uz * -dz) / d; if (to < 0.15) continue; // starts towards you, never with a U-turn
      let w = 1;
      if (sp > 9) { const ah = (dx * v0.x + dz * v0.z) / (d * sp), al = (l.ux * v0.x + l.uz * v0.z) / sp; if (ah < -0.5 && al > 0.6) w = 5; else if (ah > 0.5 && this.wanted >= 3) w = 2.5; }
      C.push({ x, z, yaw: l.yaw, w: w * (0.4 + Math.random()) });
    }
    C.sort((a, b) => b.w - a.w); C.length = Math.min(C.length, 14);
    { // nothing suitable there (airfield, beach, a view over half the town): the nearest streets they can come from
      const L = [], add = (x, z, yaw, w) => { const d = Math.hypot(x - ref.x, z - ref.z); if (d > near && d < 900 && Math.hypot(x - me.x, z - me.z) > near) L.push({ x, z, yaw, w: w - d - Math.random() * 60 }); };
      for (const l of T.lanes) add(l.ax + l.ux * l.len * 0.5, l.az + l.uz * l.len * 0.5, l.yaw, 0);
      if (this.ways.field(ref)) { add(-790, -80, -Math.PI / 2, 60); add(-818, -30, 0, 60); add(-818, 50, 0, 60); }
      L.sort((a, b) => b.w - a.w); C.push(...L.slice(0, 40));
    }
    for (const c of C) {
      const at = _p.set(c.x, 0, c.z);
      if (T.hwSeen(c.x, c.z, 1.3) || g.vehicles.list.some((v) => !v.stowed && v.group.position.distanceToSquared(at) < 90) || this.units.some((u) => u.v.group.position.distanceToSquared(at) < 1600) || this.turnsBack(c, ref)) continue;
      const army = HWX.army && HWX.army.pick(), truck = !army && R.truck && this.swatOk && this.units.filter((u) => u.swat && !u.v.dead).length < (this.wanted > 4 ? 3 : 2) && Math.random() < 0.6;
      const v = g.vehicles.spawn(army || (truck ? 'swat' : 'police'), c.x, (c.x < -744 ? roadY(c.x, c.z) : 0) + (army ? 0.3 : 0.05), c.z, c.yaw, truck ? { paint: '#16191e' } : {});
      v.isPolice = true; v.police = true; v.siren = true;
      const u = this.makeUnit(v); u.d0 = Math.hypot(c.x - ref.x, c.z - ref.z); u.swat = truck ? 1 : 0; if (truck) v.health = 1800; if (army) HWX.army.unit(u, army);
      v.body.setLinvel({ x: Math.sin(c.yaw) * 9, y: 0, z: Math.cos(c.yaw) * 9 }, true); // already rolling
      return u;
    }
    return null;
  }

  // would the way there begin with a U-turn?
  turnsBack(c, to) {
    let x = c.x, z = c.z, hx = Math.sin(c.yaw), hz = Math.cos(c.yaw);
    for (const n of this.ways.route(c, { x: hx, z: hz }, to, true).slice(0, 3)) { const dx = n.x - x, dz = n.z - z, l = Math.hypot(dx, dz); if (l < 9) continue; if ((dx * hx + dz * hz) / l < -0.4) return true; hx = dx / l; hz = dz / l; x = n.x; z = n.z; }
    return false;
  }

  // an officer standing somewhere (walking the beat, or put there by a script)
  async spawnOfficer(x, z, heading = 0, name) {
    const g = this.g, list = this.lean ? COPS.slice(1) : COPS, c = await g.lib.spawn(name || list[Math.floor(Math.random() * list.length)]);
    const cop = this.officer(c, null); cop.pos.set(x, g.physics.groundY(x, z, x < -744 ? roadY(x, z) + 2.5 : 2.5), z); cop.y = cop.pos.y; cop.heading = heading; cop.setPose();
    g.engine.scene.add(c.root); g.peds.list.push(cop); this.cops.push(cop); return cop;
  }
  officer(c, u) {
    const g = this.g, cop = new Ped(g.peds, c, 'cop');
    cop.unit = u; cop.swat = !!(u && (u.swat || (this.wanted >= 4 && this.swatOk))); cop.health = cop.swat ? 160 : 100; cop.fireT = 1.2 + this.r(); cop.d = 99;
    cop.brain = (dt) => this.copBrain(cop, dt);
    cop.onDeath = (from) => { if (from === g.player) this.crime('killcop', cop.pos, cop); g.weapons.dropGun(cop); };
    cop.onHurt = (from) => { if (from === g.player) this.crime('assaultcop', cop.pos, cop); };
    cop.onRemove = () => { if (cop.duty) HWX.army.fell(cop); g.weapons.dropGun(cop); const j = this.cops.indexOf(cop); if (j >= 0) this.cops.splice(j, 1); };
    return cop;
  }
  copBrain(cop, dt) { this.officers.brain(cop, dt); }

  // the crew gets out: they sit in the car for a moment, then step out of their doors
  async deployCops(u) {
    if (u.deployed) return;
    u.deployed = true; u.outN = 0; u.aboard = 0;
    const g = this.g, names = u.nemesis && this.swatOk ? ['Police_Female_01'] : u.army && this.swatOk ? HWX.army.NAMES : u.swat || (this.wanted >= 4 && this.swatOk) ? SWAT : this.lean ? COPS.slice(1) : COPS, n = u.crew;
    for (let i = 0; i < n; i++) {
      const c = await g.lib.spawn(names[Math.floor(this.r() * names.length)]);
      if (!this.units.includes(u) || this.wanted === 0) { c.dispose2(); if (!u.outN && !this.exits.some((q) => q.o.unit === u)) u.deployed = false; return; }
      this.patrol.unseat(u.v);
      const cop = this.officer(c, u), k = i % 2 ? -1 : 1; if (u.nemesis) { cop.health = 200; cop.swat = false; c.dress({ plain: 1, id: 7991, c: [[0.018, 0.018, 0.022], [0.016, 0.016, 0.02], [0.03, 0.02, 0.014]], skin: [0.95, 0.9, 0.86] }); } if (u.army) { cop.soldier = 1; cop.health = 170; HWX.army.uniform(c); } cop.door = k; cop.heading = u.v.yaw();
      seat(c, u.v, k);
      this.exits.push({ o: cop, v: u.v, s: k, t: 0.45 + i * (n > 2 ? 0.55 : 0.3) });
    }
  }

  // ---------------- where to drive ----------------
  aimFor(u) {
    const p = this.g.player;
    if (u.leave) {
      if (!u.exit) { const o = u.v.group.position, f = u.v.forward(), me = p.renderPos; let bs = -1e9; for (const n of this.g.traffic.nodes) { const d = flat(n, o); if (d < 90 || d > 330) continue; const s = ((n.x - o.x) * f.x + (n.z - o.z) * f.z) / d + flat(n, me) / 200 + Math.random() * 0.3; if (s > bs) { bs = s; u.exit = new THREE.Vector3(n.x, 0, n.z); } } u.exit ||= o.clone(); }
      return u.exit.clone();
    }
    if (!this.seen) return this.search.goal(u).clone();
    // a moving car is met further ahead, the more so the longer the way to it; nobody drives into the sea after a boat
    const me = this.body().clone(), v = this.pace(_p), d = flat(me, u.v.group.position), lead = p.state === 'foot' ? 0 : clamp(d / 32, 0.5, 4.5);
    me.x += v.x * lead; me.z += v.z * lead; me.y = this.body().y;
    if (me.x > 572 && u.v.group.position.x < 640) me.x = 566;
    return me;
  }
  keepDistance(u, pos, dist, want) {
    const p = this.g.player; if (u.tank && !u.leave) return u.los && dist < 46 ? 0 : Math.min(want, 15); // stays back and shoots
    const hang = this.chief.hang && this.speed() > 5, quiet = this.chief.quietT; if (u.leave || !this.seen || p.state !== 'car' || dist > (quiet ? 90 : hang ? 45 : 28)) return want;
    const v = this.pace(_p), me = this.body(), dx = me.x - pos.x, dz = me.z - pos.z, d = Math.hypot(dx, dz) || 1, along = Math.max(0, (v.x * dx + v.z * dz) / d), who = u.who || PLAIN;
    if (quiet || hang) return Math.min(want, Math.max(0, along + (d - (quiet ? 62 : 24 + who.back)) * 0.5)); // a breather: they stay in sight and leave you alone
    if (this.wanted === 1) return Math.min(want, Math.max(0, along + (d - 2 - who.back) * 0.6));
    if (u.backT > 0) return Math.min(want, Math.max(0, along + (d - 14) * 0.5)); // has just hit you: nobody pushes a car down the street for minutes
    return Math.min(want, along + (d < 7.5 ? Math.min(this.response.near, 2 + 5 * who.ram) : this.response.near));
  }
  // time to get out of the car?
  mayGetOut(u, dist, spd, want) {
    if (u.leave || u.tank || u.order || Math.abs(spd) > 2.5 || this.cops.filter((c) => c.alive && !c.duty).length + this.exits.length + u.crew > this.response.foot) return false;
    const p = this.g.player;
    if (!this.seen) { // look around on foot where somebody on foot was last seen, or a car left the road
      const k = this.search.key; if (u.footK === k || !u.first || !u.walk || this.searchT > 80 || !(u.parked || dist < 26 || (dist < (this.ways.beach(this.lastKnown) ? 240 : 90) && u.stucks >= 2))) return false;
      u.footK = k; return true;
    }
    if (p.state === 'car') return !!p.vehicle && Math.abs(p.vehicle.speed) < 1 && Math.abs(spd) < 2 && (dist < 15 || u.parked || (dist < 45 && u.stucks >= 2));
    if (p.state === 'craft' && this.speed() > 3) return false;
    return dist < 26 || u.parked || (dist < (this.ways.beach(p.renderPos) ? 240 : 90) && u.stucks >= 2);
  }
  // no car could get closer to where you are now than this one stands: the crew goes on on foot
  nearest(u) { const D = this.ways.stop(this.body()); return !D.open && flat(D, u.v.group.position) < 45; }

  // ---------------- driving ----------------
  step(h2) {
    let g2 = this.g,
      p2 = g2.player;
    for (let u2 of this.units) {
      let v = u2.v;
      if (v.dead || v.driver || v.stowed) {
        continue;
      }
      if (u2.deployed || u2.empty || u2.out || (this.wanted === 0 && !u2.leave)) {
        v.throttle = 0;
        v.brake = 1;
        v.steer = 0;
        v.siren = this.wanted > 0 && !u2.out;
        continue;
      }
      if (u2.order && !u2.leave) { u2.order(u2, h2); continue; } // the commander's plan drives this one (chase/plans.js)
      const who = u2.who || PLAIN;
      let tgt =
          this.aimFor(u2), // you, the place they last heard of, or somewhere in the search area
        pos = v.group.position,
        dist = tgt.distanceTo(pos),
        point = tgt,
        // somebody who is not driving away: go to the kerb nearest to them and stop there
        kerb = !u2.leave && (this.seen ? p2.state !== 'car' || this.speed() < 3 : !!u2.first);
      if (
        ((u2.routeT -= h2),
        (u2.losT -= h2),
        u2.losT <= 0 && ((u2.losT = 0.35), (u2.los = dist < 90 && this.lineOfSight(pos, tgt))),
        dist > 60 || !u2.los || u2.laneT > 0) // laneT: just got stuck on the direct way, so along the street for a while
      ) {
        if (u2.routeT <= 0 || !u2.route.length) {
          u2.routeT = 1.3;
          u2.route = this.ways.route(pos, v.forward(), tgt, true);
          u2.ri = 0;
        }
        let n2 = u2.route[u2.ri];
        if (n2 && Math.hypot(n2.x - pos.x, n2.z - pos.z) < (n2.slow ? 6 : 10) && u2.ri < u2.route.length - 1) {
          u2.ri++;
          n2 = u2.route[u2.ri];
        }
        if (n2) {
          point = new THREE.Vector3(n2.x, 0, n2.z);
        }
        u2.cornerCap = 1 / 0;
        u2.parked = false;
        if (n2 && n2.end && kerb) {
          let l = Math.hypot(n2.x - pos.x, n2.z - pos.z);
          u2.cornerCap = Math.sqrt(11 * Math.max(0, l - 2));
          u2.slowT = Math.abs(v.speed) < 1.2 ? (u2.slowT || 0) + h2 : 0;
          u2.parked = l < (u2.was ? 15 : 5) || (l < 30 && (u2.stucks >= 2 || u2.slowT > 3)); // there, or as near as the traffic allows
          if (u2.parked) {
            point = pos.clone().addScaledVector(v.forward(), 2);
          }
        }
        u2.was = u2.parked;
        u2.parkT = u2.parked ? (u2.parkT || 0) + h2 : 0;
        let n22 = n2 && u2.route[u2.ri + 1];
        if (n22) {
          let ax = n2.x - pos.x,
            az = n2.z - pos.z,
            bx = n22.x - n2.x,
            bz = n22.z - n2.z,
            la = Math.hypot(ax, az) || 1,
            lb = Math.hypot(bx, bz) || 1,
            turn = Math.acos(clamp((ax * bx + az * bz) / (la * lb), -1, 1));
          if (turn > 0.35 || n2.slow) {
            let vt = turn > 2.4 || n2.slow ? 4.5 : turn > 1.2 ? (ax * bz - az * bx > 0 ? 7.5 : 10.5) : 15.5; // right turns are the tight ones; 4.5 = a U-turn
            u2.cornerCap = Math.sqrt(vt * vt + 17 * Math.max(0, la - 7)) * (dist < 160 ? who.corner : 1); // (each driver has their own idea of how fast a bend can be taken)
          }
        }
      } else {
        u2.parked = u2.was = false;
        u2.parkT = 0;
      }
      let yaw = v.yaw(),
        dx = point.x - pos.x,
        dz = point.z - pos.z,
        lx = dx * Math.cos(yaw) - dz * Math.sin(yaw),
        lz = dx * Math.sin(yaw) + dz * Math.cos(yaw),
        ang = Math.atan2(lx, lz),
        spd = v.speed,
        onFoot = p2.state !== 'car' || !this.seen,
        vDes = (u2.leave ? 8 : (this.wanted >= 3 ? (onFoot ? 24 : u2.fast ? 50 : 36) : onFoot ? 20 : 30) * who.pace) * (1 - Math.min(Math.abs(ang), 1.3) / 1.7) + 5;
      if ((onFoot && (vDes = Math.min(vDes, Math.sqrt(13 * Math.max(0, dist - 11)))), (u2.avT = (u2.avT || 0) - h2), u2.avT <= 0)) {
        u2.avT = 0.12;
        u2.avoid = 0;
        u2.block = 0;
        let f2 = v.forward(),
          look = 5 + Math.abs(spd) * 1.1,
          oy = pos.y + 0.7,
          mask = GROUPS.STATIC | GROUPS.CAR,
          me = v.body,
          hit = (ax, az) => {
            let r = g2.physics.ray(pos.x + ax * 2.6, oy, pos.z + az * 2.6, ax, 0, az, look, mask, null, me);
            return r ? r.toi : look;
          },
          ca = Math.cos(0.35),
          sa = Math.sin(0.35),
          c0 = hit(f2.x, f2.z),
          cl = hit(f2.x * ca - f2.z * sa, f2.x * sa + f2.z * ca),
          cr = hit(f2.x * ca + f2.z * sa, -f2.x * sa + f2.z * ca);
        if (c0 < look && c0 < dist - 3) {
          u2.block = c0;
          u2.avoid = cl > cr ? -1 : 1;
        } else {
          if (Math.min(cl, cr) < look * 0.5) {
            u2.avoid = cl > cr ? -0.5 : 0.5;
          }
        }
      }
      if (u2.block > 0) {
        vDes = Math.min(vDes, Math.max(3, (u2.block - 3) * 1.1));
      }
      u2.laneT = Math.max(0, (u2.laneT || 0) - h2);
      if ((dist > 60 || !u2.los || u2.laneT > 0) && u2.cornerCap) {
        vDes = Math.min(vDes, u2.cornerCap);
      }
      if (point.distanceTo(pos) < 3) {
        vDes = 0;
      }
      vDes = this.keepDistance(u2, pos, dist, vDes); // 1 star: stay behind; above: how hard they may ram
      if (Math.abs(ang) > 1.7 && !(u2.spinT > 0)) {
        vDes = Math.min(vDes, 3);
      }
      if (Math.abs(ang) > 2.1 && Math.abs(spd) < 4.5 && u2.revT <= 0 && (u2.tpT = (u2.tpT || 0) - h2) <= 0) {
        u2.revT = 0.9;
        u2.tpT = 2.2;
      }
      if (u2.revT > 0) {
        u2.revT -= h2;
        u2.spinT = 0;
        v.handbrake = false; // (it stayed on from the last bend, and they pulled against it for ten seconds)
        v.throttle = -1;
        v.steer = u2.revS || -Math.sign(ang);
        v.brake = 0;
      } else {
        u2.revS = 0;
        v.steer = u2.slipT > 0 ? u2.slipS * 0.75 : clamp(ang * 2.2 + (u2.avoid || 0) * 0.7, -1, 1);
        v.throttle = clamp((vDes - spd) * (vDes < spd - 1 ? 0.8 : 0.35), -1, 1); // (braking has to be meant: with a gentle foot they slid past every corner and into the post behind it)
        v.brake = 0;
        v.handbrake = Math.abs(ang) > 1.2 && spd > 12;
        // he is behind them now: a handbrake turn instead of three careful ones
        if (u2.spinT > 0) { u2.spinT -= h2; if (Math.abs(ang) < 0.7 || spd < 2.5) u2.spinT = 0; v.steer = u2.spinS; v.handbrake = true; v.throttle = 0.35; }
        else if (Math.abs(ang) > 2 && spd > 6.5 && spd < 17 && dist > 12 && !(u2.spinCd > this.law.t)) { u2.spinT = 1.5; u2.spinCd = this.law.t + 5; u2.spinS = Math.sign(ang) || 1; }
        // wants to drive but gets nowhere: measured by the way made, because a car pushing against a post jumps about
        if (v.throttle > 0.35 && vDes > 1.5) {
          if (Math.hypot(pos.x - (u2.stX ?? 1e9), pos.z - (u2.stZ ?? 1e9)) > 1.6) { u2.stX = pos.x; u2.stZ = pos.z; u2.stuckT = 0; }
          if ((u2.stuckT += h2) > 1.3) {
            u2.stuckT = 0;
            // again at the same place: further back, and the other way round, or it runs into the same post for minutes
            u2.jam = Math.hypot(pos.x - (u2.jamX ?? 1e9), pos.z - (u2.jamZ ?? 1e9)) < 9 ? (u2.jam || 0) + 1 : 0; if (!u2.jam) { u2.jamX = pos.x; u2.jamZ = pos.z; }
            u2.revT = 1.3 + 0.5 * Math.min(u2.jam, 4);
            u2.revS = u2.jam ? (u2.jam % 2 ? 1 : -1) * (Math.sign(ang) || 1) * (u2.jam > 4 ? 0.4 : 1) : 0;
            u2.stucks++;
            u2.laneT = 5;
            u2.stX = pos.x;
            u2.stZ = pos.z;
          }
        } else {
          u2.stuckT = Math.max(0, u2.stuckT - h2);
        }
      }
      v.siren = !u2.leave && !this.chief.quietT;
      if (this.mayGetOut(u2, dist, spd, vDes)) {
        this.deployCops(u2);
      }
    }
  }

  // ---------------- every frame ----------------
  update(dt) { try { this.tick(dt); } catch (x) { if (!this.errors++) { this.errMsg = String((x && x.stack) || x).slice(0, 400); console.error(x); } } }
  tick(dt) {
    this.flash += dt; this.hurtNow *= Math.exp(-dt);
    if (this.exits.length) this.hwExit(dt);
    this.law.tick(dt); this.search.tick(dt); this.patrol.tick(dt); this.officers.tick(dt); this.pull.tick(dt);
    if ((this.tidyT -= dt) <= 0) { this.tidyT = 0.25; this.tidy(0.25); this.gunAtOfficer(); }
    if (this.wanted) this.reinforce(dt);
    this.arrest(dt);
    this.feet.tick(dt); this.sea.tick(dt); this.drivers.tick(dt); this.chief.tick(dt); this.after.tick(dt); HWX.chase.strips.tick(dt); beaconTick(this.law.t); torches(this.g, this);
    this.ui.tick(dt);
  }
  reinforce(dt) {
    if ((this.spawnT -= dt) > 0 || (this.chief.hold && this.liveUnits() > 1)) return; // in a breather and during a plan nobody new sets off
    const R = this.response, state = this.g.player.state, most = state !== 'car' || this.wanted > 4 ? R.cars : Math.max(1, R.cars - 1); // against a car one place stays free for the plans of the commander
    if (state === 'dead' || state === 'busted' || this.liveUnits() >= most || this.units.length >= R.cars + 4) { this.spawnT = 1; return; }
    this.spawnT = this.spawnUnit() ? R.wait[1] * (0.8 + Math.random() * 0.5) : 1;
  }
  // wrecks, empty cars and officers who are out of the picture go; cars that get nowhere are replaced
  tidy(h) {
    const me = this.body(); this.closest = 999;
    for (const u of [...this.units]) {
      const v = u.v, o = v.group.position, d = o.distanceTo(me);
      if (v.stowed) { this.units.splice(this.units.indexOf(u), 1); continue; }
      const crew = u.deployed && u.outN > 0 && !this.exits.some((q) => q.o.unit === u) && !this.cops.some((c) => c.unit === u && c.alive);
      if (crew) { if (u.aboard) { u.crew = u.aboard; u.aboard = 0; u.deployed = false; } else u.empty = 1; }
      if (!u.empty && !u.out && !v.dead && !v.driver) this.closest = Math.min(this.closest, d);
      if (u.out && !v.driver) { u.emptyT = (u.emptyT || 0) + h; if ((!this.inView(o) && (d > 45 || u.emptyT > 25)) || d > 210) this.removeUnit(u); else if (!u.deployed && u.outT > 2.5 && d < 32 && u.crew > 0 && this.speed() < 6 && this.wanted) this.deployCops(u); if (!this.wanted || !u.deployed) continue; }
      const seen = this.inView(o);
      if (v.driver) { if (d > 60 || !this.wanted) { this.units.splice(this.units.indexOf(u), 1); } continue; }
      if (v.dead) { if ((d > 60 && !seen) || d > 170) this.removeUnit(u); continue; }
      if (u.empty) { u.emptyT = (u.emptyT || 0) + h; if ((!seen && (d > 50 || u.emptyT > 30)) || d > 200) this.removeUnit(u); continue; }
      if (!this.wanted) { if ((!seen && d > 30) || d > 170) this.removeUnit(u); else if (u.deployed && !u.outN && !this.exits.length) u.deployed = false; continue; }
      const far = Math.max(340, (u.d0 || 0) + 80);
      if (d > far && flat(o, this.lastKnown) > far - 40) { this.removeUnit(u); continue; }
      if (u.deployed || u.rb || u.parked || u.order) { u.progT = u.idle = 0; continue; }
      // is it getting anywhere?
      if ((u.mvT = (u.mvT || 0) + h) >= 3) { const m = u.mvP ? flat(u.mvP, o) : 99; (u.mvP ||= new THREE.Vector3()).copy(o); u.mvT = 0; u.idle = m < 3 && d > 30 ? (u.idle || 0) + 1 : 0; }
      if (this.seen && d < u.bestD - 6) { u.bestD = d; u.progT = 0; } else u.progT = this.seen ? u.progT + h : 0;
      if (!seen && d > 60 && (u.progT > (this.speed() > 8 ? 13 : 25) || u.idle >= 3)) { this.removeUnit(u); this.spawnT = Math.min(this.spawnT, 1); }
    }
    for (const c of [...this.cops]) {
      if (!c.alive) continue;
      let d = c.pos.distanceTo(me); if (c.state !== 'down') this.closest = Math.min(this.closest, d);
      if (this.wanted && !this.seen) d = Math.min(d, flat(c.pos, this.lastKnown)); // they search where they think you are
      // whoever is sent on foot because no road leads closer is not called back for being far away
      const far = c.duty ? 560 : c.job || (c.unit && c.unit.rb) ? 430 : c.beat ? 145 : this.wanted ? (c.first || (d > 130 && c.unit && this.nearest(c.unit)) ? 400 : 130) : 48; if (d > far && !this.inView(c.pos)) { if (c.unit && !c.beat) this.officers.aboard(c, true); else this.g.peds.removePed(c); }
    }
  }
  // pointing a gun at an officer who can see it
  gunAtOfficer() {
    const p = this.g.player, W = HWX.weapon;
    if (!p.aiming || p.state !== 'foot' || !W || W.kind !== 'gun' || !this.cops.length) return;
    const c = this.g.engine.camera; c.getWorldDirection(_p);
    for (const q of this.cops) { if (!q.alive || q.d > 48) continue; _q.set(q.pos.x - c.position.x, q.pos.y + 1.2 - c.position.y, q.pos.z - c.position.z); const l = _q.length() || 1; if (_p.dot(_q) / l > 0.9945 && this.search.clear(q.pos, 1.6, p.renderPos, 1.3)) { this.threatT = this.law.t; this.crime('aimcop', q.pos, null); return; } }
  }

  // ---------------- arrest ----------------
  bustNeed() { return this.surrendering ? 0.9 : this.g.player.state === 'car' ? 2.2 : 1.5; }
  // officers at arm's length count themselves in cuffN; you are arrested when you stand still (1 or 2 stars) or give up (any level)
  arrest(dt) {
    const p = this.g.player, sp = this.speed(), gas = p.state === 'car' && p.vehicle && Math.abs(p.vehicle.throttle) > 0.3;
    // somebody who is just getting in, or has his foot down, is not standing still: a moment to get away belongs to every stolen car
    this.actT = p.state === 'enter' || (this.wasFoot && p.state !== 'foot') ? 0 : (this.actT ?? 9) + dt; this.wasFoot = p.state === 'foot'; this.gasT = sp > 3 ? 0 : gas ? (this.gasT || 0) + dt : this.gasT || 0;
    const open = this.wanted > 0 && p.state !== 'dead' && p.state !== 'busted' && (this.surrendering || ((this.wanted <= 2 || this.pull.old) && sp < 0.8 && this.actT > 3.5 && !(gas && this.gasT < 6)));
    if (open && this.surrendering && !this.cuffN) { this.waitT = (this.waitT || 0) + dt; if (this.waitT > 14 && (p.state === 'craft' || p.state === 'swim' || this.waitT > 40)) this.cuffN = 1; } else this.waitT = 0; // nobody can reach you: a boat or the helicopter picks you up
    if (this.pull.busy && !this.pull.old) { this.cuffN = 0; this.bustT = this.pull.share * this.bustNeed(); return; } // somebody is at his door: see pullout.js
    this.bustT = open && this.cuffN > 0 ? this.bustT + dt : Math.max(0, this.bustT - dt * 1.5);
    this.cuffN = 0;
    if (this.bustT < this.bustNeed()) return;
    this.bustT = 0;
    if (this.law.onlyTraffic) this.ticket(); else this.g.bust();
  }
  surrender(on) {
    on = !!on && this.wanted > 0; if (on === this.surrendering) return;
    const p = this.g.player; if (on && p.state !== 'foot' && p.state !== 'car' && p.state !== 'craft' && p.state !== 'swim') return;
    this.surrendering = on;
    if (on) { this.waitT = 0; if (p.weapon !== 'fists' && HWX.arsenal && p.state === 'foot') { this.hadWeapon = p.weapon; HWX.arsenal.equip(p, 'fists', true); } this.search.sight(); this.threatT = -99; if (p.c && p.c.stopGesture) p.state === 'foot' && p.c.stopGesture(0.2); }
    else { if (this.hadWeapon && this.wanted && HWX.arsenal) HWX.arsenal.equip(p, this.hadWeapon, true); this.hadWeapon = null; if (p.state === 'car' && p.vehicle) p.vehicle.brake = 0; }
  }
  // called by game.bust(): what you are charged with and what it costs
  booked() {
    const L = this.law, p = this.g.player, gave = this.surrendering || !!this.gaveUp /* (hands up in the car: pullout.js) */, fee = L.fine(p.money, gave), what = L.chargeText();
    const by = this.pull.cop && this.pull.cop.unit, who = by && by.nemesis ? 'varela' : by && by.id, line = CAUGHT[who] || '';
    this.sentence = { fee, text: (line ? line + ' ' : '') + (what ? `Charged with ${what[0].toLowerCase()}${what.slice(1)}. ` : '') + (fee ? `Fine: −$${fee.toLocaleString('en-US')}${gave ? ', less for giving up' : ''}.` : 'No money for a fine, so you get off with a warning.') };
    this.after.lost(); L.record.busted++; L.record.fines += fee; this.surrendering = this.gaveUp = false; this.hadWeapon = null; requestSave('arrested');
    return what;
  }
  // nothing but bad driving: a ticket on the spot
  ticket() {
    const L = this.law, p = this.g.player, fee = L.fine(p.money, true), what = L.chargeText();
    p.money -= fee; L.record.tickets++; L.record.fines += fee; this.clear(); this.ended = 'ticket';
    this.g.hud.notify(`Ticket for ${what.toLowerCase()}: −$${fee.toLocaleString('en-US')}. Drive carefully.`); this.g.audio.play('menu', {}); requestSave('ticket');
  }
  handsUp(p, dt) {
    const c = p.c, on = (p.state === 'busted' && !p.entry && !this.pull.out) || (this.surrendering && (p.state === 'foot' || p.state === 'car')) ? 1 : 0; // (they also stay up while he is being arrested)
    this.upW = (this.upW || 0) + (on - (this.upW || 0)) * Math.min(1, dt * 9);
    if (this.upW < 0.02 || !c || c.ragdoll) return;
    this.poseHands(c, this.upW, p.state === 'car' ? 0.16 : 0.3);
  }
  poseHands(c, w, up) {
    const b = c.bones; if (!b.lup || !b.rup || !b.head) return;
    c.root.updateMatrixWorld(true);
    const h = b.head.getWorldPosition(_p), m = c.root.matrixWorld.elements, rx = -m[0], rz = -m[2], fx = m[8], fz = m[10];
    for (const s of [1, -1]) {
      const T = (this._ht ||= new THREE.Vector3()).set(h.x + rx * s * 0.3 + fx * 0.12, h.y + up * 0.6, h.z + rz * s * 0.3 + fz * 0.12), E = (this._he ||= new THREE.Vector3()).set(h.x + rx * s * 0.75, h.y - 0.55, h.z + rz * s * 0.75);
      if (s > 0) solveTwoBone(b.rup, b.rfore, b.rhand, T, E, w); else solveTwoBone(b.lup, b.lfore, b.lhand, T, E, w);
    }
  }

  // your car hit another one: it only counts when it was your doing
  carHit(v, other) {
    const mine = this.g.player.vehicle, o = v === mine ? other : v; if (!mine || !o || o === mine) return;
    const a = mine.lastVel || mine.velocity(), b = o.kinematic || !o.lastVel ? o.velocity() : o.lastVel, x = o.group.position.x - mine.group.position.x, z = o.group.position.z - mine.group.position.z, l = Math.hypot(x, z) || 1;
    const va = (a.x * x + a.z * z) / l, vb = -(b.x * x + b.z * z) / l; if (va < 3.5 || va < vb * 1.25) return;
    if (o.isPolice) { const u = this.units.find((q) => q.v === o); if (u ? !(u.pit > 0 || u.ps > 0) && !u.empty : this.patrol.cars.some((c) => c.v === o)) this.crime('ramcop', mine.group.position); }
    else if (o.ai || o.driver) this.crime('bump', mine.group.position);
  }

  // ---------------- cars taken ----------------
  taken(v, was) {
    if (was.unit) { // the crew does not come along for the ride
      const u = was.unit; if (!u.deployed && u.crew > 0 && !u.v.dead) for (const s of [1, -1].slice(0, u.crew)) { const D = v.doorWorld(s); this.spawnOfficer(D.x + (s > 0 ? 0.4 : 0), D.z, v.yaw()).catch(() => {}); }
      u.crew = 0; v.siren = false;
    }
    if (v.army && !v.hwMine) HWX.army.theft(v.T.tank ? 'tank' : v.type === 'mtruck' ? 'lorry' : 'vehicle');
    else if (!v.isPolice && !v.mission && !v.hwMine && !v.hwL) { const r = this.crime(was.driver ? 'carjack' : 'cartheft', v.group.position, v); if (r && was.driver && !r.done) this.law.victimCalls(r); }
    v.hwMine = true;
  }

  hwExit(e) {
    let t = this.g;
    for (let r of [...this.exits]) {
      let o = r.o,
        a = o.c,
        n = r.v;
      if (
        (r.t -= Math.abs(n.speed) > 1 && (r.w = (r.w || 0) + e) < 3 ? 0 : e) > 0 &&
        !n.dead &&
        !n.stowed &&
        this.wanted > 0 &&
        this.units.includes(o.unit)
      ) {
        let g = n.gripPoints();
        if (r.t < 0.34 && !r.door) r.door = n.door(r.s < 0 ? -1 : 1, 1.4) || 1; // the doors swing open, then they step out
        if (r.s < 0) {
          let Y = (n.model.seatY ?? 0.5) + 0.11,
            Z = (n.model.seatZ ?? 0) + 0.22,
            m = (k, s, y, z) => {
              let p = n.group.worldToLocal(g[k].clone()),
                w = n.model.steerPos.x;
              p.x = -(w + (p.x - w) * s);
              p.y = y;
              p.z = z;
              return n.group.localToWorld(p);
            },
            A = m('R', 0.6, Y, Z),
            B = m('L', 0.6, Y, Z),
            C = m('elbowR', 1, Y + 0.25, Z - 0.4),
            D = m('elbowL', 1, Y + 0.25, Z - 0.4);
          g.L = A;
          g.R = B;
          g.elbowL = C;
          g.elbowR = D;
        }
        a.drive = g;
        a.update(e, t.engine.camera.position);
        continue;
      }
      this.exits.splice(this.exits.indexOf(r), 1);
      a.root.removeFromParent();
      a.drive = null;
      if (this.wanted === 0 || n.stowed || n.dead || !this.units.includes(o.unit)) {
        a.dispose2();
        if (!o.unit.outN && !this.exits.some(q => q.o.unit === o.unit)) {
          o.unit.deployed = false; // nobody got out after all
        }
        continue;
      }
      a.stopGesture(0.35);
      let s = n.group.localToWorld(new THREE.Vector3(r.s * (n.T.W / 2 + 0.25), 0, (n.model.seatZ ?? 0) + 0.15));
      const down = t.physics.ray(s.x, n.group.position.y + 1, s.z, 0, -1, 0, 3, GROUPS.STATIC); // on a bridge the street is not at zero: they stood in the water below it
      o.pos.set(s.x, down ? n.group.position.y + 1 - down.toi : 0.05, s.z);
      o.y = o.pos.y;
      o.heading = n.yaw() + (r.s * Math.PI) / 2;
      o.speed = 1.2;
      o.setPose();
      t.engine.scene.add(a.root);
      t.peds.list.push(o);
      this.cops.push(o);
      n.crew.push(o);
      o.unit.outN = (o.unit.outN || 0) + 1;
    }
  }
}
