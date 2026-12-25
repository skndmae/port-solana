// Port Solana: places the story builds that are not on the map. The container yard on the harbour quay with its crane and
// Halcyon's site office, Henk's barge, and the dorm kitchen. Everything here is drawn by code and solid (addProp in city.js).
import * as THREE from 'three';
import { G, clamp, dist, signs } from './core.js';
import { K, HK, KERB, addProp } from './city.js';
import { scene, camera, canvasTex, glowTex, tint, mergeGeometries, glow } from './gfx.js';

let sd = 4711; const sr = () => { sd = sd + 0x6D2B79F5 | 0; let t = Math.imul(sd ^ sd >>> 15, 1 | sd); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const hex = h => { const c = new THREE.Color(h); return [c.r, c.g, c.b]; };
// a box in game terms: centre x, y, its foot h0, length, height, width, turned by a, in one colour
function box(x, y, h0, l, h, w, a, col) { const g = new THREE.BoxGeometry(l, h, w); g.rotateY(-a); g.translate(x, h0 + h / 2, y); return tint(g, hex(col)); }
function rod(x0, h0, y0, x1, h1, y1, r, col) { const d = new THREE.Vector3(x1 - x0, h1 - h0, y1 - y0), l = d.length(), g = new THREE.CylinderGeometry(r, r, l, 6); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize())); g.translate((x0 + x1) / 2, (h0 + h1) / 2, (y0 + y1) / 2); return tint(g, hex(col)); }
const rect = (x, y, l, w, a) => { const c = Math.cos(a), s = Math.sin(a), o = []; for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) o.push(x + c * l / 2 * i - s * w / 2 * j, y + s * l / 2 * i + c * w / 2 * j); return o; };
const paint = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .72, metalness: .12 }), lit = new THREE.MeshBasicMaterial({ color: 0xffd9a0, toneMapped: false });
const SETS = [];   // { x, y, r, group }: only drawn when you are near
function place(x, y, r, parts) { const g = new THREE.Group(); for (const p of parts) { p.matrixAutoUpdate = false; p.updateMatrix(); g.add(p); } scene.add(g); SETS.push({ x, y, r, g }); return g; }
export { box, rod, rect, place, hex, SETS };
export const solid = (geos, mat, shadow = true) => { const m = new THREE.Mesh(mergeGeometries(geos.map(g => g.index ? g.toNonIndexed() : g)), mat || paint); m.castShadow = m.receiveShadow = shadow; return m; };

