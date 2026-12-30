// Lists inside the running game (shop counters, gun shop, jobs board, phone): the mouse comes free by itself, arrow keys and controller move through them,
// and choosing a job shows the way. Also: the signs of other modules move into one place, aiming without a right mouse button, vibration.
import { HWX } from '../core/hooks.js';
import { MAC } from '../core/input.js';
import { situation, translate } from '../game/prompts.js';
import { clamp } from '../core/utils.js';

let g = null, cur = null, sel = -1, aimOn = false, lookT = 0;
const tap = (e) => e && e.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true })), $ = (s) => document.querySelector(s);
const LISTS = [
  { root: '.hwi-menu', item: '.hwi-it', on: () => HWX.interiors && HWX.interiors.x && !!HWX.interiors.x.menu, close: () => HWX.interiors.x.closeMenu(), pick: tap },
  { root: '.hww-shop', item: '.hww-it:not(.off)', on: () => HWX.arsenal.S.shop, close: () => tap($('.hww-shop .hww-x')), pick: tap },
  { root: '.hwm-jobs', item: '.r', on: () => HWX.mis && !!HWX.mis.jobsOpen, close: () => HWX.mis.jobs(false), pick: (e, i) => job(i) },
  { root: '.hwl-ph', item: '.it', pick: (e) => HWX.phone.pick(e.dataset.do), on: () => !!(HWX.life && HWX.life.isPhoneOpen && HWX.life.isPhoneOpen()), close: () => HWX.life.phone(0) },
];
const nice = (s) => s.toLowerCase().replace(/(^|[\s-])\S/g, (m) => m.toUpperCase());

// a row of the jobs board says itself what it does (game/missions2.js): give up / try again, a job that starts at once, a place on the map
function job(i) {
  const r = document.querySelectorAll('.hwm-jobs .r')[i]; HWX.mis.jobs(false); if (!r) return; const d = r.dataset;
  if (d.do) return HWX.mis[d.do](); if (d.call) return HWX.jobs.start(d.call); if (!d.at) return;
  const [x, z] = d.at.split(',').map(Number), D = g.missions.defs.find((q) => q.x === x && q.z === z) || HWX.mis.acts.find((q) => q.x === x && q.z === z), n = D.title ? nice(D.title) : D.name;
  g.hud.maps.setMark(x, z, n); g.hud.maps.track(1); g.hud.feed(`Follow the line to <b>${n}</b>`, 'pin');
}
const items = () => (cur && cur.item ? [...document.querySelectorAll(`${cur.root} ${cur.item}`)] : []);
function move(d) {
  if (!cur) return; if (!cur.item || (cur.root === '.hwl-ph' && !items().length)) { const r = $(cur.root); if (r) r.scrollBy(0, d * 90); return; }
  const l = items(); if (!l.length) return; sel = sel < 0 ? (d > 0 ? 0 : l.length - 1) : (sel + d + l.length) % l.length; l.forEach((e, i) => e.classList.toggle('sel', i === sel)); l[sel].scrollIntoView({ block: 'nearest' });
}
function choose() { const l = items(); if (l[sel]) cur.pick(l[sel], sel); }

function tick() {
  const hud = g.hud, I = g.input, now = g.state === 'play' && !g.paused && !hud.mapOpen ? LISTS.find((l) => l.on()) || null : null;
  if (now !== cur) { cur = now; sel = -1; hud.cursor = !!now; document.body.classList.toggle('listing', !!now && now.root === '.hwm-jobs'); document.body.classList.toggle('inlist', !!now); if (now) { if (I.device === 'keys') I.unlock(true); else if (I.device === 'pad' && now.item) move(1); } else if (I.device === 'keys') I.lock(); }
  if (!cur) return; if (HWX.mis) HWX.mis.jobT = 0; // the board stays until it is closed
  if (sel >= 0) { const l = items(); if (l.length && sel >= l.length) sel = l.length - 1; if (l[sel] && !l[sel].classList.contains('sel')) l[sel].classList.add('sel'); } // the list was drawn again
  const nav = I.pad.nav; for (const n of [...nav]) { if (!cur) break; if (n === 'up') move(-1); else if (n === 'down') move(1); else if (n === 'ok') { if (cur.item && items().length) choose(); else cur.close(); } else if (n === 'back' || n === 'start') cur.close(); } nav.length = 0;
}

