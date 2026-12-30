// The toys: one for every level of the city rep (features/life.js). Each changes how one plays, works at once and with one key.
//   Shift nitro · in a car 1 to 5 fire a gadget, G fires the one that fits right now (it has the bright frame), on foot G calls the car.
//   Controller: LB nitro, X gadget, ◀ next one. Phone: the round button, and NITRO is one more pedal above GAS.
// Balance: a gadget rests after use, and every daring move shortens the rest and fills the nitro (`fuel`). Nobody who only cruises has them ready all the time.
//   HWX.toys.has(id) · .fuel(points) · .jammed (seconds: the police helicopter and radar are blind) · .garage · .add car: HWX.toys.win({ id, type, col, ... })
import { HWX } from '../core/hooks.js';
import { registerSave, requestSave } from '../core/save.js';
import { nitro, push, tick as nitroTick } from './toys/nitro.js';
import * as E from './toys/effects.js';
import * as Vt from './toys/valet.js';
import { ToyUI } from './toys/ui.js';
import { say } from '../game/prompts.js';

const FX = E.FX, foes = (r, back) => { const v = E.car(); if (!v) return 0; const p = v.group.position, f = v.forward(); let n = 0; for (const o of HWX.g.vehicles.list) if (o !== v && (o.isPolice || o.police || o.hwFoe) && !o.dead && !o.stowed) { const q = o.group.position, dx = q.x - p.x, dz = q.z - p.z, d = Math.hypot(dx, dz), a = (dx * f.x + dz * f.z) / (d || 1); if (d < r && (back === undefined || (back ? a < -0.4 : a > -0.2))) n++; } return n; };
// fits(): how much sense it makes right now; the best one gets the bright frame. No fits = no choice to make (works by itself, or has its own key)
export const TOYS = [
  { id: 'nitro', lv: 1, name: 'NITRO', icon: 'nitro', word: 'NITRO', at: ['car', 'boat'], line: 'Daring moves fill the bottle.', tip: 'Daring moves fill it' },
  { id: 'valet', lv: 2, name: 'VALET', icon: 'valet', word: 'VALET', at: ['foot'], cd: 20, line: 'your car is brought to you.', tip: 'Brings your car', use: Vt.valet, fits: () => (HWX.toys.has('drop') ? 0 : 1) },
  { id: 'oil', lv: 3, name: 'OIL SLICK', icon: 'oil', word: 'OIL', key: 1, at: ['car'], cd: 20, line: 'whoever follows you spins out.', tip: 'Spins whoever follows', use: E.oil, fits: () => 3 * foes(30, true) + 0.4 },
  { id: 'plates', lv: 4, name: 'NEW PLATES', icon: 'plate', word: 'PLATES', key: 2, at: ['car'], cd: 100, line: 'new paint and one star less, when nobody watches.', tip: 'One star less, when unseen', use: E.plates, fits: () => { const P = HWX.g.police; return P.wanted && !P.seen ? 9 : 0.1; } },
  { id: 'shell', lv: 5, name: 'HARD SHELL', icon: 'shell', at: ['car'], line: 'Tyres mend themselves, bullets and crashes do half.', tip: 'Always on' },
  { id: 'horn', lv: 6, name: 'SHOCK HORN', icon: 'shock', word: 'SHOCK', key: 3, at: ['car'], cd: 16, line: 'everything around you flies out of the way.', tip: 'Clears the road', use: E.horn, fits: () => 2.4 * foes(20) + (foes(16, false) ? 2 : 0) + 0.3 },
  { id: 'jam', lv: 7, name: 'JAMMER', icon: 'jam', word: 'JAM', key: 4, at: ['car', 'boat', 'foot'], cd: 80, line: 'the police helicopter goes blind.', tip: 'Blinds the helicopter', use: E.jam, busy: () => FX.jam > 0, fits: () => { const P = HWX.g.police; return P.wanted >= 3 ? (P.heli && P.heli.on ? 6 : 2.5) : 0; } },
  { id: 'spring', lv: 8, name: 'SPRING', icon: 'spring', word: 'JUMP', key: 5, at: ['car', 'boat'], cd: 7, line: 'your car jumps, over road blocks too.', tip: 'Jumps over anything', use: E.leap, fits: () => (Math.abs((E.car() || { speed: 0 }).speed) > 11 ? 1.2 : 0.2) },
  { id: 'drop', lv: 9, name: 'AIR DROP', icon: 'drop', word: 'DROP', at: ['foot'], cd: 30, line: 'your car falls from the sky.', tip: 'Your car, from the sky', use: Vt.airdrop, fits: () => 2 },
  { id: 'over', lv: 10, name: 'OVERDRIVE', icon: 'crown', at: ['car', 'boat'], line: 'At ×5 the nitro never runs out.', tip: 'Free nitro at ×5' },
];
for (const t of TOYS) t.left = 0; const BY = Object.fromEntries(TOYS.map((t) => [t.id, t])), MAP = { car: 'car', craft: 'boat', foot: 'foot' };
// how it is used, in the words of the device in his hands
const cap = (s) => s[0].toUpperCase() + s.slice(1), how = (t, d) => t.id === 'nitro' ? (d === 'touch' ? 'Slide up from GAS. ' : say('Hold [shift]. ', 'car')) + t.line : !t.use ? t.line : t.key ? (d === 'touch' ? `Tap ${t.word}: ` + t.line : (d === 'pad' ? say('[g] ', 'car') : say(`[${t.key}] `, 'car')) + cap(t.line)) : (d === 'touch' ? `On foot, tap ${t.word}: ` : d === 'pad' ? say('On foot, phone [n]: ') : say('On foot, [g]: ')) + t.line;
let g = null, hand = null, handT = 0, used = 0; const ui = new ToyUI(TOYS);