/* ---------- the container yard ---------- */
// its own directions: u along the quay, v from the water to the road
const YA = 1.186, YC = Math.cos(YA), YS = Math.sin(YA), YO = { x: 23200, y: 9950 };
export const yard = (u, v) => ({ x: YO.x + YC * u + YS * v, y: YO.y + YS * u - YC * v, a: YA });
const CL = 12.19 * K, CW = 2.44 * K, CH = 2.6 * HK, COLS = ['#8e3b2c', '#24507a', '#2f6b4a', '#c9762b', '#8b9197', '#d8d3c6', '#7a2f3a', '#1d2f45', '#b8a23a'];
export const YARD = { office: yard(205, -5), door: yard(205, 27), start: yard(-1010, 262), crane: yard(560, -40), a: YA };
{
  const boxes = [], U0 = -1155, DU = 165, rows = [-175, -62, 51, 164];
  rows.forEach((v, r) => { for (let i = 0; i < 15; i++) { const u = U0 + i * DU; if (Math.abs(u - 205) < 120 && r > 0 && r < 3) continue; if ((i * 7 + r * 5) % 11 === 0) continue;   // gaps to slip through, and the square around the office
    const deep = sr() < .78 ? 2 : 1, j = (sr() - .5) * 14; let top = 0; for (let k = 0; k < deep; k++) { const n = 1 + (sr() < .55 ? 1 : 0) + (sr() < .28 ? 1 : 0); top = Math.max(top, n); for (let h = 0; h < n; h++) { const q = yard(u + j + (sr() - .5) * 3, v + (k - (deep - 1) / 2) * (CW + 1.2)); boxes.push([q.x, q.y, h, COLS[sr() * COLS.length | 0]]); } }
    const c = yard(u + j, v); addProp(rect(c.x, c.y, CL + 2, deep * (CW + 1.2), YA), KERB + top * CH); } });
  const rib = canvasTex(256, 64, x => { x.fillStyle = '#d6d6d6'; x.fillRect(0, 0, 256, 64); for (let i = 0; i < 256; i += 8) { x.fillStyle = '#a4a4a4'; x.fillRect(i, 3, 3, 58); x.fillStyle = '#f2f2f2'; x.fillRect(i + 4, 3, 2, 58); } x.fillStyle = '#8b8b8b'; x.fillRect(0, 0, 256, 3); x.fillRect(0, 61, 256, 3); x.fillStyle = 'rgba(90,60,40,.25)'; for (let k = 0; k < 40; k++) x.fillRect(sr() * 256, 30 + sr() * 34, 2 + sr() * 5, 8 + sr() * 12); });
  const door = canvasTex(64, 64, x => { x.fillStyle = '#cfcfcf'; x.fillRect(0, 0, 64, 64); x.fillStyle = '#777'; x.fillRect(31, 2, 2, 60); for (const p of [10, 22, 42, 54]) { x.fillStyle = '#efefef'; x.fillRect(p, 3, 2, 58); x.fillStyle = '#666'; x.fillRect(p - 2, 34, 6, 3); } x.fillStyle = '#8b8b8b'; x.fillRect(0, 0, 64, 2); x.fillRect(0, 62, 64, 2); });
  const mt = t => new THREE.MeshStandardMaterial({ map: t, roughness: .78, metalness: .15 }), E = mt(door), S = mt(rib), T = new THREE.MeshStandardMaterial({ color: 0xb9b9b9, roughness: .85 });
  const im = new THREE.InstancedMesh(new THREE.BoxGeometry(CL, CH - .6, CW), [E, E, T, T, S, S], boxes.length), O = new THREE.Object3D(), c = new THREE.Color(); boxes.forEach(([x, y, h, col], i) => { O.position.set(x, KERB + h * CH + CH / 2, y); O.rotation.set(0, -YA, 0); O.updateMatrix(); im.setMatrixAt(i, O.matrix); im.setColorAt(i, c.set(col)); }); im.castShadow = im.receiveShadow = true; im.frustumCulled = false;
  // concrete under it all, with yellow lines
  const gp = [], p0 = yard(0, -12); gp.push(box(p0.x, p0.y, KERB - .5, 2700, .72, 560, YA, '#8f9294')); for (const v of [-118, -5, 108]) { const q = yard(0, v); gp.push(box(q.x, q.y, KERB + .2, 2500, .1, 1.6, YA, '#d9b52b')); }
  // the crane that spans it: two gates, a beam, a cabin and a container on the hook
  const cr = [], Y = '#e2ad22', cu = 560, H = 27 * HK, leg = (u, v) => { const q = yard(u, v); cr.push(box(q.x, q.y, KERB, 13, H, 13, YA, Y), box(q.x, q.y, KERB, 26, 14, 18, YA, '#3a3f45')); addProp(rect(q.x, q.y, 27, 19, YA), KERB + H); };
  for (const u of [cu - 78, cu + 78]) for (const v of [-292, 226]) leg(u, v);
  for (const v of [-292, 226]) { const q = yard(cu, v); cr.push(box(q.x, q.y, KERB + H * .55, 156, 10, 9, YA, Y), box(q.x, q.y, KERB + H, 180, 16, 14, YA, Y)); }
  for (const u of [cu - 26, cu + 26]) { const q = yard(u, -33); cr.push(box(q.x, q.y, KERB + H + 10, 12, 22, 640, YA, Y)); } { const q = yard(cu, -120), z = yard(cu + 44, -96); cr.push(box(q.x, q.y, KERB + H + 30, 70, 20, 60, YA, '#2f4a66'), box(z.x, z.y, KERB + H - 26, 26, 32, 26, YA, '#dfe5ea'));
    for (const [a, b] of [[-40, -9], [40, -9], [-40, 9], [40, 9]]) { const e = yard(cu + a, -120 + b); cr.push(rod(e.x, KERB + 120, e.y, e.x, KERB + H + 32, e.y, .7, '#22262a')); } cr.push(box(q.x, q.y, KERB + 120, 118, 5, 24, YA, '#3a3f45'), box(q.x, q.y, KERB + 120 - CH, CL, CH, CW, YA, '#1d2f45')); }
  // Halcyon's site office: two white cabins, steps, a lit window
  const of = [], o = YARD.office, OW = 30; of.push(box(o.x, o.y, KERB + 3, 150, 28, OW, YA, '#e9ebec'), box(o.x, o.y, KERB + 28, 154, 3, OW + 4, YA, '#0d1c2b'), box(o.x, o.y, KERB, 150, 3, OW, YA, '#565b60')); const at = (u, v) => yard(205 + u, -5 + v); { const d = at(0, 15.3); of.push(box(d.x, d.y, KERB + 3, 11, 21, .8, YA, '#0d1c2b')); const s = at(0, 19); of.push(box(s.x, s.y, KERB, 15, 2.6, 8, YA, '#7b8086')); for (const u of [-46, 40]) { const w = at(u, 15.2); of.push(box(w.x, w.y, KERB + 12, 36, 13, .5, YA, '#2b3036')); } const k = at(-64, 0); of.push(box(k.x, k.y, KERB + 31, 14, 9, 12, YA, '#c9ced3')); }
  addProp(rect(o.x, o.y, 150, OW, YA), KERB + 31); const wn = solid([-46, 40].map(u => { const w = at(u, 15.6); const g = new THREE.BoxGeometry(33, 10.5, .3); g.rotateY(-YA); g.translate(w.x, KERB + 18.4, w.y); return g; }), lit, false); wn.name = 'lit';
  const nv = { a: YA - Math.PI / 2 }, sg = at(0, 15.9); signs.push({ t: 'HALCYON SITE OFFICE', x: sg.x, y: KERB + 38, z: sg.y, a: nv.a, w: 92, h: 11, bg: '#0d1c2b', fg: '#e9d9a8' }); for (const u of [-36, 36]) { const w = at(u, 14); of.push(box(w.x, w.y, KERB + 30, 2, 9, 2, YA, '#565b60')); }
  // floodlights: tall masts, and the pool each one leaves on the ground at night
  const po = [], pools = []; YARD.lamps = []; for (const u of [-1060, -560, -60, 420, 900, 1240]) for (const v of [-240, 214]) { if (Math.abs(u - cu) < 100) continue; const q = yard(u, v); po.push(rod(q.x, KERB, q.y, q.x, KERB + 150, q.y, 1.6, '#6d747b'), box(q.x, q.y, KERB + 148, 26, 5, 8, YA, '#30353a')); YARD.lamps.push([q.x, KERB + 147, q.y]); addProp(rect(q.x, q.y, 5, 5, YA), KERB + 150);
    const c = yard(u, v * .55), g = new THREE.PlaneGeometry(420, 300); g.rotateX(-Math.PI / 2); g.rotateY(-YA); g.translate(c.x, KERB + .5, c.y); pools.push(g); }
  const pm = new THREE.Mesh(mergeGeometries(pools), new THREE.MeshBasicMaterial({ map: glowTex, color: 0xffd9a0, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false })); pm.renderOrder = 2;
  const c0 = yard(0, 0); YARD.pool = pm; YARD.lit = wn; place(c0.x, c0.y, 4200, [im, solid(gp), solid(cr), solid(of), wn, solid(po), pm]);
}