// "E", "SHOP", "Give up": all signs that belong to a place or a moment stand together above the subtitles
const SIGNS = ['.hwi-prompt', '.hww-prompt', '.hwl-chip', '.hwp-chip'], raw = new Map();
function gather() { const box = g.hud.prompts; for (const s of SIGNS) { const e = $(s); if (e && e.parentNode !== box) box.appendChild(e); } }
function paintSigns(all) { for (const s of ['.hwi-prompt', '.hww-prompt']) { const e = $('.hud-prompts ' + s); if (!e) continue; const h = e.innerHTML; if (h.includes('<b>')) raw.set(e, h); else if (!all) continue; const t = translate(raw.get(e) || h); if (t !== h) e.innerHTML = t; } }

HWX.lists = {
  close() { if (!cur) return false; cur.close(); return true; }, // for a tap beside an open list (game/touch.js)
  shut() { for (const l of LISTS) if (l.on()) l.close(); }, // he died, was arrested or is somewhere else now (game/hud.js)
};
HWX.boot.push((G) => {
  g = G; const hud = g.hud, p = g.player, I = g.input;
  addEventListener('keydown', (e) => { // before the game sees them: arrows and Enter belong to the open list
    if (!cur || !cur.item || e.metaKey || e.ctrlKey) return; const d = e.code === 'ArrowDown' ? 1 : e.code === 'ArrowUp' ? -1 : 0; if (!d && !(e.code === 'Enter' && sel >= 0)) return; e.preventDefault(); e.stopImmediatePropagation(); I.used('keys'); if (d) move(d); else choose();
  }, true);
  document.addEventListener('click', (e) => { const r = e.target.closest && e.target.closest('.hwm-jobs .r'); if (!r) return; e.stopPropagation(); e.preventDefault(); job([...document.querySelectorAll('.hwm-jobs .r')].indexOf(r)); }, true);
  new MutationObserver(() => paintSigns(false)).observe(hud.prompts, { childList: true, subtree: true }); I.changed.push(() => paintSigns(true));
  I.pad.useFirst = () => { const s = $('.hud-prompts .hwi-prompt'); return (hud.pr.on && hud.prId === 'use') || (s && s.style.display === 'block'); };
  I.pad.caught = () => !!(g.police.ui && g.police.ui.chip && g.police.ui.chip.style.display === 'flex');

  // ---------------- around the player's own input ----------------
  const H = p.handleInput.bind(p);
  p.handleInput = (dt, inp, cam) => {
    const s = situation(g), W = HWX.weapon;
    if (s === 'foot') {
      // aiming without a right mouse button: T switches it on and off, Control holds it on a Mac; the setting makes the right button a switch too
      const can = W && W.kind !== 'melee' && p.state === 'foot', tapped = g.settings.aimTap && inp.device === 'keys';
      if (can && (inp.hit('t') || (tapped && inp.mouse.rightPressed))) aimOn = !aimOn; if (!can || inp.down('shift') || inp.hit('space') || inp.device !== 'keys') aimOn = false;
      if (inp.device === 'keys') { if (aimOn || (can && MAC && inp.keys.has('control'))) { inp.mouse.right = true; lookT = 1; } else if (tapped || lookT) { inp.mouse.right = false; lookT = 0; } }
      const w = HWX.arsenal.S.wheel; if (w && inp.device === 'pad') { const P = inp.pad, l = Math.hypot(P.rx, P.ry); if (l > 0.35) { w.x = (P.rx / l) * 60; w.y = (P.ry / l) * 60; } P.look.dx = P.look.dy = 0; }
    } else aimOn = false;
    const old = inp.lend(s); try { return H(dt, inp, cam); } finally { inp.back(old); }
  };

  // ---------------- vibration ----------------
  const c = g.cam, S0 = c.shake.bind(c), K0 = c.kick.bind(c); c.shake = (a) => { S0(a); I.pad.rumble(clamp(a * 1.1, 0, 1), clamp(a * 0.6, 0, 1), 110 + a * 320); }; c.kick = (a) => { K0(a); I.pad.rumble(clamp(a * 9, 0.08, 0.7), 0.35, 75); };
});
let slow = 0;
HWX.tick.push((G, dt) => { tick(); if ((slow -= dt) <= 0) { slow = 0.5; gather(); } });
