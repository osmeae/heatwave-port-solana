// On-screen controls for phones and tablets. Left thumb: a stick that appears where you touch (all the way = run). Right side: drag to look, also from FIRE and AIM.
// Buttons sit on an arc around the right thumb and appear only when they can be used. In a car the stick only steers (analog) and GAS / BRAKE are pedals.
// Other modules put their own buttons (.tc-b with data-k) into .tc-btns or .tc-top; their places are given by data-k in the style sheet below.
import { HWX } from '../core/hooks.js';
import { ICONS } from './icons.js';
import { situation } from './prompts.js';

const mask = (n) => `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24'><path fill-rule='evenodd' d='${ICONS[n]}'/></svg>`)}")`;
const SIGNS = { fire: 'fire', aim: 'aim', 'jump,space': 'jump', q: 'swap', enter: 'car', gas: 'gas', brake: 'brake', handbrake: 'hand2', pause: 'menu', map: 'map', radio: 'radio', camera: 'camera', h: 'horn', hwup: 'up', hwdn: 'down', 'plthr+': 'up', 'plthr-': 'down', plbrk: 'brake' };
// place on the arc: right, bottom, size in em
const at = (sel, r, b, s) => `.tc-btns>${sel}{right:${r}em;bottom:${b}em;width:${s}em;height:${s}em}`;
const CSS = `
.tc{position:fixed;inset:0;z-index:15;pointer-events:none;touch-action:none;font:800 var(--u)/1.1 Inter,system-ui,sans-serif;-webkit-touch-callout:none;-webkit-user-select:none;user-select:none}
.tc-zone{position:absolute;pointer-events:auto;touch-action:none}.tc-left{left:0;width:42%;top:26%;bottom:0}.tc-right{right:0;width:58%;top:0;bottom:0}
.tc-stick{position:absolute;width:9.4em;height:9.4em;margin:-4.7em;border-radius:50%;border:.15em solid rgba(255,255,255,.42);background:rgba(16,11,25,.26);display:none}
.tc-knob{position:absolute;left:50%;top:50%;width:4.2em;height:4.2em;margin:-2.1em;border-radius:50%;background:rgba(255,255,255,.62);box-shadow:0 .1em .5em rgba(0,0,0,.35)}
.tc-stick.run .tc-knob{background:#ff8fc2}.tc-stick.run{border-color:#ff8fc2}
.tc[data-st=car] .tc-stick,.tc[data-st=boat] .tc-stick{border-radius:4.7em;height:5em;margin-top:-2.5em}
.tc-btns{position:absolute;right:max(1em,env(safe-area-inset-right));bottom:max(1em,env(safe-area-inset-bottom));width:0;height:0}
.tc-b{position:relative;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:.22em;border-radius:50%;border:.12em solid rgba(255,255,255,.5);background:rgba(16,11,25,.5);color:#fff;pointer-events:auto;touch-action:none;text-align:center;font:800 .78em/1 Inter,system-ui,sans-serif;letter-spacing:.01em;text-shadow:0 0 .2em #000;transition:background .1s,transform .1s}
.tc-btns>.tc-b{position:absolute;font-size:1em}.tc-btns>.tc-b{line-height:1}
.tc-b.on{background:rgba(255,255,255,.42);transform:scale(.94)}
.tc-b:before{content:"";width:1.9em;height:1.9em;background:currentColor;-webkit-mask:var(--i) center/contain no-repeat;mask:var(--i) center/contain no-repeat;filter:drop-shadow(0 0 .1em #000)}
${Object.entries(SIGNS).map(([k, n]) => `.tc-b[data-k="${k}"]{--i:${mask(n)}}`).join('')}
.tc-b.hww-rl{--i:${mask('reload')}}.tc-b.hwdive{--i:${mask('down')}}.tc-b[data-x=jobs]{--i:${mask('jobs')}}.tc-b[data-x=phone]{--i:${mask('phone')}}.tc-b.fist{--i:${mask('fist')}}.tc[data-st=swim] .tc-b[data-k="jump,space"]{--i:${mask('up')}}.tc[data-st=chute] .tc-b[data-k="jump,space"]{--i:${mask('chute')}}
.tc .hud-out.tc-b[data-k=enter]{--i:${mask('exit')}}
.tc-btns>.tc-b{font-size:.74em}
.tc-btns>.tc-b.lit{border-color:#29e6ff;box-shadow:0 0 0 .2em rgba(41,230,255,.35)}
.tc-b.big{background:rgba(255,62,154,.42)}
${at('*', 1.6, 24, 6)}${at('[data-k=fire]', 2.2, 2.6, 8.6)}${at('[data-k=aim]', 12.2, 2, 6.4)}${at('[data-k="jump,space"]', 2, 12.8, 6.4)}${at('[data-k=q]', 10.6, 10.4, 6)}${at('[data-k=enter]', 9.6, 18, 6.4)}
${at('[data-k=gas]', 2, 2.2, 9)}${at('[data-k=brake]', 12.4, 2, 7.4)}${at('[data-k=handbrake]', 11, 11.2, 6.2)}${at('[data-k=hwup]', 2.2, 2.6, 8.6)}${at('[data-k=hwdn]', 12.2, 2, 7.2)}${at('[data-k="plthr+"]', 2.2, 2.6, 8.6)}${at('[data-k="plthr-"]', 12.2, 2, 7.2)}${at('[data-k=plbrk]', 11, 11, 6.2)}
.tc:is([data-st=car],[data-st=boat],[data-st=heli],[data-st=plane]) .tc-btns>[data-k=enter]{right:2.2em;bottom:13.4em}
.tc:is([data-st=swim],[data-st=chute]) .tc-btns>[data-k="jump,space"]{right:2.2em;bottom:2.6em;width:8.6em;height:8.6em}
.tc.guns .tc-btns>[data-k=fire]{right:21em;bottom:2.4em;width:7.6em;height:7.6em}.tc.guns .tc-btns>[data-k="jump,space"]{right:19.4em;bottom:11.4em;width:6.2em;height:6.2em;--i:${mask('fire')}}
.tc-btns>.tc-b.no{display:none!important}
body .tc .hww-rl{position:absolute;right:calc(max(1em,env(safe-area-inset-right)) + 22.6em);bottom:calc(max(1em,env(safe-area-inset-bottom)) + 1em);width:6.6em!important;height:6.6em!important;font-size:.66em!important}
body .tc .hwdive{right:calc(max(1em,env(safe-area-inset-right)) + 9.4em)!important;bottom:calc(max(1em,env(safe-area-inset-bottom)) + 1.5em)!important;width:5.2em;height:5.2em;font-size:1em;background:rgba(20,110,170,.5)!important}
.tc-top{position:absolute;right:max(1em,env(safe-area-inset-right));top:max(.6em,env(safe-area-inset-top));display:flex;gap:.45em;pointer-events:auto}
.tc-top .tc-b{flex-direction:column;border-radius:.8em;width:4.7em;height:3.6em;font-size:.86em;gap:.2em}.tc-top .tc-b:before{width:1.35em;height:1.35em}.tc-top .tc-b[data-k=pause]{order:9}.tc-top .tc-b[data-k=map]{order:8}
.tc-top .tc-b.no{display:none}
body .hww-pick{z-index:17;right:max(1em,env(safe-area-inset-right));bottom:calc(max(1em,env(safe-area-inset-bottom)) + 13em);max-width:min(32em,60vw)}body .hww-pt{width:6.4em;height:4.6em;border-radius:.7em;background:rgba(16,11,25,.82);font:800 .82em Inter,sans-serif}
.tc-turn{position:absolute;left:50%;top:40%;transform:translate(-50%,-50%);display:none;padding:.9em 1.4em;border-radius:1em;background:rgba(16,11,25,.88);font-weight:700;pointer-events:auto;white-space:nowrap}
.touch .hud-tl{left:calc(var(--sl) + 13.4em);z-index:1;transform:none;align-items:flex-start;width:min(21em,calc(100vw - var(--sl) - var(--sr) - 38em))}
.touch .hud-br{left:calc(var(--sl) + 13.4em);right:auto;top:calc(max(.7em,env(safe-area-inset-top)) + 4.2em);align-items:flex-start;text-align:left}.touch .hud-wpn{flex-direction:row-reverse}
.touch.hwflying .hud-mm{display:block}body.touch.hwflying #hwfl{left:calc(max(1.5em,env(safe-area-inset-left)) * 1 + 13.4 * var(--u))}body.touch.hwflying .hud-tl{top:calc(max(.6em,env(safe-area-inset-top)) + 9em)}body.touch.hwflying .hud-br{left:calc(var(--sl) + 13.4em);right:auto;top:calc(max(.7em,env(safe-area-inset-top)) + 12em)}.touch.hwflying .hud-feed{top:calc(max(.7em,env(safe-area-inset-top)) + 10.4em)}
@media (orientation:portrait){.tc-turn.show{display:block}.tc-top{flex-wrap:wrap;justify-content:flex-end;max-width:17em}.tc-left{top:45%}.tc-right{top:20%}.tc-top .tc-b{width:3.6em}.tc-top .tc-b{font-size:.72em}
.touch .hud-tl{left:var(--sl);top:calc(max(.6em,env(safe-area-inset-top)) + 10.6em);width:calc(100vw - 10em)}.touch .hud-br{left:auto;right:var(--sr);top:calc(max(.7em,env(safe-area-inset-top)) + 7.6em);align-items:flex-end;text-align:right}.touch .hud-tr{top:calc(max(.6em,env(safe-area-inset-top)) + 3.7em)}
body.touch.hwflying #hwfl{left:max(1em,env(safe-area-inset-left));top:calc(max(.6em,env(safe-area-inset-top)) + 11 * var(--u))}}
`;
const vib = (n) => { try { if (navigator.vibrate) navigator.vibrate(n); } catch {} };

