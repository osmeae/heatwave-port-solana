// What all rivals share: how somebody pulls up beside you, how they talk, the line at the top while you play against each other, the flags of a race.
import * as THREE from 'three';
import { HWX } from '../../core/hooks.js';
import { GROUPS } from '../../world/physics.js';
import { nitro } from '../toys/nitro.js';
import { shadow as level } from './beside.js';
import * as jet from '../toys/flame.js';

export const hyp = Math.hypot, pick = (a) => a[Math.floor(Math.random() * a.length)], cl = (x, a, b) => (x < a ? a : x > b ? b : x);
const V = () => new THREE.Vector3(), _a = V(); let g = null; export const init = (G) => { g = G; }; export const G = () => g;
export const kit = () => HWX.life.kit, myCar = () => { const p = g.player; return p.state === 'car' && p.vehicle && !p.vehicle.dead ? p.vehicle : null; };
export const ground = (x, z) => { const h = g.physics.groundY(x, z, 8); return Number.isFinite(h) ? h : 0; };

// ---------- talking ----------
export const speak = (r, line, sec = 4) => { g.hud.subtitle(`<b style="color:${r.col}">${r.first}</b>&ensp;${line}`, sec); };

// ---------- the strip at the top: who, how it stands, two dots on their way to the flag ----------
const CSS = `.hwv{position:absolute;left:50%;top:calc(var(--st) + 4.9em);transform:translateX(-50%);display:none;flex-direction:column;align-items:center;gap:.32em;padding:.42em 1em .5em;border-radius:.6em;background:var(--card);text-shadow:none;--c:#fff}.hwv.on{display:flex}
.hwv-t{display:flex;align-items:baseline;gap:.7em;font:800 .95em Inter,sans-serif;white-space:nowrap}.hwv-t b{color:var(--c)}.hwv-t span{font-variant-numeric:tabular-nums}.hwv-t i{font:400 1.35em/1 Anton,Impact,sans-serif;font-style:normal;letter-spacing:.03em}
.hwv-b{position:relative;width:17em;height:.3em;border-radius:.2em;background:rgba(255,255,255,.2)}.hwv-b u{position:absolute;top:50%;width:.85em;height:.85em;margin:-.425em;border-radius:50%;background:var(--c);left:0;box-shadow:0 0 0 .14em rgba(16,11,25,.9)}.hwv-b u.me{background:#fff}.hwv-b.no{display:none}
.hwv-p{display:none;gap:.3em}.hwv-p.on{display:flex}.hwv-p s{width:2.3em;height:.42em;border-radius:.2em;background:var(--c)}.hwv-p s.off{background:rgba(255,255,255,.2)}
.hwv-go{position:absolute;left:50%;top:27%;transform:translate(-50%,-50%);font:400 5.5em/1 Anton,Impact,sans-serif;opacity:0;transition:opacity .15s;filter:drop-shadow(0 .03em .1em rgba(0,0,0,.7))}.hwv-go.on{opacity:1;animation:hwvg .32s cubic-bezier(.2,1.5,.4,1)}@keyframes hwvg{0%{transform:translate(-50%,-50%) scale(1.7)}}
body.touch .hwv{position:static;transform:none;order:2;align-self:flex-start;align-items:flex-start;padding:.3em .7em .4em}body.touch .hwv-b{width:11em}body.titled .hwv{visibility:hidden}`;
export const strip = {
  el: null, v: {},
  build() { const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st); const e = (this.el = document.createElement('div')); e.className = 'hwv'; e.innerHTML = '<div class="hwv-t"><i></i><b></b><span></span></div><div class="hwv-b no"><u></u><u class="me"></u></div><div class="hwv-p"><s></s><s></s><s></s></div>'; g.hud.root.appendChild(e); this.go = document.createElement('div'); this.go.className = 'hwv-go'; g.hud.root.appendChild(this.go); this.q = [e.querySelector('i'), e.querySelector('b'), e.querySelector('span'), e.querySelector('.hwv-b'), ...e.querySelectorAll('u'), e.querySelector('.hwv-p')]; },
  set(k, x, f) { if (this.v[k] !== x) { this.v[k] = x; f(x); } },
  show(r, big, words, bar, plates) { if (!this.el) return; const q = this.q; this.set('on', true, () => this.el.classList.add('on')); this.set('c', r.col, (c) => this.el.style.setProperty('--c', c)); this.set('n', r.first, (t) => { q[1].textContent = t; }); this.set('b', big, (t) => { q[0].textContent = t; }); this.set('w', words, (t) => { q[2].textContent = t; }); this.set('h', !!bar, (v) => q[3].classList.toggle('no', !v)); if (bar) { this.set('x', Math.round(cl(bar[0], 0, 1) * 100), (v) => { q[4].style.left = v + '%'; }); this.set('m', Math.round(cl(bar[1], 0, 1) * 100), (v) => { q[5].style.left = v + '%'; }); } this.set('p', plates ?? -1, (n) => { q[6].classList.toggle('on', n >= 0); [...q[6].children].forEach((s, i) => s.classList.toggle('off', i >= n)); }); },
  hide() { if (this.el) this.set('on', false, () => this.el.classList.remove('on')); this.count(''); },
  count(t, col = '#fff') { this.set('go', t, (x) => { if (!this.go) return; this.go.classList.remove('on'); if (!x) return; this.go.textContent = x; this.go.style.color = col; void this.go.offsetWidth; this.go.classList.add('on'); }); },
};

