// What the pilots of the other aircraft do: one small function per manoeuvre. Each looks at the picture `K` of the fight and says where to (B.want) and how fast (B.v); airpilot.js flies it.
//   he behind them     straight weave breaks zigzag barrel climb loop dive route brake flee      they get away from him, each in a way he can see and answer
//   they behind him    swing stalk gun over dazed     come round, send a missile, shoot, fly past him when he turns hard or brakes, and are easy to hit for a moment
//   from the front     merge joust              head on, guns firing, past him by some fifty metres
//   in between         front wing               back to a place in front of him; beside him where he sees them
//   for a helicopter   cross                    to and fro in front of it: a jet cannot be as slow as it is
import * as THREE from 'three';
import { clamp, angWrap } from '../core/utils.js';
import { ahead as roofsAhead } from './airpilot.js';
import { find, nearest, point } from './airroutes.js';

const V = () => new THREE.Vector3(), _d = V(), _p = V(), _u = V(), UP = new THREE.Vector3(0, 1, 0), rnd = Math.random, HOME = { x: -250, z: -150 }, SPEED = 112; // m/s they like to fight at: turns stay small, the city stays near
export const newPicture = () => ({ me: V(), vel: V(), F: V(), R: V(), h: 0, vm: 0, d: 0, along: 0, lat: 0, ahead: 0, k: 0, bend: 0, slowing: 0, slow: false, u: V() });
// where is it, seen from him, and where is he, seen from it
export function picture(K, p) { const B = p.bot; _d.copy(p.pos).sub(K.me); K.d = _d.length() || 1; K.along = _d.x * K.F.x + _d.z * K.F.z; K.lat = _d.dot(K.R); K.u.copy(_d).divideScalar(K.d); K.ahead = K.vm > 25 ? K.u.dot(K.vel) / K.vm : K.along / K.d; K.k = -K.u.dot(B.dir); return K; }

// ---------- tools ----------
const heading = (B, yaw, climb) => { const c = Math.cos(climb); B.want.set(Math.sin(yaw) * c, Math.sin(climb), Math.cos(yaw) * c); };
const yawOf = (v) => Math.atan2(v.x, v.z);
const level = (p, alt) => clamp((alt - p.pos.y) * 0.007, -0.42, 0.42); // climb or dive towards a height
const chase = (B, K, gap = B.gap) => clamp(SPEED * 0.65 + K.vm * 0.35 + (gap - K.d) * 0.55, 74, 235); // never far ahead of him, never caught
const pull = (B, a) => B.want.copy(B.dir).multiplyScalar(Math.cos(a)).addScaledVector(B.up, Math.sin(a)); // nose up, seen from the cockpit
// flies to a place that moves along with him. rel: how much faster than he
function to(p, B, K, x, y, z, rel = 120, gain = 0.6) { _d.set(x - p.pos.x, y - p.pos.y, z - p.pos.z).multiplyScalar(gain); const l = _d.length(); if (l > rel) _d.multiplyScalar(rel / l); _d.add(K.vel); let s = _d.length(); const least = B.move === 'swing' ? 54 : 74; if (s < least) { _d.addScaledVector(K.F, least - s); s = _d.length() || 1; } B.want.copy(_d).divideScalar(s); B.v = clamp(s, least, 245); }
const beside = (p, B, K, fwd, side, up, rel, gain) => to(p, B, K, K.me.x + K.F.x * fwd + K.R.x * side, Math.max(38, K.me.y + up), K.me.z + K.F.z * fwd + K.R.z * side, rel, gain);
// straight away from him: he sees it stand still in the sky, and his nose catches up
const away = (p, B, K, alt) => { _d.set(K.u.x, 0, K.u.z).normalize(); const f = Math.hypot(p.pos.x - HOME.x, p.pos.z - HOME.z); if (f > 500) { const w = Math.min(0.85, (f - 500) / 700); _d.x += ((HOME.x - p.pos.x) / f) * w; _d.z += ((HOME.z - p.pos.z) / f) * w; _d.normalize(); } /* (never out to the edge of the map) */ const c = level(p, alt); B.want.set(_d.x * Math.cos(c), Math.sin(c), _d.z * Math.cos(c)); };
// a run starts: roughly on along his heading, a little towards the middle of the town, at a height where one sees something
function run(p, B) { const y = yawOf(B.dir), away = Math.hypot(p.pos.x - HOME.x, p.pos.z - HOME.z), c = Math.atan2(HOME.x - p.pos.x, HOME.z - p.pos.z); { const k = clamp((away - 200) / 700, 0, 1); B.h = y + clamp(angWrap(c - y) * 0.9 * k, -0.35 - 0.9 * k, 0.35 + 0.9 * k); } B.alt = p.pos.y > 260 ? 130 + rnd() * 60 : 75 + rnd() * 130; B.side = away > 900 ? (angWrap(c - y) > 0 ? 1 : -1) : rnd() < 0.5 ? 1 : -1; }

