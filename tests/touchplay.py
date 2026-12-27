#!/usr/bin/env python3
"""Plays the game on a phone with REAL fingers (several at once, through the browser's own touch input) and looks at the screen the way a thumb does.

  python3 tests/touchplay.py [--size 844x390] [--only car,boat] [--shots DIR] [--draw] [--dist dist] [--insets 47,47,0,21]

In every state: are all needed buttons there, at least 44 pixels big, free of anything on top, clear of the notch and of the home bar, does each one really do its job,
does nothing lie over something else, and does no text name a key? Says ALL GOOD or lists what failed (exit code 1).
--shots DIR  a picture of every state (over a grey street; with --draw over the real game, which is slow and takes the heavy queue)
--insets     left,right,top,bottom: what an iPhone 14 held sideways keeps for itself. Upright: --size 390x844 --insets 0,0,47,34, in Safari --size 390x664 --insets 0,0,0,0"""
import argparse, asyncio, os, sys, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import Slot, serve, HELPERS, IPHONE, wrap
from playwright.async_api import async_playwright

PAGE = r"""() => {
  const g = window.__game, p = g.player, V3 = p.renderPos.constructor; window.V3 = V3; let S = window.__inset = { l: 0, r: 0, t: 0, b: 0 };
  window.vis = (e) => { if (!e || !e.isConnected) return false; let o = 1; for (let n = e; n && n.nodeType === 1; n = n.parentElement) { const s = getComputedStyle(n); if (s.display === 'none' || s.visibility === 'hidden') return false; o *= +s.opacity; } const r = e.getBoundingClientRect(); return o > .05 && r.width > 1 && r.height > 1; };
  const nm = (e) => !e ? 'nothing' : e.id ? '#' + e.id : e.dataset && (e.dataset.k || e.dataset.x || e.dataset.b) ? `[${e.dataset.k || e.dataset.x || e.dataset.b}]` : '.' + String(e.className && e.className.baseVal !== undefined ? 'svg' : e.className || e.tagName).split(' ').slice(0, 2).join('.');
  window.where = (q) => { const e = [...document.querySelectorAll(q)].find(vis); if (!e) return null; const r = e.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2, r.width, r.height]; };
  const PRESS = '.tc-b,.hud-prompts>*,.tc-turn,.hww-pt', INFO = '.hud-obj.on,.hud-help.in,.hud-feed>div.in,.hud-mm canvas,.hud-bar:not(.off),.hwp-stars.show,.hwp-st.show,.hwp-feed>div,.hud-cash:not(.off),.hud-clock:not(.off),.hud-area,.hud-veh,.hud-wpn .ammo,.hud-wpn .icon,.hud-speed,.hud-rev,.hud-dmg,.hud-sub,.hud-radio,.hud-fps,#hwfl,#hwflw b,#hwflw span,.hwc-sc,.hwc-pop,.hwc-meter,#hwcs,.sv-ok,#airarms .m,.hws-hud';
  const box = (e) => { const r = e.getBoundingClientRect(); return { e, n: nm(e), t: e.textContent.trim().slice(0, 34), x: r.x, y: r.y, r: r.right, b: r.bottom, w: r.width, h: r.height }; };
  // everything that is wrong with the screen as it is now
  window.wrong = (loose = '') => {
    const out = [], B = [...document.querySelectorAll(PRESS)].filter((e) => vis(e) && getComputedStyle(e).pointerEvents !== 'none').map(box), I = [...document.querySelectorAll(INFO)].filter((e) => vis(e) && +getComputedStyle(e).opacity > .8).map(box), skip = loose ? new RegExp(loose) : null;
    for (const b of B) {
      if (Math.min(b.w, b.h) < 43.6) out.push(`${b.n} "${b.t}" is only ${b.w.toFixed(0)} x ${b.h.toFixed(0)}`);
      for (const [fx, fy] of [[.5, .5], [.2, .5], [.8, .5], [.5, .2], [.5, .8]]) { const t = document.elementFromPoint(b.x + b.w * fx, b.y + b.h * fy); if (!(t && (t === b.e || b.e.contains(t)))) { out.push(`${b.n} "${b.t}" is covered by ${nm(t)}`); break; } }
    }
    for (const b of [...B, ...I]) { const T = `${b.n} "${b.t}"`; if (b.x < S.l - 1 || b.r > innerWidth - S.r + 1) out.push(`${T} lies under the notch: ${b.x.toFixed(0)} to ${b.r.toFixed(0)}`); if (b.y < S.t - 1) out.push(`${T} sticks out at the top: ${b.y.toFixed(0)}`); if (b.b > innerHeight - S.b + 1) out.push(`${T} lies in the home bar: ${b.b.toFixed(0)} of ${innerHeight}`); }
    const A = [...B, ...I]; for (let i = 0; i < A.length; i++) for (let j = i + 1; j < A.length; j++) { const a = A[i], b = A[j]; if (a.e.contains(b.e) || b.e.contains(a.e)) continue; const w = Math.min(a.r, b.r) - Math.max(a.x, b.x), h = Math.min(a.b, b.b) - Math.max(a.y, b.y); if (w > 3 && h > 3) out.push(`${a.n} "${a.t}" and ${b.n} "${b.t}" overlap by ${w.toFixed(0)} x ${h.toFixed(0)}`); }
    return skip ? out.filter((x) => !skip.test(x)) : out;
  };
  // words on the screen that only make sense with a keyboard or a mouse
  const KEYS = /\b(press|click|mouse|key(?:s|board)?)\b/i, said = (window.__said = new Set());
  new MutationObserver((l) => { for (const r of l) { const n = r.target.nodeType === 1 ? r.target : r.target.parentElement; const e = n && n.closest('#hud,.hud-prompts,#hwflw,.hwi-menu,.hww-shop,.hwm-jobs,.hwl-ph'); if (!e || document.body.dataset.dev !== 'touch') continue; for (const k of n.querySelectorAll('.gk:not(.tk)')) said.add('key sign "' + k.textContent + '" in "' + k.parentElement.textContent.trim().slice(0, 70) + '"'); if (KEYS.test(n.textContent) && n.textContent.length < 300) said.add('"' + n.textContent.trim().slice(0, 90) + '"'); } }).observe(document.body, { subtree: true, childList: true, characterData: true });
  window.tp = (x, z, y, h = 0) => { p.teleport(new V3(x, (y ?? g.physics.groundY(x, z, 3)) + 0.05, z), h); g.cam.inited = false; g.cam.yaw = h; };
  // back on foot, healthy, at the start, nobody after you
  window.home = async (x = 405.5, z = 26) => { if (HWX.life) HWX.life.on = 0; if (g.paused) g.pause(false); if (g.hud.mapOpen) g.hud.toggleMap(false); if (p.state === 'car') p.exitCar(true); if (p.state === 'craft' && p.craft) { if (p.craft.isPlane) { p.craft.ejectPilot(false, p.craft.vel.clone().set(0, 0, 0)); } else { key('f'); await run(.1); key('f', false); await run(.3); key('f'); await run(.1); key('f', false); } } await run(.4); for (let i = 0; i < 50 && p.state !== 'foot' && p.state !== 'swim'; i++) await run(.2); g.police.clear(); p.health = 100; p.armor = 0; HWX.arsenal.equip(p, 'fists'); tp(x, z, null, -Math.PI / 2); await run(.8); g.hud.hideHelp(); g.hud.el.sub.style.opacity = 0; for (const d of [...g.hud.el.feed.children]) d.remove(); g.hud.fq.length = 0; };
  window.flat = () => { const R = HWX.airport.runway; return [R.x0 + 420, R.z]; }; // wide, empty, level
  window.car = async (type) => { const [x, z] = flat(); tp(x, z, null, Math.PI / 2); await run(.5); const v = g.vehicles.spawn(type, x, g.physics.groundY(x, z, 3) + .4, z + 4, Math.PI / 2, {}); v.hwMine = true; window.V = v; await run(.8); const q = v.group.position, s = v.yaw(); tp(q.x + Math.cos(s) * (v.T.W / 2 + .75), q.z - Math.sin(s) * (v.T.W / 2 + .75), null, s); await run(.5); };
  window.st = () => `${g.state}${g.paused ? ' paused' : ''} ${p.state} at ${p.renderPos.toArray().map((v) => v.toFixed(0))}`;
  addEventListener('resize', () => { S = window.__inset; });
}"""

