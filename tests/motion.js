// How natural do people move? Records every joint at 60 pictures a second through the things a player does and sees all the time, and looks for what an eye calls clunky:
//   pop    the turning speed of a joint changes within one picture (degrees per second; a sprinting shin needs about 250, a real pop starts at 500)
//   hop    hands, head or hips change their speed within one picture (metres per second, seen from the hips)
//   slip   how far a foot that carries weight moves on the ground (cm per step)
//   see    milliseconds from the key to the first movement one can see (2 degrees in any joint or 1 cm of the hips)
//   hw js @tests/motion.js --query 'only=walk,turn'     raw=1 prints numbers without judging
const Q = new URLSearchParams(location.search), only = Q.get('only'), raw = Q.get('raw'), p = g.player, DT = 1 / (+Q.get('fps') || 60), V = p.renderPos.constructor, out = [], lim = { pop: 520, hop: 1.6, slip: 3.2, see: 80 };
const NAMES = ['hips', 'spine', 'spine1', 'chest', 'neck', 'head', 'lclav', 'lup', 'lfore', 'lhand', 'rclav', 'rup', 'rfore', 'rhand', 'lthigh', 'lshin', 'lfoot', 'ltoe', 'rthigh', 'rshin', 'rfoot', 'rtoe'], HOP = [0, 5, 9, 13], QT = p.c.root.quaternion.constructor;
const wait = () => new Promise((r) => setTimeout(r, 0));
// What is natural differs: a sprinter's knee is quicker than a stroller's, a fist has to be quick, and who lands from three metres stops hard. (Before this round: walk turn 12,221, wild keys 7,588,
// switching weapons 7,100 and 27 m/s, a bat 18 m/s, getting into a car 10,300 and 16 m/s, a fall 10,423 and 19 m/s.)
const LIMITS = [[/^walk( stop| start)?$/, { pop: 620, slip: 5 }], [/^fall|knocked/, { pop: 3000, hop: 11, slip: 12 }], [/on the run|jump/, { pop: 2400, hop: 5.5, slip: 34 }], [/punch|blows|bat|machete/, { pop: 2600, hop: 12.5, slip: 20 }], [/plane/, { pop: 3200, hop: 8.5, slip: 999 }], [/^get/, { pop: 2400, hop: 8.5, slip: 7 }], [/turn|stand/, { pop: 1500, hop: 3.6, slip: 14 }], [/^run|^walk to|^pace|^jog|curve|wild/, { pop: 2200, hop: 6, slip: 12 }], [/change ways/, { pop: 4000, hop: 3, slip: 6.5 }], [/^aim|strafe/, { pop: 1500, hop: 3, slip: 6.5 }], [/pistol|smg|rifle|shotgun|sniper|grenade/, { pop: 700, hop: 3.2, slip: 5.5 }], [/passers/, { pop: 2500, hop: 9, slip: 9 }], [/hit/, { pop: 1500, hop: 4.5, slip: 7 }]];
class Rec { // watches one person
  constructor(c) { this.c = c; this.n = 0; this.pop = { v: 0 }; this.hop = { v: 0 }; this.pops = 0; this.slip = this.steps = 0; this.F = [{ on: 0 }, { on: 0 }]; this.see = 0; this.q0 = null; this.series = []; }
  add() {
    const c = this.c; c.root.updateMatrixWorld(true); const R = c.root.getWorldPosition(new V()), q = [], w = [], x = [], v = [], A = new QT(); this.n++;
    for (let b = 0; b < 22; b++) { const j = c.joints[b]; q.push(j ? j.getWorldQuaternion(new QT()) : new QT()); }
    const P0 = c.joints[0].getWorldPosition(new V()); for (const b of HOP) { const o = c.joints[b].getWorldPosition(new V()); x.push([o.x - P0.x, o.y - P0.y, o.z - P0.z, o.x, o.y, o.z]); }
    if (this.q) for (let b = 0; b < 22; b++) { A.copy(this.q[b]).invert().premultiply(q[b]); if (A.w < 0) A.set(-A.x, -A.y, -A.z, -A.w); const s = Math.hypot(A.x, A.y, A.z), k = s > 1e-9 ? ((2 * Math.atan2(s, A.w)) / s / DT) * 57.296 : 0; w.push([A.x * k, A.y * k, A.z * k]); }
    if (this.w) for (let b = 0; b < 22; b++) { const d = Math.hypot(w[b][0] - this.w[b][0], w[b][1] - this.w[b][1], w[b][2] - this.w[b][2]); if (d > this.pop.v) this.pop = { v: d, j: NAMES[b], t: this.n * DT }; if (d > lim.pop) this.pops++; if (this.watch !== undefined && b === this.watch) this.series.push(Math.round(d)); }
    if (this.x) for (let i = 0; i < 4; i++) v.push([0, 1, 2].map((k) => (i ? x[i][k] - this.x[i][k] : x[i][k + 3] - this.x[i][k + 3]) / DT));
    if (this.v && v.length) for (let i = 0; i < 4; i++) { const d = Math.hypot(v[i][0] - this.v[i][0], v[i][1] - this.v[i][1], v[i][2] - this.v[i][2]); if (d > this.hop.v) this.hop = { v: d, j: NAMES[HOP[i]], t: this.n * DT }; }
    if (!this.q0) { this.q0 = q; this.x0 = x; } else if (!this.see) { let m = 0; for (let b = 0; b < 22; b++) m = Math.max(m, 2 * Math.acos(Math.min(1, Math.abs(q[b].dot(this.q0[b])))) * 57.3); if (m > (this.base || 0) + 2 || Math.hypot(x[0][3] - this.x0[0][3], x[0][4] - this.x0[0][4], x[0][5] - this.x0[0][5]) > 0.01 + (this.baseX || 0)) this.see = (this.n - 1) * DT; }
    if (!c.ragdoll) for (let i = 0; i < 2; i++) { const rig = c.rig, s = this.F[i], k = 1 / rig.armS, a = c.joints[i ? 20 : 16], b = c.joints[i ? 21 : 17], H = new V(...rig.heel[i]).multiplyScalar(k).applyMatrix4(a.matrixWorld), B = new V(...rig.ball[i]).multiplyScalar(k).applyMatrix4(b.matrixWorld), u = H.y < B.y - 0.004, P = u ? H : B, h = P.y - (c.ground ? c.ground(P.x, P.z, R.y) : R.y); if (s.p && s.u === u && Math.abs(h) < 0.018 && Math.abs(s.h) < 0.018) { this.slip += Math.hypot(P.x - s.p.x, P.z - s.p.z); if (!s.on) { s.on = 1; this.steps++; } } else if (h > 0.03) s.on = 0; s.p = P; s.u = u; s.h = h; }
    this.q = q; this.w = w.length ? w : null; this.x = x; this.v = v.length ? v : null;
  }
  line(name, see) {
    const r = { pop: Math.round(this.pop.v), hop: +this.hop.v.toFixed(2), slip: +((100 * this.slip) / Math.max(1, this.steps)).toFixed(1) }, L = Object.assign({}, lim, (LIMITS.find(([q]) => q.test(name)) || [])[1]); if (see) r.see = Math.round(this.see * 1000);
    const bad = Object.keys(r).filter((k) => r[k] > L[k]); out.push((raw ? '     ' : bad.length ? 'FAIL ' : 'ok   ') + name.padEnd(26) + ` pop ${String(r.pop).padStart(5)} ${(this.pop.j || '').padEnd(6)}@${(this.pop.t || 0).toFixed(2)} x${this.pops}`.padEnd(32) + `hop ${r.hop.toFixed(2)} ${(this.hop.j || '').padEnd(5)}@${(this.hop.t || 0).toFixed(2)}`.padEnd(24) + `slip ${r.slip}` + (see ? `  see ${r.see}` : '') + (this.note ? '  ' + this.note : '') + (bad.length ? '   <- ' + bad.join(' ') : '')); return r;
  }
}
// ---- a quiet place: the promenade, nobody near
g.cheats.god = true; const KEYS = ['w', 'a', 's', 'd', 'shift', 'alt', ' ', 'e', 'f', 'r'], X0 = g.city.promenade.x0 + 3.2, quiet = () => { g.peds.list.slice().forEach((q) => g.peds.removePed(q)); g.peds.populate = () => {}; };
const tele = async (x = X0, y = 0.17, z = 40, h = 0) => { KEYS.forEach((k) => key(k, false)); mouse(0, false); mouse(2, false); p.weapon = 'fists'; if (p.state !== 'foot') p.respawn(new V(x, y, z), h); p.teleport(new V(x, y, z), h); g.cam.yaw = h; g.cam.pitch = 0.1; p.stillT = -99; step(50, DT); await wait(); };
const go = async (n, r, f) => { for (let i = 0; i < n; i++) { step(1, DT); r.add(); if (f && f(i) === false) break; if (i % 20 === 0) await wait(); } return r; };
const has = (n) => !only || only.split(',').some((o) => n.startsWith(o));
const tap = async (k, r) => { key(k, true); await go(2, r); key(k, false); };
const give = (w) => { p.hwA && HWX.arsenal; p.hwOwn && p.hwOwn.add(w); if (p.hwA && p.hwA[w]) { p.hwA[w].clip = 30; p.hwA[w].reserve = 300; } HWX.arsenal.equip ? HWX.arsenal.equip(p, w, true) : (p.weapon = w); };
const S = {
  async idle() { await tele(); const r = await go(900, new Rec(p.c)); r.line('idle 15 s'); },
  async walk() { for (const [n, ks] of [['walk', ['w']], ['run', ['w', 'shift']]]) { await tele(); const r = new Rec(p.c); await go(1, r); ks.forEach((k) => key(k, true)); await go(70, r); r.line(n + ' start', 1); const q = await go(240, new Rec(p.c)); q.line(n); ks.forEach((k) => key(k, false)); const s = new Rec(p.c), z = p.renderPos.z; await go(70, s); s.note = 'way ' + (p.renderPos.z - z).toFixed(2) + ' m'; s.line(n + ' stop'); } },
  async pace() { await tele(); key('w', true); step(90, DT); const r = new Rec(p.c); await go(1, r); key('shift', true); await go(90, r); r.line('walk to run', 0); key('shift', false); await go(90, (g.r2 = new Rec(p.c))); g.r2.line('run to walk'); },
  async turn() {
    for (const [n, ks] of [['walk', ['w']], ['run', ['w', 'shift']]]) for (const [a, k] of [[90, 'd'], [180, 's']]) { await tele(); ks.forEach((q) => key(q, true)); step(110, DT); const h = p.heading, r = new Rec(p.c); await go(1, r); key('w', false); key(k, true); let t = 0; await go(80, r, (i) => { const d = Math.abs(((p.heading - h + 9.4248) % 6.28318) - 3.14159); if (!t && d > (a === 90 ? 1.4 : 2.95)) t = (i + 1) * DT; }); r.note = 'turned in ' + t.toFixed(2) + ' s'; r.line(n + ' turn ' + a); }
    for (const [a, k] of [[90, 'd'], [180, 's']]) { await tele(); const r = new Rec(p.c); await go(1, r); key(k, true); await go(70, r); r.line('stand, off at ' + a, 1); }
    await tele(); { const r = new Rec(p.c); key('w', true); key('shift', true); await go(150, r, (i) => { if (i > 40) g.cam.yaw += 1.6 * DT; }); r.line('run a curve'); }
    await tele(); { const r = new Rec(p.c); await go(400, r, (i) => { const k = ['w', 'a', 's', 'd'][Math.floor(i / 11) % 4]; for (const q of 'wasd') key(q, q === k); key('shift', i % 90 > 45); }); r.line('wild keys'); }
  },
  async aim() {
    await tele(); give('pistol'); step(30, DT); { const r = new Rec(p.c); await go(1, r); mouse(2, true); await go(50, r); r.line('pistol up', 1); const q = new Rec(p.c); await go(1, q); mouse(2, false); await go(50, q); q.line('pistol down'); }
    mouse(2, true); step(40, DT); for (const [n, k] of [['strafe right', 'd'], ['strafe left', 'a'], ['back', 's'], ['forward', 'w']]) { const r = new Rec(p.c); await go(1, r); key(k, true); await go(120, r); key(k, false); await go(40, r); r.line('aim ' + n, 1); }
    { const r = new Rec(p.c); await go(120, r, (i) => { g.cam.yaw += (i < 60 ? 2 : -2) * DT; }); r.line('aim, look round'); }
    { const r = new Rec(p.c); await go(150, r, (i) => { const k = ['w', 'd', 's', 'a'][Math.floor(i / 25) % 4]; for (const q of 'wasd') key(q, q === k); }); r.line('aim, change ways'); }
  },
  async guns() {
    for (const w of ['pistol', 'smg', 'rifle', 'shotgun', 'sniper']) { await tele(); step(10, DT); const r = new Rec(p.c); await go(1, r); give(w); await go(40, r); r.line(w + ' drawn'); const u = new Rec(p.c); await go(1, u); mouse(2, true); await go(40, u); u.line(w + ' up', 1); const f = new Rec(p.c); await go(1, f); mouse(0, true); await go(4, f); mouse(0, false); await go(50, f); f.line(w + ' shot', 0); if (p.ammo) p.ammo.clip = 1; const l = new Rec(p.c); await tap('r', l); await go(150, l); l.line(w + ' reload'); const d = new Rec(p.c); await go(1, d); mouse(2, false); await go(40, d); d.line(w + ' down'); const a = new Rec(p.c); await go(1, a); give('fists'); await go(40, a); a.line(w + ' put away'); }
    await tele(); give('pistol'); const r = new Rec(p.c); await go(1, r); mouse(0, true); await go(4, r); mouse(0, false); await go(70, r); r.line('pistol from the hip', 1); { const q = new Rec(p.c); key('w', true); key('shift', true); step(80, DT); await go(1, q); mouse(0, true); await go(4, q); mouse(0, false); await go(70, q); q.line('pistol on the run'); }
  },
  async fight() {
    await tele(); { const r = new Rec(p.c); await go(1, r); mouse(0, true); await go(3, r); mouse(0, false); await go(50, r); r.line('punch', 1); } { const r = new Rec(p.c); await go(150, r, (i) => { mouse(0, i % 12 < 4); }); mouse(0, false); await go(40, r); r.line('many punches'); }
    { key('w', true); step(60, DT); const r = new Rec(p.c); await go(90, r, (i) => { mouse(0, i % 30 < 4); }); mouse(0, false); key('w', false); await go(30, r); r.line('punch on the walk'); }
    for (const w of ['bat', 'machete']) { await tele(); give(w); step(40, DT); const r = new Rec(p.c); await go(1, r); mouse(0, true); await go(3, r); mouse(0, false); await go(70, r); r.line(w, 1); const q = new Rec(p.c); await go(130, q, (i) => { mouse(0, i % 14 < 4); }); mouse(0, false); await go(40, q); q.line(w + ' again and again'); }
    await tele(); give('grenade'); if (p.hwA.grenade) p.hwA.grenade.clip = 5; step(40, DT); { const r = new Rec(p.c); await go(1, r); mouse(0, true); await go(3, r); mouse(0, false); await go(70, r); r.line('grenade', 1); }
  },
  async jump() {
    await tele(); { const r = new Rec(p.c); await go(1, r); await tap(' ', r); await go(90, r); r.line('jump', 1); } await tele(); key('w', true); step(60, DT); { const r = new Rec(p.c); await go(1, r); await tap(' ', r); await go(90, r); r.line('jump on the walk'); }
    await tele(); key('w', true); key('shift', true); step(100, DT); { const r = new Rec(p.c); await go(1, r); await tap(' ', r); await go(90, r); r.line('jump on the run'); } await tele(X0, 3.2, 40); { p.teleport(new V(X0, 3.4, 40), 0); p.grounded = false; const r = new Rec(p.c); await go(130, r); r.line('fall of 3 m'); }
    await tele(); { const r = new Rec(p.c); p.knockDown(new V(3, 2, 2)); await go(420, r, () => (p.state !== 'foot' ? undefined : r.k ? (r.k++ < 130 ? undefined : false) : ((r.k = 1), undefined))); r.line('knocked down, up again'); }
  },
  async craft() { // into a boat at the jetty and a plane on the apron, and out again
    const twice = async (n, on) => { const r = new Rec(p.c); await go(1, r); on(); await go(110, r); r.note = p.state; r.line('get in: ' + n, 1); const e = new Rec(p.c); await go(1, e); key('f', true); await go(2, e); key('f', false); await go(90, e); e.note = p.state; e.line('get out: ' + n, 1); };
    const b = HWX.boat.boats.find((q) => q.moored && !q.driver && q.kind !== 'yacht'), ph = g.physics; let at = null; for (let d = 1; d < 6 && !at; d += 0.4) for (let a = 0; a < 6.28; a += 0.3) { const x = b.x + Math.sin(a) * d, z = b.z + Math.cos(a) * d, y = ph.groundY(x, z, b.y + 4); if (y > b.y - 0.2 && y < b.y + 2.5 && y > 0.1) { at = [x, y, z, a + Math.PI]; break; } }
    if (at) { await tele(at[0], at[1] + 0.05, at[2], at[3]); await twice('boat', () => { key('f', true); step(1, DT); key('f', false); }); } else out.push('no jetty found');
    for (const k in HWX.planes) { const q = HWX.planes[k]; if (+k > 1) break; q.reset(); await tele(q.pos.x + 2.4, q.pos.y - 0.9, q.pos.z + 1, -1.6); await twice('plane ' + q.S.id, () => HWX.planeEnter(q)); }
  },
  async car() {
    for (const [n, side, busy] of [['driver door', 1, 0], ['far door', -1, 0], ['with a driver', 1, 1]]) {
      const x = X0 - 14; await tele(x + 6, 0.05, 60); for (const v of [...g.vehicles.list]) if (v.group.position.distanceTo(p.renderPos) < 30 && !v.stowed) { if (v.ai) g.traffic.removeCar(v.ai); g.vehicles.remove(v); }
      const v = g.vehicles.spawn('sedan', x, 0.6, 60, 0); step(60, DT); const L = v.group.localToWorld(new V(side * 2.6, 0, 1.4)); await tele(L.x, 0.05, L.z, Math.atan2(v.group.position.x - L.x, v.group.position.z - L.z)); if (busy) { v.driver = null; }
      const r = new Rec(p.c); await go(1, r); p.enterCar(v); await go(200, r, () => (p.state === 'car' && (r.k = (r.k || 0) + 1) > 60 ? false : undefined)); r.note = 'inside after ' + ((r.n - 61) * DT).toFixed(2) + ' s'; r.line('get in: ' + n, 1); const e = new Rec(p.c); await go(1, e); key('e', true); await go(2, e); key('e', false); await go(110, e); e.line('get out: ' + n, 1); g.vehicles.remove(v);
    }
  },
  async hit() {
    await tele(); { const r = new Rec(p.c); await go(1, r); g.cheats.god = false; p.health = 100; p.damage(8, null, new V(0, 0, -1), 'shot'); await go(50, r); r.line('player is hit', 1); g.cheats.god = true; }
  },
  async people() { // what passers-by do by themselves, near the camera: he stands still for ten seconds in each of three streets
    const m = new Map(); g.R3 = []; for (const [x, z] of [[405.5, 26], [300, 60], [150, 20]]) { p.teleport(new V(x, 0.2, z), 0); await run(2.5); for (let i = 0; i < 600; i++) { step(1, DT); if (i % 20 === 0) await wait(); for (const q of g.peds.list) { const late = q.t - (q.t_ ?? 0) > DT * 1.5; q.t_ = q.t; if (late /* behind the camera people move a few times a second */ || q.c.ragdoll || !q.alive || q.pos.distanceTo(p.renderPos) > 22 || q.c.root.hwHide || !q.c.root.visible) { m.delete(q); continue; } let r = m.get(q); if (!r) { m.set(q, (r = new Rec(q.c))); g.R3.push(r); r.q_ = q; } const n0 = r.pops; r.add(); if (r.pops > n0 && Q.get('log')) out.push(`${i} ${q.c.T.name} ${r.pop.j} ${Math.round(r.pop.v)} ${q.c.clips.walk.name} d${q.c.hwD.toFixed(0)} sp ${q.c.moveSpeed.toFixed(2)} ph ${q.c.phase.toFixed(2)} per ${q.c.period.toFixed(2)} k ${q.c.kStride.toFixed(2)} leg ${q.c.legYaw.toFixed(2)} turn ${(q.c.turnRate || 0).toFixed(2)} y ${q.c.root.position.y.toFixed(3)} ${q.c.feet.f.map((f) => (f.st ? 'st' : f.on ? 'on' : 'up') + f.ref + ' g' + f.g.toFixed(2) + ' my' + f.my.toFixed(3)).join('|')} drop ${q.c.feet.drop.toFixed(3)}`); if (r.pop.v > (r.was || 0)) { r.was = r.pop.v; r.st = q.state + '/' + (q.c.gesture ? q.c.gesture.name : '-') + (q.c.going ? '/going' : '') + ' ' + q.speed.toFixed(1); } } } }
    const L = g.R3.filter((r) => r.n > 60).sort((a, b) => b.pop.v - a.pop.v); const all = new Rec(p.c); all.n = 0; for (const r of L) { all.pops += r.pops; all.n += r.n; all.slip += r.slip; all.steps += r.steps; if (r.pop.v > all.pop.v) all.pop = r.pop; if (r.hop.v > all.hop.v) all.hop = r.hop; } all.note = `${L.length} people, ${(all.n * DT).toFixed(0)} s, pops per minute ${((all.pops / (all.n * DT)) * 60).toFixed(1)}`; all.line('passers-by'); L.slice(0, 6).forEach((r) => out.push('       ' + r.q_.c.T.name + ' ' + r.st + ' pop ' + Math.round(r.pop.v) + ' ' + r.pop.j + ' x' + r.pops + ' hop ' + r.hop.v.toFixed(2) + ' ' + r.hop.j));
  },
};
await run(1); if (has('people')) await S.people(); quiet(); for (const k in S) if (k !== 'people' && has(k)) { try { await S[k](); } catch (e) { out.push('FAIL ' + k + ' ' + (e.stack || e)); } } return out.join('\n');
