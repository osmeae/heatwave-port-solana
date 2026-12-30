// What does the game draw? Counts the work of a frame for six typical views: draw calls, triangles, shadow work per cascade,
// textures, shader programs, and which kinds of object cause it. GL draws are switched off, so it is a "logic" run:
//   hw js @tests/budget.js --draw --q high                                  all six views (random city life differs a bit per run)
//   python3 tests/perf.py budget --q high [--views start,air] [--detail]    the same with fixed random numbers + CPU time per frame
// Counts are the average of 8 frames in a row, because the far shadow cascades are only redrawn every few frames.
const E = g.engine, R = E.renderer, scene = E.scene, CAM = E.camera, OPT = window.__budgetOpt || {};

// ---- GL draws do nothing (unless the driver script already took care of it)
if (!window.__glOff && !OPT.shots) {
  window.__glOff = 1;
  const P = typeof WebGL2RenderingContext === 'undefined' ? R.getContext() : WebGL2RenderingContext.prototype; // (the rig without a browser has only the one context)
  for (const k of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced', 'clear', 'blitFramebuffer', 'generateMipmap']) P[k] = () => {};
  const md = R.getContext().getExtension('WEBGL_multi_draw');
  if (md) for (const k of Object.keys(Object.getPrototypeOf(md))) if (/^multiDraw/.test(k)) Object.getPrototypeOf(md)[k] = () => {};
}
g.noDraw = false;

// ---- what kind of thing is this mesh?
const props = g.world.props, kinds = new WeakMap(), geoKind = new Map();
for (const [k, m] of Object.entries(props.models)) for (const p of m.parts) geoKind.set(p.geo, ['props', k]);
for (const K of props.field.kinds.values()) K.lods.forEach((q, l) => geoKind.set(q.geo, ['plants', K.name + ' ' + l])); geoKind.set(props.field.farGeo, ['plants', 'far pictures']);
const GROUND = /^(road|walk|curb|sand|wetsand|grass|pavers|paint|terrazzo)$/;
function classify(o) {
  const u = o.userData || {};
  if (u.of) return classify(u.of); // culled copy of a prop mesh
  if (u.kind) return [u.kind, u.sub || ''];
  if (o.name === 'hwCrowd') return ['crowd', ''];
  if (geoKind.has(o.geometry)) return geoKind.get(o.geometry);
  const chain = []; for (let p = o; p && p !== scene; p = p.parent) chain.push(p);
  const root = chain[chain.length - 1] || o;
  for (const p of g.peds.list) if (chain.includes(p.c.root)) return ['people', p.role];
  if (chain.includes(g.player.c.root)) return ['people', 'player'];
  for (const v of g.vehicles.list) if (chain.includes(v.group)) return ['cars', v.model.hero ? 'hero' : (Array.isArray(o.material) ? 'body' : o.layers.mask === 16 ? 'shadow body' : o.layers.mask === 32 ? 'shadow box' : 'lights etc')];
  if (g.vehicles.wheelSets) for (const s of g.vehicles.wheelSets.values()) if (o === s.tyre || o === s.rim || o === s.dark) return ['cars', 'wheels'];
  if (chain.includes(props.group)) return ['lamps', (o.material && o.material.type) || ''];
  if (root === g.world.group || chain.includes(g.world.group)) {
    const k = u.key || o.name || '';
    if (o === g.world.sea) return ['water', 'sea'];
    if (GROUND.test(k)) return ['ground', k];
    if (k === 'neon' || (!k && o.renderOrder === 5)) return ['signs', k || 'signs'];
    return ['buildings', k || (o.material && o.material.name) || ''];
  }
  if (g.sky && root === g.sky.dome) return ['sky', ''];
  const named = chain.map((p) => p.name).filter(Boolean).pop();
  return ['other', named || (o.isInstancedMesh ? 'instanced ' : '') + ((o.material && (o.material.name || o.material.type)) || o.type) + ' ' + (o.geometry && o.geometry.type)];
}
const kindOf = (o) => { let k = kinds.get(o); if (!k) kinds.set(o, (k = classify(o))); return k; };

// ---- count every draw by pass and kind
let S = null;
const fresh = () => ({ frames: 0, pass: {}, kind: {}, sub: {}, progs: new Set() });
const orig = R.renderBufferDirect;
const bump = (t, k, c, n) => { const a = t[k] || (t[k] = [0, 0]); a[0] += c; a[1] += n; };
R.renderBufferDirect = function (camera, sc, geometry, material, object, group) {
  if (!S) return orig.call(this, camera, sc, geometry, material, object, group);
  const i = R.info.render, c0 = i.calls, t0 = i.triangles;
  orig.call(this, camera, sc, geometry, material, object, group);
  const c = i.calls - c0, n = i.triangles - t0; if (!c) return;
  let pass = sc === scene ? 'main' : sc === null ? 'shadow' : 'post';
  if (pass === 'shadow') { const L = g.sky.csm.lights.findIndex((l) => l.shadow.camera === camera); pass = 'shadow ' + (L < 0 ? '?' : L); }
  bump(S.pass, pass, c, n);
  if (pass === 'post') return;
  const [k, s] = kindOf(object), sh = pass === 'main' ? 'main' : 'shadow';
  bump(S.kind, k + '|' + sh, c, n); bump(S.sub, k + ' / ' + s + '|' + sh, c, n);
};

// ---- the six views
const HALF = Math.PI / 2;
const put = (x, z, yaw, camYaw, pitch = 0.12) => { const p = g.player; if (p.state === 'car') p.exitCar(); p.teleport(new p.renderPos.constructor(x, 0.17, z), yaw); g.cam.yaw = camYaw ?? yaw; g.cam.pitch = pitch; g.cam.inited = false; g.cam.lastLook = 0; };
let drive = null;
const VIEWS = {
  start: { name: 'start street, day', go: async () => { hour(12); cam(null); put(405.5, 26, -HALF, -HALF + 0.35); await run(5); } },
  night: { name: 'start street, night', go: async () => { hour(22); cam(null); put(405.5, 26, -HALF, -HALF + 0.35); await run(5); } },
  downtown: { name: 'downtown', go: async () => { hour(15); cam(null); put(-283, -384, Math.PI, Math.PI + 0.25, 0.02); await run(6); } },
  beach: { name: 'beach', go: async () => { hour(11); cam(null); put(500, 60, -HALF, -HALF - 0.5, 0.08); await run(6); } },
  speed: { name: 'avenue at 40 m/s', go: async () => {
    hour(17); cam(null); put(291, 560, Math.PI, Math.PI); await run(2);
    const v = g.vehicles.spawn('coupe', 288.5, 0.35, 540, Math.PI, {}); g.player.vehicle = v; v.driver = g.player; g.player.collider.setEnabled(false); g.player.seatIn(v); g.player.state = 'car'; g.onEnterVehicle(v); v.body.wakeUp();
    let z = 540; drive = () => { z -= 40 / 30; v.body.setTranslation({ x: 288.5, y: 0.02, z }, true); v.body.setRotation({ x: 0, y: 1, z: 0, w: 0 }, true); v.body.setLinvel({ x: 0, y: 0, z: -40 }, true); v.body.setAngvel({ x: 0, y: 0, z: 0 }, true); v.health = 1000; g.player.health = 100; };
    await run(11, drive);
  }, end: () => { drive = null; g.player.exitCar(); } },
  air: { name: 'city from the air', go: async () => { hour(15); put(300, 60, -HALF); cam(330, 150, 260, -60, 0, -160); await run(5); }, end: () => cam(null) },
};
const names = (OPT.views || 'start,night,downtown,beach,speed,air').split(',').filter((v) => VIEWS[v]);

const out = [], fmt = (n) => (n >= 1e6 ? (n / 1e6).toFixed(2) + 'M' : n >= 1e4 ? Math.round(n / 1e3) + 'k' : n >= 1e3 ? (n / 1e3).toFixed(1) + 'k' : String(Math.round(n)));
const table = (rows) => { const w = rows[0].map((_, i) => Math.max(...rows.map((r) => String(r[i] ?? '').length))); return rows.map((r) => r.map((c, i) => (i ? String(c ?? '').padStart(w[i]) : String(c ?? '').padEnd(w[i]))).join('  ')).join('\n'); };
const summary = [['view', 'calls', 'tris', 'main', 'tris', 'shadow', 'tris', 'casc0', 'casc1', 'casc2', 'casc3', 'post', 'progs', 'geos', 'tex', 'JS ms']];
const result = {};
for (const v of names) {
  const V = VIEWS[v]; await V.go(); if (g.view && g.view.finish) g.view.finish();
  if (OPT.shots) { for (let i = 0; i < 6; i++) { if (drive) drive(); step(1, 1 / 30, true); } await window.__onShot(v); if (V.end) V.end(); continue; }
  if (window.__budgetView) await window.__budgetView(v, V, () => drive && drive());
  for (let i = 0; i < 4; i++) { if (drive) drive(); step(1, 1 / 30, true); } // let new shader variants and buffers settle
  S = fresh(); const N = 8;
  for (let i = 0; i < N; i++) { if (drive) drive(); step(1, 1 / 60, true); }
  const st = S; S = null;
  // JS time of a whole frame (median of 60)
  const ms = []; for (let i = 0; i < (OPT.fast ? 10 : 60); i++) { if (drive) drive(); const t = performance.now(); step(1, 1 / 60, true); ms.push(performance.now() - t); }
  ms.sort((a, b) => a - b);
  const P = (k) => st.pass[k] || [0, 0], sum = (re) => Object.entries(st.pass).filter(([k]) => re.test(k)).reduce((a, [, b]) => [a[0] + b[0], a[1] + b[1]], [0, 0]);
  const all = sum(/./), sh = sum(/^shadow/), c = (a) => (a[0] / N).toFixed(0) + '/' + fmt(a[1] / N);
  summary.push([V.name, (all[0] / N).toFixed(0), fmt(all[1] / N), (P('main')[0] / N).toFixed(0), fmt(P('main')[1] / N), (sh[0] / N).toFixed(0), fmt(sh[1] / N), c(P('shadow 0')), c(P('shadow 1')), c(P('shadow 2')), c(P('shadow 3')), (P('post')[0] / N).toFixed(0), R.info.programs.length, R.info.memory.geometries, R.info.memory.textures, ms[ms.length >> 1].toFixed(1)]);
  const roll = (src) => { const m = {}; for (const [k, [a, b]] of Object.entries(src)) { const [n, p] = k.split('|'); const q = m[n] || (m[n] = { m: [0, 0], s: [0, 0] }); const t = p === 'main' ? q.m : q.s; t[0] += a / N; t[1] += b / N; } return Object.entries(m).sort((a, b) => b[1].m[1] + b[1].s[1] - a[1].m[1] - a[1].s[1]); };
  const rows = [['  ' + V.name, 'main calls', 'tris', 'shadow calls', 'tris']];
  for (const [k, q] of roll(OPT.detail ? st.sub : st.kind).slice(0, OPT.detail ? 60 : 14)) rows.push(['  ' + k, q.m[0].toFixed(0), fmt(q.m[1]), q.s[0].toFixed(0), fmt(q.s[1])]);
  out.push(table(rows));
  result[v] = { calls: all[0] / N, tris: all[1] / N, ms: ms[ms.length >> 1] };
  if (V.end) V.end();
}
window.__budget = result;
R.renderBufferDirect = orig;
return table(summary) + '\n\n' + (OPT.brief ? '' : out.join('\n\n'));
