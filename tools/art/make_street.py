#!/usr/bin/env python3
"""Paints the picture of all street furniture (benches, bins, newspaper boxes, cabinets, meters, signs, street names, posters): plain surfaces
with wear (painted metal, concrete, wood, perforated sheet), and everything that is printed. Every name is invented; the fonts are open licensed.
usage: make_street.py REPO   -> public/assets/tex/street.webp and src/world/street-atlas.js"""
import json, math, os, re, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont
from scipy import ndimage as nd
REPO = sys.argv[1]; W = 1024; S = 4; G = '/usr/share/fonts/truetype/google-fonts/ofl/'
FONTS = dict(sign=G + 'firasans/FiraSans-SemiBold.ttf', bold=G + 'firasans/FiraSans-ExtraBold.ttf', heavy=G + 'archivoblack/ArchivoBlack-Regular.ttf', tall=G + 'anton/Anton-Regular.ttf', serif='/usr/share/fonts/truetype/adf/GilliusADF-BoldCond.otf', news=G + 'bitter/Bitter[wght].ttf', text=G + 'firasans/FiraSans-Medium.ttf')
_f = {}
def font(n, px):
    k = (n, int(px))
    if k not in _f:
        _f[k] = ImageFont.truetype(FONTS[n], int(px))
        if n == 'news': _f[k].set_variation_by_axes([800])
    return _f[k]
atlas = np.zeros((W, W, 4), np.float32); atlas[..., :3] = .5; atlas[..., 3] = 1; CELL = {}
def rnd(s): return np.random.default_rng(s)
def noise(w, h, sx, sy, seed):
    a = rnd(seed).random((max(2, int(h / sy) + 3), max(2, int(w / sx) + 3))).astype(np.float32); im = Image.fromarray(a).resize((int(a.shape[1] * sx), int(a.shape[0] * sy)), Image.BICUBIC); return np.asarray(im)[:h, :w]
def fbm(w, h, s, seed, o=4): r = sum(noise(w, h, max(1.5, s / 2 ** i), max(1.5, s / 2 ** i), seed + i) * .5 ** i for i in range(o)); r = r - r.min(); return r / r.max()
def put(name, x, y, im, a=None):
    im = np.clip(np.asarray(im, np.float32), 0, 1); h, w = im.shape[:2]; atlas[y:y + h, x:x + w, :3] = im[..., :3]; atlas[y:y + h, x:x + w, 3] = 1 if a is None else a
    if name: CELL[name] = [x, y, w, h]
hx = lambda c: np.array([int(c[i:i + 2], 16) for i in (0, 2, 4)], np.float32) / 255
class Card: # drawn four times too large, then made smaller
    def __init__(s, w, h, bg='ffffff'): s.w, s.h = w, h; s.im = Image.new('RGB', (w * S, h * S), '#' + bg); s.d = ImageDraw.Draw(s.im)
    def box(s, x0, y0, x1, y1, c, r=0, line=None, lw=1): s.d.rounded_rectangle([x0 * S, y0 * S, x1 * S, y1 * S], r * S, fill=None if c is None else '#' + c, outline=None if line is None else '#' + line, width=int(lw * S)); return s
    def text(s, t, x0, y0, x1, y1, f='sign', c='000000', a='c', size=0):
        F = font(f, 200); b = F.getbbox(t); k = size * S / 200 if size else min((x1 - x0) * S / max(1, b[2] - b[0]), (y1 - y0) * S / max(1, b[3] - b[1])); F = font(f, 200 * k); b = F.getbbox(t); tw, th = b[2] - b[0], b[3] - b[1]
        x = {'c': (x0 + x1) / 2 * S - tw / 2, 'l': x0 * S, 'r': x1 * S - tw}[a] - b[0]; s.d.text((x, (y0 + y1) / 2 * S - (F.getbbox('H')[1] + F.getbbox('H')[3]) / 2 if size else (y0 + y1) / 2 * S - th / 2 - b[1]), t, font=F, fill='#' + c); return s
    def poly(s, p, c): s.d.polygon([(x * S, y * S) for x, y in p], fill='#' + c); return s
    def line(s, p, c, w): s.d.line([(x * S, y * S) for x, y in p], fill='#' + c, width=max(1, int(w * S)), joint='curve'); return s
    def disc(s, x, y, r, c, line=None, lw=1): s.d.ellipse([(x - r) * S, (y - r) * S, (x + r) * S, (y + r) * S], fill=None if c is None else '#' + c, outline=None if line is None else '#' + line, width=int(lw * S)); return s
    def out(s): return np.asarray(s.im.resize((s.w, s.h), Image.LANCZOS), np.float32) / 255
