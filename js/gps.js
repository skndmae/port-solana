// GPS: search an address (street and house number), a street or a place, then follow the purple route along the roads.
// The route is worked out on the road network (one-way streets respected) and redrawn every couple of seconds as you drive.
import { CD, RE, RN, NAMES, POIS, BLD, STATIONS, ENTRANCES, linePt, nearestRoad, PLAY } from './city.js';

const fold = s => s.toLowerCase().replace(/ß/g, 'ss').replace(/ä/g, 'a').replace(/ö/g, 'o').replace(/ü/g, 'u').replace(/str\.?(\s|$)/g, 'strasse$1').replace(/[^a-z0-9]+/g, ' ').trim();
const ADDR = (CD.addr || []).map(([x, y, s, h]) => ({ x, y, street: NAMES[s] || '', h: String(h), fs: fold(NAMES[s] || ''), fh: fold(String(h)).replace(/ /g, '') }));
// every street once, at the middle of its longest drivable piece (pedestrian streets and lanes too, when there is no drivable piece)
const STREETS = (() => {
  const m = new Map(); for (const e of RE) { if (!e.name || e.len < 2) continue; const o = m.get(e.name), sc = e.len + (e.drive ? 1e6 : 0); if (!o || sc > o.sc) m.set(e.name, { e, sc }); }
  const out = [...m].map(([name, { e }]) => { const p = linePt(e, e.len / 2, 0); return { x: p[0], y: p[1], name, f: fold(name) }; });
  // streets the map only knows from house numbers (pedestrian zones like Westenhellweg): the address nearest their middle
  const by = new Map(); for (const a of ADDR) if (a.street && !m.has(a.street)) { let l = by.get(a.street); if (!l) by.set(a.street, l = []); l.push(a); }
  for (const [name, l] of by) { const mx = l.reduce((t, a) => t + a.x, 0) / l.length, my = l.reduce((t, a) => t + a.y, 0) / l.length; let b = l[0], bd = 1e18; for (const a of l) { const d = (a.x - mx) ** 2 + (a.y - my) ** 2; if (d < bd) { bd = d; b = a; } } out.push({ x: b.x, y: b.y, name, f: fold(name) }); }
  return out;
})();
const KINDS = { restaurant: 'Restaurant', cafe: 'Café', fast_food: 'Snack bar', bar: 'Bar', pub: 'Pub', nightclub: 'Club', bank: 'Bank', pharmacy: 'Pharmacy', police: 'Police', hospital: 'Hospital', cinema: 'Cinema', theatre: 'Theatre', supermarket: 'Supermarket', bakery: 'Bakery', clothes: 'Clothes', kiosk: 'Kiosk' };
const PLACES = []; { const seen = new Set(); for (const p of POIS) { if (!p.name) continue; const k = p.name + '|' + p.kind; if (seen.has(k)) continue; seen.add(k); PLACES.push({ x: p.x, y: p.y, name: p.name, sub: KINDS[p.kind] || '', f: fold(p.name) }); } }
// named buildings (churches, halls, malls, museums...), each name once
const BUILDINGS = []; { const seen = new Set(); for (const b of BLD) { if (!b.name || b.name.length < 3 || seen.has(b.name)) continue; seen.add(b.name); BUILDINGS.push({ x: b.cx, y: b.cy, name: b.name, sub: 'Building', f: fold(b.name) }); } }
const RAIL_STATIONS = STATIONS.filter(s => s.name).map(s => {
  const entrances = ENTRANCES.filter(e => e.stationId === s.id);
  const p = entrances.sort((a, b) => Math.hypot(a.x - s.x, a.y - s.y) - Math.hypot(b.x - s.x, b.y - s.y))[0] || s;
  return { x: p.x, y: p.y, name: s.name, sub: s.type === 's' ? 'S-Bahn station' : s.type === 'h' ? 'H-Bahn station' : 'U-Bahn station', f: fold(s.name), al: (s.aliases || []).map(fold) };
});
// landmarks the map has no name for, plus other ways people write the names that it has
const LAND = [
  { x: 47540, y: 42160, name: 'Florianturm', sub: 'Landmark', al: ['florian turm', 'fernsehturm', 'florian tower', 'tv tower'] },
  { x: 29950, y: 46980, name: 'Solana Arena', sub: 'Stadium', al: ['signal iduna park', 'signal iduna', 'westfalenstadion', 'stadium', 'stadion', 'bvb stadion', 'borussia'] }
].map(p => ({ ...p, f: fold(p.name), al: p.al.map(fold) }));
const ALIAS = { 'Sankt Reinoldi-Kirche': ['reinoldikirche', 'reinoldi kirche', 'st reinoldi', 'st reinoldikirche', 'reinoldus'], 'PHOENIX Arcaden': ['phoenix', 'phoenix see', 'phoenix mall'], 'Dortmund Hbf Dhf': ['hauptbahnhof', 'hbf', 'bahnhof', 'main station'], 'Dortmunder U – Zentrum für Kunst und Kreativität': ['u turm', 'dortmunder u', 'u tower'], 'Hoesch-Gasometer': ['gasometer', 'hoesch'], 'Westfalenhalle': ['westfalenhallen'], 'Rathaus': ['town hall', 'city hall'], 'Konzerthaus': ['concert hall'] };
for (const [n, al] of Object.entries(ALIAS)) for (const b of BUILDINGS) if (b.name === n) b.al = al.map(fold);
const GAME = [];   // the game's own places (Coral Club, safehouse...), added by the game
export function gpsPlaces(list) { for (const p of list) GAME.push({ ...p, f: fold(p.name) }); }

