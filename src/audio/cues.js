// What the game asks for by name, and which sounds that is made of. play('crash', { pos, vol }) starts several layers that depend on how hard it was.
// A cue is a function (desk, pos, vol, options); `one` plays a recipe from audio/recipes.js through the mixer.
import { clamp } from './dsp.js';
const r = (a = 0.05) => 1 + (Math.random() * 2 - 1) * a, many = (n) => Math.random() < n;

export class Cues {
  constructor(sys) { this.a = sys; }
  one(name, g, pos, o = {}) { return this.a.mix.shot(name, { g, pos, rate: r(0.05), ...o }); }
  has(name) { return typeof this['c_' + name] === 'function'; }
  play(name, pos, vol, o) { const f = this['c_' + name]; if (!f) return false; f.call(this, pos, vol, o || {}); return true; }

  // ---------- guns: the bang itself, the echo of the place, the empty case. power: how much of the street wakes up ----------
  gun(kind, pos, vol, o, power, case1) {
    const M = this.a.mix, mine = !!o.mine, k = 1 - M.inside, c = M.canyon, p = pos ? M.place(pos.x, pos.y, pos.z, 1, 1e4, (this.pp ||= {})) : { d: 0, pan: 0 }, d = p.d, wait = d > 25 ? d / 343 : 0, away = 1 / (1 + d / 75);
    this.one(kind, 0.92 * vol, mine && d < 14 ? null : pos, { bus: 'weapon', ref: 20, far: 950, travel: 1, prio: 3, rate: r(0.035), pan: mine ? p.pan * 0.5 : 0, send: 0.12 });
    // echo: a wide street throws it back from both sides, the beach lets it roll away, a room swallows it
    const t = { bus: 'weapon', prio: 2, gap: 0.085, rate: r(0.05) * (d > 160 ? 0.85 : 1), wait, lp: d > 60 ? Math.max(700, 9000 / (1 + d / 60)) : 0 }, e = vol * power * away; if (k > 0.5) { if (c > 0.12) this.one('tail_street', 0.5 * e * Math.sqrt(c), null, t); this.one('tail_open', (0.16 + 0.42 * (1 - c)) * e, null, { ...t, gap: 0.2 }); } else this.one('tail_room', 0.55 * e, null, t);
    if (mine || d < 9) { M.duck(['amb', 'music', 'engine'].filter((b) => M.bus[b] || b === 'music'), 0.6, 0.09 * power, 0.35); if (case1) { const s = this.a.ground(pos || this.a.at, 0); this.one(case1, s === 'grass' || s === 'sand' ? 0.012 : 0.05, null, { wait: 0.34 + Math.random() * 0.22, pan: 0.25, prio: 0, rate: r(0.08), send: 0.1 }); } }
  }
  c_gun(p, v, o) { this.gun('gun_pistol', p, v * 0.86, { mine: o.mine ?? true }, 0.75, 'casing'); } c_gun_npc(p, v) { this.gun('gun_pistol', p, v * 0.8, {}, 0.7); }
  c_gun_smg(p, v, o) { this.gun('gun_smg', p, v * 0.72, o, 0.5, 'casing'); } c_gun_rifle(p, v, o) { this.gun('gun_rifle', p, v * 0.95, o, 0.9, 'casing'); } c_gun_shotgun(p, v, o) { this.gun('gun_shotgun', p, v, o, 1.05, 'hull'); if (o.mine) { this.one('pump', 0.2, null, { wait: 0.42, prio: 2 }); } } c_gun_sniper(p, v, o) { this.gun('gun_sniper', p, v * 1.05, o, 1.35, 'casing'); if (o.mine) this.one('slide', 0.17, null, { wait: 0.86, prio: 2, rate: 0.82 }); }
  c_reload(p, v, o) { const t = o.len || 1.4, x = { prio: 2, ref: 3, far: 30 }; this.one('mag_out', 0.17 * v, p, x); this.one('cloth', 0.05 * v, p, { ...x, wait: t * 0.2 }); this.one('mag_in', 0.24 * v, p, { ...x, wait: t * 0.5 }); this.one('slide', 0.22 * v, p, { ...x, wait: t * 0.8 }); }
  c_dry(p, v) { this.one('dry', 0.2 * v, p, { prio: 2, ref: 3, far: 30 }); } c_pump(p, v) { this.one('pump', 0.22 * v, p, { prio: 2, ref: 3, far: 40 }); } c_insert(p, v) { this.one('insert', 0.22 * v, p, { prio: 2, ref: 3, far: 30 }); } c_equip(p, v) { this.one('handle', 0.15 * v, p, { prio: 2, ref: 3, far: 30 }); this.one('cloth', 0.05 * v, p, { ref: 3, far: 30, prio: 0 }); }
  c_pin(p, v) { this.one('pin', 0.13 * v, p, { prio: 2, ref: 3, far: 30 }); } c_clink(p, v) { this.one('clink', 0.24 * v, p, { ref: 4, far: 60, gap: 0.03, send: 0.1 }); } c_whiz(p, v) { this.one('whiz', 0.5 * v, p, { bus: 'weapon', ref: 4, far: 60, prio: 2, gap: 0.05, block: 0, rate: r(0.12) }); }
  c_ricochet(p, v) { this.one('hit_wall', 0.5 * v, p, { ref: 7, far: 160, gap: 0.03, send: 0.15 }); if (many(0.4)) this.one('ricochet', 0.32 * v, p, { ref: 9, far: 160, gap: 0.12, send: 0.25, rate: r(0.18) }); } c_bullet_metal(p, v) { this.one('hit_metal', 0.42 * v, p, { ref: 7, far: 150, gap: 0.03, send: 0.12, rate: r(0.12) }); }

