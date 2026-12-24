#!/usr/bin/env python3
"""Packs the wall surfaces into two pictures (one below the other, with wrapped borders so neighbours never show) and draws the dirt map.
usage: make_walls.py WORKDIR REPO  -> tex/walls_diff.webp, tex/walls_nor.webp, tex/grime.webp (+ .small.webp)
Order (see WALL in src/world/facade.js): 0 stucco 1 old plaster 2 peeling paint 3 brick 4 concrete 5 stone slabs 6 painted blocks. All but the brick are grey:
the building's own colour goes over them. Normal map: red/green = direction, blue = how much paint is left."""
import json, os, sys, urllib.request
import cv2, numpy as np
from PIL import Image
WORK, REPO = sys.argv[1], sys.argv[2]; T = f'{REPO}/public/assets/tex'; UA = {'User-Agent': 'heatwave-art-tools'}
WALLS = ['white_stucco_02', 'white_plaster_02', 'peeling_painted_wall', 'red_brick_03', 'concrete_wall_008', 'marble_01', 'painted_worn_brick']; N, PAD = 1024, 32
def get(name, key):
    p = f'{WORK}/walls/{name}_{key}.jpg'
    if not os.path.exists(p):
        os.makedirs(os.path.dirname(p), exist_ok=True); f = json.load(urllib.request.urlopen(urllib.request.Request('https://api.polyhaven.com/files/' + name, headers=UA), timeout=60)); u = f[key]['1k']['jpg']['url']; open(p, 'wb').write(urllib.request.urlopen(urllib.request.Request(u, headers=UA), timeout=120).read())
    return cv2.cvtColor(cv2.imread(p), cv2.COLOR_BGR2RGB).astype(np.float32) / 255
lin, srgb = lambda x: np.where(x <= .04045, x / 12.92, ((x + .055) / 1.055) ** 2.4), lambda x: np.where(x <= .0031308, x * 12.92, 1.055 * np.clip(x, 1e-6, None) ** (1 / 2.4) - .055)
wrap = lambda im, p: np.concatenate([im[-p:], im, im[:p]], 0)
D, NO, MEAN = [], [], []
for i, n in enumerate(WALLS):
    d = lin(get(n, 'Diffuse')); nr = get(n, 'nor_gl')
    if i != 3:
        g = d @ np.array([.2126, .7152, .0722], np.float32); low = cv2.GaussianBlur(np.tile(g, (3, 3)), (0, 0), 170)[N:2 * N, N:2 * N]; g = g / low # even out big blotches, the dirt map brings its own
        hue = d / np.clip(d.sum(2, keepdims=True), 1e-4, None) * 3; k = {1: .5, 2: .0, 4: .35, 5: .85, 0: .2, 6: .0}[i]; mask = np.ones((N, N), np.float32)
        if i == 2: # where the red paint has come off
            red = d[..., 0] / np.clip(d[..., 1], 1e-3, None); mask = np.clip((red - 1.25) * 3.2, 0, 1); mask = cv2.GaussianBlur(mask, (0, 0), 1.0); g = np.where(mask > .5, d @ np.array([.4, .3, .3], np.float32) / .27, (d @ np.array([.33, .33, .33], np.float32)) / .3)
        g = np.clip(g * .78, 0, 1.0); c = g[..., None] * ((1 - k) + k * hue / hue.mean((0, 1), keepdims=True)); nr[..., 2] = mask
    else: c = d * 1.1; nr[..., 2] = 1
    c = np.clip(c, 0, 1); MEAN.append([round(float(v), 3) for v in c.mean((0, 1))]); D.append(wrap(srgb(c), PAD)); NO.append(wrap(nr, PAD))
def save(a, name, q, sm, w=N):
    im = Image.fromarray((np.clip(np.concatenate(a, 0), 0, 1) * 255 + .5).astype(np.uint8)); full = im if w == N else im.resize((w, im.height * w // N), Image.LANCZOS); full.save(f'{T}/{name}.webp', quality=q, method=6); im.resize((sm, im.height * sm // N), Image.LANCZOS).save(f'{T}/{name}.small.webp', quality=q, method=6); print(name, full.size, os.path.getsize(f'{T}/{name}.webp') // 1024, 'KB, small', os.path.getsize(f'{T}/{name}.small.webp') // 1024, 'KB')
save(D, 'walls_diff', 76, 512); save(NO, 'walls_nor', 82, 256, 512); print('mean colours (linear):', MEAN)
# ---------------- dirt: red = blotches of every size, green = streaks running down, blue = speckles and hairline cracks; repeats without a seam
M = 512; rng = np.random.default_rng(4); fy, fx = np.meshgrid(np.fft.fftfreq(M) * M, np.fft.fftfreq(M) * M, indexing='ij')
def spec(f): z = np.fft.ifft2(np.fft.fft2(rng.standard_normal((M, M))) * f).real; return z / z.std()
norm = lambda z, c=2.3: np.clip(z / (2 * c) + .5, 0, 1)
r = np.sqrt(fx ** 2 + fy ** 2); r[0, 0] = 1e9; blot = spec(1 / (r + 1.5) ** 1.55 * (r < 1e8)); st = spec(np.exp(-(fy / 3.2) ** 2) / (np.abs(fx) + 4) ** .75 * (r < 1e8)); st = st * (1 + .35 * spec(np.exp(-(r / 7) ** 2)))
sp = spec(np.exp(-((r - 90) / 50) ** 2)); sp = np.clip((sp - 1.9) * .9, 0, 1); ridge = np.minimum(np.abs(spec(1 / (r + 2) ** 1.7 * (r < 1e8))), 1); cr = np.clip(1 - ridge / .028, 0, 1) * np.clip(spec(np.exp(-(r / 5) ** 2)) * .8 + .1, 0, 1)
g = np.dstack([norm(blot), norm(st), np.clip(np.maximum(sp * .75, cr), 0, 1)]); Image.fromarray((g * 255 + .5).astype(np.uint8)).save(f'{T}/grime.webp', quality=88, method=6); print('grime', os.path.getsize(f'{T}/grime.webp') // 1024, 'KB', g.mean((0, 1)).round(3))
Image.fromarray(np.concatenate([(np.concatenate(D, 0)[::4, ::4] * 255).astype(np.uint8)[:1904], np.zeros((0, 256, 3), np.uint8)], 0)).save(f'{WORK}/walls_prev.png'); Image.fromarray((g * 255).astype(np.uint8)).save(f'{WORK}/grime_prev.png')
