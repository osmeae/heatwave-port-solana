// Title screen and pause menu. Settings are a plain list (SETTINGS): add a line there and it shows up, works with mouse, keys, controller and touch, and is saved.
// Other modules add their own things: a button in .hud-tabs that fills .hud-panel (police record), a block after .hud-tabs or after .play (saves).
import { HWX } from '../core/hooks.js';
import { clamp } from '../core/utils.js';
import { hwLean, hwPlain, hwRichAgain } from '../core/vendor-hooks.js';
import { glyph, say } from './prompts.js';

const ONOFF = [[true, 'On'], [false, 'Off']], pct = (v) => Math.round(v * 100) + '%', times = (v) => v.toFixed(2) + '×';
// [group, [ [key, label, choices or [min, max, step, format], note] ]]
export const SETTINGS = [
  ['Sound', [['master', 'All sound', [0, 1, 0.05, pct]], ['music', 'Radio and music', [0, 1, 0.05, pct]], ['sfx', 'Effects', [0, 1, 0.05, pct]]]],
  ['Mouse, keys and touch', [
    ['sens', 'Look speed', [0.3, 2.5, 0.05, times]], ['invertY', 'Up and down swapped', ONOFF], ['aimTap', 'Aiming', [[false, 'Hold button'], [true, 'Tap on and off']]], ['aimHelp', 'Help with aiming', ONOFF, 'Turns to enemies near the middle, on foot and in a jet'],
    ['rawMouse', 'Raw mouse movement', ONOFF, 'Turn it off if the trackpad feels slow'], ['flyMouse', 'Plane and helicopter', [[true, 'With the mouse'], [false, 'With keys only']]],
  ]],
  ['Controller', [['padSens', 'Look speed', [0.3, 2.5, 0.05, times]], ['vibrate', 'Vibration', ONOFF]]],
  ['Camera', [['fov', 'Field of view', [50, 75, 1, (v) => v + '°']], ['camShake', 'Camera shake', [[0, 'Off'], [1, 'Reduced'], [2, 'Full']]], ['motion', 'Motion effects', [[1, 'Full'], [0, 'Reduced']], 'Speed zoom, sway and flashing signs']]],
  ['Picture', [['quality', 'Graphics quality', [['auto', 'Auto (recommended)'], ['low', 'Low'], ['medium', 'Medium'], ['high', 'High'], ['ultra', 'Ultra']], 'Auto gives this device the best picture it can show, and takes something away only when the game stutters'], ['sharp', 'Resolution', [['auto', 'Automatic'], ['full', 'Always full']], 'Always full is as sharp as your screen can be. If that is a lot of work for this device, the game shows 30 pictures a second instead of 60'], ['full', 'Full screen', ONOFF, 'Or press L at any time'], ['showFps', 'Show frame rate', ONOFF]]],
  ['Reading', [['textSize', 'Text size', [[0, 'Small'], [1, 'Normal'], [2, 'Large'], [3, 'Largest']]], ['hints', 'Hints', ONOFF], ['#hints', 'Show all hints again']]],
  ['Game', [['pace', 'Without Shift you', [['walk', 'Walk'], ['jog', 'Jog']]], ['avatar', 'Play as', [['Male_Adult_04', 'Dario'], ['Female_Adult_12', 'Maya']]], ['timeScale', 'A day takes', [[0.5, '48 minutes'], [1, '24 minutes'], [2, '12 minutes'], [0, 'Time stands still']]]]],
];

