// Planes: the Gull 200 (easy two-seat tourer) and the Kestrel S2 (stunt plane). How they fly is in flight-model.js, how they look in
// aircraft-shape.js, instruments in flight-hud.js. This file puts them into the game: ground, damage, pilot, controls, cameras, hints, sound.
import * as THREE from 'three';
import { taxiStart, taxiHelp } from './taxi-help.js';
import { HWX } from '../core/hooks.js';
import { GROUPS, membership } from '../world/physics.js';
import { hwPh } from '../core/vendor-hooks.js';
import { hwCS } from '../core/camshake.js';
import { MAP } from '../world/citygen.js';
import { FlightModel, GULL, KESTREL, LUMEN, PELICAN, RAZOR, flightMath } from './flight-model.js';
import { steerPlane, newSteer } from './flight-steer.js';
import { landingHelp, newHelp } from './landing-help.js';
import { chaseHelp, prey } from './chase-help.js';
import { coatOf } from './jet-paint.js';
import { buildAircraft } from './aircraft-shape.js';
import './aircraft-big.js';
import './aircraft-fighter.js';
import { JETS, STRIP } from '../world/fort.js';
import { Board, FlightHud } from './flight-hud.js';
import { Glow, Vapour } from './flight-fx.js';
import { PropVoice, JetVoice, chirp, starter, beep } from './flight-audio.js';
import { day, flightMats, boardMat, paintMat } from './flight-kit.js';
import './parachute.js';

const { clamp, lerp, damp, sstep, wrap, D2R, PI } = flightMath, V = () => new THREE.Vector3(), R2D = 180 / PI;
const UP = new THREE.Vector3(0, 1, 0), _a = V(), _b = V(), _c = V(), _d = V(), _e = V(), _f = V(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _E = new THREE.Euler(0, 0, 0, 'YXZ');
// how far out the aircraft may go before it is turned round
const EDGE = { x0: -2800, x1: 2000, z0: -2300, z1: 2300, cx: -350, cz: 0 };

// ---------------------------------------------------------------- how it looks
const KITS = new Map();
function kit(g, id) {
  if (KITS.has(id)) return KITS.get(id); const lean = hwPh() || g.engine.qualityName === 'low', A = buildAircraft(id, { lean, tex: lean ? 0.5 : 1 }), paint = paintMat(g, A.canvas, lean);
  const board = new Board(A.panel.kind), k = { A, paint, board, dial: boardMat(g, board) }; A.canvas = null; KITS.set(id, k); return k;
}
class Look {
  constructor(g, id) {
    this.g = g; const k = (this.kit = kit(g, id)), A = (this.A = k.A), M = flightMats(g), root = (this.root = new THREE.Group()), near = (this.near = new THREE.Group()), cg = A.cg; root.add(near); root.rotation.order = 'YXZ';
    const mk = (geo, mat, at, par = near) => { const m = new THREE.Mesh(geo, mat); m.receiveShadow = true; if (at) m.position.set(at[0] - cg[0], at[1] - cg[1], at[2] - cg[2]); par.add(m); return m; };
    mk(A.body, k.paint); mk(A.cabin, M.cabin); this.ctl = A.ctl.map((c) => ({ c, m: mk(c.geo, k.paint, c.at) })); this.gear = A.gear.map((c) => { const m = mk(c.geo, k.paint, c.at); return { c, m, y: m.position.y }; }); this.props = (A.hubs || [A.hub]).map((h) => mk(A.prop, k.paint, h)); if (A.stairs) this.stairs = mk(A.stairs, k.paint); this.yokes = A.yoke.at.map((a) => { const m = mk(A.yoke.geo, M.cabin, a); return { m, p: m.position.clone() }; }); this.lever = mk(A.lever.geo, M.cabin, A.lever.at); mk(A.panel.geo, k.dial);
    if (A.glass) { const gl = mk(A.glass, M.glass); gl.renderOrder = 2; } if (A.stores) this.stores = A.stores.map((s) => mk(s.geo, k.paint, s.at)); if (A.burner) this.flame = new Flame(root, this.at(A.burner, V())); this.airM = M.air.clone(); this.discs = !A.disc ? [] : (A.hubs || [A.hub]).map((h) => { const m = mk(A.disc, this.airM, h); m.renderOrder = 3; m.receiveShadow = false; m.visible = false; return m; }); this.up = 0;
    // the simple version: seen from far away, and the only one that throws shadows (layer 1 = shadow cameras only)
    this.far = new THREE.Mesh(A.far, k.paint); this.far.castShadow = this.far.receiveShadow = true; root.add(this.far); if (A.farLegs) { this.farLegs = new THREE.Mesh(A.farLegs, k.paint); this.farLegs.castShadow = true; root.add(this.farLegs); }
    const L = []; for (const [p, c] of A.lamps) L.push([p[0], p[1], p[2], ...c, 0.1]); for (const p of A.strobes) L.push([...p, 0, 0, 0, 0.3]); L.push([...A.landing, 0, 0, 0, 0.42, [0, -0.06, 1, 5]]); this.lamps = new Glow(L.map((l) => [l[0] - cg[0], l[1] - cg[1], l[2] - cg[2], ...l.slice(3)])); this.lamps.pts.frustumCulled = false; root.add(this.lamps.pts); this.nS = A.strobes.length; this.nL = A.lamps.length; this.a = 0; this.t = Math.random() * 3; this.boardT = 0; this.isNear = null; this.level(false);
  }
  // another colour over the same paint, or another painted picture (features/jet-paint.js). null = as it left the factory
  wear(m) { const old = this.coat || this.kit.paint, now = m || this.kit.paint; this.coat = m || null; if (old !== now) this.root.traverse((o) => { if (o.material === old) o.material = now; }); }
  at(p, out) { const c = this.A.cg; return out.set(p[0] - c[0], p[1] - c[1], p[2] - c[2]); }
  world(p, out) { return this.root.localToWorld(this.at(p, out)); }
  level(near) { if (near === this.isNear) return; this.isNear = near; this.near.visible = near; this.far.layers.set(near ? 1 : 0); if (this.farLegs) this.farLegs.layers.set(near ? 1 : 0); }
  burn(on) { this.burnt = on; this.far.material = on ? flightMats(this.g).wreck : this.coat || this.kit.paint; if (this.farLegs) this.farLegs.visible = !on; if (on) this.level(false); this.lamps.pts.visible = !on; }
  pose(p, dt, mine) {
    const g = this.g, cam = g.engine.camera.position, d2 = cam.distanceToSquared(this.root.position), s = p.surf, n = g.sky.night; this.root.visible = d2 < 4e6; if (!this.root.visible) return; const far = p.bot && !hwPh() ? 2.2 : 1; /* (the ones he fights are looked at from farther away) */ if (!this.burnt) this.level(mine || d2 < (this.isNear ? 14400 : 11000) * far);
    // lights: red and green at the tips, white behind, white flashes, a beam in front at night
    if (!this.burnt) { this.t += dt; const L = this.lamps, on = p.engineOn, f = on && (this.t % 1.15 < 0.05 || (this.t % 1.15 > 0.12 && this.t % 1.15 < 0.17)) ? 3.4 : 0; for (let i = 0; i < this.nS; i++) L.colour(this.nL + i, f, f, f); const b = on && (n > 0.25 || g.sky.lum < 0.12) ? 4 : 0; L.colour(this.nL + this.nS, b, b * 0.94, b * 0.8); L.pts.visible = on || n > 0.3; if (L.pts.visible) L.set(g.engine, lerp(0.55, 1.5, n)); }
    if (p.S.fold) { const want = p.mode === 'air' && p.airT > 1.4 && p.agl > 7 && !p.crashed && !(p.power < 0.62 && p.agl < 150 && p.surf.flap > 0.5) ? 1 : 0; this.up = clamp(this.up + (want ? dt : -dt) / 2.2, 0, 1); if (this.farLegs) this.farLegs.visible = !this.burnt && this.up < 0.5; } if (this.stairs) this.stairs.visible = p.mode === 'park' || (p.mode === 'ground' && !p.pilot && !p.engineOn && p.vel.lengthSq() < 0.1);
    if (this.flame) this.flame.set(p.power, dt, p.engineOn && !this.burnt && d2 < 1e6); if (this.stores) this.stores.forEach((m, i) => { m.visible = i < (p.arms ?? 4); });
    if (!this.isNear) return;
    for (const { c, m } of this.ctl) m.quaternion.setFromAxisAngle(c.axis, c.kind === 'ail' ? -s.ail * c.side * 0.38 : c.kind === 'flap' ? -s.flap * 0.62 : c.kind === 'elev' ? s.el * 0.42 : -s.rud * 0.45);
    this.gear.forEach(({ c, m, y }, i) => { const e = p.gear[i], dy = clamp(e.comp - e.rest, -e.rest, 0.2) + (e.bent ? 0.3 : 0); if (c.fold) { m.visible = this.up < 0.985; const f = sstep(0, 1, this.up); if (c.fold === 'in') m.rotation.z = c.side * f * 1.5; else m.rotation.x = f * 1.55; } if (c.kind === 'leg') m.rotation.z = (c.side * dy) / c.arm; else if (c.kind === 'post') m.position.y = y + dy + sstep(0.3, 1, this.up) * 0.12; else if (c.kind === 'oleo') { m.position.y = y + dy; m.rotation.y = p.steer; if (e.bent) m.rotation.x = 0.5; } else { m.rotation.x = dy / c.arm; m.rotation.y = p.steer * 0.8; } });
    const st = p.st, stick = this.A.yoke.kind === 'stick'; for (const { m, p: q } of this.yokes) if (stick) { m.rotation.set(-st.el * 0.26, 0, st.ail * 0.3); _a.set(0, -0.36, 0.05); _b.copy(_a).applyEuler(m.rotation); m.position.copy(q).add(_a).sub(_b); } else { m.rotation.z = st.ail * 0.95 + s.ail * 0.2; m.position.z = q.z - st.el * 0.06; } this.lever.rotation.x = (p.ctl.thr - 0.45) * 0.85;
    // propeller: real blades when slow, a shimmering disc when fast
    const r = p.rpm; this.a = (this.a + (r / 60) * 2 * PI * dt) % (2 * PI); const f = this.A.jet ? 0 : sstep(380, 1250, r); this.props.forEach((m, i) => { m.rotation.z = (r < 900 || this.A.jet ? this.a : this.t * 5) * (i && !this.A.jet ? -1 : 1); }); this.discs.forEach((m, i) => { m.visible = f > 0.02; m.rotation.z = this.t * (i ? 2.6 : -2.6); }); this.airM.opacity = f * lerp(0.75, 1, p.power); this.airM.color.setScalar(day(g)); this.blur(f);
    this.boardT -= dt; if (mine && this.boardT <= 0) { const v = g.cam.carMode === 2; this.boardT = v ? 0.05 : 0.3; if (this.kit.board.draw(p.reading())) this.kit.dial.map.needsUpdate = true; this.kit.dial.emissiveIntensity = lerp(0.16, 0.5, n); }
  }
  // fast propellers: the blades melt into the disc, the spinner stays
  blur(f) {
    const v = f < 0.85; for (const m of this.props) if (m.visible !== v) m.visible = v;
    if (!v && !this.spins) { const G = this.A.prop, i = G.index, k = this.A.spin || (this.A.spin = (() => { const P = G.attributes.position, S = new THREE.BufferGeometry(); for (const n of ['position', 'normal', 'uv']) S.setAttribute(n, G.attributes[n]); const I = []; for (let t = 0; t < i.count; t += 3) { let q = 0; for (let e = 0; e < 3; e++) { const j = i.getX(t + e); q = Math.max(q, Math.hypot(P.getX(j), P.getY(j))); } if (q < 0.26) I.push(i.getX(t), i.getX(t + 1), i.getX(t + 2)); } S.setIndex(I); return S; })()); this.spins = this.props.map((m) => { const e = new THREE.Mesh(k, this.coat || this.kit.paint); e.position.copy(m.position); this.near.add(e); return e; }); }
    if (this.spins) for (const m of this.spins) m.visible = !v;
  }
}

// the fire behind a fighter: a short blue-white cone on dry thrust, a long orange one with bright knots when the afterburner is lit
let FL = null;
class Flame {
  constructor(root, at) {
    if (!FL) { const P = [], C = [], I = [], S = 14, Z = [0, 0.08, 0.2, 0.34, 0.5, 0.68, 0.85, 1], rad = [0.8, 0.98, 0.86, 0.98, 0.72, 0.62, 0.36, 0.02], a = [0.75, 0.62, 0.5, 0.44, 0.3, 0.2, 0.1, 0], c = [[0.75, 0.85, 1.6], [0.9, 0.8, 1.2], [1.5, 0.8, 0.5], [1.5, 0.72, 0.36], [1.5, 0.6, 0.24], [1.4, 0.5, 0.18], [1.2, 0.4, 0.14], [1, 0.3, 0.1]]; const shell = (k, w, m) => { const b = P.length / 3; for (let i = 0; i < Z.length; i++) for (let j = 0; j <= S; j++) { const t = (j / S) * 2 * PI; P.push(Math.cos(t) * rad[i] * k, Math.sin(t) * rad[i] * k, -Z[i] * w); C.push(c[i][0] * m, c[i][1] * m, c[i][2] * m, a[i]); } for (let i = 0; i < Z.length - 1; i++) for (let j = 0; j < S; j++) { const q = b + i * (S + 1) + j; I.push(q, q + 1, q + S + 2, q, q + S + 2, q + S + 1); } }; shell(1, 1, 1.4); shell(0.55, 0.62, 3.2); const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 4)); g.setIndex(I); FL = { g, m: new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false }) }; }
    this.m = new THREE.Mesh(FL.g, FL.m.clone()); this.m.position.copy(at); this.m.renderOrder = 4; this.m.visible = false; root.add(this.m); this.k = 0;
  }
  set(power, dt, on) { const want = on ? (power > 0.86 ? 1 : power * 0.3) : 0; this.k = damp(this.k, want, want > this.k ? 6 : 9, dt); const k = this.k, m = this.m; m.visible = k > 0.03; if (!m.visible) return; const f = 0.9 + Math.random() * 0.2, w = lerp(0.4, 0.47, k); m.scale.set(w, w, (0.5 + 4.4 * k * k) * f); m.material.color.setScalar(0.25 + 1.5 * k); }
}

