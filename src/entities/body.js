// The body solver: poses one person at a time in plain number arrays, in the person's own space (metres; x = left, y = up, z = forward, origin on
// the ground between the feet). Steps: mix clips -> small extra turns (leaning, looking, breathing) -> walk down the joints -> put feet and hands
// where they belong -> hand the result to the three.js bones. All arrays are shared scratch space: nothing is allocated per frame.
import { NB, BODY, PAR, J } from './motion.js';

export const S = new Float64Array(NB * 4); // joint rotations relative to the parent joint
export const G = new Float64Array(NB * 4); // joint rotations in the person's space
export const X = new Float64Array(NB * 3); // joint positions in the person's space
export const H = new Float64Array(3); // hips
const E = new Float64Array(NB * 4), eOn = new Uint8Array(NB); // extra turns
const dirty = new Uint8Array(NB); // joints whose S no longer matches G

// ---------------- mixing clips ----------------
export function begin() { S.fill(0); H[0] = H[1] = H[2] = 0; eOn.fill(0); dirty.fill(0); }
// adds joints b0..b1 of a clip at time t with weight w
export function mix(c, t, w, b0, b1) {
  const D = c.q || c.unpack(), x = Math.max(0, Math.min(t * c.rate, c.f)), i = Math.min(c.f - 1, Math.floor(x)), k = x - i, w1 = (w * k) / 32767, w0 = (w * (1 - k)) / 32767; let a = (i * NB + b0) * 4, b = a + NB * 4;
  for (let j = b0 * 4, e = b1 * 4; j < e; j += 4, a += 4, b += 4) {
    let qx = D[a] * w0, qy = D[a + 1] * w0, qz = D[a + 2] * w0, qw = D[a + 3] * w0; const v = D[a] * D[b] + D[a + 1] * D[b + 1] + D[a + 2] * D[b + 2] + D[a + 3] * D[b + 3] < 0 ? -w1 : w1; qx += D[b] * v; qy += D[b + 1] * v; qz += D[b + 2] * v; qw += D[b + 3] * v;
    if (S[j] * qx + S[j + 1] * qy + S[j + 2] * qz + S[j + 3] * qw < 0) { S[j] -= qx; S[j + 1] -= qy; S[j + 2] -= qz; S[j + 3] -= qw; } else { S[j] += qx; S[j + 1] += qy; S[j + 2] += qz; S[j + 3] += qw; }
  }
}
export function mixHips(c, t, w) { if (!c.q) c.unpack(); const P = c.p, x = Math.max(0, Math.min(t * c.rate, c.f)), i = Math.min(c.f - 1, Math.floor(x)), k = x - i, a = i * 3; for (let j = 0; j < 3; j++) H[j] += (P[a + j] * (1 - k) + P[a + 3 + j] * k) * w; }
export function mixed(b0, b1) { for (let j = b0 * 4; j < b1 * 4; j += 4) { const l = Math.sqrt(S[j] * S[j] + S[j + 1] * S[j + 1] + S[j + 2] * S[j + 2] + S[j + 3] * S[j + 3]); if (l > 1e-9) { S[j] /= l; S[j + 1] /= l; S[j + 2] /= l; S[j + 3] /= l; } else { S[j] = S[j + 1] = S[j + 2] = 0; S[j + 3] = 1; } } }

