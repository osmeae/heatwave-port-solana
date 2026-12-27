// Help for thumbs that aim. Touch screens only: mouse and controller stay exactly as they are. Switch: "Help with aiming" in the settings.
//   1. AIM or FIRE goes down: the view turns quickly onto the nearest enemy who stands close to the middle and can be seen.
//   2. While the sight is on an enemy or right beside him, the thumb turns the view more slowly, and the view goes along when he moves.
// Enemies only: gangs, police who are after you, people who fight you. The view is never pulled onto somebody who just walks by.
import * as THREE from 'three';
import { HWX } from '../core/hooks.js';
import { GROUPS } from '../world/physics.js';
import { angWrap, clamp } from '../core/utils.js';

const CONE = 0.42, REACH = 75, SNAP = 0.34; // how far beside the middle (radians), how far away (metres), how long the turn may take (seconds)
const S = { held: false, snap: 0, foe: null, yaw: 0, pitch: 0, at: 0, last: null, n: 0 }, _d = new THREE.Vector3();
HWX.thumbAim = S;

const foe = (g, q) => q.alive && q.pos && q.state !== 'down' && q.state !== 'dead' && (q.hwSide === 'gang' || (q.role === 'cop' && g.police.wanted > 0) || q.foe === g.player || q.state === 'fight');
// from the camera to the chest: writes the angles into S.yaw and S.pitch, returns the distance
function angles(cc, q) { const C = cc.cam.position; _d.set(q.pos.x - C.x, q.pos.y + 1.25 - C.y, q.pos.z - C.z); const l = _d.length() || 1; S.yaw = Math.atan2(_d.x, _d.z); S.pitch = -Math.asin(clamp(_d.y / l, -1, 1)); return l; }
const seen = (g, C, l) => !g.physics.ray(C.x, C.y, C.z, _d.x / l, _d.y / l, _d.z / l, l - 0.6, GROUPS.STATIC);
function find(g, cc) {
  let best = null, bs = 1e9; const P = g.player.renderPos;
  for (const q of g.peds.list) {
    if (!foe(g, q)) continue; const near = Math.hypot(q.pos.x - P.x, q.pos.z - P.z); if (near > REACH || near < 1.2) continue; const l = angles(cc, q), a = Math.abs(angWrap(S.yaw - cc.yaw)), b = Math.abs(S.pitch - cc.pitch); if (a > CONE || b > 0.5) continue;
    const s = a + b * 0.6 + near * 0.004; if (s < bs && seen(g, cc.cam.position, l)) { bs = s; best = q; }
  }
  return best;
}

HWX.cam.unshift((cc, dt, p, inp) => {
  const g = p.g, W = HWX.weapon; if (inp.device !== 'touch' || g.settings.aimHelp === false || p.state !== 'foot' || !W || W.kind !== 'gun' || !(dt > 0)) { S.held = false; S.foe = null; S.last = null; return false; }
  const held = p.aiming || inp.down('fire') || p.fireHold > 0, turned = S.last === null ? 0 : angWrap(cc.yaw - S.last), tilted = S.last === null ? 0 : cc.pitch - S.at;
  if (held && !S.held) { S.foe = find(g, cc); S.snap = S.foe ? SNAP : 0; if (S.foe) S.n++; } S.held = held;
  if (held && !S.foe && (S.wait = (S.wait || 0) - dt) <= 0) { S.wait = 0.15; const q = find(g, cc); if (q) { angles(cc, q); if (Math.abs(angWrap(S.yaw - cc.yaw)) < 0.09) S.foe = q; } } // came across one by hand
  if (!held || (S.foe && !foe(g, S.foe))) S.foe = null;
  const q = S.foe;
  if (q) {
    const l = angles(cc, q), ey = angWrap(S.yaw - cc.yaw), ep = S.pitch - cc.pitch, off = Math.hypot(ey, ep), moved = Math.abs(turned) + Math.abs(tilted);
    if (S.snap > 0) { S.snap -= dt; const k = 1 - Math.exp(-15 * dt); cc.yaw += ey * k; cc.pitch += ep * k; if (off < 0.012 || moved > 0.06) S.snap = 0; }
    else if (off < 0.1 + 0.5 / l) {
      cc.yaw -= turned * 0.42; cc.pitch -= tilted * 0.42; // calmer on the target
      if (S.of === q) { cc.yaw += angWrap(S.yaw - S.wasYaw) * 0.75; cc.pitch += (S.pitch - S.wasPitch) * 0.75; } // goes along with him
      if (moved < 1e-4) { const k = 1 - Math.exp(-2.6 * dt); cc.yaw += ey * k; cc.pitch += ep * k; }
    } else if (off > 0.3) S.foe = null; // turned away on purpose
    S.wasYaw = S.yaw; S.wasPitch = S.pitch; S.of = q;
  } else S.of = null;
  S.last = cc.yaw; S.at = cc.pitch; return false;
});
