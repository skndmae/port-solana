// Port Solana map pictures for the minimap and the full map. The map is drawn in square tiles, only where
// someone looks, so a bigger city does not slow down the start. Tiles for the full map are drawn in the
// background while you play, a few milliseconds a frame, so opening the map is instant; if you open it
// before they are all done, the rest fill in while you look instead of freezing the game.
// Each tile only draws the part of a shape that lies on it: the road network is one huge shape (tens of
// thousands of corners), and drawing all of it for every tile is what used to make the map slow.
import { CD, BLD, PLAY } from './city.js';

const T = 2048, RES = .1;        // minimap tiles: world units per tile, pixels per unit
const TO = 4096, RESO = .024;    // full-map tiles
const GROUND = '#a4a28f', PAVE = '#d9d3c6', RAIL = '#9d95ad', ROAD = '#4d515b';
const AREAS = [['green', '#8cc47a'], ['wood', '#6fa860'], ['pitch', '#7cbf6c'], ['dirt', '#c2ad86'], ['plaza', '#e6dfcf'], ['water', '#5aa6c8']];
const key = (i, j) => (i + 512) * 4096 + (j + 512);
const now = () => performance.now();

/* ---------- which shapes touch which tile (built the first time a tile is drawn) ---------- */
let IDX = null;
function index() {
  IDX = new Map();
  const cell = k => { let c = IDX.get(k); if (!c) IDX.set(k, c = { pave: [], rail: [], low: [], areas: {}, bld: new Map() }); return c; };
  const put = (rings, add) => {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const r of rings) { const b = rbox(r); if (b[0] < x0) x0 = b[0]; if (b[2] > x1) x1 = b[2]; if (b[1] < y0) y0 = b[1]; if (b[3] > y1) y1 = b[3]; }
    for (let j = Math.floor(y0 / T); j <= Math.floor(y1 / T); j++) for (let i = Math.floor(x0 / T); i <= Math.floor(x1 / T); i++) add(cell(key(i, j)));
  };
  for (const p of CD.pave) put(p, c => c.pave.push(p));
  for (const p of CD.rail) put(p, c => c.rail.push(p));
  for (const p of CD.emb) put(p, c => c.rail.push(p));
  for (const p of CD.low) put(p, c => c.low.push(p));
  for (const a of CD.areas) { const rings = a.slice(1), kd = a[0]; put(rings, c => (c.areas[kd] || (c.areas[kd] = [])).push(rings)); }
  for (const b of BLD) {
    if (!(b.flags & 1) || b.base > 30) continue; const w = b.wall;
    const col = `rgb(${(w >> 16 & 255) * .55 + 70 | 0},${(w >> 8 & 255) * .55 + 62 | 0},${(w & 255) * .55 + 50 | 0})`, rings = [b.ring, ...b.holes];
    put(rings, c => { let l = c.bld.get(col); if (!l) c.bld.set(col, l = []); l.push(rings); });
  }
}

