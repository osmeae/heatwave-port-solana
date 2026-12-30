// Kip Valentino films himself in front of a supercar he can not stop talking about. Take it, and he streams his despair to more and more people while he follows with a friend:
// every crash, jump and near miss brings viewers. At a million the car is a present. Or bring it back, scratch it, or wait until he shows what it can do.
import { add, open, phase, close, lane, kerb, actor, wheel, leave, shot, voice, star, style, stop, turnTo, flee, blows, pick, rnd, flat, hyp, away, good, me, onFoot, seesIt, hunt, G, K, V } from './stage.js';

const NAMES = ['maria_99', 'big_lou', 'notacop', 'ana.bana', 'tuna4life', 'grandpa_jo', 'solana_sue', 'beto', 'lil_waffle', 'mrs_ortega', 'dj_mop', 'kips_mom'], WHO = 'Kip Valentino';
const CHAT = {
  start: ['is this staged?', 'finally some content', 'HE TOOK IT lol', 'call 911. or do not', 'kip runs funny'], crash: ['his insurance is crying', 'that will buff out', 'F', 'RIP paint', 'my car did that too, with a tree', 'again!! again!!'], air: ['IT FLIES', 'nope nope nope', 'seat belts, people'], fast: ['slow down?? NO', 'my wifi can not keep up', 'he drives better than kip'], idle: ['who is this guy', 'I would watch this all day', 'kip please do not cry', 'I see them! I see them from my window!', 'this beats tv'], own: ['did he just stall it', 'clip it clip it clip it', 'told you it is rented'],
};
const BRAG = ['What is up, Kipsters! Guess what she costs!', 'Zero to sixty before you say sixty!', 'She is my baby. Nobody touches my baby.', 'I do not even lock it. Who would dare?'];
let chip = null;
const live = {
  n: 0, shown: 0, t: 0, said: 0,
  show(on) { if (!on) { if (chip) chip.style.display = 'none'; this.shown = 0; return; } if (!chip) { const s = document.createElement('style'); s.textContent = '.hw-live{position:fixed;left:50%;top:calc(58px + env(safe-area-inset-top));transform:translateX(-50%);z-index:12;pointer-events:none;display:none;gap:8px;align-items:center;font:800 13px/1 Inter,sans-serif;color:#fff;background:rgba(10,12,16,.72);border-radius:6px;padding:5px 10px 5px 5px;letter-spacing:.02em}.hw-live i{font-style:normal;background:#e8203c;border-radius:4px;padding:4px 6px;letter-spacing:.08em}'; document.head.appendChild(s); chip = document.createElement('div'); chip.className = 'hw-live'; chip.innerHTML = '<i>LIVE</i><span></span>'; document.body.appendChild(chip); } if (!this.shown) { chip.style.display = 'flex'; this.shown = 1; this.last = ''; } },
  tick(dt) { if (!this.shown || (this.t -= dt) > 0) return; this.t = 0.3; const s = Math.round(this.n).toLocaleString('en-US') + ' watching'; if (s !== this.last) { this.last = s; chip.lastChild.textContent = s; } },
  chat(kind, gap = 5) { const T = K().T; if (T - this.said < gap) return; this.said = T; let i = 0, t; do t = pick(CHAT[kind]); while (t === this.was && i++ < 5); this.was = t; G().hud.feed(`<b>${pick(NAMES)}</b>&ensp;${t}`, 'phone', 4); },
};

