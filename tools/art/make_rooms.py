#!/usr/bin/env python3
"""Renders the rooms and shop interiors that are seen through the windows (Blender's Python module `bpy`, CPU).
Every room is a box seen through its missing front wall, from a camera that frames that opening exactly (linear .exr; pack_rooms.py sets the exposure and makes the atlas). The facade shader
(src/world/facade.js) turns the picture back into a box, so it moves correctly when you walk past ("interior mapping").
usage: python make_rooms.py WORKDIR OUTDIR [quality 0..1] [names…]     (WORKDIR: models/ tex/ from ph_models.py, ttf/ fonts)"""
import bpy, math, os, random, sys
from mathutils import Vector
WORK, OUT = sys.argv[1], sys.argv[2]; Q = float(sys.argv[3]) if len(sys.argv) > 3 else 1; ONLY = sys.argv[4:]
os.makedirs(OUT, exist_ok=True)
SHOP = dict(W=8.0, H=3.0, D=7.0, cam=9.0, px=(1024, 384)); ROOM = dict(W=3.4, H=3.0, D=4.5, cam=5.0, px=(340, 300)); CARD = dict(W=8.0, H=1.75, D=1.2, cam=6.5, px=(1024, 224))
R = random.Random(7)

def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True); s = bpy.context.scene; s.render.engine = 'CYCLES'; s.cycles.device = 'CPU'; s.cycles.samples = max(8, int(150 * Q)); s.cycles.sample_clamp_indirect = 6; s.cycles.use_adaptive_sampling = True; s.cycles.adaptive_threshold = 0.04 if Q > .5 else 0.1
    s.cycles.use_denoising = True; s.cycles.denoiser = 'OPENIMAGEDENOISE'; s.cycles.max_bounces = 6; s.cycles.diffuse_bounces = 4; s.cycles.caustics_reflective = s.cycles.caustics_refractive = False; s.render.threads_mode = 'FIXED'; s.render.threads = 2
    s.view_settings.view_transform = 'Standard'; s.view_settings.look = 'None'; w = bpy.data.worlds.new('w'); s.world = w; w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (.55, .62, .72, 1); w.node_tree.nodes['Background'].inputs[1].default_value = .12
    MATS.clear(); LIB.clear(); return s
MATS, LIB = {}, {}
def mat(c=(.8, .8, .8), rough=.7, metal=0, emit=0, tex=None, scale=1.0, tint=None):
    k = (tuple(c) if c else None, rough, metal, emit, tex, scale, tint)
    if k in MATS: return MATS[k]
    m = bpy.data.materials.new('m'); m.use_nodes = True; n = m.node_tree.nodes; b = n['Principled BSDF']; b.inputs['Roughness'].default_value = rough; b.inputs['Metallic'].default_value = metal
    if c: b.inputs['Base Color'].default_value = (*c, 1)
    if tex:
        t = n.new('ShaderNodeTexImage'); t.image = bpy.data.images.load(tex if '/' in tex else f'{WORK}/tex/{tex}.jpg', check_existing=True); t.projection = 'BOX' if '/' not in tex else 'FLAT'
        co = n.new('ShaderNodeTexCoord'); mp = n.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value = (1 / scale,) * 3; L = m.node_tree.links
        if '/' in tex: L.new(co.outputs['UV'], t.inputs['Vector'])
        else: L.new(co.outputs['Object'], mp.inputs['Vector']); L.new(mp.outputs['Vector'], t.inputs['Vector'])
        out = t.outputs['Color']
        if tint: x = n.new('ShaderNodeMix'); x.data_type = 'RGBA'; x.blend_type = 'MULTIPLY'; x.inputs['Factor'].default_value = 1; L.new(out, x.inputs['A']); x.inputs['B'].default_value = (*tint, 1); out = x.outputs['Result']
        L.new(out, b.inputs['Base Color'])
        if emit: L.new(out, b.inputs['Emission Color']); b.inputs['Emission Strength'].default_value = emit
    elif emit: b.inputs['Emission Color'].default_value = (*c, 1); b.inputs['Emission Strength'].default_value = emit
    MATS[k] = m; return m
def mesh(verts, faces, m, uv=None, smooth=False):
    me = bpy.data.meshes.new('b'); me.from_pydata(verts, [], faces); me.materials.append(m); o = bpy.data.objects.new('b', me); bpy.context.scene.collection.objects.link(o)
    if uv: l = me.uv_layers.new(); [setattr(l.data[i], 'uv', uv[i]) for i in range(len(uv))]
    if smooth: me.polygons.foreach_set('use_smooth', [True] * len(me.polygons))
    return o
def box(x0, y0, z0, x1, y1, z1, m, bevel=0):
    v = [(x, y, z) for z in (z0, z1) for y in (y0, y1) for x in (x0, x1)]; o = mesh(v, [(0, 2, 3, 1), (4, 5, 7, 6), (0, 1, 5, 4), (2, 6, 7, 3), (0, 4, 6, 2), (1, 3, 7, 5)], m)
    if bevel: b = o.modifiers.new('b', 'BEVEL'); b.width = bevel; b.segments = 2
    return o
def quad(a, b, c, d, m): return mesh([a, b, c, d], [(0, 1, 2, 3)], m, [(0, 0), (1, 0), (1, 1), (0, 1)])
def cyl(x, y, z0, z1, r, m, r2=None, n=20):
    r2 = r if r2 is None else r2; v = [(x + math.cos(i / n * 6.2832) * r, y + math.sin(i / n * 6.2832) * r, z0) for i in range(n)] + [(x + math.cos(i / n * 6.2832) * r2, y + math.sin(i / n * 6.2832) * r2, z1) for i in range(n)]
    return mesh(v, [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)] + [tuple(range(n))[::-1], tuple(range(n, 2 * n))], m, smooth=False)
def ball(x, y, z, r, m, sz=1): bpy.ops.mesh.primitive_uv_sphere_add(segments=20, ring_count=12, radius=r, location=(x, y, z)); o = bpy.context.object; o.scale.z = sz; o.data.materials.append(m); bpy.ops.object.shade_smooth(); return o
def light(x, y, z, sx, sy, w, c=(1, .93, .82), rot=(0, 0, 0)):
    l = bpy.data.lights.new('l', 'AREA'); l.shape = 'RECTANGLE'; l.size = sx; l.size_y = sy; l.energy = w; l.color = c; o = bpy.data.objects.new('l', l); o.location = (x, y, z); o.rotation_euler = rot; o.visible_camera = False; bpy.context.scene.collection.objects.link(o)
def bulb(x, y, z, w, c=(1, .78, .5), r=.05):
    l = bpy.data.lights.new('p', 'POINT'); l.energy = w; l.color = c; l.shadow_soft_size = r; o = bpy.data.objects.new('p', l); o.location = (x, y, z); o.visible_camera = False; bpy.context.scene.collection.objects.link(o)
def lib(name):
    if name in LIB: return LIB[name]
    before = set(bpy.data.objects); bpy.ops.import_scene.gltf(filepath=f'{WORK}/models/{name}/{name}.gltf'); new = [o for o in bpy.data.objects if o not in before]; bpy.context.view_layer.update()
    parts = []
    for o in sorted((o for o in new if o.type == 'MESH'), key=lambda o: o.name): me = o.data.copy(); me.transform(o.matrix_world); parts.append(me)
    for o in new: bpy.data.objects.remove(o)
    LIB[name] = parts; return parts
def put(name, x, y, z=0, rot=0, h=None, s=1.0, sub=None, w=None, lay=None):
    """one Poly Haven model standing at (x, y, z); h/w = wanted height/width; sub = only this part of a set"""
    P = lib(name); P = P if sub is None else [P[sub % len(P)]]; c = [v.co for me in P for v in me.vertices]; lo = Vector((min(v.x for v in c), min(v.y for v in c), min(v.z for v in c))); hi = Vector((max(v.x for v in c), max(v.y for v in c), max(v.z for v in c)))
    if h: s = h / (hi.z - lo.z)
    if w: s = w / max(hi.x - lo.x, hi.y - lo.y)
    piv = bpy.data.objects.new('e', None); piv.location = (x, y, z); piv.rotation_euler = (lay or 0, 0, math.radians(rot)); piv.scale = (s,) * 3; bpy.context.scene.collection.objects.link(piv)
    for me in P: o = bpy.data.objects.new('o', me); o.parent = piv; o.location = (-(lo.x + hi.x) / 2, -(lo.y + hi.y) / 2, -lo.z); bpy.context.scene.collection.objects.link(o)
    return (hi - lo) * s