class Phone:
    def __init__(s, pg, cdp, a): s.pg, s.cdp, s.a = pg, cdp, a; s.bad = []; s.n = 0; s.scene = ''; s.logs = []; s.pics = 0
    # ---- fingers
    async def _t(s, typ, i, x, y): await s.cdp.send('Input.dispatchTouchEvent', {'type': typ, 'touchPoints': [{'x': x, 'y': y, 'id': i, 'radiusX': 12, 'radiusY': 12, 'force': .5}]})
    async def down(s, i, x, y): s.f[i] = (x, y); await s._t('touchStart', i, x, y)
    async def move(s, i, x, y): s.f[i] = (x, y); await s._t('touchMove', i, x, y)
    async def up(s, *ids):
        for i in ids or list(s.f):
            if i in s.f: x, y = s.f.pop(i); await s._t('touchEnd', i, x, y)
    f = {}
    async def put(s, i, sel):
        w = await s.pg.evaluate('(q) => where(q)', sel)
        if not w: s.ok(f'{sel} is there to be pressed', False); return False
        await s.down(i, w[0], w[1]); return True
    async def tap(s, sel, i=9, game=.1):
        if not await s.put(i, sel): return False
        if game: await s.run(game)
        await asyncio.sleep(.03); await s.up(i); await s.run(.07) if game else None; await asyncio.sleep(.04); return True
    async def tap_at(s, x, y, i=9, game=0): await s.down(i, x, y); await asyncio.sleep(.04); await s.run(game) if game else None; await s.up(i); await asyncio.sleep(.05)
    async def drag(s, i, x0, y0, x1, y1, n=8, game=.2, wait=0):
        await s.down(i, x0, y0)
        for k in range(1, n + 1):
            await s.move(i, x0 + (x1 - x0) * k / n, y0 + (y1 - y0) * k / n)
            if game: await s.run(game / n)
            if wait: await asyncio.sleep(wait / n)
    # ---- the game
    async def js(s, code): return await s.pg.evaluate(wrap(code))
    async def run(s, sec): await s.pg.evaluate(f'() => run({sec})')
    async def settle(s, sec=.2): await s.run(sec); await asyncio.sleep(.2)
    # ---- what we want to see
    def ok(s, what, good, more=''):
        s.n += 1
        if not good: s.bad.append(f'{s.scene}: {what} {more}'); print(f'   FAIL {what} {more}', flush=True)
        elif s.a.all: print(f'   ok   {what} {more}', flush=True)
        return good
    async def need(s, *keys):
        for k in keys: q = k if k[0] in '.#[' else f'.tc-b[data-k="{k}"]' if k not in ('jobs', 'phone') else f'.tc-b[data-x={k}]'; s.ok(f'button {k} is there', await s.pg.evaluate('(q) => !!where(q)', q))
    async def look(s, name, loose='', wait=.45):
        if s.a.draw:
            for _ in range(3): await s.pg.evaluate('() => step(1, 1/30, true)')
        await asyncio.sleep(wait)
        if s.a.shots: await s.pg.screenshot(path=f'{s.a.shots}/{s.pics:02d}_{name}.jpg', type='jpeg', quality=86, timeout=300000); s.pics += 1
        for x in await s.pg.evaluate('(l) => wrong(l)', loose): s.ok(name, False, x)
        s.n += 1
    async def words(s):
        for x in await s.pg.evaluate('() => { const r = [...__said]; __said.clear(); return r; }'): s.ok('the words fit a phone', False, x)

# ================================================================ the states
SC = {}
def scene(f): SC[f.__name__] = f; return f
LEFT = lambda P: (P.w * .2, P.h * .74)

@scene
async def foot(P):
    x, y = LEFT(P); await P.js('await home(); return 1'); await P.need('pause', 'map', 'jobs', 'phone', 'fire', 'jump,space'); await P.look('foot')
    await P.down(1, x, y); await P.move(1, x, y - 34); await P.run(1.2); v = await P.js('return Math.hypot(p().vel.x, p().vel.z)'); P.ok('a small push walks', .8 < v < 4.2, f'{v:.1f} m/s')
    await P.move(1, x, y - 88); await P.run(1.4); v = await P.js('return Math.hypot(p().vel.x, p().vel.z)'); P.ok('the whole way runs', v > 5.5, f'{v:.1f} m/s'); await P.look('running')
    a = await P.js('return g.cam.yaw'); await P.drag(2, P.w * .62, P.h * .4, P.w * .62 + 110, P.h * .4); b = await P.js('return g.cam.yaw'); P.ok('the right thumb looks around while running', .4 < abs(b - a) < 2.2, f'{abs(b - a):.2f} rad for 110 px'); await P.up(2)
    await P.put(3, '.tc-b[data-k="jump,space"]'); await P.run(.12); P.ok('JUMP while running', await P.js('return !p().grounded || p().vy > .5')); await P.up(3); await P.run(.9); await P.up(1); await P.run(.9); v = await P.js('return Math.hypot(p().vel.x, p().vel.z)'); P.ok('lets go, stands still', v < .3, f'{v:.1f}')
    await P.put(3, '.tc-b[data-k=fire]'); await P.run(.12); P.ok('HIT hits', await P.js('return p().punchClock >= 0 || p().c.punchT > 0 || (HWX.combat && HWX.combat.busy) || p().fireHold > 0')); await P.up(3); await P.run(1)
    await P.tap('.tc-b[data-x=jobs]'); await P.settle(); P.ok('JOBS opens the board', await P.js('return !!HWX.mis.jobsOpen')); await P.look('jobs board', '^\\[|tc-b|hud-|CANVAS')
    w = await P.pg.evaluate("() => { const e = [...document.querySelectorAll('.hwm-jobs .r:not([data-do])')][1], r = e.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2, r.height]; }"); P.ok('rows of the board are big enough for a thumb', w[2] >= 34, f'{w[2]:.0f} px'); await P.tap_at(w[0], w[1]); await P.settle(); P.ok('a tap on a job shows the way', await P.js('return !HWX.mis.jobsOpen && !!g.hud.maps.mark')); await P.js('g.hud.maps.setMark(null); return 1')
    await P.tap('.tc-b[data-x=phone]'); await P.settle(); P.ok('PHONE opens', await P.js('return HWX.life.isPhoneOpen()')); await P.look('phone', '^\\[|tc-b'); await P.tap_at(P.w / 2, P.h / 2); await P.settle(); P.ok('a tap closes the phone', await P.js('return !HWX.life.isPhoneOpen()'))

