#!/usr/bin/env python3
"""Draws the sign atlas: shop signs, hotel names, projecting signs, stickers, menus, posters, house numbers and awning cloth.
Every name is invented. Fonts are open licensed (@fontsource packages, converted to .ttf in WORK/ttf); the game itself loads only the picture.
usage: make_signs.py WORKDIR REPO   -> public/assets/tex/signs.webp (+ .small.webp) and src/world/sign-atlas.js"""
import json, math, os, random, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageFilter
from scipy import ndimage as nd
WORK, REPO = sys.argv[1], sys.argv[2]; S = 3; W = 2048; R = random.Random(11); RN = np.random.default_rng(5)
FONT = {}
def font(n, px):
    k = (n, int(px))
    if k not in FONT: FONT[k] = ImageFont.truetype(f'{WORK}/ttf/{n}.ttf', int(px))
    return FONT[k]
def noise(w, h, sx, sy, seed=0): # smooth noise 0..1
    a = np.random.default_rng(seed).random((max(2, int(h / sy) + 3), max(2, int(w / sx) + 3))).astype(np.float32); im = Image.fromarray(a).resize((int(a.shape[1] * sx), int(a.shape[0] * sy)), Image.BICUBIC); return np.asarray(im)[:h, :w]
def fbm(w, h, s, seed=0, o=4): r = sum(noise(w, h, max(1.5, s / 2 ** i), max(1.5, s / 2 ** i), seed + i) * .5 ** i for i in range(o)); r = r - r.min(); return r / r.max()
col = lambda c: np.array(c, np.float32) if not isinstance(c, str) else np.array([int(c[i:i + 2], 16) for i in (0, 2, 4)], np.float32) / 255
class Canvas: # linear work in sRGB values, float, with alpha
    def __init__(s, w, h, bg=None): s.w, s.h = int(w), int(h); s.c = np.zeros((s.h, s.w, 3), np.float32); s.a = np.zeros((s.h, s.w), np.float32); bg is not None and (s.c.__setitem__(slice(None), col(bg)), s.a.fill(1))
    def paint(s, m, c, alpha=True): m = np.clip(m, 0, 1)[..., None]; c = c if isinstance(c, np.ndarray) and c.ndim == 3 else col(c); s.c = s.c * (1 - m) + c * m; alpha and np.maximum(s.a, m[..., 0], out=s.a)
    def mul(s, f): s.c *= f[..., None] if isinstance(f, np.ndarray) and f.ndim == 2 else f
    def add(s, f, c): s.c += np.clip(f, 0, None)[..., None] * col(c)
    def text(s, t, f, box, fit=1.0, track=0, anchor='c', arc=0): # mask of a line of text fitted into box (x0, y0, x1, y1)
        x0, y0, x1, y1 = box; bw, bh = x1 - x0, y1 - y0; F = font(f, 200); px = 200; b = F.getbbox(t); tw = b[2] - b[0] + track * 200 * (len(t) - 1); th = b[3] - b[1]; px = 200 * min(bw / tw, bh / th) * fit; F = font(f, px); b = F.getbbox(t); tw = b[2] - b[0] + track * px * (len(t) - 1); th = b[3] - b[1]
        im = Image.new('L', (s.w, s.h)); d = ImageDraw.Draw(im); x = {'c': x0 + (bw - tw) / 2, 'l': x0, 'r': x1 - tw}[anchor] - b[0]; y = y0 + (bh - th) / 2 - b[1]
        if not track and not arc: d.text((x, y), t, font=F, fill=255)
        else:
            for i, ch in enumerate(t): dy = arc * bh * ((2 * i / max(1, len(t) - 1) - 1) ** 2); d.text((x, y + dy), ch, font=F, fill=255); x += F.getlength(ch) + track * px
        s.last = (x0, tw, th, px); return np.asarray(im, np.float32) / 255
    def poly(s, pts): im = Image.new('L', (s.w, s.h)); ImageDraw.Draw(im).polygon([tuple(p) for p in pts], fill=255); return np.asarray(im, np.float32) / 255
    def rrect(s, x0, y0, x1, y1, r=0): im = Image.new('L', (s.w, s.h)); ImageDraw.Draw(im).rounded_rectangle((x0, y0, x1, y1), r, fill=255); return np.asarray(im, np.float32) / 255
    def ring(s, x0, y0, x1, y1, r, w): return np.clip(s.rrect(x0, y0, x1, y1, r) - s.rrect(x0 + w, y0 + w, x1 - w, y1 - w, max(0, r - w)), 0, 1)
    def out(s, w, h): a = np.dstack([np.clip(s.c, 0, 1), np.clip(s.a, 0, 1)]); im = Image.fromarray((a[..., :3] * 255 + .5).astype(np.uint8)).resize((w, h), Image.LANCZOS); al = Image.fromarray((a[..., 3] * 255 + .5).astype(np.uint8)).resize((w, h), Image.LANCZOS); im.putalpha(al); return im
def shift(m, x, y): return nd.shift(m, (y, x), order=0, mode='constant')
def grow(m, r): return np.clip(r + .5 - nd.distance_transform_edt(m < .5), 0, 1) if r > 0 else m
def extrude(m, dx, dy, n): r = m.copy(); [np.maximum(r, shift(m, dx * i, dy * i), out=r) for i in range(1, n + 1)]; return r
def bevel(m, r, k=.35): g = nd.gaussian_filter(m, r); gy, gx = np.gradient(g); L = -(gx * .5 + gy * .9) * r * 2.2; return 1 - np.clip(L, -1, 1) * -k if False else 1 + np.clip(-L * -1, -1, 1) * k
def age(c, amt=1, seed=0, chips=0): # sun, rain and dirt
    n = fbm(c.w, c.h, 120, seed); st = noise(c.w, c.h, 5, c.h * 1.2, seed + 9) * .6 + noise(c.w, c.h, 16, c.h * .8, seed + 10) * .4; y = np.linspace(0, 1, c.h)[:, None]; g = 1 - amt * (.075 * np.clip(st - .45, 0, 1) * (1 - y * .5) * 2 + .1 * (n - .4) + .12 * np.clip(y - .82, 0, 1) * 5 * n); fade = amt * .07; c.c = (c.c * (1 - fade) + fade * .8) * g[..., None] * col((1, .992, .97)) ** amt
    if chips: k = fbm(c.w, c.h, 26, seed + 3, 5); e = np.clip((k - (1 - chips * .33)) * 16, 0, 1); c.c = c.c * (1 - e[..., None]) + e[..., None] * col((.62, .58, .52)) * (.8 + .3 * n[..., None])