// ---------- flags: the next one stands in a pillar of light, the one after it is small. HWX.goal draws the way on the map (game/map.js) ----------
export class Flags {
  constructor(points, r, scale = 1.35) { this.pts = points; this.i = 0; this.m = [0, 1].map(() => { const m = new THREE.Mesh(g.missions.cpGeo, g.missions.cpMat); m.renderOrder = 8; HWX.life.kit.scene().add(m); return m; }); this.scale = scale; this.name = r.first; this.draw(); }
  get at() { return this.pts[this.i]; } get last() { return this.i === this.pts.length - 1; } get done() { return this.i >= this.pts.length; }
  draw() { for (const k of [0, 1]) { const p = this.pts[this.i + k], m = this.m[k]; m.visible = !!p; if (!p) continue; m.position.set(p.x, p.y ?? ground(p.x, p.z) + 0.05, p.z); const s = this.scale * (k ? 0.5 : 1); m.scale.set(s, k ? 0.6 : 1.25, s); } const p = this.at; HWX.goal = p ? { x: p.x, z: p.z, kind: 'checkpoint', name: this.last ? 'Finish' : 'Next flag' } : null; }
  // has he driven through it?
  reach(q, d = 15) { const p = this.at; if (!p || hyp(p.x - q.x, p.z - q.z) > d) return false; this.i++; this.draw(); g.audio.play('checkpoint', {}); return true; }
  drop() { for (const m of this.m) m.removeFromParent(); HWX.goal = null; }
}

// ---------- pulling up beside the player ----------
// a place on the road behind him that nobody sees; null = none right now
export function behind(from = 48, to = 130) {
  const v = myCar(), K = kit(), T = g.traffic; if (!v || !K) return null; const o = v.group.position, f = v.forward(), L = K.nearLane(o.x, o.z, 9, (l) => l.ux * f.x + l.uz * f.z > 0.75); if (!L) return null;
  for (let d = from; d < to; d += 11) { let l = L.l, t = L.t - d, n = 0; while (t < 3 && n++ < 3) { const q = T.lanes.filter((a) => a.to === l.from && a.ux * l.ux + a.uz * l.uz > 0.4); if (!q.length) { t = -1; break; } l = q[0]; t += l.len + 13; } if (t < 3) continue; const x = l.ax + l.ux * t, z = l.az + l.uz * t; if (!T.hwSeen(x, z, 1.2) && K.carFree(x, z, 6)) return { x, z, yaw: l.yaw }; }
  return null;
}
// a street in front of him, round a corner or behind a house, to stand across: he meets it, he does not see it appear
export function ahead(from = 80, to = 190) {
  const v = myCar(), T = g.traffic; if (!v) return null; const o = v.group.position, f = v.forward(); let b = null; for (const l of T.lanes) { if (l.k !== 0 || l.len < 40) continue; const x = l.ax + l.ux * l.len * 0.5, z = l.az + l.uz * l.len * 0.5, d = hyp(x - o.x, z - o.z); if (d < from || d > to) continue; const c = ((x - o.x) * f.x + (z - o.z) * f.z) / d; if (c < 0.5 || (b && c <= b.c) || T.hwSeen(x, z, 1.5) || !kit().carFree(x, z, 7)) continue; b = { x, z, yaw: l.yaw + Math.PI / 2, c }; } return b;
}
// somewhere else on the map, standing or rolling: only for a car nobody can see
export function place(v, x, z, yaw, sp = 0) { v.body.setTranslation({ x, y: Math.max(0, ground(x, z)) + 0.15, z }, true); v.body.setRotation({ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) }, true); v.body.setLinvel({ x: Math.sin(yaw) * sp, y: 0, z: Math.cos(yaw) * sp }, true); v.body.setAngvel({ x: 0, y: 0, z: 0 }, true); }
export const shadow = (E, dt) => { const v = myCar(); return v ? level(E, v, dt, behind) : false; }; // beside.js

// a driver in the seat, and what he needs every frame happens in features/life.js (E.chars)
export async function crew(E, v, names) { const K = kit(), c = await K.mkChar(names ? pick(names) : undefined); if (!c) return null; if (E.dead) { K.dropChar(c); return null; } K.seatIn(v, c); E.chars.push(c); return c; }
export function getOut(E, v, flee = false) { const c = E.chars.find((q) => q.hwSeat && q.hwSeat.v === v); if (!c) return; const K = kit(), w = v.doorWorld(1), n = c.name; E.chars.splice(E.chars.indexOf(c), 1); K.dropChar(c); v.door(1, 1.1); g.audio.play('door', { pos: v.group.position }); K.mkPed({ x: w.x, z: w.z, y: w.y, h: v.yaw(), names: n ? [n] : undefined, want: 1.5, male: 1 }).then((e) => { if (e) setTimeout(() => { try { K.dropPed(e, true); if (flee && e.flee) e.flee(v.group.position); } catch (x) {} }, 500); }); }

// extra push of a tuned car (and her nitro): a real force, like the player's
export function boost(v, h, k) { if (!k || v.kinematic || v.dead || !v.grounded) return; const f = v.forward(); v.body.applyImpulse({ x: f.x * k * v.T.mass * h, y: 0, z: f.z * k * v.T.mass * h }, true); }
export const flame = (v, colour = [5, 1.9, 0.5]) => jet.burn(v, 0.016, 0.9, colour);
export const smoke = (v) => { for (const x of [0.4, -0.4]) g.fx.tyreSmoke(v.group.localToWorld(_a.set(x * v.T.W, 0.15, -v.T.wb / 2)), 1); };
export const drainNitro = (dt, k = 40) => { nitro.tank = Math.max(0, nitro.tank - dt * k); };
export const solid = (x, y, z, dx, dz, d) => g.physics.ray(x, y, z, dx, 0, dz, d, GROUPS.STATIC);
