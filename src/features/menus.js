import * as THREE from 'three';
import { HWX } from '../core/hooks.js';
import { HWW } from './arsenal.js';

(() => {
  /* r15 wave-2 integration (qa): menus vs pause and keys, sign clashes, phone layout, apartment respawn text */
  const Q = (HWX.qa = {
    hww: typeof HWW !== 'undefined' ? HWW : null,
    n: {},
    err: null,
  });
  const cnt = k => (Q.n[k] = (Q.n[k] || 0) + 1),
    er = x => {
      Q.err = String((x && x.stack) || x).slice(0, 300);
    };
  const IXX = () => HWX.interiors && HWX.interiors.x,
    MIS = () => HWX.mis;
  const closeJobs = () => {
    const M = MIS();
    if (M && M.jobsOpen && M.jobs) {
      M.jobs(false);
      return true;
    }
    return false;
  };
  /* hide the street's own shop sign where a new place hangs its own sign on the same facade */
  function signs(g) {
    const IX = HWX.interiors;
    if (!IX || !IX.sites) {
      return;
    }
    let sm = null,
      n = 0;
    g.world.group.traverse(o => {
      if (
        o.isMesh &&
        o.renderOrder === 5 &&
        o.material &&
        o.material.map &&
        o.material.map.image &&
        o.material.map.image.width >= 1024 &&
        o.geometry &&
        o.geometry.attributes.position &&
        o.geometry.attributes.position.count % 4 === 0
      ) {
        n++;
        if (!sm) {
          sm = o;
        }
      }
    });
    Q.n.signMeshes = n;
    if (!sm || n !== 1) {
      return;
    }
    const a = sm.geometry.attributes.position,
      A = a.array,
      N = a.count / 4;
    let hid = 0;
    for (const s of IX.sites) {
      const k = s.d && s.d.key;
      if (!s.W || (k !== 'club' && k !== 'bout')) {
        continue;
      }
      const q = s.W.P(0, 0, 0);
      for (let i = 0; i < N; i++) {
        let x = 0,
          y = 0,
          z = 0;
        for (let j = 0; j < 4; j++) {
          const o = (i * 4 + j) * 3;
          x += A[o] / 4;
          y += A[o + 1] / 4;
          z += A[o + 2] / 4;
        }
        if (Math.hypot(x - q[0], z - q[2]) < 4.5 && y > 3 && y < 6.5) {
          const o = i * 12;
          for (let j = 1; j < 4; j++) {
            A[o + j * 3] = A[o];
            A[o + j * 3 + 1] = A[o + 1];
            A[o + j * 3 + 2] = A[o + 2];
          }
          hid++;
        }
      }
    }
    if (hid) {
      a.needsUpdate = true;
    }
    Q.n.signsHidden = hid;
  }
  function boot(g) {
    try {
      const p = g.player;
      if (typeof p.money !== 'number' || !Number.isFinite(p.money)) {
        p.money = 500;
      }
    } catch (x) {
      er(x);
    }
    /* Esc closes the jobs board instead of pausing; any pause also closes it */
    const PZ = g.pause.bind(g);
    g.pause = function (e) {
      try {
        if (e) {
          if (g.input.hit('escape') && closeJobs()) {
            cnt('escJobs');
            return;
          }
          closeJobs();
        }
      } catch (x) {
        er(x);
      }
      return PZ(e);
    };
    /* opening the map closes an open shop menu (it would float over the map) */
    const TM = g.hud.toggleMap.bind(g.hud);
    g.hud.toggleMap = function (e) {
      const r = TM(e);
      try {
        const X = IXX();
        if (g.hud.mapOpen && X && X.menu && X.closeMenu) {
          X.closeMenu();
          cnt('mapMenu');
        }
      } catch (x) {
        er(x);
      }
      return r;
    };
    /* waking up at your own apartment says so instead of "hospital" */
    const UD = g.updateDeath.bind(g);
    g.updateDeath = function (e) {
      if (!(this.deathT + e > 5) || this.deathKind === 'busted') {
        return UD(e);
      }
      const H = this.hud,
        N = H.notify;
      H.notify = function (t) {
        try {
          const X = IXX(),
            pl = X && X.places.find(p => p.key === 'apt'),
            r = g.player.renderPos;
          if (pl && X.own.apt && pl.site && Math.hypot(r.x - pl.site.cx, r.z - pl.site.cz) < 20 && typeof t === 'string') {
            t = /^Hospital bill/.test(t)
              ? t.replace(/^Hospital bill/, 'You come round in your apartment. Doctor\u2019s bill')
              : /^Patched up/.test(t)
                ? 'You come round in your apartment, patched up.'
                : t;
          }
        } catch (x) {
          er(x);
        }
        return N.call(H, t);
      };
      try {
        return UD(e);
      } finally {
        H.notify = N;
      }
    };
    try {
      signs(g);
    } catch (x) {
      er(x);
    }
    /* J does nothing while a shop menu or the gun counter is open */
    HWX.pIn.unshift((p, dt, inp) => {
      try {
        const X = IXX(),
          H = Q.hww;
        if ((X && X.menu) || (H && H.S.shop)) {
          inp.pressed.delete('j');
        }
      } catch (x) {
        er(x);
      }
      return false;
    });
  }
  /* a street pedestrian pushed through a shop's front wall is put back on the pavement */
  let pedT = 0;
  const TV = new THREE.Vector3();
  function pedsOut(g, dt) {
    if ((pedT -= dt) > 0) {
      return;
    }
    pedT = 0.5;
    const IX = HWX.interiors;
    if (!IX || !IX.sites || !g.peds) {
      return;
    }
    for (const s of IX.sites) {
      if (!s.group || !s.inside || !s.W || !s.W.n || s.kind === 'garage') {
        continue;
      }
      const o = s.W.P(0, 0, 0),
        n = s.W.n([0, 0, 1]);
      for (const p of g.peds.list.slice()) {
        if (!p.alive || p.role !== 'civ' || p.state === 'down' || p.state === 'dead' || (p.c && p.c.ragdoll)) {
          continue;
        }
        const q = p.pos;
        if (!s.inside(q.x, q.y, q.z)) {
          continue;
        }
        const lz = (q.x - o[0]) * n[0] + (q.z - o[2]) * n[2];
        if (lz <= 1.2) {
          q.x -= n[0] * (lz + 0.6);
          q.z -= n[2] * (lz + 0.6);
          cnt('pedOut');
          continue;
        }
        /* deeper in: a passer-by wandered into a room it has no business in; drop it once nobody is looking */
        p.hwIn = (p.hwIn || 0) + 0.5;
        const r = g.player.renderPos,
          me = s.inside(r.x, r.y, r.z),
          c = g.engine.camera,
          f = c.getWorldDirection(TV),
          dx = q.x - c.position.x,
          dz = q.z - c.position.z,
          dl = Math.hypot(dx, dz) || 1,
          seen = (dx * f.x + dz * f.z) / dl > 0.35 && dl < 40;
        if (!me || (p.hwIn > 6 && !seen)) {
          g.peds.removePed(p);
          cnt('pedDrop');
        }
      }
    }
  }
  let rlOn = null;
  function tick(g, dt) {
    pedsOut(g, dt);
    const X = IXX();
    if (X && X.menu && closeJobs()) {
      cnt('menuJobs');
    }
    const H = Q.hww,
      rl = H && H.S.rlEl,
      on = !!(rl && rl.style.display === 'flex');
    if (on !== rlOn) {
      rlOn = on;
      try {
        document.body.classList.toggle('hwq-rl', on);
      } catch (x) {}
    }
  }
  HWX.boot.push(g => {
    try {
      boot(g);
    } catch (x) {
      er(x);
    }
  });
  HWX.tick.push((g, dt) => {
    try {
      tick(g, dt);
    } catch (x) {
      er(x);
    }
  });
})();
