import './core/hypot.js';
import './core/audioguard.js';
// fonts are bundled (OFL), so the page needs nothing from outside its own origin
import '@fontsource/anton/latin-400.css';
import '@fontsource/inter/latin-400.css';
import '@fontsource/inter/latin-500.css';
import '@fontsource/inter/latin-600.css';
import '@fontsource/inter/latin-700.css';
import '@fontsource/inter/latin-800.css';
import { Game } from './game/game.js';
// Feature modules register themselves on HWX (core/hooks.js) when they load. ORDER MATTERS: it is the order their hooks run in.
import './features/swim.js';
import './features/boats.js';
import './features/heli.js';
import './features/plane.js';
import './features/arsenal.js';
import './features/combat.js';
import './features/crosshair.js';
import './features/falls.js';
import './features/movement.js';
import './features/props-physics.js';
import './features/look.js';
import './features/rain.js';
import './features/guards.js';
import './features/life.js';
import './features/crowd.js';
import './features/airport.js';
import './features/west/index.js';
import './features/interiors.js';
import './features/interiors2.js';
import './features/menus.js';
import './features/lists.js';
import './features/hints.js';
import './features/saveui.js';
import './features/window.js';
import './features/app.js';

const game = new Game();
game.boot().catch((e) => {
  console.error(e); window.__err = String((e && e.stack) || e);
  const msg = String((e && e.message) || e), load = window.__load; if (!load) return;
  if (/WebAssembly/i.test(msg)) load.stop('This browser blocks a part the game needs (WebAssembly)', 'Allow WebAssembly for this page, or open the game in a current Chrome, Edge, Firefox or Safari.', { light: false });
  else if (/WebGL/i.test(msg)) load.stop('This game needs 3D graphics (WebGL 2)', 'They are switched off or not supported here. In Chrome: Settings, System, turn on "Use graphics acceleration when available", then restart the browser.', { light: false });
  else if (/download/i.test(msg)) load.broken();
  else load.stop('Something went wrong while starting', msg.slice(0, 160));
});
