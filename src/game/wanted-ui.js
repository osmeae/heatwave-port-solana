import { HWX } from '../core/hooks.js';
import * as THREE from 'three';
import { clamp } from '../core/utils.js';
import { CRIMES, STARS_AT } from './crime.js';
import { STEP } from './search.js';

// Everything the player sees of the police system: stars, what was reported, phones over the heads of callers, shouted orders,
// the search area on the maps, the way to give up, and the police record.
const STAR = 'M12 1.6l3.15 6.55 7.2.95-5.27 4.98 1.33 7.14L12 17.75l-6.41 3.47 1.33-7.14L1.65 9.1l7.2-.95z';
const PHONE = '<svg viewBox="0 0 24 24"><rect x="7" y="2.5" width="10" height="19" rx="2.2" fill="#fff"/><rect x="8.6" y="5" width="6.8" height="11.6" fill="#22303f"/><circle cx="12" cy="19.1" r="1.1" fill="#22303f"/></svg>';
const EYE = '<svg viewBox="0 0 24 24"><path fill="none" stroke="#fff" stroke-width="2" d="M2.5 12S6 5.8 12 5.8 21.5 12 21.5 12 18 18.2 12 18.2 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3" fill="#fff"/></svg>';
const CSS = `
.hwp-stars{display:flex;gap:3px;margin-top:2px;height:26px;opacity:0;transition:opacity .4s}
.hwp-stars.show{opacity:1}
.hwp-stars u{position:relative;width:26px;height:26px;text-decoration:none}
.hwp-stars svg{position:absolute;inset:0;width:100%;height:100%;filter:drop-shadow(0 1px 1.5px rgba(0,0,0,.85))}
.hwp-stars .o{fill:rgba(8,12,18,.38);stroke:rgba(255,255,255,.42);stroke-width:1.5}
.hwp-stars .f{fill:#fff}
.hwp-stars.warm .f{fill:#ffb84a}
.hwp-stars.out .f{animation:hwpo 1.15s ease-in-out infinite}
@keyframes hwpo{50%{opacity:.38}}
.hwp-stars.up .f{animation:hwpu .32s steps(1) 4}
@keyframes hwpu{0%{fill:#ff4a4a}50%{fill:#5b93ff}}
.hwp-st{height:0;margin:0;font:800 11px/1.35 Inter,sans-serif;letter-spacing:.13em;text-shadow:0 1px 3px #000;color:#fff;opacity:0;transition:opacity .3s;text-align:right}
.hwp-st.show{height:auto;margin-top:5px;opacity:1}
.hwp-st.calm{color:#8fe39a}.hwp-st.look{color:#ffc65a}.hwp-st.bad{color:#ff7a6b}
.hwp-st i{display:block;width:132px;height:4px;margin:4px 0 0 auto;border-radius:2px;background:rgba(0,0,0,.5);overflow:hidden}
.hwp-st i b{display:block;height:100%;width:0;background:currentColor}
.hwp-st small{display:block;margin-top:3px;font:800 11px Inter,sans-serif;letter-spacing:.13em;color:#ff9a5a}
.hwp-feed{display:flex;flex-direction:column;align-items:flex-end;gap:3px;margin-top:4px}
.hwp-feed div{font:700 13px/1.3 Inter,sans-serif;text-shadow:0 1px 3px #000;padding:3px 9px 3px 22px;border-right:3px solid #ff5a5a;background:linear-gradient(90deg,rgba(8,12,18,0),rgba(8,12,18,.62) 24%);transition:opacity .5s,transform .5s}
.hwp-feed div span{font-weight:500;opacity:.8}
.hwp-ic{position:absolute;left:0;top:0;width:34px;height:34px;margin:-17px 0 0 -17px;border-radius:50%;background:conic-gradient(#ffc93d calc(var(--p,0)*1turn),rgba(10,14,20,.55) 0);display:none;box-shadow:0 1px 6px rgba(0,0,0,.6);will-change:transform}
.hwp-ic:before{content:"";position:absolute;inset:3px;border-radius:50%;background:#22303f}
.hwp-ic svg{position:absolute;left:8px;top:8px;width:18px;height:18px}
.hwp-ic.no{background:#39424c;opacity:0;transition:opacity .9s .25s}
.hwp-ic.no:after{content:"";position:absolute;left:5px;right:5px;top:15.5px;height:3px;background:#ff5a5a;transform:rotate(-45deg)}
.hwp-ic.edge{opacity:.8}
.hwp-bk{position:absolute;left:0;top:0;display:none;transform:translate(-50%,-100%);will-change:transform}
.hwp-bk span{display:block;transform:translate(-50%,-100%);white-space:nowrap;padding:5px 10px;border-radius:9px;background:rgba(245,248,252,.94);color:#101820;font:700 13px Inter,sans-serif;box-shadow:0 1px 6px rgba(0,0,0,.5)}
.hwp-chip{position:fixed;left:50%;bottom:calc(max(18px,env(safe-area-inset-bottom)) + 74px);transform:translateX(-50%);z-index:13;display:none;align-items:center;gap:8px;padding:7px 13px;border-radius:20px;background:rgba(10,14,20,.74);color:#fff;font:700 13px Inter,sans-serif;pointer-events:none}
.hwp-chip kbd{font:800 12px Inter,sans-serif;background:#fff;color:#101820;border-radius:4px;padding:2px 7px}
.touch .hwp-chip{pointer-events:auto;padding:12px 18px;border:2px solid rgba(255,255,255,.45);bottom:calc(max(14px,env(safe-area-inset-bottom)) + 96px)}
.hwp-rec{display:grid;grid-template-columns:repeat(4,1fr);gap:10px;margin:4px 0 14px}
.hwp-rec div{background:rgba(255,255,255,.06);border-radius:8px;padding:12px}
.hwp-rec b{display:block;font:400 34px/1.05 Anton,Impact,sans-serif}
.hwp-rec span{font:700 12px Inter,sans-serif;opacity:.75}
.hwp-rows{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,250px),1fr));gap:2px 26px}
.hwp-rows div{display:flex;justify-content:space-between;padding:7px 0;border-bottom:1px solid rgba(255,255,255,.08)}
.hwp-rows b{color:#ffd84a}
@media (max-width:600px){.hwp-rec{grid-template-columns:repeat(2,1fr)}.hwp-st i{width:96px}.hwp-feed div{font-size:12px}}
.touch .hwp-stars{height:21px}.touch .hwp-stars u{width:21px;height:21px}
`;
const HID = { parked: 'JUST A PARKED CAR · SIT STILL', traffic: 'LOST IN THE TRAFFIC', crowd: 'LOST IN THE CROWD' };
const _v = new THREE.Vector3();
const money = (n) => '$' + Math.round(n).toLocaleString('en-US');

