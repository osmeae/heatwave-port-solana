// On-screen controls for phones and tablets. Left thumb: a stick that appears where you touch (all the way = run). Right side: drag to look, also from FIRE and AIM.
// Buttons sit on an arc around the right thumb and appear only when they can be used. In a car the stick only steers (analog) and GAS / BRAKE are pedals.
// Other modules put their own buttons (.tc-b with data-k) into .tc-btns or .tc-top; their places are given by data-k in the style sheet below.
import { HWX } from '../core/hooks.js';
import { ICONS } from './icons.js';
import { situation } from './prompts.js';
import './thumbaim.js';

const mask = (n) => `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24'><path fill-rule='evenodd' d='${ICONS[n]}'/></svg>`)}")`;
// on foot, in the water: what lies in front of you; in something: the way out. Texts that name this button use the same word (prompts.js)
const ENTER = { car: ['GET IN', 'car'], heli: ['GET IN', 'heli'], plane: ['GET IN', 'plane'], boat: ['GET IN', 'boat'], fun: ['RIDE', 'star'], out: ['EXIT', 'exit'] };
const SIGNS = { rocket: 'rocket', flare: 'star', fire: 'fire', aim: 'aim', 'jump,space': 'jump', q: 'swap', enter: 'car', gas: 'gas', brake: 'brake', handbrake: 'hand2', nitro: 'gas', pause: 'menu', map: 'map', radio: 'radio', camera: 'camera', h: 'horn', hwup: 'up', hwdn: 'down', 'plthr+': 'up', 'plthr-': 'down', plbrk: 'brake' };
const PEDALS = { gas: 1, brake: 1, handbrake: 1, nitro: 1 };
// place on the arc: right, bottom, size in em
const at = (sel, r, b, s) => `.tc-btns>${sel}{right:${r}em;bottom:${b}em;width:${s}em;height:${s}em}`;
const CSS = `
.tc{position:fixed;inset:0;z-index:15;pointer-events:none;touch-action:none;font:800 var(--b)/1.1 Inter,system-ui,sans-serif;-webkit-touch-callout:none;-webkit-user-select:none;user-select:none}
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
${Object.values(ENTER).map(([, n]) => `.tc .tc-b[data-k=enter][data-i=${n}]{--i:${mask(n)}}`).join('')}
.tc-btns>.tc-b{font-size:.74em}
.tc-btns>.tc-b.lit{border-color:#29e6ff;box-shadow:0 0 0 .2em rgba(41,230,255,.35)}
.tc-b.big{background:rgba(255,62,154,.42)}
${at('*', 1.6, 24, 6)}${at('[data-k=fire]', 2.2, 2.6, 8.6)}${at('[data-k=aim]', 12.2, 2, 6.4)}${at('[data-k="jump,space"]', 2, 12.8, 6.4)}${at('[data-k=q]', 10.6, 10.4, 6)}${at('[data-k=enter]', 9.6, 18, 6.4)}
${at('[data-k=gas]', 2, 2.2, 9)}${at('[data-k=brake]', 12.4, 2, 7.4)}${at('[data-k=handbrake]', 11, 11.2, 6.2)}${at('[data-k=hwup]', 2.2, 2.6, 8.6)}${at('[data-k=hwdn]', 12.2, 2, 7.2)}${at('[data-k="plthr+"]', 2.2, 2.6, 8.6)}${at('[data-k="plthr-"]', 12.2, 2, 7.2)}${at('[data-k=plbrk]', 11, 11, 6.2)}
.tc:is([data-st=car],[data-st=boat],[data-st=heli],[data-st=plane],[data-st=ride]) .tc-btns>[data-k=enter]{right:2.2em;bottom:13.4em}
.tc:is([data-st=swim],[data-st=chute]) .tc-btns>[data-k="jump,space"]{right:2.2em;bottom:2.6em;width:8.6em;height:8.6em}
.tc.guns .tc-btns>[data-k=fire]{right:21em;bottom:2.4em;width:7.6em;height:7.6em}.tc.guns .tc-btns>[data-k=rocket]{right:19.2em;bottom:11.2em;width:7em;height:7em;background:rgba(255,138,38,.5)}.tc.guns .tc-btns>[data-k=flare]{right:27.6em;bottom:10.4em;width:5.6em;height:5.6em}
.tc-btns>.tc-b.no{display:none!important}
body .tc .hww-rl{position:absolute;right:calc(max(1em,env(safe-area-inset-right)) + 22.6em);bottom:calc(max(1em,env(safe-area-inset-bottom)) + 1em);width:6.6em!important;height:6.6em!important;font-size:.66em!important}
body .tc .hwdive{right:calc(max(1em,env(safe-area-inset-right)) + 9.4em)!important;bottom:calc(max(1em,env(safe-area-inset-bottom)) + 1.5em)!important;width:5.2em;height:5.2em;font-size:1em;background:rgba(20,110,170,.5)!important}
.tc-top{position:absolute;right:max(1em,env(safe-area-inset-right));top:max(.6em,env(safe-area-inset-top));display:flex;gap:.45em;pointer-events:auto}
.tc-top .tc-b{flex-direction:column;border-radius:.8em;box-sizing:border-box;width:4.7em;min-width:48px;height:3.6em;min-height:44px;font-size:.86em;gap:.2em}.tc-top .tc-b:before{width:1.35em;height:1.35em}.tc-top .tc-b[data-k=pause]{order:9}.tc-top .tc-b[data-k=map]{order:8}
.tc-top .tc-b.no{display:none}
/* all weapons: between the buttons at the top and the ones for the thumb; what stands there otherwise steps aside */
body .hww-pick{z-index:17;font-size:var(--b);right:max(1em,env(safe-area-inset-right));bottom:auto;top:calc(max(.6em,env(safe-area-inset-top)) + 44px + .5em);max-width:min(33em,62vw);gap:5px}body .hww-pt{box-sizing:border-box;width:7em;height:4.9em;min-height:48px;border-radius:.7em;background:rgba(16,11,25,.88);font:800 .8em Inter,sans-serif;letter-spacing:0;overflow:hidden}body.picking :is(.hud-tr,.hww-rl,.hwc-sc){visibility:hidden}body.picking .tc-btns>[data-k=enter]{visibility:hidden}
/* a list is open (shop, jobs, phone): the thumbs are needed there; a tap beside it closes it */
body.inlist :is(.tc-btns,.hww-rl){visibility:hidden}
.tc-turn{position:absolute;left:50%;top:40%;transform:translate(-50%,-50%);display:none;padding:1.2em 1.4em;border-radius:1em;background:rgba(16,11,25,.88);font-weight:700;pointer-events:none;white-space:nowrap}
@media (orientation:portrait){.tc-turn.show{display:block}.tc-top{flex-wrap:wrap;justify-content:flex-end;gap:4px;width:188px}.tc-left{top:42%;width:46%}.tc-right{top:20%;width:54%}.tc-top .tc-b{width:44px;min-width:44px;font-size:.74em}
body .hww-pick{top:auto;left:1em;right:1em;max-width:none;justify-content:center;bottom:calc(max(1em,env(safe-area-inset-bottom)) + 19em)}}
`;
const vib = (n) => { try { if (navigator.vibrate) navigator.vibrate(n); } catch {} };