/* ---------- Henk's barge, the Grietje ---------- */
export const BARGE = { x: 24060, y: 11944, a: .02, quay: { x: 24085, y: 11862 } };
{
  const { x, y, a } = BARGE, L = 460, W = 62, w0 = KERB + .3, c = Math.cos(a), s = Math.sin(a), at = (u, v) => [x + c * u - s * v, y + s * u + c * v];
  // the hull seen from above: blunt stern, round bow
  const sh = new THREE.Shape(), pl = []; pl.push([-L / 2, -W * .36], [-L / 2 + 16, -W / 2], [L / 2 - 90, -W / 2]); for (let i = 1; i <= 8; i++) { const t = i / 8 * Math.PI / 2; pl.push([L / 2 - 90 + Math.sin(t) * 90, -W / 2 * Math.cos(t)]); } for (let i = pl.length - 2; i >= 0; i--) pl.push([pl[i][0], -pl[i][1]]); pl.forEach((p, i) => i ? sh.lineTo(p[0], p[1]) : sh.moveTo(p[0], p[1]));
  const slab = (k, h0, h, col) => { const q = new THREE.Shape(); pl.forEach((p, i) => i ? q.lineTo(p[0] * k, p[1] * k) : q.moveTo(p[0] * k, p[1] * k)); const g = new THREE.ExtrudeGeometry(q, { depth: h, bevelEnabled: false }); g.rotateX(Math.PI / 2); g.translate(0, h0 + h, 0); g.rotateY(-a); g.translate(x, 0, y); return tint(g, hex(col)); };
  const P = [slab(1, w0 - 3, 14, '#16342c'), slab(1.006, w0 + 8.6, 2.4, '#e8e2d0'), slab(.985, w0 + 10, 1.2, '#7c5a3c')], b = (u, v, h0, l, h, w, col) => { const q = at(u, v); P.push(box(q[0], q[1], w0 + h0, l, h, w, a, col)); };
  b(20, 0, 11, 250, 7, 46, '#8c2f28'); for (let i = -4; i <= 4; i++) b(20 + i * 28, 0, 18, 24, 1.6, 48, '#a8392f');   // hatches
  b(-168, 0, 11, 74, 13, 44, '#efe9da'); b(-160, 0, 24, 44, 18, 36, '#efe9da'); b(-160, 0, 42, 52, 2, 42, '#16342c'); b(-206, 0, 11, 8, 6, 40, '#16342c');   // cabin and wheelhouse
  const pot = (u, v, col) => { b(u, v, 11, 8, 4.5, 5, '#b5622f'); for (let k = 0; k < 5; k++) { const q = at(u + (sr() - .5) * 7, v + (sr() - .5) * 4), g = new THREE.SphereGeometry(1.25, 6, 5); g.scale(1, 1.35, 1); g.translate(q[0], w0 + 18.6 + sr() * 1.6, q[1]); P.push(tint(g, hex(col)), rod(q[0], w0 + 15, q[1], q[0], w0 + 18, q[1], .25, '#3f8a45')); } };
  ['#e2353b', '#f3c52e', '#ef6fa6', '#f28a2e', '#e2353b', '#f3c52e'].forEach((col, i) => pot(-122 + i * 9.5, -21, col)); ['#ef6fa6', '#f3c52e', '#e2353b'].forEach((col, i) => pot(-196 + i * 10, -20, col));
  { const m = at(212, 0), f = at(-214, 0); P.push(rod(m[0], w0 + 11, m[1], m[0], w0 + 52, m[1], .8, '#e8e2d0'), rod(f[0], w0 + 11, f[1], f[0] - 5, w0 + 44, f[1], .6, '#e8e2d0')); [['#ae1c28', 2], ['#ffffff', 1], ['#21468b', 0]].forEach(([col, i]) => { const g = new THREE.BoxGeometry(17, 3.4, .3); g.rotateY(-a - .3); g.translate(f[0] - 13, w0 + 34 + i * 3.4, f[1] + 2); P.push(tint(g, hex(col))); }); }
  // ropes to the bollards on the quay
  BARGE.bollards = []; for (const [u, q] of [[-190, -205], [40, 20], [170, 215]]) { const e = at(u, -W / 2 + 2), t = at(q, -W / 2 - 36); P.push(rod(e[0], w0 + 12, e[1], t[0], KERB + 5.5, t[1], .7, '#cdbd94')); const g = new THREE.CylinderGeometry(3, 3.6, 7, 10); g.translate(t[0], KERB + 3.5, t[1]); P.push(tint(g, hex('#2b3036'))); BARGE.bollards.push({ x: t[0], y: t[1] }); }
  const gl = []; for (const [u, v, l, w, h0, h] of [[-160, -18.3, 34, .4, 29, 10], [-160, 18.3, 34, .4, 29, 10], [-137.6, 0, .4, 28, 29, 10], [-168, -22.3, 9, .4, 15, 6], [-186, -22.3, 9, .4, 15, 6], [-150, -22.3, 9, .4, 15, 6]]) { const q = at(u, v), g = new THREE.BoxGeometry(l, h, w); g.rotateY(-a); g.translate(q[0], w0 + h0 + h / 2, q[1]); gl.push(g); }
  const glass = new THREE.Mesh(mergeGeometries(gl), new THREE.MeshStandardMaterial({ color: 0x2a3a44, roughness: .15, metalness: .2, emissive: 0xffb45e, emissiveIntensity: 0 })); BARGE.glass = glass.material;
  addProp(pl.map(([u, v]) => at(u, v)).flat(), w0 + 24); const q = at(-60, -W / 2 - .6); signs.push({ t: 'GRIETJE · ROTTERDAM', x: at(150, -W / 2 - .5)[0], y: w0 + 6.4, z: at(150, -W / 2 - .5)[1], a: a - Math.PI / 2, w: 44, h: 4.6, bg: '#16342c', fg: '#e8e2d0' }); void q;
  place(x, y, 3600, [solid(P), glass]);
}

