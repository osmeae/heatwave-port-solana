// Motion clips for the people: original Rocketbox .fbx files (MIT, github.com/microsoft/Microsoft-Rocketbox) -> two small files.
//   node tools/pack_clips.mjs <folder with all_animations_max_motextr_* inside> <out dir (public/assets/chars)> [meshoptimizer package]
// chars/clips.json   what the first picture needs (walking, running, standing, sitting, phone)
// chars/clips2.json  gestures and variety, loaded in the background
//
// What it does: samples every joint at 30 frames a second in the skeleton's own local rotations (no re-basing on somebody else's rest pose:
// that mistake bent arms and knees by up to 60 degrees in the first version), keeps the bounce and sway of the hips, takes out the way
// travelled, finds when each foot stands on the ground, and makes seamless loops out of the long idle recordings.
import fs from 'node:fs'; import path from 'node:path'; import { pathToFileURL } from 'node:url';
import * as T from 'three';
globalThis.window = globalThis.self = globalThis; globalThis.document = { createElementNS: () => ({ style: {}, addEventListener() {}, removeEventListener() {} }) };
const { FBXLoader } = await import('three/examples/jsm/loaders/FBXLoader.js');
const [, , SRC, OUT, PKG = '/tmp/load/npm/node_modules/meshoptimizer'] = process.argv, FPS = 30;
const pkg = JSON.parse(fs.readFileSync(path.join(PKG, 'package.json'))); const { MeshoptEncoder } = await import(pathToFileURL(path.join(PKG, pkg.exports?.['.']?.import || pkg.module || pkg.main)).href); await MeshoptEncoder.ready;

// ---------------- which clips ----------------
// name, folder, set (1 = start, 2 = later), kind: loco (walk / run cycle) · loop (standing, sitting, talking) · once · options
const L = [], add = (set, kind, dir, names, o = {}) => names.split(' ').forEach((n) => L.push({ n, set, kind, dir, ...o }));
add(1, 'loco', 'xy', 'm_walk_neutral_01 m_walk_neutral_03 m_walk_stroll_01 m_walk_cool_01 m_walk_fast_01 m_run_slow_01 m_run_neutral_01 m_run_fast_01');
add(1, 'loco', 'xy', 'f_walk_neutral_01 f_walk_neutral_03 f_walk_stroll_01 f_walk_cool_01 f_walk_fast_01 f_run_slow_01 f_run_neutral_01 f_run_fast_01');
add(1, 'loop', 'static', 'm_idle_breathe_01 m_idle_neutral_01 f_idle_breathe_01 f_idle_neutral_01', { len: 9 });
add(1, 'loop', 'static', 'm_sit_chair_breathe_01 f_sit_chair_breathe_01', { len: 6 });
add(1, 'loop', 'xyz', 'm_cell_phone_talk_02 f_cell_phone_talk_01', { len: 10 });
add(2, 'loco', 'xy', 'm_walk_neutral_02 m_walk_slow_01 m_walk_slow_02 m_walk_stroll_02 m_walk_cool_02 m_walk_fast_02 m_walk_bruised m_walk_drunk m_run_neutral_02 m_run_injured');
add(2, 'loco', 'xy', 'f_walk_neutral_02 f_walk_slow_01 f_walk_stroll_02 f_walk_self-assured f_walk_injured f_run_neutral_02');
add(2, 'loop', 'static', 'm_idle_breathe_02 m_idle_neutral_03 m_idle_neutral_05 m_idle_waiting_01 f_idle_neutral_03 f_idle_neutral_05', { len: 10 });
add(2, 'loop', 'xyz', 'f_idle_waiting_02 f_idle_angry_02', { len: 11 });
add(2, 'once', 'static', 'm_idle_look_around_01 m_idle_look_around_02 m_idle_shake_leg_01 m_idle_scratch_head_01 m_idle_stretch_arms_01 m_idle_touch_face_01 f_idle_look_around_01 f_idle_touch_hair_01 f_idle_move_leg_01 f_idle_shake_leg_01 f_idle_touch_face_01', { max: 7 });
add(2, 'loop', 'static', 'm_cell_phone_textmessage f_cell_phone_textmessage', { len: 9 });
add(2, 'loop', 'static', 'm_take_picture f_take_picture', { len: 7 });
add(2, 'loop', 'xyz', 'm_gestic_talk_neutral_04 m_gestic_talk_neutral_05 m_gestic_talk_angry_01 m_gestic_talk_excited_02 f_gestic_talk_neutral_04', { len: 11 });
add(2, 'loop', 'static', 'm_gestic_talk_relaxed_01 f_gestic_talk_relaxed_01 f_gestic_talk_excited_01', { len: 11 });
add(2, 'loop', 'static', 'm_gestic_listen_neutral_01 m_gestic_listen_accept_01 m_gestic_listen_relaxed_01 f_gestic_listen_neutral_01 f_gestic_listen_accept_01 f_gestic_listen_relaxed_01', { len: 8 });
add(2, 'loop', 'static', 'm_gestic_laugh_low f_gestic_laugh_low', { len: 6 });
add(2, 'loop', 'static', 'm_crouch_idle f_crouch_idle', { len: 6 });
add(2, 'loop', 'static', 'm_sit_chair_idle_neutral_01 m_sit_chair_idle_relaxed_01 m_sit_chair_idle_look_around f_sit_chair_idle_neutral_01 f_sit_chair_idle_relaxed_01 f_sit_chair_idle_look_around', { len: 9 });
add(2, 'loop', 'static', 'm_drink_idle f_drink_idle m_hold_bag_idle f_hold_bag_idle_01', { len: 7 });
add(2, 'loop', 'static', 'm_dancing_neutral f_dancing_neutral m_claphands_01 f_claphands_01 m_cheer_01 f_cheer_01 m_idle_nervous_01 f_idle_nervous_01', { len: 7 });
add(2, 'loop', 'xyz', 'm_dancing_sexy', { len: 9 });
add(2, 'loop', 'xy', 'm_cheer_02', { len: 7 });
add(2, 'once', 'static', 'm_wave_01 f_wave_01 m_gestic_shrug_01', { max: 5 });
add(1, 'once', 'xyz', 'm_sit_down_chair_01 f_sit_down_chair_01', { max: 5 });
add(2, 'once', 'xyz', 'm_sit_stand_up_chair_01 f_sit_stand_up_chair_01', { max: 4 });

