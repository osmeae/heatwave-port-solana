import * as THREE from 'three';
import { HWX } from '../core/hooks.js';
import { farMap, FAR } from './farmap.js';
import { buildFaraway, makeFarMaterial, lightFar } from './faraway.js';

// Keeps the outdoors going: jobs that may take their time (they run in slices of a few milliseconds after the start), and the few numbers
// the shaders of sea and plants need every frame.
export class Nature {
  constructor(world) { this.world = world; this.jobs = [this.map(), this.country()]; this.high = false; }

  // the map of the surrounding country; until it is there the horizon is open sea
  *map() { const it = farMap(THREE.DataUtils.toHalfFloat); let r; while (!(r = it.next()).done) yield; const t = this.world.farTex; t.dispose(); t.image = { data: r.value, width: FAR.n, height: FAR.n }; t.needsUpdate = true; }

  *country() { const W = this.world, m = makeFarMaterial(W), it = buildFaraway(W, m); let r; while (!(r = it.next()).done) yield; this.far = r.value; W.group.add(this.far); }

  work(ms) { const end = performance.now() + ms; while (this.jobs.length && performance.now() < end) if (this.jobs[0].next().done) this.jobs.shift(); }
  finish() { this.work(1e9); } // tests: everything now

  update(dt, cam) {
    if (this.jobs.length) this.work(HWX.g && HWX.g.state === 'play' ? 1.5 : 6);
    if (this.world.sea) this.world.sea.userData.place(cam); // the sea reaches as far as one can see, wherever one flies
    this.boats(cam); if (this.far) lightFar(this.far.material, this.world.sky);
    // from the air everything is far away: the picture's depth is shared out differently then (roofs and roads would flicker otherwise)
    const c = this.world.engine.camera, high = cam.y > (this.high ? 45 : 60); if (high !== this.high) { this.high = high; c.near = high ? 0.8 : 0.3; c.updateProjectionMatrix(); this.world.sky.csm.updateFrustums(); }
  }
  // white water around the hulls of the nearest boats (x, z, half length along the boat)
  boats(cam) {
    const S = this.world.boatSpots, B = HWX.boat && HWX.boat.sys && HWX.boat.sys.boats; if (!S || !B) return; let n = 0;
    for (const b of B) { if (n > 3) break; if (!(Math.abs(b.x - cam.x) + Math.abs(b.z - cam.z) < 160) || b.dead) continue; const L = (b.len || 5) * 0.5; S[n++].set(b.x, b.z, Math.sin(b.yaw) * L, Math.cos(b.yaw) * L); }
    for (; n < 4; n++) S[n].set(0, 0, 0, 0);
  }
}
