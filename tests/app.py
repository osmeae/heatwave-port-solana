#!/usr/bin/env python3
"""The web version as an app: python3 tests/app.py [--dist dist-web]      (build it first: npm run build:web)
Serves it below a folder name like GitHub Pages does and plays through: first visit, everything stored, server gone, start without it, an update, an update that
breaks off half way, full screen by button and key, Escape, the window that explains installing on every kind of browser."""
import asyncio, functools, http.server, json, os, shutil, socketserver, sys, threading
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import HELPERS, Slot
from playwright.async_api import async_playwright
DIST = sys.argv[sys.argv.index('--dist') + 1] if '--dist' in sys.argv else 'dist-web'; ROOT = '/tmp/hw_site'; SUB = 'heatwave-port-solana'; HITS = []; MODE = {'block': None}
TYPES = {'.webmanifest': 'application/manifest+json', '.wasm': 'application/wasm', '.js': 'text/javascript', '.webp': 'image/webp', '.woff2': 'font/woff2'}
class H(http.server.SimpleHTTPRequestHandler):
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map, **TYPES}
    def log_message(self, *a): pass
    def do_GET(self):
        HITS.append(self.path)
        if MODE['block'] and MODE['block'](self.path): self.close_connection = True; return
        super().do_GET()
    def end_headers(self): self.send_header('Cache-Control', 'max-age=600'); super().end_headers()
class S(socketserver.ThreadingTCPServer): allow_reuse_address = True; daemon_threads = True
def serve(port=0):
    s = S(('127.0.0.1', port), functools.partial(H, directory=ROOT)); threading.Thread(target=s.serve_forever, daemon=True).start(); return s
bad = 0
def ok(name, good, info=''):
    global bad; bad += not good; print(('ok   ' if good else 'FAIL ') + name, info, flush=True)
def deploy(change=None):
    shutil.rmtree(ROOT, ignore_errors=True); shutil.copytree(DIST, f'{ROOT}/{SUB}')
    if not change: return
    d = f'{ROOT}/{SUB}/'; L = json.load(open(d + 'offline.json')); old = L['build']; p = open(d + 'index.html').read()
    f = next(x for x in L['files'] if x[0].startswith('assets/misc/prints.jpg')); new = f[0].split('?')[0] + '?id=' + change; f[0] = new; L['build'] = change
    json.dump(L, open(d + 'offline.json', 'w')); open(d + 'index.html', 'w').write(p.replace(old, change)); return old
