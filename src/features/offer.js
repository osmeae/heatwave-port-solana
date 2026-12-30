// Somebody calls: a rival who wants a race, a pilot on the radio, a job on the phone. One line of text at the bottom, one sign to say yes; whoever does nothing says no.
//   HWX.offer({ id, from, line, yes, sec, go, pass, ok })
//     from   name of the caller, shown in bold      line   what they say, one or two short sentences      yes   words on the sign ("Race them")
//     sec    how long the offer stands (12)         go()   the player said yes                            pass(why)   'no' = time is up, 'gone' = ok() said no
//     ok()   still possible? asked ten times a second. An offer never stands during a job, an arrest, in menus or while the player is dead
//   Returns false when nobody may call now (another offer, a job, a shop): try again later. HWX.offer.now = the open offer or null.
import { HWX } from '../core/hooks.js';

let O = null, t = 0, look = 0, last = -99, clock = 0;
const busy = (g) => g.state !== 'play' || g.paused || g.hud.mapOpen || /dead|busted/.test(g.player.state) || !!(g.missions && (g.missions.active || g.missions.hwAct)) || !!(HWX.mis && (HWX.mis.act || HWX.mis.run)) || !!(HWX.interiors && HWX.interiors.zone);
const end = (why) => { const o = O; O = offer.now = null; last = clock; HWX.g.hud.subtitle(''); if (o.pass && why !== 'yes') o.pass(why); return o; };
const offer = (HWX.offer = (o) => {
  const g = HWX.g; if (!g || O || busy(g) || (clock - last < 12 && !o.now)) return false;
  O = offer.now = o; t = o.sec || 12; look = 0; g.audio.play('menu', { vol: 0.5 }); g.hud.subtitle(`<b>${o.from}</b>&ensp;${o.line}`, t); return true;
});
offer.now = null; offer.drop = () => { if (O) end('gone'); };

HWX.tick.push((g, dt) => {
  clock += dt; if (!O) return; const I = g.input, pad = I.device === 'pad';
  if (busy(g)) return void end('gone'); if ((look -= dt) <= 0) { look = 0.1; if (O.ok && !O.ok()) return void end('gone'); }
  if (I.hit('y') || (pad && I.hit('n'))) { I.pressed.delete('y'); I.pressed.delete('n'); g.audio.play('menu', { vol: 0.5 }); const o = end('yes'); o.go(); return; }
  if ((t -= dt) <= 0) return void end('no');
  g.hud.prompt('offer', `<b>Y</b> ${O.yes || 'Yes'}`, 0.3, 'y');
});