@scene
async def climb(P):
    await P.js("await home(); const [x, z] = flat(), y = g.physics.groundY(x, z, 5), R = g.physics.R, W = g.physics.world; const c = W.createCollider(R.ColliderDesc.cuboid(3, .8, .8).setTranslation(x, y + .8, z + 3.8).setCollisionGroups((1 << 16) | 0xffff), g.physics.staticBody); window.unwall = () => W.removeCollider(c, true); tp(x, z + 1.9, null, 0); await run(.5); window.C0 = HWX.climb.count; return 1"); x, y = LEFT(P)
    await P.down(1, x, y); await P.move(1, x, y - 40); await P.run(.15); await P.tap('.tc-b[data-k="jump,space"]'); await P.run(.12); await P.tap('.tc-b[data-k="jump,space"]'); await P.run(.25); P.ok('JUMP twice climbs', await P.js('return HWX.climb.count > C0')); await P.look('climbing'); await P.up(); await P.run(1.5); P.ok('and stands on top', await P.js('const y = p().renderPos.y - g.physics.groundY(p().renderPos.x, p().renderPos.z + 9, 5); unwall(); return y > 1.4'))

@scene
async def armed(P):
    await P.js("await home(); for (const id of ['pistol', 'smg', 'rifle', 'shotgun', 'sniper', 'grenade']) HWX.arsenal.give(p(), id, 90); HWX.arsenal.equip(p(), 'pistol'); await run(1); return 1"); await asyncio.sleep(.2); x, y = LEFT(P)
    await P.need('fire', 'aim', 'q', 'jump,space'); await P.look('armed'); await P.down(1, x, y); await P.move(1, x + 30, y - 30); await P.put(2, '.tc-b[data-k=aim]'); await P.run(.5); P.ok('AIM held aims', await P.js('return p().aiming')); a = await P.js('return g.cam.yaw')
    w = P.f[2]; [await P.move(2, w[0] - 10 * k, w[1] - 2 * k) or await P.run(.04) for k in range(1, 8)]; b = await P.js('return g.cam.yaw'); P.ok('the thumb on AIM also turns the view', .15 < abs(a - b) < 1.6, f'{abs(a - b):.2f} rad for 70 px'); await P.look('aiming')
    c = await P.js('return p().ammo.clip'); await P.put(3, '.tc-b[data-k=fire]'); await P.run(.4); P.ok('FIRE with the third finger while aiming and walking', await P.js('return p().ammo.clip') < c, f'{c} rounds before'); await P.up(); await P.settle(); P.ok('AIM ends with the hold', not await P.js('return p().aiming')); await P.tap('.tc-b[data-k=aim]'); await P.run(.5); P.ok('a tap on AIM keeps it on', await P.js('return p().aiming')); await P.look('aim stays on'); await P.tap('.tc-b[data-k=aim]'); await P.run(.4); P.ok('the next tap ends it', not await P.js('return p().aiming'))
    await P.need('.hww-rl'); await P.look('reload'); await P.tap('.hww-rl'); await P.run(.2); P.ok('RELOAD reloads', await P.js('return p().hwRl > 0')); await P.run(3); was = await P.js('return p().weapon'); await P.tap('.tc-b[data-k=q]'); await P.settle(.5); P.ok('WEAPON takes the next one', await P.js('return p().weapon') != was)
    await P.put(4, '.tc-b[data-k=q]'); await P.run(.6); await P.up(4); await P.settle(.1); P.ok('WEAPON held shows them all', await P.js("return document.querySelectorAll('.hww-pt').length > 5")); await P.look('all weapons', 'hud-money|hud-cash|hud-clock|\\[enter\\]'); await P.tap('.hww-pt[data-id=rifle],.hww-pt:nth-child(5)'); await P.settle(.4); P.ok('a tap picks one', await P.js("return !where('.hww-pt')"))
    await P.js("HWX.arsenal.equip(p(), 'rifle'); await run(.8); p().money += 250; g.hud.goal = { x: 380, z: 60, kind: 'checkpoint', text: 'First job: walk into the <b>yellow light</b>' }; g.hud.notify('You found a parcel: $250'); g.hud.notify('Your car is waiting in the garage'); g.hud.help('Tap <b>WEAPON</b> to change to it. This is a long card, to see that it finds room beside everything else.', 5); g.hud.subtitle('<b>Rosa:</b> Bring me the car and nobody asks a question. You have until midnight, so do not stop for the police.', 6); g.hud.timer(75); await run(.6); return 1"); await P.look('full screen', '.' if P.h > P.w or P.a.text > 1 else ''); # (everything at once: upright there is no room for that)
    await P.js('g.hud.goal = null; g.hud.timer(null); return 1')

async def drive(P, name, speed=6):
    x, y = LEFT(P); await P.put(2, '.tc-b[data-k=gas]'); await P.run(2.4); v = await P.js('return V.speed'); P.ok('GAS drives', v > speed, f'{v:.1f} m/s'); a = await P.js('return V.yaw()'); await P.down(1, x, y); await P.move(1, x + 40, y); await P.run(1); b = await P.js('return V.yaw()'); P.ok('the left thumb steers while GAS is held', abs(a - b) > .08, f'{a - b:.2f} rad'); await P.look(name)
    return x, y

@scene
async def car(P):
    await P.js("await home(); await car('ferrari'); return 1"); await P.settle(.8); await P.need('enter', '.hud-prompt'); await P.look('next to a car'); await P.tap('.hud-prompt'); await P.run(3); P.ok('the sign gets into the car', await P.js("return p().state === 'car'"), await P.js('return st()')); await P.settle(); await P.need('gas', 'brake', 'handbrake', 'enter', 'radio', 'camera', 'h', 'map', 'pause')
    x, y = await drive(P, 'car'); await P.move(1, x, y); await P.run(1.5)
    await P.move(1, x + 48, y); await P.put(3, '.tc-b[data-k=handbrake]'); await P.run(.6); P.ok('DRIFT slides', await P.js('return V.handbrake')); await P.up(3); await P.move(1, x, y); await P.run(.5); await P.up(2); await P.put(2, '.tc-b[data-k=brake]'); v0 = await P.js('return V.speed'); await P.run(1); v1 = await P.js('return V.speed'); P.ok('BRAKE brakes', v1 < v0 - 4, f'{v0:.1f} to {v1:.1f}'); await P.run(3.5); P.ok('BRAKE held reverses', await P.js('return V.speed < -1')); await P.up(); await P.run(.5)
    s = await P.js('return g.audio.station'); await P.tap('.tc-b[data-k=radio]'); await P.run(.2); P.ok('RADIO changes the station', await P.js('return g.audio.station') != s); await P.look('radio'); m = await P.js('return g.cam.carMode'); await P.tap('.tc-b[data-k=camera]'); P.ok('CAM changes the view', await P.js('return g.cam.carMode') != m); await P.tap('.tc-b[data-k=camera]'); await P.tap('.tc-b[data-k=camera]')
    await P.put(2, '.tc-b[data-k=h]'); await P.run(.2); P.ok('HORN sounds', await P.js('return V.horn')); await P.up(2); await P.tap('.tc-b[data-k=map]'); await asyncio.sleep(.2); P.ok('MAP opens', await P.js('return g.hud.mapOpen')); await P.tap('.hud-map [data-b=x]', game=0); await P.settle(); P.ok('CLOSE closes it', await P.js('return !g.hud.mapOpen'))
    await P.js('V.body.setLinvel({ x: 0, y: 0, z: 0 }, true); await run(.6); return 1'); await P.tap('.tc-b[data-k=enter]'); await P.run(2.2); P.ok('the exit button gets out', await P.js("return p().state === 'foot'"), await P.js('return st()'))

@scene
async def police(P):
    await P.js("await home(); await car('police'); p().enterCar(V); await run(3); return 1"); await P.settle(); s = await P.js('return !!V.siren'); await P.tap('.tc-b[data-k=h]'); await P.run(.2); P.ok('a tap switches the siren', await P.js('return !!V.siren') != s); await P.need('gas', 'brake', 'h'); P.ok('the button says SIREN', await P.js('return g.touch.b.h.textContent') == 'SIREN'); await P.look('police car'); await P.js('g.police.clear(); return 1')

