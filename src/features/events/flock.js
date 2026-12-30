// Flamingos have left the zoo and walk down the middle of the road as if it were theirs. Traffic stands, the keeper despairs. Horn or car behind them and they walk where he
// wants: into the trailer. Whoever drives into them stands in a cloud of pink feathers, and the keeper never forgets a face.
import * as THREE from 'three';
import { add, open, phase, close, lane, wheel, actor, leave, thing, blocks, shot, smoke, voice, style, stop, turnTo, cheer, rnd, hyp, away, good, me, myCar, lean, G, K, V, TAU } from './stage.js';
import { loft, curve } from './loft.js';

// [x, y, z, half width, half height, colour] from the tail to the breast; the wing lies on the side, its long feathers are black at the end
const PINKS = [0xe85f78, 0xf08a9a, 0xf5a3ad, 0xf9c0c2], BODY = [[0, -0.02, -0.5, 0.004, 0.004, PINKS[0]], [0, -0.01, -0.42, 0.04, 0.03, PINKS[0]], [0, 0.01, -0.3, 0.09, 0.085, PINKS[1]], [0, 0.015, -0.14, 0.135, 0.145, PINKS[1]], [0, 0.005, 0.02, 0.15, 0.165, PINKS[2]], [0, 0.0, 0.15, 0.125, 0.14, PINKS[3]], [0, 0.035, 0.25, 0.07, 0.085, PINKS[2]], [0, 0.06, 0.31, 0.03, 0.04, PINKS[2]]],
  WING = [[0.055, 0.0, -0.53, 0.004, 0.006, 0x1d1518], [0.09, 0.012, -0.42, 0.018, 0.04, 0x1d1518], [0.122, 0.03, -0.26, 0.026, 0.085, PINKS[0]], [0.142, 0.04, -0.08, 0.03, 0.105, PINKS[0]], [0.135, 0.03, 0.08, 0.026, 0.08, PINKS[1]], [0.11, 0.02, 0.18, 0.006, 0.02, PINKS[1]]],
  NECK = [[0, -0.03, -0.05, 0.075, 0.075, PINKS[2]], [0, 0.03, 0.06, 0.05, 0.052, PINKS[2]], [0, 0.13, 0.135, 0.034, 0.035, PINKS[1]], [0, 0.26, 0.13, 0.03, 0.031, PINKS[1]], [0, 0.4, 0.065, 0.028, 0.029, PINKS[1]], [0, 0.54, 0.01, 0.027, 0.028, PINKS[1]], [0, 0.67, 0.025, 0.028, 0.029, PINKS[1]], [0, 0.745, 0.085, 0.034, 0.036, PINKS[1]], [0, 0.758, 0.15, 0.037, 0.043, PINKS[2]], [0, 0.74, 0.205, 0.028, 0.034, PINKS[3]]],
  BILL = [[0, 0.745, 0.19, 0.027, 0.032, 0xf3dcd2], [0, 0.722, 0.24, 0.024, 0.027, 0xf3dcd2], [0, 0.68, 0.275, 0.021, 0.024, 0xf3dcd2], [0, 0.63, 0.285, 0.016, 0.02, 0x17141a], [0, 0.59, 0.275, 0.003, 0.004, 0x17141a]];
