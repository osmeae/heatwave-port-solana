import * as THREE from 'three';
import { hwPlain } from '../core/vendor-hooks.js';
import { LEAF_SIZE } from './leaf-atlas.js';
import { LEAF_FAR } from './leaf-far.js';
import { PLANTS, PALM_H } from './plants.js';

// How plants are drawn: one material and one picture for all of them (palms, trees, bushes, hedges, dune grass, pots), and a field that hands
// the graphics card only what the camera can see, near plants in full detail, far ones as pictures that turn towards the eye. The levels of
// detail dissolve into each other, so nothing pops. Wind, stretching of trunks and choice of level all happen in the vertex shader; the shadow
// pass runs the same code, so shadows sway with the leaves.
// The instance matrix carries three extra numbers in its unused last row: how much the trunk is stretched, a random tint, picture or variant.

const VERT_PARS = `
attribute vec4 aLeaf; attribute vec4 aAxis; uniform float uTime; uniform vec3 uEye; uniform float uLodK; uniform vec3 uWind; uniform vec4 uFarA[${LEAF_FAR.length}]; uniform vec4 uFarS[${LEAF_FAR.length}]; uniform vec4 uFarT[${LEAF_FAR.length}]; uniform vec3 uFarC[${LEAF_FAR.length}];
varying vec4 vLeaf; varying vec3 vFade; vec3 plP = vec3(0.0), plN = vec3(0.0, 1.0, 0.0); vec2 plUv = vec2(0.0);
void plant(vec3 pos, vec3 nor, vec2 tuv) {
  mat4 m = instanceMatrix; float q = m[0][3]; vec3 root = m[3].xyz, ax = m[0].xyz, ay = m[1].xyz, az = m[2].xyz; float size = length(ay), d = distance(root, uEye), e0 = aAxis.z * uLodK, e1 = aAxis.w * uLodK; vLeaf = aLeaf; plUv = tuv;
  float sway = aLeaf.y, flut = abs(aLeaf.z); if (aAxis.z < -0.5) { e0 = 0.0; pos.y *= 1.0 - smoothstep(0.5 * e1, e1, d); } // lawn: blades get shorter with the distance
  if (aLeaf.w > 1.5) { // far picture: a side view that faces the eye (or the sun, for shadows) and a view from above
    int k = int(m[2][3] + 0.5); vec4 A = uFarA[k]; vec3 C = uFarC[k]; e0 = C.z * uLodK; float up = (q - 1.0) * C.x; vec3 r = normalize(vec3(viewMatrix[0][0], 0.0, viewMatrix[2][0]) + vec3(1e-5, 0.0, 0.0)), dir = normalize(vec3(ax.x, 0.0, ax.z)); sway = 0.7; flut = 0.0;
    if (pos.y < 2.5) { float y = pos.y < 0.5 ? 0.0 : pos.y < 1.5 ? A.z : A.y, v = y / A.y, lean = (dot(dir, r) - 1.0 + (q - 1.0) * dot(dir, r)) * C.y * min(1.0, y / max(A.z, 0.1)); plP = root + r * (pos.x * A.x + lean) * size + vec3(0.0, (y + (pos.y > 0.5 ? up : 0.0)) * size, 0.0); plUv = uFarS[k].xy + uFarS[k].zw * vec2(pos.x * 0.5 + 0.5, v); plN = normalize(vec3(viewMatrix[0][2], viewMatrix[1][2], viewMatrix[2][2]) * 0.45 + r * pos.x * 0.7 + vec3(0.0, 0.35 + 0.35 * step(1.5, pos.y), 0.0)); sway *= step(0.5, pos.y); }
    else { float see = smoothstep(0.24, 0.42, abs(normalize(uEye - root).y)); plP = root + (ax * pos.x + az * pos.z) * A.x * see + dir * C.y * (q - 1.0) * size + vec3(0.0, (A.w + up) * size, 0.0); plUv = uFarT[k].xy + uFarT[k].zw * vec2(pos.x * 0.5 + 0.5, 0.5 - pos.z * 0.5); plN = normalize(vec3(0.0, 1.0, 0.0) + (ax * pos.x + az * pos.z) * 0.5 / size); }
    vLeaf = vec4(1.0, 0.0, 0.0, 1.0); e1 = 1e6;
  } else { vec3 p = pos; p.xy += aAxis.xy * (q - 1.0); plP = root + ax * p.x + ay * p.y + az * p.z; plN = normalize(ax * nor.x + ay * nor.y + az * nor.z); if (m[2][3] < -0.5) plUv.x += floor(0.5 - m[2][3]) * ${(384 / LEAF_SIZE).toFixed(6)}; }
  // wind: gusts travel over the town, trunks lean a little, leaves tremble
  float gust = 0.5 + 0.35 * sin(dot(root.xz, uWind.xy) * 0.05 - uTime * 0.8) + 0.15 * sin(root.x * 0.13 - uTime * 1.7 + root.z * 0.09), a = dot(plP, vec3(0.9, 1.3, 1.1)); float amp = uWind.z * size;
  plP.xz += uWind.xy * amp * sway * sway * (0.04 + 0.2 * gust); plP += (vec3(uWind.y, 0.6, -uWind.x) * sin(uTime * 2.6 + a) + vec3(uWind.x, -0.5, uWind.y) * sin(uTime * 1.7 + a * 0.6)) * amp * flut * (0.03 + 0.085 * gust);
  vLeaf.y = m[1][3]; vFade = vec3(e0 > 0.0 ? clamp((d / e0 - 0.92) / 0.16, 0.0, 1.0) : 1.0, 1.0 - clamp((d / e1 - 0.92) / 0.16, 0.0, 1.0), d); }
`;
const COVER = `vec2 d1 = dFdx(vMapUv) * ${LEAF_SIZE}.0, d2 = dFdy(vMapUv) * ${LEAF_SIZE}.0; float mip = max(0.0, 0.5 * log2(max(dot(d1, d1), dot(d2, d2)) + 1e-6)); { vec2 X = vec2(vMapUv.x, 1.0 - vMapUv.y) * ${LEAF_SIZE}.0; float far = smoothstep(0.9, 1.9, mip);
  if (X.x < 1536.0 && X.y < 640.0) { bool big = X.y < 384.0; float h = abs(X.y - (big ? 192.0 : 512.0)) / (big ? 192.0 : 128.0), s = X.x - h * (big ? 192.0 : 128.0) * mix(0.32, 2.1, pow(X.x / 1536.0, 0.8)), P = 13.3 * exp2(max(0.0, ceil(mip - 1.4))); tx.a += (step(fract(s / P), mix(0.98, 0.62, h)) - 0.62) * 0.8 * far * step(0.05, tx.a); } // feather leaves: draw the leaflets by hand, fewer and thicker ones the further away
  else { vec2 c = floor(X / exp2(floor(mip))); vec3 q = fract(vec3(c.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); tx.a += (fract((q.x + q.y) * q.z) - 0.42) * 0.42 * far * step(0.02, tx.a) * step(tx.a, 0.985); } }`; // in the small copies of the picture leaflets and gaps melt into one grey: let that share of the pixels through that the leaves cover

