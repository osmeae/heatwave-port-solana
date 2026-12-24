#!/usr/bin/env python3
"""Paints the picture that all plants of the game share (tex/leaves.webp): palm fronds leaflet by leaflet, twigs put together from single
photographed leaves (Poly Haven, CC0), grasses, bark. Every sprite is drawn three times larger and shrunk, back to front, each leaf throwing
a soft shadow on those behind it. Where the picture is transparent the colour of the nearest leaf goes on, so small copies get no dark rims.
  python3 tools/art/make_leaves.py FOLDER_WITH_LEAF_SCANS WORK_DIR [names…]     writes WORK_DIR/<sprite>.png and WORK_DIR/atlas.png
Then tools/art/plant_pictures.mjs + make_impostors.py add the far views, and the finished atlas goes to public/assets/tex/leaves.webp.
Where each sprite lies: RECTS below = src/world/leaf-atlas.js."""
import json, os, sys
import cv2
import numpy as np
SRC, OUT = sys.argv[1], sys.argv[2]; ONLY = set(sys.argv[3:]); SIZE = 2048
RECTS = dict(frond=(0, 0, 1536, 384), poinci=(1536, 0, 512, 384), royal=(0, 384, 1536, 256), tuft=(1536, 384, 512, 128), tuft2=(1536, 512, 512, 128),
    fan=(0, 640, 512, 512), broad=(512, 640, 512, 512), whorl=(1024, 640, 512, 512), oats=(1536, 640, 256, 512), fern=(1792, 640, 256, 512),
    grape=(0, 1152, 384, 384), flower1=(384, 1152, 384, 384), flower2=(768, 1152, 384, 384), flower3=(1152, 1152, 384, 384), deadfan=(1536, 1152, 256, 256), spiky=(1792, 1152, 256, 256), mat=(1536, 1408, 512, 128),
    bark1=(0, 1536, 128, 512), bark2=(128, 1536, 128, 512), bark3=(256, 1536, 128, 512), bark4=(384, 1536, 128, 512), dead=(1280, 1536, 768, 192), areca=(1280, 1728, 768, 192), solid=(1280, 1920, 768, 128), far=(512, 1536, 768, 512))
SS = 3; rnd = np.random.default_rng(11); U = lambda a, b: float(rnd.uniform(a, b))
lin = lambda c: (np.asarray(c, np.float32) / 255) ** 2.2; srgb = lambda c: np.clip(c, 0, 1) ** (1 / 2.2) * 255