// ---------------------------------------------------------------- one plane in the world
const SEE = membership(GROUPS.DEBRIS, GROUPS.STATIC);
class Plane extends FlightModel {
  constructor(g, spec, spot) {
    super(spec); this.g = g; this.spot = spot; this.look = new Look(g, spec.id); this.parts = { root: this.look.root }; g.engine.scene.add(this.look.root); this.pPos = V(); this.pQ = new THREE.Quaternion(); this.health = 100; this.pilot = null; this.mode = 'park'; this.rpm = 0; this.deadT = this.idleT = this.collOffT = this.bumpT = this.startT = 0; this.gr = { yaw: 0 };
    const ph = g.physics, R = ph.R, cg = this.look.A.cg; this.body = ph.world.createRigidBody(R.RigidBodyDesc.kinematicPositionBased());
    this.cols = this.look.A.cols.map(([hx, hy, hz, x, y, z]) => ph.world.createCollider(R.ColliderDesc.cuboid(hx, hy, hz).setTranslation(x - cg[0], y - cg[1], z - cg[2]).setFriction(0.6).setCollisionGroups(membership(GROUPS.STATIC, 65535)), this.body)); this.reset();
  }
  // back to its parking place, repaired
  reset() {
    const s = this.spot; if (this.pilot) this.ejectPilot(false); this.calm(); this.mode = 'park'; this.dead = this.crashed = this.engineOn = this.onFire = false; this.bot = null; this.mine = false; this.hwArmy = this.hwDown = 0; this.arms = undefined; this.tough = 1; this.look.wear(null); this.look.root.scale.setScalar(1); this.health = 100; this.engineK = 1; this.rpm = this.deadT = this.idleT = this.startT = 0; Object.assign(this.ctl, { thr: 0, el: 0, ail: 0, rud: 0, brake: 0 }); this.vel.set(0, 0, 0); this.aim = null; this.helps = true; for (const e of this.gear) { e.bent = false; e.comp = e.rest; }
    this.look.burn(false); this.look.root.visible = true; this.place(s.x, s.y == null ? this.groundAt(s.x, s.z, 40).y : s.y, s.z, s.yaw); for (const c of this.cols) c.setEnabled(true);
  }
  wear(coat) { this.look.wear(coat ? coatOf(this.g, this.look.kit, coat) : null); }
  // stand on the ground at a spot
  place(x, y, z, yaw) { this.gr.yaw = yaw; const S = this.S, th = S.tail ? 8.2 * D2R : 0; this.q.setFromEuler(_E.set(-th, yaw, 0)); _a.set(0, S.gear[0].p[1], S.gear[0].p[2]).applyQuaternion(this.q); this.pos.set(x, y - _a.y, z); this.pPos.copy(this.pos); this.pQ.copy(this.q); this.syncBody(true); this.render(1); }
  // already flying (tests, set pieces): forget the ground
  airborne() { const t = this.ctl.thr; this.calm(); this.mode = 'air'; this.airT = 9; this.power = t; this.startT = 0; this.engineOn = true; if (this.pilot) { CS.on = false; Object.assign(LH, newHelp()); } /* (only his own plane: every fighter that comes starts here too) */ }
  // already flying at a place of your choice, level (cheats)
  launch(x, y, z, yaw, v, thr) { this.pos.set(x, y, z); this.q.setFromAxisAngle(UP, yaw); this.vel.set(Math.sin(yaw) * v, 0, Math.cos(yaw) * v); this.pPos.copy(this.pos); this.pQ.copy(this.q); this.ctl.thr = thr; this.airborne(); this.syncBody(true); this.render(1); }
  syncBody(now) { const b = this.body; if (now) { b.setTranslation(this.pos, true); b.setRotation(this.q, true); } b.setNextKinematicTranslation(this.pos); b.setNextKinematicRotation(this.q); }
  ray(x, y, z, dx, dy, dz, max) { const ph = this.g.physics, h = ph.world.castRayAndGetNormal(new ph.R.Ray({ x, y, z }, { x: dx, y: dy, z: dz }), max, true, undefined, SEE, undefined, this.body); if (!h) return null; const u = ph.handles.get(h.collider.handle); return { t: h.timeOfImpact, nx: h.normal.x, ny: h.normal.y, nz: h.normal.z, kind: u && u.kind }; }
  groundAt(x, z, fromY) {
    const h = this.ray(x, fromY, z, 0, -1, 0, fromY + 40); let y = h ? fromY - h.t : -60, water = false; const W = HWX.water, sy = MAP.seaY; if (W && W.isWater && W.isWater(x, z)) { const s = W.surfaceY(x, z); if (Number.isFinite(s) && s > y) { y = s; water = true; } } if (!water && y < sy - 0.05) { y = sy; water = true; }
    const flat = water || !h || h.ny < 0.2; return { y, nx: flat ? 0 : h.nx, ny: flat ? 1 : h.ny, nz: flat ? 0 : h.nz, water, rough: !water && !!(HWX.airport && HWX.airport.grass && HWX.airport.grass(x, z)) };
  }
  local(p, out) { return out.set(p[0], p[1], p[2]).applyQuaternion(this.q).add(this.pos); }
  // fixed step, called for every physics step
  step(dt) {
    if (this.mode === 'park') return; this.pPos.copy(this.pos); this.pQ.copy(this.q); if (this.mode === 'dead') return this.wreckStep(dt); if (this.bot && this.bot.step && this.mode === 'air') return this.led(dt); const c = this.ctl;
    if (!this.pilot) { this.sharp = this.through = this.landing = false; this.slow = 0; } // (only his own aircraft gets the helping hand in turns)
    if (!this.pilot && !this.bot) { c.el = c.ail = c.rud = 0; this.aim = null; c.thr = Math.max(0, c.thr - dt * 0.25); c.brake = this.wow > 0.5 ? 1 : 0; this.helps = this.airT < 0.5; if (c.thr <= 0) this.engineOn = false; }
    if (this.startT > 0 && (this.startT -= dt) <= 0) this.engineOn = this.engineK > 0;
    const V0 = this.vel.length(), S = this.S; this.rpm = damp(this.rpm, this.startT > 0 ? 260 : this.engineOn ? S.rpmIdle + this.power * this.engineK * (S.rpmMax - S.rpmIdle) * 0.94 + V0 * 1.6 : V0 > 14 ? V0 * 11 : 0, this.engineOn ? 2.2 : 0.8, dt);
    if (this.mode === 'water') return this.floatStep(dt); this.fly(dt); if (this.crashed || this.mode === 'dead') return; if (this.mode === 'water') return this.syncBody(false); // (just ditched: it floats from now on. This used to be overwritten with 'air', and the plane dived to the sea floor)
    const was = this.mode; this.mode = this.wow > 0.5 || this.gear.some((e) => e.brake && e.on) ? 'ground' : 'air'; if (was !== this.mode && this.mode === 'air') this.upT = 0; if (!this.pilot && this.mode === 'ground' && V0 < 0.12 && this.rpm < 60) { this.mode = 'park'; this.vel.set(0, 0, 0); this.pPos.copy(this.pos); this.pQ.copy(this.q); } this.syncBody(false);
  }
  // flown by somebody else's pilot (game/airpilot.js): the flight model rests, only the ground still counts
  led(dt) { this.rpm = this.S.rpmMax * 0.9; this.airT += dt; this.wow = this.buffet = this.stall = 0; this.stalled = false; this.bot.step(this, dt); this.probe(); if (this.agl <= 0.4) return this.crash(this.gnd.water ? 'water' : 'impact'); this.syncBody(false); }
  // ---- what the flight model reports
  onTouch(i, sink, V0) { const g = this.g, e = this.S.gear[i], P = this.local(e.p, _e).clone(); if (V0 > 8) { chirp(g.audio, P, V0); for (let k = 0; k < 7; k++) g.fx.smoke.emit(P, _d.set((Math.random() - 0.5) * 2, 0.5 + Math.random(), (Math.random() - 0.5) * 2).addScaledVector(this.vel, 0.12), 1.3, 0.35, 2.2, this.gnd && this.gnd.rough ? [0.62, 0.52, 0.36, 0.4] : [0.85, 0.85, 0.87, 0.34], [0.9, 0.9, 0.9, 0], 1.4, -0.2); } if (this.pilot && sink > 1) g.cam.shake(clamp(0.08 + sink * 0.06, 0, 0.5)); this.landT = 0; this.landV = V0; }
  onHard(sink) { this.hurt((sink - this.S.sinkHard) * 14, 0.5); }
  onBend(i) { this.hurt(26, 0.9); if (this.pilot) this.g.hud.notify('Hard landing: the gear is bent.'); }
  onScrape(e, sp, h) { const g = this.g; if (sp < 1) return; if (e.n === 'prop') { this.engineOn = false; this.engineK = 0; this.rpm = 0; this.hurt(20, 0.8); if (this.pilot) g.hud.notify('The propeller hit the ground.'); } this.health -= sp * h * (e.n === 'belly' ? 0.7 : 1.1); this.scrT = (this.scrT || 0) - h; if (this.scrT <= 0) { this.scrT = 0.07; const P = this.local(e.p, _e).clone(); P.y = this.gnd.y + 0.06; g.fx.sparks(P, sp > 8 ? 7 : 3); if (Math.random() < 0.3) g.audio.play('crash', { pos: P, vol: 0.16 }); if (this.pilot) g.cam.shake(0.1); } if (this.health <= 0) this.crash('scrape'); }
  hurt(d, shake) { this.health -= d / (this.tough || 1); const g = this.g; if (this.bot) { if (this.health <= 0) this.crash('damage'); return; } g.audio.play('crash', { pos: this.pos, vol: clamp(0.25 + d / 60, 0.2, 1) }); if (this.pilot) g.cam.shake(shake); if (this.health <= 0) this.crash('damage'); }
  ditch(n, sink, V0) { if (this.mode === 'water') return; const b = Math.abs(this.attitude().bank); if (V0 < 48 && sink < 6 && b < 0.5) { this.gr.yaw = this.attitude().yaw; this.u = Math.hypot(this.vel.x, this.vel.z); this.mode = 'water'; this.sinkT = 0; this.crashed = false; this.splash(this.pos, 1); this.g.cam.shake(0.5); this.engineOn = false; this.ctl.thr = 0; if (this.pilot) this.g.hud.notify('Ditched! Climb out before it sinks.'); } else this.crash('water'); }
  splash(p, k) { const f = this.g.fx.smoke; for (let i = 0; i < 40 * k; i++) f.emit(_d.set(p.x + (Math.random() - 0.5) * 6, MAP.seaY + 0.2, p.z + (Math.random() - 0.5) * 6), _e.set((Math.random() - 0.5) * 9, 3 + Math.random() * 7 * k, (Math.random() - 0.5) * 9), 1.5, 0.5, 2.6, [0.92, 0.96, 1, 0.6], [0.92, 0.96, 1, 0], 1.1, 7); this.g.audio.play('crash', { pos: p, vol: 0.5 }); }
  floatStep(dt) {
    this.u = damp(this.u || 0, 0, 1.5, dt); const g = this.gr, x = this.pos.x + Math.sin(g.yaw) * this.u * dt, z = this.pos.z + Math.cos(g.yaw) * this.u * dt; this.sinkT += dt; const W = HWX.water, sy = W && W.surfaceY ? W.surfaceY(x, z) : MAP.seaY, y = (Number.isFinite(sy) ? sy : MAP.seaY) + 0.28 - Math.max(0, this.sinkT - 14) * 0.07; this.pos.set(x, damp(this.pos.y, y, 4, dt), z); this.vel.set(Math.sin(g.yaw) * this.u, 0, Math.cos(g.yaw) * this.u); _q.setFromEuler(_E.set(0.05 + Math.max(0, this.sinkT - 14) * 0.012 + Math.sin(this.sinkT * 1.3) * 0.015, g.yaw, Math.sin(this.sinkT * 0.9) * 0.03)); this.q.slerp(_q, 1 - Math.exp(-3 * dt)); this.agl = 0; this.w.set(0, 0, 0); this.syncBody(false); if (this.sinkT > 42) { if (this.pilot) this.ejectPilot(false); this.die(); this.look.root.visible = false; this.wr = null; }
  }
  die() { this.mode = 'dead'; this.dead = true; this.deadT = 0; this.engineOn = false; this.rpm = 0; for (const c of this.cols) c.setEnabled(false); }
  crash(why) {
    if (this.mode === 'dead') return; const g = this.g, p = this.pos.clone(), v = this.vel.clone(); this.crashed = true; this.crashWhy = why; const wet = why === 'water' || (this.gnd && this.gnd.water && this.agl < 3); this.die(); if (this.pilot) this.ejectPilot(true, v); if (wet) this.splash(p, 1.6); try { g.onExplosion(p, wet ? 0.9 : 1.35, null); } catch (e) { console.error(e); }
    // a burnt wreck stays behind (or falls down the building it hit)
    // shot down high up: it keeps most of its speed, tumbles, burns all the way down and blows up once more on the ground
    const fell = /shot|damage|fire/.test(why) && this.agl > 25 && !wet; this.look.burn(true); this.look.root.scale.setScalar(1); this.wr = { v: v.multiplyScalar(why === 'wall' ? -0.08 : fell ? 0.72 : 0.25), w: fell ? (Math.random() < 0.5 ? -1 : 1) * (1.6 + Math.random() * 1.8) : (Math.random() - 0.5) * 3, wet, t: 0, fell }; this.vel.set(0, 0, 0);
  }
  wreckStep(dt) { const w = this.wr; if (!w) return; w.t += dt; if (w.rest) { if (w.wet) { this.pos.y -= dt * 0.8; if (w.t > 6) { this.look.root.visible = false; this.wr = null; } } return; } w.v.y -= 9.81 * dt; this.pos.addScaledVector(w.v, dt); _q.setFromAxisAngle(_a.set(0.5, 0.3, 0.8).normalize(), w.w * dt); this.q.multiply(_q).normalize(); const gd = this.groundAt(this.pos.x, this.pos.z, this.pos.y + 1.5); if (this.pos.y < gd.y + 0.45) { this.pos.y = gd.y + 0.42; w.wet = w.wet || gd.water; if (w.fell) { w.fell = false; if (gd.water) this.splash(this.pos, 2); else this.g.onExplosion(this.pos.clone(), 1.2, null); w.v.multiplyScalar(0.3); } if (Math.abs(w.v.y) > 3) { w.v.multiplyScalar(0.35); w.v.y = Math.abs(w.v.y) * 0.25; w.w *= 0.4; } else { w.rest = true; const y = Math.atan2(_a.set(0, 0, 1).applyQuaternion(this.q).x, _a.z); this.q.setFromEuler(_E.set(0.07, y, (Math.random() < 0.5 ? 1 : -1) * 0.16)); } } }
  // buildings, trees and masts in the way (once per frame)
  sweep(dt) {
    this.bumpT -= dt; const v = this.vel, sp = v.length(); if ((this.mode !== 'air' && this.mode !== 'ground') || sp < 2) return; const d = _c.copy(v).divideScalar(sp), H = this.S.hull, len = sp * dt + 0.7;
    for (let i = 0; i < 5; i++) {
      const p = i < 2 ? H[i].p : i === 2 ? H[5].p : i === 3 ? [0, 1.3, H[2].p[2] + 0.2] : [0, 0.1, H[5].p[2]], P = this.local(p, _d), h = this.ray(P.x, P.y + (i === 2 ? 0.5 : 0), P.z, d.x, d.y, d.z, len); if (!h || h.ny > 0.55 || (i < 2 && this.gnd && P.y < this.gnd.y + 0.2)) continue; const thin = h.kind === 'pole' || h.kind === 'palm';
      if (thin && (i < 2 || sp > 13)) { // a post or a fence gives way: it costs speed and metal, not the aircraft
        if (this.bumpT > 0) continue; this.bumpT = 0.5; if (i < 2) { this.w.z += (i ? 1 : -1) * 1.2; this.w.y += (i ? -1 : 1) * 0.7; } this.vel.multiplyScalar(i < 2 ? 0.82 : 0.76); this.g.fx.sparks(P.clone(), 16); this.hurt(Math.min(55, sp * 0.75), 0.8); if (this.dead) return; continue;
      }
      if (sp > 13 || this.mode === 'air') return this.crash('wall'); this.vel.multiplyScalar(-0.15); if (sp > 3 && this.bumpT <= 0) { this.bumpT = 0.6; this.hurt(sp * 2.2, 0.3); } return;
    }
  }
  // ---------- picture (between two physics steps)
  render(al) {
    const r = this.look.root; r.position.lerpVectors(this.pPos, this.pos, al); r.quaternion.slerpQuaternions(this.pQ, this.q, al);
    if (this.mode === 'air') { const t = this.look.t, k = clamp(this.vel.length() / 60, 0, 1) * lerp(1.5, 0.6, sstep(20, 200, this.agl)), b = this.buffet; r.quaternion.multiply(_q.setFromEuler(_E.set((Math.sin(t * 1.7) * 0.0035 + Math.sin(t * 3.1) * 0.002) * k + Math.sin(t * 47) * 0.007 * b, 0, (Math.sin(t * 1.1 + 2) * 0.007 + Math.sin(t * 2.3) * 0.004) * k + Math.sin(t * 39) * 0.012 * b))); r.position.y += Math.sin(t * 1.4) * 0.03 * k; }
    if (this.bot && this.bot.big) r.scale.setScalar(this.bot.big); r.updateMatrixWorld();
  }
  animate(dt, mine) { this.look.pose(this, dt, mine); this.effects(dt, mine); }
  effects(dt, mine) {
    const g = this.g, fx = g.fx, L = this.look, d2 = L.root.position.distanceToSquared(g.engine.camera.position); if (d2 > (this.mode === 'dead' ? 2.6e6 : 4e5)) return; const emit = (p, n, a) => { for (let k = Math.random(); k < n * dt; k++) a(L.world(p, _e)); };
    if (this.mode === 'dead') { if (this.wr && !this.wr.wet && this.deadT < 24) { const P = _e.copy(this.pos), z = 1 + Math.min(2.6, Math.sqrt(d2) / 260), k = this.wr.fell ? 0.95 : 0.7; /* (bigger puffs far away, or nobody sees it fall) */ emit(this.look.A.cg, 34, () => fx.smoke.emit(P, _d.set((Math.random() - 0.5) * 1.5, 2.2, (Math.random() - 0.5) * 1.5), 3.4, 1.1 * z, 4.2 * z, [0.09, 0.085, 0.08, k], [0.3, 0.3, 0.3, 0], 0.5, -0.5)); if (this.deadT < 15) emit(this.look.A.cg, 46, () => fx.add.emit(_f.copy(P).add(_d.set((Math.random() - 0.5) * 3, 0.2, (Math.random() - 0.5) * 3)), _d.set(0, 2.4, 0), 0.6, 1.1 * z, -0.4, [7, 3.4, 0.9, 1], [2, 0.4, 0.05, 0], 1.4, -1)); } return; }
    // a sick engine smokes, then burns, then stops
    if (this.health < 60 && this.mode !== 'water') { const k = clamp(1 - this.health / 60, 0, 1), dark = this.health < 35; emit(L.A.smokeFrom, 26 + 40 * k, (P) => fx.smoke.emit(P, _d.copy(this.vel).multiplyScalar(0.25).setY(1.2), 2.6, 0.5, 3, dark ? [0.1, 0.1, 0.1, 0.65] : [0.72, 0.72, 0.74, 0.3], [0.35, 0.35, 0.35, 0], 0.7, -0.4)); if (this.health < 18) emit(L.A.smokeFrom, 60, (P) => fx.add.emit(P, _d.copy(this.vel).multiplyScalar(0.55).setY(1), 0.35, 0.8, -0.2, [7, 3.5, 0.9, 1], [2, 0.4, 0.05, 0], 1.2, -1)); }
    if (this.engineOn && !this.S.jet) { if (this.startT <= 0 && this.rpm < 700 && this.rpm > 120) emit(L.A.exhaust, 30, (P) => fx.smoke.emit(P, _d.set(0, 0.4, 0).addScaledVector(_f.set(0, 0, -1).applyQuaternion(this.q), 4), 1.4, 0.2, 1.4, [0.75, 0.75, 0.78, 0.4], [0.8, 0.8, 0.8, 0], 1.5, -0.2)); if (this.smokeOn && this.S.id === 'kestrel') { this.smD = (this.smD || 0) + this.vel.length() * dt; const C = [[1, 0.28, 0.6], [1, 0.62, 0.2], [0.98, 0.96, 0.94]]; for (let k = 0; this.smD > 1 && k < 9; k++) { this.smD -= 1; const c = C[(this.smN = (this.smN || 0) + 1) % 3]; L.world(L.A.exhaust, _e); fx.smoke.emit(_e.addScaledVector(_f.copy(this.vel).normalize(), -k), _d.set((Math.random() - 0.5) * 0.7, 0.25, (Math.random() - 0.5) * 0.7), 7, 0.9, 5.5, [...c, 0.8], [...c, 0], 0.8, 0); } } }
    // rubber on the runway when braking hard
    if (this.mode === 'ground' && this.ctl.brake && this.vel.length() > 9 && !(this.gnd && this.gnd.rough)) this.gear.forEach((e, i) => { if (!e.brake || !e.on) return; const P = this.local([e.p[0], e.p[1], e.p[2]], _e); P.y = e.gy + 0.02; const o = (this.sk ||= [])[i]; if (o && o.distanceToSquared(P) < 9) { if (o.distanceToSquared(P) > 0.12) { fx.skidQuad(o, P, 0.13, 0.12); o.copy(P); } } else this.sk[i] = P.clone(); }); else this.sk = null;
  }
  // numbers for the dials and the display
  reading() { const a = this.attitude(), h = (180 - a.yaw * R2D + 720) % 360, r = HWX.airport && HWX.airport.runway, o = (this.rd ||= { kind: 'plane', name: this.S.name, home: null }); o.kmh = this.vel.length() * 3.6; o.alt = this.pos.y - MAP.seaY - this.S.gearH; o.agl = this.agl; o.vs = this.mode === 'air' ? this.vel.y : 0; o.hdg = h; o.pitch = a.pitch * R2D; o.bank = a.bank * R2D; o.thr = this.ctl.thr; o.rpm = this.rpm; o.n = this.n; o.flap = this.surf.flap; o.brake = this.mode === 'ground' && this.ctl.brake > 0; o.health = this.health; o.inside = !!this.pilot && this.g.cam.carMode === 2; if (LH.near && this.pilot && this.mode === 'air' && LH.words) { const l = LAND; l.word = LH.words; l.high = LH.high / (18 + LH.dist * 0.035); o.land = l; } else o.land = null; if (r) { const dx = (r.x0 + r.x1) / 2 - this.pos.x, dz = r.z - this.pos.z; o.home ||= {}; o.home.dist = Math.hypot(dx, dz); o.home.dir = ((180 - Math.atan2(dx, dz) * R2D - h) % 360 + 360) % 360; } return o; }
}
Plane.prototype.isPlane = true;

