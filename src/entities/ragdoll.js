import * as THREE from 'three';
import { GROUPS, membership } from '../world/physics.js';
import { HWX } from '../core/hooks.js';

// Physics ragdoll for the Rocketbox skeleton: 11 capsules joined with ball joints (hips, shoulders, spine, neck)
// and hinge joints with limits (knees, elbows). Bones are driven from the bodies each frame.
const PARTS = [
  ['pelvis', 'pelvis', 'spine1', 0.12, null, null],
  ['chest', 'spine1', 'neck', 0.14, 'pelvis', 'ball'],
  ['head', 'head', null, 0.118, 'chest', 'ball'],
  ['lupper', 'lup', 'lfore', 0.05, 'chest', 'ball'],
  ['lfore', 'lfore', 'lhand', 0.045, 'lupper', 'elbow'],
  ['rupper', 'rup', 'rfore', 0.05, 'chest', 'ball'],
  ['rfore', 'rfore', 'rhand', 0.045, 'rupper', 'elbow'],
  ['lthigh', 'lthigh', 'lcalf', 0.075, 'pelvis', 'ball'],
  ['lcalf', 'lcalf', 'lfoot', 0.055, 'lthigh', 'knee'],
  ['rthigh', 'rthigh', 'rcalf', 0.075, 'pelvis', 'ball'],
  ['rcalf', 'rcalf', 'rfoot', 0.055, 'rthigh', 'knee'],
];
const Y = new THREE.Vector3(0, 1, 0);
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _v = new THREE.Vector3();
export const RAGDOLL_BONES = PARTS.map((p) => p[1]);

