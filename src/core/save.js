// Saving, the part without game code: the registry other modules use, the save document, how it is stored so that a crash
// or damage never costs the whole game, and which of two saves is the newer one. No DOM and no three.js in here, so
// tests/saves_unit.mjs can run this file in plain Node. The game side is game/savegame.js, the online side core/cloud.js.
//
// Any module that owns progress registers a part:
//   registerSave('garage', { save: () => ({ cars }), load: (data) => { ... }, reset: () => { ... } })
//   requestSave('bought a gun')   -> saves within a moment (many calls in a row become one save)
// Rules: save() returns plain JSON (small!). load() must accept old, partial or damaged data without throwing; it is called
// after reset(), on "Continue" and also in the middle of a game (another save is loaded). reset() = a brand-new game.
const parts = new Map();
let onRequest = null;
export function registerSave(key, part) { parts.set(key, part); }
export function requestSave(reason = '') { if (onRequest) onRequest(reason); }
export const saveParts = parts;
export function setSaveHandler(fn) { onRequest = fn; }

// Settings that belong to the screen and graphics chip stay on the device; all others (sound, mouse, …) travel with the player.
export const DEVICE_SETTINGS = new Set(['quality', 'sharp', 'fov', 'showFps']);
export const isDeviceSetting = (k) => DEVICE_SETTINGS.has(k) || /^(gfx|screen|hud|touch|fps|res(olution)?($|[A-Z]))/.test(k);

export const VERSION = 3;
export const OLD_KEY = 'heatwave2'; // what the game wrote before: { settings, money, done, hwm, wpn, hwl, ix }. Read once, never changed.
const KEY = 'heatwave3';
const SLOTS = [KEY + '.a', KEY + '.b'], BACKUPS = KEY + '.bak', DEVICE = KEY + '.dev', TAB = KEY + '.tab';
export const KEYS = { slots: SLOTS, backups: BACKUPS, device: DEVICE, tab: TAB };
const MAX_BACKUPS = 3, MAX_DEVICES = 40;

const isObj = (o) => !!o && typeof o === 'object' && !Array.isArray(o);
const num = (x, d = 0) => (typeof x === 'number' && Number.isFinite(x) ? x : d);
export const newId = (p) => p + Math.random().toString(36).slice(2, 8) + Math.random().toString(36).slice(2, 5);

// ---------------- browser storage that never throws ----------------
const memory = new Map();
export const store = {
  blocked: false, // the browser does not let the page keep anything: the game then only lives in this tab (and online)
  get(k) { if (memory.has(k)) return memory.get(k); /* the last write did not get through (no room): what stands in the browser is old */ try { return localStorage.getItem(k); } catch { this.blocked = true; return memory.get(k) ?? null; } },
  // returns '' when it worked, else 'full' or 'blocked'
  set(k, v) {
    try { localStorage.setItem(k, v); memory.delete(k); return ''; }
    catch (e) {
      memory.set(k, v);
      const full = !!e && (e.code === 22 || e.code === 1014 || /quota/i.test(String(e.name) + e.message));
      if (!full) this.blocked = true;
      return full ? 'full' : 'blocked';
    }
  },
  del(k) { memory.delete(k); try { localStorage.removeItem(k); } catch {} },
};

// ---------------- text form ----------------
// One line per part, each with its own checksum: "key checksum json". A torn or damaged text only loses the lines that are hurt.
export function checksum(s) { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193); return (h >>> 0).toString(36); }
const line = (key, json) => key + ' ' + checksum(json) + ' ' + json;
const HEAD = 'HEATWAVE';
const headOf = (d) => ({ v: d.v, game: d.game, dev: d.dev, devName: d.devName, rev: d.rev, base: d.base, vv: d.vv, t: d.t, play: d.play, sum: d.sum });

