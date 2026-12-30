import { roadY, deckSlope } from '../world/isle.js';
import { alarms, giveWay } from './giveway.js';
import { steer, gapOn, onWay, CALM, SMART, QUICK, SQUEEZE, OUT, ROUND } from './steering.js';
import { DRIVERS, driverFor } from './drivers.js';
import { Tempers, adopt } from './tempers.js';
import { Habits } from './habits.js';
import { Rescue } from './rescue.js';
import { Parade } from './parade.js';
import * as THREE from 'three';
import { ROADTYPES } from '../world/citygen.js';
import { clamp, lerp, damp, angWrap, rng } from '../core/utils.js';
import { districtOf } from '../world/citygen.js';
import { GROUPS } from '../world/physics.js';

// Lane-based traffic. Each road segment has lanes per direction (driving on the right); junctions have
// curved connectors for straight, left and right moves. Cars follow the Intelligent Driver Model, stop at red
// lights and stop signs, yield when turning left, and brake for anything in their path. They move as kinematic
// physics bodies (so they shove the player's car realistically) and turn fully physical when hit hard.
const LIMIT = { avenue: 15.5, street: 11.5, drive: 9.5 };
const TYPES = [['sedan', 23], ['hatch', 14], ['cuv', 16], ['suv', 12], ['estate', 8], ['taxi', 5], ['pickup', 7], ['van', 6], ['muscle', 4], ['coupe', 3], ['classic', 2]];
const KINDS = ['sedan', 'hatch', 'suv', 'taxi', 'pickup', 'van', 'muscle', 'coupe', 'cuv', 'estate', 'classic', 'truck', 'bus'], LONG = 6; // metres: lorries and buses
const CYCLE = 33;
const IDM = { a: 1.7, b: 2.6, T: 1.25, s0: 2.3 };

// two lanes that meet head on. Not "the same road": a road can change its name at a junction (Heron Way and Isla Way), and left turners there did not wait for anybody
const faces = (a, b) => a.ux * b.ux + a.uz * b.uz < -0.9;
// a car that stands on the crossing in front of (path w, s metres along)? (a function of its own: written inside the loop it made 200 KB of garbage per frame)
const _fa = {}, _ra = {};
const waitsAhead = (q, w, s) => { const p = q.path; return !!p && !!w && p.kind === 'conn' && q.speed < 1.5 && p !== w && (w.kind === 'lane' ? w.to === p.node && w.len - s < 30 : p.node === w.node && q.s / p.len > s / w.len); };

// How a standing car lies on the street, seen in the direction (fx, fz): hw = half of what it takes up across, hl = along, hx = 0 parallel … 1 right across the road
const lies = (o, fx, fz) => { const q = o.v.group.quaternion, T = o.v.T, c = Math.min(1, Math.abs(2 * (q.x * q.z + q.w * q.y) * fx + (1 - 2 * (q.x * q.x + q.y * q.y)) * fz)), s = Math.sqrt(1 - c * c); o.hw = (T.L * s + T.W * c) / 2; o.hl = (T.L * c + T.W * s) / 2; return (o.hx = s); }, LIE = { v: null }, ACROSS = 0.35;

const POLE = { x: 0, z: 0, r: 2, vx: 0, vz: 0, v: null, hx: 0 }; // stands in for a car that has stopped at the side

// how often each kind drives in a part of the town, in the order of KINDS
const MIXES = { city: [22, 12, 11, 18, 3, 8, 4, 6, 15, 8, 1, 6, 6], beach: [18, 11, 13, 13, 5, 5, 8, 9, 13, 6, 9, 3, 6], havana: [21, 18, 9, 6, 13, 9, 6, 2, 12, 9, 5, 5, 4], quiet: [22, 14, 20, 4, 10, 6, 4, 4, 17, 11, 3, 5, 2] };

export class Traffic {
  constructor(game) {
    this.g = game; this.cars = []; this.lanes = []; this.conns = []; this.time = 0; this.r = rng(99); this.parked = []; this.parkedSpots = []; this.tempers = new Tempers(this); this.habits = new Habits(this); this.rescue = new Rescue(this); this.parade = new Parade(this);
  }
  adopt(M, at) { return adopt(this, M, at); } // a real car becomes gliding traffic again (tempers.js)

  init() {
    let city = this.g.city;
    this.nodes = city.nodes.map(n => ({
      ...n,
      busy: new Set(),
      ins: [],
      outs: [],
      adj: [],
    }));
    let nodeById = n => this.nodes[n.id];
    for (let seg of city.segments) {
      let rd = seg.rd,
        T = ROADTYPES[rd.type];
      for (let d2 of [1, -1]) {
        for (let k = 0; k < T.lanes; k++) {
          let mag = T.median / 2 + T.lw * (k + 0.5),
            o = rd.axis === 'z' ? -d2 * mag : d2 * mag,
            sA = d2 > 0 ? seg.a0 : seg.a1,
            sB = d2 > 0 ? seg.a1 : seg.a0,
            P = a => (rd.axis === 'z' ? [rd.pos + o, a] : [a, rd.pos + o]),
            [ax, az] = P(sA),
            [bx, bz] = P(sB),
            len = Math.hypot(bx - ax, bz - az);
          if (len < 6) {
            continue;
          }
          let from = nodeById(d2 > 0 ? seg.n0 : seg.n1),
            to = nodeById(d2 > 0 ? seg.n1 : seg.n0),
            lane = {
              id: this.lanes.length,
              rd: rd,
              dir: d2,
              k: k,
              lanes: T.lanes,
              from: from,
              to: to,
              ax: ax,
              az: az,
              bx: bx,
              bz: bz,
              len: len,
              ux: (bx - ax) / len,
              uz: (bz - az) / len,
              cars: [],
              outs: [],
              limit: LIMIT[rd.type],
              axis: rd.axis,
              kind: 'lane',
            };
          lane.yaw = Math.atan2(lane.ux, lane.uz);
          lane.stopS = len - 4.1;
          this.lanes.push(lane);
          from.outs.push(lane);
          to.ins.push(lane);
        }
      }
      let n0 = nodeById(seg.n0),
        n1 = nodeById(seg.n1),
        L = Math.abs(seg.a1 - seg.a0);
      n0.adj.push({
        n: n1,
        d: L,
      });
      n1.adj.push({
        n: n0,
        d: L,
      });
    }
    for (let node of this.nodes) {
      for (let A of node.ins) {
        for (let B of node.outs) {
          if (B.rd === A.rd && B.dir !== A.dir) {
            continue;
          }
          let dh = angWrap(B.yaw - A.yaw),
            kind;
          if (
            ((kind = Math.abs(dh) < 0.3 ? 'straight' : dh > 0 ? 'left' : 'right'),
            (kind === 'straight' && B.k !== Math.min(A.k, B.lanes - 1)) ||
              (kind === 'straight' && A.lanes > B.lanes && A.k < A.lanes - 1 && node.outs.some(q => q.rd !== A.rd && angWrap(q.yaw - A.yaw) > 0.3)) || // two lanes become one (the bridge to Isla Brava): only the outer one goes on
              (kind === 'right' && (A.k !== A.lanes - 1 || B.k !== B.lanes - 1)) ||
              (kind === 'left' && (A.k !== 0 || B.k !== 0)))
          ) {
            continue;
          }
          let c = this.makeConn(A, B, node, kind);
          A.outs.push(c);
          this.conns.push(c);
        }
      }
    }
    this.hwCurb = this.g.city.parking;
    this.hwGasSpots();
    for (let p of this.g.world.P.parkedCars) {
      this.parkedSpots.push({
        busy: p.busy, // a car park: more of its places are taken
        x: p.x,
        z: p.z,
        yaw: p.yaw,
        used: null,
        lot: true,
      });
    }
    this.drivers = [];
    if (globalThis.HWX) {
      globalThis.HWX.tick.push((g, d) => {
        try {
          this.hwTick(d);
        } catch (e) {
          this.hwErr = String((e && e.stack) || e);
        }
      });
    }
  }

  hwGasSpots() {
    for (let l of this.g.city.lots || []) {
      if (l.type !== 'gas') {
        continue;
      }
      let a = (l.x0 + l.x1) / 2,
        o = (l.z0 + l.z1) / 2,
        s = Math.min(22, l.x1 - l.x0 - 6),
        c = Math.min(12, l.z1 - l.z0 - 14);
      if (s < 16 || c < 9) {
        continue;
      }
      for (let p of [-1, 1]) {
        for (let t of [-1, 1]) {
          this.parkedSpots.push({
            x: a + p * s * 0.22,
            z: o + t * (c * 0.12 + 1.65),
            yaw: p > 0 ? Math.PI / 2 : -Math.PI / 2,
            used: null,
            lot: true,
            gas: true,
          });
        }
      }
    }
  }

  hwTN() {
    let q = this.g.engine.q,
      h = this.g.sky ? this.g.sky.hour : 12,
      f = h < 5 ? 0.6 : h < 7 ? 0.6 + 0.2 * (h - 5) : h < 10 ? 1 : h < 16 ? 0.88 : h < 19.5 ? 1 : h < 23 ? 0.8 : 0.68;
    return Math.round(q.traffic * (q.hwPh ? 1.75 : 1.45) * f);
  }

  hwD(x, z) {
    if (x < -800) {
      return 0.3;
    }
    let d = districtOf(x, z);
    return d === 'downtown' || d === 'midtown' ? 1 : d === 'havana' ? 0.85 : d === 'collins' || d === 'deco' ? 0.9 : d === 'park' ? 0.6 : 0.55;
  }

