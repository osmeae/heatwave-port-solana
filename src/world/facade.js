import * as THREE from 'three';
import { hwPlain } from '../core/vendor-hooks.js';

// ---------------- facade shader ----------------
// Every wall, shop window, fascia and shutter of the city is a plain rectangle with this one material; the shader draws the rest:
// recessed windows with frames, curtains and rooms behind them (tex/rooms.webp, "interior mapping"), glass that mirrors sky and street,
// seven wall surfaces (tex/walls_*.webp) with rain streaks, dirt and faded paint (tex/grime.webp).
// All patterns are drawn as "how much of this pixel does the thing cover" (pulse, boxc), so towers fade to the right average far away and never shimmer.
//
// geometry attributes, the same for all four corners of a rectangle:
//  uv    = metres along the wall from its left end, metres above the ground
//  aFac  = walls: floor height, bay width, top of the ground floor, ST.*          shop glass: room width, offset of this pane in the room, top of the glass, ST.SHOP
//  aFac2 = main colour (rgb24), second colour (rgb24), seed 0..1, matPack(...)     shop glass: frame colour, blind colour, seed, matPack({ wall: shop interior, glass: goods, … })
//  aFac3 = top of the window rows, wall length, winPack(...), building height       shop glass: bottom of the glass, pane width, kind (0 window 1 door 2 double door 3 side pane), closing hour (0 = never)
export const ST = { WIN: 0, BLANK: 1, CURTAIN: 2, RIBBON: 3, CONDO: 4, SHOP: 5, FASCIA: 6, SHUTTER: 7, LOUVRE: 8 };
export const WALL = { stucco: 0, plaster: 1, peeling: 2, brick: 3, concrete: 4, stone: 5, blocks: 6 };
export const GLASS = { clear: 0, green: 1, bronze: 2, blue: 3, silver: 4, dark: 5, teal: 6, gold: 7 };
export const ROOMS = { home: 0, office: 1, hotel: 2 };
export const FASCIA = { paint: 0, tiles: 1, wood: 2, metal: 3, stone: 4, mosaic: 5 }; // goes where `glass` is for walls
const c8 = (v) => Math.max(0, Math.min(255, Math.round(v * 255)));
export const rgb24 = (c) => c8(c[0]) * 65536 + c8(c[1]) * 256 + c8(c[2]);
// wall surface 0-7, glass 0-7, rooms 0-3, age 0-7 (how weathered), height of the buildings across the street in metres (what the glass mirrors)
export const matPack = ({ wall = 0, glass = 0, rooms = 0, age = 3, sky = 9 } = {}) => wall + 8 * glass + 64 * rooms + 256 * age + 2048 * Math.max(0, Math.min(127, Math.round(sky / 1.5)));
// the opening inside one bay: free width left and right (share of the bay, < .5), lower and upper edge (share of the floor), panes across 1-4, panes up 1-3 or 4 = glass louvres
export const winPack = (wx, y0, y1, nv = 2, nh = 1) => (nv - 1) + 4 * (nh - 1) + 16 * (Math.round(wx * 126) + 64 * (Math.round(y0 * 63) + 64 * Math.round(y1 * 63)));

const VERT_PARS = `#include <common>
attribute vec4 aFac; attribute vec4 aFac2; attribute vec4 aFac3;
uniform float uHour; flat varying vec4 vFac; flat varying vec4 vFac3; flat varying vec4 vPack; flat varying vec4 vWin; flat varying vec4 vColA; flat varying vec4 vColB; flat varying vec4 vF0; flat varying vec4 vThru; varying vec2 vW;
float h1(float n){ return fract(sin(n * 127.1) * 43758.5453); }
vec3 un24(float f){ f = floor(f + 0.5); vec3 c = vec3(floor(f / 65536.0), floor(mod(f, 65536.0) / 256.0), mod(f, 256.0)) / 255.0; return c * c * (c * 0.305 + 0.695); } // sRGB to linear, close enough
vec3 f0Of(int g){ return g == 0 ? vec3(0.1, 0.106, 0.108) : g == 1 ? vec3(0.09, 0.115, 0.1) : g == 2 ? vec3(0.15, 0.115, 0.08) : g == 3 ? vec3(0.17, 0.235, 0.31) : g == 4 ? vec3(0.31, 0.33, 0.34) : g == 5 ? vec3(0.11, 0.125, 0.15) : g == 6 ? vec3(0.13, 0.25, 0.25) : vec3(0.34, 0.25, 0.13); }
vec3 seeThru(int g){ return g == 0 ? vec3(0.8, 0.84, 0.82) : g == 1 ? vec3(0.55, 0.68, 0.6) : g == 2 ? vec3(0.5, 0.4, 0.3) : g == 3 ? vec3(0.36, 0.46, 0.54) : g == 4 ? vec3(0.4, 0.42, 0.43) : g == 5 ? vec3(0.3, 0.33, 0.37) : g == 6 ? vec3(0.36, 0.5, 0.5) : vec3(0.5, 0.4, 0.26); }
`;
const VERT_MAIN = `#include <fog_vertex>
{ // all that is the same for a whole wall or window field: once per corner here, not again at every pixel (walls are most of the picture)
  vFac = aFac; vFac3 = aFac3; vW = uv; int mp = int(aFac2.w + 0.5), g = (mp >> 3) & 7, wp = int(aFac3.z + 0.5); float seed = aFac2.z, hr = uHour < 12.0 ? uHour + 24.0 : uHour, rooms = float((mp >> 6) & 3);
  float busy = rooms == 1.0 ? mix(0.75, 0.12, smoothstep(18.5, 23.0, hr)) + 0.06 : mix(0.72, 0.1, smoothstep(22.0, 26.5, hr)); // share of the rooms with light
  vPack = vec4(float(mp & 7), float(g), rooms, float((mp >> 11) & 127) * 1.5); vColA = vec4(un24(aFac2.x), float((mp >> 8) & 7) / 7.0); vColB = vec4(un24(aFac2.y), seed); vF0 = vec4(f0Of(g), busy); vThru = vec4(seeThru(g), h1(seed * 77.0));
  float P = max(aFac.y, 0.1), H = max(aFac.x, 0.1); vWin = vec4(float((wp >> 4) & 63) / 126.0 * P, float((wp >> 10) & 63) / 63.0 * H, float((wp >> 16) & 63) / 63.0 * H, float(wp & 15));
}`;

