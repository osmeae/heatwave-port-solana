import * as THREE from 'three';

// The light of the light picture ("Low" and plain phones), and of the full one where core/temporal.js is on: the same sum as world/citylight.js gives, worked out with about a third less arithmetic. A weak chip
// built into a processor (Intel UHD) spends nine tenths of its time in here. Counted with Mesa's compiler for that chip: a wall or road takes a quarter to a third less than before.
//   · effect lights (shots, sirens) in a real loop that skips the ones that are off, instead of four copies of the whole surface
//   · one shadow map per point: near the border between two the choice is left to a fine pattern, which core/temporal.js turns into a soft change
//   · three soft shadow reads instead of five, turned a little further in every picture (clDrift.z), so that several pictures together have many
//   · sky light: what matt surfaces mirror is a fiftieth of what they scatter, so the energy lost and won by many bounces is left out
// The names (material, geometryNormal, radiance, iblIrradiance, reflectedLight …) are those of three.js, because cars, people and leaves hook in between.
const disk = (n) => Array.from({ length: n }, (_, i) => { const r = Math.sqrt((i + 0.5) / n), t = i * 2.399963229728653; return [Math.cos(t) * r, Math.sin(t) * r].map((v) => v.toFixed(7)); });
// soft shadow: a disk of reads, turned by another angle at every pixel. One sine and cosine turn the whole disk
const reads = (n, map, at, z) => '( ' + disk(n).map(([a, b]) => `texture( ${map}, vec3( ${at} + hwQ * ${a} + hwR * ${b}, ${z} ) )`).join(' + ') + ` ) * ${(1 / n).toFixed(7)}`;
const TURN = 'float phi = ( interleavedGradientNoise( gl_FragCoord.xy ) + clDrift.z ) * PI2;';

// materials with HW_ARM have shade by corners, gloss and metal in one picture: one read instead of three
export const armOnce = (f) => f.replace('#include <metalnessmap_fragment>', () => '#ifdef HW_ARM\nfloat metalnessFactor = metalness;\n#ifdef USE_METALNESSMAP\nmetalnessFactor *= texelRoughness.b;\n#endif\n#else\n#include <metalnessmap_fragment>\n#endif')
  .replace('#include <aomap_fragment>', () => THREE.ShaderChunk.aomap_fragment.replace(/texture2D\( aoMap, vAoMapUv \)\.r/, 'hwShade').replace('float ambientOcclusion', '#ifdef HW_ARM\nfloat hwShade = texelRoughness.r;\n#else\nfloat hwShade = texture2D( aoMap, vAoMapUv ).r;\n#endif\nfloat ambientOcclusion'));

// for every picture: getShadow of three.js with the disk turned as a whole (the same five places) and, over time, further
export function softShadow(chunk) {
  const a = chunk.indexOf('float phi = interleavedGradientNoise( gl_FragCoord.xy ) * PI2;'), end = ') * 0.2;', b = chunk.indexOf(end, a); if (a < 0 || b < 0) { console.warn('[game] light shader: no place for the shadow reads'); return chunk; }
  return chunk.slice(0, a) + TURN + ' vec2 hwQ = vec2( cos( phi ), sin( phi ) ) * radius, hwR = vec2( - hwQ.y, hwQ.x ); shadow = ' + reads(5, 'shadowMap', 'shadowCoord.xy', 'shadowCoord.z') + ';' + chunk.slice(b + end.length);
}

// taps: 3 where the picture is put together over time, else 5
export const leanPars = (taps) => `
#if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
float hwSoft( sampler2DShadow map, vec3 at, vec2 size, vec2 turn ) { if ( abs( at.x - 0.5 ) > 0.5 || abs( at.y - 0.5 ) > 0.5 || at.z > 1.0 ) return 1.0; vec2 hwQ = turn / size, hwR = vec2( - hwQ.y, hwQ.x ); return ${reads(taps, 'map', 'at.xy', 'at.z')}; }
#endif`;

