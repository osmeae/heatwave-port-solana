// The pictures all cars share, painted once at start (nothing to download):
//   lines  door gaps, bonnet and boot outlines as distances, so they stay thin, dark and free of flicker at any distance; plus where the second colour goes
//   color  what lamps, grilles, number plates, dashboards and signs look like
//   light  which part of a lamp glows: red channel = low beam / tail light, green = daytime strip / brake light, blue = indicator
// A design says what to draw (cardesign.js); every opening with a picture gets its own rectangle here.
import { outline } from './carsurface.js';
import { DESIGNS, TYPES } from './cardesign.js';
import { SERVICE_PICS } from './carservice.js';

const REACH = 0.24, ROW = 64, LW = 512; // distances up to +-12 cm are stored
const PARTS = { side: [0, 256], top: [256, 128], nose: [384, 64], tail: [448, 64] };
export const PLATES = 8; // different number plates below each other

function drawLines(keys) {
  const H = keys.length * ROW, data = new Uint8Array(LW * H * 4).fill(255), rows = new Map();
  keys.forEach((key, r) => {
    const T = TYPES[key], D = DESIGNS[key], z0 = -T.L / 2 + D.shift - 0.04, z1 = T.L / 2 + D.shift + 0.04, box = { side: [z0, z1, 0, T.H + 0.02], top: [z0, z1, 0, T.W / 2 + 0.02], nose: [0, 1.7, 0, T.H + 0.02], tail: [0, 1.7, 0, T.H + 0.02] }; rows.set(key, { r, box });
    for (const part in PARTS) {
      const [x0, w] = PARTS[part], b = box[part], L = (D.lines && D.lines[part]) || [], shapes = [0, 1, 2].map((i) => (L[i] || []).map((s) => (s.p ? outline(s.p, s.r ?? 0.05) : outline(s, 0.05)))), two = ((D.paint2 && D.paint2[part]) || []).map((s) => outline(s.p || s, s.r ?? 0.02));
      if (!L.length && !two.length) continue;
      for (let y = 0; y < ROW; y++) for (let x = 0; x < w; x++) {
        const a = b[0] + ((x - 0.5) / (w - 2)) * (b[1] - b[0]), c = b[2] + ((y - 0.5) / (ROW - 2)) * (b[3] - b[2]), k = ((r * ROW + (ROW - 1 - y)) * LW + x0 + x) * 4;
        for (let i = 0; i < 4; i++) { const S = i < 3 ? shapes[i] : two; if (!S.length) continue; let d = 1e9; for (const f of S) { const q = f(a, c); if (q < d) d = q; } data[k + i] = Math.max(0, Math.min(255, Math.round((0.5 + d / REACH) * 255))); }
      }
    }
  });
  const uv = (key, part, a, c) => { const R = rows.get(key), b = R.box[part], [x0, w] = PARTS[part], s = Math.min(1, Math.max(0, (a - b[0]) / (b[1] - b[0]))), t = Math.min(1, Math.max(0, (c - b[2]) / (b[3] - b[2]))); return [(x0 + 1 + s * (w - 2)) / LW, 1 - (R.r * ROW + ROW - 1 - t * (ROW - 2)) / H]; };
  return { data, width: LW, height: H, uv };
}