// ---------------- small helpers on quaternions stored in arrays ----------------
function mul(O, o, A, a, B, b) { const ax = A[a], ay = A[a + 1], az = A[a + 2], aw = A[a + 3], bx = B[b], by = B[b + 1], bz = B[b + 2], bw = B[b + 3]; O[o] = ax * bw + aw * bx + ay * bz - az * by; O[o + 1] = ay * bw + aw * by + az * bx - ax * bz; O[o + 2] = az * bw + aw * bz + ax * by - ay * bx; O[o + 3] = aw * bw - ax * bx - ay * by - az * bz; }
function invMul(O, o, A, a, B, b) { const ax = -A[a], ay = -A[a + 1], az = -A[a + 2], aw = A[a + 3], bx = B[b], by = B[b + 1], bz = B[b + 2], bw = B[b + 3]; O[o] = ax * bw + aw * bx + ay * bz - az * by; O[o + 1] = ay * bw + aw * by + az * bx - ax * bz; O[o + 2] = az * bw + aw * bz + ax * by - ay * bx; O[o + 3] = aw * bw - ax * bx - ay * by - az * bz; }
const Q = new Float64Array(4), V = new Float64Array(3), W = new Float64Array(3);
export function rotV(o, A, a, x, y, z) { const qx = A[a], qy = A[a + 1], qz = A[a + 2], qw = A[a + 3], tx = 2 * (qy * z - qz * y), ty = 2 * (qz * x - qx * z), tz = 2 * (qx * y - qy * x); o[0] = x + qw * tx + qy * tz - qz * ty; o[1] = y + qw * ty + qz * tx - qx * tz; o[2] = z + qw * tz + qx * ty - qy * tx; return o; }
function axis(o, x, y, z, a) { const s = Math.sin(a / 2); o[0] = x * s; o[1] = y * s; o[2] = z * s; o[3] = Math.cos(a / 2); return o; }
function between(o, ax, ay, az, bx, by, bz) { let w = 1 + ax * bx + ay * by + az * bz, x = ay * bz - az * by, y = az * bx - ax * bz, z = ax * by - ay * bx; if (w < 1e-6) { x = 1; y = z = w = 0; } const l = Math.sqrt(x * x + y * y + z * z + w * w); o[0] = x / l; o[1] = y / l; o[2] = z / l; o[3] = w / l; return o; }
function pre(b, q) { mul(G, b * 4, q, 0, G, b * 4); dirty[b] = 1; } // turn joint b in the person's space

// ---------------- extra turns before walking down the joints: turn joint b (and all below it) about an axis in the person's space ----------------
export function turn(b, x, y, z, a) { if (a > -1e-5 && a < 1e-5) return; axis(Q, x, y, z, a); if (eOn[b]) mul(E, b * 4, Q, 0, E, b * 4); else { E.set(Q, b * 4); eOn[b] = 1; } }

// where every joint is
export function walk(rig, b0 = 0, b1 = BODY) {
  const off = rig.off;
  for (let b = b0; b < b1; b++) {
    const i = b * 4, p = PAR[b]; if (p < 0) { G[0] = S[0]; G[1] = S[1]; G[2] = S[2]; G[3] = S[3]; X[0] = H[0]; X[1] = H[1]; X[2] = H[2]; }
    else { mul(G, i, G, p * 4, S, i); rotV(V, G, p * 4, off[b * 3], off[b * 3 + 1], off[b * 3 + 2]); X[b * 3] = X[p * 3] + V[0]; X[b * 3 + 1] = X[p * 3 + 1] + V[1]; X[b * 3 + 2] = X[p * 3 + 2] + V[2]; }
    if (eOn[b]) { mul(G, i, E, i, G, i); dirty[b] = 1; }
  }
}
export function shift(dx, dy, dz) { H[0] += dx; H[1] += dy; H[2] += dz; for (let i = 0; i < BODY * 3; i += 3) { X[i] += dx; X[i + 1] += dy; X[i + 2] += dz; } }
// after walk(): turn joint b in place; the joints below keep their relation to it
export function turnNow(rig, b, x, y, z, a, last) { axis(Q, x, y, z, a); pre(b, Q); follow(rig, b, last); }
function follow(rig, b, last) { const off = rig.off; for (let c = b + 1; c <= last; c++) { const p = PAR[c]; if (p < b) continue; mul(G, c * 4, G, p * 4, S, c * 4); rotV(V, G, p * 4, off[c * 3], off[c * 3 + 1], off[c * 3 + 2]); X[c * 3] = X[p * 3] + V[0]; X[c * 3 + 1] = X[p * 3 + 1] + V[1]; X[c * 3 + 2] = X[p * 3 + 2] + V[2]; } }