# ---------------- little pictures ----------------
def icon(c, k, cx, cy, r): # mask
    im = Image.new('L', (c.w, c.h)); d = ImageDraw.Draw(im); P = lambda a, q: (cx + math.cos(a) * q, cy + math.sin(a) * q); w = max(2, int(r * .16)); T = math.tau
    if k == 'sun': d.ellipse((cx - r * .55, cy - r * .55, cx + r * .55, cy + r * .55), fill=255); [d.polygon([P(i * T / 12 - .13, r * .68), P(i * T / 12, r), P(i * T / 12 + .13, r * .68)], fill=255) for i in range(12)]
    elif k == 'wave': [d.line([(cx - r + i * r / 10, cy + (j - 1) * r * .5 + math.sin(i * .9 + j) * r * .16) for i in range(21)], fill=255, width=w, joint='curve') for j in range(3)]
    elif k == 'palm': d.line([(cx - r * .1, cy + r), (cx + r * .02, cy + r * .3), (cx + r * .15, cy - r * .3)], fill=255, width=w); [d.line([(cx + r * .15 + math.cos(a) * r * .95 * t, cy - r * .3 + math.sin(a) * r * .7 * t + t * t * r * .55) for t in (0, .25, .5, .75, 1)], fill=255, width=int(w * 1.1), joint='curve') for a in (-3.0, -2.5, -1.9, -1.2, -.6, -.05)]
    elif k == 'cup': d.rounded_rectangle((cx - r * .7, cy - r * .15, cx + r * .35, cy + r * .7), r * .22, fill=255); d.arc((cx + r * .1, cy - r * .05, cx + r * .85, cy + r * .5), -90, 100, fill=255, width=w); [d.arc((cx - r * .5 + i * r * .33, cy - r * .85, cx - r * .25 + i * r * .33, cy - r * .3), 90 if i % 2 else -90, 270 if i % 2 else 90, fill=255, width=int(w * .7)) for i in range(3)]; d.rectangle((cx - r * .9, cy + r * .78, cx + r * .6, cy + r * .9), fill=255)
    elif k == 'scissors': [d.ellipse((cx + s * r * .45 - r * .25, cy + r * .4, cx + s * r * .45 + r * .25, cy + r * .9), outline=255, width=w) for s in (-1, 1)]; [d.polygon([(cx + s * r * .36, cy + r * .5), (cx + s * r * .22, cy + r * .42), (cx - s * r * .38, cy - r), (cx - s * r * .3, cy - r * .5)], fill=255) for s in (-1, 1)]
    elif k == 'cross': d.rectangle((cx - r * .3, cy - r * .9, cx + r * .3, cy + r * .9), fill=255); d.rectangle((cx - r * .9, cy - r * .3, cx + r * .9, cy + r * .3), fill=255)
    elif k == 'fish': d.ellipse((cx - r * .9, cy - r * .42, cx + r * .5, cy + r * .42), fill=255); d.polygon([(cx + r * .35, cy), (cx + r, cy - r * .5), (cx + r * .8, cy), (cx + r, cy + r * .5)], fill=255); d.ellipse((cx - r * .62, cy - r * .16, cx - r * .48, cy - r * .02), fill=0)
    elif k == 'star': d.polygon([P(-math.pi / 2 + i * T / 10, r if i % 2 == 0 else r * .42) for i in range(10)], fill=255)
    elif k == 'flower': [d.ellipse((P(i * T / 6, r * .52)[0] - r * .4, P(i * T / 6, r * .52)[1] - r * .4, P(i * T / 6, r * .52)[0] + r * .4, P(i * T / 6, r * .52)[1] + r * .4), fill=255) for i in range(6)]; d.ellipse((cx - r * .24, cy - r * .24, cx + r * .24, cy + r * .24), fill=0)
    elif k == 'note': d.ellipse((cx - r * .8, cy + r * .35, cx - r * .15, cy + r * .85), fill=255); d.ellipse((cx + r * .15, cy + r * .15, cx + r * .8, cy + r * .65), fill=255); d.polygon([(cx - r * .3, cy + r * .6), (cx - r * .3, cy - r * .7), (cx + r * .8, cy - r * .95), (cx + r * .8, cy + r * .4), (cx + r * .65, cy + r * .4), (cx + r * .65, cy - r * .5), (cx - r * .15, cy - r * .3), (cx - r * .15, cy + r * .6)], fill=255)
    elif k == 'gem': d.polygon([(cx - r * .55, cy - r * .7), (cx + r * .55, cy - r * .7), (cx + r, cy - r * .2), (cx, cy + r * .9), (cx - r, cy - r * .2)], fill=255); d.line([(cx - r, cy - r * .2), (cx + r, cy - r * .2)], fill=0, width=int(w * .5)); d.line([(cx - r * .35, cy - r * .2), (cx, cy + r * .9), (cx + r * .35, cy - r * .2)], fill=0, width=int(w * .5))
    elif k == 'pizza': d.polygon([(cx - r * .8, cy - r * .6), (cx + r * .8, cy - r * .6), (cx, cy + r)], fill=255); [d.ellipse((cx + x * r - r * .15, cy + y * r - r * .15, cx + x * r + r * .15, cy + y * r + r * .15), fill=0) for x, y in ((-.3, -.25), (.25, -.1), (-.02, .35))]; d.rounded_rectangle((cx - r * .95, cy - r * .9, cx + r * .95, cy - r * .6), r * .15, fill=255)
    elif k == 'key': d.ellipse((cx - r, cy - r * .4, cx - r * .2, cy + r * .4), outline=255, width=int(w * 1.3)); d.rectangle((cx - r * .25, cy - r * .1, cx + r, cy + r * .1), fill=255); d.rectangle((cx + r * .5, cy, cx + r * .62, cy + r * .4), fill=255); d.rectangle((cx + r * .8, cy, cx + r * .95, cy + r * .35), fill=255)
    elif k == 'anchor': d.ellipse((cx - r * .2, cy - r, cx + r * .2, cy - r * .6), outline=255, width=w); d.rectangle((cx - w / 2, cy - r * .6, cx + w / 2, cy + r * .9), fill=255); d.rectangle((cx - r * .45, cy - r * .42, cx + r * .45, cy - r * .42 + w), fill=255); d.arc((cx - r * .8, cy - r * .5, cx + r * .8, cy + r * .95), 15, 165, fill=255, width=int(w * 1.2))
    elif k == 'bubble': [d.ellipse((cx + x * r - q * r, cy + y * r - q * r, cx + x * r + q * r, cy + y * r + q * r), outline=255, width=int(w * .8)) for x, y, q in ((-.3, .2, .6), (.5, -.35, .4), (.45, .55, .25))]
    elif k == 'eye': d.ellipse((cx - r, cy - r * .5, cx + r, cy + r * .5), outline=255, width=w); d.ellipse((cx - r * .3, cy - r * .3, cx + r * .3, cy + r * .3), fill=255)
    elif k == 'book': d.polygon([(cx, cy - r * .5), (cx + r, cy - r * .75), (cx + r, cy + r * .55), (cx, cy + r * .8), (cx - r, cy + r * .55), (cx - r, cy - r * .75)], fill=255); d.line((cx, cy - r * .5, cx, cy + r * .8), fill=0, width=int(w * .6))
    elif k == 'mug': d.rounded_rectangle((cx - r * .65, cy - r * .45, cx + r * .35, cy + r * .85), r * .12, fill=255); d.arc((cx + r * .05, cy - r * .25, cx + r * .85, cy + r * .6), -90, 90, fill=255, width=w); [d.ellipse((cx - r * .8 + i * r * .33, cy - r * .85, cx - r * .3 + i * r * .33, cy - r * .3), fill=255) for i in range(4)]
    elif k == 'bolt': d.polygon([(cx + r * .2, cy - r), (cx - r * .6, cy + r * .15), (cx - r * .05, cy + r * .15), (cx - r * .25, cy + r), (cx + r * .6, cy - r * .2), (cx + r * .05, cy - r * .2)], fill=255)
    return np.asarray(im, np.float32) / 255
