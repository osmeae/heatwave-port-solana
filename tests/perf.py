#!/usr/bin/env python3
"""Performance tools for HEATWAVE. No GPU here, so they count work and measure CPU time (thread time, so other busy programs do not matter).

  python3 tests/perf.py budget  [--q high] [--views start,air] [--detail] [--brief]     what is drawn, per view, by kind of object, + CPU ms
  python3 tests/perf.py profile [--q high] [--views start] [--top 40]                    CPU profile: the slowest functions and systems per frame
  python3 tests/perf.py alloc   [--q high] [--views start,downtown] [--top 40]           who makes JavaScript garbage: KB per frame by function (for names: npx vite build --minify false --outDir /tmp/names --emptyOutDir, then --dist /tmp/names)
  python3 tests/perf.py shots   [--q high] [--out DIR] ['JS first']                      pictures of the six views, same random city every time
  python3 tests/perf.py soak    [--q high] [--minutes 10]                                drives around: geometries, textures, programs, heap, GPU memory
  python3 tests/perf.py js 'JS or @file.js' [--q high] [--query a=1]                     any JS with the GPU ledger (window.__gpuMem()) installed
Options: --dist DIR  --size 1280x720  --dpr 2  --gpu 'NAME'  --cores N  --mem GB  --draw (really draw)  --touch  --full (full-size textures: needed for true memory numbers)
"""
import argparse, asyncio, base64, json, os, sys, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import Slot, serve, HELPERS, wrap
from playwright.async_api import async_playwright
HERE = os.path.dirname(os.path.abspath(__file__))