  hwPick(x, z) {
    const d = x < -800 ? 'residential' : districtOf(x, z), h = this.g.sky ? this.g.sky.hour : 12, night = h > 21 || h < 5, W = d === 'downtown' || d === 'midtown' ? MIXES.city : d === 'deco' || d === 'collins' ? MIXES.beach : d === 'havana' ? MIXES.havana : MIXES.quiet, big = this.g.engine.q.hwPh ? 1 : 2;
    const cars = this.g.vehicles, w = (i) => (this.few ? !this.few.includes(KINDS[i]) : !cars.ready(KINDS[i])) ? 0 : (i === 3 && night ? W[i] + 10 : i > 10 && this.count(KINDS[i]) >= big ? 0 : W[i] * (night ? (i === 5 || i > 10 ? 0.4 : i === 4 ? 0.6 : 1) : 1));
    let e = 0; for (let i = 0; i < KINDS.length; i++) e += w(i); e *= this.r(); for (let i = 0; i < KINDS.length; i++) if ((e -= w(i)) <= 0) return KINDS[i]; return 'sedan';
  }
  count(type) { let n = 0; for (const c of this.cars) if (c.v.type === type) n++; return n; }

  hwIM(v) {
    if (v.hwI !== undefined) {
      return v.hwI;
    }
    if (v.model && v.model.fleet) return (v.hwI = [{ m: { visible: false }, s: 1 }, { m: { visible: false }, s: -1 }]); // two switches, drawn by entities/carfleet.js
    let L0 = v.model && v.model.lights,
      h = null,
      t = null;
    if (!L0 || v.model.hero) {
      return (v.hwI = null);
    }
    v.group.traverse(o => {
      if (o.isMesh && o.geometry && o.geometry.attributes.position && o.geometry.attributes.position.count >= 60) {
        if (o.material === L0.head && !h) {
          h = o;
        }
        if (o.material === L0.tail && !t) {
          t = o;
        }
      }
    });
    if (!h || !t || !h.parent || !t.parent) {
      return (v.hwI = null);
    }
    let G = this.hwIG || (this.hwIG = new THREE.BoxGeometry(1, 1, 1)),
      M =
        this.hwIMt ||
        (this.hwIMt = new THREE.MeshBasicMaterial({
          color: 16753434,
        })),
      out = [];
    for (let [o, f] of [
      [h, 1],
      [t, -1],
    ]) {
      if (!o.geometry.boundingBox) {
        o.geometry.computeBoundingBox();
      }
      o.updateMatrix();
      let b = o.geometry.boundingBox.clone().applyMatrix4(o.matrix),
        y = (b.min.y + b.max.y) / 2,
        z = f > 0 ? b.max.z : b.min.z,
        hy = Math.max(0.06, Math.min(0.11, (b.max.y - b.min.y) * 0.7));
      for (let sx of [1, -1]) {
        let m = new THREE.Mesh(G, M);
        m.scale.set(0.13, hy, 0.07);
        m.position.set(sx > 0 ? b.max.x - 0.02 : b.min.x + 0.02, y, z + f * 0.012);
        m.castShadow = false;
        m.receiveShadow = false;
        m.visible = false;
        m.name = 'hwInd';
        m.updateMatrix();
        o.parent.add(m);
        out.push({
          m,
          s: sx,
        });
      }
    }
    return (v.hwI = out);
  }

  hwPanic(p, R) {
    if (!p || !this.cars.length) {
      return;
    }
    if (p.distanceToSquared && p.distanceToSquared(this.g.player.renderPos) < 1600) this.tempers.fearAt = this.time;
    let g = this.g,
      T = this.hwBt || 0,
      r2 = Math.min(R || 40, 60) ** 2,
      b = T - (this.hwBo ?? -99) > 4;
    for (let r of this.cars.slice()) {
      if (r.crashed || !r.path) {
        continue;
      }
      let v = r.v,
        x = v.group.position.x - p.x,
        z = v.group.position.z - p.z,
        D = x * x + z * z;
      if (D > r2) {
        continue;
      }
      { // it comes from in front of him: he brakes and backs away from it; from anywhere else: away, fast
        const y = r.hwY || 0, a = -(x * Math.sin(y) + z * Math.cos(y)), c = Math.abs(x * Math.cos(y) - z * Math.sin(y)); if (r.path.kind === 'lane' && a > 1 && a < 42 && c < 9 && !v.T.heavy) { if (!r.fear) r.fear = { x: p.x, z: p.z, t: 5 + this.r() * 5, d: this.r() * 0.6 }; else { r.fear.x = p.x; r.fear.z = p.z; r.fear.t = Math.max(r.fear.t, 5); } if (D > 144 || this.behind(r) > 7) continue; }
      }
      r.hwPan = 7 + this.r() * 6;
      if (b && D < 196 && r.speed < 2.5 && !v.police && !v.mission && g.peds && g.peds.spawnFleeing && this.r() < 0.4) {
        b = false;
        this.hwBo = T;
        this.release(v, true);
        if (v.makeDynamic) {
          v.makeDynamic();
        }
        v.parked = false;
        v.body.wakeUp();
        (this.hwHz || (this.hwHz = new Map())).set(v, 45);
      } else {
        if (r.hornT <= 0 && T - (this.hwHn ?? -9) > 0.6 && this.r() < 0.25) {
          r.hornT = 3 + this.r() * 3;
          this.hwHn = T;
          g.audio.horn(v);
        }
      }
    }
  }

  hwTick(d) {
    let g = this.g,
      P = g.player,
      S = this;
    if (!P) {
      return;
    }
    if (!this.hwPw && g.peds && g.peds.panic) {
      this.hwPw = 1;
      let o = g.peds.panic;
      g.peds.panic = function (e, t, n) {
        try {
          S.hwPanic(e, n);
        } catch (_) {
          S.hwErr = String((_ && _.stack) || _);
        }
        return o.apply(this, arguments);
      };
    }
    this.tempers.tick(d); this.rescue.tick(d); this.parade.tick(d); this.parade.dust(d);
    let T = (this.hwBt = (this.hwBt || 0) + d),
      on = T % 0.7 < 0.38,
      cp = g.engine.camera.position,
      pv = P.vehicle && !P.vehicle.stowed ? P.vehicle : null,
      pvv = pv ? pv.velocity() : null,
      N = this.hwN || (this.hwN = new Set()),
      O = this.hwIs || (this.hwIs = new Set()),
      Z = this.hwHz || (this.hwHz = new Map());
    N.clear();
    let lit = (v, k) => {
      if (v.stowed || v.group.position.distanceToSquared(cp) > 8100) {
        return;
      }
      let I = this.hwIM(v);
      if (!I) {
        return;
      }
      for (let q of I) {
        q.m.visible = on && (k === 2 || k === q.s);
      }
      N.add(v);
    };
    for (let i = this.cars.length - 1; i >= 0; i--) { const r = this.cars[i]; if (r && r.path && (r.hb = (r.hb ?? Math.random() * 0.2) + d) > 0.2) { const e = r.hb; r.hb = 0; this.habits.tick(r, e); } }
    for (let r of this.cars) {
      if (r.flash > 0) { r.flash -= d; const L = r.v.model && r.v.model.lights; if (L && r.flash % 0.3 > 0.15) L.head.emissiveIntensity = 9; } // the lights are set anew in every frame, so this lasts exactly as long as it should
      if (r.v.peel > 0) { r.v.peel -= d; if (r.speed > 0.5 && r.v.group.position.distanceToSquared(cp) < 2500 && g.fx && g.fx.smoke) this.peel(r.v); }
      if (r.hwPan > 0) {
        r.hwPan -= d;
      }
      if (r.crashed || !r.path) {
        continue;
      }
      let q = r.path,
        k = 0;
      if (q.kind === 'lane') {
        if (r.next && r.next.turn !== 'straight' && q.len - r.s < 38) {
          k = r.next.turn === 'left' ? 1 : -1;
        }
      } else {
        if (q.turn !== 'straight' && r.s < q.len * 0.8) {
          k = q.turn === 'left' ? 1 : -1;
        }
      }
      if (!k && q.kind === 'lane') {
        let a = r.ot || 0,
          c = r.oc || 0;
        if (a) {
          if (Math.abs(c) < Math.abs(a) - 0.35) {
            k = Math.sign(a);
          }
        } else {
          if (Math.abs(c) > 0.35) {
            k = -Math.sign(c);
          }
        }
      }
      if (r.way && r.way.st === 'over' && r.way.kind !== -1 && Math.abs((r.oc || 0) - r.yo) > 0.3) k = Math.sign(r.yo - (r.oc || 0)); if (r.sig) k = r.sig;
      if (r.still) k = 2; // hazard lights
      if (k) {
        lit(r.v, k);
      }
      if (pvv && r.hornT <= 0 && T - (this.hwHn ?? -9) > 1.2) {
        let p = r.v.group.position,
          x = p.x - pv.group.position.x,
          z = p.z - pv.group.position.z,
          D = x * x + z * z;
        if (D < 42 && D > 0.01) {
          let y = r.hwY || 0,
            u = pvv.x - Math.sin(y) * r.speed,
            w = pvv.z - Math.cos(y) * r.speed;
          if (Math.hypot(u, w) > 9 && u * x + w * z > 0 && this.r() < 0.7) {
            r.hornT = 4 + this.r() * 2;
            this.hwHn = T;
            g.audio.horn(r.v);
          }
        }
      }
    }
    for (let [v, t] of Z) {
      t -= d;
      if (t <= 0 || v.stowed || v.driver || (v.ai && v.ai.path)) {
        Z.delete(v);
        continue;
      }
      Z.set(v, t);
      lit(v, 2);
    }
    for (let v of O) {
      if (!N.has(v) && v.hwI) {
        for (let q of v.hwI) {
          q.m.visible = false;
        }
      }
    }
    O.clear();
    for (let v of N) {
      O.add(v);
    }
  }

