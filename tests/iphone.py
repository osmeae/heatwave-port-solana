#!/usr/bin/env python3
"""The game in WebKit, the engine of every iPhone browser, with NOTHING attached to it. Playwright's debugger keeps closed windows alive and changes what memory looks like,
so this starts the bare browser, dresses the page up as an iPhone 14 held sideways and lets the page itself report.

  python3 tests/iphone.py [--dist dist] [--query 'astc'] [--after 20] [--play FILE.js] [--limit 2048]

Prints every loading step with the memory of the page's process: `anon` is what a page on a phone would hold itself (objects, arrays, unpacked pictures), `heap` is mostly the
graphics driver, which works without a card here and lives in another process on a phone. --query astc: pack pictures the way an iPhone does (this engine would take the computer's
way). 'plain' as well: the lighter picture. --play: an async function that runs after the start; what it returns is printed. --limit: MB the engine believes it may use.
Frame rates and loading times mean nothing here. Needs Playwright's WebKit (PLAYWRIGHT_BROWSERS_PATH or /opt/pw-browsers)."""
import argparse, glob, http.server, json, os, re, signal, subprocess, sys, threading, time, urllib.parse
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import Slot
ap = argparse.ArgumentParser(); ap.add_argument('--dist', default='dist'); ap.add_argument('--query', default='astc'); ap.add_argument('--after', type=float, default=20); ap.add_argument('--secs', type=float, default=400); ap.add_argument('--play'); ap.add_argument('--limit', type=int, default=2048); a = ap.parse_args()
UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.3 Mobile/15E148 Safari/604.1'
FAKE = """(() => { const D = (o, k, v) => { try { Object.defineProperty(o, k, { get: () => v, configurable: true }); } catch {} }, N = Navigator.prototype; D(N, 'userAgent', %s); D(N, 'platform', 'iPhone'); D(N, 'maxTouchPoints', 5); D(N, 'hardwareConcurrency', 6);
D(window, 'devicePixelRatio', 3); D(window, 'innerWidth', 750); D(window, 'innerHeight', 340); D(screen, 'width', 390); D(screen, 'height', 844); window.ontouchstart = null;
const mm = window.matchMedia.bind(window); window.matchMedia = (q) => { const r = mm(q); if (/coarse|hover: *none/.test(q)) D(r, 'matches', true); if (/pointer: *fine|hover: *hover/.test(q)) D(r, 'matches', false); return r; };
const say = (t) => { fetch('/say', { method: 'POST', body: t }).catch(() => {}); }; let last = '', done = 0; for (const k of ['error', 'warn']) { const f = console[k]; console[k] = (...x) => { say(k + ': ' + x.map(String).join(' ').slice(0, 300)); f.apply(console, x); }; }
addEventListener('error', (e) => say('error: ' + e.message)); addEventListener('unhandledrejection', (e) => say('error: ' + (e.reason && e.reason.message)));
const look = () => { const s = (document.getElementById('lstat') || {}).textContent || '', k = s.replace(/[0-9.]+/g, '#'); if (k !== last) { last = k; if (s) say(s); } if (window.__err && !done) { done = 1; say('FAILED ' + window.__err); } if (window.__ready && !done) { done = 1; say('READY'); const go = %s; if (go) setTimeout(() => go().then((r) => { say('played: ' + r); say('END'); }, (e) => { say('error: ' + (e && e.stack)); say('END'); }), 2500); } setTimeout(look, 120); }; look(); })();"""
L = []; t0 = time.time()

class H(http.server.SimpleHTTPRequestHandler):
    protocol_version = 'HTTP/1.1'
    def __init__(self, *x, **k): super().__init__(*x, directory=a.dist, **k)
    def body(self, b, ty): self.send_response(200); self.send_header('Content-Type', ty); self.send_header('Content-Length', str(len(b))); self.send_header('Cache-Control', 'no-store'); self.end_headers(); self.wfile.write(b)
    def do_POST(self): L.append((time.time() - t0, self.rfile.read(int(self.headers.get('Content-Length') or 0)).decode(errors='replace'))); self.body(b'ok', 'text/plain')
    def do_GET(self):
        if self.path.split('?')[0] not in ('/', '/index.html'): return super().do_GET()
        s = open(a.dist + '/index.html').read(); i = s.index('<head>') + 6 if '<head>' in s else 0; f = FAKE % (json.dumps(UA), open(a.play).read() if a.play else 'null'); self.body((s[:i] + '<script>' + f.replace('</', '<\\/') + '</script>' + s[i:]).encode(), 'text/html; charset=utf-8')
    def log_message(self, *x): pass
class S(http.server.ThreadingHTTPServer):
    daemon_threads = True
    def handle_error(self, *x): pass

def mem():
    g = {'anon': 0, 'heap': 0}
    for p in filter(str.isdigit, os.listdir('/proc')):
        try:
            if 'WebProcess' not in open(f'/proc/{p}/comm').read(): continue
            k = None
            for l in open(f'/proc/{p}/smaps'):
                m = re.match(r'^[0-9a-f]+-[0-9a-f]+ (\S+) \S+ \S+ \S+\s*(.*)$', l)
                if m: k = 'heap' if m[2] == '[heap]' else 'anon' if not m[2] and 'x' not in m[1] else None
                elif k and l.startswith('Pss:'): g[k] += int(l.split()[1]) / 1024
        except OSError: pass
    return g

def main():
    s = S(('127.0.0.1', 0), H); threading.Thread(target=s.serve_forever, daemon=True).start(); run = sorted(glob.glob(os.environ.get('PLAYWRIGHT_BROWSERS_PATH', '/opt/pw-browsers') + '/webkit-*/pw_run.sh'))[-1]
    p = subprocess.Popen([run, '--headless', f'http://127.0.0.1:{s.server_address[1]}/index.html?{a.query}'], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, start_new_session=True, env={**os.environ, 'JSC_forceRAMSize': str(a.limit << 20)}); seen = 0; peak = {}; end = a.secs
    try:
        while time.time() - t0 < end and p.poll() is None:
            g = mem(); peak = {k: max(v, peak.get(k, 0)) for k, v in g.items()}
            while seen < len(L):
                t, w = L[seen]; seen += 1; print(f'{t:6.1f}s {w[:600]:46}  page {g["anon"]:.0f} MB, driver {g["heap"]:.0f} MB', flush=True)
                if w == 'END': end = 0
                if w.startswith('FAILED') or (w == 'READY' and not a.play): end = min(end, t + a.after)
            time.sleep(0.3)
        print('highest:', ', '.join(f'{k} {v:.0f} MB' for k, v in peak.items()), '| browser ended by itself' if p.poll() is not None else '')
    finally: os.killpg(p.pid, signal.SIGKILL)
with Slot(True): main()
