// Names that are used but declared nowhere, in all files of the game (seconds, without starting it). It finds code that was swallowed by a comment in the middle of a long line.
//   node tests/names.mjs [file.js…]
import { readFileSync } from 'node:fs';
import { globSync } from 'node:fs'; import { parseAst } from '../node_modules/rolldown/dist/parse-ast-index.mjs';
const GL = new Set('window document console Math performance Object Array Map Set WeakMap WeakSet Number String Boolean JSON Date Promise Error Symbol isNaN isFinite parseInt parseFloat undefined NaN Infinity location navigator localStorage setTimeout clearTimeout setInterval clearInterval requestAnimationFrame URLSearchParams URL Float32Array Uint8Array Uint16Array Uint32Array Int8Array Int16Array Int32Array Float64Array globalThis Image Audio AudioContext Blob fetch Worker Proxy Reflect structuredClone queueMicrotask matchMedia addEventListener innerWidth innerHeight getComputedStyle CustomEvent Event KeyboardEvent arguments __HW_BUILD__ caches Response PointerEvent MutationObserver screen atob btoa createImageBitmap ImageBitmap Uint8ClampedArray removeEventListener TextDecoder TextEncoder AbortController AudioParam MessageChannel FinalizationRegistry cancelAnimationFrame CompressionStream DecompressionStream DataView WebAssembly self Path2D ImageData encodeURIComponent decodeURIComponent'.split(' '));
let bad = 0; const files = process.argv.slice(2); for (const f of files.length ? files : globSync(new URL('../src/**/*.js', import.meta.url).pathname)) {
  const src = readFileSync(f, 'utf8'), ast = parseAst(src), miss = new Map();
  const pat = (p, out) => { if (!p) return; if (p.type === 'Identifier') out.push(p.name); else if (p.type === 'ObjectPattern') p.properties.forEach((q) => pat(q.type === 'RestElement' ? q.argument : q.value, out)); else if (p.type === 'ArrayPattern') p.elements.forEach((q) => pat(q, out)); else if (p.type === 'AssignmentPattern') pat(p.left, out); else if (p.type === 'RestElement') pat(p.argument, out); };
  const decls = (node, fn, out) => { // names declared in this block (let/const/class/function) or function (var)
    const go = (n, top) => { if (!n || typeof n !== 'object') return; if (Array.isArray(n)) return n.forEach((x) => go(x, top)); if (!n.type) return;
      if (n.type === 'VariableDeclaration') { if (n.kind === 'var' ? fn : top) n.declarations.forEach((d) => pat(d.id, out)); }
      else if (n.type === 'FunctionDeclaration' || n.type === 'ClassDeclaration') { if (top && n.id) out.push(n.id.name); return; }
      else if (n.type === 'ImportDeclaration') return n.specifiers.forEach((s) => out.push(s.local.name));
      else if (/^Export/.test(n.type)) return go(n.declaration, top); if (/Function/.test(n.type)) return;
      if (/Statement$|SwitchCase|CatchClause/.test(n.type)) for (const k in n) if (k !== 'type' && typeof n[k] === 'object') go(n[k], false); };
    (Array.isArray(node) ? node : [node]).forEach((x) => go(x, true)); };
  const walk = (n, sc) => { if (!n || typeof n !== 'object') return; if (Array.isArray(n)) return n.forEach((x) => walk(x, sc)); if (!n.type) return; const T = n.type;
    if (T === 'Identifier') { if (!GL.has(n.name) && !sc.some((s) => s.has(n.name))) miss.set(n.name, src.slice(0, n.start).split('\n').length); return; }
    if (T === 'Program' || T === 'BlockStatement' || T === 'StaticBlock') { const o = []; decls(n.body, T === 'Program', o); return walk(n.body, [new Set(o), ...sc]); }
    if (/Function/.test(T)) { const o = n.id ? [n.id.name] : []; n.params.forEach((p) => pat(p, o)); const v = []; if (n.body.type === 'BlockStatement') decls(n.body.body, true, v); const s = [new Set([...o, ...v]), ...sc]; walk(n.params.map((p) => p), s); return walk(n.body, s); }
    if (/^Class/.test(T)) { const s = n.id ? [new Set([n.id.name]), ...sc] : sc; walk(n.superClass, s); return walk(n.body, s); }
    if (T === 'ForStatement' || T === 'ForOfStatement' || T === 'ForInStatement') { const o = []; decls([n.init || n.left], false, o); const s = [new Set(o), ...sc]; for (const k of ['init', 'left', 'right', 'test', 'update', 'body']) walk(n[k], s); return; }
    if (T === 'SwitchStatement') { walk(n.discriminant, sc); const o = []; decls(n.cases.flatMap((c) => c.consequent), false, o); return walk(n.cases, [new Set(o), ...sc]); }
    if (T === 'CatchClause') { const o = []; pat(n.param, o); return walk(n.body, [new Set(o), ...sc]); }
    if (T === 'MemberExpression') { walk(n.object, sc); if (n.computed) walk(n.property, sc); return; }
    if (T === 'Property' || T === 'MethodDefinition' || T === 'PropertyDefinition') { if (n.computed) walk(n.key, sc); return walk(n.value, sc); }
    if (T === 'ImportDeclaration' || T === 'LabeledStatement' && false) return; if (T === 'LabeledStatement') return walk(n.body, sc); if (T === 'BreakStatement' || T === 'ContinueStatement' || T === 'ExportSpecifier' || T === 'MetaProperty') return; if (T === 'ExportNamedDeclaration') return walk(n.declaration, sc);
    for (const k in n) if (k !== 'type' && typeof n[k] === 'object') walk(n[k], sc); };
  walk(ast, []); if (miss.size) bad++, console.log('FAIL ' + f.split('/').pop(), [...miss].map(([a, b]) => `${a}:${b}`).join(' '));
}
console.log(bad ? bad + ' files' : 'ok    every name is declared');
