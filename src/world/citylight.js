// Brings the baked town light (citylight-bake.js) into the shader that every lit thing shares. One pair of textures for all of them, no extra
// shader variants, no moving lamps: each spot looks up how much sky it sees, what the lamps throw on it and from where, and whether distant
// buildings stand in the sun. Works for ground, walls, cars and people alike because it only needs a position and a direction.
import * as THREE from 'three';
import { hwPh } from '../core/vendor-hooks.js';
import { HWX } from '../core/hooks.js';
import { LightBake, LIGHT_MAX, OFF_MAX, HIGH_MAX, TOP_MAX } from './citylight-bake.js';
import { AREA, fillBake } from './citylight-town.js';
import { districtOf } from './citygen.js';
import { smooth } from '../core/utils.js';
import { LEAN_END, LEAN_MAPS, armOnce, leanBegin, leanPars, leanWet, softShadow } from './leanlight.js';

const PARS = `
uniform highp sampler2DArray clMap; uniform sampler2D clSun; uniform vec4 clBox; uniform vec4 clK; uniform vec4 clWet;
uniform vec3 clEnv; uniform vec3 clGrd; uniform vec3 clWal; uniform vec3 clBou; uniform vec3 clIn; uniform float clFill; uniform vec3 clDrift;
// every lamp comes on at its own moment while clK.y goes from 0 to 1
float clLamp( vec2 p ) { float a = 0.5 + 0.5 * sin( p.x * 0.093 + sin( p.y * 0.031 ) * 2.0 ) * sin( p.y * 0.087 + 1.3 ); return smoothstep( a * 0.75, a * 0.75 + 0.2, clK.y ); }
float clHash( vec2 p ) { vec3 q = fract( vec3( p.xyx ) * 0.1031 ); q += dot( q, q.yzx + 33.33 ); return fract( ( q.x + q.y ) * q.z ); }
float clNoise( vec2 p ) { vec2 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f ); return mix( mix( clHash( i ), clHash( i + vec2( 1.0, 0.0 ) ), f.x ), mix( clHash( i + vec2( 0.0, 1.0 ) ), clHash( i + vec2( 1.0, 1.0 ) ), f.x ), f.y ); }
// Shadows of the clouds, some hundred metres wide, drifting over town, beach and sea: 1 in the sun, less below a cloud. Three sines instead of a picture. clK.w: how strong
float clCloud( vec2 p ) { p = p * 0.0074 + clDrift.xy; float c = sin( p.x + 1.7 * sin( p.y * 0.83 ) ) * sin( p.y * 1.13 + 0.4 * p.x ); return 1.0 - clK.w * smoothstep( 0.12, 0.52, c ); }
// how much of the skyline still stands above height y
float clAbove( float y, float a ) { return max( 0.0, 1.0 - max( y - 0.4, 0.0 ) * a * a * 0.25 ); }
// a mirror in the street does not show sky everywhere: below the skyline it shows house walls, below the horizon the ground
vec3 clMirror( vec3 sky, vec3 r, float rough, vec4 v, float up, vec3 ground, vec3 walls ) {
  float c = clamp( v.r + dot( v.gb * 2.0 - 1.0, r.xz / max( length( r.xz ), 0.05 ) ), 0.02, 1.0 ); c = 1.0 / ( 1.0 + ( 1.0 / c - 1.0 ) * up * up );
  float s = sqrt( max( 0.0, 1.0 - c ) ), w = 0.05 + 0.55 * rough, k = smoothstep( s - w, s + w * min( 1.0, s * 3.0 ) + 0.001, r.y );
  return mix( mix( ground, walls, smoothstep( - w, w * 0.6, r.y ) ), sky, k );
}
`;
// before the lights: look the spot up
const LOOKUP = `
vec3 clP = cameraPosition - ( vec4( vViewPosition, 0.0 ) * viewMatrix ).xyz, clN = ( vec4( geometryNormal, 0.0 ) * viewMatrix ).xyz, clF = ( vec4( nonPerturbedNormal, 0.0 ) * viewMatrix ).xyz;
vec2 clQ = clP.xz + clF.xz * 1.8, clUv = ( clQ - clBox.xy ) * clBox.zw; // a little in front of the surface: walls ask the street, not the house behind them
vec4 clV = texture( clMap, vec3( clUv, 0.0 ) ); clV.r = mix( 1.0, clV.r, clK.x ); clV.gb = mix( vec2( 0.5 ), clV.gb, clK.x );
vec2 clS = texture2D( clSun, ( clP.xz + clF.xz * 3.0 - clBox.xy ) * clBox.zw ).rg; float clTop = clS.r * clS.r * ${TOP_MAX}.0 - 2.5;
float clFar = mix( 1.0, smoothstep( clTop - 0.8, clTop + 1.4, clP.y ), clK.z ); // sun or shadow where the shadow maps end
vec3 clGlow = vec3( 0.0 );
`;
// after the real lights: all lamps, windows and signs of the town as one light from the right side
const LAMPS = `
#if defined( RE_Direct ) && defined( STANDARD )
if ( clK.y > 0.001 ) {
  vec4 l = texture( clMap, vec3( clUv, 1.0 ) ), o = texture( clMap, vec3( clUv, 2.0 ) ); vec2 ho = ( o.rg - 0.5 ) * ${2 * OFF_MAX}.0, lp = clQ + ho; float ly = l.a * ${HIGH_MAX}.0;
  vec3 e = l.rgb * l.rgb * l.rgb * ${LIGHT_MAX}.0 * clLamp( lp ), t = vec3( lp.x - clP.x, ly - clP.y, lp.y - clP.z );
  float hh = dot( ho, ho ), d0 = hh + ( ly - 1.2 ) * ( ly - 1.2 ) + 1.2, d1 = dot( t, t ) + 1.2, q = inversesqrt( d1 ), c0 = ( ly - 1.2 ) * inversesqrt( d0 ), street = smoothstep( 4.6, 6.2, ly );
  float k = min( d0 / d1, 3.4 ) * mix( 1.0 / ( 1.0 + 0.07 * max( 0.0, clP.y - ly - 0.8 ) * max( 0.0, clP.y - ly - 0.8 ) ), smoothstep( 0.02, 0.5, t.y * q ) / max( smoothstep( 0.02, 0.5, c0 ), 0.25 ), street ); // brighter towards the lamp, dark above it
  directLight.color = e * k * ( 0.3 + 0.7 * o.b ); directLight.direction = normalize( ( viewMatrix * vec4( t, 0.0 ) ).xyz ); directLight.visible = true;
  #ifdef CL_BROAD
  float clR = material.roughness; material.roughness = max( clR, 0.38 ); // where the lamp stands is only known to about two metres: as a sharp point it turned whole window panes white
  #endif
  RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
  #ifdef CL_BROAD
  material.roughness = clR;
  #endif
  clGlow = e * ( 0.09 + clFill + 0.26 * ( 0.5 - 0.5 * clN.y ) + 0.36 * ( 1.0 - o.b ) ) / ( 1.0 + 0.012 * max( clP.y, 0.0 ) * max( clP.y, 0.0 ) ); // what lit ground and walls send on
  clGlow += vec3( 0.42, 0.37, 0.34 ) * clFill * clK.y; // people keep a little light on the side that faces away from the lamps
}
#endif
`;
// sky light with shape: less of it in street canyons, instead what sunlit ground and walls around throw back
const SHAPE = `
irradiance += clGlow + clIn;
#if defined( USE_ENVMAP ) && defined( STANDARD )
{
  float up = clAbove( clP.y, clV.a ), c = clamp( clV.r + 0.785 * dot( clV.gb * 2.0 - 1.0, clN.xz ), 0.015, 1.0 ), dn = 0.5 - 0.5 * clN.y; c = 1.0 / ( 1.0 + ( 1.0 / c - 1.0 ) * up * up );
  c *= mix( 1.0, 1.0 / ( 1.0 + sqrt( max( 0.0, 1.0 - c ) ) ), 1.0 - abs( clN.y ) );
  vec3 back = clBou * clS.g * envMapIntensity, ground = clGrd * envMapIntensity * ( 0.35 + 0.65 * clV.r ) + back, walls = clWal * envMapIntensity + back * 0.75;
  iblIrradiance = max( iblIrradiance - PI * envMapIntensity * dn * clEnv, vec3( 0.0 ) ) * c + PI * ( dn * ground + ( 1.0 - dn ) * ( 1.0 - c ) * walls );
  #ifndef CL_SEA
  vec3 lamps = clGlow * 0.35;
  radiance = clMirror( radiance, transformDirectionByInverseViewMatrix( reflect( - geometryViewDir, geometryNormal ), viewMatrix ), material.roughness, clV, up, ground + lamps, walls + lamps );
  if ( clWet.x > 0.001 && clK.y > 0.001 && clN.y > 0.8 && material.roughness < 0.45 ) { // wet ground shows the lights behind it: look the town light up where the mirrored ray passes window and lamp height
    vec3 r = transformDirectionByInverseViewMatrix( reflect( - geometryViewDir, geometryNormal ), viewMatrix ); vec2 g = r.xz / max( r.y, 0.035 );
    vec4 a = texture( clMap, vec3( ( clP.xz + g * 2.4 - clBox.xy ) * clBox.zw, 1.0 ) ), b = texture( clMap, vec3( ( clP.xz + g * 7.6 - clBox.xy ) * clBox.zw, 1.0 ) );
    vec3 la = a.rgb * a.rgb * a.rgb * smoothstep( 0.4, 0.25, a.a ), lb = b.rgb * b.rgb * b.rgb; radiance += ( la * 2.4 + lb * lb * 9.0 * smoothstep( 0.36, 0.44, b.a ) ) * clK.y * ( 1.0 - smoothstep( 0.1, 0.45, material.roughness ) ) * exp( - length( g ) * 0.12 );
  }
  #ifdef USE_CLEARCOAT
  clearcoatRadiance = clMirror( clearcoatRadiance, transformDirectionByInverseViewMatrix( reflect( - geometryViewDir, geometryClearcoatNormal ), viewMatrix ), material.clearcoatRoughness, clV, up, ground + lamps, walls + lamps );
  #endif
  #endif
}
#endif
`;
// rain: what lies under the open sky gets darker and smoother, water stands where the ground is flat
const WET = `
if ( clWet.x > 0.001 ) {
  vec3 wP = cameraPosition - ( vec4( vViewPosition, 0.0 ) * viewMatrix ).xyz; float ny = ( vec4( nonPerturbedNormal, 0.0 ) * viewMatrix ).y, dry = texture( clMap, vec3( ( wP.xz - clBox.xy ) * clBox.zw, 2.0 ) ).a;
  float flat1 = smoothstep( 0.7, 0.97, ny ), w = clWet.x * smoothstep( - 1.6, - 0.6, wP.y - dry * dry * ${TOP_MAX}.0 ) * ( 0.35 + 0.65 * flat1 ) * ( 1.0 - metalnessFactor ), pool = flat1 * w * smoothstep( clWet.y, clWet.y + 0.16, clNoise( wP.xz * 0.23 ) * 0.65 + clNoise( wP.xz * 0.9 ) * 0.35 );
  diffuseColor.rgb *= 1.0 - w * 0.5 * smoothstep( 0.25, 0.9, roughnessFactor ); roughnessFactor = mix( roughnessFactor, mix( min( roughnessFactor, 0.42 ), 0.05, pool ), w );
  vec2 rp = wP.xz * 2.6 + clWet.z * 0.7; float rip = clWet.w * pool * ( clNoise( rp * 2.0 + clWet.z * 3.0 ) - 0.5 ) * 0.09 / ( 1.0 + dot( vViewPosition, vViewPosition ) * 0.012 ); normal = normalize( mix( normal, nonPerturbedNormal, clamp( pool + w * 0.35, 0.0, 1.0 ) ) + ( viewMatrix * vec4( rip, 0.0, - rip, 0.0 ) ).xyz );
}
`;