/* ---------- Voss's welcome party on the open ground by the old harbour office (only there during the job) ---------- */
export const PARTY = { x: 23960, y: 11390, on: false, bulbs: [] };
{
  const { x, y } = PARTY, P = [], W = '#f3f0e8', tent = (cx, cy, s) => { for (const i of [-1, 1]) for (const j of [-1, 1]) P.push(rod(cx + i * s, KERB, cy + j * s, cx + i * s, KERB + 30, cy + j * s, .8, '#c9ccd0')); const g = new THREE.ConeGeometry(s * 1.52, 17, 4, 1, true); g.rotateY(Math.PI / 4); g.translate(cx, KERB + 38, cy); P.push(tint(g, hex(W))); for (const [i, j] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) P.push(box(cx + i * s, cy + j * s, KERB + 26.4, i ? .5 : s * 2, 3.6, i ? s * 2 : .5, 0, W)); };
  tent(x - 130, y - 20, 34); tent(x + 10, y + 34, 34); tent(x + 150, y - 24, 34);
  PARTY.tables = [[-130, -20], [10, 34], [150, -24], [-60, -44], [84, 18], [-190, 40], [70, -52]].map(([u, v]) => { const g = new THREE.CylinderGeometry(4.2, 3, 11.5, 14); g.translate(x + u, KERB + 5.75, y + v); P.push(tint(g, hex(W))); for (let k = 0; k < 4; k++) { const t = k * 1.6 + u, q = new THREE.CylinderGeometry(.6, .35, 2.4, 7); q.translate(x + u + Math.cos(t) * 2.2, KERB + 12.7, y + v + Math.sin(t) * 2.2); P.push(tint(q, hex(k % 2 ? '#f0d98a' : '#c8465a'))); } return { x: x + u, y: y + v }; });
  P.push(box(x + 20, y - 4, KERB, 470, .3, 16, 0, '#8f1d2c'));   // the carpet
  // the model of Solana Bay on its plinth: glass towers where the harbour is now
  P.push(box(x + 236, y - 4, KERB, 26, 9, 40, 0, '#0d1c2b'), box(x + 236, y - 4, KERB + 9, 28, .6, 42, 0, '#e9d9a8')); for (let k = 0; k < 16; k++) P.push(box(x + 227 + (k % 4) * 6, y - 18 + (k >> 2) * 9, KERB + 9.6, 3.2, 2 + ((k * 7) % 5) * 1.7, 3.6, 0, k % 3 ? '#9fc4d6' : '#d9e6ec'));
  // strings of light bulbs between masts
  const ms = [[-240, -78], [-80, -84], [90, -84], [255, -70], [255, 70], [90, 84], [-80, 84], [-240, 78]]; ms.forEach(([u, v], i) => { P.push(rod(x + u, KERB, y + v, x + u, KERB + 48, y + v, .9, '#2b3036')); const [u2, v2] = ms[(i + 1) % ms.length]; for (let k = 0; k < 9; k++) { const t = k / 9, h = KERB + 47 - Math.sin(t * Math.PI) * 9; PARTY.bulbs.push([x + u + (u2 - u) * t, h, y + v + (v2 - v) * t]); } });
  const bm = new THREE.InstancedMesh(new THREE.SphereGeometry(.85, 6, 5), lit, PARTY.bulbs.length), O = new THREE.Object3D(); PARTY.bulbs.forEach((b, i) => { O.position.set(...b); O.updateMatrix(); bm.setMatrixAt(i, O.matrix); }); bm.frustumCulled = false; bm.name = 'lit';
  const pl = [-170, -40, 90, 200].map((u, i) => { const g = new THREE.PlaneGeometry(260, 210); g.rotateX(-Math.PI / 2); g.translate(x + u, KERB + .55 + i * .02, y); return g; }); PARTY.pool = new THREE.Mesh(mergeGeometries(pl), new THREE.MeshBasicMaterial({ map: glowTex, color: 0xffc070, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false })); PARTY.pool.renderOrder = 2;
  PARTY.g = place(x, y, 2600, [solid(P), bm, PARTY.pool]); SETS[SETS.length - 1].on = () => PARTY.on;
}

