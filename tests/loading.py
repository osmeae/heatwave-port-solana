#!/usr/bin/env python3
"""HEATWAVE loading tests: how long a start takes, what it downloads, how long the page freezes, and what happens when things go wrong.
Uses the same machine-wide queue as kit.py. Frame rates and compile times here come from a software GPU: compare runs, not absolute numbers.

  python3 tests/loading.py measure [--q high] [--hour 9] [--out file.json] [--kbps 0] [--play 20]   what a start costs, step by step
  python3 tests/loading.py cases [name ...] [--list]                                                failure cases, PASS/FAIL per case
Common: --dist DIR  --size 640x360  --touch  --timeout SEC
"""
import argparse, asyncio, json, os, re, sys, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import IPHONE, Slot, serve, HELPERS, wrap
from playwright.async_api import async_playwright

ARGS = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required', '--js-flags=--max-old-space-size=3000', '--enable-precise-memory-info']

# runs before the page's own code: records loading texts, long tasks, breadcrumbs and shader programs without touching the game
PROBE = """(() => {
  const M = window.__M = { text: [], long: [], crumbs: [], progs: 0, compile: 0, tex: 0, texMs: 0, firstDraw: 0 };
  performance.setResourceTimingBufferSize(2000);
  try { new PerformanceObserver((l) => { for (const e of l.getEntries()) M.long.push([Math.round(e.startTime), Math.round(e.duration)]); }).observe({ type: 'longtask', buffered: true }); } catch {}
  try { const set = Storage.prototype.setItem; Storage.prototype.setItem = function (k, v) { if (k === 'hwBC') M.crumbs.push([Math.round(performance.now()), String(v).split('|').pop()]); return set.apply(this, arguments); }; } catch {}
  let last = '';
  const look = () => { const s = document.getElementById('lstat'), f = document.getElementById('lfill'); const t = s ? s.textContent : ''; if (t && t !== last) { last = t; M.text.push([Math.round(performance.now()), t, f ? f.style.width : '']); } };
  document.addEventListener('DOMContentLoaded', () => { look(); new MutationObserver(look).observe(document.body, { subtree: true, childList: true, characterData: true }); });
  const P = window.WebGL2RenderingContext && WebGL2RenderingContext.prototype;
  if (P) {
    const lp = P.linkProgram; P.linkProgram = function (p) { M.progs++; return lp.call(this, p); };
    for (const k of ['texImage2D', 'texSubImage2D', 'texStorage2D']) { const f = P[k]; P[k] = function (...a) { const t = performance.now(); const r = f.apply(this, a); { const d = performance.now() - t; M.texMs += d; if (d > 30) M.slow.push([Math.round(t), Math.round(d), k]); } if (k !== 'texStorage2D') M.tex++; return r; }; }
    // calls that make the page wait for the graphics card
    M.slow = []; const D = Object.getOwnPropertyDescriptors(P); for (const k in D) { const f = D[k].value; if (typeof f !== 'function' || /^(texImage2D|texSubImage2D|texStorage2D|linkProgram|draw)/.test(k)) continue; P[k] = function (...a) { const t = performance.now(), r = f.apply(this, a), d = performance.now() - t; if (d > 30) M.slow.push([Math.round(t), Math.round(d), k]); return r; }; }
    for (const k of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced']) { const f = P[k]; P[k] = function (...a) { if (!M.firstDraw) M.firstDraw = performance.now(); return f.apply(this, a); }; }
  }
})();"""

async def launch(p): return await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=ARGS)

def rss_mb():
    """memory of all Chrome processes, MB (proportional set size, so shared pages count once)"""
    t = 0
    for d in os.listdir('/proc'):
        if not d.isdigit(): continue
        try:
            if 'chrome' not in open(f'/proc/{d}/comm').read(): continue
            m = re.search(r'^Pss:\s+(\d+)', open(f'/proc/{d}/smaps_rollup').read(), re.M); t += int(m.group(1)) if m else 0
        except OSError: pass
    return t // 1024

