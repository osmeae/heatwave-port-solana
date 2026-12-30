// Lieutenant Rika Varga, "Magpie": the jet he steals from Fort Brava has her name on its side, and she wants it back. Three meetings, each comes by itself while he flies a Razorbill:
//   1  she pulls up beside him and asks for a duel. Beaten, she limps home, smoking
//   2  no question this time: she comes from behind, flies the avenues of the town, and at the end dares him to follow her under the long bridge
//   3  the last round, in her own red aircraft with all her tricks. Then the red aircraft is his: it stands at the airfield, nobody looks for it, and every Razorbill he flies wears her paint
// Who runs away or is shot down meets the same chapter again. When it is over she is on his side: she turns up in the last wave of the army's fighters (HWX.ace.friend()).
import { HWX } from '../../core/hooks.js';
import { registerSave } from '../../core/save.js';
import { event, win, lost, radio, V, rnd, clamp, inJet, craft, mark, L } from './kit.js';
import { UNDER } from '../../game/airroutes.js';
import { begin } from '../../game/airmoves.js';

const S = (HWX.ace = { step: 0, tries: 0, flown: 0, rest: 45, bot: null }), _a = V(), _b = V(), FULL = { step: 0, tries: 0 };
registerSave('ace', { save: () => ({ step: S.step, tries: S.tries }), reset: () => { if (S.jet) { S.jet.mine = false; S.jet.wear(null); } /* a new game: it is one of the army's again */ Object.assign(S, FULL); S.flown = 0; S.rest = 45; }, load: (s) => { S.step = Math.max(0, Math.min(3, s.step | 0)); S.tries = s.tries | 0; } });
const LINES = {
  hello: ['You fly my jet. My name is on the side.'], hunted: ['Good. Now do it again.', 'You fly it like you stole it.', 'I know every sound that jet makes.'], hit: ['My own guns. How rude.', 'That one I felt.'], hunting: ['My jet has a blind spot. I am in it.', 'Do not scratch my paint. I will.'],
  over: ['Brakes. I taught that trick!', 'You stopped? In MY jet?'], miss: ['Close.'], fool: ['Missiles? How boring.', 'Again? I have more flares than you have ideas.'], out: ['Take it. It always liked you more.'],
};
const HER = (step) => ({ name: 'Varga', rank: 'ace', hp: [170, 190, 260][step], miss: [9, 6, 5][step], rockets: [1, 2, 3][step], nerve: [7, 5, 4][step], gap: 122, quick: [0.92, 1, 1.05][step], easy: [0.8, 0.6, 0.45][step], flares: [2, 3, 3][step], coat: step < 1 ? [1.5, 0.5, 0.42] : 'varga', say: LINES,
  moves: step === 1 ? { route: 9, breaks: 2, barrel: 2, zigzag: 2 } : { zigzag: 3, barrel: 2, climb: 2, breaks: 2, loop: step ? 2 : 1, brake: step ? 3 : 1, route: step ? 4 : 2 } });
const ready = () => inJet() && S.step < 3 && S.rest <= 0 && S.flown > [40, 60, 60][S.step];

// beside him, wing to wing, while she talks
function escort(p, B, K, dt) { const g = B.gapIn = Math.max(0, (B.gapIn ?? 1) - dt * 0.35), s = 27 + 90 * g; _a.copy(K.me).addScaledVector(K.F, 9 - 60 * g).addScaledVector(K.R, B.side * s); _a.y += 2 + 14 * g; _b.copy(_a).sub(p.pos); const l = _b.length(); _b.multiplyScalar(Math.min(1.6, 60 / (l || 1))).add(K.vel); B.v = _b.length(); if (l < 12) _b.copy(K.vel).addScaledVector(_a.sub(p.pos), 0.9); B.want.copy(_b).normalize(); B.rate = 1; }

