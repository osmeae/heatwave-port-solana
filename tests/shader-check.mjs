// Checks the GLSL of our city materials without a browser or a graphics card: three.js runs on a pretend WebGL context that only records
// the final shader sources, and glslangValidator (if there is one) compiles them. Also counts texture units and varyings.
//   node tests/shader-check.mjs [path to glslangValidator] [out dir]
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { execFileSync } from 'node:child_process';
globalThis.window = globalThis; try { globalThis.navigator = { userAgent: 'node', maxTouchPoints: 0 }; } catch { /* newer node has one */ } globalThis.self = globalThis; globalThis.requestAnimationFrame = () => 0; globalThis.document = { createElementNS: () => ({ style: {}, addEventListener() {}, getContext: () => null }) }; globalThis.location = { search: '' };
const THREE = await import('three'), { CSM } = await import('three/examples/jsm/csm/CSM.js'), F = await import('../src/world/facade.js'); let G = {}; try { G = await import('../src/world/ground.js'); } catch (e) { if (!/ERR_MODULE_NOT_FOUND/.test(e.code)) throw e; }
const sources = [], CONST = { MAX_TEXTURE_IMAGE_UNITS: 0x8872, MAX_VERTEX_TEXTURE_IMAGE_UNITS: 0x8b4c, MAX_TEXTURE_SIZE: 0xd33, MAX_CUBE_MAP_TEXTURE_SIZE: 0x851c, MAX_VERTEX_ATTRIBS: 0x8869, MAX_VERTEX_UNIFORM_VECTORS: 0x8dfb, MAX_VARYING_VECTORS: 0x8dfc, MAX_FRAGMENT_UNIFORM_VECTORS: 0x8dfd, MAX_SAMPLES: 0x8d57, VERSION: 0x1f02, SHADING_LANGUAGE_VERSION: 0x8b8c, SCISSOR_BOX: 0xc10, VIEWPORT: 0xba2 };
const gl = new Proxy({ canvas: {}, drawingBufferWidth: 64, drawingBufferHeight: 64 }, { get(t, k) {
  if (k in t) return t[k]; if (/^[A-Z][A-Z0-9_]+$/.test(k)) return (t[k] = CONST[k] ?? 100000 + Object.keys(t).length);
  return (t[k] = { getParameter: (p) => p === CONST.VERSION ? 'WebGL 2.0' : p === CONST.SHADING_LANGUAGE_VERSION ? 'WebGL GLSL ES 3.00' : p === CONST.SCISSOR_BOX || p === CONST.VIEWPORT ? [0, 0, 64, 64] : 1024, getShaderPrecisionFormat: () => ({ precision: 23, rangeMin: 127, rangeMax: 127 }), getExtension: () => ({}), getSupportedExtensions: () => [], getContextAttributes: () => ({}), createShader: (type) => ({ type }), shaderSource: (s, src) => sources.push([s.type === t.VERTEX_SHADER ? 'vert' : 'frag', src]), getProgramParameter: (p, q) => (q === t.ACTIVE_UNIFORMS || q === t.ACTIVE_ATTRIBUTES ? 0 : true), getShaderParameter: () => true, getProgramInfoLog: () => '', getShaderInfoLog: () => '', isContextLost: () => false, getError: () => 0, checkFramebufferStatus: () => t.FRAMEBUFFER_COMPLETE }[k] || (() => ({})));
} });
const canvas = { width: 64, height: 64, style: {}, addEventListener() {}, removeEventListener() {}, getContext: () => gl, setAttribute() {} };
const R = new THREE.WebGLRenderer({ canvas, context: gl }); R.shadowMap.enabled = true; const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(58, 1, .3, 4500);
const env = new THREE.CubeTexture([{ width: 256, height: 256 }]); env.isPMREMTexture = true; env.image = [{ width: 256 }]; env.mipmaps = Array.from({ length: 9 }, () => ({ width: 256 })); Object.defineProperty(env, 'image', { value: Object.assign([1, 2, 3, 4, 5, 6].map(() => ({ width: 256, height: 256 })), { width: 256 }) }); scene.environment = env;
const csm = new CSM({ maxFar: 500, cascades: 4, parent: scene, camera, shadowMapSize: 1024 }); csm.fade = true; for (let i = 0; i < 10; i++) scene.add(new THREE.SpotLight());
const world = { engine: { qualityName: 'high' }, uniforms: { uTime: { value: 0 }, uNight: { value: 0 }, uDay: { value: 1 }, uHour: { value: 12 }, uNeon: { value: 1 } }, setupMaterial(m) { csm.setupMaterial(m); const h = m.onBeforeCompile, hooks = m.userData.hooks || []; m.onBeforeCompile = (sh, r) => { h.call(m, sh, r); for (const f of hooks) f(sh, r); }; } };
const tx = () => { const t = new THREE.Texture({ width: 4, height: 4 }); return t; }, geo = new THREE.PlaneGeometry(); for (const k of ['aFac', 'aFac2', 'aFac3', 'aRoad']) geo.setAttribute(k, new THREE.Float32BufferAttribute(new Float32Array(16), 4)); geo.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(12), 3)); geo.setAttribute('aGlow', new THREE.Float32BufferAttribute(new Float32Array(4), 1));
const cases = []; const facade = (q) => { world.engine.qualityName = q; return F.makeFacadeMaterial({ wallD: tx(), wallN: tx(), rooms: tx(), grime: tx() }, world); };
for (const q of ['high', 'low']) cases.push(['facade-' + q, () => facade(q), new THREE.Mesh(geo)]);
cases.push(['trim', () => { const m = F.weather(new THREE.MeshStandardMaterial({ vertexColors: true }), tx(), { key: 'v' }); world.setupMaterial(m); return m; }, new THREE.InstancedMesh(geo, undefined, 2)]);
for (const [n, f] of Object.entries(G.shaderCases ? G.shaderCases(THREE, tx, world) : {})) cases.push([n, f, new THREE.Mesh(geo)]);
const bin = process.argv[2] || 'glslangValidator', out = process.argv[3] || fs.mkdtempSync(path.join(os.tmpdir(), 'glsl-')); fs.mkdirSync(out, { recursive: true }); let bad = 0;
for (const [name, make, mesh] of cases) {
  mesh.material = make(); mesh.receiveShadow = true; scene.add(mesh); sources.length = 0; R.compile(scene, camera); scene.remove(mesh);
  for (let [k, src] of sources.slice(-2)) {
    src = src.replace(/\baverage\b/g, 'average_'); const f = path.join(out, `${name}.${k}`); fs.writeFileSync(f, src); let log = ''; try { execFileSync(bin, [f], { encoding: 'utf8' }); } catch (e) { log = e.stdout || String(e.message); }
    const lines = src.split('\n'), errs = log.split('\n').filter((l) => /ERROR/.test(l) && !/compilation errors|No code generated/.test(l)).slice(0, 8); if (errs.length) bad++;
    let pre = ''; try { pre = execFileSync(bin, ['-E', f], { encoding: 'utf8', maxBuffer: 1e8 }); } catch { /* old checker */ } let units = 0, vary = 0; for (const m of pre.matchAll(/uniform\s+(?:highp |lowp |mediump )?sampler\w+\s+\w+(?:\s*\[\s*(\d+)\s*\])?/g)) units += +(m[1] || 1); for (const m of pre.matchAll(/^\s*(?:flat |smooth )?(?:in|out)\s+(?:highp )?(vec[234]|float|mat3)\s+\w+(?:\s*\[\s*(\d+)\s*\])?\s*;/gm)) vary += +(m[2] || 1);
    console.log(name, k, errs.length ? 'ERRORS' : 'ok', k === 'frag' ? `${units} of 16 texture units` : `${vary} varyings`); for (const e of errs) { const n = +(e.match(/:(\d+):/) || [])[1]; console.log('  ' + e.slice(0, 200) + '\n     > ' + (lines[n - 1] || '').trim().slice(0, 260)); }
  }
}
process.exit(bad ? 1 : 0);
