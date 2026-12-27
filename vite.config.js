import { defineConfig } from 'vite';
import { execSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { webApp } from './web/plugin.js';
import { ANIMS, AVATARS, NEAR_TEX, PROPS, PHONE_CAST, START_SKIES, person } from './src/core/asset-plan.js';

// Small performance patches to third-party code. Each replacement must match exactly once per listed count, so a library
// update that moves the code fails the build loudly instead of silently dropping the patch.
const V = '/src/core/vendor-hooks.js';
const PATCHES = [
  {
    file: /three\/build\/three\.module\.js$/,
    pre: `import { hwSR, hwMiss, hwRel } from '${V}';\nimport { gate as hwG, hwGate, hwHold, hwDue, hwSame } from '/src/core/shader-gate.js';\n`
      + "const hwTexFn = 'uniform float hwMip;\\nvec4 hwTex2D( sampler2D s, vec2 uv ) { return texture( s, uv, hwMip ); }\\nvec4 hwTex2D( sampler2D s, vec2 uv, float b ) { return texture( s, uv, b + hwMip ); }';\n",
    edits: [
      // shaders that are still compiling never hold up a frame (core/shader-gate.js)
      [`const program = setProgram( camera, scene, geometry, material, object );`, `const program = setProgram( camera, scene, geometry, material, object ); if ( program === null ) return;`, 1],
      [`let program = materialProperties.currentProgram;\n\n\t\t\tif ( needsProgramChange === true || needsProgramVariant === true ) {`, `let program = materialProperties.currentProgram; const hwOld = program;\n\t\t\tif ( hwG.slow && hwHold( materialProperties ) ) { materialProperties.__version = - 1; return null; }\n\t\t\tif ( materialProperties.hwNext && hwDue( materialProperties ) ) needsProgramChange = true;\n\n\t\t\tif ( needsProgramChange === true || needsProgramVariant === true ) {`, 1],
      [`let refreshProgram = false;`, `if ( hwG.slow || program.hwDrawn !== 1 ) { program = hwGate( program, hwOld, materialProperties, material, object, scene ); if ( program === null ) return null; }\n\n\t\t\tlet refreshProgram = false;`, 1],
      // four values per vertex colour do not have to mean transparency (Tint in world/geom.js: three bytes and a spare one)
      [`!! geometry.attributes.color && geometry.attributes.color.itemSize === 4,`, `!! geometry.attributes.color && geometry.attributes.color.itemSize === 4 && ! geometry.attributes.color.isTint,`, 1],
      [`!! geometry.attributes.color && geometry.attributes.color.itemSize === 4;`, `!! geometry.attributes.color && geometry.attributes.color.itemSize === 4 && ! geometry.attributes.color.isTint;`, 1],
      // flags without effect no longer make extra variants of the same shader
      [`const parameters = programCache.getParameters( material, lights.state, shadowsArray, scene, object, currentRenderState.state.lightProbeGridArray );`, `const parameters = hwSame( programCache.getParameters( material, lights.state, shadowsArray, scene, object, currentRenderState.state.lightProbeGridArray ), material );`, 1],
      // loading hands vertex data over in small pieces (core/gpu.js)
      [`objects = new WebGLObjects( _gl, geometries, attributes, bindingStates, info );`, `objects = new WebGLObjects( _gl, geometries, attributes, bindingStates, info ); _this.hwObjects = objects; _this.hwAttributes = attributes;`, 1],
      // skinned and instanced meshes keep their own depth-material variant (no shader switching every frame)
      [`( material.map && material.alphaTest > 0 ) ||\n\t\t\t\t( material.alphaToCoverage === true ) ) {`, `( material.map && material.alphaTest > 0 ) ||\n\t\t\t\t( material.alphaToCoverage === true ) || object.isSkinnedMesh || object.isInstancedMesh ) {`, 1],
      // core/view.js marks what is out of sight: hwSkip = leave out the whole subtree (also all bones), hwHide = only the shadow is needed
      [`if ( object.visible === false ) return;\n\n\t\t\tconst visible = object.layers.test( camera.layers );`, `if ( object.visible === false || object.hwSkip === true || object.hwHide === true ) return;\n\n\t\t\tconst visible = object.layers.test( camera.layers );`, 1],
      [`if ( object.visible === false ) return;\n\n\t\tconst visible = object.layers.test( layers );`, `if ( object.visible === false || object.hwSkip === true ) return;\n\n\t\tconst visible = object.layers.test( layers );`, 1],
      // shadow casters smaller than ~1.5 shadow texels are skipped
      [`( object.castShadow || ( object.receiveShadow && type === VSMShadowMap ) ) && ( ! object.frustumCulled`, `( object.castShadow || ( object.receiveShadow && type === VSMShadowMap ) ) && ! ( light.hwTx && ! object.isInstancedMesh && hwSR( object ) < light.hwTx ) && ( ! object.frustumCulled`, 1],
      // a picture that is drawn smaller and enlarged afterwards takes its textures as sharp as a full-size one (gate.mip, set in core/engine.js)
      [`'#define gl_FragDepthEXT gl_FragDepth',\n\t\t\t'#define texture2D texture',`, `'#define gl_FragDepthEXT gl_FragDepth',\n\t\t\t'#define texture2D hwTex2D',`, 1],
      [`\t\t\tgetLuminanceFunction(),\n`, `\t\t\tgetLuminanceFunction(),\n\t\t\thwTexFn,\n`, 1],
      [`p_uniforms.setValue( _gl, 'viewMatrix', camera.matrixWorldInverse );`, `p_uniforms.setValue( _gl, 'viewMatrix', camera.matrixWorldInverse ); p_uniforms.setValue( _gl, 'hwMip', hwG.mip );`, 1],
      // normal maps: blue always follows from red and green, so packed ones (core/squeeze.js) and ordinary ones use the same shader
      [`isPackedRGFormat( material.normalMap.format\t)`, `true`, 1],
      [`p_uniforms.setValue( _gl, 'hwMip', hwG.mip );`, `p_uniforms.setValue( _gl, 'hwMip', hwG.mip ); p_uniforms.setValue( _gl, 'hwPx', hwG.px );`, 1],
      // sun shadows need depth only: no colour is written (cards draw depth alone twice as fast) and the colour picture that has to be there takes a quarter of the memory
      [`_depthMaterial = new MeshDepthMaterial(),`, `_depthMaterial = new MeshDepthMaterial( { colorWrite: false } ),`, 1],
      [`shadow.map = new WebGLRenderTarget( _shadowMapSize.x, _shadowMapSize.y );`, `shadow.map = new WebGLRenderTarget( _shadowMapSize.x, _shadowMapSize.y, { format: RedFormat } );`, 1],
      // phones: free the CPU copy of a texture after upload
      [`if ( source.version !== sourceProperties.__version || forceUpload === true ) {\n\n\t\t\tstate.activeTexture( _gl.TEXTURE0 + slot );\n\n\t\t\tconst isImageBitmap`, `if ( ( source.version !== sourceProperties.__version || forceUpload === true ) && ! ( source.hwR && hwMiss( forceUpload, source ) ) ) {\n\n\t\t\tstate.activeTexture( _gl.TEXTURE0 + slot );\n\n\t\t\tconst isImageBitmap`, 1],
      [`\t\t\tif ( texture.onUpdate ) texture.onUpdate( texture );\n\n\t\t}\n\n\t\ttextureProperties.__version = texture.version;\n\n\t}\n\n\tfunction uploadCubeTexture`, `\t\t\tif ( texture.onUpdate ) texture.onUpdate( texture );\n\t\t\thwRel( texture );\n\n\t\t}\n\n\t\ttextureProperties.__version = texture.version;\n\n\t}\n\n\tfunction uploadCubeTexture`, 1],
    ],
  },
  {
    file: /three\/examples\/jsm\/csm\/CSM\.js$/,
    edits: [
      // far cascades draw the cheap level-of-detail layers
      [`shadowCam.updateProjectionMatrix();`, `shadowCam.updateProjectionMatrix();\n\t\t\tconst hwTexel = squaredBBWidth / light.shadow.mapSize.x; shadowCam.layers.mask = 3 | ( hwTexel <= .3 ? 4 : 0 ) | ( hwTexel <= .6 ? 24 : 32 ) | ( 256 << i );`, 1], // layer 8 + i: casters listed for cascade i only (core/scatter.js)
      [`const texelWidth = ( shadowCam.right - shadowCam.left ) / this.shadowMapSize;`, `const texelWidth = ( shadowCam.right - shadowCam.left ) / light.shadow.mapSize.x;`, 1], // cascades may have different sizes
      [`const texelHeight = ( shadowCam.top - shadowCam.bottom ) / this.shadowMapSize;`, `const texelHeight = ( shadowCam.top - shadowCam.bottom ) / light.shadow.mapSize.x;`, 1],
      [`practicalSplit( this.cascades, camera.near, far, 0.5, this.breaks );`, `practicalSplit( this.cascades, camera.near, far, this.lambda || 0.5, this.breaks );`, 1],
    ],
  },
  {
    file: /rapier3d-compat\/dist\/rapier\.mjs$/,
    // the 3 MB of machine code come as their own .wasm file (core/wasm.js), not as 4 MB of text inside the script
    cut: [/[A-Za-z0-9]+\.toByteArray\("AGFzbQ[A-Za-z0-9+/=]+"\)\.buffer/, 'yield globalThis.__hwWasm()'],
    edits: [[`this.ccdSolver,A,I),this.mapNewSoftBodies()}`, `this.ccdSolver,A,I),(this.softBodies.len()||!((this.hwSn=(this.hwSn|0)+1)&63))&&this.mapNewSoftBodies()}`, 1]], // no soft bodies: resync maps once a second, not every step
  },
  {
    file: /n8ao\/dist\/N8AO\.js$/,
    pre: `import { hwTS } from '${V}';\n`,
    post: 'n8ao',
    edits: [],
  },
];

// N8AO redraws transparent objects twice a frame to keep AO off them. The stock version walks the whole scene six times;
// this one collects the few transparent objects once and draws only those (at half size when AO is half size).
const N8AO_RT = `renderTransparency(renderer) {
        const hwSh = renderer.shadowMap.autoUpdate, hwMw = this.scene.matrixWorldAutoUpdate;
        renderer.shadowMap.autoUpdate = false; this.scene.matrixWorldAutoUpdate = false;
        try { this.hwRT(renderer); } finally { renderer.shadowMap.autoUpdate = hwSh; this.scene.matrixWorldAutoUpdate = hwMw; }
    }
    hwRT(renderer) {
        const S = this.scene, F = this.hwLF || (this.hwLF = []), T = this.hwLT || (this.hwLT = []), G = this.hwLG || (this.hwLG = []), C = this.hwLC || (this.hwLC = []);
        let odd = 0; F.length = T.length = G.length = 0;
        const walk = (o) => {
            if (o.visible === false || o.hwSkip === true || o.hwHide === true || odd) return;
            const m = o.material;
            if (m) {
                const u = o.userData, a = (m.transparent && !m.depthWrite && !u.treatAsOpaque) || !!u.cannotReceiveAO, b = m.transparent && m.depthWrite && !u.treatAsOpaque;
                if (!a && !b) return;
                if (o.children.length) { odd = 1; return; }
                if (a) F.push(o); if (b) T.push(o); return;
            }
            if (o.isLight) G.push(o);
            const c = o.children; for (let i = 0; i < c.length; i++) walk(c[i]);
        };
        walk(S);
        if (odd) return this.hwRT0(renderer);
        let s = this.hwS2; if (!s) { s = this.hwS2 = new $5Whe3$Scene(); s.matrixWorldAutoUpdate = false; s.hwGate = true; this.hwE0 = s.children; }
        s.fog = S.fog; s.environment = S.environment; s.environmentIntensity = S.environmentIntensity;
        if (s.environmentRotation && S.environmentRotation) s.environmentRotation.copy(S.environmentRotation);
        const cc = renderer.getClearColor(this.hwCC || (this.hwCC = new $5Whe3$Color())), ca = renderer.getClearAlpha(), ad = renderer.autoClearDepth, U = this.depthCopyPass.material.uniforms;
        renderer.autoClearDepth = false; renderer.setClearColor(this.hwK0 || (this.hwK0 = new $5Whe3$Color(0, 0, 0)), 0);
        U.depthTexture.value = this.depthTexture; U.reverseDepthBuffer.value = this.configuration.depthBufferType === (0, $05f6997e4b65da14$export$ed4ee5d1e55474a5).Reverse;
        const pass = (target, L, k) => {
            if (!L.length) { if (this[k] === target) return; this[k] = target; renderer.setRenderTarget(target); renderer.clear(true, true, true); return; }
            this[k] = null; renderer.setRenderTarget(target); renderer.clear(true, true, true); this.depthCopyPass.render(renderer);
            C.length = 0; for (let i = 0; i < G.length; i++) C.push(G[i]); for (let i = 0; i < L.length; i++) C.push(L[i]);
            s.children = C; try { renderer.render(s, this.camera); } finally { s.children = this.hwE0; C.length = 0; }
        };
        try { pass(this.transparencyRenderTargetDWFalse, F, 'hwEF'); pass(this.transparencyRenderTargetDWTrue, T, 'hwET'); renderer.setRenderTarget(this.transparencyRenderTargetDWTrue); }
        finally { renderer.setClearColor(cc, ca); renderer.autoClearDepth = ad; F.length = T.length = G.length = 0; }
    }
    hwRT0(renderer) {
        this.hwEF = this.hwET = null;`;

function patchN8AO(code) {
  // only the EffectComposer pass (first class in the file) is used by the game
  const a = code.indexOf('configureTransparencyTarget() {'); const b = code.indexOf('configureTransparencyTarget() {', a + 10);
  const end = b > 0 ? b : code.length; let head = code.slice(0, a), mid = code.slice(a, end), tail = code.slice(end);
  const sub = (from, to, n) => { const k = mid.split(from).length - 1; if (k < n) throw new Error(`n8ao patch: expected ${n}+ of ${from.slice(0, 60)}, found ${k}`); let i = 0; mid = mid.replaceAll(from, (m) => (i++ < n ? to : m)); };
  sub('this.transparencyRenderTargetDWFalse = new $5Whe3$WebGLRenderTarget(this.width, this.height, {', 'this.transparencyRenderTargetDWFalse = new $5Whe3$WebGLRenderTarget(...hwTS(this), {', 1);
  sub('this.transparencyRenderTargetDWTrue = new $5Whe3$WebGLRenderTarget(this.width, this.height, {', 'this.transparencyRenderTargetDWTrue = new $5Whe3$WebGLRenderTarget(...hwTS(this), {', 1);
  sub('this.transparencyRenderTargetDWTrue.depthTexture = new $5Whe3$DepthTexture(this.width, this.height, ', 'this.transparencyRenderTargetDWTrue.depthTexture = new $5Whe3$DepthTexture(...hwTS(this), ', 1);
  sub('this.transparencyRenderTargetDWFalse.setSize(this.width, this.height)', 'this.transparencyRenderTargetDWFalse.setSize(...hwTS(this))', 1);
  sub('this.transparencyRenderTargetDWTrue.setSize(this.width, this.height)', 'this.transparencyRenderTargetDWTrue.setSize(...hwTS(this))', 1);
  sub('renderTransparency(renderer) {', N8AO_RT, 1);
  // the shaded picture goes straight into the next buffer (the stock version paints it into one of its own first and copies it over)
  { const k = mid.indexOf('renderer.setRenderTarget(/* this.renderToScreen'), e = mid.indexOf('this.copyQuad.render(renderer);', k); if (k < 0 || e < 0) throw new Error('n8ao patch: composition not found'); mid = mid.slice(0, k) + 'renderer.setRenderTarget(outputBuffer); this.effectCompositerQuad.render(renderer);' + mid.slice(e + 'this.copyQuad.render(renderer);'.length); }
  if (!/Scene as \$5Whe3\$Scene/.test(head)) head = `import { Scene as $5Whe3$Scene } from 'three';\n` + head;
  return head + mid + tail;
}

const vendorPatches = {
  name: 'heatwave-vendor-patches',
  enforce: 'pre',
  transform(code, id) {
    const p = PATCHES.find((x) => x.file.test(id.split('?')[0])); if (!p) return null;
    for (const [from, to, n] of p.edits) { const k = code.split(from).length - 1; if (k !== n) throw new Error(`vendor patch: ${id} expected ${n}, found ${k}: ${from.slice(0, 80)}`); code = code.replaceAll(from, () => to); }
    if (p.cut) { const n = code.length; code = code.replace(p.cut[0], () => p.cut[1]); if (n - code.length < 3e6) throw new Error('vendor patch: embedded wasm not found in ' + id); }
    if (p.post === 'n8ao') code = patchN8AO(code);
    return { code: (p.pre || '') + code, map: null };
  },
};

// ---------------- asset files ----------------
const ROOT = dirname(fileURLToPath(import.meta.url)), ASSETS = join(ROOT, 'public/assets');
const RAPIER_WASM = 'node_modules/@dimforge/rapier3d-compat/dist/rapier_wasm3d_bg.wasm';

// The list of asset files is read from disk at every build, so it can never be out of date: path -> [bytes, content id, width, height, average colour].
// Models are stored as x.gltf.json and asked for as x.glb. Picture sizes and colours come from manifest.json (tools/make_manifest.mjs).
function scanAssets() {
  let info = {}; try { info = JSON.parse(readFileSync(join(ASSETS, 'manifest.json'), 'utf8')).pictures || {}; } catch { /* a missing manifest only costs the stand-in colours */ }
  const files = {};
  const walk = (d) => { for (const f of readdirSync(d).sort()) { const p = join(d, f); if (statSync(p).isDirectory()) { walk(p); continue; } const key = relative(ASSETS, p).replaceAll('\\', '/'); if (key === 'manifest.json') continue; const b = readFileSync(p); files[key.replace(/\.gltf\.json$/, '.glb')] = [b.length, createHash('sha1').update(b).digest('hex').slice(0, 8), ...(info[key] || [])]; } };
  walk(ASSETS); return files;
}
const served = (p) => p.replace(/\.glb$/, '.gltf.json');

let web = false; // vite build --mode web: the version with its own web address, which can be installed and played offline (web/plugin.js)
const assetFiles = {
  name: 'heatwave-files',
  resolveId(id) { if (id === 'virtual:hw-files' || id === 'virtual:rapier-embedded') return '\0' + id; },
  load(id) {
    if (id === '\0virtual:hw-files') return `export const FILES = ${JSON.stringify(scanAssets())};\nexport const SKY_META = ${readFileSync(join(ASSETS, 'sky/sky_meta.json'), 'utf8')};`;
    if (id === '\0virtual:rapier-embedded') return `export default ${JSON.stringify(readFileSync(join(ROOT, RAPIER_WASM)).toString('base64'))};`;
  },
  configResolved(c) { web = c.mode === 'web'; },
  transformIndexHtml: {
    order: 'post',
    handler(html, ctx) {
      const has = (p) => existsSync(join(ASSETS, served(p))), bundle = ctx.bundle || {}, wasm = Object.keys(bundle).find((f) => f.endsWith('.wasm'));
      const phone = (l) => l.map((p) => [p.replace(/\.(glb|jpg|webp)$/, '.small.$1'), p].find(has)).filter(Boolean).map(served); // the files phones ask for (slim() and firstVersion() in core/assets.js)
      const early = { all: [...(wasm ? [wasm.replace(/^assets\//, '')] : []), ...[ANIMS].filter(has).map(served)], lean: phone([...START_SKIES, ...NEAR_TEX.filter((p) => !/_(nor|arm)\./.test(p)), ...PROPS.filter((p) => !/pistol/.test(p)), ...PHONE_CAST.map(person)]), cover: has('misc/loading.jpg') ? 'misc/loading.jpg' : '', full: [...START_SKIES, ...NEAR_TEX.map((p) => (has(p.replace(/\.webp$/, '.small.webp')) ? p.replace(/\.webp$/, '.small.webp') : p)), ...PROPS].filter(has).map(served), men: Object.fromEntries([['first', served(person(AVATARS[0]))], ...AVATARS.map((n) => [n, served(person(n))])]) }; early.small = Object.fromEntries(Object.entries(early.men).map(([k, p]) => [k, phone([p.replace(/\.gltf\.json$/, '.glb')])[0]]));
      if (web) { const F = scanAssets(); early.ids = Object.fromEntries([...early.all, ...early.lean, ...early.full, early.cover, ...Object.values(early.men), ...Object.values(early.small)].flatMap((p) => { const f = F[p.replace(/\.gltf\.json$/, '.glb')]; return f ? [[p, '?id=' + f[1]]] : []; })); } else early.ids = {};
      // a page that hosts this build and offers it something (core/host.js) has its few lines in page/host.html; the web version needs none
      const extra = join(ROOT, 'page/host.html'); if (!web && existsSync(extra)) html = html.replace('</head>', () => readFileSync(extra, 'utf8') + '</head>');
      const n = html.length; html = html.replace(/\/\*early\*\/[\s\S]*?\/\*early\*\//, () => JSON.stringify(early)); if (n === html.length) throw new Error('index.html: no place for the early downloads');
      // the few kB of styles go into the page itself: one request less, and a style file that hangs cannot hold up the start
      html = html.replace(/\s*<link rel="stylesheet"[^>]*href="\.\/(assets\/[^"]+\.css)"[^>]*>/g, (m, f) => { const css = bundle[f]; if (!css) return m; delete bundle[f]; return '\n<style>' + String(css.source).replace(/url\((["']?)(?:\.\/)?([^)"']+\.woff2)\1\)/g, 'url(./assets/$2)') + '</style>'; });
      return html.replace(/<script type="module"/, '<script type="module" onerror="__load.broken()"');
    },
  },
  // every browser that can run the game reads .woff2, so the older font files stay out
  transform(code, id) { if (/@fontsource\/.*\.css$/.test(id)) return { code: code.replace(/,\s*url\([^)]*\.woff\)\s*format\(['"]woff['"]\)/g, ''), map: null }; },
};

// Separate files for libraries, game and features: they download side by side, and an update of the game leaves the library files in the browser's store.
const groups = [
  { name: 'three', test: /node_modules[\\/]three[\\/]/, priority: 40 },
  { name: 'post', test: /node_modules[\\/](postprocessing|n8ao)[\\/]/, priority: 40 },
  { name: 'physics', test: /rapier3d-compat[\\/]dist[\\/]rapier\.mjs/, priority: 40 },
  { name: 'features', test: /[\\/]src[\\/]features[\\/]/, priority: 20 },
  { name: 'game', test: /[\\/]src[\\/](core|world|entities|game)[\\/]|virtual:hw-files/, priority: 30 },
];

// which version this is, for the diary of starts (src/core/diary.js)
const version = () => { try { return execSync('git rev-parse --short HEAD', { cwd: ROOT, stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim(); } catch { return ''; } };

export default defineConfig(({ mode }) => ({
  base: './',
  define: { __HW_BUILD__: JSON.stringify(version()) },
  plugins: [vendorPatches, { ...assetFiles, enforce: 'pre' }, ...(mode === 'web' ? [webApp(scanAssets)] : [])],
  build: { outDir: mode === 'web' ? 'dist-web' : 'dist', assetsInlineLimit: 0, chunkSizeWarningLimit: 9000, target: 'es2022', sourcemap: false, modulePreload: { polyfill: false }, rolldownOptions: { output: { codeSplitting: { groups } } } },
  server: { host: true },
}));