def pick(*a): return R.choice(a)
BRIGHT = [(.75, .08, .06), (.05, .22, .55), (.9, .55, .05), (.06, .4, .2), (.85, .82, .75), (.5, .1, .35), (.05, .45, .5), (.9, .35, .1), (.12, .12, .14)]
def goods(x0, x1, y, z, h, dep=.22, cols=BRIGHT, fill=.96, kinds=('box',)):
    """a shelf row full of packs, cans and bottles"""
    x = x0
    while x < x1 - .05:
        k = pick(*kinds); c = pick(*cols); c = tuple(min(1, max(0, v * R.uniform(.8, 1.25))) for v in c); n = R.randint(2, 5); w = R.uniform(.06, .13); hh = h * R.uniform(.5, .95)
        for _ in range(n):
            if x + w > x1: break
            if R.random() < fill:
                if k == 'box': box(x, y, z, x + w * .94, y + dep, z + hh, mat(c, .45)); quad((x + w * .12, y - .002, z + hh * .3), (x + w * .8, y - .002, z + hh * .3), (x + w * .8, y - .002, z + hh * .75), (x + w * .12, y - .002, z + hh * .75), mat(tuple(1 - v * .6 for v in c), .4))
                else: r = min(w * .45, .045); cyl(x + w / 2, y + .06, z, z + hh * (.62 if k == 'bottle' else .7), r, mat(c, .15 if k == 'bottle' else .4), n=12); (k == 'bottle') and cyl(x + w / 2, y + .06, z + hh * .62, z + hh * .95, r * .8, mat(c, .15), r * .3, 12)
            x += w
        x += R.uniform(0, .02)
def shelf(x0, x1, y, zs, m, dep=.3, back=True, **k):
    top = max(zs) + .42
    for z in zs: box(x0, y, z - .025, x1, y + dep, z, m); goods(x0 + .04, x1 - .04, y + .03, z, .34, **k)
    for x in (x0 - .02, x1): box(x, y, 0, x + .02, y + dep, top, m)
    if back: box(x0, y + dep, 0, x1, y + dep + .02, top, m)
def shell(D, wall, floor, ceil=(.86, .86, .84), back=None, side=None, skirting=(.75, .73, .7)):
    W, H, dp = D['W'] / 2, D['H'], D['D']; t = .1
    box(-W - t, -.0, -t, W + t, dp, 0, floor); box(-W - t, 0, H, W + t, dp, H + t, mat(ceil, .9)); box(-W - t, dp, -t, W + t, dp + t, H + t, back or wall); box(-W - t, 0, -t, -W, dp, H + t, side or wall); box(W, 0, -t, W + t, dp, H + t, side or wall)
    if skirting: s = mat(skirting, .6); box(-W, dp - .02, 0, W, dp, .1, s); box(-W, 0, 0, -W + .02, dp, .1, s); box(W - .02, 0, 0, W, dp, .1, s)
    light(0, .02, H * .55, D['W'] * .96, H * .8, D['W'] * 11, (.82, .9, 1), (math.radians(-90), 0, 0)) # daylight from the street
def picture(x, y, z, w, h, tex, axis='y', frame=(.12, .1, .08)):
    m = mat(None, .6, tex=tex); f = mat(frame, .5)
    if axis == 'y': box(x - w / 2 - .03, y, z - h / 2 - .03, x + w / 2 + .03, y + .03, z + h / 2 + .03, f); quad((x - w / 2, y - .003, z - h / 2), (x + w / 2, y - .003, z - h / 2), (x + w / 2, y - .003, z + h / 2), (x - w / 2, y - .003, z + h / 2), m)
    else: s = 1 if axis == '-x' else -1; box(min(x, x + s * .03), y - w / 2 - .03, z - h / 2 - .03, max(x, x + s * .03), y + w / 2 + .03, z + h / 2 + .03, f); X = x + s * .034; a, b = (y - w / 2, y + w / 2) if s > 0 else (y + w / 2, y - w / 2); quad((X, a, z - h / 2), (X, b, z - h / 2), (X, b, z + h / 2), (X, a, z + h / 2), m)
def art(): # flat pictures (menus, posters) drawn with the sign fonts, once
    from PIL import Image, ImageDraw, ImageFont, ImageFilter
    A = f'{WORK}/art'; os.makedirs(A, exist_ok=True); F = lambda n, s: ImageFont.truetype(f'{WORK}/ttf/{n}.ttf', s); r = random.Random(3)
    def menu(n, title, items, bg, fg, ac):
        im = Image.new('RGB', (400, 520), bg); d = ImageDraw.Draw(im); f = F('lobster-400', 64); d.text((200, 48), title, font=f, fill=ac, anchor='mm')
        for i, (a, b) in enumerate(items): y = 120 + i * 52; g = F('barlow-condensed-700', 38); d.text((26, y), a, font=g, fill=fg); d.text((374, y), b, font=g, fill=ac, anchor='ra'); d.line((26, y + 46, 374, y + 46), fill=ac, width=1)
        im.save(f'{A}/{n}.png')
    menu('menu1', 'Café', [('COLADA', '2.50'), ('CORTADITO', '2.25'), ('CAFE CON LECHE', '3.75'), ('PASTELITO', '2.00'), ('CROQUETA', '1.75'), ('TOSTADA', '3.00'), ('JUGO MANGO', '4.50')], (24, 30, 28), (238, 232, 215), (240, 190, 80))
    menu('menu2', 'Lunch', [('ROPA VIEJA', '12.5'), ('MEDIA NOCHE', '9.00'), ('ARROZ + POLLO', '10.5'), ('TACOS x3', '8.50'), ('PIZZA SLICE', '4.00'), ('CEVICHE', '13.0'), ('FLAN', '4.50')], (118, 24, 24), (250, 240, 220), (255, 214, 120))
    for i, (a, b, c, t, u) in enumerate([((245, 96, 80), (255, 190, 90), (40, 20, 60), 'SOL', 'SUMMER SALE'), ((20, 120, 130), (120, 220, 205), (255, 250, 230), 'MAR', 'OPEN LATE'), ((40, 30, 80), (220, 60, 130), (255, 230, 120), 'NOCHE', 'LIVE MUSIC FRI'), ((245, 235, 215), (235, 120, 80), (30, 60, 80), 'NEW', 'JUST ARRIVED'), ((30, 70, 50), (150, 190, 90), (250, 245, 220), 'VERDE', 'FRESH EVERY DAY'), ((235, 235, 238), (150, 180, 210), (200, 30, 40), '-30%', 'THIS WEEK ONLY')]):
        im = Image.new('RGB', (300, 420)); d = ImageDraw.Draw(im)
        for y in range(420): k = y / 420; d.line((0, y, 300, y), fill=tuple(int(p + (q - p) * k) for p, q in zip(a, b)))
        for _ in range(5): x, y, s = r.randint(0, 300), r.randint(150, 420), r.randint(40, 120); d.ellipse((x - s, y - s, x + s, y + s), fill=tuple(int(v * r.uniform(.7, 1.1)) if v * 1.1 < 255 else v for v in r.choice([a, b])))
        im = im.filter(ImageFilter.GaussianBlur(1)); d = ImageDraw.Draw(im); fs = int(92 * min(1, 250 / d.textlength(t, font=F('shrikhand-400', 92)))); d.text((150, 90), t, font=F('shrikhand-400', fs), fill=c, anchor='mm'); d.text((150, 380), u, font=F('bebas-neue-400', 40), fill=c, anchor='mm'); im.save(f'{A}/poster{i}.png')
