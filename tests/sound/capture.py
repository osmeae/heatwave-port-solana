#!/usr/bin/env python3
"""Records what the player would hear: runs the real game in the kit's Chrome, but gives it a sound card that renders to memory. The game is stepped in time
with the sound, so nothing is lost however slow the machine is.
  python3 tests/sound/capture.py OUTDIR @tests/sound/scenes.json [only,these,names]
  python3 tests/sound/capture.py OUTDIR name 'JS setup' seconds 'JS every frame (t, dt)' [name2 ...]     [--query q] [--q high] [--hour 12]
Inside JS: at(x) is true once, in the first frame after second x; g, HWX, A (g.audio), step/run/key/hour from tests/kit.py. Setup may be async. Writes OUTDIR/name.wav and prints loudness, peak and cost per frame."""
import asyncio, base64, os, sys, time, wave, struct
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__)))); from kit import Slot, serve, HELPERS
from playwright.async_api import async_playwright
JS = """async ([setup, sec, each, first]) => { const g = window.__game, HWX = window.HWX, F = Object.getPrototypeOf(async function(){}).constructor;
  const A = g.audio, SR = 48000; if (A.ctx && A.ctx.close) try { A.ctx.close(); } catch (e) {} if (A.city) for (const l of A.mix.loops) l.on = false;
  for (let i = 0; i < 2400 && (A.bank.jobs.length || A.bank.busy); i++) await new Promise(r => setTimeout(r, 50)); // all sounds are made
  await new F('g', 'HWX', 'A', setup)(g, HWX, A); A.bank.extra.size || await A.bank.real(new URL('assets/audio/real.json', document.baseURI).href).catch(() => {}); window.AudioContext = function () { return new OfflineAudioContext(2, Math.round(sec * SR), SR); }; A.ctx = null; A.mix = null; A.paused = false; const car = A.car, sit = car && A.inCar; A.start(); A.mix.log = []; if (sit) { A.own.enter(car, true); A.car = car; A.inCar = true; }
  const c = A.ctx, f = new Function('t', 'dt', 'g', 'HWX', 'A', 'at', each || ''), was = { t: -1 }, dt = 1 / 30; let q0 = 0, ms = 0, mx = 0, n = 0, live = 0, err = null; await new Promise(r => setTimeout(r, 300));
  for (let k = 1; k * dt < sec - 0.02; k++) { const q = (Math.round(k * dt * SR / 128) * 128 - 64) / SR; if (q <= q0) continue; q0 = q; c.suspend(q).then(() => { try { f(q, dt, g, HWX, A, (x) => q >= x && was.t < x); was.t = q; window.__step(1, dt, true); ms += A.ms; mx = Math.max(mx, A.ms); n++; live = Math.max(live, A.mix.live); } catch (e) { err = err || String(e.stack || e); } c.resume(); }); }
  const b = await c.startRendering(), L = b.getChannelData(0), R = b.getChannelData(1), o = new Int16Array(L.length * 2); for (let i = 0; i < L.length; i++) { o[i * 2] = Math.max(-1, Math.min(1, L[i])) * 32767; o[i * 2 + 1] = Math.max(-1, Math.min(1, R[i])) * 32767; }
  let s = ''; const u = new Uint8Array(o.buffer); for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode.apply(null, u.subarray(i, i + 32768)); return { b64: btoa(s), ms: (ms / n).toFixed(3), mx: mx.toFixed(3), live, err: err || A.err || null, fails: A.bank.fails, noReal: A.bank.noReal, extra: A.bank.extra.size, log: Object.entries(A.mix.log.reduce((o, e) => (o[e[1]] = (o[e[1]] || 0) + 1, o), {})).sort((x, y) => y[1] - x[1]).map(e => e.join(' ')).join(', '), loops: [...A.mix.loops].filter(l => l.on && l.g > 0).map(l => l.name + ' ' + l.g.toFixed(3)).join(', '), made: A.mix.made, sounds: A.bank.raw.size + A.bank.buf.size, left: A.mix.live + ' single sounds, ' + A.used.length + ' borrowed chains, ' + [...A.mix.loops].filter(l => l.on).length + ' of ' + A.mix.loops.size + ' loops' }; }"""
async def main():
    a = sys.argv[1:]; opt = {}
    while '--query' in a or '--q' in a or '--hour' in a or '--dist' in a:
        for k in ('--query', '--q', '--hour', '--dist'):
            if k in a: i = a.index(k); opt[k] = a[i + 1]; del a[i:i + 2]
    out = a.pop(0); os.makedirs(out, exist_ok=True); q = ['manual', 'autostart', 'nodraw', 'cap=512', 'q=' + opt.get('--q', 'low')] + ([f"hour={opt['--hour']}"] if '--hour' in opt else []) + ([opt['--query']] if '--query' in opt else [])
    if a and a[0].startswith('@'): import json; only = a[1].split(',') if len(a) > 1 else None; a = [str(x) for r in json.load(open(a[0][1:])) if not only or r[0] in only for x in r]
    with Slot(False):
        port = serve(os.path.abspath(opt.get('--dist', 'dist'))); logs = []
        async with async_playwright() as p:
            b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required', '--js-flags=--max-old-space-size=3000'])
            pg = await (await b.new_context(viewport={'width': 640, 'height': 360})).new_page(); pg.set_default_timeout(560000); pg.on('console', lambda m: logs.append(m.text[:400]) if m.type == 'error' or '[game]' in m.text else None); pg.on('pageerror', lambda e: logs.append('[pageerror] ' + str(e)[:400])); t0 = time.time()
            await pg.goto(f'http://127.0.0.1:{port}/index.html?' + '&'.join(q), wait_until='commit')
            while not await pg.evaluate("() => !!window.__ready || !!window.__err"):
                await asyncio.sleep(0.3)
                if time.time() - t0 > 240: print('BOOT FAILED', logs[:5]); return
            await pg.evaluate("async () => { const s = window.__stream, end = performance.now() + 120000; if (s) { s.hurry = true; while (!s.finished && performance.now() < end) await new Promise(r => setTimeout(r, 40)); } }"); await pg.evaluate(HELPERS)
            for i in range(0, len(a), 4):
                name, setup, sec, each = a[i:i + 4]; t1 = time.time()
                try: r = await pg.evaluate(JS, [setup, float(sec), each, i == 0])
                except Exception as e: print(name, 'FAILED', str(e)[:600]); continue
                raw = base64.b64decode(r['b64']); w = wave.open(f'{out}/{name}.wav', 'wb'); w.setnchannels(2); w.setsampwidth(2); w.setframerate(48000); w.writeframes(raw); w.close()
                print(f"{name}: {sec}s in {time.time()-t1:.0f}s, sound update {r['ms']} ms (worst average {r['mx']}), most voices {r['live']}, started {r['made']}, stock {r['sounds']}+{r['extra']}{' NO RECORDINGS ' + r['noReal'] if r['noReal'] else ''}\n   {r['log'][:330]}\n   still there: {r['left']}; loops at the end: {r['loops'][:420]}" + (f" ERROR {r['err'][:500]}" if r['err'] else '') + (f" FAILS {r['fails'][:3]}" if r['fails'] else ''), flush=True)
            for l in dict.fromkeys(logs): print('console:', l)
            await b.close()
asyncio.run(main())
