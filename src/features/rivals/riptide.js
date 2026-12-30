// CAPITANA NEREA, boat racer. She finds you out at sea, runs beside you and races you through the pillars of light. The last race ends where no boat should: up on the beach.
import { HWX } from '../../core/hooks.js';
import * as C from './common.js';

const { hyp, pick, cl } = C;
export const me = {
  id: 'nerea', name: 'CAPITANA NEREA', first: 'Nerea', col: '#25d9c8', job: 'Boat racer', at: 'sea', car: { id: 'marea', type: 'classic', name: 'Marea', col: '#12a89c', second: '#fff4dc', glow: '#22e0d0', hot: 1.9 },
  rules: ['Through the lights, first at the last.', 'Longer, and she cuts every wave.', 'For her car. The finish is on the beach.'], pay: [[600, 8], [1300, 12], [2600, 25]],
  hello(S) { if (S.wrecked) return 'You sank my Lola. This one is called Lola Two.'; if (S.last === 'lost') return 'Did you swim home last time? You look dry again.'; if (S.last === 'fled') return 'The sea remembers who turns round, tourist.'; return ['You drive that like a bathtub. Race me, tourist!', 'So you float. Now show me that you fly.', 'Last race. It ends on the beach. All the way up.'][S.m]; },
  yes: ['Race her', 'Race her again', 'Race for her car'], won: ['Beginner\'s wave. It happens.', 'My grandmother is laughing in her grave. At me!', 'On land I have no luck. Take Marea. Mind the salt.'], lost: ['Drink some water. Oh, you did.', 'I had time to fish. Two!', 'The beach is mine. As always.'],
  hit: 'You sank my boat. My BOAT. Learn to swim with one eye open.', bust: 'Police boats? Ha! Oh. They got you on land.', gone: 'The sea is quiet without you. I like it loud.',
};
const boat = () => { const p = C.G().player; return p.state === 'craft' && p.craft && p.craft.isBoat && !p.craft.sunk ? p.craft : null; };
export const deep = (x, z, d = 1.6) => { const W = HWX.water; return x > -2100 && x < 1400 && Math.abs(z) < 1380 && W.isWater(x, z) && W.seaY - W.bedY(x, z) > d; };
const clear = (x, z, X, Z) => { const l = hyp(X - x, Z - z), n = Math.ceil(l / 14); for (let i = 1; i <= n; i++) if (!deep(x + ((X - x) * i) / n, z + ((Z - z) * i) / n)) return false; return true; };

