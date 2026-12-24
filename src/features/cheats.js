// Cheats: a page in the pause menu (K or the key left of 1 opens it straight away). Every cheat is a button and a word that can be typed.
// Other modules add their own: HWX.cheats.add(group, word, label, (g) => message, stay)   stay: the menu stays open (stars, time of day)
import * as THREE from 'three';
import { HWX } from '../core/hooks.js';
import { GROUPS } from '../world/physics.js';
import { keyName } from '../core/input.js';
import { CAR_TYPES } from '../entities/carmodels.js';

let g = null, said = ''; const LIST = [], groups = ['You', 'Police', 'Cars', 'Military', 'In the air and at sea', 'Places', 'Day and weather'];
const add = (group, word, label, f, stay = false) => { if (!groups.includes(group)) groups.push(group); LIST.push({ group, word: word.toUpperCase(), label, f, stay }); };
const at = () => { const p = g.player; return p.state === 'car' && p.vehicle ? p.vehicle.group.position : p.renderPos; };

// a free place near the player: straight ahead first, then further round and further away. r: how much room it needs, h: how high, null when there is none
export function room(r, from = 5, h = 2.4) {
  const p = at(), c = g.cam.forwardVec(new THREE.Vector3()), a0 = Math.atan2(c.x, c.z), P = g.physics, W = HWX.water, R = P.R, shape = new R.Cylinder(h / 2, r), groups = (0xffff << 16) | GROUPS.STATIC | GROUPS.CAR | GROUPS.PROP, me = g.player.vehicle ? g.player.vehicle.body : undefined;
  for (const d of [from + r * 0.6, from + r, from + r + 5, from + r + 11, from + r + 19, from + r + 30]) for (const a of [0, 0.5, -0.5, 1, -1, 1.7, -1.7, 2.4, -2.4, 3.1]) {
    const x = p.x + Math.sin(a0 + a) * d, z = p.z + Math.cos(a0 + a) * d, G = P.ray(x, p.y + 2.2, z, 0, -1, 0, 6, GROUPS.STATIC); if (!G || G.ny < 0.94) continue; const y = p.y + 2.2 - G.toi; if (W && W.isWater(x, z) && y < W.seaY + 0.05) continue; let ok = true;
    for (let k = 0; ok && k < 8; k++) { const q = (k / 8) * 6.283, e = P.ray(x + Math.sin(q) * r * 0.8, y + 1.5, z + Math.cos(q) * r * 0.8, 0, -1, 0, 4, GROUPS.STATIC); if (!e || Math.abs(1.5 - e.toi) > 0.4) ok = false; } // level ground
    if (!ok || P.world.intersectionWithShape({ x, y: y + 0.5 + h / 2, z }, { x: 0, y: 0, z: 0, w: 1 }, shape, undefined, groups)) continue; // nothing stands there: no pole, no palm, no car
    const dx = x - p.x, dz = z - p.z, l = Math.hypot(dx, dz); if (P.ray(p.x, p.y + 1.3, p.z, dx / l, 0, dz / l, l, GROUPS.STATIC, undefined, me)) continue; // not behind a wall
    return { x, y, z, yaw: a0 + a + Math.PI / 2 };
  }
  return null;
}
HWX.vehicleSize = (t) => (CAR_TYPES[t] ? CAR_TYPES[t].L : 4.6);
const NOROOM = 'There is no room here. Go somewhere more open and try again.';
export function car(type, paint) {
  const p = g.player; if (p.state === 'craft' || p.state === 'swim' || p.state === 'chute') return 'Not here: stand on solid ground first.'; const T = HWX.vehicleSize ? HWX.vehicleSize(type) : 4.6, s = room(T * 0.5 + 0.35, p.state === 'car' ? 5.5 : 3.2); if (!s) return NOROOM;
  for (const v of [...g.vehicles.list]) if (v.fromCheat && v !== p.vehicle && !v.driver && ++count > 5) g.vehicles.remove(v); count = 0;
  const v = g.vehicles.spawn(type, s.x, s.y + 0.05, s.z, s.yaw, { paint }); v.fromCheat = 1; v.hwMine = true; p.lastCar = v; return null;
}
let count = 0;

