// Port Solana world model: Dortmund city centre built from OpenStreetMap data (c) OpenStreetMap contributors, ODbL.
// Lookups for ground height, collisions, the road network with lanes and traffic lights, and the footpath network.
// the map data is plain JSON (faster to read than a script, and the browser keeps only one copy); index.html starts the download early
const CD = await fetch(new URL('../assets/city.json', import.meta.url)).then(r => { if (!r.ok) throw new Error('city data ' + r.status); return r.json(); });
export { CD };
export const K = CD.K, HK = CD.HK, WX = CD.WX, WY = CD.WY, EMB = CD.EMB, NAMES = CD.names, CREDIT = CD.credit;
export const PLAY = { x0: CD.PLAY[0], y0: CD.PLAY[1], x1: CD.PLAY[2], y1: CD.PLAY[3] };
export const KERB = 1.55, STREET = .08;
export const M2U = K;   // game units per real metre on the ground
const clampv = (v, a, b) => v < a ? a : v > b ? b : v;

/* ---------- uniform grids ---------- */
// A grid is packed into two plain rows of numbers instead of a little list for every square: there are more than a million squares,
// and on a phone those lists needed more memory than the rest of the city put together. each(add) names everything that belongs in
// it as add(x0, y0, x1, y1, number); it runs twice, once to count and once to fill in. Whatever comes later (a barge) goes to `more`
function makeGrid(cell, each, nx = Math.ceil(WX / cell) + 2, ny = Math.ceil(WY / cell) + 2) {
  const n = nx * ny, off = new Uint32Array(n + 1), last = new Int32Array(n), g = { cell, nx, ny, off, val: null, more: null }, over = (x0, y0, x1, y1, v, f) => {
    const i0 = clampv(Math.floor(x0 / cell), 0, nx - 1), i1 = clampv(Math.floor(x1 / cell), 0, nx - 1), j0 = clampv(Math.floor(y0 / cell), 0, ny - 1), j1 = clampv(Math.floor(y1 / cell), 0, ny - 1);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const k = j * nx + i; if (last[k] === v) continue; last[k] = v; f(k, v); } };   // (once per square)
  g.over = over; last.fill(-1); each((x0, y0, x1, y1, v) => over(x0, y0, x1, y1, v, k => { off[k + 1]++; })); for (let k = 0; k < n; k++) off[k + 1] += off[k];
  const val = g.val = new Uint32Array(off[n]), at = off.slice(0, n); last.fill(-1); each((x0, y0, x1, y1, v) => over(x0, y0, x1, y1, v, k => { val[at[k]++] = v; })); g.over = null; return g;
}
function gAdd(g, x0, y0, x1, y1, v) {
  const C = g.cell, i0 = clampv(Math.floor(x0 / C), 0, g.nx - 1), i1 = clampv(Math.floor(x1 / C), 0, g.nx - 1), j0 = clampv(Math.floor(y0 / C), 0, g.ny - 1), j1 = clampv(Math.floor(y1 / C), 0, g.ny - 1); if (!g.more) g.more = new Map();
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const k = j * g.nx + i, L = g.more.get(k); if (L) L.push(v); else g.more.set(k, [v]); }
}
// which square a point is in (-1: outside), and the things in it one after the other (-1: that was all)
function gSq(g, x, y) { const i = Math.floor(x / g.cell), j = Math.floor(y / g.cell); return i < 0 || j < 0 || i >= g.nx || j >= g.ny ? -1 : j * g.nx + i; }
function gIt(g, k, q) { if (k < 0) return -1; const a = g.off[k] + q, e = g.off[k + 1]; if (a < e) return g.val[a]; const L = g.more && g.more.get(k); return L && a - e < L.length ? L[a - e] : -1; }