@scene
async def tank(P):
    await P.js("await home(); await car('tank'); p().enterCar(V); await run(9); return 1"); await P.settle(); P.ok('in the tank', await P.js("return p().state === 'car'"), await P.js('return st()')); await P.need('gas', 'brake', 'fire', 'enter', 'camera'); await P.look('tank'); x, y = await drive(P, 'tank driving', 2); await P.put(3, '.tc-b[data-k=fire]'); await P.run(.3); P.ok('FIRE fires the gun', await P.js('return V.turret.load > .5')); await P.up(); await P.run(1); await P.js('g.police.clear(); return 1')

@scene
async def boat(P):
    await P.js("await home(); tp(1130, -290, -.9); await run(.5); const b = HWX.boat.boats.find((q) => q.kind === 'race' && !q.auto && !q.driver && !q.sunk); b.asleep = 0; b.moored = false; b.x = b.px = 1130; b.z = b.pz = -300; b.yaw = b.pyaw = 0; b.vx = b.vz = b.vy = 0; b.y = b.py = -.4; window.B = b; tp(1130 + b.beam / 2 + .7, -300, -.95); await run(1.2); return 1"); await P.settle()
    await P.need('enter'); await P.look('in the water next to a boat', 'hws-hud'); await P.tap('.tc-b[data-k=enter]'); await P.run(1.6); P.ok('gets into the boat', await P.js("return p().craft === B"), await P.js('return st()')); await P.settle(); await P.need('gas', 'brake', 'enter', 'camera', 'h', 'map', 'pause'); x, y = LEFT(P); await P.put(2, '.tc-b[data-k=gas]'); await P.run(4); v = await P.js('return Math.hypot(B.vx, B.vz)'); P.ok('GAS drives', v > 5, f'{v:.1f} m/s'); a = await P.js('return B.yaw'); await P.down(1, x, y); await P.move(1, x + 45, y); await P.run(1.5); P.ok('the left thumb steers', abs(await P.js('return B.yaw') - a) > .1); await P.look('boat')
    await P.up(); m = await P.js('return g.cam.carMode'); await P.tap('.tc-b[data-k=camera]'); P.ok('CAM changes the view', await P.js('return g.cam.carMode') != m); await P.js('g.cam.carMode = 0; B.vx = B.vz = 0; await run(.2); return 1'); await P.tap('.tc-b[data-k=enter]'); await P.run(1.5); P.ok('gets out into the water', await P.js("return p().state === 'swim'"), await P.js('return st()'))

@scene
async def swim(P):
    await P.js("await home(); tp(700, 60, -.9); await run(1.5); return 1"); await P.settle(); P.ok('swims', await P.js("return p().state === 'swim'"), await P.js('return st()')); await P.need('jump,space', '.hwdive', 'pause', 'map'); x, y = LEFT(P); await P.down(1, x, y); await P.move(1, x, y - 88); await P.run(3); v = await P.js('return HWX.swim ? 1 : 0'); await P.look('swimming')
    y0 = await P.js('return p().renderPos.y'); await P.put(2, '.hwdive'); await P.run(2.5); y1 = await P.js('return p().renderPos.y'); P.ok('DIVE goes down', y1 < y0 - .8, f'{y0:.1f} to {y1:.1f}'); await P.look('diving'); await P.up(2); await P.put(2, '.tc-b[data-k="jump,space"]'); await P.run(2.5); y2 = await P.js('return p().renderPos.y'); P.ok('UP comes up', y2 > y1 + .5, f'{y1:.1f} to {y2:.1f}'); await P.up()

@scene
async def heli(P):
    await P.js("await home(); const [x, z] = flat(); tp(x, z); await run(.4); window.H = HWX.heli.bring(x + 6, g.physics.groundY(x + 6, z, 3), z, 0); await run(.6); const q = H.group.position; tp(q.x + 2.2, q.z, null); await run(.5); return 1"); await P.settle(.6); await P.need('enter', '.hud-prompt'); await P.look('next to a helicopter'); await P.tap('.tc-b[data-k=enter]'); await P.run(4); P.ok('gets into the helicopter', await P.js("return p().craft === H"), await P.js('return st()')); await P.settle(); await P.need('hwup', 'hwdn', 'enter', 'camera', 'map', 'pause')
    await P.put(2, '.tc-b[data-k=hwup]'); await P.run(6); h = await P.js('return H.agl'); P.ok('UP climbs', h > 6, f'{h:.0f} m'); x, y = LEFT(P); a = await P.js('return H.yawA'); await P.down(1, x, y); await P.move(1, x, y - 46); await P.run(2.5); v = await P.js('return Math.hypot(H.vel.x, H.vel.z)'); P.ok('the left thumb flies forward', v > 5, f'{v:.0f} m/s'); await P.move(1, x + 46, y - 10); await P.run(1.5); P.ok('and turns', abs(await P.js('return H.yawA') - a) > .3); await P.look('helicopter')
    await P.up(2); await P.put(2, '.tc-b[data-k=hwdn]'); await P.run(3); v = await P.js('return H.vel.y'); P.ok('DOWN sinks', v < -1, f'{v:.1f} m/s'); await P.up(); m = await P.js('return g.cam.carMode'); await P.tap('.tc-b[data-k=camera]'); P.ok('CAM changes the view', await P.js('return g.cam.carMode') != m); await P.look('helicopter from inside'); await P.js('g.cam.carMode = 0; return 1')

@scene
async def chute(P):
    await P.js("await home(); const [x, z] = flat(); window.H = HWX.heli.bring(x + 6, g.physics.groundY(x + 6, z, 3), z, 0); const q = H.group.position; await run(.3); tp(q.x + 2.2, q.z); await run(.3); key('f'); await run(.1); key('f', false); await run(4); H.body.setTranslation({ x: q.x, y: 260, z: q.z }, true); H.body.setLinvel({ x: 0, y: 0, z: 0 }, true); H.vInit = false; key(' '); await run(1.2); key(' ', false); return 1"); await P.settle()
    await P.tap('.tc-b[data-k=enter]'); await P.run(.3); await P.look('asked before jumping out'); P.ok('asks before jumping out high up', await P.js("return p().state === 'craft'")); await P.tap('.tc-b[data-k=enter]'); await P.run(.8); await P.settle(); P.ok('jumps out', await P.js('return HWX.chute.S.on'), await P.js('return st()')); await P.need('jump,space'); P.ok('the button says OPEN', await P.js("return g.touch.b['jump,space'].textContent") == 'OPEN'); await P.look('free fall'); await P.tap('.tc-b[data-k="jump,space"]'); await P.run(2.2); P.ok('the parachute opens', await P.js('return HWX.chute.S.out')); x, y = LEFT(P); a = await P.js('return p().heading'); await P.down(1, x, y); await P.move(1, x + 46, y); await P.run(1.5); P.ok('the left thumb steers it', abs(await P.js('return p().heading') - a) > .3); P.ok('no dead button under the open parachute', not await P.js("return !!where('.tc-b[data-k=\"jump,space\"]')")); await P.look('parachute'); await P.up(); await P.js('H.reset(); tp(405, 26); return 1')

@scene
async def gunship(P):
    await P.js("await home(); const [x0, z] = flat(), x = x0 + 160; window.H = HWX.heli.bring(x + 6, g.physics.groundY(x + 6, z, 3), z, 0, 'army'); const q = H.group.position; await run(.3); tp(q.x + 2.2, q.z); await run(.3); key('f'); await run(.1); key('f', false); await run(8); return 1"); await P.settle(); await P.need('hwup', 'hwdn', 'fire', 'enter', 'camera'); await P.look('army helicopter'); n = await P.js('return HWX.airarms.n'); await P.put(2, '.tc-b[data-k=hwup]'); await P.put(3, '.tc-b[data-k=fire]'); await P.run(1); P.ok('FIRE fires while climbing', await P.js('return HWX.airarms.n') > n); m = await P.js('return H.arms'); await P.tap('.tc-b[data-k=rocket]'); await P.run(.2); P.ok('ROCKET fires a rocket', await P.js('return H.arms') < m, str(m)); await P.look('army helicopter firing'); await P.up(); await P.js('g.police.clear(); return 1')
    await P.js("g.player.craft && HWX.cheats.free(); H.goHome(); return 1") # out of the way of what comes next