// every control, once: [what it does, keys and mouse, touch]; the controller buttons follow from the keys (core/gamepad.js)
const CONTROLS = [
  ['On foot', 'foot', [
    ['Walk', '[wasd] or arrow keys', 'Left thumb'], ['Run', 'Hold [shift]', 'Push the thumb all the way'], ['Walk slowly', 'Hold [alt]', 'Push the thumb a little', 'Tilt [mouse:L] a little'], ['Look around', '[mouse]', 'Drag on the right side'], ['Jump', '[space]', '[t:JUMP]'], ['Climb over a wall', '[space] again in the air', '[t:JUMP] twice'],
    ['Get in, use, talk', '[e] or [f]', 'Tap the sign, or [t:GET IN]', '[e]'], ['Camera behind you', '', '', '[R3]'], ['Give up to the police', '[x]', 'Tap the sign'],
  ]],
  ['Weapons', 'foot', [
    ['Hit, shoot, throw', '[left click]', '[t:FIRE]'], ['Aim', 'Hold [right click], or tap [t]', 'Tap [t:AIM], or hold it', '[right click]'], ['Reload', '[r]', '[t:RELOAD]'], ['Next weapon', '[scroll] or tap [q]', 'Tap [t:WEAPON]', '[scroll]'], ['See all weapons', 'Hold [q]', 'Hold [t:WEAPON]'], ['Pick a weapon', '1 to 9', ''],
  ]],
  ['Car and boat', 'car', [['Gas', '[w]', '[t:GAS]'], ['Brake, then reverse', '[s]', '[t:BRAKE]'], ['Steer', '[a/d]', 'Left thumb'], ['Handbrake', '[space]', '[t:DRIFT]'], ['Horn', '[h]', '[t:HORN]'], ['Radio station', '[r]', '[t:RADIO]'], ['Siren (police car)', 'Tap [h]', '[t:SIREN]'], ['Camera', '[v]', '[t:CAM]'], ['Get out', '[f]', '[t:EXIT]']]],
  ['Toys: a new one for each level of your rep', 'car', [['Nitro, in cars and boats', 'Hold [shift]', '[t:NITRO]'], ['Use the toy that fits right now', '[g]', '[t:TOY]'], ['Take another toy', '[u]', ''], ['Use a certain toy', '1 to 5', '', ''], ['On foot: bring your car', '[g]', '[t:VALET]', 'Phone, then choose the car']]],
  ['Tank', 'car', [['Drive, turn on the spot', '[wasd]', '[t:GAS] and left thumb'], ['Turn the gun', '[mouse]', 'Drag on the right side'], ['Fire', '[left click]', '[t:FIRE]', '[space]'], ['Look through the gun sight', 'Hold [right click], or [v]', '[t:CAM]'], ['Get out', '[f]', '[t:EXIT]']]],
  ['Swimming', 'swim', [['Swim', '[wasd]', 'Left thumb'], ['Swim fast', 'Hold [shift]', 'Push the thumb all the way'], ['Dive', 'Hold [c]', 'Hold [t:DIVE]'], ['Come up, climb out', '[space]', '[t:UP]']]],
  ['Helicopter', 'heli', [
    ['Up', '[space]', '[t:UP]'], ['Down', '[shift]', '[t:DOWN]'], ['Forward and back', '[w/s]', 'Left thumb up and down', '[w/s]'], ['Turn', '[mouse] or [a/d]', 'Left thumb sideways', '[a/d]'], ['Slide sideways', '[q/e]', ''], ['Brake hard', '[s] while flying fast', 'Left thumb down while flying fast'], ['Mouse steering on, off', '[t]', '', ''], ['Camera', '[v]', '[t:CAM]'], ['Get out (twice high up)', '[f]', '[t:EXIT]'],
  ]],
  ['Plane', 'plane', [
    ['Power', '[w/s] or [scroll]', '[t:THR +] [t:THR −]', '[w/s]'], ['Steer', '[mouse]', 'Left thumb'], ['Hard turn', 'Hold [a/d]', 'Left thumb sideways'], ['Nose up and down', '[↑/↓]', 'Thumb down to climb'], ['Whole roll', 'Tap [a] or [d] twice, quickly', 'Flick the thumb sideways twice', 'Flick [mouse:L] sideways twice'], ['Land', 'Head for a runway and hold [s]: it helps you', 'Head for a runway and hold [t:THR −]: it helps you'], ['Rudder', '[q/e]', ''], ['Brakes on the ground', '[space]', '[t:BRAKE]'], ['Look around', 'Hold [right mouse]', 'Drag on the right side', '[right mouse]'],
    ['Mouse steering on, off', '[t]', '', ''], ['Smoke (stunt plane)', '[x]', '[t:SMOKE]'], ['Camera', '[v]', '[t:CAM]'], ['Get out (twice high up)', '[f]', '[t:EXIT]'],
  ]],
  ['Armed jet and helicopter', 'plane', [
    ['Guns (they get hot)', '[left click]', '[t:FIRE]'], ['Missile, when it says LOCKED', '[x], in the jet also [space]', '[t:MISSILE]', '[q]'], ['Rocket of the helicopter', '[x]', '[t:ROCKET]', '[q]'], ['Flares, when a missile comes', '[r]', '[t:FLARES]'], ['Shake a missile off', 'Hold [a/d]: a long, hard turn', 'Left thumb sideways, all the way'], ['Keep your eyes on the enemy', 'Hold [right mouse]', 'Drag on the right side', '[right mouse]'], ['One is behind you', 'Hard turn, or brake with [s]', 'Hard turn, or brake with [t:THR −]'],
  ]],
  ['Parachute', 'chute', [['Open it', '[space]', '[t:OPEN]'], ['Steer', '[a/d]', 'Left thumb'], ['Slow down before landing', '[s]', 'Thumb down']]],
  ['Anywhere', 'foot', [['Say yes to a call or an offer', '[y]', 'Tap the sign', '[n]'], ['Map', '[m]', '[t:MAP]'], ['Jobs: choose one and see the way', '[j]', '[t:JOBS]'], ['Phone: next toy, dares, rivals, your cars', '[n]', '[t:PHONE]'], ['Cheats', '[k] or [`]', '[t:MENU], then CHEATS'], ['Full screen', '[l]', '', ''], ['Pause', '[esc]', '[t:MENU]']]],
];
const CREDITS = `<p><b>HEATWAVE — Port Solana</b><br>A game by <b>Syed Usman Ahmed</b></p>
<p>It is built with three.js, Rapier physics and postprocessing. Every sound and all the radio music are synthesised live.</p>
<h3>3D assets</h3><p>People and motion capture: <b>Microsoft Rocketbox Avatar Library</b> (MIT licence).<br>Skies, textures, street furniture and the pistol: <b>Poly Haven</b> (CC0).<br>Prototype X: <b>Car Concept</b> by Eric Chadwick, Darmstadt Graphics Group GmbH, from the Khronos glTF Sample Assets, licensed CC BY 4.0 (creativecommons.org/licenses/by/4.0); adapted (compressed, repainted) for this game.<br>Water normals: three.js examples (MIT licence).<br>Fonts: <b>Inter</b> and <b>Anton</b> (SIL Open Font Licence 1.1).</p>
<h3>Code libraries</h3><p><b>three.js</b> (MIT licence) · <b>Rapier</b> physics by Dimforge (Apache 2.0) · <b>postprocessing</b> by Raoul van Rüschen (zlib licence) · <b>N8AO</b> ambient occlusion by N8python · <b>meshoptimizer</b> decoder by Arseny Kapoulkine (MIT licence).<br>Full licence notices: THIRD_PARTY_NOTICES.txt next to this game.</p>
<h3>World</h3><p>The island, its buildings, roads, palms, traffic and people are generated by the game.</p>`;

