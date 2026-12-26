// The diary of the last starts on this device: how far each one came, how it was running and how it ended. A phone that runs out of memory closes a page
// without a word; the next start finds here what the last one was doing. It lives in the browser's storage; for the owner of the page a copy lies beside the
// online save (game/savegame.js), so that a start which went wrong on a phone can be looked into. No three.js, no game modules.
const KEY = 'hwDiary', KEEP = 8, STEPS = 44;
let all = null, me = null;
const sec = () => Math.round(performance.now() / 100) / 10;
const old = () => { try { const a = JSON.parse(localStorage.getItem(KEY)); return Array.isArray(a) ? a.filter((x) => x && Array.isArray(x.s)).slice(1 - KEEP) : []; } catch { return []; } };
const write = () => { try { localStorage.setItem(KEY, JSON.stringify(all)); } catch { /* storage is blocked: only the copy online */ } };

export const diary = {
  begin(what) {
    if (me) return; all = old(); me = { at: new Date().toISOString().slice(0, 19), ...what, s: [] }; all.push(me); write();
    addEventListener('pagehide', () => this.end('left')); document.addEventListener('visibilitychange', () => (document.hidden ? this.end('hidden') : this.end('')));
    addEventListener('error', (e) => this.fault(e.message || 'a file')); addEventListener('unhandledrejection', (e) => this.fault((e.reason && e.reason.message) || e.reason));
  },
  step(t) { if (!me) return; me.s.push([sec(), String(t).slice(0, 44)]); if (me.s.length > STEPS) me.s.splice(6, 1); write(); },
  set(k, v) { if (me) { me[k] = v; write(); } }, // `now`: how it runs, written every few seconds of play
  fault(t) { if (!me) return; const f = (me.faults ||= []); if (f.length < 6) { f.push([sec(), String(t).slice(0, 120)]); write(); } },
  end(how) { if (!me) return; if (how) me.end = how; else delete me.end; write(); },
  get list() { return all || old(); },
  // the start before this one, when it broke off: nobody left the page or put it aside
  get broken() { const a = this.list, p = a[a.length - (me ? 2 : 1)]; return p && !p.end ? p : null; },
};
