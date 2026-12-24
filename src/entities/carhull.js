// The solid shape of a vehicle, taken from what is drawn. A plain box of the outer size stood 20 to 45 cm out over the round corners of a car and up to
// two metres over its bonnet, so cars hit things that they did not touch. Here the drawn mesh is cut into convex pieces (lower body and cabin; cab and
// load of a truck) made of points of the mesh itself: a piece never stands out over the drawn car. Mirrors and aerials are left out.
// Local axes as in carmodels.js: +z forward, +y up, +x left, the road at y = 0.
import * as THREE from 'three';

const known = new Map(), VIEW = [[-0.6, 12], [0, 16], [0.28, 12], [0.6, 12], [1.05, 8]], _v = new THREE.Vector3();

// all triangles of the drawn body as numbers, in its own axes
function triangles(kit, root) {
  const L = [], tri = []; if (kit) L.push([kit.lods[0].attributes.position, kit.lods[0].index, null]);
  else { root.updateWorldMatrix(true, true); const inv = root.matrixWorld.clone().invert(); root.traverse((o) => { if (o.isMesh && o.geometry.attributes.position) L.push([o.geometry.attributes.position, o.geometry.index, inv.clone().multiply(o.matrixWorld)]); }); }
  for (const [p, I, m] of L) { const n = I ? I.count : p.count; for (let i = 0; i < n; i++) { _v.fromBufferAttribute(p, I ? I.getX(i) : i); if (m) _v.applyMatrix4(m); tri.push(_v.x, _v.y, _v.z); } }
  return tri;
}

// points of the mesh that stand out furthest in many directions, for the part between two heights and two places along the car
function piece(tri, y0, y1, z0, z1, half) {
  const D = [], best = [], P = []; for (const [e, m] of VIEW) for (let a = 0; a < m; a++) { const t = (a / m) * Math.PI * 2, c = Math.cos(e); D.push(Math.sin(t) * c, Math.sin(e), Math.cos(t) * c); } D.push(0, -1, 0, 0, 1, 0); const n = D.length / 3; for (let i = 0; i < n; i++) { best.push(-1e9); P.push(0, 0, 0); }
  const put = (x, y, z) => { if (x > half || x < -half || z < z0 || z > z1) return; for (let i = 0; i < n; i++) { const s = x * D[i * 3] + y * D[i * 3 + 1] + z * D[i * 3 + 2]; if (s > best[i]) { best[i] = s; P[i * 3] = x; P[i * 3 + 1] = y; P[i * 3 + 2] = z; } } };
  for (let i = 0; i < tri.length; i += 9) for (let e = 0; e < 3; e++) {
    const a = i + e * 3, b = i + ((e + 1) % 3) * 3, ya = tri[a + 1], yb = tri[b + 1]; if (ya >= y0 && ya <= y1) put(tri[a], ya, tri[a + 2]);
    for (const L of [y0, y1]) if ((ya - L) * (yb - L) < 0) { const t = (L - ya) / (yb - ya); put(tri[a] + (tri[b] - tri[a]) * t, L, tri[a + 2] + (tri[b + 2] - tri[a + 2]) * t); }
  }
  const pts = [], seen = new Set(); for (let i = 0; i < n; i++) { if (best[i] < -1e8) continue; const q = [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]], k = q.map((v) => Math.round(v * 200)).join(); if (!seen.has(k)) { seen.add(k); pts.push(q); } }
  // leave out what changes the shape by less than 2 cm: most points do, and every point costs time in each physics step
  const far = (L, i, skip) => { let m = -1e9; for (const q of L) { if (q === skip) continue; const s = q[0] * D[i * 3] + q[1] * D[i * 3 + 1] + q[2] * D[i * 3 + 2]; if (s > m) m = s; } return m; };
  for (let k = pts.length - 1; k >= 0 && pts.length > 10; k--) { let loss = 0; for (let i = 0; i < n && loss < 0.018; i++) loss = Math.max(loss, best[i] - far(pts, i, pts[k])); if (loss < 0.018) pts.splice(k, 1); }
  const out = pts.flat();
  return out.length >= 12 ? new Float32Array(out) : null;
}

// outline on the ground: convex, counter-clockwise seen with x to the right and z up, as x, z, x, z …
function outline(parts, y1) {
  const Q = []; for (const p of parts) for (let i = 0; i < p.length; i += 3) if (p[i + 1] <= y1) Q.push([p[i], p[i + 2]]); Q.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const half = (L) => { const H = []; for (const q of L) { while (H.length > 1) { const a = H[H.length - 2], b = H[H.length - 1]; if ((b[0] - a[0]) * (q[1] - a[1]) - (b[1] - a[1]) * (q[0] - a[0]) <= 1e-5) H.pop(); else break; } H.push(q); } H.pop(); return H; };
  return Float32Array.from([...half(Q), ...half([...Q].reverse())].flat());
}