@scene
async def plane(P):
    await P.js("await home(); const c = HWX.planes.find((q) => !q.dead && !q.pilot && q.S.id === 'kestrel') || HWX.planes[0]; window.A = c; tp(c.pos.x + 3, c.pos.z + 1); await run(.6); return 1"); await P.settle(.4); P.ok('the sign says what it is', 'Fly' in (await P.js("return document.querySelector('.hud-prompt').textContent"))); await P.tap('.tc-b[data-k=enter]'); await P.run(3); P.ok('gets into the plane', await P.js('return p().craft === A'), await P.js('return st()')); await P.settle(); await P.need('plthr+', 'plthr-', 'plbrk', 'enter', 'camera', 'h', 'map', 'pause'); await P.look('plane on the ground')
    await P.put(2, '.tc-b[data-k="plthr+"]'); await P.run(1.4); P.ok('THR + gives power', await P.js('return A.ctl.thr') > .5); await P.up(2); await P.put(2, '.tc-b[data-k=plbrk]'); await P.run(.2); P.ok('BRAKE brakes', await P.js('return A.ctl.brake') == 1); await P.up(2); await P.put(2, '.tc-b[data-k="plthr-"]'); await P.run(1); await P.up(2)
    await P.js("const V = V3, y = Math.PI / 2; A.pos.set(-1200, 220, -100); A.vel.set(Math.sin(y) * 60, 0, 0); A.q.setFromAxisAngle(new V(0, 1, 0), y); A.pPos.copy(A.pos); A.pQ.copy(A.q); A.engineOn = true; A.ctl.thr = .8; A.airborne(); A.syncBody(true); await run(1.5); return 1"); await P.settle(); x, y = LEFT(P); await P.down(1, x, y); await P.move(1, x, y + 40); await P.run(1); P.ok('thumb down climbs', await P.js('return A.vel.y') > 1); await P.move(1, x + 44, y); await P.run(1.4); b = await P.js('return A.attitude().bank'); P.ok('thumb sideways banks', abs(b) > .2, f'{b:.2f}'); await P.look('plane in the air'); await P.up()

@scene
async def jet(P):
    await P.js("await home(); HWX.cheats.word('JET'); await run(2); window.A = p().craft; return 1"); await P.settle(); P.ok('the jet flies', await P.js('return !!A && A.isPlane'), await P.js('return st()')); await P.need('plthr+', 'plthr-', 'fire', 'rocket', 'enter', 'camera'); await P.look('jet', 'MISSILES' if P.h > P.w else ''); n = await P.js('return [HWX.airarms.n, A.arms]'); await P.put(3, '.tc-b[data-k=fire]'); await P.run(.6); await P.up(3); await P.tap('.tc-b[data-k=rocket]'); await P.run(.3); m = await P.js('return [HWX.airarms.n, A.arms]'); P.ok('FIRE and MISSILE fire', m[0] > n[0] and m[1] < (n[1] or 4), f'{n} {m}'); await P.js('g.police.clear(); return 1')

@scene
async def ride(P):
    await P.js("await home(); const r = HWX.west.fun.rides.wheel; tp(r.gate[0], r.gate[1], r.y); await run(1.5); let w = 0; await run(90, () => (w += 1 / 30) < .6 || !HWX.funNear(p())); return 1"); await P.settle(.3); await P.need('.hud-prompt', 'enter'); await P.look('at the big wheel'); await P.tap('.hud-prompt'); await P.run(1); P.ok('gets on', await P.js("return p().state === 'ride'"), await P.js('return st()')); await P.settle(); await P.need('camera', 'enter', 'pause'); await P.look('on the big wheel'); await P.run(1); await P.tap('.tc-b[data-k=enter]'); await P.run(.8); P.ok('gets off, or says when', await P.js("return p().state !== 'ride' || +g.hud.el.sub.style.opacity > 0"))

@scene
async def shop(P):
    await P.js("await home(); hour(13); const d = g.world.P.doors.find((q) => q.type) || g.world.P.doors[0]; tp(d.x + d.nx, d.z + d.nz, (d.y || .15), Math.atan2(-d.nx, -d.nz)); await run(1); p().health = 40; return 1"); await P.settle(.4); await P.need('.hwi-prompt'); await P.look('at a shop door'); m = await P.js('return p().money'); await P.tap('.hwi-prompt'); await P.settle(.3); P.ok('the sign opens the counter', await P.js("return !!where('.hwi-menu')")); await P.look('shop', '^\\[|tc-b'); w = await P.js("return where('.hwi-it')"); P.ok('rows big enough', bool(w) and w[3] >= 40, str(w and round(w[3]))); await P.tap('.hwi-it:nth-of-type(2)'); await P.settle(.3); P.ok('a tap buys', await P.js('return p().money') < m)
    if await P.js("return !!where('.hwi-x')"): w = await P.js("return where('.hwi-x')"); P.ok('CLOSE is big enough', w[3] >= 40, f'{w[3]:.0f}'); await P.tap('.hwi-x'); await P.settle(.4)
    P.ok('the counter is closed again', await P.js("return !where('.hwi-menu')"))
    await P.js("await home(); const b = g.hud.blips().find((q) => q.kind === 'hwshop'); tp(b.x, b.z); await run(1.5); return 1"); await P.settle(.4)
    if await P.js("return !!where('.hww-prompt')"): await P.look('at the gun counter'); await P.tap('.hww-prompt'); await P.settle(.3); P.ok('the gun counter opens', await P.js("return !!where('.hww-shop')")); await P.look('gun counter', '^\\[|tc-b'); await P.tap('.hww-x'); await P.settle(.3); P.ok('and closes', await P.js("return !where('.hww-shop')"))
    else: P.ok('sign at the gun counter', False, await P.js('return st()'))

@scene
async def wanted(P):
    await P.js("await home(); HWX.arsenal.give(p(), 'pistol', 60); HWX.arsenal.equip(p(), 'pistol'); g.police.law.force(3); g.police.crime('theft', p().renderPos); await run(1.5); return 1"); await P.settle(); await P.look('three stars')
    await P.js("p().health = 40; g.cheats.god = false; let t = 0; await run(25, () => { p().health = Math.max(p().health, 44); return (t += 1 / 30) < 1 || !(g.police.closest < 24 && g.police.seen); }); await run(.4); return 1"); await P.settle(); await P.look('police close', 'hwp-ic'); chip = await P.js("return !!where('.hwp-chip')"); P.ok('the sign to give up is there', chip, await P.js('return [g.police.closest, g.police.seen, g.police.wanted].join()'))
    if chip: await P.tap('.hwp-chip'); await P.run(.3); P.ok('and works', await P.js('return !!g.police.surrendering')); await P.look('hands up', 'hwp-ic')
    await P.js('if (g.deathT === undefined) g.bust(); await run(1.2); return 1'); await P.settle(); await P.look('arrested'); P.ok('no weapon buttons while arrested', not await P.js("return !!where('.tc-b[data-k=fire]')")); await P.run(6); await P.settle(); await P.js("await home(); p().damage(500, null, null, 'fall'); await run(1.5); return 1"); await P.settle(); await P.look('dead'); P.ok('no weapon buttons when dead', not await P.js("return !!where('.tc-b[data-k=fire]')")); await P.run(6)