// ---------------- an arm or a leg reaches for a point ----------------
// a, b, c = upper, lower and end joint; t = target of the end joint; p = direction the knee or elbow points to. The end joint keeps its rotation
// in space. The middle joint only bends like a hinge. Returns how far the target was out of reach (metres).
const K1 = new Float64Array(3), A1 = new Float64Array(3), R1 = new Float64Array(4), R2 = new Float64Array(4);
export function reach(rig, a, b, c, tx, ty, tz, px, py, pz) {
  const ia = a * 3, ib = b * 3, ic = c * 3, hx = X[ia], hy = X[ia + 1], hz = X[ia + 2], l1 = rig.len[b], l2 = rig.len[c]; let dx = tx - hx, dy = ty - hy, dz = tz - hz, d = Math.sqrt(dx * dx + dy * dy + dz * dz); const over = Math.max(0, d - (l1 + l2) * 0.999); if (d < 1e-5) return 0; dx /= d; dy /= d; dz /= d; d = Math.max(Math.abs(l1 - l2) + 0.01, Math.min(d, (l1 + l2) * 0.999));
  // 1. swing the whole limb so that it points at the target
  let ex = X[ic] - hx, ey = X[ic + 1] - hy, ez = X[ic + 2] - hz; const e = Math.sqrt(ex * ex + ey * ey + ez * ez) || 1; between(R1, ex / e, ey / e, ez / e, dx, dy, dz); rotV(K1, R1, 0, X[ib] - hx, X[ib + 1] - hy, X[ib + 2] - hz); rotV(A1, R1, 0, ex, ey, ez);
  // 2. turn it about that line until the knee looks the right way
  let q = px * dx + py * dy + pz * dz, ux = px - q * dx, uy = py - q * dy, uz = pz - q * dz, l = Math.sqrt(ux * ux + uy * uy + uz * uz); q = K1[0] * dx + K1[1] * dy + K1[2] * dz; let kx = K1[0] - q * dx, ky = K1[1] - q * dy, kz = K1[2] - q * dz; const kl = Math.sqrt(kx * kx + ky * ky + kz * kz);
  if (l < 1e-4) { ux = kx; uy = ky; uz = kz; l = kl; if (l < 1e-4) { ux = 0; uy = 0; uz = 1; l = 1; } } ux /= l; uy /= l; uz /= l;
  if (kl > 1e-4) { kx /= kl; ky /= kl; kz /= kl; const cs = kx * ux + ky * uy + kz * uz, sn = (ky * uz - kz * uy) * dx + (kz * ux - kx * uz) * dy + (kx * uy - ky * ux) * dz; axis(R2, dx, dy, dz, Math.atan2(sn, cs)); mul(R1, 0, R2, 0, R1, 0); }
  // 3. bend to the right length: n is the hinge
  const nx = dy * uz - dz * uy, ny = dz * ux - dx * uz, nz = dx * uy - dy * ux, a0 = Math.acos(Math.max(-1, Math.min(1, q / l1))), b0 = Math.acos(Math.max(-1, Math.min(1, (e - q) / l2))), a1 = Math.acos(Math.max(-1, Math.min(1, (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d)))), b1 = Math.acos(Math.max(-1, Math.min(1, (l2 * l2 + d * d - l1 * l1) / (2 * l2 * d))));
  mul(Q, 0, axis(R2, nx, ny, nz, a1 - a0), 0, R1, 0); pre(a, Q); mul(Q, 0, axis(R2, nx, ny, nz, b0 - b1), 0, R1, 0); pre(b, Q); dirty[c] = 1;
  const ca = Math.cos(a1) * l1, sa = Math.sin(a1) * l1; X[ib] = hx + dx * ca + ux * sa; X[ib + 1] = hy + dy * ca + uy * sa; X[ib + 2] = hz + dz * ca + uz * sa; X[ic] = hx + dx * d; X[ic + 1] = hy + dy * d; X[ic + 2] = hz + dz * d; return over;
}
export function toChild(rig, c) { const p = PAR[c]; rotV(V, G, p * 4, rig.off[c * 3], rig.off[c * 3 + 1], rig.off[c * 3 + 2]); X[c * 3] = X[p * 3] + V[0]; X[c * 3 + 1] = X[p * 3 + 1] + V[1]; X[c * 3 + 2] = X[p * 3 + 2] + V[2]; mul(G, c * 4, G, p * 4, S, c * 4); }
// turn joint b so that the direction (fx, fy, fz) becomes (tx, ty, tz), all in the person's space; w = how much of it
export function aimJoint(b, fx, fy, fz, tx, ty, tz, w = 1) { const a = Math.sqrt(fx * fx + fy * fy + fz * fz) || 1, c = Math.sqrt(tx * tx + ty * ty + tz * tz) || 1; between(Q, fx / a, fy / a, fz / a, tx / c, ty / c, tz / c); if (w < 1) { const s = Q[3] < 0 ? -w : w; Q[0] *= s; Q[1] *= s; Q[2] *= s; Q[3] = 1 - w + Q[3] * s; const l = Math.sqrt(Q[0] * Q[0] + Q[1] * Q[1] + Q[2] * Q[2] + Q[3] * Q[3]); for (let i = 0; i < 4; i++) Q[i] /= l; } pre(b, Q); }
export function yawJoint(b, a) { pre(b, axis(Q, 0, 1, 0, a)); }
export function turnJoint(b, x, y, z, a) { pre(b, axis(Q, x, y, z, a)); }