// The outline as an upright wall: with this, not with the drawn lower body, vehicles meet each other. It is 1.25 m high (and
// begins below the road, where it meets nothing else): after one step two fast cars can be up to a metre inside each other, and the physics pushes them
// apart along the shortest way. With a low wall that was up and down, and they slipped over or under each other. It bulges a little at the height of the
// centre of mass: with a flat wall the first touch was at its upper or lower edge, and that threw cars into the air. Few corners: every corner costs time.
const BELT = (T) => [[-0.2, 0.08], [Math.min(0.9, Math.max(0.5, T.H * 0.38)), 0], [1.05, 0.07]]; // height, metres inside the drawn outline
function beltOf(plan, T) {
  const Q = []; for (let i = 0; i < plan.length; i += 2) Q.push([plan[i], plan[i + 1]]);
  for (let k = 0; Q.length > 8 && k < Q.length; ) { const a = Q[(k + Q.length - 1) % Q.length], b = Q[k], c = Q[(k + 1) % Q.length], l = Math.hypot(c[0] - a[0], c[1] - a[1]) || 1; if (Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) / l < 0.025) { Q.splice(k, 1); k = Math.max(0, k - 1); } else k++; }
  return Float32Array.from(Q.flatMap(([x, z]) => { const l = Math.hypot(x, z) || 1; return BELT(T).flatMap(([y, inn]) => [x - (x / l) * inn, y, z - (z / l) * inn]); }));
}

// { low, cab (Float32Array of points, cab may be null), plan, belt, tall (box vans: their upper body is upright) }, or null when nothing is drawn (tests in Node): then the car keeps its plain box
export function carHull(type, T, model) {
  if (known.has(type)) return known.get(type); let r = null;
  if (model.kit || model.hero) {
    const tri = triangles(model.kit, model.group);
    let half = T.W / 2 + 0.02; if (model.hero) { half = 0; for (let i = 0; i < tri.length; i += 3) if (tri[i + 1] < T.belt * 0.75) half = Math.max(half, Math.abs(tri[i])); half += 0.02; }
    const y0 = T.clear + 0.18, cut = model.kit && model.kit.D.ends ? model.kit.D.ends[0] : null, top = T.H + 0.1; let low, cab;
    if (cut !== null) { low = piece(tri, y0, top, -99, cut - 0.02, half); cab = piece(tri, y0, top, cut - 0.02, 99, half); } // load and cab stand apart
    else if (T.deck) { low = piece(tri, y0, T.deck, -99, 99, half); cab = null; }
    else { const y = T.belt + (T.van ? 0 : 0.09); low = piece(tri, y0, y, -99, 99, half); cab = piece(tri, y, top, -99, 99, half); }
    if (low) { const plan = outline(cab ? [low, cab] : [low], T.deck || Math.max(1.05, T.belt + 0.1)); r = { low, cab, plan, tall: cut !== null || !!T.van, belt: beltOf(plan, T) }; }
  }
  known.set(type, r); return r;
}

// the same for anything else that is drawn as a group (boats): one convex piece between two heights, up to `half` to each side
export function hullOf(key, group, y0, y1, half) { if (!known.has(key)) known.set(key, piece(triangles(null, group), y0, y1, -99, 99, half)); return known.get(key); }

// how far a point (in the axes of the car) is outside the outline; negative: inside
export function outside(plan, x, z) {
  let d = -1e9, side = 0; const n = plan.length; for (let i = 0; i < n; i += 2) { const j = (i + 2) % n, ex = plan[j] - plan[i], ez = plan[j + 1] - plan[i + 1], l = Math.hypot(ex, ez) || 1, s = ((x - plan[i]) * ez - (z - plan[i + 1]) * ex) / l; if (s > d) { d = s; side = i; } }
  if (d <= 0) return d; const j = (side + 2) % n, ex = plan[j] - plan[side], ez = plan[j + 1] - plan[side + 1], t = Math.max(0, Math.min(1, ((x - plan[side]) * ex + (z - plan[side + 1]) * ez) / (ex * ex + ez * ez || 1))); return Math.hypot(x - plan[side] - ex * t, z - plan[side + 1] - ez * t);
}

export const boxPlan = (T) => { const w = T.W / 2 - 0.04, l = T.L / 2 - 0.05; return Float32Array.from([-w, -l, w, -l, w, l, -w, l]); };

// does the outline touch a round thing (radius r) or a turned box (half sizes hx, hz, its two directions u and w) that stands at x, z?
export function touches(plan, x, z, r, hx, hz, ux, uz, wx, wz) {
  if (r) return outside(plan, x, z) < r;
  const n = plan.length; for (let i = 0; i < n; i += 2) { const j = (i + 2) % n, ex = plan[j] - plan[i], ez = plan[j + 1] - plan[i + 1], s = (x - plan[i]) * ez - (z - plan[i + 1]) * ex; if (s > hx * Math.abs(ux * ez - uz * ex) + hz * Math.abs(wx * ez - wz * ex)) return false; }
  for (const [ax, az, h] of [[ux, uz, hx], [wx, wz, hz]]) { let a = 1e9, b = -1e9; for (let i = 0; i < n; i += 2) { const s = (plan[i] - x) * ax + (plan[i + 1] - z) * az; if (s < a) a = s; if (s > b) b = s; } if (a > h || b < -h) return false; }
  return true;
}
