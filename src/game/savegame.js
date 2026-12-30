// The game's memory. Collects every registered part into one save (core/save.js), decides when it is written, puts a saved game
// back into the world at a safe spot, and keeps the online copy (core/cloud.js) in step. features/saveui.js shows it on screen.
//
// When: every 45 s of play if something changed, a moment after anything important (requestSave / game.persist), and at once when
// the player pauses, hides or leaves the page. The write to the browser comes first and is synchronous; the online copy follows.
import { HWX } from '../core/hooks.js';
import { clamp } from '../core/utils.js';
import { hwLean, hwPh } from '../core/vendor-hooks.js';
import { diary } from '../core/diary.js';
import { districtOf, westPlace } from '../world/citygen.js';
import { CAR_TYPES } from '../entities/carmodels.js';
import {
  VERSION, KEYS, registerSave, saveParts, setSaveHandler, isDeviceSetting, newId, store, packDoc, unpackDoc, relation, mergeSeen, trimSeen, stamp,
  readLocal, writeLocal, listBackups, addBackup, dropBackup, backupTexts, readDevice, writeDevice, worth,
} from '../core/save.js';
import { toCode, fromCode, CodeError } from '../core/savecode.js';
import { CloudSave } from '../core/cloud.js';
import { footSpot, carSpot, clearTraffic, siteAt, roadAt, spotVec, START } from './safespot.js';

const AUTOSAVE = 45, MIN_GAP = 4000, MONEY0 = 500;
const LOOK = /^((Male|Female)_(Adult|Party)|(Business|Sports|Delivery)_(Male|Female))_\d\d$/, MAIN = ['Male_Adult_04', 'Female_Adult_12'];
const num = (x, d = 0) => (typeof x === 'number' && Number.isFinite(x) ? x : d), r1 = (x) => Math.round(x * 10) / 10, r2 = (x) => Math.round(x * 100) / 100;
const money = (n) => '$' + Math.round(n).toLocaleString('en-US');
const STATS = { foot: 0, car: 0, air: 0, sea: 0, swim: 0, top: 0, cars: 0, died: 0, busted: 0, passed: 0, failed: 0, earned: 0, spent: 0 };
const RECORD = { times: 0, most: 0, escaped: 0, crimes: {} };

export function cleanSettings(o) { // only values the game can use
  const n = o && typeof o === 'object' && !Array.isArray(o) ? { ...o } : {};
  if (!['low', 'medium', 'high', 'ultra'].includes(n.quality)) delete n.quality;
  for (const [k, a, b] of [['sens', 0.3, 2.5], ['fov', 50, 75], ['master', 0, 1], ['music', 0, 1], ['sfx', 0, 1], ['timeScale', 0, 2], ['camShake', 0, 2]]) { if (Number.isFinite(n[k])) n[k] = clamp(n[k], a, b); else delete n[k]; }
  for (const k of ['invertY', 'showFps']) if (typeof n[k] !== 'boolean') delete n[k];
  if (!(typeof n.avatar === 'string' && LOOK.test(n.avatar))) delete n.avatar;
  return n;
}

export class SaveGame {
  constructor(game, districts) {
    this.g = game; this.districts = districts; this.listeners = new Map(); HWX.saves = this; this.spots = { footSpot, carSpot };
    this.off = game.params.has('nosave');
    this.tab = newId('t_'); this.device = readDevice();
    this.doc = this.off ? null : readLocal();         // the newest save on this device
    this.offer = null;                                // { kind: 'newer' | 'split', doc }: the online game, when it is not simply ours
    this.started = this.busy = this.passive = false;
    this.game = ''; this.seen = {}; this.base = ''; this.play = 0; this.keep = {}; this.turned = {};
    this.lastAt = -1e9; this.auto = 0; this.savedAt = this.doc ? this.doc.t : 0; this.ms = []; this.size = 0; this.said = {};
    this.stats = { ...STATS }; this.record = { ...RECORD, crimes: {} };
    if (this.doc && this.doc.old) { // the first start after the update: from now on it is a save like any other; graphics settings of the old one belong to this device
      const dev = this.device.id, P = this.doc.parts, d = this.doc = { ...this.doc, v: VERSION, game: newId('g_'), dev, devName: this.device.name, rev: 1, vv: { [dev]: 1 } }; delete d.old;
      d.sum = { money: num((P.player || {}).money, MONEY0), done: ((P.missions || {}).done || []).length }; writeLocal(packDoc(d));
      for (const [k, v] of Object.entries(P.settings || {})) if (isDeviceSetting(k) && !(k in this.device.set)) this.device.set[k] = v;
      writeDevice(this.device);
    }
    this.cloud = new CloudSave({ onRemote: (d) => this.heard(d), onStatus: () => this.emit('status'), onBackups: (l) => { addBackup(...l); this.emit('backups'); } });
    if (!this.off) this.cloud.start(); // nobody waits for it
  }
  on(name, f) { (this.listeners.get(name) || this.listeners.set(name, []).get(name)).push(f); }
  emit(name, data) { for (const f of this.listeners.get(name) || []) try { f(data); } catch (e) { console.error(e); } }
  tell(key, text) { if (!this.said[key]) { this.said[key] = 1; this.emit('notice', text); } } // things worth saying once