@scene
async def job(P):
    await P.js("await home(); g.cheats.god = true; const d = g.missions.defs[0]; tp(d.x + 6, d.z); await run(1); tp(d.x, d.z); await run(5); return 1"); await P.settle(); P.ok('the first job runs', await P.js('return !!g.missions.active')); await P.look('story job'); await P.js("g.missions.fail('Test'); await run(1); return 1"); await P.look('job failed', 'hud-feed|\\.in ')
    await P.js("HWX.saves && HWX.saves.clearWorld && HWX.saves.clearWorld(); await home(); const d = HWX.mis.acts.find((a) => a.id === 'race1'); tp(d.x + 30, d.z + 3); await run(.6); const v = window.V = g.vehicles.spawn('muscle', d.x + 33, .2, d.z + 3, 0, {}); p().enterCar(v); await run(2.6); v.body.setTranslation({ x: d.x, y: g.physics.groundY(d.x, d.z, 6) + .35, z: d.z }, true); v.body.setLinvel({ x: 0, y: 0, z: 0 }, true); await run(2.5); return 1"); await P.settle(); P.ok('the street race runs', await P.js("return !!HWX.mis.act"), await P.js('return st()')); await P.look('street race'); await P.run(6); await P.look('street race goes'); await P.js("HWX.mis.quit(); await run(1); HWX.saves && HWX.saves.clearWorld && HWX.saves.clearWorld(); return 1")

SAFE = """() => { const S = window.__inset, out = []; for (const e of document.querySelectorAll('.hud-pause button,.hud-pause .pm-r,.hud-pause h1,.hud-pause input,.sv-win button,.sv-win textarea,.hud-map button')) { if (!vis(e)) continue; const r = e.getBoundingClientRect(), t = (e.textContent || e.className || e.tagName).trim().slice(0, 26); if (r.left < S.l - 1 || r.right > innerWidth - S.r + 1) out.push(`"${t}" lies under the notch: ${r.left | 0} to ${r.right | 0}`); if (e.matches('button,input') && !e.closest('.pm-o') && r.height < 39.5) out.push(`"${t}" is only ${r.height | 0} high`); if (e.scrollWidth > e.clientWidth + 2 && e.matches('button')) out.push(`"${t}" does not fit`); } if (document.documentElement.scrollWidth > innerWidth + 1) out.push('the page is wider than the screen'); return out; }"""
async def page(P, name):
    await asyncio.sleep(.35)
    if P.a.shots: await P.pg.screenshot(path=f'{P.a.shots}/{P.pics:02d}_{name}.jpg', type='jpeg', quality=86); P.pics += 1
    for x in await P.pg.evaluate(SAFE): P.ok(name, False, x)

@scene
async def menu(P):
    await P.js('await home(); return 1'); await P.settle(); await P.tap('.tc-b[data-k=pause]'); await asyncio.sleep(.3); P.ok('MENU opens the menu', await P.js('return g.paused'))
    for t in ('settings', 'controls', 'cheats', 'credits', 'record'):
        w = await P.js(f"const e = document.querySelector('.hud-tabs [data-t={t}]'); e.scrollIntoView({{ block: 'nearest', inline: 'center' }}); const r = e.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]"); await P.tap_at(*w); await asyncio.sleep(.25); P.ok(f'page {t} opens', await P.js(f"return document.querySelector('.hud-tabs [data-t={t}]').classList.contains('on')")); await page(P, 'menu ' + t)
        a = await P.js("return document.querySelector('.hud-pause').scrollTop"); long = await P.js("const e = document.querySelector('.hud-pause'); return e.scrollHeight - e.clientHeight > 60"); await P.drag(5, P.w * .5, P.h * .8, P.w * .5, P.h * .3, n=10, game=0, wait=.12); await P.up(5); await asyncio.sleep(.5); P.ok(f'a finger scrolls {t}', not long or await P.js("return document.querySelector('.hud-pause').scrollTop") > a + 30); await P.js("document.querySelector('.hud-pause').scrollTop = 0; return 1"); await asyncio.sleep(.5)
    P.ok('the controls page shows the buttons of the phone', await P.js("g.hud.showTab('controls'); return document.querySelector('.pm-dev .on').textContent === 'Touch' && !document.querySelector('.pm-keys .gk:not(.tk)')")); text = await P.js("g.hud.showTab('settings'); return g.hud.screens.panel.textContent"); P.ok('no keys in the settings', not any(x in text for x in ('Shift', 'press L', 'mouse')), text[:0])
    rows = await P.js("return [...document.querySelectorAll('.pm-r[data-s]')].map((r) => [r.dataset.s, !!r.querySelector('input')])")
    for k, slide in rows:
        box = lambda q: P.js(f"const r0 = document.querySelector('.pm-r[data-s={k}]'); r0.scrollIntoView({{ block: 'center' }}); const e = r0.querySelector('{q}'), r = e.getBoundingClientRect(); return [r.x, r.y, r.width, r.height]"); val = lambda: P.js(f"return document.querySelector('.pm-r[data-s={k}] ' + ({str(slide).lower()} ? 'output' : '.pm-o span')).textContent"); v0 = await val()
        if slide:
            b = await box('input'); lo = (await P.js(f"const i = document.querySelector('.pm-r[data-s={k}] input'); return (i.value - i.min) / (i.max - i.min)")); y = b[1] + b[3] / 2; to = .2 if lo > .5 else .85; await P.drag(5, b[0] + 8 + (b[2] - 16) * lo, y, b[0] + b[2] * to, y, game=0, wait=.05); await P.up(5); v1 = await val(); P.ok(f'slider {k} goes with the finger', v1 != v0, f'{v0} {v1}')
            if await P.js("const e = document.querySelector('.hud-pause'); return e.scrollTop > 150"): st = await P.js("return document.querySelector('.hud-pause').scrollTop"); b = await box('input'); await P.drag(5, b[0] + b[2] / 2, b[1] + b[3] / 2, b[0] + b[2] / 2, b[1] + b[3] / 2 + 130, game=0, wait=.12); await P.up(5); await asyncio.sleep(.4); P.ok(f'a drag down over slider {k} scrolls and changes nothing', await val() == v1 and await P.js("return document.querySelector('.hud-pause').scrollTop") < st - 30, f'{v1} {await val()}'); await asyncio.sleep(1.4) # (a tap while the page still glides only stops it)
        else:
            for d in ('[data-d="1"]', '[data-d="-1"]'):
                b = await box(d); await asyncio.sleep(.12); P.ok(f'{k}: arrows big enough', b[2] >= 36 and b[3] >= 36, f'{b[2]:.0f} x {b[3]:.0f}'); await P.tap_at(b[0] + b[2] / 2, b[1] + b[3] / 2); await asyncio.sleep(.05); v1 = await val(); P.ok(f'{k} {d[8:-2]} changes', v1 != v0 or d == '[data-d="-1"]', f'{v0} {v1}')
            P.ok(f'{k} is back where it was', v1 == v0, f'{v0} {v1}')
    await P.js("Object.assign(g.settings, { master: .8, music: .6, sfx: .9, sens: 1, fov: 58 }); g.applySettings(); g.hud.applyUI(); document.querySelector('.hud-pause').scrollTop = 0; return 1"); await asyncio.sleep(1)
    await P.js("g.hud.showTab('cheats'); return 1"); w = await P.js("return where('.ch-in input')"); size = await P.js("return parseFloat(getComputedStyle(document.querySelector('.ch-in input')).fontSize)"); P.ok('Safari does not zoom into the cheat field', size >= 16, f'{size} px'); await P.tap_at(w[0], w[1]); P.ok('a tap goes into the cheat field', await P.js("return document.activeElement === document.querySelector('.ch-in input')")); m = await P.js('return p().money'); await P.pg.keyboard.type('cash'); await P.pg.keyboard.press('Enter'); await asyncio.sleep(.1); P.ok('typing CASH works', await P.js('return p().money') == m + 10000); P.ok('and the answer can be read', await P.js("return document.querySelector('.ch-say').textContent.includes('10,000')")); await page(P, 'cheat typed')
    w = await P.js("const e = [...document.querySelectorAll('.ch-b button')].find((b) => b.textContent.includes('HEAL')), r = e.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]"); await P.tap_at(*w); await P.settle(); P.ok('a tap on a cheat does it and goes on playing', await P.js('return !g.paused && p().armor === 100'))
    await P.tap('.tc-b[data-k=pause]'); await asyncio.sleep(.2); await P.tap('.sv-p .sv-btn:not(.main)', game=0); await asyncio.sleep(.3); P.ok('the save codes open', await P.js("return !!where('.sv-win')")); await page(P, 'save codes'); await P.js("HWX.saves.ui.close(); return 1"); await P.tap('.hud-tabs [data-t=resume]', game=0); await P.settle(); P.ok('RESUME goes on', await P.js('return !g.paused'))

