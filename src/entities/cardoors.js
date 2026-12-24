// Front doors that open. They are cut out of the finest mesh of a car along the gaps that are drawn on it (cardesign.js `lines.side`, and the frame of the
// side window above), get an edge as thick as a real door, and turn about their front edge. One cut per kind of car, made when it is first needed (about
// 20 ms); a crumpled car gets a cut of its own. carfleet.js draws the pieces, vehicles.js moves the doors, entering.js and others open them.
import * as THREE from 'three';

const cuts = new Map(), MAX = 1.12; // radians

// the outline as bands from bottom to top: [y0, y1, front at y0, front at y1, rear at y0, rear at y1]
function outline(K) {
  const { T, D } = K, side = D.lines && D.lines.side, P = side && side[0] && side[0][0]; if (!P || !Array.isArray(P) || T.L > 8) return null;
  const span = (y) => { let a = 9, b = -9; for (let i = 0; i < P.length; i++) { const p = P[i], q = P[(i + 1) % P.length]; if ((p[1] <= y) !== (q[1] <= y)) { const z = p[0] + ((q[0] - p[0]) * (y - p[1])) / (q[1] - p[1]); a = Math.min(a, z); b = Math.max(b, z); } } return [a, b]; };
  const ys = P.map((p) => p[1]), y0 = Math.min(...ys), y9 = Math.max(...ys), win = !T.open && D.glass && D.glass.side && D.glass.side[0] && D.glass.side[0].pts, foot = win ? win[0][1] - 0.02 : Math.min(y9, T.belt + 0.1), e = 1e-4;
  const L = [...new Set([y0, ...ys.filter((y) => y < foot - 0.03), foot])].sort((a, b) => a - b), B = []; for (let i = 0; i + 1 < L.length; i++) { const a = span(L[i] + e), b = span(L[i + 1] - e); B.push([L[i], L[i + 1], a[1], b[1], a[0], b[0]]); }
  if (win) { const f = win[0], t = win[win.length - 1], zr = (y) => span(Math.min(y, y9 - e))[0], top = Math.max(t[1], ...win.filter((p) => p[0] > zr(y9)).map((p) => p[1])) + 0.03, zf = (y) => f[0] + ((t[0] - f[0]) * (y - f[1])) / (t[1] - f[1]) + 0.045; B.push([foot, top, Math.min(zf(foot), span(foot)[1] + 0.05), zf(top), zr(foot), zr(top)]); }
  return B;
}

