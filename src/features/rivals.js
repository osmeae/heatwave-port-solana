// RIVALS: people with a name, a voice, a colour, a vehicle and a rule of their own, who come to YOU while you roam. Three meetings each, the third one for their car.
// They use the street director (HWX.life.add), so never two things at once. Who they are and how they play: features/rivals/*.js; what they share: rivals/common.js.
//   HWX.rivals.add({ id, name, line, state(), col? })   somebody of another team on the board (police: the detective, air: the ace). state() → { won, of, text } or a string
//   HWX.rivals.message(name, text, colour)               a text message on the phone (they write after you wreck their car)
import { HWX } from '../core/hooks.js';
import { registerSave, requestSave } from '../core/save.js';
import * as C from './rivals/common.js';
import { Racer, wayThrough, findWay } from './rivals/racer.js';
import * as roxy from './rivals/roxy.js';
import * as slide from './rivals/slide.js';
import * as riptide from './rivals/riptide.js';
import * as invoice from './rivals/invoice.js';

const OWN = [roxy, slide, riptide, invoice], S = {}, others = [], sms = []; let g = null, first = 150, cur = null;
const blank = () => ({ m: 0, w: 0, l: 0, rest: 0, last: '', wrecked: 0, met: 0 }), PRIZE = Object.fromEntries(OWN.map((R) => [R.me.car.id, R.me.car])); for (const R of OWN) S[R.me.id] = blank();
const REST = { won: 330, lost: 260, fled: 200, wreck: 240, shy: 170, busted: 240 }; // seconds of play until somebody may come again

function message(name, text, col = '#ffcf4a') { sms.unshift({ name, text, col, t: Date.now() }); sms.length = Math.min(8, sms.length); if (g) { g.hud.feed(`<b style="color:${col}">${name}</b> ${text}`, 'phone', 7); g.audio.play('menu', { vol: 0.6 }); } }
const later = []; // messages that come a little later, in seconds of play
const send = (sec, r, text) => later.push({ t: sec, r, text });

// ---------- one meeting ----------
function finish(E, how) {
  const { mod: R, memo: s } = E, r = R.me, K = C.kit(); if (E.over) return; E.over = how; cur = null; C.strip.hide(); if (E.F) { E.F.drop(); E.F = null; } if (R.end) R.end(E); const lv = s.m; s.last = how; s.rest = REST[how] || 240; for (const q of Object.values(S)) q.rest = Math.max(q.rest, 95); // the others give you a moment as well
  if (how === 'won') {
    s.w++; s.l = 0; s.wrecked = 0; s.m = Math.min(3, lv + 1); const [cash, rep] = r.pay[lv]; C.speak(r, r.won[lv], 5); g.audio.play('mission_pass', {}); K.award(cash, rep, 0, `${r.first} beaten`); g.hud.big(lv === 2 ? `${r.car.name.toUpperCase()} IS YOURS` : `${r.first.toUpperCase()} BEATEN`, lv === 2 ? 'Won for good. The valet brings it any time.' : `${lv + 1} of 3`, true, 4.6); if (HWX.dares) HWX.dares.note('rival', r.id); if (lv === 2) prize(E, r);
  } else if (how === 'lost') { s.l++; C.speak(r, r.lost[lv], 5); g.audio.play('lost', {}); g.hud.big(`${r.first.toUpperCase()} WINS`, 'They will be back. So will you.', false, 3.4); send(38, r, pick2(r)); }
  else if (how === 'wreck') { s.wrecked++; send(14, r, r.hit); }
  else if (how === 'fled' && E.hello) { send(20, r, r.gone); }
  requestSave('a rival'); E.t2 = 0; E.phase = 'leave'; if (E.rv && !E.gift) E.rv.hwL = 1;
}
const pick2 = (r) => C.pick([`${r.first === 'Boris' ? 'Your receipt is attached. ' : ''}Next time bring somebody who can drive.`, 'I am nearby. I am always nearby.', 'Say when. No, wait. I say when.']);
// their car stands there with the door open: get in and it is yours. Walk away and the valet has it
function prize(E, r) { HWX.toys.win(r.car); const v = E.rv; if (!v || v.dead || r.at === 'sea') return; E.gift = v; }
function handOver(E) { const v = E.gift; E.gift = null; if (!v || v.stowed || v.dead) return; C.getOut(E, v); E.cars.splice(E.cars.indexOf(v), 1); v.hwL = 0; v.mission = false; v.hwMine = true; v.hwFoe = false; if (v.onRepair) v.onRepair(); v.health = 1000; v.fixTyres(); HWX.toys.dress(v, E.mod.me.car); if (!g.player.vehicle) g.player.lastCar = v; }