# ---------------- sign styles: every one returns a Canvas of w x h (already S times bigger) and how it glows at night ----------------
SUB = 'barlow-condensed-700'
def layout(c, name, f, sub, ic, pad=.1, sf=SUB, iw=1.15, side='l', track=0, arc=0, subh=.25): # places icon, name and small line; returns masks
    w, h = c.w, c.h; x0, x1 = h * .28, w - h * .28; im = None
    if ic: r = h * .33; cx = x0 + r if side == 'l' else x1 - r; im = icon(c, ic, cx, h * .5, r); (x0, x1) = (x0 + h * iw * .72, x1) if side == 'l' else (x0, x1 - h * iw * .72)
    y1 = h * (1 - pad - (subh if sub else 0)); t = c.text(name, f, (x0, h * pad, x1, y1), track=track, arc=arc); sb = c.text(sub, sf, (x0 + (x1 - x0) * .08, h * (1 - pad - subh * .82), x1 - (x1 - x0) * .08, h * (1 - pad * .8)), track=.06) if sub else None; return t, sb, im
def lightbox(w, h, name, f, bg, fg, sub='', ic=None, sc=None, bar=None, edge=(.72, .73, .74), **k):
    c = Canvas(w, h, bg); y = np.linspace(0, 1, c.h)[:, None] * np.ones((1, c.w)); tube = 1 + .07 * np.exp(-((y - .3) / .12) ** 2) + .07 * np.exp(-((y - .72) / .12) ** 2); c.mul(tube.astype(np.float32) * .97)
    if bar: c.paint((y > 1 - .3).astype(np.float32), bar)
    t, sb, im = layout(c, name, f, sub, ic, **k); c.paint(t, fg); sb is not None and c.paint(sb, sc or fg); im is not None and c.paint(im, sc or fg)
    b = h * .045; e = c.ring(0, 0, c.w - 1, c.h - 1, 0, b); c.paint(e, edge); c.mul(1 - .35 * nd.gaussian_filter(e, b * .7) * (1 - e)); age(c, .8, hash(name) % 999); return c, 'box'
def painted(w, h, name, f, bg, fg, shade=(.12, .1, .1), sub='', ic=None, sc=None, line=None, chips=.45, deep=.05, **k):
    c = Canvas(w, h, bg); br = noise(c.w, c.h, 90, 2.5, 3); c.mul(.955 + .09 * br); line = line or fg
    c.paint(c.ring(h * .07, h * .07, c.w - h * .07, c.h - h * .07, h * .12, h * .025), line); t, sb, im = layout(c, name, f, sub, ic, pad=.15, **k); n = int(h * deep); shade is not None and c.paint(extrude(t, 1, 1, n), shade); c.paint(t, col(fg)); g = np.clip(t - shift(t, h * .012, h * .012), 0, 1); c.paint(g * .55, np.minimum(col(fg) * 1.5 + .12, 1)); sb is not None and c.paint(sb, sc or line); im is not None and c.paint(im, sc or line)
    age(c, 1.25, hash(name) % 997, chips); return c, 'paint'
def channel(w, h, name, f, face, side=(.16, .16, .17), panel=None, sub='', sc=None, trim=None, ic=None, race=False, **k):
    c = Canvas(w, h, panel); t, sb, im = layout(c, name, f, sub, ic, pad=.09, **k); im is not None and np.maximum(t, im, out=t); n = int(h * .055); ex = extrude(t, .75, 1, n)
    if race: x = np.where(ex.max(0) > .5)[0]; c.paint(c.rrect(x[0], c.h * .46, x[-1], c.h * .6), (.3, .3, .31))
    if panel is not None: c.mul(1 - .4 * nd.gaussian_filter(shift(ex, h * .03, h * .05), h * .05)); c.mul(.97 + .06 * noise(c.w, c.h, 200, 60, 4)); c.paint(c.ring(0, 0, c.w - 1, c.h - 1, 0, h * .02), col(panel) * .7)
    c.paint(ex, side); y = np.linspace(1.06, .9, c.h)[:, None, None]; c.paint(t, np.clip(col(face) * y, 0, 1) * np.ones((c.h, c.w, 1), np.float32)); tr = np.clip(t - nd.minimum_filter(t, int(h * .035) | 1), 0, 1); c.paint(tr, trim or np.minimum(col(face) * .62, 1)); sb is not None and c.paint(sb, sc or face); age(c, .55, hash(name) % 991); return c, 'letters'
def tube(c, m, w): d = np.abs(nd.gaussian_filter(m, w * .3) - .5) * 0 + np.minimum(nd.distance_transform_edt(m > .5), 1e9) + nd.distance_transform_edt(m < .5) - .5; return np.clip(w * .5 + .5 - np.abs(d - w * .55), 0, 1) # outline tube just inside and along the edge of the letters
def neon(w, h, name, f, tint, panel=(.05, .05, .065), sub='', st=None, ic=None, mono=False, border=None, body=None, **k):
    c = Canvas(w, h, panel); tw = max(3, h * .034); panel is not None and c.mul(.9 + .25 * noise(c.w, c.h, 240, 70, 8)); t, sb, im = layout(c, name, f, sub, ic, pad=.14, **k); L = [(t if mono else tube(c, t, tw), tint)]; sb is not None and L.append((sb, st or tint)); im is not None and L.append((tube(c, im, tw), st or tint)); border and L.append((c.ring(h * .07, h * .07, c.w - h * .07, c.h - h * .07, h * .2, tw), border))
    if body is not None: b = grow(t, h * .035); c.paint(extrude(b, .7, 1, int(h * .05)), col(body) * .45); c.paint(b, body)
    for m, q in L: q = col(q); g = nd.gaussian_filter(m, h * .05) * .55 + nd.gaussian_filter(m, h * .015) * .5; keep = c.a.copy(); panel is not None and c.add(g * .8, q); body is not None and c.paint(np.clip(g * .7, 0, .8) * c.a, q, False); c.paint(m, np.clip(q * .72 + .26, 0, 1)); core = np.clip(nd.gaussian_filter(m, tw * .25) * 2.2 - 1.15, 0, 1); c.paint(core * m, np.clip(q * .4 + .62, 0, 1)); c.a = np.maximum(keep, m)
    return c, 'neon'
def wood(w, h, name, f, fg=(.93, .78, .42), bg=(.33, .19, .1), sub='', ic=None, **k):
    c = Canvas(w, h, bg); g = noise(c.w, c.h, 160, 2.2, 1) * .5 + noise(c.w, c.h, 60, 1.6, 2) * .3 + fbm(c.w, c.h, 200, 6) * .4; c.mul(.62 + .75 * g); [c.mul(1 - .5 * c.rrect(0, y - 2, c.w, y + 2)) for y in (h * .33, h * .67)]; t, sb, im = layout(c, name, f, sub, ic, pad=.14, **k); im is not None and np.maximum(t, im, out=t); sb is not None and np.maximum(t, sb, out=t); c.mul(1 - .75 * nd.gaussian_filter(shift(t, -h * .02, -h * .03), h * .015)); c.paint(t, fg); c.paint(np.clip(t - shift(t, h * .015, h * .02), 0, 1) * .7, (.2, .12, .06)); e = c.ring(0, 0, c.w - 1, c.h - 1, 0, h * .05); c.mul(1 - .4 * e); age(c, .7, 5); return c, 'paint'