async def main():
    ap = argparse.ArgumentParser(); ap.add_argument('cmd'); ap.add_argument('args', nargs='*')
    for k, d in dict(q='high', views='', dist='dist', size='1280x720', query='', gpu='', out='').items(): ap.add_argument('--' + k, default=d)
    ap.add_argument('--top', type=int, default=40); ap.add_argument('--minutes', type=float, default=10); ap.add_argument('--dpr', type=float, default=1); ap.add_argument('--cores', type=int, default=0); ap.add_argument('--mem', type=int, default=0); ap.add_argument('--timeout', type=int, default=900)
    for k in ('detail', 'brief', 'draw', 'touch', 'fast', 'full'): ap.add_argument('--' + k, action='store_true')
    a = ap.parse_args(); W, H = [int(x) for x in a.size.split('x')]
    a.draw = a.draw or a.cmd == 'shots'; opt = {'nodraw': not a.draw, 'seed': 12345, 'gpu': a.gpu, 'hardwareConcurrency': a.cores, 'deviceMemory': a.mem}
    q = ['manual', 'autostart', 'quick', 'full=1' if a.full else 'cap=1024'] + ([f'q={a.q}'] if a.q and a.q != 'auto' else []) + (['touch'] if a.touch else []) + ([a.query] if a.query else [])
    with Slot(a.draw):
        port = serve(os.path.abspath(a.dist)); t0 = time.time(); logs = []
        async with async_playwright() as p:
            b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--js-flags=--max-old-space-size=3000 --expose-gc', '--enable-precise-memory-info'])
            cx = await b.new_context(viewport={'width': W, 'height': H}, device_scale_factor=a.dpr, has_touch=a.touch, is_mobile=a.touch); pg = await cx.new_page(); pg.set_default_timeout(a.timeout * 1000)
            pg.on('console', lambda m: logs.append(f'[{m.type}] {m.text[:300]}') if m.type == 'error' or (m.type == 'warning' and '[game]' in m.text) else None)
            pg.on('pageerror', lambda e: logs.append('[pageerror] ' + str(e)[:400]))
            await pg.add_init_script('window.__OPT = ' + json.dumps(opt) + ';\n' + open(HERE + '/perf-page.js').read())
            try:
                await pg.goto(f'http://127.0.0.1:{port}/index.html?' + '&'.join(q), wait_until='commit')
                while True:
                    s = await pg.evaluate("() => [(document.getElementById('lstat')||{}).textContent, !!window.__ready, window.__err||null]")
                    if s[1] or s[2] or time.time() - t0 > a.timeout: break
                    await asyncio.sleep(0.3)
                if s[2] or not s[1]: print('BOOT FAILED:', s[2] or s[0]); print('\n'.join(logs[:12])); await b.close(); sys.exit(1)
                # wait until everything that loads in the background is there and the game has really begun (else pictures show the loading screen)
                await pg.evaluate("async () => { const s = window.__stream, end = performance.now() + 240000; if (s) { s.hurry = true; while (!s.finished && performance.now() < end) await new Promise((r) => setTimeout(r, 40)); } while (window.__game.state !== 'play' && performance.now() < end) await new Promise((r) => setTimeout(r, 40)); }")
                await pg.evaluate(HELPERS); cdp = await cx.new_cdp_session(pg)
                bo = {'views': a.views or None, 'detail': a.detail, 'brief': a.brief, 'fast': a.fast}
                await pg.evaluate('(o) => { window.__budgetOpt = o; }', {k: v for k, v in bo.items() if v})
                if a.cmd in ('budget', 'profile', 'alloc'):
                    # thread CPU time of the page's main thread around N frames, for every view
                    try: await cdp.send('Performance.enable', {'timeDomain': 'threadTicks'})
                    except Exception: await cdp.send('Performance.enable')
                    cpu, prof, alloc = {}, {}, {}
                    async def on_view(name):
                        N = 60 if not a.fast else 20
                        await pg.evaluate("(n) => { for (let i = 0; i < 10; i++) { window.__bd(); step(1, 1 / 60, true); } gc && gc(); }", 0)
                        async def metric():
                            m = {x['name']: x['value'] for x in (await cdp.send('Performance.getMetrics'))['metrics']}; return m['TaskDuration'], m['JSHeapUsedSize']
                        best = None
                        for _ in range(3):
                            m0 = await metric(); await pg.evaluate("(n) => { for (let i = 0; i < n; i++) { window.__bd(); step(1, 1 / 60, true); } }", N); m1 = await metric()
                            ms = (m1[0] - m0[0]) / N * 1000; best = ms if best is None else min(best, ms)
                        cpu[name] = best
                        await pg.evaluate("() => gc()"); h0 = (await metric())[1]; await pg.evaluate("(n) => { for (let i = 0; i < n; i++) { window.__bd(); step(1, 1 / 60, true); } }", 30); cpu[name + ' alloc'] = ((await metric())[1] - h0) / 30 / 1024
                        if a.cmd == 'alloc':
                            await pg.evaluate("() => gc()"); await cdp.send('HeapProfiler.enable'); await cdp.send('HeapProfiler.startSampling', {'samplingInterval': 2048, 'includeObjectsCollectedByMajorGC': True, 'includeObjectsCollectedByMinorGC': True})
                            await pg.evaluate("(n) => { for (let i = 0; i < n; i++) { window.__bd(); step(1, 1 / 60, true); } }", 240); alloc[name] = (await cdp.send('HeapProfiler.stopSampling'))['profile']['head']
                        if a.cmd == 'profile':
                            await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', {'interval': 200}); await cdp.send('Profiler.start')
                            await pg.evaluate("(n) => { for (let i = 0; i < n; i++) { window.__bd(); step(1, 1 / 60, true); } }", 150)
                            prof[name] = (await cdp.send('Profiler.stop'))['profile']
                    await pg.expose_function('__onView', on_view)
                    await pg.evaluate("() => { window.__budgetView = async (v, V, drive) => { window.__bd = drive; await window.__onView(v); }; }")
                    print(await pg.evaluate(wrap(open(HERE + '/budget.js').read())))
                    print('CPU ms per frame (main thread, best of 3x60 frames):', ', '.join(f'{k} {v:.1f}' for k, v in cpu.items() if 'alloc' not in k))
                    print('garbage per frame, KB:', ', '.join(f"{k.split()[0]} {v:.0f}" for k, v in cpu.items() if 'alloc' in k))
                    for name, pr in prof.items(): report(name, pr, a.top)
                    for name, head in alloc.items(): garbage(name, head, a.top)
                    m = await pg.evaluate('() => window.__gpuMem()'); print('GPU memory MB:', {k: (round(v) if isinstance(v, (int, float)) else v) for k, v in m.items() if k != 'big'}); print('  biggest:', '; '.join(m['big']))
                elif a.cmd == 'shots':
                    out = a.out or '/tmp/perf-shots'; os.makedirs(out, exist_ok=True)
                    await pg.add_style_tag(content='#hud,#hwtag,.tc,.hw-chip,[class^="hwl-"],[id^="hwl"]{display:none!important}')
                    async def on_shot(name): await pg.screenshot(path=f'{out}/{name}.jpg', type='jpeg', quality=92, timeout=a.timeout * 1000); print('picture', name, await pg.evaluate("() => { const i = window.__game.engine.renderer.info.render; return i.calls + ' calls ' + (i.triangles / 1e6).toFixed(2) + 'M' }"), flush=True)
                    await pg.expose_function('__onShot', on_shot); await pg.evaluate('() => { window.__budgetOpt.shots = 1; }')
                    if a.args: await pg.evaluate(wrap(a.args[0]))
                    await pg.evaluate(wrap(open(HERE + '/budget.js').read()))
                elif a.cmd == 'soak':
                    print(await pg.evaluate(wrap(open(HERE + '/soak.js').read().replace('MINUTES', str(a.minutes)))))
                elif a.cmd == 'js':
                    out = a.out or '/tmp/perf-shots'; os.makedirs(out, exist_ok=True)
                    await pg.expose_function('__save', lambda name, url: open(f'{out}/{name}', 'wb').write(base64.b64decode(url.split(',')[1])) and None)
                    r = await pg.evaluate(wrap(a.args[0])); print(r if isinstance(r, str) else json.dumps(r, indent=1))
            except Exception as e: print('TEST ERROR:', str(e)[:1500])
            seen = [];  [seen.append(l) for l in logs if l not in seen]
            if seen: print(f'--- {len(seen)} distinct console errors'); print('\n'.join(seen[:10]))
            print(f'({time.time() - t0:.0f} s)'); await b.close()

