import * as THREE from 'three';
import { clamp, smooth, damp, angWrap, _v1, _v2, _v3, _q1 } from '../core/utils.js';
import { Ragdoll, RAGDOLL_BONES } from './ragdoll.js';
import { hwShrink } from '../core/device.js';
import { clone as skeletonClone } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { BONES as JOINTS, BODY, NB, J, PAR, fineness } from './motion.js';
import { hwPh } from '../core/vendor-hooks.js';
import { S, G, X, H, begin, mix, mixHips, mixed, turn, walk, turnNow, reach, toChild, aimJoint, turnJoint, commit, makeRig, rotV, mul, invMul } from './body.js';
import { Feet, placeFeet, settle } from './gait.js';
import { closeHands } from './grip.js';
import { poseTorso, poseArms, start as strike } from './strikes.js';
import { actTorso, actArms } from './gestures.js';
import { Spring } from './spring.js';
import { SoftPose } from './soften.js';
import { prepareModel, makeLook, wear } from './peoplelook.js';
import { smallPicture } from './peoplelod.js';

// Real people: Microsoft Rocketbox avatars (MIT) moved by Rocketbox motion capture (motion.js), posed by our own solver (body.js, gait.js):
// clips are mixed, then leaning, looking, breathing, aiming and driving are added, then feet and hands are put where they belong.
// Falling people are physics ragdolls (ragdoll.js).
export const AVATARS = {
  Male_Adult_04: {
    role: 'player',
    g: 'm',
    name: 'Dario',
  },
  Female_Adult_12: {
    role: 'player',
    g: 'f',
    name: 'Maya',
  },
  Police_Male_03: {
    role: 'cop',
    g: 'm',
  },
  Police_Male_06: {
    role: 'cop',
    g: 'm',
  },
  Police_Male_07: {
    role: 'cop',
    g: 'm',
  },
  Police_Male_02: {
    role: 'swat',
    g: 'm',
  },
  Police_Female_01: {
    role: 'swat',
    g: 'f',
  },
  Male_Adult_01: {
    role: 'civ',
    g: 'm',
    beach: 1,
  },
  Male_Adult_02: {
    role: 'civ',
    g: 'm',
  },
  Male_Adult_06: {
    role: 'civ',
    g: 'm',
  },
  Male_Adult_08: {
    role: 'civ',
    g: 'm',
  },
  Male_Adult_09: {
    role: 'civ',
    g: 'm',
  },
  Male_Adult_10: {
    role: 'civ',
    g: 'm',
  },
  Male_Adult_11: {
    role: 'civ',
    g: 'm',
  },
  Male_Adult_14: {
    role: 'civ',
    g: 'm',
    beach: 1,
  },
  Male_Adult_16: {
    role: 'civ',
    g: 'm',
  },
  Male_Adult_20: {
    role: 'civ',
    g: 'm',
  },
  Sports_Male_01: {
    role: 'civ',
    g: 'm',
    beach: 2,
  },
  Sports_Male_04: {
    role: 'civ',
    g: 'm',
    beach: 2,
  },
  Business_Male_06: {
    role: 'civ',
    g: 'm',
    city: 1,
  },
  Delivery_Male_01: {
    role: 'civ',
    g: 'm',
  },
  Construction_Male_02: {
    role: 'civ',
    g: 'm',
    city: 1,
  },
  Female_Adult_01: {
    role: 'civ',
    g: 'f',
  },
  Female_Adult_02: {
    role: 'civ',
    g: 'f',
    beach: 1,
  },
  Female_Adult_03: {
    role: 'civ',
    g: 'f',
  },
  Female_Adult_05: {
    role: 'civ',
    g: 'f',
  },
  Female_Adult_08: {
    role: 'civ',
    g: 'f',
  },
  Female_Adult_13: {
    role: 'civ',
    g: 'f',
  },
  Female_Adult_17: {
    role: 'civ',
    g: 'f',
  },
  Female_Party_01: {
    role: 'civ',
    g: 'f',
    beach: 1,
  },
  Female_Party_02: {
    role: 'civ',
    g: 'f',
    beach: 1,
  },
  Sports_Female_01: {
    role: 'civ',
    g: 'f',
    beach: 2,
  },
  Sports_Female_02: {
    role: 'civ',
    g: 'f',
    beach: 1,
  },
  Business_Female_01: {
    role: 'civ',
    g: 'f',
    city: 1,
  },
};

// Clips by body type. Men and women of the library have different proportions, so each uses its own recordings.
const LOCO = {
  m: { idle: 'm_idle_breathe_01', walk: 'm_walk_fast_01', run: 'm_run_neutral_01', sprint: 'm_run_fast_01', sit: 'm_sit_chair_breathe_01' },
  f: { idle: 'f_idle_breathe_01', walk: 'f_walk_fast_01', run: 'f_run_neutral_01', sprint: 'f_run_fast_01', sit: 'f_sit_chair_breathe_01' },
};
// how different people walk (the clip's own speed is the speed it looks right at)
const WALKS = {
  m: ['m_walk_neutral_03', 'm_walk_fast_01', 'm_walk_neutral_02', 'm_walk_cool_02', 'm_walk_neutral_01', 'm_walk_cool_01', 'm_walk_slow_02', 'm_walk_slow_01', 'm_walk_stroll_01', 'm_walk_fast_02'],
  f: ['f_walk_neutral_01', 'f_walk_fast_01', 'f_walk_neutral_02', 'f_walk_self-assured', 'f_walk_neutral_03', 'f_walk_stroll_01', 'f_walk_cool_01', 'f_walk_slow_01'],
};
const RUNS = { m: ['m_run_neutral_01', 'm_run_slow_01', 'm_run_neutral_02'], f: ['f_run_neutral_01', 'f_run_slow_01', 'f_run_neutral_02'] };
const IDLES = { m: ['m_idle_neutral_01', 'm_idle_breathe_02', 'm_idle_neutral_03', 'm_idle_waiting_01', 'm_idle_neutral_05'], f: ['f_idle_neutral_01', 'f_idle_neutral_03', 'f_idle_neutral_05', 'f_idle_neutral_03', 'f_idle_neutral_01'] };
const HAND_UP = 'm_idle_neutral_05'; // he rubs his face: not with a machete or a shopping bag in that hand
// old names of recordings that are gone
const ALIAS = { m_waiting_walk: 'm_idle_waiting_01', f_waiting_walk: 'f_idle_waiting_02', m_sit_down_chair_01: 'm_sit_chair_breathe_01', f_sit_down_chair_01: 'f_sit_chair_breathe_01' };

const B = (n) => 'Bip01_' + n;
const BONES = {
  pelvis: B('Pelvis'), spine: B('Spine'), spine1: B('Spine1'), spine2: B('Spine2'), neck: B('Neck'), head: B('Head'),
  lclav: B('L_Clavicle'), lup: B('L_UpperArm'), lfore: B('L_Forearm'), lhand: B('L_Hand'),
  rclav: B('R_Clavicle'), rup: B('R_UpperArm'), rfore: B('R_Forearm'), rhand: B('R_Hand'),
  lthigh: B('L_Thigh'), lcalf: B('L_Calf'), lfoot: B('L_Foot'), rthigh: B('R_Thigh'), rcalf: B('R_Calf'), rfoot: B('R_Foot'),
};

export class CharacterLib {
  constructor(assets, world) {
    this.assets = assets; this.world = world;
    this.templates = new Map();
    this.clips = new Map();
    this.boneSet = null;
    if (hwPh()) fineness(2);
    assets.onModel = (path, g) => { const m = /^chars\/(\w+)\.glb$/.exec(path); if (m) this.prepare(m[1], g.scene); };
  }
  // before the upload to the graphics card: skin, eyes, hair and cloth (peoplelook.js) and the small picture for the distance (peoplelod.js).
  // Passers-by get smaller pictures than the player: nobody sees them from closer than two metres
  prepare(name, scene) {
    if (scene.userData.ready) return; scene.userData.ready = true;
    scene.traverse((o) => { if (o.isMesh) { o.castShadow = o.receiveShadow = true; o.frustumCulled = false; o.layers.set(2); } });
    const low = this.world.engine && this.world.engine.qualityName === 'low', star = AVATARS[name] && AVATARS[name].role === 'player';
    smallPicture(name, scene); prepareModel(name, scene, this.world, (m) => { if (low) hwShrink(m, star ? 1024 : 512); else if (!star && m.normalMap) hwShrink({ normalMap: m.normalMap }, 512); }); scene.updateMatrixWorld(true);
  }

