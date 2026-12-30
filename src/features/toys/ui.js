// The toys on the screen: the nitro bar and the row of gadgets above the speed (only what he has, only where it can be used), one round button each on a phone,
// and the second of glory when a new one is his.
import { HWX } from '../../core/hooks.js';
import { ICONS, svg } from '../../game/icons.js';

Object.assign(ICONS, {
  nitro: 'M12.8 1.6c.9 3.6 5.9 6.4 5.9 12a6.7 6.7 0 0 1-13.4 0c0-3 1.7-4.6 2.9-6.6.5 1.5 1 2.2 1.9 2.9.2-3 .9-5.9 2.7-8.3zM12 12.3c-.5 1.6-2.5 2.6-2.5 4.6a2.5 2.5 0 0 0 5 0c0-2-1.9-2.8-2.5-4.6z',
  valet: 'M8.4 2.2a5.4 5.4 0 0 1 5.2 6.9l7.6 7.6v4.5h-4.4v-2.4h-2.4v-2.4H12l-1.9-1.9A5.4 5.4 0 1 1 8.4 2.2zM6.9 4.9a1.9 1.9 0 1 0 0 3.8 1.9 1.9 0 0 0 0-3.8z',
  oil: 'M12 2c2.7 4 6.6 7.900 6.600 12.300A6.600 6.600 0 0 1 12 21a6.600 6.600 0 0 1-6.600-6.700C5.400 9.900 9.300 6 12 2zM8.200 13.600c-.2 2.700 1.200 4.500 3.600 4.900v-1.700c-1.400-.3-2.100-1.400-2-3.200z',
  plate: 'M2.600 6.600h18.800a1.200 1.200 0 0 1 1.200 1.200v8.400a1.200 1.200 0 0 1-1.200 1.200H2.600a1.200 1.200 0 0 1-1.200-1.200V7.800a1.200 1.200 0 0 1 1.200-1.200zm.8 2v6.800h17.200V8.600zM5.400 10h1.700v4H5.400zm3.200 0h3v1.300h-1.500V14H8.600zm4.400 0h1.700v4H13zm3.200 0h2.700v4h-2.700z',
  shell: 'M12 2.200l8.200 3.100v6.200c0 5.100-3.400 8.900-8.200 10.300-4.800-1.400-8.200-5.200-8.200-10.300V5.300zm0 2.300L6 6.800v4.700c0 3.900 2.400 6.700 6 8zM12 7l1.300 3 3.200.3-2.400 2.100.7 3.200L12 13.900z',
  shock: 'M2 9.600h3.600l5.200-4v12.800l-5.200-4H2zM13.200 8.200c1.300.9 2 2.300 2 3.800s-.7 2.900-2 3.800zM14.900 4.700a9 9 0 0 1 0 14.600l-1-1.500a7.200 7.200 0 0 0 0-11.600zM17.300 1.900a12.600 12.600 0 0 1 0 20.200l-1-1.500a10.800 10.800 0 0 0 0-17.200z',
  jam: 'M12 9.400a2.600 2.600 0 0 1 1.200 4.900V22h-2.400v-7.700A2.600 2.600 0 0 1 12 9.400zM7.300 6.800l1.600 1.600a5 5 0 0 0 0 7.100l-1.600 1.700a7.400 7.400 0 0 1 0-10.400zm9.400 0a7.400 7.400 0 0 1 0 10.400l-1.600-1.700a5 5 0 0 0 0-7.100zM3.100 2.600L21.400 20.900l-1.600 1.600L1.500 4.200z',
  spring: 'M12 1.800l6 6h-3.700v2.300H9.700V7.800H6zM6.200 11.400h11.600v2L8.900 14.900h8.900v2L8.900 18.400h8.900v2.900H6.200v-2l8.900-1.500H6.200v-2l8.900-1.500H6.200z',
  drop: 'M12 1.600c5.700 0 10 3.700 10 8.300H2c0-4.600 4.300-8.300 10-8.300zM3.600 10.900h1.500l3 4.300h7.800l3-4.300h1.500l-3.300 4.900 1 2.700v3.600h-2v-1.400H7.900v1.400h-2v-3.600l1-2.700zM8.700 16.600l-.7 2h8l-.7-2z',
  crown: 'M2.400 6.200l5 4L12 3.400l4.600 6.800 5-4-1.900 11.600H4.300zM4.300 19.200h15.400v2.200H4.300z',
});
const CSS = `
.hwt{display:none;flex-direction:column;align-items:flex-end;gap:.5em;margin-bottom:.45em}.hwt.on{display:flex}
.hwt-row{display:flex;gap:.36em}.hwt-i{position:relative;width:2.35em;height:2.35em;border-radius:.6em;background:rgba(16,11,25,.66);display:none;align-items:center;justify-content:center;overflow:hidden;color:#cfc8dc;box-shadow:0 0 0 1px rgba(255,255,255,.1)}
.hwt-i.has{display:flex}.hwt-i svg{width:1.4em;height:1.4em;position:relative}.hwt-i u{position:absolute;left:0;right:0;bottom:0;height:100%;background:rgba(255,255,255,.16);transform-origin:50% 100%;transform:scaleY(0)}.hwt-i em{position:absolute;right:.22em;top:.02em;font:800 .62em Inter,sans-serif;opacity:.75;font-style:normal}
.hwt-i.rdy{color:#fff}.hwt-i.pick{box-shadow:0 0 0 .14em var(--cyan);color:var(--cyan)}.hwt-i.run{background:var(--cyan);color:#12101c}.hwt-i.pop{animation:hwtp .5s}@keyframes hwtp{30%{transform:scale(1.35)}}
.hwt-n{display:none;align-items:center;gap:.5em}.hwt-n.has{display:flex}.hwt-n svg{width:1.05em;height:1.05em;color:#8fd6ff}.hwt-n b{display:block;width:8.6em;height:.5em;border-radius:.3em;background:rgba(16,11,25,.7);overflow:hidden}.hwt-n i{display:block;height:100%;transform-origin:0 50%;background:linear-gradient(90deg,#2f7bff,#57e0ff);transition:background .3s}.hwt-n.full svg{color:#fff}.hwt-n.use svg{color:#fff;transform:scale(1.25)}.hwt-n.free i{background:linear-gradient(90deg,#ff8a26,#ffe27a)}
body.touch .hwt-row{display:none}body.touch .hwt{margin:0;order:-1;align-items:flex-start}body.touch .hwt-n b{width:5.4em}
.hwt-new{position:absolute;left:0;right:0;top:15%;display:none;flex-direction:column;align-items:center;text-align:center;padding:1em 2em 1.3em;background:radial-gradient(closest-side,rgba(16,11,25,.8),rgba(16,11,25,.55) 55%,rgba(16,11,25,0));opacity:0;transition:opacity .35s}.hwt-new.on{opacity:1}
.hwt-new .ic{position:relative;width:5.2em;height:5.2em;display:flex;align-items:center;justify-content:center;border-radius:50%;color:#fff;background:conic-gradient(from 210deg,#ff3e9a,#ff8a5c,#ffcf4a,#29e6ff,#ff3e9a);box-shadow:0 0 2.6em rgba(255,110,160,.55)}.hwt-new .ic:before{content:"";position:absolute;inset:.22em;border-radius:50%;background:#1a1228}.hwt-new .ic svg{position:relative;width:3em;height:3em}
.hwt-new.on .ic{animation:hwtn .6s cubic-bezier(.2,1.5,.4,1)}@keyframes hwtn{0%{transform:scale(.2) rotate(-60deg)}}.hwt-new small{font:800 .95em Inter,sans-serif;color:var(--gold);margin:.8em 0 .1em}.hwt-new div.t{font:400 clamp(2.2em,5.4vw,4.4em)/1.04 Anton,Impact,sans-serif;letter-spacing:.03em;text-shadow:none;background:linear-gradient(180deg,#fff 12%,#ffe3a1 46%,#ff8a5c 70%,#ff3e9a);-webkit-background-clip:text;background-clip:text;color:transparent;filter:drop-shadow(0 .04em .02em rgba(18,14,25,.9))}.hwt-new p{margin:.35em 0 0;font-size:1.16em;font-weight:700}
body.touch .hwt-new{top:20%}body.touch .hwt-new .ic{width:3.6em;height:3.6em}body.touch .hwt-new .ic svg{width:2.1em;height:2.1em}
.tc-btns>.tc-b[data-k=g]{right:10.6em;bottom:18.2em;width:5.8em;height:5.8em;overflow:hidden}.tc-btns>.tc-b[data-k=nitro]{right:2.4em;bottom:12.2em;width:6.6em;height:6.6em;background:rgba(47,123,255,.5)}
.tc.nos:is([data-st=car],[data-st=boat]) .tc-btns>[data-k=enter]{bottom:19.6em!important}.tc[data-st=foot] .tc-btns>.tc-b[data-k=g]{right:16.4em;bottom:16.4em}
`;
const mask = (n) => `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24'><path fill-rule='evenodd' d='${ICONS[n]}'/></svg>`)}")`;

