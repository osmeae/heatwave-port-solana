// The motion library: every clip as a table of joint rotations, 30 pictures a second. Reading a pose costs two table look-ups per joint and
// makes no garbage. The files are made by tools/pack_clips.mjs; a clip is unpacked when somebody first plays it.
export const BONES = ['Pelvis', 'Spine', 'Spine1', 'Spine2', 'Neck', 'Head', 'L_Clavicle', 'L_UpperArm', 'L_Forearm', 'L_Hand', 'R_Clavicle', 'R_UpperArm', 'R_Forearm', 'R_Hand', 'L_Thigh', 'L_Calf', 'L_Foot', 'L_Toe0', 'R_Thigh', 'R_Calf', 'R_Foot', 'R_Toe0'];
export const BODY = 22; // joints of the body; the 30 finger joints follow
export const PAR = [-1, 0, 1, 2, 3, 4, 4, 6, 7, 8, 4, 10, 11, 12, 1, 14, 15, 16, 1, 18, 19, 20];
for (const [s, hand] of [['L', 9], ['R', 13]]) for (const f of '01234') ['', '1', '2'].forEach((k, i) => { PAR.push(i ? BONES.length - 1 : hand); BONES.push(`${s}_Finger${f}${k}`); });
export const NB = BONES.length;
export const J = { pelvis: 0, spine: 1, spine1: 2, spine2: 3, neck: 4, head: 5, lclav: 6, lup: 7, lfore: 8, lhand: 9, rclav: 10, rup: 11, rfore: 12, rhand: 13, lthigh: 14, lcalf: 15, lfoot: 16, ltoe: 17, rthigh: 18, rcalf: 19, rfoot: 20, rtoe: 21 };
const mod1 = (x) => ((x % 1) + 1) % 1;

export class Clip {
  constructor(o, raw) {
    this.name = o.n; this.type = o.t; this.f = o.f; this.duration = o.f / 30; this.loop = o.t !== 'once'; this.src = o; this.raw = raw; this.q = null; this.p = null;
    if (o.on) { // walking and running: speed, and which part of the cycle each foot stands on the ground
      this.speed = o.fs; const [l, ld, r, rd] = o.on, d = (this.half = mod1(r - l)); this.l = l; this.r = r; // half = from the left foot landing to the right foot landing
      this.dl = ld <= d ? (0.5 * ld) / d : 0.5 + (0.5 * (ld - d)) / (1 - d); this.dr = rd <= 1 - d ? (0.5 * rd) / (1 - d) : 0.5 + (0.5 * (rd - 1 + d)) / d;
    }
  }
  // step phase (0 = left foot lands, 0.5 = right foot lands) -> seconds in the clip
  at(ph) { return mod1(ph < 0.5 ? this.l + ph * 2 * this.half : this.r + (ph - 0.5) * 2 * (1 - this.half)) * this.duration; }
  unpack() {
    const n = this.f + 1, D = new Int16Array(n * NB * 4), { q: Q, del, k } = this.raw; let key = this.raw.at;
    const put = (f, b, x, y, z, w) => { const l = 32767 / (Math.hypot(x, y, z, w) || 1), i = (f * NB + b) * 4; D[i] = Math.round(x * l); D[i + 1] = Math.round(y * l); D[i + 2] = Math.round(z * l); D[i + 3] = Math.round(w * l); };
    for (let b = 0; b < NB; b++) {
      let i = key * 4, ax = Q[i], ay = Q[i + 1], az = Q[i + 2], aw = Q[i + 3], f = 0; put(0, b, ax, ay, az, aw);
      for (let j = 1; j < k[b]; j++) {
        const d = del[key + j]; i = (key + j) * 4; let bx = Q[i], by = Q[i + 1], bz = Q[i + 2], bw = Q[i + 3], c = (ax * bx + ay * by + az * bz + aw * bw) / (Math.hypot(ax, ay, az, aw) * Math.hypot(bx, by, bz, bw)); if (c < 0) { bx = -bx; by = -by; bz = -bz; bw = -bw; c = -c; }
        const th = Math.acos(Math.min(1, c)), si = Math.sin(th); for (let g = 1; g <= d; g++) { const t = g / d, u = si > 1e-4 ? Math.sin((1 - t) * th) / si : 1 - t, v = si > 1e-4 ? Math.sin(t * th) / si : t; put(f + g, b, ax * u + bx * v, ay * u + by * v, az * u + bz * v, aw * u + bw * v); }
        f += d; ax = bx; ay = by; az = bz; aw = bw;
      }
      for (f++; f < n; f++) put(f, b, ax, ay, az, aw);
      key += k[b];
    }
    const P = new Float32Array(n * 3), p = this.src.p, st = this.src.ps, m = p.length / 3 - 1; for (let f = 0; f < n; f++) { const x = Math.min(f / st, m), i = Math.min(m - 1, Math.floor(x)), t = x - i; for (let j = 0; j < 3; j++) P[f * 3 + j] = (p[i * 3 + j] * (1 - t) + p[i * 3 + 3 + j] * t) / 2000; }
    this.p = P; this.raw = this.src = null; return (this.q = D);
  }
}
// -> what core/assets.js hands out for a clips file
export function unpackMotion(json, toBytes, meshopt) {
  const del = toBytes(json.d), buf = new Uint8Array(json.keys * 8); meshopt.decodeGltfBuffer(buf, json.keys, 8, toBytes(json.q), 'ATTRIBUTES', 'QUATERNION'); const q = new Int16Array(buf.buffer); let at = 0;
  return { motion: json.clips.map((c) => { const r = new Clip(c, { q, del, k: c.k, at }); for (const n of c.k) at += n; return r; }) };
}
