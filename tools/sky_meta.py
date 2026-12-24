#!/usr/bin/env python3
# Adds what the game needs to know about its sky pictures to public/assets/sky/sky_meta.json: `strip`, the colour just above the horizon in 64
# directions (haze takes it from there), and `mean`, the average light of the sky on flat ground. Run after adding or removing a picture:
#   python3 tools/sky_meta.py [other sky_meta.json with facts of new pictures, from the HDR tool]
import json, os, sys
import numpy as np
from PIL import Image
D = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../public/assets/sky'); P = D + '/sky_meta.json'; old = json.load(open(P)); out = {}
for f in sys.argv[1:]: old.update(json.load(open(f)))
for f in sorted(os.listdir(D)):
    if not f.endswith('.jpg'): continue
    m = old[f[:-4]]; a = np.asarray(Image.open(f'{D}/{f}').convert('RGB').resize((1024, 512), Image.BOX), np.float64) / 255; a = np.where(a <= .04045, a / 12.92, ((a + .055) / 1.055) ** 2.4) * m['scale']
    el = (np.arange(256, 0, -1) - .5) / 256 * 90; w = np.sin(np.radians(el)) * np.cos(np.radians(el)); mean = (a[:256] * w[:, None, None]).sum((0, 1)) / (w.sum() * 1024)
    band = a[:256][(el > .8) & (el < 4.5)].mean(0); k = np.ones(48) / 48; band = np.stack([np.convolve(np.r_[band[-24:, c], band[:, c], band[:23, c]], k, 'valid') for c in range(3)], 1); s = band.reshape(64, 16, 3).mean(1)
    out[f[:-4]] = dict(scale=round(m['scale'], 5), sun=m['sun'], sunDir=m['sunDir'], elevDeg=m['elevDeg'], azDeg=m['azDeg'], mean=[round(float(x), 5) for x in mean], strip=[round(float(x), 4) for x in s.reshape(-1)])
json.dump(out, open(P, 'w'), separators=(',', ':')); print(len(out), 'skies,', os.path.getsize(P), 'bytes')