// Sunlight through the shadow maps. three.js works out the whole surface again for every map that covers a pixel, also in full shade and on walls that face
// away from the sun. All maps belong to one sun, so here the shades are added up first (same weights, same picture) and the surface is worked out once at most.
// Materials that let light through or around (leaves, skin, hair) say so with HW_WRAP.
const SUN = `#if defined( USE_SHADOWMAP ) && defined( CSM_FADE )
  vec2 cascade; float hwLit = 0.0, hwMid, hwM, hwA, hwB, hwK, hwS;
  getDirectionalLightInfo( directionalLights[ 0 ], directLight );
  #if defined( HW_WRAP )
  if ( directLight.visible ) {
  #elif defined( USE_CLEARCOAT )
  if ( directLight.visible && max( dot( geometryNormal, directLight.direction ), dot( geometryClearcoatNormal, directLight.direction ) ) > 0.0 ) {
  #else
  if ( directLight.visible && dot( geometryNormal, directLight.direction ) > 0.0 ) {
  #endif
    #pragma unroll_loop_start
    for ( int i = 0; i < NUM_DIR_LIGHTS; i ++ ) {
      #if ( UNROLLED_LOOP_INDEX < NUM_DIR_LIGHT_SHADOWS )
      cascade = CSM_cascades[ i ]; hwMid = ( cascade.x + cascade.y ) / 2.0; hwM = linearDepth < hwMid ? cascade.x : cascade.y; hwM *= 0.25 * hwM; hwA = cascade.x - hwM / 2.0; hwB = cascade.y + hwM / 2.0;
      if ( linearDepth >= hwA && ( linearDepth < hwB || UNROLLED_LOOP_INDEX == CSM_CASCADES - 1 ) ) {
        hwK = clamp( min( linearDepth - hwA, hwB - linearDepth ) / hwM, 0.0, 1.0 ); directionalLightShadow = directionalLightShadows[ i ];
        hwS = receiveShadow && ( hwK > 0.0 || UNROLLED_LOOP_INDEX != CSM_CASCADES - 1 ) ? getShadow( directionalShadowMap[ i ], directionalLightShadow.shadowMapSize, directionalLightShadow.shadowIntensity, directionalLightShadow.shadowBias, directionalLightShadow.shadowRadius, vDirectionalShadowCoord[ i ] ) : 1.0;
        #if ( UNROLLED_LOOP_INDEX == CSM_CASCADES - 1 )
        if ( linearDepth > hwMid ) { hwS = mix( clFar, hwS, hwK ); hwK = 1.0; } // the far end: the sun map of the town takes over
        #endif
        hwLit += hwK * hwS;
      }
      #endif
    }
    #pragma unroll_loop_end
    if ( hwLit > 0.0 ) { directLight.color *= hwLit * clCloud( clP.xz ); RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight ); }
  }
  `;

