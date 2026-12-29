// Cheats: a page in the pause menu (K or the key left of 1 opens it straight away). Every cheat is a button and a word that can be typed.
// Other modules add their own: HWX.cheats.add(group, word, label, (g) => message, { stay, on })
//   stay: the menu stays open (stars, time of day)      on(): is it switched on right now? The button shows it
// A cheat does what its button says wherever the player is: what has no room beside him is put in the nearest street, an aircraft is already in the air
// with him in it. When it really cannot be done the answer says what to do instead.
import * as THREE from 'three';
import { HWX } from '../core/hooks.js';
import { GROUPS } from '../world/physics.js';
import { keyName } from '../core/input.js';
import { CAR_TYPES } from '../entities/carmodels.js';
import { carSpot, clearTraffic, siteAt } from '../game/safespot.js';
import { getOff } from './west/rides.js';
import { inFort } from '../world/fort.js';

let g = null, said = ''; const LIST = [], groups = ['You', 'Police', 'Cars', 'Military', 'In the air and at sea', 'Places', 'Day and weather'], V = () => new THREE.Vector3(), NOTURN = { x: 0, y: 0, z: 0, w: 1 };
const add = (group, word, label, f, o = {}) => { if (!groups.includes(group)) groups.push(group); LIST.push({ group, word: word.toUpperCase(), label, f, stay: o === true || !!o.stay, on: o.on || null }); };
const at = () => { const p = g.player; return p.state === 'car' && p.vehicle ? p.vehicle.group.position : p.renderPos; };

// ---------- where there is room ----------
const people = (x, z, r) => g.peds.list.some((q) => q.alive !== false && Math.hypot(q.pos.x - x, q.pos.z - z) < r + 0.45);
// a free place near the player (or near `base`): straight ahead first, then further round and further away. r: how much room it needs, h: how high, null when there is none
export function room(r, from = 5, h = 2.4, base = null) {
  const p = base || at(), c = g.cam.forwardVec(V()), a0 = Math.atan2(c.x, c.z), P = g.physics, W = HWX.water, R = P.R, shape = new R.Cylinder(h / 2, r), groups = (0xffff << 16) | GROUPS.STATIC | GROUPS.CAR | GROUPS.PROP, me = g.player.vehicle ? g.player.vehicle.body : undefined;
  for (const d of [from + r * 0.6, from + r, from + r + 5, from + r + 11, from + r + 19, from + r + 30]) for (const a of [0, 0.5, -0.5, 1, -1, 1.7, -1.7, 2.4, -2.4, 3.1]) {
    const x = p.x + Math.sin(a0 + a) * d, z = p.z + Math.cos(a0 + a) * d, G = P.ray(x, p.y + 2.2, z, 0, -1, 0, 6, GROUPS.STATIC); if (!G || G.ny < 0.94) continue; const y = p.y + 2.2 - G.toi; if (W && W.isWater(x, z) && y < W.seaY + 0.05) continue; let ok = true;
    for (let k = 0; ok && k < 8; k++) { const q = (k / 8) * 6.283, e = P.ray(x + Math.sin(q) * r * 0.8, y + 1.5, z + Math.cos(q) * r * 0.8, 0, -1, 0, 4, GROUPS.STATIC); if (!e || Math.abs(1.5 - e.toi) > 0.4) ok = false; } // level ground
    if (!ok || people(x, z, Math.min(r, 3.4)) || P.world.intersectionWithShape({ x, y: y + 0.5 + h / 2, z }, NOTURN, shape, undefined, groups)) continue; // nothing stands there: no pole, no palm, no car, nobody
    const dx = x - p.x, dz = z - p.z, l = Math.hypot(dx, dz); if (!base && P.ray(p.x, p.y + 1.3, p.z, dx / l, 0, dz / l, l, GROUPS.STATIC, undefined, me)) continue; // not behind a wall
    if (!base && siteAt(x, y + 0.5, z) !== siteAt(p.x, p.y + 0.5, p.z)) continue; // not into a shop from the street
    return { x, y, z, yaw: a0 + a + Math.PI / 2 };
  }
  return null;
}
HWX.vehicleSize = (t) => (CAR_TYPES[t] ? CAR_TYPES[t].L : 4.6);
const inAir = (p) => !!(HWX.flying && HWX.flying(p)) || !!(HWX.chute && HWX.chute.active(p));
// look at what has just arrived: otherwise it may stand behind his back
function face(x, z) { const p = g.player, P = at(), a = Math.atan2(x - P.x, z - P.z); if (p.state === 'foot' && Math.abs(Math.atan2(Math.sin(a - g.cam.yaw), Math.cos(a - g.cam.yaw))) > 0.45) g.cam.yaw = a; }

