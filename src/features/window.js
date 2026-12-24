// Full screen: a button on the title, a row in the settings and the L key. Browsers allow it only straight after a click or a key, so a wish that is
// remembered (this device only) is carried out at the next PLAY or RESUME. The game's Escape menu keeps working in full screen where the browser lets us
// have that key (Chrome, Edge); elsewhere Escape leaves full screen and pauses, and RESUME goes back in.
import { HWX } from '../core/hooks.js';
import { keyName } from '../core/input.js';

const D = document, root = D.documentElement, KEY = 'hwFull';
const can = () => !!(D.fullscreenEnabled || D.webkitFullscreenEnabled) && !!(root.requestFullscreen || root.webkitRequestFullscreen);
const on = () => !!(D.fullscreenElement || D.webkitFullscreenElement);
export const isApp = () => ['standalone', 'fullscreen', 'minimal-ui'].some((m) => matchMedia(`(display-mode: ${m})`).matches && !on()) || navigator.standalone === true;
const finger = matchMedia('(pointer: coarse)').matches && !matchMedia('(any-pointer: fine)').matches;
const get = () => { try { return localStorage.getItem(KEY); } catch { return null; } }, put = (v) => { try { localStorage.setItem(KEY, v); } catch {} };
let left = false; // we asked to leave ourselves

const W = HWX.window = {
  can, on, key: 'l',
  // phones and the installed app start in full screen unless somebody said no
  wish() { const v = get(); return v === null ? finger || isApp() : v === '1'; },
  async enter() {
    if (!can() || on()) return on(); const g = W.g, still = g && g.state === 'play'; if (still) g.holdT = performance.now() + 1100; // the world waits until the window has its new size
    try { await (root.requestFullscreen ? root.requestFullscreen({ navigationUI: 'hide' }) : root.webkitRequestFullscreen()); } catch { if (g) g.holdT = 0; return false; }
    try { await navigator.keyboard.lock(['Escape']); } catch {} // else Escape would leave full screen instead of opening the menu
    if (finger) { try { await screen.orientation.lock('landscape'); } catch {} }
    return true;
  },
  leave() { if (!on()) return; left = true; try { navigator.keyboard.unlock(); } catch {} const p = (D.exitFullscreen || D.webkitExitFullscreen).call(D); if (p && p.catch) p.catch(() => {}); },
  set(v) { put(v ? '1' : '0'); if (v) W.enter(); else W.leave(); },
  toggle() { W.set(!on()); },
};

// the words on the button and in the settings follow what really happens (F11 and the browser's own ways out count too)
function show() {
  const v = on(); for (const b of D.querySelectorAll('[data-full]')) b.textContent = v ? 'Leave full screen' : 'Full screen';
  const r = D.querySelector('.pm-r[data-s="full"] .pm-o'); if (r) { r.children[1].textContent = v ? 'On' : 'Off'; r.setAttribute('aria-label', 'Full screen: ' + (v ? 'On' : 'Off')); }
}
function changed() {
  if (!on() && !left && navigator.keyboard && navigator.keyboard.lock) put('0'); // held Escape down to get out: do not push them back in at the next click
  left = false; show(); const g = W.g; if (g && g.holdT > performance.now()) g.holdT = performance.now() + 220;
}
for (const n of ['fullscreenchange', 'webkitfullscreenchange']) D.addEventListener(n, changed);
addEventListener('keydown', (e) => {
  if (keyName(e) !== W.key || e.repeat || e.metaKey || e.ctrlKey || e.altKey || !can()) return; const t = e.target;
  if (t && t.closest && t.closest('input,select,textarea')) return; W.toggle();
});

HWX.boot.push((g) => {
  W.g = g; if (!can()) return;
  const T0 = g.hud.showTitle.bind(g.hud);
  g.hud.showTitle = function () {
    const r = T0.apply(null, arguments), l = this.titleEl && this.titleEl.querySelector('.lnk'); if (!l || l.querySelector('[data-full]')) return r;
    const b = D.createElement('button'); b.dataset.full = ''; b.addEventListener('click', () => W.toggle()); l.prepend(b); show(); return r;
  };
  // PLAY and RESUME are clicks: the moment to go (back) in
  // (the mouse first: going into full screen uses the click up)
  const s0 = g.start.bind(g); g.start = (...a) => { const r = s0(...a); if (W.wish()) W.enter(); return r; };
  const p0 = g.pause.bind(g); g.pause = (v, ...a) => { const r = p0(v, ...a); if (!v && W.wish() && !on() && navigator.userActivation && navigator.userActivation.isActive) W.enter(); return r; };
});