K, Wh, Cr, Re, Ye, Gr, Bl, Te, Co, Pk, Pu, Go = (.05, .05, .06), (.96, .96, .94), (.95, .9, .78), (.76, .1, .09), (.98, .78, .1), (.05, .4, .23), (.06, .2, .5), (.04, .47, .47), (.95, .42, .32), (.95, .42, .62), (.38, .2, .55), (.86, .66, .26)
L, P, C, N, D = lightbox, painted, channel, neon, wood
BANDS = [ # type of shop (0 café 1 clothes 2 barber 3 pharmacy 4 electronics 5 market 6 food and bars 7 services), style, name, font, colours…
 (0, P, 'La Paloma', 'lobster-400', Cr, Re, dict(subh=.21, sub='CAFETERIA  ·  PASTELITOS  ·  JUGOS', shade=(.2, .32, .3))), (0, C, 'Café Solana', 'pacifico-400', Wh, None, dict(panel=(.05, .36, .38))), (0, L, 'PAN DE LUNA', 'righteous-400', (.08, .12, .34), Ye, dict(sub='PANADERIA  ·  DULCERIA', sc=Wh, ic='star')), (0, N, 'El Colado', 'mr-dafoe-400', (1, .35, .2), None, dict(mono=True, subh=.2, sub='CAFE CUBANO', st=(1, .8, .35))),
 (0, L, 'Dulce Marea', 'sansita-swashed-700', (.98, .78, .82), (.45, .16, .14), dict(sub='BAKERY  &  CAKES')), (0, L, 'HELADOS CORALITO', 'shrikhand-400', (.99, .95, .88), Co, dict(sc=Te, ic='sun')), (0, C, 'BRISA COFFEE BAR', 'staatliches-400', K, None, dict(panel=(.86, .83, .76), trim=(.2, .2, .2), track=.06, ic='cup')), (0, P, 'TIA ROSA', 'alfa-slab-one-400', (.99, .8, .3), (.7, .12, .2), dict(sub='BATIDOS  ·  SANDWICHES  ·  COLADA', shade=Wh)),
 (1, C, 'SOLEADA', 'poiret-one-400', Co, None, dict(panel=Wh, sub='SWIM  +  RESORT', sc=K, track=.2)), (1, P, 'Guayaberas Marin', 'playfair-display-900', (.07, .15, .3), Cr, dict(sub='DESDE 1961', shade=None, chips=.2)), (1, L, 'HILO & SAL', 'abril-fatface-400', Wh, K, dict(track=.08)), (1, P, 'TRES OLAS', 'bungee-400', (.1, .52, .55), Cr, dict(sub='SURF  ·  SKATE  ·  RENTALS', shade=(.03, .2, .25), ic='wave')),
 (1, C, 'Jacaranda', 'yellowtail-400', Pu, None, dict(panel=(.93, .9, .95), subh=.2, sub='BOUTIQUE', sc=Pu)), (1, L, 'ZAPATERIA MONTERO', 'oswald-700', Re, Wh, dict(sub='SHOES  ·  REPAIR  ·  BAGS', bar=(.3, .03, .04), sc=Ye)), (1, N, 'Voltage Vintage', 'mr-dafoe-400', (1, .2, .75), None, dict(mono=True, subh=.2, st=(.2, .9, 1), sub='CLOTHES BOUGHT + SOLD')), (1, L, 'LUMEN OPTICS', 'audiowide-400', (.9, .94, .97), Bl, dict(ic='eye', sc=(.1, .55, .8))),
 (2, P, 'EL PUERTO', 'rye-400', K, Cr, dict(sub='BARBERIA  ·  CORTE  ·  AFEITADO', shade=Re, line=Cr, ic='scissors', sc=Go)), (2, C, 'CORAL CUTS', 'fugaz-one-400', Co, None, dict(race=True, ic='scissors')), (2, N, 'Nails by Nieve', 'pacifico-400', (1, .35, .65), None, dict(mono=True, st=(.7, .4, 1), border=(.7, .4, 1))), (2, L, 'Salon Miranda', 'playfair-display-700', (.2, .08, .2), (.95, .8, .75), dict(sub='HAIR  ·  COLOR  ·  KERATINA')),
 (2, P, 'INK HARBOR', 'ultra-400', (.1, .1, .11), Go, dict(sub='CUSTOM TATTOO', shade=(.35, .05, .05), ic='anchor')), (2, C, 'CASA LUNA SPA', 'cinzel-700', (.85, .72, .5), None, dict(panel=(.13, .2, .2), track=.08)), (3, L, 'FARMACIA SAN TELMO', 'archivo-black-400', Wh, Gr, dict(ic='cross', sc=(.05, .6, .3), sub='RECETAS  ·  PRESCRIPTIONS  ·  555-0118')), (3, C, 'BAYLINE PHARMACY', 'barlow-condensed-700', Bl, None, dict(panel=Wh, ic='cross')),
 (3, L, 'AZUL DENTAL', 'righteous-400', (.12, .55, .78), Wh, dict(sub='FAMILY DENTISTRY  ·  SE HABLA ESPAÑOL')), (3, L, 'VISTA CLARA', 'oswald-700', (.95, .95, .9), (.05, .35, .4), dict(sub='OPTICA  ·  EYE EXAMS', ic='eye')), (3, P, 'Vita Mango', 'lobster-400', (.14, .36, .2), (1, .72, .2), dict(sub='NATURAL FOODS  ·  VITAMINS', shade=(.04, .14, .07), ic='flower')),
 (4, L, 'GOLDLINE PAWN', 'passion-one-900', Ye, K, dict(sub='COMPRO ORO  ·  LOANS  ·  555-0164', sc=Re, ic='gem')), (4, P, 'DISCOS GUARACHA', 'fascinate-inline-400', (.55, .12, .1), Cr, dict(shade=(.2, .03, .04), sub='RECORDS  ·  SALSA  ·  SON  ·  SOUL', ic='note')), (4, L, 'RADIO MARLIN', 'racing-sans-one-400', (.1, .17, .4), Wh, dict(sub='TV  ·  AUDIO  ·  REPARACIONES', sc=Ye, ic='bolt')), (4, L, 'CELU PLANETA', 'audiowide-400', (.95, .3, .1), Wh, dict(sub='PHONES  ·  REPAIR  ·  UNLOCK')),
 (4, D, 'TWO STRINGS GUITARS', 'rye-400', None, None, dict(ic='note')), (4, N, 'PIXEL PALACE', 'monoton-400', (.2, .9, 1), None, dict(mono=True, st=(1, .3, .7), sub='ARCADE')), (5, P, 'MERCADO SOL', 'chango-400', Ye, Re, dict(ic='sun', sc=Re, shade=(.45, .05, .04))), (5, L, 'BODEGA LA ESQUINA', 'passion-one-700', (.99, .83, .18), (.72, .06, .08), dict(sub='CERVEZA  ·  HIELO  ·  SANDWICHES  ·  ATM', bar=(.06, .3, .16), sc=Wh)),
 (5, L, 'BAHIA MARKET', 'alfa-slab-one-400', Gr, Wh, dict(sub='GROCERIES  ·  COLD DRINKS', sc=Ye, ic='palm')), (5, N, 'Harbor Liquors', 'yellowtail-400', (1, .15, .12), None, dict(mono=True, subh=.2, st=(1, .75, .3), sub='BEER  -  WINE  -  SPIRITS')), (5, D, 'REY MANGO CIGARS', 'cinzel-900', None, None, dict(sub='HECHOS A MANO')), (5, P, 'Nova Flores', 'pacifico-400', (.97, .88, .86), (.7, .15, .35), dict(shade=(.95, .7, .72), ic='flower', sc=(.2, .45, .3))),
 (5, P, 'PESCADERIA ANCLA', 'alfa-slab-one-400', (.1, .3, .52), Wh, dict(shade=(.03, .1, .25), sub='PESCADO FRESCO  ·  FISH MARKET', ic='fish')), (5, L, 'CARNICERIA LA UNICA', 'oswald-700', Wh, Re, dict(sub='CARNES  ·  EMPANADAS  ·  CARBON', bar=Re, sc=Wh)), (6, L, 'TACOS EL GALLITO', 'luckiest-guy-400', (.98, .55, .08), Wh, dict(sub='TACOS  ·  TORTAS  ·  AGUAS FRESCAS', sc=(.45, .05, .05), ic='star')), (6, L, 'SLICE HARBOR', 'bungee-inline-400', (.8, .1, .08), (.99, .93, .8), dict(sub='PIZZA BY THE SLICE', ic='pizza', sc=Ye)),
 (6, N, 'Mojito Room', 'lobster-400', (.3, 1, .45), None, dict(mono=True, subh=.2, st=(1, .4, .7), sub='COCKTAILS', ic='palm')), (6, D, 'TIKI HUT', 'bungee-shade-400', None, None, dict(ic='palm')), (6, P, 'La Sirena', 'shrikhand-400', (.12, .4, .5), (.99, .9, .75), dict(sub='MARISCOS  ·  CEVICHE  ·  OYSTERS', shade=(.03, .15, .22), ic='fish')), (6, C, 'EL MALECON', 'limelight-400', (.99, .85, .5), None, dict(panel=(.32, .06, .07), sub='RESTAURANTE  Y  BAR')),
 (6, L, 'DOMINO CLUB', 'rubik-mono-one-400', K, Wh, dict(sub='CAFE  ·  CERVEZA  ·  JUEGOS')), (6, L, 'GOLDEN CARP NOODLES', 'fugaz-one-400', (.7, .06, .06), (.99, .82, .35), dict(ic='fish', sub='DUMPLINGS  ·  SOUP  ·  TAKE AWAY')), (6, C, 'BURGER MARINA', 'chango-400', Ye, None, dict(panel=Re, trim=(.6, .4, .05), ic='anchor')), (6, N, 'Sal y Lima', 'kaushan-script-400', (.35, 1, .75), None, dict(mono=True, subh=.2, st=(1, .85, .4), sub='TEQUILA BAR')),
 (7, L, 'BURBUJA', 'righteous-400', (.72, .9, .96), Bl, dict(sub='LAVANDERIA  ·  WASH & FOLD', ic='bubble', sc=(.05, .45, .7))), (7, P, 'VELA TAILOR', 'federo-400', (.24, .27, .24), Cr, dict(sub='ALTERATIONS  ·  SUITS  ·  UNIFORMS', shade=None, chips=.2)), (7, L, 'PALMERA TRAVEL', 'fugaz-one-400', (.06, .5, .6), Wh, dict(ic='palm', sub='VIAJES  ·  ENVIOS  ·  PASSPORT PHOTOS', sc=Ye)), (7, L, 'SEGUROS PALENQUE', 'archivo-black-400', Wh, (.1, .2, .5), dict(sub='AUTO  ·  HOME  ·  TAXES  ·  555-0137', sc=Re)),
 (7, L, 'COPY COVE', 'bebas-neue-400', (.95, .5, .1), Wh, dict(sub='PRINT  ·  SCAN  ·  SHIP', track=.05)), (7, C, 'IRON PELICAN GYM', 'archivo-black-400', Ye, None, dict(panel=(.1, .1, .11), ic='bolt')), (7, L, 'LLAVES - KEYS', 'passion-one-900', Ye, (.1, .1, .35), dict(sub='5 MINUTES  ·  CERRAJERO', ic='key', sc=Re)), (7, P, "Abuela's Corner", 'oleo-script-700', (.82, .7, .6), (.35, .12, .2), dict(sub='THRIFT  ·  FURNITURE  ·  TREASURES', shade=(.95, .88, .78))), (1, P, 'Ola Books', 'abril-fatface-400', (.13, .22, .2), (.96, .8, .45), dict(sub='LIBROS  ·  USED & RARE', ic='book', shade=(.03, .08, .07)))]
