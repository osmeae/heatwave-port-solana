#!/usr/bin/env python3
"""HEATWAVE test kit. Serves a built dist folder itself and drives headless Chrome (software GPU, no real frame rates!).
There is one first-come-first-served queue for the whole machine (2 cores, 6 GB): one run that draws, or two logic runs. Never start your own Chrome.

  python3 tests/kit.py js  'JS or @file.js' [--q low] [--hour 12]           ~12 s. Runs JS in the game, nothing is drawn. Prints what it returns.
  python3 tests/kit.py shot A.jpg 'JS' [B.jpg 'JS2' ...] [--q high] [--hour 17.5] [--size 960x540] [--steps 4] [--hud] [--crop x,z,radius]
                                                                            ~25 s + ~6 s per picture: put several pictures in ONE run.
                                                                            JS sets the scene up, then N frames are drawn, then the picture.
                                                                            --settle 0: no 0.3 s of game time between the JS and the picture (for strips of a movement).
                                                                            --crop builds only the lots around a spot (much faster close-ups).
  python3 tests/kit.py boot [--q high] [--touch] [--size 640x360]           ~25 s. Starts like a player does, prints the loading steps and errors.
Common: --dist DIR (default ./dist)  --query 'extra=1&x=2'  --timeout SEC (default 420)  --errors (every console error)
        --draw (js mode with drawing)  --full (full-size textures; default caps them at 1024 px)  --touch (phone)  --ua iphone|oldphone|TEXT  --dpr 3

Inside JS (async function body or an arrow function): g = window.__game, HWX = window.HWX, and these helpers:
  step(n, dt=1/30, draw=false)   advance the game n frames, WITHOUT drawing by default (fast: thousands of frames are fine)
  await run(seconds, fn)         advance game time in small slices (lets async loading finish); fn(t) runs every frame, return false to stop
  key('w', true/false), mouse(0|2, true/false)      hold / release a key or mouse button
  cam(x,y,z, tx,ty,tz)           pin the camera (free camera for pictures); cam(null) gives it back to the game
  hour(h)                        set the time of day (0-24)
  near(kind, dist)               list vehicles near the player
Return a string or JSON. Keep output short.
"""
IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1'
import argparse, asyncio, fcntl, functools, http.server, json, os, socketserver, sys, threading, time
from playwright.async_api import async_playwright

def serve(d):
    class H(http.server.SimpleHTTPRequestHandler):
        def log_message(self, *a): pass
        def end_headers(self): self.send_header('Cache-Control', 'no-store'); super().end_headers()
    class S(socketserver.ThreadingTCPServer): allow_reuse_address = True; daemon_threads = True
    s = S(('127.0.0.1', 0), functools.partial(H, directory=d)); threading.Thread(target=s.serve_forever, daemon=True).start(); return s.server_address[1]

class Slot:
    """Machine-wide first-come-first-served queue by memory: all commands together may use 6 GB, and going over kills processes.
    A run that draws counts 4.4 GB (so it runs alone), a logic run 2.1 GB (two at a time)."""
    DIR, CAP = '/tmp/heatwave_queue', 5700
    def __init__(self, heavy): self.need = 4400 if heavy else 2100
    def _all(self, kind):
        out = []
        for n in os.listdir(self.DIR):
            p = n.split('_')
            if p[0] != kind: continue
            if not os.path.exists(f'/proc/{p[2]}'):
                try: os.remove(f'{self.DIR}/{n}')
                except OSError: pass
                continue
            out.append((int(p[1]), int(p[2]), int(p[3])))
        return sorted(out)
    def __enter__(self):
        os.makedirs(self.DIR, exist_ok=True); t = time.time_ns(); pid = os.getpid(); told = False
        w = f'{self.DIR}/w_{t}_{pid}_{self.need}'; open(w, 'w').close(); self.r = f'{self.DIR}/r_{t}_{pid}_{self.need}'
        while True:
            with open('/tmp/heatwave_queue.lock', 'w') as f:
                fcntl.flock(f, fcntl.LOCK_EX); ws = self._all('w')
                if ws and ws[0][1] == pid and sum(x[2] for x in self._all('r')) + self.need <= self.CAP:
                    os.rename(w, self.r); return self
            if not told and time.time_ns() - t > 20e9: print(f'(waiting for a free test slot, {[x[1] for x in ws].index(pid)} ahead)', flush=True); told = True
            time.sleep(0.5)
    def __exit__(self, *a):
        try: os.remove(self.r)
        except OSError: pass

