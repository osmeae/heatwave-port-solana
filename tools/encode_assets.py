#!/usr/bin/env python3
"""Makes the picture files the game loads smaller without a visible difference, and the small first versions of the big ones.
  python3 -I tools/encode_assets.py <old assets dir> <texture originals dir> <out assets dir> [tex] [models]
Old assets = the files of 22 Dec 2026 (git 0754494, public/assets). Originals = Poly Haven downloads (tools/ph_fetch.py), named <name>_<diff|nor|arm>.jpg.
Needs Pillow. Run `node tools/make_manifest.mjs` afterwards."""
import base64, io, json, os, sys
from PIL import Image

def webp(im, q, **k): b = io.BytesIO(); im.save(b, 'WEBP', quality=q, method=6, **k); return b.getvalue()
def fit(im, px):
    m = max(im.size); return im if m <= px else im.resize((round(im.size[0] * px / m), round(im.size[1] * px / m)), Image.LANCZOS)

# ---------------- streets, walls, ground: name -> (full size, quality of colour / normals / roughness, kinds that get a small first version)
TEX = {
  'asphalt_01': (2048, 72, 78, 58, 'diff nor arm'), 'concrete_pavement': (2048, 70, 78, 70, 'diff nor'), 'white_stucco': (2048, 80, 84, 60, 'diff nor'), 'aerial_beach_01': (2048, 80, 74, 60, 'nor'),
  'palm_tree_bark': (2048, 66, 82, 72, 'diff'), 'terrazzo_tiles': (1024, 72, 80, 72, 'diff'), 'grass_path_2': (1024, 74, 80, 72, 'diff'), 'herringbone_pavement_02': (1024, 76, 82, 76, ''),
  'smooth_concrete_floor': (1024, 78, 84, 78, 'diff'), 'damp_beach_sand_02': (1024, 78, 84, 78, ''), 'brown_planks_05': (1024, 80, 84, 80, ''), 'bitumen': (1024, 80, 86, 80, ''), 'clay_roof_tiles': (1024, 78, 84, 80, ''),
  'corrugated_iron': (1024, 78, 84, 80, ''), 'concrete_floor_worn_001': (1024, 80, 84, 80, ''), 'concrete_wall_008': (1024, 80, 86, 80, ''), 'red_brick_03': (1024, 76, 84, 80, 'diff'),
  'asphalt_02': (1024, 74, 78, 58, ''), 'container_side': (1024, 80, 86, 80, ''),
}
WALLS = {'white_stucco', 'red_brick_03', 'concrete_wall_008'}  # the facade shader uses no roughness picture

