#!/usr/bin/env python3
"""Draws whole plants with a small software renderer (no graphics card needed).
  python3 tools/art/make_impostors.py preview SHAPES ATLAS.png OUT.jpg coco1:0 oak:0 …     lit pictures of single plants, to judge their shape (:level)
  python3 tools/art/make_impostors.py bake SHAPES ATLAS.png OUT.webp                        adds the far pictures to the atlas, writes src/world/leaf-far.js"""
import json, os, sys
import cv2
import numpy as np
def shape(d, name):
    f = lambda e, t, n: np.fromfile(f'{d}/{name}.{e}', t).reshape(-1, n); return f('p', np.float32, 3), f('n', np.float32, 3), f('uv', np.float32, 2), f('leaf', np.float32, 4), f('i', np.uint32, 3)
def draw(P, N, UV, LF, I, tex, W, H, project, light=None, cut=128, view=None):
    """project: points -> (x, y, depth) in pixels. Returns colour (linear) and coverage. light: None = plain colour times shade"""
    S = tex.shape[0]; X = project(P); zb = np.full((H, W), 1e9, np.float32); C = np.zeros((H, W, 3), np.float32); A = np.zeros((H, W), bool)
    for a, b, c in I:
        q = X[[a, b, c]]; x0, y0 = np.floor(q[:, :2].min(0)).astype(int); x1, y1 = np.ceil(q[:, :2].max(0)).astype(int) + 1; x0, y0, x1, y1 = max(x0, 0), max(y0, 0), min(x1, W), min(y1, H)
        if x1 <= x0 or y1 <= y0: continue
        d = (q[1, 0] - q[0, 0]) * (q[2, 1] - q[0, 1]) - (q[2, 0] - q[0, 0]) * (q[1, 1] - q[0, 1])
        if abs(d) < 1e-6: continue
        yy, xx = np.mgrid[y0:y1, x0:x1]; px, py = xx + 0.5, yy + 0.5; u = ((px - q[0, 0]) * (q[2, 1] - q[0, 1]) - (q[2, 0] - q[0, 0]) * (py - q[0, 1])) / d; v = ((q[1, 0] - q[0, 0]) * (py - q[0, 1]) - (px - q[0, 0]) * (q[1, 1] - q[0, 1])) / d; w = 1 - u - v; m = (u >= -1e-4) & (v >= -1e-4) & (w >= -1e-4)
        if not m.any(): continue
        z = w * q[0, 2] + u * q[1, 2] + v * q[2, 2]; m &= z < zb[y0:y1, x0:x1]
        if not m.any(): continue
        U, V, K = u[m], v[m], w[m]; t = K[:, None] * UV[a] + U[:, None] * UV[b] + V[:, None] * UV[c]; tx = np.clip((t[:, 0] * S).astype(int), 0, S - 1); ty = np.clip(((1 - t[:, 1]) * S).astype(int), 0, S - 1); s = tex[ty, tx]; ok = s[:, 3] >= cut
        if not ok.any(): continue
        l = K[:, None] * LF[a] + U[:, None] * LF[b] + V[:, None] * LF[c]; col = (s[:, 2::-1] / 255.0) ** 2.2 * l[:, :1]
        if light is not None:
            n = K[:, None] * N[a] + U[:, None] * N[b] + V[:, None] * N[c]; n /= np.linalg.norm(n, axis=1, keepdims=True); nl = n @ light; leaf = l[:, 3:]; col = col * (np.clip(nl * 0.8 + 0.2, 0, 1) * 3.0 + 0.62 + 0.35 * n[:, 1])[:, None] + leaf * col * np.array([1.5, 1.7, 0.6]) * np.clip(-nl * 0.7 + 0.3, 0, 1)[:, None] * 1.5
        yy, xx = yy[m][ok], xx[m][ok]; zb[yy, xx] = z[m][ok]; C[yy, xx] = col[ok]; A[yy, xx] = True
    return C, A
def camera(eye, at, fov, W, H):
    e, t = np.array(eye, float), np.array(at, float); f = t - e; f /= np.linalg.norm(f); r = np.cross(f, [0, 1, 0]); r /= np.linalg.norm(r); u = np.cross(r, f); k = H / 2 / np.tan(np.radians(fov) / 2)
    def g(P): d = P - e; z = np.maximum(d @ f, 0.05); return np.stack([W / 2 + d @ r / z * k, H / 2 - d @ u / z * k, z], 1).astype(np.float32)
    return g
