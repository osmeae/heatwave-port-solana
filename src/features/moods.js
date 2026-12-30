// What people do with their hands when something happens, laid over whatever body and legs are doing: hands up, over the ears, over the head, in front of the
// mouth, an arm that points, a hand that begs or keeps you off, knocks on a car window, holds an umbrella, the fists of somebody who fights. The recorded gestures (chars/clips2.json) have none of these.
//   mood(c, kind, at)   c: a Character; at: the point (Vector3) he points at or knocks on; kind null = let go. It fades in and out by itself
import * as THREE from 'three';
import { rotWorld, solveTwoBone } from '../entities/characters.js';
import { damp } from '../core/utils.js';
import { HWX } from '../core/hooks.js';

const V = () => new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0), F = V(), R = V(), H = V(), P = V(), T = V(), S = V();
// one arm: s = 1 right, -1 left; (r, u, f) = where the hand goes, metres from `o` to the side, up and forwards; elbow: how far it hangs down and sticks out
function arm(b, s, o, r, u, f, w, low = 0.5, out = 0.35, back = 0) {
  const U = s > 0 ? b.rup : b.lup, E = s > 0 ? b.rfore : b.lfore, W = s > 0 ? b.rhand : b.lhand; if (!U || !W) return;
  T.copy(o).addScaledVector(R, r * s).addScaledVector(UP, u).addScaledVector(F, f); W.getWorldPosition(H); H.lerp(T, w);
  U.getWorldPosition(P); P.addScaledVector(UP, -low).addScaledVector(R, out * s).addScaledVector(F, -back); solveTwoBone(U, E, W, H, P, 1);
}
const POSES = {
  up(b, w, m) { const k = 0.012 * Math.sin(m.t * 19) * m.fear; arm(b, 1, b.rup.getWorldPosition(S), 0.13, 0.36 + k, 0.13, w, 0.25, 0.7); arm(b, -1, b.lup.getWorldPosition(S), 0.13, 0.36 - k, 0.13, w, 0.25, 0.7); },
  ears(b, w) { rotWorld(b.neck, R, -0.22 * w); b.head.getWorldPosition(S); arm(b, 1, S, 0.135, 0.05, 0.075, w, 0.35, 0.8, -0.25); arm(b, -1, S, 0.135, 0.05, 0.075, w, 0.35, 0.8, -0.25); },
  head(b, w) { rotWorld(b.spine2, R, -0.2 * w); rotWorld(b.neck, R, -0.4 * w); b.head.getWorldPosition(S); arm(b, 1, S, 0.07, 0.15, -0.05, w, 0.2, 0.75, -0.3); arm(b, -1, S, 0.07, 0.13, -0.07, w, 0.2, 0.75, -0.3); },
  mouth(b, w) { b.head.getWorldPosition(S); arm(b, 1, S, 0.02, -0.02, 0.14, w, 0.6, 0.35); arm(b, -1, S, 0.02, -0.04, 0.15, w, 0.6, 0.35); },
  beg(b, w, m) { const k = 0.02 * Math.sin(m.t * 6); b.spine2.getWorldPosition(S); arm(b, 1, S, 0.17, 0.05 + k, 0.42, w, 0.6, 0.3); arm(b, -1, S, 0.17, 0.05 - k, 0.42, w, 0.6, 0.3); },
  point(b, w, m) { b.rup.getWorldPosition(S); T.copy(m.at).sub(S).normalize(); const l = 0.52, r = T.dot(R), f = T.dot(F); arm(b, 1, S, r * l, T.y * l, f * l, w, 0.4, 0.3); },
  knock(b, w, m) { b.rup.getWorldPosition(S); const k = Math.max(0, Math.sin(m.t * 15)) * 0.16; T.copy(m.at).sub(S); const l = Math.min(0.5, T.length()); T.normalize(); arm(b, 1, S, T.dot(R) * (l - k), T.y * (l - k) + 0.1 + k * 0.5, T.dot(F) * (l - k), w, 0.3, 0.4); },
  guard(b, w, m, c) { // fists before the chin; the right one belongs to the punch while it is under way
    const q = c.punchT > 0 ? Math.min(1, c.punchT / 0.14, (1 - c.punchT) / 0.22) : 0, k = 0.012 * Math.sin(m.t * 7), W = w * (1 - Math.max(0, q)); b.head.getWorldPosition(S); if (W > 0.02) arm(b, 1, S, 0.1, -0.13 + k, 0.2, W, 0.6, 0.22); b.head.getWorldPosition(S); arm(b, -1, S, 0.09, -0.1 - k, 0.31, w, 0.6, 0.22);
  },
  hold(b, w) { b.rup.getWorldPosition(S); arm(b, 1, S, -0.03, -0.16, 0.27, w, 0.6, 0.12); }, // the handle of an umbrella
};
export function mood(c, kind, at, fear = 1) {
  let m = c._mood;
  if (!m) { if (!kind || c.after) return null; m = c._mood = { k: kind, w: 0, on: 1, t: Math.random() * 6, at: V(), fear }; m.f = (dt) => pose(c, m, dt); c.after = m.f; }
  if (!kind) { m.on = 0; return m; }
  if (m.k !== kind) { if (m.w > 0.12 && m.on !== -1) { m.next = kind; m.on = 0; if (at) m.at.copy(at); return m; } m.k = kind; } // first the old one goes
  m.on = 1; m.next = null; m.fear = fear; if (at) m.at.copy(at); return m;
}
HWX.moods = mood;
export const moodOf = (c) => (c._mood && c._mood.on ? c._mood.k : null);
function pose(c, m, dt) {
  m.t += dt; m.w = damp(m.w, m.on ? 1 : 0, m.on ? 7 : 6, dt);
  if (!m.on && m.w < 0.1 && m.next) { m.k = m.next; m.next = null; m.on = 1; }
  if ((!m.on && m.w < 0.02) || c.ragdoll) { if (c.after === m.f) c.after = null; c._mood = null; return; }
  const b = c.bones; if (!b.rup || !b.lup || !b.head || c.drive || c.blend || c.hwD > 45) return;
  c.root.updateMatrixWorld(true); F.set(Math.sin(c.heading), 0, Math.cos(c.heading)); R.set(-Math.cos(c.heading), 0, Math.sin(c.heading)); POSES[m.k](b, m.w * m.w * (3 - 2 * m.w), m, c);
}