  // smoke at the rear wheels of somebody who races off
  peel(v) { const p = v.group.position, f = v.forward(), S = (this._pl ||= { p: new THREE.Vector3(), v: new THREE.Vector3() }); for (const s of [1, -1]) { S.p.set(p.x - f.x * v.T.wb / 2 + f.z * s * v.T.W * 0.42, 0.14, p.z - f.z * v.T.wb / 2 - f.x * s * v.T.W * 0.42); S.v.set(-f.x * 0.8 + (Math.random() - 0.5) * 0.7, 0.5, -f.z * 0.8 + (Math.random() - 0.5) * 0.7); this.g.fx.smoke.emit(S.p, S.v, 0.9 + Math.random() * 0.5, 0.3, 1.5, [0.8, 0.8, 0.8, 0.22], [0.8, 0.8, 0.8, 0], 1.6, -0.2); } }

  hwNear(p) {
    let c = this.hwNL;
    if (!c || Math.hypot(p.x - c.x, p.z - c.z) > 25 || this.time - c.t > 4) {
      let a = [];
      for (let l of this.lanes) {
        let t = clamp((p.x - l.ax) * l.ux + (p.z - l.az) * l.uz, 0, l.len);
        if (Math.hypot(l.ax + l.ux * t - p.x, l.az + l.uz * t - p.z) < 225) {
          a.push(l);
        }
      }
      c = this.hwNL = {
        x: p.x,
        z: p.z,
        t: this.time,
        a: a.length > 3 ? a : this.lanes,
      };
    }
    return c.a;
  }

  hwQ(t, e, b) {
    let q = t.hwQ || (t.hwQ = []);
    for (let i = q.length - 1; i >= 0; i--) {
      let c = q[i];
      if (c.crashed || !c.path || c.path.kind !== 'lane' || c.path.to !== t || c.cleared || this.cars.indexOf(c) < 0) {
        q.splice(i, 1);
      }
    }
    let k = q.indexOf(e);
    return b ? (k < 0 && q.push(e), true) : k > 0 || (k < 0 && q.length > 0 && (q.push(e), true));
  }

  makeConn(A, B, node, kind) {
    let p0 = new THREE.Vector3(A.bx, 0, A.bz),
      p3 = new THREE.Vector3(B.ax, 0, B.az),
      hP = 0,
      hQ = 0,
      hA = 0,
      hB = 0;
    if (kind === 'right') {
      let D0 = (p3.x - p0.x) * A.ux + (p3.z - p0.z) * A.uz,
        D1 = (p3.x - p0.x) * B.ux + (p3.z - p0.z) * B.uz;
      hP = clamp(Math.max(D1, 4.2) - D0, 0, Math.min(3, A.len - 10));
      hQ = clamp(Math.max(D0, 4.2) - D1, 0, Math.min(3, B.len - 10));
      if (hP > 0 || hQ > 0) {
        p0.x -= A.ux * hP;
        p0.z -= A.uz * hP;
        p3.x += B.ux * hQ;
        p3.z += B.uz * hQ;
        hA = 0.55 * (D0 + hP);
        hB = 0.55 * (D1 + hQ);
      }
    }
    let dist = p0.distanceTo(p3),
      h = kind === 'straight' ? dist / 3 : dist * 0.39,
      p1 = p0.clone().add(new THREE.Vector3(A.ux, 0, A.uz).multiplyScalar(hA || h)),
      p2 = p3.clone().sub(new THREE.Vector3(B.ux, 0, B.uz).multiplyScalar(hB || h)),
      pts = [],
      acc = [0];
    for (let i = 0; i <= 16; i++) {
      let t = i / 16;
      pts.push(bez(p0, p1, p2, p3, t));
      if (i) {
        acc.push(acc[i - 1] + pts[i].distanceTo(pts[i - 1]));
      }
    }
    let len = acc[16],
      R = kind === 'straight' ? 1e9 : dist / 1.41;
    return {
      id: this.conns.length,
      kind: 'conn',
      turn: kind,
      from: A,
      to: B,
      node: node,
      p0: p0,
      p1: p1,
      p2: p2,
      p3: p3,
      pts: pts,
      acc: acc,
      len: len,
      pre: hP,
      post: hQ,
      cars: [],
      vmax: kind === 'straight' ? A.limit : clamp(Math.sqrt(2.4 * R), 3.5, 8.5),
      axis: A.axis,
    };
  }

  // position + heading on a path element
  pose(path, s, out) {
    if (path.kind === 'lane') {
      const t = clamp(s, 0, path.len);
      out.x = path.ax + path.ux * t; out.z = path.az + path.uz * t; out.yaw = path.yaw; out.curv = 0; return out;
    }
    const acc = path.acc, N = acc.length - 1;
    const t = clamp(s, 0, path.len);
    let i = 0; while (i < N - 1 && acc[i + 1] < t) i++;
    const f = (t - acc[i]) / Math.max(acc[i + 1] - acc[i], 1e-6);
    const a = path.pts[i], b = path.pts[i + 1];
    out.x = a.x + (b.x - a.x) * f; out.z = a.z + (b.z - a.z) * f;
    const u = (i + f) / N;
    const tg = bezT(path.p0, path.p1, path.p2, path.p3, u);
    out.yaw = Math.atan2(tg.x, tg.z);
    const u2 = Math.min(1, u + 0.05), tg2 = bezT(path.p0, path.p1, path.p2, path.p3, u2);
    out.curv = angWrap(Math.atan2(tg2.x, tg2.z) - out.yaw) / Math.max(path.len * 0.05, 0.1);
    return out;
  }

  // A lorry or a bus is steered at its front axle and drags the rear one along the same line: with the middle on the line its ends swung over the pavement in bends
  longPose(car, out) {
    const h = car.v.T.wb / 2, p = car.path, A = _fa, B = _ra, end = p.len - (p.kind === 'lane' ? (car.next && car.next.pre) || 0 : 0), f = car.s + h, n = p.kind === 'lane' ? car.next : p.to, r = car.s - h;
    if (f <= end || !n) this.pose(p, f, A); else this.pose(n, f - end + (p.kind === 'conn' ? p.post || 0 : 0), A); const curv = A.curv, first = p.kind === 'conn' ? 0 : car.s0 || 0;
    if (r >= first || !car.was || car.was === p) this.pose(p, Math.max(r, 0), B); else this.pose(car.was, (car.was.kind === 'lane' ? car.was.len - (p.pre || 0) : car.was.len) - (first - r), B);
    out.x = (A.x + B.x) / 2; out.z = (A.z + B.z) / 2; out.yaw = Math.atan2(A.x - B.x, A.z - B.z); out.curv = curv; return out;
  }

  signal(node, axis) {
    if (!node.signal) return -1;
    const t = (this.time + node.phase) % CYCLE;
    if (axis === 'z') return t < 12 ? 2 : t < 15 ? 1 : 0;
    return t >= 16.5 && t < 28.5 ? 2 : t >= 28.5 && t < 31.5 ? 1 : 0;
  }
  // pedestrians may cross a road when the traffic along it is stopped
  walkSignal(node, roadAxis) { const s = this.signal(node, roadAxis === 'z' ? 'x' : 'z'); return s === -1 ? -1 : s === 2 ? 1 : 0; }

  // ---------------- spawning ----------------
  pickType() { let t = this.r() * 100; if (this.few) return this.few[Math.floor((t / 100) * this.few.length)]; for (const [k, w] of TYPES) { if ((t -= w) <= 0) return this.g.vehicles.ready(k) ? k : 'sedan'; } return 'sedan'; } // (few: while a phone loads, core kinds only)

  spawnCar(lane, s, o = null) { // o: { type, paint, who, troop } for a car of a group (parade.js)
    let p = this.pose(lane, s, {}),
      type = o ? o.type : this.hwPick(p.x, p.z),
      v = this.g.vehicles.spawn(type, p.x, 0, p.z, p.yaw, {
        kinematic: true, ...(o && o.paint ? { paint: o.paint } : {}),
      }),
      car = {
        v: v,
        path: lane,
        s: s,
        speed: lane.limit * 0.6,
        who: o ? o.who : driverFor(type, this.r), troop: o ? o.troop : null,
        aggr: 1,
        next: null,
        stopT: 0,
        cleared: false,
        blockedT: 0,
        hornT: 0,
        crashed: false,
        braking: false,
      };
    car.aggr = car.who.pace * (0.95 + this.r() * 0.1);
    v.ai = car;
    lane.cars.push(car);
    sortCars(lane);
    car.next = this.chooseNext(lane, car);
    this.cars.push(car);
    return car;
  }

  chooseNext(lane, car = null) {
    const o = lane.outs; if (!o.length) return null; if (car && car.ems && car.ems.st === 'go') { const c = this.rescue.turnFor(lane, car.ems); if (c) return c; } if (car && car.troop) return this.parade.turnFor(lane, car);
    if (car && car.v.T.L > LONG) return o.find((c) => c.turn === 'straight') || o.find((c) => c.turn === 'left') || o[0]; // a lorry or a bus: straight on, or the wide bend to the left
    const straight = o.filter((c) => c.turn === 'straight');
    if (straight.length && this.r() < 0.62) return straight[0];
    return o[Math.floor(this.r() * o.length)];
  }

