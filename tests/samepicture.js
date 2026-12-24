// Does culling + LOD change the picture? Freezes a moment, draws it optimised and as the full-detail reference (view.ref) and counts
// pixels that differ.  python3 tests/perf.py js @tests/samepicture.js --draw --size 960x540 --out DIR   (OPT.spots = list to override)
const E = g.engine, gl = E.renderer.getContext(), V = g.view, W = E.canvas.width, H = E.canvas.height, A = new Uint8Array(W * H * 4), B = new Uint8Array(W * H * 4), out = [];
const OPT = window.__same || {}, HALF = Math.PI / 2;
await run(2); V.finish(); HWX.life && 0;
const shoot = (buf) => { for (let i = 0; i < 5; i++) step(1, 0, true); step(1, 0, true); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, buf); };
const jpg = (buf) => { const c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d'), d = x.createImageData(W, H); for (let y = 0; y < H; y++) d.data.set(buf.subarray((H - 1 - y) * W * 4, (H - y) * W * 4), y * W * 4); for (let i = 3; i < d.data.length; i += 4) d.data[i] = 255; x.putImageData(d, 0, 0); return c.toDataURL('image/jpeg', 0.9); };
// [name, hour, player x, z, camera x, y, z, target x, y, z]
const spots = OPT.spots || [['start', 12, 405.5, 26, 409.5, 2.4, 24.5, 400, 1.6, 28], ['corner', 9, 396, 40, 400, 2.2, 52, 330, 6, 40], ['downtown', 15, -283, -384, -283, 2.4, -378, -290, 5, -430], ['avenue', 17, 290, 300, 290, 2.6, 330, 286, 3, 200], ['havana', 10, -215, 40, -200, 3, 42, -300, 3, 40], ['beach', 11, 500, 60, 505, 2.2, 66, 400, 8, -60], ['roof', 14, 300, 60, 330, 45, 120, 200, 0, 0], ['air', 15, 300, 60, 330, 150, 260, -60, 0, -160]];
for (const [n, h, px, pz, x, y, z, tx, ty, tz] of spots) {
  hour(h); g.player.teleport(new g.player.renderPos.constructor(px, 0.17, pz), 0); cam(x, y, z, tx, ty, tz); await run(2.5); V.finish();
  V.ref = false; shoot(A); const c1 = E.renderer.info.render.calls, t1 = E.renderer.info.render.triangles; V.ref = true; shoot(B); const c2 = E.renderer.info.render.calls, t2 = E.renderer.info.render.triangles; V.ref = false;
  let d8 = 0, d24 = 0, bx = 0, by = 0; const grid = new Map(); for (let i = 0; i < A.length; i += 4) { const d = Math.max(Math.abs(A[i] - B[i]), Math.abs(A[i + 1] - B[i + 1]), Math.abs(A[i + 2] - B[i + 2])); if (d > 8) d8++; if (d > 24) { d24++; const p = i >> 2, k = ((p % W) >> 5) + ',' + ((H - 1 - ((p / W) | 0)) >> 5); grid.set(k, (grid.get(k) || 0) + 1); } }
  const worst = [...grid].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k, c]) => k.split(',').map((q) => q * 32).join('x') + ':' + c); void bx; void by;
  out.push(`${n.padEnd(9)} differs >8: ${((d8 / (W * H)) * 100).toFixed(2)}%  >24: ${((d24 / (W * H)) * 100).toFixed(2)}%  calls ${c1}/${c2} tris ${(t1 / 1e6).toFixed(2)}/${(t2 / 1e6).toFixed(2)}M  worst 32px tiles ${worst.join(' ')}`);
  if (window.__save) { await window.__save(n + '-new.jpg', jpg(A)); await window.__save(n + '-ref.jpg', jpg(B)); }
}
return out.join('\n');