export class Touch {
  constructor(game) { this.g = game; this.enabled = false; this.word = 'GET IN'; this.aimOn = false; }

  init() {
    // jumping out high up needs a second press
    HWX.pIn.unshift((p, dt, inp) => {
      try {
        if (p.hwBail > 0) p.hwBail -= dt; const c = p.craft; if (p.state !== 'craft' || !c || c.isBoat || !(inp.hit('f') || inp.hit('enter'))) return false;
        const P = p.renderPos, W = HWX.water, agl = c.isPlane ? (c.mode === 'air' ? (Number.isFinite(c.agl) ? c.agl : P.y - p.g.physics.groundY(P.x, P.z, P.y + 2)) : 0) : c.agl || 0;
        if (agl < 7 || (W && W.isWater && W.isWater(P.x, P.z)) || p.hwBail > 0) { p.hwBail = 0; return false; }
        p.hwBail = 2.5; for (const s of [inp.pressed, inp.touch.pressed, inp.pad.hits]) { s.delete('f'); s.delete('enter'); }
        p.g.hud.help(`You are ${Math.round(agl)} m up. ${this.enabled ? 'Tap <b>EXIT</b>' : 'Press <b>F</b>'} again to jump out with the parachute.`, 2.5);
      } catch (e) {} return false;
    });
    const I = this.g.input; I.changed.push((d) => this.use(d === 'touch'));
    // the phone's own keyboard pushes the page up; Safari does not always bring it back when it closes
    addEventListener('focusout', () => setTimeout(() => { if (window.scrollX || window.scrollY) window.scrollTo(0, 0); }, 80));
    // no page zoom with two fingers, no scrolling of the page around the game
    document.addEventListener('touchmove', (e) => { if (e.touches.length > 1 && e.cancelable) e.preventDefault(); }, { passive: false });
    if ((window.matchMedia && matchMedia('(pointer: coarse)').matches) || this.g.params.has('touch')) { I.used('touch'); this.enable(); }
  }
  // a laptop with a touch screen, or a tablet with a keyboard: the buttons come and go with what is used
  use(on) { if (on) return this.enable(); if (!this.enabled) return; this.enabled = this.g.input.touch.active = false; this.clear(); document.body.classList.remove('touch'); this.root.style.display = 'none'; this.shown = false; this.g.hud.resize(); }
  clear() { const T = this.g.input.touch; T.mx = T.my = T.lx = T.ly = T.gas = T.brake = 0; T.buttons.clear(); if (this.root) this.root.querySelectorAll('.tc-b.on').forEach((b) => b.classList.remove('on')); if (this.stick) this.stick.style.display = 'none'; this.sId = this.lId = null; this.aimOn = false; for (const f of this.lift || []) f(); }