export class Ragdoll {
  constructor(physics, character, vel, impulse, impulsePoint) {
    let R = physics.R,
      W = physics.world;
    this.physics = physics;
    this.c = character;
    this.parts = {};
    this.joints = [];
    this.hips = [];
    this.hinges = []; // knees and elbows: they buckle and brace for a moment, then go limp
    this.muscle = 1;
    this.t = 0;
    this.still = 0;
    this.settled = false;
    this.frozen = false;
    let b2 = character.bones;
    character.root.updateMatrixWorld(true);
    let fwd = new THREE.Vector3(Math.sin(character.heading), 0, Math.cos(character.heading)),
      right = new THREE.Vector3().crossVectors(fwd, Y).normalize(),
      left = right.clone().negate(),
      info = {},
      // somebody who drops without much speed falls over, not together: the upper body gets a push, the feet stay behind
      sp = Math.hypot(vel.x, vel.z),
      by = sp > 0.3 ? vel : impulse && Math.hypot(impulse.x, impulse.z) > 5 ? impulse : fwd,
      tip = (2 * Math.max(0, 1 - sp / 3.5) * (by === fwd && Math.random() < 0.5 ? -1 : 1)) / (Math.hypot(by.x, by.z) || 1),
      hip = b2.pelvis.getWorldPosition(new THREE.Vector3()).y,
      push = new THREE.Vector3();
    for (let [key, bone, end, r] of PARTS) {
      let bn = b2[bone];
      if (!bn) {
        continue;
      }
      let A = bn.getWorldPosition(new THREE.Vector3()),
        B;
      if (end && b2[end]) {
        B = b2[end].getWorldPosition(new THREE.Vector3());
      } else {
        let nk = b2.neck.getWorldPosition(new THREE.Vector3());
        B = A.clone().add(A.clone().sub(nk).normalize().multiplyScalar(0.22));
      }
      if (key === 'pelvis') {
        let lt = b2.lthigh.getWorldPosition(new THREE.Vector3()),
          rt = b2.rthigh.getWorldPosition(new THREE.Vector3());
        A.lerpVectors(lt, rt, 0.5);
      }
      let len = Math.max(A.distanceTo(B), 0.05),
        dir = B.clone().sub(A).divideScalar(len),
        center = A.clone().add(B).multiplyScalar(0.5),
        q = new THREE.Quaternion().setFromUnitVectors(Y, dir);
      info[key] = {
        A: A,
        B: B,
        dir: dir,
        center: center,
        q: q,
        len: len,
        r: r,
        bone: bn,
      };
      let bd = R.RigidBodyDesc.dynamic()
          .setTranslation(center.x, center.y, center.z)
          .setRotation({
            x: q.x,
            y: q.y,
            z: q.z,
            w: q.w,
          })
          .setLinearDamping(0.08)
          .setAngularDamping(key === 'head' ? 2.5 : 1.2)
          .setCcdEnabled(true),
        body = W.createRigidBody(bd),
        cd = R.ColliderDesc.capsule(Math.max(0.01, len / 2 - r * 0.6), r)
          .setDensity(key === 'pelvis' || key === 'chest' ? 1100 : 950)
          .setFriction(0.9)
          .setRestitution(0.05)
          .setCollisionGroups(membership(GROUPS.RAGDOLL, GROUPS.STATIC | GROUPS.CAR | GROUPS.PROP)),
        col = W.createCollider(cd, body);
      const k = tip * Math.max(-0.5, Math.min(1, (center.y - hip) / 0.6));
      HWX.falls.ragdollVelocity(body, push.set(vel.x + by.x * k, vel.y, vel.z + by.z * k), center, b2);
      let bq = bn.getWorldQuaternion(new THREE.Quaternion()),
        part = {
          key: key,
          body: body,
          col: col,
          bone: bn,
          offQ: q.clone().invert().multiply(bq),
          posOff: null,
        };
      if (key === 'pelvis') {
        part.posOff = bn.getWorldPosition(new THREE.Vector3()).sub(center).applyQuaternion(q.clone().invert());
      }
      this.parts[key] = part;
    }
    for (let [key, , , , parent, joint] of PARTS) {
      if (!parent || !this.parts[key] || !this.parts[parent]) {
        continue;
      }
      let ci = info[key],
        pi = info[parent],
        anchor = ci.A,
        a1 = anchor.clone().sub(pi.center).applyQuaternion(pi.q.clone().invert()),
        a2 = anchor.clone().sub(ci.center).applyQuaternion(ci.q.clone().invert()),
        jd,
        h = joint === 'knee' || joint === 'elbow',
        g = new THREE.Quaternion().setFromAxisAngle(Y, this.c.heading || 0),
        _ = pi.dir.clone().multiplyScalar(key[1] === 't' || key[1] === 'u' ? -1 : 1);
      if (h) {
        let axisW = new THREE.Vector3().crossVectors(pi.dir, ci.dir);
        if (axisW.length() < 0.08) {
          axisW.copy(joint === 'knee' ? left : right);
        } else {
          axisW.normalize();
        }
        g.setFromUnitVectors(new THREE.Vector3(1, 0, 0), axisW);
        jd = R.JointData.revolute(
          {
            x: a1.x,
            y: a1.y,
            z: a1.z,
          },
          {
            x: a2.x,
            y: a2.y,
            z: a2.z,
          },
          {
            x: 1,
            y: 0,
            z: 0,
          },
        );
      } else {
        jd = R.JointData.spherical(
          {
            x: a1.x,
            y: a1.y,
            z: a1.z,
          },
          {
            x: a2.x,
            y: a2.y,
            z: a2.z,
          },
        );
      }
      let j = W.createImpulseJoint(jd, this.parts[parent].body, this.parts[key].body, true);
      try {
        j.setContactsEnabled(false);
      } catch {}
      try {
        j.setLocalFrame1(a1, pi.q.clone().invert().multiply(g));
        j.setLocalFrame2(a2, ci.q.clone().invert().multiply(new THREE.Quaternion().setFromUnitVectors(_, ci.dir)).multiply(g));
        let s = h
          ? [3, -0.05, joint === 'knee' ? 2.4 : 2.5]
          : {
              chest: [3, -0.5, 0.9, 4, -0.6, 0.6, 5, -0.5, 0.5],
              head: [3, -0.7, 0.8, 4, -1, 1, 5, -0.6, 0.6],
              lthigh: [3, -2, 0.45, 4, -0.6, 0.6, 5, -0.15, 0.8],
              rthigh: [3, -2, 0.45, 4, -0.6, 0.6, 5, -0.8, 0.15],
              lupper: [3, -2.9, 0.9, 4, -1.2, 1.2, 5, -0.45, 2.7],
              rupper: [3, -2.9, 0.9, 4, -1.2, 1.2, 5, -2.7, 0.45],
            }[key] || [];
        for (let e = 0; e < s.length; e += 3) {
          j.rawSet.jointSetLimits(j.handle, s[e], s[e + 1], s[e + 2]);
        }
      } catch {}
      if (h) this.hinges.push({ j, knee: joint === 'knee', bend: joint === 'knee' ? 0.35 + Math.random() * 1.1 : 0.9 + Math.random() * 0.9 });
      this.joints.push(j); if (joint === 'ball' && key[1] === 't') this.hips.push(j);
    }
    this.brace(vel, fwd, right, left);
    if (impulse) {
      let tgt = this.parts.chest || this.parts.pelvis,
        p = impulsePoint || tgt.body.translation();
      tgt.body.applyImpulseAtPoint(
        {
          x: impulse.x * 0.6,
          y: impulse.y * 0.6,
          z: impulse.z * 0.6,
        },
        p,
        true,
      );
      this.parts.pelvis.body.applyImpulse(
        {
          x: impulse.x * 0.4,
          y: impulse.y * 0.4,
          z: impulse.z * 0.4,
        },
        true,
      );
    }
    this.order = PARTS.map(p => this.parts[p[0]]).filter(Boolean);
  }

