// Key and button symbols for hints and prompts. The same sentence shows key caps, controller buttons or touch button names,
// depending on what the player used last.
//   say('Hold [shift] to run')                 our own texts: names in [ ]
//   translate('Press <b>F</b> to fly it')      texts of other modules, written for the keyboard: <b>F</b> becomes the right symbol
import { HWX } from '../core/hooks.js';
import { BUTTON, NAMES } from '../core/gamepad.js';

// what the player is doing, for controls: foot, swim, car, boat, heli, plane, chute
export function situation(g = HWX.g) {
  const p = g && g.player; if (!p) return 'foot';
  if (HWX.chute && HWX.chute.S && HWX.chute.S.on) return 'chute';
  if (p.state === 'ride') return 'ride'; // in the funfair (features/west/rides.js)
  if (p.state === 'car') return 'car'; if (p.state === 'swim') return 'swim';
  if (p.state === 'craft' && p.craft) return p.craft.isPlane ? 'plane' : p.craft.isBoat ? 'boat' : 'heli';
  return 'foot';
}
const mouseSvg = (l, r, w) => `<svg viewBox="0 0 16 22"><path d="M8 1a6.4 6.4 0 0 1 6.4 6.4v7.2a6.4 6.4 0 0 1-12.8 0V7.4A6.4 6.4 0 0 1 8 1z" fill="none" stroke="currentColor" stroke-width="1.8"/>${l ? '<path d="M7.4 2.4v6.4H2.7V7.4a5 5 0 0 1 4.7-5z" fill="currentColor"/>' : ''}${r ? '<path d="M8.6 2.4v6.4h4.7V7.4a5 5 0 0 0-4.7-5z" fill="currentColor"/>' : ''}${w ? '<rect x="7" y="4.6" width="2" height="5" rx="1" fill="currentColor"/>' : ''}</svg>`;
const cap = (t, c = '') => `<i class="gk${c}">${t}</i>`;
const MOUSE = { mouse: [0, 0, 0], 'left click': [1, 0, 0], 'right click': [0, 1, 0], 'right mouse': [0, 1, 0], scroll: [0, 0, 1], click: [1, 0, 0] };
const WIDE = { space: 'Space', shift: 'Shift', ctrl: 'Ctrl', control: 'Ctrl', alt: 'Alt', esc: 'Esc', tab: 'Tab', enter: 'Enter' };

function padGlyph(k, ctx) {
  const b = (BUTTON[ctx] && BUTTON[ctx][k]) ?? BUTTON.any[k]; if (b === undefined) return null;
  const N = NAMES[HWX.g.input.pad.name] || NAMES.xbox;
  if (b === 'L' || b === 'R') return cap(b, ' ps'); if (b === 'LR') return cap('◀▶', ' pd'); if (b === 'T') return cap(N[7], ' pt') + cap(N[6], ' pt'); if (b === 'B') return cap(N[4], ' pt') + cap(N[5], ' pt');
  return cap(N[b], b < 4 ? ' pb pb' + b : b >= 12 ? ' pd' : ' pt');
}
// one symbol; k is a key name in lower case ('f', 'space', 'w/s', 'right click', 'wasd')
export function glyph(k, ctx = situation(), dev = HWX.g.input.device) {
  const inp = HWX.g.input; k = k.toLowerCase();
  if (dev === 'pad') { const p = padGlyph(k, ctx); if (p) return p; }
  if (k === 'wasd') return ['w', 'a', 's', 'd'].map((x) => cap(inp.cap(x))).join('');
  if (MOUSE[k]) return cap(mouseSvg(...MOUSE[k]), ' gm');
  if (k.includes('/') && k.length === 3) return k.split('/').map((x) => cap(inp.cap(x))).join('');
  return cap(WIDE[k] || inp.cap(k));
}
export const say = (text, ctx, dev) => text.replace(/\[([^\]]+)\]/g, (m, k) => (k.startsWith('t:') ? cap(k.slice(2), ' tk') : glyph(k, ctx, dev)));

