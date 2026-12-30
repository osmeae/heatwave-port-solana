// The maps: the small one in the corner and the big one on M. Both are drawn as shapes in metres straight from the city layout,
// so they stay sharp at every zoom and need no large pictures in memory. Also here: the route along the roads and the player's own marker.
import { MAP, districtOf, westPlace } from '../world/citygen.js';
import { clamp, damp } from '../core/utils.js';
import { HWX } from '../core/hooks.js';
import { icon } from './icons.js';
import { glyph } from './prompts.js';
import { MapPicture, K as PIC } from './mappic.js';

const PI = Math.PI, C = {
  sea: PIC.sea, shallow: '#2b6c8f', sand: '#84744f', land: '#241f31', block: '#312b42', lot: '#3a3350', tower: '#453d60', park: '#2f6a48', lawn: '#34503f', plaza: '#4a4362', pool: '#55b9da',
  casing: '#120e19', street: '#8f93a8', avenue: '#b9bdce', median: '#3d6b4c', deck: '#8d7150', gold: '#ffcf4a', pink: '#ff6fb3', dark: '#16101f',
};
const PLACE = { garage: ['wrench', 'Respray and car park'], store: ['bag', 'Snacks'], diner: ['food', 'Food'], gym: ['gym', 'Gym'], hotel: ['bed', 'Hotel'], club: ['music', 'Club'], bout: ['shirt', 'Clothes'], apt: ['house', 'Your home or a flat for sale'], terminal: ['plane', 'Airport'] };
const ACT = { R: 'aim', '⚑': 'flag', C: 'box', '!': 'alert' };
const metres = (d) => (d < 995 ? `${Math.max(0, Math.round(d / 10) * 10)} m` : `${(d / 1000).toFixed(1)} km`);

// ---------------------------------------------------------------- roads as a net, and the way through it
class Roads {
  constructor(city) {
    const N = (this.nodes = city.nodes.map((n) => ({ x: n.x, z: n.z }))), E = (this.edges = []); // edge: [node, node, axis] with axis 0 = north-south
    const link = (list, axis) => { for (let i = 1; i < list.length; i++) E.push([list[i - 1], list[i], axis]); }, by = (f, k) => city.nodes.map((n, i) => i).filter((i) => f(city.nodes[i])).sort((a, b) => N[a][k] - N[b][k]);
    for (const r of city.xr) link(by((n) => n.xr === r, 'z'), 0); for (const r of city.zr) link(by((n) => n.zr === r, 'x'), 1);
    // the road out to the airfield, and through its car park to Isla Brava
    const gate = N.findIndex((n) => n.x === city.xr[0].pos && n.z === -80), isle = city.isle ? city.isle.nodes[0].id : -1; if (gate >= 0) { const a = N.push({ x: -818, z: -80 }) - 1, b = N.push({ x: -818, z: 104 }) - 1; E.push([a, gate, 1], [a, b, 0]); if (isle >= 0) { const c = N.push({ x: -892, z: 104 }) - 1; E.push([c, b, 1], [c, isle, 0]); } }
    this.at = N.map(() => []); E.forEach((e, i) => { this.at[e[0]].push(i); this.at[e[1]].push(i); });
  }
  near(x, z) {
    let best = null, bd = 1 / 0; const N = this.nodes;
    for (let i = 0; i < this.edges.length; i++) { const [a, b, ax] = this.edges[i], A = N[a], B = N[b], px = ax ? clamp(x, A.x, B.x) : A.x, pz = ax ? A.z : clamp(z, A.z, B.z), d = (px - x) ** 2 + (pz - z) ** 2; if (d < bd) { bd = d; best = { i, x: px, z: pz }; } }
    best.d = Math.sqrt(bd); return best;
  }
  // points from one place to another, with few turns; dir = the way the car faces (no U-turn if it can be helped)
  way(ax, az, bx, bz, dir) {
    const N = this.nodes, S = this.near(ax, az), T = this.near(bx, bz), out = [{ x: S.x, z: S.z }], len = (p, q) => Math.abs(p.x - q.x) + Math.abs(p.z - q.z); let L = 0;
    if (S.i === T.i) { out.push({ x: T.x, z: T.z }); L = len(S, T); } else {
      const n = N.length, D = new Float64Array(n * 2).fill(1e9), P = new Int32Array(n * 2).fill(-1), done = new Uint8Array(n * 2), [sa, sb, sx] = this.edges[S.i], [ta, tb, tx] = this.edges[T.i];
      for (const q of [sa, sb]) { const p = N[q], back = dir !== undefined && (p.x - S.x) * Math.sin(dir) + (p.z - S.z) * Math.cos(dir) < -1; D[q * 2 + sx] = len(S, p) + (back ? 90 : 0); }
      let end = -1, best = 1e9;
      for (;;) {
        let u = -1, d = best; for (let i = 0; i < D.length; i++) if (!done[i] && D[i] < d) { d = D[i]; u = i; } if (u < 0) break; done[u] = 1; const k = u >> 1, ax0 = u & 1;
        if (k === ta || k === tb) { const c = d + len(N[k], T) + (ax0 !== tx ? 25 : 0); if (c < best) { best = c; end = u; } }
        for (const ei of this.at[k]) { const [a, b, x1] = this.edges[ei], v = a === k ? b : a, c = d + len(N[k], N[v]) + (x1 !== ax0 ? 25 : 0), j = v * 2 + x1; if (c < D[j]) { D[j] = c; P[j] = u; } }
      }
      const mid = []; for (let u = end; u >= 0; u = P[u]) mid.push(N[u >> 1]); mid.reverse(); for (const p of mid) out.push({ x: p.x, z: p.z }); out.push({ x: T.x, z: T.z });
      for (let i = 1; i < out.length; i++) L += len(out[i - 1], out[i]);
    }
    return { pts: out, len: L + S.d + T.d, off: T.d };
  }
}

