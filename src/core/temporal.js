// A big, sharp picture out of many small ones. The town is drawn at 36 to 100 % of the canvas in each direction, every time shifted by another part of a pixel;
// this puts the pictures together over time. What stood still for a dozen pictures shows about as much detail as if it had been drawn three times as big, and
// edges are smooth without SMAA. What moves is fetched from where it was in the last picture:
//   move   (small)  how far each spot has moved on the screen since the last picture, worked out from the depth and the two cameras; for things that move by
//                   themselves (cars, people, aircraft: core/movers.js) from the box around them. Also counts for how many pictures each spot has been in view.
//   stat   (small)  mean and spread of the colours around each spot: nothing old may differ from that by much, so nothing leaves a trail
//   join   (canvas) old picture, moved, limited to that range, plus the new samples: each counts as much as it lies near the middle of the big pixel
//   finish (canvas) sharpen, film grain, noise against 8 bit steps (as after core/upscale.js)
// Colours are the finished ones of the screen: bright lamps do not sparkle, and ten bits a colour are enough. Rounding goes up
// or down by chance, so slow changes do not get stuck half way.
// Plain arithmetic, no dynamic indexing, a dozen texture reads per big pixel. The old way (core/upscale.js) stays for phones: engine.temporal = false, or ?taa=0.
import * as THREE from 'three';
import { VERT, tenBit, tri } from './upscale.js';
import { Movers } from './movers.js';

const COMMON = `precision highp float; precision highp int; precision highp sampler2D;
uniform vec4 uIn; // the small picture: size, one pixel
uniform vec4 uOut; // the big one
uniform vec2 uJit; // how far the small picture is shifted, in its own pixels
vec3 toY(vec3 c) { return vec3(dot(c, vec3(0.25, 0.5, 0.25)), 0.5 * (c.r - c.b), dot(c, vec3(-0.25, 0.5, -0.25))); }
vec3 fromY(vec3 y) { float t = y.x - y.z; return vec3(t + y.y, y.x + y.z, t - y.y); }
`;
const MOVE_PARS = `uniform sampler2D tDepth; uniform sampler2D tOld; uniform vec4 uP; uniform vec3 uZ; uniform mat4 uM; uniform vec4 uOld; uniform float uFresh; layout(location = 0) out vec4 o;
// the thing at this pixel, or one beside it that stands clearly in front: edges move with that. xyz: its place as the camera sees it
vec3 nearest(ivec2 i, out vec2 at) {
  ivec2 m = ivec2(uIn.xy) - 1, a = max(i - 1, ivec2(0)), b = min(i + 1, m); vec3 k = vec3(vec2(i), texelFetch(tDepth, i, 0).r); float lim = 1.0 - (1.0 - k.z) * 1.12; // (1 - depth goes with 1 / distance)
  float d = texelFetch(tDepth, a, 0).r; if (d < min(k.z, lim)) k = vec3(vec2(a), d); d = texelFetch(tDepth, b, 0).r; if (d < min(k.z, lim)) k = vec3(vec2(b), d);
  d = texelFetch(tDepth, ivec2(a.x, b.y), 0).r; if (d < min(k.z, lim)) k = vec3(float(a.x), float(b.y), d); d = texelFetch(tDepth, ivec2(b.x, a.y), 0).r; if (d < min(k.z, lim)) k = vec3(float(b.x), float(a.y), d);
  at = (k.xy + 0.5) * uIn.zw * 2.0 - 1.0 + uP.zw; float z = uZ.x / (uZ.y - k.z * uZ.z); return vec3(at * uP.xy * z, -z);
}
// c: the same place in the last picture (x, y, distance). Result: movement on the screen, for how many pictures it has been seen (0 = just now), distance
vec4 moved(vec2 at, vec3 c, float z) {
  if (c.z < 0.05 || uFresh < 0.5) return vec4(c.z < 0.05 ? vec2(9.0) : at * 0.5 + 0.5 - (c.xy / c.z * 0.5 + 0.5), 0.0, z); vec2 was = c.xy / c.z * 0.5 + 0.5, mv = at * 0.5 + 0.5 - was, q = was * uOld.xy + uOld.zw - 0.5; ivec2 f = ivec2(floor(q)), m = ivec2(uOld.xy) - 1;
  if (any(lessThan(was, vec2(0.0))) || any(greaterThan(was, vec2(1.0)))) return vec4(mv, 0.0, z);
  vec4 a = texelFetch(tOld, clamp(f, ivec2(0), m), 0), b = texelFetch(tOld, clamp(f + ivec2(1, 0), ivec2(0), m), 0), d = texelFetch(tOld, clamp(f + ivec2(0, 1), ivec2(0), m), 0), e = texelFetch(tOld, clamp(f + 1, ivec2(0), m), 0);
  float far = max(max(a.a, b.a), max(d.a, e.a)); vec2 px = (a.xy - mv) * uOut.xy, w = q - floor(q); // something nearer stood there, and it moved another way
  float hid = smoothstep(1.04, 1.1, (c.z - 0.1) / max(far, 0.01)) * smoothstep(0.3, 1.5, length(px)), age = mix(mix(a.b, b.b, w.x), mix(d.b, e.b, w.x), w.y);
  return vec4(mv, hid > 0.5 ? 0.0 : min(age * (1.0 - hid) * pow(min(z / c.z, 1.0), 14.0) + 1.0, 64.0), z); // (what has come nearer was drawn with less detail before)
}
`;
const MOVE = MOVE_PARS + `void main() { vec2 at; vec3 v = nearest(ivec2(gl_FragCoord.xy), at); vec4 c = uM * vec4(v, 1.0); o = moved(at, c.xyw, -v.z); }`;
// the box of a thing that moves by itself, drawn over the movement of the ground: only what really lies in it takes over its movement
const BOX_VERT = `precision highp float; in vec3 position; in vec4 i0; in vec4 i1; in vec4 i2; in vec4 i3; in vec4 i4; in vec4 i5; uniform vec4 uProj; uniform vec2 uProjZ;
flat out vec3 vC; flat out vec3 vX; flat out vec3 vY; flat out vec3 vZ; flat out vec4 v3; flat out vec4 v4; flat out vec4 v5;
void main() { vec3 x = i0.xyz, y = i1.xyz, z = i2.xyz, c = vec3(i0.w, i1.w, i2.w), v = c + x * position.x + y * position.y + z * position.z; vC = c; vX = x / dot(x, x); vY = y / dot(y, y); vZ = z / dot(z, z); v3 = i3; v4 = i4; v5 = i5;
  gl_Position = vec4(v.xy * uProj.xy + v.z * uProj.zw, 0.0, -v.z); }`;
