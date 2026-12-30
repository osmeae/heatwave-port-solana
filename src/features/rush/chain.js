// The chain: what a run of daring moves is worth. Only numbers in here (no game, no page): `node tests/rush-node.mjs` plays with it in a second.
//   hit(id, label, points)            a move that is done (near miss, landing)
//   hold(id, label, perSecond, dt)    a move that goes on (drift, wrong side of the road); it must be called every frame while it lasts and ends by itself
//   drop(id)                          that move went wrong: its points are gone, the chain stays
// Every NEW kind of move makes the whole chain worth more, the same move again counts less and less: whoever mixes wins, whoever repeats one trick gets little.
// A few calm seconds bank the chain. A hard crash takes two thirds of it.
export const CALM = 4.2, KEEP = 1 / 3, MOST = 10;
const TIRED = 0.55; // the second time a move is worth 1 / 1.55, the third 1 / 2.1 ...

export class Chain {
  constructor(say) { this.say = say || (() => {}); this.kinds = new Map(); this.live = new Map(); this.clear(); }
  clear() { this.on = false; this.pot = 0; this.n = 0; this.left = 0; this.age = 0; this.hot = 0; this.kinds.clear(); this.live.clear(); }
  // stars: danger pays
  heat(stars) { if (this.on) this.hot = Math.max(this.hot, stars >= 3 ? 2 : stars ? 1 : 0); }
  get mult() { let k = this.kinds.size; for (const [id, m] of this.live) if (m.shown && !this.kinds.has(id)) k++; return Math.max(1, Math.min(MOST, k) + this.hot); }
  get sum() { let s = this.pot; for (const m of this.live.values()) if (m.shown) s += m.pts; return s; }
  get score() { return Math.round(this.sum * this.mult); }
  worth(id, points) { return points / (1 + TIRED * (this.kinds.get(id) || 0)); }

  hit(id, label, points) {
    const was = this.kinds.get(id) || 0, p = this.worth(id, points); this.pot += p; this.kinds.set(id, was + 1); this.n++; this.on = true; this.left = CALM;
    this.say('move', { id, label, points: Math.round(p), fresh: !was, mult: this.mult }); return p;
  }
  // `after` seconds until it counts at all, `most` points at the very most
  hold(id, label, perSecond, dt, after = 0.8, most = 260) {
    let m = this.live.get(id); if (!m) this.live.set(id, (m = { id, label, t: 0, pts: 0, shown: false, seen: 0 })); m.t += dt; m.seen = 0.3; m.label = label; m.pts = Math.min(most, m.pts + this.worth(id, perSecond) * dt);
    if (!m.shown && m.t >= after) { m.shown = true; this.on = true; this.say('begin', m); } if (m.shown) this.left = CALM; return m;
  }
  drop(id) { const m = this.live.get(id); if (!m) return false; this.live.delete(id); if (m.shown) this.say('spoilt', m); return m.shown; }
  end(m) { this.live.delete(m.id); if (m.shown) { const w = this.kinds.get(m.id) || 0; this.pot += m.pts; this.kinds.set(m.id, w + 1); this.n++; this.on = true; this.left = CALM; this.say('move', { id: m.id, label: m.label, points: Math.round(m.pts), fresh: !w, sec: m.t, mult: this.mult, held: true }); } }

  tick(dt, frozen = false) {
    let going = false; for (const m of this.live.values()) { m.seen -= dt; if (m.seen <= 0) this.end(m); else if (m.shown) going = true; }
    if (!this.on) return; this.age += dt; if (!going && !frozen) this.left -= dt; if (this.left <= 0) this.bank();
  }
  done(type, share) { for (const m of [...this.live.values()]) if (type === 'bank') this.end(m); const r = { score: Math.round(this.score * share), full: this.score, mult: this.mult, moves: this.n, kinds: this.kinds.size, age: this.age, hot: this.hot }; this.clear(); this.say(type, r); return r; }
  bank() { return this.on ? this.done('bank', 1) : null; }
  crash() { return this.on && this.sum > 0 ? this.done('lost', KEEP) : (this.clear(), null); }
}

// What a banked chain pays. Small ones pay by the point, big ones grow slowly: a chain of 10,000 is a story to tell, not a year's wages.
const curve = (s, k) => (s <= 1000 ? (s / 1000) * k : k * Math.pow(s / 1000, 0.55));
export const cashFor = (score) => Math.round(curve(score, 220));
export const repFor = (score) => Math.round(score <= 1000 ? 70 * Math.pow(score / 1000, 0.8) : curve(score, 70)); // small chains count a little more here: everybody gets on
