// Port Solana: car and wheel shapes.
// Every car type is built once from a few curves: a lofted body with rounded
// ends and wheel arches, a cabin with glass and pillars, lamps that wrap round
// the corners, mirrors and wheel wells. Each type comes in a near version and
// lighter versions for far away (q 0 near, 1 far, 2 very far). Wheels have a rounded tyre and a five-spoke rim.
// Material groups of a car, in this order: 0 paint (black trim is paint with a dark vertex colour), 1 glass, 2 lamps (vertex colours).
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const PAINT = 0, GLASS = 1, LAMP = 2, TRIM = 3, BLUE = 4;   // blue: the band along a German police car
const D = Math.PI / 180, WHITE = [1, 1, 1], TRIMC = [.011, .012, .014];   // linear, so this is near black
const lerp = (a, b, t) => a + (b - a) * t;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const smax = (a, b, k) => (a + b + Math.sqrt((a - b) * (a - b) + k * k)) / 2;

/* ---------- triangles with normals and colours, sorted by material group ---------- */
class Builder {
  constructor(groups) { this.g = []; for (let i = 0; i < groups; i++) this.g.push({ p: [], n: [], c: [] }); }
  // the winding follows the normals, so callers never need to care about it
  tri(m, a, b, c, na, nb, nc, col) {
    if (m === TRIM) { m = PAINT; col = TRIMC; } else if (m === BLUE) { m = PAINT; col = [.012, .08, .415]; }
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    const fx = uy * vz - uz * vy, fy = uz * vx - ux * vz, fz = ux * vy - uy * vx;
    if (fx * fx + fy * fy + fz * fz < 1e-10) return;
    if (fx * (na[0] + nb[0] + nc[0]) + fy * (na[1] + nb[1] + nc[1]) + fz * (na[2] + nb[2] + nc[2]) < 0) { let t = b; b = c; c = t; t = nb; nb = nc; nc = t; }
    const G = this.g[m], k = col || WHITE;
    G.p.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
    G.n.push(na[0], na[1], na[2], nb[0], nb[1], nb[2], nc[0], nc[1], nc[2]);
    G.c.push(k[0], k[1], k[2], k[0], k[1], k[2], k[0], k[1], k[2]);
  }
  quad(m, a, b, c, d, na, nb, nc, nd, col) { this.tri(m, a, b, c, na, nb, nc, col); this.tri(m, a, c, d, na, nc, nd, col); }
  flat(m, pts, n, col) { for (let i = 1; i < pts.length - 1; i++) this.tri(m, pts[0], pts[i], pts[i + 1], n, n, n, col); }
  box(m, x0, x1, y0, y1, z0, z1, col) {
    const P = (i, j, k) => [i ? x1 : x0, j ? y1 : y0, k ? z1 : z0];
    this.flat(m, [P(1, 0, 0), P(1, 1, 0), P(1, 1, 1), P(1, 0, 1)], [1, 0, 0], col);
    this.flat(m, [P(0, 0, 0), P(0, 0, 1), P(0, 1, 1), P(0, 1, 0)], [-1, 0, 0], col);
    this.flat(m, [P(0, 1, 0), P(0, 1, 1), P(1, 1, 1), P(1, 1, 0)], [0, 1, 0], col);
    this.flat(m, [P(0, 0, 0), P(1, 0, 0), P(1, 0, 1), P(0, 0, 1)], [0, -1, 0], col);
    this.flat(m, [P(0, 0, 1), P(1, 0, 1), P(1, 1, 1), P(0, 1, 1)], [0, 0, 1], col);
    this.flat(m, [P(0, 0, 0), P(0, 1, 0), P(1, 1, 0), P(1, 0, 0)], [0, 0, -1], col);
  }
  geometry() {
    const parts = this.g.map(G => {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(G.p, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(G.n, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(G.c, 3));
      return g;
    });
    const g = mergeGeometries(parts, true); g.computeBoundingSphere(); return g;
  }
}

/* ---------- surfaces from rows of points ---------- */
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = a => { const l = Math.hypot(a[0], a[1], a[2]); return l > 1e-9 ? [a[0] / l, a[1] / l, a[2] / l] : null; };

// P[i][j]: station i along the car, point j round the section. closed: the section is a full loop.
// mat(i, j) gives the material of the quad from stations i..i+1 and points j..j+1, or -1 to leave it out.
// out(i, j) gives a rough outward direction, used once to orient the normals.
function loft(B, P, closed, mat, out) {
  const ns = P.length, nl = P[0].length, N = [];
  for (let i = 0; i < ns; i++) {
    const row = [];
    for (let j = 0; j < nl; j++) {
      const t1 = sub(P[Math.min(ns - 1, i + 1)][j], P[Math.max(0, i - 1)][j]);
      const jm = closed ? (j - 1 + nl) % nl : Math.max(0, j - 1), jp = closed ? (j + 1) % nl : Math.min(nl - 1, j + 1);
      row.push(unit(cross(t1, sub(P[i][jp], P[i][jm]))));
    }
    N.push(row);
  }
  // stations that collapse to a line have no normals of their own: borrow the neighbour's
  for (let pass = 0; pass < 2; pass++) for (let i = 0; i < ns; i++) for (let j = 0; j < nl; j++) if (!N[i][j]) N[i][j] = (N[i + 1] && N[i + 1][j]) || (N[i - 1] && N[i - 1][j]) || null;
  // one sign for the whole surface, chosen where the outward direction is clear
  const ri = ns >> 1, rj = out.j, o = out.dir, n0 = N[ri][rj] || [0, 0, 1];
  const sgn = n0[0] * o[0] + n0[1] * o[1] + n0[2] * o[2] < 0 ? -1 : 1;
  for (const row of N) for (let j = 0; j < nl; j++) { const n = row[j] || [0, 1, 0]; row[j] = [n[0] * sgn, n[1] * sgn, n[2] * sgn]; }
  const segs = closed ? nl : nl - 1;
  for (let i = 0; i < ns - 1; i++) for (let j = 0; j < segs; j++) {
    const m = mat(i, j); if (m < 0) continue; const k = (j + 1) % nl;
    B.quad(m, P[i][j], P[i + 1][j], P[i + 1][k], P[i][k], N[i][j], N[i + 1][j], N[i + 1][k], N[i][k]);
  }
}

// polygon (z, y) at a fixed x, facing along x (end = +1 front, -1 back)
function flatPoly(B, poly, x, end, m, col) {
  const pts = [];
  for (const p of poly) { const q = pts[pts.length - 1]; if (!q || Math.hypot(p[0] - q[0], p[1] - q[1]) > 1e-4) pts.push(p); }
  while (pts.length > 2 && Math.hypot(pts[0][0] - pts[pts.length - 1][0], pts[0][1] - pts[pts.length - 1][1]) < 1e-4) pts.pop();
  if (pts.length < 3) return;
  const tris = THREE.ShapeUtils.triangulateShape(pts.map(p => new THREE.Vector2(p[0], p[1])), []), n = [end, 0, 0];
  for (const [a, b, c] of tris) B.tri(m, [x, pts[a][1], pts[a][0]], [x, pts[b][1], pts[b][0]], [x, pts[c][1], pts[c][0]], n, n, n, col);
}
// keep the part of a polygon above (side 1) or below (side -1) a height
function clipY(poly, yc, side) {
  const out = [], n = poly.length;
  for (let i = 0; i < n; i++) {
    const a = poly[i], b = poly[(i + 1) % n], ina = side * (a[1] - yc) >= 0, inb = side * (b[1] - yc) >= 0;
    if (ina) out.push(a);
    if (ina !== inb) { const t = (yc - a[1]) / (b[1] - a[1]); out.push([a[0] + (b[0] - a[0]) * t, yc]); }
  }
  return out;
}
function rrect(z0, z1, y0, y1, r, seg) {
  r = Math.min(r, (z1 - z0) / 2 - 1e-3, (y1 - y0) / 2 - 1e-3); const pts = [];
  for (const [cz, cy, a0] of [[z1 - r, y1 - r, 0], [z0 + r, y1 - r, 90], [z0 + r, y0 + r, 180], [z1 - r, y0 + r, 270]])
    for (let k = 0; k <= seg; k++) { const a = (a0 + 90 * k / seg) * D; pts.push([cz + r * Math.cos(a), cy + r * Math.sin(a)]); }
  return pts;
}

/* ---------- the look of each type ---------- */
function spec(type, t) {
  const hx = t.l / 2, hz = t.w / 2, bh = t.bh, top = t.top, c0 = t.cab[0] * hx, c1 = t.cab[1] * hx;
  const s = { type, hx, hz, bh, top, c0, c1, sill: 2.6, ay: 3.4, ar: 5, wx: [-hx * .6, hx * .6],
    noseR: 4.5, tailR: 3.2, noseTip: .8, tailTip: .84, noseDrop: 1.2, tailDrop: .8, noseLip: 1.3, tailLip: 1,
    hoodF: bh - .5, hoodR: bh + .15, deckF: bh + .1, deckR: bh - .1, crown: .35, ti: .7, flare: .3, rugged: false,
    xF: c1 + 2.6, xA: c1 - 4.2, xC: c0 + 4.4, xR: c0 - 2.2, rearCap: 0, tumble: .19, rr: .9, win: [], fend: 1.05,
    hl: [.58, .8], hlIn: .42, hlWrap: 60, tl: [.48, .76], tlIn: .44, tlWrap: 60, gr: [.28, .56], grW: .32 };
  if (type === 'compact') {
    Object.assign(s, { noseR: 3.6, tailR: 2.4, tailTip: .88, hoodF: bh - .6, deckF: bh - .1, deckR: bh - .3, xF: c1 + 2.4, xA: c1 - 3.4, xC: c0 + 2.4, xR: c0 - .8 });
  } else if (type === 'sports') {
    Object.assign(s, { noseR: 5, tailR: 3, noseDrop: 1, noseLip: .9, tailLip: .7, tailDrop: .9, hoodF: bh - .35, hoodR: bh + .35, deckF: bh + .45, deckR: bh + .3,
      crown: .3, flare: .55, fend: .7, xF: c1 + 3.6, xA: c1 - 3, xC: c0 + 3.4, xR: c0 - 4.6, rr: .8, tumble: .24, hl: [.6, .82], tl: [.55, .75], tlIn: 0, tlWrap: 50, gr: [.1, .38], grW: .55 });
  } else if (type === 'van' || type === 'bus') {
    Object.assign(s, { noseR: 3.6, noseTip: .82, noseDrop: .9, hoodF: bh - .8, hoodR: bh + .25, tailR: 1.5, tailTip: .92, tailDrop: .35, tailLip: .6, deckF: bh, deckR: bh,
      ti: .45, xF: c1 + 4.6, xA: c1 - 1.6, xC: -hx + 2.8, xR: -hx + .9, rearCap: 1.6, tumble: .08, rr: 1.4, rugged: true, tl: [.32, .9], tlIn: .78, tlWrap: 70, gr: [.3, .62], grW: .4 });
  } else if (type === 'pickup') {
    Object.assign(s, { noseR: 3.4, noseTip: .86, noseDrop: .9, hoodF: bh - .3, hoodR: bh + .3, tailR: 1.6, tailTip: .93, tailDrop: .3, tailLip: .5, deckF: bh, deckR: bh,
      flare: .45, xF: c1 + 2.8, xA: c1 - 3, xC: c0 + .7, xR: c0 - .3, rearCap: .6, tumble: .12, rr: 1, rugged: true, tl: [.45, .92], tlIn: .76, tlWrap: 40, gr: [.26, .7], grW: .42, bed: true });
  }
  if (type === 'sedan' || type === 'taxi' || type === 'police') { const xB = (s.xA + s.xC) / 2 + .5; s.win = [[s.xC + 1, xB - .55], [xB + .55, s.xF]]; }
  else if (type === 'compact') { const xB = (s.xA + s.xC) / 2 + .9; s.win = [[s.xC + 1.8, xB - .55], [xB + .55, s.xF]]; }
  else if (type === 'sports') s.win = [[s.xC + .5, s.xF]];
  else if (type === 'van') s.win = [[c1 - 5.2, s.xF]];
  else if (type === 'bus') s.win = [[-hx + 9, -hx * .34], [-hx * .26, hx * .12], [hx * .2, s.xF]];
  else if (type === 'pickup') s.win = [[s.xC + 1, s.xF]];
  s.ysN = bh - s.crown; s.yw = s.sill + .42 * (s.ysN - s.sill);
  // the cabin sits on the flat of the body top, half way along it
  const m = bodyAt(s, (s.xA + s.xC) / 2), rs = 1.4;
  s.gB = sideZ(s, m, m.ys - rs) - rs - .35; s.gy0 = m.ys - .3;
  return s;
}

/* ---------- lower body ---------- */
function bodyAt(s, x) {
  const xn = s.hx - s.noseR, xt = -s.hx + s.tailR;
  const eN = x > xn ? Math.sqrt(Math.max(0, 1 - ((x - xn) / s.noseR) ** 2)) : 1;
  const eT = x < xt ? Math.sqrt(Math.max(0, 1 - ((xt - x) / s.tailR) ** 2)) : 1;
  let yt;
  if (x >= s.xF) yt = lerp(s.hoodR, s.hoodF, clamp((x - s.xF) / Math.max(.1, xn - s.xF), 0, 1));
  else if (x >= s.xR) yt = lerp(s.deckF, s.hoodR, (x - s.xR) / (s.xF - s.xR));
  else yt = lerp(s.deckF, s.deckR, clamp((s.xR - x) / Math.max(.1, s.xR - xt), 0, 1));
  yt -= s.noseDrop * (1 - eN) + s.tailDrop * (1 - eT);
  let yb = s.sill + s.noseLip * (1 - eN) + s.tailLip * (1 - eT), arch = false, al = 0, hw = s.hz * (1 - .025 * sstep(.55, 1, Math.abs(x) / s.hx));
  for (const xw of s.wx) {
    const dx = x - xw;
    if (Math.abs(dx) <= s.ar + 1e-6) { yb = Math.max(yb, s.ay + Math.sqrt(Math.max(0, s.ar * s.ar - dx * dx))); arch = true; }
    const q = dx / (s.ar + 3.2); if (Math.abs(q) < 1) al = Math.max(al, s.ay + (s.ar + s.fend) * Math.sqrt(1 - q * q));
    const f = dx / (s.ar + 1.8); if (Math.abs(f) < 1) hw += s.flare * (1 - f * f) * (1 - f * f);
  }
  hw *= (s.noseTip + (1 - s.noseTip) * eN) * (s.tailTip + (1 - s.tailTip) * eT);
  return { x, yt, yb, ys: smax(yt - s.crown, al, .6), hw, arch };
}
// how far out the body side reaches at a height
function sideZ(s, b, y) {
  if (y <= s.yw) { const q = (s.yw - y) / (s.yw - s.sill); return b.hw - .35 * q * q; }
  return b.hw - s.ti * Math.pow(Math.max(0, (y - s.yw) / (s.ysN - s.yw)), 1.5);
}
// half a section, from the bottom centre round the side to the top centre, as (z, y)
function bodySec(s, x, q) {
  const b = bodyAt(s, x), H = Math.max(.05, b.ys - b.yb), rb = Math.min(1, H * .3), rs = Math.min(1.4, H * .4);
  const y0 = b.yb + rb, y1 = Math.max(y0, b.ys - rs), z0 = sideZ(s, b, y0), z1 = sideZ(s, b, y1), pts = [[0, b.yb]];
  if (!q) pts.push([(z0 - rb) * .5, b.yb]);
  pts.push([z0 - rb, b.yb]);
  for (const a of [[-60, -30], [-45], []][q]) pts.push([z0 - rb + rb * Math.cos(a * D), y0 + rb * Math.sin(a * D)]);
  const s0 = pts.length;
  for (const f of [[0, .22, .55, 1], [0, .25, 1], [0, .25, 1]][q]) { const y = lerp(y0, y1, f); pts.push([sideZ(s, b, y), y]); }
  const s1 = pts.length - 1;
  for (const a of [[30, 60, 90], [45, 90], [90]][q]) pts.push([z1 - rs + rs * Math.cos(a * D), y1 + rs * Math.sin(a * D)]);
  const sh = pts.length - 1, zt = z1 - rs;
  for (const f of [[.62, .3, 0], [.4, 0], [0]][q]) pts.push([zt * f, b.yt + (b.ys - b.yt) * f * f]);
  return { b, pts, s0, s1, sh };
}
function bodyStations(s, q) {
  const xs = [];
  for (const a of [[0, 22, 42, 58, 70, 80, 90], [0, 45, 75, 90], [0, 60, 90]][q]) { xs.push(s.hx - s.noseR + s.noseR * Math.sin(a * D), -s.hx + s.tailR - s.tailR * Math.sin(a * D)); }
  for (const xw of s.wx) { xs.push(xw - s.ar - .12, xw + s.ar + .12); const n = [8, 5, 3][q]; for (let k = 0; k <= n; k++) xs.push(xw + s.ar * Math.cos(Math.PI * k / n)); }
  xs.push(s.xF, s.xR);
  if (s.type === 'police') xs.push(s.wx[0] + s.ar + .3, s.wx[1] - s.ar - .3);
  xs.sort((a, b) => a - b);
  const u = []; for (const x of xs) if (x >= -s.hx - 1e-6 && x <= s.hx + 1e-6 && (!u.length || x - u[u.length - 1] > .04)) u.push(clamp(x, -s.hx, s.hx));
  const gap = [2.4, 5, 9][q], out = [u[0]];
  for (let i = 1; i < u.length; i++) { const a = u[i - 1], b = u[i], n = Math.ceil((b - a) / gap); for (let k = 1; k < n; k++) out.push(a + (b - a) * k / n); out.push(b); }
  return out;
}
const fullLoop = (h, x) => h.map(p => [x, p[1], p[0]]).concat(h.slice(1, h.length - 1).reverse().map(p => [x, p[1], -p[0]]));

function body(B, s, q) {
  const xs = bodyStations(s, q), secs = xs.map(x => bodySec(s, x, q)), n = secs[0].pts.length;
  const P = secs.map((q, i) => fullLoop(q.pts, xs[i])), { s0, s1 } = secs[0];
  const lo = s.wx[0] + s.ar + .3, hi = s.wx[1] - s.ar - .3;
  const mat = (i, j) => {
    const h = j < n - 1 ? j : 2 * n - 3 - j, xm = (xs[i] + xs[i + 1]) / 2, arch = secs[i].b.arch && secs[i + 1].b.arch;
    if (h < s0) return TRIM;                                   // underside and the lower corner
    if (h === s0) return s.rugged || !arch ? TRIM : PAINT;     // sills and bumper lips
    if (h < s1) {
      if (s.rugged && arch) return TRIM;                       // black wheel arch flares
      if (s.type === 'police' && xm > lo && xm < hi) return BLUE;
    }
    return PAINT;
  };
  loft(B, P, true, mat, { j: s0 + 2, dir: [0, 0, 1] });
  // the flat end faces: black below the bumper line, paint above
  for (const end of [1, -1]) {
    const x = end * s.hx, h = secs[end > 0 ? secs.length - 1 : 0].pts;
    const poly = h.map(p => [p[0], p[1]]).concat(h.slice(1, h.length - 1).reverse().map(p => [-p[0], p[1]]));
    const yc = h[s0 + 1][1];
    flatPoly(B, clipY(poly, yc, -1), x, end, TRIM);
    flatPoly(B, clipY(poly, yc, 1), x, end, PAINT);
  }
}
// where the body surface is at a height, at one station
function zAt(s, x, y) {
  const { pts, s0, sh } = bodySec(s, x, 0);
  for (let j = Math.max(1, s0 - 3); j < pts.length - 1; j++) {
    const a = pts[j], b = pts[j + 1];
    if ((a[1] - y) * (b[1] - y) <= 0 && a[1] !== b[1]) return a[0] + (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]);
  }
  return pts[sh][0];
}
const endSec = (s, end) => bodySec(s, end * s.hx, 0);

