# helper of light-card.mjs: draws one strip per hour (sky from horizon to zenith, sun side in the middle; then patches: white wall, pavement, road in sun | shade)
import json, os, sys
import numpy as np
from PIL import Image, ImageDraw
out, skydir = sys.argv[1:3]; rows = json.load(sys.stdin); meta = json.load(open(skydir + '/sky_meta.json')); W, H = 720, 170
I1 = np.array([[.856627153315983, .0951212405381588, .0482516061458583], [.137318972929847, .761241990602591, .101439036467562], [.11189821299995, .0767994186031903, .811302368396859]])
O1 = np.array([[1.1271005818144368, -.11060664309660323, -.016493938717834573], [-.1413297634984383, 1.157823702216272, -.016493938717834257], [-.14132976349843826, -.11060664309660294, 1.2519364065950405]])
R1 = np.array([[.6274, .3293, .0433], [.0691, .9195, .0113], [.0164, .0880, .8956]]); R2 = np.linalg.inv(R1)
def agx(c):
    c = np.maximum(c @ R1.T @ I1.T, 1e-10); x = np.clip((np.log2(c) + 12.47393) / (4.026069 + 12.47393), 0, 1); x2 = x * x; x4 = x2 * x2
    x = 15.5 * x4 * x2 - 40.14 * x4 * x + 31.96 * x4 - 6.868 * x2 * x + .4298 * x2 + .1191 * x - .00232
    return np.clip((np.maximum(x @ O1.T, 0) ** 2.2) @ R2.T, 0, 1)
def grade(c, sat=1.14, con=.3):
    l = (c @ [.2126, .7152, .0722])[..., None]; c = np.clip(l + (c - l) * sat, 0, 1); c = c * (1 - con) + con * c * c * (3 - 2 * c); return np.where(c <= .0031308, c * 12.92, 1.055 * np.power(np.maximum(c, 1e-9), 1 / 2.4) - .055)
cache = {}
def sky(k, e):
    n = k['n']; v = np.linspace(1, 0, H)[:, None]; el = v * np.pi / 2
    if not n: return None
    if n not in cache:
        im = np.asarray(Image.open(f'{skydir}/{n}.jpg').convert('RGB').resize((W, H * 2), Image.BOX), np.float32)[:H] / 255; im = np.where(im <= .04045, im / 12.92, ((im + .055) / 1.055) ** 2.4)
        w = np.sin(el) * np.cos(el); cache[n] = im / float(((im @ [.2126, .7152, .0722]) * w).sum() / (w.sum() * W))
        cache[n] = np.roll(cache[n], int(W / 2 - (meta[n]['azDeg'] / 360 + .5) * W), axis=1)
    im = cache[n]; up = np.clip(np.sin(el) / .6, 0, 1); up = (up * up * (3 - 2 * up))[..., None]; return im * (np.array(k['lo']) * (1 - up) + np.array(k['up']) * up)
S = Image.new('RGB', (W + 330, (H + 2) * len(rows))); d = ImageDraw.Draw(S)
for i, r in enumerate(rows):
    A, B, t = r['A'], r['B'], r['t']; t = t * t * (3 - 2 * t); a, b = sky(A, r['e']), sky(B, r['e']); v = np.linspace(1, 0, H)[:, None, None]; up = np.sin(v * np.pi / 2)
    nz, nh = np.array([.0021, .0044, .0118]), np.array([.0185, .0165, .0195]); ns = (nz + (nh - nz) * np.exp(-up * 5.5)) * np.ones((H, W, 3)) / .0078
    a = ns if a is None else a; b = ns if b is None else b; c = (a * (1 - t) + b * t) * r['lum']
    m = c.reshape(-1, 3).mean(0); ex = r['ex']; ip = lambda x: Image.fromarray((np.clip(grade(agx(x * ex)), 0, 1) * 255).astype(np.uint8)); y = i * (H + 2)
    S.paste(ip(c), (0, y)); s = np.sin(np.radians(max(r['e'], 0))); cs = np.cos(np.radians(max(r['e'], 0))); sun = r['I'] * np.array(r['c']); E = np.pi * m
    gb = .24 * (sun * s + E * .6) / np.pi; col = [('wall', [.78, .76, .72], sun * cs * .8 + E * .45 + gb * np.pi * .5, E * .28 + gb * np.pi * .4), ('paving', [.36, .35, .33], sun * s + E * .8, E * .5), ('road', [.11, .11, .115], sun * s + E * .8, E * .5), ('sand', [.56, .47, .35], sun * s + E, E * .8)]
    for j, (nm, al, lit, sh) in enumerate(col):
        for q, e in enumerate((lit, sh)): S.paste(ip(np.ones((H // 2, 80, 3)) * np.array(al) * e / np.pi), (W + 2 + j * 82, y + q * H // 2))
        d.text((W + 6 + j * 82, y + 2), nm, fill=(0, 0, 0))
    d.text((5, y + 3), f"{r['h']:.2f}h  elev {r['e']:.1f}  sun {r['I']:.2f}  sky {r['lum']:.3f}  ex {ex:.2f}  lamps {r['lamps']:.2f}  {A['n'] or 'night'} > {B['n'] or 'night'} {r['t']:.2f}", fill=(255, 255, 0))
S.save(out, quality=88); print(S.size)
