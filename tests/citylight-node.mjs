// Builds the real town (streets, houses, lamps, signs) in Node, works out its light maps and draws them as one picture. No browser.
//   node tests/citylight-node.mjs OUT.jpg [sun height] [sun side] [x,z,radius]
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { registerHooks } from 'node:module';
registerHooks({ resolve: (n, c, next) => (n.startsWith('virtual:') ? { url: 'data:text/javascript,export const FILES = {}, SKY_META = {}, PICTURES = {};export default {};', shortCircuit: true } : next(n, c)) });
globalThis.window = globalThis; globalThis.matchMedia = () => ({ matches: false }); globalThis.addEventListener = () => {}; globalThis.location = { search: '' };
globalThis.document = { createElement: () => ({ style: {}, getContext: () => null }), getElementById: () => null, querySelector: () => null, addEventListener() {} };
const here = path.dirname(fileURLToPath(import.meta.url)), src = (p) => import(path.join(here, '../src', p)), [out, elev = 35, side = 230, crop = ''] = process.argv.slice(2);
const { HWX } = await src('core/hooks.js'); HWX.ph = [];
const { generateCity, districtOf } = await src('world/citygen.js'), { buildGround } = await src('world/citymesh.js'), { buildBuildings } = await src('world/buildings.js'), { ChunkedBuilder } = await src('world/geom.js'), { Props } = await src('world/props.js'), { fillBake, AREA } = await src('world/citylight-town.js'), { LightBake } = await src('world/citylight-bake.js');
const city = generateCity(7), col = [], cb = new ChunkedBuilder(400), P = Object.fromEntries('neon signs items umbrellas awnings tanks beacons palms pools hedges parkedCars fountains parks canopies'.split(' ').map((k) => [k, []])); { const { SignSet } = await src('world/wallkit.js'); P.sg = new SignSet(); P.aw = new SignSet(); for (const k of ['doors', 'beds', 'shutters', 'decals', 'graffiti', 'spill']) P[k] = []; } cb.rich = true;
buildGround(city, cb, col); await buildBuildings(city, cb, col, P);
const props = Object.assign(Object.create(Props.prototype), { field: { add() {} }, lamps: [], signals: [], world: { colliders: col, engine: { q: { drawDist: 0.9 } } }, palmVariants: [0, 1, 2, 3].map(() => ({ top: { x: 0.1, y: 1, z: 0 } })) }); props.place(city, P); props.lampSpots();
const walls = [...cb.map.values()].filter((b) => b.key === 'facade').map((b) => { const A = b.build().attributes; return { pos: A.position.array, fac: A.aFac.array, fac2: A.aFac2.array, fac3: A.aFac3.array }; });
const t0 = performance.now(), B = new LightBake({ ...AREA, cell: 2, sunCell: 4 }); fillBake(B, { city, P, lamps: props.lamps, walls, districtOf, boxes: col.filter((c) => c.kind === 'building').map((c) => [c.x - c.hx, c.x + c.hx, c.z - c.hz, c.z + c.hz, c.y + c.hy]), extra: [] });
const t1 = performance.now(); let slices = 0, longest = 0, a = t1; const marks = []; for (const m of B.run()) { slices++; const b = performance.now(); longest = Math.max(longest, b - a); a = b; if (m) marks.push(m + ' ' + (b - t1).toFixed(0)); }
const t2 = performance.now(), e = (elev * Math.PI) / 180, s = (side * Math.PI) / 180; let ls = 0; a = t2; for (const m of B.sun(Math.sin(s) * Math.cos(e), Math.sin(e), -Math.cos(s) * Math.cos(e))) { const b = performance.now(); ls = Math.max(ls, b - a); a = b; } const t3 = performance.now(); for (const m of B.sun(Math.sin(s) * Math.cos(e), Math.sin(e), -Math.cos(s) * Math.cos(e))); const t4 = performance.now();
console.log(`${B.w}x${B.d} cells, ${B.lights.length} lights, gather ${(t1 - t0).toFixed(0)} ms, bake ${(t2 - t1).toFixed(0)} ms in ${slices} slices (longest ${longest.toFixed(1)}): ${marks.join(', ')}; sun ${(t3 - t2).toFixed(1)} ms, again ${(t4 - t3).toFixed(1)} (longest slice ${ls.toFixed(1)}); ${(B.data.length / 1e6).toFixed(1)} + ${(B.sunData.length / 1e6).toFixed(1)} MB`);
const lum = (x, z) => { const c = (Math.floor((z - B.z0) / 2) * B.w + Math.floor((x - B.x0) / 2)) * 4 + B.n * 4, v = (k) => (B.data[c + k] / 255) ** 3 * 8; return [0, 1, 2].map((k) => v(k).toFixed(2)).join('/') + ' h' + ((B.data[c + 3] / 255) * 16).toFixed(1); }, L0 = props.lamps.find((l) => !l.promenade && l.x > 380 && l.z > 0), L1 = props.lamps.find((l) => l.promenade && l.z > 0);
console.log('light: under a street lamp', lum(L0.lx, L0.lz), '| 8 m on', lum(L0.lx, L0.lz + 8), '| 16 m on', lum(L0.lx, L0.lz + 16), '| promenade lamp', lum(L1.lx, L1.lz), '| 19 m on', lum(L1.lx, L1.lz + 19), '| pavement by shops', lum(383, 20), '| side street middle', lum(340, 40), lum(340, 48), '| avenue', lum(285, 100), lum(285, 116));
if (out && out !== '-') {
  writeFileSync('/tmp/cl_static.bin', B.data); writeFileSync('/tmp/cl_sun.bin', B.sunData);
  execFileSync('python3', ['-c', `
import sys, numpy as np
from PIL import Image
w, d, sw, sd, x0, z0, cell = [float(v) for v in sys.argv[2:9]]; w, d, sw, sd = int(w), int(d), int(sw), int(sd); crop = sys.argv[9] if len(sys.argv) > 9 else ''
A = np.fromfile('/tmp/cl_static.bin', np.uint8).reshape(3, d, w, 4).astype(np.float32) / 255; S = np.fromfile('/tmp/cl_sun.bin', np.uint8).reshape(sd, sw, 2).astype(np.float32) / 255
S = np.repeat(np.repeat(S, w // sw, 0), w // sw, 1); L = A[1, ..., :3] ** 3 * 8; g3 = lambda x: np.repeat(x[..., None], 3, 2); top = S[..., 0] ** 2 * 260 - 2.5
pics = [g3(A[0, ..., 0]), np.stack([A[0, ..., 1], g3(A[0, ..., 0])[..., 0], A[0, ..., 2]], 2), np.clip(L * .35, 0, 1) ** .45, A[2, ..., :3], g3(np.clip((1.1 - top) / 2, 0, 1)), g3(S[..., 1])]
if crop:
    cx, cz, r = [float(v) for v in crop.split(',')]; i0, i1, j0, j1 = [int(v) for v in ((cx - r - x0) / cell, (cx + r - x0) / cell, (cz - r - z0) / cell, (cz + r - z0) / cell)]; pics = [p[max(0, j0):j1, max(0, i0):i1] for p in pics]
h, ww = pics[0].shape[:2]; k = 560 / ww; ims = [Image.fromarray((np.clip(p, 0, 1) * 255).astype(np.uint8)).resize((560, int(h * k)), Image.NEAREST if k > 1 else Image.BOX) for p in pics]; O = Image.new('RGB', (3 * 564, 2 * (ims[0].height + 4)))
for i, m in enumerate(ims): O.paste(m, ((i % 3) * 564, (i // 3) * (ims[0].height + 4)))
O.save(sys.argv[1], quality=90); print(O.size)`, out, B.w, B.d, B.sw, B.sd, B.x0, B.z0, B.cell, crop].map(String), { stdio: 'inherit' });
}
process.exit(0);
