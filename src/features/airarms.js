// Weapons of the army's aircraft when you fly them: the fighter's cannon and its four missiles that follow the target they have locked, and
// the gun and rockets of the army helicopter. Left mouse = gun, X or (jet, in the air) Space = missile. HWX.airarms.shoot is also used by pilots of the army.
import * as THREE from 'three';
import { GROUPS } from '../world/physics.js';
import { clamp } from '../core/utils.js';
import { HWX } from '../core/hooks.js';

const V = () => new THREE.Vector3(), _m = V(), _d = V(), _a = V(), _b = V(), _p = V(), _q = V(), RELOAD = 13, RANGE = 1700;
const kind = (c) => (c && !c.dead ? (c.isPlane && c.S.army ? 'jet' : c.liv === 'army' ? 'heli' : null) : null), root = (c) => (c.isPlane ? c.look.root : c.group), speedOf = (c, o) => (c.isPlane ? o.copy(c.vel) : o.copy(c.body.linvel()));
const A = (HWX.airarms = { of: kind, lock: null, lockT: 0, gunT: 0, el: null, on: false, n: 0 });

// one bullet of an aircraft gun: a ray with everything it can hit. Returns the thing that was hit
A.shoot = (by, from, pos, dir, o = {}) => {
  const g = HWX.g, me = g.player, max = o.range || 1100, skip = from && (from.body || null); let far = max, what = null, at = null;
  const h = g.physics.ray(pos.x, pos.y, pos.z, dir.x, dir.y, dir.z, max, GROUPS.STATIC | GROUPS.CAR | GROUPS.PROP, undefined, skip); if (h) { far = h.toi; what = g.vehicles.byCollider.get(h.collider.handle) || 'world'; }
  if (max > 5) { const r = g.weapons.rayPeds(pos, dir, Math.min(far, 700), by); if (r) { far = r.t; what = r.ped; } }
  for (const [w, p, r] of HWX.ordnance.targets()) { if (w === from) continue; _q.copy(p).sub(pos); const t = clamp(_q.dot(dir), 0, far); if (_q.addScaledVector(dir, -t).lengthSq() < r * r * (o.easy || 1.4)) { far = t; what = w; } }
  if (by !== me && me.state !== 'car' && me.state !== 'craft') { _q.copy(me.renderPos); _q.y += 1; _q.sub(pos); const t = clamp(_q.dot(dir), 0, far); if (_q.addScaledVector(dir, -t).lengthSq() < 0.7) { far = t; what = me; } }
  at = pos.clone().addScaledVector(dir, far); const fx = g.fx, dmg = o.damage || 60; if (o.trace !== false) fx.tracer(pos.clone().addScaledVector(dir, 4), at);
  if (!what) return null; if (what !== me) { fx.sparks(at, 5); if (what === 'world') fx.impact(at, h ? _b.set(h.nx, h.ny, h.nz).clone() : _b.set(0, 1, 0).clone()); }
  if (what === 'world') return what; if (what.isPlane) { if (what !== me.craft || by !== me) what.hurt(dmg * 0.16, 0.25); } else if (what.vehicleKind || what.T) { if (what.wheels) { if (what.kinematic) what.makeDynamic(); if (by === me) what.lastShooter = me; what.health -= dmg * (what.T.armour ? 0.12 : 1); } } else if (what === me) me.damage(dmg * 0.22, by, null, 'gun'); else if (what.brain || what.isPed || what.pos) { if (what.damage) what.damage(dmg * 2, by, dir, at); else if (typeof what.health === 'number') what.health -= dmg; } else if (typeof what.health === 'number') what.health -= dmg * 0.5;
  return what;
};
// the best thing to lock on to: near the middle of the view, not hidden, moving things and the police first
function find(g, c, eye, dir) {
  let best = null, bs = 1e9; const try1 = (o, p, w) => { _a.copy(p).sub(eye); const l = _a.length(); if (l < 60 || l > RANGE) return; const k = _a.dot(dir) / l; if (k < 0.965) return; const s = Math.acos(Math.min(1, k)) * (1 + l / 1500) * w; if (s < bs) { bs = s; best = { o, p, l }; } };
  for (const v of g.vehicles.list) if (!v.dead && !v.stowed && !v.parked) try1(v, v.group.position, v.police || v.T.army ? 0.6 : 1.5); for (const [o, p] of HWX.ordnance.targets()) if (o !== c) try1(o, p, 0.4);
  if (!best) return null; _a.copy(best.p); _a.y += 1; _a.sub(eye); const l = _a.length(); _a.divideScalar(l); return g.physics.ray(eye.x, eye.y, eye.z, _a.x, _a.y, _a.z, l - 5, GROUPS.STATIC, undefined, c.body) ? null : best;
}
const where = (o) => (o.group && o.group.position) || o.pos, gone = (o) => !o || o.dead || o.stowed || (o.on === 0 && 'spot' in o);

