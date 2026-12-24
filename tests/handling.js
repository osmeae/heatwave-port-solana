// HEATWAVE car handling test. Drives every car type on a big flat pad high above the town with real key presses and prints compact tables.
//   python3 tests/kit.py js @tests/handling.js                                   the real game (about 2-4 minutes)
//   python3 tests/kit.py js @tests/handling.js --query 'cars=sedan,van&only=turn,brake'
//   node tests/handling-node.mjs [cars=...] [only=...]                           the same file with only physics + cars: seconds, no Chrome
// Parts: line (0-100, top speed), brake, turn, release, lane, mix (brake or lift off in a bend), hand (handbrake), bumps (jump, kerb), rest (slope, reverse),
//        drift (Node always, in the real game only with only=drift): W, A and a tap of Space like a keyboard player: start, hold with a slow hand (0.2 s late),
//        gas only, over to the other side and back, all keys up, the line, what the chase camera shows, smoke per axle, frame rate, a sweep of taps. Last column: ok or what is wrong.
// "g" = sideways or braking force in units of gravity. t63 = time from the key press until 63 % of the final turning rate.
const Q = new URLSearchParams(location.search), H = 1 / 60, G9 = 9.81, DEG = 180 / Math.PI;
const PARTS = (Q.get('only') || 'line,brake,turn,release,lane,mix,hand,bumps,rest' + (g.node ? ',drift' : '')).split(',');
const CARS = (Q.get('cars') || 'sedan,taxi,police,hatch,suv,muscle,coupe,ferrari,concept,pickup,van').split(',').filter((k) => k !== 'concept' || g.vehicles.heroModels?.concept);
const P = g.player, PH = g.physics, W = PH.world, R = PH.R, Y = 300;

// ---------- the pad: flat ground 300 m up, a kerb, a jump ramp and a 12 degree slope ----------
if (!g.node) { // in the real game: an empty town, so that only the car is measured
  g.traffic.step = g.traffic.update = g.peds.update = g.missions.update = g.audio.update = () => {}; g.police.wanted = 0;
  for (const v of [...g.vehicles.list]) g.vehicles.remove(v);
  HWX.tick.length = 0;
}
const solid = (d, surf = 'road') => { d.setFriction(1).setCollisionGroups((1 << 16) | 0xffff); const c = W.createCollider(d); PH.handles.set(c.handle, { kind: 'ground', static: true, surf }); return c; };
const pad = solid(R.ColliderDesc.cuboid(900, 1, 900).setTranslation(0, Y - 1, 0));
solid(R.ColliderDesc.cuboid(30, 0.075, 6).setTranslation(300, Y + 0.075, 0)); // kerb: 15 cm step up, 12 m deep, step down
solid(R.ColliderDesc.convexHull(new Float32Array([-3, 0, 0, 3, 0, 0, -3, 0, 10, 3, 0, 10, -3, 2.2, 10, 3, 2.2, 10])).setTranslation(-300, Y, 0)); // the stunt ramp of the game: 10 m long, 2.2 m high
const SL = 12 / DEG; solid(R.ColliderDesc.cuboid(20, 1, 40).setTranslation(-600, Y + 5, 0).setRotation({ x: Math.sin(-SL / 2), y: 0, z: 0, w: Math.cos(SL / 2) }));