const FRAG = `
{ vec4 tx = texture2D(map, vMapUv, -0.6); ${COVER}
  gLeafK = step(0.5, vLeaf.w); float n = vLeaf.w > 1.9 || vFade.z > 120.0 ? fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) : gLeafK > 0.5 ? (vLeaf.w - 1.0) * 2.5 : 0.5; if (n >= vFade.y + 0.001 || n < 1.0 - vFade.x) discard; // levels of detail are exchanged leaf by leaf, far away pixel by pixel
  float t = vLeaf.y, lum = dot(tx.rgb, vec3(0.3, 0.6, 0.1)), green = smoothstep(0.0, 0.06, tx.g - max(tx.r * 0.92, tx.b)) * gLeafK; tx.rgb *= mix(vec3(1.0), mix(vec3(0.84, 0.93, 0.88), vec3(1.2, 1.08, 0.78), t), green); tx.rgb = mix(tx.rgb, vec3(lum) * vec3(1.04, 1.0, 0.86), 0.16 * green); // no two plants have the same green, and none is as green as paint
  tx.rgb *= mix(1.0, 0.9 + 0.2 * fract(t * 7.0), 1.0); diffuseColor = vec4(tx.rgb * vLeaf.x, tx.a); gThru = tx.rgb * mix(vec3(1.0), vec3(1.35, 1.5, 0.5), green) * gLeafK * mix(0.5, 1.0, vLeaf.x) * (vLeaf.z < 0.0 ? 0.2 : 1.0); gShine = gLeafK * vLeaf.x * smoothstep(0.02, 0.2, lum); }`;
