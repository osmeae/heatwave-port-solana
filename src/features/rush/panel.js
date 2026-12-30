// The chain on the screen: one block at the right edge, above the speed and below the stars, so it never lies on the road. It is there only while something is going on.
// Written to the page only when a value changed; the numbers count at most twelve times a second.
import { HWX } from '../../core/hooks.js';

const CSS = `
.hwr{position:absolute;right:0;top:28%;width:auto;padding:.7em var(--sr) .75em 5.5em;background:linear-gradient(270deg,rgba(16,11,25,.62),rgba(16,11,25,.42) 45%,rgba(16,11,25,0));text-align:right;opacity:0;transform:translateX(1.4em);transition:opacity .22s,transform .3s cubic-bezier(.2,1.3,.4,1);--c:#fff}
.hwr.on{opacity:1;transform:none}
.hwr-t{display:flex;align-items:baseline;justify-content:flex-end;gap:.5em;transform:skewX(-8deg)}
.hwr-n{font:400 1.55em/1 Anton,Impact,sans-serif;letter-spacing:.03em;font-variant-numeric:tabular-nums;opacity:.95}
.hwr-x{font:400 3.3em/.95 Anton,Impact,sans-serif;letter-spacing:.01em;color:var(--c);filter:drop-shadow(0 0 .16em color-mix(in srgb,var(--c) 55%,transparent));display:inline-block;transform-origin:100% 70%}
.hwr-x.hit{animation:hwrhit .34s cubic-bezier(.2,1.6,.4,1)}@keyframes hwrhit{0%{transform:scale(1.55)}}
.hwr-b{height:.26em;border-radius:.2em;background:rgba(16,11,25,.62);margin:.28em 0 .34em auto;width:11em;overflow:hidden}.hwr-b i{display:block;height:100%;background:var(--c);transform-origin:100% 50%;transform:scaleX(1)}
.hwr-l div{font:800 .82em/1.45 Inter,sans-serif;letter-spacing:.03em;white-space:nowrap;opacity:.78}.hwr-l div:empty{display:none}.hwr-l div:first-child{opacity:1;font-size:.98em}.hwr-l b{color:var(--c);margin-left:.55em;font-weight:800}.hwr-l div.now{color:var(--c)}
.hwr.end .hwr-b,.hwr.end .hwr-l{display:none}.hwr.end .hwr-x{font-size:1.9em;line-height:1.2}
.hwr-r{display:none;font:800 1.05em/1.5 Inter,sans-serif;color:#7fe3a1}.hwr-r em{font-style:normal;color:#ffcf4a;margin-left:.6em}.hwr.end .hwr-r{display:block}.hwr.lost{--c:#ff6a5a!important}.hwr.lost .hwr-r{color:#ffd0c9}
.hwr.lost .hwr-t{animation:hwrlost .4s}@keyframes hwrlost{20%{transform:skewX(-8deg) translateX(-.5em)}50%{transform:skewX(-8deg) translateX(.4em)}80%{transform:skewX(-8deg) translateX(-.2em)}}
body.touch .hwr{position:static;order:3;align-self:flex-start;width:auto;text-align:left;transform:none;display:none;padding:.35em .7em .4em;border-radius:.6em;background:var(--card)}body.touch .hwr.on{display:block}body.touch .hwr-t{justify-content:flex-start;flex-direction:row-reverse;gap:.45em}body.touch .hwr-x{font-size:2em}body.touch .hwr-n{font-size:1.2em}body.touch .hwr-b{margin:.2em 0;width:7em}body.touch .hwr-b i{transform-origin:0 50%}body.touch .hwr-l div:not(:first-child){display:none}
`;
const TINT = ['#fff', '#fff', '#fff0c4', '#ffdf8a', '#ffc65a', '#ffa552', '#ff7f5c', '#ff5f86', '#ff4aa8', '#e05cff', '#7d8bff', '#4fd2ff', '#29f0ff'], num = (n) => Math.round(n).toLocaleString('en-US');

