// GPS: search an address (street and house number), a street or a place, then follow the purple route along the roads.
// The route is worked out on the road network (one-way streets respected) and redrawn every couple of seconds as you drive.
import { CD, RE, RN, NAMES, POIS, linePt, nearestRoad } from './city.js';

const fold = s => s.toLowerCase().replace(/ß/g, 'ss').replace(/ä/g, 'a').replace(/ö/g, 'o').replace(/ü/g, 'u').replace(/str\.?(\s|$)/g, 'strasse$1').replace(/[^a-z0-9]+/g, ' ').trim();
const ADDR = (CD.addr || []).map(([x, y, s, h]) => ({ x, y, street: NAMES[s] || '', h: String(h), fs: fold(NAMES[s] || ''), fh: fold(String(h)).replace(/ /g, '') }));
// every street once, at the middle of its longest drivable piece
const STREETS = (() => {
  const m = new Map(); for (const e of RE) { if (!e.name || !e.drive) continue; const o = m.get(e.name); if (!o || e.len > o.len) m.set(e.name, e); }
  return [...m].map(([name, e]) => { const p = linePt(e, e.len / 2, 0); return { x: p[0], y: p[1], name, f: fold(name) }; });
})();
const KINDS = { restaurant: 'Restaurant', cafe: 'Café', fast_food: 'Snack bar', bar: 'Bar', pub: 'Pub', nightclub: 'Club', bank: 'Bank', pharmacy: 'Pharmacy', police: 'Police', hospital: 'Hospital', cinema: 'Cinema', theatre: 'Theatre', supermarket: 'Supermarket', bakery: 'Bakery', clothes: 'Clothes', kiosk: 'Kiosk' };
const PLACES = []; { const seen = new Set(); for (const p of POIS) { if (!p.name) continue; const k = p.name + '|' + p.kind; if (seen.has(k)) continue; seen.add(k); PLACES.push({ x: p.x, y: p.y, name: p.name, sub: KINDS[p.kind] || '', f: fold(p.name) }); } }
const GAME = [];   // the game's own places (Coral Club, safehouse...), added by the game
export function gpsPlaces(list) { for (const p of list) GAME.push({ ...p, f: fold(p.name) }); }

// results for what was typed: house numbers first, then the game's places, streets and shops
export function gpsSearch(q) {
  const f = fold(q); if (f.length < 2) return [];
  const out = [], m = f.match(/^(.*?)\s*(\d+\s*[a-z]?)$/);
  if (m && m[1].length >= 2) { const st = m[1], h = m[2].replace(/ /g, ''); for (const a of ADDR) if (a.fh === h && a.fs.startsWith(st)) { out.push({ x: a.x, y: a.y, name: `${a.street} ${a.h}`, sub: 'Address' }); if (out.length >= 4) break; }
    if (!out.length) for (const a of ADDR) if (a.fh === h && a.fs.includes(st)) { out.push({ x: a.x, y: a.y, name: `${a.street} ${a.h}`, sub: 'Address' }); if (out.length >= 4) break; } }
  const score = s => s.f === f ? 0 : s.f.startsWith(f) ? 1 : s.f.includes(' ' + f) ? 2 : s.f.includes(f) ? 3 : 9;
  for (const [list, sub] of [[GAME, null], [STREETS, 'Street'], [PLACES, null]]) {
    const hits = list.map(s => [score(s), s]).filter(a => a[0] < 9).sort((a, b) => a[0] - b[0] || a[1].name.length - b[1].name.length);
    for (const [, s] of hits.slice(0, 6)) out.push({ x: s.x, y: s.y, name: s.name, sub: sub || s.sub || 'Place' });
  }
  return out.slice(0, 8);
}

/* ---------- the route ---------- */
export const GPS = { dest: null, route: null, t: 0 };
export function gpsSet(d) { GPS.dest = d; GPS.route = null; GPS.t = 0; }
export function gpsClear() { GPS.dest = null; GPS.route = null; }
// shortest way over the road network from (x, y) to the destination; one-way streets are kept unless there is no other way
function nearNode(x, y) { const r = nearestRoad(x, y, 1500); if (!r) return null; const e = r.e, a = RN[e.a], b = RN[e.b]; return Math.hypot(a.x - x, a.y - y) < Math.hypot(b.x - x, b.y - y) ? e.a : e.b; }
function dijkstra(s, t, oneWay) {
  const n = RN.length, D = new Float64Array(n).fill(Infinity), prev = new Int32Array(n).fill(-1), pe = new Array(n), H = [[0, s]]; D[s] = 0;
  const push = it => { H.push(it); let i = H.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (H[p][0] <= H[i][0]) break; [H[p], H[i]] = [H[i], H[p]]; i = p; } };
  const pop = () => { const top = H[0], last = H.pop(); if (H.length) { H[0] = last; let i = 0; for (;;) { const l = i * 2 + 1, r = l + 1; let m = i; if (l < H.length && H[l][0] < H[m][0]) m = l; if (r < H.length && H[r][0] < H[m][0]) m = r; if (m === i) break; [H[m], H[i]] = [H[i], H[m]]; i = m; } } return top; };
  while (H.length) { const [d, u] = pop(); if (u === t) break; if (d > D[u]) continue;
    for (const o of (oneWay ? RN[u].out : RN[u].all)) { const v = o.dir > 0 ? o.e.b : o.e.a, nd = d + o.e.len * (o.e.cls >= 4 ? 1.25 : 1); if (nd < D[v]) { D[v] = nd; prev[v] = u; pe[v] = o; push([nd, v]); } } }
  if (D[t] === Infinity) return null;
  const legs = []; for (let v = t; v !== s; v = prev[v]) legs.push(pe[v]); legs.reverse();
  const pts = []; for (const o of legs) { const P = o.e.pts, k = P.length / 2; for (let i = 0; i < k; i++) { const j = o.dir > 0 ? i : k - 1 - i; pts.push(P[j * 2], P[j * 2 + 1]); } }
  return pts;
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
export function gpsDraw(g, P, w) {
  const r = GPS.route; if (!r || r.length < 4) return;
  g.save(); g.lineJoin = g.lineCap = 'round'; g.beginPath(); for (let i = 0; i < r.length; i += 2) { const [a, b] = P(r[i], r[i + 1]); i ? g.lineTo(a, b) : g.moveTo(a, b); }
  g.strokeStyle = '#2a0f45'; g.lineWidth = w + 3; g.stroke(); g.strokeStyle = '#c77dff'; g.lineWidth = w; g.stroke(); g.restore();
}