const BOX = MOVE_PARS + `flat in vec3 vC; flat in vec3 vX; flat in vec3 vY; flat in vec3 vZ; flat in vec4 v3; flat in vec4 v4; flat in vec4 v5;
void main() { vec2 at; vec3 v = nearest(ivec2(gl_FragCoord.xy), at), d = v - vC; if (abs(dot(d, vX)) > 1.0 || abs(dot(d, vY)) > 1.0 || abs(dot(d, vZ)) > 1.0) discard; vec4 p = vec4(v, 1.0); o = moved(at, vec3(dot(v3, p), dot(v4, p), dot(v5, p)), -v.z); }`;

const STAT = `uniform sampler2D tIn; layout(location = 0) out vec4 o;
void main() {
  ivec2 i = ivec2(gl_FragCoord.xy), m = ivec2(uIn.xy) - 1, p = max(i - 1, ivec2(0)), q = min(i + 1, m);
  vec3 c = toY(texelFetch(tIn, i, 0).rgb), a = c; float b = c.x * c.x; c = toY(texelFetch(tIn, ivec2(p.x, i.y), 0).rgb); a += c; b += c.x * c.x; c = toY(texelFetch(tIn, ivec2(q.x, i.y), 0).rgb); a += c; b += c.x * c.x;
  c = toY(texelFetch(tIn, ivec2(i.x, p.y), 0).rgb); a += c; b += c.x * c.x; c = toY(texelFetch(tIn, ivec2(i.x, q.y), 0).rgb); a += c; b += c.x * c.x; a /= 5.0; o = vec4(a.x, a.yz + 0.5, min(1.0, 2.6 * sqrt(max(b / 5.0 - a.x * a.x, 0.0))));
}`;

