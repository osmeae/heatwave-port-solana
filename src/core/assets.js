import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { FILES, SKY_META } from 'virtual:hw-files';
import { hwStrip, hwBC, hwGZ, hwShrink, hwFlat, hwRZ } from './device.js';
import { hwCounts, hwLean, hwPh, hwPlain, hwRich } from './vendor-hooks.js';
import { limit, nap, tick } from './boot.js';
import { LATER_TEX, SPARE_TEX } from './asset-plan.js';
import { texturesOf, uploadMeshes, uploadTextures } from './gpu.js';
import { unpackMotion } from '../entities/motion.js';
import { unpack } from './squeeze.js';

// Every file the game loads goes through here: downloads in order of importance with retries, decoding, stand-ins for what is late or
// missing, and giving decoded pictures back to the system once they are on the graphics card.
const BASE = './assets/', PARALLEL = 8, WEB = !!window.__hwWeb; // WEB: the version with its own web address (vite build --mode web), stored for playing offline by features/app.js
const gltfLoader = new GLTFLoader();
gltfLoader.setMeshoptDecoder(MeshoptDecoder);

function decodeBase64(b64) {
  if (Uint8Array.fromBase64) return Uint8Array.fromBase64(b64);
  const s = atob(b64), out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

// ---------------- pictures ----------------
// width and height from the first bytes of a .webp, .png or .jpg (so big pictures can be decoded smaller right away)
function pictureSize(b) {
  if (b[0] === 0x52 && b[8] === 0x57) { // RIFF....WEBP
    const k = b[15]; if (k === 0x58) return [1 + (b[24] | (b[25] << 8) | (b[26] << 16)), 1 + (b[27] | (b[28] << 8) | (b[29] << 16))];
    if (k === 0x4c) return [1 + (b[21] | ((b[22] & 63) << 8)), 1 + ((b[22] >> 6) | (b[23] << 2) | ((b[24] & 15) << 10))];
    return [(b[26] | (b[27] << 8)) & 0x3fff, (b[28] | (b[29] << 8)) & 0x3fff];
  }
  if (b[0] === 0x89) return [(b[18] << 8) | b[19], (b[22] << 8) | b[23]];
  for (let i = 2; b[0] === 0xff && i < b.length - 9;) { if (b[i] !== 0xff) { i++; continue; } const m = b[i + 1]; if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return [(b[i + 7] << 8) | b[i + 8], (b[i + 5] << 8) | b[i + 6]]; i += 2 + ((b[i + 2] << 8) | b[i + 3]); }
  return [0, 0];
}

// Off the main thread where the browser can (createImageBitmap); an ordinary <img> is the fallback. Returns [picture, already flipped?]
async function decodePicture(bytes, type, { flip = false, cap = 0, size = null } = {}) {
  const blob = new Blob([bytes], { type }), o = { imageOrientation: flip ? 'flipY' : 'none', premultiplyAlpha: 'none', colorSpaceConversion: 'none', ...size };
  if (size && size.resizeWidth) { const [w, h] = pictureSize(bytes); if (w && w <= size.resizeWidth && h <= size.resizeHeight) for (const k in size) delete o[k]; } // never larger than it came
  if (cap) { const [w, h] = pictureSize(bytes), m = Math.max(w, h); if (m > cap) { o.resizeWidth = Math.round((w * cap) / m); o.resizeHeight = Math.round((h * cap) / m); o.resizeQuality = 'high'; } }
  try { return [await limit(createImageBitmap(blob, o), 15000, 'decoding a picture'), flip]; } catch { /* old browser or a stuck decoder */ }
  const url = URL.createObjectURL(blob), im = new Image();
  try { im.src = url; await limit(im.decode(), 15000, 'decoding a picture'); return [im, false]; } finally { URL.revokeObjectURL(url); }
}
const isBitmap = (p) => typeof ImageBitmap !== 'undefined' && p instanceof ImageBitmap;
const flat = (hex) => new ImageData(new Uint8ClampedArray([parseInt(hex.slice(0, 2), 16), parseInt(hex.slice(2, 4), 16), parseInt(hex.slice(4, 6), 16), 255]), 1, 1);

// Copies of a texture share its picture (a Source). To swap or refill a picture later, every copy has to be known.
const copyTexture = THREE.Texture.prototype.copy;
THREE.Texture.prototype.copy = function (from) { const r = copyTexture.call(this, from), f = this.source && this.source.hwFamily; if (f) { f.push(this); this.onUpdate = from.onUpdate; } if (from.hwPacked) { this.isCompressedTexture = true; this.hwPacked = from.hwPacked; } return r; };

// ---------------- downloads ----------------
class Download {
  constructor(path, size, rank) { this.path = path; this.size = size; this.rank = rank; this.got = 0; this.state = 'waiting'; this.promise = new Promise((ok, no) => { this.ok = ok; this.no = no; }); this.promise.catch(() => {}); }
}
export const RANK = { FIRST: 0, ASKED: 1, SOON: 2, LATER: 3 };

// Second starts: files are kept in the browser's cache store under their content id, so only changed files are downloaded again after an update.
// Optional in every way: a browser that has no such store, or blocks it, or answers slowly, just downloads.
const store = { box: undefined, fresh: [], async open() { if (this.box === undefined) { try { this.box = WEB || typeof caches === 'undefined' ? null : await limit(caches.open('heatwave-files'), 1500, 'the file store'); } catch { this.box = null; } } if (!this.box) this.fresh.length = 0; return this.box; },
  url: (p) => new URL(BASE + served(p) + '?id=' + ((FILES[p] || [])[1] || 0), location.href).href,
  async read(p) { const b = await this.open(); if (!b || !FILES[p]) return null; try { const r = await limit(b.match(this.url(p)), 1500, 'the file store'); return r ? await limit(r.arrayBuffer(), 4000, 'the file store') : null; } catch { this.box = null; return null; } },
  // after the start, in quiet moments: store what was downloaded, drop what no longer belongs to the game
  async tidy() { const b = await this.open(); if (!b) return; try { while (this.fresh.length) { const [p, buf] = this.fresh.shift(); await b.put(this.url(p), new Response(buf)); await nap(60); } const keep = new Set(Object.keys(FILES).map((p) => this.url(p))); for (const r of await b.keys()) if (!keep.has(r.url)) await b.delete(r); } catch { this.box = null; } } };
const served = (p) => (p.endsWith('.glb') ? p.slice(0, -4) + '.gltf.json' : p);
// Phones have files of their own where the full one holds more than they show (tools/art/phone_files.py): models without surface pictures, smaller noise for sand and lawn, small skies
const PHONE = /^(props|chars|misc|sky)\//, slim = (p) => { if (!hwPh() || !PHONE.test(p)) return p; const s = p.replace(/\.(glb|jpg)$/, '.small.$1'); return FILES[s] ? s : p; };
export const address = (p) => BASE + served(p) + (WEB && FILES[p] ? '?id=' + FILES[p][1] : '');
const online = () => (navigator.onLine === false ? new Promise((r) => { const t = setInterval(() => navigator.onLine !== false && end(), 1000), end = () => { clearInterval(t); removeEventListener('online', end); r(); }; addEventListener('online', end); }) : null);

export class AssetStore {
  constructor() {
    this.raw = new Map(); this.gltfs = new Map(); this.textures = new Map(); this.jobs = new Map(); this.queue = []; this.running = 0;
    this.manifest = { files: Object.fromEntries(Object.entries(FILES).map(([p, f]) => [p, f[0]])), packed: true };
    this.maxAniso = 8; this.failed = new Set(); this.used = new Set(); this.later = []; this.pending = new Map(); this.live = false; this.uploads = []; this.twice = []; this.patient = true; this.renderer = null; this.waitingForNet = false; this.fromStore = 0;
  }
  async loadManifest() {} // the list of files is part of the code now
  fileOf(p) { return served(p); }
  list(prefix, ext) { return Object.keys(FILES).filter((p) => p.startsWith(prefix) && (!ext || p.endsWith(ext))); }
  json(path) { return path === 'sky/sky_meta.json' ? structuredClone(SKY_META) : JSON.parse(new TextDecoder().decode(this.raw.get(path))); }

  // the bytes of a file; asking again joins the running download and moves it up the queue
  bytes(path, rank = RANK.ASKED) {
    const have = this.raw.get(path); if (have) return Promise.resolve(have);
    let d = this.jobs.get(path);
    if (!d) { d = new Download(path, (FILES[path] || [100000])[0], rank); this.jobs.set(path, d); this.queue.push(d); } else if (rank < d.rank) d.rank = rank;
    this.pump(); return d.promise;
  }
  // big textures have a small first version; that is the one a start needs
  firstVersion(p) { const s = p.replace(/\.webp$/, '.small.webp'); return this.patient && FILES[s] ? s : p; }
  want(paths, rank = RANK.SOON) { for (const p of paths) if (!this.used.has(p)) this.bytes(p, rank); }
  drop(path) { this.used.add(path); if (!this.live && /^(tex|misc)\//.test(path)) { this.twice.push(path); return; } this.raw.delete(path); this.jobs.delete(path); } // unpacked: the download itself is not needed any more (streets and walls: some pictures are read as colour and as numbers, so they stay until the game runs)
  goLive() { this.live = true; for (const p of this.twice.splice(0)) { this.raw.delete(p); this.jobs.delete(p); } }
  // what this device needs of the files in the plan (core/asset-plan.js), by the names it will ask for
  mine(paths) { return paths.filter((p) => !(hwPlain() && /^tex\/.*_(nor|arm)\.webp$/.test(p))).map((p) => slim(this.firstVersion(p))); }
  progress(paths) { let got = 0, all = 0; for (const p of paths) { const size = (FILES[p] || [0])[0], d = this.jobs.get(p); all += size; got += !d || d.state === 'done' || d.state === 'failed' ? size : Math.min(size, d.got); } return [got, all]; }
  async fetchAll(paths, onProgress) { const n = paths.length; let k = 0; await Promise.all(paths.map((p) => this.bytes(p, RANK.ASKED).then(() => onProgress && onProgress(++k / n, p)))); }

  pump() {
    while (this.running < PARALLEL && this.queue.length) {
      let b = 0; for (let i = 1; i < this.queue.length; i++) if (this.queue[i].rank < this.queue[b].rank) b = i;
      const d = this.queue[b]; if (d.rank >= RANK.SOON && this.running >= 3) return; // background files leave room for what is needed now
      this.queue.splice(b, 1); this.running++; d.state = 'running';
      this.pull(d).then((buf) => { d.state = 'done'; this.raw.set(d.path, buf); d.ok(buf); }, (x) => { d.state = 'failed'; this.failed.add(d.path); d.no(x); }).finally(() => { this.running--; if (d.state === 'failed') this.jobs.delete(d.path); this.pump(); });
    }
  }
  // one file with retries. A download that sends nothing for 12 s is dropped and started again, so nothing can hang.
  async pull(d) {
    const early = (window.__hwEarly || {})[served(d.path)]; if (early) delete window.__hwEarly[served(d.path)];
    if (!early) { const kept = await store.read(d.path); if (kept) { this.fromStore++; d.got = kept.byteLength; return kept; } }
    for (let tries = 0, missing = 0; ; tries++) {
      const first = tries === 0 && early, ctl = first ? early.c : new AbortController(); let timer = 0, quiet = 0;
      // (two looks half a second apart: after a long main-thread job the data is already here, just not handed over yet)
      const alive = () => { clearTimeout(timer); quiet = 0; timer = setTimeout(function look() { if (quiet++) ctl.abort(); else timer = setTimeout(look, 500); }, 12000); };
      try {
        alive(); d.got = 0;
        const res = await (first ? early.r : fetch(address(d.path), { signal: ctl.signal, cache: tries ? 'reload' : 'default' }));
        if (!res.ok) { missing += res.status === 404 || res.status === 403 || res.status === 410; throw new Error('HTTP ' + res.status); }
        let buf;
        if (res.body && res.body.getReader) {
          const reader = res.body.getReader(), size = (FILES[d.path] || [0])[0]; let all = new Uint8Array(size || 65536);
          for (;;) {
            alive(); const { done, value } = await reader.read(); if (done) break;
            if (d.got + value.length > all.length) { const m = new Uint8Array(Math.max(all.length * 2, d.got + value.length)); m.set(all); all = m; }
            all.set(value, d.got); d.got += value.length;
          }
          buf = d.got === all.length ? all.buffer : all.slice(0, d.got).buffer;
        } else { buf = await res.arrayBuffer(); d.got = buf.byteLength; }
        clearTimeout(timer);
        if (FILES[d.path] && buf.byteLength !== FILES[d.path][0] && tries < 2) throw new Error('old or cut-off copy'); // an outdated copy in the browser cache
        this.waitingForNet = false; if (store.box !== null && store.fresh.length < 400) store.fresh.push([d.path, hwPh() ? new Blob([buf]) : buf]); return buf; // (a blob lives outside the page's own memory)
      } catch (x) {
        clearTimeout(timer); d.got = 0;
        if (missing > 1 || tries >= 5) throw new Error('Could not download ' + d.path + ' (' + (x && x.message) + ')');
        if (navigator.onLine === false) { this.waitingForNet = true; await online(); this.waitingForNet = false; tries = 0; } else { if (tries > 1) this.waitingForNet = true; await nap([300, 1200, 3000, 5000, 8000][tries] || 8000); }
      }
    }
  }

  // ---------------- textures ----------------
  // After the upload the decoded picture (4 bytes per pixel, hundreds of MB in all) is given back; hwRel in vendor-hooks.js does it for pictures
  // that carry `hwKeep = 0`. If one is ever needed again (another way of sampling, a texture that was thrown away), `again` brings it back.
  adopt(tex, again) { const s = tex.source; s.hwFamily = [tex]; s.hwAgain = again; s.hwFree = 1; return tex; }
  async refill(source) {
    if (!source.hwR || !source.hwAgain) return; source.hwJob ||= source.hwAgain().then((pic) => { source.hwJob = null; source.hwR = 0; source.data = pic; for (const t of source.hwFamily) { unpack(t); t.needsUpdate = true; } this.pack(source.hwFamily[0], source.hwNormal); }, () => { source.hwJob = null; }); return source.hwJob;
  }
  // the same texture objects get the real (or a sharper) picture; those already on the card are uploaded again in the same go, so there is no empty frame
  swap(tex, pic, again) {
    const s = tex.source, old = s.data, R = this.renderer, seen = R ? s.hwFamily.filter((t) => R.properties.get(t).__webglInit) : [];
    for (const t of seen) t.dispose();
    s.data = pic; s.hwR = 0; if (isBitmap(pic)) { s.hwAgain = again; s.hwFree = 1; } s.hwSoon = 0; for (const t of s.hwFamily) { unpack(t); t.flipY = tex.flipY; t.needsUpdate = true; } this.pack(tex, s.hwNormal);
    for (const t of seen) R.initTexture(t);
    if (R && !seen.length && !this.live && s.hwEager) this.uploads.push(uploadTextures(R, [s.hwFamily[s.hwFamily.length - 1]]).catch(() => {}));
    if (old && old.close) old.close();
  }
  // hand a texture to the packer (core/squeeze.js): a quarter of the memory on the graphics card
  pack(t, normal = false) { t.source.hwNormal = normal; if (this.packer) this.packer.add(t, normal); else (this.toPack ||= []).push(t); }
  // Phones: straight onto the graphics chip, packed there, and the full picture given back, one after the other. For pictures that never change: those that came
  // through here and those marked as drawn once (userData.hwS). `packer` is the same machine as on computers, only its blocks are of another kind.
  // Where the browser counts graphics memory (hwCounts), they only go over to the chip while the game loads, and the packing waits for the title screen: packed early, the page
  // itself grew by 350 MB.
  async squeeze(t, normal = t.source && t.source.hwNormal) {
    const P = this.tight, R = this.renderer, s = t && t.source, i = t && t.image; if (!P || !R || P.ok === false || !i || t.isCompressedTexture || t.isDataTexture || t.isCubeTexture || t.isRenderTargetTexture || !(s.hwFamily || t.userData.hwS)) return;
    if (!this.live && hwCounts()) { if (!R.properties.get(t).__webglInit) try { R.initTexture(t); } catch (x) { console.warn('[game] picture not uploaded', x); } this.pack(t, normal); return; }
    if (P.ok === null) await (P.trial ||= P.test().catch(() => (P.ok = false))); if (!P.ok || i.width % 4 || i.height % 4 || i.width * i.height < 60000 || s.hwSoon) return;
    try { R.initTexture(t); if (R.properties.get(t).__webglInit) await P.pack(t, !!normal); } catch (x) { console.warn('[game] picture not packed', x); }
  }
  // How many places along its long side a spot of ground may ask for when it is seen at a low angle. Every one of them is a read of its own, and a chip built into
  // a processor has few readers: with 16 for all pictures a street cost it more reads than arithmetic. Bumps, gloss and dirt need far fewer than the picture itself
  // (measured: 0.04 % of the pixels change), and the small picture of Low has no use for more than 4. Phones keep theirs.
  sideways(path) { const M = this.maxAniso; if (hwLean()) return M; const fine = /_(nor|arm)\.webp|grime\.webp/.test(path); return Math.min(M, (this.light ?? this.lean) ? (fine ? 2 : 4) : fine || /leaves/.test(path) ? 4 : 16); }
  // the player changes the quality: what is on the chip already is told too, nothing has to be uploaded again
  setLight(light) {
    if (light === !!(this.light ?? this.lean) || hwLean()) return; this.light = light; const R = this.renderer, X = R && R.extensions.get('EXT_texture_filter_anisotropic'); if (!X) return; const gl = R.getContext();
    for (const [key, t] of this.textures) {
      if (!t || !t.source || !(t.anisotropy > 1)) continue; const n = this.sideways(key.slice(0, -2));
      for (const x of t.source.hwFamily || [t]) { x.anisotropy = n; const w = R.properties.get(x).__webglTexture; if (!w) continue; R.state.activeTexture(gl.TEXTURE0); R.state.bindTexture(gl.TEXTURE_2D, w); gl.texParameterf(gl.TEXTURE_2D, X.TEXTURE_MAX_ANISOTROPY_EXT, n); R.properties.get(x).__currentAnisotropy = n; }
    }
  }
  startPacking(packer, calm) { this.packer = packer; for (const t of this.toPack || []) packer.add(t, t.source.hwNormal); this.toPack = null; packer.run(calm); }
  // waits until the pictures that are on their way have arrived (or ms are over: the average colours stand in, the pictures still come)
  async settled(ms) { const end = performance.now() + ms; while (this.pending.size && performance.now() < end) await limit(Promise.all(this.pending.values()), Math.max(1, end - performance.now()), 'pictures').catch(() => {}); return !this.pending.size; }

  // Textures of streets and walls are handed out at once with their average colour; the picture follows (first a small one when there is one,
  // the full one after the start). So building the city never waits for a download, and a missing file is a plain wall instead of an error.
  async texture(path, opts = {}) {
    const { srgb = true, repeat = true, flip = true, aniso = true } = opts, key = path + (srgb ? '|s' : '|l');
    const have = this.textures.get(key); if (have) { if (have.source && have.source.hwR) await this.refill(have.source); return have; }
    const hw = hwPh(); if (hw && !hwRich() && /^tex\/.*_(nor|arm)\.webp$/.test(path)) { const d = hwFlat(/_nor\./.test(path)); this.textures.set(key, d); return d; }
    const type = path.endsWith('.png') ? 'image/png' : path.endsWith('.webp') ? 'image/webp' : 'image/jpeg', f = FILES[path] || [], small = path.replace(/\.webp$/, '.small.webp').replace(/^((?:sky|misc)\/.*)\.jpg$/, hw ? '$1.small.jpg' : '$1.jpg'), cap = /^tex\//.test(path) ? (hw && !/signs/.test(path) ? 1024 : this.cap) : 0, tall = /^tex\/(walls_|signs|rooms|decals|leaves)/.test(path); // tall: many pictures in one, must keep its shape
    const load = async (p, rank) => { const b = await this.bytes(p, rank); try { return (await decodePicture(b, type, { flip, cap: tall ? 0 : cap, size: hw ? hwRZ(path) : null }))[0]; } finally { this.drop(p); } };
    const t = new THREE.Texture(flat(f[4] || (/_nor\./.test(path) ? '8080ff' : /_arm\./.test(path) ? 'ffc000' : '9a968e')));
    const show = (pic, from) => { t.flipY = flip && !isBitmap(pic); this.swap(t, pic, from); };
    t.flipY = false; t.colorSpace = srgb ? THREE.SRGBColorSpace : '';
    if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = aniso ? this.sideways(path) : 1; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.needsUpdate = true; t.source.hwFamily = [t]; t.source.hwEager = /^tex\//.test(path); if (/^(tex|sky)\//.test(path) && !/walls_nor/.test(path)) this.pack(t, /_nor\./.test(path));
    // which file first, and which one afterwards
    const weak = FILES[small] && small !== path && (hw ? cap || /^(sky|misc)\//.test(path) || !hwRich() : cap && cap <= 1024), first = FILES[small] && small !== path && (this.patient || weak) ? small : path, last = weak ? small : path, late = this.patient && LATER_TEX.includes(path);
    const again = (p) => () => load(p), nor = /_nor\./.test(path), get = async (p, rank) => { const pic = await load(p, rank); return () => { show(pic, again(p)); if (hw && this.live) this.squeeze(t, nor); }; };
    const wait = !/^tex\/|^misc\//.test(path); // skies: the caller keeps the old sky until the new one is here
    if (SPARE_TEX.includes(path)) { this.textures.set(key, t); t.onUpdate = () => { for (const x of t.source.hwFamily) x.onUpdate = null; get(last, RANK.ASKED).then((put) => put(), () => {}); }; return t; }
    // phones: all pictures are fetched side by side, but unpacked and handed to the chip one after the other, so memory never peaks
    const come = async () => { if (!hw) return (await get(first, RANK.ASKED))(); await this.bytes(first, RANK.ASKED); await this.hwLk(async () => {
      hwBC(path); (await get(first, RANK.ASKED))(); if (!window.__hwRS) hwShrink({ map: t }, /^sky\//.test(path) ? 1536 : tall ? 2048 : 512); if (!/^sky\//.test(path)) await this.squeeze(t, nor); // (the sky sets its own way of sampling first)
    }); };
    const job = late ? null : come().catch((x) => { console.warn('[game] ' + x.message); this.later.push({ path, rank: 2, run: () => get(last, RANK.LATER) }); });
    if (late || first !== last) { t.source.hwSoon = 1; this.later.push({ path, rank: late ? 1 : 0, run: () => get(last, RANK.SOON) }); }
    this.textures.set(key, t); if (job) { this.pending.set(path, job); job.then(() => this.pending.delete(path)); } if (wait) await job;
    return t;
  }

  // ---------------- models ----------------
  // phones and the safe start: one model at a time, so memory never peaks
  hwLk(f) { const p = (this.hwP || Promise.resolve()).then(f, f); this.hwP = p.catch(() => {}); return p; }
  gltf(path, hw) {
    if (this.gltfs.has(path)) return Promise.resolve(this.gltfs.get(path));
    if (hwPh() && !hw) return this.bytes(slim(path)).then(() => this.hwLk(() => this.gltf(path, 1)));
    const jobs = (this.gltfJobs ||= new Map()); let j = jobs.get(path);
    if (!j) { j = this.model(path, hw).finally(() => jobs.delete(path)); jobs.set(path, j); }
    return j;
  }
  // Models are JSON glTF files with their one buffer as base64 inside (the hosting serves no .glb). The loader gets the unpacked buffer and
  // our own picture decoding, so it never has to fetch data: or blob: addresses.
  async model(path, hw) {
    if (hw) hwBC(path); const file = slim(path);
    const open = async () => {
      const json = JSON.parse(new TextDecoder().decode(await this.bytes(file))), b = json.buffers && json.buffers[0]; let bin = new Uint8Array(0);
      if (b && typeof b.uri === 'string' && b.uri.startsWith('data:')) { bin = decodeBase64(b.uri.slice(b.uri.indexOf(',') + 1)); delete b.uri; } this.drop(file); return { json, bin };
    };
    await tick(); let { json, bin } = await open();
    if (json.clipPack) { await limit(MeshoptDecoder.ready, 15000, 'the unpacker'); const c = unpackMotion(json, decodeBase64, MeshoptDecoder); this.gltfs.set(path, c); return c; }
    hwStrip(json, hwRich() && path === this.hero); await tick(); // (the one who is always in the middle of the picture keeps the folds of the clothes)
    const dir = BASE + path.slice(0, path.lastIndexOf('/') + 1), size = hw ? hwGZ(path, path === this.hero) : null, cap = !hw && this.lean ? (/^chars\//.test(path) ? (/_Adult_(04|12)\.glb$/.test(path) ? 1024 : 512) : 0) : 0;
    const picture = async (i, from) => { const im = from.json.images[i], v = from.json.bufferViews[im.bufferView], o = v.byteOffset || 0; return (await decodePicture(from.bin.subarray(o, o + v.byteLength), im.mimeType || 'image/webp', { cap, size }))[0]; };
    const mine = (parser) => {
      (json.images || []).forEach((im, i) => {
        if (im.bufferView === undefined) return; let job;
        Object.defineProperty(parser.sourceCache, i, { get: () => (job ||= picture(i, { json, bin }).then((pic) => { const t = new THREE.Texture(pic); t.needsUpdate = true; if (isBitmap(pic)) { this.adopt(t, async () => picture(i, await open())); this.pack(t, /nor(mal|_gl|_)/i.test(im.name || '')); } this.sharpen(path, im.name, t); return t; })), set() {} });
      });
      return { name: 'HEATWAVE_FILES', beforeRoot() { parser.cache.add('buffer:0', Promise.resolve(bin.buffer.byteLength === bin.byteLength ? bin.buffer : bin.slice().buffer)); return null; } };
    };
    // (register, parse, unregister in one go: several models are unpacked at the same time)
    const g = await limit(new Promise((ok, no) => { gltfLoader.register(mine); try { gltfLoader.parse(json, dir, ok, no); } finally { gltfLoader.unregister(mine); } }), 45000, 'unpacking ' + path);
    if (this.onModel) this.onModel(path, g); // people: work on pictures and geometry before the upload gives them back (entities/characters.js)
    if (hw) { g.parser = null; if (!window.__hwRS) g.scene.traverse((o) => { if (o.material) for (const m of [].concat(o.material)) hwShrink(m, /^props\//.test(path) ? 256 : 512); }); }
    // hand it to the graphics card in small pieces: during play before anyone sees it, while loading beside the other work
    if (this.renderer && !hw) { const p = this.polish(g.scene); if (this.live) await p; else this.uploads.push(p); }
    if (hw && /^chars\//.test(path)) { const T = new Set(); g.scene.traverse((o) => { for (const m of o.material ? [].concat(o.material) : []) texturesOf(m, null, T); }); for (const t of T) await this.squeeze(t); } // (their pictures are finished here; waiting for the first look at them would keep them in full size)
    json = bin = null; this.gltfs.set(path, g); // (the way back to a picture, `again`, would hold on to them for good)
    return g;
  }
  // the player's own pictures exist in double size as files of their own; they follow when the game is running
  sharpen(path, name, t) {
    const file = path.slice(0, -4) + '.' + String(name || '').split('.')[0] + '.webp'; if (!FILES[file] || this.lean || hwPh()) return;
    const load = async (rank) => { const b = await this.bytes(file, rank); try { return (await decodePicture(b, 'image/webp'))[0]; } finally { this.drop(file); } };
    const job = { path: file, rank: 0, run: async () => { const pic = await load(RANK.SOON); return () => this.swap(t, pic, () => load()); } }; if (path === this.hero) this.later.push(job); else (this.spare ||= new Map()).set(path, [...(this.spare.get(path) || []), job]); // the one who is not played stays small
  }
  // the player chose this person: now the sharp pictures are worth it
  async playAs(path) { this.hero = path; const jobs = this.spare && this.spare.get(path); if (!jobs) return; this.spare.delete(path); if (!this.live) { this.later.push(...jobs); return; } for (const j of jobs) { try { const put = await j.run(); await nap(30); put(); } catch { /* the small ones stay */ } } }
  async polish(scene) {
    const meshes = [], textures = new Set(); scene.traverse((o) => { if (o.isMesh) { meshes.push(o); for (const m of [].concat(o.material)) texturesOf(m, null, textures); } });
    try { await uploadMeshes(this.renderer, meshes, { mb: this.live ? 3 : 8 }); await uploadTextures(this.renderer, textures, { mb: this.live ? 5 : 16, gentle: this.live }); } catch (x) { console.warn('[game] upload', x); }
  }
  keepForNextTime() { store.tidy(); }
}

export const assets = new AssetStore();
// a texture whose picture was given back is asked for again (see hwMiss in vendor-hooks.js): bring the picture back
globalThis.__hwRefill = (source) => { assets.refill(source); };

export { decodeBase64 };
