import * as THREE from 'three';
import { hwPlain } from '../core/vendor-hooks.js';
import { DECALS } from './decal-atlas.js';
import { ROADTYPES } from './citygen.js';
import { SITES } from './shopfronts.js';
import { rng } from '../core/utils.js';

// Streets and pavements. The scanned textures only give the grain; the shaders below add what happens over years and at the scale of a street:
// wheel tracks, oil in the lane middle, resurfaced stretches, cracked old asphalt, concrete gutters, slabs of different age, joints with weeds,
// chewing gum, stained and painted kerbs. Single things (covers, cracks, patches, tactile paving, graffiti…) are flat pictures from one atlas
// (tex/decals.webp), all in the same meshes as the road paint. In those meshes u > 1.5 means "plain paint" and u < -0.5 "light falling out of a shop".
// Attribute aRoad:  road: metres from the centre line, half width of the carriageway, 1 street 2 avenue 3 drive 4 junction (+8: runs west-east), 0..1 how close to a stop line
//                   pavement: metres from the kerb, 1, tone of the district (0 grey 1 pink 2 pale), 0      kerb: 0, 1, 0 bare 1 yellow 2 red, 0

const PARS = `
uniform sampler2D uGrime; uniform sampler2D uOld; uniform float uKind; varying vec4 vRd; varying vec3 vGP; float gR = 0.0;
float gh(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float gp(float x, float p, float a, float b, float w){ vec2 e = vec2(x + w * 0.5, x - w * 0.5) / p, F = floor(e), I = F * (b - a) + clamp((e - F) * p - a, 0.0, b - a); return clamp((I.x - I.y) / w, 0.0, 1.0); }
float sq(float x){ return x * x; } float gl1(vec3 c){ return dot(c, vec3(0.3, 0.6, 0.1)); }`;

const ROAD = `#include <map_fragment>
{ vec2 P = vGP.xz; float lat = abs(vRd.x), hf = vRd.y, px = max(length(fwidth(P)), 1e-3); int fl = int(vRd.z + 0.5); bool we = fl >= 8; if (we) fl -= 8; float al = we ? P.x : P.y, sd = step(0.0, vRd.x);
  vec4 a1 = texture2D(uGrime, P * 0.0117), a2 = texture2D(uGrime, P * 0.053 + 0.37);
#ifndef GROUND_LOW
  float l = gl1(mix(diffuseColor.rgb, texture2D(map, mat2(0.8, 0.6, -0.6, 0.8) * vMapUv * 0.43 + 0.31).rgb, 0.45)) / 0.082; vec4 a3 = texture2D(uGrime, P * 0.33);
  float old = smoothstep(0.5, 0.62, a1.r + (a2.r - 0.5) * 0.3); float cl = gl1(texture2D(uOld, P / 3.3).rgb) / 0.101;
#else
  float l = gl1(diffuseColor.rgb) / 0.082, old = 0.0, cl = 1.0; vec4 a3 = a2;
#endif
  float sec = floor(al / 37.0 + sd * 0.4), hs = gh(vec2(sec + sd * 17.0, floor(dot(P, vec2(we ? 0.0 : 1.0, we ? 1.0 : 0.0)) / 40.0))); bool lane = hf > 0.0 && fl < 4;
  float fresh = lane && hs > 0.74 ? 1.0 : 0.0; old *= 1.0 - fresh; vec3 c = mix(vec3(0.097, 0.096, 0.094) * l, vec3(0.13, 0.127, 0.12) * cl, old) * (0.78 + 0.44 * a1.r) * (0.88 + 0.24 * a2.r); c *= mix(1.0, 0.66, fresh);
  if (lane) { // the seam of a resurfaced stretch, tracks of the wheels, drops in between
    float seam = gp(al + sd * 14.8, 37.0, 0.0, 0.05, px) * step(0.5, gh(vec2(sec, 3.0))); c *= 1.0 - 0.55 * seam;
    float lw = fl == 2 ? 3.4 : 3.6, l0 = fl == 2 ? 1.6 : 0.0, k = floor((lat - l0) / lw), m = l0 + (k + 0.5) * lw, d = abs(lat - m), on = step(0.0, lat - l0) * step(k, fl == 2 ? 1.5 : 0.5);
    float tr = exp(-sq((d - 0.8) / 0.34)) * on * (0.55 + 0.9 * a2.r), oil = exp(-sq(d / 0.42)) * on * (0.25 + 0.75 * smoothstep(0.35, 0.75, a3.r)) * (0.5 + 1.1 * vRd.w); c *= 1.0 - 0.2 * tr - 0.3 * oil; gR = 0.16 * tr + 0.2 * oil; c = mix(c, vec3(gl1(c)), 0.3 * tr);
    float edge = hf - lat; if (fl != 2 && edge < 2.55) c *= 1.05 + 0.08 * a2.r; // parking lane: less driven on, paler
    float gu = smoothstep(0.46 + px, 0.46 - px, edge); vec3 cc = vec3(0.34, 0.33, 0.305) * (0.75 + 0.35 * a3.r) * (0.9 + 0.2 * a2.r); cc *= 1.0 - 0.6 * gp(al, 3.0, 0.0, 0.02, px); cc *= mix(0.45, 1.0, smoothstep(0.0, 0.3, edge + (a3.r - 0.5) * 0.2)); c = mix(c, cc, gu); gR *= 1.0 - gu;
    c = mix(c, vec3(0.2, 0.175, 0.13), smoothstep(0.75, 0.42, edge) * smoothstep(0.52, 0.8, a2.r) * 0.55); // sand and leaves along the kerb
  } else if (hf > 0.0) { float mid = smoothstep(9.0, 0.0, length(vec2(vRd.x, 0.0))); c *= 0.9 - 0.12 * a2.r * mid; gR = 0.08; }
  c *= 1.0 - 0.5 * smoothstep(0.02, 0.3, a3.b) * smoothstep(0.12, 0.03, px);
  diffuseColor.rgb = c; }`;

