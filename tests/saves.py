#!/usr/bin/env python3
"""Save system in the real game: python3 tests/saves.py [step ...]   (steps: spots reload cloud conflict misc shots; default: all but shots)
Pure logic (damage, versions, codes, sync rules) is in tests/saves_unit.mjs; run that first, it takes two seconds."""
import asyncio, json, os, sys, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import Slot, serve, HELPERS, wrap
from playwright.async_api import async_playwright
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
Q = 'manual&nodraw&q=low&cap=512'
ARGS = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required', '--js-flags=--max-old-space-size=3000']
bad = []; count = 0
def check(name, ok, info=''):
    global count; count += 1
    if not ok: bad.append(name); print(f'  FAIL {name}  {str(info)[:700]}', flush=True)
def note(*a): print(*a, flush=True)

# a pretend online store of the page around the game (src/core/host.js): window.__cl controls it (fail: error code, delay: ms per call, wait: ms before use() answers, never, docs: the database)
FAKE = """(() => { const c = window.__cl = Object.assign({ fail: null, delay: 0, wait: 0, never: false, uid: 'u_1', docs: {}, sets: 0, subs: [] }, %s);
  const snap = (p) => { const d = c.docs[p]; return { id: p, exists: !!d, data: () => (d ? Object.freeze(JSON.parse(JSON.stringify(d))) : undefined), metadata: { fromCache: false, hasPendingWrites: false } }; };
  const go = async (f) => { if (c.delay) await new Promise((r) => setTimeout(r, c.delay)); if (c.fail) throw { code: c.fail, message: 'pretend' }; return f(); };
  c.other = (p, v) => { c.docs[p] = v; for (const s of c.subs) if (s.p === p) s.f(snap(p)); };
  const db = Object.freeze({ doc: (p) => { if (p.split('/').length %% 2) throw new TypeError('path'); return { get: () => go(() => snap(p)), set: (v) => go(() => { c.sets++; c.other(p, JSON.parse(JSON.stringify(v))); }), onSnapshot(f) { c.subs.push({ p, f }); go(() => snap(p)).then(f, () => {}); return () => {}; } }; } });
  window.hwHost = { api: Object.freeze({ use: async (n) => { if (c.never) return new Promise(() => {}); while (c.hold) await new Promise((r) => setTimeout(r, 50)); if (c.wait) await new Promise((r) => setTimeout(r, c.wait)); return n === 'user' ? { id: async () => c.uid } : n === 'db' ? (c.noDb ? null : db) : null; } }) };
})()"""
SAVE = 'data/users/u_1/save'

# helpers inside the page
MORE = """(() => { const g = window.__game, S = HWX.saves; window.S = S;
  window.road = (x, z, pad = 0) => g.city.roads.some((r) => { const [d, a] = r.axis === 'z' ? [Math.abs(x - r.pos), z] : [Math.abs(z - r.pos), x]; return d < r.half + pad && a > r.a0 && a < r.a1; });
  window.now = () => { const p = g.player, q = p.renderPos; return { st: p.state, x: +q.x.toFixed(1), y: +q.y.toFixed(2), z: +q.z.toFixed(1), hp: Math.round(p.health), ar: Math.round(p.armor), money: p.money, w: p.weapon, veh: p.vehicle && p.vehicle.type, road: road(q.x, q.z), wanted: g.police.wanted, mis: !!g.missions.active, act: !!(HWX.mis && HWX.mis.act), hour: +g.sky.hour.toFixed(1), place: S.place([q.x, q.y, q.z]) }; };
  window.txt = (s) => [...document.querySelectorAll(s)].map((e) => e.textContent).join('|'); window.press = (t, root = document) => { const b = [...root.querySelectorAll('button')].find((b) => b.textContent.trim() === t && b.offsetParent !== null); if (!b) throw new Error('no button ' + t); b.click(); };
  // walks in four directions: true when the player is not stuck
  window.free = async () => { const p = g.player, a = p.renderPos.clone(), y0 = g.cam.yaw; let best = 0; for (let i = 0; i < 4 && best < 1.5; i++) { const b = p.renderPos.clone(); g.cam.yaw = y0 + i * 1.57; key('w'); await run(1.7); key('w', false); await run(0.3); best = Math.max(best, b.distanceTo(p.renderPos)); } g.cam.yaw = y0; return best > 1.5; };
  return true; })()"""

