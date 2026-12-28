// People who sit and watch: the crowd in the grandstand, the guests on the rides. One light body with joints, modelled standing, in metres, looking towards +z.
// In the stand it is one instanced mesh (culling and coarser versions: core/scatter.js). Clothes, skin, hair, cap, glasses and pose of a person are packed into the
// three numbers of the instance colour; the vertex shader bends legs, arms and neck, and lets some of them wave and clap. guest() writes the same body into a ride's mesh.
import * as THREE from 'three';

const { sin, cos, PI, max, min, floor, round, sqrt } = Math, TAU = PI * 2;
// Bones (uv.x): 0 body, 1 head, 2 3 upper arms, 4 5 forearms, 6 7 thighs, 8 9 shins and feet; even = +x
const HIP = [0, 0.95, 0], NECK = [0, 1.5, 0], SHOULDER = [0.2, 1.405, 0], ELBOW = [0.236, 1.12, 0], LEG = [0.088, 0.92, 0], KNEE = [0.096, 0.49, 0.004], SINK = 0.425;
// Surfaces (uv.y): 0 skin 1 hair 2 top 3 trousers 4 shoes, parts not everybody has: 5 cap 6 long hair 7 glasses, 8 eyes, 9 lower legs (bare with shorts), 10 lower arms (bare with short sleeves)
// Poses: [sits, leans forward, knees apart, nods], left arm, right arm: [forward, sideways, elbow, inwards]
const POSES = [
  [[1, 0.03, 0.16, 0.05], [-0.06, 0.1, -1.24, 0.14], [-0.02, 0.1, -1.27, 0.1]], // hands on the thighs
  [[1, 0.5, 0.2, -0.38], [-1.0, 0.02, -1.1, 0.42], [-1.0, 0.02, -1.1, 0.42]], // elbows on the knees
  [[1, 0.02, 0.1, 0.12], [-0.45, 0.06, -1.9, 0.42], [-0.5, 0.05, -1.75, 0.38]], // something in the hands
  [[1, -0.02, 0.18, -0.06], [-0.04, 0.1, -1.26, 0.14], [-2.6, 0.28, -0.5, 0]], // waves
  [[1, 0.1, 0.14, -0.05], [-0.8, 0.04, -1.35, 0.5], [-0.8, 0.04, -1.35, 0.5]], // claps
  [[0, -0.04, 0.03, -0.1], [-2.7, 0.3, -0.3, 0], [-2.6, 0.32, -0.4, 0]], // stands, both arms up
  [[0, 0.03, 0.04, 0], [-0.6, 0.1, -1.75, 0.75], [-0.62, 0.08, -1.7, 0.75]], // stands, arms folded
  [[0, 0.02, 0.03, -0.04], [-0.2, 0.1, -0.35, 0.05], [-2.5, 0.2, -0.7, 0]], // stands, a fist up
  [[1, -0.1, 0.12, -0.08], [-2.75, 0.24, -0.25, 0], [-2.65, 0.26, -0.3, 0]], // sits, both arms up (rides)
];
const TOPS = [[0.84, 0.83, 0.8], [0.62, 0.05, 0.045], [0.05, 0.13, 0.36], [0.86, 0.55, 0.06], [0.05, 0.052, 0.06], [0.09, 0.3, 0.2], [0.75, 0.32, 0.42], [0.36, 0.52, 0.7], [0.42, 0.42, 0.42], [0.62, 0.05, 0.045], [0.3, 0.14, 0.32], [0.82, 0.32, 0.08], [0.55, 0.62, 0.48], [0.84, 0.83, 0.8]];
const LEGS = [[0.045, 0.07, 0.14], [0.07, 0.1, 0.19], [0.04, 0.04, 0.045], [0.4, 0.33, 0.23], [0.2, 0.21, 0.22], [0.12, 0.16, 0.24]], SKIN = [[0.62, 0.4, 0.29], [0.4, 0.23, 0.15], [0.2, 0.11, 0.07], [0.72, 0.49, 0.37], [0.5, 0.31, 0.2], [0.68, 0.45, 0.33]], HAIR = [[0.02, 0.016, 0.013], [0.07, 0.04, 0.022], [0.035, 0.022, 0.014], [0.3, 0.19, 0.075], [0.2, 0.07, 0.03], [0.4, 0.39, 0.37]];