def wear(a, seed, dirt=.22, chips=0., streak=.12):
    h, w = a.shape[:2]; n = fbm(w, h, max(w, h) / 3, seed); y = np.linspace(0, 1, h)[:, None]; st = noise(w, h, 3, h * .9, seed + 5); a = a * (1 - dirt * (.35 * n + .65 * y ** 3 * (.5 + n)) - streak * np.clip(st - .55, 0, 1) * (1 - y * .4))[..., None]
    if chips: k = fbm(w, h, 14, seed + 9, 4); e = np.clip((k - (1 - chips)) * 14, 0, 1)[..., None]; a = a * (1 - e) + np.array([.36, .27, .2], np.float32) * (.7 + .5 * n[..., None]) * e
    return a

# ---------- plain surfaces (light grey: the mesh gives them their colour) ----------
n = fbm(256, 256, 90, 1); f = noise(256, 256, 1.5, 1.5, 7); m = .86 + .05 * (f - .5) - .1 * (n - .4); r = rnd(3)
im = Image.new('L', (1024, 1024)); d = ImageDraw.Draw(im)
for _ in range(90): x, y, a, l = r.random() * 1024, r.random() * 1024, r.normal(0, .5) + (1.57 if r.random() < .3 else 0), r.random() ** 2 * 260; d.line([(x, y), (x + math.cos(a) * l, y + math.sin(a) * l)], fill=int(60 + 140 * r.random()), width=2)
m -= .14 * np.asarray(im.resize((256, 256), Image.LANCZOS), np.float32) / 255; k = fbm(256, 256, 30, 21, 5); chip = np.clip((k - .845) * 16, 0, 1)[..., None]; m = np.dstack([m] * 3) * (1 - chip) + np.array([.47, .36, .28]) * (.7 + .5 * n[..., None]) * chip; st = noise(256, 256, 5, 200, 5); m *= 1 - .12 * np.clip(st - .5, 0, 1)[..., None]; put('metal', 0, 0, m)
def scan(name, x, y, w, h, sz, blur=60, gain=1.):
    a = np.asarray(Image.open(f'{REPO}/public/assets/tex/{name}').convert('RGB').crop((x, y, x + sz[0], y + sz[1])).resize((w, h), Image.LANCZOS), np.float32) / 255; b = np.dstack([nd.gaussian_filter(a[..., i], blur, mode='wrap') for i in range(3)]); return np.clip(a / b, .3, 1.8) ** gain
c = scan('brushed_concrete_03_diff.webp', 0, 0, 256, 256, (512, 512), 40, .8); pit = noise(256, 256, 2.6, 2.6, 31) * .5 + noise(256, 256, 6, 6, 32) * .5; c = c * (.8 - .1 * (fbm(256, 256, 110, 12) - .3))[..., None]; c *= 1 - .4 * np.clip((.17 - pit) * 9, 0, 1)[..., None]; put('conc', 256, 0, c)
wd = np.asarray(Image.open(f'{REPO}/public/assets/tex/brown_planks_05_diff.webp').convert('RGB'), np.float32) / 255; H = wd.shape[0]; rows = []
for i in range(4): # four boards, grain along the board; the scan decides the pattern, the colour is evened out
    q = Image.fromarray((wd * 255).astype(np.uint8)); vert = np.abs(np.diff(wd.mean(2), axis=1)).mean() > np.abs(np.diff(wd.mean(2), axis=0)).mean(); q = q.rotate(90, expand=True) if vert else q
    b = np.asarray(q, np.float32) / 255; hh = 36 * H // 1024; y0 = int((.06 + .235 * i) * H); b = np.asarray(Image.fromarray((b[y0:y0 + hh, :] * 255).astype(np.uint8)).resize((512, 32), Image.LANCZOS), np.float32) / 255; b = b / b.mean((0, 1)); e = np.minimum(np.arange(32), 31 - np.arange(32)); b *= (.72 + .28 * np.clip(e / 2.5, 0, 1))[:, None, None]; g = noise(512, 32, 70, 1.3, 60 + i); b *= (.9 + .2 * g)[..., None]; rows.append(b)
