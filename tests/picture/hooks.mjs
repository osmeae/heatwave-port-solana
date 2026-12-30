// resolves the game's virtual modules and applies vite.config.js's library patches, so src/ runs in plain Node
import { registerHooks } from 'node:module'; import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath, pathToFileURL } from 'node:url';
const SRC = path.resolve(process.env.SRC || 'src'), ROOT = path.dirname(SRC);
const cfg = fs.readFileSync(ROOT + '/vite.config.js', 'utf8'), a = cfg.indexOf('const PATCHES = ['), b = cfg.indexOf('\n];', a) + 3, V = '/src/core/vendor-hooks.js', PATCHES = new Function('V', cfg.slice(a, b) + '; return PATCHES;')(V), files = [];
const meta = fs.readFileSync(ROOT + '/public/assets/sky/sky_meta.json', 'utf8');
registerHooks({
  resolve(n, c, next) { if (n.startsWith('virtual:')) return { url: 'data:text/javascript,' + encodeURIComponent(`export const FILES = {}, SKY_META = ${meta}, PICTURES = {}; export default {};`), shortCircuit: true }; if (n.startsWith('/src/')) return { url: pathToFileURL(SRC + n.slice(4)).href, shortCircuit: true }; return next(n, c); },
  load(url, c, next) { const r = next(url, c); if (!url.startsWith('file:')) return r; const f = fileURLToPath(url), p = PATCHES.find((x) => !x.post && !x.cut && x.file.test(f)); if (!p) return r; let s = fs.readFileSync(f, 'utf8'); for (const [from, to] of p.edits) s = s.replaceAll(from, () => to); files.push(f); return { format: 'module', source: (p.pre || '') + s, shortCircuit: true }; },
});
