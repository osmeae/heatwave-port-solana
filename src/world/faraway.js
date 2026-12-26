import * as THREE from 'three';
import { rng } from '../core/utils.js';
import { ISLES, BRIDGE, deckY, country } from './farmap.js';
import { SEA } from './shore.js';
import { letGo } from './geom.js';

// What stands on the land around Port Solana (its ground is drawn by the sea shader from farmap.js): the skyline of the mainland, hotels along
// the next beaches, woods, bridges from island to island, ships at anchor. One mesh, one draw call, about thirty thousand triangles; nothing
// of it can be reached. By night windows, street lamps on the bridges and red lights on masts and towers.
const { sin, cos, PI, max, min, floor } = Math;

export function makeFarMaterial(world) {
  const S = world.sky || {}, u = { uSunDir: { value: S.sunDir || new THREE.Vector3(0, 1, 0) }, uSun: { value: new THREE.Color() }, uSky: { value: new THREE.Color() }, uGround: { value: new THREE.Color() }, uNight: world.uniforms.uNight, uTime: world.uniforms.uTime };
  const m = new THREE.ShaderMaterial({ uniforms: u, vertexColors: true, side: THREE.DoubleSide,
    vertexShader: 'attribute vec4 aFar; varying vec3 vN, vC, vP; varying vec4 vF; void main(){ vN = normal; vC = color; vF = aFar; vP = position; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform vec3 uSunDir, uSun, uSky, uGround; uniform float uNight, uTime; varying vec3 vN, vC, vP; varying vec4 vF;
float h1(vec2 p){ vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
void main(){ vec3 n = normalize(vN), c = vC, e = vec3(0.0); float k = vF.z;
  if (k > 0.5 && k < 1.5 && n.y < 0.5) { // walls with windows (x along the wall, y height, w number of the building)
    vec2 q = vF.xy / vec2(4.2, 3.4), px = max(fwidth(q), vec2(1e-3)), f = fract(q), id = floor(q); float w = clamp((0.36 - abs(f.x - 0.5)) / px.x + 0.5, 0.0, 1.0) * clamp((0.3 - abs(f.y - 0.5)) / px.y + 0.5, 0.0, 1.0), far = smoothstep(0.7, 2.2, max(px.x, px.y)); w = mix(w, 0.42, far);
    c = mix(c, vec3(0.06, 0.085, 0.11), w * 0.75); float lit = step(0.62, h1(id + vF.w * 91.7)) ; lit = mix(lit, 0.3 * (0.5 + h1(floor(q / 6.0) + vF.w)), far); e = mix(vec3(1.0, 0.72, 0.4), vec3(0.85, 0.92, 1.0), step(0.7, h1(id * 1.7 + vF.w))) * w * lit * uNight * 0.9; }
  else if (k > 1.5 && k < 2.5) { e = vC * uNight * 7.0; c = vec3(0.3); } // lamps
  else if (k > 2.5) { e = vec3(1.0, 0.06, 0.03) * uNight * 9.0 * step(0.45, fract(uTime * 0.55 + vF.w)); c = vec3(0.3, 0.05, 0.04); }
  gl_FragColor = vec4(c * (uSun * max(dot(n, uSunDir), 0.0) + uSky * (0.5 + 0.5 * n.y) + uGround * (0.5 - 0.5 * n.y)) + e, 1.0); }` });
  m.name = 'far'; m.toneMapped = false; return m;
}
export function lightFar(mat, sky) { const u = mat.uniforms, k = (sky.sunUp ? sky.sunIntensity : 0) / PI, c = sky.sunColor; u.uSun.value.setRGB(c.r * k, c.g * k, c.b * k); u.uSky.value.copy(sky.mean); u.uGround.value.copy(sky.below); }

export function* buildFaraway(world, mat) {
  const P = [], N = [], C = [], F = [], I = [], r = rng(60221), q = {}, land = (x, z) => country(x, z, q).s;
  const face = (a, b, c, d, n, col, f) => { const o = P.length / 3; for (const [i, p] of [a, b, c, d].entries()) { P.push(p[0], p[1], p[2]); N.push(n[0], n[1], n[2]); C.push(col[0], col[1], col[2]); F.push(...(f ? f(i) : [0, 0, 0, 0])); } I.push(o, o + 1, o + 2, o, o + 2, o + 3); };
  // box standing at y0, turned by yaw; k: 0 plain 1 windows 2 lamp 3 red light; top: how much narrower the upper end is
  const box = (x, y0, z, w, h, d, yaw, col, k = 0, top = 1, seed = r()) => {
    const c = cos(yaw), s = sin(yaw), p = (a, b, t) => { const e = t ? top : 1, X = (a * w * e) / 2, Z = (b * d * e) / 2; return [x + X * c + Z * s, y0 + t * h, z - X * s + Z * c]; }, sides = [[-1, 1, 1, 1, w], [1, 1, 1, -1, d], [1, -1, -1, -1, w], [-1, -1, -1, 1, d]];
    for (const [a0, b0, a1, b1, L] of sides) { const nx = (b0 + b1) / 2 === 0 ? (a0 + a1) / 2 : 0, nz = nx ? 0 : (b0 + b1) / 2; face(p(a0, b0, 0), p(a1, b1, 0), p(a1, b1, 1), p(a0, b0, 1), [nx * c + nz * s, top < 1 ? 0.45 : 0, -nx * s + nz * c], col, (i) => [i === 1 || i === 2 ? L : 0, i > 1 ? h : 0, k, seed]); } face(p(-1, 1, 1), p(1, 1, 1), p(1, -1, 1), p(-1, -1, 1), [0, 1, 0], k === 1 ? [col[0] * 0.8, col[1] * 0.8, col[2] * 0.8] : col, () => [0, 0, k === 1 ? 0 : k, seed]);
  };
  const STONE = [[0.62, 0.59, 0.54], [0.5, 0.5, 0.5], [0.66, 0.6, 0.5], [0.42, 0.46, 0.5], [0.3, 0.36, 0.42], [0.7, 0.68, 0.64], [0.56, 0.44, 0.38]], pick = (a) => a[floor(r() * a.length)], Y = SEA - 0.3;
  const tower = (x, z, h, w) => { const c = pick(STONE), yaw = floor(x / 3100) * 0.37 + floor(z / 2700) * 0.61; box(x, Y, z, w, h, w * r.range(0.55, 1), yaw, c, 1); if (h > 90 && r() < 0.6) box(x, Y + h, z, w * 0.6, h * 0.13, w * 0.5, yaw, c, 1); if (h > 120) { box(x, Y + h * 1.0, z, 1.6, 34, 1.6, yaw, [0.4, 0.4, 0.4], 0); box(x, Y + h + 34, z, 5, 4, 5, yaw, [0.4, 0.05, 0.03], 3); } };
  // downtown across the bay
  for (let i = 0, k = 0; i < 400 && k < 85; i++) { const a = r() * 2 * PI, d = Math.sqrt(r()), x = -4560 + cos(a) * d * 720, z = -560 + sin(a) * d * 760; if (land(x, z) < 45) continue; const m = max(0, 1 - d); tower(x, z, 34 + 185 * m * r.range(0.55, 1.1) + 30 * r(), r.range(28, 52)); k++; } yield;
  // hotels on the ocean side of the northern beach and of Long Key, condominiums along the bay
  for (let z = -2620; z > -7900; z -= r.range(55, 120)) { let x = 900; while (x > -900 && land(x, z) < 70) x -= 14; if (x > -900) tower(x - r.range(0, 60), z, r.range(26, 74) * (r() < 0.18 ? 1.7 : 1), r.range(26, 48)); if (r() < 0.25) { let y = -1500; while (y < 500 && land(y, z) < 60) y += 20; tower(y, z, r.range(18, 60), r.range(22, 36)); } }
  for (let z = 5000; z < 7800; z += r.range(180, 420)) { let x = 900; while (x > -1400 && land(x, z) < 80) x -= 16; tower(x, z, r.range(20, 58), r.range(24, 40)); } yield;
  for (let z = -8200; z < 8200; z += r.range(90, 260)) { let x = -3300; while (x > -5600 && land(x, z) < 60) x -= 18; tower(x - r.range(0, 260), z, r.range(20, 70) * (Math.abs(z + 600) < 1700 ? 1.5 : 1), r.range(24, 46)); if (r() < 0.5) tower(x - r.range(300, 1600), z, r.range(12, 34), r.range(30, 70)); } yield;
  // harbour: sheds, containers, cranes
  for (let i = 0; i < 26; i++) { const t = r(), x = -3400 + 520 * t + r.range(-20, 20), z = 320 - 105 * t + r.range(-120, 120); if (land(x, z) < 25) continue; if (r() < 0.4) box(x, Y, z, r.range(50, 100), r.range(9, 14), r.range(26, 44), 0.2, [0.6, 0.6, 0.6]); else box(x, Y, z, 60, r.range(6, 15), 24, 0.2, pick([[0.5, 0.14, 0.08], [0.1, 0.2, 0.42], [0.5, 0.32, 0.08], [0.1, 0.32, 0.2]])); }
  for (let i = 0; i < 5; i++) { const x = -3330 + i * 105, z = 460 - i * 21; for (const s of [-9, 9]) box(x + s, Y, z, 3, 52, 14, 0.2, [0.55, 0.12, 0.06]); box(x, Y + 50, z + 10, 5, 4, 78, 0.2, [0.55, 0.12, 0.06]); box(x, Y + 55, z, 3, 3, 3, 0, [0.4, 0.05, 0.03], 3); }
  // woods: clumps of trees, dense on wild land and along the water
  const G1 = [[0.024, 0.045, 0.016], [0.034, 0.058, 0.02], [0.045, 0.066, 0.024]], clump = (x, z, k) => box(x, Y - 0.5, z, r.range(18, 46) * k, r.range(7, 13), r.range(14, 30) * k, r() * PI, pick(G1), 0, 0.62);
  for (const [ax, az, bx, bz, r0, r1, b] of ISLES) { const L = Math.hypot(bx - ax, bz - az), R = max(r0, r1), n = min(330, ((L + 2 * R) * 2 * R) / (b < 0.1 ? 2100 : 9000)); for (let i = 0; i < n; i++) { const t = r.range(-R / (L + 1), 1 + R / (L + 1)), a = r.range(-1, 1) * R, ux = (bx - ax) / (L || 1), uz = (bz - az) / (L || 1), x = ax + (bx - ax) * t - uz * a, z = az + (bz - az) * t + ux * a, s = land(x, z); if (s > 14 && (b < 0.5 || r() < 0.6)) clump(x, z, 1); } } yield;
  for (let z = -8500; z < 8500; z += 46) { let x = -3300; while (x > -5600 && land(x, z) < 22) x -= 14; if (r() < 0.75) clump(x, z, 1.1); if (r() < 0.6) clump(x - r.range(80, 1500), z, 1.4); } yield;
  // bridges: deck on pillars, lamps on both sides
  const bridge = (pts, w, top) => { for (let i = 0; i + 1 < pts.length; i++) {
    const [ax, az] = pts[i], [bx, bz] = pts[i + 1], L = Math.hypot(bx - ax, bz - az), n = Math.ceil(L / 62), yaw = Math.atan2(-(bz - az), bx - ax), nx = sin(yaw), nz = cos(yaw), near = ax === BRIDGE.ax, P = (t, o, y) => [ax + (bx - ax) * t + nx * o, y, az + (bz - az) * t + nz * o], GREY = [0.36, 0.355, 0.34], ROAD = [0.12, 0.12, 0.12];
    const S = [], H = []; for (let k = 0; k <= n; k++) { const t = k / n, p = P(t, 0, 0), rise = min(1, min(t, 1 - t) * L / 260); S.push(land(p[0], p[2])); H.push(near ? deckY(t * L) : max(S[k] > 12 ? 0.6 : 3.5, top * rise * rise * (3 - 2 * rise))); }
    for (let k = 0; k < n; k++) { // road, both sides with a parapet, underside, pillar, lamps
      const a = k / n, b = (k + 1) / n, ya = H[k], yb = H[k + 1], h = w / 2, up = [0, 1, 0]; face(P(a, h, ya), P(b, h, yb), P(b, -h, yb), P(a, -h, ya), up, ROAD); face(P(a, -h, ya - 1.7), P(b, -h, yb - 1.7), P(b, h, yb - 1.7), P(a, h, ya - 1.7), [0, -1, 0], GREY);
      for (const e of [-1, 1]) { const o = e * h, q = e * (h - 0.35), f = [nx * e, 0, nz * e]; face(P(a, o, ya - 1.7), P(b, o, yb - 1.7), P(b, o, yb + 1), P(a, o, ya + 1), f, GREY); if (near) { face(P(a, q, ya), P(b, q, yb), P(b, q, yb + 1), P(a, q, ya + 1), [-f[0], 0, -f[2]], GREY); face(P(a, o, ya + 1), P(b, o, yb + 1), P(b, q, yb + 1), P(a, q, ya + 1), up, GREY); } }
      const m = P((a + b) / 2, 0, 0), ym = (ya + yb) / 2; if (S[k] < 8) box(m[0], Y - 6, m[2], 3, ym - Y + 4.5, w * 0.62, yaw, [0.4, 0.39, 0.37]); for (const e of [-1, 1]) { const l = P((a + b) / 2, e * w * 0.42, 0); if (near) box(l[0], ym, l[2], 0.22, 8.6, 0.22, yaw, [0.2, 0.2, 0.2]); box(l[0], ym + 8.6, l[2], 1.3, 0.5, 1.3, yaw, [1, 0.62, 0.3], 2); }
    } } };
  bridge([[BRIDGE.ax, BRIDGE.az], [BRIDGE.bx, BRIDGE.bz], [-2800, 1270], [-3080, 1258], [-3590, 1245], [-4420, 1215]], 19, 13); bridge([[-560, -3060], [-1480, -2760], [-2950, -1500], [-3240, -1760], [-4300, -1950]], 17, 12); bridge([[-3420, 330], [-4250, 40]], 20, 12); bridge([[-560, 8150], [-1120, 9040], [-1360, 9430], [-1860, 9900], [-2130, 10170], [-2660, 10660]], 14, 7); bridge([[60, 3700], [240, 4640]], 14, 8);
  // masts, a lighthouse, ships at anchor
  for (const [x, z, h] of [[-5200, 1500, 210], [-5450, 1700, 180], [-6100, -2600, 240], [-5800, 3800, 170]]) { box(x, Y, z, 3, h, 3, 0, [0.5, 0.2, 0.15]); for (const k of [0.5, 1]) box(x, Y + h * k, z, 4.5, 4, 4.5, 0, [0.4, 0.05, 0.03], 3); } box(110, Y, 3820, 9, 34, 9, 0.4, [0.75, 0.73, 0.68], 0, 0.6); box(110, Y + 34, 3820, 5, 4, 5, 0.4, [1, 0.9, 0.6], 2);
  const ship = (x, z, yaw, L, col, cargo) => { const c = cos(yaw), s = sin(yaw), at = (a) => [x + a * c, z - a * s]; box(x, SEA - 2, z, L, 11, L * 0.15, yaw, col, 0, 1.04); const b = at(-L * 0.38); box(b[0], SEA + 9, b[1], L * 0.1, 19, L * 0.13, yaw, [0.75, 0.74, 0.7], 1); box(b[0], SEA + 28, b[1], 5, 7, 5, yaw, [0.5, 0.2, 0.1]); if (cargo) for (let i = 0; i < 6; i++) { const q2 = at(-L * 0.25 + i * L * 0.115); box(q2[0], SEA + 9, q2[1], L * 0.105, r.range(5, 16), L * 0.13, yaw, pick([[0.5, 0.14, 0.08], [0.1, 0.2, 0.42], [0.55, 0.4, 0.1], [0.12, 0.34, 0.22], [0.5, 0.5, 0.5]])); } else for (let i = 0; i < 3; i++) { const q2 = at(-L * 0.16 + i * L * 0.2); box(q2[0], SEA + 9, q2[1], L * 0.13, 3.5, L * 0.11, yaw, [0.42, 0.18, 0.12]); } for (const a of [-0.38, 0.42]) { const p = at(a * L); box(p[0], SEA + 36, p[1], 1.6, 1.6, 1.6, yaw, [1, 0.8, 0.5], 2); } };
  ship(2750, -1650, 0.5, 235, [0.05, 0.1, 0.2], true); ship(3500, 820, 0.62, 190, [0.24, 0.05, 0.04], false); ship(2500, 2550, 0.45, 210, [0.04, 0.12, 0.08], true); ship(5200, -400, 1.9, 250, [0.08, 0.08, 0.09], true);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); g.setAttribute('aFar', new THREE.Float32BufferAttribute(F, 4)); g.setIndex(P.length / 3 > 65535 ? new THREE.Uint32BufferAttribute(I, 1) : new THREE.Uint16BufferAttribute(I, 1)); g.computeBoundingSphere(); letGo(g);
  const m = new THREE.Mesh(g, mat); m.name = 'far country'; m.frustumCulled = false; m.castShadow = false; m.receiveShadow = false; m.matrixAutoUpdate = false; m.hwOrd = 5; return m;
}
