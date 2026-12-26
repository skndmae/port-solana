// Port Solana: rooms you can walk around in, and other places with a floor of their own (the deck of the Florianturm, a
// staircase). While one is open, city.js asks it first how high the floor is, what is solid and what hides you. A room is
// built the first time somebody goes in. The rooms stand far out on the quay, each inside its own black box.
//   addRoom(name, { x, y, h0, L, W, H, exit, modes, build(kit, z) }): u runs along x, v along y, both from the middle
//   solids { u, v, l, w, a, top }: boxes nobody walks through (top: how high, to hide behind) · rounds { u, v, r, top }
//   modes { name: { sky, ground, hemi, sunC, sun, lamps, amb ... } }: the same room by day, at night, during a party
import * as THREE from 'three';
import { G, player, camS, clamp, dist } from './core.js';
import { INN, KERB } from './city.js';
import { scene, camera, canvasTex, tint, mergeGeometries, roomLight, streamCity, glowTex } from './gfx.js';
import { C as PAL } from './love.js';

export const ROOMS = {};
const hex = h => { const c = new THREE.Color(h); return [c.r, c.g, c.b]; }, sgn = v => v < 0 ? -1 : 1;
export function addRoom(name, o) {
  const z = ROOMS[name] = {
    name, x: 0, y: 0, h0: KERB + .4, L: 200, W: 160, H: 44, far: 105, indoor: true, solids: [], rounds: [], doors: {}, modes: {}, mode: null, g: null, exit: null,
    has(x, y) { return Math.abs(x - z.x) < z.L / 2 + 70 && Math.abs(y - z.y) < z.W / 2 + 70; },
    floor() { return z.h0; },
    // keep somebody of radius r inside, and out of the furniture
    push(x, y, r) {
      let u = x - z.x, v = y - z.y; const u0 = u, v0 = v;
      for (let k = 0; k < 3; k++) {
        if (z.ring) { const d = Math.hypot(u, v) || 1, t = clamp(d, z.ring[0] + r, z.ring[1] - r); u *= t / d; v *= t / d; } else { u = clamp(u, r - z.L / 2, z.L / 2 - r); v = clamp(v, r - z.W / 2, z.W / 2 - r); }
        for (const s of z.solids) { if (s.off) continue; const c = Math.cos(s.a || 0), n = Math.sin(s.a || 0), dx = u - s.u, dy = v - s.v, hx = s.l / 2 + r, hy = s.w / 2 + r; let a = dx * c + dy * n, b = -dx * n + dy * c; if (Math.abs(a) >= hx || Math.abs(b) >= hy) continue; if (hx - Math.abs(a) < hy - Math.abs(b)) a = sgn(a) * hx; else b = sgn(b) * hy; u = s.u + a * c - b * n; v = s.v + a * n + b * c; }
        for (const s of z.rounds) { const dx = u - s.u, dy = v - s.v, d = Math.hypot(dx, dy) || 1e-3, m = s.r + r; if (d < m) { u += dx / d * (m - d); v += dy / d * (m - d); } }
      }
      return Math.abs(u - u0) + Math.abs(v - v0) > 1e-5 ? [u - u0, v - v0] : null;
    },
    at(x, y) { const u = x - z.x, v = y - z.y; for (const s of z.solids) { if (s.off) continue; const c = Math.cos(s.a || 0), n = Math.sin(s.a || 0), dx = u - s.u, dy = v - s.v; if (Math.abs(dx * c + dy * n) < s.l / 2 && Math.abs(-dx * n + dy * c) < s.w / 2) return s; } for (const s of z.rounds) if (Math.hypot(u - s.u, v - s.v) < s.r) return s; return null; },
    solid(x, y, h) { const s = z.at(x, y); return !!s && !s.glass && h < z.h0 + s.top + 1; },
    block(x, y) { const s = z.at(x, y); return !!s && !s.glass && s.top >= 12; },
    p(u, v, a) { return { x: z.x + u, y: z.y + v, a: a || 0 }; },
    ...o };
  return z;
}