put('wood', 512, 0, np.vstack(rows) * np.array([.62, .5, .38]))
yy, xx = np.mgrid[0:128 * 4, 0:256 * 4] / 4.; px, py = 11., 11. * .866; row = np.floor(yy / py); hole = np.hypot((xx + (row % 2) * px / 2) % px - px / 2, yy % py - py / 2) < 3.5; al = 1 - np.asarray(Image.fromarray((hole * 255).astype(np.uint8)).resize((256, 128), Image.BOX), np.float32) / 255; put('perf', 512, 128, np.asarray(m, np.float32)[:128, :256] * .95, al)
v = (np.mgrid[0:128, 0:128][0] % 16) / 16.; sh = np.where(v < .55, .9 - .25 * v, np.where(v < .7, .25, .62 + .3 * (v - .7) / .3)); xx = np.mgrid[0:128, 0:128][1]; sh = np.where((xx < 8) | (xx > 119), .85, sh); put('vent', 768, 128, np.dstack([sh * m[:128, :128, i] / .86 for i in range(3)]))
q = Image.new('RGBA', (1024, 1024), (30, 30, 30, 0)); d = ImageDraw.Draw(q); C = 512; R = lambda k: [C - k, C - k, C + k, C + k] # bicycle wheel
for i in range(28): a = i / 28 * math.tau; b = a + (.42 if i % 2 else -.42); d.line([(C + math.cos(b) * 34, C + math.sin(b) * 34), (C + math.cos(a) * 420, C + math.sin(a) * 420)], fill=(150, 152, 155, 255), width=11)
d.ellipse(R(506), outline=(26, 26, 27, 255), width=66); d.ellipse(R(446), outline=(176, 178, 180, 255), width=30); d.ellipse(R(44), fill=(120, 122, 125, 255)); d.ellipse(R(20), fill=(40, 40, 42, 255)); q = np.asarray(q.resize((128, 128), Image.BOX), np.float32) / 255; al = np.clip(q[..., 3] * 1.7, 0, 1); put('wheel', 896, 128, q[..., :3] / np.maximum(.15, 1), al)
c = q[..., :3]; atlas[128:256, 896:1024, :3] = np.where(q[..., 3:] > .02, c, .3)

# ---------- boxes and cabinets ----------
def paper(c, x0, y0, x1, y1, title, seed, tint='f1efe6'):
    c.box(x0, y0, x1, y1, tint); w = x1 - x0; c.text(title, x0 + 3, y0 + 3, x1 - 3, y0 + 13, 'news', '141414'); c.line([(x0 + 3, y0 + 16), (x1 - 3, y0 + 16)], '222222', .6); r = rnd(seed); c.text(['STORM TURNS SOUTH', 'PIER REOPENS FRIDAY', 'RECORD CROWDS AT BEACH', 'MARINA EXPANSION VOTE'][seed % 4], x0 + 3, y0 + 18, x1 - 3, y0 + 26, 'bold', '1a1a1a')
    g = ['2a6f97', 'd9854a', '3f8a7a', 'b24f5e'][seed % 4]; c.box(x0 + 3, y0 + 29, x0 + w * .62, y0 + 58, g); c.poly([(x0 + 3, y0 + 58), (x0 + w * .3, y0 + 42), (x0 + w * .62, y0 + 58)], '21323c'); c.disc(x0 + w * .46, y0 + 37, 4, 'ffe2a0')
    for i in range(9): c.box(x0 + w * .66, y0 + 30 + i * 3.3, x1 - 3 - r.random() * 5, y0 + 31.3 + i * 3.3, '6d6d6a')
    for i in range(6):
        for j in range(3): c.box(x0 + 3 + j * (w - 6) / 3, y0 + 62 + i * 3.3, x0 + 1 + (j + 1) * (w - 6) / 3 - r.random() * 4, y0 + 63.3 + i * 3.3, '777774')
def newsbox(name, x, col, dark, title, sub, seed, free=False):
    c = Card(128, 256, col); c.box(3, 3, 125, 253, None, 4, dark, 1.2); c.box(9, 10, 119, 44, dark, 3); c.text(title, 14, 14, 114, 33, 'heavy' if free else 'news', 'ffffff'); c.text(sub, 20, 35, 108, 41, 'text', 'e8e8e0')
    c.box(10, 52, 118, 158, '20262a', 4); c.box(13, 55, 115, 155, '5b666c', 2); paper(c, 20, 60, 108, 153, title, seed); c.poly([(13, 100), (60, 55), (84, 55), (13, 124)], '9fb0b6') if False else None
    c.box(36, 164, 92, 174, '9a9c9c', 3); c.box(40, 166, 88, 169, '5a5c5c', 1) # handle
    if not free: c.box(94, 164, 114, 186, '8d8f8f', 2); c.box(102, 168, 106, 176, '1d1d1d'); c.disc(104, 181, 2.5, '4a4a4a'); c.text('$1.50', 12, 165, 32, 173, 'bold', 'ffffff')
    c.text(['NEWS EVERY MORNING', 'NOTICIAS DE LA CIUDAD', 'TAKE ONE - FREE', 'HOMES FOR SALE - FREE'][seed % 4], 14, 192, 114, 202, 'sign', 'ffffff'); a = wear(c.out(), 40 + seed, .3, .1); r = rnd(seed + 3)
    q = Image.fromarray((np.clip(a, 0, 1) * 255).astype(np.uint8)).resize((512, 1024)); d = ImageDraw.Draw(q) # stickers, a marker tag
    for i in range(3 + seed % 3): sx, sy, sr = r.random() * 380 + 40, 820 + r.random() * 130, 18 + r.random() * 26; d.ellipse([sx - sr, sy - sr, sx + sr, sy + sr], fill=tuple(int(v) for v in r.integers(40, 235, 3)), outline=(235, 235, 230), width=4)
    a = np.asarray(q.resize((128, 256), Image.LANCZOS), np.float32) / 255; al = np.clip((np.mgrid[0:256, 0:128][1] * 0 + 1), 0, 1); g = np.zeros((256, 128), np.float32); g[56:155, 14:114] = .06; put(name, x, 256, a + g[..., None])
