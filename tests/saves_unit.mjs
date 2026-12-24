// Save system without a browser: node tests/saves_unit.mjs   (document, damage, versions, migration, save codes, online copy)
import assert from 'node:assert/strict';
class Store { constructor(max = 1e9) { this.m = new Map(); this.max = max; } getItem(k) { return this.m.has(k) ? this.m.get(k) : null; } setItem(k, v) { v = String(v); let n = v.length; for (const [a, b] of this.m) if (a !== k) n += b.length; if (n > this.max) { const e = new Error('full'); e.name = 'QuotaExceededError'; throw e; } this.m.set(k, v); } removeItem(k) { this.m.delete(k); } }
globalThis.localStorage = new Store();
const S = await import('../src/core/save.js'), { toCode, fromCode, CodeError } = await import('../src/core/savecode.js'), { CloudSave } = await import('../src/core/cloud.js');
let n = 0; const T = async (name, f) => { globalThis.localStorage = new Store(); S.wipeLocal(); await f(); n++; console.log('ok  ' + name); };
const doc = (dev, vv, parts = {}, o = {}) => ({ v: 3, game: 'g_1', dev, devName: dev, rev: vv[dev], base: '', vv, t: 1000, play: 600, sum: { money: 5 }, parts: { player: { money: 1234, p: [1, 2, 3] }, missions: { done: ['joyride'] }, ...parts }, ...o });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