// ---------------- the skeleton ----------------
// 22 body joints and 30 finger joints; faces are not in the recordings
const BONES = ['Pelvis', 'Spine', 'Spine1', 'Spine2', 'Neck', 'Head', 'L_Clavicle', 'L_UpperArm', 'L_Forearm', 'L_Hand', 'R_Clavicle', 'R_UpperArm', 'R_Forearm', 'R_Hand', 'L_Thigh', 'L_Calf', 'L_Foot', 'L_Toe0', 'R_Thigh', 'R_Calf', 'R_Foot', 'R_Toe0'];
for (const s of 'LR') for (const f of '01234') for (const k of ['', '1', '2']) BONES.push(`${s}_Finger${f}${k}`);
const NB = BONES.length, LEG = [[14, 15, 16, 17], [18, 19, 20, 21]], Y = new T.Vector3(0, 1, 0), v = new T.Vector3(), q = new T.Quaternion(), q2 = new T.Quaternion();
const mod1 = (x) => ((x % 1) + 1) % 1;

function sample(file, t0 = 0, t1 = 1e9) { // -> { N frames, loc[f][b] local rotations, P[f], Q[f] hips in the world (metres), lift[f][leg] = [heel, toe] heights, foot[f][leg] world positions }
  const b = fs.readFileSync(file), g = new FBXLoader().parse(b.buffer.slice(b.byteOffset, b.byteOffset + b.length), ''), c = g.animations[0], mix = new T.AnimationMixer(g); mix.clipAction(c).play();
  const O = BONES.map((n) => g.getObjectByName('Bip01_' + n)); O.forEach((o, i) => { if (!o) throw new Error('no joint ' + BONES[i] + ' in ' + file); });
  const N0 = Math.round(t0 * FPS), N1 = Math.min(Math.round(c.duration * FPS), Math.round(t1 * FPS)), R = { loc: [], P: [], Q: [], ankle: [], toe: [], dur: c.duration };
  for (let f = N0; f <= N1; f++) {
    mix.setTime(Math.min(f / FPS, c.duration - 1e-6)); g.updateMatrixWorld(true);
    R.P.push(O[0].getWorldPosition(new T.Vector3()).multiplyScalar(0.01)); R.Q.push(O[0].getWorldQuaternion(new T.Quaternion()));
    R.loc.push(O.map((o, i) => (i ? o.quaternion.clone().normalize() : null)));
    R.ankle.push(LEG.map((l) => O[l[2]].getWorldPosition(new T.Vector3()).multiplyScalar(0.01))); R.toe.push(LEG.map((l) => O[l[3]].getWorldPosition(new T.Vector3()).multiplyScalar(0.01)));
    if (!R.hip) R.hip = O[14].getWorldPosition(new T.Vector3()).multiplyScalar(0.01), R.hipR = O[18].getWorldPosition(new T.Vector3()).multiplyScalar(0.01), R.legLen = O[14].getWorldPosition(new T.Vector3()).distanceTo(O[15].getWorldPosition(v)) * 0.01 + O[15].getWorldPosition(new T.Vector3()).distanceTo(O[16].getWorldPosition(v)) * 0.01;
  }
  // facing: the line between the hip joints (left hip is at +x when somebody faces +z)
  let sx = 0, sz = 0; mix.setTime(0); for (let f = 0; f < R.Q.length; f++) { v.copy(R.ankle[f][0]); }
  { const l = O[14], r = O[18]; for (let f = N0; f <= N1; f += 6) { mix.setTime(Math.min(f / FPS, c.duration - 1e-6)); g.updateMatrixWorld(true); const a = l.getWorldPosition(new T.Vector3()), d = r.getWorldPosition(new T.Vector3()); sx += a.x - d.x; sz += a.z - d.z; } R.yaw = Math.atan2(-sz, sx); }
  return R;
}
function turn(R, a) { q.setFromAxisAngle(Y, a); for (const k of ['P']) R[k].forEach((p) => p.applyQuaternion(q)); for (const k of ['ankle', 'toe']) R[k].forEach((e) => e.forEach((p) => p.applyQuaternion(q))); R.Q.forEach((r) => r.premultiply(q)); }

