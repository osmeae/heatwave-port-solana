// Draws all cars: every kind of car in three levels of detail, each level one instanced mesh for the whole street (solid part and glass),
// wheels shared by all cars with the same rims. Decides per car and frame which level is needed and blends softly from one to the next.
// core/view.js calls begin(), place() for each car, end(), and shadow() per shadow cascade; loaded models (the prototype) still go the
// old way through FarCars, which this class extends.
import * as THREE from 'three';
import { FarCars } from './farcars.js';
import { lodChain } from '../core/simplify.js';
import { hwPlain } from '../core/vendor-hooks.js';
import { carKit, wheelKit, steeringKit, WHEEL } from './carkit.js';
import { makeCarMaterials } from './carpaint.js';
import { CarFx } from './carfx.js';
import { CarMirror } from './carmirror.js';
import { cutDented } from './cardoors.js';

const _m = new THREE.Matrix4(), _w = new THREE.Matrix4(), _r = new THREE.Matrix4(), _s = new THREE.Matrix4(), FADE_MS = 260, TILT = 0.347;
const INST = [['iA', 4], ['iB', 4], ['iC', 4], ['iD', 4], ['iE', 4]];

// one instanced mesh; the numbers per car are written straight into its arrays
class Batch {
  constructor(geo, mats, cap, root, sub) {
    const G = (this.geo = new THREE.BufferGeometry()); for (const k in geo.attributes) G.setAttribute(k, geo.attributes[k]); G.setIndex(geo.index); G.groups = geo.groups; G.boundingSphere = geo.boundingSphere; this.at = INST.map(([k, s]) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(cap * s), s); a.setUsage(THREE.DynamicDrawUsage); G.setAttribute(k, a); return a; });
    const m = (this.mesh = new THREE.InstancedMesh(G, geo.groups.length > 1 ? mats : mats[0], cap)); m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.count = 0; m.visible = false; m.frustumCulled = false; m.matrixAutoUpdate = false; m.receiveShadow = true; m.castShadow = false; m.userData = { kind: 'cars', sub }; m.hwOrd = 1; this.cap = cap; this.n = 0; if (root) root.add(m);
  }
  put(e, A, B, C, D, fade, plate, wear, lit) {
    if (this.n >= this.cap) return; const i = this.n++, k = i * 4, a = this.at; this.mesh.instanceMatrix.array.set(e, i * 16); a[0].array.set(A, k); a[1].array.set(B, k); a[2].array.set(C, k); a[3].array.set(D, k); const E = a[4].array; E[k] = fade; E[k + 1] = plate; E[k + 2] = wear; E[k + 3] = lit;
  }
  end() { const m = this.mesh, n = (m.count = this.n); m.visible = n > 0; if (n) { const M = m.instanceMatrix; M.clearUpdateRanges(); M.addUpdateRange(0, n * 16); M.needsUpdate = true; for (const a of this.at) { a.clearUpdateRanges(); a.addUpdateRange(0, n * 4); a.needsUpdate = true; } } this.n = 0; }
}

export class CarFleet extends FarCars {
  constructor(game) {
    const root = new THREE.Group(); root.name = 'cars'; game.engine.scene.add(root); super(game, root); this.dark.shadowSide = THREE.DoubleSide; this.sets = new Map(); this.lean = hwPlain() || game.engine.qualityName === 'low'; this.mats = makeCarMaterials(game.world, this.lean); this.fx = new CarFx(game, root); this.mirror = new CarMirror(game); this.tick = 0; this.st = { near: 0, mid: 0, far: 0 };
    this.C = new Float32Array(4); this.D = new Float32Array(4); this.zero = new Float32Array(4); this.rimA = new Float32Array(4); this.rimB = new Float32Array(4); this.rimC = new Float32Array(4);
  }
  // the clear coat comes and goes with the quality setting
  quality() { const lean = hwPlain() || this.g.engine.qualityName === 'low'; if (lean !== this.lean) { this.lean = lean; this.mats.car.clearcoat = lean ? 0 : 1; this.mats.car.needsUpdate = true; } }
  set(key, geo, cap, sub) { let b = this.sets.get(key); if (!b) this.sets.set(key, (b = new Batch(geo, [this.mats.car, this.mats.glass], cap, this.root, sub))); return b; }