class Canvas:
    """premultiplied colour (0..255, sRGB) + alpha, SS times larger than the sprite"""
    def __init__(s, w, h): s.w, s.h = w * SS, h * SS; s.c = np.zeros((s.h, s.w, 3), np.float32); s.a = np.zeros((s.h, s.w), np.float32)
    def poly(s, pts, col, shade=0.0):
        p = np.asarray(pts, np.float32); x0, y0 = np.floor(p.min(0)).astype(int) - 2; x1, y1 = np.ceil(p.max(0)).astype(int) + 3; x0, y0, x1, y1 = max(x0, 0), max(y0, 0), min(x1, s.w), min(y1, s.h)
        if x1 <= x0 or y1 <= y0: return
        m = np.zeros((y1 - y0, x1 - x0), np.uint8); cv2.fillPoly(m, [np.round((p - (x0, y0)) * 16).astype(np.int32)], 255, cv2.LINE_AA, 4); m = m.astype(np.float32) / 255; q = slice(y0, y1), slice(x0, x1)
        s.c[q] = s.c[q] * (1 - m[..., None]) + np.asarray(col, np.float32) * m[..., None]; s.a[q] = np.maximum(s.a[q] * (1 - m) + m, s.a[q])
    def shadow(s, m, x, y, k):
        h, w = m.shape; x0, y0, x1, y1 = max(x, 0), max(y, 0), min(x + w, s.w), min(y + h, s.h)
        if x1 > x0 and y1 > y0: s.c[y0:y1, x0:x1] *= 1 - k * m[y0 - y:y1 - y, x0 - x:x1 - x, None]
    def leaf(s, im, x, y, ang, size, gain=(1, 1, 1), shade=0.35, flip=False, squash=1.0, inside=False):
        """im: RGBA float (0..255, alpha 0..1) with its stem at the bottom middle; size: length in canvas pixels; ang: direction the tip points to (radians, 0 = right, -pi/2 = up)"""
        h, w = im.shape[:2]; k = size / h; a = ang + np.pi / 2; c, n = np.cos(a), np.sin(a); f = -1 if flip else 1
        A = np.array([[f * k * squash * c, -k * n], [f * k * squash * n, k * c]], np.float32); o = A @ np.array([w / 2, h]); cor = (A @ np.array([[0, w, 0, w], [0, 0, h, h]], np.float32) - o[:, None]).T + (x, y)
        x0, y0 = np.floor(cor.min(0)).astype(int) - 3; x1, y1 = np.ceil(cor.max(0)).astype(int) + 3; W, H = x1 - x0, y1 - y0
        if W < 3 or H < 3 or x1 < 0 or y1 < 0 or x0 > s.w or y0 > s.h: return
        if inside and (cor[:, 0].min() < -size * 0.12 or cor[:, 0].max() > s.w + size * 0.12 or cor[:, 1].min() < -size * 0.12): return  # nothing is cut off at the edge of the sprite
        M = np.hstack([A, (np.array([x - x0, y - y0]) - o)[:, None]]).astype(np.float32); src = im
        while min(src.shape[:2]) > 8 and k < 0.5: src = cv2.resize(src, None, fx=0.5, fy=0.5, interpolation=cv2.INTER_AREA); k *= 2; M[:, :2] *= 2  # clean shrinking
        p = src.copy(); p[..., :3] *= p[..., 3:]; r = cv2.warpAffine(p, M, (W, H), flags=cv2.INTER_LINEAR); al = r[..., 3]
        if shade: b = cv2.GaussianBlur(al, (0, 0), max(1.0, size * 0.035)); s.shadow(b, x0 + int(size * 0.03), y0 + int(size * 0.06), shade)
        X0, Y0, X1, Y1 = max(x0, 0), max(y0, 0), min(x1, s.w), min(y1, s.h)
        if X1 <= X0 or Y1 <= Y0: return
        r = r[Y0 - y0:Y1 - y0, X0 - x0:X1 - x0]; q = slice(Y0, Y1), slice(X0, X1); s.c[q] = s.c[q] * (1 - r[..., 3:]) + r[..., :3] * np.asarray(gain, np.float32); s.a[q] = s.a[q] * (1 - r[..., 3]) + r[..., 3]
    def done(s):
        w, h = s.w // SS, s.h // SS; c = cv2.resize(s.c, (w, h), interpolation=cv2.INTER_AREA); a = cv2.resize(s.a, (w, h), interpolation=cv2.INTER_AREA); return np.dstack([c / np.maximum(a, 1e-3)[..., None], a * 255])

def scan(name, dif='Diffuse', al='Alpha'):
    c = cv2.imread(f'{SRC}/{name}__{dif}.png', cv2.IMREAD_COLOR)[..., ::-1].astype(np.float32); a = cv2.imread(f'{SRC}/{name}__{al}.png', cv2.IMREAD_UNCHANGED).astype(np.float32); a = a if a.ndim == 2 else a[..., 0]; return np.dstack([c, a / a.max()])
def cut(im, x0, y0, x1, y1, turn=0.0):
    """one leaf out of a scan (coordinates 0..1), turned so that its stem is at the bottom, cropped"""
    h, w = im.shape[:2]; r = im[int(y0 * h):int(y1 * h), int(x0 * w):int(x1 * w)].copy(); n, lab, st, _ = cv2.connectedComponentsWithStats((r[..., 3] > 0.5).astype(np.uint8)); keep = 1 + int(np.argmax(st[1:, 4])); r[..., 3] *= cv2.dilate((lab == keep).astype(np.uint8), np.ones((3, 3), np.uint8))
    H, W = r.shape[:2]; d = int(np.hypot(H, W)) + 4; M = cv2.getRotationMatrix2D((W / 2, H / 2), turn, 1); M[:, 2] += (d / 2 - W / 2, d / 2 - H / 2); p = r.copy(); p[..., :3] *= p[..., 3:]; p = cv2.warpAffine(p, M, (d, d), flags=cv2.INTER_CUBIC); p = np.clip(p, 0, 255); a = np.clip(p[..., 3], 0, 1); p[..., :3] /= np.maximum(a, 1e-3)[..., None]; p[..., 3] = a
    ys, xs = np.where(a > 0.3); return p[ys.min():ys.max() + 1, xs.min():xs.max() + 1]
