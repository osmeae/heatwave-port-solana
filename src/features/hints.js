// The first minutes: one short hint at a time, shown when it matters, gone as soon as the player has done it, and never shown again.
// Learned hints are remembered on this device. Also here: the first goal, and the "get in" sign next to vehicles.
import { HWX } from '../core/hooks.js';
import { say, situation, translate } from '../game/prompts.js';
import { rideAt } from '../game/rides.js';

const KEY = 'hwHints';
let g = null, S = null, cur = null, gap = 0, clock = 0, near = null, nearT = 0, stillT = 0, carsIn = 0, lastY = null, lastSit = '', on = false;
const read = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };
const write = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch {} };
// what the player has done so far in this session
const D = { t: 0, sit: 0, look: 0, walk: 0, run: 0, drive: 0, steer: 0, hand: 0, cam: 0, radio: 0, out: 0, aim: 0, shot: 0, reload: 0, swap: 0, jobs: 0, phone: 0, fast: 0, dive: 0, boat: 0, stop: 0, jump: 0 };

const armed = () => HWX.weapon && HWX.weapon.kind === 'gun';
// id, where, when it matters, when it is done, words for keys and controller, words for touch, seconds on screen at most
const LESSONS = [
  ['look', 'foot', () => 1, () => D.look > 0.9, '[mouse] to look around', 'Drag on the right side to look around', 14],
  ['walk', 'foot', () => 1, () => D.walk > 4, '[wasd] to walk', 'Left thumb to walk', 14],
  ['run', 'foot', () => D.walk > 6, () => D.run > 1.2, 'Hold [shift] to run', 'Push your thumb all the way to run', 12],
  ['gas', 'car', () => 1, () => D.drive > 2, '[w] to drive, [s] to brake', 'Hold [t:GAS] to drive, [t:BRAKE] to stop', 14],
  ['steer', 'car', () => D.drive > 2, () => D.steer > 1.2, '[a/d] to steer', 'Left thumb to steer', 10],
  ['hand', 'car', () => D.drive > 12 && speed() > 11, () => D.hand > 0.25, 'Tap [space] in tight turns', 'Tap [t:DRIFT] in tight turns', 8],
  ['out', 'car', () => D.drive > 5 && D.stop > 3.5, () => D.out > 0, '[f] to get out', 'Tap [t:EXIT] to get out', 8],
  ['view', 'car', () => D.drive > 40, () => D.cam > 0, '[v] changes the view', '[t:CAM] changes the view', 7],
  ['radio', 'car', () => D.drive > 60, () => D.radio > 0, '[r] changes the radio station', '[t:RADIO] changes the station', 7],
  ['aim', 'foot', () => armed(), () => D.aim > 0.4 && D.shot > 0, () => (g.input.trackpad && g.input.device === 'keys' ? 'Tap [t] to aim, [left click] to shoot' : 'Hold [right click] to aim, [left click] to shoot'), 'Tap [t:AIM] to aim, [t:FIRE] to shoot', 12],
  ['reload', 'foot', () => armed() && g.player.ammo.reserve > 0 && g.player.ammo.clip <= Math.max(1, HWX.arsenal.W[g.player.weapon].clip * 0.25), () => D.reload > 0, '[r] to reload', '[t:RELOAD] to reload', 8],
  ['swap', 'foot', () => D.shot > 0 && g.player.hwOwn && g.player.hwOwn.size > 2, () => D.swap > 1, '[scroll] for the next weapon, hold [q] to see them all', 'Tap [t:WEAPON] for the next one, hold it to see them all', 9],
  ['boat', 'boat', () => 1, () => D.boat > 3, '[w] to go, [a/d] to steer', 'Hold [t:GAS] to go, left thumb to steer', 10],
  ['fast', 'swim', () => D.sit > 2, () => D.fast > 1, 'Hold [shift] to swim faster', 'Push your thumb all the way to swim faster', 8],
  ['dive', 'swim', () => D.sit > 9, () => D.dive > 0.6, 'Hold [c] to dive', 'Hold [t:DIVE] to dive', 8],
  ['climb', 'swim', () => D.sit > 18, () => 0, '[space] at a ladder or a low edge to climb out', '[t:UP] at a ladder or a low edge to climb out', 8],
  ['map', 'foot car', () => calm() && (D.t > 170 || (g.missions.done.length > 0 && !busy())), () => g.hud.mapUsed, '[m] opens the map. Set a marker and follow the line', '[t:MAP] opens the map. Set a marker and follow the line', 9],
  ['isla', 'foot car', () => calm() && !busy() && D.t > (S.map ? 25 : 230), () => g.player.renderPos.x < -880 && g.player.renderPos.z > 120, 'New on Isla Brava: race track and funfair. Drive west over the bridge, [m] shows the way', 'New on Isla Brava: race track and funfair. Drive west over the bridge, [t:MAP] shows the way', 11],
  ['jobs', 'foot car', () => calm() && !busy() && (D.t > 260 || g.missions.done.length > 0) && S.map, () => D.jobs > 0, '[j] shows all jobs in the city', '[t:JOBS] shows all jobs in the city', 9],
  ['phone', 'foot car', () => calm() && !busy() && D.t > 420, () => D.phone > 0, '[n] opens your phone: money, your name in the city, places to go', '[t:PHONE] shows money, your name in the city and places to go', 9],
];
const FOOT = { jobs: 1, phone: 1 }; // buttons a phone shows only while walking
const speed = () => (g.player.vehicle ? Math.abs(g.player.vehicle.speed) : 0), calm = () => g.police.wanted === 0, busy = () => !!(g.missions.active || g.missions.hwAct);

