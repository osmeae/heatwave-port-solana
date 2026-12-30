// Officers who run after somebody on foot. They share the work: the fastest one sprints and throws himself at you (jump and he lands on his face), the next two cut you off left and
// right, and as long as nobody may shoot one of them tries his stun gun (he shouts first: keep moving sideways, get away from him, or put something between you).
import * as THREE from 'three';
import { HWX } from '../../core/hooks.js';
import { angDamp, damp } from '../../core/utils.js';

const V = () => new THREE.Vector3(), _v = V(), _a = V(), _b = V(), rnd = Math.random, REACH = 8.2, WARN = 0.95;
const SAY = { taser: ['Taser! TASER!', 'This will sting!', 'Stand still or you will dance!'], tackle: ['Got youuu…!', 'Come HERE!', 'Down you go!'], miss: ['…Ow.', 'Who put that floor there?', 'My knee! My good knee!'], tired: ['Wait… wait…', 'I need… a moment…', 'You are… very… fast…'], hit: ['Easy. It wears off.', 'That is fifty thousand volts, friend.'] }, pick = (a) => a[Math.floor(rnd() * a.length)];

export class Footwork {
  constructor(police) { this.P = police; this.g = police.g; this.t = 0; this.taserCd = 0; this.grace = 0; this.wire = null; this.wireT = 0; this.stat = { tackle: 0, tackled: 0, taser: 0, tased: 0, jumped: 0 }; }
  get up() { const p = this.g.player; return p.state === 'foot' && p.grounded; }

