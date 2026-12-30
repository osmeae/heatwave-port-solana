import * as THREE from 'three';
import { HWX } from '../core/hooks.js';
import { MAP } from '../world/citygen.js';
import { beachHeight } from '../world/citymesh.js';
import { Character } from '../entities/characters.js';
import { BEACH, Ped, Peds } from '../game/peds.js';
import { damp, angDamp, clamp } from '../core/utils.js';
import { crowdSets } from '../core/crowdmesh.js';
import { LOOKS } from '../entities/looks-data.js';
import { makeLook, lookColors } from '../entities/peoplelook.js';
import { makeSwap } from './crowd-swap.js';
import { pace } from '../game/gaits.js';

/*HWX:life*/
(() => {
  /* ===== HWX crowd: people placed around the player, groups, everyday actions, and a cheap far crowd ===== */
  const C = (HWX.crowd = {
    on: 0,
    ag: [],
    close: [], // the cheap ones within 40 m, in the picture
    vr: [],
    st: {
      promo: 0,
      demo: 0,
      bake: 0,
      bakeMs: 0,
      err: 0,
    },
    count: null,
    cd: new THREE.Vector3(0, 0, 1), // where the camera looks
    cone: 0.5,
    zoom: 1,
    T: 0,
    vx: 0,
    vz: 0,
  });
  C.tc = new Map();
  for (const n in LOOKS) if (LOOKS[n].f && !/^Police/.test(n)) C.tc.set(n, Float32Array.from(LOOKS[n].f)); // average colours of every model
  const lin = a => a.map(c => c.map(x => Math.pow(x, 2.2))),
    linF = a =>
      lin(a).map(c => {
        const l = c[0] * 0.2126 + c[1] * 0.7152 + c[2] * 0.0722;
        return c.map(x => l + (x - l) * 0.78);
      });
  const P_SKIN = lin([
    [0.98, 0.84, 0.72],
    [0.93, 0.75, 0.6],
    [0.85, 0.65, 0.5],
    [0.72, 0.52, 0.38],
    [0.56, 0.38, 0.27],
    [0.42, 0.28, 0.2],
    [0.3, 0.2, 0.15],
  ]);
  const P_HAIR = lin([
    [0.07, 0.06, 0.05],
    [0.15, 0.1, 0.07],
    [0.27, 0.17, 0.1],
    [0.44, 0.29, 0.16],
    [0.74, 0.6, 0.38],
    [0.56, 0.54, 0.5],
    [0.36, 0.15, 0.08],
  ]);
  const P_TOP = linF([
    [0.93, 0.93, 0.91],
    [0.84, 0.84, 0.82],
    [0.13, 0.15, 0.22],
    [0.08, 0.08, 0.09],
    [0.68, 0.13, 0.13],
    [0.9, 0.46, 0.38],
    [0.16, 0.45, 0.5],
    [0.92, 0.78, 0.32],
    [0.56, 0.7, 0.88],
    [0.36, 0.4, 0.26],
    [0.9, 0.62, 0.72],
    [0.78, 0.7, 0.58],
    [0.3, 0.3, 0.34],
    [0.2, 0.3, 0.6],
    [0.95, 0.94, 0.82],
    [0.5, 0.22, 0.4],
    [0.98, 0.55, 0.2],
    [0.4, 0.6, 0.4],
  ]);
  const P_BOT = linF([
    [0.22, 0.3, 0.47],
    [0.13, 0.17, 0.3],
    [0.08, 0.08, 0.09],
    [0.6, 0.52, 0.38],
    [0.4, 0.4, 0.42],
    [0.86, 0.86, 0.83],
    [0.74, 0.67, 0.55],
    [0.26, 0.23, 0.2],
    [0.3, 0.36, 0.5],
  ]);
  const P_SWIM = linF([
    [0.88, 0.25, 0.25],
    [0.2, 0.48, 0.85],
    [0.95, 0.75, 0.2],
    [0.15, 0.68, 0.6],
    [0.95, 0.95, 0.95],
    [0.1, 0.1, 0.12],
    [0.9, 0.45, 0.65],
    [0.98, 0.55, 0.2],
  ]);
  const P_SHOE = lin([
    [0.92, 0.92, 0.92],
    [0.08, 0.08, 0.08],
    [0.34, 0.22, 0.12],
    [0.5, 0.5, 0.52],
    [0.2, 0.2, 0.24],
  ]);
  const COMM = {
    downtown: 1,
    midtown: 1,
    havana: 1,
    deco: 1,
    collins: 1,
  };
  const rnd = Math.random,
    pick = a => a[Math.floor(rnd() * a.length)];
  const TV = new THREE.Vector3(),
    TV2 = new THREE.Vector3(),
    TQ = new THREE.Quaternion();
  /* density by place and hour (0..24) */
  function dW(d, h) {
    const n = h < 5 || h >= 23,
      e = h >= 19 && h < 23,
      m = h >= 5 && h < 9;
    switch (d) {
      case 'downtown':
        return n ? 0.25 : m ? 0.75 : e ? 0.65 : 1.35;
      case 'midtown':
        return n ? 0.3 : m ? 0.8 : e ? 0.85 : 1.2;
      case 'havana':
        return n ? 0.45 : m ? 0.7 : e ? 1.35 : 1.05;
      case 'collins':
        return n ? 0.6 : m ? 0.6 : e ? 1.3 : 1;
      case 'deco':
        return n ? 0.9 : m ? 0.7 : e ? 1.6 : 1.2;
      case 'residential':
        return n ? 0.12 : m ? 0.85 : e ? 0.7 : 0.5;
      case 'park':
        return n ? 0.05 : m ? 1 : e ? 0.5 : 1.05;
      case 'beach':
        return n || h < 7 ? 0.08 : h < 9 ? 0.55 : h < 18 ? 1.7 : e ? 0.35 : 0.9;
      case 'prom':
        return n ? 0.5 : m ? 0.85 : e ? 1.4 : 1.25;
      case 'fair':
        return h < 9 || h >= 24 ? 0.05 : h < 12 ? 1.6 : h < 18 ? 3.2 : 4.2; // (a funfair with seven visitors looked closed)
      case 'track':
        return h < 8 || h >= 23 ? 0.05 : 2;
      case 'air':
        return n ? 0.35 : 1.5;
      case 'marina':
        return n ? 0.2 : h < 9 ? 0.5 : 1;
    }
    return 0.8;
  }
  function hourScale(h) {
    return h < 4.5 ? 0.55 : h < 6.5 ? 0.7 : h < 22 ? 1 : 0.8;
  }
  function cfg(g) {
    const q = g.engine.q,
      dd = Math.round(q.drawDist * 20);
    // (the tuner turns these three while playing; before, only a new quality in the menu was noticed)
    if (C.q === q && C.qp === q.peds && C.qd === dd && C.qc === q.cascades) {
      return;
    }
    C.q = q;
    C.qp = q.peds;
    C.qd = dd;
    C.qc = q.cascades;
    const ph = !!q.hwPh;
    C.ph = ph;
    C.nCap = ph ? 18 : Math.round(q.peds * 1.25); // most full persons at a time
    C.fCap = ph ? 140 : q.peds >= 60 ? 900 : q.peds >= 48 ? 700 : q.peds >= 36 ? 480 : 260; // most cheap ones
    C.lodD = ph ? 1e9 : 105;
    C.rFar = ph ? 150 : q.drawDist >= 1 ? 250 : q.drawDist >= 0.9 ? 230 : q.drawDist >= 0.75 ? 200 : 170;
    // from here on people are full persons, as long as there is room. (A full one costs a draw call and a pose; farther away nobody can tell them apart: 50 pixels high on a fine screen)
    C.dIn = ph ? 32 : q.peds >= 60 ? 52 : q.peds >= 48 ? 46 : q.peds >= 36 ? 40 : 34;
    C.rSp = ph ? 60 : 78;
    C.rmD = C.dIn + 14; // and here they are cheap again
    C.shD = ph ? 14 : q.cascades >= 4 ? 45 : q.cascades >= 3 ? 34 : 24;
  }
  /* ---------- sites: where people can be ---------- */
  function corner(b, o, ci) {
    return ci === 0 ? [b.x0 + o, b.z0 + o] : ci === 1 ? [b.x1 - o, b.z0 + o] : ci === 2 ? [b.x1 - o, b.z1 - o] : [b.x0 + o, b.z1 - o];
  }
  function sites(g, px, pz, R) {
    const h = g.sky ? g.sky.hour : 12,
      S = [];
    let tw = 0;
    const add = s => {
      if (s.w > 0) {
        S.push(s);
        tw += s.w;
      }
    };
    for (const b of g.city.blocks) {
      const dx = Math.max(b.x0 - px, 0, px - b.x1),
        dz = Math.max(b.z0 - pz, 0, pz - b.z1);
      if (dx * dx + dz * dz > R * R) {
        continue;
      }
      add({
        t: 0,
        b,
        w: dW(b.district, h) * (b.x1 - b.x0 + (b.z1 - b.z0)) * (b.district === 'park' ? 0.6 : 1),
      });
    }
    const pr = g.city.promenade;
    if (pr && Math.abs(px - (pr.x0 + pr.x1) / 2) < R) {
      const c = Math.sqrt(Math.max(0, R * R - (px - pr.x0) ** 2));
      add({
        t: 1,
        x0: pr.x0 + 1.3,
        x1: pr.x1 - 1.3,
        z0: Math.max(MAP.z0 + 20, pz - c),
        z1: Math.min(MAP.z1 - 20, pz + c),
        beach: 0,
        w: dW('prom', h) * 2 * c * 0.9,
      });
    }
    const bx = (MAP.beachX0 + MAP.shoreX) / 2;
    if (Math.abs(px - bx) < R + 60) {
      const c = Math.sqrt(Math.max(0, R * R - Math.max(0, Math.abs(px - bx) - 60) ** 2));
      add({
        t: 1,
        x0: MAP.beachX0 + 25,
        x1: MAP.shoreX - 14,
        z0: Math.max(MAP.z0 + 20, pz - c),
        z1: Math.min(MAP.z1 - 20, pz + c),
        beach: 1,
        w: dW('beach', h) * 2 * c * 2.4,
      });
    }
    const A = HWX.airport;
    if (A && A.terminal) {
      const T = A.terminal,
        x = T.x1 + 5;
      if (Math.hypot(px - x, pz - (T.z0 + T.z1) / 2) < R + 40) {
        for (const ox of [0, 3.2]) {
          add({
            t: 2,
            ax: x + ox,
            az: T.z0 - 2,
            bx: x + ox,
            bz: T.z1 + 2,
            y: A.land ? A.land.y + 0.02 : 0.12,
            w: dW('air', h) * 40,
          });
        }
        add({
          t: 2,
          ax: T.x0 - 4,
          az: T.z0 + 2,
          bx: T.x0 - 4,
          bz: T.z1 - 2,
          y: A.land ? A.land.y + 0.02 : 0.12,
          w: dW('air', h) * 14,
        });
      }
    }
    // Isla Brava: terminal, grandstand, funfair (features/west/index.js)
    for (const w of (HWX.west && HWX.west.walks) || []) {
      const mx = (w[0] + w[2]) / 2,
        mz = (w[1] + w[3]) / 2,
        l = Math.hypot(w[2] - w[0], w[3] - w[1]) / 2;
      if (Math.hypot(px - mx, pz - mz) < R + l) add({ t: 2, ax: w[0], az: w[1], bx: w[2], bz: w[3], y: w[4], w: dW(w[6], h) * w[5] });
    }
    const M = HWX.boat && HWX.boat.marina;
    if (M && Math.hypot(px - M.x, pz - M.z) < R + 30) {
      add({
        t: 2,
        ax: 546,
        az: M.z,
        bx: 600,
        bz: M.z,
        y: (M.deckY || 0.3) + 0.02,
        w: dW('marina', h) * 30,
      });
    }
    S.tw = tw;
    return S;
  }
  function pickSite(S) {
    let r = rnd() * S.tw;
    for (const s of S) {
      if ((r -= s.w) <= 0) {
        return s;
      }
    }
    return S[S.length - 1];
  }
  /* a spot on a site: {x,z,y,k,b,o,ci,dir,lx,ldir,beach,ax,az,bx,bz,d} */
  function spotOn(s, px, pz, dmin, dmax) {
    if (s.t === 0) {
      const b = s.b,
        o = 1.95 + rnd() * 0.7,
        ci = Math.floor(rnd() * 4),
        dir = rnd() < 0.5 ? 1 : -1,
        a = corner(b, o, ci),
        c = corner(b, o, (ci + dir + 4) % 4),
        f = rnd();
      return {
        k: 0,
        x: a[0] + (c[0] - a[0]) * f,
        z: a[1] + (c[1] - a[1]) * f,
        y: 0.15,
        b,
        o,
        ci: (ci + dir + 4) % 4,
        dir,
        d: b.district,
      };
    }
    if (s.t === 1) {
      const x = s.x0 + rnd() * (s.x1 - s.x0);
      let z;
      for (let i = 0; i < 4; i++) {
        z = s.z0 + rnd() * (s.z1 - s.z0);
        const d = Math.hypot(x - px, z - pz);
        if (d >= dmin && d <= dmax) {
          break;
        }
      }
      return {
        k: 1,
        x,
        z,
        y: s.beach ? beachHeight(x, z) : 0.15,
        lx: x,
        ldir: rnd() < 0.5 ? 1 : -1,
        beach: s.beach,
        d: s.beach ? 'beach' : 'deco',
      };
    }
    const f = rnd();
    return {
      k: 2,
      x: s.ax + (s.bx - s.ax) * f,
      z: s.az + (s.bz - s.az) * f,
      y: s.y,
      ax: s.ax,
      az: s.az,
      bx: s.bx,
      bz: s.bz,
      sd: rnd() < 0.5 ? 1 : -1,
      d: 'air',
    };
  }
  /* ---------- bake: far-crowd meshes from the real character models ---------- */
  function regionOf(name) {
    return /Hand|Finger/.test(name)
      ? 0
      : /Forearm/.test(name)
        ? 3
        : /Head|Neck/.test(name)
          ? 0
          : /Foot|Toe/.test(name)
            ? 5
            : /Pelvis|Thigh|Calf/.test(name)
              ? 4
              : 2;
  }
  function bake(g, T, cell, kw, kr) {
    const t0 = performance.now(),
      c = new Character(g.lib, T);
    try {
      c.root.position.set(0, 0, 0);
      c.root.rotation.set(0, 0, 0);
      c.root.updateMatrixWorld(true);
      const ms = c.meshes.filter(m => m.isSkinnedMesh && m.geometry.attributes.position && m.geometry.index);
      if (!ms.length) {
        return null;
      }
      const mname = m => ((Array.isArray(m.material) ? m.material[0] : m.material).name || ``).toLowerCase(),
        hasH = ms.some(m => mname(m).includes('head'));
      /* poses: the walk and run cycles, standing, on the phone */
      const f = c.sex === 'f', W = c.clips.walk, Rn = c.clips.run, I0 = c.clips.idle, ph = g.lib.clip(f ? 'f_cell_phone_talk_01' : 'm_cell_phone_talk_02'), poses = [];
      for (let i = 0; i < kw; i++) poses.push([W, W.at(i / kw)]);
      for (let i = 0; i < kr; i++) poses.push([Rn, Rn.at(i / kr)]);
      poses.push([I0, 0], ph ? [ph, ph.duration * 0.35] : [I0, 0]);
      const setP = (A, tm) => c.poseClip(A, tm);
      setP(I0, 0);
      const v = TV,
        keys = new Map(),
        reps = [],
        creg = [],
        vcl = [];
      for (let mi = 0; mi < ms.length; mi++) {
        const m = ms[mi],
          G = m.geometry,
          P = G.attributes.position,
          SI = G.attributes.skinIndex,
          SW = G.attributes.skinWeight,
          bones = m.skeleton.bones,
          n = P.count;
        const mn = mname(m),
          isO = mn.includes('opacity'),
          isH = mn.includes('head');
        const W = new Float32Array(n * 3),
          R0 = new Int8Array(n),
          BI = new Int16Array(n);
        let y0 = 1e9,
          y1 = -1e9,
          z0 = 1e9,
          z1 = -1e9;
        for (let i = 0; i < n; i++) {
          v.fromBufferAttribute(P, i);
          m.applyBoneTransform(i, v);
          v.applyMatrix4(m.matrixWorld);
          W[i * 3] = v.x;
          W[i * 3 + 1] = v.y;
          W[i * 3 + 2] = v.z;
          let bw = -1,
            bi = 0;
          for (let k = 0; k < 4; k++) {
            const w = SW.getComponent(i, k);
            if (w > bw) {
              bw = w;
              bi = SI.getComponent(i, k);
            }
          }
          BI[i] = bi;
          const bn = bones[bi] ? bones[bi].name : ``;
          let r = isO ? 1 : regionOf(bn);
          if (!isO && (isH || (!hasH && /Head/.test(bn)))) {
            r = -1;
          }
          R0[i] = r;
          if (r === -1) {
            y0 = Math.min(y0, v.y);
            y1 = Math.max(y1, v.y);
            z0 = Math.min(z0, v.z);
            z1 = Math.max(z1, v.z);
          }
        }
        const hy = y1 - y0,
          hz = z1 - z0;
        for (let i = 0; i < n; i++) {
          if (R0[i] === -1) {
            const y = W[i * 3 + 1],
              z = W[i * 3 + 2];
            R0[i] = y > y1 - 0.075 || (z < z0 + hz * 0.33 && y > y0 + hy * 0.35) ? 1 : 0;
          }
        }
        const cl = new Int32Array(n);
        for (let i = 0; i < n; i++) {
          const k =
            R0[i] + ',' + BI[i] + ',' + Math.round(W[i * 3] / cell) + ',' + Math.round(W[i * 3 + 1] / cell) + ',' + Math.round(W[i * 3 + 2] / cell);
          let id = keys.get(k);
          if (id === undefined) {
            id = creg.length;
            keys.set(k, id);
            reps.push(mi, i);
            creg.push(R0[i]);
          }
          cl[i] = id;
        }
        vcl.push(cl);
      }
      const NC = creg.length,
        tris = [],
        seen = new Set();
      for (let mi = 0; mi < ms.length; mi++) {
        const I = ms[mi].geometry.index.array,
          cl = vcl[mi];
        for (let t = 0; t < I.length; t += 3) {
          const a = cl[I[t]],
            b = cl[I[t + 1]],
            d = cl[I[t + 2]];
          if (a === b || b === d || a === d) {
            continue;
          }
          const s =
            a < b
              ? a < d
                ? b < d
                  ? a + ',' + b + ',' + d
                  : a + ',' + d + ',' + b
                : d + ',' + a + ',' + b
              : b < d
                ? a < d
                  ? b + ',' + a + ',' + d
                  : b + ',' + d + ',' + a
                : d + ',' + b + ',' + a;
          if (seen.has(s)) {
            continue;
          }
          seen.add(s);
          const ra = creg[a],
            rb = creg[b],
            rc = creg[d];
          tris.push(a, b, d, rb === rc && rb !== ra ? rb : ra);
        }
      }
      const NT = tris.length / 4;
      C.st.lastNT = NT;
      C.st.lastNC = creg.length;
      if (NT < 80 || NT > 9000) {
        return null;
      }
      const K = poses.length,
        PP = [],
        NN = [];
      for (const [A, tm] of poses) {
        setP(A, tm);
        const p = new Float32Array(NC * 3),
          nr = new Float32Array(NC * 3);
        for (let id = 0; id < NC; id++) {
          const m = ms[reps[id * 2]],
            i = reps[id * 2 + 1];
          v.fromBufferAttribute(m.geometry.attributes.position, i);
          m.applyBoneTransform(i, v);
          v.applyMatrix4(m.matrixWorld);
          p[id * 3] = v.x;
          p[id * 3 + 1] = v.y;
          p[id * 3 + 2] = v.z;
        }
        for (let t = 0; t < tris.length; t += 4) {
          const a = tris[t] * 3,
            b = tris[t + 1] * 3,
            d = tris[t + 2] * 3,
            ux = p[b] - p[a],
            uy = p[b + 1] - p[a + 1],
            uz = p[b + 2] - p[a + 2],
            wx = p[d] - p[a],
            wy = p[d + 1] - p[a + 1],
            wz = p[d + 2] - p[a + 2],
            nx = uy * wz - uz * wy,
            ny = uz * wx - ux * wz,
            nz = ux * wy - uy * wx;
          for (const q of [a, b, d]) {
            nr[q] += nx;
            nr[q + 1] += ny;
            nr[q + 2] += nz;
          }
        }
        for (let id = 0; id < NC; id++) {
          const q = id * 3,
            l = Math.hypot(nr[q], nr[q + 1], nr[q + 2]) || 1;
          nr[q] /= l;
          nr[q + 1] /= l;
          nr[q + 2] /= l;
        }
        PP.push(p);
        NN.push(nr);
      }
      /* split by region */
      const regs = [];
      for (let r = 0; r < 6; r++) {
        const map = new Map(),
          vl = [],
          ix = [];
        for (let t = 0; t < tris.length; t += 4) {
          if (tris[t + 3] !== r) {
            continue;
          }
          for (let k = 0; k < 3; k++) {
            const id = tris[t + k];
            let j = map.get(id);
            if (j === undefined) {
              j = vl.length;
              map.set(id, j);
              vl.push(id);
            }
            ix.push(j);
          }
        }
        if (!ix.length) {
          regs.push(null);
          continue;
        }
        const nv = vl.length,
          mp = [],
          mn = [];
        for (let k = 0; k < K; k++) {
          const a = new Float32Array(nv * 3),
            b = new Float32Array(nv * 3),
            p = PP[k],
            nr = NN[k];
          for (let j = 0; j < nv; j++) {
            const q = vl[j] * 3;
            a[j * 3] = p[q];
            a[j * 3 + 1] = p[q + 1];
            a[j * 3 + 2] = p[q + 2];
            b[j * 3] = nr[q];
            b[j * 3 + 1] = nr[q + 1];
            b[j * 3 + 2] = nr[q + 2];
          }
          mp.push(a);
          mn.push(b);
        }
        regs.push({
          r,
          nv,
          i: nv < 65535 ? new Uint16Array(ix) : new Uint32Array(ix),
          p: mp[kw + kr].slice(),
          n: mn[kw + kr].slice(),
          mp,
          mn,
        });
      }
      C.st.bake++;
      C.st.bakeMs += performance.now() - t0;
      return {
        name: T.name,
        f,
        K,
        kw,
        kr,
        regs,
        nt: NT,
        nc: NC,
        cw: Math.max(0.6, W.speed * W.duration),
        cr: Math.max(1, Rn.speed * Rn.duration),
        sitPel: 0,
      };
    } finally {
      try {
        c.dispose2();
      } catch (e) {}
    }
  }
  function mkVariant(B, B2, cap, world, grp) {
    return {
      B,
      f: B.f,
      sets: crowdSets(B, B2, cap, world, grp),
    };
  }
  // (a generator: every `yield` lets the loading screen breathe)
  function* initFar(g) {
    const K = g.peds,
      ph = C.ph,
      t0 = performance.now();
    const names = ph ? [K.civM[0], K.civF[0]] : [K.civM[0], K.civF[0], K.civM[1] || K.civM[0], K.civF[1] || K.civF[0]];
    const grp = (C.grp = new THREE.Group());
    grp.name = 'hwCrowd';
    grp.matrixAutoUpdate = false;
    const done = new Map(),
      N = ph ? 140 : 900,
      cap = Math.ceil((N / names.length) * 1.7);
    for (const nm of names) {
      if (!nm) {
        continue;
      }
      let B = done.get(nm);
      if (B === undefined) {
        const T = g.lib.templates.get(nm);
        B = T ? [bake(g, T, ph ? 0.055 : 0.045, ph ? 8 : 12, ph ? 6 : 8), ph ? null : bake(g, T, 0.09, 12, 8)] : [null];
        done.set(nm, B);
      }
      if (B[0]) {
        C.vr.push(mkVariant(B[0], B[1], cap, g.lib.world, g.engine.scene));
      }
      yield;
    }
    if (!C.vr.length) {
      return;
    }
    g.engine.scene.add(grp);
    for (let i = 0; i < N; i++) {
      C.ag.push(C.blank(i));
    }
    C.on = 1;
    C.initMs = performance.now() - t0;
  }
  // an empty place. All fields exist from the start (see LATER in game/peds.js)
  C.blank = id => ({
    on: 0, id, k: 0, x: 0, y: 0, z: 0, h: 0, v: 0, vw: 0, v0: 0, mode: 0, m0: 0, ph: 0, sc: 1, st: 0, fl: 0, fx: 0, fz: 0, fw: 0, b: null, o: 0, oGo: 0, wa0: 0, ci: 0, dir: 1, lx: 0, ldir: 1, beach: 0, ax: 0, az: 0, bx: 0, bz: 0, sd: 1, dist: '', gen: 0, vi: 0,
    lead: null, lg: 0, led: 0, side: 0, back: 0, tuck: 0, pq: 0, chat: 0, cr: null, crGo: 0, cw: 0, wt: 0, hot: 0, no: 0, jump: 0, jx: 0, jz: 0, sx: 0, sz: 0, wa: 0, ws: null, wm: 0, rush: 0, hv: null, hw0: undefined, ht: 0, hn: 0, hid: 0, pend: 0, acc: 0, dd: 0, cl: 0, out: 0, col: null, tn: null, lk: null, umb: 0, rainG: 0, rainD: undefined,
  });
  /* ---------- far agents ---------- */
  // the average colours of what a.tn wears (a.lk): the same clothes that he has on when he is drawn as a full person
  const tcol = new Float32Array(18);
  function paint(a) {
    const t = lookColors(a.tn, a.lk, C.tc.get(a.tn), tcol);
    for (let r = 0; r < 18; r++) {
      if (t[r] >= 0) {
        a.col[r] = t[r];
      }
    }
  }
  function look(a, beach) {
    const sk = pick(P_SKIN),
      c = a.col || (a.col = new Float32Array(18)),
      put = (r, x) => {
        c[r * 3] = x[0];
        c[r * 3 + 1] = x[1];
        c[r * 3 + 2] = x[2];
      };
    const swim = beach && rnd() < 0.55,
      top = swim && rnd() < 0.5 ? sk : pick(P_TOP);
    put(0, sk);
    put(1, rnd() < 0.08 ? sk : pick(P_HAIR));
    put(2, top);
    put(3, swim || rnd() < 0.6 ? sk : top);
    put(4, swim ? pick(P_SWIM) : pick(P_BOT));
    put(5, swim ? sk : pick(P_SHOE));
    a.sc = 0.93 + rnd() * 0.13;
    a.tn = a.lk = null;
    try {
      const K = HWX.g && HWX.g.peds;
      if (K && C.tc.size && C.vr.length) {
        const G = C.vr[a.vi] && C.vr[a.vi].f ? K.civF : K.civM;
        let L0 = swim ? BEACH.filter(n => G.includes(n)) : G;
        if (!L0.length) {
          L0 = G;
        }
        const ok = L0.filter(n => C.tc.get(n));
        if (ok.length) {
          const nm = ok[Math.floor(rnd() * ok.length)];
          a.tn = nm;
          a.lk = makeLook(nm, rnd);
          paint(a);
          a.sc = 1;
          const j = C.vr.findIndex(v => v.B.name === nm);
          if (j >= 0) {
            a.vi = j;
          }
        }
      }
    } catch (x) {}
  }
  // the clothes and the build of a certain person
  function wearAs(a, name, lk) {
    a.col = a.col || new Float32Array(18);
    a.tn = a.lk = null;
    a.sc = 1;
    if (!name || !C.tc.get(name)) {
      return look(a, 0);
    }
    a.tn = name;
    a.lk = lk || makeLook(name, rnd);
    paint(a);
  }
  // a friend is somebody else and not a twin
  function other(f, a, beach) {
    for (let i = 0; i < 4 && f.tn && f.tn === a.tn; i++) {
      f.vi = Math.floor(rnd() * C.vr.length);
      look(f, beach);
    }
  }
  // who: { tn, lk } = this very person, else somebody new
  function setAgent(a, sp, vi, who) {
    a.on = 1;
    a.k = sp.k;
    a.x = sp.x;
    a.z = sp.z;
    a.y = sp.y;
    a.b = sp.b;
    a.o = sp.o;
    a.ci = sp.ci;
    a.dir = sp.dir;
    a.lx = sp.lx;
    a.ldir = sp.ldir;
    a.beach = sp.beach;
    a.ax = sp.ax;
    a.az = sp.az;
    a.bx = sp.bx;
    a.bz = sp.bz;
    a.sd = sp.sd;
    a.dist = sp.d;
    a.gen = (a.gen || 0) + 1;
    a.vi = vi === undefined ? Math.floor(rnd() * C.vr.length) : vi;
    a.lead = null;
    a.led = a.chat = a.crGo = a.cw = 0;
    a.hot = a.no = a.jump = a.stay = a.tuck = a.wa = a.wm = a.rush = a.fw = 0;
    a.ws = a.hv = null;
    a.hw0 = undefined;
    a.sx = a.sz = 0;
    a.wa0 = rnd() * 6;
    a.oGo = sp.o;
    a.st = 0;
    a.fl = 0;
    a.cr = null;
    a.wt = 0;
    a.ph = rnd();
    a.hid = 0;
    a.pend = 0;
    a.v = 0;
    const h = HWX.g.sky ? HWX.g.sky.hour : 12,
      jog = ((h >= 6 && h < 9.5) || (h >= 17 && h < 20)) && /residential|park|beach|deco/.test(sp.d) ? 0.14 : 0.035;
    a.mode = rnd() < jog ? 1 : 0;
    a.vw = a.mode ? 2.6 + rnd() * 0.7 : pace(rnd, sp.beach);
    a.m0 = a.mode;
    a.v0 = a.vw;
    if (a.k === 0) {
      const t = corner(a.b, a.o, a.ci);
      a.h = Math.atan2(t[0] - a.x, t[1] - a.z);
    } else if (a.k === 1) {
      a.h = a.ldir > 0 ? 0 : Math.PI;
    } else {
      a.h = Math.atan2((a.sd > 0 ? a.bx : a.ax) - a.x, (a.sd > 0 ? a.bz : a.az) - a.z);
    }
    if (who) {
      wearAs(a, who.tn, who.lk);
    } else {
      look(a, sp.beach);
    }
  }
  // can the player see somebody who stands there? (Lamp posts and palms do not count: people appeared behind them out of nothing)
  function sees(x, y, z) {
    const g = HWX.g,
      p = g.engine.camera.position,
      dx = x - p.x,
      dy = y + 1 - p.y,
      dz = z - p.z,
      l = Math.hypot(dx, dy, dz) || 1;
    return (dx * C.cd.x + dy * C.cd.y + dz * C.cd.z) / l > C.cone && !(HWX.view && HWX.view.hidden(x, y + 0.95, z, 1.25));
  }
  C.sees = sees;
  // an empty place in the list, or somebody whom nobody sees, the farthest one first. (Never one who is about to become a full person: he vanished then)
  function freeAgent() {
    let best = null,
      bd = 60;
    for (let i = 0; i < C.ag.length; i++) {
      const a = C.ag[i];
      if (!a.on) {
        return a;
      }
      if (a.pend || a.lead || a.led || !a.out || a.stay > C.T) {
        continue;
      }
      const d = a.dd || 0;
      if (d > bd) {
        bd = d;
        best = a;
      }
    }
    return best;
  }
  function place(g, a, S, boot, dmin = C.dIn + 6) {
    const pp = g.player.renderPos;
    for (let k = 0; k < 14; k++) {
      const s = pickSite(S),
        sp = spotOn(s, pp.x, pp.z, dmin, C.rFar);
      if (!sp) {
        continue;
      }
      if (HWX.props && HWX.props.ready && HWX.props.blocked(sp.x, sp.z, 0.45, sp.y)) {
        continue; // a palm or a bench stands there
      }
      const d = Math.hypot(sp.x - pp.x, sp.z - pp.z);
      if (d < dmin || d > C.rFar || (k < 10 && rnd() > 95 / d)) {
        continue;
      }
      if (!boot && d < C.rFar * 0.82 && sees(sp.x, sp.y, sp.z)) {
        continue;
      }
      setAgent(a, sp);
      /* walking groups / standing chats */
      const r = rnd();
      if (a.k !== 2 && r < 0.3 && !a.mode) {
        if (a.k === 0) a.oGo = a.o = Math.min(a.o, 1.95 + rnd() * 0.25); // the friend beside him must not brush along the posts of the awnings, 3.3 m from the kerb
        const n = r < 0.07 ? 2 : 1;
        for (let j = 0; j < n; j++) {
          const f = freeAgent();
          if (!f || f === a) {
            break;
          }
          setAgent(f, sp);
          other(f, a, sp.beach);
          f.lead = a;
          f.lg = a.gen;
          f.side = (j ? -1 : 1) * sideOf(a);
          f.back = j ? 0.25 : 0.1;
          f.vw = a.vw;
          f.v0 = a.v0;
          f.mode = 0;
          a.led = 1;
          {
            const fx = Math.sin(a.h),
              fz = Math.cos(a.h);
            f.x = a.x + fz * f.side - fx * f.back;
            f.z = a.z - fx * f.side - fz * f.back;
            f.h = a.h;
            f.y = sp.beach ? beachHeight(f.x, f.z) : sp.y;
          }
        }
      } else if (r < 0.42 && !a.mode) {
        a.st = 20 + rnd() * 60;
        a.mode = rnd() < 0.3 ? 3 : 2;
        a.chat = 1;
        a.h = rnd() * 6.28;
        const n = 1 + (rnd() < 0.45 ? 1 : 0) + (rnd() < 0.2 ? 1 : 0),
          c0 = a.h;
        for (let j = 0; j < n; j++) {
          const f = freeAgent();
          if (!f || f === a) {
            break;
          }
          setAgent(f, sp);
          other(f, a, sp.beach);
          const an = c0 + Math.PI + ((j + 1) * 6.28) / (n + 1); // round a point in front of the first one (without the half turn, two friends stood inside each other)
          f.x = a.x + Math.sin(c0) * 0.55 + Math.sin(an) * 0.55;
          f.z = a.z + Math.cos(c0) * 0.55 + Math.cos(an) * 0.55;
          f.h = Math.atan2(a.x + Math.sin(c0) * 0.55 - f.x, a.z + Math.cos(c0) * 0.55 - f.z);
          f.st = a.st * (0.8 + rnd() * 0.3);
          f.mode = rnd() < 0.2 ? 3 : 2;
          f.chat = 1;
          f.m0 = 0;
          f.y = sp.beach ? beachHeight(f.x, f.z) : sp.y;
        }
      }
      return true;
    }
    a.on = 0;
    return false;
  }
  function stepA(g, a, dt) {
    if (a.fw && C.T > a.fw) {
      a.fw = 0;
      scare(a, a.fx, a.fz, 8 + rnd() * 8);
    }
    if (a.jump > 0) {
      // out of the way of a car
      a.jump -= dt;
      a.x += a.jx * dt;
      a.z += a.jz * dt;
      swap.inside(a);
      return;
    }
    if (a.lead) {
      const L = a.lead;
      if (!L.on || L.pend || L.gen !== a.lg) {
        a.lead = null;
      } else {
        const fx = Math.sin(L.h),
          fz = Math.cos(L.h),
          tk = a.tuck > C.T,
          sd = tk ? a.side * 0.25 : a.side,
          bk = tk ? a.back + 0.75 : a.back,
          tx = L.x + fz * sd - fx * bk,
          tz = L.z - fx * sd - fz * bk,
          dx = tx - a.x,
          dz = tz - a.z,
          d = Math.hypot(dx, dz);
        if (L.st > 0 || L.wa > C.T || (L.cr && !L.crGo)) {
          a.v = damp(a.v, 0, 6, dt);
          a.h = angDamp(a.h, L.h, 4, dt);
        } else {
          a.v = L.v * (1 + clamp(d * 0.6, 0, 0.5));
          const s = Math.min(a.v * dt, d);
          if (d > 0.01) {
            a.x += (dx / d) * s;
            a.z += (dz / d) * s;
          }
          a.h = angDamp(a.h, d > 0.25 ? Math.atan2(dx, dz) : L.h, 5, dt);
        }
        a.y = L.y;
        a.mode = L.mode;
        a.ph = (L.ph + 0.13 * a.side + 1) % 1;
        // the same way as the leader: whoever is left alone knows where to go on
        a.b = L.b;
        a.o = L.o;
        a.ci = L.ci;
        a.dir = L.dir;
        a.sd = L.sd;
        a.ldir = L.ldir;
        a.cr = L.cr;
        a.crGo = L.crGo;
        return;
      }
    }
    if (a.fl > 0 && (a.fl -= dt) <= 0) {
      a.vw = a.v0;
      a.mode = a.m0;
    }
    if (a.wa > C.T && !(a.fl > 0) && !(a.cr && a.crGo)) {
      // something has caught his eye (features/notice.js): he stops and turns after it
      a.v = damp(a.v, 0, 6, dt);
      a.h = angDamp(a.h, Math.atan2(a.ws.x - a.x, a.ws.z - a.z), 4, dt);
      return;
    }
    if (a.st > 0) {
      a.st -= dt;
      a.v = damp(a.v, 0, 6, dt);
      if (a.st <= 0) {
        if (a.k === 2 && rnd() < 0.5) {
          a.sd = -a.sd;
        }
        a.mode = a.m0;
      }
      return;
    }
    let tx, tz;
    if (a.cr) {
      const X = a.cr;
      if (!a.crGo) {
        a.v = damp(a.v, 0, 6, dt);
        a.h = angDamp(a.h, Math.atan2(X.tx - a.x, X.tz - a.z), 4, dt);
        if ((a.wt -= dt) <= 0) {
          a.wt = 0.5;
          if (g.peds.crossingClear(X) || (a.cw = (a.cw || 0) + 0.5) > 40) {
            a.crGo = 1;
          }
        }
        return;
      }
      tx = X.tx;
      tz = X.tz;
      const d = Math.hypot(tx - a.x, tz - a.z);
      a.y = damp(a.y, g.peds.kerbY(a.x, a.z, a.b, X), 14, dt); // down the kerb and up again
      if (d < 0.35) {
        a.b = X.toB;
        a.dir = rnd() < 0.5 ? 1 : -1;
        a.ci = (X.toCi + a.dir + 4) % 4;
        a.cr = null;
        a.crGo = 0;
        a.cw = 0;
        a.y = 0.15;
        return;
      }
    } else if (a.k === 0) {
      const t = corner(a.b, a.o, a.ci);
      tx = t[0];
      tz = t[1];
      if (Math.hypot(tx - a.x, tz - a.z) < 0.35) {
        const ci = a.ci,
          r = rnd();
        if (!a.mode && !a.led && r < 0.2) {
          const X = g.peds.planCrossing(
            {
              ring: {
                b: a.b,
                o: a.o,
              },
              ringCorner: Ped.prototype.ringCorner,
            },
            ci,
          );
          if (X) {
            a.cr = X;
            a.crGo = 0;
            a.wt = 0;
            a.cw = 0;
            return;
          }
        }
        a.ci = (ci + a.dir + 4) % 4;
        if (!a.mode && r > 0.9 && COMM[a.dist]) {
          a.st = 3 + rnd() * 7;
          a.mode = 2;
          const n = a.ci;
          a.h = n === 1 ? 0 : n === 2 ? -Math.PI / 2 : n === 3 ? Math.PI : Math.PI / 2;
        }
        return;
      }
    } else if (a.k === 1) {
      if (Math.abs(a.x - a.lx) > 0.5) a.lx += (a.x - a.lx) * Math.min(1, dt); // he had to go round something: his way goes on from there
      tx = a.lx;
      tz = a.z + a.ldir * 6;
      if ((a.ldir > 0 && a.z > MAP.z1 - 20) || (a.ldir < 0 && a.z < MAP.z0 + 20)) {
        a.ldir = -a.ldir;
      }
      if (!a.mode && !a.led && rnd() < dt * 0.012) {
        a.st = 5 + rnd() * 14;
        a.mode = a.beach && rnd() < 0.5 ? 2 : rnd() < 0.3 ? 3 : 2;
      }
    } else {
      tx = a.sd > 0 ? a.bx : a.ax;
      tz = a.sd > 0 ? a.bz : a.az;
      if (Math.hypot(tx - a.x, tz - a.z) < 0.5) {
        a.sd = -a.sd;
        if (!a.led && rnd() < 0.35) {
          a.st = 4 + rnd() * 12;
          a.mode = rnd() < 0.4 ? 3 : 2;
        }
        return;
      }
    }
    if (a.k === 0 && !a.cr) {
      // along the pavement on his own line, which moves a little now and then
      if ((a.wa0 -= dt) <= 0) {
        a.wa0 = 4 + rnd() * 8;
        a.oGo = 1.95 + rnd() * (a.led ? 0.25 : 0.75); // (friends walk beside him, on the side of the houses)
      }
      a.o += clamp(a.oGo - a.o, -0.25 * dt, 0.25 * dt);
      const x = tx - a.x,
        z = tz - a.z;
      if (Math.abs(x) > Math.abs(z)) tx = a.x + clamp(x, -5, 5);
      else tz = a.z + clamp(z, -5, 5);
    }
    const dx = tx - a.x,
      dz = tz - a.z,
      d = Math.hypot(dx, dz),
      sx = a.sx || 0,
      sz = a.sz || 0; // past a lamp or a bin (crowd-swap.js)
    a.h = angDamp(a.h, Math.atan2(dx / (d || 1) + sx * 0.45, dz / (d || 1) + sz * 0.45), a.mode ? 7 : 5, dt);
    a.v = damp(a.v, a.rush > C.T ? Math.max(a.vw, 2.9) : a.vw, 3, dt);
    const s = Math.min(a.v * dt, d);
    a.x += Math.sin(a.h) * s + sx * dt;
    a.z += Math.cos(a.h) * s + sz * dt;
  }
  // a cheap person runs away from x, z
  function scare(a, x, z, t) {
    a.st = 0;
    a.fl = t;
    a.fx = x;
    a.fz = z;
    a.mode = 1;
    a.vw = 3.6 + rnd() * 0.9;
    a.lead = null;
    a.chat = 0;
    if (a.k === 0) {
      const c = corner(a.b, a.o, a.ci);
      if ((c[0] - a.x) * (a.x - x) + (c[1] - a.z) * (a.z - z) < 0) {
        a.ci = (a.ci - a.dir + 4) % 4;
        a.dir = -a.dir;
      }
    } else if (a.k === 1) {
      a.ldir = Math.sign(a.z - z) || 1;
    } else {
      a.sd = Math.sign((a.bx - a.ax) * (a.x - x) + (a.bz - a.az) * (a.z - z)) || 1;
    }
    if (a.cr && !a.crGo) {
      a.cr = null;
    }
  }
  // somebody who stands at x, z for t seconds and looks along h: a ring of people around a street event (features/events). b: the block he goes on to afterwards
  C.stand = (x, y, z, h, t, b) => {
    const a = C.on ? freeAgent() : null;
    if (!a) return null;
    setAgent(a, { k: 0, x, y, z, b, o: 2.2, ci: Math.floor(rnd() * 4), dir: rnd() < 0.5 ? 1 : -1, d: b.district });
    a.h = h;
    a.st = t;
    a.stay = C.T + t; // not taken away while he is on his way there
    a.mode = 2;
    a.m0 = 0;
    a.vw = a.v0 = 1.4;
    return a;
  };
  function panicFar(p, R) {
    if (!C.on) {
      return;
    }
    for (const a of C.ag) {
      const d = a.on ? Math.hypot(a.x - p.x, a.z - p.z) : 1e9;
      if (d <= R && !(a.fl > 0) && !a.fw) {
        // the bang, then a moment, then they run: not all of them in the same instant
        a.fw = C.T + rnd() * 0.5 + (d / 90) * (0.3 + rnd());
        a.fx = p.x;
        a.fz = p.z;
      }
    }
  }
  function tickFar(g, dt) {
    const cp = g.engine.camera.position,
      cd = C.cd;
    const pp = g.player.renderPos;
    C.T += dt;
    if (!C.S || C.T - C.sT > 2 || Math.hypot(pp.x - C.sx, pp.z - C.sz) > 25) {
      C.S = sites(g, pp.x, pp.z, C.rFar);
      C.sT = C.T;
      C.sx = pp.x;
      C.sz = pp.z;
    }
    const S = C.S;
    if (!S.length || !(S.tw > 0)) {
      return;
    }
    C.st.twF = S.tw | 0;
    const jump = C.lx === undefined || Math.hypot(pp.x - C.lx, pp.z - C.lz) > 120;
    C.fr = (C.fr || 0) + 1;
    C.lx = pp.x;
    C.lz = pp.z;
    const want = Math.min(C.fCap, Math.round((S.tw * C.fCap) / 4800));
    if (jump) {
      for (const a of C.ag) {
        a.on = 0;
        a.lead = null;
        a.led = 0;
      }
      let near = 0;
      for (const p of g.peds.list) {
        if (p.alive && Math.hypot(p.pos.x - pp.x, p.pos.z - pp.z) < C.dIn) near++;
      }
      const dmin = near > 6 ? C.dIn + 6 : 9; // after a jump across the map the place may still be empty
      for (let i = 0; i < want; i++) {
        const a = C.ag[i];
        if (!a.on) {
          place(g, a, S, 1, dmin);
        }
      }
      C.st.jumps = (C.st.jumps || 0) + 1;
    }
    let nOn = 0,
      re = 0;
    if (C.fr % 4 === 0 || jump) { // who has friends walking with him
      for (const a of C.ag) a.led = 0;
      for (const a of C.ag) {
        if (!a.on) {
          continue;
        }
        if (a.lead) {
          if (a.lead.on && a.lead.gen === a.lg) {
            a.lead.led = 1;
          } else {
            a.lead = null;
          }
        }
      }
    }
    for (const a of C.ag) {
      if (!a.on) {
        continue;
      }
      const dx = a.x - pp.x,
        dz = a.z - pp.z,
        d = Math.hypot(dx, dz);
      a.dd = d;
      if (d > C.dIn) {
        nOn++; // those who are near stand there in addition
      }
      const cx = a.x - cp.x,
        cy = a.y + 1 - cp.y,
        cz = a.z - cp.z,
        cl = Math.hypot(cx, cy, cz) || 1,
        vis = (cx * cd.x + cy * cd.y + cz * cd.z) / cl > C.cone || cl < 6;
      a.out = !vis;
      a.cl = cl;
      // Only whom nobody sees may go: people who are out of reach, and those behind the camera when there are too many.
      // (Before, everybody was taken away 40 m in front of the player, and only some of them came back as full persons)
      if (!a.pend && !a.lead && !(a.stay > C.T && d < 320) && (d > C.rFar + 25 || (!vis && d > 70 && nOn > want + 2))) {
        if (a.led && vis) {
          continue;
        }
        if (nOn > want || re >= 3 || !(re++, place(g, a, S, 0))) {
          a.on = 0;
        }
        a.led = 0;
        continue;
      }
      if (!vis) {
        a.acc = (a.acc || 0) + dt;
        if (a.acc < 0.12) {
          continue;
        }
        stepA(g, a, a.acc);
        a.acc = 0;
      } else if (cl > 85 && ((a.id + C.fr) % 3)) {
        a.acc = (a.acc || 0) + dt; // so far away a step is less than a pixel: every third picture will do
      } else {
        stepA(g, a, dt + (a.acc || 0));
        a.acc = 0;
      }
    }
    /* top up */
    for (let i = 0, k = 0; i < C.ag.length && nOn < want && k < 4; i++) {
      const a = C.ag[i];
      if (a.on) {
        continue;
      }
      k++;
      if (place(g, a, S, 0)) {
        nOn++;
      }
    }
    /* write instances */
    const V = C.vr;
    for (const v0 of V) {
      for (const ss of v0.sets) {
        ss.n = 0;
      }
    }
    const px = HWX.view ? HWX.view.pixel * HWX.view.lodBias : 0.001; // metres per pixel at 1 m
    let nv = 0;
    C.close.length = 0;
    for (const a of C.ag) {
      if (!a.on || a.out || (HWX.view && HWX.view.hidden(a.x, a.y + 0.95, a.z, 1.1))) {
        continue;
      }
      const v0 = V[a.vi] || V[0],
        S3 = v0.sets,
        ppx = a.cl * px, // metres per pixel where this person stands
        vv = room(S3[ppx > 0.11 && S3[2] ? 2 : (ppx > 0.045 || a.dd > C.lodD) && S3[1] ? 1 : 0], v0);
      if (!vv) {
        continue;
      }
      const B = vv.B;
      nv++;
      if (a.cl < 40) {
        C.close.push(a); // a dark spot under the feet (entities/footshade.js)
      }
      const s = a.sc,
        ch = Math.cos(a.h) * s,
        sh = Math.sin(a.h) * s;
      if (a.mode === 2 || a.mode === 3 || (a.v < 0.12 && a.mode !== 1)) {
        const p = B.kw + B.kr + (a.mode === 3 || (a.wm && a.wa > C.T) ? 1 : 0);
        vv.put(a, s, ch, sh, p, p, 0);
      } else {
        const run = a.v > 2.1,
          n = run ? B.kr : B.kw,
          base = run ? B.kw : 0;
        a.ph = (a.ph + (dt * a.v) / (run ? B.cr : B.cw)) % 1;
        const fr = a.ph * n,
          i0 = Math.floor(fr) % n;
        vv.put(a, s, ch, sh, base + i0, base + ((i0 + 1) % n), fr - Math.floor(fr));
      }
    }
    for (const v0 of V) {
      for (const vv of v0.sets) {
        vv.commit();
      }
    }
    C.st.far = nOn;
    C.st.drawn = nv;
  }
  // the list that this person is drawn with; when it is full, one of a finer or coarser body, then one of another person
  function room(vv, v0) {
    if (vv.n < vv.cap) {
      return vv;
    }
    for (const v of [v0, ...C.vr]) {
      for (const s of v.sets) {
        if (s.n < s.cap) {
          return s;
        }
      }
    }
    return null;
  }
  /* ---------- near people (full characters) ---------- */
  function nearSites(K, pp) {
    const S =
      K._hwS && K._hwT > (C.T || 0) - 1.5 && Math.hypot(pp.x - K._hwX, pp.z - K._hwZ) < 12
        ? K._hwS
        : ((K._hwS = sites(K.g, pp.x, pp.z, C.rSp + 10)), (K._hwT = C.T || 0), (K._hwX = pp.x), (K._hwZ = pp.z), K._hwS);
    return S.length && S.tw > 0 ? S : null;
  }
  function nearSpot(K, pp, init) {
    const S = nearSites(K, pp);
    if (!S) {
      return null;
    }
    if (C.drv && !init) {
      return spotOn(pickSite(S), pp.x, pp.z, 45, C.rSp + 20);
    }
    const s = pickSite(S);
    return spotOn(s, pp.x, pp.z, init ? 5 : 22, C.rSp);
  }
  function segClamp(e, h) {
    const ux = h.bx - h.ax,
      uz = h.bz - h.az,
      l2 = ux * ux + uz * uz || 1,
      t = clamp(((e.pos.x - h.ax) * ux + (e.pos.z - h.az) * uz) / l2, 0, 1),
      px = h.ax + ux * t,
      pz = h.az + uz * t,
      ox = e.pos.x - px,
      oz = e.pos.z - pz,
      d = Math.hypot(ox, oz);
    if (d > 0.5) {
      e.pos.x = px + (ox / d) * 0.5;
      e.pos.z = pz + (oz / d) * 0.5;
    }
  }
  function shopHeading(e) {
    const b = e.ring.b,
      X = e.pos.x,
      Z = e.pos.z,
      m = Math.min(X - b.x0, b.x1 - X, Z - b.z0, b.z1 - Z);
    return m === Z - b.z0 ? 0 : m === b.x1 - X ? -Math.PI / 2 : m === b.z1 - Z ? Math.PI : Math.PI / 2;
  }
  // the same for a cheap leader
  const sideOf = a => sideFor({ ring: a.k === 0 ? a : null, line: a.k === 1 ? { x: a.lx, beach: a.beach } : null, pos: a, heading: a.h });
  function sideFor(L) {
    if (!L.ring) {
      return 0.66 * (L.line && L.line.x > MAP.beachX0 - 6 && !L.line.beach ? -1 : 1) * (Math.cos(L.heading) >= 0 ? 1 : -1);
    }
    const b = L.ring.b,
      rx = Math.cos(L.heading),
      rz = -Math.sin(L.heading);
    return (rx * (b.cx - L.pos.x) + rz * (b.cz - L.pos.z) >= 0 ? 1 : -1) * 0.68;
  }
  function spawnSpec(K, sp, opt) {
    const g = K.g,
      names = opt.names || (sp.d === 'beach' ? K.pickNames('beach') : K.r() < 0.55 ? K.civM : K.civF);
    return K.spawnPed(names, e => {
      e.pos.set(sp.x, sp.y, sp.z);
      e.y = sp.y;
      if (sp.k === 0) {
        e.ring = {
          b: sp.b,
          o: sp.o,
          ci: sp.ci,
          dir: sp.dir,
        };
      } else if (sp.k === 1) {
        e.line = {
          x: sp.lx,
          dir: sp.ldir,
          beach: !!sp.beach,
        };
      } else {
        e.hw = e.seg = {
          k: 'seg',
          ax: sp.ax,
          az: sp.az,
          bx: sp.bx,
          bz: sp.bz,
          sd: sp.sd,
          y: sp.y,
        };
      }
      e.want = opt.want || pace(K.r, sp.beach);
      e.heading =
        opt.h !== undefined
          ? opt.h
          : sp.k === 0
            ? (q => Math.atan2(q[0] - sp.x, q[1] - sp.z))(corner(sp.b, sp.o, sp.ci))
            : sp.k === 1
              ? sp.ldir > 0
                ? 0
                : Math.PI
              : Math.atan2((sp.sd > 0 ? sp.bx : sp.ax) - sp.x, (sp.sd > 0 ? sp.bz : sp.az) - sp.z);
      if (opt.look) {
        e.c.dress(opt.look);
      }
      if (opt.init) {
        opt.init(e);
      }
    }, sp);
  }
  function spawnGroup(K, sp, init) {
    const h = K.g.sky ? K.g.sky.hour : 12,
      r = K.r(),
      jog = ((h >= 6 && h < 9.5) || (h >= 17 && h < 20)) && /residential|park|beach|deco/.test(sp.d) ? 0.15 : 0.035;
    if (sp.k !== 2 && r < jog) {
      spawnSpec(K, sp, {
        want: 2.65 + K.r() * 0.55,
      });
      return 1;
    }
    if (r < 0.13) {
      /* two or three friends chatting on the spot */
      const n = r < 0.04 ? 3 : 2,
        t = 25 + K.r() * 40,
        c0 = K.r() * 6.28;
      for (let j = 0; j < n; j++) {
        const an = c0 + (j * 6.28) / n,
          x = sp.x + Math.sin(an) * 0.6,
          z = sp.z + Math.cos(an) * 0.6;
        spawnSpec(
          K,
          {
            ...sp,
            x,
            z,
          },
          {
            h: an + Math.PI,
            init: e => {
              const tt = t * (0.85 + K.r() * 0.3);
              if (e.hw) {
                e.hw.st = tt;
                K.makeIdle(e, 99, 'talk');
              } else {
                K.makeIdle(e, tt, 'talk');
              }
            },
          },
        );
      }
      return n;
    }
    if (sp.k !== 2 && r < 0.4) {
      /* friends walking together */
      const n = r < 0.33 ? 1 : 2;
      if (sp.k === 0) {
        sp.o = 1.95 + K.r() * 0.2;
      }
      spawnSpec(K, sp, {}).then(L => {
        if (!L) {
          return;
        }
        for (let j = 0; j < n; j++) {
          const s = sideFor(L) * (j ? -1 : 1),
            bk = j ? 0.3 : 0.12;
          spawnSpec(
            K,
            {
              ...sp,
              x: L.pos.x + Math.cos(L.heading) * s - Math.sin(L.heading) * bk,
              z: L.pos.z - Math.sin(L.heading) * s - Math.cos(L.heading) * bk,
            },
            {
              names: K.r() < 0.5 ? K.civM : K.civF,
              h: L.heading,
              want: L.want,
              init: e => {
                e.hw = {
                  k: 'f',
                  L,
                  s,
                  bk,
                  j,
                  rt: 0,
                };
              },
            },
          );
        }
      });
      return 1 + n;
    }
    spawnSpec(K, sp, {
      init: e => {
        if (K.r() < 0.07) {
          K.makeIdle(e, 6 + K.r() * 14);
        }
      },
    });
    return 1;
  }
  // new full persons where nobody looks, when there are too few people around the player: the cheap ones who come closer count as well (crowd-swap.js raises them)
  function pop(K, pp, init) {
    const g = K.g;
    cfg(g);
    const S = nearSites(K, pp);
    if (!S) {
      return;
    }
    C.st.twN = S.tw | 0;
    const cap = Math.round(C.nCap * clamp(S.tw / 1000, 0.12, 1));
    let n = K.spawning;
    for (const p of K.list) {
      if (p.role === 'civ' && p.alive) {
        n++;
      }
    }
    const full = n;
    if (!init) {
      for (const a of C.ag) {
        if (a.on && !a.pend && a.dd < C.rSp) {
          n++;
        }
      }
    }
    if (n >= cap || (pp.y > 60 && !init)) {
      return;
    }
    const drv = !!C.drv;
    let bud = init ? cap - n : drv ? 1 : 2;
    g.engine.camera.getWorldDirection(C.cd);
    for (let k = 0; k < 30 && bud > 0; k++) {
      const sp = nearSpot(K, pp, init);
      if (!sp) {
        return;
      }
      const l = Math.hypot(sp.x - pp.x, sp.z - pp.z);
      if (init ? l < 5 || l > C.rSp : drv ? l < 45 || l > C.rSp + 20 : l < 22 || l > C.rSp) {
        continue;
      }
      if (!init && (sees(sp.x, sp.y, sp.z) || sees(sp.x + 1.2, sp.y, sp.z + 1.2) || sees(sp.x - 1.2, sp.y, sp.z - 1.2))) {
        continue;
      }
      if (l > C.dIn && C.on) {
        // far enough for a cheap one (at the start tickFar brings them)
        const a = init ? null : freeAgent();
        if (a) {
          setAgent(a, sp);
          bud--;
        }
        continue;
      }
      if (full >= C.nCap) {
        continue;
      }
      bud -= spawnGroup(K, sp, init);
    }
  }
  function brain(K, e, dt) {
    if (e.act && HWX.acts.tick(e, dt)) {
      return true;
    }
    if (e.seg && !e.ring && !e.line && (!e.hw || e.hw === e.seg)) {
      // people of a way (terminal, funfair, pier) stay on it: running for the nearest block of the town took them through walls and over the water
      const G = e.seg;
      if (e.state === 'flee') {
        e.hw = null;
        G.st = 0;
        if ((e.fleeT -= dt) <= 0) {
          e.state = 'walk';
          return true;
        }
        const f = e.fleeFrom,
          sd = Math.sign((G.bx - G.ax) * (e.pos.x - f.x) + (G.bz - G.az) * (e.pos.z - f.z)) || 1;
        if (e.steer(dt, sd > 0 ? G.bx : G.ax, sd > 0 ? G.bz : G.az, 4.8, 10) < 0.6) {
          e.speed = 0;
        }
        segClamp(e, G);
        K.dodge(e, dt);
        return true;
      }
      if (!e.hw && (e.state === 'walk' || e.state === 'idle')) {
        e.hw = G;
        G.st = e.state === 'idle' && e.idleT > 0 ? e.idleT : 0;
      }
    }
    const h = e.hw;
    if (!h) {
      if (e.state === 'walk' && e.ring && !e.onRoad && COMM[e.ring.b.district] && K.r() < dt / 38) {
        const hd = shopHeading(e);
        e.hw = {
          k: 'shop',
          t: 4 + K.r() * 8,
          h: hd,
        };
        e.state = 'idle';
        e.idleT = 99;
      }
      return false;
    }
    if (
      e.state === 'flee' ||
      e.state === 'down' ||
      e.state === 'dead' ||
      (e.state === 'wait' && h.k !== 'f') ||
      (e.state === 'cross' && h.k !== 'f')
    ) {
      if (h.k === 'shop' && e.state === 'idle') {
        e.state = 'walk';
      }
      e.hw = null;
      return false;
    }
    switch (h.k) {
      case 'shop':
        e.speed = damp(e.speed, 0, 6, dt);
        e.heading = angDamp(e.heading, h.h, 4, dt);
        if ((h.t -= dt) <= 0) {
          e.hw = null;
          e.state = 'walk';
        }
        K.dodge(e, dt);
        return true;
      case 'f': {
        const Ld = h.L;
        if (
          !Ld.alive ||
          Ld.state === 'down' ||
          Ld.state === 'dead' ||
          K.list.indexOf(Ld) < 0 ||
          e.pos.distanceTo(Ld.pos) > 8 ||
          Ld.state === 'flee'
        ) {
          e.hw = null;
          e.ring = Ld.ring
            ? {
                ...Ld.ring,
              }
            : null;
          e.line = Ld.line
            ? {
                ...Ld.line,
              }
            : null;
          e.onRoad = false;
          e.crossY = undefined;
          e.state = 'walk';
          if (!e.ring && !e.line) {
            K.assignNearestRing(e);
          }
          if (Ld.state === 'flee') {
            e.flee(Ld.fleeFrom || Ld.pos, (Ld.fleeT || 8) + 1);
          }
          return false;
        }
        Ld.led = Ld.t;
        if (h.lr !== Ld.ring) {
          h.lr = Ld.ring;
          h.rc = Ld.ring
            ? {
                ...Ld.ring,
              }
            : null;
        }
        if (h.ll !== Ld.line) {
          h.ll = Ld.line;
          h.lc = Ld.line
            ? {
                ...Ld.line,
              }
            : null;
        }
        e.ring = h.rc;
        e.line = h.lc;
        e.onRoad = Ld.onRoad;
        e.crossY = Ld.crossY;
        if ((h.rt -= dt) <= 0 && Ld.state === 'walk') {
          h.rt = 2;
          h.s = sideFor(Ld) * (h.j ? -1 : 1);
        }
        if (Ld.state === 'idle') {
          e.speed = damp(e.speed, 0, 6, dt);
          e.heading = angDamp(e.heading, Math.atan2(Ld.pos.x - e.pos.x, Ld.pos.z - e.pos.z), 3, dt);
          if (e.state !== 'idle') {
            e.state = 'idle';
            e.idleT = 99;
          }
          return true;
        }
        if (e.state === 'idle') {
          e.state = 'walk';
          e.c.stopGesture(0.4);
        }
        const fx = Math.sin(Ld.heading),
          fz = Math.cos(Ld.heading);
        if ((h.pt = (h.pt || 0) - dt) <= 0) {
          h.pt = 0.25;
          if (e.speed > 0.3 && (swap.post(K.g, e.pos.x, e.pos.y, e.pos.z, Ld.heading, e.speed) || swap.beside(Ld.pos.x, Ld.pos.z, e.pos.y, Ld.heading, h.s, h.bk, e.speed))) h.tuck = e.t + 1.3;
        }
        const tk = h.tuck > e.t, // a post in his way: he drops back behind his friend for a moment
          sd = tk ? h.s * 0.25 : h.s,
          bk = tk ? h.bk + 0.75 : h.bk,
          tx = Ld.pos.x + fz * sd - fx * bk,
          tz = Ld.pos.z - fx * sd - fz * bk,
          d = Math.hypot(tx - e.pos.x, tz - e.pos.z);
        if (Ld.state === 'wait' && d < 0.35) {
          e.speed = damp(e.speed, 0, 6, dt);
          e.heading = angDamp(e.heading, Ld.heading, 4, dt);
          return true;
        }
        e.steer(dt, tx, tz, Math.max(0.3, Ld.speed) * (1 + clamp(d * 0.7 - 0.05, -0.3, 0.6)), 8);
        K.dodge(e, dt);
        return true;
      }
      case 'seg': {
        if (h.st > 0) {
          e.speed = damp(e.speed, 0, 6, dt);
          if ((h.st -= dt) <= 0) {
            e.state = 'walk';
            e.c.stopGesture(0.5);
          }
          segClamp(e, h);
          return true;
        }
        const tx = h.sd > 0 ? h.bx : h.ax,
          tz = h.sd > 0 ? h.bz : h.az;
        if (e.steer(dt, tx, tz, e.want, 5) < 0.5) {
          h.sd = -h.sd;
          if (K.r() < 0.4) {
            h.st = 5 + K.r() * 14;
            if (K.r() < 0.5) {
              K.makeIdle(e, 99);
            }
            e.state = 'idle';
            e.idleT = 99;
          }
        }
        segClamp(e, h);
        return true;
      }
      case 'watch': {
        if ((h.t -= dt) <= 0) {
          e.hw = null;
          e.state = 'walk';
          e.c.stopGesture(0.5);
          return false;
        }
        const d = Math.hypot(h.x - e.pos.x, h.z - e.pos.z);
        if (d > 0.4 && !h.at) {
          e.steer(dt, h.x, h.z, e.want * 1.25, 6);
          K.dodge(e, dt);
          return true;
        }
        if (!h.at) {
          h.at = 1;
          e.state = 'idle';
          e.idleT = 99;
          if (K.r() < 0.45) {
            e.c.playGesture(e.c.g === 'f' ? 'f_cell_phone_talk_01' : 'm_cell_phone_talk_02', true, 0.4);
          }
          if (K.r() < 0.2) {
            K.g.audio.play(e.c.g === 'f' ? 'scream_f' : 'scream_m', {
              pos: e.pos,
              vol: 0.16,
            });
          }
        }
        e.speed = damp(e.speed, 0, 6, dt);
        e.heading = angDamp(e.heading, Math.atan2(h.cx - e.pos.x, h.cz - e.pos.z), 4, dt);
        return true;
      }
    }
    return false;
  }
  /* shopping bags and LOD for the full characters */
  let bagGeo = null;
  const bagMats = [];
  function dress(K, e) {
    const c = e.c;
    if (!c || c._hwD) {
      return;
    }
    c._hwD = 1;
    const d = e.ring ? (e.ring.b || 0).district : e.line ? 'beach' : 'air'; // a follower may be made after the group's block was given away
    if (K.r() < (COMM[d] ? 0.24 : d === 'air' ? 0.5 : 0.07) && c.bones.rhand) {
      try {
        if (!bagGeo) {
          bagGeo = new THREE.BoxGeometry(0.11, 0.34, 0.3);
          bagGeo.translate(0, -0.25, 0);
          for (const col of [0xd8c8a8, 0xf2f2ee, 0x2a2a30, 0xb03a3a, 0x3a6ab0]) {
            const m = new THREE.MeshStandardMaterial({
              color: col,
              roughness: 0.85,
            });
            try {
              K.g.lib.world.setupMaterial(m);
            } catch (x) {}
            bagMats.push(m);
          }
        }
        const bag = new THREE.Mesh(bagGeo, pick(bagMats));
        bag.castShadow = true;
        bag.name = 'hwBag';
        c.poseClip(c.clips.walk, c.clips.walk.at(0.25));
        const H = c.bones.rhand,
          hp = H.getWorldPosition(TV),
          rp = c.root.getWorldPosition(TV2),
          ry = c.root.rotation.y,
          ox = Math.cos(ry),
          oz = -Math.sin(ry),
          sg = (hp.x - rp.x) * ox + (hp.z - rp.z) * oz >= 0 ? 1 : -1,
          M = new THREE.Matrix4().makeRotationY(ry).setPosition(hp.x + ox * sg * 0.035, hp.y, hp.z + oz * sg * 0.035),
          inv = new THREE.Matrix4().copy(H.matrixWorld).invert();
        bag.matrix.multiplyMatrices(inv, M);
        bag.matrix.decompose(bag.position, bag.quaternion, bag.scale);
        bag.scale.set(1, 1, 1);
        H.add(bag);
        c.holdR = 'fist'; // the hand is closed around the handles
      } catch (x) {
        C.st.err++;
      }
    }
  }
  // (which version of a person is drawn: entities/peoplelod.js)
  /* ---------- wiring ---------- */
  const kp = Peds.prototype,
    oPop = kp.populate,
    oBrain = kp.civBrain,
    oCrash = kp.onCrash,
    oUpd = kp.update,
    oSpawn = kp.spawnPed,
    oPanic = kp.panic,
    oBlast = kp.explosion,
    oRing = kp.assignNearestRing;
  const swap = (C.swap = makeSwap({ C, setAgent, freeAgent, scare }));
  kp.populate = function (e, t = false) {
    try {
      if (this.g && this.g.city) {
        return pop(this, e, t);
      }
    } catch (x) {
      C.st.err++;
      C.st.perr = String(x).slice(0, 120);
    }
    return oPop.call(this, e, t);
  };
  kp.civBrain = function (e, t) {
    try {
      if (brain(this, e, t)) {
        return;
      }
    } catch (x) {
      C.st.err++;
      C.st.berr = String((x && x.stack) || x).slice(0, 300);
      e.hw = null;
    }
    return oBrain.call(this, e, t);
  };
  kp.spawnPed = function (e, t, at) {
    return oSpawn.call(
      this,
      e,
      n => {
        t(n);
        try {
          dress(this, n);
        } catch (x) {
          C.st.err++;
        }
      },
      at,
    );
  };
  kp.panic = function (e, t, n = 40) {
    oPanic.call(this, e, t, n);
    try {
      panicFar(e, n * 2);
    } catch (x) {
      C.st.err++;
    }
  };
  kp.explosion = function (pos, R) {
    oBlast.call(this, pos, R);
    if (C.on) {
      swap.blast(this, pos, R);
    }
  };
  // back to the pavement after a fall or a fright; where there is no block near, to the nearest way for walkers
  kp.assignNearestRing = function (p) {
    const G = p.seg || nearestWay(p.pos);
    if (!G) {
      return oRing.call(this, p);
    }
    p.ring = p.line = null;
    p.seg = p.seg || { ...G };
    p.hw = p.state === 'flee' ? null : p.seg;
  };
  function nearestWay(q) {
    const g = HWX.g;
    if (q.x > MAP.x0 - 12) {
      return null; // in the town
    }
    let best = null,
      bd = 140;
    for (const w of (HWX.west && HWX.west.walks) || []) {
      const ux = w[2] - w[0],
        uz = w[3] - w[1],
        t = clamp(((q.x - w[0]) * ux + (q.z - w[1]) * uz) / (ux * ux + uz * uz || 1), 0, 1),
        d = Math.hypot(q.x - w[0] - ux * t, q.z - w[1] - uz * t);
      if (d < bd) {
        bd = d;
        best = w;
      }
    }
    return best && g ? { k: 'seg', ax: best[0], az: best[1], bx: best[2], bz: best[3], sd: 1, y: best[4] } : null;
  }
  kp.onCrash = function (e) {
    oCrash.call(this, e);
    try {
      const p = e.group.position;
      let n = 0;
      for (const q of this.list) {
        if (n >= 4) {
          break;
        }
        if (q.role !== 'civ' || !q.alive || q.hw || !q.ring || q.onRoad || (q.state !== 'idle' && q.state !== 'walk')) {
          continue;
        }
        const d = q.pos.distanceTo(p);
        if (d > 26 || d < 4) {
          continue;
        }
        const b = q.ring.b,
          o = q.ring.o,
          x = clamp(p.x, b.x0 + o, b.x1 - o),
          z = clamp(p.z, b.z0 + o, b.z1 - o),
          onEdge = Math.abs(x - q.pos.x) < 0.8 || Math.abs(z - q.pos.z) < 0.8;
        if (!onEdge || Math.hypot(x - p.x, z - p.z) < 3.5) {
          continue;
        }
        const k = Math.min(1, Math.max(0, (Math.hypot(x - q.pos.x, z - q.pos.z) - 2) / Math.max(0.01, Math.hypot(x - q.pos.x, z - q.pos.z))));
        q.c.stopGesture(0.3);
        q.state = 'walk';
        q.hw = {
          k: 'watch',
          x: q.pos.x + (x - q.pos.x) * k,
          z: q.pos.z + (z - q.pos.z) * k,
          cx: p.x,
          cz: p.z,
          t: 12 + this.r() * 14,
        };
        n++;
      }
    } catch (x) {
      C.st.err++;
    }
  };
  kp.update = function (e) {
    try {
      const g = this.g;
      cfg(g);
      const pp = g.player.renderPos;
      for (let i = this.list.length - 1; i >= 0; i--) {
        const p = this.list[i];
        if (p.role !== 'civ' || !p.alive || p.brain || p.onRemove || p.onDeath) {
          continue;
        }
        const d = Math.hypot(p.pos.x - pp.x, p.pos.z - pp.z);
        if (d <= (C.on ? C.rmD : 106) || p.keep > C.T || (d * C.zoom <= C.rmD && !swap.away(p))) {
          continue;
        }
        if (C.on && d < C.rFar + 20 && (d < C.rSp || !swap.away(p))) {
          swap.lower(this, p); // still in the picture: he goes on as a cheap one, and so do the friends who walk with him
          i = Math.min(i, this.list.length);
        } else {
          this.removePed(p);
        }
      }
    } catch (x) {
      C.st.err++;
      C.st.uerr = String((x && x.stack) || x).slice(0, 300);
    }
    return oUpd.call(this, e);
  };
  HWX.boot.push(function* (g) {
    try {
      cfg(g);
      yield* initFar(g);
      const W = g.weapons,
        ray = W.rayPeds;
      W.rayPeds = function (o, d, far, not) {
        const hit = ray.call(this, o, d, far, not);
        return C.on ? swap.ray(this, g.peds, o, d, far, hit) : hit;
      };
    } catch (x) {
      C.st.err++;
      C.st.ierr = String((x && x.stack) || x).slice(0, 300);
      C.on = 0;
    }
  });
  HWX.tick.push((g, dt) => {
    try {
      cfg(g);
      {
        const pp = g.player.renderPos;
        if (C.plx !== undefined && dt > 0) {
          const mx = pp.x - C.plx,
            mz = pp.z - C.plz,
            far = Math.hypot(mx, mz) > 25; // put somewhere else
          C.vx = damp(C.vx, far ? 0 : mx / dt, 4, dt);
          C.vz = damp(C.vz, far ? 0 : mz / dt, 4, dt);
          C.ps = Math.min(90, Math.hypot(C.vx, C.vz));
          C.drv = C.ps > 8;
        }
        C.plx = pp.x;
        C.plz = pp.z;
      }
      {
        const c = g.engine.camera,
          t = Math.tan((c.fov * Math.PI) / 360) / (c.zoom || 1);
        c.getWorldDirection(C.cd);
        C.zoom = Math.min(1, t / 0.5); // through a gun sight everybody is nearer (crowd-swap.js)
        C.cone = Math.cos(Math.min(1.4, Math.atan(t * Math.hypot(1, c.aspect)) + 0.16)); // everything in the picture lies in this cone, on wide screens and in a gun sight too
      }
      if (g.peds) for (const p of g.peds.list) p.c.shadowTo = C.shD;
      if (C.on && dt > 0) {
        swap.tick(g, Math.min(dt, 0.1)); // first: whoever changes from full to cheap must be in the picture that tickFar writes
        tickFar(g, Math.min(dt, 0.1));
      }
    } catch (x) {
      C.st.err++;
      C.st.terr = String((x && x.stack) || x).slice(0, 300);
    }
  });
  C.upS = (p, o) => {
    const cd = C.cd,
      cp = HWX.g && HWX.g.engine.camera.position;
    if (!cd || !cp || p.role !== 'civ' || p.brain) {
      return o < 40 ? 0 : o < 80 ? 0.03 : o < 135 ? 0.06 : 0.2;
    }
    if (o > 10 && p.c.root.hwHide) {
      return 0.2; // behind a building
    }
    const v = o < 8 || ((p.pos.x - cp.x) * cd.x + (p.pos.z - cp.z) * cd.z) / Math.max(o, 0.01) > 0.42;
    return !v ? 0.2 : o < 22 ? 0 : o < 40 ? 0.033 : o < 70 ? 0.05 : 0.085;
  };
  C._bake = bake;
  C.count = proj => {
    let n = 0,
      v = 0;
    for (const v0 of C.vr) {
      for (const vv of v0.sets) {
        n += vv.n;
      }
    }
    for (const a of C.ag) {
      if (a.on && !a.out && proj(a.x, a.y + 1, a.z)) {
        v++;
      }
    }
    return {
      n,
      view: v,
    };
  };
})();
