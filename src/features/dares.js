// Today's dares: three small challenges out of a big pool, never the ones from last time. New ones in every session, and ten minutes after all three are done. They are counted from what the rush sees (features/rush.js),
// so the player just plays and they fall into his lap; the phone shows how far he is. All three done = a bonus.
//   HWX.dares.note(kind, what)    'toy' id · 'rival' id · anything another module wants to count: { t: 'note', kind } in the pool
import { HWX } from '../core/hooks.js';
import { registerSave } from '../core/save.js';

const MISS = /^(near|head|cop|squeeze)$/, lv = () => HWX.life.repLv(), min = (n) => () => lv() >= n;
// n: how often · hit(type, info): 1 or more when it counts · sec: all of it within so many seconds · one: within one chain · pay: [cash, rep] · if: only when he can do it
const POOL = [
  { id: 'near5', text: '5 near misses in 30 seconds', n: 5, sec: 30, hit: (t, m) => t === 'move' && MISS.test(m.id), pay: [700, 7] },
  { id: 'head3', text: '3 head-on dodges in one chain', n: 3, one: 1, hit: (t, m) => t === 'move' && m.id === 'head', pay: [900, 8] },
  { id: 'thread', text: 'Thread between two cars', n: 1, hit: (t, m) => t === 'move' && m.id === 'squeeze', pay: [600, 6] },
  { id: 'drift5', text: 'One drift of 5 seconds', n: 1, hit: (t, m) => t === 'move' && m.id === 'drift' && m.sec >= 5, pay: [700, 7] },
  { id: 'drift4', text: '4 drifts in a minute', n: 4, sec: 60, hit: (t, m) => t === 'move' && m.id === 'drift', pay: [600, 6] },
  { id: 'donut', text: '2 doughnuts in 20 seconds', n: 2, sec: 20, hit: (t, m) => t === 'move' && m.id === 'donut', pay: [600, 6] },
  { id: 'times6', text: 'Bring a chain to ×6', n: 1, hit: (t, m) => t === 'move' && m.mult >= 6, pay: [900, 8] },
  { id: 'bank2k', text: 'Bank 2,000 points at once', n: 1, hit: (t, m) => t === 'bank' && m.score >= 2000, pay: [1000, 9] },
  { id: 'bank3', text: 'Bank 3 chains of 500 without a crash', n: 3, hit: (t, m) => (t === 'lost' ? -9 : t === 'bank' && m.score >= 500 ? 1 : 0), pay: [900, 8] },
  { id: 'wrong', text: '12 seconds on the wrong side, in all', n: 12, hit: (t, m) => (t === 'move' && m.id === 'wrong' ? m.sec : 0), pay: [700, 7] },
  { id: 'air', text: 'Fly 1.5 seconds with a car', n: 1, hit: (t, m) => t === 'move' && m.id === 'air' && HWX.rush.cars.landed >= 1.5, pay: [700, 7] },
  { id: 'flat', text: 'Flat out for 6 seconds', n: 1, hit: (t, m) => t === 'move' && m.id === 'speed' && m.sec >= 6, pay: [600, 6] },
  { id: 'hb3', text: '3 handbrake turns in a minute', n: 3, sec: 60, hit: (t, m) => t === 'move' && (m.id === 'hbturn' || m.id === 'jturn'), pay: [800, 7] },
  { id: 'two', text: 'Drive on two wheels', n: 1, hit: (t, m) => t === 'move' && m.id === 'two', pay: [800, 8] },
  { id: 'down2', text: 'Take down 2 police cars in one chase', n: 2, hit: (t, m) => (t === 'escape' ? -9 : t === 'move' && m.id === 'takedown' ? 1 : 0), pay: [1000, 9] },
  { id: 'esc3', text: 'Get away from 3 stars', n: 1, hit: (t, m) => t === 'escape' && m.stars >= 3, pay: [1100, 9] },
  { id: 'esc2', text: 'Get away from the police twice', n: 2, hit: (t) => t === 'escape', pay: [900, 8] },
  { id: 'low8', text: 'Fly very low for 8 seconds', n: 1, hit: (t, m) => t === 'move' && m.id === 'low' && m.sec >= 8, pay: [900, 8] },
  { id: 'under', text: 'Fly under something', n: 1, hit: (t, m) => t === 'move' && m.id === 'under', pay: [900, 8] },
  { id: 'gap', text: 'Fly between two towers', n: 1, hit: (t, m) => t === 'move' && (m.id === 'gap' || m.id === 'knife'), pay: [900, 8] },
  { id: 'roof', text: 'Land on a roof', n: 1, hit: (t, m) => t === 'move' && (m.id === 'roof' || (m.id === 'precise' && /ROOF/.test(m.label))), pay: [900, 8] },
  { id: 'pull', text: 'Open the parachute below 60 metres', n: 1, hit: (t, m) => t === 'move' && m.id === 'pull', pay: [900, 8] },
  { id: 'sea', text: 'Jump with a boat', n: 1, hit: (t, m) => t === 'move' && m.id === 'sea', pay: [800, 7] },
  { id: 'matador', text: 'On foot: let a fast car just miss you', n: 1, hit: (t, m) => t === 'move' && m.id === 'matador', pay: [600, 6] },
  { id: 'six', text: '5 different moves in one chain', n: 1, hit: (t, m) => (t === 'bank' || t === 'lost') && m.kinds >= 5, pay: [1000, 9] },
  { id: 'king', text: 'Beat a rival', n: 1, if: min(1), hit: (t, m) => t === 'note' && m.kind === 'rival', pay: [900, 9] },
  { id: 'oil', text: 'Send a police car spinning on oil', n: 1, if: min(3), hit: (t, m) => t === 'move' && m.id === 'oiled', pay: [800, 7] },
  { id: 'plates', text: 'Lose a star with new plates', n: 1, if: min(4), hit: (t, m) => t === 'move' && m.id === 'new-face', pay: [800, 7] },
  { id: 'horn', text: 'Blow a police car away with the horn', n: 1, if: min(6), hit: (t, m) => t === 'move' && m.id === 'shockwave', pay: [800, 7] },
  { id: 'over', text: 'Leapfrog a car', n: 1, if: min(8), hit: (t, m) => t === 'move' && m.id === 'leapfrog', pay: [800, 7] },
  { id: 'roll', text: 'A barrel roll, down on the wheels', n: 1, if: min(8), hit: (t, m) => t === 'move' && m.id === 'roll', pay: [1000, 9] },
];
const D = { list: [], last: [], done: 0, all: false }; let g = null, clock = 0, told = false, fresh = 0;
const draw = () => { const free = POOL.filter((d) => !D.last.includes(d.id) && (!d.if || d.if())), group = (d) => (/^(low8|under|gap|roof|pull|sea)$/.test(d.id) ? 'air' : /^(esc|down)/.test(d.id) ? 'cop' : d.id.slice(0, 4)); D.list = []; while (D.list.length < 3 && free.length) { const d = free.splice(Math.floor(Math.random() * free.length), 1)[0]; if (D.list.some((x) => group(x.d) === group(d))) continue; D.list.push({ d, k: 0, at: [], done: false }); } D.last = D.list.map((x) => x.d.id); D.all = false; };

