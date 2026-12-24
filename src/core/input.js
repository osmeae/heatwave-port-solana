// Keyboard, mouse, trackpad, touch and controller, merged into one state the game reads each frame.
// Keys are named by their PLACE on the keyboard (US names: 'w', 'e', '1', 'space', 'shift'), so W A S D works on every keyboard layout.
//   input.down('w')  is it held        input.hit('e')  was it pressed since the last frame       input.axis()  walking / steering, -1..1, analog with a stick
//   input.pedal('gas' | 'brake')  0..1, analog with triggers and touch pedals                    input.device  'keys' | 'pad' | 'touch': what was used last
import { HWX } from './hooks.js';
import { clamp } from './utils.js';
import { Pad } from './gamepad.js';

export const MAC = /Mac/.test(navigator.platform || navigator.userAgent);
const NAMED = {
  Space: ' ', Enter: 'enter', NumpadEnter: 'enter', Escape: 'escape', Tab: 'tab', Backspace: 'backspace', Delete: 'delete', ShiftLeft: 'shift', ShiftRight: 'shift', AltLeft: 'alt', AltRight: 'alt',
  ControlLeft: 'control', ControlRight: 'control', MetaLeft: 'meta', MetaRight: 'meta', OSLeft: 'meta', OSRight: 'meta', Minus: '-', NumpadSubtract: '-', Equal: '=', NumpadAdd: '=', Comma: ',', Period: '.', Slash: '/',
};
export function keyName(e) {
  const c = e.code || '';
  if (/^Key[A-Z]$/.test(c)) return c[3].toLowerCase();
  if (/^(Digit|Numpad)\d$/.test(c)) return c[c.length - 1];
  if (/^Arrow/.test(c)) return c.toLowerCase();
  return NAMED[c] || String(e.key || '').toLowerCase();
}
const MOVE = new Set(['w', 'a', 's', 'd', ' ', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright']);
const BROWSER = new Set([...MOVE, 'tab', 'alt', 'backspace', '/', "'"]); // keys the browser would use for itself (scroll, focus, search, its menu)
const SCROLLS = '.scroll,.hud-pause,.hud-map,.hwi-menu,.hww-shop,.hwm-jobs,.hwl-ph,.sv-win';

export class Input {
  constructor(el) {
    this.el = el; this.keys = new Set(); this.pressed = new Set(); this.held = new Map(); // held: real keys that are down right now, code -> name
    this.mouse = { dx: 0, dy: 0, left: false, right: false, leftPressed: false, rightPressed: false, wheel: 0 };
    this.touch = { active: false, mx: 0, my: 0, lx: 0, ly: 0, gas: 0, brake: 0, buttons: new Set(), pressed: new Set() };
    this.sens = 1; this.invertY = false; this.raw = true; this.locked = false; this.device = 'keys'; this.changed = []; this.pad = new Pad(this); this.caps = null;
    this.wh = { t: 0, sum: 0, n: 0, peak: 0 }; this.touchT = -1e9; this.lockT = -1e9; this.lostT = -1e9; this.fails = 0; this.jiggle = 0;
    this.inMenu = () => false;  // set by the HUD: a menu is open, the keys belong to it
    this.wantLock = () => false; // set by the HUD: the game would like to have the mouse now
    addEventListener('keydown', (e) => this.keyDown(e)); addEventListener('keyup', (e) => this.keyUp(e));
    addEventListener('blur', () => this.release()); addEventListener('pagehide', () => this.release()); document.addEventListener('visibilitychange', () => document.hidden && this.release());
    el.addEventListener('mousedown', (e) => this.mouseDown(e)); addEventListener('mouseup', (e) => this.mouseUp(e)); addEventListener('mousemove', (e) => this.mouseMove(e));
    el.addEventListener('contextmenu', (e) => e.preventDefault());
    addEventListener('wheel', (e) => this.wheel(e), { passive: false });
    for (const n of ['gesturestart', 'gesturechange']) document.addEventListener(n, (e) => e.preventDefault()); // Safari: no page zoom with two fingers
    for (const n of ['touchstart', 'touchend']) addEventListener(n, () => { this.touchT = performance.now(); }, { passive: true, capture: true });
    addEventListener('touchstart', () => this.used('touch'), { passive: true });
    document.addEventListener('pointerlockchange', () => this.lockChange()); document.addEventListener('pointerlockerror', () => { this.fails++; });
    // what is printed on the keys of this keyboard ("Z" instead of "W" on a French one)
    try { navigator.keyboard.getLayoutMap().then((m) => { this.caps = m; for (const f of this.changed) f(this.device); }, () => {}); } catch {}
  }
  used(dev) { if (dev === this.device) return; this.device = dev; for (const f of this.changed) { try { f(dev); } catch (e) { console.error(e); } } }
  cap(k) { const c = this.caps && /^[a-z]$/.test(k) && this.caps.get('Key' + k.toUpperCase()); return (c || k).toUpperCase(); }

  // ---------------- keyboard ----------------
  keyDown(e) {
    const k = keyName(e), t = e.target, field = t && t.closest && t.closest('input,select,textarea'), menu = this.inMenu();
    if (field && k !== 'escape') return; // a slider, list or text field has the keys
    if (k !== 'meta') this.used('keys'); if (e.metaKey && k !== 'meta') return; // Cmd shortcuts belong to the browser; macOS never tells us when such a key goes up
    if (!menu && (BROWSER.has(k) || (e.ctrlKey && this.locked && /^[a-z0-9]$/.test(k)))) e.preventDefault();
    if (k === 'escape' && performance.now() - this.lostT < 250) return; // the same press that gave the mouse back
    this.held.set(e.code || k, k);
    if (!this.keys.has(k) && !e.repeat) { this.pressed.add(k); if (k === ' ') this.pressed.add('space'); }
    this.keys.add(k); if (k === ' ') this.keys.add('space');
    if (!this.locked && MOVE.has(k) && this.wantLock()) this.lock(); // the browser hands out the mouse only on a key press or a click: take the first one
  }
  keyUp(e) {
    const k = this.held.get(e.code || '') || keyName(e); this.held.delete(e.code || k); if (k === 'alt') e.preventDefault();
    if (k === 'meta') return void this.release(false); // keys let go while Cmd was down were not reported
    for (const n of this.held.values()) if (n === k) return; // the other Shift is still down
    this.keys.delete(k); if (k === ' ') this.keys.delete('space');
  }
  modifiers(e) { if (!e.shiftKey) this.drop('shift'); if (!e.altKey) this.drop('alt'); if (!e.ctrlKey) this.drop('control'); }
  drop(k) { if (!this.keys.has(k)) return; this.keys.delete(k); for (const [c, n] of this.held) if (n === k) this.held.delete(c); }
  release(all = true) { this.held.clear(); this.keys.clear(); this.pressed.clear(); if (all) { const m = this.mouse; m.left = m.right = false; } }
  // after a menu: keys that never went up count again
  resync() { for (const k of this.held.values()) { this.keys.add(k); if (k === ' ') this.keys.add('space'); } }

  // ---------------- mouse and trackpad ----------------
  ghost() { return performance.now() - this.touchT < 900; } // browsers imitate a mouse after every tap
  mouseDown(e) {
    if (this.ghost() && !this.locked) return; this.used('keys'); this.modifiers(e);
    if (e.button > 2) e.preventDefault();
    if (!this.locked && this.wasLocked) return; // this click only takes the mouse back (or belongs to an open list)
    const b = e.button, m = this.mouse; if (b === 0) { m.left = true; m.leftPressed = true; } if (b === 2) { m.right = true; m.rightPressed = true; }
  }
  mouseUp(e) { if (e.button === 0) this.mouse.left = false; if (e.button === 2) this.mouse.right = false; if (e.button > 2) e.preventDefault(); }
  mouseMove(e) {
    if (this.ghost() && !this.locked) return; const x = clamp(e.movementX || 0, -250, 250), y = clamp(e.movementY || 0, -250, 250);
    if (this.device !== 'keys') { this.jiggle += Math.abs(x) + Math.abs(y); if (this.jiggle > 40) { this.jiggle = 0; this.used('keys'); } } else this.jiggle = 0;
    if (this.locked) { this.mouse.dx += x; this.mouse.dy += y; }
    if (this.device === 'keys' && e.buttons !== undefined) { if (!(e.buttons & 1)) this.mouse.left = false; if (!(e.buttons & 2)) this.mouse.right = false; } // let go outside the window
    this.modifiers(e);
  }
  wheel(e) {
    const menu = e.target && e.target.closest && e.target.closest(SCROLLS); if (!menu || e.ctrlKey) e.preventDefault(); // never scroll or zoom the page around the game
    if (menu || !e.deltaY || e.ctrlKey) return;
    const w = this.wh, now = performance.now(), d = Math.abs(e.deltaY), trackpad = e.deltaMode === 0 && (e.wheelDeltaY ? e.wheelDeltaY === -3 * e.deltaY : d < 40); this.trackpad = trackpad;
    if (!trackpad) { if (now - w.t > 60) { w.t = now; this.mouse.wheel += Math.sign(e.deltaY); } return; }
    if (now - w.t > 140) { w.sum = w.n = w.peak = 0; } w.t = now; w.peak = Math.max(w.peak * 0.97, d);
    if (d < w.peak * 0.6) return; // the fingers are gone, the system lets the scroll run out
    w.sum += e.deltaY; if (Math.abs(w.sum) > (w.n ? 150 : 22)) { this.mouse.wheel += Math.sign(w.sum); w.sum = 0; w.n++; } // one swipe = one weapon, a long one goes on
  }

  // ---------------- pointer lock ----------------
  lock() {
    const now = performance.now(), hud = HWX.g && HWX.g.hud; if (this.locked || this.device === 'touch' || (hud && hud.cursor) || now - this.lockT < 250) return; this.lockT = now;
    const plain = () => { try { const p = this.el.requestPointerLock(); if (p && p.catch) p.catch(() => {}); } catch {} };
    if (!this.raw || this.noRaw) return plain();
    // the movement straight from the mouse, without the system's acceleration
    try { const p = this.el.requestPointerLock({ unadjustedMovement: true }); if (p && p.catch) p.catch((e) => { if (e && e.name === 'NotSupportedError') { this.noRaw = true; plain(); } }); } catch { plain(); }
  }
  // soft: a menu inside the game needs the cursor, the game goes on
  unlock(soft = false) { if (!this.locked) return; this.soft = soft === true; try { document.exitPointerLock(); } catch {} }
  lockChange() {
    const was = this.locked; this.locked = document.pointerLockElement === this.el; if (this.locked) { this.wasLocked = this.hwLk = 1; this.fails = 0; }
    if (was && !this.locked) { const m = this.mouse; m.left = m.right = false; if (!this.soft) { this.lostT = performance.now(); this.pressed.delete('escape'); } }
    const soft = this.soft; this.soft = false; if (!(soft && !this.locked) && this.onLock) this.onLock(this.locked);
  }

  // ---------------- what the game reads ----------------
  poll(dt) { this.pad.poll(dt); }
  down(k) { return this.keys.has(k) || this.touch.buttons.has(k) || this.pad.keys.has(k); }
  hit(k) { return this.pressed.has(k) || this.touch.pressed.has(k) || this.pad.hits.has(k); }
  axis() {
    let x = 0, y = 0;
    if (this.down('w') || this.down('arrowup')) y += 1; if (this.down('s') || this.down('arrowdown')) y -= 1;
    if (this.down('a') || this.down('arrowleft')) x -= 1; if (this.down('d') || this.down('arrowright')) x += 1;
    if (this.touch.active) { x += this.touch.mx; y += this.touch.my; } if (!this.lent) { x += this.pad.lx; y += this.pad.ly; }
    const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; } return { x, y };
  }
  pedal(k) { const gas = k === 'gas'; return Math.max(this.down(gas ? 'w' : 's') || this.down(gas ? 'arrowup' : 'arrowdown') || this.down(k) ? 1 : 0, gas ? this.pad.rt : this.pad.lt, this.touch[k] || 0); }
  look() {
    const s = 0.0022 * this.sens; let dx = this.mouse.dx * s, dy = this.mouse.dy * s * (this.invertY ? -1 : 1);
    if (this.touch.active) { dx += this.touch.lx; dy += this.touch.ly; } return { dx: dx + this.pad.look.dx, dy: dy + this.pad.look.dy };
  }
  // cars, boats and aircraft read an analog stick through `touch`: lend them the controller's sticks and triggers while they read their input
  lend(ctx) {
    const T = this.touch, P = this.pad; if (this.device !== 'pad' || !P.on || ctx === 'foot' || ctx === 'swim' || ctx === 'menu') return null;
    const old = { active: T.active, mx: T.mx, my: T.my, lx: T.lx, ly: T.ly }; T.active = true; T.mx = P.lx; T.my = ctx === 'car' || ctx === 'boat' ? P.rt - P.lt : P.ly;
    if (ctx === 'plane') { T.lx = P.look.dx; T.ly = P.look.dy; P.look.dx = P.look.dy = 0; } this.lent = true; return old;
  }
  back(old) { if (old) Object.assign(this.touch, old); this.lent = false; }
  endFrame() {
    this.pressed.clear(); this.touch.pressed.clear(); this.pad.endFrame(); const m = this.mouse;
    m.dx = m.dy = 0; m.leftPressed = m.rightPressed = false; m.wheel = 0; this.touch.lx = this.touch.ly = 0;
  }
}
export const inGame = () => HWX.g && HWX.g.state === 'play';