def tint(im, target, keep=0.55):
    """pull the mean colour of a leaf to `target` (sRGB) but keep its own drawing"""
    a = im[..., 3:] > 0.5; l = lin(im[..., :3]); mean = (l * a).sum((0, 1)) / a.sum(); lum = l @ np.array([0.3, 0.6, 0.1], np.float32); lm = lum[a[..., 0]].mean(); t = lin(target); o = im.copy(); o[..., :3] = srgb((l * (t / mean)) * keep + (lum[..., None] / lm * t) * (1 - keep)); return o

def bend(x0, y0, ang, L, W, curl, col0, col1, C, tip=None, seg=7, fold=0.2, inside=False):
    """one leaflet: a narrow blade that starts at (x0, y0), widens fast, runs out in a point; its two halves lie at an angle, one catches more light"""
    s = np.linspace(0, 1, seg + 1); a = ang + curl * s ** 1.3; d = np.stack([np.cos(a), np.sin(a)], 1); P = np.vstack([[x0, y0], np.array([x0, y0]) + np.cumsum(d[:-1] * L / seg, 0)]); n = np.stack([-d[:, 1], d[:, 0]], 1); w = W * np.minimum(1, (s / 0.16) ** 0.6 * 0.75 + 0.25) * (1 - s ** 2.6) ** 0.8
    if inside and (P[:, 0].min() < 3 or P[:, 0].max() > C.w - 3): return False
    for i in range(seg):
        c = np.asarray(col0) * (1 - s[i]) + np.asarray(col1) * s[i]
        if tip is not None and s[i] > tip[0]: c = c * 0.35 + np.asarray(tip[1]) * 0.65
        C.poly([P[i], P[i + 1], P[i + 1] + n[i + 1] * w[i + 1], P[i] + n[i] * w[i]], c * (1 + fold)); C.poly([P[i], P[i + 1], P[i + 1] - n[i + 1] * w[i + 1], P[i] - n[i] * w[i]], c * (1 - fold))

def frond(w, h, n, green, dark, tipc, width=5.4, first=0.1, a0=1.28, a1=0.42, dead=0.03, gaps=0.0, brown=False, curl=0.28):
    """a feather leaf seen from above: midrib from left to right, leaflets on both sides, longest at a third of the length"""
    C = Canvas(w, h); W, H = C.w, C.h; mid = H / 2
    for side in (-1, 1):
        order = []
        for i in range(n):
            t = first + (1 - first) * (i + U(-0.3, 0.3)) / n; order.append(t)
        for t in order[::-1]:
            if gaps and U(0, 1) < gaps: continue
            q = min(1, max(0.0, (t - first) / (1 - first))); prof = min(1, (q / 0.2) ** 0.62) * (1 - max(0, (q - 0.38) / 0.62) ** 2.1 * 0.86); reach = (H / 2 - 5) * prof * U(0.86, 1.0); ang = (a0 + (a1 - a0) * q ** 0.8) * U(0.94, 1.06); L = reach / np.sin(ang) * (0.97 if ang > 0.9 else 0.94)
            v = U(-1, 1); g = np.array(green) * (1 + 0.13 * v) + np.array([13, 5, -2]) * U(-1, 1); k = np.array(dark) * (1 + 0.12 * U(-1, 1)); tp = None
            if U(0, 1) < dead: g, k = np.array([128, 104, 58]) * U(0.8, 1.1), np.array([96, 78, 42]) * U(0.85, 1.1)
            elif U(0, 1) < 0.3: tp = (U(0.72, 0.92), tipc)
            c = curl * U(0.5, 1.4) * (1 if not brown else U(-2.2, 3)); bend(t * W * 0.985 + 4, mid, side * ang, L, width * SS / 3 * (0.55 + 0.45 * prof) * U(0.88, 1.1), -side * c, k, g, C, tp, fold=0.17 * side if not brown else 0.1)
    # midrib: thick at the stem, light on top
    for wd, col in ((1.0, (104, 104, 52) if not brown else (112, 86, 50)), (0.45, (158, 158, 92) if not brown else (150, 120, 76))):
        r0, r1 = 5.2 * wd * SS / 3 * h / 384 * 1.5, 1.0 * wd * SS / 3; C.poly([(0, mid - r0), (W * 0.985, mid - r1), (W * 0.985, mid + r1), (0, mid + r0)], col)
    return C.done()

