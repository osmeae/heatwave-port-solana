// Everybody one sees stays. Far away people are cheap (one instanced mesh, features/crowd.js), near the player they are full persons (game/peds.js), and there is only
// room for so many of those. This module hands them over one to one, at the same place, in the same clothes, in the middle of the same step:
//   raise(a)     a cheap person becomes a full one        lower(p)   a full one becomes a cheap one
//   balance(dt)  the nearest ones are the full ones; when all places are taken, somebody far away gives up his. Whoever finds no place stays what he is.
//   react(dt)    cheap people near by jump out of the way of cars, do not stand inside each other, and keep their feet on the sand
//   ray(), blast()   whoever is hit by a bullet, an explosion or a car gets a full body in that moment. In the way of a car (a.hot): first in the queue
import * as THREE from 'three';
import { HWX } from '../core/hooks.js';
import { beachHeight } from '../world/citymesh.js';
import { clamp } from '../core/utils.js';

const V = THREE.Vector3, WAY = ['b', 'o', 'ci', 'dir', 'lx', 'ldir', 'sd', 'cr', 'crGo'];

// X: what crowd.js lends: C (its state), setAgent, freeAgent, scare
export function makeSwap(X) {
  const { C, setAgent, freeAgent } = X, ahead = new V(), side = { x: 0, z: 0 }, fast = [], S = { t: 0, slice: 0, real: 0 };
  // somebody of the ordinary public: not in a job, a street event or an arrest
  const plain = (p) => p.role === 'civ' && p.alive && !p.brain && !p.act && !p.onRemove && !p.onDeath && p.state !== 'down' && !p.bolt && (!p.ring || p.state === 'cross' || p.onRoad || HWX.g.peds.runner.on(p)); // (in a garden or on a square he has to find his way back himself: a cheap one walks straight to the next corner)
  const follows = (p) => (p.hw && p.hw.k === 'f' && p.hw.L.alive ? p.hw.L : null);

  // ---------------- cheap -> full ----------------
  // `at once`: the person walks on in the same step instead of beginning to walk
  function going(p, a) {
    const c = p.c, v = a.v || 0, still = v < 0.2 || (p.state === 'idle' && !a.mode); c.root.position.copy(p.pos); c.at.copy(p.pos); c.speed = v; if (still) return;
    c.vx = Math.sin(a.h) * v; c.vz = Math.cos(a.h) * v; c.moveSpeed = v; c.going = true; c.gait = c.gw = 1; c.startT = 9; c.phase = a.ph % 1; c.dph = 1;
  }
  function stand(K, p, a) {
    const t = Math.max(1, a.st), k = a.mode === 3 ? 'phone' : a.chat ? 'talk' : null; p.state = 'idle'; p.idleT = t; p.speed = a.v || 0; if (p.seg) { p.hw.st = t; p.idleT = 99; }
    if (k === 'phone') p.c.playGesture(p.c.g === 'f' ? 'f_cell_phone_talk_01' : 'm_cell_phone_talk_02', true, 0.01); else if (k) { K.makeIdle(p, t, 'talk'); if (p.seg) p.idleT = 99; }
  }
  // puts a full person where the cheap one is right now, doing the same
  function become(K, p, a) {
    p.pos.set(a.x, a.y, a.z); p.y = a.y; p.heading = a.h; p.speed = a.v || 0; p.want = a.v0 || a.vw; p.acc = 0; if (a.lk && a.tn === p.c.T.name) p.c.dress(a.lk);
    if (a.k === 0) p.ring = { b: a.b, o: a.o, ci: a.ci, dir: a.dir }; else if (a.k === 1) p.line = { x: a.lx, dir: a.ldir, beach: !!a.beach }; else { p.seg = { k: 'seg', ax: a.ax, az: a.az, bx: a.bx, bz: a.bz, sd: a.sd, y: a.y }; p.hw = p.seg; }
    if (a.cr) { p.cross = a.cr; p.state = a.crGo ? 'cross' : 'wait'; p.onRoad = !!a.crGo; p.crossY = a.crGo ? a.y : undefined; } else if (a.fl > 0) { p.state = 'flee'; p.fleeT = a.fl; p.fleeFrom = new V(a.fx, 0, a.fz); } else if (a.st > 0) stand(K, p, a);
    if (a.umb) { p.umb = a.umb; p.rainD = a.rainD; }
    if (a.jump > 0) { p.aside = { t: a.jump, x: a.jx, z: a.jz }; }
    if (a.wa > C.T && a.ws && HWX.acts) { p.want0 = { x: a.ws.x, y: 0, z: a.ws.z }; p.ht = p.t + 12; p.hv = a.hv; }
    if (C.zoom < 0.7) p.keep = C.T + 2; going(p, a);
  }
  function one(K, a) {
    const gen = a.gen, names = a.tn ? [a.tn] : C.vr[a.vi].f ? K.civF : K.civM; a.pend = 1; let gone = false;
    return K.spawnPed(names, (p) => { gone = a.gen !== gen || !a.on; become(K, p, a); if (!gone) { a.on = a.pend = 0; a.lead = null; } }, a).then((p) => {
      if (gone) { K.removePed(p); return null; } p.c.heading = p.heading; try { p.c.update(0); } catch { /* the first real update makes the pose */ } if (p.want0) { if (p.state === 'walk') HWX.acts.start(p, 'watch', { at: p.want0, sec: 2 + Math.random() * 2 }); p.want0 = null; } return p; // (posed before he is drawn for the first time)
    }).catch((e) => { if (a.gen === gen) { a.pend = 0; a.no = C.T + 4; } console.warn('[crowd] nobody came', e); return null; });
  }
  // the whole group that `a` belongs to; returns how many
  function raise(K, a) {
    if (a.pend) return 0; if (a.lead && a.lead.on && !a.lead.pend) a = a.lead; const F = []; if (a.led) for (const f of C.ag) if (f.on && !f.pend && f.lead === a) { for (const w of WAY) f[w] = a[w]; F.push(f); }
    const how = F.map((f) => [f.side, f.back]); C.st.promo++; C.st.raised = (C.st.raised || 0) + 1 + F.length;
    Promise.all([one(K, a), ...F.map((f) => one(K, f))]).then(([L, ...R]) => { if (!L || !L.alive) return; R.forEach((p, i) => { if (p && p.alive && p.state !== 'flee') p.hw = { k: 'f', L, s: how[i][0], bk: how[i][1], j: i ? 1 : 0, rt: 2 }; }); });
    return 1 + F.length;
  }

  // ---------------- full -> cheap ----------------
  function copy(K, p, a) {
    const h = p.hw, seg = p.seg; if (!p.ring && !p.line && !seg) K.assignNearestRing(p); const spec = { x: p.pos.x, y: p.pos.y, z: p.pos.z }, f = p.c.g === 'f', name = p.c.T.name;
    if (p.ring) Object.assign(spec, { k: 0, b: p.ring.b, o: p.ring.o, ci: p.ring.ci, dir: p.ring.dir, d: p.ring.b.district }); else if (p.line) Object.assign(spec, { k: 1, lx: p.line.x, ldir: p.line.dir, beach: p.line.beach ? 1 : 0, d: p.line.beach ? 'beach' : 'deco' }); else if (seg) Object.assign(spec, { k: 2, ax: seg.ax, az: seg.az, bx: seg.bx, bz: seg.bz, sd: seg.sd, d: 'air' }); else return false;
    let vi = C.vr.findIndex((v) => v.B.name === name); if (vi < 0) vi = C.vr.findIndex((v) => v.f === f); if (vi < 0) vi = 0; setAgent(a, spec, vi, { tn: name, lk: p.c.outfit }); // (no new clothes)
    a.umb = p.umb || 0; a.rainD = p.rainD; a.rainG = a.gen;
    a.h = p.heading; a.v = p.speed; a.ph = p.c.phase || 0; a.v0 = a.vw = clamp(p.want || 1.3, 0.9, 3.4); a.m0 = a.mode = a.v0 > 2.2 ? 1 : 0; a.dd = a.cl = 0;
    if (p.state === 'flee') { a.fl = Math.max(1, p.fleeT || 5); a.mode = 1; a.vw = 4.4; a.fx = p.fleeFrom ? p.fleeFrom.x : a.x; a.fz = p.fleeFrom ? p.fleeFrom.z : a.z; }
    else if ((p.state === 'wait' || p.state === 'cross') && p.cross && p.ring) { a.cr = p.cross; a.crGo = p.state === 'cross' ? 1 : 0; }
    else if (p.state === 'idle' || (h && h.k === 'shop')) { const g = p.c.gesture, t = h && h.k === 'seg' ? h.st : h && h.t ? h.t : p.idleT; a.st = t > 0 && t < 90 ? t : 8 + Math.random() * 20; a.mode = g && /phone/.test(g.name) ? 3 : 2; a.chat = g && /talk|gestic/.test(g.name) && a.mode === 2 ? 1 : 0; }
    return true;
  }
  // p and everybody who walks with him; false = no room, or he cannot be cheap right now (lying down, on fire …)
  function lower(K, p) {
    const L = follows(p) || p, all = [L]; for (const q of K.list) if (q !== L && follows(q) === L) all.push(q); for (const q of all) if (!plain(q)) return 0; const A = [];
    for (const q of all) { const a = freeAgent(); if (!a) { for (const b of A) b.on = 0; return 0; } a.on = 1; a.lead = null; a.gen = (a.gen || 0) + 1; a.dd = 0; a.out = 0; A.push(a); if (!copy(K, q, a)) { for (const b of A) b.on = 0; return 0; } }
    for (let i = 1; i < all.length; i++) { const f = A[i], h = all[i].hw; for (const w of WAY) f[w] = A[0][w]; f.k = A[0].k; f.beach = A[0].beach; f.lead = A[0]; f.lg = A[0].gen; f.side = h.s; f.back = h.bk; f.st = 0; A[0].led = 1; }
    for (const q of all) K.removePed(q); C.st.demo += all.length; return all.length;
  }

  // ---------------- who is a full person? ----------------
  // how far somebody counts as being: from the player and from where he will be in a moment; behind the camera counts less
  const rate = (x, y, z, pp, out) => { const dy = y - pp.y, d = Math.min(Math.hypot(x - pp.x, dy, z - pp.z), Math.hypot(x - ahead.x, dy, z - ahead.z)); return out ? d * 1.5 + 12 : d * C.zoom; };
  const away = (p) => { const cp = HWX.g.engine.camera.position, d = Math.hypot(p.pos.x - cp.x, p.pos.y + 1 - cp.y, p.pos.z - cp.z); return d > 6 && ((p.pos.x - cp.x) * C.cd.x + (p.pos.y + 1 - cp.y) * C.cd.y + (p.pos.z - cp.z) * C.cd.z) / d < C.cone; };
  function worst(K, pp) { let w = null, wd = -1; for (const p of K.list) { if (!plain(p) || p.keep > C.T || follows(p)) continue; const d = rate(p.pos.x, p.pos.y, p.pos.z, pp, away(p)); if (d > wd) { wd = d; w = p; } } S.wd = wd; return w; }
  function balance(K, dt) {
    const g = K.g, pp = g.player.renderPos; ahead.set(pp.x + C.vx * 0.9, pp.y, pp.z + C.vz * 0.9); let real = K.spawning; for (const p of K.list) if (p.role === 'civ' && p.alive) real++; S.real = real;
    if (real > C.nCap && (S.lt = (S.lt || 0) - dt) <= 0) { S.lt = 0.1; const w = worst(K, pp); if (w) real -= lower(K, w); } // the tuner has taken places away
    S.sw = Math.min(3, (S.sw || 0) + dt * (C.ps > 8 ? 12 : 6)); // exchanges cost a new person each: so many a second
    for (let k = 0; k < (C.ph ? 1 : 2); k++) { // (a new person takes about a millisecond)
      let a = null, best = C.dIn; for (const q of C.ag) { if (!q.on || q.pend || q.no > C.T || (q.dd * C.zoom > C.dIn + 30 && !(q.hot > C.T))) continue; const d = q.hot > C.T ? 0 : rate(q.x, q.y, q.z, pp, q.out); if (d < best) { best = d; a = q; } }
      if (!a) break; const n = 1 + (a.led || a.lead ? 2 : 0);
      if (real + n > C.nCap) { if (S.sw < 1 || best > 42) break; const w = worst(K, pp); if (!w || (best > 0 && S.wd < best * 1.15 + 7)) break; const f = lower(K, w); if (!f) break; real -= f; S.sw--; if (real + 1 > C.nCap) continue; }
      real += raise(K, a);
    }
  }

  // ---------------- what cheap people notice ----------------
  function react(g, dt) {
    const pp = g.player.renderPos, A = C.ag, N = 6; fast.length = 0; for (const m of g.peds.mov) if (m.s > 5 && Math.abs(m.x - pp.x) < 110 && Math.abs(m.z - pp.z) < 110) fast.push(m.x, m.z, m.vx / m.s, m.vz / m.s, m.s, m.y, m.v.T.L / 2, m.v.T.W / 2);
    S.slice = (S.slice + 1) % N; const h = dt * N;
    for (let i = S.slice; i < A.length; i += N) {
      const a = A[i]; if (!a.on || a.cl > 120) continue; if (a.k === 1 && a.beach) a.y = beachHeight(a.x, a.z); // (the sand rises and falls along the way)
      if (a.dd > 95) continue; if (a.k === 0 && !a.cr && !a.lead) a.y = g.peds.kerbY(a.x, a.z, a.b);
      for (let j = 0; j < fast.length; j += 8) {
        const dx = a.x - fast[j], dz = a.z - fast[j + 1]; if (dx * dx + dz * dz > 900 || Math.abs(a.y - fast[j + 5]) > 3) continue; // (3: a bridge above him, a plane)
        const ux = fast[j + 2], uz = fast[j + 3], s = fast[j + 4], along = dx * ux + dz * uz; if (along < -2 || along > 6 + s * 0.55) continue; const lat = dx * uz - dz * ux, wide = fast[j + 7]; if (Math.abs(lat) > wide + 1.35) continue;
        if (Math.abs(lat) < wide + 0.3 && along < fast[j + 6] + s * h + 0.3 && now(g.peds, a)) break; // too late to jump: he needs a body, the car hits him
        a.hot = C.T + 0.8; if (a.cr && !a.crGo) a.cr = null; if (a.jump > 0) break; const k = lat < 0 ? -1 : 1; a.jump = 0.45; a.jx = uz * k * 4.2; a.jz = -ux * k * 4.2; X.scare(a, fast[j], fast[j + 1], 5 + Math.random() * 4); break;
      }
      if (a.dd < 95 && !(a.st > 0) && !a.lead && !(a.wa > C.T) && a.v > 0.2 && HWX.props && HWX.props.ready) { const o = HWX.props.around(a.x, a.z, a.y, Math.sin(a.h), Math.cos(a.h), a.v, side); a.sx = o.x; a.sz = o.z; } else a.sx = a.sz = 0; // round lamps, bins and benches: they used to walk through them
      if (a.lead && a.cl < 45 && !a.out && a.v > 0.3 && (a.pq = (a.pq || 0) + 1) % 3 === 0 && (post(g, a.x, a.y, a.z, a.h, a.v) || beside(a.lead.x, a.lead.z, a.y, a.lead.h, a.side, a.back, a.v))) a.tuck = C.T + 1.3; // a post in his way: he drops back behind his friend for a moment
      if (a.cl < 38 && !a.jump) { apart(g, a, h); inside(a); }
    }
  }
  // the posts that hold awnings and galleries stand 3 m from the kerb, just where the second one of a couple walks
  const post = (g, x, y, z, h, v) => !!g.physics.ray(x, y + 0.9, z, Math.sin(h), 0, Math.cos(h), 0.7 + v * 0.6, 1);
  // the same for a bench or a planter: is his place beside the friend at (x, z) taken, now or in a moment?
  const beside = (x, z, y, h, side, back, v) => { const P = HWX.props; if (!P || !P.ready) return false; const fx = Math.sin(h), fz = Math.cos(h), X = x + fz * side - fx * back, Z = z - fx * side - fz * back; for (let k = 0; k < 3; k++) { const m = k * (0.45 + v * 0.3); if (P.blocked(X + fx * m, Z + fz * m, 0.28, y)) return true; } return false; };
  // not into the houses behind the pavement, whoever pushes
  const inside = (a) => { if (a.k !== 0 || (a.cr && a.crGo)) return; const b = a.b, m = 3.5; if (a.x > b.x0 + m && a.x < b.x1 - m && a.z > b.z0 + m && a.z < b.z1 - m) { const l = a.x - b.x0, r = b.x1 - a.x, n = a.z - b.z0, s = b.z1 - a.z, k = Math.min(l, r, n, s); if (k === l) a.x = b.x0 + m; else if (k === r) a.x = b.x1 - m; else if (k === n) a.z = b.z0 + m; else a.z = b.z1 - m; } };
  // nobody stands inside somebody else (friends side by side are 0.6 m apart on purpose)
  function apart(g, a, h) {
    const push = (x, z, r) => { const dx = a.x - x, dz = a.z - z, d2 = dx * dx + dz * dz; if (d2 >= r * r || d2 < 1e-6) return; const d = Math.sqrt(d2), m = Math.min((r - d) * 0.6, h * 1.1); a.x += (dx / d + Math.cos(a.h) * 0.4) * m; a.z += (dz / d - Math.sin(a.h) * 0.4) * m; };
    for (const b of C.ag) if (b.on && b !== a && Math.abs(b.x - a.x) < 0.5 && Math.abs(b.z - a.z) < 0.5) push(b.x, b.z, 0.5); for (const p of g.peds.list) if (p.alive && Math.abs(p.pos.x - a.x) < 0.55 && Math.abs(p.pos.z - a.z) < 0.55) push(p.pos.x, p.pos.z, 0.55);
    const q = g.player.state === 'foot' && g.player.renderPos; if (q && Math.abs(q.y - a.y) < 1.2) push(q.x, q.z, 0.7);
  }
  // ---------------- hit: at once, without waiting for the next picture ----------------
  function now(K, a) {
    const p = K.spawnNow(a.tn || (C.vr[a.vi].f ? K.civF : K.civM)[0], (q) => become(K, q, a)); if (!p) return null;
    a.gen++; a.on = a.pend = 0; a.lead = null; p.c.heading = p.heading; try { p.c.update(0); } catch { /* the first real update makes the pose */ } C.st.now = (C.st.now || 0) + 1; return p;
  }
  // Bullets, crosshairs and the guns of aircraft all ask weapons.rayPeds who is in the line: a cheap person there gets a body and is hit like everybody else
  const _q = new V();
  function ray(W, K, o, d, far, hit) {
    let a = null, t = hit ? hit.t : far; for (const q of C.ag) { if (!q.on) continue; const x = q.x - o.x, y = q.y + 0.95 - o.y, z = q.z - o.z, l = x * d.x + y * d.y + z * d.z; if (l < 0 || l > t + 1 || x * x + y * y + z * z - l * l > 1.3) continue; const h = W.rayPerson(o, d, _q.set(q.x, q.y, q.z), null); if (h !== null && h < t) { t = h; a = q; } }
    const p = a ? now(K, a) : hit && hit.ped; if (p && t > 40 && p.role === 'civ') p.keep = C.T + 2; return a && p ? { ped: p, t } : hit; // (keep: he does not become cheap again while somebody aims at him from far away)
  }
  // an explosion among cheap people
  function blast(K, pos, R) {
    let n = 0; for (const a of C.ag) { if (!a.on || n > 9) continue; const d = Math.hypot(a.x - pos.x, a.y + 0.9 - pos.y, a.z - pos.z); if (d >= R) continue; const k = 1 - d / R, dir = new V(a.x - pos.x, 0, a.z - pos.z).normalize().multiplyScalar(12 * k), p = now(K, a); if (!p) continue; n++; dir.y = 7 * k; p.health -= 160 * k; if (p.health <= 0) p.die(null, null, dir); else p.knockDown(dir); }
  }
  function tick(g, dt) { react(g, dt); if ((S.t -= dt) <= 0) { S.t = 0.05; balance(g.peds, 0.05); } }
  return { raise, lower, balance, tick, blast, ray, away, plain, follows, inside, post, beside, S };
}
