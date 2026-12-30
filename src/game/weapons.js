import * as THREE from 'three';
import { GROUPS } from '../world/physics.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { clamp } from '../core/utils.js';
import { hwPh } from '../core/vendor-hooks.js';
import { HWX } from '../core/hooks.js';

// Guns and fists: hitscan bullets against the city, cars and people; muzzle flash, tracers, impacts.
const _v = new THREE.Vector3(), _a = new THREE.Vector3(), _b = new THREE.Vector3(), _x = new THREE.Vector3(), _y = new THREE.Vector3(), _z = new THREE.Vector3(), _q = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0);
const TILT_C = Math.cos(0.26), TILT_S = Math.sin(0.26); // the grip of a pistol leans 15 degrees against the barrel

export class Weapons {
  constructor(game) { this.g = game; this.guns = new Map(); }

  // Nobody shoots in the first seconds, so a phone does not wait for the pistol: until it has arrived, a hand holds nothing
  async init() {
    if (!hwPh()) return this.load(); this.gunGeo = new THREE.BufferGeometry(); this.gunGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(9), 3)); this.gunMat = new THREE.MeshBasicMaterial({ visible: false }); this.gunLen = 0.2;
    this.late = async () => { const g0 = this.gunGeo; await this.load(); for (const m of this.guns.values()) if (m.geometry === g0) { m.geometry = this.gunGeo; m.material = this.gunMat; } };
  }
  async load() {
    const g = await this.g.assets.gltf('props/service_pistol.glb');
    g.scene.updateMatrixWorld(true);
    const geos = []; let mat = null;
    // The file is a tray with the pistol laid out in pieces: the full magazine lies 10 cm behind it and belongs into the grip
    const PARTS = /^service_pistol_(pistol_a|slide_a|hammer_a|trigger_a|magazine_loaded)$/;
    g.scene.traverse((o) => {
      if (!o.isMesh) return; const part = PARTS.test(o.name) ? o : PARTS.test(o.parent.name) ? o.parent : null; if (!part) return;
      const geo = o.geometry.clone(); geo.applyMatrix4(o.matrixWorld); if (/magazine/.test(part.name)) geo.translate(-part.position.x, 0, 0);
      for (const a of Object.keys(geo.attributes)) if (!['position', 'normal', 'uv'].includes(a)) geo.deleteAttribute(a);
      geos.push(geo.index ? geo.toNonIndexed() : geo); mat = o.material;
    });
    let geo = mergeGeometries(geos);
    geo.computeBoundingBox();
    const bb = geo.boundingBox, size = bb.getSize(new THREE.Vector3());
    // muzzle along +x, y up; the origin is the middle of the grip, where the fist closes
    geo.translate(0.014, 0.006, -(bb.min.z + bb.max.z) / 2);
    this.gunGeo = geo; this.gunMat = mat; this.gunLen = size.x;
    this.g.world.setupMaterial(mat);
  }

  // a pistol mesh for whoever needs one (player, cops)
  gunFor(owner) {
    let m = this.guns.get(owner);
    if (!m) { m = owner.soldier && HWX.arsenal.model ? new THREE.Mesh(...HWX.arsenal.model('rifle')) : new THREE.Mesh(this.gunGeo, this.gunMat); m.castShadow = true; m.matrixAutoUpdate = false; this.g.engine.scene.add(m); this.guns.set(owner, m); }
    return m;
  }
  dropGun(owner) { const m = this.guns.get(owner); if (m) { m.removeFromParent(); this.guns.delete(owner); } }

  // put the gun in the right hand: the grip lies in the closed fist, the barrel goes with the hand, or points at the target when he aims
  placeGun(owner, c, aimPoint, visible) {
    const m = this.gunFor(owner);
    m.visible = visible; if (owner.soldier && owner.c && HWX.army) { HWX.army.carry(owner, m); return; } // long guns are held with both hands
    const up = c.aimW > 0.4 && !!aimPoint; if (owner !== this.g.player) { c.holdR = visible ? 'grip' : null; c.holdL = visible && up ? 'wrap' : null; }
    if (!visible) return;
    const at = c.bones.rhand.getWorldPosition(_a), q = c.bones.rhand.getWorldQuaternion(_q), X = _x.set(1, 0, 0).applyQuaternion(q), Z = _z.set(0, 0, 1).applyQuaternion(q);
    at.addScaledVector(X, 0.078).addScaledVector(_y.set(0, 1, 0).applyQuaternion(q), 0.034);
    const dir = _v.copy(X).multiplyScalar(TILT_C).addScaledVector(Z, TILT_S), top = _y.copy(Z).multiplyScalar(TILT_C).addScaledVector(X, -TILT_S); // (a pistol grip leans back)
    if (aimPoint && c.aimW > 0.3) { const w = clamp((c.aimW - 0.3) / 0.5, 0, 1) * (1 - (owner.hwRlK || 0)); // (not while he changes the magazine)
      _b.copy(aimPoint).sub(at).normalize(); dir.lerp(_b, w); if (c.kick) dir.addScaledVector(UP, c.kick * 0.2); dir.normalize(); top.lerp(UP, w); if (Math.abs(top.dot(dir)) > 0.95) top.set(Math.sin(c.heading), 0.2, Math.cos(c.heading)); }
    const z = _z.crossVectors(dir, top).normalize(); top.crossVectors(z, dir).normalize();
    m.matrix.makeBasis(dir, top, z).setPosition(at); m.matrixWorldNeedsUpdate = true;
  }

  // ray against people: standing capsules, or the body on the ground
  rayPeds(o, d, maxT, exclude) {
    let best = null, bt = maxT;
    for (const p of this.g.peds.list) {
      if (p === exclude) continue;
      const h = this.rayPerson(o, d, p.pos, p.state === 'down' || p.state === 'dead' ? p.c.ragdoll : null);
      if (h !== null && h < bt) { bt = h; best = { ped: p, t: h }; }
    }
    return best;
  }
  rayPerson(o, d, pos, ragdoll) {
    if (ragdoll && !ragdoll.frozen) { const c = ragdoll.pelvisPos(_a); return raySphere(o, d, c, 0.4); }
    if (ragdoll) return null;
    _a.set(pos.x, pos.y + 0.3, pos.z); _b.set(pos.x, pos.y + 1.6, pos.z);
    return rayCapsule(o, d, _a, _b, 0.3);
  }

  fire(shooter, muzzle, target, opts = {}) {
    let g = this.g,
      isPlayer = shooter === g.player,
      dir = target.clone().sub(muzzle).normalize(),
      sp = opts.spread || 0;
    if (!isPlayer && shooter.c && shooter.c.recoil) shooter.c.recoil(0.8);
    dir.x += (Math.random() - 0.5) * sp * 2;
    dir.y += (Math.random() - 0.5) * sp * 2;
    dir.z += (Math.random() - 0.5) * sp * 2;
    dir.normalize();
    let exBody = shooter.vehicle ? shooter.vehicle.body : undefined,
      hit = g.physics.ray(muzzle.x, muzzle.y, muzzle.z, dir.x, dir.y, dir.z, 220, GROUPS.STATIC | GROUPS.CAR | GROUPS.PROP, undefined, exBody),
      t2 = hit ? hit.toi : 220,
      what = hit ? 'world' : null,
      ph = this.rayPeds(muzzle, dir, t2, shooter.isPed ? shooter : null);
    if ((ph && ((t2 = ph.t), (what = 'ped')), !isPlayer && g.player.state !== 'dead')) {
      let pp = g.player.state === 'car' ? null : this.rayPerson(muzzle, dir, g.player.renderPos, g.player.c.ragdoll);
      if (pp !== null && pp < t2) {
        t2 = pp;
        what = 'player';
      }
    }
    let point = muzzle.clone().addScaledVector(dir, t2);
    g.fx.muzzle(muzzle, dir);
    g.fx.tracer(muzzle, point);
    g.audio.play(isPlayer ? 'gun' : 'gun_npc', {
      pos: muzzle,
    });
    let copShot = shooter.role === 'cop';
    if (what === 'ped' && copShot && ph.ped.role === 'cop') {
      g.fx.sparks(point, 2);
    } else if (what === 'ped') {
      ph.ped.damage(opts.damage || 30, shooter, dir, point);
      g.fx.blood(point, dir);
    } else if (what === 'player') {
      g.player.damage(opts.damage || 10, shooter, dir.clone().multiplyScalar(20), 'gun');
      g.fx.blood(point, dir);
      g.hud.hitFrom(muzzle);
    } else if (what === 'world') {
      let v = g.vehicles.byCollider.get(hit.collider.handle),
        n = new THREE.Vector3(hit.nx, hit.ny, hit.nz);
      if (v) {
        if (
          (HWX.cb ? HWX.cb.car(v, point, dir, 6) : g.fx.sparks(point, 6),
          (v.health -= (opts.damage || 30) * 1.4 * (copShot && v.police ? 0.1 : 1)),
          HWX.carHole && HWX.carHole(v, muzzle, dir),
          !isPlayer && v === g.player.vehicle && HWX.stray && HWX.stray(v, muzzle, dir, point, shooter),
          (v.lastShooter = shooter),
          g.audio.play('bullet_metal', {
            pos: point,
          }),
          v.ai && !v.ai.crashed && v.kinematic && Math.random() < 0.4 && (v.ai.speed *= 0.3),
          v.driver && v.driver.isPed && v.driver.damage && v.driver.damage(opts.damage * 0.5, shooter, dir, point),
          v.police && v.crew)
        ) {
          for (let cop of v.crew) {
            if (cop.alive && cop.inCar) {
              cop.alert = true;
            }
          }
        }
      } else {
        g.fx.impact(point, n, hit.user && hit.user.kind);
        g.audio.play('ricochet', {
          pos: point,
          vol: 0.5,
        });
      }
    }
    if (isPlayer) {
      g.peds.panic(muzzle, shooter, 50);
      g.police.crime('gunfire', muzzle);
      if (what) {
        g.hud.hitMarker(what === 'ped');
      }
    }
    return {
      what: what,
      point: point,
      ped: ph && ph.ped,
    };
  }

  // a fist or a foot lands (K: which one, entities/strikes.js)
  punch(p, K) {
    const g = this.g;
    const f = new THREE.Vector3(Math.sin(p.heading), 0, Math.cos(p.heading));
    const target = g.peds.nearest(p.renderPos, K.leg ? 1.75 : 1.6, (q) => { const d = q.pos.clone().sub(p.renderPos); d.y = 0; return d.normalize().dot(f) > 0.45 && q.state !== 'down'; });
    if (!target) return;
    const dir = target.pos.clone().sub(p.renderPos).setY(0).normalize().applyAxisAngle(UP, K.side); // a hook pushes the head to the side
    g.audio.play('punch', { pos: target.pos });
    target.damage(K.dmg, p, dir, null);
    const last = K.leg || K.under; // a kick or an uppercut ends the row: whoever is weak goes down
    if (target.alive && (target.health < 40 || Math.random() < (last ? 0.6 : 0.12))) target.knockDown(dir.clone().multiplyScalar(K.leg ? 3.2 : 2.5).add(new THREE.Vector3(0, K.under ? 2.2 : 1.4, 0)), dir.clone().multiplyScalar(K.leg ? 48 : 35));
    if (target.role === 'cop') g.police.crime('assaultcop', target.pos);
    else g.police.crime('assault', target.pos);
    g.cam.shake(last ? 0.22 : 0.13);
  }

  update(dt) {
    const g = this.g, p = g.player;
    const show = p.weapon === 'pistol' && !(p.hwAway && p.hwDraw) && (p.state === 'foot' || (p.state === 'enter' && !p.entry?.tank)); // both hands are needed on a tank
    this.placeGun(p, p.c, p.c.aim, show);
  }
}

