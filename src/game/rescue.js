// Ambulance and fire engine. They come because something happened: somebody lies dead near a road, a car burns. They drive there through the ordinary traffic, which makes room for them as it does
// for the police (giveway.js), down the middle of the road, slowly over red lights. At the place the crew gets out: two medics fetch the body with a stretcher, a fire fighter puts out the
// wreck. Then they drive off. Now and then one only passes by on its way to somewhere else. One at a time; whoever steals the car or shoots at the crew ends it.
// The vehicle is a car of the traffic with `car.ems` = the job J { kind, x, z, lane, s, field: metres still to go from every lane, st: 'go' | 'work' | 'home' }.
import * as THREE from 'three';
import { ROADTYPES } from '../world/citygen.js';
import { onWay, gapOn, ROUND } from './steering.js';

const LINES = [1.45, 0.75, 0, -0.75, 2.6], LEFT = [1.7, 2.2, 3.3, 0.8, 0, -0.6], RIGHT = [-1.7, -2.2, -3.3, -0.8, 0, 0.6], OUT = { s: 0, l: 0 };
const hyp = Math.hypot, near2 = (a, b) => (a.x - b.x) ** 2 + (a.z - b.z) ** 2;
export const CREW = { id: 'crew', pace: 1.45, gap: 0.8, near: 2, pull: 2.4, slow: [0.3, 0.5], wait: 99, hot: 0 };
const WATER = [[0.82, 0.9, 0.97, 0.42], [0.9, 0.95, 1, 0]], STEAM = [[0.85, 0.85, 0.86, 0.3], [0.9, 0.9, 0.9, 0]];
let stretcherGeo = null;

export class Rescue {
  constructor(T) { this.T = T; this.g = T.g; this.J = null; this.next = 60; this.passT = 100 + Math.random() * 90; this.lookT = 0; this.wait = null; this.V = new THREE.Vector3(); this.W = new THREE.Vector3(); }

  // ---------- the way there ----------
  laneBy(x, z, far = 16) { let best = null, bd = far; for (const l of this.T.lanes) { const s = (x - l.ax) * l.ux + (z - l.az) * l.uz; if (s < 0 || s > l.len || l.len < 40) continue; const d = Math.abs((x - l.ax) * l.uz - (z - l.az) * l.ux); if (d < bd) { bd = d; best = { l, s }; } } return best; }
  // metres to drive from the end of every lane to the goal: worked out once per job, backwards from the goal
  field(goal) {
    const F = new Map([[goal, 0]]), open = [goal]; this.ins ||= (() => { const m = new Map(); for (const c of this.T.conns) { if (!m.has(c.to)) m.set(c.to, []); m.get(c.to).push(c); } return m; })();
    while (open.length) { let k = 0; for (let i = 1; i < open.length; i++) if (F.get(open[i]) < F.get(open[k])) k = i; const l = open.splice(k, 1)[0], d = F.get(l) + l.len; if (d > 1400) continue; for (const c of this.ins.get(l) || []) { const n = d + c.len + (c.turn === 'left' ? 12 : c.turn === 'right' ? 30 : 0); if (n < (F.get(c.from) ?? 1e9)) { if (!F.has(c.from)) open.push(c.from); F.set(c.from, n); } } } return F;
  }
  turnFor(lane, J) { let best = null, bd = 1e9; for (const c of lane.outs) { const d = J.field.get(c.to); if (d !== undefined && d + c.to.len < bd) { bd = d + c.to.len; best = c; } } return best; }