const WALK = `#include <map_fragment>
{ vec2 P = vGP.xz; float px = max(length(fwidth(P)), 1e-3), near = 1.0 - smoothstep(0.25, 1.1, px); vec4 a1 = texture2D(uGrime, P * 0.0133 + 0.21), a2 = texture2D(uGrime, P * 0.061); float l = gl1(diffuseColor.rgb); 
#ifndef GROUND_LOW
  vec4 a3 = texture2D(uGrime, P * 0.43);
#else
  vec4 a3 = a2;
#endif
  if (uKind > 3.5) { vec3 c = diffuseColor.rgb; c = mix(vec3(gl1(c)) * vec3(1.06, 0.99, 0.9), c, 0.62); diffuseColor.rgb = c * (0.78 + 0.42 * a1.r) * (0.88 + 0.24 * a2.r) * 1.15; }
  else if (uKind > 2.5) { float j = max(gp(P.x, 4.0, 0.0, 0.045, px), gp(P.y, 4.0, 0.0, 0.045, px)), h = gh(floor(P / 4.0)); vec3 c = vec3(0.203, 0.197, 0.183) * (l / 0.092) * (0.62 + 0.72 * a1.r) * (0.8 + 0.4 * a2.r) * (1.0 + (h - 0.5) * 0.26 * near); c *= 1.0 - 0.5 * j; c *= 1.0 - 0.17 * smoothstep(0.5, 0.86, a2.r * 0.6 + a3.r * 0.4); c *= 1.0 - 0.13 * smoothstep(0.52, 0.8, texture2D(uGrime, vec2(P.x * 0.017, P.y * 0.17)).r); diffuseColor.rgb = c; }
  else if (uKind > 1.5) { // kerb, seen from the road
    float y = vGP.y / 0.15; vec3 c = vec3(0.42, 0.41, 0.385) * (l / 0.117) * (0.7 + 0.5 * a3.r); int t = int(vRd.z + 0.5); if (t > 0) c = mix(c, (t == 1 ? vec3(0.62, 0.42, 0.06) : vec3(0.5, 0.05, 0.04)) * (0.8 + 0.4 * a3.r), smoothstep(0.36, 0.5, a3.r * 0.5 + a2.r * 0.6));
    c *= mix(0.42, 1.0, smoothstep(0.0, 0.75, y + (a3.r - 0.5) * 0.7)); float sc = smoothstep(0.62, 0.78, texture2D(uGrime, vec2((P.x + P.y) * 0.21, y * 0.12)).r); c *= 1.0 - 0.6 * sc * smoothstep(1.0, 0.4, y); diffuseColor.rgb = c; }
  else { // pavement: poured slabs with joints
    float s = 1.52; vec2 id = floor(P / s); float h = gh(id), h3 = gh(id + 31.0); vec3 b = vRd.z > 1.5 ? vec3(0.42, 0.405, 0.37) : vRd.z > 0.5 ? vec3(0.45, 0.355, 0.318) : vec3(0.36, 0.35, 0.325); float j = max(gp(P.x, s, 0.0, 0.014, px), gp(P.y, s, 0.0, 0.014, px));
    float tone = 1.0 + ((h - 0.5) * 0.15 + step(0.94, h) * 0.13 - step(h, 0.04) * 0.14) * near; vec3 c = b * (0.55 + 0.45 * l / 0.117) * tone * mix(vec3(1.0), vec3(1.03, 1.0, 0.95), (h3 - 0.5) * near);
    c *= (0.78 + 0.42 * a1.r) * (0.86 + 0.28 * a2.r); c *= 1.0 - 0.26 * smoothstep(0.5, 0.8, a2.r * 0.55 + a3.r * 0.45); // stains
    vec2 f = abs(fract(P / s) - 0.5); c *= 1.0 - 0.12 * smoothstep(0.44, 0.5, max(f.x, f.y)) * near; c *= 1.0 - 0.6 * j; c = mix(c, vec3(0.1, 0.13, 0.05), j * smoothstep(0.5, 0.66, a2.r) * 0.6);
#ifndef GROUND_LOW
    if (px < 0.03) { vec2 q = P / 0.4, i = floor(q), o = vec2(gh(i), gh(i + 7.0)) * 0.7 + 0.15; float r = 0.01 + 0.014 * gh(i + 3.0), d = length(fract(q) - o) * 0.4; c *= 1.0 - 0.62 * step(0.7, gh(i + 11.0) + 0.25 * (a1.r - 0.5)) * smoothstep(r + px, r, d) * smoothstep(0.03, 0.012, px); } // chewing gum
#endif
    if (vRd.y > 0.5) { float k = smoothstep(0.17 + px * 0.5, 0.17 - px * 0.5, vRd.x); vec3 kc = vec3(0.45, 0.44, 0.415) * (0.6 + 0.4 * l / 0.117) * (0.72 + 0.5 * a3.r); kc *= 1.0 - 0.5 * max(gp(P.x + P.y, 2.4, 0.0, 0.02, px), 0.0); kc *= 1.0 - 0.3 * smoothstep(0.05, 0.0, vRd.x); c = mix(c, kc, k); c *= 1.0 - 0.4 * boxAt(vRd.x, 0.17, 0.19, px); c *= 1.0 - 0.18 * smoothstep(0.9, 0.2, vRd.x) * a2.r; }
    diffuseColor.rgb = c; }
}`;

