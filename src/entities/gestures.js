// What people can do with arms, back and head while they stand, walk or run. Any code may start one, for anybody (people, officers, the player):
//     HWX.gesture(c, name, { sec: 2, at: Vector3, k: 1 })      c = the person's body (ped.c, player.c); sec = how long (0: until HWX.gesture(c, null)); at = what it is about
//   ears      both hands over the ears, shoulders up (sirens, shots, a jet)            cower     crouched, arms over the head (shooting close by)
//   shield    one arm in front of the face, turned away (blast, a car that comes close) duck      a short flinch into the knees (a shot, a horn)
//   point     arm out towards `at`, looks there                                        hail      arm up high and waving (stop a car, call somebody)
//   back      looks back over the shoulder, also while running away (`at`)             mouth     hand in front of the mouth (shock)
//   hips      hands on the hips (waiting, angry)                                       cross     arms crossed (waiting, bored)
//   fist      shakes a fist (at a driver)                                              knees     hands on the knees, out of breath
//   beckon    waves somebody closer                                                    stop      flat hand held out: stop
// From recordings (they take the whole body when it stands, the arms when it walks):   film, call, text (the phone), shrug, wave, cheer, clap, laugh, nervous, talk, angry, dance, stretch
// Others: HWX.cb.flinch(c, dx, dz, 1, part) = hit by something · HWFALL.stumble(c, x, z, k) = trips that way · STRIKES (strikes.js): start(c, 'jab' | 'cross' | 'hook' | 'kick' …)
import { X, G, turn, reach, rotV } from './body.js';
import { J } from './motion.js';
import { clamp, smooth, angWrap } from '../core/utils.js';
import { HWX } from '../core/hooks.js';

// A = the pose. fwd, turn, side: back forward, turned, to the side (radians); dip: into the knees (0..1); up: shoulders; nod, look: the head
// R, L = hand [to the outside, up, forward] in cm from `from` (0 = the shoulder of that arm, 1 = the head, 2 = the hips); e = elbow [out, up, forward]; f = fingers and p = palm [out, up, forward]
const A = {
  ears: { fwd: 0.2, dip: 0.1, up: 0.25, nod: 0.3, from: 1, R: [10, 4, 1], L: [10, 4, 1], e: [0.9, -0.35, 0.35], f: [-0.1, 0.9, -0.35], p: [-1, 0, 0] },
  cower: { fwd: 0.62, dip: 1.15, up: 0.3, nod: 0.45, from: 1, R: [5, 14, -5], L: [5, 12, -7], e: [0.75, 0.1, 0.8], f: [-0.7, 0.2, -0.7], p: [-0.2, -1, 0] },
  shield: { fwd: 0.14, turn: -0.35, side: 0.1, dip: 0.16, nod: 0.25, from: 1, R: [-6, 6, 22], L: [22, -24, 10], e: [0.9, 0.1, 0.5], f: [-0.9, 0.45, 0], p: [0, 0.1, 1], eL: [0.6, -0.8, 0], quick: 1 },
  duck: { fwd: 0.35, dip: 0.42, up: 0.3, nod: 0.3, from: 1, R: [18, -14, 14], L: [18, -14, 14], e: [0.7, -0.7, 0.1], f: [-0.4, 0.9, 0.1], p: [-0.6, 0, 0.8], quick: 1, sec: 0.6 },
  hail: { fwd: -0.04, side: -0.06, from: 0, R: [8, 52, 12], e: [0.7, 0.1, 0.3], f: [0, 1, 0], p: [0, 0, 1], wave: [16, 7] },
  mouth: { fwd: 0.06, nod: 0.05, from: 1, R: [-1, -9, 13], e: [0.5, -0.85, 0.2], f: [-0.75, 0.6, 0.1], p: [0, 0, -1] },
  hips: { from: 2, R: [17, 14, 2], L: [17, 14, 2], e: [1, 0.1, -0.35], f: [-0.5, -0.5, 0.5], p: [-0.9, 0.1, -0.2] },
  cross: { fwd: 0.03, from: 0, R: [-26, -21, 21], L: [-24, -17, 24], e: [0.75, -0.6, 0.15], f: [-1, 0.1, -0.1], p: [0, -0.1, -1] },
  fist: { fwd: 0.1, from: 0, R: [4, 20, 34], e: [0.6, -0.6, 0.1], f: [-0.1, 1, 0.1], p: [-1, 0, 0], wave: [0, 9, 7], hold: 'fist' },
  knees: { fwd: 0.85, dip: 0.3, nod: -0.4, from: 2, R: [9, -30, 24], L: [9, -30, 24], e: [0.8, 0.1, -0.3], f: [-0.2, -0.8, 0.6], p: [0, -0.5, -0.9], pant: 1 },
  beckon: { from: 0, R: [4, 6, 44], e: [0.5, -0.8, 0], f: [0, 0.75, 0.6], p: [0, 0.6, -0.8], wave: [0, 8, 9] },
  stop: { fwd: -0.03, from: 0, R: [-6, 4, 58], e: [0.4, -0.8, 0], f: [0, 1, 0.1], p: [0, 0, 1] },
  point: { from: 0, R: [0, 0, 0], e: [0.4, -0.8, 0], at: 1, hold: 'point' },
  back: { from: 0, at: 1, look: 1 },
};
const CLIP = { film: 'm_take_picture', call: 0, text: 0, shrug: ['m_gestic_shrug_01', 1], wave: ['m_wave_01', 1], cheer: ['m_cheer_01'], clap: ['m_claphands_01'], laugh: ['m_gestic_laugh_low'], nervous: ['m_idle_nervous_01'], talk: ['m_gestic_talk_neutral_04'], angry: ['m_gestic_talk_angry_01'], dance: ['m_dancing_neutral'], stretch: ['m_idle_stretch_arms_01', 1] };
export const GESTURES = [...Object.keys(A), ...Object.keys(CLIP)];

