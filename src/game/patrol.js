import * as THREE from 'three';
import { districtOf } from '../world/citygen.js';
import { HWX } from '../core/hooks.js';
import { lerp } from '../core/utils.js';

// Police in everyday life: now and then a cruiser in the traffic and an officer or two on foot. They are eyes and ears,
// and the first to answer when something happens nearby.
const BUSY = { downtown: 0.6, midtown: 0.5, collins: 0.5, deco: 0.65, havana: 0.45, beach: 0.3, park: 0.3, residential: 0.15 };
const flat = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

// put a character on a car seat (side 1 = driver, -1 = passenger)
export function seat(c, v, side = 1) {
  c.sit(); v.group.add(c.root); c.root.position.set(0, 0, 0); c.root.rotation.set(0, 0, 0); c.heading = 0;
  c.root.updateMatrixWorld(true); c.mixer.update(0); c.model.updateMatrixWorld(true);
  const q = c.root.worldToLocal(c.bones.pelvis.getWorldPosition(new THREE.Vector3()));
  c.root.position.set(side * (v.model.seatX ?? 0.38) - q.x, (v.model.seatY ?? Math.min((v.T.belt || 0.8) - 0.22, (v.T.H || 9) - 1)) - q.y, (v.model.seatZ ?? 0) - q.z);
}

export class Patrol {
  constructor(police) { this.P = police; this.g = police.g; this.cars = []; this.off = false; this.rollT = 4; this.trT = 0; this.wantCar = 0; this.wantBeat = 0; this.crew = []; this.crewT = 0; }
  get lean() { return !!this.g.engine.q.hwPh || this.g.engine.qualityName === 'low'; }

  tick(dt) {
    const g = this.g, P = this.P, p = g.player;
    this.seats(dt);
    if (P.wanted) { for (const c of [...this.cars]) if (!c.v.dead && (c.sees || flat(c.v.group.position, P.lastKnown) < 150) && P.liveUnits() < P.response.cars + 1) this.join(c); return; }
    if (this.off || g.state !== 'play' || (p.state !== 'foot' && p.state !== 'car') || (HWX.interiors && HWX.interiors.zone) || p.renderPos.x < -795) return;
    if ((this.rollT -= dt) <= 0) {
      const b = p.renderPos.x > 430 ? BUSY.beach : BUSY[districtOf(p.renderPos.x, p.renderPos.z)] ?? 0.3, busy = g.missions && g.missions.active ? 0 : b;
      this.rollT = 40 + Math.random() * 35; this.wantCar = Math.random() < (busy ? 0.25 + busy * 0.55 : 0) ? 1 : 0; this.wantBeat = !this.lean && Math.random() < busy ? (Math.random() < 0.35 ? 2 : 1) : 0;
    }
    if ((this.trT -= dt) > 0) return;
    this.trT = 0.6;
    if (this.wantCar && this.cars.length < 1) this.addCar();
    if (this.wantBeat && !this.busy && P.cops.filter((c) => c.beat && c.alive).length < this.wantBeat) this.addBeat();
  }

  // a cruiser that drives along with the traffic
  addCar() {
    const g = this.g, T = g.traffic, me = g.player.renderPos, L = T.hwNear(me);
    for (let k = 0; k < 8; k++) {
      const l = L[Math.floor(Math.random() * L.length)], s = l.len * (0.15 + Math.random() * 0.6), x = l.ax + l.ux * s, z = l.az + l.uz * s, d = Math.hypot(x - me.x, z - me.z);
      if (d < 75 || d > 200 || T.hwSeen(x, z, 1.2) || l.cars.some((c) => Math.abs(c.s - s) < 16)) continue;
      const v = g.vehicles.spawn('police', x, 0, z, l.yaw, { kinematic: true });
      const car = { v, path: l, s, speed: l.limit * 0.6, aggr: 0.92, next: null, stopT: 0, cleared: false, blockedT: 0, hornT: 0, crashed: false, braking: false, cop: 1 };
      v.ai = car; l.cars.push(car); l.cars.sort((a, b) => a.s - b.s); car.next = T.chooseNext(l); T.cars.push(car);
      const c = { v, car, crew: 2, sees: false }; this.cars.push(c); return c;
    }
    return null;
  }
  // a cruiser that stands somewhere with its crew inside
  placeCar(x, z, yaw) { const v = this.g.vehicles.spawn('police', x, 0.05, z, yaw, {}); v.police = true; v.brake = 1; const c = { v, car: null, crew: 2, sees: false }; this.cars.push(c); return c; }