  c_rocket(p, v, o) { this.one('rocket', 0.85 * v, o.mine ? null : p, { bus: 'weapon', ref: 24, far: 800, prio: 3, send: 0.15 }); }
  c_explosion(p, v) {
    const M = this.a.mix, q = M.place(p.x, p.y, p.z, 1, 1e4, {}), near = clamp(1 - q.d / 90, 0, 1); this.one('explosion', 1.15 * v, p, { bus: 'weapon', ref: 34, far: 1700, travel: 1, prio: 3, send: 0.2, rate: r(0.08) * (q.d > 200 ? 0.88 : 1), block: q.d > 40 ? 1 : 0 });
    const w = q.d > 25 ? q.d / 343 : 0; this.one(M.canyon > 0.25 ? 'tail_street' : 'tail_open', 0.75 * v / (1 + q.d / 130), null, { bus: 'weapon', prio: 2, wait: w + 0.05, rate: 0.72, lp: 3500 }); if (q.d < 170) { this.one('debris', 0.42 * v, p, { ref: 10, far: 190, wait: w + 0.35, prio: 2, send: 0.12 }); this.one('glass', 0.25 * v, p, { ref: 9, far: 150, wait: w + 0.12, rate: 0.85, send: 0.15 }); }
    if (near > 0) M.duck(['engine', 'world', 'voice', 'air', 'music'], 1 - 0.72 * near, 0.35 + 0.5 * near, 1.1); if (q.d < 13) this.one('ringing', 0.05 * (1 - q.d / 13), null, { prio: 2, bus: 'ui' });
  }
  // ---------- metal, glass and people ----------
  c_crash(p, v) {
    const mine = this.a.isMine(p), at = mine ? null : p, x = { ref: 9, far: 260, prio: 2, send: 0.16 }; if (v < 0.28) { this.one('bumper', 0.35 + 1.1 * v, at, { ...x, gap: 0.08, rate: r(0.12) }); if (v > 0.18) this.one('bits', 0.1 * v, at, { ...x, prio: 0, gap: 0.3 }); return; }
    this.one('crash_thud', 0.4 + 0.6 * v, at, { ...x, prio: 3, gap: 0.06, rate: 1.12 - 0.22 * v }); this.one('crunch', 0.18 + 0.55 * v, at, { ...x, gap: 0.09, rate: r(0.12) }); this.one('plate', 0.3 + 0.3 * v, at, { ...x, gap: 0.09, rate: r(0.15) }); this.one('bits', 0.32 * v, at, { ...x, wait: 0.12, gap: 0.2, prio: 1 }); if (v > 0.55) { this.one('glass', 0.55 * (v - 0.3), at, { ...x, wait: 0.015, gap: 0.12 }); this.one('land', 0.4 * v, at, { ...x, wait: 0.02 }); }
    if (mine) this.a.mix.duck(['engine', 'music'], 1 - 0.55 * v, 0.12 + 0.15 * v, 0.5);
  }
  c_crunch(p, v) { this.one('crunch', 0.6 * v, this.a.isMine(p) ? null : p, { ref: 9, far: 240, gap: 0.09, prio: 2, send: 0.14 }); } c_glass(p, v) { this.one('glass', 0.42 * v, p && this.a.isMine(p) ? null : p, { ref: 7, far: 160, gap: 0.12, prio: 2, send: 0.18, rate: r(0.1) }); } c_bits(p, v) { this.one('bits', 0.3 * v, p, { ref: 7, far: 90, gap: 0.2 }); } c_debris(p, v) { this.one('debris', 0.4 * v, p, { ref: 9, far: 170, gap: 0.3 }); }
  c_bodyhit(p, v) { this.one('bodyhit', 0.75 * v, p, { ref: 6, far: 120, gap: 0.04, prio: 2 }); if (v > 0.55 && many(0.6)) this.one('grunt', 0.2 * v, p, { bus: 'voice', ref: 5, far: 60, wait: 0.03, gap: 0.3 }); } c_hit_body(p, v) { this.one('hit_body', 0.6 * v, p, { ref: 6, far: 90, gap: 0.03 }); } c_punch(p, v) { this.one('punch', 0.8 * v, p, { ref: 5, far: 70, prio: 2 }); if (many(0.5)) this.one('grunt', 0.16 * v, p, { bus: 'voice', ref: 5, far: 50, wait: 0.04, gap: 0.35 }); }
  c_swing(p, v) { this.one('swing', 0.32 * v, p, { ref: 4, far: 40, rate: r(0.12) }); this.one('cloth', 0.09 * v, p, { ref: 4, far: 30, prio: 0 }); } c_jump(p, v) { this.one('cloth', 0.16 * v, p, { ref: 4, far: 30 }); this.a.footstep(p, 4.5); if (many(0.35)) this.one('grunt', 0.07 * v, p, { bus: 'voice', ref: 4, far: 30, rate: 1.05 }); }
  // both feet hit the ground: the harder, the more of the body is in it
  c_footland(p, v) { this.a.footstep(p, 3 + 4 * v); setTimeout(() => this.a.footstep(p, 2.5 + 3 * v), 45); this.one('cloth', 0.08 + 0.14 * v, p, { ref: 4, far: 30 }); if (v > 0.5) this.one('bodyhit', 0.35 * (v - 0.3), p, { ref: 5, far: 60 }); if (v > 0.45) this.one('grunt', 0.16 * v, p, { bus: 'voice', ref: 4, far: 40, wait: 0.03, gap: 0.4 }); }
  c_bat(p, v) { this.one('bat', 0.75 * v, p, { ref: 6, far: 90, prio: 2 }); } c_blade(p, v) { this.one('blade', 0.6 * v, p, { ref: 5, far: 60, prio: 2 }); } c_clang(p, v) { this.one('clang', 0.55 * v, p, { ref: 7, far: 140, prio: 2, send: 0.15 }); } c_grunt(p, v) { this.one('grunt', 0.25 * v, p, { bus: 'voice', ref: 5, far: 60, gap: 0.3 }); }
  c_scream_m(p, v) { this.one('scream_m', 0.62 * v, p, { bus: 'voice', ref: 6, far: 130, gap: 0.25, send: 0.18, rate: r(0.1) }); } c_scream_f(p, v) { this.one('scream_f', 0.55 * v, p, { bus: 'voice', ref: 6, far: 140, gap: 0.25, send: 0.18, rate: r(0.1) }); }
  c_say_m(p, v, o) { this.one('say_m', 0.3 * v, p, { bus: 'voice', ref: 4, far: 45, gap: 0.2, send: 0.08, rate: r(0.07) * (o.up || 1) }); } c_say_f(p, v, o) { this.one('say_f', 0.28 * v, p, { bus: 'voice', ref: 4, far: 45, gap: 0.2, send: 0.08, rate: r(0.07) * (o.up || 1) }); }
  c_door(p, v) { this.one('door_open', 0.3 * v, p, { ref: 5, far: 50, prio: 2 }); } c_door_close(p, v, o) { this.one('door_close', 0.42 * v, p, { ref: 5, far: 60, prio: 2, rate: (o.heavy ? 0.8 : 1) * r(0.04), wait: o.wait || 0 }); } c_tyrepop(p, v) { this.one('tyrepop', 0.8 * v, this.a.isMine(p) ? null : p, { ref: 10, far: 220, prio: 3, send: 0.2 }); } c_land(p, v) { this.one('land', 0.7 * v, p, { prio: 2, gap: 0.1 }); }
  // ---------- water ----------
  c_splash(p, v) { this.one('splash', 0.42 * v, p, { ref: 6, far: 120, gap: 0.05 }); } c_splash_big(p, v) { this.one('splash_big', 0.75 * v, p, { ref: 12, far: 260, prio: 2, gap: 0.1 }); } c_stroke(p, v) { this.one('stroke', 0.24 * v, p, { ref: 4, far: 50, rate: r(0.12) }); } c_drip(p, v) { this.one('drip', 0.1 * v, p, { ref: 3, far: 25, prio: 0 }); } c_bubble(p, v) { this.one('bubble', 0.2 * v, p, { ref: 4, far: 30 }); } c_gasp(p, v) { this.one('gasp', 0.3 * v, p, { bus: 'voice', ref: 4, far: 30, prio: 2 }); }
  // ---------- police radio ----------
  c_radio(p, v) { this.one('squelch', 0.1 * v, null, { bus: 'voice', prio: 2, pan: -0.25 }); this.one('chatter', 0.085 * v, null, { bus: 'voice', prio: 2, pan: -0.25, wait: 0.16, rate: r(0.06) }); }
  // ---------- signals of the screen ----------
  ui(n, g, o) { this.one(n, g, null, { bus: 'ui', prio: 3, rate: 1, ...o }); }
  c_menu(p, v) { this.ui('ui_tick', 0.12 * v, { gap: 0.03 }); } c_checkpoint(p, v) { this.ui('ui_check', 0.2 * v); } c_pickup(p, v) { this.ui('ui_pick', 0.17 * v); } c_wanted(p, v) { this.ui('ui_wanted', 0.24 * v); } c_lost(p, v) { this.ui('ui_lost', 0.2 * v); } c_warn(p, v) { this.ui('ui_warn', 0.13 * v); } c_chime(p, v) { this.ui('ui_chime', 0.18 * v); }
  c_mission_pass(p, v) { this.ui('ui_pass', 0.34 * v); this.a.mix.duck(['music', 'engine', 'air'], 0.35, 2, 1.2); } c_wasted(p, v) { this.ui('ui_dead', 0.5 * v); this.a.mix.duck(['music', 'engine', 'world', 'air'], 0.35, 3.4, 1.6); }
  c_hit(p, v) { this.ui('ui_hit', 0.13 * v, { gap: 0.04, rate: r(0.03) }); } c_hs(p, v) { this.ui('ui_head', 0.14 * v, { gap: 0.04 }); } c_kill(p, v) { this.ui('ui_kill', 0.3 * v); } c_last(p, v) { this.ui('ui_last', 0.12 * v); } c_low(p, v) { this.ui('ui_tick', 0.07 * v, { rate: 1.25 }); } c_streak(p, v) { this.ui('ui_streak', 0.1, { rate: Math.pow(1.122, Math.min(6, v * 6)) }); } c_ring(p, v) { this.ui('ringing', 0.07 * v, { gap: 0.8 }); } c_slow(p, v) { this.ui('slowdown', 0.4 * v); }
  c_bark(p, v, o) { this.one(o.size < 0.8 ? 'bark_small' : o.size > 1.1 ? 'bark_big' : 'bark', 0.4 * v, p, { bus: 'voice', ref: 5, far: 90, send: 0.15 }); if (many(0.7)) this.one(o.size < 0.8 ? 'bark_small' : o.size > 1.1 ? 'bark_big' : 'bark', 0.36 * v, p, { bus: 'voice', ref: 5, far: 90, send: 0.15, wait: 0.24 + Math.random() * 0.12 }); } c_firework(p, v) { this.one('boom_far', 0.9 * v, p, { ref: 110, far: 2600, prio: 2, rate: r(0.12) }); }
  // ---------- rush and toys (features/rush.js, features/toys.js) ----------
  // step: how far the chain has climbed; five notes of a scale to the octave
  c_rush(p, v, o) { const s = Math.min(14, o.step || 0); this.ui('rush_note', 0.13 * v, { gap: 0.05, rate: Math.pow(2, (Math.floor(s / 5) * 12 + [0, 3, 5, 7, 10][s % 5]) / 12) }); }
  c_rush_bank(p, v) { this.ui('rush_bank', 0.17 * v); } c_rush_lost(p, v) { this.ui('rush_lost', 0.2 * v); } c_toy_new(p, v) { this.ui('toy_new', 0.34 * v); this.a.mix.duck(['music', 'engine', 'air'], 0.4, 1.6, 1); }
  c_nitro_go(p, v) { this.one('nitro_go', 0.62 * v, p && this.a.isMine(p) ? null : p, { ref: 10, far: 220, prio: 3 }); } c_nitro_end(p, v) { this.one('nitro_end', 0.4 * v, p && this.a.isMine(p) ? null : p, { ref: 9, far: 160, prio: 2 }); }
  c_spring(p, v) { this.one('spring', 0.6 * v, null, { prio: 3 }); } c_shock(p, v) { this.one('shock', 0.95 * v, null, { prio: 3, send: 0.25 }); this.a.mix.duck(['music', 'world', 'engine'], 0.35, 0.4, 0.6); } c_oil(p, v) { this.one('oil', 0.5 * v, null, { prio: 2 }); } c_tacks(p, v) { this.one('tacks', 0.42 * v, null, { prio: 2 }); }
  c_jam(p, v) { this.one('jam', 0.3 * v, null, { prio: 3 }); } c_plates(p, v) { this.one('plates', 0.42 * v, null, { prio: 3 }); }
}