  // sends a vehicle on its way: starts 130 to 330 metres of road away from the goal, where nobody looks
  send(kind, x, z, o = {}) {
    const T = this.T, g = this.g, G = this.laneBy(x, z); const type = o.type || (kind === 'fire' ? 'fireengine' : 'ambulance'); if (!G || this.J || x < -740 || !g.vehicles.ready(type)) return null; const me = g.player.renderPos, J = { kind, x, z, lane: G.l, s: Math.max(9, Math.min(G.l.len - 14, G.s - (kind === 'pass' ? 0 : 9))), st: 'go', t: 0, men: [], ...o }; J.field = this.field(G.l);
    const L = []; for (const l of T.lanes) { const d = J.field.get(l); if (d === undefined || l.len < 30 || (l.lanes > 1 && l.k)) continue; const s = l.len * (0.2 + 0.5 * Math.random()), way = l === G.l ? J.s - s : d + l.len - s, px = l.ax + l.ux * s, pz = l.az + l.uz * s, r = hyp(px - me.x, pz - me.z); if (way < 110 || way > 420 || r < 80 || r > 230 || T.hwSeen(px, pz, 1.5) || l.cars.some((c) => Math.abs(c.s - s) < 18)) continue; L.push({ l, s, way, px, pz }); }
    if (!L.length) return null; const S = L[Math.floor(Math.random() * L.length)], v = g.vehicles.spawn(type, S.px, 0, S.pz, S.l.yaw, { kinematic: true }), car = { v, path: S.l, s: S.s, speed: 10, who: CREW, aggr: 1.45, next: null, stopT: 0, cleared: false, blockedT: 0, hornT: 5, crashed: false, braking: false, ems: J };
    v.ai = car; v.siren = true; v.pushT = T.time; J.car = car; J.v = v; S.l.cars.push(car); S.l.cars.sort((a, b) => a.s - b.s); car.next = this.turnFor(S.l, J) || T.chooseNext(S.l, car); T.cars.push(car); this.J = J; return J;
  }

  // ---------- driving: called instead of giveWay() ----------
  drive(car, h) {
    const J = car.ems, T = this.T, P = car.path, R = ROADTYPES[(P.rd || P.from.rd).type], lane = P.kind === 'lane'; car.yt = 0; car.yr = 0; car.look = (car.look || 0) - h; if (J.st === 'work' || (J.st === 'home' && !J.loud)) { car.yo = J.st === 'work' ? -0.7 : 0; return; }
    if (car.look <= 0) { car.look = 0.3; this.pick(car, P, R, lane); }
    const goal = J.st === 'go' && lane && P === J.lane && J.s - car.s < 34; car.yo = goal ? (J.kind === 'pass' ? 0 : -0.7) : car.way1 || 0;
    if (car.speed < 0.4 && !goal) { if ((car.held = (car.held || 0) + h) > 1.6 && car.held % 2.4 < h) { T.backOff(car, 3.4, 1.8); car.far = 5; } } else if (car.speed > 2) car.held = 0; // boxed in: a car cannot step aside while it stands, so back a little and round it
  }
  // which line through the traffic: down the middle while somebody is ahead, else its own lane; but where it stands head to head with somebody, the line that lets it get furthest
  pick(car, P, R, lane) {
    const L = car.v.T.L / 2, W = car.v.T.W / 2, p = car.v.group.position, one = R.lanes < 2, mid = one ? 1.45 : P.k || (!lane && P.from.k) ? 1.7 : -1.7, B = this.boxes ||= []; let n = 0, ahead = false, near = 99;
    for (const c of this.T.cars) { if (c === car || !c.path) continue; const q = c.v.group.position; if ((q.x - p.x) ** 2 + (q.z - p.z) ** 2 > 3600) continue; const w = this.along(car, q.x, q.z); if (!w || Math.abs(w.l) > 7) continue; const y = c.hwY || 0, f = car.hwB || 0, k = Math.abs(Math.sin(y - f)), o = (B[n++] ||= { a: 0, l: 0, hl: 0, hw: 0 }); o.a = w.s; o.l = w.l; o.hl = (c.v.T.L * (1 - k) + c.v.T.W * k) / 2; o.hw = (c.v.T.W * (1 - k) + c.v.T.L * k) / 2; if (w.s > 0 && Math.abs(w.l) < 5.5) ahead = true; }
    if (ahead) car.mid = 3; else if (car.mid > 0) car.mid -= 0.3; const right = lane && car.next && car.next.turn === 'right' && P.stopS - car.s < 34, pref = car.mid > 0 && !right ? mid : 0; let best = -99;
    for (const y of one ? LINES : mid > 0 ? LEFT : RIGHT) { let far = 45; for (let i = 0; i < n; i++) { const o = B[i]; if (o.a + o.hl + L > -1 && Math.abs(o.l - y) < o.hw + W + (L > 3 ? 0.34 : 0.2)) far = Math.min(far, Math.max(0, o.a - o.hl - L)); } if (y > 1.8 && far < 45) far = Math.min(far, 14); const v = far - Math.abs(y - pref) * 3 - Math.abs(y - (car.way1 || 0)) * 1.5; if (v > best) { best = v; car.way1 = y; near = far; } }
    car.room = near;
  }
  beside(car, v) { const q = v.group.position, w = this.along(car, q.x, q.z), k = Math.abs(Math.sin((v.ai.hwY || 0) - (car.hwB || 0))); return !w || gapOn(car, car.yo || 0, w.s, w.l, (v.T.L * (1 - k) + v.T.W * k) / 2, (v.T.W * (1 - k) + v.T.L * k) / 2, ROUND) > 0.08; }
  along(car, x, z) { // metres ahead and to the left on the way it is going to take, over the next junction too
    let P = car.path, at = -car.s; for (let i = 0; i < 3 && P; i++) { const w = onWay(P, x, z), s = w.s, l = w.l, next = P.kind === 'lane' ? (P === car.path ? car.next : null) : P.to; if (s <= P.len || !next) { OUT.s = at + s; OUT.l = l; return OUT; } at += P.len; P = next; } return null;
  }