// ---------------------------------------------------------------- moving through a menu with arrows, stick or d-pad
const FOCUS = 'button,input,select,textarea,[tabindex="0"]';
export function moveFocus(root, dir) {
  const all = [...root.querySelectorAll(FOCUS)].filter((e) => !e.disabled && e.tabIndex >= 0 && e.offsetParent !== null), cur = all.includes(document.activeElement) ? document.activeElement : null; if (!all.length) return;
  if (!cur) return (all.find((e) => e.matches('.play,.on')) || all[0]).focus(); const a = cur.getBoundingClientRect(), ax = (a.left + a.right) / 2, ay = (a.top + a.bottom) / 2, V = dir === 'up' || dir === 'down', s = dir === 'up' || dir === 'left' ? -1 : 1; let best = null, bd = 1e9;
  for (const e of all) { if (e === cur) continue; const b = e.getBoundingClientRect(), d = s * (V ? (b.top + b.bottom) / 2 - ay : (b.left + b.right) / 2 - ax); if (d < 4) continue; const off = V ? Math.max(0, b.left - a.right, a.left - b.right) : Math.max(0, b.top - a.bottom, a.top - b.bottom), c = d + off * (V ? 2.2 : 6) + (V ? Math.abs((b.left + b.right) / 2 - ax) * 0.08 : 0); if (!V && off > 4) continue; if (c < bd) { bd = c; best = e; } }
  if (best) { best.focus(); best.scrollIntoView({ block: 'nearest' }); }
}

