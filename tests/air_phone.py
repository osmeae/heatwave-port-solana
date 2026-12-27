#!/usr/bin/env python3
"""The army's vehicles and the cheats on a phone, with REAL taps (a finger that touches the button's place on the screen, not a call in the code).
  python3 tests/air_phone.py [--dist dist] [--out DIR] [--only gunship,tank,jet,page]        about 2 minutes, one drawing run
Prints ok / FAIL lines and writes pictures with the display on. The game is advanced by hand (kit.py), so times are game times."""
import argparse, asyncio, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import Slot, serve, HELPERS, IPHONE
from playwright.async_api import async_playwright
ap = argparse.ArgumentParser(); ap.add_argument('--dist', default='dist'); ap.add_argument('--out', default='/tmp/air_phone'); ap.add_argument('--only', default='page,gunship,jet,tank'); ap.add_argument('--size', default='844x390'); a = ap.parse_args()
W, H = [int(x) for x in a.size.split('x')]; bad = 0

async def main():
    global bad; os.makedirs(a.out, exist_ok=True); port = serve(os.path.abspath(a.dist)); only = a.only.split(',')
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--js-flags=--max-old-space-size=3000'])
        cx = await b.new_context(viewport={'width': W, 'height': H}, has_touch=True, is_mobile=True, user_agent=IPHONE, device_scale_factor=1); pg = await cx.new_page(); pg.set_default_timeout(300000); logs = []
        pg.on('console', lambda m: m.type == 'error' and logs.append(m.text[:300])); pg.on('pageerror', lambda e: logs.append('PAGE ' + str(e)[:300]))
        await pg.goto(f'http://127.0.0.1:{port}/index.html?manual&autostart&touch&quick&plain&q=low&cap=1024&hour=15', wait_until='commit')
        for _ in range(600):
            if await pg.evaluate('() => !!window.__ready || !!window.__err'): break
            await asyncio.sleep(.25)
        await pg.evaluate("async () => { const s = window.__stream, end = performance.now() + 90000; if (s) { s.hurry = true; while (!s.finished && performance.now() < end) await new Promise(r => setTimeout(r, 40)); } }"); await pg.evaluate(HELPERS)
        js = pg.evaluate; cdp = await cx.new_cdp_session(pg); await js("async () => { const g = window.__game; g.cheats.god = true; if (HWX.life) HWX.life.on = 0; }")
        for _ in range(40): # the start holds the clock for a moment of real time; only then the ground is asked for and the helicopters stand on their pads
            await js('() => run(.2)'); await asyncio.sleep(.15)
            if await js('() => HWX.heli.list.length > 1'): break
        def ok(name, good, more=''):
            global bad; bad += not good; print(('ok    ' if good else 'FAIL  ') + name + ('  ' + str(more) if more != '' else ''), flush=True)
        async def run(sec, draw=0): await js('async ([s, d]) => { await run(s); if (d) step(d, 1 / 30, true); }', [sec, draw])
        async def shot(name): await asyncio.sleep(.2); await js('() => step(3, 1 / 30, true)'); await pg.screenshot(path=f'{a.out}/{name}.png')
        # where a button is, and whether something else lies on top of it
        PLACE = """(sel) => { const e = [...document.querySelectorAll(sel[0])].find((x) => (!sel[1] || x.textContent.toUpperCase().includes(sel[1])) && x.getBoundingClientRect().width > 0); if (!e) return null; if (sel[2]) e.scrollIntoView({ block: 'center' }); const r = e.getBoundingClientRect(), x = r.x + r.width / 2, y = r.y + r.height / 2, t = document.elementFromPoint(x, y); return { x, y, w: Math.round(r.width), h: Math.round(r.height), free: !!t && (t === e || e.contains(t)), top: t ? (t.dataset.k || t.className || t.tagName) : '' }; }"""
        async def finger(kind, x=0, y=0): await cdp.send('Input.dispatchTouchEvent', {'type': kind, 'touchPoints': [] if kind == 'touchEnd' else [{'x': x, 'y': y}]})
        async def tap(sel, text='', sec=0.1, scroll=False, held=None):
            q = await js(PLACE, [sel, text.upper(), scroll]); name = text or sel
            if not q: ok(f'button {name}', False, 'not on the screen'); return None
            if not q['free']: ok(f'button {name}', False, f"covered by {q['top']}")
            await finger('touchStart', q['x'], q['y']); await run(sec); r = await held() if held else None; await finger('touchEnd'); await run(0.07); return r or q
        async def cheat(word, pic=None):
            await tap('.tc-b[data-k=pause]'); await tap('.hud-tabs button', 'CHEATS', scroll=True); await run(0.05)
            if pic: await pg.screenshot(path=f'{a.out}/{pic}.png')
            await tap('.ch-b button', word, scroll=True); await run(0.6); return await js("() => ({ paused: window.__game.paused, state: window.__game.player.state })")
        sit = "() => { const p = window.__game.player; return p.state + (p.craft ? ':' + (p.craft.liv || (p.craft.S && p.craft.S.id) || 'boat') : p.vehicle ? ':' + p.vehicle.type : ''); }"
        if 'page' in only:
            s = await cheat('$10,000', 'page'); ok('CASH by a tap', await js('() => window.__game.player.money') > 9000); ok('the page stays open for more', s['paused']); await tap('.hud-tabs button', 'RESUME', scroll=True)
        if 'gunship' in only:
            await js("async () => { HWX.cheats.go(-1250, -150, 0); await run(1); }"); await cheat('GUNSHIP'); await run(1); await shot('g0')
            await js("async () => { const h = HWX.heli.list.find((x) => x.liv === 'army' && x.home.home === 'cheat'), q = h.group.position, V = window.__game.player.renderPos.constructor; if (window.__game.player.state === 'foot') window.__game.player.teleport(new V(q.x - 2.6, q.y + .3, q.z + .6), 0); await run(.4); }"); await asyncio.sleep(.4); await tap('.tc-b[data-k=enter]'); await run(3); st = await js(sit); ok('CAR gets in', st == 'craft:army', st)
            y0 = await js('() => window.__game.player.renderPos.y'); await tap('.tc-b[data-k=hwup]', sec=4); y1 = await js('() => window.__game.player.renderPos.y'); ok('UP lifts off', y1 > y0 + 8, f'{y1 - y0:.0f} m'); await run(3)
            n0 = await js('() => HWX.airarms.n')
            async def seen(): await shot('g1'); return await js('() => [HWX.airarms.n, HWX.gunfx.shown, HWX.gunfx.flashes]')
            await js("() => { const g = window.__game; g.cam.pitch = .32; }"); await js("async () => { const h = window.__game.player.craft; HWX.heli.lift(h, window.__game.player, 430, 42, 60, Math.PI); window.__game.cam.yaw = Math.PI; await run(.6); }"); await asyncio.sleep(.3); r = await tap('.tc-b[data-k=fire]', sec=0.6, held=seen); ok('FIRE shoots, and one sees it', r and r[0] > n0 + 5 and r[1] > 0 and r[2] > 0, f'{r[0] - n0} shots, {r[1]} shells in the air, {r[2]} flash')
            arms = await js('() => window.__game.player.craft.arms'); q = await tap('.tc-b[data-k=rocket]'); await run(0.25); await shot('g2'); left = await js('() => window.__game.player.craft.arms'); ok('ROCKET is a round button of a good size', q and q['w'] >= 40 and abs(q['w'] - q['h']) < 3, f"{q['w']} px" if q else ''); ok('and one rocket leaves', left == arms - 1 and await js('() => HWX.ordnance.fired > 0'), left); ok('nobody puts his hands up', not await js('() => window.__game.police.surrendering'))
            n = await js("() => { const R = (e) => { const r = e.getBoundingClientRect(); return r.width && getComputedStyle(e).visibility !== 'hidden' && +getComputedStyle(e).opacity > .05 ? [e.dataset.k || e.id || e.className, r.x, r.y, r.right, r.bottom] : null; }, L = [...document.querySelectorAll('.tc-btns>.tc-b,.tc-top>.tc-b,#hwfl,.hud-mm canvas,#hwflw span')].map(R).filter(Boolean), hit = []; for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) { const a = L[i], b = L[j]; if (Math.min(a[3], b[3]) - Math.max(a[1], b[1]) > 4 && Math.min(a[4], b[4]) - Math.max(a[2], b[2]) > 4) hit.push(a[0] + ' / ' + b[0]); } return hit; }"); ok('no button lies on another', not n, ', '.join(n))
            await js("async () => { const g = window.__game, p = g.player, h = p.craft; HWX.cheats.go(470, 60, 1.57); await run(1); }")
        if 'jet' in only:
            await cheat('JET'); await run(1.2); st = await js(sit); ok('JET: in the air', st == 'craft:razor', st)
            async def seen2(): await shot('j1'); return await js('() => [HWX.airarms.n, HWX.gunfx.shown, HWX.gunfx.flashes]')
            n0 = await js('() => HWX.airarms.n'); r = await tap('.tc-b[data-k=fire]', sec=0.5, held=seen2); ok('FIRE shoots, and one sees it', r and r[0] > n0 + 5 and r[1] > 0 and r[2] > 0, r); await tap('.tc-b[data-k=rocket]'); await run(0.2); await shot('j2'); ok('MISSILE leaves', await js('() => window.__game.player.craft.arms') == 3)
            await js("async () => { const p = window.__game.player; HWX.cheats.go(470, 60, 1.57); await run(1); }"); ok('a place to go to takes him out of the jet', await js(sit) == 'foot', await js(sit))
        if 'tank' in only:
            await js("async () => { window.__game.police.clear(); HWX.cheats.go(-1250, -150, 0); await run(1.5); }"); await cheat('TANK'); await run(1); await js("async () => { const g = window.__game, v = g.player.lastCar; g.player.teleport(v.group.localToWorld(new g.player.renderPos.constructor(2.6, .2, .8)), 0); await run(.4); }"); await asyncio.sleep(.4); await tap('.tc-b[data-k=enter]'); await run(9); st = await js(sit); ok('CAR climbs into the tank', st == 'car:tank', st)
            f0 = await js('() => HWX.ordnance.fired || 0'); await js("() => { window.__game.cam.pitch = .06; }"); await run(2.5)
            async def seen3(): await shot('t1'); return await js('() => HWX.ordnance.fired || 0')
            r = await tap('.tc-b[data-k=fire]', sec=0.05, held=seen3); ok('FIRE: a shell leaves the barrel', r and r > f0, r)
        print('errors on the page:', len(logs), *logs[:5], sep='\n' if logs else ' '); bad += len(logs); await b.close()
with Slot(True): asyncio.run(main())
sys.exit(1 if bad else 0)