const N = 14, DEEP = 0xe85f78, _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new V(), _s = new V(), _r = new V(), KEEPER = 'Keeper Olmo';
let M = null;
// body, neck with head, two legs: four instanced meshes for the whole flock
function meshes() {
  if (M) return M; const mk = (f) => { const k = new (K().MK)(); k.at(0, 0, 0); f(k); const m = new THREE.InstancedMesh(k.geo(k.s), K().vmat(), N); m.frustumCulled = false; m.count = 0; m.castShadow = !lean(); m.receiveShadow = true; m.name = 'hwFlock'; K().scene().add(m); return m; };
  M = { body: mk((k) => { const n = lean() ? 7 : 11; loft(k, curve(BODY, 2), n); for (const x of [-1, 1]) loft(k, curve(WING.map((q) => [q[0] * x, ...q.slice(1)]), 2), 6); }),
    neck: mk((k) => { loft(k, curve(NECK, lean() ? 2 : 3), 7); loft(k, curve(BILL, 2), 6); for (const x of [-1, 1]) k.box(x * 0.036 - 0.006, 0.752, 0.158, x * 0.036 + 0.006, 0.768, 0.174, 0x1a1508); }),
    legL: mk(leg), legR: mk(leg) }; return M;
}
// the same bird for the carnival, s times as big, sitting (floats.js); y, z: the middle of its body
export function bird(k, s, y, z) { const big = (R, dy, dz) => R.map((q) => [q[0] * s, (q[1] + dy) * s + y, (q[2] + dz) * s + z, q[3] * s, q[4] * s, q[5]]); loft(k, curve(big(BODY, 0, 0), 2), 14); for (const x of [-1, 1]) loft(k, curve(big(WING.map((q) => [q[0] * x, ...q.slice(1)]), 0, 0), 2), 8); loft(k, curve(big(NECK, 0.05, 0.21), 4), 10); loft(k, curve(big(BILL, 0.05, 0.21), 3), 8); for (const x of [-1, 1]) loft(k, big([[x * 0.034, 0.762, 0.146, 0.001, 0.001, 0x1a1508], [x * 0.036, 0.762, 0.162, 0.008, 0.011, 0x1a1508], [x * 0.034, 0.762, 0.178, 0.001, 0.001, 0x1a1508]], 0.05, 0.21), 6); }
function leg(k) { k.cyl(0, -0.38, 0, 0.013, 0.02, 0.38, 7, DEEP).cyl(0, -0.405, 0, 0.021, 0.021, 0.05, 7, 0xc94a63).cyl(0, -0.78, 0, 0.011, 0.012, 0.4, 7, DEEP); for (const a of [-0.45, 0, 0.45]) k.box(Math.sin(a) * 0.06 - 0.008, -0.79, -0.01, Math.sin(a) * 0.06 + 0.008, -0.778, 0.1 * Math.cos(a), DEEP); k.box(-0.035, -0.79, 0.0, 0.035, -0.782, 0.06, DEEP); }
const LEG = 0.8;

