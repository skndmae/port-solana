// Trams on the real rails: the surface rail ways in the map are joined into long lines, and wherever such a line passes at least
// two tram stops a two-car tram shuttles to and fro, standing a few seconds at each stop. (Buses are ordinary traffic, see vehicles.js.)
import * as THREE from 'three';
import { scene, camera } from './gfx.js';
import { G, groundH, player, ppos } from './core.js';
import { sfx } from './audio.js';
import { CD, STOPS } from './city.js';

const TRAMS = [];
const key = (x, y) => Math.round(x / 8) + ',' + Math.round(y / 8);
function chains() {
  const RL = CD.railLines.map(r => { const p = []; for (let i = 0; i < r.length; i += 2) p.push([r[i], r[i + 1]]); return p; }), ends = new Map(), used = new Set(), out = [];
  RL.forEach((p, i) => { for (const [e, pt] of [[0, p[0]], [1, p[p.length - 1]]]) { const k = key(pt[0], pt[1]); let a = ends.get(k); if (!a) ends.set(k, a = []); a.push([i, e]); } });
  // the piece that goes on most straight ahead: a tram cannot turn round on the spot
  const off = (p, e) => { const n = p.length, a = e ? p[n - 1] : p[0]; for (let i = 1; i < n; i++) { const b = e ? p[n - 1 - i] : p[i], l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (l > 4 || i === n - 1) return [(b[0] - a[0]) / (l || 1), (b[1] - a[1]) / (l || 1)]; } return [0, 0]; };
  const grab = (p, e) => { const pt = e ? p[p.length - 1] : p[0], u = off(p, e); let best = null, bc = .5; for (const [j, f] of ends.get(key(pt[0], pt[1])) || []) { if (used.has(j)) continue; const v = off(RL[j], f), c = -(u[0] * v[0] + u[1] * v[1]); if (c > bc) { bc = c; best = [j, f]; } } return best; };
  for (let i = 0; i < RL.length; i++) {
    if (used.has(i)) continue; used.add(i); let pts = RL[i].slice();
    for (let n = grab(pts, 1); n; n = grab(pts, 1)) { used.add(n[0]); const q = RL[n[0]].slice(); if (n[1] === 1) q.reverse(); pts = pts.concat(q.slice(1)); }
    for (let n = grab(pts, 0); n; n = grab(pts, 0)) { used.add(n[0]); const q = RL[n[0]].slice(); if (n[1] === 0) q.reverse(); pts = q.slice(0, -1).concat(pts); }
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
// a carriage stands on two bogies: they give it its middle and its angle, so it swings through a bend and does not jump from one piece of rail to the next
function onRails(L, s) { const a = at(L, s - 48), b = at(L, s + 48); return Math.hypot(b[0] - a[0], b[1] - a[1]) < 40 ? at(L, s) : [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, Math.atan2(b[1] - a[1], b[0] - a[0])]; }
// how much further out its corners reach in a bend than on a straight line
function swing(L, s) { const a = at(L, s - 70), b = at(L, s + 70), m = at(L, s); return Math.hypot((a[0] + b[0]) / 2 - m[0], (a[1] + b[1]) / 2 - m[1]); }
// is somebody (or a car) standing on the rails ahead? How far away, measured from the front of the tram
const HALF = 146, WIDE = 27;
function ahead(t) {
  const look = 60 + t.v * t.v / 300, f = t.s + t.dir * HALF, on = []; let best = 1e9;
  for (let d = 0; d <= look; d += 20) on.push([d, at(t.L, f + t.dir * d)]);
  const live = !(t.skip > 0), test = (x, y, r, sw) => { for (const [d, p] of on) { if (d >= best) break; if (Math.abs(p[0] - x) < 60 && Math.abs(p[1] - y) < 60 && Math.hypot(p[0] - x, p[1] - y) < r + (sw ? swing(t.L, f + t.dir * d) : 0)) { best = d; break; } } };
  if (G.state === 'play') test(ppos().x, ppos().y, player.mode === 'car' ? WIDE + 3 : 29, 1);
  if (live) { for (const c of G.cars) if (!c.gone && c !== player.car && !(c.spot && c._z)) test(c.x, c.y, WIDE); for (const p of G.peds) if (!p.gone && p.mode !== 'ko' && p.mode !== 'sit') test(p.x, p.y, 20); } return best;   // (cars asleep in their bays do not count, and nobody blocks the line for ever)
}
// a tram is solid: you are pushed out of its way, hard if it was moving
function shove(q, ang, hero, v) {
  const o = hero || ppos(), car = o === player.car, r = car ? o.w / 2 : 6, dx = o.x - q[0], dy = o.y - q[1], c = Math.cos(ang), s = Math.sin(ang), lx = dx * c + dy * s, lz = -dx * s + dy * c; if (Math.abs(lx) > 70 + r || Math.abs(lz) > 18 + r) return;
  const pz = 18 + r - Math.abs(lz), px = 70 + r - Math.abs(lx), side = pz < px, k = side ? pz * (Math.sign(lz) || 1) : px * (Math.sign(lx) || 1); o.x += side ? -s * k : c * k; o.y += side ? c * k : s * k; if (o.vx !== undefined) { o.vx *= .6; o.vy *= .6; }
  if (!car && v > 45 && !(player.downT > 0) && !(side && pz < 6)) {   // (brushing along its side only pushes you away)
    player.downT = 1.1; player.vx = (side ? -s * Math.sign(k) : c * Math.sign(k)) * 120; player.vy = (side ? c * Math.sign(k) : s * Math.sign(k)) * 120; sfx('hurt'); }
}
export function tickTransit(dt) {
  const cp = camera.position, night = G.night || 0;
  for (const t of TRAMS) {
    t.skip = (t.skip || 0) - dt; if (t.v > 60) t.held = 0;
    // drive: slow into the next stop in the direction of travel, stand there, turn round at the end of the line
    let nextStop = null; for (const s of t.dir > 0 ? t.stops : [...t.stops].reverse()) if ((s - t.s) * t.dir > 4 && Math.abs(s - t.last) > 4) { nextStop = s; break; }
    const gap = nextStop == null ? (t.dir > 0 ? t.L.len - t.s : t.s) : Math.abs(nextStop - t.s);
    if (t.dwell > 0) { t.dwell -= dt; t.v = 0; if (t.dwell <= 0) t.last = nextStop == null ? t.last : t.last; }
    else { let target = Math.min(120, 20 + gap * .9); if (t.root.visible) { const d = ahead(t); if (d < 1e9) { target = Math.min(target, Math.max(0, (d - 34) * 1.5)); if ((t.bell = (t.bell || 0) - dt) <= 0 && d < 200) { t.bell = 1.7; if ((t.held = (t.held || 0) + 1.7) > 24) { t.held = 0; t.skip = 7; } sfx('tram', Math.max(0, 1 - Math.hypot(t.px - cp.x, t.py - cp.z) / 700)); } } } t.v += Math.max(-300 * dt, Math.min(60 * dt, target - t.v)); t.s += t.dir * t.v * dt;
      if (nextStop != null && gap < 6) { t.dwell = 5 + Math.random() * 3; t.last = nextStop; t.v = 0; t.s = nextStop; }
      if (t.s <= 0 || t.s >= t.L.len) { t.s = Math.max(0, Math.min(t.L.len, t.s)); t.dir = -t.dir; t.dwell = 8; t.v = 0; t.last = -1; } }
    const p = at(t.L, t.s); const vis = Math.hypot(p[0] - cp.x, p[1] - cp.z) < 1700; t.root.visible = vis; t.px = p[0]; t.py = p[1]; if (!vis) continue;
    for (const [car, off] of [[t.car1, 76], [t.car2, -76]]) { const q = onRails(t.L, t.s + off * t.dir); car.position.set(q[0], groundH(q[0], q[1]) + 1, q[1]); car.rotation.y = -q[2]; car.userData.glass.emissiveIntensity = night * .9; if (G.state === 'play' && dt > 0) shove(q, q[2], null, t.v); }
  }
}
export const transitDebug = () => TRAMS.map(t => ({ len: Math.round(t.L.len), stops: t.stops.length, s: Math.round(t.s), pos: at(t.L, t.s), v: Math.round(t.v), dwell: +t.dwell.toFixed(1) }));
