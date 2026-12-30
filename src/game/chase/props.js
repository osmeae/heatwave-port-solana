// Things the police bring along: the car trailer with its ramp down, the flashing lamp on the roof of an unmarked car, strips of spikes that are thrown and pulled back.
import * as THREE from 'three';
import { GROUPS, membership } from '../../world/physics.js';

const LEN = 7.6, BED = 2.6, HIGH = 1.55, WIDE = 3.3, V = () => new THREE.Vector3();

// flat faces with their own colours, everything in one mesh
function build(faces) {
  const p = [], n = [], c = [], a = V(), b = V(), d = V(), k = new THREE.Color();
  for (const [col, ...q] of faces) { k.set(col); a.set(...q[1]).sub(d.set(...q[0])); b.set(...q[2]).sub(d); a.cross(b).normalize(); for (const i of q.length > 3 ? [0, 1, 2, 0, 2, 3] : [0, 1, 2]) { p.push(...q[i]); n.push(a.x, a.y, a.z); c.push(k.r, k.g, k.b); } }
  const g = new THREE.BufferGeometry(); for (const [name, l] of [['position', p], ['normal', n], ['color', c]]) g.setAttribute(name, new THREE.Float32BufferAttribute(l, 3)); g.computeBoundingSphere(); return g;
}
const box = (L, col, x0, y0, z0, x1, y1, z1) => { // six sides, seen from outside
  L.push([col, [x0, y1, z0], [x0, y1, z1], [x1, y1, z1], [x1, y1, z0]], [col, [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], [col, [x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]], [col, [x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]], [col, [x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]]);
};
// a wheel with its axle along x: tyre, rim, hub
const wheel = (L, x, y, z, r, w, out) => {
  const N = 16, at = (i, q, dx) => [x + dx, y + Math.cos((i / N) * 6.2832) * q, z + Math.sin((i / N) * 6.2832) * q], o = (out * w) / 2;
  for (let i = 0; i < N; i++) {
    const tread = [at(i, r, -w / 2), at(i + 1, r, -w / 2), at(i + 1, r, w / 2), at(i, r, w / 2)], ring = (a, b, d, col) => { const f = [at(i, a, d), at(i, b, d), at(i + 1, b, d), at(i + 1, a, d)]; L.push([col, ...(out > 0 ? f : f.reverse())]); };
    L.push([i % 2 ? '#17181a' : '#1d1e21', ...tread]); ring(r * 0.62, r, o, '#1a1b1e'); ring(r * 0.2, r * 0.62, o * 0.8, i % 4 < 2 ? '#a7abb2' : '#8b9098'); ring(0, r * 0.2, o * 0.9, '#d6d9de');
  }
};
let trailer = null, plain = null;
const material = (g) => { if (!plain) { plain = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, metalness: 0.15 }); g.world.setupMaterial(plain); } return plain; };
// put(x, y, z, yaw): the low end of the ramp is LEN + BED / 2 behind that point, looking at whoever comes along `yaw`
export function trailerAt(g) {
  if (trailer) return trailer; const L = [], w = WIDE / 2, z0 = -LEN - BED / 2, z1 = -BED / 2, z2 = BED / 2, t = 0.16;
  for (const s of [-1, 1]) { const a = s * w, b = s * 0.28, x0 = Math.min(a, b), x1 = Math.max(a, b); L.push(['#5b6068', [x0, 0.03, z0], [x0, HIGH, z1], [x1, HIGH, z1], [x1, 0.03, z0]]); for (let i = 0; i < 9; i++) { const k = (i + 0.5) / 9, z = z0 + LEN * k, y = 0.03 + (HIGH - 0.03) * k + 0.012; L.push([i % 2 ? '#e8b21a' : '#1c1d20', [x0 + 0.06, y, z - 0.13], [x0 + 0.06, y + 0.05, z + 0.13], [x1 - 0.06, y + 0.05, z + 0.13], [x1 - 0.06, y, z - 0.13]]); } } // two tracks with cleats
  for (const s of [-1, 1]) { const x = s * w, o = s * 0.05, q = [[x + o, 0, z0], [x + o, 0.1, z0], [x + o, HIGH + 0.08, z1], [x + o, HIGH - t, z1]]; L.push(['#d8401f', ...(s > 0 ? q : [...q].reverse())]); }
  L.push(['#50555c', [-w, HIGH, z1], [-w, HIGH, z2], [w, HIGH, z2], [w, HIGH, z1]]); L.push(['#2a2c30', [-w, 0, z1], [w, 0, z1], [w, HIGH, z1], [-w, HIGH, z1]]);
  box(L, '#d8401f', -w, HIGH - 0.34, z1, w, HIGH - 0.02, z2); box(L, '#26282c', -0.5, 0.35, z1, 0.5, HIGH - 0.34, z2); for (const s of [-1, 1]) { for (const z of [-0.52, 0.52]) wheel(L, s * (w - 0.17), 0.43, z, 0.43, 0.27, s); box(L, '#d8401f', s * (w - 0.17) - 0.2, 0.98, -1.12, s * (w - 0.17) + 0.2, 1.05, 1.12); box(L, '#3a3d43', s * (w - 0.4) - 0.05, 0.4, z1, s * (w - 0.4) + 0.05, HIGH - 0.34, z1 + 0.1); }
  for (let i = 0; i < 8; i++) box(L, i % 2 ? '#f2f2ee' : '#c8201c', -w + (i * WIDE) / 8, HIGH - 0.32, z2, -w + ((i + 1) * WIDE) / 8, HIGH - 0.06, z2 + 0.03); box(L, '#26282c', -0.12, 0.5, z2, 0.12, 0.68, z2 + 1.5);
  const mesh = new THREE.Mesh(build(L), material(g)); mesh.castShadow = mesh.receiveShadow = true; const R = g.physics.R, W = g.physics.world, hull = R.ColliderDesc.convexHull(new Float32Array([-w, 0, z0, w, 0, z0, -w, 0.03, z0, w, 0.03, z0, -w, HIGH, z1, w, HIGH, z1, -w, HIGH, z2, w, HIGH, z2, -w, 0, z2, w, 0, z2]));
  trailer = {
    mesh, body: null, x: 0, z: 0,
    put(x, y, z, yaw) { this.off(); this.x = x; this.z = z; mesh.position.set(x, y, z); mesh.rotation.y = yaw; g.engine.scene.add(mesh); this.body = W.createRigidBody(R.RigidBodyDesc.fixed().setTranslation(x, y, z).setRotation({ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) })); const c = W.createCollider(hull.setFriction(0.9).setCollisionGroups(membership(GROUPS.STATIC, 65535)), this.body); this.h = c.handle; g.physics.handles.set(c.handle, { kind: 'ramp', static: true }); },
    off() { if (!this.body) return; g.physics.handles.delete(this.h); W.removeRigidBody(this.body); this.body = null; mesh.removeFromParent(); },
  };
  return trailer;
}

