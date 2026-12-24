// The whole day of light on one sheet, without a browser: sky pictures, sun, shade and exposure from src/world/daylight.js go through the
// game's tone curve in Python (needs Pillow and numpy).     node tests/light-card.mjs OUT.jpg [hour hour …]
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as D from '../src/world/daylight.js';
const here = path.dirname(fileURLToPath(import.meta.url)), [out, ...hrs] = process.argv.slice(2), hours = (hrs.length ? hrs : '5.2 5.8 6.4 7 8.4 10 12.5 15 16.5 17.5 18 18.4 18.8 19.2 19.7 23'.split(' ')).map(Number);
const rows = hours.map((h) => { const e = D.sunHeight(h), c = [0, 0, 0], I = D.sunLight(e, c); let i = 0; while (i < D.SKIES.length - 2 && D.SKIES[i + 1].h <= h) i++; const A = D.SKIES[i], B = D.SKIES[i + 1];
  return { h, e, az: D.sunSide(h), I, c, lum: D.skyBrightness(e), night: D.nightness(e), lamps: D.lampLevel(e), ex: D.exposure(e), A, B, t: (h - A.h) / (B.h - A.h) }; });
execFileSync('python3', [path.join(here, 'light-card.py'), out, process.env.SKY || path.join(here, '../public/assets/sky')], { input: JSON.stringify(rows), stdio: ['pipe', 'inherit', 'inherit'] });