/* ---------- the shared kitchen in the dorm on Emil-Figge-Straße: a room that is only there during its scenes ---------- */
export const KITCHEN = (() => {
  const o = yard(-1560, 0), { x, y } = o, L = 124, D = 100, H = 31, h0 = KERB + .4, P = [], wall = (w, h, px, ph, py, ry, c) => { const g = new THREE.PlaneGeometry(w, h); g.rotateY(ry); g.translate(x + px, h0 + ph, y + py); P.push(tint(g, hex(c))); }, b = (u, v, h, l, t, w, c, a = 0) => P.push(box(x + u, y + v, h0 + h, l, t, w, a, c));
  // floor, ceiling, four walls that only show from the inside
  { const g = new THREE.PlaneGeometry(L, D); g.rotateX(-Math.PI / 2); g.translate(x, h0, y); P.push(tint(g, hex('#a9a08d'))); for (let i = -5; i <= 5; i++) b(i * 11.3, 0, .02, .35, .06, D, '#8f8674'); for (let i = -4; i <= 4; i++) b(0, i * 11.3, .02, L, .06, .35, '#8f8674'); const c = new THREE.PlaneGeometry(L, D); c.rotateX(Math.PI / 2); c.translate(x, h0 + H, y); P.push(tint(c, hex('#d8d6d0'))); }
  wall(L, H, 0, H / 2, -D / 2, 0, '#dfe0d6'); wall(L, H, 0, H / 2, D / 2, Math.PI, '#dfe0d6'); wall(D, H, -L / 2, H / 2, 0, Math.PI / 2, '#c9d6c4'); wall(D, H, L / 2, H / 2, 0, -Math.PI / 2, '#c9d6c4');
  // the counter along the back wall: cupboards, worktop, sink, and the famous two plates
  for (let i = 0; i < 6; i++) { b(-38 + i * 13, -D / 2 + 5.6, 0, 12.6, 9, 11, i % 2 ? '#e9e7df' : '#dedbd0'); b(-38 + i * 13 + 4.6, -D / 2 + 11.3, 5, .6, 2.6, .4, '#6f767c'); b(-38 + i * 13, -D / 2 + 3.6, 20, 12.6, 8.6, 7, i % 2 ? '#e9e7df' : '#dedbd0'); } b(-5.5, -D / 2 + 5.8, 9, 80, .9, 12.4, '#6b5847');
  b(-31, -D / 2 + 6, 9.85, 12, .25, 8, '#aeb6bd'); b(-31, -D / 2 + 1.6, 10, .7, 5, .7, '#c9d1d7'); b(-31, -D / 2 + 3.4, 14.6, .6, .6, 4, '#c9d1d7');
  b(8, -D / 2 + 6, 9.9, 13, 1.5, 7.4, '#e4e4e0'); for (const u of [4.9, 11.1]) { const g = new THREE.CylinderGeometry(2.4, 2.4, .5, 18); g.translate(x + u, h0 + 11.7, y - D / 2 + 6); P.push(tint(g, hex('#1f2225'))); } { const g = new THREE.CylinderGeometry(2.2, 1.9, 3.2, 14); g.translate(x + 11.1, h0 + 13.5, y - D / 2 + 6); P.push(tint(g, hex('#9c3a32'))); b(15, -D / 2 + 6, 14.4, 4.4, .5, .7, '#2b2f33'); }
  for (const [u, c] of [[-14, '#d9503f'], [-11, '#f2c230'], [-17, '#3f7fb8']]) { const g = new THREE.CylinderGeometry(1.1, .95, 2.4, 10); g.translate(x + u, h0 + 11.1, y - D / 2 + 5); P.push(tint(g, hex(c))); }
  // the shared fridge with everybody's shelf labels, the table, three chairs that do not match, a drying rack
  b(47, -D / 2 + 7, 0, 15, 25, 13, '#eceeee'); b(47, -D / 2 + 13.7, 14.4, 15, .5, .3, '#b9bfc4'); b(41.4, -D / 2 + 14, 16, .7, 7, .7, '#8b9298'); for (const [u, h, c] of [[44, 20, '#ffe66b'], [48.6, 21, '#ff9fb5'], [51, 17.4, '#9fe0ff'], [46, 11, '#ffe66b'], [50.4, 9.6, '#b9f0a8']]) b(u, -D / 2 + 13.75, h, 2.9, 2.9, .2, c, 0);
  b(-36, 6, 7.4, 26, .8, 17, '#b98d5a'); for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) b(-36 + i * 11.6, 6 + j * 7, 0, 1.2, 7.4, 1.2, '#8f6b41'); for (const [u, v, c, s] of [[-54, 6, '#3f7fb8', 1], [-36, 20, '#d9503f', 0], [-20, 2, '#4a4f55', 1]]) { b(u, v, 4.4, 7, .8, 7, c); for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) b(u + i * 3, v + j * 3, 0, .7, 4.4, .7, '#8b9298'); s ? b(u + (u < -36 ? -3.4 : 3.4), v, 5.2, .7, 6, 7, c) : b(u, v + 3.4, 5.2, 7, 6, .7, c); }
  b(-41, 4, 8.2, 6, 1.2, 4.6, '#d9d3c0'); b(-32, 9, 8.2, 3, 2.6, 3, '#e2353b');
  const g = new THREE.Group(), room = new THREE.Mesh(mergeGeometries(P.map(q => q.index ? q.toNonIndexed() : q)), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .85 })); room.receiveShadow = true; g.add(room);
  const pic = (w, h, px, ph, py, ry, tw, th, draw, mat) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat === 'lit' ? new THREE.MeshBasicMaterial({ map: canvasTex(tw, th, draw), toneMapped: false }) : new THREE.MeshStandardMaterial({ map: canvasTex(tw, th, draw), roughness: .9 })); m.position.set(x + px, h0 + ph, y + py); m.rotation.y = ry; g.add(m); return m; };
  // the window: night, the other student tower with its lit rooms, drops on the glass
  const frame = c => { c.fillStyle = '#e9e7df'; for (const q of [[0, 0, 512, 9], [0, 247, 512, 9], [0, 0, 9, 256], [503, 0, 9, 256], [251, 0, 10, 256]]) c.fillRect(...q); };
  const w1 = pic(34, 17, 22, 19.5, D / 2 - .3, Math.PI, 512, 256, c => { const q = c.createLinearGradient(0, 0, 0, 256); q.addColorStop(0, '#0b1230'); q.addColorStop(1, '#2a2c52'); c.fillStyle = q; c.fillRect(0, 0, 512, 256); c.fillStyle = '#171b2e'; c.fillRect(120, 20, 210, 236); c.fillRect(360, 90, 140, 166); for (let j = 0; j < 9; j++) for (let i = 0; i < 8; i++) { if ((i * 5 + j * 3) % 7 < 3) { c.fillStyle = (i + j) % 4 ? '#ffcf80' : '#bcd8ff'; c.fillRect(132 + i * 25, 32 + j * 24, 14, 12); } } c.fillStyle = 'rgba(210,225,255,.5)'; for (let k = 0; k < 150; k++) c.fillRect(sr() * 512, sr() * 256, 1.4, 3 + sr() * 9); c.fillStyle = '#e9e7df'; for (const q2 of [[0, 0, 512, 9], [0, 247, 512, 9], [0, 0, 9, 256], [503, 0, 9, 256], [251, 0, 10, 256]]) c.fillRect(...q2); }, 'lit');
  const w2 = pic(34, 17, -62 + .3, 19.5, 4, Math.PI / 2, 512, 256, c => { const q = c.createLinearGradient(0, 0, 0, 256); q.addColorStop(0, '#0b1230'); q.addColorStop(1, '#2a2c52'); c.fillStyle = q; c.fillRect(0, 0, 512, 256); for (let k = 0; k < 60; k++) { c.fillStyle = k % 3 ? '#ffcf80' : '#bcd8ff'; c.fillRect(sr() * 512, 190 + sr() * 50, 3, 3); } c.fillStyle = 'rgba(210,225,255,.5)'; for (let k = 0; k < 150; k++) c.fillRect(sr() * 512, sr() * 256, 1.4, 3 + sr() * 9); c.fillStyle = '#e9e7df'; for (const q2 of [[0, 0, 512, 9], [0, 247, 512, 9], [0, 0, 9, 256], [503, 0, 9, 256], [251, 0, 10, 256]]) c.fillRect(...q2); }, 'lit');
  pic(16.5, 22, L / 2 - .3, 17.5, -14, -Math.PI / 2, 300, 400, c => { c.fillStyle = '#fffdf4'; c.fillRect(0, 0, 300, 400); c.fillStyle = '#c0392b'; c.font = '900 40px Outfit, Arial'; c.textAlign = 'center'; c.fillText('PUTZPLAN', 150, 54); c.fillStyle = '#222'; c.font = '700 24px Outfit, Arial'; ['Mo   Juno', 'Di   Juno', 'Mi   Juno?', 'Do   niemand', 'Fr   JUNO!!', 'Sa   Party', 'So   Reue'].forEach((t, i) => { c.textAlign = 'left'; c.fillText(t, 52, 110 + i * 40); }); });
  pic(9, 9, 48.4, 6.6, -D / 2 + 14, 0, 200, 200, c => { c.fillStyle = '#ffe66b'; c.fillRect(0, 0, 200, 200); c.fillStyle = '#333'; c.font = '800 27px Outfit, Arial'; c.textAlign = 'center'; ['WER', 'HAT MEINEN', 'JOGHURT', 'GEGESSEN?'].forEach((t, i) => c.fillText(t, 100, 50 + i * 38)); });
  // the same two windows by day: a pale sky, the tower across the way, trees, and snow on everything in winter
  const DAY = {}, dayPic = (k, snow) => DAY[k + snow] || (DAY[k + snow] = canvasTex(512, 256, c => { const q = c.createLinearGradient(0, 0, 0, 256); q.addColorStop(0, snow ? '#b9c6d2' : '#8fbfe6'); q.addColorStop(1, snow ? '#e8edf1' : '#dcebf5'); c.fillStyle = q; c.fillRect(0, 0, 512, 256); const far = snow ? '#c3ccd4' : '#a9bccb'; c.fillStyle = far; for (let i = 0; i < 16; i++) { const h = 26 + (i * 37 % 44); c.fillRect(i * 34 - 6, 222 - h, 30, h); }
    if (k) { for (const [bx0, by, bw, col, cols] of [[120, 24, 210, '#cfc8ba', 8], [360, 92, 140, '#b9a48e', 5]]) { c.fillStyle = col; c.fillRect(bx0, by, bw, 256 - by); if (snow) { c.fillStyle = '#fff'; c.fillRect(bx0 - 3, by - 4, bw + 6, 7); } for (let j = 0; j * 24 + by + 12 < 240; j++) for (let i = 0; i < cols; i++) { c.fillStyle = (i * 5 + j * 3) % 7 < 2 ? '#e8d9a8' : '#64798a'; c.fillRect(bx0 + 12 + i * 25, by + 12 + j * 24, 14, 12); } } }
    c.fillStyle = snow ? '#f4f7f9' : '#7fa05e'; c.fillRect(0, 222, 512, 34); for (let i = 0; i < 9; i++) { const tx = 24 + i * 58 + (i * 23 % 17), th = 50 + (i * 31 % 30); c.strokeStyle = '#4a3d33'; c.lineWidth = 3; c.beginPath(); c.moveTo(tx, 232); c.lineTo(tx, 232 - th); c.stroke(); if (snow) { c.lineWidth = 1.4; for (let b2 = 0; b2 < 7; b2++) { const y1 = 232 - th * (.45 + b2 * .08), d = (b2 % 2 ? 1 : -1) * (15 - b2); c.beginPath(); c.moveTo(tx, y1); c.lineTo(tx + d, y1 - 11); c.stroke(); } } else { c.fillStyle = '#5d8a4a'; c.beginPath(); c.arc(tx, 232 - th, 17, 0, 7); c.fill(); } } frame(c); })), night = [w1.material.map, w2.material.map];
  g.visible = false; scene.add(g); const at = (u, v) => ({ x: x + u, y: y + v });
  const win = (h, snow) => { const day = h > 7.6 && h < (snow ? 16.4 : 20); w1.material.map = day ? dayPic(1, snow ? 1 : 0) : night[0]; w2.material.map = day ? dayPic(0, snow ? 1 : 0) : night[1]; w1.material.needsUpdate = w2.material.needsUpdate = true; };
  return { x, y, g, win, box: [x - 57, y - 38, x + 57, y + 45], me: at(2, -6), pal: at(-15, -8), mae: { ...at(9, -29), a: Math.PI / 2 }, third: { ...at(29, -20), a: 2.4 } };
})();