/* ---------- lamps: a band from the end face round the corner ---------- */
// layers: [from, to, material, colour] split the band from its bottom (0) to its top (1)
function lampBand(B, s, end, y0, y1, zIn, wrap, off, layers, q) {
  const R = end > 0 ? s.noseR : s.tailR, xe = end * s.hx;
  const fs = [...new Set(layers.flatMap(l => [l[0], l[1]]))].sort((a, b) => a - b), ys = fs.map(f => lerp(y0, y1, f));
  const cols = [], capN = q ? 1 : 3, step = [10, 25, wrap][q];
  for (let k = 0; k <= capN; k++) cols.push({ t: k / capN });
  for (let a = 90 - step; a >= 90 - wrap - 1e-6; a -= step) cols.push({ x: end * (s.hx - R + R * Math.sin(a * D)) });
  const rows = ys.map(y => { const ze = zAt(s, xe, y); return cols.map(c => c.x === undefined ? [xe, y, lerp(zIn, ze, c.t)] : [c.x, y, zAt(s, c.x, y)]); });
  const mid = rows[rows.length >> 1], nrm = mid.map((p, k) => {
    const a = mid[Math.max(0, k - 1)], b = mid[Math.min(mid.length - 1, k + 1)], dx = b[0] - a[0], dz = b[2] - a[2], l = Math.hypot(dx, dz) || 1;
    return [end * dz / l, 0, -end * dx / l];
  });
  for (const row of rows) row.forEach((p, k) => { p[0] += nrm[k][0] * off; p[2] += nrm[k][2] * off; });
  for (const zs of [1, -1]) for (const [f0, f1, m, col] of layers) {
    const r0 = rows[fs.indexOf(f0)], r1 = rows[fs.indexOf(f1)], F = p => [p[0], p[1], p[2] * zs], Nn = k => [nrm[k][0], 0, nrm[k][2] * zs];
    for (let k = 0; k < cols.length - 1; k++) B.quad(m, F(r0[k]), F(r0[k + 1]), F(r1[k + 1]), F(r1[k]), Nn(k), Nn(k + 1), Nn(k + 1), Nn(k), col);
  }
}
function lampY(s, end, f) { const q = endSec(s, end), yb = q.b.yb, ys = q.b.ys; return [lerp(yb, ys, f[0]), lerp(yb, ys, f[1])]; }

