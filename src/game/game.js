import * as THREE from 'three';
import { refused, RestOfShaders, prepareRenderer, restOfMeshes, warmUpShaders } from '../core/shaders.js';
import { gate, setGate } from '../core/shader-gate.js';
import { caughtUp, nextFrame, uploadTextures } from '../core/gpu.js';
import { Boot, driverStopped, limit, loadingScreen, nap, pause, tick, tidySoon, tidyUp } from '../core/boot.js';
import { Held, Stream } from '../core/stream.js';
import { physicsCode } from '../core/wasm.js';
import { ANIMS, MORE_ANIMS, AVATARS, FIRST_CAST, NEAR_TEX, PHONE_CAST, PROPS, START_SKIES, person } from '../core/asset-plan.js';
import { View } from '../core/view.js';
import { Engine } from '../core/engine.js';
import { assets, RANK } from '../core/assets.js';
import { Input } from '../core/input.js';
import { Sky } from '../world/sky.js';
import { Physics, GROUPS } from '../world/physics.js';
import { World } from '../world/world.js';
import { dropBlocks } from '../world/geom.js';
import { districtOf, westPlace } from '../world/citygen.js';
import { joinIsle } from '../world/isle.js';
import { CharacterLib } from '../entities/characters.js';
import { Vehicles, VEHICLE_NAMES } from '../entities/vehicles.js';
import { CAR_TYPES } from '../entities/carmodels.js';
import { Player } from './player.js';
import { GameCamera } from './camera.js';
import { HUD } from './hud.js';
import { AudioSys } from './audio.js';
import { Traffic } from './traffic.js';
import { Peds } from './peds.js';
import { Police } from './police.js';
import { Weapons } from './weapons.js';
import { FX } from './fx.js';
import { Missions } from './missions.js';
import { Touch } from './touch.js';
import { clamp, damp } from '../core/utils.js';
import { HWX } from '../core/hooks.js';
import { SaveGame } from './savegame.js';
import { hwBC, hwBoot0, hwSafeQ, hwProbe } from '../core/device.js';
import { AutoTune } from '../core/autotune.js';
import { Squeezer } from '../core/squeeze.js';
import { hwLean, hwPh, hwRich } from '../core/vendor-hooks.js';
import { diary } from '../core/diary.js';
import { smooth } from '../core/utils.js';

export const DISTRICT_NAMES = {
  deco: 'Solana Drive',
  collins: 'Coral Strip',
  downtown: 'Downtown',
  midtown: 'Midtown',
  residential: 'Palm Grove',
  park: 'Heron Park',
  havana: 'Barrio Sol',
  beach: 'Ocean Beach',
  terminal: 'Isla Brava',
  speedway: 'Solana Speedway',
  funland: 'Funland',
  fort: 'Fort Brava',
};
const DEFAULTS = {
  quality: null,
  sharp: 'auto', // 'full': every pixel of the screen, whatever it costs (core/quality.js)
  sens: 1,
  invertY: false,
  master: 0.8,
  music: 0.6,
  sfx: 0.9,
  fov: 58,
  timeScale: 1,
  avatar: 'Male_Adult_04',
  showFps: false,
  camShake: 1,
};
const $ = (id) => document.getElementById(id);
const about = (R) => { try { const gl = R.getContext(), e = gl.getExtension('WEBGL_debug_renderer_info'); return [e ? gl.getParameter(e.UNMASKED_RENDERER_WEBGL) : '', gl.getParameter(gl.MAX_TEXTURE_IMAGE_UNITS), gl.getParameter(gl.MAX_VERTEX_UNIFORM_VECTORS), gl.getParameter(gl.MAX_VARYING_VECTORS), ['astc', 'etc', 's3tc'].filter((k) => gl.getExtension('WEBGL_compressed_texture_' + k)).join()].join(' | '); } catch { return ''; } };

const FIRST_CARS = ['sedan', 'hatch', 'suv', 'taxi']; // the kinds a phone builds before the first picture, the others follow behind the title screen

export class Game {
  constructor() {
    HWX.g = this;
    this.params = new URLSearchParams(location.search);
    this.state = 'loading';
    this.paused = false;
    this.timeScale = 1;
    this.slowmo = 1;
    this.cheats = {
      god: this.params.has('god'),
    };
    this.save = this.loadSave();
    this.settings = {
      ...DEFAULTS,
      ...(this.save.settings || {}),
    };
    this.money = this.save.money ?? 500;
    this.fpsT = 0;
    this.fpsN = 0;
    this.fps = 60;
  }

  // the stored game is read at once (settings and clothes are needed for starting up); game/savegame.js does all the rest
  loadSave() {
    this.saves = new SaveGame(this, DISTRICT_NAMES);
    return this.saves.first();
  }
  persist() { this.saves.request(); } // "something changed": saved within a moment

  // which kind of picture to load on this computer: 'low' has its own light shaders, for all others the tuner finds the right place while playing
  autoQuality(gl) {
    if (hwLean()) return this.tune.first('phone', 8, 8) !== 'low' && hwRich() ? 'high' : 'low'; // the fine picture for phones with enough memory, unless this one was too slow for it last time
    try {
      const own = gl || document.createElement('canvas').getContext('webgl2', { powerPreference: 'high-performance' }), ext = own && own.getExtension('WEBGL_debug_renderer_info');
      this.gpu = ext ? own.getParameter(ext.UNMASKED_RENDERER_WEBGL) : ''; const lose = !gl && own && own.getExtension('WEBGL_lose_context'); if (lose) lose.loseContext();
    } catch { this.gpu = ''; }
    return this.tune.first(this.gpu, navigator.hardwareConcurrency || 4, navigator.deviceMemory || 8);
  }