@scene
async def bigmap(P):
    await P.js('await home(); return 1'); await P.settle(); await P.tap('.tc-b[data-k=map]'); await asyncio.sleep(.3); await P.run(.3); P.ok('MAP opens', await P.js('return g.hud.mapOpen')); await page(P, 'big map'); M = 'const m = g.hud.big2; '
    a = await P.js(M + 'return [m.x, m.z, m.k]'); await P.drag(5, P.w * .6, P.h * .5, P.w * .4, P.h * .4, game=.1); await P.up(5); await P.run(.5); b = await P.js(M + 'return [m.x, m.z, m.k]'); P.ok('one finger moves the map', b[0] > a[0] + 20, f'{b[0] - a[0]:.0f} m'); P.ok('without setting a marker', await P.js('return !g.hud.maps.mark'))
    cx, cy = P.w * .45, P.h * .5; await P.down(5, cx - 30, cy); await P.down(6, cx + 30, cy)
    for k in range(1, 8): await P.move(5, cx - 30 - 9 * k, cy); await P.move(6, cx + 30 + 9 * k, cy); await P.run(.03)
    await P.up(5, 6); await P.run(.4); c = await P.js(M + 'return m.k'); P.ok('two fingers zoom', c > b[2] * 1.8, f'{b[2]:.2f} to {c:.2f}'); P.ok('without setting a marker', await P.js('return !g.hud.maps.mark')); await page(P, 'big map near'); await P.tap_at(P.w * .4, P.h * .55); await P.run(.2); P.ok('a tap sets the marker', await P.js('return !!g.hud.maps.mark')); w = await P.js(M + 'const k = g.hud.maps.mark; return [(k.x - m.x) * m.k + m.W / 2, (k.z - m.z) * m.k + m.H / 2]'); await page(P, 'marker'); await P.tap_at(*w); await P.run(.2); P.ok('a tap on it takes it away', await P.js('return !g.hud.maps.mark'))
    on = await P.js("return !!where('.bm-side')"); await P.tap('.hud-map [data-b=leg]', game=0); P.ok('LIST opens and closes the list', await P.js("return !!where('.bm-side')") != on); 
    if on: await P.tap('.hud-map [data-b=leg]', game=0)
    await page(P, 'list of the map'); w = await P.js("const e = document.querySelector('.bm-leg [data-go=shop]'); e.scrollIntoView({ block: 'nearest' }); const r = e.getBoundingClientRect(); return [r.x + 40, r.y + r.height / 2, r.height]"); P.ok('lines of the list big enough', w[2] >= 34, f'{w[2]:.0f} px'); x0 = await P.js(M + 'return m.x + m.z'); await P.tap_at(w[0], w[1]); await P.run(1.5); P.ok('a line flies to the place', abs(await P.js(M + 'return m.x + m.z') - x0) > 5); await P.tap('.hud-map [data-b=x]', game=0); await P.settle(); P.ok('CLOSE closes', await P.js('return !g.hud.mapOpen')); await P.tap('.hud-mm canvas', game=0); await P.run(.1); P.ok('a tap on the small map opens the big one', await P.js('return g.hud.mapOpen')); await P.js('g.hud.toggleMap(false); return 1')

@scene
async def life(P):
    """turning the phone, a call, another app"""
    await P.js("await home(); await car('sedan'); p().enterCar(V); await run(3); return 1"); await P.settle(); x, y = LEFT(P); await P.put(2, '.tc-b[data-k=gas]'); await P.down(1, x, y); await P.move(1, x + 20, y); await P.run(1); W, H = P.w, P.h
    hide = lambda v: P.js(f"Object.defineProperty(document, 'hidden', {{ configurable: true, get: () => {v} }}); document.dispatchEvent(new Event('visibilitychange')); return 1"); await hide('true'); await asyncio.sleep(.3); P.ok('a call pauses the game', await P.js('return g.paused')); await P.up(); await hide('false'); await asyncio.sleep(.2); P.ok('nothing stays pressed', await P.js("return !g.input.touch.buttons.size && !g.input.touch.mx && !document.querySelector('.tc-b.on')")); await page(P, 'back from a call'); await P.tap('.hud-tabs [data-t=resume]', game=0); await P.settle(); P.ok('and it goes on', await P.js('return !g.paused')); await P.put(2, '.tc-b[data-k=gas]'); v0 = await P.js('return V.speed'); await P.run(1); P.ok('GAS works again', await P.js('return V.speed') > v0); await P.up()
    for w, h in ((H, W), (W, H)):
        await P.pg.set_viewport_size({'width': w, 'height': h}); await asyncio.sleep(.3); await P.settle(.8); await P.look(f'turned to {w}x{h}', 'notch|home bar|top:|hud-prompt|CANVAS'); r = await P.js("const c = g.hud.el.mm, r = c.getBoundingClientRect(); return [c.width / c.height, r.width / r.height, g.engine.camera.aspect, innerWidth / innerHeight]"); P.ok('the small map keeps its shape', abs(r[0] / r[1] - 1) < .06, f'{r[0]:.2f} {r[1]:.2f}'); P.ok('the picture keeps its shape', abs(r[2] / r[3] - 1) < .03, f'{r[2]:.2f} {r[3]:.2f}')
    await P.js('g.pause(true); return 1'); await P.pg.set_viewport_size({'width': H, 'height': W}); await asyncio.sleep(.3); await page(P, 'menu after turning'); await P.pg.set_viewport_size({'width': W, 'height': H}); await asyncio.sleep(.3); await P.js('g.pause(false); return 1')

