// The plan of Fort Brava, the army base north of the airfield. Only numbers: features/west/fort.js builds it, the maps draw it, the army (game/army.js)
// guards it. Metres, +x east, -z north. The gate is in the east, at the end of the road that leaves the airport road.
export const FORT = { x0: -1604, x1: -966, z0: -594, z1: -236 }; // the wall
export const GATE = { x: -966, z: -251, half: 7 };
export const ROADS = { main: -251, mid: -372, x: [-984, -1240, -1590] };
export const APRON = { x0: -1586, x1: -978, z0: -508, z1: -468 };
export const STRIP = { x0: -1598, x1: -972, z: -548, w: 36 }; // the runway of the jets
export const LINKS = [-1556, -1290, -1014]; // from the apron to the runway
export const HQ = { x0: -1056, x1: -1000, z0: -288, z1: -266 };
export const PARADE = { x0: -1062, x1: -994, z0: -362, z1: -294 };
export const BARRACKS = [-1092, -1124, -1156, -1188]; export const BAR = { w: 14, z0: -356, z1: -300 };
export const MESS = { x0: -1206, x1: -1082, z0: -286, z1: -266 };
export const SHEDS = [{ z: -290, face: 1 }, { z: -334, face: -1 }]; export const POOL = { x0: -1580, x1: -1254, z0: -364, z1: -260 }; // motor pool
export const PARK = { x0: -1470, x1: -1254, z0: -462, z1: -382 }; // tanks
export const SHELTERS = [-1024, -1066, -1108, -1150]; export const SHELTER = { w: 28, z0: -462, z1: -430, h: 9 };
export const PADS = [[-1192, -444], [-1220, -444]]; // helicopters
export const FUEL = { x0: -1580, x1: -1484, z0: -462, z1: -420 }; export const BUNKERS = [[-1566, -398], [-1532, -398], [-1498, -398]];
export const TOWER = { x: -1262, z: -480 }, RADAR = { x: -1560, z: -582 }, DOME = { x: -1186, z: -582 };
export const TOWERS = [[-974, -243], [-974, -261], [-1597, -243], [-1597, -587], [-974, -587], [-1290, -587], [-1290, -243], [-974, -430], [-1597, -430]];
// where vehicles stand: [type, x, z, yaw]
export const STAND = [];
{
  const N = Math.PI, E = Math.PI / 2; for (let i = 0; i < 4; i++) STAND.push(['tank', -1290 - i * 24, -402, N], ['tank', -1290 - i * 24, -440, 0]);
  for (let i = 0; i < 7; i++) STAND.push(['mtruck', -1300 - i * 11, -290, 0]); for (let i = 0; i < 6; i++) STAND.push(['mtruck', -1420 - i * 11, -334, N]);
  for (let i = 0; i < 9; i++) STAND.push(['jeep', -1300 - i * 6.4, -334, N]); for (let i = 0; i < 6; i++) STAND.push(['jeep', -1420 - i * 6.4, -290, 0]);
  STAND.push(['jeep', -978, -262, E], ['jeep', -1012, -297, 0], ['jeep', -1019, -297, 0], ['mtruck', -1072, -376 + 14, 0], ['tank', -996, -262, E]);
}
export const JETS = [-990, -1024, -1066, -1108, -1150, -1196].map((x) => [x, -484, Math.PI]);
// where soldiers walk or stand: [x, z] stands there; [x0, z0, x1, z1] walks up and down
export const POSTS = [[-972, -244.5], [-972, -257.5], [-1028, -292], [-1262, -472], [-1200, -432]], WALKS = [[-1000, -258, -1230, -258], [-1000, -366, -1230, -366], [-1254, -379, -1470, -379], [-1300, -312, -1560, -312], [-990, -466, -1230, -466], [-1480, -470, -1290, -470], [-1590, -300, -1590, -460], [-978, -280, -978, -460]];
export const inFort = (x, z, m = 0) => x > FORT.x0 - m && x < FORT.x1 + m && z > FORT.z0 - m && z < FORT.z1 + m;