export class Maps {
  constructor(hud) {
    const g = (this.g = hud.g), c = g.city; this.hud = hud; this.roads = new Roads(c); this.lots = new Map(); for (const L of c.lots) { const l = this.lots.get(L.block) || []; l.push(L); this.lots.set(L.block, l); }
    this.mark = null; this.path = null; this.pathT = 0; this.zoom = 1; this.key = 0; this.pk = ''; this.zoomU = 1;
  }

  // ---------------- the country from above (mappic.js), in metres; r = how far to draw around (x, z), k = pixels per metre ----------------
  city(q, x, z, r, k, ms) { this.pic ||= new MapPicture(this.g); return this.pic.draw(q, x - r, z - r, x + r, z + r, k, ms); }

  // ---------------- markers: every kind has its own shape and sign, never only a colour ----------------
  marker(q, x, y, b, s = 1) {
    const disc = (r, f, l = C.dark) => { q.beginPath(); q.arc(x, y, r * s, 0, 6.2832); q.fillStyle = f; q.fill(); q.lineWidth = 1.8 * s; q.strokeStyle = l; q.stroke(); }, box = (r, f, l = C.dark) => { q.beginPath(); q.roundRect(x - r * s, y - r * s, 2 * r * s, 2 * r * s, 2.6 * s); q.fillStyle = f; q.fill(); q.lineWidth = 1.8 * s; q.strokeStyle = l; q.stroke(); };
    const sign = (n, r, f) => { q.fillStyle = f; icon(q, n, x, y, r * s); }, text = (t, r, f) => { q.fillStyle = f; q.font = `800 ${(r * s).toFixed(1)}px Inter, sans-serif`; q.textAlign = 'center'; q.textBaseline = 'middle'; q.fillText(t, x, y + 0.6 * s); };
    const poly = (p, f, l = C.dark) => { q.beginPath(); p.forEach(([a, c], i) => (i ? q.lineTo(x + a * s, y + c * s) : q.moveTo(x + a * s, y + c * s))); q.closePath(); q.lineJoin = 'round'; q.lineWidth = 2 * s; q.strokeStyle = l; q.stroke(); q.fillStyle = f; q.fill(); };
    switch (b.kind) {
      case 'mission': disc(8, C.gold); text(b.label || '!', (b.label || '').length > 1 ? 9 : 10.5, C.dark); break;
      case 'checkpoint': poly([[0, -9.5], [9.5, 0], [0, 9.5], [-9.5, 0]], C.gold); disc(2.4, C.dark, C.dark); break;
      case 'mark': q.fillStyle = C.dark; icon(q, 'pin', x, y - 9 * s, 25 * s); q.fillStyle = C.pink; icon(q, 'pin', x, y - 9 * s, 20 * s); break;
      case 'car': box(8, '#35dcf5'); sign('car', 13, C.dark); break;
      case 'police': case 'cop': { const r = b.kind === 'cop' ? 4 : 6; disc(r, '#ff4d4d', '#fff'); q.beginPath(); q.arc(x, y, r * s * 0.86, -PI / 2, PI / 2); q.fillStyle = '#3f7dff'; q.fill(); break; }
      case 'heli': case 'plane': case 'boat': disc(8, '#2f6fe8', '#fff'); sign(b.kind, 12.5, '#fff'); break;
      case 'hwact': box(7.6, C.dark, b.col || '#3aa0e0'); sign(ACT[b.ic] || 'star', 12, '#fff'); break;
      case 'hwjump': poly([[-7, 5], [7, 5], [7, -5]], '#ff9f3a'); break;
      case 'hwtok': disc(6, C.dark, '#ffc83a'); sign('sun', 10, '#ffc83a'); break;
      case 'hwfoe': poly([[-6, -4.5], [6, -4.5], [0, 6]], '#ff4a3c'); break;
      case 'hwally': disc(6, '#4fd977'); sign('person', 9, C.dark); break;
      case 'hwgun': box(6, b.own ? '#7a6a55' : '#ffb04d'); sign('gun', 10.5, C.dark); break;
      case 'hwshop': box(8, '#e2553f'); sign('gun', 13, '#fff'); break;
      case 'hwlife': disc(7.4, '#ff8a3d', '#fff'); text(b.ic && b.ic.length < 3 ? b.ic : '!', 10, C.dark); break;
      case 'place': disc(7.6, C.dark, '#b9a5ff'); sign(b.icon, 11.5, '#efe9ff'); break;
      case 'fun': disc(7.8, '#ff5fa8', '#fff'); sign('star', 12, '#fff'); break;
      default: this.hud.blip(q, x, y, b, s);
    }
    if (b.dy) poly(b.dy > 0 ? [[8, -7], [13, -7], [10.5, -11.5]] : [[8, -11.5], [13, -11.5], [10.5, -7]], '#fff');
  }
  arrow(q, x, y, turn, s) { q.save(); q.translate(x, y); q.rotate(turn); q.beginPath(); q.moveTo(0, -s); q.lineTo(s * 0.74, s * 0.82); q.lineTo(0, s * 0.42); q.lineTo(-s * 0.74, s * 0.82); q.closePath(); q.lineJoin = 'round'; q.lineWidth = s * 0.36; q.strokeStyle = C.dark; q.stroke(); q.fillStyle = '#fff'; q.fill(); q.restore(); }

