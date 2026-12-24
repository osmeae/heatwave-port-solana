import * as THREE from 'three';
import { Effect, EffectAttribute } from 'postprocessing';

// Air. Exponential haze that thins out with height, a thin layer of mist over the sea, and full haze before the world ends. Its colour is that
// of the sky just above the horizon on the same side (one strip of 64 colours the sky keeps up to date), so far things melt into the sky.
// Runs after ambient occlusion and before tone mapping; the sky itself is left alone.
export class FogEffect extends Effect {
  constructor() {
    super('FogEffect', `
uniform float uNear; uniform float uFar; uniform vec2 uP; uniform mat4 uCamWorld; uniform vec3 uCamPos; uniform sampler2D uHz;
uniform vec3 uSunDir; uniform vec3 uSunColor; uniform float uDensity; uniform float uFalloff; uniform float uSun; uniform float uMist;
float layer(float y0, float dy, float L, float d, float k){ float a = dy * k; return d * exp(-k * y0) * (abs(a) > 1e-5 ? (1.0 - exp(-a * L)) / a : L); }
void mainImage(const in vec4 inputColor0, const in vec2 uv, const in float depth, out vec4 outputColor){
  vec4 inputColor = inputColor0;
  // guard the HDR buffer: overflowed or NaN pixels (tiny mirror-like highlights) would otherwise turn black
  if (any(isnan(inputColor.rgb)) || any(isinf(inputColor.rgb))) inputColor.rgb = vec3(0.0);
  inputColor.rgb = min(inputColor.rgb, vec3(48.0));
  if (depth >= 1.0) { outputColor = inputColor; return; }
  float viewZ = (uNear * uFar) / ((uFar - uNear) * depth - uFar);
  vec2 ndc = uv * 2.0 - 1.0;
  vec3 vp = vec3(ndc.x * -viewZ / uP.x, ndc.y * -viewZ / uP.y, viewZ);
  vec3 rd = (uCamWorld * vec4(vp, 0.0)).xyz; float L = length(rd); rd /= max(L, 1e-4);
  float y0 = max(uCamPos.y, 0.0), t = layer(y0, rd.y, L, uDensity, uFalloff);
  if (uMist > 0.0) { float x = uCamPos.x + rd.x * L * 0.6; t += layer(y0, rd.y, L, uMist, 0.07) * smoothstep(440.0, 760.0, x); }
  float f = 1.0 - exp(-max(t, 0.0)); f = max(f, smoothstep(0.5, 0.97, L / uFar)); // nothing ever ends in a hard edge
  vec3 fc = texture2D(uHz, vec2(atan(rd.z, rd.x) * 0.15915494 + 0.5, 0.5)).rgb + uSunColor * (pow(max(dot(rd, uSunDir), 0.0), 9.0) * uSun);
  outputColor = vec4(mix(inputColor.rgb, fc, f), inputColor.a);
}`, {
      attributes: EffectAttribute.DEPTH,
      uniforms: new Map([
        ['uNear', new THREE.Uniform(0.3)], ['uFar', new THREE.Uniform(4500)], ['uP', new THREE.Uniform(new THREE.Vector2(1, 1))], ['uCamWorld', new THREE.Uniform(new THREE.Matrix4())], ['uCamPos', new THREE.Uniform(new THREE.Vector3())], ['uHz', new THREE.Uniform(null)],
        ['uSunDir', new THREE.Uniform(new THREE.Vector3(0, 1, 0))], ['uSunColor', new THREE.Uniform(new THREE.Color(1, 0.8, 0.6))], ['uDensity', new THREE.Uniform(0.0003)], ['uFalloff', new THREE.Uniform(0.0065)], ['uSun', new THREE.Uniform(0.4)], ['uMist', new THREE.Uniform(0)],
      ]),
    });
  }
  sync(camera, sky) {
    const u = this.uniforms, P = camera.projectionMatrix.elements;
    u.get('uNear').value = camera.near; u.get('uFar').value = camera.far; u.get('uP').value.set(P[0], P[5]); u.get('uCamWorld').value.copy(camera.matrixWorld); u.get('uCamPos').value.setFromMatrixPosition(camera.matrixWorld);
    if (sky) { u.get('uHz').value = sky.horizon; u.get('uSunDir').value.copy(sky.sunDir); u.get('uSunColor').value.copy(sky.sunColor).multiplyScalar(sky.lum * Math.min(1, sky.sunIntensity / 4)); }
  }
}
