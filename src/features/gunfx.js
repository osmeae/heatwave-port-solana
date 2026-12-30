// What heavy weapons look like: glowing shells that really fly, the fire at a muzzle and behind a rocket, and what a hit throws up (sand, dust,
// sparks, water). Army aircraft (airarms.js), tanks (tank.js) and missiles (ordnance.js) use it. All lines of fire are one mesh, made once.
//   HWX.gunfx.bolt(from, dir, dist, { speed, len, w, hue, hit, to })   a shell flies and calls hit() where it arrives; to(): the place moves (an aircraft)
//   HWX.gunfx.flash(pos, dir, size, live)                          fire at a muzzle for one shot; live: pos and dir are followed while it burns
//   HWX.gunfx.streak(a, b, w, hue, alpha)                          a line of fire for this one picture, bright at b
//   HWX.gunfx.hit(pos, n, kind, k)                                 one shell arrives; kind: sand, grass, stone, metal, water
//   HWX.gunfx.burst(pos, n, kind, k)                               a rocket or a tank shell arrives (on top of the explosion itself)
//   HWX.gunfx.fireball(pos, vel, k)                                an aircraft blows up in the air
import * as THREE from 'three';
import { HWX } from '../core/hooks.js';
import { GROUPS } from '../world/physics.js';

const MAX = 110, ROWS = 4, V3 = ROWS * 3, P = new Float32Array(MAX * V3 * 3), C = new Float32Array(MAX * V3 * 4), rnd = Math.random, V = () => new THREE.Vector3();
const HUE = [[8, 2.1, 0.16], [12, 7, 2.4], [8, 0.9, 0.12], [11, 5.2, 1.2]]; // shell, fire at the muzzle, shell of the enemy, rocket
const AT = [0, 0.5, 0.92, 1], AL = [0, 0.5, 1, 0], WI = [0.45, 0.8, 1, 0.3]; // along a line of fire: place, brightness, width
const bolts = Array.from({ length: 64 }, () => ({ on: false, p: V(), d: V(), D: 0, s: 0, v: 0, L: 0, w: 0, c: 0, hit: null, to: null })), fires = Array.from({ length: 6 }, () => ({ t: 0, p: V(), d: V(), size: 1, roll: 0, live: null })), now = Array.from({ length: 24 }, () => ({ a: V(), b: V(), w: 0, c: 0, k: 0 }));
const _a = V(), _b = V(), _u = V(), _v = V(), _o = new THREE.Object3D(); let mesh = null, n = 0, nNow = 0, iB = 0, iF = 0, cx = 0, cy = 0, cz = 0, px = 0.001;
const F = (HWX.gunfx = { bolts, fires, shown: 0, flashes: 0, hits: 0 }); // shown, flashes, hits: what the last picture really contains, for the tests

function build(g) {
  const G = new THREE.BufferGeometry(), I = []; for (let q = 0; q < MAX; q++) for (let r = 0; r < ROWS - 1; r++) for (let c = 0; c < 2; c++) { const a = q * V3 + r * 3 + c; I.push(a, a + 1, a + 4, a, a + 4, a + 3); }
  G.setAttribute('position', new THREE.BufferAttribute(P, 3).setUsage(THREE.DynamicDrawUsage)); G.setAttribute('color', new THREE.BufferAttribute(C, 4).setUsage(THREE.DynamicDrawUsage)); G.setIndex(I); G.setDrawRange(0, 0);
  mesh = new THREE.Mesh(G, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false })); mesh.frustumCulled = false; mesh.renderOrder = 11; mesh.visible = false; mesh.name = 'gunfx'; g.engine.scene.add(mesh); F.mesh = mesh;
}
// one line of fire from a (dark) to b (bright), turned to the camera and never thinner than it can be seen
function put(a, b, w, c, k, min = 2.6) {
  if (n >= MAX) return; const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, mx = (a.x + b.x) / 2 - cx, my = (a.y + b.y) / 2 - cy, mz = (a.z + b.z) / 2 - cz; let sx = dy * mz - dz * my, sy = dz * mx - dx * mz, sz = dx * my - dy * mx; const l = Math.hypot(sx, sy, sz) || 1; sx /= l; sy /= l; sz /= l;
  const H = HUE[c], o = n * V3; for (let r = 0; r < ROWS; r++) {
    const t = AT[r], x = a.x + dx * t, y = a.y + dy * t, z = a.z + dz * t, h = Math.max(w, min * px * Math.hypot(x - cx, y - cy, z - cz)) * WI[r], al = AL[r] * k;
    for (let e = 0; e < 3; e++) { const i = (o + r * 3 + e) * 3, j = (o + r * 3 + e) * 4, q = (e - 1) * h; P[i] = x + sx * q; P[i + 1] = y + sy * q; P[i + 2] = z + sz * q; C[j] = H[0]; C[j + 1] = H[1]; C[j + 2] = H[2]; C[j + 3] = e === 1 ? al : 0; }
  } n++;
}
F.bolt = (from, dir, dist, o = {}) => { const b = bolts[(iB = (iB + 1) % bolts.length)]; if (b.on && b.hit) b.hit(); b.on = true; b.p.copy(from); b.d.copy(dir); b.D = dist; b.v = o.speed || 600; b.s = b.v * 0.012 * rnd(); b.L = o.len || 20; b.w = o.w || 0.075; b.c = o.hue || 0; b.hit = o.hit || null; b.to = o.to || null; };
F.flash = (pos, dir, size = 1, live = false) => {
  let f = live && fires.find((q) => q.live === pos); if (!f) f = fires[(iF = (iF + 1) % fires.length)]; f.t = 0.05; f.p.copy(pos); f.d.copy(dir); f.live = live ? pos : null; f.liveD = live ? dir : null; f.size = size; f.roll = rnd() * 6.28;
  HWX.g.fx.add.emit(_a.copy(pos).addScaledVector(dir, 0.3 * size), F.carry || _b.set(0, 0, 0), 0.09, 3.7 * size, 0.6, [1.5, 0.6, 0.15, 0.85], [0.8, 0.28, 0.05, 0.2], 0); // the glow round it: seen past the nose of the aircraft too
};
F.streak = (a, b, w, hue = 3, k = 1) => { if (nNow >= now.length) return; const q = now[nNow++]; q.a.copy(a); q.b.copy(b); q.w = w; q.c = hue; q.k = k; };
F.clear = () => { for (const b of bolts) { b.on = false; b.hit = null; } for (const f of fires) f.t = 0; nNow = 0; };