const HEAD = [1.35, 1.35, 1.3], DRL = [4.2, 4.2, 4], TAIL = [1.05, .03, .02], TAILBAR = [1.9, .09, .05], AMBER = [1.9, .7, .03], PLATE = [.95, .95, .9];

function lamps(B, s, q) {
  // headlights with a black bezel and a daytime running strip along the top
  const [h0, h1] = lampY(s, 1, s.hl), hin = s.hlIn * endSec(s, 1).b.hw;
  if (!q) lampBand(B, s, 1, h0 - .25, h1 + .25, hin - .3, s.hlWrap + 8, .04, [[0, 1, TRIM]], q);
  lampBand(B, s, 1, h0, h1, hin, s.hlWrap, .1, q > 1 ? [[0, 1, LAMP, HEAD]] : [[0, .72, LAMP, HEAD], [.72, 1, LAMP, DRL]], q);
  // tail lights: a red lens with a brighter bar, an amber indicator at the outer end
  const [t0, t1] = lampY(s, -1, s.tl), tin = s.tlIn * endSec(s, -1).b.hw;
  if (!q) lampBand(B, s, -1, t0 - .22, t1 + .22, Math.max(0, tin - .3), s.tlWrap + 6, .04, [[0, 1, TRIM]], q);
  lampBand(B, s, -1, t0, t1, tin, s.tlWrap, .1, q > 1 ? [[0, 1, LAMP, TAILBAR]] : s.tlIn ? [[0, .3, LAMP, TAIL], [.3, .55, LAMP, TAILBAR], [.55, 1, LAMP, TAIL]] : [[0, .5, LAMP, TAIL], [.5, 1, LAMP, TAILBAR]], q);
  if (!q && s.tlIn) { const ze = zAt(s, -s.hx, t0) + .02; for (const zs of [1, -1]) flatPoly(B, rrect(Math.min(tin, ze - 1.2), ze - .1, t0 - 1.15, t0 - .5, .2, 1).map(p => [p[0] * zs, p[1]]), -s.hx - .11, -1, LAMP, AMBER); }
  // grille and lower intake on the nose
  const fb = endSec(s, 1).b, gy0 = lerp(fb.yb, fb.ys, s.gr[0]), gy1 = lerp(fb.yb, fb.ys, s.gr[1]), gz = s.grW * fb.hw, x = s.hx + .06;
  flatPoly(B, rrect(-gz, gz, gy0, gy1, .7, q ? 1 : 3), x, 1, GLASS);
  if (!q) for (let k = 1; k < 3; k++) { const y = lerp(gy0, gy1, k / 3); flatPoly(B, rrect(-gz + .35, gz - .35, y - .12, y + .12, .1, 1), x + .05, 1, TRIM); }
  // number plate on the back
  const r = endSec(s, -1), py = r.pts[r.s0 + 1][1] + .25;
  if (q < 2) flatPoly(B, rrect(-2.5, 2.5, py, py + 1.6, .2, 1), -s.hx - .07, -1, LAMP, PLATE);
}

