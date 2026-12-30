// Light and shade that cars put on the street, all in one draw call: the soft dark patch every car stands on, the pools its head and
// tail lamps throw on the road, the glare of lamps that look at the camera, and their long mirror images on a wet road.
// One quad each; picture = colour + (what is behind) * alpha, so the same quad can darken the road (alpha < 1), light it up in its own
// texture (alpha > 1, the frame buffer holds bright values) or add glare (alpha = 1).
// Where the beams of several cars cross, their quads multiply each other: two would give 100 times the light, four 10,000. So every beam looks up
// the others at that spot (uB, uS), works out the light of all of them together and takes only its own share of it.
import * as THREE from 'three';

const CAP = 420, SHADE = 0, BEAM = 1, POOL = 2, STREAK = 3, GLARE = 4;
const VERT = `attribute vec4 iFx; attribute vec4 iFc; varying vec2 vQ; varying vec2 vW; flat varying vec4 vF; flat varying vec4 vC; varying float vD;
void main() { vQ = position.xz * 2.0; vF = iFx; vC = iFc; vec4 mv;
  if ( iFx.x > 3.5 ) { mv = viewMatrix * vec4( instanceMatrix[3].xyz, 1.0 ); float d = max( 0.5, -mv.z ), s = iFx.y + d * iFx.z; mv.xy += position.xz * 2.0 * s; mv.z += min( 0.35, d * 0.2 ); }
  else { mv = viewMatrix * instanceMatrix * vec4( position, 1.0 ); if ( iFx.x > 0.5 ) { vec3 d = normalize( mv.xyz ); mv.xyz -= d * min( length( mv.xyz ) * 0.5, 0.18 / max( 0.03, abs( ( vec4( d, 0.0 ) * viewMatrix ).y ) ) ); } } // same place in the picture, a little nearer: kerbs and wheels do not hide it
  vD = -mv.z; vW = ( instanceMatrix * vec4( position, 1.0 ) ).xz; gl_Position = projectionMatrix * mv; }`;
