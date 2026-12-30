// Where is the player's car going? The road it is on, the junctions in front of it, and places beside and behind them where police can wait unseen.
// Everything the commander plans (commander.js, plans.js) is measured along that road: `s` metres in front of the car, `k` metres to the right of the middle.
import { roadY } from '../../world/isle.js';

const flat = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

export class Ahead {
  constructor(police) { this.P = police; this.g = police.g; }

  roadAt(x, z, pad = 1.5) {
    let best = null, bd = 1e9;
    for (const r of this.g.city.roads) { const Z = r.axis === 'z', d = Math.abs((Z ? x : z) - r.pos), a = Z ? z : x; if (a > r.a0 - 2 && a < r.a1 + 2 && d < r.half + pad && d < bd) { bd = d; best = r; } }
    return best;
  }
  // null when he is not on a road, or too slow to say where he is going
  way(min = 7) {
    const P = this.P, me = P.body(), v = P.pace(this.v ||= me.clone()), r = this.roadAt(me.x, me.z); if (!r) return null;
    const Z = r.axis === 'z', along = Z ? v.z : v.x; if (Math.abs(along) < min || Math.abs(along) < Math.hypot(v.x, v.z) * 0.8) return null;
    const dir = Math.sign(along), a = Z ? me.z : me.x, W = { r, Z, dir, a, x: me.x, z: me.z, sp: Math.abs(along), fx: Z ? 0 : dir, fz: Z ? dir : 0, nodes: [] };
    W.rx = -W.fz; W.rz = W.fx; W.lat = (Z ? me.x - r.pos : me.z - r.pos) * (Z ? W.rx : W.rz);
    for (const n of this.g.traffic.nodes) if (Math.abs((Z ? n.x : n.z) - r.pos) < 1) { const d = ((Z ? n.z : n.x) - a) * dir; if (d > 4) W.nodes.push({ n, d, c: Z ? n.zr : n.xr }); }
    W.nodes.sort((p, q) => p.d - q.d); W.end = Math.abs((dir > 0 ? r.a1 : r.a0) - a);
    return W;
  }
  // a point on that road, for good: s metres in front of where he was, k to the right
  at(W, s, k) { const x = W.Z ? W.r.pos + W.rx * k : W.x + W.fx * s, z = W.Z ? W.z + W.fz * s : W.r.pos + W.rz * k; return { x, z, y: this.y(x, z) }; }
  y(x, z) { return x < -744 ? roadY(x, z) : 0; }
  yaw(W) { return Math.atan2(W.fx, W.fz); }
  // how far in front of place `s` he is now, how far to the side, and how fast he comes
  gone(W, me) { return (me.x - W.x) * W.fx + (me.z - W.z) * W.fz; }
  side(W, me) { return W.Z ? (me.x - W.r.pos) * W.rx : (me.z - W.r.pos) * W.rz; }
  on(W, me, pad = 9) { return Math.abs(this.side(W, me)) < W.r.half + pad; }

  // the street that comes in from side e (1 = from his right) at junction j: a car stands `back` metres from the middle of the crossing in its own lane, looking at it
  street(W, j, e, back) {
    const c = j.c; if (!c) return null; const hx = -W.rx * e, hz = -W.rz * e, k = c.type === 'avenue' ? 3.5 : 1.9, x = j.n.x - hx * back - hz * k, z = j.n.z - hz * back + hx * k, a = c.axis === 'z' ? z : x;
    if (a < c.a0 + 8 || a > c.a1 - 8 || x > 560) return null; return { x, z, y: this.y(x, z), yaw: Math.atan2(hx, hz), hx, hz, e, back };
  }
  // may something be put there? Nobody sees it, and nothing stands there. Traffic that nobody sees makes room
  free(p, room = 5.4) { return this.hidden(p) && this.clear((v) => { const q = v.group.position; return Math.hypot(q.x - p.x, q.z - p.z) < room + (v.T.L > 7 ? 3 : 0); }); }
  // the same for something across his road, measured along it: [half its length, half its width]. Parked cars left and right may stay
  freeBox([W, l, w], p) { const a = this.gone(W, p), k = this.side(W, p); return this.hidden(p) && this.clear((v) => { const q = v.group.position, f = v.forward(), par = Math.abs(f.x * W.fx + f.z * W.fz); return Math.abs(this.gone(W, q) - a) < l + (v.T.L / 2) * par + (v.T.W / 2) * (1 - par) && Math.abs(this.side(W, q) - k) < w + (v.T.W / 2) * par + (v.T.L / 2) * (1 - par); }); }
  hidden(p) { return flat(p, this.P.body()) > 60 && !this.seen(p.x, p.z); }
  clear(inWay) { const g = this.g; for (const v of [...g.vehicles.list]) { if (v.stowed || !inWay(v)) continue; const c = v.ai; if (!c || !c.path || c.cop || v.mission || v.hwMine || v.driver) return false; g.traffic.removeCar(c); v.ai = null; g.vehicles.remove(v); } return true; }
  // (traffic itself turns up from 190 m on in the picture; a car that stands across the road has to be further away than that)
  seen(x, z, y = 1.2) { const c = this.g.engine.camera.position; return Math.hypot(x - c.x, z - c.z) < 260 && this.g.traffic.hwSeen(x, z, y); }
}