let shape = null;
function body() {
  if (shape) return shape; const P = [], N = [], U = [], I = [], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], norm = (a) => { const l = Math.hypot(a[0], a[1], a[2]); return l > 1e-9 ? [a[0] / l, a[1] / l, a[2] / l] : [0, 1, 0]; };
  // a tube of rings [height, x, z, half width, half depth] from bottom to top, or a piece of one (angles from a0 to a1; 0 = +x, a quarter turn = front)
  const loft = (bone, surf, n, R, a0 = 0, a1 = TAU) => {
    const o = P.length / 3, m = R.length, at = (i, t) => { const r = R[i]; return [r[1] + cos(t) * r[3], r[0], r[2] + sin(t) * r[4]]; };
    for (let i = 0; i < m; i++) for (let j = 0; j <= n; j++) { const t = a0 + ((a1 - a0) * (j % (a1 - a0 > 6 ? n : n + 1))) / n, p = at(i, t), a = at(max(0, i - 1), t), b = at(min(m - 1, i + 1), t), q = norm(cross([b[0] - a[0], b[1] - a[1], b[2] - a[2]], [-sin(t) * max(R[i][3], 1e-3), 0, cos(t) * max(R[i][4], 1e-3)])); P.push(...p); N.push(...q); U.push(bone, surf); }
    for (let i = 0; i + 1 < m; i++) for (let j = 0; j < n; j++) { const a = o + i * (n + 1) + j, c = a + n + 1; I.push(a, c, a + 1, a + 1, c, c + 1); }
  };
  const plate = (bone, surf, x, y, z, w, h, turn = 0) => { const o = P.length / 3, c = cos(turn), s = sin(turn); for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { P.push(x + (a * w * c) / 2, y + (b * h) / 2, z - (a * w * s) / 2); N.push(s, 0, c); U.push(bone, surf); } I.push(o, o + 1, o + 2, o, o + 2, o + 3); };
  loft(0, 2, 8, [[0.95, 0, 0.004, 0.157, 0.112], [1.1, 0, 0, 0.146, 0.1], [1.27, 0, 0.006, 0.171, 0.112], [1.385, 0, 0, 0.176, 0.1], [1.44, 0, -0.006, 0.12, 0.076], [1.478, 0, -0.008, 0.06, 0.056]]);
  loft(0, 3, 8, [[0.845, 0, 0, 0.075, 0.075], [0.89, 0, 0, 0.158, 0.116], [0.97, 0, 0.003, 0.158, 0.113]]);
  loft(1, 0, 6, [[1.44, 0, -0.006, 0.055, 0.055], [1.55, 0, 0.004, 0.05, 0.054]]);
  loft(1, 0, 8, [[1.506, 0, 0.022, 0.02, 0.026], [1.53, 0, 0.018, 0.049, 0.062], [1.585, 0, 0.007, 0.07, 0.086], [1.65, 0, 0, 0.076, 0.095], [1.71, 0, -0.005, 0.066, 0.085], [1.75, 0, -0.008, 0.02, 0.026]]);
  { const o = P.length / 3; for (const [x, y, z, a, b, c] of [[0, 1.636, 0.094, 0, 0.6, 0.8], [0.015, 1.588, 0.094, 0.8, -0.2, 0.56], [-0.015, 1.588, 0.094, -0.8, -0.2, 0.56], [0, 1.594, 0.117, 0, 0.1, 1]]) { P.push(x, y, z); N.push(a, b, c); U.push(1, 0); } I.push(o, o + 3, o + 1, o, o + 2, o + 3, o + 1, o + 3, o + 2); } // nose
  for (const s of [-1, 1]) plate(1, 8, s * 0.031, 1.627, 0.0905, 0.027, 0.014, s * 0.3); plate(1, 8, 0, 1.553, 0.0845, 0.04, 0.007);
  loft(1, 1, 8, [[1.668, 0, -0.011, 0.082, 0.097], [1.72, 0, -0.012, 0.073, 0.088], [1.77, 0, -0.013, 0.01, 0.012]]); loft(1, 1, 5, [[1.56, 0, -0.012, 0.074, 0.09], [1.69, 0, -0.011, 0.082, 0.097]], PI * 0.94, PI * 2.06);
  loft(1, 5, 8, [[1.66, 0, -0.004, 0.087, 0.105], [1.715, 0, -0.008, 0.083, 0.098], [1.782, 0, -0.012, 0.012, 0.014]]); for (const s of [0, 1]) { const o = P.length / 3, V = [[-0.07, 1.672, 0.066], [0.07, 1.672, 0.066], [0.056, 1.655, 0.166], [-0.056, 1.655, 0.166]]; for (const p of V) { P.push(p[0], p[1] - s * 0.006, p[2]); N.push(0, s ? -1 : 1, 0.15); U.push(1, 5); } if (s) I.push(o, o + 1, o + 2, o, o + 2, o + 3); else I.push(o, o + 2, o + 1, o, o + 3, o + 2); }
  loft(1, 6, 8, [[1.4, 0, -0.058, 0.078, 0.036], [1.56, 0, -0.034, 0.094, 0.07], [1.7, 0, -0.012, 0.084, 0.098]]); plate(1, 7, 0, 1.63, 0.1, 0.08, 0.034); for (const s of [-1, 1]) plate(1, 7, s * 0.056, 1.63, 0.083, 0.042, 0.032, s * 0.95);
  for (const [k, s] of [[0, 1], [1, -1]]) {
    loft(2 + k, 2, 6, [[1.238, s * 0.223, 0, 0.056, 0.058], [1.37, s * 0.208, 0, 0.06, 0.062], [1.432, s * 0.192, 0, 0.034, 0.04]]); loft(2 + k, 10, 5, [[1.095, s * 0.238, 0, 0.034, 0.036], [1.27, s * 0.221, 0, 0.043, 0.046]]);
    loft(4 + k, 10, 5, [[0.9, s * 0.24, 0.01, 0.025, 0.028], [1.03, s * 0.238, 0.004, 0.038, 0.041], [1.135, s * 0.236, 0, 0.037, 0.039]]); loft(4 + k, 0, 5, [[0.765, s * 0.234, 0.024, 0.008, 0.02], [0.82, s * 0.237, 0.02, 0.017, 0.041], [0.915, s * 0.24, 0.01, 0.024, 0.028]]);
    loft(6 + k, 3, 6, [[0.455, s * 0.096, 0.004, 0.034, 0.036], [0.52, s * 0.096, 0.004, 0.058, 0.06], [0.93, s * 0.086, 0, 0.082, 0.09]]); loft(8 + k, 9, 6, [[0.09, s * 0.097, -0.012, 0.038, 0.042], [0.34, s * 0.096, -0.008, 0.054, 0.058], [0.52, s * 0.096, 0.006, 0.054, 0.056]]);
    loft(8 + k, 4, 6, [[0, s * 0.1, 0.048, 0.046, 0.13], [0.055, s * 0.1, 0.044, 0.049, 0.126], [0.12, s * 0.097, -0.01, 0.04, 0.05]]);
  }
  return (shape = { P: new Float32Array(P), N: new Float32Array(N), U: new Float32Array(U), I: new Uint16Array(I) });
}

