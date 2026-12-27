// Driving a tank: the view stays where you look and the turret follows it, left click fires, right click looks through the gunner's sight. In and out through the hatch.
import * as THREE from 'three';
import { GROUPS } from '../world/physics.js';
import { clamp, damp, angWrap } from '../core/utils.js';
import { HWX } from '../core/hooks.js';

const V = () => new THREE.Vector3(), _m = V(), _d = V(), _p = V(), _b = V(), _f = V(), LOAD = 2.3, SHELL = { speed: 210, drop: 6, power: 1.35, life: 4 };
const mine = (p) => (p.state === 'car' && p.vehicle && p.vehicle.turret && !p.vehicle.dead ? p.vehicle : null);

// one shot. by: the player or a soldier
export function shoot(v, by, spread = 0) {
  const g = HWX.g, S = v.turret; if (S.load > 0 || v.dead) return false; S.load = LOAD; S.shot(); S.muzzle(_m, _d); if (spread) { _d.x += (Math.random() - 0.5) * spread; _d.y += (Math.random() - 0.5) * spread * 0.5; _d.z += (Math.random() - 0.5) * spread; _d.normalize(); }
  // a thing right in front of the barrel: the shell goes off there, not behind it
  const c = _p.copy(v.group.position); c.y += 1.9; const l = _b.copy(_m).sub(c).length(), h = g.physics.ray(c.x, c.y, c.z, _b.x / l, _b.y / l, _b.z / l, l, GROUPS.STATIC | GROUPS.CAR, undefined, v.body), at = h ? c.addScaledVector(_b.divideScalar(l), Math.max(0, h.toi - 0.3)).clone() : _m.clone();
  HWX.ordnance.fire({ ...SHELL, pos: at, dir: _d.clone(), by, from: v });
  // fire forwards and out of both sides of the muzzle brake, then smoke
  const f = g.fx, P = _m; f.flash(P, 0xffb060, 60, 0.12, 40); HWX.gunfx.flash(P, _d, 3); for (const s of [1, -1]) HWX.gunfx.flash(P, _f.set(_d.z * s, 0.1, -_d.x * s).normalize(), 1.7); for (let i = 0; i < 16; i++) { const a = Math.random() * 6.28, r = Math.random() * 2.2; f.smoke.emit(P.clone().addScaledVector(_d, Math.random() * 1.4), new THREE.Vector3(_d.x * (4 + 7 * Math.random()) + Math.cos(a) * r, _d.y * 6 + Math.random() * 1.4, _d.z * (4 + 7 * Math.random()) + Math.sin(a) * r), 0.7 + Math.random() * 1.1, 0.5, 2.4, [0.62, 0.6, 0.56, 0.55], [0.5, 0.5, 0.5, 0], 2.2); } for (let i = 0; i < 7; i++) f.add.emit(P.clone().addScaledVector(_d, i * 0.28), _d.clone().multiplyScalar(9), 0.09, 0.9 - i * 0.08, 1.5, [7, 4, 1.5, 1], [3, 0.8, 0.1, 0], 1);
  if (f.dust) f.dust(_b.copy(P).setY(Math.max(0.2, g.physics.groundY(P.x, P.z, P.y + 1))), 5); g.audio.play('explosion', { pos: P, vol: 0.7 }); const b = v.body, I = v.T.mass * 1.15; b.applyImpulseAtPoint({ x: -_d.x * I, y: 0, z: -_d.z * I }, { x: P.x - _d.x * 4, y: v.group.position.y + 1.7, z: P.z - _d.z * 4 }, true);
  const d = g.cam.cam.position.distanceTo(P); g.cam.shake(clamp(1 - d / 40, 0, 1) * 0.7); if (by === g.player) { g.police.crime('gunfire', P); g.peds.panic(P, by, 60); } return true;
}
HWX.tankShoot = shoot;

HWX.pIn.push((p, dt, inp, cam) => {
  const v = mine(p); if (!v) return false; const g = p.g; v.turret.aim(cam.aimPoint(p), dt); const pad = inp.device === 'pad' && inp.pad.on ? inp.pad.was : null; if (pad) inp.mouse.right = !!pad[4]; if (inp.mouse.leftPressed || inp.mouse.left || inp.hit('fire') || inp.down('fire') || (pad && pad[5])) { if (shoot(v, p)) sight.flash = 1; } return false; // driving stays as in any car
});