A = f'{WORK}/art/'
def person_form(x, y, h, shirt, legs, dress=None, skin=(.82, .76, .7), turn=0, hat=False, pose=0):
    """a shop window mannequin: a smooth figure from a skinned skeleton, clothes as slightly bigger skins"""
    s = h / 1.8; c, d = math.cos(turn), math.sin(turn); J = dict(hd=(0, 0, 1.68), nk=(0, 0, 1.5), ch=(0, 0, 1.32), wa=(0, 0, 1.08), hp=(0, 0, .95), kl=(-.1, -.02, .5), kr=(.1, .02 - .08 * pose, .5), al=(-.1, .02, .05), ar=(.12, .04, .05), sl=(-.19, 0, 1.42), sr=(.19, 0, 1.42), el=(-.27, .02, 1.15), er=(.29, -.05 * pose, 1.15), hl=(-.26, -.06, .9), hr=(.3 - .1 * pose, -.12, .93 + .1 * pose))
    def skin_mesh(E, rad, m):
        ids = sorted({k for e in E for k in e}); v = [((J[k][0] * c - J[k][1] * d) * s + x, (J[k][0] * d + J[k][1] * c) * s + y, J[k][2] * s) for k in ids]; me = bpy.data.meshes.new('p'); me.from_pydata(v, [(ids.index(a), ids.index(b)) for a, b in E], []); me.materials.append(m); o = bpy.data.objects.new('p', me); bpy.context.scene.collection.objects.link(o)
        k = o.modifiers.new('s', 'SKIN'); k.use_smooth_shade = True; q = me.skin_vertices or me.attributes; L = me.skin_vertices[0].data if me.skin_vertices else bpy.data.meshes[me.name].skin_vertices[0].data
        for i, n in enumerate(ids): L[i].radius = (rad[n][0] * s, rad[n][1] * s)
        L[0].use_root = True; u = o.modifiers.new('u', 'SUBSURF'); u.levels = u.render_levels = 2; return o
    B = dict(hd=(.085, .1), nk=(.05, .05), ch=(.15, .1), wa=(.115, .085), hp=(.15, .1), kl=(.055, .06), kr=(.055, .06), al=(.035, .04), ar=(.035, .04), sl=(.055, .055), sr=(.055, .055), el=(.038, .038), er=(.038, .038), hl=(.028, .028), hr=(.028, .028)); m = mat(skin, .35)
    skin_mesh([('hd', 'nk'), ('nk', 'ch'), ('ch', 'wa'), ('wa', 'hp'), ('hp', 'kl'), ('hp', 'kr'), ('kl', 'al'), ('kr', 'ar'), ('ch', 'sl'), ('ch', 'sr'), ('sl', 'el'), ('sr', 'er'), ('el', 'hl'), ('er', 'hr')], B, m)
    up = {k: (v[0] + .022, v[1] + .022) for k, v in B.items()}
    if dress: # a flared dress
        n = 26; prof = [(1.44, .13, .1), (1.3, .175, .125), (1.08, .14, .11), (.95, .19, .14), (.7, .27, .2), (dress[1], .33 + .1 * R.random(), .27)]; v = []; f = []
        for zi, a, b in prof:
            for i in range(n): t = i / n * 6.2832; w = 1 + (.07 * math.sin(t * 7) if zi < .9 else 0); X, Y = math.cos(t) * a * w, math.sin(t) * b * w; v.append(((X * c - Y * d) * s + x, (X * d + Y * c) * s + y, zi * s))
        for j in range(len(prof) - 1): f += [(j * n + i, j * n + (i + 1) % n, (j + 1) * n + (i + 1) % n, (j + 1) * n + i) for i in range(n)]
        o = mesh(v, f, dress[0], smooth=True); u = o.modifiers.new('u', 'SUBSURF'); u.levels = u.render_levels = 1; o.modifiers.new('so', 'SOLIDIFY').thickness = .01
    else: skin_mesh([('ch', 'wa'), ('wa', 'hp'), ('ch', 'sl'), ('ch', 'sr'), ('sl', 'el'), ('sr', 'er')], {**up, 'wa': (.15, .115), 'hp': (.172, .125), 'ch': (.172, .125)}, shirt); skin_mesh([('hp', 'kl'), ('hp', 'kr')] + ([('kl', 'al'), ('kr', 'ar')] if legs[1] else []), {**up, 'kl': (.085, .085), 'kr': (.085, .085), 'al': (.07, .07), 'ar': (.07, .07), 'hp': (.165, .118)}, legs[0])
    if hat: put('fishermans_hat', x, y, 1.66 * s, 20, w=.36 * s)
    cyl(x, y, 0, .02, .17 * s, mat((.6, .6, .62), .25, 1))
CLOTH = [(.8, .78, .72), (.08, .13, .28), (.7, .2, .16), (.12, .34, .3), (.85, .6, .2), (.06, .06, .07), (.75, .45, .45), (.3, .45, .65), (.55, .5, .38), (.9, .88, .85)]
def garment(x, y, z, c, rot=0, w=.44, h=.68): # a shirt on a hanger, seen from the front or the side
    p = [(-.12, 0), (-.24, -.06), (-.3, -.26), (-.21, -.29), (-.19, -.18), (-.19, -.68), (.19, -.68), (.19, -.18), (.21, -.29), (.3, -.26), (.24, -.06), (.12, 0), (0, -.04)]; k = w / .5; a = math.radians(rot); v = []
    for t in (-.025, .025): v += [((X * k) * math.cos(a) - (t + .012 * math.sin(X * 40)) * math.sin(a) + x, (X * k) * math.sin(a) + (t + .012 * math.sin(X * 40)) * math.cos(a) + y, z + Z * h / .68) for X, Z in p]
    n = len(p); mesh(v, [tuple(range(n)), tuple(range(2 * n - 1, n - 1, -1))] + [(i, n + i, n + (i + 1) % n, (i + 1) % n) for i in range(n)], mat(c, .9))
def rail(x0, y0, x1, y1, z, n): # clothes rail
    m = mat((.75, .75, .77), .25, 1); L = math.hypot(x1 - x0, y1 - y0); ang = math.degrees(math.atan2(y1 - y0, x1 - x0)); S = 14
    for i in range(S): a, b = i / S, (i + 1) / S; cyl(x0 + (x1 - x0) * a, y0 + (y1 - y0) * a, z - .01, z + .01, .016, m, n=6)
    o = box(-L / 2, -.012, z, L / 2, .012, z + .024, m); o.location = ((x0 + x1) / 2, (y0 + y1) / 2, 0); o.rotation_euler.z = math.radians(ang)
    for x, y in ((x0, y0), (x1, y1)): cyl(x, y, 0, z, .014, m, n=8)
    i = 0; c = pick(*CLOTH)
    while i < n: t = (i + .5) / n; R.random() < .25 and (c := pick(*CLOTH)); garment(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, z, tuple(v * R.uniform(.85, 1.1) for v in c), ang + 90 + R.uniform(-9, 9), h=R.uniform(.62, .95)); i += 1
def pendant(x, y, z, H, m=(.08, .08, .08), w=35, r=.16, c=(1, .8, .55)): cyl(x, y, z + .16, H, .006, mat((.05, .05, .05)), n=6); cyl(x, y, z, z + .16, r, mat(m, .4), r * .25); cyl(x, y, z + .002, z + .01, r * .8, mat(c, emit=14)); bulb(x, y, z - .08, w, c)
def panels(D, xs, ys, w=1.1, l=.3, e=9, c=(1, .97, .92), p=70): [(box(x - w / 2, y - l / 2, D['H'] - .015, x + w / 2, y + l / 2, D['H'] - .002, mat(c, emit=e)), light(x, y, D['H'] - .03, w, l, p, c)) for x in xs for y in ys]
def spots(D, xs, ys, w=26, c=(1, .9, .74)): [(cyl(x, y, D['H'] - .2, D['H'], .05, mat((.06, .06, .06))), cyl(x, y, D['H'] - .205, D['H'] - .2, .042, mat(c, emit=30)), bulb(x, y, D['H'] - .28, w, c, .06)) for x in xs for y in ys]
def counter(x0, x1, y, h, front, top, dep=.6): box(x0, y, 0, x1, y + dep, h, front); box(x0 - .03, y - .04, h, x1 + .03, y + dep + .03, h + .04, top, .008)
def glasscase(x0, x1, y, z0, z1, dep=.5): g = mat((.75, .85, .88), .03); f = mat((.7, .7, .72), .3, 1); [box(x, y, z0, x + .02, y + .02, z1, f) for x in (x0, (x0 + x1) / 2, x1 - .02)]; box(x0, y, z1, x1, y + dep, z1 + .02, f); box(x0, y, z0 - .02, x1, y + dep, z0, f); box(x0, y + .08, (z0 + z1) / 2, x1, y + dep, (z0 + z1) / 2 + .012, f); box(x0, y + .02, z1 - .02, x1, y + .05, z1, mat((1, .95, .85), emit=12)); light((x0 + x1) / 2, y + .12, z1 - .03, x1 - x0, .05, 14)
def plant(x, y, h, z=0): put('potted_plant_02', x, y, z, R.uniform(0, 360), h=h)
def cakes(x0, x1, y, z, n, s=1): [(cyl(x, y, z, z + .012, .15 * s, mat((.9, .9, .88), .3)), put(pick('carrot_cake', 'strawberry_chocolate_cake'), x, y, z + .012, R.uniform(0, 360), w=.24 * s)) for x in [x0 + (x1 - x0) * (i + .5) / n for i in range(n)]]
def bread(x0, x1, y, z, n, s=1): [put(pick('croissant', 'croissant', 'hamburger_buns'), x0 + (x1 - x0) * (i + R.random()) / n, y + R.uniform(-.08, .08), z + R.uniform(0, .04), R.uniform(0, 360), w=R.uniform(.13, .17) * s, sub=R.randint(0, 2) if R.random() < .4 else 0) for i in range(n)]
def crate(x, y, z, fruit, rot=0, n=26, m=None, w=.5):
    c, s = math.cos(math.radians(rot)), math.sin(math.radians(rot)); wd = m or mat((.62, .46, .28), .8); hh = .17
    for a in ((-.25, -.18, .25, -.165), (-.25, .165, .25, .18), (-.25, -.18, -.235, .18), (.235, -.18, .25, .18)): o = box(a[0], a[1], 0, a[2], a[3], hh, wd); o.location = (x, y, z); o.rotation_euler.z = math.radians(rot)
    nm, d = fruit; k = int(.47 / d); j = max(1, int(.34 / d))
    for L in range(2):
        for i in range(k - L):
            for q in range(j - (L and j > 1)): X, Y = (i + .5 + L * .5) * .47 / k - .235, (q + .5 + L * .5) * .34 / j - .17; put(nm, x + X * c - Y * s, y + X * s + Y * c, z + hh - .09 + L * d * .72, R.uniform(0, 360), w=d * 1.04)