  // ---------------- where to go ----------------
  // the player's own marker first, then the goal of the running job, then the first goal of a new player
  target() {
    if (HWX.goal) return HWX.goal; if (this.mark) return this.mark; const M = this.g.missions; // HWX.goal: the next flag of a race (features/rivals)
    if (M.active || M.hwAct) { const l = this.all || this.g.hud.blips(), t = l.find((b) => b.kind === 'checkpoint') || l.find((b) => b.kind === 'car'); return t || null; }
    return this.hud.goal || null;
  }
  setMark(x, z, name = '') { this.mark = x === null ? null : { x, z, kind: 'mark', name }; this.pathT = 0; this.g.audio.play('menu', { vol: 0.5 }); }
  track(dt) {
    const p = this.g.player, P = p.renderPos, t = this.target(), st = p.state, craft = st === 'craft' || st === 'swim'; this.goalNow = t; if (!t) { this.path = null; return; }
    const d = Math.hypot(t.x - P.x, t.z - P.z);
    if (t === this.mark && d < (st === 'foot' ? 10 : craft ? 45 : 20)) { this.mark = null; this.path = null; this.hud.notify('You are at your marker.', 'pin'); return; }
    if ((this.pathT -= dt) > 0 && this.path && Math.hypot(this.path.tx - t.x, this.path.tz - t.z) < 4) return; this.pathT = 0.5;
    if (craft || d < 26) this.path = { pts: [{ x: P.x, z: P.z }, { x: t.x, z: t.z }], len: d, line: true };
    else { const v = st === 'car' && p.vehicle, w = this.roads.way(P.x, P.z, t.x, t.z, v ? v.yaw() : undefined); this.path = w.len > d * 3 && d < 90 ? { pts: [{ x: P.x, z: P.z }, { x: t.x, z: t.z }], len: d, line: true } : w; }
    this.path.tx = t.x; this.path.tz = t.z;
  }
  route(q, k, P, fat = 1) {
    const w = this.path, t = this.goalNow; if (!w || !t || w.pts.length < 2) return; const a = w.pts, own = t.kind === 'mark'; q.save(); q.lineCap = q.lineJoin = 'round';
    const line = () => {
      q.beginPath(); const A = a[0], B = a[1], l2 = (B.x - A.x) ** 2 + (B.z - A.z) ** 2 || 1, f = w.line ? 0 : clamp(((P.x - A.x) * (B.x - A.x) + (P.z - A.z) * (B.z - A.z)) / l2, 0, 1); // starts next to the player, not where they were half a second ago
      if (w.line) q.moveTo(P.x, P.z); else q.moveTo(A.x + (B.x - A.x) * f, A.z + (B.z - A.z) * f); for (let i = 1; i < a.length; i++) q.lineTo(a[i].x, a[i].z);
    };
    line(); q.lineWidth = (8.4 * fat) / k; q.strokeStyle = C.dark; q.stroke(); q.setLineDash(own || w.line ? [7 / k, 6.5 / k] : []); q.lineWidth = (5.2 * fat) / k; q.strokeStyle = own ? '#ff4fa3' : '#ffb400'; q.stroke();
    const e = a[a.length - 1]; if (!w.line && Math.hypot(e.x - t.x, e.z - t.z) > 5) { q.setLineDash([2 / k, 6 / k]); q.beginPath(); q.moveTo(e.x, e.z); q.lineTo(t.x, t.z); q.lineWidth = 3.4 / k; q.stroke(); } q.restore();
  }