  // what the Game constructor needs before anything is loaded
  first() { const p = this.doc ? this.doc.parts : {}; return { settings: cleanSettings({ ...(p.settings || {}), ...this.device.set, avatar: (p.player || {}).look }) }; }

  // ---------------- the parts the base game owns ----------------
  ready() { // after every module has started (called by features/saveui.js, the last one in main.js)
    const g = this.g, p = g.player, S = this;
    registerSave('player', {
      save: () => {
        const v = p.state === 'car' || p.state === 'enter' ? p.vehicle : null, q = v ? v.group.position : p.renderPos, c = p.craft, M = g.missions, X = HWX.mis;
        const o = { p: [r1(q.x), r2(q.y), r1(q.z)], h: r2(v ? v.yaw() : p.heading), yaw: r2(g.cam.yaw), st: p.state, hp: Math.round(p.health), ar: Math.round(p.armor), money: Math.round(p.money), look: S.look || g.settings.avatar };
        if (p.state === 'craft' && c) o.craft = c.isBoat ? ['boat', c.id] : c.isPlane ? ['plane'] : ['heli', (c.home && c.home.home) || ''];
        if (M.active) o.mis = M.active.def.id; else if (X && X.act) o.act = X.act.def.id;
        return o;
      },
      reset: () => { p.health = 100; p.armor = 0; p.money = MONEY0; },
      load: (d) => {
        p.health = clamp(num(d.hp, 100), 5, 100); p.armor = clamp(num(d.ar), 0, 100); p.money = clamp(Math.round(num(d.money, MONEY0)), 0, 1e9);
        if (typeof d.look === 'string' && LOOK.test(d.look)) S.wear(d.look);
      },
    });
    registerSave('car', { save: () => S.carInfo() || undefined });
    registerSave('missions', { save: () => ({ done: g.missions.done }), reset: () => { g.missions.done = []; }, load: (d) => { g.missions.done = Array.isArray(d.done) ? [...new Set(d.done.filter((x) => typeof x === 'string'))] : []; } });
    registerSave('time', { save: () => ({ hour: r2(g.sky.hour) }), reset: () => S.setHour(8.4), load: (d) => S.setHour(num(d.hour, 8.4)) });
    registerSave('settings', { // no reset: a new game keeps the player's sound and mouse settings
      save: () => Object.fromEntries(Object.entries(g.settings).filter(([k]) => k !== 'avatar' && !isDeviceSetting(k))),
      load: (d) => { const c = cleanSettings(d); delete c.avatar; for (const k in c) if (!isDeviceSetting(k)) g.settings[k] = c[k]; S.applySettings(); },
    });
    registerSave('prefs', { save: () => ({ radio: g.audio.station, view: g.cam.carMode }), load: (d) => { if (Number.isInteger(d.radio) && d.radio >= 0 && d.radio < 12) g.audio.station = d.radio; g.cam.carMode = clamp(Math.floor(num(d.view)), 0, 2); } });
    registerSave('stats', { save: () => Object.fromEntries(Object.entries(S.stats).map(([k, v]) => [k, Math.round(v)])), reset: () => { Object.assign(S.stats, STATS); }, load: (d) => { for (const k in STATS) S.stats[k] = Math.max(0, num(d[k])); } });
    if (!saveParts.has('police')) registerSave('record', { // with the police: only what happened (unless game/crime.js keeps its own record). Nobody is wanted after loading.
      save: () => S.record, reset: () => { S.record = { ...RECORD, crimes: {} }; },
      load: (d) => { for (const k of ['times', 'most', 'escaped']) S.record[k] = Math.max(0, num(d[k])); for (const k in d.crimes || {}) if (Object.keys(S.record.crimes).length < 40) S.record.crimes[k] = Math.max(0, num(d.crimes[k])); },
    });
    this.watch(); this.was = { ...g.settings };
    setSaveHandler((why) => this.request(why));
    const hide = () => this.saveNow('quit');
    addEventListener('pagehide', hide); document.addEventListener('freeze', hide);
    document.addEventListener('visibilitychange', () => { if (document.hidden) hide(); else if (this.cloud.ref) this.cloud.look(); });
    addEventListener('online', () => this.cloud.kick()); addEventListener('offline', () => this.emit('status'));
    if (!this.off) { const send = () => this.cloud.note('starts_' + this.device.id, { v: 1, name: this.device.name, list: JSON.stringify(diary.list) }); this.on('status', () => { if (!this.sent && this.cloud.known) send().then((ok) => { this.sent = ok; }); }); setInterval(() => { if (!document.hidden) send(); }, hwLean() ? 120000 : 61000); }
    addEventListener('storage', (e) => this.otherTab(e));
    HWX.tick.push((G, dt) => { try { this.tick(dt); } catch (e) { if (!this.tickErr) { this.tickErr = 1; console.error(e); } } });
  }

