#!/usr/bin/env python3
"""Draws the decal atlas: covers, drains, cracks, patches, oil, skid marks, tactile paving, litter, road letters; graffiti, murals and stains for walls.
usage: make_decals.py WORKDIR REPO  -> public/assets/tex/decals.webp (+ .small.webp), src/world/decal-atlas.js   (all motifs invented; fonts see make_signs.py)"""
import json, math, os, random, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageFilter
from scipy import ndimage as nd
sys.argv = sys.argv[:3]; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from make_signs import fbm, noise, icon, font, col, Canvas, extrude, grow
WORK, REPO = sys.argv[1], sys.argv[2]; W, S = 2048, 2; R = random.Random(21); g = nd.gaussian_filter
def disc(w, h, cx, cy, r, soft=1.0): y, x = np.mgrid[0:h, 0:w]; return np.clip((r - np.hypot(x - cx, y - cy)) / soft + .5, 0, 1).astype(np.float32)
def iron(c, m, base=(.2, .19, .18)): n = fbm(c.w, c.h, 40, 3); c.paint(m, col(base) * np.ones((c.h, c.w, 1), np.float32) * (.75 + .5 * n[..., None])); ru = np.clip(fbm(c.w, c.h, 60, 8) * 2.4 - 1.35, 0, 1) * m; c.paint(ru * .6, (.3, .17, .1))
def relief(c, m, k=.5, r=1.2): q = g(m, r); gy, gx = np.gradient(q); c.mul(np.clip(1 + (gx * .6 + gy) * r * 3 * k, .4, 1.9))
def cover(pat):
    def f(c):
        r = c.w * .48; m = disc(c.w, c.h, c.w / 2, c.h / 2, r); ring = m - disc(c.w, c.h, c.w / 2, c.h / 2, r * .86); y, x = np.mgrid[0:c.h, 0:c.w] / c.w * 9; b = (((np.floor(x) + np.floor(y)) % 2 == 0) & (np.abs(x % 1 - .5) < .34) & (np.abs(y % 1 - .5) < .34)) if pat == 0 else (np.sin(np.hypot(x - 4.5, y - 4.5) * 4.2) > .1) & (np.sin(np.arctan2(y - 4.5, x - 4.5) * 14) > -.55); inn = disc(c.w, c.h, c.w / 2, c.h / 2, r * .8); h = np.maximum(b.astype(np.float32) * inn, ring); c.paint(disc(c.w, c.h, c.w / 2, c.h / 2, r * 1.04, 3), (.1, .1, .1)); iron(c, m); relief(c, g(h, .7), .8); c.paint((disc(c.w, c.h, c.w / 2, c.h / 2, r * .87) - disc(c.w, c.h, c.w / 2, c.h / 2, r * .83)) * .9, (.05, .05, .05))
        if pat: t = c.text('AGUA', 'barlow-condensed-700', (c.w * .32, c.h * .43, c.w * .68, c.h * .57)); c.paint(disc(c.w, c.h, c.w / 2, c.h / 2, r * .33), (.17, .16, .15)); c.paint(t, (.34, .32, .3))
    return f