def fan(w, h, n=46, brown=False):
    """a fan leaf: pleated segments from one point, split from half way, with drooping threads at the ends"""
    C = Canvas(w, h); cx, cy, R = C.w / 2, C.h * 0.93, C.h * 0.9; angs = np.linspace(-2.62, 2.62, n)
    for i in np.argsort(-np.abs(angs)):
        a = angs[i]; L = R * (0.62 + 0.38 * np.cos(a * 0.52) ** 0.8) * U(0.93, 1.0) * (1 if abs(a) < 2.3 else 0.82); d = -np.pi / 2 + a + U(-0.012, 0.012); wd = 0.5 * 5.24 / n; g = np.array([88, 116, 58]) * U(0.86, 1.12) + np.array([10, 4, 0]) * U(-1, 1) if not brown else np.array([139, 113, 72]) * U(0.7, 1.12); s = np.linspace(0, 1, 15)
        c = a * 0.13 * s ** 2 + U(-0.05, 0.05) * s ** 2; D = np.stack([np.cos(d + c), np.sin(d + c)], 1); P = np.array([cx, cy]) + D * (L * s)[:, None]; N = np.stack([-D[:, 1], D[:, 0]], 1); split = 0.56
        W = np.where(s < split, np.tan(wd) * L * s * 1.04, np.tan(wd) * L * split * 1.04 * (1 - np.maximum(0, (s - split) / (1 - split)) ** 1.25))
        for j in range(14):
            v = 0.72 + 0.32 * s[j]; q = g * v if s[j] < 0.88 or U(0, 1) < 0.5 else np.array([150, 130, 84]) * v; C.poly([P[j], P[j + 1], P[j + 1] + N[j + 1] * W[j + 1], P[j] + N[j] * W[j]], q * 1.16); C.poly([P[j], P[j + 1], P[j + 1] - N[j + 1] * W[j + 1], P[j] - N[j] * W[j]], q * 0.82)
    C.poly([(cx - 9, C.h), (cx - 5, cy), (cx - 2, cy - R * 0.5), (cx + 2, cy - R * 0.5), (cx + 5, cy), (cx + 9, C.h)], (150, 158, 92) if not brown else (128, 100, 60)); return C.done()

def twig(w, h, leaves, count, size, spread=1.0, base=(0.5, 0.98), twigs=9, gain=(0.52, 1.08), flowers=None, nf=0, fs=0.1, bark=(74, 60, 44), top=0.0):
    """the end of a branch: thin twigs with leaves on both sides, dark ones first, then the ones in the light, flowers last"""
    C = Canvas(w, h); W, H = C.w, C.h; bx, by = base[0] * W, base[1] * H; T = []
    for i in range(twigs):
        a = -np.pi / 2 + (i - (twigs - 1) / 2) / max(1, twigs - 1) * 2.5 * spread + U(-0.12, 0.12); L = H * U(0.62, 0.86) * (1 - 0.28 * abs(np.sin(a + np.pi / 2)) * (H / W if W > H else 1)); T.append((a, L, U(-0.35, 0.35)))
        pts = [(bx + np.cos(a + T[-1][2] * s) * L * s, by + np.sin(a + T[-1][2] * s) * L * s) for s in np.linspace(0, 0.92, 8)]
        for p, q in zip(pts, pts[1:]): d = np.array(q) - p; m = np.array([-d[1], d[0]]) / (np.hypot(*d) + 1e-6) * 2.6 * SS / 3; C.poly([p - m, q - m * 0.8, q + m * 0.8, p + m], bark)
    for k in range(count):
        f = k / count; a, L, c = T[rnd.integers(len(T))]; s = U(0.03, 1.0) ** 0.62; x, y = bx + np.cos(a + c * s) * L * s + U(-1, 1) * size * 0.35 * H, by + np.sin(a + c * s) * L * s + U(-1, 1) * size * 0.35 * H; d = a + c + rnd.choice([-1, 1]) * U(0.15, 1.35); im = leaves[rnd.integers(len(leaves))]; g = gain[0] + (gain[1] - gain[0]) * f ** 0.8
        g *= U(0.9, 1.1) * (0.82 + 0.28 * (1 - y / H)); C.leaf(im, x, y, d, size * H * U(0.75, 1.15), (g * U(0.96, 1.08), g, g * U(0.9, 1.0)), 0.3, U(0, 1) < 0.5, U(0.62, 1.0), True)
    if flowers:
        for k in range(nf):
            a, L, c = T[rnd.integers(len(T))]; s = U(0.5, 1.04); x, y = bx + np.cos(a + c * s) * L * s + U(-1, 1) * 0.05 * H, by + np.sin(a + c * s) * L * s + U(-1, 1) * 0.05 * H
            for j in range(rnd.integers(2, 6)): C.leaf(flowers[rnd.integers(len(flowers))], x + U(-1, 1) * fs * H * 0.8, y + U(-1, 1) * fs * H * 0.8, U(0, 6.28), fs * H * U(0.75, 1.1), (U(0.82, 1.1),) * 3, 0.25, False, U(0.7, 1), True)
    return C.done()

