// Pictures on a diet. The town's pictures arrive as small .webp files but lie on the graphics card with 4 bytes per pixel, more than a gigabyte
// in all. Every graphics card of a computer can also read pictures packed into blocks of 4x4 pixels (BC7 for colours, BC5 for surface
// normals): a quarter of the memory, faster to read, and the eye sees no difference. The packing is done by the card itself, one picture at a
// time in the background: two small shaders work out the blocks, the result is fetched without waiting and handed back as a packed picture.
// Phones and tablets read another kind of blocks (ASTC); there every picture is packed right after it has arrived, one by one (core/assets.js), so that
// never more than one lies around in full size.
// Before the first use a test picture makes the whole trip and is compared; if anything is off, everything simply stays as it was.
import * as THREE from 'three';
import { nap } from './boot.js';
import { nextFrame } from './gpu.js';
import { gate, setGate } from './shader-gate.js';

const VERT = 'in vec3 position; void main() { gl_Position = vec4(position, 1.0); }';
const LOAD = `precision highp float; precision highp int; precision highp sampler2D; uniform sampler2D t; uniform int lod; uniform ivec2 at; uniform bool srgb; layout(location = 0) out highp uvec4 o; vec4 c[16];
void load() { ivec2 b = (ivec2(gl_FragCoord.xy) - at) * 4, m = textureSize(t, lod) - 1; for (int i = 0; i < 16; i++) { vec4 v = texelFetch(t, min(b + ivec2(i & 3, i >> 2), m), lod); if (srgb) v.rgb = mix(1.055 * pow(max(v.rgb, 1e-6), vec3(1.0 / 2.4)) - 0.055, v.rgb * 12.92, vec3(lessThan(v.rgb, vec3(0.0031308)))); c[i] = floor(v * 255.0 + 0.5); } }`;
// BC7, mode 6: two end colours of 7 bits + 1 shared bit, 16 steps between them, chosen along the main direction of the block's colours
const BC7 = LOAD + `
const float W[16] = float[16](0., 4., 9., 13., 17., 21., 26., 30., 34., 38., 43., 47., 51., 55., 60., 64.);
void quant(vec4 e, bool solid, out uvec4 q, out uint p) { vec4 a = clamp(floor(e * 0.5 + 0.5), 0.0, 127.0), b = clamp(floor((e - 1.0) * 0.5 + 0.5), 0.0, 127.0), da = e - 2.0 * a, db = e - 2.0 * b - 1.0; bool one = solid || dot(db, db) < dot(da, da); p = one ? 1u : 0u; q = uvec4(one ? b : a); }
float match(vec4 a, vec4 b, out int x[16]) { vec4 d = b - a; float l = dot(d, d), e = 0.0; for (int i = 0; i < 16; i++) { int k = l > 0.0 ? int(clamp(dot(c[i] - a, d) / l, 0.0, 1.0) * 15.0 + 0.5) : 0; x[i] = k; vec4 r = c[i] - mix(a, b, W[k] / 64.0); e += dot(r, r); } return e; }
void main() {
  load(); vec4 mn = vec4(255.0), mid = vec4(0.0); for (int i = 0; i < 16; i++) { mn = min(mn, c[i]); mid += c[i]; } mid /= 16.0; bool solid = mn.a > 254.5;
  mat4 M = mat4(0.0); for (int i = 0; i < 16; i++) { vec4 v = c[i] - mid; M += outerProduct(v, v); } vec4 ax = M[0]; float big = M[0][0]; if (M[1][1] > big) { ax = M[1]; big = M[1][1]; } if (M[2][2] > big) { ax = M[2]; big = M[2][2]; } if (M[3][3] > big) ax = M[3];
  for (int i = 0; i < 5; i++) { ax = M * ax; vec4 q = abs(ax); ax /= max(max(max(q.x, q.y), max(q.z, q.w)), 1e-6); } float l = dot(ax, ax), lo = 1e9, hi = -1e9; ax = l > 1e-6 ? ax * inversesqrt(l) : vec4(0.5); for (int i = 0; i < 16; i++) { float s = dot(c[i] - mid, ax); lo = min(lo, s); hi = max(hi, s); }
  uvec4 q0, q1, r0, r1; uint p0, p1, s0, s1; int x[16], y[16]; quant(clamp(mid + ax * lo, 0.0, 255.0), solid, q0, p0); quant(clamp(mid + ax * hi, 0.0, 255.0), solid, q1, p1); float e = match(vec4(q0 * 2u + p0), vec4(q1 * 2u + p1), x);
  for (int n = 0; n < 2; n++) { // the best end colours for the steps just chosen, kept when they are really better
    float a = 0.0, b = 0.0, d = 0.0; vec4 X = vec4(0.0), Y = vec4(0.0); for (int i = 0; i < 16; i++) { float w = W[x[i]] / 64.0, u = 1.0 - w; a += u * u; b += u * w; d += w * w; X += u * c[i]; Y += w * c[i]; } float det = a * d - b * b; if (abs(det) < 1e-4) break;
    quant(clamp((d * X - b * Y) / det, 0.0, 255.0), solid, r0, s0); quant(clamp((a * Y - b * X) / det, 0.0, 255.0), solid, r1, s1); float f = match(vec4(r0 * 2u + s0), vec4(r1 * 2u + s1), y); if (f >= e) break; e = f; q0 = r0; q1 = r1; p0 = s0; p1 = s1; for (int i = 0; i < 16; i++) x[i] = y[i];
  }
  if (x[0] > 7) { uvec4 h = q0; q0 = q1; q1 = h; uint k = p0; p0 = p1; p1 = k; for (int i = 0; i < 16; i++) x[i] = 15 - x[i]; } // the first step has only three bits
  o.x = 64u | (q0.r << 7) | (q1.r << 14) | (q0.g << 21) | ((q1.g & 15u) << 28); o.y = (q1.g >> 4) | (q0.b << 3) | (q1.b << 10) | (q0.a << 17) | (q1.a << 24) | (p0 << 31); o.z = p1 | (uint(x[0]) << 1); o.w = 0u;
  for (int i = 1; i < 8; i++) o.z |= uint(x[i]) << (i * 4); for (int i = 8; i < 16; i++) o.w |= uint(x[i]) << ((i - 8) * 4);
}`;
// BC5: red and green on their own, each with 8 steps between the smallest and the biggest value; blue follows from them (a normal has length 1)
const BC5 = LOAD + `
uvec2 one(int ch) {
  float a = 0.0, b = 255.0; for (int i = 0; i < 16; i++) { a = max(a, c[i][ch]); b = min(b, c[i][ch]); } uint L = 0u, H = 0u;
  if (a > b) for (int i = 0; i < 16; i++) { int s = int((a - c[i][ch]) / (a - b) * 7.0 + 0.5); uint k = s == 0 ? 0u : s == 7 ? 1u : uint(s + 1); if (i < 8) L |= k << (i * 3); else H |= k << ((i - 8) * 3); }
  return uvec2(uint(a) | (uint(b) << 8) | ((L & 65535u) << 16), (L >> 16) | (H << 8));
}
void main() { load(); o = uvec4(one(0), one(1)); }`;
// ASTC 4x4: two end colours of 8 bits and 8 steps between them; where a block is not solid, the ends have an alpha value and there are 4 steps.
// The blue of a normal map is left out: it follows from the other two (see BC5).
const ASTC = LOAD + `
uniform bool flatBlue;
const float W8[8] = float[8](0., 9., 18., 27., 37., 46., 55., 64.); const float W4[4] = float[4](0., 21., 43., 64.);
float match(vec4 a, vec4 b, bool solid, out int x[16]) { vec4 d = b - a; float l = dot(d, d), e = 0.0, n = solid ? 7.0 : 3.0; for (int i = 0; i < 16; i++) { int k = l > 0.0 ? int(clamp(dot(c[i] - a, d) / l, 0.0, 1.0) * n + 0.5) : 0; x[i] = k; vec4 r = c[i] - mix(a, b, (solid ? W8[k] : W4[k]) / 64.0); e += dot(r, r); } return e; }
void put(inout uvec4 v, int at, uint q, int n) { int w = at >> 5, s = at & 31; if (w == 0) v.x |= q << s; else if (w == 1) v.y |= q << s; else if (w == 2) v.z |= q << s; else v.w |= q << s; if (s + n > 32) { uint h = q >> (32 - s); if (w == 0) v.y |= h; else if (w == 1) v.z |= h; else if (w == 2) v.w |= h; } }
void main() {
  load(); if (flatBlue) for (int i = 0; i < 16; i++) { c[i].b = 0.0; c[i].a = 255.0; } vec4 mn = vec4(255.0), mid = vec4(0.0); for (int i = 0; i < 16; i++) { mn = min(mn, c[i]); mid += c[i]; } mid /= 16.0; bool solid = mn.a > 254.5; if (solid) { mid.a = 255.0; for (int i = 0; i < 16; i++) c[i].a = 255.0; }
  mat4 M = mat4(0.0); for (int i = 0; i < 16; i++) { vec4 v = c[i] - mid; M += outerProduct(v, v); } vec4 ax = M[0]; float big = M[0][0]; if (M[1][1] > big) { ax = M[1]; big = M[1][1]; } if (M[2][2] > big) { ax = M[2]; big = M[2][2]; } if (M[3][3] > big) ax = M[3];
  for (int i = 0; i < 5; i++) { ax = M * ax; vec4 q = abs(ax); ax /= max(max(max(q.x, q.y), max(q.z, q.w)), 1e-6); } float l = dot(ax, ax), lo = 1e9, hi = -1e9; ax = l > 1e-6 ? ax * inversesqrt(l) : vec4(0.5, 0.5, 0.5, 0.0); for (int i = 0; i < 16; i++) { float s = dot(c[i] - mid, ax); lo = min(lo, s); hi = max(hi, s); }
  vec4 e0 = floor(clamp(mid + ax * lo, 0.0, 255.0) + 0.5), e1 = floor(clamp(mid + ax * hi, 0.0, 255.0) + 0.5); int x[16], y[16]; float e = match(e0, e1, solid, x);
  for (int n = 0; n < 2; n++) { // the best end colours for the steps just chosen, kept when they are really better
    float a = 0.0, b = 0.0, d = 0.0; vec4 X = vec4(0.0), Y = vec4(0.0); for (int i = 0; i < 16; i++) { float w = (solid ? W8[x[i]] : W4[x[i]]) / 64.0, u = 1.0 - w; a += u * u; b += u * w; d += w * w; X += u * c[i]; Y += w * c[i]; } float det = a * d - b * b; if (abs(det) < 1e-4) break;
    vec4 f0 = floor(clamp((d * X - b * Y) / det, 0.0, 255.0) + 0.5), f1 = floor(clamp((a * Y - b * X) / det, 0.0, 255.0) + 0.5); float f = match(f0, f1, solid, y); if (f >= e) break; e = f; e0 = f0; e1 = f1; for (int i = 0; i < 16; i++) x[i] = y[i];
  }
  if (e1.r + e1.g + e1.b < e0.r + e0.g + e0.b) { vec4 h = e0; e0 = e1; e1 = h; for (int i = 0; i < 16; i++) x[i] = (solid ? 7 : 3) - x[i]; } // (the other order would mean something else)
  uvec4 p = uvec4(e0), q = uvec4(e1), v = uvec4(solid ? 0x10053u : 0x18042u, 0u, 0u, 0u);
  put(v, 17, p.r, 8); put(v, 25, q.r, 8); put(v, 33, p.g, 8); put(v, 41, q.g, 8); put(v, 49, p.b, 8); put(v, 57, q.b, 8); if (!solid) { put(v, 65, p.a, 8); put(v, 73, q.a, 8); }
  for (int i = 0; i < 16; i++) { uint k = uint(x[i]); if (solid) put(v, 125 - 3 * i, ((k & 1u) << 2) | (k & 2u) | (k >> 2), 3); else put(v, 126 - 2 * i, ((k & 1u) << 1) | (k >> 1), 2); } // the steps are written from the end, backwards
  o = v;
}`;
const LOOK = `precision highp float; uniform sampler2D t; uniform float lod; uniform bool srgb; out vec4 o; void main() { vec4 v = textureLod(t, gl_FragCoord.xy / 32.0, lod); if (srgb) v.rgb = mix(1.055 * pow(max(v.rgb, 1e-6), vec3(1.0 / 2.4)) - 0.055, v.rgb * 12.92, vec3(lessThan(v.rgb, vec3(0.0031308)))); o = v; }`;

