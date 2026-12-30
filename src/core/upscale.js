// Brings the finished picture to the size of the screen. The town is drawn at 55-100% of the screen's size (core/tuner.js decides); an ordinary
// stretch would blur it, so edges are followed instead: EASU finds the direction of every edge and rebuilds it smoothly, RCAS sharpens what is
// left without halos. Both are ported to WebGL from AMD FidelityFX Super Resolution 1.0 (MIT licence, see THIRD_PARTY_NOTICES.txt).
// Film grain and the noise that hides 8 bit steps are added here, at screen size, so they stay fine whatever the inner size is.
// Colours come in as square roots ("gamma 2.0"): that is what the eye sees as even steps, and it saves half of the buffers' memory.
import * as THREE from 'three';

export const VERT = `in vec3 position; void main() { gl_Position = vec4(position, 1.0); }`;
const HEAD = `precision highp float; precision highp int; precision highp sampler2D;
uniform sampler2D tIn; uniform ivec2 uMax; uniform float time; uniform float grain; uniform float uSharp; out vec4 o;
vec3 px(ivec2 p) { return texelFetch(tIn, clamp(p, ivec2(0), uMax), 0).rgb; }
float h12(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
vec3 finish(vec3 g) {
  vec2 p = gl_FragCoord.xy + fract(time * 17.0) * 113.0; float n = h12(p); g = max(g + (n - 0.5) * grain * 0.9, 0.0);
  vec3 c = g * g, s = mix(1.055 * pow(max(g, 1e-4), vec3(0.8333333)) - 0.055, 12.92 * c, vec3(lessThan(c, vec3(0.0031308))));
  return s + (n + h12(p.yx + 47.0) - 1.0) / 255.0;
}`;

const EASU = `uniform vec4 uCon; // inner size / screen size, and half of it minus half a pixel
void tap(inout vec3 aC, inout float aW, vec2 off, vec2 dir, vec2 len, float lob, float clp, vec3 c) {
  vec2 v = vec2(off.x * dir.x + off.y * dir.y, off.y * dir.x - off.x * dir.y) * len; float d2 = min(dot(v, v), clp), b = 0.4 * d2 - 1.0, a = lob * d2 - 1.0;
  float w = (1.5625 * b * b - 0.5625) * a * a; aC += c * w; aW += w;
}
void turn(inout vec2 dir, inout float len, float w, float a, float b, float c, float d, float e) { //  a above, e below, b left, d right of c
  float dx = d - b, dy = e - a, lx = clamp(abs(dx) / max(max(abs(d - c), abs(c - b)), 1e-5), 0.0, 1.0), ly = clamp(abs(dy) / max(max(abs(e - c), abs(c - a)), 1e-5), 0.0, 1.0);
  dir += vec2(dx, dy) * w; len += (lx * lx + ly * ly) * w;
}
float lum(vec3 c) { return c.g + 0.5 * (c.r + c.b); }
vec3 easu() {
  vec2 pp = floor(gl_FragCoord.xy) * uCon.xy + uCon.zw, fp = floor(pp); pp -= fp; ivec2 q = ivec2(fp);
  //    b c
  //  e f g h
  //  i j k l
  //    n o
  vec3 f = px(q), g = px(q + ivec2(1, 0)), j = px(q + ivec2(0, 1)), k = px(q + ivec2(1, 1));
  vec3 b = px(q + ivec2(0, -1)), c = px(q + ivec2(1, -1)), e = px(q + ivec2(-1, 0)), h = px(q + ivec2(2, 0)), i = px(q + ivec2(-1, 1)), l = px(q + ivec2(2, 1)), n = px(q + ivec2(0, 2)), m = px(q + ivec2(1, 2));
  float bL = lum(b), cL = lum(c), eL = lum(e), fL = lum(f), gL = lum(g), hL = lum(h), iL = lum(i), jL = lum(j), kL = lum(k), lL = lum(l), nL = lum(n), oL = lum(m);
  vec2 dir = vec2(0.0), r = 1.0 - pp; float len = 0.0;
  turn(dir, len, r.x * r.y, bL, eL, fL, gL, jL); turn(dir, len, pp.x * r.y, cL, fL, gL, hL, kL); turn(dir, len, r.x * pp.y, fL, iL, jL, kL, nL); turn(dir, len, pp.x * pp.y, gL, jL, kL, lL, oL);
  float d2 = dot(dir, dir); dir = d2 < 1.0 / 32768.0 ? vec2(1.0, 0.0) : dir * inversesqrt(d2); len *= 0.5; len *= len;
  float stretch = 1.0 / max(abs(dir.x), abs(dir.y)); vec2 len2 = vec2(1.0 + (stretch - 1.0) * len, 1.0 - 0.5 * len); float lob = 0.5 - 0.29 * len, clp = 1.0 / lob;
  vec3 lo = min(min(f, g), min(j, k)), hi = max(max(f, g), max(j, k)), aC = vec3(0.0); float aW = 0.0;
  tap(aC, aW, vec2(0.0, -1.0) - pp, dir, len2, lob, clp, b); tap(aC, aW, vec2(1.0, -1.0) - pp, dir, len2, lob, clp, c); tap(aC, aW, vec2(-1.0, 1.0) - pp, dir, len2, lob, clp, i); tap(aC, aW, vec2(0.0, 1.0) - pp, dir, len2, lob, clp, j);
  tap(aC, aW, -pp, dir, len2, lob, clp, f); tap(aC, aW, vec2(-1.0, 0.0) - pp, dir, len2, lob, clp, e); tap(aC, aW, vec2(1.0, 1.0) - pp, dir, len2, lob, clp, k); tap(aC, aW, vec2(2.0, 1.0) - pp, dir, len2, lob, clp, l);
  tap(aC, aW, vec2(2.0, 0.0) - pp, dir, len2, lob, clp, h); tap(aC, aW, vec2(1.0, 0.0) - pp, dir, len2, lob, clp, g); tap(aC, aW, vec2(1.0, 2.0) - pp, dir, len2, lob, clp, m); tap(aC, aW, vec2(0.0, 2.0) - pp, dir, len2, lob, clp, n);
  return min(hi, max(lo, aC / aW));
}`;