// climbing in or out: from the view over his shoulder to the view over the tank or back, without a cut. The mouse stays free
const climber = (p) => (p.entry && p.entry.tank && p.entry.plan && (p.state === 'enter' || p.state === 'busted') ? p.entry : null), _s = V();
function climbCam(cc, dt, p, E) {
  const g = p.g, v = E.v, q = v.group.position, w = E.k; cc.skip = v.body; cc.footCam(dt, p); cc.ease = 0.6; const C = cc.cam.position, f = cc.forwardVec(_f);
  // not into the tank: the view rises over it
  v.group.worldToLocal(_s.copy(C)); const over = clamp((2.5 - Math.abs(_s.x)) / 0.7, 0, 1) * clamp((4.2 - Math.abs(_s.z)) / 0.7, 0, 1); E.lift = damp(E.lift ?? 0, Math.max(0, 2.9 - _s.y) * over, 9, dt); C.y += E.lift;
  const T = _p.set(q.x, q.y + 3.1, q.z), D = cc.carMode === 1 ? 13.5 : 9.6; let d = D; const h = g.physics.ray(T.x, T.y, T.z, -f.x, -f.y, -f.z, D + 0.4, GROUPS.STATIC, undefined, v.body); if (h) d = Math.max(1, h.toi - 0.4); if (!E.cam) { E.cam = 1; if (!E.out) sight.d = Math.min(d, 9); } sight.d = d < sight.d ? damp(sight.d, d, 12, dt) : damp(sight.d, d, 4, dt);
  _b.copy(T).addScaledVector(f, -sight.d); _b.y = Math.max(_b.y, q.y + 0.7); C.lerp(_b, w); cc.cam.lookAt(_b.copy(C).add(f)); cc.pos.copy(C); cc.fovTarget = cc.baseFov; if (E.out) cc.wasCar = false;
  // on the way in the view swings round behind the tank, unless he looks about himself
  if (!E.out && E.on && E.t > 0.45 && cc.lastLook > 0.5) { const e = angWrap(v.yaw() - cc.yaw); cc.turnV = damp(cc.turnV || 0, clamp(e * 2.6, -1.75, 1.75), 5, dt); cc.yaw += cc.turnV * dt; cc.pitch = damp(cc.pitch, 0.075, 2.5, dt); } else cc.turnV = 0;
  if (!E.out) { sight.init = 1; sight.v = v; cc.outYaw = cc.yaw; } sight.zoom = 0; return true;
}

// the view: free, not turned along with the hull
HWX.cam.push((cc, dt, p, inp) => {
  const E = climber(p); if (E) return climbCam(cc, dt, p, E); cc.skip = null; const v = mine(p); if (!v) { sight.zoom = 0; return false; } const g = p.g, q = v.group.position, aim = inp && (inp.mouse.right || inp.down('aim')), gun = cc.carMode === 2 || aim; sight.zoom = damp(sight.zoom, gun ? 1 : 0, 12, dt); cc.wasCar = true; cc.carInit = false; cc.camCar = null; cc.outYaw = cc.yaw; cc.pitch = clamp(cc.pitch, -0.5, 1.1); if (!sight.init || sight.v !== v) { sight.init = 1; sight.v = v; cc.yaw = cc.outYaw = v.yaw(); cc.pitch = 0.075; sight.d = 9; }
  const f = cc.forwardVec(_f), T = _p.set(q.x, q.y + 3.1, q.z), D = cc.carMode === 1 ? 13.5 : 9.6; let d = D; const h = g.physics.ray(T.x, T.y, T.z, -f.x, -f.y, -f.z, D + 0.4, GROUPS.STATIC, undefined, v.body); if (h) d = Math.max(1, h.toi - 0.4); sight.d = damp(sight.d, d, d < sight.d ? 16 : 4, dt);
  const c = cc.cam; c.position.copy(T).addScaledVector(f, -sight.d); c.position.y = Math.max(c.position.y, q.y + 0.7); if (sight.zoom > 0.002) { v.turret.hatch(_b, 0.55); _b.addScaledVector(f, 0.9); c.position.lerp(_b, sight.zoom); } c.lookAt(_b.copy(c.position).add(f)); cc.pos.copy(c.position); cc.curDist = sight.d; cc.fovRate = 10; cc.fovTarget = cc.baseFov * (1 - 0.62 * (gun ? 1 : 0)); return true;
});