  // numbers for the record; everything here only watches
  watch() {
    const g = this.g, M = g.missions, P = g.police, R0 = g.onVehicleRemoved.bind(g), crime = P.crime, st = this.stats;
    for (const [k, n] of [['pass', 'passed'], ['fail', 'failed']]) { const f = M[k]; M[k] = function () { if (this.active) st[n]++; return f.apply(this, arguments); }; }
    P.crime = function (kind) { const c = g.saves.record.crimes; if (typeof kind === 'string' && kind !== 'mission' && (c[kind] || Object.keys(c).length < 40)) c[kind] = (c[kind] || 0) + 1; return crime.apply(this, arguments); };
    g.onVehicleRemoved = (v) => { if (this.car === v) { this.carNow(); this.car = null; } if (g.player.lastCar === v) g.player.lastCar = null; return R0(v); }; // cars are reused for others after that
  }
  tick(dt) {
    const g = this.g, p = g.player, st = this.stats; if (!this.started || g.state !== 'play') return;
    this.play += dt;
    const q = p.renderPos, l = this.lastPos || (this.lastPos = q.clone()), d = Math.hypot(q.x - l.x, q.z - l.z); l.copy(q);
    if (d < 4) { const k = p.state === 'car' ? 'car' : p.state === 'foot' ? 'foot' : p.state === 'swim' ? 'swim' : p.state === 'craft' ? (p.craft && p.craft.isBoat ? 'sea' : 'air') : ''; if (k) st[k] += d; }
    if (p.state === 'car' && p.vehicle) {
      const v = p.vehicle; st.top = Math.max(st.top, Math.abs(v.speed) * 3.6);
      if (this.car !== v) { this.car = v; st.cars++; this.request('car'); }
      p.lastCar = v;
    } else if (this.car) { // left standing: traffic must not tidy it away, unless it blocks a driving lane
      const v = this.car; if (v.dead || v.stowed) { this.car = null; this.carLast = null; p.lastCar = null; }
      else if (p.lastCar === v && !this.laneT) { this.laneT = 1; const a = v.group.position, r = roadAt(g, a.x, a.z, -2.2); if (r) p.lastCar = null; }
    }
    if (p.state === 'car') this.laneT = 0;
    if (p.money !== this.cash) { const m = p.money - (this.cash ?? p.money); if (m > 0) st.earned += m; else st.spent -= m; this.cash = p.money; if (Math.abs(m) >= 50) this.request('money'); }
    if ((g.deathT !== undefined) !== !!this.wasOut) { this.wasOut = g.deathT !== undefined; if (this.wasOut) st[g.deathKind === 'busted' ? 'busted' : 'died']++; }
    const w = g.police.wanted, w0 = this.stars || 0; if (w !== w0) { if (!w0) this.record.times++; else if (!w && !this.wasOut) this.record.escaped++; this.record.most = Math.max(this.record.most, w); this.stars = w; }
    if ((this.auto += dt) > AUTOSAVE) this.saveNow('auto');
  }
  carNow() { // the player's own car as it stands now
    const v = this.car; if (!v || v.stowed) return;
    if (v.dead || v.mission || v.group.position.y < -1.2 && !siteAt(v.group.position.x, v.group.position.y + 0.5, v.group.position.z)) { this.carLast = null; return; } // wrecked, borrowed for a job, or sunk
    const a = v.group.position, c = v.model.paint && v.model.paint.color;
    this.carLast = { type: v.type, col: c ? '#' + c.getHexString() : '', hp: Math.round(clamp(v.health, 0, 1000)), p: [r1(a.x), r2(a.y), r1(a.z)], yaw: r2(v.yaw()), ...(v.flats ? { flat: v.flats === 1 ? 15 : v.flats } : {}) };
  }
  carInfo() { this.carNow(); const p = this.g.player, c = this.carLast; return c && { ...c, in: (p.state === 'car' || p.state === 'enter') && p.vehicle === this.car && this.car ? 1 : 0 }; }
  setHour(h) { const s = this.g.sky; if (this.g.params.has('hour')) return; s.hour = ((h % 24) + 24) % 24; try { s.update(0, true); } catch {} }
  applySettings() { const g = this.g, b = this.busy; this.busy = true; try { g.applySettings(); } finally { this.busy = b; } }
  wear(look) { // clothes. A phone only shows people it has loaded already; the outfit itself is never forgotten.
    const g = this.g, T = g.player.c && g.player.c.T && g.player.c.T.name, can = !hwPh() || g.lib.templates.has(look) || MAIN.includes(look);
    this.look = can ? null : look; const now = can ? look : /Female/.test(look) ? MAIN[1] : MAIN[0];
    g.settings.avatar = now; if (T !== now) g.player.setAvatar(now).catch((e) => console.warn('[game] outfit', e));
  }

