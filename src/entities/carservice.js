// Ambulance, fire engine and street sweeper: the van and the lorry of cardesign.js in working clothes. Their pictures (lettering, stripes) go onto the sheet all cars share (caratlas.js).
// Who sends them out: game/rescue.js, game/parade.js.
export const SERVICE_TYPES = {
  ambulance: { name: 'Lifeline Ambulance', base: 'van', livery: 'rescue', mass: 2900, power: 0.95, top: 44 },
  fireengine: { name: 'Solana Fire Engine', base: 'truck', livery: 'rescue', H: 3.05, mass: 7200, power: 0.85, top: 36 },
  sweeper: { name: 'City Sweeper', base: 'truck', livery: 'works', H: 2.75, mass: 5600, power: 0.4, top: 14 },
};
export const SERVICE_PICS = { // name: [width, height in pixels, painter in pixels from the lower left corner, y up]
  ambulance: [448, 60, (g) => { g.text('AMBULANCE', 224, 31, '900 62px Arial, sans-serif', '#c4161c'); }],
  lifeline: [320, 72, (g) => { g.strokeStyle = '#c4161c'; g.lineWidth = 7; g.lineJoin = 'round'; g.beginPath(); for (const [i, p] of [[6, 36], [70, 36], [86, 60], [106, 6], [124, 48], [134, 36], [314, 36]].entries()) (i ? g.lineTo : g.moveTo).call(g, ...p); g.stroke(); g.text('LIFELINE', 232, 56, 'bold 30px Arial, sans-serif', '#23303c'); }],
  firetext: [512, 72, (g) => { g.text('SOLANA FIRE', 256, 37, '900 66px Arial, sans-serif', '#f3e6b4'); }], engine7: [96, 72, (g) => { g.text('7', 48, 37, '900 76px Arial, sans-serif', '#f3e6b4'); }],
  chevrons: [256, 128, (g) => { for (const s of [1, -1]) { g.save(); g.beginPath(); g.rect(s > 0 ? 128 : 0, 0, 128, 128); g.clip(); g.fillStyle = '#b8181b'; g.fillRect(0, 0, 256, 128); g.fillStyle = '#f2c21b'; for (let i = -1; i < 6; i++) { const x = 128 + s * i * 52; g.beginPath(); g.moveTo(x, 0); g.lineTo(x + s * 26, 0); g.lineTo(x + s * 26 - s * 90, 128); g.lineTo(x - s * 90, 128); g.closePath(); g.fill(); } g.restore(); } }],
  works: [512, 60, (g) => { g.text('SOLANA CITY WORKS', 256, 31, 'bold 46px Arial, sans-serif', '#f4f1e6'); }],
};

