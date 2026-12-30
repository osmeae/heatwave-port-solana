// Little scenes that make a street look lived in, near the player and never two of a kind in a row: somebody on the phone who walks into a lamp post, a quarrel that
// becomes a fight, somebody who had a drink too many at night, phones, greetings, talk one overhears; umbrellas and people under awnings when it rains.
import * as THREE from 'three';
import { HWX } from '../core/hooks.js';
import { hwPh } from '../core/vendor-hooks.js';
import { walkAs } from '../game/gaits.js';
import { mood, moodOf } from './moods.js';
import { eye } from './acts.js';

const rnd = Math.random, flat = (a, b) => Math.hypot(a.x - b.x, a.z - b.z), A = (HWX.ambient = { t: 6, n: {}, last: '', on: 1 });
let g = null, X = null, C = null, umb = null, T = 0;
const say = (p, topic, o) => HWX.talk && HWX.talk.say(p, topic, o), alone = (p) => X.free(p) && p.state === 'walk' && !p.hw && !(p.led > p.t - 1), ahead = (p, x, z) => (x - p.pos.x) * Math.sin(p.heading) + (z - p.pos.z) * Math.cos(p.heading);
const SCENES = {
  // the lamp stands near the kerb a few metres ahead of him
  lamp: { w: 1, rest: 170, go(L) { for (const p of L) { if (!p.ring || p.want > 1.6) continue; for (const l of g.world.props.lamps) { const d = Math.hypot(l.x - p.pos.x, l.z - p.pos.z); if (d < 5 || d > 13 || l.h > 11 || ahead(p, l.x, l.z) < d * 0.93) continue; if (Math.hypot(l.x - me().x, l.z - me().z) > 26) continue; X.start(p, 'lamp', { x: l.x, z: l.z }); return true; } } return false; } },
  quarrel: { w: 1, rest: 240, go(L) { for (const p of L) for (const o of L) { if (o === p || flat(o.pos, p.pos) > 11 || !p.ring || !o.ring || p.ring.b !== o.ring.b || p.c.sex !== o.c.sex) continue; X.start(p, 'quarrel', { with: o, lead: 1 }); X.start(o, 'quarrel', { with: p }); return true; } return false; } },
  drunk: { w: 2, rest: 150, ok: (h) => h >= 21 || h < 4.5, go(L) { const p = L.find((q) => q.ring && !q.drunk); if (!p || !walkAs(p.c, 'm_walk_drunk')) return false; p.drunk = 1; p.want = 0.62; p.haste = null; return true; } },
  phone: { w: 5, rest: 12, go(L) { const p = L.find((q) => q.want < 1.6 && !q.c.gesture && !q.hwDog); if (!p) return false; p.c.phone(rnd() < 0.45 ? 'text' : 'talk'); p.phoneT = p.t + 12 + rnd() * 25; if (p.c.onPhone === 'talk') p.chatty = p.t + 2; return true; } },
};
const me = () => g.player.renderPos;
function scene() {
  const h = g.sky.hour, L = g.peds.list.filter((p) => alone(p) && flat(p.pos, me()) < 32 && flat(p.pos, me()) > 5); if (!L.length) return; L.sort(() => rnd() - 0.5);
  const K = Object.keys(SCENES).filter((k) => (k === 'phone' || k !== A.last) && !(SCENES[k].next > T) && (!SCENES[k].ok || SCENES[k].ok(h))); let w = K.reduce((s, k) => s + SCENES[k].w, 0) * rnd(); for (const k of K) { if ((w -= SCENES[k].w) > 0) continue; if (SCENES[k].go(L)) { SCENES[k].next = T + SCENES[k].rest; A.last = k; A.n[k] = (A.n[k] || 0) + 1; } return; }
}
A.play = (k) => SCENES[k].go(g.peds.list.filter((p) => alone(p) && flat(p.pos, me()) < 32)); // for tests