  // ---------------- writing ----------------
  request(why = 'progress') {
    const now = this.g.settings, s = JSON.stringify(Object.fromEntries(Object.entries(now).filter(([k, v]) => isDeviceSetting(k) && v != null)));
    if (s !== this.devSet) { this.devSet = s; this.device.set = { ...this.device.set, ...JSON.parse(s) }; if (!this.off) writeDevice(this.device); }
    if (!this.started) { const was = (this.was ||= { ...now }); for (const k in now) if (now[k] !== was[k]) { was[k] = now[k]; if (k === 'avatar') this.picked = now[k]; else if (!isDeviceSetting(k)) this.turned[k] = now[k]; } return; } // the title screen: only what the player changes there counts more than the save (this also comes when the page is hidden)
    if (this.busy || this.passive || this.off) return;
    if (this.look && this.g.settings.avatar !== (/Female/.test(this.look) ? MAIN[1] : MAIN[0])) this.look = null; // changed clothes on the phone
    this.why = why; if (!this.timer) this.timer = setTimeout(() => { this.timer = 0; this.saveNow(this.why); }, clamp(MIN_GAP - (performance.now() - this.lastAt), 250, MIN_GAP));
  }
  collect() {
    const g = this.g, parts = { ...this.keep }, json = {}, old = this.doc ? this.doc.parts : {}; let sig = '';
    for (const [k, part] of saveParts) {
      let d; try { d = part.save(); if (d !== undefined && d !== null) json[k] = JSON.stringify(d); } catch (e) { if (!this.said['part ' + k]) { this.said['part ' + k] = 1; console.error('[game] saving ' + k, e); } d = old[k]; } // a broken module must not cost what is stored
      if (d === undefined || d === null) continue; parts[k] = d;
      sig += k === 'time' || k === 'stats' ? '' : k === 'player' ? JSON.stringify({ ...d, h: 0, yaw: 0, p: d.p.map(Math.round) }) : k === 'life' ? JSON.stringify({ ...d, heat: Math.round(d.heat || 0) }) : json[k];
    }
    if (!parts.player || !parts.player.p.every(Number.isFinite) || !Number.isFinite(parts.player.money)) return null;
    const dev = this.device.id, rev = (this.seen[dev] || 0) + 1, q = parts.player;
    const doc = {
      v: VERSION, game: this.game, dev, devName: this.device.name, rev, base: this.base, vv: trimSeen({ ...this.seen, [dev]: rev }, (this.cloud.remote || {}).dev, dev), t: Date.now(), play: Math.round(this.play),
      sum: { money: q.money, done: g.missions.done.length, of: g.missions.defs.length, place: this.place(q.p), hour: r1(g.sky.hour) }, parts,
    };
    return { doc, json, sig };
  }
  // -> true when something was written
  saveNow(why = 'manual') {
    if (this.timer) { clearTimeout(this.timer); this.timer = 0; }
    if (!this.started || this.busy || this.passive || this.off || this.g.state !== 'play') return false;
    const owner = store.get(KEYS.tab); if (owner && owner !== this.tab) { this.goPassive(); return false; }
    const t0 = performance.now(), quit = why === 'quit', c = this.collect(); this.auto = 0; if (!c) return false;
    if (c.sig === this.sig && this.doc && this.doc.game === this.game) { if (quit || why === 'pause') this.cloud.push(this.doc, quit ? 'quit' : 'now'); return false; }
    const text = packDoc(c.doc, c.json); Object.defineProperty(c.doc, 'text', { value: text, enumerable: false });
    const bad = writeLocal(text), ms = performance.now() - t0;
    this.doc = c.doc; this.sig = c.sig; this.seen = c.doc.vv; this.lastAt = performance.now(); this.savedAt = bad === 'full' ? this.savedAt : c.doc.t; this.size = text.length;
    this.ms.push(ms); if (this.ms.length > 200) this.ms.shift();
    if (bad) this.tell('store', bad === 'full' ? 'This browser has no room left for saving. Copy a save code from the pause screen to keep your game.' : 'This browser does not let the game save here. Copy a save code from the pause screen to keep your game.');
    this.cloud.push(c.doc, quit ? 'quit' : why === 'auto' || why === 'progress' || why === 'car' || why === 'money' ? '' : 'now');
    if (!bad) this.emit('saved', { why, ms }); this.emit('status');
    return !bad;
  }
  // the line in the pause menu
  status() {
    const c = this.cloud, d = this.doc;
    if (this.passive) return 'Open in another tab';
    if (c.state === 'off' || c.state === 'connecting' || c.state === 'full') return 'Saved on this device';
    if (c.state === 'offline' || globalThis.navigator && navigator.onLine === false) return 'Offline – will sync later';
    return d && c.remote && relation(d, c.remote) === 'same' ? 'Synced' : 'Saved on this device';
  }

