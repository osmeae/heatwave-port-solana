import { GROUPS, membership } from '../world/physics.js';
import { BRIDGE, deckY } from '../world/farmap.js';
import { HWX } from '../core/hooks.js';
import { onDeck, roadY } from '../world/isle.js';

// Walking routes for officers. The ground is split into 1 m cells; a cell and the steps to its neighbours are tested against the
// city's solid colliders the first time a route needs them and remembered for a while (shop interiors come and go).
// Officers step up kerbs, jump over anything a player can jump over, and never go through a wall or a fence.
const CHUNK = 32, KEEP = 60, SIDE = 112, HALF = SIDE / 2, N = SIDE * SIDE, HEAP = N * 4, BUDGET = 1600;
const DX = [1, -1, 0, 0, 1, 1, -1, -1], DZ = [0, 0, 1, -1, 1, -1, 1, -1];
const UPRIGHT = { x: 0, y: 0, z: 0, w: 1 };
const AX = [0.5, 0.2, 0.8, 0.5, 0.5], AZ = [0.5, 0.5, 0.5, 0.2, 0.8]; // where in the cell one stands: gates and doors are not on the grid
const STEP = 0.5, HOP = 1.1; // height differences: walked over, jumped over
const OPEN = 1, JUMP = 2, WALL = 3;
// `low`: the same map with the underground car park in place of the lot above it
export const BELOW = -1.2;
const BX = (BRIDGE.bx - BRIDGE.ax) / BRIDGE.L, BZ = (BRIDGE.bz - BRIDGE.az) / BRIDGE.L;

export class Nav {
  constructor(game) {
    this.g = game; this.chunks = new Map(); this.t = 0; this.tests = 0; this.run = 0; this.n = 0;
    this.cost = new Float32Array(N); this.from = new Int32Array(N); this.mark = new Int32Array(N); this.done = new Int32Array(N); this.jump = new Uint8Array(N);
    this.hf = new Float32Array(HEAP); this.hi = new Int32Array(HEAP);
    this.at = { x: 0, y: 0, z: 0 }; this.i = 0;
  }

  // ---------------- the ground, cell by cell ----------------
  chunk(ix, iz, low) { // also leaves the cell's index in this.i
    const cx = Math.floor(ix / CHUNK), cz = Math.floor(iz / CHUNK), k = (cx * 8192 + cz) * 2 + low;
    let c = this.chunks.get(k);
    if (!c || this.t - c.t > KEEP) {
      if (this.chunks.size > 60) this.chunks.delete(this.chunks.keys().next().value);
      this.chunks.delete(k);
      this.chunks.set(k, (c = { t: this.t, s: new Uint8Array(CHUNK * CHUNK), a: new Uint8Array(CHUNK * CHUNK), e: new Uint8Array(CHUNK * CHUNK), y: new Float32Array(CHUNK * CHUNK) }));
    }
    const i = (this.i = (ix - cx * CHUNK) * CHUNK + iz - cz * CHUNK);
    if (!c.s[i]) this.look(c, i, ix, iz, low);
    return c;
  }
  // can a person stand in this cell?
  free(ix, iz, low = 0) { const c = this.chunk(ix, iz, low); return c.s[this.i] === 1; }
  // where the look down starts: above the heads, under the ceiling of the car park, over the deck of the bridge
  top(x, z, low) {
    if (low) { const G = (this.park ??= HWX.interiors && HWX.interiors.sites.find((s) => s.kind === 'garage')); if (G && G.inside(x, -3, z)) return -1.25; }
    if (x < BRIDGE.ax) { const d = (x - BRIDGE.ax) * BX + (z - BRIDGE.az) * BZ; if (d > 0 && Math.abs((z - BRIDGE.az) * BX - (x - BRIDGE.ax) * BZ) < BRIDGE.w / 2) return deckY(d) + 2.1; }
    return onDeck(x, z) ? roadY(x, z) + 2.1 : 2.3; // (the bridge to Isla Brava as well: officers on it saw no floor and stood still)
  }
  look(c, i, ix, iz, low) {
    const P = this.g.physics, at = this.at; this.shape ||= new P.R.Capsule(0.36, 0.28);
    c.s[i] = 2;
    for (let k = 0; k < 5; k++) {
      const x = ix + AX[k], z = iz + AZ[k], from = this.top(x, z, low), h = P.ray(x, from, z, 0, -1, 0, low ? 6.2 : 4.4, GROUPS.STATIC); this.tests++;
      if (!h || h.toi < 0.4) continue; // inside a building, or deep water
      at.x = x; at.y = from - h.toi + 0.98; at.z = z; this.tests += 2;
      if (P.world.intersectionWithShape(at, UPRIGHT, this.shape, undefined, membership(0xffff, GROUPS.STATIC))) continue;
      c.s[i] = 1; c.a[i] = k; c.y[i] = from - h.toi; return;
    }
  }
  wall(x0, y0, z0, x1, y1, z1) {
    const x = x1 - x0, y = y1 - y0, z = z1 - z0, d = Math.hypot(x, y, z); this.tests++;
    return d > 0.05 && !!this.g.physics.ray(x0, y0, z0, x / d, y / d, z / d, d, GROUPS.STATIC);
  }
  // from one cell to the next one (d: 0 +x, 1 -x, 2 +z, 3 -z): OPEN, JUMP (something low is in the way) or WALL
  step(ix, iz, d, low) {
    if (d === 1) { ix--; d = 0; } else if (d === 3) { iz--; d = 2; }
    const A = this.chunk(ix, iz, low), i = this.i, sh = d, e = (A.e[i] >> sh) & 3; if (e) return e;
    const jx = ix + (d === 0 ? 1 : 0), jz = iz + (d === 2 ? 1 : 0), B = this.chunk(jx, jz, low), j = this.i;
    let r = WALL;
    if (A.s[i] === 1 && B.s[j] === 1) {
      const x0 = ix + AX[A.a[i]], z0 = iz + AZ[A.a[i]], x1 = jx + AX[B.a[j]], z1 = jz + AZ[B.a[j]], y = Math.max(A.y[i], B.y[j]), dh = Math.abs(A.y[i] - B.y[j]);
      if (dh < HOP) r = dh < STEP && !this.wall(x0, y + 0.55, z0, x1, y + 0.55, z1) ? OPEN : this.wall(x0, y + 1.2, z0, x1, y + 1.2, z1) ? WALL : JUMP;
    }
    A.e[i] |= r << sh; return r;
  }
  px(ix, iz, low) { const c = this.chunk(ix, iz, low); return ix + AX[c.a[this.i]]; }
  pz(ix, iz, low) { const c = this.chunk(ix, iz, low); return iz + AZ[c.a[this.i]]; }
  floor(x, z, low = 0) { const c = this.chunk(Math.floor(x), Math.floor(z), low); return c.s[this.i] === 1 ? c.y[this.i] : null; }

