// Fort Brava seen from the air, and what the army says when somebody shoots at it.
//   flying over    whoever flies over the base is told to leave and has a few seconds for it (fewer when he is low). One straight crossing in a jet is forgiven.
//                  Staying brings three stars, like walking in through the gate; still there after a while: four, then five
//   at once        landing there after a flight, coming back in an aircraft stolen from the army
//   shooting       a shot, rocket or missile into the base: four stars. At army vehicles somewhere else: three
// features/airarms.js and features/ordnance.js report every hit of the player here: HWX.airspace.struck(what, where, was it a missile or shell)
import { HWX } from '../core/hooks.js';
import { inFort } from '../world/fort.js';

const S = (HWX.airspace = { over: false, warn: 0, told: -1, stay: 0, air: 0, hitT: 0 }), LEAVE = 7, TOP = 480, EDGE = 30, LOW = 70;
let g = null, P = null;
const aircraft = (p) => { const c = p.state === 'craft' ? p.craft : null; return c && !c.isBoat && !c.dead ? c : null; }, height = (c) => (c.isPlane ? (c.mode === 'air' ? c.agl : 0) : c.agl || 0);

// more stars than now: straight to that number. Enough already: it adds up to the next one
function charge(stars, why, more = 0) { if (P.wanted < stars) HWX.army.alarmNow(stars, why); else if (more) { P.law.warm(more); P.search.sight(); HWX.army.alarm = Math.max(HWX.army.alarm, 25); } }

// something was hit by a gun, rocket or shell of the player. what: a vehicle, helicopter, plane, person or null for the ground and houses
S.struck = (what, at, big) => {
  if (!g || HWX.missionPass || (HWX.airPass && at.y > 25)) return; const base = inFort(at.x, at.z, 4), T = what && what.T, army = !!what && ((T && (T.army || what.army)) || (what.isPlane && what.S.army && !what.bot) || (what.home && what.home.home === 'army' && !what.dead) || (what.soldier && !what.isPlayer)), mine = what && (what.hwMine || what.driver === g.player || what.mine);
  if (T && what.isPolice && !mine) P.crime(big || what.dead || what.health <= 0 ? 'copwreck' : 'copshot', at, what);
  if ((!base && !(army && !mine)) || S.hitT > P.law.t) return; S.hitT = P.law.t + 0.5; charge(base ? 4 : 3, 'armyattack', big ? 32 : 4);
};

HWX.boot.push((G) => { g = G; P = g.police; });
HWX.tick.push((G, dt) => {
  if (!g || G.state !== 'play' || G.paused || !P.law || !HWX.army) return; const c = aircraft(g.player), me = g.player.renderPos, h = c ? height(c) : 0, up = !!c && h > 1.6, was = S.air; S.air = !c ? 0 : up ? S.air + dt : S.air; S.leaving = Math.max(0, (S.leaving || 0) - dt);
  const over = !!c && !HWX.missionPass && !HWX.airPass && inFort(me.x, me.z, up ? EDGE : -2) && me.y < TOP; S.over = over && up;
  if (!over) { S.warn = Math.max(0, S.warn - dt * 0.8); S.told = -1; S.stay = 0; if (!c || h > 30) S.landed = false; return; }
  if (!up) { if (was > 4 && !S.landed && (c.isPlane || h < 0.6)) { S.landed = true; charge(3, 'airspace', 40); g.hud.subtitle('You have landed on an army base. The soldiers are coming.', 5); } if (was) S.air = c.isPlane || h < 0.6 ? 0 : S.air; return; }
  if (c.hwArmy && P.wanted < 4) { charge(4, 'airspace'); g.hud.subtitle('They know that this aircraft is stolen.', 5); }
  if (P.wanted < 3) {
    S.warn += dt * (h < LOW ? 1.6 : 1); const left = Math.ceil(LEAVE - S.warn);
    if (left > 0) { if (left !== S.told) { if (S.told < 0) g.audio.play('wanted', {}); S.told = left; g.hud.subtitle(`<b>MILITARY AIRSPACE</b> You are over an army base. Leave now: ${left}`, 1.3); } return; }
    S.warn = 0; S.stay = 0; S.told = -1; charge(3, 'airspace'); g.hud.subtitle('You stayed over the army base. Get out of here, or they send fighters.', 5); return;
  }
  // he is still there: fourteen seconds more for the next star
  if (P.wanted < 5 && (S.stay += dt * (h < LOW ? 1.4 : 1)) > 14) { S.stay = 0; HWX.army.alarmNow(P.wanted + 1, 'airspace'); if (P.wanted >= 5) g.hud.subtitle('Fighters are taking off.', 4); }
});
