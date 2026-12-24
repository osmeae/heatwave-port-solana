#!/usr/bin/env python3
"""Packs two sand scans (Poly Haven, CC0) into one picture each: red/green = normal, blue = light rims and dark hollows (mean 0.5).
  sand.jpg    aerial_sand, 15 m: tyre tracks and footprints seen from above      prints.jpg  park_sand, 2 m: single footprints
  python3 tools/art/make_sand.py FOLDER_WITH_SCANS public/assets/misc"""
import sys
import numpy as np
from PIL import Image
src, out = sys.argv[1], sys.argv[2]
def load(p, n): return np.asarray(Image.open(p).convert('RGB').resize((n, n), Image.LANCZOS)).astype(np.float32) / 255
def pack(name, n, amp, q, to):
    nor, dif = load(f'{src}/{name}_nor_1k.jpg', n), load(f'{src}/{name}_diff_1k.jpg', n); l = dif @ np.array([0.3, 0.6, 0.1], np.float32)
    F = np.fft.fft2(l); k = np.fft.fftfreq(n, 1 / n); K = np.hypot(*np.meshgrid(k, k)); low = np.fft.ifft2(F * np.exp(-(K / 3) ** 2)).real; l = l / low  # no big light and dark fields: they would repeat
    nx, ny = nor[..., 0] * 2 - 1, 1 - nor[..., 1] * 2; KX, KY = np.meshgrid(k, k); H = (-1j * KX * np.fft.fft2(-nx) - 1j * KY * np.fft.fft2(-ny)) / np.maximum(K ** 2, 1); h = np.fft.ifft2(H * (1 - np.exp(-(K / 14) ** 2)) * np.exp(-(K / 170) ** 2)).real; h /= h.std()  # height from the slopes, small shapes only
    l = np.clip(0.5 + (l - 1) * amp + 0.15 * np.tanh(h * 0.8), 0, 1); a = np.stack([nor[..., 0], nor[..., 1], l], -1); Image.fromarray((a * 255 + 0.5).astype(np.uint8)).save(f'{out}/{to}', quality=q, subsampling=0); print(to, l.std())
pack('aerial_sand', 1024, 1.6, 82, 'sand.jpg'); pack('park_sand', 640, 2.2, 82, 'prints.jpg')