// joint b gets the directions of its three axes x, y, z (w = how much of it)
export function frameJoint(b, xx, xy, xz, yx, yy, yz, zx, zy, zz, w = 1) {
  const t = xx + yy + zz, i = b * 4; let x, y, z, q; if (t > 0) { const s = 0.5 / Math.sqrt(t + 1); q = 0.25 / s; x = (yz - zy) * s; y = (zx - xz) * s; z = (xy - yx) * s; } else if (xx > yy && xx > zz) { const s = 2 * Math.sqrt(1 + xx - yy - zz); q = (yz - zy) / s; x = 0.25 * s; y = (yx + xy) / s; z = (zx + xz) / s; } else if (yy > zz) { const s = 2 * Math.sqrt(1 + yy - xx - zz); q = (zx - xz) / s; x = (yx + xy) / s; y = 0.25 * s; z = (zy + yz) / s; } else { const s = 2 * Math.sqrt(1 + zz - xx - yy); q = (xy - yx) / s; x = (zx + xz) / s; y = (zy + yz) / s; z = 0.25 * s; }
  const v = G[i] * x + G[i + 1] * y + G[i + 2] * z + G[i + 3] * q < 0 ? -w : w, u = 1 - w; x = G[i] * u + x * v; y = G[i + 1] * u + y * v; z = G[i + 2] * u + z * v; q = G[i + 3] * u + q * v; const l = Math.sqrt(x * x + y * y + z * z + q * q) || 1; G[i] = x / l; G[i + 1] = y / l; G[i + 2] = z / l; G[i + 3] = q / l; dirty[b] = 1;
}

// ---------------- hand over to three.js ----------------
// rig.bones order = BONES. Writes the private fields: the public setters would work out Euler angles for every joint, which nobody reads.
export function commit(rig, bones, b1 = NB) {
  for (let b = 1; b < b1; b++) { const i = b * 4; if (dirty[b] || (b < BODY && dirty[PAR[b]])) invMul(S, i, G, PAR[b] * 4, G, i); const o = bones[b]; if (!o) continue; const q = o.quaternion; q._x = S[i]; q._y = S[i + 1]; q._z = S[i + 2]; q._w = S[i + 3]; }
  // hips sit in the armature node, which has its own turn, place and scale
  const o = bones[0], q = o.quaternion; invMul(Q, 0, rig.armQ, 0, G, 0); q._x = Q[0]; q._y = Q[1]; q._z = Q[2]; q._w = Q[3]; Q[0] = -rig.armQ[0]; Q[1] = -rig.armQ[1]; Q[2] = -rig.armQ[2]; Q[3] = rig.armQ[3]; rotV(W, Q, 0, H[0] - rig.armP[0], H[1] - rig.armP[1], H[2] - rig.armP[2]); o.position.set(W[0] / rig.armS, W[1] / rig.armS, W[2] / rig.armS);
}

