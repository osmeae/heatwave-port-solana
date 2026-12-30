// Controller support (standard button layout: Xbox, PlayStation, Switch Pro and most others).
// Buttons become the same key names the keyboard uses, chosen by what the player is doing, so the rest of the game needs no controller code.
// Sticks and triggers stay analog:  pad.lx/ly (left stick), pad.lt/rt (triggers), pad.look (camera turn of this frame, radians).
import { clamp } from './utils.js';

const A = 0, B = 1, X = 2, Y = 3, LB = 4, RB = 5, LT = 6, RT = 7, VIEW = 8, MENU = 9, L3 = 10, R3 = 11, UP = 12, DOWN = 13, LEFT = 14, RIGHT = 15;
const COMMON = { [VIEW]: 'm', [MENU]: 'pause', [UP]: 'n', [DOWN]: '#down' };
// '#name' = handled below, everything else is a key of the game
const MAPS = {
  foot: { ...COMMON, [A]: 'sprint', [B]: 'reload', [X]: 'space', [Y]: 'e', [LB]: 'q', [RB]: '#next', [LT]: '#aim', [RT]: '#fire', [L3]: '#run', [R3]: '#centre', [LEFT]: '#prev', [RIGHT]: '#next' },
  swim: { ...COMMON, [A]: 'sprint', [B]: 'dive', [X]: 'space', [Y]: 'e' },
  car: { ...COMMON, [A]: 'handbrake', [B]: 'h', [X]: 'g', [Y]: '#leave', [LB]: 'nitro', [RB]: 'handbrake', [L3]: 'h', [R3]: 'v', [LEFT]: 'u', [RIGHT]: 'radio' },
  boat: { ...COMMON, [B]: 'h', [X]: 'g', [Y]: 'f', [LB]: 'nitro', [LEFT]: 'u', [L3]: 'h', [R3]: 'v' },
  heli: { ...COMMON, [Y]: 'f', [LB]: 'q', [RB]: 'e', [LT]: 'shift', [RT]: 'space', [R3]: 'v' },
  plane: { ...COMMON, [A]: 'space', [B]: 'h', [Y]: 'f', [LB]: 'q', [RB]: 'e', [LT]: 'plthr-', [RT]: 'plthr+', [R3]: 'v' },
  chute: { ...COMMON, [A]: 'space', [X]: 'space' },
  menu: {},
};
const DEAD = 0.13, EDGE = 0.96;
// round dead zone, full travel before the rim, a soft start
function stick(x, y, pow, out) {
  const l = Math.hypot(x, y); if (l < DEAD) { out.x = out.y = 0; return 0; }
  const m = clamp((l - DEAD) / (EDGE - DEAD), 0, 1), k = Math.pow(m, pow) / l; out.x = x * k; out.y = y * k; return m;
}
const L = { x: 0, y: 0 }, R = { x: 0, y: 0 };