function run(c) {
  let m; try { m = c.f(g); } catch (x) { console.error('[game] cheat ' + c.word, x); m = 'That did not work.'; }
  g.audio.play('pickup', {}); said = m || c.label; if (m === NOROOM || c.stay) return show(); if (g.paused) g.pause(false); g.hud.notify('Cheat: ' + said);
}
function word(t) { const w = t.trim().toUpperCase().replace(/[\s_-]+/g, ''); if (!w) return; const c = LIST.find((x) => x.word === w); if (c) run(c); else { said = `"${t.trim()}" is not a cheat. The words are on the buttons.`; show(); } }
HWX.cheats = { add, word, run: (w) => word(w), list: LIST, room, car };

// ---------------------------------------------------------------- the page
const CSS = `.ch-in{display:flex;gap:.7em;margin:0 0 1em}.ch-in input{flex:1;min-width:0;max-width:22em;font:700 1.05em Inter,sans-serif;letter-spacing:.06em;text-transform:uppercase;color:#fff;background:#ffffff14;border:1px solid #ffffff3a;border-radius:.45em;padding:.55em .8em}
.ch-say{min-height:1.4em;opacity:.85;margin:-.3em 0 .9em}.ch-g{margin:0 0 1em;break-inside:avoid}.ch-g h3{margin:0 0 .45em}.ch-b{display:flex;flex-wrap:wrap;gap:.45em}
.ch-b button{font:600 .92em/1.15 Inter,sans-serif;color:#fff;background:#ffffff17;border:1px solid #ffffff2c;border-radius:.45em;padding:.55em .75em;cursor:pointer;text-align:left}.ch-b button:hover,.ch-b button:focus-visible{background:#ff4f8b;border-color:#ff8ab3;outline:none}.ch-b small{display:block;font:700 .72em Inter,sans-serif;letter-spacing:.08em;opacity:.62;margin-top:.15em}`;
let box = null;
function show() { if (!box || !box.isConnected) return; const s = box.querySelector('.ch-say'); if (s) s.textContent = said || 'Click a cheat, or type its word and press Enter.'; }
function page(panel) {
  said = ''; panel.innerHTML = '<div class="ch-in"><input type="text" maxlength="24" placeholder="Type a cheat" aria-label="Type a cheat" autocomplete="off" spellcheck="false"><button class="pm-b">Enter</button></div><div class="ch-say"></div><div class="pm-cols"><div></div><div></div></div>'; box = panel;
  const I = panel.querySelector('input'), go = () => { word(I.value); I.value = ''; }; I.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); go(); } else if (e.key !== 'Escape' && e.key !== 'Tab' && !/^Arrow(Up|Down)$/.test(e.key)) e.stopPropagation(); }); panel.querySelector('.ch-in button').addEventListener('click', go);
  const cols = panel.querySelectorAll('.pm-cols>div'), G = groups.map((n) => [n, LIST.filter((c) => c.group === n)]).filter(([, l]) => l.length), all = LIST.length; let n = 0;
  for (const [name, l] of G) {
    const d = document.createElement('div'), h = document.createElement('h3'), b = document.createElement('div'); d.className = 'ch-g'; b.className = 'ch-b'; h.textContent = name; d.append(h, b);
    for (const c of l) { const e = document.createElement('button'), s = document.createElement('small'); e.textContent = c.label; s.textContent = c.word; e.append(s); e.addEventListener('click', () => run(c)); b.append(e); } cols[n < all * 0.48 ? 0 : 1].append(d); n += l.length;
  }
  show();
}
(HWX.tabs ||= {}).cheats = page;
function open() { if (!g || g.state !== 'play' || g.deathT !== undefined) return; if (!g.paused) { if (g.hud.mapOpen) g.hud.toggleMap(false); g.pause(true); } g.hud.showTab('cheats'); const i = g.hud.screens.panel.querySelector('input'); if (i && g.input.device !== 'touch') i.focus(); }
HWX.cheats.open = open;
addEventListener('keydown', (e) => {
  if (e.repeat || e.metaKey || e.ctrlKey || e.altKey || !g || g.state !== 'play') return; const t = e.target; if (t && t.closest && t.closest('input,select,textarea,.sv-win')) return;
  if (e.code === 'Backquote' || e.code === 'IntlBackslash' || keyName(e) === 'k') { e.preventDefault(); if (g.paused && g.hud.screens.last === 'cheats') g.pause(false); else open(); }
});

