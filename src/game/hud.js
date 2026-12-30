// The heads-up display: map, health, money, weapon, speed, goals, messages. It writes to the page only when a value really changed.
// For other modules:  notify(text)  subtitle(html, s)  help(html, s)  prompt(id, html, s)  big(title, sub, good, s)  timer(s)  area(name)  feed(html, icon)
// Every message ends by itself (game/later.js counts seconds of play); wipe() takes all of them away at once: death, arrest, another place, another game.
// Places other modules may use: .hud-tr (top right: police), .hud-br (bottom right: vehicle display), .hud-prompts (tappable signs in the lower middle),
// pauseEl with .hud-tabs / .hud-panel (pause menu). Maps are in map.js, title and pause menu in screens.js, the look in hud-style.js.
import { clamp } from '../core/utils.js';
import { HWX } from '../core/hooks.js';
import { HUD_CSS, MENU_CSS } from './hud-style.js';
import { svg } from './icons.js';
import { situation, translate } from './prompts.js';
import { Maps, BigMap } from './map.js';
import { Screens } from './screens.js';
import { Later } from './later.js';

// phones: what stands in the column beside the map, and in the one under the buttons (from top to bottom; the order is set in hud-style.js)
const BESIDE = ['.hud-br', '.hwv', '.hwr', '.hwc-sc', '.hws-hud', '.hwc-pop', '.hwc-meter'], UNDER = ['.hud-radio', '#hwcs'];
const TEXT = [0.88, 1, 1.18, 1.38], RANK = { offer: 4, use: 3, enter: 2, mouse: 1 };
// plain text with <b>...</b> allowed, nothing else
const rich = (t) => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/&lt;(\/?)b&gt;/g, '<$1b>').replace(/&lt;(\/?)b>/g, '<$1b>');
const SIGN = [[/police|cop|officer|arrest|bail|fine\b|record/i, 'shield'], [/hospital|patched|health|doctor|apartment/i, 'heart'], [/ammo|rounds|gun|pistol|weapon|grenade/i, 'gun'], [/\$|cash|bought|parcel/i, 'bag'], [/tyre|car\b|paint|garage/i, 'car'], [/save|game|device|tab\b/i, 'clock'], [/helicopter|rotor/i, 'heli'], [/plane|propeller|gear|landing/i, 'plane'], [/token/i, 'sun'], [/jump|stunt/i, 'ramp']];
const signOf = (t) => (SIGN.find(([r]) => r.test(t)) || [0, 'alert'])[1];

export class HUD {
  constructor(game) { this.g = game; this.mapOpen = false; this.later = new Later(); this.tired = new Map(); this.hurtA = 0; this.xhHit = 0; this.v = {}; this.goal = null; this.cursor = false; this.fq = []; this.cashT = 8; this.wpnT = 0; this.hpT = 0; }
  // run fn only when the value is new
  set(k, x, fn) { if (this.v[k] !== x) { this.v[k] = x; fn(x); } }