  populate(center, initial = false) {
    let g = this.g,
      target = this.hwTN(),
      camF = g.engine.camera.getWorldDirection(new THREE.Vector3()),
      tries = initial ? 400 : 12;
    for (; this.cars.length < target && tries-- > 0;) {
      let hL = this.hwNear(center),
        lane = hL[Math.floor(this.r() * hL.length)],
        s2 = 6 + this.r() * Math.max(1, lane.len - 16),
        x = lane.ax + lane.ux * s2,
        z = lane.az + lane.uz * s2,
        dx = x - center.x,
        dz = z - center.z,
        d = Math.hypot(dx, dz);
      if (!(
        (initial ? d < 18 || d > 200 : d < 58 || d > 212 || (d < 95 && this.hwSeen(x, z, 1))) ||
        this.r() > this.hwD(x, z) ||
        (!initial && (dx * camF.x + dz * camF.z) / d > 0.2 && (d < 190 || this.hwSeen(x, z, 1))) ||
        lane.cars.some(c => Math.abs(c.s - s2) < 15) ||
        (g.player && g.player.vehicle && g.player.vehicle.group.position.distanceToSquared(new THREE.Vector3(x, 0, z)) < 400)
      )) {
        this.spawnCar(lane, s2);
      }
    }
    this.populateParked(center, initial);
  }

  populateParked(center, initial) {
    let g = this.g,
      hC = g.engine.camera.position,
      hD = g.engine.camera.getWorldDirection(new THREE.Vector3()), shown = 0, army = 0, fresh = 0;
    this.parked = this.parked.filter(v => !v.stowed && v.parkSpot && v.parkSpot.used === v); for (const v of this.parked) if (v.parkSpot.army) army++; else if (v.parkSpot.show) shown++;
    for (let sp of this.parkedSpots) {
      let d = Math.hypot(sp.x - center.x, sp.z - center.z);
      if (sp.army) { // the army's vehicles can be seen from far away: they are there early, a few at a time
        if (sp.used) { const v = sp.used; if (d > 430 && !v.driver) { if (v !== (g.player && g.player.lastCar)) g.vehicles.remove(v); sp.used = null; } continue; }
        if (d > 360 || army >= (g.engine.q.hwPh ? 14 : 44) || (!initial && fresh > 2) || (!initial && d < 90 && this.hwSeen(sp.x, sp.z, 1)) || sp.goneT > this.time) continue;
        const v = g.vehicles.spawn(sp.type, sp.x, 0.12, sp.z, sp.yaw, { parked: true }); v.army = 1; sp.used = v; v.parkSpot = sp; this.parked.push(v); army++; fresh++; continue;
      }
      if (
        !sp.used &&
        (d < 130 || (!initial && d < 185)) &&
        (initial || d > 70 || (sp.show && d > 14 && !this.hwSeen(sp.x, sp.z, 1))) &&
        (sp.show ? shown < (g.engine.q.hwPh ? 7 : 14) : this.parked.length - shown < (g.engine.q.hwPh ? 6 : sp.busy ? 18 : 12)) && // (show: always there, like the cars in the police yard)
        (initial || (sp.show && (d > 105 || d <= 70)) ||
          (d < 130
            ? !this.hwSeen(sp.x, sp.z, 1)
            : d > 150 && this.parked.length < 11 && (sp.x - hC.x) * hD.x + (sp.z - hC.z) * hD.z > 0.45 * Math.hypot(sp.x - hC.x, sp.z - hC.z)))
      ) {
        if (sp.tried !== ((this.time / 240) | 0) + 1) {
          sp.tried = ((this.time / 240) | 0) + 1;
          sp.hwSk = !sp.show && this.r() < (sp.gas ? 0.35 : sp.hwY !== undefined ? 0.45 : sp.busy ? 0.25 : 0.66);
        }
        if (sp.hwSk) {
          continue;
        }
        let type = sp.type || (sp.lot && this.r() < 0.5 ? 'sedan' : this.pickType()),
          v = g.vehicles.spawn(type === 'taxi' ? 'sedan' : type, sp.x, sp.hwY ?? (sp.lot ? 0.17 : 0.02), sp.z, sp.yaw, {
            parked: true,
            ...(sp.paint ? { paint: sp.paint } : {}),
          });
        sp.used = v;
        v.parkSpot = sp;
        this.parked.push(v); if (sp.show) shown++;
      } else if (sp.used && d > 190 && !(d < 280 && this.parked.length < 34 && this.hwSeen(sp.x, sp.z, 1))) {
        let v = sp.used;
        if (!v.driver && v !== (g.player && g.player.lastCar)) {
          g.vehicles.remove(v);
        }
        sp.used = null;
        sp.tried = false;
      }
    }
    this.parked = this.parked.filter(v => !v.stowed && v.parkSpot && v.parkSpot.used === v);
  }

  // The car is taken: it leaves the traffic, but its driver keeps sitting in it until the player has the door open (player.js throwOut)
  hold(v) {
    const car = v.ai, d = car && car.driverChar, there = car && !car.crashed && car.st !== 'out' && !(car.way && car.way.man) && !(car.ems && car.ems.men && car.ems.men.length); /* somebody sits in it */ if (!car) return null; if (d) car.driverChar = null; this.release(v, false); if (!there) { if (d) { d.c.root.removeFromParent(); d.c.drive = null; d.car = null; } return null; }
    const o = { v, held: 1, driverChar: d || null, name: d && d.c.T && d.c.T.name }; if (d) d.car = o; return o;
  }
  driverOut(v) { this.release(v, true); v.makeDynamic(); v.parked = false; v.brake = 0.35; } // the driver gets out and runs
  release(v, jacked) {
    let car = v.ai;
    if (!car) {
      return;
    }
    let hadDriver = !car.crashed,
      N = car.driverChar && car.driverChar.c.T && car.driverChar.c.T.name;
    if (car.path) {
      this.removeCar(car);
    }
    v.ai = null;
    if (jacked && hadDriver) {
      this.g.peds.spawnFleeing(v.doorWorld(1), v.group.position, N);
    }
  }
  forget(v) { if (v.ai) { this.removeCar(v.ai); v.ai = null; } if (v.parkSpot) { v.parkSpot.used = null; v.parkSpot = null; } }
  removeCar(car) {
    let p = car.path;
    if (p) {
      let i = p.cars.indexOf(car);
      if (i >= 0) {
        p.cars.splice(i, 1);
      }
    }
    if (p) {
      (p.kind === 'conn' ? p.node : p.to).busy.delete(car);
    }
    let j = this.cars.indexOf(car);
    if (j >= 0) {
      this.cars.splice(j, 1);
    }
    if (car.driverChar) {
      this.unassignDriver(car);
    }
    car.path = null;
  }
  onCrash(v) {
    let car = v.ai;
    if (car && !car.mind) {
      if (car.path && !car.cop && !v.dead && !v.mission) { this.tempers.hit(v, car); this.removeCar(car); if (this.g.peds && this.g.peds.onCrash) this.g.peds.onCrash(v); return; } // its driver is still there: what he does now is his business
      (this.hwHz || (this.hwHz = new Map())).set(v, 30);
      car.crashed = true;
      this.removeCar(car);
      v.ai = {
        crashed: true,
        braking: false,
      };
      if (this.g.peds && this.g.peds.onCrash) {
        this.g.peds.onCrash(v);
      }
    }
  }

  // ---------------- simulation ----------------
  step(h) {
    this.time += h;
    this.g;
    let obstacles = this.collectObstacles(),
      tmp = {}, loud = alarms(this, h);
    for (let car of this.cars) {
      let v = car.v;
      if (car.crashed || !car.path) {
        continue;
      }
      car.who ||= DRIVERS.calm; if (car.ems) this.rescue.drive(car, h); else giveWay(car, loud, h, this); if (!car.path) continue; // (with a flat tyre at the side of the road: its driver has just got out)
      if (car.rv > 0) this.backUp(car, h); // backing up: a little, to get round something, or away from a gun
      else {
        let acc = this.idm(car, obstacles);
        if (car.still) acc = Math.min(acc, -3.5); // pulled over for a siren, or with a flat tyre (giveway.js)
        if (car.speed < 0) car.speed = Math.min(0, car.speed + 4 * h); else car.speed = Math.max(0, car.speed + acc * h);
        car.braking = acc < -1.2 || car.speed < 0.2 || (car.braking && (acc < -0.35 || (car.speed < 2 && acc < 0.1)));
      }
      car.s += car.speed * Math.cos(car.oy || 0) * h; { const l = car.path.cars, i = l.indexOf(car); if (i >= 0 && l[i + 1] && l[i + 1].s < car.s) { l[i] = l[i + 1]; l[i + 1] = car; } } // past somebody who stands at the side
      let guard = 3;
      for (; car.s > car.path.len - ((car.path.kind === 'lane' && car.next && car.next.pre) || 0) && guard-- > 0;) {
        let p = car.path;
        car.was = p; car.wasS = car.s; car.s0 = p.kind === 'lane' ? (car.next && car.next.pre) || 0 : p.post || 0;
        if (((car.s -= p.len), removeFrom(p.cars, car), p.kind === 'lane')) {
          let c = car.next || this.chooseNext(p, car);
          if (!c) {
            car.s = p.len;
            p.cars.push(car);
            break;
          }
          car.s += c.pre || 0;
          car.path = c;
          c.cars.push(car);
          sortCars(c);
          c.node.busy.add(car);
          car.cleared = false;
          car.stopT = 0;
        } else {
          p.node.busy.delete(car);
          car.s += p.post || 0;
          car.path = p.to;
          p.to.cars.push(car);
          sortCars(p.to);
          car.next = this.chooseNext(p.to, car);
        }
      }
      let P = v.T.L > LONG ? this.longPose(car, tmp) : this.pose(car.path, car.s, tmp);
      { // the direction of the road, without the small corners where two pieces meet; then how far the car stands beside its lane, and how askew
        const q = car.hwB === undefined ? 1e3 : angWrap(P.yaw - car.hwB); car.hwB = Math.abs(q) > 0.6 ? P.yaw : car.hwB + q * Math.min(1, h * 14);
        const goal = car.gx || car.ot || car.yo || (car.pt > 0 ? 1.5 : 0); if (goal || car.oc || car.oy) { steer(car, goal, h, car.gx || car.ot || car.pt > 0 || (car.ems && car.speed < 5) || (car.yu > 0 && car.tight) ? ROUND : car.yu > 0 ? OUT : car.ems ? QUICK : car.yt > 0 && car.speed < 4 && car.way.kind === 2 && !car.way.bay ? SQUEEZE : car.yt > 0 && car.way.kind === 2 && car.way.d < 60 ? QUICK : car.yt > 0 || Math.abs(car.oc) > 1.6 ? SMART : CALM); P.x += car.oc * Math.cos(P.yaw); P.z -= car.oc * Math.sin(P.yaw); }
        P.yaw = car.hwY = car.hwB + (car.oy || 0);
      }
      if (P.x < -744.5) { const y = roadY(P.x, P.z), s = P.x > -873 ? deckSlope(P.x) * Math.sin(P.yaw) : 0; v.setKinematicPose(P.x, y, P.z, P.yaw, h, Math.atan(s)); } else v.setKinematicPose(P.x, 0, P.z, P.yaw, h);
      if (car.speed < 0) v.kinSpeed = car.speed; // (the wheels roll backwards)
      v.kinSteer = damp(v.kinSteer || 0, clamp(Math.atan(((P.curv || 0) + (car.ok || 0)) * v.T.wb), -0.6, 0.6), 9, h);
    }
  }

