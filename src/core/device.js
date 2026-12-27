import * as THREE from 'three';
import { hwPh, hwLean, hwRich } from './vendor-hooks.js';
import { decodeBase64 } from './assets.js';
import { diary } from './diary.js';

function hwShrink(m, cap) {
  if (!cap || !m) {
    return;
  }
  for (let k of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'emissiveMap', 'alphaMap']) {
    let x = m[k],
      i = x && x.image;
    if (!i || x.userData.hwS || !(i.width > cap || i.height > cap)) {
      continue;
    }
    try {
      let f = cap / Math.max(i.width, i.height),
        c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(i.width * f));
      c.height = Math.max(1, Math.round(i.height * f));
      let g = c.getContext('2d');
      g.imageSmoothingEnabled = true;
      g.imageSmoothingQuality = 'high';
      g.drawImage(i, 0, 0, c.width, c.height);
      if (i.close) {
        i.close();
      }
      x.image = c;
      x.userData.hwS = x.userData.hwOwn = 1;
      x.needsUpdate = true;
    } catch (e) {}
  }
}

function hwFrz(G) {
  for (let k of G.children) {
    if (k.isMesh && !k.isSkinnedMesh && k.matrixAutoUpdate) {
      k.updateMatrix();
      k.matrixAutoUpdate = false;
    }
  }
}