  // ---------------- the online copy ----------------
  heard(r) {
    this.offer = null;
    if (r && r.newerFormat) this.tell('format', 'There is a newer version of this game. Reload the page to get it.');
    else if (r) {
      const d = this.doc, rel = d ? relation(d, r) : 'older';
      if (rel === 'newer') this.cloud.push(d);
      else if (rel === 'older' || (rel === 'split' && !worth(d))) this.offer = { kind: 'newer', doc: r };
      else if (rel === 'split') { if (worth(r)) this.offer = { kind: 'split', doc: r }; else this.keepThis(r, false); }
      else if (rel === 'same') this.base = stamp(r);
    } else if (this.doc && worth(this.doc)) this.cloud.push(this.doc);
    if (this.offer && this.started && this.said.offer !== stamp(r)) { this.said.offer = stamp(r); this.emit('offer', this.offer); }
    this.emit('status');
  }
  reserve(...docs) { const l = docs.filter((d) => worth(d) > 0); if (l.length) { addBackup(...l); this.cloud.saveBackups(backupTexts()); this.emit('backups'); } }
  unreserve(doc) { const had = backupTexts().length; dropBackup(doc); if (backupTexts().length < had) this.cloud.saveBackups(backupTexts()); } // online too, else it comes back with the next start
  backups() { return listBackups().filter((d) => !(this.doc && d.game === this.doc.game && relation(d, this.doc) !== 'newer' && stamp(d) === stamp(this.doc))); }

  keepThis(other, keep = true) { // the player stays with the game on this device: it now also counts as newer than the other one
    if (keep) this.reserve(other);
    this.offer = null; this.seen = mergeSeen(this.seen, this.doc && this.doc.vv, other.vv); this.sig = null;
    if (this.started) this.saveNow('choice'); else if (this.doc) this.restamp(this.doc);
    this.emit('status');
  }
  takeOther(other) { // … or takes the other one
    const mine = this.doc, simple = !mine || relation(mine, other) === 'older';
    if (this.started) return this.switchTo(other, simple && mine && mine.game === other.game ? false : true, simple);
    if (mine && !(simple && mine.game === other.game)) this.reserve(mine);
    this.offer = null; if (simple) { this.doc = other; writeLocal(packDoc(other)); } else this.restamp(other, mine.vv);
    this.savedAt = this.doc.t; this.emit('status');
  }
  restamp(doc, ...vvs) { // the same game, saved again here, newer than everything known
    const dev = this.device.id, vv = mergeSeen(this.seen, doc.vv, ...vvs, this.cloud.remote && this.cloud.remote.vv); vv[dev] = (vv[dev] || 0) + 1;
    const d = { ...doc, v: VERSION, game: doc.game, dev, devName: this.device.name, rev: vv[dev], base: stamp(doc), vv: trimSeen(vv, doc.dev, (this.cloud.remote || {}).dev, dev), parts: doc.parts };
    this.doc = d; this.seen = d.vv; writeLocal(packDoc(d)); this.cloud.push(d, 'now'); return d;
  }

