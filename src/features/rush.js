// RUSH: every daring move feeds one chain (rush/chain.js). What counts is told from the real movement (rush/car-moves.js, craft-moves.js), shown in one block at the
// right edge (rush/panel.js) and paid through features/life.js: cash, rep, and fuel for the nitro (features/toys.js).
//   HWX.rush.style(points, 'TAKEDOWN')   a move that another module has seen (police: takedown, road block; air: a kill). The label names the kind: the same label again counts less
//   HWX.rush.on(fn)                      fn(type, info): 'move' { id, label, points, mult, sec? } · 'bank' and 'lost' { score, mult, moves, kinds, cash, rep }
//   HWX.rush.unlocked(id)                has the player this toy? (features/toys.js)        HWX.rush.best   the records, saved
import { HWX } from '../core/hooks.js';
import { registerSave } from '../core/save.js';
import { Chain, cashFor, repFor } from './rush/chain.js';
import { CarMoves } from './rush/car-moves.js';
import { AirMoves, SeaMoves, ChuteMoves, FootMoves } from './rush/craft-moves.js';
import { Panel } from './rush/panel.js';

const best = { score: 0, mult: 0, moves: 0, n: {} }, ears = [], tell = (type, info) => { for (const f of ears) try { f(type, info); } catch (e) { console.error('[game] rush', e); } };
let g = null, panel = null, step = 0, peak = 0, last = null, mode = '', off = 0; const lastOf = new Map(); let clock = 0;

const chain = new Chain((type, m) => {
  if (type === 'move') { best.n[m.id] = (best.n[m.id] || 0) + 1; step = m.fresh ? step + 1 : step; if (panel) panel.move(m.label, m.points); note(m); tell('move', m); if (HWX.toys) HWX.toys.fuel(m.points * 0.22 + (m.fresh ? 5 : 1)); }
  else if (type === 'bank' || type === 'lost') pay(type, m);
});
function note(m) { if (!g) return; g.audio.play('rush', { step, vol: m.fresh ? 1 : 0.55 }); g.input.pad.rumble(0.12 + 0.05 * Math.min(8, m.mult), 0.35, m.fresh ? 110 : 60); if (HWX.chase && HWX.chase.kick) HWX.chase.kick(m.fresh ? 2.2 : 0.8); }
function pay(type, r) {
  step = 0; r.cash = cashFor(r.score); r.rep = repFor(r.score); if (r.score > best.score && type === 'bank') { best.score = r.score; r.record = r.score > 400; } if (r.full > 0) { best.mult = Math.max(best.mult, r.mult); best.moves = Math.max(best.moves, r.moves); }
  if (HWX.life && HWX.life.earn) HWX.life.earn(r.cash, r.rep); if (panel) panel.end(r, r.cash, r.rep, type === 'lost'); if (type === 'lost' ? r.score >= 20 : r.score >= 150) { g.audio.play(type === 'lost' ? 'rush_lost' : 'rush_bank', { vol: Math.min(1, 0.5 + r.score / 2500) }); if (type === 'lost') g.input.pad.rumble(0.7, 0.4, 260); } tell(type, r);
}

const cars = new CarMoves(chain), air = new AirMoves(chain), sea = new SeaMoves(chain), chute = new ChuteMoves(chain), foot = new FootMoves(chain);
const free = () => g.state === 'play' && !g.paused && !g.hud.mapOpen && !(HWX.interiors && HWX.interiors.zone);
// The same thing seen by two modules counts once: a police car that goes up in flames is one takedown, whoever says so first
const KIND = [[/takedown|wreck/i, 'takedown'], [/dodge/i, 'cop'], [/near miss/i, 'near'], [/escape|got away/i, 'escape'], [/barrel roll/i, 'roll']], idOf = (l) => (KIND.find(([r]) => r.test(l)) || [0, l.toLowerCase().replace(/[^a-z]+/g, '-')])[1];
const own = Chain.prototype.hit.bind(chain); chain.hit = (id, label, points) => { if (clock - (lastOf.get(id) ?? -9) < (id === 'takedown' || id === 'escape' ? 1.2 : 0.25)) return 0; lastOf.set(id, clock); return own(id, label, points); };

