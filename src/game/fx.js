import * as THREE from 'three';
import { clamp, lerp, rng } from '../core/utils.js';
import { hwPh } from '../core/vendor-hooks.js';
import { HWX } from '../core/hooks.js';

// Particles (fire, smoke, sparks, dust, blood), tracers, bullet holes, skid marks and light flashes.
function softTex(kind) {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d');
  if (kind === 'smoke') {
    const r = rng(5);
    for (let i = 0; i < 26; i++) {
      const x = 64 + (r() - 0.5) * 50, y = 64 + (r() - 0.5) * 50, rad = 18 + r() * 30;
      const gr = g.createRadialGradient(x, y, 0, x, y, rad);
      gr.addColorStop(0, 'rgba(255,255,255,0.22)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
    }
    const m = g.createRadialGradient(64, 64, 20, 64, 64, 64);
    m.addColorStop(0, 'rgba(0,0,0,0)'); m.addColorStop(1, 'rgba(0,0,0,1)');
    g.globalCompositeOperation = 'destination-out'; g.fillStyle = m; g.fillRect(0, 0, 128, 128);
  } else {
    const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.25, 'rgba(255,255,255,0.75)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

class Particles {
  constructor(n, additive, tex) {
    this.n = n; this.i = 0;
    this.pos = new Float32Array(n * 3); this.col = new Float32Array(n * 4); this.size = new Float32Array(n);
    this.vel = new Float32Array(n * 3); this.life = new Float32Array(n); this.max = new Float32Array(n); this.grow = new Float32Array(n);
    this.c0 = new Float32Array(n * 4); this.c1 = new Float32Array(n * 4); this.drag = new Float32Array(n); this.grav = new Float32Array(n); this.s0 = new Float32Array(n);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('col', new THREE.BufferAttribute(this.col, 4).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('size', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    this.mat = new THREE.ShaderMaterial({
      uniforms: { map: { value: tex }, uScale: { value: 600 }, uLight: { value: 1 }, uGround: { value: 0 } },
      // A puff is a flat card: where it dips into the road it was cut off in a straight line, like a slab. So it fades out towards the ground (uGround: the ground
      // around the player; vG = height of its middle above it, vS = metres from its middle to its edge as one sees it) and is held a touch nearer to the camera (not more: the smoke of a spin hid the whole car).
      vertexShader: `attribute float size; attribute vec4 col; varying vec4 vCol; varying float vG; varying float vS; uniform float uScale; uniform float uGround;
        void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_PointSize = size * uScale / max(-mv.z, 0.2); gl_Position = projectionMatrix * mv; vCol = col;
          vG = position.y - uGround; vS = vG < -0.4 ? 0.0 : size * viewMatrix[1].y; if (vG < -0.4) vG = 9.0; vG = max(vG, 0.12);
          vec4 near = projectionMatrix * vec4(mv.xy, mv.z + min(size * 0.07, -mv.z * 0.1), 1.0); gl_Position.z = near.z / near.w * gl_Position.w; }`,
      fragmentShader: `uniform sampler2D map; uniform float uLight; varying vec4 vCol; varying float vG; varying float vS;
        void main(){ vec4 t = texture2D(map, gl_PointCoord); float up = vG + (0.5 - gl_PointCoord.y) * vS; gl_FragColor = vec4(vCol.rgb * t.rgb * ${additive ? '1.0' : 'uLight'}, vCol.a * t.a * smoothstep(-0.02, clamp(vS * 0.4, 0.03, 0.6), up)); }`,
      transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    this.points = new THREE.Points(g, this.mat); this.points.frustumCulled = false; this.points.renderOrder = additive ? 10 : 9;
    this.alive = 0;
  }
  emit(p, v, life, size, grow, c0, c1, drag = 0.5, grav = 0) {
    const i = this.i; this.i = (this.i + 1) % this.n;
    this.pos[i * 3] = p.x; this.pos[i * 3 + 1] = p.y; this.pos[i * 3 + 2] = p.z;
    this.vel[i * 3] = v.x; this.vel[i * 3 + 1] = v.y; this.vel[i * 3 + 2] = v.z;
    this.life[i] = life; this.max[i] = life; this.s0[i] = size; this.grow[i] = grow; this.drag[i] = drag; this.grav[i] = grav;
    for (let k = 0; k < 4; k++) { this.c0[i * 4 + k] = c0[k]; this.c1[i * 4 + k] = c1[k]; }
  }
  update(dt) {
    const n = this.n; let alive = 0;
    for (let i = 0; i < n; i++) {
      if (this.life[i] <= 0) { if (this.col[i * 4 + 3] !== 0) { this.col[i * 4 + 3] = 0; this.size[i] = 0; } continue; }
      alive++;
      this.life[i] -= dt;
      const t = 1 - Math.max(this.life[i], 0) / this.max[i];
      const d = Math.exp(-this.drag[i] * dt);
      this.vel[i * 3] *= d; this.vel[i * 3 + 1] = this.vel[i * 3 + 1] * d - this.grav[i] * dt; this.vel[i * 3 + 2] *= d;
      this.pos[i * 3] += this.vel[i * 3] * dt; this.pos[i * 3 + 1] += this.vel[i * 3 + 1] * dt; this.pos[i * 3 + 2] += this.vel[i * 3 + 2] * dt;
      this.size[i] = this.s0[i] + this.grow[i] * t;
      const fade = t < 0.1 ? t / 0.1 : 1;
      for (let k = 0; k < 3; k++) this.col[i * 4 + k] = this.c0[i * 4 + k] + (this.c1[i * 4 + k] - this.c0[i * 4 + k]) * t;
      this.col[i * 4 + 3] = (this.c0[i * 4 + 3] + (this.c1[i * 4 + 3] - this.c0[i * 4 + 3]) * t) * fade;
    }
    this.alive = alive;
    const g = this.points.geometry;
    g.attributes.position.needsUpdate = true; g.attributes.col.needsUpdate = true; g.attributes.size.needsUpdate = true;
  }
}

const _s = new THREE.Vector3(); const _v = new THREE.Vector3(), _o = new THREE.Object3D();
export class FX {
  constructor(game) { this.g = game; this.r = rng(17); this.burning = []; this.skidLast = new Map(); }

  init() {
    let scene = this.g.engine.scene;
    this.add = new Particles(3e3, true, softTex('dot'));
    this.smoke = new Particles(2200, false, softTex('smoke'));
    scene.add(this.add.points, this.smoke.points);
    let tg = new THREE.BufferGeometry();
    this.trPos = new Float32Array(384);
    this.trLife = new Float32Array(64);
    this.trI = 0;
    tg.setAttribute('position', new THREE.BufferAttribute(this.trPos, 3).setUsage(THREE.DynamicDrawUsage));
    this.trMat = new THREE.LineBasicMaterial({
      color: new THREE.Color(6, 4.5, 2.2),
      transparent: true,
      opacity: 0.9,
      blending: 2,
      depthWrite: false,
      toneMapped: false,
    });
    this.tracers = new THREE.LineSegments(tg, this.trMat);
    this.tracers.frustumCulled = false;
    scene.add(this.tracers);
    let hc = document.createElement('canvas');
    hc.width = hc.height = 64;
    let h = hc.getContext('2d'),
      gr = h.createRadialGradient(32, 32, 2, 32, 32, 30);
    gr.addColorStop(0, 'rgba(10,10,10,1)');
    gr.addColorStop(0.35, 'rgba(30,28,25,0.9)');
    gr.addColorStop(0.6, 'rgba(70,65,60,0.5)');
    gr.addColorStop(1, 'rgba(0,0,0,0)');
    h.fillStyle = gr;
    h.fillRect(0, 0, 64, 64);
    let ht = new THREE.CanvasTexture(hc);
    ht.colorSpace = THREE.SRGBColorSpace;
    this.holes = new THREE.InstancedMesh(
      new THREE.PlaneGeometry(0.16, 0.16),
      new THREE.MeshBasicMaterial({
        map: ht,
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -4,
      }),
      220,
    );
    this.holes.count = 0;
    this.holeI = 0;
    this.holes.frustumCulled = false;
    scene.add(this.holes);
    let N = 3e3;
    this.skN = N;
    this.skI = 0;
    let sg = new THREE.BufferGeometry();
    this.skPos = new Float32Array(N * 4 * 3);
    this.skA = new Float32Array(N * 4);
    let idx = new Uint32Array(N * 6);
    for (let i = 0; i < N; i++) {
      idx.set([i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3], i * 6);
    }
    sg.setAttribute('position', new THREE.BufferAttribute(this.skPos, 3).setUsage(THREE.DynamicDrawUsage));
    sg.setAttribute('alpha', new THREE.BufferAttribute(this.skA, 1).setUsage(THREE.DynamicDrawUsage));
    sg.setIndex(new THREE.BufferAttribute(idx, 1));
    this.skMat = new THREE.ShaderMaterial({
      uniforms: {
        uT: {
          value: 0,
        },
      },
      vertexShader:
        'attribute float alpha; uniform float uT; varying float vA; void main(){ float b = floor(alpha); vA = (alpha - b) * clamp(1.0 - (uT - b - 25.0) / 20.0, 0.0, 1.0); gl_Position = vA < 0.004 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'varying float vA; void main(){ gl_FragColor = vec4(0.0, 0.0, 0.0, vA * 0.93); }',
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
    });
    this.skids = new THREE.Mesh(sg, this.skMat);
    this.skids.frustumCulled = false;
    this.skids.renderOrder = 2;
    scene.add(this.skids);
    this.lights = [];
    for (let i = 0; i < (hwPh() ? 2 : 4); i++) {
      let l = new THREE.PointLight(0xffaa55, 0, 40, 2);
      l.visible = true;
      scene.add(l);
      this.lights.push({
        l: l,
        t: 0,
        dur: 0.1,
        i0: 0,
      });
    }
  }

  flash(pos, color, intensity, dur, dist = 30) {
    let best = this.lights[0];
    for (const L of this.lights) if (L.t <= 0) { best = L; break; } else if (L.t < best.t) best = L;
    best.l.position.copy(pos); best.l.color.set(color); best.l.distance = dist; best.i0 = intensity; best.t = dur; best.dur = dur; best.l.intensity = intensity; best.l.visible = true;
  }

  muzzle(pos, dir) {
    for (let i = 0; i < 6; i++) this.add.emit(pos, _v.copy(dir).multiplyScalar(2 + this.r() * 4).add(rv(this.r, 0.8)), 0.05 + this.r() * 0.03, 0.18 + this.r() * 0.12, 0.1, [6, 3.6, 1.2, 1], [3, 1.2, 0.3, 0], 2);
    this.add.emit(pos, new THREE.Vector3(), 0.04, 0.45, 0, [8, 5, 2, 1], [4, 2, 0.5, 0], 0);
    for (let i = 0; i < 2; i++) this.smoke.emit(pos, _v.copy(dir).multiplyScalar(1.2).add(rv(this.r, 0.3)), 0.8, 0.12, 0.5, [0.7, 0.7, 0.7, 0.25], [0.7, 0.7, 0.7, 0], 1.5, -0.3);
    this.flash(pos, 0xffb060, 30, 0.06, 14);
  }

  tracer(a, b) {
    const i = this.trI; this.trI = (this.trI + 1) % 64;
    const d = _v.copy(b).sub(a); const L = d.length();
    const s = a.clone().addScaledVector(d, 0.15), e = a.clone().addScaledVector(d, Math.min(1, 0.15 + 6 / Math.max(L, 1)));
    this.trPos.set([s.x, s.y, s.z, e.x, e.y, e.z], i * 6); this.trLife[i] = 0.05;
    this.tracers.geometry.attributes.position.needsUpdate = true;
  }

  impact(p, n, kind = 'concrete') {
    for (let i = 0; i < 8; i++) this.add.emit(p, _v.copy(n).multiplyScalar(2 + this.r() * 4).add(rv(this.r, 2.5)), 0.18 + this.r() * 0.15, 0.05, 0, [5, 3, 1.2, 1], [2, 0.6, 0.1, 0], 1, 9.8);
    for (let i = 0; i < 4; i++) this.smoke.emit(p, _v.copy(n).multiplyScalar(0.8 + this.r()).add(rv(this.r, 0.4)), 0.9 + this.r() * 0.6, 0.15, 0.8, [0.75, 0.72, 0.66, 0.5], [0.75, 0.72, 0.66, 0], 2, -0.2);
    if (kind !== 'car') {
      const i = this.holeI; this.holeI = (this.holeI + 1) % 220; this.holes.count = Math.max(this.holes.count, i + 1);
      _o.position.copy(p).addScaledVector(n, 0.012); _o.lookAt(_v.copy(p).add(n)); _o.rotateZ(this.r() * 6.28); _o.scale.setScalar(0.7 + this.r() * 0.6); _o.updateMatrix();
      this.holes.setMatrixAt(i, _o.matrix); this.holes.instanceMatrix.needsUpdate = true;
    }
  }

  sparks(p, n = 14) { for (let i = 0; i < n; i++) this.add.emit(p, rv(this.r, 5).add(new THREE.Vector3(0, 2, 0)), 0.3 + this.r() * 0.4, 0.05, 0, [6, 4, 1.5, 1], [3, 1, 0.2, 0], 0.8, 9.8); }

  blood(p, dir) {
    for (let i = 0; i < 10; i++) this.smoke.emit(p, _v.copy(dir).multiplyScalar(1 + this.r() * 2.5).add(rv(this.r, 1.2)), 0.35 + this.r() * 0.3, 0.07, 0.12, [0.32, 0.015, 0.01, 0.95], [0.25, 0.01, 0.01, 0], 1.5, 9.8);
  }

  dust(p, amt = 1) { for (let i = 0; i < 3 * amt; i++) this.smoke.emit(p, rv(this.r, 0.8).add(new THREE.Vector3(0, 0.5, 0)), 1.2, 0.3, 1.2, [0.8, 0.74, 0.62, 0.35], [0.8, 0.74, 0.62, 0], 1.5, -0.1); }

  // m: the car's speed. The puffs are spread over the way since the last frame (or they stand on the road like beads) and are carried along a little
  tyreSmoke(p, amt, m = null) {
    const thick = Math.max(0, amt - 1);
    for (let k = this.r(); k < amt * this.dt * 60; k++) {
      const w = rv(this.r, 0.6 + 0.5 * thick); w.y += 0.6 + this.r() * 0.4; _s.copy(p);
      if (m) { const b = this.r() * this.dt, c = 0.12 + 0.2 * this.r() * thick; _s.x -= m.x * b; _s.z -= m.z * b; w.x += m.x * c; w.z += m.z * c; }
      this.smoke.emit(
        _s,
        w,
        1.6 + this.r() * 1.2 + 0.5 * thick,
        0.5 + 0.3 * thick,
        3.2 + 1.2 * thick,
        [0.93, 0.93, 0.95, 0.38 * Math.min(1, amt) + 0.1 + 0.3 * thick], // thick and white behind a real drift, thin when a tyre only squeals
        [0.95, 0.95, 0.97, 0],
        1,
        -0.15,
      );
    }
  }

  explosion(pos, power = 1) {
    for (let i = 0; i < 46; i++) this.add.emit(pos.clone().add(rv(this.r, 0.8)), rv(this.r, 7 * power).add(new THREE.Vector3(0, 4 + this.r() * 4, 0)), 0.45 + this.r() * 0.5, 1.2 + this.r() * 1.6, 2.5, [9, 5, 1.6, 1], [2.2, 0.5, 0.1, 0], 3, -1);
    for (let i = 0; i < 40; i++) this.smoke.emit(pos.clone().add(rv(this.r, 1.2)), rv(this.r, 3.5).add(new THREE.Vector3(0, 3 + this.r() * 4, 0)), 3 + this.r() * 4, 1.5, 6, [0.12, 0.1, 0.09, 0.85], [0.3, 0.29, 0.28, 0], 1.1, -0.5);
    for (let i = 0; i < 40; i++) this.add.emit(pos, rv(this.r, 16).add(new THREE.Vector3(0, 7, 0)), 0.8 + this.r() * 1.2, 0.08, 0, [7, 4, 1.2, 1], [2, 0.6, 0.1, 0], 0.4, 9.8);
    this.flash(pos, 0xff9040, 9000, 0.7, 60);
  }

  update(dt) {
    let g = this.g;
    this.dt = dt;
    this.skT = (this.skT || 0) + dt;
    if (this.skMat) {
      this.skMat.uniforms.uT.value = this.skT;
    }
    this.add.update(dt);
    let sky = g.sky;
    this.smoke.mat.uniforms.uLight.value = clamp(0.12 + sky.lum * 1.1, 0.12, 1.2);
    this.smoke.update(dt);
    let sc = (g.engine.renderH * g.engine.camera.projectionMatrix.elements[5]) / 2;
    this.add.mat.uniforms.uScale.value = sc;
    this.smoke.mat.uniforms.uScale.value = sc;
    if ((this.gT = (this.gT || 0) - dt) <= 0) { // the ground around the player: road, roof, deck of a bridge, or the sea
      this.gT = 0.15; const p = g.player && g.player.renderPos, W = HWX.water; let y = 0;
      if (p) { y = g.physics.groundY(p.x, p.z, p.y + 0.7); if (W && W.isWater && W.isWater(p.x, p.z)) y = Math.max(y, W.seaY); if (p.y - y > 6) y = 0; }
      this.add.mat.uniforms.uGround.value = this.smoke.mat.uniforms.uGround.value = Number.isFinite(y) ? y : 0;
    }
    for (let i = 0; i < 64; i++) {
      if (this.trLife[i] > 0) {
        this.trLife[i] -= dt;
        if (this.trLife[i] <= 0) {
          this.trPos.fill(0, i * 6, i * 6 + 6);
          this.tracers.geometry.attributes.position.needsUpdate = true;
        }
      }
    }
    for (let L of this.lights) {
      if (L.t > 0) {
        L.t -= dt;
        L.l.intensity = L.i0 * Math.max(0, L.t / L.dur);
        if (L.t <= 0) {
          L.l.intensity = 0;
        }
      }
    }
    let cam = g.engine.camera.position;
    for (let v of g.vehicles.list) {
      if (
        !v.stowed &&
        !(v.group.position.distanceToSquared(cam) > 19600) &&
        (v.slip > 0.25 && !v.kinematic ? this.skid(v, dt) : this.skidLast.delete(v), v.health < 450 && !(v.deadT > 50))
      ) {
        let k2 = clamp(1 - v.health / 450, 0, 1),
          hood = v.group.localToWorld(_v.set(0, v.T.H * 0.8, v.T.L * 0.33));
        for (let k = this.r(); k < Math.min(1, 0.5 + k2) * this.dt * 60; k++) {
          this.smoke.emit(
            hood.clone(),
            rv(this.r, 0.4).add(new THREE.Vector3(0, 1.4, 0)),
            2.2,
            0.4,
            2.2,
            v.health < 200 ? [0.1, 0.1, 0.1, 0.6] : [0.7, 0.7, 0.72, 0.35],
            [0.3, 0.3, 0.3, 0],
            0.6,
            -0.4,
          );
        }
        if ((v.health < 100 && !v.dead) || (v.dead && !(v.deadT > 15))) {
          for (let i = this.r(); i < this.dt * 120; i++) {
            this.add.emit(
              hood.clone().add(rv(this.r, 0.4)),
              rv(this.r, 0.6).add(new THREE.Vector3(0, 2 + this.r() * 1.5, 0)),
              0.5 + this.r() * 0.3,
              0.6 + this.r() * 0.6,
              -0.3,
              [7, 3.5, 0.9, 1],
              [2, 0.4, 0.05, 0],
              1.5,
              -1,
            );
          }
        }
      }
    }
  }

  skid(v, dt) {
    let last = this.skidLast.get(v) || {},
      wheels = v.wheelDefs || [],
      S = v.dyn;
    for (let k = 0; k < wheels.length; k++) {
      // every tyre for itself: how fast this one scrubs over the road, on the scale of v.slip (the worst of the four). Only tyres that slide leave a mark
      let w = wheels[k],
        sl = !S ? (w.front ? 0 : v.slip) : S.rho[k] > 0.92 && S.slide[k] > 2.6 ? clamp((S.slide[k] - 1.1) / 8, 0, 1) : 0;
      if (v.brakeLevel > 0.8) sl = Math.max(sl, Math.min(v.slip, 0.35));
      if (v.slip === 0.6 && !w.front) sl = Math.max(sl, 0.6);
      if (!(sl > 0.25)) {
        last[k] = null;
        continue;
      }
      if (v.vc && !v.vc.wheelIsInContact(k)) {
        last[k] = null;
        continue;
      }
      let p = v.group.localToWorld(new THREE.Vector3(w.x, 0, w.z)),
        cp = v.vc && v.vc.wheelContactPoint ? v.vc.wheelContactPoint(k) : null;
      p.y = (cp ? cp.y : v.group.position.y) + 0.015;
      if (last[k] && last[k].distanceToSquared(p) > 0.04) {
        if (last[k].distanceToSquared(p) < 9) {
          this.skidQuad(last[k], p, 0.22, sl);
        }
        last[k] = p;
      } else {
        if (!last[k]) {
          last[k] = p;
        }
      }
      if (sl > 0.36 && !(S && (S.surf[k] === 'grass' || S.surf[k] === 'sand'))) {
        this.tyreSmoke(p, Math.min(2, ((S ? Math.max(sl, (S.slide[k] - 1.1) / 8) : sl) - 0.3) * 1.4), v.kinematic ? null : v.body.linvel()); // up to twice as much from the two wheels of a drift (before, all four smoked); on grass and sand chase.js throws dirt instead
      }
    }
    this.skidLast.set(v, last);
  }

  skidQuad(a2, b, w, s2) {
    let i = this.skI;
    this.skI = (this.skI + 1) % this.skN;
    let dx = b.x - a2.x,
      dz = b.z - a2.z,
      L = Math.hypot(dx, dz) || 1,
      nx = ((-dz / L) * w) / 2,
      nz = ((dx / L) * w) / 2;
    this.skPos.set([a2.x - nx, a2.y, a2.z - nz, a2.x + nx, a2.y, a2.z + nz, b.x + nx, b.y, b.z + nz, b.x - nx, b.y, b.z - nz], i * 12);
    let al = clamp(0.25 + s2 * 0.45, 0, 0.6) + Math.floor(this.skT || 0);
    this.skA.set([al, al, al, al], i * 4);
    let g = this.skids.geometry;
    g.attributes.position.needsUpdate = true;
    g.attributes.alpha.needsUpdate = true;
  }
}

function rv(r, s) { return new THREE.Vector3((r() - 0.5) * 2 * s, (r() - 0.5) * 2 * s, (r() - 0.5) * 2 * s); }