const NB = 10;
const FRAG = `varying vec2 vQ; varying vec2 vW; flat varying vec4 vF; flat varying vec4 vC; varying float vD; uniform vec4 uB[${NB}]; uniform vec2 uS[${NB}]; uniform int uN; uniform highp sampler2DArray clMap; uniform vec4 clBox; uniform vec4 clK;
// how much of its full strength a beam keeps here. The quad multiplies the light that already lies on the road, but a headlamp adds the same light everywhere: right on a dark road, white
// under street lamps (about thirty times brighter). So: what an unlit road would get, divided by what the baked lamps of the town (citylight.js) already give at this spot
float room( vec2 p ) { if ( clK.y < 0.001 ) return 1.0; vec3 l = texture( clMap, vec3( ( p - clBox.xy ) * clBox.zw, 1.0 ) ).rgb; return min( 1.0, 0.075 / ( 0.035 + dot( l * l * l, vec3( 0.21, 0.72, 0.07 ) ) * 2.4 * clK.y ) ); }
// light of one pair of low beams, y metres ahead of the lamps and x to the side: sharp upper cut-off far out, a little further on the kerb side, two overlapping cones
float lowBeam( float x, float y, float side ) { if ( y < 0.3 || y > 26.0 || abs( x ) > 8.5 ) return 0.0; float k = 0.0, w = 0.34 + 0.2 * y, m = 0.42 + 0.58 * exp( - pow( ( y - 7.5 ) / 6.5, 2.0 ) ), reach = 25.0 - 5.5 * smoothstep( -1.0, 1.2, x / ( 0.8 + 0.1 * y ) );
  for ( int i = 0; i < 2; i ++ ) { float s = i == 0 ? 1.0 : -1.0, u = ( x - s * side - 0.012 * y * s ) / w; k += exp( - u * u * 0.8 ); }
  return k * m * ( 1.0 - smoothstep( reach * 0.62, reach, y ) ) * smoothstep( 0.35, 2.4, y ) * ( 1.0 - smoothstep( 6.8, 8.5, abs( x ) ) ); }
float box( vec2 p, vec2 h, float r ) { vec2 d = abs( p ) - h + r; return length( max( d, 0.0 ) ) + min( max( d.x, d.y ), 0.0 ) - r; }
void main() { vec3 c = vec3( 0.0 ); float a = 1.0;
  if ( vF.x < 0.5 ) { // F: half width, half length, half wheelbase; C: strength, tyre half width
    vec2 p = vQ * ( vF.yz + 0.7 ); float o = box( p, vF.yz - 0.12, 0.4 ), s = 1.0 - smoothstep( -0.5, 0.62, o ); s *= s * ( 1.35 - 0.35 * s ); vec2 t = ( abs( p ) - vec2( vF.y - vC.y - 0.04, vF.w ) ) / vec2( vC.y + 0.05, 0.27 ); a = 1.0 - vC.x * max( 0.88 * s, 0.94 * exp( - dot( t, t ) ) );
  } else if ( vF.x < 1.5 ) { // low beam. F: number in the list (-1: not in it), length, lamp distance from the middle
    float own = vC.a * lowBeam( vQ.x * 8.5, ( vQ.y * 0.5 + 0.5 ) * vF.z, vF.w ), all = own; if ( own < 0.002 ) discard;
    for ( int i = 0; i < ${NB}; i ++ ) { if ( i >= uN ) break; if ( float( i ) == vF.y ) continue; vec4 b = uB[i]; vec2 d = vW - b.xy; all += uS[i].y * lowBeam( d.x * b.w - d.y * b.z, dot( d, b.zw ), uS[i].x ); }
    float lit = all < 7.0 ? all : 7.0 + ( all - 7.0 ) / ( 1.0 + ( all - 7.0 ) * 0.3 ), part = own / all; lit *= room( vW ); a = pow( 1.0 + lit, part ); c = vC.rgb * lit * part * 0.004;
  } else if ( vF.x < 2.5 ) { float y = 0.5 - vQ.y * 0.5, r = length( vQ ), k = vF.y > 0.5 ? exp( - vQ.x * vQ.x * 3.2 ) * ( 1.0 - smoothstep( 0.75, 1.0, abs( vQ.x ) ) ) * smoothstep( 0.0, 0.08, y ) * pow( 1.0 - y, 2.2 ) * 1.5 : pow( 1.0 - smoothstep( 0.0, 1.0, r ), 2.0 ); c = vC.rgb * k * 0.05; a = 1.0 + vC.a * k; } // on the road behind the tail lamps (F.y = 1); round, under a siren
  else if ( vF.x < 3.5 ) { float x = abs( vQ.x ), y = vQ.y * 0.5 + 0.5, k = exp( - x * x * 5.0 ) * smoothstep( 0.0, 0.12, y ) * ( 1.0 - smoothstep( 0.25, 1.0, y ) ); k *= 0.75 + 0.25 * sin( y * 60.0 + vF.w * 9.0 ) * sin( y * 23.0 + vF.w ); c = vC.rgb * k; } // mirror image on wet asphalt
  else { float r = length( vQ ), k = exp( - r * r * 26.0 ) * 1.2 + 0.16 * pow( max( 0.0, 1.0 - r ), 3.0 ), s = max( 0.0, 1.0 - abs( vQ.y ) * 34.0 ) * max( 0.0, 1.0 - abs( vQ.x ) ); k += vF.w * s * s * 0.35; c = vC.rgb * k * ( 1.0 - smoothstep( 0.85, 1.0, r ) ); }
  gl_FragColor = vec4( min( c, vec3( 40.0 ) ), a ); }`;