function see(type, m) {
  if (!g || !D.list.length) return; for (const x of D.list) { if (x.done) continue; const d = x.d; if (d.one && (type === 'bank' || type === 'lost')) { x.k = 0; continue; } let v = +d.hit(type, m || {}) || 0; if (!v) continue; if (v < 0) { x.k = 0; x.at.length = 0; continue; }
    if (d.sec) { x.at.push(clock); while (x.at.length && clock - x.at[0] > d.sec) x.at.shift(); x.k = x.at.length; } else x.k += v; if (x.k < d.n) continue; x.k = d.n; x.done = true; D.done++; HWX.life.award(d.pay[0], d.pay[1], 0, `Dare: ${d.text}`); g.audio.play('rush_bank', { vol: 1 }); if (D.list.every((q) => q.done) && !D.all) { D.all = true; fresh = 600; g.hud.later.set('dares', 2.2, () => { HWX.life.award(1500, 15, 0, 'All three dares'); g.hud.big('ALL THREE DARES', '$1,500 on top. Three new ones in ten minutes.', true); g.audio.play('mission_pass', {}); }); } }
}
HWX.dares = { get list() { return D.list; }, get all() { return D.all; }, POOL, D, draw, see, note: (kind, what) => see('note', { kind, what }), progress: (x) => (x.d.sec && !x.done ? ((x.at = x.at.filter((t) => clock - t <= x.d.sec)), (x.k = x.at.length)) : x.k) / x.d.n };

HWX.boot.push((G) => { g = G; HWX.rush.on(see); registerSave('dares', { save: () => ({ last: D.last, done: D.done }), reset: () => { D.last = []; D.list = []; D.done = 0; told = false; }, load: (d) => { D.last = Array.isArray(d.last) ? d.last.filter((x) => typeof x === 'string').slice(0, 3) : []; D.done = Math.max(0, +d.done || 0); D.list = []; } }); });
HWX.tick.push((G, dt) => { if (!g || g.state !== 'play' || g.paused || !(dt > 0)) return; clock += dt; if (!D.list.length) draw(); if (D.all && (fresh -= dt) <= 0) { draw(); g.hud.feed('Three new dares: <b>N</b>', 'phone', 6); } if (!told && clock > 75 && HWX.life.repLv() >= 1 && !g.police.wanted && !(HWX.offer && HWX.offer.now) && !HWX.life.ev) { told = true; g.hud.help('Three dares are waiting on your phone: <b>N</b>', 5); } });