async def main():
    deploy(); srv = serve(); port = srv.server_address[1]; url = f'http://127.0.0.1:{port}/{SUB}/'; prof = '/tmp/hw_prof'; shutil.rmtree(prof, ignore_errors=True)
    args = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--disable-dev-shm-usage', '--mute-audio']
    async with async_playwright() as pw:
        cx = await pw.chromium.launch_persistent_context(prof, executable_path='/usr/bin/google-chrome', headless=True, args=args, viewport={'width': 640, 'height': 360})
        async def visit(q='?q=low&manual&nodraw'): # nothing is drawn (no graphics card here); play() moves the game on
            pg = await cx.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)[:200])); pg.errs = errs
            await pg.goto(url + q, wait_until='commit')
            for _ in range(240):
                await asyncio.sleep(0.5)
                try:
                    if await pg.evaluate('!!document.querySelector(".ttl .play")'): break
                except Exception: pass
            await pg.evaluate(HELPERS); return pg
        play = lambda pg, sec: pg.evaluate('(s) => run(s)', sec)
        state = lambda pg: pg.evaluate('[HWX.app && HWX.app.state, HWX.app && HWX.app.why, __hwWeb.build]')
        async def fill(pg, want='ready'):
            for _ in range(200):
                s = await state(pg)
                if s[0] == want: return s
                await asyncio.sleep(0.5)
            return s
        async def boxes(pg): return await pg.evaluate("(async () => { const o = {}; for (const n of await caches.keys()) o[n] = (await (await caches.open(n)).keys()).map((r) => r.url); return o; })()")
        pg = await visit(); ok('first visit reaches the title', await pg.evaluate('!!document.querySelector(".ttl .play")')); print('     buttons:', await pg.evaluate("[...document.querySelectorAll('.ttl .lnk button')].map((b) => b.textContent)"))
        s = await fill(pg); b = await boxes(pg); n = len(json.load(open(f'{ROOT}/{SUB}/offline.json'))['files']); ok('everything is stored', s[0] == 'ready' and len(b.get('heatwave-app', [])) == n + 1, f"{s} {len(b.get('heatwave-app', []))} of {n} + page")
        # the browser itself says whether it would install it
        cdp = await cx.new_cdp_session(pg); r = await cdp.send('Page.getInstallabilityErrors'); m = await cdp.send('Page.getAppManifest'); ok('the browser finds nothing wrong with installing', not [e for e in r['installabilityErrors'] if e['errorId'] != 'in-incognito'] and not m.get('errors'), json.dumps([r['installabilityErrors'], m.get('errors')])[:300])
        # full screen
        await pg.click('[data-full]'); await asyncio.sleep(1.5); fs = await pg.evaluate("[!!document.fullscreenElement, document.querySelector('[data-full]').textContent]"); ok('full screen by the button', fs == [True, 'Leave full screen'], fs)
        await pg.keyboard.press('l'); await asyncio.sleep(1.5); fs = await pg.evaluate("[!!document.fullscreenElement, document.querySelector('[data-full]').textContent, localStorage.hwFull]"); ok('out again by the key', fs == [False, 'Full screen', '0'], fs)
        await pg.keyboard.press('l'); await asyncio.sleep(1); await pg.click('.ttl .play'); await play(pg, 3); await asyncio.sleep(1); fs = await pg.evaluate("[!!document.fullscreenElement, __game.state, !!document.pointerLockElement, __game.paused]"); ok('playing in full screen, the mouse belongs to the game', fs == [True, 'play', True, False], fs)
        await pg.keyboard.press('Escape'); await play(pg, 0.3); await asyncio.sleep(1); fs = await pg.evaluate("[!!document.fullscreenElement, __game.paused, !!document.pointerLockElement, (document.querySelector('.pm-r[data-s=full] .pm-o span') || {}).textContent]"); ok('Escape opens the menu, full screen stays', fs == [True, True, False, 'On'], fs)
        await pg.click('.pm-r[data-s="full"] [data-d="1"]'); await asyncio.sleep(1.5); fs = await pg.evaluate("[!!document.fullscreenElement, document.querySelector('.pm-r[data-s=full] .pm-o span').textContent]"); ok('off in the settings', fs == [False, 'Off'], fs)
        ok('no page errors', not pg.errs, pg.errs); await pg.close()
        # server gone
        srv.shutdown(); srv.server_close(); pg = await visit(); t = await pg.evaluate("[!!document.querySelector('.ttl .play'), !!navigator.serviceWorker.controller]"); ok('starts with the server gone', t == [True, True], t)
        await pg.click('.ttl .play'); await play(pg, 40); await asyncio.sleep(2); await play(pg, 5); t = await pg.evaluate("[__game.state, [...__game.assets.failed], !!HWX.west && !HWX.west.err]"); ok('plays with the server gone, no file missing', t[0] == 'play' and t[1] == [] and t[2], t); ok('no page errors', not pg.errs, pg.errs); await pg.close()
        # an update that breaks off half way: the old version must still start afterwards
        old = deploy('aaaaaaaa01'); MODE['block'] = lambda p: 'prints.jpg' in p and 'aaaaaaaa01' in p; srv = serve(port); pg = await visit(); s = await fill(pg, 'failed'); ok('the update arrives at once', s[2] == 'aaaaaaaa01', s); await pg.close(); srv.shutdown(); srv.server_close()
        pg = await visit(); s = await state(pg); ok('update not complete: offline the old version starts', s[2] == old, s); await pg.close()
        MODE['block'] = None; HITS.clear(); srv = serve(port); pg = await visit(); s = await fill(pg); b = await boxes(pg); u = b['heatwave-app']; got = [h for h in HITS if '/assets/' in h]; ok('then complete: only the changed file is downloaded, the old copy is gone', s[0] == 'ready' and len(got) <= 2 and len(u) == n + 1 and sum('prints.jpg' in x for x in u) == 1, f'{s} downloads {got}'); await pg.close(); srv.shutdown(); srv.server_close()
        pg = await visit(); s = await state(pg); ok('offline the new version starts', s[2] == 'aaaaaaaa01', s); await pg.close(); await cx.close()
    print('all good' if not bad else f'{bad} FAILED')
with Slot(True): asyncio.run(main())