// what is in the middle of the picture, seen past the own aircraft
const _h = V(), _f = V();
function ahead(g, c) { const e = g.cam.cam.position, f = g.cam.cam.getWorldDirection(_f), s = Math.max(0, _h.copy(c.group.position).sub(e).dot(f)) + 3.5, h = g.physics.ray(e.x + f.x * s, e.y + f.y * s, e.z + f.z * s, f.x, f.y, f.z, 900, GROUPS.STATIC | GROUPS.CAR, undefined, c.body); return _h.copy(e).addScaledVector(f, s + (h ? h.toi : 900)); }
function weapons(g, c, k, dt, inp) {
  const pl = g.player, r = root(c), air = c.isPlane ? c.mode === 'air' : !c.grounded; if (c.arms === undefined) c.arms = k === 'jet' ? 4 : 8; const full = k === 'jet' ? 4 : 8; if (c.arms < full) { c.armT = (c.armT || 0) + dt; if (c.armT > (k === 'jet' ? RELOAD : 6)) { c.armT = 0; c.arms++; } }
  r.updateWorldMatrix(true, false); const nose = _d.set(0, 0, 1).transformDirection(r.matrixWorld), muzzle = c.isPlane ? c.look.world(c.look.A.gun, _m) : _m.set(0, 0.62, 2.5).applyMatrix4(r.matrixWorld);
  // where the shots go: a jet shoots along its nose and helps a little when a target is almost in line; the gun of the helicopter turns
  const dir = _p.copy(nose); if (k === 'heli') { dir.copy(ahead(g, c)).sub(muzzle).normalize(); if (dir.dot(nose) < 0.35) dir.lerp(nose, 0.6).normalize(); }
  if (A.lock && k === 'jet') { const T = where(A.lock); _a.copy(T); if (A.lock.velocity) _a.addScaledVector(A.lock.velocity(), T.distanceTo(muzzle) / 900); else if (A.lock.vel) _a.addScaledVector(A.lock.vel, T.distanceTo(muzzle) / 900); _a.y += 0.6; _a.sub(muzzle).normalize(); if (_a.dot(nose) > 0.9965) dir.copy(_a); }
  A.dir = (A.dir || V()).copy(dir); A.from = (A.from || V()).copy(muzzle); const fire = inp.mouse.left || inp.down('fire'); A.gunT -= dt;
  if (fire && A.gunT <= 0) {
    A.gunT = 0.065; A.n++; _b.set((Math.random() - 0.5) * 0.007, (Math.random() - 0.5) * 0.007, (Math.random() - 0.5) * 0.007).add(dir).normalize(); const w = A.shoot(pl, c, muzzle.clone(), _b.clone(), { damage: k === 'jet' ? 85 : 55, trace: A.n % 2 === 0 }); if (w && w !== 'world' && HWX.crosshair && HWX.crosshair.hitMark) HWX.crosshair.hitMark(!!w.dead);
    g.fx.flash(muzzle, 0xffc070, 14, 0.05, 16); g.cam.shake(0.07); if (A.n % 2) g.audio.play('gun_rifle', { pos: muzzle.clone(), vol: 0.75 }); if (A.n % 14 === 1) { g.police.crime('gunfire', muzzle); g.peds.panic(muzzle, pl, 90); }
  }
  if (inp.hit('x') || (k === 'jet' ? air && (inp.hit(' ') || inp.hit('space') || inp.hit('jump')) : inp.touch.active && inp.hit('horn'))) {
    if (c.arms > 0) { c.arms--; const T = A.lockK >= 1 ? A.lock : null, i = c.arms, p = c.isPlane && c.look.stores ? c.look.stores[i].getWorldPosition(V()) : V().set(i % 2 ? 1.15 : -1.15, 0.7, 0.5).applyMatrix4(r.matrixWorld), v = speedOf(c, V()); const f = T ? nose.clone() : dir.clone();
      HWX.ordnance.fire({ kind: 'missile', pos: p.addScaledVector(nose, 1.5), dir: f, speed: 60 + Math.max(0, v.dot(f)), power: 1.45, by: pl, from: c, life: 8, turn: 2.3, target: T ? () => (gone(T) ? null : _b.copy(where(T)).setY(where(T).y + 0.7)) : null });
      g.audio.play('swing', { pos: p, vol: 1 }); g.audio.play('explosion', { pos: p, vol: 0.18 }); g.cam.shake(0.25); g.police.crime('gunfire', p);
    } else g.audio.play('dry', { pos: r.position });
  }
  // locking
  if ((A.lockT -= dt) <= 0) { A.lockT = 0.12; const e = g.cam.cam.position, f = k === 'jet' ? nose : g.cam.cam.getWorldDirection(_a).clone(), b = find(g, c, k === 'jet' ? muzzle.clone() : e.clone(), f.clone()), o = b && b.o; if (o !== A.lock) { A.lock = o || null; A.lockK = 0; } }
  if (A.lock) { if (gone(A.lock)) A.lock = null; else { const was = A.lockK; A.lockK = Math.min(1, (A.lockK || 0) + dt / 0.7); if (was < 1 && A.lockK >= 1) g.audio.play('menu', { vol: 0.35 }); } }
}
HWX.pIn.unshift((pl, dt, inp) => { const c = pl.state === 'craft' ? pl.craft : null, k = kind(c); if (k && !c.entering) weapons(pl.g, c, k, dt, inp); return false; });

