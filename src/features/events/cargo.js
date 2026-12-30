// A load that is spilled over the street: rubber ducks, oranges, melons or fireworks. Small balls with a light physics of their own (gravity, bouncing, rolling);
// cars and people kick them about. One instanced mesh for all. They lie there for a while after the event and go when nobody looks.
import * as THREE from 'three';
import { HWX } from '../../core/hooks.js';
import { shot, glow, ground, seesIt, rnd, pick, hyp, lean, G, K, V, TAU } from './stage.js';

const MAX = 90, L = [], _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _s = new V(), _p = new V(), _v = new V(), _c = new V();
const KINDS = {
  ducks: { r: 0.17, bounce: 0.5, roll: 0.5, up: 1, make: (k) => { k.cyl(0, 0, 0, 0.1, 0.17, 0.09, 10, 0xffc21a).cyl(0, 0.09, 0, 0.17, 0.1, 0.09, 10, 0xffcc2e).cyl(0, 0.17, 0.07, 0.075, 0.095, 0.07, 9, 0xffcc2e).cyl(0, 0.24, 0.07, 0.095, 0.04, 0.09, 9, 0xffd23d).box(-0.045, 0.22, 0.15, 0.045, 0.245, 0.24, 0xe8551c).box(-0.075, 0.26, 0.125, -0.045, 0.29, 0.155, 0x111111).box(0.045, 0.26, 0.125, 0.075, 0.29, 0.155, 0x111111); }, hit: (p) => shot('bark_small', p, 0.05, { rate: 2.6 + rnd() * 0.6, gap: 0.08 }) },
  oranges: { r: 0.12, bounce: 0.35, roll: 0.25, make: (k) => ball(k, 0.12, 0xf08a1c, 0x3f7a2a), hit: null },
  melons: { r: 0.2, bounce: 0.22, roll: 0.35, make: (k) => ball(k, 0.2, 0x2f6b34, 0x8fb86a), hit: (p) => shot('bodyhit', p, 0.12, { rate: 1.3, gap: 0.09 }) },
};
function ball(k, r, col, tip) { const n = 5; for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI, b = ((i + 1) / n) * Math.PI, y0 = r - Math.cos(a) * r, y1 = r - Math.cos(b) * r; k.cyl(0, y0, 0, Math.max(0.001, Math.sin(a) * r), Math.max(0.001, Math.sin(b) * r), y1 - y0, 9, i % 2 && tip === 0x8fb86a ? tip : col, 0); } }
const meshes = {}; let boomT = 0, booms = 0, at = null;

// n things out of a box around a point, thrown along (vx, vz)
export function spill(kind, x, y, z, vx, vz, n) {
  if (kind === 'fireworks') { at = new V(x, y, z); booms = lean() ? 16 : 34; boomT = 0.1; return; }
  const D = KINDS[kind]; n = Math.min(n, lean() ? 26 : MAX); L.length = 0; for (let i = 0; i < n; i++) L.push({ D, kind, x: x + (rnd() - 0.5) * 2.4, y: y + rnd() * 1.6, z: z + (rnd() - 0.5) * 2.4, vx: vx * (0.4 + rnd() * 0.7) + (rnd() - 0.5) * 7, vy: 1.5 + rnd() * 5, vz: vz * (0.4 + rnd() * 0.7) + (rnd() - 0.5) * 7, h: rnd() * TAU, tx: rnd() * TAU, tz: 0, gy: null, gt: 0, on: 0, k: 0.85 + rnd() * 0.35, age: 0 });
}
export const spilled = () => L.length;
export const loads = Object.keys(KINDS).concat('fireworks');
function mesh(kind) { if (meshes[kind]) return meshes[kind]; const k = new (K().MK)(); k.at(0, 0, 0); KINDS[kind].make(k); const m = new THREE.InstancedMesh(k.geo(k.s), K().vmat(), MAX); m.count = 0; m.frustumCulled = false; m.receiveShadow = true; m.name = 'hwLoad'; K().scene().add(m); return (meshes[kind] = m); }

