#!/usr/bin/env python3
"""A walk through the whole map: many small pictures in ONE run of the game, put together on numbered sheets. Built on tests/kit.py (same queue).

  python3 tests/tour.py OUTDIR PLACES.txt [--hour 14] [--rain] [--size 640x360] [--q high] [--only a,b,c*] [--cols 4] [--per 16] [--full] [--calm] [--phone] [--query x]
  PLACES.txt: one place per line, "name  x h z  tx th tz  [hour] [rain] [| JS]". h and th are heights above the ground there ("=12" = above sea level zero, not above the ground).
  The JS behind | runs before the picture (g, HWX and the helpers of kit.py are there). Prints calls and triangles of every view: compare them before and after a change (--calm: the bare world, without cars and people). --phone: as an iPhone, with --query plain in its light picture.
"""
import argparse, asyncio, base64, fnmatch, importlib.util, os, sys, time
import cv2, numpy as np
from playwright.async_api import async_playwright
here = os.path.dirname(os.path.abspath(__file__)); sp = importlib.util.spec_from_file_location('kit', here + '/kit.py'); kit = importlib.util.module_from_spec(sp); sp.loader.exec_module(kit)

SETUP = """() => { const g = window.__game, E = g.engine, S = g.sky, V3 = g.player.renderPos.constructor; g.cheats.god = true;
  const G = (x, z, h) => { if (typeof h === 'string') return +h.slice(1); let y = 0.05; try { y = g.physics.groundY(x, z, 3.2); } catch (e) {} if (!Number.isFinite(y) || y < -0.7) y = -0.68; return y + h; };
  window.__tour = async (p) => { const r = HWX.rain; if (r) { r.level = p.rain ? 1 : 0; r.left = p.rain ? 99 : 0; r.wet = p.rain ? 1 : 0; S.weather = r.level * 0.94; }
    S.hour = p.h; await S.ensureTex(S.keyIndex(p.h)); S.timeScale = 0; hour(p.h);
    const [x, h, z, tx, th, tz] = p.c; g.player.teleport(new V3(x, Math.max(0.2, G(x, z, 0) + 0.05), z), 0); g.player.c.root.visible = false;
    const c = [x, G(x, z, h), z, tx, G(tx, tz, th), tz]; cam(...c); await run(p.t || 0.8); if (p.js) { const o = await (new (Object.getPrototypeOf(async () => {}).constructor)('g', 'HWX', 'c', p.js))(g, window.HWX, c); if (Array.isArray(o)) cam(...o); }
    if (window.__calm) { for (const v of [...g.vehicles.list]) g.vehicles.remove(v); E.scene.traverse((o) => { if (o.hwChar || o.name === 'hwCrowd') o.traverse((q) => { q.layers.mask = 0; }); }); }
    hour(p.h); for (const k of [g.world.light, g.world.nature, HWX.view]) if (k && k.finish) k.finish();
    for (let i = 0; i < 3; i++) step(1, 1 / 30, true); const im = E.renderer.domElement.toDataURL('image/jpeg', 0.9), i = E.renderer.info; return [im, i.render.calls, i.render.triangles, c.map((v) => +v.toFixed(1)).join(',')]; };
  return true; }"""

def parse(path, hour, rain, only):
    out = []
    for l in open(path):
        l = l.split('#')[0] if '|' not in l else l
        if not l.strip(): continue
        a, _, js = l.partition('|'); w = a.split(); n = w[0]
        if only and not any(fnmatch.fnmatch(n, o) for o in only): continue
        c = [(v if v.startswith('=') else float(v)) for v in w[1:7]]; rest = w[7:]; h = hour
        for r in rest:
            if r == 'rain': continue
            h = float(r)
        out.append(dict(n=n, c=c, h=h, rain=rain or 'rain' in rest, js=js.strip()))
    return out