// the ground's pictures lie flat on the world (u = x, v = -z): which way they run is known, three.js would work it out from differences between neighbouring pixels
const FLAT = THREE.ShaderChunk.normal_fragment_begin.replace(/mat3 tbn = getTangentFrame\([\s\S]*?\);/, `mat3 tbn = abs( dot( viewMatrix[ 1 ].xyz, normal ) ) > 0.7 ? mat3( viewMatrix[ 0 ].xyz, - viewMatrix[ 2 ].xyz, normal ) : mat3( cross( viewMatrix[ 1 ].xyz, normal ), viewMatrix[ 1 ].xyz, normal );`);

// kind: 0 road 1 pavement 2 kerb 3 concrete yards 4 pavers
export function groundMaterial(m, kind, world, grime, old) {
  const low = () => world.engine.qualityName === 'low' || hwPlain();
  m.name = 'ground' + kind; m.userData.hooks = [(sh) => {
    sh.uniforms.uGrime = { value: grime }; sh.uniforms.uKind = { value: kind }; if (!kind) sh.uniforms.uOld = { value: old };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aRoad; varying vec4 vRd; varying vec3 vGP;').replace('#include <fog_vertex>', '#include <fog_vertex>\nvRd = aRoad; vGP = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = (low() ? '#define GROUND_LOW\n' : '') + sh.fragmentShader.replace('#include <common>', '#include <common>' + PARS + '\nfloat boxAt(float x, float a, float b, float w){ return clamp((min(x + w * 0.5, b) - max(x - w * 0.5, a)) / w, 0.0, 1.0); }').replace('#include <map_fragment>', kind ? WALK : ROAD).replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = clamp(roughnessFactor - gR - (uKind < 2.5 ? 0.17 : 0.08) * clK.y, uKind > 2.5 && uKind < 3.5 ? 0.7 - 0.2 * clK.y : 0.3, 1.0);').replace('#include <normal_fragment_begin>', () => FLAT); // (the damp of the night: lamps and signs leave long soft lights on the street)
  }];
  m.customProgramCacheKey = () => 'ground-' + (kind ? 'walk' : 'road') + (low() ? '-low' : ''); return m;
}