event('ace', {
  title: 'Lieutenant Varga', max: 260, wanted: [0, 5], w: () => (ready() && HWX.fighters.free() && !(HWX.fighters.wave && HWX.g.police.wanted >= 5) ? (S.step ? 9 : 14) : 0),
  meet(E) { // she is there before she speaks
    const c = craft(), F = HWX.fighters, K = F.K, r = S.step; K.me.copy(c.pos); const a = Math.atan2(c.vel.x, c.vel.z), back = r === 1 ? 620 : 260; _a.set(c.pos.x - Math.sin(a) * back + Math.cos(a) * 90, c.pos.y + 45, c.pos.z - Math.cos(a) * back - Math.sin(a) * 90); _b.set(Math.sin(a), 0, Math.cos(a));
    const p = (E.bot = F.add(HER(r), { squad: 'ace', pos: _a, dir: _b, speed: Math.min(235, c.vel.length() + 70), move: r === 1 ? 'swing' : 'escort', quiet: true, struck: struck, down: (q, his) => beaten(E, q, his) })); if (!p) return false; S.bot = p; p.bot.side = -1; if (r !== 1) { p.bot.lead = escort; p.bot.guest = true; } /* (she only talks: no help with aiming at her yet) */ E.last = r; return true;
  },
  ask: () => (S.step === 1 ? null : S.step ? { from: 'Varga', line: 'Last round. The winner keeps the jet. Yes?', yes: 'Fight for the jet' } : { from: 'Varga', line: S.tries ? 'Still in my jet? Fight me for it.' : 'Look to your left. You fly my jet. Fight me for it?', yes: 'Fight her' }),
  no(E) { const p = E.bot; if (!p || !p.bot) return; S.rest = 200; S.flown = 30; radio('Varga', 'Too scared? Then keep it warm for me.'); flee(p); },
  start(E) {
    const p = E.bot, g = HWX.g; if (!p || !p.bot) return L().endEv(E, null, 'gone'); p.bot.lead = null; p.bot.guest = false; S.tries++; begin(p, S.step === 1 ? 'swing' : 'climb', HWX.fighters.K); HWX.fighters.turn = S.step === 1 ? p : null;
    g.hud.big(['LIEUTENANT VARGA', 'VARGA IS BACK', 'THE LAST ROUND'][S.step], ['It is her jet, and she wants it back', 'Behind you. She does not ask this time', 'Red against grey. The winner keeps the jet'][S.step], false, 3); if (S.step === 1) radio('Varga', 'Remember me? Behind you.'); else E.first = 6;
  },
  tick(E, dt) {
    const p = E.bot, c = craft(), g = HWX.g, B = p && p.bot; if (!B || !c) return L().endEv(E, null, 'gone'); E.blip.x = p.pos.x; E.blip.z = p.pos.z; const d = p.pos.distanceTo(c.pos); if (E.first && (E.first -= dt) <= 0) { E.first = 0; radio('Varga', S.step ? 'No more games. Show me everything.' : 'Come on then. It turns better to the left.'); }
    if (S.step === 1 && !E.bridge && p.health < 42) dare(E, p, B); if (E.bridge) return bridge(E, p, B, c, dt); if (d > 1700) { E.away = (E.away || 0) + dt; if (E.away > 8) { radio('Varga', 'Running? In my jet? Shame.'); return over(E, 'She let you go. She will be back.'); } } else E.away = 0;
    if (S.step === 0 && p.health < 38) { radio('Varga', 'Fine. Keep it. For now.', 4); done(E, 'SHE FLIES HOME', 'Varga will want her jet back', 1500, 6); flee(p); }
    if (E.t > 235) { radio('Varga', 'Out of fuel. We are not finished.'); over(E, 'A draw. She will be back.'); } void g;
  },
  clean(E) { const p = E.bot; if (p && p.bot && p.bot.squad !== 'gone') flee(p); S.bot = null; if (!E.won) { S.rest = Math.max(S.rest, 150); S.flown = 20; } },
});
const over = (E, line) => { S.rest = 180; lost(E, line); };
function flee(p) { p.bot.lead = null; p.bot.squad = 'gone'; p.bot.flares = 99; p.tough = 1e6; p.bot.shoot = false; begin(p, 'home', HWX.fighters.K); }
function done(E, title, sub, cash, rep) { E.won = true; S.step++; S.tries = 0; S.flown = 0; S.rest = 200; HWX.g.persist && HWX.g.persist(); win(E, title, sub, cash, rep); }
// a missile does not finish her: it takes a big piece out of her, and she says so. Only in the last round she can be shot down
function struck(p) { const B = p.bot; if (!B || B.squad === 'gone') return; p.health -= 45; HWX.gunfx.fireball(p.pos, _a.copy(p.vel), 0.7); if (HWX.airdown) HWX.airdown.spark(p, p.pos.clone(), true); if (p.health > 0) return; if (S.step === 2 && B) { p.health = 0; p.crash('shot'); } else p.health = 20; }
function beaten(E, p, his) { if (S.step < 2) return over(E, 'Varga is down. She will be back.'); radio('Varga', LINES.out[0], 5); if (!his) return over(E, 'She flew too low. That does not count.'); done(E, 'THE RED RAZORBILL IS YOURS', 'It stands at the airfield. Nobody looks for it', 6000, 20); reward(); }