// ---------------------------------------------------------------- pilot: getting in and out
const PLANES = []; let hud = null, voice = null, jetVoice = null, vap = null, promptT = 0, warnT = 0, beepT = 0, seeT = 0, shotT = 0, ahead = 99, wall = 99, lamp = null;
const CS = Object.assign(newSteer(), { dir: V(), acc: V(), pv: V(), off: V(), mode: -1, D: 12 }), I = {}, HOME = V(), LAND = { word: '', high: 0 }, LH = newHelp(), LO = { strips: [], th: 0, I, busy: false };
// the runways as they are landed on: from the sea and from the town (towers north of the way in and under it), and the army's from the sea only (skyscrapers on the other side)
const strips = (r) => [{ x: r.x0, z: r.z, yaw: PI / 2, len: r.x1 - r.x0, w: r.w }, { x: r.x1, z: r.z, yaw: -PI / 2, len: r.x1 - r.x0, w: r.w, glide: 4.3 * D2R, clear: [1090, 125], lo: -62, hi: 330 }, { x: STRIP.x0, z: STRIP.z, yaw: PI / 2, len: STRIP.x1 - STRIP.x0, w: STRIP.w }]; // camera and steering state
const mouseStyle = (g) => !(g.touch && g.touch.enabled) && g.settings.flyMouse !== false;
function canEnter(p, pos) { if (p.dead || p.pilot || p.mode === 'air') return 1 / 0; const l = _d.copy(pos).sub(p.pos).applyQuaternion(_q2.copy(p.q).invert()); if (Math.abs(l.y) > 3) return 1 / 0; const H = p.S.hull, dF = Math.max(0, Math.abs(l.x) - 0.6) + Math.max(0, l.z - H[5].p[2], H[2].p[2] - l.z), dW = Math.max(0, Math.abs(l.x) - H[0].p[0]) + Math.max(0, Math.abs(l.z - 0.1) - 1.2); return Math.min(dF, dW); }
function nearest(pos, max) { let best = null; for (const p of PLANES) { const d = canEnter(p, pos); if (d < max) { max = d; best = { p, d }; } } return best; }
HWX.planeNear = nearest; // for the sign next to a plane (features/hints.js)
function seat(p, pl) {
  const c = pl.c, A = p.look.A, s = p.look.at(A.seat, V()); c.sit(); c.speed = c.aimW = c.punchT = c.turnRate = c.air = c.airborne = 0; c.aim = null; p.look.root.add(c.root); c.root.position.set(0, 0, 0); c.root.rotation.set(0, 0, 0); c.heading = 0; c.root.updateMatrixWorld(true); c.mixer.update(0); c.model.updateMatrixWorld(true); const l = c.root.worldToLocal(c.bones.pelvis.getWorldPosition(V())); c.root.position.set(s.x - l.x, s.y - l.y, s.z - l.z); c.root.updateMatrixWorld(true); p.seatedC = c;
}
const GR = { F: V(), L: V(), R: V(), elbowL: V(), elbowR: V() };
function grips(p) {
  const L = p.look, A = L.A, r = L.root, y = L.yokes[0].m, lv = L.lever, s = A.seat, W = (o, v) => o.copy(r.localToWorld(v)); W(GR.F, L.at([s[0], A.floor, s[2]], _a)); const lever = _a.set(0, 0.1, -0.05).applyEuler(lv.rotation).add(lv.position).clone();
  if (A.yoke.kind === 'stick') { W(GR.R, _a.set(-0.012, 0.04, -0.02).applyEuler(y.rotation).add(y.position)); W(GR.L, lever); } else { W(GR.L, _a.set(0.137, 0.075, -0.01).applyEuler(y.rotation).add(y.position)); W(GR.R, lever); }
  W(GR.elbowL, L.at([s[0] + 0.4, s[1] - 0.1, s[2] - 0.1], _a)); W(GR.elbowR, L.at([s[0] - 0.4, s[1] - 0.1, s[2] - 0.1], _a)); return GR;
}
function enterPlane(pl, p) {
  const g = pl.g; pl.state = 'craft'; pl.craft = p; p.pilot = pl; pl.vel.set(0, 0, 0); pl.vy = 0; pl.aiming = false; pl.collider.setEnabled(false); p.ctl.thr = 0; p.ctl.brake = 1; p.helps = true; p.idleT = 0; if (p.mode === 'park') { p.mode = 'ground'; p.wow = 1; p.vel.set(0, 0, 0); p.gnd = null; }
  if (!p.engineOn && p.engineK > 0 && p.mode !== 'water') { p.startT = 1.5; if (!p.S.jet) setTimeout(() => p.pilot && starter(g.audio, null), 650); } p.entering = { t: 0, from: pl.renderPos.clone(), h: pl.heading }; CS.on = false; Object.assign(LH, newHelp()); if (taxiStart(p)) { hud.tipT = 0; hud.tips.taxi0 = 0; hud.tip('taxi0', g.touch && g.touch.enabled ? 'Hold <b>THR +</b>: it rolls to the runway by itself. Steer, and you do it' : 'Hold <b>W</b>: it rolls to the runway by itself. Steer with <b>A/D</b>, and you do it', 9, 99); } g.hud.vehicleName(p.S.name); g.audio.play('door', {});
  for (const f of HWX.enter) { try { f(pl, p); } catch (e) { console.error(e); } } const T = g.touch && g.touch.enabled, n = (enterPlane.n = (enterPlane.n || 0) + 1); if (n > 2 || HWX.hints) return; const M = mouseStyle(g), sm = p.S.id === 'kestrel';
  g.hud.help(T ? `<b>${p.S.name}</b>: hold <b>THR +</b> for power. Left stick turns and climbs (pull down to climb). <b>BRAKE</b> on the ground · drag on the right to look · <b>CAR</b> to get out${sm ? ' · <b>HORN</b> smoke' : ''}` : `<b>${p.S.name}</b>: <b>W/S</b> power · ${M ? '<b>mouse</b> steers: the plane flies to the circle · ' : ''}<b>A/D</b> hard turn (on the ground: steer), tapped twice: a roll · <b>↓/↑</b> nose up/down · <b>Q/E</b> rudder · <b>Space</b> brakes<br>hold <b>right mouse</b> to look around · <b>T</b> ${M ? 'keys only' : 'mouse steering'} · <b>V</b> cockpit${sm ? ' · <b>X</b> smoke' : ''} · <b>F</b> get out`, 12);
}
Plane.prototype.ejectPilot = function (crash, vel) {
  const pl = this.pilot; if (!pl) return; const g = this.g, c = pl.c, a = this.attitude(); this.pilot = this.entering = this.seatedC = null; this.smokeOn = false; pl.craft = null; this.aim = null; c.root.visible = true;
  const A = this.look.A, wet = this.mode === 'water', fast = this.vel.length() > 3.5, air = crash || this.mode === 'air' || fast, p = V(); if (!air && !wet) { this.look.root.localToWorld(p.copy(this.look.at([A.exit[0], 0.1, A.exit[1]], _a))); } else this.local(crash ? [0, 0.3, 0] : [1.15, 1.1, -0.9], p); const gy = g.physics.groundY(p.x, p.z, p.y + 2); if (!air || p.y < gy + 0.05) p.y = Math.max(p.y, gy + 0.03);
  if (!air && !wet) pl.hopOff(p, a.yaw); else { g.engine.scene.add(c.root); c.root.rotation.set(0, a.yaw, 0); try { c.stopGesture(0.2); } catch (e) {} c.drive = null; pl.collider.setEnabled(true); pl.teleport(p, a.yaw); } pl.state = 'foot'; if (air) { const v = vel || this.vel.clone(); pl.vel.set(v.x * (crash ? 0.4 : 1), 0, v.z * (crash ? 0.4 : 1)); pl.vy = crash ? 2 : v.y + 1.5; pl.grounded = false; this.collOffT = 2; for (const k of this.cols) k.setEnabled(false); if (!crash && this.mode === 'air' && this.agl > 7) HWX.chute.give(pl, _b.set(v.x, v.y + 1.5, v.z)); else if (!crash && fast && this.mode === 'ground') pl.knockDown(_b.set(v.x * 0.9, 1.5, v.z * 0.9).clone(), null, Math.max(0, this.vel.length() - 10) * 2); }
  const cc = g.cam; cc.wasCar = true; cc.yaw = a.yaw; cc.pitch = 0.2; cc.lastLook = 10; this.ctl.brake = this.mode === 'ground' ? 1 : 0; for (const f of HWX.exit) { try { f(pl, this); } catch (e) { console.error(e); } } if (!crash) g.audio.play('door', {});
};