def box(c, m=2): return c.rrect(m, m, c.w - m, c.h - m, 3 * S)
def utility(c): b = box(c); iron(c, b, (.42, .41, .39)); c.paint(b - c.rrect(5 * S, 5 * S, c.w - 5 * S, c.h - 5 * S, 2 * S), (.24, .23, .22)); c.paint(c.text('CABLE', 'barlow-condensed-700', (c.w * .3, c.h * .4, c.w * .7, c.h * .6)), (.28, .27, .26))
def grate(c): c.paint(box(c), (.13, .12, .11)); iron(c, box(c) - sum(c.rrect((8 + i * 11) * S, 8 * S, (14 + i * 11) * S, c.h - 8 * S, 2 * S) for i in range(int((c.w / S - 14) / 11))), (.25, .24, .22))
def line(c, pts, w, col_, a=1): im = Image.new('L', (c.w, c.h)); ImageDraw.Draw(im).line(pts, fill=255, width=max(1, int(w)), joint='curve'); c.paint(np.asarray(im, np.float32) / 255 * a, col_)
def crack(seed):
    def f(c):
        r = random.Random(seed); m = Image.new('L', (c.w, c.h)); d = ImageDraw.Draw(m)
        def walk(x, y, a, n, w):
            p = [(x, y)]
            for i in range(n): a += r.gauss(0, .5) - a * .25; x += math.cos(a) * 5 * S; y += math.sin(a) * 5 * S; y = min(max(y, 4), c.h - 4); p.append((x, y)); (r.random() < .09 and w > 1.4) and walk(x, y, a + r.choice([-1, 1]) * r.uniform(.6, 1.2), r.randint(4, 14), w * .6)
            for i in range(len(p) - 1): d.line(p[i:i + 2], fill=255, width=max(1, int(w * S * r.uniform(.5, 1.25) * (1 - .6 * i / len(p)))))
        walk(4, c.h * r.uniform(.35, .65), 0, int(c.w / 5 / S), 2.4); a = np.asarray(m, np.float32) / 255; c.paint(np.clip(g(a, 3 * S) * 1.6, 0, .3), (.1, .1, .1)); c.paint(np.clip(g(a, .6) * 1.4, 0, .95), (.045, .043, .04))
    return f
def web(c): # crazed asphalt
    r = np.random.default_rng(3); p = r.random((70, 2)) * [c.w, c.h]; y, x = np.mgrid[0:c.h, 0:c.w]; d = np.sort(np.hypot(x[..., None] - p[:, 0], y[..., None] - p[:, 1]), axis=2); e = np.clip(2.2 * S - (d[..., 1] - d[..., 0]) * .8, 0, 1); f = np.clip(1.25 - np.hypot(x / c.w - .5, y / c.h - .5) * 2.7 + (fbm(c.w, c.h, 60, 2) - .5) * .8, 0, 1); c.paint((e * f * .85).astype(np.float32), (.05, .05, .05)); c.paint((f * .18).astype(np.float32), (.12, .12, .12))
def patch(tone, seed, tar=True):
    def f(c):
        n = fbm(c.w, c.h, 18, seed); y, x = np.mgrid[0:c.h, 0:c.w]; e = np.minimum(np.minimum(x, c.w - x), np.minimum(y, c.h - y)) + (fbm(c.w, c.h, 30, seed + 4) - .5) * 9 * S; m = np.clip((e - 5 * S) / 1.5, 0, 1).astype(np.float32); sp = np.random.default_rng(seed).random((c.h, c.w)).astype(np.float32); c.paint(m * .93, col(tone) * np.ones((c.h, c.w, 1), np.float32) * (.8 + .25 * n[..., None] + .3 * g(sp - .5, .7)[..., None] * 2)); tar and c.paint(np.clip(1 - np.abs(e - 6 * S) / (3.2 * S), 0, 1).astype(np.float32) * .85, (.04, .04, .042))
    return f
def oil(seed):
    def f(c): y, x = np.mgrid[0:c.h, 0:c.w]; n = fbm(c.w, c.h, 46, seed); d = 1 - np.hypot(x / c.w - .5, y / c.h - .5) * 2.25 + (n - .5) * 1.1; m = np.clip(d * 1.5, 0, 1); dr = sum(disc(c.w, c.h, R.uniform(.12, .88) * c.w, R.uniform(.12, .88) * c.h, R.uniform(1.2, 5) * S, 2) for _ in range(12)); c.paint((np.clip(m ** 1.4 * .62 + dr * .5, 0, .78)).astype(np.float32), (.045, .042, .04))
    return f