/* ---------- cabin ---------- */
function cabAt(s, x) {
  const mid = (s.xA + s.xC) / 2, half = (s.xA - s.xC) / 2 + 3, rY = x => s.top + .3 - .3 * ((x - mid) / half) ** 2;
  if (x >= s.xA) { const t = clamp((s.xF - x) / (s.xF - s.xA), 0, 1); return s.gy0 + (rY(s.xA) - s.gy0) * (t + .14 * t * (1 - t)); }
  if (x >= s.xC) return rY(x);
  const t = clamp((x - s.xR) / (s.xC - s.xR), 0, 1);
  if (s.rearCap) return rY(s.xC) - s.rearCap * (1 - Math.sqrt(1 - (1 - t) * (1 - t)));
  return s.gy0 + (rY(s.xC) - s.gy0) * (t + .22 * t * (1 - t));
}
// half a cabin section from its buried bottom edge up and over to the roof centre, as (z, y)
function cabSec(s, x, q) {
  const yTop = cabAt(s, x), H = Math.max(0, yTop - s.gy0), rr = Math.min(s.rr, H * .35), cr = Math.min(.3, H * .08);
  const zg = y => s.gB - s.tumble * (y - s.gy0), yS = yTop - cr - rr, pts = [[zg(s.gy0 - .6), s.gy0 - .6]];
  if (!q) pts.push([zg(lerp(s.gy0, yS, .5)), lerp(s.gy0, yS, .5)]);
  pts.push([zg(yS), yS]);
  const sideTop = pts.length - 1, zc = zg(yS) - rr;
  for (const a of [[35, 65, 90], [45, 90], [90]][q]) pts.push([zc + rr * Math.cos(a * D), yS + rr * Math.sin(a * D)]);
  const edge = pts.length - 1;
  for (const f of q ? [0] : [.55, .2, 0]) pts.push([zc * f, yS + rr + cr * (1 - f * f)]);
  return { pts, sideTop, edge };
}
function cabin(B, s, q) {
  const xs = [], add = (a, b, n) => { for (let k = 0; k <= n; k++) xs.push(lerp(a, b, k / n)); };
  add(s.xR, s.xC, [6, 3, 2][q]); add(s.xC, s.xA, [4, 2, 1][q]); add(s.xA, s.xF, [6, 3, 2][q]);
  for (const w of s.win) xs.push(w[0], w[1]);
  xs.sort((a, b) => a - b);
  const u = []; for (const x of xs) if (!u.length || x - u[u.length - 1] > .05) u.push(x);
  const secs = u.map(x => cabSec(s, x, q)), n = secs[0].pts.length, { sideTop, edge } = secs[0];
  const P = secs.map((q, i) => q.pts.map(p => [u[i], p[1], p[0]]).concat(q.pts.slice(0, n - 1).reverse().map(p => [u[i], p[1], -p[0]])));
  const inWin = x => s.win.some(w => x > w[0] && x < w[1]);
  const mat = (i, j) => {
    const h = j < n - 1 ? j : 2 * n - 3 - j, xm = (u[i] + u[i + 1]) / 2;
    if (h < sideTop) return inWin(xm) ? GLASS : PAINT;
    if (h < edge) return PAINT;
    return (xm > s.xA && xm < s.xF) || (!s.rearCap && xm < s.xC) ? GLASS : PAINT;
  };
  loft(B, P, false, mat, { j: 1, dir: [0, 0, 1] });
  if (s.rearCap) {
    const h = secs[0].pts, poly = h.map(p => [p[0], p[1]]).concat(h.slice(0, n - 1).reverse().map(p => [-p[0], p[1]]));
    flatPoly(B, poly, s.xR, -1, PAINT);
    const yTop = cabAt(s, s.xR), zw = s.gB - s.tumble * (yTop - s.gy0) - 1.1, x = s.xR - .06;
    if (s.type === 'van' || s.type === 'bus') for (const zs of [1, -1]) flatPoly(B, rrect(.35, zw - .5, s.gy0 + 3.4, yTop - 2.2, .6, q ? 1 : 3).map(p => [p[0] * zs, p[1]]), x, -1, GLASS);
    else flatPoly(B, rrect(-zw + .9, zw - .9, s.gy0 + 1.3, yTop - 1.4, .7, q ? 1 : 3), x, -1, GLASS);
  }
}

