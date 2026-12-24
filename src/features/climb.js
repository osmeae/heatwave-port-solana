// Climbing: jump, then press jump again in the air in front of something. Up to about three metres the hands find the edge, the body is pulled up, a knee
// goes over it and you stand on top; over a thin wall or a fence the legs swing across and you drop on the other side; a low wall is vaulted with one hand.
// The way is worked out before it starts (probe), the body follows it, and hands and feet are put on the real edge every frame.
import * as THREE from 'three';
import { HWX } from '../core/hooks.js';
import { GROUPS, membership } from '../world/physics.js';
import { clamp, damp, lerp, smooth, angWrap } from '../core/utils.js';
import { rotWorld, solveTwoBone } from '../entities/characters.js';

const V = () => new THREE.Vector3(), _a = V(), _b = V(), _c = V(), _d = V(), _e = V(), _r = V(), _q = new THREE.Quaternion();
const SOLID = GROUPS.STATIC | GROUPS.CAR | GROUPS.PROP, REACH = 2.75;
const S = HWX.climb = { on: 0, t: 0, want: 0, plan: null, count: 0, probe, active: (p) => S.on > 0 && p.state === 'foot' };
let cap = null;

// what is in front of the player, and is there a way up or over? null or { kind: 'vault' | 'up' | 'over', X, Z: the face of the wall, fx, fz: into it, top, deep, H, land }
function probe(p) {
  const P = p.g.physics, b = p.body.translation(), sp = Math.hypot(p.vel.x, p.vel.z); let fx = Math.sin(p.heading), fz = Math.cos(p.heading), hit = null; if (sp > 0.8) { fx = p.vel.x / sp; fz = p.vel.z / sp; }
  for (const dy of [0.3, 0.75, 1.2, 1.65]) { const r = P.ray(b.x, b.y + dy, b.z, fx, 0, fz, 1.25, SOLID); if (r && r.toi > 0.01 && Math.abs(r.ny) < 0.5 && (!hit || r.toi < hit.toi)) hit = r; }
  if (!hit) return null; const V0 = p.g.vehicles.byCollider.get(hit.collider.handle); if (V0 && (Math.abs(V0.speed || 0) > 0.8 || V0.kinematic)) return null;
  let nx = hit.nx, nz = hit.nz; const l = Math.hypot(nx, nz) || 1; nx /= l; nz /= l; if (-(nx * fx + nz * fz) < 0.5) return null; let X = b.x + fx * hit.toi, Z = b.z + fz * hit.toi; fx = -nx; fz = -nz; // squarely against it
  let top = -1e9; const y1 = b.y + REACH + 0.35, down = (q) => { const r = P.ray(X + fx * q, y1, Z + fz * q, 0, -1, 0, REACH + 0.1, SOLID); return r && r.toi > 0.02 && r.ny > 0.6 ? y1 - r.toi : -1e9; }; for (const q of [0.03, 0.08, 0.16, 0.3]) top = Math.max(top, down(q));
  if (V0) { const at = [0, 0.08, 0.16, 0.24, 0.32, 0.4, 0.5, 0.62, 0.75], ys = at.map(down); top = Math.max(...ys); const q0 = at[ys.findIndex((y) => y >= top - 0.07)]; X += fx * q0; Z += fz * q0; } // the sides of a car lean inwards: the edge of its roof or bonnet is further in
  const H = top - b.y; if (!(H > 0.35 && H <= REACH)) return null; if (P.ray(X - fx * 0.3, top + 0.3, Z - fz * 0.3, fx, 0, fz, 0.62, SOLID)) return null; // it goes on above, or something hangs over it
  let deep = 0; for (const q of [0.1, 0.2, 0.3, 0.42, 0.55, 0.7]) { if (Math.abs(down(q) - top) > 0.28) break; deep = q; } const mv = sp > 1.4 || p.wantSpeed > 1.4;
  cap ||= new P.R.Capsule(0.5, 0.27); const room = (q, y) => !P.world.intersectionWithShape({ x: X + fx * q, y: y + 0.84, z: Z + fz * q }, { x: 0, y: 0, z: 0, w: 1 }, cap, undefined, membership(0xffff, SOLID)); const base = { X, Z, fx, fz, top, deep, H };
  if (deep >= 0.55 && !(H < 1.15 && mv)) return room(0.46, top + 0.05) ? { ...base, kind: H < 1.2 ? 'step' : 'up', land: { x: X + fx * 0.46, y: top, z: Z + fz * 0.46 } } : null;
  if (deep >= 0.55) return room(0.6, top + 0.05) ? { ...base, kind: 'vault', land: { x: X + fx * 0.75, y: top, z: Z + fz * 0.75 } } : null; // up a step at a run
  let far = deep + 0.62; const r = P.ray(X + fx * far, top + 0.4, Z + fz * far, 0, -1, 0, 6.6, SOLID); if (!r || !room(far, top - 0.35)) return null; const y = top + 0.4 - r.toi;
  return { ...base, kind: H < 1.15 ? 'vault' : 'over', land: { x: X + fx * far, y: Math.max(y, top - 1.15), z: Z + fz * far }, ground: y };
}
S.start = (p, w) => {
  const b = p.body.translation(), hang = Math.min(w.H, 1.85); S.plan = w; S.on = 1; S.set = null; S.t = 0; S.want = 0; S.count++; S.h0 = p.heading; S.h1 = Math.atan2(w.fx, w.fz); S.dur = w.kind === 'vault' ? 0.62 : w.kind === 'step' ? 0.4 + 0.24 * w.H : 0.72 + 0.26 * hang; S.hold = w.H > 0.7 ? 1 : 0; // so low that no hand is needed
  S.side = Math.random() < 0.5 ? 1 : -1; S.said = 0;
  // the way of the feet: [when, how far into the wall, height above the edge]
  const d0 = (b.x - w.X) * w.fx + (b.z - w.Z) * w.fz, L = (w.land.x - w.X) * w.fx + (w.land.z - w.Z) * w.fz, y0 = b.y - w.top, yl = w.land.y - w.top;
  S.keys = w.kind === 'vault' ? [[0, d0, y0], [0.3, -0.36, lerp(Math.max(y0, -0.45), -0.86, S.hold)], [0.56, Math.min(0.12, w.deep / 2), w.deep < 0.55 ? -0.62 : -0.3], [1, L, yl]]
    : w.kind === 'step' ? [[0, d0, y0], [0.4, -0.3, lerp(Math.max(y0, -0.3) + 0.06, -0.72, S.hold)], [0.72, 0.1, lerp(0.02, -0.3, S.hold)], [1, L, 0]]
    : w.kind === 'up' ? [[0, d0, y0], [0.2, -0.4, Math.min(y0, -hang)], [0.3, -0.38, -hang + 0.02], [0.6, -0.33, -0.95], [0.8, -0.05, -0.46], [1, L, 0]]
      : [[0, d0, y0], [0.2, -0.4, Math.min(y0, -hang)], [0.28, -0.38, -hang + 0.02], [0.55, -0.27, -0.95], [0.76, w.deep / 2 + 0.02, -0.66], [1, L, yl]];
  S.off = { x: b.x - (w.X + w.fx * d0), z: b.z - (w.Z + w.fz * d0) }; p.vy = 0; p.vel.set(0, 0, 0); p.aiming = false; p.c.stopGesture(0.1); p.g.audio.play('jump', { pos: p.renderPos, vol: 0.7 }); p.g.cam.passT = S.dur + 0.4; return true;
};
function way(u, o) { const K = S.keys; let i = 1; while (i < K.length - 1 && u > K[i][0]) i++; const a = K[i - 1], b = K[i], k = clamp((u - a[0]) / (b[0] - a[0]), 0, 1), e = k * k * (3 - 2 * k), w = S.plan, d = lerp(a[1], b[1], i === K.length - 1 ? k : e), y = lerp(a[2], b[2], e) + ((w.kind === 'over' || w.kind === 'vault') && i === K.length - 1 ? 0.16 * Math.sin(Math.PI * k) * (1 - k) : 0), s = 1 - smooth(0, 0.25, u); return o.set(w.X + w.fx * d + S.off.x * s, w.top + y, w.Z + w.fz * d + S.off.z * s); }
function end(p) {
  const w = S.plan, L = w.land, on = w.kind === 'up' || w.kind === 'step', drop = !on && w.ground !== undefined && L.y - w.ground > 0.2; S.on = 0; p.body.setTranslation({ x: L.x, y: L.y + 0.02, z: L.z }, true); p.curP.set(L.x, L.y + 0.02, L.z); p.prevP.copy(p.curP); p.renderPos.copy(p.curP); p._apx = L.y; p.airT = drop ? 0.13 : 0;
  if (!on) { p.vel.set(w.fx * 2.4, 0, w.fz * 2.4); p.g.cam.passT = 0.9; } if (p._mv) { p._mv.s = on ? 0 : 2.2; p._mv.a = 0; } p.vy = drop ? -1.2 : -0.5; p.grounded = !drop; p.c.air = drop ? 0.8 : 0; if (!drop) { p.c.dip = 0.35; p.g.audio.play('footland', { pos: p.renderPos, vol: 0.3 }); }
}