export function gesture(c, name, o = {}) {
  if (!c || c.ragdoll) return false; if (!name) { if (c.act) c.act.end = c.act.t; if (c.gesture && c.gesture.mine) c.stopGesture(0.4); if (c.onPhone) c.phone(null); return true; }
  if (name in CLIP) { if (name === 'film' || name === 'call' || name === 'text') { c.phone(name === 'call' ? 'talk' : name); if (o.sec) c.phoneT = o.sec; return true; } const [clip, once] = CLIP[name], a = c.playGesture(clip, !once, 0.35, false, !!once); if (a) { a.mine = 1; if (!once) a.left = o.sec || 0; } return !!a; }
  const K = A[name]; if (!K) return false; const was = c.act; c.act = { K, name, yaw: 0, t: was && was.K === K ? was.t : 0, w: was ? was.w * (was.K === K ? 1 : 0.4) : 0, end: (o.sec ?? K.sec ?? 2) || 1e9, at: o.at ? (o.at.clone ? o.at : null) : null, k: o.k ?? 1, s: Math.random() * 6 }; if (K.quick) c.snap = Math.max(c.snap || 0, 1); return true;
}
HWX.gesture = gesture;

// before the joints are walked down
export function actTorso(c, dt, moveHips) {
  const a = c.act, K = a.K; a.t += dt; const on = a.t < a.end, rate = K.quick ? 9 : 5.5; a.w = clamp(a.w + (on ? rate : -4) * dt, 0, 1); if (!on && a.w <= 0) { c.act = null; return; } const w = smooth(0, 1, a.w) * a.k, run = 1 - 0.6 * c.runW, still = 1 - c.gw;
  let yaw = K.turn || 0; if (K.at && a.at) { const R = c.root.position; let y = angWrap(Math.atan2(a.at.x - R.x, a.at.z - R.z) - c.heading); if (Math.abs(y) > 2.5 && y * a.yaw < 0) y = -y; /* straight behind him: always over the same shoulder */ a.yaw = y; yaw = K.look ? clamp(y, -2.4, 2.4) * 0.36 : clamp(y, -1, 1) * 0.35; if (K.look) { turn(J.neck, 0, 1, 0, clamp(y, -2.4, 2.4) * 0.24 * w); turn(J.head, 0, 1, 0, clamp(y, -2.4, 2.4) * 0.24 * w); } }
  const d = (K.dip || 0) * w * (0.35 + 0.65 * still); if (d) { moveHips(0, -0.3 * d, -0.07 * d); turn(J.pelvis, 1, 0, 0, 0.25 * d); }
  const f = (K.fwd || 0) * w * run + (K.pant ? Math.sin(a.t * 7.5) * 0.035 * w : 0); if (f) { turn(J.spine, 1, 0, 0, f * 0.3); turn(J.spine1, 1, 0, 0, f * 0.4); turn(J.spine2, 1, 0, 0, f * 0.3); } if (yaw) { turn(J.spine1, 0, 1, 0, yaw * 0.5 * w); turn(J.spine2, 0, 1, 0, yaw * 0.5 * w); } if (K.side) turn(J.spine1, 0, 0, 1, -K.side * w);
  if (K.up) { turn(J.lclav, 0, 0, 1, K.up * w); turn(J.rclav, 0, 0, 1, -K.up * w); } if (K.nod) { turn(J.neck, 1, 0, 0, K.nod * 0.5 * w); turn(J.head, 1, 0, 0, K.nod * 0.5 * w); }
}
const V = new Float64Array(3);
// after the feet have been put down: the hands. Directions turn with the chest
export function actArms(c, rig) {
  const a = c.act; if (!a) return; const K = a.K, w = smooth(0, 1, a.w) * Math.min(1, a.k); if (!K.R || w < 0.003) return; rotV(V, G, 12, rig.fwd[0], rig.fwd[1], rig.fwd[2]); const l = Math.hypot(V[0], V[2]) || 1, fx = V[0] / l, fz = V[2] / l; // where the chest looks
  for (let i = 0; i < 2; i++) {
    const T = i ? K.L : K.R; if (!T) continue; const up = i ? J.lup : J.rup, s = i ? 1 : -1, h = (up + 2) * 3, o = (K.from === 1 ? J.head : K.from === 2 ? 0 : up) * 3, e = (i && K.eL) || K.e, wv = K.wave && !i ? Math.sin(a.t * (K.wave[2] || 8) + a.s) : 0; let ox = T[0] + (K.wave ? wv * K.wave[0] : 0), oy = T[1] + (K.wave && K.wave[2] ? wv * K.wave[1] : 0), oz = T[2];
    let tx, ty, tz, gx, gy, gz, px, py, pz; const out = (x, z, q) => (q ? x * s * -fx + z * fz : x * s * fz + z * fx); // (x to the outside of this arm, z forward) turned with the chest
    if (K.at && !i) { const y = a.at ? clamp(a.yaw, -1.9, 1.9) : 0, L = (rig.len[up + 1] + rig.len[up + 2]) * 0.97, rise = a.at ? clamp((a.at.y - c.root.position.y - 1.4) / Math.max(1, Math.hypot(a.at.x - c.root.position.x, a.at.z - c.root.position.z)), -0.5, 1.1) : 0, n = Math.hypot(1, rise); gx = Math.sin(y) / n; gy = rise / n; gz = Math.cos(y) / n; tx = X[o] + gx * L; ty = X[o + 1] + gy * L; tz = X[o + 2] + gz * L; px = gz * 0.4; py = -0.9; pz = -gx * 0.4; }
    else { ox *= 0.01; oy *= 0.01; oz *= 0.01; tx = X[o] + out(ox, oz); ty = X[o + 1] + oy; tz = X[o + 2] + out(ox, oz, 1); gx = out(K.f[0], K.f[2]); gy = K.f[1]; gz = out(K.f[0], K.f[2], 1); px = out(K.p[0], K.p[2]); py = K.p[1]; pz = out(K.p[0], K.p[2], 1); }
    reach(rig, up, up + 1, up + 2, X[h] + (tx - X[h]) * w, X[h + 1] + (ty - X[h + 1]) * w, X[h + 2] + (tz - X[h + 2]) * w, out(e[0], e[2]), e[1], out(e[0], e[2], 1)); c.hand(up + 2, gx, gy, gz, px, py, pz, w);
  }
}
