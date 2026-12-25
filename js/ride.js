// Port Solana: getting in and out of cars, for the eyes only (the game itself switches at once). The hero runs to the door,
// it swings open, they sit down inside and it closes behind them; getting out is the same the other way round. The door is cut
// out of the car's own shape, so it fits every type. Nothing here changes who drives, where the car is or how it handles.
import * as THREE from 'three';
import { G, dist, clamp, angDiff } from './core.js';
import { CT, LIGHTMAT } from './vehicles.js';
import { poseAvatar } from './avatars.js';

const ease = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); }, HOLE = new THREE.MeshBasicMaterial({ color: 0x07080a }), LINING = new THREE.MeshStandardMaterial({ color: 0x1b1d21, roughness: .85, side: THREE.BackSide });
const edge = (type, t) => t.l / 2 * t.cab[1] + (type === 'van' ? -1 : 2.6), LEN = 10.6;   // the front edge of the door, and how long it is

/* ---------- cutting the door out ---------- */
// keep the part of a polygon on one side of a plane: axis k, limit v, sign s
function clip(P, k, v, s) { const o = []; for (let i = 0; i < P.length; i++) { const a = P[i], b = P[(i + 1) % P.length], da = (a[k] - v) * s, db = (b[k] - v) * s; if (da >= 0) o.push(a); if (da * db < 0) { const t = da / (da - db); o.push(a.map((x, j) => x + (b[j] - x) * t)); } } return o; }
const DOORS = {};
function doorGeo(c, s) {
  const key = c.type + s; if (DOORS[key]) return DOORS[key]; const t = CT[c.type], g = c.mesh.geometry, p = g.attributes.position, n = g.attributes.normal, q = g.attributes.color, x1 = edge(c.type, t), x0 = x1 - LEN, hw = t.w / 2, y1 = t.top - 1.1, z0 = hw - 4.6, out = [[], [], []], hole = [];
  for (const gr of g.groups) for (let i = gr.start; i < gr.start + gr.count; i += 3) { let P = [0, 1, 2].map(j => { const k = g.index ? g.index.getX(i + j) : i + j; return [p.getX(k), p.getY(k), p.getZ(k), n.getX(k), n.getY(k), n.getZ(k), q.getX(k), q.getY(k), q.getZ(k)]; });
    for (const [k, v, sg] of [[0, x0, 1], [0, x1, -1], [1, 3.4, 1], [1, y1, -1], [2, s * z0, s]]) { P = clip(P, k, v, sg); if (P.length < 3) break; } if (P.length < 3) continue;
    for (let j = 1; j < P.length - 1; j++) for (const v of [P[0], P[j], P[j + 1]]) { out[gr.materialIndex].push(v); if (Math.abs(P[0][2]) <= hw + .1) hole.push(v); } }
  const G3 = new THREE.BufferGeometry(), all = out.flat(), set = (g, L, dz) => { g.setAttribute('position', new THREE.Float32BufferAttribute(L.flatMap(v => [v[0] - (dz ? 0 : x1), v[1], v[2] + (dz ? s * dz : -s * hw)]), 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(L.flatMap(v => [v[3], v[4], v[5]]), 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(L.flatMap(v => [v[6], v[7], v[8]]), 3)); return g; };
  set(G3, all, 0); let at = 0; out.forEach((L, m) => { G3.addGroup(at, L.length, m); at += L.length; }); return DOORS[key] = { d: G3, h: set(new THREE.BufferGeometry(), hole, .1), x1 };
}
function addDoor(r) {
  const c = r.c; if (c.type === 'bus' || c.lod !== 0 || c.dead) return; const D = doorGeo(c, r.s), g = new THREE.Group(), out = c.mesh.material;
  const d = new THREE.Mesh(D.d, out), inn = new THREE.Mesh(D.d, LINING); d.castShadow = true; g.add(d, inn); g.position.set(D.x1, 0, r.s * CT[c.type].w / 2); const h = new THREE.Mesh(D.h, HOLE), all = new THREE.Group(); all.add(g, h); c.mesh.add(all); r.door = g; r.all = all; all.visible = false;
}
const swing = (r, o) => { if (r.door) { if (r.c.decal) r.c.decal.visible = o <= .01; r.all.visible = o > .01; r.door.rotation.y = r.s * o * 1.12; } };

/* ---------- somebody on the way in or out ---------- */
const R = [null, null];   // 0: the hero you play (left door), 1: the partner (right door)
const drop = k => { const r = R[k]; if (r && r.all) { r.c.mesh.remove(r.all); if (r.c.decal) r.c.decal.visible = true; } R[k] = null; };
const at = (c, lx, lz) => { const co = Math.cos(c.a), si = Math.sin(c.a); return [c.x + co * lx - si * lz, c.y + si * lx + co * lz]; };
export function rideIn(k, i, c, x, y, a) { drop(k); if (!c || c.gone || dist(x, y, c.x, c.y) > 85) return; const s = k ? 1 : -1, t = CT[c.type], x1 = edge(c.type, t), p = at(c, x1 - 8.4, s * (t.w / 2 + 4.6)), d = dist(x, y, p[0], p[1]); R[k] = { k, i, c, s, x1, dir: 1, t: 0, x, y, a, run: clamp(d / 125, .06, .5) }; addDoor(R[k]); }
export function rideOut(k, i, c, x, y) { drop(k); if (!c || c.gone || c.dead || dist(x, y, c.x, c.y) > 45 || Math.hypot(c.vx, c.vy) > 60) return; const t = CT[c.type], s = ((x - c.x) * -Math.sin(c.a) + (y - c.y) * Math.cos(c.a)) < 0 ? -1 : 1; R[k] = { k, i, c, s, x1: edge(c.type, t), dir: -1, t: 0 }; addDoor(R[k]); }
export const riding = k => R[k];
export const seatedIn = k => { const r = R[k]; return !r || (r.dir > 0 && r.t - r.run > .4); };   // nobody on the way in any more: they sit
// every frame. On the way in this draws the person; on the way out it says how far they still are from where the game has them
export function rideTick(k, dt, draw) {
  const r = R[k]; if (!r) return null; const c = r.c, hw = CT[c.type].w / 2; r.t += dt; if (c.gone || c.dead || Math.hypot(c.vx, c.vy) > (r.dir > 0 ? 110 : 70)) { drop(k); return null; }
  if (r.dir > 0) {
    const t = r.t - r.run, SIT = .42; swing(r, ease((t + .16) / .2) * (1 - ease((t - SIT) / .17))); if (t > SIT + .18) { drop(k); return null; }
    const p = at(c, r.x1 - 8.4, r.s * (hw + 4.6)); if (t < 0) { const f = r.t / r.run, d = Math.atan2(p[1] - r.y, p[0] - r.x), a = f < .7 ? r.a + angDiff(d, r.a) * ease(f * 3) : d + angDiff(c.a, d) * ease((f - .7) / .3); if (draw) poseAvatar(r.i, r.x + (p[0] - r.x) * f, r.y + (p[1] - r.y) * f, a, 'run', 125, null); return r; }
    const e = ease(t / SIT); if (e < .97 && draw) { const q = at(c, r.x1 - 8.4 + e * .6, r.s * (hw + 4.6 - (hw * .62 + 4.6) * e)); poseAvatar(r.i, q[0], q[1], c.a - r.s * .5 * Math.sin(e * Math.PI), 'idle', 0, { pose: 'sit', ph: 0, w: Math.min(1, e * 1.5), seat: 4.1, quick: .12, scale: 1 - .28 * e }); } return r;
  }
  const OUT = .46, e = ease((r.t - .07) / OUT); swing(r, ease(r.t / .15) * (1 - ease((r.t - OUT - .06) / .2))); if (r.t > OUT + .3) { drop(k); return null; }
  if (e >= 1) return r; const q = at(c, r.x1 - 7.8, r.s * hw * .38); r.e = e; r.from = q; return r;
}
export function rideClear() { drop(0); drop(1); }
