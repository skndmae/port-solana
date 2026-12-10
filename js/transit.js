// Trams on the real rails: the surface rail ways in the map are joined into long lines, and wherever such a line passes at least
// two tram stops a two-car tram shuttles to and fro, standing a few seconds at each stop. (Buses are ordinary traffic, see vehicles.js.)
import * as THREE from 'three';
import { scene, camera } from './gfx.js';
import { G, groundH } from './core.js';
import { CD, STOPS } from './city.js';

const TRAMS = [];
const key = (x, y) => Math.round(x / 8) + ',' + Math.round(y / 8);
function chains() {
  const RL = CD.railLines.map(r => { const p = []; for (let i = 0; i < r.length; i += 2) p.push([r[i], r[i + 1]]); return p; }), ends = new Map(), used = new Set(), out = [];
  RL.forEach((p, i) => { for (const [e, pt] of [[0, p[0]], [1, p[p.length - 1]]]) { const k = key(pt[0], pt[1]); let a = ends.get(k); if (!a) ends.set(k, a = []); a.push([i, e]); } });
  const grab = (pt) => { for (const [j, e] of ends.get(key(pt[0], pt[1])) || []) if (!used.has(j)) return [j, e]; return null; };
  for (let i = 0; i < RL.length; i++) {
    if (used.has(i)) continue; used.add(i); let pts = RL[i].slice();
    for (let n = grab(pts[pts.length - 1]); n; n = grab(pts[pts.length - 1])) { used.add(n[0]); const q = RL[n[0]].slice(); if (n[1] === 1) q.reverse(); pts = pts.concat(q.slice(1)); }
    for (let n = grab(pts[0]); n; n = grab(pts[0])) { used.add(n[0]); const q = RL[n[0]].slice(); if (n[1] === 0) q.reverse(); pts = q.slice(0, -1).concat(pts); }
    out.push(pts);
  }
  return out;
}
// arc length along a chain, and the point and heading at a given length
function prep(pts) { const cum = [0]; for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1])); return { pts, cum, len: cum[cum.length - 1] }; }
function at(L, s) {
  s = Math.max(0, Math.min(L.len, s)); let lo = 0, hi = L.cum.length - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (L.cum[m] <= s) lo = m; else hi = m; }
  const a = L.pts[lo], b = L.pts[hi], t = (s - L.cum[lo]) / Math.max(1e-6, L.cum[hi] - L.cum[lo]); return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, Math.atan2(b[1] - a[1], b[0] - a[0])];
}
function body(len, w, h) {
  const g = new THREE.Group(), paint = new THREE.MeshStandardMaterial({ color: 0xf0c020, roughness: .45, metalness: .2 }), glass = new THREE.MeshStandardMaterial({ color: 0x1a2a38, roughness: .15, metalness: .5, emissive: 0xffd48a, emissiveIntensity: 0 }), roof = new THREE.MeshStandardMaterial({ color: 0x9aa3ab, roughness: .6 });
  const b = new THREE.Mesh(new THREE.BoxGeometry(len, h * .62, w), paint); b.position.y = h * .31 + 8; const win = new THREE.Mesh(new THREE.BoxGeometry(len * .94, h * .3, w + .6), glass); win.position.y = h * .62 + 8 + h * .1;
  const r = new THREE.Mesh(new THREE.BoxGeometry(len * .98, h * .08, w * .86), roof); r.position.y = h * .93 + 8; const skirt = new THREE.Mesh(new THREE.BoxGeometry(len, 5, w * .96), new THREE.MeshStandardMaterial({ color: 0x2b3036, roughness: .8 })); skirt.position.y = 5;
  for (const m of [b, win, r, skirt]) { m.castShadow = false; g.add(m); } g.userData.glass = glass; return g;
}
export function initTransit() {
  if (TRAMS.length) return; const tramStops = STOPS.filter(s => s.k === 1);
  const cs = chains().map(prep).filter(L => L.len > 1500).map(L => ({ L, near: tramStops.map(s => { let best = 1e9, bs = 0; for (let i = 0; i < L.pts.length; i++) { const d = Math.hypot(L.pts[i][0] - s.x, L.pts[i][1] - s.y); if (d < best) { best = d; bs = L.cum[i]; } } return best < 45 ? bs : -1; }).filter(v => v >= 0).sort((a, b) => a - b) })).filter(c => c.near.length >= 2);
  cs.sort((a, b) => b.near.length - a.near.length); for (const c of cs.slice(0, 8)) {
    const car1 = body(140, 25, 36), car2 = body(140, 25, 36), root = new THREE.Group(); root.add(car1, car2); root.visible = false; scene.add(root);
    TRAMS.push({ L: c.L, stops: c.near, s: c.near[0] + Math.random() * (c.near[c.near.length - 1] - c.near[0]), dir: Math.random() < .5 ? 1 : -1, v: 0, dwell: 0, last: -1, root, car1, car2 });
  }
}
export function tickTransit(dt) {
  const cp = camera.position, night = G.night || 0;
  for (const t of TRAMS) {
    // drive: slow into the next stop in the direction of travel, stand there, turn round at the end of the line
    let nextStop = null; for (const s of t.dir > 0 ? t.stops : [...t.stops].reverse()) if ((s - t.s) * t.dir > 4 && Math.abs(s - t.last) > 4) { nextStop = s; break; }
    const gap = nextStop == null ? (t.dir > 0 ? t.L.len - t.s : t.s) : Math.abs(nextStop - t.s);
    if (t.dwell > 0) { t.dwell -= dt; t.v = 0; if (t.dwell <= 0) t.last = nextStop == null ? t.last : t.last; }
    else { const target = Math.min(120, 20 + gap * .9); t.v += Math.max(-220 * dt, Math.min(60 * dt, target - t.v)); t.s += t.dir * t.v * dt;
      if (nextStop != null && gap < 6) { t.dwell = 5 + Math.random() * 3; t.last = nextStop; t.v = 0; t.s = nextStop; }
      if (t.s <= 0 || t.s >= t.L.len) { t.s = Math.max(0, Math.min(t.L.len, t.s)); t.dir = -t.dir; t.dwell = 8; t.v = 0; t.last = -1; } }
    const p = at(t.L, t.s); const vis = Math.hypot(p[0] - cp.x, p[1] - cp.z) < 1700; t.root.visible = vis; if (!vis) continue;
    for (const [car, off] of [[t.car1, 76], [t.car2, -76]]) { const q = at(t.L, t.s + off * t.dir * -1 * -1); car.position.set(q[0], groundH(q[0], q[1]) + 1, q[1]); car.rotation.y = -q[2]; car.userData.glass.emissiveIntensity = night * .9; }
  }
}
export const transitDebug = () => TRAMS.map(t => ({ len: Math.round(t.L.len), stops: t.stops.length, s: Math.round(t.s), pos: at(t.L, t.s), v: Math.round(t.v), dwell: +t.dwell.toFixed(1) }));