// ---------------------------------------------------------------- controls
const AH = { th: 0, mouse: true, keys: false, busy: false, strong: false };
// right mouse button held while somebody hunts him or is hunted: the eyes stay on that aircraft, wherever he flies
function lookAt(p, dt) { let T = HWX.chaseHelp.T, bd = 1500; if (!T) for (const t of prey()) { const d = t.pos.distanceTo(p.pos); if (d < bd) { bd = d; T = t; } } if (!T) return; _a.copy(T.pos).sub(p.pos); const d = _a.length() || 1; CS.ly = CS.ly + wrap(wrap(Math.atan2(_a.x, _a.z) - CS.yaw) - CS.ly) * (1 - Math.exp(-8 * dt)); CS.lp = damp(CS.lp, clamp(Math.asin(_a.y / d) - CS.pitch, -1.2, 1), 8, dt); CS.still = 0.5; }
HWX.pIn.push((pl, dt, inp) => {
  const g = pl.g; if (pl.state === 'foot' && !pl.craft) { if (inp.hit('f') || inp.hit('e') || inp.hit('enter')) { const r = HWX.ride(pl); if (r && r.kind === 'plane') { enterPlane(pl, r.it); return true; } } return false; }
  const p = pl.craft; if (!p || !p.isPlane || pl.state !== 'craft') return false; if (p.entering) return true;
  const c = p.ctl, k = (x) => (inp.down(x) ? 1 : 0), T = inp.touch, onG = p.mode === 'ground', V0 = p.vel.length(), M = mouseStyle(g), inv = inp.invertY ? -1 : 1, s = 0.0022 * inp.sens;
  if (inp.hit('t') && !(g.touch && g.touch.enabled)) { g.settings.flyMouse = !M; g.persist(); g.audio.play('menu', { vol: 0.5 }); hud.tipT = 0; hud.tips.style = 0; hud.tip('style', M ? 'Keys only: <b>A/D</b> turn, <b>↑/↓</b> dive and climb, the mouse looks around' : 'Mouse steering: the plane flies to the circle', 4, 99); }
  // power: W/S, Shift/Ctrl or the wheel. With the lever closed on the ground, S brakes and then pushes back slowly
  const th = Math.max(k('w'), k('shift'), k('plthr+')) - Math.max(k('s'), k('control'), k('plthr-')); c.thr = clamp(c.thr + th * dt * 0.62 - (inp.mouse.wheel || 0) * 0.08, 0, 1); const shut = onG && th < 0 && c.thr <= 0; const u = _a.set(0, 0, 1).applyQuaternion(p.q).dot(p.vel); p.revT = shut && u < 0.4 ? p.revT + dt : 0; c.brake = k(' ') || k('space') || k('handbrake') || k('plbrk') || (shut && u > 0.3 && p.revT < 0.5) ? 1 : 0;
  const hold = inp.mouse.right || k('aim'); let mx = inp.mouse.dx * s, my = inp.mouse.dy * s * inv; inp.mouse.dx = inp.mouse.dy = 0; const lx = T.active ? T.lx : 0, ly = T.active ? T.ly : 0; if (T.active) T.lx = T.ly = 0;
  const ail = clamp(k('d') + k('arrowright') - k('a') - k('arrowleft'), -1, 1), el = k('arrowdown') - k('arrowup'), P = p.pos;
  // edge of the world: a gentle turn back that the pilot cannot hold against
  const out = Math.max(EDGE.x0 - P.x, P.x - EDGE.x1, EDGE.z0 - P.z, P.z - EDGE.z1); CS.back = out > 0 || (CS.back && out > -120);
  I.ail = ail; I.el = el; I.rud = k('q') - k('e'); I.tap = ['d', 'arrowright', 'a', 'arrowleft'].find((q) => inp.hit(q)) || ''; I.mx = mx; I.my = my; I.lx = lx; I.ly = ly; I.stick = T.active ? T : null; I.hold = hold; I.mouse = M; I.inv = inv; I.back = CS.back && p.mode === 'air' ? HOME.set(EDGE.cx - P.x, 0, EDGE.cz - P.z) : null; p.sharp = true;
  const { rud, el: nose } = steerPlane(CS, p, dt, I); if (!LO.strips.length && HWX.airport) LO.strips = strips(HWX.airport.runway); LO.th = th; shotT = inp.mouse.left || p.shot || (p.S.army && p.mode === 'air' && (k(' ') || k('space'))) ? 6 : shotT - dt; p.shot = false; LO.busy = shotT > 0 || HWX.chaseHelp.on || wall < 2.6 || (p.stalled && p.agl > 20); landingHelp(LH, CS, p, dt, LO); { const c = p.S.army ? chaseHelp : null; if (c) { AH.off = g.settings.aimHelp === false; AH.th = th; AH.land = LH.on || (!!LH.near && p.agl < 160 && th < 0 && shotT <= 0); AH.mouse = M && !T.active; AH.keys = !!(ail || el || (T.active && Math.hypot(T.mx, T.my) > 0.12)); AH.busy = !!(CS.roll || CS.back || (AH.keys && AH.mouse)); AH.strong = g.input.device !== 'mouse' && g.input.device !== 'keys'; c(HWX.chaseHelp, CS, p, dt, AH); if (hold) lookAt(p, dt); } else if (HWX.chaseHelp.on || HWX.chaseHelp.zoom) { HWX.chaseHelp.on = false; HWX.chaseHelp.zoom = 0; HWX.chaseHelp.T = null; } /* (left the jet in the middle of a chase) */ }
  if (!onG && p.airT > 1) p.taxi = null; // the take-off help ends in the air (it used to wake up again at the landing and steer the plane round, back towards the west)
  if (onG && p.taxi) taxiHelp(p, dt, Math.abs(rud) > 0.2 || Math.abs(nose) > 0.2, (t, q) => { hud.tipT = 0; hud.tips.taxi = 0; hud.tip('taxi', t, q, 99); });
  if (p.S.id === 'kestrel') { if (inp.hit('x')) p.smokeOn = !p.smokeOn; if (T.active) p.smokeOn = !!k('h'); } if (inp.hit('f') || inp.hit('enter')) p.ejectPilot(false, p.vel.clone()); return true;
});
HWX.sub.push((g, dt) => { for (const p of PLANES) p.step(dt); });
HWX.pPhys.push((pl) => { const p = pl.craft; if (!p || !p.isPlane) return false; pl.body.setNextKinematicTranslation(p.pos); return true; });
HWX.pUpd.push((pl, dt, al) => {
  const p = pl.craft; if (!p || !p.isPlane || pl.state !== 'craft') return false; if (p.pilot !== pl) { pl.craft = null; return false; } p.render(al); const c = pl.c, L = p.look, A = L.A;
  if (p.entering) { const e = p.entering, r = L.root; e.t += dt; const k = sstep(0, 0.6, e.t); pl.renderPos.lerpVectors(e.from, r.localToWorld(L.at(A.door || [A.seat[0] + 0.75, A.seat[1] - 0.1, A.seat[2]], _a)), k); if (!A.door) pl.renderPos.y += Math.sin(k * PI) * 0.35; c.root.position.copy(pl.renderPos); pl.heading = e.h + wrap(p.attitude().yaw - e.h) * k; c.root.rotation.y = c.heading = pl.heading; c.speed = e.t < 0.45 ? 1.6 : 0; if (e.t > 0.1) { c.airborne = 1; c.air = 0.8 * sstep(0.1, 0.26, e.t); c.rise = 0.4; } p.animate(dt, true); if (e.t > 0.5) { p.entering = null; pl.settleIn(L.root, 0.38); seat(p, pl); } return true; }
  if (p.seatedC !== c) seat(p, pl); p.animate(dt, true); pl.renderPos.copy(L.root.position); pl.curP.copy(pl.renderPos); pl.prevP.copy(pl.renderPos); pl.heading = p.attitude().yaw; pl.vel.copy(p.vel); pl.vy = p.vel.y; c.drive = grips(p); c.speed = 0; c.look = null; c.root.visible = pl.g.cam.carMode !== 2; return true;
});