// json: optional map key -> ready JSON text of the part (saves doing the work twice)
export function packDoc(doc, json = null) {
  let out = line(HEAD, JSON.stringify(headOf(doc)));
  for (const k of Object.keys(doc.parts)) { const j = (json && json[k]) || JSON.stringify(doc.parts[k]); if (j) out += '\n' + line(k, j); }
  return out;
}

// -> null when there is nothing usable, else the document; doc.hurt lists the parts that were damaged
export function unpackDoc(text) {
  if (typeof text !== 'string' || !text) return null;
  let head = null, weakHead = null; const good = {}, weak = {}, hurt = [];
  for (const l of text.split('\n')) {
    const m = /^([\w.:-]+) ([0-9a-z]+) (.*)$/s.exec(l); if (!m) continue;
    const [, k, sum, json] = m, ok = checksum(json) === sum; let d;
    try { d = JSON.parse(json); } catch { if (k !== HEAD) hurt.push(k); continue; }
    if (k === HEAD) { if (!isObj(d)) continue; if (ok) head = d; else weakHead = d; }
    else if (ok) good[k] = d;
    else { weak[k] = d; hurt.push(k); } // readable but changed: better than nothing if no other copy has it
  }
  if (!head && !weakHead && !Object.keys(good).length) return null;
  const doc = cleanHead(head || weakHead || {});
  doc.parts = { ...weak, ...good };
  Object.defineProperty(doc, 'hurt', { value: hurt, enumerable: false });
  Object.defineProperty(doc, 'solid', { value: !!head, enumerable: false });
  return doc;
}

function cleanHead(h) {
  const vv = {};
  if (isObj(h.vv)) for (const k in h.vv) if (num(h.vv[k]) > 0) vv[k] = Math.floor(h.vv[k]);
  const dev = typeof h.dev === 'string' && h.dev ? h.dev : 'd_unknown', rev = Math.max(0, Math.floor(num(h.rev)));
  if (rev && !(vv[dev] >= rev)) vv[dev] = rev;
  return {
    v: num(h.v, VERSION), game: typeof h.game === 'string' && h.game ? h.game : 'g_unknown', dev, devName: String(h.devName || 'another device').slice(0, 40), rev,
    base: typeof h.base === 'string' ? h.base : '', vv, t: num(h.t), play: Math.max(0, num(h.play)), sum: isObj(h.sum) ? h.sum : {}, parts: {},
  };
}

// ---------------- which save is newer? ----------------
// Every device counts its own saves; a save remembers the newest count it has seen from every device (doc.vv). So "A comes from B"
// can be told without trusting any clock: A has seen everything that B has seen.
// Seen the very save b? Then also all that b had seen, even when an old device has been dropped from the list since (trimSeen).
const covers = (a, b) => { if (b.rev > 0 && a.vv[b.dev] >= b.rev) return true; for (const k in b.vv) if ((a.vv[k] || 0) < b.vv[k]) return false; return true; };
export function relation(a, b) { // a compared with b: 'same' | 'newer' | 'older' | 'split' (both went on by themselves)
  const ab = covers(a, b), ba = covers(b, a);
  return ab && ba ? 'same' : ab ? 'newer' : ba ? 'older' : 'split';
}
export function mergeSeen(...vvs) {
  const out = {}; for (const vv of vvs) for (const k in vv || {}) out[k] = Math.max(out[k] || 0, vv[k]);
  return out;
}
export function trimSeen(vv, ...keep) { // devices come and go (a cleared browser counts as a new one). In order of saving: `keep` and the last dozen always stay, of the older ones the least busy go
  const ks = Object.keys(vv).filter((k) => !keep.includes(k)).concat(keep.filter((k, i) => k in vv && keep.lastIndexOf(k) === i));
  while (ks.length > MAX_DEVICES) { let j = 0; for (let i = 1; i < ks.length - 12; i++) if (vv[ks[i]] < vv[ks[j]]) j = i; ks.splice(j, 1); }
  return Object.fromEntries(ks.map((k) => [k, vv[k]]));
}
export const stamp = (d) => d.dev + ':' + d.rev;

