// The online copy of the save, through the API of the page that hosts the game: one private document per player,
// data/users/<id>/save, and one for the games kept in reserve, data/users/<id>/backup.
// Rules this file keeps:
//  - nobody ever waits for it: use() may take more than a minute to say no, and elsewhere there is no such API at all;
//  - it never writes before it has seen what is online (confirmed, not a cached copy), and never over a game that this one does not
//    descend from: then the player is asked (game/savegame.js);
//  - one write at a time, about one per minute, plus one when the player pauses, hides or leaves the page;
//  - only the owner of the page (and editors in their organisation) may write. For everybody else it quietly stays off.
import { hostApi } from './host.js';
import { packDoc, unpackDoc, relation, VERSION } from './save.js';

const ENDED = new Set(['revoked', 'not_granted', 'capability_disabled', 'capability_removed']);
const REFUSED = new Set(['invalid_argument', 'transform_error']); // what a viewer without the right to write gets
const MAX_BYTES = 250 * 1024;
const late = Symbol('late');

export class CloudSave {
  constructor({ onRemote = () => {}, onStatus = () => {}, onBackups = () => {}, host = hostApi, now = () => Date.now() } = {}) {
    Object.assign(this, { onRemote, onStatus, onBackups, host, now });
    this.state = 'off';        // off · connecting · ready · offline · full
    this.why = '';             // why it is off, for tests and reports
    this.remote = undefined;   // the newest confirmed online game; undefined = not seen yet, null = there is none
    this.pace = 1; this.gap = 60000; this.flushGap = 12000; this.slow = 20000; this.giveUp = 150000; this.stale = 45000; // milliseconds
    this.pending = null; this.urgent = false; this.writing = false; this.hold = false; this.retryAt = 0; this.fails = 0; this.lastWrite = -1e12; this.lastSeen = -1e12;
    this.writes = 0; this.reads = 0; this.timer = 0; this.dead = false; this.waitForApi = true;
  }
  get known() { return this.remote !== undefined; }
  set(state, why = '') { if (state !== this.state || why !== this.why) { this.state = state; this.why = why; this.onStatus(state); } }

  // ---------------- finding the store ----------------
  async start() {
    if (this.starting) return; this.starting = true;
    let c = this.host();
    for (let i = 0; i < 10 && !(c && typeof c.use === 'function'); i++) { if (i === 0 && !this.waitForApi) break; await new Promise((r) => setTimeout(r, 1000)); c = this.host(); }
    if (!c || typeof c.use !== 'function') { this.off('no api'); return; }
    this.set('connecting');
    try {
      const [db, user] = await Promise.all([c.use('db'), c.use('user')]);
      const uid = db && user ? await user.id() : null;
      if (!uid) { this.off(!db ? 'no db' : 'no user'); return; }
      this.ref = db.doc(`data/users/${uid}/save`); this.bak = db.doc(`data/users/${uid}/backup`); this.side = (name) => db.doc(`data/users/${uid}/${name}`);
    } catch (e) {
      const code = e && e.code; this.off('error ' + (code || (e && e.message)));
      if (!ENDED.has(code) && !REFUSED.has(code) && (this.tries = (this.tries || 0) + 1) < 4) { this.dead = this.starting = false; setTimeout(() => this.start(), this.tries * 20000 * this.pace); } // a hiccup at the start: try again quietly, the game goes on meanwhile
      return;
    }
    this.listen(); this.look(); this.loadBackups();
  }
  off(why) { this.dead = true; clearTimeout(this.timer); this.set('off', why); }

  listen() { // tells us at once when another device saves; one subscription for the whole visit
    if (this.unsub || this.dead) return;
    try {
      this.unsub = this.ref.onSnapshot((s) => this.heard(s), (e) => {
        this.unsub = null; const code = e && e.code;
        if (ENDED.has(code)) this.off(code); else if (!REFUSED.has(code)) setTimeout(() => this.listen(), code === 'resource_exhausted' ? 300000 : 30000 + Math.random() * 15000);
      });
    } catch (e) { this.unsub = null; }
  }
  async look() { // one direct read; retried until the store has answered once
    if (this.dead || !this.ref) return;
    try { this.reads++; const s = await this.ref.get(); this.heard(s); if (this.known) this.fails = 0; }
    catch (e) { this.failed(e); }
    if (!this.known && !this.dead) setTimeout(() => this.look(), this.backoff());
  }
  heard(snap) {
    const m = (snap && snap.metadata) || {};
    if (this.dead || !snap || m.hasPendingWrites || m.fromCache) return; // our own write on its way, or an old copy: proves nothing
    const doc = snap.exists ? this.parse(snap.data()) : null;
    this.lastSeen = this.now(); this.fails = 0; this.retryAt = 0;
    if (doc && this.remote && relation(doc, this.remote) === 'older') return; // a late echo from before our last write
    this.remote = doc;
    if (this.state !== 'full') this.set('ready');
    this.onRemote(doc); this.pump();
  }
  parse(b) {
    if (!b || typeof b !== 'object') return null;
    const d = unpackDoc(b.text) || null;
    if (d) { d.newerFormat = (b.v || d.v) > VERSION; return d; }
    return (b.v || 0) > VERSION ? Object.assign(unpackDoc(packDoc({ v: b.v, game: 'g_new', dev: String(b.dev || 'd_new'), rev: 1, vv: { d_new: 1 }, parts: {} })), { newerFormat: true }) : null;
  }

