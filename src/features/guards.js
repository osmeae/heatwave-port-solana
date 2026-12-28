import * as THREE from 'three';
import { HWX } from '../core/hooks.js';

/*HWX:props*/
const hwBugV = new THREE.Vector3();

function hwBugRel(g) {
  try {
    let I = g && g.input;
    if (!I) {
      return;
    }
    let t = I.touch;
    t.mx = t.my = t.lx = t.ly = 0;
    t.buttons.clear();
    I.keys.clear();
    I.mouse.left = I.mouse.right = false;
    for (let e of document.querySelectorAll('.tc .tc-b.on')) {
      e.classList.remove('on');
    }
    let s = document.querySelector('.tc-stick'),
      k = document.querySelector('.tc-knob');
    if (s) {
      s.style.display = 'none';
    }
    if (k) {
      k.style.transform = ``;
    }
  } catch (e) {}
}

function hwBugNums(g) {
  let P = g.hud.pauseEl.querySelector('.hud-panel');
  for (let i of P.querySelectorAll('input[type=range]')) {
    let L = i.parentNode && i.parentNode.querySelector('label');
    if (!L) {
      continue;
    }
    let b = L.textContent,
      f = () => {
        let v = +i.value;
        L.textContent =
          b + ' · ' + (/^set-(mv|mu|sfx)$/.test(i.id) ? Math.round(v * 100) + '%' : i.id === 'set-fov' ? Math.round(v) + '°' : v.toFixed(2) + '×');
      };
    f();
    i.addEventListener('input', f);
  }
}

HWX.boot.push(g => {
  let R = () => hwBugRel(g);
  addEventListener('blur', R);
  addEventListener('pagehide', R);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      R();
    }
  });
  let P = g.pause.bind(g);
  g.pause = e => {
    if (e) {
      R();
    }
    P(e);
  };
  let M = g.hud.toggleMap.bind(g.hud);
  g.hud.toggleMap = e => {
    let o = g.hud.mapOpen;
    M(e);
    if (!o && g.hud.mapOpen) {
      R();
    }
  };
  let O = g.input.onLock;
  g.input.onLock = e => {
    if (e && (g.paused || g.hud.mapOpen || g.state !== 'play')) {
      g.input.unlock();
    }
    if (O) {
      O(e);
    }
  };
  let S = g.hud.showTab.bind(g.hud);
  g.hud.showTab = e => {
    S(e);
    if (e === 'settings') {
      try {
        hwBugNums(g);
      } catch (x) {}
    }
  };
});

HWX.tick.push(g => {
  let P = g.player,
    c = P && P.c,
    m = c && c.model;
  if (!m) {
    return;
  }
  let h = false;
  if (P.state === 'foot' && g.state === 'play' && c.bones && c.bones.head) {
    c.bones.head.getWorldPosition(hwBugV);
    let d = g.cam.cam.position.distanceTo(hwBugV);
    h = P.hwHide === m ? d < 0.7 : d < 0.55;
  }
  if (h) {
    m.visible = false;
    P.hwHide = m;
    let w = g.weapons && g.weapons.guns && g.weapons.guns.get && g.weapons.guns.get(P);
    if (w) {
      w.visible = false;
    }
    if (HWX.arsenal) {
      HWX.arsenal.hideAll(); // no gun that floats in the air
    }
  } else {
    if (P.hwHide) {
      P.hwHide.visible = true;
      P.hwHide = null;
    }
  }
});
