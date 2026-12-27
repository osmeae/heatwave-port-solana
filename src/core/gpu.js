// Handing the picture to the graphics card in small pieces: vertex data, textures and shader programs. Done in one go this is the longest
// freeze of the whole start, because the browser stands still until the driver has swallowed everything.
import { pause, nap, tidySoon } from './boot.js';

// the next drawn frame; hidden tabs draw none, so a timer helps out
export const nextFrame = () => new Promise((r) => { let t = 0; const id = requestAnimationFrame(() => { clearTimeout(t); r(); }); t = setTimeout(() => { cancelAnimationFrame(id); r(); }, 120); });

// resolves when the graphics card has caught up with everything sent so far (or after ms at the latest)
export async function caughtUp(renderer, ms = 3000) {
  const gl = renderer.getContext(); let f = null; try { f = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); gl.flush(); } catch { /* lost context */ }
  if (!f) return; const end = performance.now() + ms;
  for (let k = 0; performance.now() < end; k++) { await (k < 3 ? pause() : nap(4)); if (gl.isContextLost() || gl.getSyncParameter(f, gl.SYNC_STATUS) === gl.SIGNALED) break; }
  gl.deleteSync(f);
}

const MAPS = ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'emissiveMap', 'alphaMap', 'bumpMap', 'lightMap', 'clearcoatNormalMap', 'transmissionMap'];
// every texture a material uses: its own maps and those its shader was given by hand
export function texturesOf(material, renderer, out = new Set()) {
  const add = (t) => { if (t && t.isTexture && !t.isRenderTargetTexture && t.image && !t.isVideoTexture) out.add(t); };
  for (const k of MAPS) add(material[k]);
  const u = (renderer ? renderer.properties.get(material).uniforms : null) || material.uniforms; if (u) for (const k in u) if (u[k]) add(u[k].value);
  return out;
}
const bytesOf = (t) => { const i = t.image || {}; return (i.width || 1) * (i.height || 1) * 5.3; };

// uploads textures one after the other; MB per slice, then the card gets time to catch up. on(done, all) reports progress
export async function uploadTextures(renderer, textures, { mb = 24, on, stop, gentle } = {}) {
  const list = [...textures].filter((t) => { const p = renderer.properties.get(t); return p.__version !== t.version && !(t.source && t.source.hwR); }); let sum = 0, k = 0, last = null;
  list.sort((a, b) => (a.source.id || 0) - (b.source.id || 0));
  for (const t of list) {
    if (stop && stop()) return; try { renderer.initTexture(t); } catch (x) { console.warn('[game] texture upload', x); } k++; if (renderer.hwTight) await renderer.hwTight(t); // phones pack it at once
    if (t.source !== last) sum += bytesOf(t); last = t.source;
    if (sum > mb * 1e6) { sum = 0; if (on) on(k, list.length); await caughtUp(renderer); if (gentle) await nextFrame(); else tidySoon(); }
  }
  if (on) on(1, 1);
}

// vertex buffers of a list of meshes, a few MB per slice
export async function uploadMeshes(renderer, meshes, { mb = 12, on, gentle } = {}) {
  if (!renderer.hwObjects) return; let sum = 0, k = 0, free = false; const gl = renderer.getContext(), done = new Set();
  for (const o of meshes) {
    k++; const g = o.geometry; if (!g || done.has(g) && !o.isInstancedMesh) continue;
    // An index buffer is part of whichever vertex array is bound right now. Without letting go of the last drawn mesh first, that mesh would
    // keep this index buffer for good (it turned the sky light black: the last thing drawn was the box that computes it).
    if (!free) { renderer.resetState(); free = true; }
    if (!done.has(g)) { for (const a in g.attributes) sum += (g.attributes[a].array || []).byteLength || 0; if (g.index) sum += g.index.array.byteLength; }
    try { renderer.hwObjects.update(o); if (g.index && !done.has(g)) renderer.hwAttributes.update(g.index, gl.ELEMENT_ARRAY_BUFFER); } catch (x) { console.warn('[game] mesh upload', x); }
    done.add(g);
    if (o.isInstancedMesh) sum += o.instanceMatrix.array.byteLength;
    if (sum > mb * 1e6) { sum = 0; if (on) on(k, meshes.length); await caughtUp(renderer); if (gentle) await nextFrame(); else tidySoon(); free = false; }
  }
}