const JOIN = `uniform sampler2D tIn; uniform sampler2D tMov; uniform sampler2D tMid; uniform sampler2D tHis; uniform vec4 uHis; uniform vec2 uUp; uniform float uSeed; uniform vec4 uT; uniform vec4 uS; layout(location = 0) out vec4 o;
float h12(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
void main() {
  vec2 uv = gl_FragCoord.xy * uOut.zw, p = uv * uIn.xy + uJit, ip = floor(p), e = (ip + 0.5 - p) * uUp, s = p * uIn.zw; ivec2 i = ivec2(clamp(ip, vec2(0.0), uIn.xy - 1.0));
  vec4 m = texelFetch(tMov, i, 0), ms = texture(tMov, s); vec2 mv = dot(abs(ms.xy - m.xy), uOut.xy) < 1.0 ? ms.xy : m.xy, q = uv - mv; float go = length(mv * uOut.xy), rest = 1.0 - smoothstep(0.02, 0.4, go);
  vec3 near = texelFetch(tIn, i, 0).rgb, soft = texture(tIn, s).rgb; float w = exp(-mix(1.0, uT.x, rest) * dot(e, e));
  float N = min(m.z, mix(uS.x, uT.z, rest)) * uS.w; if (any(lessThan(q, vec2(0.0))) || any(greaterThan(q, vec2(1.0)))) N = 0.0; // how much the old picture weighs
  // the old picture, at the place where this spot was (five reads for a curve that keeps it sharp; standing still one is enough)
  vec3 h; vec2 sp = q * uHis.xy, t1 = floor(sp - 0.5) + 0.5, f = sp - t1;
  if (go < 0.02) h = texture(tHis, q).rgb; else {
    vec2 w0 = f * (-0.5 + f * (1.0 - 0.5 * f)), w1 = 1.0 + f * f * (-2.5 + 1.5 * f), w2 = f * (0.5 + f * (2.0 - 1.5 * f)), w3 = f * f * (-0.5 + 0.5 * f), wm = w1 + w2, a = (t1 - 1.0) * uHis.zw, b = (t1 + w2 / wm) * uHis.zw, c = (t1 + 2.0) * uHis.zw;
    float k0 = wm.x * w0.y, k1 = w0.x * wm.y, k2 = wm.x * wm.y, k3 = w3.x * wm.y, k4 = wm.x * w3.y;
    h = (texture(tHis, vec2(b.x, a.y)).rgb * k0 + texture(tHis, vec2(a.x, b.y)).rgb * k1 + texture(tHis, b).rgb * k2 + texture(tHis, vec2(c.x, b.y)).rgb * k3 + texture(tHis, vec2(b.x, c.y)).rgb * k4) / (k0 + k1 + k2 + k3 + k4);
  }
  // nothing old may lie far outside of what is around here now
  vec4 mid = texture(tMid, s); mid.yz -= 0.5; float dev = mid.w * 0.5; vec3 d = toY(h) - mid.xyz, r = abs(d) / (vec3(dev, vec2(dev * uS.y + uS.z)) * mix(uT.y, uT.w, rest) + 0.003); float k = max(r.x, max(r.y, r.z)); if (k > 1.0) { h = fromY(mid.xyz + d / k); N /= k; }
  float a = w / (N + w); vec3 c = mix(soft, near, N / (1.0 + N) * mix(0.5, 1.0, rest)); if (N <= 0.0) a = 1.0;
  o = vec4(clamp(mix(h, c, a) + (h12(gl_FragCoord.xy + uSeed) - 0.5) / 1023.0, 0.0, 1.0), 1.0);
}`;

// RCAS of AMD FidelityFX Super Resolution 1.0 (see core/upscale.js), then grain and noise. Colours are the ones of the screen already
const FINISH = `precision highp float; precision highp int; precision highp sampler2D; uniform sampler2D tIn; uniform ivec2 uMax; uniform float time; uniform float grain; uniform float uSharp; out vec4 o;
vec3 px(ivec2 p) { return texelFetch(tIn, clamp(p, ivec2(0), uMax), 0).rgb; }
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy); vec3 e = texelFetch(tIn, p, 0).rgb, b = px(p + ivec2(0, -1)), d = px(p + ivec2(-1, 0)), f = px(p + ivec2(1, 0)), h = px(p + ivec2(0, 1)), mn = min(min(b, d), min(f, h)), mx = max(max(b, d), max(f, h)), sum = b + d + f + h;
  vec3 l3 = max(-min(mn, e) / max(4.0 * mx, 1e-4), (1.0 - max(mx, e)) / min(4.0 * mn - 4.0, -1e-4)); float nz = abs(dot(0.25 * sum - e, vec3(0.5, 1.0, 0.5))) / max(dot(max(mx, e) - min(mn, e), vec3(0.5, 1.0, 0.5)), 1e-4); // a lone speck is noise, not detail
  float k = max(-0.1875, min(max(l3.r, max(l3.g, l3.b)), 0.0)) * uSharp * (1.0 - 0.5 * min(nz, 1.0)); vec3 c = (k * sum + e) / (4.0 * k + 1.0);
  vec3 q = fract((gl_FragCoord.xyx + fract(time * 17.0) * 113.0) * 0.1031); q += dot(q, q.yzx + 33.33); vec2 n = fract((q.xx + q.yz) * q.zy);
  o = vec4(c + (n.x - 0.5) * grain * 0.9 + (n.x + n.y - 1.0) / 255.0, 1.0);
}`;

