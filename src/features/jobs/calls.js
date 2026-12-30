// The phone: jobs come to him. While he roams, somebody he knows rings every few minutes with a job that fits what he is doing (Y takes it, it begins where he is);
// story jobs come the same way, the first one early. And after a job went wrong the same voice asks at once whether he wants another go.
import { onFoot, HWX, J, g, P, at, far, rnd, hyp, draw, myCar } from './kit.js';
import { registerSave } from '../../core/save.js';
import { finished } from './story.js';

const C = (J.calls = { clock: 0, next: 95, told: 0, log: [], first: 1 }); // clock: seconds of free roaming in this session
const SV = (J.sv = { no: {}, n: 0 }); // what he said no to, how many calls there were
registerSave('jobs', { save: () => SV, reset: () => Object.assign(SV, { no: {}, n: 0 }), load: (d) => { if (d.no && typeof d.no === 'object') for (const k in d.no) if (Number.isFinite(+d.no[k])) SV.no[k] = Math.min(9, +d.no[k]); SV.n = +d.n || 0; } });

// the story, as it sounds on the phone. near: the job itself begins when he is this close to its light; without it, it begins at once and shows the way
const STORY = {
  joyride: { from: 'Mara Quell', line: '"A red Flamenco on Solana Drive, keys inside, owner at lunch. One lap?"', yes: 'Take it' },
  wheelman: { from: 'Mara Quell', line: '"The only Prototype X in the world is parked downtown. I want it. The police want it back."', yes: 'Steal it' },
  heat: { from: 'Mara Quell', line: '"Somebody sold your name to the police. They are ten seconds away. Can you run?"', yes: 'Let them come' },
  docks: { from: 'Mara Quell', line: '"Teo Varga took my docks this morning. I want them back before dinner."', yes: 'On my way', near: 170 },
  highground: { from: 'Mara Quell', line: '"Three of Varga\'s men, one plaza, one rooftop with your name on it. Bring a steady hand."', yes: 'I\'m in' },
  witness: { from: 'Inez Roca', line: '"I saw who burned the warehouse. They saw me too. Get me out of this diner, please."', yes: 'Stay there', near: 45 },
  tiderunner: { from: 'Captain Odile Marsh', line: '"A boat full of Varga\'s cash leaves the marina. I have boats too. I need a lunatic."', yes: 'Aye', near: 110 },
  skydrop: { from: 'Dr. Lena Abara', line: '"I need a heart on a hospital roof, and the lift is broken. Can you fly?"', yes: 'I can fly' },
  redeye: { from: 'Mara Quell', line: '"One plane, one pouch, seven rings of light over the city. Do not look down."', yes: 'Take off' },
  lastlevel: { from: 'Mara Quell', line: '"Varga hides an armoured car on level minus one. He has the key. You have me."', yes: 'Take it' },
  turf: { from: 'Mara Quell', line: '"Varga comes for the 5th Street plaza tonight. All of him. Hold it."', yes: 'Let him come', near: 45 },
};
const SORRY = ['"That is not how I pictured it. Another go?"', '"I told them you were good. Want another go?"', '"Nobody saw that. Well, everybody did. Another go?"', '"My cat drives better. Do you want another go?"', '"Let us call that the rehearsal. Another go?"'];