/* ---------- polygon sets with an exact inside test (parity, local to one grid cell) ---------- */
function segX(ax, ay, bx, by, cx, cy, dx, dy) {
  const d1 = (dx - cx) * (ay - cy) - (dy - cy) * (ax - cx), d2 = (dx - cx) * (by - cy) - (dy - cy) * (bx - cx);
  if ((d1 > 0) === (d2 > 0)) return false;
  const d3 = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax), d4 = (bx - ax) * (dy - ay) - (by - ay) * (dx - ax);
  return (d3 > 0) !== (d4 > 0);
}
function PolySet(rings, cell, margin) {
  const E = []; for (const r of rings) { const n = r.length / 2; for (let i = 0; i < n; i++) { const j = (i + 1) % n; E.push(r[i * 2], r[i * 2 + 1], r[j * 2], r[j * 2 + 1]); } }
  const ed = new Float64Array(E), ne = ed.length / 4, m = margin || 0;
  // the grid covers only the area the polygons span (the embankment is a thin strip in a big map)
  let bx0 = 1e9, by0 = 1e9, bx1 = -1e9, by1 = -1e9; for (let i = 0; i < ed.length; i += 2) { bx0 = Math.min(bx0, ed[i]); bx1 = Math.max(bx1, ed[i]); by0 = Math.min(by0, ed[i + 1]); by1 = Math.max(by1, ed[i + 1]); }
  if (!ne) { bx0 = by0 = 0; bx1 = by1 = cell; }
  const ox = Math.floor((bx0 - m) / cell) * cell - cell, oy = Math.floor((by0 - m) / cell) * cell - cell;
  const g = makeGrid(cell, add => { for (let e = 0; e < ne; e++) { const o = e * 4; add(Math.min(ed[o], ed[o + 2]) - m - ox, Math.min(ed[o + 1], ed[o + 3]) - m - oy, Math.max(ed[o], ed[o + 2]) + m - ox, Math.max(ed[o + 1], ed[o + 3]) + m - oy, e); } }, Math.ceil((bx1 + m - ox) / cell) + 2, Math.ceil((by1 + m - oy) / cell) + 2);
  // inside state at every cell centre, from one horizontal scanline per row of cells
  const st = new Uint8Array(g.nx * g.ny), rows = Array.from({ length: g.ny }, () => []);
  for (let e = 0; e < ne; e++) { const o = e * 4, y0 = Math.min(ed[o + 1], ed[o + 3]) - oy, y1 = Math.max(ed[o + 1], ed[o + 3]) - oy; for (let j = Math.max(0, Math.ceil(y0 / cell - .5)); j <= Math.min(g.ny - 1, Math.floor(y1 / cell - .5)); j++) rows[j].push(e); }
  for (let j = 0; j < g.ny; j++) {
    const y = oy + (j + .5) * cell, xs = [];
    for (const e of rows[j]) { const o = e * 4, ax = ed[o], ay = ed[o + 1], bx = ed[o + 2], by = ed[o + 3]; if ((ay <= y) !== (by <= y)) xs.push(ax + (y - ay) * (bx - ax) / (by - ay)); }
    xs.sort((a, b) => a - b); let k = 0;
    for (let i = 0; i < g.nx; i++) { const x = ox + (i + .5) * cell; while (k < xs.length && xs[k] < x) k++; st[j * g.nx + i] = k & 1; }
  }
  return {
    ed, g,
    inside(x, y) {
      const i = Math.floor((x - ox) / cell), j = Math.floor((y - oy) / cell); if (i < 0 || j < 0 || i >= g.nx || j >= g.ny) return false;
      const k = j * g.nx + i; let s = st[k];
      const cx = ox + (i + .5) * cell, cy = oy + (j + .5) * cell;
      for (let q = g.off[k], n = g.off[k + 1]; q < n; q++) { const o = g.val[q] * 4; if (segX(x, y, cx, cy, ed[o], ed[o + 1], ed[o + 2], ed[o + 3])) s ^= 1; }
      return s === 1;
    },
    // nearest boundary point among edges filed in this cell (within the margin)
    nearest(x, y) {
      const k = gSq(g, x - ox, y - oy); if (k < 0 || g.off[k] === g.off[k + 1]) return null; let bd = 1e18, qx = 0, qy = 0;
      for (let q = g.off[k], n = g.off[k + 1]; q < n; q++) { const o = g.val[q] * 4, ax = ed[o], ay = ed[o + 1], dx = ed[o + 2] - ax, dy = ed[o + 3] - ay, l2 = dx * dx + dy * dy, t = l2 > 0 ? clampv(((x - ax) * dx + (y - ay) * dy) / l2, 0, 1) : 0, px = ax + dx * t, py = ay + dy * t, d = (x - px) ** 2 + (y - py) ** 2; if (d < bd) { bd = d; qx = px; qy = py; } }
      return [qx, qy, Math.sqrt(bd)];
    },
  };
}
const ringsOf = polys => { const out = []; for (const p of polys) for (const r of p) out.push(r); return out; };

/* ---------- ground ---------- */
const LOW = PolySet(ringsOf(CD.low), 64, 0);
export const streetLevel = (x, y) => LOW.inside(x, y);
// INN.z: the room (or the deck of the tower) you are in right now, see rooms.js. It knows its own floor, walls and hiding places
export const INN = { z: null };
const inn = (x, y) => INN.z && INN.z.has(x, y) ? INN.z : null, WALL_IN = { name: '', top: 0, flags: 0, prop: 1 };
export function groundH(x, y) { const z = inn(x, y); return z ? z.floor(x, y) : LOW.inside(x, y) ? STREET : KERB; }

/* ---------- solids: buildings, the railway embankment, trees and furniture ---------- */
export const BLD = [];
let BG = null;
// The buildings are the land registry's (tools/city/official/buildings.py): whole tenths of a unit, points relative to the first corner.
// A few landmarks the game builds on keep their older record (bldsOld).
const abs = (r, x, y) => { const o = new Array(r.length); for (let i = 0; i < r.length; i += 2) { o[i] = (x + r[i]) / 10; o[i + 1] = (y + r[i + 1]) / 10; } return o; };
const bounds = o => { let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; const r = o.ring; for (let i = 0; i < r.length; i += 2) { if (r[i] < x0) x0 = r[i]; if (r[i] > x1) x1 = r[i]; if (r[i + 1] < y0) y0 = r[i + 1]; if (r[i + 1] > y1) y1 = r[i + 1]; }
  o.x0 = x0; o.y0 = y0; o.x1 = x1; o.y1 = y1; o.cx = (x0 + x1) / 2; o.cy = (y0 + y1) / 2; return o; };