  collectObstacles() {
    let g = this.g,
      list = [],
      p = g.player;
    if (p) {
      if (p.vehicle) {
        let v = p.vehicle,
          vel = v.velocity();
        list.push({
          x: v.group.position.x,
          z: v.group.position.z,
          r: v.T.L / 2,
          vx: vel.x,
          vz: vel.z,
          player: true,
          v: v,
        });
      } else {
        if (p.state !== 'dead') {
          list.push({
            x: p.renderPos.x,
            z: p.renderPos.z,
            r: 0.5,
            vx: p.vel.x,
            vz: p.vel.z,
            player: true,
            foot: true,
          });
        }
      }
    }
    for (let v of g.vehicles.list) {
      if (!(v.stowed || v === (p && p.vehicle)) && (!v.kinematic || (v.ai && v.ai.path))) {
        let vel = v.velocity();
        list.push({
          x: v.group.position.x,
          z: v.group.position.z,
          r: v.T.L / 2 - 0.3,
          vx: vel.x,
          vz: vel.z,
          v: v,
          k: v.kinematic,
        });
      }
    }
    if (g.peds) {
      for (let ped of g.peds.list) {
        if ((ped.onRoad || ped.role === 'cop') && ped.alive) {
          list.push({
            x: ped.pos.x,
            z: ped.pos.z,
            r: 0.45,
            vx: 0,
            vz: 0,
            ped: ped,
          });
        }
      }
    }
    return list;
  }