// ---------- painters: units are metres, y up; g = colour, l = light ----------
const path = (g, pts, close = true) => { g.beginPath(); pts.forEach((p, i) => (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]))); if (close) g.closePath(); };
const fill = (g, pts, c) => { g.fillStyle = c; path(g, pts); g.fill(); };
const line = (g, pts, w, c) => { g.strokeStyle = c; g.lineWidth = w; g.lineCap = 'round'; g.lineJoin = 'round'; path(g, pts, false); g.stroke(); };
const disc = (g, x, y, r, c) => { g.fillStyle = c; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); };
const glow = (g, x, y, r, inner, outer) => { const q = g.createRadialGradient(x, y, 0, x, y, r); q.addColorStop(0, inner); q.addColorStop(1, outer); g.fillStyle = q; g.fillRect(x - r, y - r, 2 * r, 2 * r); };
const slope = (g, y0, y1, a, b) => { const q = g.createLinearGradient(0, y0, 0, y1); q.addColorStop(0, a); q.addColorStop(1, b); return q; };
const PAINT = {
  front(g, l, c, [x0, y0, x1, y1]) { // head lamp behind clear plastic
    const p = c.paint; g.fillStyle = slope(g, y0, y1, p.back || '#101214', p.back2 || '#34383d'); g.fillRect(x0, y0, x1 - x0, y1 - y0);
    if (p.bowl) { g.fillStyle = slope(g, y0, y1, '#e8ebee', '#7f868d'); g.fillRect(x0, y0, x1 - x0, y1 - y0); for (let x = x0; x < x1; x += 0.022) line(g, [[x, y0], [x + 0.004, y1]], 0.003, 'rgba(70,78,86,.55)'); for (let y = y0; y < y1; y += 0.03) line(g, [[x0, y], [x1, y]], 0.0022, 'rgba(255,255,255,.5)'); }
    else for (let i = 0; i < 5; i++) { const x = x0 + ((x1 - x0) * (i + 0.5)) / 5; fill(g, [[x - 0.05, y0], [x + 0.03, y0], [x + 0.06, y1], [x - 0.02, y1]], `rgba(190,198,206,${0.1 + 0.07 * (i % 2)})`); }
    for (const [x, y, r] of p.beams || []) { disc(g, x, y, r * 1.28, '#0b0c0e'); disc(g, x, y, r * 1.16, '#c3c8cd'); disc(g, x, y, r, '#15181c'); glow(g, x - r * 0.25, y + r * 0.3, r, 'rgba(205,222,240,.95)', 'rgba(40,52,66,.1)'); disc(g, x - r * 0.35, y + r * 0.42, r * 0.2, '#fff'); glow(l, x, y, r * 1.15, '#ff0000', '#000000'); disc(l, x, y, r * 0.72, '#ff0000'); }
    for (const [x, y, w, h] of p.cells || []) { g.fillStyle = '#cfd6dc'; g.fillRect(x - w / 2, y - h / 2, w, h); g.fillStyle = '#59636d'; g.fillRect(x - w / 2 + 0.004, y - h / 2 + 0.004, w - 0.008, h - 0.008); g.fillStyle = '#e9f0f6'; g.fillRect(x - w * 0.3, y, w * 0.35, h * 0.3); l.fillStyle = '#f00'; l.fillRect(x - w / 2, y - h / 2, w, h); }
    for (const s of p.strips || []) { line(g, s.p, s.w * 1.5, '#8d959d'); line(g, s.p, s.w, '#f3f6f8'); line(l, s.p, s.w * 1.1, '#00ff00'); }
    for (const s of p.amber || []) { fill(g, s, '#b9691c'); fill(l, s, '#0000ff'); }
    path(g, c.pts); g.strokeStyle = '#050606'; g.lineWidth = 0.012; g.stroke();
  },
  tail(g, l, c, [x0, y0, x1, y1]) { // rear lamp: red plastic with a grid of prisms, light strips, white and amber fields
    const p = c.paint; g.fillStyle = slope(g, y0, y1, p.smoke ? '#41070a' : '#8c0c10', p.smoke ? '#7a0f14' : '#cf171d'); g.fillRect(x0, y0, x1 - x0, y1 - y0); const s = 0.0125;
    for (let x = x0; x < x1; x += s) line(g, [[x, y0], [x, y1]], 0.0016, 'rgba(20,0,0,.35)'); for (let y = y0; y < y1; y += s) line(g, [[x0, y], [x1, y]], 0.0016, 'rgba(255,120,110,.16)');
    for (const q of p.white || []) { fill(g, q, '#c9c6c2'); } for (const q of p.amber || []) { fill(g, q, p.amberClear ? '#d2c3ad' : '#c4641a'); fill(l, q, '#0000ff'); }
    for (const q of p.brake || []) { fill(g, q, '#d8232a'); fill(l, q, '#00ff00'); }
    for (const q of p.strips || []) { line(g, q.p, q.w * 1.35, '#2b0304'); line(g, q.p, q.w, '#f0443c'); line(l, q.p, q.w * 1.15, '#ff5000'); }
    for (const [x, y, r] of p.round || []) { disc(g, x, y, r * 1.12, '#0b0b0c'); disc(g, x, y, r, '#8f1013'); glow(g, x, y, r, 'rgba(255,90,80,.8)', 'rgba(120,8,10,0)'); disc(l, x, y, r * 0.95, '#ff6000'); disc(l, x, y, r * 0.5, '#ffff00'); }
    path(g, c.pts); g.strokeStyle = '#0a0304'; g.lineWidth = 0.011; g.stroke();
  },
  grille(g, l, c, [x0, y0, x1, y1]) {
    const p = c.paint; g.fillStyle = '#030303'; g.fillRect(x0, y0, x1 - x0, y1 - y0); const col = p.c || '#1a1b1d', hi = p.hi || '#5d6165', s = p.s || 0.035;
    if (p.kind === 'mesh') { for (let j = 0, y = y0; y < y1 + s; y += s * 0.62, j++) for (let x = x0 + (j & 1 ? s / 2 : 0) - s; x < x1 + s; x += s) { path(g, [[x, y], [x + s * 0.36, y + s * 0.3], [x, y + s * 0.6], [x - s * 0.36, y + s * 0.3]]); g.strokeStyle = col; g.lineWidth = s * 0.16; g.stroke(); line(g, [[x - s * 0.36, y + s * 0.3], [x, y]], s * 0.05, hi); } }
    else if (p.kind === 'upright') for (let x = x0; x < x1 + s; x += s) { g.fillStyle = col; g.fillRect(x - s * 0.27, y0, s * 0.54, y1 - y0); g.fillStyle = hi; g.fillRect(x - s * 0.27, y0, s * 0.12, y1 - y0); }
    else for (let y = y0 + s * 0.5; y < y1; y += s) { g.fillStyle = col; g.fillRect(x0, y - s * 0.24, x1 - x0, s * 0.48); g.fillStyle = hi; g.fillRect(x0, y + s * 0.12, x1 - x0, s * 0.12); }
    for (const q of p.bars || []) { line(g, q.p, q.w, q.c || '#b9bdc1'); if (q.l) line(l, q.p, q.w, q.l); }
  },
};
const SHARED = { // name: [width, height in pixels, painter in pixels from the lower left corner, y up]
  plate: [192, 48 * PLATES, (g) => { const L = 'ABCDEFGHJKLMNPRSTUVWXYZ', r = (n) => { r.s = (r.s * 16807) % 2147483647; return r.s % n; }; r.s = 7717; for (let i = 0; i < PLATES; i++) { const y = i * 48; g.fillStyle = slope(g, y, y + 48, '#e6ecef', i % 4 === 3 ? '#f3dfb2' : '#fafbfa'); g.fillRect(0, y, 192, 48); g.fillStyle = i % 4 === 3 ? '#d98b2b' : '#2b7f9e'; g.fillRect(0, y + 38, 192, 10); const s = L[r(23)] + L[r(23)] + L[r(23)] + ' ' + r(10) + r(10) + r(10); g.text(s, 96, y + 19, 'bold 30px Arial, sans-serif', '#17324a'); g.text(i % 4 === 3 ? 'SOLANA · SUNRISE COAST' : 'SOLANA', 96, y + 43, 'bold 8px Arial, sans-serif', '#ffffff'); } }],
  dash: [256, 128, (g, l) => { g.fillStyle = '#050607'; g.fillRect(0, 0, 256, 128); for (const [x, v] of [[70, 0.3], [186, 0.6]]) { disc(g, x, 96, 27, '#0b0d10'); g.strokeStyle = '#8d99a5'; g.lineWidth = 1.6; g.beginPath(); g.arc(x, 96, 24, -0.6, 3.75); g.stroke(); for (let i = 0; i < 11; i++) { const a = -0.6 + (4.35 * i) / 10; line(g, [[x + Math.cos(a) * 20, 96 + Math.sin(a) * 20], [x + Math.cos(a) * 24, 96 + Math.sin(a) * 24]], 1.4, '#dfe6ec'); } const a = 3.75 - 4.35 * v; line(g, [[x, 96], [x + Math.cos(a) * 21, 96 + Math.sin(a) * 21]], 2, '#ff5a3c'); disc(l, x, 96, 26, '#080c10'); line(l, [[x, 96], [x + Math.cos(3.75 - 4.35 * v) * 21, 96 + Math.sin(3.75 - 4.35 * v) * 21]], 2, '#8a2c1a'); } g.fillStyle = '#0c1c2b'; g.fillRect(6, 6, 244, 54); g.fillStyle = '#143a55'; g.fillRect(12, 12, 116, 42); for (let i = 0; i < 5; i++) line(g, [[14, 18 + i * 8], [126, 14 + i * 9]], 1.5, '#4f87a5'); line(g, [[20, 14], [60, 34], [70, 52]], 3, '#f0c45a'); g.text('87.9', 190, 40, 'bold 20px Arial, sans-serif', '#dff1ff'); g.text('Bay Radio', 190, 20, '12px Arial, sans-serif', '#8fb2c9'); l.fillStyle = '#04080c'; l.fillRect(6, 6, 244, 54); line(l, [[20, 14], [60, 34], [70, 52]], 3, '#6b5628'); for (let i = 0; i < 5; i++) line(l, [[14, 18 + i * 8], [126, 14 + i * 9]], 1.5, '#1b3240'); if (l.text) { l.text('87.9', 190, 40, 'bold 20px Arial, sans-serif', '#7d929e'); l.text('Bay Radio', 190, 20, '12px Arial, sans-serif', '#44555f'); } }], // what shines at night is the writing, not the whole screen
  // lettering: transparent where the car's own paint shows
  police: [512, 80, (g) => { g.text('POLICE', 256, 41, 'italic 900 84px Arial, sans-serif', '#0f1c38'); }], unit: [128, 44, (g) => { g.text('417', 64, 23, 'bold 40px Arial, sans-serif', '#0f1c38'); }], tactical: [512, 56, (g) => { g.text('TACTICAL UNIT', 256, 29, 'bold 54px Arial, sans-serif', '#c9ced6'); }],
  cab: [256, 92, (g) => { g.text('SOLANA CAB', 128, 62, 'italic 900 38px Arial, sans-serif', '#111214'); g.text('555-0142', 128, 22, 'bold 27px Arial, sans-serif', '#111214'); }], checker: [512, 10, (g) => { g.fillStyle = '#0e0f10'; for (let i = 0; i < 102; i++) g.fillRect(i * 5, i & 1 ? 0 : 5, 5, 5); }],
  taxi: [192, 56, (g, l) => { g.fillStyle = '#ffd84a'; g.fillRect(0, 0, 192, 56); g.text('TAXI', 96, 29, '900 46px Arial, sans-serif', '#141414'); l.fillStyle = '#ffb82e'; l.fillRect(0, 0, 192, 56); l.text('TAXI', 96, 29, '900 46px Arial, sans-serif', '#1a1000'); }],
  parcel: [640, 292, (g) => { g.fillStyle = '#eceee9'; g.fillRect(0, 0, 640, 292); fill(g, [[0, 0], [640, 0], [640, 58], [0, 104]], '#e2572b'); fill(g, [[0, 104], [640, 58], [640, 68], [0, 116]], '#f0a43c'); g.text('PELICAN', 330, 204, 'italic 900 92px Arial, sans-serif', '#1c4668'); g.text('PARCEL EXPRESS', 332, 146, 'bold 34px Arial, sans-serif', '#e2572b'); disc(g, 92, 190, 46, '#1c4668'); fill(g, [[62, 186], [120, 212], [106, 184], [78, 168]], '#eceee9'); for (let i = 1; i < 8; i++) line(g, [[i * 80, 0], [i * 80, 292]], 1, 'rgba(40,50,60,.18)'); }],
  route: [384, 56, (g, l) => { g.fillStyle = '#070808'; g.fillRect(0, 0, 384, 56); for (const c of [g, l]) c.text('12  OCEAN BEACH', 192, 29, 'bold 40px Arial, sans-serif', c === g ? '#ffa62b' : '#ff8a1c'); }], routeNo: [96, 40, (g, l) => { g.fillStyle = '#070808'; g.fillRect(0, 0, 96, 40); for (const c of [g, l]) c.text('12', 48, 21, 'bold 34px Arial, sans-serif', c === g ? '#ffa62b' : '#ff8a1c'); }],
  advert: [512, 112, (g) => { const q = g.createLinearGradient(0, 0, 512, 0); q.addColorStop(0, '#f7b23c'); q.addColorStop(0.5, '#ee6f57'); q.addColorStop(1, '#a43d8c'); g.fillStyle = q; g.fillRect(0, 0, 512, 112); disc(g, 78, 40, 44, '#ffe9a8'); g.fillStyle = '#1f7d8c'; g.fillRect(0, 0, 512, 22); g.text('MANGO FIZZ', 310, 72, 'italic 900 52px Arial, sans-serif', '#fff8e6'); g.text('Taste the coast.', 312, 34, 'bold 22px Arial, sans-serif', '#fff8e6'); }],
  ...SERVICE_PICS,
};
export const addShared = (name, w, h, f) => { SHARED[name] = [w, h, f]; };

