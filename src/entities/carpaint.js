// One material for everything solid on a car (paint, chrome, rubber, lamps, seats, rims) and one for its glass, shared by all cars.
// What a spot is made of comes with the vertices (carbuild.js MAT), what differs from car to car (colour, dirt, which lamps are on) with
// the instance, so a whole street of cars needs two shaders and a handful of draw calls.
import * as THREE from 'three';
import { hwPh, hwPlain } from '../core/vendor-hooks.js';
import { makeAtlas } from './caratlas.js';

let atlas = null, tex = null;
export function carAtlas() { return (atlas ||= makeAtlas(typeof document === 'undefined' || !document.createElement ? null : (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }, hwPlain() ? 0.5 : 1)); }
function textures() {
  if (tex) return tex; const A = carAtlas(), L = A.lines, flip = new Uint8Array(L.data.length), row = L.width * 4; for (let y = 0; y < L.height; y++) flip.set(L.data.subarray(y * row, y * row + row), (L.height - 1 - y) * row);
  const lines = new THREE.DataTexture(flip, L.width, L.height); lines.minFilter = lines.magFilter = THREE.LinearFilter; lines.needsUpdate = true; lines.name = 'car lines';
  const pic = (cv, srgb) => { const t = cv ? new THREE.CanvasTexture(cv) : new THREE.DataTexture(new Uint8Array([90, 90, 90, 255]), 1, 1); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = hwPlain() ? 2 : hwPh() ? 4 : 8; t.needsUpdate = true; t.name = 'car pictures'; t.userData.hwS = t.userData.hwOwn = 1; return t; };
  return (tex = { lines: { value: lines }, color: { value: pic(A.color, true) }, light: { value: pic(A.light, false) }, plate: { value: A.plateStep } });
}
// the street around the camera as a small cube picture (carmirror.js); x = how much of it to use, y = brightness correction
export const MIRROR = { cube: { value: null }, on: { value: new THREE.Vector2(0, 1) } };