// ---------------- walk and run cycles ----------------
function loco(R, e) {
  const N = R.P.length - 1, d = R.P[N].clone().sub(R.P[0]); d.y = 0; turn(R, -Math.atan2(d.x, d.z)); const D = Math.hypot(d.x, d.z), dur = N / FPS, sp = D / dur, z0 = R.P[0].z;
  // ground contact: the lowest point of the foot hardly moves over the ground
  const lo = [0, 1].map((l) => Math.min(...R.toe.map((t) => t[l].y))), la = [0, 1].map((l) => Math.min(...R.ankle.map((t) => t[l].y))), S = 8, on = [[], []];
  const at = (A, l, x) => { x = ((x % N) + N) % N; const i = Math.floor(x), k = x - i; return v.clone().copy(A[i][l]).lerp(A[Math.min(N, i + 1)][l], k); };
  for (const l of [0, 1]) for (let s = 0; s < N * S; s++) {
    const x = s / S, w = 0.5; const vel = (A) => { let a = at(A, l, x - w), b = at(A, l, x + w), dz = b.z - a.z; if (x - w < 0) dz += -D; if (x + w >= N) dz += D; return Math.hypot(dz, b.x - a.x) * FPS; };
    const h = at(R.ankle, l, x).y - la[l] < 0.035 && vel(R.ankle) < 0.42 * sp + 0.25, t = at(R.toe, l, x).y - lo[l] < 0.03 && vel(R.toe) < 0.42 * sp + 0.25; on[l].push(h || t ? 1 : 0);
  }
  const win = on.map((a) => { // the longest stretch of contact, over the seam
    const n = a.length; let best = [0, 0]; for (let i = 0; i < n; i++) if (a[i] && !a[(i + n - 1) % n]) { let k = 0, gap = 0; while (k < n && gap < 6) { gap = a[(i + k) % n] ? 0 : gap + 1; k++; } k -= gap; if (k > best[1]) best = [i, k]; } return [best[0] / n, best[1] / n];
  });
  const c = { t: 'loco', sp, st: D, on: [win[0][0], win[0][1], mod1(win[1][0]), win[1][1]].map((x) => +x.toFixed(4)) };
  // stay in place; first and last frame become the same
  R.P.forEach((p, f) => { p.z -= z0 + (D * f) / N; }); const x0 = R.P.reduce((a, p) => a + p.x, 0) / (N + 1); R.P.forEach((p) => (p.x -= x0)); const z1 = R.P.slice(0, N).reduce((a, p) => a + p.z, 0) / N; R.P.forEach((p) => (p.z -= z1));
  // speed of the standing foot under the body (this, not the way travelled, decides whether feet slide)
  let ss = 0, sn = 0; for (const l of [0, 1]) for (let s = 0; s < 40; s++) { const u = win[l][0] + win[l][1] * (0.12 + (0.7 * s) / 40), x = mod1(u) * N, a = at(R.ankle, l, x - 0.4), b = at(R.ankle, l, x + 0.4), t0 = at(R.toe, l, x - 0.4), t1 = at(R.toe, l, x + 0.4); const wrap = x - 0.4 < 0 || x + 0.4 >= N ? D : 0, va = ((b.z - a.z + wrap) / 0.8) * FPS, vt = ((t1.z - t0.z + wrap) / 0.8) * FPS; ss += sp - (Math.abs(va) < Math.abs(vt) ? va : vt); sn++; }
  c.fs = ss / sn; closeLoop(R, 0); return c;
}
function closeLoop(R, k) { // the last frame is made equal to the first; the difference fades in over the last frames
  const N = R.P.length - 1, K = k || Math.min(6, N >> 1); for (let i = 0; i <= K; i++) { const w = i / K, f = N - K + i; R.P[f].lerp(v.copy(R.P[f]).add(R.P[0]).sub(R.P[N]), w * w * (3 - 2 * w) * (i < K ? 1 : 0)); } const same = (a, b, f, w) => { q.copy(b).multiply(q2.copy(a).invert()); if (q.w < 0) q.set(-q.x, -q.y, -q.z, -q.w); f.premultiply(new T.Quaternion().slerp(q, w)); };
  const Q0 = R.Q[0], QN = R.Q[N].clone(), PN = R.P[N].clone(); for (let i = 1; i <= K; i++) { const w = (i / K) ** 2 * (3 - (2 * i) / K), f = N - K + i; same(QN, Q0, R.Q[f], w); for (let b = 1; b < NB; b++) { const a = R.locN ? R.locN[b] : (R.locN = R.loc[N].map((x) => x && x.clone()))[b]; same(a, R.loc[0][b], R.loc[f][b], w); } } R.P[N].copy(R.P[0]); void PN; R.locN = null;
}