const T = (HWX.toys = {
  list: TOYS, how, garage: Vt.garage, nitro, ui, FX,
  get top() { return HWX.life && HWX.life.repLv ? HWX.life.repLv() : 0; },
  get jammed() { return FX.jam; },
  has: (id) => !!BY[id] && T.top >= BY[id].lv,
  next: () => TOYS.find((t) => t.lv > T.top) || null,
  where() { const p = g.player; if (p.state === 'craft') return p.craft && p.craft.isBoat ? 'boat' : ''; if (p.state === 'foot' && ((HWX.chute && HWX.chute.S.on) || (HWX.interiors && HWX.interiors.zone))) return ''; return MAP[p.state] || ''; },
  usable: () => { const w = T.where(); return w ? TOYS.filter((t) => t.use && t.at.includes(w) && T.has(t.id) && !(t.id === 'valet' && T.has('drop'))) : []; },
  // the gadget G would fire: the one chosen by hand for a while, else the one that fits best
  pick() { const l = T.usable(); if (!l.length) return null; if (hand && l.includes(hand) && handT > 0) return hand; let b = null, s = -1; for (const t of l) { const k = (t.fits ? t.fits() : 0) * (t.left > 0 ? 0.05 : 1) + (t === T.was ? 0.15 : 0); if (k > s) { s = k; b = t; } } return (T.was = b); },
  use(id) {
    const t = typeof id === 'string' ? BY[id] : id; if (!t || !t.use || !T.has(t.id)) return false; if (!t.at.includes(T.where())) return false; if (t.left > 0) { g.audio.play('dry', {}); g.hud.prompt('toy', `${t.word}: ${Math.ceil(t.left)} s`, 0.9, ''); return false; }
    const no = t.use(); if (no) { g.hud.notify(no, 'alert'); return false; } t.left = t.cd; used++; tell(t); return true;
  },
  fuel(points) { nitro.tank = Math.min(100, nitro.tank + points); for (const t of TOYS) if (t.left > 0) t.left = Math.max(0, t.left - points * 0.09); },
  // called by features/life.js when the rep reaches a new level
  level(from, to) { const N = HWX.life.levels.names; for (let l = from + 1; l <= to; l++) { const t = TOYS.find((x) => x.lv === l); if (t) { ui.announce(t, l, N[l]); t.left = 0; if (t.id === 'nitro') nitro.tank = 100; } } requestSave('a new toy'); for (const f of T.ears) f(to); },
  ears: [],
  // a won car joins the garage and is chosen for the next call of the valet
  win(d) { const c = Vt.garage.cars, i = c.findIndex((x) => x.id === d.id); if (i < 0) c.push(d); else c[i] = d; Vt.garage.sel = d.id; requestSave('won a car'); },
  cars: Vt.list, choose(id) { Vt.garage.sel = id; }, chosen: Vt.chosen, dress: Vt.dress, valet: Vt.valet, get coming() { return Vt.job.on; },
});
const tell = (t) => { if (HWX.dares) HWX.dares.note('toy', t.id); };