class Dev:
    """one device: its own browser storage; one page at a time (memory)"""
    def __init__(self, b, name, ua=None): self.b, self.name, self.ua, self.cx, self.pg, self.logs = b, name, ua, None, None, []
    async def open(self, online=None, query='', start=None):
        if not self.cx: self.cx = await self.b.new_context(viewport={'width': 900, 'height': 560}, **({'user_agent': self.ua} if self.ua else {}))
        await self.close(); self.pg = pg = await self.cx.new_page(); pg.set_default_timeout(400000)
        pg.on('console', lambda m: self.logs.append(m.text[:300]) if m.type == 'error' or '[game]' in m.text else None); pg.on('pageerror', lambda e: self.logs.append('PAGEERROR ' + str(e)[:300]))
        if online is not None: await pg.add_init_script(FAKE % json.dumps(online))
        await pg.goto(f'http://127.0.0.1:{PORT}/index.html?{Q}{query}', wait_until='commit')
        await pg.wait_for_function('() => window.__ready || window.__err', timeout=400000, polling=250); err = await pg.evaluate('() => window.__err || null')
        if err: raise RuntimeError('boot: ' + err[:300])
        await pg.evaluate(HELPERS); await pg.evaluate(MORE)
        if start: await self.js(f"press('{start}'); await run(0.3);")
        return self
    async def js(self, s): return await self.pg.evaluate(wrap('async () => { const g = window.__game, HWX = window.HWX; ' + s + '\n }'))
    async def close(self):
        if self.pg: await self.pg.close(run_before_unload=False); self.pg = None
    def errors(self): l = [x for x in dict.fromkeys(self.logs)]; self.logs = []; return l

STUFF = """g.player.money = 12400; HWX.arsenal.give(g.player, 'smg', 90); HWX.arsenal.give(g.player, 'grenade', 3); g.missions.done = ['joyride', 'heat']; HWX.mis.sv.tok = [1, 2, 7]; HWX.mis.sv.best.range = 85; HWX.mis.sv.jump = ['j1'];
  HWX.life.sv.rep = 40; HWX.life.sv.n.mugStop = 2; HWX.interiors.x.own.apt = true; g.settings.sens = 1.35; g.settings.fov = 66; g.applySettings(); g.audio.station = 2; g.player.armor = 45; g.player.health = 71;"""

async def spots(b):
    """every place a game can be left at: put back by loading the save in place, then two seconds of play and a short walk"""
    d = await Dev(b, 'A').open(); t = await d.js("return { play: txt('.ttl .play'), links: txt('.sv-links'), card: txt('.sv-card') };")
    check('first visit shows PLAY and only the code link', t['play'] == 'PLAY' and t['links'] == 'Enter save code' and not t['card'], t)
    r = await d.js("press('PLAY'); await run(1); " + STUFF + """ hour(15); await run(0.5);
      const out = [], T = HWX.airport.terminal, sites = HWX.interiors.sites, base = () => { const s = JSON.parse(JSON.stringify(S.doc)); s.parts.car = undefined; return s; }; S.sig = null; S.saveNow('manual');
      const go = async (name, f, walk = true) => { const doc = base(), P = doc.parts; P.player = { ...P.player, st: 'foot', p: [405.5, 0.17, 26], mis: undefined, act: undefined, craft: undefined, hp: 71 }; f(P, P.player); let e = ''; const t0 = performance.now(); try { S.switchTo(doc, false); } catch (x) { e = String(x.stack || x).slice(0, 200); } const ms = performance.now() - t0; await run(0.2); const a = now(); await run(2.2); const c = now(); const q = { name, e, ms: Math.round(ms), a, c, drift: +Math.hypot(a.x - c.x, a.z - c.z).toFixed(2), wet: HWX.water.isWater(c.x, c.z) && c.y < -0.5, high: c.y > 1, lastCar: S.carLast && S.carLast.p }; if (walk && c.st === 'foot') q.free = await free(); out.push(q); };
      const foot = (n, x, y, z) => go(n, (P, p) => { p.p = [x, y, z]; });
      await foot('pavement', 405.5, 0.17, 60); await foot('middle of a road', 285, 0.05, 100); await foot('crossing', 20, 0.05, 40); await foot('high in the air', 230, 80, 300); await foot('on a roof', -400, 60, -500); await foot('inside a building', -120, 1, 300); await foot('below the ground', 100, -9, 100);
      await foot('open sea', 690, -1, 200); await foot('far out', 9000, 5, 9000); await foot('not a number', null, 'x', 5); await foot('beach', 500, -0.1, -300); await foot('jetty', 600, 0.28, 92); await foot('terminal', -850, 0.1, 20); await foot('apron', -930, 0.1, 0); await foot('sea west of the docks', -880, -1, 500); await foot('park', 91, 0.17, 285); await foot('north edge', 100, 0.1, -839);
      for (const s of sites) await foot('in ' + s.name, ...(s.W ? s.W.P(1.2, 0.18, 3) : [-215, -3.58, 95]));
      await go('swimming', (P, p) => { p.st = 'swim'; p.p = [640, -1.6, -120]; }); await go('in the boat', (P, p) => { p.st = 'craft'; p.craft = ['boat', 'skiff']; p.p = [700, -0.5, 300]; }); await go('in the plane', (P, p) => { p.st = 'craft'; p.craft = ['plane']; p.p = [100, 300, 100]; }); await go('in the helicopter', (P, p) => { p.st = 'craft'; p.craft = ['heli', 'city']; p.p = [-300, 90, 100]; });
      await go('dying', (P, p) => { p.st = 'dead'; p.hp = 0; }); await go('arrested', (P, p) => { p.st = 'busted'; }); await go('in a mission', (P, p) => { p.mis = 'docks'; p.p = [-700, 0.2, 180]; });
      const car = (n, x, y, z, yaw, inn, o = {}) => go(n, (P, p) => { P.car = { type: 'muscle', col: '#1d4f91', hp: 520, p: [x, y, z], yaw, in: inn, ...o }; if (inn) { p.st = 'car'; p.p = [x, y, z]; } });
      await car('driving on the avenue', 290, 0.05, 120, 0.2, 1); await car('driving, wrong side', 281, 0.05, 220, 0, 1); await car('driving on a crossing', 20, 0.05, 160, 1.2, 1); await car('driving on the beach', 500, 0, 40, 1, 1); await car('driving in the car park', -215, -3.55, 95, 1.57, 1); await car('driving at the airfield', -1100, 0.1, -120, 1.57, 1); await car('driving inside a house', -120, 0.3, 300, 0, 1); await car('car in the sea', 700, -3, 0, 0, 1); await car('rolled over in the air', 160, 40, 100, 0, 1); await car('burning police car', 285, 0.05, 420, 3.1, 1, { type: 'police', hp: 40, flat: 1 }); await car('unknown car type', 285, 0.05, -300, 3.1, 1, { type: 'spaceship', col: 'red' });
      await car('own car parked near by', 409.5, 0.05, 40, 0, 0); await car('left on the road', 160, 0.05, -20, 0, 0); await car('own car on foot far away', -300, 0.17, 300, 0.5, 0);
      return out;""")
    for q in r:
        a, c, n = q['a'], q['c'], q['name']; drive = n.startswith(('driving', 'rolled', 'burning', 'unknown', 'car in the sea'))
        okay = not q['e'] and not q['wet'] and not q['high'] and c['hp'] > 0 and c['wanted'] == 0 and not c['mis'] and not c['act'] and q['drift'] < 1.2
        if drive: okay = okay and c['st'] == 'car' and c['veh'] is not None
        else: okay = okay and c['st'] == 'foot' and not c['road'] and q.get('free')
        if n.startswith('in ') and any(k in n for k in ('FRUT', 'DINER', 'GYM', 'HOTEL', 'CLUB', 'BOUT', 'APART', 'PARK')): okay = okay and c['place'].lower() in n.lower()
        check('spot: ' + n, okay, q)
    w = max(r, key=lambda q: q['ms']); note('  slowest load in place', w['ms'], 'ms (' + w['name'] + ');', ' · '.join(f"{q['name']}→{q['c']['place']}" for q in r if q['name'] in ('open sea', 'on a roof', 'in the boat', 'in the plane', 'in the helicopter', 'dying', 'in a mission', 'car in the sea')))
    for k, v in {'driving on the beach': 'keep', 'driving at the airfield': 'keep', 'driving in the car park': 'keep'}.items():
        q = next(x for x in r if x['name'] == k); check(k + ' stays there', abs(q['c']['y'] - (-3.6 if 'park' in k else q['c']['y'])) < 0.4 and not q['c']['road'], q)
    e = d.errors(); check('no console errors (spots)', not e, e[:4]); await d.close()