// ---------- second meeting: follow me under the bridge ----------
function dare(E, p, B) { E.bridge = { t: 0, st: 0 }; radio('Varga', 'Smoke? Fine. One last thing: follow me under the long bridge.', 5); HWX.fighters.turn = null; B.flares = 9; p.tough = 1e6; B.tame = true; B.lead = lead; B.path = null; HWX.g.hud.notify('Follow Varga under the bridge.'); }
function lead(p, B, K, dt) { // to the opening of the bridge, low over the water, and through; slowly enough for him to come along
  if (!B.gate) { let bd = 1e9; for (const u of UNDER) for (const s of [1, -1]) { const x = u.x - u.nx * s * 420, z = u.z - u.nz * s * 420, d = Math.hypot(x - p.pos.x, z - p.pos.z) - 260 * (B.dir.x * u.nx + B.dir.z * u.nz) * s; if (d < bd) { bd = d; B.gate = { u, s }; } } } const { u, s } = B.gate, x = (p.pos.x - u.x) * u.nx * s + (p.pos.z - u.z) * u.nz * s, off = Math.abs((p.pos.x - u.x) * u.nz - (p.pos.z - u.z) * u.nx);
  // first to a place well before the bridge, low enough; only from there in. From high up she would not get out of the dive again
  if (!B.in) { _a.set(u.x - u.nx * s * 560, 46, u.z - u.nz * s * 560); B.in = _a.distanceTo(p.pos) < 190 && p.pos.y < 95 && (B.dir.x * u.nx + B.dir.z * u.nz) * s > 0.5; } B.low = !!B.in && p.pos.y < 60; if (B.in) { const q = Math.min(x + 95, 400); _a.set(u.x + u.nx * s * q, q < -160 ? 16 : q < 120 ? 5.8 : 14 + (q - 120) * 0.2, u.z + u.nz * s * q); } B.x = x; B.want.copy(_a.sub(p.pos)).normalize(); B.want.y = Math.max(B.want.y, -0.75 * Math.sqrt(Math.max(0, p.pos.y - 5) / 100)); void off; if (B.want.dot(B.dir) < 0) { const D = B.dir, k = D.x * B.want.z - D.z * B.want.x < 0 ? -1 : 1; B.want.set(-D.z * k, clamp(B.want.y, -0.1, 0.1), D.x * k).normalize(); } /* back round flat, not through a dive */ B.v = Math.max(82, Math.min(150, 70 + K.vm * 0.35 + (150 - K.d) * 0.5)); B.rate = 1; void dt;
}
function bridge(E, p, B, c, dt) {
  const R = E.bridge; R.t += dt; p.health = Math.max(p.health, 20); if (!B.gate) return; const { u, s } = B.gate; _a.set(u.x, 7, u.z); mark('bridge', _a, 'THROUGH HERE', '#ffd84a'); const x = (c.pos.x - u.x) * u.nx + (c.pos.z - u.z) * u.nz, side = Math.sign(x), here = Math.abs((c.pos.x - u.x) * u.nz - (c.pos.z - u.z) * u.nx) < 800, under = c.pos.y < u.top - 1; if (R.side && side !== R.side && Math.abs(x) < 60 && here) R.through = under ? 'under' : 'over'; R.side = side;
  if (R.through === 'under') { radio('Varga', 'You really did it. You idiot. I like you.', 5); done(E, 'UNDER THE BRIDGE', 'Varga is impressed. She will want a last round', 3500, 10); return flee(p); }
  if (R.through === 'over' || R.t > 75 || (B.in && B.x > 380 && (R.late = (R.late || 0) + dt) > 9)) { radio('Varga', 'Too low for you? I thought so.', 4); done(E, 'SHE FLIES HOME', 'You won the fight, but not the bridge', 1500, 5); flee(p); } void s;
}

