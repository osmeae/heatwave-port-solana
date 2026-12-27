// What a start needs and what can wait. Plain data, shared by the game and by vite.config.js (which starts the first downloads from the page
// itself, before the game code has arrived). Paths are relative to assets/. A picture or model missing here is loaded when something asks for it.
const tex = (names, kinds = ['diff', 'nor', 'arm']) => names.flatMap((n) => kinds.map((k) => `tex/${n}_${k}.webp`));

// streets, walls and ground in view from the title camera and around the first steps
export const NEAR_TEX = [
  ...tex(['asphalt_01', 'brushed_concrete_03', 'herringbone_pavement_02', 'terrazzo_tiles', 'brown_planks_05']),
  'tex/walls_diff.webp', 'tex/walls_nor.webp', 'tex/grime.webp', 'tex/signs.webp', 'tex/rooms.webp', 'tex/decals.webp', 'tex/leaves.webp', 'tex/street.webp', 'misc/lawn.jpg', 'misc/sea.jpg', 'misc/sand.jpg', 'misc/prints.jpg', // walls, dirt, signs, rooms behind windows
];
// far away at the start (roofs, docks, brick quarters): their average colour stands in for the first seconds
export const LATER_TEX = ['tex/asphalt_02_diff.webp', ...tex(['bitumen', 'clay_roof_tiles', 'corrugated_iron', 'concrete_floor_worn_001'])];

// made by the material list but on no surface yet: fetched the moment something shows them
export const SPARE_TEX = tex(['container_side']).concat('tex/asphalt_02_nor.webp', 'tex/asphalt_02_arm.webp');

export const START_SKIES = ['sky/syferfontein_6d_clear_puresky.jpg', 'sky/syferfontein_18d_clear_puresky.jpg']; // 8:24 in the morning
export const ANIMS = 'chars/clips.json', MORE_ANIMS = 'chars/clips2.json'; // walking, standing, sitting; gestures (tools/pack_clips.mjs)
export const AVATARS = ['Male_Adult_04', 'Female_Adult_12'];

// The first people on the streets. The rest of the cast joins while the title screen is up.
export const FIRST_MEN = ['Male_Adult_01', 'Sports_Male_01', 'Male_Adult_16', 'Business_Male_06'];
export const FIRST_WOMEN = ['Sports_Female_01', 'Business_Female_01', 'Female_Adult_17', 'Female_Adult_01'];

export const FIRST_CAST = [...FIRST_MEN, ...FIRST_WOMEN];
export const PHONE_CAST = ['Business_Male_06', 'Sports_Male_01', 'Sports_Female_01', 'Business_Female_01']; // phones begin with these
export const person = (n) => `chars/${n}.glb`;
export const PROPS = ['fire_hydrant', 'exterior_aircon_unit', 'outdoor_table_chair_set_01', 'plastic_monobloc_chair_01',
  'concrete_road_barrier_02', 'wooden_picnic_table', 'lifebuoy', 'wooden_crate_01', 'Barrel_01', 'cardboard_box_01', 'covered_car', 'service_pistol'].map((n) => `props/${n}.glb`);