  // ---------------- starting to play ----------------
  // -> true when a saved game was put back, false for a new one
  begin(how) {
    if (this.off) { this.started = true; this.game = newId('g_'); return false; }
    this.claim(); let doc = this.doc; const o = this.offer;
    if (how !== 'new' && o && o.kind === 'newer') { this.takeOther(o.doc); doc = this.doc; }
    if (how === 'new' || !doc) {
      this.reserve(doc, o && o.doc); this.offer = null;
      this.seen = mergeSeen(doc && doc.vv, o && o.doc.vv, this.cloud.remote && this.cloud.remote.vv); this.game = newId('g_'); this.play = 0; this.base = ''; this.doc = null; this.sig = null;
      const a = this.picked || this.g.settings.avatar; this.busy = true;
      if (doc) for (const [k, part] of saveParts) try { if (part.reset) part.reset(); } catch (e) { console.error('[game] new game ' + k, e); }
      this.wear(MAIN.includes(a) ? a : /Female/.test(a) ? MAIN[1] : MAIN[0]); this.busy = false;
      this.started = true; this.cash = this.g.player.money; this.g.hud.money = this.cash; this.request('new'); return false;
    }
    this.started = true; this.apply(doc, true); return true;
  }
  apply(doc, first = false) {
    const g = this.g, p = doc.parts; this.busy = true; let hurt = false;
    this.game = doc.game === 'g_unknown' ? newId('g_') : doc.game; this.seen = { ...doc.vv }; this.base = stamp(doc); this.play = doc.play; this.keep = {}; this.carLast = null; this.car = null; this.sig = null;
    for (const [k, part] of saveParts) try { if (part.reset) part.reset(); } catch (e) { hurt = true; console.error('[game] reset ' + k, e); }
    for (const [k, part] of saveParts) if (p[k] && typeof p[k] === 'object') try { if (part.load) part.load(p[k]); } catch (e) { hurt = true; console.error('[game] loading ' + k, e); }
    for (const k in p) if (!saveParts.has(k)) this.keep[k] = p[k]; // from a module this version does not know: carried along
    if (first && this.picked && this.picked !== (p.player || {}).look) this.wear(this.picked); // chosen on the title screen
    if (first && Object.keys(this.turned).length) { Object.assign(g.settings, this.turned); this.applySettings(); }
    if (hurt) this.reserve(doc);
    let note = ''; try { note = this.put(p.player || {}, p.car); } catch (e) { console.error('[game] placing the player', e); g.player.teleport(spotVec(START), START.h); }
    g.missions.refreshMarkers(); g.hud.money = this.cash = g.player.money; this.lastPos = null; this.auto = 0; this.busy = false;
    this.emit('loaded', { doc, note }); return note;
  }

