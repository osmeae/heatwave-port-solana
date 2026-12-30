// Something bright hangs over the bay at night and the whole street looks up. It comes closer, the lamps flicker, a beam falls on the water ... and then two hundred small lights
// fall apart and write something else into the sky. Whoever shoots or flies into them brings some down.
import * as THREE from 'three';
import { HWX } from '../../core/hooks.js';
import { add, open, phase, close, shot, voice, say, style, roar, pick, rnd, hyp, me, lean, glow, leave, G, K, V, TAU } from './stage.js';

// letters as rows of five bits
const L5 = { A: [14, 17, 17, 31, 17, 17, 17], B: [30, 17, 17, 30, 17, 17, 30], C: [15, 16, 16, 16, 16, 16, 15], D: [30, 17, 17, 17, 17, 17, 30], E: [31, 16, 16, 30, 16, 16, 31], F: [31, 16, 16, 30, 16, 16, 16], G: [15, 16, 16, 19, 17, 17, 15], H: [17, 17, 17, 31, 17, 17, 17], I: [14, 4, 4, 4, 4, 4, 14], J: [1, 1, 1, 1, 17, 17, 14], K: [17, 18, 20, 24, 20, 18, 17], L: [16, 16, 16, 16, 16, 16, 31], M: [17, 27, 21, 21, 17, 17, 17], N: [17, 25, 21, 19, 17, 17, 17], O: [14, 17, 17, 17, 17, 17, 14], P: [30, 17, 17, 30, 16, 16, 16], R: [30, 17, 17, 30, 20, 18, 17], S: [15, 16, 16, 14, 1, 1, 30], T: [31, 4, 4, 4, 4, 4, 4], U: [17, 17, 17, 17, 17, 17, 14], V: [17, 17, 17, 17, 17, 10, 4], W: [17, 17, 17, 21, 21, 27, 17], Y: [17, 17, 10, 4, 4, 4, 4], Z: [31, 1, 2, 4, 8, 16, 31], 0: [14, 17, 19, 21, 25, 17, 14], 1: [4, 12, 4, 4, 4, 4, 14], 2: [14, 17, 1, 6, 8, 16, 31], 4: [2, 6, 10, 18, 31, 2, 2], 5: [31, 16, 30, 1, 1, 17, 14], '?': [14, 17, 1, 2, 4, 0, 4], '!': [4, 4, 4, 4, 4, 0, 4], '%': [25, 26, 2, 4, 8, 11, 19] };
const SHOWS = [[['MARRY ME', 'JUNE?'], ['SHE SAID', 'NO'], 'Somebody just had a bad evening.'], [['BUY ONE', 'GET ONE'], ['REEF', 'BURGER'], 'All that for a burger.'], [['HELLO', 'EARTH'], ['CLUB 25', 'ON FIRST'], 'Not aliens. A night club.'], [['WE COME', 'IN PIECE'], ['PEACE!', 'SORRY'], 'Spelling is hard, up there.'], [['MATTRESS', 'SALE'], ['50%', 'OFF OFF'], 'The truth is out there. It is a mattress.']];
const MAX = 260, _m = new THREE.Matrix4(), _p = new V(), _s = new V(), _q = new THREE.Quaternion(), _d = new V(); let im = null;
function text(rows, n) { const P = []; rows.forEach((r, j) => { const w = r.length * 6 - 1; [...r].forEach((ch, i) => { const g = L5[ch]; if (!g) return; g.forEach((bits, y) => { for (let x = 0; x < 5; x++) if (bits & (16 >> x)) P.push([i * 6 + x - w / 2, (rows.length - 1 - j) * 9 + (6 - y) - 8, 0]); }); }); }); while (P.length > n) P.splice((rnd() * P.length) | 0, 1); return P; }