  // an officer walking round a block
  async addBeat() {
    const g = this.g, me = g.player.renderPos, B = g.city.blocks.filter((b) => Math.hypot(b.cx - me.x, b.cz - me.z) < 150);
    for (let k = 0; k < 10 && B.length; k++) {
      const b = B[Math.floor(Math.random() * B.length)], o = 2.3, ci = Math.floor(Math.random() * 4), dir = Math.random() < 0.5 ? 1 : -1, C = (i) => [i === 0 || i === 3 ? b.x0 + o : b.x1 - o, i < 2 ? b.z0 + o : b.z1 - o];
      const a = C(ci), n = C((ci + dir + 4) % 4), f = Math.random(), x = lerp(a[0], n[0], f), z = lerp(a[1], n[1], f), d = Math.hypot(x - me.x, z - me.z);
      if (d < 38 || d > 105 || g.traffic.hwSeen(x, z, 1.2)) continue;
      this.busy = 1;
      try { const cop = await this.P.spawnOfficer(x, z, Math.atan2(n[0] - a[0], n[1] - a[1])); if (cop) { cop.beat = 1; cop.ring = { b, o, ci: (ci + dir + 4) % 4, dir }; } } finally { this.busy = 0; }
      return;
    }
  }

  // answer a call: patrols close by join in
  respond(pos) { let n = 0; for (const c of [...this.cars]) if (!c.v.dead && flat(c.v.group.position, pos) < 190) { this.join(c); n++; } return n; }
  join(c) {
    const v = c.v, i = this.cars.indexOf(c); if (i < 0) return null;
    this.cars.splice(i, 1);
    if (c.car) { this.g.traffic.removeCar(c.car); v.ai = null; v.makeDynamic(); }
    v.police = true; v.siren = true; v.parked = false; v.brake = 0; v.body.wakeUp();
    const u = this.P.makeUnit(v); u.crew = c.crew; u.wasPatrol = 1; return u;
  }
  forget(v) { const i = this.cars.findIndex((c) => c.v === v); if (i >= 0) this.cars.splice(i, 1); this.unseat(v); }
  clear() { for (const c of [...this.cars]) { if (c.car) { this.g.traffic.removeCar(c.car); c.v.ai = null; } c.v.police = false; this.g.vehicles.remove(c.v); } this.cars.length = 0; for (const c of [...this.P.cops]) if (c.beat) this.g.peds.removePed(c); }

  // visible officers in the nearest cruisers, so police cars are never empty up close
  unseat(v) { for (const d of this.crew) if (d.v === v) { d.c.root.removeFromParent(); d.c.drive = null; d.v = null; } }
  seats(dt) {
    const P = this.P;
    if (this.lean) return;
    if ((this.crewT -= dt) <= 0) {
      this.crewT = 0.5;
      const o = this.g.engine.camera.position, L = [...this.cars, ...P.units].filter((u) => !u.deployed && !u.empty && !u.v.dead && !u.v.stowed && !u.v.driver && u.v.group.position.distanceTo(o) < 48).sort((a, b) => a.v.group.position.distanceToSquared(o) - b.v.group.position.distanceToSquared(o)).slice(0, 2);
      if (L.length && !this.crew.length && !this.crewL) { this.crewL = 1; (async () => { for (const n of ['Police_Male_03', 'Police_Male_06']) { const c = await this.g.lib.spawn(n); c.sit(); this.crew.push({ c, v: null }); } })().catch(() => {}); }
      for (const d of this.crew) if (d.v && !L.some((u) => u.v === d.v)) this.unseat(d.v);
      for (const u of L) if (!this.crew.some((d) => d.v === u.v)) { const d = this.crew.find((e) => !e.v); if (d) { d.v = u.v; seat(d.c, u.v); } }
    }
    for (const d of this.crew) if (d.v) { d.c.drive = d.v.gripPoints(); d.c.update(dt, this.g.engine.camera.position); }
  }
}