const VERT = `attribute vec4 cCol; attribute vec4 cMat; attribute vec4 iA; attribute vec4 iB; attribute vec4 iC; attribute vec4 iD; attribute vec4 iE;
uniform float cPlate; varying vec4 cvCol; varying vec3 cvPos; varying vec2 cvUv; flat varying vec4 cvMat; flat varying vec4 cvA; flat varying vec4 cvB; flat varying vec4 cvC; flat varying vec4 cvD; flat varying vec4 cvE;`;
const VERT_MAIN = `cvCol = cCol; cvMat = cMat; cvPos = position; cvUv = uv; cvA = iA; cvB = iB; cvC = iC; cvD = iD; cvE = iE; if ( cMat.w > 0.59 && cMat.w < 0.66 ) cvUv.y += iE.y * cPlate; // every car its own number plate`;
const FRAG = `uniform sampler2D cColor; uniform sampler2D cLight; uniform sampler2D cLines; uniform samplerCube cCube; uniform vec2 cMirror;
varying vec4 cvCol; varying vec3 cvPos; varying vec2 cvUv; flat varying vec4 cvMat; flat varying vec4 cvA; flat varying vec4 cvB; flat varying vec4 cvC; flat varying vec4 cvD; flat varying vec4 cvE;
vec3 cHash( vec3 p ) { p = fract( p * vec3( 0.1031, 0.1030, 0.0973 ) ); p += dot( p, p.yxz + 33.33 ); return fract( ( p.xxy + p.yxx ) * p.zyx ); }
float cNoise( vec2 p ) { vec2 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f ); return mix( mix( cHash( vec3( i, 1.0 ) ).x, cHash( vec3( i + vec2( 1.0, 0.0 ), 1.0 ) ).x, f.x ), mix( cHash( vec3( i + vec2( 0.0, 1.0 ), 1.0 ) ).x, cHash( vec3( i + 1.0, 1.0 ) ).x, f.x ), f.y ); }
// what the street mirror shows in a direction; the ground right beside the car lies in the car's own shade
vec3 cStreet( vec3 r, float lod, vec3 at ) { vec3 c = textureLod( cCube, r, lod ).rgb * cMirror.y; float t = at.y / max( - r.y, 0.02 ); return c * mix( 1.0, smoothstep( - 0.1, 1.5, t * length( r.xz ) ) * 0.75 + 0.25, step( r.y, 0.0 ) ); }
`;
const FADE = `if ( cvE.x < 1.0 ) { vec2 q = mod( floor( gl_FragCoord.xy ), 4.0 ), h = mod( q, 2.0 ), g = floor( q * 0.5 ); float b = ( 4.0 * mod( 2.0 * h.x + 3.0 * h.y, 4.0 ) + mod( 2.0 * g.x + 3.0 * g.y, 4.0 ) + 0.5 ) / 16.0; if ( cvE.x > 0.0 ? b > cvE.x : b <= - cvE.x ) discard; } // soft change between two levels of detail
`;
const SURFACE = `${FADE}int cKind = int( cvMat.z * 16.0 + 0.5 ), cLamp = int( cvMat.w * 16.0 + 0.5 ); vec3 cBase = cvCol.rgb * cvCol.rgb; float cRough = cvMat.x, cMetal = cvMat.y, cCoat = 0.0, cAo = cvCol.a, cFlake = 0.0, cPix = length( fwidth( cvPos ) );
vec4 cPic = texture2D( cColor, cvUv ), cGlow = texture2D( cLight, cvUv ); float cAge = min( cvE.z, 1.0 );
if ( cKind == 1 || cKind == 5 || cKind == 6 ) {
  vec4 l = texture2D( cLines, cvUv ); float w = clamp( cPix * 5.0, 0.002, 0.3 ), two = cKind == 5 ? 1.0 : cKind == 1 ? 1.0 - smoothstep( 0.5 - w, 0.5 + w, l.a ) : 0.0; vec3 p = mix( cvA.rgb, cvB.rgb, two );
  float camo = step( cvA.a, - 0.5 ); if ( camo > 0.5 ) { // army: matt, big soft patches in three colours, the same on every side of the body
    vec3 q = cvPos * 0.62 + cvB.a * 11.0; vec2 h = vec2( q.z + q.x * 0.6, q.y * 1.3 - q.x * 0.8 ), o = vec2( cNoise( h * 2.1 ), cNoise( h * 2.1 + 9.7 ) ) * 1.1; float a = cNoise( h + o ), b = cNoise( h * 1.15 - o + 5.3 ), e = 0.012 + cPix * 0.8;
    if ( cKind == 1 ) p = mix( mix( p, cvB.rgb, smoothstep( 0.55 - e, 0.55 + e, a ) ), vec3( 0.021, 0.022, 0.018 ), smoothstep( 0.64 - e, 0.64 + e, b ) ); }
  cMetal = mix( cvA.a, cvA.a * 0.3, two ) * ( 1.0 - camo ) + cMetal * 0.4; cRough = mix( 0.36, 0.42, cMetal ) + 0.12 * cAge; cCoat = 1.0; cFlake = cMetal; if ( camo > 0.5 ) { cCoat = 0.0; cFlake = 0.0; cRough = 0.8; }
  if ( cKind == 1 ) { // gaps between doors, bonnet and wings: always at least a dark hairline, thinner and paler with distance
    vec3 q = ( l.rgb - 0.5 ) * 0.24, d = abs( q ), f = fwidth( q ); float m = min( d.r, min( d.g, d.b ) ), e = clamp( m == d.r ? f.r : m == d.g ? f.g : f.b, 0.0008, 0.05 ), g = clamp( ( min( m + e * 0.5, 0.0026 ) - max( m - e * 0.5, - 0.0026 ) ) / e, 0.0, 1.0 ); // the part of this pixel that a gap of 5 mm covers
    p *= 1.0 - 0.95 * g; cCoat *= 1.0 - g; cMetal *= 1.0 - g; cAo *= 1.0 - 0.6 * g; p *= 1.0 - 0.16 * ( 1.0 - smoothstep( 0.002, 0.008, m ) ) * step( e, 0.003 );
  }
  if ( cKind == 6 ) { p = mix( p, cPic.rgb, cPic.a ); cMetal *= 1.0 - cPic.a; cFlake = cMetal; }
  cBase *= p;
} else if ( cKind == 2 ) cCoat = 1.0; else if ( cKind == 3 ) cBase *= cPic.rgb; else if ( cKind == 4 ) { cBase *= cPic.rgb; cCoat = 1.0; }
{ // road dirt: most of it low down and behind the wheels, a thin film of dust on top
  float n = cNoise( cvPos.zy * vec2( 2.3, 6.0 ) + cvB.a * 37.0 ) * 0.5 + cNoise( cvPos.zy * vec2( 9.0, 21.0 ) ) * 0.3 + cNoise( cvPos.zy * 90.0 ) * 0.2, h = saturate( ( 0.78 - cvPos.y ) / 0.66 ), k = cvB.a * ( h * h * ( 0.55 + 0.6 * n ) + 0.07 * n ); k = cLamp == 0 || cLamp == 10 ? k : k * 0.3; cBase = mix( cBase, vec3( 0.2, 0.172, 0.135 ), k ); cRough = mix( cRough, 0.9, k ); cCoat *= 1.0 - 0.85 * k; cMetal *= 1.0 - k;
}
if ( cvE.z > 1.5 ) { cBase = mix( cBase * 0.05, vec3( 0.035, 0.024, 0.018 ), cNoise( cvPos.zy * 9.0 + cvPos.x * 5.0 ) * 0.7 ); cCoat = 0.0; cMetal *= 0.25; cRough = 0.93; cFlake = 0.0; } // burnt out
diffuseColor.rgb *= cBase;
`;
const LAMPS = `if ( cLamp > 0 ) {
  float side = cvPos.x > 0.0 ? cvC.z : cvC.w; vec3 amber = vec3( 1.0, 0.36, 0.03 ), red = vec3( 1.0, 0.018, 0.01 ), e = vec3( 0.0 );
  if ( cLamp == 1 ) e = vec3( 1.0, 0.93, 0.82 ) * cGlow.r * cvC.x * 26.0 + vec3( 0.88, 0.95, 1.0 ) * cGlow.g * cvC.y * 5.5 + amber * cGlow.b * side * 11.0;
  else if ( cLamp == 2 ) e = red * ( cGlow.r * cvD.x * 3.4 + cGlow.g * cvD.y * 12.0 ) + amber * cGlow.b * side * 10.0;
  else if ( cLamp == 3 ) e = red * cvD.y * 11.0; else if ( cLamp == 4 ) e = vec3( 1.0, 0.02, 0.012 ) * mod( cvD.w, 2.0 ) * 26.0; else if ( cLamp == 5 ) e = vec3( 0.03, 0.12, 1.0 ) * floor( cvD.w * 0.5 ) * 30.0;
  else if ( cLamp == 6 ) e = ( cGlow.r + cGlow.g > 0.02 ? cGlow.rgb : vec3( 1.0, 0.6, 0.2 ) ) * cvE.w * 1.6; else if ( cLamp == 7 ) e = amber * side * 9.0; else if ( cLamp == 8 ) e = vec3( 1.0, 0.95, 0.88 ) * cvD.z * 9.0;
  else if ( cLamp == 10 ) e = cPic.rgb * cvD.x * 0.22; else if ( cLamp == 11 ) e = cGlow.rgb * cvE.w * 0.55; else if ( cLamp == 12 ) e = red * ( cvD.x * 2.6 + cvD.y * 9.0 );
  if ( cLamp == 2 && cvD.z > 0.0 ) e += vec3( 1.0, 0.95, 0.88 ) * smoothstep( 0.35, 0.6, min( cPic.g, cPic.b ) ) * cvD.z * 7.0;
  if ( cLamp == 1 || cLamp == 4 || cLamp == 5 ) cBase = cBase; totalEmissiveRadiance += e * step( cvE.z, 1.5 );
}
`;
const REFLECT = `
#if defined( USE_ENVMAP ) && defined( RE_IndirectSpecular )
{
  vec3 cAt = cameraPosition - ( vec4( vViewPosition, 0.0 ) * viewMatrix ).xyz; cAt.y = max( 0.02, cvPos.y );
  #ifdef USE_CLEARCOAT
  if ( cMirror.x > 0.0 && cCoat > 0.01 ) clearcoatRadiance = mix( clearcoatRadiance, cStreet( transformDirectionByInverseViewMatrix( reflect( - geometryViewDir, geometryClearcoatNormal ), viewMatrix ), 1.0 + 9.0 * material.clearcoatRoughness, cAt ), cMirror.x );
  #endif
  if ( cMirror.x > 0.0 ) radiance = mix( radiance, cStreet( transformDirectionByInverseViewMatrix( reflect( - geometryViewDir, geometryNormal ), viewMatrix ), 0.4 + 7.5 * sqrt( material.roughness ), cAt ), cMirror.x * ( 1.0 - smoothstep( 0.35, 0.6, material.roughness ) ) );
}
#endif
`;

