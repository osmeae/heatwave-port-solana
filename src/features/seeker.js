// The seeking head of a missile: where it steers, and how one gets rid of it. Used by ordnance.js for everything that is guided.
//   A missile has: target() (the point it wants), who (the aircraft or car it follows), turn (rad/s at most), pull (m/s² sideways at most), view (how far off its nose it
//   can still see, rad), shy (it can be shaken off: the missiles of the others).
//   It leads: it flies to where the target will be, so whoever goes straight ahead is hit. A shy one loses its target for good when
//     - the target turns hard while the missile is close (between a quarter of a second and TURN_AT seconds away). "Hard" is what the aircraft really does: how strongly
//       its path bends (m/s²), never which keys are pressed. A turn that ends too early does not help: the missile has time to follow
//     - it has flown past, or a house or hill stands between them.
//   o.tgo = seconds until it arrives (for the warning on the screen, missile-warn.js), o.lost = why it no longer follows.
import * as THREE from 'three';
import { GROUPS } from '../world/physics.js';
import { HWX } from '../core/hooks.js';

const V = () => new THREE.Vector3(), _T = V(), _R = V(), _d = V(), _aim = V(), _v = V(), clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
export const TURN_AT = 2.4, STRAIN = 0.42; // seconds before it arrives from which on a hard turn counts · how long it has to be (s, at just the needed strength; twice as hard = half as long)

// how fast a thing moves: an aircraft, the police helicopter, a car
export function velocityOf(w, out) {
  if (!w) return out.set(0, 0, 0); if (w.isPlane || w.rotor || w.sky) return w.vel ? out.copy(w.vel) : out.set(0, 0, 0);
  if (w.velocity) { const v = w.velocity(); return out.set(v.x, v.y, v.z); } return w.vel ? out.copy(w.vel) : out.set(0, 0, 0);
}
// sideways pull (m/s²) that shakes a missile off at this speed: 18 degrees a second for a helicopter (it reaches that half a second after the key), three g for a jet
export const hardTurn = (speed) => clamp(speed * 0.32, 6, 30);

export function lose(o, why) { if (o.lost) return; o.lost = why; o.lostT = 0; o.drop = 5; o.life = Math.min(o.life, o.t + 2.6); }

export function steer(o, dt) {
  if (o.lost) { o.lostT += dt; if (o.away && o.lostT < 0.8) { const s = o.v.length() || 1; o.v.divideScalar(s).addScaledVector(o.away, 0.4 * dt).normalize().multiplyScalar(s); } return; } // (it overshoots to the outside of his turn)
  if (!o.target || o.t < 0.12) return;
  const at = o.target(); if (!at) { if (o.shy) lose(o, 'gone'); return; } _T.copy(at); const k = (o.k ||= { v: V(), v0: V(), a: V(), n: 0, strain: 0, blind: 0, rayT: 0 });
  velocityOf(o.who, k.v); if (k.n++) { _v.copy(k.v).sub(k.v0).divideScalar(dt || 1); if (_v.lengthSq() < 9e4) k.a.lerp(_v, 1 - Math.exp(-14 * dt)); } k.v0.copy(k.v);
  _R.copy(_T).addScaledVector(k.v, -dt).sub(o.p); /* (the target has already moved in this picture, the missile has not) */ const d = _R.length() || 1, s = o.v.length() || 1, close = -(_R.dot(_v.copy(k.v).sub(o.v)) / d); o.d = d; o.tgo = d / Math.max(close, 25);
  // where will it be? (the way of the target plus the way of the missile, solved for the time)
  const u = o.max && o.max > s ? (s + o.max) / 2 : s, A = k.v.lengthSq() - u * u, B = 2 * _R.dot(k.v), C = d * d; let t = d / u; if (Math.abs(A) > 1) { const q = B * B - 4 * A * C; if (q >= 0) { const r = Math.sqrt(q), t1 = (-B - r) / (2 * A), t2 = (-B + r) / (2 * A); t = Math.max(t1, t2) > 0 ? (Math.min(t1, t2) > 0 ? Math.min(t1, t2) : Math.max(t1, t2)) : t; } } _aim.copy(_R).addScaledVector(k.v, clamp(t, 0, 7)).normalize();
  _d.copy(o.v).divideScalar(s); _R.divideScalar(d); const off = Math.acos(clamp(_d.dot(_R), -1, 1));
  if (o.shy) {
    if (o.t > 0.6 && d > 30 && off > (o.view || 1)) return lose(o, 'past');
    const sp = k.v.length(), pull = sp > 12 ? Math.sqrt(Math.max(0, k.a.lengthSq() - (k.a.dot(k.v) / sp) ** 2)) : 0, need = hardTurn(sp); // only what bends the path counts, not braking
    if (o.tgo < TURN_AT && o.tgo > 0.25) { if (pull > need) k.strain += dt * Math.min(2, pull / need); else k.strain = Math.max(0, k.strain - dt); if (k.strain > STRAIN) { o.away = k.a.clone().addScaledVector(k.v, -k.a.dot(k.v) / (sp * sp)).normalize().negate(); return lose(o, 'turn'); } }
    if ((k.rayT -= dt) <= 0) { k.rayT = 0.1; const g = HWX.g, w = o.who && o.who.body, h = d > 25 && g.physics.ray(o.p.x, o.p.y, o.p.z, _R.x, _R.y, _R.z, d - 12, GROUPS.STATIC, undefined, w || undefined); k.blind = h ? k.blind + 0.1 : 0; if (k.blind > 0.3) return lose(o, 'hidden'); }
  }
  if (d < s * dt * 1.6) return; // there within this picture: straight on
  const w = Math.acos(clamp(_d.dot(_aim), -1, 1)), max = Math.min(o.turn, o.pull ? o.pull / s : 9) * dt; if (w > 1e-4 && w < 2.6) { const q = Math.min(1, max / w), n = Math.sin(w); if (n > 1e-3) { const a = Math.sin((1 - q) * w) / n, b = Math.sin(q * w) / n; _d.multiplyScalar(a).addScaledVector(_aim, b).normalize(); } else _d.lerp(_aim, q).normalize(); o.v.copy(_d).multiplyScalar(s); }
}

// how near does it come to something that flies, while both move during this frame? Returns the part of the frame (0..1), or -1 when it stays farther away than r
const _m = V(), _r = V();
export function meets(o, p, vel, r, dt) {
  _m.copy(o.p).sub(p).addScaledVector(vel, dt); _r.copy(o.v).sub(vel).multiplyScalar(dt); const l = _r.lengthSq(), u = l > 1e-9 ? clamp(-_m.dot(_r) / l, 0, 1) : 0; return _m.addScaledVector(_r, u).lengthSq() < r * r ? u : -1;
}