let chunk = null;
function litChunk() { // the light loop of three.js + cascaded shadows, with our additions
  if (chunk) return chunk; let s = THREE.ShaderChunk.lights_fragment_begin;
  const put = (from, to, what) => { if (!s.includes(from)) return console.warn('[game] light shader: no place for ' + what); s = s.replace(from, () => to); };
  put('IncidentLight directLight;', LOOKUP + 'IncidentLight directLight;', 'lookup');
  const call = 'RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );', p = s.split(call); // lights that are off cost nothing: first the point lights, then the spot
  if (p.length > 3) s = p[0] + 'if ( directLight.visible ) ' + call + p[1] + 'if ( directLight.visible ) ' + call + p.slice(2).join(call);
  { const a = s.indexOf('#if defined( USE_SHADOWMAP ) && defined( CSM_FADE )'), b = s.indexOf('#elif defined (USE_SHADOWMAP)', a); if (a < 0 || b < 0) console.warn('[game] light shader: no place for the sun'); else s = s.slice(0, a) + SUN + s.slice(b); }
  put('#if defined( RE_IndirectDiffuse )', LAMPS + '#if defined( RE_IndirectDiffuse )', 'lamps');
  return (chunk = s);
}

export class CityLight {
  constructor(world) {
    this.world = world; const lean = hwPh() || world.engine.qualityName === 'low', B = (this.bake = new LightBake({ ...AREA, cell: lean ? 4 : 2, sunCell: lean ? 8 : 4 }));
    const T = (this.map = new THREE.DataArrayTexture(B.data, B.w, B.d, 3)); T.minFilter = T.magFilter = THREE.LinearFilter; T.needsUpdate = true;
    const S = (this.sunMap = new THREE.DataTexture(B.sunData, B.sw, B.sd, THREE.RGFormat)); S.minFilter = S.magFilter = THREE.LinearFilter; S.unpackAlignment = 1; S.needsUpdate = true;
    // clK: sky map faded in, lamps on, sun map there. clWet: wetness, how low the water stands, time, ripples
    this.u = { clMap: { value: T }, clSun: { value: S }, clBox: { value: new THREE.Vector4(B.x0, B.z0, 1 / (B.w * B.cell), 1 / (B.d * B.cell)) }, clK: { value: new THREE.Vector4(0, 0, 0, 0) }, clWet: { value: new THREE.Vector4(0, 1, 0, 0) }, clEnv: { value: new THREE.Color(0, 0, 0) }, clGrd: { value: new THREE.Color(0, 0, 0) }, clWal: { value: new THREE.Color(0, 0, 0) }, clBou: { value: new THREE.Color(0, 0, 0) }, clIn: { value: new THREE.Color(0, 0, 0) }, clDrift: { value: new THREE.Vector3(0, 0, 0) } };
    this.none = { value: 0 }; this.fill = { value: 0.22 }; this.extra = []; // more fixed lights from features: [x, y, z, r, g, b, reach, kind, nx, nz], see citylight-bake.js. Push before the first frame.
    this.job = null; this.sweep = null; this.at = new THREE.Vector3(0, -1, 0); this.next = new THREE.Vector3(); this.seen = 0;
  }

