import * as THREE from 'three';
import { MAP } from './citygen.js';
import { hwPlain } from '../core/vendor-hooks.js';
import { SHORE_GLSL, WAVES_GLSL, bed } from './shore.js';
import { FAR, ISLETS } from './farmap.js';

// The sea, the bay and (beyond the reach of the city) the land around them: one mesh, one material, one draw call.
// * Waves of every size without a visible pattern: the same small picture (misc/sea.jpg) is laid over itself at sizes a factor of 3.3 apart, each
//   turned and drifting its own way, and only the three or four sizes that fit the size of a pixel are used. What is too small to be seen does not
//   disappear: it makes the mirror rougher, so the far sea stays calm in the picture and the path of the sun gets wide.
// * Colour from what light does in water: sand and sea grass seen through so many metres of it, plus what the water itself throws back.
// * Long waves, breakers and the depth come from world/shore.js, which boats and swimmers use too.
const LAYERS = 'const float SZ0 = 2.3; const float SR[8] = float[8](0.066, 0.092, 0.092, 0.062, 0.034, 0.017, 0.008, 0.004);';

const PARS = `
uniform sampler2D uSea; uniform sampler2D uGrime; uniform sampler2D uFar; uniform vec4 uFarBox; uniform float uTime; uniform float uNight; uniform vec4 uBoat[4]; varying vec3 vWP2;
${LAYERS}
vec3 gV = vec3(0.0, 1.0, 0.0), gN = vec3(0.0, 1.0, 0.0), gNe = vec3(0.0, 1.0, 0.0); float gFoam = 0.0, gLand = 0.0, gLost = 0.0, gF = 0.02; vec3 gLamp = vec3(0.0);
float sh21(vec2 p){ vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
${SHORE_GLSL}${WAVES_GLSL}
// slope of the small waves; calm: 0 open sea .. 1 sheltered. Returns the slope and how rough the waves too small for this pixel are
vec3 ripples(vec2 p, float px, float calm, vec2 dx, vec2 dy){
  float l = max(log2(px * 512.0 / SZ0 / 1.5) / 1.7225, 0.0), i = floor(l), f = l - i, lost = 0.0; vec2 s = vec2(0.0);
  for (int k = 0; k < SEA_N; k++) { float q = i + float(k); if (q > 7.0) break; float size = SZ0 * pow(3.3, q), a = 0.35 * sin(q * 2.3 + 0.6), w = k == 0 ? 1.0 - f : k == SEA_N - 1 ? f : 1.0, spd = 0.42 * pow(1.82, q);
    if (l <= 0.0 && k == SEA_N - 1) w = 0.7; mat2 M = mat2(cos(a), sin(a), -sin(a), cos(a)) / size; vec2 uv = M * p + vec2(spd * uTime / size, q * 0.37), v = textureGrad(uSea, uv, M * dx, M * dy).xy * 2.0 - 1.0;
    float r = SR[int(q)] * mix(1.0, q < 1.5 ? 0.62 : 0.3, calm); s += (v * mat2(cos(a), sin(a), -sin(a), cos(a))) * (w * r * 2.4); if (k == 0) lost += f * r * r; }
  for (int k = 0; k < 8; k++) { if (float(k) >= i) break; float r = SR[k] * mix(1.0, k < 2 ? 0.62 : 0.3, calm); lost += r * r; }
  return vec3(s, lost); }
float lineAt(float x, float period, float w, float px){ float d = abs(fract(x / period + 0.5) - 0.5) * period, h = 0.5 * w; return clamp((h - d) / px + 0.5, 0.0, 1.0) * min(1.0, w / px); }
// the country around the town, far enough away to need no geometry: streets, roofs, gardens, woods, marsh
vec3 farLand(vec2 p, float s, float built, float marsh, vec2 px){
  vec4 a = texture2D(uGrime, p * 0.00061), b = texture2D(uGrime, p.yx * 0.0037 + 0.3), c = texture2D(uGrime, p * 0.013 + 0.1); float m = max(px.x, px.y);
  vec3 wood = mix(vec3(0.02, 0.042, 0.013), vec3(0.05, 0.082, 0.024), clamp(b.r * 0.7 + (c.r - 0.5) * 0.9, 0.0, 1.0)), field = mix(vec3(0.085, 0.1, 0.035), vec3(0.16, 0.145, 0.07), a.r);
  vec3 bog = mix(vec3(0.09, 0.095, 0.038), vec3(0.022, 0.034, 0.03), smoothstep(0.5, 0.64, a.r * 0.45 + b.r * 0.55)), nat = mix(mix(wood, field, smoothstep(0.5, 0.62, a.r) * step(1500.0, s) * 0.8), bog, marsh);
  float turn = floor(p.x / 3100.0) * 0.37 + floor(p.y / 2700.0) * 0.61; vec2 g = mat2(cos(turn), -sin(turn), sin(turn), cos(turn)) * p; vec2 cell = floor(g / vec2(19.0, 23.0)); float h = sh21(cell), h2 = sh21(cell + 71.0);
  vec2 q = abs(fract(g / vec2(19.0, 23.0)) - 0.5); float roof = step(0.5 - 0.34 * built, h) * smoothstep(0.02, -0.02, max(q.x, q.y) - 0.27 - 0.16 * built - 0.07 * h2), fine = 1.0 - smoothstep(5.0, 15.0, m);
  vec3 rc = mix(vec3(0.42, 0.4, 0.37), h2 < 0.3 ? vec3(0.33, 0.15, 0.09) : h2 < 0.55 ? vec3(0.2, 0.2, 0.2) : vec3(0.55, 0.53, 0.5), 0.8), yard = mix(wood * 1.5, vec3(0.1, 0.12, 0.05), 0.35 + 0.3 * c.g), town = mix(yard, rc, roof); town = mix(mix(yard, vec3(0.36, 0.32, 0.28), 0.13 + 0.42 * built * built), town, fine);
  float st = max(lineAt(g.x, 114.0, 9.0, px.x), lineAt(g.y, 92.0, 9.0, px.y)), av = max(lineAt(g.x + 40.0, 912.0, 30.0, px.x), lineAt(g.y + 20.0, 736.0, 26.0, px.y)); town = mix(town, vec3(0.13, 0.13, 0.125), max(st * 0.55, av * 0.9)); town = mix(town, vec3(0.03, 0.06, 0.07), smoothstep(0.71, 0.74, b.r) * step(150.0, s)); // ponds
  float k = smoothstep(0.06, 0.4, built + (a.r - 0.5) * 0.35); vec3 col = mix(nat, town, k);
  col = mix(mix(vec3(0.52, 0.46, 0.35), wood, clamp(built * 0.6 + smoothstep(0.42, 0.55, b.r), 0.0, 1.0)), col, smoothstep(6.0, 26.0 + 20.0 * b.r, s)); // sand and mangroves along the water
  if (uNight > 0.02) { vec2 r = max(vec2(2.6), px * 0.8), d = (fract(g / vec2(57.0, 46.0)) - 0.5) * vec2(57.0, 46.0) / r; float on = step(0.3, sh21(floor(g / vec2(57.0, 46.0)))); gLamp = mix(vec3(1.0, 0.6, 0.28), vec3(1.0, 0.86, 0.66), h) * (exp(-dot(d, d)) * on * 26.0 / (r.x * r.y) + 0.05) * k * (0.35 + built) * uNight; }
  return col; }
`;

