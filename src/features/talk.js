// What people in the street say: one short line over their head and a voice nobody can quite make out. Rare, never the same line twice in a row.
//   HWX.talk.say(p, topic, { gap, far, sure })   p: a Ped · topic: a list below · gap: seconds of silence on this topic afterwards · sure: also when somebody else has just spoken
//   HWX.talk.line(p, text)                        exactly this
// Three bubbles at most; whoever speaks nearer takes the place of somebody farther away.
import * as THREE from 'three';
import { HWX } from '../core/hooks.js';

export const LINES = {
  bump: ['Hey! Eyes up front!', 'Ow. That was my foot.', 'The pavement is this wide, look.', 'Careful, I just had lunch.', 'Do I look like a door?', 'You break it, you buy it.', 'Wow. No sorry? Okay.', 'My smoothie almost died.'],
  bump2: ['Again?!', 'You did that on purpose.', 'Keep walking, pal.', 'I have a cousin who boxes.', 'One more time. I dare you.'],
  shove: ['Back off!', 'I said watch it!', 'That is IT.'],
  stare: ['What?', 'Do I know you?', 'Is there something on my face?', 'You are in my sun.', 'Take a picture. Actually, don’t.', 'Can I help you?', 'This is getting weird.', 'I am married, by the way.', 'Blink twice if you are lost.', 'Are you a statue? Is this a show?'],
  hello: ['Morning.', 'Nice day.', 'How is it going?', 'Hot today, huh?', 'Love the shoes.', 'You look like trouble. I like it.'],
  siren: ['Here we go again.', 'Not me this time!', 'That is the third one today.', 'Somebody is having a bad day.', 'My ears!', 'They are always late.', 'Bet it is about a parking spot.', 'Is it Tuesday already?', 'Wave at them, go on.'],
  nervous: ['Oh no. Oh no no no.', 'Just act normal…', 'I was never here.', 'Not today, not today.'],
  gun: ['Please! I have fish at home!', 'Okay! Okay! Hands are up!', 'Take the wallet. It is empty!', 'I didn’t see anything!', 'Don’t! It is my birthday!', 'You can have my phone! It is cracked!', 'I will never complain again!', 'Not the face!'],
  gunrun: ['That is a GUN!', 'RUN!', 'Nope nope nope!', 'Somebody call somebody!'],
  shots: ['Gunshots!', 'Get down!', 'Everybody run!', 'Where is my sister?!', 'Behind the car! Quick!'],
  farshots: ['Fireworks? In daylight?', 'Was that a car?', 'I don’t like that sound.', 'We should go inside.'],
  thief: ['HEY! That is MY car!', 'Come back! My lunch is in there!', 'It is not even paid off!', 'The brakes don’t work! Ha!', 'My kids’ seats are in there! Empty! But still!', 'You can’t even drive that!', 'I just WASHED that!'],
  window: ['Open up! OPEN!', 'Get OUT of my car!', 'I know where you… sit!', 'That is my seat!'],
  gone: ['…I am going to be so late.', 'Great. Now I walk.', 'It pulls to the left! Good luck!'],
  crash: ['Oh, that is going to be expensive.', 'Is anybody hurt?', 'Did you see that?!', 'And that is why I walk.', 'I got it on video!', 'Ten out of ten.', 'Don’t move them! Or do? I don’t know!'],
  help: ['We need an ambulance. Yes, now!', 'Somebody is hurt, come quick!'],
  body: ['Hey. Hey! Can you hear me?', 'Oh my god…', 'Somebody help, please!', 'They were just standing there…'],
  car: ['Is that real?', 'How much is that thing?', 'One selfie. Just one.', 'My whole street costs less.', 'Does it come in beige?', 'Can I sit in it? No? Okay.', 'What does it drink per mile?', 'Rent or own?'],
  fight: ['You parked in MY spot!', 'Say that again!', 'That was my sandwich!', 'She is MY sister!', 'You started it in second grade!'],
  crowdfight: ['Fight! Fight!', 'Ten bucks on the short one.', 'Break it up, guys.', 'Oh, that hurt ME.', 'Use your words!'],
  lamp: ['OW. …No, not you, Mom.', 'Who put that there?!', 'Hold on, I just hit a pole.', 'I am fine! Nobody saw it.'],
  drunk: ['I love this street. I LOVE it.', 'The moon is following me.', 'Which one of you is my taxi?', 'I am not lost. The house is.', 'Shh. The palms are listening.'],
  rain: ['My hair!', 'The app said SUN.', 'Of course. No umbrella.', 'It is only water. It is only water.'],
  speed: ['Slow down!', 'This is a STREET!', 'Where is the fire?!', 'Learn to drive!'],
  walktalk: ['No, YOU hang up.', 'I am five minutes away. I am not.', 'He said what?!', 'Mom, I am eating. Yes. Vegetables.', 'So I told the shark…', 'Sell it. Sell all of it. The lamp too.', 'She named the dog after ME.'],
  chat: ['And then the parrot answered!', 'I swear, a tank. On my street.', 'Rent went up again.', 'He wears socks to the beach.', 'I would never tell anybody. So listen…', 'Best tacos in town, trust me.', 'She left him for a sailor.'],
  mugshove: ['Hey! Rude!', 'What is his hurry?', 'My coffee!!'],
  robbed: ['Stop him! My bag!', 'Thief! THIEF!', 'He has my bag! Stop him!'],
  robbed2: ['I can’t… run… any more.', 'I am wearing the wrong shoes for this!', 'My whole life is in there!'],
  mugger: ['Move! MOVE!', 'Leave me alone, man!', 'Why are you so FAST?', 'It is just a bag!', 'Go catch somebody else!'],
  quit: ['Okay! Okay! Take it!', 'I give up. I hate running.', 'Here! Take the bag! Not the face!', 'You win. My lungs quit.'],
  thanks: ['You are a hero! Take this.', 'My keys! My photos! Thank you!', 'I was about to go get him myself. Really.', 'Nobody runs for anybody any more. Thank you.'],
  wheels: ['Go go GO!', 'Drive! DRIVE!'],
};
const T = (HWX.talk = { LINES, on: 1, n: 0, last: [] }), rnd = Math.random, quiet = {}, _v = new THREE.Vector3();
let g = null, els = null, clock = 0, all = 0;