export class Touch {
  constructor(game) { this.g = game; this.enabled = false; }

  init() {
    // jumping out high up needs a second press
    HWX.pIn.unshift((p, dt, inp) => {
      try {
        if (p.hwBail > 0) p.hwBail -= dt; const c = p.craft; if (p.state !== 'craft' || !c || c.isBoat || !(inp.hit('f') || inp.hit('enter'))) return false;
        const P = p.renderPos, W = HWX.water, agl = c.isPlane ? (c.mode === 'air' ? (Number.isFinite(c.agl) ? c.agl : P.y - p.g.physics.groundY(P.x, P.z, P.y + 2)) : 0) : c.agl || 0;
        if (agl < 7 || (W && W.isWater && W.isWater(P.x, P.z)) || p.hwBail > 0) { p.hwBail = 0; return false; }
        p.hwBail = 2.5; for (const s of [inp.pressed, inp.touch.pressed, inp.pad.hits]) { s.delete('f'); s.delete('enter'); }
        p.g.hud.help(`You are ${Math.round(agl)} m up. ${this.enabled ? 'Tap <b>CAR</b>' : 'Press <b>F</b>'} again to jump out with the parachute.`, 2.5);
      } catch (e) {} return false;
    });
    const I = this.g.input; I.changed.push((d) => this.use(d === 'touch'));
    // no page zoom with two fingers, no scrolling of the page around the game
    document.addEventListener('touchmove', (e) => { if (e.touches.length > 1 && e.cancelable) e.preventDefault(); }, { passive: false });
    if ((window.matchMedia && matchMedia('(pointer: coarse)').matches) || this.g.params.has('touch')) { I.used('touch'); this.enable(); }
  }
  // a laptop with a touch screen, or a tablet with a keyboard: the buttons come and go with what is used
  use(on) { if (on) return this.enable(); if (!this.enabled) return; this.enabled = this.g.input.touch.active = false; this.clear(); document.body.classList.remove('touch'); this.root.style.display = 'none'; this.shown = false; this.g.hud.resize(); }
  clear() { const T = this.g.input.touch; T.mx = T.my = T.lx = T.ly = T.gas = T.brake = 0; T.buttons.clear(); if (this.root) this.root.querySelectorAll('.tc-b.on').forEach((b) => b.classList.remove('on')); if (this.stick) this.stick.style.display = 'none'; this.sId = this.lId = null; }

