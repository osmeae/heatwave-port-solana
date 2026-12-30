// The town changes its mood: about every 25 minutes of play something happens to all of it for a few minutes, and the rules are different while it lasts.
//   dark    a power cut: only headlights are left, the shops stand open and their tills lie in the doorways; for small things nobody comes
//   strike  the police stay at home: no stars under three; the streets do what they like
//   gold    an old lady hides golden cases all over the town, everything pays double, and other people are looking as well
//   storm   wind, rain, lightning that hits cars and trees, parasols that fly down the street
// One at a time, told by a sound and one line on the radio. HWX.moods.start('dark') begins one (tests). Never in a job, never in the first ten minutes.
import * as THREE from 'three';
import { HWX } from '../../core/hooks.js';
import { law, shot, voice, say, style, star, Drone, smoke, glow, ground, seesIt, pick, rnd, between, hyp, away, me, myCar, onFoot, lean, G, K, V, TAU } from './stage.js';

const RADIO = 'Radio Solana', FIRST = [600, 1000], GAP = [1200, 1800], _p = new V(), _v = new V(), _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _s = new V();
const M = (HWX.moods = { now: null, cut: 0, wait: between(...FIRST), t: 0, len: 0, last: '', n: {}, start, stop });
const wait = (sec, f) => (M.later ||= []).push({ t: sec, f });

// ---------- a place with money in it: a bag with a mark, taken by walking or driving through ----------
const BAGS = []; const bag = (x, z, o) => { const b = { ...o, x, z, pk: K().pickup(x, z, o.kind || 'bag'), blip: { x, z, col: o.col || '#8dff9a', ic: '$' } }; if (o.mark) HWX.life.bl.add(b.blip); BAGS.push(b); return b; }, unbag = (b) => { K().dropPick(null, b.pk); HWX.life.bl.delete(b.blip); BAGS.splice(BAGS.indexOf(b), 1); };
const doors = (r0, r1) => { const p = me(); return (G().world.P.doors || []).filter((d) => { if (d.name || d.x < -735) return false; const l = hyp(d.x - p.x, d.z - p.z); return l > r0 && l < r1; }); };