export function serviceDesigns({ van, truck, lightBar }) {
  const red = { c: [0.3, 0.012, 0.012], r: 0.12, k: 2, l: 4 }, blue = { c: [0.012, 0.03, 0.34], r: 0.12, k: 2, l: 5 }, alu = { c: [0.42, 0.43, 0.44], r: 0.38, m: 1 }, white = { c: [0.78, 0.78, 0.75], r: 0.4, k: 2 };
  // a flat picture or plate on both flanks: x = how far out, from z0 to z1, y0 to y1
  const flank = ({ K, pic, P }, x, z0, z1, y0, y1, mat, tile) => { const g = tile && pic(tile), M = tile ? { c: [1, 1, 1], r: 0.35, k: 6 } : mat; void P; K.face([x, y0, z1], [x, y0, z0], [x, y1, z0], [x, y1, z1], M, { uv: g && [...g(0, 0), ...g(1, 0), ...g(1, 1), ...g(0, 1)] }); K.face([-x, y0, z0], [-x, y0, z1], [-x, y1, z1], [-x, y1, z0], M, { uv: g && [...g(0, 0), ...g(1, 0), ...g(1, 1), ...g(0, 1)] }); };
  const wheelBox = ({ K, wheels, lod }, { MAT, mix }) => { if (lod < 2) K.grid(9, 2, (i, j) => { const a = mix(-0.1, Math.PI + 0.1, i / 8); return [j ? 1.08 : 0.74, 0.44 + Math.sin(a) * 0.52, wheels[1] + Math.cos(a) * 0.52]; }, MAT.dark, { both: true, flip: true }); };

  const ambulance = { ...van, show: '#f3f3ef', second: '#c4161c', rim: '#c9ccce', moulding: null, paint2: { side: [[[-2.7, 0.84], [2.7, 0.84], [2.7, 1.06], [-2.7, 1.06]]], tail: [[[-0.1, 0.84], [1.3, 0.84], [1.3, 1.06], [-0.1, 1.06]]] },
    extra: (c, lib) => { const { K, S, near, lod } = c, { MAT } = lib; lightBar(c, lib, 0.78);
      c.decal('ambulance', -2.15, 0.1, 1.36, 1.64, { cab: 1, n: near ? 12 : 4 }); if (lod < 2) c.decal('lifeline', -2.0, -0.7, 0.5, 0.79, { n: near ? 8 : 3 });
      const y = S.line(-2.2); for (const s of [1, -1]) { K.box([s * 0.55, y + 0.035, -2.3], [0.13, 0.035, 0.09], s > 0 ? red : blue, { bevel: near ? 0.015 : 0, skip: 'y-' }); if (lod < 2) for (const z of [-1.6, 0.1]) K.box([s * 0.86, 1.93, z], [0.02, 0.035, 0.09], s > 0 ? red : blue, { bevel: near ? 0.01 : 0, both: true }); } // lamps at the back and along the roof edge
      if (lod < 2) { K.box([0, 0.36, -2.74], [0.72, 0.03, 0.13], MAT.satin, { bevel: near ? 0.01 : 0 }); K.box([0, y + 0.05, -1.2], [0.36, 0.055, 0.42], white, { bevel: near ? 0.03 : 0, skip: 'y-' }); } } };

  const fireengine = { ...truck, show: '#b3161b', second: '#f2f0ea', rim: '#d9dbdd', extra: (c, lib) => { const { K, lod, near, S } = c, { MAT, mix } = lib, x = 1.1, z0 = -3.62, z1 = 0.88; lightBar(c, lib, 1.75);
    // the body: painted box with roll-up shutters, lockers between and behind the wheels
    const e = near ? 0.03 : 0; K.box([0, 1.78, (z0 + z1) / 2], [x, 0.78, (z1 - z0) / 2], MAT.paint, { bevel: e }); K.box([0, 0.8, -0.2], [x, 0.24, 1.05], MAT.paint, { bevel: e, skip: 'y+' }); K.box([0, 0.8, -3.18], [x, 0.24, 0.42], MAT.paint, { bevel: e, skip: 'y+' }); for (const s of [1, -1]) K.box([s * 0.42, 0.78, -1.2], [0.05, 0.12, 2.25], MAT.dark, {});
    const shut = (a, b, y0, y1) => { flank(c, x + 0.006, a, b, y0, y1, alu); if (near) for (let y = y0 + 0.07; y < y1; y += 0.075) for (const s of [1, -1]) K.box([s * (x + 0.007), y, (a + b) / 2], [0.004, 0.006, (b - a) / 2], MAT.satin, { skip: 'z+z-' }); }; shut(-3.5, -2.76, 1.12, 2.1); shut(-1.42, -0.42, 1.12, 2.1); shut(-0.3, 0.74, 1.12, 2.1); if (lod < 2) { shut(-1.12, -0.24, 0.62, 0.98); shut(-0.12, 0.74, 0.62, 0.98); }
    flank(c, x + 0.012, z0 + 0.03, z1 - 0.03, 1.02, 1.09, white); flank(c, x + 0.012, -2.4, -0.1, 2.18, 2.5, null, 'firetext'); flank(c, x + 0.012, -3.3, -2.9, 2.18, 2.5, null, 'engine7');
    { const g = c.pic('chevrons'); K.face([x - 0.06, 0.64, z0 - 0.012], [-x + 0.06, 0.64, z0 - 0.012], [-x + 0.06, 1.5, z0 - 0.012], [x - 0.06, 1.5, z0 - 0.012], { c: [1, 1, 1], r: 0.35, k: 6 }, { uv: g && [...g(0, 0), ...g(1, 0), ...g(1, 1), ...g(0, 1)] }); }
    for (const s of [1, -1]) { K.box([s * 0.9, 2.4, z0 - 0.03], [0.12, 0.06, 0.03], s > 0 ? red : blue, { bevel: near ? 0.012 : 0 }); K.box([s * 0.9, 0.56, z0 - 0.03], [0.1, 0.05, 0.02], { c: [0.32, 0.012, 0.012], r: 0.15, k: 2, l: 12 }, { skip: 'z+' }); if (lod < 2) for (const z of [-2.5, 0.2]) K.box([s * (x - 0.01), 2.5, z], [0.025, 0.035, 0.09], s > 0 ? red : blue, { bevel: near ? 0.01 : 0 }); }
    if (lod < 2) { // the ladder on its frame, hose on top, a white bumper with horns
      for (const s of [1, -1]) { K.box([s * 0.3 + 0.35, 2.78, -0.75], [0.025, 0.045, 2.75], alu, {}); K.box([s * 0.3 + 0.35, 2.86, -0.35], [0.02, 0.035, 2.45], alu, {}); } const n = near ? 15 : 6; for (let i = 0; i < n; i++) K.box([0.35, 2.79, mix(-3.4, 1.9, i / (n - 1))], [0.29, 0.014, 0.014], alu, {}); for (const z of [-3.2, -1.2, 0.7]) K.box([0.35, 2.64, z], [0.36, 0.09, 0.04], MAT.dark, { skip: 'y-' });
      K.box([-0.55, 2.62, -1.4], [0.34, 0.07, 1.7], { c: [0.5, 0.4, 0.2], r: 0.85 }, { bevel: near ? 0.03 : 0, skip: 'y-' }); K.box([0, 0.55, 3.3], [0.94, 0.09, 0.09], white, { bevel: near ? 0.03 : 0 }); for (const s of [1, -1]) K.tube([[s * 0.5, S.line(1.6) + 0.06, 1.35], [s * 0.5, S.line(1.6) + 0.08, 2.1]], 0.035, MAT.chrome, { n: near ? 8 : 5 }); K.box([0, 0.5, z0 - 0.16], [0.95, 0.025, 0.16], MAT.satin, {}); } wheelBox(c, lib); } };

  const sweeper = { ...truck, show: '#e8821e', second: '#f2f0ea', extra: (c, lib) => { const { K, lod, near, S, P } = c, { MAT, mix } = lib, x = 1.05, z0 = -3.45, z1 = 0.8, dull = { c: [1, 1, 1], r: 0.62, k: 1 };
    // hopper: a high box that slopes down to the back
    const prof = [[z1, 1.0], [z1, 2.45], [z1 - 0.5, 2.62], [z0 + 1.0, 2.62], [z0, 1.9], [z0, 1.0]]; K.face([x, 1.0, z1], [x, 1.0, z0], [x, 1.9, z0], [x, 2.45, z1], dull, { both: true }); K.face([x, 2.45, z1], [x, 1.9, z0], [x, 2.62, z0 + 1], [x, 2.62, z1 - 0.5], dull, { both: true }); for (let i = 0; i < 5; i++) { const a = prof[i], b = prof[i + 1]; K.face([-x, a[1], a[0]], [x, a[1], a[0]], [x, b[1], b[0]], [-x, b[1], b[0]], dull); } // (both: the other side too)
    flank(c, x + 0.012, -2.2, 0.3, 1.86, 2.18, null, 'works'); flank(c, x + 0.012, z0 + 0.05, z1 - 0.05, 1.24, 1.44, white); { const g = c.pic('chevrons'); K.face([x - 0.05, 1.05, z0 - 0.012], [-x + 0.05, 1.05, z0 - 0.012], [-x + 0.05, 1.8, z0 - 0.012], [x - 0.05, 1.8, z0 - 0.012], { c: [1, 1, 1], r: 0.35, k: 6 }, { uv: g && [...g(0, 0), ...g(1, 0), ...g(1, 1), ...g(0, 1)] }); }
    const amber = P(MAT.lens, { l: 6, r: 0.2, c: [0.9, 0.42, 0.02] }); K.box([0, S.line(1.75) + 0.09, 1.75], [0.09, 0.07, 0.09], amber, { bevel: near ? 0.03 : 0, skip: 'y-' }); K.box([0, 2.7, z0 + 1.1], [0.09, 0.07, 0.09], amber, { bevel: near ? 0.03 : 0, skip: 'y-' });
    for (const s of [1, -1]) { K.box([s * 0.42, 0.78, -1.2], [0.05, 0.12, 2.2], MAT.dark, {}); K.box([s * 0.86, 0.94, z0 - 0.02], [0.1, 0.05, 0.02], { c: [0.32, 0.012, 0.012], r: 0.15, k: 2, l: 12 }, { skip: 'z+' }); // the brushes: a dish with bristles in front of the rear wheels
      if (lod < 2) { const n = near ? 16 : 8, cx = s * 1.02, cz = 0.35; K.grid(n, 3, (i, j) => { const a = (i / n) * 2 * Math.PI, r = [0.16, 0.24, 0.42][j]; return [cx + Math.cos(a) * r, [0.3, 0.2, 0.03][j], cz + Math.sin(a) * r]; }, { c: [0.05, 0.045, 0.035], r: 0.95 }, { wi: true, both: true }); K.tube([[s * 0.5, 0.75, cz], [cx, 0.62, cz], [cx, 0.28, cz]], 0.035, MAT.dark, { n: 5 }); } }
    K.box([0, 0.5, -0.95], [0.9, 0.3, 0.42], MAT.dark, { bevel: near ? 0.05 : 0 }); void mix; wheelBox(c, lib); } };
  return { ambulance, fireengine, sweeper };
}