const solid = o => (o.flags & 2) && o.base < 22, addBuilding = o => { BLD.push(o); if (BG && solid(o)) gAdd(BG, o.x0 - 34, o.y0 - 34, o.x1 + 34, o.y1 + 34, o.id); };
// something solid that is not on the map (a stack of containers, a barge): people, cars, bullets and guards' eyes stop at it. sets.js draws it
export function addProp(ring, top) { const o = bounds({ id: BLD.length, style: 0, wall: 0, roof: 0, kind: 8, base: 0, eave: top, rt: 0, flags: 2, name: '', ring, holes: [], et: null, ef: '', tris: null, top, prop: 1 }); addBuilding(o); return o; }
export const KIND = { home: 1, garage: 2, roof: 3, hall: 4, office: 5, public: 6, church: 7, shed: 8, tank: 9 };
for (const [style, wall, roof, nm, kind, x, y, ring, h, tops, ef, holes, rv, rt, steps] of CD.blds) {
  let top = h / 10; if (rv) for (let i = 2; i < rv.length; i += 3) if (rv[i] / 10 > top) top = rv[i] / 10;
  // stairwells, chimneys and bays come as buildings of their own: below 14 square metres they get no windows, and walls under a metre thick are left out
  let A2 = 0, per = 0; for (let i = 0, n = ring.length; i < n; i += 2) { const j = (i + 2) % n; A2 += ring[i] * ring[j + 1] - ring[j] * ring[i + 1]; per += Math.hypot(ring[j] - ring[i], ring[j + 1] - ring[i + 1]); } A2 = Math.abs(A2) / 200; per /= 10;
  addBuilding(bounds({ id: BLD.length, style, wall, roof, kind, base: 0, eave: h / 10, rt: rv ? 1 : 0, tiny: A2 < 14 * K * K, flags: kind === KIND.roof ? 5 : 2 * A2 / (per || 1) < .5 * K && h > 30 * HK ? 0 : 3, name: nm >= 0 ? NAMES[nm] : '', ring: abs(ring, x, y), holes: holes ? holes.map(q => abs(q, x, y)) : [],
    et: tops || null, ef: ef || '', tris: null, top, ox: x, oy: y, rv, ri: rt, steps }));
}
// a few parts in the official data stand inside another one with a wall in the very same plane, and the two flicker: the covered
// wall is left out. (building, wall, x of the building's middle, so a rebuilt map simply ignores this)
{ const T = [301,4,5347,4111,0,4154,4111,3,4154,4112,0,4666,4112,3,4666,4114,1,4149,4114,0,4149,4476,14,3379,4966,0,8851,5253,1,11193,5394,0,8190,5575,2,13494,5716,7,11005,6371,2,8442,6508,6,13161,6786,1,11028,6634,3,9261,7416,10,7111,8285,1,14070,7565,1,14318,7886,2,10178,10504,1,25761,12484,6,21049,13925,3,22753,14352,4,23099,15620,4,29829,15626,4,32902,15821,5,31214,15332,2,32324,17058,2,34540,17727,2,32077,18053,0,33524,18525,4,32024,17021,0,27093,17747,6,31193,16951,2,29702,17307,4,33387,19886,3,33791,19029,2,28958,19297,8,34533,19297,9,34533,19297,10,34533,44919,2,31958,44916,9,31788,44916,10,31788,20183,3,29549,20863,4,31247,21468,0,31873,20466,1,33501,20604,6,31242,21711,8,31077,22046,3,34673,22257,6,26383,22862,2,37505,23606,4,37906,23008,5,43205,23344,5,37585,24713,0,38259,24769,0,35750,26240,1,36416,27277,5,41363,27214,1,41686,27435,0,40646,27653,1,43445,29953,1,38344,28440,1,40840,29876,4,36947,29714,1,42627,30965,2,41763,31691,4,48979,31971,1,45083,33005,6,51183,33005,8,51183,31979,2,46264,31979,3,46264,34224,6,46275,33531,1,49467,33721,1,52450,33721,5,52450,33725,4,52583,33725,7,52583,34349,4,49819,34891,4,50673,35600,5,47870,36279,0,52830,37870,0,52342,37611,6,45202,38408,0,52363,42013,2,54958,42302,4,62199,43341,1,60714,44918,1,31779,44918,3,31779,44918,4,31779,44918,5,31779,44919,0,31958,44919,1,31958,14638,4,30086,20008,3,34465,12752,13,25849,24085,1,39173,5110,1,15897,24713,13,38259,32509,8,49953,37173,5,47271];
  for (let i = 0; i < T.length; i += 3) { const b = BLD[T[i]], k = T[i + 1]; if (b && Math.round(b.cx) === T[i + 2]) { const e = b.ef.padEnd(b.ring.length / 2, '0'); b.ef = e.slice(0, k) + '1' + e.slice(k + 1); (b.under || (b.under = [])).push(k); } } }
// where two such walls only share a part, one of them steps back by a hand's breadth (building, wall, x of the building's middle)
{ const T = [6179,16,11147,14805,1,30106,14805,3,30106,24712,3,38293,27473,0,38982,20466,0,33501,39408,0,61579,44382,2,55826,8065,2,14693,26707,0,40761,6631,2,9238,34423,3,47861,7603,9,14780,33833,5,53194,16406,1,33524,25499,3,42440,27828,2,42908,14049,5,24816,11799,0,24302,3730,5,2341,17479,37,30649,19244,1,26561,25130,7,37604,25699,1,37758,26895,4,40759,29351,9,39907,32619,4,44855,27475,0,39032];
  for (let i = 0; i < T.length; i += 3) { const b = BLD[T[i]], k = T[i + 1]; if (!b || Math.round(b.cx) !== T[i + 2]) continue; const r = b.ring, n = r.length / 2, j = (k + 1) % n, dx = r[j * 2] - r[k * 2], dy = r[j * 2 + 1] - r[k * 2 + 1], l = Math.hypot(dx, dy) || 1; let a = 0; for (let q = 0; q < n; q++) { const w = (q + 1) % n; a += r[q * 2] * r[w * 2 + 1] - r[w * 2] * r[q * 2 + 1]; }
    const s = (a >= 0 ? -.4 : .4) / l; for (const v of [k, j]) { r[v * 2] += dy * s; r[v * 2 + 1] -= dx * s; } } }