// ---------- the sight ----------
function build(g) {
  const e = (A.el = document.createElement('div')); e.id = 'airarms'; e.style.cssText = 'position:absolute;inset:0;pointer-events:none;display:none;font:700 13px Inter,Arial,sans-serif;color:#d9ffe0;text-shadow:0 1px 3px rgba(0,0,0,.8)';
  e.innerHTML = '<svg class="g" width="40" height="40" viewBox="-20 -20 40 40" style="position:absolute;left:0;top:0;overflow:visible"><g stroke="#9dffb0" stroke-width="1.5" fill="none" style="filter:drop-shadow(0 0 1.5px rgba(0,0,0,.9))"><path d="M-15 0H-6M6 0H15M0 -15V-6M0 6V15"/><circle r="1.2" fill="#9dffb0" stroke="none"/></g></svg><svg class="t" width="60" height="60" viewBox="-30 -30 60 60" style="position:absolute;left:0;top:0;overflow:visible"><g class="c" fill="none" stroke="#9dffb0" stroke-width="2.2"><path d="M-20 -11V-20H-11M11 -20H20V-11M20 11V20H11M-11 20H-20V11"/></g></svg><div class="d" style="position:absolute;left:0;top:0;white-space:nowrap"></div><div class="m" style="position:absolute;left:min(50%,calc(100% - 470px));bottom:13%;transform:translateX(-50%);display:flex;gap:5px;align-items:center"></div>';
  for (const k of ['g', 't', 'd', 'm', 'c']) A['e' + k] = e.querySelector('.' + k); (g.hud.root || document.body).appendChild(e);
}
HWX.boot.push((g) => { try { build(g); } catch (x) { console.warn('[airarms]', x); } });
HWX.tick.push((g) => {
  const pl = g.player, c = pl && pl.state === 'craft' ? pl.craft : null, k = kind(c), on = !!k && g.state === 'play' && !g.hud.mapOpen && !(c.entering); if (!A.el) return; if (on !== A.on) { A.on = on; A.el.style.display = on ? '' : 'none'; if (on) A.said = undefined; } if (!on) { A.lock = null; return; } if (!A.dir) return;
  const cam = g.cam.cam, W = innerWidth, H = innerHeight, put = (el, p, s, dx = 0, dy = 0) => { _a.copy(p).project(cam); const v = _a.z < 1 && Math.abs(_a.x) < 1 && Math.abs(_a.y) < 1; el.style.opacity = v ? 1 : 0; if (v) el.style.transform = `translate(${((_a.x + 1) / 2 * W - s + dx).toFixed(1)}px,${((1 - _a.y) / 2 * H - s + dy).toFixed(1)}px)`; return v; };
  put(A.eg, _b.copy(A.from).addScaledVector(A.dir, 700), 20); const L = A.lock; if (L) { const p = where(L), full = A.lockK >= 1; put(A.et, _b.copy(p).setY(p.y + 0.8), 30); const s = 1.7 - 0.7 * (A.lockK || 0); A.ec.setAttribute('transform', `scale(${s.toFixed(2)})`); A.ec.setAttribute('stroke', full ? '#ff5a4d' : '#9dffb0'); put(A.ed, _b.copy(p).setY(p.y + 0.8), 0, 28, -8); A.ed.textContent = `${full ? 'LOCK ' : ''}${Math.round(p.distanceTo(root(c).position))} m`; A.ed.style.color = full ? '#ff9a90' : '#d9ffe0'; } else { A.et.style.opacity = 0; A.ed.style.opacity = 0; }
  const n = c.arms ?? 4, key = n + k; if (A.said !== key) { A.said = key; const all = k === 'jet' ? 4 : 8; A.em.innerHTML = `<span style="opacity:.8">${k === 'jet' ? 'MISSILES' : 'ROCKETS'}</span>` + Array.from({ length: all }, (_, i) => `<i style="display:inline-block;width:5px;height:15px;border-radius:3px 3px 1px 1px;background:${i < n ? '#9dffb0' : 'rgba(255,255,255,.2)'}"></i>`).join(''); }
});
HWX.enter.push((pl, c) => { if (!c || c.isBoat || !kind(c)) return; const t = pl.g.touch && pl.g.touch.enabled; const jet = kind(c) === 'jet'; setTimeout(() => { if (pl.craft === c) pl.g.hud.subtitle(t ? (jet ? '<b>FIRE</b>: gun · <b>MISSILE</b>: it follows the target in the red corners' : '<b>FIRE</b>: gun · <b>ROCKET</b>: it follows the target in the red corners') : jet ? '<b>Left mouse</b>: gun · <b>Space</b> in the air: missile, it follows the target in the red corners' : '<b>Left mouse</b>: gun · <b>X</b>: rocket, it follows the target in the red corners', 7); }, 4200); });
