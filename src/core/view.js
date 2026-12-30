// What has to be drawn this frame? Runs once per frame just before rendering and decides, for everything that moves or stands
// around: in view or not, hidden behind buildings or not, full mesh or simplified one, which shadow cascades need it.
// It also updates the world matrices itself, because the standard scene walk touches ~4,000 bones that did not change.
//   object.hwHide = true   not drawn by the camera (still casts its shadow)
//   object.hwSkip = true   not drawn at all; the subtree is not even visited (all bones have this unless something hangs on them)
//   object.hwOrd           drawing order of opaque things: 0 close and big occluders … 9 sky (front to back saves pixel work)
import * as THREE from 'three';
import { Horizon } from './occlusion.js';
import { ScatterField } from './scatter.js';
import { lodChain, simplifierReady } from './simplify.js';
import { detail, bakeMid } from '../entities/peoplelod.js';
import { FootShade } from '../entities/footshade.js';
import { HWX } from './hooks.js';
import { Prepass, helps } from './prepass.js';
import { Moving } from './movers.js';
import { hwPh } from './vendor-hooks.js';

const O3 = THREE.Object3D.prototype, BONE = THREE.Bone.prototype, CELLS = 1;
O3.hwOrd = 1; O3.hwSkip = false; O3.hwHide = false; BONE.hwSkip = true;
// a bone is only visited by the renderer when something visible (a gun, a shopping bag) hangs on it
const add0 = O3.add;
BONE.add = function (...a) { for (const o of a) if (o && (!o.isBone || o.hwSkip === false)) for (let p = this; p && p.isBone; p = p.parent) p.hwSkip = false; return add0.apply(this, a); };

const _m = new THREE.Matrix4(), _p = new THREE.Vector3(), _b = new THREE.Box3(), _b2 = new THREE.Box3(), _x = new THREE.Vector3(), _y = new THREE.Vector3(), _z = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);

// one shadow cascade: which casters can throw a shadow into the visible part of it?
class Cascade {
  constructor() { this.h = new Float64Array(64); this.n = 0; this.pts = []; for (let i = 0; i < 8; i++) this.pts.push([0, 0]); this.texel = 0; this.zMax = 0; }
  set(csm, i, camera) {
    const L = csm.lights[i], s = L.shadow, c = s.camera; this.texel = (c.right - c.left) / s.mapSize.x; this.half = (c.right - c.left) / 2; this.o = L.position;
    _z.copy(csm.lightDirection).negate().normalize(); _x.crossVectors(UP, _z); if (_x.lengthSq() < 1e-6) _x.set(1, 0, 0); _x.normalize(); _y.crossVectors(_z, _x);
    this.ax = _x.x; this.ay = _x.y; this.az = _x.z; this.bx = _y.x; this.by = _y.y; this.bz = _y.z; this.dx = -_z.x; this.dy = -_z.y; this.dz = -_z.z;
    // the slice of the view this cascade shades, as a convex outline seen from the sun (slices overlap a little where they fade)
    const far = Math.min(camera.far, csm.maxFar), y1 = csm.breaks[i] ?? 1, y0 = i ? csm.breaks[i - 1] : 0, n = Math.max(camera.near, (y0 - 0.13 * y0 * y0) * far - 1), f = (y1 + 0.13 * y1 * y1) * far + 1;
    const t = Math.tan((camera.fov * Math.PI) / 360) / (camera.zoom || 1), e = camera.matrixWorld.elements, ox = this.o.x, oy = this.o.y, oz = this.o.z; let zMax = -1e9;
    for (let k = 0; k < 8; k++) {
      const d = k & 4 ? f : n, u = (k & 1 ? 1 : -1) * d * t * camera.aspect, v = (k & 2 ? 1 : -1) * d * t, X = e[0] * u + e[4] * v - e[8] * d + e[12] - ox, Y = e[1] * u + e[5] * v - e[9] * d + e[13] - oy, Z = e[2] * u + e[6] * v - e[10] * d + e[14] - oz;
      this.pts[k][0] = X * this.ax + Y * this.ay + Z * this.az; this.pts[k][1] = X * this.bx + Y * this.by + Z * this.bz; zMax = Math.max(zMax, X * this.dx + Y * this.dy + Z * this.dz);
    }
    this.zMax = zMax; const P = this.pts.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]), H = [], cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
    for (const p of P) { while (H.length > 1 && cr(H[H.length - 2], H[H.length - 1], p) <= 0) H.pop(); H.push(p); } const low = H.length + 1; for (let k = P.length - 2; k >= 0; k--) { while (H.length >= low && cr(H[H.length - 2], H[H.length - 1], P[k]) <= 0) H.pop(); H.push(P[k]); } H.pop();
    this.n = 0; for (let k = 0; k < H.length && this.n < 16; k++) { const a = H[k], b = H[(k + 1) % H.length], nx = b[1] - a[1], ny = a[0] - b[0], l = Math.hypot(nx, ny); if (l < 1e-6) continue; const q = this.n++ * 3; this.h[q] = nx / l; this.h[q + 1] = ny / l; this.h[q + 2] = (nx * a[0] + ny * a[1]) / l; } // outward edges: n·p <= d
    return this;
  }
  _in(u, v, w, ru, rv, rw) { const H = this.half; if (u - ru > H || u + ru < -H || v - rv > H || v + rv < -H || w - rw > this.zMax) return false; for (let k = 0; k < this.n; k++) { const q = k * 3, a = this.h[q], b = this.h[q + 1]; if (a * u + b * v - Math.abs(a) * ru - Math.abs(b) * rv > this.h[q + 2]) return false; } return true; }
  ball(x, y, z, r) { x -= this.o.x; y -= this.o.y; z -= this.o.z; return this._in(x * this.ax + y * this.ay + z * this.az, x * this.bx + y * this.by + z * this.bz, x * this.dx + y * this.dy + z * this.dz, r, r, r); }
  box(x, y, z, hx, hy, hz) { x -= this.o.x; y -= this.o.y; z -= this.o.z; const A = Math.abs; return this._in(x * this.ax + y * this.ay + z * this.az, x * this.bx + y * this.by + z * this.bz, x * this.dx + y * this.dy + z * this.dz, A(this.ax) * hx + A(this.ay) * hy + A(this.az) * hz, A(this.bx) * hx + A(this.by) * hy + A(this.bz) * hz, A(this.dx) * hx + A(this.dy) * hy + A(this.dz) * hz); }
}