// ---------- in the stand ----------
const pack = (c) => round(sqrt(c[0]) * 255) + round(sqrt(c[1]) * 255) * 256 + round(sqrt(c[2]) * 255) * 65536, v4 = (a) => `vec4(${a.map((v) => v.toFixed(3)).join(', ')})`, v3 = (a) => `vec3(${a.map((v) => v.toFixed(4)).join(', ')})`, list = (t, a, f) => `${t}[${a.length}](${a.map(f).join(', ')})`;
let mat = null;
function material(world) {
  if (mat) return mat; mat = new THREE.MeshStandardMaterial({ roughness: 0.88 }); mat.name = 'fans'; mat.userData.clFill = 1; const STAND = POSES.slice(0, 8);
  const PARS = `
uniform float uTime;
const vec4 fanA[8] = ${list('vec4', STAND, (p) => v4(p[0]))}; const vec4 fanL[8] = ${list('vec4', STAND, (p) => v4(p[1]))}; const vec4 fanR[8] = ${list('vec4', STAND, (p) => v4(p[2]))};
const vec3 fanSkin[6] = ${list('vec3', SKIN, v3)}; const vec3 fanHair[6] = ${list('vec3', HAIR, v3)};
vec3 fanX(vec3 p, float a){ float c = cos(a), s = sin(a); return vec3(p.x, c * p.y - s * p.z, s * p.y + c * p.z); }
vec3 fanY(vec3 p, float a){ float c = cos(a), s = sin(a); return vec3(c * p.x + s * p.z, p.y, c * p.z - s * p.x); }
vec3 fanZ(vec3 p, float a){ float c = cos(a), s = sin(a); return vec3(c * p.x - s * p.y, s * p.x + c * p.y, p.z); }
float fanBits(float q, float at, float n){ return mod(floor(q / at + 0.001), n); }
vec3 fanCol(float q){ vec3 c = vec3(fanBits(q, 1.0, 256.0), fanBits(q, 256.0, 256.0), fanBits(q, 65536.0, 256.0)) / 255.0; return c * c; }
void fanPose(inout vec3 p, inout vec3 n){
  float q = instanceColor.z, ph = fanBits(q, 512.0, 32.0), t = uTime + ph * 5.3; int b = int(uv.x + 0.5), r = int(uv.y + 0.5), k = int(fanBits(q, 64.0, 8.0)); float s = (b % 2 == 0) ? 1.0 : -1.0; vec4 A = fanA[k];
  if ((r == 5 && fanBits(q, 16384.0, 2.0) < 0.5) || (r == 6 && fanBits(q, 32768.0, 2.0) < 0.5) || (r == 7 && fanBits(q, 65536.0, 2.0) < 0.5)) p = vec3(0.0, 1.62, 0.0);
  if (b == 1) { float y = 0.5 * sin(t * 0.21) + 0.22 * sin(t * 0.67); p -= ${v3(NECK)}; p = fanY(fanX(p, A.w), y) + ${v3(NECK)}; n = fanY(fanX(n, A.w), y); }
  else if (b >= 2 && b <= 5) {
    vec4 K = s > 0.0 ? fanL[k] : fanR[k]; if ((k == 3 && s < 0.0) || k == 5) { K.y += 0.16 * sin(t * 6.0); K.z += 0.3 * sin(t * 6.0 + 1.0); } if (k == 4) K.w += 0.13 * sin(t * 11.0); if (k == 7 && s < 0.0) K.x += 0.35 * max(0.0, sin(t * 4.0));
    vec3 E = ${v3(ELBOW)} * vec3(s, 1.0, 1.0), S = ${v3(SHOULDER)} * vec3(s, 1.0, 1.0); if (b >= 4) { p = fanX(p - E, K.z) + E; n = fanX(n, K.z); }
    p = fanY(fanX(fanZ(p - S, s * K.y), K.x), -s * K.w) + S; n = fanY(fanX(fanZ(n, s * K.y), K.x), -s * K.w);
  }
  if (b <= 5) { float l = A.y + 0.02 * sin(t * 1.1); p = fanX(p - ${v3(HIP)}, l) + ${v3(HIP)}; n = fanX(n, l); }
  else { vec3 J = ${v3(KNEE)} * vec3(s, 1.0, 1.0), L = ${v3(LEG)} * vec3(s, 1.0, 1.0); float a = A.x * 1.5; if (b >= 8) { p = fanX(p - J, a) + J; n = fanX(n, a); } a = A.x * -1.48; p = fanY(fanX(p - L, a), s * A.z) + L; n = fanY(fanX(n, a), s * A.z); }
  p.y -= A.x * ${SINK.toFixed(3)}; if (k == 5 && b <= 5) p.y += 0.03 * abs(sin(t * 3.0));
}
vec3 fanTint(){
  int r = int(uv.y + 0.5); float q = instanceColor.z; vec3 skin = fanSkin[int(fanBits(q, 1.0, 8.0))], hair = fanHair[int(fanBits(q, 8.0, 8.0))], top = fanCol(instanceColor.x), leg = fanCol(instanceColor.y);
  if (r == 0) return skin; if (r == 1 || r == 6) return hair; if (r == 2) return top; if (r == 3) return leg; if (r == 4) return fanBits(q, 512.0, 2.0) < 0.5 ? vec3(0.5) : vec3(0.03); if (r == 5) return mix(top.bgr, vec3(0.7), 0.25); if (r == 7) return vec3(0.012); if (r == 8) return skin * 0.13;
  if (r == 9) return fanBits(q, 131072.0, 2.0) < 0.5 ? leg : skin; return fanBits(q, 262144.0, 2.0) < 0.5 ? skin : top;
}`;
  mat.userData.hooks = [(sh) => { sh.uniforms.uTime = world.uniforms.uTime; sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>' + PARS).replace('#include <color_vertex>', 'vColor = vec4( fanTint(), 1.0 );').replace('#include <beginnormal_vertex>', 'vec3 objectNormal = normal, fanP = position; fanPose( fanP, objectNormal );').replace('#include <begin_vertex>', 'vec3 transformed = fanP;'); }];
  mat.customProgramCacheKey = () => 'fans'; world.setupMaterial(mat); return mat;
}
const pick = (a, f) => a[floor(f() * a.length)];
// seats: [x, height of the floor, z, direction, stands?]. The bench must be 0.4 m high
export function fans(g, seats, f) {
  if (!seats.length) return null; const B = body(), G = new THREE.BufferGeometry(); G.setAttribute('position', new THREE.BufferAttribute(B.P, 3)); G.setAttribute('normal', new THREE.BufferAttribute(B.N, 3)); G.setAttribute('uv', new THREE.BufferAttribute(B.U, 2)); G.setIndex(new THREE.BufferAttribute(B.I, 1)); G.userData.lodK = 0.42;
  const m = new THREE.InstancedMesh(G, material(g.world), seats.length), M = new THREE.Matrix4(), C = (m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(seats.length * 3), 3)).array;
  seats.forEach(([x, y, z, yaw, up], i) => {
    const s = 0.93 + 0.12 * f(), v = f(), pose = up ? 5 + floor(f() * 3) : v < 0.4 ? 0 : v < 0.62 ? 1 : v < 0.84 ? 2 : v < 0.91 ? 3 : 4, long = f() < 0.42 ? 1 : 0, cap = f() < 0.24 ? 1 : 0, glasses = f() < 0.26 ? 1 : 0, short = f() < 0.4 ? 1 : 0, sleeve = f() < 0.2 ? 1 : 0; m.setMatrixAt(i, M.makeRotationY(yaw).scale({ x: s, y: s, z: s }).setPosition(x, y, z));
    C[i * 3] = pack(pick(TOPS, f)); C[i * 3 + 1] = pack(pick(LEGS, f)); C[i * 3 + 2] = floor(f() * 6) + 8 * floor(f() * 6) + 64 * pose + 512 * floor(f() * 32) + 16384 * cap + 32768 * long + 65536 * glasses + 131072 * short + 262144 * sleeve;
  });
  m.castShadow = false; m.receiveShadow = true; m.userData.far = 420; m.userData.kind = 'fans'; m.name = 'fans'; m.matrixAutoUpdate = false; m.computeBoundingSphere(); g.world.props.group.add(m); return m;
}

// ---------- on a ride ----------
const rx = (p, a) => { const c = cos(a), s = sin(a), y = p[1], z = p[2]; p[1] = c * y - s * z; p[2] = s * y + c * z; }, ry = (p, a) => { const c = cos(a), s = sin(a), x = p[0], z = p[2]; p[0] = c * x + s * z; p[2] = c * z - s * x; }, rz = (p, a) => { const c = cos(a), s = sin(a), x = p[0], y = p[1]; p[0] = c * x - s * y; p[1] = s * x + c * y; }, move = (p, J, s, k) => { p[0] += J[0] * s * k; p[1] += J[1] * k; p[2] += J[2] * k; };
// somebody on a seat, hips at x, y, z, looking towards +z (dir 1) or -z (dir -1); b: a mesh under construction (GB); up: arms in the air
export function guest(b, x, y, z, dir, f, up) {
  const B = body(), [A, AL, AR] = POSES[up ? 8 : 0], skin = pick(SKIN, f), hair = pick(HAIR, f), top = pick(TOPS, f), leg = pick(LEGS, f), has = { 5: f() < 0.2, 6: f() < 0.45, 7: f() < 0.25 }, short = f() < 0.5, n = B.P.length / 3, at = new Int32Array(n).fill(-1), p = [0, 0, 0], q = [0, 0, 0], y0 = y + 0.05 - (LEG[1] - SINK), nod = A[3] + 0.1 * (f() - 0.5), turn = 0.7 * (f() - 0.5);
  const tint = (r) => (r === 0 ? skin : r === 1 || r === 6 ? hair : r === 2 ? top : r === 3 ? leg : r === 4 ? [0.3, 0.3, 0.3] : r === 5 ? [top[2], top[1], top[0]] : r === 7 ? [0.012, 0.012, 0.012] : r === 8 ? skin.map((v) => v * 0.13) : r === 9 ? (short ? skin : leg) : skin);
  const vertex = (i) => {
    if (at[i] >= 0) return at[i]; const k = B.U[i * 2], r = B.U[i * 2 + 1], s = k % 2 ? -1 : 1; for (let e = 0; e < 3; e++) { p[e] = B.P[i * 3 + e]; q[e] = B.N[i * 3 + e]; } const both = (J, side, ...f2) => { move(p, J, side, -1); for (const [fn, a] of f2) { fn(p, a); fn(q, a); } move(p, J, side, 1); };
    if (k === 1) both(NECK, 1, [rx, nod], [ry, turn]); else if (k >= 2 && k <= 5) { const K = s > 0 ? AL : AR; if (k >= 4) both(ELBOW, s, [rx, K[2]]); both(SHOULDER, s, [rz, s * K[1]], [rx, K[0]], [ry, -s * K[3]]); } if (k <= 5) both(HIP, 1, [rx, A[1]]); else { if (k >= 8) both(KNEE, s, [rx, 1.35]); both(LEG, s, [rx, -1.48], [ry, s * A[2]]); }
    return (at[i] = b.vert(x + p[0] * dir, y0 + p[1] - SINK, z + p[2] * dir, q[0] * dir, q[1], q[2] * dir, 0, 0, tint(r)));
  };
  for (let i = 0; i < B.I.length; i += 3) { const r = B.U[B.I[i] * 2 + 1]; if (r >= 5 && r <= 7 && !has[r]) continue; b.tri(vertex(B.I[i]), vertex(B.I[i + 1]), vertex(B.I[i + 2])); }
}