const H = (HWX.hints = {
  get near() { return near; },
  // called when play starts. back = a saved game goes on
  start(back, played) {
    S = read(); on = true; D.t = 0; gap = back ? 6 : 1.4; const G = g.missions.defs[0];
    if (back && played > 900 && !S.walk) { for (const k of ['look', 'walk', 'run', 'gas', 'steer', 'goal']) S[k] = 9; write(); } // played before hints existed
    if (!back) g.hud.big('PORT SOLANA', 'Make a name for yourself', true);
    H.goalAt = !g.missions.done.length && !S.goal && G ? { x: G.x, z: G.z, kind: 'checkpoint', text: 'First job: walk into the <b>yellow light</b>' } : null;
  },
  reset() { S = {}; write(); D.walk = D.look = D.run = D.drive = D.steer = 0; g.settings.hints = true; g.persist(); },
  learned: (id) => !!(S && S[id] >= 9),
  lessons: LESSONS,
});
const learn = (id) => { S[id] = 9; write(); };

function watch(dt) {
  const p = g.player, I = g.input, c = g.cam, sit = situation(g); D.t += dt; if (sit !== lastSit) { if (lastSit === 'car' && sit === 'foot') D.out++; if (sit === 'car') carsIn++; lastSit = sit; D.sit = 0; } D.sit += dt;
  if (lastY !== null && c.lastLook < 0.05) D.look += Math.min(0.3, Math.abs(c.yaw - lastY)); lastY = c.yaw; const v = p.vehicle, sp = Math.hypot(p.vel.x, p.vel.z);
  if (p.state === 'foot') { if (sp > 0.8) D.walk += sp * dt; if (sp > 5.2) D.run += dt; if (p.aiming) D.aim += dt; if (D.clip !== undefined && p.ammo.clip < D.clip && D.wpn === p.weapon) D.shot++; if (p.hwRl > 0) D.reload++; if (D.wpn && D.wpn !== p.weapon) D.swap++; D.clip = p.ammo.clip; D.wpn = p.weapon; stillT = sp < 0.3 ? stillT + dt : 0; }
  if (p.state === 'car' && v) { const s = Math.abs(v.speed); if (s > 3) { D.drive += dt; D.steer += Math.abs(v.steer) * dt; } D.stop = s < 0.6 ? D.stop + dt : 0; if (v.handbrake && s > 7) D.hand += dt; if (D.mode !== undefined && D.mode !== c.carMode) D.cam++; D.mode = c.carMode; const st = g.audio.station; if (D.st !== undefined && D.st !== st) D.radio++; D.st = st; } else D.st = D.mode = undefined;
  if (sit === 'swim') { if (I.down('shift') || I.down('sprint')) D.fast += dt; if (I.down('c') || I.down('dive')) D.dive += dt; } if (sit === 'boat' && p.craft && Math.hypot(p.craft.vx, p.craft.vz) > 2) D.boat += dt;
  if (HWX.mis && HWX.mis.jobsOpen) D.jobs++; if (HWX.life && HWX.life.isPhoneOpen && HWX.life.isPhoneOpen()) D.phone++;
}

