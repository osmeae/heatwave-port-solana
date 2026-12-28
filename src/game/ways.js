import { clamp } from '../core/utils.js';

// How a police car gets somewhere: along the streets, through the airfield gate, between the palms onto the sand, and to the spot
// nearest to a place that has no road (a shop, a garden, the pier). There it stops, and the crew gets out and walks.
const flat = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const GATE = [[-740, -80], [-818, -80], [-818, 84], [-898, 84], [-898, 36]].map(([x, z]) => ({ x, z })); // the airfield road: last junction in town … apron
const AT = [0]; for (let i = 1; i < GATE.length; i++) AT.push(AT[i - 1] + flat(GATE[i - 1], GATE[i]));
const END = AT[AT.length - 1];
// inside the fence a car can drive anywhere: apron, taxiway, runway, grass, open hangars
const airside = (p) => p.x > -1581 && p.x < -846 && p.z > -201 && (p.z < -20 || (p.x < -868 && p.z < 40) || (p.x < -868 && p.x > -1000 && p.z < 52) || (p.x < -1000 && p.z < 107) || (p.x < -922 && p.x > -1000 && p.z < 90));

const DRIVE = 396, SAND = 446, WATER = 566, PIER = { x: 524, z: -640 }; // the last street, where the sand begins, where it gets too wet for a car

export class Ways {
  constructor(police) { this.P = police; this.g = police.g; }

  // on the beach a car can drive anywhere up to the water. Someone further out (swimming, in a boat, on the pier) is watched from there
  beach(p) {
    if (p.x < 432 || Math.abs(p.z) > 950) return null;
    if (p.x > PIER.x + 4 && p.x < 760 && Math.abs(p.z - PIER.z) < 34) return { x: PIER.x, z: PIER.z, d: Math.hypot(p.x - PIER.x, p.z - PIER.z) };
    const x = Math.min(p.x, WATER), z = clamp(p.z, -815, 780); return { x, z, d: Math.hypot(p.x - x, p.z - z), open: p.x < WATER + 12 ? 1 : 0 };
  }
  // the streets that end at the beach: bollards stand in the middle, but a few metres beside them a car fits between posts and palms
  gates() { return (this.gt ||= this.g.city.zr.map((r) => r.pos + (r.pos === 400 ? -8 : 5.3))); }
  gate(z) { let b = null; for (const q of this.gates()) if (b === null || Math.abs(q - z) < Math.abs(b - z)) b = q; return b; }

  // the point of the street network nearest to a place
  street(p) {
    let b = null, bd = 1e9;
    for (const r of this.g.city.roads) {
      const z = r.axis === 'z', a = clamp(z ? p.z : p.x, r.a0 + 5, r.a1 - 5), x = z ? r.pos : a, y = z ? a : r.pos, d = Math.hypot(p.x - x, p.z - y) - r.half * 0.5;
      if (d < bd) { bd = d; b = r; }
    }
    const z = b.axis === 'z', a = clamp(z ? p.z : p.x, b.a0 + 5, b.a1 - 5), D = { x: z ? b.pos : a, z: z ? a : b.pos, road: b, a }; D.d = flat(D, p); return D;
  }
  // the same on the airfield: s = metres along its road, open = anywhere inside the fence. null = in town
  field(p) {
    if (p.x > -747 || (p.x > -803 && Math.abs(p.z + 80) > 9)) return null;
    if (airside(p)) return { s: END, open: 1, x: p.x, z: p.z, d: 0 };
    let b = null;
    for (let i = 1; i < GATE.length; i++) {
      const A = GATE[i - 1], B = GATE[i], l = AT[i] - AT[i - 1], t = clamp(((p.x - A.x) * (B.x - A.x) + (p.z - A.z) * (B.z - A.z)) / l, 0, l), x = A.x + ((B.x - A.x) * t) / l, z = A.z + ((B.z - A.z) * t) / l, d = Math.hypot(p.x - x, p.z - z);
      if (!b || d < b.d) b = { s: AT[i - 1] + t, x, z, d };
    }
    const t = this.street(p); return t.d < b.d ? null : b; // the bridge head and the south-west corner belong to the town
  }
  // where a car has to stop for this place, and how far it is from there
  stop(p) { return this.field(p) || this.beach(p) || this.street(p); }