export class Screens {
  constructor(hud) {
    this.hud = hud; const g = (this.g = hud.g), p = (this.pauseEl = document.createElement('div')); p.className = 'hud-pause'; p.setAttribute('role', 'dialog'); p.setAttribute('aria-label', 'Pause menu');
    p.innerHTML = '<div class="wrap"><div class="pm-head"><h1>PAUSED</h1><div class="pm-now"></div></div><div class="hud-tabs"><button data-t="resume">RESUME</button><button data-t="map">MAP</button><button data-t="settings">SETTINGS</button><button data-t="controls">CONTROLS</button><button data-t="credits">CREDITS</button></div><div class="hud-panel"></div></div><div class="pm-foot"></div>';
    document.body.appendChild(p); this.panel = p.querySelector('.hud-panel'); this.tabs = p.querySelector('.hud-tabs'); this.foot = p.querySelector('.pm-foot'); this.now = p.querySelector('.pm-now');
    this.tabs.addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; const t = b.dataset.t; if (t === 'resume') return this.leave(); if (t === 'map') { this.leave(); return g.hud.toggleMap(true); } if (/settings|controls|credits/.test(t) || (HWX.tabs && HWX.tabs[t])) g.hud.showTab(t); });
    p.addEventListener('keydown', (e) => this.keys(e, p));
    // after a click beside the buttons nothing has the focus: Escape and the arrows must still work in the open menu
    addEventListener('keydown', (e) => { const r = this.open ? p : g.hud && g.hud.titleEl, f = document.activeElement; if (r && (!f || f === document.body) && !document.querySelector('.sv-win')) this.keys(e, r); });
    this.panel.addEventListener('click', (e) => this.click(e)); this.panel.addEventListener('input', (e) => { const r = e.target.closest('[data-s]'); if (r && e.target.type === 'range') this.change(r.dataset.s, +e.target.value, r); }); this.fingers();
  }
  // Sliders under a finger: the browser's own ones moved when somebody only wanted to scroll, and on an iPhone one has to hit the little knob. Here a drag sideways anywhere on the line
  // moves the value along with the finger, a tap jumps there, and a drag up or down scrolls the page (.touch .pm-s in hud-style.js).
  fingers() {
    let d = null; const set = (v) => { const i = d.i; v = clamp(Math.round((v - +i.min) / +i.step) * +i.step + +i.min, +i.min, +i.max); if (v !== +i.value) { i.value = v; this.change(d.r.dataset.s, +i.value, d.r); } };
    this.panel.addEventListener('pointerdown', (e) => { const s = e.pointerType === 'touch' && e.target.closest('.pm-s'); if (!s) return; const i = s.querySelector('input'), b = i.getBoundingClientRect(); d = { id: e.pointerId, i, r: s.closest('[data-s]'), x: e.clientX, v: +i.value, b, on: false, el: s }; });
    this.panel.addEventListener('pointermove', (e) => { if (!d || e.pointerId !== d.id) return; const dx = e.clientX - d.x; if (!d.on && Math.abs(dx) < 6) return; if (!d.on) { d.on = true; d.x = e.clientX; try { d.el.setPointerCapture(d.id); } catch {} return; } set(d.v + (dx / d.b.width) * (d.i.max - d.i.min)); });
    const end = (e) => { if (!d || e.pointerId !== d.id) return; if (!d.on && e.type === 'pointerup' && e.clientX > d.b.left - 12 && e.clientX < d.b.right + 12) set(+d.i.min + ((e.clientX - d.b.left) / d.b.width) * (d.i.max - d.i.min)); d = null; }; this.panel.addEventListener('pointerup', end); this.panel.addEventListener('pointercancel', end);
  }
  get open() { return this.pauseEl.style.display === 'block'; }
  leave() { if (this.over) this.closeOver(); else this.g.pause(false); }

  // ---------------- pause ----------------
  pause(on) {
    const g = this.g, I = g.input; this.hud.root.style.visibility = this.hud.prompts.style.visibility = on ? 'hidden' : ''; this.pauseEl.style.display = on ? 'block' : 'none'; this.over = false; this.pauseEl.classList.remove('over'); if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur(); if (!on) { I.resync(); return; }
    I.unlock(true); this.pauseEl.scrollTop = 0; this.pauseEl.querySelector('h1').textContent = 'PAUSED'; this.tabs.firstChild.textContent = 'RESUME'; this.tabs.children[1].style.display = ''; const M = g.missions, h = g.sky.hour;
    this.now.innerHTML = `<b>$${Math.round(g.player.money).toLocaleString('en-US')}</b><div><span>${M.done.length} of ${M.defs.length} missions · </span>${String(Math.floor(h)).padStart(2, '0')}:${String(Math.floor((h % 1) * 60)).padStart(2, '0')}</div>`;
    g.hud.showTab(this.last || 'settings'); if (I.device !== 'touch') this.tabs.firstChild.focus({ preventScroll: true });
  }
  // the same menu over the title screen
  openOver(t) { this.over = true; this.pauseEl.classList.add('over'); this.pauseEl.style.display = 'block'; this.pauseEl.querySelector('h1').textContent = { settings: 'SETTINGS', controls: 'CONTROLS', credits: 'CREDITS' }[t]; this.tabs.firstChild.textContent = 'BACK'; this.tabs.children[1].style.display = 'none'; this.now.textContent = ''; this.g.hud.showTab(t); this.tabs.firstChild.focus({ preventScroll: true }); }
  closeOver() { this.over = false; this.pauseEl.style.display = 'none'; this.pauseEl.classList.remove('over'); const b = this.g.hud.titleEl && this.g.hud.titleEl.querySelector('.play'); if (b) b.focus(); }
  tab(t) {
    const own = HWX.tabs && HWX.tabs[t]; if (!own && !/settings|controls|credits/.test(t)) return; this.last = t; for (const b of this.tabs.children) b.classList.toggle('on', b.dataset.t === t); if (this.over) this.pauseEl.querySelector('h1').textContent = t.toUpperCase();
    if (t === 'settings') this.settings(); else if (t === 'controls') this.controls(this.g.input.device); else if (own) own(this.panel, this.g); else this.panel.innerHTML = CREDITS; this.footer();
  }
  footer() {
    const d = this.g.input.device, k = (t, s) => `<span>${t} ${s}</span>`; if (d === 'touch') return;
    this.foot.innerHTML = d === 'pad' ? k(glyph('enter', 'menu', 'pad'), 'choose') + k('<i class="gk pd">◀▶</i>', 'change') + k('<i class="gk pt">LB</i><i class="gk pt">RB</i>'.replace(/LB|RB/g, (x) => (this.g.input.pad.name === 'ps' ? { LB: 'L1', RB: 'R1' } : { LB: 'LB', RB: 'RB' })[x]), 'next page') + k(glyph('esc', 'menu', 'pad'), 'back') : k('<i class="gk">↑</i><i class="gk">↓</i>', 'choose') + k('<i class="gk">←</i><i class="gk">→</i>', 'change') + k('<i class="gk">Esc</i>', this.over ? 'back' : 'back to the game');
  }

  // ---------------- settings ----------------
  value(k) { const g = this.g; return k === 'full' ? HWX.window.on() : k === 'quality' ? phoneName(this.q || g.settings.quality || 'auto') : k === 'camShake' ? g.settings.camShake ?? 1 : k === 'flyMouse' ? g.settings.flyMouse !== false : g.settings[k]; }
  settings() {
    const row = ([k, label, o, note]) => {
      if (k === 'quality' && hwLean()) o = PHONE_PICTURE;
      const lb = `<span class="lb">${label}${note ? `<small>${note}</small>` : ''}${k === 'quality' && HWX.tune ? `<small data-live>${this.now3d()}</small>` : ''}${k === 'quality' && HWX.tune && HWX.tune.slowChip ? `<small><b>The browser runs the game on this Mac's slow graphics chip.</b> If your Mac also has a Radeon chip: quit the browser completely (Cmd Q), open the Terminal app, paste this line and press Return. The line above then names the Radeon.<br><code>${HWX.tune.slowChip}</code></small><button class="pm-b" data-do="chip">Copy the line</button>` : ''}${k === 'quality' && hwLean() && hwPlain() ? '<button class="pm-b" data-do="best">Start again with the best picture</button>' : ''}</span>`; if (k[0] === '#') return `<div class="pm-r"><span class="lb">${label}</span><button class="pm-b" data-do="${k.slice(1)}">Show again</button></div>`; const v = this.value(k);
      if (typeof o[0] === 'number') return `<div class="pm-r" data-s="${k}">${lb}<span class="pm-s"><input type="range" min="${o[0]}" max="${o[1]}" step="${o[2]}" value="${v}" aria-label="${label}" style="--f:${fill(o, v)}"><output>${o[3](+v)}</output></span></div>`;
      const c = o.find((x) => x[0] === v || String(x[0]) === String(v)) || o[0]; return `<div class="pm-r" data-s="${k}">${lb}<span class="pm-o" tabindex="0" role="group" aria-label="${label}: ${c[1]}"><button data-d="-1" tabindex="-1" aria-label="Previous">◀</button><span>${c[1]}</span><button data-d="1" tabindex="-1" aria-label="Next">▶</button></span></div>`;
    };
    const touch = this.g.input.device === 'touch', THUMB = { 'Mouse, keys and touch': 'Touch', 'Without Shift you': 'A small push makes you' }, G = SETTINGS.filter(([n]) => !(touch && n === 'Controller' && !this.g.input.pad.on)).map(([n, r]) => `<div class="pm-g"><h3>${(touch && THUMB[n]) || n}</h3>${r.filter(([k]) => !(touch && /rawMouse|flyMouse|aimTap/.test(k)) && (touch || k !== 'aimHelp') && !(k === 'full' && !(HWX.window && HWX.window.can()))).map(([k, l, o, t]) => row([k, (touch && THUMB[l]) || l, o, touch && k === 'full' ? '' : t])).join('')}</div>`), half = Math.ceil(G.length / 2);
    this.panel.innerHTML = `<div class="pm-cols"><div>${G.slice(0, half).join('')}</div><div>${G.slice(half).join('')}</div></div>`;
  }
  now3d() { return 'Now: ' + HWX.tune.words(); } // what the graphics tuner is doing at the moment (core/autotune.js)
  def(k) { for (const [, r] of SETTINGS) for (const x of r) if (x[0] === k) return k === 'quality' && hwLean() ? [k, x[1], PHONE_PICTURE, x[3]] : x; return null; }
  click(e) {
    const a = e.target.closest('[data-do]'), d = e.target.closest('button[data-dev]'); /* (body carries data-dev too: without "button" every click in the settings opened the controls page) */ if (d) return this.controls(d.dataset.dev); if (a) { if (a.dataset.do === 'chip') { const t = HWX.tune.slowChip; navigator.clipboard?.writeText(t).then(() => { a.textContent = 'Copied'; }, () => { a.textContent = 'Please copy it by hand'; }); return; } if (a.dataset.do === 'best') { this.g.settings.quality = 'auto'; this.g.persist(); hwRichAgain(); a.textContent = 'Starting…'; setTimeout(() => location.reload(), 600); return; } if (a.dataset.do === 'hints' && HWX.hints) { HWX.hints.reset(); a.textContent = 'Done'; } return; }
    const o = e.target.closest('.pm-o'); if (!o) return; const b = e.target.closest('[data-d]'); this.step(o.closest('[data-s]'), b ? +b.dataset.d : 1); o.focus();
  }
  // one step left or right on a row
  step(r, d) {
    if (!r) return; const k = r.dataset.s, [, , o] = this.def(k), v = this.value(k); if (typeof o[0] === 'number') { const n = clamp(+v + d * o[2] * (o[2] < 1 ? 1 : 1), o[0], o[1]); r.querySelector('input').value = n; return this.change(k, +n.toFixed(3), r); }
    let i = o.findIndex((x) => x[0] === v || String(x[0]) === String(v)); i = (Math.max(0, i) + d + o.length) % o.length; this.change(k, o[i][0], r);
  }
  change(k, v, r) {
    const g = this.g, s = g.settings, [, label, o] = this.def(k); if (k === 'full') return HWX.window.set(v); if (k === 'quality') { this.q = v; clearTimeout(this.qT); this.qT = setTimeout(() => { s.quality = this.q; this.q = null; g.applySettings(); }, 900); } else { s[k] = v; g.applySettings(); } this.hud.applyUI();
    if (typeof o[0] === 'number') { r.querySelector('output').textContent = o[3](+v); r.querySelector('input').style.setProperty('--f', fill(o, v)); } else { const n = o.find((x) => x[0] === v)[1], c = r.querySelector('.pm-o'); c.children[1].textContent = n; c.setAttribute('aria-label', `${label}: ${n}`); }
    if (k === 'avatar' && this.marks) this.marks();
  }

  // ---------------- controls ----------------
  controls(dev) {
    const row = ([t, keys, touch, pad], ctx) => { let c = dev === 'touch' ? touch : dev === 'pad' ? pad ?? keys : keys; if (!c) return ''; c = dev === 'pad' ? c.replace(' or arrow keys', '').replace('[mouse:L]', '[wasd]').replace('[R3]', '<i class="gk pt">R3</i>') : c; return `<div><span>${t}</span><span>${say(c, ctx, dev)}</span></div>`; };
    this.panel.innerHTML = `<div class="pm-dev">${[['keys', 'Keyboard and mouse'], ['pad', 'Controller'], ['touch', 'Touch']].map(([d, n]) => `<button data-dev="${d}" class="${d === dev ? 'on' : ''}">${n}</button>`).join('')}</div><div class="pm-keys">${CONTROLS.map(([n, ctx, r]) => { const h = r.map((x) => row(x, ctx)).join(''); return h ? `<section><h3>${n}</h3>${h}</section>` : ''; }).join('')}</div>`;
  }

  // ---------------- keys and controller ----------------
  keys(e, root) {
    const k = e.key, f = document.activeElement, r = f && f.closest('[data-s]'), side = k === 'ArrowLeft' || k === 'ArrowRight', txt = f && f.matches('textarea,input:not([type=range])'); if (e.target.closest('.sv-win') || txt) return;
    if (k === 'Escape' && this.over) { e.stopPropagation(); this.g.input.pressed.delete('escape'); return this.closeOver(); }
    if (side && r) { e.preventDefault(); return this.step(r, k === 'ArrowLeft' ? -1 : 1); } if ((k === 'Enter' || k === ' ') && f && f.classList.contains('pm-o')) { e.preventDefault(); return this.step(r, 1); }
    if (/^Arrow/.test(k)) { e.preventDefault(); moveFocus(root, k.slice(5).toLowerCase()); }
  }
  tick(dt) {
    if (this.open && HWX.tune && (this.liveT = (this.liveT || 0) - dt) <= 0) { this.liveT = 0.4; const e = this.panel.querySelector('[data-live]'), t = e && this.now3d(); if (e && e.textContent !== t) e.textContent = t; }
    const g = this.g, nav = g.input.pad.nav; if (!nav.length) return; const T = g.state === 'title' && g.hud.titleEl, root = document.querySelector('.sv-win') || (this.open ? this.pauseEl : T); if (!root) return;
    for (const n of [...nav]) {
      const f = document.activeElement, r = f && f.closest && f.closest('[data-s]');
      if (n === 'start') { if (this.open) return this.leave(); if (T) return g.start(); } else if (n === 'back') { if (root.className === 'sv-win' && HWX.saves && HWX.saves.ui) HWX.saves.ui.close(); else if (this.open) return this.leave(); }
      else if ((n === 'left' || n === 'right') && r) this.step(r, n === 'left' ? -1 : 1); else if (/^(up|down|left|right)$/.test(n)) moveFocus(root, n);
      else if (n === 'ok') { if (f && f.classList.contains('pm-o')) this.step(r, 1); else if (f && root.contains(f) && f.click) f.click(); else moveFocus(root, 'down'); }
      else if ((n === 'tabl' || n === 'tabr') && this.open) { const l = [...this.tabs.children].filter((b) => b.dataset.t !== 'resume' && b.dataset.t !== 'map'), i = l.findIndex((b) => b.classList.contains('on')); l[(i + (n === 'tabr' ? 1 : -1) + l.length) % l.length].click(); }
    }
    nav.length = 0;
  }
  device() { if (this.open) { this.footer(); if (this.last === 'controls' && this.tabs.querySelector('[data-t=controls].on')) this.controls(this.g.input.device); } this.hint(); }

  // ---------------- title ----------------
  title() {
    if (this.g.state === 'play') return; const g = this.g, s = g.settings, L = document.getElementById('loading'); if (L) { L.style.opacity = 0; setTimeout(() => L.remove(), 900); } const t = (this.hud.titleEl = document.createElement('div')); t.className = 'ttl';
    t.innerHTML = '<div class="box"><div class="logo">HEATWAVE</div><div class="sub">PORT SOLANA</div><div class="chars" role="group" aria-label="Who you play"><button data-a="Male_Adult_04">Dario</button><button data-a="Female_Adult_12">Maya</button></div><button class="play">PLAY</button><div class="lnk"><button data-o="settings">Settings</button><button data-o="controls">Controls</button><button data-o="credits">Credits</button></div><div class="hint"></div></div>';
    document.body.appendChild(t); const who = t.querySelectorAll('.chars button'); this.marks = () => who.forEach((b) => { const on = b.dataset.a === s.avatar; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); }); this.marks();
    who.forEach((b) => b.addEventListener('click', () => { s.avatar = b.dataset.a; this.marks(); g.player.setAvatar(s.avatar); g.persist(); })); t.querySelector('.play').addEventListener('click', () => g.start());
    t.querySelectorAll('[data-o]').forEach((b) => b.addEventListener('click', () => this.openOver(b.dataset.o))); t.addEventListener('keydown', (e) => this.keys(e, t)); this.hint(); t.querySelector('.play').focus({ preventScroll: true });
  }
  hint() { const t = this.hud.titleEl && this.hud.titleEl.querySelector('.hint'); if (!t) return; const d = this.g.input.device; t.textContent = d === 'touch' ? 'Turn your phone sideways to play.' : 'Play with keyboard and mouse or with a controller. The game shows you the keys as you go.'; }
  endTitle() { if (this.open) this.closeOver(); if (this.hud.titleEl) { this.hud.titleEl.remove(); this.hud.titleEl = null; } if (document.activeElement) document.activeElement.blur(); const L = document.getElementById('loading'); if (L) L.remove(); }
}
// a phone has two kinds of picture; how sharp and how full it is, is measured while playing
const PHONE_PICTURE = [['auto', 'Auto'], ['low', 'Light'], ['ultra', 'Best']], phoneName = (q) => (!hwLean() || q === 'low' || q === 'auto' ? q : 'ultra');
const fill = (o, v) => ((100 * (v - o[0])) / (o[1] - o[0])).toFixed(1) + '%';