export class Panel {
  constructor(chain) { this.C = chain; this.shown = 0; this.t = 0; this.until = 0; this.rows = []; this.v = {}; }
  build() {
    if (!document.getElementById('hwr-css')) { const st = document.createElement('style'); st.id = 'hwr-css'; st.textContent = CSS; document.head.appendChild(st); }
    const e = (this.el = document.createElement('div')); e.className = 'hwr'; e.innerHTML = '<div class="hwr-t"><span class="hwr-n">0</span><span class="hwr-x">×1</span></div><div class="hwr-b"><i></i></div><div class="hwr-l"><div></div><div></div><div></div></div><div class="hwr-r"></div>'; HWX.g.hud.root.appendChild(e);
    const q = (s) => e.querySelector(s); this.x = q('.hwr-x'); this.n = q('.hwr-n'); this.b = q('.hwr-b i'); this.l = [...q('.hwr-l').children]; this.r = q('.hwr-r');
  }
  set(k, x, fn) { if (this.v[k] !== x) { this.v[k] = x; fn(x); } }
  cls(c, on) { this.set('c' + c, on, (v) => this.el.classList.toggle(c, v)); }
  // a finished move becomes the first line of the list
  move(label, points) { this.rows.unshift([label, points]); this.rows.length = Math.min(3, this.rows.length); this.kick(); this.lines(); }
  kick() { this.x.classList.remove('hit'); void this.x.offsetWidth; this.x.classList.add('hit'); }
  lines() {
    let live = null; for (const m of this.C.live.values()) if (m.shown) live = m; const L = live ? [[live.label, live.t.toFixed(1) + 's', 1], ...this.rows] : this.rows;
    for (let i = 0; i < 3; i++) { const q = L[i], h = q ? `${q[0]}<b>${q[2] ? q[1] : '+' + q[1]}</b>` : ''; this.set('l' + i, h, (x) => { this.l[i].innerHTML = x; }); this.set('w' + i, !!(q && q[2]), (x) => this.l[i].classList.toggle('now', x)); }
  }
  // the end of a chain: what it brought (or what a crash left of it)
  end(r, cash, rep, lost) {
    this.rows.length = 0; if (r.score < 40 && !lost) { this.until = 0; return this.cls('on', false); }
    this.cls('end', true); this.cls('lost', !!lost); this.x.textContent = lost ? 'CRASHED' : r.score >= 6000 ? 'LEGENDARY' : r.score >= 2500 ? 'OUTRAGEOUS' : r.score >= 1000 ? 'SUPERB' : 'BANKED'; this.v.x = ''; this.n.textContent = num(r.score); this.v.n = -1; this.r.innerHTML = `+$${num(cash)}<em>REP +${rep}</em>`; this.cls('on', true); this.kick(); this.until = lost ? 1.9 : 2.3; this.shown = 0;
  }
  tick(dt) {
    const C = this.C, going = C.on; if (going && this.until > 0 && C.sum > 0) { this.until = 0; this.cls('end', false); this.cls('lost', false); }
    if (!going) { if (this.until > 0 && (this.until -= dt) <= 0) { this.cls('on', false); this.off = 0.3; } if (this.off > 0 && (this.off -= dt) <= 0) { this.cls('end', false); this.cls('lost', false); } if (this.until <= 0) this.cls('on', false); return; }
    this.cls('end', false); this.cls('lost', false); this.cls('on', true); if ((this.t -= dt) > 0) return; this.t = 0.08; const m = C.mult, s = C.sum; this.shown += (s - this.shown) * 0.55; if (Math.abs(s - this.shown) < 1) this.shown = s;
    this.set('n', Math.round(this.shown), (x) => { this.n.textContent = num(x); }); this.set('x', m, (x) => { this.x.textContent = '×' + x; this.el.style.setProperty('--c', TINT[Math.min(12, x)]); this.kick(); }); this.set('b', Math.round(Math.max(0, C.left / 4.2) * 40) / 40, (x) => { this.b.style.transform = `scaleX(${x})`; }); this.lines();
  }
  hide() { this.rows.length = 0; this.until = 0; this.cls('on', false); this.cls('end', false); this.cls('lost', false); }
}