export class CarFx {
  constructor(game, root) {
    this.g = game; const P = new THREE.PlaneGeometry(1, 1); P.rotateX(-Math.PI / 2); // x right, z forward
    this.uB = Array.from({ length: NB }, () => new THREE.Vector4()); this.uS = Array.from({ length: NB }, () => new THREE.Vector2()); this.beams = []; const M = (this.mat = new THREE.ShaderMaterial({ uniforms: { uB: { value: this.uB }, uS: { value: this.uS }, uN: { value: 0 }, clMap: { value: null }, clBox: { value: new THREE.Vector4() }, clK: { value: new THREE.Vector4() } }, vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.SrcAlphaFactor, side: THREE.DoubleSide, forceSinglePass: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, toneMapped: false })); M.name = 'carfx';
    const m = (this.mesh = new THREE.InstancedMesh(P, M, CAP)); this.fx = new THREE.InstancedBufferAttribute(new Float32Array(CAP * 4), 4); this.fc = new THREE.InstancedBufferAttribute(new Float32Array(CAP * 4), 4); for (const a of [m.instanceMatrix, this.fx, this.fc]) a.setUsage(THREE.DynamicDrawUsage);
    P.setAttribute('iFx', this.fx); P.setAttribute('iFc', this.fc); m.frustumCulled = false; m.matrixAutoUpdate = false; m.count = 0; m.visible = false; m.renderOrder = 2; m.userData = { kind: 'cars', sub: 'shade and light', treatAsOpaque: true }; root.add(m); this.n = 0;
  }
  begin() { this.n = 0; this.beams.length = 0; const L = this.g.world.light; if (L && !this.town) { this.town = true; for (const k of ['clMap', 'clBox', 'clK']) this.mat.uniforms[k] = L.u[k]; } } // (the same objects: they change with the hour)
  put(kind, a, b, c, r, g, bl, k) { const i = this.n++ * 4, F = this.fx.array, C = this.fc.array; F[i] = kind; F[i + 1] = a; F[i + 2] = b; F[i + 3] = c; C[i] = r; C[i + 1] = g; C[i + 2] = bl; C[i + 3] = k; return i * 4; }
  // flat quad: middle, unit vectors to its right and forwards, size
  flat(o, x, y, z, rx, ry, rz, fx, fy, fz, w, l) { const m = this.mesh.instanceMatrix.array, ux = fy * rz - fz * ry, uy = fz * rx - fx * rz, uz = fx * ry - fy * rx; m[o] = rx * w; m[o + 1] = ry * w; m[o + 2] = rz * w; m[o + 3] = 0; m[o + 4] = ux; m[o + 5] = uy; m[o + 6] = uz; m[o + 7] = 0; m[o + 8] = fx * l; m[o + 9] = fy * l; m[o + 10] = fz * l; m[o + 11] = 0; m[o + 12] = x; m[o + 13] = y; m[o + 14] = z; m[o + 15] = 1; }
  at(o, x, y, z) { const m = this.mesh.instanceMatrix.array; m.fill(0, o, o + 16); m[o + 12] = x; m[o + 13] = y; m[o + 14] = z; m[o + 15] = 1; }