function event(R) {
  const r = R.me, id = 'rival-' + r.id;
  HWX.life.add(id, {
    at: r.at, wanted: r.wild ? [0, 2] : [0, 0],
    // somebody whose turn it is comes soon; Boris only when the city is after you
    w(c) { const s = S[r.id], lv = HWX.life.repLv(); if (first > 0 || s.rest > 0 || s.m >= 3 || lv < 1 || (r.at === 'car' && !C.myCar())) return 0; const v = C.myCar(); if (v && (v.T.tank || v.T.heavy)) return 0; if (r.wild) return HWX.life.sv.heat >= 38 || c.wanted ? 4 : 0; return s.wrecked || s.last === 'lost' ? 5 : 3.2; },
    async begin() {
      const K = C.kit(), s = S[r.id], p = g.player.renderPos, E = K.newEv(id, r.name, p.x, p.z, { ic: r.first[0], col: r.col, max: 420, far: 4000 }); Object.assign(E, { mod: R, memo: s, t1: 0 }); const bad = () => { K.endEv(E, null, 'no room'); return null; };
      if (R.begin && R.begin !== roxy.begin) { if (!R.begin(E, s)) return bad(); } else { const q = C.behind(); if (!q) return bad(); const v = K.mkCar(r.car.type, q.x, q.z, q.yaw, r.car.col); HWX.toys.dress(v, r.car); E.cars.push(v); E.rv = v; const l = C.myCar().body.linvel(); v.body.setLinvel({ x: Math.sin(q.yaw) * Math.min(22, C.hyp(l.x, l.z)), y: 0, z: Math.cos(q.yaw) * Math.min(22, C.hyp(l.x, l.z)) }, true); C.crew(E, v); }
      E.phase = r.wild ? 'play' : 'come'; if (r.wild) { cur = E; s.met++; E.hello = 1; } return E;
    },
    tick(E, dt) { try { step(E, dt); } catch (x) { console.error('[game] rival ' + r.id, x); C.kit().endEv(E, null, 'error'); } },
    clean(E) { if (!E.over && E.hello) finish(E, g.player.state === 'busted' ? 'busted' : 'fled'); else if (!E.over) { E.over = 'never met'; S[r.id].rest = Math.max(S[r.id].rest, 45); } // no room on the road, or he was gone before they said hello: nothing happened, soon again
      if (E.gift) handOver(E); if (HWX.offer.now && HWX.offer.now.id === id) HWX.offer.drop(); if (R.leaveEnd) R.leaveEnd(E); for (const v of E.cars) v.hwFoe = false; if (E.over === 'busted') send(20, r, r.bust); },
  });
}
function step(E, dt) {
  const { mod: R, memo: s } = E, r = R.me, K = C.kit(), v = C.myCar(), rv = E.rv; E.age = (E.age || 0) + dt;
  if (E.phase === 'come') { // on the way to you
    if (rv && (rv.dead || rv.health <= 1)) return finish(E, 'wreck'); if (r.at === 'car' && !v && (E.lone = (E.lone || 0) + dt) > 3) return K.endEv(E, null, 'on foot'); if (g.police.wanted) return K.endEv(E, null, 'police');
    let near; if (R.come) near = R.come(E, dt); else { near = C.shadow(E, dt); if (v) { E.x = v.group.position.x; E.z = v.group.position.z; } E.blip.x = rv.group.position.x; E.blip.z = rv.group.position.z; } if (near === null) return K.endEv(E, null, 'gone');
    E.close = near ? (E.close || 0) + dt : Math.max(0, (E.close || 0) - dt * 0.5); if (E.age > 40) return K.endEv(E, null, 'never got there'); if (E.close > 0.7 || (E.age > 24 && rv && v && rv.group.position.distanceTo(v.group.position) < 14)) { E.phase = 'talk'; E.t2 = 0; s.met++; E.hello = 1; if (rv) g.audio.horn(rv); C.speak(r, r.hello(s, v || { type: '' }), 5); }
  } else if (E.phase === 'talk') {
    if (R.come) R.come(E, dt); else { C.shadow(E, dt); if (rv && Math.abs(rv.speed) < 1 && r.id === 'kaito' && Math.random() < 0.3) C.smoke(rv); } E.t2 += dt; if (rv && (rv.dead || rv.health <= 1)) return finish(E, 'wreck'); if (g.police.wanted) { s.rest = 60; C.speak(r, 'Police. Not my kind of party. Later!', 3); return finishQuiet(E); }
    if (E.t2 > 2.6 && !E.asked && !(HWX.offer.now)) { E.asked = HWX.offer({ id: 'rival-' + r.id, now: 1, from: `<span style="color:${r.col}">${r.first}</span>`, line: r.rules[s.m], yes: r.yes[s.m], sec: 11, ok: () => !E.dead && (r.at !== 'car' || !!C.myCar()), go: () => { if (E.dead) return; if (R.start(E, s) === false) { C.speak(r, 'Not here. Find me on a longer street.', 3.4); s.rest = 60; finishQuiet(E); } else { E.phase = 'play'; cur = E; } }, pass: () => { if (!E.dead) { C.speak(r, C.pick(['Another time. I have your number.', 'Scared? I would be.', 'Think about it. Slowly, as you drive.']), 3.4); s.rest = REST.shy; finishQuiet(E); } } }); if (!E.asked && E.t2 > 12) finishQuiet(E); }
  } else if (E.phase === 'play') {
    if (rv && !r.wild && (rv.dead || rv.health <= 1)) return finish(E, 'wreck'); const how = R.tick(E, s, dt); if (how) finish(E, how);
  } else if (E.phase === 'leave') { // they stop or drive off; the car you have won stays
    E.t2 += dt; if (E.gift) { K.park(rv); if (Math.abs(rv.speed) < 1.2 && E.t2 > 1.6) { handOver(E); E.rv = null; } if (E.t2 > 14) handOver(E); return; }
    if (R.leave) { if (!E.left) { E.left = 1; R.leave(E); } if (E.t2 > 14) K.endEv(E, null, 'left'); return; }
    if (rv && !rv.dead) { const o = rv.group.position; if (!E.go || E.go.i >= E.go.pts.length - 1) { const n = g.traffic.nodes.filter((q) => { const d = C.hyp(q.x - o.x, q.z - o.z); return d > 160 && d < 420; }), t = C.pick(n), way = t && g.traffic.route(g.traffic.nearestNode(o), t); E.go = way ? { pts: K.lanePts(way, true), i: 0 } : { pts: [[o.x, o.z]], i: 0 }; } K.drive(rv, E.go, dt, 26); } for (const q of E.B || []) if (q.v !== rv && !q.v.dead) K.park(q.v);
    if (E.t2 > 9 && (E.t2 > 24 || !rv || !g.traffic.hwSeen(rv.group.position.x, rv.group.position.z, 1))) K.endEv(E, null, 'left');
  }
}
function finishQuiet(E) { E.over = 'shy'; if (E.rv) E.rv.hwL = 1; cur = null; if (HWX.offer.now && HWX.offer.now.id === 'rival-' + E.mod.me.id) HWX.offer.drop(); E.phase = 'leave'; E.t2 = 0; C.strip.hide(); }