  // Intelligent Driver Model with virtual leaders for stop lines, red lights and obstacles
  idm(car, obstacles) {
    let v2 = car.v,
      L = v2.T.L,
      path = car.path,
      v0 = (path.kind === 'conn' ? path.vmax * (L > LONG && path.turn !== 'straight' ? 0.75 : 1) : path.limit) * car.aggr * (car.hwPan > 0 ? 1.3 : car.burst > 0 ? 1.35 : 1),
      pull = L > LONG ? 0.95 : car.who.pull * (car.hwPan > 0 ? 1.5 : 1),
      gap = 999,
      s0 = car.yt > 0 && car.yr ? 1 : car.who.near + ((car.far = (car.far || 0) - 1 / 60) > 0 ? 2 : 0), // making room in a queue: they close up
      lv = 0;
    if (car.yt > 0 && path.kind === 'lane') v0 = Math.min(v0, car.ycap); if (car.gawk > 0) v0 = Math.min(v0, 3.8);
    if (car.fear) { const F = car.fear, p = v2.group.position, y = car.hwY || 0, a = (F.x - p.x) * Math.sin(y) + (F.z - p.z) * Math.cos(y); if ((F.t -= 1 / 60) <= 0 || a < 0 || path.kind !== 'lane') car.fear = null; else if ((F.d -= 1 / 60) < 0) { v0 = 0.01; if (car.speed < 3 && !F.back) { F.back = 1; this.habits.flee(car, Math.max(8, 30 - a) + this.r() * 6); } if (car.speed < 0.1) return -1; return -Math.min(7, 3 + car.speed); } }
    if (car.pv) { // shoving an empty car aside; give up when it is stuck fast, and on a free stretch of road it can be passed
      const o = car.pv, on = o.contactT > 0 && o.contactWith === v2; if (on || car.pt > 0) v0 = Math.min(v0, 1.5);
      if (car.pt > 0 && ((car.pt -= 1 / 60), o.stowed || o.driver || (path.kind === 'lane' && car.s > 7 && path.len - car.s > 40))) car.pt = 0;
      else if (car.pt > 0 && on && o.velocity().length() < 0.2 && ++car.pn > 20) { car.pt = 0; car.pw++; }
    }
    let consider = (g2, s2) => {
        if (g2 < gap) {
          gap = g2;
          lv = s2;
        }
      },
      idx = path.cars.indexOf(car), parked = null;
    const siren = car.ems && (car.ems.st === 'go' || car.ems.loud), past = (c, d) => siren && !(path.kind === 'lane' && c.path === path && car.next && car.next.turn === 'right' && path.stopS - c.s < 24) && gapOn(car, car.yo || 0, d, c.oc || 0, c.v.T.L / 2, c.v.T.W / 2 + 0.05, car.speed < 5 ? ROUND : QUICK) > 0.08;
    let nx = idx + 1; if (siren) while (nx < path.cars.length && path.cars[nx].s - car.s < 40 && past(path.cars[nx], path.cars[nx].s - car.s)) nx++; else while (nx < path.cars.length && path.cars[nx].way && Math.abs((path.cars[nx].oc || 0) - (car.oc || 0)) > (path.cars[nx].v.T.W + v2.T.W) / 2 + 0.2 && Math.abs(path.cars[nx].oc || 0) > (car.yo > 0 || car.ems ? 0.7 : 2.1)) nx++; // whoever has gone to the kerb is not in the way
    if (idx >= 0 && nx < path.cars.length) {
      let ld = path.cars[nx];
      if (ld.still && ld.speed < 0.3 && !(car.ot && car.ob === ld.v)) { const e = POLE; e.v = ld.v; e.x = ld.v.group.position.x; e.z = ld.v.group.position.z; e.r = ld.v.T.L / 2; parked = e; }
      if (!(car.ot && car.ob === ld.v)) consider(ld.s - car.s - (ld.v.T.L + L) / 2 - (parked ? 1.6 : 0), ld.speed); // somebody has stopped with his hazard lights on: he keeps the room to pull out round him
      else if (gapOn(car, car.ot, ld.s - car.s, ld.oc || 0, ld.v.T.L / 2, ld.v.T.W / 2 + 0.05, ROUND) < 0.06) consider(ld.s - car.s - (ld.v.T.L + L) / 2, 0); else v0 = Math.min(v0, 4.5);
    } else {
      let nxt = path.kind === 'lane' ? car.next : path.to;
      if (nxt) {
        let rest = path.len - car.s;
        if (nxt.cars.length) {
          let ld = nxt.cars[0];
          if (!(rest < 30 && past(ld, rest + ld.s))) consider(rest + ld.s - (ld.v.T.L + L) / 2, ld.speed);
        }
        if (nxt.kind === 'conn' && nxt.to.cars.length) {
          let ld = nxt.to.cars[0];
          if (!(rest < 10 && past(ld, rest + nxt.len + ld.s))) consider(rest + nxt.len + ld.s - (ld.v.T.L + L) / 2, ld.speed);
        }
        if (path.kind === 'lane' && rest < 40) for (const c of path.outs) if (c !== nxt && c.cars.length && c.cars[0].s < 6 + c.cars[0].v.T.L / 2 && !(siren && this.rescue.beside(car, c.cars[0].v))) consider(rest + c.cars[0].s - (c.cars[0].v.T.L + L) / 2, c.cars[0].speed); // whoever turns off in front of him still has his tail in the lane
      }
      if (path.kind === 'lane' && car.next && car.next.turn !== 'straight') {
        let dTurn = path.len - car.s - L / 2,
          vt = car.next.vmax;
        if (dTurn < 40) {
          v0 = Math.min(v0, Math.sqrt(vt * vt + 4.4 * Math.max(dTurn, 0)));
        }
      }
    }
    const ems = siren ? car.ems : null; if (ems && ems.st === 'go' && path === ems.lane && ems.kind !== 'pass') consider(Math.max(0.05, ems.s - car.s + s0), 0); else if (car.ems && car.ems.st === 'work') consider(0.3, 0);
    if (path.kind === 'lane' && !car.cleared) {
      let node = path.to,
        front = car.s + L / 2,
        toLine = path.stopS - front + (car.yr || 0); // (yr: he may roll over the line to let a siren through)
      if (toLine < 60) {
        let mustStop = false,
          sig = this.signal(node, path.axis);
        if (ems) { if (sig !== 2 && toLine < 30) v0 = Math.min(v0, 5 + toLine * 0.25); mustStop = toLine < 4 && !(car.held > 1.4) && (this.junctionBusy(node, path, 2) || (car.next && car.next.turn === 'left' && this.opposingTraffic(node, path, true))); if (toLine < 26) node.busy.add(car); } // with the siren over the red light, but slowly, and never into somebody. The others leave the junction free for it
        else if (sig === 0 || sig === 1) {
          mustStop =
            !(
              car.hwLt === node &&
              toLine < 1.5 &&
              car.next &&
              car.next.turn === 'left' &&
              !this.opposingTraffic(node, path, true) &&
              !this.junctionBusy(node, path)
            ) &&
            (sig === 0 || car.speed < 3 || toLine > (car.speed * car.speed) / 7.2 + 1);
        } else {
          if (sig === -1) {
            if (car.stopT < 0.6) {
              mustStop = true;
              if (toLine < 1.4 && car.speed < 0.6) {
                car.stopT += 1 / 60;
              }
            } else {
              if (this.hwQ(node, car, this.junctionBusy(node, path))) {
                mustStop = true;
              }
            }
          }
        }
        if (
          !mustStop &&
          !ems && car.next &&
          car.next.turn === 'left' &&
          ((car.hwW = car.speed < 0.5 && toLine < 3 ? (car.hwW || 0) + 1 / 60 : 0) > 2 && sig > 0 && (car.hwLt = node),
          this.opposingTraffic(node, path, car.hwW > (sig < 0 ? 5 : 9)))
        ) {
          mustStop = true;
        }
        if (!ems && (sig === 0 || (sig === 2 && !mustStop)) && this.habits.asleep(car, sig, toLine)) mustStop = true; // he has not seen yet that it is green
        if (car.yx > 0 && toLine > 0.4) mustStop = true; // somebody with a siren wants to cross
        if (!mustStop && car.next && car.next.to.cars.length && car.next.to.cars[0].s < 6) {
          mustStop = true;
        }
        if (!mustStop && sig > 0 && this.junctionBusy(node, path, car.next && car.next.turn !== 'left' ? 2 : true)) {
          mustStop = true;
        }
        if (mustStop) {
          consider(toLine + s0 - 0.4, 0);
        } else {
          if (toLine < 1) {
            car.cleared = true;
            if (car.next) {
              node.busy.add(car);
            }
          }
        }
      }
    }
    let yaw = this.pose(path, car.s, {}).yaw,
      fx = Math.sin(yaw),
      fz = Math.cos(yaw),
      px = v2.group.position.x,
      pz = v2.group.position.z,
      blockedByPlayer = false,
      hwB = null;
    for (let o of obstacles) {
      if (
        o.v === v2 ||
        (o.k && !siren &&
          !(
            v2.ai.oc ||
            (o.v.ai &&
              (o.v.ai.oc ||
                waitsAhead(o.v.ai, v2.ai.path, v2.ai.s)))
          )) ||
        (car.pt > 0 && o.v === car.pv)
      ) {
        continue;
      }
      let dx = o.x - px,
        dz = o.z - pz,
        a = dx * fx + dz * fz,
        who = o.foot || o.ped;
      if (a < 0 || a > 32) continue;
      const off = Math.abs(dx * fz - dz * fx), hx = o.v && !o.k && off < (v2.T.W + o.v.T.L) / 2 + 0.3 ? lies(o, fx, fz) : 0; // a car that stands across the road reaches into the lane with its nose
      if (off > v2.T.W / 2 + Math.max(o.r * (who ? 1 : 0.55) + (who && car.gx !== undefined && car.gx !== 0 ? 0.22 : 0.5), hx > ACROSS ? o.hw + 0.3 : 0)) continue;
      if (siren ? o.v : car.ot ? o.v && o.v === car.ob : car.gx ? who && (o.ped || null) === (car.go && car.go.ped) : car.yu > 0 && o.v && !o.v.driver && !o.v.ai) { // on the way round it: only in the way if the bend is too tight. (car.yu: out of a parking bay, round the car in front of it)
        if (o.v && !hx) lies(o, fx, fz); const w = onWay(path, o.x, o.z); if (gapOn(car, siren ? car.yo || 0 : car.ot || car.gx || 0, w.s - car.s, w.l, who ? o.r : o.hl, who ? o.r : o.hw, siren ? (car.speed < 5 ? ROUND : QUICK) : car.ot || car.gx || car.tight ? ROUND : OUT) > (who ? 0.1 : 0.06)) { if (Math.abs(o.vx) + Math.abs(o.vz) < 1) v0 = Math.min(v0, 3.4); continue; }
      }
      if (who && a < L / 2 && Math.abs(dx * fz - dz * fx) > v2.T.W / 2 + 0.12) continue; // beside the car, not in front of it: on a bend it stood there for good
      let g2 = a - L / 2 - (who ? o.r : o.r * 0.9),
        ov = Math.max(0, o.vx * fx + o.vz * fz);
      if (o.k && o.v.ai && path.kind === 'lane' && o.v.ai.path && o.v.ai.path.kind === 'lane' && off > (v2.T.W + o.v.T.W) / 2 + 0.22) continue; // two that glide beside each other: they fit, and the round measure above says no
      if (hx > ACROSS && Math.hypot(o.vx, o.vz) < 0.5) g2 -= 3.6 * hx; // room to pull out round it
      if (g2 < gap) {
        gap = g2;
        lv = ov;
        hwB = o;
        if (o.player) {
          blockedByPlayer = true;
        }
      }
    }
    if ((blockedByPlayer || (hwB && hwB.v && !hwB.k && !hwB.v.police)) && car.speed < 0.5 && gap < 8) {
      car.blockedT += 1 / 60;
      if (car.blockedT > 2.5 && car.hornT <= 0 && (blockedByPlayer || car.blockedT < 11)) {
        car.hornT = (3 + this.r() * 3) * (1 + Math.min(car.horns = (car.horns || 0) + 1, 8) * 0.6); // he gets tired of it: every few seconds at first, twice a minute after a while
        this.g.audio.horn(v2);
      }
      // An empty car stands in the way and there is no way round it (your car left on a junction): after a while the first driver shoves it gently aside.
      if (car.blockedT > 14 && hwB.v && !hwB.v.driver && !hwB.k && !hwB.v.mission && !hwB.v.police && !(car.pw > 2 && car.pv === hwB.v)) { if (car.pv !== hwB.v) car.pw = 0; car.pv = hwB.v; car.pt = 7; car.pn = car.blockedT = 0; hwB.v.handbrake = false; }
    } else {
      car.blockedT = 0;
      if (car.speed > 3) car.horns = 0;
    }
    car.hornT -= 1 / 60;
    if (hwB && hwB.v && gap < 26 && !car.ems && this.burns(hwB.v)) { gap -= 9; lv = 0; if (car.speed < 0.6 && !car.singed) { car.singed = 1; if (gap < 3) this.habits.flee(car, 7); } } else if (car.singed && car.speed > 4) car.singed = 0; // nobody drives up to a burning car
    if (car.gx || (hwB && (hwB.foot || hwB.ped))) v0 = this.aroundPerson(car, hwB, gap, fx, fz, L, v0); else if (car.gw) car.gw = 0;
    if (parked && !hwB) hwB = parked; this.hwOt(car, obstacles, hwB, gap, fx, fz, L);
    if (blockedByPlayer && hwB.v) this.cutUp(car, hwB, gap); car.mine = blockedByPlayer && !!hwB.v;
    let s = Math.max(gap, 0.1),
      dv = car.speed - lv,
      sStar = s0 + Math.max(0, car.speed * (car.yt > 0 ? 0.9 : car.who.gap) + (car.speed * dv) / (2 * Math.sqrt(IDM.a * IDM.b))),
      a2 = pull * (Math.max(1 - (car.speed / Math.max(v0, 0.1)) ** 4, car.yt > 0 ? -2.2 : -99) - (sStar / s) ** 2); // (for a siren they brake, but not as if a child ran into the road)
    if (gap < 0.5) {
      a2 = Math.min(a2, -9);
    }
    return clamp(a2, -9, pull);
  }

  // you push in right in front of him: he brakes, hoots and flashes, and remembers it
  cutUp(car, o, gap) {
    const v = o.v, close = car.speed - Math.max(0, v.speed || 0), w = car.who; if (car.cutT > 0 || car.speed < 5 || gap > 4 + car.speed * 0.35 || close < 1.5) return; const f = v.forward(), y = car.hwY || 0; if (f.x * Math.sin(y) + f.z * Math.cos(y) < 0.3 || Math.abs(v.speed || 0) < 2) return;
    car.cutT = 6; car.flash = 0.9; car.mad = (car.mad || 0) + w.hot; if (w.wait < 50) this.habits.hoot(car, w.hot > 0.3 ? [0.7] : [0.16, 0.2], 0.3); if (car.mad > 1.1 && !this.g.engine.q.hwPh && this.time - this.tempers.madAt > 140) this.tempers.snap(car);
  }

