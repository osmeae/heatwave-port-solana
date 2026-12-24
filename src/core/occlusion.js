// What is hidden behind buildings? A "horizon" seen from the camera: for 2048 directions and a few distance steps it stores how
// high the buildings in front reach. Something farther away whose top stays below that line cannot be seen, whatever the camera
// pitch or roll. Rebuilding it costs well under 0.1 ms, a question costs a fraction of a microsecond.
const N = 2048, K = N / (Math.PI * 2), LIM = [25, 45, 75, 120, 180, 260, 380, 560, 800], S = LIM.length, NONE = -1e9;

export class Horizon {
  // boxes: solid axis-aligned building volumes {x, y, z, hx, hy, hz}
  constructor(boxes) {
    const b = [];
    for (const c of boxes) {
      const top = c.y + c.hy, low = c.y - c.hy; if (c.yaw || top - Math.max(0, low) < 3 || Math.min(c.hx, c.hz) < 2.5) continue;
      // only volumes that stand on the ground, or on another volume that is at least as wide (towers on their podium)
      if (low > 1.6 && !boxes.some((p) => p !== c && !p.yaw && p.y - p.hy < 1.6 && p.y + p.hy >= low - 1.4 && Math.abs(p.x - c.x) + c.hx <= p.hx + 0.1 && Math.abs(p.z - c.z) + c.hz <= p.hz + 0.1)) continue;
      const m = 0.25; b.push(c.x - c.hx + m, c.z - c.hz + m, c.x + c.hx - m, c.z + c.hz - m, top - m); // slightly smaller than the building, to stay on the safe side
    }
    this.B = new Float32Array(b); this.n = b.length / 5; this.H = new Float32Array(N * S); this.on = false; this.x = this.y = this.z = 1e9;
  }

  update(x, y, z) {
    if (Math.abs(x - this.x) + Math.abs(y - this.y) + Math.abs(z - this.z) < 0.02) return;
    this.x = x; this.y = y; this.z = z; const { B, H, n } = this; this.on = false;
    if (y > 90 || !n) return; // high up almost nothing hides
    H.fill(NONE);
    for (let i = 0; i < n; i++) {
      const j = i * 5, x0 = B[j] - x, z0 = B[j + 1] - z, x1 = B[j + 2] - x, z1 = B[j + 3] - z, top = B[j + 4] - y;
      const nx = x0 > 0 ? x0 : x1 < 0 ? -x1 : 0, nz = z0 > 0 ? z0 : z1 < 0 ? -z1 : 0, near2 = nx * nx + nz * nz;
      if (near2 > 490000) continue;
      if (near2 < 0.3) { if (top > -1) { this.on = false; return; } continue; } // camera inside a building: hide nothing
      const fx = Math.max(-x0, x1), fz = Math.max(-z0, z1), far = Math.sqrt(fx * fx + fz * fz);
      let s = 0; while (s < S && LIM[s] < far) s++; if (s === S) continue;
      const t = top / (top > 0 ? far : Math.sqrt(near2)); // the lowest the edge can look from here
      const a = Math.atan2((z0 + z1) / 2, (x0 + x1) / 2), c = Math.cos(a), d = Math.sin(a); let lo = 0, hi = 0;
      for (let k = 0; k < 4; k++) { const px = k & 1 ? x1 : x0, pz = k & 2 ? z1 : z0, r = Math.atan2(pz * c - px * d, px * c + pz * d); if (r < lo) lo = r; if (r > hi) hi = r; }
      const i0 = Math.ceil((a + lo) * K), i1 = Math.floor((a + hi) * K), o = s * N;
      for (let k = i0; k < i1; k++) { const q = o + (k & (N - 1)); if (H[q] < t) H[q] = t; }
    }
    for (let s = 1; s < S; s++) for (let o = s * N, k = 0; k < N; k++) { const p = H[o - N + k]; if (H[o + k] < p) H[o + k] = p; }
    this.on = true;
  }

  _bins(near, tan, a0, a1) {
    let s = S - 1; while (s >= 0 && LIM[s] > near) s--; if (s < 0) return false;
    const H = this.H, o = s * N, i1 = Math.floor(a1 * K); for (let k = Math.floor(a0 * K); k <= i1; k++) if (H[o + (k & (N - 1))] <= tan) return false;
    return true;
  }
  // is a ball completely hidden?
  ball(x, y, z, r) {
    if (!this.on) return false; const dx = x - this.x, dz = z - this.z, d = Math.sqrt(dx * dx + dz * dz), near = d - r; if (near < LIM[0]) return false;
    const h = y + r - this.y, a = Math.atan2(dz, dx), w = Math.asin(r / d) + 0.0005; return this._bins(near, h / (h > 0 ? near : d + r), a - w, a + w);
  }
  // is an upright box (from the ground up to `top`) completely hidden?
  box(x0, z0, x1, z1, top) {
    if (!this.on) return false; x0 -= this.x; x1 -= this.x; z0 -= this.z; z1 -= this.z;
    const nx = x0 > 0 ? x0 : x1 < 0 ? -x1 : 0, nz = z0 > 0 ? z0 : z1 < 0 ? -z1 : 0, near = Math.sqrt(nx * nx + nz * nz); if (near < LIM[0]) return false;
    const a = Math.atan2((z0 + z1) / 2, (x0 + x1) / 2), c = Math.cos(a), d = Math.sin(a), h = top - this.y; let lo = 0, hi = 0;
    for (let k = 0; k < 4; k++) { const px = k & 1 ? x1 : x0, pz = k & 2 ? z1 : z0, r = Math.atan2(pz * c - px * d, px * c + pz * d); if (r < lo) lo = r; if (r > hi) hi = r; }
    const far = Math.sqrt(Math.max(-x0, x1) ** 2 + Math.max(-z0, z1) ** 2);
    return this._bins(near, h / (h > 0 ? near : far), a + lo - 0.0005, a + hi + 0.0005);
  }
}