function lev(a, b) { const m = a.length, n = b.length; let p = Array.from({ length: n + 1 }, (_, j) => j); for (let i = 1; i <= m; i++) { const c = [i]; for (let j = 1; j <= n; j++) c[j] = Math.min(p[j] + 1, c[j - 1] + 1, p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); p = c; } return p[n]; }
// results for what was typed: house numbers first, then the game's places, streets and shops
export function gpsSearch(q) {
  const f = fold(q); if (f.length < 2) return [];
  const out = [], m = f.match(/^(.*?)\s*(\d+\s*[a-z]?)$/);
  if (m && m[1].length >= 2) { const st = m[1], h = m[2].replace(/ /g, ''); for (const a of ADDR) if (a.fh === h && a.fs.startsWith(st)) { out.push({ x: a.x, y: a.y, name: `${a.street} ${a.h}`, sub: 'Address' }); if (out.length >= 4) break; }
    if (!out.length) for (const a of ADDR) if (a.fh === h && a.fs.includes(st)) { out.push({ x: a.x, y: a.y, name: `${a.street} ${a.h}`, sub: 'Address' }); if (out.length >= 4) break; } }
  const qs = f.replace(/ /g, '');
  const sc1 = (t, sq) => t === f ? 0 : t.startsWith(f) ? 1 : t.includes(' ' + f) ? 2 : t.includes(f) ? 3 : sq.includes(qs) && qs.length >= 4 ? 4 : 9;
  const score = s => { let b = sc1(s.f, s.f.replace(/ /g, '')); if (s.al) for (const a of s.al) b = Math.min(b, sc1(a, a.replace(/ /g, ''))); return b; };
  const LISTS = [[GAME, null], [LAND, null], [STREETS, 'Street'], [PLACES, null], [RAIL_STATIONS, null], [BUILDINGS, null]], seen = new Set();
  const put = (s, sub) => { const k = s.name + '|' + Math.round(s.x / 50) + '|' + Math.round(s.y / 50); if (seen.has(k)) return; seen.add(k); out.push({ x: s.x, y: s.y, name: s.name, sub: sub || s.sub || 'Place' }); };
  for (const [list, sub] of LISTS) {
    const hits = list.map(s => [score(s), s]).filter(a => a[0] < 9).sort((a, b) => a[0] - b[0] || a[1].name.length - b[1].name.length);
    for (const [, s] of hits.slice(0, list === BUILDINGS || list === STREETS ? 4 : 6)) put(s, sub);
  }
  // nothing close? forgive a typo or two: compare with the start of the whole name and of each word
  if (out.length < 3 && qs.length >= 4) {
    const tol = qs.length >= 8 ? 2 : 1, cand = [];
    for (const [list, sub] of LISTS) for (const s of list) {
      let best = 99; for (const t of [s.f, ...(s.al || [])]) { const ws = t.split(' '); for (let i = 0; i < ws.length; i++) { const tail = ws.slice(i).join('').slice(0, qs.length + 1); const d = Math.min(lev(qs, tail), lev(qs, tail.slice(0, qs.length))); if (d < best) best = d; } }
      if (best <= tol) cand.push([best, s, sub]);
    }
    cand.sort((a, b) => a[0] - b[0] || a[1].name.length - b[1].name.length); for (const [, s, sub] of cand.slice(0, 6)) put(s, sub);
  }
  return out.slice(0, 8);
}