  // ------------------------------ starting up ------------------------------
  // Named steps, in the order they run. Downloads (core/assets.js) run beside all of this in order of importance; a step waits only for what it
  // needs itself. Long jobs pause every ~20 ms (core/boot.js), every wait has a time limit, and every step has something to fall back on.
  async boot() {
    const B = (this.booting = new Boot()), P = this.params, status = t => B.say(t);
    const quick = P.has('quick'), nodraw = P.has('nodraw'); // picture tests: everything loaded, nothing drawn before the test asks · logic tests: never draw
    this.noDraw = quick || nodraw;
    const engine = await B.step('graphics', () => this.openGraphics());
    assets.patient = !quick; assets.renderer = nodraw ? null : engine.renderer; setGate(quick ? 'off' : 'dry'); // "dry": nothing is drawn until the shaders are ready
    const need = this.startDownloads(B); physicsCode(); await hwProbe(); // (can this browser unpack pictures smaller right away? Phones need to know before the first one)

    // the sky brings the sun and its shadows, which every material needs: set up at once, its pictures follow
    const sky = (this.sky = new Sky(engine, assets));
    sky.hour = P.get('hour') ? parseFloat(P.get('hour')) : 8.4;
    sky.timeScale = (1 / 60) * (+this.settings.timeScale >= 0 ? +this.settings.timeScale : 1);
    const skyReady = B.step('sky', () => sky.init()); skyReady.catch(() => {});
    const physics = (this.physics = new Physics());
    physics.ready = B.step('physics', () => physics.init()); physics.ready.catch(() => {});
    const world = (this.world = new World(engine, assets, sky, physics));
    await B.step('city', () => world.build(t => { status(t); tidySoon(); B.part('city', (this.cityStep = (this.cityStep || 0) + 1) / 7); }));
    sky.onCSM = () => world.resetupAll(); this.city = world.city; await tidyUp();

    await B.step('people', () => B.waitFor(this.loadPeople(status)));
    await B.step('cars', () => this.buildCars(status));
    await B.step('player', () => this.placePlayer());
    this.addScreens(engine);
    this.exposeForTests();
    await B.step('features', () => this.startFeatures(status)); dropBlocks(); await tidyUp();
    await B.step('view', async () => { const view = new View(this); await view.build(); this.view = view; }, () => {}); // what is drawn each frame: culling, LOD, instancing (without it everything is still drawn, only slower)
    await B.waitFor(skyReady);
    await B.step('download', () => B.waitFor(quick ? assets.settled(60000) : assets.settled(Math.max(8000, 45000 - performance.now()))), () => {});
    clearInterval(need.timer);
    await B.step('picture', () => this.firstPicture(B, quick, nodraw));

    hwBC('ready'); this.startTook = Math.round(performance.now() / 1000); this.state = 'title'; window.__ready = true; loadingScreen().done(); engine.onLost = this.onDriverLost;
    const rest = this.loadTheRest();
    if (quick) { rest.hurry = true; await rest.run(); } else rest.run();
    if (this.lightNote) setTimeout(() => this.hud.notify(this.lightNote), 1500);
    if (P.has('autostart') || loadingScreen().wanted) this.start(); else this.hud.showTitle(); // (wanted: PLAY was tapped on the loading screen)
    if (!P.has('manual')) this.startLoop();
  }

  openGraphics() {
    hwBoot0(); const S = loadingScreen(), asked = this.params.get('q'), unfinished = (() => { try { return localStorage.getItem('hwBoot'); } catch { return null; } })();
    const kinds = ['low', 'medium', 'high', 'ultra']; this.tune = new AutoTune(this);
    if (window.__hwFresh && hwLean()) this.settings.quality = 'auto'; // the first start of this version on a phone: an old "Low" (older versions wrote it there themselves after a broken start) no longer holds
    const safe = hwSafeQ(this, kinds.includes(asked) ? asked : null), chosen = kinds.includes(this.settings.quality) ? this.settings.quality : null; let q = safe || chosen || this.autoQuality(), engine; this.tuneMode = safe || chosen || 'auto'; this.wish = chosen || 'auto'; // 'auto': the tuner may turn everything, else only the size of the picture
    diary.begin({ v: __HW_BUILD__, web: !!window.__hwWeb, ua: navigator.userAgent.slice(0, 180), size: innerWidth + 'x' + innerHeight + '@' + (window.devicePixelRatio || 1), kind: this.hwSafe ? 'safe' : hwRich() ? 'fine' : hwPh() ? 'plain' : 'computer' });
    if (window.__hwWhy === 'lost' && hwLean() && !this.hwSafe) this.lightNote = 'Light picture this time, because the last start with the best one broke off. Menu, Settings, Picture brings it back.';
    if (window.__hwLighter && !this.hwSafe) { this.hwSafe = window.__hwSafe = 1; q = asked || 'low'; this.tuneMode = q; } // asked for lighter graphics, but storage is blocked
    if (this.hwSafe || this.hwSoft) {
      this.lightNote = 'Lighter graphics are on for this start. You can change them in Settings.';
      S.note(unfinished ? 'The last start did not finish, so this one uses lighter graphics.' : 'Starting with lighter graphics.');
    }
    try { engine = this.engine = new Engine($('gl'), q); }
    catch (x) { throw new Error('WebGL could not start: ' + ((x && x.message) || x)); }
    engine.onLost = () => S.driverReset(); prepareRenderer(engine); diary.set('gl', about(engine.renderer));
    this.input = new Input($('gl')); this.input.sens = this.settings.sens; this.input.invertY = this.settings.invertY;
    assets.maxAniso = Math.min(hwLean() ? 8 : 16, engine.maxAniso);
    assets.lean = engine.qualityName === 'low' || hwPh();
    assets.cap = +this.params.get('cap') || (engine.qualityName === 'low' ? 1024 : 0);
    if (!this.tune.guess) this.autoQuality(engine.renderer.getContext()); this.tune.start(this.tuneMode, this.params.has('manual')); // the first guess is in place before the first picture
    this.assets = assets; if (hwLean() && !this.noDraw) { const S = new Squeezer(engine.renderer); if (S.astc) { assets.tight = S; engine.renderer.hwTight = (t) => assets.squeeze(t); } }
    return engine;
  }

