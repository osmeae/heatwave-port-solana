// Tools of the events in the air (ace.js, fireworks.js, smuggler.js, airliner.js, rescue.js, stunts.js). They come by themselves while one flies: the street director of features/life.js picks them.
//   event(kind, def)   def: { w(c) weight now, title, ask() → { from, line, yes } or null (begins at once), start(E), tick(E, dt), clean(E), max }: asks on the radio, starts on a yes
//   win / lose         ends it with a title, money and rep        mark(id, pos, text, colour)   a word that stays with something in the sky, for this one frame
import * as THREE from 'three';
import { HWX } from '../../core/hooks.js';
import { talk } from '../../game/aircrew.js';

export const V = () => new THREE.Vector3(), rnd = Math.random, clamp = (x, a, b) => (x < a ? a : x > b ? b : x), pick = (a) => a[(rnd() * a.length) | 0];
export const craft = () => { const p = HWX.g.player, c = p.state === 'craft' ? p.craft : null; return c && !c.isBoat && !c.dead ? c : null; };
export const posOf = (c) => (c.isPlane ? c.pos : c.group.position), armed = () => { const c = craft(); return !!c && !!HWX.airarms.of(c); }, inJet = () => { const c = craft(); return !!c && c.isPlane && !!c.S.army; }, inHeli = () => { const c = craft(); return !!c && !c.isPlane; };
export const L = () => HWX.life.kit, radio = (name, line, sec) => talk(name, line, sec);
export const wet = (x, z) => !!(HWX.water && HWX.water.isWater && HWX.water.isWater(x, z));

// nobody is wanted for shots fired in a fight that somebody asked for (airarms.js, ordnance.js), and no army fighters in the middle of it
export const guest = (on) => { HWX.airPass = on; HWX.fighters.busy = on ? 'event' : null; };

// nobody calls while he comes in to land or has just taken off
const landing = () => { const c = craft(); return !!c && c.isPlane && (!!c.landing || (c.agl < 90 && c.vel.length() < 75)); };
export function event(kind, def) {
  const start = (E) => { E.st = 'go'; E.t = 0; E.max = def.max || 200; guest(true); try { def.start(E); } catch (x) { console.error('[air]', x); L().endEv(E, null, 'error'); } };
  HWX.life.add(kind, {
    at: 'air', wanted: def.wanted || [0, 2], w: (c) => (HWX.fighters.bots.length || HWX.fighters.busy || landing() ? 0 : def.w(c) || 0),
    begin: async () => {
      const c = craft(); if (!c) return null; const p = posOf(c), E = L().newEv(kind, def.title, p.x, p.z, { max: 60, far: 1e5, col: def.col || '#ff5a4d', ic: def.ic || '!' }); E.st = 'ask'; E.def = def; if (def.meet && def.meet(E) === false) { L().endEv(E, null, 'none'); return null; } const a = def.ask && def.ask(E);
      if (!a) { start(E); return E; } const ok = HWX.offer({ id: kind, sec: 13, ...a, ok: () => !!craft() && !E.dead, go: () => start(E), pass: (why) => { if (E.dead) return; if (def.no) def.no(E, why); if (!E.keep) L().endEv(E, null, 'no'); } }); if (!ok) { L().endEv(E, null, 'busy'); return null; } return E;
    },
    tick(E, dt) { if (E.st === 'ask') { if (def.wait) def.wait(E, dt); return; } if (!craft() && !E.free) { E.out = (E.out || 0) + dt; if (E.out > 2.5) L().endEv(E, null, 'left'); return; } E.out = 0; if (E.st === 'go') def.tick(E, dt); },
    clean(E) { guest(false); HWX.airGame = []; if (def.clean) def.clean(E); },
  });
}
export function win(E, title, sub, cash, rep) { if (E.dead) return; E.st = 'end'; const g = HWX.g; g.hud.big(title, sub, true); if (cash || rep) L().award(cash, rep, 0, E.title); L().bump(E.kind); if (HWX.rush && HWX.rush.style) HWX.rush.style(250, title); L().endEv(E, null, 'won'); }
export function lost(E, line, cash = 0) { if (E.dead) return; E.st = 'end'; if (line) HWX.g.hud.notify(line); if (cash) L().award(cash, 1, 0, E.title); L().endEv(E, null, 'lost'); }

// ---------- words in the sky ----------
const M = new Map(); let box = null; const _p = V();
const CSS = '.airm{position:fixed;left:0;top:0;z-index:9;pointer-events:none;font:800 13px/1.2 Inter,system-ui,sans-serif;letter-spacing:.04em;text-align:center;white-space:nowrap;text-shadow:0 1px 3px #000,0 0 8px rgba(0,0,0,.6);will-change:transform}.airm i{display:block;width:0;height:0;margin:3px auto 0;border:6px solid transparent;border-top-color:currentColor;border-bottom:0}.airm u{display:block;height:5px;width:74px;margin:3px auto 0;background:rgba(0,0,0,.5);border-radius:3px;overflow:hidden;text-decoration:none}.airm u b{display:block;height:100%;background:currentColor}';
// bar: 0..1 or undefined. Out of the picture the word waits at the edge
export function mark(id, pos, text, colour = '#ffd84a', bar) {
  const g = HWX.g; if (!box) { box = document.createElement('style'); box.textContent = CSS; document.head.appendChild(box); } let e = M.get(id); if (!e) { e = { el: document.createElement('div'), k: '', s: '' }; e.el.className = 'airm'; document.body.appendChild(e.el); M.set(id, e); } e.used = 2;
  const cam = g.engine.camera; _p.copy(pos).project(cam); const back = _p.z > 1, W = innerWidth, H = innerHeight; let x = back ? -_p.x : _p.x, y = back ? -_p.y : _p.y; const m = Math.max(Math.abs(x) / 0.88, Math.abs(y) / 0.72); if (m > 1 || back) { x /= m || 1; y /= m || 1; }
  const k = `${text}${bar === undefined ? '' : Math.round(bar * 40)}${colour}`; if (k !== e.k) { e.k = k; e.el.style.color = colour; e.el.innerHTML = text + (bar === undefined ? '<i></i>' : `<u><b style="width:${Math.round(bar * 100)}%"></b></u><i></i>`); }
  const s = `translate(${Math.round((x * 0.5 + 0.5) * W)}px,${Math.round((0.5 - y * 0.5) * H)}px) translate(-50%,-100%)`; if (s !== e.s) { e.s = s; e.el.style.transform = s; }
}
HWX.tick.push(() => { for (const [id, e] of M) if (--e.used < 0) { e.el.remove(); M.delete(id); } });