export class View {
  constructor(game) {
    this.g = game; this.near = []; this.scene = game.engine.scene; this.x = this.y = this.z = 0; this.pixel = 0.001; this.lodBias = 1; this.drawDist = 1; this.on = true; this.F = new Float64Array(24); this.fr = new THREE.Frustum(); this.casc = []; this.roots = []; this.rootN = -1; this.tick = 0; this.chains = new WeakMap(); this.lodQ = []; this.st = {};
    HWX.view = this;
  }

  async build() {
    const g = this.g, W = g.world, P = W.props; await simplifierReady;
    this.horizon = new Horizon(W.colliders.filter((c) => c.kind === 'building'));
    const F = (this.field = new ScatterField(this.scene)); P.group.updateMatrixWorld(true);
    F.adopt(P.group.children.filter((o) => ScatterField.fits(o)), 2);
    if (F.sets.length) F.build();
    for (const o of W.group.children) if (o.userData.key === 'hwbd' && o.isInstancedMesh && o.count > 40) F.adoptSized(o);
    this.cars = g.vehicles.fleet; // draws every car, see entities/carfleet.js
    // drawing order: nearby things first, then buildings, then the ground they stand on, then crowds of small things, the sky last
    for (const o of W.group.children) { const k = o.userData.key; if (k) o.hwOrd = /^(road|walk|curb|beach|grass|pavers|paint|terrazzo)$/.test(k) ? 5 : 3; } if (W.sea) W.sea.hwOrd = 6;
    if (g.sky.dome) g.sky.dome.hwOrd = 9;
    g.engine.renderer.setOpaqueSort((a, b) => a.groupOrder - b.groupOrder || a.renderOrder - b.renderOrder || a.object.hwOrd - b.object.hwOrd || a.material.id - b.material.id || (a.object.isInstancedMesh === true) - (b.object.isInstancedMesh === true) || a.z - b.z || a.id - b.id); // (single and instanced meshes of one material apart: every change between them costs a program lookup)
    if (helps(g.gpu, hwPh())) try { const D = new Prepass(g.engine); this.scene.updateMatrixWorld(true); D.add(W.group, (W.sandLife || []).map((q) => q.m)); for (const o of this.scene.children) if (/^(airport|isla-brava|fort)$/.test(o.name)) D.add(o, [], 72); g.engine.prepass = D; } catch (x) { console.warn('[game] depth first', x); }
    this.scene.matrixWorldAutoUpdate = false; // update() below does it
    g.engine.moving = new Moving(this); this.ready = true;
  }