  // shadow shape of a kind of car: the far model, drawn in a little so that a car never throws specks of shadow on its own skin
  of(v) { if (!v.model.fleet) return super.of(v); const K = v.model.kit; let r = this.recs.get(K); if (r) return r.ready ? r : null; this.recs.set(K, (r = { ready: false, kit: K, far: [], sh: [], ball: Math.hypot(K.T.L, K.T.W) / 2 })); this.shape(r); return r; }
  part(o) { let r = this.recs.get(o); if (!r) { this.recs.set(o, (r = { ready: false, kit: o, far: [], sh: [], ball: 4 })); this.shape(r); } return r; } // shadow of a part that turns by itself (turret, gun)
  shape(r) {
    const S = r.kit.far, n = S.n, P = new Float32Array(n * 3); for (let i = 0; i < n * 3; i++) P[i] = S.P[i] - S.N[i] * 0.028;
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setIndex(new THREE.BufferAttribute(new Uint16Array(S.I), 1)); try { r.shad = lodChain(g, [0.09, 0.22], { minTris: 60 }); } catch { r.shad = [{ geo: g, error: 0 }]; } r.shad[0].error = 0.03; r.ready = true;
  }

  begin() { super.begin(); this.tick++; this.now = performance.now(); this.st.near = this.st.mid = this.st.far = 0; this.fx.begin(); const g = this.g, sky = g.sky, L = g.world.light; this.gloom = sky.dusk ?? sky.lamps ?? sky.night; this.wet = L && L.u.clWet ? L.u.clWet.value.x : 0; this.sun = sky.sunUp ? Math.min(1, sky.sunIntensity / 12) : 0; this.quality(); }
  end() { super.end(); for (const b of this.sets.values()) if (b.n || b.mesh.visible) b.end(); this.fx.end(); this.mirror.update(); }

  // one car: true when it was dealt with here. d: distance to the camera, see: inside the picture and not hidden, px: size of a pixel at 1 m
  place(v, d, see, px, own, ref) {
    const M = v.model, G = v.group; if (!M.fleet) return false; if (!v.hwB) v.hwB = this.of(v);
    const K = M.kit, F = v.flt || (v.flt = { lod: 0, old: -1, t: 0, tick: -9 }), l0 = Math.min(24, Math.max(9, 0.0145 / px)), l1 = Math.min(72, Math.max(26, 0.046 / px)); this.lights(v);
    const cam = this.g.engine.camera.position; if (d < 340) this.fx.lamps(v, cam, this.beam, this.D[0], this.D[1], this.gloom, this.wet, own, this.siren);
    let lod = ref || ((own || (v.turret && v.turret.busy)) && d < 60) ? 0 : d < l0 * (F.lod === 0 ? 1.1 : 1) ? 0 : d < l1 * (F.lod === 1 ? 1.07 : 1) ? 1 : 2; const dent = v.hwDent; if (dent && d < 60) lod = 0;
    G.hwSkip = v.hwGone = !see || lod === 2; const body = M.dentMesh; if (body) body.visible = false; if (!see) { F.lod = lod; F.old = -1; F.tick = -9; return true; }
    if (lod !== F.lod) { F.old = F.tick === this.tick - 1 && d < 90 ? F.lod : -1; F.lod = lod; F.t = this.now; } F.tick = this.tick; let k = F.old < 0 ? 1 : (this.now - F.t) / FADE_MS; if (k >= 1) { k = 1; F.old = -1; }
    this.st[lod === 0 ? 'near' : lod === 1 ? 'mid' : 'far']++; const p = M.paint.refresh();
    const open = lod === 0 && v.doors && v.doors.on && v.doors.cut; if (v.doors && v.doors.own && !open) this.forgetDoors(v);
    if (open) { if (dent && body) this.crinkle(v, dent, body); this.opened(v, K, p, dent && body ? dent : null, body); if (F.old >= 0) this.body(v, K, F.old, -k, p); }
    else if (lod === 0 && dent && body) { this.crinkle(v, dent, body); this.own(body, p); this.wheels(v, K, 0, 1, p); } else { this.body(v, K, lod, k, p); if (F.old >= 0) this.body(v, K, F.old, -k, p); }
    if (d < 150) this.fx.shade(v, (v.grounded === false && !v.kinematic ? 0.25 : 1) * (0.9 - 0.16 * this.sun) * Math.min(1, (150 - d) / 40), d); return true;
  }
  // a car with an open door: the body without its front doors, and the two doors where they are now (cardoors.js)
  opened(v, K, p, dent, body) {
    const O = v.doors; let C = O.cut, key = K.type; if (dent) { if (!O.own || O.sum !== dent.sum) { this.forgetDoors(v); O.own = cutDented(K, body.geometry); O.sum = dent.sum; O.key = 'dent' + (this.uid = (this.uid || 0) + 1); } if (O.own) { C = O.own; key = O.key; } }
    const put = (n, geo, e) => this.set(key + n, geo, dent ? 1 : 8, 'near').put(e, p.a, p.b, this.C, this.D, 1, p.plate, p.wear, this.lit), W = v.group.matrixWorld; put('open', C.rest, W.elements); for (const s of [1, -1]) put(s > 0 ? 'doorL' : 'doorR', C[s], _w.multiplyMatrices(W, O.matrix(s, _m)).elements); this.wheels(v, K, 0, 1, p);
  }
  forgetDoors(v) { const O = v.doors; if (!O.own) return; for (const n of ['open', 'doorL', 'doorR']) { const b = this.sets.get(O.key + n); if (b) { b.mesh.removeFromParent(); b.geo.dispose(); b.mesh.dispose(); this.sets.delete(O.key + n); } } O.own = null; }
  body(v, K, lod, k, p) { if (K.tank) return this.tank(v, K, lod, k, p); this.set(K.type + lod, K.lods[lod], [26, 44, 90][lod], ['near', 'middle', 'far'][lod]).put(v.group.matrixWorld.elements, p.a, p.b, this.C, this.D, k, p.plate, p.wear, this.lit); if (lod < 2) this.wheels(v, K, lod, k, p); }