// ---------- helpers ----------
const rot = (q, x, y, z) => { const ix = q.w * x + q.y * z - q.z * y, iy = q.w * y + q.z * x - q.x * z, iz = q.w * z + q.x * y - q.y * x, iw = -q.x * x - q.y * y - q.z * z; return { x: ix * q.w - iw * q.x - iy * q.z + iz * q.y, y: iy * q.w - iw * q.y - iz * q.x + ix * q.z, z: iz * q.w - iw * q.z - ix * q.y + iy * q.x }; };
let v = null, T = 0;
const KEYS = ['w', 'a', 's', 'd', ' '], keysUp = () => { KEYS.forEach((k) => key(k, false)); g.input.touch.active = false; g.input.touch.mx = g.input.touch.my = 0; };
const tape = [];
function look() { // one sample of everything we need (what the player sees comes from the drawn group, the rest from the body)
  const b = v.body, p = b.translation(), l = b.linvel(), a = b.angvel(), q = b.rotation(), f = rot(q, 0, 0, 1), u = rot(q, 0, 1, 0), gq = v.group.quaternion, gf = rot(gq, 0, 0, 1), gx = rot(gq, 1, 0, 0);
  const h = Math.hypot(f.x, f.z) || 1, fx = f.x / h, fz = f.z / h, fs = l.x * fx + l.z * fz, ls = l.x * fz - l.z * fx, sp = Math.hypot(l.x, l.z);
  let down = 0; for (let i = 0; i < 4; i++) if (v.vc.wheelIsInContact(i)) down++;
  return { t: T, x: p.x, y: p.y - Y, z: p.z, vy: l.y, sp, fs, beta: sp > 0.5 ? Math.atan2(ls, fs) * DEG : 0, r: a.y, yaw: Math.atan2(f.x, f.z), course: Math.atan2(l.x, l.z), up: u.y, pitch: -Math.asin(Math.max(-1, Math.min(1, gf.y))) * DEG, roll: Math.asin(Math.max(-1, Math.min(1, gx.y))) * DEG, down, slip: v.slip, steer: v.steerS };
}
let slices = 0;
async function rec(sec, fn) { // advance the game, return the samples
  const out = [], n = Math.round(sec / H);
  for (let i = 0; i < n; i++) { step(1, H); T += H; const s = look(); s.t = (i + 1) * H; out.push(s); if (fn && fn(s) === false) break; if (++slices % 400 === 0) await new Promise((r) => { const c = new MessageChannel(); c.port1.onmessage = r; c.port2.postMessage(0); }); }
  return out;
}
function board(type) {
  if (v) { P.vehicle = null; v.driver = null; if (!g.node) { g.engine.scene.add(P.c.root); } g.vehicles.remove(v); }
  v = g.vehicles.spawn(type, 0, Y + 0.02, 0, 0, { paint: '#888888' }); v.mission = true;
  P.vehicle = v; v.driver = P; P.state = 'car'; if (!g.node) { P.collider.setEnabled(false); P.seatIn(v); }
}
async function place(kmh = 0, x = 0, z = 0, yaw = 0) { // stand still until the springs are quiet, then roll at the wanted speed
  keysUp(); v.reset(x, Y + 0.01, z, yaw, {}); v.driver = P; v.mission = true; await rec(0.5);
  if (!kmh) return;
  const s = kmh / 3.6; v.body.setTranslation({ x, y: v.body.translation().y, z }, true); v.body.setLinvel({ x: Math.sin(yaw) * s, y: 0, z: Math.cos(yaw) * s }, true); await rec(0.6, (q) => cruise(q, s));
}
const cruise = (s, v0) => { key('w', s.sp < v0 - 0.03); };
const mean = (a, k, t0 = -1, t1 = 1e9) => { let s = 0, n = 0; for (const q of a) if (q.t >= t0 && q.t <= t1) { s += typeof k === 'function' ? k(q) : q[k]; n++; } return n ? s / n : NaN; };
const wrapA = (a) => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };
const courseRate = (a, t0, t1) => { let d = 0, n = 0; for (let i = 1; i < a.length; i++) if (a[i].t >= t0 && a[i].t <= t1) { d += wrapA(a[i].course - a[i - 1].course); n++; } return d / (n * H); };
const state = (a) => { const b = Math.max(...a.map((s) => Math.abs(s.beta))), u = Math.min(...a.map((s) => s.up)); return (u < 0.6 ? 'ROLL' : b > 40 ? 'SPIN' : '') + (a.filter((s) => s.down < 3).length > 6 ? ' lift' : ''); };
const f0 = (x) => (Number.isFinite(x) ? x.toFixed(0) : '-'), f1 = (x) => (Number.isFinite(x) ? x.toFixed(1) : '-'), f2 = (x) => (Number.isFinite(x) ? x.toFixed(2) : '-');
const tables = [], table = (title, head) => { const t = { title, rows: [head] }; tables.push(t); return (...c) => t.rows.push(c.map(String)); };
const TOP = (k) => v.T.top * 3.6;