function people(dt) {
  const q = me(), foot = g.player.state === 'foot', rain = HWX.rain ? HWX.rain.level : 0;
  for (const p of g.peds.list) {
    if (p.role !== 'civ' || !p.alive || p.brain) continue; const d = flat(p.pos, q);
    if (p.phoneT) { if (p.t > p.phoneT || p.state === 'flee' || p.act) { p.phoneT = 0; p.c.phone(null); } else if (p.c.onPhone === 'talk' && p.chatty < p.t && d < 9) { p.chatty = p.t + 9; say(p, 'walktalk', { gap: 9, far: 9 }); } }
    if (d < 45 && rnd() < dt * 0.028 && alone(p) && !p.hwDog && !p.c.gesture && !(p.haste && p.haste.t > p.t) && p.want < 2) { X.start(p, 'pause'); continue; }
    if (p.drunk && d < 12 && rnd() < dt * 0.12) say(p, 'drunk', { gap: 10, far: 12 }); if (p.drunk && p.ring && rnd() < dt * 0.5) p.oGo = 1.85 + rnd() * 1.1;
    if (p.state === 'idle' && !p.act && d < 8 && p.c.gesture && /talk|laugh/.test(p.c.gesture.name) && !/phone/.test(p.c.gesture.name) && rnd() < dt * 0.1) say(p, 'chat', { gap: 16, far: 8 });
    // a nod and a word when you come face to face, calmly
    if (foot && d < 2.6 && d > 0.8 && X.free(p) && p.state === 'walk' && !(p.metT > p.t) && Math.abs(ahead(p, q.x, q.z)) > d * 0.7 && g.player.weapon === 'fists' && !g.police.wanted) { p.metT = p.t + 60; if (rnd() < 0.55) { eye(p, q.x, q.y + 1.6, q.z, 1.4); if (rnd() < 0.3) say(p, 'hello', { gap: 30, far: 5 }); } }
    if (rain > 0.25 && p.rainD !== A.shower) { p.rainD = A.shower; wet(p); } else if (rain < 0.12 && p.umb) p.umb = 0;
  }
}
// rain: a third has an umbrella, some look for a roof, the others hurry
function wet(p) {
  const r = rnd(); if (p.umb === undefined || !p.umb) p.umb = r < 0.36 && !p.hwDog ? 1 + Math.floor(rnd() * 3) : 0; if (p.umb) return; if (r > 0.8 && alone(p) && p.ring) { const b = p.ring.b, x = p.pos.x, z = p.pos.z, m = Math.min(x - b.x0, b.x1 - x, z - b.z0, b.z1 - z), nx = m === x - b.x0 ? 1 : m === b.x1 - x ? -1 : 0, nz = nx ? 0 : m === z - b.z0 ? 1 : -1, h = g.physics.ray(x, 1.2, z, nx, 0, nz, 5, 1); if (h && h.toi > 0.6 && h.user && h.user.kind === 'building') { X.start(p, 'shelter', { x: x + nx * (h.toi - 0.42), z: z + nz * (h.toi - 0.42), h: Math.atan2(-nx, -nz) }); return; } }
  p.haste = { t: p.t + 60 + rnd() * 40, v: 1.9 + rnd() * 0.9 }; if (rnd() < 0.3) say(p, 'rain', { gap: 20, far: 16 });
}