let count = 0;
export function car(type, paint) {
  const p = g.player, T = CAR_TYPES[type] || CAR_TYPES.sedan, P = at(); if (inAir(p)) return 'You are in the air. Land first, then a car can stand next to you.'; if (p.state === 'swim' || (p.state === 'craft' && p.craft.isBoat)) return 'You are on the water. Go ashore first, or take the SPEEDBOAT.'; if (p.state === 'ride') return 'Get off the ride first.';
  const site = p.state === 'car' ? null : siteAt(P.x, P.y + 0.5, P.z), out = site && site.W ? site.W.P(0, 0.2, -2.2) : null, base = out ? { x: out[0], y: 0.2, z: out[2] } : null, r = T.L * 0.5 + 0.35; // from inside a shop: in front of its door
  let s = room(r, base ? 0.5 : p.state === 'foot' ? 3.2 : 5.5, 2.4, base), far = !!base; if (!s) { const w = base || P; s = carSpot(g, { x: w.x, y: Math.max(0.1, w.y), z: w.z, yaw: g.cam.yaw }, T, false); if (s) { clearTraffic(g, s.x, s.z, r + 3); far = true; } } if (!s) return 'There is no street near you for it. Go somewhere more open and try again.';
  // six of them may stand around: the oldest one goes, best one that nobody is looking at
  const old = g.vehicles.list.filter((v) => v.fromCheat && v !== p.vehicle && !v.driver).sort((a, b) => a.fromCheat - b.fromCheat); while (old.length > 5) { const i = Math.max(0, old.findIndex((v) => v.group.position.distanceTo(P) > 45)); g.vehicles.remove(old.splice(i, 1)[0]); }
  const v = g.vehicles.spawn(type, s.x, s.y + 0.05, s.z, s.yaw, { paint }); v.fromCheat = ++count; v.hwMine = true; p.lastCar = v; if (!base) face(s.x, s.z); far = far && Math.hypot(s.x - P.x, s.z - P.z); return { far: base ? 'out' : far > 14 ? Math.round(far) : 0 };
}
const give = (type, what) => { const r = car(type); return typeof r === 'string' ? r : what + (r.far === 'out' ? ': it waits outside in the street.' : r.far ? `: it stands in the street, ${r.far} m away.` : '.'); };

// ---------- out of whatever he sits in, swims in or hangs under: afterwards he stands there unhurt and can be put somewhere else ----------
function free() {
  const p = g.player, god = g.cheats.god, C = HWX.chute; if (p.state === 'dead' || g.deathT !== undefined) return false; g.cheats.god = true;
  try {
    if (p.state === 'busted') return false; if (C && C.S.on) C.end(p); if (p.state === 'ride') getOff(p); if (p.state === 'enter') p.forceOut(); const c = p.craft, v = p.vehicle;
    if (p.state === 'car' && v) { if (!v.kinematic) { v.body.setLinvel({ x: 0, y: 0, z: 0 }, true); v.body.setAngvel({ x: 0, y: 0, z: 0 }, true); } p.exitCar(true); }
    else if (p.state === 'craft' && c) { if (c.isBoat) HWX.boat.exit(p); else if (c.isPlane) { if (c.mode === 'air' || c.mode === 'water') c.reset(); else c.ejectPilot(false); } else HWX.heli.out(p); if (C) C.end(p); }
    if (p.state === 'down') p.getUp(); if (p.state === 'swim') { p.state = 'foot'; p.collider.setEnabled(true); }
  } finally { g.cheats.god = god; }
  p.c.drive = null; p.leaving = null; p.vel.set(0, 0, 0); p.vy = 0; p.hwBail = 0; return p.state === 'foot' && !p.craft;
}