// ---------------- the lamp that an unmarked car puts on its roof (the light itself comes with the siren, entities/carfx.js) ----------------
const lamps = []; let lampG = null, lampM = null, lampL = null;
export function beacon(g, v, on = true) {
  let q = lamps.find((l) => l.v === v); if (!on) { if (q) { q.m.removeFromParent(); q.v = null; } return; } if (q) return;
  if (!lampG) { lampG = new THREE.CylinderGeometry(0.075, 0.1, 0.13, 10); lampM = new THREE.MeshBasicMaterial({ color: '#ff2a1c' }); lampL = new THREE.MeshBasicMaterial({ color: '#3a0a08' }); }
  q = lamps.find((l) => !l.v); if (!q) lamps.push((q = { m: new THREE.Mesh(lampG, lampM) })); q.v = v; q.m.position.set((v.model.seatX ?? 0.36) * 0.9, v.T.H + 0.03, (v.model.seatZ ?? 0) - 0.1); v.group.add(q.m); g.audio.play('menu', { pos: v.group.position, vol: 0.4 });
}
export function beaconTick(t) { const b = (t * 4) % 1 < 0.5; for (const l of lamps) if (l.v) { const v = l.v; if (v.stowed || v.dead || !v.police) { l.m.removeFromParent(); l.v = null; continue; } l.m.material = v.siren && b ? lampM : lampL; } }