  // ---------------- the small map ----------------
  mini(cv, q, dpr) {
    const g = this.g, p = g.player, P = p.renderPos, W = cv.width, H = cv.height, v = p.state === 'car' ? p.vehicle : null, craft = p.state === 'craft' && p.craft, air = craft && !craft.isBoat, h = air ? Math.max(0, craft.isPlane && craft.mode !== 'air' ? 0 : craft.agl || 0) : 0, yaw = g.cam.yaw, u = this.zoomU * dpr;
    const sp = v ? Math.abs(v.speed) : 0, want = air ? clamp(0.62 - h * 0.0012, 0.2, 0.62) : craft ? 0.62 : v ? clamp(0.9 - sp * 0.011, 0.46, 0.9) : 1.05; this.zoom = g.settings.motion === 0 ? want : damp(this.zoom, want, 2, 1 / 30);
    const head = v ? v.yaw() : p.heading, pol = g.police, B = (this.all = g.hud.blips()), t = this.goalNow; let key = 7; const add = (x, k = 2) => { key = (Math.imul(key, 31) + Math.round(x * k)) | 0; };
    add(P.x, 4); add(P.z, 4); add(yaw, 300); add(this.zoom, 300); add(head, 60); add(W); add(h); add(B.length); if (t) { add(t.x); add(t.z); } add(this.path ? this.path.len / 10 : 0); for (const b of B) { add(b.x); add(b.z); } if (B.some((b) => b.kind === 'hwlife')) add(performance.now() / 120, 1);
    const pk = pol.ui && pol.ui.ready ? pol.ui.mapKey() : ''; if (key === this.key && pk === this.pk) return false; this.key = key; this.pk = pk;
    const k = this.zoom * u, cx = W / 2, cy = H * 0.62, turn = yaw + PI, r = Math.hypot(cx, cy) / k + 6; q.fillStyle = C.sea; q.fillRect(0, 0, W, H);
    q.save(); q.translate(cx, cy); q.rotate(turn); q.scale(k, k); q.save(); q.translate(-P.x, -P.z); if (this.city(q, P.x, P.z, r, k, 5)) this.key = 0; this.route(q, k, P); q.restore();
    if (pol.ui && pol.ui.ready) pol.ui.drawMap(q, P, k); q.restore();
    { const R = 52 * u, f = q.createRadialGradient(cx, cy, 4 * u, cx, cy, R); f.addColorStop(0, 'rgba(255,255,255,.42)'); f.addColorStop(1, 'rgba(255,255,255,0)'); q.fillStyle = f; q.beginPath(); q.moveTo(cx, cy); q.arc(cx, cy, R, -PI / 2 - 0.55, -PI / 2 + 0.55); q.fill(); } // where the camera looks
    const ca = Math.cos(turn), sa = Math.sin(turn), m = 11 * u, put = (b, edge) => {
      const dx = (b.x - P.x) * k, dz = (b.z - P.z) * k; let x = dx * ca - dz * sa, y = dx * sa + dz * ca; const f = Math.max(Math.abs(x) / (cx - m), y > 0 ? y / (H - cy - m) : -y / (cy - m), 1); if (f > 1 && !edge) { if (f > 1.12) return; } else if (f > 1) { x /= f; y /= f; }
      b.dy = b.y !== undefined && Math.abs(b.y - P.y) > 8 ? Math.sign(b.y - P.y) : 0; this.marker(q, cx + x, cy + y, b, u * (b.kind === 'mission' || b.kind === 'checkpoint' ? 0.95 : 0.85));
    };
    // only what matters keeps a place at the edge: the goal, and the nearest job while nothing is running
    let near = null, nd = 1e9; if (!t) for (const b of B) if (!b.kind || b.kind === 'mission') { const d = (b.x - P.x) ** 2 + (b.z - P.z) ** 2; if (d < nd) { nd = d; near = b; } }
    for (const b of B) { if (!b.kind) b.kind = 'mission'; if (b === t || (t && b.x === t.x && b.z === t.z)) continue; put(b, b === near); }
    for (const b of this.places()) put(b, false); if (t) put(t, true);
    this.arrow(q, cx, cy, -(head - yaw + PI) + PI, 9.5 * u);
    // the name of the street or place, on a dark edge at the top
    { const t = this.here(P), g2 = q.createLinearGradient(0, 0, 0, 24 * u); g2.addColorStop(0, 'rgba(14,16,28,.82)'); g2.addColorStop(0.62, 'rgba(14,16,28,.6)'); g2.addColorStop(1, 'rgba(14,16,28,0)'); q.fillStyle = g2; q.fillRect(0, 0, W, 24 * u); q.font = `700 ${(10.6 * u).toFixed(1)}px Inter, sans-serif`; q.textAlign = 'left'; q.textBaseline = 'middle'; q.fillStyle = '#fff'; q.fillText(t, 8 * u, 9.5 * u, W - 16 * u); }
    // small signs: how far to go, how high up
    const tag = (s, x, right) => { q.font = `800 ${(11 * u).toFixed(1)}px Inter, sans-serif`; const w = q.measureText(s).width + 12 * u, hh = 17 * u, x0 = right ? W - w - 5 * u : x, y0 = H - hh - 5 * u; q.fillStyle = 'rgba(18,14,25,.84)'; q.beginPath(); q.roundRect(x0, y0, w, hh, 4 * u); q.fill(); q.fillStyle = '#fff'; q.textAlign = 'left'; q.textBaseline = 'middle'; q.fillText(s, x0 + 6 * u, y0 + hh / 2 + 0.6 * u); };
    if (t && this.path) tag(metres(this.path.len), 0, true); if (air) tag(`▲ ${Math.round(h)} m`, 5 * u, false);
    // north
    { let nx = Math.sin(turn), ny = -Math.cos(turn); const n = Math.min((cx - 9 * u) / Math.abs(nx || 1e-6), ny > 0 ? (H - cy - 9 * u) / ny : (cy - 27 * u) / -(ny || -1e-6)); const X = cx + nx * n; let Y = cy + ny * n; if (Y > H - 30 * u && ((t && X > W - 70 * u) || (air && X < 78 * u))) Y = H - 34 * u; q.beginPath(); q.arc(X, Y, 7.4 * u, 0, 6.2832); q.fillStyle = 'rgba(18,14,25,.82)'; q.fill(); q.fillStyle = '#fff'; q.font = `800 ${(9.5 * u).toFixed(1)}px Inter, sans-serif`; q.textAlign = 'center'; q.textBaseline = 'middle'; q.fillText('N', X, Y + 0.6 * u); }
    return true;
  }
  // name of the street, else of the place, and the part of town
  hereAt(x, z) { const o = this.hr; this.hr = null; const t = this.here({ x, z }); this.hr = o; return t; }
  here(P) {
    const o = this.hr; if (o && Math.abs(o.x - P.x) + Math.abs(o.z - P.z) < 4) return o.t; const w = westPlace(P.x, P.z), D = HWX.saves && HWX.saves.districts, part = (D && D[P.x > 430 ? 'beach' : w || districtOf(P.x, P.z)]) || 'Port Solana'; let n = '', bd = 13;
    for (const r of this.g.city.roads) { const z = r.axis === 'z', d = Math.abs((z ? P.x : P.z) - r.pos), a = z ? P.z : P.x; if (d < bd && a > r.a0 - 8 && a < r.a1 + 8) { bd = d; n = r.name || ''; } } const t = n && n !== part ? `${n}  ·  ${part}` : part; this.hr = { x: P.x, z: P.z, t }; return t;
  }
  // shops and other places to visit
  places() {
    const S = HWX.interiors && HWX.interiors.sites, F = HWX.west && HWX.west.fun && HWX.west.fun.rides; if (!S) return []; if (this.pl && this.pl.n === S.length) return this.pl;
    const l = []; for (const s of S) { const d = PLACE[s.key || (s.d && s.d.key) || s.kind]; if (d && s.x !== undefined) l.push({ kind: 'place', icon: d[0], x: s.x, z: s.z, name: `${nice(s.name)}: ${d[1].toLowerCase()}` }); } for (const r of Object.values(F || {})) l.push({ kind: 'fun', x: r.gate[0], z: r.gate[1], name: `${r.name}: ride` }); l.push(...(HWX.west && HWX.west.spots) || []); l.n = S.length; return (this.pl = l);
  }
  nameOf(b) {
    if (b.name) return b.name; const M = this.g.missions, A = HWX.mis && HWX.mis.acts;
    switch (b.kind) {
      case 'mission': { const d = M.defs.find((x) => x.label === b.label && x.x === b.x); return d ? nice(d.title) + (M.done.includes(d.id) ? ' (done)' : ` · $${d.reward.toLocaleString('en-US')}`) : 'Mission'; }
      case 'hwact': { const a = A && A.find((x) => x.x === b.x && x.z === b.z); return a ? a.name : 'Side job'; }
      default: return LEGEND.reduce((r, l) => r || (l[0].kind === b.kind ? l[1] : ''), '') || '';
    }
  }
}
const nice = (s) => String(s || '').toLowerCase().replace(/(^|[\s-])\S|\d[a-z]\b/g, (m) => m.toUpperCase());