export class Pad {
  constructor(input) {
    this.in = input; this.on = false; this.name = 'xbox'; this.lx = this.ly = this.lt = this.rt = 0; this.look = { dx: 0, dy: 0 };
    this.keys = new Set(); this.hits = new Set(); this.was = []; this.nav = []; this.context = () => 'menu'; this.sens = 1; this.vibrate = true; this.slow = 1;
    this.scan = 0; this.turn = 0; this.repeat = { dir: '', t: 0 }; this.shake = { until: 0, power: 0 };
    addEventListener('gamepadconnected', () => { this.scan = 0; });
  }
  find() {
    let best = null;
    try { for (const g of navigator.getGamepads ? navigator.getGamepads() : []) if (g && g.connected && (g.mapping === 'standard' || g.buttons.length >= 15) && (!best || g.timestamp > best.timestamp)) best = g; } catch { this.scan = 1e9; } // not allowed inside this page: stop asking
    return best;
  }
  // once per frame, before the game reads any input
  poll(dt) {
    if (!this.on && (this.scan -= dt) > 0) return;
    const g = (this.raw = this.find()); this.scan = 0.5;
    if (!g) { if (this.on) { this.on = false; this.release(); if (this.in.device === 'pad' && this.onLost) this.onLost(); } return; }
    if (!this.on) { this.on = true; const id = g.id.toLowerCase(); this.name = /054c|playstation|dualshock|dualsense|ps[345]|^wireless controller/.test(id) ? 'ps' : /057e|switch|joy-con|pro controller/.test(id) ? 'nin' : 'xbox'; }
    const ax = g.axes, b = g.buttons, v = (i) => (b[i] ? b[i].value || (b[i].pressed ? 1 : 0) : 0), trig = (x) => clamp((x - 0.06) / 0.9, 0, 1);
    const ml = stick(ax[0] || 0, -(ax[1] || 0), 1.25, L), mr = stick(ax[2] || 0, ax[3] || 0, 1.9, R);
    this.lx = L.x; this.ly = L.y; this.lt = trig(v(LT)); this.rt = trig(v(RT));
    const ctx = (this.ctx = this.context()), map = MAPS[ctx] || MAPS.foot; let used = ml > 0.15 || mr > 0.15;
    // the camera: turns up to speed while the stick is held at the rim, slower while aiming
    this.turn = mr > 0.92 ? Math.min(1, this.turn + dt * 2.6) : Math.max(0, this.turn - dt * 6);
    const sp = (2.5 + 1.5 * this.turn) * this.sens * this.slow * dt; this.look.dx = R.x * sp; this.look.dy = R.y * sp * 0.62 * (this.in.invertY ? -1 : 1); this.rx = R.x; this.ry = R.y;
    if (!this.old || this.old !== ctx) { const m = this.in.mouse; if (this.was[LT]) m.right = false; if (this.was[RT]) m.left = false; this.old = ctx; this.keys.clear(); this.runOn = false; this.wait = [...this.was]; } // a button held while the situation changes does nothing until it is let go
    for (let i = 0; i < Math.min(17, b.length); i++) {
      const down = v(i) > (i === LT || i === RT ? 0.3 : 0.5), before = this.was[i]; this.was[i] = down; if (down && !before) used = true;
      if (this.wait && this.wait[i]) { if (!down) this.wait[i] = false; continue; }
      if (ctx === 'menu') { if (down && !before) this.menuKey(i); continue; }
      const k = map[i]; if (!k) continue;
      if (k[0] === '#') { if (down !== !!before) this.special(k, down); continue; }
      if (down) { if (!before) this.hits.add(k); this.keys.add(k); } else if (before) { let other = false; for (const j in map) if (map[j] === k && +j !== i && this.was[j]) other = true; if (!other) this.keys.delete(k); }
    }
    if (ctx === 'menu') this.arrows(dt, L.x, L.y); else this.repeat.dir = '';
    if (ctx === 'foot' && this.runOn) { if (ml < 0.3) this.runOn = false; else this.keys.add('sprint'); if (!this.runOn && !this.was[A]) this.keys.delete('sprint'); }
    if (used) this.in.used('pad');
  }
  special(k, down) {
    const m = this.in.mouse;
    if (k === '#aim') m.right = down, down && (m.rightPressed = true);
    else if (k === '#fire') m.left = down, down && (m.leftPressed = true);
    else if (!down) return;
    else if (k === '#next') m.wheel += 1; else if (k === '#prev') m.wheel -= 1;
    else if (k === '#run') { this.runOn = !this.runOn; if (!this.runOn) this.keys.delete('sprint'); }
    else if (k === '#centre') this.centre = true;
    else if (k === '#down') this.hits.add(this.caught && this.caught() ? 'x' : 'j'); // jobs board, or giving up while the police have you
    else if (k === '#leave') this.hits.add(this.useFirst && this.useFirst() ? 'e' : 'f'); // Y uses what the prompt shows, and gets out of the car otherwise
  }
  menuKey(i) {
    const n = { [A]: 'ok', [B]: 'back', [X]: 'x', [Y]: 'y', [LB]: 'tabl', [RB]: 'tabr', [VIEW]: 'view', [MENU]: 'start', [LT]: 'lt', [RT]: 'rt' }[i]; if (n) this.nav.push(this.in.swapAB && i < 2 ? (i ? 'ok' : 'back') : n);
  }
  // d-pad or stick as arrow keys, repeating while held
  arrows(dt, x, y) {
    const w = this.was, dir = w[UP] ? 'up' : w[DOWN] ? 'down' : w[LEFT] ? 'left' : w[RIGHT] ? 'right' : Math.hypot(x, y) < 0.45 ? '' : Math.abs(x) > Math.abs(y) ? (x < 0 ? 'left' : 'right') : y > 0 ? 'up' : 'down', r = this.repeat;
    if (dir !== r.dir) { r.dir = dir; r.t = 0.36; if (dir) this.nav.push(dir); } else if (dir && (r.t -= dt) <= 0) { r.t = 0.09; this.nav.push(dir); }
  }
  release() { this.keys.clear(); this.hits.clear(); this.was.length = 0; this.nav.length = 0; this.lx = this.ly = this.lt = this.rt = 0; this.look.dx = this.look.dy = 0; this.runOn = false; const m = this.in.mouse; m.left = m.right = false; }
  endFrame() { this.hits.clear(); this.nav.length = 0; this.look.dx = this.look.dy = 0; }
  // strong = slow heavy motor, weak = light buzz, both 0..1
  rumble(strong, weak, ms) {
    if (!this.on || !this.vibrate || this.in.device !== 'pad' || !this.raw) return;
    const m = this.raw.vibrationActuator, now = performance.now(), p = strong + weak * 0.5; if (!m || !m.playEffect || (now < this.shake.until && p < this.shake.power)) return;
    this.shake.until = now + ms; this.shake.power = p; try { const r = m.playEffect('dual-rumble', { startDelay: 0, duration: ms, strongMagnitude: clamp(strong, 0, 1), weakMagnitude: clamp(weak, 0, 1) }); if (r && r.catch) r.catch(() => {}); } catch {}
  }
}