def blades(w, h, n, L, W, col, tipc, lean=0.55, arch=0.7, spread=0.92, heads=0):
    C = Canvas(w, h)
    for i in range(n):
        x = C.w * (0.5 + spread * 0.5 * U(-1, 1)); f = i / n; k = 0.55 + 0.5 * f; g = np.array(col) * k * U(0.88, 1.12) + np.array([12, 3, 0]) * U(-1, 1); t = np.array(tipc) * (0.7 + 0.35 * f) * U(0.9, 1.1); a = -np.pi / 2 + U(-1, 1) * lean + (x / C.w - 0.5) * 0.6; l = C.h * L * U(0.6, 1.0)
        if U(0, 1) < 0.1: g, t = np.array([150, 132, 84]) * k, np.array([172, 152, 100]) * k
        bend(x, C.h + 3, a, l, W * SS * U(0.8, 1.15), arch * U(-1, 1) + (0.3 if a > -np.pi / 2 else -0.3) * arch, g * 0.72, t, C, None, 8, 0.12, True)
        if heads and i % heads == 0: # sea oats: a loose golden ear at the end of a stalk
            a2 = -np.pi / 2 + U(-0.16, 0.16); P = [np.array([x, C.h])]; cv = U(-0.35, 0.35)
            for s in np.linspace(0, 1, 14): P.append(P[-1] + np.array([np.cos(a2 + cv * s ** 2), np.sin(a2 + cv * s ** 2)]) * C.h * 0.93 / 14)
            for p, q in zip(P, P[1:]): C.poly([p + (-2, 0), q + (-1.6, 0), q + (1.6, 0), p + (2, 0)], (166, 150, 98))
            for j in range(60): s = U(0.66, 1.0); j0 = int(s * 13.99); p = P[j0] + (P[j0 + 1] - P[j0]) * (s * 13.99 - j0) + np.array([U(-1, 1) * 15 * (1.2 - s) * 2.2, 0]); C.leaf(EAR, p[0], p[1], np.pi / 2 + U(-0.8, 0.8), U(15, 24), (U(0.72, 1.1),) * 3, 0.2)
    return C.done()
EAR = np.dstack([np.full((40, 14, 3), (188, 162, 102), np.float32) * (0.8 + 0.3 * np.linspace(0, 1, 40))[:, None, None], np.clip(1.15 - ((np.arange(14) - 6.5)[None] / 6.8) ** 2 - ((np.arange(40) - 19.5)[:, None] / 20) ** 2, 0, 1) * 3]).astype(np.float32); EAR[..., 3] = np.clip(EAR[..., 3], 0, 1)

def noise(h, w, fx, fy, seed):  # tileable from top to bottom
    r = np.random.default_rng(seed); a = r.standard_normal((h, w)); F = np.fft.fft2(a); kx, ky = np.fft.fftfreq(w, 1 / w), np.fft.fftfreq(h, 1 / h); x = np.fft.ifft2(F * np.exp(-(kx[None] / fx) ** 2 - (ky[:, None] / fy) ** 2)).real; return x / x.std()