export const LEGEND = [
  [{ kind: 'you' }, 'You'], [{ kind: 'mark' }, 'Your marker'], [{ kind: 'checkpoint' }, 'Where to go now'], [{ kind: 'mission', label: '1' }, 'Mission'], [{ kind: 'hwact', ic: '⚑', col: '#3aa0e0' }, 'Side job'], [{ kind: 'car' }, 'Car for the job'],
  [{ kind: 'police' }, 'Police'], [{ kind: 'hwfoe' }, 'Enemy'], [{ kind: 'hwally' }, 'Friend'], [{ kind: 'hwlife', ic: '!' }, 'Something is going on'], [{ kind: 'heli' }, 'Helicopter'], [{ kind: 'plane' }, 'Plane'], [{ kind: 'boat' }, 'Boat'],
  [{ kind: 'hwshop' }, 'Gun shop'], [{ kind: 'hwgun' }, 'Weapon'], [{ kind: 'place', icon: 'bag' }, 'Shop or place to visit'], [{ kind: 'fun' }, 'Ride'], [{ kind: 'hwjump' }, 'Stunt jump'], [{ kind: 'hwtok' }, 'Sun token'],
];
// the list beside the big map: a click on a row goes to the next one of its kind, the eye hides them
const GROUPS = [
  ['jobs', 'Missions', { kind: 'mission', label: '1' }, ['mission', 'car', 'checkpoint']], ['side', 'Side jobs and races', { kind: 'hwact', ic: '⚑', col: '#3aa0e0' }, ['hwact']], ['fun', 'Funfair rides', { kind: 'fun' }, ['fun']], ['shop', 'Shops and places', { kind: 'place', icon: 'bag' }, ['place', 'hwshop']], ['fly', 'Planes, helicopters', { kind: 'plane' }, ['plane', 'heli']], ['boat', 'Boats', { kind: 'boat' }, ['boat']],
  ['guns', 'Weapons lying around', { kind: 'hwgun' }, ['hwgun']], ['stunt', 'Stunt jumps', { kind: 'hwjump' }, ['hwjump']], ['sun', 'Sun tokens', { kind: 'hwtok' }, ['hwtok']], ['law', 'Police', { kind: 'police' }, ['police', 'cop']], ['news', 'What is going on', { kind: 'hwlife', ic: '!' }, ['hwlife', 'hwfoe', 'hwally']],
];
const OFF = 'hwMapOff', load = () => { try { return new Set(JSON.parse(localStorage.getItem(OFF)) || []); } catch { return new Set(); } };

