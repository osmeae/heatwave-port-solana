# HEATWAVE — Port Solana

An open-world driving, flying and crime game that runs in your browser. No download page, no account, no ads.

### ▶ [Play it now](https://osmeae.github.io/heatwave-port-solana/)

[![A red sports car on the beach front of Port Solana](public/cover.jpg)](https://osmeae.github.io/heatwave-port-solana/)

Drive through an art deco beach town, steal a police car, race a grand prix, fly a private jet, ride a roller coaster. Break into the army base and take a tank or a fighter jet, if you can live with five stars. 11 story jobs, 8 side jobs, day and night, rain, traffic and people who react to what you do.

## Full screen and offline

- **Full screen:** press **L**, or use *Full screen* on the title. In Chrome and Edge **Esc** still opens the game menu; hold it down to leave full screen. iPhones have no full screen for web pages: use the app instead.
- **As an app:** choose *Get the app* on the title. It opens in its own window and has its own icon.

| Where | How to install |
|---|---|
| Chrome or Edge on a computer | *Get the app*, then *Install* (or the install sign in the address bar) |
| Safari on a Mac | File, then *Add to Dock* |
| Android (Chrome) | *Get the app*, then *Install* |
| iPhone and iPad (Safari) | Share, then *Add to Home Screen* |

- **On a phone:** hold it sideways. Newer phones get the fine picture, older ones a lighter one; the game decides by itself and takes the lighter one after a start that went wrong.
- **Without internet:** on a computer the game saves itself for offline play while you are on the page (about 41 MB). On a phone, open *Get the app* once. When it says *Ready*, you can play without internet. Updates come by themselves the next time you are online.

## Controls

| | |
|---|---|
| On foot | WASD walk, Shift run, Space jump, Space again in the air climbs over a wall, E or F get in, use, buy, left click hit or shoot, right click aim, R reload, Q next weapon |
| Car, boat | W/S gas and brake, A/D steer, Space handbrake, H horn or siren, R radio, V camera, F get out |
| Tank | WASD drive, mouse turns the gun, left click fires, right click looks through the sight |
| Plane | hold W to take off, mouse steers, hold A/D for a hard turn (tap twice: a roll), S before a runway: help with landing, Q/E rudder, F get out |
| Helicopter | Space up, Shift down, W/S forward and back, mouse or A/D turn |
| Fighter jet, army helicopter | left click gun, Space (jet, in the air) or X (helicopter) missile |
| Always | M map, J jobs, N phone, K cheats, L full screen, Esc menu |

Controllers and touch screens work too. All controls are listed in the game menu.

## Cheats

Press **K** (or **`**), or open *Cheats* in the menu: pick one from the list or type its word. Cars, a helicopter, a tank, a fighter jet that is already in the air, full health, more or fewer stars, weapons, and trips to the places on the map. A game with cheats is still saved.

## Good to know

- It needs a current Chrome, Edge, Firefox or Safari with WebGL 2. *Auto* graphics finds the best quality your computer can show smoothly; if it is slow, choose *Low* or *Medium* in the settings.
- **Intel MacBook Pro with two graphics chips?** Chrome often draws on the slow one. *Settings, Picture* names the chip in use. If it says Intel, quit Chrome completely (Cmd+Q), open the Terminal and run `open -a "Google Chrome" --args --force-high-performance-gpu`.
- Your game is saved in your browser, on that device only. *Save codes* on the title take it to another device or into the app.
- Buildings, most cars, aircraft and rides are built by code, not modelled by hand.

## Run it yourself

```
npm install
npm run dev          # http://localhost:5173
npm run build:web    # the installable web version, in dist-web/
```

`main` holds the source, `gh-pages` the built game. [AGENTS.md](AGENTS.md) explains the code and the tests.

## Credits

Game by Syed Usman Ahmed.

People and their motion: Microsoft Rocketbox (MIT). Skies, textures, street furniture: Poly Haven (CC0). "Car Concept" by Eric Chadwick, Darmstadt Graphics Group GmbH (CC BY 4.0), adapted. Sounds: CC0 recordings by several authors. Built with three.js, Rapier, postprocessing and N8AO. Full list with licences: [THIRD_PARTY_NOTICES.txt](public/THIRD_PARTY_NOTICES.txt). Those licences cover only the parts named there.
