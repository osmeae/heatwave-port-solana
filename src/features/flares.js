// Flares: bright fires thrown out behind an aircraft. A missile that has not arrived yet follows them instead. R, FLARES or B on the controller, in the jet and the army's helicopter:
// three of them, a new one every 14 seconds. The others have some too (game/fighters.js calls pop).
import * as THREE from 'three';
import { HWX } from '../core/hooks.js';
import { velocityOf, lose } from './seeker.js';
import { burst } from './flight-audio.js';

const V = () => new THREE.Vector3(), _a = V(), _b = V(), rnd = Math.random, FULL = 3, RELOAD = 14, live = [];
const S = (HWX.flares = { n: FULL, t: 0, on: 0, near: false, el: null, said: '' });
const HOT0 = [16, 9, 3.4, 1], HOT1 = [9, 2.6, 0.5, 0], SM0 = [0.95, 0.95, 0.95, 0.55], SM1 = [0.85, 0.85, 0.87, 0];
S.pop = (c, n = 8) => { // c: whatever flies and throws them
  const g = HWX.g, at = c.pos && c.isPlane ? c.pos : c.group.position; velocityOf(c, _b); if (!_b.lengthSq() && c.body) _b.copy(c.body.linvel()); for (let i = 0; i < n; i++) { const s = i % 2 ? 1 : -1; if (live.length > 26) live.shift(); live.push({ p: at.clone().addScaledVector(_b, -0.03 - i * 0.012), v: _b.clone().multiplyScalar(0.62 - i * 0.02).add(_a.set((rnd() - 0.5) * 8 + s * 13 * (c.isPlane ? 1 : 0.7), 4 - rnd() * 9, (rnd() - 0.5) * 8)), t: 0, life: 1.7 + rnd() * 0.8, puff: 0 }); }
  burst(g.audio, { pos: c.pilot ? null : at, kind: 'pink', f: 1700, f1: 480, q: 0.7, len: 0.34, vol: 0.9 });
};
// the player throws his
S.mine = (g, c) => {
  if (S.n <= 0) { g.audio.play('dry', {}); S.empty = 1.2; return; } S.n--; S.on = 1.6; S.pop(c, 10); setTimeout(() => { if (g.player.craft === c && g.state === 'play') S.pop(c, 6); }, 180); decoy(c); if (HWX.airarms) HWX.airarms.said = undefined;
};
function decoy(c) { for (const o of HWX.ordnance.list) if (o.who === c && !o.lost && o.shy && (o.tgo ?? 9) < 5.5) lose(o, 'flares'); }
HWX.tick.push((g, dt) => {
  if (g.state !== 'play' || g.paused) return; const fx = g.fx;
  for (let i = live.length - 1; i >= 0; i--) { const f = live[i]; f.t += dt; if (f.t > f.life) { live.splice(i, 1); continue; } f.v.multiplyScalar(Math.exp(-1.1 * dt)); f.v.y -= 7 * dt; f.p.addScaledVector(f.v, dt); const k = 1 + Math.min(2.2, f.p.distanceTo(g.engine.camera.position) / 160); fx.add.emit(f.p, _a.set(0, 0, 0), 0.05, 1.5 * k * (0.8 + 0.4 * rnd()), 0, HOT0, HOT1, 0); if ((f.puff -= dt) <= 0) { f.puff = 0.055; fx.smoke.emit(f.p, _a.set(0, 0.4, 0), 1.5, 0.5 * k, 1.7 * k, SM0, SM1, 0.8, -0.1); } }
  const c = g.player.state === 'craft' ? g.player.craft : null, armed = c && HWX.airarms && HWX.airarms.of(c); S.near = !!armed; if (S.empty > 0) S.empty -= dt; if (!armed) { if (S.was) { S.n = FULL; S.t = 0; } S.was = false; } else S.was = true;
  if (armed) { if (S.on > 0) { S.on -= dt; decoy(c); } if (S.n < FULL && (S.t += dt) > RELOAD) { S.t = 0; S.n++; } } show(g, armed);
});
// the count, beside the missiles
function show(g, on) {
  if (!S.el) { const A = HWX.airarms; if (!on || !A || !A.em || !A.em.parentNode) return; const st = document.createElement('style'); st.textContent = '.aa-f i{width:.5em;height:.95em;border-radius:50%}.aa-f i b{background:#ff7a3c}.aa-f.none span{color:#ff8a7a}'; document.head.appendChild(st); S.el = document.createElement('div'); S.el.className = 'aa-m aa-f'; A.em.parentNode.appendChild(S.el); }
  const k = on ? `${S.n}${S.empty > 0}` : ''; if (k === S.said) return; S.said = k; S.el.classList.toggle('on', !!on); S.el.classList.toggle('none', S.n === 0); if (on) S.el.innerHTML = '<span>FLARES</span>' + Array.from({ length: FULL }, (_, i) => `<i><b style="height:${i < S.n ? 100 : 0}%"></b></i>`).join(''); const b = g.touch && g.touch.b && g.touch.b.flare; if (b) b.dataset.n = S.n;
}