  // called again with chars/clips2.json for the gestures, which come in the background
  async init(file = 'chars/clips.json') { for (const c of (await this.assets.gltf(file)).motion) this.clips.set(c.name, c); }
  clip(name) { return this.clips.get(name); }

  async template(name) {
    if (this.templates.has(name)) {
      return this.templates.get(name);
    }
    if (this.hold && !this.hold.has(name)) await this.hold.wait(name); // while loading, only the first people are unpacked
    let scene = (await this.assets.gltf('chars/' + name + '.glb')).scene;
    this.prepare(name, scene);
    let T = {
      name: name,
      scene: scene,
      cfg: AVATARS[name] || {
        role: 'civ',
        g: 'm',
      },
      rig: makeRig(THREE, scene, JOINTS, male => this.clip(LOCO[male ? 'm' : 'f'].idle)),
    };
    this.templates.set(name, T);
    const vw = globalThis.HWX && globalThis.HWX.view; // the one-piece version for the distance is made in the background (core/view.js, peoplelod.js)
    if (vw) (vw.castQ || (vw.castQ = [])).push(T); else (this.later || (this.later = [])).push(T);
    return T;
  }

  async spawn(name) { const T = await this.template(name); return new Character(this, T); }
}

// ---------- two-bone IK in world space (works for any bone axis convention) ----------
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _t = new THREE.Vector3(), _d1 = new THREE.Vector3(), _d2 = new THREE.Vector3();
const _qw = new THREE.Quaternion(), _qp = new THREE.Quaternion(), _qd = new THREE.Quaternion(), _qr = new THREE.Quaternion();
// rotate a bone about a world-space axis
export function rotWorld(bone, axis, angle) {
  if (!bone || Math.abs(angle) < 1e-5) return;
  _qr.setFromAxisAngle(axis, angle);
  bone.getWorldQuaternion(_qw); _qw.premultiply(_qr);
  bone.parent.getWorldQuaternion(_qp).invert(); bone.quaternion.copy(_qp.multiply(_qw)); bone.updateMatrixWorld(true);
}
function rotateBoneWorld(bone, from, to, weight = 1) {
  // rotate bone so world direction 'from' turns toward 'to'
  _qd.setFromUnitVectors(from, to);
  if (weight < 1) _qd.slerp(_q1.identity(), 1 - weight);
  bone.getWorldQuaternion(_qw);
  _qw.premultiply(_qd);
  bone.parent.getWorldQuaternion(_qp).invert();
  bone.quaternion.copy(_qp.multiply(_qw));
  bone.updateMatrixWorld(true);
}
export function solveTwoBone(up, fore, hand, target, pole, weight = 1) {
  up.getWorldPosition(_a); fore.getWorldPosition(_b); hand.getWorldPosition(_c);
  const l1 = _a.distanceTo(_b), l2 = _b.distanceTo(_c);
  _t.copy(target).sub(_a);
  let d = _t.length();
  d = clamp(d, Math.abs(l1 - l2) + 1e-3, l1 + l2 - 1e-3);
  const dir = _t.normalize();
  // plane: dir and pole
  _d1.copy(pole).sub(_a); _d1.addScaledVector(dir, -_d1.dot(dir)).normalize();
  const cosA = clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1), sinA = Math.sqrt(1 - cosA * cosA);
  const elbow = _d2.copy(_a).addScaledVector(dir, cosA * l1).addScaledVector(_d1, sinA * l1);
  const f1 = _v1.copy(_b).sub(_a).normalize(), t1 = _v2.copy(elbow).sub(_a).normalize();
  rotateBoneWorld(up, f1, t1, weight);
  fore.getWorldPosition(_b); hand.getWorldPosition(_c);
  const f2 = _v1.copy(_c).sub(_b).normalize(), t2 = _v2.copy(_a).addScaledVector(dir, d).sub(_b).normalize();
  rotateBoneWorld(fore, f2, t2, weight);
}

const UPV = new THREE.Vector3(0, 1, 0), _m = new THREE.Matrix4(), _i = new THREE.Matrix4(), _w = new Float64Array(3);
// how quickly a joint may change its turning speed before it counts as a jump in the pose (radians per second, per second): back 1-3, neck, head, then collarbone, arm, forearm, hand
const QUICK = [0, 110, 130, 150, 170, 190, 160, 260, 300, 320, 160, 260, 300, 320];
const moveHips = (x, y, z) => { H[0] += x; H[1] += y; H[2] += z; };
const _gq = new Float64Array(56), _go = new Float64Array(56), _tq = new Float64Array(4);
const NEAR = 15; // metres: closer than this fingers, breathing and small head movements are worked out as well
const fade01 = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));

// bends a knee further, but no knee folds flat: a leg that is already drawn up in a running step had its heel above the hip after a jump, and flew round
const fold = (b, a) => { const now = 2 * Math.acos(Math.min(1, Math.abs(S[b * 4 + 3]))); if (a > 0) a = Math.min(a, Math.max(0, 1.9 - now)); turn(b, 1, 0, 0, a); };

export class Character {
  constructor(lib, T) {
    this.lib = lib; this.T = T; this.g = T.cfg.g; this.rig = T.rig; this.sex = T.rig.male ? 'm' : 'f'; this.isPlayer = T.cfg.role === 'player';
    this.root = new THREE.Group(); this.root.hwChar = this; // core/view.js culls people and picks their LOD
    this.model = skeletonClone(T.scene); this.root.add(this.model);
    this.bones = {}; for (const [k, n] of Object.entries(BONES)) this.bones[k] = this.model.getObjectByName(n);
    this.joints = JOINTS.map((n) => this.model.getObjectByName('Bip01_' + n) || null); this._toe = [this.joints[J.ltoe], this.joints[J.rtoe]];
    this.meshes = []; this.model.traverse((o) => { if (o.isSkinnedMesh) this.meshes.push(o); });
    // body, head and hair use the same bones: one skeleton for all means one bone upload per person instead of three
    for (const m of this.meshes) { const f = this.meshes[0].skeleton, s = m.skeleton; if (s !== f && s.bones.length === f.bones.length && s.bones.every((b, i) => b === f.bones[i]) && s.boneInverses.every((b, i) => b.equals(f.boneInverses[i]))) m.bind(f, m.bindMatrix); }
    const L = LOCO[this.sex]; this.clips = {}; for (const k in L) this.clips[k] = lib.clip(L[k]); this.clips.fist = this.clips.run;
    // seats ask for the pose at once: c.sit(); c.mixer.update(0); where are the hips?
    this.mixer = { update: () => this.poseNow(), stopAllAction() {}, uncacheRoot() {} };
    this.acts = []; this.gesture = null; this.gestureW = 0; // gestures that fade in, play or fade out
    this.feet = new Feet(); this.size = 1; this.ground = null; this.tilts = false;
    // what the owner sets
    this.holdR = this.holdL = null; // what the hands are closed around (grip.js)
    this.speed = 0; this.heading = 0; this.turnRate = 0; this.want = undefined; this.vel = null; this.look = null; this.aim = null; this.aimW = 0; this.hit = null; /* a blow under way (strikes.js) */ this.act = null; /* a gesture that is worked out, not recorded (gestures.js) */ this.phoneT = 0; this.row = null; this.air = 0; this.dip = 0; this.drive = null;
    // what we keep
    this.vx = this.vz = this.moveSpeed = this.ax = this.az = 0; this.at = new THREE.Vector3(NaN, 0, 0); this.gaitS = new Spring(); this.brakeS = new Spring(); this.riseS = new Spring(1); this.legS = new Spring(); this.twistS = new Spring(); this.softS = new SoftPose(14); this.softT = 9; this.snap = 0; this.lateSoft = false; this.runK = new Spring(); this.fastK = new Spring(); this.phase = Math.random(); this.dph = 1; this.gait = this.gw = 0; this.going = false; this.startT = 9; this.w = [1, 0, 0]; this.duty = 0.6; this.period = 1; this.kStride = 1; this.legYaw = this.goYaw = this.twist = 0;
    this.idleT = Math.random() * 2; this.clock = Math.random() * 9; this.fidgetT = 5 + Math.random() * 9; this.bp = Math.random() * 6.28; this.fat = 0; this.lx = this.lz = 0; this.dipS = 0; this.lookW = this.ly = this.lp = 0; this.jp = this.jpv = this.jr = this.jrv = this.jy = this.jyv = 0; this.kick = this.kickV = 0; this.airborne = 0; this.landed = 0; this.poser = null;
    this.alive = true; this.ragdoll = null; this.blend = null; this.hwD = 0; this.skipT = 0; this.runW = 0; this.revT = 0;
    this.idle = this.clips.idle; this.idleB = null; this.idleBT = 0; this.idlePick = Math.random();
  }