HWX.rush = {
  chain, best, cars, air, sea, chute, foot, ears,
  style(points, label = 'STYLE') { if (g && free() && points > 0) chain.hit(idOf(label), String(label).toUpperCase(), points); },
  on(fn) { ears.push(fn); return () => ears.splice(ears.indexOf(fn), 1); },
  unlocked: (id) => !!(HWX.toys && HWX.toys.has(id)), crash: () => chain.crash(),
};

function tick(G, dt) {
  if (!panel || !(dt > 0)) return; dt = Math.min(dt, 0.1); clock += dt; const p = g.player, over = g.deathT !== undefined || p.state === 'dead' || p.state === 'busted';
  if (over) { if (chain.on) chain.crash(); cars.reset(); panel.tick(dt); return; } if (!free()) { if (HWX.interiors && HWX.interiors.zone) chain.bank(); return; }
  const P = p.state === 'car' && p.vehicle ? p.vehicle.group.position : p.renderPos; if (last && Math.hypot(P.x - last.x, P.z - last.z) > 25 + 260 * dt) { cars.reset(); air.reset(); sea.reset(); chute.on = false; chain.live.clear(); off = 0.3; } last = last || { x: 0, z: 0 }; last.x = P.x; last.z = P.z; // moved by a cheat, a stair, a job
  const w = g.police.wanted; if (w) { peak = Math.max(peak, w); chain.heat(w); } else if (!chain.on) peak = 0;
  const m = p.state === 'craft' && p.craft ? (p.craft.isBoat ? 'sea' : 'air') : p.state; if (m !== mode) { if (mode === 'car') cars.reset(); mode = m; }
  if ((off -= dt) <= 0) { if (m === 'car' && p.vehicle && !p.vehicle.stowed) cars.step(p.vehicle, dt); else if (m === 'air') air.step(p.craft, dt); else if (m === 'sea') sea.step(p.craft, dt); else if (m === 'foot') foot.step(p, dt); chute.step(p); cars.watch(); }
  chain.tick(dt); panel.tick(dt);
}

HWX.boot.push((G) => {
  g = G; panel = new Panel(chain); panel.build(); HWX.rush.panel = panel;
  registerSave('rush', { save: () => best, reset: () => { best.score = best.mult = best.moves = 0; best.n = {}; chain.clear(); panel.hide(); }, load: (d) => { for (const k of ['score', 'mult', 'moves']) best[k] = Math.max(0, +d[k] || 0); for (const k in d.n || {}) if (Number.isFinite(+d.n[k]) && /^[a-z-]{2,24}$/.test(k) && Object.keys(best.n).length < 60) best.n[k] = +d.n[k]; } });
  // hard crashes break the chain; hitting a pursuer is meant to be hard
  const hit = g.onCarImpact; g.onCarImpact = function (e, dv, other, D) {
    try { const me = g.player.vehicle, mine = me && g.player.state === 'car' && (e === me ? other : other === me ? e : undefined); if (mine !== undefined && mine !== false) { if (other || e !== me) cars.touched(e === me ? other : e, dv); if (e === me) { const foe = other && (other.isPolice || other.police || other.hwFoe); if (dv > (foe ? 15 : 8.5) && !me.T.tank) { chain.crash(); cars.air = 0; } } } else if (cars.foes.has(e) && dv > 10) cars.wrecked(e); } catch (x) { console.error('[game] rush', x); }
    return hit.apply(this, arguments);
  };
  const gone = g.police.escape; g.police.escape = function () { const n = peak; peak = 0; const r = gone.apply(this, arguments); if (n) { chain.hit('escape', 'GOT AWAY', 50 + n * 45); tell('escape', { stars: n }); } return r; };
  HWX.tick.push(tick);
});