function raySphere(o, d, c, r) {
  const ox = o.x - c.x, oy = o.y - c.y, oz = o.z - c.z;
  const b = ox * d.x + oy * d.y + oz * d.z, cc = ox * ox + oy * oy + oz * oz - r * r;
  const h = b * b - cc; if (h < 0) return null;
  const t = -b - Math.sqrt(h); return t > 0 ? t : null;
}
// closest approach between the ray and the capsule's segment
function rayCapsule(o, d, a, b, r) {
  const ux = b.x - a.x, uy = b.y - a.y, uz = b.z - a.z;
  const wx = o.x - a.x, wy = o.y - a.y, wz = o.z - a.z;
  const A = d.x * d.x + d.y * d.y + d.z * d.z, B = d.x * ux + d.y * uy + d.z * uz, C = ux * ux + uy * uy + uz * uz;
  const D = d.x * wx + d.y * wy + d.z * wz, E = ux * wx + uy * wy + uz * wz;
  const den = A * C - B * B;
  let t = den > 1e-8 ? (B * E - C * D) / den : 0, s = den > 1e-8 ? (A * E - B * D) / den : 0;
  s = clamp(s, 0, 1);
  t = Math.max(0, (B * s - D) / A);
  const px = o.x + d.x * t - (a.x + ux * s), py = o.y + d.y * t - (a.y + uy * s), pz = o.z + d.z * t - (a.z + uz * s);
  const dist2 = px * px + py * py + pz * pz;
  if (dist2 > r * r) return null;
  return Math.max(0, t - Math.sqrt(r * r - dist2));
}
