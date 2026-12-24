#!/usr/bin/env python3
"""Input with real browser events: mouse capture, focus loss, other keyboard layouts, trackpad, Cmd keys, Esc.  python3 tests/ui_input.py [--dist DIR]"""
import asyncio, os, sys, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import Slot, serve, HELPERS
from playwright.async_api import async_playwright

DIST = sys.argv[sys.argv.index('--dist') + 1] if '--dist' in sys.argv else 'dist'
async def main():
    bad = 0
    with Slot(False):
        port = serve(os.path.abspath(DIST)); t0 = time.time()
        async with async_playwright() as p:
            b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'])
            pg = await (await b.new_context(viewport={'width': 1280, 'height': 720})).new_page(); pg.set_default_timeout(120000); logs = []
            pg.on('pageerror', lambda e: logs.append(str(e)[:300])); pg.on('console', lambda m: logs.append(m.text[:300]) if m.type == 'error' else None)
            await pg.goto(f'http://127.0.0.1:{port}/index.html?manual&q=low&hour=14&nodraw&cap=512', wait_until='commit')
            while not await pg.evaluate('() => !!window.__ready || !!window.__err'):
                await asyncio.sleep(0.3)
                if time.time() - t0 > 200: print('BOOT FAILED'); return
            await pg.evaluate(HELPERS); js = lambda s: pg.evaluate('async () => { const g = window.__game, I = g.input; ' + s + ' }'); cdp = await pg.context.new_cdp_session(pg)
            def ok(n, c, x=''):
                nonlocal bad; bad += not c; print(('ok   ' if c else 'FAIL ') + n, x)
            async def key(typ, code, k): await cdp.send('Input.dispatchKeyEvent', {'type': typ, 'code': code, 'key': k, **({'text': k} if typ == 'keyDown' and len(k) == 1 else {})})
            ok('PLAY has the focus', await js("return document.activeElement.className === 'play'"))
            await pg.keyboard.press('Enter'); await js('await run(.3)'); ok('Enter starts the game', await js("return g.state === 'play'"))
            await pg.mouse.click(640, 360); await asyncio.sleep(0.6); locked = await js('await run(.1); return I.locked'); ok('a click takes the mouse', locked, await js("return 'raw refused: ' + !!I.noRaw"))
            x0 = await js('return g.player.renderPos.x + g.player.renderPos.z')
            await key('keyDown', 'KeyW', 'z'); await js('await run(1)'); ok('W by place on a French keyboard', await js("return I.down('w') && !I.down('z')"), 'moved %.1f' % abs(await js('return g.player.renderPos.x + g.player.renderPos.z') - x0))
            await js("dispatchEvent(new Event('blur'))"); ok('losing focus lets go of all keys', await js("return I.keys.size === 0 && !I.down('w')")); await key('keyUp', 'KeyW', 'z')
            # Cmd: macOS does not report the end of other keys while it is down
            await js("const e = (t, c, k, m) => dispatchEvent(new KeyboardEvent(t, { code: c, key: k, metaKey: m })); e('keydown', 'KeyD', 'd', false); e('keydown', 'MetaLeft', 'Meta', true); e('keyup', 'MetaLeft', 'Meta', false)"); ok('Cmd leaves no key stuck', await js("return I.keys.size === 0"))
            await js("const e = (t, c, k, m) => dispatchEvent(new KeyboardEvent(t, { code: c, key: k, metaKey: m })); e('keydown', 'KeyR', 'r', true)"); ok('Cmd + R is left to the browser', await js("return !I.keys.has('r')"))
            await js("const e = (t, c, k) => dispatchEvent(new KeyboardEvent(t, { code: c, key: k, shiftKey: false })); e('keydown', 'ShiftLeft', 'Shift'); e('keydown', 'ShiftRight', 'Shift'); e('keyup', 'ShiftLeft', 'Shift')"); ok('two Shift keys', await js("const a = I.down('shift'); dispatchEvent(new KeyboardEvent('keyup', { code: 'ShiftRight', key: 'Shift' })); return a && !I.down('shift')"))
            # trackpad: one swipe with a long run-out = one weapon; the page around never scrolls
            r = await js("""for (const id of ['pistol','smg','rifle']) HWX.arsenal.give(g.player, id, 30); HWX.arsenal.equip(g.player, 'fists'); await run(.2); let n = 0, kept = 0; const c = document.getElementById('gl');
              for (const d of [3, 9, 18, 30, 34, 30, 22, 15, 10, 7, 5, 3, 2, 1, 1]) { const e = new WheelEvent('wheel', { deltaY: d, bubbles: true, cancelable: true }); Object.defineProperty(e, 'wheelDeltaY', { value: -3 * d }); c.dispatchEvent(e); if (!e.defaultPrevented) kept++; n += I.mouse.wheel; I.mouse.wheel = 0; } return [n, kept]"""); ok('one swipe is one step', r[0] == 1, r); ok('the page does not scroll', r[1] == 0)
            # aiming without a right button
            r = await js("HWX.arsenal.equip(g.player, 'rifle'); await run(.5); key('t'); await run(.1); key('t', false); await run(.3); const a = g.player.aiming; key('t'); await run(.1); key('t', false); await run(.3); return [a, g.player.aiming]"); ok('T aims, T again stops', r == [True, False], r)
            if locked:
                await js("key('j'); await run(.1); key('j', false); await run(.1)"); await asyncio.sleep(0.5); r = await js('await run(.1); return [I.locked, g.paused, HWX.mis.jobsOpen]'); ok('jobs board frees the mouse without a pause', r == [False, False, True], r)
                await pg.keyboard.press('j'); await js('await run(.2)'); await asyncio.sleep(0.6); r = await js('await run(.1); return [I.locked, g.paused, HWX.mis.jobsOpen]'); ok('closing it takes the mouse back', r == [True, False, False], r)
                await js('document.exitPointerLock()'); await asyncio.sleep(0.4); r = await js('await run(.1); return [I.locked, g.paused]'); ok('mouse lost (Esc) pauses once', r == [False, True], r)
                await asyncio.sleep(0.3); await pg.keyboard.press('Escape'); await js('await run(.2)'); ok('Esc again goes on', await js('return !g.paused')); await asyncio.sleep(1.5); await pg.keyboard.press('KeyA'); await asyncio.sleep(0.6); ok('the next key takes the mouse back', await js('await run(.1); return I.locked'))
                await pg.keyboard.press('m'); await js('await run(.2)'); await asyncio.sleep(0.4); r = await js('return [g.hud.mapOpen, I.locked, g.paused]'); ok('the map frees the mouse', r == [True, False, False], r)
                await pg.mouse.click(500, 300); ok('a click on the map sets the marker', await js('return !!g.hud.maps.mark')); await pg.keyboard.press('m'); await js('await run(.2)'); await asyncio.sleep(0.6); r = await js('await run(.1); return [g.hud.mapOpen, I.locked, g.paused]'); ok('and M gives the game back', r == [False, True, False], r)
            print(f'{"ALL GOOD" if not bad else str(bad) + " FAILED"}  {time.time()-t0:.0f}s'); print('\n'.join(['--- errors'] + list(dict.fromkeys(logs))[:6]) if logs else 'no console errors'); await b.close()
asyncio.run(main())
