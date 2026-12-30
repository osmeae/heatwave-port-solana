// How fast somebody walks, and how: strollers, ordinary walkers, people in a hurry. Everybody walked with the same recording at nearly the same speed; now each has one that was
// recorded at about his own speed, so that slow people do not move in slow motion and quick ones do not slide.
const WALKS = {
  m: ['m_walk_stroll_01', 'm_walk_stroll_02', 'm_walk_slow_01', 'm_walk_slow_02', 'm_walk_neutral_01', 'm_walk_neutral_02', 'm_walk_neutral_03', 'm_walk_cool_01', 'm_walk_cool_02', 'm_walk_fast_01', 'm_walk_fast_02'],
  f: ['f_walk_stroll_01', 'f_walk_stroll_02', 'f_walk_slow_01', 'f_walk_neutral_01', 'f_walk_neutral_02', 'f_walk_neutral_03', 'f_walk_self-assured', 'f_walk_cool_01', 'f_walk_fast_01'],
};
export function pace(r = Math.random, beach = false) {
  const k = r(), u = r(); if (beach) return k < 0.45 ? 0.72 + u * 0.25 : 1 + u * 0.35;
  return k < 0.15 ? 0.76 + u * 0.2 : k < 0.3 ? 0.98 + u * 0.14 : k < 0.8 ? 1.16 + u * 0.3 : 1.5 + u * 0.32;
}
// picks a recording for this speed: one of the three that come closest
export function gait(c, speed, r = Math.random) {
  if (c.oneWalk || !(speed > 0.5) || speed > 2.2) return; const L = [];
  for (const n of WALKS[c.sex]) { const k = c.lib.clip(n); if (k && k.speed) L.push(k); } if (!L.length) return; // (the gestures arrive a little later than the first people)
  L.sort((a, b) => Math.abs(Math.log(a.speed / speed)) - Math.abs(Math.log(b.speed / speed))); const near = L.filter((k, i) => i < 3 && Math.abs(Math.log(k.speed / speed)) < 0.32), k = (near.length ? near : L)[Math.floor(r() * Math.max(1, near.length))]; c.clips.walk = k;
}
export function walkAs(c, name) { const k = c.lib.clip(name); if (k) { c.clips.walk = k; c.oneWalk = true; } return !!k; }
// a recorded gesture by the end of its name ('_take_picture'): the one of somebody of the same sex if there is one, else the other
export const gesture = (c, tail, fade = 0.4) => c.playGesture('m' + tail, true, fade) || c.playGesture('f' + tail, true, fade);
// somebody who strolls and suddenly has to hurry changes his walk: with the long slow steps of the stroll his feet would slide
export function fit(c, speed) {
  const k = c.clips.walk; if (c.oneWalk || !k) return;
  if (speed > k.speed * 1.5 && k.speed < 1.5) { const f = c.lib.clip(c.sex + '_walk_fast_01'); if (f && f !== k) { c.slowWalk ||= k; c.clips.walk = f; } } else if (c.slowWalk && speed > 0.3 && speed < c.slowWalk.speed * 1.3) { c.clips.walk = c.slowWalk; c.slowWalk = null; }
}