export function makeDecalMaterial(tex, grime, world) {
  const m = new THREE.MeshStandardMaterial({ map: tex, vertexColors: true, transparent: true, premultipliedAlpha: true, depthWrite: false, roughness: 0.78, metalness: 0, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }); m.name = 'decals';
  m.userData.hooks = [(sh) => {
    Object.assign(sh.uniforms, { uGrime: { value: grime }, uNight: world.uniforms.uNight, uHour: world.uniforms.uHour });
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vGP;').replace('#include <fog_vertex>', '#include <fog_vertex>\nvGP = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D uGrime; uniform float uNight; uniform float uHour; varying vec3 vGP; vec3 gSpill = vec3(0.0);')
      .replace('#include <map_fragment>', 'vec4 dT = texture2D(map, vMapUv); bool dP = vMapUv.x > 1.5, dG = vMapUv.x < -0.5; if (!dP && !dG) diffuseColor *= dT;')
      .replace('#include <color_fragment>', `#include <color_fragment>
if (dP) { float a = texture2D(uGrime, vGP.xz * 0.093).r, b = texture2D(uGrime, vGP.xz * 0.61).r, px = length(fwidth(vGP.xz)), old = 0.3 * (texture2D(uGrime, vGP.xz * 0.0031).g - 0.5); diffuseColor.a = 1.0 - 0.88 * smoothstep(0.5 - old, 0.72 - old * 0.6, mix(b, 0.5, smoothstep(0.15, 0.8, px)) * 0.62 + a * 0.5); diffuseColor.rgb *= 0.72 + 0.4 * b - 0.25 * max(old, 0.0); } // some streets were painted last month, others ten years ago
if (dG) { float u = -vMapUv.x - 1.0, h = floor(u / 2.0), s = clamp(u - h * 2.0, 0.0, 1.0), t = clamp(vMapUv.y, 0.0, 1.0), hr = uHour < 6.0 ? uHour + 24.0 : uHour, on = h > 30.5 ? 1.0 : 1.0 - smoothstep(0.0, 0.1, hr - 18.0 - h * 0.5) * 0.9; float f = 1.0 - t; gSpill = vColor.rgb * f * f * smoothstep(0.0, 0.22, s) * smoothstep(1.0, 0.78, s) * uNight * on; diffuseColor = vec4(0.0); }`)
      .replace('#include <premultiplied_alpha_fragment>', '#include <premultiplied_alpha_fragment>\ngl_FragColor.rgb += gSpill;');
  }];
  m.customProgramCacheKey = () => 'decals-v2'; world.setupMaterial(m); return m;
}