  // hull, turret and gun; close up also every wheel and every link of the tracks (tankmodel.js)
  tank(v, K, lod, k, p) {
    const t = K.tank, put = (key, geo, cap, M) => this.set(key, geo, cap, 'tanks').put(M.elements, p.a, p.b, this.C, this.D, k, 0, p.wear, this.lit), S = v.turret.place(); put('tank' + lod, K.lods[lod], 16, v.group.matrixWorld); put('turret' + lod, t.turret[lod], 16, S.T); put('gun' + lod, t.gun[lod], 16, S.G); if (lod === 0 || t.lean && lod === 1) put('lid', t.lid, 16, S.L);
    if (lod === 0 && !t.lean) S.gear((n, M) => put('t' + n, t[n], n === 'link' ? 1500 : 160, M));
  }
  wheels(v, K, lod, k, p) {
    const R = wheelKit(K.rim), A = this.rimA, c = K.rimColor, e = v.group.matrixWorld; A[0] = c.r; A[1] = c.g; A[2] = c.b; A[3] = 0.95; this.rimB[3] = p.b[3] * 0.7; const slow = 9, fast = 13;
    for (let i = 0; i < v.wheels.length; i++) {
      const w = v.wheels[i], g = w.pivot; g.updateMatrix(); _m.multiplyMatrices(e, g.matrix); const s = w.flip ? -1 : 1, q = w.r / WHEEL.r, x = K.inset - 0.14; _r.makeRotationX(w.spin.rotation.x); _s.makeScale(K.tyre / WHEEL.w, q, q); if (s < 0) { _w.makeRotationY(Math.PI); _r.makeRotationX(-w.spin.rotation.x); _w.multiply(_r); } else _w.copy(_r); _w.multiply(_s); _w.elements[12] = -s * x; _m.multiply(_w);
      const turn = lod ? 0 : Math.abs(v.kinematic ? v.kinSpeed || 0 : v.dyn ? v.dyn.spin[w.of ?? i] : v.speed) , f = lod || k !== 1 ? 0 : Math.min(1, Math.max(0, (turn - slow) / (fast - slow))), E = _m.elements, put = (n, fade) => this.set('w' + K.rim + n, R[n], n === 1 ? 170 : 90, 'wheels').put(E, A, this.rimB, this.rimC, this.zero, fade, 0, p.wear, 0);
      if (lod) put(1, k); else if (f <= 0) put(0, k); else if (f >= 1) put(2, 1); else { put(2, f); put(0, -f); }
    }
    if (lod === 0 && K.wheelPos) { const t = (v.steerS || v.kinSteer || 0) * 1.8; _m.makeRotationX(TILT); _r.makeRotationZ(t); _m.multiply(_r); _m.setPosition(K.wheelPos[0], K.wheelPos[1], K.wheelPos[2]); _w.multiplyMatrices(e, _m); this.set('steer', steeringKit(), 26, 'steering wheels').put(_w.elements, A, this.rimC, this.rimC, this.zero, k, 0, p.wear, 0); }
  }
  // a crumpled car has a mesh of its own (game/chase.js bends it); here it gets the same numbers as the others
  own(m, p) { const a = m.geometry.attributes; if (!a.iA) return; m.visible = true; a.iA.array.set(p.a); a.iB.array.set(p.b); a.iC.array.set(this.C); a.iD.array.set(this.D); a.iE.array.set([1, p.plate, p.wear, this.lit]); for (const [k] of INST) a[k].needsUpdate = true; }
  // bent sheet metal is not smooth: small folds where the dent is deepest, and new directions for the light
  crinkle(v, d, m) {
    if (d.seen === d.sum) return; d.seen = d.sum; const G = m.geometry, P = G.attributes.position.array, O = d.orig.attributes.position.array, n = P.length / 3, hit = new Uint8Array(n), N = new Float32Array(n * 3), I = G.index.array, na = G.attributes.normal, f = (d.fold ||= new Float32Array(n)); let any = 0;
    for (let i = 0; i < n; i++) { const a = i * 3, x = P[a] - O[a], y = P[a + 1] - O[a + 1], z = P[a + 2] - O[a + 2], l = Math.hypot(x, y, z); if (l < 0.004) continue; hit[i] = 1; any++; const w = Math.min(0.022, l * 0.24), q = Math.sin(O[a] * 31 + O[a + 1] * 47) * Math.sin(O[a + 2] * 39 + O[a + 1] * 23) * w, k = (q - f[i]) / l; f[i] = q; P[a] += x * k; P[a + 1] += y * k; P[a + 2] += z * k; }
    if (!any) return; G.attributes.position.needsUpdate = true;
    for (let i = 0; i < I.length; i += 3) { const a = I[i], b = I[i + 1], c = I[i + 2]; if (!hit[a] && !hit[b] && !hit[c]) continue; const A = a * 3, B = b * 3, D = c * 3, ux = P[B] - P[A], uy = P[B + 1] - P[A + 1], uz = P[B + 2] - P[A + 2], vx = P[D] - P[A], vy = P[D + 1] - P[A + 1], vz = P[D + 2] - P[A + 2], x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx; for (const e of [A, B, D]) { N[e] += x; N[e + 1] += y; N[e + 2] += z; } }
    for (let i = 0; i < n; i++) if (hit[i]) { const a = i * 3, l = Math.hypot(N[a], N[a + 1], N[a + 2]); if (l > 1e-12) na.setXYZ(i, N[a] / l, N[a + 1] / l, N[a + 2] / l); } na.needsUpdate = true;
  }

