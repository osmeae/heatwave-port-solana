// Solana Air 12: an airliner with a hundred and forty people on board, two raiders who shoot at it, and the only armed aircraft near is his. They take turns; whoever is shot at leaves the airliner alone and fights,
// so it helps to hit both. The third one comes last and wants to ram it. Saved, the captain waves with the wings; hit too often, he puts it down on the water.
import * as THREE from 'three';
import { HWX } from '../../core/hooks.js';
import { hwPh } from '../../core/vendor-hooks.js';
import { event, win, lost, radio, V, rnd, clamp, inJet, craft, mark, L } from './kit.js';
import { begin } from '../../game/airmoves.js';

const S = (HWX.airliner = { mesh: null }), _a = V(), _b = V(), SHOT = { role: 'cop', pos: V(), renderPos: V(), c: null };
const RAIDER = (n) => ({ name: ['Vulture', 'Jackal', 'Hammer'][n], rank: 'raider', hp: [75, 85, 130][n], miss: 10, rockets: 0, nerve: 0, gap: 112, quick: 0.8, easy: 1, flares: n < 2 ? 1 : 2, coat: [0.2, 0.2, 0.23], moves: { breaks: 3, barrel: 2, climb: 2, zigzag: 2, weave: 1 }, say: { hit: ['He is shooting back!', 'Where did that jet come from?', 'Nothing stops me!'].slice(n, n + 1), hunted: ['Get him off me!', 'Forget the airliner, help me!', ''].slice(n, n + 1), out: ['I am out! Out!', 'Bad idea. Bad idea!', 'Nooo!'].slice(n, n + 1) } });
// where it flies: a long bend over the bay and the town towards the airfield
const way = (E, t, o) => { const a = E.a0 + t * 0.0135 * E.dir; return o.set(E.cx + Math.sin(a) * 1050, 235 + 12 * Math.sin(t * 0.13), E.cz + Math.cos(a) * 1050); };
function hurt(E, n, at) { E.hp -= n; const g = HWX.g; HWX.gunfx.hit(at, _b.set(0, 1, 0), 'metal', 2.2); for (const [k, s] of [[70, 'They hit engine two! Please hurry!'], [45, 'We lose height! Get them off us!'], [20, 'One more hit and we go into the water!']]) if (E.hp <= k && E.said > k) { E.said = k; radio('Captain Adeyemi', s); } if (Math.random() < 0.3) g.audio.play('bullet_metal', { pos: at, vol: 1 }); }
function send(E, n) {
  const P = E.pos, F = HWX.fighters, side = n % 2 ? 1 : -1; _b.copy(E.vel).normalize(); _a.set(P.x + _b.z * 420 * side - _b.x * 500, P.y + 90, P.z - _b.x * 420 * side - _b.z * 500); const p = F.add(RAIDER(n), { squad: 'raid', pos: _a, dir: _b, speed: 140, move: 'weave', quiet: true, down: (q, his) => { E.live = E.live.filter((k) => k !== q); if (his) E.got++; E.next = 2.5; } }); if (!p) return false; p.bot.lead = attack; p.bot.E = E; p.bot.n = n; p.bot.wait = n * 2.5; p.bot.side = side; E.live.push(p); E.sent++; if (n === 2) radio('Hammer', 'No more shooting. I fly right into it!', 4); return true;
}
// round behind the airliner, in with guns firing, off to the side. When he is hit he leaves it alone for a while and fights for his life
function attack(p, B, K, dt) {
  const E = B.E, P = E.pos, v = E.vel; if (p.health < (B.seen ?? 100) - 4 && B.n < 2) { B.seen = p.health; B.scared = 9; B.lead = null; begin(p, 'breaks', K); return; }
  _a.copy(P).sub(p.pos); const d = _a.length(), k = _a.dot(B.dir) / d; B.st ||= 'round';
  if (B.n === 2) { _a.addScaledVector(v, clamp(d / (B.s + 1), 0, 3)); B.want.copy(_a).normalize(); B.v = d > 700 ? 170 : 112; B.rate = 0.7; mark('ram', p.pos, 'STOP HIM', '#ff5a4d'); if (d < 16) { hurt(E, 60, P); p.lastShooter = null; p.crash('shot'); } return; }
  if (B.st === 'round') { _b.copy(v).normalize(); _a.copy(P).addScaledVector(_b, -430); _a.x += _b.z * 130 * B.side; _a.z -= _b.x * 130 * B.side; _a.y += 40; _a.sub(p.pos); const l = _a.length(); _a.multiplyScalar(0.6); if (_a.length() > 90) _a.setLength(90); _a.add(v); B.v = clamp(_a.length(), 80, 200); B.want.copy(_a).normalize(); B.rate = 0.9; if (l < 170 && (B.wait -= dt) <= 0) B.st = 'in'; }
  else if (B.st === 'in') { B.want.copy(_a).addScaledVector(v, d / 700).normalize(); B.v = v.length() + 42; B.rate = 0.7; B.gunT -= dt; if (d < 420 && k > 0.985 && B.gunT <= 0) { B.n0 = (B.n0 || 0) + 1; B.gunT = B.n0 % 10 ? 0.08 : 0.9; const from = p.look.world(p.look.A.gun, V()), at = P.clone().add(_b.set((rnd() - 0.5) * 9, rnd() * 4, (rnd() - 0.5) * 16)), dir = at.clone().sub(from), l = dir.length(); dir.divideScalar(l); const hit = rnd() < 0.45; HWX.gunfx.bolt(from, dir, hit ? l : 900, { hue: 2, hit: hit ? () => { if (!E.dead) hurt(E, 1.05, at.addScaledVector(v, 0.3)); } : null }); if (B.n0 % 3 === 0) HWX.g.audio.play('gun_rifle', { pos: from, vol: 0.6 }); } if (d < 85 || k < 0.2) { B.st = 'off'; B.offT = 3.6; } }
  else { _b.copy(v).normalize(); B.want.set(_b.x + _b.z * 1.2 * B.side, 0.35, _b.z - _b.x * 1.2 * B.side).normalize(); B.v = 150; B.rate = 0.9; if ((B.offT -= dt) <= 0) { B.st = 'round'; B.wait = 1.5 + rnd() * 2; } }
}

