#!/usr/bin/env python3
"""Makes the files that only phones load, so that they fetch what they show and nothing else:
  props/X.small.gltf.json, chars/X.small.gltf.json   the same shapes, without the surface pictures a phone throws away (hwStrip in src/core/device.js) and with
                                                     the colour pictures in the size it uses (hwGZ there: people 512, the two one can play 768, things 512)
  misc/X.small.jpg                                   sand, lawn, prints, sea in the size of hwRZ
  tex/X.small.webp                                   leaves again, packed tighter
usage: phone_files.py REPO   (then: node tools/make_manifest.mjs, because new pictures need their average colour)"""
import base64, glob, io, json, os, re, sys
from PIL import Image
R = sys.argv[1] + '/public/assets/'; HEROES = ('Male_Adult_04', 'Female_Adult_12'); total = [0, 0]
# parts of a model the game never shows (PROP_DEFS in src/world/props.js, Weapons in src/game/weapons.js): only these stay
PARTS = {'service_pistol': r'^service_pistol_(pistol_a|slide_a|hammer_a|magazine_loaded)$', 'wooden_crate_01': r'^wooden_crate_01$', 'exterior_aircon_unit': r'^exterior_aircon_unit$', 'fire_hydrant': r'^fire_hydrant(_cap_0[1-3])?$'}

def only(j, want):
    up = {c: i for i, n in enumerate(j['nodes']) for c in n.get('children', [])}
    for i, n in enumerate(j['nodes']):
        if 'mesh' in n and not re.match(want, n.get('name', '')) and not (i in up and re.match(want, j['nodes'][up[i]].get('name', ''))): del n['mesh']
    def pack(kind, used): # keeps what is used, in the old order; returns old number -> new number
        m = {o: i for i, o in enumerate(sorted(used))}; j[kind] = [j[kind][o] for o in sorted(used)]; return m
    m = pack('meshes', {n['mesh'] for n in j['nodes'] if 'mesh' in n})
    for n in j['nodes']:
        if 'mesh' in n: n['mesh'] = m[n['mesh']]
    P = [p for x in j['meshes'] for p in x['primitives']]; m = pack('materials', {p['material'] for p in P}); a = pack('accessors', {v for p in P for v in [p['indices'], *p['attributes'].values()]} | {s['inverseBindMatrices'] for s in j.get('skins', []) if 'inverseBindMatrices' in s})
    for p in P: p['material'] = m[p['material']]; p['indices'] = a[p['indices']]; p['attributes'] = {k: a[v] for k, v in p['attributes'].items()}

def webp(im, q, aq=70):
    b = io.BytesIO(); im.save(b, 'WEBP', quality=q, method=6, **({'alpha_quality': aq, 'exact': False} if im.mode == 'RGBA' else {})); return b.getvalue()

def model(f, person):
    j = json.load(open(f)); old = base64.b64decode(j['buffers'][0]['uri'].split(',', 1)[1]); name = os.path.basename(f)[:-10]; hero = name in HEROES; V = j['bufferViews']; T = j.get('textures', []); I = j.get('images', [])
    if name in PARTS: only(j, PARTS[name])
    for m in j.get('materials', []): # what hwStrip does while loading
        p = m.setdefault('pbrMetallicRoughness', {}); m.pop('occlusionTexture', None)
        if not hero: m.pop('normalTexture', None)
        if p.pop('metallicRoughnessTexture', None): p['metallicFactor'] = min(p.get('metallicFactor', 1), 0.3); p['roughnessFactor'] = p.get('roughnessFactor', 1) * 0.8
    used = {}; keep = lambda t: used.setdefault(t['index'], len(used))
    for m in j.get('materials', []):
        for h in (m, m['pbrMetallicRoughness']):
            for k in ('normalTexture', 'emissiveTexture', 'baseColorTexture'):
                if k in h: h[k]['index'] = keep(h[k])
    order = sorted(used, key=used.get); pics = []; j['textures'] = []; j['images'] = []
    for i in order:
        t = T[i]; im = I[t['extensions']['EXT_texture_webp']['source']]; v = V[im['bufferView']]; d = old[v.get('byteOffset', 0):v.get('byteOffset', 0) + v['byteLength']]; P = Image.open(io.BytesIO(d)); P.load(); bump = 'nor' in im['name'].lower()
        size = 768 if hero else 512; w = min(P.size[0], size); alpha = P.mode == 'RGBA' and P.getextrema()[3][0] < 255
        q = (P if alpha else P.convert('RGB')); q = q.resize((w, round(P.size[1] * w / P.size[0])), Image.LANCZOS) if w < P.size[0] else q; n = webp(q, 86 if hero else 80 if person else 78); d = n if w < P.size[0] or len(n) < len(d) * 0.8 else d
        t = json.loads(json.dumps(t)); t['extensions']['EXT_texture_webp']['source'] = len(j['images']); j['textures'].append(t); j['images'].append({**im, 'bufferView': ('pic', len(pics))}); pics.append(d); del bump
    # pack the one buffer again: pictures first, then everything the shapes need
    out = bytearray(); views = []; place = {}
    def put(b):
        while len(out) % 4: out.append(0)
        o = len(out); out.extend(b); return o
    for d in pics: views.append({'buffer': 0, 'byteOffset': put(d), 'byteLength': len(d)})
    gone = {im['bufferView'] for im in I}
    live = {a['bufferView'] for a in j['accessors']}
    for i, v in enumerate(V):
        if i in gone or i not in live: continue
        v = json.loads(json.dumps(v)); e = v.get('extensions', {}).get('EXT_meshopt_compression'); s = e or v
        assert s['buffer'] == 0; o = s.get('byteOffset', 0); s['byteOffset'] = put(old[o:o + s['byteLength']]); place[i] = len(views); views.append(v)
    for a in j['accessors']: a['bufferView'] = place[a['bufferView']]
    for im in j['images']: im['bufferView'] = im['bufferView'][1]
    for s in j.get('skins', []): assert 'inverseBindMatrices' not in s or s['inverseBindMatrices'] < len(j['accessors'])
    j['bufferViews'] = views; j['buffers'][0] = {'byteLength': len(out), 'uri': 'data:application/octet-stream;base64,' + base64.b64encode(bytes(out)).decode()}
    o = f[:-10] + '.small.gltf.json'; open(o, 'w').write(json.dumps(j, separators=(',', ':'))); total[0] += len(old); total[1] += len(out); print(f'{name:28} {len(old) // 1000:4} -> {len(out) // 1000:4} KB')

for kind in ('props', 'chars'):
    for f in sorted(glob.glob(R + kind + '/*.gltf.json')):
        if not f.endswith('.small.gltf.json'): model(f, kind == 'chars')
print('models', total[0] // 1000, '->', total[1] // 1000, 'KB')
for n, w, q in (('sand', 896, 72), ('lawn', 512, 82), ('prints', 512, 80), ('sea', 512, 82)): # numbers in the channels, not colours: no colour subsampling
    f = R + f'misc/{n}.jpg'; o = R + f'misc/{n}.small.jpg'; im = Image.open(f).convert('RGB'); im = im.resize((w, w), Image.LANCZOS) if im.size[0] != w else im; im.save(o, quality=q, subsampling=0, optimize=True); print(n, os.path.getsize(f) // 1000, '->', os.path.getsize(o) // 1000, 'KB')