// ---------------- two alternating copies in the browser ----------------
// The newest good copy is never touched by a write, so a page that dies in the middle of saving still has the save before.
let turn = 0; // number of the last write; the next one goes to the other slot
const readSlot = (k) => {
  const raw = store.get(k); if (!raw) return null;
  const nl = raw.indexOf('\n'), n = parseInt(raw.slice(0, nl), 10), doc = unpackDoc(raw.slice(nl + 1));
  return doc ? { n: Number.isFinite(n) ? n : 0, doc } : null;
};
export function readLocal() {
  const s = SLOTS.map(readSlot).filter(Boolean).sort((a, b) => (b.doc.solid - a.doc.solid) || b.n - a.n);
  turn = Math.max(0, ...s.map((x) => x.n));
  if (s.length) {
    const [a, b] = s, doc = a.doc, hurt = doc.hurt;
    // parts that are damaged or missing in the newest copy come from the copy before it
    if (b && b.doc.game === doc.game) for (const k of new Set([...hurt, ...Object.keys(b.doc.parts)])) if ((hurt.includes(k) || !(k in doc.parts)) && k in b.doc.parts && !b.doc.hurt.includes(k)) doc.parts[k] = b.doc.parts[k];
    return doc;
  }
  const old = store.get(OLD_KEY);
  return old ? fromOld(old) : null;
}
export function writeLocal(text) { // -> '' or the reason why it did not work
  const n = turn + 1, why = store.set(SLOTS[n % 2], n + '\n' + text);
  if (!why || why === 'blocked') turn = n;
  return why;
}
export function wipeLocal() { for (const k of SLOTS) store.del(k); turn = 0; }

// ---------------- older games kept in reserve ----------------
const readTexts = () => { try { const a = JSON.parse(store.get(BACKUPS) || '[]'); return Array.isArray(a) ? a.filter((x) => typeof x === 'string') : []; } catch { return []; } };
export const backupTexts = readTexts;
export function listBackups() { return readTexts().map(unpackDoc).filter(Boolean).sort((a, b) => b.t - a.t); }
export function mergeBackups(texts) { // newest version of every game; room for three: the latest one always stays, then the longest played ones
  const byGame = new Map();
  for (const t of texts) {
    const d = unpackDoc(t); if (!d) continue;
    const key = d.game + (d.game === 'g_unknown' ? stamp(d) : ''), had = byGame.get(key);
    if (had && relation(d, had.d) === 'split') byGame.set(key + stamp(d), { d, t }); else if (!had || relation(d, had.d) !== 'older') byGame.set(key, { d, t });
  }
  const all = [...byGame.values()].sort((a, b) => b.d.t - a.d.t), first = all.shift();
  return (first ? [first] : []).concat(all.sort((a, b) => b.d.play - a.d.play).slice(0, MAX_BACKUPS - 1)).map((x) => x.t);
}
export function addBackup(...docs) { const l = mergeBackups([...docs.filter(Boolean).map((d) => (typeof d === 'string' ? d : packDoc(d))), ...readTexts()]); store.set(BACKUPS, JSON.stringify(l)); return l; }
export function dropBackup(doc) { store.set(BACKUPS, JSON.stringify(readTexts().filter((t) => { const d = unpackDoc(t); return d && !(d.game === doc.game && stamp(d) === stamp(doc)); }))); }