  tick(dt) {
    if (this.taserCd > 0) this.taserCd -= dt; if (this.grace > 0 && this.up) this.grace -= dt; if (this.wireT > 0) this.wires(dt); const P = this.P, p = this.g.player; if (!P.wanted || !P.cops.length) return; for (const c of P.cops) if (c.leapT > 0) this.leap(c, dt); if ((this.t -= dt) > 0) return; this.t = 0.4;
    // who does what
    const L = P.cops.filter((c) => c.alive && c.state !== 'down' && !c.duty && !c.soldier && !c.job && (c.mode === 'arrest' || c.mode === 'fight')).sort((a, b) => a.d - b.d); for (const c of P.cops) c.role2 = ''; if (p.state !== 'foot' || P.surrendering) return; const run = P.speed() > 3.2; let n = 0;
    for (const c of L) { if (c.d > 60) break; if (c.windT === undefined) c.windT = 6 + rnd() * 5; if (run && n === 0 && c.windT > 0) c.role2 = 'runner'; else c.role2 = n % 2 ? 'left' : 'right'; n++; }
  }
  // how fast and where to, while somebody runs away (officers.js, arrest and fight): speed or 0 for "as you like"
  aim(cop, me, out) {
    const P = this.P, v = P.pace(_v), sp = Math.hypot(v.x, v.z); if (sp < 3 || !cop.role2 || cop.d < 3.5) return 0; const s = cop.role2 === 'left' ? 1 : cop.role2 === 'right' ? -1 : 0, k = Math.min(2.2, cop.d / 9), w = s ? Math.min(7, cop.d * 0.45) : 0; out.x = me.x + v.x * k + (v.z / sp) * s * w; out.z = me.z + v.z * k - (v.x / sp) * s * w;
    if (cop.role2 !== 'runner') return 6; return 7.6;
  }
  think(cop, dt) { // every frame for officers near you; true = he is busy with it
    const P = this.P, p = this.g.player; if (cop.leapT > 0) return true; if (p.state !== 'foot' || P.surrendering || P.pull.cop === cop) { cop.taseT = 0; return false; } const sp = P.speed();
    if (cop.role2 === 'runner' && sp > 3) { cop.windT -= dt; if (cop.windT <= 0) { cop.windT = -5; if (cop.d < 30) P.ui.bark(cop, pick(SAY.tired)); } } else if (cop.windT < 0 && (cop.windT += dt) >= 0) cop.windT = 5 + rnd() * 5;
    if (cop.role2 === 'runner' && !(this.grace > 0) && cop.d < 2.5 && cop.d > 0.9 && sp > 3.6 && cop.los && !(cop.leapCd > cop.t) && cop.speed > 5 && Math.abs(cop.dy || 0) < 0.8) return this.jumpAt(cop, p);
    return this.stun(cop, p, dt, sp);
  }
  // ---------------- the dive ---------------- (who has just been on the ground gets a fair start: `grace`)
  jumpAt(cop, p) { cop.leapT = 0.26; cop.leapCd = cop.t + 9; this.stat.tackle++; const dx = p.renderPos.x - cop.pos.x, dz = p.renderPos.z - cop.pos.z, l = Math.hypot(dx, dz) || 1, v = this.P.pace(_v); cop.dive = { x: dx / l, z: dz / l }; this.P.ui.bark(cop, pick(SAY.tackle)); cop.knockDown(V().set((dx / l) * 5.4 + v.x * 0.75, 2.1, (dz / l) * 5.4 + v.z * 0.75)); return true; }
  leap(cop, dt) {
    cop.leapT -= dt; if (cop.leapT > 0) return; const p = this.g.player, r = cop.c.ragdoll, at = r && r.pelvisPos ? r.pelvisPos(_a) || _a : cop.pos, d = Math.hypot(p.renderPos.x - at.x, p.renderPos.z - at.z), hit = this.up && d < 1.75;
    this.grace = hit ? 8 : 3.5; if (hit) { this.stat.tackled++; const v = this.P.pace(_v); p.knockDown(V().set(v.x * 0.7 + cop.dive.x * 2.6, 0.9, v.z * 0.7 + cop.dive.z * 2.6), null, 3); this.g.audio.play('bodyhit', { pos: p.renderPos, vol: 1 }); this.g.cam.shake(0.3); } else { if (p.state === 'foot' && !p.grounded) { this.stat.jumped++; HWX.chase.score('JUMPED THE TACKLE', 25, 40); } this.P.ui.bark(cop, pick(SAY.miss)); }
  }
  // ---------------- the stun gun ----------------
  stun(cop, p, dt, sp) {
    const P = this.P; if (P.lethal() || P.wanted > 2) { cop.taseT = 0; return false; } if (!(cop.taseT > 0)) { if (this.taserCd > 0 || this.grace > 0 || cop.rank > 1 || !cop.los || cop.d > REACH - 0.8 || cop.d < 2.2 || sp < 1.6 || cop.role2 === 'runner') return false; cop.taseT = 0.001; this.taserCd = 9 + rnd() * 5; this.stat.taser++; P.ui.bark(cop, pick(SAY.taser)); this.g.audio.play('warn', { pos: cop.pos, vol: 0.6 }); }
    cop.taseT += dt; const me = p.renderPos; cop.speed = damp(cop.speed, 1.2, 5, dt); cop.heading = angDamp(cop.heading, Math.atan2(me.x - cop.pos.x, me.z - cop.pos.z), 9, dt); (cop.c.aim ||= V()).set(me.x, me.y + 1.1, me.z); cop.c.aimW = damp(cop.c.aimW, 1, 12, dt); if (cop.taseT < WARN) return true; cop.taseT = 0;
    const v = P.pace(_v), dx = me.x - cop.pos.x, dz = me.z - cop.pos.z, l = Math.hypot(dx, dz) || 1, side = Math.abs(v.x * dz - v.z * dx) / l, ok = l < REACH && side < 4.4 && this.up && P.search.clear(cop.pos, 1.4, me, 1.1); this.shootWire(cop, me, ok, dx / l, dz / l);
    if (ok) { this.grace = 8; this.stat.tased++; p.knockDown(V().set(v.x * 0.5, 0.5, v.z * 0.5), null, 2); this.g.cam.shake(0.25); this.g.hud.notify('Stunned! Get up and run.'); } return true;
  }
  shootWire(cop, me, ok, x, z) {
    if (!this.wire) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(2 * 2 * 3 * 4), 3)); this.wire = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: '#bfe6ff' })); this.wire.frustumCulled = false; }
    this.g.engine.scene.add(this.wire); this.wireT = 0.55; const h = cop.c.bones.rhand; if (h) h.getWorldPosition(_a); else _a.copy(cop.pos).setY(cop.pos.y + 1.3); _b.set(ok ? me.x : cop.pos.x + x * REACH, ok ? me.y + 1.05 : cop.pos.y + 0.15, ok ? me.z : cop.pos.z + z * REACH); const P = this.wire.geometry.attributes.position, A = P.array; let i = 0;
    for (const s of [-0.05, 0.05]) for (let k = 0; k < 4; k++) for (const q of [k / 4, (k + 1) / 4]) { A[i++] = _a.x + (_b.x - _a.x) * q - z * s * q; A[i++] = _a.y + (_b.y - _a.y) * q - Math.sin(q * Math.PI) * 0.22 + s * q; A[i++] = _a.z + (_b.z - _a.z) * q + x * s * q; } P.needsUpdate = true; this.g.audio.play('bullet_metal', { pos: _a, vol: 0.5 });
  }
  wires(dt) { this.wireT -= dt; if (this.wireT <= 0) return void this.wire.removeFromParent(); const F = this.g.fx; if (F && F.add && rnd() < dt * 60) { const A = this.wire.geometry.attributes.position.array, k = rnd() < 0.5 ? 0 : 21; F.add.emit(_a.set(A[k], A[k + 1], A[k + 2]), _b.set((rnd() - 0.5) * 2, rnd() * 1.5, (rnd() - 0.5) * 2), 0.12, 0.05, 0, [2.5, 4.5, 8, 1], [0.5, 1, 3, 0], 0.5, 4); } }
}
