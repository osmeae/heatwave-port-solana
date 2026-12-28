# HEATWAVE — Port Solana: guide to the code

A browser open-world crime game (three.js + Rapier, Vite). There are two builds of the same source: the plain one (`npx vite build` -> `dist/`), which is
the hosted page, and the web version (`npm run build:web` -> `dist-web/`), which is the public page on GitHub Pages: installable and playable offline.

## Rules
1. **Every existing feature stays**, unless its removal is asked for.
2. New code: put it in a new module when it is more than ~150 lines, with readable names and short comments that say WHY. Older code has terse names
   (`hw…`, one-letter variables); leave it as it is unless you are rewriting that part anyway.
3. Everything must run in one web page: no network at run time, no new npm dependency without a strong reason, no build step besides
   `npx vite build`. Files the page may load: .js .wasm .json .webp .jpg .png .css .woff2 .txt (`.glb` is not served by the artifact: models are
   `.gltf.json` with a base64 buffer). Total public/ stays under 60 MB.
4. All names, brands, signs and characters are invented. No real car makes, shop chains, logos, songs, or characters from other games or films.
5. Text the player reads: plain short English, no jargon, no developer talk.
6. Numbers beat opinions: measure before a change, state targets, measure after.

## Hardware targets (the tests run without a graphics card: their frame rates mean nothing, so count work instead)
- MacBook Pro 2019 (Radeon Pro 5300M/5500M, or Intel UHD 630 when macOS switches): 60 fps at High. Ordinary laptops with built-in graphics:
  30-60 at Medium. Old machines: playable at Low. Phones: see "Phones" at the end; there memory is the limit, not speed.
- Budget at High for a street view: at most ~1,000 draw calls, ~3 M triangles (now 1,250 and 5.8 M: go down, never up), ~90 shader programs.
  Every new shader variant costs start-up time (the game froze at loading because of too many): share materials, use vertex colours, atlases and
  uniforms instead of new materials or `onBeforeCompile` variants. Instancing or merging for anything repeated. No new full-screen pass
  without a quality switch (`engine.q`). No garbage per frame (reuse vectors), no per-frame DOM writes unless the value changed.
- Everything heavy needs a cheap path for Low and phones.

## Map of the code
- `src/main.js` imports `Game`, then the feature modules. **Import order = hook order = matters.** Append new features at the end unless you need otherwise.
- `src/core/` engine (renderer, passes, QUALITY table), assets (manifest + loading), device (GPU tiers, dynamic resolution, crash breadcrumbs),
  shaders (non-blocking shader compile at start, night variants), input, hooks (`HWX`), save (save registry), vendor-hooks (phone/lean flags), utils.
- `src/world/` citygen (road graph, lots, `MAP`), world (build order, `setupMaterial`), citymesh (roads, pavements, beach), buildings + buildingkit + facade
  (facade shader) + materials, props (street furniture, palms, lamps, signals), vegetation, ocean, sky (HDR skies, sun, CSM shadows), fog, geom
  (`ChunkedBuilder` merges geometry per 400 m chunk and material), physics (Rapier wrapper, collision groups).
- Light (`src/world/`): daylight (sun, moon, sky pictures, exposure over the day as plain numbers), sky (dome, light map, shadows), citylight-bake
  (town light worked out once from above: sky visibility, all fixed lamps, shop windows and neon, roof heights; plus shadow heights and bounce for the
  moving sun), citylight-town (what stands and shines), citylight (puts it into every lit material through `World.applySetup`). **No lamp in the town
  is a real light.** A new fixed light: `game.world.light.extra.push([x, y, z, r, g, b, reach, kind, nx, nz])` in a boot hook. Real lights are only
  the four effect lights of game/fx.js (the last one also serves as siren light) and one spot (headlights, landing light): their number never changes,
  because it is compiled into every shader. `sky.lamps` 0..1 = the town's lamps are on; `sky.weather` 0..1 = rain sky; `HWX.rain.now(sec)` starts a shower.
  Tools without a browser: `node tests/light-card.mjs OUT.jpg` (the whole day on one sheet), `node tests/citylight-node.mjs OUT.jpg` (the light maps).
  Pictures: `python3 tests/light_views.py OUTDIR "start@17.6 side@night+rain …"`.