/* ---------- mirrors, wheel wells and per-type extras ---------- */
function extras(B, s, q) {
  const big = s.type === 'van' || s.type === 'bus' ? 1.35 : 1, xm = s.xF - 1.5 * big, ym = s.gy0 + 1.15 * big, zi = s.gB - .2, zo = s.hz + .45 * big;
  if (q < 2) for (const zs of [1, -1]) {
    const Z = (a, b) => zs > 0 ? [a, b] : [-b, -a];
    B.box(PAINT, xm - .75 * big, xm + .6 * big, ym - .48 * big, ym + .52 * big, ...Z(zi + .9, zo));
    B.box(GLASS, xm - .82 * big, xm - .75 * big, ym - .38 * big, ym + .42 * big, ...Z(zi + 1.05, zo - .15));
    B.box(TRIM, xm - .3, xm + .3, ym - .42 * big, ym - .05, ...Z(zi, zi + .95));
  }
  // dark wheel wells, so you never see through to the other side
  const segs = [10, 5, 3][q];
  for (const xw of s.wx) for (const zs of [1, -1]) {
    const r = s.ar - .06, z0 = (s.hz - 3.3) * zs, z1 = (s.hz - .05) * zs, p = a => [xw + r * Math.cos(a), s.ay + r * Math.sin(a)];
    for (let k = 0; k < segs; k++) {
      const a0 = Math.PI * k / segs, a1 = Math.PI * (k + 1) / segs, [x0, y0] = p(a0), [x1, y1] = p(a1);
      const n0 = [-Math.cos(a0), -Math.sin(a0), 0], n1 = [-Math.cos(a1), -Math.sin(a1), 0];
      B.quad(TRIM, [x0, y0, z0], [x1, y1, z0], [x1, y1, z1], [x0, y0, z1], n0, n1, n1, n0);
      B.tri(TRIM, [xw, s.ay, z0], [x0, y0, z0], [x1, y1, z0], [0, 0, zs], [0, 0, zs], [0, 0, zs]);
    }
    B.flat(TRIM, [[xw - r, s.sill, z0], [xw + r, s.sill, z0], [xw + r, s.ay, z0], [xw - r, s.ay, z0]], [0, 0, zs]);
  }
  const roofX = (s.xA + s.xC) / 2, roofY = cabAt(s, roofX);
  if (s.type === 'taxi') {   // the yellow roof sign, TAXI on both sides in little black squares
    const h0 = roofY + .3, h1 = h0 + 2.5, d = .95; B.box(TRIM, roofX - 1.3, roofX + 1.3, roofY - .2, h0, -3.4, 3.4); B.box(LAMP, roofX - d, roofX + d, h0, h1, -3.5, 3.5, [2.1, 1.35, .12]);
    const F = { T: [7, 2, 2, 2, 2], A: [2, 5, 7, 5, 5], X: [5, 5, 2, 5, 5], I: [2, 2, 2, 2, 2] }, px = .46, py = .37;
    if (!q) for (const sx of [1, -1]) 'TAXI'.split('').forEach((l, i) => F[l].forEach((row, r) => { for (let b = 0; b < 3; b++) if (row >> (2 - b) & 1) { const z = (-3.03 + i * 1.62 + b * px) * -sx, y = h1 - .32 - r * py, x = roofX + sx * (d + .03); B.flat(LAMP, [[x, y, z], [x, y - py, z], [x, y - py, z - px * sx], [x, y, z - px * sx]], [sx, 0, 0], [.01, .01, .01]); } }));
  }
  if (s.type === 'police') {
    B.box(TRIM, roofX - 1.7, roofX + 1.7, roofY - .15, roofY + .2, -5, 5);
    const yb = endSec(s, 1).b.yb, x = s.hx + .25;
    for (const z of [-3.2, 3.2]) B.box(TRIM, x, x + 1.1, yb + .4, yb + 3.6, z - .4, z + .4);
    B.box(TRIM, x + .3, x + 1.2, yb + 2.7, yb + 3.3, -4.4, 4.4); B.box(TRIM, x + .3, x + 1.2, yb + 1, yb + 1.5, -3.6, 3.6);
  }
  if (s.type === 'sports') {
    const yd = bodyAt(s, -s.hx + 2).yt, hw = s.hz - 1.4;
    for (const z of [-5.6, 5.6]) B.box(TRIM, -s.hx + 1.7, -s.hx + 2.5, yd - .4, yd + 1.9, z - .3, z + .3);
    B.box(TRIM, -s.hx + .3, -s.hx + 3.9, yd + 1.9, yd + 2.35, -hw, hw);
    B.box(PAINT, -s.hx + .2, -s.hx + .6, yd + 1.6, yd + 2.45, -hw, hw);
  }
  if (s.bed) {
    const x0 = -s.hx + .5, x1 = s.xR - .5, yb = s.bh - .5, yt = s.bh + 3, zo = s.hz - s.ti - .2, zi = zo - .8;
    for (const zs of [1, -1]) B.box(PAINT, x0, x1, yb, yt, ...(zs > 0 ? [zi, zo] : [-zo, -zi]));
    B.box(PAINT, x0, x0 + .8, yb, yt - .1, -zi, zi); B.box(PAINT, x1 - .7, x1, yb, yt, -zi, zi);
    B.box(TRIM, x0 + .8, x1 - .7, s.bh - .2, s.bh + .3, -zi, zi);
  }
}