// ---------- helicopters: beside him where they have room, else in the air with him at the controls ----------
function roofs(x, z) { let y = 0; for (const [a, b] of [[0, 0], [9, 0], [-9, 0], [0, 9], [0, -9], [6.5, 6.5], [-6.5, 6.5], [6.5, -6.5], [-6.5, -6.5]]) { const h = g.physics.ray(x + a, 420, z + b, 0, -1, 0, 440, GROUPS.STATIC); if (h) y = Math.max(y, 420 - h.toi); } return y; }
function heli(liv, name, extra) {
  const p = g.player, c = p.craft, up = inAir(p); if (p.state === 'craft' && !c.isPlane && !c.isBoat && c.liv === liv) { HWX.heli.mend(c); return `${name}: repaired${liv === 'army' ? ' and loaded' : ''}.`; }
  const P = at().clone(), wet = p.state === 'swim' || (p.state === 'craft' && c.isBoat), s = up || wet || p.state === 'ride' || siteAt(P.x, P.y + 0.5, P.z) ? null : room(6.2, 4, 5); if (s) { HWX.heli.bring(s.x, s.y, s.z, s.yaw, liv); face(s.x, s.z); return `${name}, right here.${extra}`; }
  const yaw = up && c ? (c.isPlane ? c.attitude().yaw : c.yawA) : g.cam.yaw, v = up && c && c.vel ? c.vel.clone().clampLength(0, 45) : null; HWX.curtain.take(); if (!free()) return 'Not now.'; const y = Math.max(roofs(P.x, P.z) + 16, up ? P.y : 0);
  const h = HWX.heli.bring(P.x, y, P.z, yaw, liv); HWX.heli.lift(h, p, P.x, y, P.z, yaw, v); g.cam.yaw = yaw; g.cam.pitch = 0.2; return `${name}: ${up ? 'you are in it.' : 'it cannot land here, so you are flying it already.'}${extra}`;
}
// a plane that is already in the air
function plane(id, name, y0, sp, thr, extra) {
  const p = g.player, c = p.craft; if (p.state === 'craft' && c.isPlane && c.S.id === id && c.mode === 'air') { c.health = 100; c.engineK = 1; c.engineOn = true; c.arms = undefined; return `${name}: repaired${extra ? ' and loaded' : ''}.`; }
  HWX.bigPlanes(true); const J = (HWX.planes || []).filter((q) => q.S.id === id && !q.pilot && !q.bot), j = J.find((q) => q.dead || q.mode === 'park') || J[0]; if (!j) return `${name}: all of them are in use.`;
  const y = g.cam.yaw, P = at().clone(), h = Math.max(y0, P.y + 60, roofs(P.x, P.z) + 90); HWX.curtain.take(); if (!free()) return 'Not now.'; j.reset(); j.mine = true; j.pos.set(P.x, h, P.z); HWX.planeEnter(j); j.entering = null; j.launch(P.x, h, P.z, y, sp, thr); return `${name}: you are flying it already.${extra}`;
}
const touch = () => !!(g.touch && g.touch.enabled);

// ---------- running one ----------
function run(c) {
  let m; try { m = c.f(g); } catch (x) { console.error('[game] cheat ' + c.word, x); m = 'That did not work.'; }
  g.audio.play('pickup', {}); said = m || c.label; if (c.stay && g.paused) return show(); g.input.pressed.clear(); g.input.touch.pressed.clear(); // (Enter on a button must not get him into a car as well)
  if (g.paused) g.pause(false); g.hud.notify(said, 'star');
}
const plain = (t) => String(t).toUpperCase().replace(/[^A-Z0-9]+/g, ''), ALSO = { HELI: 'CHOPPER', HELICOPTER: 'CHOPPER', ARMYHELI: 'GUNSHIP', ATTACKHELICOPTER: 'GUNSHIP', FIGHTER: 'JET', PLANE: 'STUNTPLANE', BOAT: 'SPEEDBOAT', PARACHUTE: 'SKYDIVE', MONEY: 'CASH', HEALTH: 'HEAL', ARMOUR: 'HEAL', ARMOR: 'HEAL', REPAIR: 'HEAL', WEAPONS: 'GUNS', AMMO: 'GUNS', GOD: 'TOUGH', GODMODE: 'TOUGH', STARS: 'MORESTARS', POLICE: 'POLICECAR', TRUCK: 'ARMYTRUCK', DAY: 'NOON', ARMY: 'ARMYBASE' };
function word(t) {
  const w = plain(t); if (!w) return; const c = LIST.find((x) => x.word === w) || LIST.find((x) => plain(x.label) === w) || LIST.find((x) => x.word === ALSO[w]); if (c) return run(c);
  let near = []; for (let n = w.length; n > 2 && !near.length; n--) { const q = w.slice(0, n); near = LIST.filter((x) => x.word.includes(q) || plain(x.label).includes(q)).slice(0, 3).map((x) => x.word); } said = `"${t.trim()}" is not a cheat. ${near.length ? 'Did you mean ' + near.join(' or ') + '?' : 'The words are on the buttons.'}`; show();
}
HWX.cheats = { add, word, run: (w) => word(w), list: LIST, room, car, free };