  // every lit material passes here once (World.applySetup)
  hook(sh, m) {
    let f = sh.fragmentShader; if (!f.includes('#include <lights_physical_fragment>') || f.includes('clBox')) return;
    Object.assign(sh.uniforms, this.u); sh.uniforms.clFill = m.userData.clFill ? this.fill : this.none;
    const E = this.world.engine, low = !!(E.q && E.q.lean), lean = (low || !!E.temporal) && !m.userData.clSea; // a cheaper sum of the same lights (leanlight.js); the full picture takes it where core/temporal.js smooths the change from one shadow map to the next
    f = f.replace('#include <lights_physical_pars_fragment>', '#include <lights_physical_pars_fragment>' + (m.userData.clSea ? '\n#define CL_SEA' : '') + (m.userData.clBroad ? '\n#define CL_BROAD' : '') + PARS).replace('#include <lights_physical_fragment>', () => (m.userData.clSea ? '' : lean && low ? leanWet(TOP_MAX) : WET) + '#include <lights_physical_fragment>')
      .replace('#include <shadowmap_pars_fragment>', () => softShadow(THREE.ShaderChunk.shadowmap_pars_fragment) + (lean ? leanPars(low && E.temporal ? 3 : 5) : ''));
    if (lean) f = f.replace('#include <lights_fragment_begin>', () => leanBegin(LOOKUP, LAMPS)).replace('#include <lights_fragment_end>', () => LEAN_END).replace('#include <lights_fragment_maps>', () => LEAN_MAPS);
    else f = f.replace('#include <lights_fragment_begin>', litChunk).replace('#include <lights_fragment_maps>', '#include <lights_fragment_maps>\n' + SHAPE);
    if (m.defines && 'HW_ARM' in m.defines) f = armOnce(f);
    // A broken pixel (not a number) becomes black, never bright: as the brightest white the glow made a white block of it. Asked of the bits, because graphics chips
    // may leave out comparisons that only matter for broken numbers. And a mirror-like highlight must not be brighter than the picture format holds.
    f = f.replace('#include <opaque_fragment>', '{ uvec3 q = floatBitsToUint( outgoingLight ) & 0x7fffffffu; if ( max( q.r, max( q.g, q.b ) ) >= 0x7f800000u ) outgoingLight = vec3( 0.0 ); outgoingLight = clamp( outgoingLight, 0.0, 60.0 ); }\n#include <opaque_fragment>');
    if (m.userData.clLens) f = f.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance *= max( 0.02, clLamp( ( cameraPosition - ( vec4( vViewPosition, 0.0 ) * viewMatrix ).xyz ).xz ) );');
    sh.fragmentShader = f;
  }

