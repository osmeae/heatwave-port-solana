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

export { hwLean, hwPh, hwTS, hwSR, hwRel, hwMiss };