add('flock', {
  w: (c) => (c.h >= 6.5 && c.h < 21 ? 1 : 0.15), wanted: [0, 1],
  async begin() {
    const q = lane({ min: 80, max: 190, side: 'inner', len: 80, pad: 30, ahead: 1.5 }); if (!q) return null; const l = q.l, E = open('flock', 'Flamingos on the road', q.x, q.z, { ic: '▲', col: '#ff8fb0', max: 230, far: 240 }); E.q = q; meshes(); const at = (a, s) => [q.x + l.ux * a + l.uz * s, q.z + l.uz * a - l.ux * s]; E.at = at; const n = lean() ? 8 : N;
    E.birds = []; for (let i = 0; i < n; i++) { const [x, z] = at((rnd() - 0.5) * 9, (rnd() - 0.5) * 4.6); E.birds.push({ x, z, y: 0, h: l.yaw + (rnd() - 0.5), v: 0, want: 0.3, ph: rnd() * TAU, k: 0.88 + rnd() * 0.28, st: 0, t: rnd() * 5, look: 0, gone: 0, fear: 0 }); } for (const b of E.birds) blocks.add(b); E.end.push(() => { for (const b of E.birds) blocks.delete(b); }); E.n = n; E.home = 0; E.lost = 0;
    const s = -(l.rd.half - Math.abs((l.axis === 'z' ? q.x : q.z) - l.rd.pos)) + 1.6, [tx, tz] = at(30, s); const v = await wheel(E, 'van', tx, tz, l.yaw, { driver: false, paint: '#4f7a52' }); if (!v) return null; v.stays = true; K().park(v); E.van = v; if (G().traffic.hwHz) G().traffic.hwHz.set(v, 600);
    const [gx, gz] = at(30 - 3.4, s); E.gate = { x: gx, z: gz }; E.pen = thing(E, gx, 0, gz, l.yaw, (k) => { k.quad([-0.95, 0.02, -2.2], [0.95, 0.02, -2.2], [0.95, 0.55, 0], [-0.95, 0.55, 0], [0, 1, -0.3], 0xb98a4e); for (const x of [-1, 1]) for (let i = 0; i < 4; i++) k.box(x - 0.03, 0, -2.6 + i * 0.85, x + 0.03, 1, -2.54 + i * 0.85, 0xe8e4da); for (const x of [-1, 1]) for (const y of [0.45, 0.85]) k.box(x - 0.025, y, -2.6, x + 0.025, y + 0.08, 0, 0xe8e4da); });
    const [kx, kz] = at(22, s + 0.4); E.man = await actor(E, { x: kx, z: kz, h: l.yaw + Math.PI, male: 1, dress: [0x666b42, 0x9d8a64, 0x4b3323], guilt: 1, brain: (e, dt) => this.keeper(E, e, dt) }); if (!E.man) { if (!E.dead) close(E, 'spawn'); return null; } phase(E, 'walk'); return E;
  },
  keeper(E, e, dt) { if (e.state === 'flee') e.state = 'walk'; const p = me(); stop(e, dt); if (E.st === 'walk') { const b = E.birds.find((q) => !q.gone); if (b) turnTo(e, dt, b.x, b.z); if ((e.gT = (e.gT ?? 0) - dt) <= 0) { e.gT = 3 + rnd() * 3; cheer(e, ['m_wave_01', 'm_gestic_talk_angry_01', 'm_idle_nervous_01', 'm_gestic_shrug_01']); } } else { turnTo(e, dt, p.x, p.z); if ((e.gT = (e.gT ?? 0) - dt) <= 0) { e.gT = 4; cheer(e, E.lost > 3 ? ['m_gestic_talk_angry_01'] : ['m_cheer_01', 'm_claphands_01']); } } },
  tick(E, dt) {
    if (E.st === 'init' || !E.birds) return; E.stT += dt; const g = G(), d = away(E), car = myCar(), p = me(); this.flock(E, dt, car, p);
    if (E.st === 'walk') {
      if (!E.told && d < 90) { E.told = 1; K().ping(); voice(KEEPER, 'My flamingos! Please, chase them into the van!', 5); if (car) g.hud.help('Drive slowly behind them, or use the <b>horn</b>.', 6); } const left = E.birds.filter((b) => !b.gone).length;
      if (!left || (E.stT > 150 && E.told)) { phase(E, 'end'); const good2 = E.home; if (good2 > E.n * 0.45) { K().award(60 * good2, 8, 0, `${good2} flamingos at home`); K().bump('flock'); if (E.lost === 0) style(300, 'Bird whisperer'); voice(KEEPER, E.lost ? `${good2} of ${E.n}. I will tell the others they are on holiday.` : 'All of them! You speak flamingo!', 5); } else if (E.lost > 3) voice(KEEPER, 'I know your face now. THEY know your face now.', 5); } else if (E.stT > 200) return close(E, 'ignored');
    } else if (E.stT > 7) return close(E, 'done');
  },
  // each bird: keeps to the others, walks on, runs from cars, horns and shots; into the pen when it is near
  flock(E, dt, car, p) {
    const g = G(), l = E.q.l, B = E.birds, horn = car && car.horn; let cx = 0, cz = 0, n = 0; for (const b of B) if (!b.gone) { cx += b.x; cz += b.z; n++; } cx /= n || 1; cz /= n || 1; const scare = [], T = E.stT; if (car) { const w = car.velocity(); scare.push([car.pos.x, car.pos.z, horn ? 17 : 5 + Math.min(9, hyp(w.x, w.z) * 0.7), w]); } else scare.push([p.x, p.z, 4.5, null]); const shots = E.shots && E.shotD < 60; if (shots) { E.shots = 0; for (const b of B) b.fear = 5; }
    if ((E.oT = (E.oT || 0) - dt) <= 0) { E.oT = 0.25; E.near = g.vehicles.list.filter((v) => !v.stowed && v !== car && v !== E.van && hyp(v.pos.x - cx, v.pos.z - cz) < 24 && Math.abs(v.kinematic ? v.kinSpeed : v.speed) > 2); }
    for (const v of E.near || []) if (good(v)) scare.push([v.pos.x, v.pos.z, 5, v.velocity()]);
    let i = 0; const legs = [M.legL, M.legR]; for (const b of B) {
      if (b.gone) { blocks.delete(b); continue; } b.t -= dt; let ax = 0, az = 0, run = 0; for (const [x, z, r, w] of scare) { const dx = b.x - x, dz = b.z - z, d = hyp(dx, dz) || 0.1; if (d < r) { const k = (r - d) / r; ax += (dx / d) * k * 3; az += (dz / d) * k * 3; run = Math.max(run, k); } if (w && d < 2.3 && hyp(w.x, w.z) > 5.5) { this.puff(E, b, w); break; } } if (b.gone) continue; if (b.fear > 0) { b.fear -= dt; run = Math.max(run, 0.8); }
      const gx = E.gate.x - l.ux * 2.4 - b.x, gz = E.gate.z - l.uz * 2.4 - b.z, gd = hyp(gx, gz); if (hyp(E.gate.x - b.x, E.gate.z - b.z) < 1.5 || b.inn) { b.inn = (b.inn || 0) + dt; b.x += (E.gate.x - b.x) * dt * 1.6; b.z += (E.gate.z - b.z) * dt * 1.6; b.y = Math.min(0.55, b.inn * 0.4); if (b.inn > 1.5) { b.gone = 1; E.home++; shot('ui_check', null, 0.06, { bus: 'ui', rate: 1 + E.home * 0.04 }); continue; } }
      else if (gd < 9 && (run > 0 || rnd() < 0.5)) { ax += (gx / gd) * 1.5; az += (gz / gd) * 1.5; } if (n > 1 && !b.inn) { ax += (cx - b.x) * 0.05; az += (cz - b.z) * 0.05; } for (const o of B) if (o !== b && !o.gone) { const dx = b.x - o.x, dz = b.z - o.z, d = dx * dx + dz * dz; if (d < 0.5 && d > 1e-4) { ax += dx * 1.4; az += dz * 1.4; } }
      { const o = l.axis === 'z' ? b.x - l.rd.pos : b.z - l.rd.pos, h = l.rd.half - 0.5; if (Math.abs(o) > h) { const k = -Math.sign(o) * (Math.abs(o) - h) * 2.4; if (l.axis === 'z') ax += k; else az += k; } } // they stay on the road
      const along = 0.35 + 0.25 * Math.sin(T * 0.2 + b.ph); if (!b.inn) { ax += l.ux * along; az += l.uz * along; } const a = hyp(ax, az); const want = b.inn ? 0.9 : run > 0.05 ? 1.2 + run * 3.6 : b.t < 0 ? 0 : 0.55; if (b.t < -3) b.t = 3 + rnd() * 9; b.v += (want - b.v) * Math.min(1, dt * 4); if (a > 0.05 && want > 0) { let q = Math.atan2(ax, az) - b.h; q -= TAU * Math.round(q / TAU); b.h += q * Math.min(1, dt * (run > 0.05 ? 7 : 2)); }
      if (!b.inn) { b.x += Math.sin(b.h) * b.v * dt; b.z += Math.cos(b.h) * b.v * dt; } b.ph += dt * (b.v * 4.6 + 0.0001); if (run > 0.5 && rnd() < dt * 0.5) shot('gull', { x: b.x, y: 1, z: b.z }, 0.25, { rate: 0.55 + rnd() * 0.15, gap: 0.2 });
      const k = b.k, y = (b.y || 0) + LEG * k, bob = Math.abs(Math.sin(b.ph)) * 0.03 * Math.min(1, b.v), peck = b.v < 0.12 && Math.sin(T * 0.5 + b.k * 40) > 0.55 ? 1 : 0; b.look += (peck - b.look) * Math.min(1, dt * 3); _s.setScalar(k);
      _q.setFromEuler(_e.set(-0.03 * b.v, b.h, 0, 'YXZ')); M.body.setMatrixAt(i, _m.compose(_p.set(b.x, y + 0.08 + bob, b.z), _q, _s)); _q.setFromEuler(_e.set(b.look * 2.1 + 0.12 * Math.sin(b.ph * 2) * Math.min(1, b.v), b.h, 0, 'YXZ')); _r.set(0, 0.05 * k, 0.21 * k).applyAxisAngle(UP, b.h); M.neck.setMatrixAt(i, _m.compose(_p.set(b.x + _r.x, y + 0.08 + bob + _r.y, b.z + _r.z), _q, _s));
      for (let j = 0; j < 2; j++) { const s = Math.sin(b.ph + j * Math.PI) * Math.min(0.75, 0.25 + b.v * 0.22) * Math.min(1, b.v * 2), up2 = b.v < 0.05 && j && b.k > 1 ? -1 : 0; _q.setFromEuler(_e.set(up2 || s, b.h, 0, 'YXZ')); _r.set((j ? -0.06 : 0.06) * k, 0, 0).applyAxisAngle(UP, b.h); legs[j].setMatrixAt(i, _m.compose(_p.set(b.x + _r.x, y + bob * 0.5 + (up2 ? 0.1 : 0), b.z + _r.z), _q, _s)); } i++;
    }
    for (const m of [M.body, M.neck, M.legL, M.legR]) { m.count = i; m.visible = i > 0; m.instanceMatrix.needsUpdate = true; }
  },
  puff(E, b, w) { b.gone = 1; E.lost++; const p = new V(b.x, 0.9, b.z); for (let i = 0; i < (lean() ? 10 : 26); i++) smoke(p, new V(w.x * 0.3 + (rnd() - 0.5) * 5, 1.5 + rnd() * 3.5, w.z * 0.3 + (rnd() - 0.5) * 5), 1.6 + rnd() * 1.6, 0.13, 0.05, [0.98, 0.45, 0.55, 0.95], [0.98, 0.6, 0.68, 0], 1.8, 1.1); shot('gull', p, 0.5, { rate: 0.8 }); if (E.lost === 1) voice(KEEPER, 'PENELOPE! NO!', 3); if (E.lost === 1 || E.lost === 4) K().award(0, -2, 3, 'Flamingo down'); },
  clean(E) { for (const m of Object.values(M || {})) { m.count = 0; m.visible = false; } leave(E); },
});
const UP = new V(0, 1, 0);