// ---------- where it hits ----------
const DUST = { sand: [0.86, 0.75, 0.55], grass: [0.4, 0.34, 0.24], stone: [0.66, 0.64, 0.6], metal: [0.32, 0.31, 0.3], water: [0.93, 0.97, 1] };
// what kind of ground is it? ('metal' for vehicles is decided by whoever fired)
F.kindAt = (p, u) => { const k = u && u.kind; if (k === 'sand') return 'sand'; if (k && !/ground|curb/.test(k)) return 'stone'; if (HWX.airport && HWX.airport.grass && HWX.airport.grass(p.x, p.z)) return 'grass'; const s = HWX.g.audio.ground ? HWX.g.audio.ground(p, 0) : ''; return s === 'sand' || s === 'grass' ? s : 'stone'; };
// a dark spot that stays: the bullet holes of fx.js, only bigger
F.mark = (p, nn, size) => { const fx = HWX.g.fx, i = fx.holeI; if (!fx.holes || nn.y < 0.4 && size > 2) return; fx.holeI = (i + 1) % 220; fx.holes.count = Math.max(fx.holes.count, i + 1); _o.position.copy(p).addScaledVector(nn, 0.02 + size * 0.004); _o.lookAt(_u.copy(_o.position).add(nn)); _o.rotateZ(rnd() * 6.28); _o.scale.setScalar(size / 0.16); _o.updateMatrix(); fx.holes.setMatrixAt(i, _o.matrix); fx.holes.instanceMatrix.needsUpdate = true; };
F.hit = (p, nn, kind = 'stone', k = 1) => {
  const g = HWX.g, fx = g.fx, d = Math.hypot(p.x - cx, p.y - cy, p.z - cz); F.hits++; if (d > 900) return; const z = k * (1 + Math.min(1.8, d / 170)), D = DUST[kind] || DUST.stone, wet = kind === 'water', hard = kind === 'stone' || kind === 'metal';
  for (let i = 0; i < (wet ? 5 : kind === 'metal' ? 1 : 3); i++) { const up = wet ? 6 + 6 * rnd() : (i ? 5 : 9) + 5 * rnd(), e = wet ? 1 : i ? 1.05 : 0.5; fx.smoke.emit(p, _v.copy(nn).multiplyScalar(up).add(_u.set((rnd() - 0.5) * 3, wet ? 1 : 0.8, (rnd() - 0.5) * 3)), wet ? 0.95 : 1 + rnd() * 0.8, 0.6 * z, (wet ? 1.2 : 2.5) * z, [D[0] * e, D[1] * e, D[2] * e, wet ? 0.85 : 0.82], [D[0], D[1], D[2], 0], wet ? 0.6 : 2.6, wet ? 9 : 0.6); } // one dark spout of earth, two pale clouds
  if (!wet) for (let i = 0; i < (kind === 'metal' ? 8 : hard ? 4 : 1); i++) fx.add.emit(p, _v.copy(nn).multiplyScalar(3 + 6 * rnd()).add(_u.set((rnd() - 0.5) * 9, 2 + 3 * rnd(), (rnd() - 0.5) * 9)), 0.22 + rnd() * 0.3, 0.09 * z, 0, [8, 4.6, 1.6, 1], [3, 0.9, 0.1, 0], 0.8, 9.8);
  if (!wet) fx.add.emit(_a.copy(p).addScaledVector(nn, 0.4), _b.set(0, 0, 0), 0.09, (hard ? 1.9 : 1.5) * z, 0.4, [7, 3.2, 0.8, 1], [3, 0.9, 0.15, 0], 0); if (!wet && kind !== 'metal' && d < 260) F.mark(p, nn, 0.5 * k + 0.2 * rnd());
};
F.burst = (p, nn, kind = 'stone', k = 1) => {
  const g = HWX.g, fx = g.fx, D = DUST[kind] || DUST.stone, wet = kind === 'water';
  if (wet) { for (let i = 0; i < 26; i++) { const a = rnd() * 6.28, r = rnd() * 3.4; fx.smoke.emit(_a.set(p.x + Math.cos(a) * r * 0.6, p.y, p.z + Math.sin(a) * r * 0.6), _v.set(Math.cos(a) * r, 8 + 11 * rnd() * k, Math.sin(a) * r), 1.7, 1.1 * k, 2.6 * k, [0.93, 0.97, 1, 0.75], [0.93, 0.97, 1, 0], 0.5, 9); } return; }
  for (let i = 0; i < 11; i++) fx.add.emit(_a.set(p.x + (rnd() - 0.5) * 3 * k, p.y + 0.6 + rnd() * 2.4 * k, p.z + (rnd() - 0.5) * 3 * k), _v.set((rnd() - 0.5) * 7, 3 + 7 * rnd(), (rnd() - 0.5) * 7), 0.4 + rnd() * 0.45, (3 + 2.6 * rnd()) * k, 2.4 * k, [7, 2.9, 0.62, 0.9], [2.2, 0.4, 0.05, 0], 2.2, -1.5); // the ball of fire …
  for (let i = 0; i < 15; i++) fx.smoke.emit(_a.set(p.x + (rnd() - 0.5) * 3, p.y + 1 + rnd() * 3, p.z + (rnd() - 0.5) * 3), _v.set((rnd() - 0.5) * 3 + 0.8, 3.5 + 4.5 * rnd(), (rnd() - 0.5) * 3), 3.6 + rnd() * 3, 2.6 * k, 5 * k, [0.07, 0.065, 0.06, 1], [0.2, 0.19, 0.18, 0], 0.65, -0.7); // … and a black cloud one still sees a while later
  for (let i = 0; i < 12; i++) { const a = rnd() * 6.28, r = 2 + 3 * rnd(); fx.smoke.emit(p, _v.set(Math.cos(a) * r, 7 + 8 * rnd(), Math.sin(a) * r), 1.3 + rnd() * 0.8, 0.7 * k, 1.9 * k, [D[0] * 0.75, D[1] * 0.75, D[2] * 0.75, 0.9], [D[0], D[1], D[2], 0], 0.7, 9); } // earth thrown up …
  for (let i = 0; i < 16; i++) { const a = (i / 16) * 6.28 + rnd() * 0.3, r = 9 + 5 * rnd(); fx.smoke.emit(_a.set(p.x, p.y + 0.35, p.z), _v.set(Math.cos(a) * r, 0.7 + rnd(), Math.sin(a) * r), 1.6 + rnd() * 0.9, 0.9 * k, 3.2 * k, [D[0], D[1], D[2], 0.5], [D[0], D[1], D[2], 0], 2.3, -0.05); } // … and dust that runs along the ground
  for (let i = 0; i < 16; i++) fx.add.emit(p, _v.set((rnd() - 0.5) * 24, 6 + 13 * rnd(), (rnd() - 0.5) * 24), 0.9 + rnd() * 0.9, 0.17 * k, -0.1, [9, 4.8, 1.4, 1], [2.5, 0.6, 0.1, 0], 0.3, 9.8); F.mark(p, nn, (3.4 + rnd()) * k);
};
// an aircraft blows up in the air: a ball of fire, burning pieces with it and a black cloud that hangs there. Drawn bigger the farther away it is
F.fireball = (p, vel, k = 1) => {
  const fx = HWX.g.fx, d = Math.hypot(p.x - cx, p.y - cy, p.z - cz), z = k * (1 + Math.min(2.4, d / 320)); fx.add.emit(p, _b.set(0, 0, 0), 0.16, 7 * z, 3, [9, 6, 3, 1], [4, 1.6, 0.4, 0], 0);
  for (let i = 0; i < 14; i++) fx.add.emit(_a.set(p.x + (rnd() - 0.5) * 5, p.y + (rnd() - 0.5) * 4, p.z + (rnd() - 0.5) * 5), _v.copy(vel).multiplyScalar(0.35).add(_u.set((rnd() - 0.5) * 16, (rnd() - 0.3) * 12, (rnd() - 0.5) * 16)), 0.5 + rnd() * 0.6, (2.6 + 2.4 * rnd()) * z, 2.6 * z, [7, 2.9, 0.62, 0.9], [2.2, 0.4, 0.05, 0], 1.6, -1);
  for (let i = 0; i < 12; i++) fx.smoke.emit(_a.set(p.x + (rnd() - 0.5) * 5, p.y + (rnd() - 0.5) * 4, p.z + (rnd() - 0.5) * 5), _v.copy(vel).multiplyScalar(0.12).add(_u.set((rnd() - 0.5) * 6, 1 + 3 * rnd(), (rnd() - 0.5) * 6)), 4.5 + rnd() * 3, 2.6 * z, 6 * z, [0.07, 0.065, 0.06, 0.95], [0.22, 0.21, 0.2, 0], 0.6, -0.3);
  for (let i = 0; i < 16; i++) fx.add.emit(p, _v.copy(vel).multiplyScalar(0.5).add(_u.set((rnd() - 0.5) * 44, (rnd() - 0.25) * 34, (rnd() - 0.5) * 44)), 1.2 + rnd(), 0.35 * z, -0.1, [9, 4.8, 1.4, 1], [2.5, 0.6, 0.1, 0], 0.3, 9.8);
};
// which way does the surface look that a blast happened on? straight up when it is in the air
F.floor = (p, out) => { const h = HWX.g.physics.ray(p.x, p.y + 0.8, p.z, 0, -1, 0, 3.2, GROUPS.STATIC); if (!h) return null; out.set(h.nx, h.ny, h.nz); return h; };

