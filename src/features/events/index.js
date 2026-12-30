// Things that happen around the player while he roams. One file per event; the director in features/life.js picks one at a time. stage.js: the shared tools
import './chase.js';
import './takeover.js';
import './ride.js';
import './lorry.js';
import './streamer.js';
import './thief.js';
import './wreck.js';
import './moneyrain.js';
import './film.js';
import './bank.js';
import './flock.js';
import './drones.js';
import './parade.js';
import './hideout.js';
import './moods.js';
import { HWX } from '../../core/hooks.js';

// The older events of features/life.js that ask for little come less often now: there is more to see
for (const [k, f] of [['perf', 0.3], ['cashvan', 0.5]]) { const E = HWX.life.EVS[k], w = E.w; E.w = (c) => w(c) * f; }