async def reload(b):
    """real page loads on one device: on foot, driving, indoors, in the plane; leaving the page is what saves"""
    d = await Dev(b, 'A').open(start='PLAY')
    r = await d.js(STUFF + """ hour(15); g.player.teleport(g.player.renderPos.clone().set(405.5, 0.17, 60), 1); await run(1); S.saveNow('manual'); g.player.money = 12555; await run(0.2);
      const ms = []; for (let i = 0; i < 80; i++) { g.player.money += 1; g.player.teleport(g.player.renderPos.clone().add({ x: 0, y: 0, z: 0.7 }), 1); const t = performance.now(); S.saveNow('manual'); ms.push(performance.now() - t); await new Promise((r) => setTimeout(r, 5)); } ms.sort((a, b) => a - b); const m = g.player.money; g.player.money = 12600;
      return { ms: [ms[40], ms[72], ms[79]].map((x) => +x.toFixed(2)), size: S.size, sign: S.ui.sign.textContent, stats: S.stats, m };""")
    note('  time per save (middle, 90 %, worst):', r['ms'], 'ms · size', r['size'], 'bytes'); check('save is quick', r['ms'][1] < 4, r); check('save is small', r['size'] < 40000, r)
    await d.pg.goto('about:blank'); await d.open() # leaving the page: only pagehide can have saved the 12600
    t = await d.js("return { play: txt('.ttl .play'), card: txt('.sv-card'), links: txt('.sv-links button'), n: Object.keys(localStorage).filter((k) => k.startsWith('heatwave')).join() };")
    check('title offers Continue with a summary', t['play'] == 'CONTINUE' and '$12,600' in t['card'] and '2 of 11 missions' in t['card'] and 'Solana Drive, 15:' in t['card'] and 'on this device' in t['card'] and 'New game' in t['links'], t)
    r = await d.js("""press('CONTINUE'); await run(1); const p = g.player, v = g.vehicles.spawn('coupe', 396 + 1.8, 0.05, 100, 0, { paint: '#1d4f91' }); const a = now(); const out = { a, own: [...p.hwOwn], smg: p.hwA.smg, gren: p.hwA.grenade.clip, done: g.missions.done, tok: HWX.mis.sv.tok, best: HWX.mis.sv.best, jump: HWX.mis.sv.jump, rep: HWX.life.sv.rep, n: HWX.life.sv.n, apt: HWX.interiors.x.own.apt, hosp: g.hospitals.length, sens: [g.settings.sens, g.input.sens], fov: g.cam.baseFov, radio: g.audio.station, hud: g.hud.money, help: g.hud.el.help.innerHTML.length > 0, play: Math.round(S.play), fade: !!document.querySelector('.sv-fade') };
      p.teleport(v.group.position.clone().add({ x: 2.2, y: 0.1, z: 0 }), 0); g.vehicles.list.filter((o) => o !== v && o.group.position.distanceTo(v.group.position) < 9).forEach((o) => g.vehicles.remove(o)); p.enterCar(v); await run(1.2); key('w'); await run(1.6); key('w', false); v.health = 610; out.car = now(); out.speed = v.speed; S.sig = null; return out;""")
    a = r['a']; check('continue on foot', a['st'] == 'foot' and abs(a['x'] - 405.5) < 2 and 100 < a['z'] < 125 and a['money'] == 12600 and a['hp'] in (71, 72) and a['ar'] == 45 and a['w'] == 'grenade' and not a['road'] and abs(a['hour'] - 15) < 0.3, a)
    check('everything is back', set(r['own']) == {'fists', 'pistol', 'smg', 'grenade'} and r['done'] == ['joyride', 'heat'] and r['tok'] == [1, 2, 7] and r['best']['range'] == 85 and r['jump'] == ['j1'] and round(r['rep']) == 40 and r['n'].get('mugStop') == 2 and r['apt'] and r['hosp'] == 5 and r['sens'] == [1.35, 1.35] and r['fov'] == 66 and r['radio'] == 2 and r['hud'] == 12600, r)
    check('driving', r['car']['st'] == 'car' and abs(r['speed']) > 0.3, (r['speed'], r['car'])); await d.pg.goto('about:blank'); await d.open()
    r = await d.js("""press('CONTINUE'); await run(0.2); const v = g.player.vehicle, o = { a: now(), type: v && v.type, col: v && '#' + v.model.paint.color.getHexString(), hp: v && Math.round(v.health), driver: v && v.driver === g.player, near: g.traffic.cars.filter((c) => c.v.group.position.distanceTo(g.player.renderPos) < 14).length }; await run(3); o.b = now(); key('w'); await run(2); key('w', false); o.speed = v && v.speed; o.view = g.cam.cam.position.distanceTo(g.player.renderPos);
      v.body.setLinvel({ x: 0, y: 0, z: 0 }, true); await run(0.1); g.player.exitCar(); await run(1); const q = HWX.interiors.sites.find((s) => s.key === 'diner').W.P(1.2, 0.18, 3); g.player.teleport(g.player.renderPos.clone().set(...q), 0); await run(3); o.in = now(); o.left = S.carInfo(); return o;""")
    check('continue in the car, on the road, same car', r['a']['st'] == 'car' and r['type'] == 'coupe' and all(abs(int(r['col'][i:i + 2], 16) - int('1d4f91'[i - 1:i + 1], 16)) < 3 for i in (1, 3, 5)) and 560 < r['hp'] <= 610 and r['driver'] and r['near'] == 0 and r['b']['road'] and abs(r['a']['z'] - r['b']['z']) < 1 and r['speed'] > 4 and r['view'] < 14, r)
    await d.pg.goto('about:blank'); await d.open()
    r = await d.js("""press('CONTINUE'); await run(2); const o = { a: now(), free: await free(), room: !!HWX.interiors.sites.find((s) => s.key === 'diner').group, own: g.vehicles.list.filter((v) => v === S.car).map((v) => [v.type, Math.round(v.group.position.x), Math.round(v.group.position.z), v.stowed]) };
      const pl = HWX.planes[0]; g.player.teleport(pl.pos.clone().add({ x: 3, y: -0.9, z: 0 }), 0); await run(0.5); HWX.planeEnter(pl); await run(2); pl.ctl.thr = 1; key('w'); await run(9); key('w', false); o.fly = now(); o.px = pl.pos.x; return o;""")
    check('continue indoors', r['a']['st'] == 'foot' and r['a']['place'] == 'Diner' and r['free'] and r['room'], r); check('own car still where it was left', len(r['own']) == 1 and r['own'][0][0] == 'coupe' and not r['own'][0][3] and abs(r['own'][0][1] - 394) < 8, r['own'])
    check('in the plane', r['fly']['st'] == 'craft', r); await d.pg.goto('about:blank'); await d.open()
    r = await d.js("press('CONTINUE'); await run(3); const pl = HWX.planes[0]; return { a: now(), plane: [pl.pos.x, pl.pos.z, pl.mode], dist: g.player.renderPos.distanceTo(pl.pos), free: await free(), note: g.hud.el.notify.textContent, stats: S.stats };")
    check('continue after flying: on the airfield next to the plane', r['a']['st'] == 'foot' and r['a']['place'] == 'Solana Airfield' and r['dist'] < 12 and r['plane'][2] == 'park' and r['free'], r)
    note('  statistics:', {k: v if isinstance(v, int) else round(v) for k, v in r['stats'].items()}); e = d.errors(); check('no console errors (reload)', not e, e[:4]); await d.close()

PHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/19.0 Mobile/15E148 Safari/604.1'
MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36'
FASTCLOUD = "S.cloud.gap = 400; S.cloud.flushGap = 20; S.cloud.pace = 0.02;"
async def cloud(b):
    """a Mac and a phone hand one game back and forth; slow answers, offline, full"""
    mac, tel = Dev(b, 'mac', MAC), Dev(b, 'phone', PHONE)
    await mac.open({'docs': {}}, start='PLAY')
    r = await mac.js(FASTCLOUD + STUFF + "await run(1); S.saveNow('manual'); await new Promise((r) => setTimeout(r, 700)); g.pause(true); await new Promise((r) => setTimeout(r, 300)); return { docs: __cl.docs, line: txt('.sv-line'), sets: __cl.sets };")
    docs = r['docs']; check('first game goes online', SAVE in docs and docs[SAVE]['devName'] == 'Mac' and docs[SAVE]['sum']['money'] == 12400, {k: v for k, v in r.items() if k != 'docs'}); check('pause menu says Synced', 'Synced' in r['line'] and 'Last saved' in r['line'], r['line'])
    await tel.open({'docs': docs, 'hold': True})
    r = await tel.js("""const o = { early: txt('.sv-t'), play: txt('.ttl .play') }; __cl.hold = false; const t = Date.now(); while (!S.offer && Date.now() - t < 9000) await new Promise((r) => setTimeout(r, 100)); o.late = txt('.sv-card'); o.play2 = txt('.ttl .play'); press('CONTINUE'); """ + FASTCLOUD + """ await run(1); o.a = now(); o.line = S.status(); o.sets = __cl.sets; g.player.money = 20000; g.missions.done.push('docks'); g.persist(); await new Promise((r) => setTimeout(r, 900)); o.sets2 = __cl.sets; o.doc = __cl.docs['%s'];
      __cl.fail = 'unavailable'; g.player.money = 20100; S.saveNow('manual'); await new Promise((r) => setTimeout(r, 600)); o.off = S.status(); __cl.fail = null; dispatchEvent(new Event('online')); await new Promise((r) => setTimeout(r, 900)); o.back = S.status(); o.docs = __cl.docs; const n = __cl.sets; await run(2); await new Promise((r) => setTimeout(r, 900)); o.idle = __cl.sets - n; o.fov = [g.settings.fov, g.settings.sens]; return o;""" % SAVE)
    check('phone: title first, the online game appears later', r['play'] == 'PLAY' and 'Looking for your saved game' in r['early'] and r['play2'] == 'CONTINUE' and '$12,400' in r['late'] and 'on your Mac' in r['late'], r['early'] + ' // ' + r['late'])
    check('phone goes on with the game of the Mac', r['a']['money'] == 12400 and r['a']['w'] == 'grenade' and r['line'] == 'Synced', r['a']); check('sound and mouse travel, screen settings stay', r['fov'][0] == 58 and r['fov'][1] == 1.35, r['fov'])
    check('phone saves online', r['doc']['devName'] == 'iPhone' and r['doc']['sum']['money'] == 20000 and r['sets2'] <= 2, (r['doc']['devName'], r['doc']['sum'], r['sets2'])); check('offline and back', r['off'].startswith('Offline') and r['back'] == 'Synced' and r['docs'][SAVE]['sum']['money'] == 20100, (r['off'], r['back'])); check('standing still writes nothing', r['idle'] <= 1, r['idle'])
    await mac.open({'docs': r['docs']})
    r = await mac.js("""await new Promise((r) => setTimeout(r, 400)); const o = { card: txt('.sv-card'), older: S.backups().length }; press('CONTINUE'); await run(1); o.a = now(); o.done = g.missions.done; o.fov = g.settings.fov; """ + FASTCLOUD + """ o.line = S.status();
      __cl.fail = 'quota_exceeded'; for (let i = 0; i < 4; i++) { g.player.money += 100; S.saveNow('manual'); await new Promise((r) => setTimeout(r, 120)); } o.full = [S.cloud.state, S.status(), S.cloud.writes]; return o;""")
    check('Mac gets the newer game of the phone', '$20,100' in r['card'] and 'on your iPhone' in r['card'] and r['a']['money'] == 20100 and r['done'][-1] == 'docks' and r['fov'] == 66 and r['older'] == 0, r); check('online storage full: calm', r['full'][0] == 'full' and r['full'][1] == 'Saved on this device' and r['full'][2] == 1, r['full'])
    e = mac.errors() + tel.errors(); check('no console errors (cloud)', not e, e[:4]); await mac.close(); await tel.close()