// ---------------------------------------------------------------- cameras: behind, far behind, cockpit (V)
HWX.cam.push((cc, dt, pl, inp) => {
  const p = pl.craft; if (!p || !p.isPlane || pl.state !== 'craft') return false; const g = pl.g, C = cc.cam, L = p.look, r = L.root, V0 = p.vel.length(), mode = cc.carMode, A = L.A, t = L.t; if (!CS.on) { CS.on = true; CS.off.copy(C.position).sub(r.position); CS.pv.copy(p.vel); CS.acc.set(0, 0, 0); CS.mode = -1; CS.fresh = 0.9; } cc.yaw = CS.yaw; cc.pitch = 0.2; cc.wasCar = true;
  _a.copy(p.vel).sub(CS.pv).divideScalar(Math.max(dt, 1e-3)); if (_a.lengthSq() > 3600) _a.setLength(60); CS.acc.lerp(_a, 1 - Math.exp(-5 * dt)); CS.pv.copy(p.vel);
  const sk = [0, 0.6, 1][hwCS()], amp = sk * (p.rough * 0.0045 + p.buffet * 0.006 + sstep(70, 120, V0) * 0.003), jx = (Math.sin(t * 61) + Math.sin(t * 37 + 1)) * amp, jy = (Math.sin(t * 53 + 2) + Math.sin(t * 29)) * amp;
  if (mode === 2) {
    // cockpit: the head turns to where you steer or look
    _q.copy(r.quaternion).invert(); let y = CS.ly, h = CS.lp; if (p.aim && !CS.back) { _a.copy(p.aim).applyQuaternion(_q); y += clamp(Math.atan2(_a.x, _a.z), -1.9, 1.9) * 0.62; h += clamp(Math.asin(clamp(_a.y, -1, 1)), -0.7, 0.9) * 0.55; } CS.hy2 = damp(CS.mode === 2 ? CS.hy2 : y, y, CS.still < 0.2 ? 18 : 6, dt); CS.hp2 = damp(CS.mode === 2 ? CS.hp2 : h, h, CS.still < 0.2 ? 18 : 6, dt); const e = L.at(A.eye, _c); _a.copy(CS.acc).applyQuaternion(_q); e.x -= clamp(_a.x * 0.0012, -0.03, 0.03); e.y -= clamp((_a.y + 0) * 0.0016, -0.05, 0.05); e.z -= clamp(_a.z * 0.004, -0.04, 0.04); e.x += Math.sin(CS.hy2) * 0.1;
    C.position.copy(r.localToWorld(e)); C.quaternion.copy(r.quaternion).multiply(_q.setFromAxisAngle(UP, PI + CS.hy2 + jx)).multiply(_q2.setFromAxisAngle(_d.set(1, 0, 0), clamp(CS.hp2, -1.1, 1.2) + A.view.pitch + jy)); cc.fovTarget = cc.baseFov + A.view.fov + clamp((V0 - 40) * 0.05, 0, 5); CS.mode = 2; CS.off.copy(C.position).sub(r.position); return true;
  }
  const yaw = CS.yaw + CS.ly, pt = clamp(CS.pitch + CS.lp - (p.mode === 'air' ? (mode ? 0.12 : 0.06) : mode ? 0.2 : 0.13), -1.35, 1.25), D = _d.set(Math.sin(yaw) * Math.cos(pt), Math.sin(pt), Math.cos(yaw) * Math.cos(pt)); const big = p.S.cam || 1; CS.D = damp(CS.mode < 0 ? 10 * big : CS.D, (mode ? 23 : 11.6) * big + clamp(V0 * 0.028, 0, 3) + (p.S.id === 'kestrel' ? -0.8 : 0), 3, dt); cc.fovTarget = cc.baseFov + clamp((V0 - 25) * 0.1, 0, 10) - (HWX.chaseHelp.zoom || 0);
  // where the camera wants to be, seen from the aircraft; it swings a little when the aircraft speeds up or turns
  const want = _e.copy(D).multiplyScalar(-CS.D); want.y += (mode ? 2.6 : 2.05) * (1 + (big - 1) * 0.6) * Math.cos(pt); want.addScaledVector(_a.copy(CS.acc).setLength(clamp(CS.acc.length() * 0.035, 0, 1.1)), -1); if (CS.fresh > 0) { CS.fresh -= dt; CS.off.lerp(want, 1 - Math.exp(-6 * dt)); } else CS.off.lerp(want, 1 - Math.exp(-(p.mode === 'air' ? 15 : 9) * dt)); CS.mode = mode;
  const o = _b.copy(CS.off), l = o.length(), hit = g.physics.ray(r.position.x, r.position.y + 0.6, r.position.z, o.x / l, (o.y - 0.6) / l, o.z / l, l + 0.5, GROUPS.STATIC, undefined, p.body); const T = hit && g.physics.handles.get(hit.collider.handle), free = hit && hit.toi < l + 0.3 && !(T && /pole|palm|fence|sign|lamp/.test(T.kind || '')) ? Math.max(3, hit.toi - 0.4) : l; /* past fence posts and masts it must not jump to and fro */ CS.hd = CS.hd === undefined || CS.fresh > 0.85 ? free : damp(CS.hd, free, free < CS.hd ? 20 : 3, dt); if (CS.hd < l) o.multiplyScalar(CS.hd / l); C.position.copy(r.position).add(o); const gy = g.physics.groundY(C.position.x, C.position.z, C.position.y + 3) + 0.55; if (C.position.y < gy) C.position.y = gy;
  C.up.copy(UP); if (CS.fresh > 0) C.lookAt(_c.copy(r.position).addScaledVector(D, 6).setY(r.position.y + 1)); else C.lookAt(_c.copy(C.position).add(D)); C.rotateY(jx); C.rotateX(jy); if (p.mode === 'air') C.rotateZ(-Math.sin(p.attitude().bank) * 0.14); if (HWX.airfeel) HWX.airfeel.cam(cc, C, p, dt); return true;
});