  init() {
    const st = document.createElement('style'); st.textContent = HUD_CSS + MENU_CSS; document.head.appendChild(st);
    const h = (this.root = document.createElement('div')); h.id = 'hud';
    h.innerHTML = `
      <div class="hud-hurt"></div><div class="hud-hit"><svg viewBox="-50 -50 100 100"><path d="M-16.5-40.8A44 44 0 0 1 16.5-40.8L15.2-37.6A40.5 40.5 0 0 0-15.2-37.6zM0-50l4.6 5.4h-9.2z"/></svg></div>
      <div class="hud-tl"><div class="hud-obj">${svg('target')}<span></span><div class="hud-timer"></div></div><div class="hud-help" role="status"></div></div>
      <div class="hud-feed" role="log"></div>
      <div class="hud-mm"><canvas></canvas><div class="hud-bars"><div class="hud-bar hp off">${svg('heart')}<u><i></i></u></div><div class="hud-bar ar off">${svg('shield')}<u><i></i></u></div></div></div>
      <div class="hud-tr"><div class="hud-stars"></div><div class="hud-cash off"><span class="hud-plus off"></span><span class="hud-money">$0</span></div><div class="hud-clock off"></div></div>
      <div class="hud-br"><div class="hud-veh"></div><div class="hud-area"></div><div class="hud-wpn off"><span class="ammo"></span><span class="icon"></span></div><div class="hud-speed">0<small>km/h</small></div><div class="hud-rev"><span></span><u><i></i></u></div><div class="hud-dmg"><i></i></div></div>
      <div class="hud-sub"></div>
      <div class="hud-radio gone">${svg('radio')}<div></div><small></small></div>
      <div class="hud-big"><div></div><small></small></div>
      <div class="hud-xh"></div><div class="hud-dot"></div><div class="hud-fps"></div>`;
    document.body.appendChild(h);
    const q = (s) => h.querySelector(s);
    this.el = {
      mm: q('.hud-mm canvas'), hp: q('.hp i'), hpB: q('.hp'), ar: q('.ar i'), arB: q('.ar'), stars: q('.hud-stars'), cash: q('.hud-cash'), money: q('.hud-money'), plus: q('.hud-plus'), clock: q('.hud-clock'), timer: q('.hud-timer'),
      ammo: q('.ammo'), icon: q('.icon'), wpn: q('.hud-wpn'), area: q('.hud-area'), veh: q('.hud-veh'), speed: q('.hud-speed'), rev: q('.hud-rev'), revN: q('.hud-rev span'), revI: q('.hud-rev i'), dmg: q('.hud-dmg'), dmgi: q('.hud-dmg i'),
      help: q('.hud-help'), sub: q('.hud-sub'), feed: q('.hud-feed'), radio: q('.hud-radio'), big: q('.hud-big'), xh: q('.hud-xh'), dot: q('.hud-dot'), hurt: q('.hud-hurt'), hit: q('.hud-hit'), fps: q('.hud-fps'), obj: q('.hud-obj'), objT: q('.hud-obj span'),
    };
    this.el.notify = this.el.feed;
    // signs that can be tapped live above the touch layer
    this.prompts = document.createElement('div'); this.prompts.className = 'hud-prompts'; document.body.appendChild(this.prompts);
    this.pr = document.createElement('div'); this.pr.className = 'hud-prompt'; this.prompts.appendChild(this.pr);
    this.pr.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); this.g.input.touch.pressed.add(this.prK || 'e'); });
    this.el.mm.addEventListener('pointerdown', (e) => { if (this.g.input.device !== 'touch') return; e.preventDefault(); this.toggleMap(true); }); // phones: a tap on the small map opens the big one
    this.mmQ = this.el.mm.getContext('2d'); this.maps = new Maps(this); this.big2 = new BigMap(this.maps); this.mapEl = this.big2.el; this.screens = new Screens(this); this.pauseEl = this.screens.pauseEl;
    this.money = this.g.player.money; this.lastWeapon = null; this.applyUI(); this.resize();
    // who owns the keys and the mouse right now
    const inp = this.g.input, g = this.g; inp.inMenu = () => g.state !== 'play' || g.paused || this.mapOpen;
    inp.wantLock = () => g.state === 'play' && !g.paused && !this.mapOpen && !this.cursor && inp.device === 'keys'; inp.pad.context = () => (inp.inMenu() || this.cursor ? 'menu' : situation(g));
    inp.changed.push((d) => this.deviceNow(d)); this.deviceNow(inp.device); inp.pad.onLost = () => { if (g.state === 'play' && !g.paused) g.pause(true); };
  }
  deviceNow(d) { document.body.dataset.dev = d; if (this.helpRaw && this.v.help) this.el.help.innerHTML = translate(this.helpRaw); this.v.obj = null; this.pr.html = null; this.screens.device(); if (this.mapOpen) this.big2.words(); }

  // the interface part of the settings
  applyUI() {
    const s = this.g.settings, I = this.g.input, calm = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion:reduce)').matches;
    s.textSize = [0, 1, 2, 3].includes(+s.textSize) ? +s.textSize : 1; s.hints = s.hints !== false; s.motion = s.motion === 0 || s.motion === 1 ? s.motion : calm ? 0 : 1; s.rawMouse = s.rawMouse !== false; s.aimTap = s.aimTap === true; s.vibrate = s.vibrate !== false;
    s.padSens = Number.isFinite(+s.padSens) && +s.padSens > 0 ? clamp(+s.padSens, 0.3, 2.5) : 1; I.raw = s.rawMouse; I.pad.sens = s.padSens; I.pad.vibrate = s.vibrate; document.body.classList.toggle('calm', s.motion === 0); if (!s.hints && this.v.help) this.hideHelp(); this.scale();
  }
  scale() {
    const w = innerWidth, h = innerHeight, touch = document.body.classList.contains('touch'), base = touch ? clamp((Math.min(w, h) / 390) * 12.6, 11.5, 17) : 16 * clamp(Math.min(w / 1440, h / 860), 0.8, 1.35), t = TEXT[this.g.settings.textSize ?? 1], u = touch ? Math.max(base * Math.min(t, 1), Math.min(base * t, w / (w > h ? 54 : 30))) : base * t; // on a phone, larger words may not squeeze the goal between map and buttons away
    const b = touch ? base * clamp(t, 0.94, 1.08) : u, D = document.documentElement.style; // b: buttons and map of a phone. Larger words make them hardly larger, or no room is left for the words
    D.setProperty('--u', u.toFixed(2) + 'px'); D.setProperty('--b', b.toFixed(2) + 'px'); const r = Math.min(2, window.devicePixelRatio || 1), W = (touch ? 12.4 : 15.5) * b, H = (touch ? 7.9 : 10) * b, c = this.el.mm;
    c.width = Math.round(W * r); c.height = Math.round(H * r); this.dpr = r; this.maps.zoomU = W / 248; this.maps.key = 0; this.u = u; this.b = b;
  }
  resize() { if (this.el) { this.scale(); this.columns(); } }
  // On a phone everything that comes and goes stands in two columns, so nothing can lie on anything else, whatever happens at the same time. Computers have room: there each thing keeps its own place.
  // (Other modules make their signs when they are first needed: looked up again now and then.)
  columns() {
    const on = document.body.classList.contains('touch'), R = this.root, up = on && innerHeight > innerWidth; if (!on && !this.packed) return; this.packed = on; const L = R.querySelector('.hud-tl'), T = (this.tr ||= R.querySelector('.hud-tr'));
    const put = (list, to) => { for (const q of list) for (const e of document.querySelectorAll(q)) { const want = to || e.hwHome || R; if (e.parentNode === want) continue; if (to) e.hwHome ||= e.parentNode; want.appendChild(e); } };
    put(BESIDE, on && L); put(UNDER, on && T); put(['.hud-tr', '.hud-feed'], up && L); // held upright there is only room for one column, under the map
  }

  // ---------------- the maps ----------------
  toggleMap(force) {
    const on = force === undefined ? !this.mapOpen : !!force, g = this.g; if (on === this.mapOpen) return; this.mapOpen = on; if (on) this.maps.track(1); this.big2.show(on); if (g.audio && !g.paused) g.audio.pause(on);
    if (on) { g.input.unlock(true); this.mapUsed = true; } else if (g.state === 'play' && !g.paused) { g.input.resync(); if (g.input.device === 'keys') g.input.lock(); }
  }
  blips() {
    const g = this.g, out = []; for (const m of g.missions.markers()) out.push({ x: m.x, z: m.z, y: m.y, kind: m.kind || 'mission', label: m.label });
    for (const u of g.police.units) out.push({ x: u.v.group.position.x, z: u.v.group.position.z, kind: 'police' }); for (const c of g.police.cops) if (c.alive) out.push({ x: c.pos.x, z: c.pos.z, kind: 'cop' });
    for (const p of HWX.planes || []) if (!p.dead && !p.pilot && p.pos) out.push({ x: p.pos.x, z: p.pos.z, kind: 'plane' });
    const m = HWX.boat && HWX.boat.marina; if (m && !(g.player.craft && g.player.craft.isBoat)) for (const q of [m, ...(HWX.boat.harbours || [])]) out.push({ x: q.x, z: q.z, kind: 'boat', name: q.name }); return out;
  }
  blip(q, x, y) { q.beginPath(); q.arc(x, y, 5, 0, 6.29); q.fillStyle = '#ffcf4a'; q.fill(); } // a kind of marker nobody draws

  // ---------------- pause menu and title (screens.js) ----------------
  showPause(p) { this.screens.pause(p); }
  showTab(t) { this.screens.tab(t); }
  showTitle() { this.screens.title(); }
  hideTitle() { this.screens.endTitle(); }

  // ---------------- messages ----------------
  timed(el, key, dur) { el.classList.remove('gone'); el.style.opacity = 1; this.later.set(key, dur, () => this.untime(el, key)); }
  untime(el, key) { el.style.opacity = 0; this.later.set(key, 0.7, () => el.classList.add('gone')); } // gone: takes no room in the columns of a phone
  // a short instruction, top left. Long texts come as several cards, one after the other
  help(html, dur = 6) {
    const use = /^<b>E<\/b>\s*(.+)$/.exec(html); if (use && dur < 1.5) return this.prompt('use', `<b>E</b> ${use[1]}`, dur + 0.15);
    if (/to (?:drive|fly) the/.test(html) && dur < 5) return; // getting in has its own sign (features/hints.js)
    const plain = html.replace(/<[^>]+>/g, '').length, parts = plain <= 130 ? [html] : html.split(/<br>|\s·\s|(?<=\.)\s+/).filter((x) => x.trim());
    const next = () => { const t = parts.shift(); if (!t) return this.hideHelp(); this.helpRaw = t; this.card(translate(t)); this.later.set('help', parts.length || plain > 130 ? 3.4 : dur, next); }; next();
  }
  // the card itself; `by`: who put it there (features/hints.js takes only its own ones away). It never stays longer than 20 s
  card(html, by = 'help') { const e = this.el.help; e.innerHTML = html; e.style.opacity = 1; e.classList.add('in'); e.classList.remove('done'); this.v.help = true; this.cardOf = by; this.later.stop('helpX'); this.later.set('help', 20, () => this.hideHelp()); }
  hideHelp() { const e = this.el.help; this.later.stop('help'); this.helpRaw = null; this.v.help = false; this.cardOf = ''; e.style.opacity = 0; this.later.set('helpX', 0.32, () => { if (!this.v.help) e.classList.remove('in'); }); }
  // what a key would do right here; call it again and again while it is true (on a phone the sign itself is the button: no key on it)
  prompt(id, html, sec = 0.5, key = 'e') { const P = this.pr; if (P.on && this.prId !== id && (RANK[this.prId] || 2) > (RANK[id] || 2)) return; this.prT = sec; this.prId = id; this.prK = key; if (P.html !== html) { P.html = html; P.innerHTML = translate(this.g.input.device === 'touch' ? html.replace(/^<b>[A-Z]<\/b>\s*/, '') : html); } if (!P.on) { P.on = true; P.style.display = 'flex'; } }
  notify(text, ic) { this.feed(rich(text), ic || signOf(String(text))); }
  // news above the map: at most three at a time, the rest wait (not for long: old news is no news). The same news again counts up and stays a little longer, 12 s at most;
  // whoever goes on repeating it after that is not heard for a while
  feed(html, ic = 'alert', sec = 4.8) {
    for (const d of this.el.feed.children) if (d.h === html && !d.gone) { d.n = (d.n || 1) + 1; let e = d.querySelector('em'); if (!e) d.lastChild.appendChild((e = document.createElement('em'))); e.textContent = '×' + d.n; d.t = Math.min(sec, 12 - d.age); return; }
    if (this.tired.has(html) || this.fq.some((x) => x.html === html)) return; this.fq.push({ html, ic, sec, age: 0 }); if (this.fq.length > 6) this.fq.shift(); this.pump();
  }
  pump() {
    const box = this.el.feed; if (this.pumpT > 0 || !this.fq.length || box.children.length >= (document.body.classList.contains('touch') ? 2 : 3)) return; this.pumpT = 0.42;
    const x = this.fq.shift(), d = document.createElement('div'); d.h = x.html; d.t = x.sec; d.age = 0; d.innerHTML = svg(x.ic) + `<span>${x.html}</span>`; box.appendChild(d);
  }
  drop(d) { d.gone = true; d.t = 0.32; d.classList.remove('in'); if (d.age > 11.5) this.tired.set(d.h, 15); }
  news(dt) {
    this.pumpT = (this.pumpT || 0) - dt; const L = this.el.feed.children; for (let i = L.length - 1; i >= 0; i--) { const d = L[i]; d.age += dt; if (!d.gone && d.age > 0.03 && !d.lit) { d.lit = true; d.classList.add('in'); } if ((d.t -= dt) <= 0) { if (d.gone) d.remove(); else this.drop(d); } }
    if (this.fq.length) { for (const x of this.fq) x.age += dt; while (this.fq.length && this.fq[0].age > 10) this.fq.shift(); this.pump(); } if (this.tired.size) for (const [h, t] of this.tired) if (t <= dt) this.tired.delete(h); else this.tired.set(h, t - dt);
  }
  subtitle(html, dur = 5) { if (!html) { if (this.later.has('sub')) this.untime(this.el.sub, 'sub'); return; } this.el.sub.innerHTML = translate(html); this.timed(this.el.sub, 'sub', dur); }
  area(name) { this.el.area.textContent = name; this.timed(this.el.area, 'area', 4); }
  vehicleName(name) { this.el.veh.textContent = name; this.timed(this.el.veh, 'veh', 4); }
  radio(name, genre) { const r = this.el.radio; r.children[1].textContent = name; r.children[2].textContent = genre || ''; this.timed(r, 'radio', 3); }
  hurt(k) { this.regT = 0; this.hurtA = Math.min(1, this.hurtA + k * 0.8 + 0.15); this.g.input.pad.rumble(0.35 + k * 0.5, 0.5, 160); }
  // an arc points to where the shot came from
  hitFrom(pos) {
    const P = this.g.player.renderPos, y = this.g.cam.yaw, dx = pos.x - P.x, dz = pos.z - P.z, a = Math.atan2(-Math.cos(y) * dx + Math.sin(y) * dz, Math.sin(y) * dx + Math.cos(y) * dz), e = this.el.hit;
    e.style.transform = `rotate(${((a * 180) / Math.PI).toFixed(0)}deg)`; if (e.animate) e.animate([{ opacity: 1 }, { opacity: 1, offset: 0.35 }, { opacity: 0 }], { duration: 1100 });
  }
  carDamage() {}
  wantedUp() {}
  hitMarker(ped) { if (ped) this.xhHit = 0.18; }
  // the title in the middle. It goes after a few seconds whatever it says; only LIGHTS OUT and ARRESTED stay, until he is back on his feet
  big(text, sub = '', pass = false, sec = pass ? 3.8 : 4.2) {
    const b = this.el.big, over = this.g.deathT !== undefined && this.g.deathT < 1; this.later.stop('big'); this.bigOver = !!text && over; document.body.classList.toggle('titled', !!text); if (!text) { b.style.opacity = 0; return; }
    b.className = 'hud-big ' + (over ? 'end' : pass && /^(Mission|Replay|Side job)/.test(sub) ? 'start' : pass ? 'pass' : 'fail'); b.children[0].textContent = text; b.children[1].textContent = sub; b.style.opacity = 1; if (!over) this.later.set('big', sec, () => this.big(null));
  }
  // everything that was said about the place, the job or the life that is over now. all: the news as well (another game)
  wipe(all) {
    const L = this.later; if (HWX.lists) HWX.lists.shut(); this.big(null); this.hideHelp(); for (const [k, e] of [['sub', this.el.sub], ['radio', this.el.radio], ['area', this.el.area], ['veh', this.el.veh]]) if (L.has(k)) this.untime(e, k); this.pr.on = false; this.pr.style.display = 'none'; if (HWX.flightHud) HWX.flightHud.clearTip();
    if (all) { this.timer(null); this.goal = null; this.fq.length = 0; this.tired.clear(); this.el.feed.textContent = ''; if (this.g.police.ui) this.g.police.ui.wipe(); }
  }
  timer(sec) {
    const e = this.el.timer; if (sec == null) { this.tmP = undefined; this.set('tm', '', () => { e.style.display = 'none'; }); return; }
    const c = Math.ceil(sec), down = this.tmP !== undefined && sec < this.tmP; this.tmP = sec; this.set('tm', `${Math.floor(c / 60)}:${String(c % 60).padStart(2, '0')}`, (t) => { e.style.display = 'block'; e.textContent = t; }); this.set('tmL', c <= 10 && down, (v) => e.classList.toggle('low', v));
  }

  // what the running job wants right now
  objective() {
    const g = this.g, M = g.missions && (g.missions.active || g.missions.hwAct); if (g.deathT !== undefined) return ''; if (!M) return this.goal && !g.police.wanted ? this.goal.text : ''; const d = M.def.id;
    if (M.stage >= 1 && !M.inCar) return 'Get back in the <b>car</b>.'; if (d === 'heat') return 'Lose the police.';
    if (d === 'joyride') return M.stage ? `Checkpoint <b>${M.cp + 1}</b> of ${M.route.length}` : 'Get in the <b>red supercar</b>';
    if (d === 'wheelman') return M.stage ? (g.police.wanted > 0 ? 'Lose the police, then stop in the <b>garage</b> marker.' : 'Stop in the yellow marker at the <b>garage</b>.') : 'Steal the <b>Prototype X</b>.';
    return M.obj || '';
  }

  // put somewhere else (cheat, stairs, taxi): the words about the old place go. What was said in the same moment belongs to the new one
  moved(q) {
    const o = this.wasAt || (this.wasAt = q.clone()), far = Math.hypot(q.x - o.x, q.z - o.z) > 120; o.copy(q); if (!far) return; if (HWX.lists) HWX.lists.shut(); const L = this.later; if (L.age('sub') > 0.4) this.subtitle(''); if (this.v.help && L.age('help') > 0.4) this.hideHelp(); this.pr.on = false; this.pr.style.display = 'none';
  }

  // ---------------- every frame ----------------
  update(dt) {
    const g = this.g, p = g.player, el = this.el, play = g.state === 'play'; this.set('root', play, (v) => { this.root.style.display = this.prompts.style.display = v ? '' : 'none'; });
    this.screens.tick(dt); if (!play) return; if (this.mapOpen) this.big2.tick(dt); if (g.paused || this.mapOpen) return;
    this.later.tick(dt); this.news(dt); if (this.bigOver && g.deathT === undefined) this.big(null); this.moved(p.renderPos);
    // health comes back slowly up to 60 when nothing has hit you for a while
    this.regT = (this.regT || 0) + dt; if (g.deathT === undefined && p.state !== 'dead' && p.state !== 'busted' && this.regT > 6 && p.health > 0 && p.health < 60) p.health = Math.min(60, p.health + dt * 2.5);
    this.mmT = (this.mmT || 0) + dt; if (this.mmT > 1 / 31) { this.maps.track(this.mmT); this.mmT = 0; this.maps.mini(el.mm, this.mmQ, this.dpr); }

    const hp = clamp(Math.ceil(p.health), 0, 100), ar = clamp(Math.ceil(p.armor), 0, 100); this.set('hp', hp, (v) => { el.hp.style.transform = `scaleX(${v / 100})`; this.hpT = 4; }); this.set('ar', ar, (v) => { el.ar.style.transform = `scaleX(${v / 100})`; this.hpT = 4; }); this.hpT -= dt;
    this.set('hpOn', hp < 100 || ar > 0 || this.hpT > 0, (v) => el.hpB.classList.toggle('off', !v)); this.set('arOn', ar > 0, (v) => el.arB.classList.toggle('off', !v)); this.set('low', hp < 25 && p.state !== 'dead', (v) => { el.hpB.classList.toggle('low', v); el.hurt.classList.toggle('low', v); });
    this.hurtA = Math.max(0, this.hurtA - dt * 0.8); this.set('hurt', Math.round(this.hurtA * 20) / 20, (v) => { el.hurt.style.opacity = v; });

    // money and time show up when the money changes, in shops, and at the start (a loaded game sets hud.money itself: that is no income)
    if (p.money !== this.mSeen) { const d = p.money - (this.mSeen ?? p.money); this.mSeen = p.money; this.cashT = Math.max(this.cashT, 5); if (d && this.money !== p.money) { this.plusT = 2.6; el.plus.textContent = (d > 0 ? '+$' : '−$') + Math.abs(d).toLocaleString('en-US'); el.plus.classList.toggle('minus', d < 0); } }
    this.cashT -= dt; this.plusT = (this.plusT || 0) - dt; const cash = this.cashT > 0 || this.cursor; this.set('cash', cash, (v) => { el.cash.classList.toggle('off', !v); el.clock.classList.toggle('off', !v); }); this.set('plus', this.plusT > 0, (v) => el.plus.classList.toggle('off', !v));
    if (cash) {
      this.money += (p.money - this.money) * Math.min(1, dt * 6); if (Math.abs(p.money - this.money) < 1) this.money = p.money; if ((this.moT = (this.moT || 0) + dt) > 0.05) { this.moT = 0; this.set('mo', Math.round(this.money), (v) => { el.money.textContent = '$' + v.toLocaleString('en-US'); }); }
      const h = g.sky.hour, m = Math.floor(h) * 60 + Math.floor((h % 1) * 60); this.set('clock', m, (v) => { el.clock.textContent = `${String(Math.floor(v / 60)).padStart(2, '0')}:${String(v % 60).padStart(2, '0')}`; });
    }
    // goal of the running job
    this.set('obj', this.objective(), (t) => { el.obj.classList.toggle('on', !!t); if (t) { el.objT.innerHTML = t; el.obj.classList.remove('new'); void el.obj.offsetWidth; el.obj.classList.add('new'); } });
    // the weapon: always with a gun in hand, for a moment after a change otherwise. features/arsenal.js fills in name and rounds
    if (p.weapon !== this.lastWeapon) { this.lastWeapon = p.weapon; this.wpnT = 3; } this.wpnT -= dt; const foot = p.state === 'foot', gun = HWX.weapon ? HWX.weapon.kind !== 'melee' : p.weapon === 'pistol';
    this.set('wpn', foot && (gun || (this.wpnT > 0 && p.weapon !== 'fists')), (v) => { this.later.stop('wpn'); el.wpn.classList.toggle('off', !v); if (v) el.wpn.style.display = ''; else this.later.set('wpn', 0.42, () => { el.wpn.style.display = 'none'; }); });
    // car display, ten times a second
    const v = p.state === 'car' ? p.vehicle : null; this.set('car', !!v, (on) => { el.speed.style.display = on ? 'block' : 'none'; el.rev.style.display = on ? 'flex' : 'none'; if (!on) { el.dmg.style.display = 'none'; this.v.dmgOn = false; } });
    if (v && (this.spT = (this.spT || 0) - dt) <= 0) {
      this.spT = 0.1; this.set('sp', Math.round(Math.abs(v.speed) * 3.6), (x) => { el.speed.firstChild.nodeValue = x; }); this.set('gear', v.speed < -0.6 ? 'R' : String(v.gear || 1), (x) => { el.revN.textContent = x; }); this.set('rev', Math.round(clamp((v.rpm || 0) / (v.T.fast ? 7400 : 6000), 0, 1) * 25), (x) => { el.revI.style.clipPath = `inset(0 ${100 - x * 4}% 0 0)`; });
      this.set('dmgOn', v.health < 980, (x) => { el.dmg.style.display = x ? 'block' : 'none'; }); this.set('dmg', Math.round(clamp(v.health / 10, 0, 100)), (x) => { el.dmgi.style.width = x + '%'; el.dmgi.style.background = x < 30 ? '#ff6a5a' : '#ffb35c'; });
    }
    if ((this.colT = (this.colT || 0) - dt) <= 0) { this.colT = 0.6; this.columns(); }
    if (this.pr.on && (this.prT -= dt) <= 0) { this.pr.on = false; this.pr.style.display = 'none'; }
    this.set('fps', !!g.settings.showFps, (x) => { el.fps.style.display = x ? 'block' : 'none'; });
    if (g.settings.showFps && (this.fpT = (this.fpT ?? 1) + dt) > 0.5) { this.fpT = 0; el.fps.textContent = `${Math.round(g.fps)} fps · ${g.tune ? g.tune.words() : ''} · ${g.engine.renderer.info.render.calls} draws`; }
  }
}