  setVisible(v) { this.root.visible = v; }
  // clothes and skin tone of this one person (peoplelook.js); without an argument something random
  dress(look = makeLook(this.T.name)) { this.outfit = look; wear(this.meshes, look); return look; }
  resize(k) { this.size = k; this.root.scale.setScalar(k); }

  // ---------------- gestures ----------------
  // the same movement recorded by somebody of the same sex, if there is one
  clipFor(name) { const own = this.sex + name.slice(1), L = this.lib; return L.clip(own) || L.clip(ALIAS[own]) || L.clip(name) || L.clip(ALIAS[name]) || null; }
  // loop = false: play once and hold the end (auto = fade out by itself), atEnd: start with the last picture
  playGesture(name, loop = true, fade = 0.35, atEnd = false, auto = false) {
    if (this.gesture && this.gesture.name === name) return this.gesture; const clip = this.clipFor(name); if (!clip) return null; if (this.gesture) this.stopGesture(fade || 0.01);
    const a = { name, clip, t: atEnd ? clip.duration : loop ? Math.random() * clip.duration : 0, w: fade > 0 ? 0 : 1, goal: 1, rate: 1 / Math.max(fade, 0.01), loop: loop || (atEnd && clip.loop), auto, sit: /sit|lying|lay/.test(name), dy: clip.name[0] === this.sex ? 0 : this.sex === 'f' ? 0.025 : -0.025 };
    if (fade <= 0) this.acts.length = 0; this.acts.push(a); this.gesture = a; if (fade <= 0) this.gestureW = 1; return a;
  }
  stopGesture(fade = 0.35) { const a = this.gesture; if (!a) return; a.goal = 0; a.rate = 1 / Math.max(fade, 0.01); if (fade <= 0) this.acts.splice(this.acts.indexOf(a), 1); this.gesture = null; }
  sit() { this.acts.length = 0; this.gesture = null; this.playGesture(this.sex + '_sit_chair_breathe_01', true, 0); this.gait = this.gw = 0; this.going = false; }
  // the one switch for "this person is on the phone": 'talk', 'text', 'film' or null. Works standing and walking.
  phone(kind) {
    const n = kind === 'text' ? '_cell_phone_textmessage' : kind === 'film' ? '_take_picture' : this.sex === 'f' ? '_cell_phone_talk_01' : '_cell_phone_talk_02';
    if (!kind) { if (this.onPhone) { this.onPhone = null; if (this.gesture && /phone|picture/.test(this.gesture.name)) this.stopGesture(0.4); } return; }
    if (this.onPhone === kind && this.gesture) return; this.onPhone = kind; this.playGesture(this.sex + n, true, 0.35);
  }
  // a push on the upper body in the direction (x, z) of the world: hits, recoil, bumps. It swings back like a spring.
  jolt(x, z, k = 1, twist = 0) { const s = Math.sin(this.heading), o = Math.cos(this.heading); this.jpv += (x * s + z * o) * k; this.jrv -= (x * o - z * s) * k; this.jyv += twist; }

  // his own shot goes back through hand, arm and shoulder into the chest (k: 1 = a pistol, 2 = a shotgun)
  recoil(k = 1) { const s = Math.sin(this.heading), o = Math.cos(this.heading); this.kickV += 46 * k * (1.15 - 0.5 * Math.min(1, this.kick)); this.jolt(-s, -o, 1.1 * k, (0.35 + 0.4 * Math.random()) * -k); this.snap = Math.max(this.snap, 1.2); }

  startRagdoll(physics, vel, impulse, point) {
    if (this.ragdoll) { if (impulse) this.ragdoll.impulse(impulse); return this.ragdoll; }
    this.stopGesture(0); this.acts.length = 0; this.drive = null; this.aimW = 0; this.hit = this.act = null; this.look = null; this.onPhone = null; this.gait = this.gw = 0; this.going = false; this.feet.reset(); this.softS.reset(); // (nothing of the pose before the fall: he got up with the arms he had stood with)
    this.root.updateMatrixWorld(true);
    this.ragdoll = new Ragdoll(physics, this, vel || new THREE.Vector3(), impulse, point);
    return this.ragdoll;
  }
  // stand back up from wherever the ragdoll ended: blend from the lying pose into the animated one
  endRagdoll(groundY) {
    const rd = this.ragdoll; if (!rd) return;
    const b = this.bones;
    const pelvisW = b.pelvis.getWorldPosition(new THREE.Vector3()), pelvisQ = b.pelvis.getWorldQuaternion(new THREE.Quaternion());
    const head = b.head.getWorldPosition(new THREE.Vector3());
    const locals = new Map();
    for (const k of RAGDOLL_BONES) if (k !== 'pelvis' && b[k]) locals.set(k, b[k].quaternion.clone());
    rd.dispose(); this.ragdoll = null;
    const dir = head.sub(pelvisW); dir.y = 0;
    if (dir.lengthSq() > 1e-4) this.heading = Math.atan2(dir.x, dir.z) + Math.PI;
    this.root.position.set(pelvisW.x, groundY, pelvisW.z); this.root.rotation.y = this.heading; this.root.updateMatrixWorld(true);
    this.idle = this.clips.idle; this.idleT = 0; this.idleB = null; /* (not with a hand at the neck) */ this.at.x = NaN; this.feet.reset(); this.blend = { t: 0, dur: 0.85, locals, pelvisW, pelvisQ };
  }
  applyBlend(dt) {
    const B = this.blend, b = this.bones;
    B.t += dt; const k = smooth(0, 1, B.t / B.dur);
    for (const [key, q] of B.locals) { const bn = b[key]; _q1.copy(bn.quaternion); bn.quaternion.copy(q).slerp(_q1, k); }
    const pel = b.pelvis, parent = pel.parent;
    parent.updateWorldMatrix(true, false);
    const animP = pel.position.clone(), animQ = pel.quaternion.clone();
    const lp = parent.worldToLocal(B.pelvisW.clone());
    const pq = parent.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(B.pelvisQ);
    pel.position.lerpVectors(lp, animP, k); pel.quaternion.copy(pq).slerp(animQ, k);
    if (k >= 1) this.blend = null;
  }

