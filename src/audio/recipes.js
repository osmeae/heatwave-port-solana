// All recipes in one table, the order in which they are made, and the function that makes one. Used by the worker (and by the page itself if
// workers are not allowed). A recipe: { n: how many variants, sr: share of the base sample rate, loop, make(random, sampleRate, variant) -> channels }
import { rng, room, noise, filt, mul, fade } from './dsp.js';
import { engineLoop, ENGINES } from './engines.js';
import { CAR } from './sounds-car.js';
import { CITY } from './sounds-city.js';
import { ACTION } from './sounds-action.js';
import { RUSH } from './sounds-rush.js';
import { BAND } from './instruments.js';

export const RECIPES = { ...CAR, ...CITY, ...ACTION, ...RUSH, ...BAND };
// what is needed first (feet, doors, streets), then the rest
export const FIRST = ['step_hard', 'step_tile', 'step_grass', 'step_sand', 'step_wood', 'cloth', 'ui_tick', 'ui_pick', 'ui_check', 'door_open', 'door_close', 'starter', 'hum', 'wash', 'leaves', 'surf', 'roll', 'rumble', 'wind', 'squeal', 'skid', 'horn_car', 'gun_pistol', 'tail_street', 'tail_open', 'murmur', 'bump', 'kerb', 'joint', 'shift', 'crash_thud', 'crunch', 'bumper'];
const SOON = ['gun_smg', 'gun_rifle', 'gun_shotgun', 'explosion', 'glass', 'bits', 'bodyhit', 'hit_metal', 'hit_wall', 'siren_wail', 'siren_yelp', 'scream_f', 'scream_m', 'punch', 'swing', 'land', 'mag_out', 'mag_in', 'slide', 'handle', 'ui_wanted', 'm_kick', 'm_kick_soft', 'm_kick_club', 'm_snare', 'm_snare_dry', 'm_hat', 'm_hat_open', 'm_clap', 'm_bass_saw', 'm_pad', 'm_keys', 'm_lead', 'm_arp'];
export const LATER = SOON.concat(Object.keys(RECIPES).filter((n) => !FIRST.includes(n) && !SOON.includes(n)));
for (const n of ['plate', 'birdsong', 'breeze']) RECIPES[n] = { n: 0 }; // recordings only, see Bank.real
// echo of a street, of a room and of a studio hall (for the radio), as impulse responses
export function echoes(sr, lean) { const R = rng(5), s = filt(noise(Math.round(0.004 * sr), R), sr, 'lp', 6000), one = (o, e) => { const c = room(s, sr, o); let q = 0; for (const a of c) for (const v of a) q += v * v; return c.map((a) => mul(a, e / Math.sqrt(q / 2))); }; return [one({ sec: lean ? 1 : 1.8, t60: 1.5, size: 1.6, damp: 2600, low: 120, build: 0.03, taps: [[0.043, 0.5, -0.8], [0.061, 0.45, 0.8], [0.094, 0.3, 0.4], [0.128, 0.26, -0.5], [0.19, 0.18, 0.7]] }, 1), one({ sec: 0.6, t60: 0.5, size: 0.4, damp: 4200, low: 110, taps: [[0.008, 0.6, -0.5], [0.013, 0.5, 0.6], [0.021, 0.4, 0]] }, 1), one({ sec: lean ? 1.1 : 2.1, t60: 2, size: 1.05, damp: 5200, low: 220, pre: 0.018 }, 1)]; }
export const seedOf = (name) => { let h = 7; for (let i = 0; i < name.length; i++) h = (Math.imul(h, 31) + name.charCodeAt(i)) | 0; return h; };
export function render(name, v = 0, base = 32000) { const r = RECIPES[name], sr = Math.round(base * (r.sr || 1)); const ch = r.make(rng(seedOf(name) + v * 7919), sr, v, r.notes && r.notes[v]); if (!r.loop) for (const a of ch) fade(a, sr, 0, 0.008); return { sr, ch }; } // nothing ends with a cut

// engine of the car being driven: loops at several speeds, foot off and foot down
export function* engineJobs(kind, base, lean) { const E = ENGINES[kind]; for (let i = 0; i < E.bands.length; i++) { if (lean && i % 2 && i < E.bands.length - 1) continue; for (const gas of [0, 1]) { const l = engineLoop(kind, base, E.bands[i], gas, { turns: lean ? 28 : 40 }); yield { gas, rpm: l.rpm, sr: base, ch: [l.ex, l.bay] }; } } }
// engine of a passing car: two loops, everything mixed
export function laneJob(kind, hi) { const E = ENGINES[kind], sr = 20000, l = engineLoop(kind, sr, hi ? E.bands[2] : E.bands[0] * 1.06, hi ? 1 : 0, { turns: hi ? 30 : 18, seed: 23 }); for (let i = 0; i < l.ex.length; i++) l.ex[i] += l.bay[i] * 0.7; return { rpm: l.rpm, sr, ch: [l.ex] }; }
