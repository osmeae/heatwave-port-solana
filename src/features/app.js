// The web version (vite build --mode web) as an app: installing it, and playing without internet. In any other version this module does nothing.
// The service worker (web/sw.js) keeps every file that passes by. This module fetches the rest in quiet moments and then stores the page of exactly this
// version: only a complete version is ever started offline, and an update takes its place in one step.
import { HWX } from '../core/hooks.js';
import { isApp } from './window.js';

const WEB = window.__hwWeb, BOX = 'heatwave-app', at = (p) => new URL(p, document.baseURI).href, UA = navigator.userAgent, mb = (n) => Math.round(n / 1e6);
const apple = /iPhone|iPad|iPod/.test(UA) || (/Macintosh/.test(UA) && navigator.maxTouchPoints > 1), safari = /Safari\//.test(UA) && !/Chrome|Chromium|CriOS|FxiOS|Edg/.test(UA), phone = apple || /Android/.test(UA);

const A = HWX.app = WEB ? { state: 'waiting', got: 0, all: 0, why: '', app: isApp() } : null; // state: waiting, working, ready, failed, no
const tell = () => { for (const e of document.querySelectorAll('[data-offline]')) e.textContent = words(); };
function words() {
  return { waiting: phone && !A.app ? 'Not saved for offline play yet.' : 'Gets ready for offline play while you are here.', working: `Saving the game for offline play: ${mb(A.got)} of ${mb(A.all)} MB`, ready: 'Ready: this device can play without internet.', failed: A.why, no: 'This browser cannot store the game for offline play. In a private window that is normal.' }[A.state];
}

let job = null;
const fill = () => (job ||= work().catch((x) => { A.state = 'failed'; A.why = x && x.name === 'QuotaExceededError' ? 'Not enough free space on this device to play offline.' : 'Offline play is not ready yet. It goes on when the internet is back.'; console.warn('[app] ' + (x && x.message)); }).finally(() => { job = null; tell(); }));
async function work() {
  if (A.state === 'ready' || A.state === 'no') return; A.state = 'working'; tell();
  const box = await caches.open(BOX), get = async (p, o) => { const r = await fetch(at(p), o); if (!r.ok) throw new Error(p + ': HTTP ' + r.status); return r; };
  const list = await (await get('offline.json?of=' + WEB.build, { cache: 'no-store' })).json(); if (list.build !== WEB.build) { A.state = 'waiting'; return; } // a newer version is out: the next start brings it
  const have = new Set((await box.keys()).map((r) => r.url)), need = list.files.filter(([p]) => !have.has(at(p))); A.all = list.files.reduce((n, f) => n + f[1], 0); A.got = A.all - need.reduce((n, f) => n + f[1], 0); tell();
  const one = async () => { for (let f; (f = need.shift());) { const u = at(f[0]), r = await get(f[0], { priority: 'low' }), c = r.clone(); await r.arrayBuffer(); if (!(await box.match(u))) await box.put(u, c); A.got += f[1]; tell(); } };
  await Promise.all([one(), one()]);
  const page = await get('./', { cache: 'no-store' }), text = await page.clone().text(); if (!text.includes(`build: '${WEB.build}'`)) { A.state = 'waiting'; return; }
  await box.put(at('offline-page'), new Response(text, { headers: { 'Content-Type': 'text/html; charset=utf-8' } }));
  const keep = new Set([at('offline-page'), ...list.files.map((f) => at(f[0]))]); for (const r of await box.keys()) if (!keep.has(r.url)) await box.delete(r); // of older versions
  A.state = 'ready'; if (A.app && navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {}); // an installed game (and its save) is not cleared to make room
}

function sheet() {
  const { open, close, el, btn, row } = HWX.sheet, steps = (...t) => { const o = el('ol'); o.style.cssText = 'margin:0 0 12px;padding-left:1.4em'; o.append(...t.map((x) => el('li', '', x))); return o; };
  const line = el('p'); line.dataset.offline = ''; line.style.fontWeight = '700'; line.setAttribute('role', 'status'); fill();
  const kids = [el('p', '', 'The app opens like any other game, in its own window, and also works without internet.')], own = 'The app keeps its own saved game. To take yours along, copy it with “Save codes”.';
  if (A.app) kids.splice(0, 1, el('p', '', 'You are playing the app.'));
  else if (WEB.ask) kids.push(row(btn('Install', async () => { const a = WEB.ask; WEB.ask = null; close(); try { await a.prompt(); } catch {} }, 'main')));
  else if (apple) kids.push(steps('Open this page in Safari.', 'Tap the Share button.', 'Choose “Add to Home Screen”.', 'Start Heatwave from your home screen. The first start needs internet.'), el('p', '', own));
  else if (safari) kids.push(steps('In the menu bar at the top choose File.', 'Choose “Add to Dock”.', 'Start Heatwave from the Dock. The first start needs internet.'), el('p', '', own));
  else if (/Firefox/.test(UA) && !/Android/.test(UA)) kids.push(el('p', '', 'Firefox plays the game offline in a normal tab, at the same address. For an app with its own window open this page in Chrome or Edge.'));
  else kids.push(steps(/Android/.test(UA) ? 'Open the browser menu (three dots).' : 'Look for the install sign at the right end of the address bar, or open the browser menu (three dots).', /Android/.test(UA) ? 'Choose “Install app” or “Add to home screen”.' : 'Choose “Install”. If Heatwave is installed already, choose “Open in app”.'));
  open(A.app ? 'Offline play' : 'Get the app', ...kids, line, row(btn('Close', close))); tell();
}

if (WEB) HWX.boot.push((g) => {
  const T0 = g.hud.showTitle.bind(g.hud);
  g.hud.showTitle = function () {
    const r = T0.apply(null, arguments), l = this.titleEl && this.titleEl.querySelector('.lnk'); if (!l || !HWX.sheet) return r;
    const b = document.createElement('button'); b.textContent = A.app ? 'Offline play' : 'Get the app'; b.addEventListener('click', sheet); l.append(b); start(); return r;
  };
  let begun = false;
  async function start() {
    if (begun) return; begun = true; try { caches.delete('heatwave-files'); } catch {} // (the store of the plain version)
    if (!('serviceWorker' in navigator) || typeof caches === 'undefined') { A.state = 'no'; return; }
    try { await navigator.serviceWorker.register(at('sw.js'), { updateViaCache: 'none' }); } catch { A.state = 'no'; tell(); return; }
    addEventListener('appinstalled', () => { WEB.ask = null; fill(); }); addEventListener('online', () => A.state === 'failed' && fill());
    // by itself on computers and in the installed app; on phones only when asked for (it may be their mobile data)
    const net = navigator.connection || {}; if (A.app || (!phone && !net.saveData)) setTimeout(fill, 15000);
  }
});