async def main():
    ap = argparse.ArgumentParser(); ap.add_argument('out'); ap.add_argument('places'); ap.add_argument('--hour', type=float, default=14); ap.add_argument('--rain', action='store_true'); ap.add_argument('--size', default='640x360'); ap.add_argument('--q', default='high')
    ap.add_argument('--only', default=''); ap.add_argument('--cols', type=int, default=4); ap.add_argument('--per', type=int, default=16); ap.add_argument('--full', action='store_true'); ap.add_argument('--calm', action='store_true'); ap.add_argument('--phone', action='store_true'); ap.add_argument('--query', default=''); ap.add_argument('--dist', default='dist'); ap.add_argument('--tag', default='sheet'); ap.add_argument('--timeout', type=int, default=540)
    a = ap.parse_args(); os.makedirs(a.out, exist_ok=True); P = parse(a.places, a.hour, a.rain, [o for o in a.only.split(',') if o]); W, H = [int(v) for v in a.size.split('x')]; d = os.path.abspath(a.dist); done = []
    q = ['manual', 'autostart', 'quick'] + (['touch'] if a.phone else [f'q={a.q}']) + ([] if a.full else ['cap=1024']) + ([a.query] if a.query else [])
    with kit.Slot(True):
        t0 = time.time(); url = f'http://127.0.0.1:{kit.serve(d)}/index.html?' + '&'.join(q); logs = []
        async with async_playwright() as p:
            b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required', '--js-flags=--max-old-space-size=3000'])
            pg = await (await b.new_context(viewport={'width': W, 'height': H}, **(dict(has_touch=True, is_mobile=True, device_scale_factor=2, user_agent=kit.IPHONE) if a.phone else {}))).new_page(); pg.set_default_timeout(a.timeout * 1000)
            pg.on('console', lambda m: logs.append(f'[{m.type}] {m.text[:300]}') if m.type == 'error' or (m.type == 'warning' and '[game]' in m.text) else None); pg.on('pageerror', lambda e: logs.append('[pageerror] ' + str(e)[:400]))
            await pg.goto(url, wait_until='commit')
            while not await pg.evaluate("() => !!window.__ready || (window.__err || null)"):
                if time.time() - t0 > 200: sys.exit('no start')
                await asyncio.sleep(0.3)
            await pg.evaluate("async () => { const s = window.__stream, end = performance.now() + 120000; if (s) { s.hurry = true; while (!s.finished && performance.now() < end) await new Promise(r => setTimeout(r, 40)); } }")
            await pg.evaluate(kit.HELPERS); await pg.evaluate(SETUP); a.calm and await pg.evaluate('() => { window.__calm = 1; const g = window.__game; g.traffic.step = g.traffic.update = g.traffic.populateParked = g.peds.update = () => {}; }'); print(f'ready after {time.time()-t0:.0f} s, {len(P)} places', flush=True)
            for i, s in enumerate(P):
                if time.time() - t0 > a.timeout: print('time is up, left out:', ' '.join(x['n'] for x in P[i:])); break
                t1 = time.time()
                try: im, calls, tris, c = await pg.evaluate('(p) => window.__tour(p)', s)
                except Exception as e: print(s['n'], 'ERROR', str(e)[:300]); continue
                f = f"{a.out}/{s['n']}.jpg"; open(f, 'wb').write(base64.b64decode(im.split(',')[1])); done.append((s['n'], f)); print(f"{s['n']:<16} {calls:5d} calls {tris/1e6:6.2f} M  {time.time()-t1:4.1f} s  {c}", flush=True)
            bad = await pg.evaluate("() => { const r = window.__game.engine.renderer, l = r.getContext(); return r.info.programs.filter((p) => p.program && !l.getProgramParameter(p.program, 35714)).map((p) => p.name).join(' ') }")
            if bad: print('BROKEN SHADERS', bad)
            await b.close()
    for l in dict.fromkeys(logs): print(l)
    for k in range(0, len(done), a.per):
        im = []
        for n, f in done[k:k + a.per]:
            m = cv2.imread(f); m = cv2.resize(m, (480, round(480 * H / W)), interpolation=cv2.INTER_AREA)
            for col, w in (((0, 0, 0), 4), ((255, 255, 255), 1)): cv2.putText(m, n, (6, 20), 0, .6, col, w, cv2.LINE_AA)
            im.append(m)
        while len(im) % a.cols: im.append(np.zeros_like(im[0]))
        o = f'{a.out}/{a.tag}{k // a.per + 1}.jpg'; cv2.imwrite(o, np.vstack([np.hstack(im[i:i + a.cols]) for i in range(0, len(im), a.cols)]), [1, 86]); print(o)
if __name__ == '__main__': asyncio.run(main())