HWX.pIn.push((p, dt, inp) => {
  if (p.state !== 'foot') { S.on = 0; S.want = 0; return false; } if (S.on) { p.vel.set(0, 0, 0); p.aiming = false; p.turnRate = 0; p.wantSpeed = 0; return true; }
  const again = inp.hit(' ') || inp.hit('space') || inp.hit('jump'); if (p.c.ragdoll || (HWX.chute && HWX.chute.active(p))) { S.want = 0; S.air = 0; return false; }
  if (p.grounded) { S.air = 0; if (p._jp > 0) { if (again) S.want = 0.6; } else S.want = 0; return false; } S.air = (S.air || 0) + dt; if (again) S.want = 0.5; if (!(S.want > 0) || S.air < 0.1) return false; S.want -= dt; const w = probe(p); if (!w) return false; p.jb = 0; S.start(p, w); return true;
});
HWX.pPhys.push((p) => { if (!S.active(p)) return false; const b = p.body.translation(), q = S.set; if (q && Math.hypot(b.x - q.x, b.z - q.z) > 1.5) { S.on = 0; return false; } S.set = { x: p.renderPos.x, y: p.renderPos.y, z: p.renderPos.z }; /* somebody moved the player: stay there */ p.body.setNextKinematicTranslation({ x: p.renderPos.x, y: p.renderPos.y, z: p.renderPos.z }); p.grounded = true; return true; });
HWX.pUpd.push((p, dt) => {
  if (!S.active(p)) return false; const c = p.c; S.t += dt; const u = clamp(S.t / S.dur, 0, 1); way(u, p.renderPos); p.heading = angWrap(S.h0 + angWrap(S.h1 - S.h0) * smooth(0, 0.22, u)); c.root.position.copy(p.renderPos); c.heading = c.root.rotation.y = p.heading; c.vel = p.goVel ? p.goVel.set(0, 0, 0) : null; c.want = 0; c.speed = 0; c.look = null; c._fd = 0; p._apx = p.renderPos.y;
  c.airborne = 1; c.air = damp(c.air, (S.plan.kind === 'up' && u > 0.6) || S.plan.kind === 'step' ? 0 : 0.25, 14, dt); c.aimW = damp(c.aimW, 0, 14, dt); c.aim = null; if (u > 0.42 && !S.said) { S.said = 1; if (S.plan.kind === 'up' || S.plan.kind === 'over') p.g.audio.play('grunt', { pos: p.renderPos, vol: 0.6 }); p.g.audio.play('footland', { pos: p.renderPos, vol: 0.12 }); } if (S.t >= S.dur) S.done = 1; return true;
});

