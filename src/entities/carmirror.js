// What cars mirror: a small cube picture of the street around the player's car. Drawing the real town six times would be far too much, so a
// plain copy is drawn instead: houses as boxes with rows of windows, roads and pavements, palms, lamps and neon tubes near by, lit by the
// same sun, sky and town light as the real ones. Two draw calls per frame, one side of the cube at a time. Off on Medium, Low and phones, which
// mirror the sky with a plain skyline (world/citylight.js). Off switch: ?nomirror in the address, or HWX.carMirror.on = false.
import * as THREE from 'three';
import { HWX } from '../core/hooks.js';
import { MIRROR } from './carpaint.js';
import { LIGHT_MAX, TOP_MAX } from '../world/citylight-bake.js';

const CAP = 1100, HOUSE = 0, GROUND = 1, PALM = 2, TUBE = 3, LAMP = 4, REACH = 260, MOVE = 30;
const VERT = `attribute vec4 iMin; attribute vec4 iMax; attribute vec4 iCol; uniform vec3 uAt; varying vec3 vW; varying vec2 vQ; varying vec3 vN; flat varying vec4 vI; flat varying vec4 vC;
void main() { vec3 p = mix( iMin.xyz, iMax.xyz, position + 0.5 ); vN = normal; vI = vec4( iMin.w, iMax.w, iMax.x, iMax.y ); vC = iCol; vQ = vec2( 0.0 );
  if ( iMin.w > 1.5 && iMin.w < 2.5 ) { // a palm is a card turned to the middle: only one side of the box is used. iMax: height, reach of the crown
    vec2 d = normalize( iMin.xz - uAt.xz + 1e-3 ); float w = iMax.y, h = iMax.x + w * 0.7; vQ = vec2( position.x * 2.0 * w, ( position.y + 0.5 ) * h ); p = normal.z > 0.5 ? vec3( iMin.x - d.y * vQ.x, iMin.y + vQ.y, iMin.z + d.x * vQ.x ) : iMin.xyz; vN = vec3( - d.x, 0.0, - d.y ); }
  vW = p; gl_Position = projectionMatrix * viewMatrix * vec4( p - uAt, 1.0 ); }`;
