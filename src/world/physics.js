import RAPIER from '@dimforge/rapier3d-compat';
import { MAP } from './citygen.js';
import { BEACH, bed } from './shore.js';
import { EDGES, GRID } from './beach.js';
import { ISLETS, BRIDGE, deckY } from './farmap.js';
import { HWX } from '../core/hooks.js';
import { tick } from '../core/boot.js';

// Rapier physics: static city colliders, a beach heightfield, and helpers for rays and shape casts.
export const GROUPS = { STATIC: 0x0001, CAR: 0x0002, PED: 0x0004, RAGDOLL: 0x0008, PLAYER: 0x0010, PROP: 0x0020, DEBRIS: 0x0040, BUMPER: 0x0080 }; // BUMPER: only between vehicles, see entities/vehicles.js
export const membership = (member, filter) => (member << 16) | filter;

// One call on a body or collider that was already removed stops the whole physics engine for good (a frozen game). Somebody may still hold a car that
// is gone: a sound, a camera, a mission. So whatever is removed keeps its last place and answers, but does nothing any more.
function safeRemoval(W) {
  const BODY = ['setLinvel', 'setAngvel', 'setTranslation', 'setRotation', 'applyImpulse', 'applyTorqueImpulse', 'applyImpulseAtPoint', 'addForce', 'addForceAtPoint', 'addTorque', 'resetForces', 'resetTorques', 'wakeUp', 'sleep', 'setNextKinematicTranslation', 'setNextKinematicRotation', 'setEnabled', 'setBodyType', 'setLinearDamping', 'setAngularDamping', 'setGravityScale', 'enableCcd', 'setAdditionalMass', 'lockRotations', 'setEnabledRotations', 'setEnabledTranslations'];
  const COLL = ['setEnabled', 'setCollisionGroups', 'setSolverGroups', 'setFriction', 'setRestitution', 'setTranslation', 'setRotation', 'setTranslationWrtParent', 'setRotationWrtParent', 'setSensor', 'setShape', 'setHalfExtents', 'setHalfHeight', 'setRadius', 'setMass', 'setDensity', 'setActiveEvents', 'setContactForceEventThreshold'], none = () => {}, zero = () => ({ x: 0, y: 0, z: 0 });
  const freeze = (o, names, at, q) => { o.gone = true; for (const n of names) o[n] = none; o.translation = () => ({ ...at }); o.rotation = () => ({ ...q }); o.isValid = () => false; }, take = (v) => ({ x: v.x, y: v.y, z: v.z, ...(v.w === undefined ? {} : { w: v.w }) });
  const rb = W.removeRigidBody.bind(W), rc = W.removeCollider.bind(W);
  W.removeRigidBody = (b) => { if (!b || b.gone) return; const at = take(b.translation()), q = take(b.rotation()), m = b.mass(), C = []; for (let i = b.numColliders() - 1; i >= 0; i--) { const c = b.collider(i); if (c) C.push([c, take(c.translation()), take(c.rotation())]); } rb(b); freeze(b, BODY, at, q); b.linvel = b.angvel = b.velocityAtPoint = zero; b.mass = () => m; b.isSleeping = () => true; b.isEnabled = () => false; b.numColliders = () => 0; for (const [c, p, r] of C) freeze(c, COLL, p, r); };
  W.removeCollider = (c, wake) => { if (!c || c.gone) return; const p = take(c.translation()), r = take(c.rotation()); rc(c, wake); freeze(c, COLL, p, r); };
}