// a hand or a foot lies along `dir`
function lay(bone, tip, dir, w) { if (!tip || w < 0.01) return; bone.getWorldPosition(_a); tip.getWorldPosition(_b); _b.sub(_a).normalize(); _c.crossVectors(_b, dir); const s = _c.length(); if (s < 1e-4) return; rotWorld(bone, _c.divideScalar(s), Math.atan2(s, _b.dot(dir)) * w); }
HWX.pPost.push((p) => {
  if (!S.active(p)) return; const c = p.c, B = c.bones, w = S.plan, u = clamp(S.t / S.dur, 0, 1), f = _e.set(w.fx, 0, w.fz), r = _r.set(w.fz, 0, -w.fx).negate(), step = w.kind === 'step', low = w.kind === 'vault' || step, y = w.top; // r: to the body's left
  const at = (o, s, d, h) => o.set(w.X + f.x * d + r.x * s, h, w.Z + f.z * d + r.z * s), J = (n) => B[n];
  // the back: first long, then bent over the edge, then upright again
  const lean = (low ? lerp(0.3, step ? 1.15 : 0.95, S.hold) * smooth(0, 0.35, u) * (1 - smooth(0.55, 1, u)) : -0.08 + 0.95 * smooth(0.25, 0.66, u) * (1 - smooth(0.74, 1, u))); rotWorld(J('spine'), r, -lean * 0.5); rotWorld(J('spine1'), r, -lean * 0.45); rotWorld(J('neck'), r, lean * 0.5);
  const tilt = w.kind === 'up' || step ? 0 : S.side * 0.42 * smooth(0.35, 0.6, u) * (1 - smooth(0.66, 0.95, u)); if (tilt) { rotWorld(J('pelvis'), f, tilt); rotWorld(J('spine1'), f, -tilt * 0.7); }
  // legs: feet walk up the wall, then one knee comes over the edge and the other leg follows; across a thin wall both swing round the side
  const legs = w.kind === 'up' || step ? 1 - smooth(0.93, 1, u) : 1 - smooth(0.86, 1, u); for (const s of [1, -1]) {
    const lead = s === S.side, th = J(s > 0 ? 'lthigh' : 'rthigh'), ca = J(s > 0 ? 'lcalf' : 'rcalf'), fo = J(s > 0 ? 'lfoot' : 'rfoot'), R = p.renderPos.y, near = Math.min(0, (p.renderPos.x - w.X) * f.x + (p.renderPos.z - w.Z) * f.z + 0.26); if (!th) continue; // near: the feet come to the wall together with the body
    if (step) { const over = smooth(lead ? 0.08 : 0.4, lead ? 0.48 : 0.86, u); at(_a, s * 0.11, Math.min(-0.14, near), Math.min(R + (lead ? 0.12 : 0.02), y - 0.06)); at(_b, s * 0.12, lead ? 0.26 : 0.38, y + 0.09 + 0.2 * Math.sin(Math.PI * over)); _a.lerp(_b, over); }
    else if (w.kind === 'up') { const over = smooth(lead ? 0.5 : 0.7, lead ? 0.7 : 0.9, u), climb = R + (lead ? 0.42 : 0.2) + 0.12 * Math.sin(u * 14 + (lead ? 0 : 3)); at(_a, s * 0.11, Math.min(-0.1, near), Math.min(climb, y - 0.28)); at(_b, s * 0.12, lead ? 0.3 : 0.36, y + 0.09 + 0.16 * Math.sin(Math.PI * over)); _a.lerp(_b, over); }
    else { const over = smooth(low ? 0.16 : 0.46, low ? 0.6 : 0.78, u - (lead ? 0 : 0.06)), out = Math.sin(Math.PI * clamp(over * 0.92, 0, 1)); at(_a, s * 0.1, Math.min(-0.12, near), low ? R + 0.12 : Math.min(R + (lead ? 0.4 : 0.18), y - 0.28)); at(_b, s * 0.1, w.deep + 0.42, y - 0.1); _a.lerp(_b, over); _a.addScaledVector(r, -S.side * 0.42 * out); _a.y = Math.max(_a.y, lerp(_a.y, y + 0.14, out)); }
    th.getWorldPosition(_c); _d.copy(_c).addScaledVector(f, 0.7); _d.y += 0.25; const k = legs * smooth(0, 0.16, u); solveTwoBone(th, ca, fo, _a, _d, k);
  }
  // arms: up to the edge, pull, press, let go
  const grab = smooth(0, low ? 0.2 : 0.16, u), go = low ? (1 - smooth(step ? 0.36 : 0.55, step ? 0.62 : 0.74, u)) * S.hold : 1 - smooth(w.kind === 'up' ? 0.74 : 0.8, w.kind === 'up' ? 0.92 : 0.95, u), press = smooth(0.4, 0.62, u); for (const s of [1, -1]) {
    if (low && !step && s !== S.side) continue; const up = J(s > 0 ? 'lup' : 'rup'), fa = J(s > 0 ? 'lfore' : 'rfore'), ha = J(s > 0 ? 'lhand' : 'rhand'), k = grab * go; if (!up || k < 0.01) continue; at(_a, s * 0.23, Math.min(0.07, w.deep * 0.5 + 0.03), y + 0.035);
    up.getWorldPosition(_c); _d.copy(_c).addScaledVector(r, s * lerp(0.45, 0.6, press)).addScaledVector(f, lerp(-0.1, -0.7, press)); _d.y += lerp(-0.7, 0.1, press); solveTwoBone(up, fa, ha, _a, _d, k); const tip = ha.children.find((q) => q.isBone && /Finger2|Finger1|Middle/i.test(q.name)) || ha.children.find((q) => q.isBone); lay(ha, tip, _d.copy(f).multiplyScalar(0.9).setY(0.18).normalize(), k);
  }
  if (S.done) { S.done = 0; end(p); }
});
HWX.tick.push((g) => { if (S.on && g.player.state !== 'foot') S.on = 0; });
void _q;
