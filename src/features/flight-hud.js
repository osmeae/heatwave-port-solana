// Instruments: the live dials on the boards inside the aircraft, and the flight display on the screen (both draw from the same numbers).
// A reading is { kind, name, kmh, alt, agl, vs, hdg, pitch, bank, thr, rpm, n, flap, brake, health, home:{dir,dist} } in degrees, metres, 0..1.
const PI = Math.PI, TAU = PI * 2, clamp = (x, a, b) => (x < a ? a : x > b ? b : x), D = PI / 180;
const FONT = (w, s) => `${w} ${s}px Inter, Arial, sans-serif`, CARD = { 0: 'N', 90: 'E', 180: 'S', 270: 'W' };

// ---------------------------------------------------------------- dials
const at = (v, a0, a1, v0, v1) => a0 + (a1 - a0) * clamp((v - v0) / (v1 - v0), 0, 1);
function face(g, x, y, r, o) {
  const q = g.createRadialGradient(x - r * 0.3, y - r * 0.4, r * 0.2, x, y, r * 1.1); q.addColorStop(0, '#2a2d31'); q.addColorStop(1, '#15171a'); g.fillStyle = '#0a0b0c'; g.beginPath(); g.arc(x, y, r * 1.1, 0, TAU); g.fill(); g.lineWidth = r * 0.07; g.strokeStyle = '#4b5055'; g.beginPath(); g.arc(x, y, r * 1.05, 0, TAU); g.stroke(); g.fillStyle = q; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill();
  for (const [a, b, c] of o.arcs || []) { g.strokeStyle = c; g.lineWidth = r * 0.07; g.beginPath(); g.arc(x, y, r * 0.93, at(a, o.a0, o.a1, o.v0, o.v1), at(b, o.a0, o.a1, o.v0, o.v1)); g.stroke(); }
  if (o.step) for (let v = o.v0; v <= o.v1 + 1e-6; v += o.step) { const a = at(v, o.a0, o.a1, o.v0, o.v1), big = Math.abs((v - o.v0) / o.big - Math.round((v - o.v0) / o.big)) < 1e-6; g.strokeStyle = '#f1f1ea'; g.lineWidth = big ? r * 0.035 : r * 0.018; g.beginPath(); g.moveTo(x + Math.cos(a) * r * 0.95, y + Math.sin(a) * r * 0.95); g.lineTo(x + Math.cos(a) * r * (big ? 0.8 : 0.87), y + Math.sin(a) * r * (big ? 0.8 : 0.87)); g.stroke(); if (big && !(o.skipLast && v > o.v1 - 1e-6)) { g.fillStyle = '#f1f1ea'; g.font = FONT(700, r * (o.fs || 0.2)); g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(String(Math.round(o.lab ? o.lab(v) : v)), x + Math.cos(a) * r * 0.63, y + Math.sin(a) * r * 0.63); } }
  if (o.title) { g.fillStyle = '#b9bdbd'; g.font = FONT(700, r * 0.13); g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(o.title, x, y + r * (o.ty ?? 0.34)); if (o.unit) g.fillText(o.unit, x, y + r * ((o.ty ?? 0.34) + 0.15)); }
}
function needle(g, x, y, r, a, c = '#fafaf4', w = 0.05, back = 0.18) { const C = Math.cos(a), S = Math.sin(a); g.fillStyle = c; g.beginPath(); g.moveTo(x + C * r, y + S * r); g.lineTo(x - S * r * w - C * r * back, y + C * r * w - S * r * back); g.lineTo(x + S * r * w - C * r * back, y - C * r * w - S * r * back); g.fill(); g.fillStyle = '#26292d'; g.beginPath(); g.arc(x, y, r * 0.09, 0, TAU); g.fill(); }
function horizon(g, x, y, r, pitch, bank, hud) {
  g.save(); g.beginPath(); g.arc(x, y, r, 0, TAU); g.clip(); g.translate(x, y); g.rotate(-bank * D); const k = r / 28, off = clamp(pitch, -80, 80) * k; g.translate(0, off);
  const s = g.createLinearGradient(0, -r * 2.4, 0, 0); s.addColorStop(0, hud ? 'rgba(20,70,130,.72)' : '#1c5fa8'); s.addColorStop(1, hud ? 'rgba(95,165,225,.72)' : '#6fb0e6'); g.fillStyle = s; g.fillRect(-r * 2, -r * 6, r * 4, r * 6); g.fillStyle = hud ? 'rgba(92,60,34,.78)' : '#6b4526'; g.fillRect(-r * 2, 0, r * 4, r * 6); g.fillStyle = '#fff'; g.fillRect(-r * 2, -r * 0.018, r * 4, r * 0.036);
  g.strokeStyle = 'rgba(255,255,255,.85)'; g.lineWidth = Math.max(1, r * 0.024); g.beginPath(); for (const d of [-60, -40, -20, -10, 10, 20, 40, 60]) { const w = Math.abs(d) % 20 ? 0.2 : 0.34; g.moveTo(-r * w, -d * k); g.lineTo(r * w, -d * k); } g.stroke(); g.restore();
  g.save(); g.translate(x, y); g.strokeStyle = '#ffd23a'; g.lineWidth = r * 0.075; g.lineCap = 'round'; g.beginPath(); g.moveTo(-r * 0.62, 0); g.lineTo(-r * 0.25, 0); g.lineTo(-r * 0.14, r * 0.12); g.moveTo(r * 0.62, 0); g.lineTo(r * 0.25, 0); g.lineTo(r * 0.14, r * 0.12); g.stroke(); g.fillStyle = '#ffd23a'; g.beginPath(); g.arc(0, 0, r * 0.045, 0, TAU); g.fill();
  g.strokeStyle = 'rgba(255,255,255,.75)'; g.lineWidth = Math.max(1, r * 0.03); for (const a of [-60, -30, 0, 30, 60]) { const t = (a - 90) * D; g.beginPath(); g.moveTo(Math.cos(t) * r * 0.98, Math.sin(t) * r * 0.98); g.lineTo(Math.cos(t) * r * (a ? 0.88 : 0.84), Math.sin(t) * r * (a ? 0.88 : 0.84)); g.stroke(); } g.rotate(-clamp(bank, -90, 90) * D); g.fillStyle = '#fff'; g.beginPath(); g.moveTo(0, -r * 0.82); g.lineTo(-r * 0.07, -r * 0.68); g.lineTo(r * 0.07, -r * 0.68); g.fill(); g.restore();
}
function rose(g, x, y, r, hdg) { g.save(); g.translate(x, y); g.rotate(-hdg * D); for (let d = 0; d < 360; d += 10) { g.save(); g.rotate(d * D); g.fillStyle = '#f1f1ea'; g.fillRect(-r * 0.012, -r * 0.93, r * 0.024, r * (d % 30 ? 0.07 : 0.13)); if (d % 30 === 0) { g.font = FONT(800, r * (CARD[d] ? 0.24 : 0.17)); g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = d === 0 ? '#ff7a5c' : '#f1f1ea'; g.fillText(CARD[d] || String(d / 10), 0, -r * 0.66); } g.restore(); } g.restore(); g.fillStyle = '#ffb02e'; g.beginPath(); g.moveTo(x, y - r * 0.42); g.lineTo(x - r * 0.05, y - r * 0.1); g.lineTo(x - r * 0.36, y + r * 0.06); g.lineTo(x - r * 0.36, y + r * 0.14); g.lineTo(x - r * 0.05, y + r * 0.08); g.lineTo(x - r * 0.04, y + r * 0.34); g.lineTo(x + r * 0.04, y + r * 0.34); g.lineTo(x + r * 0.05, y + r * 0.08); g.lineTo(x + r * 0.36, y + r * 0.14); g.lineTo(x + r * 0.36, y + r * 0.06); g.lineTo(x + r * 0.05, y - r * 0.1); g.fill(); g.fillRect(x - r * 0.02, y - r * 0.98, r * 0.04, r * 0.2); }