// ---------- every picture, after everything else has moved ----------
function tick(g, dt) {
  const c = g.engine.camera.position; cx = c.x; cy = c.y; cz = c.z; px = 1 / (Math.max(200, g.engine.renderH || innerHeight) * g.engine.camera.projectionMatrix.elements[5]); n = 0; let seen = 0; F.shown = 0;
  for (const b of bolts) { if (!b.on) continue; if (b.to) { b.d.copy(b.to()).sub(b.p); b.D = b.d.length() || 1; b.d.divideScalar(b.D); } b.s += b.v * dt; if (b.s >= b.D && b.hit) { const h = b.hit; b.hit = null; h(); } if (b.s - b.L >= b.D) { b.on = false; continue; } _a.copy(b.p).addScaledVector(b.d, Math.max(0, b.s - b.L)); _b.copy(b.p).addScaledVector(b.d, Math.min(b.s, b.D)); put(_a, _b, b.w, b.c, 1); F.shown = ++seen; put(_a, _b, b.w * 3.6, b.c, 0.24, 7.5); } let k = 0; // a hot line with a glow round it
  for (const f of fires) { if (f.t <= 0) continue; if (f.live) { f.p.copy(f.live); f.d.copy(f.liveD); } const z = f.size * (0.55 + 0.9 * (f.t / 0.05) * (0.8 + 0.4 * rnd())); k++; put(_a.copy(f.p).addScaledVector(f.d, 1.55 * z), f.p, 0.2 * z, 1, 1); _u.set(0, 1, 0); if (Math.abs(f.d.y) > 0.9) _u.set(1, 0, 0); _u.cross(f.d).normalize(); _v.crossVectors(f.d, _u);
    for (let i = 0; i < 5; i++) { const a = f.roll + i * 1.2566, l = z * (0.62 + 0.3 * Math.sin(i * 2.4 + f.roll)); put(_a.copy(f.p).addScaledVector(f.d, l * 0.5).addScaledVector(_u, Math.cos(a) * l).addScaledVector(_v, Math.sin(a) * l), f.p, 0.1 * z, 1, 0.9); } f.t -= dt; if (f.t <= 0) f.live = null; } F.flashes = k;
  for (let i = 0; i < nNow; i++) { const q = now[i]; put(q.a, q.b, q.w, q.c, q.k); } nNow = 0;
  if (!n) { if (mesh.visible) mesh.visible = false; return; } mesh.visible = true; const G = mesh.geometry; G.setDrawRange(0, n * (ROWS - 1) * 12); G.attributes.position.needsUpdate = G.attributes.color.needsUpdate = true;
}
HWX.boot.push((g) => { try { build(g); HWX.tick.push(tick); } catch (x) { console.warn('[gunfx]', x); } }); // hung in here, at the very end: shells and flashes belong to where things are in this picture