if sys.argv[1] == 'preview':
    d, tex, out = sys.argv[2], cv2.imread(sys.argv[3], cv2.IMREAD_UNCHANGED), sys.argv[4]; ims = []; L = np.array([0.45, 0.72, 0.53]); L /= np.linalg.norm(L)
    for s in sys.argv[5:]:
        n, lod = s.split(':'); M = shape(d, f'{n}_{lod}'); hi = M[0].max(0); lo = M[0].min(0); size = max(hi[1], (hi[0] - lo[0]) * 0.9); W, H = 620, 700; C, A = draw(*M, tex, W * 2, H * 2, camera((size * 0.35, min(1.7, size * 0.6), size * 1.62), (0, size * 0.5, 0), 42, W * 2, H * 2), L)
        sky = np.array([0.36, 0.52, 0.72]) * np.linspace(0.8, 1.25, H * 2)[:, None, None]; im = np.where(A[..., None], C, sky); im = cv2.resize(im.astype(np.float32), (W, H), interpolation=cv2.INTER_AREA); im = np.clip(im / (0.35 + im) * 1.25, 0, 1) ** (1 / 2.2); im = (im * 255).astype(np.uint8)[..., ::-1].copy(); cv2.putText(im, s + f' {len(M[4])} tris', (8, 20), 0, 0.55, (0, 0, 0), 1, cv2.LINE_AA); ims.append(im)
    cols = min(4, len(ims)); rows = [np.hstack(ims[i:i + cols] + [np.zeros_like(ims[0])] * (cols - len(ims[i:i + cols]))) for i in range(0, len(ims), cols)]; cv2.imwrite(out, np.vstack(rows), [1, 88]); sys.exit()
d, atlas, out = sys.argv[2], cv2.imread(sys.argv[3], cv2.IMREAD_UNCHANGED), sys.argv[4]; lst = json.load(open(d + '/list.json')); base = atlas.copy(); SS = 6
SIDE = dict(coco1=(512, 1536, 128, 176), coco2=(640, 1536, 128, 176), royal=(768, 1536, 128, 176), sabal=(896, 1536, 128, 176), areca=(1024, 1536, 128, 176), almond=(1152, 1536, 128, 176), oak=(512, 1712, 208, 176), flame=(720, 1712, 208, 176)); TOP = {k: (512 + 96 * i, 1904, 96, 96) for i, k in enumerate(('coco1', 'coco2', 'royal', 'sabal', 'oak', 'almond', 'flame', 'areca'))}; recs = []
def place(C, A, r):
    x, y, w, h = r; a = cv2.resize(A.astype(np.float32), (w, h), interpolation=cv2.INTER_AREA); c = cv2.resize(C, (w, h), interpolation=cv2.INTER_AREA) / np.maximum(a, 1e-3)[..., None]; m = (a > 0.4).astype(np.float32); cs, ks, have, fill = c * m[..., None], m, m.copy(), c.copy()
    for s in (1, 2.5, 7, 20): b, k = cv2.GaussianBlur(cs, (0, 0), s), cv2.GaussianBlur(ks, (0, 0), s); g = (have < 0.5) & (k > 0.01); fill[g] = b[g] / k[g][:, None]; have[g] = 1
    fill[have < 0.5] = cs.sum((0, 1)) / max(ks.sum(), 1); base[y:y + h, x:x + w, :3] = np.clip(fill, 0, 1)[..., ::-1] ** (1 / 2.2) * 255; base[y:y + h, x:x + w, 3] = np.clip(a * 1.35, 0, 1) * 255
for k, v in sorted(lst.items(), key=lambda q: q[1]['pic']):
    if v['pic'] < 0: continue
    M = shape(d, f'{k}_0'); P = M[0]; x, y, w, h = SIDE[k]; top = P[:, 1].max() * 1.01; half = np.abs(P[:, [0, 2]]).max() * 1.02; W, H = w * SS, h * SS
    C, A = draw(*M, atlas, W, H, lambda p: np.stack([(p[:, 0] / half * 0.5 + 0.5) * W, (1 - p[:, 1] / top) * H, 100 - p[:, 2]], 1).astype(np.float32)); place(C, A, SIDE[k])
    tw = TOP[k][2] * SS; T, B = draw(*M, atlas, tw, tw, lambda p: np.stack([(p[:, 0] / half * 0.5 + 0.5) * tw, (p[:, 2] / half * 0.5 + 0.5) * tw, 100 - p[:, 1]], 1).astype(np.float32)); place(T, B, TOP[k])
    wide = P[np.hypot(P[:, 0], P[:, 2]) > half * 0.35]; crown = float(np.percentile(wide[:, 1], 4)); recs.append([k, [*SIDE[k]], [*TOP[k]], round(float(half), 2), round(float(top), 2), round(crown, 2), round(float(np.percentile(wide[:, 1], 70)), 2)]); print(k, recs[-1][3:], 'cover %.2f' % A.mean())
open(os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../src/world/leaf-far.js'), 'w').write('// Far pictures of the plants in tex/leaves.webp, written by tools/art/make_impostors.py: name, side view, view from above (pixels), half width, height, lower edge of the crown,\n// height at which the view from above lies (metres)\nexport const LEAF_FAR = [\n' + ''.join('  ' + json.dumps(r) + ',\n' for r in recs) + '];\n')
from PIL import Image
im = Image.fromarray(base[..., [2, 1, 0, 3]]); im.save(out, quality=80, alpha_quality=88, method=6, exact=True); im.resize((1024, 1024), Image.LANCZOS).save(out.replace('.webp', '.small.webp'), quality=78, alpha_quality=86, method=6, exact=True); print(os.path.getsize(out), os.path.getsize(out.replace('.webp', '.small.webp')))
