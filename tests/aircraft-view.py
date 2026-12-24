#!/usr/bin/env python3
"""Turntable pictures of the aircraft without the game (a few seconds, uses the machine-wide drawing queue).
python3 tests/aircraft-view.py out.jpg '[{"id":"gull","az":35,"el":2,"d":11},{"id":"gull","atlas":1}]' [cols] [WxH]   az 0 = from the nose, 90 = its left side"""
import asyncio, json, os, sys, urllib.parse
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import Slot, serve
from playwright.async_api import async_playwright
async def main():
    out, views = sys.argv[1], sys.argv[2]; cols = sys.argv[3] if len(sys.argv) > 3 else '2'; W, H = [int(x) for x in (sys.argv[4] if len(sys.argv) > 4 else '1240x1050').split('x')]; root = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
    with Slot(True):
        port = serve(root); logs = []
        async with async_playwright() as p:
            b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']); pg = await b.new_page(viewport={'width': W, 'height': H})
            pg.on('console', lambda m: logs.append(m.text[:300]) if m.type in ('error', 'warning') else None); pg.on('pageerror', lambda e: logs.append(str(e)[:400]))
            await pg.goto(f'http://127.0.0.1:{port}/tests/aircraft-view.html?cols={cols}&v=' + urllib.parse.quote(views))
            try: await pg.wait_for_function('window.__done', timeout=90000); print(await pg.evaluate('window.__info'))
            except Exception as e: print('FAILED', str(e)[:200])
            await pg.screenshot(path=out, type='jpeg', quality=90); await b.close(); print('\n'.join(l for l in dict.fromkeys(logs) if 'GPU stall' not in l and 'favicon' not in l)[:900])
asyncio.run(main())
