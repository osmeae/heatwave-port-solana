import * as THREE from 'three';
import { hwPlain } from '../core/vendor-hooks.js';
import { BEACH, SHORE_GLSL, bed, dune, duneGap, coast } from './shore.js';

// The beach: one mesh whose points are the same as those of the physics ground, and one material that knows where on the beach it is.
// Loose sand full of footprints, lanes with tyre tracks, stretches raked in the morning, a line of dried seaweed, damp sand, and the swash:
// a sheet of water with a foam edge that runs up, flows back and leaves the sand shining for a moment (same waves as in the sea shader).
export const GRID = { nx: 160, nz: 480 }; // cells of the physics ground across and along the beach

const PARS = `
uniform sampler2D uSand; uniform sampler2D uPrints; uniform sampler2D uGrime; uniform sampler2D uSea; uniform float uTime; varying vec3 vGP; varying vec3 vGN; varying vec2 vZone; float sq(float x){ return x * x; } float gRough = 0.95; vec2 gSl = vec2(0.0);
${SHORE_GLSL}`;
const SAND = `
{ vec2 p = vGP.xz; float px = max(length(fwidth(p)) * 0.7, 1e-3), u = shU(p), up = 582.4 - u; vec4 g1 = texture2D(uGrime, p * 0.0117), g2 = texture2D(uGrime, p.yx * 0.057 + 0.4); float n = g1.r, n2 = g2.r;
  vec3 big = texture2D(uSand, mat2(0.31, 0.95, -0.95, 0.31) * p / 37.0 + 0.2).rgb, trk = texture2D(uSand, p / 15.0).rgb;
  float lane = max(exp(-sq((u - 473.0 + 5.0 * (n - 0.5)) / 6.5)), 0.9 * exp(-sq((u - 554.0 + 6.0 * (n - 0.5)) / 6.0))) * smoothstep(0.35, 0.5, n2 * 0.6 + n * 0.4 + 0.08);
  float rake = smoothstep(0.52, 0.6, g1.r * 0.55 + g2.g * 0.45 + 0.02) * smoothstep(455.0, 468.0, u) * smoothstep(548.0, 535.0, u) * (1.0 - lane);
  float firm = smoothstep(560.0, 574.0, u), foot = (1.0 - 0.72 * lane) * (1.0 - 0.75 * rake) * (1.0 - 0.8 * firm);
#ifdef SAND_LOW
  vec3 pr = vec3(0.5), pm = texture2D(uPrints, p / 5.3).rgb;
#else
  vec3 pr = texture2D(uPrints, mat2(0.94, 0.34, -0.34, 0.94) * p / 1.9).rgb, pm = texture2D(uPrints, mat2(0.57, -0.82, 0.82, 0.57) * p / 5.3 + 0.31).rgb;
#endif
  gSl = (pr.xy * 2.0 - 1.0) * 1.15 * foot + (pm.xy * 2.0 - 1.0) * 1.35 * foot + (trk.xy * 2.0 - 1.0) * (0.7 + 1.3 * lane) + (big.xy * 2.0 - 1.0) * 0.9; rake *= 0.25 + 0.75 * smoothstep(0.42, 0.62, n2 * 0.6 + n * 0.4); float ph = p.x * 72.0 + sin(p.y * 0.21) * 2.2 + sin(p.y * 0.047 + 1.0) * 9.0 + sin(p.y * 1.9 + p.x * 0.8) * 0.8 + (n - 0.5) * 6.0; gSl.x += rake * 0.13 * cos(ph) * (1.0 - smoothstep(0.007, 0.022, px)); gSl *= 1.0 - 0.5 * smoothstep(0.4, 2.5, px);
  vec3 dry = vec3(0.455, 0.39, 0.298) * (0.8 + 0.4 * n) * (0.9 + 0.2 * n2); dry *= 1.0 + (pr.b - 0.5) * 0.85 * foot + (pm.b - 0.5) * 0.95 * foot + (trk.b - 0.5) * (0.4 + 0.45 * lane) + (big.b - 0.5) * 0.4; dry *= 1.0 - 0.1 * lane - 0.06 * rake * (0.5 + 0.5 * sin(ph)) * (1.0 - smoothstep(0.007, 0.022, px)); dry = mix(dry, dry * vec3(1.05, 1.0, 0.92), g2.b);
  float bit = smoothstep(0.7, 0.86, texture2D(uGrime, p * 1.37).r) * (1.0 - smoothstep(0.02, 0.09, px)); dry = mix(dry, vec3(0.2, 0.15, 0.09), bit * 0.4 * smoothstep(0.4, 0.7, n2)); // straw, bits of wood
  float litter = smoothstep(0.42, 0.75, n2 * 0.62 + vZone.x * 0.42) * smoothstep(0.12, 0.6, vZone.x); dry = mix(dry, vec3(0.2, 0.18, 0.1), litter * 0.55); dry *= 1.0 - 0.1 * vZone.y;
  // the line where the last high tide left its seaweed, an older one above it, shells around them
  float wv = 1.5 * sin(p.y * 0.083) + (n - 0.5) * 6.0, w1 = u - 571.6 - wv, w2 = u - 563.5 - wv * 0.8; float clump = texture2D(uSea, vec2(p.x * 1.3, p.y * 0.42)).b * 0.5 + texture2D(uSea, p.yx * 2.9).b * 0.5 + (pr.b - 0.5) * 0.35, cov = 0.56 * exp(-w1 * w1 / 0.16) + 0.3 * exp(-w2 * w2 / 0.3) + 0.09 * exp(-w1 * w1 / 5.0);
  cov *= smoothstep(0.25, 0.55, n2 * 0.7 + 0.25); float weed = mix(smoothstep(0.95 - cov, 1.12 - cov, clump), cov * 0.7, smoothstep(0.05, 0.3, px)); vec3 col = mix(dry, mix(vec3(0.05, 0.034, 0.016), vec3(0.16, 0.1, 0.042), clump), weed);
  float shell = step(0.965, fract(sin(dot(floor(p * 23.0), vec2(12.99, 78.23))) * 43758.5)) * exp(-(w1 - 1.5) * (w1 - 1.5) / 14.0) * (1.0 - smoothstep(0.012, 0.03, px)); col = mix(col, vec3(0.78, 0.7, 0.62), shell * 0.8); gRough = 0.95 - 0.12 * weed;
  // damp sand and the water that runs over it
  float damp = smoothstep(9.5, 5.0, up + (n - 0.5) * 5.0 + (n2 - 0.5) * 2.0); vec3 wet = vec3(0.285, 0.24, 0.176) * (0.88 + 0.24 * n2) * (1.0 + (big.b - 0.5) * 0.25);
  if (up < 15.0) { vec3 s = shSwash(p.y, uTime); float R0 = shRun(s.z, p.y), R1 = shRun(s.z - 1.0, p.y), q0 = up / R0, q1 = up / R1, t0 = 99.0;
    if (q0 < 1.0) { float g = pow((3.14159 - asin(clamp(q0, 0.0, 1.0))) / 3.14159, 1.613); if (s.y > g) t0 = (s.y - g) * SHT; } if (q1 < 1.0) t0 = min(t0, (1.0 + s.y - pow((3.14159 - asin(clamp(q1, 0.0, 1.0))) / 3.14159, 1.613)) * SHT);
    float in1 = s.x - up + (n2 - 0.5) * 0.5, sheet = smoothstep(-0.04 - px, 0.1 + px, in1), shine = exp(-t0 * 0.42), rise = 1.0 - smoothstep(0.3, 0.75, s.y); damp = max(damp, max(sheet, exp(-t0 * 0.03)));
    float f1 = texture2D(uSea, p / vec2(4.1, 5.3) + vec2(uTime * 0.02, 0.0)).b, f2 = texture2D(uSea, p.yx / 1.7).b, ff = f1 * 0.6 + f2 * 0.4, dens = sheet * (0.2 + 0.8 * rise) * (0.95 * exp(-in1 * 1.5) + 0.42 * exp(-in1 * 0.28)) + 0.5 * exp(-sq((up - R0) / 0.22)) * smoothstep(0.32, 0.4, s.y) * exp(-max(s.y - 0.35, 0.0) * 5.0);
    float foam = mix(smoothstep(1.0 - dens, 1.24 - dens, ff + 0.03), 0.62 * smoothstep(0.15, 1.2, dens), smoothstep(0.25, 1.0, px)); gSl *= 1.0 - 0.94 * max(sheet, shine); gSl += sheet * (texture2D(uSea, p / 1.9 + vec2(uTime * (s.y < 0.33 ? 0.4 : -0.16), 0.0)).xy - 0.5) * 0.12;
    col = mix(col, wet * (1.0 - 0.12 * sheet), damp); gRough = mix(mix(gRough, 0.66, damp), mix(0.1, 0.62, smoothstep(0.02, 0.35, px)), clamp(max(sheet, shine), 0.0, 1.0)); col = mix(col, vec3(0.8, 0.82, 0.81), foam); gRough = mix(gRough, 0.9, foam); }
  else { col = mix(col, wet, damp); gRough = mix(gRough, 0.7, damp); }
  gSl *= (1.0 - 0.55 * damp) * mix(0.3, 1.0, smoothstep(0.08, 0.62, dot(directionalLights[0].direction, viewMatrix[1].xyz))); diffuseColor.rgb = col; }`;