const KEY = /^(?:[A-Z]|[A-Z]\/[A-Z]|[↑↓←→]|↑\/↓|↓\/↑|Space|Shift|Ctrl|Alt|Esc|Tab|Enter|mouse|right mouse|left click|right click|arrow keys)$/;
const TOUCH = /^(?:CAR|BOAT|EXIT|GET IN|RIDE|OPEN|SMOKE|SIREN|UP|DOWN|FIRE|AIM|WEAPON|RELOAD|SPRINT|JUMP|MISSILE|ROCKET|FLARES|BRAKE|DIVE|MENU|MAP|JOBS|PHONE|RADIO|CAM|HORN|NITRO|SHOP|THR [−+])$/;
// the button that does on a phone what the key does, for texts that only know the key; undefined: there is none
const word = () => { const w = HWX.g.touch && HWX.g.touch.word; return !/foot|swim|chute/.test(situation()) ? 'EXIT' : w && w !== 'EXIT' ? w : 'GET IN'; }; // on the button for getting in and out (touch.js)
function button(k, ctx) {
  const on = { e: word(), f: word(), enter: word(), m: 'MAP', tab: 'MAP', j: 'JOBS', n: 'PHONE', k: 'MENU', esc: 'MENU', p: 'MENU', v: 'CAM', h: 'HORN', r: ctx === 'car' ? 'RADIO' : ctx === 'plane' || ctx === 'heli' ? 'FLARES' : 'RELOAD', q: 'WEAPON', c: 'DIVE', 'left click': 'FIRE', 'right click': 'AIM', shift: ctx === 'car' || ctx === 'boat' ? 'NITRO' : undefined };
  return k === 'space' ? { foot: 'JUMP', swim: 'UP', car: 'DRIFT', heli: 'UP', plane: 'BRAKE', chute: 'OPEN' }[ctx] : on[k];
}
export function translate(html) {
  if (!html.includes('<b>')) return html; const ctx = situation(), thumb = HWX.g.input.device === 'touch';
  return html.replace(/<b>([^<]+)<\/b>/g, (m, t) => {
    if (KEY.test(t)) { const b = thumb && button(t.toLowerCase(), ctx); return b ? cap(b, ' tk') : glyph(t.replace('↓/↑', '↑/↓'), ctx); }
    return TOUCH.test(t) ? cap(t === 'CAR' || t === 'BOAT' ? word() : t, ' tk') : m;
  });
}
// the last line of an open list for the controller (keys and touch have their own words); '' with other devices
export const padLine = (use = true) => (HWX.g.input.device === 'pad' ? `${use ? glyph('enter', 'menu') + ' choose ' : ''}${glyph('esc', 'menu')} close` : '');
export const GLYPH_CSS = `
.gk{display:inline-flex;align-items:center;justify-content:center;min-width:1.62em;height:1.62em;padding:0 .4em;margin:0 .14em;border-radius:.36em;background:#fff;color:#171022;font:800 .84em/1 Inter,system-ui,sans-serif;letter-spacing:0;text-shadow:none;vertical-align:-.36em;box-shadow:0 .13em 0 rgba(255,255,255,.42);white-space:nowrap;box-sizing:border-box}
.gk+.gk{margin-left:0}
.gk.gm{background:none;color:#fff;box-shadow:none;padding:0 .1em;min-width:1.3em}.gk.gm svg{width:1.22em;height:1.68em;filter:drop-shadow(0 1px 1px rgba(0,0,0,.8))}
.gk.pb{border-radius:50%;padding:0;width:1.72em;height:1.72em;background:#1a1426;color:#fff;box-shadow:inset 0 0 0 .14em currentColor;font-size:.86em}
.gk.pb0{color:#8fe08a}.gk.pb1{color:#ff8a80}.gk.pb2{color:#8ab8ff}.gk.pb3{color:#ffd76a}
.gk.pt{background:#f1eef6}.gk.pd{background:#f1eef6;letter-spacing:-.08em}
.gk.ps{border-radius:50%;padding:0;width:1.8em;height:1.8em;background:#f1eef6;box-shadow:0 0 0 .16em rgba(255,255,255,.35)}
.gk.tk{background:rgba(255,255,255,.18);color:#fff;box-shadow:inset 0 0 0 1px rgba(255,255,255,.6);border-radius:1em;padding:0 .7em;font-size:.78em}
`;