function cut(K, geo) {
  const B = outline(K); if (!B) return null; const { T, D } = K, names = Object.keys(geo.attributes), src = names.map((n) => geo.attributes[n]), size = src.map((a) => a.itemSize), data = src.map((a) => Array.from(a.array)), iP = names.indexOf('position'), iN = names.indexOf('normal'), P = data[iP], N = data[iN], sN = size[iN], one = src[iN].normalized ? 32767 : 1;
  let count = geo.attributes.position.count; const y0 = B[0][0], y1 = B[B.length - 1][1], zMax = Math.max(...B.map((b) => Math.max(b[2], b[3]))), zMin = Math.min(...B.map((b) => Math.min(b[4], b[5]))), foot = D.glass && !T.open ? B[B.length - 1][0] : 9, M = D.mirror;
  const mixed = (i, j, t) => { for (let a = 0; a < data.length; a++) { const d = data[a], s = size[a], whole = !(src[a].array instanceof Float32Array); for (let k = 0; k < s; k++) { const v = d[i * s + k] + (d[j * s + k] - d[i * s + k]) * t; d.push(whole ? Math.round(v) : v); } } return count++; };
  const copy = (i, dx, ny, nz) => { for (let a = 0; a < data.length; a++) { const d = data[a], s = size[a]; for (let k = 0; k < s; k++) d.push(d[i * s + k]); } P[count * 3] += dx; N[count * sN] = 0; N[count * sN + 1] = Math.round(ny * one); N[count * sN + 2] = Math.round(nz * one); return count++; };
  const out = { rest: [[], []], 1: [[], []], '-1': [[], []] }, ix = geo.index.array, glass = geo.groups[1] ? geo.groups[1].start : ix.length; const fan = (to, p) => { for (let k = 1; k + 1 < p.length; k++) to.push(p[0], p[k], p[k + 1]); };
  // cuts a polygon at a * z + b * y + c = 0; the part where it is positive first
  const split = (p, a, b, c, seam) => { const f = p.map((i) => a * P[i * 3 + 2] + b * P[i * 3 + 1] + c); if (f.every((v) => v >= -1e-6)) return [p, null]; if (f.every((v) => v <= 1e-6)) return [null, p]; const I = [], O = [], S = []; for (let k = 0; k < p.length; k++) { const i = p[k], j = p[(k + 1) % p.length], u = f[k], v = f[(k + 1) % p.length]; if (u >= 0) I.push(i); if (u <= 0) O.push(i); if (u === 0) S.push(i); else if (u > 0 !== v > 0 && v !== 0) { const n = mixed(i, j, u / (u - v)); I.push(n); O.push(n); S.push(n); } } if (seam && S.length === 2) seam(S[0], S[1]); return [I.length > 2 ? I : null, O.length > 2 ? O : null]; };
  // how deep the edge of the door is at a corner of it: as far as the lining behind the skin (carbuild.js), a hand's breadth at the frame of the window
  const deep = (i) => { const x = Math.abs(P[i * 3]), y = P[i * 3 + 1]; if (y > foot) return 0.045; const t = T.belt + 0.03 - y, f = t < 0.1 ? 0.03 + 0.2 * Math.max(0, t) : t < 0.3 ? 0.05 + 0.075 * (t - 0.1) : 0.065 + 0.12 * (t - 0.3); return Math.max(0.035, x - (T.W / 2 - 0.066 - f)); };
  const quad = (to, p, q, dx, ny, nz) => { const a = copy(p, 0, ny, nz), b = copy(q, 0, ny, nz), c = copy(q, dx * deep(q), ny, nz), d = copy(p, dx * deep(p), ny, nz), uy = P[b * 3 + 1] - P[a * 3 + 1], uz = P[b * 3 + 2] - P[a * 3 + 2], cy = uz * dx, cz = -uy * dx; if (cy * ny + cz * nz > 0) to.push(a, b, c, a, c, d); else to.push(a, c, b, a, d, c); }; // (b - a) x (dx, 0, 0) = (0, uz * dx, -uy * dx)
  for (let k = 0; k < ix.length; k += 3) {
    const t = [ix[k], ix[k + 1], ix[k + 2]], G = k >= glass ? 1 : 0; let x = 0, y = 0, z = 0, ya = 9, yb = -9, za = 9, zb = -9; for (const i of t) { const Y = P[i * 3 + 1], Z = P[i * 3 + 2]; x += P[i * 3] / 3; y += Y / 3; z += Z / 3; ya = Math.min(ya, Y); yb = Math.max(yb, Y); za = Math.min(za, Z); zb = Math.max(zb, Z); }
    const s = x > 0 ? 1 : -1, X = Math.abs(x); if (M && Math.abs(z - M[0]) < 0.2 && Math.abs(y - M[1]) < 0.13 && X > T.W / 2 - 0.13) { out[s][G].push(...t); continue; } // the mirror goes with its door
    if (yb < y0 || ya > y1 || zb < zMin || za > zMax || X < (y < foot ? T.W / 2 - 0.2 : Math.max(0.42, T.W / 2 - 0.46))) { out.rest[G].push(...t); continue; }
    const skin = !G && (N[t[0] * sN] + N[t[1] * sN] + N[t[2] * sN]) * s > 0.7 * one; let L = [t];
    for (let b = 0; b < B.length; b++) {
      const [p0, p1, f0, f1, r0, r1] = B[b], next = [], h = p1 - p0, kf = (f1 - f0) / h, kr = (r1 - r0) / h, lf = Math.hypot(1, kf), lr = Math.hypot(1, kr), dx = -s;
      const seam = (ny, nz) => (skin ? (p, q) => { quad(out[s][0], p, q, dx, ny, nz); quad(out.rest[0], p, q, dx, -ny, -nz); } : null);
      for (let q of L) {
        for (const [a, c, d, sm] of [[0, 1, -p0, b ? null : seam(-1, 0)], [0, -1, p1, b < B.length - 1 ? null : seam(1, 0)], [-1, kf, f0 - kf * p0, seam(-kf / lf, 1 / lf)], [1, -kr, -r0 + kr * p0, seam(kr / lr, -1 / lr)]]) { const [i, o] = split(q, a, c, d, sm); if (o) next.push(o); q = i; if (!q) break; }
        if (q) fan(out[s][G], q);
      } L = next; if (!L.length) break;
    } for (const q of L) fan(out.rest[G], q);
  }
  const at = names.map((n, i) => { const a = new THREE.BufferAttribute(new src[i].array.constructor(data[i]), size[i], src[i].normalized); a.gpuType = src[i].gpuType; return a; });
  const make = ([a, b]) => { const g = new THREE.BufferGeometry(); names.forEach((n, i) => g.setAttribute(n, at[i])); const I = new (count > 65535 ? Uint32Array : Uint16Array)(a.length + b.length); I.set(a); I.set(b, a.length); g.setIndex(new THREE.BufferAttribute(I, 1)); g.addGroup(0, a.length, 0); if (geo.groups.length > 1) g.addGroup(a.length, b.length, 1); g.boundingSphere = geo.boundingSphere; return g; };
  const m = B[Math.floor((B.length - 1) / 2)]; return { rest: make(out.rest), [1]: make(out[1]), [-1]: make(out[-1]), hinge: [T.W / 2 - 0.075, Math.max(m[2], m[3]) - 0.02], reach: Math.max(m[2], m[3]) - zMin, handle: D.handles ? [T.W / 2 + 0.01, D.handles[0][1], D.handles[0][0]] : [T.W / 2 + 0.01, T.belt - 0.1, zMin + 0.2] };
}
export function doorsOf(kit) { if (!cuts.has(kit)) { let c = null; try { c = cut(kit, kit.lods[0]); } catch (e) { console.warn('[game] doors of ' + kit.type, e); } cuts.set(kit, c); } return cuts.get(kit); }
export const cutDented = (kit, geo) => cut(kit, geo);