add('streamer', {
  w: (c) => (c.h >= 8 || c.h < 2 ? 1.2 : 0.2), wanted: [0, 1],
  async begin() {
    if (!G().vehicles.ready('ferrari')) return null; const q = lane({ min: 80, max: 180, side: 'outer', len: 50, pad: 16 }); if (!q) return null; const k = kerb(q, 1.2), x = q.x + k.nx * 0.9, z = q.z + k.nz * 0.9;
    const E = open('streamer', 'Kip Valentino is live', x, z, { ic: '●', col: '#e8203c', max: 300, far: 220 }); E.k = k; E.q = q; const v = await wheel(E, 'ferrari', x, z, q.yaw, { paint: pick(['#c8102e', '#ff5a1f', '#f0c514', '#1f7ae0']), driver: false, health: 1000 }); if (!v) return null; E.v = v; K().park(v); v.throttle = 0; if (G().traffic.hwHz) G().traffic.hwHz.set(v, 600);
    E.kip = await actor(E, { x: k.x + q.l.ux * 0.6, z: k.z + q.l.uz * 0.6, h: Math.atan2(-k.nx, -k.nz), male: 1, dress: [0xd8447c, 0xe8e4da, 0xf4f1ea], hp: 80, guilt: 1, brain: (e, dt) => this.kip(E, e, dt) }); if (!E.kip) { if (!E.dead) close(E, 'spawn'); return null; } live.n = 3800 + rnd() * 900; E.end.push(() => live.show(false)); phase(E, 'brag'); return E;
  },
  tick(E, dt) {
    if (E.st === 'init') return; E.stT += dt; live.tick(dt); const v = E.v, g = G(), P = g.player, d = away(v.pos); if (!good(v)) return close(E, 'gone'); E.blip.x = v.pos.x; E.blip.z = v.pos.z; const mine = P.vehicle === v;
    if (E.st === 'brag') {
      live.n += dt * 9 * rnd(); live.show(d < 42); if (d < 26 && (E.bragT = (E.bragT ?? 0) - dt) <= 0) { E.bragT = 9; if (!E.told) { E.told = 1; K().ping(); } if ((E.bn = (E.bn || 0) + 1) <= 3) voice(WHO, BRAG[E.bn - 1], 4); } if (d < 60) E.wait = (E.wait || 0) + dt;
      if (blows(v) > 4 && !E.paint) { E.paint = 1; live.n *= 3; voice(WHO, 'My PAINT! He touched my PAINT!', 4); live.chat('crash', 0); K().award(0, 1, 1, 'Scratched a legend'); } if (E.shots && E.shotD < 40 && !E.shotAt) { E.shotAt = 1; live.n *= 6; voice(WHO, 'Someone is SHOOTING! Smash that follow button!', 4); }
      if (v.dead) return this.wreck(E); if (mine) return this.taken(E); if (E.wait > 32 && E.kip.alive && !E.shotAt) { phase(E, 'show'); voice(WHO, 'Okay, okay! Watch THIS!', 3); } if (E.stT > 130) return close(E, 'ignored'); return;
    }
    if (E.st === 'show') return this.showOff(E, dt);
    if (E.st === 'live') return this.live(E, dt, mine, d);
    if (E.st === 'bye') { if (E.stT > 6) return close(E, E.how); }
  },
  // on the pavement: films the car and himself; runs behind his car; stands about when it is over
  kip(E, e, dt) {
    const v = E.v; if (e.state === 'flee') e.state = 'walk'; if (E.st === 'live') { if (e.c.gesture && !/picture/.test(e.c.gesture.name)) e.c.stopGesture(0.2); e.steer(dt, v.pos.x, v.pos.z, 4.7, 9); return; }
    if (E.shotAt && E.st === 'brag') { E.shotAt += dt; if (E.shotAt < 8) return void flee(e, dt, me(), 4.6); } if (E.st === 'show' && !E.in) { const d = v.doorWorld(1); if (hyp(d.x - e.pos.x, d.z - e.pos.z) < 0.9) { this.getIn(E, e); return; } e.c.stopGesture(0.2); e.steer(dt, d.x, d.z, 3, 9); return; }
    stop(e, dt); if (E.st === 'bye') { const p = me(); turnTo(e, dt, p.x, p.z); e.c.playGesture(E.how === 'million' || E.how === 'returned' ? 'm_cheer_01' : 'm_idle_nervous_01', true, 0.3); return; } if ((e.gT = (e.gT ?? 0) - dt) <= 0) { e.gT = 5 + rnd() * 4; e.c.playGesture(pick(['m_take_picture', 'm_gestic_talk_excited_02', 'm_take_picture', 'm_wave_01']), true, 0.35); } turnTo(e, dt, v.pos.x, v.pos.z, 4);
  },
  async getIn(E, e) { E.in = 1; const v = E.v, name = e.c.T.name, L = e.c.outfit; v.door(1, 1.2); shot('door_open', v.pos, 0.5); K().dropPed(e); E.peds = E.peds.filter((q) => q !== e); E.kip = null; const c = await K().mkChar(name); if (!c) return; if (E.dead || !good(v)) return K().dropChar(c); if (L) c.dress(L); K().seatIn(v, c); E.chars.push(c); v.wheelman = c; E.go = 0; },
  // what it can do: two hundred metres of noise, then something solid
  showOff(E, dt) {
    const v = E.v; if (G().player.vehicle === v) return this.taken(E); if (!v.wheelman) { if (E.stT > 14) return close(E, 'no show'); return; } live.show(away(v.pos) < 90); live.n += dt * 200; E.go += dt; const q = E.q.l, f = v.forward();
    if (E.go < 2.4) { v.throttle = 0; v.brake = 1; if (rnd() < dt * 24) G().fx.tyreSmoke(v.group.localToWorld(new V((rnd() - 0.5) * 1.4, 0.15, -1.5)), 1.4); if (!E.rev) { E.rev = 1; shot('squeal', v.pos, 0.3, { len: 2 }); } return; }
    const swerve = E.go > 4.2 ? 0.55 : 0, ang = Math.atan2(q.ux * f.z - q.uz * f.x, q.ux * f.x + q.uz * f.z); v.handbrake = false; v.brake = 0; v.throttle = 1; v.steer = Math.max(-1, Math.min(1, ang * 2 - swerve)); if (E.go > 3.4 && !E.oops) { E.oops = 1; voice(WHO, 'Is it supposed to do that?', 3); }
    if ((v.lastImpact && v.lastImpact.f > 6 && v.lastImpact.t !== v.blowT && E.go > 3) || E.go > 9) { dead2(v); live.n = Math.max(live.n * 9, 61000); live.chat('own', 0); G().audio.play('crunch', { pos: v.pos, vol: 1 }); if (v.wheelman) { const c = v.wheelman, d = v.doorWorld(1), name = c.T.name, L = c.outfit; v.wheelman = null; K().dropChar(c); E.chars = []; actor(E, { x: d.x, z: d.z, names: [name], hp: 80, brain: (e, t) => this.kip(E, e, t), init: (e) => L && e.c.dress(L) }).then((e) => { E.kip = e; }); } E.how = 'crashed it himself'; phase(E, 'bye'); voice(WHO, 'Chat? Nobody clips that. NOBODY clips that.', 5); K().award(0, 2, 0, 'Front row seat'); }
  },
  taken(E) { phase(E, 'live'); E.max = E.t + 280; E.far = 1e9; E.hp = E.v.health; live.n = Math.max(live.n, 6000); live.show(true); voice(WHO, pick(['HEY! Chat! He is stealing my CAR! CHAT!', 'That is my baby! Somebody DO something!']), 5); live.chat('start', 0); shot('scream_m', E.v.pos, 0.4, { bus: 'voice' }); if (E.kip) E.kip.c.stopGesture(0.1); },
  async friend(E) {
    E.came = 1; const v = E.v, f = v.forward(); let q = null; for (let i = 0; i < 5 && !q; i++) q = lane({ min: 40, max: 110 + i * 25, len: 24, pad: 6, ahead: -1.5, free: 7, ok: (l, t, x, z) => (x - v.pos.x) * f.x + (z - v.pos.z) * f.z < 0 && l.ux * (v.pos.x - x) + l.uz * (v.pos.z - z) > 0 }); if (!q || E.dead) { E.came = 0; return; }
    const k = E.kip; const c0 = await wheel(E, 'cuv', q.x, q.z, q.yaw, { paint: '#e86aa6', health: 1200 }); if (!c0) return; E.car2 = c0; E.C = { pts: [], i: 0, rt: 0, aggr: 1 }; c0.body.setLinvel({ x: q.l.ux * 12, y: 0, z: q.l.uz * 12 }, true); if (k && k.alive && !seesIt(k.pos.x, k.pos.z)) { const L = k.c.outfit, name = k.c.T.name; K().dropPed(k); E.peds = E.peds.filter((p) => p !== k); E.kip = null; const c = await K().mkChar(name); if (c && !E.dead && good(c0)) { if (L) c.dress(L); K().seatIn(c0, c, -1); E.chars.push(c); } else if (c) K().dropChar(c); }
  },
  live(E, dt, mine, d) {
    const v = E.v, g = G(), s = Math.abs(v.speed), S = v.dyn; if (v.dead) return this.wreck(E); if (!E.came && E.stT > 5) this.friend(E); if (E.stT > 9 && !E.called) { E.called = 1; star(1, v.pos); }
    const c = E.car2; if (c && good(c) && !c.dead) { hunt(c, E.C, v, dt, flat(c.pos, v.pos) < 11 ? Math.max(5, s) : 0); c.siren = false; }
    if (mine) {
      E.off = 0; live.n += dt * (900 + live.n * 0.028) * (s > 12 ? 1 : 0.25) * (s > 38 ? 1.8 : 1); if (v.health < E.hp - 25) { const k = E.hp - v.health; E.hp = v.health; live.n += 2500 + k * 260 + live.n * 0.06; live.chat('crash', 2.5); if (rnd() < 0.4) voice(WHO, pick(['Nooo! That is carbon fibre!', 'I can HEAR that!', 'Mother! He broke the mirror!']), 3); } if (S && S.air > 0.45 && !E.air) { E.air = 1; live.n += 15000 + live.n * 0.1; live.chat('air', 1.5); } if (S && S.air === 0) E.air = 0; if (s > 45) live.chat('fast', 9); live.chat('idle', 13);
      for (const [n, line] of [[50000, 'Fifty thousand. Do not wreck it, do NOT wreck it.'], [250000, 'A quarter million? For THIS?'], [600000, 'Okay, keep driving. I am serious. DRIVE!']]) if (live.n > n && (E.mark || 0) < n) { E.mark = n; voice(WHO, line, 4); shot('ui_streak', null, 0.09, { bus: 'ui' }); }
      if (live.n >= 1e6) { live.n = 1000000 + rnd() * 9000; E.how = 'million'; phase(E, 'bye'); E.stT = -2; v.mission = false; G().hud.big('1,000,000 VIEWERS', 'Kip: “Keep the car. You are my content now.”', true); g.audio.play('mission_pass', {}); K().award(2000, 10, 2, 'His sponsors pay you'); style(600, 'A million viewers'); K().bump('stream'); return; } return;
    }
    E.off = (E.off || 0) + dt; const at = c && good(c) ? c.pos : E.kip && E.kip.pos, home = at && flat(at, v.pos) < 22; if (E.off > 2.5 && home && d < 40) { E.how = 'returned'; phase(E, 'bye'); voice(WHO, 'You bring it BACK? That is boring. But thank you.', 5); K().award(500, 5, 0, 'Finder’s fee'); if (c) { c.stays = true; K().park(c); } return; } if (E.off > 30 || d > 120) return close(E, 'left it', 'Kip has his car back. More or less.');
  },
  wreck(E) { if (E.st === 'bye') return; live.n = Math.max(live.n * 3, 180000); live.chat('crash', 0); const mine = E.st === 'live' || E.v.lastShooter === G().player || E.paint; E.how = 'wrecked'; phase(E, 'bye'); live.show(true); voice(WHO, 'She is gone. She is... wait. HOW many viewers?', 5); if (mine) K().award(700, 4, 6, 'Best stream ever'); if (E.car2) { E.car2.stays = true; K().park(E.car2); } },
  clean(E) { live.show(false); if (E.v && G().player.vehicle === E.v) E.v.mission = false; leave(E); },
});
function dead2(v) { v.throttle = 0; v.brake = 1; v.steer = 0; v.stays = true; v.health = Math.min(v.health, 420); }