// which button does what the key does, for the prompts: BUTTON[situation][key] = button index ('L' / 'R' = the sticks, 'LR' = d-pad left/right)
export const BUTTON = {
  any: { m: VIEW, tab: VIEW, esc: MENU, p: MENU, n: UP, y: UP, j: DOWN, x: DOWN, mouse: 'R' },
  foot: { wasd: 'L', shift: A, space: X, e: Y, f: Y, enter: Y, b: Y, r: B, q: LB, 'left click': RT, 'right click': LT, 'right mouse': LT, scroll: 'LR', t: LT },
  swim: { wasd: 'L', shift: A, space: X, c: B, f: Y, e: Y },
  car: { shift: LB, g: X, u: LEFT, w: RT, s: LT, a: 'L', d: 'L', 'a/d': 'L', 'w/s': 'T', space: RB, h: B, r: RIGHT, v: R3, c: R3, f: Y, e: Y },
  boat: { shift: LB, g: X, u: LEFT, w: RT, s: LT, a: 'L', d: 'L', 'a/d': 'L', 'w/s': 'T', h: B, v: R3, c: R3, f: Y, e: Y },
  heli: { w: 'L', s: 'L', a: 'L', d: 'L', 'a/d': 'L', 'w/s': 'L', space: RT, shift: LT, z: LT, q: LB, e: RB, 'q/e': 'B', v: R3, f: Y },
  plane: { w: RT, s: LT, 'w/s': 'T', a: 'L', d: 'L', 'a/d': 'L', mouse: 'L', 'arrow keys': 'L', '↑/↓': 'L', '↑': 'L', '↓': 'L', q: LB, e: RB, 'q/e': 'B', space: A, x: B, v: R3, f: Y, 'right mouse': 'R' },
  chute: { space: A, a: 'L', d: 'L', 'a/d': 'L', s: 'L', w: 'L' },
  menu: { enter: A, esc: B },
};
export const NAMES = {
  xbox: ['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'View', 'Menu', 'L3', 'R3', '▲', '▼', '◀', '▶'],
  ps: ['✕', '○', '□', '△', 'L1', 'R1', 'L2', 'R2', 'Create', 'Options', 'L3', 'R3', '▲', '▼', '◀', '▶'],
  nin: ['B', 'A', 'Y', 'X', 'L', 'R', 'ZL', 'ZR', '−', '+', 'L3', 'R3', '▲', '▼', '◀', '▶'],
};