for (const b of CD.bldsOld || []) {
  let top = b[4]; if (b[9]) for (const t of b[9]) top = Math.max(top, b[4] + t); if (b[11]) for (let i = 2; i < b[11].length; i += 3) top = Math.max(top, b[11][i]);
  const o = bounds({ id: BLD.length, style: b[0], wall: b[1], roof: b[2], kind: 0, base: b[3], eave: b[4], rt: b[5], flags: b[6], name: b[7] >= 0 ? NAMES[b[7]] : '', ring: b[8], holes: b[10] || [], tops: b[9] || null, et: null, ef: '', tris: b[11] || null, top });
  // the Dortmunder U: the map only has its outline and a low height, so give it its real bulk (about 46 m)
  if (/Dortmunder U/.test(o.name)) { o.eave = 46 * HK; o.top = Math.max(o.top, o.eave); }
  addBuilding(o);
}
// a house that is a bridge between two others: the street runs on underneath (building, x of its middle, metres of room below)
for (const [i, x, m] of [[24127, 41636, 4.9]]) { const b = BLD[i]; if (b && Math.round(b.cx) === x) b.base = m * HK; }
BG = makeGrid(128, add => { for (const o of BLD) if (solid(o)) add(o.x0 - 34, o.y0 - 34, o.x1 + 34, o.y1 + 34, o.id); }); CD.blds = CD.bldsOld = null;
// the roof as triangles [x, y, height] * 3, worked out when a square of the city is built
export function roofTris(b) { if (b.tris || !b.rv) return b.tris; const V = b.rv, o = new Array(b.ri.length * 3); let k = 0; for (const i of b.ri) { o[k++] = (b.ox + V[i * 3]) / 10; o[k++] = (b.oy + V[i * 3 + 1]) / 10; o[k++] = V[i * 3 + 2] / 10; } return o; }
// The inner walls of a house: where a higher part stands on a lower one. When the higher part is flush with the wall below it, the record
// has that piece twice, once as part of the wall from the ground up and once as an inner wall. Two walls in the very same place flicker
// (dark windows jump about on them), so here every inner wall is cut down to what sticks out above the outer ones. Each piece comes as
// [ax, ay, bx, by, foot at a, top at a, foot at b, top at b, number of the wall], heights from the ground, looking to the right of a to b
const MIN_STEP = .4;
export function stepWalls(b) {
  const S = b.steps; if (!S) return []; const R = [], area = r => { let a = 0; for (let i = 0, n = r.length; i < n; i += 2) { const j = (i + 2) % n; a += r[i] * r[j + 1] - r[j] * r[i + 1]; } return a; };
  [b.ring, ...b.holes].forEach((r, h) => { const n = r.length / 2, sg = (area(r) >= 0 ? 1 : -1) * (h ? -1 : 1); for (let i = 0; i < n; i++) { if (!h && b.ef[i] === '1' && !(b.under && b.under.includes(i))) continue; const j = (i + 1) % n, ax = r[i * 2], ay = r[i * 2 + 1], dx = r[j * 2] - ax, dy = r[j * 2 + 1] - ay, l = Math.hypot(dx, dy); if (l < 1) continue;
    R.push([ax, ay, dx / l, dy / l, l, dy / l * sg, -dx / l * sg, !h && b.et ? b.et[i * 2] / 10 : b.eave, !h && b.et ? b.et[i * 2 + 1] / 10 : b.eave]); } });
  const out = []; for (let i = 0; i < S.length; i += 8) {
    const ax = (b.ox + S[i]) / 10, ay = (b.oy + S[i + 1]) / 10, bx = (b.ox + S[i + 2]) / 10, by = (b.oy + S[i + 3]) / 10, l = Math.hypot(bx - ax, by - ay) || 1, ux = (bx - ax) / l, uy = (by - ay) / l;
    let P = [[0, 1, S[i + 4] / 10, S[i + 5] / 10, S[i + 6] / 10, S[i + 7] / 10]];   // from, to (0 to 1 along the wall), foot and top at both ends
    for (const [rx, ry, vx, vy, rl, nx, ny, t0, t1] of R) {
      if (nx * -uy + ny * ux < .999 || Math.abs((ax - rx) * nx + (ay - ry) * ny) > .35 || Math.abs((bx - rx) * nx + (by - ry) * ny) > .35) continue;
      const s0 = ((rx - ax) * ux + (ry - ay) * uy) / l, s1 = ((rx + vx * rl - ax) * ux + (ry + vy * rl - ay) * uy) / l, lo = Math.min(s0, s1), hi = Math.max(s0, s1), top = s => t0 + (t1 - t0) * clampv((s - s0) / ((s1 - s0) || 1), 0, 1), Q = [];
      for (const [f, t, fa, ta, fb, tb] of P) {
        const a = Math.max(f, lo), z = Math.min(t, hi); if ((z - a) * l < .3) { Q.push([f, t, fa, ta, fb, tb]); continue; } const foot = s => fa + (fb - fa) * (s - f) / (t - f), roof = s => ta + (tb - ta) * (s - f) / (t - f);
        if ((a - f) * l > .3) Q.push([f, a, fa, ta, foot(a), roof(a)]); if ((t - z) * l > .3) Q.push([z, t, foot(z), roof(z), fb, tb]);
        const fA = Math.max(foot(a), Math.min(top(a), roof(a))), fB = Math.max(foot(z), Math.min(top(z), roof(z))); if (roof(a) - fA > MIN_STEP || roof(z) - fB > MIN_STEP) Q.push([a, z, fA, roof(a), fB, roof(z)]); }
      P = Q; if (!P.length) break; }
    for (const [f, t, fa, ta, fb, tb] of P) out.push([ax + ux * l * f, ay + uy * l * f, ax + ux * l * t, ay + uy * l * t, fa, ta, fb, tb, i]); }
  return out;
}
function pipRing(r, x, y) { let c = false; const n = r.length / 2; for (let i = 0, j = n - 1; i < n; j = i++) { const xi = r[i * 2], yi = r[i * 2 + 1], xj = r[j * 2], yj = r[j * 2 + 1]; if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) c = !c; } return c; }
export function inBuilding(b, x, y) { if (x < b.x0 || x > b.x1 || y < b.y0 || y > b.y1) return false; if (!pipRing(b.ring, x, y)) return false; for (const h of b.holes) if (pipRing(h, x, y)) return false; return true; }
function nearEdge(b, x, y) {
  let bd = 1e18, qx = 0, qy = 0;
  for (const r of [b.ring, ...b.holes]) { const n = r.length / 2; for (let i = 0; i < n; i++) { const j = (i + 1) % n, ax = r[i * 2], ay = r[i * 2 + 1], dx = r[j * 2] - ax, dy = r[j * 2 + 1] - ay, l2 = dx * dx + dy * dy, t = l2 > 0 ? clampv(((x - ax) * dx + (y - ay) * dy) / l2, 0, 1) : 0, px = ax + dx * t, py = ay + dy * t, d = (x - px) ** 2 + (y - py) ** 2; if (d < bd) { bd = d; qx = px; qy = py; } } }
  return [qx, qy, Math.sqrt(bd)];
}
export function buildingAt(x, y) { const z = inn(x, y); if (z) return z.block(x, y) ? WALL_IN : null; const k = gSq(BG, x, y); for (let q = 0, id; (id = gIt(BG, k, q)) >= 0; q++) if (inBuilding(BLD[id], x, y)) return BLD[id]; return null; }
const EMBS = PolySet(ringsOf(CD.emb), 64, 40), DECK = PolySet(ringsOf(CD.deck), 64, 0);
// on top of the railway embankment or one of its bridges
export const onEmbankment = (x, y) => EMBS.inside(x, y) || DECK.inside(x, y);
// the harbour, the canal and the ponds: nobody walks or drives on water. Bridges carry you across
const WAT = PolySet(ringsOf(CD.areas.filter(a => a[0] === 'water').map(a => a.slice(1))), 64, 40);
export const inWater = (x, y) => WAT.inside(x, y);
function waterPush(px, py, r) {
  const q = WAT.nearest(px, py); if (!q) return null; const ins = WAT.inside(px, py); if (!ins && q[2] >= r) return null;
  const b = nearestRoad(px, py, 90, () => true); if (b) { const hw = b.e.w / 2 + 2.6 * K; if (Math.abs(b.off) <= hw) return null; if (ins && q[2] > 14 && Math.abs(b.off) < hw + 40) { const t = linePt(b.e, b.s, Math.sign(b.off) * (hw - 1), []); return [t[0] - px, t[1] - py]; } }   // stepping off a bridge: back onto it
  const w = nearestWalk(px, py, 40, () => true); if (w && Math.abs(w.off) <= w.e.hw + 3) return null;
  return push1(px, py, r, q, ins);
}
// round obstacles (tree trunks, benches, shelters, fountains)
const CIRC = [], round = (add, [x, y, r], i) => add(x - r - 30, y - r - 30, x + r + 30, y + r + 30, i); let CG = null;
export function addCircle(x, y, r) { CIRC.push([x, y, r]); if (CG) round((...a) => gAdd(CG, ...a), CIRC[CIRC.length - 1], CIRC.length - 1); }
for (let i = 0; i < CD.trees.length; i += 2) addCircle(CD.trees[i], CD.trees[i + 1], 3.4);
for (let i = 0; i < CD.founts.length; i += 2) addCircle(CD.founts[i], CD.founts[i + 1], 13);

