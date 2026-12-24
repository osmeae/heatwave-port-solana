#!/usr/bin/env python3
"""Interface test: many screens in one page load.

  python3 tests/ui.py SCENES.py [--out DIR] [--only a,b] [--draw] [--bg DIR] [--q low] [--dist DIR]

SCENES.py defines GROUPS = [ {touch, size, query, scenes: [ {name, js, size?, bg?, wait?, full?} ]} ].
Without --draw nothing 3D is drawn (fast, light queue): the interface is photographed over a saved clean picture
(--bg DIR, scene key `bg` = file name without .jpg). With --draw the real picture is behind it (heavy queue).
The page starts on the title screen; a scene with `start: True` presses PLAY first.
Helpers in the page: the ones from tests/kit.py plus  pad({...})  = fake gamepad,  mut(seconds) = DOM writes per second.
"""
import argparse, asyncio, base64, importlib.util, json, os, sys, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import Slot, serve, HELPERS, wrap
from playwright.async_api import async_playwright

MORE = """() => {
  const g = window.__game;
  // fake gamepad: pad({b:[0,3], rt:1, lt:0, lx, ly, rx, ry}); pad(null) unplugs it
  let P = null;
  const G = () => P ? [{ id: P.id || 'Xbox Wireless Controller (STANDARD GAMEPAD)', index: 0, connected: true, mapping: 'standard', timestamp: performance.now(),
      axes: [P.lx || 0, P.ly || 0, P.rx || 0, P.ry || 0],
      buttons: Array.from({ length: 17 }, (_, i) => { const v = i === 6 ? P.lt || 0 : i === 7 ? P.rt || 0 : (P.b || []).includes(i) ? 1 : 0; return { pressed: v > .1, touched: v > 0, value: v }; }),
      vibrationActuator: { playEffect: (t, e) => { (window.__rumble = window.__rumble || []).push(e); return Promise.resolve(); } } }] : [];
  navigator.getGamepads = G;
  window.pad = (p) => { P = p; };
  // DOM writes during a stretch of play: mutation records per second (attributes, text, children)
  window.mut = async (sec, fn) => {
    const n = {}, add = (l) => { for (const r of l) { const t = r.target.nodeType === 3 ? r.target.parentNode : r.target; const k = ((t && (t.id || (t.className && String(t.className.baseVal ?? t.className)) || t.tagName)) || '?') + ':' + (r.attributeName || r.type); n[k] = (n[k] || 0) + 1; } };
    const M = new MutationObserver(add); M.observe(document, { subtree: true, attributes: true, childList: true, characterData: true });
    await window.run(sec, fn); add(M.takeRecords()); M.disconnect();
    const tot = Object.values(n).reduce((a, b) => a + b, 0);
    return JSON.stringify({ perFrame: +(tot / (sec * 30)).toFixed(3), top: Object.entries(n).sort((a, b) => b[1] - a[1]).slice(0, 14) });
  };
  window.backdrop = (url) => { let d = document.getElementById('__bg'); if (!d) { d = document.createElement('div'); d.id = '__bg'; d.style.cssText = 'position:fixed;inset:0;z-index:1;background:#345 center/cover no-repeat;pointer-events:none'; document.body.appendChild(d); } d.style.backgroundImage = url ? `url(${url})` : 'none'; };
  // move a mouse over the canvas as if the pointer was locked
  window.look = (dx, dy = 0) => { g.input.mouse.dx += dx; g.input.mouse.dy += dy; };
  // elements that overlap on screen (visible ones only): overlap(['.a', '.b'])
  window.vis = (e) => { if (!e) return false; let o = 1; for (let n = e; n && n.nodeType === 1; n = n.parentElement) { const s = getComputedStyle(n); if (s.display === 'none' || s.visibility === 'hidden') return false; o *= +s.opacity; } const r = e.getBoundingClientRect(); return o > .05 && r.width > 1 && r.height > 1; };
  window.boxes = (sels) => { const out = []; for (const s of sels) document.querySelectorAll(s).forEach((e) => { if (vis(e)) { const r = e.getBoundingClientRect(); out.push([s, r.left, r.top, r.right, r.bottom]); } }); return out; };
  window.overlap = (sels, pad = 0) => { const b = boxes(sels), hit = []; for (let i = 0; i < b.length; i++) for (let j = i + 1; j < b.length; j++) { const A = b[i], B = b[j]; if (A[1] < B[3] + pad && B[1] < A[3] + pad && A[2] < B[4] + pad && B[2] < A[4] + pad) hit.push(A[0] + ' × ' + B[0]); } for (const A of b) if (A[1] < -1 || A[2] < -1 || A[3] > innerWidth + 1 || A[4] > innerHeight + 1) hit.push(A[0] + ' off screen ' + A.slice(1).map(Math.round)); return hit; };
}"""