def textures(src, out):
    os.makedirs(out, exist_ok=True); tot = small = 0
    for f in os.listdir(out): os.remove(os.path.join(out, f))
    for n, (full, qd, qn, qa, first) in TEX.items():
        for kind, q, px in (('diff', qd, full), ('nor', qn, max(512, full // 2)), ('arm', qa, max(512, full // 2))):
            if kind == 'arm' and n in WALLS: continue
            im = Image.open(f'{src}/{n}_{kind}.jpg').convert('RGB'); b = webp(fit(im, px), q); open(f'{out}/{n}_{kind}.webp', 'wb').write(b); tot += len(b); line = f'{n}_{kind} {px} {len(b)//1024}K'
            if kind in first: s = webp(fit(im, px // 2), 72 if kind == 'diff' else 80 if kind == 'nor' else 60); open(f'{out}/{n}_{kind}.small.webp', 'wb').write(s); small += len(s); line += f' + first {px//2} {len(s)//1024}K'
            print(line, end=' | ', flush=True)
    print(f'\ntextures {tot/1e6:.2f} MB, first versions {small/1e6:.2f} MB')

# ---------------- models: pictures inside the .gltf.json files
AVATARS = ('Male_Adult_04', 'Female_Adult_12')  # the player: 1024 px inside the model, 2048 px as files of their own that follow after the start
SMALL_PROPS = ('fire_hydrant', 'metal_trash_can', 'exterior_aircon_unit', 'outdoor_table', 'plastic_mono', 'lifebuoy', 'wooden_crate', 'Barrel', 'cardboard', 'water_manhole', 'utility_box', 'wooden_picnic', 'potted_plant', 'concrete_road')
def rule(model, name):
    """longest side and quality for one picture"""
    n = name.lower(); nor, rough = 'nor' in n, ('rough' in n or '_arm' in n); alpha = 'opacity' in n
    if model in AVATARS: return (1024, 82) if not rough else (512, 80)
    if '_Male_' in model or '_Female_' in model or model.startswith(('Male_', 'Female_')):
        gear = any(k in n for k in ('helmet', 'equipment', 'pistol', 'shotgun', 'machinegun'))
        if rough: return 512 if not gear else 256, 78
        if nor: return 512, 84
        return (512 if gear else 1024), 76
    if model == 'service_pistol': return 512, 80
    if model == 'shrub_03': return (1024, 74) if not (nor or rough) else (512, 74)
    if model == 'covered_car': return (1024, 74) if not (nor or rough) else (512, 74)
    if model.startswith(SMALL_PROPS): return (256, 80) if rough else (512, 74)
    return (512, 76)

def models(old, out):
    a0 = a1 = extra = 0
    for d in ('chars', 'props'):
        os.makedirs(f'{out}/{d}', exist_ok=True)
        for f in sorted(os.listdir(f'{old}/{d}')):
            if not f.endswith('.gltf.json') or f.startswith('anims'): continue
            model = f[:-10]; j = json.load(open(f'{old}/{d}/{f}')); raw = base64.b64decode(j['buffers'][0]['uri'].split(',', 1)[1]); views = j['bufferViews']; pics = {im['bufferView']: im for im in j.get('images', [])}; buf = bytearray(); a0 += os.path.getsize(f'{old}/{d}/{f}')
            for i, v in enumerate(views):
                ext = (v.get('extensions') or {}).get('EXT_meshopt_compression'); s = ext if ext else v
                if not ext and v.get('buffer', 0) != 0: continue
                o = s.get('byteOffset', 0); data = raw[o:o + s['byteLength']]
                if i in pics:
                    im = Image.open(io.BytesIO(data)); im.load(); name = pics[i].get('name', ''); px, q = rule(model, name); has = im.mode in ('RGBA', 'LA', 'P') and im.convert('RGBA').getextrema()[3][0] < 255; im = im.convert('RGBA' if has else 'RGB'); k = {'alpha_quality': 72} if has else {}
                    if model in AVATARS and max(im.size) > 1024: b = webp(im, 80, **k); open(f'{out}/{d}/{model}.{name.split(".")[0]}.webp', 'wb').write(b); extra += len(b)
                    b = webp(fit(im, px), q, **k)
                    if len(b) < len(data): data = b; pics[i]['mimeType'] = 'image/webp'
                while len(buf) % 4: buf.append(0)
                s['byteOffset'] = len(buf); s['byteLength'] = len(data); buf += data
            j['buffers'][0]['byteLength'] = len(buf); j['buffers'][0]['uri'] = 'data:application/octet-stream;base64,' + base64.b64encode(bytes(buf)).decode()
            open(f'{out}/{d}/{f}', 'w').write(json.dumps(j, separators=(',', ':'))); z = os.path.getsize(f'{out}/{d}/{f}'); a1 += z; print(f'{model} {os.path.getsize(f"{old}/{d}/{f}")//1024}>{z//1024}K', end=' | ', flush=True)
    print(f'\nmodels {a0/1e6:.2f} -> {a1/1e6:.2f} MB, sharp player pictures {extra/1e6:.2f} MB')

old, src, out = sys.argv[1:4]; what = sys.argv[4:] or ['tex', 'models']
if 'tex' in what: textures(src, f'{out}/tex')
if 'models' in what: models(old, out)