// ---------------- standing, talking, sitting: find the best loop ----------------
const W = BONES.map((n, i) => (i > 21 ? 0.05 : /Spine|Thigh|Neck/.test(n) ? 1.6 : /Calf|UpperArm|Clav/.test(n) ? 1.2 : 0.7));
const diff = (R, a, b) => { let s = R.P[a].distanceTo(R.P[b]) * 14 + R.Q[a].angleTo(R.Q[b]) * 4; for (let i = 1; i < 22; i++) s += W[i] * R.loc[a][i].angleTo(R.loc[b][i]); return s; };
function cut(R, a, b) { for (const k of ['loc', 'P', 'Q', 'ankle', 'toe']) R[k] = R[k].slice(a, b + 1); }
function loop(R, e) {
  const N = R.P.length - 1, want = Math.round((e.len || 9) * FPS), F = 14; let r = 0;
  if (N > want + F + 4) { // crossfade: the end melts into what came just before the beginning
    let best = [1e9]; const move = (a, b) => { let s = 0; for (let f = a + 8; f < b; f += 8) s += diff(R, f, f - 8); return s / ((b - a) / 8); };
    for (let a = F; a < N - want * 0.75; a += 3) for (let b = a + Math.round(want * 0.75); b <= Math.min(N, a + Math.round(want * 1.25)); b += 3) { const s = diff(R, a, b) + (/listen|idle|breathe|sit/.test(e.n) ? 0 : 0.0) - Math.min(0.5, move(a, b)) * 0.8; if (s < best[0]) best = [s, a, b]; }
    const [, a, b] = best; r = diff(R, a, b); for (let i = 0; i < F; i++) { const k = (i + 1) / F, w = k * k * (3 - 2 * k), f = b - F + 1 + i, p = a - F + 1 + i; R.P[f] = R.P[f].clone().lerp(R.P[p], w); R.Q[f] = R.Q[f].clone().slerp(R.Q[p], w); R.loc[f] = R.loc[f].map((x, j) => (x ? x.clone().slerp(R.loc[p][j], w) : null)); } cut(R, a, b);
  } else { r = diff(R, 0, N); closeLoop(R, 12); }
  return { t: 'loop', r };
}
function once(R, e) { const n = Math.round((e.max || 9) * FPS); if (R.P.length - 1 > n && !/sit_/.test(e.n)) { /* the liveliest part */ let best = [-1, 0]; for (let a = 0; a + n < R.P.length; a += 5) { let s = 0; for (let f = a + 6; f <= a + n; f += 6) s += diff(R, f, f - 6); s -= (diff(R, a, 0) + diff(R, a + n, 0)) * 1.2; if (s > best[0]) best = [s, a]; } cut(R, best[1], best[1] + n); } return { t: 'once' }; }