  enable() {
    if (this.enabled) return; this.enabled = true; this.g.input.unlock(true); this.g.input.touch.active = true; document.body.classList.add('touch'); if (!this.root) this.build(); if (this.g.hud) this.g.hud.resize(); this.state();
  }
  build() {
    const g = this.g, I = g.input, T = I.touch, st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
    const root = (this.root = document.createElement('div')); root.className = 'tc'; const b = (k, t, c = '') => `<div class="tc-b ${c}" data-k="${k}">${t}</div>`;
    root.innerHTML = `<div class="tc-zone tc-right"></div><div class="tc-zone tc-left"></div><div class="tc-stick"><div class="tc-knob"></div></div>
      <div class="tc-btns">${b('fire', 'FIRE', 'big')}${b('aim', 'AIM')}${b('jump,space', 'JUMP')}${b('rocket', 'ROCKET')}${b('flare', 'FLARES')}${b('q', 'WEAPON')}${b('gas', 'GAS', 'big')}${b('brake', 'BRAKE')}${b('handbrake', 'DRIFT')}${b('nitro', 'NITRO', 'no')}${b('g', 'TOY', 'no')}${b('enter', 'CAR')}</div>
      <div class="tc-top">${b('pause', 'MENU')}${b('map', 'MAP')}${b('radio', 'RADIO')}${b('camera', 'CAM')}${b('h', 'HORN')}</div><div class="tc-turn">Turn your phone sideways to see more</div>`;
    document.body.appendChild(root); const $ = (s) => root.querySelector(s), left = $('.tc-left'), right = $('.tc-right'), stick = (this.stick = $('.tc-stick')), knob = $('.tc-knob'); this.b = {}; for (const e of root.querySelectorAll('.tc-b')) this.b[e.dataset.k] = e;
    const grab = (e, x) => { try { e.setPointerCapture(x); } catch {} };

    // ---------------- left thumb ----------------
    let sx = 0, sy = 0, R = 50;
    left.addEventListener('pointerdown', (e) => { if (HWX.lists && HWX.lists.close()) return void e.preventDefault(); if (this.sId != null) return; e.preventDefault(); this.sId = e.pointerId; sx = e.clientX; sy = e.clientY; R = 4 * g.hud.b; stick.style.left = sx + 'px'; stick.style.top = sy + 'px'; stick.style.display = 'block'; knob.style.transform = ''; grab(left, e.pointerId); });
    left.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this.sId) return; let dx = (e.clientX - sx) / R, dy = (e.clientY - sy) / R; const l = Math.hypot(dx, dy), s = this.st, drive = s === 'car' || s === 'boat';
      // the middle comes along with a thumb that goes further than the stick: the way back always begins at once (steering against a slide, turning round)
      const far = drive ? Math.abs(dx) : l, most = drive ? 1.08 : s === 'foot' || s === 'swim' ? 1.75 : 1.15;
      if (far > most) { const k = 1 - most / far; sx += dx * R * k; if (!drive) sy += dy * R * k; stick.style.left = sx + 'px'; stick.style.top = sy + 'px'; dx = (e.clientX - sx) / R; dy = (e.clientY - sy) / R; }
      if (l > 1) { const m = Math.hypot(dx, dy); if (m > 1) { dx /= m; dy /= m; } }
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
    right.addEventListener('pointerdown', (e) => { e.preventDefault(); if (HWX.lists && HWX.lists.close()) return; down(e); grab(right, e.pointerId); }); right.addEventListener('pointermove', move); right.addEventListener('pointerup', up); right.addEventListener('pointercancel', up);