  gather() {
    const W = this.world, P = W.physics, boxes = [];
    try { P.world.forEachCollider((c) => { const h = P.handles.get(c.handle); if (!h || h.kind !== 'building' || c.shapeType() !== 1) return; const t = c.translation(), e = c.halfExtents(), q = c.rotation(), k = Math.abs(2 * q.w * q.y), s = Math.abs(1 - 2 * q.y * q.y); boxes.push([t.x - e.x * s - e.z * k, t.x + e.x * s + e.z * k, t.z - e.z * s - e.x * k, t.z + e.z * s + e.x * k, t.y + e.y]); }); } catch (x) { console.warn('[game] light: boxes', x); }
    if (!boxes.length) for (const c of W.colliders) if (c.kind === 'building') boxes.push([c.x - c.hx, c.x + c.hx, c.z - c.hz, c.z + c.hz, c.y + c.hy]);
    const walls = []; for (const o of W.group.children) { const A = o.userData.key === 'facade' && o.geometry.attributes; if (A && A.position && A.position.count && !A.position.array.length) console.warn('[game] light: the walls are gone already'); if (A && A.aFac && A.aFac3) walls.push({ pos: A.position.array, fac: A.aFac.array, fac2: A.aFac2.array, fac3: A.aFac3.array }); }
    fillBake(this.bake, { city: W.city, P: W.P, lamps: W.props.lamps, walls, boxes, extra: this.extra, districtOf });
  }