SITES = [('FRUTERIA', P, 'bungee-400', (.13, .42, .2), (.99, .9, .62), dict(sub='FRUTAS  ·  VEGETALES  ·  JUGOS NATURALES', shade=(.03, .16, .07), ic='sun')), ('DINER', N, 'righteous-400', (1, .25, .15), None, dict(st=(.3, .85, 1), sub='OPEN LATE', border=(.3, .85, 1), track=.18)), ('GYM', C, 'archivo-black-400', Ye, None, dict(panel=(.09, .09, .1), track=.25, sub='WEIGHTS  ·  BOXING', sc=Wh)), ('HOTEL MIRADOR', C, 'cinzel-900', (.98, .86, .56), None, dict(panel=(.14, .09, .06), track=.1)), ('EL FARO CLUB', N, 'monoton-400', (1, .2, .75), None, dict(mono=True, border=(.4, .5, 1))), ('BOUTIQUE SOL', C, 'poiret-one-400', K, None, dict(panel=(.93, .9, .84), track=.16, ic='sun', trim=(.1, .1, .1)))]
HOTELS = 'THE SOLANA|SEABREEZE|THE PALMETTO|THE GULL|AZURE|MIRAMAR|LAGUNA|SHORELINE|MOONGLOW|LIGHTHOUSE|THE ORCHID|COASTLINER|CORAL REEF|SANDPIPER|WAVECREST|NEPTUNE|THE EGRET|THE HIBISCUS|SAILFISH|SUNSET|BAHAMA|PALM COURT|HALCYON|EL PARAISO'.split('|')
HF = ['limelight-400', 'righteous-400', 'poiret-one-400', 'federo-400', 'audiowide-400', 'fascinate-inline-400', 'oleo-script-700', 'lobster-400']; HC = [(1, .3, .35), (.35, .65, 1), (1, .5, .3), (.35, .95, .9), (1, .4, .75), (1, .85, .5), (.5, .95, .6)]
# ---------------- atlas ----------------
class Atlas:
    def __init__(s): s.im = Image.new('RGBA', (W, 4096), (90, 90, 90, 0)); s.x = s.y = s.rh = 0; s.d = {}
    def put(s, key, im, meta=None, pad=2):
        w, h = im.size
        if s.x + w > W or (s.rh and h > s.rh): s.y += s.rh; s.x = s.rh = 0
        s.rh = max(s.rh, h); s.im.paste(im, (s.x, s.y)); s.d.setdefault(key, []).append([s.x + pad * .5, s.y + pad * .5, s.x + w - pad * .5, s.y + h - pad * .5, *(meta or [])]); s.x += w
    def row(s): s.y += s.rh; s.x = s.rh = 0
A = Atlas(); mean = lambda im: [round(float(v), 3) for v in np.asarray(im.convert('RGB'), np.float32).reshape(-1, 3)[np.asarray(im.split()[3]).reshape(-1) > 128].mean(0) / 255]
def draw(fn, w, h, name, f, a, b, k):
    if fn is N: return fn(w, h, name, f, a, **k)
    if fn is D: return fn(w, h, name, f, **k)
    if fn is C: return fn(w, h, name, f, a, **k)
    return fn(w, h, name, f, a, b, **k)