  // where somebody can stand next to this point: the point itself, or the free part of its square metre (a fence may run through it); null = nowhere
  spot(x, z, low = 0) {
    const c = this.chunk(Math.floor(x), Math.floor(z), low), i = this.i; if (c.s[i] !== 1) return null;
    const at = this.at; at.x = x; at.y = c.y[i] + 0.98; at.z = z;
    if (!this.g.physics.world.intersectionWithShape(at, UPRIGHT, this.shape, undefined, membership(0xffff, GROUPS.STATIC))) return { x, z };
    return { x: Math.floor(x) + AX[c.a[i]], z: Math.floor(z) + AZ[c.a[i]] };
  }

  // a straight walk without bumping into anything?
  clearLine(x0, z0, x1, z1, low = 0) {
    const d = Math.hypot(x1 - x0, z1 - z0), n = Math.ceil(d / 0.5); let last = this.floor(x0, z0, low), ya = last;
    for (let i = 1; i < n; i++) { const y = this.floor(x0 + ((x1 - x0) * i) / n, z0 + ((z1 - z0) * i) / n, low); if (y === null || (last !== null && Math.abs(y - last) > STEP)) return false; last = y; if (ya === null) ya = y; }
    const yb = this.floor(x1, z1, low) ?? last; ya ??= yb;
    if (ya === null) return true;
    const sx = d > 0.1 ? (-(z1 - z0) / d) * 0.32 : 0, sz = d > 0.1 ? ((x1 - x0) / d) * 0.32 : 0; // room for both shoulders
    return !this.wall(x0, ya + 0.6, z0, x1, yb + 0.6, z1) && !this.wall(x0 + sx, ya + 0.9, z0 + sz, x1 + sx, yb + 0.9, z1 + sz) && !this.wall(x0 - sx, ya + 0.9, z0 - sz, x1 - sx, yb + 0.9, z1 - sz);
  }

  push(f, i) {
    if (this.n >= HEAP) return;
    const F = this.hf, I = this.hi; let k = this.n++;
    while (k > 0) { const p = (k - 1) >> 1; if (F[p] <= f) break; F[k] = F[p]; I[k] = I[p]; k = p; }
    F[k] = f; I[k] = i;
  }
  pop() {
    const F = this.hf, I = this.hi, top = I[0], n = --this.n, f = F[n], i = I[n];
    let k = 0;
    for (;;) { let c = 2 * k + 1; if (c >= n) break; if (c + 1 < n && F[c + 1] < F[c]) c++; if (F[c] >= f) break; F[k] = F[c]; I[k] = I[c]; k = c; }
    F[k] = f; I[k] = i;
    return top;
  }