const PARS = `#include <common>
uniform sampler2D uWallD; uniform sampler2D uWallN; uniform sampler2D uRooms; uniform sampler2D uGrime; uniform float uNight; uniform float uDay; uniform float uHour;
flat varying vec4 vFac; flat varying vec4 vFac3; flat varying vec4 vPack; flat varying vec4 vWin; flat varying vec4 vColA; flat varying vec4 vColB; flat varying vec4 vF0; flat varying vec4 vThru; varying vec2 vW;
float gGl = 0.0, gRough = 0.9, gSun = 1.0; vec3 gF0 = vec3(0.04), gAlb = vec3(0.5), gEmit = vec3(0.0), gNrm = vec3(0.0, 0.0, 1.0); // glass share, roughness, sunlight that gets into the recess, mirror colour, surface colour, light from inside, normal (along, up, out)
float h1(float n){ return fract(sin(n * 127.1) * 43758.5453); }
float h2(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
// share of the pixel (w wide, centred on x) that lies between a and b; pulse: the same for a pattern that repeats every p
float boxc(float x, float a, float b, float w){ return clamp((min(x + w * 0.5, b) - max(x - w * 0.5, a)) / w, 0.0, 1.0); }
float pulse(float x, float p, float a, float b, float w){ vec2 e = vec2(x + w * 0.5, x - w * 0.5) / p, F = floor(e), I = F * (b - a) + clamp((e - F) * p - a, 0.0, b - a); return clamp((I.x - I.y) / w, 0.0, 1.0); }
float gSc[7] = float[7](2.3, 3.3, 2.6, 1.0, 2.7, 2.5, 1.7);
vec3 gMean[7] = vec3[7](vec3(0.78), vec3(0.776), vec3(0.575), vec3(0.17, 0.11, 0.091), vec3(0.78), vec3(0.777), vec3(0.779));
// wall surface k at w (metres): colour, and its normal and paint cover in nm
vec3 wallTex(int k, vec2 w, vec2 gx, vec2 gy, out vec3 nm){
  float s = 1.0 / gSc[k]; vec2 q = w * s; q.y = fract(q.y); vec2 K = vec2(s, s * 0.134454); float px = max(length(gx), length(gy)) * s * 1024.0, lim = min(1.0, 26.0 / px);
  vec2 uv = vec2(q.x, 1.0 - (float(k) * 1088.0 + 32.0 + (1.0 - q.y) * 1024.0) / 7616.0), a = gx * K * lim, b = gy * K * lim; float far = smoothstep(14.0, 60.0, px);
  vec3 c = far < 1.0 ? textureGrad(uWallD, uv, a, b).rgb : vec3(0.0);
#ifndef FAC_LOW
  nm = far < 1.0 ? textureGrad(uWallN, uv, a, b).xyz : vec3(0.5, 0.5, 1.0); nm.xy = (nm.xy * 2.0 - 1.0) * (1.0 - far); nm.z = mix(nm.z, 0.95, far);
#else
  nm = vec3(0.0, 0.0, 1.0);
#endif
  return mix(c, gMean[k], far);
}
// a room seen through the glass. P: where the ray enters (metres from the middle of the opening wall), rd: ray (along, up, into the room), S: room width, height, depth
// rect: the picture of that room in the atlas, cam: distance the picture was taken from (in room widths of the picture: both scaled the same way)
vec4 roomTex(vec2 P, vec3 rd, vec3 S, vec4 rect, float cam, float flip, vec2 gx, vec2 gy, out float z){
  vec3 k = vec3((sign(rd.x) * S.x * 0.5 - P.x) / (abs(rd.x) < 1e-4 ? 1e-4 : rd.x), (sign(rd.y) * S.y * 0.5 - P.y) / (abs(rd.y) < 1e-4 ? 1e-4 : rd.y), S.z / rd.z);
  float t = max(0.0, min(k.x, min(k.y, k.z))); z = rd.z * t; float m = cam / (cam + z); vec2 q = (P + rd.xy * t) * m / S.xy; q.x *= flip;
  return textureGrad(uRooms, rect.xy + clamp(q + 0.5, 0.004, 0.996) * rect.zw, gx / S.xy * rect.zw * m, gy / S.xy * rect.zw * m);
}
vec4 shopRect(int i){ return vec4(float(i & 1) * 0.5, 1.0 - float((i >> 1) + 1) * 384.0 / 3032.0, 0.5, 384.0 / 3032.0); }
vec4 cardRect(int i){ return vec4(float(i & 1) * 0.5, 1.0 - (1536.0 + float((i >> 1) + 1) * 224.0) / 3032.0, 0.5, 224.0 / 3032.0); }
vec4 roomRect(int i){ return vec4(float(i % 6) * 340.0 / 2048.0, 1.0 - (2432.0 + float(i / 6 + 1) * 300.0) / 3032.0, 340.0 / 2048.0, 300.0 / 3032.0); }
int homeR[6] = int[6](0, 1, 2, 4, 5, 10); int offR[6] = int[6](6, 7, 6, 8, 6, 7); int hotR[6] = int[6](3, 2, 3, 11, 3, 9);
// what a window mirrors below the skyline: the other side of the street. P, R: place and mirrored ray in the world; N, T: wall; sk: height over there; returns colour and how much sky it hides
vec4 street(vec3 P, vec3 R, vec3 N, vec3 T, float sk, vec3 amb, vec3 sun, vec3 L){
  float rn = max(dot(R, N), 0.02), D = sk > 30.0 ? 26.0 : 16.5; float a = dot(P, T) + dot(R, T) / rn * D, h = P.y + R.y / rn * D, w = min(D / rn * 0.014, 3.0) + 0.22;
  float b = floor(a / 17.0), hs = h1(b * 1.7 + floor(dot(P, N) * 0.02)), top = sk * (0.5 + 0.85 * hs), occ = clamp((top - h) / w + 0.5, 0.0, 1.0);
  vec3 wall = mix(vec3(0.62, 0.5, 0.4), mix(vec3(0.42, 0.55, 0.56), vec3(0.72, 0.68, 0.6), h1(b * 3.1)), h1(b * 5.3)); vec2 c = vec2(a, h) / (sk > 30.0 ? vec2(4.4, 3.6) : vec2(3.3));
  float win = sk > 30.0 ? pulse(a, 4.4, 0.25, 4.2, w) * pulse(h, 3.6, 0.8, 3.5, w) : pulse(a, 3.3, 0.9, 2.5, w) * pulse(h, 3.3, 1.0, 2.6, w); vec3 lit = vec3(1.0, 0.72, 0.42) * mix(step(0.62, h2(floor(c))), 0.38, smoothstep(0.8, 2.4, w)) * uNight * 0.05;
  vec3 col = mix(wall, sk > 30.0 ? wall * 0.3 + vec3(0.1, 0.13, 0.16) : wall * 0.3, win) * (amb + sun * max(dot(L, -N), 0.0) * 0.3) + lit * win; if (h < 3.1) col = mix(col, wall * 0.35 * amb + vec3(1.0, 0.8, 0.55) * uNight * 0.35, smoothstep(3.1 + w, 3.1 - w, h));
  if (h < 0.2) { col = vec3(0.17) * (amb * 1.1 + sun * max(L.y, 0.0) * 0.32); occ = 1.0; }
  return vec4(col, occ * smoothstep(0.02, 0.09, rn));
}
`;