export const MOVES = {
  // ---------- he is behind them ----------
  straight: { sec: 3.4, begin: run, fly(p, B, K) { heading(B, B.h + Math.sin(B.mt * 5) * 0.05, level(p, B.alt)); B.v = chase(B, K, B.gap - 20); B.rate = 0.4; } }, // frozen with fear
  weave: { sec: 5.5, begin: run, fly(p, B, K) { heading(B, B.h + B.side * Math.sin(B.mt * 1.5) * 0.55, level(p, B.alt) + 0.1 * Math.sin(B.mt * 1.1)); B.v = chase(B, K); B.rate = 0.62 * B.quick; } },
  breaks: { sec: 3.2, begin: run, fly(p, B, K) { heading(B, yawOf(B.dir) + B.side * 1.1, level(p, B.alt)); B.v = chase(B, K, B.gap - 15); B.rate = 0.68 * B.quick; } },
  zigzag: { sec: 6.4, begin: run, fly(p, B, K) { const s = Math.floor(B.mt / 1.6) % 2 ? -B.side : B.side; heading(B, B.h + s * 0.95, level(p, B.alt)); B.v = chase(B, K, B.gap - 35); B.rate = 0.95 * B.quick; } },
  barrel: { sec: 3.3, begin(p, B) { run(p, B); }, fly(p, B, K) { const a = B.mt * 4.3 * B.side; B.spin = B.mt < 2.9 ? 4.3 * B.side : 0; heading(B, B.h + 0.3 * Math.cos(a), level(p, B.alt) * 0.5 + 0.28 * Math.sin(Math.abs(a))); B.v = chase(B, K); B.rate = 1; } },
  climb: { sec: 4.6, begin(p, B) { run(p, B); B.alt += 60; }, fly(p, B, K) { if (B.mt < 1.7) heading(B, B.h, 0.95); else heading(B, B.h + B.side * 1.5, -0.45); B.v = chase(B, K, B.gap - 30); B.rate = 0.9 * B.quick; } }, // up, over the top and down again to the other side
  dive: { sec: 5, begin(p, B) { run(p, B); B.alt = 42; }, fly(p, B, K) { heading(B, B.h + B.side * Math.sin(B.mt * 1.8) * 0.3, clamp((B.alt - p.pos.y) * 0.012, -0.8, 0.3)); B.v = chase(B, K) + 8; B.rate = 0.7 * B.quick; } },
  loop: { sec: 8.5, next: 'swing', ok: (p) => p.pos.y < 420, begin(p, B) { run(p, B); B.round = 0; }, fly(p, B, K, dt) { B.round += B.w.length() * dt; if (B.round < 5.7) { pull(B, 1.1); B.v = B.round < 3 ? 108 : 92; B.rate = 1.05; } else return K.along < 0 ? 'gun' : 'front'; } }, // he flies on, it comes out behind him
  brake: { sec: 3.2, ok: (p, B, K) => K.d < 260 && K.vm > 85, begin(p, B) { run(p, B); B.brakes = 52; B.puff = 1; }, fly(p, B, K) { heading(B, B.h, 0.16); B.v = 62; B.rate = 0.5; if (K.along < -50 && K.k > 0.3) return 'gun'; } }, // he shoots past and has it behind him
  route: { sec: 60, ok(p, B, K) { return K.d < 520 && !!(B.path = find(p.pos, B.dir, B.path, rnd)); }, begin(p, B) { B.ps = 0; B.on = false; }, fly: follow },
  flee: { sec: 7, begin(p, B) { run(p, B); B.alt = 60; }, fly(p, B, K) { heading(B, B.h + Math.sin(B.mt * 2.2) * 0.22, level(p, B.alt)); B.v = chase(B, K, B.gap - 30); B.rate = 0.45; } }, // hit badly: just away from here
  // ---------- they are behind him ----------
  swing: { sec: 12, next: 'front', begin(p, B, K) { B.side = K.lat > 0 ? 1 : -1; B.launch = 0; }, fly(p, B, K) { // round behind him, wide enough for him to see it go. Whoever has a missile left stops farther back and sends it first
    const back = B.rockets > 0 ? 400 : 230; if (K.along > 30) { _p.copy(K.me).addScaledVector(K.vel, clamp(K.d / (K.vm + B.s), 0, 2)).addScaledVector(K.R, B.side * 105); _p.y = Math.max(45, _p.y + 14); B.want.copy(_p.sub(p.pos)).normalize(); B.v = 128; B.rate = 1.05; return; } /* back past him on one side … */
    beside(p, B, K, -back, B.side * (K.along > -70 ? 105 : 25), 16, 135, 0.7) /* … and round behind him */; B.rate = 1; if (K.along < -60 && Math.abs(K.lat) < 170) { if (back < 300) { if (K.along < -110 && B.dir.dot(K.F) > 0.6) return 'gun'; } else if (K.along < -260) return 'stalk'; } } },
  stalk: { sec: 3.4, next: 'gun', begin(p, B) { B.sent = 0; }, fly(p, B, K) { _p.copy(K.me).addScaledVector(K.vel, 0.6); B.want.copy(_p.sub(p.pos)).normalize(); B.v = clamp(K.vm + 12, 80, 240); B.rate = 0.9; if (K.d > 950) return 'front'; if (!B.sent) { if (K.k > 0.96) B.launch = 1; } else if (B.mt > B.sent + 1.4) return 'gun'; } },
  gun: { sec: 6.5, next: 'over', begin(p, B) { B.hard = 0; }, fly(p, B, K, dt) {
    _p.copy(K.me).addScaledVector(K.vel, K.d / 900); B.want.copy(_p.sub(p.pos)).normalize(); B.v = clamp(K.vm + (K.d - 185) * 0.5, 76, 240); B.rate = 0.62 * B.quick; B.shoot = B.mt > 0.5;
    B.hard = Math.abs(K.bend) > 0.4 && K.d < 420 ? B.hard + dt : Math.max(0, B.hard - dt); if (K.d > 950) return 'front'; if (B.hard > 0.75 || (K.slowing > 9 && B.mt > 0.8 && K.d < 330) || (K.k < 0.1 && B.mt > 1)) { B.fooled = 1; return 'over'; } } },
  over: { sec: 6, next: 'front', begin(p, B, K) { B.side = K.lat > 0 ? 1 : -1; }, fly(p, B, K) { beside(p, B, K, 210, B.side * (K.along < 60 ? 48 : 20), 7, 115, 0.8); B.rate = 0.85; if (K.along > 95) return B.fooled ? 'dazed' : 'front'; } }, // past him, close enough to read the number
  dazed: { sec: 3, begin: run, fly(p, B, K) { heading(B, B.h, level(p, p.pos.y)); B.v = chase(B, K, B.gap - 25); B.rate = 0.35; B.fooled = 0; } },
  // ---------- from the front ----------
  merge: { sec: 11, next: 'front', begin(p, B) { B.side = rnd() < 0.5 ? 1 : -1; }, fly(p, B, K) { _p.copy(K.me).addScaledVector(K.vel, clamp(K.d / (K.vm + B.s), 0, 2.5)).addScaledVector(K.R, B.side * 46); if (K.slow && K.d > 240) { const w = clamp(K.d / 600, 0.4, 1); _p.addScaledVector(K.R, Math.sin(B.mt * 1.7) * 230 * w).y += Math.cos(B.mt * 1.2) * 120 * w; } /* a helicopter only has to point at it: it comes in waves */ _p.y = Math.max(45, _p.y + 12); B.want.copy(_p.sub(p.pos)).normalize(); B.v = 140; B.rate = K.d > 260 ? 0.8 : 0.12; B.shoot = !B.quiet && K.d > 230 && K.d < 760; if (K.along < 30) return 'front'; } },
  joust: { sec: 13, next: 'front', begin(p, B) { B.far = false; B.sent = 0; }, fly(p, B, K) { // away in front of him, round, and back at him, guns first
    if (!B.far) { beside(p, B, K, 900, B.side * 200, 40, 150, 0.7); B.rate = 0.8; if (K.d > 620 && K.along > 450) { B.far = true; B.side = rnd() < 0.5 ? 1 : -1; } return; }
    MOVES.merge.fly(p, B, K); B.rate = K.d > 260 ? 1 : 0.12; if (K.along < 30) return 'front'; } },
  // ---------- in between ----------
  front: { sec: 12, next: 'weave', fly(p, B, K) {
    if (K.ahead > 0.3 && K.d < 620 && K.along > 40) { away(p, B, K, 150); B.v = chase(B, K); } // already on that side: straight away from him, so that his nose comes round to it by itself
    else { const past = K.along < 75; if (past && Math.abs(K.lat) > 20) B.side = K.lat > 0 ? 1 : -1; beside(p, B, K, B.gap * 1.1, B.side * (past ? 66 : 14), clamp(150 - K.me.y, -45, 40), 130, 0.65); }
    B.rate = 1; if (K.ahead > 0.93 && K.d < B.gap * 2.3) return 'pick'; } },
  wing: { sec: 1e9, fly(p, B, K) { const t = B.t * 0.7 + B.side; beside(p, B, K, 290 + 40 * Math.sin(t * 0.6), B.side * (K.along < 80 ? 190 : 150 + 45 * Math.sin(t)), 26 + 16 * Math.sin(t * 1.3), 120, 0.5); B.rate = 0.7; } },
  cross: { sec: 6, next: 'pass', fly(p, B, K) { if (K.lat * B.side > 190) B.side *= -1; _p.copy(K.me).addScaledVector(K.F, 235).addScaledVector(K.R, B.side * 330); _p.y = Math.max(45, K.me.y + 12 + 34 * Math.sin(B.t * 0.9 + B.side) + (B.jink > 0 ? 95 * B.dodge : 0)); B.want.copy(_p.sub(p.pos)).normalize(); B.v = B.jink > 0 ? 118 : 86; B.rate = 1.05; } },
  pass: { sec: 12, next: 'cross', begin(p, B) { B.far = false; B.sent = 0; }, fly(p, B, K) { if (!B.far) { _p.copy(K.me).addScaledVector(K.F, 900).addScaledVector(K.R, B.side * 120); _p.y = K.me.y + 70; B.want.copy(_p.sub(p.pos)).normalize(); B.v = 165; B.rate = 1; if (K.d > 700) B.far = true; return; } MOVES.merge.fly(p, B, K); B.v = 105; B.rate = K.d > 170 ? 1 : 0.12; if (!B.sent && K.k > 0.95 && K.d > 420) B.launch = 1; if (K.along < 20) return 'cross'; } },
  escort: { sec: 1e9, fly() {} }, // whoever sent it flies it (B.lead)
  home: { sec: 1e9, fly(p, B, K) { B.want.set(p.pos.x - K.me.x, 0.12 * K.d + 60, p.pos.z - K.me.z).normalize(); B.v = 235; B.rate = 0.6; } }, // it is over: away from him
};