  work(ms) {
    if (this.done) return; const end = performance.now() + ms, B = this.bake;
    if (!this.job) { this.gather(); this.job = B.run(); if (performance.now() > end) return; }
    for (;;) {
      const r = this.job.next(); if (r.value === 'sky') { this.map.addLayerUpdate(0); this.map.needsUpdate = true; return; }
      if (r.done) { this.map.addLayerUpdate(1); this.map.addLayerUpdate(2); this.map.needsUpdate = true; this.done = true; return; } if (performance.now() > end) return;
    }
  }
  // the sun map follows the sun: a new pass whenever it has moved by half a degree
  followSun(dir, ms) {
    if (!this.bake.ready) return; if (!this.sweep) { if (dir.y < 0.004 || dir.dot(this.at) > 0.99996) return; this.next.copy(dir); this.sweep = this.bake.sun(dir.x, dir.y, dir.z); }
    const end = performance.now() + ms; while (performance.now() < end) if (this.sweep.next().done) { this.sweep = null; this.at.copy(this.next); this.sunMap.needsUpdate = true; this.u.clK.value.z = 1; return; }
  }
  finish(dir = this.world.sky.sunUp ? this.world.sky.sunDir : this.world.sky.moonDir) { this.work(1e9); this.work(1e9); this.work(1e9); this.sweep = null; this.followSun(dir, 1e9); this.seen = 1; } // tests: everything now

  update(dt, sky) {
    const play = HWX.g && HWX.g.state === 'play', K = this.u.clK.value; this.work(play ? 3 : 9); this.followSun(sky.sunUp ? sky.sunDir : sky.moonDir, K.z ? 0.7 : 5);
    if (this.bake.ready) this.seen = Math.min(1, this.seen + dt / 1.5); const inside = (HWX.interiors && HWX.interiors.k) || 0; K.x = this.seen * (1 - inside); K.y = this.bake.ready === 2 ? sky.lamps : 0;
    { const h = sky.hour, D = this.u.clDrift.value; K.w = sky.sunUp ? 0.52 * smooth(8.8, 11.2, h) * (1 - smooth(17.3, 18.2, h)) * (1 - (sky.weather || 0)) * (1 - inside) : 0; D.x += dt * 0.011; D.y -= dt * 0.005; if (D.x > 6283) D.set(0, 0, 0); D.z = this.world.engine.temporal ? (D.z + 0.618034) % 1 : 0; } // z: soft shadows look somewhere else in every picture. As many clouds as the sky pictures of these hours show; about 1.6 m/s
    const s = sky.sunColor, i = sky.sunUp ? sky.sunIntensity / Math.PI / 1.3 : 0, m = sky.mean, n = sky.lamps, U = this.u;
    { const q = inside * (0.7 + 1.1 * sky.night); U.clIn.value.setRGB(1.1 * q, q, 0.84 * q); if (HWX.hall > 0.01) { const h = HWX.hall * (0.62 + 0.5 * sky.night); U.clIn.value.r += 1.12 * h; U.clIn.value.g += h; U.clIn.value.b += 0.82 * h; } } // rooms have lamps of their own
    U.clBou.value.setRGB(s.r * i * 0.88, s.g * i * 0.83, s.b * i * 0.75); U.clEnv.value.copy(sky.envBelow);
    { const d = 1 + 0.85 * (1 - n), l = 0.45 * (0.3 * m.r + 0.6 * m.g + 0.1 * m.b), r = l + 0.55 * m.r, e = l + 0.55 * m.g, b = l + 0.55 * m.b; U.clGrd.value.setRGB(r * 0.2 * d, e * 0.19 * d, b * 0.17 * d); U.clWal.value.setRGB(r * 0.22 * d + 0.036 * n, e * 0.21 * d + 0.029 * n, b * 0.2 * d + 0.0235 * n); } // houses in the shade; at night their lit windows
  }
  // for the camera's exposure: 1 under the open sky, near 0 in a narrow alley or under a roof
  shade(p) { return p.y > 60 || !this.u.clK.value.z ? 0 : this.bake.shadeAt(p.x, p.y, p.z); }
  open(p) { return p.y > 14 || !this.bake.ready ? 1 : this.bake.openAt(p.x, p.z); }
}
