import * as THREE from 'three';
import { smooth, clamp, damp } from '../core/utils.js';
import { rotWorld, solveTwoBone, Character, LAYERS } from '../entities/characters.js';
import { GROUPS } from '../world/physics.js';
import { HWX } from '../core/hooks.js';
import { MAP } from '../world/citygen.js';
import { Player } from '../game/player.js';
import { Ped } from '../game/peds.js';

/*HWX:crosshair*/
const HWFALL = (globalThis.HWFALL = (() => {
  const F = {
      rvK: 0.2,
      on: 1,
    },
    V = () => new THREE.Vector3(),
    UP = new THREE.Vector3(0, 1, 0),
    vA = V(),
    vF = V(),
    vT = V(),
    vS = V(),
    vP = V(),
    vQ = V(),
    vR = V(),
    qA = new THREE.Quaternion(),
    qB = new THREE.Quaternion(),
    qC = new THREE.Quaternion(),
    qD = new THREE.Quaternion();
  const sm = (a, b, x) => smooth(a, b, x);
  function rot(b, ax, an) {
    if (b && Math.abs(an) > 1e-5) {
      rotWorld(b, ax, an);
    }
  }
  function frame(c) {
    let s = Math.sin(c.heading),
      o = Math.cos(c.heading);
    vA.set(-o, 0, s);
    vF.set(s, 0, o);
  }
  function elbAx(up, fo, out) {
    up.getWorldPosition(vT);
    fo.getWorldPosition(vS);
    vS.sub(vT);
    out.crossVectors(vS, vF);
    let l = out.length();
    return l > 1e-3 * vS.length() ? out.multiplyScalar(1 / l) : out.copy(vA);
  }
  function arms(c, fl, ab, el, fr, ar, er) {
    let b = c.bones;
    if (!b.lup || !b.rup) {
      return;
    }
    rot(b.lup, vF, ab);
    rot(b.lup, vA, fl);
    rot(b.rup, vF, -ar);
    rot(b.rup, vA, fr);
    if (el && b.lfore) {
      rot(b.lfore, elbAx(b.lup, b.lfore, vR), el);
    }
    if (er && b.rfore) {
      rot(b.rfore, elbAx(b.rup, b.rfore, vR), er);
    }
  }
  function legs(c, hl, kl, hr, kr, al, ar) {
    let b = c.bones;
    if (!b.lthigh || !b.rthigh) {
      return;
    }
    rot(b.lthigh, vA, hl);
    rot(b.lcalf, vA, -kl);
    rot(b.rthigh, vA, hr);
    rot(b.rcalf, vA, -kr);
    if (al) {
      rot(b.lfoot, vA, al);
    }
    if (ar) {
      rot(b.rfoot, vA, ar);
    }
  }
  function spine(c, a, hd) {
    let b = c.bones;
    rot(b.spine, vA, a * 0.45);
    rot(b.spine1, vA, a * 0.3);
    rot(b.spine2, vA, a * 0.25);
    if (hd) {
      rot(b.neck, vA, hd * 0.5);
      rot(b.head, vA, hd * 0.5);
    }
  }
  // bending only the upper body: hips and legs stay where the feet planner put them (the thighs hang on the lowest spine joint)
  function spineUp(c, a, hd) {
    let b = c.bones;
    rot(b.spine1, vA, a * 0.6);
    rot(b.spine2, vA, a * 0.4);
    if (hd) {
      rot(b.neck, vA, hd * 0.5);
      rot(b.head, vA, hd * 0.5);
    }
  }
  function setPelvis(c, P, Q) {
    let p = c.bones.pelvis,
      a = p.parent;
    a.updateWorldMatrix(true, false);
    p.position.copy(a.worldToLocal(vT.copy(P)));
    a.getWorldQuaternion(qD).invert();
    p.quaternion.copy(qD.multiply(Q));
    p.updateMatrixWorld(true);
  }
  function slq(out, a, b, t, s) {
    let bx = b.x * s,
      by = b.y * s,
      bz = b.z * s,
      bw = b.w * s,
      co = a.x * bx + a.y * by + a.z * bz + a.w * bw,
      ka,
      kb;
    if (co > 0.9995) {
      ka = 1 - t;
      kb = t;
    } else {
      let th = Math.acos(clamp(co, -1, 1)),
        si = Math.sin(th);
      if (si < 1e-4) {
        ka = 1 - t;
        kb = t;
      } else {
        ka = Math.sin((1 - t) * th) / si;
        kb = Math.sin(t * th) / si;
      }
    }
    out.set(a.x * ka + bx * kb, a.y * ka + by * kb, a.z * ka + bz * kb, a.w * ka + bw * kb).normalize();
    return out;
  }
  function faxCache(c) {
    let B = c.bones;
    if (c._fax || !B.lfoot || !B.rfoot) {
      return;
    }
    frame(c);
    c._fax = [B.lfoot, B.rfoot].map(f => vA.clone().applyQuaternion(f.getWorldQuaternion(qD).invert()));
  }
  function gRay(ph, x, y, z) {
    try {
      let h = ph.ray(x, y + 0.6, z, 0, -1, 0, 2.6, GROUPS.STATIC | GROUPS.CAR | GROUPS.PROP);
      return h ? y + 0.6 - h.toi : null;
    } catch (x) {
      return null;
    }
  }
  function ragGuard(rd, e) {
    let rt = rd.t || 0,
      pv = rd.parts.pelvis.body.linvel(),
      sp = Math.hypot(pv.x, pv.y, pv.z),
      cv = (rd.parts.chest || rd.parts.pelvis).body.linvel();
    rd._pst = sp < 0.3 && Math.hypot(cv.x, cv.y, cv.z) < 0.3 ? (rd._pst || 0) + e : 0;
    if ((rd._pst > 1.4 && rt > 2) || (rt > 5 && sp < (rt > 6 ? 2 : 0.6))) { // (a hand that keeps trembling must not hold anybody down for 9 seconds)
      rd.settled = true;
    }
    let dm = rd._dm | 0,
      nd = sp > 3 ? 0 : rt > 3 && sp < 0.8 ? 2 : rt > 1.2 && sp < 1.5 ? Math.max(1, dm) : dm;
    if (nd !== dm) {
      rd._dm = nd;
      for (let p of rd.order) {
        let l = /fore|calf|upper|head/.test(p.key);
        try {
          p.body.setLinearDamping(nd > 1 ? (l ? 2.5 : 1.2) : nd ? (l ? 0.8 : 0.4) : 0.08);
          p.body.setAngularDamping(nd > 1 ? (l ? 6 : 4) : nd ? (l ? 3 : 2.5) : p.key === 'head' ? 2.5 : 1.2);
        } catch (x) {}
      }
    }
    for (let j of rd.joints) {
      if (j._hg === 0) {
        continue;
      }
      if (j._hg === undefined) {
        let h = j.body2().handle,
          p = rd.order.find(p => p.body.handle === h);
        j._hg = p && /calf|fore/.test(p.key) ? 1 : 0;
        if (!j._hg) {
          continue;
        }
      }
      let b1 = j.body1(),
        b2 = j.body2(),
        r1 = b1.rotation(),
        r2 = b2.rotation(),
        f1 = j.frameX1(),
        f2 = j.frameX2();
      qA.set(r1.x, r1.y, r1.z, r1.w).multiply(qB.set(f1.x, f1.y, f1.z, f1.w));
      qC.set(r2.x, r2.y, r2.z, r2.w).multiply(qD.set(f2.x, f2.y, f2.z, f2.w));
      qB.copy(qA).invert().multiply(qC);
      if (qB.w < 0) {
        qB.x = -qB.x;
        qB.w = -qB.w;
      }
      let an = 2 * Math.atan2(qB.x, qB.w),
        d = an < -2 || an > 2.65 ? -1 : an < -0.3 ? 1 : 0;
      if (!d) {
        continue;
      }
      if (an < -2 || an > 2.8 || (an < -0.5 && an >= -2)) {
        let tg = d < 0 ? 2.5 : -0.05,
          t1 = b1.translation(),
          a1 = j.anchor1(),
          a2 = j.anchor2();
        qC.copy(qA)
          .multiply(qB.setFromAxisAngle(vR.set(1, 0, 0), tg))
          .multiply(qD.set(f2.x, f2.y, f2.z, f2.w).invert());
        qB.set(r1.x, r1.y, r1.z, r1.w);
        vP.set(a1.x, a1.y, a1.z)
          .applyQuaternion(qB)
          .add(vQ.set(t1.x, t1.y, t1.z));
        vS.set(a2.x, a2.y, a2.z).applyQuaternion(qC);
        vP.sub(vS);
        b2.setRotation(
          {
            x: qC.x,
            y: qC.y,
            z: qC.z,
            w: qC.w,
          },
          true,
        );
        b2.setTranslation(
          {
            x: vP.x,
            y: vP.y,
            z: vP.z,
          },
          true,
        );
        let w1 = b1.angvel();
        b2.setAngvel(
          {
            x: w1.x,
            y: w1.y,
            z: w1.z,
          },
          true,
        );
        rd._rs = 1;
        continue;
      }
      vR.set(1, 0, 0).applyQuaternion(qA);
      let w1 = b1.angvel(),
        w2 = b2.angvel(),
        rel = (w2.x - w1.x) * vR.x + (w2.y - w1.y) * vR.y + (w2.z - w1.z) * vR.z;
      if (rel * d < 0) {
        let k = -rel;
        b2.setAngvel(
          {
            x: w2.x + vR.x * k,
            y: w2.y + vR.y * k,
            z: w2.z + vR.z * k,
          },
          true,
        );
      }
    }
  }
  function ragFeet(c, e) {
    let rd = c.ragdoll,
      B = c.bones;
    if (!rd || rd.frozen) {
      return;
    }
    rd._rs = 0;
    try {
      ragGuard(rd, e);
    } catch (x) {}
    if (rd._rs) {
      rd.sync(0);
    }
    if (!c._fax || !c._toe || !B.pelvis) {
      return;
    }
    let ph = rd.physics;
    if (!c._tip) {
      c._tip = [c.model.getObjectByName('Bip01_L_Finger22'), c.model.getObjectByName('Bip01_R_Finger22')];
    }
    rd._gt = (rd._gt || 0) - e;
    if (rd._gt <= 0 || !rd._gy) {
      rd._gt = 0.25;
      rd._gy = [];
      for (let o of [B.pelvis, B.lfoot, B.rfoot, B.lhand, B.rhand]) {
        if (o) {
          o.getWorldPosition(vT);
          rd._gy.push(gRay(ph, vT.x, vT.y, vT.z));
        } else {
          rd._gy.push(null);
        }
      }
    }
    let g0 = rd._gy[0];
    if (g0 != null) {
      let lo = 1e9;
      for (let p of rd.order) {
        let col = p.col;
        if (p._hh === undefined) {
          p._hh = col.halfHeight ? col.halfHeight() : 0.1;
          p._r = col.radius ? col.radius() : 0.06;
        }
        let t = p.body.translation(),
          r = p.body.rotation(),
          ay = 1 - 2 * (r.x * r.x + r.z * r.z);
        lo = Math.min(lo, t.y - p._hh * Math.abs(ay) - p._r);
      }
      let lf = clamp(0.045 - (lo - g0), 0, 0.045);
      if (lf > 1e-3) {
        B.pelvis.getWorldPosition(vP);
        vP.y += lf;
        B.pelvis.getWorldQuaternion(qC);
        setPelvis(c, vP, qC);
      }
    }
    for (let i = 0; i < 4; i++) {
      let f = i < 2 ? (i ? B.rfoot : B.lfoot) : i > 2 ? B.rhand : B.lhand,
        t = i < 2 ? c._toe[i] : c._tip[i - 2],
        gy = rd._gy[i + 1];
      if (!f || !t || gy == null) {
        continue;
      }
      f.updateMatrixWorld(true);
      t.getWorldPosition(vS);
      f.getWorldPosition(vT);
      let need = gy + (i < 2 ? 0.018 : 0.03) - vS.y;
      if (need <= 0) {
        continue;
      }
      vS.sub(vT);
      if (i < 2) {
        f.getWorldQuaternion(qD);
        vR.copy(c._fax[i]).applyQuaternion(qD);
      } else {
        vR.crossVectors(vS, UP);
        if (vR.lengthSq() < 0.09 * vS.lengthSq()) {
          (i > 2 ? B.rfore : B.lfore).getWorldPosition(vQ);
          vQ.sub(vT).negate();
          vR.crossVectors(vQ, vS);
        }
        if (vR.lengthSq() < 1e-8) {
          vR.set(1, 0, 0);
        }
        vR.normalize();
      }
      let dy = vQ.crossVectors(vR, vS).y;
      if (dy < 0) {
        vR.negate();
        dy = -dy;
      }
      let an = Math.min(i < 2 ? 0.95 : 1.2, need / Math.max(0.04, dy));
      rot(f, vR, an);
      f.updateMatrixWorld(true);
    }
  }
  const SUP = [
    ['pelvis', 0.11],
    ['spine2', 0.12],
    ['head', 0.1],
    ['lfore', 0.045],
    ['rfore', 0.045],
    ['lcalf', 0.06],
    ['rcalf', 0.06],
  ];
  function lowest(c) {
    let b = c.bones,
      m = 1e9;
    for (let [k, r] of SUP) {
      if (b[k]) {
        m = Math.min(m, b[k].getWorldPosition(vT).y - r);
      }
    }
    for (let i = 0; i < 2; i++) {
      let f = i ? b.rfoot : b.lfoot,
        t = c._toe && c._toe[i];
      if (f) {
        m = Math.min(m, f.getWorldPosition(vT).y - 0.105);
      }
      if (t) {
        m = Math.min(m, t.getWorldPosition(vT).y - 0.012);
      }
      let h = i ? b.rhand : b.lhand,
        a = i ? b.rfore : b.lfore;
      if (h && a) {
        h.getWorldPosition(vS);
        a.getWorldPosition(vT);
        m = Math.min(m, vS.y - 0.025, vS.y + (vS.y - vT.y) * 0.35 - 0.012);
      }
    }
    return m;
  }
  function lift(c, d) {
    let p = c.bones.pelvis;
    p.getWorldPosition(vP);
    vP.y += d;
    p.getWorldQuaternion(qC);
    setPelvis(c, vP, qC);
  }
  const KB = [
      [0, 1.5, -0.3, 0, 0, 0.1, 0.1, 0.1, 0.15, 0, 0, 0, 0.3, 0.2, 0, 0.3, 0.2],
      [0.2, 0.9, -0.3, -0.35, -0.2, 0.7, 0.35, 0.6, 0.25, 0, 0, 0.25, 0.3, 0.5, -0.3, 0.5, 0.3],
      [0.38, 0.55, -0.28, -0.5, -0.15, 1.9, 2.5, 1.75, 2.4, 0.2, 0.2, 0.4, 0.25, 0.6, 0.1, 0.45, 0.4],
      [0.56, -0.25, -0.14, -0.4, 0.1, 2.05, 2.35, 1.95, 2.3, 1, 1, 0.9, 0.2, 0.5, 0.7, 0.25, 0.45],
      [0.78, -0.42, -0.04, -0.2, 0.1, 1.4, 1.6, 1.3, 1.5, 0.9, 0.9, 0.5, 0.15, 0.4, 0.45, 0.2, 0.35],
      [1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    ],
    KF = [
      [0, -1.5, -0.1, 0, 0.1, 0.05, 0.1, 0.05, 0.1, 0, 0, 0.5, 0.35, 0.3, 0.5, 0.35, 0.3],
      [0.24, -1.3, -0.1, 0.22, 0.35, 0.15, 0.3, 0.3, 0.6, 0, 0, 1.3, 0.2, 0.15, 1.3, 0.2, 0.15],
      [0.44, -1.24, -0.16, -0.1, 0.3, 1.3, 1.75, 1.7, 2.1, 0.5, 0.4, 1.3, 0.15, 0.1, 1.3, 0.15, 0.1],
      [0.62, -0.8, -0.12, -0.3, 0.25, 1.9, 2.1, 1.6, 1.8, 0.9, 0.7, 0.8, 0.15, 0.3, 1, 0.15, 0.2],
      [0.8, -0.38, -0.05, -0.25, 0.12, 1.4, 1.6, 1.3, 1.5, 0.9, 0.9, 0.5, 0.15, 0.4, 0.45, 0.2, 0.35],
      [1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    ];
  function keyAt(K, u, out) {
    let i = 0;
    for (; i < K.length - 2 && u > K[i + 1][0]; i++);
    let a = K[i],
      b = K[i + 1],
      p = K[i - 1] || a,
      n = K[i + 2] || b,
      h = b[0] - a[0],
      s = clamp((u - a[0]) / h, 0, 1),
      s2 = s * s,
      s3 = s2 * s;
    for (let j = 1; j < a.length; j++) {
      let m0 = i > 0 ? ((b[j] - p[j]) / (b[0] - p[0])) * h : 0,
        m1 = i + 2 < K.length ? ((n[j] - a[j]) / (n[0] - a[0])) * h : 0;
      out[j] = (2 * s3 - 3 * s2 + 1) * a[j] + (s3 - 2 * s2 + s) * m0 + (-2 * s3 + 3 * s2) * b[j] + (s3 - s2) * m1;
    }
    return out;
  }
  const KV = new Array(17).fill(0);
  function guInit(c, cap, P0, Q0, rd) {
    let back = 1;
    if (c._hwFL) {
      vT.copy(c._hwFL).applyQuaternion(Q0);
      back = vT.y >= 0;
    }
    if (!back) {
      c.heading += Math.PI;
      c.root.rotation.y = c.heading;
    }
    frame(c);
    let sh = back ? 0.3 : 0.1,
      S = new THREE.Vector3(vF.x * sh, 0, vF.z * sh);
    try {
      let h = rd && rd.physics && rd.physics.ray(P0.x, P0.y + 0.25, P0.z, vF.x, 0, vF.z, sh + 0.35, GROUPS.STATIC | GROUPS.CAR | GROUPS.PROP);
      if (h) {
        S.set(0, 0, 0);
      }
    } catch (e) {}
    if (S.lengthSq() > 0) {
      c.root.position.add(S);
      c.root.updateMatrixWorld(true);
    }
    return {
      gu: 1,
      t: 0,
      dur: back ? 1.75 : 1.6,
      back,
      K: back ? KB : KF,
      cap,
      P0: P0.clone(),
      Q0: Q0.clone(),
      shift: S,
      base: null,
      gy: c.root.position.y,
    };
  }
  function guSnap(c) {
    let b = c.blend,
      B = c.bones;
    if (!b.base) {
      b.base = Object.keys(B)
        .filter(k => B[k])
        .map(k => [B[k], new THREE.Quaternion(), new THREE.Vector3()]);
    }
    for (let [o, q, p] of b.base) {
      q.copy(o.quaternion);
      p.copy(o.position);
    }
  }
  function guPose(c, e) {
    let b = c.blend,
      B = c.bones;
    if (!b.base) {
      guSnap(c);
    }
    for (let [o, q, p] of b.base) {
      o.quaternion.copy(q);
      o.position.copy(p);
    }
    c.root.updateMatrixWorld(true);
    frame(c);
    let u = clamp(b.t / b.dur, 0, 1),
      k = keyAt(b.K, u, KV),
      w = sm(0, 0.42, b.t),
      wp = sm(0.04, 0.6, b.t),
      ew = sm(0.84, 1, u);
    B.pelvis.getWorldPosition(vQ);
    B.pelvis.getWorldQuaternion(qB);
    let ax = vQ.x,
      az = vQ.z,
      ay = vQ.y;
    spine(c, k[3], k[4]);
    legs(c, k[5], k[6], k[7], k[8], 0, 0);
    arms(c, k[11], k[12], k[13], k[14], k[15], k[16]);
    qA.setFromAxisAngle(vA, k[1]).multiply(qB);
    let R = c.root.position;
    vP.set(R.x + vF.x * k[2], ay, R.z + vF.z * k[2]);
    setPelvis(c, vP, qA);
    for (let i = 0; i < 2; i++) {
      let f = i ? B.rfoot : B.lfoot,
        a = k[9 + i],
        t = c._toe && c._toe[i];
      if (!f || !t || a <= 0) {
        continue;
      }
      t.getWorldPosition(vS);
      f.getWorldPosition(vT);
      vS.sub(vT);
      let l = vS.length() || 1,
        d = vS.dot(vF),
        pit = Math.atan2(vS.y, Math.abs(d)),
        th = clamp(-pit * Math.sign(d), -0.8, 0.8) * a * 0.9 * sm(0.2, 0.5, Math.abs(d) / l);
      rot(f, vA, th);
    }
    let lo = lowest(c),
      gy = c.root.position.y;
    vP.y += (gy - lo) * (1 - ew) + (ay - vP.y) * ew;
    vP.x += (ax - vP.x) * ew;
    vP.z += (az - vP.z) * ew;
    qA.slerp(qB, ew);
    setPelvis(c, vP, qA);
    if (wp < 1) {
      for (let r of b.cap) {
        let [o, q] = r,
          tq = o.quaternion;
        if (o === B.pelvis) {
          continue;
        }
        if (r[2]) {
          if (r[3].dot(tq) < 0) {
            r[2] = -r[2];
          }
        } else {
          r[2] = q.dot(tq) < 0 ? -1 : 1;
          r[3] = new THREE.Quaternion();
        }
        r[3].copy(tq);
        slq(tq, q, tq, w, r[2]);
      }
      vS.lerpVectors(b.P0, vP, wp);
      if (b.ps) {
        if (b.pq.dot(qA) < 0) {
          b.ps = -b.ps;
        }
      } else {
        b.ps = b.Q0.dot(qA) < 0 ? -1 : 1;
        b.pq = new THREE.Quaternion();
      }
      b.pq.copy(qA);
      slq(qC, b.Q0, qA, wp, b.ps);
      setPelvis(c, vS, qC);
      c.root.updateMatrixWorld(true);
    }
    legFloor(c, gy, 1 - sm(0.3, 0.5, u));
    lo = lowest(c);
    let dd = gy - lo;
    if (dd > 0.003) {
      lift(c, dd);
    } else {
      if (dd < -0.003) {
        lift(c, dd * (1 - ew));
      }
    }
    c.root.updateMatrixWorld(true);
    props(c, b, u, gy);
    c.lookW = 0;
    c._pw = 0;
    c.dip = 0;
    c.air = 0;
    c._sw = 0;
  }
  // Nobody gets up without his hands: they stay where they were put on the ground until the arm is too short. From the front both of them, from the back the right one, behind him
  const mX = V(), mY = V(), mZ = V(), mP = V(), mT = V(), mM = new THREE.Matrix4();
  function props(c, b, u, gy) {
    for (let i = b.back ? 1 : 0; i < 2; i++) {
      const w = b.back ? sm(0.08, 0.17, u) * (1 - sm(0.36, 0.5, u)) : sm(0.08, 0.2, u) * (1 - sm(i ? 0.56 : 0.46, i ? 0.7 : 0.6, u)),
        up = i ? c.bones.rup : c.bones.lup, fore = i ? c.bones.rfore : c.bones.lfore, hand = i ? c.bones.rhand : c.bones.lhand, s = i ? 1 : -1;
      if (w < 0.01 || !up || !fore || !hand) continue;
      const H = b.hands || (b.hands = [null, null]); up.getWorldPosition(mP);
      if (!H[i]) { H[i] = b.back ? c.bones.pelvis.getWorldPosition(V()).addScaledVector(vA, 0.3).addScaledVector(vF, -0.3) : mP.clone().addScaledVector(vA, 0.07 * s).addScaledVector(vF, 0.1); H[i].y = gy + 0.07; }
      mX.copy(vF).multiplyScalar(b.back ? -0.6 : 1).addScaledVector(vA, b.back ? 0.8 : -0.25 * s).normalize(); mY.set(0, -1, 0); mZ.crossVectors(mX, mY); mM.makeBasis(mX, mY, mZ); mT.copy(H[i]).addScaledVector(mX, -0.06); // (the wrist is behind the middle of the palm)
      mP.addScaledVector(vA, 0.35 * s).addScaledVector(vF, -0.4); solveTwoBone(up, fore, hand, mT, mP, w); c.root.updateMatrixWorld(true);
      hand.parent.getWorldQuaternion(qD).invert(); hand.quaternion.slerp(qD.multiply(qC.setFromRotationMatrix(mM)), w); hand.updateMatrixWorld(true);
    }
  }
  function legFloor(c, gy, wt) {
    if (wt < 0.01) {
      return;
    }
    let B = c.bones;
    for (let i = 0; i < 2; i++) {
      let th = i ? B.rthigh : B.lthigh,
        ca = i ? B.rcalf : B.lcalf,
        ft = i ? B.rfoot : B.lfoot,
        to = c._toe && c._toe[i];
      if (!th || !ca || !ft) {
        continue;
      }
      th.getWorldPosition(vQ);
      let lo = 1e9;
      for (let [o, r] of [
        [ca, 0.06],
        [ft, 0.105],
        [to, 0.012],
      ]) {
        if (!o) {
          continue;
        }
        o.getWorldPosition(vT);
        let y = vT.y - r;
        if (y < lo) {
          lo = y;
          vS.copy(vT);
        }
      }
      if (lo >= gy) {
        continue;
      }
      vS.sub(vQ);
      let fw = vS.dot(vF),
        an = Math.atan2(gy - lo, Math.max(0.2, Math.hypot(vS.x, vS.z))) * wt;
      rot(th, vA, fw >= 0 ? an : -an);
    }
  }
  function guEnd(c) {
    let b = c.blend;
    if (b.t >= b.dur) {
      c.blend = null;
    }
  }
  function airPose(c, e) {
    let d = c._fd || 0,
      a = c.air || 0,
      tm = sm(0.8, 2.2, d) * a,
      tl = sm(3.2, 6.5, d) * a;
    c._wm = damp(c._wm || 0, tm * (1 - tl), tm > (c._wm || 0) ? 7 : 10, e);
    c._wl = damp(c._wl || 0, tl, tl > (c._wl || 0) ? 3 : 10, e);
    let m = c._wm,
      l = c._wl;
    if (m < 0.005 && l < 0.005) {
      return;
    }
    frame(c);
    let p = (c._fpA = (c._fpA || 0) + e * 7.2),
      S = Math.sin;
    spineUp(c, -0.12 * m + 0.18 * l, -0.1 * m - 0.18 * l);
    let T = Math.PI; // (the short jump pose is part of entities/characters.js and fades out as this one comes in)
    legs(
      c,
      0.28 * m + (0.35 + 0.5 * S(p * 0.8)) * l,
      0.45 * m + (0.75 + 0.55 * S(p * 0.8 + 1.3)) * l,
      0.28 * m + (0.35 + 0.5 * S(p * 0.8 + T)) * l,
      0.45 * m + (0.75 + 0.55 * S(p * 0.8 + T + 1.3)) * l,
      0.25 * m,
      0.25 * m,
    );
    arms(
      c,
      0.35 * m + (1.25 + 1.05 * S(p)) * l,
      1.05 * m + (0.85 + 0.35 * S(p * 0.5 + 1)) * l,
      0.45 * m + (0.5 + 0.35 * S(p + 2)) * l,
      0.35 * m + (1.25 + 1.05 * S(p + Math.PI)) * l,
      1.05 * m + (0.85 + 0.35 * S(p * 0.5 + 2.6)) * l,
      0.45 * m + (0.5 + 0.35 * S(p + 2 + Math.PI)) * l,
    );
  }
  function landPose(c, e) {
    let L = c._land;
    L.t += e;
    let u = L.t / L.dur;
    if (u >= 1) {
      c._land = null;
      return;
    }
    frame(c);
    let v = sm(0, 0.12, u) * (1 - sm(0.3, 1, u)),
      k = L.k * v;
    c.dip = Math.max(c.dip || 0, (0.4 + 1.1 * (L.k - 0.45)) * (1 - sm(0.12, 0.75, u)));
    spineUp(c, -0.55 * k, 0.25 * k);
    arms(c, 0.4 * k, 0.6 * k, 0.5 * k, (L.hand ? 1 : 0.4) * k, (L.hand ? 0.15 : 0.6) * k, (L.hand ? 0.1 : 0.5) * k);
  }
  function rollPose(c, e) {
    let R = c._roll;
    R.t += e;
    let u = R.t / R.dur;
    if (u >= 1) {
      c._roll = null;
      return;
    }
    frame(c);
    let w = Math.sin(Math.PI * sm(0, 1, u)),
      th = -2 * Math.PI * sm(0.1, 0.88, u),
      B = c.bones;
    spine(c, -0.95 * w, -0.55 * w);
    legs(c, 1.9 * w, 2.3 * w, 1.75 * w, 2.2 * w, 0, 0);
    arms(c, 1.05 * w, 0.15 * w, 1.7 * w, 1.05 * w, 0.15 * w, 1.7 * w);
    B.pelvis.getWorldPosition(vQ);
    B.spine2.getWorldPosition(vS);
    vS.sub(vQ).multiplyScalar(0.45).add(vQ);
    qA.setFromAxisAngle(vA, th);
    B.pelvis.getWorldQuaternion(qB);
    qB.premultiply(qA);
    vP.copy(vQ).sub(vS).applyQuaternion(qA).add(vS);
    setPelvis(c, vP, qB);
    let lo = lowest(c),
      gy = c.root.position.y,
      cw = sm(0.04, 0.22, u) * (1 - sm(0.8, 1, u));
    if (lo < gy || cw > 0) {
      lift(c, (gy - lo) * Math.max(cw, lo < gy ? 1 : 0));
    }
  }
  function stbPose(c, e) {
    let S = c._stb;
    S.t += e;
    let u = S.t / S.dur;
    if (u >= 1) {
      c._stb = null;
      return;
    }
    let v = sm(0, 0.16, u) * (1 - sm(0.28, 1, u)),
      k = S.k * v;
    if (k < 0.002) {
      return;
    }
    frame(c);
    vR.set(S.z, 0, -S.x);
    let th = 0.38 * k;
    rot(c.bones.spine1, vR, th * 0.6);
    rot(c.bones.spine2, vR, th * 0.4);
    rot(c.bones.head, vR, -th * 0.45);
    arms(c, 0.3 * k, 0.85 * k, 0.6 * k, 0.3 * k, 0.85 * k, 0.6 * k);
  }
  const P = Character.prototype,
    oU = P.update,
    oS = P.startRagdoll,
    oE = P.endRagdoll,
    oB = P.applyBlend;
  P.startRagdoll = function (e, t, n, r) {
    if (!this.ragdoll) {
      if (!this._hwFL && this.bones.pelvis) {
        this.root.updateMatrixWorld(true);
        this.bones.pelvis.getWorldQuaternion(qA).invert();
        this._hwFL = new THREE.Vector3(Math.sin(this.heading), 0, Math.cos(this.heading)).applyQuaternion(qA);
      }
      this.blend = null;
      this._stb = this._roll = this._land = null;
      this._wm = this._wl = 0;
    }
    return oS.call(this, e, t, n, r);
  };
  P.endRagdoll = function (gy) {
    let rd = this.ragdoll;
    if (!rd) {
      return;
    }
    let B = this.bones,
      cap = [];
    for (let k in B) {
      if (B[k]) {
        cap.push([B[k], B[k].quaternion.clone()]);
      }
    }
    let P0 = B.pelvis.getWorldPosition(new THREE.Vector3()),
      Q0 = B.pelvis.getWorldQuaternion(new THREE.Quaternion());
    oE.call(this, gy);
    if (!F.on) {
      return;
    }
    this.blend = guInit(this, cap, P0, Q0, rd);
    this.lookW = 0;
    this.dip = 0;
    this.air = 0;
    this._pw = 0;
  };
  P.applyBlend = function (e) {
    let b = this.blend;
    if (!b.gu) {
      return oB.call(this, e);
    }
    b.t += e;
    guSnap(this);
  };
  P.update = function (e, t) {
    oU.call(this, e, t);
    if (this.ragdoll && F.on) ragFeet(this, e);
  };
  // falls, landings, getting up: on top of the finished pose, before it is softened (entities/characters.js)
  LAYERS.push((c, e) => falling.call(c, e));
  function falling(e) {
    if (F.on && !this.blend && !this.drive) {
      faxCache(this);
    }
    let b = this.blend;
    if (b && b.gu) {
      guPose(this, e);
      guEnd(this);
      return;
    }
    if (this.drive) {
      this._stb = this._roll = this._land = null;
      this._wm = this._wl = 0;
      return;
    }
    if (!this._hwFL && this.bones.pelvis && !this.gesture && this.root.visible) {
      this.bones.pelvis.getWorldQuaternion(qA).invert();
      this._hwFL = new THREE.Vector3(Math.sin(this.heading), 0, Math.cos(this.heading)).applyQuaternion(qA);
    }
    if (!F.on) {
      return;
    }
    let ch = 0;
    if (this.air > 0.005 || this._wm > 0.005 || this._wl > 0.005) {
      airPose(this, e);
      ch = 1;
    }
    if (this._land) {
      landPose(this, e);
      ch = 1;
    }
    if (this._roll) {
      rollPose(this, e);
      ch = 1;
    }
    if (this._stb) {
      stbPose(this, e);
      ch = 1;
    }
    if (ch) {
      this.root.updateMatrixWorld(true);
    }
  }
  const water = (x, z) => {
    try {
      let W = HWX.water;
      if (W && W.isWater) {
        return W.isWater(x, z);
      }
    } catch (e) {}
    return x > MAP.shoreX;
  };
  F.dmg = v => (v < 10.5 ? 0 : 2.2 * Math.pow(v - 10.5, 1.5));
  F.landQ = (p, g) => {
    if (p.vy < -4 && g.state === 'play') {
      g.audio.play('footland', { pos: p.renderPos, vol: Math.min(1, -p.vy / 14) });
      g.cam.shake(Math.min(0.45, (-p.vy - 4) * 0.05));
    }
    let y = p.body.translation().y;
    if (p.vy < -4) {
      p._hwL = {
        v: -p.vy,
        vx: p.vel.x,
        vz: p.vel.z,
        d: (p._apx ?? y) - y,
      };
    }
  };
  F.land = (p, Lq) => {
    let g = p.g,
      c = p.c,
      v = Lq.v,
      hs = Math.hypot(Lq.vx, Lq.vz),
      x = p.renderPos.x,
      z = p.renderPos.z;
    F.last = {
      v,
      hs,
      d: Lq.d,
      kind: 'soft',
      dmg: 0,
    };
    if (v < 7.5 || water(x, z) || p.state !== 'foot') {
      return;
    }
    let dm = F.dmg(v);
    if (v >= 13 || dm >= p.health) {
      F.last.kind = 'ragdoll';
      F.last.dmg = dm;
      F.rvK = -0.3;
      let a = p.heading + Math.PI + (Math.random() - 0.5) * 2.2,
        im = 34 + Math.min(20, v * 1.2);
      p.knockDown(
        new THREE.Vector3(Lq.vx * 0.7 + Math.sin(a) * 1.2, -2, Lq.vz * 0.7 + Math.cos(a) * 1.2),
        new THREE.Vector3(Math.sin(a) * im + Lq.vx * 3, 0, Math.cos(a) * im + Lq.vz * 3),
        dm,
      );
      F.rvK = 0.2;
      g.audio.play('bodyhit', {
        pos: p.renderPos,
        vol: Math.min(1, v / 16),
      });
      return;
    }
    if (hs > 4.2 && v >= 8.5) {
      dm *= 0.5;
      F.last.kind = 'roll';
      let sp = clamp(hs * 0.75, 2.6, 5.2);
      p.heading = Math.atan2(Lq.vx, Lq.vz);
      c._roll = {
        t: 0,
        dur: 0.82,
      };
      c._land = null;
      p._lock = 0.66;
      p._lv = {
        x: (Lq.vx / hs) * sp,
        z: (Lq.vz / hs) * sp,
        k: 1.2,
      };
    } else {
      let k = sm(7.5, 12, v);
      F.last.kind = v >= 10.5 ? 'hard' : 'medium';
      c._land = {
        t: 0,
        dur: v >= 10.5 ? 1 : 0.65,
        k: 0.45 + 0.55 * k,
        hand: v >= 10.5,
      };
      c.dip = Math.max(c.dip || 0, 0.6 + 0.65 * k);
      p._lock = v >= 10.5 ? 0.55 : 0.08 + 0.12 * k;
      p._lv = {
        x: Lq.vx * 0.25,
        z: Lq.vz * 0.25,
        k: 6,
      };
    }
    F.last.dmg = dm;
    if (dm > 0.5) {
      p.damage(dm, null, null, 'fall');
    }
  };
  F.exitRoll = (p, o, i) => {
    let c = p.c,
      x = o.x,
      z = o.z,
      h = Math.hypot(x, z);
    if (h < 0.5 || !F.on) {
      return;
    }
    if (i > 7) {
      p.heading = Math.atan2(x, z);
      c.heading = p.heading;
      c.root.rotation.y = p.heading;
      c._roll = {
        t: 0,
        dur: 0.82,
      };
      p._lock = 0.7;
      let sp = clamp(h * 0.5, 3, 5.5);
      p._lv = {
        x: (x / h) * sp,
        z: (z / h) * sp,
        k: 1.5,
      };
    } else {
      F.stumble(c, x, z, sm(3, 7, i));
      p._lock = 0.35;
      p._lv = {
        x: x * 0.45,
        z: z * 0.45,
        k: 4,
      };
    }
  };
  F.stumble = (c, x, z, k, dur = 0.62) => {
    let l = Math.hypot(x, z);
    if (l < 1e-4 || c.ragdoll || c.drive || c.blend) {
      return;
    }
    let S = c._stb;
    if (S && S.t < 0.25) {
      S.x = x / l;
      S.z = z / l;
      S.k = Math.max(S.k, k);
      return;
    }
    c._stb = {
      t: 0,
      dur,
      x: x / l,
      z: z / l,
      k: clamp(k, 0, 1),
    };
    c.dip = Math.max(c.dip || 0, 0.3 * k);
  };
  HWX.pIn.push((p, e) => {
    if (p.state !== 'foot') {
      p._lock = 0;
      return false;
    }
    let b = p.c.blend;
    if (b && b.gu && b.t < b.dur * 0.8) {
      p.vel.set(0, 0, 0);
      p.aiming = false;
      p.turnRate = 0;
      return true;
    }
    if (p._lock > 0 && p._lv) {
      p._lock -= e;
      let d = Math.exp(-p._lv.k * e);
      p._lv.x *= d;
      p._lv.z *= d;
      p.vel.x = p._lv.x;
      p.vel.z = p._lv.z;
      p.aiming = false;
      p.turnRate = 0;
      return true;
    }
    return false;
  });
  HWX.pUpd.push((p, e) => {
    let c = p.c;
    if (p.state === 'foot') {
      let y = p.curP.y;
      p._apx = p.grounded ? y : Math.max(p._apx ?? y, y);
      c._fd = p.grounded ? 0 : p._apx - y;
      if (p._hwL) {
        F.land(p, p._hwL);
        p._hwL = null;
      }
    } else {
      c._fd = 0;
      p._hwL = null;
      p._apx = undefined;
    }
    return false;
  });
  const hb = Player.prototype.hitByCar;
  Player.prototype.hitByCar = function (e, t) {
    let s = this.state;
    hb.call(this, e, t);
    if (s === 'foot' && this.state === 'foot' && F.on) {
      let x = this.vel.x,
        z = this.vel.z,
        l = Math.hypot(x, z);
      F.stumble(this.c, x, z, sm(1.5, 6, l));
      this._lock = Math.max(this._lock || 0, 0.32);
      this._lv = {
        x,
        z,
        k: 4,
      };
    }
  };
  const og = Player.prototype.getUp;
  Player.prototype.getUp = function () {
    og.call(this);
    let b = this.c.blend;
    if (b && b.gu && b.shift && b.shift.lengthSq() > 0) {
      vT.copy(this.renderPos).add(b.shift);
      const q = this.roomFor(vT.x, vT.y, vT.z); // not into the car or wall one lies beside
      if (q) vT.set(q[0], q[1] + 0.02, q[2]);
      this.teleport(vT, this.heading);
    }
  };
  const pu = Ped.prototype.update,
    pk = Ped.prototype.knockDown;
  Ped.prototype.knockDown = function (e, t) {
    if (F.on && !t && e && this.alive && this.state !== 'down' && this.state !== 'dead') {
      let h = Math.hypot(e.x, e.z);
      if (h < 4.1 && h > 0.05) {
        if (e.y < h * 0.45) {
          this.health = Math.min(100, this.health + (h / 0.9) * 4.5);
        }
        F.stumble(this.c, e.x, e.z, sm(0.8, 3.6, h));
        this._sv = {
          x: e.x * 0.75,
          z: e.z * 0.75,
          t: 0.5,
        };
        if (this.role === 'civ' && this.flee) {
          this.flee(this.pos.clone().addScaledVector(vT.set(e.x, 0, e.z).normalize(), -3), 6);
        }
        return;
      }
    }
    return pk.call(this, e, t);
  };
  Ped.prototype.update = function (e) {
    let c = this.c,
      b = c.blend,
      G = this.sys && this.sys.g;
    if (
      this.alive &&
      this.state !== 'down' &&
      this.state !== 'dead' &&
      !(G && G.vehicleHitting && ((b && b.gu) || (this._sv && this._sv.t > 0)) && G.vehicleHitting(this.pos, 0.3, null))
    ) {
      if (b && b.gu && b.t < b.dur) {
        if (!b._pf) {
          b._pf = 1;
          if (b.shift) {
            this.pos.x += b.shift.x;
            this.pos.z += b.shift.z;
          }
        }
        this.t += e;
        this.speed = 0;
        c.speed = 0;
        c.look = null;
        this.setPose();
        c.update(e);
        return;
      }
      let s = this._sv;
      if (s && s.t > 0) {
        s.t -= e;
        let d = Math.exp(-3.5 * e);
        s.x *= d;
        s.z *= d;
        this.pos.x += s.x * e;
        this.pos.z += s.z * e;
        this.t += e;
        c.speed = Math.hypot(s.x, s.z);
        this.setPose();
        c.update(e);
        return;
      }
    }
    return pu.call(this, e);
  };
  HWX.tick.push((g, e) => {
    let p = g.player;
    if (!F.on || !p || p.state !== 'foot' || p._lock > 0 || (p.c.blend && p.c.blend.gu)) {
      return;
    }
    let sp = Math.hypot(p.vel.x, p.vel.z),
      rs = p.realSpeed || 0;
    p._bcd = (p._bcd || 0) - e;
    if (sp > 3 && p.grounded && p._bcd <= 0) {
      let R = p.renderPos;
      for (let q of g.peds.list) {
        if (!q.alive || q.state === 'down' || q.state === 'dead' || (q._sv && q._sv.t > 0)) {
          continue;
        }
        let x = q.pos.x - R.x,
          z = q.pos.z - R.z,
          d = Math.hypot(x, z);
        if (d > 0.8 || d < 1e-3 || Math.abs(q.pos.y - R.y) > 1) {
          continue;
        }
        if ((x * p.vel.x + z * p.vel.z) / (d * sp) < 0.35) {
          continue;
        }
        let k = sm(3, 6.5, sp);
        F.stumble(q.c, p.vel.x, p.vel.z, 0.45 + 0.5 * k);
        q._sv = {
          x: (p.vel.x / sp) * (1.1 + 1.5 * k),
          z: (p.vel.z / sp) * (1.1 + 1.5 * k),
          t: 0.45,
        };
        if (k > 0.5 && q.role === 'civ' && q.flee) {
          if (HWX.notice) HWX.notice.bump(q, k);
          else q.flee(R.clone(), 5);
        }
        F.stumble(p.c, p.vel.x, p.vel.z, 0.25 + 0.3 * k, 0.5);
        p._lock = 0.18;
        p._lv = {
          x: p.vel.x * 0.45,
          z: p.vel.z * 0.45,
          k: 5,
        };
        p._bcd = 0.9;
        g.audio.play('bodyhit', {
          pos: R,
          vol: 0.25,
        });
        break;
      }
    }
    let pr = p._prs || 0;
    p._prs = rs;
    if (pr > 4.6 && rs < 1.2 && sp > 3.5 && p.grounded && p._bcd <= 0) {
      let v = g.vehicles.nearest(p.renderPos, 2.9, v => !v.dead);
      if (v) {
        let x = p.vel.x,
          z = p.vel.z;
        F.stumble(p.c, -x, -z, 0.75, 0.6);
        p._lock = 0.4;
        p._lv = {
          x: (-x / sp) * 1.4,
          z: (-z / sp) * 1.4,
          k: 5,
        };
        p._bcd = 1.2;
        g.audio.play('bodyhit', {
          pos: p.renderPos,
          vol: 0.3,
        });
      }
    }
  });
  return F;
})());

// starting velocity of one ragdoll part: parts above the hips lead, parts below trail
HWFALL.ragdollVelocity = (body, v, center, bones) => {
  const y = bones.pelvis ? bones.pelvis.getWorldPosition(new THREE.Vector3()).y : center.y,
    k = 1 + HWFALL.rvK * clamp((y - center.y) / 0.6, -1, 1);
  body.setLinvel({ x: v.x * k, y: v.y, z: v.z * k }, true);
};

HWX.falls = HWFALL;

export { HWFALL };