const P_T = (P) => P.law.t;
export class WantedUI {
  constructor(police) { this.P = police; this.g = police.g; this.icons = []; this.barks = []; this.cache = {}; this.fills = [-1, -1, -1, -1, -1]; this.ready = false; }

  mount() {
    const hud = this.g.hud, root = hud && hud.root; if (!root || this.ready) return;
    const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
    const mk = (cls, html = '', to = root) => { const d = document.createElement('div'); d.className = cls; d.innerHTML = html; to.appendChild(d); return d; };
    const svg = (c) => `<svg viewBox="0 0 24 24"><path class="${c}" d="${STAR}"/></svg>`;
    this.stars = document.createElement('div'); this.stars.className = 'hwp-stars'; this.stars.innerHTML = `<u>${svg('o')}${svg('f')}</u>`.repeat(5);
    this.fill = [...this.stars.querySelectorAll('.f')].map((p) => p.parentNode);
    // the old star row keeps working in the background; ours takes its place on the screen
    const old = root.querySelector('.hud-stars'), col = root.querySelector('.hud-tr') || root;
    if (old) old.replaceWith(this.stars); else col.appendChild(this.stars);
    this.st = mk('hwp-st', '<span></span><i><b></b></i><small></small>', col); this.stT = this.st.children[0]; this.stI = this.st.children[1]; this.stB = this.stI.firstChild; this.stS = this.st.children[2];
    this.fd = mk('hwp-feed', '', col);
    this.ic = [0, 1, 2, 3].map(() => mk('hwp-ic')); this.bk = [0, 1].map(() => mk('hwp-bk', '<span></span>'));
    this.chip = mk('hwp-chip', '', document.body); this.chip.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); this.P.surrender(!this.P.surrendering); });
    const b0 = hud.blips.bind(hud); hud.blips = () => (this.P.wanted ? b0() : b0().filter((b) => b.kind !== 'police' && b.kind !== 'cop')); // calm police do not flash on the map
    this.recordTab(); this.ready = true;
  }
  set(key, val, fn) { if (this.cache[key] !== val) { this.cache[key] = val; fn(val); } }

  // ---------------- stars and status ----------------
  tick(dt) {
    if (!this.ready) return;
    const P = this.P, S = P.search, W = P.wanted, out = W > 0 && !P.seen, warm = !W && P.law.heat >= 3;
    this.set('show', W > 0 || warm, (v) => this.stars.classList.toggle('show', v));
    this.set('warm', warm, (v) => this.stars.classList.toggle('warm', v));
    this.set('out', out, (v) => this.stars.classList.toggle('out', v));
    for (let i = 0; i < 5; i++) {
      const f = i < W - 1 ? 1 : i === W - 1 ? (out ? 1 - 0.92 * clamp(S.hide / STEP[W], 0, 1) : 1) : !W && i === 0 && warm ? clamp(P.law.heat / STARS_AT[1], 0, 1) : W || warm ? 0 : this.fills[i];
      if (f !== this.fills[i] && (Math.abs(f - this.fills[i]) > 0.015 || f === 0 || f === 1)) { this.fills[i] = f; this.fill[i].style.clipPath = f >= 1 ? 'none' : `inset(${((1 - f) * 100).toFixed(1)}% 0 0 0)`; }
    }
    let t = '', c = '', bar = -1; const p = this.g.player, busy = p.state !== 'dead' && p.state !== 'busted';
    if (W && busy) {
      const need = P.bustNeed(), cuff = P.bustT / need;
      if (cuff > 0.12) { t = P.surrendering ? 'BEING ARRESTED' : 'BEING ARRESTED · MOVE TO GET AWAY'; c = 'bad'; bar = cuff; }
      else if (P.surrendering) { t = 'HANDS UP · WAIT FOR THE OFFICERS'; c = 'look'; }
      else if (out && S.recog > 0.2) { t = 'THEY ARE LOOKING AT YOU'; c = 'look'; bar = S.recog; }
      else if (out && S.waiting) { t = 'POLICE ARE ON THE WAY · LEAVE'; }
      else if (out && S.hiding.noise > 1.4) { t = 'PEOPLE ARE CALLING · DRIVE CALMLY'; c = 'look'; }
      else if (out) { const s = Math.ceil(S.left); t = `${HID[S.hidden] || 'OUT OF SIGHT · STAY HIDDEN'} ${s} S`; c = 'calm'; }
      else if (P.chief.plan && P.chief.plan.text && p.state === 'car') { const m = P.chief.plan.mark, b = P.body(), d = m && m.kind !== 'none' ? Math.round(Math.hypot(m.x - b.x, m.z - b.z) / 10) * 10 : 0; t = P.chief.plan.text + (d > 30 ? ` · ${d} M` : ''); c = 'bad'; }
      else t = P.heli && P.heli.on && P.heli.spot ? 'THE HELICOPTER SEES YOU' : W === 1 && p.state === 'car' ? 'PULL OVER OR LOSE THEM' : 'THEY SEE YOU · GET OUT OF SIGHT';
    }
    this.set('st', t, (v) => { if (v) this.stT.textContent = v; });
    this.set('stc', c, (v) => { this.st.classList.toggle('calm', v === 'calm'); this.st.classList.toggle('look', v === 'look'); this.st.classList.toggle('bad', v === 'bad'); });
    this.set('bar', bar < 0 ? -1 : Math.round(clamp(bar, 0, 1) * 40), (v) => { this.stI.style.display = v < 0 ? 'none' : 'block'; if (v >= 0) this.stB.style.width = v * 2.5 + '%'; });
    const flat = p.state === 'car' && p.vehicle && p.vehicle.flats ? (p.vehicle.flats & (p.vehicle.flats - 1) ? 'FLAT TYRES' : 'FLAT TYRE') : '';
    this.set('flat', flat, (v) => { this.stS.textContent = v; });
    this.set('stv', !!(t || flat), (v) => this.st.classList.toggle('show', v));
    if (this.fd.firstChild) this.reports(dt); this.overlays(dt); this.hint();
  }
  raised() { if (!this.ready) return; const c = this.stars.classList; c.remove('up'); void this.stars.offsetWidth; c.add('up'); clearTimeout(this.upT); this.upT = setTimeout(() => c.remove('up'), 1400); }

  // "Car theft – reported by a witness"
  feed(what, how) {
    if (!this.ready) return;
    const k = what + how; for (const c of this.fd.children) if (c.key === k && !c.gone) { c.age = Math.min(c.age, 2.5); return; } // the same report again stays a little longer instead of standing there twice
    const d = document.createElement('div'); d.key = k; d.age = 0; d.textContent = what; const s = document.createElement('span'); s.textContent = ' – ' + how; d.appendChild(s); this.fd.appendChild(d);
    while (this.fd.children.length > 3) this.fd.firstChild.remove();
  }
  reports(dt) { const L = this.fd.children; for (let i = L.length - 1; i >= 0; i--) { const d = L[i]; d.age += dt; if (d.age > 5.8) d.remove(); else if (d.age > 5.2 && !d.gone) { d.gone = true; d.style.opacity = 0; d.style.transform = 'translateX(18px)'; } } }
  // nothing is left of the game before
  wipe() { if (!this.ready) return; this.fd.textContent = ''; for (const el of this.ic) { if (el.w) el.w.icon = null; el.w = null; el.gone = 0; el.style.display = 'none'; } for (const el of this.bk) { el.cop = null; el.t = 0; el.on = false; el.style.display = 'none'; } }

  // ---------------- things that float over people ----------------
  place(el, x, y, z, edge) {
    const cam = this.g.engine.camera, w = innerWidth, h = innerHeight; _v.set(x, y, z).project(cam);
    let sx = _v.x, sy = _v.y; const back = _v.z > 1; if (back) { sx = -sx; sy = -sy; }
    const m = Math.max(Math.abs(sx) / 0.9, Math.abs(sy) / 0.82), off = back || m > 1;
    if (off) { if (!edge) return false; const k = 1 / Math.max(m, back ? 0.01 : 1); sx *= k; sy *= k; }
    el.style.transform = `translate3d(${(((sx + 1) / 2) * w).toFixed(1)}px,${(((1 - sy) / 2) * h).toFixed(1)}px,0)`;
    if (edge && el.off !== off) { el.off = off; el.classList.toggle('edge', off); }
    return true;
  }
  overlays(dt) {
    const L = this.P.law.witnesses;
    for (const el of this.ic) {
      const w = el.w; if (!w) continue;
      if (el.gone) { if ((el.gone -= dt) <= 0) { el.gone = 0; el.w = null; w.icon = null; el.style.display = 'none'; el.classList.remove('no'); continue; } } else if (!L.includes(w)) { el.w = null; w.icon = null; el.style.display = 'none'; continue; }
      const o = w.pos(), up = !!(HWX.flying && HWX.flying(this.g.player)), seen = this.place(el, o.x, o.y + (w.car ? w.car.v.T.H + 0.75 : 2.15), o.z, !up); el.style.visibility = seen ? '' : 'hidden'; // from an aircraft only who is in the picture: the edge belongs to the instruments
      const p = Math.round((1 - w.left / w.dur) * 40) / 40; if (el.p !== p) { el.p = p; el.style.setProperty('--p', p); }
      if (el.ph !== w.phase) { el.ph = w.phase; el.innerHTML = w.phase === 'look' ? EYE : PHONE; }
    }
    for (const w of L) if (!w.icon) { const el = this.ic.find((e) => !e.w); if (!el) break; el.w = w; w.icon = el; el.p = -1; el.ph = ''; el.gone = 0; el.classList.remove('no'); el.style.display = 'block'; }
    for (const el of this.bk) { if (!el.cop) continue; el.t -= dt; const c = el.cop, on = el.t > 0 && c.alive && this.place(el, c.pos.x, c.pos.y + 2.05, c.pos.z, false); if (el.t <= 0 || !c.alive) el.cop = null; if (el.on !== on) { el.on = on; el.style.display = on ? 'block' : 'none'; } }
  }
  dropIcon(w, why) { const el = w.icon; if (!el) return; if (why === 'scared' || why === 'stopped') { el.gone = 1.1; el.classList.add('no'); } else { el.w = null; w.icon = null; el.style.display = 'none'; } }
  bark(cop, text) { if (!this.ready) return; const el = this.bk.find((e) => !e.cop) || this.bk[0]; el.cop = cop; el.t = 2.4; el.on = undefined; el.firstChild.textContent = text; }

  // the way to give up is shown when it makes sense: police on you and close
  hint() {
    const P = this.P, p = this.g.player, touch = !!(this.g.touch && this.g.touch.enabled), hud = this.g.hud;
    const on = P.surrendering || (P.wanted > 0 && P.seen && !hud.mapOpen && !this.g.paused && (p.state === 'foot' || p.state === 'car') && P.closest < 26 && (P.speed() < 3 || p.health < 45));
    this.set('chip', !on ? '' : (P.surrendering ? 'c' : 'g') + touch, (v) => {
      this.chip.style.display = v ? 'flex' : 'none'; if (v) this.chip.innerHTML = (touch ? '' : '<kbd>X</kbd>') + (P.surrendering ? 'Put your hands down' : 'Give up');
    });
  }

  // ---------------- maps ----------------
  mapKey() { const P = this.P; let k = P.wanted && !P.seen ? P.searchRadius().toFixed(0) + ':' + P.search.heatOf().toFixed(2) : ''; for (const e of P.search.eyes()) k += '|' + e.yaw.toFixed(1); for (const c of P.patrol.cars) k += c.v.group.position.x.toFixed(0) + c.v.group.position.z.toFixed(0); const M = P.chief.plan && P.chief.plan.mark; if (M) k += M.x.toFixed(0) + M.z.toFixed(0) + ((P.law.t * 8) | 0); return k + this.P.law.witnesses.length; }
  // where the plan of the commander waits: a red ring that beats, with a sign in it
  drawPlan(c, M, pos, scale) {
    const x = M.x - pos.x, z = M.z - pos.z, k = 0.5 + 0.5 * Math.sin(P_T(this.P) * 7), r = 11 + 4 * k; c.beginPath(); c.arc(x, z, r, 0, 6.2832); c.lineWidth = 2.6 / scale; c.strokeStyle = `rgba(255,70,60,${(0.95 - 0.45 * k).toFixed(2)})`; c.stroke(); c.beginPath(); c.arc(x, z, 8, 0, 6.2832); c.fillStyle = M.kind === 'nemesis' ? '#111418' : '#e8362c'; c.fill(); c.lineWidth = 2.4; c.strokeStyle = '#fff'; c.beginPath();
    if (M.kind === 'spikes') { for (let i = -1; i <= 1; i++) { c.moveTo(x - 2 + i * 3.4, z + 3); c.lineTo(x + i * 3.4, z - 3.4); c.lineTo(x + 2 + i * 3.4, z + 3); } } else if (M.kind === 'ramp') { c.moveTo(x - 5, z + 3); c.lineTo(x + 4, z - 3); c.lineTo(x + 4, z + 3); c.closePath(); } else if (M.kind === 'pincer') { c.moveTo(x - 6, z); c.lineTo(x - 1.6, z); c.moveTo(x + 6, z); c.lineTo(x + 1.6, z); } else if (M.kind === 'wall') { c.moveTo(x - 5, z); c.lineTo(x + 5, z); } else { c.moveTo(x, z - 5); c.lineTo(x, z + 1.5); c.moveTo(x, z + 3.6); c.lineTo(x, z + 5.2); } c.stroke();
  }
  // drawn in metres around the player, inside the turned and scaled minimap
  drawMap(c, pos, scale = 1) {
    const P = this.P;
    if (P.wanted && !P.seen) {
      const k = P.search.heatOf(), R = P.searchRadius(), x = P.lastKnown.x - pos.x, z = P.lastKnown.z - pos.z;
      c.beginPath(); c.arc(x, z, R, 0, 6.2832); c.fillStyle = `rgba(226,48,48,${(0.07 + 0.19 * k).toFixed(3)})`; c.fill(); c.lineWidth = 1.6 / scale; c.strokeStyle = `rgba(255,110,100,${(0.25 + 0.5 * k).toFixed(3)})`; c.stroke();
    }
    const M = P.wanted && P.chief.plan && P.chief.plan.mark; if (M && M.kind !== 'none') this.drawPlan(c, M, pos, scale);
    for (const e of P.search.eyes()) {
      const x = e.pos.x - pos.x, z = e.pos.z - pos.z; if (x * x + z * z > 26000) continue;
      if (e.kind !== 'heli') { const a = Math.atan2(Math.cos(e.yaw), Math.sin(e.yaw)), r = e.kind === 'cop' ? 30 : 44; c.beginPath(); c.moveTo(x, z); c.arc(x, z, r, a - 0.62, a + 0.62); c.closePath(); c.fillStyle = P.wanted ? 'rgba(120,175,255,.26)' : 'rgba(120,175,255,.17)'; c.fill(); }
      else { c.beginPath(); c.arc(x, z, 17, 0, 6.2832); c.fillStyle = 'rgba(255,250,215,.28)'; c.fill(); }
      if (!P.wanted) { c.beginPath(); c.arc(x, z, 3.4, 0, 6.2832); c.fillStyle = '#5b93ff'; c.fill(); c.lineWidth = 1; c.strokeStyle = 'rgba(0,0,0,.7)'; c.stroke(); }
    }
    for (const w of P.law.witnesses) { const o = w.pos(); c.beginPath(); c.arc(o.x - pos.x, o.z - pos.z, 3.6, 0, 6.2832); c.fillStyle = '#ffc93d'; c.fill(); c.lineWidth = 1.2; c.strokeStyle = '#000'; c.stroke(); }
  }

  // ---------------- police record ----------------
  recordTab() {
    const el = this.g.hud.pauseEl, tabs = el && el.querySelector('.hud-tabs'), panel = el && el.querySelector('.hud-panel'); if (!tabs || !panel) return;
    const b = document.createElement('button'); b.dataset.t = 'record'; b.textContent = 'POLICE RECORD'; tabs.appendChild(b);
    b.addEventListener('click', () => { tabs.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b)); panel.innerHTML = this.recordHTML(); });
  }
  recordHTML() {
    const r = this.P.law.record, n = Object.entries(r.n).filter((e) => e[1] > 0 && CRIMES[e[0]]).sort((a, b) => b[1] - a[1]), box = (v, l) => `<div><b>${v}</b><span>${l}</span></div>`;
    return `<h3>POLICE RECORD</h3><div class="hwp-rec">${box(r.busted, 'times arrested')}${box(r.escaped, 'times you got away')}${box(r.top ? '★'.repeat(r.top) : '–', 'highest level')}${box(money(r.fines), r.tickets ? `paid in fines, ${r.tickets} ${r.tickets === 1 ? 'ticket' : 'tickets'}` : 'paid in fines')}</div>`
      + (n.length ? `<div class="hwp-rows">${n.map(([k, v]) => `<div><span>${CRIMES[k].label}</span><b>${v}</b></div>`).join('')}</div>` : '<p>Clean. The police know nothing about you.</p>')
      + '<p style="opacity:.75">Only crimes that somebody reported are listed. What nobody saw, the police do not know.</p>';
  }
  phoneCard() { const r = this.P.law.record; let t = 0; for (const k in r.n) t += r.n[k]; return `<div class="cd"><div class="k">POLICE RECORD</div><div class="g2"><div>Known crimes<em>${t}</em></div><div>Arrested<em>${r.busted}</em></div><div>Got away<em>${r.escaped}</em></div><div>Highest<em>${r.top ? '★'.repeat(r.top) : '–'}</em></div></div></div>`; }
}