const COLOUR = `#include <map_fragment>
{ vec2 p = vWP2.xz, dx = dFdx(p), dy = dFdy(p); vec3 toEye = cameraPosition - vWP2; float dist = length(toEye), px = max(length(dx), length(dy)), pm = sqrt(max(length(dx) * length(dy), 1e-8)); gV = toEye / dist;
  vec4 far = texture2D(uFar, (p - uFarBox.xy) * uFarBox.z); far.x *= 100.0; float rag = texture2D(uGrime, p * 0.0043).r - 0.5; far.x += rag * 26.0;
  ${ISLETS.map(([x, z, r]) => `{ float q = ${r}.0 - length(p - vec2(${x}.0, ${z}.0)) + rag * 22.0; if (q > -160.0) { far.g = min(far.g, 0.3 + max(0.0, -q) * 0.02); if (q > far.x) far = vec4(q, far.g, 0.0, 0.0); } }`).join(' ')} vec2 ax = max(vec2(length(vec2(dx.x, dy.x)), length(vec2(dx.y, dy.y))), 0.01);
  gLand = clamp(far.x / max(px, 1.0) + 0.5, 0.0, 1.0); float u = shU(p), floorY = shBed(p, u), depth = max(min(SEAY - floorY, far.g), 0.0), open1 = far.x > 0.0 ? 0.0 : far.a, calm = 1.0 - open1;
  float n1 = texture2D(uGrime, p * 0.00083 + 0.17).r, n2 = texture2D(uGrime, p.yx * 0.0047 + uTime * 0.0003).r, gust = smoothstep(0.25, 0.8, n1 * 0.55 + n2 * 0.45);
  // small waves, long waves, breakers
  float shoal = clamp(depth * 0.9 + 0.45, 0.0, 1.0); vec3 rp = ripples(p, pm, calm, dx, dy); float k = shoal * mix(0.6, 1.28, gust); vec2 slope = rp.xy * k; gLost = rp.z * k * k; float a1 = min(1.0, depth * 0.32) * shOpen(p); vec3 sw = shSwell(p, uTime); slope += sw.xy * a1 * (1.0 - smoothstep(1.5, 5.0, pm));
  float d = u - ${'582.4'}, dens = 0.0, roller = 0.0; vec2 fp = p * vec2(1.0, 0.82) + vec2(uTime * 0.05, 0.0);
  if (d > -14.0 && d < 100.0 && p.y > -930.0 && p.y < 975.0) {
    vec4 s = shSurf(max(d, 0.0), p.y, uTime, depth); slope.x += s.y * 1.25; roller = s.z; dens = s.w * 0.62 + s.z * 0.55; vec3 run = shSwash(p.y, uTime);
    dens += 0.5 * smoothstep(7.0, 0.5, d) * (0.45 + 0.55 * sin(run.y * 3.1416)); dens *= smoothstep(-13.0, -1.0, d) * (0.75 + 0.5 * n2); }
  dens += 0.55 * smoothstep(0.5, 0.05, depth) * step(d, -60.0) * (0.5 + 0.5 * sin(uTime * 0.9 + p.x * 0.11 + p.y * 0.13)); // small waves against the rocks
  { vec2 q = p - vec2(536.0, -640.0), e = vec2(9.0); if (abs(q.y) < 33.0 && q.x > -3.0 && q.x < 210.0) { if (q.x < 143.0) e = vec2(mod(q.x + 3.0, 6.0) - 3.0, abs(q.y) - 3.8); else if (q.x < 207.0) e = vec2(mod(q.x - 146.0 + 3.5, 7.0) - 3.5, mod(q.y + 29.0 + 4.8, 9.6) - 4.8); // piles of the pier
      float r = length(e); dens += (0.75 * smoothstep(1.5, 0.3, r) + 0.12 * smoothstep(3.0, 1.0, r)) * (0.7 + 0.3 * sin(uTime * 1.6 + q.x)); slope += normalize(e + 1e-3) * 0.12 * sin(r * 7.0 - uTime * 5.0) * smoothstep(2.4, 0.5, r); } }
  for (int i = 0; i < 4; i++) { vec4 B = uBoat[i]; if (B.z == 0.0 && B.w == 0.0) continue; vec2 q = p - B.xy; float L = length(B.zw); vec2 h = B.zw / L; vec2 e = vec2(dot(q, h) / L, dot(q, vec2(h.y, -h.x)) / (L * 0.36 + 0.25)); float r = length(e); dens += 0.42 * smoothstep(1.35, 1.0, r) * smoothstep(0.55, 0.9, r); }
  float f1 = texture2D(uSea, fp / 6.1).b, f2 = texture2D(uSea, fp.yx / 2.3 + vec2(0.0, uTime * 0.012)).b, ff = f1 * 0.62 + f2 * 0.38, cap = smoothstep(0.95, 0.99, texture2D(uSea, p / 47.0 + vec2(uTime * 0.021, uTime * 0.004)).b * (0.62 + 0.55 * gust)) * a1 * smoothstep(3.0, 6.0, depth) * open1;
  dens = clamp(dens, 0.0, 1.0); float lace = smoothstep(1.0 - dens, 1.26 - dens, ff + 0.04); gFoam = mix(lace, 0.7 * smoothstep(0.15, 1.2, dens), smoothstep(0.25, 1.1, pm)); gFoam = max(gFoam, roller * mix(smoothstep(0.12, 0.5, ff + 0.3 * roller), 0.8, smoothstep(0.25, 1.1, pm))); gFoam = max(gFoam, cap * 0.5 * (1.0 - smoothstep(0.35, 1.1, pm)) * smoothstep(0.45, 0.75, f1)); gFoam = clamp(gFoam, 0.0, 1.0);
  // light in water
  vec3 K = mix(vec3(0.27, 0.07, 0.052), vec3(0.42, 0.135, 0.17), calm), own = mix(vec3(0.0035, 0.021, 0.052), vec3(0.01, 0.034, 0.03), calm), ground = mix(vec3(0.285, 0.24, 0.176), vec3(0.5, 0.47, 0.41), smoothstep(0.0, 0.42, depth));
  float weed = smoothstep(0.47, 0.68, n1 * 0.45 + n2 * 0.4 + 0.15 * texture2D(uGrime, p * 0.021).r + 0.07 * calm) * smoothstep(1.6, 4.0, depth) * mix(smoothstep(13.0, 6.0, depth), 1.0, calm); ground = mix(ground, vec3(0.045, 0.06, 0.025), weed * 0.72);
#ifndef SEA_LOW
  if (pm < 0.12 && depth < 3.2) { float c1 = texture2D(uSea, p / 3.1 + uTime * vec2(0.021, 0.013) + slope * 0.1).b, c2 = texture2D(uSea, p.yx / 2.7 - uTime * vec2(0.017, 0.011)).b; ground *= 1.0 + (1.7 * smoothstep(0.55, 0.97, min(c1, c2) + 0.12) - 0.3) * smoothstep(0.05, 0.5, depth) * exp(-depth * 0.5) * (1.0 - smoothstep(0.05, 0.12, pm)) * (1.0 - uNight); }
#endif
  ground *= 1.0 + clamp(dot(slope, gV.xz) * 1.5, -0.3, 0.45) * smoothstep(0.1, 0.8, depth); // every wave is a lens: its near side shows the ground brighter
  float way = depth * (1.0 + 1.0 / (0.66 + 0.34 * gV.y)); vec3 T = exp(-K * way), wc = ground * T + own * (1.0 - T) * (1.0 + clamp(dot(slope, gV.xz) * 2.2, -0.35, 0.8)); wc = mix(wc, vec3(0.8, 0.83, 0.83), gFoam);
  if (gLand > 0.0) { slope *= 1.0 - gLand; gFoam *= 1.0 - gLand; wc = mix(wc, farLand(p, far.x, far.b, far.a, ax), gLand); }
  gN = normalize(vec3(-slope.x, 1.0, -slope.y)); float rms = sqrt(gLost), nv = max(dot(gN, gV), 0.0); vec2 hv = gV.xz / max(length(gV.xz), 1e-4); gNe = normalize(gN + vec3(hv.x, 0.0, hv.y) * (gLost / (nv + rms * 0.8 + 1e-3))); // of all the small waves one sees those that lean this way
  gF = (0.02 + 0.98 * pow(1.0 - clamp(dot(gNe, gV), 0.0, 1.0), 5.0)) * (1.0 - gFoam) * (1.0 - gLand);
  diffuseColor.rgb = wc; }`;