export function makeAtlas(createCanvas, scale = 1) {
  const keys = Object.keys(DESIGNS), lines = drawLines(keys), jobs = [], seen = new Map(), W = 2048, pic = {};
  for (const k of keys) for (const c of DESIGNS[k].cuts || []) if (c.tile && !seen.has(c)) {
    const X = c.pts.map((p) => p[0]), Y = c.pts.map((p) => p[1]), b = [Math.max(-0.012, Math.min(...X) - 0.012), Math.min(...Y) - 0.012, Math.max(...X) + 0.012, Math.max(...Y) + 0.012], d = c.paint.what === 'grille' ? 260 : 380, w = Math.ceil((b[2] - b[0]) * d), h = Math.ceil((b[3] - b[1]) * d); const j = { w, h, b, c }; jobs.push(j); seen.set(c, j);
  }
  for (const n in SHARED) jobs.push((pic[n] = { w: SHARED[n][0], h: SHARED[n][1], b: [0, 0, 1, 1], f: SHARED[n][2] }));
  let x = 2, y = 2, row = 0; for (const j of jobs.slice().sort((a, b) => b.h - a.h)) { if (x + j.w + 2 > W) { x = 2; y += row + 4; row = 0; } j.x = x; j.y = y; x += j.w + 4; row = Math.max(row, j.h); }
  let H = 256; while (H < y + row + 2) H *= 2; const size = [W, H], out = { size, lines, reach: REACH, color: null, light: null };
  if (createCanvas) {
    const C = (s) => { const cv = createCanvas(Math.round(W * scale * s), Math.round(H * scale * s)), g = cv.getContext('2d', { willReadFrequently: true }); return [cv, g, scale * s]; }, [cc, g, gs] = C(1), [lc, l, ls] = C(0.5); g.clearRect(0, 0, cc.width, cc.height); l.fillStyle = '#000'; l.fillRect(0, 0, lc.width, lc.height);
    for (const c of [g, l]) c.text = function (s, tx, ty, font, col) { this.save(); this.translate(tx, ty); this.scale(1, -1); this.font = font; this.textAlign = 'center'; this.textBaseline = 'middle'; this.fillStyle = col; this.fillText(s, 0, 0); this.restore(); };
    for (const j of jobs) {
      const kx = j.w / (j.b[2] - j.b[0]), ky = j.h / (j.b[3] - j.b[1]); for (const [q, s] of [[g, gs], [l, ls]]) { q.save(); q.setTransform(1, 0, 0, 1, 0, 0); q.beginPath(); q.rect(j.x * s - 1, j.y * s - 1, j.w * s + 2, j.h * s + 2); q.clip(); if (j.c) q.setTransform(kx * s, 0, 0, -ky * s, (j.x - j.b[0] * kx) * s, (j.y + j.h + j.b[1] * ky) * s); else q.setTransform(s, 0, 0, -s, j.x * s, (j.y + j.h) * s); }
      if (j.c) PAINT[j.c.paint.what](g, l, j.c, j.b); else j.f(g, l); g.restore(); l.restore();
    }
    out.color = cc; out.light = lc;
  }
  const at = (j) => (a, b) => [(j.x + Math.min(1, Math.max(0, (a - j.b[0]) / (j.b[2] - j.b[0]))) * j.w) / W, 1 - (j.y + (1 - Math.min(1, Math.max(0, (b - j.b[1]) / (j.b[3] - j.b[1])))) * j.h) / H];
  out.tiles = (key) => ({ line: (part, a, b) => lines.uv(key, part, a, b), pic: (name) => { if (pic[name]) return name === 'plate' ? (a, b) => at(pic.plate)(a, (b * 46 + 1) / (48 * PLATES)) : at(pic[name]); const c = (DESIGNS[key].cuts || []).find((q) => q.tile === name); return c ? at(seen.get(c)) : null; } });
  out.plateStep = 48 / H; return out;
}