async def wait_ready(pg, timeout, t0=None, on=None):
    """polls like a watcher outside the page; returns (state, seconds). state: ready | error | timeout"""
    t0 = t0 or time.time(); last = None
    while time.time() - t0 < timeout:
        try: s = await asyncio.wait_for(pg.evaluate("() => [(document.getElementById('lstat')||{}).textContent||'', !!window.__ready, window.__err||null]"), 60)
        except Exception as e: s = ['(page busy ' + type(e).__name__ + ')', False, None]
        if on and s != last: on(time.time() - t0, s)
        last = s
        if s[1]: return 'ready', time.time() - t0
        if s[2]: return 'error', time.time() - t0
        await asyncio.sleep(0.2)
    return 'timeout', time.time() - t0

def kind(name):
    n = name.split('?')[0]
    if n.endswith('.gltf.json') or '/bin/' in n: return 'models'
    for k, e in (('code', '.js'), ('physics (wasm)', '.wasm'), ('data', '.json'), ('style', '.css'), ('fonts', '.woff2'), ('fonts', '.woff')):
        if n.endswith(e): return k
    if n.endswith(('.webp', '.jpg', '.png')): return 'skies' if '/sky/' in n else 'pictures'
    return 'page'

async def measure(a):
    W, H = [int(x) for x in a.size.split('x')]
    q = [x for x in ([f'q={a.q}'] if a.q else []) + ([f'hour={a.hour}'] if a.hour else []) + (['touch'] if a.touch else []) + ([a.query] if a.query else [])]
    with Slot(True):
        port = serve(os.path.abspath(a.dist)); url = f'http://127.0.0.1:{port}/index.html' + ('?' + '&'.join(q) if q else '')
        async with async_playwright() as p:
            b = await launch(p); cx = await b.new_context(viewport={'width': W, 'height': H}, has_touch=a.touch, is_mobile=a.touch); pg = await cx.new_page(); pg.set_default_timeout(a.timeout * 1000)
            errs = []; pg.on('pageerror', lambda e: errs.append('[pageerror] ' + str(e)[:300])); pg.on('console', lambda m: m.type == 'error' and errs.append('[error] ' + m.text[:300]))
            if a.kbps:
                c = await cx.new_cdp_session(pg); await c.send('Network.enable'); await c.send('Network.emulateNetworkConditions', {'offline': False, 'latency': 40, 'downloadThroughput': a.kbps * 125, 'uploadThroughput': a.kbps * 60})
            await pg.add_init_script(PROBE); t0 = time.time(); await pg.goto(url, wait_until='commit')
            st, sec = await wait_ready(pg, a.timeout, t0, (lambda t, s: print(f'  {t:6.1f}s {s[0]}{"  READY" if s[1] else ""}', flush=True)) if a.v else None)
            await asyncio.sleep(1.5); mem = rss_mb()
            r = await pg.evaluate("""() => { const M = window.__M, g = window.__game, i = g && g.engine.renderer.info; return { M, boot: window.__boot || null, now: performance.now(),
              res: performance.getEntriesByType('resource').map((e) => [e.name.replace(location.origin, ''), Math.round(e.startTime), Math.round(e.responseEnd), e.encodedBodySize || e.decodedBodySize || 0]),
              heap: performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1e6) : 0, quality: g && g.engine.qualityName, programs: i && i.programs.length, textures: i && i.memory.textures, geometries: i && i.memory.geometries, calls: i && i.render.calls, tris: i && i.render.triangles, err: window.__err || null } }""")
            r['ready'] = round(sec, 1); r['state'] = st; r['rss'] = mem
            if a.play and st == 'ready':
                await pg.evaluate("() => { window.__game.start(); }"); t1 = await pg.evaluate("performance.now()"); await asyncio.sleep(a.play)
                r['play'] = await pg.evaluate("""(t1) => { const g = window.__game, i = g.engine.renderer.info; return { long: window.__M.long.filter((x) => x[0] > t1), programs: i.programs.length, textures: i.memory.textures, res: performance.getEntriesByType('resource').map((e) => [e.name.replace(location.origin, ''), Math.round(e.startTime), Math.round(e.responseEnd), e.encodedBodySize || 0]) } }""", t1); r['rssPlay'] = rss_mb()
            r['stream'] = await pg.evaluate("() => window.__stream ? { done: window.__stream.done, finished: window.__stream.finished, miss: window.__hwMiss || 0 } : null")
            await b.close()
    report(r, errs)
    if a.out: json.dump(r, open(a.out, 'w'))