// ---------------------------------------------------------------- umbrellas: one draw call per colour, for full and cheap people alike, only while it rains
function umbrellas() {
  const N = hwPh() ? 24 : 90, geo = (hex) => { const c = new THREE.Color(hex), P = [], K = [], I = [], n = 8, tri = (a, b, d) => { I.push(a, b, d); }, put = (x, y, z, k = 1) => { P.push(x, y, z); K.push(c.r * k, c.g * k, c.b * k); return P.length / 3 - 1; }; const rings = [[0.0, 0.3], [0.24, 0.27], [0.42, 0.17], [0.52, 0.03]]; for (const s of [1, 0]) for (let i = 0; i < n; i++) for (let r = 0; r < 3; r++) { const a = (i / n) * 6.2832, b = ((i + 1) / n) * 6.2832, [R0, y0] = rings[r], [R1, y1] = rings[r + 1], k = (s ? 0.92 + 0.16 * (i % 2) : 0.42), o = s ? 0 : -0.012, A0 = put(Math.sin(a) * R0, y0 + o, Math.cos(a) * R0, k), B0 = put(Math.sin(b) * R0, y0 + o, Math.cos(b) * R0, k), A1 = put(Math.sin(a) * R1, y1 + o, Math.cos(a) * R1, k), B1 = put(Math.sin(b) * R1, y1 + o, Math.cos(b) * R1, k); if (s) { tri(A0, A1, B1); if (r) tri(A0, B1, B0); } else { tri(A0, B1, A1); if (r) tri(A0, B0, B1); } } for (const [x, z] of [[0.008, 0], [-0.008, 0.008], [-0.008, -0.008]]) { const u = put(x, 0.3, z, 0), l = put(x, -0.55, z, 0), u2 = put(z, 0.3, x + 0.008, 0), l2 = put(z, -0.55, x + 0.008, 0); tri(u, l, l2); tri(u, l2, u2); tri(u, l2, l); tri(u, u2, l2); } const G = new THREE.BufferGeometry(); G.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); G.setAttribute('color', new THREE.Float32BufferAttribute(K, 3)); G.setIndex(I); G.computeVertexNormals(); return G; };
  const mat = HWX.life.kit.paint(); umb = [0x20242b, 0xb8343a, 0x2f6f9e].map((c) => { const m = new THREE.InstancedMesh(geo(c), mat, N); m.count = 0; m.frustumCulled = false; m.castShadow = false; m.visible = false; m.name = 'umbrella'; g.engine.scene.add(m); return m; }); umb.N = N;
}
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3(1, 1, 1);
function shade() {
  const rain = HWX.rain ? HWX.rain.level : 0; if (rain > 0.25 && !(A.lv > 0.25)) A.shower = (A.shower || 0) + 1; A.lv = rain; if (rain < 0.05 && !(umb && umb[0].visible)) return; if (!umb) umbrellas(); for (const m of umb) m.count = 0;
  const put = (k, x, y, z, h, v) => { const m = umb[k - 1]; if (m.count >= umb.N) return; _e.set(0.1 + Math.min(0.2, v * 0.06), h, 0, 'YXZ'); _m.compose(_p.set(x, y, z), _q.setFromEuler(_e), _s); m.setMatrixAt(m.count++, _m); };
  for (const p of g.peds.list) { const c = p.c; if (!p.umb || !p.alive || p.state === 'down' || c.ragdoll) continue; const ok = !p.act && p.state !== 'flee' && !c.gesture; if (!ok) { if (moodOf(c) === 'hold') mood(c, null); continue; } if (moodOf(c) !== 'hold') mood(c, 'hold', null, 0); const h = p.heading, s = Math.sin(h), o = Math.cos(h), z = c.size || 1; put(p.umb, p.pos.x + s * 0.2 - o * 0.17, p.pos.y + 1.83 * z, p.pos.z + o * 0.2 + s * 0.17, h, p.speed); }
  if (C && C.on) for (const a of C.ag) { if (!a.on || a.dd > 95) continue; if (a.rainG !== a.gen || a.rainD !== A.shower) { a.rainG = a.gen; a.rainD = A.shower; a.umb = rnd() < 0.36 ? 1 + Math.floor(rnd() * 3) : 0; } if (!a.umb || a.out || a.fl > 0) continue; const s = Math.sin(a.h), o = Math.cos(a.h); put(a.umb, a.x + s * 0.16 - o * 0.1, a.y + 1.8 * a.sc, a.z + o * 0.16 + s * 0.1, a.h, a.v); }
  const on = rain > 0.12; for (const m of umb) { m.visible = on && m.count > 0; if (m.visible) m.instanceMatrix.needsUpdate = true; } if (!on) for (const p of g.peds.list) if (p.umb) { p.umb = 0; if (moodOf(p.c) === 'hold') mood(p.c, null); }
}

HWX.boot.push((g0) => { g = g0; X = HWX.acts; C = HWX.crowd; SCENES.quarrel.next = 50 + rnd() * 200; SCENES.lamp.next = 30 + rnd() * 120; });
HWX.tick.push((g0, dt) => {
  if (!X || !A.on || g0.state !== 'play') return; g = g0; T += dt; shade(); if ((A.pt = (A.pt || 0) - dt) <= 0) { A.pt = 0.2; people(0.2); }
  if ((A.t -= dt) <= 0) { A.t = 3.5 + rnd() * 4; if (!g.police.wanted && g.player.state !== 'dead' && !(HWX.interiors && HWX.interiors.zone)) scene(); }
});