export async function makeWater(assets, world, { pool = false } = {}) {
  const sea = await assets.texture('misc/sea.jpg', { srgb: false }), grime = await assets.texture('tex/grime.webp', { srgb: false }), low = () => world.engine.qualityName === 'low' || hwPlain();
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.2, metalness: 0, envMapIntensity: 1, polygonOffset: !pool, polygonOffsetFactor: 1, polygonOffsetUnits: 1 }); m.name = pool ? 'pool' : 'sea';
  const far = (world.farTex ||= new THREE.DataTexture(new Uint16Array([0xc900, 0x4900, 0, 0x3c00]), 1, 1, THREE.RGBAFormat, THREE.HalfFloatType)); far.minFilter = far.magFilter = THREE.LinearFilter; far.needsUpdate = true; // open sea until the real map is worked out (world/faraway.js)
  world.boatSpots ||= Array.from({ length: 4 }, () => new THREE.Vector4());
  m.userData.hooks = [(sh) => {
    Object.assign(sh.uniforms, { uTime: world.uniforms.uTime, uNight: world.uniforms.uNight, uSea: { value: sea }, uGrime: { value: grime }, uFar: { value: far }, uFarBox: { value: new THREE.Vector4(FAR.x - FAR.half, FAR.z - FAR.half, 1 / (2 * FAR.half), 0) }, uBoat: { value: world.boatSpots } });
    if (pool) return poolShader(sh);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\nvarying vec3 vWP2; uniform float uTime;${SHORE_GLSL}${WAVES_GLSL}`).replace('#include <begin_vertex>', `#include <begin_vertex>
  { vec2 p = (modelMatrix * vec4(position, 1.0)).xz; float near = 1.0 - smoothstep(130.0, 240.0, length(position));
    if (near > 0.0) { float u = shU(p), depth = SEAY - shBed(p, u); if (depth > 0.02) { transformed.y += near * shSwell(p, uTime).z * min(1.0, depth * 0.32) * shOpen(p); if (u < 677.0 && u > 582.4 && p.y > -900.0 && p.y < 940.0) transformed.y += near * shSurf(u - 582.4, p.y, uTime, depth).x; } }
    vWP2 = (modelMatrix * vec4(transformed, 1.0)).xyz; }`);
    sh.fragmentShader = (low() ? '#define SEA_LOW\n#define SEA_N 3\n' : '#define SEA_N 4\n') + sh.fragmentShader.replace('#include <common>', '#include <common>' + PARS).replace('#include <map_fragment>', COLOUR)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(clamp(pow(2.0 * gLost + 0.0009, 0.25), 0.1, 0.6), 1.0, max(gFoam, gLand));')
      .replace('#include <normal_fragment_maps>', 'normal = normalize((viewMatrix * vec4(gN, 0.0)).xyz);')
      .replace('#include <envmap_physical_pars_fragment>', '#include <envmap_physical_pars_fragment>\n#define getIBLRadiance(v, n, r) vec3(0.0)') // the mirror image of the sky is added below, with waves that lean towards the eye
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.specularColor = material.specularColorBlended = vec3(0.02) * (1.0 - gLand); material.specularF90 = 1.0 - gLand;')
      .replace('#include <aomap_fragment>', `#include <aomap_fragment>
  reflectedLight.directDiffuse *= 1.0 - gF; reflectedLight.indirectDiffuse *= 1.0 - gF; totalEmissiveRadiance += gLamp * gLand;
  { vec2 q = vWP2.xz; float c = texture2D(uSea, q / 1.9 + vec2(uTime * 0.13, uTime * 0.04)).b * 0.45 + texture2D(uSea, q.yx / 6.3 - vec2(uTime * 0.05, uTime * 0.03)).b * 0.55; vec3 S = reflectedLight.directSpecular; S /= 1.0 + 0.2 * max(S.r, max(S.g, S.b)); reflectedLight.directSpecular = S * (0.2 + 2.6 * smoothstep(0.42, 0.78, c)); } // the path of the sun is made of single flashes; far away they melt into one band
#ifdef USE_ENVMAP
  { vec3 R = reflect(-gV, gNe); R.y = abs(R.y) + 0.015; reflectedLight.indirectSpecular += gF * envMapIntensity * textureLod(envMap, envMapRotation * normalize(R), roughnessToMip(clamp(sqrt(sqrt(2.0 * gLost + 0.0004)) * 0.8, 0.0, 0.5))).rgb; }
#endif`);
  }];
  m.customProgramCacheKey = () => (pool ? 'pool' : 'sea') + (low() ? '-low' : ''); world.setupMaterial(m); return m;
}