def report(r, errs):
    M = r['M']; ready = next((t for t, c in reversed(M['crumbs']) if c.startswith('ready')), None) or r['ready'] * 1000
    print(f"state {r['state']} after {r['ready']} s (page clock {ready/1000:.1f} s) | quality {r['quality']} | programs {r['programs']} live, {M['progs']} linked | textures {r['textures']} ({M['tex']} uploads, {M['texMs']:.0f} ms in upload calls) | geometries {r['geometries']}")
    print(f"memory: JS heap {r['heap']} MB, all Chrome processes {r['rss']} MB | {r['calls']} draw calls, {(r['tris'] or 0)/1e6:.2f} M triangles")
    by = {}
    for n, s, e, z in r['res']:
        if e <= ready + 50: k = by.setdefault(kind(n), [0, 0]); k[0] += 1; k[1] += z
    print('downloaded before play: ' + ', '.join(f"{k} {v[1]/1e6:.2f} MB ({v[0]})" for k, v in sorted(by.items(), key=lambda x: -x[1][1])) + f" = {sum(v[1] for v in by.values())/1e6:.2f} MB in {sum(v[0] for v in by.values())} files")
    if r.get('boot'):
        print('step                         start     took   longest block')
        for s in r['boot']['steps']:
            t0, t1 = s['t0'], s.get('t1') or r['now']; L = [d for t, d in M['long'] if t0 - 5 <= t < t1]
            print(f"  {s['name'][:26]:26} {t0/1000:6.2f}s {(t1-t0)/1000:7.2f}s {max(L or [0]):6} ms  ({sum(L)} ms in {len(L)}) {s.get('note') or ''}")
    else:
        c = [(t, x) for t, x in M['crumbs']]
        print('breadcrumb                       at      until next   longest block')
        for i, (t, x) in enumerate(c):
            t1 = c[i + 1][0] if i + 1 < len(c) else r['now']; L = [d for s, d in M['long'] if t - 5 <= s < t1]
            print(f"  {x[:30]:30} {t/1000:6.2f}s {(t1-t)/1000:9.2f}s {max(L or [0]):8} ms  ({sum(L)} ms in {len(L)})")
    if r.get('boot') and r['boot'].get('hooks'): print('feature starts over 40 ms (number in HWX.boot, ms): ' + ', '.join(f'{i}:{ms}' for i, ms in r['boot']['hooks'] if ms > 40))
    if r.get('stream'): print('stream: ' + ', '.join(f'{n.split("/")[-1][:24]} {t}' for n, t in r['stream']['done'])[:900], '| finished' if r['stream']['finished'] else '| still running', '| missed pictures', r['stream']['miss'])
    if M.get('slow'): print('waiting for the graphics card: ' + ', '.join(f'{k} {d}@{t/1000:.1f}' for t, d, k in sorted(M['slow'], key=lambda x: -x[1])[:10]))
    Z = sorted(M['long'], key=lambda x: -x[1])[:12]; print('longest freezes (ms @ s): ' + ', '.join(f'{d}@{t/1000:.1f}' for t, d in Z) + f" | {len([1 for t, d in M['long'] if d > 150])} over 150 ms before/at the title")
    if r.get('play'):
        L = r['play']['long']; print(f"playing: programs {r['play']['programs']}, textures {r['play']['textures']}, longest freeze {max([d for t, d in L] or [0])} ms, {len(L)} long tasks, memory {r.get('rssPlay')} MB")
    if errs: print(f'--- {len(errs)} console errors'); print('\n'.join(sorted(set(errs))[:10]))

