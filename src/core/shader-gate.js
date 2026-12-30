// A shader that is still being compiled must never freeze a frame. Stock three.js uses every program the moment an object needs it, and the
// browser then stands still until the graphics driver is done (seconds, on some Macs a minute for a whole scene). The patched renderer (see
// vite.config.js) asks here first. This file must not import three or game modules: three.js itself imports it.
//   off   stock behaviour: wait for the driver (picture tests)
//   dry   loading: start every program the picture needs, draw nothing
//   once  loading: draw each finished program one time, a few per frame (drivers do the last part of their work at the first draw)
//   live  play: draw what is ready; what is not is left out, or keeps its old look, for the few frames until it is
export const gate = { mode: 'off', slow: false, left: 1e9, perFrame: 2, until: 0, free: 0, held: 0, waiting: 0, frame: 0, suns: 0, mip: 0, px: 0.001, started: new Set(), seen: new Set() };
export function setGate(mode) { gate.mode = mode; gate.slow = mode === 'dry' || mode === 'once'; }
export function gateFrame() { gate.left = gate.perFrame; gate.waiting = gate.held = 0; gate.frame++; }

const now = () => performance.now();
function ready(p) {
  if (p.hwAsk === gate.frame) return false; // already asked in this frame
  p.hwAsk = gate.frame; p.hwT0 ||= now();
  return p.isReady() || now() - p.hwT0 > 20000; // a driver that never reports back: use the program anyway
}
// what kind of mesh a program was made for: an old program can only stand in for the same kind, and not when it wants more shadow lights (gate.suns)
// than there are now (from High to Low): three.js would throw at every picture until all shaders are ready
const kind = (o) => (o.isInstancedMesh ? 1 + (o.instanceColor ? 2 : 0) + (o.morphTexture ? 4 : 0) : 0) + (o.isSkinnedMesh ? 8 : 0) + (o.isBatchedMesh ? 16 : 0) + (o.geometry && o.geometry.morphAttributes.position ? 32 : 0);

// dry run: a material without any program yet has to wait for the next slice when this one is used up
export function hwHold(props) { if (gate.mode !== 'dry' || props.currentProgram !== undefined || now() < gate.until) return false; if (gate.free > 0) { gate.free--; return false; } gate.held++; return true; }
// a replacement that was still compiling has become ready
export function hwDue(props) { const n = props.hwNext; if (!n) return false; if (gate.mode === 'live' && (gate.left < 1 || !ready(n))) return false; props.hwNext = null; n.hwAsk = -1; return true; }

export function hwGate(program, old, props, material, object, scene) {
  const mode = gate.mode;
  if (mode === 'dry') { gate.started.add(program); gate.seen.add(material); return null; }
  if (mode === 'off') { program.hwDrawn = 1; program.hwSuns = gate.suns; return program; }
  if (scene.hwGate !== true && material.isMeshDepthMaterial !== true) { program.hwDrawn = 1; return program; } // full-screen passes always draw
  if (mode === 'once' && program.hwDrawn === 1) return null;
  if (gate.left > 0 && ready(program)) { gate.left--; program.hwDrawn = 1; program.hwKind = kind(object); program.hwSuns = gate.suns; return program; }
  gate.waiting++;
  if (old && old !== program && old.hwDrawn === 1 && old.program !== undefined && old.hwKind === kind(object) && !(old.hwSuns > gate.suns)) { props.currentProgram = old; props.uniformsList = null; props.hwNext = program; return old; }
  return null;
}

// Flags that change nothing in the code of unlit and depth-only shaders, but made three.js compile the same shader again and again
export function hwSame(p, m) {
  const basic = m.isMeshBasicMaterial === true, depth = m.isMeshDepthMaterial === true; if (!basic && !depth) return p;
  p.numDirLights = p.numPointLights = p.numSpotLights = p.numHemiLights = p.numSunLights = p.numDirLightShadows = p.numPointLightShadows = p.numSpotLightShadows = p.numSunLightShadows = 0; p.shadowMapEnabled = false;
  if (!p.envMap && !p.skinning) p.vertexNormals = p.doubleSided = p.flipSided = false;
  if (basic && !p.map && !p.alphaMap && !p.vertexAlphas && m.opacity === 1) p.opaque = false;
  if (depth) { p.doubleSided = p.flipSided = false; if (!p.alphaTest && !p.alphaMap) p.map = p.mapUv = false; }
  return p;
}