/* ---------- inside Halcyon's site office: the desk, the coffee machine, the server, and the model of the whole plan ---------- */
export const OFFICE = (() => {
  const { x, y } = KITCHEN, L = 118, D = 74, H = 28, h0 = KERB + .4, P = [], wall = (w, px, py, ry, c) => { const g = new THREE.PlaneGeometry(w, H); g.rotateY(ry); g.translate(x + px, h0 + H / 2, y + py); P.push(tint(g, hex(c))); }, b = (u, v, h, l, t, w, c, a = 0) => P.push(box(x + u, y + v, h0 + h, l, t, w, a, c)), cyl = (u, v, h, r, t, c, r2) => { const g = new THREE.CylinderGeometry(r2 ?? r, r, t, 14); g.translate(x + u, h0 + h + t / 2, y + v); P.push(tint(g, hex(c))); };
  { const g = new THREE.PlaneGeometry(L, D); g.rotateX(-Math.PI / 2); g.translate(x, h0, y); P.push(tint(g, hex('#6d7378'))); const c = new THREE.PlaneGeometry(L, D); c.rotateX(Math.PI / 2); c.translate(x, h0 + H, y); P.push(tint(c, hex('#cfd3d6'))); }
  wall(L, 0, -D / 2, 0, '#b4bcc3'); wall(L, 0, D / 2, Math.PI, '#b4bcc3'); wall(D, -L / 2, 0, Math.PI / 2, '#a8b1b9'); wall(D, L / 2, 0, -Math.PI / 2, '#a8b1b9'); b(0, -D / 2 + .3, 0, L, 1.4, .5, '#0d1c2b');
  // the desk with a screen, the coffee machine right next to the server
  b(-34, -D / 2 + 9, 7.6, 40, 1, 15, '#e9ebec'); for (const u of [-52, -16]) b(u, -D / 2 + 9, 0, 1.2, 7.6, 13, '#2b3036'); b(-38, -D / 2 + 5, 9.6, 17, 10, .8, '#15181c'); b(-38, -D / 2 + 5, 8.6, 5, 1.4, 4, '#15181c'); b(-38, -D / 2 + 12, 8.6, 12, .5, 4, '#2b3036'); cyl(-22, -D / 2 + 11, 8.6, 1, 2.3, '#f3f0e8'); b(-34, -D / 2 + 25, 4.6, 8, 1, 8, '#2b3036'); cyl(-34, -D / 2 + 25, 0, .8, 4.6, '#6f767c'); b(-34, -D / 2 + 29, 5.4, 8, 8, 1, '#2b3036');
  b(-3, -D / 2 + 7, 0, 13, 9, 11, '#8b9298'); b(-3, -D / 2 + 6, 9, 8, 8, 8, '#1b1e22'); b(-3, -D / 2 + 10.2, 9.4, 4, .5, 2.6, '#aeb6bd'); cyl(-3, -D / 2 + 10.4, 9.9, .9, 2, '#c8465a'); b(13, -D / 2 + 7, 0, 13, 22, 11, '#1b1e22'); for (let i = 0; i < 7; i++) b(13, -D / 2 + 12.6, 2 + i * 2.7, 11.6, 2, .3, '#2f353b');
  // the model on its table: the harbour, Phoenix West, and one red flag in the middle of the city
  const mv = 28; b(36, -12 + mv, 0, 44, 8.6, 30, '#0d1c2b'); b(36, -12 + mv, 8.6, 46, .7, 32, '#e9d9a8'); b(36, -12 + mv, 9.3, 43, .5, 29, '#7d9a72'); b(19, -20 + mv, 9.8, 5, .12, 12, '#4f9fc4'); b(26, -25 + mv, 9.8, 16, .12, 3, '#4f9fc4');
  for (let i = 0; i < 46; i++) { const u = 16 + sr() * 40, v = -25 + sr() * 26; if ((u < 24 && v < -13) || (v < -22 && u < 36) || Math.hypot(u - 37, v + 12) < 5) continue; const gl = (u < 32 && v < -16) || (u > 40 && v > -7); b(u, v + mv, 9.8, 1.7 + sr() * 1.8, gl ? 2.4 + sr() * 4 : .9 + sr() * 1.2, 1.7 + sr() * 1.8, gl ? '#a8d0e2' : '#ded8ca'); }
  b(37, -12 + mv, 9.8, 3.2, 7.4, 3.2, '#b9e0ef'); b(37, -14.6 + mv, 9.8, .25, 8, .25, '#e8e2d0'); b(35.4, -14.6 + mv, 15.6, 3, 1.9, .15, '#d8232f');
  b(50, -D / 2 + 5, 0, 11, 17, 8, '#a9b0b6'); for (const h of [1, 6.6, 12.2]) b(50, -D / 2 + 9.2, h, 10, 4.8, .3, '#bcc3c8');
  const g = new THREE.Group(), room = new THREE.Mesh(mergeGeometries(P.map(q => q.index ? q.toNonIndexed() : q)), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .8 })); room.receiveShadow = true; g.add(room);
  const pic = (w, h, px, ph, py, ry, tw, th, draw, lt) => { const t = canvasTex(tw, th, draw), m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), lt ? new THREE.MeshBasicMaterial({ map: t, toneMapped: false }) : new THREE.MeshStandardMaterial({ map: t, roughness: .9 })); m.position.set(x + px, h0 + ph, y + py); m.rotation.y = ry; g.add(m); };
  pic(15.6, 8.6, -38, 14.9, -D / 2 + 5.5, 0, 320, 180, c => { c.fillStyle = '#0d1c2b'; c.fillRect(0, 0, 320, 180); c.fillStyle = '#7ee08a'; c.font = '700 15px monospace'; ['> connect 10.0.4.7', '> user: admin', '> password: admin', '> welcome :)', '> copy /SECRET ...'].forEach((s, i) => c.fillText(s, 14, 30 + i * 26)); c.fillStyle = '#e9d9a8'; c.fillRect(14, 156, 210, 9); }, true);
  pic(1.2, 17, 17.4, 11, -D / 2 + 12.95, 0, 8, 128, c => { c.fillStyle = '#111'; c.fillRect(0, 0, 8, 128); for (let i = 0; i < 24; i++) { c.fillStyle = ['#4dff7a', '#4dff7a', '#ffb020', '#3fa9ff'][i * 7 % 4]; c.fillRect(1, 3 + i * 5.2, 6, 2.6); } }, true);
  pic(46, 19.5, 30, 18, D / 2 - .4, Math.PI, 800, 340, c => { const q = c.createLinearGradient(0, 0, 0, 340); q.addColorStop(0, '#f6b98a'); q.addColorStop(.55, '#f7dcc0'); q.addColorStop(.56, '#5aa3c2'); q.addColorStop(1, '#2b6f92'); c.fillStyle = q; c.fillRect(0, 0, 800, 340); for (let i = 0; i < 15; i++) { const h = 60 + (i * 37 % 100); c.fillStyle = i % 2 ? 'rgba(230,245,252,.95)' : 'rgba(190,222,236,.95)'; c.fillRect(250 + i * 36, 192 - h, 28, h); } c.fillStyle = '#0d1c2b'; c.font = '900 62px Outfit, Arial'; c.fillText('SOLANA BAY', 26, 74); c.font = '600 24px Outfit, Arial'; c.fillText('Phase 1   Phase 2   Phase 3', 30, 112); });
  g.visible = false; scene.add(g); const at = (u, v) => ({ x: x + u, y: y + v });
  return { x, y, g, box: [x - 55, y - 33, x + 55, y + 33], me: at(7, 7), pal: at(-6, -13), mae: null, third: null };
})();

/* ---------- every frame: what is near is drawn, and the lamps burn at night ---------- */
export function setsTick() {
  const cx = camera.position.x, cz = camera.position.z; for (const s of SETS) s.g.visible = dist(cx, cz, s.x, s.y) < s.r && (!s.on || s.on());
  const n = clamp(G.night * 1.3, 0, 1); YARD.pool.material.opacity = n * .34; PARTY.pool.material.opacity = n * .5; YARD.lit.material.color.setHex(n > .3 ? 0xffd9a0 : 0x5c6a74); BARGE.glass.emissiveIntensity = n * 1.7;
  if (PARTY.on && n > .05) for (let i = 0; i < PARTY.bulbs.length; i += 2) { const b = PARTY.bulbs[i]; glow(b[0], b[1], b[2], .8 * n, .6 * n, .32 * n); }
  if (n > .2) for (const l of YARD.lamps) if (dist(cx, cz, l[0], l[2]) < 1500) glow(l[0], l[1], l[2], 1 * n, .85 * n, .6 * n, true);
}
