// Flying that people talk about: under the long bridge, down an avenue between the towers, on a wing tip past the houses, along the beach at head height, upside down over the town. It counts whenever it happens,
// in any aircraft; the first time of each is worth more. Now and then the radio asks for a show: 75 seconds, as many different ones as he can.
import { HWX } from '../../core/hooks.js';
import { registerSave } from '../../core/save.js';
import { roofAt } from '../../game/airpilot.js';
import { UNDER } from '../../game/airroutes.js';
import { event, win, lost, radio, V, rnd, craft, posOf, mark, pick, L } from './kit.js';
import { bloom } from './fireworks.js';

const S = (HWX.airstunts = { done: {}, t: 0, look: 0, now: {}, cool: {}, last: '', show: null, n: 0 }), _a = V();
registerSave('airstunts', { save: () => ({ done: S.done }), reset: () => { S.done = {}; }, load: (s) => { S.done = s.done && typeof s.done === 'object' ? s.done : {}; } });
export const KINDS = { bridge: ['Under the bridge', 500], canyon: ['Between the towers', 350], knife: ['On a wing tip', 300], beach: ['Beach at head height', 200], sea: ['Kissing the waves', 150], back: ['Upside down', 200], tower: ['Round the tower top', 250] };
function did(k) {
  if (S.cool[k] > S.t) return; S.cool[k] = S.t + (S.show ? 9 : 40); const [name, cash] = KINDS[k], first = !S.done[k]; S.done[k] = (S.done[k] || 0) + 1; S.n++; S.last = k; const g = HWX.g, E = S.show; if (E) { const fresh = !E.kinds[k]; E.kinds[k] = 1; E.cheer = Math.min(1, E.cheer + (fresh ? 0.27 : 0.12)); g.hud.subtitle(`<b>${name.toUpperCase()}</b>&ensp;${pick(['The beach goes wild!', 'Somebody dropped an ice cream.', 'They want more!', 'My heart!'])}`, 2.6); g.audio.play('pickup', { vol: 0.8 }); }
  else L().award(first ? cash : Math.round(cash / 5), first ? 3 : 1, 0, name); if (HWX.rush && HWX.rush.style) HWX.rush.style(first ? 120 : 60, name);
}
const held = (k, on, sec, dt) => { S.now[k] = on ? (S.now[k] || 0) + dt : 0; if (S.now[k] > sec) { S.now[k] = 0; did(k); } };
HWX.tick.push((g, dt) => {
  if (g.state !== 'play' || g.paused) return; S.t += dt; const c = craft(); if (!c || (c.isPlane && c.mode !== 'air') || !(dt > 0)) { S.side = 0; return; } const p = posOf(c), vel = c.isPlane ? c.vel : c.body.linvel(), v = Math.hypot(vel.x, vel.y, vel.z), agl = c.agl ?? 99;
  // through one of the openings of the long bridge: from one side to the other, below the road
  { const u = UNDER[1], x = (p.x - u.x) * u.nx + (p.z - u.z) * u.nz, side = Math.sign(x), along = Math.abs((p.x - u.x) * u.nz - (p.z - u.z) * u.nx); if (S.side && side !== S.side && Math.abs(x) < 40 && along < 700 && p.y < u.top - 1) did('bridge'); S.side = side; }
  if (v < 22) return; if ((S.look -= dt) <= 0) { S.look = 0.1; const l = Math.hypot(vel.x, vel.z) || 1, nx = vel.z / l, nz = -vel.x / l; S.L = S.R = 0; for (const r of [12, 18, 24]) { S.L = Math.max(S.L, roofAt(p.x + nx * r, p.z + nz * r)); S.R = Math.max(S.R, roofAt(p.x - nx * r, p.z - nz * r)); } }
  const both = Math.min(S.L, S.R) > p.y + 12, one = Math.max(S.L, S.R) > p.y + 4, a = c.isPlane ? c.attitude() : { bank: 0, Uy: 1 }, wet = c.gnd && c.gnd.water; held('canyon', both && p.y < 90, 1.6, dt); held('tower', one && !both && p.y > 105, 0.5, dt); if (!c.isPlane) return;
  held('knife', one && Math.abs(a.bank) > 1.12 && Math.abs(a.bank) < 2, 0.55, dt); held('back', a.Uy < -0.72 && agl < 190 && agl > 12, 1.1, dt); held('beach', p.x > 432 && p.x < 590 && Math.abs(p.z) < 800 && agl < 11, 1.5, dt); held('sea', wet && agl < 7 && v > 45, 2.2, dt);
});

event('airshow', {
  title: 'Air show', max: 120, col: '#ff8fc2', ic: '★', w: () => { const c = craft(); return c && c.isPlane && Math.hypot(c.pos.x - 300, c.pos.z) < 1700 ? 4 : 0; },
  ask: () => ({ from: 'DJ Marisol', line: 'Two thousand people on the beach look up right now. Show them something!', yes: 'Give them a show' }),
  start(E) { E.cheer = 0.35; E.kinds = {}; E.left = 75; S.show = E; S.cool = {}; HWX.g.hud.big('AIR SHOW', 'Towers, bridge, beach, upside down: the wilder the better', false, 3.2); },
  tick(E, dt) {
    E.left -= dt; E.cheer = Math.max(0, E.cheer - dt * 0.0125); const n = Object.keys(E.kinds).length, c = craft(); _a.set(470, 30, 30); E.blip.x = 470; E.blip.z = 30; mark('crowd', _a, `CROWD · ${Math.max(0, Math.ceil(E.left))} s`, '#ff8fc2', E.cheer); if (!E.hint && E.left < 60 && n < 1) { E.hint = 1; HWX.g.hud.notify('Try: low along the beach, or down an avenue between the towers.'); } void c;
    if (E.left > 0 && E.cheer < 1) return; if (E.cheer < 0.3 || !n) { radio('DJ Marisol', 'That was... a plane. Yes. Here is a song.'); return lost(E, 'The crowd went back to its ice cream.'); } for (let i = 0; i < 6; i++) HWX.g.hud.later.set('airshow' + i, 0.25 + i * 0.42, () => bloom(V().set(660 + rnd() * 90, 90 + rnd() * 50, -120 + i * 60), 1.5, ['', 'heart', 'ring', 'palm', 'smile', ''][i])); radio('DJ Marisol', E.cheer > 0.9 ? 'I have no voice left! Who IS that pilot?' : 'What a show! Somebody buy that pilot a drink!', 5); win(E, E.cheer > 0.9 ? 'SHOWSTOPPER' : 'NICE FLYING', `${n} different stunts`, 700 + 450 * n, 3 + n);
  },
  clean() { S.show = null; },
});
