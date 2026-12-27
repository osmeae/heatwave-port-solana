// Everything the player sees of saving: the Continue card on the title, the status line in the pause menu, the small "Saved" sign,
// and the windows for save codes and older games. The work itself is done by game/savegame.js (HWX.saves).
// Each block is one element of its own (.sv-t on the title, .sv-p in the pause menu, .sv-ok in the HUD): to move one somewhere else,
// put HWX.saves.ui.title / .pause / .sign there.
import { HWX } from '../core/hooks.js';
import { shareButton } from '../core/host.js';

const CSS = `
.sv-t{margin:16px auto 0;max-width:600px;font:500 14px/1.45 Inter,sans-serif;color:#fff;text-shadow:0 1px 3px rgba(0,0,0,.8)}
.sv-card{display:inline-block;padding:9px 18px;border-radius:12px;background:rgba(10,0,25,.5);border:1px solid rgba(255,255,255,.16)}
.sv-sum{font-weight:700}.sv-sum b{font:400 19px/1 Anton,Impact,sans-serif;letter-spacing:.02em;color:#8dff9a;margin-right:4px}
.sv-when{font-size:12.5px;opacity:.85}
.sv-links{display:flex;flex-wrap:wrap;gap:4px 6px;justify-content:center;margin-top:8px}
.sv-btn{font:700 13px Inter,sans-serif;color:#fff;background:rgba(0,0,0,.35);border:1px solid rgba(255,255,255,.3);border-radius:22px;padding:8px 15px;min-height:38px;cursor:pointer}
.sv-btn:hover{background:rgba(255,255,255,.16)}.sv-btn.main{background:#fff;color:#2b0b3a;border-color:#fff}.sv-btn:focus-visible{outline:3px solid #29e6ff;outline-offset:2px}
.sv-two{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:10px}.sv-two .sv-card{display:flex;flex-direction:column;gap:6px;align-items:center}
.sv-ask{font-weight:800;font-size:16px}
.sv-p{display:flex;flex-wrap:wrap;align-items:center;gap:6px 10px;margin:-6px 0 14px;font:600 13.5px/1.4 Inter,sans-serif;color:#fff}
.sv-p .sv-line{flex:1 1 220px}.sv-p .sv-dot{width:9px;height:9px;border-radius:50%;background:#ffd84a;flex:none}.sv-p .sv-dot.on{background:#7fdc8a}.sv-p .sv-dot.off{background:#ff8a6a}
.sv-offer{flex:1 0 100%;display:flex;flex-wrap:wrap;align-items:center;gap:8px 12px;padding:12px 14px;border-radius:8px;background:rgba(255,216,74,.14);border:1px solid rgba(255,216,74,.55)}
.sv-offer>div{flex:1 1 260px}
.sv-ok{position:absolute;left:max(24px,env(safe-area-inset-left));bottom:max(4px,env(safe-area-inset-bottom));display:flex;align-items:center;gap:5px;font:700 11px/13px Inter,sans-serif;letter-spacing:.04em;text-shadow:0 1px 2px #000;opacity:0;transition:opacity .35s}
.sv-ok:before{content:"";width:7px;height:7px;border-radius:50%;background:#7fdc8a;box-shadow:0 0 3px #000}
.touch .sv-ok{bottom:calc(max(4px,env(safe-area-inset-bottom)) + 16px);left:max(18px,env(safe-area-inset-left))}
body.touch .sv-win textarea{font-size:16px} /* (Safari zooms the page when a field has smaller letters) */
.sv-fade{position:fixed;inset:0;z-index:38;color:#fff;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4px;transition:opacity 1s;pointer-events:none;text-shadow:0 2px 18px #000a}
.sv-fade div{font:italic 400 clamp(30px,6vw,54px)/1.1 Anton,Impact,sans-serif;letter-spacing:.02em}.sv-fade small{font:700 14px Inter,sans-serif;letter-spacing:.12em;opacity:.75}
.sv-win{position:fixed;inset:0;z-index:60;display:flex;align-items:center;justify-content:center;padding:14px;background:rgba(5,0,14,.66);font:500 14.5px/1.5 Inter,sans-serif;color:#fff}
.sv-win .in{width:min(520px,100%);max-height:100%;overflow:auto;background:linear-gradient(160deg,#2a1140,#150a26);border:1px solid rgba(255,255,255,.16);border-radius:14px;padding:20px 22px;box-shadow:0 18px 60px rgba(0,0,0,.6);box-sizing:border-box}
.sv-win h2{margin:0 0 8px;font:400 26px/1.15 Anton,Impact,sans-serif;letter-spacing:.02em}.sv-win h3{margin:16px 0 4px;font:800 14px Inter,sans-serif}.sv-win p{margin:0 0 10px}
.sv-win textarea{display:block;width:100%;box-sizing:border-box;height:74px;resize:none;border-radius:8px;border:1px solid rgba(255,255,255,.28);background:rgba(0,0,0,.4);color:#fff;font:500 12px/1.35 ui-monospace,Menlo,monospace;padding:8px;word-break:break-all;user-select:text;-webkit-user-select:text}
.sv-win{padding:max(14px,env(safe-area-inset-top)) max(14px,env(safe-area-inset-right)) max(14px,env(safe-area-inset-bottom)) max(14px,env(safe-area-inset-left))}
.sv-win .sv-x{position:sticky;top:-6px;float:right;width:44px;height:44px;margin:-10px -12px 0 8px;border:0;border-radius:50%;background:#2a1140;color:#fff;font:700 18px Inter,sans-serif;cursor:pointer}.sv-win .sv-x:hover{background:#43205f}.sv-win .sv-x:focus-visible{outline:3px solid #29e6ff}
.sv-win .row{display:flex;flex-wrap:wrap;gap:8px;margin-top:12px;align-items:center}.sv-win .bad{color:#ffb09a;font-weight:600}.sv-win .good{color:#8dff9a;font-weight:600}
.sv-win .it{display:flex;flex-wrap:wrap;gap:6px 12px;align-items:center;padding:10px 0;border-top:1px solid rgba(255,255,255,.12)}.sv-win .it>div{flex:1 1 220px}
@media (max-width:560px){.sv-two{grid-template-columns:1fr}}
@media (max-height:440px){.sv-t{margin-top:8px;font-size:12.5px}.sv-card{padding:5px 14px}.sv-links{margin-top:5px}.sv-btn{min-height:32px;padding:5px 12px;font-size:12px}.sv-two{grid-template-columns:1fr 1fr;margin-top:6px}}
`;
const money = (n) => '$' + Math.round(n || 0).toLocaleString('en-US');
const some = (n, w) => n + ' ' + w + (n === 1 ? '' : 's');
export function ago(t, now = Date.now()) { // a clock that is wrong on the other device must not say "in 3 hours"
  if (!t) return 'before the update'; const s = (now - t) / 1000;
  if (s < 5) return 'just now'; if (s < 60) return some(Math.floor(s), 'second') + ' ago'; if (s < 3600) return some(Math.floor(s / 60), 'minute') + ' ago';
  if (s < 86400) return some(Math.floor(s / 3600), 'hour') + ' ago'; if (s < 172800) return 'yesterday'; if (s < 1209600) return Math.floor(s / 86400) + ' days ago';
  return 'on ' + new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
}
export const played = (s) => (s < 60 ? '' : s < 3600 ? Math.floor(s / 60) + ' min played' : Math.floor(s / 3600) + ' h ' + Math.floor((s % 3600) / 60) + ' min played');
// text only (never innerHTML): names and numbers may come from another device
const el = (tag, cls = '', text = null, ...kids) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; e.append(...kids); return e; };
const btn = (text, f, cls = '') => { const b = el('button', 'sv-btn' + (cls ? ' ' + cls : ''), text); b.type = 'button'; b.addEventListener('click', (e) => { e.stopPropagation(); f(b); }); return b; };