// ---------------------------------------------------------------- the page
const CSS = `.ch-in{display:flex;gap:.7em;margin:0 0 1em}.ch-in input{flex:1 1 12em;min-width:0;max-width:22em;font:700 1.05em Inter,sans-serif;letter-spacing:.06em;text-transform:uppercase;color:#fff;background:#ffffff14;border:1px solid #ffffff3a;border-radius:.45em;padding:.55em .8em}
.ch-in .pm-b{flex:none;width:auto;padding:0 1.8em}.touch .ch-in input{font-size:max(16px,1.05em)}body.touch .ch-b button{min-height:44px}.ch-b button.on{background:#7fe3a13d;border-color:#7fe3a1}.ch-b button.on small{opacity:1;color:#b9f5cc}
.ch-say{position:sticky;top:0;z-index:2;width:max-content;max-width:100%;min-height:1.4em;margin:-.3em 0 .6em -.6em;padding:.3em .6em;border-radius:.45em;color:#e9e0f2}.ch-say.new{background:#241032;color:#fff;box-shadow:0 0 0 1px #ff8ab3}.ch-g{margin:0 0 1em;break-inside:avoid}.ch-g h3{margin:0 0 .45em}.ch-b{display:flex;flex-wrap:wrap;gap:.45em}
.ch-b button{font:600 .92em/1.15 Inter,sans-serif;color:#fff;background:#ffffff17;border:1px solid #ffffff2c;border-radius:.45em;padding:.55em .75em;cursor:pointer;text-align:left}.ch-b button:hover,.ch-b button:focus-visible{background:#ff4f8b;border-color:#ff8ab3;outline:none}.ch-b small{display:block;font:700 .72em Inter,sans-serif;letter-spacing:.08em;opacity:.62;margin-top:.15em}`;
let box = null;
function show() { if (!box || !box.isConnected) return; const s = box.querySelector('.ch-say'); if (s) s.classList.toggle('new', !!said); if (s) s.textContent = said || `${touch() ? 'Tap' : 'Click'} a cheat, or type its word${touch() ? '' : ' and press Enter'}.`; for (const b of box.querySelectorAll('.ch-b button')) if (b.c && b.c.on) { const y = !!b.c.on(); b.classList.toggle('on', y); b.lastChild.textContent = b.c.word + (y ? ' · ON' : ''); } }
function page(panel) {
  said = ''; panel.innerHTML = '<div class="ch-in"><input type="text" maxlength="24" placeholder="Type a cheat" aria-label="Type a cheat" autocomplete="off" autocapitalize="characters" enterkeyhint="go" spellcheck="false"><button class="pm-b">Enter</button></div><div class="ch-say"></div><div class="pm-cols"><div></div><div></div></div>'; box = panel;
  const I = panel.querySelector('input'), go = () => { const t = I.value; I.value = ''; if (touch()) I.blur(); word(t); }; I.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); go(); } else if (e.key !== 'Escape' && e.key !== 'Tab' && !/^Arrow(Up|Down)$/.test(e.key)) e.stopPropagation(); }); panel.querySelector('.ch-in button').addEventListener('click', go);
  const cols = panel.querySelectorAll('.pm-cols>div'), G = groups.map((n) => [n, LIST.filter((c) => c.group === n)]).filter(([, l]) => l.length), all = LIST.length; let n = 0;
  for (const [name, l] of G) {
    const d = document.createElement('div'), h = document.createElement('h3'), b = document.createElement('div'); d.className = 'ch-g'; b.className = 'ch-b'; h.textContent = name; d.append(h, b);
    for (const c of l) { const e = document.createElement('button'), s = document.createElement('small'); e.c = c; e.textContent = c.label; s.textContent = c.word; e.append(s); e.addEventListener('click', () => run(c)); b.append(e); } cols[n < all * 0.48 ? 0 : 1].append(d); n += l.length;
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
// In the air the aircraft comes along: a helicopter hangs above the place, a plane is on its way over it, with nothing in front of it for the next quarter of a minute
const FAST = { gull: 50, kestrel: 62, pelican: 62, lumen: 100, razor: 140 };
function flyTo(x, z) {
  const p = g.player, c = p.craft; if (p.state !== 'craft' || !c || c.isBoat || c.dead || g.deathT !== undefined || !(c.isPlane ? c.mode === 'air' : c.body && !c.drowned && c.agl > 1.5)) return false; HWX.curtain.take(); const P = g.physics, top = roofs(x, z);
  if (!c.isPlane) { const yaw = g.cam.yaw; HWX.heli.hover(c, x, top + (c.liv === 'army' ? 45 : 35), z, yaw); g.cam.pitch = 0.2; return true; }
  const v = FAST[c.S.id] || 60, far = v * 14, yaw0 = c.attitude().yaw; let best = null;
  for (let h = Math.max(top + 90, v * 1.6 + 60); !best && h < 520; h += 50) for (let n = 0; n < 24 && !best; n++) { // on the way there, or right above it; the way he is flying first, then the others, then higher
    const i = n % 12, a = yaw0 + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 0.5236, sx = Math.sin(a), sz = Math.cos(a), b = n < 12 ? v * 3 : 0, X = x - sx * b, Z = z - sz * b; let ok = !(X + sx * far > 1900 || X + sx * far < -2700 || Math.abs(Z + sz * far) > 2200); // not out of the map
    for (let q = 0; ok && q < 3; q++) ok = !P.ray(X + sz * (q - 1) * 14, h - 30, Z - sx * (q - 1) * 14, sx, 0, sz, far, GROUPS.STATIC); if (ok && h < 400) for (let d = 0; ok && d < far; d += 60) ok = !inFort(X + sx * d, Z + sz * d, 25); // over the army base they shoot
    if (ok) best = { X, Z, h, a };
  }
  best ||= { X: x, Z: z, h: 520, a: yaw0 }; c.launch(best.X, best.h, best.Z, best.a, v, Math.max(c.ctl.thr, 0.65)); g.cam.yaw = best.a; return true;
}
const go = (x, z, h, y = null) => { if (flyTo(x, z)) return 'up'; HWX.curtain.take(); if (!free()) return 'Not now.'; const p = g.player, G = g.physics.ray(x, y ?? 40, z, 0, -1, 0, 80, GROUPS.STATIC), q = new THREE.Vector3(x, (G ? (y ?? 40) - G.toi : 0) + 0.05, z), s = g.vehicles.list.some((v) => !v.stowed && v.group.position.distanceTo(q) < 3.4) ? p.roomFor(x, q.y, z) : null; if (s) q.set(s[0], s[1] + 0.05, s[2]); p.teleport(q, h); p.grounded = true; g.cam.yaw = h; g.cam.pitch = 0.16; return null; };
HWX.cheats.go = go; const place = (label, ...a) => { const r = go(...a); return r === 'up' ? label + ': you fly over it.' : r || label + '.'; };
add('You', 'HEAL', 'Full health and armour, vehicle repaired', () => {
  const p = g.player, c = p.craft, v = p.vehicle; if (p.state === 'dead') return 'Too late.'; p.health = 100; p.armor = 100; if (v) { v.repair(); g.hud.carDamage(1); } if (c) { if (c.isPlane) { c.health = 100; c.engineK = 1; if (c.mode === 'air') c.engineOn = true; for (const e of c.gear) e.bent = false; } else if (c.isBoat) c.hp = c.k.hp; else HWX.heli.mend(c); }
  return 'Health and armour are full' + (v ? (v.turret ? ', and the tank is like new.' : ', and the car is like new.') : c ? `, and the ${c.isPlane ? 'plane' : c.isBoat ? 'boat' : 'helicopter'} is like new.` : '.');
});
add('You', 'TOUGH', 'Nothing can hurt you (on, off)', () => { g.cheats.god = !g.cheats.god; return g.cheats.god ? 'Nothing can hurt you now.' : 'You can be hurt again.'; }, { stay: true, on: () => g.cheats.god });
add('You', 'GUNS', 'All weapons and ammunition', () => { const A = HWX.arsenal; for (const id of A.ORDER) A.give(g.player, id, id === 'grenade' ? 10 : 400); return `All weapons, all loaded. ${touch() ? 'Hold WEAPON' : 'Hold Q'} to choose one.`; });
add('You', 'CASH', '$10,000', () => { g.player.money += 10000; return `$10,000 more. You have $${Math.round(g.player.money).toLocaleString('en-US')}.`; }, true);
const stars = (n) => n + (n === 1 ? ' star.' : ' stars.');
add('Police', 'MORESTARS', 'One star more', () => { if (g.police.wanted >= 5) return 'Five stars already: there are no more.'; g.police.law.force(g.police.wanted + 1); return stars(g.police.wanted); }, true);
add('Police', 'LESSSTARS', 'One star less', () => { const P = g.police; if (!P.wanted) return 'Nobody is looking for you.'; if (P.wanted === 1) P.clear(); else P.drop(); return P.wanted ? stars(P.wanted) : 'Nobody is looking for you any more.'; }, true);
add('Police', 'NOSTARS', 'No stars', () => { const n = g.police.wanted; g.police.clear(); return n ? 'Nobody is looking for you any more.' : 'Nobody is looking for you.'; }, true);
add('Police', 'FIVESTARS', 'Five stars', () => { g.police.law.force(5); return 'Five stars. Good luck.'; }, true);
for (const [w, type, label] of [['SUPERCAR', 'ferrari', 'Supercar'], ['PROTOTYPE', 'concept', 'Prototype X'], ['COUPE', 'coupe', 'Sports coupe'], ['MUSCLE', 'muscle', 'Muscle car'], ['SEDAN', 'sedan', 'Sedan'], ['HATCH', 'hatch', 'Small car'], ['OFFROAD', 'suv', 'Off-road car'], ['PICKUP', 'pickup', 'Pickup'], ['VAN', 'van', 'Van'], ['TAXI', 'taxi', 'Taxi'], ['POLICECAR', 'police', 'Police car']]) add('Cars', w, label, () => give(type, label + ', ready to drive'));
for (const [w, type, label] of [['JEEP', 'jeep', 'Army off-roader'], ['ARMYTRUCK', 'mtruck', 'Army lorry'], ['TANK', 'tank', 'Tank']]) add('Military', w, label, () => give(type, label + ', yours: nobody is looking for it'));
add('Military', 'JET', 'Fighter jet, already in the air', () => plane('razor', 'Fighter jet', 300, 140, 0.7, touch() ? ' FIRE: gun, MISSILE: missile.' : ' Left mouse: gun, Space: missile.'));
add('Military', 'GUNSHIP', 'Army helicopter', () => heli('army', 'Army helicopter', touch() ? ' FIRE: gun, ROCKET: rocket.' : ' Left mouse: gun, X: rocket.'));
add('In the air and at sea', 'CHOPPER', 'Helicopter', () => heli('air', 'Helicopter', ''));
add('In the air and at sea', 'STUNTPLANE', 'Stunt plane, already in the air', () => plane('kestrel', 'Stunt plane', 260, 62, 0.75, touch() ? ' Hold HORN: smoke.' : ' X: smoke.'));
// the nearest water that is deep and wide enough for a racer
function water(P) { const W = HWX.water, deep = (x, z) => W.isWater(x, z) && W.seaY - W.bedY(x, z) > 1.5; for (let r = 0; r < 3200; r = r * 1.12 + 9) for (let i = 0; i < 28; i++) { const a = (i / 28) * 6.283 + r, x = P.x + Math.sin(a) * r, z = P.z + Math.cos(a) * r; if (!deep(x, z)) continue; let ok = true; for (let k = 0; ok && k < 8; k++) ok = deep(x + Math.sin(k * 0.785) * 22, z + Math.cos(k * 0.785) * 22); if (ok && !g.physics.ray(x, 30, z, 0, -1, 0, 30 - W.seaY, GROUPS.STATIC | GROUPS.CAR)) return { x, z, r }; } return null; }
add('In the air and at sea', 'SPEEDBOAT', 'Speedboat, already on the water', () => {
  const p = g.player; if (p.state === 'craft' && p.craft.isBoat && p.craft.kind === 'race') { p.craft.hp = p.craft.k.hp; return 'Speedboat: like new.'; } const P = at().clone(), s = water(P); if (!s) return 'There is no deep water near you.';
  // away from the shore: where it is still deep after 150 m
  let yaw = g.cam.yaw, best = -1; const W = HWX.water; for (let i = 0; i < 16; i++) { const a = (i / 16) * 6.283; let d = 0; while (d < 260 && W.seaY - W.bedY(s.x + Math.sin(a) * (d + 20), s.z + Math.cos(a) * (d + 20)) > 1.5) d += 20; if (d > best) { best = d; yaw = a; } }
  HWX.curtain.take(); if (!free()) return 'Not now.'; if (!HWX.boat.launch(p, s.x, s.z, yaw)) return 'All boats are in use.'; g.cam.yaw = yaw; g.cam.pitch = 0.16; return `Speedboat: you sit in it${s.r > 60 ? ', on the nearest water' : ''}.`;
});
add('In the air and at sea', 'SKYDIVE', 'Parachute jump', () => { const p = g.player, P = at().clone(), y = Math.max(650, roofs(P.x, P.z) + 420), a = g.cam.yaw; HWX.curtain.take(); if (!free()) return 'Not now.'; p.teleport(new THREE.Vector3(P.x, y, P.z), a); HWX.chute.give(p, new THREE.Vector3(Math.sin(a) * 14, -3, Math.cos(a) * 14)); g.cam.yaw = a; return `You are falling. ${touch() ? 'JUMP' : 'Space'} opens the parachute.`; });
for (const [w, label, x, z, h, y] of [['AIRPORT', 'Airport', -1260, 151.6, Math.PI, 3], ['ARMYBASE', 'Army base, at the gate', -936, -246, -Math.PI / 2], ['FUNLAND', 'Funland', -946, 246, 0], ['SPEEDWAY', 'Speedway', -1290, 250, 0], ['HARBOUR', 'Old Quay: fast boats', -796, -448, -Math.PI / 2], ['MARINA', 'Palm Grove marina: yachts', -120, 838, 0], ['DOWNTOWN', 'Downtown', -400, -560, 0]]) add('Places', w, label, () => place(label, x, z, h, y));
add('Places', 'BEACH', 'Beach', () => place('The beach', 405.5, 26, -Math.PI / 2));
for (const [w, label, h] of [['MORNING', 'Morning', 7.5], ['NOON', 'Noon', 12.5], ['SUNSET', 'Sunset', 18.6], ['NIGHT', 'Night', 23]]) add('Day and weather', w, label, () => { g.sky.hour = h; return label + '.'; }, true);
add('Day and weather', 'RAIN', 'Rain (on, off)', () => { const R = HWX.rain; if (R.left > 0) { R.stop(); return 'The rain stops.'; } R.now(180); return 'It is going to rain for three minutes.'; }, { stay: true, on: () => HWX.rain.left > 0 });

HWX.boot.push((G) => {
  g = G; const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
  const T = g.hud.screens && g.hud.screens.tabs, b = document.createElement('button'); if (T) { b.dataset.t = 'cheats'; b.textContent = 'CHEATS'; T.insertBefore(b, T.querySelector('[data-t=credits]')); }
  const o0 = g.hud.screens.openOver.bind(g.hud.screens), c0 = g.hud.screens.closeOver.bind(g.hud.screens); g.hud.screens.openOver = (t) => { b.style.display = 'none'; o0(t); }; g.hud.screens.closeOver = () => { b.style.display = ''; c0(); }; // over the title there is no game yet
});