const FRAG_PARS = `
varying vec4 vLeaf; varying vec3 vFade; float gLeafK = 0.0, gShine = 0.0; vec3 gThru = vec3(0.0);`;
// a leaf in the light: soft on the side towards the sun, glowing on the other side, brightest when one looks through it at the sun
const LIGHT = `
void RE_Direct_Leaf( const in IncidentLight L, const in vec3 P, const in vec3 N, const in vec3 V, const in vec3 cN, const in PhysicalMaterial m, inout ReflectedLight r ) {
  float nl = dot( N, L.direction ), w = 0.3 * gLeafK, f = clamp( ( nl + w ) / ( ( 1.0 + w ) * ( 1.0 + w ) ), 0.0, 1.0 ), b = clamp( ( 0.4 - nl ) / 1.4, 0.0, 1.0 ), look = pow( clamp( - dot( V, L.direction ), 0.0, 1.0 ), 6.0 );
  r.directDiffuse += L.color * RECIPROCAL_PI * ( m.diffuseColor * f + gThru * ( b * 0.5 + look * 0.9 ) ); float h = clamp( dot( N, normalize( L.direction + V ) ), 0.0, 1.0 ); r.directSpecular += L.color * gShine * f * ( 0.012 * pow( h, 12.0 ) + 0.03 * pow( h, 60.0 ) ); }
#undef RE_Direct
#define RE_Direct RE_Direct_Leaf
#define HW_WRAP
`;