function hwRZ(e) {
  if (!hwPh() || !window.__hwRS) {
    return {};
  }
  if (hwRich()) {
    const t = { 'tex/signs.webp': [1536, 2544], 'tex/rooms.webp': [1024, 1516], 'tex/walls_diff.webp': [512, 3808] }[e], w = t ? t[0] : /^sky\//.test(e) ? 2048 : /_(nor|arm)\.|^misc\/(sea|lawn|prints)/.test(e) ? 512 : 1024;
    return { resizeWidth: w, resizeHeight: t ? t[1] : /^sky\//.test(e) ? 1024 : w, resizeQuality: 'high' };
  }
  const tall = { 'tex/signs.webp': [1024, 1632], 'tex/rooms.webp': [1024, 1516], 'tex/walls_diff.webp': [256, 1904] }[e]; // many pictures in one
  if (tall) return { resizeWidth: tall[0], resizeHeight: tall[1], resizeQuality: 'high' };
  let k = /^sky\//.test(e);
  return {
    resizeWidth: k ? 1536 : 512,
    resizeHeight: k ? 768 : 512,
    resizeQuality: 'high',
  };
}

function hwGZ(e, hero) {
  if (!hwPh() || !window.__hwRS) {
    return;
  }
  let w = (/^props\//.test(e) ? 256 : 512) * (hwRich() ? (/^props\//.test(e) ? 2 : hero ? 1.5 : 1) : 1); // (passers-by are never seen from as close as the player)
  return {
    resizeWidth: w,
    resizeHeight: w,
    resizeQuality: 'high',
  };
}

function hwFlat(n) {
  let d = new THREE.DataTexture(new Uint8Array(n ? [128, 128, 255, 255] : [255, 235, 0, 255]), 1, 1);
  d.wrapS = d.wrapT = 1e3;
  d.needsUpdate = true;
  return d;
}

function hwStrip(t, folds) {
  if (!hwPh()) {
    return;
  }
  for (let m of t.materials || []) {
    let p = m.pbrMetallicRoughness || (m.pbrMetallicRoughness = {});
    if (!folds) delete m.normalTexture;
    delete m.occlusionTexture;
    if (p.metallicRoughnessTexture) {
      delete p.metallicRoughnessTexture;
      p.metallicFactor = Math.min(p.metallicFactor ?? 1, 0.3);
      p.roughnessFactor = (p.roughnessFactor ?? 1) * 0.8;
    }
    if (m.extensions) {
      delete m.extensions.KHR_materials_transmission;
      delete m.extensions.KHR_materials_iridescence;
      delete m.extensions.KHR_materials_clearcoat;
    }
  }
}

async function hwProbe() {
  if (!hwPh() || window.__hwRS !== undefined) {
    return;
  }
  try {
    let b = await createImageBitmap(
      new Blob([decodeBase64('iVBORw0KGgoAAAANSUhEUgAAAAQAAAAECAYAAACp8Z5+AAAAEklEQVR4nGNoaGj4j4wZSBcAAEKHJ/GaxCLSAAAAAElFTkSuQmCC')], {
        type: 'image/png',
      }),
      {
        resizeWidth: 2,
        resizeHeight: 2,
        resizeQuality: 'high',
      },
    );
    window.__hwRS = b.width === 2 && b.height === 2;
    if (b.close) {
      b.close();
    }
  } catch (e) {
    window.__hwRS = false;
  }
  hwBC('probe ' + (window.__hwRS ? 1 : 0));
}

function hwBC(s) {
  try {
    s = String(s)
      .replace(/\s*\d+%/, ``)
      .slice(0, 44);
    if (s === window.__hwLB) {
      return;
    }
    window.__hwLB = s;
    diary.step(s);
    let L = localStorage,
      a = (L.getItem('hwBC') || ``).split('|').filter(Boolean);
    a.push(s + ' @' + (performance.now() / 1e3).toFixed(1) + 's');
    L.setItem('hwBC', a.slice(-12).join('|'));
  } catch (e) {}
}

function hwBoot0() {
  try {
    let L = localStorage,
      b = L.getItem('hwBoot'),
      c = (L.getItem('hwBC') || ``).split('|').filter(Boolean),
      l = c[c.length - 1] || '?',
      d = document.createElement('div');
    d.id = 'hwtag';
    d.style.cssText =
      'position:absolute;top:max(8px,env(safe-area-inset-top));right:10px;font:11px/1.4 system-ui,-apple-system,sans-serif;color:#a8a8a8;text-align:right;max-width:70vw;pointer-events:none;z-index:2';
    d.textContent = b ? 'Last start stopped at: ' + l : ``;
    (document.getElementById('loading') || document.body).appendChild(d);
    L.setItem('hwBC', b ? 'prev: ' + l.slice(0, 44) : ``);
    hwBC('boot' + (hwPh() ? ' phone' : ``));
  } catch (e) {}
}

// Leaving the page clears the "start not finished" mark, unless the player gave up on a start that took too long: then the next one is lighter.
function hwLeft(g) {
  try {
    if (!g.hwOk && (window.__ready || !window.__load || window.__load.awake < 25000)) localStorage.removeItem('hwBoot');
  } catch (e) {}
}

function hwSafeQ(g, p) {
  try {
    let L = localStorage,
      D = !hwLean(),
      S = L.getItem('hwSafe'),
      B0 = L.getItem('hwBoot');
    if (!D && S === '1' && !B0 && !window.__hwLighter) { // left over: phones used to keep the lighter start for good and wrote "Low" into the settings
      L.removeItem('hwSafe');
      if (g.settings.quality === 'low') {
        g.settings.quality = 'auto';
        g.persist();
      }
    }
    if (D && ((B0 && S !== '1' && S !== 'd') || (!B0 && S === 'd'))) {
      L.setItem('hwSafe', 'd');
      L.setItem('hwBoot', `` + Date.now());
      addEventListener('pagehide', () => hwLeft(g));
      let q = g.settings.quality && g.settings.quality !== 'auto' ? g.settings.quality : g.autoQuality();
      g.hwSoft = 1;
      hwBC('soft safe');
      return p || (q === 'high' || q === 'ultra' ? 'medium' : q);
    }
    // phones: the start after a lost one with the fine picture gets the plain one (hwRich sees to that); only when that one is lost too, the lightest. A start that
    // broke off long ago was most likely just swept away by the player: only one that is repeated within half a minute counts
    const beat = +L.getItem('hwBeat') || 0, again = Date.now() - beat < 25000; if (!D) { const t = () => { try { if (!document.hidden) L.setItem('hwBeat', '' + Date.now()); } catch (e) {} }; t(); setInterval(t, 4000); }
    if (B0 && (D || (!B0.startsWith('fine') && again))) {
      L.setItem('hwSafe', '1');
    }
    L.setItem('hwBoot', (!D && L.getItem('hwSafe') !== '1' && hwRich() ? 'fine' : ``) + Date.now());
    addEventListener('pagehide', () => hwLeft(g));
    if (L.getItem('hwSafe') === '1') {
      g.hwSafe = window.__hwSafe = 1;
      return p || 'low';
    }
  } catch (e) {}
  return p;
}

export { hwStrip, hwBC, hwGZ, hwShrink, hwFlat, hwRZ, hwFrz, hwBoot0, hwSafeQ, hwProbe };