def bark(kind):
    h, w = 512, 128; y, x = np.mgrid[0:h, 0:w].astype(np.float32); f, g, m = noise(h, w, 40, 90, kind), noise(h, w, 3, 5, kind + 9), noise(h, w, 24, 6, kind + 4)
    if kind == 1:  # coconut: grey, a ring scar every 7 cm, cracks up and down
        p = (y + 1.3 * g + 0.8 * m) / (512 / 16) % 1; ring = np.exp(-((p - 0.5) / 0.09) ** 2); crack = np.clip(noise(h, w, 46, 9, 21) - 1.1, 0, 1); c = np.array([138, 126, 108], np.float32)[None, None] * (1 + 0.07 * f + 0.09 * g + 0.05 * m)[..., None]; c *= (1 - 0.42 * ring - 0.35 * crack + 0.1 * np.exp(-((p - 0.66) / 0.08) ** 2))[..., None]
    elif kind == 2:  # royal palm: like poured concrete, faint rings, light and dark blotches
        p = (y + 2 * g) / (512 / 7) % 1; c = np.array([152, 147, 136], np.float32)[None, None] * (1 + 0.035 * f + 0.09 * g + 0.05 * m)[..., None]; c *= (1 - 0.16 * np.exp(-((p - 0.5) / 0.035) ** 2))[..., None]
    elif kind == 3:  # sabal palm: the stubs of old leaves, criss-cross
        u, v = x / 128 * 3 + 0.05 * f + 0.07 * m, y / 512 * 9 + 0.05 * noise(h, w, 16, 20, 71); a, b = (u + v) % 1, (v - u) % 1; d = np.minimum(np.minimum(a, 1 - a), np.minimum(b, 1 - b)); up = ((u + v) % 1 + (v - u) % 1) / 2; c = np.array([140, 116, 88], np.float32)[None, None] * (0.5 + 0.62 * np.clip(d * 5, 0, 1) * (1.12 - 0.5 * up))[..., None] * (1 + 0.1 * f + 0.07 * g)[..., None]
    else:  # broad-leaved tree: grey brown, long plates
        r = noise(h, w, 13, 4, 33); c = np.array([118, 106, 92], np.float32)[None, None] * (1 + 0.1 * f + 0.1 * g)[..., None] * (1 - 0.5 * np.exp(-(r / 0.28) ** 2) + 0.12 * np.clip(r, 0, 1.4))[..., None]
    return np.dstack([np.clip(c, 0, 255), np.full((h, w), 255, np.float32)])
def solid():  # plain patches (128 px each): crown shaft, coconuts, white pot, terracotta pot, earth, dark green for the inside of hedges
    o = []; y, x = np.mgrid[0:128, 0:128].astype(np.float32) / 128
    for i, (a, b) in enumerate([((92, 118, 60), (120, 142, 84)), ((104, 112, 48), (142, 118, 60)), ((214, 210, 200), (186, 181, 170)), ((168, 100, 70), (138, 78, 54)), ((66, 50, 36), (52, 40, 30)), ((26, 38, 16), (34, 48, 20))]): c = np.array(a, np.float32) * (1 - y[..., None]) + np.array(b, np.float32) * y[..., None]; o.append(np.dstack([np.clip(c * (1 + 0.05 * noise(128, 128, 20, 30, i + 50))[..., None], 0, 255), np.full((128, 128), 255, np.float32)]))
    return np.hstack(o)