# ---------------- failure cases ----------------
# init: runs in the page before the game · route: (what, how) network trouble · check(r): what must be true. Every case must end playable or with a clear message.
STORE_OFF = """for (const k of ['localStorage', 'sessionStorage', 'indexedDB', 'caches']) Object.defineProperty(window, k, { configurable: true, get() { throw new DOMException('The operation is insecure.', 'SecurityError'); } });"""
HIDDEN = """let hid = true; Object.defineProperty(document, 'hidden', { get: () => hid }); Object.defineProperty(document, 'visibilityState', { get: () => (hid ? 'hidden' : 'visible') });
  const raf = window.requestAnimationFrame.bind(window), st = window.setTimeout.bind(window), wait = []; window.requestAnimationFrame = (f) => (hid ? (wait.push(f), 1e6 + wait.length) : raf(f)); window.setTimeout = (f, ms, ...a) => st(f, hid ? Math.max(1000, ms || 0) : ms, ...a);
  window.__show = () => { hid = false; document.dispatchEvent(new Event('visibilitychange')); for (const f of wait.splice(0)) raf(f); };"""
LOSE = """const go = setInterval(() => { const c = document.getElementById('gl'), s = document.getElementById('lstat'); if (sessionStorage.lost || !c || !s || !/Parking|Filling|Preparing/.test(s.textContent)) return; const g = c.getContext('webgl2'); if (!g) return; sessionStorage.lost = 1; clearInterval(go); g.getExtension('WEBGL_lose_context').loseContext(); }, 20);"""
def once(marks): return "if (!sessionStorage.n) { sessionStorage.n = 1; const L = localStorage; " + '; '.join('L.' + m.strip() for m in re.split(r", (?=hw)", marks)) + '; }'
CASES = {
  'normal': dict(note='nothing wrong', check=lambda r: r['ready'] and not r['help']),
  'missing files': dict(route=[('asphalt_01_diff', 404), ('fire_hydrant', 404), ('Sports_Male_01', 404), ('waternormals', 404)], check=lambda r: r['ready']),
  'missing player': dict(route=[('Male_Adult_04', 404)], check=lambda r: r['ready'] and r['me'] != 'Male_Adult_04'),
  'hanging files': dict(route=[('concrete_pavement_diff', 'hang'), ('metal_trash_can', 'hang'), ('syferfontein_6d', 'hang')], limit=150, check=lambda r: r['ready']),
  'no wasm file': dict(route=[('.wasm', 404)], check=lambda r: r['ready'] and r['wasm'] == 'packed copy'),
  'wasm hangs': dict(route=[('.wasm', 'hang')], limit=150, check=lambda r: r['ready'] and r['wasm'] == 'packed copy'),
  'wasm wrong type': dict(route=[('.wasm', 'text')], check=lambda r: r['ready'] and r['wasm'] == 'download'),
  'no WebAssembly': dict(init="Object.defineProperty(window, 'WebAssembly', { value: undefined });", message=True, check=lambda r: 'WebAssembly' in r['text'] and r['again']),
  'no WebGL': dict(init="const g = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (k, ...a) { return /webgl/.test(k) ? null : g.call(this, k, ...a); };", message=True, check=lambda r: 'WebGL' in r['text'] and 'graphics acceleration' in r['msg']),
  'storage blocked': dict(init=STORE_OFF, check=lambda r: r['ready']),
  'workers and decoder blocked': dict(init="window.Worker = function () { throw new Error('blocked'); }; window.createImageBitmap = () => Promise.reject(new Error('blocked'));", check=lambda r: r['ready']),
  'code missing': dict(route=[('/features-', 404)], message=True, check=lambda r: 'could not be downloaded' in r['text'] and r['again']),
  'network drops': dict(offline=(0.6, 14.0), kbps=30000, check=lambda r: r['ready'] and any('No internet' in t for t in r['texts'])),
  'slow network': dict(kbps=8000, limit=150, check=lambda r: r['ready'] and any('MB' in t for t in r['texts'])),
  'very slow start': dict(init="const f = performance.now.bind(performance); performance.now = () => f() * 6;", route=[('clips.json', 'slow')], peek=True, check=lambda r: r['help'] and r['light']),
  'driver reset': dict(init=LOSE, reloads=True, check=lambda r: r['ready'] and r['safe'] and any('driver restarted' in t for t in r['texts'])),
  'crash while loading': dict(init="if (!sessionStorage.n) { sessionStorage.n = 1; localStorage.setItem('hwBoot', '1'); localStorage.setItem('hwBC', 'x|Building @3s'); }", q='', check=lambda r: r['ready'] and 'did not finish' in r['note'] and r['soft']),
  'crashed twice': dict(init="if (!sessionStorage.n) { sessionStorage.n = 1; localStorage.setItem('hwBoot', '1'); localStorage.setItem('hwSafe', 'd'); }", q='', check=lambda r: r['ready'] and r['safe'] and 'did not finish' in r['note']),
  'hidden tab': dict(init=HIDDEN, limit=200, check=lambda r: r['ready']),
  'phone': dict(touch=True, size='390x844', check=lambda r: r['ready'] and r['quality'] == 'low'),
  'phone, storage blocked': dict(touch=True, size='844x390', init=STORE_OFF, check=lambda r: r['ready']),
  # iPhones and the like: the fine picture first; after a start that was lost the plain one, and the lightest only when that is lost too
  'iphone': dict(phone=True, check=lambda r: r['ready'] and r['rich'] and not r['safe'] and r['quality'] == 'high'),
  'iphone, first start lost': dict(phone=True, init=once("hwGen='4', hwBoot='fine1', hwRich='open:0:0:' + (Date.now() - 3000)"), check=lambda r: r['ready'] and not r['rich'] and not r['safe'] and r['quality'] == 'low'),
  'iphone, closed by the phone while playing': dict(phone=True, init=once("hwGen='4', hwRich='open:0:0:' + (Date.now() - 6000) + ':long'"), check=lambda r: r['ready'] and not r['rich'] and not r['safe']),
  'iphone, swept away while playing': dict(phone=True, init=once("hwGen='4', hwRich='open:0:0:' + (Date.now() - 6e5)"), check=lambda r: r['ready'] and r['rich'] and not r['safe']), # (nobody told the page; that says nothing)
  'iphone, swept away again and again': dict(phone=True, init=once("hwGen='4', hwRich='open:0:3:' + (Date.now() - 6e5)"), check=lambda r: r['ready'] and not r['rich'] and not r['safe']),
  'iphone, second start lost as well': dict(phone=True, init=once("hwGen='4', hwBoot='1', hwBeat='' + (Date.now() - 3000), hwRich='no:2:0:' + (Date.now() + 1e7)"), check=lambda r: r['ready'] and r['safe'] and not r['rich'] and 'did not finish' in r['note']),
  'iphone, plain start swept away': dict(phone=True, init=once("hwGen='4', hwBoot='1', hwBeat='' + (Date.now() - 6e5), hwRich='no:2:0:' + (Date.now() + 1e7)"), check=lambda r: r['ready'] and not r['safe'] and not r['rich']),
  'iphone, plain for a day is over': dict(phone=True, init=once("hwGen='4', hwRich='no:2:0:' + (Date.now() - 1000)"), check=lambda r: r['ready'] and r['rich'] and not r['safe']),
  'iphone, marks of an older version': dict(phone=True, init=once("hwSafe='1', hwRich='no:3:' + Date.now(), hwBoot='1', hwTune=JSON.stringify({ phone: { v: 1, low: true } })"), check=lambda r: r['ready'] and r['rich'] and not r['safe'] and r['quality'] == 'high'),
  'iphone, shader refused': dict(phone=True, limit=200, reloads2=True, init="const G = WebGL2RenderingContext.prototype.getProgramParameter; let n = 0; WebGL2RenderingContext.prototype.getProgramParameter = function (p, k) { if (k === 35714 && ++n === 7) return false; return G.call(this, p, k); };", check=lambda r: r['ready'] and not r['rich'] and not r['safe']),
  'iphone, picture stays black': dict(phone=True, limit=200, init="const R = WebGL2RenderingContext.prototype.readPixels; WebGL2RenderingContext.prototype.readPixels = function (x, y, w, h, f, t, d) { const r = R.apply(this, arguments); if (d && d.length === 4) d.fill(0); return r; }; if (window === top) sessionStorage.k = 1 + (+sessionStorage.k || 0);", reloads2=True, check=lambda r: r['ready'] and not r['rich'] and r['starts'] == 2),
}
LOOK = """() => { const t = (id) => (document.getElementById(id) || {}).textContent || '', h = document.getElementById('lhelp'), on = (id) => { const e = document.getElementById(id); return !!e && !e.hidden && !h.hidden; }, g = window.__game; return { ready: !!window.__ready, err: window.__err || '', text: t('lstat'), msg: t('lmsg'), note: t('lnote'), help: !!h && !h.hidden, again: on('lagain'), light: on('llight'), texts: window.__T || [],
  quality: g && g.engine.qualityName, safe: !!window.__hwSafe, rich: !!window.__hwRich, starts: +(() => { try { return sessionStorage.k; } catch { return 0; } })() || 0, soft: !!(g && g.hwSoft), me: g && g.startAs, wasm: window.__wasmWay || '', failed: g && g.assets ? [...g.assets.failed] : [] } }"""