// one shell of the fireworks lorry: along the ground, against walls, into the sky
function rocket() {
  const a = rnd() * TAU, e = rnd() * 1.4, d = 9 + rnd() * 26, c = pick([[1, 0.25, 0.2], [1, 0.75, 0.2], [0.3, 0.6, 1], [0.35, 1, 0.45], [1, 0.35, 0.85]]), p = _p.set(at.x + Math.sin(a) * Math.cos(e) * d, at.y + 1.5 + Math.sin(e) * d, at.z + Math.cos(a) * Math.cos(e) * d).clone(), n = lean() ? 22 : 46;
  for (let i = 0; i < 5; i++) glow(_c.lerpVectors(at, p, i / 5), _v.set(0, 0.5, 0), 0.3, 0.3, 0, [6, 4, 2, 1], [2, 1, 0.3, 0], 1); for (let i = 0; i < n; i++) { const u = rnd() * 2 - 1, b = rnd() * TAU, r = Math.sqrt(1 - u * u), s = 9 + rnd() * 5; glow(p, _v.set(r * Math.cos(b) * s, u * s, r * Math.sin(b) * s), 0.9 + rnd() * 0.6, 0.5, -0.2, [c[0] * 8, c[1] * 8, c[2] * 8, 1], [c[0], c[1], c[2], 0], 1.1, 4); }
  G().audio.play('firework', { pos: p, vol: 0.6 }); G().fx.flash(p, new THREE.Color(...c), 900, 0.3, 40); if (rnd() < 0.3) G().peds.panic(at, null, 45);
}
HWX.tick.push((g, dt) => {
  if (!(dt > 0) || g.state !== 'play') return; dt = Math.min(dt, 0.05); if (booms > 0 && (boomT -= dt) <= 0) { booms--; boomT = 0.08 + rnd() * 0.34; rocket(); }
  if (!L.length) { for (const k in meshes) if (meshes[k].visible) meshes[k].visible = false; return; }
  const P = g.player, me = P.renderPos, D = L[0].D, m = mesh(L[0].kind); m.visible = true; const fast = []; for (const v of g.vehicles.list) { if (v.stowed || !v.T || hyp(v.pos.x - L[0].x, v.pos.z - L[0].z) > 90) continue; const w = v.velocity(); if (hyp(w.x, w.z) > 1) fast.push([v, w.x, w.z]); }
  let i = 0; for (const c of L) {
    c.age += dt; if ((c.gt -= dt) <= 0) { c.gt = 0.25 + rnd() * 0.2; c.gy = ground(c.x, c.z, Math.max(1, c.y + 0.6)); }
    for (const [v, wx, wz] of fast) { if (Math.abs(v.pos.x - c.x) > 4 || Math.abs(v.pos.z - c.z) > 4 || v.gapTo(c.x, c.z) > 0.12) continue; const f = 0.75 + rnd() * 0.5, o = hyp(c.x - v.pos.x, c.z - v.pos.z) || 1; c.vx = wx * f + ((c.x - v.pos.x) / o) * 3; c.vz = wz * f + ((c.z - v.pos.z) / o) * 3; c.vy = 1.5 + rnd() * 3 + hyp(wx, wz) * 0.16; c.on = 0; if (D.hit) D.hit(c); break; }
    if (P.state === 'foot' && Math.abs(c.x - me.x) < 0.5 && Math.abs(c.z - me.z) < 0.5 && Math.abs(c.y - me.y) < 0.5) { const sp = P.vel ? hyp(P.vel.x, P.vel.z) : 1, a = Math.atan2(c.x - me.x, c.z - me.z); c.vx = Math.sin(a) * (1 + sp); c.vz = Math.cos(a) * (1 + sp); c.vy = 0.6 + sp * 0.35; c.on = 0; if (D.hit && sp > 1) D.hit(c); }
    if (c.on !== 2) { c.vy -= 12 * dt; c.x += c.vx * dt; c.z += c.vz * dt; c.y += c.vy * dt; const s = hyp(c.vx, c.vz); if (c.y < c.gy) { c.y = c.gy; if (c.vy < -1.6) { c.vy *= -D.bounce; if (D.hit && rnd() < 0.12) D.hit(c); } else c.vy = 0; const k = Math.exp(-(D.roll + 0.5) * dt * (c.vy === 0 ? 2.2 : 6)); c.vx *= k; c.vz *= k; if (s < 0.12 && c.vy === 0) { c.on = 2; } } c.tx += (s / D.r) * dt * (D.up ? 0.55 : 1); if (s > 0.2) c.h = Math.atan2(c.vx, c.vz); if (D.up && c.y <= c.gy + 0.02 && s < 1.2) c.tx = 0; }
    _q.setFromEuler(_e.set(c.tx, c.h, 0, 'YXZ')); _s.setScalar(c.k); _p.set(0, -D.r, 0).applyQuaternion(_q); _m.compose(_c.set(c.x + _p.x, c.y + D.r + _p.y, c.z + _p.z), _q, _s); m.setMatrixAt(i++, _m);
  }
  m.count = i; m.instanceMatrix.needsUpdate = true;
  if (L[0].age > 100) for (let k = L.length - 1; k >= 0; k--) if (!seesIt(L[k].x, L[k].z, 0.3, 90)) L.splice(k, 1);
});