export function begin(E) { // out of sight behind him, in one of the fast boats nobody uses
  const b = boat(), g = C.G(); if (!b || hyp(b.vx, b.vz) < 5) return false; const r = HWX.boat.boats.find((q) => q.kind === 'race' && !q.driver && !q.auto && !q.sunk && q !== b && hyp(q.x - b.x, q.z - b.z) > 120); if (!r) return false; const s = Math.sin(b.yaw), c = Math.cos(b.yaw);
  for (const [d, w] of [[75, 0], [95, 25], [95, -25], [60, 40], [60, -40], [130, 0]]) { const x = b.x - s * d + c * w, z = b.z - c * d - s * w; if (!deep(x, z) || g.traffic.hwSeen(x, z, 1)) continue; Object.assign(r, { x, z, px: x, pz: z, yaw: b.yaw, pyaw: b.yaw, vx: b.vx, vz: b.vz, y: b.y, py: b.y, moored: false, mine: false, thr: 0.8 }); r.auto = { way: [[b.x, b.z]], i: 0, power: 1.1 }; E.b = r; E.x = x; E.z = z; return true; } return false;
}
export function come(E, dt) { const b = boat(), r = E.b; if (!b || r.sunk) return null; const s = Math.sin(b.yaw), c = Math.cos(b.yaw), d = hyp(r.x - b.x, r.z - b.z), sp = hyp(b.vx, b.vz), side = (E.side ||= deep(b.x + c * 12, b.z - s * 12) ? 1 : -1), ahead = (r.x - b.x) * s + (r.z - b.z) * c; r.auto.way = [[b.x + c * 9 * side + s * (38 + sp), b.z - s * 9 * side + c * (38 + sp)]]; r.auto.i = 0; r.auto.power = d > 40 ? 1.25 : cl(sp / r.k.vmax + 0.12 - ahead * 0.03, 0.05, 1.2); E.x = b.x; E.z = b.z; E.blip.x = r.x; E.blip.z = r.z; return d < 21 && ahead > -9; }
export function start(E, S) {
  const b = boat(); if (!b) return false; const n = [6, 8, 6][S.m], far = [230, 230, 250][S.m], P = []; let x = b.x, z = b.z, a = b.yaw; for (let i = 0; i < n; i++) { let q = null; const bend = [0.45, 0.8, 0.6][S.m]; for (const t of [pick([1, -1]) * bend * Math.random(), 0, 0.5, -0.5, 1, -1, 1.5, -1.5, 2.2, -2.2, 3]) for (const l of [far, far * 0.75, far * 0.5]) { if (q) break; const X = x + Math.sin(a + t) * l, Z = z + Math.cos(a + t) * l; if (clear(x, z, X, Z)) q = [X, Z, a + t]; } if (!q) break; [x, z, a] = q; P.push({ x, z, y: -0.7 }); } if (P.length < 2) return false;
  E.beach = false; if (S.m === 2 && x > 560) { let X = x; while (X > 540 && deep(X, z, -0.25)) X -= 3; if (clear(x, z, X + 26, z)) { P.push({ x: X + 1, z, y: -0.5 }); E.beach = true; } } // up the sand
  let s = 0, px = b.x, pz = b.z; for (const p of P) { s += hyp(p.x - px, p.z - pz); p.s = s; px = p.x; pz = p.z; } E.len = s; E.pts = P; E.t0 = 2.6; E.st = 'count'; C.speak(me, E.beach ? 'Through the lights. Then full speed onto the sand!' : 'Follow the lights. Or my foam.', 2.6); return true;
}
const togo = (P, i, q, len) => { const p = P[i]; return p ? hyp(p.x - q.x, p.z - q.z) + (len - p.s) : 0; };
export function tick(E, S, dt) {
  const g = C.G(), b = boat(), r = E.b; if (r.sunk) return 'wreck'; if (E.st === 'count') { const n = Math.ceil(E.t0 / 0.87); E.t0 -= dt; come(E, dt); if (n > 0) C.strip.count(String(Math.min(3, n)), me.col); if (n !== E.n && n > 0) { E.n = n; g.audio.play('menu', { vol: 0.9 }); } if (E.t0 > 0) return ''; C.strip.count('GO'); g.hud.later.set('rivalgo', 0.7, () => C.strip.count('')); g.audio.play('checkpoint', {}); E.st = 'race'; E.t1 = 0; E.F = new C.Flags(E.pts, me, 3.4); E.ri = 0; return ''; }
  E.t1 += dt; if (!b) { if ((E.out = (E.out || 0) + dt) > 5) return 'fled'; return ''; } E.out = 0; const P = E.pts, mine = togo(P, E.F.i, b, E.len), hers = togo(P, E.ri, r, E.len), lead = mine - hers, top = b.k.vmax / r.k.vmax, skill = [0.9, 0.95, 0.97][S.m] - Math.min(0.1, (S.l || 0) * 0.035);
  const p = P[E.ri]; r.auto.way = [[p.x, p.z]]; r.auto.i = 0; const da = Math.atan2(p.x - r.x, p.z - r.z) - r.yaw, off = Math.abs(Math.atan2(Math.sin(da), Math.cos(da))), near = hyp(p.x - r.x, p.z - r.z); r.auto.power = cl(top * skill * (lead > 10 ? 1 - Math.min(0.35, lead / 300) : 1 + Math.min(0.14, -lead / 500)), 0.3, 1.35) * (off > 0.4 ? cl(1.25 - off * 0.8, 0.28, 1) : 1); /* off the gas in a tight turn, or she circles the light for ever */ if (near < (E.ri < P.length - 1 ? 38 : 24)) { E.ri++; if (E.ri >= P.length) return 'lost'; }
  if (E.F.reach(b, E.F.last && E.beach ? 13 : 34) && E.F.done) return 'won'; if (!E.said && E.t1 > 10 && Math.abs(lead) > 30) { E.said = 1; C.speak(me, lead > 0 ? pick(['Taste my foam!', 'Shall I send a rope?']) : pick(['Hey! That wave was mine!', 'Lola, faster!']), 2.6); }
  C.strip.show(me, lead > 0 ? '2nd' : '1st', `${Math.round(Math.abs(lead) / 5) * 5} m`, [1 - hers / E.len, 1 - mine / E.len]); E.x = b.x; E.z = b.z; E.blip.x = r.x; E.blip.z = r.z; return E.t1 > 170 ? 'fled' : '';
}
// she turns away and goes home where nobody looks
export function leave(E) { const r = E.b; if (r && r.auto && !r.sunk) { let a = r.yaw + 0.6; for (let k = 0; k < 8 && !clear(r.x, r.z, r.x + Math.sin(a) * 200, r.z + Math.cos(a) * 200); k++) a += 0.8; r.auto.way = [[r.x + Math.sin(a) * 400, r.z + Math.cos(a) * 400]]; r.auto.i = 0; r.auto.power = 0.95; } }
// her boat goes back to its berth once the meeting is really over (not at the finish: she drives off first)
export function leaveEnd(E) { const r = E.b; if (!r || r.driver) return; r.auto = null; HWX.boat.home(r); }
export function sub() {}