function share(m, key, glass) {
  const T = textures(); m.userData.hooks = [(s) => {
    Object.assign(s.uniforms, { cColor: T.color, cLight: T.light, cLines: T.lines, cPlate: T.plate, cCube: MIRROR.cube, cMirror: MIRROR.on });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + VERT).replace('#include <begin_vertex>', '#include <begin_vertex>\n' + VERT_MAIN);
    let f = s.fragmentShader.replace('#include <common>', '#include <common>\n' + FRAG).replace('#include <lights_fragment_end>', REFLECT + '#include <lights_fragment_end>');
    if (glass) f = f.replace('#include <color_fragment>', '#include <color_fragment>\n' + FADE + 'float cCoat = 0.0; diffuseColor.rgb *= cvCol.rgb * cvCol.rgb;').replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = 0.035 + 0.12 * cvB.a * cNoise( cvPos.zy * 5.0 );')
      .replace('#include <opaque_fragment>', `{ // reflection on top of a tinted view through; from inside hardly any reflection
  float c = 1.0 - saturate( dot( geometryNormal, geometryViewDir ) ), F = 0.04 + 0.96 * c * c * c * c * c, a = cvCol.a; outgoingLight *= gl_FrontFacing ? 1.0 : 0.25; if ( cvE.z > 1.5 ) { a = 0.9; outgoingLight *= 0.1; } diffuseColor.a = a + ( 1.0 - a ) * F * ( gl_FrontFacing ? 1.0 : 0.25 ); }
#include <opaque_fragment>`);
    else f = f.replace('#include <color_fragment>', '#include <color_fragment>\n' + SURFACE).replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = cRough;').replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = cMetal;')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nif ( cFlake > 0.05 && cPix < 0.004 ) normal = normalize( normal + ( cHash( floor( cvPos * 700.0 ) ) - 0.5 ) * 0.34 * cFlake * ( 1.0 - smoothstep( 0.0012, 0.004, cPix ) ) ); // metal flakes, seen close up')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n' + LAMPS)
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\n#ifdef USE_CLEARCOAT\nmaterial.clearcoat = cCoat; material.clearcoatF0 = vec3( 0.065 ); material.clearcoatRoughness = 0.045 + 0.16 * cAge * cAge + 0.1 * cvB.a;\n#else\nif ( cCoat > 0.0 ) { material.roughness = mix( material.roughness, 0.16, cCoat * 0.8 ); }\n#endif')
      .replace('#include <aomap_fragment>', '#include <aomap_fragment>\nreflectedLight.indirectDiffuse *= cAo; reflectedLight.indirectSpecular *= cAo;\n#ifdef USE_CLEARCOAT\nclearcoatSpecularIndirect *= 0.4 + 0.6 * cAo;\n#endif');
    s.fragmentShader = f;
  }]; m.customProgramCacheKey = () => key; return m;
}
// lean: cars without the second, clear layer of lacquer (Low quality and phones)
export function makeCarMaterials(world, lean) {
  const car = share(new THREE.MeshPhysicalMaterial({ roughness: 1, metalness: 1, clearcoat: lean ? 0 : 1, clearcoatRoughness: 0.05 }), 'car1', false); car.name = 'car';
  const glass = share(new THREE.MeshStandardMaterial({ roughness: 0.04, metalness: 0, transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendEquation: THREE.AddEquation }), 'carglass1', true); glass.name = 'carglass';
  world.setupMaterial(car); world.setupMaterial(glass); return { car, glass };
}