  // ---------------- every update ----------------
  update(dt) {
    if (this.ragdoll) { this.ragdoll.sync(dt); return; }
    dt = Math.min(dt, 0.5); this.softT += dt; this.idleClock(dt); this.advance(dt);
    // nobody sees this person: the clock runs on, the pose waits (somebody behind the camera may still throw a shadow, so a few times a second it is refreshed)
    const R = this.root; if (!this.isPlayer && !this.blend && (!R.visible || (R.hwHide && (this.skipT += dt) < (this.hwD < 30 ? 0.12 : 9)))) return; this.skipT = 0;
    if (this.poser) this.poser.pose(this, dt); else if (this.drive && this.drive.F) this.poseSeat(dt); else this.poseBody(dt); // poser: somebody else holds the strings (tankclimb.js)
    R.hwOld = true; // core/view.js brings the bones up to date before drawing
    if (this.blend) { this.root.updateMatrixWorld(true); this.applyBlend(dt); }
    for (const f of LAYERS) f(this, dt); // falls and landings (features/falls.js), hits and limping (features/combat.js)
    if (!this.lateSoft) { if (this.hwD > NEAR) this.softS.live = false; else this.soften(); } // (the player's body goes on: weapons, climbing, swimming come first. game/player.js calls it at the very end)
    if (this.after) this.after(dt); // something in the hands (game/army.js)
  }

  // the last step: a pose that jumps is caught up with softly (soften.js). snap: 0..2, a blow or a shot is under way, quick movements are meant
  soften() {
    const t = this.softT, P = this.softS, J0 = this.joints; this.softT = 0; if (t > 0.1 || this.ragdoll) P.reset(); const k = this.poser ? 1e6 : 1 + 1.1 * this.runW + this.snap; // (hands on the rungs of a tank: every joint is where it has to be)
    this.snap = Math.max(0, this.snap - t * 5); let any = 0;
    // seen from the hips (they are the first number: no turn): whoever turns as a whole, or is put into a car, has not moved his arms
    _gq[0] = _go[0] = _gq[1] = _go[1] = _gq[2] = _go[2] = 0; _gq[3] = _go[3] = 1;
    for (let b = 1; b < 14; b++) { const j = J0[b]; if (!j) return false; const q = j.quaternion; _tq[0] = q._x; _tq[1] = q._y; _tq[2] = q._z; _tq[3] = q._w; mul(_gq, b * 4, _gq, PAR[b] * 4, _tq, 0); any += P.joint(b, _gq, _go, QUICK[b] * k, 22, t); } P.live = !this.ragdoll;
    if (any) for (let b = 1; b < 14; b++) { invMul(_tq, 0, _go, PAR[b] * 4, _go, b * 4); const q = J0[b].quaternion; q._x = _tq[0]; q._y = _tq[1]; q._z = _tq[2]; q._w = _tq[3]; }
    return any > 0;
  }

  // standing: one recorded idle after the other, each melting into the next
  idleClock(dt) {
    let L = this.idle.duration; this.clock += dt; this.idleT += dt; if (this.holdR && this.idle.name === HAND_UP) L = 0; if (this.idleB) { this.idleBT += dt; if (this.idleBT >= 0.8) { this.idle = this.idleB; this.idleT = this.idleBT; this.idleB = null; } return; } if (this.idleT < L - 0.8) return;
    const N = IDLES[this.sex]; let n = N[Math.floor(Math.random() * N.length)]; if (this.holdR && n === HAND_UP) n = N[0]; this.idleB = this.lib.clip(n) || this.clips.idle; this.idleBT = 0;
  }

  // clocks, speed, rhythm
  advance(dt) {
    const P = this.root.position, A = this.at, C = this.clips; let vx = this.vx, vz = this.vz;
    // ---- how fast and where to: from the way really travelled, or straight from the owner (the player: no delay)
    const dx = P.x - A.x, dz = P.z - A.z, d = Math.hypot(dx, dz); if (!(d < 1 + 14 * dt && Math.abs(P.y - A.y) < 1 + 40 * dt)) { /* (put somewhere else, also straight up or down: nothing of the old place is kept) */ if (A.x === A.x) this.feet.reset(); vx = vz = 0; } else if (this.vel) { vx = this.vel.x; vz = this.vel.z; } else if (dt > 1e-4) { const k = 1 - Math.exp(-15 * dt); vx += (dx / dt - vx) * k; vz += (dz / dt - vz) * k; } A.copy(P);
    if (dt > 1e-4) { const k = 1 - Math.exp(-13 * dt), m = 26; this.ax += (clamp((vx - this.vx) / dt, -m, m) - this.ax) * k; this.az += (clamp((vz - this.vz) / dt, -m, m) - this.az) * k; } this.vx = vx; this.vz = vz; const s = (this.moveSpeed = Math.hypot(vx, vz)), want = this.want ?? s;
    // ---- gestures
    if (this.phoneT > 0 && (this.phoneT -= dt) <= 0) this.phone(null);
    let gwAll = 0; for (let i = this.acts.length - 1; i >= 0; i--) { const a = this.acts[i]; a.t += dt; if (a.left > 0 && (a.left -= dt) <= 0) { a.goal = 0; a.rate = 2.5; if (this.gesture === a) this.gesture = null; } if (a.loop) a.t %= a.clip.duration; else if (a.auto && a.goal && a.t > a.clip.duration - 0.45) { a.goal = 0; a.rate = 2.4; if (this.gesture === a) this.gesture = null; } a.w = a.goal ? Math.min(1, a.w + a.rate * dt) : a.w - a.rate * dt; if (a.w <= 0) this.acts.splice(i, 1); else gwAll += fade01(a.w); } this.gestureW = Math.min(1, gwAll);
    // ---- standing or going
    const still = this.drive || this.blend || (this.gesture && this.gesture.sit); let go = !still && (this.going ? s > 0.16 || want > 0.35 : s > 0.3 || want > 0.35); if (this.airborne > 0.5) go = this.going;
    // Nobody runs sideways or backwards: in a sharp turn, or pushed along a wall, the body slides a little and the legs keep the way he faces (they crossed by 80 cm, or ran in reverse). Who aims may side-step
    this.straight = this.isPlayer || this.aimW > 0.3 ? 0 : smooth(1.6, 2.4, s); const slide = 3.15 - 2.97 * this.straight; const travel = s > 0.12 ? clamp(angWrap(Math.atan2(vx, vz) - this.heading), -slide, slide) : this.goYaw; if (go && !this.going) this.start(want, travel); else if (!go && this.going) settle(this); this.going = go; this.startT += dt;
    this.gw = this.gaitS.to(go ? 1 : 0, go ? 27 : 19, dt); if (go ? this.gw > 0.998 : this.gw < 0.002) this.gw = this.gaitS.set(go ? 1 : 0); if (!(this.gait > 0)) { this.legYaw = this.legS.to(0, 19, dt); this.phaseStop(dt); return; }
    // backwards: the steps run in reverse
    const a = Math.abs(travel); this.revT = go && s > 0.25 && a > (this.dph < 0 ? 1.55 : 1.95) ? this.revT + dt : 0; const rev = this.revT > (this.dph < 0 || this.startT < 0.1 ? 0 : 0.14) || (this.dph < 0 && s <= 0.25); this.dph = rev ? -1 : 1; this.goYaw = s > 0.12 ? this.goYaw + angWrap(travel - this.goYaw) * (1 - Math.exp(-22 * dt)) : this.goYaw; if (this.straight) this.goYaw = clamp(this.goYaw, -slide, slide); const f = rev ? angWrap(travel + Math.PI) : travel; this.legYaw = this.legS.to(go ? clamp(f, -0.95, 0.95) * smooth(0.3, 0.9, s) * (1 - 0.35 * this.runShare) : 0, 21, dt);
    // which clips, how long the strides, how quick the steps: people change both by about the same share
    this.mixFor(Math.max(s, this.startT < 0.35 ? want * 0.75 : 0), dt); const W = this.w, nat = (W[0] * C.walk.speed + W[1] * C.run.speed + W[2] * C.sprint.speed) * this.size, per = W[0] * C.walk.duration + W[1] * C.run.duration + W[2] * C.sprint.duration, q = s / nat, boost = 1 - smooth(0.12, 0.55, this.startT);
    const cad = clamp(Math.max(Math.pow(q, 0.5), 0.95 * boost), 0.5, 1.4) * (this.own ? this.own.cad : 1); this.kStride = Math.min(1.6, q / cad); this.period = per / cad; this.duty = W[0] * (C.walk.dl + C.walk.dr) * 0.5 + W[1] * (C.run.dl + C.run.dr) * 0.5 + W[2] * (C.sprint.dl + C.sprint.dr) * 0.5; if (go && this.airborne > 0.5) { const e = (((this.jumpLeg ? 0.95 : 0.45) - this.phase + 1.5) % 1) - 0.5; this.phase = (this.phase + clamp(e * 5, -0.6, 1.3) * dt + 1) % 1; } /* in the air the front foot gets ready to land */ else if (go) this.phase = (this.phase + (this.dph * dt) / this.period + 2) % 1;
    this.runW = (W[1] + W[2]) * this.gw;
  }
  set punchT(v) { if (!v) this.hit = null; else if (!this.hit) strike(this, 'cross'); } // (older code begins and ends a blow like this)
  get punchT() { return this.hit ? this.hit.t / this.hit.K.dur : 0; }
  get gait() { return this.gaitS.x; } // how much of the walk counts: 0 standing, 1 going
  set gait(v) { this.gaitS.set(v); }
  phaseStop() { this.dph = 1; this.runW = 0; }
  get runShare() { return this.w[1] + this.w[2]; }
  // Everybody has a walk of his own: one of the recordings that suit his pace, the way he holds himself, how far the arms hang from the body, a little quicker or longer steps.
  // (The recordings had been there for long, and all the town walked the same one.) Chosen when he sets off; the gestures' file with most of them arrives after the start.
  ownWalk(s) {
    const o = this.own || (this.own = { r: Math.random(), run: Math.random(), cad: 0.95 + Math.random() * 0.1, lean: (Math.random() - 0.42) * 0.1, arm: Math.random() * 0.11 - 0.03, head: (Math.random() - 0.4) * 0.12 }), v = clamp(s / this.size, 0.75, 2), L = this.lib, had = this.clips.walk; if (o.v && Math.abs(o.v - v) < 0.3 && o.full) return; o.v = v;
    const fit = WALKS[this.sex].map((n) => L.clip(n)).filter((c) => c && v > c.speed * 0.78 && v < c.speed * 1.32); o.full = !!L.clip(WALKS[this.sex][2]); if (fit.length && !(fit.includes(had) && o.kept === had)) o.kept = this.clips.walk = fit[Math.floor(o.r * fit.length)];
    const R = RUNS[this.sex].map((n) => L.clip(n)).filter(Boolean); if (R.length) this.clips.run = R[Math.floor(o.run * R.length)];
  }
  // from a walk into a run in a quarter of a second, not from one picture to the next (dt = 0: at once)
  mixFor(s, dt) { s /= this.size; let r = this.runs ? 1 : smooth(2.0, 2.55, s), f = smooth(3.1, 5.5, s); if (dt > 0) { r = this.runK.to(r, 17, dt); f = this.fastK.to(f, 17, dt); } else { this.runK.set(r); this.fastK.set(f); } this.w[0] = 1 - r; this.w[1] = r * (1 - f); this.w[2] = r * f; }
  // the first step: the foot that is behind (or on the side we turn to) goes first, the other one carries the weight and pushes off
  start(want, travel) {
    if (!this.isPlayer) this.ownWalk(this.pace || Math.max(want, 1.3)); // (pace: how fast he means to go, not how fast his first step is. features/movement.js)
    const F = this.feet, h = this.heading + travel, dx = Math.sin(h), dz = Math.cos(h), at = (f) => (f.px - this.root.position.x) * dx + (f.pz - this.root.position.z) * dz; let m = 1 - F.last; if (F.live) { const e = at(F.f[0]) - at(F.f[1]); if (Math.abs(e) > 0.05) m = e < 0 ? 0 : 1; else if (Math.abs(travel) > 0.4) m = travel > 0 ? 0 : 1; for (const f of F.f) f.st = f.st && f.on ? 0 : f.st; }
    this.mixFor(Math.max(want * 0.8, 0.8), 0); const C = this.clips, W = this.w; this.duty = W[0] * C.walk.dl + W[1] * C.run.dl + W[2] * C.sprint.dl; this.phase = ((m ? 0 : 0.5) + this.duty * 0.5) % 1; F.last = m; this.startT = 0; this.goYaw = travel; const f = F.f[m]; f.prog = Math.max(0, (((this.phase - (m ? 0.5 : 0) + 1) % 1) - this.duty) / (1 - this.duty)); if (F.live) { f.on = false; f.st = 0; f.sx = f.ox; f.sz = f.oz; f.sy = f.oy; f.u0 = clamp(f.prog, 0, 0.6); f.gT = 0; }
  }