HELPERS = """(() => {
  const g = window.__game;
  window.HWX = window.HWX || globalThis.HWX;
  window.step = (n = 1, dt = 1 / 30, draw = false) => { window.__step(n, dt, !draw); };
  window.run = async (sec, fn) => { const n = Math.round(sec * 30); for (let i = 0; i < n; i++) { window.__step(1, 1 / 30, true); if (fn && fn(i / 30) === false) break; if (i % 10 === 0) await new Promise((r) => setTimeout(r, 0)); } };
  window.key = (k, d = true) => window.__key(k, d); window.mouse = (b, d = true) => window.__mouse(b, d);
  window.hour = (h) => { g.sky.hour = h; g.sky.update(0, true); };
  const real = g.cam.update.bind(g.cam); let pin = null;
  g.cam.update = (dt, inp) => { if (!pin) return real(dt, inp); const c = g.engine.camera; c.position.set(pin[0], pin[1], pin[2]); c.lookAt(pin[3], pin[4], pin[5]); c.updateMatrixWorld(); };
  window.cam = (...a) => { pin = a[0] == null ? null : a; };
  window.near = (kind, dist = 60) => g.vehicles.list.filter((v) => (!kind || v.type === kind) && v.group.position.distanceTo(g.player.renderPos) < dist).map((v) => v.type + '@' + v.group.position.toArray().map((x) => x.toFixed(0)));
  return true;
})()"""

def wrap(js):
    if js.startswith('@'): js = open(js[1:]).read()
    s = js.strip()
    if s.startswith('(') or s.startswith('async (') or s.startswith('() =>') or s.startswith('async () =>'): return s.rstrip(';')
    return 'async () => { const g = window.__game, HWX = window.HWX; ' + s + (' }' if ('return' in s or ';' in s) else ' }')

