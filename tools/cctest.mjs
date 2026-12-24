import RAPIER from '@dimforge/rapier3d-compat';
await RAPIER.init();
const w = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
const b = w.createRigidBody(RAPIER.RigidBodyDesc.fixed());
const big = process.argv[2] === 'big';
w.createCollider(RAPIER.ColliderDesc.cuboid(big ? 615 : 50, 0.5, big ? 840 : 50).setTranslation(big ? -185 : 0, -0.5, 0), b);
w.createCollider(RAPIER.ColliderDesc.cuboid(5, 0.125, 20).setTranslation(5, 0.025, 0), b);
const kb = w.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(5, 0.2, 0));
const kc = w.createCollider(RAPIER.ColliderDesc.capsule(0.55, 0.3).setTranslation(0, 0.86, 0), kb);
const cc = w.createCharacterController(0.03); cc.enableAutostep(0.42, 0.2, true); cc.enableSnapToGround(0.45); cc.setMaxSlopeClimbAngle(0.9); cc.setMinSlopeSlideAngle(0.95);
let vy = 0;
for (let i = 0; i < 300; i++) {
  vy -= 15 / 60; 
  cc.computeColliderMovement(kc, { x: -0.06, y: vy / 60, z: 0 });
  const m = cc.computedMovement(); if (cc.computedGrounded() && vy < 0) vy = -0.5;
  const t = kb.translation(); kb.setNextKinematicTranslation({ x: t.x + m.x, y: t.y + m.y, z: t.z + m.z }); w.step();
  if (i % 25 === 0) console.log(i, 'x', kb.translation().x.toFixed(2), 'y', kb.translation().y.toFixed(4), cc.computedGrounded());
}
