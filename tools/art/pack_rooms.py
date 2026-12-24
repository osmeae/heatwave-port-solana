#!/usr/bin/env python3
"""Makes tex/rooms.webp (+ .small.webp) from the rendered interiors: 8 shops 1024x384, 8 rows of window goods 1024x224 (with transparency), 12 rooms 340x300.
usage: pack_rooms.py ROOMSDIR REPO     (the layout is known to shopRect/cardRect/roomRect in src/world/facade.js)"""
import os, sys
import cv2, numpy as np, OpenEXR # pip install OpenEXR
from PIL import Image
from scipy import ndimage as nd
SRC, REPO = sys.argv[1], sys.argv[2]
SHOPS = 's_bakery s_boutique s_barber s_pharmacy s_electro s_market s_diner s_laundry'.split(); CARDS = 'w_bakery w_boutique w_barber w_pharmacy w_electro w_market w_diner w_service'.split(); ROOMS = 'r_living r_teal r_bed r_hotel r_kitchen r_dining r_officeA r_officeB r_files r_reno r_studio r_hall'.split()
def load(n, w, h, target, card=False):
    p = f'{SRC}/{n}.exr'
    if not os.path.exists(p): print('missing', n); return np.zeros((h, w, 4), np.float32)
    ch = OpenEXR.File(p).channels(); im = (ch.get('RGBA') or ch.get('RGB')).pixels.astype(np.float32); a = im[..., 3:4] if im.shape[2] > 3 else np.ones_like(im[..., :1]); c = im[..., :3].copy()
    if card: c = c / np.maximum(a, 1e-3); far = a[..., 0] < .02; i = nd.distance_transform_edt(far, return_distances=False, return_indices=True); c = c[i[0], i[1]]
    c = np.clip(np.nan_to_num(c), 0, 60); L = c @ np.array([.2126, .7152, .0722], np.float32); m = np.percentile(L[a[..., 0] > .5], 55); k = np.clip(target / max(m, 1e-4), .15, 4); L2 = L * k; W = 3.2; Y = L2 * (1 + L2 / W ** 2) / (1 + L2 * .75); c = c * (Y / np.maximum(L, 1e-5))[..., None]
    g = c.mean(2, keepdims=True); c = np.clip(g + (c - g) * 1.12, 0, 1); s = np.where(c <= .0031308, c * 12.92, 1.055 * np.clip(c, 1e-7, None) ** (1 / 2.4) - .055); s = np.dstack([s, a]); s = cv2.resize(s, (w, h), interpolation=cv2.INTER_AREA); print(n, 'gain', round(float(k), 2)); return s
A = np.zeros((3032, 2048, 4), np.float32); A[..., 3] = 1
for i, n in enumerate(SHOPS): A[(i // 2) * 384:(i // 2 + 1) * 384, (i % 2) * 1024:(i % 2 + 1) * 1024] = load(n, 1024, 384, .36)
for i, n in enumerate(CARDS): y = 1536 + (i // 2) * 224; A[y:y + 224, (i % 2) * 1024:(i % 2 + 1) * 1024] = load(n, 1024, 224, .4, True)
for i, n in enumerate(ROOMS): y = 2432 + (i // 6) * 300; A[y:y + 300, (i % 6) * 340:(i % 6 + 1) * 340] = load(n, 340, 300, .3)
im = Image.fromarray((np.clip(A, 0, 1) * 255 + .5).astype(np.uint8)); T = f'{REPO}/public/assets/tex/rooms'; im.save(T + '.webp', quality=80, alpha_quality=85, method=6); im.resize((1024, 1516), Image.LANCZOS).save(T + '.small.webp', quality=78, alpha_quality=80, method=6)
bg = Image.new('RGBA', im.size, (120, 130, 140, 255)); bg.alpha_composite(im); bg.convert('RGB').resize((1024, 1516), Image.LANCZOS).save(SRC + '/../rooms_prev.jpg', quality=85); print(os.path.getsize(T + '.webp') // 1024, 'KB, small', os.path.getsize(T + '.small.webp') // 1024, 'KB')