// ---------------------------------------------------------------- the big map
const NAMES = [['DOWNTOWN', -400, -520, 0], ['MIDTOWN', 80, -480, 0], ['BARRIO SOL', -400, 100, 0], ['HERON PARK', 91, 285, 0], ['PALM GROVE', -150, 620, 0], ['CORAL STRIP', 228, -60, 1], ['OCEAN BEACH', 505, 300, 1], ['SOLANA AIRFIELD', -1215, -182, 0], ['SOLANA INTERNATIONAL', -1260, 20, 0], ['SOLANA SPEEDWAY', -1330, 338, 0], ['FUNLAND', -905, 560, 0], ['ISLA BRAVA', -1096, 206, 0]];
export class BigMap {
  constructor(maps) {
    this.m = maps; this.g = maps.g; const el = (this.el = document.createElement('div')); el.className = 'hud-map'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', 'Map');
    el.innerHTML = '<canvas tabindex="-1"></canvas><div class="bm-top"><b>PORT SOLANA</b><span class="bm-here"></span><span class="bm-tip"></span></div><div class="bm-name"></div><i class="bm-cross"></i>' +
      '<div class="bm-side scroll"><h4>ON THE MAP</h4><div class="bm-leg"></div><p>Click a line to go to the next one. The eye hides them.</p></div><div class="bm-btns"><button data-b="leg" class="bm-l" aria-label="List">LIST</button><button data-b="in" aria-label="Zoom in">+</button><button data-b="out" aria-label="Zoom out">−</button><button data-b="all" aria-label="Show everything">ALL</button><button data-b="me" aria-label="Go to where I am">ME</button><button data-b="del" aria-label="Remove my marker">CLEAR</button><button data-b="x" aria-label="Close the map">CLOSE</button></div>';
    document.body.appendChild(el); const $ = (s) => el.querySelector(s); this.cv = $('canvas'); this.q = this.cv.getContext('2d'); this.tip = $('.bm-tip'); this.hr = $('.bm-here'); this.nm = $('.bm-name'); this.del = $('[data-b=del]'); this.leg = $('.bm-side'); this.open = false; this.x = this.z = 0; this.k = this.tk = 0.8; this.pt = new Map(); this.aim = false; this.off = load(); this.turn = {}; this.vx = this.vz = 0;
    const r = Math.min(2, window.devicePixelRatio || 1); this.rows = {};
    for (const [id, t, b] of GROUPS) { const d = document.createElement('div'), c = document.createElement('canvas'), n = document.createElement('span'), e = document.createElement('em'), y = document.createElement('button'); c.width = c.height = 28 * r; const q = c.getContext('2d'); q.scale(r, r); maps.marker(q, 14, 14, { ...b }, 1); n.textContent = t; y.dataset.eye = id; y.setAttribute('aria-label', `Show or hide: ${t}`); y.innerHTML = '<svg viewBox="0 0 24 24"><path d="M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12z" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="12" cy="12" r="3" fill="currentColor"/></svg>'; d.dataset.go = id; d.append(c, n, e, y); d.classList.toggle('off', this.off.has(id)); $('.bm-leg').appendChild(d); this.rows[id] = { d, e }; }
    el.addEventListener('click', (e) => { const y = e.target.closest('[data-eye]'); if (y) return this.eye(y.dataset.eye); const b = e.target.closest('button[data-b]'); if (b) return this.act(b.dataset.b); const w = e.target.closest('[data-go]'); if (w) this.next(w.dataset.go); });
    const cv = this.cv; cv.addEventListener('wheel', (e) => { e.preventDefault(); this.zoomAt(Math.exp(-clamp(e.deltaY, -90, 90) * (e.ctrlKey ? 0.014 : 0.005)), e.clientX, e.clientY); }, { passive: false });
    cv.addEventListener('pointerdown', (e) => { cv.setPointerCapture(e.pointerId); this.pt.set(e.pointerId, { x: e.clientX, y: e.clientY, t: performance.now() }); this.moved = this.pt.size > 1; this.at = { x: e.clientX, y: e.clientY }; this.fly = null; this.vx = this.vz = 0; this.tk = this.k; });
    cv.addEventListener('pointermove', (e) => {
      const p = this.pt.get(e.pointerId); if (!p) { this.aim = false; return this.hover(e.clientX, e.clientY); } const dx = e.clientX - p.x, dy = e.clientY - p.y, t = performance.now(), dt = Math.max(1, t - p.t) / 1000; if (Math.hypot(e.clientX - this.at.x, e.clientY - this.at.y) > 6) this.moved = true;
      if (this.pt.size === 1) { if (this.moved) { this.x -= dx / this.k; this.z -= dy / this.k; this.vx += (-dx / dt - this.vx) * 0.4; this.vz += (-dy / dt - this.vz) * 0.4; this.lastT = t; this.dirty = 1; } } else { const o = [...this.pt.entries()].find(([i]) => i !== e.pointerId)[1], d0 = Math.hypot(p.x - o.x, p.y - o.y), d1 = Math.hypot(e.clientX - o.x, e.clientY - o.y); this.x -= dx / 2 / this.k; this.z -= dy / 2 / this.k; if (d0 > 10) this.zoomAt(d1 / d0, (e.clientX + o.x) / 2, (e.clientY + o.y) / 2, 1); }
      p.x = e.clientX; p.y = e.clientY; p.t = t;
    });
    const up = (e) => { const tap = this.pt.size === 1 && !this.moved && e.type === 'pointerup'; this.pt.delete(e.pointerId); if (tap) this.pick(e.clientX, e.clientY); if (this.pt.size || performance.now() - (this.lastT || 0) > 90) this.vx = this.vz = 0; }; cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
  }
  show(on) {
    this.open = on; this.el.style.display = on ? 'block' : 'none'; if (!on) return; const p = this.g.player.renderPos; this.x = p.x; this.z = p.z; this.size(); this.k = this.tk = clamp(Math.min(this.W, this.H) / 700, this.min, 1.3); this.vx = this.vz = 0; this.fly = null; this.leg.classList.toggle('on', this.W > 820 && this.g.input.device !== 'touch'); this.aim = this.g.input.device === 'pad'; this.hot = null; this.label(''); this.dirty = 1; this.t = 0; this.pulse = 0; this.words(); this.hr.textContent = this.m.here(p); this.count(); this.draw();
  }
  size() { const r = Math.min(2, window.devicePixelRatio || 1); this.W = innerWidth; this.H = innerHeight; this.r = r; this.cv.width = this.W * r; this.cv.height = this.H * r; this.min = Math.min(this.W / 2560, this.H / 1900); this.dirty = 1; this.sx = 26; this.sy = this.H - 30; if (this.g.input.device !== 'touch') return; const s = getComputedStyle(this.el.querySelector('.bm-btns')); this.sx = Math.max(26, parseFloat(s.right) + 6 || 0); this.sy = this.H - Math.max(30, parseFloat(s.bottom) + 12 || 0) - (this.W < 560 ? 62 : 0); } // sx, sy: where the scale stands, clear of a phone's notch and home bar, upright above the buttons
  words() { const d = this.g.input.device, own = !!this.m.mark; this.el.querySelector('.bm-side p').textContent = `${d === 'touch' ? 'Tap' : 'Click'} a line to go to the next one. The eye hides them.`; this.tip.innerHTML = d === 'touch' ? 'Tap a place to set your marker' : d === 'pad' ? `${glyph('enter', 'menu')} set marker ${glyph('esc', 'menu')} close` : `Click a place to set your marker. Scroll to zoom. ${glyph('m')} closes`; this.del.style.display = own ? '' : 'none'; }
  act(b) { if (b === 'x') this.g.hud.toggleMap(false); else if (b === 'in' || b === 'out') this.zoomAt(b === 'in' ? 1.6 : 1 / 1.6, this.W / 2, this.H / 2); else if (b === 'me') { const p = this.g.player.renderPos; this.goTo(p.x, p.z, Math.max(this.k, 1)); } else if (b === 'all') this.goTo(-565, 0, this.min); else if (b === 'del') { this.m.setMark(null); this.m.track(1); } else if (b === 'leg') this.leg.classList.toggle('on'); this.words(); this.dirty = 1; }
  goTo(x, z, k = this.k) { this.fly = { x, z }; this.tk = clamp(k, this.min, 5); this.zx = this.W / 2; this.zy = this.H / 2; this.vx = this.vz = 0; this.dirty = 1; }
  zoomAt(f, x, y, now) { this.fly = null; this.tk = clamp(this.tk * f, this.min, 5); this.zx = x; this.zy = y; if (now) this.zoomTo(this.tk); this.dirty = 1; }
  zoomTo(k) { const wx = this.x + (this.zx - this.W / 2) / this.k, wz = this.z + (this.zy - this.H / 2) / this.k; this.k = k; this.x = wx - (this.zx - this.W / 2) / k; this.z = wz - (this.zy - this.H / 2) / k; }
  // ---- the list
  group(b) { return GROUPS.find((q) => q[3].includes(b.kind)); }
  shown(b) { const q = this.group(b); return !q || !this.off.has(q[0]) || b === this.m.goalNow; }
  eye(id) { this.off.has(id) ? this.off.delete(id) : this.off.add(id); this.rows[id].d.classList.toggle('off', this.off.has(id)); try { localStorage.setItem(OFF, JSON.stringify([...this.off])); } catch { /* private window */ } this.dirty = 1; }
  all() { const L = [...this.m.places(), ...this.g.hud.blips()]; for (const b of L) if (!b.kind) b.kind = 'mission'; return L; }
  count() { const n = {}; for (const b of this.all()) { const q = this.group(b); if (q) n[q[0]] = (n[q[0]] || 0) + 1; } for (const [id, r] of Object.entries(this.rows)) { r.e.textContent = n[id] || ''; r.d.classList.toggle('none', !n[id]); } }
  next(id) { const P = this.g.player.renderPos, L = this.all().filter((b) => (this.group(b) || [])[0] === id).sort((a, b) => Math.hypot(a.x - P.x, a.z - P.z) - Math.hypot(b.x - P.x, b.z - P.z)); if (!L.length) return; if (this.off.has(id)) this.eye(id); const i = (this.turn[id] = ((this.turn[id] ?? -1) + 1) % L.length), b = L[i]; this.hot = b; this.goTo(b.x, b.z, Math.max(1.15, this.k)); this.label(this.m.nameOf(b)); }