// ---------------- what the solver has to know about a skeleton ----------------
// T.scene = the loaded model. Everything is measured, so shoes with heels and bare feet both stand on the ground.
export function makeRig(THREE, scene, names, idle) {
  const m = new THREE.Matrix4(), v = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3(), rig = { off: new Float64Array(NB * 3), len: new Float64Array(NB), armQ: new Float64Array(4), armP: new Float64Array(3), armS: 0.01, heel: [new Float64Array(3), new Float64Array(3)], ball: [new Float64Array(3), new Float64Array(3)], lift: 0 };
  scene.updateMatrixWorld(true); const B = names.map((n) => scene.getObjectByName('Bip01_' + n)); if (!B[0]) return null;
  m.copy(scene.matrixWorld).invert().multiply(B[0].parent.matrixWorld).decompose(v, q, s); rig.armQ.set([q.x, q.y, q.z, q.w]); rig.armP.set([v.x, v.y, v.z]); rig.armS = s.x;
  for (let b = 1; b < NB; b++) if (B[b]) { const p = B[b].position; rig.off.set([p.x * s.x, p.y * s.x, p.z * s.x], b * 3); rig.len[b] = Math.hypot(p.x, p.y, p.z) * s.x; }
  rig.face = B[J.head] ? new THREE.Vector3(0, 0, 1).applyQuaternion(B[J.head].getWorldQuaternion(q).invert()).toArray() : [0, 1, 0]; // where the face looks, in the head's own directions (the model stands upright here)
  rig.shoulder = 1.42; rig.hip = 0.93; rig.fwd = [0, 0, 1]; rig.male = rig.len[J.lcalf] < 0.415; const clip = idle(rig.male); if (!clip) return rig;
  // the lowest points of heel and ball in the standing pose
  begin(); mix(clip, 0, 1, 0, NB); mixHips(clip, 0, 1); mixed(0, NB); walk(rig); const best = [[9, 0, 0, 0], [9, 0, 0, 0], [9, 0, 0, 0], [9, 0, 0, 0]], w = new Float64Array(3);
  scene.traverse((o) => {
    if (!o.isSkinnedMesh) return; const P = o.geometry.attributes.position, I = o.geometry.attributes.skinIndex, Wt = o.geometry.attributes.skinWeight, inv = o.skeleton.boneInverses, idx = o.skeleton.bones.map((b) => names.indexOf(b.name.replace(/^Bip01_/, '')));
    for (let i = 0; i < P.count; i++) {
      let k = 0; for (let j = 1; j < 4; j++) if (Wt.getComponent(i, j) > Wt.getComponent(i, k)) k = j; const bi = I.getComponent(i, k), b = idx[bi]; if (b !== J.lfoot && b !== J.rfoot && b !== J.ltoe && b !== J.rtoe) continue;
      v.fromBufferAttribute(P, i).applyMatrix4(o.bindMatrix).applyMatrix4(inv[bi]).multiplyScalar(s.x); rotV(w, G, b * 4, v.x, v.y, v.z); const y = X[b * 3 + 1] + w[1], z = w[2], foot = b === J.lfoot || b === J.rfoot, e = best[(b >= J.rfoot ? 2 : 0) + (foot ? 0 : 1)]; if (foot && z > 0.03) continue; if (y < e[0]) { e[0] = y; e[1] = v.x; e[2] = v.y; e[3] = v.z; }
    }
  });
  for (let l = 0; l < 2; l++) { const h = best[l * 2], t = best[l * 2 + 1]; if (h[0] < 9) rig.heel[l].set(h.slice(1)); else rig.heel[l].set([0.1, 0, 0]); if (t[0] < 9) rig.ball[l].set(t.slice(1)); } rig.lift = -Math.min(...best.map((e) => e[0])); rig.shoulder = (X[J.lup * 3 + 1] + X[J.rup * 3 + 1]) / 2 + rig.lift; rig.hip = X[1] + rig.lift; { const v = [0, 0, 1], q = new Float64Array([-G[12], -G[13], -G[14], G[15]]); rig.fwd = Array.from(rotV(new Float64Array(3), q, 0, ...v)); } /* standing upright; fwd = where the chest looks, in the directions of its own joint */ rig.soleUp = [J.lfoot, J.ltoe, J.rfoot, J.rtoe].map((j) => X[j * 3 + 1] + rig.lift); if (!(Math.abs(rig.lift) < 0.15)) rig.lift = 0; return rig;
}
// where heel and ball of foot l (0 = left) touch: o = [heel x, y, z, ball x, y, z]
export function soles(rig, l, o) { const f = l ? J.rfoot : J.lfoot, h = rig.heel[l], t = rig.ball[l]; rotV(V, G, f * 4, h[0], h[1], h[2]); o[0] = X[f * 3] + V[0]; o[1] = X[f * 3 + 1] + V[1]; o[2] = X[f * 3 + 2] + V[2]; rotV(V, G, (f + 1) * 4, t[0], t[1], t[2]); o[3] = X[f * 3 + 3] + V[0]; o[4] = X[f * 3 + 4] + V[1]; o[5] = X[f * 3 + 5] + V[2]; }
export { mul, invMul, axis, between, Q };