// along one of the low ways (airroutes.js): first over the roofs until it flies right above it, then down into it and from point to point
function follow(p, B, K) {
  const r = (B.path ||= find(p.pos, B.dir, null, rnd)); if (!r) return 'pick'; if (!B.on) { const n = nearest(r, p.pos), k = B.dir.x * n.x + B.dir.z * n.z; if (B.mt > 9 || r.len - n.s < 450) return 'pick'; if (n.off < 9 && k > 0.97) { B.on = true; B.ps = Math.max(0, n.s); } point(r, n.s + 95 + n.off * 0.9, _p); _p.y = Math.max(_p.y, Math.min(p.pos.y, 170)); }
  else { const x = point(r, B.ps, _p).x, y = _p.y, z = _p.z; point(r, B.ps + 5, _u); _u.x -= x; _u.y -= y; _u.z -= z; B.ps += Math.max(0, ((p.pos.x - x) * _u.x + (p.pos.y - y) * _u.y + (p.pos.z - z) * _u.z) / 5); if (B.ps > r.len - 90) return 'pick'; point(r, B.ps + 34 + B.s * 0.28, _p); }
  B.low = B.on; B.want.copy(_p.sub(p.pos)).normalize(); B.rate = 1.05; B.v = clamp(chase(B, K, B.gap - 10), 84, 150);
}