// ---------- what the rest of the game sees ----------
HWX.rivals = {
  dev: { Racer, wayThrough, findWay }, // for the tests
  S, sms, message, OWN, prize: (id) => PRIZE[id] || null, get now() { return cur; },
  add(o) { const i = others.findIndex((x) => x.id === o.id); if (i < 0) others.push(o); else others[i] = o; },
  // for the phone: own ones and those of other teams, the same shape
  board() { return [...OWN.map(({ me: r }) => { const s = S[r.id]; return { id: r.id, name: r.name, job: r.job, col: r.col, won: s.m, of: 3, known: s.met > 0 || s.m > 0, line: s.m >= 3 ? `You drive the ${r.car.name}.` : s.met ? r.rules[s.m] : r.wild ? 'Comes when your heat is high.' : r.at === 'sea' ? 'Look for her out at sea.' : 'Will find you.', prize: s.m >= 3 ? r.car.name : '' }; }), ...others.map((o) => { let q = null; try { q = o.state && o.state(); } catch (e) {} const t = q && typeof q === 'object' ? q : { text: q }; return { id: o.id, name: String(o.name || '').toUpperCase(), job: o.job || '', col: o.col || '#8fd0ff', won: t.won || 0, of: t.of ?? 3, known: t.known !== false, line: t.text || o.line || '', prize: t.prize || '' }; })]; },
  // tests and cheats: this one comes now
  call(id) { first = 0; S[id].rest = 0; return HWX.life.start('rival-' + id); },
};

