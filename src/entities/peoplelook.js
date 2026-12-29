// How people look: skin that lets a little light through, eyes that shine, fabric that does not, hair without hard plates, and clothes that differ
// from person to person. All bodies and heads share ONE shader program, all hair another. What is personal (clothing colours, skin tone) travels in
// the last pixels of each person's bone texture, so nobody needs a material of their own. Clothing parts come from looks-data.js.
import * as THREE from 'three';
import { LOOKS } from './looks-data.js';

const lin = (h) => { const n = parseInt(h.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255].map((x) => Math.pow(x / 255, 2.2)); }, lum = (c) => c[0] * 0.2126 + c[1] * 0.7152 + c[2] * 0.0722;
const P = (s) => s.split(' ').map(lin);
// colours of real fabrics, nothing glowing
const TOPS = P('#e6e3dc #ddd2bd #b4b8bb #9fbad2 #d9b1ae #aecbbb #dcc88f #c9705a #3a7f82 #666b42 #2a3856 #64222d #9a4b2b #9c8fb8 #3a3c40 #26272b #2d4f93 #2b543a #b98d35 #a5332f #6f89a6 #7b4a63 #c4c7c4 #51606b');
const PANTS = P('#2d3c5a #485f86 #7891af #232428 #42444a #9d8a64 #bba98a #55583f #54402f #cfccc4 #757880 #34435f #5b6d8c #2e2f33');
const SUITS = P('#34363b #26304a #4a4c52 #7a6f60 #22232a #55303a #5d6470'), SHIRTS = P('#e6e5e1 #c3d3e4 #e2cfd0 #cfd6cf #d8d3e2 #aebfd2');
const SHOES = P('#d9d8d4 #1f1f22 #4b3323 #6d6f73 #2a3348 #7a5236 #8d2f2a #3a3a3e'), SWIM = P('#b33a35 #2f6fb0 #cf9a2e #2a8f80 #e2e0da #26272c #b5567c #d9713a #3c4f9c #6aa06a');
const KEEP = /^(Police|Construction)/, pick = (a, r) => a[Math.min(a.length - 1, Math.floor(r * a.length))];

// a person's look from a random seed: colours for top, trousers and shoes (or null = as in the picture), and the skin tone
let seq = 1;
export function makeLook(name, rnd = Math.random) {
  const D = LOOKS[name], L = { id: seq++, c: [null, null, null], skin: [1, 1, 1] }; if (!D) return L;
  const s = 0.86 + rnd() * 0.24, w = (rnd() - 0.5) * 0.07; L.skin = [s * (1 + w * 0.4), s, s * (1 - w)];
  if (KEEP.test(name)) return L; const biz = /^Business/.test(name), swim = /^Sports_(Female_01|Male_01)/.test(name), pal = [biz ? (/Female/.test(name) ? SUITS : SHIRTS) : swim ? SWIM : TOPS, biz ? SUITS : swim ? SWIM : PANTS, SHOES];
  for (let k = 0; k < 3; k++) { const ref = D.c[k]; if (!ref || rnd() < (k === 2 ? 0.55 : 0.22)) continue; const l0 = lum(ref) + 0.004; let t = null; for (let i = 0; i < 6 && !t; i++) { const q = pick(pal[k], rnd()), r = (lum(q) + 0.004) / l0; if (r > 0.12 && r < 9) t = q; } if (t) L.c[k] = t; } // (a black coat cannot become white: its picture holds too little)
  if (/^Business_Female/.test(name) && L.c[0]) L.c[1] = L.c[0]; // a suit is one colour
  return L;
}
// average colours per body region of the far crowd (skin, hair, top, sleeves, legs, shoes), changed the same way
export function lookColors(name, look, base, out) {
  out.set(base); const D = LOOKS[name]; if (!D || !look) return out; const part = [-1, -1, 0, 0, 1, 2];
  for (let r = 0; r < 6; r++) { const i = r * 3, c = [out[i], out[i + 1], out[i + 2]]; if (c[0] < 0) continue; if (r === 0 || (r > 2 && skinny(c, D.skin))) { for (let j = 0; j < 3; j++) out[i + j] = c[j] * look.skin[j]; continue; } const k = part[r], t = k >= 0 && look.c[k]; if (!t) continue; const q = Math.min(2.4, (lum(c) + 0.002) / (lum(D.c[k]) + 0.002)); for (let j = 0; j < 3; j++) out[i + j] = Math.min(1, t[j] * Math.pow(q, 0.85)); }
  return out;
}
function skinny(c, s) { const a = c[0] + c[1] + c[2] + 1e-4, b = s[0] + s[1] + s[2] + 1e-4; return Math.abs(c[0] / a - s[0] / b) + Math.abs(c[1] / a - s[1] / b) + Math.abs(c[2] / a - s[2] / b) < 0.15 && a > b * 0.25; }

