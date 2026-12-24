#!/usr/bin/env python3
"""One tileable picture for the sea: red/green = slope of small waves (from a wave spectrum), blue = foam that thins out into a net.
The shader (src/world/ocean.js) lays it over itself at several sizes, so the picture holds only a narrow range of wave lengths: then no big
wave can be recognised in every tile.   python3 tools/art/make_sea.py public/assets/misc/sea.jpg [preview.png]"""
import sys
import numpy as np
from PIL import Image
N = 512; rng = np.random.default_rng(7)
k = np.fft.fftfreq(N, 1 / N); KX, KY = np.meshgrid(k, k); K = np.hypot(KX, KY); K[0, 0] = 1; ang = np.arctan2(KY, KX)
# 5 to 60 waves per tile, every octave as steep as the next; crests mostly across the wind, some from everywhere
band = np.exp(-((np.log2(K) - np.log2(17)) / 1.15) ** 2 * 0.9) * (K >= 4) * (K < 110)
spread = 0.24 + 0.76 * np.cos(ang) ** 4
amp = np.sqrt(band * spread) / K ** 2
h = np.fft.ifft2(np.fft.fft2(rng.standard_normal((N, N))) * amp).real; h /= h.std()
h = np.exp(h * 0.42); h -= h.mean()  # sharper crests, flat troughs
H = np.fft.fft2(h); sx = np.fft.ifft2(1j * KX * H).real; sy = np.fft.ifft2(1j * KY * H).real; q = np.hypot(sx, sy).std() * 1.4; sx /= q; sy /= q
# foam: cells of a warped net (distance to the nearest and second nearest of many points), two sizes, thick knots and thin threads
def cells(n, seed):
    r = np.random.default_rng(seed); pts = r.random((n, 2)) * N; g = np.stack(np.meshgrid(np.arange(N), np.arange(N)), -1).astype(np.float32); f1 = np.full((N, N), 1e9, np.float32); f2 = f1.copy()
    for p in pts:
        d = np.abs(g + warp - p); d = np.minimum(d % N, N - d % N); d = np.hypot(d[..., 0], d[..., 1]); m = d < f1; f2 = np.where(m, f1, np.minimum(f2, d)); f1 = np.where(m, d, f1)
    return (f2 - f1) / np.sqrt(N * N / n)
def noise(f, seed): r = np.random.default_rng(seed); x = np.fft.ifft2(np.fft.fft2(r.standard_normal((N, N))) * np.exp(-(K / f) ** 2)).real; return x / x.std()
warp = np.stack([noise(9, 1) * 9 + noise(26, 2) * 3.2, noise(9, 3) * 9 + noise(26, 4) * 3.2], -1).astype(np.float32)
a, b = cells(150, 5), cells(620, 6); soft = lambda f, seed: np.clip(noise(f, seed), -1.3, 1.6); net = np.clip(1 - a / (0.27 + 0.12 * soft(7, 8)), 0, 1) ** 1.3 * 0.75 + np.clip(1 - b / (0.25 + 0.1 * soft(12, 9)), 0, 1) ** 1.4 * 0.5
foam = net + 0.1 * noise(5, 10) + 0.09 * noise(60, 11); foam = (np.argsort(np.argsort(foam.ravel())) / (N * N)).reshape(N, N)  # even spread of values: threshold 1-x covers the share x
out = np.stack([np.clip(sx * 0.21 + 0.5, 0, 1), np.clip(sy * 0.21 + 0.5, 0, 1), foam], -1); Image.fromarray((out * 255 + 0.5).astype(np.uint8)).save(sys.argv[1], quality=90, subsampling=0)
print('slope rms', sx.std(), sy.std())
if len(sys.argv) > 2:
    L = np.array([-0.5, -0.3, 0.8]); n = np.stack([-sx * 0.35, -sy * 0.35, np.ones_like(sx)], -1); n /= np.linalg.norm(n, axis=-1, keepdims=True); sh = np.clip((n @ L), 0, 1) ** 3
    Image.fromarray(np.hstack([(sh * 255).astype(np.uint8)] + [(np.clip((foam - (1 - c)) / 0.18, 0, 1) * 255).astype(np.uint8) for c in (0.55, 0.25)])).save(sys.argv[2])