  // which lamps are on: numbers for the shader in C (front) and D (rear)
  lights(v) {
    const L = v.model.lights, C = this.C, D = this.D, h = L.head.emissiveIntensity, t = L.tail.emissiveIntensity, there = !v.dead && (v.driver || (v.ai && !v.ai.crashed)), dead = v.dead || h === 0, on = h >= 3 ? h / 7 : 0, I = v.hwI, back = there && !v.kinematic && v.throttle < -0.05 && v.speed < 0.3;
    this.beam = there || on ? on : 0; C[0] = on; C[1] = dead ? 0 : there ? 1 : 0; C[2] = I && I[0].m.visible ? 1 : 0; C[3] = I && I[1].m.visible ? 1 : 0; D[0] = dead ? 0 : t >= 3 ? 1 : 0; D[1] = dead ? 0 : t >= 7 && there ? 1 : t >= 7 ? 0.6 : 0; D[2] = back ? 1 : 0; this.siren = 0;
    if (v.siren && !v.dead) { const s = (this.now * 0.0024) % 1, q = (s * 10) % 1 < 0.62; this.siren = q ? (s < 0.5 ? 1 : 2) : 0; } D[3] = this.siren; this.lit = there && this.gloom > 0.05 ? this.gloom : 0.12 * (there ? 1 : 0);
  }
  // without core/view.js (it could not start): draw everything, only slower
  all(cam) { this.begin(); for (const v of this.g.vehicles.list) if (!v.stowed && v.group.parent) { v.group.updateMatrixWorld(true); const p = v.group.position; this.place(v, p.distanceTo(cam), true, 0.001, v === (this.g.player && this.g.player.vehicle), false); } this.end(); }
}
// the mesh a crash may bend: made for a car the first time it is hit hard enough
export function dentMesh(fleet, kit) { const b = new Batch(kit.lods[0], [fleet.mats.car, fleet.mats.glass], 1, null, 'crumpled'), m = b.mesh; m.count = 1; m.visible = false; m.instanceMatrix.array.set(new THREE.Matrix4().elements); m.instanceMatrix.needsUpdate = true; return m; }