  // everything the first picture needs, most important first; the bar shows the real number of bytes
  startDownloads(B) {
    const phone = hwPh(), me = AVATARS.includes(this.settings.avatar) ? this.settings.avatar : AVATARS[0];
    const files = phone ? assets.mine([ANIMS, person(me), ...START_SKIES, ...NEAR_TEX, ...PROPS.filter((p) => !/pistol/.test(p)), ...PHONE_CAST.map(person)]) : [ANIMS, person(me), ...START_SKIES, ...PROPS, ...NEAR_TEX.map(p => assets.firstVersion(p)), ...FIRST_CAST.map(person)];
    assets.want(files, RANK.FIRST); B.files = files;
    const mb = n => (n / 1048576).toFixed(1), show = () => {
      const [got, all] = assets.progress(files); B.part('download', got / all);
      if (assets.waitingForNet) B.say(navigator.onLine === false ? 'No internet connection. The game goes on when it is back.' : 'The connection is very slow. Still trying…', 'network');
      else if (B.waits > 0 && got < all * 0.995) B.say(`Downloading Port Solana… ${mb(got)} of ${mb(all)} MB`, 'download');
    };
    return { files, timer: setInterval(show, 250) };
  }

  async loadPeople(status) {
    status('Waking up the locals…'); const me = this.settings.avatar; assets.playAs(person(AVATARS.includes(me) ? me : AVATARS[0]));
    this.lib = new CharacterLib(assets, this.world); this.firstCast = FIRST_CAST; this.lib.hold = new Held([me, ...FIRST_CAST, ...AVATARS]);
    await this.lib.init();
    // a player model that will not load must not stop the game: try the next one
    for (const n of new Set([me, ...AVATARS, ...FIRST_CAST])) { try { await this.lib.template(n); this.startAs = n; break; } catch (x) { console.warn('[game] ' + x.message); } }
    if (!this.startAs) throw new Error('Could not download the people of Port Solana');
  }

  async buildCars(status) {
    status('Parking the cars…');
    this.vehicles = new Vehicles(this); await this.vehicles.init();
    this.fx = new FX(this); this.fx.init();
    this.audio = new AudioSys(this);
    this.cam = new GameCamera(this); this.cam.baseFov = this.settings.fov;
    this.weapons = new Weapons(this); await this.weapons.init();
    joinIsle(this.city); this.traffic = new Traffic(this); this.traffic.init(); if (hwLean() && !this.noDraw) this.traffic.few = FIRST_CARS;
    // every kind of car is modelled once, then only copied: one kind per slice
    const all = Object.keys(CAR_TYPES), kinds = hwLean() && !this.noDraw ? FIRST_CARS : all; for (const [i, k] of kinds.entries()) { await tick(0); tidySoon(); try { this.vehicles.makeModel(k, 0); } catch (x) { console.warn('[game] car', k, x); } this.booting.part('cars', (i + 1) / kinds.length); }
  }

  async placePlayer() {
    this.peds = new Peds(this); this.lib.hold.first.add(this.startAs);
    const q = this.engine.q, first = q.hwPh ? 0 : 1; if (!first) for (const n of PHONE_CAST) this.lib.hold.first.add(n);
    await this.peds.init();
    if (!this.peds.civM.length) this.peds.civM = [this.startAs]; if (!this.peds.civF.length) this.peds.civF = [this.startAs];
    this.police = new Police(this); this.police.init();
    this.player = new Player(this); this.startPos = new THREE.Vector3(405.5, 0.17, 26);
    await this.player.init(this.startAs, this.startPos, -Math.PI / 2);
    this.player.money = this.money; this.cam.yaw = -Math.PI / 2 + 0.35; this.cam.pitch = 0.12;
    this.missions = new Missions(this); await this.missions.init(this.save.done || []);
  }