/* ---------- the route ---------- */
export const GPS = { dest: null, route: null, t: 0 };
export function gpsSet(d) { GPS.dest = d; GPS.route = null; GPS.t = 0; }
export function gpsClear() { GPS.dest = null; GPS.route = null; }
// shortest way over the road network from (x, y) to the destination; one-way streets are kept unless there is no other way
function nearNode(x, y) { const r = nearestRoad(x, y, 1500) || nearestRoad(x, y, 7000); if (!r) return null;   // (deep in a park or a big car park the next road can be far away)
  const e = r.e, a = RN[e.a], b = RN[e.b]; return Math.hypot(a.x - x, a.y - y) < Math.hypot(b.x - x, b.y - y) ? e.a : e.b; }
function dijkstra(s, t, oneWay, cost) {
  const n = RN.length, D = new Float64Array(n).fill(Infinity), prev = new Int32Array(n).fill(-1), pe = new Array(n), H = [[0, s]]; D[s] = 0;
  const push = it => { H.push(it); let i = H.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (H[p][0] <= H[i][0]) break; [H[p], H[i]] = [H[i], H[p]]; i = p; } };
  const pop = () => { const top = H[0], last = H.pop(); if (H.length) { H[0] = last; let i = 0; for (;;) { const l = i * 2 + 1, r = l + 1; let m = i; if (l < H.length && H[l][0] < H[m][0]) m = l; if (r < H.length && H[r][0] < H[m][0]) m = r; if (m === i) break; [H[m], H[i]] = [H[i], H[m]]; i = m; } } return top; };
  while (H.length) { const [d, u] = pop(); if (u === t) break; if (d > D[u]) continue;
    for (const o of (oneWay && !cost ? RN[u].out : RN[u].all)) { if (cost && !o.e.drive) continue; const v = o.dir > 0 ? o.e.b : o.e.a, nd = d + o.e.len * (cost ? cost(o) : o.e.cls >= 4 ? 1.25 : 1); if (nd < D[v]) { D[v] = nd; prev[v] = u; pe[v] = o; push([nd, v]); } } }
  if (D[t] === Infinity) return null;
  const legs = []; for (let v = t; v !== s; v = prev[v]) legs.push(pe[v]); legs.reverse();
  if (oneWay === 'legs') return { legs, len: D[t] };
  const pts = []; for (const o of legs) { const P = o.e.pts, k = P.length / 2; for (let i = 0; i < k; i++) { const j = o.dir > 0 ? i : k - 1 - i; pts.push(P[j * 2], P[j * 2 + 1]); } }
  return pts;
}
// the roads from (x, y) to (tx, ty) in driving order, starting on the road at (x, y): for cars the story drives
export function roadLegs(x, y, tx, ty, ok) {
  const r = nearestRoad(x, y, 2500, ok), t = nearNode(tx, ty); if (!r || t == null) return null; let best = null;
  for (const dir of [1, -1]) { if ((dir > 0 ? r.e.lf : r.e.lb) < 1) continue; const n = dir > 0 ? r.e.b : r.e.a, w = n === t ? { legs: [], len: 0 } : dijkstra(n, t, 'legs'); if (!w) continue;
    const len = w.len + (dir > 0 ? r.e.len - r.s : r.s); if (!best || len < best.len) best = { len, legs: [{ e: r.e, dir }, ...w.legs.map(o => ({ e: o.e, dir: o.dir }))] }; }
  return best && best.legs;
}
// a closed race circuit through the given junctions (short wrong-way pieces are allowed: it is a street race). Dead-end spurs are cut off
export function circuit(way) {
  const N = way.map(([x, y]) => { let b = 0, d = 1e18; for (const n of RN) { const q = (n.x - x) ** 2 + (n.y - y) ** 2; if (q < d && n.all.some(o => o.e.drive)) { d = q; b = n.i; } } return b; });
  const inside = n => n.x < PLAY.x1 - 600 && n.y < PLAY.y1 - 600, cost = o => o.e.svc || o.e.cls > 4 || !inside(RN[o.dir > 0 ? o.e.b : o.e.a]) ? Infinity : (1 + o.e.cls * .12) * ((o.dir > 0 ? o.e.lf : o.e.lb) > 0 ? 1 : 1.9);
  let L = []; for (let i = 0; i < N.length; i++) { const l = dijkstra(N[i], N[(i + 1) % N.length], 'legs', cost); if (!l) return null; L = L.concat(l.legs); }
  for (let again = true; again && L.length > 3;) { again = false; for (let i = 0; i < L.length; i++) { const j = (i + 1) % L.length; if (L[i].e === L[j].e) { L.splice(Math.max(i, j), 1); L.splice(Math.min(i, j), 1); again = true; break; } } }
  return L.map(o => ({ e: o.e, dir: o.dir }));
}
// the gold route to the next mission goal, worked out every few seconds (only when the goal is far enough away to need it)
export const WAY = { x: 0, y: 0, route: null, t: 0 };
export function wayTick(dt, q, d) {
  if (!d || Math.hypot(d.x - q.x, d.y - q.y) < 500) { WAY.route = null; WAY.t = 0; return; }
  if (Math.hypot(d.x - WAY.x, d.y - WAY.y) > 350) WAY.t = 0; WAY.t -= dt; if (WAY.t > 0) return; WAY.t = 2.5; WAY.x = d.x; WAY.y = d.y;
  const s = nearNode(q.x, q.y), t = nearNode(d.x, d.y); if (s == null || t == null) { WAY.route = null; return; }
  WAY.route = [q.x, q.y, ...(s === t ? [] : (dijkstra(s, t, true) || dijkstra(s, t, false) || [])), d.x, d.y];
}
// called every frame: refreshes the route now and then, returns 'arrived' when you get there
export function gpsTick(dt, q) {
  const d = GPS.dest; if (!d) return null;
  if (Math.hypot(d.x - q.x, d.y - q.y) < 45) { gpsClear(); return 'arrived'; }
  GPS.t -= dt; if (GPS.t > 0) return null; GPS.t = 2;
  const s = nearNode(q.x, q.y), t = nearNode(d.x, d.y); if (s == null || t == null) { GPS.route = [q.x, q.y, d.x, d.y]; return null; }
  const pts = s === t ? [] : (dijkstra(s, t, true) || dijkstra(s, t, false) || []);
  GPS.route = [q.x, q.y, ...pts, d.x, d.y]; return null;
}
// draws the route on a map canvas; P maps world to canvas
export function gpsDraw(g, P, w) { line(g, P, w, WAY.route, '#3d2c00', '#ffc83d'); line(g, P, w, GPS.route, '#2a0f45', '#c77dff'); }
function line(g, P, w, r, dark, col) {
  if (!r || r.length < 4) return;
  g.save(); g.lineJoin = g.lineCap = 'round'; g.beginPath(); for (let i = 0; i < r.length; i += 2) { const [a, b] = P(r[i], r[i + 1]); i ? g.lineTo(a, b) : g.moveTo(a, b); }
  g.strokeStyle = dark; g.lineWidth = w + 3; g.stroke(); g.strokeStyle = col; g.lineWidth = w; g.stroke(); g.restore();
}