// ---------------- this device ----------------
export function deviceName(ua = '', touchPoints = 0, touchMac = /Macintosh/.test(ua) && touchPoints > 1) {
  const os = /iPhone|iPod/.test(ua) ? 'iPhone' : /iPad/.test(ua) || touchMac ? 'iPad' : /Android/.test(ua) ? (/Mobile/.test(ua) ? 'Android phone' : 'Android tablet') : /CrOS/.test(ua) ? 'Chromebook'
    : /Macintosh|Mac OS X/.test(ua) ? 'Mac' : /Windows/.test(ua) ? 'Windows PC' : /Linux/.test(ua) ? 'Linux PC' : 'device';
  return os;
}
export function readDevice(nav = globalThis.navigator || {}) {
  let d = {}; try { d = JSON.parse(store.get(DEVICE) || '{}'); } catch {}
  if (!isObj(d)) d = {};
  const fresh = typeof d.id !== 'string' || !/^d_\w+$/.test(d.id);
  if (fresh) d.id = newId('d_');
  d.name = deviceName(nav.userAgent, nav.maxTouchPoints); d.set = isObj(d.set) ? d.set : {};
  if (fresh) writeDevice(d);
  return d;
}
export function writeDevice(d) { return store.set(DEVICE, JSON.stringify(d)); }

// ---------------- the format before this one ----------------
// Reads as many top-level values as possible from a JSON object text that is cut off or damaged.
export function salvage(text) {
  try { const o = JSON.parse(text); if (isObj(o)) return o; } catch {}
  const out = {}, s = String(text); let i = s.indexOf('{') + 1;
  while (i > 0 && i < s.length) {
    const m = /"((?:[^"\\]|\\.)*)"\s*:\s*/g; m.lastIndex = i; const k = m.exec(s); if (!k) break;
    let j = m.lastIndex, depth = 0, str = false, end = -1; const from = j;
    for (; j < s.length; j++) {
      const c = s[j];
      if (str) { if (c === '\\') j++; else if (c === '"') { str = false; if (!depth) { end = j + 1; break; } } continue; }
      if (c === '"') str = true; else if (c === '{' || c === '[') depth++;
      else if (c === '}' || c === ']') { if (!depth) { end = j; break; } if (!--depth) { end = j + 1; break; } }
      else if (c === ',' && !depth) { end = j; break; }
    }
    if (end < 0) { // cut off inside this value: a list or object may still have whole entries at its start
      const v = s.slice(from); if (v[0] === '{') { const inner = salvage(v); if (Object.keys(inner).length) out[k[1]] = inner; }
      else if (v[0] === '[') { const cut = v.lastIndexOf(','); try { out[k[1]] = JSON.parse(v.slice(0, cut) + ']'); } catch {} }
      break;
    }
    try { out[k[1]] = JSON.parse(s.slice(from, end)); i = end; } catch { i = m.lastIndex; }
  }
  return out;
}
export function fromOld(old) {
  const o = typeof old === 'string' ? salvage(old) : old; if (!isObj(o) || !Object.keys(o).length) return null;
  const set = isObj(o.settings) ? { ...o.settings } : {}, look = set.avatar; delete set.avatar;
  const p = {}, player = {};
  if (Number.isFinite(o.money)) player.money = o.money;
  if (typeof look === 'string') player.look = look;
  p.player = player; p.settings = set;
  if (Array.isArray(o.done)) p.missions = { done: o.done };
  if (isObj(o.hwm)) p.side = o.hwm; if (isObj(o.wpn)) p.wpn = o.wpn; if (isObj(o.hwl)) p.life = o.hwl; if (isObj(o.ix)) p.home = o.ix;
  const doc = cleanHead({ v: 2 }); doc.game = 'g_old'; doc.parts = p; doc.old = true;
  return doc;
}

// ---------------- what is in it ----------------
export function worth(doc) { // 0 = nobody would miss it
  if (!doc) return 0;
  const p = doc.parts, n = (a) => (Array.isArray(a) ? a.length : 0);
  const pl = p.player || {}, side = p.side || {}, own = n((p.wpn || {}).own);
  return n((p.missions || {}).done) * 50 + n(side.tok) * 5 + n(side.jump) * 10 + (isObj(side.best) ? Object.keys(side.best).length * 5 : 0) + Math.max(0, own - 2) * 5
    + ((p.home || {}).apt ? 60 : 0) + Math.min(100, Math.abs(num(pl.money, 500) - 500) / 100) + num((p.life || {}).rep) + Math.max(0, doc.play - 120) / 30;
}
