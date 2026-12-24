// Draws the coast, the sea floor and the waves of src/world/shore.js without a browser: node tests/shore-node.mjs OUT.pgm-prefix
// Prints the beach profile and checks that the waterline is where the rest of the game expects it.
import fs from 'node:fs';
const S = await import('../src/world/shore.js'), out = process.argv[2];
const f = (x) => x.toFixed(2); for (const z of [0, 60, 500]) console.log('z', z, [430, 435, 441, 446, 452, 470, 500, 540, 556, 570, 576, 582, 590, 600, 622, 652, 680, 720, 756].map((x) => x + ':' + f(S.bed(x, z))).join(' '));
const line = (z) => { let a = 540, b = 640; for (let i = 0; i < 40; i++) { const m = (a + b) / 2; if (S.bed(m, z) > S.SEA) a = m; else b = m; } return a; };
let lo = 1e9, hi = -1e9, e = 0; for (let z = -830; z < 905; z += 5) { const x = line(z); lo = Math.min(lo, x); hi = Math.max(hi, x); e = Math.max(e, Math.abs(S.across(x, z) - S.LINE)); } console.log('waterline x', f(lo), '..', f(hi), 'largest error of LINE', f(e));
let a = 0, m = 0; for (let t = 0; t < 60; t += 0.25) { const h = S.seaHeight(900, 100, t) - S.SEA; a = Math.max(a, h); m = Math.min(m, h); } console.log('open sea', f(m), f(a)); for (const x of [588, 595, 604, 615, 630]) { a = -9; m = 9; for (let t = 0; t < 60; t += 0.1) { const h = S.seaHeight(x, 10, t) - S.SEA; a = Math.max(a, h); m = Math.min(m, h); } console.log('surf at', x, 'depth', f(S.SEA - S.bed(x, 10)), f(m), f(a)); }
console.log('run-up', [0, 40, 80, 120, 160].map((z) => f(Math.max(...Array.from({ length: 200 }, (_, i) => S.swash(z, i * 0.2).run)))).join(' '));
if (out) { const pic = (name, x0, z0, k, w, h, g) => { const b = Buffer.alloc(w * h); for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) b[j * w + i] = Math.max(0, Math.min(255, g(x0 + i * k, z0 + j * k))); fs.writeFileSync(out + name + '.pgm', Buffer.concat([Buffer.from(`P5 ${w} ${h} 255\n`), b])); };
  pic('bed', -1700, -1050, 4, 640, 520, (x, z) => 200 + S.bed(x, z) * 22); pic('surf', 540, -100, 0.4, 320, 500, (x, z) => 90 + (S.seaHeight(x, z, 100) - Math.max(S.SEA - 0.5, S.bed(x, z))) * 160); }