const FRAG = `uniform highp sampler2DArray clMap; uniform sampler2D clSun; uniform vec4 clBox; uniform vec3 uSun; uniform vec3 uSunC; uniform vec3 uSky; uniform float uLamps; uniform float uWet; uniform vec3 uX[ NX ]; uniform vec3 uZ[ NZ ];
varying vec3 vW; varying vec2 vQ; varying vec3 vN; flat varying vec4 vI; flat varying vec4 vC;
float h1( vec2 p ) { vec3 q = fract( vec3( p.xyx ) * 0.1031 ); q += dot( q, q.yzx + 33.33 ); return fract( ( q.x + q.y ) * q.z ); }
void main() { vec3 n = vN, a = vC.rgb, e = vec3( 0.0 );
  vec2 uv = ( vW.xz + n.xz * 1.8 - clBox.xy ) * clBox.zw, s = texture2D( clSun, uv ).rg; vec4 v = texture( clMap, vec3( uv, 0.0 ) ), l = texture( clMap, vec3( uv, 1.0 ) ); float top = s.r * s.r * ${TOP_MAX}.0 - 2.5, sun = smoothstep( top - 0.8, top + 1.4, vW.y ) * max( 0.0, dot( n, uSun ) ), open = 0.3 + 0.7 * v.r;
  if ( vI.x < 0.5 ) { // house
    if ( n.y > 0.5 ) a = vec3( 0.3 ); else { float glass = vC.a, y = vW.y - 0.15, f = floor( y / 3.3 ), t = ( abs( n.x ) > 0.5 ? vW.z : vW.x ) / 2.6; vec2 c = vec2( floor( t ), f ), q = vec2( fract( t ), fract( y / 3.3 ) ), g = mix( vec2( 0.2, 0.3 ), vec2( 0.05, 0.08 ), glass ); float r = h1( c + vI.y * 7.0 ), w = step( g.x, q.x ) * step( q.x, 1.0 - g.x ) * step( g.y, q.y ) * step( q.y, 1.0 - g.y * 0.6 ), shop = f < 0.5 ? step( 0.08, q.y ) * step( q.y, 0.78 ) * step( 0.06, q.x ) : 0.0; w = f < 0.5 ? shop : w;
      a = mix( a, vec3( 0.035 ), w ); e = w * uSky * 0.4 * ( 1.0 - uLamps ) + w * uLamps * ( f < 0.5 ? mix( vec3( 1.3, 0.95, 0.6 ), vec3( 0.9, 0.7, 1.1 ), step( 0.7, r ) ) * 1.1 : step( r, 0.4 ) * mix( vec3( 1.1, 0.68, 0.32 ), vec3( 0.8, 0.85, 1.0 ), step( 0.32, r ) ) * ( 0.5 + 1.2 * r ) ); }
  } else if ( vI.x < 1.5 ) { // ground
    float road = 0.0, walk = 0.0, mark = 0.0; for ( int i = 0; i < NX; i ++ ) { float q = abs( vW.x - uX[ i ].x ); road = max( road, step( q, uX[ i ].y ) ); walk = max( walk, step( q, uX[ i ].z ) ); mark = max( mark, step( abs( q - 0.16 ), 0.07 ) + step( abs( q - uX[ i ].y + 2.4 ), 0.07 ) ); }
    for ( int i = 0; i < NZ; i ++ ) { float q = abs( vW.z - uZ[ i ].x ); road = max( road, step( q, uZ[ i ].y ) ); walk = max( walk, step( q, uZ[ i ].z ) ); mark = max( mark, step( abs( q - 0.16 ), 0.07 ) + step( abs( q - uZ[ i ].y + 2.4 ), 0.07 ) ); }
    float east = step( 430.0, vW.x ); a = mix( mix( vec3( 0.15, 0.16, 0.11 ), vec3( 0.4, 0.385, 0.36 ), walk ), vec3( 0.135 ) + 0.4 * mark, road ); a = mix( a, vW.x > 586.0 ? vec3( 0.05, 0.12, 0.14 ) : vec3( 0.55, 0.47, 0.35 ), east ); a *= 1.0 - 0.45 * uWet;
  } else if ( vI.x < 2.5 ) { // palm
    float h = vI.z, w = vI.w; vec2 c = vQ - vec2( 0.0, h ); float r = length( c ) / w, g = atan( c.y + 0.35 * w * r * r, c.x ), f = abs( fract( g * 1.75 ) - 0.5 ); bool crown = r < 0.96 && f > 0.16 + 0.3 * r * r * h1( vec2( floor( g * 1.75 ), vI.y ) + 3.0 ), trunk = abs( vQ.x ) < 0.17 && vQ.y < h; if ( ! crown && ! trunk ) discard; a = crown ? vec3( 0.06, 0.1, 0.035 ) : vec3( 0.3, 0.27, 0.23 ); sun = max( sun, 0.35 * smoothstep( top - 0.8, top + 1.4, vW.y ) * uSun.y );
  } else { e = vC.rgb * uLamps * ( vI.x < 3.5 ? 5.0 : 26.0 ); a = vI.x < 3.5 ? vec3( 0.5 ) : vec3( 0.05 ); }
  gl_FragColor = vec4( min( a * ( uSunC * sun + uSky * open * ( 0.62 + 0.38 * n.y ) + l.rgb * l.rgb * l.rgb * ${LIGHT_MAX}.0 * 0.32 * uLamps ) + e, vec3( 60.0 ) ), 1.0 ); }`;