const tL = PARTS.includes('line') && table('STRAIGHT LINE', ['car', '0-50 s', '0-100 s', '0-160 s', 'top km/h', 'launch g', 'squat deg', 'coast 100: m/s2']);
const tB = PARTS.includes('brake') && table('BRAKES (S held from the given speed)', ['car', '100-0 m', 's', '160-0 m', 's', 'peak g', 'mean g', 't to full', 'last m/s: g', 'dive deg', 'after stop: swing deg', 'swings', 'quiet after s']);
const tT = PARTS.includes('turn') && table('TURNING (full steering held, speed kept with W): radius m / g / t63 s / km/h after 3 s', ['car', 'walk R (outer wheel)', '30', '50', '80', '120', '160', 'roll deg']);
const tR = PARTS.includes('release') && table('LETTING GO of the steering: settle s / overshoot %', ['car', '80 km/h', '120 km/h', '160 km/h']);
const tC = PARTS.includes('lane') && table('LANE CHANGE at 100 (A 0.35 s, D 0.35 s) and FLICK (A 0.7 s, D 0.7 s)', ['car', 'shift m', 'heading left deg', 'max slide deg', 'swings', 'settle s', 'flick slide', 'flick swings', 'flick settle', '']);
const tM = PARTS.includes('mix') && table('IN A BEND', ['car', 'brake+steer 100: turned deg in 1.5 s', 'g brake', 'slide', 'lift off 80: tighter %', 'slide', 'brake lightly 80: tighter %', 'slide']);
const tH = PARTS.includes('hand') && table('HANDBRAKE at 60 (A + space 0.8 s, then nothing)', ['car', 'slide deg', 'turned deg', 'recovers s', 'km/h after', '1.6 s hold: turned', 'km/h after', 'drift with W 4 s: slide deg', 'held s', 'km/h', 'exit s']);
const tJ = PARTS.includes('bumps') && table('BUMPS', ['car', 'jump 80: air s', 'lowest m', 'pitch max', 'swings', 'heading off', 'quiet s', 'kerb 50: up m/s', 'pitch', 'air s', 'kerb 45 deg 60: heading off', 'up m/s']);
const tD = PARTS.includes('drift') && table('DRIFT (W held, A, Space 0.25 s). Angles = how far the nose points into the turn from the way of the car', ['car', 'drive', '20 deg after s: 50 km/h', '80', 'deepest', 'held 5 s: mean (low-high)', 'taps/s', 'km/h', 'W only: < 10 deg after s', 'D: 20 deg other side after s', 'A: back after s', 'keys up: < 5 deg after s', 'swings over', 'yaw deg/s2', 'radius A / W only / grip m', 'camera looks into turn', 'car across picture', 'smoke front/rear', '30-144 fps', 'taps 0.1-0.5 s: worst', 'verdict']);
const GameCam = tD && g.node ? (await load('game/camera.js')).GameCamera : null;
const tS = PARTS.includes('rest') && table('AT REST', ['car', 'slope 12 deg creep m in 5 s', 'idle shake mm', 'S held: pause before reverse s', 'reverse km/h', 'roll-back start W on slope m']);

const swings = (a, k, min) => { let n = 0, last = 0, ext = 0; for (const s of a) { const x = s[k]; if (Math.abs(x) > min && Math.sign(x) !== last) { n++; last = Math.sign(x); } } return n; };
const quiet = (a, k, lim) => { let t = 0; for (const s of a) if (Math.abs(typeof k === 'function' ? k(s) : s[k]) > lim) t = s.t; return t; };