const tri = new THREE.BufferGeometry(); tri.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3)); tri.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e9);
const make = (frag, u) => new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: VERT, fragmentShader: frag, uniforms: { t: { value: null }, lod: { value: 0 }, srgb: { value: false }, ...u }, depthTest: false, depthWrite: false, blending: THREE.NoBlending });

// back to an ordinary picture (a sharper version arrives, or the picture has to be loaded again)
export function unpack(t) { if (t.hwPacked) { t.isCompressedTexture = false; t.mipmaps = []; t.format = THREE.RGBAFormat; t.generateMipmaps = t.hwPacked.mips; t.hwPacked = null; } }

export class Squeezer {
  constructor(renderer) {
    const X = renderer.extensions; this.R = renderer; this.astc = !X.has('EXT_texture_compression_bptc') && X.has('WEBGL_compressed_texture_astc') || /[?&]astc\b/.test(location.search); this.colour = this.astc || X.has('EXT_texture_compression_bptc'); this.normal = this.astc || X.has('EXT_texture_compression_rgtc'); this.ok = null; this.list = []; this.saved = this.count = 0;
    this.scene = new THREE.Scene(); this.scene.matrixWorldAutoUpdate = false; this.mesh = new THREE.Mesh(tri); this.mesh.frustumCulled = false; this.scene.add(this.mesh); this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); const u = { at: { value: new THREE.Vector2() } }; if (this.astc) { this.m7 = make(ASTC, { ...u, flatBlue: { value: false } }); this.m5 = make(ASTC, { ...u, flatBlue: { value: true } }); } else { this.m7 = make(BC7, u); this.m5 = make(BC5, u); }
  }
  // t: any texture whose pixels are (or will be) on the card. normal: it holds surface directions
  add(t, normal = false) { if (t && !t.hwListed) { t.hwListed = true; this.list.push({ t, normal }); } }
  draw(mat, target) { const R = this.R, old = R.getRenderTarget(), g = gate.mode; setGate('off'); this.mesh.material = mat; R.setRenderTarget(target); R.render(this.scene, this.cam); R.setRenderTarget(old); setGate(g); } // (while loading nothing else is drawn yet)

  async pack(t, normal) {
    const R = this.R, P = R.properties, w = t.image.width, h = t.image.height, n = t.generateMipmaps ? Math.floor(Math.log2(Math.max(w, h))) + 1 : 1, L = []; let x = 0, wide = w / 4, high = h / 4;
    for (let l = 0; l < n; l++) { const lw = Math.max(1, w >> l), lh = Math.max(1, h >> l), bw = Math.ceil(lw / 4), bh = Math.ceil(lh / 4); L.push({ width: lw, height: lh, bw, bh, x: l ? x : 0, y: l ? h / 4 : 0 }); if (l) x += bw; if (l === 1) high += bh; wide = Math.max(wide, x); }
    const rt = new THREE.WebGLRenderTarget(wide, high, { format: THREE.RGBAIntegerFormat, type: THREE.UnsignedIntType, internalFormat: 'RGBA32UI', minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: false, generateMipmaps: false }), m = normal ? this.m5 : this.m7, version = t.version, srgb = t.colorSpace === THREE.SRGBColorSpace; let data;
    try {
      m.uniforms.t.value = t; m.uniforms.srgb.value = srgb; for (let l = 0; l < n; l++) { m.uniforms.lod.value = l; m.uniforms.at.value.set(L[l].x, L[l].y); rt.viewport.set(L[l].x, L[l].y, L[l].bw, L[l].bh); this.draw(m, rt); }
      data = await R.readRenderTargetPixelsAsync(rt, 0, 0, wide, high, new Uint32Array(wide * high * 4));
    } finally { m.uniforms.t.value = null; rt.dispose(); }
    const s = t.source, fam = (s.hwFamily || [t]).filter((k) => P.get(k).__webglInit); if (t.version !== version || !fam.includes(t) || fam.some((k) => k.colorSpace !== t.colorSpace || k.generateMipmaps !== t.generateMipmaps)) return false; // it has changed in the meantime
    const mipmaps = L.map((q) => { const d = new Uint32Array(q.bw * q.bh * 4); for (let r = 0; r < q.bh; r++) { const a = ((q.y + r) * wide + q.x) * 4; d.set(data.subarray(a, a + q.bw * 4), r * q.bw * 4); } return { width: q.width, height: q.height, data: new Uint8Array(d.buffer) }; });
    for (const k of fam) k.dispose(); const all = s.hwFamily || [t], pic = s.data; s.data = { width: w, height: h }; s.hwR = 0;
    for (const k of all) { k.hwPacked = { mips: k.generateMipmaps }; k.isCompressedTexture = true; k.mipmaps = mipmaps; k.format = this.astc ? THREE.RGBA_ASTC_4x4_Format : normal ? THREE.RED_GREEN_RGTC2_Format : THREE.RGBA_BPTC_Format; k.generateMipmaps = false; k.needsUpdate = true; }
    for (const k of fam) R.initTexture(k); for (const q of mipmaps) q.data = null; s.hwR = 1; if (!s.hwAgain && pic && pic.getContext) s.hwAgain = async () => pic; this.saved += w * h * (n > 1 ? 4 : 3); this.count++; return true;
  }

  // the trip of a test picture: colours, hard edges, transparency; then the same for a normal map (ASTC as used here keeps both directions of a block on one line)
  async test() {
    const N = 64, px = new Uint8Array(N * N * 4), rt = new THREE.WebGLRenderTarget(32, 32, { depthBuffer: false }), look = make(LOOK), back = new Uint8Array(32 * 32 * 4), pass = [];
    for (const normal of [false, true]) {
      if (!(normal ? this.normal : this.colour)) { pass.push(false); continue; }
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const i = (y * N + x) * 4, k = x < 32 ? 0 : 1; px[i] = normal && this.astc ? 128 + 70 * Math.sin(x * 0.13) : normal ? 128 + 90 * Math.sin(x * 0.2) : k ? ((x >> 3) & 1 ? 230 : 25) : 40 + x * 5; px[i + 1] = normal && this.astc ? 128 + 70 * Math.cos(x * 0.13) : normal ? 128 + 90 * Math.cos(y * 0.23) : k ? 60 : 30 + y * 3; px[i + 2] = normal ? 255 : k ? ((x >> 3) & 1 ? 20 : 200) : 120; px[i + 3] = y < 40 || normal ? 255 : 128; }
      const t = new THREE.Texture(new ImageData(new Uint8ClampedArray(px), N, N)); t.flipY = false; t.colorSpace = normal ? '' : THREE.SRGBColorSpace; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.needsUpdate = true; let bad = 1e9;
      try {
        this.R.initTexture(t); if (await this.pack(t, normal)) { bad = 0; look.uniforms.t.value = t; look.uniforms.srgb.value = !normal; look.uniforms.lod.value = 1; this.draw(look, rt); this.R.readRenderTargetPixels(rt, 0, 0, 32, 32, back); const C = normal ? 2 : 4; // the second level: half the size, so mip levels are checked too
          for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) for (let e = 0; e < C; e++) { let s = 0; for (let q = 0; q < 4; q++) s += px[((y * 2 + (q >> 1)) * N + x * 2 + (q & 1)) * 4 + e]; const d = Math.abs(back[(y * 32 + x) * 4 + e] - s / 4); if (d > 14) bad++; } }
      } catch (x) { console.info('[game] packed pictures: ' + (x && x.message)); }
      t.dispose(); pass.push(bad < 20); this.bad = bad;
    }
    rt.dispose(); look.dispose(); this.colour = pass[0]; this.normal = pass[1]; this.ok = pass[0]; return this.ok;
  }

  // in the background: whatever has reached the card gets packed, one picture at a time
  async run(calm = () => 60) {
    try { if (!(this.ok ?? (await this.test()))) return; } catch { this.ok = false; return; } const P = this.R.properties;
    if (this.astc) { const a = ({ t }) => (t.image ? t.image.width * t.image.height : 0); this.list.sort((p, q) => a(q) - a(p)); } // (phones: the big ones first)
    for (let fails = 0; fails < 4;) {
      const i = this.list.findIndex(({ t }) => { const s = t.source, k = (s.hwFamily || [t]).some((x) => P.get(x).__version === x.version && P.get(x).__webglInit); return k && !s.hwJob && !s.hwSoon; }); if (i < 0) { await nap(500); continue; }
      const { t: first, normal } = this.list.splice(i, 1)[0], t = (first.source.hwFamily || [first]).find((x) => P.get(x).__version === x.version && P.get(x).__webglInit); first.hwListed = false; const w = t.image && t.image.width, h = t.image && t.image.height; if (t.isCompressedTexture || !w || w % 4 || h % 4 || w * h < 60000 || (normal && !this.normal)) continue;
      try { await nextFrame(); await this.pack(t, normal); } catch (x) { fails++; console.warn('[game] picture not packed', x); } await nap(calm(w * h));
    }
  }
}