/* ---------- building one ---------- */
const PAINT = () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .78, metalness: .04 });
export const flat = o => new THREE.MeshBasicMaterial({ toneMapped: false, ...o });
// what walls and floors are made of: how many units one picture covers, and the picture (grey: the piece's own colour goes over it)
let sd = 77; const sr = () => { sd = sd + 0x6D2B79F5 | 0; let t = Math.imul(sd ^ sd >>> 15, 1 | sd); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const g8 = v => `rgb(${v},${v},${v})`;
const SKIN = {
  brick: [52, 52, c => { c.fillStyle = g8(150); c.fillRect(0, 0, 256, 256); for (let j = 0; j < 16; j++) for (let i = -1; i < 6; i++) { c.fillStyle = g8(196 + sr() * 58 | 0); c.fillRect(i * 43 + (j % 2 ? 21 : 0) + 2, j * 16 + 2, 39, 12); if (sr() < .3) { c.fillStyle = 'rgba(40,30,30,.16)'; c.fillRect(i * 43 + (j % 2 ? 21 : 0) + 2 + sr() * 20, j * 16 + 3, 14, 8); } } }],
  planks: [84, 84, c => { for (let i = 0; i < 8; i++) { const v = 205 + sr() * 45; c.fillStyle = g8(v | 0); c.fillRect(i * 32, 0, 32, 256); for (let k = 0; k < 26; k++) { c.fillStyle = `rgba(60,40,30,${.03 + sr() * .07})`; c.fillRect(i * 32 + sr() * 30, sr() * 256, 1 + sr() * 1.6, 30 + sr() * 120); } c.fillStyle = 'rgba(20,12,10,.75)'; c.fillRect(i * 32, 0, 1.6, 256); c.fillRect(i * 32, (i * 97) % 256, 32, 1.6); } }],
  concrete: [130, 130, c => { c.fillStyle = g8(226); c.fillRect(0, 0, 256, 256); for (let k = 0; k < 420; k++) { c.fillStyle = `rgba(${sr() < .5 ? '40,38,36' : '255,255,255'},${.02 + sr() * .06})`; const s = 3 + sr() * 34; c.beginPath(); c.arc(sr() * 256, sr() * 256, s, 0, 7); c.fill(); } c.strokeStyle = 'rgba(40,36,34,.4)'; c.lineWidth = 1.4; c.strokeRect(0, 0, 256, 256); c.beginPath(); c.moveTo(40, 0); for (let i = 0; i < 9; i++) c.lineTo(40 + i * 12 + sr() * 14, i * 30); c.lineWidth = .7; c.stroke(); }],
  tiles: [44, 44, c => { c.fillStyle = g8(150); c.fillRect(0, 0, 256, 256); for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) { c.fillStyle = g8(224 + sr() * 30 | 0); c.fillRect(i * 64 + 1.5, j * 64 + 1.5, 61, 61); } }],
  paper: [40, 40, c => { c.fillStyle = g8(208); c.fillRect(0, 0, 256, 256); c.strokeStyle = 'rgba(255,255,255,.55)'; c.lineWidth = 7; c.lineCap = 'round'; for (const [x, y] of [[64, 128], [192, 256], [192, 0]]) { const b = (x, y, a, l, n) => { const u = x + Math.cos(a) * l, v = y + Math.sin(a) * l; c.beginPath(); c.moveTo(x, y); c.lineTo(u, v); c.stroke(); if (n) { b(u, v, a - .55, l * .72, n - 1); b(u, v, a + .55, l * .72, n - 1); } }; b(x, y + 62, -Math.PI / 2, 40, 3); } }],
  steel: [90, 90, c => { c.fillStyle = g8(220); c.fillRect(0, 0, 256, 256); for (let i = 0; i < 256; i += 32) { c.fillStyle = g8(168); c.fillRect(i, 0, 5, 256); c.fillStyle = g8(248); c.fillRect(i + 5, 0, 3, 256); } for (let k = 0; k < 60; k++) { c.fillStyle = `rgba(90,50,30,${.04 + sr() * .12})`; c.fillRect(sr() * 256, sr() * 200, 2 + sr() * 6, 20 + sr() * 90); } }] };