// ---------- colours ----------
// What stands on a real street: four of five cars are white, black, grey or silver. [colour, share, how metallic]
const MIX = [['#eceae4', 17, 0.05], ['#e2e3e2', 7, 0.3], ['#0b0c0e', 15, 0.3], ['#15171b', 6, 0.55], ['#4a4e54', 9, 0.6], ['#2f3338', 7, 0.6], ['#6f757c', 5, 0.65], ['#a9aeb3', 9, 0.72], ['#8e959b', 4, 0.72], ['#16284a', 5, 0.55], ['#27456f', 3, 0.5], ['#8c1519', 4, 0.35], ['#5c1018', 2, 0.5], ['#23392e', 1.5, 0.5], ['#6c6450', 1.5, 0.55], ['#b9ac93', 1.5, 0.6], ['#5b2f1a', 1, 0.55], ['#a7480f', 1, 0.45], ['#3d6b86', 1.5, 0.5]];
const WORK = [['#eceae4', 70, 0.02], ['#a9aeb3', 8, 0.6], ['#0b0c0e', 6, 0.2], ['#16284a', 7, 0.3], ['#4a4e54', 6, 0.5], ['#8c1519', 3, 0.1]], FAST = [['#9e1216', 20, 0.3], ['#0b0c0e', 13, 0.3], ['#eceae4', 11, 0.1], ['#c2460c', 9, 0.4], ['#d0a10e', 9, 0.25], ['#4a4e54', 10, 0.6], ['#a9aeb3', 8, 0.72], ['#123a7a', 9, 0.5], ['#0f5c66', 5, 0.5], ['#2f6b2c', 4, 0.4]];
const PASTEL = [['#5fb0a8', 5, 0], ['#d9828a', 4, 0], ['#7fa6c9', 4, 0], ['#d8c07a', 3, 0], ['#0b0c0e', 3, 0], ['#8c1519', 4, 0], ['#c9d3c0', 2, 0]];
const ONLY = { ambulance: '#f2f2ee', fireengine: '#a8141a', sweeper: '#e07a18', taxi: '#f7b500', police: '#eceae4', swat: '#12161d', bus: '#e6e6e2', jeep: '#4c5237', mtruck: '#474d33', tank: '#4e5438' }, POOL = { van: WORK, truck: WORK, muscle: FAST, coupe: FAST, ferrari: FAST, concept: FAST, classic: PASTEL };
const ARMY = Object.fromEntries(['jeep', 'mtruck', 'tank'].map((t) => [t, new THREE.Color(ONLY[t]).getHex()]));
const draw = (list, r = Math.random()) => { let s = 0; for (const c of list) s += c[1]; r *= s; for (const c of list) if ((r -= c[1]) <= 0) return c[0]; return list[0][0]; };
export const pickPaint = (type) => ONLY[type] || draw(POOL[type] || MIX);
export const PAINTS = MIX.flatMap(([c, n]) => Array(Math.max(1, Math.round(n / 2))).fill(c));
const METAL = new Map([...MIX, ...WORK, ...FAST, ...PASTEL, ['#f7b500', 0, 0], ['#12161d', 0, 0.2], ['#e6e6e2', 0, 0]].map(([c, , m]) => [new THREE.Color(c).getHex(), m])), _hsl = {};
function metallic(c) { const m = METAL.get(c.getHex()); if (m !== undefined) return m; c.getHSL(_hsl); return _hsl.l > 0.75 ? 0.05 : _hsl.s < 0.12 ? 0.6 : _hsl.l > 0.45 ? 0.2 : 0.42; }