export async function makeFoliage(assets, world) {
  const map = await assets.texture('tex/leaves.webp', { repeat: false }); map.anisotropy = Math.min(4, map.anisotropy || 1);
  const rect = ([x, y, w, h]) => new THREE.Vector4((x + 0.5) / LEAF_SIZE, 1 - (y + h - 0.5) / LEAF_SIZE, (w - 1) / LEAF_SIZE, (h - 1) / LEAF_SIZE), info = LEAF_FAR.map((r) => ({ r, P: PLANTS[r[0]] })), H0 = (P) => (P.palm ? PALM_H[P.palm[0]] : 0);
  const U = { uTime: world.uniforms.uTime, uEye: { value: new THREE.Vector3() }, uLodK: { value: 1 }, uWind: { value: new THREE.Vector3(-0.83, 0.56, 1) }, uFarS: { value: info.map(({ r }) => rect(r[1])) }, uFarT: { value: info.map(({ r }) => rect(r[2])) },
    uFarA: { value: info.map(({ r }) => new THREE.Vector4(r[3], r[4], r[5], r[6])) }, // half width, height, lower edge of the crown, height of the view from above
    uFarC: { value: info.map(({ r, P }) => new THREE.Vector3(H0(P), P.palm ? P.lean : 0, P.dist[P.dist.length - 1])) } }; // height of the trunk as modelled, how far its top leans, where this picture takes over
  const vert = (sh, depth) => {
    Object.assign(sh.uniforms, U); let s = sh.vertexShader.replace('#include <common>', '#include <common>' + VERT_PARS).replace('#include <uv_vertex>', '#include <uv_vertex>\nplant(position, normal, uv); vMapUv = plUv;').replace('#include <begin_vertex>', 'vec3 transformed = plP;')
      .replace('#include <project_vertex>', 'vec4 mvPosition = viewMatrix * vec4(transformed, 1.0); gl_Position = projectionMatrix * mvPosition;');
    if (!depth) s = s.replace('#include <beginnormal_vertex>', '').replace('#include <defaultnormal_vertex>', 'vec3 transformedNormal = (viewMatrix * vec4(plN, 0.0)).xyz;').replace('#include <worldpos_vertex>', 'vec4 worldPosition = vec4(transformed, 1.0);'); sh.vertexShader = s;
  };
  const m = new THREE.MeshStandardMaterial({ map, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.8, metalness: 0 }); m.name = 'leaves'; m.shadowSide = THREE.DoubleSide;
  m.userData.hooks = [(sh) => {
    vert(sh, false);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>' + FRAG_PARS).replace('#include <map_fragment>', FRAG).replace('#include <normal_fragment_begin>', 'float faceDirection = 1.0; vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;')
      .replace('#include <lights_physical_pars_fragment>', '#include <lights_physical_pars_fragment>\n' + LIGHT).replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.specularColor = material.specularColorBlended = vec3(0.02) * vLeaf.x;');
  }];
  m.customProgramCacheKey = () => 'leaves'; world.setupMaterial(m);
  const D = new THREE.MeshDepthMaterial({ map, alphaTest: 0.5 }); D.onBeforeCompile = (sh) => { vert(sh, true); sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', `vec4 tx = texture2D(map, vMapUv); ${COVER} diffuseColor.a *= tx.a;`).replace('#include <common>', '#include <common>\nvarying vec4 vLeaf; varying vec3 vFade;'); }; D.customProgramCacheKey = () => 'leaves-shadow';
  m.userData.depth = D; m.userData.U = U; return m;
}

// ---------- the field ----------
const CELL = 48;
export function plantGeometry(shape, d0, d1) {
  const g = new THREE.BufferGeometry(), n = shape.p.length / 3, ax = new Float32Array(n * 4), lf = new Uint8Array(n * 4); for (let i = 0; i < n; i++) { ax[i * 4] = shape.axis[i * 3]; ax[i * 4 + 1] = shape.axis[i * 3 + 1]; ax[i * 4 + 2] = d0; ax[i * 4 + 3] = d1; for (let k = 0; k < 4; k++) lf[i * 4 + k] = Math.round(shape.leaf[i * 4 + k] * (k < 3 ? 255 : 1)); }
  g.setAttribute('position', new THREE.Float32BufferAttribute(shape.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(shape.n, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(shape.uv, 2)); g.setAttribute('aAxis', new THREE.BufferAttribute(ax, 4));
  const L = new Float32Array(n * 4); for (let i = 0; i < n * 4; i++) L[i] = i % 4 < 3 ? (shape.leaf[i] < 0 ? shape.leaf[i] : lf[i] / 255) : lf[i]; g.setAttribute('aLeaf', new THREE.BufferAttribute(L, 4)); g.setIndex(new THREE.BufferAttribute(new Uint16Array(shape.i), 1)); return g;
}
function farGeometry() { // rows: ground, lower edge of the crown, top; then the view from above
  const P = [], I = [0, 1, 3, 0, 3, 2, 2, 3, 5, 2, 5, 4, 6, 8, 7, 6, 9, 8]; for (const y of [0, 1, 2]) P.push(-1, y, 0, 1, y, 0); P.push(-1, 3, -1, 1, 3, -1, 1, 3, 1, -1, 3, 1); const g = new THREE.BufferGeometry(), n = 10, L = new Float32Array(n * 4); for (let i = 0; i < n; i++) L[i * 4 + 3] = 2;
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(new Float32Array(n * 3), 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(n * 2), 2)); g.setAttribute('aLeaf', new THREE.BufferAttribute(L, 4)); g.setAttribute('aAxis', new THREE.BufferAttribute(new Float32Array(n * 4), 4)); g.setIndex(I); return g;
}

export { farGeometry };
export class PlantField {
  constructor(mat) { this.mat = mat; this.root = new THREE.Group(); this.root.name = 'plants'; this.root.matrixAutoUpdate = false; this.kinds = new Map(); this.n = 0; }
  // kind: a name from PLANTS; o: { yaw, size, stretch (trunk), tint 0..1, variant }. Returns nothing: plants do not move
  add(kind, x, y, z, { yaw = 0, size = 1, stretch = 1, tint = 0.5, variant = 0 } = {}) {
    let K = this.kinds.get(kind); if (!K) this.kinds.set(kind, (K = { name: kind, P: PLANTS[kind], raw: [] })); const c = Math.cos(yaw) * size, s = Math.sin(yaw) * size; K.raw.push(c, 0, -s, stretch, 0, size, 0, tint, s, 0, c, K.P.pic >= 0 ? K.P.pic : -variant, x, y, z, 1); this.n++;
  }
  // shapes and cells; a generator, so that the loading screen stays alive
  *build() {
    let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9; for (const K of this.kinds.values()) for (let i = 0; i < K.raw.length; i += 16) { const x = K.raw[i + 12], z = K.raw[i + 14]; x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
    this.x0 = Math.floor(x0 / CELL) * CELL; this.z0 = Math.floor(z0 / CELL) * CELL; this.nx = Math.floor((x1 - this.x0) / CELL) + 1; this.nz = Math.floor((z1 - this.z0) / CELL) + 1; const nc = (this.nc = this.nx * this.nz); this.top = new Float32Array(nc); this.low = new Float32Array(nc).fill(1e9); this.pad = new Float32Array(nc); this.used = new Uint8Array(nc); this.big = new Uint8Array(nc);
    let far = 0;
    for (const K of this.kinds.values()) {
      const n = (K.n = K.raw.length / 16), R = K.raw, cnt = new Int32Array(nc + 1), at = new Int32Array(n); K.shapes = K.P.lods.map((f) => f()); let r = 0, h = 0; const s0 = K.shapes[0]; for (let i = 0; i < s0.p.length; i += 3) { r = Math.max(r, Math.hypot(s0.p[i], s0.p[i + 2])); h = Math.max(h, s0.p[i + 1]); } const H0 = K.P.palm ? PALM_H[K.P.palm[0]] : 0;
      for (let i = 0; i < n; i++) { const j = i * 16, c = Math.floor((R[j + 12] - this.x0) / CELL) + Math.floor((R[j + 14] - this.z0) / CELL) * this.nx, sz = R[j + 5]; at[i] = c; cnt[c + 1]++; this.used[c] = 1; if (K.P.pic >= 0) this.big[c] = 1; this.top[c] = Math.max(this.top[c], R[j + 13] + (h + (R[j + 3] - 1) * H0) * sz); this.low[c] = Math.min(this.low[c], R[j + 13] - 0.3); this.pad[c] = Math.max(this.pad[c], (r + 0.5) * sz); }
      for (let c = 0; c < nc; c++) cnt[c + 1] += cnt[c]; const fill = cnt.slice(0, nc); K.start = cnt; K.M = new Float32Array(n * 16); for (let i = 0; i < n; i++) { const k = fill[at[i]]++; for (let e = 0; e < 16; e++) K.M[k * 16 + e] = R[i * 16 + e]; }
      K.raw = null; const D = K.P.dist; K.lods = K.shapes.map((sh, l) => ({ geo: plantGeometry(sh, l ? D[l - 1] : 0, D[l]), tris: sh.i.length / 3 })); K.shapes = null; K.main = K.lods.map((q) => this.mesh(q.geo, n, 0)); K.sh = []; if (K.P.pic >= 0) far += n; yield;
    }
    this.farGeo = farGeometry(); this.farN = far; this.far = this.mesh(this.farGeo, far, 0); this.farSh = []; this.sig = [];
    const R = Math.ceil(3600 / CELL), ring = []; for (let i = -R; i <= R; i++) for (let j = -R; j <= R; j++) if (i * i + j * j <= R * R) ring.push([i, j, i * i + j * j]); ring.sort((a, b) => a[2] - b[2]); this.ring = new Int16Array(ring.length * 2); ring.forEach((q, i) => { this.ring[i * 2] = q[0]; this.ring[i * 2 + 1] = q[1]; });
    this.L = { n: 0, c: new Int32Array(nc), near: new Float32Array(nc), far: new Float32Array(nc) }; this.ready = true;
  }
  mesh(geo, n, bit) {
    const im = new THREE.InstancedMesh(geo, this.mat, Math.max(1, n)); im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); im.count = 0; im.visible = false; im.frustumCulled = false; im.matrixAutoUpdate = false; im.receiveShadow = !hwPlain(); im.castShadow = !!bit; im.customDepthMaterial = this.mat.userData.depth; im.layers.mask = bit || 1; im.hwOrd = 2; im.userData.kind = 'plants'; this.root.add(im); return im;
  }

  main(v) {
    if (!this.ready) return; const U = this.mat.userData.U, k = (U.uLodK.value = Math.min(1.7, Math.max(0.35, (0.00103 / (v.pixel * v.lodBias)) * (v.drawDist > 0.8 ? 1 : v.drawDist > 0.6 ? 0.85 : 0.6)))); U.uEye.value.set(v.x, v.y, v.z);
    const L = this.L, { ring, nx, nz, x0, z0 } = this, cx = Math.floor((v.x - x0) / CELL), cz = Math.floor((v.z - z0) / CELL); let n = 0, sig = Math.round(k * 1000);
    for (let i = 0; i < ring.length; i += 2) {
      const a = cx + ring[i], b = cz + ring[i + 1]; if (a < 0 || b < 0 || a >= nx || b >= nz) continue; const c = a + b * nx; if (!this.used[c]) continue; const p = this.pad[c], ax = x0 + a * CELL, az = z0 + b * CELL, bx = ax + CELL, bz = az + CELL, lo = this.low[c], hi = this.top[c];
      const dx = Math.max(ax - v.x, 0, v.x - bx), dz = Math.max(az - v.z, 0, v.z - bz), dy = Math.max(lo - v.y, 0, v.y - hi), near = Math.sqrt(dx * dx + dy * dy + dz * dz); if (!this.big[c] && near > 480) continue;
      if (!v.seesBox(ax - p, lo, az - p, bx + p, hi, bz + p) || v.horizon.box(ax - p, az - p, bx + p, bz + p, hi)) continue; const ex = Math.max(v.x - ax, bx - v.x), ez = Math.max(v.z - az, bz - v.z), ey = Math.max(Math.abs(v.y - lo), Math.abs(v.y - hi)); L.c[n] = c; L.near[n] = near; L.far[n++] = Math.sqrt(ex * ex + ey * ey + ez * ez); sig = Math.imul(sig ^ c, 16777619);
    }
    L.n = n; sig = Math.imul(sig ^ Math.imul(Math.round(v.x * 2), 73856093) ^ Math.imul(Math.round(v.y * 2), 83492791), 16777619) ^ Math.imul(Math.round(v.z * 2), 19349663); if (sig === this.mainSig) return; this.mainSig = sig;
    let nf = 0; const FA = this.far.instanceMatrix.array;
    for (const K of this.kinds.values()) {
      const D = K.P.dist, nl = K.lods.length, st = K.start, M = K.M, cnt = K.cnt || (K.cnt = new Int32Array(4)), pic = K.P.pic >= 0, end = D[nl - 1] * k * 1.08; cnt.fill(0);
      for (let q = 0; q < n; q++) {
        const c = L.c[q], a = st[c], b = st[c + 1]; if (a === b) continue; const d0 = L.near[q], d1 = L.far[q]; if (d0 > end) { if (pic) { FA.set(M.subarray(a * 16, b * 16), nf * 16); nf += b - a; continue; } if (D[0] < 200) { if (d0 > end) continue; } }
        for (let l = 0; l < nl; l++) { const lo = l ? D[l - 1] * k * 0.92 : 0, hi = D[l] * k * 1.08; if (d1 < lo || d0 > hi) continue; const A = K.main[l].instanceMatrix.array; if (d0 >= lo && d1 <= hi) { A.set(M.subarray(a * 16, b * 16), cnt[l] * 16); cnt[l] += b - a; continue; } for (let i = a; i < b; i++) { const j = i * 16, d = Math.hypot(M[j + 12] - v.x, M[j + 13] - v.y, M[j + 14] - v.z); if (d < lo || d > hi) continue; const o = cnt[l]++ * 16; for (let e = 0; e < 16; e++) A[o + e] = M[j + e]; } }
        if (pic) { const lo = D[nl - 1] * k * 0.92; if (d1 > lo) for (let i = a; i < b; i++) { const j = i * 16; if (Math.hypot(M[j + 12] - v.x, M[j + 13] - v.y, M[j + 14] - v.z) < lo) continue; const o = nf++ * 16; for (let e = 0; e < 16; e++) FA[o + e] = M[j + e]; } }
      }
      for (let l = 0; l < nl; l++) this.commit(K.main[l], cnt[l]);
    }
    this.commit(this.far, nf);
  }
  commit(im, n) { im.count = n; im.visible = n > 0; if (!n) return; const a = im.instanceMatrix; a.clearUpdateRanges(); a.addUpdateRange(0, n * 16); a.needsUpdate = true; }

  // shadows: near cascades get the middle level, the far one pictures; small plants only throw one close to the eye
  shadow(i, C) {
    if (!this.ready) return; const { nx, x0, z0 } = this, W = this.W || (this.W = new Int32Array(this.nc)); let n = 0, sig = 7; for (let c = 0; c < this.nc; c++) { if (!this.used[c]) continue; const p = this.pad[c], lo = this.low[c], hi = this.top[c]; if (C.box(x0 + (c % nx) * CELL + CELL / 2, (lo + hi) / 2, z0 + Math.floor(c / nx) * CELL + CELL / 2, CELL / 2 + p, (hi - lo) / 2, CELL / 2 + p)) { W[n++] = c; sig = Math.imul(sig ^ c, 16777619); } }
    if (this.sig[i] === sig) return; this.sig[i] = sig; const coarse = C.texel > 0.075; let nf = 0; const F = coarse ? this.farSh[i] || (this.farSh[i] = this.mesh(this.farGeo, this.farN, 256 << i)) : null, FA = F && F.instanceMatrix.array;
    for (const K of this.kinds.values()) {
      if (K.P.shade === 0) continue; const st = K.start, big = K.P.pic >= 0; if (!big && C.texel > 0.05) { if (K.sh[i]) K.sh[i].visible = false; continue; }
      if (coarse) { for (let q = 0; q < n; q++) { const a = st[W[q]], b = st[W[q] + 1]; if (a !== b) { FA.set(K.M.subarray(a * 16, b * 16), nf * 16); nf += b - a; } } if (K.sh[i]) K.sh[i].visible = false; continue; }
      const l = Math.min(K.lods.length - 1, C.texel > 0.03 ? 2 : 1), im = K.sh[i] || (K.sh[i] = this.mesh(K.lods[l].geo, K.n, 256 << i)); im.geometry = K.lods[l].geo; let m = 0; for (let q = 0; q < n; q++) { const a = st[W[q]], b = st[W[q] + 1]; if (a !== b) { im.instanceMatrix.array.set(K.M.subarray(a * 16, b * 16), m * 16); m += b - a; } } this.commit(im, m);
    }
    if (F) this.commit(F, nf); else if (this.farSh[i]) this.farSh[i].visible = false;
  }
}