async def case(b, port, name, c, a):
    touch = bool(c.get('touch') or c.get('phone')); W, H = [int(x) for x in c.get('size', '844x390' if c.get('phone') else a.size).split('x')]; q = c.get('q', '' if touch else 'low'); errs = []; texts = []; r = None; step = 0; end = c.get('limit', 90); off = c.get('offline')
    cx = await b.new_context(viewport={'width': W, 'height': H}, has_touch=touch, is_mobile=touch, **({'user_agent': IPHONE, 'device_scale_factor': 1} if c.get('phone') else {})); pg = await cx.new_page(); pg.set_default_timeout(90000)
    pg.on('pageerror', lambda e: errs.append('[pageerror] ' + str(e)[:200])); pg.on('console', lambda m: m.type == 'error' and 'Failed to load resource' not in m.text and errs.append('[error] ' + m.text[:200]))
    await pg.add_init_script("window.__T = []; new MutationObserver(() => { const s = document.getElementById('lstat'); if (s && s.textContent !== window.__T.at(-1)) window.__T.push(s.textContent); }).observe(document, { subtree: true, childList: true, characterData: true });")
    if c.get('init'): await pg.add_init_script('(() => {' + c['init'] + '})();')
    if c.get('kbps') or off: cdp = await cx.new_cdp_session(pg); await cdp.send('Network.enable')
    async def net(down): await cdp.send('Network.emulateNetworkConditions', {'offline': down, 'latency': 60, 'downloadThroughput': (c.get('kbps') or 1e6) * 125, 'uploadThroughput': 1e6})
    if c.get('kbps'): await net(False)
    def trouble(how):  # (a function of its own per kind: Playwright counts the parameters, a default value would receive the request)
        async def answer(route):
            try:
                if how == 404: await route.fulfill(status=404, body='not here')
                elif how == 'hang': await asyncio.sleep(400)
                elif how == 'slow': await asyncio.sleep(9); await route.continue_()
                elif how == 'text': x = await route.fetch(); await route.fulfill(response=x, headers={'content-type': 'text/plain'})
            except Exception: pass
        return answer
    for what, how in c.get('route', []): await pg.route(re.compile(re.escape(what)), trouble(how))
    t0 = time.time(); await pg.goto(f'http://127.0.0.1:{port}/index.html' + (f'?q={q}' if q else ''), wait_until='commit')
    while time.time() - t0 < end:
        el = time.time() - t0
        if off and step == 0 and el > off[0]: await net(True); step = 1
        if off and step == 1 and el > off[1]: await net(False); step = 2
        try: r = await asyncio.wait_for(pg.evaluate(LOOK), 60)
        except Exception: await asyncio.sleep(0.3); continue
        texts += [t for t in r['texts'] if t not in texts]
        if (r['ready'] and not (c.get('reloads') and not r['safe']) and not (c.get('reloads2') and r['rich'])) or ((c.get('message') or c.get('peek')) and r['help']): break
        await asyncio.sleep(0.25)
    took = time.time() - t0; r = r or dict(ready=False, text='(no answer)', texts=[], help=False, msg='', note='', again=False, light=False, wasm='', me=None, safe=False, rich=False, starts=0, soft=False, quality=None, failed=[])
    if name == 'hidden tab' and r['ready']: await pg.evaluate("() => window.__show()")
    if r['ready']:  # really playable? start it and see whether frames go by
        try: r['played'] = await pg.evaluate("async () => { const g = window.__game, I = g.engine.renderer.info, f = I.render.frame; g.start(); await new Promise((r) => setTimeout(r, 4000)); return [I.render.frame - f, g.state, g.peds.list.length, g.traffic.cars.length]; }")
        except Exception as e: r['played'] = [0, str(e)[:80], 0, 0]
    r['texts'] = texts; ok = bool(c['check'](r)) and (not r['ready'] or (r['played'][0] > 0 and r['played'][1] == 'play'))
    print(f"{'PASS' if ok else 'FAIL'}  {name:28} {took:5.1f}s  " + (f"playable: {r['played'][0]} draws passes in 4 s, {r['played'][2]} people, {r['played'][3]} cars, {r['quality']}{' safe' if r['safe'] else ''}" if r['ready'] else f'"{r["text"]}" / "{r["msg"]}"') + (f' | note "{r["note"]}"' if r['note'] else '') + (f" | did without: {', '.join(r['failed'][:5])}" if r.get('failed') else ''), flush=True)
    bad = [e for e in dict.fromkeys(errs) if 'context lost' not in e.lower() and not c.get('message')]
    if bad: print('      ' + '\n      '.join(bad[:4]), flush=True)
    if not ok: print('      starts', r.get('starts'), 'fine', r.get('rich')); print('      texts: ' + ' > '.join(texts[-8:]), '|', r.get('err', '')[:200], flush=True)
    await cx.close(); return ok