// Ground floors with shop windows and doorways that stand back: such a building is cut into its upper part, a core behind the deepest opening of
// each side, and pieces along the walls that reach as far out as the drawn wall does there.
function openings(list) {
  const E = 0.03, at = new Map(), C = 32, key = (x, z) => Math.floor(x / C) * 4096 + Math.floor(z / C), out = []; for (const o of list.open) { const k = key((o[0] + o[2]) / 2, (o[1] + o[3]) / 2); if (!at.has(k)) at.set(k, []); at.get(k).push(o); }
  for (const c of list) {
    if (c.kind !== 'building' || c.cyl || c.yaw || c.y - c.hy > 1 || c.hx < 0.9 || c.hz < 0.9 || c.hy < 1.6) { out.push(c); continue; }
    const x0 = c.x - c.hx, x1 = c.x + c.hx, z0 = c.z - c.hz, z1 = c.z + c.hz, y0 = c.y - c.hy, y1 = c.y + c.hy, S = [[], [], [], []]; // sides: x0, x1, z0, z1
    for (let i = Math.floor(x0 / C); i <= Math.floor(x1 / C); i++) for (let j = Math.floor(z0 / C); j <= Math.floor(z1 / C); j++) for (const o of at.get(i * 4096 + j) || []) { const w = o[2] - o[0], d = o[3] - o[1]; if (o[0] < x0 - E || o[2] > x1 + E || o[1] < z0 - E || o[3] > z1 + E) continue; if (w < d) { if (Math.abs(o[0] - x0) < E) S[0].push([o[1], o[3], w, o[4]]); else if (Math.abs(o[2] - x1) < E) S[1].push([o[1], o[3], w, o[4]]); } else if (Math.abs(o[1] - z0) < E) S[2].push([o[0], o[2], d, o[4]]); else if (Math.abs(o[3] - z1) < E) S[3].push([o[0], o[2], d, o[4]]); }
    const all = S.flat(); if (!all.length) { out.push(c); continue; } const D = S.map((L) => L.reduce((m, o) => Math.max(m, o[2]), 0)), h = Math.min(y1, Math.max(...all.map((o) => o[3]))), put = (a, b, ya, e, f, yb) => { if (e - a > 0.01 && f - b > 0.01 && yb - ya > 0.01) out.push({ ...c, x: (a + e) / 2, y: (ya + yb) / 2, z: (b + f) / 2, hx: (e - a) / 2, hy: (yb - ya) / 2, hz: (f - b) / 2 }); };
    put(x0, z0, h, x1, z1, y1); put(x0 + D[0], z0 + D[2], y0, x1 - D[1], z1 - D[3], h);
    S.forEach((L, s) => { if (!D[s]) return; const a0 = s < 2 ? z0 : x0, a1 = s < 2 ? z1 : x1, cut = [...new Set([a0, a1, ...L.flatMap((o) => [o[0], o[1]])])].sort((p, q) => p - q); let from = a0, was = -1; const flush = (to) => { if (was < 0 || was > D[s] - 0.01 || to - from < 0.01) return; if (s === 0) put(x0 + was, from, y0, x0 + D[0], to, h); else if (s === 1) put(x1 - D[1], from, y0, x1 - was, to, h); else if (s === 2) put(from, z0 + was, y0, to, z0 + D[2], h); else put(from, z1 - D[3], y0, to, z1 - was, h); }; // equal neighbours become one piece
      for (const o of L) if (o[3] < h - 0.05) { if (s === 0) put(x0, o[0], o[3], x0 + D[0], o[1], h); else if (s === 1) put(x1 - D[1], o[0], o[3], x1, o[1], h); else if (s === 2) put(o[0], z0, o[3], o[1], z0 + D[2], h); else put(o[0], z1 - D[3], o[3], o[1], z1, h); } // the wall over a lower opening
      for (let i = 0; i + 1 < cut.length; i++) { const m = (cut[i] + cut[i + 1]) / 2; if (cut[i + 1] - cut[i] < 0.005) continue; let d = 0; for (const o of L) if (m > o[0] && m < o[1]) d = Math.max(d, o[2]); if (Math.abs(d - was) > 0.005) { flush(cut[i]); from = cut[i]; was = d; } } flush(a1); });
  }
  return out;
}

export class Physics {
  async init() {
    await RAPIER.init();
    this.R = RAPIER;
    this.world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    safeRemoval(this.world);
    this.world.timestep = 1 / 60;
    this.world.integrationParameters.numSolverIterations = 6;
    this.acc = 0;
    this.handles = new Map(); // collider handle -> user object
    this.eventQueue = new RAPIER.EventQueue(true);
  }