// ---------------------------------------------------------------- every frame: other planes, warnings, display, sound
function guide(g, p, dt) {
  const H = hud, V0 = p.vel.length(), vs = p.vs, T = g.touch && g.touch.enabled, M = mouseStyle(g), c = p.ctl, air = p.mode === 'air', S = p.S, blink = (performance.now() / 280) % 2 < 1.3; warnT -= dt; beepT -= dt; seeT -= dt; p.upT = (p.upT ?? 9) + dt; p.landT = (p.landT ?? 99) + dt;
  // look along the flight path for ground or walls
  if (seeT <= 0) { seeT = 0.14; ahead = wall = 99; if (air && V0 > 15) { const h = p.ray(p.pos.x, p.pos.y, p.pos.z, p.vel.x / V0, p.vel.y / V0, p.vel.z / V0, V0 * 4.5); if (h) { ahead = h.t / V0; if (h.ny < 0.5) wall = ahead; } const sea = p.vel.y < -1 ? (p.pos.y - MAP.seaY) / -p.vel.y : 99; ahead = Math.min(ahead, sea); if (p.vel.y > -7.5 && p.agl < 60 && (!h || h.ny > 0.7)) ahead = 99; } }
  let w = '', soft = false; if (p.stalled || (p.buffet > 0.75 && V0 < vs * 1.12)) w = blink ? 'STALL' : ' '; else if (ahead < 3.4) { w = blink ? 'PULL UP' : ' '; if (beepT <= 0) { beepT = 0.55; beep(g.audio); } } else if (air && p.engineK <= 0) { w = 'ENGINE OUT'; soft = true; } else if (CS.back) { w = 'TURNING BACK'; soft = true; } else if (air && V0 < vs * 1.12 && p.agl > 12) { w = 'TOO SLOW'; soft = true; } else if (p.mode === 'water') { w = 'SINKING'; soft = true; } H.warn(w, soft);
  if (LH.said) { if (LH.said === 'on' && air) { H.tipT = 0; H.tip('help', T ? '<b>Landing help</b>: it lines you up and slows down. Hold <b>THR +</b> to fly on' : '<b>Landing help</b>: it lines you up and slows down. Hold <b>W</b> to fly on', 5, 12); } LH.said = ''; }
  if (air && LH.near && !LH.on && LH.rest <= 0 && c.thr > 0.5 && LH.dist < 1500 && LH.dist > 200 && Math.abs(LH.off) < 160 && p.agl < 260) H.tip('want', T ? 'Do you want to land? Hold <b>THR −</b> and it helps you' : 'Do you want to land? Hold <b>S</b> and it helps you', 4, 3);
  const land = air && !LH.on && p.agl < 95 && p.vel.y < -1.2 && p.gnd && !p.gnd.water && c.thr < 0.6 && HWX.airport && HWX.airport.isLand(p.pos.x + p.vel.x * 6, p.pos.z + p.vel.z * 6);
  if (!air && p.mode === 'ground') { if (p.landT < 30 && V0 > 4) H.tip('brake', T ? 'Hold <b>BRAKE</b> to stop' : 'Hold <b>Space</b> or <b>S</b> to brake', 4, 3); else if (V0 < 3 && c.thr < 0.15 && p.engineOn) H.tip('go', T ? 'Hold <b>THR +</b> for full power and roll down the runway' : 'Hold <b>W</b> for full power and roll down the runway', 5, 2); else if (c.thr > 0.6 && V0 > vs * 0.92) H.tip('lift', T ? 'Pull the stick down gently: lift off!' : M ? 'Lift off: move the <b>mouse up</b> or press <b>↓</b>' : 'Lift off: press <b>↓</b>', 4, 3); }
  else if (land && V0 > vs * 1.75) H.tip('fast', T ? 'Too fast to land: hold <b>THR −</b>' : 'Too fast to land: hold <b>S</b>', 3, 6); else if (land && p.agl < 45) H.tip('flare', 'Come down slowly and let it settle by itself', 4, 2); else if (air && p.upT > 3 && p.upT < 20 && M) H.tip('aim', 'The plane flies to the circle: move the <b>mouse</b>. Hold <b>A</b> or <b>D</b> for a hard turn, <b>T</b> for keys only', 6, 2); else if (air && HWX.chaseHelp.zoom > 4) H.tip('match', T ? 'You stay behind it by yourself. <b>THR +</b> closer, <b>THR −</b> slower' : 'You stay behind it by yourself. <b>W</b> closer, <b>S</b> slower, hold <b>right mouse</b> to keep looking at it', 6, 2); else if (air && p.engineK <= 0) H.tip('dead', T ? 'Glide down and land, or tap <b>CAR</b> twice to jump out' : 'Glide down and land, or press <b>F</b> twice to jump out', 6, 4);
  // the marks: circle = where you steer to, wings = where the aircraft is going
  const C = g.engine.camera, W = innerWidth, Hh = innerHeight, mark = (d) => { _a.copy(C.position).addScaledVector(d, 900).project(C); return _a.z < 1 && Math.abs(_a.x) < 1.05 && Math.abs(_a.y) < 1.05 ? { x: (_a.x * 0.5 + 0.5) * W, y: (0.5 - _a.y * 0.5) * Hh } : null; }, show = air && !p.entering; H.mark(H.aimEl, show && p.aim && !CS.back ? mark(p.aim) : null); _b.set(LH.spot.x, LH.spot.y, LH.spot.z).sub(C.position); const far = _b.length(); H.mark(H.landEl, show && LH.near && LH.words && far > 60 ? mark(_b.divideScalar(far)) : null); H.mark(H.noseEl, show && V0 > 12 && (p.aim || g.cam.carMode === 2) ? mark(_f.copy(p.vel).normalize()) : null);
}
// arrested, or moved away while at the controls: let go of the aircraft, or the player stays tied to it for ever
function letGo(pl, p) {
  const s = pl.state, c = pl.c; if (s === 'busted' && p.mode !== 'air' && p.vel.length() < 3.5) { p.ejectPilot(false); pl.state = s; return; }
  p.pilot = p.entering = p.seatedC = p.aim = null; p.smokeOn = false; pl.craft = null; pl.g.engine.scene.add(c.root); c.root.visible = true; c.root.rotation.set(0, pl.heading, 0); c.stopGesture(0.2); c.drive = null; pl.collider.setEnabled(true);
}
HWX.tick.push((g, dt) => {
  if (g.player.craft && g.player.craft.isPlane && g.player.state !== 'craft') letGo(g.player, g.player.craft);
  const pl = g.player, al = g.physics.alpha; if (!hud) HWX.flightHud = hud = new FlightHud(g); if (!hud.el) hud.init(); const fly = pl.state === 'craft' && pl.craft && pl.craft.isPlane ? pl.craft : null;
  for (const p of PLANES) {
    if (p !== fly) { p.render(al); p.animate(dt, false); } p.sweep(dt); if (p.health < 35 && p.engineK > 0 && !p.dead) p.engineK = p.health < 18 ? 0 : 0.62 + 0.18 * Math.sin(p.look.t * 9); if (p.engineK <= 0 && p.engineOn) p.engineOn = false; if (p.health < 18 && !p.dead && p.mode === 'air') p.health -= dt * 0.35; if (p.health <= 0 && !p.dead) p.crash('fire');
    if (p.collOffT > 0 && (p.collOffT -= dt) <= 0 && !p.dead) for (const k of p.cols) k.setEnabled(true); const s = p.spot, far = Math.hypot(pl.renderPos.x - s.x, pl.renderPos.z - s.z) > 70; if (p.dead) { p.deadT += dt; if (p.deadT > 25 && far && pl.renderPos.distanceTo(p.pos) > 60) p.reset(); } else if (!p.pilot && !p.bot && (p.mode === 'park' || p.mode === 'water')) { if (Math.hypot(p.pos.x - s.x, p.pos.z - s.z) > 15 && far && pl.renderPos.distanceTo(p.pos) > 260) { p.idleT += dt; if (p.idleT > 60) p.reset(); } else p.idleT = 0; }
  }
  promptT -= dt; if (!fly && pl.state === 'foot' && promptT <= 0 && g.state === 'play') { const n = nearest(pl.renderPos, 2.8); if (n) { promptT = 14; g.hud.subtitle(g.touch && g.touch.enabled ? `Tap <b>CAR</b> to fly the <b>${n.p.S.name}</b>` : `Press <b>F</b> to fly the <b>${n.p.S.name}</b>`, 4); } }
  if (!fly && hud.landEl) for (const e of [hud.aimEl, hud.noseEl, hud.landEl]) hud.mark(e, null); /* (out of a plane straight into a helicopter: that has marks of its own) */ if (fly) { guide(g, fly, dt); hud.update(dt, fly.reading()); } else if (!(HWX.heli && HWX.heli.flying)) { hud.hide(); if (HWX.chute.S.on || hud.tipT > 0) chuteTip(g, dt); }
  // vapour from the wing tips in hard turns
  vap ||= new Vapour(g.engine.scene, flightMats(g).air.clone()); const v0 = fly ? fly.vel.length() : 0, vk = fly && fly.mode === 'air' ? sstep(0.5, 0.9, (fly.alpha + fly.S.inc) / fly.S.alphaS) * sstep(38, 60, v0) * sstep(1.9, 3.2, fly.n) : 0; if (fly) { vap.m.material.color.setScalar(day(g) * 1.35); vap.update(dt, fly.look.A.tips.map((q, i) => fly.look.world(q, i ? _b : _c)), vk, g.engine.camera.position); } else vap.update(dt, [_b, _c], 0, g.engine.camera.position);
  try { touchKeys(g, fly); } catch (e) { if (!touchKeys.w) { touchKeys.w = 1; console.warn('plane touch', e); } }
  voice ||= new PropVoice(g); jetVoice ||= new JetVoice(g); const p = fly || PLANES.find((q) => q.rpm > 40 && !q.dead), dF = p ? Math.abs(p.surf.flap - (p.fPrev ?? 0)) > 0.002 : false; if (p) p.fPrev = p.surf.flap; const snd = p && { pos: p.pos, mine: !!fly, inside: !!fly && g.cam.carMode === 2, rpm: p.rpm, thr: p.power, on: p.engineOn || p.startT > 0, V: p.vel.length(), buffet: p.buffet, stall: p.buffet > 0.35 && p.mode === 'air', rough: p.rough, flapMove: dF && p.S.id !== 'kestrel', dead: p.dead, sick: p.engineK < 1 && p.engineK > 0, paused: g.paused }; voice.update(p && !p.S.jet ? snd : null, dt); jetVoice.update(p && p.S.jet ? snd : null, dt); landingLight(g, fly);
});
// tips while hanging under the parachute (the flight display is off then)
function chuteTip(g, dt) { if (!hud.w) return; const on = hud.tipT > 0; hud.w.style.display = on ? 'block' : 'none'; if (on && (hud.tipT -= dt) <= 0) { hud.ws.style.opacity = 0; hud.w.style.display = 'none'; } }
// at night one of the street-lamp lights is borrowed as landing light (a new light would mean new shaders)
function landingLight(g, p) { const P = g.world.props && g.world.props.lightPool; if (!P) return; const on = p && p.engineOn && g.sky.night > 0.2 && p.agl < 130, s = P[Math.min(P.length, g.engine.q.lampLights) - 1]; if (!s) return; if (!on) { if (lamp) { lamp.distance = 34; lamp.angle = 1.05; lamp.penumbra = 0.65; lamp = null; } return; } if (!s.visible) return; lamp = s; s.distance = 170; s.angle = 0.36; s.penumbra = 0.8; s.intensity = 5200 * g.sky.night; p.look.world(p.look.A.landing, s.position); _a.set(0, -0.1, 1).applyQuaternion(p.look.root.quaternion); s.target.position.copy(s.position).addScaledVector(_a, 40); s.target.updateMatrixWorld(); }
// phone buttons for the plane
function touchKeys(g, p) {
  const T0 = g.touch; if (!T0 || !T0.enabled) return; const t = g.input.touch, S = touchKeys; if (!S.mine) { const box = (T0.root || document).querySelector('.tc-btns'); if (!box) return; S.mine = [['plthr-', 'THR −'], ['plthr+', 'THR +'], ['plbrk', 'BRAKE']].map(([n, l]) => { const e = document.createElement('div'); e.className = 'tc-b'; e.dataset.k = n; e.textContent = l; e.style.display = 'none'; const off = () => { e.classList.remove('on'); t.buttons.delete(n); }; e.addEventListener('pointerdown', (r) => { r.preventDefault(); r.stopPropagation(); e.classList.add('on'); t.buttons.add(n); t.pressed.add(n); try { e.setPointerCapture(r.pointerId); } catch (x) {} }); e.addEventListener('pointerup', off); e.addEventListener('pointercancel', off); return e; }); for (let k = 2; k >= 0; k--) box.insertBefore(S.mine[k], box.firstChild); S.hid = [...box.children].filter((e) => /^(aim|sprint)$/.test(e.dataset.k || '')); }
  const on = !!p && !g.paused; if (S.on === on) return; S.on = on; for (const e of S.mine) e.style.display = on ? '' : 'none'; for (const e of S.hid) e.style.display = on ? 'none' : ''; if (!on) for (const n of ['plthr+', 'plthr-', 'plbrk']) t.buttons.delete(n);
}