  // ---------------- the pose of somebody on their feet ----------------
  blendClips(near) {
    const C = this.clips, g = this.gw, W = this.w, end = near ? NB : BODY; begin(); let aU = 0; for (const a of this.acts) aU += fade01(a.w); const over = aU > 1 ? 1 / aU : 1; aU = Math.min(1, aU); const aL = aU * (1 - g), bL = 1 - aL, bU = 1 - aU;
    const put = (c, t, w, lo, up) => { if (w * lo > 0.002) { mix(c, t, w * lo, 0, 2); mix(c, t, w * lo, 14, 22); mixHips(c, t, w * lo); } if (w * up > 0.002) { mix(c, t, w * up, 2, 14); if (near) mix(c, t, w * up, 22, NB); } };
    if (g > 0.002) { if (W[0] > 0.002) put(C.walk, C.walk.at(this.phase), W[0] * g, bL, bU); if (W[1] > 0.002) put(C.run, C.run.at(this.phase), W[1] * g, bL, bU); if (W[2] > 0.002) put(C.sprint, C.sprint.at(this.phase), W[2] * g, bL, bU); }
    if (g < 0.998) { const k = this.idleB ? fade01(this.idleBT / 0.8) : 0; put(this.idle, Math.min(this.idleT, this.idle.duration), (1 - g) * (1 - k), bL, bU); if (k > 0) put(this.idleB, this.idleBT, (1 - g) * k, bL, bU); }
    for (const a of this.acts) { const w = fade01(a.w) * over; put(a.clip, a.t, w, 1 - g, 1); H[1] += a.dy * w * (1 - g); }
    mixed(0, end);
  }
  // one moment of one clip and nothing else (features/crowd.js bakes the far crowd from it)
  poseClip(clip, t) { begin(); mix(clip, t, 1, 0, NB); mixHips(clip, t, 1); mixed(0, NB); H[1] += this.rig.lift; walk(this.rig); commit(this.rig, this.joints, NB); this.root.updateMatrixWorld(true); }
  poseNow() { this.blendClips(true); H[1] += this.rig.lift; walk(this.rig); commit(this.rig, this.joints, NB); }