const SURFACE = `
  int style = int(vFac.w + 0.5); vec2 W = vW; vec3 vWP = cameraPosition - (vec4(vViewPosition, 0.0) * viewMatrix).xyz, N3 = (vec4(normalize(vNormal), 0.0) * viewMatrix).xyz, T3 = normalize(vec3(N3.z, 0.0, -N3.x) + 1e-6); vec3 V3 = vWP - cameraPosition; V3 /= length(V3);
  vec3 rd = vec3(dot(V3, T3), V3.y, max(-dot(V3, N3), 0.03)); vec2 gx = dFdx(W), gy = dFdy(W), fw = max(abs(gx) + abs(gy), vec2(1e-3)); vec2 par = clamp(rd.xy / rd.z, -5.0, 5.0);
  vec3 Lw = transformDirectionByInverseViewMatrix(directionalLights[0].direction, viewMatrix), L3 = vec3(dot(Lw, T3), Lw.y, dot(Lw, N3)); vec2 sunp = L3.xy / max(L3.z, 0.12); float seed = vColB.a;
  int mWall = int(vPack.x + 0.5), mGlass = int(vPack.y + 0.5), mRooms = int(vPack.z + 0.5); float age = vColA.a, skyl = vPack.w; vec3 colA = vColA.rgb, colB = vColB.rgb; float bH = vFac3.w;
  vec4 g1 = texture2D(uGrime, W * 0.047 + seed * vec2(17.0, 9.0));
#ifndef FAC_LOW
  vec4 g2 = texture2D(uGrime, vec2(W.x * 0.13 + seed * 31.0, W.y * 0.041)), g3 = texture2D(uGrime, W * 0.41 + seed);
#else
  vec4 g2 = g1.xyzw, g3 = g1;
#endif
  if (style <= 4 || style == 8) {
    // ---------- the wall itself ----------
    vec3 nm; vec3 t = wallTex(mWall, W + vec2(seed * 13.0, 0.0), gx, gy, nm); float H = max(vFac.x, 0.1), P = max(vFac.y, 0.1), gT = vFac.z, y = W.y - gT; vec2 id = vec2(floor(W.x / P), floor(y / H));
    float fade = 0.06 + (0.14 + 0.34 * g1.r) * age; vec3 paint = mix(colA, vec3(dot(colA, vec3(0.3, 0.6, 0.1))) * 1.08 + 0.03, fade) * (0.965 + 0.07 * h1(id.y + seed * 57.0)) * (0.9 + 0.2 * g1.r); vec3 c;
    { vec2 mq = vec2(W.x * 0.31, W.y * 0.43) + seed * 19.0, mf = fract(mq); float mh = h2(floor(mq)); paint *= 1.0 + age * ((mh - 0.965) * 3.4 * step(0.93, mh) * step(0.12, mf.x) * step(mf.x, 0.88) * step(0.1, mf.y) * step(mf.y, 0.9) + 0.1 * smoothstep(2.0, 14.0, W.y)); } // mended and painted over in another tone; the sun bleaches what stands free
    if (mWall == 3) c = t * mix(vec3(1.0), colA * 1.7, 0.45) * 1.25; else if (mWall == 2) c = mix(vec3(0.36, 0.33, 0.29) * (0.6 + 0.6 * g3.r), paint * t / 0.575, smoothstep(0.25, 0.7, nm.z)); else c = paint * t * 1.26;
    float st = max(0.0, g2.g - 0.42) * 1.7, foot = smoothstep(1.5, 0.0, W.y - 0.15 + (g1.r - 0.5) * 1.6) , roofs = smoothstep(4.5, 0.0, bH - W.y) * step(W.y, bH + 0.5);
    float dirt = age * (0.62 * foot * (0.55 + 0.6 * g3.r) + st * (0.3 + 0.7 * roofs) + 0.36 * max(0.0, g1.r - 0.5)) + 0.3 * exp(-6.0 * max(W.y - 0.15, 0.0)); // at the foot splash water and the shade of the pavement
    float ed = min(W.x, vFac3.y - W.x), wear = smoothstep(0.16, 0.0, ed + fw.x * 3.0) * smoothstep(0.56, 0.7, g3.r) * age; c = mix(c, vec3(0.45, 0.43, 0.39), wear * 0.8);
    c *= mix(vec3(1.0), vec3(0.42, 0.4, 0.36), clamp(dirt, 0.0, 0.9)); c = mix(c, c * vec3(0.8, 0.9, 0.72), age * 0.5 * foot * g1.r);
    gAlb = c; gRough = mWall == 5 ? 0.5 + 0.25 * g1.r : mix(0.88, 0.7, vThru.a) + 0.1 * g3.r; gNrm = vec3(nm.xy * (mWall == 0 ? 1.25 : 0.95), 1.0);
    gNrm.xy += (vec2(g3.r, g3.g) - 0.5) * 0.05 * age;
    float top = vFac3.x;
    if (style == 8) { // slats in front of a car deck or a machine floor, columns every bay
      float sl = pulse(y, 0.32, 0.0, 0.19, fw.y), co = pulse(W.x, P, 0.0, 0.5, fw.x), sb = pulse(y, H, H - 0.45, H, fw.y), s2 = max(co, sb), on = step(0.0, y) * step(y, top - gT);
      gAlb = mix(c, mix(mix(vec3(0.012), colB * (0.55 + 0.45 * smoothstep(0.0, 0.19, mod(y, 0.32))), sl), c, s2), on); gEmit = vec3(1.0, 0.8, 0.5) * 0.05 * uNight * (1.0 - sl) * (1.0 - s2) * on; gNrm.y += (1.0 - s2) * sl * on * 0.5 * (1.0 - smoothstep(0.05, 0.3, fw.y));
    } else if (style != 1 && y > 0.0 && W.y < top) {
      // ---------- windows ----------
      int wp = int(vWin.w + 0.5); float nv = float((wp & 3) + 1), nh = float((wp >> 2) + 1), ox = vWin.x, y0 = vWin.y, y1 = vWin.z;
      bool cw = style == 2, jal = nh > 3.5; float dep = style == 0 ? 0.17 : style == 3 ? 0.12 : 0.03, fr = cw ? 0.035 : 0.06, mw = cw ? 0.07 : 0.045; if (jal) nh = 1.0;
      vec2 p = vec2(W.x, y) - id * vec2(P, H), pg = p + par * dep; float far = smoothstep(0.35, 1.1, max(fw.x / P, fw.y / H) * 2.0), wide = P - 2.0 * ox;
      float cov = pulse(W.x, P, ox, P - ox, fw.x) * pulse(y, H, y0, y1, fw.y), gc = ox < 0.02 ? cov : mix(boxc(pg.x, ox, P - ox, fw.x) * boxc(pg.y, y0, y1, fw.y) * step(0.001, cov), cov, far); gc = min(gc, cov);
      if (ox < 0.02) gc = min(cov, mix(boxc(pg.y, y0, y1, fw.y), 1.0, far));
      float mv = nv > 1.5 || ox < 0.02 ? pulse(W.x + (pg.x - p.x) - ox + mw * 0.5, wide / nv, 0.0, mw, fw.x) : 0.0, mh = nh > 1.5 ? pulse(pg.y - y0 + mw * 0.5, (y1 - y0) / nh, 0.0, mw, fw.y) : 0.0;
      float rim = ox < 0.02 ? 1.0 : mix(boxc(pg.x, ox + fr, P - ox - fr, fw.x), 1.0 - 2.0 * fr / wide, far); rim *= mix(boxc(pg.y, y0 + fr, y1 - fr, fw.y), 1.0 - 2.0 * fr / (y1 - y0), far);
      float pane = gc * rim * (1.0 - mv) * (1.0 - mh), frame = gc - pane, rev = cov - gc, span = 0.0;
      if (cw) { span = pulse(y, H, 0.0, 0.85, fw.y); float tr = pulse(y + mw * 0.5, H, 0.0, mw, fw.y) + pulse(y - 0.85 + mw * 0.5, H, 0.0, mw, fw.y); frame = max(frame, min(1.0, tr)); pane = 1.0 - frame; }
      // sill below, its shadow and the rain streaks under its ends
      if (style == 0) {
        float sx = pulse(W.x, P, ox - 0.07, P - ox + 0.07, fw.x), si = sx * pulse(y, H, y0 - 0.09, y0, fw.y), un = y0 - 0.09 - p.y, hang = clamp(0.07 * sunp.y, 0.01, 0.4);
        float ends = exp(-abs(p.x - ox) * 7.0) + exp(-abs(p.x - P + ox) * 7.0), run = step(0.0, un) * smoothstep(1.5, 0.1, un) * (sx * 0.35 + ends * 0.6) * (0.35 + st) * age * (1.0 - far); gAlb *= 1.0 - 0.62 * clamp(run, 0.0, 1.0) * vec3(0.9, 1.0, 1.1);
        gAlb = mix(gAlb, colB * (0.75 + 0.25 * g3.r), si * (1.0 - cov)); gSun = 1.0 - (1.0 - far) * sx * step(0.0, un) * smoothstep(hang, hang * 0.7, un) * step(0.0, L3.z); gAlb *= 1.0 - 0.25 * sx * step(0.0, un) * exp(-un * 9.0);
      }
      float inSun = L3.z > 0.0 ? (ox < 0.02 ? 1.0 : boxc(pg.x + sunp.x * dep, ox, P - ox, 0.04)) * boxc(pg.y + sunp.y * dep, y0, y1, 0.04) : 0.0; gSun = mix(gSun, mix(inSun, 0.7, far), gc);
      // the sides of the recess
      if (rev > 0.5 && far < 0.5) { bvec4 s = bvec4(pg.x < ox, pg.x > P - ox, pg.y > y1, pg.y < y0); gNrm = s.x ? vec3(1.0, 0.0, 0.15) : s.y ? vec3(-1.0, 0.0, 0.15) : s.z ? vec3(0.0, -1.0, 0.15) : vec3(0.0, 1.0, 0.15); gAlb = (s.w ? colB : c) * (s.z ? 0.6 : 0.85); gSun = 1.0; } else gAlb = mix(gAlb, c * 0.55, rev);
      vec3 frameC = cw || style == 3 ? mix(vec3(0.05, 0.055, 0.06), vec3(0.42, 0.43, 0.44), step(0.6, h1(seed * 91.0))) : colB * 0.95; gAlb = mix(gAlb, frameC * (0.8 + 0.2 * g3.r), clamp(frame, 0.0, 1.0));
      // ---------- behind the glass ----------
      float L = max(fw.x / P, fw.y / H) * 1.6, lod = max(0.0, log2(L)); vec2 idf = floor(id / exp2(floor(lod))); float even = 1.0 / exp2(floor(lod)); // far away several rooms share one value, with less contrast
      vec4 r = vec4(h2(idf + seed * 71.0), h2(idf * 1.7 + seed * 37.0 + 5.0), h2(idf * 2.3 + seed * 19.0 + 11.0), h2(idf + 77.0 + seed));
      float busy = vF0.a; if (mRooms == 1) r.x = mix(r.x, h2(vec2(floor(idf.x * 0.2 + r.x * 0.3), idf.y) + seed * 53.0), 0.72); // offices: cleaners and late shifts light up a whole stretch of a floor
      float on = mix(busy, step(r.x, busy), even); float lit = on * uNight + (mRooms == 1 ? 0.45 : 0.06) * step(r.x, 0.7) * uDay * 0.3;
      vec3 lamp = r.w < 0.55 ? vec3(1.0, 0.8, 0.56) : r.w < 0.8 ? vec3(1.0, 0.92, 0.78) : r.w < 0.93 ? vec3(0.86, 0.94, 1.0) : vec3(0.7, 0.62, 1.0); if (mRooms == 1) lamp = mix(vec3(1.0, 0.95, 0.86), vec3(0.86, 0.94, 1.0), step(0.5, h1(seed * 33.0 + id.y * 0.37))); lamp = mix(vec3(0.97, 0.86, 0.7), lamp, even) * (mRooms == 1 ? 0.6 + 0.5 * r.z : 0.2 + 1.25 * r.z * r.z);
      gF0 = vF0.rgb; vec3 thru = vThru.rgb; vec3 room = vec3(0.3, 0.27, 0.22); float zz = 0.5, blind = 0.0; vec3 cloth = vec3(0.8, 0.77, 0.7); 
      if (pane > 0.004) {
        if (far < 0.98) { int k = int(r.y * 5.999), ri = mRooms == 0 ? homeR[k] : mRooms == 1 ? offR[k] : hotR[k]; float RW = max(P, 2.6); room = roomTex(vec2(p.x - P * 0.5, p.y - (H - 0.3) * 0.5), rd * vec3(1.0, 1.0, RW / 3.4), vec3(P, H - 0.3, 4.5 * RW / 3.4), roomRect(ri), 5.0 * RW / 3.4, r.z > 0.5 ? 1.0 : -1.0, gx, gy, zz).rgb; zz /= 4.5 * RW / 3.4; }
        room = mix(room, vec3(0.3, 0.27, 0.22), far);
        // curtains, roller blinds and slats
        vec2 q = vec2((pg.x + par.x * 0.05 - ox) / wide, (pg.y + par.y * 0.05 - y0) / (y1 - y0)); float hb = r.z * 0.999, hv = fract(r.y * 13.7); float b;
        if (mRooms == 1) { b = hb < 0.45 ? smoothstep(-0.02, 0.02, q.y - (1.0 - 0.75 * hv)) : 0.0; cloth = vec3(0.72, 0.73, 0.72) * (0.86 + 0.14 * mix(sin(pg.y * 90.0), 0.0, smoothstep(0.008, 0.04, fw.y))); }
        else if (hb < 0.34) { float cwd = 0.13 + 0.24 * hv, e = min(q.x, 1.0 - q.x); b = smoothstep(0.012, -0.012, e - cwd); float fo = sin(q.x * wide * 38.0 + r.x * 9.0) * (1.0 - smoothstep(0.02, 0.08, fw.x)); cloth = mix(vec3(0.8, 0.77, 0.7), r.w < 0.5 ? vec3(0.55, 0.3, 0.24) : vec3(0.3, 0.42, 0.45), step(0.6, hv)) * (0.82 + 0.18 * fo); }
        else if (hb < 0.62) { b = smoothstep(-0.01, 0.01, q.y - (1.0 - 0.85 * hv)); cloth = vec3(0.82, 0.8, 0.74) * (0.84 + 0.16 * mix(sin(pg.y * 130.0), 0.0, smoothstep(0.006, 0.03, fw.y))); } else if (hb < 0.72) { b = 0.85; cloth = vec3(0.85, 0.84, 0.8) * (0.9 + 0.1 * sin(q.x * wide * 50.0)); } else b = 0.0;
        blind = mix(mRooms == 1 ? 0.22 : 0.34, b, even * (1.0 - far)); if (cw || style == 3) blind *= 1.0 - span;
        vec3 inside = room * (uDay * 0.2 * (1.25 - 0.8 * zz) + lit * 1.15 * lamp + 0.008 * uNight); gEmit = (inside * (1.0 - blind) + cloth * blind * lamp * lit * 0.55) * thru * pane * (1.0 - span);
        gAlb = mix(gAlb, cloth * thru * 0.62 * blind, pane);
        if (cw) gAlb = mix(gAlb, gF0 * 0.35, span * pane); gGl = pane * mix(1.0, 0.85, span);
        // every pane hangs a little differently and is not quite flat; glass louvres lean
        vec2 pid = vec2(floor(W.x / (wide / nv)), id.y) + seed * 41.0; float calm = 1.0 / (1.0 + 7.0 * L * L); vec2 tilt = (vec2(h2(pid), h2(pid + 9.0)) - 0.5) * (cw ? 0.008 : 0.014) + (cw ? 0.0016 : 0.003) * vec2(sin(p.y * 2.3 + pid.x * 9.0), sin(p.x * 3.1 + pid.y * 7.0));
        if (jal) { float sl = mod(pg.y, 0.11) / 0.11; tilt.y += 0.45 * (1.0 - smoothstep(0.02, 0.07, fw.y)); float gap = pulse(pg.y, 0.11, 0.0, 0.018, fw.y); gGl *= 1.0 - gap * 0.8; gAlb = mix(gAlb, vec3(0.05), gap * pane * 0.7); gEmit *= 0.75 - 0.3 * sl; }
        gNrm = mix(gNrm, vec3(tilt * calm, 1.0), min(1.0, pane + frame)); gRough = mix(gRough, 0.055 + min(L * 0.05, 0.12), pane);
      } else gNrm = mix(gNrm, vec3(0.0, 0.0, 1.0), min(1.0, frame));
      gRough = mix(gRough, 0.45, clamp(frame, 0.0, 1.0));
      if (style == 4) { float sb = pulse(y, H, H - 0.24, H, fw.y); gAlb = mix(gAlb, colA * 0.95, sb); gGl *= 1.0 - sb; gEmit *= 1.0 - sb; }
    }
  } else if (style == 5) {
    // ---------- shop glass ----------
    float UW = vFac.x, xo = vFac.y, yT = vFac.z, yB = vFac3.x, qW = vFac3.y; int kind = int(vFac3.z + 0.5) & 3; bool door = kind == 1 || kind == 2; vec2 p = vec2(W.x, W.y); float ff = door ? 0.085 : 0.05, nM = door ? (kind == 2 ? 2.0 : 1.0) : max(1.0, floor(qW / 1.75 + 0.5));
    float yy0 = door ? 0.15 : yB, tr = yT - (door ? yT - 2.42 : 0.62), hasT = step(2.0, yT - yB); float inn = boxc(p.x, ff, qW - ff, fw.x) * boxc(p.y, yy0 + (door ? 0.24 : ff), yT - ff, fw.y);
    float mv = nM > 1.5 ? pulse(p.x + 0.03, qW / nM, 0.0, door ? 0.13 : 0.06, fw.x) : 0.0, mh = hasT * boxc(p.y, tr - 0.03, tr + 0.03, fw.y); if (door) mh = max(mh, boxc(p.y, 1.0, 1.06, fw.y) * 0.9);
    float pane = inn * (1.0 - mv) * (1.0 - mh), frame = 1.0 - pane; vec3 fc = colA * (0.85 + 0.3 * g3.r) * (1.0 - 0.35 * smoothstep(0.5, 0.0, p.y - yy0) * g1.r); gAlb = fc * frame; gRough = 0.42; gNrm = vec3((boxc(p.x, 0.0, ff, 0.02) - boxc(p.x, qW - ff, qW, 0.02)) * -0.3, 0.0, 1.0);
    if (door) { float leaf = qW / nM, lx = mod(p.x, leaf); if (kind == 2 && p.x > leaf) lx = leaf - lx; else if (kind == 2) lx = lx; float hx = kind == 2 ? leaf - 0.2 : 0.17; float hd = boxc(lx, hx, hx + 0.035, fw.x) * boxc(p.y, 0.85, 1.4, fw.y); gAlb = mix(gAlb, vec3(0.62), hd); gRough = mix(gRough, 0.25, hd); pane *= 1.0 - hd; }
    // the room, and the goods in front of it
    float zz, RH = 3.0, sc = UW / 8.0; vec2 pr = vec2(xo + p.x - UW * 0.5, p.y - 0.15 - RH * 0.5); int ri = mWall, ci = mGlass; float fl = h1(seed * 13.0) > 0.5 ? 1.0 : -1.0; vec4 room = roomTex(pr, rd, vec3(UW, RH, 7.0), shopRect(ri), 9.0, fl, gx, gy, zz); vec3 inside = room.rgb; float hrs = vFac3.w, late = hrs > 0.5 ? smoothstep(hrs - 0.02, hrs + 0.05, uHour < 6.0 ? uHour + 24.0 : uHour) * step(12.0, uHour < 6.0 ? uHour + 24.0 : uHour) : 0.0;
    float open = 1.0 - late, bright = uDay * 0.2 + uNight * mix(0.1, 0.95, open) + 0.07 * open; inside *= bright * (1.0 + 0.8 * uDay * exp(-zz * 1.1)); vec3 front = vec3(0.0); float fa = 0.0;
    if (!door && kind == 0) { // window deck with goods standing on it, 0.5 m behind the glass
      float zc = 0.5, zd = 0.95, td = rd.y < -0.001 ? (yB - p.y) / rd.y * rd.z : 1e3; vec2 q = p + par * zc; vec2 cu = vec2((xo + q.x) / UW, (q.y - yB) / (1.75 * max(0.8, min(1.15, sc)))); float cn = floor(UW / 8.8 + 0.5); 
      if (td < zd && zz > td) { vec3 dk = mix(vec3(0.55, 0.42, 0.3), vec3(0.8, 0.78, 0.74), step(0.5, h1(seed * 29.0))); inside = dk * (0.55 + 0.45 * smoothstep(zd, 0.0, td)) * (bright * 1.1 + uDay * 0.18); }
      if (cu.y > 0.0 && cu.y < 1.0 && td > zc) { vec4 R4 = cardRect(ci); vec4 k = textureGrad(uRooms, R4.xy + vec2(fl > 0.0 ? cu.x : 1.0 - cu.x, cu.y) * R4.zw, gx / vec2(UW, 1.75) * R4.zw, gy / vec2(UW, 1.75) * R4.zw); fa = clamp((k.a - 0.35) * 2.6, 0.0, 1.0); front = k.rgb * (bright * 1.15 + uDay * 0.32); }
      else if (cu.y < 0.0 && cu.y > -0.2) inside *= 0.7;
    }
    vec3 col = mix(inside, front, fa); gF0 = vec3(0.1, 0.105, 0.107); gGl = pane; gEmit = col * pane * 0.86; gSun = 1.0;
    // sun on the goods and on a pulled blind
    float sunIn = L3.z > 0.0 ? boxc(p.y + sunp.y * 0.5, yB, yT, 0.3) : 0.0; gAlb += front * 0.0 + pane * fa * front * 0.0; gEmit += pane * fa * front * directionalLights[0].color * sunIn * 0.05;
    vec2 tilt = (vec2(h2(vec2(floor(p.x / (qW / nM)), seed * 7.0)), h2(vec2(seed * 3.0, floor(p.x / (qW / nM))))) - 0.5) * 0.02 + 0.003 * vec2(sin(p.y * 2.1 + seed * 40.0), sin(p.x * 1.7 + seed * 20.0)); gNrm = mix(gNrm, vec3(tilt, 1.0), pane); gRough = mix(gRough, 0.05 + 0.1 * g3.r * g3.r * smoothstep(0.7, 0.0, p.y - yB), pane);
    // roller shutter: comes down at closing time
    if (late > 0.0) { float edge = mix(yT, 0.15, late), sv = smoothstep(edge - 0.01, edge + 0.01, p.y); float ph = fract(p.y / 0.085); vec3 sc3 = colB * (0.7 + 0.4 * g1.r) * (0.75 + 0.25 * mix(ph, 0.5, smoothstep(0.02, 0.08, fw.y))); sc3 *= 1.0 - 0.5 * age * max(0.0, g2.g - 0.45); gAlb = mix(gAlb, sc3, sv); gGl *= 1.0 - sv; gEmit *= 1.0 - sv; gNrm = mix(gNrm, vec3(0.0, cos(ph * 6.283) * 0.55 * (1.0 - smoothstep(0.02, 0.07, fw.y)), 1.0), sv); gRough = mix(gRough, 0.5, sv); }
  } else {
    // ---------- shop fronts: painted or tiled surrounds, fascias; closed shutters ----------
    vec3 nm = vec3(0.0, 0.0, 1.0); vec3 c = colA; float r = 0.6; vec2 q = W;
    if (style == 7) { float ph = fract(W.y / 0.085), e = 1.0 - smoothstep(0.02, 0.07, fw.y); c = colA * (0.75 + 0.35 * g1.r) * mix(0.88, 0.72 + 0.3 * ph, e); nm.y = cos(ph * 6.283) * 0.55 * e; r = 0.5; float rust = smoothstep(0.62, 0.8, g3.r) * smoothstep(1.4, 0.0, W.y) * age; c = mix(c, vec3(0.2, 0.09, 0.04), rust * 0.7); }
    else if (mGlass == 1) { float e = 1.0 - smoothstep(0.03, 0.09, max(fw.x, fw.y)); vec2 f = fract(q / 0.15), i = floor(q / 0.15); float j = pulse(q.x, 0.15, 0.0, 0.008, fw.x) + pulse(q.y, 0.15, 0.0, 0.008, fw.y); c = mix(colA * (0.88 + 0.24 * mix(0.5, h2(i + seed), e)), vec3(0.4, 0.38, 0.35), min(j, 1.0)); nm.xy = (vec2(h2(i), h2(i + 3.0)) - 0.5) * 0.05 * e; r = 0.18; }
    else if (mGlass == 5) { float e = 1.0 - smoothstep(0.02, 0.06, max(fw.x, fw.y)); vec2 i = floor(q / 0.05); float j = pulse(q.x, 0.05, 0.0, 0.006, fw.x) + pulse(q.y, 0.05, 0.0, 0.006, fw.y); c = mix(mix(colA, colB, mix(0.35, step(0.65, h2(i + seed)), e)) * (0.85 + 0.3 * mix(0.5, h2(i * 1.3), e)), vec3(0.45), min(j, 1.0)); r = 0.2; }
    else if (mGlass == 2) { float bd = 0.14, i = floor(q.x / bd), j = pulse(q.x, bd, 0.0, 0.01, fw.x); c = colA * (0.72 + 0.5 * texture2D(uGrime, vec2(q.x * 1.9 + h1(i) * 7.0, q.y * 0.09)).g) * (0.88 + 0.24 * h1(i + seed)) * (1.0 - 0.7 * j); r = 0.55; }
    else if (mGlass == 3) { float j = pulse(q.x, 1.2, 0.0, 0.015, fw.x); c = colA * (0.94 + 0.12 * g1.r) * (1.0 - 0.6 * j); r = 0.35; }
    else if (mGlass == 4) { c = wallTex(5, q, gx, gy, nm) * colA * 1.26; nm.z = 1.0; r = 0.4; }
    else { c = wallTex(mWall == 3 ? 0 : mWall, q + seed * 3.0, gx, gy, nm) * colA * 1.26; nm.z = 1.0; r = 0.7; }
    float foot = smoothstep(0.9, 0.0, W.y - 0.15 + (g3.r - 0.5) * 0.7), st = max(0.0, g2.g - 0.45) * 1.6; c *= mix(vec3(1.0), vec3(0.4, 0.37, 0.33), clamp(age * (0.7 * foot + 0.35 * st + 0.25 * max(0.0, g1.r - 0.5)), 0.0, 0.85)); gAlb = c; gRough = min(1.0, r + 0.25 * age * g3.r); gNrm = nm;
  }
  diffuseColor.rgb = gAlb;
`;