// ---------------------------------------------------------------- start
// the two big ones are painted while the title is up or in the first quiet seconds, so that the start does not wait for them
const LATER = []; let laterT = 0.6; HWX.bigPlanes = (now) => { while (now && LATER.length) lateOne(HWX.g); return LATER.length; };
function lateOne(g) { const [S, s] = LATER.shift(); if (!s) return; try { const p = new Plane(g, S, { x: s.x, z: s.z, y: s.y ?? null, yaw: s.yaw }); PLANES.push(p); } catch (e) { console.error('[plane]', e); } }
HWX.tick.push((g, dt) => { if (!LATER.length || (window.__stream && !window.__stream.finished && g.time < 25)) return; if ((laterT -= dt) <= 0) { laterT = 0.8; lateOne(g); } });
HWX.boot.push((g) => {
  const ap = HWX.airport, S0 = (ap && ap.spawns) || {}, s = S0.planeEast || { x: 574, z: -690, y: null, yaw: 0 }, k = S0.planeStunt || S0.planeStand; PLANES.push(new Plane(g, GULL, { x: s.x, z: s.z, y: s.y ?? null, yaw: s.yaw })); if (k) PLANES.push(new Plane(g, KESTREL, { x: k.x, z: k.z, y: k.y ?? null, yaw: k.yaw })); LATER.push([PELICAN, S0.planeTwin], [LUMEN, S0.planeJet]); for (const [x, z, yaw] of JETS) LATER.push([RAZOR, { x, z, y: null, yaw, army: 1 }]);
  const pl = g.player, od = pl.die.bind(pl); pl.die = function (e, t) { const q = pl.craft; if (q && q.isPlane && q.pilot === pl) q.ejectPilot(false, q.vel.clone()); return od(e, t); };
  // map: parked planes, and while flying the runway with its direction
  const H = g.hud, ob = H.blips.bind(H), o1 = H.blip.bind(H); H.blips = function () { const t = ob(); for (const q of PLANES) if (!q.dead && !q.pilot) t.push({ x: q.pos.x, z: q.pos.z, kind: 'plane', yaw: 0 }); const c = pl.craft, r = ap && ap.runway; if (c && pl.state === 'craft' && r && (c.isPlane || (HWX.heli && HWX.heli.flying))) t.push({ x: clamp(c.pos ? c.pos.x : pl.renderPos.x, r.x0 + 150, r.x1 - 150), z: r.z, kind: 'runway', label: 'R' }); return t; };
  H.blip = function (e, x, y, r, i = 1) {
    if (r.kind === 'runway') { e.save(); e.translate(x, y); if (e === H.mmCtx) e.rotate(g.cam.yaw + PI); e.fillStyle = '#ff4fc3'; e.strokeStyle = '#1b0514'; e.lineWidth = 1.6; const w = 11 * i, h = 3.1 * i; e.beginPath(); e.rect(-w, -h, 2 * w, 2 * h); e.fill(); e.stroke(); e.fillStyle = '#fff'; for (const q of [-0.62, -0.1, 0.42]) e.fillRect(w * q, -0.55 * i, w * 0.26, 1.1 * i); e.restore(); return; }
    if (r.kind !== 'plane') return o1(e, x, y, r, i); const q = 6.5 * i; e.save(); e.translate(x, y); e.fillStyle = '#fff'; e.strokeStyle = '#000'; e.lineWidth = 2; e.beginPath(); for (const [a, b] of [[0, -1], [0.18, -0.25], [1, 0.05], [1, 0.3], [0.16, 0.15], [0.12, 0.7], [0.42, 0.95], [-0.42, 0.95], [-0.12, 0.7], [-0.16, 0.15], [-1, 0.3], [-1, 0.05], [-0.18, -0.25]]) e.lineTo(a * q, b * q); e.closePath(); e.stroke(); e.fill(); e.restore();
  };
  HWX.planes = PLANES; HWX.planeAdd = (id, spot) => { try { const p = new Plane(g, { razor: RAZOR, kestrel: KESTREL }[id], { y: null, ...spot }); PLANES.push(p); return p; } catch (e) { console.error('[plane]', e); return null; } }; HWX.planeEnter = (p) => { if (pl.state === 'foot' && !pl.craft && !p.dead && !p.pilot) enterPlane(pl, p); };
});