  // Somebody stands in the road and does not move on: the driver waits and sounds the horn, after some seconds he steers slowly round him, on the side where
  // less is needed and nothing is in the way. (All cars of the district used to wait for as long as one stood there.) car.gx: metres to the left (+) or right of the lane, car.gw: seconds waited
  aroundPerson(car, o, gap, fx, fz, L, v0) {
    const p = car.v.group.position, W = car.v.T.W / 2, path = car.path;
    if (car.gx) {
      const q = car.go, at = q.ped ? q.ped.pos : this.g.player.renderPos, dx = at.x - p.x, dz = at.z - p.z, a = dx * fx + dz * fz, gone = q.ped ? !q.ped.alive : this.g.player.state !== 'foot';
      if (gone || a < -(L / 2 + 0.9) || dx * dx + dz * dz > 600 || (car.gt -= 1 / 60) <= 0 || (Math.abs(dx * fz - dz * fx) > 5)) { car.gx = car.gw = 0; car.go = null; } else return Math.min(v0, 2.6);
      return v0;
    }
    if (car.speed > 0.5 || gap > 8 || Math.hypot(o.vx, o.vz) > 0.7 || car.still || car.ot) { car.gw = Math.max(0, (car.gw || 0) - 1 / 30); return v0; }
    if ((car.gw = (car.gw || 0) + 1 / 60) < 2.6 + 2.2 * car.aggr) return v0;
    const w = onWay(path, o.x, o.z), ahead = w.s - car.s, at = w.l, need = W + 1, R = path.rd ? ROADTYPES[path.rd.type] : null, one = R && R.lanes < 2, inner = R && !one && !path.k;
    const right = at - need, left = at + need, most = !R ? 2.4 : one ? R.lw / 2 + (R.parking || 0) - W - 0.1 : (inner ? R.lw : 0) + 0.75, least = !R ? 2.4 : one ? R.lw : inner ? 0.7 : R.lw + 0.5;
    const okR = right > -most && this.roomBeside(car, right, fx, fz, gap + L + 6), okL = left < least && this.roomBeside(car, left, fx, fz, one || !R ? 34 : gap + L + 6);
    if (okR || okL) {
      const to = (okR && (!okL || Math.abs(right) <= Math.abs(left) + 0.6) ? right : left) || 0.01; if (gapOn(car, to, ahead, at, o.r, o.r, ROUND) > 0.32 - Math.min(4, car.gn || 0) * 0.05) { car.gn = 0; car.gx = to; car.go = { ped: o.ped || null }; car.gt = 16; } else { car.gn = (car.gn || 0) + 1; car.gw = 1.5 + 2.2 * car.aggr; car.far = 7; this.backOff(car, 1.9); } // too close to get round him: back a little first
    } else car.gw = 1.5;
    return v0;
  }

  // may this car move over to `off` metres beside its lane, for the next `far` metres? Cars of its own lane follow or lead it anyway
  roomBeside(car, off, fx, fz, far) {
    const p = car.v.group.position, W = car.v.T.W / 2, L = car.v.T.L / 2;
    for (const v of this.g.vehicles.list) {
      if (v === car.v || v.stowed || (v.ai && v.ai.path === car.path && !v.ai.gx)) continue; const q = v.group.position, dx = q.x - p.x, dz = q.z - p.z, a = dx * fx + dz * fz; if (a < -L - v.T.L / 2 - (off < -2 || off > 2 ? 3 : 0) || a > far + v.T.L / 2) continue;
      LIE.v = v; lies(LIE, fx, fz); if (Math.abs(dx * fz - dz * fx + (car.oc || 0) - off) < W + LIE.hw + 0.25) return false;
    }
    return true;
  }

  hwOt(e, t, B, o, d, f, r) {
    let n = e.v,
      i = e.path,
      p = n.group.position;
    if (e.ot) {
      let b = e.ob,
        a = b && !b.stowed ? (b.group.position.x - p.x) * d + (b.group.position.z - p.z) * f : -99;
      e.dl = e.speed < 0.3 ? (e.dl || 0) + 1 / 60 : 0;
      if (e.dl > 8 && b && !b.stowed && this.hwGone(b)) {
        b = null;
      }
      if (!b || b.stowed || i.kind !== 'lane' || a < -(r / 2 + b.T.L / 2 + 1.5) || (e.dl > 5 && a > (r + b.T.L) / 2 + 0.3)) {
        e.ot = 0;
        e.ob = null;
        e.dl = 0;
        e.cd = a > 0 ? 6 : 0;
      }
      return;
    }
    if (e.cd > 0) {
      e.cd -= 1 / 60;
      return;
    }
    const near = Math.abs(e.oc || 0) < 0.5; if (i.kind !== 'lane' && near) {
      if (B && B.v && !B.k && Math.hypot(B.vx, B.vz) < 0.5 && o < 22) {
        if ((e.ow = (e.ow || 0) + 1 / 60) > 8 && this.hwGone(B.v)) {
          e.ow = 0;
        }
      } else {
        e.ow = 0;
      }
      return;
    }
    if (!near || i.kind !== 'lane' || !B || !B.v || B.k || Math.hypot(B.vx, B.vz) > 0.5 || o > 22 || e.way) {
      e.ow = 0;
      return;
    }
    let v = B.v; if (this.burns(v)) return; const side = B === POLE; // (somebody of the traffic who has stopped at the side)
    if ((e.ow = (e.ow || 0) + 1 / 60) < (v.driver ? 6 : 1.2)) {
      return;
    }
    if (e.ow > 15 && !side && this.hwGone(v)) {
      e.ow = 0;
      return;
    }
    let g = ROADTYPES[i.rd.type],
      T = i.lanes > 1 ? (i.k ? g.lw : -g.lw) : g.lw + g.median;
    if (side) T = Math.max(1, (v.ai.oc || 0) + (n.T.W + v.T.W) / 2 + 0.42);
    if (i.stopS - e.s - r / 2 < o + v.T.L + r + 8) {
      return;
    }
    const sight = i.len - e.s > 80 ? 66 : 0; // so far he can see that nobody comes
    let oq = 0;
    if (B.hx > ACROSS) { // it stands across the road: go round its nose or its tail, where less room is needed
      const W = n.T.W / 2, dx = B.x - p.x, dz = B.z - p.z, at = dx * f - dz * d, need = W + B.hw + 0.35, one = i.lanes < 2, inner = !one && !i.k, right = at - need, left = at + need, near = o + r + 16;
      const okR = right > -(one ? g.lw / 2 + (g.parking || 0) - W - 0.1 : (inner ? g.lw : 0) + 0.75) && this.roomBeside(e, right, d, f, near), okL = left < (one ? g.lw + g.median + 0.6 : inner ? 0.7 : g.lw + 0.5) && this.roomBeside(e, left, d, f, one && left > 1 ? i.len - e.s + 15 : near);
      if (!okR && !okL) return; T = (okR && (!okL || Math.abs(right) <= Math.abs(left) + 0.6) ? right : left) || 0.01; oq = 1;
    }
    if (i.lanes < 2 && !sight && !(oq && T < 1)) {
      let O = i.to.outs.find(l => l.rd === i.rd && l.dir !== i.dir);
      if (O && this.cars.some(c => c !== e && (c.next === O || (c.path && c.path.kind === 'conn' && c.path.to === O)))) {
        return;
      }
    }
    if (!oq) for (let q of t) {
      if (q === B || q.v === n) {
        continue;
      }
      let x = q.x - p.x,
        z = q.z - p.z,
        a = x * d + z * f;
      if (Math.abs(x * f - z * d - T) < (side ? 2.3 : 2.9) && a > -12 && a < (i.lanes < 2 ? sight || i.len - e.s + 15 : o + v.T.L + 20)) {
        return;
      }
    }
    { const dx = v.group.position.x - p.x, dz = v.group.position.z - p.z; lies(B, d, f); if (gapOn(e, T, dx * d + dz * f, dx * f - dz * d + (e.oc || 0), B.hl, B.hw, ROUND) < 0.12) { e.ow = 0; e.far = 9; this.backOff(e, 1.9); return; } } // too close behind it to pull out: back a little first
    e.ot = T;
    e.ob = v;
    e.ow = 0;
    e.dl = 0;
  }

  // Backing up. `rv` metres are left to go; it ends early when somebody is behind him
  backOff(car, m, fast = 1.3) { if (!(car.rv > 0) && this.behind(car) > 1.2) { car.rv = m; car.rs = fast; } }
  behind(car) { // metres of free road behind his bumper
    const P = car.path, L = car.v.T.L / 2, p = car.v.group.position, y = car.hwY || 0, fx = Math.sin(y), fz = Math.cos(y), W = car.v.T.W / 2; let m = P.kind === 'lane' ? car.s - L - 1 : car.s; const at = (q, hl, hw) => { const dx = q.x - p.x, dz = q.z - p.z, a = -(dx * fx + dz * fz); if (a > 0 && a < 40 && Math.abs(dx * fz - dz * fx) < W + hw + 0.2) m = Math.min(m, a - L - hl); };
    for (const v of this.g.vehicles.list) if (v !== car.v && !v.stowed) at(v.group.position, v.T.L / 2, v.T.W / 2); if (this.g.peds) for (const q of this.g.peds.list) if (Math.abs(q.pos.x - p.x) + Math.abs(q.pos.z - p.z) < 40) at(q.pos, 0.4, 0.4); if (this.g.player && this.g.player.state !== 'car') at(this.g.player.renderPos, 0.4, 0.4);
    return m;
  }
  backUp(car, h) {
    if ((car.rq = (car.rq || 0) - h) <= 0) { car.rq = 0.1; car.rf = this.behind(car); } const room = Math.min(car.rv, (car.rf ?? 9) - 0.7); car.rf -= Math.abs(car.speed) * h;
    if (room <= 0.02 || car.s < 0.06) { car.rv = 0; car.braking = true; car.speed = Math.max(car.speed, -0.4); return; } const want = -Math.min(car.rs || 1.3, Math.sqrt(2 * 2.2 * room) + 0.1);
    car.speed = car.speed > want ? Math.max(want, car.speed - (car.speed > 0 ? 6 : 1.4 + (car.rs || 0) * 0.5) * h) : Math.min(want, car.speed + 4.5 * h); car.braking = car.speed > -0.1; if (car.speed < 0) car.rv -= -car.speed * h;
  }

  hwSeen(x, z, y = 1) {
    let c = this.g.engine.camera,
      p = c.position,
      a = x - p.x,
      b = y - p.y,
      d = z - p.z,
      l = Math.hypot(a, b, d);
    if (l < 1) {
      return true;
    }
    let f = c.getWorldDirection(this._sd || (this._sd = new THREE.Vector3()));
    return (a * f.x + b * f.y + d * f.z) / l > 0.45 && !this.g.physics.ray(p.x, p.y, p.z, a / l, b / l, d / l, l - 1.5, GROUPS.STATIC);
  }