  poseBody(dt) {
    const rig = this.rig, near = this.isPlayer || !(this.hwD > NEAR), sit = this.gesture && this.gesture.sit, up = !sit && !this.blend && !this.drive, sz = this.size, h = this.heading, sh = Math.sin(h), ch = Math.cos(h), gw = this.gw, me = this.isPlayer ? 1 : 0.7;
    this.blendClips(near); H[1] += rig.lift; if (near && (this.holdR || this.holdL || this._hands || this.hit || this.act)) closeHands(this, dt);
    if (!up) this.springs(dt); // (sitting and shooting out of a window: what the shots shake settles too)
    if (up) {
      // crouching a little before a jump and after a landing
      this.dipS = damp(this.dipS, this.dip, this.dip > this.dipS ? 32 : 12, dt); this.dip = damp(this.dip, 0, 5, dt); const dp = this.dipS; if (dp > 0.004) { H[1] -= 0.3 * dp; H[2] -= 0.06 * dp; turn(J.pelvis, 1, 0, 0, 0.3 * dp); turn(J.spine1, 1, 0, 0, 0.3 * dp); turn(J.neck, 1, 0, 0, -0.35 * dp); }
      // weight: lean into speeding up, against braking, into curves
      const af = this.ax * sh + this.az * ch, al = this.ax * ch - this.az * sh, aimK = 1 - 0.7 * Math.min(1, this.aimW); this.lz = damp(this.lz, clamp(af * (af < 0 ? 0.0185 : 0.0165), -0.2, 0.2) * me * aimK, 16, dt); this.lx = damp(this.lx, clamp(al * 0.0145, -0.2, 0.2) * me * aimK * smooth(1.2, 4, this.moveSpeed), 14, dt); const pz = this.lz + clamp((this._slope || 0) * 0.3, -0.07, 0.14) * gw, rx = this.lx;
      if (Math.abs(pz) + Math.abs(rx) > 0.003) { H[2] += pz * 0.42; H[0] += rx * 0.42; turn(J.pelvis, 1, 0, 0, pz * 0.55); turn(J.spine1, 1, 0, 0, pz * 0.45); turn(J.pelvis, 0, 0, 1, -rx * 0.6); turn(J.spine1, 0, 0, 1, -rx * 0.3); turn(J.neck, 1, 0, 0, -pz * 0.6); turn(J.neck, 0, 0, 1, rx * 0.6); }
      // a hard stop: hips down and back, arms out for the balance
      const br = this.brakeS.to(gw * smooth(5, 12, -af) * smooth(1, 3.5, this.moveSpeed) * me * aimK, 20, dt); if (br > 0.004) { H[1] -= 0.075 * br; H[2] -= 0.05 * br; turn(J.spine1, 1, 0, 0, 0.1 * br); turn(J.lup, 0, 0, 1, 0.42 * br); turn(J.rup, 0, 0, 1, -0.42 * br); turn(J.lup, 1, 0, 0, -0.35 * br); turn(J.rup, 1, 0, 0, -0.35 * br); }
      // hips turn with the legs, the chest stays with the heading
      const F = this.feet.f; let e = 0; if (this.feet.live) e = (angWrap(F[0].yaw - h) + angWrap(F[1].yaw - h)) / 2; this.twist = this.twistS.to((1 - gw) * clamp(e * 0.55, -0.5, 0.5), 19, dt); const hy = this.legYaw + this.twist; if (Math.abs(hy) > 0.003) { turn(J.pelvis, 0, 1, 0, hy); turn(J.spine1, 0, 1, 0, -hy * 0.5); turn(J.spine2, 0, 1, 0, -hy * 0.45); }
      this.springs(dt); if (this.jp || this.jr || this.jy) { turn(J.spine, 1, 0, 0, this.jp * 0.2); turn(J.spine1, 1, 0, 0, this.jp * 0.45); turn(J.spine2, 1, 0, 0, this.jp * 0.35); turn(J.spine1, 0, 0, 1, this.jr * 0.8); turn(J.spine2, 0, 1, 0, this.jy); turn(J.neck, 1, 0, 0, -this.jp * 0.35); }
      if (this.own && near) { const o = this.own; turn(J.spine1, 1, 0, 0, o.lean); turn(J.neck, 1, 0, 0, o.head - o.lean * 0.7); turn(J.lup, 0, 0, 1, o.arm); turn(J.rup, 0, 0, 1, -o.arm); }
      if (this.hit) poseTorso(this, dt, moveHips); else if (this.act) actTorso(this, dt, moveHips);
      if (near) this.breathe(dt);
      this.riseS.to(this.airborne > 0.5 ? clamp(this.rise || 0, -1, 1) : this.riseS.x * 0.8, 26, dt); if (this.air > 0.01) this.airPose(); else this.riseS.set(1); // (a jump begins on the way up)
    }
    if ((this.look || this.lookW > 0.01) && !this.drive && !this.blend) this.applyLook(dt, near);
    const aiming = this.aimW > 0.01 && this.aim; if (aiming) this.aimSpine();
    walk(rig); if (near && !sit && !this.blend && !this.drive) this.faceTo(this.aimW > 0.01 ? this.aim || this.eyes : null);
    if (up) { this.landed = placeFeet(this, rig, dt); if (this.landed && this.onStep) this.onStep(this.landed); }
    if (this.hit) poseArms(this, rig, dt); else if (aiming) this.aimArms(dt); else if (this.act && up) actArms(this, rig);
    commit(rig, this.joints, near ? NB : BODY); if (near && !this.blend) this.face(dt);
  }

  springs(dt) {
    const n = dt > 0.034 ? 2 : 1, t = Math.min(dt, 0.08) / n, K = 210, D = 17; for (let i = 0; i < n; i++) { this.kickV += (-430 * this.kick - 31 * this.kickV) * t; this.kick += this.kickV * t; this.jpv += (-K * this.jp - D * this.jpv) * t; this.jp += this.jpv * t; this.jrv += (-K * this.jr - D * this.jrv) * t; this.jr += this.jrv * t; this.jyv += (-K * this.jy - D * this.jyv) * t; this.jy += this.jyv * t; }
    this.kick = clamp(this.kick, -0.3, 1.8); if (Math.abs(this.kick) + Math.abs(this.kickV) * 0.03 < 0.002) this.kick = this.kickV = 0; this.jp = clamp(this.jp, -0.6, 0.7); this.jr = clamp(this.jr, -0.55, 0.55); this.jy = clamp(this.jy, -0.5, 0.5); if (Math.abs(this.jp) + Math.abs(this.jr) + Math.abs(this.jy) + (Math.abs(this.jpv) + Math.abs(this.jrv) + Math.abs(this.jyv)) * 0.05 < 0.0015) this.jp = this.jr = this.jy = this.jpv = this.jrv = this.jyv = 0;
  }
  // the chest rises and falls; after a sprint deeper and faster, for a while
  breathe(dt) {
    const s = this.moveSpeed; this.fat = clamp(this.fat + dt * (s > 5 ? 0.14 : s > 3 ? 0.035 : -0.055), 0, 1); const k = this.fat; this.bp = (this.bp + dt * 6.283 * (0.24 + 0.5 * k)) % 6.283; const b = Math.sin(this.bp), a = (0.008 + 0.034 * k) * (1 - 0.6 * this.runW) * (1 - 0.7 * this.aimW);
    turn(J.spine2, 1, 0, 0, a * (0.35 - b) + 0.05 * k * (1 - this.gw)); turn(J.lclav, 0, 0, 1, a * 0.8 * b); turn(J.rclav, 0, 0, 1, -a * 0.8 * b); turn(J.neck, 1, 0, 0, a * b * 0.6);
  }
  // jumping: out of a run one knee up, the other leg trailing; from standing the legs stretch, tuck a little at the top and reach for the ground, the arms swing up and
  // come down again. rise: 1 on the way up, 0 at the top, -1 on the way down. For the longer falls features/falls.js adds more
  airPose() {
    const a = this.air * Math.max(0, 1 - (this._wm || 0) - (this._wl || 0)), r = this.jumpLeg ? 1 : -1, run = Math.min(1, this.moveSpeed / 4), q = 1 - run, L = r > 0 ? J.lthigh : J.rthigh, R = r > 0 ? J.rthigh : J.lthigh, up = this.riseS.x, tk = (1 - 0.7 * q * up * up) * (1 - 0.3 * q), hi = q * smooth(-0.6, 0.9, up), low = 1 - 0.85 * smooth(-0.35, -0.95, up), al = a * low; // (low: the legs reach for the ground before they get there)
    turn(L, 1, 0, 0, -al * (0.45 * tk + 0.35 * run)); fold(L + 1, al * (0.75 * tk + 0.35 * run)); turn(R, 1, 0, 0, -al * (0.35 * tk - 0.45 * run)); fold(R + 1, al * (0.6 * tk + 0.2 * run)); if (q > 0) { turn(L + 2, 1, 0, 0, a * 0.5 * q * up * up); turn(R + 2, 1, 0, 0, a * 0.5 * q * up * up); }
    turn(J.lup, 1, 0, 0, -a * (0.1 * q + 0.75 * hi)); turn(J.rup, 1, 0, 0, -a * (0.05 * q + 0.8 * hi)); turn(J.lup, 0, 0, 1, a * (0.4 + 0.15 * q)); turn(J.rup, 0, 0, 1, -a * (0.4 + 0.15 * q)); turn(J.lfore, 1, 0, 0, -a * (0.25 + 0.2 * hi)); turn(J.rfore, 1, 0, 0, -a * (0.25 + 0.25 * hi)); turn(J.spine1, 1, 0, 0, a * 0.1 * (1 - 1.6 * hi));
  }