// ---------- somebody rings ----------
const ctx = () => { const v = myCar(), L = HWX.life; return { at: L.where(), car: v, fast: v ? v.T.fast || v.type === 'muscle' || v.type === 'ferrari' || v.type === 'concept' : false, sp: v ? Math.abs(v.speed) : 0, night: g().sky.hour < 6 || g().sky.hour >= 20, h: g().sky.hour, x: at().x, z: at().z, rep: L.repLv() }; };
const calm = () => { const G = g(), L = HWX.life, p = P(); return !!L.where() && !L.ev && !L.dir.busy && !HWX.offer.now && G.police.wanted === 0 && !J.run && !HWX.mis.act && !G.missions.active && !G.missions.hwAct && !HWX.mis.jobsOpen && !(L.isPhoneOpen && L.isPhoneOpen()) && !(HWX.interiors && HWX.interiors.zone) && !(HWX.swim && HWX.swim.on) && !J.way && p.health > 35 && G.deathT === undefined && !G.hud.cursor; };
function storyCall(c) {
  if (c.at === 'air') return null; const M = g().missions, L = M.defs.filter((d) => !M.done.includes(d.id) && STORY[d.id]).slice(0, 6); if (c.at === 'sea') { const d = L.find((e) => e.id === 'tiderunner'); return d || null; }
  let best = null, bs = -1; for (const d of L) { const D = d.id === 'heat' ? 250 : hyp(d.x - c.x, d.z - c.z), s = (1 / (1 + D / 350)) * (0.75 + rnd() * 0.5) / (1 + (SV.no[d.id] || 0)); if (s > bs) { bs = s; best = d; } } return best;
}
function sideCall(c) { let t = 0; const l = J.list.map((d) => { let w = J.why(d) ? 0 : (d.w ? d.w(c) : 1) / (1 + 0.7 * (SV.no[d.id] || 0)); if (w > 0 && C.log.includes(d.id)) w *= C.log.indexOf(d.id) < 2 ? 0 : 0.2; /* never the same twice in a row */ if (HWX.mis.sv.best[d.id] == null) w *= 2; t += w; return w; }); if (t <= 0) return null; let r = rnd() * t; for (let i = 0; i < l.length; i++) if ((r -= l[i]) <= 0 && l[i] > 0) return J.list[i]; return null; }
const ring = (id, from, line, yes, go) => HWX.offer({ id, from, line, yes, sec: 12, go: () => { SV.no[id] = 0; go(); }, pass: (why) => { if (why === 'no') SV.no[id] = (SV.no[id] || 0) + 1; }, ok: () => g().police.wanted === 0 && !HWX.life.ev });
C.ring = (what) => { // 'story', the id of a job, or nothing: whatever fits
  const c = ctx(), turn = C.first || C.log.slice(0, 2).every((e) => !STORY[e]); let d = what && what !== 'story' ? J.list.find((e) => e.id === what) : null, s = !d && (what === 'story' || turn) ? storyCall(c) : null; if (!d && !s) d = sideCall(c); if (!d && !s) s = storyCall(c);
  const T = HWX.life.kit.T; let done = false;
  if (s) { const o = STORY[s.id]; done = ring(s.id, o.from, o.line, o.yes, () => C.story(s, o)); } else if (d) done = ring(d.id, d.from, draw(d.id + 'call', d.calls), d.yes || 'I\'m in', () => J.start(d.id));
  if (!done) return false; HWX.life.dir.next = Math.max(HWX.life.dir.next, T + 35); g().audio.play('radio', {}); C.first = 0; SV.n++; C.log.unshift(s ? s.id : d.id); C.log.length = Math.min(C.log.length, 7); return C.log[0];
};
// a story job he said yes to: most begin at once, some wait for him at their place
C.story = (d, o = STORY[d.id] || {}) => { const M = g().missions; if (o.near && hyp(d.x - at().x, d.z - at().z) > o.near) { J.way = { d, near: o.near, t: 0 }; M.dropMark(); g().hud.maps.setMark(d.x, d.z, o.from); g().hud.maps.track(1); g().hud.big(d.title, o.from + ' is waiting', true, 3); } else M.start(d); };
const drop = () => { const w = J.way; J.way = null; if (g().hud.goal === w.goal) g().hud.goal = null; const m = g().hud.maps; if (m.mark && Math.abs(m.mark.x - w.d.x) < 1) { m.mark = null; m.path = null; m.pathT = 0; } };
function onTheWay(dt) {
  const w = J.way, G = g(), D = far(w.d); if ((w.t += dt) > 420 || G.missions.active || HWX.mis.act || !['foot', 'car', 'enter', 'down', 'craft'].includes(P().state) || !G.missions.defs.includes(w.d)) return drop();
  if (!w.goal) w.goal = { x: w.d.x, z: w.d.z, kind: 'checkpoint', text: '' }; w.goal.text = G.police.wanted ? 'Lose the police first' : `<b>${(STORY[w.d.id] || {}).from || 'Mara Quell'}</b> is waiting (${Math.round(D / 10) * 10} m)`; if (!G.hud.goal) G.hud.goal = w.goal;
  if (D < w.near && !G.police.wanted && G.deathT === undefined && (P().state === 'foot' || P().state === 'car')) { const d = w.d; drop(); G.missions.start(d); }
}

// ---------- another go ----------
let ask = null;
export function onEnd(def, ok, why) { finished(def, ok); C.next = Math.max(C.next, C.clock + (ok ? 150 : 200)); C.log = C.log.filter((e) => e !== def.id); C.log.unshift(def.id); ask = ok ? (def.more ? { def, t: -4, more: 1 } : null) : /gave up/i.test(why || '') ? null : { def, t: 0 }; }
function another(dt) {
  const G = g(); if (G.missions.active || HWX.mis.act || !(ask.more || G.missions.again || HWX.mis.again)) { ask = null; return; } if (G.deathT !== undefined || !['foot', 'car'].includes(P().state)) return void (ask.t = 0); if ((ask.t += dt) < 1.6) return; if (ask.t > 30) { ask = null; return; } // (wanted, in a shop: later or never)
  const d = ask.def, st = STORY[d.id], job = d.call; if (G.police.wanted && (!job || J.why(d))) return;
  if (ask.more) { if (HWX.offer({ id: d.id, now: 1, from: d.from, line: draw(d.id + 'more', d.more), yes: 'Next one', sec: 9, go: () => J.start(d.id) })) ask = null; return; }
  if (HWX.offer({ id: 'again', now: 1, from: job ? d.from : st ? st.from : d.name, line: job && d.sorry ? draw(d.id + 'sorry', d.sorry) : draw('sorry', SORRY), yes: 'Again', sec: 9, go: () => { if (st) { if (HWX.curtain) HWX.curtain.take(); onFoot(); } /* (a race starts in the car) */ HWX.mis.retry(); } })) { ask = null; if (G.missions.again) G.missions.again.t = 9; }
}

let slow = 0;
HWX.boot.push(() => { HWX.mis.onEnd = onEnd; });
HWX.tick.push((G, dt) => {
  if (G.state !== 'play' || !HWX.mis || !HWX.life || !HWX.life.kit) return; if (ask) another(dt); if (J.way) onTheWay(dt); if (J.off || !HWX.life.on) return;
  if (HWX.life.where() && !HWX.mis.act && !G.missions.active) C.clock += dt; if ((slow -= dt) > 0) return; slow = 0.5;
  if (!calm()) { C.still = 0; if (HWX.offer.now) C.next = Math.max(C.next, C.clock + 70); return; } C.still = (C.still || 0) + 0.5; if (C.clock < C.next || C.still < 7) return; // seven quiet seconds: not in the middle of something
  C.next = C.clock + (C.ring() ? 205 + rnd() * 50 : 12);
});