/* ---------- public ---------- */
export function buildCar(type, t, q) {
  const s = spec(type, t), B = new Builder(3);
  body(B, s, q); cabin(B, s, q); lamps(B, s, q); extras(B, s, q);
  return B.geometry();
}
// the measures of the cabin, for what is inside it (cockpit.js)
export const cabinInfo = (type, t) => spec(type, t);
// where the lamps and the roof are, for glows and the police light bar
export function carInfo(type, t) {
  const s = spec(type, t), [h0, h1] = lampY(s, 1, s.hl), [t0, t1] = lampY(s, -1, s.tl), hy = (h0 + h1) / 2, ty = (t0 + t1) / 2;
  const hz = (s.hlIn * endSec(s, 1).b.hw + zAt(s, s.hx, hy)) / 2, tz = s.tlIn ? (s.tlIn * endSec(s, -1).b.hw + zAt(s, -s.hx, ty)) / 2 : zAt(s, -s.hx, ty) - 2;
  const roofX = s.type === 'van' || s.type === 'bus' ? s.xA - 3.5 : (s.xA + s.xC) / 2;
  const dy = (s.sill + s.bh) / 2 + .7, dx = (s.wx[0] + s.wx[1]) / 2;
  return { door: [dx, dy, Math.max(...[-4.5, 0, 4.5].flatMap(d => [-.9, 0, .9].map(e => zAt(s, dx + d, dy + e))))], hl: [s.hx + .5, hy, hz], tl: [-s.hx - .5, ty, tz], roofX, roofY: cabAt(s, roofX) };
}