export class CarMirror {
  constructor(game) {
    this.g = game; this.on = !/[?&]nomirror/.test(location.search); this.face = 0; this.k = 0; this.size = 0; this.at = new THREE.Vector3(0, -99, 0); this.mid = new THREE.Vector3(1e9, 0, 0); this.want = new THREE.Vector3(); this.f = new THREE.Vector3(); this.hour = -1; HWX.carMirror = this;
  }
  build() {
    const W = this.g.world, C = W.city, P = W.P, U = W.light.u, col = (x, z) => { for (const l of C.lots) if (x > l.x0 - 2 && x < l.x1 + 2 && z > l.z0 - 2 && z < l.z1 + 2) return l; return null; }, S = (this.stock = { house: [], tube: [], palm: [], lamp: [] });
    for (const c of W.colliders) { if (c.kind !== 'building' || c.hy < 1.2 || c.hx < 0.8 || c.hz < 0.8) continue; const l = col(c.x, c.z), k = (l && l.color) || [0.6, 0.6, 0.6], glass = l && l.style === 'glass'; S.house.push([c.x, c.z, [c.x - c.hx, c.y - c.hy, c.z - c.hz, HOUSE, c.x + c.hx, c.y + c.hy, c.z + c.hz, S.house.length % 97, k[0] * k[0] * (glass ? 0.25 : 0.7), k[1] * k[1] * (glass ? 0.3 : 0.7), k[2] * k[2] * (glass ? 0.36 : 0.7), glass ? 1 : 0]]); }
    for (const t of P.neon || []) { const m = (e) => Math.min(t.a[e], t.b[e]) - 0.09, M = (e) => Math.max(t.a[e], t.b[e]) + 0.09; S.tube.push([(t.a[0] + t.b[0]) / 2, (t.a[2] + t.b[2]) / 2, [m(0), m(1), m(2), TUBE, M(0), M(1), M(2), 0, ...t.c, 0]]); }
    for (const p of W.props.palms || []) S.palm.push([p.x, p.z, [p.x, p.y || 0.15, p.z, PALM, p.h || 9, 1.5 + 0.2 * (p.h || 9), 0, S.palm.length % 89, 1, 1, 1, 0]]);
    for (const l of W.props.lamps || []) S.lamp.push([l.lx, l.lz, [l.lx - 0.22, l.ly - 0.12, l.lz - 0.22, LAMP, l.lx + 0.22, l.ly + 0.12, l.lz + 0.22, 0, 1, 0.74, 0.48, 0]]);
    const B = new THREE.BoxGeometry(1, 1, 1); this.arr = [0, 1, 2].map((i) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(CAP * 4), 4); a.setUsage(THREE.DynamicDrawUsage); B.setAttribute(['iMin', 'iMax', 'iCol'][i], a); return a; });
    const lines = (list) => list.map((r) => new THREE.Vector3(r.pos, r.half, r.outer)), u = (this.u = { uAt: { value: this.at }, uSun: { value: new THREE.Vector3() }, uSunC: { value: new THREE.Color() }, uSky: { value: new THREE.Color() }, uLamps: { value: 0 }, uWet: { value: 0 }, uX: { value: lines(C.xr) }, uZ: { value: lines(C.zr) }, clMap: U.clMap, clSun: U.clSun, clBox: U.clBox });
    const mat = new THREE.ShaderMaterial({ uniforms: u, defines: { NX: C.xr.length, NZ: C.zr.length }, vertexShader: VERT, fragmentShader: FRAG }); mat.name = 'carmirror'; const I = new THREE.InstancedBufferGeometry(); I.index = B.index; for (const k in B.attributes) I.setAttribute(k, B.attributes[k]); this.geo = I;
    const town = new THREE.Mesh(I, mat); town.frustumCulled = false; const dome = new THREE.Mesh(new THREE.SphereGeometry(900, 24, 16), this.g.sky.envMat); dome.frustumCulled = false; dome.renderOrder = -1; this.scene = new THREE.Scene(); this.scene.add(dome, town); this.scene.matrixWorldAutoUpdate = false;
  }
  resize(size) { if (size === this.size) return; this.size = size; if (this.rt) this.rt.dispose(); this.rt = size ? new THREE.WebGLCubeRenderTarget(size, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }) : null; if (!size) { MIRROR.cube.value = null; return; } this.cube = new THREE.CubeCamera(0.25, 1000, this.rt); this.cube.coordinateSystem = this.g.engine.renderer.coordinateSystem; this.cube.updateCoordinateSystem(); this.cube.updateMatrixWorld(true); MIRROR.cube.value = this.rt.texture; this.all = 6; }
  // houses, palms and lamps around a new middle
  fill() {
    const m = this.mid, A = this.arr; let n = 0; const put = (d) => { if (n >= CAP) return; A[0].array.set(d.slice(0, 4), n * 4); A[1].array.set(d.slice(4, 8), n * 4); A[2].array.set(d.slice(8, 12), n * 4); n++; }; put([m.x - 700, -1, m.z - 700, GROUND, m.x + 700, 0, m.z + 700, 0, 0, 0, 0, 0]);
    for (const [k, R] of [['house', REACH], ['lamp', 90], ['tube', 130], ['palm', 75]]) for (const [x, z, d] of this.stock[k]) if ((x - m.x) ** 2 + (z - m.z) ** 2 < R * R) put(d); this.geo.instanceCount = n; for (const a of A) { a.clearUpdateRanges(); a.addUpdateRange(0, n * 4); a.needsUpdate = true; }
  }
  update(dt = 1 / 60) {
    const g = this.g, E = g.engine, size = E.q.mirror, use = this.on && size > 0 && !g.noDraw, inside = (HWX.interiors && HWX.interiors.k) || 0, goal = use ? 1 - Math.min(1, inside * 1.2) : 0; this.k += Math.max(-0.1, Math.min(0.1, goal - this.k)); if (goal && this.k < 0.05 && !this.rt) this.k = goal; MIRROR.on.value.x = this.k; if (!use) { if (this.k <= 0 && this.rt) this.resize(0); return; }
    if (!this.stock) this.build(); this.resize(size); const pl = g.player, car = pl && pl.state === 'car' && pl.vehicle, W = this.want; if (car) W.copy(car.group.position).add(this.f.set(0, 1, 0)); else { E.camera.getWorldDirection(this.f); W.copy(E.camera.position).addScaledVector(this.f, 7); W.y = Math.max(1, Math.min(W.y, E.camera.position.y)); }
    if (this.at.distanceToSquared(W) > 900 || Math.abs(this.hour - g.sky.hour) > 0.2) this.all = 6; this.at.copy(W); this.hour = g.sky.hour; if ((this.mid.x - W.x) ** 2 + (this.mid.z - W.z) ** 2 > MOVE * MOVE) { this.mid.copy(W); this.fill(); }
    const s = g.sky, u = this.u, up = s.sunUp ? s.sunIntensity / Math.PI : 0; u.uSun.value.copy(s.sunDir); u.uSunC.value.setRGB(s.sunColor.r * up, s.sunColor.g * up, s.sunColor.b * up); u.uSky.value.copy(s.mean); u.uLamps.value = s.lamps; u.uWet.value = g.world.light.u.clWet.value.x;
    const R = E.renderer, rt = R.getRenderTarget(), ac = R.autoClear; R.autoClear = true;
    try { for (let n = this.all || 1; n > 0; n--) { const f = this.face; this.face = (f + 1) % 6; this.rt.texture.mipmapsAutoUpdate = n === 1; R.setRenderTarget(this.rt, f); R.render(this.scene, this.cube.children[f]); } this.all = 0; } finally { R.setRenderTarget(rt); R.autoClear = ac; }
  }
}
