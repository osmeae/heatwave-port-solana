#!/usr/bin/env python3
"""Plays a build the way a player does: real clock, real key presses, no test hooks except for looking and for travelling.
  python3 tests/live.py board [--dist DIR] [--q low]      walks up to every aircraft with W and presses E / F"""
import sys, os, asyncio, time, argparse
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import serve, Slot
from playwright.async_api import async_playwright
ap = argparse.ArgumentParser(); ap.add_argument('cmd'); ap.add_argument('--dist', default='dist'); ap.add_argument('--q', default='low'); ap.add_argument('--size', default='480x270'); ap.add_argument('--only', default=''); a = ap.parse_args()
async def main():
    W, H = [int(x) for x in a.size.split('x')]
    with Slot(True):
        port = serve(os.path.abspath(a.dist)); logs = []
        async with async_playwright() as p:
            b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'])
            pg = await (await b.new_context(viewport={'width': W, 'height': H})).new_page(); pg.set_default_timeout(240000)
            pg.on('console', lambda m: logs.append(m.text[:300]) if m.type == 'error' else None); pg.on('pageerror', lambda e: logs.append('PAGE ' + str(e)[:300]))
            await pg.goto(f'http://127.0.0.1:{port}/index.html?q={a.q}', wait_until='commit'); t0 = time.time()
            while not await pg.evaluate('() => !!window.__ready') and time.time() - t0 < 200: await asyncio.sleep(0.5)
            await asyncio.sleep(1); await pg.evaluate("() => { const b = document.querySelector('.play'); b && b.click(); }"); await asyncio.sleep(4)
            print('started:', await pg.evaluate("() => { const g = window.__game; return g.state + ' ' + Math.round(g.fps) + ' fps, paused ' + g.paused }"), flush=True)
            n = await pg.evaluate("() => { const H = window.HWX, g = window.__game; window.L = () => [...H.planes.map((p) => [p.S.name, p, p.pos]), ...H.heli.list.map((h, i) => ['helicopter ' + i, h, h.group.position])]; return L().length; }")
            for i in (range(n) if not a.only else [int(x) for x in a.only.split(',')]):
                for key in (('e', 'f') if not a.only else ('e',)):
                    await pg.evaluate("(i) => { const g = window.__game, [n, c, q] = L()[i], pl = g.player; if (pl.state === 'craft') return; g.police.clear(); g.paused = false; pl.teleport(pl.renderPos.clone().set(q.x + 7, q.y + 0.4, q.z + 7), 0); g.cam.yaw = Math.atan2(-7, -7); }", i); await asyncio.sleep(1.2)
                    await pg.keyboard.down('w')
                    for _ in range(40):
                        await asyncio.sleep(0.25); near = await pg.evaluate("(i) => { const g = window.__game, q = L()[i][2], P = g.player.renderPos; g.cam.yaw = Math.atan2(q.x - P.x, q.z - P.z); return (window.HWX.hints.near || {}).name || ''; }", i)
                        if near and near != 'Get in': break
                    await pg.keyboard.up('w'); await asyncio.sleep(0.3); await pg.keyboard.press(key, delay=90); await asyncio.sleep(3)
                    r = await pg.evaluate("(i) => { const g = window.__game, pl = g.player; return [L()[i][0], pl.state, pl.craft === L()[i][1], pl.craft && (pl.craft.entering ? 'STILL GETTING IN' : pl.craft.seatedC || pl.craft.seatOff ? 'seated' : 'not seated'), g.paused, Math.round(g.fps)] }", i)
                    await pg.keyboard.press('f', delay=90); await asyncio.sleep(1.6); s2 = await pg.evaluate("() => window.__game.player.state"); print(f'  {r[0]}: sign "{near}", {key.upper()} -> {r[1]} {r[3]} | F -> {s2} | {r[5]} fps, paused {r[4]}', flush=True)
                    if logs: print('   errors:', ' | '.join(dict.fromkeys(logs))[:900], flush=True); logs.clear()
                    if s2 == 'craft': await pg.evaluate("() => { const pl = window.__game.player, c = pl.craft; try { c.ejectPilot ? c.ejectPilot(false, c.vel.clone()) : 0; } catch (e) {} if (pl.state === 'craft') { c.pilot = null; pl.craft = null; pl.state = 'foot'; pl.collider.setEnabled(true); } }")
            if logs: print('errors:', '\n'.join(dict.fromkeys(logs))[:800])
            await b.close()
asyncio.run(main())