HWX.boot.push((G) => {
  g = G; C.init(G); C.strip.build(); for (const R of OWN) event(R);
  registerSave('rivals', {
    save: () => ({ first: Math.round(first), s: Object.fromEntries(Object.entries(S).map(([k, s]) => [k, { ...s, rest: Math.round(s.rest) }])), sms: sms.slice(0, 6) }), reset: () => { first = 150; for (const k in S) S[k] = Object.assign(S[k], blank()); sms.length = 0; later.length = 0; C.strip.hide(); },
    load: (d) => { first = Math.max(0, +d.first || 0); for (const k in d.s || {}) if (S[k]) for (const f in blank()) if (typeof d.s[k][f] === typeof S[k][f]) S[k][f] = d.s[k][f]; for (const k in S) S[k].m = C.cl(S[k].m | 0, 0, 3); sms.length = 0; for (const m of Array.isArray(d.sms) ? d.sms : []) if (m && typeof m.text === 'string') sms.push({ name: String(m.name || '').slice(0, 24), text: m.text.slice(0, 120), col: /^#[0-9a-f]{3,8}$/i.test(m.col) ? m.col : '#ffcf4a', t: +m.t || 0 }); },
  });
  const hit = g.onCarImpact; g.onCarImpact = function (e, dv, other) { const r = hit.apply(this, arguments); if (cur && cur.mod.impact) try { cur.mod.impact(cur, cur.memo, e, dv, other); if (other) cur.mod.impact(cur, cur.memo, other, dv * 0.8, e); } catch (x) { console.error(x); } return r; };
  const boom = g.onExplosion; g.onExplosion = function (pos, power) { const r = boom.apply(this, arguments); if (cur && cur.mod.blast) cur.mod.blast(cur, cur.memo, pos, 7 * (power || 1)); return r; };
  HWX.sub.push((x, h) => { if (cur && cur.mod.sub && !cur.dead) cur.mod.sub(cur, h); });
});
HWX.tick.push((G, dt) => {
  if (!g || !(dt > 0) || g.state !== 'play' || g.paused) return; if (HWX.life.repLv() >= 1 && first > 0) first -= dt; for (const k in S) if (S[k].rest > 0) S[k].rest -= dt;
  for (let i = later.length - 1; i >= 0; i--) if ((later[i].t -= dt) <= 0 && g.deathT === undefined) { const m = later.splice(i, 1)[0]; message(m.r.first, m.text, m.r.col); }
});