FRUIT = [('food_apple_01', .078), ('lemon', .075), ('food_lime_01', .065), ('food_pomegranate_01', .09), ('food_avocado_01', .08), ('yellow_onion', .08)]
def tag(x, y, z, c=(.95, .85, .1), w=.11, h=.075): box(x - w / 2, y, z, x + w / 2, y + .004, z + h, mat(c, .6)); box(x - w * .32, y - .002, z + h * .4, x + w * .32, y, z + h * .72, mat((.08, .05, .05)))
def books(x0, x1, y, z):
    x = x0
    while x < x1 - .05: w, h = R.uniform(.018, .05), R.uniform(.19, .29); box(x, y - .1, z, x + w * .95, y + .08, z + h, mat(tuple(v * R.uniform(.5, 1) for v in pick(*(CLOTH + BRIGHT[:4]))), .6)); x += w + (R.random() < .08) * .09
def bed(x, y, w, l, cover, head, pillow=(.9, .89, .86)): # head at the far end
    box(x - w / 2, y, .12, x + w / 2, y + l, .3, mat(head, .6)); box(x - w / 2 + .02, y + .02, .3, x + w / 2 - .02, y + l - .02, .52, mat((.9, .9, .88), .9), .04); box(x - w / 2 - .02, y - .03, .34, x + w / 2 + .02, y + l * .66, .58, mat(cover, .95), .05); box(x - w / 2 - .06, y + l, .1, x + w / 2 + .06, y + l + .06, 1.1, mat(head, .6), .01)
    n = 2 if w > 1.2 else 1; [box(x - w / 2 + (i + .1) * w / n, y + l - .42, .5, x - w / 2 + (i + .9) * w / n, y + l - .06, .66, mat(pillow, .95), .06) for i in range(n)]
def washer(x, y, z, top=False): box(x - .32, y, z, x + .32, y + .6, z + .88, mat((.86, .87, .88), .3), .012); cy = y - .012; [mesh([(x + math.cos(i / 24 * 6.2832) * r, cy - d, z + .46 + math.sin(i / 24 * 6.2832) * r) for i in range(24)], [tuple(range(24))[::-1]], m) for r, d, m in ((.215, 0, mat((.55, .57, .6), .25, 1)), (.165, .004, mat((.02, .03, .05), .06)))]; box(x - .3, y - .006, z + .74, x + .3, y, z + .86, mat((.1, .2, .35), .3)); box(x - .1, y - .012, z + .77, x + .1, y - .006, z + .82, mat((.3, .9, .6), emit=3))
def table2(x, y, chairs=2, tm='round_wooden_table_01', cm='painted_wooden_chair_01', h=.74): put(tm, x, y, 0, R.uniform(0, 90), h=h); [put(cm, x + math.cos(a) * .72, y + math.sin(a) * .72, 0, math.degrees(a) - 90 + (180 if cm != 'x' else 0), h=.92) for a in [i * 6.2832 / chairs + .3 for i in range(chairs)]]
wood = lambda t='oak_veneer_01', s=1.6, c=None: mat(None, .5, tex=t, scale=s, tint=c)

# ------------------------------------------------------------------ shops, 8 x 3 x 7 m
def s_bakery(D):
    shell(D, mat((.86, .8, .68), .8), mat(None, .35, tex='terrazzo_tiles', scale=2, tint=(1.1, 1.15, 1.2)), back=mat(None, .25, tex='square_tiled_wall', scale=1.2, tint=(.35, .62, .55)))
    counter(-3.4, 1.9, 4.5, 1.0, wood(), mat(None, .2, tex='marble_01', scale=2)); glasscase(-3.2, .4, 4.42, 1.05, 1.6); cakes(-3.1, .3, 4.66, 1.06, 9); bread(-3.1, .3, 4.68, 1.34, 16); put('CashRegister_01', .95, 4.8, 1.04, 0, h=.38); put('CoffeeCart_01', 2.9, 5.6, 0, 180, h=1.55)
    for i, t in enumerate(('menu1', 'menu2', 'menu1')): picture(-2.2 + i * 1.25, 6.93, 2.25, .95, 1.2, A + t + '.png')
    for z in (1.35, 1.75): box(1.8, 6.65, z, 3.9, 6.95, z + .03, wood()); bread(1.9, 3.8, 6.8, z + .03, 8, 1.4)
    shelf(-3.9, -3.0, 6.62, (1.3, 1.7), wood(), .3, kinds=('bottle', 'can')); table2(-2.4, 1.9); table2(2.3, 2.2, 3); put('bar_chair_round_01', -.4, 3.9, 0, 10, h=.75); put('bar_chair_round_01', .6, 3.8, 0, 50, h=.75); plant(3.5, 3.6, 1.25); plant(-3.6, 3.9, .8)
    [pendant(x, 4.4, 1.95, D['H'], (.75, .3, .16)) for x in (-2.6, -1.0, .6)]; spots(D, (-2.6, 0, 2.6), (1.8,), 34); picture(-3.98, 2.6, 1.7, .7, 1.0, A + 'poster3.png', '-x'); picture(3.98, 2.2, 1.7, .7, 1.0, A + 'poster0.png', 'x'); light(0, 5.9, 2.9, 6, .6, 120)