@scene
async def aimhelp(P):
    """an enemy 15 degrees beside the middle: AIM turns the view onto him, not onto somebody who just walks by"""
    await P.js("""await home(); g.cheats.god = true; const [x, z] = flat(); const some = () => g.peds.list.find((e) => e.alive && e.role !== 'cop' && !e.hwSide); for (let i = 0; i < 40 && !some(); i++) { g.peds.populate(p().renderPos, i % 4 === 0); await run(.5); } const q = window.Q = some(); window.stay = () => { const a = Math.PI / 2 - .26; q.pos.set(x + Math.sin(a) * 16, g.physics.groundY(x, z, 3), z + Math.cos(a) * 16); q.speed = 0; }; const u = q.update.bind(q); q.update = (dt) => { u(dt); if (q.alive && window.stay) window.stay(); }; tp(x, z, null, Math.PI / 2); window.stay(); HWX.arsenal.give(p(), 'pistol', 90); HWX.arsenal.equip(p(), 'pistol');
      window.off = () => { const c = g.engine.camera, d = c.getWorldDirection(new V3()), t = new V3(q.pos.x, q.pos.y + 1.25, q.pos.z).sub(c.position).normalize(); return d.angleTo(t) * 57.3; }; g.cam.yaw = Math.PI / 2; g.cam.pitch = .06; await run(.6); return 1"""); await P.settle()
    a0 = await P.js('return off()'); await P.tap('.tc-b[data-k=aim]'); await P.run(.8); a1 = await P.js('return off()'); P.ok('AIM leaves a passer-by alone', a1 > a0 - 5, f'{a0:.0f} to {a1:.0f} degrees'); await P.tap('.tc-b[data-k=aim]'); await P.run(.5)
    await P.js("Q.hwSide = 'gang'; g.cam.yaw = Math.PI / 2; g.cam.pitch = .06; await run(.4); return 1"); a0 = await P.js('return off()'); await P.tap('.tc-b[data-k=aim]'); await P.run(.6); a1 = await P.js('return off()'); P.ok('AIM turns onto an enemy near the middle', a1 < 2.5, f'{a0:.0f} to {a1:.1f} degrees'); await P.look('aim help'); h = await P.js('return Q.health'); await P.put(3, '.tc-b[data-k=fire]'); await P.run(1.2); await P.up(3); P.ok('and FIRE hits him', await P.js('return !Q.alive || Q.health < ' + str(h or 100))); await P.tap('.tc-b[data-k=aim]'); await P.js('window.stay = null; g.police.clear(); return 1')

@scene
async def feel(P):
    """steering: soft near the middle, all of it at the edge, and the way back begins at once, however far the thumb has gone"""
    await P.js("await home(); await car('coupe'); p().enterCar(V); await run(3); return 1"); await P.settle(); x, y = LEFT(P); await P.put(2, '.tc-b[data-k=gas]'); await P.run(4); await P.down(1, x, y); r = []
    for dx in (6, 15, 30, 50, 110): await P.move(1, x + dx, y); await P.run(.3); r.append(await P.js('return -V.steer'))
    P.ok('a little is a little, a lot is a lot', r[0] < .08 and .05 < r[1] < .35 and .3 < r[2] < .7 and r[3] > .85 and r[4] > .99, ' '.join(f'{v:.2f}' for v in r)); await P.move(1, x + 60, y); await P.run(.1); s = await P.js('return -V.steer'); P.ok('50 pixels back from far out are the middle again', abs(s) < .15, f'{s:.2f}'); await P.move(1, x + 10, y); await P.run(.1); s = await P.js('return -V.steer'); P.ok('50 more are the other side', s < -.6, f'{s:.2f}'); await P.move(1, x + 60, y); await P.run(.2)
    g0 = await P.pg.evaluate("() => ['gas', 'handbrake', 'brake'].map((k) => where(`.tc-b[data-k=${k}]`))"); held = lambda: P.js("return ['gas', 'handbrake', 'brake'].filter((k) => g.input.touch.buttons.has(k)).join()"); await P.move(2, g0[1][0] + 8, g0[1][1] + 8); await P.run(.4); P.ok('GAS slides onto DRIFT: both', await held() == 'gas,handbrake', await held()); await P.look('drift by sliding', 'hwc|hud-|CANVAS'); await P.move(2, g0[0][0], g0[0][1]); await P.run(.1); P.ok('and back: GAS alone', await held() == 'gas', await held()); await P.move(2, g0[2][0], g0[2][1]); await P.run(.1); P.ok('over to BRAKE: only that', await held() == 'brake', await held()); await P.up(); await P.run(.1); P.ok('all let go', await held() == '', await held())

async def play(a):
    W, H = [int(v) for v in a.size.split('x')]; l, r, t, b0 = [int(v) for v in a.insets.split(',')]; port = serve(os.path.abspath(a.dist)); t0 = time.time()
    async with async_playwright() as pw:
        b = await pw.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required', '--js-flags=--max-old-space-size=3000'])
        cx = await b.new_context(viewport={'width': W, 'height': H}, has_touch=True, is_mobile=True, user_agent=IPHONE, device_scale_factor=a.dpr); pg = await cx.new_page(); pg.set_default_timeout(400000); cdp = await cx.new_cdp_session(pg); P = Phone(pg, cdp, a); P.w, P.h = W, H
        pg.on('console', lambda m: P.logs.append(m.text[:300]) if m.type == 'error' or (m.type == 'warning' and '[game]' in m.text) else None); pg.on('pageerror', lambda e: P.logs.append('PAGE ' + str(e)[:300]))
        await pg.goto(f'http://127.0.0.1:{port}/index.html?manual&autostart&q=low&plain&cap=512&hour=12&' + ('quick' if a.draw else 'nodraw'), wait_until='commit')
        while not await pg.evaluate('() => !!window.__ready || !!window.__err'):
            await asyncio.sleep(.3)
            if time.time() - t0 > 300: break
        if await pg.evaluate('() => window.__err || (window.__ready ? "" : "never ready")'): print('BOOT FAILED', P.logs[:5]); return 1
        await pg.evaluate("async () => { const s = window.__stream, end = performance.now() + 90000; if (s) { s.hurry = true; while (!s.finished && performance.now() < end) await new Promise((r) => setTimeout(r, 60)); } }"); await pg.evaluate(HELPERS); await pg.evaluate('() => { window.p = () => window.__game.player; }'); await pg.evaluate(PAGE)
        await cdp.send('Emulation.setSafeAreaInsetsOverride', {'insets': {'left': l, 'right': r, 'top': t, 'bottom': b0}}); await pg.evaluate('(q) => { window.__inset = q; dispatchEvent(new Event("resize")); }', {'l': l, 'r': r, 't': t, 'b': b0})
        if not a.draw: await pg.add_style_tag(content='#gl{background:linear-gradient(#8fb2cf 0 48%,#6e6a66 48% 100%)}')
        await P.js(f"g.settings.textSize = {a.text}; g.hud.applyUI(); await run(2.5); return 1"); print(f'ready {time.time() - t0:.0f} s', flush=True); only = [x for x in a.only.split(',') if x]
        for n, f in SC.items():
            if only and n not in only: continue
            P.scene = n; k = len(P.bad); t1 = time.time()
            try: await f(P)
            except Exception as e: P.ok('the script came through', False, str(e).replace('\n', ' ')[:300])
            try: await P.up(); await P.words()
            except Exception as e: P.ok('fingers up', False, str(e)[:200])
            print(f'{n}: {"good" if len(P.bad) == k else str(len(P.bad) - k) + " wrong"}  ({time.time() - t1:.0f} s)', flush=True)
        for x in dict.fromkeys(P.logs): P.ok('no errors in the console', False, x)
        await b.close(); print(f'{"ALL GOOD" if not P.bad else str(len(P.bad)) + " FAILED"}, {P.n} checks at {a.size}, {time.time() - t0:.0f} s'); return 1 if P.bad else 0

if __name__ == '__main__':
    ap = argparse.ArgumentParser(); ap.add_argument('--size', default='844x390'); ap.add_argument('--insets', default='47,47,0,21'); ap.add_argument('--only', default=''); ap.add_argument('--shots', default=''); ap.add_argument('--draw', action='store_true'); ap.add_argument('--all', action='store_true', help='also print what is good'); ap.add_argument('--dist', default='dist'); ap.add_argument('--dpr', type=float, default=1.5); ap.add_argument('--text', type=int, default=1, help='text size from the settings, 0 to 3'); a = ap.parse_args()
    if a.shots: os.makedirs(a.shots, exist_ok=True)
    with Slot(a.draw): code = asyncio.run(play(a))
    sys.exit(code)