  // eyes first, then the head, a little of the chest
  applyLook(dt, near) {
    const calm = 1 - Math.min(1, this.moveSpeed / 0.9), lim = 0.72 + 0.5 * calm, drop = 1.15 + 0.6 * calm; /* standing: over the shoulder; walking: hardly more than the eyes can reach, and whatever lies behind is let go */ let w = 0; if (this.look) { const P = this.root.position, x = this.look.x - P.x, z = this.look.z - P.z, y = this.look.y - (P.y + 1.62 * this.size), a = angWrap(Math.atan2(x, z) - this.heading), far = Math.hypot(x, z); if (Math.abs(a) < drop) { w = 1 - 0.8 * Math.max(0, (Math.abs(a) - lim) / (drop - lim)) * (1 - calm); this.wantY = clamp(a, -lim, lim); this.wantP = clamp(Math.atan2(y, Math.max(far, 0.3)), -0.45, 0.4); } }
    this.lookW = damp(this.lookW, w, w > this.lookW ? 4 : 6, dt); if (this.lookW < 0.01) return; const k = this.lookW; this.ly = damp(this.ly, clamp(this.wantY || 0, -lim, lim), 8, dt); this.lp = damp(this.lp, this.wantP || 0, 9, dt); const y = this.ly * k * (1 - 0.35 * this.runW) * (1 - this.aimW), p = -this.lp * k; if (Math.abs(y) > 0.003) { turn(J.spine2, 0, 1, 0, y * 0.16); turn(J.neck, 0, 1, 0, y * 0.3); turn(J.head, 0, 1, 0, y * 0.38); } if (Math.abs(p) > 0.003) { const a = this.ly * 0.7, c = Math.cos(a), s = Math.sin(a); turn(J.neck, c, 0, -s, p * 0.35); turn(J.head, c, 0, -s, p * 0.5); } void near;
  }

  // The clips stare at the ground and look about by themselves, and what applyLook adds comes on top of that: here the face gets the direction that is meant. Aiming: at the
  // target. Else: level, or where he looks, and never further round than a neck goes. Gestures keep their own head.
  faceTo(target) {
    const f = this.rig.face, h = J.head * 3, v = rotV(_w, G, J.head * 4, f[0], f[1], f[2]), fx = v[0], fy = v[1], fz = v[2]; let x, y, z, w = 1;
    if (target) { this.toMe(target, v); x = v[0] - X[h]; y = v[1] - X[h + 1] - 0.08; z = v[2] - X[h + 2]; const l = Math.hypot(x, y, z) || 1; x /= l; y /= l; z /= l; w = fade01(this.aimW); if (z < 0.1) return; }
    else {
      const k = 1 - this.gestureW, yaw = Math.atan2(fx, fz), pit = Math.asin(clamp(fy, -1, 1)), a = clamp(yaw + (this.ly * 0.84 - yaw) * this.lookW * k, -1.25, 1.25), p = pit + (this.lp * this.lookW - 0.03 - pit) * 0.75 * k; x = Math.sin(a) * Math.cos(p); y = Math.sin(p); z = Math.cos(a) * Math.cos(p);
    }
    const ax = fy * z - fz * y, ay = fz * x - fx * z, az = fx * y - fy * x, n = Math.hypot(ax, ay, az); if (n < 1e-4) return; const t = Math.min(1.2, Math.atan2(n, fx * x + fy * y + fz * z)) * w; turnJoint(J.neck, ax / n, ay / n, az / n, t * 0.4); turnJoint(J.head, ax / n, ay / n, az / n, t);
  }

  // a world point in this person's space
  toMe(v, o) { const R = this.root, x = v.x - R.position.x, y = v.y - R.position.y, z = v.z - R.position.z, s = Math.sin(this.heading), c = Math.cos(this.heading), k = 1 / this.size; o[0] = (x * c - z * s) * k; o[1] = y * k; o[2] = (x * s + z * c) * k; return o; }
  // aiming turns hips, chest and head towards the target, then both hands bring the gun up in front of the eyes
  aimSpine() { const t = this.toMe(this.aim, _w), w = Math.min(1, this.aimW), yaw = clamp(Math.atan2(t[0], t[2]), -1.3, 1.3), p = clamp(Math.atan2(t[1] - 1.42, Math.hypot(t[0], t[2])), -0.9, 0.9); turn(J.spine1, 0, 1, 0, yaw * 0.32 * w); turn(J.spine2, 0, 1, 0, yaw * 0.34 * w); turn(J.neck, 0, 1, 0, yaw * 0.16 * w); turn(J.head, 0, 1, 0, yaw * 0.16 * w); const c = Math.cos(yaw), s = Math.sin(yaw); turn(J.spine1, c, 0, -s, -p * 0.22 * w); turn(J.spine2, c, 0, -s, -p * 0.24 * w); turn(J.neck, c, 0, -s, -p * 0.2 * w + 0.1 * w); turn(J.head, c, 0, -s, -p * 0.2 * w); }
  aimArms() {
    const t = this.toMe(this.aim, _w), w = fade01(this.aimW), i = J.lup * 3, j = J.rup * 3, cx = (X[i] + X[j]) / 2, cy = (X[i + 1] + X[j + 1]) / 2 + 0.05, cz = (X[i + 2] + X[j + 2]) / 2; let dx = t[0] - cx, dy = t[1] - cy, dz = t[2] - cz; const l = Math.hypot(dx, dy, dz) || 1; dx /= l; dy /= l; dz /= l; const fl = Math.hypot(dx, dz) || 1e-3, rx = -dz / fl, rz = dx / fl; // r = to the right of the aim
    const k = this.kick, d = 0.46 - 0.06 * k, up = 0.045 * k, bk = 0.27 - 0.42 * k; // (the shot throws the hands back and the muzzle up)
    let ux = -dy * dx, uy = 1 - dy * dy, uz = -dy * dz; const ul = Math.hypot(ux, uy, uz) || 1; ux /= ul; uy /= ul; uz /= ul;
    const hx = cx + dx * d + rx * 0.035, hy = cy + dy * d + up, hz = cz + dz * d + rz * 0.035, a = J.rhand * 3, b = J.lhand * 3;
    const px = X[a] + (hx - X[a]) * w, py = X[a + 1] + (hy - X[a + 1]) * w, pz = X[a + 2] + (hz - X[a + 2]) * w; reach(this.rig, J.rup, J.rfore, J.rhand, px, py, pz, rx * 0.55 - dx * 0.2, -0.85, rz * 0.55 - dz * 0.2); this.hand(J.rhand, dx - ux * bk, dy - uy * bk, dz - uz * bk, -rx, 0, -rz, w); // (the wrist bends a little: the grip leans back)
   
// the second hand lies on the free side of the grip, its fingers over those of the first one
    const gx = hx + dx * 0.022 - rx * 0.079 - ux * 0.03, gy = hy + dy * 0.022 - uy * 0.03, gz = hz + dz * 0.022 - rz * 0.079 - uz * 0.03; reach(this.rig, J.lup, J.lfore, J.lhand, X[b] + (gx - X[b]) * w, X[b + 1] + (gy - X[b + 1]) * w, X[b + 2] + (gz - X[b + 2]) * w, -rx * 0.55 - dx * 0.2, -0.85, -rz * 0.55 - dz * 0.2); this.hand(J.lhand, dx * 0.84 + rx * 0.4 - ux * 0.2, dy * 0.84 - uy * 0.2, dz * 0.84 + rz * 0.4 - uz * 0.2, rx - dx * 0.45, 0.12, rz - dz * 0.45, w);
  }
  // hand b: fingers point along f, the palm faces p
  hand(b, fx, fy, fz, px, py, pz, w = 1) { rotV(_w, G, b * 4, 1, 0, 0); aimJoint(b, _w[0], _w[1], _w[2], fx, fy, fz, w); const l = Math.hypot(fx, fy, fz) || 1; fx /= l; fy /= l; fz /= l; const q = px * fx + py * fy + pz * fz; px -= q * fx; py -= q * fy; pz -= q * fz; rotV(_w, G, b * 4, 0, 1, 0); const e = _w[0] * fx + _w[1] * fy + _w[2] * fz; aimJoint(b, _w[0] - e * fx, _w[1] - e * fy, _w[2] - e * fz, px, py, pz, w); }