  burns(v) { return v.dead ? (v.deadT || 0) < 24 : v.health < 100; }
  hwGone(v) {
    if (
      v.driver ||
      v.police ||
      v.mission ||
      (v.parkSpot && Math.hypot(v.group.position.x - v.parkSpot.x, v.group.position.z - v.parkSpot.z) < 1.5) ||
      v === this.g.player.lastCar
    ) {
      return false;
    }
    let c = this.g.engine.camera,
      q = v.group.position.clone().sub(c.position),
      l = q.length();
    if (l > 150 || q.dot(c.getWorldDirection(new THREE.Vector3())) < 0.45 * l) {
      this.g.vehicles.remove(v);
      return true;
    }
    return false;
  }

  junctionBusy(node, fromLane, conflictsOnly = false) {
    for (let c of node.busy) {
      let p = c.path && c.path.kind === 'lane' ? c.next : c.path;
      if (
        p &&
        p.kind === 'conn' &&
        !(p.from === fromLane || (p.from.rd === fromLane.rd && p.from.dir === fromLane.dir)) &&
        (!conflictsOnly || p.axis !== fromLane.axis || (p.turn === 'left' && (conflictsOnly === 2 || this.leftsMeet(p, fromLane))))
      ) {
        return true;
      }
    }
    return false;
  }

  // two cars turning left from opposite sides: on narrow roads their ways touch, so one has to wait
  leftsMeet(p, lane) {
    if (p.meet === undefined) { const q = lane.outs.find((c) => c.turn === 'left'); p.meet = !!q && p.pts.some((a) => q.pts.some((b) => a.distanceToSquared(b) < 5.8)); }
    return p.meet;
  }

  opposingTraffic(node, lane, W) {
    if (lane.wide === undefined) { const q = lane.outs.find((c) => c.turn === 'left'); lane.wide = 1.6 + Math.max(0, (q ? q.len : 0) - 15) * 0.22; } // a wide junction (at the bridge) takes longer to cross
    for (let L of node.ins) {
      if (faces(L, lane)) {
        for (let c of L.cars) {
          if (
            (W ? c.cleared || (c.speed > 3 && L.len - c.s < 14 + c.speed * lane.wide) : L.len - c.s < 32 && (c.speed > 1 || L.len - c.s < 9)) &&
            !(c.next && c.next.turn === 'left')
          ) {
            return true;
          }
        }
      }
    }
    for (let c of node.busy) {
      let p = c.path;
      if (p && faces(p.from, lane) && p.turn !== 'left') {
        return true;
      }
    }
    return false;
  }

  update(dt) {
    let g = this.g,
      center = g.player ? g.player.renderPos : g.engine.camera.position;
    for (let i = this.cars.length - 1; i >= 0; i--) {
      let car = this.cars[i];
      if (
        car.v.group.position.distanceTo(center) > 275 &&
        !(car.v.group.position.distanceTo(center) < 420 && this.hwSeen(car.v.group.position.x, car.v.group.position.z, 1))
      ) {
        let v = car.v;
        this.removeCar(car);
        v.ai = null;
        g.vehicles.remove(v);
      }
    }
    for (let v of [...g.vehicles.list]) {
      if (!((v.ai && !v.ai.crashed) || v.driver || v.parkSpot || v.police || v.mission)) {
        if (v !== (g.player && g.player.lastCar) && v.group.position.distanceTo(center) > (v.deadT > 50 ? 90 : 260)) {
          g.vehicles.remove(v);
        }
      }
    }
    this.spawnT = (this.spawnT || 0) - dt;
    if (this.spawnT <= 0) {
      this.spawnT = 0.25;
      this.populate(center);
    }
    this.updateDrivers(dt, center);
    if (g.world.props) {
      g.world.props.updateSignals((n2, axis) => {
        let s = this.signal(this.nodes[n2.id], axis);
        return s < 0 ? 0 : s;
      });
    }
  }

  // seated drivers in the nearest traffic cars, so cars are never empty up close
  async ensureDrivers() {
    if (!(this.drivers.length || this.loadingDrivers)) {
      this.loadingDrivers = true;
      for (let n of this.g.engine.q.hwPh
        ? [
            'Business_Male_06',
            'Female_Adult_17',
            'Male_Adult_16',
            'Sports_Female_02',
            'Male_Adult_20',
            'Business_Female_01',
            'Male_Adult_16',
            'Female_Adult_17',
          ]
        : [
            'Male_Adult_02',
            'Male_Adult_08',
            'Female_Adult_05',
            'Male_Adult_10',
            'Female_Adult_13',
            'Business_Male_06',
            'Male_Adult_14',
            'Female_Adult_01',
            'Male_Adult_08',
            'Female_Adult_05',
            'Male_Adult_14',
            'Female_Adult_13',
          ]) {
        let c = await this.g.lib.spawn(n);
        c.sit();
        this.drivers.push({
          c: c,
          car: null,
        });
      }
      this.loadingDrivers = false;
    }
  }
  assignDriver(car) {
    let d = this.drivers.find(d => !d.car);
    if (!d) {
      return;
    }
    d.car = car;
    car.driverChar = d;
    let v = car.v,
      c = d.c;
    v.group.add(c.root);
    c.root.position.set(0, 0, 0);
    c.root.rotation.set(0, 0, 0);
    c.heading = 0;
    c.root.updateMatrixWorld(true);
    c.mixer.update(0);
    c.model.updateMatrixWorld(true);
    let pl = c.root.worldToLocal(c.bones.pelvis.getWorldPosition(new THREE.Vector3()));
    c.root.position.set(
      (v.model.seatX ?? 0.38) - pl.x,
      (v.model.seatY ?? Math.min((v.T.belt || 0.8) - 0.22, (v.T.H || 9) - 1)) - pl.y,
      (v.model.seatZ ?? 0) - pl.z,
    );
  }
  unassignDriver(car) { const d = car.driverChar; if (!d) return; d.c.root.removeFromParent(); d.c.drive = null; d.car = null; car.driverChar = null; }
  updateDrivers(dt, center) {
    if (!this.drivers.length) { this.ensureDrivers(); return; }
    const near = [...this.cars, ...this.tempers.list.filter((M) => M.st !== 'out')].filter((c) => !c.crashed && !c.cop && c.v.group.position.distanceToSquared(center) < 55 * 55).sort((a, b) => a.v.group.position.distanceToSquared(center) - b.v.group.position.distanceToSquared(center)).slice(0, this.drivers.length);
    for (const d of this.drivers) if (d.car && !d.car.held && (!near.includes(d.car) || d.car.crashed)) this.unassignDriver(d.car);
    for (const car of near) if (!car.driverChar) this.assignDriver(car);
    // a driver sits still relative to the car, so far ones need no new pose every frame and unseen ones none at all
    for (const d of this.drivers) if (d.car) { const D = d.car.v.group.position.distanceTo(center); d.acc = (d.acc ?? 1) + dt; if (d.acc < (D < 12 ? 0 : D < 28 ? 0.06 : 0.15) || (d.car.v.group.hwSkip && d.posed === d.car)) continue; d.posed = d.car; d.c.drive = d.car.v.gripPoints(); d.c.update(Math.min(d.acc, 0.2), center); d.acc = 0; }
  }

  // ---------------- routing (police) ----------------
  nearestNode(p) { let best = null, bd = Infinity; for (const n of this.nodes) { const d = (n.x - p.x) ** 2 + (n.z - p.z) ** 2; if (d < bd) { bd = d; best = n; } } return best; }
  route(a, b) {
    if (a === b) return [a];
    const open = new Map([[a.id, { n: a, g: 0, f: 0, prev: null }]]), closed = new Set();
    while (open.size) {
      let cur = null; for (const o of open.values()) if (!cur || o.f < cur.f) cur = o;
      open.delete(cur.n.id); closed.add(cur.n.id);
      if (cur.n === b) { const out = []; for (let o = cur; o; o = o.prev) out.push(o.n); return out.reverse(); }
      for (const e of cur.n.adj) {
        if (closed.has(e.n.id)) continue;
        const gS = cur.g + e.d, ex = open.get(e.n.id);
        if (!ex || gS < ex.g) open.set(e.n.id, { n: e.n, g: gS, f: gS + Math.hypot(e.n.x - b.x, e.n.z - b.z), prev: cur });
      }
    }
    return [a, b];
  }
  // a lane-ish point on the right side of the road between two nodes
  laneOffset(a, b, dist = 2) {
    const dx = b.x - a.x, dz = b.z - a.z, L = Math.hypot(dx, dz) || 1;
    return { x: -dz / L * -dist, z: dx / L * -dist };
  }
}

function bez(p0, p1, p2, p3, t) { const u = 1 - t; return new THREE.Vector3(u * u * u * p0.x + 3 * u * u * t * p1.x + 3 * u * t * t * p2.x + t * t * t * p3.x, 0, u * u * u * p0.z + 3 * u * u * t * p1.z + 3 * u * t * t * p2.z + t * t * t * p3.z); }
function bezT(p0, p1, p2, p3, t) { const u = 1 - t; return { x: 3 * u * u * (p1.x - p0.x) + 6 * u * t * (p2.x - p1.x) + 3 * t * t * (p3.x - p2.x), z: 3 * u * u * (p1.z - p0.z) + 6 * u * t * (p2.z - p1.z) + 3 * t * t * (p3.z - p2.z) }; }
function sortCars(path) { path.cars.sort((a, b) => a.s - b.s); }
function removeFrom(arr, x) { const i = arr.indexOf(x); if (i >= 0) arr.splice(i, 1); }