  enable() {
    if (this.enabled) return; this.enabled = true; this.g.input.unlock(true); this.g.input.touch.active = true; document.body.classList.add('touch'); if (!this.root) this.build(); if (this.g.hud) this.g.hud.resize(); this.state();
  }
  build() {
    const g = this.g, I = g.input, T = I.touch, st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
    const root = (this.root = document.createElement('div')); root.className = 'tc'; const b = (k, t, c = '') => `<div class="tc-b ${c}" data-k="${k}">${t}</div>`;
    root.innerHTML = `<div class="tc-zone tc-right"></div><div class="tc-zone tc-left"></div><div class="tc-stick"><div class="tc-knob"></div></div>
      <div class="tc-btns">${b('fire', 'FIRE', 'big')}${b('aim', 'AIM')}${b('jump,space', 'JUMP')}${b('q', 'WEAPON')}${b('gas', 'GAS', 'big')}${b('brake', 'BRAKE')}${b('handbrake', 'DRIFT')}${b('enter', 'CAR')}</div>
      <div class="tc-top">${b('pause', 'MENU')}${b('map', 'MAP')}${b('radio', 'RADIO')}${b('camera', 'CAM')}${b('h', 'HORN')}</div><div class="tc-turn">Turn your phone sideways to see more</div>`;
    document.body.appendChild(root); const $ = (s) => root.querySelector(s), left = $('.tc-left'), right = $('.tc-right'), stick = (this.stick = $('.tc-stick')), knob = $('.tc-knob'); this.b = {}; for (const e of root.querySelectorAll('.tc-b')) this.b[e.dataset.k] = e;
    const grab = (e, x) => { try { e.setPointerCapture(x); } catch {} };

    // ---------------- left thumb ----------------
    let sx = 0, sy = 0, R = 50;
    left.addEventListener('pointerdown', (e) => { if (this.sId != null) return; e.preventDefault(); this.sId = e.pointerId; sx = e.clientX; sy = e.clientY; R = 4 * g.hud.u; stick.style.left = sx + 'px'; stick.style.top = sy + 'px'; stick.style.display = 'block'; knob.style.transform = ''; grab(left, e.pointerId); });
    left.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this.sId) return; let dx = (e.clientX - sx) / R, dy = (e.clientY - sy) / R; const l = Math.hypot(dx, dy), s = this.st, drive = s === 'car' || s === 'boat'; if (l > 1) { dx /= l; dy /= l; }
      if (drive) { // steering uses the whole way sideways, whatever the thumb does up and down
        const x = Math.max(-1, Math.min(1, (e.clientX - sx) / R)), y = (e.clientY - sy) / R, a = Math.abs(x); T.mx = a < 0.07 ? 0 : (Math.sign(x) * (a - 0.07)) / 0.93; const pedal = T.buttons.has('gas') || T.buttons.has('brake'); if (pedal) this.pedals = true; T.my = this.pedals || Math.abs(y) < 0.6 ? 0 : -Math.sign(y) * Math.min(1, (Math.abs(y) - 0.6) / 0.5); dx = x; dy = 0;
      } else { const k = l < 0.12 ? 0 : Math.min(1, (l - 0.12) / 0.8) / Math.min(l, 1); T.mx = dx * k; T.my = -dy * k; }
      const run = (s === 'foot' || s === 'swim') && l > (this.run ? 1.2 : 1.42); if (run !== this.run) { this.run = run; stick.classList.toggle('run', run); if (run) { T.buttons.add('shift'); vib(8); } else T.buttons.delete('shift'); }
      knob.style.transform = `translate(${(dx * R * 0.62).toFixed(1)}px,${(dy * R * 0.62).toFixed(1)}px)`;
    });
    const endS = (e) => { if (e.pointerId !== this.sId) return; this.sId = null; T.mx = T.my = 0; this.run = false; T.buttons.delete('shift'); stick.classList.remove('run'); stick.style.display = 'none'; }; left.addEventListener('pointerup', endS); left.addEventListener('pointercancel', endS);

    // ---------------- looking around: a swipe over half the screen turns a third of a circle, quick swipes a little more ----------------
    const look = new Map(), down = (e) => look.set(e.pointerId, { x: e.clientX, y: e.clientY, t: e.timeStamp }), move = (e) => {
      const p = look.get(e.pointerId); if (!p) return; const dx = e.clientX - p.x, dy = e.clientY - p.y, dt = Math.max(4, e.timeStamp - p.t), v = Math.hypot(dx, dy) / dt, k = (4.4 / Math.max(innerWidth, innerHeight)) * I.sens * (1 + Math.min(0.7, v * 0.35)) * (g.player.aiming ? 0.62 : 1);
      T.lx += dx * k; T.ly += dy * k * 0.8 * (I.invertY ? -1 : 1); p.x = e.clientX; p.y = e.clientY; p.t = e.timeStamp;
    }, up = (e) => look.delete(e.pointerId);
    right.addEventListener('pointerdown', (e) => { e.preventDefault(); down(e); grab(right, e.pointerId); }); right.addEventListener('pointermove', move); right.addEventListener('pointerup', up); right.addEventListener('pointercancel', up);

    // ---------------- buttons ----------------
    root.querySelectorAll('.tc-b').forEach((e) => {
      const keys = e.dataset.k.split(','), aimed = /^(fire|aim)$/.test(e.dataset.k);
      e.addEventListener('pointerdown', (x) => { x.preventDefault(); x.stopPropagation(); e.classList.add('on'); vib(8); for (const k of keys) { T.buttons.add(k); T.pressed.add(k); } if (aimed) down(x); grab(e, x.pointerId); });
      if (aimed) e.addEventListener('pointermove', move); const off = (x) => { e.classList.remove('on'); up(x); for (const k of keys) T.buttons.delete(k); }; e.addEventListener('pointerup', off); e.addEventListener('pointercancel', off);
    });
    $('.tc-turn').addEventListener('pointerdown', (e) => { e.stopPropagation(); this.turned = true; $('.tc-turn').classList.remove('show'); }); setInterval(() => this.state(), 150);
  }
  // which buttons make sense right now
  state() {
    if (!this.enabled || !this.root) return; const g = this.g, on = g.state === 'play' && !g.paused && !g.hud.mapOpen; if (on !== this.shown) { this.shown = on; this.root.style.display = on ? 'block' : 'none'; if (!on) this.clear(); } if (!on) return;
    const p = g.player, s = situation(g), W = HWX.weapon, foot = s === 'foot', armed = W && W.kind !== 'melee', near = HWX.hints && HWX.hints.near, wheels = s === 'car' || s === 'boat', B = this.b;
    if (s !== this.st) { this.st = s; this.root.dataset.st = s; const j = B['jump,space']; j.textContent = s === 'swim' ? 'UP' : s === 'chute' ? 'OPEN' : 'JUMP'; if (this.run) { this.run = false; g.input.touch.buttons.delete('shift'); } this.pedals = false; }
    const vis = (e, v) => { if (e && e.vis !== v) { e.vis = v; e.classList.toggle('no', !v); } };
    const arms = p.state === 'car' && p.vehicle && p.vehicle.T.tank ? 'tank' : p.state === 'craft' && HWX.airarms && HWX.airarms.of(p.craft); if (arms !== this.arms) { this.arms = arms; this.root.classList.toggle('guns', !!arms); B['jump,space'].textContent = arms === 'jet' ? 'MISSILE' : 'JUMP'; B.h.textContent = arms === 'heli' ? 'ROCKET' : 'HORN'; B.fire.fist = undefined; }
    vis(B.fire, foot || !!arms); vis(B.aim, foot && !!armed); vis(B['jump,space'], arms === 'jet' || foot || s === 'swim' || s === 'chute'); vis(B.q, foot && !!p.hwOwn && p.hwOwn.size > 1); vis(B.gas, wheels); vis(B.brake, wheels); vis(B.handbrake, s === 'car'); vis(B.enter, !!near || !(foot || s === 'swim' || s === 'chute'));
    vis(B.radio, s === 'car'); vis(B.camera, !foot && s !== 'swim' && s !== 'chute'); vis(B.h, wheels || s === 'plane' || arms === 'heli'); if (B.enter.out !== (s !== 'foot' && s !== 'swim')) { B.enter.out = s !== 'foot' && s !== 'swim'; B.enter.classList.toggle('hud-out', B.enter.out); } if (B.enter.near !== !!near) { B.enter.near = !!near; B.enter.classList.toggle('lit', !!near); }
    { const fist = !armed && !arms; if (B.fire.fist !== fist) { B.fire.fist = fist; B.fire.classList.toggle('fist', fist); B.fire.textContent = fist ? 'HIT' : 'FIRE'; } }
    if (!this.extra || this.extra < 2) { this.extra = 0; for (const e of this.root.querySelectorAll('.tc-top .tc-b:not([data-k])')) { e.dataset.x = /JOBS/.test(e.textContent) ? 'jobs' : 'phone'; this.b[e.dataset.x] = e; this.extra++; } } vis(B.jobs, foot); vis(B.phone, foot);
    const t = this.root.querySelector('.tc-turn'), show = !this.turned && innerHeight > innerWidth; if (t.vis !== show) { t.vis = show; t.classList.toggle('show', show); if (show) setTimeout(() => { this.turned = true; t.classList.remove('show'); t.vis = false; }, 6000); }
  }
}
