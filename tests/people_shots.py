#!/usr/bin/env python3
"""Many small pictures from one page load, put together on one sheet (close-ups of people, movement strips).
  python3 tests/people_shots.py OUT.jpg COLS 'setup JS' 'JS 1' 'JS 2' …  [--size 320x400] [--hour 12] [--q high] [--crop x,z,r] [--dist DIR] [--full] [--frames 2]
Every JS sets something up (helpers of tests/kit.py, plus who(name, x, z, heading) = a person standing there, face(c, dist, side, height) = camera on
somebody's face), then a picture is drawn. '@file' reads the snippets from a file, separated by lines with ---."""
import argparse, asyncio, base64, io, os, sys, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import Slot, serve, HELPERS, wrap
from playwright.async_api import async_playwright
from PIL import Image
MORE = """(() => { const g = window.__game, V = g.player.c.root.position.constructor; window.CH = [];
  window.who = async (name, x, z, h = 0, y) => { const c = await g.lib.spawn(name); g.engine.scene.add(c.root); c.root.position.set(x, y ?? g.physics.groundY(x, z, 3), z); c.heading = h; c.root.rotation.y = h; CH.push(c); for (let i = 0; i < 40; i++) c.update(1 / 60); return c; };
  window.gone = () => { for (const c of CH.splice(0)) c.dispose2(); };
  window.face = (c, d = 0.9, side = 0.35, up = 0.02, at = 0) => { c.root.updateMatrixWorld(true); const h = c.bones.head.getWorldPosition(new V()), a = c.heading + side; h.y += 0.07 + at; cam(h.x + Math.sin(a) * d, h.y + up, h.z + Math.cos(a) * d, h.x, h.y, h.z); g.engine.camera.near = 0.1; g.engine.camera.fov = 30; g.engine.camera.updateProjectionMatrix(); };
  window.body = (c, d = 3.4, side = 0.5, up = 0.5, fov = 34) => { const p = c.root.position, a = c.heading + side; cam(p.x + Math.sin(a) * d, p.y + 0.9 + up, p.z + Math.cos(a) * d, p.x, p.y + 0.88, p.z); g.engine.camera.near = 0.2; g.engine.camera.fov = fov; g.engine.camera.updateProjectionMatrix(); };
  window.empty = () => { g.peds.list.slice().forEach((q) => g.peds.removePed(q)); g.peds.populate = () => {}; g.traffic.populate = () => {}; };
  window.sunAt = (h) => { g.sky.timeScale = 0; hour(h); if (g.world.light && g.world.light.finish) g.world.light.finish(); };
  const tick = window.step; window.people = (n = 1, dt = 1 / 60) => { for (let i = 0; i < n; i++) for (const c of CH) c.update(dt); }; void tick; return true; })()"""
async def main():
    ap = argparse.ArgumentParser(); ap.add_argument('out'); ap.add_argument('cols', type=int); ap.add_argument('js', nargs='+'); ap.add_argument('--size', default='320x400'); ap.add_argument('--hour', default='12'); ap.add_argument('--q', default='high'); ap.add_argument('--crop'); ap.add_argument('--dist', default='dist'); ap.add_argument('--full', action='store_true'); ap.add_argument('--frames', type=int, default=2); ap.add_argument('--timeout', type=int, default=500)
    a = ap.parse_args(); js = a.js
    if js[0].startswith('@'): js = [s.strip() for s in open(js[0][1:]).read().split('\n---\n')]
    W, H = [int(x) for x in a.size.split('x')]; q = ['manual', 'autostart', 'quick', 'q=' + a.q, 'hour=' + a.hour] + ([f'crop={a.crop}'] if a.crop else []) + ([] if a.full else ['cap=1024']); ims = []; logs = []
    with Slot(True):
        t0 = time.time(); port = serve(os.path.abspath(a.dist))
        async with async_playwright() as p:
            b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--js-flags=--max-old-space-size=3000']); pg = await (await b.new_context(viewport={'width': W, 'height': H})).new_page(); pg.set_default_timeout(a.timeout * 1000)
            pg.on('console', lambda m: logs.append(m.text[:300]) if m.type == 'error' else None); pg.on('pageerror', lambda e: logs.append('PAGE ' + str(e)[:400]))
            await pg.goto(f'http://127.0.0.1:{port}/index.html?' + '&'.join(q), wait_until='commit')
            while not await pg.evaluate("() => !!window.__ready || !!window.__err"):
                if time.time() - t0 > a.timeout: sys.exit('no start')
                await asyncio.sleep(0.3)
            await pg.evaluate("async () => { const s = window.__stream, end = performance.now() + 120000; if (s) { s.hurry = true; while (!s.finished && performance.now() < end) await new Promise(r => setTimeout(r, 40)); } }"); await pg.evaluate(HELPERS); await pg.evaluate(MORE); await pg.add_style_tag(content='#hud,#hwtag,.tc{display:none!important}')
            r = await pg.evaluate(wrap(js[0])); print(f'{time.time()-t0:.0f} s ready', r or '')
            for i, s in enumerate(js[1:]):
                try: r = await pg.evaluate(wrap(s))
                except Exception as e: print(i + 1, 'ERROR', str(e)[:300]); r = None
                d = await pg.evaluate("(n) => { const g = window.__game, u = g.cam.update; for (let i = 0; i < n; i++) step(1, 1e-4, true); return g.engine.renderer.domElement.toDataURL('image/jpeg', 0.92); }", a.frames + (2 if i == 0 else 0)); ims.append(Image.open(io.BytesIO(base64.b64decode(d.split(',')[1]))).convert('RGB'))
                if r: print(i + 1, r)
            await b.close()
    w, h = ims[0].size; rows = -(-len(ims) // a.cols); S = Image.new('RGB', (w * a.cols, h * rows), (40, 40, 40)); [S.paste(im, ((i % a.cols) * w, (i // a.cols) * h)) for i, im in enumerate(ims)]; S.save(a.out, quality=90); print(a.out, S.size, f'{time.time()-t0:.0f} s'); [print('console:', l) for l in dict.fromkeys(logs[:10])]
asyncio.run(main())