  // ---------------- sitting at a wheel ----------------
  // drive: F a point on the floor under the seat, L and R where the hands go, elbowL and elbowR; all in the world
  poseSeat(dt) {
    const rig = this.rig, d = this.drive, R = this.root, P = this._sp || (this._sp = Array.from({ length: 5 }, () => new Float64Array(3))); R.updateWorldMatrix(true, false); _i.copy(R.matrixWorld).invert(); [d.F, d.L, d.R, d.elbowL, d.elbowR].forEach((v, i) => { if (!v) return; _v1.copy(v).applyMatrix4(_i); P[i][0] = _v1.x; P[i][1] = _v1.y; P[i][2] = _v1.z; });
    // leaning with the car: the acceleration of the seat, in the seat's own directions
    const q = this._dq || (this._dq = { p: new THREE.Vector3(), v: new THREE.Vector3(), a: new THREE.Vector3(), w: new THREE.Vector3(), n: 3, T: -9 }); if (this.clock - q.T > 0.4) { q.n = 3; q.a.set(0, 0, 0); q.p.copy(d.F); } q.T = this.clock;
    if (dt > 1e-4) { q.w.subVectors(d.F, q.p).divideScalar(dt); q.p.copy(d.F); if (q.n > 0) { q.n--; q.v.copy(q.w); } else if (q.w.lengthSq() > 14400) q.a.set(0, 0, 0); else { q.w.sub(q.v).multiplyScalar(1 - Math.exp(-8 * dt)); q.v.add(q.w); q.a.lerp(q.w.divideScalar(dt), 1 - Math.exp(-5 * dt)); } } const e = R.matrixWorld.elements, fwd = q.a.x * e[8] + q.a.y * e[9] + q.a.z * e[10], side = q.a.x * e[0] + q.a.y * e[1] + q.a.z * e[2], sway = clamp(-fwd * 0.009, -0.1, 0.12), roll = clamp(side * 0.011, -0.12, 0.12);
    const C = this.clips; begin(); mix(C.sit, this.clock % C.sit.duration, 1, 0, NB); mix(C.run, 0.1, 9, 22, NB); mixHips(C.sit, this.clock % C.sit.duration, 1); mixed(0, NB); H[1] += rig.lift; walk(rig);
    // the back rests against the seat
    const n = J.neck * 3, lean = Math.atan2(X[n + 2] - X[2], X[n + 1] - X[1]), want = d.lean ?? -0.36; turnNow(rig, J.pelvis, 1, 0, 0, (want - lean) * 0.75, BODY - 1); turnNow(rig, J.spine1, 1, 0, 0, (want - lean) * 0.25 + sway, J.rhand); if (d.L) { const arm = (rig.len[J.lfore] + rig.len[J.lhand]) * 0.9; let far = 0; for (let l = 0; l < 2; l++) { const i = (l ? J.rup : J.lup) * 3, t = P[1 + l]; far = Math.max(far, Math.hypot(t[0] - X[i], t[1] - X[i + 1], t[2] - X[i + 2]) - arm); } if (far > 0) turnNow(rig, J.spine1, 1, 0, 0, Math.min(0.42, far * 2.4), J.rhand); } turnNow(rig, J.spine1, 0, 0, 1, roll, J.rhand); this.lookSeat(dt); const y = this.ly, hp = -want * 0.62 - sway * 0.7; turnNow(rig, J.neck, 1, 0, 0, hp * 0.6, J.head); turnNow(rig, J.neck, 0, 1, 0, y * 0.45, J.head); turnNow(rig, J.head, 0, 1, 0, y * 0.5, J.head); turnNow(rig, J.head, 1, 0, 0, hp * 0.4 - this.lp * 0.6, J.head); turnNow(rig, J.head, 0, 0, 1, -roll * 0.7, J.head);
    { const f = rig.face, v = rotV(_w, G, J.head * 4, f[0], f[1], f[2]), c = Math.cos(y), n = Math.sin(y); turnJoint(J.head, c, 0, -n, clamp(Math.asin(clamp(v[1], -1, 1)) - (this.lp * 0.7 - 0.04), -0.6, 0.6)); } // the eyes on the road, not in his lap
    for (let l = 0; l < 2; l++) { // legs to the pedals
      const s = l ? -1 : 1, a = l ? J.rthigh : J.lthigh, i = a * 3, u = rig.len[a + 1], c = rig.len[a + 2], hgt = Math.max(0.02, X[i + 1] - P[0][1] - 0.1), D2 = u * u + c * c - 2 * u * c * Math.cos(2 + Math.max(0, 0.3 - hgt) * 0.8), z = Math.sqrt(Math.max(D2 - hgt * hgt, 0.04)); reach(rig, a, a + 1, a + 2, X[i] + s * 0.05, X[i + 1] - hgt, X[i + 2] + z, s * 0.2, 0.6, 0.5); rotV(_w, G, (a + 2) * 4, rig.off[(a + 3) * 3], rig.off[(a + 3) * 3 + 1], rig.off[(a + 3) * 3 + 2]); aimJoint(a + 2, _w[0], _w[1], _w[2], s * 0.08, -0.17, 1); toChild(rig, a + 3);
    }
    if (d.L) for (let l = 0; l < 2; l++) { const t = P[1 + l], o = P[2 - l], b = P[3 + l], up = l ? J.rup : J.lup, i = up * 3, hx = t[0], hy = t[1], hz = t[2]; reach(rig, up, up + 1, up + 2, hx, hy, hz, b[0] - X[i], b[1] - X[i + 1], b[2] - X[i + 2]); // fingers around the rim, palms on it
      const f = (up + 1) * 3; let ax = X[f + 3] - X[f], ay = X[f + 4] - X[f + 1], az = X[f + 5] - X[f + 2]; const m = Math.hypot(ax, ay, az) || 1, rx = o[0] - t[0], ry = o[1] - t[1], rz = o[2] - t[2], r = Math.hypot(rx, ry, rz) || 1; ax = ax / m + (0.5 * rx) / r; ay = ay / m + (0.5 * ry) / r; az = az / m + (0.5 * rz) / r; this.hand(up + 2, ax, ay, az, rx / r, ry / r, rz / r - 0.4, 1); }
    commit(rig, this.joints, NB); this.face(dt);
  }
  lookSeat(dt) { let y = 0, p = 0; if (this.look) { const e = this.root.matrixWorld.elements, x = this.look.x - e[12], yy = this.look.y - e[13] - 0.6, z = this.look.z - e[14], a = Math.atan2(x * e[0] + yy * e[1] + z * e[2], x * e[8] + yy * e[9] + z * e[10]); if (Math.abs(a) < 2.4) { y = clamp(a, -1.2, 1.2); p = clamp(Math.atan2(x * e[4] + yy * e[5] + z * e[6], Math.hypot(x, z)), -0.35, 0.3); } } this.ly = damp(this.ly, y, 7, dt); this.lp = damp(this.lp, p, 7, dt); }

  face() {}

  dispose2() { if (this.ragdoll) this.ragdoll.dispose(); this.ragdoll = null; this.root.removeFromParent(); for (const m of this.meshes) if (m.skeleton) m.skeleton.dispose(); }
  dispose() { this.root.removeFromParent(); }
}
void UPV; void _m;

// what other modules do to a finished pose, in this order: f(person, dt)
export const LAYERS = [];
export { BONES, LOCO, rotateBoneWorld };
