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
  the warning, `theft()` = five stars, `pick()/unit()` = back-up at five stars, radar above 42 m. `game/fighters.js` = the jets that hunt you, `game/airspace.js` = the base seen from the air, `features/seeker.js` = how missiles steer and lose you, `features/missile-warn.js` = the arrow and the words. A car under the tracks: `flatten()` in vehicles.js + `HWX.chase.crumple`.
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

## Flying, 28 December 2026: hard turns, landing, teleport in the air
- **A/D in a plane is a turn, not a roll.** Held: a steep bank (`turn: { bank, rate, hand }` per aircraft in features/flight-model.js), the nose comes round by itself, the height holds, power is fed in; let go and it flies straight on. The bank is never steeper
  than the wing can carry at that speed or the wing tips allow near the ground (`steepest`), and `hand()` adds the sideways pull a real wing would lack at 500 km/h: only for the player's own aircraft (`p.sharp`, set in features/plane.js; the army's fighters fly without it).
  The mouse turns just as hard when the circle is far to the side. A whole roll needs a clean double tap out of level flight (`wantsRoll` in features/flight-steer.js: 0.28 s, keys at rest before, not out of a turn); it goes round once and ends by itself.
- **features/flight-steer.js** = keys, mouse and stick to controls, and where the camera looks (a little into the turn, never behind it). **features/landing-help.js** = the help with landing. Both know neither scene nor page.
- **Landing help**: who heads for a runway and gives no power (S, or the nose points at it) is drawn to the middle line and a 4 degree way down, gets the right speed (`landSpeed`), flaps and air brakes, a soft touch-down and a straight roll-out with brakes. It only moves the circle and the
  lever. W, a turn, a pull or a big move of the mouse ends it at once. Runways and what stands under the way in: `strips` in features/plane.js (the army's strip only from the sea). The display shows a ladder and one word (`words`).
- The take-off help used to wake up again at the landing and steer the plane round to the west: `p.taxi` is cleared in the air now.
- **Whoever is moved by `player.teleport` takes his collision shape along at once** (`propagateModifiedBodyPositionsToColliders`). Without that the character controller pushed him out of the jet he had just left, 100 m up at the new place, and the fall killed him.
- Places on the cheat page: a flying aircraft comes along (`flyTo` in features/cheats.js, `plane.launch`, `HWX.heli.hover`), over free ground and not over the army base.
- Helicopters: bank up to 61 degrees (`HARD` in features/heli.js), the speed follows the nose in a turn, S at speed is a hard brake.
- Tests: `node tests/flight-node.mjs razor turn,roll`, `node tests/landing-node.mjs` (a clumsy pilot lands 300 times in seconds; `fun` = the help stays away from who does not want it; `say trace` shows one approach), and in the game `tests/airfeel.js` (`only=turn,taps,cam,heli,teleport,land,elsewhere`).
## The air war, 28 December 2026: what he asked for, and where it lives
- **One missile is enough**: a direct hit of the player's missile or rocket calls `O.kill` (features/ordnance.js), whatever flies there. Before, the ray found the fuselage as solid ground seven metres from the middle of the jet, and the blast took 94 of its 100 health.
  Hits are worked out for both that move (`meets` in features/seeker.js). The police helicopter was in no list at all: now it has `group`, `health`, `vel`, `sky` and `fall()` (game/chase.js), also for bullets from the ground (`heliShot`).
  Missiles are thrown away only above 2600 m (it was 900: up there every shot of a jet was gone at once), and fighters stay lower than somebody who climbs above 420 m, or a chase goes up for ever.
- **Lock** (features/airarms.js): LOCKING, LOCKED or TOO FAR (aircraft beyond `REACH` 1150 m), pips and then two beeps. What is locked keeps its place (`w`), the body of a plane is no wall in front of itself (`O.planeOf`).
- **Shaking a missile off** (features/seeker.js): only missiles with `shy` can lose you. What counts is how hard the path bends (`hardTurn(speed)`, m/s²) in the last `TURN_AT` seconds, for `STRAIN` seconds; never a key. Whoever changes how aircraft turn runs
  `node tests/seeker-node.mjs` (seconds) and `tests/airwar.js` with `only=dodge&way=key` (real keys): straight ahead must be hit, a hard turn 1.5 s before must save him. They are fired only when they need about three seconds (`missile` in game/fighters.js). His helicopter survives one of them, badly damaged, as the jet does.
- **Fighters**: replaced on 29 December, see the next section.
- **Stars from the air**: a crime happens where the shells arrive, not where the aircraft is (`A.at`); from an aircraft (`rec.air` in game/crime.js) people see it from 900 m and do not forget it when it is gone, and without any witness the tower calls after 9 s (not out at sea). New crimes:
  `airspace`, `armyattack`, `copshot`, `copwreck`, `downheli`. Over Fort Brava (game/airspace.js): seven seconds to leave, then three stars, more every 14 s; four at once for a shot into the base. Aircraft from the cheats count like any other.
- **The tank at five stars** came in two of eight chases, because eight cars filled the street before its turn: `room()` in game/army.js sends one home that nobody sees. When all of them stand round him with their officers out, it still does not come.
- Tests: `tests/airwar.js` with `only=stars|base|aim|kill|dodge|line|waves|police|clean`.
## The air war, 29 December 2026: dogfights that are not boring
- **Why they were boring** (measured with `node tests/dogfight-node.mjs`, 6 fights of 4 minutes against the old code): an enemy was larger than 20 of 900 pixels for 2 % of the fight (median 5 px), four manoeuvres, up to 118 s between two kills with the gun. Now 83 %, median 44 px, 18 manoeuvres, one down every 25 s.
  Whoever changes something here runs that file first: a mediocre pilot (late, wobbly hand) with the real aircraft, the real seeker and the real roofs. `from=heli`, `event=ace step=1`, `trace=1`, `src=/old/src` to compare. `tests/fighters-node.mjs` says ok or FAIL in half a minute.
- **How they fly**: game/airpilot.js moves a point with a lean, not the flight model (cheap, never stalls, keeps off roofs and water with `roofAt`); game/airmoves.js holds the manoeuvres (`MOVES`, `pick`: what fits the picture he has); game/airroutes.js the avenues and the openings of the long bridge.
  game/fighters.js gives turns: one is the **prey** (stays ahead of him, 100 to 200 m, where he can shoot), at most one is the **hunter**. `HOME` pulls the fight over the town. `B.lead = fn(p, B, K, dt)` lets an event fly the aircraft itself.
- **Who they are**: game/aircrew.js, `CREW` with nerve, aim, flares, paint, moves and lines; `WAVES` (Dobbs and Pickle, Salt and Pepper, Major Krol with Finch), 38 to 48 s of rest between them, landing help on. `talk()` is the radio.
- **Helping the hand**: features/chase-help.js holds the mouse circle near the prey, matches speed, keeps him off roofs and zooms a little; only while he has a weapon and follows somebody, never against a hard pull. Guns: `HWX.gunRules` in features/airarms.js; they overheat.
- **What one feels**: airfeel.js (vapour, wisps, spray, sonic crack, trembling), airdown.js (sparks, wrecks, parachutes, a short slow glance at the end of a wave unless motion is off), airsound.js, flares.js (`HWX.flares`, <b>R</b>, touch FLARES, pad B).
- **Things that come by themselves**: features/air/. `event(kind, def)` in kit.js wraps `HWX.life.add` + `HWX.offer`: ask, start, tick, win, lose, clean. While one runs, `HWX.airPass` is on (shots are no crime) and no army fighters come. Targets that are no aircraft go into `HWX.airGame` (pos, vel, health, `damage()`).
  ace.js (Lt. Varga, three meetings, saves `ace`), fireworks.js, smuggler.js, airliner.js, rescue.js (helicopter; who was saved shoots past him, saves `rescue`), stunts.js (small ones by themselves, and the airshow; saves `airstunts`).
- Tests: `tests/dogfight.js` (`only=waves,flares,help`), `tests/airevents.js` (`only=ace,fireworks,smuggler,airliner,rescue,airshow,director`), `tests/aircost.js` (script time per frame), `tests/airwar.js`.
## 28 December 2026: people who stay, messages that go
- **Everybody one sees stays.** Far away people are cheap (instanced, features/crowd.js), near the player they are full persons (game/peds.js). `features/crowd-swap.js` hands them over one to one, at the same place, in the same
  clothes, in the middle of the same step: `raise(a)`, `lower(p)`, `balance()` (the nearest ones are full; when all `C.nCap` places are taken, the farthest full one becomes cheap for a nearer one). Whoever finds no place stays a cheap
  person, right next to the player too: he jumps out of the way of cars, runs from shots, and gets a full body in the moment a bullet, a crosshair, an explosion or the front of a car finds him (`ray`, `blast`, `Peds.spawnNow`).
  Never take a person away who is in the picture: `C.cone` (everything on the screen lies in it), `a.out`, `sees()` in crowd.js. A place behind a lamp post is not out of sight.
- Full persons live within `C.dIn` (52 m at High, 32 m on a phone) and are kept up to `C.rmD` (14 m more). `C.cfg` follows the tuner (`q.peds`, `q.drawDist`): fewer full persons on a slow machine, the others become cheap instead of vanishing.
- People of a way (`p.seg`: terminal, funfair, pier) stay on it after a fright or a fall; `assignNearestRing` sent them across the water to the town. Height on kerbs: `Peds.kerbY` (inside the block 15 cm, on the road 0).
- Customers of food trucks and market stalls are passers-by who stop (`join` in `mkPed`, features/life.js), not new people.
- **Messages** have one clock, `hud.later` (game/later.js): seconds of play, it rests behind the pause menu and the big map. Whoever shows something says when it ends. `big()` always ends by itself; before, only a "good" title did, and
  FIVE STARS stayed for good. `hud.wipe()` = death, arrest, respawn; `hud.wipe(true)` = another game; `hud.moved()` notices that he was put somewhere else. Both also close open lists (`HWX.lists.shut`: jobs board, phone, counters). The same news again counts up, 12 s at most. `body.titled` = a title stands
  there: warnings move below it. No `setTimeout` for anything on the screen.
- Tests: `tests/crowd-stay.js` (counts who vanishes or pops up, five speeds, 18 places), `tests/crowd-react.js`, `tests/crowd-stand.js` (floating, in walls, inside each other), `tests/messages.js` (every message in every state).
## Sirens, horns and the arrest at the car door, 28 December 2026
- **Making room** (`game/giveway.js`): `listen()` decides by the road itself who is meant (same road and direction, oncoming, about to cross), never by the heading of the car alone. With a siren (100 m) or a horn (35 to 60 m, a tap counts for a second) the inner
  lane drives against the median and the outer one against the kerb, `change()` puts a car into the other lane when there is a gap, and on narrow streets `room()` measures how far right it can go: into a free parking bay (it stops there: `car.pull` with `bay`),
  else up to the parked cars. A car only gets aside while it rolls: in a queue they close up (`s0` in `idm`) and the first one may roll 3 m over the line (`car.yr`). Two gliding cars beside each other are measured by their real widths. Test: `tests/give-way.js` (eleven streets, a car on rails: free width, cars touched, cars stuck 50 seconds later: a red light takes 33).
- Police cars follow the street (`alongRoad()` in game/chase.js: a point a little ahead in their lane) instead of heading straight for the next junction: they used to cut across the pavement after every corner and hang in lamps and palms. Where the others have made room they drive in the free lane in the middle.
- **Pulled out of the car** (`game/pullout.js`, `P.pull`): 'walk' (to the door) → 'door' (handle, open, reach in; `COMMIT` = 1.9 s after the hand is on the handle he can still drive off) → 'out' (state 'busted', turned to the car, cuffs) → `g.bust()` → 'held' until he wakes up at the
  station. While `P.pull.hold` is true officers aim but do not fire (anything else that shoots for the police should ask for it too). One star or two: as soon as the car stands; from three on after three seconds. Soldiers cover and never come to the door. No room at the driver's door:
  the passenger's; none at either: the old count beside the car (`pull.old`). The second officer covers from the other side (`cover()`). Only bad driving stays a ticket. The officer's hands: `c.after`, the player's body: `pose()` in `HWX.pPost`. Test: `tests/pull-out.js`.
- **The box round a slow car** (`boxAt`, `throughHim` in game/chase.js): every police car takes the place it reaches without driving through him. Before, whoever came from behind pushed a standing car down the street at 25 km/h, and nobody ever got out to arrest him.
- **The bridge to Isla Brava is not at height zero**: police cars that started there, officers who got out there and the walking map (`top()` in game/nav.js) used the water below it. Use `roadY(x, z)` from world/isle.js. The ground out west only exists for the physics when somebody is near (tests: go there first, then ask for `groundY`).
- Drivers who wait behind you sound the horn less and less often (`car.horns`). Police cars and jams at five stars: `tests/jam.js`.

## A sharp Ultra that weak machines can carry, 28 December 2026
The player found Ultra blurry, because the resolution was always low, and wanted it lighter for weaker laptops and phones.
- Why it was blurry: with a quality chosen by hand the tuner was only allowed to shrink the picture (and slow far shadows). On a full card everything else stayed at the top and the picture went down to half the pixels of the screen in each direction, the canvas with it.
- Now (`ladder()` in core/quality.js) the way down has three parts. First what nobody misses, with the picture at or above `sharpOf(env)` (two thirds of a Retina screen, four fifths of an ordinary one). Then a slightly softer picture (`L.soft`). The rest only at the slowest rhythm (`endG`, `endC` in core/tuner.js): a steady 30 comes before a blurry 60. A canvas smaller than the screen weighs four times as much as before. People and cars stand on the ladder of the graphics card too.
- Settings, "Resolution: Always full" (`settings.sharp`, stays on the device): `env.full`, no step touches the size of the picture.
- core/prepass.js draws the depth of walls, roofs and floors first (only positions, 80 000 to 120 000 triangles, 35 to 50 draws). Each point of the picture is then lit about 1.2 times instead of 2.1. It must hold only things that stand for good: whatever is hidden or reshaped while playing (doors, sand life, roofs with `sound()` false) stays out or switches its piece off. Not on phones and Apple's own chips, which sort this out themselves.
- world/citylight.js, chunk `SUN`: the light of the sun is worked out once per point, not once per shadow map, and faces turned away look nothing up. Materials with a light model of their own (leaves, skin, hair) define `HW_WRAP`.
- Check with `node tests/tuner-sim.mjs` (made-up machines; `play(m, { mode: 'ultra', full: true })` for a chosen quality) and by comparing pictures with `HWX.g.engine.prepass.off = true` and without: not one pixel may differ.
- While an officer is at the door of his car (`police.pull.hold`) nobody shoots: officers, the gun of the off-roader, the tank, the marksman in the police helicopter.
- tests/list-dec29.js holds the faults that reading the new code again brought to light.

## How bodies move, 29 December 2026

The movements felt clunky. Measured first, frame by frame: joints jumped by 5,000 to 12,000 degrees per second from one picture to the next, a new weapon came into the hand at 25 m/s, a shot did not move the arm at all.
- **The last step of every person is `soften()`** (`entities/soften.js`, called at the end of `Character.update`, for the player at the very end of `game/player.js`). A pose may change as suddenly as it likes: the difference is noted and paid back in a tenth of a second. So never write a cross-fade by hand again, and never write to the joints of the player after that call. People more than 15 m away skip it.
- `entities/spring.js`: a value with weight. `damp()` starts with a jerk, `Spring` does not; use it for whatever moves a body.
- `LAYERS` (`entities/characters.js`): functions that change the finished pose of everybody (falls, hits). Push a function there instead of wrapping `Character.prototype.update`: a wrapper runs after `soften()` and brings the jerks back.
- `entities/strikes.js`: every blow as a table (time, hips, chest, hands). `start(c, 'hook')`, or `next(c, 'fists')` for a row that varies. A blow lands at `K.at`, not when the key goes down.
- `entities/gestures.js`: what people do with arms and head, `HWX.gesture(c, 'point', { at })`. The names are at the top of the file.
- `c.recoil(0.8)` = a shot goes through arm and shoulder. `HWX.cb.flinch(c, dx, dz, how hard)` = the body gives way in that direction, the player's too.
- Feet hold on to the ground in `entities/gait.js`. The ground of somebody who gets into a car is the street, not the car's roof or sill (`game/player.js`).
- Everybody walks his own walk (`ownWalk` in characters.js), chosen for the pace he means to go (`c.pace`).
- In and out of seats that are no car (boats, planes): `p.settleIn(ref, seconds)` right before he is put into the seat, `p.hopOff(place, heading)` to leave it (`game/player.js`). Never set his place by hand from one picture to the next.
- Whoever falls loses his old pose (`softS.reset()` in startRagdoll); hands hold on to the ground while he gets up (`props` in features/falls.js).
- Measure with `node tests/motion-node.mjs` (a second, no game), `tests/motion.js` (in the game: weapons, blows, cars, falls, passers-by), look with `tests/strip.js`. pop = joint jump in degrees per second from one picture to the next, hop = the same for hands, head and hips in m/s, slip = cm a loaded foot slides per step, see = ms from the key to the first movement anybody can see.
## People in the street, 29 December 2026: never through houses, and they notice things
- **Why muggers ran through buildings**: whoever fled was sent in a straight line to a corner of the block, the mugger even to the corner diagonally across it, and nothing held him. Now `game/runner.js` (`g.peds.runner`):
  `hold(p, x, z)` slides everybody who is off the pavement along walls after each step; `go(p, dt, x, z, speed)` follows the walking map (nav.js), round cars and people, over low walls; `away(p, from)` finds a place to flee to
  (out of sight, not past the one he runs from); `back(p, dt, speed)` brings him to the pavement by a way that exists. Whoever moves people in a new event uses these (or `HWX.life.kit.runAway`) and never `steer` for more than two metres.
  A person off the pavement stays a full one (`plain` in crowd-swap.js): cheap ones only know straight lines. Ground under somebody who may be anywhere: `Peds.footY`.
- **Mugging** (`features/mugging.js`): rob → run → (car) → drop → carry → thank. You catch him by running into him, he may give up when out of breath or cornered, throws bins, shoves people, may shoot or reach a waiting car.
- **What they notice** (`features/notice.js`): sirens and horns from `traffic.loud`, racing cars, shots near and far (`fright`, `farShots`), a gun in the face, staring, bumping, rare cars, crashes, bodies.
  **What they do** (`features/acts.js`): `p.act = { k, t, tick, end }`, one at a time, inside `civBrain`; start with `HWX.acts.start(p, kind, o)`, only for `HWX.acts.free(p)`. A fright, a fall or death ends it. Cheap people: `a.wa` (stop and turn to `a.ws` until then), `a.rush`, `a.fw` (runs after a moment).
  Hands (`features/moods.js`): up, ears, head, mouth, beg, point, knock, hold, guard. Lines and voices: `features/talk.js` (`HWX.talk.say(p, topic)`; add topics to `LINES`). Little scenes and umbrellas: `features/ambient.js`.
  For other modules: `HWX.notice.crowd(at, n, topic, sec)` = people gather, `HWX.notice.stir(at, r)` = heads turn.
- Everybody has a character (`p.ch`), a speed (`pace`) and a walk that was recorded at about that speed (`gait` in game/gaits.js); they wander on their own line (`drift`, `ahead`), make room for each other and for you before they touch.
- `p.eye` and `p.eyeT` = where somebody looks; `c.look` is overwritten every step. A jump (`p.hopT`) is counted down in Ped.update, whoever started it; no act begins in the middle of one.
- Friends beside somebody (`p.hw.k === 'f'`, `a.lead`) drop back at posts, benches and planters (`post`, `beside` in crowd-swap.js).
- Tests: `node tests/street-node.mjs tests/walls.js only=mug n=3 say=1` (seconds, no queue: real town, traffic and rules, stand-in bodies), the same files with `hw js`; `tests/reactions.js`, `tests/mugging.js`; `hw js @tests/legs.js` looks for legs in the air. crowd-react.js used to differ from run to run because it ran at Low and at whatever hour the game began: the crowd tests set both themselves now.
## Police chases as a story, 29 December 2026 (src/game/chase/)
He found the chase boring. Measured before: at one to four stars no police car ever came within 30 m of a driver who simply kept going (seen 3 to 11 % of the time), and it was over after 19 to 72 s, whatever he did.
- **commander.js** (`P.chief`) leads: `open` (first contact) → `run` (plain pursuit) → `plan` → `rest` (cars hang back, nobody new comes) → … → climax → `tired` (last chance) → next act. Every plan he beats and every wrecked car `wear`s them down:
  `ease` makes the hiding afterwards shorter (search.js). What came lately stays away (`weigh`). `hire(n)` keeps the number of cars at what it was: a plan takes free places, then cars that nobody sees.
- **plans.js** = blocks.js (halt, wall, ramp, shut, roll) + traps.js (pincer, dash, spikes, undercover, bull, pit, hush, fast, duel). A plan: `begin(S, ctx)`, `tick(S, dt, D)` → 'beat' | 'hit' | 'miss' | 'off'. Places come from ahead.js: metres in front of him along his road, side streets out of sight.
  Fair play: nothing within 260 m may appear where he can see it, everything is called out on the radio and marked on the small map (`S.mark`, `S.text`), everything has a way out. `u.order(u, h)` drives a car of a plan in every physics step; police.js, tactics() and laneKeep() leave such a car alone. `P.chief.only = ['ramp']` for tests.
- **crew.js, drivers.js**: the same few drivers with their own way of driving, talking and failing (Bellamy counts the days to his pension over the chases; it is saved with the detective). A police car has a `hull`: hard blows use it up, then it is `u.out` and stays where it is. Before, wrecked cars came again for ever.
- **nemesis.js**: Detective Varela, the climax from three stars on (`duel`). Saved as part `varela`; she remembers how he got away last time (`how`), gets a better car after each defeat, stands on the board of rivals and writes to his phone.
- **`P.lurk()`** in police.js: a car waits in a side street he is about to pass and comes out behind him. Cars that started 200 m behind him never arrived.
- **hiding.js**: out of sight, racing about makes people ring the police (a tip: the search begins again at that place); standing among parked cars, rolling with the traffic or walking in a crowd makes him hard to recognise. Officers look into parked cars (`peek` in jobs.js), with torches at night (torches.js), and find the car he left (`found` in search.js).
- **onfoot.js**: runner who dives at him (a jump beats him), two who cut him off, stun gun at one and two stars (a shout, 0.95 s, then the wire). Officers take cover behind any parked car (`behind` in officers.js).
- **harbour.js**: boats that are under way anyway become the harbour patrol (`auto.steer` in features/boats.js). **aftermath.js**: the line at the end, pay, radio news.
- Officers more than 260 m away are taken out of the game (peds.js), so the crew of a block gets out late (`crews` in kit.js).
- Tests: `cat tests/chase-lib.js tests/chases.js > out/chases.js && hw js @out/chases.js --q high --query 'stars=3&runs=3'` (chase-lib.js is a driver who runs away; the header of chases.js says the rest). Use `--q high`: at low the armoured truck does not exist.
  `cat tests/chase-lib.js tests/run-and-hide.js > out/rh.js && hw js @out/rh.js --q high`: hiding, tips, tackles, stun gun. `node tests/names.mjs`: names that are declared nowhere, in a second, without the game (it found code that a comment in the middle of a line had swallowed).
## The reason to go on: rush, toys, rivals, dares (29 December 2026)

It got boring after half an hour. So every daring move now counts, every ten to fifteen minutes there is a new thing to play with, and people come to him.

- **Rush** (`features/rush.js`, parts in `features/rush/`): `chain.js` is numbers only (a new kind of move lifts the multiplier, the same one again counts less, 4.2 calm seconds bank it, a hard crash keeps a third). `car-moves.js` and `craft-moves.js` tell moves from the real movement, never from keys. `panel.js` is the block at the right edge. Other modules: `HWX.rush.style(points, 'LABEL')`; the label names the kind, and the same thing told by two modules counts once (`KIND`). `HWX.rush.on(fn)` hears 'move', 'bank', 'lost', 'escape'. The old stunt lines in `game/chase.js` run only when there is no rush.
- **Levels**: `RL`, `RT` in `features/life.js`. `award()` takes small numbers as ever (3 = a good deed) and the player gets ten times that. Saves from before (`life.v` missing) keep level and progress, and earlier escapes are paid once. Change `RL` only with `tests/pace.js`.
- **Toys** (`features/toys.js`, `features/toys/`): one per level. A toy with `fits()` can be fired by G; the best fit gets the bright frame. They rest after use, daring moves shorten the rest (`fuel`). `v.oily` (seconds) in `entities/carphysics.js` is a car on oil, `v.tough` is armour, `HWX.toys.jammed` blinds the police helicopter. The keys 1 to 5 are gadgets only in a car (on foot they are weapons).
- **Garage and valet** (`toys/valet.js`): the last own car and the cars won. `HWX.toys.win({ id, type, name, col, second, glow, hot })` adds one; `dress(v, d)` paints it. A car goes back to plain in `Vehicle.prototype.reset`.
- **Rivals** (`features/rivals.js` runs a meeting, `features/rivals/*.js` are the people): come, talk, play, leave. A module gives `me` (words, pay, car), `start`, `tick` (returns 'won', 'lost', 'fled' or ''), and if needed `begin`, `come`, `end`, `leave`, `leaveEnd`, `impact`, `blast`, `sub`. In the event object `E.mod` is the module, `E.memo` what is saved of him, `E.R` the driver. `racer.js` is a driver for any car and any way through the streets; he has the same tyres as everybody. `beside.js` pulls up next to the player along the way he drove himself. Boris (`invoice.js`) charges in a straight line after a honk; only his own crashes near you count. Somebody of another team on the board: `HWX.rivals.add({ id, name, line, state() })`.
- **Dares** (`features/dares.js`): a line in `POOL` is a new dare. **Phone** (`features/phone.js`): draws only; key and frame are in `features/life.js`.
- `HWX.goal = { x, z, kind, name }` puts a target on the map and draws the way there (`target()` in `game/map.js`); whoever sets it must clear it.
- Tests: `rush.js` (every car move, counted and not counted), `rush-craft.js` (air, sea, parachute, on foot), `toys.js`, `rivals.js` (whole meetings by a driver), `rivals-away.js` (nobody answers, wreck, police, arrest), `rival-sea.js`, `races.js` (twenty races), `progress.js` (saves, dares, phone), `pace.js` (an hour of play). All but `rival-sea.js` (and the valet in `toys.js`) run without a page: `node tests/handling-node.mjs tests/NAME.js town=1`.
- **The HUD without a browser**: `tests/hud-view.mjs` lays a saved page out by itself and paints it (`document.documentElement.outerHTML` out of a run, see its first lines). It found an end row that lay on the title, and it shows a phone screen in a second.
## Jobs that ring, 29 December 2026 (features/jobs)
- The chores are gone (courier, gang sweeps, shooting range, hot lap); their best scores stay in old saves. The two street races are real races now (`streetrace.js`, called through `HWX.jobs.race` by game/missions2.js).
- **A job** = `HWX.jobs.add({ id, name, ic, col, line, from, calls, yes, w(ctx), need, lend, start(A), update(A, dt), end(A, ok), shot, marks })`, see the head of `kit.js`. It runs as a side job of missions2.js (`S.act`), so death, arrest, "give up", loading a save and the board
  work by themselves. Whatever hangs in `A.cars`, `A.mates`, `A.drops` is cleared away at the end; people and cars one can see stay and leave later (`letGo`, `litter`).
- `people.js` = `Mate`: walks to the car, opens the door, sits (0 wheel, 1 beside, 2 and 3 behind), shoots out of the window, gets out or is thrown out. `HWX.jobs.seats(v)` = seats for passengers. A Mate never changes seat inside his own `Ped.update` (`ready`).
- `calls.js` = the phone: first call after about 95 s of free roaming and always a story job, then one every 3.5 to 4 minutes when he is calm for seven seconds; story and jobs take turns; nobody rings twice in a row; what he refuses comes less often. After a job went wrong: "another go?" at once.
  Story jobs with `near` wait for him at their place (`J.way`). `HWX.jobs.off = true` = the phone stays quiet (tests). `story.js` = voices and turns of the eleven story jobs.
- Chance: `fate(job, key, list)` deals a list out before anything repeats; a test fixes it with `HWX.jobs.force = { 'truck.plan': 'decoy' }`.
- A crash costs a car only a little in the town; in jobs `soft` (kit.js `crewOf`) makes a ram count.
- Test: `hw js @tests/new-jobs.js --query 'only=truck&way=win'` (`way=break` walks away, dies, is arrested, loads a save; `way=phone` = the calls).
## Things that happen around him, 29 December 2026 (features/events)
- One file per event, added with `add(kind, def)` to the street director in features/life.js (one at a time, every 30 to 60 s; what came lately stays away for a quarter of an hour): `chase` (kind getaway), `takeover`, `ride` (kind lift: bride, star,
  baby, granny, bag), `lorry` (its load: cargo.js), `film`, `bank`, `streamer`, `thief`, `wreck`, `moneyrain`, `flock`, `drones`, `parade`, `hideout` (only with two to four stars). `moods.js` = the whole town for four minutes, every 20 to 30 minutes of play
  (`HWX.moods`: dark, strike, gold, storm).
- **stage.js** is the tool box; read its first lines. Whatever an event needs to undo goes into `E.end` (functions, run by `leave(E)`, which every `clean` calls). `leave(E)` also keeps cars and people he can still see: they drive off or walk away and go when nobody looks.
- Onlookers are the ordinary public: `ring()` puts cheap people of the crowd there (`C.stand` in features/crowd.js), `animate()` lets the full ones cheer and film. Cars that turn in front of them must not say how fast they are (`glide`), or everybody runs.
- E for something of an event: `use(label, fn)` every frame while it is true. It comes before the player's own keys.
- `law.deaf`, `law.least`: crimes nobody cares about right now, and the police strike. `blocks`: things on the road traffic stops for. `detour(E)` with `E.shut` = closed lanes. `sky.cut` 0..1 = power cut (`sky.dusk` = the lamps would be on; cars use that one).
- `loft.js`: round shapes for the mesh kit (a skin over rings; birds, floats, veil). `fix(E, car, mesh)` and `wears(person, mesh)` keep something on a car or a person until it leaves the scene. The floats of the carnival are in floats.js.
- Every event ends in words somebody says, twelve at most; no menus. Rewards: `K().award`, a daring move also `style()`.
- Tests: `tests/events.js` (`only=chase,film`; `left=film&n=30` counts what 30 runs leave behind), `tests/events-hour.js` (somebody roams for `min=20` minutes and does nothing: what came, how near, how it ended). To put him somewhere in a test: `P.forceOut()`, not `exitCar(true)`, which rolls him over the road, and whoever lies there can not be moved.
## Looks, 29 December 2026: light, dirt, distance, the town from the air
- **Sky and air** (world/daylight.js): the haze over noon and morning has a colour of its own (`air` in `SKIES`), brighter than the sky picture near the horizon, and clouds near the horizon drown in it (one line in sky.js): this is what gives distance. The light map for the
  shade is less blue than the sky one sees (`noSun` in sky.js, `clGrd`/`clWal` in citylight.js). Evening: cool shade, warm sun; the picture is no longer tinted orange as a whole (`K` in features/look.js).
- **Shadows of clouds** (`clCloud` in world/citylight.js, strength `clK.w`): only from nine to six, not in rain, not indoors. They dim the sun, never the sky light.
- **Ground** is darker than before (asphalt 0.10, pavement 0.36, concrete 0.20): with brighter numbers everything at noon ran together into white. At night streets are a little glossy (`clK.y` in the roughness line of ground.js).
- **Relief in low sun**: lawn and sand weaken their bumps when the sun is low, or lawns look like leather.
- **Sheet metal** (sheds, hangars, containers) has streaks and rust: `worn` in world/materials.js, `rust` in `weather()`.
- **Cars seen from the air** (features/airtown.js): traffic on every street and taken car parks, for the eye alone, above 26 m only, two draw calls, 36 triangles each. Real cars still live near the player only. Test: `tests/looks.js`.
- Signs show bare metal from behind (`gl_FrontFacing` in wallkit.js). Hedges let no light through (flutter below zero in plants.js).
- Night windows: offices light whole stretches of a floor, flats differ in brightness (`on`, `lamp` in facade.js).
## One big picture out of many small ones, 29 December 2026
A weak laptop draws the town at a third of the screen's size in each direction. Before, every such picture was enlarged on its own (core/upscale.js, still there for phones). Now the last pictures are put together.
- core/temporal.js: the camera is shifted by part of a pixel in every picture (16 places). `move` works out from the depth where each spot was in the last picture, `join` takes the old big picture from there, limits it to the colours around the spot now, and adds the new samples. At 36 % it beats the old way at every size while standing (even full size), looks like 50 % while walking or turning, like 43 % at 30 m/s. No SMAA pass, no separate grade pass. Same number of shaders as before.
- What moves by itself needs its own movement: `core/movers.js` keeps a list of boxes (own car, cars near, limbs of the player and near people, boats, aircraft) with their place in the last picture. **Something new that is big, near and moves (a crane, a lift, a door) should be a scene root of its own with a group matrix, or be added in `Moving.collect`**, else its edges get soft while it moves. Small things drawn by the dozen in one call (far crowd, birds) say `slide(thing, x, y, z, hx, hy, hz)` where they are placed, once per picture; else they fade into what is behind them.
- A cut (another place, another camera) is noticed by itself: more than 14 m, a sharp turn or a jump of the zoom. `engine.composer.temporal.cut()` forces one.
- `engine.temporal = false` or `?taa=0`: the old way. `?taa=1`: also on phones (tests). `WORTH` in core/quality.js: cost and sharpness for the tuner.
- Nobody may read `camera.projectionMatrix` while the scene is being drawn and keep it: it holds the shift. Before and after it is the plain one.
- `gate.mip` goes down with the size of the small picture (log2), because the detail comes back over time. `clDrift.z` turns the soft shadow reads in every picture; the light picture gets by with three.
- Things thinner than a pixel of the small picture come out weak. Bright lines must keep a pixel's width by themselves (`neonMat` in world/world.js with `hwPx`: the "normal" of a neon ribbon points to its edge).
- world/leanlight.js: the light of all pictures where temporal.js is on, and of Low and plain phones: the same sums with a quarter to a third less work (0.02 to 2 % of the pixels change by more than 3 of 255). Names that cars, leaves, people and signs hook into have to stay.
- Anisotropy (`Assets.sideways`): 16 for everything cost the built-in Intel chip more texture reads on a street than all its arithmetic. Bumps and gloss take 4 (Low 2), pictures 16 (Low 4). `HW_ARM`: shade, gloss and metal are one picture and read once.
- Measure without the game and without waiting: `tests/picture/play.mjs` (town and picture chain in plain Node: pictures, PSNR/SSIM against 16 full pictures), `tests/picture/uhd.py` (instructions and reads on the Intel chip). In the game: `tests/temporal.js`.

## 36 % on a Mac with two graphics chips, 29 December 2026: who is to blame when pictures come late
A 16 inch MacBook Pro of 2019 has two graphics chips. The picture ended at the very last step of the ladder (Low, 36 %) with and without Chrome's switch for the fast chip. In `tests/tuner-sim.mjs` only the built-in Intel UHD 630 ends there with the old tuner; the Radeon never went below 48 %. So most likely both tries ran on the Intel chip (`open -a … --args` does nothing while Chrome is still open: quit it completely first). Only a real Mac can prove it.
- The tuner no longer guesses (core/tuner.js: `listen`, `heard`, `lies`). Pictures late and no clock full: for half a second the picture is made much smaller. It helps: pixels are the trouble (`keen`), the graphics ladder goes down. It does not: `deaf`, the picture stays sharp, and first the canvas (`env.most`, reason 'm' on the way back up), then the draws go down. `drv`: how much of the browser's own work fits into a ms, once that was the trouble. A card's clock that says "idle" while a smaller picture helps is not believed again.
- Floors on a computer (core/quality.js): 50 % of a Retina screen, 45 % on the soft part, 43 % at the very end. Built over time (core/temporal.js) that looks like a full picture while standing and like two thirds while driving. Do not lower them again: it shows at once.
- `guessCard().low` (speed under 0.16): the light picture from the first second, with a half-size glow, instead of a rich one that is taken apart while he watches.
- Settings, Picture (`words()` and `slowChip()` in core/autotune.js, game/screens.js): says in words what is drawn, how sharp, how fast and on which chip. On an Intel Mac with a second chip there is a line for the Terminal with a Copy button.
- `save()` writes v:2. Older notes about the speed of a machine are not read, else such a Mac would start where the old tuner left it.
- Diary: every device sends `starts_<its id>` beside the online save (computers once a minute): chip, picture, rate, clocks, what the experiments said, the last 60 looks. Read that before guessing.
- After every change here: `node tests/tuner-sim.mjs` (it holds machines with a slow browser, a lying clock, a slow way to the screen and the UHD 630 without a clock).

## The ten parts of 29 December joined: what a careful read found
- 31 faults, nearly all of one kind: a part that starts something and a part that ends it did not know each other. The world is cleared by `clearWorld` (game/savegame.js) and that ends offers, street events, chases and airspace too. **A new thing that lives longer than a moment must end there, on death, on arrest, on teleport and when a mission starts.**
- `E` belongs to many (doors, offers, story jobs, street events). An event that wants it must look first whether something else already asks for it in this frame, and must work with a finger and a pad too.
- The police plans (game/chase/) may ask for cars, and must live with getting none.
- New tests: `tests/monkey.js` (careless player for minutes, `seed=`, `min=`), `tests/events-hour.js` (what happens while he roams, `min=`, `way=mix`), `tests/new-jobs.js` (`only=truck` …), `tests/names.mjs`.
- The start could stand still for ever at "Preparing the graphics…" on a slow or busy computer (since the first version of that loop): new shaders were only started in the first 14 ms of a dry picture, and there the picture needed longer before it even reached the first new one. `gate.free` (core/shader-gate.js) now lets three start in every dry picture. Check: three `boot` runs side by side.
- Street events: one that he never came near (it ended "far" and he was never closer than 85 m) does not count as seen, and the next one comes after 9 to 18 s (features/life.js, `endEv`).

## Glare at night and in the sun, 30 December 2026
- **Lamps on glass** (`CL_BROAD` in citylight.js, set by `userData.clBroad` of the facade material): the light map only knows to about two metres where a lamp stands. With the roughness of glass (0.055) its highlight became a pin-sharp mirror of that grid, and whole window panes turned white at night. For this one light walls and windows count as rougher (0.38).
- **Highlights on walls and glass** end softly (facade.js, `lights_fragment_end`): 10 by day, 2.2 at night. Above that the glow made a white square of them.
- **Roughness of glass** goes with `pane`, not with `gGl`: the glass in front of the floors was half rough and flashed as white bars in the sun.
- **Mirrored street** (`street()`): soft edges, lit windows sit in the same grid as the windows. Before, a hard patchwork of bright squares.
- **Headlight beams** (carfx.js `room`) add less where lamps light the road already; job markers glow less at night (`uK`).
- To look at it: put the camera where a tower mirrors the sun (reflect the sun direction at the wall), and stand below glass near street lamps; also with half the inner size (`g.engine.picture.pr = 0.5; g.engine.resize(true)`).
- **White blocks with a dark dot in the middle** (photo from his Mac: palm tops, big wheel, cranes, upper floors): broken pixels, not lamps. In leanlight.js `c / (c + (1 - c) * up * up)` is meant to be 1 above the roofs, a real chip rounds it to 1.0000001, and `sqrt(1 - c)` is then not a number. The guard in citylight.js turned such a pixel into 60, the brightest there is. The software renderer of the tests divides exactly and never shows it: multiply `c` by `1.0 + 1.2e-7` in some pixels to see it.
  Rules: `sqrt(max(0.0, 1.0 - x))`, always. Ask for broken numbers by their bits (`floatBitsToUint`), never with `isnan()` or `!(x < y)`: chips may leave those out. A broken pixel becomes black and takes its neighbours' colour (fog.js), never bright. The glow takes five pixels together and has a limit (engine.js).
- **Legs of runners** (`c.straight`, characters.js and gait.js): in sharp turns or pushed along a wall the body slides sideways, and at a run the legs tried to side-step (feet crossed by 80 cm, or ran in reverse). Above 2.4 m/s everybody but the player, and whoever aims, strides where he faces, and each foot stays under its own hip.

## Auto stays honest, 31 December 2026
From the speed diary of his Mac (`starts_<device>`): after Ultra, "Auto" lagged for good, and 638 changes in 25 minutes. `node tests/tuner-sim.mjs "Ultra first"` plays both cases.
- Safari has no clock of the card, and the processor's time there holds the waiting for the card. "Processor full" took people and cars away and left a sharp picture with the dearest shadows. Now it is asked with a smaller picture first (`mixed` in core/tuner.js).
- Safari wakes the page when the card is done, not with the beat of the screen: 60 Hz were taken for 15, 34, 38, 111, 180 Hz, and with "15 Hz" nothing was late. Only known rates count, seen several times, 30 at the least; a slower one is asked about again every half minute (`screen`, `guessRate`, `best`).
- Another choice in the menu forgets the beliefs of the old picture (`setMode`) and starts from what was measured. At the end of both ladders there are no more experiments (`floor`). Auto alone may go a little below the old smallest picture when even that is too slow.
- From or to Low every shader is made from the moment of the choice (`newShaders` in game.js), not when a thing first comes into sight.
- No leak: 22 minutes of simulated play, a step takes 4 to 5 ms all along; five times Ultra and back leaves the same graphics memory.