// ---------------- spikes ----------------
export class Strips {
  constructor(g, chase) { this.g = g; this.C = chase; this.list = []; }
  // from a to b, across a road (Z: the road runs north-south)
  throw(a, b, Z) { const k = this.C.spikeMesh(), s = { k, a, b, Z, t: 0, w: 0, hit: null, old: 0, back: 0 }; this.C.layStrip(k, (a.x + b.x) / 2, (a.z + b.z) / 2, Z ? 'z' : 'x', Math.hypot(b.x - a.x, b.z - a.z)); this.list.push(s); this.grow(s); this.g.audio.play('bullet_metal', { pos: a, vol: 0.7 }); return s; }
  grow(s) { const w = Math.max(0.03, s.w), G = s.k.G, L = Math.hypot(s.b.x - s.a.x, s.b.z - s.a.z); G.scale.set(w, 1, 1); const f = (w * 0.5); G.position.x = s.a.x + (s.b.x - s.a.x) * f; G.position.z = s.a.z + (s.b.z - s.a.z) * f; G.position.y = (s.y ??= G.position.y) + Math.sin(Math.min(1, s.t / 0.42) * Math.PI) * 0.35 * (s.back ? 0 : 1); s.half = (L * w) / 2; }
  tick(dt) {
    for (const s of [...this.list]) {
      s.t += dt; if (!s.back) s.w = Math.min(1, s.t / 0.42); else s.w -= dt / 0.7; if (s.w <= 0) { s.k.G.removeFromParent(); s.k.G.scale.set(1, 1, 1); s.k.G.visible = false; s.k.used = 0; this.list.splice(this.list.indexOf(s), 1); continue; } if (s.t < 0.5 || s.back) this.grow(s);
      if (s.old) { s.old += dt; if (s.old > 3.4) s.back = 1; } if (s.t > 40) s.back = 1;
      const F = this.g.fx; if (F && F.add && !s.back && Math.random() < dt * 40) for (const e of [s.a, s.b]) if (s.w >= 1) F.add.emit({ x: e.x, y: s.y + 0.15, z: e.z }, { x: (Math.random() - 0.5) * 0.4, y: 0.9, z: (Math.random() - 0.5) * 0.4 }, 0.25, 0.22, 0, [8, 1.4, 0.5, 1], [3, 0.2, 0.05, 0], 1, -1); // flares at both ends, so that one sees where it lies
    }
  }
  // called in every step of the physics: whose wheels are on it? Police cars run over it as well, if their driver sleeps
  sub() {
    for (const s of this.list) {
      if (s.w < 0.9 || s.back) continue; const cx = (s.a.x + s.b.x) / 2, cz = (s.a.z + s.b.z) / 2; this.over(s, this.C.pcar(), cx, cz, true); for (const u of this.g.police.units) if (!u.v.dead && !u.v.stowed && !u.out) this.over(s, u.v, cx, cz, false, u);
    }
  }
  over(s, v, cx, cz, mine, u) {
    if (!v || v.hwFlat || v.T.solid) return; const p = v.group.position; if (Math.abs(p.x - cx) + Math.abs(p.z - cz) > s.half + 7) return; if (!mine && u.spk === s) return;
    for (const w of v.wheelDefs || []) { const q = v.group.localToWorld((this._q ||= V()).set(w.x, 0, w.z)), al = s.Z ? q.z - cz : q.x - cx, la = s.Z ? q.x - cx : q.z - cz; if (Math.abs(al) > 0.34 || Math.abs(la) > s.half || q.y > s.y + 0.6) continue; if (mine) { s.hit = v; this.C.flat(v); } else { u.spk = s; if (Math.random() > 0.35 + (u.who ? u.who.err : 0.2)) return; for (let i = 0; i < 4; i++) v.puncture(i); u.hull -= 45; this.C.pop(p); this.g.police.drivers.say(u, 'crash', 2); } return; }
  }
  clear() { for (const s of this.list) { s.k.G.removeFromParent(); s.k.G.scale.set(1, 1, 1); s.k.G.visible = false; s.k.used = 0; } this.list.length = 0; }
}
