// Runs in the page BEFORE the game (injected by tests/perf.py):
//  - fixed random numbers, so two runs of the same code see the same traffic, people and colours
//  - a ledger of every GPU allocation (textures, render targets, buffers), because three.js only counts objects, not bytes
//  - with __OPT.nodraw: GL draws and texture contents do nothing, so CPU time can be measured without a software renderer in the way
(() => {
  const OPT = window.__OPT || {};
  if (OPT.seed !== null) {
    let s = OPT.seed || 12345;
    Math.random = () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }
  if (OPT.gpu) { // pretend to be another machine (GPU name, cores, memory)
    const gp = WebGL2RenderingContext.prototype.getParameter;
    WebGL2RenderingContext.prototype.getParameter = function (p) { return p === 0x9246 ? OPT.gpu : gp.call(this, p); };
  }
  for (const k of ['hardwareConcurrency', 'deviceMemory']) if (OPT[k]) Object.defineProperty(Navigator.prototype, k, { get: () => OPT[k], configurable: true });

  const P = WebGL2RenderingContext.prototype;
  // ---------- ledger ----------
  const F = { 0x8229: 1, 0x822b: 2, 0x8f94: 1, 0x8f95: 2, 0x822d: 2, 0x822f: 4, 0x822e: 4, 0x8230: 8, 0x8231: 1, 0x8232: 1, 0x8233: 2, 0x8234: 2, 0x8235: 4, 0x8236: 4, 0x8051: 4, 0x8c41: 4, 0x8058: 4, 0x8c43: 4, 0x881a: 8, 0x881b: 8, 0x8814: 16, 0x8815: 16, 0x8c3a: 4, 0x8059: 4, 0x8c3d: 4, 0x81a5: 2, 0x81a6: 4, 0x8cac: 4, 0x88f0: 4, 0x8cad: 8, 0x8d62: 2, 0x8056: 2, 0x8057: 2, 0x8d70: 16, 0x8d82: 16, 0x8236: 4 };
  const tex = new Map(), buf = new Map(), rbo = new Map(), bound = new Map(), rt = new Set(); let unit = 0x84c0, curRB = null;
  const targetOf = (t) => (t >= 0x8515 && t <= 0x851a ? 0x8513 : t);
  const bpp = (f, type) => F[f] || ({ 0x1908: 4, 0x1907: 4, 0x1903: 1, 0x8227: 2, 0x1902: 4 }[f] || 4) * (type === 0x140b ? 2 : type === 0x1406 ? 4 : 1);
  const wrap = (k, fn) => { const o = P[k]; P[k] = function (...a) { const r = o.apply(this, a); try { fn.call(this, a, r); } catch (e) {} return r; }; };
  const T = (t) => bound.get(unit + '|' + targetOf(t));
  const rec = (t) => { let r = tex.get(t); if (!r) tex.set(t, (r = { lv: new Map(), n: 0, w: 0, h: 0 })); return r; };
  wrap('activeTexture', ([u]) => { unit = u; });
  wrap('bindTexture', ([t, x]) => { bound.set(unit + '|' + t, x); });
  wrap('bindRenderbuffer', ([, r]) => { curRB = r; });
  wrap('deleteTexture', ([t]) => { tex.delete(t); rt.delete(t); });
  wrap('deleteBuffer', ([b]) => buf.delete(b));
  wrap('deleteRenderbuffer', ([r]) => rbo.delete(r));
  wrap('framebufferTexture2D', ([, , , t]) => { if (t) rt.add(t); });
  wrap('framebufferTextureLayer', ([, , t]) => { if (t) rt.add(t); });
  wrap('texStorage2D', ([t, l, f, w, h]) => { const x = T(t); if (!x) return; const r = rec(x); r.lv.clear(); r.w = w; r.h = h; let n = 0; for (let i = 0; i < l; i++) n += Math.max(1, w >> i) * Math.max(1, h >> i); r.lv.set(0, n * bpp(f) * (t === 0x8513 ? 6 : 1)); r.st = l; });
  wrap('texStorage3D', ([t, l, f, w, h, d]) => { const x = T(t); if (!x) return; const r = rec(x); r.w = w; r.h = h; let n = 0; for (let i = 0; i < l; i++) n += Math.max(1, w >> i) * Math.max(1, h >> i); r.lv.set(0, n * d * bpp(f)); });
  wrap('texImage2D', (a) => { const x = T(a[0]); if (!x) return; const r = rec(x); let w, h, ty; if (a.length > 6) { w = a[3]; h = a[4]; ty = a[7]; } else { const i = a[5] || {}; w = i.width || i.videoWidth || 0; h = i.height || 0; ty = a[4]; } if (!a[1]) { r.w = w; r.h = h; } r.lv.set(a[0] + '|' + a[1], w * h * bpp(a[2], ty)); });
  wrap('texImage3D', (a) => { const x = T(a[0]); if (!x) return; const r = rec(x); r.w = a[3]; r.h = a[4]; r.lv.set(a[1], a[3] * a[4] * a[5] * bpp(a[2], a[8])); });
  wrap('generateMipmap', ([t]) => { const x = T(t), r = x && tex.get(x); if (r && !r.st) { let n = 0; for (const [k, v] of r.lv) if (!String(k).startsWith('mip') && /(^|\|)0$/.test(String(k))) n += v; r.lv.set('mip', n / 3); } });
  wrap('renderbufferStorage', ([, f, w, h]) => curRB && rbo.set(curRB, w * h * bpp(f)));
  wrap('renderbufferStorageMultisample', ([, s, f, w, h]) => curRB && rbo.set(curRB, w * h * bpp(f) * Math.max(1, s)));
  wrap('bufferData', function ([t, d]) { const q = { 0x8892: 0x8894, 0x8893: 0x8895, 0x8a11: 0x8a28, 0x8c8e: 0x8c8f, 0x88eb: 0x88ed, 0x88ec: 0x88ef }[t]; const b = q && this.getParameter(q); if (b) buf.set(b, typeof d === 'number' ? d : (d && d.byteLength) || 0); });
  window.__gpuMem = () => {
    let texB = 0, rtB = 0, big = []; for (const [t, r] of tex) { let n = 0; for (const v of r.lv.values()) n += v; if (rt.has(t)) rtB += n; else texB += n; big.push([n, r.w + 'x' + r.h, rt.has(t) ? 'target' : 'texture']); }
    let bb = 0; for (const v of buf.values()) bb += v; let rb = 0; for (const v of rbo.values()) rb += v;
    big.sort((a, b) => b[0] - a[0]);
    return { textures: texB / 1048576, targets: (rtB + rb) / 1048576, buffers: bb / 1048576, total: (texB + rtB + rb + bb) / 1048576, nTex: tex.size, nBuf: buf.size, big: big.slice(0, 14).map((b) => (b[0] / 1048576).toFixed(1) + ' MB ' + b[1] + ' ' + b[2]) };
  };
  // ---------- no drawing ----------
  if (OPT.nodraw) {
    window.__glOff = 1;
    const nop = () => {};
    for (const k of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced', 'drawRangeElements', 'clear', 'clearBufferfv', 'blitFramebuffer', 'texSubImage2D', 'texSubImage3D']) P[k] = nop;
    const gm = P.generateMipmap; P.generateMipmap = function (t) { if (!T(t)) return; const r = tex.get(T(t)); if (r && !r.st) { let n = 0; for (const [k, v] of r.lv) if (/(^|\|)0$/.test(String(k))) n += v; r.lv.set('mip', n / 3); } }; void gm;
    const ge = P.getExtension; P.getExtension = function (n) { const x = ge.call(this, n); if (x && n === 'WEBGL_multi_draw' && !x.__off) { const q = Object.getPrototypeOf(x); for (const k of ['multiDrawArraysWEBGL', 'multiDrawElementsWEBGL', 'multiDrawArraysInstancedWEBGL', 'multiDrawElementsInstancedWEBGL']) if (q[k]) q[k] = nop; x.__off = 1; } return x; };
  }
  // GL calls per frame by name (switched on only while counting: the wrappers cost time)
  window.__glCount = (on) => {
    if (on) { window.__glc = {}; window.__glo = {}; for (const k of Object.getOwnPropertyNames(P)) { let d = Object.getOwnPropertyDescriptor(P, k); if (typeof d.value !== 'function' || k === 'constructor') continue; const o = P[k]; window.__glo[k] = o; P[k] = function (...a) { window.__glc[k] = (window.__glc[k] || 0) + 1; return o.apply(this, a); }; } return null; }
    for (const [k, o] of Object.entries(window.__glo)) P[k] = o; return window.__glc;
  };
})();