// where the small pictures are shifted to: points that fill a pixel evenly after every few steps
const halton = (i, b) => { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r; };
const inv = new THREE.Matrix4(), last = new THREE.Matrix4();

export class Temporal {
  constructor(renderer, grade) {
    this.renderer = renderer; this.sharp = 0.5; this.n = 0; this.fresh = 0; this.at = 0; this.w = this.h = this.ow = this.oh = 0; this.movers = new Movers(); this.jx = this.jy = 0; this.tune = new THREE.Vector4(2, 1.25, 20, 1.4); this.tune2 = new THREE.Vector4(8, 0.5, 0.004, 0.3); this.length = 16;
    const v2 = () => new THREE.Vector2(), v4 = () => new THREE.Vector4(), u = (value) => ({ value }); const U = (this.U = { uIn: u(v4()), uOut: u(v4()), uJit: u(v2()), uP: u(v4()), uZ: u(new THREE.Vector3()), uM: u(new THREE.Matrix4()), uOld: u(v4()), uProj: u(v4()), uProjZ: u(v2()), uHis: u(v4()), uUp: u(v2()), uFresh: u(0), uSeed: u(0), uT: u(this.tune), uS: u(this.tune2),
      tDepth: u(null), tOld: u(null), tIn: u(null), tMov: u(null), tMid: u(null), tHis: u(null) });
    const make = (name, frag, vert = VERT) => { const m = new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: U, vertexShader: vert, fragmentShader: COMMON + frag, depthTest: false, depthWrite: false, blending: THREE.NoBlending }); m.name = name; m.toneMapped = false; return m; };
    this.move = make('movement', MOVE); this.box = make('movement of things', BOX, BOX_VERT); this.box.side = THREE.BackSide; this.stat = make('range of colours', STAT); this.join = make('put together', JOIN);
    this.fin = new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: { tIn: u(null), uMax: u(v2()), uSharp: u(0.5), time: grade.uniforms.get('time'), grain: grade.uniforms.get('grain') }, vertexShader: VERT, fragmentShader: FINISH, depthTest: false, depthWrite: false, blending: THREE.NoBlending }); this.fin.name = 'sharpen'; this.fin.toneMapped = false;
    const near = { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false, depthBuffer: false }; this.mov = [0, 1].map((i) => { const t = new THREE.WebGLRenderTarget(1, 1, { ...near, type: THREE.HalfFloatType }); t.texture.name = 'Movement' + i; return t; });
    this.range = new THREE.WebGLRenderTarget(1, 1, near); this.range.texture.name = 'Range'; this.his = [tenBit('Picture0'), tenBit('Picture1')];
    this.mesh = new THREE.Mesh(tri, this.move); this.mesh.frustumCulled = false; this.boxes = new THREE.Mesh(this.movers.geometry, this.box); this.boxes.frustumCulled = false; this.boxes.renderOrder = 1; this.boxes.visible = false;
    this.scene = new THREE.Scene(); this.scene.add(this.mesh, this.boxes); this.scene.matrixWorldAutoUpdate = false; this.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); this.camera.matrixWorldAutoUpdate = false;
    this.view = new Float64Array(16); this.proj = new Float64Array(16); this.back = new Float64Array(16); // the camera of the last picture: world -> camera, camera -> screen, camera -> world
  }
  // the finished picture of this moment (canvas size)
  get out() { return this.his[this.at]; }
  setSize(iw, ih, ow, oh) {
    if (iw !== this.w || ih !== this.h) { this.w = iw; this.h = ih; this.range.setSize(iw, ih); }
    if (ow !== this.ow || oh !== this.oh) { this.ow = ow; this.oh = oh; this.fin.uniforms.uMax.value.set(ow - 1, oh - 1); }
    // a new size of the small picture changes nothing about the big one: the collected detail stays (each target takes its size when it is written the next time)
  }
  cut() { this.fresh = 0; }

  // before the 3D picture: shift the camera by a part of a pixel. Everything else in the game sees the camera without the shift (after() takes it back)
  before(camera) {
    const P = camera.projectionMatrix.elements, n = this.length; this.n = (this.n + 1) % n; this.jx = halton(this.n + 1, 2) - 0.5; this.jy = halton(this.n + 1, 3) - 0.5; if (this.still) this.jx = this.jy = 0;
    this.p8 = P[8]; this.p9 = P[9]; P[8] -= (2 * this.jx) / this.w; P[9] -= (2 * this.jy) / this.h; camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
  }
  after(camera) { const P = camera.projectionMatrix.elements; P[8] = this.p8; P[9] = this.p9; camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert(); }

  pass(material, target, boxes) { this.mesh.material = material; this.boxes.visible = !!boxes; this.renderer.setRenderTarget(target); this.renderer.render(this.scene, this.camera); }
  // small: the finished picture of the 3D scene, depth: its depth, camera without the shift
  render(small, depth, camera) {
    const U = this.U, C = camera.matrixWorld.elements, V = camera.matrixWorldInverse.elements, P = camera.projectionMatrix.elements, now = this.at ^ 1, was = this.at, H = this.his[was], O = this.his[now], A = this.mov[was], B = this.mov[now];
    if (B.width !== this.w || B.height !== this.h) B.setSize(this.w, this.h); if (O.width !== this.ow || O.height !== this.oh) O.setSize(this.ow, this.oh);
    // another place, another camera: nothing of the old picture is of use
    const b = this.back, jump = Math.hypot(C[12] - b[12], C[13] - b[13], C[14] - b[14]), turn = C[8] * b[8] + C[9] * b[9] + C[10] * b[10], zoom = this.proj[5] / P[5]; if (!(jump < 14) || turn < 0.75 || !(zoom > 0.75 && zoom < 1.33)) this.cut();
    const M = U.uM.value.fromArray(this.view).multiply(inv.fromArray(C)); last.fromArray(this.proj).multiply(M); M.copy(last); // this camera -> world -> last camera -> last screen
    U.uIn.value.set(this.w, this.h, 1 / this.w, 1 / this.h); U.uOut.value.set(this.ow, this.oh, 1 / this.ow, 1 / this.oh); U.uUp.value.set(this.ow / this.w, this.oh / this.h); U.uHis.value.set(H.width, H.height, 1 / H.width, 1 / H.height); U.uJit.value.set(this.jx, this.jy);
    U.uP.value.set(1 / P[0], 1 / P[5], P[8] - (2 * this.jx) / this.w, P[9] - (2 * this.jy) / this.h); U.uProj.value.set(P[0], P[5], P[8] - (2 * this.jx) / this.w, P[9] - (2 * this.jy) / this.h); const n = camera.near, f = camera.far; U.uZ.value.set(n * f, f, f - n);
    U.uOld.value.set(A.width, A.height, this.ox || 0, this.oy || 0); U.uFresh.value = this.fresh ? 1 : 0; U.uSeed.value = (this.n * 37.7 + 11) % 331; U.tDepth.value = depth; U.tOld.value = A.texture; U.tIn.value = small;
    this.now = C; this.movers.write(this.fresh ? this : null, V); this.pass(this.move, B, this.movers.n > 0 || !this.fresh); // (boxes also in the first picture: their shader is made then and not in the middle of play)
    this.pass(this.stat, this.range); U.tMov.value = B.texture; U.tMid.value = this.range.texture; U.tHis.value = H.texture;
    this.pass(this.join, O); this.at = now; this.fresh++; this.ox = this.jx; this.oy = this.jy;
    this.view.set(V); this.proj.set(P); this.back.set(C); this.movers.keep();
  }
  // the last step, to the canvas (also asked for on its own by features/curtain.js)
  finish(target = null) { const F = this.fin.uniforms; F.uSharp.value = this.sharp; F.tIn.value = this.out.texture; this.pass(this.fin, target); }
  dispose() { for (const m of [this.move, this.box, this.stat, this.join, this.fin]) m.dispose(); for (const t of [...this.mov, this.range, ...this.his]) t.dispose(); this.movers.geometry.dispose(); }
}