async def main():
    ap = argparse.ArgumentParser(); ap.add_argument('cmd'); ap.add_argument('args', nargs='*')
    ap.add_argument('--q', default=None); ap.add_argument('--hour', default=None); ap.add_argument('--size', default=None); ap.add_argument('--dist', default='dist'); ap.add_argument('--query', default='')
    ap.add_argument('--settle', type=float, default=0.3); ap.add_argument('--steps', type=int, default=4); ap.add_argument('--timeout', type=int, default=420); ap.add_argument('--touch', action='store_true'); ap.add_argument('--ua', default=''); ap.add_argument('--dpr', type=float, default=1); ap.add_argument('--hud', action='store_true'); ap.add_argument('--errors', action='store_true'); ap.add_argument('--draw', action='store_true'); ap.add_argument('--full', action='store_true'); ap.add_argument('--crop', default=None); ap.add_argument('--early', action='store_true')
    a = ap.parse_args(); d = os.path.abspath(a.dist)
    if not os.path.exists(d + '/index.html'): sys.exit(f'no build in {d}: run npm run build first')
    W, H = [int(x) for x in (a.size or ('1280x720' if a.cmd == 'shot' else '640x360')).split('x')]
    q = ([] if a.cmd == 'boot' else ['manual', 'autostart']) + ([f'q={a.q}'] if a.q else (['q=low'] if a.cmd == 'js' else [])) + ([f'hour={a.hour}'] if a.hour else []) + (['touch'] if a.touch else []) + (['nodraw'] if a.cmd == 'js' and not a.draw else []) + (['quick'] if a.cmd == 'shot' else []) + ([f'crop={a.crop}'] if a.crop else []) + ([] if a.full or a.cmd == 'boot' else ['cap=512' if a.cmd == 'js' and not a.draw else 'cap=1024']) + ([a.query] if a.query else [])
    with Slot(a.cmd != 'js' or a.draw):
        port = serve(d); url = f'http://127.0.0.1:{port}/index.html?' + '&'.join(q); t0 = time.time(); logs = []
        async with async_playwright() as p:
            b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required', '--js-flags=--max-old-space-size=3000'])
            cx = await b.new_context(viewport={'width': W, 'height': H}, has_touch=a.touch, is_mobile=a.touch, device_scale_factor=a.dpr, **({'user_agent': {'iphone': IPHONE, 'oldphone': IPHONE.replace('18_1', '15_8').replace('18.1', '15.8')}.get(a.ua, a.ua)} if a.ua else {})); pg = await cx.new_page(); pg.set_default_timeout(a.timeout * 1000)
            def on(m):
                if m.type == 'error' or (m.type == 'warning' and '[game]' in m.text): logs.append(f'[{m.type}] {m.text[:400]}')
            pg.on('console', on); pg.on('pageerror', lambda e: logs.append('[pageerror] ' + str(e)[:500]))
            try:
                await pg.goto(url, wait_until='commit'); last = None
                while True:
                    try: s = await asyncio.wait_for(pg.evaluate("() => [(document.getElementById('lstat')||{}).textContent, !!window.__ready, window.__err||null]"), a.timeout)
                    except Exception as e: s = ['(page busy ' + type(e).__name__ + ')', False, None]
                    if a.cmd == 'boot' and s != last: print(f'{time.time()-t0:6.1f}s {s[0]}{"  READY" if s[1] else ""}', flush=True); last = s
                    if s[1] or s[2] or time.time() - t0 > a.timeout: break
                    await asyncio.sleep(0.25)
                if s[2] or not s[1]: print('BOOT FAILED:', s[2] or s[0]); print('\n'.join(logs[:12])); await b.close(); sys.exit(1)
                if a.cmd == 'boot':
                    await asyncio.sleep(3); print('after 3 s:', await pg.evaluate("() => { const g = window.__game, i = g.engine.renderer.info; return JSON.stringify({ state: g.state, fps: Math.round(g.fps||0), quality: g.engine.qualityName, calls: i.render.calls, tris: i.render.triangles, programs: i.programs.length, textures: i.memory.textures }) }"))
                else:
                    if '--early' not in sys.argv: await pg.evaluate("async () => { const s = window.__stream, end = performance.now() + 120000; if (s) { s.hurry = true; while (!s.finished && performance.now() < end) await new Promise(r => setTimeout(r, 40)); } }")  # everything that loads in the background is there
                    await pg.evaluate(HELPERS)
                    if a.cmd == 'js':
                        r = await pg.evaluate(wrap(a.args[0])); print(r if isinstance(r, str) else json.dumps(r, indent=1))
                    elif a.cmd == 'shot':
                        if not a.hud: await pg.add_style_tag(content='#hud,#hwtag,.tc,.hw-chip,[class^="hwl-"],[id^="hwl"]{display:none!important}')
                        for i in range(0, len(a.args), 2):
                            out, js = a.args[i], a.args[i + 1]; r = await pg.evaluate(wrap(js)); a.settle and await pg.evaluate(f'() => run({a.settle})')
                            for k in range(a.steps): await pg.evaluate('() => step(1, 1/30, true)')
                            await pg.screenshot(path=out, timeout=a.timeout * 1000); inf = await pg.evaluate("() => { const i = window.__game.engine.renderer.info; return i.render.calls + ' calls, ' + (i.render.triangles/1e6).toFixed(2) + 'M tris, ' + i.programs.length + ' programs' + ((b) => b.length ? '  BROKEN SHADERS: ' + b.join(' | ') : '')(i.programs.filter((p) => p.program && !window.__game.engine.renderer.getContext().getProgramParameter(p.program, 35714)).map((p) => p.name + ' ' + (window.__game.engine.renderer.getContext().getProgramInfoLog(p.program) || '').slice(0, 160))) }")
                            print(out, inf, '' if r is None else r)
            except Exception as e: print('TEST ERROR:', str(e)[:1500])
            seen = []
            for l in logs:
                if l not in seen: seen.append(l)
            if seen: print(f'--- {len(seen)} distinct console errors'); print('\n'.join(seen[:200 if a.errors else 8]))
            await b.close()
if __name__ == '__main__': asyncio.run(main())