async def main():
    ap = argparse.ArgumentParser(); ap.add_argument('scenes'); ap.add_argument('--out', default='/home/claude/wt/shots/ui/wip'); ap.add_argument('--only', default='')
    ap.add_argument('--draw', action='store_true'); ap.add_argument('--bg', default='/home/claude/wt/shots/ui/bg'); ap.add_argument('--q', default='low'); ap.add_argument('--dist', default='dist'); ap.add_argument('--timeout', type=int, default=900)
    a = ap.parse_args()
    sp = importlib.util.spec_from_file_location('scenes', a.scenes); mod = importlib.util.module_from_spec(sp); sp.loader.exec_module(mod)
    only = [x for x in a.only.split(',') if x]; os.makedirs(a.out, exist_ok=True)
    with Slot(a.draw):
        port = serve(os.path.abspath(a.dist)); t0 = time.time()
        async with async_playwright() as p:
            b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required', '--js-flags=--max-old-space-size=3000'])
            for G in mod.GROUPS:
                S = [s for s in G['scenes'] if not only or s['name'] in only or s.get('always')]
                if not [s for s in S if not s.get('always')]: continue
                size = G.get('size', (1440, 900)); touch = bool(G.get('touch')); logs = []
                cx = await b.new_context(viewport={'width': size[0], 'height': size[1]}, has_touch=touch, is_mobile=touch, device_scale_factor=G.get('dpr', 1)); pg = await cx.new_page(); pg.set_default_timeout(a.timeout * 1000)
                pg.on('console', lambda m: logs.append(f'[{m.type}] {m.text[:300]}') if m.type == 'error' or (m.type == 'warning' and '[game]' in m.text) else None); pg.on('pageerror', lambda e: logs.append('[pageerror] ' + str(e)[:400]))
                if G.get('init'): await pg.add_init_script(G['init'])
                q = ['manual', f'q={a.q}', f"hour={G.get('hour', 14)}", 'quick' if a.draw else 'nodraw', 'cap=512'] + (['touch'] if touch else []) + ([G['query']] if G.get('query') else [])
                await pg.goto(f'http://127.0.0.1:{port}/index.html?' + '&'.join(q), wait_until='commit')
                while True:
                    s = await pg.evaluate("() => [!!window.__ready, window.__err||null, (document.getElementById('lstat')||{}).textContent]")
                    if s[0] or s[1] or time.time() - t0 > a.timeout: break
                    await asyncio.sleep(0.3)
                if not s[0]: print('BOOT FAILED', s[1] or s[2]); print('\n'.join(logs[:10])); await cx.close(); continue
                await pg.evaluate("async () => { const s = window.__stream, end = performance.now() + 120000; if (s) { s.hurry = true; while (!s.finished && performance.now() < end) await new Promise((r) => setTimeout(r, 100)); } for (let i = 0; i < 200 && window.__game.state !== 'title'; i++) await new Promise((r) => setTimeout(r, 50)); }")
                await pg.evaluate(HELPERS); await pg.evaluate(MORE); print(f'ready {time.time()-t0:.0f}s', flush=True)
                for s in S:
                    try:
                        sz = s.get('size', size)
                        if pg.viewport_size != {'width': sz[0], 'height': sz[1]}: await pg.set_viewport_size({'width': sz[0], 'height': sz[1]}); await asyncio.sleep(0.1)
                        r = await pg.evaluate(wrap(s['js'])) if s.get('js') else None
                        if not a.draw and not s.get('noshot'):
                            f = f"{a.bg}/{s.get('bg', 'street')}.jpg"
                            if os.path.exists(f): await pg.evaluate('(u) => backdrop(u)', 'data:image/jpeg;base64,' + base64.b64encode(open(f, 'rb').read()).decode())
                        if a.draw and not s.get('noshot'):
                            for _ in range(s.get('draws', 1)): await pg.evaluate('() => step(1, 1/30, true)')
                        await asyncio.sleep(s.get('wait', 0.9))   # let CSS transitions finish (real time)
                        if not s.get('noshot'):
                            out = f"{a.out}/{s['name']}.jpg"; await pg.screenshot(path=out, type='jpeg', quality=88, timeout=a.timeout * 1000)
                        print(s['name'], '' if r is None else (r if isinstance(r, str) else json.dumps(r)), flush=True)
                    except Exception as e: print(s['name'], 'ERROR', str(e)[:700], flush=True)
                seen = []; [seen.append(l) for l in logs if l not in seen]
                if seen: print(f'--- {len(seen)} console errors'); print('\n'.join(seen[:10]))
                await cx.close()
            await b.close(); print(f'total {time.time()-t0:.0f}s')
if __name__ == '__main__': asyncio.run(main())