export async function makeSand(assets, world) {
  const tex = (n) => assets.texture(n, { srgb: false }), [sand, prints, sea, grime] = await Promise.all([tex('misc/sand.jpg'), tex('misc/prints.jpg'), tex('misc/sea.jpg'), tex('tex/grime.webp')]), low = () => world.engine.qualityName === 'low' || hwPlain();
  const m = new THREE.MeshStandardMaterial({ roughness: 0.95, metalness: 0 }); m.name = 'beach';
  m.userData.hooks = [(sh) => {
    Object.assign(sh.uniforms, { uSand: { value: sand }, uPrints: { value: prints }, uSea: { value: sea }, uGrime: { value: grime }, uTime: world.uniforms.uTime });
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 aZone; varying vec3 vGP; varying vec3 vGN; varying vec2 vZone;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvGP = position; vGN = normal; vZone = aZone;');
    sh.fragmentShader = (low() ? '#define SAND_LOW\n' : '') + sh.fragmentShader.replace('#include <common>', '#include <common>' + PARS).replace('#include <map_fragment>', SAND).replace('#include <roughnessmap_fragment>', 'float roughnessFactor = gRough;')
      .replace('#include <normal_fragment_maps>', 'normal = normalize((viewMatrix * vec4(normalize(vGN) + vec3(gSl.x, 0.0, -gSl.y), 0.0)).xyz);');
  }];
  m.customProgramCacheKey = () => 'beach' + (low() ? '-low' : ''); world.setupMaterial(m); return m;
}