let hush = false; const tell = (...a) => { if (!hush) voice(...a); }; // a job takes the town back without words
const MOODS = {
  dark: {
    len: [210, 270], ok: () => { const h = G().sky.hour; return h >= 20.2 || h < 3.2; },
    begin() {
      this.step = 0; this.tills = 0; const p = me(), a = rnd() * TAU, x = p.x + Math.sin(a) * 160, z = p.z + Math.cos(a) * 160; shot('boom_far', { x, y: 5, z }, 0.9, { ref: 80, far: 900 }); for (let i = 0; i < 3; i++) wait(i * 0.45, () => { G().fx.flash(_p.set(x, 12, z), 0x9fd0ff, 5000, 0.25, 260); shot('breaker', { x, y: 4, z }, 0.7, { ref: 50, far: 700 }); });
      for (const [t, v] of [[0.25, 0.7], [0.4, 0.1], [0.75, 0.9], [0.95, 0.35], [1.25, 1]]) wait(t, () => { M.cut = v; }); wait(3.2, () => voice(RADIO, 'The power is gone. All of it. Lock your... oh.', 6)); wait(5, () => { shot('far_siren', { x: p.x - 140, y: 2, z: p.z + 90 }, 0.5, { ref: 90, far: 900 }); }); law.least = 2;
    },
    tick(dt) { G().sky.cut = M.cut; for (const b of BAGS) if (b.till) { if (b.pk && b.pk.b && b.pk.b.visible) b.pk.b.visible = false; /* the usual beam is a lamp post in this darkness */ if (away(b) < 60 && rnd() < dt * 5) glow(_p.set(b.x + (rnd() - 0.5) * 0.5, 0.25 + rnd() * 0.4, b.z + (rnd() - 0.5) * 0.5), _v.set(0, 0.35, 0), 0.8, 0.09, -0.05, [1.2, 3.4, 1.6, 1], [0.3, 1, 0.4, 0], 1); } if ((this.t = (this.t || 0) - dt) > 0) return; this.t = 1.2; const n = BAGS.length, foot = onFoot(); if (n < (lean() ? 3 : 6)) { const D = doors(foot ? 16 : 40, foot ? 75 : 130).filter((d) => !BAGS.some((b) => hyp(b.x - d.x, b.z - d.z) < 14) && !seesIt(d.x + d.nx, d.z + d.nz, 0.6, 60)); if (D.length) { const d = pick(D); bag(d.x + d.nx * 1.5, d.z + d.nz * 1.5, { cash: between(120, 420), label: 'A till', kind: 'wallet', mark: 1, till: 1 }); } } if (rnd() < 0.1) { const p = me(); shot(pick(['far_siren', 'glass', 'far_bark', 'glass']), { x: p.x + between(-70, 70), y: 1, z: p.z + between(-70, 70) }, 0.4, { ref: 30, far: 400 }); } },
    take() { this.tills++; if (this.tills === 1) say('The tills are open tonight.', 3); if (rnd() < 0.3) { shot('ui_warn', null, 0.1, { bus: 'ui' }); if (this.tills > 3) star(2); } if (this.tills === 8) style(300, 'Night shift');},
    end() { law.least = 0; for (const [t, v] of [[0, 0.3], [0.2, 1], [0.5, 0.2], [0.65, 0.8], [1, 0]]) wait(t, () => { M.cut = v; G().sky.cut = v; }); shot('breaker', null, 0.12, { bus: 'ui' }); if (!hush) wait(1.6, () => tell(RADIO, 'And there is light. Nobody touched anything, I am sure.', 5)); },
  },
  strike: {
    len: [230, 260], ok: () => G().police.wanted < 3,
    begin() { law.least = 3; law.stopped = 0; this.said = 0; this.t = 6; K().ping(); voice(RADIO, 'The police are on strike. Please commit your crimes politely.', 6); if (G().police.wanted) wait(1.5, () => G().police.escape()); },
    tick(dt) {
      if (law.stopped >= 5 && !this.said) { this.said = 1; voice(RADIO, pick(['Emergency line: you are number two hundred and nine.', 'Callers, please: we also only play music.']), 5); } if ((this.t -= dt) > 0) return; this.t = 7 + rnd() * 9; const g = G(), p = me(), r = rnd();
      if (r < 0.45) { const L = g.peds.list.filter((q) => q.role === 'civ' && q.alive && !q.brain && !q.onRemove && !q.onRoad && q.state === 'walk' && hyp(q.pos.x - p.x, q.pos.z - p.z) < 45); if (L.length > 1) { const a = L[(rnd() * L.length) | 0], b = L.filter((q) => q !== a).sort((c, d) => c.pos.distanceTo(a.pos) - d.pos.distanceTo(a.pos))[0]; if (b && b.pos.distanceTo(a.pos) < 16) brawl(a, b); } }
      else if (r < 0.75) { const v = g.vehicles.list.filter((q) => !q.stowed && q.parked && !q.army && q !== g.player.lastCar && !q.dead && away(q.pos) > 26 && away(q.pos) < 95)[0]; if (v) { v.makeDynamic(); v.body.wakeUp(); v.health = 95; shot('glass', v.pos, 0.5); } } else shot(pick(['gun_pistol', 'gun_smg', 'glass']), { x: p.x + between(-90, 90), y: 2, z: p.z + between(-90, 90) }, 0.5, { ref: 40, far: 500 });
    },
    end() { law.least = 0; tell(RADIO, law.stopped > 12 ? 'The strike is over. They kept a list. You are on it. Twice.' : 'The strike is over. Welcome back, officers.', 6); if (law.stopped > 25) { style(400, 'Made the most of it'); wait(7, () => star(1)); } },
  },
  gold: {
    len: [220, 260], ok: () => true, N: 6,
    begin() { HWX.life.pay = 2; this.found = 0; this.lost = 0; this.t = 38; K().ping(); shot('ui_pass', null, 0.16, { bus: 'ui' }); voice('Madame Oro', 'I hid six golden cases. Find them, darlings. Everything pays double.', 7); const D = doors(60, 620).sort(() => rnd() - 0.5), S = []; for (const d of D) { if (S.length >= this.N) break; if (S.some((q) => hyp(q.x - d.x, q.z - d.z) < 110)) continue; S.push(d); bag(d.x + d.nx * 2.2, d.z + d.nz * 2.2, { cash: 1500 / HWX.life.pay, label: 'Golden case', gold: 1, mark: 1, col: '#ffd23d' }); } },
    // somebody else is faster, now and then
    tick(dt) { for (const b of BAGS) if (b.gold && away(b) < 70 && rnd() < dt * 7) glow(_p.set(b.x + (rnd() - 0.5), 0.5 + rnd() * 1.6, b.z + (rnd() - 0.5)), _v.set(0, 0.5, 0), 0.9, 0.16, -0.1, [5, 3.8, 1, 1], [2, 1.2, 0.2, 0], 1); if ((this.t -= dt) > 0) return; this.t = 30 + rnd() * 18; const far = BAGS.filter((b) => b.gold && away(b) > 130 && !seesIt(b.x, b.z)); if (far.length && this.lost < 3) { this.lost++; unbag(pick(far)); voice(pick(['Dee', 'Rico Fuentes', 'Somebody’s grandmother']), pick(['Found one! Too slow!', 'Mine! And it is HEAVY!', 'One case less for you!']), 3.5); } if (!BAGS.some((b) => b.gold)) M.t = Math.min(M.t, 4); },
    take() { this.found++; style(150, 'Golden case'); shot('ui_streak', null, 0.12, { bus: 'ui', rate: 1 + this.found * 0.12 }); if (this.found === 4) { G().hud.big('GOLD FINGERS', 'Four cases. The old lady is impressed.', true); K().award(1000, 8, 0, 'Madame Oro’s bonus'); } },
    end() { HWX.life.pay = 1; tell('Madame Oro', this.found ? pick(['That was fun. My doctor says once a month.', 'I will miss that money. No, I will not.']) : 'Nobody? My cats are better at this.', 5); },
  },
  storm: {
    len: [190, 240], ok: () => !!HWX.rain && G().engine.qualityName !== 'low' && !G().engine.q.hwPh,
    begin() { HWX.rain.now(230); this.hit = 0; this.bolt = 24; this.a = rnd() * TAU; this.k = 0; K().ping(); voice(RADIO, 'Storm warning. If you see a parasol, duck.', 6); (this.wind ||= new Drone('wind', { ref: 60, far: 400 })); this.L = Array.from({ length: 16 }, () => ({ t: -rnd() * 10 })); },
    tick(dt) {
      this.k = Math.min(1, this.k + dt / 16); const g = G(), c = g.engine.camera.position, wx = Math.sin(this.a), wz = Math.cos(this.a), gust = 0.65 + 0.35 * Math.sin(M.t * 0.9) * Math.sin(M.t * 0.37); this.wind.at({ x: c.x - wx * 12, y: c.y + 4, z: c.z - wz * 12 }, 0.75 * this.k * gust, 0.8 + 0.35 * gust); this.fly(dt, wx, wz, gust, c);
      for (let i = rnd(); i < dt * 26 * this.k; i++) { const a = rnd() * TAU, r = 6 + rnd() * 26; smoke(_p.set(c.x + Math.sin(a) * r, 0.3 + rnd() * 2, c.z + Math.cos(a) * r), _v.set(wx * 13 * gust, 0.6, wz * 13 * gust), 0.9, 0.05 + rnd() * 0.05, 0, [0.3, 0.36, 0.18, 0.9], [0.3, 0.3, 0.2, 0.4], 0.2, 0.6); }
      if (this.k > 0.7 && (this.bolt -= dt) <= 0) { this.bolt = 9 + rnd() * 13; this.strike(); } const v = myCar(); if (v && !v.kinematic && Math.abs(v.speed) > 14) v.body.applyImpulse({ x: wx * v.T.mass * 1.5 * gust * dt, y: 0, z: wz * v.T.mass * 1.5 * gust * dt }, true);
    },
    // a flash, a crooked line from the clouds, thunder after it; a parked car now and then
    strike() {
      const g = G(), p = me(), cars = g.vehicles.list.filter((v) => !v.stowed && !v.dead && !v.army && v !== g.player.vehicle && v !== g.player.lastCar && !v.mission && away(v.pos) > 32 && away(v.pos) < 120), v = this.hit < 3 && rnd() < 0.5 ? cars[(rnd() * cars.length) | 0] : null, a = rnd() * TAU, r = between(70, 260), x = v ? v.pos.x : p.x + Math.sin(a) * r, z = v ? v.pos.z : p.z + Math.cos(a) * r, d = hyp(x - p.x, z - p.z); let bx = x, bz = z; for (let y = 0; y < 150; y += 5) { bx += (rnd() - 0.5) * 7; bz += (rnd() - 0.5) * 7; for (let j = 0; j < 3; j++) glow(_p.set(bx, y + j * 1.7, bz), _v.set(0, 0, 0), 0.16 + rnd() * 0.12, 2.2 + d * 0.012, -1, [7, 8, 12, 1], [3, 3, 6, 0], 0); }
      g.fx.flash(_p.set(x, 24, z), 0xcfe0ff, 26000, 0.22, 420); g.audio.mix && shot('thunder', { x: p.x + (x - p.x) * 0.25, y: 30, z: p.z + (z - p.z) * 0.25 }, 1, { ref: 120, far: 1200, wait: d / 343, gap: 0 }); if (v) { this.hit++; v.lastShooter = null; if (v.kinematic) v.makeDynamic(); v.explode(); if (d < 90 && !this.told) { this.told = 1; voice(RADIO, 'And do not park under trees. Or next to them. Or at all.', 5); } }
    },
    // parasols come down the street, turning over and over
    fly(dt, wx, wz, gust, c) {
      const im = (this.im ||= umbrellas()); if (!im.parent) K().scene().add(im); let i = 0; for (const u of this.L) { if (u.t < 0) { u.t += dt * this.k; if (u.t >= 0) { const s = (rnd() - 0.5) * 60, b = 45 + rnd() * 25; u.x = c.x - wx * b + wz * s; u.z = c.z - wz * b - wx * s; u.y = 0.8 + rnd() * 5; u.vy = 1; u.r = rnd() * TAU; u.s = 0.8 + rnd() * 0.5; u.w = 3 + rnd() * 5; u.t = 0.01; if (seesIt(u.x, u.z, 1, 50)) u.t = -1; } continue; }
        u.t += dt; const v = (9 + 5 * u.s) * gust; u.x += wx * v * dt; u.z += wz * v * dt; u.vy -= 5 * dt; u.y += u.vy * dt; const y = Math.max(0, ground(u.x, u.z, 2) || 0) + 0.7; if (u.y < y) { u.y = y; u.vy = 2 + rnd() * 3.4; shot('cloth', u, 0.12, { gap: 0.2 }); } u.r += u.w * dt; if (u.t > 14 || G().physics.ray(u.x, u.y + 0.4, u.z, wx, 0, wz, 0.6, 1)) { if (seesIt(u.x, u.z, 1, 60) && u.t < 14) { u.x -= wx * v * dt; u.z -= wz * v * dt; u.vy = 3 + rnd() * 2; u.x += wz * dt * 4; u.z -= wx * dt * 4; } else { u.t = -2 - rnd() * 6; continue; } } _q.setFromEuler(_e.set(u.r, Math.atan2(wx, wz), Math.sin(u.t * 2) * 0.5, 'YXZ')); im.setMatrixAt(i, _m.compose(_p.set(u.x, u.y, u.z), _q, _s.setScalar(u.s))); i++; }
      im.count = i; im.visible = i > 0; im.instanceMatrix.needsUpdate = true;
    },
    end() { HWX.rain.stop(); this.wind.stop(); if (this.im) { this.im.count = 0; this.im.visible = false; } tell(RADIO, 'The storm is over. If you miss a parasol: we have forty.', 5); },
  },
};
function umbrellas() { const k = new (K().MK)(); k.at(0, 0, 0); const cols = [0xe8447c, 0xf4f1ea]; for (let i = 0; i < 10; i++) { const a = (i / 10) * TAU, b = ((i + 1) / 10) * TAU, p = [0, 0.55, 0], q = [Math.sin(a) * 1.3, 0.05, Math.cos(a) * 1.3], r = [Math.sin(b) * 1.3, 0.05, Math.cos(b) * 1.3], m = (a + b) / 2; k.tri(p, q, r, [Math.sin(m) * 0.4, 0.9, Math.cos(m) * 0.4], cols[i % 2]); k.tri(p, q, r, [-Math.sin(m) * 0.4, -0.9, -Math.cos(m) * 0.4], i % 2 ? 0xc8c4bc : 0xb83464); } k.cyl(0, -1.1, 0, 0.03, 0.03, 1.65, 6, 0xd8d4cc); const m = new THREE.InstancedMesh(k.geo(k.s), K().vmat(), 16); m.frustumCulled = false; m.castShadow = true; m.count = 0; m.name = 'hwParasols'; return m; }
// two of the public have a disagreement: they square up, one swings, one goes down, both run in the end
function brawl(a, b) {
  const g = G(); let t = 0, hits = 0; const end = () => { for (const p of [a, b]) { p.brain = null; if (p.alive && p.state !== 'down') { p.c.stopGesture(0.2); p.role = 'civ'; p.flee((p === a ? b : a).pos, 6); } } }, br = (p, o) => (dt) => { if (p === a) t += dt; if (p.state === 'flee' || !o.alive || t > 14 || away(p.pos) > 80) return end(); const d = p.pos.distanceTo(o.pos); if (d > 1.05) return void p.steer(dt, o.pos.x, o.pos.z, 2.6, 8); p.speed = 0; p.heading = Math.atan2(o.pos.x - p.pos.x, o.pos.z - p.pos.z); p.c.playGesture('m_gestic_talk_angry_01', true, 0.2); if (p === a && t > 2.2 && (p.hT = (p.hT ?? 0.4) - dt) <= 0) { p.hT = 0.9 + rnd() * 0.7; const w = rnd() < 0.5 ? a : b, l = w === a ? b : a; w.c.punchT = 0.45; g.audio.play('punch', { pos: l.pos }); l.c.jolt(Math.sin(w.heading), Math.cos(w.heading), 3); if (++hits > 3) { l.knockDown(new V(Math.sin(w.heading) * 2.4, 1.4, Math.cos(w.heading) * 2.4)); l.brain = null; w.brain = null; w.c.stopGesture(0.2); w.flee(l.pos, 8); } } };
  a.brain = br(a, b); b.brain = br(b, a);
}

