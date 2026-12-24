// From the title to the game, and from one saved place to another: the last picture stays on the screen and fades over into the new one as soon as the new
// one runs smoothly. The heavy first frames (people, cars and shaders of the new place) happen behind it, and nothing ever turns black.
import { HWX } from '../core/hooks.js';

let g = null, cur = null;
const C = HWX.curtain = {
  // keep what is on the screen right now
  take() {
    if (!g || g.noDraw || g.skipRender || (cur && !cur.fading)) return; const E = g.engine, P = E.composer; if (!P || !P.out || !E.canvas.width) return;
    const w = Math.min(1280, E.canvas.width), h = Math.max(1, Math.round((w * E.canvas.height) / E.canvas.width)), c = document.createElement('canvas'); c.width = w; c.height = h;
    try { E.renderer.setRenderTarget(null); P.screen.render(P.out); c.getContext('2d').drawImage(E.canvas, 0, 0, w, h); E.renderer.setRenderTarget(null); } catch { return; } // the finished picture is still in its buffer: only the last step again
    if (cur) cur.el.remove(); c.className = 'cur'; c.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;object-fit:cover;z-index:6;pointer-events:none;transition:opacity .55s ease-out'; document.body.appendChild(c); cur = { el: c, t: performance.now(), last: 0, n: 0, good: 0 };
  },
  drop() { if (!cur || cur.fading) return; const x = cur; x.fading = true; x.el.style.opacity = 0; setTimeout(() => { x.el.remove(); if (cur === x) cur = null; }, 650); },
  get up() { return !!cur && !cur.fading; },
};
HWX.boot.push((G) => {
  g = G; const s0 = g.start.bind(g); g.start = (...a) => { if (g.state !== 'play') C.take(); try { return s0(...a); } catch (x) { C.drop(); throw x; } };
  const S = g.saves; if (S && S.apply) { const a0 = S.apply.bind(S); S.apply = (...a) => { C.take(); return a0(...a); }; }
});
HWX.tick.push(() => { // runs once for every frame of the running game
  if (!cur || cur.fading) return; const t = performance.now(), ms = cur.last ? t - cur.last : 999; cur.last = t; cur.n++; cur.good = ms < 75 ? cur.good + 1 : 0; if ((cur.n > 5 && cur.good >= 3) || t - cur.t > 2200) C.drop();
});
