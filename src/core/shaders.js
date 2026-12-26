// Shader compiling without freezing the page. A street view needs ~90 programs. Compiling them inside the first drawn frame blocks the browser
// for as long as the graphics driver needs (minutes on some Macs), so the page looked dead at the end of loading. Now: "dry" frames start every
// program the first pictures need (nothing is drawn), the driver works in the background while textures and models are handed over in small
// pieces, then each program is drawn once, a few per frame, and only then comes the first real picture. See core/shader-gate.js.
import { gate, setGate, gateFrame } from './shader-gate.js';
import { caughtUp, texturesOf, uploadMeshes, uploadTextures } from './gpu.js';
import { nap, pause, tick, tidySoon, tidyUp } from './boot.js';

const PATIENCE = 45000; // ms for the driver; after that the game starts with what is ready, the rest appears when it is done

// one mesh per distinct (material, kind of mesh): that is what decides the shader variant
function collect(scene) {
  const seen = new Set(), list = [];
  scene.traverse((o) => {
    const m = o.material; if (!m) return;
    const key = (o.isSkinnedMesh ? 1 : 0) + (o.isInstancedMesh ? 2 : 0) + (o.receiveShadow ? 4 : 0) + '|' + [].concat(m).map((x) => x.uuid).join();
    if (!seen.has(key)) { seen.add(key); list.push(o); }
  });
  return list;
}
// starts the programs of a few objects as the main picture will need them (same lights, same target); returns their materials
function start(engine, objects) {
  const R = engine.renderer, target = R.getRenderTarget(), group = { traverse: (f) => objects.forEach(f), traverseVisible() {} };
  try { R.setRenderTarget((engine.composer && engine.composer.inputBuffer) || target); return R.compile(group, engine.camera, engine.scene); } catch (x) { console.warn('[game] shader start', x); return new Set(); } finally { R.setRenderTarget(target); }
}
const meshesIn = (scene) => { const a = []; scene.traverseVisible((o) => { if (o.isMesh || o.isPoints || o.isLine) a.push(o); }); return a; };

// Programs the driver did not accept, with its reason. While drawing nobody asks for that (it would make the browser wait), so phones look here once before the first picture.
export function refused(R) {
  const gl = R.getContext(), out = []; for (const p of R.info.programs || []) { try { if (p.program && (!p.isReady || p.isReady()) && gl.getProgramParameter(p.program, gl.LINK_STATUS) === false) out.push((p.name || 'shader') + ': ' + String(gl.getProgramInfoLog(p.program) || '').replace(/\s+/g, ' ').slice(0, 90)); } catch { /* the driver has gone */ } } return gl.isContextLost() ? [] : out;
}

export function prepareRenderer(engine) {
  engine.renderer.debug.checkShaderErrors = false; // reading the compile log forces the browser to wait for the driver
  engine.scene.hwGate = true; const before = engine.scene.onBeforeRender; engine.scene.onBeforeRender = function (...a) { gateFrame(); before.apply(this, a); };
}

// Behind the loading screen, before the first picture. `views`: functions that point the camera somewhere the player will look first.
export async function warmUpShaders(game, boot, views) {
  const eng = game.engine, R = eng.renderer, t0 = performance.now(), textures = new Set(), log = { programs: 0, slow: 0 };
  const lost = () => R.getContext().isContextLost() || eng.lost;
  const progress = () => { let n = 0; for (const p of gate.started) if (p.isReady()) n++; return [n, gate.started.size || 1]; };
  boot.say('Preparing the graphics…'); gate.started.clear(); gate.seen.clear();
  try {
    // vertex data first: a dry frame would otherwise send all of it at once
    boot.mark('vertex data'); for (const view of views) { view(); await pause(); } await uploadMeshes(R, meshesIn(eng.scene), { on: (k, n) => boot.part('textures', (0.4 * k) / n) }); await tidyUp();
    boot.mark('start shaders'); setGate('dry');
    for (const [i, view] of views.entries()) {
      eng.tryVariant(i); view(); do { gate.until = performance.now() + 14; eng.render(0); await pause(); } while (gate.held && !lost()); tidySoon();
    }
    setGate('off'); for (const m of gate.seen) texturesOf(m, R, textures);
    boot.part('shaders', 0.15); log.programs = gate.started.size;
    // textures go over while the driver compiles
    boot.mark('textures');
    await uploadTextures(R, textures, { stop: lost, on: (k, n) => { boot.part('textures', 0.4 + (0.6 * k) / n); const [a, b] = progress(); boot.part('shaders', 0.15 + (0.55 * a) / b); } });
    boot.mark('wait for the driver');
    for (let quiet = performance.now(), best = 0; ;) {
      const [a, b] = progress(), ms = performance.now() - t0; if (a > best) { best = a; quiet = performance.now(); }
      if (a === b || lost()) break;
      if (ms > PATIENCE || performance.now() - quiet > 20000) { log.slow = b - a; console.warn('[game] ' + (b - a) + ' of ' + b + ' shaders are not ready yet, starting without them'); break; }
      boot.part('shaders', 0.15 + (0.55 * a) / b); boot.say(`Preparing the graphics… ${a} of ${b}` + (ms > 6000 ? ' (slow only the first time)' : '')); await nap(80);
    }
    boot.mark('shader inputs');
    // ask for each program's inputs now, one by one, while the card is idle; at the first draw every question would wait for all draws before it
    for (const p of gate.started) if (p.isReady() && !lost()) { p.getUniforms(); p.getAttributes(); await tick(12); }
    boot.mark('first draws'); boot.say('Drawing the first picture…');
    // drivers finish a program at its first draw: a few per frame, each only once, at the smallest picture size
    setGate('once'); const all = gate.started.size; let few = 6; eng.composer.setSize(64, 36);
    try {
      for (let i = 0, stale = 0; i < 60 && stale < 2 && !lost(); i++) {
        let n = 0; for (const p of gate.started) if (p.hwDrawn === 1) n++;
        gate.perFrame = few; const t = performance.now(); eng.tryVariant(i); views[i % views.length](); eng.render(0); await caughtUp(R, 4000);
        const ms = performance.now() - t; few = ms > 250 ? Math.max(2, few >> 1) : ms < 60 ? Math.min(16, few + 2) : few;
        tidySoon(); let m = 0; for (const p of gate.started) if (p.hwDrawn === 1) m++; stale = m > n ? 0 : stale + 1; boot.part('shaders', 0.7 + (0.3 * m) / all);
      }
    } finally { eng.endVariants(); eng.resize(true); }
  } catch (x) { console.warn('[game] shader warm-up skipped', x); }
  finally { await tidyUp(); boot.mark(null); gate.started.clear(); gate.seen.clear(); gate.perFrame = 2; setGate('live'); views[0](); }
  return log;
}

// after the start: compile what the first pictures did not need, a little per call. Returns true when nothing is left.
export class RestOfShaders {
  constructor(engine) { this.engine = engine; this.list = null; }
  step(ms = 3) {
    this.list ||= collect(this.engine.scene).filter((o) => [].concat(o.material).some((m) => this.engine.renderer.properties.get(m).currentProgram === undefined));
    const t = performance.now(); while (this.list.length && performance.now() - t < ms) start(this.engine, this.list.splice(-1)); return !this.list.length;
  }
}