// The mesh. Near the promenade (dunes) it has every point of the physics ground, further out only some of them.
export function* buildBeach(group, mat) {
  const { x0, x1, z0, z1 } = BEACH, dx = (x1 - x0) / GRID.nx, dz = (z1 - z0) / GRID.nz, X = (i) => x0 + i * dx, Z = (j) => z0 + j * dz, C = [];
  for (let i = 1; i < 14; i++) C.push(i); const wide = [12, 14, 17, 20, 24, 28, 33, 38, 43, 48, 53, 57, 60, 62, 64, 66, 68, 70, 72, 74, 76, 78, 80, 83, 86, 89, 92, 95, 98, 101, 104, 107, 110, 114, 118, 122, 128, 134, 142, 150, 160];
  const part = (cols, step, j0, j1, sink) => {
    const p = [], nn = [], zn = [], idx = [], w = cols.length; let q = 0;
    for (let j = j0; j <= j1; j += step) for (const c of cols) {
      const x = X(c), z = Z(j), y = bed(x, z) - sink(c), e = 1.1, gx = (bed(x + e, z) - bed(x - e, z)) / (2 * e), gz = (bed(x, z + e) - bed(x, z - e)) / (2 * e), l = Math.sqrt(gx * gx + gz * gz + 1); p.push(x, y, z); nn.push(-gx / l, 1 / l, -gz / l); zn.push(x < 460 ? dune(x, z) : 0, x < 470 ? 1 - duneGap(z) : 0);
    }
    const rows = p.length / 3 / w; for (let j = 0; j + 1 < rows; j++) for (let i = 0; i + 1 < w; i++) { const a = j * w + i, b = a + 1, c = a + w, d = c + 1; if (p[a * 3 + 1] < -13 && p[d * 3 + 1] < -13) continue; idx.push(a, c, b, b, c, d); q += 2; }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nn, 3)); g.setAttribute('aZone', new THREE.Float32BufferAttribute(zn, 2)); g.setIndex(idx); g.computeBoundingSphere(); g.computeBoundingBox();
    const m = new THREE.Mesh(g, mat); m.castShadow = false; m.receiveShadow = true; m.matrixAutoUpdate = false; m.updateMatrix(); m.userData.key = 'beach'; m.hwOrd = 5; group.add(m); return q;
  };
  const N = 120; for (let j = 0; j < GRID.nz; j += N) { part(C, 1, j, j + N, () => 0); yield; part(wide, 2, j, j + N, (c) => (c === 12 ? 0.05 : 0)); yield; }
}
void coast;