HWX.boot.push((g) => {
  const S = g.saves; if (!S) return; S.ready(); if (S.off) return; // this module comes last, so all others have started by now
  const st = el('style', '', CSS); document.head.appendChild(st);
  const where = (d) => (d.dev === S.device.id ? 'on this device' : /^(device|another device)?$/.test(d.devName) ? 'on another device' : 'on your ' + d.devName);
  const sum = (d) => {
    const s = d.sum || {}, p = d.parts.player || {}, done = s.done ?? ((d.parts.missions || {}).done || []).length, box = el('div', 'sv-sum');
    const h = Math.floor(s.hour ?? -1), m = Math.floor(((s.hour ?? 0) % 1) * 60);
    box.append(el('b', '', money(s.money ?? p.money ?? 500)), [done ? `${done}${s.of ? ' of ' + s.of : ''} missions` : '', s.place ? String(s.place) + (h >= 0 ? `, ${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}` : '') : ''].filter(Boolean).map((x) => ' · ' + x).join(''));
    return box;
  };
  const when = (d) => el('div', 'sv-when', [d.t ? `Saved ${ago(d.t)} ${where(d)}` : 'Your game from before the update', played(d.play)].filter(Boolean).join(' · '));

  // ---------------- windows ----------------
  let win = null;
  const close = () => { if (win) { win.remove(); win = null; } };
  const open = (title, ...kids) => {
    close(); const back = document.activeElement, x = el('button', 'sv-x', '✕'), box = el('div', 'in', null, x, el('h2', '', title), ...kids); x.type = 'button'; x.setAttribute('aria-label', 'Close'); x.addEventListener('click', () => { close(); if (back && back.focus) back.focus(); }); // (long windows on a small screen: the way out is always in sight)
    win = el('div', 'sv-win', null, box); const me = win;
    box.tabIndex = -1; box.style.outline = 'none'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-label', title);
    // the game listens to keys on the window: typing here must not walk, unpause or open the map (letting go of a key must get through: it may have been pressed before)
    for (const n of ['keydown', 'keypress', 'wheel', 'touchstart', 'touchmove', 'mousedown', 'pointerdown', 'click']) win.addEventListener(n, (e) => { e.stopPropagation(); if (n === 'keydown' && e.key === 'Escape') { e.preventDefault(); close(); if (back && back.focus) back.focus(); } }, { passive: true });
    win.addEventListener('click', (e) => { if (e.target === me) close(); });
    document.body.appendChild(win); const f = win.querySelector('.main') || win.querySelector('.sv-btn'); if (f) f.focus(); return win;
  };
  const row = (...b) => el('div', 'row', null, ...b);
  const cancel = (t = 'Cancel') => btn(t, close);
  HWX.sheet = { open, close, el, btn, row }; // the same small window for others (features/app.js)

  async function codes() {
    const has = !!(S.doc || S.offer), out = el('textarea'), msg = el('span'), inp = el('textarea'), err = el('div'), tell = (e, t, c) => { e.textContent = t; e.className = c; };
    out.readOnly = true; out.value = 'One moment…'; out.addEventListener('focus', () => out.select()); out.setAttribute('aria-label', 'Your save code'); inp.placeholder = 'Paste a save code here'; inp.setAttribute('aria-label', 'Paste a save code');
    const copy = btn('Copy save code', async () => {
      let ok = false; try { await navigator.clipboard.writeText(out.value); ok = true; } catch { out.focus(); out.select(); try { ok = document.execCommand('copy'); } catch {} }
      tell(msg, ok ? 'Copied.' : 'Select the code above and copy it by hand.', ok ? 'good' : 'bad');
    }, 'main');
    const load = btn('Load this code', async () => {
      let d; try { d = await S.readCode(inp.value); } catch (e) { tell(err, e.message || 'This code cannot be read.', 'bad'); return; }
      open('Load this game?', sum(d), when(d), el('p', '', S.doc ? 'The game you have now is kept under “Older games”.' : ''), row(btn('Load it', () => { close(); S.bringBack(d); }, 'main'), cancel()));
    });
    open('Save codes', ...(has ? [el('p', '', 'A save code is your whole game as text. Copy it, send it to yourself, and paste it on another device.'), out, row(copy, msg)] : []), ...(has ? [el('h3', '', 'Got a code from another device?')] : [el('p', '', 'Paste the code you copied on your other device.')]), inp, row(load, cancel('Close')), err);
    if (has) try { out.value = await S.code(); } catch (e) { out.value = ''; tell(msg, e.message, 'bad'); }
  }
  function older() {
    const l = S.backups(); if (!l.length) { open('Older games', el('p', '', 'There are none yet. When you start a new game, the old one is kept here.'), row(cancel('Close'))); return; }
    open('Older games', el('p', '', 'Bring one back to go on with it. The game you have now is kept here instead.'), ...l.map((d) => el('div', 'it', null, el('div', '', null, sum(d), when(d)), btn('Bring back', () => { close(); S.bringBack(d); }))), row(cancel('Close')));
  }
  function fresh() {
    open('Start a new game?', el('p', '', 'You begin again with $500 and no missions done. Your current game is kept under “Older games”, so you can bring it back.'), row(btn('Start a new game', () => { close(); g.start('new'); }, 'main'), cancel()));
  }

  // ---------------- title ----------------
  let title = null, play = null;
  function drawTitle() {
    if (!title || !title.isConnected) return; const o = S.offer, split = o && o.kind === 'split', d = o && o.kind === 'newer' ? o.doc : S.doc, kids = [];
    if (play) { play.style.display = split ? 'none' : ''; play.textContent = d ? 'CONTINUE' : 'PLAY'; }
    if (split) {
      const card = (x, t, f) => el('div', 'sv-card', null, el('div', '', t), sum(x), when(x), btn('Keep this one', f, 'main'));
      kids.push(el('div', 'sv-ask', 'You have two games. Which one do you want to keep?'), el('div', 'sv-two', null, card(S.doc, 'This device', () => S.keepThis(o.doc)), card(o.doc, o.doc.dev === S.device.id ? 'Online' : 'Your ' + o.doc.devName, () => S.takeOther(o.doc))), el('div', 'sv-when', 'The other one is kept under “Older games”.'));
    } else {
      if (d) kids.push(el('div', 'sv-card', null, sum(d), when(d)));
      else if (S.cloud.state === 'connecting') kids.push(el('div', 'sv-when', 'Looking for your saved game…'));
      kids.push(el('div', 'sv-links', null, ...(d ? [btn('New game', fresh)] : []), btn(d ? 'Save codes' : 'Enter save code', codes), ...(S.backups().length ? [btn('Older games', older)] : []), share));
    }
    title.replaceChildren(...kids);
  }
  const share = shareButton(); // the page around the game may draw its own Share button here; anywhere else this stays empty
  const T0 = g.hud.showTitle.bind(g.hud);
  g.hud.showTitle = function () {
    const r = T0.apply(null, arguments), t = this.titleEl; if (!t) return r;
    title = S.ui.title = el('div', 'sv-t'); play = t.querySelector('.play'); if (play) play.after(title); else (t.querySelector('.box') || t).append(title);
    drawTitle(); return r;
  };

  // ---------------- pause menu ----------------
  const pause = el('div', 'sv-p'), dot = el('span', 'sv-dot'), line = el('span', 'sv-line'), offer = el('div', 'sv-offer'), here = btn('Play here instead', () => { S.takeOver(); g.pause(false); }, 'main'), old = btn('Older games', older);
  line.setAttribute('role', 'status'); pause.append(dot, line, here, btn('Save codes', codes), old, offer);
  const tabs = g.hud.pauseEl && g.hud.pauseEl.querySelector('.hud-tabs'); if (tabs) tabs.after(pause); else if (g.hud.pauseEl) (g.hud.pauseEl.querySelector('.wrap') || g.hud.pauseEl).prepend(pause);
  let clock = 0, shown = '', shownOffer = null;
  function drawPause() {
    const s = S.status(), t = S.passive ? 'This game is open in another tab. Only that tab saves now.' : (S.savedAt ? `Last saved ${ago(S.savedAt)}` : 'Not saved yet') + ' · ' + s, c = s === 'Synced' ? 'on' : /Offline|another/.test(s) ? 'off' : '';
    if (t + c !== shown) { shown = t + c; line.textContent = t; dot.className = 'sv-dot ' + c; }
    here.style.display = S.passive ? '' : 'none'; const o = S.started && !S.passive ? S.offer : null;
    if (o !== shownOffer) {
      shownOffer = o; offer.replaceChildren(); offer.style.display = o ? '' : 'none';
      if (o) offer.append(el('div', '', null, el('div', 'sv-ask', o.kind === 'newer' && S.doc && o.doc.game === S.doc.game ? `You played on ${where(o.doc).replace(/^on /, '')} after this` : `There is another game ${where(o.doc)}`), sum(o.doc), when(o.doc)), btn('Load it', () => { S.takeOther(o.doc); g.pause(false); }, 'main'), btn('Keep playing this one', () => { S.keepThis(o.doc); drawPause(); }));
    }
  }
  offer.style.display = here.style.display = 'none';
  const P0 = g.hud.showPause.bind(g.hud);
  g.hud.showPause = (p) => { P0(p); clearInterval(clock); if (p) { old.style.display = S.backups().length ? '' : 'none'; drawPause(); clock = setInterval(drawPause, 1000); } else close(); };

  // ---------------- small signs ----------------
  const sign = el('div', 'sv-ok', 'Saved'); let signT = 0; g.hud.root.appendChild(sign);
  S.on('saved', () => { sign.style.opacity = 0.85; clearTimeout(signT); signT = setTimeout(() => { sign.style.opacity = 0; }, 1600); });
  S.on('status', () => { drawTitle(); if (g.paused) drawPause(); }); S.on('backups', () => { drawTitle(); if (g.paused) old.style.display = S.backups().length ? '' : 'none'; });
  const say = (t) => { if (g.state === 'play') g.hud.notify(t); else setTimeout(() => say(t), 3000); };
  S.on('notice', say);
  S.on('offer', (o) => { say(`Your game from ${where(o.doc).replace(/^on /, '')} is here. Open the pause menu to load it.`); if (g.paused) drawPause(); });
  S.on('passive', () => { if (g.paused) drawPause(); });
  S.on('loaded', ({ doc, note }) => { // where and when, while the picture fades over (features/curtain.js)
    const s = doc.sum || {}, f = el('div', 'sv-fade', null, el('div', '', S.place(g.player.renderPos.toArray())), el('small', '', `${String(Math.floor(g.sky.hour)).padStart(2, '0')}:${String(Math.floor((g.sky.hour % 1) * 60)).padStart(2, '0')}`));
    document.body.appendChild(f); setTimeout(() => { f.style.opacity = 0; }, 1300); setTimeout(() => f.remove(), 2400);
    setTimeout(() => { if (note) g.hud.notify(note); }, 1200);
  });
  S.ui = { title: null, pause, sign, codes, older, fresh, close, drawTitle, drawPause };
});