// puts a look on: written behind the bones
export function wear(meshes, look) {
  const sk = meshes[0] && meshes[0].skeleton; if (!sk) return; if (!sk.boneTexture) sk.computeBoneTexture(); const n = sk.boneTexture.image.width, M = sk.boneMatrices, row = n * (n - 1); if (sk.bones.length * 4 > n * n - 4) return;
  for (let k = 0; k < 3; k++) { const i = (row + n - 1 - k) * 4, t = look.c[k]; if (t) { M[i] = t[0]; M[i + 1] = t[1]; M[i + 2] = t[2]; M[i + 3] = look.plain ? 2 : 1; } else M[i] = M[i + 1] = M[i + 2] = M[i + 3] = 0; } const i = (row + n - 4) * 4; M[i] = look.skin[0]; M[i + 1] = look.skin[1]; M[i + 2] = look.skin[2]; M[i + 3] = 1; sk.boneTexture.needsUpdate = true;
}

// ---------------- shader ----------------
const LIGHT = `
// skin and cloth are softer than the standard surface: light creeps a little round the edge of the shadow, reddish under skin
varying float vEye; flat varying vec4 vTint; flat varying vec4 vSkin; uniform vec4 pSkin; uniform vec4 pRef; float pSk = 0.0, pHr = 0.0;
void RE_Direct_People( const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in PhysicalMaterial material, inout ReflectedLight reflectedLight ) {
  if ( pHr > 0.5 ) { reflectedLight.directDiffuse += saturate( ( dot( geometryNormal, directLight.direction ) + 0.45 ) / 2.1 ) * directLight.color * material.diffuseColor * RECIPROCAL_PI * 1.25; return; } // the same light as on the strips of hair around it
  RE_Direct_Physical( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
  float d = dot( geometryNormal, directLight.direction ), w = mix( 0.18, 0.42, pSk ), s = max( 0.0, ( d + w ) / ( ( 1.0 + w ) * ( 1.0 + w ) ) ) - max( 0.0, d ) * 0.92;
  reflectedLight.directDiffuse += max( s, 0.0 ) * directLight.color * mix( vec3( 0.55 ), vec3( 1.0, 0.36, 0.22 ), pSk ) * material.diffuseColor * RECIPROCAL_PI;
}
#undef RE_Direct
#define RE_Direct RE_Direct_People
#define HW_WRAP
`;
const put = (s, from, to) => { if (!s.includes(from)) { console.warn('[game] people shader: no place for ' + from.slice(0, 40)); return s; } return s.replace(from, () => to); };
function softShadow(s) { return put(s, '#include <shadowmap_vertex>', THREE.ShaderChunk.shadowmap_vertex.replace('directionalLightShadows[ i ].shadowNormalBias', '( directionalLightShadows[ i ].shadowNormalBias * 1.7 + 0.012 )')); } // thin round shapes need more distance from their own shadow
function bodyHook(sh, U) {
  Object.assign(sh.uniforms, U);
  let v = sh.vertexShader, f = sh.fragmentShader;
  v = put(v, '#include <common>', '#include <common>\nattribute float aPart; varying float vEye; flat varying vec4 vTint; flat varying vec4 vSkin; uniform vec4 pRef;');
  v = put(v, '#include <skinbase_vertex>', `#include <skinbase_vertex>
#ifdef USE_SKINNING
{ int n = textureSize( boneTexture, 0 ).x, p = int( aPart + 0.5 ); vEye = p == 4 ? 1.0 : 0.0; vTint = p > 0 && p < 4 ? texelFetch( boneTexture, ivec2( n - p, n - 1 ), 0 ) : vec4( 0.0 ); if ( vTint.a > 0.5 ) vTint.a = max( 0.0005, p == 1 ? pRef.x : p == 2 ? pRef.y : pRef.z ) * ( vTint.a > 1.5 ? - 1.0 : 1.0 ); /* negative: plain cloth, no lettering */ vSkin = texelFetch( boneTexture, ivec2( n - 4, n - 1 ), 0 ); if ( vSkin.a < 0.5 ) vSkin.rgb = vec3( 1.0 ); vSkin.a = p == 0 ? 1.0 : 0.0; }
#endif`);
  sh.vertexShader = softShadow(v);
  f = put(f, '#include <lights_physical_pars_fragment>', '#include <lights_physical_pars_fragment>\n' + LIGHT);
  f = put(f, '#include <map_fragment>', `#include <map_fragment>
{ vec3 c = diffuseColor.rgb; float l = dot( c, vec3( 0.2126, 0.7152, 0.0722 ) ), t = c.r + c.g + c.b + 0.001; vec3 q = abs( c / t - pSkin.rgb );
  // most of the hair, and beards, are painted on the head itself. Taken for skin they shone like a rubber cap: they get the light of hair, and strands that show
  { float m = dot( texture2D( map, vMapUv, 3.0 ).rgb, vec3( 0.2126, 0.7152, 0.0722 ) ); pHr = vSkin.a * ( 1.0 - vEye ) * ( 1.0 - smoothstep( 0.2, 0.34, m / pSkin.a ) ); c *= mix( 1.0, clamp( ( l + 0.002 ) / ( m + 0.002 ), 0.25, 2.6 ), 0.8 * pHr ); }
  pSk = max( vSkin.a * ( 1.0 - pHr ), ( 1.0 - smoothstep( 0.1, 0.17, q.r + q.g + q.b ) ) * smoothstep( 0.14, 0.34, l / pSkin.a ) ) * ( 1.0 - vEye );
  // (the 0.004: pictures of black cloth hold little but noise, and dyed red it came out in stains)
  if ( vTint.a != 0.0 ) { float pl = step( vTint.a, 0.0 ), r = ( l + 0.004 ) / ( abs( vTint.a ) + 0.004 ), hi = max( c.r, max( c.g, c.b ) ), sat = ( hi - min( c.r, min( c.g, c.b ) ) ) / ( hi + 0.004 ); c = mix( vTint.rgb * pow( clamp( r, 0.0, mix( 2.5, 1.2, pl ) ), 0.85 ), c, max( pSk, ( 1.0 - pl ) * smoothstep( 2.6, 5.0, r ) * ( 1.0 - 0.6 * sat ) ) ); }
  c = mix( mix( c * 0.96 + 0.021, c + 0.005, pHr ), c * vSkin.rgb, pSk ); // the blackest cloth still sends back three or four percent of the light
  diffuseColor.rgb = vEye > 0.5 ? c * 0.8 : c; }`);
  f = put(f, '#include <roughnessmap_fragment>', 'float roughnessFactor = vEye > 0.5 ? 0.09 : mix( 0.88, 0.5 + 0.12 * smoothstep( 0.35, 0.05, diffuseColor.g ), pSk );');
  f = put(f, '#include <lights_physical_fragment>', `if ( vEye > 0.5 ) normal = nonPerturbedNormal;
#include <lights_physical_fragment>
{ float k = vEye > 0.5 ? 0.9 : mix( mix( 0.55, 0.16, pHr ), 0.78, pSk ); material.specularColor *= k; material.specularColorBlended *= k; }`);
  sh.fragmentShader = put(f, '#include <lights_fragment_end>', `#if defined( RE_IndirectDiffuse ) && defined( USE_ENVMAP )
iblIrradiance *= mix( vec3( 1.2 ), vec3( 1.3, 1.2, 1.15 ), pSk ); { float e = 1.0 - saturate( dot( geometryNormal, geometryViewDir ) ); iblIrradiance *= 1.0 + ( 1.0 - pSk ) * 0.5 * e * e * e; } // people stand out a little from the shade; cloth has a soft edge
#endif
#include <lights_fragment_end>`);
}
function hairHook(sh) {
  sh.vertexShader = softShadow(sh.vertexShader); let f = sh.fragmentShader;
  f = put(f, '#include <map_fragment>', '#include <map_fragment>\n{ const vec3 L = vec3( 0.2126, 0.7152, 0.0722 ); float k = ( dot( diffuseColor.rgb, L ) + 0.002 ) / ( dot( texture2D( map, vMapUv, 3.0 ).rgb, L ) + 0.002 ); diffuseColor.rgb = diffuseColor.rgb * mix( 1.0, clamp( k, 0.3, 2.4 ), 0.7 ) + 0.005; }');
  f = put(f, '#include <normal_fragment_begin>', 'vec3 normal = normalize( vNormal ); vec3 nonPerturbedNormal = normal; float faceDirection = 1.0;'); // the strands are lit like one round head of hair
  f = put(f, '#include <lights_physical_pars_fragment>', `#include <lights_physical_pars_fragment>
void RE_Direct_Hair( const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in PhysicalMaterial material, inout ReflectedLight reflectedLight ) {
  float d = dot( geometryNormal, directLight.direction ), w = saturate( ( d + 0.45 ) / 2.1 ); reflectedLight.directDiffuse += w * directLight.color * material.diffuseColor * RECIPROCAL_PI * 1.25;
  vec3 h = normalize( directLight.direction + geometryViewDir ), up = normalize( ( viewMatrix * vec4( 0.0, 1.0, 0.0, 0.0 ) ).xyz ); float t = dot( h, normalize( up + geometryNormal * 0.25 ) ), s = sqrt( max( 0.0, 1.0 - t * t ) ); // a soft band of light across the strands
  reflectedLight.directSpecular += directLight.color * saturate( d * 1.6 + 0.2 ) * pow( s, 28.0 ) * ( 0.003 + 0.2 * material.diffuseColor );
}
#undef RE_Direct
#define RE_Direct RE_Direct_Hair
#define HW_WRAP
`);
  sh.fragmentShader = put(f, '#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.specularColor *= 0.3; material.specularColorBlended *= 0.3;');
}

