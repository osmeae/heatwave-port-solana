import * as THREE from 'three';
import { hwPlain } from '../core/vendor-hooks.js';
import { HWX } from '../core/hooks.js';
import { membership, GROUPS } from '../world/physics.js';
import { rng } from '../core/utils.js';
import { districtOf } from '../world/citygen.js';

(() => {
  /* ===== HWX look: Port Solana art direction (round 15 wave 2) =====
   ART DIRECTION: "POSTCARD HEAT". Port Solana is a sun-faded riviera-deco port: by day it reads like an old holiday postcard
   (bleached whites, faded blacks, coral and lagoon), by night it turns into a "neon tide" (indigo shadows, sodium and neon highs).
   Palette: coral #F2674E (signature), lagoon teal #18A6A0, sand #EED9B6, bleached white #F7F1E6, jacaranda #8B5FBF,
            bougainvillea #D1307A, night indigo #1B1640, sodium amber #FFB24A.
   Hours:   PEARL dawn 5-7 (lavender lift, peach highs, low sea mist, last stars)
            CRISP morning 7-10.5 (clean air, lagoon-tinted shadows, thin cirrus)
            BLEACH noon 10.5-15 (high-key, lifted blacks, warm whites, warm heat haze far away)
            HONEY golden hour 15-17.6 (amber highs, teal shadows, sun halo, glow)
            FLAMINGO sunset 17.6-19.4 (violet zenith, orange horizon, pink-lit cirrus, magenta shadows, max saturation)
            NEON TIDE night 19.6-5 (indigo shadows, stars, string lights, the lit wheel and the lighthouse beam)
   Districts (grade bias, eased as you move): Solana Drive pastel deco + neon (warm, saturated) · Coral Strip hotel glass (bright, a touch teal)
            · Downtown steel (cooler, more contrast) · Barrio Sol ochre/terracotta with bougainvillea and string lights (warmest)
            · Palm Grove / Heron Park lush (greener mids) · Ocean Beach high-key turquoise · Airfield neutral, dusty.
   Landmarks: Punta Lumen lighthouse (coral and white bands, sweeping beam) on the north headland; Mirador Pier with the Sol Wheel
            (lit rim, coloured cabins) off the south beach; the PORT SOLANA crown sign on the tallest downtown tower.
   Street colour: string lights between promenade palms and across Barrio Sol / Solana Drive streets, bougainvillea on low-rise corners.
  */
  const V3 = THREE.Vector3,
    COL = THREE.Color,
    MESH = THREE.Mesh,
    GEO = THREE.BufferGeometry,
    F32 = THREE.Float32BufferAttribute,
    STD = THREE.MeshStandardMaterial,
    BAS = THREE.MeshBasicMaterial,
    INST = THREE.InstancedMesh,
    GRP = THREE.Group,
    CTEX = THREE.CanvasTexture,
    M4 = THREE.Matrix4,
    QT = THREE.Quaternion;
  const PH = () => {
    try {
      return hwPlain();
    } catch (e) {
      return false;
    }
  };
  const cl = (v, a, b) => (v < a ? a : v > b ? b : v),
    sm = (a, b, x) => {
      x = cl((x - a) / (b - a), 0, 1);
      return x * x * (3 - 2 * x);
    },
    mx = (a, b, t) => a + (b - a) * t;
  /* ---------- time-of-day look table ----------
     Where the sun stands, how bright sun and sky are and how open the camera is: world/daylight.js. This is only the last touch, like the
     print of a well exposed photo. lift gain: grade · sat con: saturation, contrast · sh hi: tint added in shadows / highlights · vig: vignette
     bl bt: bloom strength / threshold · ex: exposure · fd ff: haze density, how fast it thins out with height · su: glow of the haze toward the sun
     mi: mist over the sea · st: stars · ha: glow around the sun · cc cb cw: drifting clouds (cover, brightness, weight; by day the sky pictures have their own) */
  const NIGHT = { su: 0, lift: [0.0002, 0.0002, 0.0008], gain: [1, 0.995, 1.02], sat: 1.12, con: 0.34, sh: [-0.012, 0, 0.03], hi: [0.02, 0.005, -0.012], vig: 0.32, bl: 0.8, bt: 1.05, ex: 1.14, fd: 24e-5, ff: 0.006, mi: 0, st: 0.6, ha: 0, cc: 0.42, cb: 1, cw: 1 };
  const K = [
    { h: 0, ...NIGHT },
    { h: 4.8, ...NIGHT },
    { h: 5.8, ...NIGHT, lift: [0.0012, 0.001, 0.002], gain: [1.02, 1, 1], sat: 1.12, con: 0.26, sh: [0, 0, 0.02], hi: [0.02, 0.006, -0.006], vig: 0.26, bl: 0.62, bt: 1.1, fd: 5e-4, ff: 0.014, mi: 16e-4, st: 0.12, su: 0.5, ha: 0.6, cw: 0 },
    { h: 6.9, su: 0.55, lift: [0.001, 0.001, 0.0014], gain: [1.03, 1, 0.97], sat: 1.21, con: 0.45, sh: [-0.01, 0.001, 0.02], hi: [0.024, 0.009, -0.014], vig: 0.23, bl: 0.52, bt: 1.2, ex: 1.07, fd: 36e-5, ff: 0.011, mi: 13e-4, st: 0, ha: 0.7, cc: 0.3, cb: 1, cw: 0 },
    { h: 8.4, su: 0.24, lift: [0.0008, 0.0008, 0.001], gain: [1.01, 1, 0.99], sat: 1.25, con: 0.54, sh: [-0.011, 0.002, 0.02], hi: [0.02, 0.008, -0.013], vig: 0.19, bl: 0.42, bt: 1.3, ex: 1.0, fd: 24e-5, ff: 0.008, mi: 3e-4, st: 0, ha: 0.45, cc: 0.3, cb: 1, cw: 0 },
    { h: 11, su: 0.15, lift: [0.0008, 0.0008, 0.0008], gain: [1, 1, 0.995], sat: 1.25, con: 0.54, sh: [-0.01, 0.002, 0.018], hi: [0.018, 0.007, -0.012], vig: 0.17, bl: 0.38, bt: 1.35, ex: 1.06, fd: 17e-5, ff: 0.0055, mi: 0, st: 0, ha: 0.3, cc: 0.3, cb: 1, cw: 0 },
    { h: 14.8, su: 0.17, lift: [0.0008, 0.0008, 0.0008], gain: [1.01, 1, 0.985], sat: 1.25, con: 0.54, sh: [-0.01, 0.002, 0.018], hi: [0.02, 0.008, -0.013], vig: 0.17, bl: 0.38, bt: 1.35, ex: 1.06, fd: 17e-5, ff: 0.0055, mi: 0, st: 0, ha: 0.32, cc: 0.3, cb: 1, cw: 0 },
    { h: 16.4, su: 0.3, lift: [0.0006, 0.0006, 0.0008], gain: [1.02, 1, 0.975], sat: 1.27, con: 0.5, sh: [-0.01, 0, 0.018], hi: [0.022, 0.008, -0.016], vig: 0.21, bl: 0.48, bt: 1.2, ex: 1.05, fd: 18e-5, ff: 0.0055, mi: 0, st: 0, ha: 0.6, cc: 0.3, cb: 1, cw: 0 },
    { h: 17.5, su: 0.6, lift: [0.0006, 0.0005, 0.0009], gain: [1.03, 1, 0.965], sat: 1.28, con: 0.44, sh: [-0.012, -0.002, 0.026], hi: [0.03, 0.012, -0.02], vig: 0.25, bl: 0.6, bt: 1.1, ex: 1.1, fd: 21e-5, ff: 0.006, mi: 0, st: 0, ha: 0.95, cc: 0.3, cb: 1, cw: 0 },
    { h: 18.25, su: 0.85, lift: [0.0006, 0.0004, 0.0012], gain: [1.07, 0.985, 0.92], sat: 1.28, con: 0.38, sh: [-0.004, -0.008, 0.036], hi: [0.04, 0.008, -0.018], vig: 0.28, bl: 0.7, bt: 1.05, ex: 1.03, fd: 25e-5, ff: 0.0065, mi: 0, st: 0, ha: 1, cc: 0.3, cb: 1, cw: 0 },
    { h: 18.9, su: 0.5, lift: [0.0005, 0.0004, 0.0014], gain: [1.01, 0.985, 1.01], sat: 1.16, con: 0.28, sh: [0, -0.005, 0.036], hi: [0.026, 0.002, 0], vig: 0.3, bl: 0.74, bt: 1.05, ex: 1, fd: 29e-5, ff: 0.007, mi: 0, st: 0.04, ha: 0.6, cc: 0.34, cb: 1, cw: 0.1 },
    { h: 19.8, ...NIGHT, st: 0.45, cw: 0.8 },
    { h: 24, ...NIGHT },
  ];
  const KEYS = Object.keys(NIGHT);
  function at(h, o) {
    h = ((h % 24) + 24) % 24;
    let i = 0;
    while (i < K.length - 2 && K[i + 1].h <= h) {
      i++;
    }
    const a = K[i],
      b = K[i + 1],
      t = sm(0, 1, (h - a.h) / Math.max(1e-6, b.h - a.h));
    for (const k of KEYS) {
      const A = a[k],
        B = b[k];
      if (Array.isArray(A)) {
        const r = o[k] || (o[k] = [0, 0, 0]);
        r[0] = mx(A[0], B[0], t);
        r[1] = mx(A[1], B[1], t);
        r[2] = mx(A[2], B[2], t);
      } else {
        o[k] = mx(A, B, t);
      }
    }
    return o;
  }
  /* district bias: s saturation add, w gain mult, c contrast add, l lift add */
  const DB = {
    deco: {
      s: 0.06,
      w: [1.025, 1, 0.985],
      c: 0.01,
      l: 0,
    },
    collins: {
      s: 0.02,
      w: [0.99, 1.01, 1.025],
      c: 0,
      l: 0.002,
    },
    downtown: {
      s: -0.07,
      w: [0.975, 0.995, 1.035],
      c: 0.035,
      l: -0.002,
    },
    midtown: {
      s: 0,
      w: [1, 1, 1],
      c: 0,
      l: 0,
    },
    havana: {
      s: 0.09,
      w: [1.045, 1.005, 0.945],
      c: 0.012,
      l: 0.001,
    },
    residential: {
      s: 0.03,
      w: [0.99, 1.025, 0.97],
      c: 0,
      l: 0,
    },
    park: {
      s: 0.06,
      w: [0.98, 1.035, 0.96],
      c: 0,
      l: 0,
    },
    beach: {
      s: 0.05,
      w: [1.01, 1.015, 1],
      c: -0.01,
      l: 0.004,
    },
    airport: {
      s: -0.05,
      w: [1.01, 1, 0.98],
      c: 0.01,
      l: 0.003,
    },
  };
  for (const k in DB) {
    const d = DB[k];
    d.s *= 0.35;
    d.c *= 0.5;
    d.l *= 0.5;
    d.w = d.w.map(v => 1 + (v - 1) * 0.45);
  }
  const S = {
    k: {},
    db: {
      s: 0,
      w: [1, 1, 1],
      c: 0,
      l: 0,
    },
    t0: 0,
    built: false,
    objs: [],
    cols: [],
    mats: [],
    spin: [],
    tickT: 0,
    chunks: [],
    night: 0,
    neon: 0,
  };
  const U = {
    lkSun: {
      value: new V3(0, 1, 0),
    },
    lkSunC: {
      value: new COL(0, 0, 0),
    },
    lkGl: {
      value: 0,
    },
  };
  const look = (HWX.look = {
    S,
    U,
    K,
    at,
    DB,
    /* called from gradeFor every frame: drives grade, bloom, exposure, fog, vignette, sky and sea glints. Returns true when it handled the frame. */
    grade(gm, sky) {
      try {
        const E = gm.engine,
          u = E.grade.uniforms,
          k = at(sky.hour, S.k),
          nt = sky.night || 0,
          now = performance.now(),
          dt = cl((now - (S.t0 || now)) / 1e3, 0, 0.25);
        S.t0 = now;
        const tb = DB[gm.district] || DB.midtown,
          db = S.db,
          ea = 1 - Math.exp(-dt * 0.8);
        db.s = mx(db.s, tb.s, ea);
        db.c = mx(db.c, tb.c, ea);
        db.l = mx(db.l, tb.l, ea);
        for (let i = 0; i < 3; i++) {
          db.w[i] = mx(db.w[i], tb.w[i], ea);
        }
        const dw = 1 - 0.55 * nt,
          ws = i => 1 + (db.w[i] - 1) * dw;
        u.get('gain').value.set(k.gain[0] * ws(0), k.gain[1] * ws(1), k.gain[2] * ws(2));
        u.get('lift').value.set(Math.max(0, k.lift[0] + db.l * dw), Math.max(0, k.lift[1] + db.l * dw), Math.max(0, k.lift[2] + db.l * dw));
        if (gm.deathT === undefined) {
          u.get('saturation').value = k.sat + db.s * dw;
        }
        u.get('contrast').value = k.con + db.c * dw;
        const sh = u.get('lkSh'),
          hi = u.get('lkHi');
        if (sh) {
          sh.value.set(k.sh[0], k.sh[1], k.sh[2]);
        }
        if (hi) {
          hi.value.set(k.hi[0], k.hi[1], k.hi[2]);
        }
        if (E.vignette) {
          E.vignette.darkness = k.vig;
        }
        const ex = E.exposure && E.exposure.uniforms.get('exposure');
        if (ex) {
          ex.value = sky.exposure * k.ex;
        }
        if (E.bloom) {
          E.bloom.intensity = 0.8 * k.bl;
          const lm = E.bloom.luminanceMaterial;
          if (lm) {
            lm.threshold = (0.9 / sky.exposure) * k.bt;
            lm.smoothing = 0.27 / sky.exposure;
          }
        }
        if (E.fog) {
          const f = E.fog.uniforms;
          const wet = sky.weather || 0;
          f.get('uDensity').value = k.fd * (1 + 2.2 * wet);
          f.get('uSun').value = k.su * (1 - wet);
          f.get('uFalloff').value = k.ff;
          f.get('uMist').value = PH() ? 0 : k.mi;
        }
        const su = sky.uniforms;
        if (su && su.lkG) {
          su.lkG.value.set(sm(0.05, 0.75, sky.weather || 0) * 0.96, k.ha, k.st * (1 - (sky.weather || 0)));
          su.lkQ.value = PH() ? 0 : 1;
          { const q = sky.lum * Math.min(1, sky.sunIntensity / 4) * k.su * (1 - (sky.weather || 0)); su.fogSun.value.set(sky.sunColor.r * q, sky.sunColor.g * q, sky.sunColor.b * q); } // same glow as in the haze (fog.js)
          su.lkC.value.set(k.cc, k.cb, k.cw * (1 - (sky.weather || 0)));
          su.lkT.value = (gm.world && gm.world.uniforms.uTime.value) || now / 1e3;
        }
        // glitter on the sea: the sun by day, the path of the moon by night
        if (sky.sunUp) {
          U.lkSun.value.copy(sky.sunDir);
          U.lkSunC.value.copy(sky.sunColor).multiplyScalar(2.2 * Math.min(1, sky.sunIntensity / 9) * (1 + 0.6 * k.ha));
        } else {
          U.lkSun.value.copy(sky.moonDir);
          U.lkSunC.value.setRGB(0.62, 0.74, 1).multiplyScalar(0.75 * sky.uniforms.moonVis.value);
        }
        U.lkGl.value = 1;
        S.night = nt;
        S.neon = sky.lamps;
        return true;
      } catch (e) {
        S.err = String(e);
        return false;
      }
    },
    /* water shader uniforms (called from the sea material hook) */
    water(sh) {
      Object.assign(sh.uniforms, U);
    },
  });

  /* ---------- geometry kit: merge three primitives into one vertex-coloured mesh ---------- */
  function Kit() {
    const P = [],
      N = [],
      C = [];
    const m = new M4(),
      q = new QT(),
      e = new V3(),
      s = new V3();
    const add = (geo, M, col) => {
      const g = geo.index ? geo.toNonIndexed() : geo;
      g.applyMatrix4(M);
      const p = g.attributes.position.array,
        n = g.attributes.normal.array;
      for (let i = 0; i < p.length; i++) {
        P.push(p[i]);
        N.push(n[i]);
      }
      for (let i = 0; i < p.length / 3; i++) {
        C.push(col[0], col[1], col[2]);
      }
      if (g !== geo) {
        g.dispose();
      }
      geo.dispose();
    };
    const T = (x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) =>
      m.compose(e.set(x, y, z), q.setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')), s.set(sx, sy, sz));
    const addFn = (geo, M, fn) => {
      const g = geo.index ? geo.toNonIndexed() : geo;
      const p0 = g.attributes.position.array.slice();
      g.applyMatrix4(M);
      const p = g.attributes.position.array,
        n = g.attributes.normal.array;
      for (let i = 0; i < p.length; i++) {
        P.push(p[i]);
        N.push(n[i]);
      }
      for (let i = 0; i < p.length / 3; i++) {
        const c = fn(p0[i * 3], p0[i * 3 + 1], p0[i * 3 + 2]);
        C.push(c[0], c[1], c[2]);
      }
      if (g !== geo) {
        g.dispose();
      }
      geo.dispose();
    };
    return {
      P,
      N,
      C,
      T,
      m,
      add,
      addFn,
      box(x, y, z, w, h, d, col, ry = 0, rx = 0, rz = 0) {
        add(new THREE.BoxGeometry(w, h, d), T(x, y, z, rx, ry, rz), col);
      },
      cyl(x, y, z, rt, rb, h, col, seg = 12, ry = 0, rx = 0, rz = 0, open = false) {
        add(new THREE.CylinderGeometry(rt, rb, h, seg, 1, open), T(x, y, z, rx, ry, rz), col);
      },
      sph(x, y, z, r, col, ws = 8, hs = 6, sx = 1, sy = 1, sz = 1, ry = 0) {
        add(new THREE.SphereGeometry(r, ws, hs), T(x, y, z, 0, ry, 0, sx, sy, sz), col);
      },
      tor(M, r, t, col, rs = 6, ts = 48) {
        add(new THREE.TorusGeometry(r, t, rs, ts), M, col);
      },
      // a rod between two points
      rod(a, b, r, col, seg = 6) {
        const d = new V3(b[0] - a[0], b[1] - a[1], b[2] - a[2]),
          l = d.length();
        if (l < 1e-4) {
          return;
        }
        const qq = new QT().setFromUnitVectors(new V3(0, 1, 0), d.normalize());
        m.compose(e.set((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2), qq, s.set(1, 1, 1));
        add(new THREE.CylinderGeometry(r, r, l, seg, 1, true), m, col);
      },
      geo() {
        const g = new GEO();
        g.setAttribute('position', new F32(P, 3));
        g.setAttribute('normal', new F32(N, 3));
        g.setAttribute('color', new F32(C, 3));
        g.computeBoundingSphere();
        return g;
      },
    };
  }
  const hex = h => [((h >> 16) & 255) / 255, ((h >> 8) & 255) / 255, (h & 255) / 255],
    lin = c => c.map(v => (v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)));
  const PAL = {
    coral: lin(hex(0xc9573f)),
    lagoon: lin(hex(0x2b827e)),
    sand: lin(hex(0xe2d2b4)),
    white: lin(hex(0xe9e5dc)),
    jac: lin(hex(0x7e679e)),
    boug: lin(hex(0xb43f70)),
    amber: lin(hex(0xe6a24e)),
    steel: [0.11, 0.12, 0.13],
    rock: [0.3, 0.25, 0.2],
    wood: [0.3, 0.22, 0.15],
    teal: lin(hex(0x2e8c86)),
  };
  /* ---------- materials ---------- */
  let MS = null;
  function mats(g) {
    if (MS) {
      return MS;
    }
    const std = new STD({
      vertexColors: true,
      roughness: 0.78,
      metalness: 0.05,
    });
    g.world.setupMaterial(std);
    const glow = new BAS({
        vertexColors: true,
        toneMapped: false,
      }),
      glowI = new BAS({
        toneMapped: false,
      });
    const glass = new STD({
      color: new COL(0.55, 0.75, 0.8),
      roughness: 0.08,
      metalness: 0.2,
      transparent: true,
      opacity: 0.45,
      emissive: new COL(1, 0.78, 0.45),
      emissiveIntensity: 0,
    });
    g.world.setupMaterial(glass);
    const beam = new BAS({
      vertexColors: true,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: 2,
      side: 2,
      toneMapped: false,
    });
    return (MS = {
      std,
      glow,
      glowI,
      glass,
      beam,
    });
  }
  function addCol(g, d, kind) {
    try {
      const P = g.physics,
        w = P.world,
        bd = P.staticBody || w.createRigidBody(P.R.RigidBodyDesc.fixed());
      d.setCollisionGroups(membership(GROUPS.STATIC, 65535)).setFriction(0.8);
      const c = w.createCollider(d, bd);
      if (P.handles) {
        P.handles.set(c.handle, {
          kind,
          static: true,
        });
      }
      S.cols.push(c);
      return c;
    } catch (e) {
      S.err = String(e);
    }
  }
  function put(g, mesh, sh) {
    mesh.castShadow = !!sh && !PH();
    mesh.receiveShadow = !PH();
    g.engine.scene.add(mesh);
    S.objs.push(mesh);
    return mesh;
  }
  /* ---------- canvas sign texture ---------- */
  function signTex(text, w, h, fg, edge, bgA) {
    const cv = document.createElement('canvas');
    cv.width = w;
    cv.height = h;
    const draw = () => {
      const x = cv.getContext && cv.getContext('2d');
      if (!x) {
        return;
      }
      x.clearRect(0, 0, w, h);
      if (bgA) {
        x.fillStyle = bgA;
        x.fillRect(0, 0, w, h);
      }
      let fs = Math.floor(h * 0.78);
      x.font = `400 ${fs}px Anton,Impact,sans-serif`;
      x.textAlign = 'center';
      x.textBaseline = 'middle';
      try {
        const tw = x.measureText(text).width;
        if (tw > w * 0.94) {
          fs = Math.floor((fs * w * 0.94) / tw);
          x.font = `400 ${fs}px Anton,Impact,sans-serif`;
        }
      } catch (e) {}
      x.lineJoin = 'round';
      x.lineWidth = Math.max(2, h * 0.07);
      x.strokeStyle = edge;
      x.strokeText(text, w / 2, h * 0.53);
      x.fillStyle = fg;
      x.fillText(text, w / 2, h * 0.53);
      t.needsUpdate = true;
    };
    const t = new CTEX(cv);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    draw();
    try {
      if (document.fonts && document.fonts.ready) {
        document.fonts.ready.then(draw);
      }
    } catch (e) {}
    return t;
  }

  /* ---------- landmark 1: Punta Lumen lighthouse on the north headland ---------- */
  const LH = {
    x: 562,
    z: 893,
    top: 2.7,
  };
  function buildLighthouse(g) {
    const M = mats(g),
      k = Kit(),
      r = rng(4711),
      ph = PH(),
      X = LH.x,
      Z = LH.z;
    // headland: a jittered lathe mound plus boulders tumbling into the sea
    {
      const prof = [
        [34, -9.5],
        [30, -3],
        [26, -0.9],
        [21, 0.6],
        [15, 1.9],
        [10, 2.6],
        [0, 2.85],
      ].map(p => new THREE.Vector2(p[0], p[1]));
      const lg = new THREE.LatheGeometry(prof, ph ? 16 : 24);
      const pa = lg.attributes.position;
      for (let i = 0; i < pa.count; i++) {
        const x = pa.getX(i),
          y = pa.getY(i),
          zz = pa.getZ(i),
          rr = Math.hypot(x, zz);
        if (rr < 1) {
          continue;
        }
        const a = Math.atan2(zz, x),
          n = Math.sin(a * 5 + 1.3) * 0.9 + Math.sin(a * 11.7) * 0.45 + Math.sin(a * 3 - y) * 0.6;
        const f = 1 + n * 0.06 * (y < 2.5 ? 1 : 0.3);
        pa.setXYZ(i, x * f, y + (y > 0 && y < 2.5 ? Math.sin(a * 7) * 0.18 : 0), zz * f);
      }
      lg.computeVertexNormals();
      k.add(lg, k.T(X, 0, Z), [0.36, 0.31, 0.26]);
      for (let i = 0; i < (ph ? 22 : 40); i++) {
        let a = r() * Math.PI * 2;
        const d = 14 + r() * 20;
        if (Math.abs(((((a - 3.806) % (Math.PI * 2)) + Math.PI * 3) % (Math.PI * 2)) - Math.PI) < 0.38) {
          a += 0.8;
        }
        const y = mx(2.2, -2.5, (d - 14) / 20) + r() * 0.6,
          s = 1.2 + r() * 2.6;
        k.sph(
          X + Math.cos(a) * d,
          y,
          Z + Math.sin(a) * d,
          s,
          [0.32 + r() * 0.08, 0.28 + r() * 0.06, 0.23 + r() * 0.05],
          6,
          4,
          1 + r() * 0.5,
          0.55 + r() * 0.3,
          1 + r() * 0.4,
          r() * 6,
        );
      }
    }
    // tower: tapered, coral and white bands
    const y0 = LH.top,
      H = 29,
      R0 = 3.4,
      R1 = 2.35,
      NB = 9;
    for (let i = 0; i < NB; i++) {
      const a = i / NB,
        b = (i + 1) / NB,
        ra = mx(R0, R1, a),
        rb = mx(R0, R1, b);
      k.cyl(X, y0 + (H * (a + b)) / 2, Z, rb, ra, H / NB + 0.01, i % 2 ? PAL.white : PAL.coral, ph ? 14 : 22);
    }
    k.cyl(X, y0 + 0.35, Z, R0 + 0.5, R0 + 0.7, 0.7, [0.62, 0.6, 0.56], ph ? 14 : 22);
    // gallery, railing, lantern room, dome
    const gy = y0 + H;
    k.cyl(X, gy + 0.15, Z, 3.3, 3.1, 0.3, [0.2, 0.22, 0.23], ph ? 14 : 24);
    if (!ph) {
      for (let i = 0; i < 20; i++) {
        const a = (i / 20) * Math.PI * 2;
        k.cyl(X + Math.cos(a) * 3.15, gy + 0.7, Z + Math.sin(a) * 3.15, 0.04, 0.04, 1, [0.15, 0.16, 0.17], 4);
      }
    }
    k.tor(k.T(X, gy + 1.2, Z, Math.PI / 2), 3.15, 0.05, [0.15, 0.16, 0.17], 4, ph ? 24 : 40);
    k.cyl(X, gy + 0.55, Z, 1.9, 1.9, 0.8, [0.18, 0.2, 0.21], ph ? 12 : 18);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      k.cyl(X + Math.cos(a) * 1.75, gy + 2.3, Z + Math.sin(a) * 1.75, 0.06, 0.06, 2.8, [0.15, 0.16, 0.17], 4);
    }
    k.cyl(X, gy + 3.85, Z, 1.95, 1.95, 0.3, [0.15, 0.16, 0.17], ph ? 12 : 18);
    k.sph(X, gy + 4, Z, 1.9, PAL.teal, ph ? 12 : 18, 6, 1, 0.7, 1);
    k.cyl(X, gy + 5.7, Z, 0.06, 0.14, 1.1, [0.15, 0.16, 0.17], 5);
    k.sph(X, gy + 6.3, Z, 0.18, [0.15, 0.16, 0.17], 6, 4);
    // keeper's cottage: whitewash, coral roof, lagoon door and shutters
    {
      const cx = X - 8.5,
        cz = Z + 3,
        cy = 2.6;
      k.box(cx, cy + 1.7, cz, 6.4, 3.4, 5, PAL.white);
      k.box(cx - 3.22, cy + 1.1, cz, 0.06, 2.2, 1.1, PAL.lagoon);
      for (const s of [-1, 1]) {
        k.box(cx - 3.22, cy + 2.1, cz + s * 1.7, 0.06, 1, 0.9, PAL.lagoon);
      }
      k.add(
        new THREE.CylinderGeometry(0, 1, 1, 4, 1),
        k.m.compose(new V3(cx, cy + 4.2, cz), new QT().setFromEuler(new THREE.Euler(0, Math.PI / 4, 0)), new V3(4.9, 1.6, 3.9)),
        PAL.coral,
      );
      k.box(cx + 1.6, cy + 4.6, cz - 1, 0.6, 1.4, 0.6, PAL.white);
    }
    // whitewashed steps climb from the sand to the light
    const ux = 0.788,
      uz = 0.616,
      yaw = Math.atan2(-uz, ux),
      NSt = 9;
    for (let i = 1; i <= NSt; i++) {
      const rr = 27 - (i - 0.5) * 1.55,
        top = -0.2 + i * 0.322,
        cx = X - ux * rr,
        cz = Z - uz * rr;
      k.box(cx, (top - 1.2) / 2, cz, 1.56, top + 1.2, 4.4, [0.84, 0.81, 0.75], yaw);
      k.box(cx - ux * 0.74, top + 0.02, cz - uz * 0.74, 0.1, 0.05, 4.4, PAL.coral, yaw);
    }
    for (const sd of [-1, 1]) {
      for (let i = 1; i <= NSt; i += 2) {
        const rr = 27 - (i - 0.5) * 1.55,
          top = -0.2 + i * 0.322;
        k.box(X - ux * rr + uz * sd * 2.3, top + 0.5, Z - uz * rr - ux * sd * 2.3, 0.12, 1, 0.12, PAL.white);
      }
    }
    const mesh = put(g, new MESH(k.geo(), M.std), true);
    mesh.name = 'hwLighthouse';
    // lantern + rotating beams
    const lamp = new MESH(new THREE.SphereGeometry(0.75, 10, 8), M.glow);
    lamp.position.set(X, gy + 2.2, Z);
    const glass = new MESH(new THREE.CylinderGeometry(1.7, 1.7, 2.6, ph ? 12 : 18, 1, true), M.glass);
    glass.position.set(X, gy + 2.25, Z);
    put(g, lamp);
    put(g, glass);
    const bg = new GRP();
    bg.position.set(X, gy + 2.2, Z);
    const BL = ph ? 110 : 160,
      bgeo = new THREE.CylinderGeometry(0.35, ph ? 7 : 10, BL, 10, 6, true);
    bgeo.translate(0, BL / 2, 0);
    {
      const pa = bgeo.attributes.position,
        ca = new Float32Array(pa.count * 3);
      for (let i = 0; i < pa.count; i++) {
        const f = Math.pow(1 - pa.getY(i) / BL, 1.6);
        ca[i * 3] = f;
        ca[i * 3 + 1] = f * 0.88;
        ca[i * 3 + 2] = f * 0.62;
      }
      bgeo.setAttribute('color', new F32(ca, 3));
    }
    for (const s of [0, 1]) {
      const b = new MESH(bgeo, M.beam);
      b.rotation.z = -Math.PI / 2 + 0.035;
      b.rotation.y = s * Math.PI;
      b.frustumCulled = false;
      bg.add(b);
    }
    put(g, bg);
    S.beam = bg;
    S.lamp = lamp;
    // colliders: stepped mound, tower, cottage, steps
    const RA = g.physics.R;
    addCol(g, RA.ColliderDesc.cylinder(6.1, 13).setTranslation(X, 2.7 - 6.1, Z), 'ground');
    addCol(g, RA.ColliderDesc.cylinder(5.2, 22).setTranslation(X, 0.6 - 5.2, Z), 'ground');
    addCol(g, RA.ColliderDesc.cylinder(4.6, 30).setTranslation(X, -1.8 - 4.6, Z), 'ground');
    addCol(g, RA.ColliderDesc.cylinder(H / 2, R0).setTranslation(X, y0 + H / 2, Z), 'building');
    {
      const ux = 0.788,
        uz = 0.616,
        yaw = Math.atan2(-uz, ux),
        q = {
          x: 0,
          y: Math.sin(yaw / 2),
          z: 0,
          w: Math.cos(yaw / 2),
        };
      for (let i = 1; i <= 9; i++) {
        const rr = 27 - (i - 0.5) * 1.55,
          top = -0.2 + i * 0.322;
        addCol(
          g,
          RA.ColliderDesc.cuboid(0.78, (top + 1.2) / 2, 2.2)
            .setTranslation(X - ux * rr, (top - 1.2) / 2, Z - uz * rr)
            .setRotation(q),
          'ground',
        );
      }
    }
    addCol(g, RA.ColliderDesc.cuboid(3.2, 1.7, 2.5).setTranslation(X - 8.5, 4.3, Z + 3), 'building');
  }

  /* ---------- landmark 2: Mirador Pier and the Sol Wheel ---------- */
  const PR = {
    z: -640,
    x0: 518,
    x1: 742,
    y: 1.25,
    hw: 4.2,
    px0: 680,
    px1: 742,
    pz: 30,
    wx: 712,
    wy: 27.5,
    wr: 21,
  };
  function buildPier(g) {
    const M = mats(g),
      k = Kit(),
      lk = Kit(),
      r = rng(9001),
      ph = PH(),
      Z = PR.z,
      Y = PR.y,
      W = PR.hw;
    const deckC = [0.42, 0.34, 0.26],
      deck2 = [0.36, 0.29, 0.22],
      beamC = [0.25, 0.2, 0.16],
      rail = PAL.white,
      post = [0.86, 0.84, 0.8];
    // approach ramp from the sand + deck + wide end platform
    const sx0 = PR.x0,
      rx1 = sx0 + 14;
    {
      const len = Math.hypot(14, Y),
        ang = Math.atan2(Y, 14);
      k.box((sx0 + rx1) / 2, Y / 2 - 0.1, Z, len, 0.2, W * 2, deckC, 0, 0, ang);
    }
    for (let x = rx1; x < PR.px0; x += 2.4) {
      k.box(x + 1.2, Y - 0.1, Z, 2.38, 0.2, W * 2, ((x / 2.4) | 0) % 2 ? deckC : deck2);
    }
    for (let x = PR.px0; x < PR.px1; x += 2.4) {
      k.box(x + 1.2, Y - 0.1, Z, 2.38, 0.2, PR.pz * 2, ((x / 2.4) | 0) % 2 ? deckC : deck2);
    }
    // side beams, pilings with cross braces
    for (const s of [-1, 1]) {
      k.box((rx1 + PR.px0) / 2, Y - 0.38, Z + s * (W - 0.15), PR.px0 - rx1, 0.36, 0.3, beamC);
      k.box((PR.px0 + PR.px1) / 2, Y - 0.38, Z + s * (PR.pz - 0.15), PR.px1 - PR.px0, 0.36, 0.3, beamC);
      k.box(PR.px1 - 0.15, Y - 0.38, Z, 0.3, 0.36, PR.pz * 2, beamC);
    }
    const pile = (x, z) => k.cyl(x, (Y - 0.4 - 9.4) / 2, z, 0.28, 0.32, Y + 9, [0.3, 0.25, 0.2], ph ? 5 : 7);
    for (let x = rx1 + 4; x < PR.px0; x += ph ? 8 : 6) {
      for (const s of [-1, 1]) {
        pile(x, Z + s * (W - 0.4));
      }
    }
    for (let x = PR.px0 + 2; x < PR.px1; x += ph ? 10 : 7) {
      for (let zz = -PR.pz + 1; zz <= PR.pz - 1; zz += ph ? 12 : 9.6) {
        pile(x, Z + zz);
      }
    }
    // railings: white posts, coral-capped top rail; bulbs on the rail
    const railRun = (xa, za, xb, zb) => {
      const L2 = Math.hypot(xb - xa, zb - za),
        n = Math.max(1, Math.round(L2 / 2.4)),
        yaw = Math.atan2(-(zb - za), xb - xa);
      for (let i = 0; i <= n; i++) {
        const t = i / n;
        k.box(mx(xa, xb, t), Y + 0.55, mx(za, zb, t), 0.12, 1.1, 0.12, post);
      }
      k.box((xa + xb) / 2, Y + 1.1, (za + zb) / 2, L2, 0.1, 0.16, PAL.coral, yaw);
      k.box((xa + xb) / 2, Y + 0.55, (za + zb) / 2, L2, 0.05, 0.06, post, yaw);
      if (!ph || (n | 0) % 1 === 0) {
        const nb = Math.round(L2 / 1.2);
        for (let i = 0; i <= nb; i++) {
          const t = i / nb;
          lk.box(
            mx(xa, xb, t),
            Y + 1.22,
            mx(za, zb, t),
            0.11,
            0.11,
            0.11,
            (i % 3 ? PAL.amber : PAL.white).map(v => v * 1.6),
          );
        }
      }
    };
    for (const s of [-1, 1]) {
      railRun(rx1, Z + s * W, PR.px0, Z + s * W);
      railRun(PR.px0, Z + s * PR.pz, PR.px1, Z + s * PR.pz);
      railRun(PR.px0, Z + s * W, PR.px0, Z + s * PR.pz);
    }
    railRun(PR.px1, Z - PR.pz, PR.px1, Z + PR.pz);
    // lamp posts with globe lamps
    for (let x = rx1 + 8; x < PR.px1; x += 16) {
      for (const s of [-1, 1]) {
        const zz = x < PR.px0 ? Z + s * (W - 0.35) : Z + s * (PR.pz - 0.4);
        k.cyl(x, Y + 2.1, zz, 0.08, 0.12, 4.2, [0.14, 0.15, 0.16], 6);
        k.cyl(x, Y + 0.15, zz, 0.2, 0.2, 0.3, [0.14, 0.15, 0.16], 6);
        lk.sph(x, Y + 4.45, zz, 0.32, [2.4, 1.9, 1.2], 8, 6);
        g.world.light.extra.push([x, Y + 4.45, zz, 58, 45, 28, 20, 1, 0, 0]);
      }
    }
    // entrance arch with the MIRADOR PIER sign
    const ax = sx0 - 1;
    for (const s of [-1, 1]) {
      k.box(ax, 2.8, Z + s * (W + 0.5), 0.9, 5.6, 0.9, PAL.white);
      k.box(ax, 5.75, Z + s * (W + 0.5), 1.1, 0.3, 1.1, PAL.coral);
    }
    k.box(ax, 6.4, Z, 0.7, 1.5, W * 2 + 2.2, PAL.lagoon);
    // ticket kiosk and benches on the platform
    k.box(PR.px0 + 6, Y + 1.4, Z + PR.pz - 6, 4, 2.8, 3, PAL.white);
    k.box(PR.px0 + 6, Y + 2.95, Z + PR.pz - 6, 4.6, 0.3, 3.6, PAL.coral);
    for (let i = 0; i < (ph ? 4 : 8); i++) {
      const x = PR.px0 + 16 + i * 5.5,
        zz = Z + (i % 2 ? 1 : -1) * (PR.pz - 2.2);
      k.box(x, Y + 0.45, zz, 2, 0.1, 0.6, deckC);
      k.box(x, Y + 0.25, zz, 0.1, 0.5, 0.5, post);
      k.box(x, Y + 0.8, zz + (i % 2 ? 0.3 : -0.3), 2, 0.5, 0.08, deckC);
    }
    // the Sol Wheel: two A-frames from the platform to the hub
    const WX = PR.wx,
      WY = PR.wy,
      WR = PR.wr,
      ax2 = [-0.81, 0, 0.59],
      ln = Math.hypot(ax2[0], ax2[2]);
    ax2[0] /= ln;
    ax2[2] /= ln;
    const tg = [ax2[2], 0, -ax2[0]]; // in-plane horizontal
    const hub = s => [WX + ax2[0] * s, WY, Z + ax2[2] * s];
    for (const s of [-2.6, 2.6]) {
      const h = hub(s);
      for (const f of [-1, 1]) {
        const foot = [WX + ax2[0] * s * 1.9 + tg[0] * f * 12, Y, Z + ax2[2] * s * 1.9 + tg[2] * f * 12];
        k.rod(foot, h, 0.42, PAL.white, ph ? 6 : 8);
      }
      k.rod(
        [WX + ax2[0] * s * 1.9 - tg[0] * 12, Y + 8, Z + ax2[2] * s * 1.9 - tg[2] * 12],
        [WX + ax2[0] * s * 1.9 + tg[0] * 12, Y + 8, Z + ax2[2] * s * 1.9 + tg[2] * 12],
        0.18,
        PAL.white,
        6,
      );
    }
    k.rod(hub(-3.4), hub(3.4), 0.9, [0.2, 0.22, 0.23], ph ? 8 : 12);
    for (const s of [-1, 1]) {
      for (const f of [-1, 1]) {
        k.box(WX + ax2[0] * s * 2.6 * 1.9 + tg[0] * f * 12, Y + 0.35, Z + ax2[2] * s * 2.6 * 1.9 + tg[2] * f * 12, 1.6, 0.7, 1.6, [0.6, 0.6, 0.58]);
      }
    }
    const mesh = put(g, new MESH(k.geo(), M.std), true);
    mesh.name = 'hwPier';
    const lmesh = put(g, new MESH(lk.geo(), M.glow));
    lmesh.userData.lkGlow = 1;
    S.glows.push(lmesh);
    // rotating wheel (local frame: axle along local z)
    const wg = new GRP();
    wg.position.set(WX, WY, Z);
    wg.quaternion.setFromUnitVectors(new V3(0, 0, 1), new V3(ax2[0], 0, ax2[2]));
    const rot = new GRP();
    wg.add(rot);
    const wk = Kit(),
      wl = Kit(),
      NS = ph ? 12 : 16,
      NG = ph ? 12 : 18;
    for (const s of [-1.6, 1.6]) {
      wk.tor(wk.T(0, 0, s), WR, 0.3, PAL.white, ph ? 5 : 6, ph ? 48 : 80);
      wk.tor(wk.T(0, 0, s), WR * 0.62, 0.14, PAL.white, 4, ph ? 32 : 56);
      for (let i = 0; i < NS; i++) {
        const a = (i / NS) * Math.PI * 2;
        wk.rod([0, 0, s * 0.4], [Math.cos(a) * WR, Math.sin(a) * WR, s], 0.11, PAL.white, 5);
      }
    }
    for (let i = 0; i < NS; i++) {
      const a = (i / NS) * Math.PI * 2;
      wk.rod([Math.cos(a) * WR, Math.sin(a) * WR, -1.6], [Math.cos(a) * WR, Math.sin(a) * WR, 1.6], 0.09, PAL.white, 4);
    }
    wk.cyl(0, 0, 0, 1.5, 1.5, 3.6, PAL.coral, ph ? 12 : 16, 0, Math.PI / 2);
    // rim lights: a ring of bulbs per rim, colours sweeping coral -> magenta -> lagoon -> amber
    const NL = ph ? 72 : 120,
      ring = [PAL.coral, PAL.boug, PAL.jac, PAL.lagoon, PAL.amber];
    for (const s of [-1.75, 1.75]) {
      for (let i = 0; i < NL; i++) {
        const a = (i / NL) * Math.PI * 2,
          t = ((i / NL) * ring.length * 2) % ring.length,
          c0 = ring[t | 0],
          c1 = ring[((t | 0) + 1) % ring.length],
          f = t % 1,
          c = [mx(c0[0], c1[0], f), mx(c0[1], c1[1], f), mx(c0[2], c1[2], f)].map(v => v * 2.4);
        wl.box(Math.cos(a) * (WR + 0.45), Math.sin(a) * (WR + 0.45), s, 0.42, 0.42, 0.42, c, 0, 0, a);
      }
    }
    for (const s of [-1.75, 1.75]) {
      wl.addFn(new THREE.TorusGeometry(WR + 0.45, 0.11, 4, ph ? 96 : 160), wl.T(0, 0, s), (x, y) => {
        const t = (((Math.atan2(y, x) / (Math.PI * 2) + 1) % 1) * ring.length * 2) % ring.length,
          c0 = ring[t | 0],
          c1 = ring[((t | 0) + 1) % ring.length],
          f = t % 1;
        return [mx(c0[0], c1[0], f) * 1.8, mx(c0[1], c1[1], f) * 1.8, mx(c0[2], c1[2], f) * 1.8];
      });
    }
    for (let i = 0; i < NS; i++) {
      const a = (i / NS) * Math.PI * 2;
      for (let j = 1; j < (ph ? 5 : 8); j++) {
        const rr = (WR * j) / (ph ? 5 : 8);
        wl.box(Math.cos(a) * rr, Math.sin(a) * rr, 1.65, 0.16, 0.16, 0.16, [2.6, 2.1, 1.6], 0, 0, a);
      }
    }
    const wm = new MESH(wk.geo(), M.std);
    wm.castShadow = !ph;
    rot.add(wm);
    const wlm = new MESH(wl.geo(), M.glow);
    rot.add(wlm);
    wlm.userData.lkGlow = 1;
    S.glows.push(wlm);
    // cabins stay upright: instanced, repositioned each frame
    const ck = Kit();
    ck.box(0, -1.5, 0, 2.1, 1.9, 2.1, [1, 1, 1]);
    ck.box(0, -0.45, 0, 2.4, 0.2, 2.4, [1, 1, 1]);
    ck.cyl(0, -0.05, 0, 0.08, 0.08, 0.8, [0.5, 0.5, 0.5], 4);
    ck.box(0, -1.3, 1.06, 1.7, 0.9, 0.04, [0.25, 0.3, 0.35]);
    ck.box(0, -1.3, -1.06, 1.7, 0.9, 0.04, [0.25, 0.3, 0.35]);
    const cab = new INST(ck.geo(), M.std, NG);
    cab.castShadow = !ph;
    cab.frustumCulled = false;
    const cc = [PAL.coral, PAL.lagoon, PAL.amber, PAL.jac, PAL.white, PAL.boug];
    for (let i = 0; i < NG; i++) {
      cab.setColorAt(i, new COL(...cc[i % cc.length]));
    }
    cab.instanceColor.needsUpdate = true;
    wg.add(cab);
    put(g, wg);
    wg.updateMatrixWorld(true);
    S.wheel = {
      rot,
      cab,
      NG,
      WR,
      a: 0,
    };
    // colliders: ramp, deck, platform, wheel footings, kiosk
    const RA = g.physics.R;
    {
      const len = Math.hypot(14, Y),
        ang = Math.atan2(Y, 14);
      addCol(
        g,
        RA.ColliderDesc.cuboid(len / 2, 0.1, W)
          .setTranslation((sx0 + rx1) / 2, Y / 2 - 0.1, Z)
          .setRotation({
            x: 0,
            y: 0,
            z: Math.sin(ang / 2),
            w: Math.cos(ang / 2),
          }),
        'ground',
      );
    }
    addCol(g, RA.ColliderDesc.cuboid((PR.px0 - rx1) / 2, 0.15, W).setTranslation((rx1 + PR.px0) / 2, Y - 0.15, Z), 'ground');
    addCol(g, RA.ColliderDesc.cuboid((PR.px1 - PR.px0) / 2, 0.15, PR.pz).setTranslation((PR.px0 + PR.px1) / 2, Y - 0.15, Z), 'ground');
    for (const s of [-1, 1]) {
      addCol(g, RA.ColliderDesc.cuboid((PR.px0 - rx1) / 2, 0.6, 0.04).setTranslation((rx1 + PR.px0) / 2, Y + 0.6, Z + s * W), 'prop');
      addCol(g, RA.ColliderDesc.cuboid((PR.px1 - PR.px0) / 2, 0.6, 0.04).setTranslation((PR.px0 + PR.px1) / 2, Y + 0.6, Z + s * PR.pz), 'prop');
    }
    addCol(g, RA.ColliderDesc.cuboid(0.04, 0.6, PR.pz).setTranslation(PR.px1, Y + 0.6, Z), 'prop');
    for (const s of [-1, 1]) {
      for (const f of [-1, 1]) {
        addCol(
          g,
          RA.ColliderDesc.cuboid(0.8, 0.35 + 1.4, 0.8).setTranslation(
            WX + ax2[0] * s * 2.6 * 1.9 + tg[0] * f * 12,
            Y + 1.4,
            Z + ax2[2] * s * 2.6 * 1.9 + tg[2] * f * 12,
          ),
          'building',
        );
      }
    }
    addCol(g, RA.ColliderDesc.cuboid(2, 1.4, 1.5).setTranslation(PR.px0 + 6, Y + 1.4, Z + PR.pz - 6), 'building');
    for (const s of [-1, 1]) {
      addCol(g, RA.ColliderDesc.cuboid(0.45, 2.8, 0.45).setTranslation(ax, 2.8, Z + s * (W + 0.5)), 'building');
    }
    for (const [x, zz] of [[PR.wx - 9, Z - 12], [PR.wx + 8, Z + 10], [PR.wx, Z]]) g.world.light.extra.push([x, 9, zz, 150, 74, 96, 34, 1, 0, 0]); // glow of the wheel
    // sign
    const tx = signTex('MIRADOR PIER', 512, 96, '#ffe9c9', '#0c4f4c', null);
    S.tex.push(tx);
    const sm2 = new STD({
      map: tx,
      transparent: true,
      alphaTest: 0.35,
      emissive: new COL(1, 0.55, 0.4),
      emissiveMap: tx,
      emissiveIntensity: 0,
      roughness: 0.6,
    });
    g.world.setupMaterial(sm2);
    S.signMats.push(sm2);
    for (const s of [-1, 1]) {
      const p = new MESH(new THREE.PlaneGeometry(W * 2 + 1.6, 1.3), sm2);
      p.position.set(ax + s * 0.37, 6.4, Z);
      p.rotation.y = (s * Math.PI) / 2;
      put(g, p);
    }
    const t2 = signTex('SOL WHEEL', 512, 96, '#fff2dc', '#b8323f', null);
    S.tex.push(t2);
    const sm3 = sm2.clone();
    sm3.map = t2;
    sm3.emissiveMap = t2;
    g.world.setupMaterial(sm3);
    S.signMats.push(sm3);
    {
      const p = new MESH(new THREE.PlaneGeometry(5.6, 1.05), sm3);
      p.position.set(PR.px0 + 6, Y + 3.55, Z + PR.pz - 7.82);
      p.rotation.y = Math.PI;
      put(g, p);
      const q = new MESH(new THREE.PlaneGeometry(5.6, 1.05), sm3);
      q.position.set(PR.px0 + 6, Y + 3.55, Z + PR.pz - 4.18);
      put(g, q);
    }
  }

  /* ---------- landmark 3: the PORT SOLANA crown sign on the tallest downtown tower ---------- */
  function buildCrown(g) {
    const M = mats(g),
      ph = PH(),
      P = g.physics;
    let best = null;
    try {
      P.world.forEachCollider(c => {
        const h = P.handles.get(c.handle);
        if (!h || h.kind !== 'building' || c.shapeType() !== 1) {
          return;
        }
        const t = c.translation(),
          e = c.halfExtents();
        if (t.x > 300 || t.x < -350) {
          return;
        }
        const top = t.y + e.y;
        if (!best || top > best.top) {
          best = {
            x: t.x,
            z: t.z,
            top,
            hx: e.x,
            hz: e.z,
          };
        }
      });
    } catch (e) {}
    if (!best || best.top < 60) {
      return;
    }
    S.crownAt = best;
    const k = Kit(),
      W = Math.min(34, best.hz * 2 + 6),
      H = W * 0.17,
      y0 = best.top + 0.05,
      X = best.x + Math.min(best.hx - 3, 6),
      Z = best.z,
      legs = 5;
    for (let i = 0; i < legs; i++) {
      const zz = Z - W / 2 + 1 + (i * (W - 2)) / (legs - 1);
      k.box(X, y0 + 2.2, zz, 0.5, 4.4, 0.5, PAL.steel);
      k.box(X - 2.2, y0 + 1.6, zz, 0.4, 3.2, 0.4, PAL.steel);
      k.rod([X - 2.2, y0 + 0.1, zz], [X, y0 + 4.2, zz], 0.12, PAL.steel, 4);
    }
    k.box(X, y0 + 4.4, Z, 0.4, 0.4, W, PAL.steel);
    k.box(X, y0 + 4.4 + H + 0.4, Z, 0.3, 0.3, W, PAL.steel);
    k.box(X - 0.25, y0 + 4.4 + H / 2 + 0.2, Z, 0.2, H, W, [0.09, 0.1, 0.11]);
    const mesh = put(g, new MESH(k.geo(), M.std), !ph);
    mesh.name = 'hwCrown';
    const tx = signTex('PORT SOLANA', 1024, 176, '#ff7a5c', '#fff3e2', null);
    S.tex.push(tx);
    const mt = new STD({
      map: tx,
      transparent: true,
      alphaTest: 0.3,
      emissive: new COL(1, 0.45, 0.38),
      emissiveMap: tx,
      emissiveIntensity: 0,
      roughness: 0.5,
      side: 0,
    });
    g.world.setupMaterial(mt);
    S.signMats.push(mt);
    S.crownMat = mt;
    for (const s of [1, -1]) {
      const p = new MESH(new THREE.PlaneGeometry(W, H + 0.3), mt);
      p.position.set(X + s * 0.2, y0 + 4.6 + H / 2, Z);
      p.rotation.y = (s * Math.PI) / 2;
      put(g, p);
    }
    const red = new MESH(new THREE.SphereGeometry(0.45, 8, 6), M.glow.clone());
    red.material.vertexColors = false;
    red.material.color.setRGB(4, 0.2, 0.15);
    red.position.set(X, y0 + 5.4 + H, Z);
    put(g, red);
    S.red = red;
  }

  /* ---------- street colour: string lights and bougainvillea ---------- */
  function catenary(out, a, b, sag, step) {
    const L2 = Math.hypot(b[0] - a[0], b[2] - a[2]),
      n = Math.max(2, Math.round(L2 / step));
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      out.push([mx(a[0], b[0], t), mx(a[1], b[1], t) - sag * 4 * t * (1 - t), mx(a[2], b[2], t)]);
    }
  }
  function buildStrings(g) {
    const ph = PH(),
      W = g.world,
      spans = [],
      bulbStep = ph ? 1.25 : 0.85;
    // 1) the promenade: zig-zag between neighbouring palms
    const pr = W.city.promenade || {
        x0: 406.8,
        x1: 430,
      },
      palms = W.P.palms.filter(p => p.x > pr.x0 - 1 && p.x < pr.x1 + 1).sort((a, b) => a.z - b.z);
    for (let i = 0; i < palms.length; i++) {
      const a = palms[i];
      for (let j = i + 1; j < Math.min(palms.length, i + 6); j++) {
        const b = palms[j],
          d = Math.hypot(a.x - b.x, a.z - b.z);
        if (d > 7 && d < 19 && Math.abs(a.x - b.x) > 4) {
          if (!ph || spans.length % 2 === 0) {
            const at = p => (p.at ? p.at(4.6 - p.y) : [p.x, 4.6, p.z]); // on the leaning trunks
            spans.push([at(a), at(b), 0.55]);
          }
          break;
        }
      }
    }
    // 2) across the streets of Barrio Sol and Solana Drive: strung between facing building fronts at about 6.5 m
    const bx = [];
    try {
      const P = g.physics;
      P.world.forEachCollider(c => {
        const h = P.handles.get(c.handle);
        if (!h || h.kind !== 'building' || c.shapeType() !== 1) {
          return;
        }
        const t = c.translation(),
          e = c.halfExtents();
        if (t.y + e.y < 7.5 || t.x > 405) {
          return;
        }
        bx.push([t.x - e.x, t.x + e.x, t.z - e.z, t.z + e.z]);
      });
    } catch (e) {}
    const face = (ax, pos, u, side, outer) => {
      let best = null;
      for (const q of bx) {
        if (ax === 'z') {
          if (u < q[2] + 1 || u > q[3] - 1) {
            continue;
          }
          const f = side < 0 ? q[1] : q[0],
            d = (pos - f) * -side;
          if (d > outer - 1.5 && d < outer + 5 && (!best || d < best.d)) {
            best = {
              d,
              f,
            };
          }
        } else {
          if (u < q[0] + 1 || u > q[1] - 1) {
            continue;
          }
          const f = side < 0 ? q[3] : q[2],
            d = (pos - f) * -side;
          if (d > outer - 1.5 && d < outer + 5 && (!best || d < best.d)) {
            best = {
              d,
              f,
            };
          }
        }
      }
      return best;
    };
    let ns = 0;
    const SP = ph ? 24 : 16;
    for (const rd of W.city.roads || []) {
      if (rd.type === 'avenue' || rd.isle) {
        continue;
      }
      for (let u = rd.a0 + 12; u < rd.a1 - 12; u += SP) {
        const X = rd.axis === 'z' ? rd.pos : u,
          Zz = rd.axis === 'z' ? u : rd.pos,
          dk = districtOf(X, Zz);
        if (dk !== 'havana' && dk !== 'deco') {
          continue;
        }
        const a = face(rd.axis, rd.pos, u, -1, rd.outer),
          b = face(rd.axis, rd.pos, u, 1, rd.outer);
        if (!a || !b) {
          continue;
        }
        const y = 6.3 + (((u * 13) | 0) % 3) * 0.25;
        spans.push(
          rd.axis === 'z'
            ? [[a.f + 0.06, y, u], [b.f - 0.06, y, u + (ns & 1 ? 3 : -3)], 1]
            : [[u, y, a.f + 0.06], [u + (ns & 1 ? 3 : -3), y, b.f - 0.06], 1],
        );
        ns++;
      }
    }
    S.nSpans = ns;
    for (const [a, b, sag] of spans) { // each string lights the ground below it a little
      const L2 = Math.hypot(b[0] - a[0], b[2] - a[2]), n = Math.max(1, Math.round(L2 / 5));
      for (let i = 0; i < n; i++) { const t = (i + 0.5) / n; W.light.extra.push([mx(a[0], b[0], t), mx(a[1], b[1], t) - sag * 4 * t * (1 - t), mx(a[2], b[2], t), 7.5, 4.9, 2.3, 15, 1, 0, 0]); }
    }
    const pts = [],
      wires = [];
    for (const [a, b, s] of spans) {
      const o = [];
      catenary(o, a, b, s, bulbStep);
      for (let i = 1; i < o.length - 1; i++) {
        pts.push(o[i]);
      }
      for (let i = 0; i < o.length - 1; i++) {
        wires.push(o[i], o[i + 1]);
      }
    }
    S.nBulbs = pts.length;
    if (!pts.length) {
      return;
    }
    // chunk by 160 m cells so each chunk culls on its own
    const CH = new Map();
    pts.forEach((p, i) => {
      const key = Math.floor(p[0] / 160) + ',' + Math.floor(p[2] / 160);
      if (!CH.has(key)) {
        CH.set(key, []);
      }
      CH.get(key).push(p);
    });
    const bg = new THREE.SphereGeometry(0.09, 4, 2),
      M = mats(g),
      warm = [
        [2.6, 1.75, 0.85],
        [2.4, 1.3, 0.7],
        [2.8, 2.1, 1.2],
        [2.3, 1.5, 0.8],
        [2.2, 1.6, 0.95],
      ],
      m = new M4(),
      c = new COL();
    for (const [key, arr] of CH) {
      const im = new INST(bg, M.glowI, arr.length);
      arr.forEach((p, i) => {
        m.makeTranslation(p[0], p[1] - 0.08, p[2]);
        im.setMatrixAt(i, m);
        const w = warm[(Math.abs(p[0] * 3.1 + p[2] * 1.7) | 0) % warm.length];
        im.setColorAt(i, c.setRGB(...w));
      });
      im.instanceMatrix.needsUpdate = true;
      im.instanceColor.needsUpdate = true;
      if (im.computeBoundingSphere) {
        im.computeBoundingSphere();
      }
      im.userData.lkGlow = 1;
      put(g, im);
      S.glows.push(im);
      S.chunks.push(im);
    }
    // wires: one line-segment mesh
    const wp = new Float32Array(wires.length * 3);
    wires.forEach((p, i) => {
      wp[i * 3] = p[0];
      wp[i * 3 + 1] = p[1];
      wp[i * 3 + 2] = p[2];
    });
    const wg = new GEO();
    wg.setAttribute('position', new F32(wp, 3));
    wg.computeBoundingSphere();
    const wm = new THREE.LineBasicMaterial({ color: new COL(0.03, 0.03, 0.035), transparent: true });
    // a line is one pixel wide however far away it is: further off it gets fainter instead of thinner
    wm.onBeforeCompile = sh => { sh.fragmentShader = sh.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.a *= min(1.0, gl_FragCoord.w * 14.0);'); };
    wm.customProgramCacheKey = () => 'wire';
    const wl = new THREE.LineSegments(wg, wm);
    put(g, wl);
  }
  function buildBoug(g) {
    const ph = PH(),
      P = g.physics,
      r = rng(31337),
      boxes = [];
    try {
      P.world.forEachCollider(c => {
        const h = P.handles.get(c.handle);
        if (!h || h.kind !== 'building' || c.shapeType() !== 1) {
          return;
        }
        const t = c.translation(),
          e = c.halfExtents();
        const top = t.y + e.y;
        if (t.x > 405 || t.x < -800 || top < 5.5 || top > 16 || e.x < 2.5 || e.z < 2.5) {
          return;
        }
        const d = districtOf(t.x, t.z);
        if (d !== 'havana' && d !== 'deco' && d !== 'residential') {
          return;
        }
        boxes.push([t.x, t.z, e.x, e.z, top, d]);
      });
    } catch (e) {}
    const blobs = [],
      keep = ph ? 0.2 : 0.4;
    for (const [x, zc, hx, hz, top, d] of boxes) {
      if (r() > keep * (d === 'havana' ? 1.25 : d === 'deco' ? 1 : 0.75)) {
        continue;
      }
      const corners = [
        [1, 1],
        [1, -1],
        [-1, 1],
        [-1, -1],
      ];
      const nc = 1 + (r() < 0.45 ? 1 : 0);
      for (let q = 0; q < nc; q++) {
        const [sx, sz] = corners[(r() * 4) | 0],
          cx = x + sx * (hx + 0.18),
          cz = zc + sz * (hz + 0.18);
        // a climbing stem up the corner, a spill along the parapet both ways
        const hgt = top - 0.3,
          y0 = mx(1.2, 3.2, r());
        for (let y = y0; y < hgt; y += ph ? 1.1 : 0.75) {
          blobs.push([cx + (r() - 0.5) * 0.3, y, cz + (r() - 0.5) * 0.3, 0.32 + r() * 0.22, r() < 0.25 ? 1 : 0]);
        }
        for (const ax of [0, 1]) {
          const len = (ax ? hz : hx) * mx(0.25, 0.7, r()),
            n = Math.round(len / (ph ? 1 : 0.7));
          for (let i = 0; i < n; i++) {
            const u = (i / (n || 1)) * len,
              dr = mx(1.6, 0.3, u / len) * r();
            const px = ax ? cx : cx - sx * u,
              pz = ax ? cz - sz * u : cz;
            for (let k2 = 0; k2 < (ph ? 1 : 2); k2++) {
              blobs.push([px + (ax ? sx * 0.12 : 0), hgt - dr * (k2 + 1) * 0.9, pz + (ax ? 0 : sz * 0.12), 0.36 + r() * 0.3, r() < 0.2 ? 1 : 0]);
            }
          }
        }
      }
    }
    S.nBoug = blobs.length;
    if (!blobs.length) {
      return;
    }
    const geo = new THREE.SphereGeometry(1, 5, 3),
      M = mats(g),
      m = new M4(),
      q = new QT(),
      e = new V3(),
      s = new V3(),
      c = new COL(),
      FL = [PAL.boug, [0.78, 0.12, 0.42], [0.9, 0.3, 0.62], PAL.jac, [0.95, 0.45, 0.6]],
      LF = [
        [0.12, 0.3, 0.08],
        [0.09, 0.24, 0.07],
      ],
      CH = new Map();
    for (const b of blobs) {
      const key = Math.floor(b[0] / 180) + ',' + Math.floor(b[2] / 180);
      if (!CH.has(key)) {
        CH.set(key, []);
      }
      CH.get(key).push(b);
    }
    const fm = new STD({
      vertexColors: false,
      roughness: 0.85,
      metalness: 0,
    });
    g.world.setupMaterial(fm);
    S.mats.push(fm);
    for (const [key, arr] of CH) {
      const im = new INST(geo, fm, arr.length);
      arr.forEach((b, i) => {
        m.compose(e.set(b[0], b[1], b[2]), q.setFromEuler(new THREE.Euler(r() * 3, r() * 3, 0)), s.set(b[3], b[3] * 0.75, b[3] * 0.9));
        im.setMatrixAt(i, m);
        const f = b[4] ? LF[(r() * 2) | 0] : FL[(r() * FL.length) | 0],
          v = 0.85 + r() * 0.3;
        im.setColorAt(i, c.setRGB(f[0] * v, f[1] * v, f[2] * v));
      });
      im.instanceMatrix.needsUpdate = true;
      im.instanceColor.needsUpdate = true;
      if (im.computeBoundingSphere) {
        im.computeBoundingSphere();
      }
      im.castShadow = false;
      im.receiveShadow = !ph;
      g.engine.scene.add(im);
      S.objs.push(im);
      S.chunks.push(im);
    }
  }

  /* ---------- boot + per-frame ---------- */
  S.glows = [];
  S.tex = [];
  S.signMats = [];
  function build(g) {
    if (S.built) {
      return;
    }
    S.built = true;
    const t = performance.now();
    for (const [n, f] of [
      ['lighthouse', buildLighthouse],
      ['pier', buildPier],
      ['crown', buildCrown],
      ['strings', buildStrings],
      ['boug', buildBoug],
    ]) {
      try {
        f(g);
      } catch (e) {
        (S.errs || (S.errs = [])).push(n + ': ' + ((e && e.message) || e));
      }
    }
    S.buildMs = Math.round(performance.now() - t);
  }
  function tick(g, dt) {
    if (!S.built) {
      return;
    }
    const sky = g.sky,
      nt = S.night,
      neon = S.neon,
      T = (g.world && g.world.uniforms.uTime.value) || 0;
    // glow materials: bulbs and lamps light up from dusk; day they read as unlit white glass
    if (MS) {
      const k = sm(0.05, 0.6, neon);
      MS.glow.color.setScalar(mx(0.28, 1, k));
      MS.glowI.color.setScalar(mx(0.28, 1, k));
      MS.glass.emissiveIntensity = 1.7 * k;
      MS.beam.opacity = 0.035 * sm(0.25, 0.85, nt);
    }
    for (const m of S.signMats) {
      m.emissiveIntensity =
        mx(0, 2.4, sm(0.1, 0.7, neon)) * (m === S.crownMat ? (Math.sin(T * 7.3) > 0.985 && Math.sin(T * 0.37) > 0.6 ? 0.35 : 1) : 1);
    }
    if (S.beam) {
      S.beam.rotation.y = (T * 0.52) % (Math.PI * 2);
      S.beam.visible = !!MS && MS.beam.opacity > 0.001;
    }
    if (S.red) {
      S.red.visible = T % 1.6 < 0.25;
    }
    const w = S.wheel;
    if (w) {
      w.a = (w.a + dt * ((Math.PI * 2) / 240)) % (Math.PI * 2);
      w.rot.rotation.z = w.a;
      const m = S.m4 || (S.m4 = new M4());
      for (let i = 0; i < w.NG; i++) {
        const a = w.a + (i / w.NG) * Math.PI * 2;
        m.makeTranslation(Math.cos(a) * (w.WR + 0.1), Math.sin(a) * (w.WR + 0.1), 0);
        w.cab.setMatrixAt(i, m);
      }
      w.cab.instanceMatrix.needsUpdate = true;
    }
    // distance-cull the small street-colour chunks twice a second
    if ((S.tickT -= dt) <= 0) {
      S.tickT = 0.5;
      const p = g.engine.camera.position,
        far = PH() ? 260 : 420;
      for (const im of S.chunks) {
        const b = im.boundingSphere;
        if (b) {
          im.visible = Math.hypot(b.center.x - p.x, b.center.z - p.z) - b.radius < far;
        }
      }
    }
  }
  HWX.boot.push(g => build(g));
  HWX.tick.push((g, dt) => {
    try {
      tick(g, dt);
    } catch (e) {
      S.terr = String(e);
    }
  });
})();