event('airliner', {
  title: 'Solana Air 12', max: 175, col: '#ff5a4d', w: () => (inJet() && HWX.west && HWX.west.liners && HWX.west.liners[1] && (HWX.fighters.free() > 2 ? 5 : 0)),
  ask: () => ({ from: 'Captain Adeyemi', line: 'Solana Air 12. Two jets are shooting at us. 140 people on board. Please!', yes: 'Protect them' }),
  start(E) {
    const g = HWX.g, c = craft(), l = HWX.west.liners[1]; if (!S.mesh) { S.mesh = new THREE.Mesh(l.geo, l.mat); S.mesh.name = 'solana 12'; S.mesh.castShadow = true; S.mesh.rotation.order = 'YXZ'; g.engine.scene.add(S.mesh); } S.mesh.visible = true; E.hp = 100; E.said = 101; E.live = []; E.sent = 0; E.got = 0; E.next = 0; E.vel = V(); E.dir = rnd() < 0.5 ? 1 : -1; E.cx = -520; E.cz = 60; const y = Math.atan2(c.vel.x, c.vel.z); E.a0 = Math.atan2(c.pos.x + Math.sin(y) * 700 - E.cx, c.pos.z + Math.cos(y) * 700 - E.cz); E.pos = way(E, 0, V()); E.pos2 = V(); E.sink = 0; g.hud.big('SOLANA AIR 12', 'Keep the raiders off the airliner', false, 3); E.fly = 0;
  },
  tick(E, dt) {
    const g = HWX.g, m = S.mesh; E.fly += dt; way(E, E.fly + 0.1, E.pos2); way(E, E.fly, E.pos); E.vel.copy(E.pos2).sub(E.pos).multiplyScalar(10); if (E.sink) { E.sink += dt; E.pos.y = Math.max(3, E.pos.y - E.sink * E.sink * 0.9); } const p = E.pos, yaw = Math.atan2(E.vel.x, E.vel.z); m.position.copy(p); m.rotation.set(E.sink ? 0.08 : 0.01, yaw, -0.2 * E.dir + (E.wave ? Math.sin(E.wave * 3) * 0.35 : 0)); E.blip.x = p.x; E.blip.z = p.z;
    mark('liner', _a.copy(p).setY(p.y + 9), 'SOLANA 12', E.hp > 50 ? '#8df0a4' : E.hp > 25 ? '#ffb347' : '#ff5a4d', Math.max(0, E.hp / 100)); if (E.hp < 72) { E.sm = (E.sm || 0) - dt; if (E.sm <= 0) { E.sm = 0.05; _a.set(5.7, 1.6, 0).applyAxisAngle(_b.set(0, 1, 0), yaw).add(p); const k = 1 + p.distanceTo(g.engine.camera.position) / 160; g.fx.smoke.emit(_a, _b.copy(E.vel).multiplyScalar(0.2), 3, 0.9 * k, 3.4 * k, [0.1, 0.1, 0.1, 0.8], [0.35, 0.35, 0.35, 0], 0.6, -0.2); if (E.hp < 45) g.fx.add.emit(_a, _b.copy(E.vel).multiplyScalar(0.9), 0.15, 1.4 * k, 0, [9, 4, 1, 1], [3, 0.6, 0.1, 0], 0); } }
    if (E.wave) { E.wave += dt; if (E.wave > 4) win(E, 'EVERYBODY IS SAFE', E.hp > 65 ? '140 people, hardly a scratch' : 'Captain Adeyemi will need a new engine', 3500 + Math.round(E.hp) * 15, 8); return; }
    if (E.sink) { if (E.pos.y < 4 || E.sink > 13) { lost(E, 'They came down on the water. Everybody is alive.', 300); } return; } if (E.hp <= 0) { E.sink = 0.01; radio('Captain Adeyemi', 'We go down on the water. Brace, brace, brace!', 5); for (const q of E.live) if (q.bot) { q.bot.lead = null; q.bot.squad = 'gone'; begin(q, 'home', HWX.fighters.K); } return; }
    for (const q of E.live) if (q.bot && q.bot.scared && (q.bot.scared -= dt) <= 0) { q.bot.scared = 0; q.bot.lead = attack; q.bot.st = 'round'; q.bot.seen = q.health; } if (E.next > 0) E.next -= dt; const most = hwPh() ? 1 : 2; if (E.next <= 0 && E.live.length < most && (E.sent < 2 || (E.sent < 3 && !E.live.length))) { send(E, E.sent); E.next = 1.2; }
    if (E.sent > 2 && !E.live.length) { E.wave = 0.01; radio('Captain Adeyemi', 'They are gone! A hundred and forty people say thank you.', 5); }
  },
  clean(E) { if (S.mesh) S.mesh.visible = false; for (const q of E.live || []) if (q.bot) { q.bot.lead = null; q.bot.squad = 'gone'; begin(q, 'home', HWX.fighters.K); } }, 
});
void L;
