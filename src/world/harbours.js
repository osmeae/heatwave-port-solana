// Where boats lie. Only numbers: features/west/edges.js builds the jetties, features/boats.js puts the boats there, the maps show them.
// JETTIES: a deck of planks on piles from x0,z0 to x1,z1 (along one axis), w wide; the end at (x0, z0) is on land.
export const DECK_Y = 0.25;
export const JETTIES = [
  { id: 'canal1', x0: -800.4, z0: -430, x1: -829, z1: -430, w: 2.4 },
  { id: 'canal2', x0: -800.4, z0: -466, x1: -827, z1: -466, w: 2.4 },
  { id: 'fun', x0: -945, z0: 592.5, x1: -945, z1: 634, w: 2.6 },
  { id: 'south', x0: -120, z0: 846, x1: -120, z1: 898, w: 2.6 },
  { id: 'southT', x0: -146, z0: 899.2, x1: -94, z1: 899.2, w: 2.4 },
  { id: 'army', x0: -954.5, z0: -330, x1: -924, z1: -330, w: 2.4, army: 1 },
];
// what the map calls them
export const HARBOURS = [{ x: -812, z: -448, name: 'Old Quay boats' }, { x: -945, z: 618, name: 'Funland pier: jet skis' }, { x: -120, z: 885, name: 'Palm Grove marina' }];
const W = Math.PI / 2, side = (w, beam) => w / 2 + 0.3 + beam / 2; // distance of a boat's middle line from the middle of the jetty
// [kind, x, z, heading (bow), colour of this one]
export const BERTHS = [
  ['yacht', -816.5, -430 + side(2.4, 4.4), -W, 0], ['race', -811, -430 - side(2.4, 2.6), -W, 0], ['skiff', -822, -430 - side(2.4, 2.05), -W, 1],
  ['run', -810, -466 + side(2.4, 2.5), -W, 1], ['jet', -821, -466 + side(2.4, 1.22), -W, 1], ['jet', -806, -466 - side(2.4, 1.22), -W, 2], ['race', -817, -466 - side(2.4, 2.6), -W, 1],
  ['jet', -945 + side(2.6, 1.22), 613, 0, 0], ['jet', -945 + side(2.6, 1.22), 618.5, 0, 1], ['jet', -945 + side(2.6, 1.22), 624, 0, 2], ['skiff', -945 - side(2.6, 2.05), 615, 0, 1], ['run', -945 - side(2.6, 2.5), 625, 0, 2],
  ['yacht', -120 + side(2.6, 4.4), 884.5, 0, 1], ['run', -120 - side(2.6, 2.5), 875, 0, 0], ['skiff', -120 - side(2.6, 2.05), 884, 0, 0], ['race', -134, 899.2 + side(2.4, 2.6), W, 2], ['jet', -106, 899.2 + side(2.4, 1.22), W, 0], ['jet', -100, 899.2 + side(2.4, 1.22), W, 1],
  ['rib', -932, -330 + side(2.4, 2.5), W, 0], ['rib', -932, -330 - side(2.4, 2.5), W, 0],
];