    // ---------------- buttons ----------------
    root.querySelectorAll('.tc-b').forEach((e) => {
      const keys = (e.dataset.k === 'h' ? 'h,horn' : e.dataset.k).split(','), aimed = /^(fire|aim)$/.test(e.dataset.k), aim = e.dataset.k === 'aim'; let t0 = 0, x0 = 0, y0 = 0, ends = false;
      e.addEventListener('pointerdown', (x) => { x.preventDefault(); x.stopPropagation(); e.classList.add('on'); vib(8); t0 = x.timeStamp; x0 = x.clientX; y0 = x.clientY; ends = aim && this.aimOn; this.aimOn = aim ? false : this.aimOn; for (const k of keys) { T.buttons.add(k); T.pressed.add(k); } if (aimed) down(x); grab(e, x.pointerId); });
      if (e.dataset.k in PEDALS) return this.pedal(e, grab);
      if (aimed) e.addEventListener('pointermove', move); const off = (x) => {
        up(x); if (aim && !ends && x.type === 'pointerup' && x.timeStamp - t0 < 280 && Math.hypot(x.clientX - x0, x.clientY - y0) < 14) { this.aimOn = true; return; } // AIM: a tap keeps it on until the next tap, so the same thumb can go to FIRE; held, it ends with the hold
        e.classList.remove('on'); for (const k of keys) T.buttons.delete(k); }; e.addEventListener('pointerup', off); e.addEventListener('pointercancel', off);
    });
    setInterval(() => this.state(), 150);
  }
  // GAS, BRAKE and DRIFT are one field for one thumb: it may slide from one to the other without lifting. From GAS onto DRIFT the gas stays down, because that is how a car drifts
  pedal(e, grab) {
    const T = this.g.input.touch, B = this.b, own = e.dataset.k; let id = null, keys = '';
    const set = (now) => { if (now === keys) return; const was = keys.split(' '), is = now.split(' '); keys = now; for (const k of was) if (k && !is.includes(k)) { T.buttons.delete(k); B[k].classList.remove('on'); } for (const k of is) if (k && !was.includes(k)) { T.buttons.add(k); T.pressed.add(k); B[k].classList.add('on'); vib(8); } };
    const over = (x, y) => { for (const k in PEDALS) { const b = B[k]; if (b.vis === false) continue; const r = b.getBoundingClientRect(); if (Math.hypot(x - r.x - r.width / 2, y - r.y - r.height / 2) < r.width * 0.56) return k; } return ''; };
    e.addEventListener('pointerdown', (x) => { x.preventDefault(); x.stopPropagation(); if (id !== null) return; id = x.pointerId; set(own === 'nitro' ? 'gas nitro' : own); grab(e, id); });
    e.addEventListener('pointermove', (x) => { if (x.pointerId !== id) return; if (!keys) { id = null; return; } const k = over(x.clientX, x.clientY); if (k) set(k === 'handbrake' && own !== 'handbrake' ? own + ' handbrake' : k === 'nitro' ? 'gas nitro' : k); });
    const off = (x) => { if (x.pointerId === id) { id = null; set(''); } }; e.addEventListener('pointerup', off); e.addEventListener('pointercancel', off); (this.lift ||= []).push(() => { id = null; keys = ''; });
  }
  // which buttons make sense right now
  state() {
    if (!this.enabled || !this.root) return; const g = this.g, on = g.state === 'play' && !g.paused && !g.hud.mapOpen; if (on !== this.shown) { this.shown = on; this.root.style.display = on ? 'block' : 'none'; if (!on) this.clear(); } if (!on) return;
    const p = g.player, over = g.deathT !== undefined || p.state === 'dead' || p.state === 'busted', s = over ? 'none' : situation(g), W = HWX.weapon, foot = s === 'foot', armed = W && W.kind !== 'melee', near = !over && HWX.hints && HWX.hints.near, wheels = s === 'car' || s === 'boat', B = this.b, free = foot || s === 'swim' || s === 'chute';
    if (s !== this.st) { this.st = s; this.root.dataset.st = s; if (this.run) { this.run = false; g.input.touch.buttons.delete('shift'); } this.pedals = false; }
    const vis = (e, v) => { if (e && e.vis !== v) { e.vis = v; e.classList.toggle('no', !v); } }, say = (e, t) => { if (e.textContent !== t) e.textContent = t; };
    const arms = p.state === 'car' && p.vehicle && p.vehicle.T.tank ? 'tank' : p.state === 'craft' && HWX.airarms && HWX.airarms.of(p.craft); if (arms !== this.arms) { this.arms = arms; this.root.classList.toggle('guns', !!arms); document.body.classList.toggle('armed', !!arms); say(B.rocket, arms === 'jet' ? 'MISSILE' : 'ROCKET'); B.fire.fist = undefined; }
    say(B['jump,space'], s === 'swim' ? 'UP' : s === 'chute' ? 'OPEN' : 'JUMP');
    say(B.h, s === 'plane' ? 'SMOKE' : p.state === 'car' && p.vehicle && p.vehicle.isPolice ? 'SIREN' : 'HORN');
    { const k = free || over ? (near && near.kind) || 'car' : 'out', [t, i] = ENTER[k] || ENTER.car; this.word = t; say(B.enter, t); if (B.enter.dataset.i !== i) B.enter.dataset.i = i; }
    if (this.aimOn && !(foot && armed)) { this.aimOn = false; g.input.touch.buttons.delete('aim'); B.aim.classList.remove('on'); }
    { const pick = !!(HWX.arsenal && HWX.arsenal.S.pick); if (pick !== this.picking) { this.picking = pick; document.body.classList.toggle('picking', pick); } }
    vis(B.fire, foot || !!arms); vis(B.aim, foot && !!armed); vis(B.rocket, arms === 'jet' || arms === 'heli'); vis(B.flare, arms === 'jet' || arms === 'heli'); vis(B['jump,space'], foot || s === 'swim' || (s === 'chute' && !HWX.chute.S.out)); vis(B.q, foot && !!p.hwOwn && p.hwOwn.size > 1); vis(B.gas, wheels); vis(B.brake, wheels); vis(B.handbrake, s === 'car'); vis(B.enter, !over && (!!near || !free));
    vis(B.radio, s === 'car'); vis(B.camera, !free && !over); vis(B.h, wheels || (s === 'plane' && p.craft.S.id === 'kestrel')); if (B.enter.near !== !!near) { B.enter.near = !!near; B.enter.classList.toggle('lit', !!near); }
    { const fist = !armed && !arms; if (B.fire.fist !== fist) { B.fire.fist = fist; B.fire.classList.toggle('fist', fist); B.fire.textContent = fist ? 'HIT' : 'FIRE'; } }
    if (!this.extra || this.extra < 2) { this.extra = 0; for (const e of this.root.querySelectorAll('.tc-top .tc-b:not([data-k])')) { e.dataset.x = /JOBS/.test(e.textContent) ? 'jobs' : 'phone'; this.b[e.dataset.x] = e; this.extra++; } } vis(B.jobs, foot); vis(B.phone, foot);
    const t = this.root.querySelector('.tc-turn'), show = !this.turned && innerHeight > innerWidth; if (t.vis !== show) { t.vis = show; t.classList.toggle('show', show); if (show) setTimeout(() => { this.turned = true; t.classList.remove('show'); t.vis = false; }, 6000); }
  }
}
