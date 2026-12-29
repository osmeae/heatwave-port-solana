// The clock of everything that stands on the screen for a while. It counts seconds of play: it rests behind the pause menu and the big map, where nobody
// can read a message, and it runs in every state (on foot, in a car, flying, swimming, in a shop). Whoever shows something gives it an end here at once.
export class Later {
  constructor() { this.m = new Map(); }
  // in `sec` seconds do fn; the same key again starts afresh
  set(key, sec, fn) { this.m.set(key, { t: sec, age: 0, fn }); }
  stop(key) { this.m.delete(key); }
  has(key) { return this.m.has(key); }
  // how long ago was this set?
  age(key) { const q = this.m.get(key); return q ? q.age : 0; }
  tick(dt) { for (const [k, q] of this.m) { q.age += dt; if ((q.t -= dt) <= 0) { this.m.delete(k); q.fn(); } } }
}