const RCAS = `vec3 rcas() {
  ivec2 p = ivec2(gl_FragCoord.xy); vec3 e = px(p), b = px(p + ivec2(0, -1)), d = px(p + ivec2(-1, 0)), f = px(p + ivec2(1, 0)), h = px(p + ivec2(0, 1));
  float bL = b.g + 0.5 * (b.r + b.b), dL = d.g + 0.5 * (d.r + d.b), eL = e.g + 0.5 * (e.r + e.b), fL = f.g + 0.5 * (f.r + f.b), hL = h.g + 0.5 * (h.r + h.b);
  float nz = abs(0.25 * (bL + dL + fL + hL) - eL) / max(max(max(bL, dL), max(eL, max(fL, hL))) - min(min(bL, dL), min(eL, min(fL, hL))), 1e-4); // a lone speck is noise, not detail
  vec3 mn = min(min(b, d), min(f, h)), mx = max(max(b, d), max(f, h)), lo = min(mn, e) / max(4.0 * mx, 1e-4), hi = (1.0 - max(mx, e)) / min(4.0 * mn - 4.0, -1e-4), l3 = max(-lo, hi);
  float lobe = max(-0.1875, min(max(l3.r, max(l3.g, l3.b)), 0.0)) * uSharp * (1.0 - 0.5 * clamp(nz, 0.0, 1.0));
  return (lobe * (b + d + f + h) + e) / (4.0 * lobe + 1.0);
}`;

export const tri = new THREE.BufferGeometry(); tri.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3)); tri.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e9);
// RGB with 10 bits each: four bytes a pixel like ordinary pictures, but no visible steps in dark skies
export function tenBit(name) { const t = new THREE.WebGLRenderTarget(1, 1, { depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false }); t.texture.internalFormat = 'RGB10_A2'; t.texture.type = 'UNSIGNED_INT_2_10_10_10_REV'; t.texture.name = name; return t; }

export class ScreenPass {
  // grade: the grading effect, whose clock and grain are used; lean: phones and Low get the picture and the finish in a single pass
  constructor(renderer, grade, lean) {
    this.renderer = renderer; this.lean = lean; this.sharp = 0.5; this.warm = false; const U = grade.uniforms, u = () => ({ tIn: { value: null }, uMax: { value: new THREE.Vector2() }, uCon: { value: new THREE.Vector4() }, uSharp: { value: 0.5 }, time: U.get('time'), grain: U.get('grain') });
    const make = (name, body) => { const m = new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: u(), vertexShader: VERT, fragmentShader: HEAD + '\n' + body, depthTest: false, depthWrite: false, blending: THREE.NoBlending }); m.name = name; m.toneMapped = false; return m; };
    this.up = make('upscale', EASU + (lean ? '\nvoid main() { o = vec4(finish(easu()), 1.0); }' : '\nvoid main() { o = vec4(easu(), 1.0); }'));
    this.fin = make('sharpen', RCAS + '\nvoid main() { o = vec4(finish(rcas()), 1.0); }');
    this.big = lean ? null : tenBit('Upscaled'); this.mesh = new THREE.Mesh(tri, this.fin); this.mesh.frustumCulled = false; this.scene = new THREE.Scene(); this.scene.add(this.mesh); this.scene.matrixWorldAutoUpdate = false; this.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); this.camera.matrixWorldAutoUpdate = false;
  }
  setSize(iw, ih, ow, oh) {
    this.scaled = iw !== ow || ih !== oh; const kx = iw / ow, ky = ih / oh; this.up.uniforms.uCon.value.set(kx, ky, 0.5 * kx - 0.5, 0.5 * ky - 0.5); this.up.uniforms.uMax.value.set(iw - 1, ih - 1); this.fin.uniforms.uMax.value.set(ow - 1, oh - 1);
    if (this.big) this.big.setSize(this.scaled ? ow : 1, this.scaled ? oh : 1); // nothing is kept for a step that is not used
  }
  draw(material, input, target) { material.uniforms.tIn.value = input.texture; this.mesh.material = material; this.renderer.setRenderTarget(target); this.renderer.render(this.scene, this.camera); }
  render(input) {
    this.fin.uniforms.uSharp.value = this.sharp;
    if (this.scaled || this.warm) { if (this.lean) return this.draw(this.up, input, null); this.draw(this.up, input, this.big); input = this.big; }
    this.draw(this.fin, input, null);
  }
  dispose() { this.up.dispose(); this.fin.dispose(); if (this.big) this.big.dispose(); }
}