newsbox('news0', 0, 'b3271e', '6d130e', 'SOLANA POST', 'the city since 1926', 0); newsbox('news1', 128, '1f4f8f', '0f2c55', 'EL FARO', 'el diario de la bahia', 1); newsbox('news2', 256, 'e2b21c', '7a5a06', 'BEACH WEEKLY', 'music / food / nights', 2, True); newsbox('news3', 384, '2f7a55', '17452e', 'KEY & DOOR', 'homes and condos', 3, True)
c = Card(256, 256, '8f9a8c') # utility cabinet: two doors, vents, warnings
c.box(5, 5, 251, 251, None, 3, '5e685c', 1.5); c.line([(128, 6), (128, 250)], '3c433b', 2); [c.box(x, y, x + 6, y + 14, '5a6458', 1) for x in (8, 242) for y in (28, 122, 214)]; c.box(134, 118, 148, 146, '6d7269', 2); c.disc(141, 126, 4, 'a9aca6'); c.box(139, 130, 143, 142, '3a3d38')
for x in (26, 156): [c.box(x, 24 + i * 7, x + 74, 27 + i * 7, '4b534a', 1) for i in range(7)]; [c.box(x, 27 + i * 7, x + 74, 28 + i * 7, 'b4beb1') for i in range(7)]
c.box(30, 92, 96, 132, 'f0c419', 2, '1b1b1b', 1.4); c.poly([(43, 126), (58, 98), (73, 126)], '1b1b1b'); c.poly([(59, 103), (54, 115), (58, 115), (56, 123), (63, 111), (59, 111), (61, 103)], 'f0c419'); c.text('DANGER', 32, 80, 94, 90, 'bold', '7c1712'); c.box(160, 90, 226, 106, 'e9eae6', 1); c.text('SOLANA POWER & LIGHT', 163, 92, 223, 98, 'sign', '1c3f6e'); c.text('CAB 0417 - KEEP CLEAR', 163, 99, 223, 104, 'text', '333333')
a = wear(c.out(), 77, .34, .1, .2); q = Image.fromarray((np.clip(a, 0, 1) * 255).astype(np.uint8)).resize((1024, 1024)); d = ImageDraw.Draw(q); r = rnd(8)
tag = lambda x, y, w, h, n, c, k, q: d.line([(x + w * i / n + h * .42 * math.sin(i * .37 + q), y + h * .5 * math.sin(i * .37 * (1 + .12 * math.sin(i * .05 + q))  + 1.4 + q) * (1 - .35 * i / n)) for i in range(n)], fill=c, width=k, joint='curve')
tag(150, 760, 470, 170, 150, (24, 26, 44), 12, 0.); tag(560, 610, 300, 90, 110, (150, 34, 74), 9, 1.); d.line([(130, 870), (560, 850)], fill=(24, 26, 44), width=9)
for i in range(9): sx, sy, w2 = 60 + r.random() * 860, 560 + r.random() * 380, 24 + r.random() * 40; d.rounded_rectangle([sx, sy, sx + w2 * 1.6, sy + w2], 8, fill=tuple(int(v) for v in r.integers(50, 240, 3)), outline=(240, 240, 235), width=4)
put('cabinet', 512, 256, np.asarray(q.resize((256, 256), Image.LANCZOS), np.float32) / 255)
c = Card(128, 256, '2f3a42'); c.box(8, 8, 120, 44, '1f6fb5', 3); c.text('P', 14, 12, 40, 40, 'bold', 'ffffff'); c.text('PAY HERE', 46, 14, 114, 27, 'bold', 'ffffff'); c.text('PAGUE AQUI', 46, 30, 114, 39, 'sign', 'dbe8f2'); c.box(18, 54, 110, 98, '11181a', 3); c.box(22, 58, 106, 94, 'a9c7a2', 1); c.text('ZONE 4  12:40', 26, 61, 102, 70, 'sign', '17301c'); c.text('$4.00 / HOUR', 26, 73, 102, 81, 'sign', '17301c'); c.text('INSERT CARD', 26, 84, 102, 91, 'text', '17301c') # pay station
[c.box(20 + j * 16, 106 + i * 13, 32 + j * 16, 116 + i * 13, 'c9ccca', 2) for i in range(4) for j in range(3)]; c.disc(88, 112, 6.5, '3f9a4c'); c.disc(88, 130, 6.5, 'b3302a'); c.box(74, 144, 108, 150, '0c0c0c', 1); c.box(20, 166, 60, 172, '0c0c0c', 1); c.box(70, 160, 108, 184, '161b1e', 3); c.text('RECEIPT', 72, 187, 106, 193, 'text', 'c9ccca'); c.text('2 HOUR LIMIT', 14, 204, 114, 214, 'bold', 'f2c230'); c.text('8AM - 6PM  MON - SAT', 14, 218, 114, 226, 'text', 'e6e6e2'); put('pay', 768, 256, wear(c.out(), 51, .22, .04))
c = Card(128, 128, '1d3f7d'); c.box(0, 34, 128, 40, 'c92a2a'); c.box(0, 42, 128, 44, 'e9e9e4'); c.poly([(16, 26), (52, 8), (40, 18), (58, 16), (38, 28)], 'e9e9e4'); c.text('POST', 62, 9, 118, 28, 'heavy', 'e9e9e4'); c.box(24, 54, 104, 104, 'e9e9e4', 2); c.text('PICKUP TIMES', 28, 57, 100, 65, 'bold', '1d3f7d'); [c.text(t, 30, 69 + i * 11, 98, 77 + i * 11, 'text', '30343a') for i, t in enumerate(('MON - FRI   10:00   17:00', 'SATURDAY   12:00', 'SUNDAY   NO PICKUP'))]; put('mail', 896, 256, wear(c.out(), 61, .25, .07))
c = Card(64, 96, '6f7478'); c.disc(32, 30, 25, '15191b'); c.disc(32, 30, 22, 'c3cfc4'); c.text('0:38', 14, 22, 50, 36, 'bold', '1d2a20'); c.box(22, 62, 42, 68, '0b0b0b', 1); c.text('25c  $1', 12, 72, 52, 80, 'sign', 'f3f3ee'); c.box(10, 83, 54, 92, '2d6b3c', 1); c.text('2 HR', 14, 84, 50, 91, 'bold', 'ffffff'); put('meter', 896, 384, wear(c.out(), 71, .2, .06))
c = Card(64, 64, 'e8443a'); [c.disc(8 + 16 * (i % 4) + (8 if (i // 4) % 2 else 0), 8 + 16 * (i // 4), 8.4, k) for i, k in enumerate(['f29a1f', 'e8443a', 'f6c62a', '7db53c'] * 4)]; [c.disc(6 + 16 * (i % 4) + (8 if (i // 4) % 2 else 0), 5 + 16 * (i // 4), 2.2, 'fff1c9') for i in range(16)]; put('fruit', 960, 384, c.out())
c = Card(64, 64, '14181a'); [c.box(5, 6 + i * 14, 59, 16 + i * 14, k, 1) for i, k in enumerate(('d8d6cc', 'b9c7cf', 'cfc3b0', 'c9d0c0'))]; put('shelf', 960, 448, c.out())
put('dark', 896, 480, np.full((32, 64, 3), .09, np.float32) * (.8 + .4 * noise(64, 32, 6, 6, 2))[..., None])

# ---------- posters, traffic signs ----------
def grad(w, h, stops): y = np.linspace(0, 1, h); a = np.stack([np.interp(y, [s[0] for s in stops], [hx(s[1])[i] for s in stops]) for i in range(3)], 1); return Image.fromarray((np.repeat(a[:, None], w, 1) * 255).astype(np.uint8))
def palm(c, x, y, h, col, s=1.):
    p = [(x + s * h * .16 * t * t, y - h * t) for t in np.linspace(0, 1, 9)]; c.line(p, col, h * .035); X, Y = p[-1]
    for i in range(9): a = -math.pi * (.02 + .12 * i); c.poly([(X, Y)] + [(X + math.cos(a) * h * .42 * t, Y + math.sin(a) * h * .3 * t + h * .34 * t * t - h * .03 * math.sin(t * 3.1)) for t in np.linspace(.1, 1, 7)] + [(X + math.cos(a) * h * .42 * t, Y + math.sin(a) * h * .3 * t + h * .34 * t * t + h * .035 * math.sin(t * 3.1)) for t in np.linspace(1, .1, 7)], col)
c = Card(152, 224); c.im.paste(grad(152 * S, 224 * S, [(0, '2b1a4f'), (.45, 'd8436b'), (.75, 'ffb25a'), (1, 'ffd98f')])); c.disc(76, 126, 34, 'fff0b8'); [c.box(0, 134 + i * 7, 152, 136 + i * 7 + i * .5, ['e4596a', 'f08a5c', 'f6a45c', 'fbbd67'][i]) for i in range(4)]; c.box(0, 166, 152, 224, '1a1230'); palm(c, 26, 172, 92, '1a1230'); palm(c, 128, 172, 74, '1a1230', -1); c.text('SOL 97.3', 14, 14, 138, 44, 'tall', 'fff3d6'); c.text('THE SOUND OF THE COAST', 16, 48, 136, 57, 'sign', 'ffd9c0'); c.text('LISTEN ALL NIGHT', 24, 186, 128, 200, 'bold', 'ffb25a'); put('ad0', 0, 512, c.out())
c = Card(152, 224); c.im.paste(grad(152 * S, 224 * S, [(0, '8fd6ea'), (.55, 'e9f6f2'), (1, 'f7e6c4')])); c.poly([(0, 150), (152, 130), (152, 224), (0, 224)], '1c9fa8'); c.poly([(0, 172), (152, 156), (152, 224), (0, 224)], '137b88'); c.box(58, 62, 94, 168, 'f4efe2', 8); c.box(58, 84, 94, 150, 'e9672b', 0); c.box(66, 48, 86, 64, 'cfd4d2', 3); c.text('COCO', 60, 90, 92, 104, 'tall', 'ffffff'); c.text('FRIO', 60, 108, 92, 122, 'tall', 'ffffff'); c.disc(76, 137, 8, 'f7f2e2'); [c.disc(x, y, q, 'ffffff') for x, y, q in ((44, 96, 3), (108, 80, 4), (112, 120, 2.6), (36, 130, 3.6), (48, 66, 2))]; c.text('ICE COLD COCONUT WATER', 10, 14, 142, 26, 'bold', '0e4f5c'); c.text('OPEN. SIP. BREATHE.', 26, 196, 126, 207, 'sign', 'ffffff'); put('ad1', 152, 512, c.out())
c = Card(152, 224); c.im.paste(grad(152 * S, 224 * S, [(0, '0d2340'), (.6, '1f5f8f'), (1, '7fc0d8')])); c.poly([(20, 118), (120, 74), (138, 78), (136, 86), (96, 110), (110, 150), (100, 150), (78, 118), (44, 130), (38, 146), (31, 146), (32, 128)], 'f4f6f7'); c.poly([(120, 74), (138, 78), (136, 86), (122, 92)], 'e2572b'); [c.disc(x, y, q, 'cfe6ee') for x, y, q in ((30, 180, 14), (50, 186, 18), (74, 182, 15), (110, 190, 20), (134, 186, 13))]; c.text('FLY SOLANA AIR', 14, 16, 138, 34, 'heavy', 'ffffff'); c.text('ISLANDS DAILY FROM $59', 20, 40, 132, 50, 'sign', '9fd3ea'); c.box(30, 200, 122, 216, 'e2572b', 7); c.text('solana-air.fly', 40, 203, 112, 213, 'sign', 'ffffff'); put('ad2', 304, 512, c.out())
def plate(w, h, bg, draw, r=6, seed=0, edge=None): # sheet metal sign with rounded corners
    c = Card(w, h, bg); draw(c); a = wear(c.out(), 90 + seed, .12, .015, .08); im = Image.new('L', (w * S, h * S)); ImageDraw.Draw(im).rounded_rectangle([0, 0, w * S - 1, h * S - 1], r * S, fill=255); return a, np.asarray(im.resize((w, h), Image.BOX), np.float32) / 255
def octo(c): P = lambda R: [(64 + math.cos(math.pi / 8 + i * math.pi / 4) * R, 64 + math.sin(math.pi / 8 + i * math.pi / 4) * R) for i in range(8)]; c.poly(P(69), 'f2f2ee'); c.poly(P(64), 'b01c20'); c.text('STOP', 18, 44, 110, 84, 'sign', 'f2f2ee')
c = Card(128, 128, 'b01c20'); octo(c); a = wear(c.out(), 90, .1, .01, .06); im = Image.new('L', (512, 512)); ImageDraw.Draw(im).polygon([(256 + math.cos(math.pi / 8 + i * math.pi / 4) * 276, 256 + math.sin(math.pi / 8 + i * math.pi / 4) * 276) for i in range(8)], fill=255); put('stop', 456, 512, a, np.asarray(im.resize((128, 128), Image.BOX), np.float32) / 255)
arrow = lambda c, x0, x1, y, k, both=True: (c.line([(x0 + 3, y), (x1 - 3, y)], k, 2.6), c.poly([(x1, y), (x1 - 8, y - 5), (x1 - 8, y + 5)], k), c.poly([(x0, y), (x0 + 8, y - 5), (x0 + 8, y + 5)], k) if both else None)
put('nopark', 584, 512, *plate(96, 128, 'f1f1ec', lambda c: (c.box(3, 3, 93, 125, None, 5, 'b01c20', 2), c.text('NO', 26, 10, 70, 30, 'bold', 'b01c20'), c.text('PARKING', 9, 36, 87, 54, 'bold', 'b01c20'), c.text('ANY TIME', 14, 62, 82, 76, 'sign', 'b01c20'), arrow(c, 14, 82, 98, 'b01c20')), seed=1))
put('speed', 680, 512, *plate(96, 128, 'f1f1ec', lambda c: (c.box(3, 3, 93, 125, None, 5, '1a1a1a', 2), c.text('SPEED', 16, 10, 80, 26, 'sign', '1a1a1a'), c.text('LIMIT', 20, 31, 76, 46, 'sign', '1a1a1a'), c.text('30', 14, 54, 82, 114, 'bold', '1a1a1a')), seed=2))
put('twohour', 776, 512, *plate(96, 128, 'f1f1ec', lambda c: (c.box(3, 3, 93, 125, None, 5, '1d6b3a', 2), c.text('2 HOUR', 12, 11, 84, 30, 'bold', '1d6b3a'), c.text('PARKING', 12, 36, 84, 51, 'bold', '1d6b3a'), c.text('8AM - 6PM', 16, 60, 80, 71, 'sign', '1d6b3a'), c.text('EXCEPT SUNDAY', 13, 78, 83, 87, 'sign', '1d6b3a'), arrow(c, 14, 82, 106, '1d6b3a')), seed=3))
def busp(c): c.box(0, 0, 96, 84, '0f6e8c'); c.box(24, 14, 72, 52, 'ffffff', 7); c.box(29, 20, 67, 37, '0f6e8c', 2); c.disc(33, 45, 3.4, '0f6e8c'); c.disc(63, 45, 3.4, '0f6e8c'); c.box(27, 52, 35, 58, 'ffffff', 1); c.box(61, 52, 69, 58, 'ffffff', 1); c.text('BUS STOP', 12, 64, 84, 78, 'bold', 'ffffff'); c.box(10, 92, 44, 114, 'e2572b', 3); c.text('A', 18, 95, 36, 111, 'bold', 'ffffff'); c.text('Beach Loop', 48, 95, 91, 103, 'sign', '222222'); c.box(10, 120, 44, 142, '2b8a4b', 3); c.text('12', 16, 123, 38, 139, 'bold', 'ffffff'); c.text('Downtown', 48, 123, 91, 131, 'sign', '222222'); c.text('every 15 min', 48, 106, 88, 112, 'text', '555555'); c.text('every 20 min', 48, 134, 88, 140, 'text', '555555')
put('bus', 872, 512, *plate(96, 160, 'f1f1ec', busp, seed=4))
def acc(c): c.box(3, 3, 157, 93, None, 6, 'f2f2ee', 2); [c.line([(14 + i * 1.6, 34 + j * 12 + 4 * math.sin(i * .42)) for i in range(26)], 'f2f2ee', 3.4) for j in range(3)]; c.text('BEACH', 66, 16, 148, 42, 'bold', 'f2f2ee'); c.text('ACCESS', 66, 50, 148, 76, 'bold', 'f2f2ee')
put('access', 456, 640, *plate(160, 96, '1c5f93', acc, seed=5))
put('oneway', 616, 640, *plate(160, 48, '161616', lambda c: (c.poly([(8, 13), (118, 13), (118, 4), (153, 24), (118, 44), (118, 35), (8, 35)], 'f1f1ec'), c.text('ONE WAY', 18, 16, 112, 32, 'bold', '161616')), 3, 6))
put('closed', 616, 688, *plate(160, 48, 'f1f1ec', lambda c: (c.box(2, 2, 158, 46, None, 3, '1a1a1a', 2), c.text('BRIDGE CLOSED', 9, 13, 151, 35, 'bold', '1a1a1a')), 3, 7))
def walk(c): c.box(4, 4, 92, 92, None, 5, '1a1a1a', 2); c.disc(50, 20, 7, '1a1a1a'); c.line([(48, 30), (46, 54)], '1a1a1a', 11); c.line([(46, 54), (60, 70), (62, 84)], '1a1a1a', 6.5); c.line([(46, 54), (38, 70), (26, 82)], '1a1a1a', 6.5); c.line([(50, 32), (64, 46), (72, 46)], '1a1a1a', 5); c.line([(46, 32), (34, 44), (30, 54)], '1a1a1a', 5)
put('walk', 776, 640, *plate(96, 96, 'd8e02c', walk, seed=8))
def stripe(a, b): c = Card(152, 32, a); [c.poly([(x, 32), (x + 16, 32), (x + 48, 0), (x + 32, 0)], b) for x in range(-64, 170, 32)]; return wear(c.out(), 99, .2, .04)
put('stripe0', 872, 672, stripe('eeeeea', 'c4261f')); put('stripe1', 872, 704, stripe('eeeeea', 'e4681c'))
c = Card(56, 160, '2a2f2c'); c.text('MENU', 8, 6, 48, 18, 'heavy', 'f2c86b'); [(c.text(t, 5, 24 + i * 15, 36, 32 + i * 15, 'text', 'f1efe6', 'l'), c.text(p, 38, 24 + i * 15, 52, 32 + i * 15, 'sign', 'f2c86b', 'r')) for i, (t, p) in enumerate((('Coco frio', '4'), ('Mango', '3'), ('Guava', '3'), ('Batido', '6'), ('Cafecito', '2'), ('Pastelito', '2'), ('Agua', '2'), ('Limonada', '4'), ('Fruta', '5')))]; put('menu', 968, 512, c.out())
# ---------- kiosk boards and street names ----------
def board(t, sub, bg, fg, ac): c = Card(512, 48, bg); c.box(0, 0, 512, 3, ac); c.box(0, 45, 512, 48, ac); c.text(t, 60, 9, 330, 39, 'heavy', fg, 'l'); c.text(sub, 345, 16, 500, 32, 'sign', ac, 'l'); c.disc(32, 24, 15, ac); c.disc(32, 24, 10, bg); return wear(c.out(), 33, .1, .01)
put('kiosk0', 0, 736, board('LA FRUTERIA', 'jugos - coco - batidos', '14634f', 'fff3d6', 'f2a81d')); put('kiosk1', 512, 736, board('SUNNY SCOOPS', 'ice cream & cold drinks', 'e8577a', 'ffffff', 'ffe38a'))
src = open(f'{REPO}/src/world/citygen.js').read(); L = lambda k: re.findall(r"'([^']+)'", re.search(k + r' = \[(.*?)\]', src, re.S).group(1)); own = lambda k: [(re.search(r"name: '([^']+)'", e) or [0, None])[1] for e in re.findall(r'\{(.*?)\}', re.search(r'const ' + k + r' = \[(.*?)\];', src, re.S).group(1), re.S)]
every = [n or d for k, l in (('XROADS', 'AVE_NAMES'), ('ZROADS', 'STREET_NAMES')) for n, d in zip(own(k), L(l))]; assert len(every) <= 24, every
NAMES = {}
for i, n in enumerate(every): # white on green, a small wave in front
    c = Card(256, 40, '12604f'); c.box(1.5, 1.5, 254.5, 38.5, None, 3, 'f0f0ea', 1.3); w = n.split(' '); [c.line([(12 + k * 1.3, 15 + j * 9 + 2.6 * math.sin(k * .55)) for k in range(14)], '8fd0c4', 2.2) for j in range(2)]; tail = {'Avenue': 'AVE', 'Street': 'ST', 'Road': 'RD', 'Drive': 'DR', 'Boulevard': 'BLVD', 'Way': 'WAY'}[w[-1]]; c.text(' '.join(w[:-1]), 38, 8, 200, 32, 'sign', 'f4f4ee', 'l', 27); c.text(tail, 206, 9, 245, 21, 'sign', 'f4f4ee', 'r', 15); a = wear(c.out(), 200 + i, .1, .01, .05); x, y = (i % 4) * 256, 784 + (i // 4) * 40; put(None, x, y, a); NAMES[n] = [x, y, 256, 40]
a8 = (np.clip(atlas, 0, 1) * 255 + .5).astype(np.uint8); img = Image.fromarray(a8, 'RGBA'); out = f'{REPO}/public/assets/tex/street.webp'; img.save(out, quality=86, method=6, alpha_quality=90, exact=True); img.convert('RGB').save('/tmp/street_prev.png')
js = "// Made by tools/art/make_street.py: where things lie in tex/street.webp (1024 x 1024): x, y, width, height in pixels from the top left\nexport const STREET = {\n" + ''.join(f'  {k}: {json.dumps(v)},\n' for k, v in CELL.items()) + '};\nexport const STREET_NAMES = {\n' + ''.join(f'  {json.dumps(k)}: {json.dumps(v)},\n' for k, v in NAMES.items()) + '};\n'
open(f'{REPO}/src/world/street-atlas.js', 'w').write(js); print(os.path.getsize(out) // 1024, 'kB', len(CELL), 'cells', len(NAMES), 'names')
