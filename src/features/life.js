import * as THREE from 'three';
import { HWX } from '../core/hooks.js';
import { registerSave } from '../core/save.js';
import { clamp, damp, angDamp, lerp } from '../core/utils.js';
import { GROUPS } from '../world/physics.js';
import { MAP } from '../world/citygen.js';
import { padLine } from '../game/prompts.js';

(() => {
  /* ===== HWX life (round 15b): street events, ambient life, city rep + phone. Bundle scope: L=Vec3 gi=Mesh Bn=Group So=StdMat ii=BasicMat Hr=BufGeo Ar=BufAttr Hi=Instanced R=Mat4 Ht=Quat z=Color G2/K2 peds Ch/Eh/bh/Th/xh maths ===== */
  const Lf = (HWX.life = {
    on: 1,
    ev: null,
    err: 0,
    errMsg: ``,
    tMax: 0,
    tMaxAt: ``,
    tEma: 0,
    n: 0,
    cnt: {},
    log: [],
    peds: 0,
    pend: 0,
    ver: 1,
  });
  let g = null;
  const rnd = Math.random,
    hyp = Math.hypot,
    PI = Math.PI,
    TAU = PI * 2;
  const lean = () => !!(g && g.engine.q && g.engine.q.hwPh);
  const P = () => g.player;
  const ppos = () => {
    const p = g.player;
    return p.state === 'car' && p.vehicle ? p.vehicle.group.position : p.renderPos;
  };
  const money = n => '$' + Math.round(n).toLocaleString('en-US');
  const pick = a => a[Math.floor(rnd() * a.length)];
  const gy = (x, z, y = 6) => {
    let r = g.physics.groundY(x, z, y);
    return Number.isFinite(r) ? r : 0;
  };
  const err = x => {
    Lf.err++;
    Lf.errMsg = String((x && x.stack) || x).slice(0, 400);
  };
  let T = 0; /* life clock (s) */
  /* ---------- save: part `life` (`hwl` in old saves) ---------- */
  const SV = (Lf.sv = {
    rep: 0,
    heat: 0,
    earned: 0,
    n: {},
  });
  let dirty = 0,
    saveT = 0;
  function loadSave() {
    registerSave('life', {
      save: () => SV,
      reset: () => Object.assign(SV, { rep: 0, heat: 0, earned: 0, n: {} }),
      load: s => {
        SV.rep = Math.max(0, +s.rep || 0);
        SV.heat = clamp(+s.heat || 0, 0, 100);
        SV.earned = +s.earned || 0;
        if (s.n && typeof s.n === 'object') {
          for (const k in s.n) {
            if (Number.isFinite(+s.n[k])) {
              SV.n[k] = +s.n[k];
            }
          }
        }
      },
    });
  }
  /* ---------- city rep + heat ---------- */
  const RL = [0, 12, 35, 70, 120, 190, 280, 400],
    RT = ['New in Town', 'Local', 'Regular', 'Known Face', 'Street Hero', 'Port Favourite', 'Solana Legend', 'Living Legend'];
  const HT = ['Clean', 'Shady', 'Rough', 'Feared', 'Notorious'];
  const repLv = () => {
    let l = 0;
    while (l < RL.length - 1 && SV.rep >= RL[l + 1]) {
      l++;
    }
    return l;
  };
  const heatLv = () => Math.min(4, Math.floor(SV.heat / 20));
  const mult = () => 1 + 0.06 * repLv();
  Lf.repLv = repLv;
  Lf.heatLv = heatLv;
  function bump(k, n = 1) {
    SV.n[k] = (SV.n[k] || 0) + n;
    dirty = 1;
  }
  function award(cash, rep, heat, label) {
    const p = P();
    cash = Math.round(cash > 0 ? cash * mult() : cash);
    if (cash < 0 && p.money + cash < 0) {
      return false;
    }
    const l0 = repLv();
    p.money += cash;
    if (cash > 0) {
      SV.earned += cash;
    }
    SV.rep = Math.max(0, SV.rep + (rep || 0));
    SV.heat = clamp(SV.heat + (heat || 0), 0, 100);
    dirty = 1;
    const parts = [];
    if (cash) {
      parts.push(`<b class="c">${cash > 0 ? '+' : '-'}${money(Math.abs(cash))}</b>`);
    }
    if (rep) {
      parts.push(`<b class="r">REP ${rep > 0 ? '+' : ``}${rep}</b>`);
    }
    if (heat > 0) {
      parts.push(`<b class="h">HEAT +${Math.round(heat)}</b>`);
    }
    toast((label ? label + ' ' : ``) + parts.join(' '));
    Lf.log.unshift({
      t: g.sky ? g.sky.hour : 0,
      label: label || ``,
      cash,
      rep: rep || 0,
    });
    if (Lf.log.length > 6) {
      Lf.log.length = 6;
    }
    const l1 = repLv();
    if (l1 > l0) {
      setTimeout(() => {
        try {
          g.hud.big('CITY REP UP', `${RT[l1]} · events now pay +${Math.round((mult() - 1) * 100)}%`, true);
          g.audio.play('mission_pass', {});
        } catch (e) {}
      }, 900);
    }
    return cash;
  }
  Lf.award = award;
  /* ---------- little UI: toasts, phone, chip ---------- */
  let TS = null,
    PH = null,
    CHIP = null,
    PCHIP = null,
    css = 0;
  function style() {
    if (css) {
      return;
    }
    css = 1;
    const st = document.createElement('style');
    st.textContent = `
.hwl-ts{position:fixed;right:max(18px,env(safe-area-inset-right));top:max(190px,30vh);z-index:13;display:flex;flex-direction:column;align-items:flex-end;gap:4px;pointer-events:none;font:600 13px/1.25 Inter,sans-serif;color:#fff}
.hwl-ts div{background:linear-gradient(90deg,rgba(10,14,20,0),rgba(10,14,20,.72) 18%);padding:4px 10px 4px 26px;border-right:3px solid #ff8a3d;border-radius:2px;transition:opacity .6s,transform .6s;text-shadow:0 1px 2px #000}
.hwl-ts b{font:400 16px Anton,Impact,sans-serif;letter-spacing:.03em;margin-left:4px}.hwl-ts .c{color:#8dff9a}.hwl-ts .r{color:#ffd84a}.hwl-ts .h{color:#ff6a5a}
.hwl-ph{position:fixed;right:max(22px,env(safe-area-inset-right));bottom:calc(24px + env(safe-area-inset-bottom));z-index:15;width:min(300px,calc(100vw - 40px));max-height:min(560px,80vh);overflow:auto;border-radius:30px;padding:10px 14px 16px;background:linear-gradient(165deg,#1d2733,#0b0f16 62%);border:3px solid #2a3442;box-shadow:0 18px 50px rgba(0,0,0,.6),inset 0 0 0 1px rgba(255,255,255,.06);color:#e9eef3;font:500 12.5px/1.35 Inter,sans-serif;pointer-events:auto;display:none}
.hwl-ph.tch{right:auto;left:50%;transform:translateX(-50%);bottom:auto;top:calc(10px + env(safe-area-inset-top));max-height:calc(100vh - 20px)}
.hwl-ph .sb{display:flex;justify-content:space-between;font:700 10.5px Inter,sans-serif;color:#9fb0c0;padding:2px 6px 8px}.hwl-ph .nt{width:84px;height:18px;border-radius:10px;background:#05070a;margin:-2px auto 0}
.hwl-ph h4{margin:2px 0 8px;font:400 24px Anton,Impact,sans-serif;letter-spacing:.04em;color:#ff8a3d}.hwl-ph h4 small{display:block;font:700 10px Inter,sans-serif;letter-spacing:.16em;color:#6f8396;margin-top:2px}
.hwl-ph .cd{background:rgba(255,255,255,.055);border-radius:14px;padding:8px 10px;margin:0 0 8px}.hwl-ph .k{font:700 10px Inter,sans-serif;letter-spacing:.12em;color:#7f93a6}
.hwl-ph .big{font:400 26px Anton,Impact,sans-serif;color:#8dff9a;letter-spacing:.02em}.hwl-ph .bar{height:7px;border-radius:4px;background:rgba(255,255,255,.1);overflow:hidden;margin:5px 0 2px}.hwl-ph .bar i{display:block;height:100%;border-radius:4px}
.hwl-ph .g2{display:grid;grid-template-columns:1fr 1fr;gap:4px 10px}.hwl-ph .g2 div{display:flex;justify-content:space-between}.hwl-ph .g2 em{font-style:normal;color:#ffd84a;font-weight:800}
.hwl-ph .ln{display:flex;justify-content:space-between;gap:8px;padding:3px 0;border-bottom:1px solid rgba(255,255,255,.05)}.hwl-ph .ln span{color:#9fb0c0}.hwl-ph p{margin:6px 2px 0;color:#7f93a6;font-size:11px}
.hwl-chip{position:fixed;left:50%;bottom:calc(150px + env(safe-area-inset-bottom));transform:translateX(-50%);z-index:13;padding:9px 16px;border-radius:22px;background:rgba(10,14,20,.78);border:1px solid rgba(255,138,61,.7);color:#fff;font:700 13px Inter,sans-serif;letter-spacing:.04em;pointer-events:auto;display:none}`;
    document.head.appendChild(st);
  }
  function toast(html) {
    if (g.hud && g.hud.feed) {
      return g.hud.feed(html, 'star'); // one place for all news: above the map
    }
    try {
      style();
      if (!TS) {
        TS = document.createElement('div');
        TS.className = 'hwl-ts';
        document.body.appendChild(TS);
      }
      const d = document.createElement('div');
      d.innerHTML = html;
      TS.appendChild(d);
      setTimeout(() => {
        try {
          d.style.opacity = 0;
          d.style.transform = 'translateX(20px)';
        } catch (e) {}
      }, 3600);
      setTimeout(() => {
        try {
          d.remove();
        } catch (e) {}
      }, 4300);
    } catch (e) {}
  }
  Lf.toast = toast;
  let phOpen = 0,
    phT = 0;
  function phone(open) {
    phOpen = open ?? !phOpen;
    style();
    if (!PH) {
      PH = document.createElement('div');
      PH.className = 'hwl-ph';
      document.body.appendChild(PH);
      PH.addEventListener('click', () => phone(0));
    }
    if (!phOpen) {
      PH.style.display = 'none';
      return;
    }
    try {
      PH.classList.toggle('tch', !!(g.touch && g.touch.enabled));
    } catch (e) {}
    PH.style.display = 'block';
    drawPhone();
    try {
      g.audio.play('menu', {
        vol: 0.35,
      });
    } catch (e) {}
  }
  Lf.phone = phone;
  Lf.isPhoneOpen = () => !!phOpen;
  const hhmm = h => {
    h = ((h % 24) + 24) % 24;
    const H = Math.floor(h),
      M = Math.floor((h - H) * 60);
    return `${H < 10 ? '0' : ``}${H}:${M < 10 ? '0' : ``}${M}`;
  };
  function spendSpots() {
    const o = [],
      p = ppos();
    try {
      for (const b of g.hud.blips()) {
        if (b.kind === 'hwshop') {
          o.push({
            n: 'SOLANA SURPLUS',
            w: 'weapons and ammo',
            x: b.x,
            z: b.z,
          });
        }
      }
    } catch (e) {}
    const W = {
      garage: 'respray + parking',
      store: 'snacks · heal',
      diner: 'meals · heal',
      gym: 'workouts · stamina',
      hotel: 'rooms · save',
      club: 'drinks · dance',
      bout: 'new clothes',
      apt: HWX.interiors && HWX.interiors.x && HWX.interiors.x.own.apt ? 'your home' : 'flat for sale',
    };
    try {
      for (const s of (HWX.interiors && HWX.interiors.sites) || []) {
        o.push({
          n: s.name,
          w: W[s.key || s.kind] || ``,
          x: s.x,
          z: s.z,
        });
      }
    } catch (e) {}
    for (const s of FT_SPOTS) {
      o.push({
        n: s.name,
        w: 'street food · heal',
        x: s.x,
        z: s.z,
      });
    }
    for (const s of o) {
      s.d = hyp(s.x - p.x, s.z - p.z);
    }
    o.sort((a, b) => a.d - b.d);
    return o.slice(0, 5);
  }
  function drawPhone() {
    if (!PH || !phOpen) {
      return;
    }
    const p = P(),
      l = repLv(),
      nx = RL[l + 1],
      pr = nx ? (SV.rep - RL[l]) / (nx - RL[l]) : 1,
      hl = heatLv(),
      N = SV.n,
      E = Lf.ev;
    let h = `<div class="nt"></div><div class="sb"><span>${hhmm(g.sky ? g.sky.hour : 12)}</span><span>SOLANA·NET ▂▄▆</span></div><h4>MY CITY<small>PORT SOLANA · STREET LIFE</small></h4>`;
    h += `<div class="cd"><div class="k">WALLET</div><div class="big">${money(p.money)}</div><div class="ln"><span>Earned on the street</span><b>${money(SV.earned)}</b></div></div>`;
    h += `<div class="cd"><div class="k">CITY REP · LEVEL ${l}</div><div style="font-weight:800;font-size:15px;color:#ffd84a">${RT[l]}</div><div class="bar"><i style="width:${Math.round(pr * 100)}%;background:linear-gradient(90deg,#ffb23d,#ffd84a)"></i></div><div class="ln"><span>${nx ? `${Math.ceil(nx - SV.rep)} rep to ${RT[l + 1]}` : 'Top of the city'}</span><b>+${Math.round((mult() - 1) * 100)}% pay</b></div>`;
    h += `<div class="k" style="margin-top:6px">HEAT · ${HT[hl].toUpperCase()}</div><div class="bar"><i style="width:${Math.round(SV.heat)}%;background:linear-gradient(90deg,#ff8a3d,#ff3a2a)"></i></div><div style="color:#7f93a6;font-size:11px">${hl >= 2 ? 'Crews and muggers know your face: expect trouble.' : 'Crime raises heat; it cools off while you keep clean.'}</div></div>`;
    h +=
      '<div class="cd"><div class="k">AROUND YOU</div>' +
      (E
        ? `<div class="ln"><span>${E.title}</span><b>${Math.round(hyp(E.x - ppos().x, E.z - ppos().z))} m</b></div>`
        : '<div class="ln"><span>Quiet for now. Keep moving.</span><b>…</b></div>');
    const sh = SHOW.on ? 'Fireworks over the bay' : PARTY.on ? 'Sundown Session on the beach' : null;
    if (sh) {
      h += `<div class="ln"><span>${sh}</span><b>live</b></div>`;
    }
    h += `</div><div class="cd"><div class="k">STREET RECORD</div><div class="g2"><div>Muggings stopped<em>${N.mugStop || 0}</em></div><div>Races won<em>${N.raceWon || 0}</em></div><div>Lifts given<em>${N.lift || 0}</em></div><div>Getaways stopped<em>${N.getaway || 0}</em></div><div>Crew fights<em>${N.gang || 0}</em></div><div>Cash found<em>${money(N.found || 0)}</em></div><div>Shows tipped<em>${N.tip || 0}</em></div><div>Street food<em>${N.food || 0}</em></div></div></div>`;
    if (g.police.ui) {
      h += g.police.ui.phoneCard();
    }
    h += '<div class="cd"><div class="k">SPEND IT</div>';
    for (const s of spendSpots()) {
      h += `<div class="ln"><span><b style="color:#e9eef3">${s.n}</b> ${s.w}</span><b>${s.d < 1e3 ? Math.round(s.d) + ' m' : (s.d / 1e3).toFixed(1) + ' km'}</b></div>`;
    }
    h += `</div><p>${(g.input.device === 'pad' && padLine(false) + '.') || (g.touch && g.touch.enabled ? 'Tap to close.' : 'N to close.')} Events pop up as you roam: step in, or walk on by.</p>`;
    PH.innerHTML = h;
  }
  function chips() {
    if ((PCHIP !== undefined && PCHIP !== null) || !g.touch || !g.touch.enabled) {
      return;
    }
    PCHIP = null;
    try {
      const top = g.touch.root && g.touch.root.querySelector('.tc-top');
      if (!top) {
        return;
      }
      const c = document.createElement('div');
      c.className = 'tc-b';
      c.textContent = 'PHONE';
      c.addEventListener(
        'touchstart',
        e => {
          e.preventDefault();
          e.stopPropagation();
          phone();
        },
        {
          passive: false,
        },
      );
      c.addEventListener('click', () => phone());
      top.appendChild(c);
      PCHIP = c;
    } catch (e) {}
  }
  /* context action (E / chip): one at a time, nearest wins */
  let ACT = null,
    actHit = 0;
  function offer(d, label, fn) {
    if (!ACT || d < ACT.d) {
      ACT = {
        d,
        label,
        fn,
      };
    }
  }
  function actFrame() {
    const a = ACT;
    ACT = null;
    if (!a) {
      if (CHIP && CHIP.style.display !== 'none') {
        CHIP.style.display = 'none';
      }
      return;
    }
    style();
    if (g.touch && g.touch.enabled) {
      if (!CHIP) {
        CHIP = document.createElement('div');
        CHIP.className = 'hwl-chip';
        document.body.appendChild(CHIP);
        const f = e => {
          if (e && e.preventDefault) {
            e.preventDefault();
          }
          actHit = 1;
        };
        CHIP.addEventListener('touchstart', f, {
          passive: false,
        });
        CHIP.addEventListener('click', f);
      }
      CHIP.textContent = a.label;
      CHIP.style.display = 'block';
    } else {
      if (T % 0.5 < 0.05 || Lf.lastLbl !== a.label) {
        Lf.lastLbl = a.label;
        g.hud.help(`<b>E</b> ${a.label}`, 0.6);
      }
    }
    if (g.input.hit('e') || actHit) {
      actHit = 0;
      try {
        a.fn();
      } catch (x) {
        err(x);
      }
    }
  }
  /* ---------- minimap blips ---------- */
  const BL = (Lf.bl = new Set());
  function hookHud() {
    const H = g.hud;
    if (!H || H.hwLife) {
      return;
    }
    H.hwLife = 1;
    const B0 = H.blips.bind(H);
    H.blips = function () {
      const t = B0();
      try {
        for (const b of BL) {
          t.push({
            x: b.x,
            z: b.z,
            kind: 'hwlife',
            col: b.col,
            ic: b.ic,
          });
        }
      } catch (x) {}
      return t;
    };
    const D0 = H.blip.bind(H);
    H.blip = function (e, x, y, r, i = 1) {
      if (!r || r.kind !== 'hwlife') {
        return D0(e, x, y, r, i);
      }
      e.save();
      e.translate(x, y);
      const s = (5.5 + Math.sin(performance.now() / 160) * 1.2) * i;
      e.fillStyle = 'rgba(255,138,61,.25)';
      e.beginPath();
      e.arc(0, 0, s * 1.9, 0, 6.29);
      e.fill();
      e.fillStyle = r.col || '#ff8a3d';
      e.strokeStyle = '#1a0a00';
      e.lineWidth = 2;
      e.beginPath();
      e.arc(0, 0, s, 0, 6.29);
      e.fill();
      e.stroke();
      e.fillStyle = '#1a0a00';
      e.font = `800 ${Math.round(8 * i)}px Inter`;
      e.textAlign = 'center';
      e.textBaseline = 'middle';
      e.fillText(r.ic || '!', 0, 0.5);
      e.restore();
    };
  }
  /* ---------- vertex-colour mesh kit: all props share two materials ---------- */
  let VM = null,
    EM = null,
    XM = null;
  const vmat = () => {
    if (!VM) {
      VM = new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.78,
        metalness: 0.05,
      });
      try {
        g.world.setupMaterial(VM);
      } catch (e) {}
    }
    return VM;
  };
  const emat = () =>
    EM ||
    (EM = new THREE.MeshBasicMaterial({
      vertexColors: true,
      toneMapped: false,
    }));
  const xmat = () =>
    XM ||
    (XM = new THREE.MeshBasicMaterial({
      color: 0xffc36a,
      transparent: true,
      opacity: 0.32,
      depthWrite: false,
      blending: 2,
      toneMapped: false,
    }));
  const HC = new Map();
  function col(h) {
    if (Array.isArray(h)) {
      return h;
    }
    let k = HC.get(h);
    if (!k) {
      const c = new THREE.Color().setHex(h);
      k = [c.r, c.g, c.b];
      HC.set(h, k);
    }
    return k;
  }
  const sh = (h, f) => {
    const k = col(h);
    return [k[0] * f, k[1] * f, k[2] * f];
  };
  class MK {
    constructor() {
      this.s = {
        p: [],
        n: [],
        c: [],
      };
      this.e = {
        p: [],
        n: [],
        c: [],
      };
      this.t = [1, 0, 0, 0, 0];
      this.o = this.s;
    }
    at(x, y, z, yaw = 0) {
      this.t = [Math.cos(yaw), Math.sin(yaw), x, y, z];
      return this;
    }
    glow(on = true) {
      this.o = on ? this.e : this.s;
      return this;
    }
    v(x, y, z) {
      const [c, s, tx, ty, tz] = this.t;
      return [tx + x * c + z * s, ty + y, tz - x * s + z * c];
    }
    nv(x, y, z) {
      const [c, s] = this.t;
      return [x * c + z * s, y, -x * s + z * c];
    }
    tri(a, b, c, n, k) {
      k = col(k);
      const N = this.nv(...n);
      let A = this.v(...a),
        B = this.v(...b),
        C = this.v(...c);
      const ux = B[0] - A[0],
        uy = B[1] - A[1],
        uz = B[2] - A[2],
        vx = C[0] - A[0],
        vy = C[1] - A[1],
        vz = C[2] - A[2];
      if ((uy * vz - uz * vy) * N[0] + (uz * vx - ux * vz) * N[1] + (ux * vy - uy * vx) * N[2] < 0) {
        const t = B;
        B = C;
        C = t;
      }
      const o = this.o;
      for (const q of [A, B, C]) {
        o.p.push(q[0], q[1], q[2]);
        o.n.push(N[0], N[1], N[2]);
        o.c.push(k[0], k[1], k[2]);
      }
    }
    quad(a, b, c, d, n, k) {
      this.tri(a, b, c, n, k);
      this.tri(a, c, d, n, k);
    }
    box(x0, y0, z0, x1, y1, z1, c, top) {
      this.quad([x0, y1, z0], [x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [0, 1, 0], top ?? sh(c, 1.06));
      this.quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1], c);
      this.quad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [0, 0, -1], sh(c, 0.88));
      this.quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [1, 0, 0], sh(c, 0.94));
      this.quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [-1, 0, 0], sh(c, 0.84));
      if (y0 > 0.01) {
        this.quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [0, -1, 0], sh(c, 0.6));
      }
      return this;
    }
    /* vertical cylinder/cone/frustum around (x,z) */
    cyl(x, y0, z, r0, r1, h, seg, c, caps = 1) {
      for (let i = 0; i < seg; i++) {
        const a = (i / seg) * TAU,
          b = ((i + 1) / seg) * TAU,
          m = (a + b) / 2,
          s0 = Math.sin(a),
          c0 = Math.cos(a),
          s1 = Math.sin(b),
          c1 = Math.cos(b),
          f = 0.88 + 0.14 * Math.cos(m - 0.6);
        this.quad(
          [x + s0 * r0, y0, z + c0 * r0],
          [x + s1 * r0, y0, z + c1 * r0],
          [x + s1 * r1, y0 + h, z + c1 * r1],
          [x + s0 * r1, y0 + h, z + c0 * r1],
          [Math.sin(m), ((r0 - r1) / h) * 0.5, Math.cos(m)],
          sh(c, f),
        );
        if (caps && r1 > 0.001) {
          this.tri([x, y0 + h, z], [x + s0 * r1, y0 + h, z + c0 * r1], [x + s1 * r1, y0 + h, z + c1 * r1], [0, 1, 0], sh(c, 1.05));
        }
      }
      return this;
    }
    /* horizontal cylinder along local x (wheels, logs, rolls) */
    cylx(x0, x1, y, z, r, seg, c) {
      for (let i = 0; i < seg; i++) {
        const a = (i / seg) * TAU,
          b = ((i + 1) / seg) * TAU,
          m = (a + b) / 2;
        const p = (t, X) => [X, y + Math.sin(t) * r, z + Math.cos(t) * r];
        this.quad(p(a, x0), p(b, x0), p(b, x1), p(a, x1), [0, Math.sin(m), Math.cos(m)], sh(c, 0.85 + 0.2 * Math.sin(m)));
        this.tri([x1, y, z], p(a, x1), p(b, x1), [1, 0, 0], sh(c, 0.7));
        this.tri([x0, y, z], p(b, x0), p(a, x0), [-1, 0, 0], sh(c, 0.7));
      }
      return this;
    }
    /* horizontal tapered cylinder along local z (bodies, snouts, tails) */
    cylz(x, y, z0, z1, r0, r1, seg, c, sy = 1) {
      for (let i = 0; i < seg; i++) {
        const a = (i / seg) * TAU,
          b = ((i + 1) / seg) * TAU,
          m = (a + b) / 2,
          p = (t, Z, r) => [x + Math.cos(t) * r, y + Math.sin(t) * r * sy, Z];
        this.quad(p(a, z0, r0), p(a, z1, r1), p(b, z1, r1), p(b, z0, r0), [Math.cos(m), Math.sin(m), 0], sh(c, 0.8 + 0.25 * Math.sin(m)));
        this.tri([x, y, z1], p(b, z1, r1), p(a, z1, r1), [0, 0, 1], sh(c, 0.95));
        this.tri([x, y, z0], p(a, z0, r0), p(b, z0, r0), [0, 0, -1], sh(c, 0.85));
      }
      return this;
    }
    /* prism: profile in (x,y), extruded along z */
    prism(pts, z0, z1, c) {
      const n = pts.length;
      for (let i = 0; i < n; i++) {
        const a = pts[i],
          b = pts[(i + 1) % n],
          dx = b[0] - a[0],
          dy = b[1] - a[1],
          l = hyp(dx, dy) || 1;
        this.quad([a[0], a[1], z1], [a[0], a[1], z0], [b[0], b[1], z0], [b[0], b[1], z1], [dy / l, -dx / l, 0], sh(c, 0.9 + 0.12 * (-dx / l)));
      }
      for (let i = 1; i < n - 1; i++) {
        const a = pts[0],
          b = pts[i],
          q = pts[i + 1];
        this.tri([a[0], a[1], z1], [b[0], b[1], z1], [q[0], q[1], z1], [0, 0, 1], c);
        this.tri([a[0], a[1], z0], [q[0], q[1], z0], [b[0], b[1], z0], [0, 0, -1], sh(c, 0.88));
      }
      return this;
    }
    /* striped canopy: slope from (y0 at z0) to (y1 at z1) over x0..x1 */
    awning(x0, x1, z0, z1, y0, y1, cols, n = 8) {
      const w = (x1 - x0) / n,
        dz = z1 - z0,
        dy = y1 - y0,
        l = hyp(dz, dy),
        N = [0, dz / l, -dy / l];
      for (let i = 0; i < n; i++) {
        const a = x0 + i * w,
          b = a + w,
          k = cols[i % cols.length];
        this.quad([a, y0, z0], [b, y0, z0], [b, y1, z1], [a, y1, z1], N, k);
        this.quad([a, y0, z0], [a, y1, z1], [b, y1, z1], [b, y0, z0], [0, -N[1], -N[2]], sh(k, 0.7));
        this.quad([a, y1, z1], [b, y1, z1], [b, y1 - 0.22, z1 + 0.02], [a, y1 - 0.22, z1 + 0.02], [0, 0, 1], sh(k, 0.92));
      }
      return this;
    }
    geo(o) {
      if (!o.p.length) {
        return null;
      }
      const G = new THREE.BufferGeometry();
      G.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(o.p), 3));
      G.setAttribute('normal', new THREE.Float32BufferAttribute(new Float32Array(o.n), 3));
      G.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(o.c), 3));
      G.computeBoundingSphere();
      return G;
    }
    mesh(shadow = true) {
      const G = new THREE.Group(),
        a = this.geo(this.s),
        b = this.geo(this.e);
      if (a) {
        const m = new THREE.Mesh(a, vmat());
        m.castShadow = shadow && !lean();
        m.receiveShadow = true;
        G.add(m);
      }
      if (b) {
        const m = new THREE.Mesh(b, emat());
        G.add(m);
      }
      G.hwOwn = 1;
      return G;
    }
  }
  const MC = new Map();
  function cached(k, f) {
    let m = MC.get(k);
    if (!m) {
      m = f();
      m.hwKeep = 1;
      MC.set(k, m);
    }
    return m;
  }
  function kill(o) {
    if (!o) {
      return;
    }
    o.removeFromParent();
    if (!o.hwKeep && o.hwOwn) {
      o.traverse(m => {
        if (m.geometry && m.geometry !== BEAM) {
          m.geometry.dispose();
        }
      });
    }
  }
  let BEAM = null;
  function beam(x, y, z, c = 0xffc36a) {
    if (!BEAM) {
      BEAM = new THREE.CylinderGeometry(0.28, 0.28, 2.6, 10, 1, true);
      BEAM.translate(0, 1.3, 0);
    }
    const m = new THREE.Mesh(BEAM, xmat());
    m.position.set(x, y, z);
    m.renderOrder = 9;
    scene().add(m);
    return m;
  }
  let GRP = null;
  const scene = () => GRP || ((GRP = new THREE.Group()), (GRP.name = 'hwLife'), g.engine.scene.add(GRP), GRP);
  /* ---------- people ---------- */
  const LP = new Set(),
    CH = new Set();
  const pedCap = () => (lean() ? 7 : 18);
  const canPed = (n = 1) => LP.size + CH.size + Lf.pend + n <= pedCap();
  Lf.pedCount = () => LP.size + CH.size;
  const fem = e => e && e.c && e.c.g === 'f';
  function mkPed(o) {
    if (!canPed() || !g.peds.civM) {
      return Promise.resolve(null);
    }
    Lf.pend++;
    const names = o.names || (o.male ? g.peds.civM : o.fem ? g.peds.civF : rnd() < 0.5 ? g.peds.civM : g.peds.civF);
    // customers: somebody who walks by anyway, else a new person where nobody looks (they appeared out of nothing in front of the counter)
    const by = o.join ? passer(o.x, o.z, 26) : null;
    if (o.join && !by && seen(o.x, 1, o.z, 90)) {
      Lf.pend--;
      return Promise.resolve(null);
    }
    let P0;
    try {
      P0 = (by ? f => (f(by), Promise.resolve(by)) : f => g.peds.spawnPed(names, f))(e => {
        if (!by) {
          const y = o.y ?? gy(o.x, o.z, 2.5);
          e.pos.set(o.x, y, o.z);
          e.y = y;
          e.heading = o.h || 0;
        }
        e.role = o.role || 'civ';
        e.hwL = o.tag || 1;
        if (o.ev) {
          e.hwEv = 1;
        }
        e.want = o.want || 1.25;
        e.ring = null;
        e.line = null;
        if (o.brain) {
          e.brain = dt => {
            try {
              o.brain(e, dt);
            } catch (x) {
              err(x);
              e.brain = null;
            }
          };
        }
        e.onRemove = () => {
          LP.delete(e);
          g.weapons.dropGun(e);
          if (o.onRemove) {
            o.onRemove(e);
          }
        };
        if (o.hp) {
          e.health = o.hp;
        }
        if (o.init) {
          o.init(e);
        }
      });
    } catch (x) {
      Lf.pend--;
      err(x);
      return Promise.resolve(null);
    }
    return P0.then(
      e => {
        Lf.pend--;
        if (!e) {
          return null;
        }
        LP.add(e);
        if (o.ev && o.ev.dead) {
          dropPed(e);
          return null;
        }
        return e;
      },
      x => {
        Lf.pend--;
        err(x);
        return null;
      },
    );
  }
  // the nearest passer-by who has nothing else to do
  function passer(x, z, r) {
    const W = HWX.crowd && HWX.crowd.swap;
    let best = null;
    for (const p of W ? g.peds.list : []) {
      const d = hyp(p.pos.x - x, p.pos.z - z);
      if (d < r && p.state === 'walk' && !p.hw && !p.onRoad && !p.hwEv && W.plain(p) && !g.peds.list.some(q => W.follows(q) === p)) {
        r = d;
        best = p;
      }
    }
    return best;
  }
  function dropPed(e, rel) {
    if (!e) {
      return;
    }
    LP.delete(e);
    e.onRemove = null;
    e.onDeath = null;
    e.onHurt = null;
    e.brain = null;
    try {
      g.weapons.dropGun(e);
    } catch (x) {}
    if (g.peds.list.indexOf(e) < 0) {
      return;
    }
    if (!e.alive) {
      return;
    } /* the fallen stay for the ped manager to tidy away out of sight */
    if (rel && e.state !== 'down' && (!lean() || seen(e.pos.x, 1, e.pos.z, 70))) {
      e.role = 'civ';
      e.hw = null;
      e.hwL = 0;
      e.hwEv = 0;
      e.c.stopGesture(0.4);
      if (e.state !== 'flee') {
        e.state = 'walk';
        e.speed = 0;
      }
      e.onRoad = false;
      e.crossY = undefined;
      g.peds.assignNearestRing(e);
      return;
    }
    g.peds.removePed(e);
  }
  async function mkChar(name) {
    if (!canPed()) {
      return null;
    }
    Lf.pend++;
    try {
      const c = await g.lib.spawn(name || pick(g.peds.civM));
      CH.add(c);
      return c;
    } catch (x) {
      err(x);
      return null;
    } finally {
      Lf.pend--;
    }
  }
  function dropChar(c) {
    if (!c) {
      return;
    }
    CH.delete(c);
    try {
      c.root.removeFromParent();
      c.dispose2();
    } catch (x) {
      err(x);
    }
  }
  function gest(e, k) {
    const c = e.c || e,
      f = c.g === 'f',
      G = {
        cheer: 'm_cheer_02',
        dance: 'm_dancing_sexy',
        angry: f ? 'f_idle_angry_02' : 'm_gestic_talk_angry_01',
        talk: f ? 'f_gestic_talk_neutral_04' : pick(['m_gestic_talk_neutral_04', 'm_gestic_talk_neutral_05']),
        excite: f ? 'f_gestic_talk_neutral_04' : 'm_gestic_talk_excited_02',
        phone: f ? 'f_cell_phone_talk_01' : 'm_cell_phone_talk_02',
        wait: f ? 'f_idle_waiting_02' : 'm_waiting_walk',
        sit: f ? 'f_sit_down_chair_01' : 'm_sit_down_chair_01',
      };
    try {
      c.playGesture(G[k] || k, k !== 'sit', 0.4, k === 'sit');
    } catch (x) {}
  }
  /* stand on a spot facing a point; returns distance left */
  function standAt(e, dt, x, z, fx, fz, sp) {
    const d = hyp(x - e.pos.x, z - e.pos.z);
    if (d > 0.35) {
      e.steer(dt, x, z, sp || e.want || 1.25, 7);
      return d;
    }
    e.speed = damp(e.speed, 0, 8, dt);
    if (fx !== undefined) {
      e.heading = angDamp(e.heading, Math.atan2(fx - e.pos.x, fz - e.pos.z), 5, dt);
    }
    return d;
  }
  /* ---------- cars ---------- */
  const LC = new Set();
  function mkCar(type, x, z, yaw, paint) {
    const v = g.vehicles.spawn(
      type,
      x,
      gy(x, z, 3) + 0.06,
      z,
      yaw,
      paint
        ? {
            paint,
          }
        : {},
    );
    v.hwL = 1;
    v.mission = true;
    v.throttle = 0;
    v.brake = 0;
    v.steer = 0;
    LC.add(v);
    return v;
  }
  function dropCar(v) {
    if (!v) {
      return;
    }
    LC.delete(v);
    if (g.traffic.hwHz) {
      g.traffic.hwHz.delete(v);
    }
    if (v.stowed || g.vehicles.list.indexOf(v) < 0) {
      return;
    }
    const p = P();
    if (p.vehicle === v || p.lastCar === v) {
      v.hwL = 0;
      v.siren = false;
      v.mission = false;
      return;
    }
    try {
      g.vehicles.remove(v);
    } catch (x) {
      err(x);
    }
  }
  const carOk = v => v && !v.stowed && g.vehicles.list.indexOf(v) >= 0;
  function seatIn(v, c, side = 1) {
    try {
      c.sit();
      v.group.add(c.root);
      c.root.position.set(0, 0, 0);
      c.root.rotation.set(0, 0, 0);
      c.heading = 0;
      c.root.updateMatrixWorld(true);
      c.mixer.update(0);
      c.model.updateMatrixWorld(true);
      const i = c.root.worldToLocal(c.bones.pelvis.getWorldPosition(new THREE.Vector3()));
      c.root.position.set(
        (v.model.seatX ?? 0.38) * side - i.x,
        (v.model.seatY ?? Math.min((v.T.belt || 0.8) - 0.22, (v.T.H || 9) - 1)) - i.y,
        (v.model.seatZ ?? 0) - i.z,
      );
      c.hwSeat = {
        v,
        side,
      };
    } catch (x) {
      err(x);
    }
  }
  function charTick(c, dt) {
    if (!c || !c.root.parent) {
      return;
    }
    const s = c.hwSeat;
    if (s) {
      c.drive = s.side > 0 && carOk(s.v) ? s.v.gripPoints() : null;
    }
    try {
      c.update(dt);
    } catch (x) {
      err(x);
    }
  }
  function charLod(c, dt, d, k = 1) {
    if (!c) {
      return;
    }
    c._a = (c._a || 0) + dt;
    c._k = (c._k || 0) + 1;
    const ev = (d < 30 ? 2 : d < 80 ? 5 : d < 160 ? 12 : 30) * k;
    if (c._k >= ev) {
      charTick(c, Math.min(c._a, 0.5));
      c._a = 0;
      c._k = 0;
    }
  }
  function nearLane(x, z, maxD = 8, f) {
    let best = null,
      bd = maxD;
    for (const l of g.traffic.lanes) {
      if (f && !f(l)) {
        continue;
      }
      const t = clamp((x - l.ax) * l.ux + (z - l.az) * l.uz, 0, l.len),
        px = l.ax + l.ux * t,
        pz = l.az + l.uz * t,
        d = hyp(px - x, pz - z);
      if (d < bd) {
        bd = d;
        best = {
          l,
          t,
          x: px,
          z: pz,
          d,
        };
      }
    }
    return best;
  }
  const carFree = (x, z, r = 7, skip) =>
    !g.vehicles.list.some(v => v !== skip && !v.stowed && hyp(v.group.position.x - x, v.group.position.z - z) < r);
  function lanePts(route, inner) {
    const pts = [];
    for (let i = 0; i + 1 < route.length; i++) {
      const a = route[i],
        b = route[i + 1],
        ls = (a.outs || []).filter(l => l.to === b);
      if (!ls.length) {
        pts.push([b.x, b.z]);
        continue;
      }
      ls.sort((p, q) => (inner ? p.k - q.k : q.k - p.k));
      const l = ls[0];
      pts.push(
        [l.ax + l.ux * Math.min(6, l.len * 0.2), l.az + l.uz * Math.min(6, l.len * 0.2)],
        [l.bx - l.ux * Math.min(5, l.len * 0.15), l.bz - l.uz * Math.min(5, l.len * 0.15)],
      );
    }
    return pts;
  }
  /* route from a car to a far node roughly along a heading */
  function farRoute(v, minD, maxD, dir) {
    const o = v.group.position,
      f = dir || v.forward(),
      T0 = g.traffic,
      cands = [];
    for (const n of T0.nodes) {
      const dx = n.x - o.x,
        dz = n.z - o.z,
        d = hyp(dx, dz);
      if (d < minD || d > maxD) {
        continue;
      }
      const s = (dx * f.x + dz * f.z) / d;
      if (s > 0.35) {
        cands.push({
          n,
          s: s + rnd() * 0.4,
        });
      }
    }
    if (!cands.length) {
      return null;
    }
    cands.sort((a, b) => b.s - a.s);
    const tgt = cands[0].n,
      st = T0.nearestNode(o.clone().addScaledVector(f, 22));
    const r = T0.route(st, tgt);
    return r && r.length > 1
      ? {
          route: r,
          tgt,
        }
      : null;
  }
  /* simple driver (adapted from the police one): follow points, slow for corners, dodge, reverse when stuck */
  function drive(v, A, dt, vmax) {
    const o = v.group.position;
    try {
      if (v.body.isSleeping()) {
        v.body.wakeUp();
      }
    } catch (x) {}
    let w = A.pts[A.i];
    const f = v.forward();
    while (w && A.i < A.pts.length - 1) {
      const dx = w[0] - o.x,
        dz = w[1] - o.z,
        d = hyp(dx, dz);
      if (d < 7 || (d < 45 && dx * f.x + dz * f.z < 0)) {
        A.i++;
        w = A.pts[A.i];
      } else {
        break;
      }
    }
    if (!w || (A.i >= A.pts.length - 1 && hyp(w[0] - o.x, w[1] - o.z) < (A.arr || 6))) {
      v.throttle = 0;
      v.brake = 1;
      v.steer = 0;
      return true;
    }
    const yaw = v.yaw(),
      u = w[0] - o.x,
      q = w[1] - o.z,
      fx = u * Math.cos(yaw) - q * Math.sin(yaw),
      fz = u * Math.sin(yaw) + q * Math.cos(yaw),
      m = Math.atan2(fx, fz),
      h = v.speed,
      dw = hyp(u, q);
    let sp = vmax * (1 - Math.min(Math.abs(m), 1.3) / 1.7) + 4;
    const n2 = A.pts[A.i + 1];
    if (n2) {
      const ax = w[0] - o.x,
        az = w[1] - o.z,
        bx = n2[0] - w[0],
        bz = n2[1] - w[1],
        la = hyp(ax, az) || 1,
        lb = hyp(bx, bz) || 1,
        an = Math.acos(clamp((ax * bx + az * bz) / (la * lb), -1, 1));
      if (an > 0.35) {
        const e = an > 1.2 ? 9 : 14;
        sp = Math.min(sp, Math.sqrt(e * e + 12 * Math.max(0, dw - 7)));
      }
    }
    A.avT = (A.avT || 0) - dt;
    if (A.avT <= 0) {
      A.avT = 0.12;
      A.av = 0;
      A.blk = 0;
      const L0 = 5 + Math.abs(h) * 1.1,
        y = o.y + 0.7,
        cm = GROUPS.STATIC | GROUPS.CAR,
        b = v.body,
        ray = (ex, ez, k) => {
          const r = g.physics.ray(o.x + ex * 2.6, y, o.z + ez * 2.6, ex, 0, ez, L0, cm, null, b);
          if (k) {
            A.bc = !!(r && r.collider && g.vehicles.byCollider.get(r.collider.handle));
          }
          return r ? r.toi : L0;
        },
        cs = Math.cos(0.35),
        sn = Math.sin(0.35),
        p0 = ray(f.x, f.z, 1),
        pl = ray(f.x * cs - f.z * sn, f.x * sn + f.z * cs),
        pr = ray(f.x * cs + f.z * sn, -f.x * sn + f.z * cs);
      if (p0 < L0) {
        A.blk = p0;
        A.av = pl > pr ? -1 : 1;
      } else {
        if (Math.min(pl, pr) < L0 * 0.5) {
          A.av = pl > pr ? -0.5 : 0.5;
        }
      }
    }
    if (A.blk > 0) {
      sp = Math.min(sp, Math.max(A.aggr && A.bc ? 9 : 3, (A.blk - 3) * 1.1));
    }
    /* never mow down the player on foot (the getaway driver is the one exception) */
    if (!A.flee) {
      const pl = g.player;
      if (pl.state === 'foot' || pl.state === 'down') {
        const px = pl.renderPos.x - o.x,
          pz = pl.renderPos.z - o.z,
          fw = px * f.x + pz * f.z,
          lat = Math.abs(px * f.z - pz * f.x);
        if (fw > 0 && fw < 6 + Math.abs(h) * 1.9 && lat < 2.6) {
          sp = Math.min(sp, Math.max(0, (fw - 4.5) * 0.8));
          if (sp < 1) {
            A.revT = 0;
          }
        }
      }
    }
    if (A.cap) {
      sp = Math.min(sp, A.cap);
    }
    if (A.revT > 0) {
      A.revT -= dt;
      v.throttle = -1;
      v.steer = -Math.sign(m);
      v.brake = 0;
    } else {
      v.steer = clamp(m * 2.2 + (A.av || 0) * (A.aggr && A.blk > 0 ? 1.6 : 0.7), -1, 1);
      v.throttle = clamp((sp - h) * 0.35, -1, 1);
      v.brake = 0;
      v.handbrake = Math.abs(m) > 1.2 && h > 12;
      if (Math.abs(h) < 1 && v.throttle > 0.4) {
        A.stT = (A.stT || 0) + dt;
        if (A.stT > 2) {
          A.revT = 1.2;
          A.stT = 0;
          A.stucks = (A.stucks || 0) + 1;
        }
      } else {
        A.stT = 0;
      }
    }
    return false;
  }
  function park(v) {
    v.throttle = 0;
    v.brake = 1;
    v.steer = 0;
    v.handbrake = true;
  }
  /* ---------- places ---------- */
  const camDir = () => g.engine.camera.getWorldDirection(new THREE.Vector3());
  function seen(x, y, z, R = 170) {
    const c = g.engine.camera.position,
      d = camDir(),
      dx = x - c.x,
      dy = y - c.y,
      dz = z - c.z,
      l = hyp(dx, dy, dz);
    return l < R && (dx * d.x + dy * d.y + dz * d.z) / l > 0.45;
  }
  function clearAt(x, z, y, r = 0.55) {
    const W = g.physics;
    for (const [a, b] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ]) {
      if (W.ray(x - a * 0.05, y + 1, z - b * 0.05, a, 0, b, r, GROUPS.STATIC)) {
        return false;
      }
    }
    return true;
  }
  /* a sidewalk point on a block edge, between minD and maxD from the player, preferring what is ahead */
  function walkSpot(minD, maxD, o = {}) {
    const p = ppos(),
      d = camDir(),
      bs = g.city.blocks;
    let best = null,
      bsc = -1e9;
    for (const b of bs) {
      const dx = Math.max(b.x0 - p.x, 0, p.x - b.x1),
        dz = Math.max(b.z0 - p.z, 0, p.z - b.z1);
      if (hyp(dx, dz) > maxD) {
        continue;
      }
      if (o.noPark && b.district === 'park') {
        continue;
      }
      for (let k = 0; k < 5; k++) {
        const off = 1.9 + rnd() * 0.7,
          ed = Math.floor(rnd() * 4),
          t = rnd();
        let x, zz;
        if (ed === 0) {
          x = lerp(b.x0 + off, b.x1 - off, t);
          zz = b.z0 + off;
        } else {
          if (ed === 1) {
            x = b.x1 - off;
            zz = lerp(b.z0 + off, b.z1 - off, t);
          } else {
            if (ed === 2) {
              x = lerp(b.x0 + off, b.x1 - off, t);
              zz = b.z1 - off;
            } else {
              x = b.x0 + off;
              zz = lerp(b.z0 + off, b.z1 - off, t);
            }
          }
        }
        const ex = x - p.x,
          ez = zz - p.z,
          l = hyp(ex, ez);
        if (l < minD || l > maxD) {
          continue;
        }
        const ah = (ex * d.x + ez * d.z) / l,
          sc = ah * 2 - Math.abs(l - (minD + maxD) / 2) / maxD + rnd() * 0.3;
        if (sc <= bsc) {
          continue;
        }
        const y = gy(x, zz, 3);
        if (y < -0.2 || y > 0.7 || !clearAt(x, zz, y, o.r || 0.6)) {
          continue;
        }
        bsc = sc;
        best = {
          x,
          z: zz,
          y,
          b,
          ed,
          nx: ed === 0 ? 0 : ed === 1 ? 1 : ed === 2 ? 0 : -1,
          nz: ed === 0 ? -1 : ed === 1 ? 0 : ed === 2 ? 1 : 0,
        };
      }
    }
    return best;
  }
  function promSpot(zc, span = 50) {
    const pr = g.city.promenade;
    if (!pr) {
      return null;
    }
    for (let k = 0; k < 12; k++) {
      const x = lerp(pr.x0 + 3, pr.x1 - 4, rnd()),
        zz = clamp(zc + (rnd() * 2 - 1) * span, MAP.z0 + 40, MAP.z1 - 40),
        y = gy(x, zz, 3);
      if (y > -0.2 && y < 1.2 && clearAt(x, zz, y, 0.9)) {
        return {
          x,
          z: zz,
          y,
          prom: 1,
        };
      }
    }
    return null;
  }
  /* ---------- street events: one at a time, around the player; each can be joined or ignored ---------- */
  let EVN = 0;
  const EVS = (Lf.EVS = {});
  function newEv(kind, title, x, z, o = {}) {
    const E = {
      kind,
      title,
      x,
      z,
      id: ++EVN,
      t: 0,
      st: 'init',
      peds: [],
      cars: [],
      chars: [],
      objs: [],
      dead: 0,
      rel: true,
      blip: {
        x,
        z,
        col: o.col || '#ff8a3d',
        ic: o.ic || '!',
      },
      max: o.max || 110,
      far: o.far || 170,
    };
    BL.add(E.blip);
    Lf.ev = E;
    return E;
  }
  function endEv(E, msg, why) {
    if (!E || E.dead) {
      return;
    }
    E.dead = 1;
    BL.delete(E.blip);
    try {
      if (EVS[E.kind].clean) {
        EVS[E.kind].clean(E);
      }
    } catch (x) {
      err(x);
    }
    for (const e of E.peds) {
      dropPed(e, E.rel);
    }
    for (const c of E.chars) {
      dropChar(c);
    }
    for (const v of E.cars) {
      dropCar(v);
    }
    for (const o of E.objs) {
      kill(o);
    }
    E.peds = [];
    E.chars = [];
    E.cars = [];
    E.objs = [];
    if (E.beat) {
      E.beat.stop();
      E.beat = null;
    }
    if (Lf.ev === E) {
      Lf.ev = null;
    }
    if (msg) {
      g.hud.notify(msg);
    }
    DIR.next = T + gap();
    Lf.cnt[E.kind] = (Lf.cnt[E.kind] || 0) + 1;
    Lf.last = {
      kind: E.kind,
      why: why || msg || ``,
      t: +E.t.toFixed(1),
    };
  }
  const addPed = (E, p) => {
    if (p && !E.dead) {
      E.peds.push(p);
    }
    return p;
  };
  const say = (h, t = 5) => {
    try {
      g.hud.subtitle(h, t);
    } catch (x) {}
  };
  const ping = () => {
    try {
      g.audio.play('menu', {
        vol: 0.45,
      });
    } catch (x) {}
  };
  const near = (o, r) => o && hyp(o.x - ppos().x, o.z - ppos().z) < r;
  const dist = o => (o ? hyp(o.x - ppos().x, o.z - ppos().z) : 1e9);
  const onFoot = () => P().state === 'foot',
    inCar = () => P().state === 'car' && P().vehicle;
  const ok = e => e && e.alive && e.state !== 'down' && g.peds.list.indexOf(e) >= 0;
  /* a glowing pickup (wallet, bag) */
  function pickup(x, z, kind) {
    const k = new MK();
    k.at(0, 0, 0);
    if (kind === 'bag') {
      k.box(-0.32, 0.0, -0.18, 0.32, 0.34, 0.18, 0x1d232b);
      k.box(-0.34, 0.3, -0.04, 0.34, 0.36, 0.04, 0x2b333d);
      k.box(-0.1, 0.34, -0.03, 0.1, 0.42, 0.03, 0x0d0f12);
    } else {
      k.box(-0.12, 0, -0.07, 0.12, 0.18, 0.07, 0xc0443a);
      k.box(-0.07, 0.18, -0.02, 0.07, 0.24, 0.02, 0x7a2a24);
    }
    const m = k.mesh(false);
    m.position.set(x, gy(x, z, 2) + 0.05, z);
    scene().add(m);
    const b = beam(m.position.x, m.position.y, m.position.z, 0xffd84a);
    return {
      m,
      b,
      x,
      z,
      kind,
    };
  }
  function dropPick(E, pk) {
    if (!pk) {
      return;
    }
    kill(pk.m);
    if (pk.b) {
      pk.b.removeFromParent();
    }
  }
  function pickTick(pk, dt) {
    if (!pk) {
      return false;
    }
    pk.m.rotation.y += dt * 1.6;
    pk.m.position.y += Math.sin(T * 3) * 0.002;
    const r = inCar() ? 3.2 : 2.1;
    return dist(pk) < r;
  }
  /* ===== 1. mugging: stop it (and return the purse or keep it), or rob the victim yourself ===== */
  EVS.mug = {
    w: c => (c.car ? 0.5 : 1.1) * (c.night ? 1.2 : 1) * (heatLv() >= 2 ? 1.3 : 1),
    start(E) {},
    async begin() {
      const s = walkSpot(onFoot() ? 32 : 70, onFoot() ? 72 : 120, {
        noPark: 1,
      });
      if (!s) {
        return null;
      }
      const E = newEv('mug', 'Mugging in progress', s.x, s.z, {
        ic: '!',
        col: '#ff5a3a',
        far: 150,
      });
      E.s = s;
      const ax = -s.nz,
        az = s.nx,
        mx = s.x + ax * 1.15,
        mz = s.z + az * 1.15;
      E.stT = 0;
      const vic = addPed(
        E,
        await mkPed({
          x: s.x,
          z: s.z,
          h: Math.atan2(mx - s.x, mz - s.z),
          fem: rnd() < 0.6,
          role: 'hwl',
          ev: E,
          brain: (e, dt) => vicBrain(E, e, dt),
          init: e => {
            e.onHurt = t => {
              if (t === P()) {
                E.hurtVic = 1;
              }
            };
            e.onDeath = t => {
              if (t === P()) {
                E.hurtVic = 1;
                g.police.crime('killped', e.pos, e);
              }
            };
          },
        }),
      );
      const mug = addPed(
        E,
        await mkPed({
          x: mx,
          z: mz,
          h: Math.atan2(s.x - mx, s.z - mz),
          male: 1,
          role: 'hwl',
          hp: 55,
          ev: E,
          brain: (e, dt) => mugBrain(E, e, dt),
          init: e => {
            e.onHurt = t => {
              if (E.st === 'rob') {
                E.st = 'run';
                E.stT = 0;
              }
            };
          },
        }),
      );
      if (!vic || !mug || E.dead) {
        endEv(E, null, 'spawn');
        return null;
      }
      E.vic = vic;
      E.mug = mug;
      E.st = 'rob';
      gest(vic, 'angry');
      gest(mug, 'angry');
      ping();
      say("<b>Mugging</b> on the sidewalk ahead. Stop the mugger, or help yourself to the victim's cash.", 6);
      return E;
    },
    tick(E, dt) {
      const s = E.s,
        v = E.vic,
        m = E.mug;
      E.stT += dt;
      if (E.hurtVic && !E.joined) {
        E.joined = 1;
        award(0, 0, 6, 'Hurt the victim');
        if (ok(v)) {
          v.role = 'civ';
          v.flee(ppos(), 12);
        }
        return endEv(E, 'The victim ran off screaming.', 'hurt');
      }
      if (E.st === 'rob') {
        E.blip.x = s.x;
        E.blip.z = s.z;
        const d = dist(s);
        if (d < (inCar() ? 20 : 13) || E.stT > 34) {
          E.st = 'run';
          E.stT = 0;
          say('"<b>Stop him!</b> He\'s got my purse!"', 4);
          try {
            g.audio.play(fem(v) ? 'scream_f' : 'scream_m', {
              pos: v.pos,
              vol: 0.6,
            });
          } catch (x) {}
        }
      }
      if ((E.st === 'rob' || E.st === 'run') && !E.joined) {
        if (onFoot() && ok(v) && hyp(v.pos.x - P().renderPos.x, v.pos.z - P().renderPos.z) < 2.6) {
          offer(1, 'Rob them too', () => {
            E.joined = 1;
            award(150, 0, 7, 'Robbed a mugging victim');
            g.police.crime('robbery', v.pos, v);
            v.role = 'civ';
            v.flee(P().renderPos, 12);
            dropPed(v, true);
            E.peds = E.peds.filter(p => p !== v);
            E.vic = null;
            E.st = 'gone';
            E.stT = 0;
            say('The mugger laughs and runs off.', 3);
          });
        }
      }
      if (m && (!m.alive || m.state === 'down') && (E.st === 'run' || E.st === 'rob')) {
        E.st = 'drop';
        E.max = E.t + 110; // time to pick it up and bring it back, however long it took until here
        E.pk = pickup(m.pos.x + 0.6, m.pos.z + 0.3, 'wallet');
        E.blip.ic = '$';
        say('He dropped the purse. <b>Grab it.</b>', 4);
      }
      if (E.st === 'run') {
        if (m) {
          E.blip.x = m.pos.x;
          E.blip.z = m.pos.z;
        }
        if (m && (hyp(m.pos.x - ppos().x, m.pos.z - ppos().z) > 75 || E.stT > 45)) {
          return endEv(E, 'The mugger got away.', 'escaped');
        }
      }
      if (E.st === 'drop') {
        E.blip.x = E.pk.x;
        E.blip.z = E.pk.z;
        if (pickTick(E.pk, dt)) {
          dropPick(E, E.pk);
          E.pk = null;
          g.audio.play('pickup', {});
          E.st = 'carry';
          E.stT = 0;
          if (ok(v)) {
            say(`Got the purse. Give it back to ${fem(v) ? 'her' : 'him'} (<b>marker</b>) for a reward, or walk off and keep it.`, 6);
          } else {
            award(320, 0, 4, 'Kept a purse');
            return endEv(E, null, 'kept');
          }
        }
      }
      if (E.st === 'carry') {
        if (!ok(v)) {
          award(320, 0, 4, 'Kept a purse');
          return endEv(E, null, 'kept');
        }
        E.blip.x = v.pos.x;
        E.blip.z = v.pos.z;
        const d = hyp(v.pos.x - ppos().x, v.pos.z - ppos().z);
        if (d < 3.2) {
          bump('mugStop');
          award(220, 5, 0, 'Purse returned');
          say('"Thank you! You\'re a lifesaver."', 3);
          E.st = 'thank';
          E.stT = 0;
          gest(v, 'excite');
        } else if (d > 45 || E.stT > 45) {
          award(320, 0, 6, 'Kept the purse');
          return endEv(E, null, 'kept');
        }
      }
      if (E.st === 'thank' && E.stT > 3.5) {
        return endEv(E, null, 'returned');
      }
      if (E.st === 'gone' && E.stT > 6) {
        return endEv(E, null, 'joined');
      }
    },
    clean(E) {
      dropPick(E, E.pk);
    },
  };
  function vicBrain(E, e, dt) {
    const m = E.mug;
    if (e.state === 'flee') {
      dropPed(e, true);
      E.peds = E.peds.filter(p => p !== e);
      E.vic = null;
      return;
    }
    if (E.st === 'rob' && m) {
      standAt(e, dt, e.pos.x, e.pos.z, m.pos.x, m.pos.z);
    } else if (E.st === 'thank') {
      standAt(e, dt, e.pos.x, e.pos.z, ppos().x, ppos().z);
    } else if (E.st === 'carry') {
      const p = ppos();
      if (hyp(p.x - e.pos.x, p.z - e.pos.z) > 5) {
        standAt(e, dt, e.pos.x, e.pos.z, p.x, p.z);
      } else {
        standAt(e, dt, e.pos.x, e.pos.z, p.x, p.z);
      }
    } else {
      if (!E.cry) {
        E.cry = 1;
        gest(e, 'excite');
      }
      if (m) {
        standAt(e, dt, e.pos.x, e.pos.z, m.pos.x, m.pos.z);
      }
    }
  }
  function mugBrain(E, e, dt) {
    const c = e.c,
      v = E.vic;
    if (E.st === 'rob' && v) {
      standAt(e, dt, e.pos.x, e.pos.z, v.pos.x, v.pos.z);
      c.aimW = damp(c.aimW || 0, 1, 6, dt);
      c.aim = (c.aim || new THREE.Vector3()).set(v.pos.x, v.pos.y + 1.25, v.pos.z);
      g.weapons.placeGun(e, c, c.aim, true);
      return;
    }
    c.aimW = damp(c.aimW || 0, 0, 6, dt);
    c.aim = null;
    g.weapons.placeGun(e, c, null, true);
    if (E.st !== 'run' && E.st !== 'gone') {
      e.speed = damp(e.speed, 0, 6, dt);
      return;
    }
    if (!e.gs) {
      e.gs = 1;
      c.stopGesture(0.2);
    }
    const b = E.s.b;
    if (!e.ring) {
      e.ring = {
        b,
        o: 2,
        ci: 0,
        dir: 1,
      };
      let bi = -1,
        bs = -1e9;
      const p = ppos();
      for (let i = 0; i < 4; i++) {
        const k = e.ringCorner(i),
          s = hyp(k.x - p.x, k.z - p.z) - hyp(k.x - e.pos.x, k.z - e.pos.z) * 0.6;
        if (s > bs) {
          bs = s;
          bi = i;
        }
      }
      e.ring.ci = bi;
      e.ring.dir = rnd() < 0.5 ? 1 : -1;
    }
    const k = e.ringCorner(e.ring.ci);
    if (e.steer(dt, k.x, k.z, 5.1, 10) < 0.7) {
      const p = ppos(),
        a = e.ringCorner((e.ring.ci + 1) % 4),
        bb = e.ringCorner((e.ring.ci + 3) % 4);
      e.ring.ci = hyp(a.x - p.x, a.z - p.z) > hyp(bb.x - p.x, bb.z - p.z) ? (e.ring.ci + 1) % 4 : (e.ring.ci + 3) % 4;
    }
    g.peds.dodge(e, dt);
  }
  /* ===== 2. getaway car chased by a patrol car ===== */
  EVS.getaway = {
    w: c => (c.car ? 1.1 : 0.7),
    async begin() {
      const p = ppos(),
        T0 = g.traffic,
        d = camDir(),
        C = [];
      for (const n of T0.nodes) {
        const dx = n.x - p.x,
          dz = n.z - p.z,
          l = hyp(dx, dz);
        if (l < 100 || l > 230 || !n.outs.length) {
          continue;
        }
        C.push({
          n,
          sc: (-(dx * d.x + dz * d.z) / l) * 0.3 + rnd(),
        });
      }
      C.sort((a, b) => b.sc - a.sc);
      let N0 = null,
        r = null,
        l0 = null,
        ax,
        az,
        bx,
        bz;
      for (const c of C.slice(0, 14)) {
        const n = c.n,
          mir = new THREE.Vector3(p.x + (p.x - n.x) * 1.6, 0, p.z + (p.z - n.z) * 1.6),
          N1 = T0.nearestNode(mir);
        if (!N1 || N1 === n) {
          continue;
        }
        const rr = T0.route(n, N1);
        if (!rr || rr.length < 3) {
          continue;
        }
        const ll = n.outs.filter(l => l.to === rr[1] && l.len > 45).sort((a, b) => a.k - b.k)[0];
        if (!ll) {
          continue;
        }
        const tA = 32,
          tB = 8;
        ax = ll.ax + ll.ux * tA;
        az = ll.az + ll.uz * tA;
        bx = ll.ax + ll.ux * tB;
        bz = ll.az + ll.uz * tB;
        if (!carFree(ax, az, 9) || !carFree(bx, bz, 9)) {
          continue;
        }
        N0 = n;
        r = rr;
        l0 = ll;
        break;
      }
      if (!N0) {
        return null;
      }
      const E = newEv('getaway', 'Police chase', ax, az, {
        ic: '!',
        col: '#3c6ee0',
        max: 110,
        far: 300,
      });
      const gv = mkCar(pick(['muscle', 'coupe', 'sedan']), ax, az, l0.yaw, pick(['#1b1d22', '#5a1820', '#e8e4da', '#2c3a4a'])),
        cv = mkCar('police', bx, bz, l0.yaw);
      if (cv) {
        cv.hwEv = 1;
      }
      E.cars.push(gv, cv);
      cv.police = true;
      cv.siren = true;
      gv.health = 900;
      E.gv = gv;
      E.cv = cv;
      E.A = {
        pts: lanePts(r, true),
        i: 0,
        aggr: 1,
        flee: 1,
      };
      E.C = {
        pts: [],
        i: 0,
        rt: 0,
        aggr: 1,
      };
      E.stT = 0;
      E.st = 'run';
      const dc = await mkChar(pick(g.peds.civM));
      if (E.dead) {
        dropChar(dc);
        return null;
      }
      if (dc) {
        seatIn(gv, dc);
        E.chars.push(dc);
        E.dc = dc;
      }
      const cc = await mkChar('Police_Male_03').catch(() => null);
      if (E.dead) {
        dropChar(cc);
        return null;
      }
      if (cc) {
        seatIn(cv, cc);
        E.chars.push(cc);
        E.cc = cc;
      }
      ping();
      say('<b>Police chase</b> heading your way. Wreck the getaway car to stop it, or stay out of it.', 6);
      return E;
    },
    tick(E, dt) {
      const gv = E.gv,
        cv = E.cv;
      E.stT += dt;
      if (!carOk(gv)) {
        return endEv(E, null, 'gone');
      }
      const gp = gv.group.position;
      if (E.st === 'run') {
        E.blip.x = gp.x;
        E.blip.z = gp.z;
        if (drive(gv, E.A, dt, 25)) {
          const f = farRoute(gv, 250, 600);
          if (f) {
            E.A = {
              pts: lanePts(f.route, true),
              i: 0,
              aggr: 1,
              flee: 1,
            };
          } else {
            0;
          }
        }
        if (carOk(cv)) {
          chase(cv, E.C, gv, dt);
        }
        const stuck = E.stT > 6 && Math.abs(gv.speed) < 1.2;
        E.slow = stuck ? (E.slow || 0) + dt : 0;
        if (gv.health < 380 || gv.dead || E.slow > 4.5 || P().vehicle === gv) {
          E.st = 'halt';
          E.stT = 0;
          park(gv);
        }
        if (dist(gp) > 280 || E.stT > 100) {
          return endEv(E, 'The getaway car slipped away.', 'escaped');
        }
        return;
      }
      if (E.st === 'halt') {
        park(gv);
        E.blip.x = gp.x;
        E.blip.z = gp.z;
        if (carOk(cv)) {
          chase(cv, E.C, gv, dt, 10);
        }
        if (!(Math.abs(gv.speed) < 1.5 || E.stT > 4 || P().vehicle === gv)) {
          return;
        }
        {
          E.st = 'stopped';
          E.max = E.t + 100;
          E.stT = 0;
          E.near = dist(gp) < 90;
          if (E.dc) {
            dropChar(E.dc);
            E.chars = E.chars.filter(c => c !== E.dc);
            E.dc = null;
          }
          if (P().vehicle !== gv) {
            const dp = gv.doorWorld(1);
            mkPed({
              x: dp.x,
              z: dp.z,
              h: gv.yaw() + PI / 2,
              male: 1,
              role: 'hwl',
              hp: 45,
              ev: E,
              brain: (e, dt) => runAway(e, dt, cv && carOk(cv) ? cv.group.position : gp, 4.8),
            }).then(e => {
              if (!e) {
                return;
              }
              addPed(E, e);
              E.sus = e;
              e.onDeath = t => {
                if (t === P() && E.near) {
                  award(120, 2, 1, 'Took down the driver');
                }
              };
              e.onHurt = t => {
                if (t === P() && E.near && !E.hitS) {
                  E.hitS = 1;
                }
              };
            });
          }
          if (E.near) {
            const lp = gv.group.localToWorld(new THREE.Vector3(-(gv.T.W / 2 + 1.7), 0, 0));
            E.pk = pickup(lp.x, lp.z, 'bag');
            E.blip.ic = '$';
            say('The getaway is done for. The <b>cash bag</b> spilled out: hand it to the officer, or keep it.', 6);
          } else {
            return endEv(E, null, 'stopped far');
          }
        }
        return;
      }
      if (carOk(cv)) {
        const cp = cv.group.position;
        if (hyp(cp.x - gp.x, cp.z - gp.z) > 9 && E.st !== 'done') {
          chase(cv, E.C, gv, dt, 12);
        } else {
          park(cv);
        }
      }
      if (E.st === 'stopped') {
        E.blip.x = E.pk.x;
        E.blip.z = E.pk.z;
        if (pickTick(E.pk, dt)) {
          dropPick(E, E.pk);
          E.pk = null;
          g.audio.play('pickup', {});
          E.st = 'bag';
          E.stT = 0;
          say('Bag in hand. Walk it to the <b>patrol car</b> for a reward, or run with it.', 6);
        } else if (E.stT > 40 || dist(gp) > 150) {
          return endEv(E, null, 'left bag');
        }
      }
      if (E.st === 'bag') {
        const cp = carOk(cv) ? cv.group.position : null;
        if (cp) {
          E.blip.x = cp.x;
          E.blip.z = cp.z;
          E.blip.ic = 'P';
        }
        const d = cp ? hyp(cp.x - ppos().x, cp.z - ppos().z) : 1e9;
        if (d < 5.5) {
          bump('getaway');
          award(450, 6, 0, 'Handed in the loot');
          say('Officer: "Good work. That\'ll be in the paper."', 3);
          return endEv(E, null, 'handed');
        }
        if (
          (E.bp === undefined &&
            (E.bp = {
              x: ppos().x,
              z: ppos().z,
            }),
          (hyp(ppos().x - E.bp.x, ppos().z - E.bp.z) > 45 && d > 12) || E.stT > 40 || !cp)
        ) {
          award(900, 0, 10, 'Kept the getaway loot');
          if (cp) {
            g.police.crime('mission', cp, 1);
          }
          return endEv(E, null, 'kept');
        }
      }
    },
    clean(E) {
      dropPick(E, E.pk);
      if (E.cv) {
        E.cv.siren = false;
      }
    },
  };
  function chase(cv, C, gv, dt, cap) {
    const o = cv.group.position,
      t = gv.group.position,
      d = hyp(t.x - o.x, t.z - o.z);
    cv.siren = true;
    if (d < 45 || !C.pts.length) {
      const vv0 = gv.velocity();
      C.pts = [[t.x + vv0.x * 0.5, t.z + vv0.z * 0.5]];
      C.i = 0;
    } else if ((C.rt -= dt) <= 0) {
      C.rt = 1.4;
      const r = g.traffic.route(g.traffic.nearestNode(o), g.traffic.nearestNode(t));
      C.pts = lanePts(r, true).concat([[t.x, t.z]]);
      C.i = 0;
    }
    C.cap = cap;
    drive(cv, C, dt, 28);
  }
  function runAway(e, dt, from, sp) {
    if (e.state === 'flee') {
      e.state = 'walk';
    }
    const dx = e.pos.x - from.x,
      dz = e.pos.z - from.z,
      l = hyp(dx, dz) || 1;
    let tx = e.pos.x + (dx / l) * 6,
      tz = e.pos.z + (dz / l) * 6;
    if (g.physics.ray(e.pos.x, e.pos.y + 0.6, e.pos.z, dx / l, 0, dz / l, 1.2, GROUPS.STATIC)) {
      const s = e.hwSide || (e.hwSide = rnd() < 0.5 ? 1 : -1);
      tx = e.pos.x - (dz / l) * s * 6;
      tz = e.pos.z + (dx / l) * s * 6;
    }
    e.steer(dt, tx, tz, sp, 8);
  }
  /* ===== 3. street race that pulls up beside you at a light ===== */
  let raceCd = 0,
    stopT = 0;
  function raceCheck(dt) {
    const v = inCar();
    if (!v || Lf.ev || T < raceCd || !allowed() || g.police.wanted > 0) {
      stopT = 0;
      return;
    }
    if (Math.abs(v.speed) > 0.7) {
      stopT = 0;
      return;
    }
    stopT += dt;
    if (stopT < 1.3) {
      return;
    }
    stopT = 0;
    raceCd = T + (lean() ? 50 : 35);
    const o = v.group.position,
      f = v.forward(),
      nl = nearLane(o.x, o.z, 3.2, l => l.ux * f.x + l.uz * f.z > 0.9);
    if (!nl || nl.l.lanes < 2) {
      return;
    }
    const n = g.traffic.nearestNode(o);
    if (!n || hyp(n.x - o.x, n.z - o.z) > 34 || !n.signal) {
      return;
    }
    if (rnd() > (Lf.forceRace ? 1 : 0.55)) {
      return;
    }
    const al = g.traffic.lanes.find(
      l => l !== nl.l && l.rd === nl.l.rd && l.dir === nl.l.dir && Math.abs(l.k - nl.l.k) === 1 && l.from === nl.l.from,
    );
    if (!al) {
      return;
    }
    const tb = nl.t - 26;
    if (tb < 2) {
      return;
    }
    const sx = al.ax + al.ux * tb,
      sz = al.az + al.uz * tb;
    if (!carFree(sx, sz, 7, v)) {
      return;
    }
    startRace(v, al, nl.t, sx, sz);
  }
  async function startRace(pv, al, tp, sx, sz) {
    const E = newEv('race', 'Street race', sx, sz, {
      ic: 'R',
      col: '#ff3d9a',
      max: 125,
      far: 400,
    });
    const rv = mkCar(pick(['coupe', 'muscle']), sx, sz, al.yaw, pick(['#a3242b', '#245f8c', '#d7b12f', '#2b2d33', '#c2541e']));
    E.cars.push(rv);
    E.rv = rv;
    rv.health = 1400;
    E.side = {
      x: al.ax + al.ux * (tp + 0.3),
      z: al.az + al.uz * (tp + 0.3),
    };
    E.A = {
      pts: [[E.side.x, E.side.z]],
      i: 0,
      cap: 9,
      arr: 1.2,
    };
    E.st = 'pull';
    E.stT = 0;
    const dc = await mkChar(pick(g.peds.civM));
    if (E.dead) {
      dropChar(dc);
      return;
    }
    if (dc) {
      seatIn(rv, dc);
      E.chars.push(dc);
      E.dc = dc;
    }
  }
  EVS.race = {
    w: () => 0,
    tick(E, dt) {
      const rv = E.rv,
        pv = inCar();
      E.stT += dt;
      if (!carOk(rv)) {
        return endEv(E, null, 'gone');
      }
      const rp = rv.group.position;
      E.blip.x = rp.x;
      E.blip.z = rp.z;
      if (E.st === 'pull') {
        const d = hyp(E.side.x - rp.x, E.side.z - rp.z);
        E.A.cap = Math.max(2.5, Math.min(9, d * 0.9));
        if (d < 1.8 || E.stT > 10) {
          park(rv);
          E.st = 'rev';
          E.stT = 0;
          E.fin = pv ? farRoute(pv, 380, 620) : null;
          if (E.fin) {
            E.fp = lanePts(E.fin.route, true).concat([[E.fin.tgt.x, E.fin.tgt.z]]);
            E.F = {
              x: E.fin.tgt.x,
              z: E.fin.tgt.z,
            };
            E.bc = new THREE.Mesh(g.missions.cpGeo, g.missions.cpMat);
            E.bc.position.set(E.F.x, gy(E.F.x, E.F.z, 3) + 0.05, E.F.z);
            E.bc.scale.set(1.4, 1, 1.4);
            E.bc.renderOrder = 8;
            scene().add(E.bc);
            E.objs.push(E.bc);
            ping();
            say('<b>Street race!</b> The driver beside you revs the engine. <b>Floor it</b> to race to the <b>flag</b>.', 6);
            if (g.audio.horn) {
              g.audio.horn(rv);
            }
          } else {
            0;
          }
        } else {
          drive(rv, E.A, dt, 10);
        }
        if (E.st === 'pull') {
          return;
        }
        if (!E.fin) {
          return endEv(E, null, 'no route');
        }
      }
      if (!pv && E.st !== 'leave') {
        if (E.st === 'race') {
          say('You bailed on the race.', 3);
        }
        E.st = 'leave';
        E.stT = 0;
      }
      if (E.st === 'rev') {
        park(rv);
        rv.handbrake = true;
        if (Math.random() < dt * 3 && g.fx.tyreSmoke) {
          g.fx.tyreSmoke(rv.worldPoint ? rv.worldPoint(0, 0.2, -1.6) : rp, 0.6);
        }
        if (pv && Math.abs(pv.speed) > 4) {
          E.st = 'race';
          E.stT = 0;
          rv.handbrake = false;
          E.A = {
            pts: E.fp,
            i: 0,
          };
          say('<b>GO!</b> First to the flag wins.', 3);
          g.audio.play('checkpoint', {});
        } else if (E.stT > 7) {
          say('The racer shrugs and drives off.', 3);
          E.st = 'leave';
          E.stT = 0;
          E.A = {
            pts: E.fp,
            i: 0,
          };
        }
        return;
      }
      if (E.st === 'race') {
        E.blip.x = E.F.x;
        E.blip.z = E.F.z;
        E.blip.ic = 'F';
        const pr = hyp(E.F.x - pv.group.position.x, E.F.z - pv.group.position.z),
          rr = hyp(E.F.x - rp.x, E.F.z - rp.z),
          lead = rr - pr;
        drive(rv, E.A, dt, lead > 40 ? 36 : lead < -60 ? 25 : 31);
        if (pr < 15) {
          bump('raceWon');
          award(450, 5, 1, 'Race won');
          g.hud.big('RACE WON', 'You beat the street racer', true);
          g.audio.play('mission_pass', {});
          E.st = 'leave';
          E.stT = 0;
          return;
        }
        if (rr < 15) {
          g.hud.big('MISSION FAILED', 'The racer got to the flag first.', false);
          E.st = 'leave';
          E.stT = 0;
          return;
        }
        if (E.stT > 90) {
          return endEv(E, 'The race fizzled out.', 'timeout');
        }
        return;
      }
      if (E.st === 'leave') {
        if (E.A && E.A.pts) {
          drive(rv, E.A, dt, 24);
        }
        if (E.stT > 12 || dist(rp) > 200) {
          endEv(E, null, 'left');
        }
      }
    },
  };
  /* ===== 4. gang standoff: two crews square up; join a side or keep away ===== */
  const CREW = ['Saltline crew', 'Reef Kings'];
  EVS.gang = {
    w: c => (c.night ? 1.3 : 0.6) * (c.beach ? 0.3 : 1),
    async begin() {
      const s = walkSpot(48, 85, {
        noPark: 1,
        r: 0.8,
      });
      if (!s) {
        return null;
      }
      const E = newEv('gang', 'Crew standoff', s.x, s.z, {
        ic: '!',
        col: '#ff3a2a',
        max: 110,
        far: 140,
      });
      E.s = s;
      E.en = [];
      E.hostile = [0, 0];
      E.kills = [0, 0];
      const ax = -s.nz,
        az = s.nx,
        n = lean() ? 2 : 3;
      for (let sd = 0; sd < 2; sd++) {
        for (let i = 0; i < n; i++) {
          const o = (sd ? 1 : -1) * (3.2 + i * 0.9),
            lat = (i - 1) * 0.7,
            x = s.x + ax * o + s.nx * lat * 0.6,
            zz = s.z + az * o + s.nz * lat * 0.6;
          const e = await mkPed({
            x,
            z: zz,
            h: Math.atan2(-ax * (sd ? 1 : -1), -az * (sd ? 1 : -1)),
            male: 1,
            role: 'hwl',
            hp: 70,
            ev: E,
            brain: (e, dt) => gangBrain(E, e, dt),
            init: e => {
              e.side = sd;
              e.fireT = 0.6 + rnd();
              e.onHurt = t => {
                if (t === P()) {
                  E.hostile[sd] = 1;
                  if (E.st === 'stand') {
                    E.st = 'fight';
                  }
                }
              };
              e.onDeath = t => {
                if (t === P()) {
                  E.kills[sd]++;
                  award(80, 0, 2, `${CREW[sd]} member down`);
                }
              };
            },
          });
          if (E.dead) {
            return null;
          }
          if (e) {
            addPed(E, e);
            E.en.push(e);
            gest(e, rnd() < 0.5 ? 'angry' : 'talk');
          }
        }
      }
      if (E.en.filter(e => e.side === 0).length < 1 || E.en.filter(e => e.side === 1).length < 1) {
        endEv(E, null, 'spawn');
        return null;
      }
      E.st = 'stand';
      E.stT = 0;
      ping();
      say(`Two crews, the <b>${CREW[0]}</b> and the <b>${CREW[1]}</b>, are squaring up ahead. Pick a side or keep your distance.`, 6);
      return E;
    },
    tick(E, dt) {
      E.stT += dt;
      const al = [E.en.filter(e => ok(e) && e.side === 0), E.en.filter(e => ok(e) && e.side === 1)];
      if (E.st === 'stand') {
        E.blip.x = E.s.x;
        E.blip.z = E.s.z;
        if (dist(E.s) < 20) {
          E.cl = (E.cl || 0) + dt;
        } else {
          E.cl = 0;
        }
        if (E.cl > 2.5 || E.stT > 30 || E.shot) {
          E.st = 'fight';
        }
      }
      if (E.st === 'fight' && !E.go) {
        E.go = 1;
        E.stT = 0;
        say('Shots fired! The crews are at war.', 3);
        g.peds.panic(new THREE.Vector3(E.s.x, 0, E.s.z), null, 45);
        for (const e of E.en) {
          if (e.c) {
            e.c.stopGesture(0.2);
          }
        }
      }
      if (E.st === 'fight') {
        const c = al[0].length + al[1].length ? E.en.find(ok) : null;
        if (c) {
          E.blip.x = c.pos.x;
          E.blip.z = c.pos.z;
        }
        if (!al[0].length || !al[1].length || E.stT > 70) {
          const w = al[0].length ? 0 : al[1].length ? 1 : -1;
          E.st = 'after';
          E.stT = 0;
          bump('gang');
          if (w >= 0 && !E.hostile[w] && E.kills[1 - w] > 0) {
            award(320, 4, 1, `The ${CREW[w]} pay you`);
            say(`The <b>${CREW[w]}</b> nod your way and slip off.`, 4);
          } else if (w < 0) {
            award(0, 3, 0, 'Both crews down');
          } else {
            say(`The ${CREW[w]} scatter.`, 3);
          }
        }
      }
      if (E.st === 'after' && E.stT > 5) {
        return endEv(E, null, 'over');
      }
      if (dist(E.s) > 140) {
        return endEv(E, null, 'far');
      }
    },
  };
  function gangBrain(E, e, dt) {
    const c = e.c,
      p = P();
    if (E.st === 'stand') {
      const o = E.en.filter(q => ok(q) && q.side !== e.side);
      if (o.length) {
        standAt(e, dt, e.pos.x, e.pos.z, o[0].pos.x, o[0].pos.z);
      }
      g.weapons.placeGun(e, c, null, true);
      return;
    }
    if (E.st === 'after') {
      c.aimW = damp(c.aimW || 0, 0, 6, dt);
      g.weapons.placeGun(e, c, null, true);
      runAway(e, dt, new THREE.Vector3(E.s.x, 0, E.s.z), 1.6);
      return;
    }
    let tg = null,
      td = 1e9;
    for (const q of E.en) {
      if (!ok(q) || q.side === e.side) {
        continue;
      }
      const d = q.pos.distanceTo(e.pos);
      if (d < td) {
        td = d;
        tg = q;
      }
    }
    let tp = tg ? tg.pos : null;
    if (E.hostile[e.side] && p.state !== 'dead') {
      const pp = p.renderPos,
        d = pp.distanceTo(e.pos);
      if ((d < td * 1.15 || !tg) && d < 45) {
        tp = pp;
        td = d;
        tg = p;
      }
    }
    if (!tp) {
      e.speed = damp(e.speed, 0, 6, dt);
      return;
    }
    const dx = tp.x - e.pos.x,
      dz = tp.z - e.pos.z;
    e.losT = (e.losT || 0) - dt;
    if (e.losT <= 0) {
      e.losT = 0.4;
      e.los = g.police.lineOfSight(e.pos, tp);
    }
    if (e.los && td < 32) {
      e.speed = damp(e.speed, 0, 7, dt);
      e.heading = angDamp(e.heading, Math.atan2(dx, dz), 8, dt);
      c.aimW = damp(c.aimW || 0, 1, 8, dt);
      const ap = (c.aim || (c.aim = new THREE.Vector3())).set(tp.x, tp.y + (tg === p && p.state === 'car' ? 0.8 : 1.15), tp.z);
      if ((e.fireT -= dt) <= 0 && c.aimW > 0.8) {
        e.fireT = 0.6 + rnd() * 0.7;
        const h = c.bones.rhand.getWorldPosition(new THREE.Vector3()),
          dir = ap.clone().sub(h).normalize();
        g.weapons.fire(e, h.clone().addScaledVector(dir, 0.25), ap, {
          damage: tg === p ? 6 : 11,
          spread: 0.03 + td * 0.002,
        });
      }
      g.weapons.placeGun(e, c, ap, true);
    } else {
      c.aimW = damp(c.aimW || 0, 0, 6, dt);
      g.weapons.placeGun(e, c, null, true);
      e.steer(dt, tp.x, tp.z, 2.4, 8);
    }
  }
  /* ===== 5. crashed security van leaking cash ===== */
  let BUN = null;
  EVS.cashvan = {
    w: c => 0.55,
    async begin() {
      const p = ppos(),
        d = camDir(),
        R0 = onFoot() ? [45, 85] : [80, 130];
      let pk = null;
      for (let k = 0; k < 60 && !pk; k++) {
        const a = Math.atan2(d.x, d.z) + (rnd() - 0.5) * (k < 30 ? 1.4 : 6.2),
          r = lerp(R0[0], R0[1] + (k < 30 ? 0 : 40), rnd()),
          nl = nearLane(p.x + Math.sin(a) * r, p.z + Math.cos(a) * r, 14, l => l.k === l.lanes - 1 && l.len > 30);
        if (nl && nl.t > 8 && nl.t < nl.l.len - 8 && carFree(nl.x, nl.z, 10)) {
          pk = nl;
        }
      }
      if (!pk) {
        return null;
      }
      const l = pk.l,
        cs = l.axis === 'z' ? Math.sign(l.ax - l.rd.pos) || 1 : Math.sign(l.az - l.rd.pos) || 1,
        cx = l.axis === 'z' ? cs : 0,
        cz = l.axis === 'z' ? 0 : cs,
        x = pk.x + cx * 1.2,
        zz = pk.z + cz * 1.2;
      const E = newEv('cashvan', 'Cash spill', x, zz, {
        ic: '$',
        col: '#3fbf5a',
        max: 130,
        far: 170,
      });
      const v = mkCar('van', x, zz, l.yaw + 0.55, '#5d6873');
      E.cars.push(v);
      E.v = v;
      v.health = 260;
      if (g.traffic.hwHz) {
        g.traffic.hwHz.set(v, 600);
      }
      try {
        const q = new THREE.Quaternion()
          .setFromAxisAngle(new THREE.Vector3(0, 1, 0), l.yaw + 0.55)
          .multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), 1.5));
        v.body.setRotation(q, true);
        const t = v.body.translation();
        v.body.setTranslation(
          {
            x: t.x,
            y: t.y + 1.1,
            z: t.z,
          },
          true,
        );
      } catch (x) {
        err(x);
      }
      const n = lean() ? 8 : 14;
      E.cash = [];
      const rx = -Math.sin(l.yaw + 0.55),
        rz = -Math.cos(l.yaw + 0.55);
      for (let i = 0; i < n; i++) {
        const a = (rnd() - 0.5) * 2.2,
          r = 2.6 + rnd() * 5,
          bx = x + rx * r * Math.cos(a) - rz * r * Math.sin(a),
          bz = zz + rz * r * Math.cos(a) + rx * r * Math.sin(a);
        E.cash.push({
          x: bx,
          z: bz,
          y: gy(bx, bz, 2) + 0.06,
          r: rnd() * 6,
          on: 1,
        });
      }
      if (!BUN) {
        const k = new MK();
        k.at(0, 0, 0);
        k.box(-0.09, 0, -0.045, 0.09, 0.05, 0.045, 0x5aa05a, [0.62, 0.86, 0.6]);
        k.box(-0.02, 0, -0.047, 0.02, 0.051, 0.047, 0xe9e2c8);
        BUN = k.geo(k.s);
      }
      E.im = new THREE.InstancedMesh(BUN, vmat(), n);
      E.im.frustumCulled = false;
      E.im.castShadow = false;
      E.im.hwOwn = 0;
      scene().add(E.im);
      E.st = 'spill';
      E.got = 0;
      E.gotC = 0;
      const gx = x - rx * 5.2 + cx * 2.6,
        gz = zz - rz * 5.2 + cz * 2.6;
      E.gd = addPed(
        E,
        await mkPed({
          x: gx,
          z: gz,
          h: Math.atan2(x - gx, zz - gz),
          male: 1,
          role: 'hwl',
          ev: E,
          brain: (e, dt) => {
            standAt(e, dt, gx, gz, x, zz);
          },
        }),
      );
      if (E.dead) {
        return null;
      }
      if (E.gd) {
        gest(E.gd, 'phone');
      }
      ping();
      say("A <b>security van</b> has flipped and is spilling cash. Grab it (the guard won't like it), or help the guard keep it safe.", 6);
      return E;
    },
    tick(E, dt) {
      E.stT = (E.stT || 0) + dt;
      const im = E.im,
        M = new THREE.Matrix4(),
        q = new THREE.Quaternion(),
        ON = new THREE.Vector3(1.5, 1.5, 1.5),
        ZE = new THREE.Vector3(0, 0, 0);
      let left = 0;
      const pp = ppos(),
        r = inCar() ? 2.8 : 1.3;
      for (let i = 0; i < E.cash.length; i++) {
        const c = E.cash[i];
        if (c.on && E.st === 'spill' && hyp(c.x - pp.x, c.z - pp.z) < r) {
          c.on = 0;
          const m = award(Math.round(60 + rnd() * 60), 0, 2, null);
          E.got += m;
          E.gotC++;
          bump('found', m);
          g.audio.play('pickup', {
            vol: 0.6,
          });
          if (E.gotC === 1 && ok(E.gd)) {
            say('Guard: "Hey! That\'s Solana Secure money!"', 3);
          }
          if (E.gotC === 4 && ok(E.gd) && !E.called) {
            E.called = 1;
            g.police.crime('mission', new THREE.Vector3(E.x, 0, E.z), 1);
          }
        }
        if (c.on) {
          left++;
        }
        q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), c.r + T * 0.6);
        M.compose(new THREE.Vector3(c.x, c.y + Math.sin(T * 2.5 + i) * 0.02, c.z), q, c.on ? ON : ZE);
        im.setMatrixAt(i, M);
      }
      im.instanceMatrix.needsUpdate = true;
      if (carOk(E.v) && rnd() < dt * 4 && g.fx.smoke) {
        g.fx.smoke.emit(
          E.v.group.position.clone().add(new THREE.Vector3(0, 1, 0)),
          new THREE.Vector3((rnd() - 0.5) * 0.4, 1.2, (rnd() - 0.5) * 0.4),
          1.4,
          0.4,
          2.4,
          [0.3, 0.3, 0.32, 0.4],
          [0.5, 0.5, 0.52, 0],
          1,
          -0.1,
        );
      }
      if (E.st === 'spill' && ok(E.gd) && onFoot() && hyp(E.gd.pos.x - pp.x, E.gd.pos.z - pp.z) < 3.6 && E.gotC <= 1) {
        offer(1, 'Help the guard keep watch', () => {
          E.st = 'guard';
          E.max = E.t + 30;
          E.stT = 0;
          say('You stand guard with him. <b>Stay close</b> until backup arrives.', 4);
          gest(E.gd, 'talk');
        });
      }
      if (E.st === 'guard') {
        if (dist(E) > 16) {
          say('You walked off. The guard shakes his head.', 3);
          return endEv(E, null, 'left guard');
        }
        if (E.stT > 14) {
          bump('found', 0);
          award(300, 5, 0, "Finder's fee from Solana Secure");
          say('Backup arrives. Guard: "Thanks, friend."', 3);
          return endEv(E, null, 'guarded');
        }
      }
      if (!left && E.st === 'spill') {
        return endEv(E, `You scooped ${money(E.got)} off the street.`, 'all');
      }
    },
    clean(E) {
      if (E.im) {
        E.im.removeFromParent();
        if (E.im.dispose) {
          E.im.dispose();
        }
      }
    },
  };
  /* ---------- a tiny spatial beat machine for street music (party, performers) ---------- */
  class Beat {
    constructor(x, z, bpm, style, R = 200) {
      this.x = x;
      this.z = z;
      this.bpm = bpm;
      this.style = style;
      this.R = R;
      this.step = 0;
      this.next = 0;
      this.on = 1;
      this.g = null;
      this.bar = 0;
    }
    stop() {
      this.on = 0;
      try {
        if (this.g) {
          this.g.gain.value = 0;
          this.g.disconnect();
        }
      } catch (x) {}
      this.g = null;
    }
    tick() {
      const A = g.audio,
        c = A && A.ctx;
      if (!this.on || !c || A.paused) {
        return;
      }
      const sp = A.spatial(new THREE.Vector3(this.x, 1.5, this.z), this.style === 'party' ? 26 : 14, this.R);
      if (!this.g) {
        try {
          this.g = c.createGain();
          this.pan = c.createStereoPanner ? c.createStereoPanner() : null;
          if (this.pan) {
            this.g.connect(this.pan);
            this.pan.connect(A.sfx);
          } else {
            this.g.connect(A.sfx);
          }
        } catch (x) {
          return;
        }
        this.next = c.currentTime + 0.05;
      }
      const gv = sp ? Math.min(1, sp.gain) * (this.style === 'party' ? 0.55 : 0.4) : 0;
      try {
        this.g.gain.setTargetAtTime(gv, c.currentTime, 0.15);
        if (this.pan && sp) {
          this.pan.pan.setTargetAtTime(sp.pan, c.currentTime, 0.15);
        }
      } catch (x) {}
      if (!gv) {
        this.next = c.currentTime + 0.05;
        return;
      }
      const st = 60 / this.bpm / 4;
      let n = 0;
      for (; this.next < c.currentTime + 0.16 && n < 8; n++) {
        this.hit(this.step % 16, this.next, st);
        this.next += st;
        this.step++;
        if (this.step % 16 === 0) {
          this.bar++;
        }
      }
      if (this.next < c.currentTime) {
        this.next = c.currentTime + 0.02;
      }
    }
    hit(i, t, st) {
      const c = g.audio.ctx,
        o = this.g,
        P0 = this.style === 'party';
      const osc = (type, f0, f1, dur, v, at = 0.004) => {
        const s = c.createOscillator(),
          q = c.createGain();
        s.type = type;
        s.frequency.setValueAtTime(f0, t);
        if (f1) {
          s.frequency.exponentialRampToValueAtTime(f1, t + dur);
        }
        q.gain.setValueAtTime(1e-4, t);
        q.gain.linearRampToValueAtTime(v, t + at);
        q.gain.exponentialRampToValueAtTime(1e-4, t + dur);
        s.connect(q);
        q.connect(o);
        s.start(t);
        s.stop(t + dur + 0.02);
      };
      const nz = (f, dur, v, type = 'highpass') => {
        const s = g.audio.noise(g.audio.white, false),
          fl = c.createBiquadFilter(),
          q = c.createGain();
        fl.type = type;
        fl.frequency.value = f;
        q.gain.setValueAtTime(v, t);
        q.gain.exponentialRampToValueAtTime(1e-4, t + dur);
        s.connect(fl);
        fl.connect(q);
        q.connect(o);
        s.start(t);
        s.stop(t + dur + 0.02);
      };
      const D = g.audio.radioDesk;
      if (D && D.hit) { // the drums of the radio band, made in src/audio
        const h = (n, v, m, len) => D.hit(n, t + Math.random() * 0.004, v * (0.9 + Math.random() * 0.2), o, m, len), V = this.bar % 4 === 3 ? 5 : 0;
        if (P0) {
          if (i % 4 === 0) h('m_kick_club', 0.8);
          if (i === 4 || i === 12) h('m_clap', 0.4);
          h('m_hat', i % 4 === 2 ? 0.16 : 0.06);
          if ([0, 3, 6, 10, 13].includes(i)) h('m_bass_saw', 0.42, 33 + V + (i === 13 ? 12 : 0), st * 1.6);
          if (this.bar % 2 && [0, 6, 10].includes(i)) for (const n of [57, 60, 64]) h('m_keys', 0.12, n + V, st * 2.4);
        } else {
          if ([0, 3, 6, 8, 11, 14].includes(i)) h('m_conga', i % 8 === 0 ? 0.5 : 0.3);
          if (i % 2) h('m_shaker', 0.12);
          if ([0, 3, 6, 10, 12].includes(i)) h('m_rim', 0.1);
          if ([0, 4, 7, 10].includes(i)) for (const n of [55, 59, 62]) h('m_nylon', i ? 0.13 : 0.2, n + V, st * 3);
        }
        return;
      }
      const K = [0, 3, 5, 7, 10][this.bar % 4 === 3 ? 2 : 0],
        root = P0 ? 55 : 98;
      if (P0) {
        if (i % 4 === 0) {
          osc('sine', 140, 44, 0.22, 0.9);
        }
        if (i === 4 || i === 12) {
          nz(1500, 0.16, 0.35, 'bandpass');
        }
        if (i % 2 === 1) {
          nz(8e3, 0.05, 0.12);
        }
        if ([0, 3, 6, 10].includes(i)) {
          osc('sawtooth', root * Math.pow(2, K / 12), 0, st * 1.6, 0.12, 0.006);
        }
        if (i === 8 && this.bar % 2) {
          osc('square', root * 4 * Math.pow(2, [7, 10, 12][this.bar % 3] / 12), 0, st * 2, 0.05);
        }
      } else {
        if ([0, 6, 10].includes(i)) {
          osc('sine', 210, 120, 0.14, 0.5);
        }
        if ([3, 8, 13].includes(i)) {
          osc('sine', 320, 190, 0.1, 0.35);
        }
        if (i % 4 === 2) {
          nz(5e3, 0.04, 0.08);
        }
        if (i === 0) {
          osc('triangle', root * 2 * Math.pow(2, K / 12), 0, st * 3, 0.1);
        }
      }
    }
  }
  /* ===== 6. street performer drawing a crowd ===== */
  const PERF = [
    ['Marisol', 'dance'],
    ['Big Tino', 'dance'],
    ['The Brass Kid', 'cheer'],
    ['Coco Vega', 'dance'],
  ];
  EVS.perf = {
    w: c => (c.h >= 9 && c.h < 23 ? 1 : 0.1) * (c.prom ? 1.6 : 0.8) * (c.car ? 0.4 : 1),
    async begin() {
      const p = ppos();
      let s = null;
      if (g.city.promenade && Math.abs(p.x - 418) < 200) {
        s = promSpot(p.z, 70);
      }
      if (!s) {
        const pl = g.city.lots
          .filter(l => l.type === 'plaza')
          .map(l => ({
            l,
            d: hyp((l.x0 + l.x1) / 2 - p.x, (l.z0 + l.z1) / 2 - p.z),
          }))
          .filter(o => o.d > 30 && o.d < 220)
          .sort((a, b) => a.d - b.d)[0];
        if (pl) {
          const l = pl.l,
            fz = l.front === 's' ? l.z1 - 4 : l.z0 + 4;
          for (let k = 0; k < 8 && !s; k++) {
            const x = lerp(l.x0 + 6, l.x1 - 6, rnd()),
              y = gy(x, fz, 3);
            if (clearAt(x, fz, y, 1)) {
              s = {
                x,
                z: fz,
                y,
              };
            }
          }
        }
      }
      if (!s) {
        s = walkSpot(30, 70, {
          r: 0.9,
        });
      }
      if (!s) {
        return null;
      }
      const [nm, mv] = pick(PERF),
        E = newEv('perf', `${nm} is performing`, s.x, s.z, {
          ic: '♪',
          col: '#b052d6',
          max: 120,
          far: 150,
        });
      E.s = s;
      E.nm = nm;
      E.tips = 0;
      const fx = s.nx !== undefined ? s.nx : s.prom ? -1 : 0,
        fz = s.nz !== undefined ? s.nz : 0,
        hx = s.x + fx * 1.3,
        hz = s.z + fz * 1.3;
      E.hat = {
        x: hx,
        z: hz,
      };
      const k = new MK();
      k.at(hx, gy(hx, hz, 2), hz, rnd() * 6);
      k.cyl(0, 0, 0, 0.24, 0.24, 0.02, 12, 0x2a2420)
        .cyl(0, 0.02, 0, 0.13, 0.12, 0.09, 12, 0x3a302a)
        .box(-0.05, 0.03, -0.12, 0.06, 0.05, -0.02, 0xd8b23a);
      const hm = k.mesh();
      scene().add(hm);
      E.objs.push(hm);
      const sp = new MK();
      sp.at(s.x - fz * 1.4, gy(s.x, s.z, 2), s.z + fx * 1.4, Math.atan2(fx, fz));
      sp.box(-0.25, 0, -0.2, 0.25, 0.62, 0.2, 0x22262c).cyl(0, 0.18, 0.205, 0.12, 0.12, 0.01, 10, 0x101215, 0);
      const spm = sp.mesh();
      scene().add(spm);
      E.objs.push(spm);
      const pf = addPed(
        E,
        await mkPed({
          x: s.x,
          z: s.z,
          h: Math.atan2(fx, fz),
          ev: E,
          brain: (e, dt) => {
            if (e.state === 'flee') {
              return;
            }
            standAt(e, dt, s.x, s.z, s.x + fx * 4, s.z + fz * 4);
          },
        }),
      );
      if (!pf || E.dead) {
        endEv(E, null, 'spawn');
        return null;
      }
      E.pf = pf;
      gest(pf, mv);
      const n = lean() ? 2 : 4;
      for (let i = 0; i < n; i++) {
        const a = (i / (n - 1 || 1) - 0.5) * 1.9,
          r = 3.6 + rnd() * 1.2,
          wx = s.x + (fx * Math.cos(a) - fz * Math.sin(a)) * r,
          wz = s.z + (fz * Math.cos(a) + fx * Math.sin(a)) * r;
        if (!clearAt(wx, wz, gy(wx, wz, 2), 0.4)) {
          continue;
        }
        mkPed({
          x: wx,
          z: wz,
          h: Math.atan2(s.x - wx, s.z - wz),
          ev: E,
          brain: (e, dt) => watchBrain(E, e, dt, wx, wz),
        }).then(e => {
          if (e) {
            addPed(E, e);
            gest(e, rnd() < 0.6 ? 'cheer' : 'talk');
          }
        });
      }
      recruit(E, s.x, s.z, 4);
      E.beat = new Beat(s.x, s.z, 100, 'perf', 120);
      E.st = 'show';
      E.stT = 0;
      ping();
      say(`<b>${nm}</b> is putting on a street show. Stop by, and tip if you like it.`, 5);
      return E;
    },
    tick(E, dt) {
      E.stT += dt;
      if (E.beat) {
        E.beat.tick();
      }
      const pf = E.pf;
      if (!ok(pf) || pf.state === 'flee' || E.scare) {
        for (const e of E.peds) {
          if (ok(e)) {
            e.role = 'civ';
            e.flee(ppos(), 10);
          }
        }
        E.rel = true;
        return endEv(E, null, 'scared');
      }
      if (onFoot() && dist(E.hat) < 2.4 && E.tips < 3) {
        offer(1, `Tip ${E.nm} · $20`, () => {
          if (P().money < 20) {
            return g.hud.notify('Not enough cash.');
          }
          E.tips++;
          bump('tip');
          award(-20, E.tips === 1 ? 3 : 1, 0, `Tipped ${E.nm}`);
          g.audio.play('pickup', {
            vol: 0.5,
          });
          gest(pf, 'cheer');
          setTimeout(() => {
            try {
              if (ok(pf)) {
                gest(pf, 'dance');
              }
            } catch (x) {}
          }, 2600);
          for (const e of E.peds) {
            if (e !== pf && ok(e) && rnd() < 0.6) {
              gest(e, 'cheer');
            }
          }
        });
      }
      if (E.stT > 110 || dist(E.s) > 150) {
        return endEv(E, null, 'over');
      }
    },
    clean(E) {
      unrecruit(E);
    },
  };
  function watchBrain(E, e, dt, x, z) {
    if (e.state === 'flee') {
      E.scare = 1;
      return;
    }
    standAt(e, dt, x, z, E.s.x, E.s.z);
  }
  /* borrow a few passers-by to stop and watch (the crowd module's own watch behaviour) */
  function recruit(E, x, z, n) {
    E.rec = [];
    for (const q of g.peds.list) {
      if (E.rec.length >= n) {
        break;
      }
      if (q.role !== 'civ' || !q.alive || q.hw || !q.ring || q.onRoad || q.brain || q.hwL || (q.state !== 'walk' && q.state !== 'idle')) {
        continue;
      }
      const d = hyp(q.pos.x - x, q.pos.z - z);
      if (d > 40 || d < 5) {
        continue;
      }
      const b = q.ring.b,
        o = q.ring.o,
        hz = Math.abs(q.pos.z - (b.z0 + o)) < 0.6 || Math.abs(q.pos.z - (b.z1 - o)) < 0.6,
        vx = Math.abs(q.pos.x - (b.x0 + o)) < 0.6 || Math.abs(q.pos.x - (b.x1 - o)) < 0.6;
      let tx, tz;
      if (hz) {
        tz = q.pos.z;
        tx = clamp(x + Math.sign(q.pos.x - x || 1) * (3.5 + rnd() * 2), b.x0 + o, b.x1 - o);
      } else if (vx) {
        tx = q.pos.x;
        tz = clamp(z + Math.sign(q.pos.z - z || 1) * (3.5 + rnd() * 2), b.z0 + o, b.z1 - o);
      } else {
        continue;
      }
      if (hyp(tx - x, tz - z) < 3 || hyp(tx - x, tz - z) > 16) {
        continue;
      }
      q.c.stopGesture(0.3);
      q.state = 'walk';
      q.hw = {
        k: 'watch',
        x: tx,
        z: tz,
        cx: x,
        cz: z,
        t: 60,
      };
      E.rec.push(q);
    }
  }
  function unrecruit(E) {
    for (const q of E.rec || []) {
      if (q.hw && q.hw.k === 'watch') {
        q.hw.t = Math.min(q.hw.t, 1 + rnd() * 3);
      }
    }
    E.rec = [];
  }
  /* ===== 7. stranded driver asking for a lift ===== */
  EVS.lift = {
    w: c => (c.car ? 1.4 : 0),
    async begin() {
      const pv = inCar();
      if (!pv) {
        return null;
      }
      const p = pv.group.position,
        f = pv.forward();
      let pk = null;
      for (let k = 0; k < 60 && !pk; k++) {
        const r = 80 + rnd() * (k < 30 ? 60 : 120),
          a = (rnd() - 0.5) * (k < 30 ? 0.9 : 4),
          ca = Math.cos(a),
          sa = Math.sin(a),
          dx = f.x * ca - f.z * sa,
          dz = f.x * sa + f.z * ca,
          nl = nearLane(p.x + dx * r, p.z + dz * r, 12, l => l.k === l.lanes - 1 && l.len > 40);
        if (nl && nl.t > 10 && nl.t < nl.l.len - 10 && carFree(nl.x, nl.z, 12) && !seen(nl.x, 1, nl.z, 60)) {
          pk = nl;
        }
      }
      if (!pk) {
        return null;
      }
      const l = pk.l,
        cs = l.axis === 'z' ? Math.sign(l.ax - l.rd.pos) || 1 : Math.sign(l.az - l.rd.pos) || 1,
        cx = l.axis === 'z' ? cs : 0,
        cz = l.axis === 'z' ? 0 : cs,
        x = pk.x + cx * 1.3,
        zz = pk.z + cz * 1.3;
      const E = newEv('lift', 'Stranded driver', x, zz, {
        ic: '?',
        col: '#29e6ff',
        max: 330,
        far: 260,
      });
      const v = mkCar(pick(['sedan', 'hatch', 'suv']), x, zz, l.yaw);
      E.cars.push(v);
      E.bv = v;
      v.health = 330;
      park(v);
      if (g.traffic.hwHz) {
        g.traffic.hwHz.set(v, 600);
      }
      const dx = x + cx * 2.6 - l.ux * 1.5,
        dz = zz + cz * 2.6 - l.uz * 1.5;
      const dr = addPed(
        E,
        await mkPed({
          x: dx,
          z: dz,
          h: Math.atan2(-cx, -cz),
          ev: E,
          brain: (e, dt) => liftBrain(E, e, dt),
        }),
      );
      if (!dr || E.dead) {
        endEv(E, null, 'spawn');
        return null;
      }
      E.dr = dr;
      E.nm = dr.c.T && dr.c.T.name;
      gest(dr, 'excite');
      E.st = 'wait';
      E.stT = 0;
      ping();
      say('A <b>stranded driver</b> is waving down cars ahead. Pull up next to them to give them a lift.', 6);
      return E;
    },
    tick(E, dt) {
      E.stT += dt;
      const pv = inCar(),
        dr = E.dr;
      if (carOk(E.bv) && rnd() < dt * 3 && g.fx.smoke) {
        g.fx.smoke.emit(
          E.bv.worldPoint(0, 0.9, (E.bv.T.L || E.bv.T.len || 4.4) * 0.42),
          new THREE.Vector3((rnd() - 0.5) * 0.3, 0.9, (rnd() - 0.5) * 0.3),
          1.6,
          0.3,
          1.8,
          [0.82, 0.82, 0.84, 0.35],
          [0.9, 0.9, 0.92, 0],
          1,
          -0.1,
        );
      }
      if (E.st === 'wait') {
        if (!ok(dr)) {
          return endEv(E, null, 'driver gone');
        }
        E.blip.x = dr.pos.x;
        E.blip.z = dr.pos.z;
        if (pv && Math.abs(pv.speed) < 2.5 && pv.group.position.distanceTo(dr.pos) < 9 && pv !== E.bv) {
          E.st = 'board';
          E.stT = 0;
          E.car = pv;
        }
        if (E.stT > 70 || dist(dr.pos) > 220) {
          return endEv(E, null, 'ignored');
        }
        return;
      }
      if (E.st === 'board') {
        if (!ok(dr) || !pv || pv !== E.car) {
          E.st = 'wait';
          return;
        }
        const dp = pv.doorWorld(-1);
        if (hyp(dp.x - dr.pos.x, dp.z - dr.pos.z) < 1.3 || E.stT > 6) {
          const nm = E.nm || pick(g.peds.civF);
          dropPed(dr);
          E.peds = E.peds.filter(q => q !== dr);
          E.dr = null;
          E.st = 'seat';
          mkChar(nm).then(c => {
            if (!c) {
              return;
            }
            if (E.dead || !carOk(pv) || P().vehicle !== pv) {
              dropChar(c);
              return;
            }
            seatIn(pv, c, -1);
            E.chars.push(c);
            E.pc = c;
          });
          E.nm = nm;
          E.dst =
            walkSpot(330, 650, {
              noPark: 1,
            }) || walkSpot(220, 800, {});
          if (!E.dst) {
            return endEv(E, null, 'no dest');
          }
          const D = E.dst,
            rd = g.city.roads
              .slice()
              .sort((a, b) => Math.abs((a.axis === 'z' ? D.x : D.z) - a.pos) - Math.abs((b.axis === 'z' ? D.x : D.z) - b.pos))[0];
          E.dd = hyp(D.x - pv.group.position.x, D.z - pv.group.position.z);
          E.lim = E.dd / 8 + 35;
          E.h0 = pv.health;
          E.tip = 1;
          E.bc = new THREE.Mesh(g.missions.cpGeo, g.missions.cpMat);
          E.bc.position.set(D.x, gy(D.x, D.z, 3) + 0.05, D.z);
          E.bc.renderOrder = 8;
          scene().add(E.bc);
          E.objs.push(E.bc);
          E.blip.ic = 'D';
          E.blip.x = D.x;
          E.blip.z = D.z;
          say(`"Engine died on me. Can you drop me on <b>${rd ? rd.name : 'the other side of town'}</b>? I'll make it worth it."`, 6);
          E.stT = 0;
        }
        return;
      }
      if (E.st === 'seat') {
        const D = E.dst;
        if (!pv || pv !== E.car) {
          const v0 = E.car;
          if (E.pc) {
            dropChar(E.pc);
            E.chars = E.chars.filter(c => c !== E.pc);
            E.pc = null;
          }
          if (carOk(v0)) {
            const dp = v0.doorWorld(-1);
            mkPed({
              x: dp.x,
              z: dp.z,
              h: v0.yaw(),
              names: [E.nm],
            }).then(e => e && dropPed(e, true));
          }
          return endEv(E, 'Your passenger got out and walked off.', 'abandoned');
        }
        if (pv.health < E.h0 - 120) {
          E.h0 = pv.health;
          E.tip = Math.max(0.4, E.tip - 0.2);
          say(rnd() < 0.5 ? '"Whoa! Eyes on the road!"' : '"I said a lift, not a stunt show!"', 3);
        }
        if (E.stT > E.lim && !E.late) {
          E.late = 1;
          E.tip = Math.max(0.4, E.tip - 0.25);
          say('"I\'m going to be late, you know."', 3);
        }
        const d = hyp(D.x - pv.group.position.x, D.z - pv.group.position.z);
        if (d < 13 && Math.abs(pv.speed) < 3) {
          if (E.pc) {
            dropChar(E.pc);
            E.chars = E.chars.filter(c => c !== E.pc);
            E.pc = null;
          }
          const dp = pv.doorWorld(-1);
          mkPed({
            x: dp.x,
            z: dp.z,
            h: pv.yaw() + PI / 2,
            names: [E.nm],
          }).then(e => e && dropPed(e, true));
          bump('lift');
          award((180 + E.dd * 0.32) * E.tip, 4, 0, 'Lift fare');
          say(E.tip > 0.9 ? '"You\'re a star. Keep the change!"' : '"Thanks... I think."', 3);
          return endEv(E, null, 'delivered');
        }
        if (E.stT > 240) {
          return endEv(E, 'Your passenger gave up and got out.', 'timeout');
        }
      }
    },
    clean(E) {
      if (E.pc) {
        dropChar(E.pc);
      }
    },
  };
  function liftBrain(E, e, dt) {
    if (e.state === 'flee') {
      e.state = 'walk';
    }
    const v = E.st === 'board' ? E.car : null;
    if (v && carOk(v)) {
      const dp = v.doorWorld(-1);
      if (e.c.gesture) {
        e.c.stopGesture(0.3);
      }
      e.steer(dt, dp.x, dp.z, 1.6, 8);
      return;
    }
    const p = ppos();
    e.speed = damp(e.speed, 0, 6, dt);
    e.heading = angDamp(e.heading, Math.atan2(p.x - e.pos.x, p.z - e.pos.z), 3, dt);
  }
  /* ---------- evening beach party: the Sundown Session ---------- */
  const PARTY = (Lf.party = {
    on: 0,
    spot: null,
    peds: [],
    objs: [],
    day: -1,
    danced: 0,
    round: 0,
  });
  const PZ = [-330, -120, 215, 440];
  function partyHours(h) {
    return h >= 17.2 && h < 21.6;
  }
  function buildParty() {
    const k = new MK(),
      bulbs = new MK();
    k.at(0, 0, 0, 0); /* DJ booth: table with cloth, decks, laptop glow */
    k.box(-1.3, 0, 3.4, 1.3, 0.95, 4.2, 0x1c1f26);
    k.box(-1.34, 0.95, 3.36, 1.34, 1.0, 4.24, 0x2a2f38);
    k.box(-1.25, 0.1, 3.36, 1.25, 0.9, 3.4, 0xff3d9a);
    k.cyl(-0.6, 1.0, 3.8, 0.2, 0.2, 0.04, 14, 0x111111)
      .cyl(0.6, 1.0, 3.8, 0.2, 0.2, 0.04, 14, 0x111111)
      .box(-0.2, 1.0, 3.65, 0.2, 1.04, 3.95, 0x333a44);
    k.glow();
    k.box(-0.18, 1.04, 3.95, 0.18, 1.28, 3.98, [0.5, 0.9, 1.6]);
    k.box(-1.25, 0.48, 3.33, 1.25, 0.52, 3.36, [2.2, 0.5, 1.4]);
    k.glow(false);
    /* speaker stacks */
    for (const sx of [-2.4, 2.4]) {
      k.box(sx - 0.5, 0, 3.3, sx + 0.5, 1.1, 4.1, 0x15171b);
      k.box(sx - 0.42, 1.1, 3.4, sx + 0.42, 1.85, 4.0, 0x1b1e23);
      k.cyl(sx, 0.55, 3.29, 0.34, 0.34, 0.02, 14, 0x0b0c0e, 0);
      k.cyl(sx, 1.5, 3.39, 0.2, 0.2, 0.02, 12, 0x0b0c0e, 0);
    }
    /* bamboo poles + strings of bulbs (a warm rectangle over the dance floor) */
    const PO = [
      [-6, 4.6],
      [6, 4.6],
      [6, -6],
      [-6, -6],
    ];
    for (const [px, pz] of PO) {
      k.cyl(px, 0, pz, 0.07, 0.06, 4.2, 7, 0x9a7a48);
    }
    const cols = [
      [3, 1.6, 0.5],
      [3, 0.8, 0.4],
      [2.4, 2.2, 0.9],
      [3, 1.2, 0.6],
    ];
    for (let i = 0; i < 4; i++) {
      const a = PO[i],
        b = PO[(i + 1) % 4],
        n = 12;
      for (let j = 1; j < n; j++) {
        const t = j / n,
          bx = lerp(a[0], b[0], t),
          bz = lerp(a[1], b[1], t),
          by = 4.05 - Math.sin(t * PI) * 0.7;
        bulbs.at(0, 0, 0, 0);
        bulbs.glow();
        bulbs.box(bx - 0.06, by - 0.12, bz - 0.06, bx + 0.06, by, bz + 0.06, cols[(i + j) % 4]);
      }
    }
    /* tiki torches */
    for (const [px, pz] of [
      [-7.5, 0],
      [7.5, 0],
      [-4, -8],
      [4, -8],
    ]) {
      k.cyl(px, 0, pz, 0.06, 0.05, 1.9, 6, 0x6a4a2a);
      k.cyl(px, 1.85, pz, 0.11, 0.09, 0.22, 8, 0x3a2a1a);
    }
    /* towels + a cooler */
    for (const [tx, tz, c] of [
      [-9, -3, 0x2fb8c6],
      [-9.5, 1.5, 0xffc93d],
      [9, -4, 0xff6a5a],
      [9.6, 2, 0x8f5cff],
    ]) {
      k.box(tx - 0.8, 0, tz - 0.45, tx + 0.8, 0.02, tz + 0.45, c, sh(c, 1.1));
    }
    k.box(8.2, 0, 6, 8.9, 0.5, 6.5, 0x2f7fd6).box(8.18, 0.48, 5.98, 8.92, 0.56, 6.52, 0xf2f2f2);
    const G = k.mesh();
    G.add(bulbs.mesh(false));
    const F = new MK();
    F.at(0, 0, 0);
    F.glow();
    F.cyl(0, 0, 0, 0.1, 0, 0.42, 7, [4, 1.6, 0.35], 0);
    const fg = F.geo(F.e);
    G.hwFl = [];
    for (const [px, pz] of [
      [-7.5, 0],
      [7.5, 0],
      [-4, -8],
      [4, -8],
    ]) {
      const fm = new THREE.Mesh(fg, emat());
      fm.position.set(px, 2.06, pz);
      G.add(fm);
      G.hwFl.push(fm);
    }
    return G;
  }
  async function partyUp(x, zc) {
    const P0 = PARTY;
    P0.on = 1;
    P0.x = x;
    P0.z = zc;
    P0.peds = [];
    P0.objs = [];
    P0.danced = 0;
    P0.round = 0;
    P0.inT = 0;
    P0.blip = {
      x,
      z: zc,
      col: '#ff3d9a',
      ic: '♪',
    };
    BL.add(P0.blip);
    const y = gy(x, zc, 3),
      PM = cached('party', buildParty);
    PM.position.set(x, y, zc);
    PM.rotation.set(0, -PI / 2, 0);
    scene().add(PM);
    P0.objs.push(PM);
    P0.fl = PM.hwFl;
    const ca = Math.cos(-PI / 2),
      sa = Math.sin(-PI / 2);
    P0.beat = new Beat(x + 4, zc, 118, 'party', 240);
    /* the DJ, then dancers on the floor */
    const W = (lx, lz) => [x + lx * ca + lz * sa, zc - lx * sa + lz * ca];
    const [djx, djz] = W(0, 4.7);
    mkPed({
      x: djx,
      z: djz,
      h: -PI / 2 + PI,
      brain: (e, dt) => {
        if (e.state === 'flee') {
          return partyScare();
        }
        standAt(e, dt, djx, djz, djx + 5, djz);
      },
    }).then(e => {
      if (!e) {
        return;
      }
      if (!PARTY.on) {
        return dropPed(e);
      }
      PARTY.peds.push(e);
      gest(e, 'excite');
    });
    const n = lean() ? 3 : 7;
    for (let i = 0; i < n; i++) {
      const a = rnd() * TAU,
        r = 1.2 + rnd() * 3.4,
        [dx, dz] = W(Math.cos(a) * r * 1.3, -1.2 + Math.sin(a) * r);
      mkPed({
        x: dx,
        z: dz,
        h: rnd() * TAU,
        brain: (e, dt) => {
          if (e.state === 'flee') {
            return partyScare();
          }
          e.speed = damp(e.speed, 0, 6, dt);
          e.heading = angDamp(e.heading, Math.atan2(djx - e.pos.x, djz - e.pos.z) + Math.sin(T * 0.7 + i) * 0.6, 1.5, dt);
        },
      }).then(e => {
        if (!e) {
          return;
        }
        if (!PARTY.on) {
          return dropPed(e);
        }
        PARTY.peds.push(e);
        gest(e, rnd() < 0.7 ? 'dance' : 'cheer');
      });
    }
    P0.dj = {
      x: djx,
      z: djz,
    };
    P0.floor = {
      x: W(0, -1)[0],
      z: W(0, -1)[1],
    };
  }
  function partyDown() {
    const P0 = PARTY;
    if (!P0.on) {
      return;
    }
    P0.on = 0;
    BL.delete(P0.blip);
    for (const e of P0.peds) {
      dropPed(e, true);
    }
    P0.peds = [];
    for (const o of P0.objs) {
      kill(o);
    }
    P0.objs = [];
    if (P0.beat) {
      P0.beat.stop();
    }
    P0.beat = null;
  }
  function partyScare() {
    if (PARTY.scared) {
      return;
    }
    PARTY.scared = 1;
    for (const e of PARTY.peds) {
      if (ok(e)) {
        e.brain = null;
        e.role = 'civ';
        e.flee(ppos(), 12);
      }
    }
    PARTY.peds = PARTY.peds.filter(e => !e.alive);
  }
  function partyTick(dt) {
    const h = g.sky.hour,
      p = ppos(),
      P0 = PARTY;
    if (!P0.on) {
      if (!partyHours(h) || T < 5 || !allowedAmb() || P0.scaredDay === DAY) {
        return;
      }
      let best = null,
        bd = 1e9;
      for (const zc of PZ) {
        const d = hyp(505 - p.x, zc - p.z);
        if (d < bd) {
          bd = d;
          best = zc;
        }
      }
      if (bd < 260 && canPed(2)) {
        P0.scared = 0;
        partyUp(505, best).catch(x => {
          err(x);
          partyDown();
        });
      }
      return;
    }
    const d = hyp(P0.x - p.x, P0.z - p.z);
    if (!partyHours(h) || d > 330 || (P0.scared && d > 60)) {
      if (P0.scared) {
        P0.scaredDay = DAY;
      }
      return partyDown();
    }
    if (P0.beat) {
      P0.beat.tick();
    }
    for (let i = 0; i < P0.fl.length; i++) {
      const f = P0.fl[i],
        s = 0.85 + Math.sin(T * 17 + i * 3) * 0.12 + Math.sin(T * 29 + i) * 0.08;
      f.scale.set(s, s * (1 + Math.sin(T * 23 + i) * 0.15), s);
    }
    if (!lean() && d < 60 && rnd() < dt * 6) {
      const f = P0.fl[Math.floor(rnd() * P0.fl.length)];
      if (f) {
        g.fx.add.emit(
          f.getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(0, 0.3, 0)),
          new THREE.Vector3((rnd() - 0.5) * 0.3, 1.4, (rnd() - 0.5) * 0.3),
          0.5,
          0.06,
          0.02,
          [5, 2, 0.5, 1],
          [2, 0.4, 0.1, 0],
          1,
          -1,
        );
      }
    }
    if (onFoot() && P0.floor && hyp(P0.floor.x - p.x, P0.floor.z - p.z) < 6.5) {
      P0.inT += dt;
      if (P0.inT > 5 && !P0.danced) {
        P0.danced = 1;
        award(0, 2, 0, 'Danced at the Sundown Session');
      }
    }
    if (onFoot() && P0.dj && hyp(P0.dj.x - p.x, P0.dj.z - p.z) < 4 && !P0.round) {
      offer(2, 'Buy a round for the beach · $60', () => {
        if (P().money < 60) {
          return g.hud.notify('Not enough cash.');
        }
        P0.round = 1;
        award(-60, 4, 0, 'Bought a round');
        say('The DJ shouts you out. The whole beach cheers.', 3);
        for (const e of P0.peds) {
          if (ok(e) && rnd() < 0.7) {
            gest(e, 'cheer');
          }
        }
        g.audio.play('mission_pass', {
          vol: 0.5,
        });
      });
    }
  }
  /* ---------- fireworks over the bay: Bay Lights ---------- */
  const SHOW = (Lf.show = {
    on: 0,
    t: 0,
    next: 0,
    booms: [],
    day: -1,
  });
  const FWC = [
    [1, 0.25, 0.2],
    [1, 0.75, 0.2],
    [0.3, 0.6, 1],
    [0.35, 1, 0.45],
    [1, 0.35, 0.85],
    [1, 1, 0.95],
    [0.7, 0.4, 1],
    [0.2, 1, 0.95],
  ];
  function showHours(h) {
    return h >= 21 && h < 22.3;
  }
  function showTick(dt) {
    const h = g.sky.hour,
      p = ppos(),
      S0 = SHOW;
    if (!S0.on) {
      if (!showHours(h) || !allowedAmb() || p.x < -420) {
        return;
      }
      S0.on = 1;
      S0.t = 0;
      S0.next = 1.5;
      S0.x = 705;
      S0.z = clamp(p.z, -420, 420);
      S0.blip = {
        x: S0.x,
        z: S0.z,
        col: '#ffd84a',
        ic: '*',
      };
      BL.add(S0.blip);
      S0.m = cached('barge', () => {
        const k = new MK();
        k.at(0, 0, 0, 0);
        k.box(-5, 0, -9, 5, 0.9, 9, 0x2b3036).box(-4, 0.9, -7, 4, 1.5, 7, 0x3a4048);
        k.glow();
        for (let i = -6; i <= 6; i += 3) {
          k.box(-5.1, 1, i - 0.08, -4.95, 1.2, i + 0.08, [3, 2, 0.6]);
        }
        k.glow(false);
        return k.mesh(false);
      });
      S0.m.position.set(S0.x, (HWX.water ? HWX.water.seaY : MAP.seaY) - 0.1, S0.z);
      scene().add(S0.m);
      if (hyp(S0.x - p.x, S0.z - p.z) < 1100) {
        say('<b>Bay Lights</b> tonight: fireworks over the water. Find a spot on the beach.', 6);
        ping();
      }
      S0.rec = {
        rec: [],
      };
      recruitBay(S0);
      return;
    }
    const d = hyp(S0.x - p.x, S0.z - p.z);
    if (!showHours(h) || (!allowedAmb() && d > 200) || p.x < -600) {
      return showDown();
    }
    S0.t += dt;
    S0.next -= dt;
    const fin = h > 22.1;
    if (S0.next <= 0) {
      S0.next = fin ? 0.16 + rnd() * 0.12 : 0.7 + rnd() * 1.1;
      launch(S0, fin);
    }
    for (let i = S0.booms.length - 1; i >= 0; i--) {
      const b = S0.booms[i];
      b.t -= dt;
      if (b.t <= 0) {
        S0.booms.splice(i, 1);
        if (b.k === 'r') {
          burst(S0, b);
        } else {
          thump(b.x, b.y, b.z, b.v);
        }
      }
    }
  }
  function launch(S0, fin) {
    const x = S0.x + (rnd() - 0.5) * 10,
      z = S0.z + (rnd() - 0.5) * 40,
      y0 = (HWX.water ? HWX.water.seaY : MAP.seaY) + 1.5,
      H = 140 + rnd() * 90,
      tr = 2.2 + rnd() * 0.6;
    /* rising trail: a few glowing points pushed up the shot */
    const n = lean() ? 6 : 12;
    for (let i = 0; i < n; i++) {
      g.fx.add.emit(
        new THREE.Vector3(x, y0 + i * 0.4, z),
        new THREE.Vector3((rnd() - 0.5) * 0.6, (H / tr) * (0.92 + i * 0.006), (rnd() - 0.5) * 0.6),
        tr * (0.95 + rnd() * 0.05),
        0.5,
        -0.2,
        [6, 4, 2, 1],
        [2, 1, 0.4, 0],
        0.05,
        0,
      );
    }
    S0.booms.push({
      k: 'r',
      t: tr,
      x,
      y: y0 + H,
      z,
      fin,
      type: pick(fin ? ['peony', 'ring', 'crackle', 'peony'] : ['peony', 'peony', 'ring', 'palm', 'crackle', 'willow']),
    });
  }
  function burst(S0, b) {
    const n0 = lean() ? 60 : b.fin ? 110 : 150,
      c = pick(FWC),
      c2 = pick(FWC),
      p = new THREE.Vector3(b.x, b.y, b.z),
      cam = g.engine.camera.position,
      dd = p.distanceTo(cam),
      sz = clamp(dd / 115, 2, 5);
    const ty = b.type,
      n = ty === 'palm' ? Math.round(n0 * 0.45) : ty === 'crackle' ? Math.round(n0 * 0.8) : n0,
      v0 = ty === 'palm' ? 36 : ty === 'willow' ? 40 : 52;
    let ax = 0,
      az = 1;
    if (ty === 'ring') {
      const a = rnd() * PI;
      ax = Math.cos(a);
      az = Math.sin(a);
    }
    for (let i = 0; i < n; i++) {
      let dx, dy, dz;
      if (ty === 'ring') {
        const a = (i / n) * TAU;
        dx = Math.cos(a) * ax;
        dy = Math.sin(a);
        dz = Math.cos(a) * az;
      } else {
        const u = rnd() * 2 - 1,
          a = rnd() * TAU,
          r = Math.sqrt(1 - u * u);
        dx = r * Math.cos(a);
        dy = u;
        dz = r * Math.sin(a);
      }
      const s = v0 * (ty === 'ring' ? 1 : 0.75 + rnd() * 0.3),
        k = i % 3 === 0 ? c2 : c,
        I = ty === 'crackle' ? 9 : 7,
        lf = ty === 'willow' ? 3.6 : ty === 'palm' ? 2.8 : 1.9 + rnd() * 0.6;
      g.fx.add.emit(
        p,
        new THREE.Vector3(dx * s, dy * s + (ty === 'palm' ? 4 : 0), dz * s),
        lf,
        sz * (ty === 'crackle' ? 0.55 : 1),
        -sz * 0.4,
        [k[0] * I, k[1] * I, k[2] * I, 1],
        ty === 'willow' ? [1.6, 1, 0.3, 0] : [k[0] * 0.8, k[1] * 0.8, k[2] * 0.8, 0],
        ty === 'willow' ? 1.5 : 1,
        ty === 'willow' ? 5 : 3.2,
      );
    }
    g.fx.add.emit(p, new THREE.Vector3(), 0.3, sz * 9, sz * 14, [9, 8, 6, 1], [2, 1.6, 1, 0], 0, 0);
    const d = hyp(b.x - ppos().x, b.z - ppos().z);
    S0.booms.push({
      k: 'b',
      t: d / 343,
      x: b.x,
      y: b.y,
      z: b.z,
      v: ty === 'crackle' ? 0.7 : 1,
    });
  }
  function thump(x, y, z, v) {
    if (g.audio) g.audio.play('firework', { pos: new THREE.Vector3(x, y, z), vol: v });
  }
  function recruitBay(S0) {
    const pr = g.city.promenade;
    if (!pr) {
      return;
    }
    let n = 0;
    for (const q of g.peds.list) {
      if (n >= (lean() ? 3 : 7)) {
        break;
      }
      if (q.role !== 'civ' || !q.alive || q.hw || q.brain || q.hwL || !q.line || (q.state !== 'walk' && q.state !== 'idle')) {
        continue;
      }
      if (hyp(q.pos.x - ppos().x, q.pos.z - ppos().z) > 90) {
        continue;
      }
      q.c.stopGesture(0.3);
      q.state = 'walk';
      q.hw = {
        k: 'watch',
        x: q.pos.x + 0.5,
        z: q.pos.z,
        cx: S0.x,
        cz: S0.z,
        t: 70,
      };
      S0.rec.rec.push(q);
      n++;
    }
  }
  function showDown() {
    const S0 = SHOW;
    if (!S0.on) {
      return;
    }
    S0.on = 0;
    BL.delete(S0.blip);
    kill(S0.m);
    S0.m = null;
    S0.booms = [];
    for (const q of S0.rec ? S0.rec.rec : []) {
      if (q.hw && q.hw.k === 'watch') {
        q.hw.t = 0.5 + rnd() * 2;
      }
    }
    S0.rec = null;
  }
  /* ---------- street food trucks ---------- */
  const FT_SPOTS = [
    {
      name: 'TACO DEL SOL',
      x: 421,
      z: -34,
      yaw: -PI / 2,
      item: 'a fish taco',
      price: 12,
      hp: 30,
      c: [0xff6a3d, 0xffd23d],
      sign: '#ff6a3d',
    },
    {
      name: 'MANGO ICE',
      x: 421,
      z: 252,
      yaw: -PI / 2,
      item: 'a mango ice',
      price: 8,
      hp: 20,
      c: [0x2fc6b8, 0xfff1d6],
      sign: '#21a79a',
    },
    {
      name: 'FRITURA ROSA',
      x: -249,
      z: -216,
      yaw: 0,
      item: 'conch fritters',
      price: 14,
      hp: 35,
      c: [0xff7aa8, 0xfff0f4],
      sign: '#e0457a',
    },
    {
      name: 'CUBANO CART',
      x: 92,
      z: 176,
      yaw: 0,
      item: 'a pressed sandwich',
      price: 15,
      hp: 40,
      c: [0x3d7cff, 0xfff4dc],
      sign: '#2a5fcf',
    },
  ];
  function truckMesh(S) {
    const k = new MK(),
      c = S.c[0],
      c2 = S.c[1];
    k.at(S.x, gy(S.x, S.z, 3), S.z, S.yaw); /* local: length along x, window on +z side */
    k.box(-2.9, 0.55, -1.12, 1.6, 2.95, 1.12, c2);
    k.box(-2.92, 0.55, -1.14, 1.62, 1.05, 1.14, c);
    k.box(-2.92, 2.6, -1.14, 1.62, 2.95, 1.14, c); /* body with colour bands */
    k.box(1.6, 0.55, -1.08, 2.95, 2.05, 1.08, c);
    k.box(2.2, 1.35, -1.02, 2.96, 1.95, 1.02, 0x1a2230);
    k.box(2.95, 0.55, -1.0, 3.05, 1.0, 1.0, 0xb8bcc2); /* cab + windscreen + bumper */
    k.glow();
    k.box(2.97, 0.8, -0.95, 3.0, 0.95, -0.7, [2.2, 2.2, 1.8]);
    k.box(2.97, 0.8, 0.7, 3.0, 0.95, 0.95, [2.2, 2.2, 1.8]);
    k.glow(false);
    for (const wx of [-2.0, 2.2]) {
      for (const wz of [-1.0, 1.0]) {
        k.cylx(wx - 0.01, wx + 0.01, 0.42, wz, 0.42, 10, 0x16181b);
        k.box(wx - 0.2, 0.3, wz - 0.13, wx + 0.2, 0.54, wz + 0.13, 0x16181b);
      }
    }
    k.box(-2.4, 1.1, 1.1, 0.9, 2.3, 1.14, 0x1b1e22);
    k.box(-2.4, 1.05, 1.12, 0.9, 1.12, 1.5, 0xc9ced4); /* serving hatch + counter */
    k.awning(-2.55, 1.05, 1.14, 2.2, 2.55, 2.25, [c, c2], 8);
    k.box(-2.5, 2.25, 2.15, -2.45, 2.27, 2.2, 0x888888);
    k.box(-0.6, 2.95, -0.3, 0.6, 3.5, 0.3, 0x22262c); /* roof sign box */
    k.glow();
    k.box(-2.3, 2.2, 1.15, 0.8, 2.24, 1.17, [2.4, 2, 1.2]);
    k.glow(false);
    /* parasol + two stools on the customers' side */
    k.cyl(2.0, 0, 3.9, 0.03, 0.03, 2.2, 6, 0xdddddd);
    k.cyl(2.0, 2.0, 3.9, 1.25, 0.02, 0.42, 12, c, 0);
    k.cyl(2.0, 0, 3.9, 0.4, 0.4, 0.72, 12, 0xf2f2f2);
    for (const sx of [1.3, 2.7]) {
      k.cyl(sx, 0, 3.9, 0.16, 0.16, 0.46, 8, c);
    }
    const G = k.mesh();
    try {
      const cv = document.createElement('canvas');
      cv.width = 256;
      cv.height = 64;
      const x = cv.getContext('2d');
      x.fillStyle = S.sign;
      x.fillRect(0, 0, 256, 64);
      x.fillStyle = '#fff';
      x.font = '400 40px Anton,Impact,sans-serif';
      x.textAlign = 'center';
      x.textBaseline = 'middle';
      x.fillText(S.name, 128, 34);
      const tx = new THREE.CanvasTexture(cv);
      tx.colorSpace = THREE.SRGBColorSpace;
      const sm = new THREE.Mesh(
        new THREE.PlaneGeometry(2.3, 0.56),
        new THREE.MeshBasicMaterial({
          map: tx,
          toneMapped: false,
        }),
      );
      sm.position.set(0, 3.22, 0.31);
      const H = new THREE.Group();
      H.position.set(S.x, gy(S.x, S.z, 3), S.z);
      H.rotation.y = S.yaw;
      H.add(sm);
      const sm2 = sm.clone();
      sm2.rotation.y = PI;
      sm2.position.z = -0.31;
      H.add(sm2);
      H.hwOwn = 1;
      H.hwTex = tx;
      G.hwSign = H;
    } catch (x) {
      err(x);
    }
    return G;
  }
  function truckTick(dt) {
    const h = g.sky.hour,
      p = ppos(),
      open = h >= 7 && h < 23.5;
    for (const S of FT_SPOTS) {
      const d = hyp(S.x - p.x, S.z - p.z);
      if (!S.m) {
        if (open && d < 150 && allowedAmb()) {
          S.m = cached('truck' + S.name, () => truckMesh(S));
          scene().add(S.m);
          if (S.m.hwSign) {
            scene().add(S.m.hwSign);
          }
          S.q = [];
          S.qT = 0;
          S.cd = 0;
          const c = Math.cos(S.yaw),
            s = Math.sin(S.yaw);
          S.wx = S.x + -0.8 * c + 2.2 * s;
          S.wz = S.z - -0.8 * s + 2.2 * c;
          S.ux = s;
          S.uz = c;
          S.lx = c;
          S.lz = -s;
        }
        continue;
      }
      if (!open || d > 220) {
        kill(S.m);
        if (S.m.hwSign) {
          S.m.hwSign.hwTex.dispose();
          S.m.hwSign.removeFromParent();
        }
        S.m = null;
        for (const e of S.q) {
          dropPed(e, true);
        }
        S.q = [];
        continue;
      }
      /* queue: people line up away from the hatch; the one at the front is served then wanders off */
      S.q = S.q.filter(e => ok(e) && e.brain);
      const want = d < (lean() ? 55 : 90) ? (lean() ? 2 : 3) : 0;
      if (S.q.length < want && !S.pend && canPed() && (S.qT -= dt) <= 0) {
        S.qT = 4;
        const i = S.q.length,
          qx = S.wx + S.ux * (1.1 + i * 1.0) - S.lx * 0.6 * (i % 2),
          qz = S.wz + S.uz * (1.1 + i * 1.0) - S.lz * 0.6 * (i % 2),
          sx = qx + S.lx * 9,
          sz = qz + S.lz * 9,
          sp =
            seen(sx, 1, sz, 50) && d < 50
              ? {
                  x: qx + S.ux * 6,
                  z: qz + S.uz * 6,
                }
              : {
                  x: sx,
                  z: sz,
                };
        S.pend = 1;
        mkPed({
          x: sp.x,
          z: sp.z,
          h: 0,
          join: 1,
          brain: (e, dt) => queueBrain(S, e, dt),
        }).then(e => {
          S.pend = 0;
          if (e) {
            if (S.m) {
              S.q.push(e);
            } else {
              dropPed(e);
            }
          }
        });
      }
      S.srvT = (S.srvT || 0) + dt;
      if (S.q.length && S.srvT > 11 + rnd() * 4) {
        S.srvT = 0;
        const e = S.q.shift();
        e.c.stopGesture(0.3);
        dropPed(e, true);
      }
      if (onFoot() && hyp(S.wx - p.x, S.wz - p.z) < 2.6 && (S.cd -= dt) <= 0) {
        offer(hyp(S.wx - p.x, S.wz - p.z), `Buy ${S.item} · $${S.price}`, () => {
          const pl = P();
          if (pl.money < S.price) {
            return g.hud.notify('Not enough cash.');
          }
          if (pl.health >= 100) {
            return g.hud.notify('You are not hungry: your health is full.');
          }
          S.cd = 3;
          award(-S.price, 0, 0, `${S.name}:`);
          pl.health = Math.min(100, pl.health + S.hp);
          bump('food');
          g.audio.play('pickup', {
            vol: 0.5,
          });
          g.hud.notify(`You grab ${S.item}. +${S.hp} health`);
        });
      }
    }
  }
  function queueBrain(S, e, dt) {
    if (e.state === 'flee') {
      e.brain = null;
      e.role = 'civ';
      g.peds.assignNearestRing(e);
      return;
    }
    const i = S.q.indexOf(e);
    if (i < 0) {
      return;
    }
    const qx = S.wx + S.ux * (1.1 + i * 1.0) - S.lx * 0.35 * (i % 2),
      qz = S.wz + S.uz * (1.1 + i * 1.0) - S.lz * 0.35 * (i % 2);
    const d = standAt(e, dt, qx, qz, S.wx, S.wz, 1.3);
    if (d < 0.4 && !e.qg) {
      e.qg = 1;
      if (i === 0) {
        gest(e, 'talk');
      } else {
        if (rnd() < 0.5) {
          gest(e, 'phone');
        }
      }
    }
  }
  /* ---------- market days: striped stalls with produce ---------- */
  const MK_SPOTS = [
    {
      name: 'Solana Sunday Market',
      x: 424,
      z: 300,
      yaw: -PI / 2,
      n: 5,
    },
    {
      name: 'Cypress Plaza Market',
      x: -549,
      z: -694,
      yaw: 0,
      n: 5,
    },
  ];
  const PROD = [
    ['mangoes', 0xffb52e],
    ['limes', 0x7ad13a],
    ['papayas', 0xff7a3d],
    ['coconuts', 0x7a5634],
    ['guavas', 0xff6f8f],
    ['plantains', 0xe8d24a],
  ];
  function stallMesh(M) {
    const k = new MK(),
      cols = [
        [0xff6a5a, 0xfff1e0],
        [0x2fc6b8, 0xfff1e0],
        [0xffc23d, 0xfff1e0],
        [0x6f7dff, 0xfff1e0],
        [0x5ac26a, 0xfff1e0],
      ];
    M.st = [];
    const c = Math.cos(M.yaw),
      s = Math.sin(M.yaw),
      y = gy(M.x, M.z, 3);
    for (let i = 0; i < M.n; i++) {
      const ox = (i - (M.n - 1) / 2) * 3.3;
      k.at(M.x + ox * c, y, M.z - ox * s, M.yaw);
      const cc = cols[i % cols.length];
      for (const [px, pz] of [
        [-1.3, -0.9],
        [1.3, -0.9],
        [-1.3, 0.9],
        [1.3, 0.9],
      ]) {
        k.cyl(px, 0, pz, 0.035, 0.035, 2.25, 6, 0xdedede);
      }
      k.awning(-1.4, 1.4, -1.05, 1.15, 2.55, 2.25, cc, 7);
      k.box(-1.25, 0, 0.2, 1.25, 0.82, 0.95, 0x8a6a44);
      k.box(-1.3, 0.82, 0.15, 1.3, 0.86, 1.0, 0xa8845a);
      const pr = PROD[(i + M.n) % PROD.length],
        pr2 = PROD[(i + 2) % PROD.length];
      for (let j = 0; j < 4; j++) {
        const bx = -1.0 + j * 0.66;
        k.box(bx - 0.26, 0.86, 0.3, bx + 0.26, 1.0, 0.85, 0x7a5a36);
        const pc = j % 2 ? pr[1] : pr2[1];
        for (let q = 0; q < 3; q++) {
          k.cyl(bx - 0.15 + q * 0.15, 1.0, 0.45 + (q % 2) * 0.2, 0.075, 0.07, 0.11, 6, pc);
        }
      }
      k.box(-0.6, 2.0, 0.92, 0.6, 2.3, 0.95, 0xf4efe6);
      M.st.push({
        x: M.x + ox * c + 0.0 * s + 1.9 * s,
        z: M.z - ox * s + 1.9 * c,
        prod: pr,
      });
    }
    return k.mesh();
  }
  function marketTick(dt) {
    const h = g.sky.hour,
      p = ppos(),
      open = h >= 8 && h < 16;
    for (const M of MK_SPOTS) {
      const d = hyp(M.x - p.x, M.z - p.z);
      if (!M.m) {
        if (open && d < 160 && allowedAmb()) {
          M.m = cached('stall' + M.name, () => stallMesh(M));
          scene().add(M.m);
          M.sh = [];
          M.cd = 0;
          M.blip = {
            x: M.x,
            z: M.z,
            col: '#5ac26a',
            ic: 'M',
          };
          BL.add(M.blip);
        }
        continue;
      }
      if (!open || d > 230) {
        kill(M.m);
        M.m = null;
        for (const e of M.sh) {
          dropPed(e, true);
        }
        M.sh = [];
        BL.delete(M.blip);
        continue;
      }
      M.sh = M.sh.filter(e => ok(e) && e.brain);
      const want = d < (lean() ? 60 : 100) ? (lean() ? 1 : 4) : 0;
      if (M.sh.length < want && !M.pend && canPed() && (M.askT = (M.askT || 0) - dt) <= 0) {
        M.askT = 1.2;
        const st = pick(M.st),
          sx = st.x + (rnd() - 0.5) * 2,
          sz = st.z + (rnd() - 0.5) * 2;
        M.pend = 1;
        mkPed({
          x: sx,
          z: sz,
          h: 0,
          join: 1,
          brain: (e, dt) => shopBrain(M, e, dt),
        }).then(e => {
          M.pend = 0;
          if (e) {
            if (M.m) {
              M.sh.push(e);
            } else {
              dropPed(e);
            }
          }
        });
      }
      for (const st of M.st) {
        const sd = hyp(st.x - p.x, st.z - p.z);
        if (onFoot() && sd < 1.9 && (M.cd -= dt) <= 0) {
          offer(sd, `Buy ${st.prod[0]} · $6`, () => {
            const pl = P();
            if (pl.money < 6) {
              return g.hud.notify('Not enough cash.');
            }
            if (pl.health >= 100) {
              return g.hud.notify('You are not hungry: your health is full.');
            }
            M.cd = 2;
            award(-6, 0, 0, 'Market:');
            pl.health = Math.min(100, pl.health + 12);
            bump('food');
            g.audio.play('pickup', {
              vol: 0.4,
            });
            g.hud.notify(`A bag of ${st.prod[0]}. +12 health`);
          });
        }
      }
    }
  }
  function shopBrain(M, e, dt) {
    if (e.state === 'flee') {
      e.brain = null;
      e.role = 'civ';
      g.peds.assignNearestRing(e);
      return;
    }
    if (!e.tg || (e.tw <= 0 && e.at)) {
      e.tg = pick(M.st);
      e.at = 0;
      e.tw = 4 + rnd() * 6;
      e.c.stopGesture(0.4);
      if (++e.vis > 4) {
        const i = M.sh.indexOf(e);
        if (i >= 0) {
          M.sh.splice(i, 1);
        }
        dropPed(e, true);
        return;
      }
    }
    e.vis = e.vis || 1;
    const c = Math.cos(M.yaw),
      s = Math.sin(M.yaw),
      d = standAt(e, dt, e.tg.x + (e.ox ?? (e.ox = (rnd() - 0.5) * 1.6)) * c, e.tg.z - e.ox * s, e.tg.x - 1.9 * s, e.tg.z - 1.9 * c, 1.1);
    if (d < 0.4) {
      if (!e.at) {
        e.at = 1;
        if (rnd() < 0.5) {
          gest(e, 'talk');
        }
      }
      e.tw -= dt;
    }
  }
  /* ---------- birds: gull flocks over the beach, pigeons that scatter ---------- */
  const BD = (Lf.birds = {
    n: 0,
    list: [],
    im: null,
    flocks: [],
    scat: 0,
  });
  function birdGeo() {
    const b = new MK();
    b.at(0, 0, 0); /* body along +z */
    b.tri([0, 0.05, 0.24], [-0.085, 0, 0], [0, 0.1, 0], [-1, 0.4, 0], 0xf2f2ee);
    b.tri([0, 0.05, 0.24], [0, 0.1, 0], [0.085, 0, 0], [1, 0.4, 0], 0xf2f2ee);
    b.tri([0, 0.05, 0.24], [0.085, 0, 0], [0, -0.07, 0], [1, -0.4, 0], 0xd8d8d2);
    b.tri([0, 0.05, 0.24], [0, -0.07, 0], [-0.085, 0, 0], [-1, -0.4, 0], 0xd8d8d2);
    b.tri([0, 0.1, 0], [-0.085, 0, 0], [0, 0.02, -0.26], [-1, 0.4, 0], 0xf2f2ee);
    b.tri([0.085, 0, 0], [0, 0.1, 0], [0, 0.02, -0.26], [1, 0.4, 0], 0xf2f2ee);
    b.tri([-0.085, 0, 0], [0, -0.07, 0], [0, 0.02, -0.26], [-1, -0.4, 0], 0xd8d8d2);
    b.tri([0, -0.07, 0], [0.085, 0, 0], [0, 0.02, -0.26], [1, -0.4, 0], 0xd8d8d2);
    b.tri([0, 0.04, 0.24], [-0.015, 0.03, 0.31], [0.015, 0.03, 0.31], [0, 1, 0], 0xf0b030);
    b.tri([-0.04, -0.04, -0.22], [0.04, -0.04, -0.22], [0, 0.0, -0.34], [0, 1, 0], 0x8a8a86);
    const w = s => {
      const k = new MK();
      k.at(0, 0, 0);
      k.quad([0, 0, 0.08], [s * 0.24, 0.01, 0.07], [s * 0.24, 0.01, -0.07], [0, 0, -0.06], [0, 1, 0], 0xe4e4e0);
      k.quad([s * 0.24, 0.01, 0.07], [s * 0.5, 0, 0.02], [s * 0.5, 0, -0.06], [s * 0.24, 0.01, -0.07], [0, 1, 0], 0x9a9c9e);
      k.quad([0, 0, -0.06], [s * 0.24, 0.01, -0.07], [s * 0.24, 0.01, 0.07], [0, 0, 0.08], [0, -1, 0], 0xcfcfcb);
      k.quad([s * 0.24, 0.01, -0.07], [s * 0.5, 0, -0.06], [s * 0.5, 0, 0.02], [s * 0.24, 0.01, 0.07], [0, -1, 0], 0x8a8c8e);
      return k.geo(k.s);
    };
    return [b.geo(b.s), w(-1), w(1)];
  }
  function birdsInit() {
    const N = lean() ? 26 : 52,
      [gb, gl, gr] = birdGeo(),
      m = vmat();
    BD.im = [gb, gl, gr].map(G => {
      const im = new THREE.InstancedMesh(G, m, N);
      im.count = 0;
      im.frustumCulled = false;
      im.castShadow = false;
      if (im.instanceMatrix.setUsage) {
        im.instanceMatrix.setUsage(35048);
      }
      scene().add(im);
      return im;
    });
    BD.N = N;
    const C0 = new THREE.Color(1, 1, 1);
    for (const im of BD.im) {
      for (let i = 0; i < N; i++) {
        im.setColorAt(i, C0);
      }
    }
    BD.M = new THREE.Matrix4();
    BD.W = new THREE.Matrix4();
    BD.Q = new THREE.Quaternion();
    BD.E = new THREE.Vector3(1, 1, 1);
    BD.V = new THREE.Vector3();
  }
  function addBird(o) {
    if (BD.list.length >= BD.N) {
      return null;
    }
    const b = {
      x: o.x,
      y: o.y,
      z: o.z,
      vx: 0,
      vy: 0,
      vz: 0,
      yaw: o.yaw ?? rnd() * TAU,
      pitch: 0,
      roll: 0,
      mode: o.mode,
      sp: o.sp,
      s: o.s || 1,
      ph: rnd() * TAU,
      fl: o.fl,
      t: 0,
      a: o.a ?? rnd() * TAU,
      r: o.r || 30,
      h: o.h || 20,
      hop: 0,
      peck: rnd() * 3,
    };
    BD.list.push(b);
    BD.dirty = 1;
    return b;
  }
  function scatter(x, z, R) {
    for (const b of BD.list) {
      if (b.mode === 'ground' && hyp(b.x - x, b.z - z) < R) {
        b.mode = 'flee';
        b.t = 0;
        const a = Math.atan2(b.x - x, b.z - z) + (rnd() - 0.5) * 1.2,
          s = 4.5 + rnd() * 3;
        b.vx = Math.sin(a) * s;
        b.vz = Math.cos(a) * s;
        b.vy = 4 + rnd() * 2.5;
        b.yaw = a;
        BD.scat++;
      }
    }
  }
  Lf.scatter = scatter;
  function birdsTick(dt) {
    if (!BD.im) {
      birdsInit();
    }
    const p = ppos(),
      pl = P(),
      h = g.sky.hour,
      day = h > 6.2 && h < 19.8,
      amb = allowedAmb();
    /* gull flocks circle the shoreline near you by day */
    const nearSea = p.x > 180 && amb && day,
      wantF = nearSea ? (lean() ? 1 : 2) : 0;
    BD.flocks = BD.flocks.filter(f => f.on);
    if (BD.flocks.length < wantF && (BD.fT = (BD.fT || 0) - dt) <= 0) {
      BD.fT = 6;
      const f = {
        on: 1,
        cx: clamp(p.x + 120 + rnd() * 160, 470, 720),
        cz: p.z + (rnd() - 0.5) * 260,
        b: [],
      };
      const n = lean() ? 6 : 8;
      for (let i = 0; i < n; i++) {
        const b = addBird({
          x: f.cx,
          y: 24,
          z: f.cz,
          mode: 'circ',
          sp: 0,
          s: 1.15 + rnd() * 0.25,
          fl: f,
          a: rnd() * TAU,
          r: 22 + rnd() * 26,
          h: 16 + rnd() * 22,
        });
        if (b) {
          f.b.push(b);
        }
      }
      BD.flocks.push(f);
    }
    for (const f of BD.flocks) {
      if (!nearSea || hyp(f.cx - p.x, f.cz - p.z) > 520) {
        f.on = 0;
        for (const b of f.b) {
          b.dead = 1;
        }
      } else {
        f.cx += (clamp(p.x + 150, 470, 720) - f.cx) * dt * 0.02;
        f.cz += (p.z - f.cz) * dt * 0.015;
      }
    }
    /* pigeons on city pavements, gulls loafing on the sand: they scatter when you get close */
    const gr = BD.list.filter(b => b.mode === 'ground'),
      onSand = p.x > 440 && p.x < 590;
    BD.gT = (BD.gT || 0) - dt;
    if (BD.gT <= 0 && amb && pl.state === 'foot' && day && gr.length < (lean() ? 6 : 10)) {
      BD.gT = 9 + rnd() * 6;
      let sp = null;
      if (onSand) {
        const x = clamp(p.x + (rnd() - 0.5) * 30, 450, 575),
          zz = p.z + (rnd() < 0.5 ? 1 : -1) * (16 + rnd() * 20);
        sp = {
          x,
          z: zz,
          y: gy(x, zz, 2),
          sand: 1,
        };
      } else {
        sp = walkSpot(14, 38, {});
      }
      if (sp && !seen(sp.x, sp.y, sp.z, 22)) {
        const n = lean() ? 5 : 8;
        for (let i = 0; i < n; i++) {
          const a = rnd() * TAU,
            r = rnd() * 2.2,
            bx = sp.x + Math.cos(a) * r,
            bz = sp.z + Math.sin(a) * r;
          addBird({
            x: bx,
            y: (sp.sand ? gy(bx, bz, 2) : sp.y) + 0.02,
            z: bz,
            mode: 'ground',
            sp: sp.sand ? 0 : 1,
            s: sp.sand ? 1.05 : 0.62,
          });
        }
      }
    }
    if (gr.length) {
      const fast = pl.state === 'car' && pl.vehicle && Math.abs(pl.vehicle.speed) > 6,
        run = pl.state === 'foot' && hyp(pl.vel.x, pl.vel.z) > 4;
      for (const b of gr) {
        const d = hyp(b.x - p.x, b.z - p.z);
        if (d < (fast ? 9 : run ? 7 : 3.6)) {
          scatter(b.x, b.z, 5);
          break;
        }
        if (d > 90) {
          b.dead = 1;
        }
      }
    }
    /* integrate */
    const im = BD.im,
      M = BD.M,
      W = BD.W,
      Q = BD.Q,
      E = BD.E,
      V = BD.V;
    let n = 0;
    const cp = g.engine.camera.position;
    for (let i = BD.list.length - 1; i >= 0; i--) {
      const b = BD.list[i];
      b.t += dt;
      if (b.dead) {
        BD.list.splice(i, 1);
        continue;
      }
      let flap = 0;
      if (b.mode === 'circ') {
        const f = b.fl,
          w = (b.sp === 0 ? 0.32 : 0.5) / (b.r / 30);
        b.a += w * dt;
        const tx = f.cx + Math.cos(b.a) * b.r,
          tz = f.cz + Math.sin(b.a) * b.r,
          ty = b.h + Math.sin(b.t * 0.4 + b.ph) * 3;
        b.vx = (tx - b.x) * 1.6;
        b.vz = (tz - b.z) * 1.6;
        b.vy = (ty - b.y) * 1.2;
        b.yaw = Math.atan2(-Math.sin(b.a), Math.cos(b.a));
        b.roll = damp(b.roll, -0.45, 2, dt);
        flap = Math.sin(b.t * 0.9 + b.ph) > 0.6 ? 1 : 0;
      } else if (b.mode === 'flee') {
        b.vy = damp(b.vy, b.t < 1.5 ? 3 : 1.2, 1.5, dt);
        b.roll = damp(b.roll, 0, 3, dt);
        flap = 1;
        if (b.t > 7 || (hyp(b.x - p.x, b.z - p.z) > 70 && !seen(b.x, b.y, b.z))) {
          b.dead = 1;
        }
      } else {
        /* ground: peck and shuffle */ b.peck -= dt;
        if (b.peck <= 0) {
          b.peck = 0.4 + rnd() * 1.6;
          b.hop = rnd() < 0.3 ? 0.25 : 0;
          b.yaw += (rnd() - 0.5) * 1.5;
        }
        b.pitch = Math.max(0, Math.sin(b.t * 9 + b.ph)) * 0.5 * (b.peck > 1 ? 0 : 1);
        if (b.hop > 0) {
          b.hop -= dt;
          b.x += Math.sin(b.yaw) * dt * 0.8;
          b.z += Math.cos(b.yaw) * dt * 0.8;
        }
        b.vx = b.vy = b.vz = 0;
      }
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.z += b.vz * dt;
      if (b.mode !== 'ground') {
        b.pitch = damp(b.pitch, -Math.atan2(b.vy, hyp(b.vx, b.vz) + 0.1) * 0.6, 3, dt);
      }
      if (n >= BD.N) {
        continue;
      }
      const far = hyp(b.x - cp.x, b.y - cp.y, b.z - cp.z);
      if (far > 420) {
        continue;
      }
      Q.setFromEuler((BD.eu || (BD.eu = new THREE.Euler(0, 0, 0, 'YXZ'))).set(b.pitch, b.yaw, b.roll, 'YXZ'));
      V.set(b.x, b.y, b.z);
      E.setScalar(b.s);
      M.compose(V, Q, E);
      im[0].setMatrixAt(n, M);
      const fa = flap ? Math.sin(b.t * (b.sp ? 16 : 9) + b.ph) * 0.75 : 0.08 + Math.sin(b.t * 1.3 + b.ph) * 0.06;
      for (const sd of [1, 2]) {
        W.makeRotationZ((sd === 1 ? 1 : -1) * (b.mode === 'ground' ? -0.15 : fa));
        if (b.mode === 'ground') {
          W.multiply(BD.FS || (BD.FS = new THREE.Matrix4().makeScale(0.3, 1, 0.8)));
        }
        W.premultiply(M);
        im[sd].setMatrixAt(n, W);
      }
      const SPc = BD.spc || (BD.spc = new Int8Array(BD.N).fill(-1));
      if (SPc[n] !== b.sp) {
        SPc[n] = b.sp;
        const c = b.sp ? BD.pc || (BD.pc = new THREE.Color(0.62, 0.66, 0.74)) : BD.gc || (BD.gc = new THREE.Color(1, 1, 1));
        for (const k of im) {
          k.setColorAt(n, c);
          k.instanceColor.needsUpdate = true;
        }
      }
      n++;
    }
    for (const k of im) {
      k.count = n;
      if (n || BD.n) {
        k.instanceMatrix.needsUpdate = true;
      }
    }
    BD.n = n;
  }
  /* ---------- dogs out for a walk ---------- */
  const DG = (Lf.dogs = {
    list: [],
    geo: null,
    mats: [],
  });
  function dogParts() {
    if (DG.geo) {
      return DG.geo;
    }
    const mk = f => {
      const k = new MK();
      k.at(0, 0, 0);
      f(k);
      return k.geo(k.s);
    };
    DG.geo = {
      body: mk(k => {
        k.cylz(0, 0, -0.3, 0.28, 0.12, 0.115, 8, 0xffffff, 1.05);
        k.cylz(0, -0.01, 0.24, 0.33, 0.115, 0.07, 8, 0xf0f0f0);
        k.cylz(0, 0.0, -0.36, -0.29, 0.06, 0.12, 8, 0xf4f4f4);
      }),
      head: mk(k => {
        k.cylz(0, 0.01, -0.08, 0.1, 0.09, 0.095, 8, 0xffffff);
        k.cylz(0, -0.03, 0.09, 0.25, 0.06, 0.045, 8, 0xf2f2f2);
        k.box(-0.025, -0.015, 0.245, 0.025, 0.02, 0.265, 0x151515);
        k.at(-0.065, 0.06, -0.02, 0);
        k.prism(
          [
            [-0.03, 0],
            [0.03, 0],
            [0, 0.12],
          ],
          -0.025,
          0.025,
          0xdddddd,
        );
        k.at(0.065, 0.06, -0.02, 0);
        k.prism(
          [
            [-0.03, 0],
            [0.03, 0],
            [0, 0.12],
          ],
          -0.025,
          0.025,
          0xdddddd,
        );
        k.at(0, 0, 0, 0);
        k.cylz(0, -0.05, -0.06, -0.01, 0.1, 0.1, 8, 0xc0302a);
      }),
      leg: mk(k => {
        k.cyl(0, -0.28, 0, 0.03, 0.04, 0.28, 6, 0xffffff);
        k.cylz(0, -0.3, -0.03, 0.06, 0.035, 0.035, 6, 0xe0e0e0);
      }),
      tail: mk(k => {
        k.cylz(0, 0, -0.24, 0, 0.012, 0.03, 6, 0xffffff);
      }),
    };
    for (const c of [0xc9a06a, 0x2b2622, 0xe8e2d6, 0x8a5a32, 0x6b6e74]) {
      DG.mats.push(
        (() => {
          const m = new THREE.MeshStandardMaterial({
            color: c,
            vertexColors: true,
            roughness: 0.9,
          });
          try {
            g.world.setupMaterial(m);
          } catch (e) {}
          return m;
        })(),
      );
    }
    return DG.geo;
  }
  function mkDog(o) {
    const G = dogParts(),
      m = pick(DG.mats),
      root = new THREE.Group(),
      s = o.big ? 1.25 : o.small ? 0.72 : 1;
    const add = (geo, x, y, z, par = root) => {
      const q = new THREE.Mesh(geo, m);
      q.position.set(x, y, z);
      q.castShadow = !lean();
      par.add(q);
      return q;
    };
    const body = add(G.body, 0, 0.42, 0),
      head = new THREE.Group();
    head.position.set(0, 0.56, 0.32);
    root.add(head);
    add(G.head, 0, 0, 0, head);
    const legs = [
        [-0.08, 0.3, 0.24],
        [0.08, 0.3, 0.24],
        [-0.08, 0.3, -0.24],
        [0.08, 0.3, -0.24],
      ].map(a => add(G.leg, ...a)),
      tail = add(G.tail, 0, 0.5, -0.3);
    tail.rotation.x = -0.6;
    root.scale.setScalar(s);
    scene().add(root);
    const lg = new THREE.BufferGeometry();
    lg.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(6), 3));
    const leash = new THREE.LineSegments(
      lg,
      DG.lm ||
        (DG.lm = new THREE.LineBasicMaterial({
          color: 0x1a1a1a,
        })),
    );
    leash.frustumCulled = false;
    scene().add(leash);
    return {
      root,
      body,
      head,
      legs,
      tail,
      leash,
      s,
      ph: rnd() * TAU,
      x: o.x,
      z: o.z,
      yaw: 0,
      sp: 0,
      own: o.own,
      side: rnd() < 0.5 ? 1 : -1,
      barkT: 0,
      sit: 0,
    };
  }
  function dropDog(d) {
    d.root.removeFromParent();
    d.leash.removeFromParent();
    d.leash.geometry.dispose();
    if (d.own && d.own.hwDog === d) {
      d.own.hwDog = null;
    }
  }
  const HV = new THREE.Vector3();
  function dogsTick(dt) {
    const cap = allowedAmb() ? (lean() ? 1 : 3) : 0,
      p = ppos(),
      h = g.sky.hour;
    DG.t = (DG.t || 0) - dt;
    if (DG.list.length < cap && DG.t <= 0 && h > 6.5 && h < 22.5) {
      DG.t = 2.5;
      for (const q of g.peds.list) {
        if (q.role !== 'civ' || !q.alive || q.hw || q.brain || q.hwL || q.hwDog || q.state !== 'walk' || !(q.ring || (q.line && !q.line.beach))) {
          continue;
        }
        const d = hyp(q.pos.x - p.x, q.pos.z - p.z);
        if (d < 16 || d > 60 || seen(q.pos.x, 1, q.pos.z, 30)) {
          continue;
        }
        const D = mkDog({
          x: q.pos.x,
          z: q.pos.z,
          own: q,
          big: rnd() < 0.3,
          small: rnd() < 0.3,
        });
        q.hwDog = D;
        q.want = Math.min(q.want, 1.2);
        DG.list.push(D);
        break;
      }
    }
    for (let i = DG.list.length - 1; i >= 0; i--) {
      const D = DG.list[i],
        o = D.own,
        alive = o && o.alive && g.peds.list.indexOf(o) >= 0 && o.state !== 'down';
      if (!alive || D.lone) {
        D.lone = (D.lone || 0) + dt;
        if ((D.lone > 4 && !seen(D.x, 0.4, D.z, 50)) || D.lone > 20) {
          dropDog(D);
          DG.list.splice(i, 1);
          continue;
        }
      } else if (hyp(o.pos.x - p.x, o.pos.z - p.z) > 100) {
        dropDog(D);
        DG.list.splice(i, 1);
        continue;
      }
      let tx = D.x,
        tz = D.z,
        run = 0;
      if (alive) {
        const hh = o.heading,
          fx = Math.sin(hh),
          fz = Math.cos(hh);
        tx = o.pos.x + fz * 0.75 * D.side + fx * 0.55;
        tz = o.pos.z - fx * 0.75 * D.side + fz * 0.55;
        run = o.state === 'flee';
      }
      const dx = tx - D.x,
        dz = tz - D.z,
        dd = hyp(dx, dz),
        want = dd > 0.2 ? clamp(dd * 2.2, 0, run ? 6.5 : 2.6) : 0;
      D.sp = damp(D.sp, want, 6, dt);
      if (dd > 0.05) {
        D.yaw = angDamp(D.yaw, Math.atan2(dx, dz), 8, dt);
      }
      D.x += Math.sin(D.yaw) * D.sp * dt;
      D.z += Math.cos(D.yaw) * D.sp * dt;
      if ((D.gk = (D.gk || 0) + 1) % 6 === 1 || D.gy === undefined) {
        D.gy = gy(D.x, D.z, alive ? o.pos.y + 1 : 2);
      }
      D.root.position.set(D.x, alive ? Math.max(o.pos.y, D.gy) : D.gy, D.z);
      D.root.rotation.y = D.yaw;
      const cd = hyp(D.x - g.engine.camera.position.x, D.z - g.engine.camera.position.z);
      if (cd > 55) {
        D.leash.visible = false;
        continue;
      }
      const gait = D.sp / (0.9 * D.s);
      D.ph += dt * (4 + gait * 3.2);
      const a = Math.min(0.75, D.sp * 0.32);
      D.legs[0].rotation.x = Math.sin(D.ph) * a;
      D.legs[3].rotation.x = Math.sin(D.ph) * a;
      D.legs[1].rotation.x = Math.sin(D.ph + PI) * a;
      D.legs[2].rotation.x = Math.sin(D.ph + PI) * a;
      D.body.position.y = 0.42 + Math.abs(Math.sin(D.ph)) * 0.015 * a * 4;
      D.tail.rotation.y = Math.sin(T * (D.sp > 0.3 ? 9 : 4)) * 0.5;
      D.head.rotation.x = D.sp < 0.2 ? Math.sin(T * 0.8 + D.ph) * 0.25 + 0.15 : -0.05;
      /* leash from the owner's hand to the collar */
      const A = D.leash.geometry.attributes.position.array;
      if (alive && o.c && o.c.bones && o.c.bones.lhand && o.c.root.visible) {
        o.c.bones[D.side > 0 ? 'lhand' : 'rhand'].getWorldPosition(HV);
        A[0] = HV.x;
        A[1] = HV.y;
        A[2] = HV.z;
        D.head.getWorldPosition(HV);
        A[3] = HV.x;
        A[4] = HV.y - 0.05;
        A[5] = HV.z;
        D.leash.visible = true;
      } else {
        D.leash.visible = false;
      }
      D.leash.geometry.attributes.position.needsUpdate = true;
      D.barkT -= dt;
      const pd = cd < 8 ? hyp(D.x - p.x, D.z - p.z) : 99;
      if (pd < 4.5 && D.barkT <= 0 && P().state === 'foot') {
        D.barkT = 5 + rnd() * 5;
        bark(D);
      }
    }
  }
  function bark(D) {
    if (g.audio) g.audio.play('bark', { pos: new THREE.Vector3(D.x, 0.6, D.z), vol: 1, size: D.s });
  }
  /* ---------- the sea: sailboats, jet skis, surfers, swimmers ---------- */
  const SEA = (Lf.sea = {
    boats: [],
    skis: [],
    surf: [],
    swim: [],
  });
  const wy = (x, zz) => {
    try {
      return HWX.water ? HWX.water.surfaceY(x, zz) : MAP.seaY;
    } catch (e) {
      return MAP.seaY;
    }
  };
  function sailMesh(c) {
    const k = new MK();
    k.at(0, 0, 0);
    k.prism(
      [
        [-1.1, 0.35],
        [1.1, 0.35],
        [0.85, -0.25],
        [0, -0.55],
        [-0.85, -0.25],
      ],
      -4.2,
      3.6,
      0xf4f4f0,
    );
    k.box(-1.1, 0.35, -4.2, 1.1, 0.45, 3.6, c);
    k.box(-0.95, 0.45, -3.8, 0.95, 0.5, 3.2, 0xc8a878);
    k.box(-0.5, 0.5, -1.6, 0.5, 1.0, 0.6, 0xf0f0ec);
    k.cyl(0, 0.5, 1.2, 0.06, 0.05, 10.5, 6, 0xd8d8d8);
    k.box(-0.03, 1.4, -2.6, 0.03, 1.46, 1.2, 0xbbbbbb);
    const sl = (a, b, cc, n) => {
      k.tri(a, b, cc, n, 0xfbfbf8);
      k.tri(a, cc, b, [-n[0], -n[1], -n[2]], 0xeeeeea);
    };
    sl([0, 1.45, 1.15], [0, 10.6, 1.15], [0, 1.45, -2.6], [1, 0, 0]);
    sl([0, 9.4, 1.3], [0, 0.6, 3.5], [0, 1.2, 1.3], [1, 0, 0]);
    return k.mesh();
  }
  function skiMesh(c) {
    const k = new MK();
    k.at(0, 0, 0);
    k.prism(
      [
        [-0.55, 0.1],
        [0.55, 0.1],
        [0.4, -0.2],
        [0, -0.32],
        [-0.4, -0.2],
      ],
      -1.4,
      1.3,
      c,
    );
    k.box(-0.55, 0.1, -1.4, 0.55, 0.24, 0.8, 0xf2f2f2);
    k.prism(
      [
        [-0.55, 0.1],
        [0.55, 0.1],
        [0, -0.1],
      ],
      0.8,
      1.6,
      c,
    );
    k.box(-0.22, 0.24, -1.0, 0.22, 0.48, 0.2, 0x1a1c20);
    k.box(-0.3, 0.24, 0.3, 0.3, 0.62, 0.62, c);
    k.box(-0.42, 0.66, 0.4, 0.42, 0.7, 0.46, 0x222222);
    return k.mesh();
  }
  function boardMesh(c) {
    const k = new MK();
    k.at(0, 0, 0);
    const pts = [];
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * TAU;
      pts.push([Math.sin(a) * 0.3, Math.cos(a) * 1.05]);
    }
    for (let i = 0; i < 10; i++) {
      const a = pts[i],
        b = pts[(i + 1) % 10];
      k.tri([0, 0.05, 0], [a[0], 0.05, a[1]], [b[0], 0.05, b[1]], [0, 1, 0], c);
      k.tri([0, 0, 0], [b[0], 0, b[1]], [a[0], 0, a[1]], [0, -1, 0], 0xf4f4f0);
      k.quad([a[0], 0, a[1]], [b[0], 0, b[1]], [b[0], 0.05, b[1]], [a[0], 0.05, a[1]], [a[0], 0, a[1]], 0xf4f4f0);
    }
    k.box(-0.01, 0.05, -0.02, 0.01, 0.06, 0.95, 0xffffff);
    return k.mesh();
  }
  function seaTick(dt) {
    const p = ppos(),
      h = g.sky.hour,
      day = h > 6.5 && h < 19.5,
      amb = allowedAmb(),
      near = amb && p.x > 140,
      cp = g.engine.camera.position;
    /* sailboats on long tacks offshore */
    const nb = near ? (lean() ? 1 : 3) : 0;
    while (SEA.boats.length > nb) {
      const b = SEA.boats.pop();
      kill(b.m);
    }
    while (SEA.boats.length < nb) {
      const i = SEA.boats.length,
        m = cached('sail' + i, () => sailMesh([0x1f4f8f, 0xd6402f, 0x2fa69a][i % 3]));
      scene().add(m);
      SEA.boats.push({
        m,
        x: 760 + rnd() * 420,
        z: p.z + (rnd() - 0.5) * 900,
        d: rnd() < 0.5 ? 1 : -1,
        sp: 2.5 + rnd() * 2.5,
        ph: rnd() * TAU,
      });
    }
    for (const b of SEA.boats) {
      b.z += b.d * b.sp * dt;
      if (Math.abs(b.z - p.z) > 650) {
        b.d = -b.d;
        b.z = p.z + Math.sign(b.z - p.z) * 640;
        b.x = 760 + rnd() * 420;
      }
      b.m.position.set(b.x, wy(b.x, b.z) + 0.05, b.z);
      b.m.rotation.set(Math.sin(T * 0.7 + b.ph) * 0.04, b.d > 0 ? 0 : PI, 0.13 * b.d + Math.sin(T * 0.5 + b.ph) * 0.03, 'YXZ');
    }
    /* jet skis carving loops, with spray */
    const ns = near && day ? (lean() ? 1 : 2) : 0;
    for (let i = SEA.skis.length - 1; i >= ns; i--) {
      const s = SEA.skis[i];
      kill(s.m);
      dropChar(s.c);
      SEA.skis.splice(i, 1);
    }
    if (SEA.skis.length < ns && !SEA.sp && canPed()) {
      SEA.sp = 1;
      const i = SEA.skis.length,
        m = cached('ski' + i, () => skiMesh([0xffd23d, 0x22d7e0][i % 2]));
      scene().add(m);
      const s = {
        m,
        cx: 660 + rnd() * 90,
        cz: p.z + (rnd() - 0.5) * 300,
        r: 35 + rnd() * 40,
        a: rnd() * TAU,
        w: (rnd() < 0.5 ? 1 : -1) * (0.22 + rnd() * 0.12),
        c: null,
      };
      SEA.skis.push(s);
      mkChar(pick(rnd() < 0.5 ? g.peds.civM : g.peds.civF)).then(c => {
        SEA.sp = 0;
        if (!c) {
          return;
        }
        if (SEA.skis.indexOf(s) < 0) {
          return dropChar(c);
        }
        c.sit();
        s.m.add(c.root);
        c.root.position.set(0, 0.28, -0.45);
        c.root.rotation.set(0, 0, 0);
        s.c = c;
      });
    }
    for (const s of SEA.skis) {
      s.a += s.w * dt;
      if (hyp(s.cx - p.x, s.cz - p.z) > 600) {
        s.cz = p.z + (rnd() - 0.5) * 300;
      }
      const x = s.cx + Math.cos(s.a) * s.r,
        zz = s.cz + Math.sin(s.a) * s.r,
        yaw = Math.atan2(-Math.sin(s.a) * Math.sign(s.w), Math.cos(s.a) * Math.sign(s.w));
      s.m.position.set(x, wy(x, zz) + 0.12 + Math.abs(Math.sin(T * 3 + s.a)) * 0.06, zz);
      s.m.rotation.set(-0.06, yaw, -0.28 * Math.sign(s.w), 'YXZ');
      const d = hyp(x - cp.x, zz - cp.z);
      if (s.c) {
        charLod(s.c, dt, d, 6);
      }
      if (d < 240 && rnd() < dt * (lean() ? 6 : 14) && g.fx.smoke) {
        g.fx.smoke.emit(
          new THREE.Vector3(x - Math.sin(yaw) * 1.4, wy(x, zz) + 0.2, zz - Math.cos(yaw) * 1.4),
          new THREE.Vector3((rnd() - 0.5) * 1.5, 1.4 + rnd(), (rnd() - 0.5) * 1.5),
          0.9,
          0.25,
          1.4,
          [0.95, 0.97, 1, 0.5],
          [0.95, 0.97, 1, 0],
          1.5,
          3,
        );
      }
    }
    /* surfers ride the shore break in; swimmers tread water near the beach */
    const wantSurf = near && day && p.x > 330 ? (lean() ? 1 : 2) : 0,
      wantSwim = near && day && p.x > 380 && !lean() ? 3 : 0;
    for (const [arr, want, mk] of [
      [SEA.surf, wantSurf, 1],
      [SEA.swim, wantSwim, 0],
    ]) {
      for (let i = arr.length - 1; i >= want; i--) {
        const s = arr[i];
        if (s.m) {
          kill(s.m);
        }
        dropChar(s.c);
        arr.splice(i, 1);
      }
      if (arr.length < want && !SEA['p' + mk] && canPed()) {
        SEA['p' + mk] = 1;
        const s = {
          x: mk ? 600 + rnd() * 40 : 590 + rnd() * 24,
          z: p.z + (rnd() - 0.5) * 160,
          c: null,
          m: mk ? cached('board' + arr.length, () => boardMesh([0xff6a3d, 0x2fc6b8][arr.length % 2])) : null,
          ph: rnd() * TAU,
          sp: mk ? 2.6 + rnd() : 0,
        };
        if (s.m) {
          scene().add(s.m);
        }
        arr.push(s);
        mkChar(pick(rnd() < 0.5 ? g.peds.civM : g.peds.civF)).then(c => {
          SEA['p' + mk] = 0;
          if (!c) {
            return;
          }
          if (arr.indexOf(s) < 0) {
            return dropChar(c);
          }
          scene().add(c.root);
          c.speed = 0;
          if (mk) {
            gest(c, 'wait');
          } else {
            0;
          }
          s.c = c;
        });
      }
      for (const s of arr) {
        if (Math.abs(s.z - p.z) > 260) {
          s.z = p.z + (rnd() - 0.5) * 160;
        }
        const c = s.c;
        if (mk) {
          s.x -= s.sp * dt;
          if (s.x < 593) {
            s.x = 640 + rnd() * 12;
            s.z = p.z + (rnd() - 0.5) * 160;
          }
          const y = wy(s.x, s.z);
          s.m.position.set(s.x, y + 0.02, s.z);
          s.m.rotation.set(Math.sin(T * 1.6 + s.ph) * 0.05, -PI / 2 + 0.25, Math.sin(T * 1.2 + s.ph) * 0.08, 'YXZ');
          if (c) {
            c.root.position.set(s.x, y + 0.08, s.z);
            c.root.rotation.y = -PI / 2 + 0.25 + PI / 2;
            c.heading = c.root.rotation.y;
          }
        } else {
          s.x += Math.sin(T * 0.2 + s.ph) * 0.15 * dt;
          const y = wy(s.x, s.z);
          if (c) {
            c.root.position.set(s.x, y - 1.38 + Math.sin(T * 1.7 + s.ph) * 0.06, s.z);
            c.root.rotation.y = Math.sin(T * 0.3 + s.ph) * 1.5;
            c.heading = c.root.rotation.y;
          }
        }
        if (c) {
          charLod(c, dt, hyp(s.x - cp.x, s.z - cp.z), mk ? 3 : 6);
        }
      }
    }
  }
  /* ---------- aircraft: airliners crossing high, and landing at Solana Airfield ---------- */
  const AIR = (Lf.air = {
    list: [],
    t: 12,
    g: null,
  });
  function airGeo() {
    if (AIR.g) {
      return AIR.g;
    }
    const k = new MK();
    k.at(0, 0, 0);
    const W = 0xf4f5f6,
      B = 0x1f6f8f,
      Y = 0xffb02e; /* fuselage along +z, nose at +z */
    for (let i = 0; i < 8; i++) {
      const a0 = (i / 8) * TAU,
        a1 = ((i + 1) / 8) * TAU,
        r = 1.9,
        y = a => Math.cos(a) * r + 2.2,
        x = a => Math.sin(a) * r,
        cc = W;
      k.quad(
        [x(a0), y(a0), -15],
        [x(a1), y(a1), -15],
        [x(a1), y(a1), 14],
        [x(a0), y(a0), 14],
        [Math.sin((a0 + a1) / 2), Math.cos((a0 + a1) / 2), 0],
        cc,
      );
      k.tri([x(a0), y(a0), 14], [x(a1), y(a1), 14], [0, 2.0, 19], [Math.sin(a0), Math.cos(a0) * 0.5, 0.7], W);
      k.tri([x(a1), y(a1), -15], [x(a0), y(a0), -15], [0, 3.2, -22], [Math.sin(a0), Math.cos(a0) * 0.5, -0.7], W);
    }
    k.box(-1.92, 2.6, -14, 1.92, 2.9, 13, B);
    k.box(-1.0, 2.9, 14.6, 1.0, 3.3, 15.6, 0x15232e); /* cheat line + cockpit glass */
    const wing = s => {
      k.tri([s * 1.6, 1.4, 3], [s * 17, 1.9, -5.5], [s * 17, 1.9, -7.5], [0, 1, 0], W);
      k.tri([s * 1.6, 1.4, 3], [s * 17, 1.9, -7.5], [s * 1.6, 1.4, -5], [0, 1, 0], W);
      k.tri([s * 1.6, 1.3, 3], [s * 17, 1.8, -7.5], [s * 17, 1.8, -5.5], [0, -1, 0], 0xc8cacc);
      k.tri([s * 1.6, 1.3, 3], [s * 1.6, 1.3, -5], [s * 17, 1.8, -7.5], [0, -1, 0], 0xc8cacc);
      k.tri([s * 0.9, 2.8, -15], [s * 7, 3.2, -20], [s * 7, 3.2, -21.2], [0, 1, 0], W);
      k.tri([s * 0.9, 2.8, -15], [s * 7, 3.2, -21.2], [s * 0.9, 2.8, -19], [0, 1, 0], W);
      k.tri([s * 0.9, 2.7, -15], [s * 7, 3.1, -21.2], [s * 7, 3.1, -20], [0, -1, 0], 0xc8cacc);
      k.tri([s * 0.9, 2.7, -15], [s * 0.9, 2.7, -19], [s * 7, 3.1, -21.2], [0, -1, 0], 0xc8cacc);
    };
    wing(1);
    wing(-1);
    for (const s of [1, -1]) {
      const ex = s * 6.2;
      for (let i = 0; i < 8; i++) {
        const a0 = (i / 8) * TAU,
          a1 = ((i + 1) / 8) * TAU,
          r = 1.05,
          yy = a => 0.55 + Math.cos(a) * r,
          xx = a => ex + Math.sin(a) * r;
        k.quad(
          [xx(a0), yy(a0), -2.5],
          [xx(a1), yy(a1), -2.5],
          [xx(a1), yy(a1), 2.6],
          [xx(a0), yy(a0), 2.6],
          [Math.sin((a0 + a1) / 2), Math.cos((a0 + a1) / 2), 0],
          i % 4 === 0 ? Y : 0xdedfe0,
        );
      }
      k.box(ex - 0.15, 1.4, -1, ex + 0.15, 1.8, 1.5, 0xb8babc);
    }
    k.tri([0, 3.9, -14], [0, 11, -21.5], [0, 11, -23.5], [1, 0, 0], B);
    k.tri([0, 3.9, -14], [0, 11, -23.5], [0, 3.9, -22], [1, 0, 0], B);
    k.tri([0, 3.9, -14], [0, 11, -23.5], [0, 11, -21.5], [-1, 0, 0], B);
    k.tri([0, 3.9, -14], [0, 3.9, -22], [0, 11, -23.5], [-1, 0, 0], B);
    /* gear (shown on approach) goes in its own group below */
    const gk = new MK();
    gk.at(0, 0, 0);
    for (const [x, zz] of [
      [0, 12],
      [-3.2, -2],
      [3.2, -2],
    ]) {
      gk.box(x - 0.1, -0.6, zz - 0.1, x + 0.1, 0.5, zz + 0.1, 0x9a9c9e);
      gk.cylx(x - 0.3, x + 0.3, -0.8, zz, 0.42, 8, 0x111111);
    }
    const lk = new MK();
    lk.at(0, 0, 0);
    lk.glow();
    lk.box(-17.1, 1.8, -6.6, -16.9, 2.05, -6.3, [3, 0.2, 0.15]);
    lk.box(16.9, 1.8, -6.6, 17.1, 2.05, -6.3, [0.15, 3, 0.3]);
    lk.box(-0.1, 3.4, -23, 0.1, 3.6, -22.7, [3, 3, 3]);
    const ld = new MK();
    ld.at(0, 0, 0);
    ld.glow();
    ld.box(-0.25, 0.9, 13.5, 0.25, 1.2, 13.8, [6, 6, 5]);
    ld.box(-2.2, 1.25, 2.4, -1.8, 1.45, 2.6, [6, 6, 5]);
    ld.box(1.8, 1.25, 2.4, 2.2, 1.45, 2.6, [6, 6, 5]);
    AIR.g = {
      body: k.geo(k.s),
      gear: gk.geo(gk.s),
      nav: lk.geo(lk.e),
      land: ld.geo(ld.e),
    };
    return AIR.g;
  }
  function mkPlane(kind) {
    const G = airGeo(),
      root = new THREE.Group();
    const b = new THREE.Mesh(G.body, vmat());
    b.castShadow = !lean() && kind === 'land';
    root.add(b);
    const gear = new THREE.Mesh(G.gear, vmat());
    gear.visible = kind === 'land';
    root.add(gear);
    const nav = new THREE.Mesh(G.nav, emat());
    root.add(nav);
    const land = new THREE.Mesh(G.land, emat());
    land.visible = kind === 'land';
    root.add(land);
    scene().add(root);
    return {
      root,
      gear,
      nav,
      land,
      kind,
      t: 0,
    };
  }
  function airTick(dt) {
    const p = ppos(),
      A = HWX.airport,
      amb = allowedAmb();
    AIR.t -= dt;
    AIR.lt = (AIR.lt ?? 20) - dt;
    const nl = AIR.list.filter(q => q.kind === 'land').length,
      nc = AIR.list.length - nl,
      west = A && A.runway && p.x < -150 && amb;
    if ((west && !nl && AIR.lt <= 0) || (AIR.t <= 0 && nc < 1)) {
      const land = west && !nl && AIR.lt <= 0;
      if (land) {
        AIR.lt = lean() ? 70 + rnd() * 40 : 45 + rnd() * 30;
      } else {
        AIR.t = lean() ? 70 + rnd() * 40 : 45 + rnd() * 35;
      }
      if (land) {
        const R0 = A.runway,
          q = mkPlane('land');
        q.rw = R0;
        q.x = -3900;
        q.z = R0.z;
        q.y = R0.y + 1.22 + (R0.x0 + 90 - q.x) * 0.055;
        q.v = 72;
        q.yaw = PI / 2;
        AIR.list.push(q);
      } else {
        const q = mkPlane('cruise');
        const a = rnd() * TAU,
          o = (rnd() - 0.5) * 900;
        q.yaw = a;
        q.x = p.x - Math.sin(a) * 2600 + Math.cos(a) * o;
        q.z = p.z - Math.cos(a) * 2600 - Math.sin(a) * o;
        q.y = 540 + rnd() * 200;
        q.v = 95;
        AIR.list.push(q);
      }
    }
    for (let i = AIR.list.length - 1; i >= 0; i--) {
      const q = AIR.list[i];
      q.t += dt;
      let pitch = 0;
      if (q.kind === 'land') {
        const R0 = q.rw,
          td = R0.x0 + 90;
        if (q.x < td) {
          q.y = Math.max(R0.y + 1.22, R0.y + 1.22 + (td - q.x) * 0.055);
          pitch = -0.035 - (q.x > td - 260 ? 0.04 : 0);
          q.v = damp(q.v, 68, 0.3, dt);
        } else {
          q.y = R0.y + 1.22;
          q.v = damp(q.v, 8, 0.35, dt);
          pitch = 0;
          q.rolled = 1;
        }
        q.x += q.v * dt;
        q.land.visible = true;
        if (q.rolled && (q.v < 12 || q.x > R0.x1 - 60) && (hyp(q.x - p.x, q.z - p.z) > 140 || q.x > R0.x1 - 40)) {
          q.done = 1;
        }
      } else {
        q.x += Math.sin(q.yaw) * q.v * dt;
        q.z += Math.cos(q.yaw) * q.v * dt;
        if (q.t > 58) {
          q.done = 1;
        }
      }
      q.root.position.set(q.x, q.y, q.z);
      q.root.rotation.set(pitch, q.yaw, 0, 'YXZ');
      q.nav.visible = Math.sin(q.t * 6.3) > 0.2 || (q.kind === 'cruise' && Math.sin(q.t * 3) > -0.2);
      if (q.done || (!amb && q.kind === 'land')) {
        kill2(q);
        AIR.list.splice(i, 1);
      }
    }
  }
  function kill2(q) {
    q.root.removeFromParent();
  }
  /* ---------- director ---------- */
  const DIR = (Lf.dir = {
    next: 24,
    last: [],
    busy: 0,
  });
  let DAY = 0,
    lastH = -1;
  function gap() {
    return lean() ? 55 + rnd() * 45 : 36 + rnd() * 34;
  }
  function allowedAmb() {
    if (!g || g.state !== 'play') {
      return 0;
    }
    const I = HWX.interiors;
    return I && I.zone ? 0 : 1;
  }
  function allowed() {
    const p = P();
    if (!allowedAmb() || g.paused) {
      return 0;
    }
    if (p.state !== 'foot' && p.state !== 'car') {
      return 0;
    }
    if (g.missions && g.missions.active) {
      return 0;
    }
    const S = HWX.mis;
    if (S && (S.act || S.run)) {
      return 0;
    }
    if (HWX.swim && HWX.swim.on) {
      return 0;
    }
    return 1;
  }
  function ctxNow() {
    const p = ppos(),
      h = g.sky.hour;
    return {
      car: !!inCar(),
      h,
      night: h < 6 || h >= 20,
      beach: p.x > 380,
      prom: Math.abs(p.x - 418) < 180,
    };
  }
  const KINDS = ['mug', 'getaway', 'gang', 'cashvan', 'perf', 'lift'];
  function pickEv(c) {
    let tw = 0;
    const w = KINDS.map(k => {
      let v = EVS[k].w(c);
      if (DIR.last.includes(k)) {
        v *= 0.2;
      }
      tw += v;
      return v;
    });
    let r = rnd() * tw;
    for (let i = 0; i < KINDS.length; i++) {
      if ((r -= w[i]) <= 0) {
        return KINDS[i];
      }
    }
    return KINDS[0];
  }
  async function startEv(kind) {
    if (Lf.ev || DIR.busy || !EVS[kind] || !EVS[kind].begin) {
      return null;
    }
    DIR.busy = 1;
    try {
      const E = await EVS[kind].begin();
      if (E && !E.dead) {
        DIR.last.unshift(kind);
        DIR.last.length = Math.min(DIR.last.length, 3);
        Lf.n++;
      } else {
        DIR.next = T + 8;
      }
      return E || null;
    } catch (x) {
      err(x);
      if (Lf.ev) {
        endEv(Lf.ev, null, 'error');
      }
      return null;
    } finally {
      DIR.busy = 0;
    }
  }
  Lf.start = k => startEv(k);
  Lf.end = () => Lf.ev && endEv(Lf.ev, null, 'forced');
  Lf.race = () => {
    Lf.forceRace = 1;
    raceCd = 0;
  };
  function evTick(dt) {
    const E = Lf.ev;
    if (E) {
      const p = P();
      if (
        p.state === 'dead' ||
        p.state === 'busted' ||
        (g.missions && g.missions.active) ||
        (HWX.mis && (HWX.mis.act || HWX.mis.run)) ||
        (HWX.interiors && HWX.interiors.zone)
      ) {
        Lf.intr = {
          st: p.state,
          mis: !!(g.missions && g.missions.active),
          act: HWX.mis && HWX.mis.act && HWX.mis.act.def.id,
          run: !!(HWX.mis && HWX.mis.run),
          zone: !!(HWX.interiors && HWX.interiors.zone),
        };
        return endEv(E, null, 'interrupted');
      }
      /* if you jump into a car one of our drivers is sitting in, they bail out */
      for (const c of E.chars) {
        const s = c.hwSeat;
        if (s && s.side > 0 && p.vehicle === s.v && (p.state === 'enter' || p.state === 'car')) {
          dropChar(c);
          E.chars = E.chars.filter(q => q !== c);
          if (c === E.dc) {
            E.dc = null;
          }
          try {
            g.peds.spawnFleeing(s.v.doorWorld(1), s.v.group.position);
          } catch (x) {}
          break;
        }
      }
      E.t += dt;
      if (E.t > E.max) {
        return endEv(E, null, 'timeout');
      }
      if (dist(E) > E.far && dist(E.blip) > E.far) {
        return endEv(E, null, 'far');
      }
      try {
        EVS[E.kind].tick(E, dt);
      } catch (x) {
        err(x);
        endEv(E, null, 'error');
      }
      return;
    }
    raceCheck(dt);
    if (T > DIR.next && !DIR.busy && allowed() && g.police.wanted === 0 && !(T < 150 && HWX.hints && HWX.hints.goalAt)) { // a new player finds the first job in peace
      DIR.next = T + 6;
      const k = Lf.force || pickEv(ctxNow());
      Lf.force = null;
      startEv(k);
    }
  }
  /* ---------- hooks: your shots spook things; crimes raise heat ---------- */
  function hooks() {
    if (Lf.hooked) {
      return;
    }
    Lf.hooked = 1; /* the pause menu and the big map close the phone (our tick does not run while they are up) */
    {
      const H = g.hud,
        U = H.update.bind(H);
      H.update = function (...a) {
        try {
          if (phOpen && (g.paused || H.mapOpen)) {
            phone(0);
          }
        } catch (x) {}
        return U(...a);
      };
    }
    const W = g.weapons,
      F0 = W.fire.bind(W);
    W.fire = function (e, t, n, r) {
      const o = F0(e, t, n, r);
      try {
        if (e === g.player) {
          onShot(t);
        }
      } catch (x) {
        err(x);
      }
      return o;
    };
    const C0 = g.police.crime.bind(g.police);
    g.police.crime = function (e, t, n) {
      try {
        const H = {
          gunfire: 0.35,
          assault: 1.5,
          hitped: 2,
          killped: 5,
          copcar: 3,
          ramcop: 2,
          assaultcop: 4,
          killcop: 9,
          explosion: 3,
          cartheft: 2,
          carjack: 3,
          robbery: 5,
          wound: 3,
        }[e];
        if (H) {
          SV.heat = clamp(SV.heat + H, 0, 100);
          dirty = 1;
        }
      } catch (x) {}
      return C0(e, t, n);
    };
  }
  function onShot(o) {
    const E = Lf.ev;
    if (E) {
      const d = hyp(o.x - E.x, o.z - E.z);
      if (E.kind === 'gang' && d < 70) {
        E.shot = 1;
      }
      if (E.kind === 'perf' && d < 55) {
        E.scare = 1;
      }
    }
    if (PARTY.on && hyp(o.x - PARTY.x, o.z - PARTY.z) < 70) {
      partyScare();
    }
    scatter(o.x, o.z, 45);
  }
  /* ---------- per frame ---------- */
  function evChars(dt) {
    const E = Lf.ev;
    if (!E) {
      return;
    }
    const cp = g.engine.camera.position;
    for (const c of E.chars) {
      const s = c.hwSeat,
        v = s && carOk(s.v) ? s.v.group.position : null;
      charLod(c, dt, v ? hyp(v.x - cp.x, v.z - cp.z) : 999, 2);
    }
  }
  let booted = 0,
    hT = 0;
  const SUBS = [
    ['ev', evTick],
    ['party', partyTick],
    ['show', showTick],
    ['truck', truckTick],
    ['market', marketTick],
    ['birds', birdsTick],
    ['dogs', dogsTick],
    ['sea', seaTick],
    ['air', airTick],
  ];
  function tick(dt) {
    T += dt;
    const h = g.sky.hour;
    if (lastH >= 0 && h < lastH - 12) {
      DAY++;
    }
    lastH = h;
    if (SV.heat > 0 && g.police.wanted === 0) {
      SV.heat = Math.max(0, SV.heat - dt * 0.06);
    }
    hookHud();
    hooks();
    chips();
    if (g.input.hit('n')) {
      phone();
    }
    if (phOpen && P().state === 'dead') {
      phone(0);
    }
    if (phOpen && (phT -= dt) <= 0) {
      phT = 0.5;
      drawPhone();
    }
    if (Lf.pf) {
      for (const [k, f] of SUBS) {
        const t0 = performance.now();
        f(dt);
        const d = performance.now() - t0,
          r =
            Lf.pf[k] ||
            (Lf.pf[k] = {
              ms: 0,
              n: 0,
              max: 0,
            });
        r.ms += d;
        r.n++;
        if (d > r.max) {
          r.max = d;
        }
      }
    } else {
      evTick(dt);
      partyTick(dt);
      showTick(dt);
      truckTick(dt);
      marketTick(dt);
      birdsTick(dt);
      dogsTick(dt);
      seaTick(dt);
      airTick(dt);
    }
    if (Lf.pf) {
      const t0 = performance.now();
      evChars(dt);
      actFrame();
      const d = performance.now() - t0,
        r =
          Lf.pf.ui ||
          (Lf.pf.ui = {
            ms: 0,
            n: 0,
            max: 0,
          });
      r.ms += d;
      r.n++;
      if (d > r.max) {
        r.max = d;
      }
    } else {
      evChars(dt);
      actFrame();
    }
    if ((saveT -= dt) <= 0) {
      saveT = 8;
      if (dirty) {
        dirty = 0;
        g.persist();
      }
    }
  }
  /* warm the rarer vehicle models once while the game is still loading, so the first chase or cash van does not hitch */
  function prewarm() {
    const t0 = performance.now();
    for (const t of ['police', 'van', 'muscle', 'coupe']) {
      try {
        if ((g.vehicles.pool.get(t) || []).length) {
          continue;
        }
        const v = g.vehicles.spawn(t, 0, -60, -900, 0, {});
        g.vehicles.remove(v);
      } catch (x) {
        err(x);
      }
    }
    try {
      g.lib.template('Police_Male_03');
    } catch (x) {} /* our own props are built now too (a few hundred KB), so nothing is generated mid-game */
    try {
      dogParts();
      airGeo();
      birdsInit();
      for (const S of FT_SPOTS) {
        cached('truck' + S.name, () => truckMesh(S));
      }
      for (const M of MK_SPOTS) {
        cached('stall' + M.name, () => stallMesh(M));
      }
      cached('party', buildParty);
      for (let i = 0; i < 3; i++) {
        cached('sail' + i, () => sailMesh([0x1f4f8f, 0xd6402f, 0x2fa69a][i % 3]));
      }
      for (let i = 0; i < 2; i++) {
        cached('ski' + i, () => skiMesh([0xffd23d, 0x22d7e0][i % 2]));
        cached('board' + i, () => boardMesh([0xff6a3d, 0x2fc6b8][i % 2]));
      }
    } catch (x) {
      err(x);
    }
    Lf.warmMs = +(performance.now() - t0).toFixed(1);
  }
  HWX.boot.push(g0 => {
    try {
      g = g0;
      loadSave();
      if (Lf.on) {
        prewarm();
      }
      booted = 1;
    } catch (x) {
      err(x);
    }
  });
  HWX.tick.push((g0, dt) => {
    if (!booted || !Lf.on || !(dt > 0)) {
      return;
    }
    const t0 = performance.now();
    try {
      g = g0;
      tick(Math.min(dt, 0.1));
    } catch (x) {
      err(x);
    } finally {
      const ms = performance.now() - t0;
      if (ms > Lf.tMax) {
        Lf.tMax = ms;
        Lf.tMaxAt = Lf.ev ? Lf.ev.kind : 'amb';
      }
      Lf.tEma = Lf.tEma * 0.97 + ms * 0.03;
    }
  });
  Lf.dbg = {
    mkPlane,
    sailMesh,
    skiMesh,
    boardMesh,
    mkDog,
    dropDog,
    addBird,
    pickup,
    scene,
  };
  Lf.dbgLP = () =>
    [...LP].map(e => ({
      ev: !!e.hwEv,
      st: e.state,
      alive: e.alive,
      brain: !!e.brain,
      role: e.role,
      inList: g.peds.list.indexOf(e) >= 0,
      x: e.pos.x | 0,
      z: e.pos.z | 0,
    }));
  Lf.mem = () => ({
    ev: [...LP].filter(e => e.hwEv).length,
    evChars: Lf.ev ? Lf.ev.chars.length : 0,
    peds: LP.size,
    chars: CH.size,
    cars: LC.size,
    birds: BD.list.length,
    dogs: DG.list.length,
    boats: SEA.boats.length,
    skis: SEA.skis.length,
    surf: SEA.surf.length,
    swim: SEA.swim.length,
    planes: AIR.list.length,
    trucks: FT_SPOTS.filter(s => s.m).length,
    markets: MK_SPOTS.filter(s => s.m).length,
    party: PARTY.on,
    show: SHOW.on,
    grp: GRP ? GRP.children.length : 0,
    blips: BL.size,
  });
})();