await T('text form round trip', () => { const d = doc('d_a', { d_a: 3 }), u = S.unpackDoc(S.packDoc(d)); assert.deepEqual({ ...u }, d); assert.deepEqual(u.hurt, []); });
await T('two copies: a damaged newest copy falls back, part by part', () => {
  S.writeLocal(S.packDoc(doc('d_a', { d_a: 1 }))); S.writeLocal(S.packDoc(doc('d_a', { d_a: 2 }, { player: { money: 99 } })));
  assert.equal(S.readLocal().parts.player.money, 99);
  const k = S.KEYS.slots[0], raw = localStorage.getItem(k); // write number 2 went to slot 0
  localStorage.setItem(k, raw.replace('"money":99}', '"money":9')); let d = S.readLocal(); assert.equal(d.rev, 2); assert.equal(d.parts.player.money, 1234); assert.deepEqual(d.parts.missions.done, ['joyride']);
  localStorage.setItem(k, raw.slice(0, 40)); d = S.readLocal(); assert.equal(d.rev, 1); assert.equal(d.parts.player.money, 1234); // torn during a write
  localStorage.setItem(k, '\u0000garbage{'); assert.equal(S.readLocal().rev, 1);
  localStorage.setItem(S.KEYS.slots[1], 'x'); assert.equal(S.readLocal(), null);
});
await T('a single damaged copy still gives its good parts', () => {
  S.writeLocal(S.packDoc(doc('d_a', { d_a: 1 }, { wpn: { own: ['smg'] } }))); const k = S.KEYS.slots[1], raw = localStorage.getItem(k);
  localStorage.setItem(k, raw.replace('HEATWAVE', 'HEAT~AVE')); const d = S.readLocal(); assert.equal(d.parts.player.money, 1234); assert.deepEqual(d.parts.wpn.own, ['smg']);
  for (let i = 0; i < 400; i++) { const a = [...raw], j = Math.floor(Math.random() * a.length); a[j] = String.fromCharCode(32 + Math.random() * 90); if (i % 3 === 0) a.length = Math.floor(Math.random() * a.length); localStorage.setItem(k, a.join('')); S.readLocal(); }
});
await T('newer, older, split', () => {
  const r = (a, b) => S.relation({ vv: a }, { vv: b });
  assert.equal(r({ a: 5 }, { a: 5 }), 'same'); assert.equal(r({ a: 5, b: 1 }, { a: 5 }), 'newer'); assert.equal(r({ a: 4 }, { a: 5, b: 1 }), 'older'); assert.equal(r({ a: 6 }, { a: 5, b: 1 }), 'split');
  const vv = Object.fromEntries(Array.from({ length: 90 }, (_, i) => ['d' + i, i + 1])); const t = S.trimSeen(vv, 'd3', 'd0'); assert.equal(Object.keys(t).length, 40); assert.deepEqual(Object.keys(t).slice(-2), ['d3', 'd0']); assert.equal(t.d0, 1);
  // sixty browsers one after the other (cleared storage makes a new one each time): every one goes on from the one before, the first and busiest is still known
  let a = { dev: 'home', rev: 500, vv: { home: 500 } }; const home = a; for (let i = 0; i < 60; i++) { const vv = S.trimSeen({ ...a.vv, ['x' + i]: 1 }, a.dev, 'x' + i), b = { dev: 'x' + i, rev: 1, vv }; assert.equal(S.relation(b, a), 'newer', 'browser ' + i); assert.equal(S.relation(a, b), 'older'); assert.equal(S.relation(b, home), 'newer'); a = b; }
});
await T('old format', () => {
  const old = { settings: { quality: 'high', sens: 1.4, avatar: 'Female_Adult_12' }, money: 8400, done: ['joyride', 'heat'], hwm: { best: { range: 80 }, tok: [1, 2], jump: ['j1'], n: 1 }, wpn: { own: ['fists', 'smg'], a: { smg: [30, 90] }, cur: 'smg' }, hwl: { rep: 40, heat: 3, earned: 900, n: {} }, ix: { apt: true } };
  localStorage.setItem(S.OLD_KEY, JSON.stringify(old)); let d = S.readLocal(); assert.equal(d.old, true); assert.equal(d.parts.player.money, 8400); assert.equal(d.parts.player.look, 'Female_Adult_12'); assert.equal(d.parts.home.apt, true); assert.equal(d.parts.settings.sens, 1.4); assert.ok(S.worth(d) > 150);
  const text = JSON.stringify(old); // cut off in every possible place: never throws, keeps what came before
  for (let i = 0; i <= text.length; i++) { localStorage.setItem(S.OLD_KEY, text.slice(0, i)); d = S.readLocal(); if (i > text.indexOf('"done"')) assert.equal(d.parts.player.money, 8400, 'cut ' + i); }
  for (const bad of ['', '[]', 'null', '5', '"x"', '{', '{}', 'undefined', '{"money":"many"}']) { localStorage.setItem(S.OLD_KEY, bad); S.readLocal(); }
});
await T('backups: three, the longest game survives', () => {
  S.addBackup(doc('d_a', { d_a: 9 }, {}, { game: 'g_big', play: 90000, t: 1 })); for (let i = 0; i < 6; i++) S.addBackup(doc('d_a', { d_a: 10 + i }, {}, { game: 'g_' + i, play: 10 * i, t: 100 + i }));
  const l = S.listBackups(); assert.equal(l.length, 3); assert.equal(l[0].game, 'g_5'); assert.ok(l.some((d) => d.game === 'g_big'));
  S.addBackup(doc('d_a', { d_a: 20 }, {}, { game: 'g_big', play: 95000, t: 200 })); assert.equal(S.listBackups().filter((d) => d.game === 'g_big').length, 1); S.dropBackup(S.listBackups()[0]); assert.ok(!S.listBackups().some((d) => d.game === 'g_big'));
});
await T('storage full or blocked never throws', () => {
  globalThis.localStorage = new Store(500); assert.equal(S.writeLocal('x'.repeat(900)), 'full'); S.store.del(S.KEYS.slots[1]); localStorage.setItem(S.KEYS.tab, 't_before'); localStorage.max = 5; assert.equal(S.store.set(S.KEYS.tab, 't_mine'), 'full'); assert.equal(S.store.get(S.KEYS.tab), 't_mine'); S.store.del(S.KEYS.tab); // else the game thinks it is open in another tab and stops saving
  globalThis.localStorage = { getItem() { throw new Error('SecurityError'); }, setItem() { throw new Error('SecurityError'); }, removeItem() { throw new Error('SecurityError'); } };
  assert.equal(S.writeLocal(S.packDoc(doc('d_a', { d_a: 1 }))), 'blocked'); assert.equal(S.readLocal().rev, 1); assert.ok(S.readDevice({ userAgent: 'iPhone' }).id); S.wipeLocal(); S.store.blocked = false;
});
await T('device names', () => { const N = S.deviceName; assert.equal(N('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Chrome/140'), 'Mac'); assert.equal(N('Mozilla/5.0 (Macintosh; Intel Mac OS X) Safari', 5), 'iPad'); assert.equal(N('Mozilla/5.0 (iPhone; CPU iPhone OS 19_0)'), 'iPhone'); assert.equal(N('Mozilla/5.0 (Linux; Android 15; Pixel) Mobile'), 'Android phone'); assert.equal(N('X11; CrOS'), 'Chromebook'); });
await T('save codes', async () => {
  const text = S.packDoc(doc('d_a', { d_a: 7 }, { life: { n: Object.fromEntries(Array.from({ length: 60 }, (_, i) => ['key' + i, i])) } })), code = await toCode(text);
  assert.match(code, /^HW3-[\w-]+$/); assert.equal(await fromCode(code), text); assert.ok(code.length < text.length);
  assert.equal(await fromCode('Here is my game: “' + code.replace(/(.{40})/g, '$1\n') + '” have fun!'), text);
  for (const [bad, re] of [['', /Paste/], ['hello', /not a save code/], [code.slice(0, -30), /not complete/], [code.slice(0, 60) + (code[60] === 'A' ? 'B' : 'A') + code.slice(61), /changed on the way/], ['HW9-abcdef', /newer version/]]) await assert.rejects(fromCode(bad), (e) => e instanceof CodeError && re.test(e.message), bad.slice(0, 20));
  const C = globalThis.CompressionStream; globalThis.CompressionStream = undefined; assert.equal(await fromCode(await toCode(text)), text); globalThis.CompressionStream = C;
});

