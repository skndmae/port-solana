// Port Solana: shared helpers, places in the city, collision helpers and game state.
// The city is the centre of Dortmund inside the Wallring, built from OpenStreetMap data (c) OpenStreetMap contributors, ODbL.
import * as THREE from 'three';
import {
  CD, K, HK, WX, WY, PLAY, KERB, STREET, BLD, RE, WE, STOPS, POIS, BENCHES, groundH, pushOut, landFix, solidAt3, buildingAt, INN,
  nearestRoad, nearestWalk, linePt, offStreet, streetLevel, addCircle, lightState, findBuilding
} from './city.js';
export { groundH, pushOut, landFix, solidAt3, PLAY, KERB, STREET, K, HK, WX, WY, lightState, INN };

export const TAU = Math.PI * 2;
export const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
export const lerp = (a, b, t) => a + (b - a) * t;
export const angDiff = (a, b) => { let d = (a - b) % TAU; if (d > Math.PI) d -= TAU; else if (d < -Math.PI) d += TAU; return d; };
export const dist = (ax, ay, bx, by) => Math.hypot(ax - bx, ay - by);
export const rnd = (a, b) => a + Math.random() * (b - a);
export const pick = a => a[Math.random() * a.length | 0];
let sd = 1337;
export const sr = () => { sd = sd + 0x6D2B79F5 | 0; let t = Math.imul(sd ^ sd >>> 15, 1 | sd); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
export const srr = (a, b) => a + sr() * (b - a);
export const spk = a => a[sr() * a.length | 0];
export function hexRGB(h) { const n = parseInt(h.slice(1), 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; }
export function shade(h, f) { const c = hexRGB(h).map(v => Math.round(f > 1 ? v + (255 - v) * (f - 1) : v * f)); return '#' + c.map(v => clamp(v, 0, 255).toString(16).padStart(2, '0')).join(''); }
const _c = new THREE.Color();
export const col3 = h => { _c.set(h); return [_c.r, _c.g, _c.b]; };
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

/* ---------- the map ---------- */
export const W = WX;
export const MID = { x: (PLAY.x0 + PLAY.x1) / 2, y: (PLAY.y0 + PLAY.y1) / 2 };
// real metres east and south of the map origin (the converter's frame) to game units
const MX0 = CD.X0 ?? -1147, MY0 = CD.Y0 ?? -940;   // the corner of the mapped area, in metres
export const M = (mx, my) => ({ x: (mx - MX0) * K, y: (my - MY0) * K });

// a wall of building b that faces the street, as close as possible to (px, py)
function ringSign(r) { let a = 0; const n = r.length / 2; for (let i = 0; i < n; i++) { const j = (i + 1) % n; a += r[i * 2] * r[j * 2 + 1] - r[j * 2] * r[i * 2 + 1]; } return a >= 0 ? 1 : -1; }
export function facade(b, px, py, minLen) { return facade1(b, px, py, minLen, 2) || facade1(b, px, py, minLen, 1) || facade1(b, px, py, 1, 0); }
function facade1(b, px, py, minLen, strict) {
  const r = b.ring, n = r.length / 2, sg = ringSign(r); let best = null, bs = 1e18;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n, ax = r[i * 2], ay = r[i * 2 + 1], dx = r[j * 2] - ax, dy = r[j * 2 + 1] - ay, len = Math.hypot(dx, dy); if (len < (minLen || 2.6 * K) || (strict && b.ef[i] === '1')) continue;
    const nx = dy / len * sg, ny = -dx / len * sg, mx = ax + dx / 2, my = ay + dy / 2, tx = mx + nx * 4 * K, ty = my + ny * 4 * K;
    if (strict && buildingAt(tx, ty)) continue;
    if (strict > 1) { const onStreet = streetLevel(tx, ty), w = onStreet ? null : nearestWalk(tx, ty, 5 * K, e => e.kind !== 2 && e.kind !== 4); if (!onStreet && !w) continue; }
    // clamp the chosen point to the wall near the target
    const t = clamp(((px - ax) * dx + (py - ay) * dy) / (len * len), .5 * 2.2 * K / len, 1 - .5 * 2.2 * K / len), qx = ax + dx * t, qy = ay + dy * t, s = Math.hypot(qx - px, qy - py);
    if (s < bs) { bs = s; best = { x: qx, y: qy, nx, ny, len, mx, my, a: Math.atan2(ny, nx) }; }
  }
  return best;
}
// stand on the pavement outside a wall
const outside0 = (f, d) => ({ x: f.x + f.nx * d, y: f.y + f.ny * d });
export function clear(p, r) { for (let i = 0; i < 4; i++) { const s = pushOut(p.x, p.y, r || 6); if (!s) break; p.x += s[0]; p.y += s[1]; } return p; }
const outside = (f, d) => { const o = outside0(f, d), w = nearestWalk(o.x, o.y, 7 * K, e => e.kind === 0 || e.kind === 1 || e.kind === 5); if (w) { const p = linePt(w.e, w.s, 0, []); o.x = p[0]; o.y = p[1]; } return clear(o); };
// a kerbside parking place near (x, y): half on the pavement, facing the traffic on that side
export function kerbPark(x, y) {
  const r = nearestRoad(x, y, 900, e => e.drive && e.cls >= 2); if (!r) return { x, y, a: 0 };
  const e = r.e, sg = r.off >= 0 ? 1 : -1, p = linePt(e, clamp(r.s, 8 * K, e.len - 8 * K), sg * (e.w / 2 + .9 * K), []);
  return { x: p[0], y: p[1], a: p[2] + (sg < 0 && !e.ow ? Math.PI : 0) };
}
// the nearest point on a pavement or footpath
export function onFoot(x, y, ok) { const w = nearestWalk(x, y, 900, ok); if (!w) return clear({ x, y, a: 0 }); const p = linePt(w.e, w.s, 0, []); return clear({ x: p[0], y: p[1], a: p[2] }); }
const poi = (kind, name) => POIS.find(p => p.kind === kind && (!name || p.name === name));
const bldOf = (x, y) => buildingAt(x, y) || BLD.filter(b => (b.flags & 2) && b.base < 22).sort((a, b) => Math.hypot(a.cx - x, a.cy - y) - Math.hypot(b.cx - x, b.cy - y))[0];

/* ---------- shared lists that other modules fill or read ---------- */
export const ramps = [], spots = [], SPRAYS = [], signs = [], neon = [], carts = [], awnings = [], photoSpots = [], clubQueue = [];
export const benches = BENCHES;
// OSM rarely says which way a bench faces, so the backrest (on the +a side) goes against the nearest wall,
// otherwise away from the nearest path or road. When OSM does say (a compass bearing, where a seated person looks), use it.
for (const b of BENCHES) {
  if (b.a) { b.a += Math.PI / 2; continue; }
  let sx = 0, sy = 0;
  for (let r = 8; r <= 48 && !sx && !sy; r += 8) for (let i = 0; i < 16; i++) { const t = i / 16 * Math.PI * 2, c = Math.cos(t), s = Math.sin(t); if (buildingAt(b.x + c * r, b.y + s * r)) { sx += c; sy += s; } }
  if (sx || sy) { b.a = Math.atan2(sy, sx); continue; }
  const w = nearestWalk(b.x, b.y, 900) || nearestRoad(b.x, b.y, 900); if (!w) continue;
  const q = linePt(w.e, w.s, 0, []), d = Math.hypot(b.x - q[0], b.y - q[1]); b.a = d > .5 ? Math.atan2(b.y - q[1], b.x - q[0]) : q[2] + Math.PI / 2;
}

/* ---------- the places in the story ---------- */
// home: a flat in a quiet street of the Kaiserstrassenviertel, east of the Wallring
const safeB = (() => { const p = M(704, 140); return bldOf(p.x, p.y); })();
const safeF = facade(safeB, safeB.cx, safeB.cy + 200) || { x: safeB.cx, y: safeB.cy, nx: 0, ny: 1, a: Math.PI / 2 };
export const SAFE = outside(safeF, 3.2 * K);
SAFE.b = safeB;
{ const k = kerbPark(SAFE.x, SAFE.y); SAFE.spot = { x: k.x, y: k.y, a: k.a, type: 'any', car: null }; spots.push(SAFE.spot); }   // your own car waits here once you have one
// arrival: the forecourt of Dortmund Hauptbahnhof, looking south over the Königswall toward the old town
const hbfP = POIS.find(p => p.name.includes('Bundespolizei')) || M(-279, -366), hbfB = bldOf(hbfP.x, hbfP.y), hbfF = facade(hbfB, M(-279, -300).x, M(-279, -300).y, 6 * K) || facade(hbfB, hbfB.cx, hbfB.cy + 400);
export const HBF = clear(outside0(hbfF, 7 * K)); HBF.a = Math.atan2(hbfF.ny, hbfF.nx);
export const SPAWN = { x: HBF.x + Math.cos(HBF.a) * 4 * K, y: HBF.y + Math.sin(HBF.a) * 4 * K, a: HBF.a };   // a few steps out from under the canopy, so the first thing you see is the town and not a wall
{ const k = kerbPark(HBF.x + hbfF.nx * 30 * K, HBF.y + hbfF.ny * 30 * K); spots.push({ x: k.x, y: k.y, a: k.a, type: 'sports', car: null, col: '#ff4d4f' }); }
// police: the city station east of the Reinoldikirche
// the entrance and the respawn point go on the street side, never in a closed courtyard
const streetPt = (x, y) => { const w = nearestWalk(x, y, 4000, e => e.main && e.kind === 0); return w ? linePt(w.e, w.s, 0, []) : null; };
const toStreet = p => { const q = streetPt(p.x, p.y); if (q && (Math.hypot(q[0] - p.x, q[1] - p.y) > 40 || buildingAt(p.x, p.y))) { p.x = q[0]; p.y = q[1]; } return p; };
const polP = poi('police', 'Citywache') || poi('police'), polB = bldOf(polP.x, polP.y), polF = facade(polB, polP.x, polP.y);
export const POLICE_SP = outside(polF, 4 * K); POLICE_SP.a = polF.a; toStreet(POLICE_SP);
signs.push({ t: 'POLIZEI', x: polF.x + polF.nx * .6, y: KERB + 4.2 * HK, z: polF.y + polF.ny * .6, a: polF.a, w: 9 * K, h: 1.6 * K, bg: '#1d6b4a', fg: '#ffffff' });
{ const r = nearestRoad(POLICE_SP.x, POLICE_SP.y, 900, e => e.drive && e.cls >= 2 && e.len > 22 * K) || nearestRoad(POLICE_SP.x, POLICE_SP.y, 900, e => e.drive && e.cls >= 2);   // three patrol cars in a row along the kerb
  if (r) { const e = r.e, sg = r.off >= 0 ? 1 : -1, gap = 6.2 * K, n = clamp(Math.floor((e.len - 12 * K) / gap) + 1, 1, 3), m = 6 * K + (n - 1) * gap / 2, s0 = clamp(r.s, Math.min(m, e.len / 2), Math.max(e.len - m, e.len / 2));
    for (let k = 0; k < n; k++) { const p = linePt(e, s0 + (k - (n - 1) / 2) * gap, sg * (e.w / 2 + .9 * K), []); spots.push({ x: p[0], y: p[1], a: p[2] + (sg < 0 && !e.ow ? Math.PI : 0), type: 'police', car: null }); } } }
// hospital: Klinikum Dortmund, south-west of the centre
const hosP = poi('hospital', 'Klinikzentrum Mitte') || poi('hospital'), hosB = bldOf(hosP.x, hosP.y), hosS = streetPt(hosB.cx, hosB.cy), hosF = facade(hosB, hosS ? hosS[0] : hosP.x, hosS ? hosS[1] : hosP.y);
export const HOSP_SP = toStreet(outside(hosF, 4 * K)); HOSP_SP.a = hosF.a;
signs.push({ t: '+ KLINIKUM', x: hosF.x + hosF.nx * .6, y: KERB + 5 * HK, z: hosF.y + hosF.ny * .6, a: hosF.a, w: 12 * K, h: 1.7 * K, bg: '#ffffff', fg: '#d0202e' });
// the Coral Club, in the bar streets north of the Reinoldikirche
const clubP = poi('nightclub', 'Tanzcafe Oma Doris') || M(241, -182), clubB = bldOf(clubP.x, clubP.y), clubF = facade(clubB, clubP.x, clubP.y);
export const CLUB = outside(clubF, 4 * K), CLUBF = clubF; clubB.front = 1;   // front: built by hand (landmarks.js), no ordinary doors or shop board there
// Mae, the boss: she waits beside the club door, on the side away from the queue, facing the street.
// BOSS_P is where the partner stands when they meet her (a little in front of her, towards the door)
export const BOSS = clear({ x: clubF.x + clubF.nx * 1.8 * K + clubF.ny * 3.2 * K, y: clubF.y + clubF.ny * 1.8 * K - clubF.nx * 3.2 * K }, 5); BOSS.a = Math.atan2(clubF.ny, clubF.nx);
export const BOSS_P = clear({ x: BOSS.x + clubF.nx * 2.6 * K - clubF.ny * 1.2 * K, y: BOSS.y + clubF.ny * 2.6 * K + clubF.nx * 1.2 * K }, 6);
neon.push({ t: 'CORAL CLUB', x: clubF.x + clubF.nx * .8, y: KERB + 4.6 * HK, z: clubF.y + clubF.ny * .8, a: clubF.a, w: 9 * K, h: 1.9 * K, col: '#ff4dc4' });
for (let k = 0; k < 7; k++) { const s = (k + 1.2) * .95 * K; clubQueue.push({ x: CLUB.x - clubF.ny * s - clubF.nx * 1.4 * K, y: CLUB.y + clubF.nx * s - clubF.ny * 1.4 * K, a: Math.atan2(clubF.nx, -clubF.ny) }); }
// the market square: Alter Markt
const mk = M(194, 27);
export const MARKET = onFoot(mk.x, mk.y, e => e.kind === 1 || e.kind === 0);
// the bank, and the service door round the back
const bankP = poi('bank', 'Deutsche Bank') || poi('bank'), bankB = bldOf(bankP.x, bankP.y), bankF = facade(bankB, bankP.x, bankP.y);
export const BANK = outside(bankF, 4 * K);
export const SIDE = (() => { const r = nearestRoad(bankB.cx, bankB.cy, 1400, e => e.cls === 5 || e.cls === 3); if (!r) return { x: BANK.x + 40, y: BANK.y + 40 }; const p = linePt(r.e, r.s, 0, []); return { x: p[0], y: p[1] }; })();
// the lookout: the forecourt of the Dortmunder U
const uB = findBuilding('Dortmunder U') || bldOf(M(-719, -116).x, M(-719, -116).y), uF = facade(uB, uB.cx, uB.cy + 600, 6 * K) || facade(uB, uB.cx, uB.cy);
// (on the square between the benches, with nothing between you and the tower. a: looking at it)
export const LOOKOUT = clear(uB.name ? M(-761, -145.7) : outside0(uF, 14 * K)); LOOKOUT.a = Math.atan2(uB.cy - LOOKOUT.y, uB.cx - LOOKOUT.x);
{ const c = Math.cos(LOOKOUT.a), s = Math.sin(LOOKOUT.a); for (let k = 0; k < 4; k++) photoSpots.push({ x: LOOKOUT.x - s * (k - 1.5) * 2.6 * K - c * (k % 2) * 2 * K, y: LOOKOUT.y + c * (k - 1.5) * 2.6 * K - s * (k % 2) * 2 * K, a: LOOKOUT.a }); }
// Fresh Coat respray garage on the east side
const sprP = POIS.find(p => p.kind === 'car_repair' && p.x > M(700, 300).x && p.y > M(700, 300).y && p.y < PLAY.y1) || POIS.find(p => p.kind === 'car_repair'), sprB = bldOf(sprP.x, sprP.y), sprF = facade(sprB, sprP.x, sprP.y);
{ const q = outside0(sprF, 7 * K), s = 10 * K; SPRAYS.push({ x: q.x - s / 2, y: q.y - s / 2, w: s, h: s, cx: q.x, cy: q.y, a: sprF.a });
  signs.push({ t: 'FRESH COAT', x: sprF.x + sprF.nx * .6, y: KERB + 4 * HK, z: sprF.y + sprF.ny * .6, a: sprF.a, w: 8 * K, h: 1.6 * K, bg: '#ff5f87', fg: '#ffffff', glow: 1 }); }
// Tidewater Arms, the gun shop near the Westentor
const gunP = poi('weapons') || M(-426, 19), gunB = bldOf(gunP.x, gunP.y), gunF = facade(gunB, gunP.x, gunP.y);
// the FH Dortmund campus on Emil-Figge-Strasse and the student dorms next to it (only on maps that reach Barop)
const inPlay = p => p.x > PLAY.x0 && p.x < PLAY.x1 && p.y > PLAY.y0 && p.y < PLAY.y1;
export const CAMPUS = inPlay(M(-2998, 2235)) ? [
  { name: 'FH Dortmund', sub: 'Campus Emil-Figge-Straße', ...M(-3040, 2290) },
  { name: 'FB Informatik', sub: 'FH Dortmund, Emil-Figge-Straße 42', ...M(-2998, 2235) },
  { name: 'FB Architektur', sub: 'FH Dortmund, Emil-Figge-Straße 40', ...M(-2920, 2197) },
  { name: 'kostBar / Auditorium', sub: 'FH Dortmund, Emil-Figge-Straße 40a', ...M(-2976, 2185) },
  { name: 'FH-Plus', sub: 'FH Dortmund, Emil-Figge-Straße 38', ...M(-2992, 2129) },
  { name: 'Studentenwohnheim Emil-Figge-Straße', sub: 'Emil-Figge-Straße 3 to 9', ...M(-2262, 2425) },
  { name: 'TU Dortmund', sub: 'Campus Nord', ...M(-3480, 2240) }] : [];
if (CAMPUS.length) for (const [mx, my, txt, wM] of [[-2998, 2235, 'FH DORTMUND', 15], [-3085, 2251, 'FACHHOCHSCHULE DORTMUND', 22]]) {
  const p = M(mx, my), b = buildingAt(p.x, p.y), r = nearestRoad(p.x, p.y, 1200, e => e.drive); if (!b || !r) continue;
  const q = linePt(r.e, r.s, 0, []), f = facade(b, q[0], q[1]); if (!f) continue;
  signs.push({ t: txt, x: f.x + f.nx * .6, y: KERB + 10 * HK, z: f.y + f.ny * .6, a: f.a, w: wM * K, h: 1.7 * K, bg: '#ffffff', fg: '#1b1f24' });
}
export let HALCYON;   // where you stand to look at it
// Halcyon Harbour Holdings has moved into the old harbour office (chapter 2)
{ const b = findBuilding('Altes Hafenamt'), w = b && nearestWalk(b.cx, b.cy, 3000, e => e.kind === 0), q = w && linePt(w.e, w.s, 0, []), f = b && facade(b, q ? q[0] : b.cx, q ? q[1] : b.cy + 300); if (f && b.cx > PLAY.x0 && b.cy > PLAY.y0) { signs.push({ t: 'HALCYON HARBOUR HOLDINGS', x: f.x + f.nx * .6, y: KERB + 7.4 * HK, z: f.y + f.ny * .6, a: f.a, w: 20 * K, h: 1.7 * K, bg: '#0d1c2b', fg: '#e9d9a8' }); signs.push({ t: 'SOLANA BAY', x: f.x + f.nx * .7, y: KERB + 4 * HK, z: f.y + f.ny * .7, a: f.a, w: 9 * K, h: 1.6 * K, bg: '#e9d9a8', fg: '#0d1c2b' }); } HALCYON = f ? { x: f.x + f.nx * 19 * K, y: f.y + f.ny * 19 * K, a: Math.atan2(-f.ny, -f.nx) } : { x: 24743, y: 11254, a: 0 }; }
signs.push({ t: 'TIDEWATER ARMS', x: gunF.x + gunF.nx * .6, y: KERB + 3.8 * HK, z: gunF.y + gunF.ny * .6, a: gunF.a, w: 10 * K, h: 1.5 * K, bg: '#14181d', fg: '#ff5f57' });
export const SHOP = { ...outside(gunF, 3.5 * K), name: 'Tidewater Arms' };

/* ---------- odd jobs, collectibles, pickups, ramps ---------- */
const stopAt = name => { const s = STOPS.find(q => q.name === name && q.x > PLAY.x0 && q.x < PLAY.x1 && q.y > PLAY.y0 && q.y < PLAY.y1); return s ? onFoot(s.x, s.y) : null; };
export const JOBS = ['Dortmund Hauptbahnhof', 'Stadtgarten', 'Ostentor'].map(stopAt).filter(Boolean);
// golden bottle caps hidden around town (the city brewed beer for centuries)
export const SHELLS = [M(97, 367), M(-386, -226), M(288, -60), M(-215, -50), M(-47, 64), M(74, 99), M(216, 316), M(-631, -82), M(569, 104), M(507, -473), M(-560, 470), M(820, 600)]
  .map(p => { const q = onFoot(p.x, p.y); return [q.x, q.y]; });
export const PICKUPS = [];
{ const KS = ['pistol', 'smg', 'armor', 'health']; let i = 0;
  for (let gy = 0; gy < 3; gy++) for (let gx = 0; gx < 5; gx++) { if (PICKUPS.length >= 14) break;
    const x = lerp(PLAY.x0, PLAY.x1, (gx + .5) / 5) + (gy - 1) * 300, y = lerp(PLAY.y0, PLAY.y1, (gy + .5) / 3) + (gx % 2 ? 250 : -250), q = onFoot(x, y, e => e.kind === 4 || e.kind === 0);
    PICKUPS.push({ x: q.x, y: q.y, k: KS[i++ % 4], t: 0 }); } }
// stunt ramps on a few long straight stretches of the ring road and the big avenues
{ const cand = [];
  for (const e of RE) { if (!e.drive || e.cls > 1 || e.svc) continue; const P = e.pts;
    for (let i = 0; i < P.length / 2 - 1; i++) { const dx = P[i * 2 + 2] - P[i * 2], dy = P[i * 2 + 3] - P[i * 2 + 1], l = Math.hypot(dx, dy); if (l > 70 * K) cand.push({ e, i, l, x: P[i * 2] + dx / 2, y: P[i * 2 + 1] + dy / 2, a: Math.atan2(dy, dx) }); } }
  cand.sort((a, b) => b.l - a.l);
  for (const c of cand) { if (ramps.length >= 5) break; if (c.x < PLAY.x0 + 600 || c.x > PLAY.x1 - 600 || c.y < PLAY.y0 + 600 || c.y > PLAY.y1 - 600) continue; if (ramps.some(r => Math.hypot(r.x - c.x, r.y - c.y) < 2500)) continue;
    const dir = c.e.lf > 0 ? 1 : -1, s = c.e.cum[c.i] + c.l / 2, p = linePt(c.e, s, (dir > 0 ? 1 : -1) * (c.e.w / 2 - c.e.lw * .5), []);
    ramps.push({ x: p[0], y: p[1], a: p[2] + (dir < 0 ? Math.PI : 0), l: 56, w: Math.min(40, c.e.lw * 1.2), H: 12 }); } }
// parked cars: kerbside bays and surface car parks
const kept = spots.slice(); for (let i = 0; i < CD.pspots.length; i += 3) if (!kept.some(s => Math.abs(s.x - CD.pspots[i]) < 5 * K && Math.abs(s.y - CD.pspots[i + 1]) < 5 * K && Math.hypot(s.x - CD.pspots[i], s.y - CD.pspots[i + 1]) < 4.7 * K)) spots.push({ x: CD.pspots[i], y: CD.pspots[i + 1], a: CD.pspots[i + 2], type: 'any', car: null });

// bus and tram shelters on the pavement at each stop, open toward the road
export const SHELTERS = [];
for (const s of STOPS) { if (s.x < PLAY.x0 - 2500 || s.x > PLAY.x1 + 2500 || s.y < PLAY.y0 - 2500 || s.y > PLAY.y1 + 2500) continue;
  const r = nearestRoad(s.x, s.y, 25 * K); if (!r) continue; const w = nearestWalk(s.x, s.y, 14 * K, e => e.kind === 0 || e.kind === 1); if (!w) continue;
  const p = offStreet(...linePt(w.e, w.s, 0, []).slice(0, 2), 10), q = linePt(r.e, r.s, 0, []); if (!p) continue; const toRoad = Math.atan2(q[1] - p[1], q[0] - p[0]); if (SHELTERS.some(o => Math.hypot(o[0] - p[0], o[1] - p[1]) < 12 * K)) continue;
  SHELTERS.push([p[0], p[1], toRoad]); addCircle(p[0] - Math.cos(toRoad) * 2, p[1] - Math.sin(toRoad) * 2, 12); }

/* ---------- street life: market stalls and shop fronts ---------- */
for (const [mx, my, kind] of [[194, 27, 'CURRYWURST'], [74, 99, 'POMMES'], [216, 300, 'EIS'], [97, 352, 'KAFFEE'], [-631, -82, 'CURRYWURST'], [281, -40, 'KAFFEE']]) {
  const p = M(mx, my), q = onFoot(p.x, p.y, e => e.kind === 1 || e.kind === 4 || e.kind === 0), a = q.a + Math.PI / 2, x = q.x + Math.cos(a) * 1.6 * K, y = q.y + Math.sin(a) * 1.6 * K;
  carts.push({ x, y, a, kind }); addCircle(x, y, 10);
}
// German shop signs: chains get a slightly altered name, everyone else their trade
const CHAINS = [['McDonald', "McDougal's"], ['Burger King', 'Burger Crown'], ['Starbucks', 'Starbrew'], ['Subway', 'Subwave'], ['KFC', 'KFG'], ['REWE', 'REVO'], ['Aldi', 'ALDO'], ['Lidl', 'LINDL'], ['Netto', 'Nettie'], ['EDEKA', 'EDIKA'], ['Edeka', 'EDIKA'], ['Penny', 'Pennie'],
  ['dm-drogerie', 'dn Drogerie'], ['dm', 'dn'], ['Rossmann', 'Rossmayer'], ['H&M', 'H&N'], ['Zara', 'ZORA'], ['Primark', 'PRIMARC'], ['C&A', 'C&E'], ['Deichmann', 'Deichmayer'], ['Saturn', 'SATORN'], ['MediaMarkt', 'MegaMarkt'], ['Thalia', 'Thalis'], ['Douglas', 'Douglis'],
  ['Vodafone', 'Vodaphon'], ['Telekom', 'Telecomm'], ['o2', 'o3'], ['Sparkasse', 'Sparhaus'], ['Deutsche Bank', 'Deutsche Mark Bank'], ['Commerzbank', 'Kommerzbank'], ['Postbank', 'Postbonk'], ['Targobank', 'Targabank'], ['Santander', 'Santandar'], ['Kamps', 'Kamms'],
  ['BackWerk', 'BackWelt'], ['Nordsee', 'Nordmeer'], ['Vapiano', 'Vapiamo'], ["L'Osteria", "L'Ostaria"], ['Woolworth', 'Woolsworth'], ['TK Maxx', 'TK Mixx'], ['Galeria', 'Galerio'], ['Karstadt', 'Karlstadt'], ['SportScheck', 'SportCheck'], ['Tchibo', 'Tchiba'], ['Fielmann', 'Feelmann'],
  ['Apollo', 'Apolla'], ['TEDi', 'TEDO'], ['Action', 'Acton'], ['Pandora', 'Pandoro'], ['Snipes', 'Snypes'], ['Foot Locker', 'Foot Lockr'], ['Hunkemöller', 'Hunkemüller'], ['Esprit', 'Espirit'], ['s.Oliver', 's.Olivar'], ['Tom Tailor', 'Tom Taylor'], ['New Yorker', 'New Yorkr'],
  ['Bershka', 'Barshka'], ['Mango', 'Manga'], ['Peek & Cloppenburg', 'Peck & Cloppenburg'], ['Hugendubel', 'Hugenduvel'], ['Mayersche', 'Meyersche'], ['Bijou Brigitte', 'Bijou Brigida'], ['Swarovski', 'Swarovska'], ['Kaufland', 'Kaufbund'], ['Apple', 'Pear'], ['Ditsch', 'Datsch']];
const TRADE = { cafe: 'CAFÉ', restaurant: 'RESTAURANT', fast_food: 'IMBISS', bakery: 'BÄCKEREI', pub: 'KNEIPE', bar: 'BAR', kiosk: 'KIOSK', pharmacy: 'APOTHEKE', optician: 'OPTIKER', hairdresser: 'FRISEUR', jewelry: 'JUWELIER', clothes: 'MODE', shoes: 'SCHUHE', ice_cream: 'EISCAFÉ',
  butcher: 'METZGEREI', florist: 'BLUMEN', books: 'BÜCHER', supermarket: 'SUPERMARKT', convenience: 'LEBENSMITTEL', mobile_phone: 'HANDY', beauty: 'KOSMETIK', bank: 'BANK', travel_agency: 'REISEBÜRO', chemist: 'DROGERIE', bicycle: 'FAHRRÄDER', gift: 'GESCHENKE', sports: 'SPORT',
  furniture: 'MÖBEL', electronics: 'ELEKTRO', tailor: 'SCHNEIDEREI', laundry: 'WÄSCHEREI', tobacco: 'TABAK', wine: 'WEIN', photo: 'FOTO', toys: 'SPIELWAREN', perfumery: 'PARFÜMERIE', cosmetics: 'KOSMETIK', music: 'MUSIK', vacant: '', confectionery: 'SÜSSWAREN', deli: 'FEINKOST', tea: 'TEE', coffee: 'KAFFEE',
  car_repair: 'AUTOWERKSTATT', massage: 'MASSAGE', stationery: 'SCHREIBWAREN', funeral_directors: 'BESTATTUNGEN', interior_decoration: 'RAUMAUSSTATTER', bookmaker: 'WETTBÜRO', medical_supply: 'SANITÄTSHAUS', fuel: 'TANKSTELLE', car: 'AUTOHAUS', car_parts: 'AUTOTEILE', tyres: 'REIFEN',
  hearing_aids: 'HÖRGERÄTE', locksmith: 'SCHLÜSSELDIENST', outdoor: 'OUTDOOR', nightclub: 'CLUB', houseware: 'HAUSHALTSWAREN', bed: 'BETTEN', beverages: 'GETRÄNKE', telecommunication: 'TELEFON', musical_instrument: 'MUSIKHAUS', antiques: 'ANTIQUITÄTEN', computer: 'COMPUTER', art: 'GALERIE',
  pawnbroker: 'PFANDHAUS', lottery: 'LOTTO', kitchen: 'KÜCHEN', appliance: 'HAUSGERÄTE', department_store: 'KAUFHAUS', greengrocer: 'OBST & GEMÜSE', tattoo: 'TATTOO', piercing: 'PIERCING', cinema: 'KINO', theatre: 'THEATER', second_hand: 'SECOND HAND', charity: 'SOZIALKAUFHAUS', copyshop: 'COPYSHOP',
  printing: 'DRUCKEREI', bag: 'TASCHEN', leather: 'LEDER', fashion_accessories: 'ACCESSOIRES', ticket: 'TICKETS', pet: 'TIERBEDARF', pet_grooming: 'HUNDESALON', hifi: 'HIFI', fabric: 'STOFFE', curtain: 'GARDINEN', games: 'SPIELE', model: 'MODELLBAU', gold_buyer: 'GOLDANKAUF', trade: 'GROSSHANDEL',
  pastry: 'KONDITOREI', chocolate: 'SCHOKOLADE', seafood: 'FISCH', spices: 'GEWÜRZE', health_food: 'REFORMHAUS', herbalist: 'KRÄUTER', alcohol: 'SPIRITUOSEN', hookah: 'SHISHA', 'e-cigarette': 'DAMPFER', hardware: 'EISENWAREN', doityourself: 'BAUMARKT', paint: 'FARBEN', power_tools: 'WERKZEUG',
  electrical: 'ELEKTRO', lighting: 'LEUCHTEN', repair: 'REPARATUR', shoe_repair: 'SCHUSTER', dry_cleaning: 'REINIGUNG', fireplace: 'KAMINE', windows: 'FENSTER', window_blind: 'ROLLLÄDEN', craft: 'WERKSTATT', security: 'SICHERHEIT', storage_rental: 'LAGERRAUM', plant_hire: 'BAUMASCHINEN',
  fan: 'FANSHOP', party: 'PARTYBEDARF', baby_goods: 'BABYWELT', hairdresser_supply: 'FRISEURBEDARF', wigs: 'PERÜCKEN', newsagent: 'ZEITUNGEN', collector: 'MÜNZEN', anime: 'COMICS', mall: 'PASSAGE', nutrition_supplements: 'SPORTNAHRUNG', printer_ink: 'DRUCKERTINTE', brewing_supplies: 'BRAUBEDARF', rope: 'SEILEREI', erotic: '', weapons: '' };
export function shopName(p) { if (p.name) { for (const [a, b] of CHAINS) if (p.name === a || p.name.startsWith(a + ' ') || p.name.includes(a)) return b; } return TRADE[p.kind] !== undefined ? TRADE[p.kind] : 'DIES & DAS'; }
const AWN = ['#b3262c', '#1f6b5a', '#2b4f8c', '#7a3d2a', '#3a3f45', '#8c6b2a', '#5a2f6b'];
for (const p of POIS) {
  if (p.x < PLAY.x0 || p.x > PLAY.x1 || p.y < PLAY.y0 || p.y > PLAY.y1 || TRADE[p.kind] === '' || p.kind === 'police' || p.kind === 'hospital') continue;
  const b = buildingAt(p.x, p.y); if (!b || b.style === 2) continue; const f = facade(b, p.x, p.y); if (!f) continue;
  if (b === clubB && dist(f.x, f.y, clubF.x, clubF.y) < 9 * K) continue;   // the Coral Club has its own front (gfx.js clubFront)
  if (awnings.some(a => Math.abs(a.x - f.x) < 4.5 * K && Math.abs(a.y - f.y) < 4.5 * K)) continue;
  const name = shopName(p); awnings.push({ x: f.x, y: f.y, nx: f.nx, ny: f.ny, w: Math.min(f.len * .8, 9 * K), a: f.a, col: spk(AWN), sign: spk(['#f2efe8', '#ffd23f', '#ffffff', '#ffe2b0']), name, kind: p.kind, b, awn: sr() < .55 });
}

/* ---------- shared game state ---------- */
// what you own on the first day
export const freshKit = () => ({ cash: 150, hp: 100, armor: 0, wpn: 0, inv: { pistol: { ammo: 48, clip: 12 }, smg: { ammo: 120, clip: 30 } }, items: { snack: 1, kit: 0, spare: 0 }, own: { mask: false }, looks: [{ o: 0 }, { o: 0 }] });
// A step that went wrong gets a bit easier with every new try, three times at most: ez(.1) is 1, then .9, .8, .7, and ez(-.2) is 1, 1.2, 1.4, 1.6
export const ez = k => 1 - k * (G.mission && G.mission.ez || 0);
export const G = {
  state: 'title', T: 0, hour: 17.4, rain: 0, rainTarget: 0, weatherT: 90, ts: 1, tsTarget: 1, slowT: 0,
  cash: 0, story: 0, wanted: 0, evade: 0, bust: 0, ci: 0, night: 0, wet: 0, lightning: 0,
  cars: [], peds: [], parts: [], skids: [], mission: null, jumpFlag: false, dogs: [],
  quality: 'auto', shellsGot: new Set(), station: 0, muted: false, chatterOn: true, subsOn: true, cut: null,
  season: 'auto', winter: false, snow: 0,
  ...freshKit(), cash: 0,
};
export const player = { mode: 'foot', x: SPAWN.x, y: SPAWN.y, a: SPAWN.a, vx: 0, vy: 0, ph: 0, car: null, downT: 0, moving: false, fwd: 0, run: false };
export const camS = { yaw: SPAWN.a, pitch: .3, dist: 50, x: SPAWN.x, y: 60, z: SPAWN.y, lookT: 0 };
export const lastSeen = { x: 0, y: 0 };
export const ppos = () => player.mode === 'car' && player.car ? player.car : player;
// Seasons: 'auto' follows the calendar (winter from December to February), or the player picks summer or winter
export const SEASONS = ['auto', 'summer', 'winter'];
export function winterNow() { if (G.season === 'winter') return true; if (G.season === 'summer') return false; const m = new Date().getMonth(); return m === 11 || m <= 1; }

const SKEY = 'port-solana-v2';
export function save() { try { localStorage.setItem(SKEY, JSON.stringify({ sv: 2, cash: G.cash, story: G.story, shells: [...G.shellsGot], ci: G.ci, station: G.station, quality: G.quality, season: G.season, chatter: G.chatterOn, inv: G.inv, armor: G.armor, wpn: G.wpn, looks: G.looks, own: G.own, items: G.items, love: G.love, st: G.st, mem: G.mem || undefined, sid: G.sid || null, view: G.view, drive: G.drive })); } catch (e) { } }
export function load() { try { return JSON.parse(localStorage.getItem(SKEY) || 'null'); } catch (e) { return null; } }
// the raw save, and replacing it (moving progress between Safari and the home-screen app)
export function saveRaw() { try { return localStorage.getItem(SKEY); } catch (e) { return null; } }
export function saveReplace(obj) { try { localStorage.setItem(SKEY, JSON.stringify(obj)); return true; } catch (e) { return false; } }