// ---------------- geometry helpers ----------------
export const ROAD_ATTR = { aRoad: 4 };
export const PAINT_UV = [2, 2, 2, 2, 2, 2, 2, 2];
// flat rectangle on the ground with aRoad from a function of the corner
export function groundRect(b, x0, z0, x1, z1, y, f) { const o = b.vc; for (const [x, z] of [[x0, z1], [x1, z1], [x1, z0], [x0, z0]]) { b.set('aRoad', f(x, z)); b.vert(x, y, z, 0, 1, 0, x, -z); } b.idx.push(o, o + 1, o + 2, o, o + 2, o + 3); }

// ---------------- single things, all in the paint meshes ----------------
export function layDecals(city, cb, P, rich) {
  const r = rng(6161), white = [1, 1, 1], at = (x, z) => cb.get(x, z, 'paint');
  // on the ground: centre, size along dx, across; yaw in quarter turns or any angle
  const lay = (k, x, z, w, h, yaw, y = 0.008, col = white, i) => { const L = DECALS[k], q = L[i ?? r.int(0, L.length - 1)], c = Math.cos(yaw) / 2, s = Math.sin(yaw) / 2, C = (u, v) => [x + u * w * c + v * h * s, y, z - u * w * s + v * h * c]; at(x, z).quad(C(-1, 1), C(1, 1), C(1, -1), C(-1, -1), [q[0], q[1], q[2], q[1], q[2], q[3], q[0], q[3]], col); };
  const wall = (F, a0, a1, y0, y1, k, i, d = -0.012, flip = false) => { const L = DECALS[k], q = L[i ?? r.int(0, L.length - 1)], p = F.P(a0, d), e = F.P(a1, d), u0 = flip ? q[2] : q[0], u1 = flip ? q[0] : q[2]; at(p[0], p[1]).quad([p[0], y0, p[1]], [e[0], y0, e[1]], [e[0], y1, e[1]], [p[0], y1, p[1]], [u0, q[1], u1, q[1], u1, q[3], u0, q[3]], white); };
  const door = (x, z, m) => SITES.some((s) => Math.hypot(s.x - x, s.z - z) < m);
  for (const sg of city.segments || []) {
    const { rd, a0, a1 } = sg, T = ROADTYPES[rd.type], L = a1 - a0, z = rd.axis === 'z', yaw = z ? Math.PI / 2 : 0, W = (a, o) => (z ? [rd.pos + o, a] : [a, rd.pos + o]), put = (k, a, o, w, h, turn = 0, y, i) => { const p = W(a, o); lay(k, p[0], p[1], w, h, yaw + turn, y, white, i); };
    const lanes = rd.type === 'avenue' ? [3.3, 6.7] : [1.8], any = () => (r() < 0.5 ? -1 : 1) * r.pick(lanes), n = rich ? 1 : 0.5;
    for (let i = r.int(1, 3) * n; i > 0; i--) put('patch', r.range(a0 + 6, a1 - 6), any() + r.range(-0.5, 0.5), r.range(1.6, 4.2), r.range(1.1, 2.4), 0, 0.004);
    for (let i = r.int(2, 5) * n; i > 0; i--) put('crack', r.range(a0 + 5, a1 - 5), any() + r.range(-1.2, 1.2), r.range(4, 7.5), r.range(0.7, 1.2), r() < 0.3 ? Math.PI / 2 : r.range(-0.12, 0.12), 0.006); if (r() < 0.4) put('web', r.range(a0 + 8, a1 - 8), any(), r.range(1.8, 3), r.range(1.8, 3), r() * 6, 0.005);
    put('utility', r.range(a0 + 10, a1 - 10), any(), 0.9, 0.66, 0, 0.007); if (r() < 0.6) put('cover', r.range(a0 + 10, a1 - 10), any() * 0.6, 0.72, 0.72, r() * 6, 0.007);
    for (const s of [-1, 1]) for (let a = a0 + 9 + r() * 6; a < a1 - 6; a += r.range(34, 52)) put('grate', a, s * (rd.half - 0.24), 1.05, 0.42, 0, 0.009);
    for (const [e, dir] of [[a0, 1], [a1, -1]]) { // in front of the stop lines: oil, rubber, arrows
      const sd = (z ? dir : -dir) > 0 ? 1 : -1; for (const l of lanes) { for (let i = r.int(1, 3) * n; i > 0; i--) put('oil', e + dir * r.range(4.8, 13), sd * l + r.range(-0.4, 0.4), r.range(0.8, 1.7), r.range(0.8, 1.5), r() * 6, 0.007); if (r() < 0.2) put('skid', e + dir * r.range(8, 13), sd * l, r.range(6, 9), 1.75, dir > 0 ? Math.PI : 0, 0.008); }
      if (rd.type === 'avenue') lanes.forEach((l, i) => put('arrow', e + dir * 11, sd * l, 0.95, 3.4, dir > 0 ? Math.PI / 2 : -Math.PI / 2, 0.012, i ? 0 : 1)); else if (!sg[dir > 0 ? 'n0' : 'n1'].signal && r() < 0.7) put('word', e + dir * 7.4, sd * 1.8, 2.3, 3, dir > 0 ? Math.PI / 2 : -Math.PI / 2, 0.012, 0); if (r() < 0.12) put('marks', e + dir * r.range(6, 20), any(), 1.6, 0.8, r() * 6, 0.013);
    }
    if (T.parking) for (const s of [-1, 1]) for (let a = a0 + 12; a < a1 - 12; a += 6.2) { if (r() < 0.45 * n) put('oil', a + r.range(-1, 1), s * (rd.half - 1.3) + r.range(-0.3, 0.3), r.range(0.6, 1.3), r.range(0.6, 1.2), r() * 6, 0.007); if (r() < 0.1) put('litter', a, s * (rd.half - 0.55), 2.2, 0.9, r() < 0.5 ? 0 : Math.PI, 0.01); }
  }
  // pavements: yellow warning strips where one steps onto a crossing, lids, litter, stains, chalk
  for (const b of city.blocks) {
    const S = { w: [b.x0, 1, 0], e: [b.x1, -1, 0], n: [b.z0, 0, 1], s: [b.z1, 0, -1] }, Y = 0.15, near = 6.1;
    for (const [x, z, dx, dz] of [[b.x0, b.z0, 1, 1], [b.x1, b.z0, -1, 1], [b.x0, b.z1, 1, -1], [b.x1, b.z1, -1, -1]]) { lay('tact', x + dx * 0.55, z + dz * near, 1.7, 0.62, Math.PI / 2, Y + 0.008); lay('tact', x + dx * near, z + dz * 0.55, 1.7, 0.62, 0, Y + 0.008); } void S;
    for (const [x0, z0, x1, z1] of [[b.x0, b.z0 + 2, b.x1, b.z0 + 2], [b.x1 - 2, b.z0, b.x1 - 2, b.z1], [b.x0, b.z1 - 2, b.x1, b.z1 - 2], [b.x0 + 2, b.z0, b.x0 + 2, b.z1]]) { const L = Math.hypot(x1 - x0, z1 - z0), ux = (x1 - x0) / L, uz = (z1 - z0) / L; for (let s = 9 + r() * 8; s < L - 9; s += r.range(9, 22)) { const o = r.range(-1.2, 1.6), x = x0 + ux * s + uz * o, z = z0 + uz * s + ux * o, k = r(); if (door(x, z, 2)) continue; const a = ux ? 0 : Math.PI / 2; if (k < 0.24) lay('utility', x, z, 0.62, 0.46, a, Y + 0.007); else if (k < 0.33) lay('cover', x, z, 0.5, 0.5, r() * 6, Y + 0.007); else if (k < 0.55) lay('oil', x, z, r.range(0.5, 1.2), r.range(0.5, 1), r() * 6, Y + 0.006, [1, 1, 1]); else if (k < 0.68) lay('litter', x, z, 1.6, 0.8, r() * 6, Y + 0.009); else if (k < 0.84) lay('crack', x, z, r.range(2, 3.6), 0.5, r() * 6, Y + 0.006); else if (k < 0.9) lay('marks', x, z, 1.2, 0.6, r() * 6, Y + 0.008); else if (k < 0.915) lay('hop', x, z, 1, 1.72, a, Y + 0.009); } }
  }
  // walls: paint on shutters and side walls, a few murals, stains
  for (const s of P.shutters) if (r() < 0.8) { const w = Math.min(s.b - s.a - 0.2, r.range(1.8, 2.8)), a = r.range(s.a + 0.1, Math.max(s.a + 0.11, s.b - w - 0.1)); wall(s.F, a, a + w, 0.7, 0.7 + w * 0.56, 'tag', undefined, s.d - 0.015); }
  let murals = 0; for (const g of P.graffiti) { const L = g.b - g.a; if (L > 12 && murals < 14 && r() < 0.16) { const a = r.range(g.a, g.b - 9.4); wall(g.F, a, a + 9, 0.6, 4.1, 'mural'); murals++; continue; } for (let i = 0; i < 3; i++) if (r() < 0.42 * g.k && L > 4) { const w = r.range(1.3, 2.7), a = r.range(g.a, g.b - w); const y = r.range(0.45, 1.1); wall(g.F, a, a + w, y, y + w * 0.56, 'tag'); } if (r() < 0.6) { const a = r.range(g.a, g.b - 0.7); wall(g.F, a, a + 0.55, 2.7, 3.2, 'vent'); wall(g.F, a - 0.05, a + 0.6, 1.4, 2.72, 'streak'); } }
  for (const d of P.decals) wall(d.F, d.a, d.b, d.y0, d.y1, d.k);
  for (const [k, x, z, w, h, yaw, y, i] of P.marks || []) lay(k, x, z, w, h, yaw, y, white, i); // what other builders ask for: port, car parks
  // what falls from palms and trees and is never quite swept up
  if (rich) for (const p of P.palms) if (p.y < 0.4 && r() < 0.55) lay('litter', p.x + r.range(-0.9, 0.9), p.z + r.range(-0.9, 0.9), r.range(1.4, 2.4), r.range(0.8, 1.3), r() * 6, p.y + 0.012, [0.92, 0.84, 0.66]);
  // light from the shop windows on the pavement
  const TINT = [[1, 0.7, 0.4], [1, 0.82, 0.62], [1, 0.85, 0.68], [0.8, 0.92, 1], [0.8, 0.6, 1], [0.95, 0.95, 0.85], [1, 0.6, 0.32], [0.82, 0.95, 1]];
  for (const s of P.spill) { const c = TINT[Math.max(0, s.type)].map((v) => v * 0.075), h = s.hour ? Math.round((s.hour - 18) * 2) : 31, u = -1 - h * 2, A = s.F.P(s.a - 0.9, 0), B = s.F.P(s.b + 0.9, 0), D = 5.2, C = s.F.P(s.b + 0.9, -D), E = s.F.P(s.a - 0.9, -D); at(A[0], A[1]).quad([E[0], 0.166, E[1]], [C[0], 0.166, C[1]], [B[0], 0.166, B[1]], [A[0], 0.166, A[1]], [u, 1, u - 1, 1, u - 1, 0, u, 0], c); }
}

// for tests/shader-check.mjs
export const shaderCases = (T, tx, world) => { const std = () => new T.MeshStandardMaterial({ map: tx(), normalMap: tx(), roughnessMap: tx(), aoMap: tx() }), q = (n, f) => () => { world.engine.qualityName = n; return f(); }; return { 'road-high': q('high', () => { const m = groundMaterial(std(), 0, world, tx(), tx()); world.setupMaterial(m); return m; }), 'road-low': q('low', () => { const m = groundMaterial(std(), 0, world, tx(), tx()); world.setupMaterial(m); return m; }), 'walk-high': q('high', () => { const m = groundMaterial(std(), 1, world, tx()); world.setupMaterial(m); return m; }), decals: q('high', () => makeDecalMaterial(tx(), tx(), world)) }; };