async def conflict(b):
    """both devices went on by themselves; a game that turns up while playing; the same game in two tabs"""
    mac = Dev(b, 'mac', MAC); await mac.open({'docs': {}}, start='PLAY')
    docs = (await mac.js(FASTCLOUD + STUFF + "await run(1); S.saveNow('manual'); await new Promise((r) => setTimeout(r, 700)); const d = __cl.docs; __cl.never = 1; __cl.fail = 'unavailable'; g.player.money = 30000; S.saveNow('manual'); return d;"))
    # the phone took the game at 12,400 and went on to 15,000
    other = await mac.js("""const d = JSON.parse(%s).text, lines = d.split('\\n'); const h = JSON.parse(lines[0].split(' ').slice(2).join(' ')); h.dev = 'd_phone1'; h.devName = 'iPhone'; h.base = Object.entries(h.vv)[0].join(':'); h.vv = { ...h.vv, d_phone1: 4 }; h.rev = 4; h.t = Date.now() - 7200e3; h.play = 4000; h.sum = { ...h.sum, money: 15000, done: 3, place: 'Downtown' };
      const sum = (s) => { let x = 0x811c9dc5; for (let i = 0; i < s.length; i++) x = Math.imul(x ^ s.charCodeAt(i), 0x01000193); return (x >>> 0).toString(36); }, L = (k, j) => k + ' ' + sum(j) + ' ' + j; const out = [L('HEATWAVE', JSON.stringify(h))]; for (const l of lines.slice(1)) { const [k, , ...j] = l.split(' '); let v = j.join(' '); if (k === 'player') { const p = JSON.parse(v); p.money = 15000; v = JSON.stringify(p); } out.push(L(k, v)); } return { v: 3, dev: 'd_phone1', devName: 'iPhone', rev: 4, t: h.t, play: 4000, sum: h.sum, text: out.join('\\n') };""" % json.dumps(json.dumps(docs[SAVE])))
    await mac.pg.goto('about:blank'); await mac.open({'docs': {SAVE: other}})
    r = await mac.js("""await new Promise((r) => setTimeout(r, 500)); const o = { ask: txt('.sv-t'), cards: [...document.querySelectorAll('.sv-two .sv-card')].map((e) => e.textContent), play: document.querySelector('.ttl .play').style.display, sets: __cl.sets };
      press('Keep this one', document.querySelector('.sv-two .sv-card')); await new Promise((r) => setTimeout(r, 400)); o.card = txt('.sv-card'); o.btn = txt('.ttl .play'); o.older = S.backups().map((d) => [d.sum.money, d.devName]); o.online = __cl.docs['%s'].sum.money; o.vv = __cl.docs['%s'].vv; press('CONTINUE'); await run(0.5); o.money = g.player.money; return o;""" % (SAVE, SAVE))
    check('a real conflict asks and shows both', 'Which one do you want to keep' in r['ask'] and len(r['cards']) == 2 and '$30,000' in r['cards'][0] and '$15,000' in r['cards'][1] and 'iPhone' in r['cards'][1] and r['play'] == 'none' and r['sets'] == 0, r)
    check('keeping this one: played here, other in reserve, online copy follows', r['money'] == 30000 and '$30,000' in r['card'] and r['btn'] == 'CONTINUE' and [15000, 'iPhone'] in r['older'] and r['online'] == 30000, r)
    # something newer arrives while playing on
    r = await mac.js("""const { text, ...x } = %s, k = '%s'; const cur = __cl.docs[k].text.split('\\n'), H = JSON.parse(cur[0].split(' ').slice(2).join(' ')); g.player.money = 31000; S.saveNow('manual'); await run(0.2);
      const lines = text.split('\\n'), h = JSON.parse(lines[0].split(' ').slice(2).join(' ')); h.vv = { ...H.vv, d_phone1: 9 }; h.rev = 9; h.t = Date.now() - 60000; const sum = (s) => { let x = 0x811c9dc5; for (let i = 0; i < s.length; i++) x = Math.imul(x ^ s.charCodeAt(i), 0x01000193); return (x >>> 0).toString(36); }, j = JSON.stringify(h);
      const sets = __cl.sets; __cl.other(k, { ...x, text: ['HEATWAVE ' + sum(j) + ' ' + j, ...lines.slice(1)].join('\\n') }); await run(0.5); const o = { note: g.hud.el.notify.textContent, kind: S.offer && S.offer.kind }; g.player.money = 31500; S.saveNow('manual'); await new Promise((r) => setTimeout(r, 300)); o.sets = __cl.sets - sets; g.pause(true); o.card = txt('.sv-offer'); o.line = txt('.sv-line'); press('Load it'); o.paused = g.paused; await run(1); o.a = now(); o.older = S.backups().map((d) => d.sum.money); o.online = __cl.docs[k].sum.money; return o;""" % (json.dumps(other), SAVE))
    check('newer game while playing: offered, not forced, never overwritten', 'iPhone' in r['note'] and r['sets'] == 0 and '$15,000' in r['card'] and 'Load it' in r['card'], r); check('loading it in place', r['a']['money'] == 15000 and r['a']['st'] == 'foot' and 31500 in r['older'] and not r['paused'], r)
    # another tab of the same browser takes over
    pg2 = await mac.cx.new_page(); await pg2.goto(f'http://127.0.0.1:{PORT}/THIRD_PARTY_NOTICES.txt'); await pg2.evaluate("localStorage.setItem('heatwave3.tab', 't_other')"); await asyncio.sleep(0.5)
    r = await mac.js("g.player.money = 99; const s = S.saveNow('manual'), o = { s, paused: g.paused, line: txt('.sv-line'), passive: S.passive, m: S.doc.sum.money }; press('Play here instead'); await run(0.5); o.after = [S.passive, g.paused, S.saveNow('manual')]; return o;"); await pg2.close()
    check('second tab: this one stops saving and says so', r['s'] is False and r['paused'] and 'another tab' in r['line'] and r['m'] != 99, r); check('and can take over again', r['after'] == [False, False, True], r)
    e = [x for x in mac.errors() if 'pretend' not in x]; check('no console errors (conflict)', not e, e[:4]); await mac.close()