// Swimming pools: tiles under clear water, a net of light on the ground, small ripples
function poolShader(sh) {
  sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWP2;').replace('#include <fog_vertex>', '#include <fog_vertex>\nvWP2 = (modelMatrix * vec4(transformed, 1.0)).xyz;');
  sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D uSea; uniform float uTime; uniform float uNight; varying vec3 vWP2; vec2 gS = vec2(0.0);')
    .replace('#include <map_fragment>', `#include <map_fragment>
{ vec2 p = vWP2.xz; float px = max(length(fwidth(p)), 1e-3), near = 1.0 - smoothstep(0.05, 0.4, px); gS = (texture2D(uSea, p / 3.7 + uTime * vec2(0.02, 0.011)).xy + texture2D(uSea, p.yx / 2.3 - uTime * vec2(0.013, 0.017)).yx - 1.0) * 0.16 * near;
  vec3 V = normalize(cameraPosition - vWP2); vec2 q = p - V.xz / max(V.y, 0.35) * 0.75 * 1.3 + gS * 2.0, g = abs(fract(q / 0.3) - 0.5); float line = smoothstep(0.5 - px * 1.5 - 0.02, 0.5, max(g.x, g.y)) * near, c1 = texture2D(uSea, q / 2.6 + uTime * vec2(0.019, 0.012)).b, c2 = texture2D(uSea, q.yx / 2.1 - uTime * vec2(0.014, 0.017)).b;
  diffuseColor.rgb = mix(vec3(0.2, 0.56, 0.62), vec3(0.42, 0.7, 0.72), line * 0.6) * (0.85 + (1.5 * smoothstep(0.55, 0.97, min(c1, c2) + 0.12) - 0.25) * near * (1.0 - uNight)); }`)
    .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = 0.07;').replace('#include <normal_fragment_maps>', 'normal = normalize((viewMatrix * vec4(-gS.x, 1.0, -gS.y, 0.0)).xyz);')
    .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * vec3(0.5, 0.9, 1.0) * 0.16 * uNight;'); // pool lamps
}

