// Lists the asset files with their sizes, and for every picture its width, height and average colour (the stand-in until it has arrived).
//   node tools/make_manifest.mjs        writes public/assets/manifest.json
// The build reads sizes from disk by itself; only the picture facts come from here. They need python3 with Pillow; without it the old ones are kept.
import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = join(dirname(fileURLToPath(import.meta.url)), '../public/assets'), out = join(root, 'manifest.json'), files = {};
const walk = (d) => { for (const f of readdirSync(d).sort()) { const p = join(d, f), s = statSync(p); if (s.isDirectory()) walk(p); else if (f !== 'manifest.json') files[relative(root, p).replaceAll('\\', '/').replace(/\.gltf\.json$/, '.glb')] = s.size; } };
walk(root);
let pictures = {}; try { pictures = JSON.parse(readFileSync(out, 'utf8')).pictures || {}; } catch { /* first run */ }
const py = `import sys, json, os
from PIL import Image
Image.MAX_IMAGE_PIXELS = None; r = {}
for f in sys.stdin.read().split('\\n'):
    if f: im = Image.open(os.path.join(sys.argv[1], f)); c = im.convert('RGB').resize((1, 1), Image.BOX).getpixel((0, 0)); r[f] = [im.size[0], im.size[1], '%02x%02x%02x' % c]
print(json.dumps(r))`;
try { pictures = JSON.parse(execFileSync('python3', ['-I', '-c', py, root], { input: Object.keys(files).filter((f) => /\.(webp|jpg|png)$/.test(f)).join('\n'), maxBuffer: 1e8 }).toString()); } catch (x) { console.warn('kept the old picture facts:', x.message.split('\n')[0]); }
writeFileSync(out, JSON.stringify({ files, packed: true, pictures }));
console.log('manifest', Object.keys(files).length, 'files', (Object.values(files).reduce((a, b) => a + b, 0) / 1e6).toFixed(2), 'MB');