const used = new Map(); // topic -> lines already heard; when all of them were, they start again (but never with the last one)
function pick(topic) { const L = LINES[topic]; if (!L) return null; let U = used.get(topic); if (!U || U.size >= L.length) { const last = U && U.last; used.set(topic, (U = new Set(last !== undefined && L.length > 1 ? [last] : []))); } const F = L.map((_, i) => i).filter((i) => !U.has(i)), i = F[Math.floor(rnd() * F.length)]; U.add(i); U.last = i; return L[i]; }

T.say = (p, topic, { gap = 6, far = 26, sure = false } = {}) => {
  if (!T.on || !g || !p || !p.alive || g.state !== 'play' || clock < (quiet[topic] || 0) || (!sure && clock < all)) return false; const d = p.pos.distanceTo(g.player.renderPos); if (d > far) return false;
  const s = pick(topic); if (!s || !T.line(p, s, d)) return false; quiet[topic] = clock + gap * (0.8 + rnd() * 0.6); return true;
};
T.line = (p, text, d = p.pos.distanceTo(g.player.renderPos)) => {
  mount(); if (!els) return false; let e = els.find((q) => q.p === p) || els.find((q) => !q.p); if (!e) { e = els.reduce((a, b) => (b.d > a.d ? b : a)); if (e.d < d) return false; }
  e.p = p; e.d = d; e.t = 1.5 + text.length * 0.055; e.firstChild.textContent = text; e.shown = undefined; all = clock + 1.6; T.n++; T.last.unshift(text); T.last.length = Math.min(T.last.length, 12);
  const shout = /!/.test(text); g.audio.play(p.c.g === 'f' ? 'say_f' : 'say_m', { pos: p.pos, vol: shout ? 1.25 : 0.8, len: Math.min(1, text.length / 34), up: shout ? 1.08 : 1 }); return true;
};
function mount() {
  if (els || !g.hud || !g.hud.root) return; const st = document.createElement('style');
  st.textContent = '.hwt{position:absolute;left:0;top:0;display:none;will-change:transform;pointer-events:none}.hwt span{display:block;transform:translate(-50%,-100%);white-space:nowrap;padding:4px 9px;border-radius:9px;background:rgba(12,16,22,.72);color:#fff;font:600 13px Inter,sans-serif;text-shadow:0 1px 2px rgba(0,0,0,.6)}@media (max-width:760px){.hwt span{font-size:11.5px;padding:3px 7px}}'; document.head.appendChild(st);
  els = [0, 1, 2].map(() => { const e = document.createElement('div'); e.className = 'hwt'; e.appendChild(document.createElement('span')); g.hud.root.appendChild(e); return e; });
}
HWX.boot.push((g0) => { g = g0; });
HWX.tick.push((g0, dt) => {
  g = g0; clock += dt; if (!els) return; const cam = g.engine.camera, w = innerWidth, h = innerHeight, off = g.state !== 'play' || g.paused || (g.hud && g.hud.mapOpen);
  for (const e of els) {
    const p = e.p; if (!p) continue; e.t -= dt; let on = e.t > 0 && p.alive && p.state !== 'down' && !off && !p.away; if (e.t <= 0 || !p.alive || g.peds.list.indexOf(p) < 0) { e.p = null; on = false; }
    if (on) { _v.set(p.pos.x, p.pos.y + 2.0 * (p.c.size || 1) - (p.low ? 0.6 : 0), p.pos.z).project(cam); on = _v.z < 1 && Math.abs(_v.x) < 0.98 && Math.abs(_v.y) < 0.95; if (on) e.style.transform = `translate3d(${(((_v.x + 1) / 2) * w).toFixed(1)}px,${(((1 - _v.y) / 2) * h).toFixed(1)}px,0)`; }
    if (e.shown !== on) { e.shown = on; e.style.display = on ? 'block' : 'none'; }
  }
});