function push1(px, py, r, q, inside) {
  const dx = q[0] - px, dy = q[1] - py, d = q[2];
  if (inside) { if (d < 1e-6) return [r, 0]; return [dx / d * (d + r), dy / d * (d + r)]; }
  if (d >= r || d < 1e-6) return null; return [-dx / d * (r - d), -dy / d * (r - d)];
}
export function pushOut(x, y, r) {
  const z = inn(x, y); if (z) return z.push(x, y, r);
  let ox = 0, oy = 0, hit = false;
  const k = gSq(BG, x, y);
  for (let q = 0, id; (id = gIt(BG, k, q)) >= 0; q++) { const b = BLD[id], px = x + ox, py = y + oy; if (px < b.x0 - r || px > b.x1 + r || py < b.y0 - r || py > b.y1 + r) continue;
    const s = push1(px, py, r, nearEdge(b, px, py), inBuilding(b, px, py)); if (s) { ox += s[0]; oy += s[1]; hit = true; } }
  { const px = x + ox, py = y + oy, q = EMBS.nearest(px, py); if (q) { const s = push1(px, py, r, q, EMBS.inside(px, py)); if (s) { ox += s[0]; oy += s[1]; hit = true; } } }
  { const s = waterPush(x + ox, y + oy, r); if (s) { ox += s[0]; oy += s[1]; hit = true; } }
  const u = gSq(CG, x, y);
  for (let q = 0, id; (id = gIt(CG, u, q)) >= 0; q++) { const c = CIRC[id], dx = x + ox - c[0], dy = y + oy - c[1], d = Math.hypot(dx, dy), m = c[2] + r; if (d < m && d > 1e-4) { ox += dx / d * (m - d); oy += dy / d * (m - d); hit = true; } }
  const lf = landFix(x + ox, y + oy, r); if (lf) { ox += lf[0]; oy += lf[1]; hit = true; }
  return hit ? [ox, oy] : null;
}
export function landFix(x, y, r) {
  const ax = clampv(x, PLAY.x0 + r, PLAY.x1 - r), ay = clampv(y, PLAY.y0 + r, PLAY.y1 - r);
  return ax !== x || ay !== y ? [ax - x, ay - y] : null;
}
// is there something solid at this point and height (bullets, flying cars)
export function solidAt3(x, y, h) {
  const z = inn(x, y); if (z) return z.solid(x, y, h);
  const k = gSq(BG, x, y); for (let q = 0, id; (id = gIt(BG, k, q)) >= 0; q++) { const b = BLD[id]; if (h < b.top + 4 && inBuilding(b, x, y)) return true; }
  if (h < EMB + KERB && EMBS.inside(x, y)) return true;
  return false;
}
export const solidAt = (x, y) => solidAt3(x, y, 10) || !!pushOut(x, y, .5);

/* ---------- traffic light controllers ---------- */
const CYCLE = 32;
export const CTRL = CD.ctrls.map(([x, y, ax], i) => ({ x, y, ax, off: (i * 7.37) % CYCLE }));
// which of the two phases a heading belongs to at this junction
export function ctrlGroup(c, heading) { const d = heading - CTRL[c].ax; return Math.abs(Math.cos(d)) >= Math.abs(Math.sin(d)) ? 0 : 1; }
// 0 red, 1 amber, 2 green, 3 red and amber (about to turn green)
export function lightState(c, grp, T) {
  if (c < 0) return 2; const p = (T + CTRL[c].off) % CYCLE, q = grp ? (p + CYCLE / 2) % CYCLE : p;
  return q < 11 ? 2 : q < 14 ? 1 : q >= 31 ? 3 : 0;   // green 11 s, amber 3 s, then 2 s of red all round before the other way gets green
}