// ---------- online copy with a pretend the page host ----------
class Fake { // one shared database; every client() is one page
  constructor() { this.docs = new Map(); this.subs = new Set(); this.sets = 0; this.fail = null; this.delay = 0; }
  client({ useDelay = 0, uid = 'u_1', never = false, noDb = false } = {}) {
    const me = this, snap = (p) => { const d = me.docs.get(p); return { id: p, exists: !!d, data: () => (d ? Object.freeze(structuredClone(d)) : undefined), metadata: { fromCache: false, hasPendingWrites: false } }; };
    const go = async (f) => { if (me.delay) await wait(me.delay); if (me.fail) throw { code: me.fail, message: 'x' }; return f(); };
    const db = { doc: (p) => ({ get: () => go(() => snap(p)), set: (v) => go(() => { me.sets++; me.docs.set(p, structuredClone(v)); for (const s of me.subs) if (s.p === p) setTimeout(() => s.f(snap(p)), 1); }), onSnapshot(f) { const s = { p, f }; me.subs.add(s); go(() => snap(p)).then(f, () => {}); return () => me.subs.delete(s); } }) };
    return { use: async (name) => { if (never) return new Promise(() => {}); if (useDelay) await wait(useDelay); return name === 'user' ? { id: async () => uid } : noDb ? null : db; } };
  }
}
const cloud = (pageHost, o = {}) => { const log = []; const c = new CloudSave({ pageHost: () => pageHost, onRemote: (d) => { log.push(d); if (o.onRemote) o.onRemote(d, c); } }); c.gap = 120; c.flushGap = 10; c.pace = 0.01; c.waitForApi = false; c.log = log; c.start(); return c; };
const P = 'data/users/u_1/save';
await T('online: first upload, one write per gap, newest wins, extra write on quit', async () => {
  const F = new Fake(), c = cloud(F.client()); c.push(doc('d_a', { d_a: 1 })); await wait(20); assert.equal(F.docs.get(P).rev, 1);
  for (let i = 2; i < 9; i++) c.push(doc('d_a', { d_a: i })); await wait(40); assert.equal(F.sets, 1); await wait(140); assert.equal(F.sets, 2); assert.equal(F.docs.get(P).rev, 8); assert.equal(c.state, 'ready');
  c.push(doc('d_a', { d_a: 9 }), 'quit'); await wait(5); assert.equal(F.docs.get(P).rev, 9); c.push(doc('d_a', { d_a: 9 })); await wait(200); assert.equal(F.sets, 3);
});
await T('online: never writes before it knows what is there; never over a game it does not descend from', async () => {
  const F = new Fake(); F.docs.set(P, { v: 3, text: S.packDoc(doc('d_b', { d_b: 40 }, {}, { game: 'g_2' })) }); const c = cloud(F.client({ useDelay: 60 })); c.push(doc('d_a', { d_a: 1 }), 'quit'); assert.equal(F.sets, 0); await wait(300);
  assert.equal(F.sets, 0); assert.equal(c.remote.rev, 40); c.push(doc('d_a', { d_a: 2, d_b: 40 }), 'now'); await wait(40); assert.equal(F.sets, 1);
});
await T('online: two devices hand a game over', async () => {
  const F = new Fake(), a = cloud(F.client()), b = cloud(F.client()); a.push(doc('d_a', { d_a: 1 })); await wait(40); assert.equal(b.remote.rev, 1); assert.equal(b.remote.dev, 'd_a');
  b.push(doc('d_b', { d_a: 1, d_b: 1 }), 'now'); await wait(40); assert.equal(a.remote.dev, 'd_b'); a.push(doc('d_a', { d_a: 2 }), 'now'); await wait(60); assert.equal(F.docs.get(P).dev, 'd_b'); // split: stays as it is
});
await T('online: no api, no answer, signed out, no right to write, revoked', async () => {
  for (const [cl, why] of [[undefined, 'no api'], [new Fake().client({ noDb: true }), 'no db'], [new Fake().client({ uid: null }), 'no user']]) { const c = cloud(cl); c.push(doc('d_a', { d_a: 1 })); await wait(15); assert.equal(c.state, 'off'); assert.equal(c.why, why); }
  const n = cloud(new Fake().client({ never: true })); n.push(doc('d_a', { d_a: 1 }), 'quit'); await wait(30); assert.equal(n.state, 'connecting');
  const F = new Fake(), c = cloud(F.client()); await wait(10); F.fail = 'invalid_argument'; c.push(doc('d_a', { d_a: 1 }), 'now'); await wait(30); assert.equal(c.state, 'off'); assert.equal(c.why, 'may not write');
  const G = new Fake(), d = cloud(G.client()); await wait(10); G.fail = 'revoked'; d.push(doc('d_a', { d_a: 1 }), 'now'); await wait(30); assert.equal(d.why, 'revoked');
});
await T('online: offline at start and in between, then it catches up', async () => {
  const F = new Fake(); F.fail = 'unavailable'; const c = cloud(F.client()); c.push(doc('d_a', { d_a: 1 }), 'now'); await wait(30); assert.equal(c.state, 'offline'); F.fail = null; await wait(300); assert.equal(F.docs.get(P).rev, 1); assert.equal(c.state, 'ready');
  F.fail = 'unavailable'; c.push(doc('d_a', { d_a: 2 }), 'now'); await wait(40); assert.equal(c.state, 'offline'); c.push(doc('d_a', { d_a: 3 })); F.fail = null; c.kick(); await wait(200); assert.equal(F.docs.get(P).rev, 3);
});
await T('online: the store fails to open at first, then it works', async () => {
  const F = new Fake(), good = F.client(); let n = 0; const c = new CloudSave({ pageHost: () => ({ use: async (k) => { if (++n <= 4) throw { code: 'unavailable' }; return good.use(k); } }) }); c.pace = 0.001; c.waitForApi = false; c.start(); c.push(doc('d_a', { d_a: 1 }), 'now');
  await wait(5); assert.equal(c.state, 'off'); await wait(120); assert.equal(c.state, 'ready'); assert.equal(F.docs.get(P).rev, 1);
  let m = 0; const d = new CloudSave({ pageHost: () => ({ use: async () => { m++; throw { code: 'not_granted' }; } }) }); d.pace = 0.001; d.waitForApi = false; d.start(); await wait(60); assert.equal(m, 2); assert.equal(d.state, 'off'); // a no stays a no
});
await T('online: storage full is said once and does not hammer', async () => {
  const F = new Fake(), c = cloud(F.client()); await wait(10); F.fail = 'quota_exceeded'; for (let i = 1; i < 6; i++) { c.push(doc('d_a', { d_a: i }), 'now'); await wait(15); } assert.equal(c.state, 'full'); assert.equal(c.writes, 1);
});
await T('online: a write that never ends does not block the game', async () => {
  const F = new Fake(), c = cloud(F.client()); await wait(10); c.slow = 20; c.giveUp = 60; F.delay = 1e6; c.push(doc('d_a', { d_a: 1 }), 'now'); await wait(35); assert.equal(c.state, 'offline'); F.delay = 0; await wait(150); assert.equal(F.docs.get(P).rev, 1); assert.equal(c.state, 'ready');
});
await T('online: reserve games', async () => {
  const F = new Fake(), a = cloud(F.client()); await wait(10); await a.saveBackups([S.packDoc(doc('d_a', { d_a: 1 }))]); let got = null; const b = new CloudSave({ pageHost: () => F.client(), onBackups: (l) => { got = l; } }); b.start(); await wait(20); assert.equal(got.length, 1); assert.equal(S.unpackDoc(got[0]).rev, 1);
});
console.log(n + ' groups passed'); process.exit(0);