const A0 = 0.75 * PI, A1 = 2.25 * PI, ASI = { v0: 0, v1: 360, a0: -PI / 2 + 0.25, a1: 1.5 * PI - 0.35, step: 20, big: 60, title: 'SPEED', unit: 'KM/H', arcs: [[84, 135, '#f2f2ee'], [100, 235, '#39b36a'], [235, 330, '#ffc83a'], [330, 336, '#ff3b2e']] }, ALT = { v0: 0, v1: 1000, a0: -PI / 2, a1: 1.5 * PI, step: 50, big: 100, lab: (v) => v / 100, skipLast: 1, title: 'HEIGHT', unit: '100 M', fs: 0.22 }, VSI = { v0: -15, v1: 15, a0: 0, a1: TAU, step: 2.5, big: 5, lab: Math.abs, skipLast: 1, title: 'CLIMB', unit: 'M/S', ty: 0.1 }, RPM = { v0: 0, v1: 30, a0: A0, a1: A1, step: 2.5, big: 5, title: 'RPM', unit: 'X100', arcs: [[7, 25, '#39b36a'], [25, 27.5, '#ffc83a'], [27.5, 28, '#ff3b2e']] }, GEE = { v0: -4, v1: 8, a0: A0, a1: A1, step: 1, big: 2, title: 'G', arcs: [[-3, 7, '#39b36a'], [7, 8, '#ff3b2e']] }, SMALL = (t, l) => ({ v0: 0, v1: 4, a0: A0, a1: A1, step: 1, big: 9, title: t, arcs: [[0.4, 3.4, '#39b36a'], [3.4, 4, '#ff3b2e']] });
const LAY = {
  // [dial, x, y, radius] on a board of w x h
  six: { w: 1024, h: 390, d: [['asi', 108, 100, 74], ['hor', 276, 100, 74], ['alt', 444, 100, 74], ['rpm', 108, 286, 74], ['hdg', 276, 286, 74], ['vsi', 444, 286, 74], ['oil', 800, 78, 44], ['fuel', 912, 78, 44], ['tmp', 800, 190, 44], ['vac', 912, 190, 44]], nav: [544, 38, 176, 120] },
  sport: { w: 676, h: 328, d: [['asi', 116, 112, 84], ['hor', 338, 104, 88], ['alt', 560, 112, 84], ['rpm', 206, 262, 52], ['gee', 338, 270, 48], ['vsi', 470, 262, 52]] },
  heli: { w: 760, h: 300, d: [['asi', 96, 92, 68], ['hor', 252, 92, 72], ['alt', 408, 92, 68], ['tor', 96, 222, 50], ['hdg', 252, 222, 58], ['vsi', 408, 222, 50]], nav: [500, 30, 220, 150] },
};
// one instrument board: dial faces are painted once, then only pointers move
export class Board {
  constructor(kind) {
    const L = (this.L = LAY[kind]), c = (this.canvas = document.createElement('canvas')); c.width = L.w; c.height = L.h; this.g = c.getContext('2d'); this.key = ''; const b = (this.base = document.createElement('canvas')); b.width = L.w; b.height = L.h; const g = b.getContext('2d'), q = g.createLinearGradient(0, 0, 0, L.h);
    q.addColorStop(0, '#33373b'); q.addColorStop(1, '#23262a'); g.fillStyle = q; g.fillRect(0, 0, L.w, L.h); for (let i = 0; i < 2600; i++) { g.fillStyle = Math.random() < 0.5 ? 'rgba(255,255,255,.03)' : 'rgba(0,0,0,.07)'; g.fillRect(Math.random() * L.w, Math.random() * L.h, 1.6, 1.6); }
    for (const [n, x, y, r] of L.d) { for (const [a, e] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) { g.fillStyle = '#101214'; g.beginPath(); g.arc(x + a * r * 0.98, y + e * r * 0.98, r * 0.055, 0, TAU); g.fill(); g.fillStyle = '#5c6166'; g.fillRect(x + a * r * 0.98 - r * 0.04, y + e * r * 0.98 - 0.7, r * 0.08, 1.4); } face(g, x, y, r, { asi: ASI, alt: ALT, vsi: VSI, rpm: RPM, gee: GEE, tor: { ...RPM, v1: 100, step: 10, big: 20, title: 'ROTOR', unit: '%', arcs: [[60, 95, '#39b36a'], [95, 100, '#ffc83a']] }, oil: SMALL('OIL'), fuel: SMALL('FUEL'), tmp: SMALL('TEMP'), vac: SMALL('VAC'), hor: {}, hdg: {} }[n]); }
    if (kind === 'six') { // radios, switches, placards on the passenger side
      for (const [y, a, b2] of [[178, '118.350', '121.900'], [220, '113.70', '109.35']]) { g.fillStyle = '#0c0d0f'; g.fillRect(544, y, 176, 36); g.strokeStyle = '#474c51'; g.strokeRect(544.5, y + 0.5, 175, 35); g.fillStyle = '#ff9a3a'; g.font = FONT(700, 17); g.textAlign = 'left'; g.textBaseline = 'middle'; g.fillText(a, 566, y + 19); g.fillText(b2, 638, y + 19); for (const x of [554, 711]) { g.fillStyle = '#6b7177'; g.beginPath(); g.arc(x, y + 18, 7, 0, TAU); g.fill(); } }
      g.fillStyle = '#111315'; g.fillRect(544, 268, 176, 62); ['FUEL', 'NAV', 'STRB', 'LAND', 'PITOT'].forEach((t, i) => { const x = 562 + i * 35; g.fillStyle = '#9aa0a5'; g.fillRect(x - 6, 280, 12, 24); g.fillStyle = '#e8e8e2'; g.fillRect(x - 5, 280, 10, 11); g.font = FONT(700, 9); g.textAlign = 'center'; g.fillStyle = '#cfd3d3'; g.fillText(t, x, 318); });
      g.fillStyle = '#efeee6'; g.fillRect(784, 262, 170, 34); g.fillStyle = '#14202a'; g.font = FONT(800, 24); g.textAlign = 'center'; g.fillText('PS-7GL', 869, 280); g.fillStyle = '#17191b'; for (const x of [805, 933]) { g.beginPath(); g.arc(x, 344, 24, 0, TAU); g.fill(); g.strokeStyle = '#43484d'; g.lineWidth = 4; for (let i = -1; i < 2; i++) { g.beginPath(); g.moveTo(x - 16, 344 + i * 10); g.lineTo(x + 16, 344 + i * 10); g.stroke(); } }
    }
    this.draw({ kmh: 0, alt: 0, vs: 0, hdg: 0, pitch: 0, bank: 0, rpm: 0, n: 1, thr: 0 });
  }
  // returns true when the picture changed
  draw(s) {
    const key = [s.kmh.toFixed(0), s.alt.toFixed(0), s.vs.toFixed(1), s.hdg.toFixed(0), s.pitch.toFixed(1), s.bank.toFixed(1), (s.rpm / 20).toFixed(0), s.n.toFixed(1), s.home ? s.home.dist.toFixed(0) + '/' + s.home.dir.toFixed(0) : ''].join(); if (key === this.key) return false; this.key = key; const g = this.g, L = this.L, on = s.rpm > 60; g.drawImage(this.base, 0, 0);
    for (const [n, x, y, r] of L.d) switch (n) {
      case 'asi': needle(g, x, y, r * 0.86, at(s.kmh, ASI.a0, ASI.a1, 0, 360)); break;
      case 'alt': needle(g, x, y, r * 0.5, -PI / 2 + (s.alt / 10000) * TAU * 1, '#cfd2d2', 0.09); needle(g, x, y, r * 0.86, -PI / 2 + ((s.alt % 1000) / 1000) * TAU); break;
      case 'vsi': needle(g, x, y, r * 0.84, PI + clamp(s.vs, -15, 15) / 15 * PI * 0.94); break;
      case 'rpm': needle(g, x, y, r * 0.84, at(s.rpm / 100, A0, A1, 0, 30)); break;
      case 'tor': needle(g, x, y, r * 0.84, at(s.rpm, A0, A1, 0, 100)); break;
      case 'gee': needle(g, x, y, r * 0.84, at(s.n, A0, A1, -4, 8)); break;
      case 'hor': horizon(g, x, y, r * 0.97, s.pitch, s.bank); break;
      case 'hdg': rose(g, x, y, r, s.hdg); break;
      default: needle(g, x, y, r * 0.8, at(on ? { oil: 2.3, fuel: 2.9, tmp: 1.8, vac: 2.1 }[n] : 0, A0, A1, 0, 4));
    }
    if (L.nav) { const [x, y, w, h] = L.nav; g.fillStyle = '#06141c'; g.fillRect(x, y, w, h); g.strokeStyle = '#3c4247'; g.lineWidth = 4; g.strokeRect(x, y, w, h); g.fillStyle = '#7fe6ff'; g.font = FONT(700, 15); g.textAlign = 'left'; g.textBaseline = 'middle'; g.fillText(`TRK ${String(Math.round(s.hdg) % 360).padStart(3, '0')}`, x + 12, y + 18); if (s.home) { g.fillText(`RWY ${(s.home.dist / 1000).toFixed(1)} KM`, x + 12, y + h - 16); g.save(); g.translate(x + w * 0.72, y + h * 0.5); g.rotate(s.home.dir * D); g.fillStyle = '#ff6fd0'; g.beginPath(); g.moveTo(0, -30); g.lineTo(14, 16); g.lineTo(0, 7); g.lineTo(-14, 16); g.fill(); g.restore(); } }
    return true;
  }
}