  // nobody falls like a plank: arms fly up and out against the fall, one leg gives way, the trunk curls a little
  brace(vel, fwd, right, left) {
    // a whole limb turns about its root joint; its parts get the speeds that belong to that turn, otherwise the joints would cancel it at once
    const swing = (keys, axis, w) => { const root = this.parts[keys[0]]; if (!root) return; const c = root.body.translation(), q = root.body.rotation(), half = root.col.halfHeight() + root.col.radius() * 0.6; _v.set(0, -half, 0).applyQuaternion(_q.set(q.x, q.y, q.z, q.w)); const px = c.x + _v.x, py = c.y + _v.y, pz = c.z + _v.z; _a.copy(axis).multiplyScalar(w); for (const key of keys) { const p = this.parts[key]; if (!p) continue; const t = p.body.translation(), l = p.body.linvel(), g = p.body.angvel(); _b.set(t.x - px, t.y - py, t.z - pz); _v.crossVectors(_a, _b); p.body.setLinvel({ x: l.x + _v.x, y: l.y + _v.y, z: l.z + _v.z }, true); p.body.setAngvel({ x: g.x + _a.x, y: g.y + _a.y, z: g.z + _a.z }, true); } };
    const k = Math.min(1, 0.4 + Math.hypot(vel.x, vel.z) * 0.1), r = Math.random, L = ['lupper', 'lfore'], R = ['rupper', 'rfore'], s = r() < 0.5, A = ['lthigh', 'lcalf'], B = ['rthigh', 'rcalf'];
    swing(L, fwd, (4 + 3.5 * r()) * k); swing(R, fwd, -(4 + 3.5 * r()) * k); swing(L, right, (3 + 5 * r()) * k); swing(R, right, (3 + 5 * r()) * k); // arms up and out
    swing(s ? A : B, right, (3.5 + 2 * r()) * k); swing(s ? B : A, right, (0.8 + r()) * k); swing(['chest', 'head', ...L, ...R], left, (1 + 1.2 * r()) * k); // one knee comes up, the trunk curls
    this.tense(1);
  }
  tense(m) { this.muscle = m; for (const h of this.hinges) { try { h.j.configureMotorPosition(h.bend, m === 1 ? (h.knee ? 170 : 110) : m === 0.4 ? 30 : 0, m === 1 ? 14 : m === 0.4 ? 6 : 2.2); } catch (x) { /* older engine: stays limp */ } } }

