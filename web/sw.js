// Service worker of the web version: lets the game start without internet. It only answers requests; what is stored, and when a new version takes the
// old one's place, is decided by the page (src/features/app.js).
//  - files under assets/ and icons/ have addresses that change with their content, so a stored copy is always right: store first, network second
//  - the page itself comes from the network when there is one, so an update arrives at once; the stored page is the last version that is complete here
const BOX = 'heatwave-app', scope = new URL(self.registration.scope), PAGE = new URL('offline-page', scope).href;

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', (e) => {
  const r = e.request, u = new URL(r.url); if (r.method !== 'GET' || u.origin !== scope.origin || !u.pathname.startsWith(scope.pathname)) return;
  const path = u.pathname.slice(scope.pathname.length);
  if (path === '' || path === 'index.html') { if (r.mode === 'navigate') e.respondWith(page(r)); return; }
  if (/^(assets|icons|licences)\//.test(path) || path === 'app.webmanifest' || path === 'THIRD_PARTY_NOTICES.txt') e.respondWith(file(e, r, u, path));
});

async function page(r) {
  const ask = () => fetch(r.url, { cache: 'no-cache' }); // (GitHub Pages lets browsers keep a page for ten minutes: always ask whether it is still the newest)
  const kept = await stored(PAGE); if (!kept) return ask();
  try {
    const live = ask(), late = new Promise((ok) => setTimeout(ok, 5000)); live.catch(() => {});
    const a = await Promise.race([live, late]); return a && a.ok ? a : kept; // a dead or very slow line: start with what is here
  } catch { return kept; }
}
async function file(e, r, u, path) {
  const have = await stored(u.href, !u.search); if (have) return have;
  const a = await fetch(r); if (a.ok && a.status === 200 && (u.search.startsWith('?id=') || /-[\w-]{8}\.\w+$/.test(path))) { const c = a.clone(); e.waitUntil(caches.open(BOX).then((b) => b.put(u.href, c)).catch(() => {})); } // (no room: it still plays)
  return a;
}
async function stored(url, any = false) { try { return await (await caches.open(BOX)).match(url, { ignoreSearch: any, ignoreVary: true }); } catch { return undefined; } }