const skinT = {}; const skin = n => skinT[n] || (skinT[n] = (() => { const t = canvasTex(256, 256, SKIN[n][2]); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; return t; })());
function kit(z) {
  const P = [], S = {}, E = { front: [], back: [], left: [], right: [], top: [] }, h0 = z.h0, g = z.g; let cur = P; const add = (q, col) => { q = q.index ? q.toNonIndexed() : q; if (!q.attributes.normal) q.computeVertexNormals(); q.deleteAttribute('uv'); cur.push(tint(q, hex(col))); return q; };
  // a flat piece made of something (see SKIN): w and h say how often the picture fits on it
  const clad = (q, w, h, col, tx) => { if (!tx) return add(q, col); const u = q.attributes.uv, [a, b] = SKIN[tx]; for (let i = 0; i < u.count; i++) u.setXY(i, u.getX(i) * w / a, u.getY(i) * h / b); q = q.toNonIndexed(); (S[tx] || (S[tx] = [])).push(tint(q, hex(col))); return q; };
  const K1 = {
    P, S, E, add, z,
    // doors, pillars and beams on one wall: they vanish while the camera looks in from behind that wall. on() without a name: back to normal
    on(side) { cur = side ? E[side] : P; return K1; },
    // a box: middle u, v, foot h, length, height, width. solid: people walk round it
    box(u, v, h, l, t, w, col, a = 0, solid) { const q = new THREE.BoxGeometry(l, t, w); q.rotateY(-a); q.translate(z.x + u, h0 + h + t / 2, z.y + v); add(q, col); if (solid) z.solids.push({ u, v, l, w, a, top: h + t }); return K1; },
    cyl(u, v, h, r, t, col, r2, n = 16, solid) { const q = new THREE.CylinderGeometry(r2 ?? r, r, t, n); q.translate(z.x + u, h0 + h + t / 2, z.y + v); add(q, col); if (solid) z.rounds.push({ u, v, r: Math.max(r, r2 ?? r), top: h + t }); return K1; },
    ball(u, v, h, r, col, sy = 1, n = 10) { const q = new THREE.SphereGeometry(r, n, Math.max(6, n * .7 | 0)); q.scale(1, sy, 1); q.translate(z.x + u, h0 + h, z.y + v); add(q, col); return K1; },
    rod(u0, v0, a0, u1, v1, a1, r, col, n = 6) { const d = new THREE.Vector3(u1 - u0, a1 - a0, v1 - v0), l = d.length(), q = new THREE.CylinderGeometry(r, r, l, n); q.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize())); q.translate(z.x + (u0 + u1) / 2, h0 + (a0 + a1) / 2, z.y + (v0 + v1) / 2); add(q, col); return K1; },
    // a wall that only shows from one side (ry: 0 looks along +v, PI/2 along +u), in squares small enough to take light
    wall(w, h, u, ph, v, ry, col, tx, s = 14) { const q = new THREE.PlaneGeometry(w, h, Math.max(1, Math.round(w / s)), Math.max(1, Math.round(h / s))); q.rotateY(ry); q.translate(z.x + u, h0 + ph, z.y + v); clad(q, w, h, col, tx); return K1; },
    floor(l, w, u, v, h, col, tx, s = 14) { const q = new THREE.PlaneGeometry(l, w, Math.max(1, Math.round(l / s)), Math.max(1, Math.round(w / s))); q.rotateX(-Math.PI / 2); q.translate(z.x + u, h0 + h, z.y + v); clad(q, l, w, col, tx); return K1; },
    ceil(l, w, u, v, h, col, tx, s = 18) { const q = new THREE.PlaneGeometry(l, w, Math.max(1, Math.round(l / s)), Math.max(1, Math.round(w / s))); q.rotateX(Math.PI / 2); q.translate(z.x + u, h0 + h, z.y + v); clad(q, l, w, col, tx); return K1; },
    // the shell: floor, ceiling and four walls seen from the inside
    shell(c) { const { L, W, H } = z; K1.floor(L, W, 0, 0, 0, c.floor, c.floorT); if (c.ceil) K1.ceil(L, W, 0, 0, H, c.ceil, c.ceilT); K1.wall(L, H, 0, H / 2, -W / 2, 0, c.back || c.wall, c.wallT); K1.wall(L, H, 0, H / 2, W / 2, Math.PI, c.front || c.wall, c.wallT); K1.wall(W, H, -L / 2, H / 2, 0, Math.PI / 2, c.left || c.wall, c.wallT); K1.wall(W, H, L / 2, H / 2, 0, -Math.PI / 2, c.right || c.wall, c.wallT); return K1; },
    // a picture on the wall, a sign, a screen. lit: it glows by itself
    pic(w, h, u, ph, v, ry, tw, th, draw, o = {}) { const t = canvasTex(tw, th, draw), m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), o.lit ? flat({ map: t, transparent: !!o.clear, depthWrite: !o.clear, blending: o.add ? THREE.AdditiveBlending : THREE.NormalBlending, color: o.col || 0xffffff }) : new THREE.MeshStandardMaterial({ map: t, roughness: .85, transparent: !!o.clear })); m.position.set(z.x + u, h0 + ph, z.y + v); m.rotation.set(o.rx || 0, ry, 0, 'YXZ'); if (o.lit) { m.material.fog = false; m.userData.lit = 1; } g.add(m); return m; },
    // light lying on a floor or a wall: a soft round glow
    pool(u, v, h, r, col, k = .5, r2, o = {}) { const m = new THREE.Mesh(new THREE.PlaneGeometry(r * 2, (r2 || r) * 2), flat({ map: glowTex, color: col, transparent: true, opacity: k, blending: THREE.AdditiveBlending, depthWrite: false, fog: false })); m.position.set(z.x + u, h0 + h, z.y + v); if (o.ry !== undefined) m.rotation.y = o.ry; else m.rotation.x = -Math.PI / 2; m.renderOrder = 3; m.userData.k = k; g.add(m); return m; },
    mesh(geo, mat, u = 0, h = 0, v = 0) { const m = new THREE.Mesh(geo, mat); m.position.set(z.x + u, h0 + h, z.y + v); g.add(m); return m; },
    glass(l, h, w, u, ph, v, a = 0, k = .16) { const m = new THREE.Mesh(new THREE.BoxGeometry(l, h, w), GLASS(k)); m.position.set(z.x + u, h0 + ph + h / 2, z.y + v); m.rotation.y = -a; m.renderOrder = 4; g.add(m); z.solids.push({ u, v, l, w, a, top: ph + h, glass: 1 }); return m; },
    at: (u, v, a) => z.p(u, v, a) };
  return K1;
}
const GLASS = k => new THREE.MeshStandardMaterial({ color: 0xbfe2ea, transparent: true, opacity: k, roughness: .08, metalness: .1, depthWrite: false });
// light painted into the colours of a room: every corner takes what the lamps of this mode throw at it
function bake(z, m) { for (const q of z.geos) bakeOne(z, m, q); }
function bakeOne(z, m, q) {
  const p = q.attributes.position, n = q.attributes.normal, a = q.userData.alb, c = q.attributes.color.array, A = hex(m.amb || '#ffffff').map(v => v * (m.ambK ?? 1)), L = (m.lamps || []).map(l => ({ x: z.x + l[0], y: z.y + l[1], h: z.h0 + l[2], c: hex(l[3]), k: l[4], r2: l[5] * l[5] }));
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), h = p.getY(i), y = p.getZ(i), nx = n.getX(i), nh = n.getY(i), ny = n.getZ(i); let r = A[0], g = A[1], b = A[2];
    for (const l of L) { const dx = l.x - x, dh = l.h - h, dy = l.y - y, d2 = dx * dx + dh * dh + dy * dy, d = Math.sqrt(d2) || 1, f = l.k * Math.max(0, .22 + .78 * (dx * nx + dh * nh + dy * ny) / d) / (1 + d2 / l.r2); r += l.c[0] * f; g += l.c[1] * f; b += l.c[2] * f; }
    c[i * 3] = a[i * 3] * r; c[i * 3 + 1] = a[i * 3 + 1] * g; c[i * 3 + 2] = a[i * 3 + 2] * b; }
  q.attributes.color.needsUpdate = true;
}
function build(z) {
  z.g = new THREE.Group(); z.g.name = 'room-' + z.name; const k = kit(z); z.build(k, z); z.geos = []; const put = (L, mat, cast) => { const q = mergeGeometries(L); q.userData.alb = q.attributes.color.array.slice(); z.geos.push(q); const m = new THREE.Mesh(q, mat); m.receiveShadow = true; m.castShadow = cast; z.g.add(m); return m; }; z.sides = {}; for (const e in k.E) if (k.E[e].length) z.sides[e] = put(k.E[e], PAINT(), false); if (k.P.length) put(k.P, z.mat || PAINT(), !z.noShadow); for (const n in k.S) { const m = PAINT(); m.map = skin(n); if (n === 'tiles') m.roughness = .35; put(k.S[n], m, false); }
  if (z.indoor) { const bx = new THREE.Mesh(new THREE.BoxGeometry(z.L + 420, z.H + 300, z.W + 420), new THREE.MeshBasicMaterial({ color: z.dark || 0x050508, side: THREE.BackSide, fog: false })); bx.position.set(z.x, z.h0 - .12 + (z.H + 300) / 2, z.y); z.g.add(bx); }   // nothing of the world outside
  z.g.visible = false; scene.add(z.g); z.kit = k;
}