- **Around the game:** a page that hosts the plain build may offer an online store for saves and a Share button. It hands them over as `globalThis.hwHost` (`src/core/host.js`); its few lines are in `page/host.html`, which only the plain build
  takes in and which is not part of the public code. Without it the game keeps saves on the device.
- Sound (`src/audio/`, front door `game/audio.js`): almost everything is calculated, by plain number code that runs in a worker, in the page and in Node:
  dsp + kit (tools), engines, sounds-car / -city / -action, voices, instruments (recipes, listed in recipes.js) → bank (stock of buffers, worker, CC0
  recordings in assets/audio/real.json) → mixer (groups, distance, walls, echo, ducking, limiter, `shot()` and `loop()`). Voices that go on: carvoice (your car,
  driven by `v.dyn`), traffic (other cars, sirens), boatvoice, city (place, hour, weather, sea), radio + composer (music). cues.js = the names for
  `game.audio.play(name, { pos, vol, mine })`. A new sound: add a recipe and a `c_name` cue. Listen by measuring: `python3 tests/sound/capture.py OUT @tests/sound/scenes.json`
  records real game scenes to WAV; recipes can be rendered in Node (`render(name, variant)` in recipes.js).
- `src/entities/` vehicles (spawn, car physics on Rapier's ray-cast vehicle), carmodels (procedural cars + paint), characters, gait, ragdoll.
- `src/game/` game (boot, frame, settings, saving), player, locomotion (on-foot controller), camera, traffic, peds, police, chase (PIT, roadblocks,
  spikes, police helicopter, tyre/scrape fx, crumple, stunts), weapons, fx (particles, skids), missions, missions2, audio, hud, touch.
- `src/features/` swim, boats, heli, plane, arsenal, combat, crosshair, falls, movement, props-physics, look (art direction per hour), guards, life
  (street events, reputation, phone), crowd, airport, interiors, interiors2, menus.
- **Isla Brava** (new land west of the docks, x -1610..-872, z 120..590, bridge at z = 160): the plan with every number is `src/world/isle.js` (roads,
  lamps, trees, bridge height `deckY`, race line `trackPath()`, what a wheel rolls on `surfaceWest`); town systems read it (props, planting, traffic, police,
  route on the map, sea bed in shore.js, beach strips in beach.js). `joinIsle(city)` adds its roads to the road net after the town is built. The places are in
  `src/features/west/`: kit (building blocks: `Kit`, `Sheet` = one picture for all signs, solid bodies), land, terminal, speedway, grandprix (six cars, three
  laps), funland, rides (player state `ride`), airtraffic (airliner that lands and leaves, luggage trains), hq (police headquarters on Heron Way). The coaster's line and
  speeds: `src/world/coaster.js`. `HWX.west` holds all of it. New sign: one line in signs.js. Plain paint on the ground needs `PAINT_UV` (Kit does it), and a cloned
  material loses its shader changes: use the town's material itself.
- Drift (player's car only, `v.driver`): `slide()` in `entities/carphysics.js` lets the keys set how fast the slide angle changes, the tyres alone make path and speed; numbers per drive type: `DRIFT` in `entities/carspec.js`. Police and traffic keep the plain handbrake turn. Check: `node tests/handling-node.mjs only=drift` (5 s, last column says ok).
- **Fort Brava** (army base north of the airfield, x -1610..-960, z -600..-230, gate at (-966, -251)): plan in `src/world/fort.js`, built by `features/west/fort.js`. Vehicles:
  `entities/tankmodel.js` (hull and `Turret`), types `jeep`, `mtruck`, `tank` in cardesign/carspec, tracks in carphysics (`T.tank`). `features/tank.js` drives and fires it, `features/ordnance.js`
  flies every shell and missile, `entities/tankclimb.js` = getting into the tank and out of it by hand and foot (`plan()` finds the free way over irons, deck, box and roof to the hatch, a score of holds, `pose()`; the surfaces and irons are listed in tankmodel.js), `features/airarms.js` is the gun and the missiles of jet and army helicopter (what one sees of them: `features/gunfx.js`), `features/aircraft-fighter.js` the jet itself. `game/army.js` (`HWX.army`): guards,
  the warning, `theft()` = five stars, `pick()/unit()` = back-up at five stars, fighters that hunt you, radar above 42 m. A car under the tracks: `flatten()` in vehicles.js + `HWX.chase.crumple`.
- **Water**: `src/world/harbours.js` = jetties and berths (numbers only), `features/boatkits.js` = racer, yacht, inflatable, `features/boats.js` = all boats (`SEA` = where the coastal waters end, `CRUISES` =
  boats under way), `features/seaedge.js` = buoys, storm line and the shark. Land ends: `features/west/edges.js` (promenade walls, quay, log fences, jetties). Cars stop there, walkers do not.
- **From the air**: `features/west/topside.js` furnishes roofs, tower tops, gardens and the two big lots from the lists the town builders write down (`HWX.townNotes`: decks, crowns, yards…).
- `features/climb.js` (second jump at a wall), `features/carshot.js` (bullets in cars, tyres, tanks that burn), `features/cheats.js` (`HWX.cheats.add(group, word, label, fn)`), `features/curtain.js` (soft cuts instead of black frames).
- Taking off: `features/taxi-help.js` rolls a small aircraft from its stand to the runway while the pilot only gives power, and gives way to the airliner
  (`features/west/airtraffic.js`, which in turn goes around or waits: `rolling()`, `busy()`). Test: `tests/taxi.js`. Story and side jobs: `tests/missions.js`, `tests/sidejobs.js`.
- Maps: `src/game/mappic.js` paints the country from above in square pieces (cached), `src/game/map.js` draws routes, signs, the small map and the big one.
- Shop doors: shopfronts.js notes every door in `world.P.doors`, interiors2.js (`doorAt`, `wares`) opens a counter there. `menu` on a door = its own goods.
- Hooks (`HWX` in core/hooks.js, also a global): `boot(game)` once after everything exists · `sub(game,h)` every physics sub-step (1/60 s) ·
  `tick(game,dt)` every frame after all systems · `pIn(player,dt,input,cam)`, `pPhys(player,h)`, `pUpd(player,dt,alpha)`: return true to take over the
  player's input / physics / update (boats, planes and swimming do) · `pPost(player,dt)` · `cam(camera,dt,player,input)`: return true to take over the
  camera · `enter`, `exit`: what the E key can do. Also `HWX.airport, water, swim, heli, planes, boat, weapon, arsenal, chase, mis, life, crowd, interiors, look`.
- Base modules (core, world, entities, game) must not import feature modules (circular imports break start-up). Use `HWX.<name>` there.
- Frame: player.handleInput → physics.step(sub-steps: vehicles.snapshot, player.snapshot, traffic.step, police.step, player.physicsStep, vehicles.step,
  HWX.sub) → vehicles.update, player.update, cam.update, traffic, peds, police, weapons, fx, missions, sky, world, audio, updateArea, HWX.tick →
  hud.update → sky.frame, fog, exposure, gradeFor → render (render pass, N8AO, fog+bloom+exposure+AgX, grade+vignette+SMAA, sharpen).
- Units: metres, seconds, radians. y up. Player start (405.5, .17, 26). Beach and sea are at large x, docks at small x, airport: see features/airport.js.
- Lit materials must go through `world.setupMaterial(m)` (cascaded shadows). Extra shader edits: push functions into `m.userData.hooks` before that call.
- Crimes: `game.police.crime(kind, pos, victimOrMinStars)`. Keep this call working. Saving: `registerSave(key, {save, load, reset})` in core/save.js.
- Sound: `game.audio.play(name, {pos, vol})`. Messages: `game.hud.notify(text)`, `game.hud.big(title, sub)`.
- **Web version, app, offline** (`web/`, `src/features/app.js`, `src/features/window.js`): `web/plugin.js` adds the manifest, icons, link preview, licences and
  `offline.json` (all files with content ids) to `vite build --mode web`; `window.__hwWeb` tells the code that it is this version. `web/sw.js` only answers requests;
  app.js decides what is stored and swaps versions only when the new one is complete. A new file that is fetched at run time must go through `address()` in
  core/assets.js, or it is missing offline. window.js: full screen (L key, title, settings) in both builds. Test: `python3 tests/app.py` after `npm run build:web`.

## Traps we fell into
- Never put a `//` comment in the middle of a long line, least of all inside a shader string: it swallows the rest. One of those made every person near the camera invisible, and three.js says nothing
  about broken shaders here. `kit.py shot` prints `BROKEN SHADERS` when a program did not link: read that line.
- `vehicles.byCollider` also holds helicopters, and they have no `T`: check it before reading car data of something that was hit (`tests/heli-hits.js`).
- `game.time` does not exist; `game.police.law.t` is a clock that runs with the game.
- `material.clone()` loses shader hooks: copy `userData` and call `world.setupMaterial` again.
- `beachHeight` knows only the beach. The ground under water everywhere: `HWX.water.bedY(x, z)`.

## Build and test
```
npx vite build                      # 2 s, writes dist/
python3 tests/kit.py js  '…'        # logic: ~12 s, nothing drawn
python3 tests/kit.py shot A.jpg '…' # pictures: ~25 s + ~6 s each
python3 tests/kit.py boot           # start like a player, list loading steps and errors
```
Read the header of `tests/kit.py` first (helpers `run`, `step`, `key`, `cam`, `hour`, …). If you need two page loads or a mocked page API, import `Slot`, `serve`, `HELPERS` and `wrap` from it in your own script and take the right `Slot`. The machine has 2 cores and 8 GB shared by a dozen agents: the kit has
a machine-wide queue (one drawing run or two logic runs at a time), so waiting is normal. Never start Chrome yourself. Put several pictures or checks in
one run, use `--size 960x540`, use `--crop x,z,radius` for close-ups, and prefer logic runs or plain Node scripts whenever a picture is not needed.
At most 8 pictures per run (memory). Look at every picture yourself with the Read tool and judge it against real photographs, not
against the previous version. Long Bash calls: set the timeout to 600000.
Before you finish: `npx vite build` clean, `kit.py boot` reaches READY with no console errors, and a 60 s `js` run of normal play has no errors.

## Test round of 24 December 2026 (on top of build 880f839): what changed and why, so that nobody undoes it by accident
- Cars: gliding traffic that gets hit shares the push by weight (`shareHit` in entities/vehicles.js); an empty car on a junction is shoved aside after 14 s (`pv`/`pt` in game/traffic.js); a car that is reused starts dry and unmarked; a car switched off before its first physics step is not kept (`lived`).
- On foot: falls stretch out (`unfold`, `tip` in entities/ragdoll.js), knees stop at 145 degrees, car doors respect low walls and shoulder room, hospitals stand in the middle of their district, a body in the sea starts swimming where it floats.
- Air: `ditch` keeps mode 'water'; water probes skip moving bodies (aircraft); an arrest lets go of the plane (`letGo` in features/plane.js); the take-off help survives a tap of A/D (features/taxi-help.js).
- Police: officers do not shoot into their own cars and are not called back for being far from you (Funland, south of the island); automatic guns fire equally fast at every frame rate.
- Jobs: a job you leave before it begins ends 180 m further away; the jobs board has a first row "Give up this job" / "Try again" (`data-do`, `S.quit`, `S.retry` in game/missions2.js; `job()` in features/lists.js knows about it).
- Saves: `trimSeen(vv, ...keep)` and `covers(a, b)` in core/save.js work on whole documents now; settings changed on the title win over the save (`turned`); a failed start of the online store is tried three more times; `wish` in game.js keeps a lighter start light.
- Speed: nothing is drawn or judged behind the big map; without a card clock the tuner tries 60 again after 15 calm seconds (core/tuner.js); a shader made for more shadow lights never stands in for one with fewer (core/shader-gate.js).
- Phones with real fingers: `python3 tests/touchplay.py` (every state, sizes 844x390, 750x340, 390x844) and `tests/air_phone.py`. Every cheat everywhere: `tests/cheats.js`.
- New tests: `on-foot.js`, `air-traps.js`, `jobs-break.js`, `again.js`, `rude.js` (random real page events for desk, phone, tablet, pad; usage in its header). They were run in Node (jsdom + software WebGL2), never on a real Mac or iPhone.

## Second round of 24 December 2026: what the player asked for, and where it lives
- Cheats, shooting at cars and tyres, sirens (step aside, pull over after 3 s), climbing, swimming, getting in and out, heads, MISSION FAILED, black frames: `tests/list-dec24.js`.
- Army base, tank, jet, back-up at five stars, military cheats: `tests/army.js`. Climbing into the tank and out of it: `node tests/tank-node.mjs` (hands, feet and skin against the armour, strips of pictures, no browser) and `tests/tank.js` (in the game: walls, slopes, on its side, rolling, blown up, shot, arrested, saved). Boats, harbours, end of the sea, shark: `tests/boats.js`. All six rides of Funland (`funland2.js` has the ship and the chair swing): `tests/rides.js`.
- Daylight got more contrast and colour (`K` in features/look.js), shaded streets are lighter (walls send back more light: `clWal` in citylight.js; the eye opens more: `want` in sky.js), concrete lost its dark spots (ground.js).

## Third round of 24 December 2026: bugs he found while playing
- Out of the water (features/swim.js): swimming ends and begins by the depth of the CALM sea (`STAND_AT` 0.98 m, `SWIM_AT` 1.16 m), never by the height of a wave, or he is thrown to and fro. He walks at once; `S.out` 1 -> 0 lets
  the picture follow from lying to upright. Every camera that takes over writes `cc.smoothTarget`, so the next one starts there. Test: `tests/after-swim.js`.
- Climbing (features/climb.js): kinds `step` (low ledge, hands on top), `up`, `over`, `vault`. `cam.passT` lets the camera follow over a wall instead of jumping to the near side. It lets go when somebody moves the player. Test: `tests/climb.js`.
- Two pieces of ground at the same height flicker. Grass must be cut out (`cut`, `paved`) wherever something else lies. Test: `tests/flicker.js` (the camera moves one centimetre, nothing may jump).
- A car that is put somewhere else (`setKinematicPose` with a long step) has no speed from that (`kinOdd`), or whoever takes it is shot away.
- `tests/monkey.js` also takes tanks and jets, climbs, cheats, drifts, swims ashore, and looks for impossible things in every frame. `kit.py shot --settle 0` for strips of a movement.
- Automatic graphics (core/tuner.js, `TASTE`): the picture comes first, less only when pictures really come late. `node tests/tuner-sim.mjs` after every change there. Phones with memory: `hwRich()` in core/vendor-hooks.js (phone = 2), with a net for lost pages.
- features/unstick.js frees whoever is inside something solid. The author's name stands on the credits page (and in the README's credits) and nowhere else: that is his wish.

## Phones (26 December 2026): "bad graphics, and it will not open"
Never tried on a real phone from here. What is known comes from WebKit (`tests/iphone.py`), from its source, and from the diary below.
- **Three kinds of picture** (core/vendor-hooks.js): *fine* = `hwRich()` (iOS 17+, or Android with 6 GB and 8 cores: the shaders of a computer, preset `FINE` in core/quality.js), *plain* = `hwPlain()` (light shaders),
  *safe* = `window.__hwSafe`. For looks ask `hwPlain()`, for memory and touch ask `hwPh()` / `hwLean()`. `?plain` forces the plain one.
- **The net** (`hwRich` in core/vendor-hooks.js, `hwSafeQ` in core/device.js): a page that a phone closes for lack of memory says no goodbye, and it is opened again within seconds. Only that counts as lost: the next start is plain, after the
  second time for a day, after the third for a week. An end without a goodbye alone means nothing: apps that show web pages throw them away like that, and so does sweeping the browser away (until 27 December every such end cost him the fine picture for a day, and `lowNext` in
  core/autotune.js then kept the phone on the light one for good). A black picture (`pictureThere`) or a refused shader (`refused`) goes to plain at once. Settings, Picture shows which one runs, how long the start took, and brings the best one back. Marks: `hwRich`
  (state:lost:perhaps:time:long), `hwBoot`, `hwBeat`, `hwSafe`, `hwGen`. Tests: `python3 tests/loading.py cases iphone "iphone, …"`.
- **A quick start** (27 December: 35 s down to 14 s on the test machine with 20 Mbit/s and 120 ms): all files side by side, never one after the other (each costs a round trip); files of their own for phones, `X.small.gltf.json`, `X.small.jpg`, `X.small.webp`
  (`tools/art/phone_files.py`, then `node tools/make_manifest.mjs`), chosen by `slim()` in core/assets.js; pictures never hold up the building of the town; `warmUpShaders(…, quick)` makes only what stands near the first view (`putOff`), waits 5 s at most; four kinds of
  cars, four people; the rest follows behind the title in `loadTheRest` (small bites while playing: `breath`). PLAY can be tapped on the loading screen (`__load.wanted`). Whoever changes a model or a picture that phones use runs the two tools again.
- **Shadows with few, big texels** need more distance from the surface (`shadowLook` in world/sky.js), or flat ground shades itself in stripes. The light picture has one crisp map for the nearest 50 m; farther away the sun map of citylight.js does it.
- **The diary** (core/diary.js): the last 8 starts, how far each came, frame rate, faults. In `localStorage.hwDiary`; phones that save online also send it to `data/users/<id>/starts_<device>`. Look there first when a phone has trouble.
- **Memory of the page**, highest while loading / after a minute, WebKit with 2 GB: 702 / 504 MB before, now 538 / 375 (fine) and 465 / 352 (plain). What keeps it there:
  - `GB` (world/geom.js) writes into typed blocks and empties itself in `build()`; on phones normals, colours and uvs are small types, and `letGo(g)` frees the arrays after the upload. Whoever needs vertices later must read them before the first picture, or copy them.
  - `drop(array)` frees a big array at once. Safari only tidies up when rubbish equals what is in use: `tidySoon()` in loops, `tidyUp()` between steps (core/boot.js; closing small empty windows is the only way to ask for it).
  - Skies for phones are files of their own, `sky/*.small.jpg` (`tools/art/sky_small.py`): a full one takes 33 MB to unpack.
  - Canvases drawn once carry `userData.hwS` (may be packed) and `hwOwn` (empty it after the upload).
- **Memory of the chip:** pictures are packed on the phone itself (core/squeeze.js, ASTC 4x4, a quarter of the size). When? Safari 27.3+ counts packed pictures at 16 times their size and then tidies too rarely, so there the packing waits for the title screen (`hwCounts()`); elsewhere at once.
- Never raise what phones load or keep without running `python3 tests/iphone.py` before and after, once as it is and once with `--query 'astc&plain'`.

## Whole game checked, 27 and 28 December 2026: what changed, and where it lives
- **Getting in** (`gettingIn` and the part with `hP0` in game/camera.js): from the key on the camera belongs to the car and swings round it on the side of the door, never through it. `footCam` resets `carInit`, so each car starts fresh. Test: `tests/getin-cam.js` (steps in metres, pictures inside the body).
- **Hands** close around what they hold (`entities/grip.js`: `c.holdR`, `c.holdL`); soldiers hold rifles with both (`entities/longgun.js`). Clothes are the same near and far (`lookColors` in entities/peoplelook.js, used by features/crowd.js). Tests: `tests/hands.js`, `tests/rooms.js`, `node tests/guns-node.mjs OUT.png`.
- **Traffic**: thirteen kinds with a share per district (`KINDS`, `MIXES` in game/traffic.js), at most two lorries and two buses at a time (one on phones), and only kinds that are already built. Long vehicles are posed by both axles (`longPose`). Drivers go round a person (`aroundPerson`) or a car left across the road. Test in Node, seconds: `node tests/handling-node.mjs tests/traffic.js town=1` (it does not work in the browser kit).
- **Map**: the working port (`world/port.js` numbers and solid bodies, `features/west/port.js` what one sees), car parks (`world/carparks.js`), life on the beach (`world/beachlife.js`; its list `FREE` keeps jobs, jumps and paths open), people on the grandstand (`features/west/spectators.js`), worn ground (`features/west/wear.js`). `tests/free.js` proves that nothing stands in the way; `tests/tour.py` takes small pictures of 120 places in one run.
- **Jobs** say why they cannot start (`sign` in game/missions.js), what comes next (`next`), and never clear away the player's own car (`mine`, `clearAt`). A service stair asks before it takes anybody down.
- **Police**: a star at five takes two minutes of hiding (`STEP` in game/search.js); road blocks and the helicopter leave when nobody looks; officers stand on free ground (`spot` in game/nav.js).
- Known and not solved: an officer can stand in the parapet of the north quay when the player sits in a boat right below it (`tests/crime.js --query sc=full`, boat, five stars).