  find(x, y, r = 17) { let best = null, bd = r; for (const b of this.list || []) { const d = Math.hypot((b.x - this.x) * this.k + this.W / 2 - x, (b.z - this.z) * this.k + this.H / 2 - y); if (d < bd) { bd = d; best = b; } } return best; }
  hover(x, y) { const b = this.find(x, y); if (b !== this.hot && !(this.fly && !b)) { this.hot = b; this.label(b ? this.m.nameOf(b) : ''); this.dirty = 1; } }
  label(t) { if (t === this.lb) return; this.lb = t; this.nm.textContent = t; this.nm.style.opacity = t ? 1 : 0; }
  // a tap on a sign puts the marker exactly there; a tap on the marker takes it away
  pick(x, y) {
    const m = this.m, b = this.find(x, y, 20), wx = this.x + (x - this.W / 2) / this.k, wz = this.z + (y - this.H / 2) / this.k, o = m.mark;
    if (o && Math.hypot((o.x - wx) * this.k, (o.z - wz) * this.k) < 20) m.setMark(null); else if (b && b.kind !== 'mark') { m.setMark(b.x, b.z, m.nameOf(b)); this.label(m.nameOf(b)); } else { m.setMark(wx, wz); this.label(m.hereAt(wx, wz)); }
    m.track(1); this.words(); this.dirty = 1;
  }
  // every frame while the map is open (the game stands still)
  tick(dt) {
    const inp = this.g.input, a = inp.axis(), P = inp.pad; if (innerWidth !== this.W || innerHeight !== this.H) this.size();
    if (a.x || a.y) { this.x += (a.x * 760 * dt) / this.k; this.z -= (a.y * 760 * dt) / this.k; this.aim = true; this.fly = null; this.dirty = 1; }
    const zi = (inp.down('=') ? 1 : 0) - (inp.down('-') ? 1 : 0) + P.rt - P.lt; if (zi) this.zoomAt(Math.exp(zi * dt * 2.4), this.W / 2, this.H / 2);
    // smooth zoom, a thrown map glides on, flight to a place
    if (Math.abs(Math.log(this.tk / this.k)) > 0.002) { this.zoomTo(this.k * Math.exp(Math.log(this.tk / this.k) * (1 - Math.exp(-15 * dt)))); this.dirty = 1; } if (!this.pt.size && Math.abs(this.vx) + Math.abs(this.vz) > 6) { this.x += (this.vx * dt) / this.k; this.z += (this.vz * dt) / this.k; const f = Math.exp(-5.5 * dt); this.vx *= f; this.vz *= f; this.dirty = 1; }
    if (this.fly) { const f = 1 - Math.exp(-9 * dt), dx = this.fly.x - this.x, dz = this.fly.z - this.z; this.x += dx * f; this.z += dz * f; this.dirty = 1; if (Math.hypot(dx, dz) * this.k < 0.6) this.fly = null; }
    if (this.aim && !this.fly) this.hover(this.W / 2, this.H / 2); if (inp.hit('enter') || inp.hit(' ')) this.pick(this.W / 2, this.H / 2);
    for (const n of P.nav) { if (n === 'ok') this.pick(this.W / 2, this.H / 2); else if (n === 'back' || n === 'view') return this.g.hud.toggleMap(false); else if (n === 'x') this.act('me'); else if (n === 'y') this.act('leg'); }
    this.x = clamp(this.x, -1750, 850); this.z = clamp(this.z, -980, 980); if (this.aim !== this.was) { this.was = this.aim; this.el.classList.toggle('aim', this.aim); } this.pulse = (this.pulse + dt / 1.8) % 1; if (this.dirty || (this.t += dt) > 0.05) { this.t = 0; this.draw(); }
  }
  draw() {
    const { q, W, H, k, r, m, g } = this, P = g.player.renderPos; this.dirty = 0; q.setTransform(r, 0, 0, r, 0, 0); q.fillStyle = C.sea; q.fillRect(0, 0, W, H); const rx = W / 2 / k + 4, rz = H / 2 / k + 4; m.pic ||= new MapPicture(g);
    q.save(); q.translate(W / 2, H / 2); q.scale(k, k); q.translate(-this.x, -this.z); if (m.pic.draw(q, this.x - rx, this.z - rz, this.x + rx, this.z + rz, k * r, 12)) this.dirty = 1; m.route(q, k, P, 1.25); if (g.police.ui && g.police.ui.ready) g.police.ui.drawMap(q, { x: 0, z: 0 }, k); q.restore();
    const X = (x) => (x - this.x) * k + W / 2, Z = (z) => (z - this.z) * k + H / 2; q.textAlign = 'center'; q.textBaseline = 'middle'; q.lineJoin = 'round';
    if (k > 0.8) { q.font = `700 ${clamp(8.6 * k, 10, 14)}px Inter, sans-serif`; const a1 = clamp((k - 0.8) * 5, 0, 1); q.fillStyle = `rgba(24,28,42,${0.95 * a1})`; q.strokeStyle = `rgba(255,255,255,${0.55 * a1})`; q.lineWidth = 2.6; const c = g.city; for (const rd of c.roads) for (let a = rd.a0 + 60; a < rd.a1 - 20; a += rd.isle ? 180 : 240) { const x = rd.axis === 'z' ? X(rd.pos) : X(a), y = rd.axis === 'z' ? Z(a) : Z(rd.pos); if (x < -80 || y < -80 || x > W + 80 || y > H + 80) continue; q.save(); q.translate(x, y); if (rd.axis === 'z') q.rotate(-PI / 2); q.strokeText(rd.name || '', 0, 0); q.fillText(rd.name || '', 0, 0); q.restore(); } }
    { const s = clamp(25 * k ** 0.6, 13, 32), al = clamp(1.9 - k * 0.42, 0.25, 1); q.font = `400 ${s}px Anton, Impact, sans-serif`; if ('letterSpacing' in q) q.letterSpacing = `${(s * 0.1).toFixed(1)}px`; q.fillStyle = `rgba(255,255,255,${0.94 * al})`; q.strokeStyle = `rgba(16,20,34,${0.75 * al})`; q.lineWidth = s * 0.2; for (const [n, x, z, up] of NAMES) { if (k < 0.42 && (n === 'ISLA BRAVA' || n === 'FUNLAND')) continue; q.save(); q.translate(X(x), Z(z)); if (up) q.rotate(-PI / 2); q.strokeText(n, 0, 0); q.fillText(n, 0, 0); q.restore(); } if ('letterSpacing' in q) q.letterSpacing = '0px'; }
    const L = (this.list = this.all().filter((b) => this.shown(b))), t = m.goalNow, s = clamp(0.7 + k * 0.32, 0.72, 1.3); if (m.mark) L.push(m.mark); else if (t && !L.some((b) => b.x === t.x && b.z === t.z)) L.push(t); const hot = this.hot && L.find((b) => b.x === this.hot.x && b.z === this.hot.z && b.kind === this.hot.kind);
    for (const b of L) if (b !== hot) { const x = X(b.x), y = Z(b.z); if (x > -30 && y > -30 && x < W + 30 && y < H + 30) m.marker(q, x, y, b, k < 0.5 && (b.kind === 'hwtok' || b.kind === 'hwgun' || b.kind === 'hwjump') ? s * 0.62 : s); }
    // names beside the signs when there is room for them
    if (k > 1.5) { q.font = '700 12px Inter, sans-serif'; q.textAlign = 'left'; q.lineWidth = 3.4; q.strokeStyle = 'rgba(16,20,34,.9)'; q.fillStyle = '#fff'; for (const b of L) if (b !== hot && (b.kind === 'place' || b.kind === 'fun' || b.kind === 'hwact' || b.kind === 'mission')) { const n = String(m.nameOf(b)).split(/: | · /)[0], x = X(b.x) + 13 * s, y = Z(b.z); q.strokeText(n, x, y); q.fillText(n, x, y); } q.textAlign = 'center'; }
    if (hot) { const x = X(hot.x), y = Z(hot.z); q.beginPath(); q.arc(x, y, 17 * s, 0, 6.29); q.strokeStyle = 'rgba(255,255,255,.9)'; q.lineWidth = 2.5; q.stroke(); m.marker(q, x, y, hot, s * 1.35); }
    // you: a ring that spreads, where you look, the arrow
    const p = g.player, h = p.state === 'car' && p.vehicle ? p.vehicle.yaw() : p.heading, px = X(P.x), pz = Z(P.z), cy = -g.cam.yaw + PI / 2, f = q.createRadialGradient(px, pz, 4, px, pz, 62); f.addColorStop(0, 'rgba(255,255,255,.5)'); f.addColorStop(1, 'rgba(255,255,255,0)'); q.fillStyle = f; q.beginPath(); q.moveTo(px, pz); q.arc(px, pz, 62, cy - 0.5, cy + 0.5); q.fill(); if (g.settings.motion !== 0) { q.beginPath(); q.arc(px, pz, 10 + this.pulse * 26, 0, 6.29); q.lineWidth = 3; q.strokeStyle = `rgba(255,255,255,${0.75 * (1 - this.pulse)})`; q.stroke(); } m.arrow(q, px, pz, PI - h, 12.5);
    if (t && m.path) { const s2 = metres(m.path.len); q.font = '800 13px Inter, sans-serif'; q.lineWidth = 4; q.strokeStyle = C.dark; q.fillStyle = '#fff'; q.strokeText(s2, X(t.x), Z(t.z) + 22); q.fillText(s2, X(t.x), Z(t.z) + 22); }
    // scale
    { const m1 = [50, 100, 200, 500, 1000].find((v) => v * k > 70) || 1000, w = m1 * k, x = this.sx, y = this.sy; q.strokeStyle = 'rgba(16,20,34,.85)'; q.lineWidth = 6; const l = () => { q.beginPath(); q.moveTo(x, y - 6); q.lineTo(x, y); q.lineTo(x + w, y); q.lineTo(x + w, y - 6); q.stroke(); }; q.lineCap = 'round'; l(); q.strokeStyle = '#fff'; q.lineWidth = 2.4; l(); q.font = '700 12px Inter, sans-serif'; q.lineWidth = 3.5; q.strokeStyle = 'rgba(16,20,34,.85)'; q.fillStyle = '#fff'; const n = m1 < 1000 ? `${m1} m` : '1 km'; q.strokeText(n, x + w / 2, y - 12); q.fillText(n, x + w / 2, y - 12); }
  }
}
export { metres, C as MAPCOL };