def report(name, pr, top):
    """self time and total time per function, ms per frame"""
    nodes = {n['id']: n for n in pr['nodes']}; dt = pr['timeDeltas']; self_t = {}
    for s, d in zip(pr['samples'], dt): self_t[s] = self_t.get(s, 0) + d
    par = {c: n['id'] for n in pr['nodes'] for c in n.get('children', [])}
    key = lambda n: f"{n['callFrame']['functionName'] or '(anon)'} :{n['callFrame']['lineNumber'] + 1}:{n['callFrame']['columnNumber'] + 1}"
    S, T = {}, {}
    for i, t in self_t.items():
        n = nodes[i]; S[key(n)] = S.get(key(n), 0) + t; seen = set()
        while i is not None:
            k = key(nodes[i])
            if k not in seen: T[k] = T.get(k, 0) + t; seen.add(k)
            i = par.get(i)
    f = 150 * 1000; print(f'\n== {name}: self time, ms per frame'); print('\n'.join(f'{v / f:7.2f}  {k}' for k, v in sorted(S.items(), key=lambda x: -x[1])[:top]))
    print(f'== {name}: total time, ms per frame'); print('\n'.join(f'{v / f:7.2f}  {k}' for k, v in sorted(T.items(), key=lambda x: -x[1])[:top]))

def garbage(name, head, top):
    """KB per frame by function, with the two functions above it"""
    S = {}; f = 240 * 1024; stack = [(head, [])]
    while stack:
        n, up = stack.pop(); c = n['callFrame']; k = f"{c['functionName'] or '(anon)'}:{c['lineNumber'] + 1}"; S.setdefault(k, [0, {}]); S[k][0] += n['selfSize']; w = ' < '.join(up[-1:-3:-1]); S[k][1][w] = S[k][1].get(w, 0) + n['selfSize']
        for ch in n.get('children', []): stack.append((ch, up + [c['functionName'] or '(anon)']))
    print(f'\n== {name}: garbage {sum(v[0] for v in S.values()) / f:.0f} KB per frame'); print('\n'.join(f'{v[0] / f:7.1f}  {k}   ({max(v[1], key=v[1].get)})' for k, v in sorted(S.items(), key=lambda x: -x[1][0])[:top]))

if __name__ == '__main__': asyncio.run(main())