export class ToyUI {
  constructor(list) { this.list = list; this.v = {}; this.q = []; this.t = 0; }
  build(g) {
    this.g = g; const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st); const e = (this.el = document.createElement('div')); e.className = 'hwt';
    e.innerHTML = `<div class="hwt-row">${this.list.filter((t) => t.key).map((t) => `<div class="hwt-i" data-id="${t.id}"><u></u>${svg(t.icon)}<em>${t.key}</em></div>`).join('')}</div><div class="hwt-n">${svg('nitro')}<b><i></i></b></div>`; const br = g.hud.root.querySelector('.hud-br'); br.insertBefore(e, br.querySelector('.hud-speed'));
    this.items = Object.fromEntries([...e.querySelectorAll('.hwt-i')].map((x) => [x.dataset.id, x])); this.n = e.querySelector('.hwt-n'); this.ni = this.n.querySelector('i'); const c = (this.card = document.createElement('div')); c.className = 'hwt-new'; c.innerHTML = '<div class="ic"></div><small></small><div class="t"></div><p></p>'; g.hud.root.appendChild(c);
  }
  set(k, x, fn) { if (this.v[k] !== x) { this.v[k] = x; fn(x); } }
  // touch: two round buttons in the arc of the right thumb. The nitro one belongs to the pedals: the thumb slides up from GAS (game/touch.js)
  touch() {
    const T = this.g.touch, b = T && T.b; if (!T || !T.enabled || !b) return; if (!b.g) return; const s = T.st, H = HWX.toys, wheels = s === 'car' || s === 'boat', cur = H.pick(), show = !!cur && (wheels || s === 'foot');
    this.set('tg', show, (v) => b.g.classList.toggle('no', !v)); this.set('tn', wheels && H.has('nitro'), (v) => { b.nitro.classList.toggle('no', !v); b.nitro.vis = v; T.root.classList.toggle('nos', v); }); if (!show) return;
    this.set('tl', cur.id, () => { b.g.style.setProperty('--i', mask(cur.icon)); b.g.textContent = cur.word; }); this.set('tr', cur.left <= 0, (v) => { b.g.style.opacity = v ? 1 : 0.45; });
  }
  tick(dt, N) {
    this.cards(dt); if ((this.t -= dt) > 0) return; this.t = 0.1; const H = HWX.toys, w = H.where(), ride = w === 'car' || w === 'boat'; this.touch(); this.set('on', ride && H.top > 0, (v) => this.el.classList.toggle('on', v)); if (!ride) return;
    const cur = H.pick(); for (const t of this.list) { const e = this.items[t.id]; if (!e) continue; const has = H.has(t.id) && t.at.includes(w), k = Math.round(Math.max(0, t.left / t.cd) * 30) / 30; this.set(t.id + 'h', has, (v) => e.classList.toggle('has', v)); if (!has) continue; this.set(t.id + 'k', k, (v) => { e.children[0].style.transform = `scaleY(${v})`; }); this.set(t.id + 'r', k <= 0, (v) => { e.classList.toggle('rdy', v); if (v && this.v[t.id + 'q']) { e.classList.remove('pop'); void e.offsetWidth; e.classList.add('pop'); } this.v[t.id + 'q'] = 1; }); this.set(t.id + 'p', cur === t && k <= 0, (v) => e.classList.toggle('pick', v)); this.set(t.id + 'u', !!(t.busy && t.busy()), (v) => e.classList.toggle('run', v)); }
    const nos = H.has('nitro'); this.set('nh', nos, (v) => this.n.classList.toggle('has', v)); if (nos) { this.set('nk', Math.round(N.free ? 100 : N.tank), (v) => { this.ni.style.transform = `scaleX(${v / 100})`; this.n.classList.toggle('full', v > 99); }); this.set('nu', N.on, (v) => this.n.classList.toggle('use', v)); this.set('nf', !!N.free, (v) => this.n.classList.toggle('free', v)); }
  }
  // ---------- "NITRO": the second of glory. Waits for a calm moment: never over another title, an arrest, a race's last metres ----------
  announce(t, level, title) { if (!this.q.some((x) => x.t === t)) this.q.push({ t, level, title, age: 0 }); }
  cards(dt) {
    const g = this.g, H = g.hud; if (this.showing) { this.showing.t -= dt; if (g.deathT !== undefined || this.showing.t <= 0) this.closeCard(); return; } const n = this.q[0]; if (!n) return; n.age += dt; if (n.age < 0.7 || g.deathT !== undefined || g.player.state === 'busted' || document.body.classList.contains('titled') || H.mapOpen || (HWX.interiors && HWX.interiors.zone)) return;
    this.q.shift(); this.showing = { t: 4.6 }; const c = this.card; c.children[0].innerHTML = svg(n.t.icon); c.children[1].textContent = `LEVEL ${n.level} · ${n.title}`; c.children[2].textContent = n.t.name; c.children[3].innerHTML = HWX.toys.how(n.t, this.g.input.device); c.style.display = 'flex'; document.body.classList.add('titled'); void c.offsetWidth; c.classList.add('on'); g.audio.play('toy_new', {}); g.input.pad.rumble(0.6, 0.9, 420);
  }
  closeCard() { this.showing = null; this.card.classList.remove('on'); if (!this.g.hud.later.has('big')) document.body.classList.remove('titled'); this.g.hud.later.set('toycard', 0.4, () => { if (!this.showing) this.card.style.display = 'none'; }); }
  wipe() { this.q.length = 0; if (this.showing) this.closeCard(); }
}
