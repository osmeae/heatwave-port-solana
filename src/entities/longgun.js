// Both hands on a long gun, for soldiers (game/army.js) and whoever else carries one: the right fist closes around the pistol grip, the left one lies under the fore-end.
// O = middle of the grip, s = the way of the barrel, u = up, l = to the right (all in the world, each of length 1), fg = middle of the left fist in the gun's own directions
// [forward, up], F and R = forward and right of the person. When the arm is too short O moves to where the hand really is: draw the gun there. Makes no garbage.
import * as THREE from 'three';
import { solveTwoBone } from './characters.js';

const V = () => new THREE.Vector3(), X = V(), Y = V(), Z = V(), W = V(), E = V(), G = V(), UP = new THREE.Vector3(0, 1, 0), M = new THREE.Matrix4(), Q = new THREE.Quaternion(), P = new THREE.Quaternion();
const turn = (bone) => { Q.setFromRotationMatrix(M.makeBasis(X, Y, Z)); bone.quaternion.copy(bone.parent.getWorldQuaternion(P).invert().multiply(Q)); bone.updateMatrixWorld(true); };

export function holdLong(B, O, s, u, l, fg, F, R) {
  G.copy(u).multiplyScalar(0.966).addScaledVector(s, 0.257); Y.copy(l).negate(); X.crossVectors(Y, G).normalize(); Z.crossVectors(X, Y); // the grip leans back by 15 degrees
  W.copy(O).addScaledVector(X, -0.075).addScaledVector(Y, -0.035); B.rup.getWorldPosition(E).addScaledVector(R, 0.45).addScaledVector(UP, -0.42).addScaledVector(F, -0.1); solveTwoBone(B.rup, B.rfore, B.rhand, W, E, 1); turn(B.rhand);
  B.rhand.getWorldPosition(O).addScaledVector(X, 0.075).addScaledVector(Y, 0.035);
  Y.copy(u).multiplyScalar(0.9).addScaledVector(l, 0.35).normalize(); X.copy(l).multiplyScalar(0.75).addScaledVector(s, 0.65); X.addScaledVector(Y, -X.dot(Y)).normalize(); Z.crossVectors(X, Y);
  W.copy(O).addScaledVector(s, fg[0]).addScaledVector(u, fg[1]).addScaledVector(X, -0.07).addScaledVector(Y, -0.03); B.lup.getWorldPosition(E).addScaledVector(UP, -0.6).addScaledVector(R, -0.15).addScaledVector(F, 0.15); solveTwoBone(B.lup, B.lfore, B.lhand, W, E, 1); turn(B.lhand);
}
