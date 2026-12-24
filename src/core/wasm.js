// Rapier's machine code (3 MB) is its own .wasm file: the browser compiles it while it is still downloading. Three ways in, each with a time
// limit: compile while downloading -> download, then compile -> the copy packed into a script (its own chunk, fetched only when the file fails).
import wasmUrl from '../../node_modules/@dimforge/rapier3d-compat/dist/rapier_wasm3d_bg.wasm?url';
import { limit } from './boot.js';

let job = null; export const wasmInfo = { way: '' };

async function load() {
  if (typeof WebAssembly !== 'object') throw new Error('WebAssembly is switched off');
  const name = wasmUrl.split('/').pop().split('?')[0], early = (window.__hwEarly || {})[name]; if (early) delete window.__hwEarly[name];
  const fetchIt = (mode) => fetch(wasmUrl, { cache: mode });
  if (WebAssembly.compileStreaming) {
    try { const m = await limit(WebAssembly.compileStreaming(early ? early.r : fetchIt('default')), 20000, 'physics download'); wasmInfo.way = window.__wasmWay = 'streaming'; return m; }
    catch (x) { if (early) early.c.abort(); console.warn('[game] physics file, first try: ' + x.message); }
  }
  try {
    const m = await limit((async () => { const r = await fetchIt('reload'); if (!r.ok) throw new Error('HTTP ' + r.status); return WebAssembly.compile(await r.arrayBuffer()); })(), 20000, 'physics download'); wasmInfo.way = window.__wasmWay = 'download'; return m;
  } catch (x) { console.warn('[game] physics file, second try: ' + x.message); }
  const { default: text } = await limit(import('virtual:rapier-embedded'), 60000, 'physics download');
  const s = atob(text), b = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i);
  wasmInfo.way = window.__wasmWay = 'packed copy'; return WebAssembly.compile(b);
}
// starts at once when the page loads; RAPIER.init() picks it up (see the patch in vite.config.js)
export function physicsCode() { job ||= load(); job.catch(() => {}); return job; }
globalThis.__hwWasm = physicsCode;