def sprites():
    isl = scan('island_tree_01', 'leaves_diff', 'leaves_alpha'); L = [cut(isl, *b) for b in ((0.155, 0.01, 0.345, 0.4, 0), (0.505, 0.03, 0.655, 0.38, 0), (0.685, 0, 0.83, 0.42, 0), (0.01, 0.61, 0.185, 0.975, 0), (0.205, 0.57, 0.36, 0.99, 0))]
    per = scan('periwinkle_plant', 'Diffuse', 'opacity'); P = [cut(per, 0.32, 0.775, 0.625, 0.985, 62), cut(per, 0.615, 0.775, 0.89, 0.985, 62), cut(per, 0.14, 0.215, 0.26, 0.42, 18), cut(per, 0.54, 0.65, 0.76, 0.775, 80)]; FL = [cut(per, 0.28, 0.225, 0.535, 0.5, 0), cut(per, 0.785, 0.585, 0.97, 0.78, 0)]
    pac = scan('pachira_aquatica_01', 'leaves_diff', 'leaves_alpha'); Q = [cut(pac, 0.02, 0.02, 0.475, 0.45, 0), cut(pac, 0.485, 0.02, 0.88, 0.455, 0), cut(pac, 0.01, 0.455, 0.48, 0.99, 0), cut(pac, 0.49, 0.455, 0.9, 0.9, 0)]
    did = scan('didelta_spinosa'); D = [cut(did, 0.13, 0.02, 0.31, 0.175, 40), cut(did, 0.335, 0.12, 0.525, 0.275, 60), cut(did, 0.51, 0.01, 0.7, 0.16, 50), cut(did, 0.075, 0.175, 0.28, 0.335, 60), cut(did, 0.07, 0.435, 0.26, 0.62, 45)]; jac = scan('jacaranda_tree', 'leaves_diff', 'leaves_alpha'); J = [cut(jac, 0.155, 0.02, 0.99, 0.48, 90), cut(jac, 0.24, 0.575, 1, 1, -90)]
    ant = scan('anthurium_botany_01'); N = [cut(ant, 0.02, 0.48, 0.7, 0.735, -80), cut(ant, 0.04, 0.725, 0.72, 0.99, 80), cut(ant, 0.47, 0.02, 1, 0.245, 78)]; fer = scan('fern_02'); E = [cut(fer, *b, 0) for b in ((0.08, 0.1, 0.23, 0.97), (0.31, 0.02, 0.47, 0.785), (0.71, 0.09, 0.85, 0.91))]
    G = lambda a, c, k=0.5: [tint(i, c, k) for i in a]; pad = lambda a: [np.pad(i, ((0, i.shape[0]), (0, 0), (0, 0))) for i in a]  # flowers turn around their middle
    S = dict(frond=lambda: frond(1536, 384, 104, (118, 140, 62), (58, 84, 38), (156, 132, 78), 12.5), royal=lambda: frond(1536, 256, 132, (98, 126, 60), (48, 72, 36), (140, 124, 76), 9.6, 0.06, 1.2, 0.5, 0.015, 0.0, False, 0.5), dead=lambda: frond(768, 192, 64, (158, 128, 82), (112, 86, 54), (120, 96, 62), 9.0, 0.12, 1.0, 0.3, 0.1, 0.2, True, 0.5), areca=lambda: frond(768, 192, 54, (122, 144, 66), (70, 96, 42), (166, 150, 86), 11.5, 0.12, 0.95, 0.4, 0.02),
        fan=lambda: fan(512, 512), deadfan=lambda: fan(256, 256, 30, True), broad=lambda: twig(512, 512, G(L, (94, 118, 54)) + G(P, (86, 114, 50)), 560, 0.088, 1.1, twigs=13), whorl=lambda: twig(512, 512, G(Q, (88, 120, 56)), 104, 0.24, 1.05, twigs=11), grape=lambda: twig(384, 384, G(D, (104, 122, 70), 0.6) + G(D[:1], (134, 96, 56), 0.5), 330, 0.115, 1.1, twigs=12, gain=(0.55, 1.1)),
        flower1=lambda: twig(384, 384, G(P, (78, 106, 46)), 330, 0.1, 1.1, twigs=12, flowers=pad(G(FL, (214, 46, 128), 0.6)), nf=95, fs=0.072), flower2=lambda: twig(384, 384, G(L, (72, 100, 44)), 300, 0.115, 1.1, twigs=12, flowers=pad(G(FL, (230, 92, 40), 0.6)), nf=48, fs=0.075), flower3=lambda: twig(384, 384, G(N, (120, 132, 52), 0.35) + G(N[:2], (156, 74, 42), 0.4) + G(N[1:], (164, 150, 58), 0.4), 120, 0.25, 1.05, twigs=11, gain=(0.5, 1.02)),
        poinci=lambda: twig(512, 384, G(J, (112, 140, 62), 0.5), 66, 0.42, 1.25, twigs=13, gain=(0.55, 1.1), flowers=pad(G(FL, (228, 70, 26), 0.6)), nf=120, fs=0.075), fern=lambda: ferns(E), spiky=lambda: spiky(), oats=lambda: blades(256, 512, 120, 0.78, 1.7, (124, 134, 76), (178, 168, 112), 0.3, 0.9, 0.86, 13), tuft=lambda: blades(512, 128, 330, 0.92, 1.25, (70, 104, 34), (124, 152, 62), 0.5, 0.9, 1.0), tuft2=lambda: blades(512, 128, 260, 0.98, 1.4, (76, 100, 36), (140, 154, 70), 0.6, 1.0, 1.0), mat=lambda: blades(512, 128, 150, 0.98, 2.6, (52, 84, 34), (98, 126, 58), 0.6, 1.1, 1.0),
        bark1=lambda: bark(1), bark2=lambda: bark(2), bark3=lambda: bark(3), bark4=lambda: bark(4), solid=lambda: solid())
    def ferns(E):
        C = Canvas(256, 512)
        for k in range(34): q = U(-1.15, 1.15); g = 0.55 + 0.5 * k / 34; C.leaf(tint(E[k % 3], (84, 118, 48), 0.6), C.w / 2 + U(-1, 1) * 22, C.h, q - np.pi / 2, min(C.h * U(0.62, 0.95), C.w * 0.47 / max(0.05, abs(np.sin(q)))) * U(0.8, 1), (g, g, g), 0.3, U(0, 1) < 0.5, 1.0)
        return C.done()
    def spiky():  # agave, bromeliad
        C = Canvas(256, 256)
        for k in range(30): a = -np.pi / 2 + (1 if k % 2 else -1) * (1.5 * (1 - k / 30) ** 0.8 + U(-0.06, 0.06)); g = 0.6 + 0.45 * k / 30; bend(C.w / 2 + U(-8, 8), C.h, a, C.h * U(0.6, 0.95) * (1 - 0.34 * abs(a + np.pi / 2)), 17, U(-0.25, 0.25), np.array([88, 104, 74]) * g, np.array([134, 146, 104]) * g, C, (0.93, (120, 92, 62)), 8, 0.16)
        return C.done()
    return S