  async addStatic(input) {
    await this.ready; // Rapier may still be on its way while the city is being built
    let R = this.R,
      body = this.world.createRigidBody(R.RigidBodyDesc.fixed());
    this.staticBody = body;
    let list = [];
    for (let c of input.open && input.open.length ? openings(input) : input) {
      if (c.cyl || c.yaw || (c.hx <= 50 && c.hz <= 50)) {
        list.push(c);
        continue;
      }
      let nx = Math.ceil(c.hx / 50),
        nz = Math.ceil(c.hz / 50);
      for (let i = 0; i < nx; i++) {
        for (let j = 0; j < nz; j++) {
          let hx = c.hx / nx,
            hz = c.hz / nz;
          list.push({
            ...c,
            x: c.x - c.hx + hx * (2 * i + 1),
            z: c.z - c.hz + hz * (2 * j + 1),
            hx: hx,
            hz: hz,
          });
        }
      }
    }
    let k = 0;
    for (let c of list) {
      if (!(++k & 31)) await tick();
      let d;
      d = c.cyl ? R.ColliderDesc.cylinder(c.hy, Math.max(c.hx, c.hz)) : R.ColliderDesc.cuboid(c.hx, c.hy, c.hz);
      d.setTranslation(c.x, c.y, c.z);
      if (c.yaw) {
        d.setRotation({
          x: 0,
          y: Math.sin(c.yaw / 2),
          z: 0,
          w: Math.cos(c.yaw / 2),
        });
      }
      d.setFriction(c.kind === 'curb' || c.kind === 'ground' ? 1 : 0.6);
      d.setCollisionGroups(membership(GROUPS.STATIC, 65535));
      let col = this.world.createCollider(d, body);
      this.handles.set(col.handle, {
        kind: c.kind,
        static: true,
      });
    }
    let { x0: X0, x1: X1, z0: Z0, z1: Z1 } = BEACH, { nx: NX, nz: NZ } = GRID,
      heights = new Float32Array((NX + 1) * (NZ + 1));
    for (let i = 0; i <= NX; i++) {
      for (let j = 0; j <= NZ; j++) {
        heights[i * (NZ + 1) + j] = Math.max(-12, bed(X0 + ((X1 - X0) * i) / NX, Z0 + ((Z1 - Z0) * j) / NZ));
      }
      if (i % 16 === 15) await tick();
    }
    let hf = R.ColliderDesc.heightfield(NZ, NX, heights, {
      x: X1 - X0,
      y: 1,
      z: Z1 - Z0,
    });
    hf.setTranslation((X0 + X1) / 2, 0, (Z0 + Z1) / 2);
    hf.setFriction(0.9);
    hf.setCollisionGroups(membership(GROUPS.STATIC, 65535));
    let hc = this.world.createCollider(hf, body);
    this.handles.set(hc.handle, {
      kind: 'sand',
      static: true,
    });
    for (const [ax, a0, a1, e, dir, reach] of EDGES) { // the strips around town and airfield
      const b0 = Math.min(e, e + dir * reach) + 0.0371, b1 = Math.max(e, e + dir * reach) + 0.0371, [x0, x1, z0, z1] = ax === 'x' ? [a0 + 0.0193, a1 + 0.0193, b0, b1] : [b0, b1, a0 + 0.0193, a1 + 0.0193], nx = Math.ceil((x1 - x0) / 4), nz = Math.ceil((z1 - z0) / 4), h = new Float32Array((nx + 1) * (nz + 1));
      for (let i = 0; i <= nx; i++) for (let j = 0; j <= nz; j++) h[i * (nz + 1) + j] = Math.max(-12, Math.min(0.1, bed(x0 + ((x1 - x0) * i) / nx, z0 + ((z1 - z0) * j) / nz)));
      const c = this.world.createCollider(R.ColliderDesc.heightfield(nz, nx, h, { x: x1 - x0, y: 1, z: z1 - z0 }).setTranslation((x0 + x1) / 2, 0, (z0 + z1) / 2).setFriction(0.9).setCollisionGroups(membership(GROUPS.STATIC, 65535)), body); this.handles.set(c.handle, { kind: 'sand', static: true }); await tick();
    }
    for (const [x, z, r] of ISLETS) { const c = this.world.createCollider(R.ColliderDesc.cylinder(4, r - 4).setTranslation(x, -0.55 - 4, z).setCollisionGroups(membership(GROUPS.STATIC, 65535)), body); this.handles.set(c.handle, { kind: 'sand', static: true }); }
    { // the long bridge: road, parapets, pillars (it is closed at the town end, but one can walk or fly there)
      const { ax, az, bx, bz, w, L } = BRIDGE, yaw = Math.atan2(-(bz - az), bx - ax), put = (d, o, y, hx, hy, hz, pitch) => { const c = Math.cos(yaw / 2), s = Math.sin(yaw / 2), p = Math.cos(pitch / 2), q = Math.sin(pitch / 2), t = d / L, b = this.world.createCollider(R.ColliderDesc.cuboid(hx, hy, hz).setTranslation(ax + (bx - ax) * t + Math.sin(yaw) * o, y, az + (bz - az) * t + Math.cos(yaw) * o).setRotation({ x: s * q, y: s * p, z: c * q, w: c * p }).setCollisionGroups(membership(GROUPS.STATIC, 65535)), body); this.handles.set(b.handle, { kind: 'building', static: true }); };
      const cut = [0, 32, 64, 96, 130, 165, 200, 260, L - 260, L - 195, L - 130, L - 65, L]; for (let i = 0; i + 1 < cut.length; i++) { const a = cut[i], b = cut[i + 1], ya = deckY(a), yb = deckY(b), l = Math.hypot(b - a, yb - ya) / 2 + 0.05, p = Math.atan2(yb - ya, b - a); put((a + b) / 2, 0, (ya + yb) / 2 - 0.6, l, 0.6, w / 2, p); for (const e of [-1, 1]) put((a + b) / 2, e * (w / 2 - 0.18), (ya + yb) / 2 + 0.5, l, 0.5, 0.18, p); }
      for (let n = Math.ceil(L / 62), k = 1; k < n; k++) { const d = ((k + 0.5) / n) * L, y = deckY(d) - 1; put(d, 0, (y - 7) / 2, 1.5, (y + 7) / 2, w * 0.31, 0); }
    }
    let fl = R.ColliderDesc.cuboid(6e3, 1, 6e3).setTranslation(0, -12, 0);
    this.world.createCollider(fl, body);
    for (let [e, r, i, a, o] of [
      [HWX.water ? 760 : 607, 0, 1, 921, 0],
      [MAP.x0 - 1.5, 0, 1, 921, 0],
      [(MAP.x0 + 428) / 2 - 1, MAP.z0 - 1.5, (428 - MAP.x0) / 2 + 1, 1, 0],
      [(MAP.x0 + 428) / 2 - 1, MAP.z1 + 1.5, (428 - MAP.x0) / 2 + 1, 1, 0],
      [518, MAP.z0 - 81.5, 90, 1, 0],
      [518, MAP.z1 + 81.5, 90, 1, 0],
      [427, MAP.z0 - 41, 0.5, 41, 0],
      [427, MAP.z1 + 41, 0.5, 41, 0],
    ]) {
      let s = R.ColliderDesc.cuboid(i, 4.75, a).setTranslation(e, -2.25, r);
      s.setCollisionGroups(membership(GROUPS.STATIC, GROUPS.CAR));
      this.world.createCollider(s, body);
    }
  }