  // ---------------- writing ----------------
  // when: '' = with the next one a minute, 'now' = the player pauses or something important happened, 'quit' = the page may be gone in a moment
  push(doc, when = '') { this.pending = doc; if (when) this.urgent = true; this.pump(when === 'quit'); }
  kick() { this.retryAt = 0; this.fails = 0; if (this.ref && !this.dead) { this.listen(); if (!this.known) this.look(); this.pump(); } } // the network is back
  pump(quit = false) {
    clearTimeout(this.timer); this.timer = 0;
    if (this.dead || !this.ref || !this.pending || this.hold || !this.known || (this.writing && !quit)) return;
    const rel = this.remote ? relation(this.pending, this.remote) : 'newer';
    if (rel === 'same' || rel === 'older') { this.pending = null; this.urgent = false; this.onStatus(this.state); return; }
    if (rel === 'split' || (this.remote && this.remote.newerFormat)) return; // not ours to overwrite
    const t = this.now(), at = quit ? t : Math.max(this.retryAt, this.lastWrite + (this.urgent ? this.flushGap : this.gap));
    if (at > t) { this.timer = setTimeout(() => this.pump(), Math.min(at - t + 5, 2e9)); return; }
    this.write(quit);
  }
  async write(quit) {
    const doc = this.pending, urgent = this.urgent, text = doc.text || packDoc(doc); let done = false;
    if (text.length > MAX_BYTES) { this.pending = null; this.set(this.state, 'too big'); return; }
    this.pending = null; this.urgent = false; this.writing = true;
    try {
      if (!quit && !urgent && this.now() - this.lastSeen > this.stale) { // has another device saved in the meantime?
        this.reads++; const s = await this.limit(this.ref.get(), this.giveUp); if (s === late) throw { code: 'unavailable' };
        const m = s.metadata || {}; if (!m.fromCache && !m.hasPendingWrites) this.heard(s);
        const rel = this.remote ? relation(doc, this.remote) : 'newer';
        if (rel !== 'newer') { if (rel === 'split') this.pending = this.pending || doc; done = true; return; }
      }
      this.writes++;
      const r = await this.limit(this.ref.set({ v: doc.v, dev: doc.dev, devName: doc.devName, rev: doc.rev, base: doc.base, t: doc.t, play: Math.round(doc.play), sum: doc.sum, text }), this.giveUp);
      if (r === late) throw { code: 'unavailable' };
      done = true; this.lastWrite = this.now(); this.lastSeen = this.lastWrite; this.fails = 0; this.retryAt = 0;
      if (!this.remote || relation(doc, this.remote) === 'newer') this.remote = doc;
      if (this.dead) return; this.state = 'ready'; this.why = ''; this.onStatus('ready');
    } catch (e) { this.failed(e, doc); }
    finally { this.writing = false; if (done || this.pending) this.pump(); }
  }
  limit(p, ms) { // gives up after ms; says "offline" when it is just slow
    let a, b; const slow = new Promise((r) => { a = setTimeout(() => { if (!this.dead) this.set('offline', 'slow'); }, this.slow); b = setTimeout(() => r(late), ms); });
    return Promise.race([p, slow]).finally(() => { clearTimeout(a); clearTimeout(b); });
  }
  backoff() { return ([3000, 15000, 30000, 60000, 120000][Math.max(0, this.fails - 1)] || 300000) * (0.75 + Math.random() * 0.5) * this.pace; }
  failed(e, doc = null) {
    const code = (e && e.code) || 'unavailable'; this.fails++;
    if (doc && !this.pending) this.pending = doc;
    if (ENDED.has(code)) { this.off(code); return; }
    if (REFUSED.has(code)) { this.off('may not write'); return; }
    if (code === 'quota_exceeded') { this.retryAt = this.now() + 900000; this.set('full', code); }
    else if (code === 'resource_exhausted') this.retryAt = this.now() + 90000 + Math.random() * 30000;
    else { this.retryAt = this.now() + this.backoff(); this.set('offline', code); }
  }

  // a small document beside the save, at most one a minute; nothing depends on it
  async note(name, data) {
    if (this.dead || !this.side || !this.known || this.now() - (this.noted || -1e9) < 60000) return false; this.noted = this.now();
    try { await this.side(name).set({ t: this.now(), ...data }); return true; } catch { return false; }
  }

  // ---------------- games kept in reserve ----------------
  async loadBackups() {
    try {
      const s = await this.bak.get(), m = (s && s.metadata) || {}; if (this.dead || !s || m.fromCache) return;
      this.bakKnown = true; const l = s.exists ? s.data().list : null; if (Array.isArray(l)) this.onBackups(l.filter((x) => typeof x === 'string'));
    } catch {}
  }
  async saveBackups(texts) {
    this.bakWant = texts; if (this.dead || !this.bak || this.bakBusy) return; this.bakBusy = true;
    try {
      if (!this.bakKnown) await this.loadBackups();
      while (this.bakKnown && this.bakWant && !this.dead) { let size = 0; const list = this.bakWant.filter((t) => (size += t.length) < MAX_BYTES); this.bakWant = null; await this.bak.set({ v: VERSION, t: this.now(), list }); }
    } catch {}
    this.bakBusy = false;
  }
}