G = {'paint': 0, 'box': 1, 'letters': 2, 'neon': 3}
if __name__ == '__main__':
    BW, BH = 682, 88
    for t, fn, name, f, a, b, k in BANDS: c, g = draw(fn, BW * S, BH * S, name, f, a, b, k); im = c.out(BW, BH); edge = [round(float(v), 3) for v in np.asarray(im.convert('RGB'), np.float32)[8:-8, 8:20].reshape(-1, 3).mean(0) / 255]; A.put('band', im, [t, G[g], *edge])
    for name, fn, f, a, b, k in SITES: c, g = draw(fn, BW * S, BH * S, name, f, a, b, k); im = c.out(BW, BH); edge = [round(float(v), 3) for v in np.asarray(im.convert('RGB'), np.float32)[8:-8, 8:20].reshape(-1, 3).mean(0) / 255]; A.put('site', im, [name, G[g], *edge])
    A.row()
    for i, n in enumerate(HOTELS): c, g = neon(512 * S, 72 * S, n, HF[(i * 3 + i // 8) % 8], HC[(i * 2) % 7], panel=None, body=(.95, .94, .9) if i % 3 else (.16, .3, .36), track=.1 if i % 2 else .02); A.put('hotel', c.out(512, 72), [n, 3])
    for n, f, a, w in (('SOLANA FREIGHT', 'archivo-black-400', (.95, .5, .1), 512), ('GAS', 'archivo-black-400', Wh, 256)): c, g = channel(w * S, 72 * S, n, f, a, panel=(.1, .16, .3) if w > 300 else Re); A.put('hotel', c.out(w, 72), [n, 1])
    A.row()
    # projecting signs: tall ones with stacked letters, and square or round ones with a picture
    def tall(t, f, bg, fg, kind): c = Canvas(96 * S, 256 * S, bg); h = 256 * S / (len(t) + .6); y = h * .3; m = np.zeros((c.h, c.w), np.float32); [np.maximum(m, c.text(ch, f, (c.w * .16, y + i * h + h * .06, c.w * .84, y + i * h + h * .94)), out=m) for i, ch in enumerate(t)]; e = c.ring(2 * S, 2 * S, c.w - 2 * S, c.h - 2 * S, 8 * S, 3 * S); m2 = m; g = nd.gaussian_filter(m2, 5 * S) * (.9 if kind == 3 else 0); c.add(g, fg); c.paint(e, np.minimum(col(fg) + .1, 1)); c.paint(m2, np.clip(col(fg) * .8 + .2, 0, 1) if kind == 3 else fg); age(c, .6, len(t)); return c.out(96, 256)
    for t, f, bg, fg, k in (('HOTEL', 'tilt-neon-400', (.07, .1, .14), (1, .35, .3), 3), ('BAR', 'tilt-neon-400', (.05, .05, .07), (1, .3, .7), 3), ('CAFE', 'bebas-neue-400', (.33, .16, .09), Cr, 1), ('TACOS', 'luckiest-guy-400', (.95, .5, .08), Wh, 1), ('LIQUOR', 'oswald-700', Re, Ye, 1), ('SALSA', 'tilt-neon-400', (.05, .05, .07), (1, .55, .15), 3), ('NAILS', 'pacifico-400', (.95, .55, .7), Wh, 1), ('BOOKS', 'abril-fatface-400', (.12, .25, .22), (.96, .8, .45), 0), ('GYM', 'archivo-black-400', K, Ye, 1), ('PIZZA', 'bungee-400', (.8, .1, .08), Wh, 1)): A.put('tall', tall(t, f, bg, fg, k), [k, t])
    def badge(ic, bg, fg, kind, rnd, t=''):
        c = Canvas(128 * S, 128 * S); m = c.rrect(3 * S, 3 * S, 125 * S, 125 * S, 61 * S if rnd else 10 * S); c.paint(m, bg); c.paint(c.ring(3 * S, 3 * S, 125 * S, 125 * S, 61 * S if rnd else 10 * S, 5 * S), fg if kind == 0 else (.75, .75, .76)); c.paint(icon(c, ic, 64 * S, (54 if t else 64) * S, (33 if t else 40) * S), fg); t and c.paint(c.text(t, SUB, (24 * S, 90 * S, 104 * S, 110 * S)), fg); age(c, .8, len(ic) * 7); return c.out(128, 128)
    for ic, bg, fg, k, r, t in (('cup', (.3, .16, .1), Cr, 0, 1, ''), ('scissors', K, Cr, 0, 0, 'BARBER'), ('cross', Wh, (.05, .55, .28), 1, 0, ''), ('pizza', Ye, Re, 1, 1, ''), ('fish', (.08, .3, .5), Wh, 0, 1, ''), ('note', (.4, .08, .2), Ye, 1, 0, 'DISCOS'), ('gem', Ye, K, 1, 0, 'ORO'), ('flower', (.96, .85, .86), (.7, .15, .35), 0, 1, '')): A.put('badge', badge(ic, bg, fg, k, r, t), [k, ic])
    A.x = 960; A.y += 128; A.rh = 128
    for ic, bg, fg, k, r, t in (('bubble', (.75, .92, .97), Bl, 1, 1, ''), ('key', Ye, (.1, .1, .35), 1, 0, 'KEYS'), ('anchor', (.1, .16, .28), Cr, 0, 1, ''), ('sun', Te, Ye, 0, 1, ''), ('mug', (.35, .05, .05), Ye, 1, 0, 'CERVEZA'), ('book', (.13, .25, .22), Cr, 0, 1, ''), ('eye', Wh, Bl, 1, 1, ''), ('palm', (.98, .8, .55), (.05, .4, .4), 0, 1, '')): A.put('badge', badge(ic, bg, fg, k, r, t), [k, ic])
    A.row()
    # stickers and small window neons
    def small(w, h, fn): c = Canvas(w * S, h * S); g = fn(c); return c.out(w, h)
    def openneon(t, a, b):
        def f(c): c.paint(c.rrect(2 * S, 2 * S, c.w - 2 * S, c.h - 2 * S, 8 * S), (.04, .04, .05)); m = c.text(t, 'tilt-neon-400', (16 * S, 15 * S, c.w - 16 * S, c.h - 15 * S)); e = c.ring(6 * S, 6 * S, c.w - 6 * S, c.h - 6 * S, 16 * S, 3 * S); [(c.add(nd.gaussian_filter(q, 4 * S) * .8, k), c.paint(q, np.clip(col(k) * .75 + .25, 0, 1))) for q, k in ((e, b), (m, a))]
        return f
    for t, a, b in (('OPEN', (1, .2, .15), (.2, .5, 1)), ('ABIERTO', (.3, 1, .5), (1, .3, .5)), ('ICE COLD', (.3, .8, 1), (1, .8, .3)), ('BAR', (1, .3, .8), (.4, .9, 1))): A.put('open', small(160, 64, openneon(t, a, b)), [3, t])
    def hours(c): c.paint(c.rrect(S, S, c.w - S, c.h - S, 5 * S), (.95, .95, .93)); c.paint(c.rrect(S, S, c.w - S, 22 * S, 5 * S), (.1, .25, .45)); c.paint(c.text('HOURS', SUB, (14 * S, 5 * S, c.w - 14 * S, 18 * S)), Wh); [(c.paint(c.text(a, SUB, (7 * S, (28 + i * 14) * S, 38 * S, (37 + i * 14) * S), anchor='l'), K), c.paint(c.text(b, SUB, (44 * S, (28 + i * 14) * S, 90 * S, (37 + i * 14) * S), anchor='r'), K)) for i, (a, b) in enumerate((('LUN', '8 - 7'), ('MAR', '8 - 7'), ('MIE', '8 - 7'), ('JUE', '8 - 8'), ('VIE', '8 - 9'), ('SAB', '9 - 9'), ('DOM', 'CERRADO')))]
    A.put('hours', small(96, 128, hours), [0])
    def rent(c): c.paint(c.rrect(0, 0, c.w, c.h), (.96, .3, .08)); c.paint(c.text('SE ALQUILA', 'archivo-black-400', (8 * S, 8 * S, c.w - 8 * S, 44 * S)), Wh); c.paint(c.text('FOR RENT', 'archivo-black-400', (8 * S, 50 * S, c.w - 8 * S, 84 * S)), Wh); c.paint(c.rrect(8 * S, 92 * S, c.w - 8 * S, 120 * S), Wh); c.paint(c.text('555-0190', 'permanent-marker-400', (14 * S, 95 * S, c.w - 14 * S, 117 * S)), K)
    A.put('rent', small(192, 128, rent), [0])
    def sale(c): m = c.poly([(c.w / 2 + math.cos(i * math.pi / 14) * c.w * (.48 if i % 2 else .41), c.h / 2 + math.sin(i * math.pi / 14) * c.h * (.48 if i % 2 else .41)) for i in range(28)]); c.paint(m, (.88, .08, .1)); c.paint(c.text('SALE', 'bungee-400', (22 * S, 40 * S, 106 * S, 72 * S)), Ye); c.paint(c.text('REBAJAS', SUB, (30 * S, 76 * S, 98 * S, 92 * S)), Wh)
    A.put('sale', small(128, 128, sale), [0])
    def cards(c): [(c.paint(c.rrect(4 * S, (4 + i * 21) * S, 60 * S, (22 + i * 21) * S, 3 * S), a), c.paint(c.text(t, 'racing-sans-one-400', (9 * S, (8 + i * 21) * S, 55 * S, (18 + i * 21) * S)), b)) for i, (t, a, b) in enumerate((('SOLPAY', Bl, Wh), ('unio', Re, Wh), ('BAYCARD', Ye, K), ('ATM', Gr, Wh), ('NO DOGS', Wh, K), ('EMPUJE', K, Wh)))]
    A.put('cards', small(64, 128, cards), [0])
    def lines(bg, fg, ac, title, f, rows):
        def g(c): c.paint(c.rrect(0, 0, c.w, c.h), bg); c.mul(.94 + .12 * fbm(c.w, c.h, 60 * S, 2)); c.paint(c.text(title, f, (10 * S, 10 * S, c.w - 10 * S, 36 * S)), ac); [(c.paint(c.text(a, SUB, (10 * S, (46 + i * 17) * S, c.w * .74, (57 + i * 17) * S), anchor='l'), fg), c.paint(c.text(b, SUB, (c.w * .72, (46 + i * 17) * S, c.w - 10 * S, (57 + i * 17) * S), anchor='r'), ac)) for i, (a, b) in enumerate(rows)]
        return g
    chalk = (.1, .12, .12); wd = (.45, .28, .15)
    def aframe(g): 
        def f(c): g(c); c.paint(c.ring(0, 0, c.w - 1, c.h - 1, 0, 6 * S), wd)
        return f
    M1 = [('COLADA', '2.5'), ('CORTADITO', '2'), ('PASTELITO', '2'), ('CROQUETA', '1.5'), ('BATIDO', '5'), ('TOSTADA', '3'), ('JUGO', '4')]; M2 = [('ROPA VIEJA', '12'), ('MEDIA NOCHE', '9'), ('CEVICHE', '13'), ('PIZZA', '4'), ('TACOS X3', '8'), ('ENSALADA', '7'), ('FLAN', '4')]; M3 = [('MOJITO', '9'), ('DAIQUIRI', '9'), ('CERVEZA', '5'), ('SANGRIA', '7'), ('MICHELADA', '8'), ('RON', '6'), ('AGUA', '2')]
    for g in (aframe(lines(chalk, Wh, (1, .8, .4), 'Hoy', 'caveat-brush-400', M1)), aframe(lines(chalk, Wh, (.5, .9, .8), 'Happy Hour', 'caveat-brush-400', M3)), aframe(lines(chalk, Wh, (1, .55, .5), 'Lunch', 'lobster-400', M2)), lines(Cr, (.25, .12, .1), Re, 'Menu', 'lobster-400', M2), lines((.35, .05, .06), Cr, Ye, 'CARTA', 'limelight-400', M2)): A.put('menu', small(128, 176, g), [0])
    PO = [('SALSA', 'FRIDAYS  9 PM', 'shrikhand-400', (.95, .35, .15), (.5, .05, .3)), ('BOXEO', 'SAT  ·  ARENA NORTE', 'anton-400' if os.path.exists(f'{WORK}/ttf/anton-400.ttf') else 'bebas-neue-400', (.9, .8, .6), (.75, .15, .1)), ('OLA FEST', 'FREE  ·  THE BEACH', 'bungee-400', (.1, .6, .65), (.98, .7, .3)), ('LOST CAT', 'ANSWERS TO "TITO"', 'permanent-marker-400', (.95, .95, .92), (.9, .9, .87)), ('NOCHE DE SON', 'EL FARO CLUB', 'limelight-400', (.12, .1, .3), (.6, .15, .5)), ('REGATTA', 'PORT SOLANA BAY', 'righteous-400', (.95, .9, .75), (.2, .5, .7)), ('YOGA', 'SUNRISE  ·  PIER', 'poiret-one-400', (.98, .8, .7), (.9, .5, .5)), ('TRAM 4', 'NOW TO THE PIER', 'archivo-black-400', (.1, .25, .6), (.1, .2, .5)), ('MUDANZAS', '555-0175', 'passion-one-900', (.98, .82, .15), (.95, .75, .1)), ('DINO CIRCUS', 'ALL WEEK', 'chango-400', (.4, .75, .35), (.98, .85, .3)), ('GUITAR CLASS', 'CLASES DE GUITARRA', 'sansita-swashed-700', (.95, .92, .85), (.85, .75, .6))]
    for i, (t, u, f, a, b) in enumerate(PO):
        def g(c): y = np.linspace(0, 1, c.h)[:, None, None]; c.c[:] = col(a) * (1 - y) + col(b) * y; c.a[:] = 1; r = random.Random(i); dark = sum(a) > 1.6; [c.paint(icon(c, r.choice(['sun', 'wave', 'palm', 'star', 'note', 'fish', 'flower']), r.uniform(.2, .8) * c.w, r.uniform(.4, .75) * c.h, r.uniform(.18, .4) * c.w) * .5, np.clip(col(b) * r.uniform(.6, 1.5), 0, 1)) for _ in range(3)]; ink = K if dark else Wh; c.paint(c.text(t, f, (9 * S, 14 * S, c.w - 9 * S, 60 * S)), ink); c.paint(c.text(u, SUB, (12 * S, c.h - 28 * S, c.w - 12 * S, c.h - 14 * S)), ink if sum(b) > 1.6 or not dark else Wh); age(c, 1.3, i * 13, .35)
        A.put('poster', small(128, 176, g), [0])
    A.row()
    for st in (0, 1): # house numbers
        for n in range(10): A.put('num' + str(st), small(48, 64, (lambda c: (c.paint(extrude(c.text(str(n), 'limelight-400', (8 * S, 8 * S, 40 * S, 56 * S)), .6, 1, 3 * S), (.1, .1, .1)), c.paint(c.text(str(n), 'limelight-400', (8 * S, 8 * S, 40 * S, 56 * S)), (.85, .85, .86)))) if st == 0 else (lambda c: (c.paint(c.rrect(0, 0, c.w, c.h), (.07, .2, .42)), c.paint(c.text(str(n), 'oswald-700', (9 * S, 10 * S, 39 * S, 54 * S)), Wh)))), [0])
    for t, bg in (('PRIVADO', (.7, .08, .08)), ('ENTRADA', (.1, .35, .2)), ('NO PARKING', Wh)): A.put('plate', small(192, 64, (lambda c: (c.paint(c.rrect(S, S, c.w - S, c.h - S, 6 * S), bg), c.paint(c.ring(3 * S, 3 * S, c.w - 3 * S, c.h - 3 * S, 5 * S, 2 * S), Re if bg is Wh else Wh), c.paint(c.text(t, 'oswald-700', (14 * S, 14 * S, c.w - 14 * S, 50 * S)), Re if bg is Wh else Wh)))), [0])
    A.row()
    # awnings: 256 px wide, cloth 100 px (top edge first), then a scalloped or straight valance 28 px
    for i, (a, b, sc, n) in enumerate(((Re, Cr, 1, 8), (Gr, Wh, 1, 8), ((.07, .16, .33), Wh, 0, 6), ((.97, .7, .12), Wh, 1, 10), ((.07, .07, .08), (.07, .07, .08), 0, 1), ((.42, .06, .1), (.42, .06, .1), 1, 1), (Te, (.9, .95, .9), 1, 7), ((.8, .72, .58), (.93, .89, .8), 0, 12))):
        def g(c):
            x = np.arange(c.w)[None, :] / c.w * n; st = (np.floor(x * 2) % 2 == 0).astype(np.float32) * np.ones((c.h, 1), np.float32); c.c[:] = col(a) * st[..., None] + col(b) * (1 - st[..., None]); y = np.arange(c.h)[:, None] / S; val = y >= 100; c.a[:] = 1
            if sc: q = 256 * S / (n * 2 if n > 1 else 16); xs = (np.arange(c.w)[None, :] % q) / q - .5; c.a = np.where(y < 116, 1, (np.sqrt(np.clip(.25 - xs ** 2, 0, 1)) * 2 * 12 > y - 116).astype(np.float32)) * np.ones((c.h, c.w), np.float32)
            fold = noise(c.w, c.h, 22 * S, 100 * S, i) * .1 + noise(c.w, c.h, 90 * S, 40 * S, i + 5) * .12; c.mul((.9 + fold) * np.where(val, .82, 1.0) * (1 - .35 * np.exp(-((y - 100) / 1.6) ** 2)) * (1 - .25 * np.exp(-(y / 3) ** 2))); age(c, 1.4, i * 3)
        A.put('awning', small(256, 128, g), [0])
    A.row()
    # railings: iron bars, scrolls, ship's rails; and strips of plants for boxes and terraces (rendered by make_rooms.py)
    def rails(kind):
        def g(c):
            im = Image.new('L', (c.w, c.h)); d = ImageDraw.Draw(im); t = int(2.6 * S); d.rectangle((0, 2 * S, c.w, 7 * S), fill=255); d.rectangle((0, c.h - 9 * S, c.w, c.h - 5 * S), fill=255); n = 16
            if kind < 2: [d.rectangle((c.w * (i + .5) / n - t / 2, 4 * S, c.w * (i + .5) / n + t / 2, c.h - 6 * S), fill=255) for i in range(n)]
            if kind == 1: d.rectangle((0, 26 * S, c.w, 29 * S), fill=255); [(d.arc((c.w * i / 8 + 3 * S, 40 * S, c.w * (i + 1) / 8 - 3 * S, 40 * S + c.w / 8 - 6 * S), 0, 360, fill=255, width=t), d.arc((c.w * i / 8 + 9 * S, 46 * S, c.w * (i + 1) / 8 - 9 * S, 46 * S + c.w / 8 - 18 * S), 30, 300, fill=255, width=t)) for i in range(8)]
            if kind == 2: [d.rectangle((0, y * S, c.w, (y + 4) * S), fill=255) for y in (24, 44, 64)]; [d.rectangle((c.w * i / 4 - t, 4 * S, c.w * i / 4 + t, c.h), fill=255) for i in range(5)]
            m = np.asarray(im, np.float32) / 255; c.paint(m, (.93, .93, .91) if kind == 2 else (.09, .09, .1) if kind == 0 else (.2, .3, .28)); c.mul(bevel(m, 1.4 * S, .3)); age(c, .6, kind)
        return g
    for k in range(3): A.put('rail', small(256, 96, rails(k)), [5])
    try:
        import OpenEXR
        for n in ('w_hedge1', 'w_hedge2', 'w_hedge3'):
            q = OpenEXR.File(f'{WORK}/rooms/{n}.exr').channels()['RGBA'].pixels.astype(np.float32); al = q[..., 3]; c = q[..., :3] / np.maximum(al[..., None], 1e-3); m = np.percentile(c[al > .5].mean(1), 60); c = np.clip(c * .11 / m, 0, .7); c = np.where(c <= .0031308, c * 12.92, 1.055 * np.clip(c, 1e-7, None) ** (1 / 2.4) - .055); im = Image.fromarray((np.dstack([c, np.clip(al * 1.15, 0, 1)]) * 255 + .5).astype(np.uint8)).resize((416, 84), Image.LANCZOS); A.put('green', im, [0])
    except Exception as e: print('no plants yet:', e)
    A.row(); H = (A.y + 63) // 64 * 64; im = A.im.crop((0, 0, W, H)); T = f'{REPO}/public/assets/tex'
    a = np.asarray(im).copy(); solid = a[..., 3] > 100; idx = nd.distance_transform_edt(~solid, return_distances=False, return_indices=True); far = nd.distance_transform_edt(~solid) > 24; a[..., :3] = a[..., :3][idx[0], idx[1]]; a[far] = (110, 110, 110, 0); im = Image.fromarray(a) # colour runs on under the transparent parts, so edges stay clean in small mip levels
    im.save(f'{T}/signs.webp', quality=82, alpha_quality=88, method=6); im.resize((W // 2, H // 2), Image.LANCZOS).save(f'{T}/signs.small.webp', quality=80, alpha_quality=85, method=6); im.save(f'{WORK}/signs.png')
    D2 = {k: [[round(r[0] / W, 5), round(1 - r[3] / H, 5), round(r[2] / W, 5), round(1 - r[1] / H, 5), *r[4:]] for r in v] for k, v in A.d.items()}
    open(f'{REPO}/src/world/sign-atlas.js', 'w').write('// Made by tools/art/make_signs.py: where each sign sits in tex/signs.webp. Every row starts with u0, v0, u1, v1.\n// band: shop type (0 café 1 clothes 2 barber 3 pharmacy 4 electronics 5 market 6 food 7 services), glow (0 painted 1 light box 2 lit letters 3 neon), edge colour (sRGB)\n// site and hotel: name, glow (site: edge colour) · tall, badge, open: glow, what\nexport const SIGNS = ' + json.dumps(D2, separators=(',', ':'), ensure_ascii=False).replace('],[', '],\n[').replace('"band"', 'band').replace(']],"', ']],\n"') + ';\n')
    print('atlas', im.size, {k: len(v) for k, v in A.d.items()}, os.path.getsize(f'{T}/signs.webp') // 1024, 'KB', os.path.getsize(f'{T}/signs.small.webp') // 1024, 'KB')