// wheel: groups 0 rubber (tyre and the dark inner barrel), 1 metal (rim, spokes, hub)
export function buildWheel(far) {
  const B = new Builder(2), S = far ? 10 : 20, prof = far ? [[2.5, -1.38], [3.72, -1.42], [3.92, -1.05], [3.92, 1.05], [3.72, 1.42], [2.5, 1.38]] : [[2.5, -1.38], [3.25, -1.46], [3.7, -1.33], [3.9, -.98], [3.92, 0], [3.9, .98], [3.7, 1.33], [3.25, 1.46], [2.5, 1.38]];
  const pn = prof.map((p, i) => { const a = prof[Math.max(0, i - 1)], b = prof[Math.min(prof.length - 1, i + 1)], dr = b[0] - a[0], da = b[1] - a[1], l = Math.hypot(dr, da); return [da / l, -dr / l]; });
  const V = (r, a, th) => [r * Math.cos(th), r * Math.sin(th), a], Nv = (n, th) => [n[0] * Math.cos(th), n[0] * Math.sin(th), n[1]];
  for (let k = 0; k < S; k++) {
    const t0 = k / S * Math.PI * 2, t1 = (k + 1) / S * Math.PI * 2;
    for (let i = 0; i < prof.length - 1; i++) { const [r0, a0] = prof[i], [r1, a1] = prof[i + 1]; B.quad(0, V(r0, a0, t0), V(r0, a0, t1), V(r1, a1, t1), V(r1, a1, t0), Nv(pn[i], t0), Nv(pn[i], t1), Nv(pn[i + 1], t1), Nv(pn[i + 1], t0)); }
    for (const sa of [1, -1]) {
      const na = [0, 0, sa];
      const l0 = [Math.cos(t0) * .29, Math.sin(t0) * .29, .96 * sa], l1 = [Math.cos(t1) * .29, Math.sin(t1) * .29, .96 * sa];
      if (!far) B.quad(1, V(2.52, 1.38 * sa, t0), V(2.52, 1.38 * sa, t1), V(2.05, 1.16 * sa, t1), V(2.05, 1.16 * sa, t0), l0, l1, l1, l0);
      B.tri(far ? 1 : 0, [0, 0, (far ? 1.2 : .55) * sa], V(far ? 2.5 : 2.06, (far ? 1.2 : .55) * sa, t0), V(far ? 2.5 : 2.06, (far ? 1.2 : .55) * sa, t1), na, na, na);
      if (!far) B.tri(1, [0, 0, 1.32 * sa], V(.75, 1.32 * sa, t0), V(.75, 1.32 * sa, t1), na, na, na);
    }
  }
  if (!far) for (const sa of [1, -1]) for (let k = 0; k < 5; k++) {
    const ph = k / 5 * Math.PI * 2 + .3, c = Math.cos(ph), sn = Math.sin(ph), W = (u, v, a) => [u * c - v * sn, u * sn + v * c, a * sa], Wn = (u, v, a) => [u * c - v * sn, u * sn + v * c, a * sa];
    const u0 = .55, u1 = 2.12, v0 = .3, v1 = .22, a0 = .9, a1 = 1.24;
    B.flat(1, [W(u0, -v0, a1), W(u1, -v1, a1), W(u1, v1, a1), W(u0, v0, a1)], Wn(0, 0, 1));
    B.flat(1, [W(u0, -v0, a0), W(u1, -v1, a0), W(u1, -v1, a1), W(u0, -v0, a1)], Wn(0, -1, 0));
    B.flat(1, [W(u0, v0, a0), W(u0, v0, a1), W(u1, v1, a1), W(u1, v1, a0)], Wn(0, 1, 0));
  }
  return B.geometry();
}