os.makedirs(OUT, exist_ok=True); S = sprites()
for n, f in S.items():
    if ONLY and n not in ONLY: continue
    rnd = np.random.default_rng(sum(map(ord, n))); im = f(); _, _, w, h = RECTS[n]; assert im.shape[:2] == (h, w), (n, im.shape); cv2.imwrite(f'{OUT}/{n}.png', np.dstack([im[..., 2::-1], im[..., 3]]).clip(0, 255).astype(np.uint8)); print(n, 'cover %.2f' % (im[..., 3] > 127).mean(), flush=True)
A = np.zeros((SIZE, SIZE, 4), np.float32)
for n, (x, y, w, h) in RECTS.items():
    if os.path.exists(f'{OUT}/{n}.png'): A[y:y + h, x:x + w] = cv2.imread(f'{OUT}/{n}.png', cv2.IMREAD_UNCHANGED)
# let the colours run out into the empty parts, sprite by sprite
for n, (x, y, w, h) in RECTS.items():
    q = A[y:y + h, x:x + w]; m = q[..., 3] > 200; c = q[..., :3] * m[..., None]; k = m.astype(np.float32); fill, have = c.copy(), k.copy(); mean = c.sum((0, 1)) / max(k.sum(), 1)
    cs, ks = c, k
    for r in (1.5, 4, 10, 26): b, bk = cv2.GaussianBlur(cs, (0, 0), r), cv2.GaussianBlur(ks, (0, 0), r); g = (have < 0.5) & (bk > 0.02); fill[g] = b[g] / bk[g][..., None]; have[g] = 1
    fill[have < 0.5] = mean; q[..., :3] = np.where(m[..., None], q[..., :3], fill)
cv2.imwrite(f'{OUT}/atlas.png', A.clip(0, 255).astype(np.uint8)); print('atlas done')
# ---------- lawn seen from above, 1.2 m, tileable: red/green = slope, blue = brightness (src/world/lawn.js gives it its colour) ----------
if len(sys.argv) > 3 and 'lawn' in ONLY or not ONLY:
    n = 640; rnd = np.random.default_rng(5); C = Canvas(n, n); Hh = Canvas(n, n); C.c[:] = 34; C.a[:] = 1
    for i in range(5200):
        f = i / 5200; x, y, a, L = U(0, C.w), U(0, C.h), U(0, 6.283), U(34, 88) * SS / 3 * 1.5; g = (60 + 110 * f ** 0.9) * U(0.8, 1.2); w = U(2.2, 3.6) * SS / 2; cu = U(-0.9, 0.9)
        for ox in (-C.w, 0, C.w):
            for oy in (-C.h, 0, C.h):
                if -L < x + ox < C.w + L and -L < y + oy < C.h + L: bend(x + ox, y + oy, a, L, w, cu, (g * 0.62,) * 3, (g,) * 3, C, None, 5, 0.12)
    l = cv2.resize(C.c[..., 0], (n, n), interpolation=cv2.INTER_AREA); F = np.fft.fft2(l); k = np.fft.fftfreq(n, 1 / n); K = np.hypot(*np.meshgrid(k, k)); low = np.fft.ifft2(F * np.exp(-(K / 4) ** 2)).real; l = l / low * l.mean(); s = cv2.GaussianBlur(np.tile(l, (3, 3)), (0, 0), 1.0)[n:2 * n, n:2 * n]
    sx, sy = np.roll(s, -1, 1) - np.roll(s, 1, 1), np.roll(s, -1, 0) - np.roll(s, 1, 0); q = np.hypot(sx, sy).std() * 5; out = np.dstack([0.5 - sx / q, 0.5 + sy / q, 0.5 + (l / l.mean() - 1) * 0.55]); from PIL import Image
    Image.fromarray((np.clip(out, 0, 1) * 255).astype(np.uint8)).save(f'{OUT}/lawn.jpg', quality=80, subsampling=0); print('lawn', os.path.getsize(f'{OUT}/lawn.jpg'), 'spread %.2f' % out[..., 2].std())