// The mesh moves with the camera: rings that get wider with the distance, fine enough for the waves near by and out to the horizon.
function rings(first, near, far, n1, n2, sides) {
  const p = [0, 0, 0], idx = [], R = []; for (let i = 0; i <= n1; i++) R.push(first * Math.pow(near / first, i / n1)); for (let i = 1; i <= n2; i++) R.push(near * Math.pow(far / near, i / n2));
  R.forEach((r, j) => { for (let i = 0; i < sides; i++) { const a = ((i + (j & 1) * 0.5) / sides) * Math.PI * 2; p.push(Math.cos(a) * r, 0, Math.sin(a) * r); } });
  for (let i = 0; i < sides; i++) idx.push(0, 1 + ((i + 1) % sides), 1 + i);
  for (let j = 0; j + 1 < R.length; j++) for (let i = 0; i < sides; i++) { const a = 1 + j * sides + i, b = 1 + j * sides + ((i + 1) % sides), c = a + sides, d = b + sides; if (j & 1) idx.push(a, d, c, a, b, d); else idx.push(a, b, c, b, d, c); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(new Float32Array(p.length).map((_, i) => (i % 3 === 1 ? 1 : 0)), 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((p.length / 3) * 2), 2)); g.setIndex(idx); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5); g.boundingBox = new THREE.Box3(new THREE.Vector3(-1e5, -1, -1e5), new THREE.Vector3(1e5, 1, 1e5)); return g;
}
export const HORIZON = 24000;
export function buildSea(world, mat) {
  const low = world.engine.qualityName === 'low' || hwPlain(), fine = low ? rings(1.2, 200, HORIZON, 44, 12, 72) : rings(0.7, 230, HORIZON, 84, 16, 144), flat = rings(60, 2000, HORIZON, 5, 6, 40);
  const m = new THREE.Mesh(fine, mat); m.position.set(MAP.shoreX, MAP.seaY, 0); m.receiveShadow = true; m.renderOrder = -1; m.frustumCulled = false; m.name = 'sea';
  m.userData.place = (cam) => { m.position.x = cam.x; m.position.z = cam.z; const g = cam.y > 90 ? flat : fine; if (m.geometry !== g) m.geometry = g; };
  return m;
}

// height of the sand (props on the beach)
const beachY = (x, z) => bed(x, z);

export { beachY };