add('drones', {
  at: 'foot car air sea', wanted: [0, 2], w: (c) => (c.h >= 20.5 || c.h < 4 ? 1.1 : 0),
  async begin() {
    const p = me(), sea = p.x > -60, d = G().engine.camera.getWorldDirection(_d); let x, z; if (sea) { x = Math.max(p.x + 170, 610); z = p.z + d.z * 120; } else { const l = hyp(d.x, d.z) || 1; x = p.x + (d.x / l) * 260; z = p.z + (d.z / l) * 260; } const E = open('drones', 'Lights in the sky', x, z, { ic: '?', col: '#9ad8ff', max: 120, far: 900 });
    const n = (E.n = lean() ? 130 : MAX - 20); if (!im) { const g = new THREE.OctahedronGeometry(1, 0), m = new THREE.MeshBasicMaterial({ toneMapped: false }); m.name = 'hwDrones'; im = new THREE.InstancedMesh(g, m, MAX); im.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 3), 3); im.frustumCulled = false; im.name = 'hwDrones'; } K().scene().add(im); E.end.push(() => im.removeFromParent());
    E.D = Array.from({ length: n }, () => ({ x: x + 420, y: 240, z: z + 200, vx: 0, vy: 0, vz: 0, tx: 0, ty: 0, tz: 0, off: 0, r: rnd(), g: rnd() })); E.c = new V(x + 420, 210, z + 260); E.to = new V(x, sea ? 88 : 118, z); E.show = pick(SHOWS.filter((s) => s !== this.was)); this.was = E.show; E.shape = null; E.hue = [1.6, 2.4, 3.2]; E.gaze = []; E.end.push(() => { for (const q of E.gaze) if (q.alive && q.state === 'idle') { q.idleT = rnd() * 4; q.c.look = null; } }); phase(E, 'come'); return E;
  },
  tick(E, dt) {
    if (E.st === 'init' || !E.D) return; E.stT += dt; const g = G(), T = E.stT; this.move(E, dt); this.look(E, dt); this.hits(E); if (!(HWX.moods && HWX.moods.cut)) g.sky.cut = E.st === 'hang' ? (Math.sin(E.t * 31) * Math.sin(E.t * 7.3) > 0.45 ? 0.75 : 0) : 0;
    if (E.st === 'come') { E.c.lerp(E.to, 1 - Math.exp(-0.42 * dt)); if (!E.told && T > 1.5) { E.told = 1; K().ping(); say('What is that <b>over there</b>?', 4); } if (T > 9) { phase(E, 'hang'); voice('Radio Solana', 'Do not look up. Repeat: do NOT look up.', 5); } return; }
    if (E.st === 'hang') { E.beam = Math.min(1, (E.beam || 0) + dt * 0.7); this.ray(E, dt); if (T > 11) { phase(E, 'one'); this.write(E, E.show[0], [3.2, 1.2, 2.4]); shot('ui_chime', null, 0.1, { bus: 'ui' }); } return; }
    if (E.st === 'one') { if (T > 9) { phase(E, 'two'); this.write(E, E.show[1], [3.4, 2.3, 0.6]); } return; }
    if (E.st === 'two') { if (T > 3.5 && !E.last) { E.last = 1; say(E.show[2], 4); K().award(0, 1, 0, 'Seen it'); roar({ x: me().x + 20, y: 0, z: me().z + 14 }, 0.4); } if (T > 9) phase(E, 'leave'); return; }
    if (E.st === 'leave') { E.text = null; E.to.set(E.x + 500, 300, E.z + 500); E.c.lerp(E.to, 1 - Math.exp(-0.5 * dt)); if (T > 7) return close(E, 'gone'); }
  },
  write(E, rows, hue) { const w = me(), P = text(rows, E.n); E.text = P; E.hue = hue; const dx = E.c.x - w.x, dz = E.c.z - w.z, l = hyp(dx, dz) || 1; E.rx = -dz / l; E.rz = dx / l; const longest = Math.max(...rows.map((r) => r.length)) * 6; E.k = Math.min(3.4, 0.0125 * l * Math.min(1, 46 / longest) + 0.9); },
  // where every light wants to be: a turning saucer, or a dot of a letter
  move(E, dt) {
    const D = E.D, saucer = !E.text, T = E.t, P = E.text, c = im.instanceColor.array; const far = E.c.distanceTo(G().engine.camera.position), size = Math.max(0.34, far * (saucer ? 0.0021 : 0.0031)); let i = 0;
    for (let j = 0; j < D.length; j++) {
      const d = D[j]; if (d.off) { d.off += dt; d.vy -= 9 * dt; d.x += d.vx * dt; d.y += d.vy * dt; d.z += d.vz * dt; if (rnd() < dt * 20) glow(_p.set(d.x, d.y, d.z), _s.set(0, 1, 0), 0.4, 0.5, -0.3, [6, 3, 1, 1], [2, 0.5, 0.1, 0], 1); if (d.y < 0 || d.off > 7) { d.y = -50; } }
      else { let x, y, z, on = 1; if (saucer) { const u = j / D.length, ring = u < 0.5 ? 0 : u < 0.8 ? 1 : 2, R = [27, 17, 8][ring], a = u * TAU * (ring ? 5 : 3) + T * (ring === 1 ? -0.8 : 0.55); x = E.c.x + Math.cos(a) * R; z = E.c.z + Math.sin(a) * R; y = E.c.y + [0, 4.5, 8][ring] + Math.sin(T * 1.3) * 1.6; } else { const q = P[j]; if (q) { x = E.c.x + E.rx * q[0] * E.k; z = E.c.z + E.rz * q[0] * E.k; y = E.c.y + q[1] * E.k; } else { on = 0.15; const a = d.r * TAU + T * 0.3; x = E.c.x + Math.cos(a) * 90; z = E.c.z + Math.sin(a) * 90; y = E.c.y + 40 + d.g * 20; } }
        const k = E.st === 'come' ? 9 : 1.6 + d.g * 1.5, f = 1 - Math.exp(-k * dt); d.x += (x - d.x) * f; d.y += (y - d.y) * f; d.z += (z - d.z) * f; const pulse = saucer ? 0.55 + 0.45 * Math.sin(j * 0.35 - T * 6) : 0.9 + 0.1 * Math.sin(T * 9 + j); c[i * 3] = E.hue[0] * pulse * on; c[i * 3 + 1] = E.hue[1] * pulse * on; c[i * 3 + 2] = E.hue[2] * pulse * on; }
      if (d.off) { c[i * 3] = 3; c[i * 3 + 1] = 0.8; c[i * 3 + 2] = 0.2; } _m.compose(_p.set(d.x, d.y, d.z), _q, _s.setScalar(size)); im.setMatrixAt(i++, _m);
    }
    im.count = i; im.instanceMatrix.needsUpdate = im.instanceColor.needsUpdate = true;
  },
  ray(E, dt) { const y0 = HWX.water ? HWX.water.seaY : 0; for (let i = rnd(); i < dt * 90; i++) { const u = rnd(); glow(_p.set(E.c.x + (rnd() - 0.5) * 5 * (1 + u * 2), y0 + (E.c.y - y0) * (1 - u), E.c.z + (rnd() - 0.5) * 5 * (1 + u * 2)), _s.set(0, -26, 0), 0.5, 5 + u * 6, 2, [0.5 * E.beam, 0.9 * E.beam, 1.3 * E.beam, 0.34], [0.2, 0.4, 0.6, 0], 0); } },
  // people near him stop and look up, some film
  look(E, dt) { if ((E.lookT = (E.lookT || 0) - dt) > 0) return; E.lookT = 0.5; const p = me(); for (const q of G().peds.list) { if (q.role !== 'civ' || !q.alive || q.brain || E.st === 'leave') continue; const d = hyp(q.pos.x - p.x, q.pos.z - p.z); if (d > 60) continue; if (q.state === 'walk' && !q.onRoad && !q.hw && !q.gazed && rnd() < 0.35) { q.gazed = 1; E.gaze.push(q); q.state = 'idle'; q.idleT = 60; q.c.playGesture(pick(['m_take_picture', 'm_idle_look_around_01', 'm_gestic_talk_excited_02', 'm_take_picture']), true, 0.4); } if (E.gaze.includes(q) && q.state === 'idle') { q.lookP = (q.lookP || new V()).set(E.c.x, 0, E.c.z); q.lookU = q.t + 1; (q.c.look ||= new V()).copy(E.c); } } },
  // shots at them, or a wing through them
  hits(E) {
    const g = G(); if (E.shots) { E.shots = 0; const o = g.engine.camera.position, d = g.engine.camera.getWorldDirection(_d); let n = 0; for (const q of E.D) { if (q.off) continue; const x = q.x - o.x, y = q.y - o.y, z = q.z - o.z, l = hyp(x, y, z); if ((x * d.x + y * d.y + z * d.z) / l > 0.99965 && n < 5) { this.fall(E, q); n++; } } if (n) this.pay(E, n); }
    const p = me(); if (p.y > 25) { let n = 0; for (const q of E.D) if (!q.off && Math.abs(q.x - p.x) < 9 && Math.abs(q.y - p.y) < 6 && Math.abs(q.z - p.z) < 9) { this.fall(E, q); n++; } if (n) this.pay(E, n); }
  },
  fall(E, q) { q.off = 0.01; q.vx = (rnd() - 0.5) * 8; q.vy = rnd() * 3; q.vz = (rnd() - 0.5) * 8; for (let i = 0; i < 5; i++) glow(_p.set(q.x, q.y, q.z), _s.set((rnd() - 0.5) * 9, (rnd() - 0.5) * 9, (rnd() - 0.5) * 9), 0.5, 0.8, -0.5, [8, 5, 2, 1], [3, 1, 0.2, 0], 1, 5); },
  pay(E, n) { E.down = (E.down || 0) + n; shot('clink', null, 0.12, { bus: 'ui', gap: 0.05 }); if (E.down >= 10 && !E.angry) { E.angry = 1; voice('Radio Solana', 'Whoever is shooting at our sky: those cost money!', 4); style(150, 'Clear skies'); } if ((E.paid || 0) < 900) { E.paid = (E.paid || 0) + n * 15; K().award(n * 15, 0, 1, 'Drones down'); } },
  clean(E) { G().sky.cut = HWX.moods && HWX.moods.cut ? 1 : 0; leave(E); },
});