// The paint of one car. Looks like a material to the code that resprays, burns or describes cars, but is only a few numbers.
export class CarPaint {
  constructor(type, hex, second) { this.color = new THREE.Color(hex || 0xffffff); this.second = new THREE.Color(second || 0xf2f0ea); this.type = type; this.metalness = 0; this.roughness = 0.4; this.clearcoat = 1; this.clearcoatRoughness = 0.05; this.normalScale = { setScalar() {} }; this.userData = {}; this.a = new Float32Array(4); this.b = new Float32Array(4); this.hex = -1; this.plate = Math.floor(Math.random() * 8); wear(this, type); }
  dispose() {}
  refresh() { // numbers for the instance buffers
    const c = this.color, h = c.getHex(); if (h !== this.hex) { this.hex = h; this.metal = metallic(c); } this.a[0] = c.r; this.a[1] = c.g; this.a[2] = c.b; this.a[3] = ARMY[this.type] === h ? -1 : this.metal; const s = this.second; // -1: camouflage, gone after a respray
    this.b[0] = s.r; this.b[1] = s.g; this.b[2] = s.b; this.b[3] = this.userData.hwDU ? this.userData.hwDU.value : 0; this.wear = this.userData.hwB && this.clearcoat === 0 ? 2 : Math.min(1, this.userData.hwAg || 0); return this;
  }
}
// how old and how dirty: most cars are fairly clean, a few have dull paint and dusty sills
export function wear(p, type) {
  const own = type === 'police' || type === 'taxi' || type === 'swat' || type === 'bus' || type === 'ambulance' || type === 'fireengine', q = Math.random(), a = own ? q * 0.3 : q < 0.6 ? q * 0.35 : q, d = own ? Math.random() * 0.18 : Math.random() < 0.4 ? 0.02 : 0.08 + Math.random() * Math.random() * 0.75;
  p.userData.hwDU = { value: type === 'van' || type === 'truck' || type === 'pickup' ? Math.min(0.85, d * 1.4) : d }; p.userData.hwAg = a; p.userData.hwB = 0; if (type === 'jeep' || type === 'mtruck' || type === 'tank') { p.userData.hwAg = 1; p.userData.hwDU.value = 0.35 + 0.3 * Math.random(); } // flat army paint, dusty
  p.clearcoat = 1;
}
