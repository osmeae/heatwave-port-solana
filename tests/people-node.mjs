// People without a browser: measures the player's movement (reaction, sliding feet, stopping, turning, strafing) with the real controller on flat
// ground and draws picture sheets.   node tests/people-node.mjs [numbers] [sheet NAME OUT.png]     sheets: see SHEETS below
import { Sheet, Slip, person, lib, THREE } from './people-lib.mjs';
const { Spring } = await import('../src/entities/spring.js'), { hwMove, hwJump } = await import('../src/game/locomotion.js'), DT = 1 / 60;
export class Sim { // the player without physics: flat ground, optional steps
  constructor(c, ground) { this.c = c; this.ground = ground || (() => 0); c.isPlayer = true; c.ground = ground || null; c.tilts = !!ground; const p = (this.p = { vel: new THREE.Vector3(), vy: 0, heading: 0, grounded: true, c, renderPos: c.root.position, g: { audio: { play() {} } }, realSpeed: 0, aiming: false, fireHold: 0 }); p.y = 0; c.vel = p.vel; this.air = 0; this.cam = 0; this.k = new Set(); }
  key(k, on = true) { on ? this.k.add(k) : this.k.delete(k); return this; }
  jump() { hwJump(this.p); }
  step(n = 1, fn) {
    for (let i = 0; i < n; i++) {
      const p = this.p, c = this.c, k = this.k, ax = (k.has('d') ? 1 : 0) - (k.has('a') ? 1 : 0), ay = (k.has('w') ? 1 : 0) - (k.has('s') ? 1 : 0), y = this.cam; let u = Math.sin(y) * ay - Math.cos(y) * ax, d = Math.cos(y) * ay + Math.sin(y) * ax; const m = Math.min(1, Math.hypot(u, d)); if (m > 0) { u /= Math.hypot(u, d); d /= Math.hypot(u, d) || 1; } p.aiming = k.has('aim'); const sp = p.aiming ? 1.9 : k.has('alt') ? 1.55 : k.has('shift') ? 6.7 : k.has('pace') ? 1.8 : 3.8;
      hwMove(p, DT, u, d, m, sp * m, y); const R = c.root.position, ox = R.x, oz = R.z; R.x += p.vel.x * DT; R.z += p.vel.z * DT; p.realSpeed = Math.hypot(R.x - ox, R.z - oz) / DT; const g = this.ground(R.x, R.z);
      if (!p.grounded) { p.vy -= 15 * DT; R.y += p.vy * DT; if (R.y <= g && p.vy < 0) { R.y = g; p.grounded = true; c.dip = Math.max(c.dip, 0.35 + this.air * 0.5); c.jolt(Math.sin(p.heading), Math.cos(p.heading), 1.2); this.air = 0; p.vy = 0; } else this.air += DT; } else R.y = g;
      c.heading = p.heading; c.root.rotation.y = p.heading; c.turnRate = p.turnRate; c.want = p.grounded ? p.wantSpeed : undefined; c.airborne = p.grounded ? 0 : 1; c.rise = p.grounded ? 0 : p.vy / 5; c.air = (this.airS ||= new Spring()).to(p.grounded ? 0 : 1, p.grounded ? 19 : 27, DT); c.aimW += ((p.aiming ? 1 : 0) - c.aimW) * (1 - Math.exp(-14 * DT)); if (p.aiming) c.aim = new THREE.Vector3(R.x + Math.sin(this.cam) * 20, R.y + 1.4, R.z + Math.cos(this.cam) * 20); c.speed = p.realSpeed; c.update(DT); if (fn) fn(i);
    } return this;
  }
}
export { Sheet, Slip, person, lib, THREE, DT };
const ang = (a) => Math.abs(((((a + Math.PI) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI)) - Math.PI);
async function numbers(name) {
  const c = await person(name), out = {}, fresh = (n = 40) => { const s = new Sim(c); c.root.position.set(0, 0, 0); c.root.rotation.y = c.heading = 0; c.feet.reset(); c.gait = 0; c.going = false; c.vx = c.vz = 0; c.air = 0; s.step(n); return s; };
  for (const [k, keys, sp] of [['walk', ['w', 'alt'], 1.55], ['jog', ['w'], 3.8], ['sprint', ['w', 'shift'], 6.7]]) {
    let s = fresh(), sl = new Slip(c), t1 = 0, t5 = 0, t9 = 0, lift = 0; keys.forEach((x) => s.key(x)); const f0 = c.joints[16].getWorldPosition(new THREE.Vector3()).y, f1 = c.joints[20].getWorldPosition(new THREE.Vector3()).y; s.step(120, (i) => { sl.add(DT); const v = Math.hypot(s.p.vel.x, s.p.vel.z), z = c.root.position.z; if (!t1 && z > 0.01) t1 = i + 1; if (!t5 && v > sp / 2) t5 = i + 1; if (!t9 && v > sp * 0.9) t9 = i + 1; const y = Math.max(c.joints[16].getWorldPosition(new THREE.Vector3()).y - f0, c.joints[20].getWorldPosition(new THREE.Vector3()).y - f1); if (!lift && y > 0.015) lift = i + 1; });
    out[k + ' start'] = { ...sl.result(), moves: t1, foot: lift, half: +(t5 * DT).toFixed(2), full: +(t9 * DT).toFixed(2) }; sl = new Slip(c); s.step(300, () => sl.add(DT)); out[k] = sl.result(); sl = new Slip(c); const z0 = c.root.position.z; keys.forEach((x) => s.key(x, false)); let ts = 0; s.step(90, (i) => { sl.add(DT); if (!ts && Math.hypot(s.p.vel.x, s.p.vel.z) < 0.05) ts = i + 1; }); out[k + ' stop'] = { ...sl.result(), dist: +(c.root.position.z - z0).toFixed(2), time: +(ts * DT).toFixed(2) };
  }
  for (const [k, keys] of [['jog', ['w']], ['sprint', ['w', 'shift']]]) for (const [n, t] of [['90', 'd'], ['180', 's']]) { const s = fresh(); keys.forEach((x) => s.key(x)); s.step(100); const h = s.p.heading, sl = new Slip(c); s.key('w', false).key(t); let ts = 0; s.step(90, (i) => { sl.add(DT); if (!ts && ang(s.p.heading - h) > (n === '90' ? 1.45 : 2.95)) ts = i + 1; }); out[k + ' turn ' + n] = { ...sl.result(), time: +(ts * DT).toFixed(2) }; }
  { const s = fresh(), sl = new Slip(c); s.key('s'); let ts = 0; s.step(60, (i) => { sl.add(DT); if (!ts && ang(s.p.heading) > 2.9) ts = i + 1; }); out['turn round from standing'] = { ...sl.result(), time: +(ts * DT).toFixed(2) }; }
  for (const [k, t] of [['aim strafe', 'd'], ['aim back', 's'], ['aim forward', 'w']]) { const s = fresh(); s.key('aim').key(t); s.step(60); const sl = new Slip(c); s.step(180, () => sl.add(DT)); out[k] = sl.result(); }
  { const s = fresh(); let up = 0, top = 0, sl = new Slip(c); s.jump(); s.step(80, (i) => { sl.add(DT); if (!up && c.root.position.y > 0.02) up = i + 1; top = Math.max(top, c.root.position.y); }); out.jump = { up, top: +top.toFixed(2), sink: sl.result().sink_cm }; }
  { const s = fresh(300), sl = new Slip(c); s.step(1200, () => sl.add(DT)); out.idle = { slipTotal_cm: +((sl.v[0].slip + sl.v[1].slip) * 100).toFixed(2) }; }
  { const s = fresh(100); s.step(60); let t0 = performance.now(); s.key('w'); s.step(2000); out.cost = { usPerUpdate: +(((performance.now() - t0) / 2000) * 1000).toFixed(0) }; }
  for (const [k, v] of Object.entries(out)) console.log(k.padEnd(26), JSON.stringify(v).replace(/"/g, ''));
}
// strips of one movement: every column a moment
const strip = async (S, name, every, n, run, cam, o = {}) => { const c = await person(name), s = new Sim(c, o.ground); s.step(o.pre ?? 40); run(s, 0); for (let i = 0; i < n; i++) { const R = c.root.position; S.shot([c], { at: [R.x + cam[0], (o.y0 || 0) + cam[1], R.z + cam[2]], to: [R.x, (o.y0 || 0) + (cam[3] ?? 0.9), R.z] }, { ground: o.ground && s.ground }); run(s, i); s.step(every); } };
const SHEETS = {
  async start(out) { const S = new Sheet(10, 6, 160, 230), A = 'Male_Adult_04'; await strip(S, A, 3, 10, (s, i) => { if (!i) s.key('w'); }, [3.4, 1, 0]); await strip(S, A, 4, 10, (s, i) => { if (!i) s.key('w').key('shift'); }, [3.4, 1, 0]); await strip(S, A, 4, 10, (s, i) => { if (i === 1) s.key('w', false); }, [3.4, 1, 0], { pre: 0 }); await strip(S, A, 4, 10, (s, i) => { if (!i) s.key('s'); }, [2.6, 1.2, 2.6]); const pre = (keys, then) => (s, i) => { if (i === 0 && !s.r) { s.r = 1; keys.forEach((k) => s.key(k)); s.step(110); } if (i === 1) then(s); }; await strip(S, A, 4, 10, pre(['w', 'shift'], (s) => s.key('w', false).key('shift', false)), [3.4, 1, 0]); await strip(S, A, 4, 10, pre(['w', 'shift'], (s) => s.key('w', false).key('s')), [3, 1.4, 1.6]); S.save(out); },
  async move(out) { const S = new Sheet(10, 6, 160, 230), A = 'Male_Adult_04', pre = (keys, then) => (s, i) => { if (i === 0 && !s.r) { s.r = 1; keys.forEach((k) => s.key(k)); s.step(90); } if (i === 1 && then) then(s); }; await strip(S, A, 4, 10, pre(['w'], (s) => s.key('w', false).key('d')), [2.4, 2, -2.4]); await strip(S, A, 5, 10, pre(['aim', 'd']), [1.8, 1.2, 3]); await strip(S, A, 5, 10, pre(['aim', 's']), [3.4, 1, 0]); await strip(S, A, 4, 10, (s, i) => { if (i === 1) s.jump(); }, [3.4, 1.2, 0]); await strip(S, A, 4, 10, (s, i) => { if (!s.r) { s.r = 1; s.key('w'); s.step(80); } if (i === 1) s.jump(); }, [3.6, 1.2, 0]); const g = (x, z) => (z < 1.2 ? 0 : z < 1.7 ? 0.17 : z < 2.2 ? 0.34 : 0.51); await strip(S, A, 9, 10, (s, i) => { if (!i) s.key('w').key('alt'); }, [3.4, 1.4, 0], { ground: g }); S.save(out); },
  // knocked down three ways, then getting up; prints how far joints stretch and whether the body lies still
  async fall(out) {
    const { default: RAPIER } = await import('@dimforge/rapier3d-compat'); await RAPIER.init(); await import('../src/features/falls.js'); const { membership } = await import('../src/world/physics.js');
    const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 }); world.timestep = 1 / 60; world.integrationParameters.numSolverIterations = 6; const gb = world.createRigidBody(RAPIER.RigidBodyDesc.fixed()); world.createCollider(RAPIER.ColliderDesc.cuboid(50, 1, 50).setTranslation(0, -1, 0).setCollisionGroups(membership(1, 65535)), gb);
    const physics = { R: RAPIER, world, ray(ox, oy, oz, dx, dy, dz, m, g) { const h = world.castRayAndGetNormal(new RAPIER.Ray({ x: ox, y: oy, z: oz }, { x: dx, y: dy, z: dz }), m, true, undefined, membership(0xffff, g)); return h && { toi: h.timeOfImpact, nx: h.normal.x, ny: h.normal.y, nz: h.normal.z }; }, groundY: () => 0 };
    const S = new Sheet(12, 6, 150, 170); const V = (x, y, z) => new THREE.Vector3(x, y, z); let row = 0;
    for (const [name, vel, imp] of [['Male_Adult_04', V(0, 1.5, 7), null], ['Female_Adult_12', V(0, 2.5, -9), null], ['Male_Adult_04', V(0, 0, 0.5), V(0, 10, 60)]]) {
      const c = await person(name); c.isPlayer = true; for (let i = 0; i < 30; i++) c.update(1 / 60); c.startRagdoll(physics, vel, imp); let maxStretch = 0, jit = 0, last = null; const bl = {}; const bones = ['lcalf', 'lfoot', 'lfore', 'lhand', 'head', 'rcalf', 'rhand'];
      const cell = () => { const p = c.bones.pelvis.getWorldPosition(V(0, 0, 0)); S.shot([c], { at: [p.x + 2.9, 1.3, p.z + 0.6], to: [p.x, 0.55, p.z], fov: 38 }); };
      let t = 0; const at = [0, 0.15, 0.3, 0.5, 0.8, 1.3, 2.2, 3.5]; let k = 0, set = 0; for (let i = 0; i < 60 * 8; i++) { if (k < at.length && t >= at[k]) { cell(); k++; } world.step(); c.update(1 / 60); t += 1 / 60; for (const b of bones) { const o = c.bones[b], d = o.getWorldPosition(V(0, 0, 0)).distanceTo(o.parent.getWorldPosition(V(0, 0, 0))); bl[b] ??= d; maxStretch = Math.max(maxStretch, Math.abs(d - bl[b])); } if (t > 2.5) { const h = c.bones.lhand.getWorldPosition(V(0, 0, 0)); if (last) jit = Math.max(jit, h.distanceTo(last)); last = h; } if (!set && c.ragdoll.settled) set = t; if (set && t > 3.6) break; }
      while (k++ < at.length) cell(); console.log(name, 'settled after', set.toFixed(2), 's  stretch', (maxStretch * 1000).toFixed(1), 'mm  jitter at rest', (jit * 1000).toFixed(2), 'mm/frame');
      c.endRagdoll(0); for (let j = 0; j < 12; j++) { cell(); for (let i = 0; i < 11; i++) c.update(1 / 60); } for (let j = 0; j < 4; j++) { cell(); for (let i = 0; i < 6; i++) c.update(1 / 60); }
      row++;
    }
    S.save(out);
  },
};
if (process.argv[1].endsWith('people-node.mjs')) { const a = process.argv.slice(2); if (!a.length || a[0] === 'numbers') { for (const n of a[1] ? [a[1]] : ['Male_Adult_04', 'Female_Adult_12']) { console.log('--', n); await numbers(n); } } else if (a[0] === 'sheet') await SHEETS[a[1]](a[2]); process.exit(0); }