/* ---------- polylines ---------- */
function prepLine(pts) { const n = pts.length / 2, cum = new Float32Array(n); for (let i = 1; i < n; i++) cum[i] = cum[i - 1] + Math.hypot(pts[i * 2] - pts[i * 2 - 2], pts[i * 2 + 1] - pts[i * 2 - 1]); return cum; }
// point at distance s along the line (a to b), moved off metres to the right; writes [x, y, heading]
export function linePt(e, s, off, out) {
  const P = e.pts, C = e.cum, n = C.length; s = clampv(s, 0, e.len); let i = 0; while (i < n - 2 && C[i + 1] < s) i++;
  const x0 = P[i * 2], y0 = P[i * 2 + 1], x1 = P[i * 2 + 2], y1 = P[i * 2 + 3], L = C[i + 1] - C[i] || 1e-6, t = (s - C[i]) / L, dx = (x1 - x0) / L, dy = (y1 - y0) / L;
  out = out || [0, 0, 0]; out[0] = x0 + (x1 - x0) * t - dy * off; out[1] = y0 + (y1 - y0) * t + dx * off; out[2] = Math.atan2(dy, dx); return out;
}
// closest point on the line: [s, lateral offset (+ right), squared distance]
export function lineProj(e, x, y) {
  const P = e.pts, C = e.cum, n = C.length; let bd = 1e18, bs = 0, bo = 0;
  for (let i = 0; i < n - 1; i++) { const ax = P[i * 2], ay = P[i * 2 + 1], dx = P[i * 2 + 2] - ax, dy = P[i * 2 + 3] - ay, l2 = dx * dx + dy * dy || 1e-9, t = clampv(((x - ax) * dx + (y - ay) * dy) / l2, 0, 1), px = ax + dx * t, py = ay + dy * t, d = (x - px) ** 2 + (y - py) ** 2;
    if (d < bd) { bd = d; bs = C[i] + t * (C[i + 1] - C[i]); const l = Math.sqrt(l2); bo = ((x - ax) * -dy + (y - ay) * dx) / l; } }
  return [bs, bo, bd];
}
const lineGrid = (edges, cell) => makeGrid(cell, add => edges.forEach((e, k) => { const P = e.pts; for (let i = 0; i < P.length / 2 - 1; i++) add(Math.min(P[i * 2], P[i * 2 + 2]) - 8, Math.min(P[i * 2 + 1], P[i * 2 + 3]) - 8, Math.max(P[i * 2], P[i * 2 + 2]) + 8, Math.max(P[i * 2 + 1], P[i * 2 + 3]) + 8, k); }));
function nearestLine(g, edges, x, y, maxD, ok) {
  let best = null, bd = maxD * maxD; const C = g.cell, R = Math.ceil(maxD / C);
  const i0 = Math.floor(x / C), j0 = Math.floor(y / C);
  for (let r = 0; r <= R; r++) {
    for (let j = j0 - r; j <= j0 + r; j++) for (let i = i0 - r; i <= i0 + r; i++) {
      if (Math.max(Math.abs(i - i0), Math.abs(j - j0)) !== r || i < 0 || j < 0 || i >= g.nx || j >= g.ny) continue;
      const c = j * g.nx + i;
      for (let q = g.off[c], n = g.off[c + 1]; q < n; q++) { const e = edges[g.val[q]]; if (ok && !ok(e)) continue; if (x < e.x0 - 40 - Math.sqrt(bd) || x > e.x1 + 40 + Math.sqrt(bd) || y < e.y0 - 40 - Math.sqrt(bd) || y > e.y1 + 40 + Math.sqrt(bd)) continue; const p = lineProj(e, x, y); if (p[2] < bd) { bd = p[2]; best = { e, s: p[0], off: p[1], d: Math.sqrt(p[2]) }; } }
    }
    if (best && best.d < (r - 0.5) * C) break;
  }
  return best;
}
const bbox = e => { const P = e.pts; let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; for (let i = 0; i < P.length; i += 2) { x0 = Math.min(x0, P[i]); x1 = Math.max(x1, P[i]); y0 = Math.min(y0, P[i + 1]); y1 = Math.max(y1, P[i + 1]); } e.x0 = x0; e.y0 = y0; e.x1 = x1; e.y1 = y1; };

/* ---------- roads ---------- */
// classes: 0 primary, 1 secondary, 2 tertiary, 3 residential, 4 living street, 5 service
export const RN = CD.rn.map(([x, y, c], i) => ({ i, x, y, ctrl: c, out: [], all: [], deg: 0 }));
export const RE = CD.roads.map((r, i) => {
  const e = { i, a: r[0], b: r[1], cls: r[2], lf: r[3], lb: r[4], w: r[5], name: r[6] >= 0 ? NAMES[r[6]] : '', ow: !!(r[7] & 1), svc: !!(r[7] & 2), pts: r[8], sigs: r[9] };
  e.cum = prepLine(e.pts); e.len = e.cum[e.cum.length - 1]; e.lanes = Math.max(1, e.lf + e.lb); e.lw = e.w / e.lanes; e.drive = e.cls <= 4 && !e.svc && e.len > 1; bbox(e); return e;
});
for (const e of RE) {
  if (!e.drive) continue; RN[e.a].deg++; RN[e.b].deg++;
  if (e.lf > 0) RN[e.a].out.push({ e, dir: 1 }); if (e.lb > 0) RN[e.b].out.push({ e, dir: -1 });
  RN[e.a].all.push({ e, dir: 1 }); RN[e.b].all.push({ e, dir: -1 });
}
// lane centre offset (to the right of a to b) for lane k counted from the middle of the road
export function laneOff(e, dir, k) { const lw = e.lw; return dir > 0 ? -e.w / 2 + (e.lb + Math.min(k, e.lf - 1) + .5) * lw : -e.w / 2 + (e.lb - Math.min(k, e.lb - 1) - .5) * lw; }
export const lanesOn = (e, dir) => dir > 0 ? e.lf : e.lb;
// a point on lane k at distance d travelled from the start of the edge in this direction
export function lanePt(e, dir, k, d, out) { const s = dir > 0 ? d : e.len - d; linePt(e, s, laneOff(e, dir, k), out); if (dir < 0) out[2] += Math.PI; return out; }
// light phases by how the roads at each junction actually meet: the approaches split into two groups of roughly parallel
// roads (worked out on doubled angles, where opposite directions coincide), so diagonal junctions never get green both ways
{ const H = CTRL.map(() => []); for (const e of RE) { if (!e.drive) continue; for (const [idx, c] of e.sigs) H[c].push(linePt(e, e.cum[idx], 0, [])[2]); }
  CTRL.forEach((C, c) => { const v = H[c].map(h => [Math.cos(2 * h), Math.sin(2 * h)]); if (v.length < 2) return;
    let a = 0, b = 1, md = -1; for (let i = 0; i < v.length; i++) for (let j = i + 1; j < v.length; j++) { const d = 1 - (v[i][0] * v[j][0] + v[i][1] * v[j][1]); if (d > md) { md = d; a = i; b = j; } }
    if (md < .3) return;   // all the roads run the same way (a crossing on a straight road): keep the map's axis
    let m0 = v[a].slice(), m1 = v[b].slice();
    for (let it = 0; it < 5; it++) { const s0 = [0, 0], s1 = [0, 0]; for (const p of v) { const t = p[0] * m0[0] + p[1] * m0[1] >= p[0] * m1[0] + p[1] * m1[1] ? s0 : s1; t[0] += p[0]; t[1] += p[1]; } if (Math.hypot(s0[0], s0[1]) > 1e-6) m0 = s0; if (Math.hypot(s1[0], s1[1]) > 1e-6) m1 = s1; }
    const c0 = Math.atan2(m0[1], m0[0]) / 2, c1 = Math.atan2(m1[1], m1[0]) / 2; let dl = ((c1 - c0) % Math.PI + Math.PI) % Math.PI; if (dl > Math.PI / 2) dl -= Math.PI;
    if (Math.abs(dl) < .15) return; C.ax = c0 + dl / 2 - Math.sign(dl) * Math.PI / 4; }); }