  step(dt, onStep, onAfter) {
    this.acc = Math.min(this.acc + dt, 0.1);
    let n = 0;
    while (this.acc >= this.world.timestep && n < 4) {
      if (onStep) onStep(this.world.timestep);
      this.world.step(this.eventQueue);
      if (onAfter) onAfter(this.world.timestep);
      this.acc -= this.world.timestep; n++;
    }
    if (n === 4) this.acc = Math.min(this.acc, this.world.timestep);
    return n;
  }
  get alpha() { return Math.min(1, this.acc / this.world.timestep); }
  // Rays and shape tests only see what was there at the last step. Before the very first one (nothing has moved yet) they see nothing at all.
  fresh() { const w = this.world, t = w.timestep; w.timestep = 1e-5; w.step(); w.timestep = t; }

  ray(ox, oy, oz, dx, dy, dz, maxToi, filterGroups = 0xffff, excludeCollider, excludeBody) {
    const r = new this.R.Ray({ x: ox, y: oy, z: oz }, { x: dx, y: dy, z: dz });
    const hit = this.world.castRayAndGetNormal(r, maxToi, true, undefined, membership(0xffff, filterGroups & ~GROUPS.BUMPER), excludeCollider, excludeBody);
    if (!hit) return null;
    return { toi: hit.timeOfImpact, nx: hit.normal.x, ny: hit.normal.y, nz: hit.normal.z, collider: hit.collider, user: this.handles.get(hit.collider.handle) };
  }

  groundY(x, z, from = 50) {
    const h = this.ray(x, from, z, 0, -1, 0, from + 20, GROUPS.STATIC);
    return h ? from - h.toi : 0;
  }
}