// The strips of sand and rock around the town (north, south) and the airfield island. Each: along x or z, from, to, edge, outward direction, reach
export const EDGES = [['x', -812, 429, -840, -1, 88], ['x', -812, 429, 840, 1, 146], ['x', -1612, -958, -600, -1, 40], ['z', -602, -271, -960, 1, 40], ['x', -961, -800, -272, -1, 40], ['x', -873, -800, 120, 1, 40], ['z', -632, 622, -1610, -1, 40], ['x', -1612, -870, 590, 1, 40], ['z', 119.5, 622, -872, 1, 34]];
export function* buildEdges(group, mat) {
  const across = [0, 1.2, 2.6, 4.4, 6.6, 9.2, 12.4, 16.4, 22, 30, 40, 54, 72, 92, 116, 146];
  for (const [ax, a0, a1, e, dir, reach] of EDGES) {
    const S = across.filter((s) => s <= reach), n = Math.ceil((a1 - a0) / 5), p = [], nn = [], zn = [], idx = [], w = S.length; const at = (u, s) => (ax === 'x' ? [u, e + dir * s] : [e + dir * s, u]);
    for (let i = 0; i <= n; i++) for (const s of S) { const [x, z] = at(a0 + ((a1 - a0) * i) / n, s), y = Math.min(s === 0 ? 0.04 : 9, bed(x, z)), k = 0.8, gx = (bed(x + k, z) - bed(x - k, z)) / (2 * k), gz = (bed(x, z + k) - bed(x, z - k)) / (2 * k), l = Math.sqrt(gx * gx + gz * gz + 1), ok = s > 1 && l < 1.6; p.push(x, y, z); nn.push(ok ? -gx / l : 0, ok ? 1 / l : 1, ok ? -gz / l : 0); zn.push(0.42 * Math.max(0, 1 - s / 14) * (x > 330 ? Math.max(0, (428 - x) / 98) : 1), 0); }
    const flip = (ax === 'x') === (dir > 0); for (let i = 0; i < n; i++) for (let j = 0; j + 1 < w; j++) { const a = i * w + j, b = a + 1, c = a + w, d = c + 1; if (Math.max(p[a * 3 + 1], p[d * 3 + 1], p[b * 3 + 1], p[c * 3 + 1]) < -6) continue; if (flip) idx.push(a, b, c, c, b, d); else idx.push(a, c, b, b, c, d); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nn, 3)); g.setAttribute('aZone', new THREE.Float32BufferAttribute(zn, 2)); g.setIndex(idx); g.computeBoundingSphere(); g.computeBoundingBox();
    const m = new THREE.Mesh(g, mat); m.castShadow = false; m.receiveShadow = true; m.matrixAutoUpdate = false; m.updateMatrix(); m.userData.key = 'beach'; m.hwOrd = 5; group.add(m); yield;
  }
}