/* ---------- going in and out ---------- */
const black = document.querySelector('#black');
// the picture goes black at once and comes back slowly
export function blink(ms = 260) { black.classList.add('now', 'on'); clearTimeout(blink.t); blink.t = setTimeout(() => { if (G.cut && G.cut.wait > 0) return; black.classList.remove('now'); if (!(G.cut && G.cut.black)) black.classList.remove('on'); }, ms); }
export const inRoom = n => !!INN.z && (n === undefined || INN.z.name === n);
export function setMode(m) { const z = INN.z; if (!z || !m || z.mode === m) return; z.mode = m; if (z.geos.length && z.modes[m] && !z.raw) bake(z, z.modes[m]); if (z.onMode) z.onMode(m); }
function shut() { const z = INN.z; if (!z) return; INN.z = null; z.g.visible = false; if (z.onShut) z.onShut(z); }
export function closeRoom() { shut(); }   // (without coming out anywhere: you are being moved somewhere else)
export function place(p) {
  player.x = p.x; player.y = p.y; player.a = p.a || 0; player.vx = player.vy = 0; player.moving = false; camS.yaw = player.a; camS.lookT = 0; const c = Math.cos(player.a), s = Math.sin(player.a); camS.x = p.x - c * 40; camS.z = p.y - s * 40;
  if (PAL.on) { PAL.inCar = false; PAL.car = null; PAL.x = p.x - c * 12 - s * 11; PAL.y = p.y - s * 12 + c * 11; }
}
export function goIn(name, door, mode) {
  const z = ROOMS[name]; if (!z) return; const was = INN.z; if (!z.g) build(z);
  if (was !== z) { if (was) shut(); INN.z = z; z.g.visible = true; z.mode = null; if (z.onOpen) z.onOpen(z); }
  setMode(mode || z.mode || Object.keys(z.modes)[0]);
  if (!z.has(player.x, player.y) || (door && door.go)) { const d = door || z.doors.main || { u: 0, v: 0, a: 0 }; place(z.p(d.u, d.v, d.a)); blink(); }
  const q = z.push(player.x, player.y, 7); if (q) { player.x += q[0]; player.y += q[1]; } camS.y = z.floor(player.x, player.y) + 30;
}
export function goOut(to) {
  const z = INN.z; if (!z) return; shut(); let p = to || z.out || z.exit; z.out = null; if (typeof p === 'function') p = p(); if (!p) return; place(p); camS.y = KERB + 30; streamCity(p.x, p.y, true); G.needPopulate = true; blink();
}
// a step of a job says where it happens: zone (a room), door (where you appear in it; go: every time), mode (its light), out (where you
// will come out again)
export function roomStep(st) { const n = typeof st.zone === 'function' ? st.zone() : st.zone; if (n) { goIn(n, typeof st.door === 'function' ? st.door() : st.door, st.mode); if (st.out) INN.z.out = st.out; } else if (INN.z && !st.stay) goOut(st.out); }
// every frame: the light of the room you are in, and whatever moves in it
export function roomsTick(raw) {
  const z = INN.z; if (way && !(z && z.indoor)) { way = false; for (const p of G.peds) p.vh = false; } if (!z) return; const m = z.modes[z.mode], s = z.sides; if (s) { const u = camera.position.x - z.x, v = camera.position.z - z.y, h = camera.position.y - z.h0, see = (k, ok) => { if (s[k]) s[k].visible = ok; }; see('left', u > 2 - z.L / 2); see('right', u < z.L / 2 - 2); see('back', v > 2 - z.W / 2); see('front', v < z.W / 2 - 2); see('top', h < z.H - 6); }
  if (z.tick) z.tick(z, G.T, raw, m); if (m && z.indoor) { roomLight(m, m.spots ? m.spots(G.T, z) : null); inWay(); }
}
// in a room the camera is never far away: whoever steps between it and you is left out for as long as he stands there
let way = false;
function inWay() {
  const c = camera.position, on = G.state === 'play' && !G.cam, dx = player.x - c.x, dy = player.y - c.z, l2 = dx * dx + dy * dy || 1; if (!on && !way) return; way = on;
  for (const p of G.peds) { if (p.gone || Math.abs(p.x - c.x) > 90 || Math.abs(p.y - c.z) > 90) continue; const t = ((p.x - c.x) * dx + (p.y - c.z) * dy) / l2; p.vh = on && t > -.3 && t < .86 && (dist(p.x, p.y, c.x, c.z) < (p.vh ? 21 : 17) || (t > 0 && Math.hypot(c.x + dx * t - p.x, c.z + dy * t - p.y) < (p.vh ? 9 : 6.5) && t < .8)); }
}
// a plan of the room for the little map, in the world's own directions (c is turned and scaled already)
export function roomPlan(c) {
  const z = INN.z, W = '#8b95a1'; c.fillStyle = '#39424c'; if (z.ring) { c.beginPath(); c.arc(z.x, z.y, z.ring[1], 0, 7); c.arc(z.x, z.y, z.ring[0], 0, 7, true); c.fill(); } else { c.fillRect(z.x - z.L / 2, z.y - z.W / 2, z.L, z.W); c.strokeStyle = W; c.lineWidth = 5; c.strokeRect(z.x - z.L / 2, z.y - z.W / 2, z.L, z.W); }
  for (const s of z.solids) { if (s.off) continue; c.save(); c.translate(z.x + s.u, z.y + s.v); c.rotate(s.a || 0); c.fillStyle = s.glass ? '#7fb3c4' : W; const l = Math.max(3, s.l), w = Math.max(3, s.w); c.fillRect(-l / 2, -w / 2, l, w); c.restore(); }
  c.fillStyle = W; for (const s of z.rounds) { c.beginPath(); c.arc(z.x + s.u, z.y + s.v, s.r, 0, 7); c.fill(); }
}
