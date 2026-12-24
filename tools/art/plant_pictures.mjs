// Writes the shapes of src/world/plants.js as plain binary files, so that make_impostors.py can draw them: node tools/art/plant_pictures.mjs OUT_DIR
import fs from 'node:fs';
import { PLANTS } from '../../src/world/plants.js';
const out = process.argv[2]; fs.mkdirSync(out, { recursive: true }); const list = {};
for (const [k, P] of Object.entries(PLANTS)) { list[k] = { tris: [], pic: P.pic }; P.lods.forEach((f, l) => { const m = f(), nv = m.p.length / 3; for (const [n, a, T] of [['p', m.p, Float32Array], ['n', m.n, Float32Array], ['uv', m.uv, Float32Array], ['leaf', m.leaf, Float32Array], ['i', m.i, Uint32Array]]) fs.writeFileSync(`${out}/${k}_${l}.${n}`, Buffer.from(new T(a).buffer)); let bad = 0; for (const x of [...m.p, ...m.n, ...m.uv]) if (!Number.isFinite(x)) bad++; list[k].tris.push(m.i.length / 3); if (bad) console.log('NOT A NUMBER', k, l, bad); void nv; }); }
fs.writeFileSync(`${out}/list.json`, JSON.stringify(list)); console.log(Object.entries(list).map(([k, v]) => k + ' ' + v.tris.join('/')).join('  '));
