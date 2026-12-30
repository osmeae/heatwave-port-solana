import * as THREE from 'three';
import { Effect, EffectAttribute } from 'postprocessing';

// Air. Exponential haze that thins out with height, a thin layer of mist over the sea, and full haze before the world ends. Its colour is that
// of the sky just above the horizon on the same side (one strip of 64 colours the sky keeps up to date), so far things melt into the sky.
// Runs after ambient occlusion and before tone mapping; the sky itself is left alone.
export class FogEffect extends Effect {
  constructor() {
    super('FogEffect', `
uniform float uNear; uniform float uFar; uniform vec2 uP; uniform mat4 uCamWorld; uniform vec3 uCamPos; uniform sampler2D uHz;
uniform vec3 uSunDir; uniform vec3 uSunColor; uniform float uDensity; uniform float uFalloff; uniform float uSun; uniform float uMist; uniform float uWater; uniform float uWaterY; uniform vec3 uWaterCol; uniform float uWaterT;
float net(vec2 p){ float v = 0.0; mat2 m = mat2(0.8, 0.6, -0.6, 0.8); for (int i = 0; i < 3; i++) { p = m * p * 1.35 + vec2(uWaterT * 0.35, uWaterT * -0.27); v += abs(sin(p.x + 1.4 * sin(p.y * 1.2 + uWaterT * 0.8))); } v = 1.0 - v / 3.0; return v * v * v; } // light that waves focus: on the sea bed and on the surface seen from below
float layer(float y0, float dy, float L, float d, float k){ float a = dy * k; return d * exp(-k * y0) * (abs(a) > 1e-5 ? (1.0 - exp(-a * L)) / a : L); }
bool broken(vec3 c){ uvec3 q = floatBitsToUint(c) & 0x7fffffffu; uint a = max(q.r, max(q.g, q.b)); return a >= 0x7f800000u || a == 0u; }
void mainImage(const in vec4 inputColor0, const in vec2 uv, const in float depth, out vec4 outputColor){
  vec4 inputColor = inputColor0;
  // A broken or empty pixel takes the colour of its neighbours. Asked of the bits: isnan() may be left out by graphics chips
  if (broken(inputColor.rgb)) { vec3 s = vec3(0.0); float n = 0.0; ivec2 q = ivec2(uv * vec2(textureSize(inputBuffer, 0))), m = textureSize(inputBuffer, 0) - 1; for (int i = 0; i < 4; i++) { ivec2 d = i == 0 ? ivec2(1, 0) : i == 1 ? ivec2(-1, 0) : i == 2 ? ivec2(0, 1) : ivec2(0, -1); vec3 c = texelFetch(inputBuffer, clamp(q + d, ivec2(0), m), 0).rgb; if (!broken(c)) { s += min(c, vec3(4.0)); n += 1.0; } } inputColor.rgb = s / max(n, 1.0); }
  inputColor.rgb = min(inputColor.rgb, vec3(48.0));
  if (depth >= 1.0 && uWater < 0.5) { outputColor = inputColor; return; }
  float viewZ = (uNear * uFar) / ((uFar - uNear) * depth - uFar);
  vec2 ndc = uv * 2.0 - 1.0;
  vec3 vp = vec3(ndc.x * -viewZ / uP.x, ndc.y * -viewZ / uP.y, viewZ);
  vec3 rd = (uCamWorld * vec4(vp, 0.0)).xyz; float L = length(rd); rd /= max(L, 1e-4);
  if (uWater > 0.5) { // the camera is under the surface: water swallows red first, then everything; upwards the bright, moving surface
    float under = max(uWaterY - uCamPos.y, 0.02), out1 = rd.y > 0.002 ? under / rd.y : 1e5, Lw = min(depth >= 1.0 ? 1e4 : L, out1), bright = 0.25 + 0.75 * exp(-under * 0.07); vec3 c = inputColor.rgb, at = uCamPos + rd * Lw;
    float far = exp(-Lw * 0.045), sun = pow(max(dot(rd, normalize(uSunDir + vec3(0.0, 0.6, 0.0))), 0.0), 6.0);
    if (out1 < L || depth >= 1.0) c = uWaterCol * (1.5 + 3.2 * net(at.xz * 0.55) * far + 2.2 * sun); else c *= 1.0 + 1.7 * net(at.xz * 0.9) * far * exp(-max(uWaterY - at.y, 0.0) * 0.12);
    c *= exp(-Lw * vec3(0.13, 0.03, 0.022)); vec3 fc = uWaterCol * (0.42 + 0.85 * smoothstep(-0.7, 0.8, rd.y) + 1.1 * sun) * bright; outputColor = vec4(mix(c, fc, 1.0 - exp(-Lw * 0.052)), inputColor.a); return;
  }
  float y0 = max(uCamPos.y, 0.0), t = layer(y0, rd.y, L, uDensity, uFalloff);
  if (uMist > 0.0) { float x = uCamPos.x + rd.x * L * 0.6; t += layer(y0, rd.y, L, uMist, 0.07) * smoothstep(440.0, 760.0, x); }
  float f = 1.0 - exp(-max(t, 0.0)); f = max(f, smoothstep(0.5, 0.97, L / uFar)); // nothing ever ends in a hard edge
  vec3 fc = texture2D(uHz, vec2(atan(rd.z, rd.x) * 0.15915494 + 0.5, 0.5)).rgb + uSunColor * (pow(max(dot(rd, uSunDir), 0.0), 9.0) * uSun);
  outputColor = vec4(mix(inputColor.rgb, fc, f), inputColor.a);
}`, {
      attributes: EffectAttribute.DEPTH,
      uniforms: new Map([
        ['uNear', new THREE.Uniform(0.3)], ['uFar', new THREE.Uniform(4500)], ['uP', new THREE.Uniform(new THREE.Vector2(1, 1))], ['uCamWorld', new THREE.Uniform(new THREE.Matrix4())], ['uCamPos', new THREE.Uniform(new THREE.Vector3())], ['uHz', new THREE.Uniform(null)],
        ['uSunDir', new THREE.Uniform(new THREE.Vector3(0, 1, 0))], ['uSunColor', new THREE.Uniform(new THREE.Color(1, 0.8, 0.6))], ['uDensity', new THREE.Uniform(0.0003)], ['uFalloff', new THREE.Uniform(0.0065)], ['uSun', new THREE.Uniform(0.4)], ['uMist', new THREE.Uniform(0)], ['uWater', new THREE.Uniform(0)], ['uWaterY', new THREE.Uniform(0)], ['uWaterCol', new THREE.Uniform(new THREE.Color(0.02, 0.2, 0.24))], ['uWaterT', new THREE.Uniform(0)],
      ]),
    });
  }
  sync(camera, sky) {
    const u = this.uniforms, P = camera.projectionMatrix.elements;
    u.get('uNear').value = camera.near; u.get('uFar').value = camera.far; u.get('uP').value.set(P[0], P[5]); u.get('uCamWorld').value.copy(camera.matrixWorld); u.get('uCamPos').value.setFromMatrixPosition(camera.matrixWorld);
    if (sky) { u.get('uHz').value = sky.horizon; u.get('uSunDir').value.copy(sky.sunDir); u.get('uSunColor').value.copy(sky.sunColor).multiplyScalar(sky.lum * Math.min(1, sky.sunIntensity / 4)); }
  }
}