const LIGHT = `#include <lights_physical_fragment>
  material.diffuseContribution = material.diffuseColor = gAlb; material.specularColor = mix(vec3(0.04), gF0, gGl); material.specularColorBlended = material.specularColor; material.metalness = 0.0;`;

// the mirrored street replaces the part of the sky it hides
const MIRROR = `#include <lights_fragment_maps>
#ifndef FAC_LOW
  #ifndef HW_IRR
  #define HW_IRR 1.0
  #endif
  if (gGl > 0.02) { vec3 Nw = transformDirectionByInverseViewMatrix(normal, viewMatrix), Rw = reflect(V3, Nw); vec4 s = street(vWP, Rw, N3, T3, skyl, iblIrradiance * HW_IRR * 0.27 + 0.004, directionalLights[0].color * 0.32, Lw); radiance = mix(radiance, s.rgb, s.a * gGl * 0.92); }
#endif`;

const tag = (low) => 'facade-v4' + (low ? '-low' : '');

export function makeFacadeMaterial(tex, world) {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, metalness: 0 }); m.name = 'facade';
  const low = () => world.engine.qualityName === 'low' || hwPlain();
  const U = { uWallD: { value: tex.wallD }, uWallN: { value: tex.wallN }, uRooms: { value: tex.rooms }, uGrime: { value: tex.grime }, uNight: world.uniforms.uNight, uDay: world.uniforms.uDay, uHour: world.uniforms.uHour };
  m.userData.clBroad = true; // lamps on glass: see world/citylight.js
  m.userData.hooks = [(sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', VERT_PARS).replace('#include <fog_vertex>', VERT_MAIN);
    sh.fragmentShader = (low() ? '#define FAC_LOW\n' : '') + sh.fragmentShader.replace('#include <common>', PARS).replace('#include <map_fragment>', SURFACE)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = gRough;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = 0.0;')
      .replace('#include <normal_fragment_maps>', `{ vec3 n3 = normalize(vec3(gNrm.xy, max(gNrm.z, 0.05))); normal = normalize((viewMatrix * vec4(T3 * n3.x + vec3(0.0, n3.y, 0.0) + N3 * n3.z, 0.0)).xyz); }`)
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += gEmit;').replace('#include <lights_physical_fragment>', LIGHT).replace('#include <lights_fragment_maps>', MIRROR)
      .replace('#include <lights_fragment_end>', 'reflectedLight.directDiffuse *= gSun; reflectedLight.directSpecular *= gSun; { vec3 s = reflectedLight.directSpecular; reflectedLight.directSpecular = s / (1.0 + max(s.r, max(s.g, s.b)) / mix(10.0, 2.2, uNight)); }\n#include <lights_fragment_end>');
  }];
  m.customProgramCacheKey = () => tag(low());
  world.setupMaterial(m);
  return m;
}