export function begin(p, name, K) { const B = p.bot, M = MOVES[name]; B.move = B.mode = name; B.mt = 0; B.spin = 0; B.brakes = 0; B.low = false; B.shoot = false; if (M.begin) M.begin(p, B, K); }
// the next thing to do while he is behind them: what this pilot likes, but never the same twice
export function pick(p, K) { const B = p.bot, L = Object.entries(B.moves).filter(([m]) => m !== B.last && (!MOVES[m].ok || MOVES[m].ok(p, B, K))); let s = 0; for (const [, w] of L) s += w; let r = rnd() * s; for (const [m, w] of L) if ((r -= w) <= 0) { B.last = m; return m; } return L.length ? L[0][0] : 'weave'; }

// over the roofs, not into the ground
function room(p, B) {
  if (B.low) return; const need = Math.max(B.floor || 38, roofsAhead(p, B, 3.4) + 30), y = p.pos.y + B.want.y * B.s * 1.6; if (y < need) { B.want.y = Math.max(B.want.y, clamp((need - p.pos.y) * 0.022 + 0.06, -0.12, 0.95)); B.rate = Math.max(B.rate, 0.9); } if (p.vel.y < -8 && p.pos.y + p.vel.y * (1 - B.dir.y) < need - 12) { B.want.set(B.dir.x, 0.5, B.dir.z); B.rate = 1.05; } /* diving at the ground: up, whatever else it wanted */ if (p.pos.y > 900) B.want.y = Math.min(B.want.y, -0.15);
}
// one frame of thinking. Returns the name of the move that has just begun, or ''
export function think(p, K, dt) {
  const B = p.bot, M = MOVES[B.move]; B.shoot = false; if (B.lead) { B.spin = 0; B.low = false; B.lead(p, B, K, dt); room(p, B); B.want.normalize(); return ''; } /* an event leads it (features/air) */ let n = M.fly(p, B, K, dt); if (!n && B.mt > M.sec) n = M.next || 'pick';
  // he has lost it from his sights: it does not wait for him, but it flies more away from him than across, so that a good turn brings it back. Beginners do that a lot, the ace hardly
  if (M.begin === run || B.move === 'barrel' || B.move === 'climb' || B.move === 'dive') { const e = clamp((0.94 - K.ahead) * 2.4 * (B.easy ?? 1), 0, 0.85); if (e > 0 && K.d < 700) { _u.copy(B.want); const y = _u.y; away(p, B, K, B.alt || 130); B.want.y = y; B.want.lerp(_u, 1 - e).normalize(); } }
  room(p, B); // not into the roofs or the ground, and not into him
  if (K.d < 330 && B.move !== 'home') { _d.copy(K.me).sub(p.pos); _u.copy(K.vel).sub(p.vel); const t = clamp(-_d.dot(_u) / (_u.lengthSq() || 1), 0, 2.2), q = _d.addScaledVector(_u, t).length(); if (q < 38 && t > 0) { _d.y *= 0.4; if (q < 8) _d.copy(K.R).multiplyScalar(-B.side || 1); B.want.addScaledVector(_d.normalize(), -(1.5 - q / 38) * (t < 1 ? 1.2 : 0.7)); B.rate = 1.05; } }
  B.want.normalize(); return n || '';
}
void UP;