// ---------------- pack ----------------
// how far (rad) a joint may be off: the longer the chain below it, the less; gestures may be a little rougher than steps
const tol = (i, k) => (i > 21 ? 0.045 : /Pelvis|Spine|Thigh/.test(BONES[i]) ? 0.0025 : /Calf|Clavicle|UpperArm|Neck/.test(BONES[i]) ? 0.0035 : /Foot|Forearm|Head/.test(BONES[i]) ? 0.006 : 0.012) * (k === 'loco' ? 1 : 1.7);
const angle = (a, b) => 2 * Math.acos(Math.min(1, Math.abs(a.x * b.x + a.y * b.y + a.z * b.z + a.w * b.w)));
function keys(S, e) { const N = S.length - 1, keep = [0]; let i = 0; while (i < N) { let j = i + 1; for (let step = 1; ;) { const n = Math.min(N, i + step + (j - i)); if (n === j || n - i > 250) break; let ok = true; for (let m = i + 1; m < n && ok; m++) { q.slerpQuaternions(S[i], S[n], (m - i) / (n - i)); ok = angle(q, S[m]) <= e; } if (ok) { j = n; step *= 2; } else if (step > 1) step = 1; else break; } keep.push(j); i = j; } if (keep.every((f) => angle(S[f], S[0]) < e)) keep.length = 1; return keep; }
function write(set) {
  const F = [], clips = []; for (const e of L.filter((x) => x.set === set)) {
    const R = e.R, N = R.P.length - 1, k = []; for (let b = 0; b < NB; b++) { const S = b ? R.loc.map((l) => l[b]) : R.Q, K = keys(S, tol(b, e.kind)); k.push(K.length); K.forEach((f, m) => F.push([m ? f - K[m - 1] : 0, S[f]])); }
    // hips: millimetres, every 2nd frame of a step, every 4th of a gesture
    const st = e.kind === 'loco' ? 1 : 4, p = []; for (let f = 0; f <= N; f += st) { const a = R.P[Math.min(f, N)]; p.push(Math.round(a.x * 2000), Math.round(a.y * 2000), Math.round(a.z * 2000)); }
    const c = { n: e.n, f: N, t: e.info.t, k, ps: st, p }; if (e.kind === 'loco') Object.assign(c, { sp: +e.info.sp.toFixed(3), fs: +e.info.fs.toFixed(3), on: e.info.on }); clips.push(c);
  }
  const n = F.length, src = new Float32Array(n * 4), del = new Uint8Array(n); F.forEach(([d, r], i) => { del[i] = d; src.set([r.x, r.y, r.z, r.w], i * 4); });
  const packed = MeshoptEncoder.encodeGltfBuffer(MeshoptEncoder.encodeFilterQuat(src, n, 8, 12), n, 8, 'ATTRIBUTES');
  const file = path.join(OUT, set === 1 ? 'clips.json' : 'clips2.json'); fs.writeFileSync(file, JSON.stringify({ clipPack: 2, fps: FPS, bones: BONES, leg: +LEGLEN.toFixed(4), keys: n, clips, d: Buffer.from(del).toString('base64'), q: Buffer.from(packed).toString('base64') })); console.log(file, clips.length + ' clips', n + ' keys', (fs.statSync(file).size / 1e6).toFixed(2) + ' MB');
}
let LEGLEN = 0; const seen = new Set();
for (const e of L) {
  if (seen.has(e.n)) throw new Error('twice: ' + e.n); seen.add(e.n); const R = (e.R = sample(path.join(SRC, 'all_animations_max_motextr_' + e.dir, e.n + '.max.fbx'))); LEGLEN = R.legLen;
  if (e.kind !== 'loco') { const x = R.P.reduce((a, p) => a + p.x, 0) / R.P.length, z = R.P.reduce((a, p) => a + p.z, 0) / R.P.length; R.P.forEach((p) => { p.x -= x; p.z -= z; }); if (Math.abs(R.yaw) > 0.05) turn(R, -R.yaw); }
  e.info = e.kind === 'loco' ? loco(R, e) : e.kind === 'loop' ? loop(R, e) : once(R, e);
  const i = e.info, y = R.P.map((p) => p.y); console.log(e.n.padEnd(30), e.kind.padEnd(5), ((R.P.length - 1) / FPS).toFixed(2) + ' s of ' + R.dur.toFixed(1), 'yaw', ((R.yaw * 180) / Math.PI).toFixed(0), 'hips', Math.min(...y).toFixed(3) + '..' + Math.max(...y).toFixed(3), i.sp ? `speed ${i.sp.toFixed(2)} foot ${i.fs.toFixed(2)} contact L ${i.on[0]}+${i.on[1]} R ${i.on[2]}+${i.on[3]}` : i.r !== undefined ? 'seam ' + i.r.toFixed(2) : '');
}
write(1); write(2);