  // ---------------- back into the world ----------------
  put(d, c) {
    const g = this.g, p = g.player, T = c && typeof c === 'object' && (CAR_TYPES[c.type] || (g.vehicles.heroModels && g.vehicles.heroModels[c.type])) ? c.type : c && c.type === 'concept' ? 'coupe' : c && typeof c.type === 'string' ? 'sedan' : null;
    const want = Array.isArray(d.p) ? { x: num(d.p[0], NaN), y: num(d.p[1], NaN), z: num(d.p[2], NaN) } : null, def = d.mis && g.missions.defs.find((q) => q.id === d.mis);
    g.physics.fresh(); // the search for a free spot asks the physics what stands where
    let note = '', drive = !!(T && c.in) && d.st !== 'dead' && d.st !== 'busted', goal = want, min = 0, v = null, h = num(d.h, START.h);
    if (d.st === 'dead' || d.st === 'busted') { // left while the screen was fading: wakes up where the game would have put them
      const bust = d.st === 'busted', from = want || START, l = [...(bust ? g.stations : g.hospitals)].sort((a, b) => Math.hypot(a.x - from.x, a.z - from.z) - Math.hypot(b.x - from.x, b.z - from.z));
      const fee = Math.min(p.money, Math.round(bust ? 250 + p.money * 0.08 : 100 + p.money * 0.05), bust ? 1500 : 1000); p.money -= fee; p.health = 100; p.armor = 0; goal = { x: l[0].x, y: l[0].y, z: l[0].z }; h = -Math.PI / 2;
      note = bust ? `Released on bail: −${money(fee)}` : `You came round in hospital: −${money(fee)}`;
    } else if (Array.isArray(d.craft)) { // boats, planes and helicopters are back where they belong, and so is the player
      const [k, id] = d.craft, B = HWX.boat, b = k === 'boat' && B && B.boats.find((q) => q.id === id), a = k === 'plane' && HWX.planes && HWX.planes[0], e = k === 'heli' && HWX.heli && (HWX.heli.list || []).find((q) => q.home && q.home.home === id);
      if (b && B.marina) { goal = { x: b.x - 2.6, y: B.marina.deckY, z: b.z }; note = 'Your boat is back at the jetty.'; h = Math.PI / 2; }
      else if (a) { goal = { x: a.pos.x, y: 0.1, z: a.pos.z }; min = 5; note = 'The plane is back at the airfield, ready for you.'; }
      else if (e) { goal = { x: e.home.x, y: e.home.y + 0.1, z: e.home.z }; min = 5; note = 'The helicopter is back on its pad.'; }
    } else if (def && !drive) { goal = { x: def.x, y: 0.2, z: def.z }; min = 3.5; note = `You left during “${def.title}”. Walk into the yellow marker to start it again.`; }
    else if (def) note = `“${def.title}” starts again at its yellow marker.`;

    if (T && Array.isArray(c.p)) {
      const w = { x: num(c.p[0], NaN), y: num(c.p[1], NaN), z: num(c.p[2], NaN), yaw: num(c.yaw) }, size = CAR_TYPES[T] || { W: 2, L: 4.6, H: 1.4 };
      for (const o of g.vehicles.list.slice()) if (o.parkSpot && !o.driver && Math.hypot(o.group.position.x - w.x, o.group.position.z - w.z) < 4) g.vehicles.remove(o); // a parked stranger in its place
      if (drive) clearTraffic(g, w.x, w.z, 30);
      const s = carSpot(g, w, size, drive);
      if (s) {
        clearTraffic(g, s.x, s.z, drive ? 30 : 9);
        v = g.vehicles.spawn(T, s.x, s.y, s.z, s.yaw, { paint: /^#[0-9a-f]{6}$/i.test(c.col) ? c.col : undefined, parked: !drive });
        v.health = clamp(num(c.hp, 1000), 160, 1000); if (c.flat) for (let i = 0; i < 4; i++) if (c.flat === 1 || c.flat >> i & 1) v.puncture(i); this.car = v; this.laneT = 1; p.lastCar = roadAt(g, s.x, s.z, -2.2) && !drive ? null : v; this.dentCar(v);
        for (const q of g.traffic.parkedSpots) if (!q.used && Math.hypot(q.x - s.x, q.z - s.z) < 4.6) { q.used = v; v.parkSpot = v.parkSpot || q; } // nobody else parks on top of it
      } else drive = false;
    } else drive = false;

    p.vel.set(0, 0, 0); p.vy = 0; p.invuln = 4; p.aiming = false;
    if (drive) { p.teleport(v.group.position.clone(), v.yaw()); p.vehicle = v; v.driver = p; v.parked = false; v.body.wakeUp(); p.collider.setEnabled(false); p.seatIn(v); p.state = 'car'; g.onEnterVehicle(v); h = v.yaw(); }
    else {
      const s = footSpot(g, goal, { min }); if (goal !== want || s.moved) h = min ? Math.atan2(goal.x - s.x, goal.z - s.z) : h;
      p.state = 'foot'; p.grounded = true; p.teleport(spotVec(s), h); if (!note && d.st === 'swim') note = 'You are back on the beach.';
    }
    for (const a of (HWX.mis && HWX.mis.acts) || []) a.wait = true; for (const q of g.missions.defs) q.wait = true; // no job starts by itself
    // people and traffic around the new place; the ones left behind go
    const q = p.renderPos, tr = g.traffic, C = g.cam; for (const a of tr.cars.slice()) if (a.v.group.position.distanceTo(q) > 260) { const o = a.v; tr.removeCar(a); o.ai = null; g.vehicles.remove(o); }
    for (const e of g.peds.list.slice()) if (e.role === 'civ' && e.pos.distanceTo(q) > 150) g.peds.removePed(e);
    tr.populate(q, true); g.peds.populate(q, true); if (drive) clearTraffic(g, q.x, q.z, 24);
    C.yaw = drive || note ? h : num(d.yaw, h); C.pitch = 0.12; C.inited = false; C.carInit = false; C.wasCar = false; C.lastLook = 10; g.district = null;
    const X = HWX.interiors; if (X && siteAt(q.x, q.y + 0.5, q.z)) { X.budget = 60; setTimeout(() => { delete X.budget; }, 1500); } // build the room at once, not over seconds
    return note;
  }
  dentCar(v) { // a car that was damaged also looks it
    const D = HWX.chase && HWX.chase.dbg, k = 1 - v.health / 1000; if (!D || k < 0.25) return;
    try { const { dent } = D(), f = v.forward(); v.group.updateMatrixWorld(true); for (const [a, b, s] of k > 0.55 ? [[0.5, 1, -1], [-0.6, 1, -1], [0.4, -1, 1]] : [[0.5, 1, -1]]) dent(v, v.group.localToWorld(v.group.position.clone().set(a * v.T.W * 0.4, v.T.H * 0.4, (b * v.T.L) / 2)), f.clone().multiplyScalar(s), 0.1 + 0.1 * k); } catch {}
  }

  // ---------------- another save in the middle of a game ----------------
  clearWorld() { // ends everything that is going on, without banners
    const g = this.g, p = g.player, X = HWX.mis, I = HWX.interiors && HWX.interiors.x, c = p.craft, T = (f) => { try { f(); } catch (e) { console.warn('[game] clearing', e); } };
    T(() => { if (HWX.offer) HWX.offer.drop(); if (HWX.life && HWX.life.end) HWX.life.end(); if (HWX.jobs) HWX.jobs.way = HWX.jobs.lift = null; if (X) X.again = null; }); // a race, a call, an event of the game before
    T(() => { if (I) { if (I.menu && I.closeMenu) I.closeMenu(); if (I.act) { const s = g.state; g.state = 'title'; for (const f of HWX.tick) if (I.act) f(g, 0.001); g.state = s; } } });
    T(() => { if (X && X.act && X.endAct) X.endAct(false, null); }); T(() => { if (g.missions.active) g.missions.cleanup(true); g.missions.again = g.missions.next = null; /* they belong to the game before */ });
    T(() => g.police.clear()); T(() => { if (g.hud.mapOpen) g.hud.toggleMap(false); });
    if (g.deathT !== undefined) { g.deathT = undefined; g.engine.grade.uniforms.get('saturation').value = 1.12; } g.slowmo = 1;
    T(() => { if (c) { if (c.isBoat) HWX.boat.exit(p); else if (c.isPlane) c.ejectPilot(false, null); else c.reset(); } }); T(() => { if (HWX.swim && HWX.swim.on) HWX.swim.exit(p); });
    T(() => { const v = p.vehicle; if (v) { v.driver = null; v.throttle = v.steer = 0; v.parked = true; p.vehicle = null; p.c.stopGesture(0); } }); T(() => { const v = this.car; if (v && !v.stowed) g.vehicles.remove(v); }); p.c.drive = null; p.craft = null;
    T(() => { if (HWX.chute && HWX.chute.S.on) HWX.chute.end(p); }); p._hwL = null; // else the parachute flies on from the new place, at the old speed
    T(() => p.respawn(p.renderPos.clone(), p.heading));
    T(() => { for (const a of HWX.planes || []) a.reset(); }); T(() => { for (const h of (HWX.heli && HWX.heli.list) || []) h.reset(); }); T(() => { const B = HWX.boat; if (B && B.home) for (const b of B.boats) B.home(b); });
    T(() => g.hud.wipe(true)); // last: what was said while everything ended belongs to the old game too
  }
  switchTo(doc, keep = true, simple = false) {
    this.saveNow('switch'); if (keep && this.doc) this.reserve(this.doc);
    this.unreserve(doc); this.offer = null; const mine = mergeSeen(this.seen, this.doc && this.doc.vv);
    this.emit('loading', doc); this.busy = true; this.clearWorld(); this.busy = false;
    if (simple) { this.doc = doc; writeLocal(packDoc(doc)); } else doc = this.restamp(doc, mine);
    this.savedAt = doc.t; this.apply(doc); this.emit('status'); this.emit('backups');
  }
  // a game from the reserve or from a save code. On the title screen it becomes the one behind "Continue".
  bringBack(doc) {
    if (this.started) { this.switchTo(doc); return; }
    if (this.doc) this.reserve(this.doc); if (this.offer) this.reserve(this.offer.doc);
    this.unreserve(doc); const o = this.offer; this.offer = null; this.picked = null; this.restamp(doc, this.doc && this.doc.vv, o && o.doc.vv); this.savedAt = doc.t; this.emit('status'); this.emit('backups');
  }

  // ---------------- save codes ----------------
  async code() { if (this.started) this.saveNow('code'); const d = this.offer && this.offer.kind === 'newer' && !this.started ? this.offer.doc : this.doc; if (!d) throw new CodeError('There is no game to copy yet.'); return toCode(packDoc(d)); }
  async readCode(text) { const d = unpackDoc(await fromCode(text)); if (!d) throw new CodeError('There is no game in this code.'); return d; }

  // ---------------- the same game in two tabs: only the one played last keeps saving ----------------
  claim() { this.passive = false; this.cloud.hold = false; if (!this.off) store.set(KEYS.tab, this.tab); }
  goPassive() { if (this.passive) return; this.passive = true; this.cloud.hold = true; clearTimeout(this.timer); this.timer = 0; if (this.g.state === 'play' && !this.g.paused) this.g.pause(true); this.emit('passive'); this.emit('status'); }
  otherTab(e) {
    if (this.off || !e || !e.key) return;
    if (e.key === KEYS.tab && this.started && e.newValue && e.newValue !== this.tab) this.goPassive();
    else if (KEYS.slots.includes(e.key) && !this.started) { const d = readLocal(); if (d) { this.doc = d; this.savedAt = d.t; if (this.cloud.known) this.heard(this.cloud.remote); else this.emit('status'); } }
  }
  takeOver() { this.claim(); const d = readLocal(); if (d && this.doc && relation(d, this.doc) === 'newer') { this.busy = true; this.clearWorld(); this.busy = false; this.doc = d; this.savedAt = d.t; this.apply(d); } this.emit('passive'); this.emit('status'); }

  // ---------------- words ----------------
  place([x, y, z]) {
    const s = siteAt(x, y + 0.5, z), A = HWX.airport; if (s) return s.name.toLowerCase().replace(/(^|\s)\S|\d\S*/g, (c) => c.toUpperCase());
    return this.districts[x > 430 ? 'beach' : westPlace(x, z) || districtOf(x, z)] || 'Port Solana';
  }
}