// ---------- what he wins ----------
const RED = { x: -993, z: 14, yaw: Math.PI }; // west end of the apron, nose to the taxiway
export function reward() { if (S.step < 3) return; const P = HWX.planes; if (!P || S.jet || !HWX.planeAdd) return; S.jet = HWX.planeAdd('razor', { ...RED, y: 0.05 }); if (S.jet) { S.jet.gift = 'varga'; S.jet.mine = true; S.jet.wear('varga'); } }
let slow = 0; HWX.tick.push((g, dt) => {
  if (g.state !== 'play' || g.paused) return; const jet = inJet(); if (jet) { S.flown += dt; } S.rest -= dt; if ((slow -= dt) > 0) return; slow = 1; if (S.step >= 3) { reward(); const c = craft(); if (jet && !c.look.coat) c.wear('varga'); if (S.jet && !S.jet.mine) { S.jet.mine = true; S.jet.wear('varga'); } }
  if (HWX.rivals && !S.board) { S.board = 1; try { HWX.rivals.add({ id: 'varga', name: 'Lt. Rika Varga', line: 'Wants her jet back', state: () => ['Not met', 'Beaten once', 'Beaten twice', 'Beaten. Her red jet is yours'][S.step] }); } catch (x) { /* no board yet */ } }
});
// ---------- a friend ----------
// in the last wave of the army she comes to help: behind the Major, or whoever he does not hunt himself. She shoots them half to pieces and leaves the rest to him
S.help = () => {
  const c = craft(), F = HWX.fighters, foe = F.bots.filter((b) => b.bot.squad === 'army'); if (!c || !c.isPlane || !foe.length || HWX.g.state !== 'play') return; const a = Math.atan2(c.vel.x, c.vel.z); _a.set(c.pos.x - Math.sin(a) * 400 + Math.cos(a) * 60, c.pos.y + 60, c.pos.z - Math.cos(a) * 400 - Math.sin(a) * 60); _b.set(Math.sin(a), 0, Math.cos(a)); const p = F.add(HER(2), { squad: 'friend', pos: _a, dir: _b, speed: 220, move: 'escort', quiet: true, struck: () => {} }); if (!p) return; p.tough = 1e6; p.bot.lead = helper; p.bot.stay = 60; radio('Varga', 'Two against one? Not in my sky. Hello, thief.', 5);
};
function helper(p, B, K, dt) {
  const F = HWX.fighters, foe = F.bots.filter((b) => b.bot.squad === 'army' && !b.dead), T = foe.includes(B.foe) ? B.foe : (B.foe = foe.find((b) => b !== F.prey) || foe[0]); if ((B.stay -= dt) < 0 || !T) { B.lead = null; B.squad = 'gone'; begin(p, 'home', K); radio('Varga', T ? 'Low on fuel. He is yours.' : 'Nice flying. For a thief.', 4); return; }
  _a.copy(T.pos).sub(p.pos); const d = _a.length(), k = _a.dot(B.dir) / d; B.want.copy(_a).addScaledVector(T.vel, Math.min(1, d / 400)).normalize(); B.v = Math.max(76, Math.min(240, T.vel.length() + (d - 120) * 0.6)); B.rate = 1; B.gunT -= dt; if (d > 420 || k < 0.97 || B.gunT > 0) return; B.n0 = (B.n0 || 0) + 1; B.gunT = B.n0 % 12 ? 0.08 : 1.2;
  const from = p.look.world(p.look.A.gun, V()), dir = T.pos.clone().sub(from), l = dir.length(); HWX.gunfx.bolt(from, dir.divideScalar(l), l, { hue: 0, to: () => T.pos, hit: () => { if (T.dead) return; if (HWX.airdown) HWX.airdown.spark(T, T.pos.clone(), true); if (T.health > 40) T.hurt(1.6, 0); } }); if (B.n0 % 3 === 0) HWX.g.audio.play('gun_rifle', { pos: from, vol: 0.6 });
}
S.friend = () => S.step >= 3; S.lines = LINES; S.her = HER; void rnd;