// ---------------------------------------------------------------- the display on the screen
const CSS = `
#hwfl{position:fixed;right:max(26px,env(safe-area-inset-right));bottom:max(22px,env(safe-area-inset-bottom));z-index:11;pointer-events:none;display:none;filter:drop-shadow(0 1px 3px rgba(0,0,0,.75))}
#hwfl canvas{display:block}
#hwflw{position:fixed;left:50%;top:max(17%,152px);transform:translateX(-50%);z-index:12;pointer-events:none;text-align:center;display:none;white-space:nowrap}
#hwflw b{display:inline-block;font:400 30px/1 Anton,Impact,sans-serif;letter-spacing:.08em;color:#fff;background:rgba(205,32,26,.88);padding:8px 18px 9px;border-radius:5px;opacity:0;transition:opacity .12s}
#hwflw b.soft{background:rgba(20,24,30,.72);color:#ffd84a}
#hwflw span{display:block;margin-top:10px;font:600 17px/1.35 Inter,system-ui,sans-serif;color:#fff;text-shadow:0 1px 3px #000,0 0 8px rgba(0,0,0,.6);opacity:0;transition:opacity .35s;white-space:normal;max-width:min(560px,86vw)}
#hwflw span b{all:unset;color:#ffd84a}
.hwfla{position:fixed;left:0;top:0;z-index:9;pointer-events:none;display:none;will-change:transform}
.hwfla svg{display:block;filter:drop-shadow(0 0 2px rgba(0,0,0,.8))}
body.hwflying .hud-br{bottom:calc(max(24px,env(safe-area-inset-bottom)) + 176px)}
body.hwflying:not(.touch) .hud-sub{left:calc((100vw - 356px + 17.5em) / 2);max-width:min(40em,calc(100vw - 356px - 19em))}
body.hwflying .hud-dot,body.hwflying .hud-xh{display:none}
.touch #hwfl{right:auto;left:max(14px,env(safe-area-inset-left));bottom:auto;top:calc(max(10px,env(safe-area-inset-top)) + 4px);transform:scale(.74);transform-origin:0 0}
.touch.hwhelp #hwfl{opacity:0}
.touch #hwflw{top:64px}.touch #hwflw b{font-size:22px}.touch #hwflw span{font-size:14px}
body.touch.hwflying .hud-br{bottom:calc(max(16px,env(safe-area-inset-bottom)) + 156px)}
@media (orientation:portrait){.touch #hwfl{top:calc(max(10px,env(safe-area-inset-top)) + 46px)}.touch #hwflw{top:24%}}
@media (max-height:480px){.touch #hwfl{transform:scale(.62)}}
`;
const W = 330, H = 164;
export class FlightHud {
  constructor(g) { this.g = g; this.t = 0; this.k = ''; this.tipT = 0; this.tips = {}; }
  init() {
    const s = document.createElement('style'); s.textContent = CSS; document.head.append(s); const el = (this.el = document.createElement('div')); el.id = 'hwfl'; const c = (this.c = document.createElement('canvas')), r = (this.r = Math.min(2, Math.max(1, window.devicePixelRatio || 1))); c.width = W * r; c.height = H * r; c.style.cssText = `width:${W}px;height:${H}px`; el.append(c); this.x = c.getContext('2d'); this.x.scale(r, r);
    const w = (this.w = document.createElement('div')); w.id = 'hwflw'; w.innerHTML = '<b></b><span></span>'; this.wb = w.firstChild; this.ws = w.lastChild;
    const mk = (svg) => { const e = document.createElement('div'); e.className = 'hwfla'; e.innerHTML = svg; document.body.append(e); return e; };
    this.aimEl = mk('<svg width="44" height="44" viewBox="-22 -22 44 44" style="margin:-22px"><circle r="15" fill="none" stroke="#fff" stroke-width="2" opacity=".92"/><circle r="2" fill="#fff"/></svg>'); this.noseEl = mk('<svg width="44" height="20" viewBox="-22 -10 44 20" style="margin:-10px -22px"><path d="M-20 0H-8L-4 5M20 0H8L4 5" fill="none" stroke="#ffd84a" stroke-width="2.4" stroke-linecap="round"/><circle r="1.8" fill="#ffd84a"/></svg>');
    this.landEl = mk('<svg width="72" height="40" viewBox="-36 -20 72 40" style="margin:-20px -36px"><path d="M-11 -5L-24 11M11 -5L24 11M0 3V9M0 -5V-1" fill="none" stroke="#ff6fd0" stroke-width="3" stroke-linecap="round"/></svg>'); document.body.append(el, w);
  }
  // show a short tip once per flight (key), or a few times over the whole game (max)
  tip(key, html, sec = 5, max = 3) { const n = this.tips[key] || 0; if (n >= max || (this.tipT > 0 && this.tipK !== key)) return; if (this.tipK === key && this.tipT > 0) return; this.tips[key] = n + 1; this.tipK = key; this.tipT = sec; this.ws.innerHTML = html; this.ws.style.opacity = 1; }
  clearTip(key) { if (this.tipT > 0 && (!key || this.tipK === key)) this.tipT = 0.001; }
  warn(text, soft) { const k = text + (soft ? 1 : 0); if (k === this.wk) return; this.wk = k; if (text) { this.wb.textContent = text; this.wb.className = soft ? 'soft' : ''; } this.wb.style.opacity = text ? 1 : 0; }
  // screen marks: where you steer to, and where the aircraft is really going
  mark(e, v) { const s = v ? `translate(${Math.round(v.x * 2) / 2}px,${Math.round(v.y * 2) / 2}px)` : ''; if (e.k === s) return; e.k = s; e.style.display = v ? 'block' : 'none'; if (v) e.style.transform = s; }
  hide() { if (!this.on) return; this.on = false; this.el.style.display = this.w.style.display = 'none'; this.mark(this.aimEl, null); this.mark(this.noseEl, null); this.mark(this.landEl, null); document.body.classList.remove('hwflying'); this.warn(''); this.tipT = 0; this.ws.style.opacity = 0; }
  update(dt, s) {
    const G = this.g; if (!s || G.state !== 'play' || G.paused || (G.hud && G.hud.mapOpen)) return this.hide(); if (!this.el) this.init(); if (!this.on) { this.on = true; this.el.style.display = this.w.style.display = 'block'; document.body.classList.add('hwflying'); this.k = ''; }
    if (this.tipT > 0 && (this.tipT -= dt) <= 0) this.ws.style.opacity = 0; if ((this.t -= dt) > 0) return; this.t = 0.045; const h = G.touch && G.touch.enabled && G.hud.el.help.style.opacity === '1'; if (h !== this.hh) { this.hh = h; document.body.classList.toggle('hwhelp', !!h); }
    const k = [s.kmh.toFixed(0), s.alt.toFixed(0), s.vs.toFixed(0), s.hdg.toFixed(0), s.pitch.toFixed(0), s.bank.toFixed(0), (s.thr * 50).toFixed(0), s.flap > 0.3, s.brake, (s.health / 4).toFixed(0), s.note || '', s.inside, s.land ? s.land.word + (s.land.high * 16).toFixed(0) : ''].join(); if (k === this.k) return; this.k = k; this.draw(s);
  }
  // in the cockpit the real dials do the work: only the two big numbers stay
  small(s, g) { const n = (v, u, x) => { g.textAlign = 'right'; g.fillStyle = '#fff'; g.font = '400 30px Anton, Impact, sans-serif'; g.fillText(v, x, 152); g.textAlign = 'left'; g.font = FONT(700, 11); g.fillStyle = 'rgba(255,255,255,.8)'; g.fillText(u, x + 5, 152); }; n(String(Math.round(s.kmh)), 'KM/H', 205); n(String(Math.max(0, Math.round(s.alt))), 'M', 305); const L = s.land; if (s.note || s.brake || L) { g.textAlign = 'right'; g.fillStyle = L && !s.note && !s.brake ? (L.word === 'GOOD' ? '#7fe3a1' : '#ffb02e') : '#9fe0ff'; g.font = FONT(700, 12); g.fillText(s.note || (s.brake ? 'BRAKES' : L.word === 'GOOD' ? 'ON COURSE' : L.word), 318, 118); } }
  // the way down to the runway: a ladder with a diamond (above the middle = you are too high) and one plain word
  glide(g, L, x, y) {
    const good = L.word === 'GOOD', c = good ? '#7fe3a1' : '#ffb02e'; g.fillStyle = 'rgba(0,0,0,.45)'; g.fillRect(x - 5, y - 40, 10, 80); g.fillStyle = 'rgba(255,255,255,.75)'; for (const q of [-1, -0.5, 0.5, 1]) g.fillRect(x - 3, y + q * 34 - 0.5, 6, 1.5); g.fillRect(x - 6, y - 1, 12, 2);
    const e = y - clamp(L.high, -1, 1) * 34; g.fillStyle = c; g.beginPath(); g.moveTo(x, e - 6); g.lineTo(x + 5.5, e); g.lineTo(x, e + 6); g.lineTo(x - 5.5, e); g.fill();
  }
  draw(s) {
    const g = this.x, cx = W / 2; g.clearRect(0, 0, W, H); g.textBaseline = 'alphabetic'; if (s.inside) return this.small(s, g);
    // heading strip
    g.save(); g.beginPath(); g.rect(55, 0, W - 110, 22); g.clip(); g.font = FONT(700, 11); g.textAlign = 'center'; for (let d = -60; d <= 60; d += 5) { const h = Math.round((s.hdg + d) / 5) * 5, x = cx + (h - s.hdg) * 1.75, q = ((h % 360) + 360) % 360, big = q % 30 === 0; g.globalAlpha = clamp(1.15 - Math.abs(x - cx) / 112, 0, 1); g.fillStyle = CARD[q] ? '#ffd84a' : '#fff'; if (big) g.fillText(CARD[q] || String(q), x, 11); else g.fillRect(x - 0.5, 4, 1, 5); g.fillRect(x - 0.5, 15, 1, big ? 6 : 3); } g.restore(); g.fillStyle = '#ffd84a'; g.beginPath(); g.moveTo(cx, 20); g.lineTo(cx - 4, 27); g.lineTo(cx + 4, 27); g.fill();
    horizon(g, cx, 78, 47, s.pitch, s.bank, true); g.strokeStyle = 'rgba(0,0,0,.55)'; g.lineWidth = 2; g.beginPath(); g.arc(cx, 78, 48, 0, TAU); g.stroke();
    const num = (v, x, al) => { g.font = '400 42px Anton, Impact, sans-serif'; g.textAlign = al; g.fillStyle = '#fff'; g.fillText(v, x, 88); }, sm = (t, x, y, al, c = 'rgba(255,255,255,.85)') => { g.font = FONT(700, 12); g.textAlign = al; g.fillStyle = c; g.fillText(t, x, y); };
    num(String(Math.round(s.kmh)), cx - 60, 'right'); sm('KM/H', cx - 60, 105, 'right'); num(String(Math.max(0, Math.round(s.alt))), cx + 60, 'left'); sm(`M  ${s.vs >= 0 ? '▲' : '▼'}${Math.abs(s.vs).toFixed(0)}`, cx + 60, 105, 'left', s.vs < -7 ? '#ff8d6b' : undefined);
    // throttle (or rotor lift) and damage
    g.fillStyle = 'rgba(0,0,0,.5)'; g.fillRect(cx - 110, 137, 220, 7); g.fillStyle = s.thr > 0.985 ? '#ff9a3a' : '#ffd84a'; if (s.kind === 'heli') g.fillRect(cx + Math.min(0, s.thr) * 110, 137, Math.abs(s.thr) * 110, 7); else g.fillRect(cx - 110, 137, 220 * s.thr, 7); g.fillStyle = 'rgba(255,255,255,.4)'; for (const x of [0.25, 0.5, 0.75]) g.fillRect(cx - 110 + 220 * x, 137, 1, 7); if (s.health < 96) { g.fillStyle = 'rgba(0,0,0,.5)'; g.fillRect(cx - 110, 148, 220, 4); g.fillStyle = s.health < 35 ? '#e0473a' : '#e8a33d'; g.fillRect(cx - 110, 148, (220 * Math.max(0, s.health)) / 100, 4); }
    sm(s.kind === 'heli' ? 'LIFT' : 'THROTTLE', cx - 110, 132, 'left'); const L = s.land, n = s.note || (s.brake ? 'BRAKES' : L ? (L.word === 'GOOD' ? 'ON COURSE' : L.word) : s.flap > 0.3 ? 'FLAPS' : ''); if (n) sm(n, cx + 110, 132, 'right', L && !s.brake && !s.note ? (L.word === 'GOOD' ? '#7fe3a1' : '#ffb02e') : '#9fe0ff'); if (L) this.glide(g, L, 8, 78);
  }
}