// the doors of one car: v.doors = { a: angle per side, want, hold }
export class Doors {
  constructor(v) { this.v = v; this.a = { 1: 0, '-1': 0 }; this.want = { 1: 0, '-1': 0 }; this.hold = { 1: 0, '-1': 0 }; this.cut = null; }
  get on() { return this.a[1] > 0.004 || this.a[-1] > 0.004 || this.want[1] > 0 || this.want[-1] > 0; }
  // opens a door; hold: seconds until it is shut again (0: until shut() is called)
  open(side, hold = 0, how = 1) { const K = this.v.model.kit; if (!K || this.v.model.hero) return false; const C = (this.cut = doorsOf(K)); if (!C) return false; if (!this.want[side]) this.v.sys.game.audio.play('door', { pos: this.v.group.position, vol: 0.8 }); this.want[side] = MAX * how; this.hold[side] = hold; return true; }
  shut(side) { this.want[side] = 0; this.hold[side] = 0; }
  update(dt) {
    for (const s of [1, -1]) {
      if (this.hold[s] > 0 && (this.hold[s] -= dt) <= 0) this.want[s] = 0; if (this.want[s] && Math.abs(this.v.speed || 0) > 5) this.want[s] = 0; const a = this.a[s], w = this.want[s]; if (a === w) continue; // the wind shuts it
      if (w > a) this.a[s] = Math.min(w, a + dt * (1.4 + 7.5 * Math.sin(Math.PI * Math.min(1, 0.12 + (a / w) * 0.86)))); else { this.a[s] = Math.max(0, a - dt * (1.6 + 5.2 * (1 - a / MAX))); if (!this.a[s]) { this.v.sys.game.audio.play('door_close', { pos: this.v.group.position, heavy: this.v.T.mass > 2000 }); this.v.body.isSleeping() || 0; } }
    }
  }
  // turns the door in the car's space; o: a matrix
  matrix(side, o) { const [hx, hz] = this.cut.hinge, x = hx * side, a = -side * this.a[side], c = Math.cos(a), s = Math.sin(a); return o.set(c, 0, s, x - c * x - s * hz, 0, 1, 0, 0, -s, 0, c, hz + s * x - c * hz, 0, 0, 0, 1); }
  // the handle of a door in the world, on the outside or on the inner side
  grip(side, o, inside = false) { const h = this.cut.handle; o.set(side * (h[0] - (inside ? 0.12 : 0)), h[1], h[2]).applyMatrix4(this.matrix(side, _m)); return this.v.group.localToWorld(o); }
}
const _m = new THREE.Matrix4();
