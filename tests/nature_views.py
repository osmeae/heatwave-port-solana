#!/usr/bin/env python3
"""Pictures of fixed viewpoints for judging sea, plants, beach, street furniture and the view from the air. Built on tests/kit.py (same queue, same rules).

  python3 tests/nature_views.py OUTDIR "surf@15 prom@17.2 air300@11 …" [kit options: --q high --size 960x540 --crop x,z,r …]
  A view is a name from the list below, or raw numbers: x,y,z,tx,ty,tz@hour. At most 8 pictures in one run (memory).
"""
import os, subprocess, sys
VIEWS = dict(  # camera and target, or JS that returns them
    hut='((t) => [t.x + 7.5, 1.5, t.z + 8.5, t.x - 0.4, 2.2, t.z])(g.world.beach.towers[3])', rows='((u) => [u.x - 9, 1.75, u.z - 9, u.x + 6, 0.8, u.z + 7])(g.world.P.umbrellas[60])', courts=(470, 1.8, -186, 486, 1.2, -150), path=(424, 1.75, 36, 442, 0.9, 41.5), skyline=(-770, 9, 560, -3000, 12, 300), bridge=(-770, 7, 600, -1100, 8, 760),
    surf=(577, 1.15, 150, 586, -0.4, 60), swash=(570, 0.95, 192, 579, -0.5, 176), beach=(500, 1.75, 70, 585, 0.6, 18), beachtown=(560, 1.7, 60, 430, 6, -40), dune=(437, 2.3, 62, 452, 0.9, 20), grass=(-50, 0.9, 497, -58, 0.2, 499), garden=(-30, 1.7, 519, -40, 1.5, 500), midtown=(158, 1.7, -30, 150, 3, -80), avenue=(24, 2.2, 90, 20, 3.5, 40),
    prom=(420, 1.8, 44, 417, 3.4, -40), crown=(414, 1.7, 36, 415.5, 9, 20), car=(393.5, 1.9, 100, 397, 2.4, 40), street=(-120, 1.7, 470, -60, 3, 463), lawn=(-50, 1.6, 497, -80, 0.3, 503), park=(38, 1.8, 172, 96, 3.0, 232),
    sea20=(660, 9, -560, 760, 1, -420), pier=(690, 3.4, -560, 712, 6, -640), bay=(-812, 4, 300, -1100, -4, 420),
    air100=(640, 100, 260, 440, 0, 40), air300=(900, 300, 700, 250, 0, 0), air800=(300, 800, 700, -900, 0, -900), out300=(650, 300, 0, 1500, 60, -500), west=(-700, 300, 0, -2500, 100, -500), out800=(400, 800, 300, 1800, 250, 1500), down=(560, 260, 0, 575, 0, -20))
SETUP = "window.NV = async (c, h) => { if (typeof c === 'string') c = Function('g', 'return ' + c)(g); const s = g.sky; s.hour = h; await s.ensureTex(s.keyIndex(h)); s.timeScale = 0; hour(h); cam(...c); step(3, 1/30); hour(h); if (g.world.light && g.world.light.finish) g.world.light.finish(); if (g.world.nature) g.world.nature.finish(); if (HWX.view && HWX.view.finish) HWX.view.finish(); };"
# models=bench+trash+…: these street things in a row on the promenade, seen from 5 m
MODELS = '''((P, names) => { const S = P.instanced[0], IM = S.constructor, V = S.matrix.constructor, x = 417.5, y = 0.15; let z = 62; const z0 = z; for (const n of names) { const m = P.models[n]; if (!m) continue; const w = Math.max(m.size.x, 0.4); z += w / 2 + 0.2; for (const p of m.parts) { const im = new IM(p.geo, p.mat, 1), M = new V(); M.makeRotationY(Math.PI / 2); M.setPosition(x, y, z); im.setMatrixAt(0, M); im.receiveShadow = true; im.frustumCulled = false; im.matrixAutoUpdate = false; g.world.group.add(im); im.updateMatrixWorld(true); } z += w / 2 + 0.2; } console.log('sizes ' + names.map((n) => P.models[n] ? n + ' ' + P.models[n].size.toArray().map((v) => v.toFixed(2)).join('x') + ' ' + P.models[n].parts.reduce((a, p) => a + (p.geo.index ? p.geo.index.count : p.geo.attributes.position.count) / 3, 0) + 't ' + P.models[n].parts.length + 'p' : n + ' -').join(', ')); const c = (z + z0) / 2, d = Math.max(3.2, (z - z0) * 0.56); return [x + d, 1.55, c, x, 0.62, c]; })(g.world.props, %s)'''
def main():
    out, shots, rest = sys.argv[1], sys.argv[2].split(), sys.argv[3:]
    os.makedirs(out, exist_ok=True); a = []
    for i, s in enumerate(shots):
        v, _, h = s.partition('@'); c = VIEWS[v] if v in VIEWS else MODELS % repr(v[7:].split('+')) if v.startswith('models=') else [float(x) for x in v.split(',')]
        a += [f'{out}/{v[:40].replace(",", "_").replace("=", "_").replace("+", "_")}_{h or 15}.jpg', (SETUP if i == 0 else '') + f'await NV({repr(c) if isinstance(c, str) else list(c)}, {h or 15});']
    sys.exit(subprocess.call([sys.executable, os.path.join(os.path.dirname(os.path.abspath(__file__)), 'kit.py'), 'shot', *a, *(rest or ['--q', 'high', '--size', '960x540'])]))
main()