  // nobody stays curled up like a ball: who lies folded over his legs rolls onto the side and stretches out
  unfold() {
    this.rolls = (this.rolls || 0) + 1; const P = this.parts, h = P.head, a = P.lcalf, b = P.rcalf; if (!h || !a || !b) return;
    const H = h.body.translation(), far = (p) => { const t = p.body.translation(); return Math.hypot(t.x - H.x, t.y - H.y, t.z - H.z); }; if (Math.max(far(a), far(b)) > 0.95) return;
    const c = P.chest.body.translation(), q = P.pelvis.body.translation(), v = P.pelvis.body.linvel(), l = Math.hypot(c.x - q.x, c.z - q.z) || 1, s = Math.random() < 0.5 ? 1.5 : -1.5; if (Math.hypot(v.x, v.y, v.z) > 2.5) return;
    for (const k of ['pelvis', 'chest', 'head']) { const p = P[k].body, w = p.linvel(); p.setLinvel({ x: w.x + (s * (c.z - q.z)) / l, y: w.y + 1, z: w.z - (s * (c.x - q.x)) / l }, true); }
    this.stretch(60, 8); this.slack = this.t + 2;
  }
  stretch(k, d) { try { for (const g of this.hinges) if (g.knee) g.j.configureMotorPosition(0.35, k, d); for (const j of this.hips) j.rawSet.jointConfigureMotorPosition(j.handle, 3, -0.1, k, d); } catch (x) { /* older engine: it only rolls */ } }

  impulse(imp, part = 'chest') {
    const p = this.parts[part] || this.parts.pelvis; if (!p || this.frozen) return;
    p.body.applyImpulse({ x: imp.x, y: imp.y, z: imp.z }, true);
  }

  pelvisPos(out = new THREE.Vector3()) { const t = this.parts.pelvis.body.translation(); return out.set(t.x, t.y, t.z); }
  headPos(out = new THREE.Vector3()) { const p = this.parts.head || this.parts.chest; const t = p.body.translation(); return out.set(t.x, t.y, t.z); }

  // drive the skeleton from the bodies
  sync(dt = 1 / 60) {
    if (this.frozen) {
      return;
    }
    this.t += dt;
    if (this.muscle === 1 && this.t > 0.38) this.tense(0.4);
    else if (this.muscle === 0.4 && this.t > 0.95) this.tense(0);
    if (this.slack && this.t > this.slack) { this.slack = 0; this.stretch(0, 2.2); }
    if (this.t > (this.rolls ? 2.1 : 1.2) && (this.rolls || 0) < 2) this.unfold();
    let maxV = 0;
    for (let p of this.order) {
      let t = p.body.translation(),
        r = p.body.rotation();
      _q.set(r.x, r.y, r.z, r.w);
      let lv = p.body.linvel();
      {
        let P = this.order[0].body.linvel(),
          x = lv.x - P.x,
          y = lv.y - P.y,
          z = lv.z - P.z,
          m = Math.hypot(x, y, z),
          w = p.body.angvel(),
          W = Math.hypot(w.x, w.y, w.z);
        if (m > 8) {
          m = 8 / m;
          p.body.setLinvel(
            {
              x: P.x + x * m,
              y: P.y + y * m,
              z: P.z + z * m,
            },
            true,
          );
        }
        if (W > (p.key === 'pelvis' || p.key === 'chest' ? 8 : 16)) {
          W = (p.key === 'pelvis' || p.key === 'chest' ? 8 : 16) / W;
          p.body.setAngvel(
            {
              x: w.x * W,
              y: w.y * W,
              z: w.z * W,
            },
            true,
          );
        }
      }
      maxV = Math.max(maxV, Math.abs(lv.x) + Math.abs(lv.y) + Math.abs(lv.z));
      let wq = _q2.copy(_q).multiply(p.offQ),
        bone = p.bone,
        parent = bone.parent;
      parent.updateWorldMatrix(true, false);
      if (p.posOff) {
        _v.copy(p.posOff)
          .applyQuaternion(_q)
          .add(_a.set(t.x, t.y, t.z));
        bone.position.copy(parent.worldToLocal(_v));
      }
      parent.getWorldQuaternion(_q).invert();
      bone.quaternion.copy(_q.multiply(wq));
      bone.updateMatrixWorld(true);
    }
    if (maxV < 0.35) {
      this.still += dt;
    } else {
      this.still = 0;
    }
    if ((this.still > 1.2 && this.t > 1.5) || this.t > 9) {
      this.settled = true;
    }
  }

  // stop simulating, keep the pose
  freeze() {
    if (this.frozen) return;
    this.frozen = true;
    const W = this.physics.world;
    for (const j of this.joints) W.removeImpulseJoint(j, false);
    for (const p of this.order) W.removeRigidBody(p.body);
    this.joints = []; this.hinges = [];
  }
  dispose() { this.freeze(); }
}