def skid(c): y, x = np.mgrid[0:c.h, 0:c.w].astype(np.float32); y /= c.h; x /= c.w; n = noise(c.w, c.h, 200, 2.5, 5); b = sum(np.exp(-((y - q - .03 * np.sin(x * 3)) / .055) ** 4) for q in (.2, .78)); c.paint((b * (.35 + .5 * n) * np.clip(x * 5, 0, 1) * np.clip((1 - x) * 1.6, 0, 1) * .75).astype(np.float32), (.04, .04, .04))
def tact(c): c.paint(c.rrect(0, 0, c.w, c.h), (.78, .58, .13)); c.mul(.85 + .25 * fbm(c.w, c.h, 60, 5)); m = np.zeros((c.h, c.w), np.float32); nx, ny = 20, 10; [np.maximum(m, disc(c.w, c.h, (i + .5) * c.w / nx, (j + .5) * c.h / ny, c.h * .026, 1.5), out=m) for i in range(nx) for j in range(ny)]; relief(c, m, 1.1, 1); c.paint(m * .35, (.9, .74, .3)); c.mul(1 - .4 * c.ring(0, 0, c.w - 1, c.h - 1, 0, 2 * S))
def marks(c): F = lambda pts, q: line(c, [(x * c.w, y * c.h) for x, y in pts], 2.6 * S, q, .8); F([(.08, .3), (.45, .3), (.38, .15)], (.95, .35, .1)); F([(.45, .3), (.38, .45)], (.95, .35, .1)); c.paint(c.text('G 40cm', 'permanent-marker-400', (c.w * .5, c.h * .15, c.w * .94, c.h * .5)) * .8, (.95, .35, .1)); F([(.1, .75), (.6, .72), (.92, .78)], (.2, .45, .9)); c.a = g(c.a, .8)
def litter(c): # leaves, paper, a cup
    r = random.Random(4); im = Image.new('RGBA', (c.w, c.h)); d = ImageDraw.Draw(im)
    for _ in range(90): x, y, a, l = r.uniform(0, c.w), r.gauss(.5, .2) * c.h, r.uniform(0, 6.3), r.uniform(3, 9) * S; d.line((x, y, x + math.cos(a) * l, y + math.sin(a) * l), fill=(*r.choice([(96, 78, 44), (120, 104, 60), (70, 62, 40), (84, 92, 50)]), 235), width=int(r.uniform(1.5, 3.2) * S))
    for x, y, w, h, q in ((.25, .4, 24, 15, (214, 208, 196)), (.62, .62, 18, 12, (190, 60, 50)), (.8, .3, 26, 18, (226, 224, 216))): x *= c.w; y *= c.h; d.polygon([(x, y), (x + w * S, y + 4 * S), (x + (w - 5) * S, y + h * S), (x - 3 * S, y + (h - 4) * S)], fill=(*q, 255))
    a = np.asarray(im, np.float32) / 255; c.paint(a[..., 3], a[..., :3].copy())