// stop lines: where traffic in each direction must wait for the lights
for (const e of RE) {
  e.stops = { 1: [], '-1': [] }; if (!e.drive) continue;
  for (const [idx, c] of e.sigs) {
    const s = e.cum[idx], last = idx === e.cum.length - 1, first = idx === 0, C = CTRL[c];
    for (const dir of [1, -1]) {
      if (!lanesOn(e, dir)) continue;
      const tmp = linePt(e, s, 0, []), hd = tmp[2] + (dir < 0 ? Math.PI : 0), towards = (C.x - tmp[0]) * Math.cos(hd) + (C.y - tmp[1]) * Math.sin(hd);
      if ((first && dir > 0) || (last && dir < 0)) continue;   // leaving the junction
      if (!first && !last && towards < -6 * K) continue;
      // at the junction node itself, stop before the crossing road
      let back = 1.2 * K; if (first || last) { const n = RN[first ? e.a : e.b]; let w = 0; for (const o of n.all) if (o.e !== e) w = Math.max(w, o.e.w); back = w / 2 + 2.2 * K; }
      const d = (dir > 0 ? s : e.len - s) - back; if (d < 2) continue;
      e.stops[dir].push({ d, c, g: ctrlGroup(c, hd), x: tmp[0], y: tmp[1], hd });
    }
  }
  e.stops[1].sort((a, b) => a.d - b.d); e.stops[-1].sort((a, b) => a.d - b.d);
}
const RG = lineGrid(RE, 160);
export function nearestRoad(x, y, maxD, ok) { return nearestLine(RG, RE, x, y, maxD || 400, ok || (e => e.drive)); }
export const roadName = e => e.name; CD.rn = CD.roads = null;

/* ---------- footpaths ---------- */
// kinds: 0 pavement, 1 pedestrian street, 2 crossing, 3 steps, 4 path, 5 living street
export const WN = CD.wn.map(([x, y], i) => ({ i, x, y, adj: [] }));
export const WE = CD.walk.map((r, i) => { const e = { i, a: r[0], b: r[1], kind: r[2], w: r[3], ctrl: r[4], pts: r[5] }; e.cum = prepLine(e.pts); e.len = e.cum[e.cum.length - 1]; e.hw = Math.max(1.5, e.w / 2 - 2.5); bbox(e); return e; });
// paths that run through solid buildings (station halls, pavements squeezed against walls) are left out
{ const t = [0, 0, 0]; for (const e of WE) { let ins = 0, tot = 0, run = 0, mx = 0; for (let s = 0; s <= e.len; s += 1 * K) { tot++; linePt(e, s, 0, t); if (buildingAt(t[0], t[1])) { ins++; run++; mx = Math.max(mx, run); } else run = 0; } e.blocked = ins / Math.max(1, tot) > .15 || mx >= 4; } }
for (const e of WE) { if (e.len < .5 || e.blocked) continue; WN[e.a].adj.push({ e, dir: 1 }); WN[e.b].adj.push({ e, dir: -1 }); }
// the main footpath network (people only start out on it, so nobody gets stuck on a little island of paths)
{ const comp = new Int32Array(WN.length).fill(-1); let best = -1, bestN = 0, c = 0;
  for (let i = 0; i < WN.length; i++) { if (comp[i] >= 0 || !WN[i].adj.length) continue; let n = 0; const st = [i]; comp[i] = c; while (st.length) { const v = st.pop(); n++; for (const o of WN[v].adj) { const u = o.dir > 0 ? o.e.b : o.e.a; if (comp[u] < 0) { comp[u] = c; st.push(u); } } } if (n > bestN) { bestN = n; best = c; } c++; }
  for (const e of WE) e.main = !e.blocked && comp[e.a] === best && comp[e.b] === best; }