// ---------------------------------------------------------------- the cheats
const go = (x, z, h, y = null) => { const p = g.player; if (p.state === 'car') p.exitCar(true); if (p.state !== 'foot') return 'Get out first.'; HWX.curtain.take(); const G = g.physics.ray(x, y ?? 40, z, 0, -1, 0, 80, GROUPS.STATIC); p.teleport(new THREE.Vector3(x, (G ? (y ?? 40) - G.toi : 0) + 0.05, z), h); g.cam.yaw = h; return null; };
HWX.cheats.go = go;
add('You', 'HEAL', 'Full health and armour, car repaired', () => { const p = g.player; if (p.state === 'dead') return 'Too late.'; p.health = 100; p.armor = 100; if (p.vehicle) { p.vehicle.repair(); g.hud.carDamage(1); } const c = p.craft; if (c && c.health !== undefined) c.health = c.isPlane ? 100 : 1000; return 'Health and armour are full' + (p.vehicle ? ', and the car is like new.' : '.'); });
add('You', 'TOUGH', 'Nothing can hurt you (on, off)', () => { g.cheats.god = !g.cheats.god; return g.cheats.god ? 'Nothing can hurt you now.' : 'You can be hurt again.'; }, true);
add('You', 'GUNS', 'All weapons and ammunition', () => { const A = HWX.arsenal; for (const id of A.ORDER) A.give(g.player, id, id === 'grenade' ? 10 : 400); return 'All weapons, all loaded.'; });
add('You', 'CASH', '$10,000', () => { g.player.money += 10000; return 'You have $10,000 more.'; }, true);
add('Police', 'MORESTARS', 'One star more', () => { const n = Math.min(5, g.police.wanted + 1); g.police.law.force(n); return n + (n > 1 ? ' stars.' : ' star.'); }, true);
add('Police', 'LESSSTARS', 'One star less', () => { const P = g.police; if (!P.wanted) return 'Nobody is looking for you.'; if (P.wanted === 1) P.clear(); else P.drop(); return P.wanted ? P.wanted + (P.wanted > 1 ? ' stars.' : ' star.') : 'Nobody is looking for you any more.'; }, true);
add('Police', 'NOSTARS', 'No stars', () => { g.police.clear(); return 'Nobody is looking for you any more.'; }, true);
add('Police', 'FIVESTARS', 'Five stars', () => { g.police.law.force(5); return 'Five stars. Good luck.'; }, true);
for (const [w, type, label] of [['SUPERCAR', 'ferrari', 'Supercar'], ['PROTOTYPE', 'concept', 'Prototype X'], ['COUPE', 'coupe', 'Sports coupe'], ['MUSCLE', 'muscle', 'Muscle car'], ['SEDAN', 'sedan', 'Sedan'], ['HATCH', 'hatch', 'Small car'], ['OFFROAD', 'suv', 'Off-road car'], ['PICKUP', 'pickup', 'Pickup'], ['VAN', 'van', 'Van'], ['TAXI', 'taxi', 'Taxi'], ['POLICECAR', 'police', 'Police car']]) add('Cars', w, label, () => car(type) || label + ', ready to drive.');
for (const [w, type, label] of [['JEEP', 'jeep', 'Army off-roader'], ['ARMYTRUCK', 'mtruck', 'Army lorry'], ['TANK', 'tank', 'Tank']]) add('Military', w, label, () => car(type) || label + ': yours, nobody is looking for it.');
add('Military', 'JET', 'Fighter jet, already in the air', () => {
  const p = g.player; if (p.state !== 'foot') return 'Get out first.'; HWX.bigPlanes(true); const J = (HWX.planes || []).filter((q) => q.S.id === 'razor' && !q.pilot && !q.bot), j = J.find((q) => q.dead || q.mode === 'park') || J[0]; if (!j) return 'All jets are in use.';
  const y = g.cam.yaw, V = THREE.Vector3; HWX.curtain.take(); j.reset(); j.mine = true; const x = p.renderPos.x, h = Math.max(300, p.renderPos.y + 220), z = p.renderPos.z; j.pos.set(x, h, z); HWX.planeEnter(j); j.entering = null; j.pos.set(x, h, z); j.q.setFromAxisAngle(new V(0, 1, 0), y); j.vel.set(Math.sin(y) * 140, 0, Math.cos(y) * 140); j.pPos.copy(j.pos); j.pQ.copy(j.q); j.ctl.thr = 0.7; j.airborne(); j.syncBody(true); return 'Left mouse: gun, Space: missile.';
});
add('Military', 'GUNSHIP', 'Army helicopter', () => { if (g.player.state === 'craft') return 'You are in one already.'; const s = room(6.2, 4, 5); if (!s) return NOROOM; const h = HWX.heli.bring(s.x, s.y, s.z, s.yaw, 'army'); h.mine = true; return 'It has a gun and rockets.'; });
add('In the air and at sea', 'CHOPPER', 'Helicopter', () => { if (g.player.state === 'craft') return 'You are in one already.'; const s = room(6.2, 4, 5); if (!s) return NOROOM; HWX.heli.bring(s.x, s.y, s.z, s.yaw); return 'A helicopter is waiting for you.'; });
for (const [w, label, x, z, h, y] of [['AIRPORT', 'Airport', -1260, 151.6, Math.PI, 3], ['ARMYBASE', 'Army base, at the gate', -936, -246, -Math.PI / 2], ['FUNLAND', 'Funland', -946, 246, 0], ['SPEEDWAY', 'Speedway', -1290, 250, 0], ['HARBOUR', 'Old Quay: fast boats', -796, -448, -Math.PI / 2], ['MARINA', 'Palm Grove marina: yachts', -120, 838, 0], ['DOWNTOWN', 'Downtown', -400, -560, 0]]) add('Places', w, label, () => go(x, z, h, y) || label + '.');
add('Places', 'BEACH', 'Beach', () => go(405.5, 26, -Math.PI / 2) || 'The beach.');
for (const [w, label, h] of [['MORNING', 'Morning', 7.5], ['NOON', 'Noon', 12.5], ['SUNSET', 'Sunset', 18.6], ['NIGHT', 'Night', 23]]) add('Day and weather', w, label, () => { g.sky.hour = h; return label + '.'; }, true);
add('Day and weather', 'RAIN', 'Rain (on, off)', () => { const R = HWX.rain; if (R.left > 0) { R.stop(); return 'The rain will stop.'; } R.now(180); return 'It is going to rain.'; }, true);

HWX.boot.push((G) => {
  g = G; const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
  const T = g.hud.screens && g.hud.screens.tabs, b = document.createElement('button'); if (T) { b.dataset.t = 'cheats'; b.textContent = 'CHEATS'; T.insertBefore(b, T.querySelector('[data-t=credits]')); }
  const o0 = g.hud.screens.openOver.bind(g.hud.screens), c0 = g.hud.screens.closeOver.bind(g.hud.screens); g.hud.screens.openOver = (t) => { b.style.display = 'none'; o0(t); }; g.hud.screens.closeOver = () => { b.style.display = ''; c0(); }; // over the title there is no game yet
});