  ahead(o, f) {
    let b = null, d = 170;
    for (const q of this.g.traffic.nodes) { const x = q.x - o.x, z = q.z - o.z, k = x * f.x + z * f.z; if (k > 2 && k < d && Math.abs(x * f.z - z * f.x) < 7) { d = k; b = q; } }
    return b || this.g.traffic.nearestNode(o);
  }
  // way points from a car to a place. stop: end at the kerb nearest to it (else at the nearest junction). The last point then has `end`.
  route(o, f, to, stop) {
    const sa = this.beach(o), sb = this.beach(to), ga = o.x > DRIVE + 5 ? this.gate(o.z) : null, way = ga !== null && o.x < SAND + 9 && Math.abs(o.z - ga) < 13; // way: between street and sand
    if (sa || sb || way) {
      const end = sb && (sb.open ? { x: sb.x, z: sb.z, open: 1, lane: 1 } : { x: sb.x, z: sb.z, end: 1, lane: 1 });
      if (way) return sb ? [...(o.x < 418 ? [{ x: 432, z: ga, lane: 1 }] : []), end] : [{ x: 409, z: ga, lane: 1 }, ...this.route({ x: DRIVE, z: ga }, null, to, stop)].slice(o.x < 416 ? 1 : 0);
      if (sa && sb) return [end];
      const z = this.gate(sa ? o.z : clamp((o.z + to.z) / 2, Math.min(o.z, to.z), Math.max(o.z, to.z)) * 0.2 + to.z * 0.8), P = [{ x: DRIVE, z, lane: 1, slow: 1 }, { x: 413, z, lane: 1, slow: 1 }, { x: SAND, z, lane: 1 }];
      if (sa) return [P[2], P[1], ...this.route(P[0], null, to, stop)];
      const r = o.x > DRIVE - 7 && Math.abs(o.z - z) < 9 ? [] : this.route(o, f, { x: DRIVE - 1, z }, false); if (r.length && Math.hypot(r[r.length - 1].x - DRIVE, r[r.length - 1].z - z) < 2) r.pop();
      return [...r, ...P, end];
    }
    const A = this.field(o), B = this.field(to), pts = [];
    if (A && B) this.along(pts, A.s, B.s);
    else if (A) { this.along(pts, A.s, 0); pts.push(...this.town(GATE[0], null, to, stop)); }
    else { pts.push(...this.town(o, f, B ? GATE[0] : to, stop && !B)); if (B) this.along(pts, 0, B.s); }
    if (B) pts.push(B.open ? { x: to.x, z: to.z, open: 1, lane: 1 } : { x: B.x, z: B.z, end: 1, lane: 1 });
    return pts;
  }
  along(pts, s0, s1) { // corners of the airfield road between two marks
    if (s1 > s0) { for (let i = 0; i < GATE.length; i++) if (AT[i] > s0 + 1 && AT[i] <= s1 + 0.1) pts.push({ ...GATE[i], lane: 1 }); }
    else for (let i = GATE.length - 1; i >= 0; i--) if (AT[i] < s0 - 1 && AT[i] >= s1 - 0.1) pts.push({ ...GATE[i], lane: 1 });
  }
  town(o, f, to, stop) {
    const T = this.g.traffic, a = f ? this.ahead(o, f) : T.nearestNode(o);
    if (!stop) { const r = T.route(a, T.nearestNode(to)); return this.fromHere(r.slice(), o, f); }
    const D = this.street(to), r = D.road, z = r.axis === 'z', on = Math.abs(z ? o.x - r.pos : o.z - r.pos) < r.half + 3, c = z ? o.z : o.x;
    let lo = null, hi = null, cut = false;
    for (const n of T.nodes) {
      if (Math.abs((z ? n.x : n.z) - r.pos) > 1) continue; const q = z ? n.z : n.x;
      if (q <= D.a && (!lo || q > lo.q)) lo = { q, n }; if (q >= D.a && (!hi || q < hi.q)) hi = { q, n };
      if ((q - c) * (q - D.a) < 0) cut = true; // a junction lies between the car and the place
    }
    let pts = [];
    if (!(on && !cut)) {
      let bl = 1e9;
      for (const e of [lo, hi]) { if (!e) continue; const w = T.route(a, e.n); let l = flat(o, w[0]) + Math.abs(e.q - D.a); for (let i = 1; i < w.length; i++) l += flat(w[i - 1], w[i]); if (l < bl) { bl = l; pts = w.slice(); } }
      pts = this.fromHere(pts, o, f);
    }
    // stop on the right-hand side of the street, seen from where the car comes from
    const p = pts[pts.length - 1] || o, s = Math.sign(D.a - (z ? p.z : p.x)) || 1, k = r.type === 'avenue' ? 6.1 : 2.3;
    pts.push(z ? { x: r.pos - s * k, z: D.a, end: 1, lane: 1 } : { x: D.a, z: r.pos + s * k, end: 1, lane: 1 });
    return pts;
  }
  fromHere(r, o, f) { // the first junction is already behind us, and we are on the road to the next one. Without the second half police cars that stood beside a junction drove at the corner house, again and again
    if (f && r.length > 1 && (r[0].x - o.x) * f.x + (r[0].z - o.z) * f.z < 0) { const a = r[0], b = r[1]; if (Math.abs((o.x - a.x) * (b.z - a.z) - (o.z - a.z) * (b.x - a.x)) / (flat(a, b) || 1) < 9) r.shift(); } return r;
  }
}