  // way points from a to b (A* on the cells, then straightened); `hop` marks a point behind something low. full = false when b
  // cannot be reached (or is more than 54 m away) and the way ends as near as possible; `left` is how far it is from there
  path(ax, az, bx, bz, low = 0) {
    const ox = Math.floor(ax) - HALF, oz = Math.floor(az) - HALF, run = ++this.run, t0 = this.tests, gx0 = Math.floor(bx) - ox, gz0 = Math.floor(bz) - oz;
    let gx = gx0, gz = gz0, far = false;
    const m = Math.max(Math.abs(gx - HALF), Math.abs(gz - HALF));
    if (m > HALF - 2) { const k = (HALF - 2) / m; gx = Math.round(HALF + (gx - HALF) * k); gz = Math.round(HALF + (gz - HALF) * k); far = true; }
    const { cost, from, mark, done, jump } = this, H = (x, z) => { const a = Math.abs(x - gx), b = Math.abs(z - gz); return (a > b ? a + b * 0.41 : b + a * 0.41) * 1.15; };
    const s = HALF * SIDE + HALF, startFree = this.free(ox + HALF, oz + HALF, low);
    this.n = 0; cost[s] = 0; from[s] = -1; jump[s] = 0; mark[s] = run; this.push(H(HALF, HALF), s);
    let best = s, bestH = H(HALF, HALF), end = -1, k = 0;
    while (this.n && k++ < 9000 && this.tests - t0 < BUDGET) {
      const i = this.pop(); if (done[i] === run) continue; done[i] = run;
      const x = (i / SIDE) | 0, z = i % SIDE, h = H(x, z);
      if (h < bestH) { bestH = h; best = i; }
      if (h < 1.7 && (far || (x === gx && z === gz) || this.reach(ox + x, oz + z, bx, bz, low))) { end = i; break; }
      for (let d = 0; d < 8; d++) {
        const nx = x + DX[d], nz = z + DZ[d]; if (nx < 1 || nz < 1 || nx >= SIDE - 1 || nz >= SIDE - 1) continue;
        const j = nx * SIDE + nz; if (done[j] === run || !this.free(ox + nx, oz + nz, low)) continue;
        let c = 1, u = 0;
        if (d > 3) { // no cutting corners
          if (!startFree && i === s) continue;
          const a = d < 6 ? 0 : 1, b = DZ[d] > 0 ? 2 : 3;
          if (this.step(ox + x, oz + z, a, low) !== OPEN || this.step(ox + x, oz + z, b, low) !== OPEN || this.step(ox + nx, oz + z, b, low) !== OPEN || this.step(ox + x, oz + nz, a, low) !== OPEN) continue;
          c = 1.41;
        } else if (startFree || i !== s) { const w = this.step(ox + x, oz + z, d, low); if (w === WALL) continue; if (w === JUMP) { c = 5; u = 1; } }
        if (!this.free(ox + nx + 1, oz + nz, low) || !this.free(ox + nx - 1, oz + nz, low) || !this.free(ox + nx, oz + nz + 1, low) || !this.free(ox + nx, oz + nz - 1, low)) c += 0.8; // keep off the walls
        const g = cost[i] + c;
        if (mark[j] === run && g >= cost[j]) continue;
        mark[j] = run; cost[j] = g; from[j] = i; jump[j] = u; this.push(g + H(nx, nz), j);
      }
    }
    const raw = [];
    for (let i = end < 0 ? best : end; i >= 0; i = from[i]) { const x = ox + ((i / SIDE) | 0), z = oz + (i % SIDE); raw.push({ x: this.px(x, z, low), z: this.pz(x, z, low), hop: jump[i] }); }
    raw.reverse(); raw[0].x = ax; raw[0].z = az;
    if (end >= 0 && !far) raw.push({ x: bx, z: bz, hop: 0 });
    const pts = []; let a = 0;
    while (a < raw.length - 1) {
      let b = a + 1; const top = Math.min(raw.length - 1, a + 40);
      if (!raw[b].hop) { b = top; for (let q = a + 1; q <= top; q++) if (raw[q].hop) { b = q - 1; break; } while (b > a + 1 && !this.clearLine(raw[a].x, raw[a].z, raw[b].x, raw[b].z, low)) b = b > a + 6 ? b - 4 : b - 1; }
      pts.push(raw[b]); a = b;
    }
    return { pts, full: end >= 0 && !far, far, left: end >= 0 && !far ? 0 : far ? Math.hypot(raw[raw.length - 1].x - bx, raw[raw.length - 1].z - bz) : Math.max(0.1, bestH) };
  }
  // the last metre: next to the person, with nothing in between
  reach(ix, iz, bx, bz, low) {
    const c = this.chunk(ix, iz, low); if (c.s[this.i] !== 1) return false;
    const x = ix + AX[c.a[this.i]], z = iz + AZ[c.a[this.i]], y = c.y[this.i];
    return !this.wall(x, y + 1.1, z, bx, y + 1.1, bz);
  }
}
