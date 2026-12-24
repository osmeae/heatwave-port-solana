// Tiny helpers that patched library code (see vite.config.js) and the game both use. Must not import three or game modules.
function hwLean() {
  try {
    return (window.__hwLean ??=
      /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent) ||
      (navigator.maxTouchPoints > 1 && /Macintosh/.test(navigator.userAgent)) ||
      !!(window.matchMedia && matchMedia('(pointer: coarse)').matches));
  } catch (e) {
    return false;
  }
}

function hwPh() {
  return hwLean() || !!window.__hwSafe;
}

// Phones and tablets that carry sharper pictures, longer views and more people: iOS 17 and newer (the oldest of them has 4 GB), Android with 6 GB and eight cores.
// How fast they are is measured while playing (core/tuner.js); this is only about memory, which nobody can measure. So there is a net below it: if the page was
// lost while it was open and in front (that is how a phone out of memory looks), the light pictures are used for a month.
function hwRich() {
  if (window.__hwRich !== undefined) return window.__hwRich;
  let ok = false;
  try {
    const n = navigator, ua = n.userAgent, ios = /iPhone|iPad/.test(ua) || (/Macintosh/.test(ua) && n.maxTouchPoints > 1), v = +((/(?:OS |Version\/)(\d+)/.exec(ua) || [])[1] || 0), L = localStorage, KEY = 'hwRich', was = L.getItem(KEY) || '';
    ok = hwLean() && !window.__hwSafe && (ios ? v >= 17 : (n.deviceMemory || 0) >= 6 && (n.hardwareConcurrency || 0) >= 8);
    if (was === 'open') { ok = false; L.setItem(KEY, 'no' + Date.now()); } else if (was.startsWith('no') && Date.now() - +was.slice(2) < 26e8) ok = false;
    if (ok) {
      const mark = (s) => { try { L.setItem(KEY, s); } catch (e) {} };
      mark(document.hidden ? 'ok' : 'open'); addEventListener('pagehide', () => mark('ok')); document.addEventListener('visibilitychange', () => mark(document.hidden ? 'ok' : 'open'));
    }
  } catch (e) { ok = false; /* no storage, no net: the light pictures */ }
  return (window.__hwRich = ok);
}

function hwTS(a) {
  let h = a.configuration && a.configuration.halfRes;
  return [Math.max(1, h ? Math.floor(a.width / 2) : a.width), Math.max(1, h ? Math.floor(a.height / 2) : a.height)];
}

function hwSR(n) {
  let g = n.geometry,
    b = g && g.boundingSphere;
  if (!g) {
    return 1e9;
  }
  if (!b) {
    if (g.computeBoundingSphere) {
      g.computeBoundingSphere();
    }
    b = g.boundingSphere;
  }
  return b && b.radius > 0 ? b.radius * n.matrixWorld.getMaxScaleOnAxis() : 1e9;
}

function hwRel(x) {
  try {
    let s = x.source,
      i = s && s.data;
    if (!i || s.hwR || !(hwPh() || s.hwFree) || x.isRenderTargetTexture || x.isDataTexture || x.isVideoTexture) {
      return;
    }
    if (!(typeof ImageBitmap < 'u' && i instanceof ImageBitmap) && !x.userData.hwS) {
      return;
    }
    s.data = {
      width: i.width,
      height: i.height,
    };
    s.hwR = 1;
    if (i.close) {
      i.close();
    }
  } catch (e) {}
}

function hwMiss(a, source) {
  if (a) {
    window.__hwMiss = (window.__hwMiss || 0) + 1;
    if (globalThis.__hwRefill) globalThis.__hwRefill(source); // the picture was given back after its upload: load it again
  }
  return true;
}

export { hwLean, hwPh, hwRich, hwTS, hwSR, hwRel, hwMiss };