const near = (i) => `if ( hwZ < CSM_cascades[ ${i} ].y + 0.25 * CSM_cascades[ ${i} ].y * CSM_cascades[ ${i} ].y * hwF ) { if ( receiveShadow ) hwLit = hwSoft( directionalShadowMap[ ${i} ], vDirectionalShadowCoord[ ${i} ].xyz + vec3( 0.0, 0.0, directionalLightShadows[ ${i} ].shadowBias ), directionalLightShadows[ ${i} ].shadowMapSize, hwT * directionalLightShadows[ ${i} ].shadowRadius ); } else`;
const SUN = `
#if NUM_DIR_LIGHTS > 0
{
  directLight.color = directionalLights[ 0 ].color; directLight.direction = directionalLights[ 0 ].direction; directLight.visible = true;
  #if defined( HW_WRAP )
  if ( true ) {
  #elif defined( USE_CLEARCOAT )
  if ( max( dot( geometryNormal, directLight.direction ), dot( geometryClearcoatNormal, directLight.direction ) ) > 0.0 ) {
  #else
  if ( dot( geometryNormal, directLight.direction ) > 0.0 ) {
  #endif
    float hwLit = 1.0;
    #if defined( USE_SHADOWMAP ) && defined( USE_CSM ) && NUM_DIR_LIGHT_SHADOWS > 0
    float hwZ = vViewPosition.z / ( shadowFar - cameraNear ), hwN = interleavedGradientNoise( gl_FragCoord.xy ), hwA = fract( hwN + clDrift.z ) * PI2; vec2 hwT = vec2( cos( hwA ), sin( hwA ) );
    float hwF = fract( hwN * 7.0 + clDrift.z ) - 0.5;
    #if NUM_DIR_LIGHT_SHADOWS > 1
    ${near(0)}
    #endif
    #if NUM_DIR_LIGHT_SHADOWS > 2
    ${near(1)}
    #endif
    { // the last map, and past its end the sun map of the town
      vec2 hwC = CSM_cascades[ NUM_DIR_LIGHT_SHADOWS - 1 ]; float hwM = 0.25 * hwC.y * hwC.y, hwK = clamp( ( hwC.y + 0.5 * hwM - hwZ ) / hwM, 0.0, 1.0 ); hwLit = clFar;
      if ( hwK > 0.0 && receiveShadow ) hwLit = mix( clFar, hwSoft( directionalShadowMap[ NUM_DIR_LIGHT_SHADOWS - 1 ], vDirectionalShadowCoord[ NUM_DIR_LIGHT_SHADOWS - 1 ].xyz + vec3( 0.0, 0.0, directionalLightShadows[ NUM_DIR_LIGHT_SHADOWS - 1 ].shadowBias ), directionalLightShadows[ NUM_DIR_LIGHT_SHADOWS - 1 ].shadowMapSize, hwT * directionalLightShadows[ NUM_DIR_LIGHT_SHADOWS - 1 ].shadowRadius ), hwK );
    }
    #endif
    if ( hwLit > 0.0 ) { directLight.color *= hwLit * clCloud( clP.xz ); RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight ); }
  }
}
#endif
`;

// instead of lights_fragment_begin. LOOKUP, LAMPS: the pieces of world/citylight.js
export const leanBegin = (LOOKUP, LAMPS) => `
#define HW_IRR PI
vec3 geometryPosition = - vViewPosition, geometryNormal = normal, geometryViewDir = normalize( vViewPosition ), geometryClearcoatNormal = vec3( 0.0 );
#ifdef USE_CLEARCOAT
geometryClearcoatNormal = clearcoatNormal;
#endif
material.dfg = texture2D( dfgLUT, vec2( material.roughness, saturate( dot( geometryNormal, geometryViewDir ) ) ) ).rg; material.multiScatteringCompensation = 1.0 + material.specularColorBlended * ( 1.0 / ( material.dfg.x + material.dfg.y ) - 1.0 );
${LOOKUP}
IncidentLight directLight;
#if NUM_POINT_LIGHTS > 0
for ( int i = 0; i < NUM_POINT_LIGHTS; i ++ ) if ( pointLights[ i ].color.r + pointLights[ i ].color.g + pointLights[ i ].color.b > 0.0 ) { getPointLightInfo( pointLights[ i ], geometryPosition, directLight ); if ( directLight.visible ) RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight ); }
#endif
${SUN}
${LAMPS}
vec3 iblIrradiance = vec3( 0.0 ), irradiance = ambientLightColor + clGlow + clIn, radiance = vec3( 0.0 ), clearcoatRadiance = vec3( 0.0 );
`;

