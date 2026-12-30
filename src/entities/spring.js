// A value that follows its goal like something with weight: it starts softly, never overshoots and never jerks, whatever the frame rate. (damp() in core/utils.js starts at
// full speed the moment the goal moves: in one body that is a twitch.) quick = how fast: about 95 % of the way after 4.7 / quick seconds.
export class Spring {
  constructor(x = 0) { this.x = x; this.v = 0; }
  to(goal, quick, dt) { const e = Math.exp(-quick * dt), d = this.x - goal, t = (this.v + quick * d) * dt; this.v = (this.v - quick * t) * e; return (this.x = goal + (d + t) * e); }
  set(x) { this.x = x; this.v = 0; return x; }
}
