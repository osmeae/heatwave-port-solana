#!/usr/bin/env python3
"""Makes the skies for phones: public/assets/sky/NAME.small.jpg, 2048x1024, from the full ones (4096x2048).
A phone would show them in this size anyway, but would have to unpack the full one first: 33 MB each, up to four at a time while the game starts.
usage: sky_small.py REPO"""
import glob, os, sys
from PIL import Image
for f in sorted(glob.glob(sys.argv[1] + '/public/assets/sky/*.jpg')):
    if f.endswith('.small.jpg'): continue
    o = f[:-4] + '.small.jpg'; Image.open(f).convert('RGB').resize((2048, 1024), Image.LANCZOS).save(o, quality=88, subsampling=0, progressive=False)
    print(os.path.basename(o), os.path.getsize(o) // 1024, 'KB, full', os.path.getsize(f) // 1024, 'KB')
