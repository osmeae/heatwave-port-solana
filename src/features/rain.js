// A light shower now and then: the sky closes, drops fall around the camera (one draw call), roads and pavements get dark and shiny, puddles
// stand for a while and dry. What is under a roof stays dry: the town light map knows how high every roof is. Not on Low and not on phones.
// The wet look itself is part of the shared shader (WET in world/citylight.js); here is only the weather. HWX.rain.now(seconds) starts one.
import * as THREE from 'three';
import { HWX } from '../core/hooks.js';
import { hwPlain } from '../core/vendor-hooks.js';
import { TOP_MAX } from '../world/citylight-bake.js';

const FIRST = 260, GAP = [420, 1100], LAST = [70, 120]; // seconds of play: until the first shower, between showers, how long one lasts
const R = (HWX.rain = { level: 0, wet: 0, left: 0, wait: FIRST, t: 0, now(sec = 90) { R.left = sec; }, stop() { R.left = 0; R.wait = GAP[0]; } });
let drops = null, sound = null;
const off = (g) => g.engine.qualityName === 'low' || hwPlain(), rnd = (a) => a[0] + Math.random() * (a[1] - a[0]);

function build(g) {
  const N = g.engine.qualityName === 'medium' ? 1300 : 2200, p = new Float32Array(N * 6), e = new Float32Array(N * 2);
  for (let i = 0; i < N; i++) { const x = Math.random(), y = Math.random(), z = Math.random(); p.set([x, y, z, x, y, z], i * 6); e[i * 2 + 1] = 1; }
  const G = new THREE.BufferGeometry(); G.setAttribute('position', new THREE.BufferAttribute(p, 3)); G.setAttribute('tail', new THREE.BufferAttribute(e, 1)); const u = g.world.light.u;
  const M = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { clMap: u.clMap, clBox: u.clBox, uT: { value: 0 }, uLevel: { value: 0 }, uC: { value: new THREE.Color() }, uAt: { value: new THREE.Vector3() } },
    vertexShader: `uniform highp sampler2DArray clMap; uniform vec4 clBox; uniform float uT; uniform float uLevel; uniform vec3 uAt; attribute float tail; varying float vA;
void main(){ vec3 box = vec3(30.0, 16.0, 30.0), v = vec3(0.9 + 0.5 * position.z, -8.4 - 1.6 * position.x, 0.5); vec3 q = position * box + v * uT, c = uAt - box * vec3(0.5, 0.42, 0.5); vec3 w = c + mod(q - c, box);
  float d = distance(w, cameraPosition), top = texture(clMap, vec3((w.xz - clBox.xy) * clBox.zw, 2.0)).a; vA = step(position.y, uLevel) * smoothstep(0.6, 2.2, d) * (1.0 - smoothstep(9.0, 15.0, d)) * (1.0 - 0.75 * tail);
  w += v * tail * 0.045; if (w.y < top * top * ${TOP_MAX}.0 + 0.05) vA = 0.0; gl_Position = vA <= 0.0 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * viewMatrix * vec4(w, 1.0); }`,
    fragmentShader: 'uniform vec3 uC; varying float vA; void main(){ gl_FragColor = vec4(uC, vA * 0.34); }' });
  drops = new THREE.LineSegments(G, M); drops.name = 'hwRain'; drops.frustumCulled = false; drops.renderOrder = 8; drops.userData.treatAsOpaque = true; drops.visible = false; g.engine.scene.add(drops);
}
// steady hiss of rain: filtered noise, only while the game has its own sound running
function hiss(g, v) {
  const A = g.audio, C = A && A.ctx; if (!C || A.city || !(v > 0.001 || sound)) return; // audio/city.js plays the rain (it reads HWX.rain.level)
  if (!sound) { const n = C.sampleRate * 2, b = C.createBuffer(1, n, C.sampleRate), d = b.getChannelData(0); for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1; const s = C.createBufferSource(), f = C.createBiquadFilter(), k = C.createGain(); s.buffer = b; s.loop = true; f.type = 'bandpass'; f.frequency.value = 2600; f.Q.value = 0.35; k.gain.value = 0; s.connect(f); f.connect(k); k.connect(A.amb || A.sfx || A.master || C.destination); s.start(); sound = { k, f }; }
  sound.k.gain.setTargetAtTime(v, C.currentTime, 0.5);
}

HWX.tick.push((g, dt) => {
  const W = g.world, L = W && W.light; if (!L) return; const quiet = off(g);
  if (!quiet && g.state === 'play' && R.left <= 0 && (R.wait -= dt) <= 0) { R.left = rnd(LAST); R.wait = rnd(GAP); }
  if (R.left > 0) R.left -= dt; const want = !quiet && R.left > 0 ? 1 : 0; R.t += dt;
  R.level += Math.sign(want - R.level) * Math.min(Math.abs(want - R.level), dt / (want ? 14 : 20)); // clouds close within a quarter of a minute
  const fall = Math.max(0, (R.level - 0.45) / 0.55); R.wet = quiet ? 0 : Math.max(0, Math.min(1, R.wet + (fall > 0 ? dt * (fall / 26) : -dt / 150)));
  g.sky.weather = R.level * 0.94; const u = L.u.clWet.value; u.set(R.wet, 0.98 - 0.42 * Math.min(1, R.wet * 1.2), R.t % 1000, fall);
  if (fall > 0.02 && !drops) build(g); if (drops) {
    drops.visible = fall > 0.02; const D = drops.material.uniforms, m = g.sky.mean, n = g.sky.lamps; D.uT.value = R.t % 600; D.uLevel.value = fall; D.uAt.value.copy(g.engine.camera.position); D.uC.value.setRGB(m.r * 1.5 + 0.16 * n, m.g * 1.5 + 0.13 * n, m.b * 1.5 + 0.1 * n);
  }
  hiss(g, fall * (HWX.interiors && HWX.interiors.k > 0.5 ? 0.012 : 0.05));
});