  // ---------- questions other modules may ask ----------
  seesBall(x, y, z, r) { const F = this.F; for (let i = 0; i < 24; i += 4) if (F[i] * x + F[i + 1] * y + F[i + 2] * z + F[i + 3] < -r) return false; return true; }
  seesBox(x0, y0, z0, x1, y1, z1) { const F = this.F; for (let i = 0; i < 24; i += 4) { const a = F[i], b = F[i + 1], c = F[i + 2]; if (a * (a > 0 ? x1 : x0) + b * (b > 0 ? y1 : y0) + c * (c > 0 ? z1 : z0) + F[i + 3] < 0) return false; } return true; }
  hidden(x, y, z, r) { if (!this.ready || !this.on) return false; const p = this.g.engine.camera.position; this.horizon.update(p.x, p.y, p.z); return this.horizon.ball(x, y, z, r); } // behind buildings?

  // ---------- once per frame ----------
  update() {
    if (!this.ready) return; const g = this.g, E = g.engine, cam = E.camera, q = E.q, F = this.field; this.tick++;
    cam.updateMatrixWorld(); this.x = cam.position.x; this.y = cam.position.y; this.z = cam.position.z; this.fr.setFromProjectionMatrix(_m.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)); for (let i = 0; i < 6; i++) { const p = this.fr.planes[i]; this.F.set([p.normal.x, p.normal.y, p.normal.z, p.constant], i * 4); }
    this.pixel = (2 * Math.tan((cam.fov * Math.PI) / 360)) / Math.max(200, E.renderH || E.composer.inputBuffer.height); this.drawDist = q.drawDist * (this.farK || 1); this.horizon.update(this.x, this.y, this.z); if (!this.on || this.ref) this.horizon.on = false; // ref = reference picture for tests: nothing culled behind buildings, no LOD
    if (F.queue.length || this.cars.queue.length || this.lodQ.length || this.pj || this.g.lib.later || (this.castQ && this.castQ.length)) this.work(g.state === 'play' ? 2 : 8);
    F.sync(); F.main(this); F.trimSized(this); const plants = g.world.props.field; plants.main(this); g.world.blades.update(this, q.blades);
    this.near.length = 0; this.carsAndPeople(); this.others(); this.sweep(this.scene, false); (this.feet ||= new FootShade(this.scene)).draw(this.near);
    const csm = g.sky.csm; for (let i = 0; i < csm.lights.length; i++) { const L = csm.lights[i], s = L.shadow; if (s.map && s.autoUpdate === false && !s.needsUpdate) continue; const C = (this.casc[i] ||= new Cascade()).set(csm, i, cam); C.ref = this.ref; F.shadow(i, C); plants.shadow(i, C); this.cars.shadow(i, C, g.vehicles.list); }
  }
  // LODs and far cars are prepared a little per frame, so starting the game does not take longer
  work(ms) { if (this.cars.work()) return; if (this.people(ms)) return; if (!this.field.work(ms)) return; const t = performance.now(); while (this.lodQ.length && performance.now() - t < ms) { const geo = this.lodQ.shift(); try { this.chains.set(geo, lodChain(geo, [0.011, 0.028, 0.07], { minTris: 60 })); } catch (e) { this.chains.set(geo, [{ geo, error: 0 }]); } } }
  // the one-piece versions of people, a slice at a time
  people(ms) { const L = this.g.lib, t = performance.now(); if (L.later) { this.castQ = L.later.concat(this.castQ || []); L.later = null; } for (;;) { if (!this.pj) { const T = this.castQ && this.castQ.shift(); if (!T) return false; this.pj = bakeMid(T, this.g.world); } let d = true; try { d = this.pj.next().done; } catch (e) { console.warn('[game] one-piece person not made', e); } if (d) this.pj = null; if (performance.now() - t > ms) return true; } }
  finish() { for (const v of this.g.vehicles.list) this.cars.of(v); for (const T of this.g.lib.templates.values()) T.scene.traverse((o) => { if (o.isSkinnedMesh) this.chain(o.geometry); }); let n = 0; while ((this.field.queue.length || this.cars.queue.length || this.lodQ.length || this.pj || this.g.lib.later || (this.castQ && this.castQ.length)) && n++ < 5000) this.work(1000); } // tests: do it all now
  chain(geo) { let c = this.chains.get(geo); if (c === undefined) { this.chains.set(geo, (c = null)); this.lodQ.push(geo); } return c; }

  carsAndPeople() {
    const g = this.g, px = this.pixel * this.lodBias, C = this.cars, near0 = this.ref ? 1e9 : Math.min(95, Math.max(26, 0.05 / px)), own = g.player.vehicle; C.begin(); let nNear = 0, nFar = 0, nHid = 0;
    for (const v of g.vehicles.list) {
      const G = v.group; if (v.stowed || !G.parent) continue; const p = G.position, d = Math.hypot(p.x - this.x, p.y - this.y, p.z - this.z);
      if (v.model.fleet) { // ordinary cars
        const big = Math.max(3, v.T.L * 0.56), y = p.y + v.T.H * 0.45, see = v === own || (this.seesBall(p.x, y, p.z, big) && !this.horizon.ball(p.x, y, p.z, big * 0.9)); G.updateMatrix(); if (G.parent.isScene) G.matrixWorld.copy(G.matrix); else G.updateWorldMatrix(true, false);
        C.place(v, d, see, px, v === own, this.ref); if (!see) nHid++; continue;
      }
      if (!v.hwB) { const r = C.of(v); if (r) { v.hwB = r; G.traverse((o) => { if (o.isMesh && !o.isSkinnedMesh) o.castShadow = false; }); if (v.model.kit && g.vehicles.wheelSets) { const s = g.vehicles.wheelSets.get(v.model.kit.type); if (s) s.tyre.castShadow = false; } } }
      const R = v.hwB, siren = v.siren && d < 170, lim = near0 * (v.hwFarOn ? 0.94 : 1.0) * (siren ? 3 : 1), far = !!R && !R.hero && v !== own && d > lim; v.hwFarOn = far;
      const see = v === own || (this.seesBall(p.x, p.y + 0.7, p.z, 3) && !this.horizon.ball(p.x, p.y + 0.7, p.z, 2.7));
      G.updateMatrix(); if (G.parent.isScene) G.matrixWorld.copy(G.matrix); else G.updateWorldMatrix(true, false);
      G.hwSkip = !!R && (far || !see); v.hwGone = G.hwSkip; // hwGone: its instanced wheels are not drawn either
      if (!see) nHid++; else if (far) { C.far(R, v, d, px); nFar++; } else nNear++;
    }
    C.end(); this.st.near = nNear + C.st.near + C.st.mid; this.st.far = nFar + C.st.far; this.st.hid = nHid;
  }

  // a person: hidden, or drawn with fewer triangles from the distance where the difference is smaller than a pixel
  person(root, c, inCar) {
    const e = root.matrixWorld.elements, x = e[12], y = e[13], z = e[14], d = Math.hypot(x - this.x, y + 0.9 - this.y, z - this.z), me = c === this.g.player.c, rag = !!c.ragdoll;
    const see = me || rag || inCar || (this.seesBall(x, y + 0.95, z, 1.35) && !this.horizon.ball(x, y + 0.95, z, 1.25)); root.hwHide = !see; root.hwSkip = !see && d > 48; c.hwD = d; if (see && d < 40 && !inCar) this.near.push(c);
    if ((see || d < 48) && (this.tick + (c.hwT ||= (Math.random() * 8) | 0)) % 8 === 0) detail(c, me ? 0 : d, this.pixel * this.lodBias, (g) => this.chain(g), !!this.ref, inCar); // which version of this person: entities/peoplelod.js
    return see;
  }

  // boats, aircraft, street stalls, airport buildings…: skip what is out of sight or smaller than a pixel or two
  others() {
    const S = this.scene;
    if (S.children.length !== this.rootN || this.tick % 240 === 0) {
      this.rootN = S.children.length; this.roots.length = 0; const skip = new Set([this.field.root, this.g.world.group, this.g.player.c.root]); for (const v of this.g.vehicles.list) skip.add(v.group);
      const consider = (o, deep) => { if (skip.has(o) || o.hwChar || o.isLight || o.isCamera || !(o.isMesh || o.isGroup || o.type === 'Object3D')) return; if (o.hwBall === undefined) o.hwBall = this.ball(o); if (o.hwBall && o.hwBall.r < 70) this.roots.push(o); else if (deep && o.children.length > 3) for (const k of o.children) consider(k, deep - 1); };
      for (const o of S.children) consider(o, 2);
    }
    for (const o of this.roots) {
      if (o.visible === false) continue; const b = o.hwBall, e = o.matrixWorld.elements, s = b.s, x = e[0] * b.x + e[4] * b.y + e[8] * b.z + e[12], y = e[1] * b.x + e[5] * b.y + e[9] * b.z + e[13], z = e[2] * b.x + e[6] * b.y + e[10] * b.z + e[14], d = Math.hypot(x - this.x, y - this.y, z - this.z);
      o.hwHide = !this.ref && d > b.r * 1.5 && (b.r * 2 * s < d * this.pixel * 1.6 || !this.seesBall(x, y, z, b.r) || this.horizon.ball(x, y, z, b.r));
    }
  }
  // bounding ball of an object in its own space; null when its size can change (particles, instances, people)
  ball(o) {
    let ok = true, any = false; o.updateWorldMatrix(true, true); _b.makeEmpty();
    o.traverse((k) => { if (k.isInstancedMesh || k.isSkinnedMesh || k.isPoints || k.isLine || k.isSprite || k.isLight || k.isBone || (k.isMesh && (k.frustumCulled === false || k.material.isShaderMaterial))) ok = false; else if (ok && k.isMesh && k.geometry.attributes.position) { any = true; if (!k.geometry.boundingBox) k.geometry.computeBoundingBox(); _b.union(_b2.copy(k.geometry.boundingBox).applyMatrix4(k.matrixWorld)); } });
    if (!ok || !any || _b.isEmpty()) return null; _b.getCenter(_p); const r = (_b.getSize(_x).length() / 2) * 1.12 + 0.05; _p.applyMatrix4(_m.copy(o.matrixWorld).invert()); return Number.isFinite(r) ? { x: _p.x, y: _p.y, z: _p.z, r, s: 1 } : null;
  }

  // world matrices: like Object3D.updateMatrixWorld, but leaves out cars that are not drawn and people whose bones are up to date
  sweep(o, force) {
    const c = o.hwChar;
    if (c) {
      if (o.matrixAutoUpdate) o.updateMatrix(); const w = o.matrixWorld.elements, inCar = !o.parent.isScene; _m.multiplyMatrices(o.parent.matrixWorld, o.matrix); const n = _m.elements; let same = true; for (let i = 0; i < 16; i++) if (w[i] !== n[i]) { same = false; break; }
      if (!same) o.matrixWorld.copy(_m); const see = this.person(o, c, inCar);
      if (!see && o.hwSkip) { o.hwOld = true; return; } if (same && !force && !o.hwOld && c.hwD > 22 && c !== this.g.player.c) return; o.hwOld = false; o.updateMatrixWorld(true); return;
    }
    if (o.hwSkip === true && (o.hwSrc !== undefined || o.isBone !== true)) return;
    if (o.updateMatrixWorld !== O3.updateMatrixWorld) { o.updateMatrixWorld(force); return; }
    if (o.matrixAutoUpdate) o.updateMatrix();
    if (o.matrixWorldNeedsUpdate || force) { if (o.matrixWorldAutoUpdate) { if (o.parent === null) o.matrixWorld.copy(o.matrix); else o.matrixWorld.multiplyMatrices(o.parent.matrixWorld, o.matrix); } o.matrixWorldNeedsUpdate = false; force = true; }
    const k = o.children; for (let i = 0, l = k.length; i < l; i++) this.sweep(k[i], force);
  }
}
void CELLS;
