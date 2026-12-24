// What the web version (vite build --mode web -> dist-web/) has on top of the plain one: an app manifest with icons, the service worker, the list of
// files that playing offline needs, and the words and picture other sites show for a link.
import { createHash } from 'node:crypto';
import { copyFileSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url)), ROOT = join(HERE, '..');
const SITE = process.env.SITE_URL || JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')).homepage;
const ABOUT = 'Drive, fly, race and run from the police in a sunny beach city. A free open-world game that runs in the browser, in full screen and offline. By Syed Usman Ahmed.';
const LICENCES = { rapier: 'node_modules/@dimforge/rapier3d-compat/LICENSE', anton: 'node_modules/@fontsource/anton/LICENSE', inter: 'node_modules/@fontsource/inter/LICENSE' };
const files = (d) => readdirSync(d).sort().flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? files(p) : [p]; });

export function webApp(scanAssets) {
  let out = '';
  return {
    name: 'heatwave-web', enforce: 'post',
    configResolved(c) { out = join(c.root, c.build.outDir); },
    transformIndexHtml: {
      order: 'post',
      handler: (html) => html.replace(/<link rel="icon"[^>]*>\n/, '').replace(/<link rel="artifact-thumbnail"[^>]*>\n/, '').replace(/<meta name="claude:search"[^>]*>\n/, '').replace('<head>\n', () => `<head>\n<script>window.__hwWeb = { build: '@BUILD@', ask: null }; addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); __hwWeb.ask = e; if (__hwWeb.asked) __hwWeb.asked(); });</script>\n`)
        .replace('</title>\n', () => `</title>
<meta name="description" content="${ABOUT}">
<link rel="manifest" href="./app.webmanifest">
<link rel="icon" href="./icons/icon-192.png" type="image/png">
<link rel="apple-touch-icon" href="./icons/apple-180.png">
<meta name="theme-color" content="#1a0b2c">
<meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-title" content="Heatwave">
<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">
<meta property="og:type" content="website">
<meta property="og:title" content="HEATWAVE — Port Solana">
<meta property="og:description" content="${ABOUT}">
<meta property="og:url" content="${SITE}">
<meta property="og:image" content="${SITE}cover.jpg">
<meta name="twitter:card" content="summary_large_image">
`),
    },
    closeBundle() {
      for (const f of ['sw.js', 'app.webmanifest']) copyFileSync(join(HERE, f), join(out, f));
      mkdirSync(join(out, 'icons'), { recursive: true }); for (const f of readdirSync(join(HERE, 'icons'))) if (f.endsWith('.png')) copyFileSync(join(HERE, 'icons', f), join(out, 'icons', f));
      mkdirSync(join(out, 'licences'), { recursive: true }); for (const [n, p] of Object.entries(LICENCES)) copyFileSync(join(ROOT, p), join(out, 'licences', n + '.txt'));
      rmSync(join(out, 'assets/manifest.json'), { force: true }); // (only the build needs it)
      writeFileSync(join(out, '.nojekyll'), ''); // GitHub Pages: serve every file as it is, also those that begin with _
      // Everything a full game needs, each under an address that changes with its content. Not in it: the spare copy of the physics code (4 MB, only for a server that spoils the real one).
      const F = scanAssets(), list = files(out).map((p) => relative(out, p).replaceAll('\\', '/')).filter((p) => !/^(index\.html|sw\.js|offline\.json|\.nojekyll|cover\.jpg)$|_virtual_rapier-embedded/.test(p)).map((p) => {
        const a = p.startsWith('assets/') && F[p.slice(7).replace(/\.gltf\.json$/, '.glb')], hashed = /-[\w-]{8}\.\w+$/.test(p); return [p + (a ? '?id=' + a[1] : hashed ? '' : '?id=' + createHash('sha1').update(readFileSync(join(out, p))).digest('hex').slice(0, 8)), statSync(join(out, p)).size]; });
      const page = readFileSync(join(out, 'index.html'), 'utf8'), build = createHash('sha1').update(page + JSON.stringify(list)).digest('hex').slice(0, 10);
      writeFileSync(join(out, 'index.html'), page.replaceAll('@BUILD@', build)); writeFileSync(join(out, 'offline.json'), JSON.stringify({ build, files: list }));
      console.log(`web version ${build}: ${list.length} files for offline play, ${(list.reduce((n, f) => n + f[1], 0) / 1e6).toFixed(1)} MB`);
    },
  };
}
