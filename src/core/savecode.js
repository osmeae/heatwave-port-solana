// A whole game as a piece of text to copy from one device and paste on another: "HW3-…".
// Compressed (deflate), with a checksum, in letters that survive chats and e-mails (base64url).
const MARK = 'HW3-';
export class CodeError extends Error {} // .message is written for the player

const CRC = (() => { const t = new Uint32Array(256); for (let i = 0; i < 256; i++) { let c = i; for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1; t[i] = c >>> 0; } return t; })();
const crc32 = (b) => { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };

async function squeeze(bytes, stream, max = Infinity) {
  const w = stream.writable.getWriter(); w.write(bytes).catch(() => {}); w.close().catch(() => {});
  const r = stream.readable.getReader(), out = []; let n = 0;
  for (;;) { const { done, value } = await r.read(); if (done) break; n += value.length; if (n > max) { r.cancel().catch(() => {}); throw new Error('too big'); } out.push(value); }
  const all = new Uint8Array(n); let o = 0; for (const p of out) { all.set(p, o); o += p.length; }
  return all;
}
const b64 = (b) => { let s = ''; for (let i = 0; i < b.length; i += 0x6000) s += String.fromCharCode.apply(null, b.subarray(i, i + 0x6000)); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
const unb64 = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

export async function toCode(text) {
  let body = new TextEncoder().encode(text), kind = 0;
  if (typeof CompressionStream === 'function') { try { const c = await squeeze(body, new CompressionStream('deflate')); if (c.length < body.length) { body = c; kind = 1; } } catch {} }
  const all = new Uint8Array(body.length + 9), v = new DataView(all.buffer);
  all[0] = kind; v.setUint32(1, body.length); v.setUint32(5, crc32(body)); all.set(body, 9);
  return MARK + b64(all);
}

export async function fromCode(input) {
  const s = String(input || '').replace(/[\s\u200b\u00ad"'“”„<>]+/g, ''), at = s.toUpperCase().indexOf(MARK); // chats add spaces, line breaks and quotes
  if (!s) throw new CodeError('Paste your save code first.');
  if (at < 0) throw new CodeError(/^HW\d+-/i.test(s) ? 'This code comes from a newer version of the game. Reload the page and try again.' : 'That is not a save code. It starts with “HW3-”.');
  const m = /^[A-Za-z0-9_-]+/.exec(s.slice(at + MARK.length));
  const broken = () => new CodeError('This code is not complete. Copy all of it, from “HW3-” to the last letter, and try again.');
  if (!m || m[0].length < 24) throw broken();
  if (m[0].length > 6e5) throw new CodeError('That is far too long for a save code.');
  let all; try { all = unb64(m[0].slice(0, m[0].length - (m[0].length % 4 === 1 ? 1 : 0))); } catch { throw broken(); }
  const v = new DataView(all.buffer), len = v.getUint32(1);
  if (all[0] > 1) throw new CodeError('This code comes from a newer version of the game. Reload the page and try again.');
  if (all.length < 9 + len) throw broken();
  const body = all.subarray(9, 9 + len);
  if (crc32(body) !== v.getUint32(5)) throw new CodeError('This code was changed on the way: a few letters are wrong. Copy it again and paste it as it is.');
  if (all[0] === 0) return new TextDecoder().decode(body);
  if (typeof DecompressionStream !== 'function') throw new CodeError('This browser is too old to read save codes. Please update it.');
  try { return new TextDecoder().decode(await squeeze(body, new DecompressionStream('deflate'), 4e6)); } catch { throw broken(); }
}