function tick(G, dt) {
  if (!(dt > 0) || g.paused) return; dt = Math.min(dt, 0.1); const I = g.input, p = g.player, w = T.where(), free = g.state === 'play' && g.deathT === undefined && !(HWX.lists && document.body.classList.contains('inlist')); for (const t of TOYS) if (t.left > 0) t.left -= dt; handT -= dt;
  const ride = w === 'car' || w === 'boat', tank = p.vehicle && p.vehicle.T && p.vehicle.T.tank;
  if (free && w && !tank) {
    if (I.hit('g')) { const t = T.pick(); if (t) T.use(t); else if (w === 'foot' && T.top < 2 && T.top >= 0 && !T.hinted) { T.hinted = 1; g.hud.notify('Daring driving raises your rep. Each level brings a toy.', 'star'); } }
    if (I.hit('u')) { const l = T.usable(); if (l.length > 1) { const c = T.pick(); hand = l[(l.indexOf(c) + 1) % l.length]; handT = 14; g.audio.play('menu', { vol: 0.3 }); if (I.device !== 'keys') g.hud.prompt('toy', hand.name, 1.1, ''); } }
    if (ride) for (const t of TOYS) if (t.key && I.hit(String(t.key))) { if (T.has(t.id)) T.use(t); }
  }
  nitro.free = T.has('over') && HWX.rush.chain.mult >= 5; const lean = !!(g.engine.q && g.engine.q.hwPh); nitroTick(g, dt, free && ride && (I.down('nitro') || (I.device === 'keys' && I.down('shift'))), T.has('nitro') && ride && !tank, lean);
  if (T.has('shell')) E.shell(dt); E.tick(dt); Vt.tick(dt); ui.tick(dt, nitro);
}

HWX.boot.push((G) => {
  g = G; E.init(G); Vt.init(G); ui.build(G);
  HWX.sub.push((x, h) => { push(g, h); Vt.pushHot(h); Vt.dropSub(); });
  // half the bullets stay in the door
  const hurt = g.player.damage.bind(g.player); g.player.damage = (a, from, imp, kind) => hurt(g.player.state === 'car' && a > 0 && T.has('shell') ? a * 0.5 : a, from, imp, kind);
  const C = Vt.garage, text = (x, n = 40) => (typeof x === 'string' ? x.slice(0, n) : '');
  registerSave('toys', {
    save: () => ({ tank: Math.round(nitro.tank), sel: C.sel, own: C.own, cars: C.cars.map((c) => c.id), rest: Object.fromEntries(TOYS.filter((t) => t.left > 1).map((t) => [t.id, Math.round(t.left)])) }),
    reset: () => { nitro.tank = 100; C.cars.length = 0; C.own = null; C.sel = 'own'; for (const t of TOYS) t.left = 0; ui.wipe(); E.clear(); Vt.clear(); },
    load: (d) => { nitro.tank = Math.min(100, Math.max(0, +d.tank || 0)); C.own = d.own && typeof d.own === 'object' ? { type: text(d.own.type, 12), col: text(d.own.col, 9) } : null; for (const id of Array.isArray(d.cars) ? d.cars : []) { const c = HWX.rivals && HWX.rivals.prize && HWX.rivals.prize(id); if (c && !C.cars.some((x) => x.id === c.id)) C.cars.push(c); } C.sel = text(d.sel, 20) || 'own'; for (const t of TOYS) t.left = Math.min(t.cd || 0, Math.max(0, +(d.rest || {})[t.id] || 0)); },
  });
  HWX.tick.push(tick);
});