for (const e of WE) if (e.kind === 2 && e.ctrl >= 0) { const P = e.pts, n = P.length / 2; e.grp = ctrlGroup(e.ctrl, Math.atan2(P[n * 2 - 1] - P[1], P[n * 2 - 2] - P[0])); }
// zebra crossings: in the centre the real ones (OpenStreetMap, metres from the middle of the map). Most crossings in Germany have no
// paint at all, so further out only one here and there gets stripes. A crossing drawn in two halves is painted whole
const ZEBRAS = [-1311,-593,-1109,264,-1008,811,-964,-476,-962,-473,-959,-469,-900,150,-896,143,-894,152,-885,139,-883,148,-879,141,-872,-538,-867,-530,-864,777,-737,-989,-734,-962,-734,-838,-731,115,-722,-852,-718,-813,-708,-826,-703,-677,-691,-691,-663,-285,-586,-705,-582,-701,-573,-1003,-569,-995,-564,-1004,-561,-709,-560,-913,-556,-618,-472,-723,-468,-730,-468,-719,-464,-661,-464,-726,-441,-1030,-428,-1032,-419,-845,-414,-729,-409,-846,-367,742,-355,691,-355,78,-353,740,-338,93,-312,-280,-247,795,-233,-329,-157,134,-138,98,-130,131,-127,-283,-123,115,-118,-150,-94,-854,-91,-827,-55,-637,-26,-639,-23,-126,-13,256,2,-274,23,-119,37,998,38,-168,47,-124,55,-101,63,-295,69,-299,82,-309,87,-316,92,-541,106,-573,111,-582,220,-388,220,413,256,-411,325,387,333,387,413,-311,446,-126,459,-685,536,-120,598,539,607,-746,768,-295,782,-294,1410,-1694,1437,270,1551,1373];
{ const L = WE.filter(e => e.kind === 2 && e.ctrl < 0 && !e.blocked && e.len > 1.5 * K).map(e => { const P = e.pts, n = P.length, p = linePt(e, e.len / 2, 0, []); return { e, x: p[0], y: p[1], a: Math.atan2(P[n - 1] - P[1], P[n - 2] - P[0]) }; }), S = [];
  const paint = (x, y, l) => { if (!l) { let bd = 8 * K; for (const q of L) { const d = Math.hypot(q.x - x, q.y - y); if (d < bd) { bd = d; l = q; } } if (!l) return; } S.push([l.x, l.y]); for (const q of L) if (Math.abs(q.x - l.x) < 9 * K && Math.abs(q.y - l.y) < 9 * K && Math.abs(Math.sin(q.a - l.a)) < .4 && Math.abs((q.x - l.x) * -Math.sin(l.a) + (q.y - l.y) * Math.cos(l.a)) < 1.8 * K) q.e.zebra = true; };
  const X0 = CD.X0 ?? -1147, Y0 = CD.Y0 ?? -940; for (let i = 0; i < ZEBRAS.length; i += 2) paint((ZEBRAS[i] - X0) * K, (ZEBRAS[i + 1] - Y0) * K);
  for (const l of L) { const mx = l.x / K + X0, my = l.y / K + Y0; if (Math.abs(mx) < 1143 && Math.abs(my) < 940) continue; if ((l.e.i * 7919 + 13) % 100 < 5 && !S.some(s => Math.hypot(s[0] - l.x, s[1] - l.y) < 70 * K)) paint(l.x, l.y, l); } }
const WG = lineGrid(WE, 128); CD.wn = CD.walk = null;   // (everything read so far lives on in RE, WE and BLD: the raw lists can go)
export function nearestWalk(x, y, maxD, ok) { const f = ok || (e => e.kind !== 2 && e.len > 4); return nearestLine(WG, WE, x, y, maxD || 300, e => !e.blocked && f(e)); }
// can people step onto this crossing now
export const walkGreen = (e, T) => !(e.kind === 2 && e.ctrl >= 0) || lightState(e.ctrl, e.grp, T) === 2;

/* ---------- places ---------- */
export const STOPS = CD.stops.map(([x, y, k, n]) => ({ x, y, k, name: n >= 0 ? NAMES[n] : '' }));
export const POIS = CD.pois.map(([x, y, kind, n]) => ({ x, y, kind, name: n >= 0 ? NAMES[n] : '' }));
// Transit station identity stays separate from the legacy entrance coordinate list used by gfx.
export const STATIONS = (CD.stations || []).map(s => ({ ...s, lines: Array.isArray(s.lines) ? s.lines : [] }));
export const ENTRANCES = (CD.stationEntrances || []).map(e => ({ ...e }));
const STATION_BY_ID = new Map(STATIONS.map(s => [s.id, s]));
export const findStation = id => STATION_BY_ID.get(id) || null;
export const stationEntrancesFor = id => ENTRANCES.filter(e => e.stationId === id);
export const TREES = [], BENCHES = [], LAMPS = [], FOUNTS = [], ENTS = [];
for (let i = 0; i < CD.trees.length; i += 2) if (!buildingAt(CD.trees[i], CD.trees[i + 1])) TREES.push([CD.trees[i], CD.trees[i + 1]]);
// some benches, lamps and bus shelters stand on islands that our streets do not have. Left there they would block a lane, so they move
// over to the pavement (gap: how far behind the kerb), or are left out where there is no room for them
const onRoad = (x, y, gap) => { let q = null, most = .5; nearestRoad(x, y, 160, e => { if (e.drive && x > e.x0 - 160 && x < e.x1 + 160 && y > e.y0 - 160 && y < e.y1 + 160) { const p = lineProj(e, x, y), over = e.w / 2 + gap - Math.sqrt(p[2]); if (over > most) { most = over; q = { e, s: p[0], off: p[1] }; } } return false; }); return q; };
export function offStreet(x, y, gap) {
  const q = onRoad(x, y, gap); if (!q) return [x, y];
  for (const side of q.off < 0 ? [-1, 1] : [1, -1]) { const p = linePt(q.e, q.s, side * (q.e.w / 2 + gap), []); if (!onRoad(p[0], p[1], gap) && !buildingAt(p[0], p[1])) return p; }
  return null;
}
for (let i = 0; i < CD.benches.length; i += 3) { const p = !buildingAt(CD.benches[i], CD.benches[i + 1]) && offStreet(CD.benches[i], CD.benches[i + 1], 6); if (p) BENCHES.push({ x: p[0], y: p[1], a: CD.benches[i + 2] }); }
for (let i = 0; i < CD.lamps.length; i += 2) { const p = !buildingAt(CD.lamps[i], CD.lamps[i + 1]) && offStreet(CD.lamps[i], CD.lamps[i + 1], 2.5); if (p) LAMPS.push([p[0], p[1]]); }
for (let i = 0; i < CD.founts.length; i += 2) FOUNTS.push([CD.founts[i], CD.founts[i + 1]]);
for (let i = 0; i < CD.ents.length; i += 2) ENTS.push([CD.ents[i], CD.ents[i + 1]]);
for (const b of BENCHES) addCircle(b.x, b.y, 5.5);
CG = makeGrid(128, add => CIRC.forEach((c, i) => round(add, c, i)));
export const findBuilding = name => BLD.find(b => b.name === name) || BLD.find(b => b.name.includes(name)) || null;
export const findStop = name => STOPS.find(s => s.name === name) || null;
// metres east and south of the Reinoldikirche-ish map origin, to game units (for hand-placed spots)
export const LAT0 = 51.5140, LON0 = 7.4635;
export function geo(lat, lon) { const mx = (lon - LON0) * Math.cos(LAT0 * Math.PI / 180) * 111320, my = (LAT0 - lat) * 110540; return { x: (mx + 1147) * K, y: (my + 940) * K }; }