  addScreens(engine) {
    const canvas = $('gl');
    this.hud = new HUD(this); this.hud.init(); this.touch = new Touch(this); this.touch.init();
    this.hospitals = this.pickSpots(['collins', 'havana', 'residential', 'midtown']);
    this.stations = this.pickSpots(['downtown', 'deco', 'havana']);
    this.onDriverLost = () => { diary.fault('the graphics driver stopped'); this.persist(); driverStopped(); };
    engine.onResize = () => { if (this.hud) this.hud.resize(); if (this.sky.csm) this.sky.csm.updateFrustums(); this.tune.resized(); };
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        this.persist();
        if (this.state === 'play' && !this.paused) {
          this.pause(true);
        }
      }
    });
    this.input.onLock = locked => {
      if (!(locked || this.state !== 'play' || this.touch.enabled || this.hud.mapOpen)) {
        this.pause(true);
      }
    };
    canvas.addEventListener('click', () => {
      if (this.state === 'play' && !this.paused && !this.hud.mapOpen && !this.touch.enabled && !this.input.locked) {
        this.input.lock();
      }
    });
  }

  exposeForTests() {
    window.__game = this;
    window.__step = (n2 = 1, dt = 1 / 30, skipRender = false) => {
      this.skipRender = skipRender;
      for (let i = 0; i < n2; i++) {
        this.frame(dt);
      }
      this.skipRender = false;
    };
    window.__key = (k, down = true) => {
      if (down) {
        this.input.keys.add(k);
        this.input.pressed.add(k);
      } else {
        this.input.keys.delete(k);
      }
    };
    window.__mouse = (btn, down = true) => {
      if (btn === 0) {
        this.input.mouse.left = down;
        if (down) {
          this.input.mouse.leftPressed = true;
        }
      } else {
        this.input.mouse.right = down;
        if (down) {
          this.input.mouse.rightPressed = true;
        }
      }
    };
  }

  async startFeatures(status) {
    status('Filling the streets…'); const at = this.player.renderPos, T = this.traffic, all = T.hwTN;
    // a few cars per slice instead of all at once
    for (let n = 4, want = all.call(T); n < want + 4; n += 4) { await tick(0); T.hwTN = () => Math.min(n, want); T.populate(at, true); } delete T.hwTN; T.few = null;
    for (let i = 0; i < 3; i++) { await tick(0); this.peds.populate(at, true); }
    // features register their start in HWX.boot; one that returns a generator or a promise is waited for
    for (const [i, f] of HWX.boot.entries()) {
      await tick(0); tidySoon(); const t = performance.now();
      try { const r = f(this); if (r && typeof r.next === 'function') while (!r.next().done) await tick(); else if (r && typeof r.then === 'function') await limit(r, 20000, 'a feature'); } catch (x) { console.error(x); }
      (this.booting.hooks ||= []).push([i, Math.round(performance.now() - t), Math.round(t)]); this.booting.part('features', (i + 1) / HWX.boot.length);
    }
  }

  // shaders, textures and models go to the graphics card in small pieces, then the first real picture is drawn
  async firstPicture(B, quick, nodraw) {
    const { engine, sky, world } = this, c = engine.camera, S = this.startPos;
    const show = () => { world.update(1 / 30, c.position); if (this.view) this.view.update(0); sky.update(1 / 30); sky.frame(c); };
    const look = (x, y, z, tx, ty, tz) => () => { c.position.set(x, y, z); c.lookAt(tx, ty, tz); c.updateMatrixWorld(); show(); };
    const title = () => { this.titleT = 0; this.titleCam(0); show(); };
    // the title view, then the first steps: over the player's shoulder and to the other sides
    const views = [title, look(S.x + 4, 2.2, S.z, S.x - 20, 1.5, S.z), look(S.x, 2.2, S.z + 4, S.x, 1.5, S.z - 20), look(S.x, 2.2, S.z - 4, S.x, 1.5, S.z + 20), look(S.x - 4, 2.2, S.z, S.x + 20, 1.5, S.z)];
    title(); if (nodraw) return;
    if (quick) { sky.update(0, true); return void (this.noDraw = false); }
    B.mark('sky light'); await this.readySkyLight(); B.mark(null); const log = await warmUpShaders(this, B, views, hwLean()); B.shaders = log; hwBC('shaders ' + log.programs);
    const bad = hwLean() ? refused(engine.renderer) : []; if (bad.length) diary.fault(bad.length + ' shaders refused, ' + bad[0]);
    B.mark('first frames'); for (let i = 0; i < 2; i++) { this.frame(1 / 30, true); if (i && hwRich() && (bad.length || !this.pictureThere())) { diary.fault('the fine picture came out wrong'); try { localStorage.setItem('hwRich', 'no:3:0:' + (Date.now() + 6048e5)); } catch { /* */ } window.__hwRich = false; loadingScreen().restart(false, 'plain'); await nap(9000); } await caughtUp(engine.renderer, 4000); await pause(); } B.mark(null);
  }
  // Phones cannot be tried out here one by one. So before the fine picture is shown for the first time: is there anything to see at all? The town lies in the morning sun, so it must be bright and
  // not all the same. If not, the plain picture (other shaders, fewer buffers) takes over.
  pictureThere() {
    try {
      const R = this.engine.renderer, gl = R.getContext(), w = gl.drawingBufferWidth, h = gl.drawingBufferHeight, p = new Uint8Array(4), L = []; R.setRenderTarget(null);
      for (let j = 0; j < 5; j++) for (let i = 0; i < 7; i++) { gl.readPixels(Math.floor((w * (i + 0.5)) / 7), Math.floor((h * (j + 0.5)) / 5), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, p); L.push(p[0] * 0.3 + p[1] * 0.6 + p[2] * 0.1); }
      const mean = L.reduce((a, b) => a + b, 0) / L.length, dark = L.filter((v) => v < 3).length; diary.set('look', [Math.round(Math.min(...L)), Math.round(mean), Math.round(Math.max(...L))]); return mean > 14 && Math.max(...L) - Math.min(...L) > 10 && dark < L.length * 0.6;
    } catch { return true; }
  }

  // the light from the sky is itself drawn by three small shaders: start them, let the driver finish, then draw
  async readySkyLight() {
    const { sky, engine } = this; await Promise.all(assets.uploads.splice(0));
    for (const u of ['tA', 'tB']) { const t = sky.uniforms[u].value; if (t && t.image) { await uploadTextures(engine.renderer, [t]); await caughtUp(engine.renderer); } } // 33 MB each: one at a time
    sky.update(0, true); const end = performance.now() + 8000, waiting = [...gate.started];
    while (performance.now() < end && waiting.some(p => !p.isReady())) await nap(30);
    setGate('off'); sky.update(0, true); await caughtUp(engine.renderer);
  }

  // what the first picture did not need, in the order it is likely to be missed
  loadTheRest() {
    const S = new Stream(this), breath = (ms) => (this.state === 'play' && !this.paused && !S.hurry ? nap(ms) : nextFrame()), { lib, peds, vehicles, engine } = this, phone = hwPh(), held = lib.hold, file = (n) => assets.mine([person(n)])[0]; lib.hold = null; assets.goLive(); if (this.noDraw) assets.renderer = null;
    const people = n => S.add(n, async () => { try { await lib.template(n); } finally { const w = held.asked.get(n); if (w) w.go(); } peds.join(n); }, [file(n)]);
    if (phone && !this.noDraw) { // the start was a quick one: now what lies behind the camera
      const rest = new RestOfShaders(engine); S.add('the rest of the city', () => restOfMeshes(engine)); S.add('shaders for the rest of the city', async () => { while (!rest.step(1)) await breath(200); }); // (every shader holds up the graphics for a moment: while playing not more than five a second)
    }
    if (this.weapons.late) S.add('pistol', () => this.weapons.late(), assets.mine(['props/service_pistol.glb']));
    if (phone) S.add('more kinds of cars', async () => { for (const k of Object.keys(CAR_TYPES)) { await breath(300); try { vehicles.makeModel(k, 0); } catch (x) { console.warn('[game] car', k, x); } } });
    S.add('gestures', () => lib.init(MORE_ANIMS), [MORE_ANIMS]);
    for (const n of peds.late) people(n);
    S.add('more people on the streets', async () => { for (let i = 0; i < 6 && this.state === 'title'; i++) { peds.populate(this.player.renderPos, true); await nextFrame(); } });
    for (const [n, w] of held.asked) if (!peds.late.includes(n)) S.add(n, () => lib.template(n).then(w.go, w.go), [file(n)]); // the police, asked for while loading
    if (!phone) {
      const other = AVATARS.find(n => n !== this.startAs), rest = new RestOfShaders(engine);
      S.add(other, () => lib.template(other), [person(other)]);
      S.add('hero car', () => vehicles.init(), ['cars/concept.glb']);
      if (!this.noDraw) S.add('shaders for the rest of the city', async () => { while (!rest.step()) await nextFrame(); });
    }
    if (!phone && !this.noDraw && (!this.params.has('manual') || this.params.has('pack'))) assets.startPacking(new Squeezer(engine.renderer), px => (this.state === 'play' && !this.paused ? 160 : 12) * (px > 3e6 ? 3 : 1)); // (tests skip it: a processor needs seconds for what a card does in a blink)
    if (assets.tight && !this.params.has('manual')) assets.startPacking(assets.tight, () => (this.state === 'play' && !this.paused ? 400 : 80)); // people and things that come into the picture later
    S.add('files for next time', () => assets.keepForNextTime());
    return S;
  }

  // every few seconds into the diary: how it runs right now
  note() {
    const T = this.tune && this.tune.tuner, k = T && T.knobs, I = this.engine.renderer.info, p = this.player && this.player.renderPos; if (!k) return;
    if (this.state === 'play' && !this.paused) { const s = this.tune.tuner.say(); (this.trail ||= []).push([Math.round(performance.now() / 1000), Math.round(this.fps), s.percent, s.fps, I.render.calls, Math.round(I.render.triangles / 1000)]); if (this.trail.length > 60) this.trail.splice(1, 1 + (this.trail.length % 2)); diary.set('trail', this.trail); } // seconds, pictures a second, size of the picture, wanted rhythm, draws, thousand triangles
    diary.set('now', { at: Math.round(performance.now() / 1000), state: this.state, play: Math.round((this.saves && this.saves.play) || 0), fps: Math.round(this.fps), g: +T.speed.g.toFixed(2), c: +T.speed.c.toFixed(2), sure: T.sure, div: T.div, pr: +k.pr.toFixed(2), ao: k.ao, sh: k.shadow, bl: k.bloom, dd: +k.drawDist.toFixed(2), n: [k.peds, k.traffic], tex: I.memory.textures, geo: I.memory.geometries, calls: I.render.calls, tune: this.tune.report(), where: p ? [Math.round(p.x), Math.round(p.z)] : 0 });
  }

  startLoop() {
      if (!this.params.has('manual') || this.params.has('diary')) setInterval(() => { if (!document.hidden) this.note(); }, 5000);
      this.engine.live = true; // from now on a new size of the picture waits for the next draw (core/engine.js)
      let last = performance.now(),
        loop = t => {
          requestAnimationFrame(loop);
          if (!this.tune.due(t)) return; // a steady rhythm: every picture of the screen, or every second one… (core/tuner.js)
          let dt = Math.min(0.05, Math.max(0.001, (t - last) / 1e3));
          last = t;
          try {
            this.tune.begin();
            this.frame(dt);
            this.tune.end(t);
          } catch (x) {
            try {
              this.input.endFrame();
            } catch {}
            try {
              let k = String((x && x.stack) || x).slice(0, 240),
                E = window.__errs || (window.__errs = new Map()),
                c = (E.get(k) || 0) + 1;
              if (E.has(k) || E.size < 40) {
                E.set(k, c);
                if (c === 1 || c === 60 || c % 3600 === 0) {
                  console.error(
                    c > 1
                      ? '[game] this frame error has now repeated ' + c + ' times (the game keeps running):'
                      : '[game] frame error (the game keeps running):',
                    x,
                  );
                }
              }
            } catch {}
          }
        };
      requestAnimationFrame(loop);
  }

  pickSpots(districts) {
    const out = [];
    for (const d of districts) {
      const l = this.city.blocks.filter((b) => b.district === d && b.x1 - b.x0 > 40), m = (k) => l.reduce((n, b) => n + b[k + 0] + b[k + 1], 0) / l.length, mx = m('x'), mz = m('z'), far = (b) => Math.hypot(b.x0 + b.x1 - mx, b.z0 + b.z1 - mz);
      const b = l.length && l.reduce((a, q) => (far(q) < far(a) ? q : a)); // in the middle of the district, not in the far corner of the map
      if (b) out.push(new THREE.Vector3(b.x0 + 2.2, 0.17, (b.z0 + b.z1) / 2));
    }
    return out;
  }

  // how: 'continue' (the default: go on with the saved game if there is one) or 'new'
  start(how = 'continue') {
    if (this.state !== 'play') {
      this.state = 'play';
      this.paused = false;
      this.hud.hideTitle();
      this.audio.start();
      const back = this.saves.begin(how); // true: a saved game is back in place
      this.audio.setVolumes(this.settings);
      if (!this.touch.enabled) {
        this.input.lock();
      }
      if (HWX.hints) HWX.hints.start(back, this.saves.play); // one short hint at a time, the first goal (features/hints.js)
    }
  }

  pause(p) {
    if (this.state === 'play') {
      this.paused = p;
      if (p) this.saves.saveNow('pause');
      this.hud.showPause(p);
      this.audio.pause(p || this.hud.mapOpen); // the big map stops the sound too
      if (!p && !this.touch.enabled && !this.hud.mapOpen) {
        this.input.lock();
      }
    }
  }

  // Other shaders for the whole town: made one after the other from the moment of the choice, faster while the menu is open. Before, each one was made when its thing first came into sight, and every one was a hitch
  async newShaders() {
    if (this.noDraw) return; const rest = (this.restShaders = new RestOfShaders(this.engine, true)); await new Promise((r) => setTimeout(r, 250));
    while (this.restShaders === rest && !rest.step(1)) await new Promise((r) => setTimeout(r, this.paused || this.state !== 'play' ? 16 : 120));
  }

  applySettings() {
    let s = this.settings;
    this.input.sens = s.sens;
    this.input.invertY = s.invertY;
    this.cam.baseFov = s.fov;
    this.audio.setVolumes(s);
    this.sky.timeScale = (1 / 60) * s.timeScale;
    const mode = ['low', 'medium', 'high', 'ultra'].includes(s.quality) ? s.quality : 'auto';
    if (mode !== this.wish) { // the player has chosen something else (a lighter start stays light when only a save is loaded or the volume changes)
      this.wish = this.tuneMode = mode; try { localStorage.removeItem('hwSafe'); if (window.__hwSafe && !hwLean() && this.hud) this.hud.notify('Safe graphics mode is on after an unfinished start: reload the page to get the full graphics you picked'); } catch (e) {}
      const name = mode === 'auto' ? this.autoQuality(this.engine.renderer.getContext()) : mode;
      if (this.engine.setQuality(name)) { this.sky.buildCSM(); this.world.resetupAll(); this.newShaders(); } // only from or to Low does the town need other shaders
      this.assets.setLight(name === 'low');
      this.tune.setMode(mode);
    } else this.tune.resized(); // (another sharpness counts as another window)
    if (s.avatar && this.player.c.T.name !== s.avatar) {
      this.player.setAvatar(s.avatar);
    }
    this.persist();
  }

  // ------------------------------------------------------------------
  frame(dtReal, warm = false) {
    let input = this.input,
      eng = this.engine,
      dt = dtReal * this.slowmo;
    input.poll(dtReal); // controller
    if (!(this.hwF1 || this.state === 'loading')) {
      this.hwF1 = 1;
      hwBC('first frame');
    }
    if (!this.hwOk && (this.hwRun = (this.hwRun || 0) + dtReal) > 10) {
      this.hwOk = 1;
      hwBC('10s ok');
      try {
        localStorage.removeItem('hwBoot');
        localStorage.removeItem('hwSafe');
      } catch (e) {}
    }
    if (
      ((this.fpsT += dtReal),
      this.fpsN++,
      this.fpsT > 0.5 && ((this.fps = this.fpsN / this.fpsT), (this.fpsT = 0), (this.fpsN = 0)),
      this.state === 'play' &&
        (this.hud.mapOpen && !this.paused && input.hit('escape')
          ? this.hud.toggleMap(false)
          : (input.hit('escape') || input.hit('p') || input.hit('pause')) && this.pause(!this.paused),
        !this.paused && (input.hit('m') || input.hit('tab') || input.hit('map')) && this.hud.toggleMap()),
      (this.state === 'play' && !this.paused && !this.hud.mapOpen && !(this.holdT > performance.now())) || warm || this.state === 'title')
    ) {
      let p = this.player;
      if (this.state === 'play') {
        p.handleInput(dt, input, this.cam);
      }
      this.physics.step(
        dt,
        h => {
          this.vehicles.snapshot();
          p.snapshot();
          this.traffic.step(h);
          this.police.step(h);
          p.physicsStep(h);
          this.vehicles.step(h);
          for (const f of HWX.sub) {
            f(this, h);
          }
        },
        () => {
          this.vehicles.handleContacts(this.physics.eventQueue);
        },
      );
      let alpha = this.physics.alpha,
        camPos = this.cam.cam.position;
      this.vehicles.update(dt, alpha, camPos);
      p.update(dt, alpha);
      if (this.state === 'play') {
        this.cam.update(dt, input);
      } else {
        this.titleCam(dt);
      }
      this.traffic.update(dt);
      this.peds.update(dt);
      this.police.update(dt);
      this.weapons.update(dt);
      this.fx.update(dt);
      if (this.state === 'play') {
        this.missions.update(dt);
      }
      this.sky.update(dt);
      this.world.update(dt, camPos);
      this.audio.update(dt);
      this.updateArea(dt);
      HWX.tick.forEach(f => f(this, dt));
      if (this.deathT !== undefined) {
        this.updateDeath(dtReal);
      }
    }
    if (this.hud) {
      this.hud.update(dtReal);
    }
    this.sky.frame(eng.camera);
    eng.fog.sync(eng.camera, this.sky);
    eng.exposure.uniforms.get('exposure').value = this.sky.exposure * 1.12;
    this.gradeFor(this.sky);
    // behind the pause menu and the big map nothing moves: a few pictures a second are enough and the computer can cool down
    const rest = (this.paused || (this.hud && this.hud.mapOpen)) && this.state === 'play' && !warm && !eng.dirty && (this.restT = (this.restT || 0) + dtReal) < 0.25;
    if (!this.skipRender && !this.noDraw && !rest) {
      this.restT = 0;
      eng.settle();
      if (this.view) this.view.update(dt);
      eng.render(dt);
    }
    input.endFrame();
  }

  // warm, punchy golden hour; cool blue nights; slightly teal shadows all day (the Miami look)
  gradeFor(sky) {
    if (HWX.look && HWX.look.grade(this, sky)) {
      return;
    }
    let G = this.engine.grade.uniforms,
      elev = (Math.asin(Math.max(-1, Math.min(1, sky.sunDir.y))) * 180) / Math.PI,
      warm = (1 - Math.min(1, Math.max(0, (elev - 4) / 26))) * (1 - smooth(0.2, 0.5, sky.night)),
      n = sky.night;
    G.get('gain').value.set(1 + 0.04 * warm - 0.02 * n, 1, 1 - 0.05 * warm + 0.03 * n);
    G.get('lift').value.set(0.001, 0.001, 0.0015 + 0.001 * n);
    if (this.deathT === undefined) {
      G.get('saturation').value = 1.02 - 0.06 * n;
    }
    G.get('contrast').value = 0.22;
  }

  titleCam(dt) {
    this.titleT = (this.titleT || 0) + dt;
    const t = this.titleT * 0.035;
    const c = this.engine.camera;
    // a slow drift along the beach: palms and sand up front, the hotel strip and the towers behind
    const z = 20 + Math.sin(t) * 150;
    c.position.set(492 + Math.cos(t * 1.3) * 12, 9.5 + Math.sin(t * 0.7) * 2.5, z);
    c.lookAt(400, 17, z - 60);
    c.updateMatrixWorld();
  }

  updateArea(dt) {
    let p = this.player.renderPos,
      d = p.x > 430 ? 'beach' : westPlace(p.x, p.z) || districtOf(p.x, p.z);
    if (d !== this.district) {
      this.district = d;
      if (this.state === 'play') {
        this.hud.area(DISTRICT_NAMES[d]);
      }
    }
  }

  // ---------------- events ----------------
  onEnterVehicle(v) {
    this.hud.vehicleName(VEHICLE_NAMES[v.type] || 'Car');
    this.audio.enterCar(v);
    if (this.cam.camCar !== v) this.cam.carInit = false; this.cam.lastLook = 10; // (else it is on its way round this car already: since the door opened)
    this.missions.onEnterVehicle(v);
  }
  onExitVehicle(v) { this.audio.exitCar(v); this.missions.onExitVehicle(v); }
  onTrafficCrash(v) { if (this.traffic) this.traffic.onCrash(v); }
  onVehicleRemoved(v) { this.traffic.forget(v); this.police.forget(v); }
  onCarImpact(v2, dv, other, D) {
    let p2 = this.player,
      vol = clamp((dv - 3) / 14, 0.15, 1);
    if (!D) {
      this.audio.play('crash', {
        pos: v2.group.position,
        vol: vol,
      });
    }
    if (p2.vehicle === v2 || (other && p2.vehicle === other)) {
      if (!D) {
        this.cam.shake(vol * 0.5);
      }
      this.hud.carDamage(v2.health / 1e3);
      this.police.carHit(v2, other);
    }
    if (vol > 0.3 && !D) {
      this.fx.sparks(
        (() => {
          let v = v2.body.linvel(),
            q = v2.lastVel || v,
            d = new THREE.Vector3(q.x - v.x, 0, q.z - v.z),
            T = v2.T,
            p = v2.group.position.clone();
          if (d.lengthSq() < 1) {
            return p.add(new THREE.Vector3(0, 0.12, 0));
          }
          d.normalize();
          let f = v2.forward(),
            a = Math.abs(d.x * f.x + d.z * f.z),
            s = Math.sqrt(Math.max(0, 1 - a * a)),
            k = Math.min(T.L / 2 / Math.max(a, 0.01), T.W / 2 / Math.max(s, 0.01));
          return p.addScaledVector(d, k * 0.95).add(new THREE.Vector3(0, T.clear + 0.3, 0));
        })(),
        10,
      );
    }
  }
  onExplosion(pos, power, src) {
    this.fx.explosion(pos, power);
    this.audio.play('explosion', {
      pos: pos,
      vol: 1,
    });
    let d = this.cam.cam.position.distanceTo(pos);
    this.cam.shake(Math.pow(clamp(1 - d / 45, 0, 1), 2) * 1.1);
    let R = 9 * power;
    for (let v of this.vehicles.list) {
      if (v === src || v.stowed) {
        continue;
      }
      let dv = v.group.position.clone().sub(pos),
        dist = dv.length();
      if (dist > R) {
        continue;
      }
      let k = 1 - dist / R;
      if (v.kinematic) {
        v.makeDynamic();
      }
      v.body.wakeUp();
      dv.y = Math.abs(dv.y) + 1.5;
      dv.normalize();
      const push = v.T.armour ? 0.5 : v.T.heavy ? 3.5 : 7; // a tank only rocks
      v.body.applyImpulse(
        {
          x: dv.x * v.T.mass * push * k,
          y: dv.y * v.T.mass * push * k,
          z: dv.z * v.T.mass * push * k,
        },
        true,
      );
      v.health -= 450 * k * (v.T.armour ? 0.3 : 1);
    }
    this.peds.explosion(pos, R);
    let p = this.player,
      pd = p.renderPos.distanceTo(pos);
    if (pd < R && p.state !== 'car') {
      let dir = p.renderPos.clone().sub(pos).setY(0).normalize(),
        k = 1 - pd / R;
      p.damage(130 * k, null, null, 'explosion');
      if (p.state === 'foot' || (p.state === 'enter' && p.entry && p.entry.on)) { // (also off the tank he is climbing)
        p.knockDown(dir.multiplyScalar(9 * k).add(new THREE.Vector3(0, 6 * k, 0)));
      }
    }
    if (src && (src.lastShooter === p || p.vehicle === src)) {
      this.police.crime('explosion', pos);
    }
  }
  onPlayerDeath(kind) {
    this.deathT = 0;
    this.deathKind = 'wasted';
    this.hud.wipe();
    this.hud.big('LIGHTS OUT');
    this.audio.play('wasted', {});
    this.slowmo = 0.35;
    this.engine.grade.uniforms.get('saturation').value = 0.15;
  }
  bust() {
    let p = this.player;
    if (this.deathT === undefined && p.state !== 'dead') {
      this.deathT = 0;
      this.deathKind = 'busted';
      this.hud.wipe();
      this.hud.big('ARRESTED', this.police.booked());
      this.audio.play('wasted', {});
      p.vel.set(0, 0, 0);
      if (p.vehicle) {
        p.exitCar();
      }
      p.state = 'busted'; p.aiming = false;
      p.c.speed = 0;
      this.slowmo = 0.5;
      this.engine.grade.uniforms.get('saturation').value = 0.2;
    }
  }
  updateDeath(dt) {
    if (((this.deathT += dt), this.deathT > 5)) {
      let p = this.player,
        busted = this.deathKind === 'busted',
        spots = busted ? this.stations : this.hospitals,
        best = spots[0],
        bd = 1 / 0;
      for (let s of spots) {
        let d = s.distanceTo(p.renderPos);
        if (d < bd) {
          bd = d;
          best = s;
        }
      }
      let S = busted && this.police.sentence, // the fine follows from what you did
        fee = S ? S.fee : Math.min(p.money, Math.round(busted ? 250 + p.money * 0.08 : 100 + p.money * 0.05), busted ? 1500 : 1e3);
      p.money -= fee;
      if (busted) {
        p.ammo.reserve = Math.min(p.ammo.reserve, 24);
      }
      p.respawn(best.clone(), -Math.PI / 2);
      this.cam.yaw = -Math.PI / 2;
      this.cam.pitch = 0.12;
      this.police.clear();
      this.hud.wipe();
      this.missions.fail(busted ? 'You got busted.' : 'You died.');
      this.hud.notify(
        S
          ? S.text
          : busted
          ? fee
            ? `Released on bail: −$${fee.toLocaleString('en-US')}`
            : 'Released without bail.'
          : fee
            ? `Hospital bill: −$${fee.toLocaleString('en-US')}`
            : 'Patched up at the hospital, free of charge.',
      );
      this.slowmo = 1;
      this.engine.grade.uniforms.get('saturation').value = 1.12;
      this.deathT = undefined;
      this.cam.inited = false;
      this.persist();
    }
  }

  // a moving car overlapping a point (people get knocked down by this)
  vehicleHitting(pos, r, exclude) {
    for (const v of this.vehicles.list) {
      if (v === exclude || v.stowed) continue;
      const vp = v.group.position;
      const dx = pos.x - vp.x, dz = pos.z - vp.z;
      if (dx * dx + dz * dz > (v.T.L / 2 + 1) ** 2) continue; // (a fixed 4 m let people walk through the front of a bus)
      const vel = v.velocity(); const sp = Math.hypot(vel.x, vel.z);
      if (sp < 2.5) continue;
      if (pos.y - vp.y > v.T.H + 0.3 || pos.y + 1.5 < vp.y) continue;
      const f = v.forward(), lz = dx * f.x + dz * f.z;
      if (v.gapTo(pos.x, pos.z) < r) { // the drawn outline of the car, not a box around it
        // only if the car is moving toward the point
        if (dx * vel.x + dz * vel.z < -0.5 && Math.abs(lz) < v.T.L / 2 - 0.3) continue;
        return { v, rel: vel };
      }
    }
    return null;
  }

  respawnPoint(p) {
    let best = null, bd = Infinity;
    for (const b of this.city.blocks) {
      const x = clamp(p.x, b.x0 + 1, b.x1 - 1), z = clamp(p.z, b.z0 + 1, b.z1 - 1);
      const d = (x - p.x) ** 2 + (z - p.z) ** 2;
      if (d < bd) { bd = d; best = { b, x, z }; }
    }
    const b = best.b;
    const dx0 = best.x - b.x0, dx1 = b.x1 - best.x, dz0 = best.z - b.z0, dz1 = b.z1 - best.z, m = Math.min(dx0, dx1, dz0, dz1);
    let x = best.x, z = best.z;
    if (m === dx0) x = b.x0 + 1.5; else if (m === dx1) x = b.x1 - 1.5; else if (m === dz0) z = b.z0 + 1.5; else z = b.z1 - 1.5;
    return new THREE.Vector3(x, 0.4, z);
  }
}
