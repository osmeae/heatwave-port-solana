// The people in the police cars. Always the same few, so that the player gets to know them: what they are like is how they drive, what they say and how they fail.
//   pace, corner   how fast on the straight and into a bend (1 = what the car can really do; more = into the shop window)
//   pit            how well a push at the back wheel works · ram: how much they like to hit you · err: how often something goes wrong · back: metres they stay behind
//   stars          when they are on duty
// {c} in a line = the player's car ("Corvina"), {n} = a number
export const CREW = {
  bellamy: {
    n: 'Bellamy', stars: [1, 3], pace: 0.84, corner: 0.84, pit: 0, ram: 0, err: 0.12, back: 15,
    join: ['{n} days to my pension. I drive carefully.', 'Bellamy here. {n} days to go. No heroics.', 'I am behind them. Far behind them.', 'My wife says hello. I am in pursuit.'],
    crash: ['That was the kerb. The kerb was not there yesterday.', 'I am fine. My coffee is not.'],
    wreck: ['Well. I will walk.', 'I had this car for nineteen years.', 'Tell my wife I will be late.'],
    miss: ['They went the other way. Good for them.', 'I saw nothing. I was parking.'],
  },
  pim: {
    n: 'Pim', stars: [1, 4], pace: 1.06, corner: 1.5, pit: 0.35, ram: 0.7, err: 1, back: 7,
    join: ['Pim here! First week! Where is the siren? Oh.', 'I have got them! I have… which button?', 'This is just like the video game!', 'Pim is on it! Do not tell my mother.'],
    crash: ['Ow. Is that a lamp post? It was.', 'Sorry! Sorry, everybody!', 'The road moved. I swear it moved.'],
    wreck: ['Is this… do I have to pay for this?', 'The car stopped. Also the wheels left.', 'Chief? I need a new car. Again.'],
    miss: ['Where did they go? Behind me? Why behind me?', 'Wrong street. Very wrong street.'],
  },
  ortega: {
    n: 'Ortega', stars: [2, 5], pace: 1.04, corner: 1.05, pit: 1, ram: 0.6, err: 0, back: 7,
    join: ['Ortega. I have them.', 'Ortega in pursuit. Stay out of my way.', 'I know where that {c} is going.'],
    crash: ['Not my best.', 'Paint. Only paint.'],
    wreck: ['They are good. Write that down.', 'Ortega is out. Respect.'],
    miss: ['Nice move.', 'They read us.'],
  },
  brandt: {
    n: 'Brandt', stars: [2, 5], pace: 1.12, corner: 1.16, pit: 0.6, ram: 1.7, err: 0.45, back: 4,
    join: ['Brandt! Everybody move, or get hit!', 'Finally something to hit.', 'I am going THROUGH them!'],
    crash: ['HA! Did you see that?', 'That wall started it!'],
    wreck: ['Worth it!', 'Somebody bring me another one!', 'The airbag punched me first.'],
    miss: ['COWARD! COME BACK!', 'Stand still, will you!'],
  },
  lind: {
    n: 'The Linds', stars: [2, 5], pace: 1, corner: 1.1, pit: 0.6, ram: 0.8, err: 0.6, back: 7,
    join: ['“Left!” “Right!” “LEFT!” The Linds are coming.', '“My brother drives.” “My sister shouts.”', '“Is that them?” “That is a bus.”'],
    crash: ['“I said left.” “You said right.”', '“You are paying.” “You are driving!”'],
    wreck: ['“Mum gave us that car.” “The city did.”', '“Told you.” “Do not start.”'],
    miss: ['“You blinked.” “YOU blinked.”', '“They waved at us.” “They did not wave.”'],
  },
  okoro: {
    n: 'Okoro', stars: [3, 5], pace: 1.08, corner: 1.04, pit: 0.9, ram: 0.9, err: 0.05, back: 6,
    join: ['Okoro. I will be in front of them soon.', 'Okoro. Closing. Leave me the corner.'],
    crash: ['Noted.', 'Still rolling.'],
    wreck: ['Okoro is out. You owe me one, {c}.', 'Good driving. Annoying driving.'],
    miss: ['They saw it coming.', 'Reset. We go again.'],
  },
  tate: { // the armoured truck
    n: 'Tate', stars: [4, 5], truck: 1, pace: 1, corner: 0.95, pit: 0.2, ram: 1.8, err: 0.2, back: 4,
    join: ['Tate. Three tonnes. Say goodbye.', 'The truck is here. Mind your bumper.'],
    crash: ['Did I hit something? I never know.', 'What was that? A house?'],
    wreck: ['Impossible. This is a TRUCK.', 'Nobody tips the truck. Nobody!'],
    miss: ['It does not turn well. Nobody told me.', 'Brakes! Brakes! …Those are the brakes.'],
  },
};
// the ones who give the orders
export const CHIEF = 'Chief Dorsey', SKY = 'Skylark';
export const pick = (a) => a[Math.floor(Math.random() * a.length)];

// who comes next: on duty at this level, not on the street already, and not the one who came last
export function choose(P, stars, truck, last) {
  const busy = new Set(P.units.filter((u) => u.who && !u.v.dead && !u.out).map((u) => u.who)), L = Object.entries(CREW).filter(([k, c]) => !!c.truck === !!truck && stars >= c.stars[0] && stars <= c.stars[1] && !busy.has(c) && k !== last);
  if (!L.length) return null; return pick(L);
}