async def cases(a):
    names = a.names or list(CASES); good = 0
    if a.list: return print('\n'.join(CASES))
    for i in range(0, len(names), 4):  # a few cases per browser, then the memory is given back
        with Slot(not a.light):
            port = serve(os.path.abspath(a.dist))
            async with async_playwright() as p:
                for n in names[i:i + 4]:
                    b = await launch(p)
                    try: good += await case(b, port, n, CASES[n], a)
                    except Exception as e: print('FAIL ', n, 'test error', str(e)[:300], flush=True)
                    await b.close()
    print(f'{good} of {len(names)} cases pass')

async def main():
    ap = argparse.ArgumentParser(); ap.add_argument('cmd', choices=['measure', 'cases']); ap.add_argument('names', nargs='*'); ap.add_argument('--dist', default='dist'); ap.add_argument('--q', default=None); ap.add_argument('--hour', default=None); ap.add_argument('--query', default='')
    ap.add_argument('--size', default='640x360'); ap.add_argument('--touch', action='store_true'); ap.add_argument('--timeout', type=int, default=300); ap.add_argument('--out', default=None); ap.add_argument('--kbps', type=int, default=0); ap.add_argument('--play', type=float, default=0); ap.add_argument('-v', action='store_true'); ap.add_argument('--list', action='store_true'); ap.add_argument('--light', action='store_true', help='count the run as a small one (low quality needs about 2 GB)')
    a = ap.parse_args()
    if a.cmd == 'measure': await measure(a)
    else: await cases(a)
if __name__ == '__main__': asyncio.run(main())
