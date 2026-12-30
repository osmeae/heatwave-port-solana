// A missile is coming for the player: an arrow round the middle of the picture shows from where, the words say what to do, and a tone gets quicker the nearer it is.
//   far away   MISSILE  (orange)   · from TURN_AT seconds before it arrives   TURN HARD NOW  (red): from here on a hard turn shakes it off (features/seeker.js)
//   shaken off IT LOST YOU  (green, a moment)
//   somebody shoots from behind   BEHIND YOU: TURN OR BRAKE: a hard turn or the brakes, and he flies past (game/airmoves.js, gun)
// Without a missile the same arrow, small, shows the nearest fighter as long as it is out of the picture: that is the way to turn.
import * as THREE from 'three';
import { HWX } from '../core/hooks.js';
import { TURN_AT } from './seeker.js';
import { beep } from './flight-audio.js';

const _a = new THREE.Vector3(), _q = new THREE.Quaternion(), S = (HWX.missileWarn = { state: '', seen: 0, beepT: 0, after: 0, el: null, now: null, jetT: 0 });
const CSS = `#mwarn{position:absolute;left:50%;top:50%;width:0;height:0;pointer-events:none;display:none;z-index:12;color:#ffb347;font:800 20px/1.1 Inter,Arial,sans-serif;letter-spacing:.05em;text-align:center;text-shadow:0 1px 3px #000,0 0 9px rgba(0,0,0,.7)}
#mwarn .a{position:absolute;left:0;top:0;width:0;height:0}#mwarn svg{position:absolute;left:-22px;top:calc(-1*clamp(104px,25vh,190px));width:44px;height:34px;overflow:visible;filter:drop-shadow(0 1px 3px rgba(0,0,0,.8))}#mwarn path{fill:currentColor;stroke:rgba(0,0,0,.6);stroke-width:1.5}
#mwarn b{position:absolute;left:-170px;width:340px;top:clamp(58px,13vh,104px);display:block}#mwarn.now{color:#ff4b3a}#mwarn.now b{font-size:1.35em}#mwarn.off{color:#8df0a4}#mwarn.off .a{display:none}#mwarn.behind{color:#ffb347}#mwarn.behind b{font-size:.86em}#mwarn.jet{color:#ffd9a6;opacity:.85}#mwarn.jet svg{transform:scale(.62);transform-origin:50% 100%}#mwarn.jet b{font-size:.68em}.touch #mwarn{font-size:17px}`;
function build(g) { const s = document.createElement('style'); s.textContent = CSS; document.head.appendChild(s); const e = (S.el = document.createElement('div')); e.id = 'mwarn'; e.innerHTML = '<div class="a"><svg viewBox="-22 -34 44 34"><path d="M0 -34L20 0L0 -9L-20 0Z"/></svg></div><b></b>'; S.arrow = e.querySelector('.a'); S.text = e.querySelector('b'); (g.hud.root || document.body).appendChild(e); }
function set(state) { if (S.state === state) return; S.state = state; S.el.style.display = state ? 'block' : 'none'; S.el.className = state === 'far' ? '' : state; }
function words(t) { if (S.said !== t) S.text.textContent = S.said = t; }
function point(g, p) { _a.copy(p).sub(g.cam.cam.position).applyQuaternion(_q.copy(g.cam.cam.quaternion).invert()); const a = Math.round((Math.atan2(_a.x, -_a.z) * 180) / Math.PI); if (a !== S.a) { S.a = a; S.arrow.style.transform = `rotate(${a}deg)`; } } // ahead = up, behind = down, as on a compass round him; _a stays where it is seen from the camera
// where is the nearest one that hunts him, when he cannot see it?
function hunter(g, dt) {
  if ((S.jetT -= dt) > 0) return; S.jetT = 0.1; const F = HWX.fighters, me = g.player.renderPos; let b = null, bd = 2400; const T = F && F.turn; if (T && T.bot && (T.bot.move === 'gun' || T.bot.move === 'stalk') && T.pos.distanceTo(me) < 600) { point(g, T.pos); if (_a.z > 0) { set('behind'); words(g.input.device === 'touch' ? 'BEHIND YOU: TURN' : 'BEHIND YOU: TURN OR BRAKE'); return; } }
  if (F && g.state === 'play' && (g.police.wanted >= 5 || F.busy)) for (const p of F.bots) { const d = p.pos.distanceTo(me); if (!p.dead && d < bd) { bd = d; b = p; } } if (!b) return set('');
  point(g, b.pos); const c = g.cam.cam, f = 1 / c.projectionMatrix.elements[5], z = -_a.z; if (z > 0 && Math.abs(_a.y) < z * f && Math.abs(_a.x) < z * f * c.aspect) return set(''); set('jet'); words(`FIGHTER ${Math.round(bd / 50) * 50} m`);
}

HWX.boot.push((g) => { try { build(g); } catch (x) { console.warn('[missile-warn]', x); } });
HWX.tick.push((g, dt) => {
  if (!S.el) return; const c = g.player.state === 'craft' ? g.player.craft : null; let m = null; if (c && g.state === 'play') for (const o of HWX.ordnance.list) if (o.shy && o.who === c && !o.lost && (!m || (o.tgo || 9) < (m.tgo || 9))) m = o;
  if (!m) { // shaken off, or it hit him
    if (S.now) { const o = S.now; S.now = null; if (c && o.lost && o.lost !== 'gone') { S.after = 1.4; set('off'); words('IT LOST YOU'); g.audio.play('pickup', { vol: 0.7 }); } } if (S.after > 0 && c) S.after -= dt; else if (c && !c.isBoat) hunter(g, dt); else set(''); return;
  }
  S.now = m; S.after = 0; S.seen++; const t = m.tgo ?? 5, now = t < TURN_AT; set(now ? 'now' : 'far'); words(now ? 'TURN HARD NOW' : HWX.flares && HWX.flares.n > 0 && HWX.flares.near ? (g.input.device === 'touch' ? 'MISSILE: FLARES' : g.input.device === 'pad' ? 'MISSILE: B, FLARES' : 'MISSILE: R, FLARES') : 'MISSILE'); if (g.paused) return; if ((S.beepT -= dt) <= 0) { S.beepT = Math.min(0.7, Math.max(0.1, t * 0.16)); beep(g.audio, now ? 1180 : 860); }
  point(g, m.p);
});