// instead of lights_fragment_maps: the light of the sky, of sunlit ground and of the walls around (SHAPE in citylight.js, the same sums with fewer steps). iblIrradiance counts
// without the factor pi here (HW_IRR), so that nothing has to be divided by it again. What a matt thing mirrors is hardly there and as soft as the light on it: it takes that
export const LEAN_MAPS = `
#if defined( USE_ENVMAP ) && defined( STANDARD )
{
  float up = clAbove( clP.y, clV.a ), dn = 0.5 - 0.5 * clN.y, c = clamp( clV.r + 0.785 * dot( clV.gb * 2.0 - 1.0, clN.xz ), 0.015, 1.0 ); c = min( 1.0, c / ( c + ( 1.0 - c ) * up * up ) ); c *= mix( 1.0, 1.0 / ( 1.0 + sqrt( max( 0.0, 1.0 - c ) ) ), 1.0 - abs( clN.y ) );
  vec3 back = clBou * clS.g, ground = clGrd * ( 0.35 + 0.65 * clV.r ) + back, walls = clWal + back * 0.75, sky = textureLod( envMap, clN, 5.0 ).rgb;
  iblIrradiance = envMapIntensity * ( max( sky - dn * clEnv, vec3( 0.0 ) ) * c + dn * ground + ( ( 1.0 - dn ) * ( 1.0 - c ) ) * walls );
  vec3 lamps = clGlow * 0.35, R = ( vec4( reflect( - geometryViewDir, geometryNormal ), 0.0 ) * viewMatrix ).xyz; ground = ground * envMapIntensity + lamps; walls = walls * envMapIntensity + lamps;
  if ( material.roughness < 0.8 ) { float r4 = material.roughness * material.roughness; sky = textureLod( envMap, mix( R, clN, r4 * r4 ), roughnessToMip( material.roughness ) ).rgb; } // (what is rougher mirrors the same soft sky)
  radiance = clMirror( sky * envMapIntensity, R, material.roughness, clV, up, ground, walls );
  if ( clWet.x > 0.001 && clK.y > 0.001 && clN.y > 0.8 && material.roughness < 0.45 ) { // wet ground shows the lights behind it
    vec2 g = R.xz / max( R.y, 0.035 ); vec4 b = texture( clMap, vec3( ( clP.xz + g * 5.0 - clBox.xy ) * clBox.zw, 1.0 ) ); vec3 q = b.rgb * b.rgb * b.rgb; radiance += ( q * 2.0 + q * q * 7.0 * smoothstep( 0.36, 0.44, b.a ) ) * ( clK.y * ( 1.0 - smoothstep( 0.1, 0.45, material.roughness ) ) * exp( - length( g ) * 0.12 ) );
  }
  #ifdef USE_CLEARCOAT
  vec3 C = ( vec4( reflect( - geometryViewDir, geometryClearcoatNormal ), 0.0 ) * viewMatrix ).xyz; clearcoatRadiance = clMirror( textureLod( envMap, C, roughnessToMip( material.clearcoatRoughness ) ).rgb * envMapIntensity, C, material.clearcoatRoughness, clV, up, ground, walls );
  #endif
}
#endif
`;

// rain, in one step: darker and smoother under the open sky, water where the ground is flat (WET in citylight.js has ripples and finer puddles)
export const leanWet = (TOP_MAX) => `
if ( clWet.x > 0.001 ) {
  vec3 wP = cameraPosition - ( vec4( vViewPosition, 0.0 ) * viewMatrix ).xyz; float flat1 = smoothstep( 0.7, 0.97, ( vec4( nonPerturbedNormal, 0.0 ) * viewMatrix ).y ), dry = texture( clMap, vec3( ( wP.xz - clBox.xy ) * clBox.zw, 2.0 ) ).a;
  float w = clWet.x * smoothstep( - 1.6, - 0.6, wP.y - dry * dry * ${TOP_MAX}.0 ) * ( 0.35 + 0.65 * flat1 ) * ( 1.0 - metalnessFactor ), pool = flat1 * w * smoothstep( clWet.y, clWet.y + 0.16, 0.12 + 0.76 * clNoise( wP.xz * 0.3 ) );
  diffuseColor.rgb *= 1.0 - w * 0.5 * smoothstep( 0.25, 0.9, roughnessFactor ); roughnessFactor = mix( roughnessFactor, mix( min( roughnessFactor, 0.42 ), 0.05, pool ), w ); normal = normalize( mix( normal, nonPerturbedNormal, min( pool + w * 0.35, 1.0 ) ) );
}
`;

// instead of lights_fragment_end
export const LEAN_END = `
{
  vec3 F = material.specularColorBlended * material.dfg.x + material.specularF90 * material.dfg.y;
  reflectedLight.indirectDiffuse += ( irradiance * RECIPROCAL_PI + iblIrradiance ) * material.diffuseContribution * ( 1.0 - F ); reflectedLight.indirectSpecular += radiance * F * material.multiScatteringCompensation;
  #ifdef USE_CLEARCOAT
  clearcoatSpecularIndirect += clearcoatRadiance * EnvironmentBRDF( geometryClearcoatNormal, geometryViewDir, material.clearcoatF0, material.clearcoatF90, material.clearcoatRoughness );
  #endif
}
`;