/* ---------- the part of a shape inside a rectangle ---------- */
const RB = new WeakMap();   // ring -> its bounding box
function rbox(r) {
  let b = RB.get(r); if (b) return b;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (let i = 0; i < r.length; i += 2) { const x = r[i], y = r[i + 1]; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  RB.set(r, b = [x0, y0, x1, y1]); return b;
}
// cuts a ring down to a rectangle (Sutherland-Hodgman). Each ring keeps its direction, so filling the cut rings gives
// exactly the original shape inside the rectangle, holes and courtyards included. The rectangle is a little bigger
// than the tile, so the edges the cut adds along its border fall outside the picture.
function clipRing(r, X0, Y0, X1, Y1) {
  let a = r;
  for (let e = 0; e < 4; e++) {
    const n = a.length / 2; if (n < 3) return null;
    const o = []; let px = a[n * 2 - 2], py = a[n * 2 - 1], pin = e === 0 ? px >= X0 : e === 1 ? px <= X1 : e === 2 ? py >= Y0 : py <= Y1;
    for (let i = 0; i < n; i++) {
      const cx = a[i * 2], cy = a[i * 2 + 1], cin = e === 0 ? cx >= X0 : e === 1 ? cx <= X1 : e === 2 ? cy >= Y0 : cy <= Y1;
      if (cin !== pin) {   // the edge crosses the border: add the crossing point
        if (e < 2) { const X = e === 0 ? X0 : X1, t = (X - px) / (cx - px); o.push(X, py + (cy - py) * t); }
        else { const Y = e === 2 ? Y0 : Y1, t = (Y - py) / (cy - py); o.push(px + (cx - px) * t, Y); }
      }
      if (cin) o.push(cx, cy);
      px = cx; py = cy; pin = cin;
    }
    a = o;
  }
  return a.length >= 6 ? a : null;
}
// the rings of a shape that show inside the rectangle, cut down when they are big and cross its border
function ringsIn(rings, X0, Y0, X1, Y1, out) {
  for (const r of rings) {
    const b = rbox(r); if (b[2] < X0 || b[0] > X1 || b[3] < Y0 || b[1] > Y1) continue;   // nowhere near: cannot change anything inside
    if ((b[0] >= X0 && b[2] <= X1 && b[1] >= Y0 && b[3] <= Y1) || r.length < 96) { out.push(r); continue; }
    const c = clipRing(r, X0, Y0, X1, Y1); if (c) out.push(c);
  }
}

/* ---------- drawing one tile ---------- */
function addRings(p, rings) { for (const r of rings) { p.moveTo(r[0], r[1]); for (let i = 2; i < r.length; i += 2) p.lineTo(r[i], r[i + 1]); p.closePath(); } }
function paint(i, j, size, res) {
  if (!IDX) index();
  const c = document.createElement('canvas'); c.width = c.height = Math.ceil(size * res); const g = c.getContext('2d');
  const x0 = i * size, y0 = j * size, m = 6 / res, X0 = x0 - m, Y0 = y0 - m, X1 = x0 + size + m, Y1 = y0 + size + m;
  g.setTransform(res, 0, 0, res, -x0 * res, -y0 * res);
  g.fillStyle = GROUND; g.fillRect(x0, y0, size, size);
  // gather the shapes from the small tiles this one covers; a shape that crosses tiles is drawn once
  const n = size / T, seen = new Set(), pave = [], rail = [], low = [], areas = {}, bld = new Map();
  const once = (o, list) => { if (!seen.has(o)) { seen.add(o); list.push(o); } };
  for (let b = 0; b < n; b++) for (let a = 0; a < n; a++) {
    const t = IDX.get(key(i * n + a, j * n + b)); if (!t) continue;
    for (const p of t.pave) once(p, pave); for (const p of t.rail) once(p, rail); for (const p of t.low) once(p, low);
    for (const kd in t.areas) for (const p of t.areas[kd]) once(p, areas[kd] || (areas[kd] = []));
    for (const [col, l] of t.bld) { let o = bld.get(col); if (!o) bld.set(col, o = []); for (const p of l) once(p, o); }
  }
  const fill = (col, list, rule) => { if (!list.length) return; const p = new Path2D(), rs = []; for (const rings of list) ringsIn(rings, X0, Y0, X1, Y1, rs); if (!rs.length) return; addRings(p, rs); g.fillStyle = col; g.fill(p, rule); };
  fill(PAVE, pave, 'evenodd');
  for (const [kd, col] of AREAS) if (areas[kd]) fill(col, areas[kd], 'evenodd');
  fill(RAIL, rail, 'evenodd'); fill(ROAD, low, 'evenodd');
  for (const [col, l] of bld) fill(col, l, 'nonzero');   // outlines run one way and courtyards the other, so courtyards stay open
  g.strokeStyle = 'rgba(255,255,255,.18)'; g.lineWidth = 4 / Math.max(res / RES, .25); g.strokeRect(PLAY.x0, PLAY.y0, PLAY.x1 - PLAY.x0, PLAY.y1 - PLAY.y0);
  return c;
}

/* ---------- minimap: tiles around you, kept while you are near ---------- */
const near = new Map(); let budget = 0;
export const mapDebug = { paint, clipRing, T, TO, RES, RESO, stats: () => ({ over: over.size, overAll: overCount(), near: near.size }) };
function nearTile(i, j) {
  const k = key(i, j); let t = near.get(k);
  if (t) { near.delete(k); near.set(k, t); return t; }   // most recently used goes last
  if (budget <= 0) return null; budget--;
  t = paint(i, j, T, RES); near.set(k, t);
  if (near.size > 40) near.delete(near.keys().next().value);
  return t;
}
// draws the map around (cx, cy) into a context whose origin is already at (cx, cy); k: pixels per world unit
export function drawMapAround(ctx, cx, cy, k, R) {
  budget = 1;   // at most one new tile a frame, the rest fill in over the next frames
  for (let j = Math.floor((cy - R) / T); j <= Math.floor((cy + R) / T); j++) for (let i = Math.floor((cx - R) / T); i <= Math.floor((cx + R) / T); i++) {
    const t = nearTile(i, j); if (t) ctx.drawImage(t, (i * T - cx) * k, (j * T - cy) * k, T * k + .6, T * k + .6);
  }
}

/* ---------- full map: overview tiles ---------- */
const over = new Map();
const overRange = () => ({ i0: Math.floor((PLAY.x0 - 1600) / TO), i1: Math.floor((PLAY.x1 + 1600) / TO), j0: Math.floor((PLAY.y0 - 1600) / TO), j1: Math.floor((PLAY.y1 + 1600) / TO) });
const overCount = () => { const r = overRange(); return (r.i1 - r.i0 + 1) * (r.j1 - r.j0 + 1); };
function overTile(i, j) { const k = key(i, j); let t = over.get(k); if (!t) { t = paint(i, j, TO, RESO); over.set(k, t); } return t; }
// draws the whole map: (x0, y0) is the world point at the canvas's top-left corner, k pixels per world unit.
// Missing tiles are drawn for up to `ms` milliseconds; returns how many are still missing (draw again next frame).
export function drawMapAll(ctx, x0, y0, k, ms = 24) {
  const r = overRange(), t0 = now(); let missing = 0;
  for (let j = r.j0; j <= r.j1; j++) for (let i = r.i0; i <= r.i1; i++) {
    let t = over.get(key(i, j)); if (!t && now() - t0 < ms) t = overTile(i, j);
    if (t) ctx.drawImage(t, (i * TO - x0) * k, (j * TO - y0) * k, TO * k + .6, TO * k + .6); else missing++;
  }
  return missing;
}
// call every frame while playing: draws missing full-map tiles in the background, nearest to (px, py) first,
// a few milliseconds a frame, so the full map is ready long before anyone opens it
let order = null;
export function mapIdle(dt, px, py) {
  if (order && !order.length) return;
  if (!order) { const r = overRange(); order = []; for (let j = r.j0; j <= r.j1; j++) for (let i = r.i0; i <= r.i1; i++) order.push([i, j]);
    const cx = (px ?? (PLAY.x0 + PLAY.x1) / 2) / TO - .5, cy = (py ?? (PLAY.y0 + PLAY.y1) / 2) / TO - .5;
    order.sort((a, b) => Math.hypot(b[0] - cx, b[1] - cy) - Math.hypot(a[0] - cx, a[1] - cy)); }   // nearest last, taken first
  const t0 = now();
  do { const [i, j] = order.pop(); if (!over.has(key(i, j))) overTile(i, j); } while (order.length && now() - t0 < 3);
}