async def misc(b):
    """codes, new game and back, silent or forbidden cloud, blocked or full storage, damaged and old saves, leaving at bad moments"""
    d = await Dev(b, 'A', MAC).open({'never': True}, start='PLAY')
    r = await d.js("window.wait = (ms) => new Promise((r) => setTimeout(r, ms)); " + STUFF + """ await run(1); S.saveNow('manual'); const o = { line: S.status(), state: S.cloud.state }; g.pause(true); press('Save codes'); await wait(500); const [a, b2] = document.querySelectorAll('.sv-win textarea'); o.code = a.value; const ev = new KeyboardEvent('keydown', { key: 'p', bubbles: true }); b2.dispatchEvent(ev); o.leak = g.input.pressed.has('p'); b2.value = 'nonsense'; press('Load this code'); await wait(50); o.err = txt('.sv-win .bad'); b2.value = a.value.slice(0, 80); press('Load this code'); await wait(50); o.err2 = txt('.sv-win .bad');
      g.player.money = 50; b2.value = 'my game: ' + a.value + ' see you'; press('Load this code'); await wait(100); o.ask = txt('.sv-win'); press('Load it'); await run(0.5); o.money = g.player.money; o.older = S.backups().length; g.pause(false);
      const leave = async (n, f) => { const x = { n }; f(); await run(0.6); S.sig = null; x.saved = S.saveNow('quit'); x.st = S.doc.parts.player.st; x.mis = S.doc.parts.player.mis; x.act = S.doc.parts.player.act; return x; }; o.bad = [];
      o.bad.push(await leave('mission', () => g.missions.start(g.missions.defs.find((q) => q.id === 'heat')))); g.missions.fail('test'); g.police.clear(); await run(5);
      o.bad.push(await leave('side job', () => { g.player.teleport(g.player.renderPos.clone().set(404.5, 0.17, 99), 0); HWX.mis.acts.forEach((a) => { a.wait = false; }); })); HWX.mis.endAct && HWX.mis.endAct(false, null); await run(1);
      o.bad.push(await leave('falling over', () => g.player.knockDown(g.player.renderPos.clone().set(3, 4, 0)))); await run(4); o.bad.push(await leave('dying', () => g.player.damage(999, null, null, 'fall'))); return o;""")
    check('cloud that never answers changes nothing', r['state'] == 'connecting' and r['line'] == 'Saved on this device', r['line']); check('save code round trip in the window', r['code'].startswith('HW3-') and 'not a save code' in r['err'] and 'not complete' in r['err2'] and '$12,400' in r['ask'] and r['money'] == 12400 and r['older'] == 1 and not r['leak'], {k: v for k, v in r.items() if k != 'code'}); note('  save code length', len(r['code']))
    check('leaving in a mission, side job, fall or death still saves', all(x['saved'] for x in r['bad']) and r['bad'][0]['mis'] == 'heat' and r['bad'][1]['act'] == 'range' and r['bad'][3]['st'] == 'dead', r['bad'])
    await d.pg.goto('about:blank'); await d.open({'docs': {}, 'fail': None}) # quit while dying: wakes up in hospital, poorer
    r = await d.js("""window.wait = (ms) => new Promise((r) => setTimeout(r, ms)); await wait(300); press('CONTINUE'); await run(2); const o = { a: now(), note: g.hud.el.notify.textContent }; __cl.fail = 'invalid_argument'; S.cloud.flushGap = S.cloud.gap = 10; g.player.money += 7; S.saveNow('manual'); await wait(200); o.forbidden = [S.cloud.state, S.cloud.why, S.status()]; return o;""")
    check('left while dying: wakes up safe, bill paid', r['a']['st'] == 'foot' and r['a']['hp'] >= 95 and r['a']['money'] < 12400 and not r['a']['road'], r); check('no right to write online: quietly local', r['forbidden'] == ['off', 'may not write', 'Saved on this device'], r['forbidden'])
    await d.pg.goto('about:blank'); await d.open()
    r = await d.js("""window.wait = (ms) => new Promise((r) => setTimeout(r, ms)); const old = S.doc.sum.money, o = { old }; press('New game'); await wait(50); o.ask = txt('.sv-win'); press('Start a new game'); await run(1); o.a = now(); o.own = [...g.player.hwOwn]; o.tok = HWX.mis.sv.tok.length; o.apt = HWX.interiors.x.own.apt; o.hosp = g.hospitals.length; o.done = g.missions.done.length; o.rep = HWX.life.sv.rep; o.sens = g.settings.sens; await wait(400); o.saved = S.doc && S.doc.sum.money; o.older = S.backups().map((x) => x.sum.money); g.pause(true); press('Older games'); press('Bring back'); await run(1); o.b = now(); o.apt2 = HWX.interiors.x.own.apt; g.pause(false);
      const blocked = Object.getOwnPropertyDescriptor(Storage.prototype, 'setItem'); let n = 0; Storage.prototype.setItem = () => { n++; const e = new Error('no room'); e.name = 'QuotaExceededError'; throw e; }; const say = []; S.on('notice', (t) => say.push(t)); for (let i = 0; i < 3; i++) { g.player.money += 1; S.saveNow('manual'); } Object.defineProperty(Storage.prototype, 'setItem', blocked); o.say = say; o.n = n; return o;""")
    check('new game starts from zero, settings stay', '“Older games”' in r['ask'] and r['a']['money'] == 500 and r['own'] == ['fists', 'pistol'] and r['tok'] == 0 and not r['apt'] and r['hosp'] == 4 and r['done'] == 0 and r['rep'] == 0 and r['sens'] == 1.35 and r['a']['st'] == 'foot' and abs(r['a']['x'] - 405.5) < 2, r)
    check('the old game can be brought back', r['old'] in r['older'] and r['b']['money'] == r['old'] and r['apt2'], r); check('full storage is said once', len(r['say']) == 1 and 'save code' in r['say'][0], r['say'])
    await d.js("const k = ['heatwave3.a', 'heatwave3.b'], n = k.map((x) => parseInt(localStorage.getItem(x))), i = n[0] > n[1] ? 0 : 1; S.off = true; localStorage.setItem(k[i], localStorage.getItem(k[i]).slice(0, 300)); return 1;"); await d.open()
    r = await d.js("const o = { play: txt('.ttl .play'), card: txt('.sv-card') }; localStorage.clear(); localStorage.setItem('heatwave2', JSON.stringify({ settings: { quality: 'low', sens: 1.2, avatar: 'Female_Adult_12', fov: 70 }, money: 8400, done: ['joyride'], hwm: { best: {}, tok: [3], jump: [], n: 1 }, wpn: { own: ['fists', 'pistol', 'shotgun'], a: { shotgun: [4, 20] }, cur: 'shotgun' }, hwl: { rep: 20 }, ix: { apt: true } })); S.off = true; return o;")
    check('torn newest copy: the one before it is used', r['play'] == 'CONTINUE' and '$' in r['card'], r); await d.open()
    r = await d.js("const o = { play: txt('.ttl .play'), card: txt('.sv-card') }; press('CONTINUE'); await run(1); o.a = now(); o.look = g.player.c.T.name; o.own = [...g.player.hwOwn]; o.tok = HWX.mis.sv.tok; o.apt = HWX.interiors.x.own.apt; o.fov = g.settings.fov; o.kept = localStorage.getItem('heatwave2').length > 100; return o;")
    check('save from before the update', r['play'] == 'CONTINUE' and '$8,400' in r['card'] and r['a']['money'] == 8400 and r['a']['w'] == 'shotgun' and r['look'] == 'Female_Adult_12' and r['tok'] == [3] and r['apt'] and r['fov'] == 70 and r['kept'], r)
    e = d.errors(); check('no console errors (misc)', not e, e[:4]); await d.close()
    z = Dev(b, 'blocked'); z.cx = await b.new_context(viewport={'width': 900, 'height': 560}); await z.cx.add_init_script("Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('denied', 'SecurityError'); } })"); await z.open(start='PLAY')
    r = await z.js("const say = []; S.on('notice', (t) => say.push(t)); await run(1); for (let i = 0; i < 3; i++) { g.player.money += 100; S.saveNow('manual'); } return { say, a: now(), code: (await S.code()).length };"); check('storage blocked: plays on, says it once, codes work', len(r['say']) <= 1 and r['a']['money'] == 800 and r['code'] > 100, r); e = z.errors(); check('no console errors (blocked)', not e, e[:4]); await z.close()

STEPS = {'spots': spots, 'reload': reload, 'cloud': cloud, 'conflict': conflict, 'misc': misc}
async def main():
    global PORT; want = sys.argv[1:] or [k for k in STEPS if k != 'shots']; heavy = 'shots' in want
    with Slot(heavy):
        PORT = serve(os.environ.get('DIST') or ROOT + '/dist'); t0 = time.time()
        async with async_playwright() as p:
            b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=ARGS)
            for k in want:
                t = time.time(); n = len(bad); note(f'{k} …')
                try: await STEPS[k](b)
                except Exception as e: bad.append(k); note('  STOPPED', str(e)[:900])
                note(f'  {k}: {"ok" if len(bad) == n else "problems"} in {time.time() - t:.0f} s')
            await b.close()
    note(f'{count - len(bad)} of {count} checks passed' + (', failed: ' + ', '.join(bad) if bad else '')); sys.exit(1 if bad else 0)
if __name__ == '__main__': asyncio.run(main())