  // ---------- people ----------
  man(J, name, side, back, brain) {
    const g = this.g, v = J.v, D = this.at(v, side, back), T = this.T; return g.peds.spawnPed([name], (q) => { q.pos.set(D.x, 0, D.z); q.y = 0; q.heading = v.yaw(); q.onRoad = true; q.crossY = 0; q.ring = q.line = null; q.known = true; q.hwEv = 1; q.speed = 0; q.brain = (dt) => { q.crossY = q.pos.y > 0.5 ? undefined : 0; if (this.J !== J || J.off) { this.run(q); return; } brain(q, dt); }; q.onRemove = () => { const i = J.men.indexOf(q); if (i >= 0) J.men.splice(i, 1); }; q.onHurt = () => { J.off = 1; }; void T; }).then((q) => { if (q) { if (this.J !== J) this.run(q); else J.men.push(q); } return q; }).catch(() => null);
  }
  run(q) { q.brain = null; q.onRemove = q.onHurt = null; q.onRoad = false; q.crossY = undefined; q.c.stopGesture(0.3); this.g.peds.assignNearestRing(q); if (q.alive) q.flee(this.g.player.renderPos, 14); }
  at(v, l, b) { const p = v.group.position, f = v.forward(); return { x: p.x + f.z * l + f.x * b, z: p.z - f.x * l + f.z * b }; }
  goTo(q, dt, x, z, sp) { return this.T.tempers.walk(q, dt, x, z, sp); }