// Trim, balconies, roofs and other plain coloured pieces get the same dirt, from their place in the world
export function weather(m, grime, { key, amount = 1, rust = 0 } = {}) {
  (m.userData.hooks ||= []).push((sh) => {
    sh.uniforms.uGrime = { value: grime };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vDP; varying vec3 vDN;').replace('#include <fog_vertex>', `#include <fog_vertex>
{ vec4 q = vec4(transformed, 1.0); vec3 n = objectNormal;
#ifdef USE_INSTANCING
q = instanceMatrix * q; n = mat3(instanceMatrix) * (n / max(vec3(dot(instanceMatrix[0].xyz, instanceMatrix[0].xyz), dot(instanceMatrix[1].xyz, instanceMatrix[1].xyz), dot(instanceMatrix[2].xyz, instanceMatrix[2].xyz)), 1e-5));
#endif
vDP = (modelMatrix * q).xyz; vDN = normalize(mat3(modelMatrix) * n); }`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D uGrime; varying vec3 vDP; varying vec3 vDN; float gDirt = 0.0;').replace('#include <color_fragment>', `#include <color_fragment>
{ vec3 a = abs(vDN); bool up = a.y > 0.6; vec2 q = up ? vDP.xz : vec2(a.x > a.z ? vDP.z : vDP.x, vDP.y); vec3 b = texture2D(uGrime, q * 0.071).rgb, d = texture2D(uGrime, up ? q * 0.31 : vec2(q.x * 0.29, q.y * 0.06)).rgb;
  gDirt = clamp((0.42 * max(0.0, b.r - 0.42) + (up ? 0.34 * d.r : 0.42 * max(0.0, d.g - 0.4)) + 0.3 * smoothstep(0.8, 0.0, vDP.y - 0.15) * d.r) * ${amount.toFixed(2)}, 0.0, 0.8); diffuseColor.rgb *= mix(vec3(1.0), vec3(0.4, 0.38, 0.34), gDirt) * (0.96 + 0.08 * d.b + 0.06 * (b.r - 0.5));${rust ? `
  if (!up) { float ru = smoothstep(0.6, 0.88, d.g * 0.6 + b.g * 0.35 + 0.22 * smoothstep(1.4, 0.0, vDP.y - 0.15)) * ${rust.toFixed(2)}; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.16, 0.062, 0.026) * (0.6 + 0.8 * b.r), ru); gDirt = max(gDirt, ru); }` : ''} }`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = min(1.0, roughnessFactor + gDirt * 0.4);');
  });
  m.customProgramCacheKey = () => 'weather-' + key;
  return m;
}