def paintword(t, f='archivo-black-400', stretch=1):
    def h(c): m = c.text(t, f, (4 * S, 4 * S, c.w - 4 * S, c.h - 4 * S)) if stretch == 1 else np.asarray(Image.fromarray((Canvas(c.w, c.h // stretch).text(t, f, (4 * S, 2 * S, c.w - 4 * S, c.h // stretch - 2 * S)) * 255).astype(np.uint8)).resize((c.w, c.h), Image.BICUBIC), np.float32) / 255; w = np.clip(fbm(c.w, c.h, 40, 9, 5) * 3.2 - 1.75, 0, 1); c.paint(m * (1 - w * .75), (.8, .8, .77))
    return h
def arrow(turn):
    def f(c): im = Image.new('L', (c.w, c.h)); d = ImageDraw.Draw(im); w, h = c.w, c.h; (d.rectangle((w * .42, h * .34, w * .58, h * .98), fill=255), d.polygon([(w * .5, h * .02), (w * .12, h * .36), (w * .88, h * .36)], fill=255)) if not turn else (d.line([(w * .62, h * .98), (w * .62, h * .42), (w * .4, h * .25)], fill=255, width=int(w * .16), joint='curve'), d.polygon([(w * .02, h * .2), (w * .5, h * .06), (w * .46, h * .4)], fill=255)); m = np.asarray(im, np.float32) / 255; c.paint(m * (1 - .75 * np.clip(fbm(w, h, 36, 5, 5) * 3.2 - 1.75, 0, 1)), (.8, .8, .77))
    return f
def tag(t, f, fill, edge, style, seed): # spray paint
    def h(c):
        r = random.Random(seed); m = c.text(t, f, (c.w * .08, c.h * .14, c.w * .92, c.h * .74), arc=r.uniform(-.06, .06) if style else 0); im = Image.fromarray((m * 255).astype(np.uint8)).rotate(r.uniform(-5, 5), Image.BICUBIC); m = np.asarray(im, np.float32) / 255
        if style: b = grow(m, 5 * S); c.paint(g(grow(m, 9 * S), 3 * S) * .55, edge); c.paint(extrude(b, .8, 1, 6 * S), col(edge) * .5); c.paint(b, edge); y = np.linspace(0, 1, c.h)[:, None, None]; c.paint(m, col(fill) * (1 - y * .7) + col(edge) * y * .5 + .1); c.paint(np.clip(m - shift2(m, 2 * S, 3 * S), 0, 1) * .7, (1, 1, 1))
        else: c.paint(np.clip(g(m, 1.1) * 1.3, 0, .92), fill); c.paint(np.clip(g(m, 5 * S) * .5, 0, .2), fill)
        ys, xs = np.where(m > .6)
        for _ in range(6 if style else 3): i = r.randrange(len(xs)); x, y0 = xs[i], ys[i]; line(c, [(x, y0), (x + r.uniform(-2, 2), min(c.h - 3, y0 + r.uniform(10, 46) * S))], 1.7 * S, fill if not style else edge, .8)
    return h
shift2 = lambda m, x, y: nd.shift(m, (y, x), order=0)
def mural(kind):
    def f(c):
        r = random.Random(kind); P = [[(.95, .55, .3), (.98, .8, .45), (.1, .35, .45), (.05, .15, .28), (.9, .3, .35)], [(.12, .5, .52), (.95, .85, .65), (.93, .42, .36), (.1, .2, .3), (.98, .72, .3)], [(.45, .25, .5), (.95, .5, .5), (.98, .8, .5), (.12, .2, .35), (.2, .6, .6)]][kind]; w, h = c.w, c.h; y, x = np.mgrid[0:h, 0:w] / h; c.c[:] = col(P[0]); c.a[:] = 1; [c.paint(disc(w, h, w * .68, h * .42, h * q, 1.5), p) for q, p in ((.5, P[1]), (.37, P[4]), (.25, P[1]))]
        for i in range(4): c.paint(np.clip((y - (.62 + i * .1) - .035 * np.sin(x * (5 + i) + i * 2)) * 90, 0, 1).astype(np.float32), [P[2], P[3], tuple(v * .75 for v in P[2]), P[3]][i])
        for q in ([.12, .3], [.88, 1.7, 1.9])[kind % 2]: c.paint(icon(c, 'palm', q * h, h * .5, h * .4), P[3])
        if kind == 0: # pelican
            im = Image.new('L', (w, h)); d = ImageDraw.Draw(im); X, Y = w * .47, h * .56; d.ellipse((X - h * .24, Y - h * .1, X + h * .2, Y + h * .17), fill=255); d.line([(X + h * .12, Y), (X + h * .22, Y - h * .17), (X + h * .16, Y - h * .3)], fill=255, width=int(h * .055), joint='curve'); d.ellipse((X + h * .1, Y - h * .38, X + h * .23, Y - h * .26), fill=255); d.polygon([(X + h * .2, Y - h * .35), (X + h * .56, Y - h * .2), (X + h * .3, Y - h * .13), (X + h * .2, Y - h * .27)], fill=255); d.polygon([(X - h * .1, Y - h * .05), (X - h * .55, Y - h * .28), (X - h * .3, Y + h * .06)], fill=255); m = np.asarray(im, np.float32) / 255; c.paint(grow(m, 3 * S), P[3]); c.paint(m, (.97, .95, .9))
        if kind == 1: c.paint(extrude(c.text('BARRIO SOL', 'shrikhand-400', (w * .06, h * .2, w * .94, h * .66)), 1, 1, 7 * S), P[3]); c.paint(c.text('BARRIO SOL', 'shrikhand-400', (w * .06, h * .2, w * .94, h * .66)), (.98, .94, .85))
        if kind == 2: [c.paint(icon(c, k, q * h, h * .42, h * .26), p) for k, q, p in (('note', .75, P[1]), ('fish', 1.28, P[4]), ('flower', .32, P[2]))]
        n = fbm(w, h, 50, kind + 4, 5); c.mul(.82 + .3 * n); chip = np.clip(n * 9 - 6.6, 0, 1); c.a = 1 - chip * .9; sd = noise(w, h, 7, h, kind); c.mul(1 - .12 * np.clip(sd - .5, 0, 1) * 2)
    return f
def streak(seed, q, k=.55):
    def f(c): y = np.linspace(0, 1, c.h)[:, None]; x = np.linspace(-1, 1, c.w)[None, :]; n = noise(c.w, c.h, 5 * S, c.h * 1.4, seed) * .6 + noise(c.w, c.h, 14 * S, c.h, seed + 2) * .4; c.paint((np.clip(n * 1.5 - .35, 0, 1) * (1 - y) ** .8 * np.clip((1 - np.abs(x)) * 2.5, 0, 1) * np.clip(y * 18, 0, 1) * k).astype(np.float32), q)
    return f
def vent(c): c.paint(box(c), (.62, .62, .6)); [c.paint(c.rrect(8 * S, (10 + i * 9) * S, c.w - 8 * S, (15 + i * 9) * S, 1), (.1, .1, .1)) for i in range(int((c.h / S - 16) / 9))]; c.mul(.85 + .3 * fbm(c.w, c.h, 40, 2))
def hop(c): [(line(c, [(x0 * c.w, y0 * c.h), (x1 * c.w, y0 * c.h), (x1 * c.w, y1 * c.h), (x0 * c.w, y1 * c.h), (x0 * c.w, y0 * c.h)], 2.4 * S, q, .75), c.paint(c.text(str(n), 'caveat-brush-400', (x0 * c.w + 5 * S, y0 * c.h + 5 * S, x1 * c.w - 5 * S, y1 * c.h - 5 * S)) * .75, q)) for n, x0, y0, x1, y1, q in ((1, .35, .8, .65, .97, (.95, .9, .5)), (2, .35, .63, .65, .8, (.6, .85, .95)), (3, .08, .46, .5, .63, (.95, .6, .7)), (4, .5, .46, .92, .63, (.95, .9, .5)), (5, .35, .29, .65, .46, (.6, .9, .6)), (6, .35, .05, .65, .29, (.95, .6, .7)))]; c.a *= .55 + .45 * fbm(c.w, c.h, 14, 3)
ITEMS = [('cover', 128, 128, cover(0)), ('cover', 128, 128, cover(1)), ('utility', 128, 96, utility), ('grate', 160, 64, grate), ('tact', 192, 96, tact), ('marks', 160, 80, marks), ('vent', 96, 96, vent), ('oil', 160, 160, oil(3)), ('oil', 160, 160, oil(8)), ('oil', 128, 128, oil(14)), ('streak', 96, 192, streak(3, (.12, .1, .08))), ('streak', 96, 192, streak(9, (.32, .15, .06), .7)), ('streak', 96, 192, streak(12, (.1, .13, .07))), ('word', 192, 192, paintword('STOP', stretch=3)), ('word', 192, 192, paintword('BUS', stretch=3)), ('arrow', 80, 192, arrow(0)), ('arrow', 96, 192, arrow(1)), ('hop', 112, 192, hop),
 ('crack', 512, 80, crack(1)), ('crack', 512, 80, crack(2)), ('crack', 512, 80, crack(5)), ('skid', 512, 80, skid), ('web', 192, 192, web), ('patch', 256, 160, patch((.15, .15, .155), 1)), ('patch', 256, 160, patch((.22, .22, .215), 4)), ('patch', 192, 160, patch((.34, .335, .32), 7, False)), ('litter', 256, 128, litter),
 *[('tag', 256, 144, tag(*a)) for a in (('ZUMO', 'bungee-400', (.98, .75, .2), (.1, .3, .7), 1, 1), ('KALLE 9', 'permanent-marker-400', (.08, .08, .09), None, 0, 2), ('SOLANA', 'chango-400', (.4, .9, .85), (.45, .1, .5), 1, 3), ('mar & sal', 'caveat-brush-400', (.75, .1, .15), None, 0, 4), ('RAYO', 'luckiest-guy-400', (.95, .35, .55), (.1, .1, .15), 1, 5), ('TITO WAS HERE', 'permanent-marker-400', (.1, .25, .6), None, 0, 6), ('OLA', 'shrikhand-400', (.95, .95, .9), (.05, .5, .5), 1, 7), ('no te rindas', 'sriracha-400', (.93, .93, .9), None, 0, 8), ('FUEGO', 'bungee-400', (1, .6, .15), (.6, .05, .05), 1, 9), ('B.77', 'special-elite-400', (.08, .08, .08), None, 0, 10))],
 ('mural', 512, 256, mural(0)), ('mural', 512, 256, mural(1)), ('mural', 512, 256, mural(2))]
im = Image.new('RGBA', (W, 4096)); x = y = rh = 0; D = {}
for k, w, h, f in sorted(ITEMS, key=lambda t: -t[2]):
    c = Canvas(w * S, h * S); f(c); p = c.out(w, h)
    if x + w > W: y += rh; x = rh = 0
    im.paste(p, (x, y)); D.setdefault(k, []).append([x + .75, y + .75, x + w - .75, y + h - .75]); x += w; rh = max(rh, h)
H = (y + rh + 63) // 64 * 64; im = im.crop((0, 0, W, H)); a = np.asarray(im).copy(); s = a[..., 3] > 24; i = nd.distance_transform_edt(~s, return_distances=False, return_indices=True); a[..., :3] = a[..., :3][i[0], i[1]]; im = Image.fromarray(a); T = f'{REPO}/public/assets/tex/decals'; im.save(T + '.webp', quality=80, alpha_quality=80, method=6); im.resize((W // 2, H // 2), Image.LANCZOS).save(T + '.small.webp', quality=76, alpha_quality=75, method=6)
D = {k: [[round(r[0] / W, 5), round(1 - r[3] / H, 5), round(r[2] / W, 5), round(1 - r[1] / H, 5)] for r in v] for k, v in D.items()}; open(f'{REPO}/src/world/decal-atlas.js', 'w').write('// Made by tools/art/make_decals.py: u0, v0, u1, v1 of every motif in tex/decals.webp\nexport const DECALS = ' + json.dumps(D, separators=(',', ':')).replace(']],"', ']],\n"') + ';\n'); bg = Image.new('RGBA', im.size, (120, 120, 118, 255)); bg.alpha_composite(im); bg.convert('RGB').resize((W * 3 // 4, H * 3 // 4)).save(f'{WORK}/decals_prev.jpg', quality=85); print('decals', im.size, os.path.getsize(T + '.webp') // 1024, 'KB, small', os.path.getsize(T + '.small.webp') // 1024, 'KB')
