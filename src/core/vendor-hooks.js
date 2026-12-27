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

// Phones and tablets that carry the fine picture (contact shade, glow, smooth edges, surface detail; `FINE` in core/quality.js): iOS 17 and newer (the
// oldest of them has 4 GB), Android with 6 GB and eight cores. How fast they are is measured while playing (core/tuner.js); this is only about memory, which
// nobody can measure. So there is a net below it. A phone that runs out of memory closes the page without a goodbye, and within seconds the page is opened
// again, by the browser itself or by the player. Then the next start is plain; after the second time for a day, after the third for a week.
// But most ends without a goodbye mean nothing: apps that show web pages throw them away without telling them, and so does sweeping the browser away. Such
// an end (the game comes back later) only counts when it happens four times in a row and nobody ever got to play for three minutes.
// Mark: state:lost:perhaps:time:long   open = running (time: last sign of life) · ok = left properly · no = plain until that time
const RICH = 'hwRich', REST = [0, 864e5, 6048e5], SOON = 25000;
function hwRich() {
  if (window.__hwRich !== undefined) return window.__hwRich;
  let ok = false;
  try {
    const n = navigator, ua = n.userAgent, ios = /iPhone|iPad/.test(ua) || (/Macintosh/.test(ua) && n.maxTouchPoints > 1), v = +((/(?:OS |Version\/)(\d+)/.exec(ua) || [])[1] || 0);
    ok = hwLean() && !window.__hwSafe && (ios ? v >= 17 : (n.deviceMemory || 0) >= 6 && (n.hardwareConcurrency || 0) >= 8); if (/[?&]plain\b/.test(location.search) || /heatwave-plain/.test(window.name)) ok = false;
    if (hwLean()) {
      const L = localStorage, was = (L.getItem(RICH) || '').split(':'), now = Date.now(), at = +was[3] || 0; let lost = +was[1] || 0, perhaps = +was[2] || 0, long = was[4] === 'long';
      if (was[0] === 'open' && ok) {
        if (now - at < SOON || (!long && ++perhaps > 3)) { lost++; perhaps = 0; ok = false; window.__hwWhy = 'lost'; L.setItem(RICH, (REST[Math.min(lost, 3) - 1] ? 'no' : 'ok') + ':' + lost + ':0:' + (now + REST[Math.min(lost, 3) - 1])); } else if (long) lost = perhaps = 0;
      } else if (was[0] === 'no' && now < at) { ok = false; window.__hwWhy = 'lost'; }
      if (ok) {
        const t0 = performance.now(), mark = (s) => { if (window.__hwRich) try { if (performance.now() - t0 > 18e4 + 3e4) { long = true; lost = perhaps = 0; } L.setItem(RICH, [s, lost, perhaps, Date.now(), long ? 'long' : ''].join(':')); } catch (e) {} }; // (once given up, nothing here may take that back)
        window.__hwRich = true; long = false;
        mark(document.hidden ? 'ok' : 'open'); addEventListener('pagehide', () => mark('ok')); document.addEventListener('visibilitychange', () => mark(document.hidden ? 'ok' : 'open')); setInterval(() => { if (!document.hidden) mark('open'); }, 4000);
      }
    }
  } catch (e) { ok = false; /* no storage, no net: the plain picture */ }
  return (window.__hwRich = ok);
}
// The player wants the fine picture back: forget why it was given up (the next start then has it)
function hwRichAgain() {
  window.__hwRich = false; try { for (const k of [RICH, 'hwTune', 'hwSafe', 'hwBoot']) localStorage.removeItem(k); window.name = String(window.name || '').replace(/heatwave-\S*/g, '').trim(); } catch (e) {}
}
// a phone with the plain picture
function hwPlain() {
  return hwPh() && !hwRich();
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
    } else if (x.userData.hwOwn) {
      i.width = i.height = 0; // a canvas drawn for this one texture: phones allow only so much of them, and they wait long for the tidy-up
    }
  } catch (e) {}
}

// The memory of a typed array goes back at once, not whenever the browser next tidies up (on a phone that may be too late). Nobody may use it any more.
function drop(a) {
  try {
    const b = a.buffer;
    if (b.transfer && b.byteLength === a.byteLength) b.transfer(0);
  } catch (e) { /* the tidy-up will find it */ }
}

function hwMiss(a, source) {
  if (a) {
    window.__hwMiss = (window.__hwMiss || 0) + 1;
    if (globalThis.__hwRefill) globalThis.__hwRefill(source); // the picture was given back after its upload: load it again
  }
  return true;
}

// Since version 27.3 Safari puts off its tidying when a page uses much graphics memory, and it counts packed pictures at sixteen times their size (Dec 2026, WebKit 20626).
// Inside of apps the version is not told, so those are taken for new ones.
function hwCounts() {
  const ua = navigator.userAgent, m = /Version\/(\d+)\.(\d+)/.exec(ua);
  return !/Android/.test(ua) && (!m || +m[1] * 100 + +m[2] >= 2703);
}
export { hwLean, hwPh, hwRich, hwRichAgain, hwPlain, hwCounts, hwTS, hwSR, hwRel, hwMiss, drop };