for (const type of CARS) {
  board(type);
  if (tL) {
    await place(0, 0, -850); key('w'); let t50 = NaN, t100 = NaN, t160 = NaN, vmax = 0, stall = 0, base = 0, k = 0, sq = 0; const a0 = [];
    await rec(70, (s) => {
      if (s.t < 1.2) { a0.push(s); sq = Math.min(sq, s.pitch); }
      if (!(t50 <= s.t) && s.fs > 50 / 3.6) t50 = s.t; if (!(t100 <= s.t) && s.fs > 100 / 3.6) t100 = s.t; if (!(t160 <= s.t) && s.fs > 160 / 3.6) t160 = s.t;
      if (s.z > 800) v.body.setTranslation({ x: 0, y: s.y + Y, z: s.z - 1600 }, true);
      if (++k % 240 === 0) { if (s.fs - base < 0.12) stall++; base = s.fs; } vmax = Math.max(vmax, s.fs); return stall < 2;
    });
    const la = (a0[Math.round(0.9 / H)].fs - a0[Math.round(0.3 / H)].fs) / 0.6 / G9;
    await place(100, 0, -500); keysUp(); const c = await rec(2.5); tL(type, f1(t50), f1(t100), f1(t160), f0(vmax * 3.6), f2(la), f1(-sq), f1((c[29].fs - c[149].fs) / 2));
  }
  if (tB) {
    const stop = async (kmh) => {
      await place(kmh, 0, -500); keysUp(); const z0 = look().z; key('s'); let end = null; const a = await rec(12, (s) => { if (s.fs < 0.25) { end = s; return false; } }); key('s', false); const after = await rec(2.5);
      const d = a.map((s, i) => (i > 2 ? (a[i - 3].fs - s.fs) / (3 * H) / G9 : 0)), pk = Math.max(...d), i0 = Math.floor(a.length * 0.35), i1 = Math.floor(a.length * 0.8), full = d.slice(i0, i1).reduce((x, y) => x + y, 0) / (i1 - i0);
      const base = after[after.length - 1].pitch; after.forEach((s) => (s.dp = s.pitch - base)); let slow = a.findIndex((s) => s.fs < 1.2);
      return { m: end ? end.z - z0 : NaN, s: a.length * H, pk, full, tf: (d.findIndex((x) => x > 0.9 * full) + 1) * H, last: slow > 0 ? (a[slow].fs - a[a.length - 1].fs) / ((a.length - 1 - slow) * H) / G9 : NaN, dive: Math.max(...a.map((s) => s.pitch)), sw: Math.max(...after.map((s) => Math.abs(s.dp))), n: swings(after, 'dp', 0.12), q: quiet(after, 'dp', 0.12) };
    };
    const A = await stop(100), B = TOP() > 172 ? await stop(160) : {};
    tB(type, f1(A.m), f2(A.s), f1(B.m), f2(B.s), f2(A.pk), f2(A.full), f2(A.tf), f2(A.last), f1(A.dive), f1(A.sw), A.n, f2(A.q));
  }
  if (tT) {
    await place(7); key('a'); const s0 = 7 / 3.6, w = await rec(5, (s) => cruise(s, s0)), Rr = mean(w, 'sp', 2.5, 5) / courseRate(w, 2.5, 5), rear = Math.sqrt(Math.max(0, Rr * Rr - (v.T.wb / 2) ** 2));
    const cells = [f1(Math.hypot(rear + v.T.W / 2 - 0.14, v.T.wb))]; let roll = 0;
    for (const k of [30, 50, 80, 120, 160]) {
      if (TOP() < k * 1.07) { cells.push('-'); continue; }
      const v0 = k / 3.6; await place(k); key('a'); const a = await rec(3, (s) => cruise(s, v0)), cr = courseRate(a, 1, 2), sp = mean(a, 'sp', 1, 2), fin = mean(a, 'r', 1, 2), i = a.findIndex((s) => s.r > 0.63 * fin);
      roll = Math.max(roll, ...a.map((s) => Math.abs(s.roll))); cells.push(`${f1(sp / cr)}/${f2((sp * cr) / G9)}/${f2((i + 1) * H)}/${f0(a[a.length - 1].sp * 3.6)}${state(a) ? ' ' + state(a) : ''}`);
    }
    tT(type, ...cells, f1(roll));
  }
  if (tR) {
    const c = [];
    for (const k of [80, 120, 160]) {
      if (TOP() < k * 1.07) { c.push('-'); continue; }
      const v0 = k / 3.6; await place(k); key('a'); await rec(1.3, (s) => cruise(s, v0)); key('a', false); const r0 = look().r, a = await rec(3, (s) => cruise(s, v0));
      c.push(`${f2(quiet(a, 'r', Math.abs(r0) * 0.06))} / ${f0((-Math.min(...a.map((s) => s.r)) / r0) * 100)}${state(a) ? ' ' + state(a) : ''}`);
    }
    tR(type, ...c);
  }
  if (tC) {
    const flick = async (sec) => {
      const v0 = 100 / 3.6; await place(100); const x0 = look().x; key('a'); const a = await rec(sec, (s) => cruise(s, v0)); key('a', false); key('d'); const b = await rec(sec, (s) => cruise(s, v0)); key('d', false); const c = await rec(3.5, (s) => cruise(s, v0)), all = [...a, ...b, ...c];
      return { x: c[c.length - 1].x - x0, sh: b[b.length - 1].x - x0, h: c[c.length - 1].yaw * DEG, b: Math.max(...all.map((s) => Math.abs(s.beta))), n: swings(c, 'r', 0.05), q: quiet(c, (s) => (Math.abs(s.r) > 0.03 || Math.abs(s.beta) > 1 ? 1 : 0), 0.5), st: state(all) };
    };
    const a = await flick(0.35), b = await flick(0.7); tC(type, f1(a.sh), f1(a.h), f1(a.b), a.n, f2(a.q), f1(b.b), b.n, f2(b.q), a.st + b.st);
  }
  if (tM) {
    const v0 = 80 / 3.6; await place(100); keysUp(); const y0 = look().yaw; key('a'); key('s'); const a = await rec(1.5); keysUp();
    const bend = async (off) => { await place(80); key('a'); const b = await rec(1.6, (s) => cruise(s, v0)); off(); const c = await rec(1.1); keysUp(); const R0 = mean(b, 'sp', 1.1, 1.6) / courseRate(b, 1.1, 1.6), R1 = mean(c, 'sp', 0.25, 1) / courseRate(c, 0.25, 1); return [f0((1 - R1 / R0) * 100), f1(Math.max(...c.map((s) => Math.abs(s.beta))))]; };
    const l = await bend(() => key('w', false)), b = await bend(() => { key('w', false); g.input.touch.active = true; g.input.touch.my = -0.4; });
    let turned = 0; for (let i = 1; i < a.length; i++) turned += wrapA(a[i].yaw - a[i - 1].yaw);
    tM(type, f0((turned + wrapA(a[0].yaw - y0)) * DEG), f2((a[14].sp - a[a.length - 1].sp) / ((a.length - 15) * H) / G9), f1(Math.max(...a.map((s) => (s.sp > 2 ? Math.abs(s.beta) : 0)))) + state(a), ...l, ...b);
  }
  if (tH) {
    const hb = async (sec) => { await place(60); keysUp(); key('a'); key(' '); const a = await rec(sec); keysUp(); const b = await rec(3), all = [...a, ...b]; let turned = 0; for (let i = 1; i < all.length; i++) turned += wrapA(all[i].yaw - all[i - 1].yaw); return { b: Math.max(...all.map((s) => (s.sp > 1.5 ? Math.abs(s.beta) : 0))), t: turned * DEG, q: quiet(b, (s) => ((s.sp > 1.5 && Math.abs(s.beta) > 5) || Math.abs(s.r) > 0.12 ? 1 : 0), 0.5), v: b[b.length - 1].sp * 3.6 }; };
    const a = await hb(0.8), b = await hb(1.6); // a drift held like a player does it: started with the handbrake, gas down, A when the car straightens, D when it turns in too far
    await place(75); keysUp(); key('a'); key(' '); await rec(0.45); key(' ', false); key('w'); let held = 0, sl = 0; const c = await rec(4, (s) => { const b = -s.beta; key('a', b < 27); key('d', b > 36); if (b > 14 && b < 75 && s.sp > 4) { held += H; sl += b * H; } }), vd = look().sp * 3.6; keysUp(); key('w'); const e = await rec(2.5);
    tH(type, f0(a.b), f0(a.t), f2(a.q), f0(a.v), f0(b.t), f0(b.v), f0(sl / held), f1(held), f0(vd), f2(quiet(e, (s) => (s.sp > 1.5 && Math.abs(s.beta) > 5 ? 1 : 0), 0.5)) + state(c).replace(' lift', ''));
  }
  if (tD) {
    const B = (s) => -s.beta, D = v.T.drive, bad = [], need = (ok, what) => { if (!ok) bad.push(what); }, at = (a, f) => { const i = a.findIndex(f); return i < 0 ? NaN : (i + 1) * H; };
    const start = async (k, fn) => { await place(k); key('w'); key('a'); await rec(0.2, fn); key(' '); const p = await rec(0.25, fn); key(' ', false); return p; };
    const t20 = []; let deep = 0; for (const k of [50, 80]) { const a = [...(await start(k)), ...(await rec(1.2))]; t20.push(at(a, (s) => B(s) > 20)); deep = Math.max(...a.map(B)); }
    // the player: sees the car 0.2 s late, guesses a little ahead, holds a key for at least 0.08 s
    await start(80); const want = D === 'awd' ? 23 : 32, seen = []; let k = 0, until = 0, taps = 0; const hold = (await rec(5.5, (s) => { seen.push(B(s)); const i = seen.length - 13; if (i < 3 || s.t < until) return; const p = seen[i] + ((seen[i] - seen[i - 3]) / (3 * H)) * 0.12, w = p < want - 4 ? 1 : p > want + 6 ? -1 : 0; if (w !== k) { key('a', w > 0); key('d', w < 0); k = w; until = s.t + 0.08; if (w) taps++; } })).filter((s) => s.t > 0.5), hb = hold.map(B), kept = hold[hold.length - 1].sp / hold[0].sp, part = hb.filter((b) => b > (D === 'awd' ? 15 : 20) && b < 45).length / hb.length;
    await start(80); await rec(0.4); key('a', false); const gas = at(await rec(5), (s) => B(s) < 10);
    await start(80); await rec(0.6); key('a', false); key('d'); const over = at(await rec(1.8), (s) => B(s) < -20); key('d', false); key('a'); const back = at(await rec(1.8), (s) => B(s) > 20);
    await start(80); await rec(0.8); keysUp(); const e = await rec(3), end = quiet(e, 'beta', 5), other = Math.max(...e.map((s) => s.beta)); let jerk = 0; for (let i = 6; i < e.length; i++) jerk = Math.max(jerk, (Math.abs(e[i].r - e[i - 6].r) * DEG) / (6 * H));
    const line = []; for (const on of [true, false]) { await start(80); await rec(0.55); key('a', on); const a = await rec(0.9); line.push(mean(a, 'sp', 0.15, 0.9) / courseRate(a, 0.15, 0.9)); } await place(75); key('a'); const gr = await rec(2, (s) => cruise(s, 75 / 3.6)); line.push(mean(gr, 'sp', 1, 2) / courseRate(gr, 1, 2));
    let view = NaN, across = NaN; const smoke = [0, 0]; { const C = GameCam && new GameCam(g); if (C) C.yaw = 0; const watch = () => { if (!C) return; const l = v.velocity(); C.followCar(H, v, l, Math.hypot(l.x, l.z)); C.carInit = true; }; await start(80, watch); const a = await rec(0.7, watch), s = a[a.length - 1]; if (C) { view = wrapA(C.yaw - s.course) * DEG; across = wrapA(s.yaw - C.yaw) * DEG; } for (let i = 0; i < 4; i++) { const q = i >> 1; if (v.dyn.rho[i] > 0.92 && v.dyn.slide[i] > 2.6) smoke[q] = Math.max(smoke[q], Math.min(1, (v.dyn.slide[i] - 1.1) / 8)); } }
    const film = async (dt) => { await place(80); const out = [], go = (sec) => { for (let i = Math.round(sec / dt); i > 0; i--) step(1, dt); out.push(B(look())); }; key('w'); key('a'); go(0.2); key(' '); go(0.25); key(' ', false); go(0.4); go(0.4); key('a', false); go(0.5); key('d'); go(0.6); keysUp(); return out; }, f30 = await film(1 / 30), f144 = await film(1 / 144), fps = Math.max(...f30.map((b, i) => Math.abs(b - f144[i])));
    let worst = 0, left = 0; for (const kmh of [50, 90, 130]) for (const tap of [0.1, 0.3, 0.5]) for (const w of [true, false]) { await place(kmh); keysUp(); key('w', w); key('a'); await rec(0.15); key(' '); const p = await rec(tap); key(' ', false); const q = await rec(0.4); keysUp(); key('w', w); const r = await rec(2.4); worst = Math.max(worst, ...[...p, ...q, ...r].map((s) => (s.sp > 6 ? Math.abs(s.beta) : 0))); const z = r[r.length - 1]; if (!w && z.sp > 6) left = Math.max(left, Math.abs(z.beta)); }
    need(t20[0] < 0.62 && t20[1] < 0.52, 'starts late'); need(end < 1.1 && other < 4 && jerk < 330, 'end not soft'); need(worst < 62 && left < 8, 'tap spins it'); need(fps < 5, 'frame rate'); need(!(smoke[0] > 0.3) && smoke[1] > 0.6, 'smoke'); if (GameCam && D !== 'fwd') need(across > 8 && view > 3 && view < 22, 'camera');
    if (D === 'fwd') { await start(80); const a = await rec(2.5); need(deep > 22 && deep < 40 && a[89].beta > -9 && a[149].sp > 0.85 * a[0].sp, 'must swing round and pull itself straight'); } else { need(D === 'awd' ? deep > 22 && deep < 32 : deep > 34 && deep < 46, 'angle'); need(part > 0.9 && kept > 0.75 && kept < 1.35, 'does not hold'); need(gas > 0.5 && gas < 2.5, 'gas only'); need(over < 1.4 && back < 1.4, 'does not link'); need(line[0] * 1.15 < line[1], 'line'); }
    tD(type, D, f2(t20[0]), f2(t20[1]), f0(deep), `${f0(mean(hold, B))} (${f0(Math.min(...hb))}-${f0(Math.max(...hb))})`, f1(taps / 5.5), `${f0(hold[0].sp * 3.6)}>${f0(hold[hold.length - 1].sp * 3.6)}`, f1(gas), f2(over), f2(back), f2(end), f0(other), f0(jerk), line.map(f0).join(' / '), f0(view), f0(across), smoke.map(f1).join('/'), f1(fps), f0(worst), bad.join(', ') || 'ok');
  }
  if (tJ) {
    await place(80, -300, -25); let v0 = 80 / 3.6; const a = await rec(5, (s) => cruise(s, v0)), air = a.filter((s) => s.down === 0).length * H, i0 = a.findIndex((s) => s.down === 0 && s.z > 5), land = a.slice(i0).findIndex((s) => s.down > 2) + i0, b = a.slice(land); b.forEach((s, i) => { s.t = i * H; s.dp = s.pitch - b[b.length - 1].pitch; });
    const kerb = async (k, yaw) => { const s = 12, x = 300 - Math.sin(yaw) * s, z = -6 - Math.cos(yaw) * s; await place(k, x - (Math.sin(yaw) * k * 0.6) / 3.6, z - (Math.cos(yaw) * k * 0.6) / 3.6, yaw); const c = await rec(3, (q) => cruise(q, k / 3.6)); return { up: Math.max(...c.map((q) => q.vy)), p: Math.max(...c.map((q) => Math.abs(q.pitch))), air: c.filter((q) => q.down === 0).length * H, h: Math.abs(wrapA(c[c.length - 1].yaw - yaw)) * DEG }; };
    const k0 = await kerb(50, 0), k1 = await kerb(60, Math.PI / 4);
    tJ(type, f2(air), f2(Math.min(...b.map((s) => s.y))), f1(Math.max(...b.map((s) => Math.abs(s.pitch)))), swings(b, 'dp', 0.4), f1(Math.abs(b[b.length - 1].yaw) * DEG), f2(quiet(b, 'dp', 0.4)), f2(k0.up), f1(k0.p), f2(k0.air), f1(k1.h), f2(k1.up));
  }
  if (tS) {
    keysUp(); v.reset(-600, Y + 6.1, 0, 0, {}); const q = { x: Math.sin(-SL / 2), y: 0, z: 0, w: Math.cos(SL / 2) }; v.body.setRotation(q, true); v.driver = P; v.mission = true; await rec(1.5); const s0 = look(), a = await rec(5), s1 = a[a.length - 1], creep = Math.hypot(s1.x - s0.x, s1.z - s0.z);
    key('w'); const u = await rec(1.5), back = Math.max(0, s1.z - Math.min(...u.map((s) => s.z)));
    await place(0); const i = await rec(3), ys = i.slice(30).map((s) => s.y); await place(30); keysUp(); key('s'); const b = await rec(6); let ts = b.findIndex((s) => s.fs < 0.25), tr = b.findIndex((s) => s.fs < -0.3);
    tS(type, f2(creep), f1((Math.max(...ys) - Math.min(...ys)) * 1000), f2((tr - ts) * H), f0(-Math.min(...b.map((s) => s.fs)) * 3.6), f2(back));
  }
  keysUp();
}
if (!g.node) { P.vehicle = null; v.driver = null; }
return tables.map((t) => { const w = t.rows[0].map((_, i) => Math.max(...t.rows.map((r) => (r[i] || '').length))); return t.title + '\n' + t.rows.map((r) => r.map((c, i) => (i ? c.padStart(w[i]) : c.padEnd(w[i]))).join(' | ')).join('\n'); }).join('\n\n');