// ---------- the sight: a cross where you look, a ring where the gun really points, and how far the next shell is loaded ----------
const sight = { zoom: 0, flash: 0, d: 9, el: null, on: false };
function build(g) {
  const e = (sight.el = document.createElement('div')); e.id = 'gunsight'; e.style.cssText = 'position:absolute;inset:0;pointer-events:none;display:none';
  e.innerHTML = '<svg class="x" width="44" height="44" viewBox="-22 -22 44 44" style="position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);overflow:visible"><g stroke="#fff" stroke-width="1.6" style="filter:drop-shadow(0 0 1.5px rgba(0,0,0,.9))"><path d="M-14 0H-5M5 0H14M0 5V14"/><circle r="1.1" fill="#fff" stroke="none"/></g></svg><svg class="o" width="60" height="60" viewBox="-30 -30 60 60" style="position:absolute;left:0;top:0;overflow:visible"><circle r="19" fill="none" stroke="rgba(0,0,0,.4)" stroke-width="4"/><circle class="b" r="19" fill="none" stroke="rgba(255,255,255,.28)" stroke-width="2"/><circle class="l" r="19" fill="none" stroke="#ffc24d" stroke-width="2.4" stroke-dasharray="119.4" stroke-dashoffset="0" transform="rotate(-90)"/></svg><div class="s" style="position:absolute;inset:0;opacity:0;background:radial-gradient(circle at 50% 50%,transparent 0 36vh,rgba(4,8,5,.55) 39vh,rgba(2,4,3,.93) 47vh)"></div>';
  sight.o = e.querySelector('.o'); sight.l = e.querySelector('.l'); sight.s = e.querySelector('.s'); (g.hud.root || document.body).appendChild(e);
}
HWX.boot.push((g) => { try { build(g); } catch (x) { console.warn('[tank] sight', x); } });
HWX.tick.push((g, dt) => {
  const p = g.player, v = p && mine(p), on = !!v && g.state === 'play' && !g.hud.mapOpen; if (p && p.c && p.c.root) { const hide = !!v; if (hide !== !!sight.hid) { sight.hid = hide; p.c.root.visible = !hide; } } if (!sight.el) return; if (on !== sight.on) { sight.on = on; sight.el.style.display = on ? '' : 'none'; } if (!on) { if (!climber(p)) sight.init = 0; return; }
  const S = v.turret, c = g.cam.cam; S.muzzle(_m, _d); const h = g.physics.ray(_m.x, _m.y, _m.z, _d.x, _d.y, _d.z, 260, GROUPS.STATIC | GROUPS.CAR, undefined, v.body); _p.copy(_m).addScaledVector(_d, h ? h.toi : 260).project(c); const W = innerWidth, H = innerHeight, vis = _p.z < 1 && Math.abs(_p.x) < 1.2 && Math.abs(_p.y) < 1.2; sight.o.style.opacity = vis ? 1 : 0; if (vis) sight.o.style.transform = `translate(${((_p.x + 1) / 2 * W - 30).toFixed(1)}px,${((1 - _p.y) / 2 * H - 30).toFixed(1)}px)`;
  const k = 1 - S.load / LOAD; sight.l.setAttribute('stroke-dashoffset', (119.4 * (1 - k)).toFixed(1)); sight.l.setAttribute('stroke', k >= 1 ? '#8fe388' : '#ffc24d'); sight.s.style.opacity = (sight.zoom * 0.95).toFixed(2);
});
HWX.tankSight = sight;

// the first words when you sit in it
let told = null;
HWX.tick.push((g) => {
  const v = g.player && mine(g.player); if (!v) { told = null; return; } if (v === told) return; told = v; const t = g.touch && g.touch.enabled;
  setTimeout(() => { if (mine(g.player) === v) g.hud.subtitle(t ? '<b>FIRE</b>: main gun · swipe to turn it · <b>CAM</b>: gun sight' : '<b>left click</b> main gun, the mouse turns it · hold <b>right mouse</b> gun sight', 6); }, 3600);
});
