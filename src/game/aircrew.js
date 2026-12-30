// The people in the other aircraft: what they are called, how they fly, what their aircraft looks like and what they say on the radio.
//   hp      hits of the gun it takes (a missile is always enough)      miss    how far beside him they shoot (m)      nerve  seconds until they stop running and come round to attack (0 = never)
//   gap     how far ahead of him they fly while he hunts them          quick   how hard they turn (1 = as hard as he can)      flares  how many missiles they can fool
//   moves   what they do when he is behind them, and how often         coat    colour over the grey paint, or the name of a paint of their own (features/jet-paint.js)
// One line of the radio is at most twelve words; `say()` never lets two people talk at once.
import { HWX } from '../core/hooks.js';

export const CREW = {
  dobbs: { bait: 1, easy: 1.3, name: 'Dobbs', rank: 'rookie', hp: 55, miss: 17, nerve: 0, gap: 100, quick: 0.55, flares: 0, coat: [1.25, 0.82, 0.42], moves: { straight: 3, weave: 4, dive: 1, breaks: 1 }, say: {
    hello: ['Dobbs here. I see him. He looks bigger than in training.', 'Dobbs again. Please be nice to me today.'], hunted: ['He is behind me! What do I do now?', 'Is he still there? He is still there!', 'I am turning! I think I am turning!'], hit: ['That was my wing! I need that wing!', 'Something is on fire and I think it is me!'], hunting: ['I am behind him! Is this right?'], over: ['Oops. Too fast.'], out: ['I am out! Tell my mum I am fine!', 'Not again! This is my third parachute!'], miss: ['Sorry! Sorry!'] } },
  pickle: { easy: 1.15, name: 'Pickle', rank: 'rookie', hp: 60, miss: 14, rockets: 1, nerve: 7, gap: 105, quick: 0.62, flares: 1, coat: [0.66, 1.0, 0.42], moves: { weave: 3, barrel: 2, breaks: 2, dive: 2, straight: 1 }, say: {
    hello: ['Pickle here. Easy. I do this on my phone.', 'Me again. I have practised. On my phone.'], hunted: ['Watch this. My phone calls it a barrel roll!', 'How do I pause this?'], hit: ['Hey! This one was new!', 'Low battery! I mean, fire! Fire!'], hunting: ['Got you now, old man!'], over: ['Where did he go?'], out: ['Game over. Jumping out!'], miss: ['That should have been a hit!'] } },
  salt: { bait: 1, easy: 0.85, name: 'Salt', rank: 'pair', hp: 85, miss: 9, rockets: 1, nerve: 8, gap: 118, quick: 0.86, flares: 1, coat: [1.75, 1.75, 1.7], moves: { breaks: 3, barrel: 2, climb: 2, zigzag: 2, dive: 2, route: 4 }, say: {
    hello: ['Salt here. Look at me, darling. Only at me.', 'Salt. Still pretty, still faster than you.'], hunted: ['Good boy. Follow me. Do not look back.', 'He likes me, Pepper. Take your time.'], hit: ['He scratched the white paint. Unforgivable.'], hunting: ['My turn to look at you.'], over: ['He stopped in the air! Who does that?'], out: ['Pepper, I am walking home. Finish him.'], miss: ['Hold still, please.'], alone: ['Pepper? Pepper! You will pay for that.'] } },
  pepper: { easy: 0.8, name: 'Pepper', rank: 'pair', hp: 85, miss: 7, rockets: 2, nerve: 2, gap: 118, quick: 0.9, flares: 1, coat: [0.13, 0.13, 0.16], moves: { breaks: 3, zigzag: 3, loop: 2, brake: 2, route: 3 }, say: {
    hello: ['And Pepper. I am the one you do not see.'], hunted: ['Wrong one! Chase her, not me!', 'Salt, he is on me. That was not the plan.'], hit: ['Ow. Fine. Now it is personal.'], hunting: ['Behind you. Right behind you.', 'He never looks back. Nobody ever does.'], over: ['He braked. Clever. I hate clever.'], out: ['Pepper is out. Somebody catch my jet.'], miss: ['Next one goes in.'], alone: ['You shot Salt? Nobody shoots Salt.'] } },
  krol: { easy: 0.65, name: 'Major Krol', rank: 'major', hp: 170, miss: 6, rockets: 3, nerve: 4, gap: 125, quick: 1, flares: 2, coat: [0.42, 0.5, 0.24], moves: { zigzag: 3, brake: 3, loop: 2, barrel: 1, climb: 2, route: 4, breaks: 2 }, say: {
    hello: ['Major Krol. Children, go home. I do this one myself.'], hunted: ['I flew like that when I was ten.', 'Closer. Come closer. That is it.'], hit: ['Forty years without a scratch. Until you.'], hunting: ['Look in your mirror, child.'], over: ['Ha! Brakes! Somebody taught you well.'], out: ['Well. There goes my pension.'], miss: ['I only wanted to wake you up.'], fool: ['Flares, child. Look them up.'] } },
  finch: { bait: 1, easy: 1, name: 'Finch', rank: 'wing', hp: 75, miss: 11, rockets: 1, nerve: 9, gap: 110, quick: 0.8, flares: 1, coat: [0.55, 0.75, 1.35], moves: { breaks: 2, weave: 2, barrel: 2, climb: 1, route: 2 }, say: {
    hello: ['Finch. I just carry his coffee.'], hunted: ['Major? He is following me, Major!'], hit: ['The coffee! He hit the coffee!'], hunting: ['Behind him, Major. What now?'], over: ['I lost him. Do not tell the Major.'], out: ['Sorry about the coffee, Major.'], miss: ['Close?'] } },
};
// whoever he has pulled out of the sea does not shoot at him the next time
export const THANKS = { Dobbs: 'Him? He fished me out of the sea. I see nobody here.', Pickle: 'That is my friend! My radar is broken. Bye!', Salt: 'I owe you a dry hairdo, darling. Not today.', Pepper: 'You saved me from a shark. Even Pepper has rules.', 'Major Krol': 'My engine makes a strange noise. I must go home. Understood?', Finch: 'You saved my cup. I will not shoot.' };
// the base on the radio, between two pairs
export const TOWER = ['Dobbs and Pickle walk home. Again. Send Salt and Pepper.', 'Salt and Pepper are down? Somebody wake the Major.'];
export const WAVES = [['dobbs', 'pickle'], ['salt', 'pepper'], ['krol', 'finch']];

// ---------- the radio ----------
const R = { t: 0, last: 0, used: new Map() };
export const radio = R; HWX.airRadio = R;
// who says what kind of thing. big: it may interrupt the pause between two lines
export function say(who, kind, big = false) {
  const L = who && who.say && who.say[kind]; if (!L || !L.length) return false; if (R.t < (big ? 1.2 : 6)) return false; const key = who.name + kind, n = R.used.get(key) || 0; if (!big && n >= L.length * 2) return false; R.used.set(key, n + 1); return talk(who.name, L[n % L.length]);
}
export function talk(name, line, sec = 3.6) { const g = HWX.g; if (HWX.offer && HWX.offer.now) return false; R.t = 0; R.n = (R.n || 0) + 1; g.hud.subtitle(`<b>${name}</b>&ensp;${line}`, sec); if (HWX.airSound) HWX.airSound.radio(name, line); return true; }
export const tick = (dt) => { R.t += dt; };
export const forget = () => { R.used.clear(); };