// one-piece people further away (peoplelod.js): same skin and clothes, no normal picture, hair cut out of the same small picture
export function midMaterial(name, map, world) {
  const D = LOOKS[name], m = new THREE.MeshStandardMaterial({ map, roughness: 1, metalness: 0, alphaTest: 0.4, side: THREE.DoubleSide }), U = refs(D); m.name = 'people mid'; m.userData.clFill = 1;
  m.userData.hooks = [(sh) => { bodyHook(sh, U); sh.fragmentShader = put(sh.fragmentShader, '#include <normal_fragment_begin>', 'vec3 normal = normalize( vNormal ); vec3 nonPerturbedNormal = normal; float faceDirection = 1.0;'); }]; m.customProgramCacheKey = () => 'people-mid'; world.setupMaterial(m); return m;
}
function refs(D) { const s = D && D.skin[0] ? D.skin : [0.5, 0.23, 0.13], t = s[0] + s[1] + s[2]; return { pSkin: { value: new THREE.Vector4(s[0] / t, s[1] / t, s[2] / t, lum(s)) }, pRef: { value: new THREE.Vector4(...[0, 1, 2].map((k) => (D && D.c[k] ? lum(D.c[k]) : 0.1)), 0) } }; }

// ---------------- once per model: geometry and materials ----------------
const drop = (g, keep) => { for (const k of Object.keys(g.attributes)) if (!keep.includes(k)) g.deleteAttribute(k); };
export function prepareModel(name, scene, world, shrink) {
  const D = LOOKS[name], done = new Set(); scene.updateMatrixWorld(true);
  scene.traverse((o) => {
    if (!o.isSkinnedMesh) return; const g = o.geometry, m = o.material, nm = (m.name || '').toLowerCase(), hair = nm.includes('opacity'), N = g.attributes.position.count; drop(g, ['position', 'normal', 'uv', 'skinIndex', 'skinWeight']);
    const I = g.attributes.skinIndex, W = g.attributes.skinWeight, top = (i) => { let k = 0; for (let j = 1; j < 4; j++) if (W.getComponent(i, j) > W.getComponent(i, k)) k = j; return I.getComponent(i, k); }, B = o.skeleton.bones;
    if (hair) bendNormals(o, g, top); // (lashes, earrings and hair)
    else { const a = new Uint8Array(N * 4); if (nm === 'body' && D && D.n === N) { let i = 0; for (let r = 0; r < D.s.length; r += 2) for (let k = 0; k < D.s[r + 1]; k++) a[i++ * 4] = D.s[r]; } else if (nm !== 'head') for (let i = 0; i < N; i++) a[i * 4] = 5; if (nm === 'head') for (let i = 0; i < N; i++) if (/(L|R)Eye$/.test(B[top(i)].name)) a[i * 4] = 4; const b = new THREE.InterleavedBuffer(a, 4); g.setAttribute('aPart', new THREE.InterleavedBufferAttribute(b, 1, 0, false)); }
    if (done.has(m)) return; done.add(m); m.vertexColors = false; m.transparent = false; m.opacity = 1; m.metalness = 0; m.metalnessMap = m.roughnessMap = null; m.envMapIntensity = 1; m.userData.clFill = 1; // a little fill light at night (world/citylight.js)
    if (hair) { m.alphaTest = 0.36; m.side = THREE.DoubleSide; m.depthWrite = true; m.roughness = 0.62; m.userData.hooks = [hairHook]; m.customProgramCacheKey = () => 'people-hair'; }
    else { const U = refs(D); m.alphaTest = 0; m.side = THREE.FrontSide; m.roughness = 1; m.userData.hooks = [(sh) => bodyHook(sh, U)]; m.customProgramCacheKey = () => 'people-body'; }
    if (shrink) shrink(m); world.setupMaterial(m);
  });
}
// hair is made of flat strips that point everywhere; lit like that it falls apart into plates. Give it the normals of the head it sits on
function bendNormals(o, g, top) {
  const P = g.attributes.position, N = g.attributes.normal, n = P.count, out = new Int8Array(n * 4), inv = o.skeleton.boneInverses, B = o.skeleton.bones, h = B.findIndex((b) => /Head$/.test(b.name)), v = new THREE.Vector3(), c = new THREE.Vector3(), a = new THREE.Vector3(); if (h < 0) return; const hm = new THREE.Matrix4().copy(inv[h]).invert(); c.set(0, 0, 0).applyMatrix4(hm); let k = 0; const s = new THREE.Vector3(); for (let i = 0; i < n; i++) if (top(i) === h) { s.add(v.fromBufferAttribute(P, i)); k++; } if (k) c.lerp(s.divideScalar(k), 0.6);
  for (let i = 0; i < n; i++) { v.fromBufferAttribute(P, i).sub(c).normalize(); a.fromBufferAttribute(N, i).normalize(); if (a.dot(v) < 0) a.negate(); v.multiplyScalar(0.82).addScaledVector(a, 0.3).normalize(); out[i * 4] = v.x * 127; out[i * 4 + 1] = v.y * 127; out[i * 4 + 2] = v.z * 127; }
  g.setAttribute('normal', new THREE.InterleavedBufferAttribute(new THREE.InterleavedBuffer(out, 4), 3, 0, true));
}