  medics(J) {
    const g = this.g, v = J.v, b = J.body, tail = () => this.at(v, 0, -v.T.L / 2 - 1); J.phase = 'come'; J.cot = this.cot(); const P = b.c.ragdoll && b.c.ragdoll.pelvisPos ? b.c.ragdoll.pelvisPos(new THREE.Vector3()) : b.pos.clone(); J.bx = P.x; J.bz = P.z;
    g.audio.play('door', { pos: v.group.position }); if (v.door) v.door(-1, 1.6);
    this.man(J, 'Delivery_Male_01', -v.T.W / 2 - 0.7, 0.9, (q, dt) => { // the first one kneels down beside the body
      if (J.phase === 'come') { const a = Math.atan2(q.pos.x - J.bx, q.pos.z - J.bz), left = this.goTo(q, dt, J.bx + Math.sin(a) * 0.75, J.bz + Math.cos(a) * 0.75, 3.4); if (left < 0.3) { J.phase = 'help'; J.t = 0; q.speed = 0; q.c.playGesture('m_crouch_idle', true, 0.45); } }
      else if (J.phase === 'help') { q.speed = 0; this.face(q, J.bx, J.bz, dt); if (J.t > 7 && J.ready) { q.c.stopGesture(0.4); J.phase = 'lift'; J.t = 0; } }
      else if (J.phase === 'lift') { q.speed = 0; if (J.t > 1) this.load(J); }
      else if (J.phase === 'back') { const E = tail(), left = this.goTo(q, dt, E.x, E.z, 1.7); J.lead = q; if (left < 0.5 || J.t > 25) this.gone(J); }
    });
    this.man(J, Math.random() < 0.5 ? 'Business_Female_01' : 'Delivery_Male_01', -v.T.W / 2 - 0.7, -0.6, (q, dt) => { // the second one brings the stretcher
      if (J.phase === 'come' || J.phase === 'help' || J.phase === 'lift') { const a = Math.atan2(v.group.position.x - J.bx, v.group.position.z - J.bz), left = this.goTo(q, dt, J.bx + Math.sin(a) * 1.9, J.bz + Math.cos(a) * 1.9, 2.2); this.push(J, q, 1.15); if (left < 0.4) { J.ready = 1; q.speed = 0; this.face(q, J.bx, J.bz, dt); } }
      else if (J.phase === 'back' && J.lead) { const a = J.lead, dx = a.pos.x - q.pos.x, dz = a.pos.z - q.pos.z, d = hyp(dx, dz) || 1; if (d > 2.5) q.steer(dt, a.pos.x - dx / d * 2.4, a.pos.z - dz / d * 2.4, 2, 9); else q.speed = 0; this.push(J, q, 1.15); }
    });
  }
  face(q, x, z, dt) { const want = Math.atan2(x - q.pos.x, z - q.pos.z); let d = want - q.heading; d = Math.atan2(Math.sin(d), Math.cos(d)); q.heading += d * Math.min(1, 6 * dt); }
  push(J, q, d) { const m = J.cot; if (!m) return; m.visible = true; m.position.set(q.pos.x + Math.sin(q.heading) * d, q.pos.y, q.pos.z + Math.cos(q.heading) * d); m.rotation.y = q.heading; }
  load(J) { const g = this.g, b = J.body; J.phase = 'back'; J.t = 0; if (J.cot) J.cot.userData.sheet.visible = true; if (b && g.peds.list.includes(b)) { b.hwSide = 0; g.peds.removePed(b); } J.body = null; if (!J.told && near2(g.player.renderPos, { x: J.bx, z: J.bz }) < 900) { J.told = 1; g.hud.notify(Math.random() < 0.3 ? '"We have a pulse! Go, go, go!"' : '"Another one. This town..."'); } }
  gone(J) { const g = this.g; for (const q of [...J.men]) { q.brain = null; q.onRemove = q.onHurt = null; g.peds.removePed(q); } J.men.length = 0; this.dropCot(J); g.audio.play('door_close', { pos: J.v.group.position }); this.home(J, true); }
  cot() {
    if (!stretcherGeo) { const box = (w, h, d, y, z, c) => { const G = new THREE.BoxGeometry(w, h, d); G.translate(0, y, z); const n = G.attributes.position.count, C = new Float32Array(n * 3); for (let i = 0; i < n; i++) C.set(c, i * 3); G.setAttribute('color', new THREE.BufferAttribute(C, 3)); return G; }, join = (L) => { let n = 0, m = 0; for (const q of L) { n += q.attributes.position.count; m += q.index.count; } const P = new Float32Array(n * 3), N = new Float32Array(n * 3), C = new Float32Array(n * 3), I = new Uint16Array(m); let a = 0, b = 0; for (const q of L) { P.set(q.attributes.position.array, a * 3); N.set(q.attributes.normal.array, a * 3); C.set(q.attributes.color.array, a * 3); for (let i = 0; i < q.index.count; i++) I[b + i] = q.index.array[i] + a; a += q.attributes.position.count; b += q.index.count; } const R = new THREE.BufferGeometry(); R.setAttribute('position', new THREE.BufferAttribute(P, 3)); R.setAttribute('normal', new THREE.BufferAttribute(N, 3)); R.setAttribute('color', new THREE.BufferAttribute(C, 3)); R.setIndex(new THREE.BufferAttribute(I, 1)); return R; };
      const steel = [0.35, 0.36, 0.38], or = [0.75, 0.24, 0.03], white = [0.78, 0.79, 0.8], L = [box(0.56, 0.08, 1.9, 0.72, 0, or)]; for (const x of [-0.27, 0.27]) { L.push(box(0.03, 0.03, 2.2, 0.68, 0, steel)); for (const z of [-0.7, 0.7]) L.push(box(0.03, 0.62, 0.03, 0.36, z, steel), box(0.05, 0.12, 0.12, 0.06, z, [0.03, 0.03, 0.03])); } stretcherGeo = { bed: join(L), sheet: join([box(0.5, 0.2, 1.1, 0.86, -0.2, white), box(0.3, 0.2, 0.26, 0.86, 0.62, white), box(0.36, 0.14, 0.4, 0.83, -0.82, white)]) }; }
    const M = (this.mat ||= (() => { const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.78, metalness: 0.05 }); this.g.world.setupMaterial(m); return m; })()), a = new THREE.Mesh(stretcherGeo.bed, M), s = new THREE.Mesh(stretcherGeo.sheet, M); a.castShadow = s.castShadow = true; a.receiveShadow = true; a.add(s); a.userData.sheet = s; s.visible = false; a.visible = false; this.g.engine.scene.add(a); return a;
  }
  dropCot(J) { if (J.cot) { J.cot.removeFromParent(); J.cot = null; } }

  fighters(J) {
    const g = this.g, v = J.v, w = J.wreck; g.audio.play('door', { pos: v.group.position }); if (v.door) v.door(-1, 1.6); J.phase = 'come'; J.out = 0;
    for (const k of [0, 1]) this.man(J, 'Construction_Male_02', (k ? 1 : -1) * (v.T.W / 2 + 0.7), 1, (q, dt) => {
      const p = w.group.position, a = Math.atan2(v.group.position.x - p.x, v.group.position.z - p.z) + (k ? 0.42 : -0.42), x = p.x + Math.sin(a) * 6.2, z = p.z + Math.cos(a) * 6.2; if (J.phase === 'come') { const left = this.goTo(q, dt, x, z, 3.2); if (left < 0.5 || J.t > 12) { q.wet = 1; } if (J.men.length && J.men.every((m) => m.wet)) { J.phase = 'spray'; J.t = 0; } }
      if (q.wet && J.phase !== 'home') { q.speed = 0; this.face(q, p.x, p.z, dt); q.c.aim = this.V.set(p.x, p.y + 0.6, p.z).clone(); q.c.aimW = Math.min(1, (q.c.aimW || 0) + dt * 3); if (J.phase === 'spray') this.jet(q, p, dt); }
      if (J.phase === 'home') { q.c.aimW = Math.max(0, (q.c.aimW || 0) - dt * 3); if (!q.c.aimW) q.c.aim = null; const D = this.at(v, (k ? 1 : -1) * (v.T.W / 2 + 0.6), 1); if (this.goTo(q, dt, D.x, D.z, 2.1) < 0.45 || J.t > 16) { q.brain = null; q.onRemove = q.onHurt = null; const i = J.men.indexOf(q); if (i >= 0) J.men.splice(i, 1); g.peds.removePed(q); g.audio.play('door_close', { pos: D }); if (!J.men.length) this.home(J, false); } }
    });
  }
  jet(q, p, dt) { // a stream of water from his hands to the wreck: it flies like water, and steams where it lands
    const S = this.g.fx.smoke, h = q.heading, sx = q.pos.x + Math.sin(h) * 0.8 - Math.cos(h) * 0.05, sz = q.pos.z + Math.cos(h) * 0.8 + Math.sin(h) * 0.05, sy = q.pos.y + 1.28, d = hyp(p.x - sx, p.z - sz) || 1, sp = 11.5, t = d / sp, vy = (p.y + 0.5 - sy) / t + 4.9 * t; q.jt = (q.jt || 0) + dt * 60; while (q.jt > 1) { q.jt -= 1; const r = () => (Math.random() - 0.5) * 0.9, k = Math.random() * 0.016; this.V.set(sx, sy, sz); this.W.set(((p.x - sx) / d) * sp + r(), vy + r() * 0.6, ((p.z - sz) / d) * sp + r()); this.V.addScaledVector(this.W, k); S.emit(this.V, this.W, t * 1.02, 0.05, 0.34, WATER[0], WATER[1], 0.02, 9.8); }
    if (Math.random() < dt * 9) { this.V.set(p.x + (Math.random() - 0.5) * 2.4, p.y + 0.7, p.z + (Math.random() - 0.5) * 2.4); this.W.set((Math.random() - 0.5) * 0.7, 1.3 + Math.random(), (Math.random() - 0.5) * 0.7); S.emit(this.V, this.W, 1.6 + Math.random(), 0.5, 2.4, STEAM[0], STEAM[1], 0.6, -0.4); } if (Math.random() < dt * 3) this.g.audio.play('stroke', { pos: p, vol: 0.8 });
  }

  // ---------- what happens at the place, and afterwards ----------
  arrive(J) {
    const g = this.g; J.st = 'work'; if (J.car.path.kind === 'lane') J.car.path.to.busy.delete(J.car); J.t = 0; const lean = g.engine.q.hwPh || !g.peds.spawnPed || g.peds.list.length > (g.engine.q.peds || 30) * 1.3; if (J.kind === 'medic') { if (lean || !J.body || !g.peds.list.includes(J.body)) J.idle = 9; else this.medics(J); } else if (J.kind === 'fire') { if (lean || !J.wreck || J.wreck.stowed) J.idle = 9; else this.fighters(J); }
  }
  home(J, loud) { J.st = 'home'; J.loud = loud; J.t = 0; const c = J.car, v = J.v; v.siren = !!loud; if (c) { c.next = this.T.chooseNext(c.path, c); c.aggr = loud ? 1.4 : 0.95; } }
  end(J, run) { if (this.J !== J) return; this.J = null; this.next = this.T.time + 45; J.off = 1; if (J.body && J.body.hwSide === 2) J.body.hwSide = 0; this.dropCot(J); for (const q of [...J.men]) this.run(q); void run; { const c = J.car; if (c && c.path && c.path.kind === 'lane' && !c.cleared) c.path.to.busy.delete(c); } if (J.v && !J.v.driver) J.v.siren = false; /* rammed or adopted by the traffic: no siren either */ if (J.v && J.v.ai === J.car && J.car) J.car.ems = null; }

  tick(dt) {
    const T = this.T, g = this.g, J = this.J, now = T.time, me = g.player.renderPos;
    if (J) {
      J.t += dt; const v = J.v, c = J.car; if (v.stowed || v.ai !== c || c.crashed || v.driver || v.dead) return this.end(J); if (J.off) { this.end(J); c.hwPan = 14; return; } // stolen, rammed, burnt; or the crew ran away
      if (J.wreck && !J.wreck.stowed && J.st !== 'home' && !J.wet && J.wreck.dead) J.wreck.deadT = Math.min(J.wreck.deadT || 0, 10); // it burns until somebody puts it out
      const d = near2(v.group.position, me); if (d > 330 * 330 || (J.st === 'home' && d > 130 * 130 && !T.hwSeen(v.group.position.x, v.group.position.z, 1.5)) || J.t > (J.st === 'go' ? 75 : 70)) { this.end(J); if (d > 110 * 110 && !T.hwSeen(v.group.position.x, v.group.position.z, 1.5)) { T.removeCar(c); v.ai = null; g.vehicles.remove(v); } return; }
      if (J.st === 'go') { if (J.kind === 'pass') { if (c.path === J.lane && J.s - c.s < 14) this.home(J, true); } else if (c.path === J.lane && c.speed < 0.3 && (J.s - c.s < 3 || (J.s - c.s < 34 && (J.near = (J.near || 0) + dt) > 2.5))) this.arrive(J); /* (a queue in front of the fire: the crew walks the rest) */ }
      else if (J.st === 'work') { if (J.idle && (J.idle -= dt) <= 0) { if (J.kind === 'fire') this.wetDown(J); else if (J.body) this.load(J); this.home(J, J.kind === 'medic'); } if (J.kind === 'fire' && J.phase === 'spray' && J.t > 8.5) { this.wetDown(J); J.phase = 'home'; J.t = 0; } if (T.time - T.tempers.fearAt < 1.5 && J.men.length) J.off = 1; }
      return;
    }
    if ((this.lookT -= dt) > 0) return; this.lookT = 1; const p = g.player, busy = (g.missions && g.missions.active) || (g.police.wanted || 0) > 3 || p.state === 'dead' || g.state !== 'play' || (globalThis.HWX && globalThis.HWX.interiors && globalThis.HWX.interiors.zone) || me.x < -700 || !g.vehicles.ready; if (busy) return;
    if (this.wait) { const W = this.wait; if (W.wreck && !W.wreck.stowed && W.wreck.dead) W.wreck.deadT = Math.min(W.wreck.deadT || 0, 10); if (now < W.at) return; this.wait = null; if (W.body && !g.peds.list.includes(W.body)) return; if (W.wreck && (W.wreck.stowed || !this.g.vehicles.list.includes(W.wreck))) return; const q = W.body ? W.body.pos : W.wreck.group.position; if (near2(q, me) > 190 * 190) return; const N = this.send(W.kind, q.x, q.z, { body: W.body, wreck: W.wreck }); if (N) { if (W.body) W.body.hwSide = 2; } else if ((W.n = (W.n || 0) + 1) < 8) { W.at = now + 2.5; this.wait = W; } return; }
    if (now > this.next) {
      for (const v of g.vehicles.list) if (v.dead && !v.stowed && (v.deadT || 0) < 12 && !v.saw && near2(v.group.position, me) < 120 * 120 && this.laneBy(v.group.position.x, v.group.position.z, 12)) { v.saw = 1; this.wait = { kind: 'fire', wreck: v, at: now + 9 + Math.random() * 7 }; return; }
      for (const q of g.peds.list) if (!q.alive && !q.hwSide && !q.saw && q.deadT > 2 && q.deadT < 60 && near2(q.pos, me) < 110 * 110 && q.pos.y < 1 && this.laneBy(q.pos.x, q.pos.z, 11)) { q.saw = 1; this.wait = { kind: 'medic', body: q, at: now + 8 + Math.random() * 8 }; return; }
    }
    if ((this.passT -= 1) <= 0) { this.passT = 170 + Math.random() * 160; const a = Math.random() * 6.28, r = 60 + Math.random() * 80; this.send('pass', me.x + Math.cos(a) * r, me.z + Math.sin(a) * r, { type: Math.random() < 0.6 ? 'ambulance' : 'fireengine' }); } // on its way to somebody else
  }
  wetDown(J) { const w = J.wreck; J.wet = 1; if (!w || w.stowed) return; if (w.dead) w.deadT = 51; else { w.health = Math.max(w.health, 180); w.burnT = 0; w.hwFz = 0; } if (!J.told && near2(this.g.player.renderPos, w.group.position) < 1200) { J.told = 1; this.g.hud.notify(Math.random() < 0.5 ? '"That is the third one today."' : '"Fire is out. Who drives like this?"'); } }
}