function start(k) { if (M.now) stop(); const D = MOODS[k]; if (!D) return false; M.now = k; M.t = 0; M.len = between(...D.len); M.t = M.len; M.n[k] = (M.n[k] || 0) + 1; M.last = k; D.begin(); return true; }
function stop() { const k = M.now; if (!k) return; M.now = null; for (const b of [...BAGS]) unbag(b); MOODS[k].end(); M.wait = between(...GAP); }
// takes everything back at once, without words (death does not end a mood, a job does)
const free = (g) => g.state === 'play' && !g.paused && !(g.missions && g.missions.active) && !(HWX.mis && (HWX.mis.act || HWX.mis.run)) && !(HWX.interiors && HWX.interiors.zone);
HWX.tick.push((g, dt) => {
  if (!(dt > 0) || g.state !== 'play' || !HWX.life || !HWX.life.kit) return; dt = Math.min(dt, 0.1); const L = M.later; if (L) for (let i = L.length - 1; i >= 0; i--) if ((L[i].t -= dt) <= 0) { const f = L[i].f; L.splice(i, 1); f(); }
  if (!M.now) { if (M.cut && !(L && L.length)) { M.cut = 0; g.sky.cut = 0; } if (!free(g)) return; if ((M.wait -= dt) > 0) return; M.wait = 20; if (g.police.wanted > 2 || HWX.life.ev || /dead|busted/.test(g.player.state)) return; const W = Object.keys(MOODS).filter((k) => k !== M.last && MOODS[k].ok()); if (W.length) { W.sort((a, b) => (M.n[a] || 0) - (M.n[b] || 0) + (rnd() - 0.5) * 0.8); start(W[0]); } return; }
  if (!free(g) && ((g.missions && g.missions.active) || (HWX.mis && (HWX.mis.act || HWX.mis.run)))) { hush = true; try { stop(); } finally { hush = false; } return; } const D = MOODS[M.now]; if ((M.t -= dt) <= 0) return void stop(); D.tick(dt);
  for (let i = BAGS.length - 1; i >= 0; i--) { const b = BAGS[i]; if (away(b) > (b.gold ? 1e9 : 190)) { unbag(b); continue; } if (away(b) < 60 && K().pickTick(b.pk, dt)) { g.audio.play('pickup', {}); K().award(Math.round(b.cash), b.gold ? 3 : 0, b.till ? 1 : 0, b.label); unbag(b); if (D.take) D.take(b); } }
});