  // the patch under a car follows the road under its wheels, not the leaning body
  shade(v, k, far) {
    if (this.n >= CAP || k < 0.02) return; const e = v.group.matrixWorld.elements, T = v.T, K = v.model.kit, W = v.wheels, h = (w) => (w ? w.pivot.position.y - (w.r || T.r) : 0), fl = h(W[0]), fr = h(W[1]), rl = h(W[2]), rr = h(W[3]), y = (fl + fr + rl + rr) / 4, sx = (fl + rl - fr - rr) / (2 * (T.W - 0.28)), sz = (fl + fr - rl - rr) / (2 * T.wb), s = (K && K.D.shift) || 0;
    let ax = e[0] + e[4] * sx, ay = e[1] + e[5] * sx, az = e[2] + e[6] * sx, bx = e[8] + e[4] * sz, by = e[9] + e[5] * sz, bz = e[10] + e[6] * sz; const la = 1 / Math.hypot(ax, ay, az), lb = 1 / Math.hypot(bx, by, bz); ax *= la; ay *= la; az *= la; bx *= lb; by *= lb; bz *= lb;
    const o = this.put(SHADE, T.W / 2, T.L / 2, T.wb / 2, k, K ? K.tyre / 2 : 0.12, 0, 0), up = y + 0.012 + far * 0.0004; this.flat(o, e[12] + e[4] * up + bx * s, e[13] + e[5] * up + by * s, e[14] + e[6] * up + bz * s, ax, ay, az, bx, by, bz, T.W + 1.4, T.L + 1.4);
  }
  // lamps of one car. on: headlamps 0..1, tail 0..1, brake 0..1, dark: how much the lamps matter (night), wet: water on the road
  lamps(v, cam, on, tail, brake, dark, wet, own, sir) {
    const e = v.group.matrixWorld.elements; if (e[5] < 0.75 || this.n > CAP - 14) return; const T = v.T, K = v.model.kit, A = K && K.lampF, B = K && K.lampR, s = (K && K.D.shift) || 0, hf = T.L / 2 + s, hr = -T.L / 2 + s, fl = Math.hypot(e[8], e[10]) || 1, fx = e[8] / fl, fz = e[10] / fl, px = e[12], py = e[13], pz = e[14], dx = cam.x - px, dy = cam.y - py, dz = cam.z - pz, dist = Math.hypot(dx, dz), side = A ? A[0] : T.W * 0.36, fade = Math.min(1, Math.max(0, (170 - dist) / 50)), facing = (dx * fx + dz * fz) / (dist || 1);
    if (on > 0.02 && dark > 0.02 && fade > 0) { const k = on * dark * fade * (own ? 0.8 : 1), o = this.put(BEAM, -1, 27, side, 1.0, 0.93, 0.8, 8.5 * k); this.beams.push({ i: this.n - 1, d: dist, x: px + fx * (hf - 0.2), z: pz + fz * (hf - 0.2), fx, fz, side, s: 8.5 * k }); this.flat(o, px + fx * (hf + 13.3), py + 0.03, pz + fz * (hf + 13.3), fz, 0, -fx, fx, 0, fz, 17, 27); }
    const red = tail * 0.16 + brake * 0.8; if (red > 0.02 && dark > 0.02 && dist < 90) { const k = red * dark * fade, o = this.put(POOL, 1, 0, 0, k, 0.02 * k, 0.012 * k, 1.3 * k); this.flat(o, px + fx * (hr - 1.7), py + 0.028, pz + fz * (hr - 1.7), fz, 0, -fx, fx, 0, fz, 4.4, 3.7); }
    if (sir) { let many = 1; for (const w of this.g.vehicles.list) if (w !== v && w.siren && !w.dead && !w.stowed && w.group.position.distanceToSquared(v.group.position) < 196) many++; const k = ((0.25 + 0.75 * dark) * fade) / many, r = sir === 1, o = this.put(POOL, 0, 0, 0, r ? 5 * k : 0.1 * k, r ? 0.08 * k : 0.5 * k, r ? 0.05 * k : 5.5 * k, 2.4 * k); this.flat(o, px, py + 0.032, pz, fz, 0, -fx, fx, 0, fz, 17, 17); const g = this.put(GLARE, 0.55, 0.012, 1, (r ? 7 : 0.2) * (0.3 + dark), (r ? 0.12 : 0.8) * (0.3 + dark), (r ? 0.1 : 9) * (0.3 + dark), 0); this.at(g, px + e[4] * (T.H + 0.1) + e[0] * (r ? 0.3 : -0.3), py + e[5] * (T.H + 0.1), pz + e[6] * (T.H + 0.1) + e[2] * (r ? 0.3 : -0.3)); }
    // glare: only lamps that look at the camera, stronger the more directly they do
    const lampsAt = facing > 0.05 ? [A ? A[2] : hf - 0.12, A ? A[1] : T.belt * 0.76, on, 1, 0.94, 0.83] : facing < -0.05 ? [B ? B[2] : hr + 0.1, B ? B[1] : T.belt * 0.92, tail * 0.16 + brake * 0.5, 1, 0.05, 0.03] : null, out = facing > 0 ? side : B ? B[0] : T.W * 0.36; if (!lampsAt || lampsAt[2] < 0.01 || dist > 320) return;
    const [z, y, k0, r, g, b] = lampsAt, look = Math.min(1, Math.abs(facing)), k = k0 * (0.12 + 0.88 * Math.pow(look, facing > 0 ? 10 : 2)) * (0.1 + 0.9 * dark), size = facing > 0 ? 0.16 : 0.13, per = facing > 0 ? 0.0042 : 0.0026;
    for (const q of [out, -out]) { const x = px + e[0] * q + e[4] * y + e[8] * z, yy = py + e[1] * q + e[5] * y + e[9] * z, zz = pz + e[2] * q + e[6] * y + e[10] * z; const I = (facing > 0 ? 7 : 5) * k; if (I > 0.02) this.at(this.put(GLARE, size, per, facing > 0 ? look * look : 0, r * I, g * I, b * I, 0), x, yy, zz);
      if (wet > 0.03 && I > 0.05 && dist > 4) { const ux = (cam.x - x) / dist, uz = (cam.z - zz) / dist, H = Math.max(0.6, cam.y - py), near = (y / (y + H)) * dist, len = Math.min(dist * 0.8, 1.5 + near * 1.6 + dist * 0.12), w = 0.35 + dist * 0.012, J = I * wet * 0.5, o = this.put(STREAK, 0, 0, (q > 0 ? 1.7 : 4.1), r * J, g * J, b * J, 0); this.flat(o, x + ux * (near * 0.35 + len / 2), py + 0.026, zz + uz * (near * 0.35 + len / 2), uz, 0, -ux, ux, 0, uz, w, len); } }
  }
  end() { const m = this.mesh, n = this.n, B = this.beams; if (B.length > 1) B.sort((a, b) => a.d - b.d); const nb = Math.min(NB, B.length); for (let i = 0; i < nb; i++) { const b = B[i]; this.uB[i].set(b.x, b.z, b.fx, b.fz); this.uS[i].set(b.side, b.s); this.fx.array[b.i * 4 + 1] = i; } this.mat.uniforms.uN.value = nb; m.count = n; m.visible = n > 0; if (n) for (const [a, s] of [[m.instanceMatrix, 16], [this.fx, 4], [this.fc, 4]]) { a.clearUpdateRanges(); a.addUpdateRange(0, n * s); a.needsUpdate = true; } }
}