def s_boutique(D):
    shell(D, mat((.9, .87, .83), .8), mat(None, .4, tex='laminate_floor_02', scale=2.2), back=mat((.72, .42, .38), .8)); rail(-3.45, .9, -3.45, 5.8, 1.62, 44); rail(3.45, .9, 3.45, 4.6, 1.62, 34); rail(-1.7, 3.4, .1, 3.4, 1.35, 20)
    box(.9, 2.3, 0, 2.5, 3.1, .78, mat((.88, .87, .84), .4), .01); [box(1.0 + (i % 5) * .3, 2.38 + (i // 5) * .36, .78, 1.25 + (i % 5) * .3, 2.68 + (i // 5) * .36, .78 + R.uniform(.06, .2), mat(pick(*CLOTH), .95), .015) for i in range(10)]
    counter(.4, 2.6, 5.3, 1.0, mat((.2, .24, .25), .5), wood()); put('CashRegister_01', 1.9, 5.55, 1.04, 0, h=.32); [box(-3.0 + i * 1.0, 6.7, .5 + j * .55, -2.1 + i * 1.0, 6.98, .53 + j * .55, wood()) for i in range(3) for j in range(4)]
    for i in range(3):
        for j in range(4): X = -2.9 + i * 1.0; k = R.random(); [box(X + q * .26, 6.72, .53 + j * .55, X + .19 + q * .26, 6.92, .53 + j * .55 + R.uniform(.12, .3), mat(pick(*CLOTH), .5), .03) for q in range(3)]
    put('ornate_mirror_01', 3.2, 6.9, .25, 0, h=1.9); put('modern_arm_chair_01', 3.0, 5.6, 0, 215, h=.85); plant(-2.2, 6.0, 1.1); person_form(-.9, 1.7, 1.75, mat(CLOTH[1]), (mat(CLOTH[0]), 1), turn=.3, pose=1); spots(D, (-3, -1, 1, 3), (1.6, 4.4), 30); light(-1.5, 6.4, 2.8, 3.2, .3, 60); box(-1.2, .9, .002, 1.4, 4.6, .012, mat((.62, .55, .46), 1))
def s_barber(D):
    shell(D, mat((.85, .84, .8), .8), mat(None, .35, tex='checkered_pavement_tiles', scale=2.4), back=mat(None, .7, tex='brick_wall_10', scale=2.2)); m = mat((.93, .93, .95), .02, 1); g = mat((.1, .07, .05), .4)
    for i, x in enumerate((-2.6, -.4, 1.8)): box(x - .55, 6.55, 1.0, x + .55, 6.62, 2.25, g); quad((x - .5, 6.54, 1.05), (x + .5, 6.54, 1.05), (x + .5, 6.54, 2.2), (x - .5, 6.54, 2.2), m); [ball(x + s * .62, 6.5, 1.15 + k * .33, .045, mat((1, .85, .6), emit=22)) for s in (-1, 1) for k in range(4)]; bulb(x, 6.2, 1.9, 40); box(x - .7, 6.3, .82, x + .7, 6.9, .88, wood('oak_veneer_01', 1, (.5, .35, .25))); goods(x - .6, x + .6, 6.45, .88, .26, .1, kinds=('bottle', 'can', 'bottle')); put('BarberShopChair_01', x, 5.2, 0, 180 + R.uniform(-30, 30), h=1.25)
    put('sofa_02', -3.2, 2.6, 0, 90, h=.85); put('coffee_table_round_01', -2.2, 2.4, 0, 0, h=.42); [picture(-3.98, 1.6 + i * 1.0, 1.75, .6, .85, A + f'poster{(2, 5, 1)[i]}.png', '-x') for i in range(3)]; [picture(3.98, 1.6 + i * 1.2, 1.7, .7, 1.0, A + f'poster{(0, 3, 4)[i]}.png', 'x') for i in range(3)]; counter(2.3, 3.9, 3.4, 1.0, wood('oak_veneer_01', 1.4, (.6, .4, .3)), mat((.1, .1, .11), .2)); put('CashRegister_01', 2.8, 3.65, 1.04, 0, h=.36); plant(3.5, 6.2, 1.2); panels(D, (-2.2, 1.8), (1.8, 4.2), 1.3, .3)
def s_pharmacy(D):
    white = mat((.92, .93, .93), .35); shell(D, mat((.88, .92, .92), .7), mat(None, .2, tex='large_floor_tiles_02', scale=2.4, tint=(1.2, 1.2, 1.2)))
    P = [(.92, .92, .94), (.1, .45, .4), (.1, .3, .6), (.85, .3, .3), (.95, .75, .2), (.6, .8, .85)]
    for y in (2.1, 3.7): shelf(-3.1, -.5, y, (.12, .5, .88, 1.2), white, .32, cols=P, kinds=('box', 'box', 'bottle')); shelf(.6, 3.2, y, (.12, .5, .88, 1.2), white, .32, cols=P, kinds=('box', 'can', 'bottle'))
    counter(-2.6, 2.6, 5.5, 1.0, mat((.1, .5, .42), .4), white); put('CashRegister_01', -.9, 5.7, 1.04, 0, h=.32); shelf(-3.9, 3.9, 6.6, (1.1, 1.5, 1.9), white, .3, cols=P); e = mat((.2, 1, .5), emit=7); box(-.3, 6.55, 2.42, .3, 6.6, 2.6, e); box(-.09, 6.54, 2.21, .09, 6.59, 2.81, e); panels(D, (-2.2, 0, 2.2), (1.2, 3.0, 5.0), 1.2, .3, 10); [picture(s * 3.98, 2.6, 1.8, .8, 1.1, A + f'poster{(1, 5)[s > 0]}.png', 'x' if s > 0 else '-x') for s in (-1, 1)]; put('plastic_monobloc_chair_01', 3.4, 4.9, 0, 250, h=.85)
def s_electro(D):
    shell(D, mat((.3, .33, .38), .8), mat(None, .5, tex='concrete_floor_02', scale=2.5, tint=(.8, .8, .85)), back=mat((.12, .12, .15), .8)); m = mat((.08, .08, .09), .5)
    for z in (.55, 1.15, 1.75):
        box(-3.9, 6.4, z - .03, 3.9, 6.98, z, m); x = -3.7
        while x < 3.6: k = pick('Television_01', 'television_02', 'television_02', 'boombox', 'cassette_player'); s = put(k, x + .3, 6.68, z, R.uniform(-6, 6), h=.42 if 'ele' in k else .3); (k == 'television_02') and quad((x + .1, 6.36, z + .12), (x + .42, 6.36, z + .12), (x + .42, 6.36, z + .36), (x + .1, 6.36, z + .36), mat(pick((.2, .5, .9), (.9, .4, .2), (.3, .8, .6)), emit=2.2)); x += max(.5, s.x + .1)
    for y, x0, x1 in ((4.3, -3.3, 1.4),): counter(x0, x1, y, .55, m, m); glasscase(x0, x1, y, .6, 1.02); [put(pick('Camera_01', 'cassette_player', 'Camera_01'), x0 + .3 + i * .42, y + .25, .62 + (i % 2) * .22, R.uniform(-40, 40), w=.2) for i in range(10)]; put('CashRegister_01', .9, 4.55, 1.04, 0, h=.34)
    for i in range(5): put('Ukulele_01', -3.93, 1.3 + i * .55, 1.35, 90, h=.95)
    for i in range(4): put('Ukulele_01', 3.93, 2.0 + i * .6, 1.3, -90, h=1.0)
    [put('boombox', 2.6 + (i % 2) * .6, 3.2 + (i // 2) * .5, .4 * (i // 4), 200, h=.3) for i in range(4)]; put('vintage_radio_transceiver', 2.7, 5.2, 0, 160, h=.7); e = mat((1, .15, .5), emit=16); box(-3.9, 6.96, 2.42, 3.9, 6.985, 2.46, e); light(0, 6.7, 2.45, 7, .05, 30, (1, .2, .5), (math.radians(40), 0, 0)); panels(D, (-2, 1.6), (1.6, 3.6), 1.2, .15, 9, (.85, .93, 1), 60); picture(3.98, 5.4, 1.8, .7, 1, A + 'poster2.png', 'x')
def s_market(D):
    shell(D, mat((.87, .85, .74), .8), mat(None, .35, tex='interior_tiles', scale=2.4), back=mat((.16, .4, .3), .7)); m = mat((.8, .8, .78), .5)
    for x in (-3.9, -2.6, -1.3, 0, 1.3, 2.6): box(x, 6.3, 0, x + 1.25, 6.35, 2.2, mat((.07, .08, .09), .3)); box(x + .06, 6.29, .2, x + 1.19, 6.3, 2.1, mat((.85, .95, 1), .1, emit=.35)); [goods(x + .1, x + 1.15, 6.2, .25 + j * .37, .33, .07, kinds=('bottle', 'can')) for j in range(5)]; light(x + .6, 6.1, 2.15, 1.1, .1, 22, (.85, .95, 1), (math.radians(20), 0, 0))
    shelf(-2.6, -2.3 + 2.6, 4.4, (.12, .5, .88, 1.25), m, .4, kinds=('box', 'can', 'bottle')); shelf(1.1, 3.6, 4.4, (.12, .5, .88, 1.25), m, .4, kinds=('box', 'bottle', 'box'))
    for r in range(2): [crate(-3.4 + i * .56, 2.3 + r * .42, .55 + r * .2, FRUIT[(i + r * 2) % 6]) for i in range(6)]
    box(-3.7, 2.1, 0, -.2, 2.9, .53, wood('plywood', 2)); box(-3.7, 2.5, .53, -.2, 2.95, .74, wood('plywood', 2)); [put('bananas', .5 + i * .33, 2.5, .74, 90 * i, w=.3, sub=4) for i in range(4)]; box(.25, 2.2, 0, 1.9, 2.8, .74, wood('plywood', 2)); counter(2.3, 3.9, 2.4, 1.0, mat((.75, .16, .12), .5), m); put('CashRegister_01', 2.8, 2.6, 1.04, 0, h=.36); goods(3.1, 3.85, 2.5, 1.04, .3, .2)
    panels(D, (-2.4, 0, 2.4), (1.4, 3.6, 5.4), 1.2, .18, 10); [picture(s, 3.4, 2.1, .9, 1.2, A + f'poster{(4, 0)[s > 0]}.png', 'x' if s > 0 else '-x') for s in (-3.98, 3.98)]
def s_diner(D):
    shell(D, mat((.62, .2, .14), .8), mat(None, .45, tex='wood_floor_worn', scale=2.6), ceil=(.24, .19, .16), back=mat(None, .8, tex='brick_wall_10', scale=2.4)); w = wood('oak_veneer_01', 1.6, (.55, .36, .24))
    counter(-3.0, 2.2, 5.1, 1.1, w, mat((.07, .06, .06), .15), .55); [put('bar_chair_round_01', -2.6 + i * .85, 4.7, 0, i * 37, h=.8) for i in range(6)]
    for z in (1.35, 1.75, 2.15): box(-2.8, 6.7, z - .03, 2.0, 6.98, z, w); goods(-2.7, 1.9, 6.75, z, .34, .1, [(.35, .16, .05), (.05, .2, .1), (.7, .6, .4), (.5, .08, .08), (.8, .8, .8)], kinds=('bottle',)); box(-2.8, 6.97, z + .3, 2.0, 6.98, z + .32, mat((1, .7, .35), emit=10))
    light(-.4, 6.6, 2.7, 4.6, .1, 50, (1, .75, .45)); table2(-2.5, 1.7, 4, 'round_wooden_table_02', 'dining_chair_02'); table2(.1, 2.3, 3, 'round_wooden_table_02', 'dining_chair_02'); table2(2.6, 1.6, 4, 'round_wooden_table_02', 'dining_chair_02'); table2(2.7, 3.7, 3, 'round_wooden_table_02', 'dining_chair_02')
    for x, y in ((-2.5, 1.7), (.1, 2.3), (2.6, 1.6), (2.7, 3.7)): pendant(x, y, 1.75, D['H'], (.1, .1, .1), 42); put('wine_bottles_01', x + .1, y, .74, 0, h=.3, sub=R.randint(0, 3)); cyl(x - .15, y, .74, .755, .13, mat((.9, .9, .88), .2)); ball(x - .2, y + .2, .8, .035, mat((1, .6, .25), emit=12))
    [picture(-3.98, 2 + i * 1.3, 1.75, .8, 1.05, A + f'poster{(2, 0)[i]}.png', '-x') for i in range(2)]; put('fancy_picture_frame_01', 3.94, 2.6, 1.4, -90, h=.7); plant(3.5, 5.9, 1.5); plant(-3.6, 4.1, 1.2); [ball(-3.8 + i * .38, 3.4, 2.72 - .14 * math.sin(i / 20 * 9.42) ** 2, .025, mat((1, .75, .4), emit=30)) for i in range(21)]
def s_laundry(D):
    shell(D, mat((.82, .9, .9), .7), mat(None, .3, tex='checkered_pavement_tiles', scale=2.4, tint=(1, 1.05, 1.1))); s = mat((.1, .5, .55), .6); box(-4, 6.98, 1.95, 4, 6.99, 2.25, s); [box(x, 0, 1.95, x + .01, 7, 2.25, s) for x in (-4, 3.99)]
    [washer(-3.6 + i * .68, 6.36, .06) for i in range(11)]; [washer(-3.6 + i * .68, 6.36, .96) for i in range(11)]
    counter(-2.2, .6, 3.3, .86, mat((.85, .86, .86), .4), wood('plywood', 2), .8); [box(-2 + i * .5, 3.5, .9, -1.64 + i * .5, 3.85, .96 + R.uniform(.05, .22), mat(pick(*CLOTH), .95), .02) for i in range(5)]; put('wicker_basket_01', .2, 3.7, .9, 0, w=.42); [put('plastic_monobloc_chair_01', -3.3 + i * .62, 1.7, 0, 0, h=.85) for i in range(4)]
    box(2.7, 5.2, 0, 3.6, 5.95, 1.9, mat((.7, .1, .12), .3), .02); box(2.8, 5.19, .7, 3.35, 5.2, 1.75, mat((.8, .9, 1), .2, emit=1.4)); [goods(2.82, 3.32, 5.13, .75 + i * .25, .22, .04, kinds=('can',)) for i in range(4)]; [put(pick('bleach_bottle', 'all_purpose_cleaner', 'multi_cleaner_bottle'), 1.4 + i * .3, 3.6, .9, R.uniform(-20, 20), h=.28) for i in range(4)]; counter(1.2, 2.7, 3.4, .86, mat((.1, .5, .55), .5), mat((.9, .9, .9), .3), .5)
    panels(D, (-2.4, 0, 2.4), (1.4, 3.4, 5.4), 1.2, .2, 11, (.9, .96, 1), 75); picture(3.98, 2.4, 1.6, .8, 1.1, A + 'poster1.png', 'x'); picture(-3.98, 3.5, 1.5, .7, 1, A + 'poster5.png', '-x'); put('plastic_monobloc_chair_01', 3.3, 2.4, 0, 260, h=.85); plant(3.6, 1.3, .9)

# ------------------------------------------------------------------ rooms behind upper windows, 3.4 x 3 x 4.5 m
def warm(D, x=0, y=2.2, w=60): pendant(x, y, 2.15, D['H'], (.85, .82, .75), w, .2, (1, .82, .6))
def curtain(D, c, sides=(-1, 1)): [mesh([(s * 1.7 - s * (i / 24) * .45, .06 + .035 * math.sin(i * 1.4), z) for z in (.02, 2.8) for i in range(25)], [(i, i + 1, 26 + i, 25 + i) for i in range(24)], mat(c, .95), smooth=True) for s in sides]
def r_living(D): shell(D, mat((.78, .7, .58), .85), mat(None, .4, tex='wood_floor_worn', scale=2.4)); put('Sofa_01', .2, 3.5, 0, 0, h=.95); put('modern_coffee_table_01', .1, 2.2, 0, 0, h=.42); put('fancy_picture_frame_01', .2, 4.44, 1.55, 0, h=.7); plant(-1.3, 3.8, 1.3); warm(D, .1, 2.1, 70); cyl(1.35, 3.9, 0, 1.4, .015, mat((.6, .5, .3), .3, 1)); cyl(1.35, 3.9, 1.35, 1.65, .2, mat((1, .85, .6), emit=5), .12); bulb(1.35, 3.8, 1.3, 25); box(-1.2, 1.2, .002, 1.3, 3.0, .015, mat((.5, .2, .16), 1))
def r_teal(D): shell(D, mat((.12, .3, .32), .85), mat(None, .4, tex='herringbone_parquet', scale=2.2)); put('sofa_02', -.5, 3.6, 0, 0, h=.9); put('coffee_table_round_01', -.4, 2.5, 0, 0, h=.42); put('wooden_bookshelf_worn', 1.2, 4.2, 0, 0, h=2.0); [books(.85, 1.5, 4.2, z) for z in (.4, .75, 1.1, 1.42)]; put('hanging_picture_frame_02', -.6, 4.46, 1.6, 0, h=.6); put('mid_century_lounge_chair', .9, 2.0, 0, 200, h=.9); warm(D, -.4, 2.4, 80); plant(-1.4, 4.0, .9)
def r_bed(D): shell(D, mat((.8, .66, .6), .85), mat(None, .5, tex='laminate_floor_02', scale=2.4)); bed(.1, 2.2, 1.6, 2.1, (.2, .3, .42), (.35, .24, .16)); put('painted_wooden_nightstand', 1.25, 4.15, 0, 0, h=.55); cyl(1.25, 4.15, .55, .62, .05, mat((.3, .3, .3))); cyl(1.25, 4.15, .72, .95, .14, mat((1, .82, .55), emit=6), .09); bulb(1.25, 4.0, .85, 22); picture(.1, 4.46, 1.75, 1.0, .7, A + 'poster3.png'); warm(D, 0, 2, 40)
def r_hotel(D): shell(D, mat((.85, .82, .74), .8), mat((.35, .3, .28), 1), back=wood('oak_veneer_01', 2.2, (.8, .65, .5))); bed(-.35, 2.2, 1.8, 2.1, (.86, .85, .82), (.18, .15, .13)); put('GreenChair_01', 1.2, 2.0, 0, 210, h=.95); [(cyl(x, 4.3, .75, 1.0, .12, mat((1, .85, .6), emit=6), .1), bulb(x, 4.15, 1.0, 22), box(x - .22, 4.05, 0, x + .22, 4.45, .5, wood('oak_veneer_01', 1, (.6, .45, .35)))) for x in (-1.5, .9)]; light(0, 4.3, 2.7, 3, .1, 30, (1, .8, .55)); spots(D, (0,), (1.6,), 25)
def r_kitchen(D):
    w = mat((.85, .87, .86), .35); shell(D, mat((.88, .87, .82), .8), mat(None, .4, tex='interior_tiles', scale=1.8), back=mat(None, .3, tex='square_tiled_wall', scale=1.4, tint=(1.1, 1.1, 1.1))); box(-1.7, 3.9, 0, .3, 4.5, .9, w); box(-1.7, 3.85, .9, 1.7, 4.5, .94, mat((.15, .15, .16), .2)); put('electric_stove', .65, 4.15, 0, 0, h=.93); box(1.05, 3.9, 0, 1.7, 4.5, .9, w); [box(-1.7 + i * .7, 4.15, 1.5, -1.04 + i * .7, 4.5, 2.2, w, .008) for i in range(4)]; put('vintage_microwave', 1.35, 4.2, .94, 0, h=.3); put('tea_set_01', -.9, 4.15, .94, 0, w=.5); goods(-1.6, -1.1, 4.1, .94, .3, .1, kinds=('bottle', 'can')); table2(0, 2.1, 3); warm(D, 0, 2.1, 80); light(-.4, 4.0, 1.48, 2, .05, 25)
def r_dining(D): shell(D, mat((.55, .6, .5), .85), mat(None, .4, tex='wood_floor_worn', scale=2.4)); table2(0, 2.5, 4, 'round_wooden_table_01', 'dining_chair_02'); put('modern_wooden_cabinet', 0, 4.2, 0, 0, h=.75); put('ceramic_vase_01', -.5, 4.2, .75, 0, h=.3); put('antique_ceramic_vase_01', .5, 4.2, .75, 0, h=.26); put('hanging_picture_frame_02', 0, 4.46, 1.45, 0, h=.7); pendant(0, 2.5, 1.7, D['H'], (.6, .2, .1), 90, .26); plant(1.35, 4.0, 1.4)
def desk(x, y, rot=0): put('metal_office_desk', x, y, 0, rot, h=.74); m = mat((.05, .05, .06), .3); s = 1 if rot == 0 else -1; box(x - .28, y + s * .12 - .015, .86, x + .28, y + s * .12 + .015, 1.2, m); quad(*[(x + a * .26, y + s * .12 - s * .018, .88 + b) for a, b in (((-s, 0), (s, 0), (s, .3), (-s, .3)))], mat((.5, .7, .95), emit=1.6)); box(x - .05, y + s * .12, .74, x + .05, y + s * .14, .88, m); box(x - .22, y - s * .1, .745, x + .22, y - s * .22, .76, m)
def tiles(D): m = mat((.55, .55, .55), .8); [box(-1.7 + i * .6, 0, D['H'] - .006, -1.69 + i * .6, 4.5, D['H'], m) for i in range(6)]; [box(-1.7, i * .6, D['H'] - .006, 1.7, i * .6 + .01, D['H'], m) for i in range(8)]
def r_officeA(D): shell(D, mat((.82, .83, .84), .8), mat((.2, .22, .26), 1), ceil=(.9, .9, .9)); tiles(D); [desk(x, y, r) for x, y, r in ((-.85, 1.5, 0), (.85, 1.5, 0), (-.85, 3.3, 0), (.85, 3.3, 0))]; [put('modern_arm_chair_01', x, y, 0, 180, h=.9) for x, y in ((-.8, .95), (.9, 2.75), (-.9, 2.7))]; panels(D, (-.9, .9), (.9, 2.1, 3.3), 1.1, .28, 11, (1, .98, .95), 50); box(-1.7, 4.3, 0, .4, 4.48, 1.4, mat((.7, .72, .74), .5)); plant(1.35, 4.1, 1.5)
def r_officeB(D): shell(D, mat((.75, .77, .78), .8), mat((.28, .26, .25), 1), back=wood('oak_veneer_01', 2.4)); box(-.6, 1.0, .7, .6, 3.6, .75, mat((.9, .9, .9), .25), .01); box(-.1, 1.4, 0, .1, 3.2, .7, mat((.2, .2, .22))); [put('dining_chair_02', s * .95, 1.3 + i * .75, 0, -s * 90, h=.92) for s in (-1, 1) for i in range(4)]; box(-.8, 4.42, 1.1, .8, 4.46, 2.05, mat((.03, .03, .04), .2)); quad((-.76, 4.41, 1.14), (.76, 4.41, 1.14), (.76, 4.41, 2.01), (-.76, 4.41, 2.01), mat((.2, .4, .75), emit=1.5)); [box(x - .03, .4, D['H'] - .05, x + .03, 4.2, D['H'] - .02, mat((1, .97, .9), emit=14)) for x in (-.7, .7)]; light(0, 2.3, D['H'] - .06, 1.6, 3.8, 150)
def r_files(D): shell(D, mat((.8, .78, .72), .8), mat(None, .5, tex='concrete_floor_02', scale=2.4)); [(put('steel_frame_shelves_01', x, 4.1, 0, 0, h=2.0), [books(x - .4, x + .4, 4.1, z) for z in (.5, .9, 1.35)]) for x in (-1.05, .15, 1.3)]; desk(-.3, 2.2, 0); put('cardboard_box_01', 1.2, 2.6, 0, 30, w=.5); put('cardboard_box_01', 1.15, 2.7, .36, 10, w=.4); panels(D, (0,), (1.4, 3.0), 1.2, .25, 11, (.95, .98, 1), 70); tiles(D)
def r_reno(D): shell(D, mat((.85, .84, .81), .95), mat(None, .8, tex='plywood', scale=2.4, tint=(.8, .75, .7)), skirting=None); put('wooden_ladder', -.6, 3.2, 0, 25, h=1.8); [put('cardboard_box_01', *p) for p in ((.9, 3.5, 0, 10), (.95, 3.4, .38, 50), (1.2, 2.6, 0, 80))]; put('plastic_crate_01', .1, 2.2, 0, 20, w=.4); cyl(0, 2.4, 2.4, 3, .005, mat((.05, .05, .05))); ball(0, 2.4, 2.38, .05, mat((1, .85, .6), emit=40)); bulb(0, 2.4, 2.3, 90); box(-1.4, 4.4, .0, -.6, 4.48, 2.05, mat((.55, .42, .3), .7))
def r_studio(D): shell(D, mat((.88, .86, .82), .85), mat(None, .5, tex='herringbone_parquet', scale=2.2), back=mat(None, .8, tex='brick_wall_10', scale=2.2, tint=(1.3, 1.25, 1.2))); put('steel_frame_shelves_03', -.7, 4.15, 0, 0, h=1.9); books(-1.1, -.5, 4.1, 1.0); put('ceramic_vase_03', -.3, 4.1, 1.35, 0, h=.25); put('mid_century_lounge_chair', .8, 2.9, 0, 215, h=.95); put('side_table_01', 1.35, 3.7, 0, 0, h=.5); put('boombox', 1.35, 3.7, .5, 180, h=.25); [plant(x, y, h) for x, y, h in ((-1.35, 2.2, 1.0), (.2, 4.1, 1.5), (1.4, 1.6, .7))]; picture(.8, 4.46, 1.7, .55, .8, A + 'poster2.png'); warm(D, 0, 2.4, 80)
def r_hall(D): shell(D, mat((.72, .62, .45), .85), mat(None, .3, tex='terrazzo_tiles', scale=1.8)); d = mat((.25, .14, .08), .5); box(-.45, 4.42, 0, .45, 4.48, 2.1, d, .01); ball(.35, 4.38, 1.0, .03, mat((.8, .65, .3), .2, 1)); [(box(s * 1.69 - .03, y - .4, 0, s * 1.69 + .03, y + .4, 2.1, d)) for s in (-1, 1) for y in (1.3, 3.1)]; [(cyl(s * 1.62, 2.2, 1.8, 2.0, .07, mat((1, .8, .5), emit=9), .1), bulb(s * 1.45, 2.2, 1.95, 25)) for s in (-1, 1)]; box(-.5, .5, .002, .5, 4.2, .012, mat((.45, .08, .08), 1)); warm(D, 0, 3.2, 30)

# ------------------------------------------------------------------ things standing right behind the glass (transparent background), 8 x 1.75 m
def w_bakery(D):
    for i, x in enumerate([-3.5 + k * .62 for k in range(12)]):
        h = (.12, .34, .2, .45)[i % 4]; cyl(x, .45, 0, h, .03, mat((.92, .92, .9), .3)); cyl(x, .45, h, h + .015, .2, mat((.95, .95, .93), .25), n=32); (cakes(x - .01, x + .01, .45, h, 1, 1.25) if i % 3 else bread(x - .14, x + .14, .45, h + .015, 5)); tag(x, .2, 0, (.97, .95, .88))
    put('standing_chalkboard_01', 3.55, .5, 0, 8, h=1.25); [put('wicker_basket_01', x, .8, 0, 0, w=.45) for x in (-2.9, .4)]; [bread(x - .15, x + .15, .8, .2, 7, 1.2) for x in (-2.9, .4)]; plant(-3.75, .8, 1.2); plant(2.95, .85, .9); put('tea_set_01', 1.9, .75, 0, 0, w=.55)
def w_boutique(D):
    F = [(mat(CLOTH[2]), 0), (mat(CLOTH[1]), 1), (mat(CLOTH[5]), 0)]
    person_form(-3.3, .5, 1.72, None, None, (mat(None, .9, tex='gingham_check', scale=.5), .62), turn=.3); person_form(-2.45, .7, 1.75, mat(CLOTH[8]), (mat(CLOTH[1]), 1), turn=-.2, pose=1, hat=True); person_form(-.4, .55, 1.72, None, None, (mat((.95, .45, .3), .8), .3), turn=.1); person_form(.5, .75, 1.75, mat(CLOTH[9]), (mat(CLOTH[8]), 0), turn=-.3, pose=1); person_form(2.7, .55, 1.72, None, None, (mat((.1, .45, .5), .7), .5), turn=.2); person_form(3.45, .7, 1.74, mat(CLOTH[4]), (mat(CLOTH[9]), 1), turn=-.1)
    for x in (-1.5, 1.6): box(x - .3, .3, 0, x + .3, .8, .45, mat((.9, .88, .84), .4)); box(x - .22, .42, .45, x + .02, .62, .7, mat(pick(*CLOTH), .4), .05); box(x + .08, .4, .45, x + .26, .66, .53, mat(CLOTH[2], .3), .03); tag(x, .29, .12, (.97, .96, .92), .16, .1)
    put('vintage_suitcase', 1.6, .75, .45, 10, h=.45, sub=0)
def w_barber(D):
    for s in (-3.7, 3.7): cyl(s, .45, .1, 1.45, .1, mat((.92, .92, .92), .2)); [mesh([(s + math.cos(t0) * .103, .45 + math.sin(t0) * .103, z), (s + math.cos(t0 + .25) * .103, .45 + math.sin(t0 + .25) * .103, z + .035), (s + math.cos(t0 + .25) * .103, .45 + math.sin(t0 + .25) * .103, z + .115), (s + math.cos(t0) * .103, .45 + math.sin(t0) * .103, z + .08)], [(3, 2, 1, 0)], mat(((.75, .05, .06), (.05, .15, .5))[c], .3)) for c in (0, 1) for r in range(5) for k in range(26) for t0 in [k * .25] for z in [.12 + r * .24 + c * .12 + k * .25 / 6.2832 * .24] if z < 1.34]; cyl(s, .45, 1.45, 1.55, .13, mat((.8, .8, .82), .2, 1), .05); cyl(s, .45, 0, .1, .13, mat((.8, .8, .82), .2, 1))
    for x0, x1 in ((-3.2, -1.4), (1.2, 3.1)): box(x0, .35, 0, x1, .75, .3, mat((.12, .11, .1), .4)); goods(x0 + .05, x1 - .05, .4, .3, .4, .12, [(.06, .06, .07), (.75, .6, .3), (.8, .8, .8), (.1, .3, .3)], kinds=('bottle', 'can', 'box')); box(x0 + .3, .55, .3, x1 - .3, .75, .62, mat((.12, .11, .1), .4)); goods(x0 + .35, x1 - .35, .58, .62, .36, .12, [(.75, .6, .3), (.5, .1, .1), (.85, .85, .85)], kinds=('bottle',))
    for i, x in enumerate((-.85, 0, .85)): picture(x, .75, 1.0, .62, .88, A + f'poster{(2, 3, 5)[i]}.png')
    plant(-1.15, .5, .7); plant(1.0, .5, .55)
def w_pharmacy(D):
    P = [(.92, .92, .94), (.1, .45, .4), (.1, .3, .6), (.95, .75, .2)]
    for i, x in enumerate((-3.1, -1.1, .9, 2.9)): picture(x, .85, 1.1, .85, 1.1, A + f'poster{(1, 5, 4, 3)[i]}.png', frame=(.9, .9, .9))
    for x in (-3.8, -2.1, -.1, 1.9, 3.7):
        for j in range(4): [box(x - .3 + j * .075 + i * .15, .35, j * .16, x - .16 + j * .075 + i * .15, .5, j * .16 + .15, mat(P[(j + i) % 4], .4)) for i in range(4 - j)]
        tag(x, .2, 0, (1, .85, .15), .2, .12)
    e = mat((.15, .95, .45), emit=5); box(-.02 - 1.98, .3, .02, -1.98 + .02, .32, .02, e); [put('multi_cleaner_bottle', x, .55, 0, 10, h=.32) for x in (-2.7, .5, 2.5)]
def w_electro(D):
    x = -3.7; i = 0
    while x < 3.6: k = ('television_02', 'boombox', 'Television_01', 'Camera_01', 'cassette_player', 'boombox', 'television_02', 'vintage_radio_transceiver')[i % 8]; h = {'Camera_01': .2, 'cassette_player': .3, 'boombox': .36}.get(k, .52); b = (0, .3, .12, .45)[i % 4]; b and box(x + .02, .35, 0, x + .6, .8, b, mat((.1, .1, .12), .4)); s = put(k, x + .32, .58, b, R.uniform(-12, 12), h=h); tag(x + .3, .26, 0 if not b else b * .5, (1, .85, .1), .17, .11); (k == 'television_02') and quad((x + .1, .24, b + .13), (x + .46, .24, b + .13), (x + .46, .24, b + .42), (x + .1, .24, b + .42), mat(pick((.2, .5, .95), (.95, .45, .2)), emit=2)); x += max(.66, s.x + .14); i += 1
    [put('Ukulele_01', a, .85, .72, 0, h=.95) for a in (-3.2, -2.75, -.6, -.15, 1.9, 2.35)]; picture(3.55, .86, 1.2, .6, .85, A + 'poster2.png'); picture(-1.6, .88, 1.28, .6, .8, A + 'poster5.png')
def w_market(D):
    for i in range(13): x = -3.65 + i * .6; crate(x, .45, 0, FRUIT[i % 6]); tag(x, .22, .04, (1, .9, .2), .15, .1)
    box(-3.95, .62, 0, 3.95, 1.0, .3, wood('plywood', 2)); [crate(-3.65 + i * .6, .82, .3, FRUIT[(i * 5 + 2) % 6], 0) for i in range(8)]; [put('bananas', 1.4 + i * .36, .8, .3, i * 60, w=.33, sub=4) for i in range(3)]; goods(2.5, 3.9, .7, .3, .42, .2, kinds=('bottle', 'can')); [put('wine_bottles_01', 2.6 + i * .2, .5, .19, 0, h=.32, sub=i) for i in range(6)]; picture(-2.6, .98, 1.2, .8, .6, A + 'poster4.png', frame=(.9, .9, .85)); picture(.4, .98, 1.15, .55, .75, A + 'poster0.png', frame=(.9, .9, .85))
def w_diner(D):
    for x in (-3.0, 0, 3.0): put('planter_box_01', x, .45, 0, 0, w=1.5); [plant(x + q, .45, R.uniform(.55, .85), .12) for q in (-.5, -.05, .45)]
    m = mat((.85, .7, .4), .25, 1); box(-4, .6, 1.12, 4, .625, 1.14, m); red = mat(None, .9, tex='gingham_check', scale=.5); [mesh([(x0 + (i / 40) * 1.8, .61 + .03 * math.sin(i * 1.25), z) for z in (.5, 1.11) for i in range(41)], [(i, i + 1, 42 + i, 41 + i) for i in range(40)], red, smooth=True) for x0 in (-3.95, -.9 - 1.0, .12, 2.1)]
    [put('wine_bottles_01', x, .3, 0, 0, h=.33, sub=i) for i, x in enumerate((-1.6, -1.45, 1.4, 1.55, 1.72))]; put('standing_chalkboard_01', -1.95, .35, 0, -6, h=.8); [(cyl(x, .35, 0, .22, .05, mat((.9, .5, .2), .1, emit=1.5)), ) for x in (-1.2, 1.15)]
def w_service(D):
    [picture(x, .9, 1.05, .6, .85, A + f'poster{i}.png', frame=(.85, .85, .85)) for x, i in ((-3.3, 1), (-2.5, 4), (.1, 5), (.9, 0), (3.2, 3))]; [plant(x, .55, h) for x, h in ((-3.75, .9), (-1.6, 1.3), (1.75, 1.1), (3.7, .8))]; put('potted_plant_04', -.8, .5, 0, 0, h=.35); put('potted_plant_01', 2.4, .5, 0, 0, h=.5); [put(pick('bleach_bottle', 'all_purpose_cleaner', 'multi_cleaner_bottle'), -3.0 + i * .24, .4, 0, R.uniform(-15, 15), h=.3) for i in range(5)]; put('wicker_basket_02', 2.9, .5, 0, 0, h=.45, sub=0); put('vintage_suitcase', -.2, .5, 0, 14, h=.5, sub=1); tag(-2.5, .3, 0, (1, .85, .1), .25, .15)

def w_hedge1(D): [put(pick('shrub_03', 'shrub_04', 'shrub_01'), -2.1 + i * .16 + R.uniform(-.05, .05), R.uniform(.1, .7), -.05, R.uniform(0, 360), h=R.uniform(.5, .85), sub=R.randint(0, 5)) for i in range(27)]
def w_hedge2(D): [put(pick('calathea_orbifolia_01', 'anthurium_botany_01', 'anthurium_botany_01'), -2.1 + i * .15 + R.uniform(-.05, .05), R.uniform(.1, .6), -.08, R.uniform(0, 360), h=R.uniform(.45, .8), sub=R.randint(0, 6)) for i in range(29)]
def w_hedge3(D): [put(pick('periwinkle_plant', 'shrub_04', 'periwinkle_plant'), -2.1 + i * .13 + R.uniform(-.05, .05), R.uniform(.1, .5), -.04, R.uniform(0, 360), h=R.uniform(.35, .7), sub=R.randint(0, 5)) for i in range(34)]
GREEN = dict(W=4.0, H=.8, D=1, cam=7, px=(640, 128))
SHOPS = [s_bakery, s_boutique, s_barber, s_pharmacy, s_electro, s_market, s_diner, s_laundry]
ROOMS = [r_living, r_teal, r_bed, r_hotel, r_kitchen, r_dining, r_officeA, r_officeB, r_files, r_reno, r_studio, r_hall]
CARDS = [w_bakery, w_boutique, w_barber, w_pharmacy, w_electro, w_market, w_diner, w_service]
art()
for fn, D in [(f, SHOP) for f in SHOPS] + [(f, CARD) for f in CARDS] + [(f, ROOM) for f in ROOMS] + [(f, GREEN) for f in (w_hedge1, w_hedge2, w_hedge3)]:
    n = fn.__name__; path = f'{OUT}/{n}.exr'
    if (ONLY and n not in ONLY) or (not ONLY and os.path.exists(path)): continue
    s = reset(); R.seed(n); card = D is CARD or D is GREEN
    try:
        fn(D)
        if card: s.render.film_transparent = True; light(0, -1.2, 2.6, 8, 1, 230, (1, .95, .88), (math.radians(38), 0, 0)); light(0, .5, 1.74, 8, .6, 60); s.world.node_tree.nodes['Background'].inputs[1].default_value = .5
        cam = bpy.data.cameras.new('c'); o = bpy.data.objects.new('c', cam); s.collection.objects.link(o); s.camera = o; o.location = (0, -D['cam'], D['H'] / 2); o.rotation_euler = (math.radians(90), 0, 0); cam.sensor_fit = 'HORIZONTAL'; cam.angle = 2 * math.atan(D['W'] / 2 / D['cam']); cam.clip_start = .1
        k = 1.4 if D is ROOM else 1; s.render.resolution_x, s.render.resolution_y = [int(v * k * (1 if Q > .5 else .6)) for v in D['px']]; s.render.pixel_aspect_y = (D['px'][0] / D['px'][1]) / (D['W'] / D['H']); s.render.image_settings.file_format = 'OPEN_EXR'; s.render.image_settings.color_depth = '16'; s.render.image_settings.color_mode = 'RGBA' if card else 'RGB'; s.render.filepath = path; bpy.ops.render.render(write_still=True); print('OK', n, flush=True)
    except Exception as e:
        import traceback; print('FAIL', n, e, flush=True); traceback.print_exc(limit=4)