function show(l) { const t = g.input.device === 'touch' ? l[5] : l[4]; cur = { l, t: 0, dev: g.input.device }; paint(typeof t === 'function' ? t() : t); }
function paint(t) { g.hud.helpRaw = null; g.hud.card(say(t), 'hint'); }

// ---------------- the sign next to something you can get into ----------------
const findNear = (p) => rideAt(p);

HWX.boot.push((G) => {
  g = G; S = read();
  // the tips of the flight display use the same symbols
  const wrap = () => { const F = HWX.flightHud; if (F && !F.uiTip) { F.uiTip = 1; const T = F.tip.bind(F); F.tip = (k, html, ...r) => T(k, translate(html), ...r); } }; H.wrap = wrap;
  G.input.changed.push(() => { if (cur) show(cur.l); });
});
HWX.tick.push((G, dt) => {
  if (G.state !== 'play' || !on) return; watch(dt); if (!H.wrapped && HWX.flightHud) { H.wrapped = 1; H.wrap(); }
  const p = G.player, hud = G.hud, hints = G.settings.hints !== false;
  if ((nearT -= dt) <= 0) { nearT = 0.12; near = G.deathT === undefined && !hud.cursor ? findNear(p) : null; }
  if (near) { const show1 = near.kind !== 'car' || (hints && carsIn < 3 && !S.enter) || stillT > 0.7; if (show1) hud.prompt('enter', `<b>E</b> ${near.name || 'Get in'}`, 0.3); } if (carsIn >= 3 && !S.enter) learn('enter');
  // the browser keeps the mouse until the next click
  const I = G.input; if (I.wasLocked && !I.locked && I.wantLock()) { if ((H.freeT = (H.freeT || 0) + dt) > 0.7 && !near) hud.prompt('mouse', '<b>left click</b> to look around', 0.3); } else H.freeT = 0;

  // the first goal, until the first job starts
  const goal = H.goalAt; if (goal) { if (G.missions.active || G.missions.hwAct || D.t > 480) { H.goalAt = hud.goal = null; learn('goal'); } else if (!hud.goal && (S.run >= 9 || D.t > 16 || p.state !== 'foot')) hud.goal = goal; }

  if ((clock -= dt) > 0) return; const step = 0.1; clock = step; if (!hints) { if (cur) { cur = null; hud.hideHelp(); } return; }
  if (cur && hud.cardOf !== 'hint') { cur = null; gap = 5; return; } // another message took the place: it may stay, and the hint comes back later
  if (cur) {
    cur.t += step; const [id, where, , done, , , max] = cur.l;
    if (done()) { learn(id); cur = null; gap = 1.1; hud.el.help.classList.add('done'); hud.later.set('help', 0.65, () => hud.hideHelp()); return; }
    if (!where.includes(situation(G)) || G.deathT !== undefined || cur.t > max) { S[id] = Math.min(8, (S[id] || 0) + (cur.t > max ? 3 : 0)); if (S[id] >= 6) learn(id); else write(); cur = null; gap = 4; hud.hideHelp(); } return;
  }
  if ((gap -= step) > 0 || G.deathT !== undefined || p.state === 'enter' || hud.v.help || hud.cursor || HWX.arsenal.S.wheel) return; const sit = situation(G);
  for (const l of LESSONS) { const [id, where, when, done] = l; if (S[id] >= 9 || !where.split(' ').includes(sit) || (FOOT[id] && sit !== 'foot' && g.input.device === 'touch')) continue; if (done()) { learn(id); continue; } if (when()) { show(l); return; } }
});
