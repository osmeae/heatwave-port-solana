import * as THREE from 'three';
import { HWX } from '../core/hooks.js';
import { HWW } from './arsenal.js';
import { GROUPS } from '../world/physics.js';
import { MAP } from '../world/citygen.js';
import { hwCS } from '../core/camshake.js';
import { damp, clamp, smooth } from '../core/utils.js';
import { rotWorld, LAYERS } from '../entities/characters.js';
import { Ped } from '../game/peds.js';
import { hwPh } from '../core/vendor-hooks.js';

/* r15b combat feel (HWX.cb): recoil that recovers, muzzle flashes, tracer and spark streaks, surface impacts, hit reactions, kill and headshot feedback, heat streak, explosions, melee impact frames. Bundle scope: L=Vector3, Ht=Quaternion, R=Matrix4, zn=Object3D, gi=Mesh, Hi=InstancedMesh, Hr=BufferGeometry, Dr=BufferAttribute, bo=ShaderMaterial, ii=MeshBasicMaterial, So=MeshStandardMaterial, co=PlaneGeometry, xa=BoxGeometry, _a=CanvasTexture, bh=clamp, Ch=damp, Sh=smoothstep, Ny=rotate bone about a world axis. */
const HWC = (HWX.cb = (() => {
  const C = {
    on: 1,
    err: 0,
    errMsg: ``,
    slowOn: 1,
    n: {
      shot: 0,
      imp: 0,
      ex: 0,
      kill: 0,
      hs: 0,
      hit: 0,
      fl: 0,
      st: 0,
      sp: 0,
      gl: 0,
      wz: 0,
    },
    ms: {
      shot: 0,
      shotMax: 0,
      ex: 0,
      exMax: 0,
      tick: 0,
      tickMax: 0,
    },
  };
  let g = null,
    LN = false,
    built = false,
    warm = 0;
  const V = () => new THREE.Vector3(),
    T0 = V(),
    T1 = V(),
    T2 = V(),
    T3 = V(),
    T4 = V(),
    T5 = V(),
    T6 = V(),
    UPV = new THREE.Vector3(0, 1, 0),
    Q0 = new THREE.Quaternion(),
    O0 = new THREE.Object3D(),
    M0 = new THREE.Matrix4(),
    S0 = new THREE.Vector3(1, 1, 1);
  const rnd = Math.random,
    rs = s => (rnd() - 0.5) * 2 * s,
    TAU = Math.PI * 2;
  const fail = x => {
    C.err++;
    C.errMsg = String((x && x.stack) || x).slice(0, 300);
    if (C.err < 4) {
      console.error(x);
    }
  };
  const now = () => performance.now();
  /* ---------- particle helpers on the stock pools (no allocation: emit copies its inputs) ---------- */
  const CA = [0, 0, 0, 0],
    CB = [0, 0, 0, 0];
  function cc(r, gg, b, a, r2, g2, b2, a2) {
    CA[0] = r;
    CA[1] = gg;
    CA[2] = b;
    CA[3] = a;
    CB[0] = r2;
    CB[1] = g2;
    CB[2] = b2;
    CB[3] = a2;
  }
  function eA(p, vx, vy, vz, life, s, gr, drag, grav) {
    T5.set(vx, vy, vz);
    g.fx.add.emit(p, T5, life, s, gr, CA, CB, drag, grav);
  }
  function eS(p, vx, vy, vz, life, s, gr, drag, grav) {
    T5.set(vx, vy, vz);
    g.fx.smoke.emit(p, T5, life, s, gr, CA, CB, drag, grav);
  }
  function camD(p) {
    return g.engine.camera.position.distanceTo(p);
  }
  function lod(p) {
    let d = camD(p);
    return d < 22 ? 1 : d < 55 ? 0.65 : d < 110 ? 0.4 : 0;
  }
  /* ---------- streaks: tracers and spark streaks, camera-facing quads, one draw call ---------- */
  const SK = {};
  function mkStreaks(scene) {
    const N = (SK.n = LN ? 48 : 84);
    for (const k of ['ox', 'oy', 'oz', 'dx', 'dy', 'dz', 'D', 's', 'v', 'len', 'w', 'life', 'max', 'gr', 'cr', 'cg', 'cb', 'ca', 'kind', 'fade']) {
      SK[k] = new Float32Array(N);
    }
    SK.on = new Uint8Array(N);
    SK.i = 0;
    SK.live = 0;
    const geo = new THREE.BufferGeometry(),
      P = (SK.P = new Float32Array(N * 12)),
      Cc = (SK.Cc = new Float32Array(N * 16)),
      Q = new Float32Array(N * 4),
      I = new Uint16Array(N * 6);
    for (let i = 0; i < N; i++) {
      Q.set([-1, 1, 1, -1], i * 4);
      I.set([i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3], i * 6);
    }
    geo.setAttribute('position', new THREE.BufferAttribute(P, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('c', new THREE.BufferAttribute(Cc, 4).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('q', new THREE.BufferAttribute(Q, 1));
    geo.setIndex(new THREE.BufferAttribute(I, 1));
    const mat = new THREE.ShaderMaterial({
      vertexShader:
        'attribute vec4 c;attribute float q;varying vec4 vC;varying float vQ;void main(){vC=c;vQ=q;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}',
      fragmentShader: 'varying vec4 vC;varying float vQ;void main(){float k=1.0-vQ*vQ;gl_FragColor=vec4(vC.rgb*(0.6+0.8*k),vC.a*k);}',
      transparent: true,
      depthWrite: false,
      blending: 2,
    });
    const m = (SK.mesh = new THREE.Mesh(geo, mat));
    m.frustumCulled = false;
    m.renderOrder = 11;
    m.matrixAutoUpdate = false;
    scene.add(m);
  }
  function slot() {
    const N = SK.n;
    let i = SK.i;
    SK.i = (i + 1) % N;
    return i;
  }
  /* kind 0 = tracer (o,d,D,s travelled,v speed), 1 = spark (pos o, vel d*v, gravity), 2 = static trail o..o+d*D fading */
  function tracerStreak(a, b, pl, id) {
    let dx = b.x - a.x,
      dy = b.y - a.y,
      dz = b.z - a.z,
      D = Math.hypot(dx, dy, dz);
    if (D < 1.6) {
      return;
    }
    const i = slot();
    if (!SK.on[i]) {
      SK.live++;
    }
    SK.on[i] = 1;
    SK.kind[i] = 0;
    SK.ox[i] = a.x;
    SK.oy[i] = a.y;
    SK.oz[i] = a.z;
    SK.dx[i] = dx / D;
    SK.dy[i] = dy / D;
    SK.dz[i] = dz / D;
    SK.D[i] = D;
    SK.s[i] = Math.min(0.7, D * 0.3);
    const sn = id === 'sniper',
      sg = id === 'shotgun';
    SK.v[i] = sn ? 1150 : pl ? 430 : 310;
    SK.len[i] = sn ? 15 : sg ? 2.6 : pl ? 6 : 4.2;
    SK.w[i] = sn ? 0.03 : sg ? 0.013 : pl ? 0.021 : 0.019;
    if (pl) {
      SK.cr[i] = 2.1;
      SK.cg[i] = 1.65;
      SK.cb[i] = 0.95;
      SK.ca[i] = 0.85;
    } else {
      SK.cr[i] = 2.3;
      SK.cg[i] = 0.75;
      SK.cb[i] = 0.38;
      SK.ca[i] = 0.8;
    }
    SK.life[i] = SK.max[i] = 1;
    if (sn) {
      /* sniper: a faint lingering trail through the air */ const j = slot();
      if (!SK.on[j]) {
        SK.live++;
      }
      SK.on[j] = 1;
      SK.kind[j] = 2;
      SK.ox[j] = a.x;
      SK.oy[j] = a.y;
      SK.oz[j] = a.z;
      SK.dx[j] = dx / D;
      SK.dy[j] = dy / D;
      SK.dz[j] = dz / D;
      SK.D[j] = D;
      SK.w[j] = 0.012;
      SK.cr[j] = 0.8;
      SK.cg[j] = 0.86;
      SK.cb[j] = 0.95;
      SK.ca[j] = 0.22;
      SK.life[j] = SK.max[j] = 0.7;
    }
  }
  function sparkStreak(p, vx, vy, vz, life, hot = 1) {
    const i = slot();
    if (!SK.on[i]) {
      SK.live++;
    }
    SK.on[i] = 1;
    SK.kind[i] = 1;
    SK.ox[i] = p.x;
    SK.oy[i] = p.y;
    SK.oz[i] = p.z;
    const v = Math.hypot(vx, vy, vz) || 1;
    SK.dx[i] = vx;
    SK.dy[i] = vy;
    SK.dz[i] = vz;
    SK.v[i] = v;
    SK.len[i] = 0.018;
    SK.w[i] = 0.011;
    SK.gr[i] = 9.8;
    SK.cr[i] = 2.6 * hot;
    SK.cg[i] = 1.5 * hot;
    SK.cb[i] = 0.5 * hot;
    SK.ca[i] = 1;
    SK.life[i] = SK.max[i] = life;
  }
  function killStreak(i) {
    SK.on[i] = 0;
    SK.live--;
    SK.P.fill(0, i * 12, i * 12 + 12);
    SK.Cc.fill(0, i * 16, i * 16 + 16);
  }
  function stepStreaks(dt) {
    const m = SK.mesh;
    if (!m) {
      return;
    }
    if (SK.live <= 0 && warm <= 0) {
      m.visible = false;
      return;
    }
    m.visible = true;
    const N = SK.n,
      P = SK.P,
      Cc = SK.Cc,
      cp = g.engine.camera.position;
    for (let i = 0; i < N; i++) {
      if (!SK.on[i]) {
        continue;
      }
      let hx,
        hy,
        hz,
        tx,
        ty,
        tz,
        a = SK.ca[i],
        k = SK.kind[i];
      if (k === 0) {
        SK.s[i] += SK.v[i] * dt;
        const s = SK.s[i],
          D = SK.D[i];
        if (s - SK.len[i] >= D) {
          killStreak(i);
          continue;
        }
        const hs = Math.min(s, D),
          ts = Math.max(0, s - SK.len[i]);
        hx = SK.ox[i] + SK.dx[i] * hs;
        hy = SK.oy[i] + SK.dy[i] * hs;
        hz = SK.oz[i] + SK.dz[i] * hs;
        tx = SK.ox[i] + SK.dx[i] * ts;
        ty = SK.oy[i] + SK.dy[i] * ts;
        tz = SK.oz[i] + SK.dz[i] * ts;
        if (s > D) {
          a *= Math.max(0, 1 - (s - D) / SK.len[i]);
        }
      } else if (k === 1) {
        SK.life[i] -= dt;
        if (SK.life[i] <= 0) {
          killStreak(i);
          continue;
        }
        SK.dy[i] -= SK.gr[i] * dt;
        const dr = Math.exp(-1.6 * dt);
        SK.dx[i] *= dr;
        SK.dy[i] *= dr;
        SK.dz[i] *= dr;
        SK.ox[i] += SK.dx[i] * dt;
        SK.oy[i] += SK.dy[i] * dt;
        SK.oz[i] += SK.dz[i] * dt;
        const bl = Math.min(0.035, 0.6 / Math.max(4, Math.hypot(SK.dx[i], SK.dy[i], SK.dz[i])));
        hx = SK.ox[i];
        hy = SK.oy[i];
        hz = SK.oz[i];
        tx = hx - SK.dx[i] * bl;
        ty = hy - SK.dy[i] * bl;
        tz = hz - SK.dz[i] * bl;
        a *= SK.life[i] / SK.max[i];
      } else {
        SK.life[i] -= dt;
        if (SK.life[i] <= 0) {
          killStreak(i);
          continue;
        }
        tx = SK.ox[i];
        ty = SK.oy[i];
        tz = SK.oz[i];
        hx = tx + SK.dx[i] * SK.D[i];
        hy = ty + SK.dy[i] * SK.D[i];
        hz = tz + SK.dz[i] * SK.D[i];
        a *= SK.life[i] / SK.max[i];
      }
      /* camera-facing side vector; width never thinner than ~1.5 px */
      let sx = hx - tx,
        sy = hy - ty,
        sz = hz - tz,
        mx = (hx + tx) / 2 - cp.x,
        my = (hy + ty) / 2 - cp.y,
        mz = (hz + tz) / 2 - cp.z,
        cx = sy * mz - sz * my,
        cy = sz * mx - sx * mz,
        cz = sx * my - sy * mx,
        cl = Math.hypot(cx, cy, cz),
        dc = Math.hypot(mx, my, mz);
      if (cl < 1e-7) {
        cx = 1;
        cy = 0;
        cz = 0;
        cl = 1;
      }
      const w = (Math.max(SK.w[i], dc * 0.0021) * 0.5) / cl;
      cx *= w;
      cy *= w;
      cz *= w;
      const o = i * 12;
      P[o] = tx - cx;
      P[o + 1] = ty - cy;
      P[o + 2] = tz - cz;
      P[o + 3] = tx + cx;
      P[o + 4] = ty + cy;
      P[o + 5] = tz + cz;
      P[o + 6] = hx + cx;
      P[o + 7] = hy + cy;
      P[o + 8] = hz + cz;
      P[o + 9] = hx - cx;
      P[o + 10] = hy - cy;
      P[o + 11] = hz - cz;
      const ta = k === 2 ? a : 0,
        q = i * 16,
        r = SK.cr[i],
        gg = SK.cg[i],
        b = SK.cb[i];
      Cc[q] = r;
      Cc[q + 1] = gg;
      Cc[q + 2] = b;
      Cc[q + 3] = ta;
      Cc[q + 4] = r;
      Cc[q + 5] = gg;
      Cc[q + 6] = b;
      Cc[q + 7] = ta;
      Cc[q + 8] = r;
      Cc[q + 9] = gg;
      Cc[q + 10] = b;
      Cc[q + 11] = a;
      Cc[q + 12] = r;
      Cc[q + 13] = gg;
      Cc[q + 14] = b;
      Cc[q + 15] = a;
    }
    const G = m.geometry;
    G.attributes.position.needsUpdate = true;
    G.attributes.c.needsUpdate = true;
  }
  /* ---------- muzzle flash petals: 3 quads per flash (2 side petals + front star), procedural shape ---------- */
  const FL = {
    n: 4,
    i: 0,
  };
  function mkFlash(scene) {
    const N = FL.n,
      geo = new THREE.BufferGeometry(),
      P = (FL.P = new Float32Array(N * 36)),
      U = new Float32Array(N * 24),
      K = new Float32Array(N * 12),
      Cc = (FL.Cc = new Float32Array(N * 48)),
      Sd = (FL.Sd = new Float32Array(N * 12)),
      I = new Uint16Array(N * 18);
    for (let f = 0; f < N; f++) {
      for (let q = 0; q < 3; q++) {
        const b = f * 12 + q * 4;
        U.set([0, 0, 1, 0, 1, 1, 0, 1], b * 2);
        K.fill(q === 2 ? 1 : 0, b, b + 4);
        I.set([b, b + 1, b + 2, b, b + 2, b + 3], (f * 3 + q) * 6);
      }
    }
    geo.setAttribute('position', new THREE.BufferAttribute(P, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('uv', new THREE.BufferAttribute(U, 2));
    geo.setAttribute('k', new THREE.BufferAttribute(K, 1));
    geo.setAttribute('c', new THREE.BufferAttribute(Cc, 4).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('sd', new THREE.BufferAttribute(Sd, 1).setUsage(THREE.DynamicDrawUsage));
    geo.setIndex(new THREE.BufferAttribute(I, 1));
    const mat = new THREE.ShaderMaterial({
      vertexShader:
        'attribute float k;attribute vec4 c;attribute float sd;varying vec2 vU;varying float vK;varying vec4 vC;varying float vS;void main(){vU=uv;vK=k;vC=c;vS=sd;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}',
      fragmentShader:
        'varying vec2 vU;varying float vK;varying vec4 vC;varying float vS;void main(){float a;if(vK<0.5){float x=vU.x,y=abs(vU.y*2.0-1.0);float w=(0.18+0.82*pow(1.0-x,0.8))*(0.72+0.28*sin(x*17.0+vS*40.0));a=smoothstep(w,w*0.35,y)*smoothstep(0.0,0.06,x)*pow(1.0-x,0.55);}else{vec2 p=vU*2.0-1.0;float r=length(p);float an=atan(p.y,p.x);float sp=0.28+0.72*pow(abs(cos(an*2.5+vS*6.2832)),5.0);a=smoothstep(sp,sp*0.15,r);}vec3 hot=mix(vC.rgb,vec3(3.2,2.9,2.4),a*a);gl_FragColor=vec4(hot,a*vC.a);}',
      transparent: true,
      depthWrite: false,
      blending: 2,
      side: 2,
    });
    const m = (FL.mesh = new THREE.Mesh(geo, mat));
    m.frustumCulled = false;
    m.renderOrder = 12;
    m.matrixAutoUpdate = false;
    scene.add(m);
    FL.t = new Float32Array(N);
    FL.max = new Float32Array(N);
    FL.live = 0;
  }
  function flashAt(o, d, Lm, Rr, dur, r, gg, b) {
    const f = FL.i;
    FL.i = (f + 1) % FL.n;
    if (!(FL.t[f] > 0)) {
      FL.live++;
    }
    FL.t[f] = dur;
    const u = Math.abs(d.y) < 0.9 ? T0.set(0, 1, 0) : T0.set(1, 0, 0);
    T1.crossVectors(d, u).normalize();
    T2.crossVectors(d, T1);
    const an = rnd() * TAU,
      ca = Math.cos(an),
      sa = Math.sin(an);
    T3.copy(T1).multiplyScalar(ca).addScaledVector(T2, sa);
    T4.copy(T2).multiplyScalar(ca).addScaledVector(T1, -sa);
    const P = FL.P,
      o3 = f * 36,
      ex = o.x + d.x * Lm,
      ey = o.y + d.y * Lm,
      ez = o.z + d.z * Lm;
    for (let q = 0; q < 2; q++) {
      const A = q ? T4 : T3,
        w = Rr * (q ? 0.85 : 1),
        ax = A.x * w,
        ay = A.y * w,
        az = A.z * w,
        j = o3 + q * 12;
      P[j] = o.x - ax;
      P[j + 1] = o.y - ay;
      P[j + 2] = o.z - az;
      P[j + 3] = ex - ax;
      P[j + 4] = ey - ay;
      P[j + 5] = ez - az;
      P[j + 6] = ex + ax;
      P[j + 7] = ey + ay;
      P[j + 8] = ez + az;
      P[j + 9] = o.x + ax;
      P[j + 10] = o.y + ay;
      P[j + 11] = o.z + az;
    }
    const fx = o.x + d.x * Lm * 0.06,
      fy = o.y + d.y * Lm * 0.06,
      fz = o.z + d.z * Lm * 0.06,
      R2 = Rr * 1.35,
      ux = T3.x * R2,
      uy = T3.y * R2,
      uz = T3.z * R2,
      vx = T4.x * R2,
      vy = T4.y * R2,
      vz = T4.z * R2,
      j = o3 + 24;
    P[j] = fx - ux - vx;
    P[j + 1] = fy - uy - vy;
    P[j + 2] = fz - uz - vz;
    P[j + 3] = fx + ux - vx;
    P[j + 4] = fy + uy - vy;
    P[j + 5] = fz + uz - vz;
    P[j + 6] = fx + ux + vx;
    P[j + 7] = fy + uy + vy;
    P[j + 8] = fz + uz + vz;
    P[j + 9] = fx - ux + vx;
    P[j + 10] = fy - uy + vy;
    P[j + 11] = fz - uz + vz;
    const sd = rnd();
    for (let j = 0; j < 12; j++) {
      FL.Cc[f * 48 + j * 4] = r;
      FL.Cc[f * 48 + j * 4 + 1] = gg;
      FL.Cc[f * 48 + j * 4 + 2] = b;
      FL.Cc[f * 48 + j * 4 + 3] = 1;
      FL.Sd[f * 12 + j] = sd;
    }
    FL.max[f] = dur;
    const G = FL.mesh.geometry;
    G.attributes.position.needsUpdate = true;
    G.attributes.c.needsUpdate = true;
    G.attributes.sd.needsUpdate = true;
  }
  function stepFlash(dt) {
    const m = FL.mesh;
    if (!m) {
      return;
    }
    if (FL.live <= 0 && warm <= 0) {
      m.visible = false;
      return;
    }
    m.visible = true;
    let ch = 0;
    for (let f = 0; f < FL.n; f++) {
      if (!(FL.t[f] > 0)) {
        continue;
      }
      FL.t[f] -= dt;
      ch = 1;
      const a = FL.t[f] > 0 ? Math.min(1, (FL.t[f] / FL.max[f]) * 1.6) : 0;
      if (FL.t[f] <= 0) {
        FL.live--;
        FL.P.fill(0, f * 36, f * 36 + 36);
      }
      for (let j = 0; j < 12; j++) {
        FL.Cc[f * 48 + j * 4 + 3] = a;
      }
    }
    if (ch) {
      const G = m.geometry;
      G.attributes.position.needsUpdate = true;
      G.attributes.c.needsUpdate = true;
    }
  }
  /* ---------- explosion pieces: flare billboard, ground shock ring, debris chunks, scorch decals ---------- */
  const XF = {},
    XR = [],
    DB = {},
    SC = {};
  function mkBlast(scene) {
    /* flare: 2 camera-facing quads */
    {
      const geo = new THREE.BufferGeometry(),
        P = (XF.P = new Float32Array(24)),
        U = new Float32Array([0, 0, 1, 0, 1, 1, 0, 1, 0, 0, 1, 0, 1, 1, 0, 1]),
        A = (XF.A = new Float32Array(8)),
        I = new Uint16Array([0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7]);
      geo.setAttribute('position', new THREE.BufferAttribute(P, 3).setUsage(THREE.DynamicDrawUsage));
      geo.setAttribute('uv', new THREE.BufferAttribute(U, 2));
      geo.setAttribute('a', new THREE.BufferAttribute(A, 1).setUsage(THREE.DynamicDrawUsage));
      geo.setIndex(new THREE.BufferAttribute(I, 1));
      const mat = new THREE.ShaderMaterial({
        vertexShader:
          'attribute float a;varying vec2 vU;varying float vA;void main(){vU=uv;vA=a;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}',
        fragmentShader:
          'varying vec2 vU;varying float vA;void main(){float r=length(vU*2.0-1.0);float k=pow(max(0.0,1.0-r),2.2);vec3 c=mix(vec3(2.6,1.1,0.35),vec3(3.4,3.0,2.5),k*k);gl_FragColor=vec4(c,k*vA);}',
        transparent: true,
        depthWrite: false,
        blending: 2,
      });
      const m = (XF.mesh = new THREE.Mesh(geo, mat));
      m.frustumCulled = false;
      m.renderOrder = 13;
      m.matrixAutoUpdate = false;
      scene.add(m);
      XF.t = new Float32Array(2);
      XF.max = new Float32Array([1, 1]);
      XF.s = new Float32Array(2);
      XF.p = [V(), V()];
      XF.i = 0;
      XF.live = 0;
    }
    /* shock rings: flat band, radial uv */
    {
      const SEG = 40,
        geo = new THREE.BufferGeometry(),
        P = new Float32Array((SEG + 1) * 6),
        U = new Float32Array((SEG + 1) * 4),
        I = [];
      for (let i = 0; i <= SEG; i++) {
        const a = (i / SEG) * TAU,
          c = Math.cos(a),
          s = Math.sin(a);
        P.set([c * 0.7, 0, s * 0.7, c, 0, s], i * 6);
        U.set([i / SEG, 0, i / SEG, 1], i * 4);
        if (i < SEG) {
          I.push(i * 2, i * 2 + 1, i * 2 + 3, i * 2, i * 2 + 3, i * 2 + 2);
        }
      }
      geo.setAttribute('position', new THREE.BufferAttribute(P, 3));
      geo.setAttribute('uv', new THREE.BufferAttribute(U, 2));
      geo.setIndex(I);
      for (let k = 0; k < 2; k++) {
        const mat = new THREE.ShaderMaterial({
          uniforms: {
            uA: {
              value: 0,
            },
            uC: {
              value: new THREE.Color(1, 0.75, 0.45),
            },
          },
          vertexShader: 'varying vec2 vU;void main(){vU=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}',
          fragmentShader:
            'uniform float uA;uniform vec3 uC;varying vec2 vU;void main(){float b=smoothstep(0.0,0.55,vU.y)*smoothstep(1.0,0.6,vU.y);gl_FragColor=vec4(uC*1.6,b*uA);}',
          transparent: true,
          depthWrite: false,
          blending: 2,
          side: 2,
        });
        const m = new THREE.Mesh(geo, mat);
        m.frustumCulled = false;
        m.renderOrder = 10;
        m.visible = false;
        scene.add(m);
        XR.push({
          m,
          t: 0,
          dur: 0.5,
          r: 10,
        });
      }
    }
    /* debris chunks */
    {
      const N = (DB.n = LN ? 24 : 44),
        geo = new THREE.BoxGeometry(1, 1, 1),
        mat = new THREE.MeshStandardMaterial({
          roughness: 0.85,
          metalness: 0.2,
        });
      try {
        g.world.setupMaterial(mat);
      } catch (e) {}
      const m = (DB.mesh = new THREE.InstancedMesh(geo, mat, N));
      m.frustumCulled = false;
      m.castShadow = false;
      m.receiveShadow = false;
      scene.add(m);
      for (const k of ['px', 'py', 'pz', 'vx', 'vy', 'vz', 'ax', 'ay', 'az', 'an', 'w', 'sx', 'sy', 'sz', 't', 'max', 'gy']) {
        DB[k] = new Float32Array(N);
      }
      DB.i = 0;
      DB.live = 0;
      M0.makeScale(0, 0, 0);
      for (let i = 0; i < N; i++) {
        m.setMatrixAt(i, M0);
        m.setColorAt(i, COL.set(1, 1, 1));
      }
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) {
        m.instanceColor.needsUpdate = true;
      }
    }
    /* scorch decals */
    {
      const cv = document.createElement('canvas');
      cv.width = cv.height = 64;
      const x = cv.getContext('2d');
      try {
        for (let k = 0; k < 9; k++) {
          const a = (k / 9) * TAU,
            r = 8 + rnd() * 10,
            gr = x.createRadialGradient(32 + Math.cos(a) * 6, 32 + Math.sin(a) * 6, 1, 32, 32, 22 + r * 0.4);
          gr.addColorStop(0, 'rgba(8,7,6,.5)');
          gr.addColorStop(0.55, 'rgba(18,15,12,.28)');
          gr.addColorStop(1, 'rgba(0,0,0,0)');
          x.fillStyle = gr;
          x.fillRect(0, 0, 64, 64);
        }
      } catch (e) {}
      const tx = new THREE.CanvasTexture(cv);
      tx.colorSpace = THREE.SRGBColorSpace;
      const mat = new THREE.MeshBasicMaterial({
        map: tx,
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -5,
        polygonOffsetUnits: -5,
        color: 0xffffff,
      });
      try {
        g.world.setupMaterial(mat);
      } catch (e) {}
      const N = (SC.n = LN ? 6 : 12),
        m = (SC.mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), mat, N));
      M0.makeScale(0, 0, 0);
      for (let i = 0; i < N; i++) {
        m.setMatrixAt(i, M0);
      }
      m.count = 1;
      m.frustumCulled = false;
      m.renderOrder = 3;
      scene.add(m);
      SC.i = 0;
    }
  }
  const COL = new THREE.Color();
  function flare(p, s, dur = 0.24) {
    const i = XF.i;
    XF.i = (i + 1) % 2;
    XF.live = 2;
    XF.t[i] = dur;
    XF.max[i] = dur;
    XF.s[i] = s;
    XF.p[i].copy(p);
  }
  function stepFlare(dt) {
    const m = XF.mesh;
    if (!m) {
      return;
    }
    if (XF.live <= 0 && warm <= 0) {
      m.visible = false;
      return;
    }
    let any = warm > 0;
    const cam = g.engine.camera;
    T0.set(1, 0, 0).applyQuaternion(cam.quaternion);
    T1.set(0, 1, 0).applyQuaternion(cam.quaternion);
    for (let i = 0; i < 2; i++) {
      let a = 0,
        s = 0;
      if (XF.t[i] > 0) {
        XF.t[i] -= dt;
        const u = 1 - Math.max(0, XF.t[i]) / XF.max[i];
        a = Math.pow(1 - u, 1.6);
        s = XF.s[i] * (0.55 + 0.45 * Math.sqrt(u));
        any = true;
      }
      /* pulled toward the camera so the ground does not cut the glow in half; still depth-tested so walls hide it */
      const q = XF.p[i],
        cp = cam.position,
        dx = cp.x - q.x,
        dy = cp.y - q.y,
        dz = cp.z - q.z,
        dl = Math.hypot(dx, dy, dz) || 1,
        pk = Math.min(XF.s[i] * 0.6, dl * 0.4) / dl,
        px = q.x + dx * pk,
        py = q.y + dy * pk,
        pz = q.z + dz * pk,
        P = XF.P,
        o = i * 12;
      for (let j = 0; j < 4; j++) {
        const sx = (j === 1 || j === 2 ? 1 : -1) * s,
          sy = (j >= 2 ? 1 : -1) * s;
        P[o + j * 3] = px + T0.x * sx + T1.x * sy;
        P[o + j * 3 + 1] = py + T0.y * sx + T1.y * sy;
        P[o + j * 3 + 2] = pz + T0.z * sx + T1.z * sy;
        XF.A[i * 4 + j] = a;
      }
    }
    m.visible = any;
    if (!any) {
      XF.live = 0;
    }
    if (any) {
      const G = m.geometry;
      G.attributes.position.needsUpdate = true;
      G.attributes.a.needsUpdate = true;
    }
  }
  function ring(p, r, dur, cr, cgg, cb) {
    let R0 = XR[0];
    for (const q of XR) {
      if (q.t <= 0) {
        R0 = q;
        break;
      } else {
        if (q.t < R0.t) {
          R0 = q;
        }
      }
    }
    R0.t = R0.dur = dur;
    R0.r = r;
    R0.m.position.copy(p);
    R0.m.material.uniforms.uC.value.setRGB(cr, cgg, cb);
    R0.m.visible = true;
    R0.m.scale.setScalar(0.01);
    R0.m.updateMatrix();
    XR.live = 1;
  }
  function stepRings(dt) {
    if (!XR.live && warm <= 0) {
      if (XR.vis) {
        for (const q of XR) {
          q.m.visible = false;
        }
      }
      XR.vis = 0;
      return;
    }
    XR.vis = 1;
    let n = 0;
    for (const q of XR) {
      if (!(q.t > 0)) {
        q.m.visible = warm > 0;
        continue;
      }
      q.t -= dt;
      n++;
      const u = 1 - Math.max(0, q.t) / q.dur,
        e = 1 - Math.pow(1 - u, 3);
      q.m.scale.setScalar(0.2 + q.r * e);
      q.m.material.uniforms.uA.value = Math.pow(1 - u, 1.4) * 0.85;
      if (q.t <= 0) {
        q.m.visible = false;
      }
    }
    XR.live = n;
  }
  function chunk(p, vx, vy, vz, s, life, gy, r, gg, b) {
    const i = DB.i;
    DB.i = (i + 1) % DB.n;
    if (!(DB.t[i] < DB.max[i])) {
      DB.live++;
    }
    DB.px[i] = p.x;
    DB.py[i] = p.y;
    DB.pz[i] = p.z;
    DB.vx[i] = vx;
    DB.vy[i] = vy;
    DB.vz[i] = vz;
    T6.set(rs(1), rs(1), rs(1)).normalize();
    DB.ax[i] = T6.x;
    DB.ay[i] = T6.y;
    DB.az[i] = T6.z;
    DB.an[i] = rnd() * TAU;
    DB.w[i] = 6 + rnd() * 14;
    DB.sx[i] = s * (0.6 + rnd() * 0.9);
    DB.sy[i] = s * (0.35 + rnd() * 0.5);
    DB.sz[i] = s * (0.6 + rnd() * 0.9);
    DB.t[i] = 0;
    DB.max[i] = life;
    DB.gy[i] = gy;
    DB.mesh.setColorAt(i, COL.setRGB(r, gg, b));
    DB.mesh.instanceColor.needsUpdate = true;
  }
  function stepDebris(dt) {
    const m = DB.mesh;
    if (!m) {
      return;
    }
    if (DB.live <= 0 && warm <= 0) {
      m.visible = false;
      return;
    }
    m.visible = true;
    let ch = 0;
    for (let i = 0; i < DB.n; i++) {
      if (!(DB.t[i] < DB.max[i])) {
        continue;
      }
      DB.t[i] += dt;
      ch = 1;
      if (DB.t[i] >= DB.max[i]) {
        DB.live--;
        M0.makeScale(0, 0, 0);
        m.setMatrixAt(i, M0);
        continue;
      }
      const rest = DB.vx[i] === 0 && DB.vy[i] === 0 && DB.vz[i] === 0;
      if (!rest) {
        DB.vy[i] -= 9.8 * dt;
        const d = Math.exp(-0.35 * dt);
        DB.vx[i] *= d;
        DB.vz[i] *= d;
        DB.px[i] += DB.vx[i] * dt;
        DB.py[i] += DB.vy[i] * dt;
        DB.pz[i] += DB.vz[i] * dt;
        DB.an[i] += DB.w[i] * dt;
        const fl = DB.gy[i] + DB.sy[i] * 0.5;
        if (DB.py[i] < fl) {
          DB.py[i] = fl;
          if (DB.vy[i] < -1.2) {
            DB.vy[i] *= -0.32;
            DB.vx[i] *= 0.55;
            DB.vz[i] *= 0.55;
            DB.w[i] *= 0.5;
          } else {
            DB.vx[i] = DB.vy[i] = DB.vz[i] = 0;
          }
        }
      }
      const k = Math.min(1, (DB.max[i] - DB.t[i]) / 0.6);
      T6.set(DB.ax[i], DB.ay[i], DB.az[i]);
      Q0.setFromAxisAngle(T6, DB.an[i]);
      T5.set(DB.px[i], DB.py[i], DB.pz[i]);
      S0.set(DB.sx[i] * k, DB.sy[i] * k, DB.sz[i] * k);
      M0.compose(T5, Q0, S0);
      m.setMatrixAt(i, M0);
    }
    if (ch) {
      m.instanceMatrix.needsUpdate = true;
    }
  }
  function scorch(p, n, s) {
    const m = SC.mesh;
    if (!m) {
      return;
    }
    const i = SC.i;
    SC.i = (i + 1) % SC.n;
    m.count = Math.max(m.count, i + 1);
    O0.position.copy(p).addScaledVector(n, 0.03);
    O0.lookAt(T0.copy(O0.position).add(n));
    O0.rotateZ(rnd() * TAU);
    O0.scale.setScalar(s);
    O0.updateMatrix();
    m.setMatrixAt(i, O0.matrix);
    m.instanceMatrix.needsUpdate = true;
  }
  /* ---------- sounds: made in src/audio, asked for by name ---------- */
  const sT = {};
  function sfx(name, pos, vol = 1, gap = 0) {
    const A = g && g.audio, t = A && A.ctx ? A.ctx.currentTime : 0;
    if (!A || (gap && sT[name] > t - gap)) return;
    sT[name] = t; A.play(name, { pos, vol });
  }
  /* ---------- weapon profiles ---------- */
  const MZ = {
    pistol: {
      L: 0.3,
      R: 0.1,
      li: 28,
      ld: 11,
      sm: 2,
      sp: 3,
      fl: 0.04,
      roll: 0.016,
      push: 0.035,
      fov: 0,
    },
    smg: {
      L: 0.24,
      R: 0.075,
      li: 20,
      ld: 9,
      sm: 1,
      sp: 2,
      fl: 0.032,
      roll: 0.008,
      push: 0.014,
      fov: 0,
    },
    shotgun: {
      L: 0.6,
      R: 0.24,
      li: 70,
      ld: 17,
      sm: 5,
      sp: 8,
      fl: 0.06,
      roll: 0.038,
      push: 0.09,
      fov: 2.4,
    },
    rifle: {
      L: 0.36,
      R: 0.11,
      li: 36,
      ld: 13,
      sm: 2,
      sp: 3,
      fl: 0.042,
      roll: 0.011,
      push: 0.024,
      fov: 0,
    },
    sniper: {
      L: 0.7,
      R: 0.2,
      li: 80,
      ld: 18,
      sm: 6,
      sp: 4,
      fl: 0.06,
      roll: 0.045,
      push: 0.06,
      fov: 1.4,
    },
    npc: {
      L: 0.26,
      R: 0.085,
      li: 22,
      ld: 10,
      sm: 1,
      sp: 2,
      fl: 0.04,
    },
  };
  C.MZ = MZ;
  /* ---------- stock fx overrides (same signatures, no per-call allocation) ---------- */
  function muzzle(e, t) {
    const id = C.pw,
      M = MZ[id] || MZ.npc;
    if (id && C.mzN++ > 0) {
      return;
    } /* the pump gun asks twice per shot */
    const pl = !!id,
      k = pl ? 1 : lod(e);
    if (k <= 0) {
      return;
    }
    const j = id === 'smg' ? 0.7 + rnd() * 0.6 : 0.85 + rnd() * 0.3;
    flashAt(e, t, M.L * j, M.R * j, M.fl, 2.4, 1.25, 0.45);
    cc(7, 4.6, 2, 1, 3, 1.4, 0.35, 0);
    eA(e, 0, 0, 0, 0.045, M.R * 4.2 * j, 0, 0, 0);
    cc(6, 3.4, 1.2, 1, 3, 1, 0.25, 0);
    for (let n = 0; n < M.sp * k; n++) {
      eA(e, t.x * (6 + rnd() * 7) + rs(1.4), t.y * (6 + rnd() * 7) + rs(1.4), t.z * (6 + rnd() * 7) + rs(1.4), 0.05 + rnd() * 0.06, 0.028, 0, 2, 0);
    }
    cc(0.72, 0.7, 0.68, 0.2, 0.75, 0.73, 0.7, 0);
    for (let n = 0; n < M.sm * k; n++) {
      eS(
        e,
        t.x * (0.8 + rnd() * 1.6) + rs(0.35),
        t.y * (0.8 + rnd() * 1.6) + rs(0.35) + 0.25,
        t.z * (0.8 + rnd() * 1.6) + rs(0.35),
        0.8 + rnd() * 0.9,
        0.07,
        0.55 + rnd() * 0.3,
        1.8,
        -0.25,
      );
    }
    if (pl || camD(e) < 45) {
      g.fx.flash(e, 0xffb060, M.li, 0.055, M.ld);
    }
  }
  function tracer(a, b) {
    const pl = !!C.pw;
    tracerStreak(a, b, pl, C.pw);
    C.n.st++;
    /* bullets through the sea surface splash */
    const W = HWX.water;
    if (W && b.y < a.y) {
      const sy = W.seaY;
      if (a.y > sy && b.y < sy + 0.05) {
        const f = (a.y - sy) / Math.max(1e-4, a.y - b.y);
        T1.lerpVectors(a, b, Math.min(1, f));
        if (W.isWater(T1.x, T1.z)) {
          T1.y = W.surfaceY(T1.x, T1.z);
          splash(T1, pl);
        }
      }
    }
    /* enemy rounds that pass close crack past your ears */
    if (!pl && g.player && g.player.state !== 'dead') {
      const cp = g.engine.camera.position,
        dx = b.x - a.x,
        dy = b.y - a.y,
        dz = b.z - a.z,
        L2 = dx * dx + dy * dy + dz * dz;
      if (L2 > 1) {
        let u = ((cp.x - a.x) * dx + (cp.y - a.y) * dy + (cp.z - a.z) * dz) / L2;
        if (u > 0.05 && u < 1.05) {
          u = Math.min(u, 1);
          T2.set(a.x + dx * u, a.y + dy * u, a.z + dz * u);
          const d = T2.distanceTo(cp);
          if (d < 2.6 && d > 0.25) {
            C.n.wz++;
            sfx('whiz', T2, 1, 0.07);
          }
        }
      }
    }
  }
  function splash(p, pl) {
    const k = pl ? 1 : lod(p);
    if (k <= 0) {
      return;
    }
    C.n.sp++;
    cc(0.92, 0.96, 1, 0.85, 0.85, 0.9, 0.95, 0);
    for (let n = 0; n < 7 * k; n++) {
      eS(p, rs(1.1), 2.6 + rnd() * 3.2, rs(1.1), 0.55 + rnd() * 0.35, 0.05, 0.12, 0.6, 9.8);
    }
    cc(0.9, 0.94, 0.97, 0.4, 0.9, 0.94, 0.97, 0);
    for (let n = 0; n < 3 * k; n++) {
      eS(p, rs(0.6), 0.6 + rnd() * 0.5, rs(0.6), 1 + rnd() * 0.6, 0.16, 1.1, 2, -0.05);
    }
    T0.set(p.x, p.y + 0.04, p.z);
    if (XR.length && (pl || camD(p) < 30)) {
      ring(T0, 1.4, 0.45, 0.75, 0.85, 0.95);
    }
    if (pl || camD(p) < 25) {
      sfx('splash', p, 0.8, 0.05);
    }
  }
  /* surface classification for bullet hits */
  function coverKind(e) {
    const S = HWX.mis;
    if (!S || !S.cover || !S.cover.length) {
      return null;
    }
    for (const cv of S.cover) {
      if (Math.abs(e.x - cv.x) < cv.hx + 0.15 && Math.abs(e.z - cv.z) < cv.hz + 0.15 && e.y > cv.y - 0.1 && e.y < cv.y + cv.h + 0.15) {
        return cv.h > 2.3 || (Math.max(cv.hx, cv.hz) > 0.8 && cv.h < 1.5) ? 'metal' : Math.min(cv.hx, cv.hz) < 0.4 ? 'concrete' : 'wood';
      }
    }
    return null;
  }
  function underwater(e) {
    const W = HWX.water;
    return !!W && e.y < W.seaY + 0.1 && W.isWater(e.x, e.z) && e.y < W.surfaceY(e.x, e.z) - 0.05;
  }
  function hole(e, t, s) {
    const F = g.fx;
    if (!F.holes) {
      return;
    }
    let n = F.holeI;
    F.holeI = (n + 1) % 220;
    F.holes.count = Math.max(F.holes.count, n + 1);
    O0.position.copy(e).addScaledVector(t, 0.012);
    O0.lookAt(T0.copy(e).add(t));
    O0.rotateZ(rnd() * TAU);
    O0.scale.setScalar(s * (0.7 + rnd() * 0.6));
    O0.updateMatrix();
    F.holes.setMatrixAt(n, O0.matrix);
    F.holes.instanceMatrix.needsUpdate = true;
  }
  const SURF = {
    concrete: [0.7, 0.67, 0.62],
    ground: [0.42, 0.41, 0.4],
    sand: [0.86, 0.76, 0.56],
    wood: [0.5, 0.34, 0.2],
    metal: [0.5, 0.5, 0.52],
    boat: [0.92, 0.92, 0.9],
  };
  function impact(e, t, kind) {
    C.n.imp++;
    if (underwater(e)) {
      return;
    }
    let k = kind || 'concrete';
    if (k === 'prop') {
      k = coverKind(e) || 'prop';
    }
    if (k === 'palm') {
      k = 'wood';
    } else {
      if (k === 'pole' || k === 'heli') {
        k = 'metal';
      } else {
        if (k === 'building' || k === 'curb' || k === 'ramp' || k === 'pad') {
          k = 'concrete';
        } else {
          0;
        }
      }
    }
    if (k === 'car') {
      sparks(e, 5);
      return;
    }
    const q = C.pw ? 1 : lod(e);
    if (q <= 0) {
      return;
    }
    const big = C.pw === 'sniper' ? 1.6 : 1,
      c = SURF[k] || SURF.concrete,
      nx = t.x,
      ny = t.y,
      nz = t.z;
    if (k === 'sand') {
      cc(c[0], c[1], c[2], 0.95, c[0], c[1], c[2], 0);
      for (let n = 0; n < 8 * q * big; n++) {
        eS(
          e,
          nx * (1.5 + rnd() * 2.5) + rs(1.1),
          ny * (1.5 + rnd() * 2.5) + 1.6 + rnd() * 1.6 + rs(0.4),
          nz * (1.5 + rnd() * 2.5) + rs(1.1),
          0.45 + rnd() * 0.3,
          0.035,
          0.03,
          0.5,
          9.8,
        );
      }
      cc(c[0], c[1], c[2], 0.45, c[0], c[1], c[2], 0);
      for (let n = 0; n < 2 * q; n++) {
        eS(e, nx * 0.6 + rs(0.4), ny * 0.6 + 0.4, nz * 0.6 + rs(0.4), 0.9 + rnd() * 0.6, 0.12, 0.9 * big, 2, -0.1);
      }
      return;
    }
    /* dust puff tinted by surface */
    cc(c[0], c[1], c[2], 0.5, c[0] * 1.05, c[1] * 1.05, c[2] * 1.05, 0);
    for (let n = 0; n < (k === 'metal' ? 1 : 3) * q; n++) {
      eS(
        e,
        nx * (0.7 + rnd()) + rs(0.35),
        ny * (0.7 + rnd()) + rs(0.35) + 0.15,
        nz * (0.7 + rnd()) + rs(0.35),
        0.8 + rnd() * 0.7,
        0.11,
        0.75 * big,
        2.2,
        -0.2,
      );
    }
    /* chips that fall */
    if (k !== 'metal') {
      const ch = k === 'wood' ? [0.62, 0.44, 0.26] : c;
      cc(ch[0] * 0.9, ch[1] * 0.9, ch[2] * 0.9, 1, ch[0] * 0.8, ch[1] * 0.8, ch[2] * 0.8, 0);
      for (let n = 0; n < (k === 'wood' ? 6 : 4) * q * big; n++) {
        eS(
          e,
          nx * (2 + rnd() * 3) + rs(1.6),
          ny * (2 + rnd() * 3) + rs(1.6) + 1,
          nz * (2 + rnd() * 3) + rs(1.6),
          0.4 + rnd() * 0.35,
          k === 'wood' ? 0.03 : 0.026,
          0,
          0.6,
          9.8,
        );
      }
    }
    /* sparks: lots on metal, a few on stone, none on wood */
    const ns = k === 'metal' ? 6 : k === 'wood' ? 0 : k === 'prop' ? 3 : rnd() < 0.6 ? 2 : 0;
    for (let n = 0; n < ns * q; n++) {
      sparkStreak(e, nx * (3 + rnd() * 5) + rs(3.5), ny * (3 + rnd() * 5) + rs(3.5) + 1.5, nz * (3 + rnd() * 5) + rs(3.5), 0.18 + rnd() * 0.25);
    }
    if (k === 'metal') {
      cc(7, 5, 2.2, 1, 3, 1.2, 0.3, 0);
      eA(e, 0, 0, 0, 0.05, 0.18, 0, 0, 0);
      if (C.pw || camD(e) < 18) {
        HWW.snd('clink', e, 0.5);
      }
    }
    if (C.pw || !meleeNow() || g.player.renderPos.distanceToSquared(e) > 9) {
      hole(e, t, k === 'metal' ? 0.55 : k === 'wood' ? 0.85 : 1);
    } else {
      0;
    }
  }
  function sparks(e, t = 14) {
    const q = lod(e) || 0.3,
      n = Math.min(t, 14) * q;
    C.n.imp++;
    for (let i = 0; i < n * 0.6; i++) {
      sparkStreak(e, rs(5), rs(3) + 2.4, rs(5), 0.25 + rnd() * 0.35);
    }
    cc(6, 4, 1.5, 1, 3, 1, 0.2, 0);
    for (let i = 0; i < n * 0.5; i++) {
      eA(e, rs(4), rs(2.5) + 2, rs(4), 0.25 + rnd() * 0.3, 0.045, 0, 0.8, 9.8);
    }
  }
  function blood(e, t) {
    const q = lod(e);
    if (q <= 0) {
      return;
    }
    cc(0.38, 0.03, 0.025, 0.55, 0.26, 0.015, 0.01, 0);
    for (let n = 0; n < 2; n++) {
      eS(
        e,
        t.x * (0.6 + rnd() * 0.7) + rs(0.3),
        t.y * (0.6 + rnd() * 0.7) + rs(0.3) + 0.1,
        t.z * (0.6 + rnd() * 0.7) + rs(0.3),
        0.35 + rnd() * 0.2,
        0.09,
        0.3,
        3,
        0.4,
      );
    }
    cc(0.32, 0.02, 0.015, 0.9, 0.22, 0.01, 0.01, 0);
    for (let n = 0; n < 3 * q; n++) {
      eS(
        e,
        t.x * (1.4 + rnd() * 1.8) + rs(0.9),
        t.y * (1.4 + rnd() * 1.8) + rs(0.9) + 0.8,
        t.z * (1.4 + rnd() * 1.8) + rs(0.9),
        0.32 + rnd() * 0.2,
        0.026,
        0,
        0.8,
        9.8,
      );
    }
  }
  function glass(p, d) {
    C.n.gl++;
    cc(0.82, 0.93, 1, 0.95, 0.7, 0.85, 0.95, 0);
    for (let n = 0; n < 9; n++) {
      eS(p, d.x * 1.2 + rs(2.2), d.y * 1.2 + rs(1.2) + 1.4, d.z * 1.2 + rs(2.2), 0.45 + rnd() * 0.4, 0.022, 0, 0.7, 9.8);
    }
    cc(4, 4.5, 5, 1, 1, 1.2, 1.4, 0);
    for (let n = 0; n < 3; n++) {
      eA(p, rs(2), rs(1) + 1, rs(2), 0.2 + rnd() * 0.2, 0.035, 0, 1, 9.8);
    }
    sfx('glass', p, 0.9, 0.09);
  }
  function car(v, pt, dir, n) {
    sparks(pt, n);
    try {
      if (v && v.T && v.group) {
        T0.copy(pt);
        v.group.worldToLocal(T0);
        const H = v.T.H || 1.4;
        if (T0.y > H * 0.56 && T0.y < H * 1.05) {
          glass(pt, dir);
        }
      }
    } catch (x) {}
  }
  /* explosions: flash, fireball, smoke column, ground dust ring, embers, debris, shock ring, scorch */
  function explosion(e, t = 1) {
    const t0 = now();
    C.n.ex++;
    const s = t,
      F = g.fx;
    let gy = -1e9;
    try {
      const r = g.physics.ray(e.x, e.y + 0.5, e.z, 0, -1, 0, 6, GROUPS.STATIC);
      if (r) {
        gy = e.y + 0.5 - r.toi;
      }
    } catch (x) {}
    const W = HWX.water;
    let wet = false;
    if (W && W.isWater(e.x, e.z) && e.y - W.seaY < 3.2 && gy < W.seaY) {
      gy = W.seaY;
      wet = true;
    }
    const ground = e.y - gy < 3.2;
    flare(e, 7.5 * s);
    cc(10, 7, 3.4, 1, 3, 1, 0.2, 0);
    for (let n = 0; n < 18; n++) {
      T1.set(e.x + rs(0.6 * s), e.y + rs(0.6 * s), e.z + rs(0.6 * s));
      eA(T1, rs(5 * s), rs(3) + 3 + rnd() * 3, rs(5 * s), 0.25 + rnd() * 0.2, (0.9 + rnd() * 0.7) * s, 2.4, 3.2, -1);
    }
    cc(9, 4.6, 1.4, 1, 2, 0.4, 0.08, 0);
    for (let n = 0; n < 26; n++) {
      T1.set(e.x + rs(0.8 * s), e.y + rs(0.8 * s), e.z + rs(0.8 * s));
      eA(T1, rs(7 * s), rs(4) + 4 + rnd() * 4, rs(7 * s), 0.45 + rnd() * 0.5, (1.2 + rnd() * 1.6) * s, 2.5, 3, -1);
    }
    cc(0.11, 0.09, 0.08, 0.85, 0.32, 0.3, 0.29, 0);
    for (let n = 0; n < 24; n++) {
      T1.set(e.x + rs(1.2), e.y + rs(1.2), e.z + rs(1.2));
      eS(T1, rs(2.5), 2.5 + rnd() * 3.5, rs(2.5), 4 + rnd() * 4, 1.6 * s, 7, 1, -0.45);
    }
    if (ground) {
      const c = wet ? [0.85, 0.9, 0.95] : e.x > MAP.beachX0 ? SURF.sand : [0.56, 0.52, 0.46];
      cc(c[0], c[1], c[2], 0.55, c[0], c[1], c[2], 0);
      T2.set(e.x, gy + 0.3, e.z);
      for (let n = 0; n < 16; n++) {
        const a = (n / 16) * TAU + rnd() * 0.3,
          v = (8 + rnd() * 4) * s;
        eS(T2, Math.cos(a) * v, 0.5 + rnd(), Math.sin(a) * v, 1.6 + rnd() * 0.9, 0.7, 4.5, 2.4, -0.08);
      }
    }
    cc(7, 4, 1.2, 1, 2, 0.6, 0.1, 0);
    for (let n = 0; n < 26; n++) {
      eA(e, rs(14), rs(9) + 7, rs(14), 0.8 + rnd() * 1.2, 0.07, 0, 0.5, 9.8);
    }
    for (let n = 0; n < 12; n++) {
      sparkStreak(e, rs(16), rs(8) + 8, rs(16), 0.6 + rnd() * 0.7);
    }
    if (DB.mesh) {
      const car = C.exCar,
        pc = car && car.model && car.model.paint && car.model.paint.color,
        nC = (LN ? 7 : 12) + (car ? 4 : 0);
      T2.set(e.x, Math.max(e.y, gy + 0.4), e.z);
      for (let n = 0; n < nC; n++) {
        const k = rnd(),
          pick = pc && n < 4;
        const r = pick ? pc.r * 0.5 : k < 0.5 ? 0.13 : k < 0.8 ? 0.24 : 0.38,
          gg = pick ? pc.g * 0.5 : k < 0.5 ? 0.12 : k < 0.8 ? 0.2 : 0.24,
          b = pick ? pc.b * 0.5 : k < 0.5 ? 0.11 : k < 0.8 ? 0.17 : 0.16;
        chunk(T2, rs(9 * s), 5 + rnd() * 9 * s, rs(9 * s), (0.12 + rnd() * 0.22) * (car ? 1.4 : 1), 2.2 + rnd() * 1.8, gy, r, gg, b);
      }
    }
    if (ground && !wet) {
      T2.set(e.x, gy + 0.12, e.z);
      ring(T2, 13 * s, 0.55, 1, 0.7, 0.42);
      scorch(T3.set(e.x, gy, e.z), UPV, (4.2 + rnd() * 1.4) * s);
    } else if (wet) {
      T2.set(e.x, gy + 0.1, e.z);
      ring(T2, 8 * s, 0.6, 0.8, 0.9, 1);
    }
    F.flash(e, 0xff9040, 9e3, 0.7, 60);
    sfx('debris', e, 0.8);
    const ms = now() - t0;
    C.ms.ex = ms;
    C.ms.exMax = Math.max(C.ms.exMax, ms);
  }
  /* ---------- camera feel: recoil roll + push-back springs, fov punch, explosion jolt, recoil recovery ---------- */
  const CK = {
    rr: 0,
    rv: 0,
    pz: 0,
    pv: 0,
    jx: 0,
    jy: 0,
    jz: 0,
    jvx: 0,
    jvy: 0,
    jvz: 0,
    fov: 0,
    acc: 0,
    since: 9,
    last: null,
    cl: 0,
    lr: 0,
    flash: 0,
  };
  C.CK = CK;
  function camKick(id) {
    const M = MZ[id];
    if (!M) {
      return;
    }
    CK.act = true;
    const q = [0, 0.35, 0.7][hwCS()];
    CK.rv += (rnd() < 0.5 ? -1 : 1) * M.roll * (0.7 + rnd() * 0.6) * 30 * q;
    CK.pv += M.push * 30 * (0.4 + 0.6 * q);
    CK.fov = Math.max(CK.fov, M.fov * q);
  }
  function spring(x, v, k, c, dt) {
    return v + (-k * x - c * v) * dt;
  }
  const CB0 = {
    p: new THREE.Vector3(),
    q: new THREE.Quaternion(),
    lp: new THREE.Vector3(),
    lq: new THREE.Quaternion(),
    on: 0,
  };
  function camPost(dt) {
    const cam = g.engine.camera;
    if (!cam) {
      return;
    }
    if (!CK.act && !CB0.on) {
      return;
    }
    const d = Math.min(dt, 0.05);
    if (CB0.on && cam.position.equals(CB0.lp) && cam.quaternion.equals(CB0.lq)) {
      cam.position.copy(CB0.p);
      cam.quaternion.copy(CB0.q);
    }
    CB0.on = 0;
    CK.rv = spring(CK.rr, CK.rv, 420, 26, d);
    CK.rr += CK.rv * d;
    CK.pv = spring(CK.pz, CK.pv, 360, 30, d);
    CK.pz += CK.pv * d;
    CK.jvx = spring(CK.jx, CK.jvx, 160, 11, d);
    CK.jvy = spring(CK.jy, CK.jvy, 160, 11, d);
    CK.jvz = spring(CK.jz, CK.jvz, 160, 11, d);
    CK.jx += CK.jvx * d;
    CK.jy += CK.jvy * d;
    CK.jz += CK.jvz * d;
    CK.fov = damp(CK.fov, 0, 9, d);
    const act = Math.abs(CK.rr) > 2e-5 || Math.abs(CK.pz) > 2e-5 || Math.abs(CK.jx) + Math.abs(CK.jy) + Math.abs(CK.jz) > 2e-4 || CK.fov > 0.02;
    CK.act = act;
    if (!act || g.state !== 'play') {
      return;
    }
    CB0.p.copy(cam.position);
    CB0.q.copy(cam.quaternion);
    cam.getWorldDirection(T0);
    cam.position.addScaledVector(T0, -CK.pz);
    cam.position.x += CK.jx;
    cam.position.y += CK.jy;
    cam.position.z += CK.jz;
    if (Math.abs(CK.rr) > 2e-5) {
      cam.rotateZ(CK.rr);
    }
    if (CK.fov > 0.02) {
      cam.fov += CK.fov;
      cam.updateProjectionMatrix();
    }
    cam.updateMatrixWorld();
    CB0.lp.copy(cam.position);
    CB0.lq.copy(cam.quaternion);
    CB0.on = 1;
  }
  function recover(dt, p) {
    const cam = g.cam;
    if (!cam) {
      return;
    }
    if (p.state !== 'foot') {
      CK.acc = 0;
      CK.last = null;
      CK.cl = 0;
      CK.lr = 0;
      return;
    }
    /* the scope divides look deltas by its zoom (HWW cam hook), so do the bookkeeping in on-screen units */
    const zk = HWW.S && HWW.S.zoom > 0.05 ? clamp(g.engine.camera.fov / Math.max(1, cam.fov), 0.15, 1) : 1;
    let r = 0;
    if (CK.last !== null) {
      const user = cam.pitch - (CK.last - CK.lr) - (CK.lr + CK.cl) * zk;
      CK.acc += -Math.min(0, CK.cl) * zk * 0.8;
      if (user > 0) {
        CK.acc = Math.max(0, CK.acc - user);
      }
      if (CK.acc > 1e-6) {
        CK.since += dt;
        const d = HWW.W[p.weapon],
          held = g.input && (g.input.mouse.left || (g.input.down && g.input.down('fire')));
        if (CK.since > Math.min((d && d.rate) || 0.1, 0.13) + 0.07 && !(held && d && d.auto)) {
          const e = CK.acc * (1 - Math.exp(-dt * 9));
          CK.acc -= e;
          r = e / zk;
          cam.pitch = clamp(cam.pitch + r, -1, 1.25);
        }
      }
    }
    CK.cl = 0;
    CK.lr = r;
    CK.last = cam.pitch;
  }
  /* ---------- time scale: melee hit-stop and the last-kill slow-down (never fights the wheel, death or pause) ---------- */
  const TS = {
    on: 0,
    cur: 1,
    t: 0,
    dur: 0,
    base: 1,
    ramp: 0,
  };
  C.TS = TS;
  function timeScale(v, dur, ramp) {
    if (!g || g.deathT !== undefined || g.paused) {
      return false;
    }
    if (g.slowmo !== 1 && !(TS.on && g.slowmo === TS.cur)) {
      return false;
    }
    TS.on = 1;
    TS.base = TS.cur = v;
    TS.t = 0;
    TS.dur = dur;
    TS.ramp = ramp;
    g.slowmo = v;
    return true;
  }
  function stepTS(rdt) {
    if (!TS.on) {
      return;
    }
    if (g.slowmo !== TS.cur || g.deathT !== undefined) {
      TS.on = 0;
      return;
    }
    TS.t += rdt;
    const u = TS.t / TS.dur;
    if (u >= 1) {
      g.slowmo = 1;
      TS.on = 0;
      TS.cur = 1;
      return;
    }
    const r = TS.ramp;
    TS.cur = u < 1 - r ? TS.base : TS.base + (1 - TS.base) * smooth(0, 1, (u - (1 - r)) / r);
    g.slowmo = TS.cur;
  }
  /* ---------- hit reactions on people: flinch pose, stagger, limp, delayed return fire, hit-part death impulses ---------- */
  const RX = new Set(),
    DMS = [0, 1, 2, 3].map(() => ({
      ped: null,
      hs: false,
      dir: null,
      pt: null,
      melee: false,
    }));
  let DMI = 0;
  function meleeNow() {
    const p = g.player,
      d = p && HWW.W[p.weapon];
    return !!d && d.kind === 'melee' && p.state === 'foot';
  }
  /* somebody is hit: part 0 = body, 1 = leg, 2 = head; (dx, dz) = the way of the blow. Every body takes it, the player's too */
  function flinch(c, dx, dz, amp, part) {
    const F =
      c.hwFl ||
      (c.hwFl = {
        t: 9,
        dur: 0,
        amp: 0,
        part: 0,
        dx: 0,
        dz: 1,
        sd: 1,
      });
    const live = F.t < F.dur;
    F.amp = live ? Math.min(1.5, F.amp * 0.5 + amp) : amp;
    F.t = 0;
    F.dur = 0.3 + 0.14 * amp;
    F.part = part;
    F.dx = dx;
    F.dz = dz;
    // the shoulder that is turned towards it gives way
    F.sd = dx * Math.cos(c.heading) - dz * Math.sin(c.heading) < 0 ? 1 : -1;
    c.snap = Math.max(c.snap || 0, 1.2);
    c.jolt(dx, dz, (part === 2 ? 1.4 : 2.6) * amp, F.sd * 1.8 * amp);
  }
  C.flinch = flinch;
  function react(ped, dmg, dir, pt, hs, melee) {
    if (ped.state === 'down' || ped.state === 'dead' || !ped.c || ped.c.ragdoll) {
      return;
    }
    C.n.fl++;
    const part = hs ? 2 : pt && pt.y < ped.pos.y + 0.92 ? 1 : 0,
      amp = clamp(dmg / 30, 0.35, 1.25) * (melee ? 1.3 : 1);
    let dx = dir ? dir.x : Math.sin(ped.heading),
      dz = dir ? dir.z : Math.cos(ped.heading);
    const l = Math.hypot(dx, dz) || 1;
    dx /= l;
    dz /= l;
    flinch(ped.c, dx, dz, amp, part);
    if (amp > 0.5 || melee) {
      const s =
          ped.hwSt ||
          (ped.hwSt = {
            t: 9,
            dur: 0,
            vx: 0,
            vz: 0,
          }),
        v = melee ? 2.8 : 1.05 * amp;
      s.t = 0;
      s.dur = melee ? 0.24 : 0.17;
      s.vx = dx * v;
      s.vz = dz * v;
      RX.add(ped);
    }
    if (part === 1 || ped.health < (ped.hp0 || 100) * 0.35) {
      ped.hwLimp = Math.min(1, (ped.hwLimp || 0) + (part === 1 ? 0.6 : 0.35));
      ped.c.hwLimp = ped.hwLimp;
    }
    if (ped.hwSide === 'gang' && typeof ped.fireT === 'number') {
      ped.fireT = Math.max(ped.fireT, 0.2 + 0.28 * amp);
    }
  }
  function deathFx(ped, ctx) {
    const R2 = ped.c && ped.c.ragdoll;
    if (ped.c) {
      if (ped.c.hwFl) {
        ped.c.hwFl.t = 9;
      }
      ped.c.hwLimp = 0;
    }
    ped.hwLimp = 0;
    if (!R2 || !ctx || !ctx.dir) {
      return;
    }
    const d = ctx.dir,
      l = Math.hypot(d.x, d.z) || 1,
      dx = d.x / l,
      dz = d.z / l;
    try {
      if (ctx.hs) {
        T0.set(dx * 9, 1.6, dz * 9);
        R2.impulse(T0, 'head');
      } else if (ctx.pt && ctx.pt.y < ped.pos.y + 0.92) {
        T0.set(dx * 7, -2, dz * 7);
        R2.impulse(T0, rnd() < 0.5 ? 'lcalf' : 'rcalf');
      } else {
        T0.set(dx * 5, 0, dz * 5);
        R2.impulse(T0, rnd() < 0.5 ? 'lupper' : 'rupper');
      }
      if (ctx.melee) {
        T0.set(dx * 12, 3, dz * 12);
        R2.impulse(T0, 'chest');
      }
    } catch (x) {}
  }
  function flinchPose(c, e) {
    const B = c.bones;
    if (!B) {
      return;
    }
    const fx = Math.sin(c.heading),
      fz = Math.cos(c.heading),
      F = c.hwFl;
    if (F && F.t < F.dur) {
      F.t += e;
      const t = F.t,
        w = (t < 0.05 ? t / 0.05 : Math.exp(-(t - 0.05) * 8.5)) * F.amp;
      T0.set(F.dz, 0, -F.dx);
      if (F.part === 2) {
        rotWorld(B.spine2, T0, 0.08 * w);
        rotWorld(B.neck, T0, 0.26 * w);
        rotWorld(B.head, T0, 0.32 * w);
      } else if (F.part === 1) {
        T1.set(fz, 0, -fx);
        rotWorld(B.spine1, T1, 0.2 * w);
        const th = F.sd > 0 ? B.lthigh : B.rthigh,
          ca = F.sd > 0 ? B.lcalf : B.rcalf;
        rotWorld(th, T1, -0.34 * w);
        rotWorld(ca, T1, 0.58 * w);
        rotWorld(B.head, T0, 0.1 * w);
      } else {
        rotWorld(B.spine, UPV, 0.2 * w * F.sd);
        rotWorld(B.spine1, T0, 0.17 * w);
        rotWorld(B.spine2, T0, 0.13 * w);
        rotWorld(B.neck, T0, 0.1 * w);
        rotWorld(F.sd > 0 ? B.lup : B.rup, T0, 0.3 * w);
      }
    }
    const lp = c.hwLimp;
    if (lp > 0 && c.speed > 0.25) {
      const s = Math.sin(c.phase * TAU);
      T2.set(fx, 0, fz);
      T1.set(fz, 0, -fx);
      rotWorld(B.pelvis, T2, 0.075 * s * lp);
      rotWorld(B.spine1, T2, -0.1 * s * lp);
      rotWorld(B.spine, T1, 0.1 * lp);
    }
  }
  function stepReact(dt) {
    if (!RX.size) {
      return;
    }
    for (const p of RX) {
      const s = p.hwSt;
      if (!s || !p.alive || p.state === 'down' || p.state === 'dead' || s.t >= s.dur) {
        RX.delete(p);
        continue;
      }
      s.t += dt;
      const k = Math.max(0, 1 - s.t / s.dur) * 2,
        mx = s.vx * k * dt,
        mz = s.vz * k * dt,
        l = Math.hypot(mx, mz);
      if (l > 1e-5) {
        const h = g.physics.ray(p.pos.x, p.pos.y + 0.8, p.pos.z, mx / l, 0, mz / l, l + 0.35, GROUPS.STATIC | GROUPS.CAR);
        if (h) {
          s.t = 9;
        } else {
          p.pos.x += mx;
          p.pos.z += mz;
        }
      }
    }
  }
  /* ---------- HUD: kill/headshot marker, reload ring, heat streak banner, blast flash, low ammo ---------- */
  const H = {};
  const CSS = `#hwck{position:absolute;left:0;top:0;width:0;height:0;pointer-events:none;opacity:0;will-change:transform,opacity;z-index:2}
#hwck i{position:absolute;left:-1.5px;top:-5px;width:3px;height:10px;border-radius:2px;background:#ff5236;box-shadow:0 0 0 1px rgba(40,0,0,.55),0 0 6px rgba(255,80,40,.55)}
#hwck i:nth-child(1){transform:rotate(45deg) translateY(-13px)}#hwck i:nth-child(2){transform:rotate(135deg) translateY(-13px)}#hwck i:nth-child(3){transform:rotate(225deg) translateY(-13px)}#hwck i:nth-child(4){transform:rotate(315deg) translateY(-13px)}
#hwck.hs i{background:#ffc93a;box-shadow:0 0 0 1px rgba(60,30,0,.6),0 0 8px rgba(255,200,60,.7)}
#hwck b{position:absolute;left:0;top:24px;transform:translateX(-50%);font:800 10px/1 Inter,system-ui,sans-serif;letter-spacing:.22em;color:#ffc93a;text-shadow:0 1px 2px #000,0 0 6px rgba(0,0,0,.6);white-space:nowrap;opacity:0}
#hwck.hs b{opacity:1}
#hwcr{position:absolute;left:0;top:0;width:34px;height:34px;margin:-17px 0 0 -17px;pointer-events:none;opacity:0;transition:opacity .12s}
#hwcr circle{fill:none;stroke-width:2.6}#hwcr .t{stroke:rgba(0,0,0,.35)}#hwcr .p{stroke:#ffe6b0;stroke-linecap:round;transform:rotate(-90deg);transform-origin:17px 17px}
#hwcs{position:absolute;right:max(26px,env(safe-area-inset-right));top:31vh;text-align:right;pointer-events:none;opacity:0;transform:skewX(-9deg);transition:opacity .35s;font:italic 400 26px/1 Anton,Impact,sans-serif;letter-spacing:.05em;color:#ffd35c;-webkit-text-stroke:1px #3b1300;text-shadow:0 2px 6px rgba(0,0,0,.6)}
#hwcs em{font-style:normal;font-size:40px;color:#ff5a36;margin-right:8px;vertical-align:-4px}
#hwcs i{display:block;height:4px;width:130px;margin:7px 0 0 auto;border-radius:2px;background:rgba(0,0,0,.45);overflow:hidden}
#hwcs i u{display:block;height:100%;width:100%;background:linear-gradient(90deg,#ff2f6d,#ff7a2a,#ffd35c);transform-origin:right center}
#hwcf{position:absolute;inset:0;pointer-events:none;opacity:0;background:radial-gradient(ellipse at 50% 55%,rgba(255,244,220,.95),rgba(255,170,80,.55) 55%,rgba(255,110,40,.25))}
#hud .hwc-low{color:#ff6a48!important}
@media (max-width:600px){#hwcs{font-size:19px;top:27vh}#hwcs em{font-size:28px}#hwcs i{width:92px}}`;
  function buildHud() {
    try {
      const d = document,
        st = d.createElement('style');
      st.textContent = CSS;
      d.head.appendChild(st);
      const root = (g.hud && g.hud.root) || d.body;
      const k = (H.k = d.createElement('div'));
      k.id = 'hwck';
      k.innerHTML = '<i></i><i></i><i></i><i></i><b>HEADSHOT</b>';
      root.appendChild(k);
      const r = (H.r = d.createElement('div'));
      r.id = 'hwcr';
      r.innerHTML =
        '<svg viewBox="0 0 34 34" width="34" height="34"><circle class="t" cx="17" cy="17" r="13"/><circle class="p" cx="17" cy="17" r="13" stroke-dasharray="81.7" stroke-dashoffset="81.7"/></svg>';
      root.appendChild(r);
      H.rp = r.querySelector && r.querySelector('.p');
      const s = (H.s = d.createElement('div'));
      s.id = 'hwcs';
      s.innerHTML = '<em>×2</em><span>HOT</span><i><u></u></i>';
      root.appendChild(s);
      H.sn = s.querySelector && s.querySelector('em');
      H.sl = s.querySelector && s.querySelector('span');
      H.sm = s.querySelector && s.querySelector('u');
      const f = (H.f = d.createElement('div'));
      f.id = 'hwcf';
      root.appendChild(f);
      H.last = {
        k: -1,
        kc: ``,
        kx: -1,
        ky: -1,
        r: -1,
        rx: -1,
        ry: -1,
        s: -1,
        sm: -1,
        f: -1,
        low: null,
      };
    } catch (x) {
      fail(x);
    }
  }
  const KM = {
    t: 0,
    hs: false,
    dur: 0.42,
  };
  function xhPos() {
    const X = HWX.crosshair;
    if (X && X.mode && X.mode !== 'off' && Number.isFinite(X.sx)) {
      return T6.set(X.sx, X.sy, 1);
    }
    return T6.set((innerWidth || 800) / 2, (innerHeight || 600) / 2, 0);
  }
  function stepHud(rdt) {
    if (!H.k) {
      return;
    }
    const L0 = H.last,
      p = g.player;
    /* kill marker */
    if (KM.t > 0) {
      KM.t -= rdt;
    }
    {
      const u = KM.t > 0 ? KM.t / KM.dur : 0,
        op = u > 0 ? Math.min(1, u * 2.2) : 0,
        q = Math.round(op * 20) / 20;
      if (q > 0 || L0.k !== 0) {
        const P = xhPos(),
          sc = 1 + 0.45 * Math.pow(u, 3),
          x = Math.round(P.x),
          y = Math.round(P.y);
        if (q !== L0.k) {
          H.k.style.opacity = q;
          L0.k = q;
        }
        const cls = KM.hs ? 'hs' : ``;
        if (cls !== L0.kc) {
          H.k.className = cls;
          L0.kc = cls;
        }
        if (q > 0 && (x !== L0.kx || y !== L0.ky || u > 0)) {
          H.k.style.transform = `translate3d(${x}px,${y}px,0) scale(${sc.toFixed(3)})`;
          L0.kx = x;
          L0.ky = y;
        }
      }
    }
    /* reload ring */
    {
      const d = p && HWW.W[p.weapon],
        on = !!(p && p.state === 'foot' && d && d.kind === 'gun' && p.hwRl > 0 && p.hwRlT > 0),
        pr = on ? Math.round((1 - p.hwRl / p.hwRlT) * 40) / 40 : -1;
      if (on !== L0.r >= 0) {
        H.r.style.opacity = on ? 1 : 0;
      }
      if (on) {
        if (pr !== L0.r && H.rp && H.rp.setAttribute) {
          H.rp.setAttribute('stroke-dashoffset', (81.7 * (1 - pr)).toFixed(1));
        }
        const P = xhPos(),
          x = Math.round(P.x),
          y = Math.round(P.y);
        if (x !== L0.rx || y !== L0.ry) {
          H.r.style.transform = `translate3d(${x}px,${y}px,0)`;
          L0.rx = x;
          L0.ry = y;
        }
      }
      L0.r = pr;
    }
    /* low ammo tint */
    {
      const d = p && HWW.W[p.weapon],
        a = p && p.ammo,
        low = !!(d && d.kind === 'gun' && a && a.clip <= Math.max(1, Math.floor(d.clip * 0.25)) && !(p.hwRl > 0)),
        el = g.hud && g.hud.el && g.hud.el.ammo;
      if (el && low !== L0.low) {
        if (el.classList) {
          el.classList.toggle('hwc-low', low);
        }
        L0.low = low;
      }
    }
    /* heat streak */
    {
      const S = ST;
      if (S.t > 0) {
        S.t -= rdt;
        if (S.t <= 0) {
          S.n = 0;
          S.tier = -1;
        }
      }
      const on = S.n >= 2 && S.t > 0 ? 1 : 0;
      if (on !== L0.s) {
        H.s.style.opacity = on;
        L0.s = on;
      }
      if (on) {
        const m = Math.round((S.t / S.win) * 50) / 50;
        if (m !== L0.sm && H.sm) {
          H.sm.style.transform = `scaleX(${m})`;
          L0.sm = m;
        }
      }
    }
    /* blast flash */
    {
      if (CK.flash > 0) {
        CK.flash = Math.max(0, CK.flash - rdt * 2.6);
      }
      const q = Math.round(CK.flash * 40) / 40;
      if (q !== L0.f) {
        H.f.style.opacity = q;
        L0.f = q;
      }
    }
  }
  /* heat streak: hostile kills within a few seconds of each other */
  const TIERS = [
      [2, 'HOT'],
      [3, 'SIZZLING'],
      [4, 'SCORCHING'],
      [6, 'HEATWAVE'],
      [9, 'SOLAR FLARE'],
    ],
    ST = {
      n: 0,
      t: 0,
      win: 4.2,
      tier: -1,
      best: 0,
    };
  C.ST = ST;
  function streak() {
    const S = ST;
    S.n = S.t > 0 ? S.n + 1 : 1;
    S.t = S.win;
    S.best = Math.max(S.best, S.n);
    let tier = -1;
    for (let i = 0; i < TIERS.length; i++) {
      if (S.n >= TIERS[i][0]) {
        tier = i;
      }
    }
    if (tier >= 0 && H.s) {
      if (H.sn) {
        H.sn.textContent = '×' + S.n;
      }
      if (tier !== S.tier) {
        if (H.sl) {
          H.sl.textContent = TIERS[tier][1];
        }
        sfx('streak', null, (tier + 1) / 6);
        if (H.s.animate) {
          H.s.animate(
            [
              {
                transform: 'skewX(-9deg) scale(1.35)',
              },
              {
                transform: 'skewX(-9deg) scale(1)',
              },
            ],
            {
              duration: 220,
              easing: 'cubic-bezier(.2,1.6,.4,1)',
            },
          );
        }
      }
    }
    S.tier = tier;
  }
  const WV = {
    n: 0,
    last: -99,
  };
  function waveOver(ped) {
    const S = HWX.mis;
    if (!S || !(S.run || S.act) || ped.hwSide !== 'gang') {
      return false;
    }
    if (S.pend > 0) {
      return false;
    }
    for (const q of S.en) {
      if (q !== ped && q.alive && q.hwSide === 'gang') {
        return false;
      }
    }
    return true;
  }
  function hitFb(ped, hs, melee) {
    C.n.hit++;
    sfx(hs ? 'hs' : 'hit', null, hs ? 0.7 : 0.8, hs ? 0 : 0.045);
    if (melee) {
      const X = HWX.crosshair;
      if (X && X.hitMark) {
        X.hitMark(false);
      }
      const d = HWW.W[g.player.weapon];
      timeScale(0.06, d === HWW.W.bat ? 0.085 : d === HWW.W.machete ? 0.06 : 0.045, 0);
      CK.act = true;
      CK.rv += (rnd() - 0.5) * 0.8 * [0, 0.35, 0.7][hwCS()];
      CK.pv -= 0.6;
    }
  }
  function onKill(ped, killer, ctx) {
    C.n.kill++;
    deathFx(ped, ctx);
    const pl = g.player,
      mine = killer === pl || (!killer && C.exBy === pl);
    if (!mine) {
      return;
    }
    const hs = !!(ctx && ctx.hs);
    if (hs) {
      C.n.hs++;
    }
    const foot = pl.state === 'foot';
    if (foot) {
      KM.t = KM.dur;
      KM.hs = hs;
      const X = HWX.crosshair;
      if (X && X.hitMark) {
        X.hitMark(true);
      }
    }
    sfx('kill', null, 0.85);
    if (hs) {
      sfx('hs', null, 0.9);
    }
    if (ctx && ctx.melee) {
      timeScale(0.05, 0.11, 0);
    }
    const hostile = ped.role === 'gang' || ped.role === 'cop' || ped.hwSide === 'gang';
    if (hostile) {
      streak();
    }
    if (ped.hwSide === 'gang') {
      WV.n++;
      if (waveOver(ped) && WV.n >= 3 && now() / 1e3 - WV.last > 12 && foot && C.slowOn) {
        if (timeScale(0.3, 0.75, 0.35)) {
          sfx('slow', null, 0.7);
          WV.last = now() / 1e3;
        }
        WV.n = 0;
      }
    }
  }
  /* ---------- wiring ---------- */
  function wrapProtos() {
    const P = Ped.prototype,
      d0 = P.damage,
      die0 = P.die,
      st0 = P.steer;
    P.damage = function (e, t, n, r) {
      if (!C.on || !g) {
        return d0.call(this, e, t, n, r);
      }
      const wasA = this.alive;
      let hs = false;
      if (wasA && r && this.c && this.c.bones && this.c.bones.head) {
        const hp = this.c.bones.head.getWorldPosition(T3);
        hs = r.y > hp.y - 0.12 && r.distanceTo(hp) < 0.3;
      }
      const pl = t === g.player,
        prev = C.inD,
        ctx = wasA ? DMS[(DMI = (DMI + 1) % 4)] : null;
      if (ctx) {
        ctx.ped = this;
        ctx.hs = hs;
        ctx.dir = n;
        ctx.pt = r;
        ctx.melee = pl && meleeNow();
      }
      C.inD = ctx;
      let res;
      try {
        res = d0.call(this, e, t, n, r);
      } finally {
        C.inD = prev;
      }
      if (wasA && this.alive) {
        try {
          react(this, e * (hs ? 3 : 1), n, r, hs, ctx.melee);
          if (pl) {
            hitFb(this, hs, ctx.melee);
          }
        } catch (x) {
          fail(x);
        }
      }
      return res;
    };
    P.die = function (e, t, n) {
      const wasA = this.alive,
        res = die0.call(this, e, t, n);
      if (wasA && !this.alive && C.on && g) {
        try {
          onKill(this, t, C.inD && C.inD.ped === this ? C.inD : null);
        } catch (x) {
          fail(x);
        }
      }
      return res;
    };
    P.steer = function (e, t, n, r, i) {
      if (this.hwLimp > 0 && this.alive) {
        r *= 1 - 0.42 * this.hwLimp;
      }
      return st0.call(this, e, t, n, r, i);
    };
    LAYERS.push((c, e) => {
      if (((c.hwFl && c.hwFl.t < c.hwFl.dur) || c.hwLimp > 0) && C.on) {
        try {
          flinchPose(c, e);
        } catch (x) {
          fail(x);
        }
      }
    });
    /* player shots: profile the flash/tracer, then recoil, recovery bookkeeping and ammo cues */
    const a0 = HWW.attack;
    HWW.attack = function (p, dt, inp, cam) {
      const id = p.weapon,
        d = HWW.W[id],
        gun = d && d.kind === 'gun';
      if (!gun || !C.on) {
        return a0.call(this, p, dt, inp, cam);
      }
      const c0 = p.ammo ? p.ammo.clip : 0,
        p0 = cam.pitch,
        t0 = now();
      C.pw = id;
      C.mzN = 0;
      let r;
      try {
        r = a0.call(this, p, dt, inp, cam);
      } finally {
        C.pw = null;
      }
      if (p.ammo && p.ammo.clip < c0) {
        C.n.shot++;
        const ms = now() - t0;
        C.ms.shot = ms;
        C.ms.shotMax = Math.max(C.ms.shotMax, ms);
        const cl = cam.pitch - p0;
        if (cl < 0) {
          CK.cl += cl;
        }
        CK.since = 0;
        camKick(id);
        const a = p.ammo.clip;
        if (a === 0) {
          sfx('last', null, 0.9);
        } else {
          if (a <= Math.max(1, Math.floor(d.clip * 0.25))) {
            sfx('low', null, 0.5);
          }
        }
      }
      return r;
    };
  }
  function install(G) {
    g = G;
    LN = hwPh();
    const F = g.fx;
    if (!F || !F.add) {
      return false;
    }
    const sc = g.engine.scene;
    mkStreaks(sc);
    mkFlash(sc);
    mkBlast(sc);
    buildHud();
    F.muzzle = muzzle;
    F.tracer = tracer;
    F.impact = impact;
    F.sparks = sparks;
    F.blood = blood;
    const ex0 = F.explosion;
    F.explosion = function (e, t) {
      try {
        explosion(e, t);
      } catch (x) {
        fail(x);
        ex0.call(this, e, t);
      }
    };
    const oe = g.onExplosion;
    g.onExplosion = function (e, t, n) {
      const pl = this.player;
      C.exCar = n || null;
      C.exBy = n ? (n.lastShooter === pl || pl.vehicle === n ? pl : null) : pl;
      let r;
      try {
        r = oe.call(this, e, t, n);
      } finally {
        C.exBy = null;
        C.exCar = null;
      }
      try {
        const d = this.engine.camera.position.distanceTo(e),
          k = clamp(1 - d / (75 * Math.sqrt(t || 1)), 0, 1);
        if (k > 0) {
          const k2 = k * k;
          T0.copy(this.engine.camera.position).sub(e).normalize();
          const q = [0, 0.35, 0.7][hwCS()];
          CK.act = true;
          CK.jvx += T0.x * 2.4 * k2 * q;
          CK.jvy += (T0.y * 2.4 + 1.2) * k2 * q;
          CK.jvz += T0.z * 2.4 * k2 * q;
          CK.rv += (rnd() < 0.5 ? -1 : 1) * 0.8 * k2 * q;
          CK.fov = Math.max(CK.fov, 3 * k2 * q);
          this.engine.camera.getWorldDirection(T1);
          const vis = T1.dot(T2.copy(e).sub(this.engine.camera.position).normalize());
          if (vis > 0.15 && d < 48) {
            CK.flash = Math.max(CK.flash, 0.5 * k * vis);
          }
          if (d < 9) {
            sfx('ring', null, 1 - d / 9);
          }
        }
      } catch (x) {
        fail(x);
      }
      return r;
    };
    return (built = true);
  }
  wrapProtos();
  HWX.boot.push(G => {
    try {
      if (install(G)) {
        warm = 24;
      }
    } catch (x) {
      fail(x);
    }
  });
  HWX.tick.push((G, dt) => {
    if (!built) {
      return;
    }
    const t0 = now();
    try {
      const rdt = Math.min(0.1, dt / Math.max(0.02, C.lastSm || 1));
      stepTS(rdt);
      stepStreaks(dt);
      stepFlash(dt);
      stepFlare(dt);
      stepRings(dt);
      stepDebris(dt);
      const t1 = now();
      stepReact(dt);
      const t2 = now();
      if (G.state === 'play') {
        recover(rdt, G.player);
        camPost(rdt);
      }
      const t3 = now();
      stepHud(rdt);
      if (warm > 0) {
        warm--;
      }
      C.lastSm = G.slowmo;
      const ms = now() - t0;
      C.ms.tick = C.ms.tick * 0.98 + ms * 0.02;
      if (ms > C.ms.tickMax) {
        C.ms.tickMax = ms;
        C.ms.tickWhy = `fx ${(t1 - t0).toFixed(2)} react ${(t2 - t1).toFixed(2)} cam ${(t3 - t2).toFixed(2)} hud ${(now() - t3).toFixed(2)} f${G.engine.renderer.info.render.frame | 0}`;
      }
    } catch (x) {
      fail(x);
    }
  });
  Object.assign(C, {
    steps: {
      stepTS,
      stepStreaks,
      stepFlash,
      stepFlare,
      stepRings,
      stepDebris,
      stepReact,
      recover,
      camPost,
      stepHud,
    },
    HWW: HWW,
    muzzle,
    tracer,
    impact,
    sparks,
    blood,
    explosion,
    car,
    glass,
    splash,
    flashAt,
    sparkStreak,
    chunk,
    ring,
    scorch,
    timeScale,
    streak,
    react,
    SK,
    FL,
    DB,
    SC,
    XR,
    KM,
    WV,
  });
  return C;
})());
