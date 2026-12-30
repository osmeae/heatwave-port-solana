// The course of the day as plain numbers: where sun and moon stand, how strong and what colour their light is, which sky picture belongs to
// which hour, how bright the sky and how open the camera is. No three.js in here: tests/light-card.mjs draws the whole day from it without a browser.
// Brightness is in the units of the lights: noon sun on a surface that faces it = 15.5.
const sat = (x) => (x < 0 ? 0 : x > 1 ? 1 : x), sm = (a, b, x) => { x = sat((x - a) / (b - a)); return x * x * (3 - 2 * x); }, mix = (a, b, t) => a + (b - a) * t;
const D = Math.PI / 180;

export const RISE = 6.4, SET = 18.45, TOP = 63; // sunrise, sunset, height of the noon sun in degrees

// height of the sun in degrees: a real arc by day, a gentle slope below the horizon (dusk is a minute of play and worth seeing)
export function sunHeight(h) {
  h = ((h % 24) + 24) % 24;
  if (h >= RISE && h <= SET) return Math.asin(Math.sin(TOP * D) * Math.sin((Math.PI * (h - RISE)) / (SET - RISE))) / D;
  const t = h > SET ? h - SET : RISE - h; // hours since sunset or until sunrise
  const x = t < 7 ? t : 12 - Math.abs(t - 6);
  return -Math.min(9.2 * x, 40);
}
// Compass direction (degrees from north, clockwise). A day in March or September at 26 degrees north: up out of the sea exactly in the east,
// high over the south at noon, down exactly in the west, so in the last hour the light runs along every cross street to the beach.
export function sunSide(h) {
  const d = (h - RISE + 24) % 24, n = SET - RISE; if (d >= n) return 270 + ((d - n) * 180) / (24 - n);
  const H = Math.PI * (d / n - 0.5); return 180 + Math.atan2(Math.sin(H), Math.cos(H) * Math.cos(TOP * D)) / D;
}

// sunlight after its way through the air: the lower the sun, the longer the way, the weaker and redder the light
export function sunLight(elev, out = [0, 0, 0]) {
  const e = Math.max(elev, -1), m = 1 / (Math.sin(Math.max(e, 0) * D) + 0.15 * Math.pow(e + 3.885, -1.253)), up = sm(-0.9, 1.6, elev);
  out[0] = 1; out[1] = 0.965 * Math.exp(-0.046 * (m - 1)); out[2] = 0.89 * Math.exp(-0.135 * (m - 1));
  return 15.5 * Math.exp(-0.128 * (m - 1.13)) * up; // strength on a surface facing the sun
}
// mean brightness of the sky over the day
const LUM = [[-18, 0.016], [-14, 0.0178], [-10, 0.028], [-6.5, 0.06], [-3.5, 0.12], [-1, 0.2], [1.5, 0.27], [5, 0.36], [12, 0.49], [25, 0.62], [45, 0.7], [62, 0.74]];
export function skyBrightness(elev) {
  let i = 0; while (i < LUM.length - 2 && LUM[i + 1][0] <= elev) i++;
  const a = LUM[i], b = LUM[i + 1], t = sat((elev - a[0]) / (b[0] - a[0])); return Math.exp(mix(Math.log(a[1]), Math.log(b[1]), t));
}
// 0 by day, 1 when the sun is well down
export const nightness = (elev) => 1 - sm(-9.5, -1, elev);
// street lamps, shop windows and neon: on from shortly after sunset (0..1; every lamp has its own moment within this ramp)
export const lampLevel = (elev) => 1 - sm(-4.6, -0.4, elev);

// The camera: like a photographer who lets evening be darker than noon and night darker than evening
export function exposure(elev, wet = 0) { // wet: a closed rain sky, 0..1
  const L = skyBrightness(elev) * (1 + 0.25 * wet) + 0.052 * (1 - 0.93 * wet) * sunLight(elev, T) * (0.35 + 0.65 * Math.sin(Math.max(elev, 0) * D)) + 0.2 * lampLevel(elev);
  return 0.452 * (1 + 0.32 * wet) * Math.pow(1.6 / L, 0.62);
}
const T = [0, 0, 0];

// Moon: rises over the sea after sunset, wanders over the south, goes down behind the city before dawn
export function moonAt(h, out = [0, 0, 0]) {
  const t = ((h - 18.6 + 24) % 24) / 11.4, az = (88 + 172 * t) * D, el = (t > 1 ? -10 : 6 + 44 * Math.pow(Math.sin(Math.PI * Math.min(t, 1)), 0.9)) * D;
  out[0] = Math.sin(az) * Math.cos(el); out[1] = Math.sin(el); out[2] = -Math.cos(az) * Math.cos(el); return out;
}

// Sky pictures (Poly Haven, the sun painted out) and their correction towards one white balance: a clear blue seaside sky all day long.
// up: tint at the zenith, lo: at the horizon, air: of the haze when it should differ from lo. `night` keys have no picture: that sky is drawn by the shader alone.
export const SKIES = [
  { h: 0, n: null },
  { h: 4.9, n: null },
  { h: 5.75, n: 'qwantani_dawn_puresky', up: [0.62, 0.9, 1.5], lo: [1.05, 0.95, 1.02] },
  { h: 6.5, n: 'syferfontein_1d_clear_puresky', up: [0.8, 1, 1.25], lo: [1.12, 1, 0.98] },
  { h: 7.3, n: 'syferfontein_6d_clear_puresky', up: [0.85, 1, 1.12], lo: [1, 1, 1] },
  { h: 8.7, n: 'syferfontein_18d_clear_puresky', up: [0.92, 1.03, 1.04], lo: [1.02, 1.04, 1.12], air: [1.2, 1.3, 1.76] },
  { h: 10.4, n: 'rustig_koppie_puresky', up: [1, 1.04, 0.98], lo: [1.04, 1.03, 1.02], air: [1.2, 1.18, 1.16] },
  { h: 12.4, n: 'kloofendal_48d_partly_cloudy_puresky', up: [0.76, 1, 1.05], lo: [1, 1.05, 1.03], air: [1.72, 2.2, 2.62] },
  { h: 14.9, n: 'kloofendal_48d_partly_cloudy_puresky', up: [0.76, 1, 1.05], lo: [1.02, 1.05, 1.01], air: [1.76, 2.16, 2.46] },
  { h: 16.3, n: 'qwantani_late_afternoon_puresky', up: [0.86, 1, 1.1], lo: [1.06, 1, 0.94] },
  { h: 17.5, n: 'kloppenheim_06_puresky', up: [0.86, 0.98, 1.16], lo: [1.1, 1, 0.9], air: [1.12, 1.02, 0.94] },
  { h: 18.15, n: 'kloppenheim_06_puresky', up: [0.94, 0.94, 1.12], lo: [1.42, 0.96, 0.7] },
  { h: 18.65, n: 'citrus_orchard_road_puresky', up: [0.74, 0.88, 1.24], lo: [1.6, 0.95, 0.78] },
  { h: 19.1, n: 'rosendal_park_sunset_puresky', up: [0.58, 0.84, 1.34], lo: [1, 1, 1.02] },
  { h: 19.75, n: null },
  { h: 24, n: null },
];
