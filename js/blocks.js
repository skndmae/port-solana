// Port Solana: the building blocks of story missions. The cast (story people with fixed faces), cars the story drives,
// and the kinds of steps a mission can be made of: photo, tail, catch, defend, race, sneak, and enemies who hunt your car.
import * as THREE from 'three';
import { G, player, ez, ppos, dist, clamp, lerp, angDiff, rnd, pick, clear, onFoot, pushOut, groundH, TAU, INN } from './core.js';
import { lanePt, linePt, nearestRoad, nearestWalk, WN, buildingAt } from './city.js';
import { scene, camera, renderer, renderFrame, glow, MK } from './gfx.js';
import { AV } from './avatars.js';
import { HEROES } from './people.js';
import { makeCar, removeCar, toTraffic, seenByCam, syncCars } from './vehicles.js';
import { makePed, say, fleeFrom } from './people.js';
import { pinModel, unpinModels } from './crowd.js';
import { roadLegs, circuit } from './gps.js';
import { sight } from './crime.js';
import { subtitle, big } from './game.js';
import { sfx } from './audio.js';
import { goOut } from './rooms.js';
import { hooks } from './story.js';
export const THINGS = { put: null, clear: null };   // blocks2.js fills this in (it needs this file first)
const thing = (...a) => THINGS.put && THINGS.put(...a), thingsClear = () => THINGS.clear && THINGS.clear();

/* ---------- the cast ---------- */
// one letter per speaker. m: the body from assets/people. (B Mae, C Pia, J Juan, M you and P your partner have their own models)
export const WHO = {
  I: { n: 'Ilka', full: 'Ilka Sommer', m: 'Female_Adult_13', shirt: '#4b4f55', hair: '#d9b45c', long: true },
  U: { n: 'Juno', full: 'Juno Albers', m: 'Female_Adult_12', shirt: '#22262b', hair: '#3b1f1a', long: true, sc: .97 },
  R: { n: 'Rafi', full: 'Rafi Demir', m: 'Male_Adult_17', shirt: '#2b4f9c', hair: '#111111' },
  F: { n: 'Felix', full: 'Felix Crane', m: 'Male_Adult_08', shirt: '#9cc3ea', hair: '#3b2416' },
  T: { n: 'Tank', full: 'Torben Krüger', m: 'Business_Male_04', shirt: '#3b3f3a', hair: '#e0ac85', sc: 1.1 },
  L: { n: 'Lio', full: 'Lio', m: 'Male_Adult_11', shirt: '#2a2a28', hair: '#b0442a' },
  O: { n: 'Councillor Brehm', full: 'Councillor Brehm', m: 'Business_Male_07', shirt: '#e8e8ee', hair: '#e7e2dc' },
  H: { n: 'Man in the grey suit', full: 'The man from Halcyon', m: 'Business_Male_03', shirt: '#33403a', hair: '#1b1210' },
  K: { n: 'Herr Pohl', full: 'Herr Pohl', m: 'Male_Adult_14', shirt: '#8a8f86', hair: '#5a3e2b' },
  A: { n: 'Abuelita', full: 'Abuelita Carmen', m: 'Abuelita', shirt: '#dfe2dc', hair: '#e7e2dc', sc: .9 },
  N: { n: 'Kommissar Brandt', full: 'Ralf Brandt', m: 'Male_Adult_03', shirt: '#4a4a4c', hair: '#b9b4ac' },
  S: { n: 'Scooter thief', full: 'One of Felix\'s boys', m: 'Male_Adult_20', shirt: '#4a3430', hair: '#7a4a22' },
  V: { get n() { return G.st && G.st.flag.voss ? 'Voss' : 'Unknown number'; }, full: 'Sabine Voss', m: 'Business_Female_02', shirt: '#5a1f24', hair: '#d9c08a', long: true },
  D: { n: 'Henk', full: 'Henk van Dijk', m: 'Gardener_Male_01', shirt: '#4a3a2a', hair: '#4a4038' },
  j: { n: 'Jens Kessel', full: 'Jens Kessel', m: 'Construction_Male_07', shirt: '#e8602a', hair: '#e8602a', sc: 1.05 },
  k: { n: 'Jan Kessel', full: 'Jan Kessel', m: 'Construction_Male_07', shirt: '#e8602a', hair: '#e8602a', sc: 1.05 },
  W: { n: 'Head waiter', full: 'The head waiter', m: 'Business_Male_06', shirt: '#f2f2f2', hair: '#1d1712' },
  E: { n: 'Frau Aydin', full: 'Frau Aydin', m: 'Female_Adult_02', shirt: '#c9d2c4', hair: '#4a3324' },
  e: { n: 'Herr Nowak', full: 'Herr Nowak', m: 'Male_Adult_14', shirt: '#8a8f86', hair: '#5a3e2b' },
  Y: { n: 'Man with the locks', full: 'Halcyon\'s locksmith', m: 'Construction_Male_02', shirt: '#24508a', hair: '#e8e8e8' },
  l: { n: 'Building inspector', full: 'The city\'s building inspector', m: 'Male_Adult_13', shirt: '#2a2d33', hair: '#a5562f' },
  Z: { n: 'Officer', full: 'An officer', m: 'Police_Male_02', shirt: '#22305a', hair: '#141826' },
  z: { n: 'Officer', full: 'An officer', m: 'Police_Female_01', shirt: '#22305a', hair: '#141826' },
  // chapter 4
  q: { n: 'Zora', full: 'Zora Okafor', m: 'Female_Party_02', shirt: '#4a4048', hair: '#2a1a14', long: true },
  x: { n: 'Man from Halcyon Records', full: 'Kai Winter', m: 'Male_Adult_09', shirt: '#2f3238', hair: '#1a1512', long: true },
  o: { n: 'Madame Odile', full: 'Madame Odile', m: 'Female_Adult_11', shirt: '#3a2a22', hair: '#17110e' },
  s: { n: 'Schmitz', full: 'Schmitz from Hörde', m: 'Wood_Male_01', shirt: '#9fb8bf', hair: '#cdbfa0' },
  y: { n: 'Officer Pütz', full: 'Officer Pütz', m: 'Police_Male_03', shirt: '#22305a', hair: '#141826' },
  w: { n: 'Officer Lange', full: 'Officer Lange', m: 'Police_Female_02', shirt: '#22305a', hair: '#141826' },
  c: { n: 'Man with the red tie', full: 'Herr Klein from Halcyon', m: 'Business_Male_01', shirt: '#1d1f24', hair: '#17110e' },
  d: { n: 'Man with the blue tie', full: 'Herr Gross from Halcyon', m: 'Business_Male_02', shirt: '#2a2f3c', hair: '#121212' },
  // chapter 5
  b: { n: 'Herr Dombrowski', full: 'Herr Dombrowski, archive and night shift', m: 'Male_Adult_05', shirt: '#d9c9a4', hair: '#4a4440' },
  r: { n: 'Father Anselm', full: 'Father Anselm', m: 'Business_Male_05', shirt: '#17181c', hair: '#1a1512' },
  f: { n: 'Groundskeeper', full: 'The man who cuts the grass', m: 'Construction_Male_05', shirt: '#24508a', hair: '#e8e8e8' },
  h: { n: 'Bus driver', full: 'A driver of the 440', m: 'Male_Adult_07', shirt: '#3a4248', hair: '#2a1c16' },
  n: { n: 'Somebody on the phone', m: 'Male_Adult_03' },
  p: { get n() { return hooks.pal() + ' on the phone'; }, m: '' },
  G: { n: 'Guard', m: 'Security_Male_01', shirt: '#3a3d42', hair: '#3b3b3b' },
  g: { n: 'Guard', m: 'Security_Female_01', shirt: '#17191c', hair: '#17191c' },
};
const TOUGH = ['Male_Adult_20', 'Male_Adult_11', 'Business_Male_01', 'Male_Adult_02'];
export const CAST = {};   // letter (or any key) -> the person in the world
// put someone somewhere: creates them the first time, moves them after that
export function put(key, x, y, a, pm, o = {}) {
  const w = { ...(WHO[o.as || key] || {}), ...o }, q = clear({ x, y }, 5); let p = CAST[key];
  if (!p || p.gone) { p = CAST[key] = makePed(q.x, q.y, { mode: 'story', pin: w.m, role: w.n, shirt: w.shirt || '#444444', hair: w.hair || '#222222', long: !!w.long, sleeves: true, shorts: false, umb: false, sc: w.sc || 1, pers: 'calm', key }); p.gun = false; p.hp = 100; G.peds.push(p); }
  pinModel(w.m); Object.assign(p, { x: q.x, y: q.y, px: q.x, py: q.y, mode: 'story', pm: pm || 'idle', brain: o.brain || null, home: a }); if (a !== undefined) p.a = p.ha = a; return p;
}
export const cast = key => CAST[key] && !CAST[key].gone ? CAST[key] : null;
export function away(key, walk) { const p = CAST[key]; delete CAST[key]; if (!p || p.gone) return; if (walk) { p.mode = 'return'; p.brain = null; p.spd = 20; } else p.gone = true; }
export function clearCast(walk) { for (const k in CAST) away(k, walk); }
export const face = (p, q) => { if (p && q) p.a = Math.atan2(q.y - p.y, q.x - p.x); };
// whoever attacks in this step or the next two is loaded before he comes
export function soon(steps) { for (const s of steps) if (s && (s.waves || s.m)) for (const n of [].concat(s.m || TOUGH)) if (typeof n === 'string') pinModel(n); }
export function preload(keys) { const keep = new Set((keys || []).map(k => WHO[k] && WHO[k].m).filter(Boolean)); unpinModels(keep); for (const m of keep) pinModel(m); }
// walk somewhere, then do something
export function walkTo(p, x, y, v, done) { p.pm = v > 60 ? 'run' : 'walk'; p.brain = (p, dt) => { const dx = x - p.x, dy = y - p.y, d = Math.hypot(dx, dy); if (d < 3) { p.brain = null; p.pm = 'idle'; if (done) done(p); return; } const s = Math.min(d, v * dt); p.x += dx / d * s; p.y += dy / d * s; p.a = Math.atan2(dy, dx); p.ph += dt * v * .2; const r = pushOut(p.x, p.y, 5); if (r) { p.x += r[0]; p.y += r[1]; } }; }

/* ---------- cars of the story ---------- */
export const VEH = {};
export function veh(key, type, x, y, a, col, name) {
  dropVeh(key); for (const c of G.cars) if (!c.gone && c !== player.car && dist(c.x, c.y, x, y) < 46) removeCar(c);
  const c = VEH[key] = makeCar(type, x, y, a, col); if (name) c.name = name; c.keep = true; c.driver = null; G.cars.push(c); return c;
}
export function dropVeh(key, gone) { const c = VEH[key]; delete VEH[key]; if (!c || c.gone) return; c.keep = false; c.onHit = null; if (gone && c !== player.car) { removeCar(c); return; } if (c.driver === 'story') { c.brain = null; toTraffic(c); } }
export function clearVeh() { for (const k in VEH) dropVeh(k); }
// a smooth line to drive along: down the lanes of the given roads, corners rounded
export function drivePath(legs, x, y) {
  const raw = []; const q = [0, 0, 0];
  for (const l of legs) { const n = Math.max(1, Math.round(l.e.len / 26)); for (let i = 0; i <= n; i++) { lanePt(l.e, l.dir, 0, clamp(l.e.len * i / n, 0, l.e.len), q); const z = raw[raw.length - 1]; if (!z || dist(z[0], z[1], q[0], q[1]) > 8) raw.push([q[0], q[1]]); } }
  if (x !== undefined) { let bi = 0, bd = 1e18; for (let i = 0; i < Math.min(raw.length, 60); i++) { const d = dist(raw[i][0], raw[i][1], x, y); if (d < bd) { bd = d; bi = i; } } raw.splice(0, bi); }
  for (let k = 0; k < 3; k++) for (let i = 1; i < raw.length - 1; i++) { raw[i][0] = raw[i][0] * .5 + (raw[i - 1][0] + raw[i + 1][0]) * .25; raw[i][1] = raw[i][1] * .5 + (raw[i - 1][1] + raw[i + 1][1]) * .25; }
  for (const q of raw) { const r = pushOut(q[0], q[1], 13); if (r) { q[0] += r[0]; q[1] += r[1]; } }   // keep the line off kerb corners and house walls
  const cum = [0]; for (let i = 1; i < raw.length; i++) cum.push(cum[i - 1] + dist(raw[i][0], raw[i][1], raw[i - 1][0], raw[i - 1][1]));
  return { p: raw, cum, len: cum[cum.length - 1] || 0 };
}
export function routePath(x, y, tx, ty) { const l = roadLegs(x, y, tx, ty, e => e.drive && e.cls <= 4); return l && l.length ? drivePath(l, x, y) : null; }
// how far along a path something is, searching near where it was last time
export function along(P, x, y, i0) { let bi = i0, bd = 1e18; for (let i = Math.max(0, i0 - 6); i < Math.min(P.p.length, i0 + 40); i++) { const d = dist(P.p[i][0], P.p[i][1], x, y); if (d < bd) { bd = d; bi = i; } } return [bi, P.cum[bi], bd]; }
// arcade driver: follows a path as fast as the corners allow, steers round others, backs out when stuck. Returns true at the end
export function driveAlong(c, dt, P, vmax, o = {}) {
  c.inp.acc = null; c.inp.rv = 0; c.inp.h = 0; const sp = Math.hypot(c.vx, c.vy), a = along(P, c.x, c.y, c.pi || 0); c.pi = a[0]; c.ps = a[1];
  if (P.len - a[1] < 40) { c.inp.t = 0; c.inp.b = o.roll ? 0 : 1; c.inp.s = 0; return true; }
  // the speed the bends ahead allow
  let v = vmax; const n = P.p.length, far = 60 + sp * 1.1;
  for (let i = a[0] + 1; i < n - 2 && P.cum[i] - a[1] < far; i += 1) { const A = P.p[i - 1], B = P.p[i], C = P.p[i + 1], h = Math.abs(angDiff(Math.atan2(C[1] - B[1], C[0] - B[0]), Math.atan2(B[1] - A[1], B[0] - A[0]))), ds = Math.max(8, (P.cum[i + 1] - P.cum[i - 1]) / 2); if (h < .03) continue; const vc = Math.max(70, Math.sqrt((o.grip || 190) * ds / h)); v = Math.min(v, Math.sqrt(vc * vc + 2 * 300 * Math.max(0, P.cum[i] - a[1] - 20))); }
  let L = clamp(26 + sp * .3, 30, 130), j = a[0]; while (j < n - 1 && P.cum[j] - a[1] < L) j++; let tx = P.p[j][0], ty = P.p[j][1];
  // somebody in the way: pass on the side with more room
  const ca = Math.cos(c.a), sa = Math.sin(c.a); let sw = 0;
  for (const q of G.cars) { if (q === c || q.gone || (o.ram && q === player.car)) continue; const dx = q.x - c.x, dy = q.y - c.y, al = dx * ca + dy * sa, la = -dx * sa + dy * ca, w = (c.w + q.w) / 2 + 5; if (al < 4 || al > 50 + sp * .7 || Math.abs(la) > w) continue; const closing = sp - ((q.vx || 0) * ca + (q.vy || 0) * sa); if (closing < 5) continue; sw = (la > 0 ? -1 : 1) * (w - Math.abs(la) + 4); if (al < 60) v = Math.min(v, Math.max(60, sp * .8)); break; }
  if (o.care) for (const p of G.peds) { const dx = p.x - c.x, dy = p.y - c.y, al = dx * ca + dy * sa, la = -dx * sa + dy * ca; if (al > 5 && al < 40 + sp * .5 && Math.abs(la) < 13 && p.mode !== 'ko') { v = Math.min(v, 34); if (sw === 0) sw = (la > 0 ? -1 : 1) * 9; } }
  c.sw = lerp(c.sw || 0, sw, .12); tx += -sa * c.sw; ty += ca * c.sw;
  const dA = angDiff(Math.atan2(ty - c.y, tx - c.x), c.a); let s = clamp(dA * 2.4, -1, 1), t = sp < v ? 1 : 0, b = sp > v + 14 ? clamp((sp - v) / 90, .2, 1) : 0; if (Math.abs(dA) > 1.2 && sp > 120) { t = 0; b = .8; }
  // stuck: back out, and if nobody is looking, simply get past it
  if (c.revT > 0) { c.revT -= dt; t = 0; b = 1; s = -s; c.inp.rv = 1; } else if (sp < 22) { c.stT = (c.stT || 0) + dt; if (c.stT > 1.1) { c.stT = 0; c.revT = .8; c.stN = (c.stN || 0) + 1; if (c.stN > 1 && !seenByCam(c.x, c.y)) { const k = Math.min(n - 1, c.pi + 4), z = P.p[k], y = P.p[Math.min(n - 1, k + 1)]; c.x = z[0]; c.y = z[1]; c.a = Math.atan2(y[1] - z[1], y[0] - z[0]); c.vx = Math.cos(c.a) * 90; c.vy = Math.sin(c.a) * 90; c.revT = 0; c.stN = 0; } } } else { c.stT = 0; if (sp > 120) c.stN = 0; }
  c.inp.t = t; c.inp.b = b; c.inp.s = s; return false;
}
// an enemy car: takes the roads to you, then tries to push you off them
export function hunter(c, o = {}) {
  c.driver = 'story'; c.keep = true; c.hpT = 0; c.brain = (c, dt) => {
    const q = o.q ? o.q() : ppos(), d = dist(c.x, c.y, q.x, q.y); c.rt = (c.rt || 0) - dt;
    if (c.hp <= c.maxhp * .22 || c.dead) { c.inp.t = 0; c.inp.b = 1; c.inp.s = 0; c.out = true; return; }
    if (d < 230) { const lead = clamp(d / 400, .1, .5), tx = q.x + (q.vx || 0) * lead, ty = q.y + (q.vy || 0) * lead, dA = angDiff(Math.atan2(ty - c.y, tx - c.x), c.a), sp = Math.hypot(c.vx, c.vy); c.path = null; c.inp.rv = 0; c.inp.acc = null; c.inp.h = 0; c.inp.s = clamp(dA * 2.6, -1, 1); c.inp.t = Math.abs(dA) > 1.3 && sp > 150 ? 0 : 1; c.inp.b = Math.abs(dA) > 1.6 && sp > 120 ? .7 : 0;
      if (sp < 22) { c.stT = (c.stT || 0) + dt; if (c.stT > 1) { c.stT = 0; c.revT = .7; } } else c.stT = 0; if (c.revT > 0) { c.revT -= dt; c.inp.t = 0; c.inp.b = 1; c.inp.rv = 1; c.inp.s *= -1; } return; }
    if (!c.path || c.rt <= 0) { c.rt = 2.2 + Math.random(); c.path = routePath(c.x, c.y, q.x, q.y); c.pi = 0; }
    // left far behind: come out of a side street ahead of you instead (never in view)
    if (d > 1500 && !seenByCam(c.x, c.y)) { const s = ambush(q, 520, 900); if (s) { Object.assign(c, { x: s.x, y: s.y, a: s.a, vx: 0, vy: 0, path: null }); } }
    if (c.path) driveAlong(c, dt, c.path, (o.v || 330) + (d > 600 ? 80 : 0), { ram: 1 }); else { c.inp.t = 0; c.inp.b = 1; } };
}
// a road position near someone, out of sight
export function ambush(q, r0, r1) { for (let k = 0; k < 14; k++) { const a = Math.random() * TAU, R = rnd(r0, r1), r = nearestRoad(q.x + Math.cos(a) * R, q.y + Math.sin(a) * R, 260, e => e.drive && e.cls <= 4); if (!r) continue; const dir = r.e.lf > 0 ? 1 : -1, p = lanePt(r.e, dir, 0, clamp(dir > 0 ? r.s : r.e.len - r.s, 5, r.e.len - 5), [0, 0, 0]); if (dist(p[0], p[1], q.x, q.y) < r0 * .8 || seenByCam(p[0], p[1])) continue; return { x: p[0], y: p[1], a: p[2] }; } return null; }

// a race track: the line the rivals drive, and checkpoints on it (about every 250 metres), the last one back at the start
const tracks = new Map();
export function track(way, laps = 1) { const k = JSON.stringify([way, laps]); let T = tracks.get(k); if (T) return T; const c = circuit(way) || [], path = drivePath([].concat(...Array.from({ length: laps }, () => c)).concat(c.slice(0, 1))), end = path.len - (c[0] ? c[0].e.len * .6 : 0), n = Math.max(3, Math.round(end / 2400)), pts = [];
  for (let j = 1, i = 0; j <= n; j++) { while (i < path.cum.length - 1 && path.cum[i] < end * j / n) i++; pts.push([path.p[i][0], path.p[i][1], i]); }
  const a = path.p[1] || [0, 0], b = path.p[3] || a; T = { path, pts, start: { x: a[0], y: a[1], a: Math.atan2(b[1] - a[1], b[0] - a[0]) } }; tracks.set(k, T); return T; }

/* ---------- tidy up ---------- */
let foes = [];
// the fight is over: whoever still stands runs, whoever lies there stays out of it
function calmFoes() { for (const f of foes) if (!f.gone && f.foe) { f.foe = false; f.pers = 'nervous'; if (f.mode !== 'ko' && f.mode !== 'down') fleeFrom(f, player.x, player.y, 6); } foes = []; }
export function endBlocks(keepCast) { goOut(); thingsClear(); calmFoes(); hideCones(); G.hush = false; clearVeh(); if (!keepCast) clearCast(false); camOff(); }

/* ---------- photo: a picture taken by the game's own camera ---------- */
let camUI = null;
const camOff = () => { document.querySelector('#finder').classList.add('hide'); camUI = null; G.photo = false; };
export function takePhoto(A, B, cap) {
  const mx = B ? (A.x + B.x) / 2 : A.x, my = B ? (A.y + B.y) / 2 : A.y, d = dist(player.x, player.y, mx, my) || 1, gy = groundH(mx, my), span = B ? dist(A.x, A.y, B.x, B.y) + 16 : 16;
  const ux = (player.x - mx) / d, uy = (player.y - my) / d, D = Math.min(d, 90), s = { p: camera.position.clone(), q: camera.quaternion.clone(), f: camera.fov }; let url = null;
  const hid = [...[0, 1].flatMap(i => AV[i] ? [AV[i].root, AV[i].phone, ...Object.values(AV[i].arms || {})] : []), G.carry && G.carry.m, ...HEROES, ...MK.flatMap(m => [m.m, m.s, m.g]), ...CONES].filter(o => o && o.visible), out = []; for (const c of G.cars) { if (c.gone || c.cutHid) continue; const lx = player.x - mx, ly = player.y - my, t = clamp(((c.x - mx) * lx + (c.y - my) * ly) / (lx * lx + ly * ly || 1), 0, 1); if (Math.hypot(mx + lx * t - c.x, my + ly * t - c.y) < 24) { c.cutHid = true; out.push(c); } } for (const o of hid) o.visible = false;   // you hold the camera, you are not in the picture
  try { camera.position.set(mx + ux * D, groundH(player.x, player.y) + 17.5, my + uy * D); camera.lookAt(mx, gy + 16.5, my); camera.fov = clamp(2 * Math.atan(span * .62 / D) * 180 / Math.PI, 8, 46); camera.updateProjectionMatrix(); syncCars(0); renderFrame();
    const src = renderer.domElement, w = 640, h = 480, c = document.createElement('canvas'); c.width = w; c.height = h; const k = Math.min(src.width / w, src.height / h), sw = w * k, sh = h * k; c.getContext('2d').drawImage(src, (src.width - sw) / 2, (src.height - sh) / 2, sw, sh, 0, 0, w, h); url = c.toDataURL('image/jpeg', .85); } catch (e) { }
  for (const o of hid) o.visible = true; for (const c of out) c.cutHid = false; camera.position.copy(s.p); camera.quaternion.copy(s.q); camera.fov = s.f; camera.updateProjectionMatrix();
  const f = document.querySelector('#flash'); f.classList.remove('go'); void f.offsetWidth; f.classList.add('go'); sfx('shutter');
  const el = document.querySelector('#snap'); if (url) { el.querySelector('img').src = url; el.querySelector('span').textContent = cap || ''; el.classList.remove('hide'); el.classList.remove('show'); void el.offsetWidth; el.classList.add('show'); clearTimeout(takePhoto.t); takePhoto.t = setTimeout(() => { el.classList.remove('show'); el.classList.add('hide'); }, 4200); }
  return url;
}

/* ---------- stealth: what a guard can see, drawn on the ground ---------- */
const CONES = []; const CN = 16;
function cone(i) { if (CONES[i]) return CONES[i]; const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array((CN + 2) * 3), 3)); const ix = []; for (let k = 0; k < CN; k++) ix.push(0, k + 2, k + 1); g.setIndex(ix);
  const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: 0xffd23f, transparent: true, opacity: .3, depthWrite: false, side: THREE.DoubleSide, toneMapped: false })); m.frustumCulled = false; m.renderOrder = 4; scene.add(m); return CONES[i] = m; }
export function hideCones() { for (const c of CONES) c.visible = false; }
export function drawCone(i, p, fov, R, hot) { const m = cone(i), A = m.geometry.attributes.position, a0 = p.ha ?? p.a; A.setXYZ(0, p.x, groundH(p.x, p.y) + .7, p.y);
  for (let k = 0; k <= CN; k++) { const a = a0 - fov + 2 * fov * k / CN, c = Math.cos(a), s = Math.sin(a); let r = 12; while (r < R && !buildingAt(p.x + c * r, p.y + s * r)) r += 9; r = Math.min(r, R); A.setXYZ(k + 1, p.x + c * r, groundH(p.x + c * r, p.y + s * r) + .7, p.y + s * r); }
  A.needsUpdate = true; m.visible = true; m.material.color.setHex(hot > .6 ? 0xff4b3a : hot > .05 ? 0xff9f1c : 0xffd23f); m.material.opacity = .11 + hot * .26; }

/* ---------- the steps ---------- */
const inCar = () => player.mode === 'car' && player.car;
const carSp = () => inCar() ? Math.hypot(player.car.vx, player.car.vy) : 0;
let btn = null;   // what the talk button does right now: { l: label, f: action }
export const stepButton = () => btn;
export const setBtn = b => { btn = b; };
export const BL = {
  /* a picture of one or two people: close enough, both faces, nobody notices */
  photo: {
    enter(st, M) { M.sus = 0; M.shot = 0; btn = null; },
    tick(st, M, dt) {
      if (M.shot) { M.shot += dt; return M.shot > 1.9; }   // the picture is taken: a moment to look at it
      const [A, B] = st.who.map(cast); if (!A) return; const mx = B ? (A.x + B.x) / 2 : A.x, my = B ? (A.y + B.y) / 2 : A.y, d = dist(player.x, player.y, mx, my), foot = player.mode === 'foot';
      const lo = st.lo || 62, hi = st.hi || 175; let why = '';
      if (!foot) why = 'Get out of the car'; else if (d > hi) why = 'Get closer'; else if (d < lo) why = 'Too close. Back off a little'; else if (!sight(player.x, player.y, A.x, A.y) || (B && !sight(player.x, player.y, B.x, B.y))) why = 'Something is in the way';
      else if (B) { const ax = Math.atan2(B.y - A.y, B.x - A.x), pa = Math.atan2(player.y - my, player.x - mx); if (Math.abs(Math.sin(pa - ax)) < .62) why = 'You only see one face. Go round'; }
      else if (st.front && Math.abs(angDiff(Math.atan2(player.y - A.y, player.x - A.x), A.a)) > 1.1) why = 'You need the face';
      // being noticed: standing on top of them, running past, waving a gun
      const near = foot && d < lo ? 1.1 : 0, run = foot && player.moving && player.run && d < hi * .8 ? .35 : 0, gun = G.gunOut && d < 260 ? .9 : 0, car = inCar() && d < 90 ? .8 : 0;
      M.sus = clamp(M.sus + (near + run + gun + car ? (near + run + gun + car) * ez(.2) : -.25) * dt * .55, 0, 1); if (M.sus >= 1) return st.seen || 'They noticed you';
      const show = foot && d < hi * 1.5; document.querySelector('#finder').classList.toggle('hide', !show); camUI = show; G.photo = show; M.hint = why; document.querySelector('#finder').classList.toggle('ok', !why);
      btn = why || !foot ? null : { l: 'Take the photo', f: () => { if (M.shot) return; M.shot = 1; btn = null; M.url = takePhoto(A, B, st.cap); G.photos = G.photos || {}; if (M.url) G.photos[M.def.id] = M.url; camOff(); } };
    },
    leave() { btn = null; camOff(); },
    targets(st) { const [A, B] = st.who.map(cast); return A ? [{ x: B ? (A.x + B.x) / 2 : A.x, y: B ? (A.y + B.y) / 2 : A.y, col: '#ffd23f', lab: '!', r: 30 }] : []; },
    hud(st, M) { return { txt: M.shot ? 'Got it' : M.hint ? `${st.l}. ${M.hint}` : `${st.l}. Hold still and shoot`, bar: M.sus > .02 ? { l: 'They are looking around', f: M.sus, c: '#ff6b5b' } : null }; }
  },
  /* follow a car without being seen */
  tail: {
    enter(st, M) { M.sus = 0; M.lost = 0; M.rammed = false; const c = VEH[st.car]; if (!c) return; c.onHit = () => { M.rammed = true; }; c.locked = false; c.driver = 'story'; c.pi = 0; const P = routePath(c.x, c.y, st.to.x, st.to.y); c.brain = (c, dt) => { c.hp = c.maxhp; c.fire = 0; if (!P || c.stay) { c.inp.t = 0; c.inp.b = 1; c.inp.s = 0; return; } const q = ppos(), d = dist(c.x, c.y, q.x, q.y); if (driveAlong(c, dt, P, (st.v || 178) * (d > 640 ? .62 : 1), { grip: 120, care: 1 })) c.there = true; }; },
    tick(st, M, dt) {
      const c = VEH[st.car]; if (!c || c.gone || c.dead || c.hp <= 0) return 'The car is gone'; const q = ppos(), d = dist(q.x, q.y, c.x, c.y), g = st.to;
      if (M.rammed) return 'You hit the car. Subtle.';
      const ahead = (q.x - c.x) * Math.cos(c.a) + (q.y - c.y) * Math.sin(c.a) > 20, near = st.near || 120, cs = Math.hypot(c.vx, c.vy);
      const hot = d < near * .5 ? 1.2 : d < near ? .45 : ahead && d < near * 2 ? .5 : 0; M.sus = clamp(M.sus + (hot && carSp() + 1 > 0 ? hot * ez(.2) * (cs < 20 && !ahead ? .35 : 1) : -.22) * dt * .5, 0, 1);
      if (M.sus >= 1) return 'He noticed you'; M.lost = d > (st.far || 950) ? M.lost + dt : Math.max(0, M.lost - dt * 2); if (M.lost > 9 * ez(-.3)) return 'You lost him';
      M.d = d; if (c.there || dist(c.x, c.y, g.x, g.y) < (st.r || 420)) { c.stay = true; if (d < 700) return true; }
    },
    leave(st) { const c = VEH[st.car]; if (c) c.onHit = null; },
    targets(st, M) { const c = VEH[st.car]; return c ? [{ x: c.x, y: c.y, col: M.lost > 0 ? '#ff5f57' : '#4cc9ff', lab: '?', r: 22 }] : []; },
    hud(st, M) { return { txt: M.lost > .3 ? `${st.l}. You are losing him` : M.d < (st.near || 120) ? `${st.l}. Too close, drop back` : st.l, bar: M.sus > .02 ? { l: 'He is checking his mirror', f: M.sus, c: '#ff6b5b' } : null }; }
  },
  /* run someone down on foot */
  catch: {
    enter(st, M) {
      const p = cast(st.who); if (!p) return; M.away = 0; M.runT = 0; p.pm = 'run'; const w = nearestWalk(p.x, p.y, 400, e => e.kind !== 3); if (w) { p.we = w.e; p.wt = w.s; const c = linePt(w.e, w.s, 0, []), h = c[2]; p.wd = Math.cos(h) * (p.x - player.x) + Math.sin(h) * (p.y - player.y) > 0 ? 1 : -1; }
      p.brain = (p, dt) => { if (!p.we) return; const v = ez(.05) * lerp(st.v0 || 141, st.v1 || 112, clamp(M.runT / (st.tire || 26), 0, 1)) * (dist(p.x, p.y, player.x, player.y) > 260 ? .72 : 1); p.wt += p.wd * v * dt;
        for (let g = 0; g < 4 && (p.wt > p.we.len || p.wt < 0); g++) { const node = WN[p.wd > 0 ? p.we.b : p.we.a], over = p.wd > 0 ? p.wt - p.we.len : -p.wt; let best = null, bs = -1e9; for (const o of node.adj) { if (o.e === p.we || o.e.len < 1 || o.e.kind === 3) continue; const f = WN[o.dir > 0 ? o.e.b : o.e.a], s = dist(f.x, f.y, player.x, player.y) - dist(node.x, node.y, player.x, player.y) + Math.min(160, o.e.len) * .3 + rnd(0, 60); if (s > bs) { bs = s; best = o; } } if (!best) { p.wd *= -1; p.wt = clamp(p.wt, 0, p.we.len); break; } p.we = best.e; p.wd = best.dir; p.wt = best.dir > 0 ? over : best.e.len - over; }
        const q = linePt(p.we, clamp(p.wt, 0, p.we.len), 0, []), dx = q[0] - p.x, dy = q[1] - p.y, d = Math.hypot(dx, dy); if (d > .3) { const s = Math.min(d, v * 1.25 * dt); p.x += dx / d * s; p.y += dy / d * s; p.a = Math.atan2(dy, dx); } p.ph += dt * v * .14; const r = pushOut(p.x, p.y, 4); if (r) { p.x += r[0]; p.y += r[1]; } };
    },
    tick(st, M, dt) { const p = cast(st.who); if (!p) return 'He got away'; M.runT += dt; const q = ppos(), d = dist(p.x, p.y, q.x, q.y); M.d = d;
      if ((M.sayT = (M.sayT || 2) - dt) <= 0 && st.shout) { M.sayT = rnd(4, 7); if (d < 260) say(p, pick(st.shout), true); }
      if (d < (player.mode === 'foot' ? 13 : 0) || p.hitAt > G.T - .3 || p.bumped > G.T - .3) { p.brain = null; p.pm = 'handsup'; p.a = Math.atan2(q.y - p.y, q.x - p.x); return true; }
      M.away = d > (st.far || 620) ? M.away + dt : 0; if (M.away > 7 * ez(-.3)) return 'He got away'; },
    targets(st) { const p = cast(st.who); return p ? [{ x: p.x, y: p.y, col: '#ff9f1c', lab: '!', r: 16 }] : []; },
    hud(st, M) { return { txt: player.mode === 'car' ? `${st.l}. On foot, he is cutting through the paths` : M.away > .5 ? `${st.l}. He is getting away` : st.l }; }
  },
  /* hold a place against waves of attackers */
  defend: {
    enter(st, M) { G.spare = true;   // (your blows go past the people you protect)
      M.wave = 0; M.waitT = 1.5; M.out = 0; M.kos = 0; M.tot = st.waves.reduce((a, b) => a + b, 0); foes = []; },
    tick(st, M, dt) {
      const alive = foes.filter(f => !f.gone && f.foe && f.mode !== 'ko' && f.hp > 0); M.kos = foes.length - alive.length; M.left = M.tot - M.kos;
      if (!alive.length) { if (M.wave >= st.waves.length) return true; M.waitT -= dt; if (M.waitT <= 0) { wave(st, M); M.waitT = 2.6; } }
      // somebody stuck behind a corner comes round another one (never in view)
      if (!INN.z) for (const f of alive) { const d = dist(f.x, f.y, player.x, player.y); if (d < 45 || d < (f.bd ?? 1e9) - 12) { f.bd = d; f.bt = 0; } else if ((f.bt = (f.bt || 0) + dt) > 5 && (f.bt > 12 || !seenByCam(f.x, f.y))) for (let k = 0; k < 12; k++) { const a = Math.random() * TAU, R = rnd(70, 150), q = onFoot(player.x + Math.cos(a) * R, player.y + Math.sin(a) * R); if (dist(q.x, q.y, player.x, player.y) < 200 && sight(q.x, q.y, player.x, player.y) && (!seenByCam(q.x, q.y) || k > 8)) { f.x = q.x; f.y = q.y; f.bd = 1e9; f.bt = 0; break; } } }
      for (const f of alive) if (dist(f.x, f.y, st.x, st.y) > 900) { const s = onFoot(st.x + rnd(-200, 200), st.y + rnd(-200, 200)); f.x = s.x; f.y = s.y; }
      const q = ppos(), off = dist(q.x, q.y, st.x, st.y) > (st.r || 200); M.out = off ? M.out + dt : 0; if (M.out > 8) return st.lost || 'You left them alone with it';
    },
    leave() { G.spare = false; calmFoes(); },
    targets(st, M) { const a = foes.filter(f => !f.gone && f.foe && f.mode !== 'ko' && f.hp > 0).slice(0, 6).map(f => ({ x: f.x, y: f.y, col: '#ff5f57', lab: '', r: 10 })); if (M.out > 0 || !a.length) a.unshift({ x: st.x, y: st.y, col: '#ffd23f', lab: '!', r: 26 }); return a; },
    hud(st, M) { return { txt: M.out > 0 ? `${st.l}. Go back, ${Math.ceil(8 - M.out)} s` : st.l, bar: { l: `Wave ${Math.max(1, M.wave)} of ${st.waves.length}`, f: M.tot ? M.kos / M.tot : 0, c: '#7ee08a' } }; }
  },
  /* a street race against real rivals */
  race: {
    enter(st, M) {
      M.cp = 0; M.ppi = 0; M.ps = 0; M.lateT = 0; M.said = 0; M.pos = 1; const T = track(st.way, st.laps); M.path = T.path; M.pts = T.pts; M.count = 3.2; M.go = false; const q = player.car || player;
      M.riv = st.rivals.map((r, i) => { const h = q.a, c = veh('riv' + i, r.type || 'sports', q.x - Math.sin(h) * (i % 2 ? -26 : 26) + Math.cos(h) * 6, q.y + Math.cos(h) * (i % 2 ? -26 : 26) + Math.sin(h) * 6, h, r.col, r.name); c.driver = 'story'; c.maxhp = c.hp = 400; c.who = r; c.pi = 0;
        c.brain = (c, dt) => { if (!M.go || c.fin) { c.inp.t = 0; c.inp.b = 1; c.inp.s = 0; return; } const gap = (c.ps || 0) - (M.ps || 0); let v = (r.v || 285) * ez(.04) * (gap > 500 ? .62 : gap > 200 ? .8 : gap < -700 ? 1.32 : gap < -250 ? 1.14 : 1);
          if (r.dirty && Math.abs(gap) < 90 && player.car && dist(c.x, c.y, player.car.x, player.car.y) < 60 && (c.ramT = (c.ramT || 0) - dt) <= 0) { const o = player.car, la = -(o.x - c.x) * Math.sin(c.a) + (o.y - c.y) * Math.cos(c.a); c.inp.t = 1; c.inp.b = 0; c.inp.s = clamp(Math.sign(la), -1, 1) * .8; if (c.ramT < -.5) c.ramT = rnd(4, 8); return; }
          c.hp = c.maxhp; c.fire = 0; if (driveAlong(c, dt, M.path, v, { roll: 1, grip: 230 })) c.fin = true; }; return c; });
    },
    tick(st, M, dt) {
      if (!M.go) { const n0 = Math.ceil(M.count); M.count -= dt; if (player.car) { player.car.vx *= .8; player.car.vy *= .8; } const n = Math.ceil(M.count); if (n !== n0 || !M.said) { M.said = 1; if (n > 0) { big(String(n), '', '#ffd23f', .8); sfx('empty'); } else { big('GO!', '', '#7ee08a', .8); sfx('chime'); M.go = true; } } return; }
      const q = ppos(), a = along(M.path, q.x, q.y, M.ppi); if (a[2] < 260) { M.ppi = a[0]; M.ps = a[1]; }
      const p = M.pts[M.cp]; if (player.mode === 'car' && dist(q.x, q.y, p[0], p[1]) < 95) { M.cp++; sfx('chime'); M.ppi = p[2]; M.ps = M.path.cum[p[2]]; }
      M.pos = 1 + M.riv.filter(c => c.fin || (c.ps || 0) > (M.ps || 0)).length;
      if (M.cp >= M.pts.length) { M.pos = 1 + M.riv.filter(c => c.fin).length; if (M.pos === 1) { for (const c of M.riv) c.fin = true; return true; } return 'You came in too late'; }
      if (M.riv.some(c => c.fin) && (M.lateT = (M.lateT || 0) + dt) > 1) return 'They crossed the line first';
      if (st.talk2 && (M.tt = (M.tt || 5) - dt) <= 0) { M.tt = rnd(6, 10); const l = pick(st.talk2); subtitle(l[0], l[1], 3); }
    },
    leave(st, M) { for (const c of M.riv || []) c.fin = true; },
    targets(st, M) { const a = []; for (let i = M.cp; i < Math.min(M.cp + 2, (M.pts || []).length); i++) a.push({ x: M.pts[i][0], y: M.pts[i][1], col: i === M.cp ? '#4cc9ff' : '#1d6e8c', lab: String(i + 1), r: 80, ghost: i > M.cp ? 1 : 0 }); for (const c of M.riv || []) if (!c.gone) a.push({ x: c.x, y: c.y, col: '#ff5f57', lab: '', r: 12, dot: 1 }); return a; },
    hud(st, M) { return { txt: M.go ? `${st.l}. Checkpoint ${Math.min(M.cp + 1, M.pts.length)} of ${M.pts.length}` : 'Get ready', tm: M.go ? ['1st', '2nd', '3rd', '4th'][(M.pos || 1) - 1] || '' : '' }; }
  },
  /* get somewhere without the guards seeing you */
  // lure: how many of Pia's cookies you may throw. A guard who hears one land goes and has a look
  // hide(q): somewhere you are only one of many while you stand still (it returns that place, join(place) is called once you are part of it)
  // cams: cameras that swing from side to side, { x, y, a, sweep, T, R, F, m: the box on the wall }
  sneak: {
    enter(st, M) { M.det = 0; M.hid = null; M.hidT = 0; M.cams = (typeof st.cams === 'function' ? st.cams() : st.cams || []).map((c, i) => ({ seen: 0, ph: i * 1.9, T: 7, F: .34, R: 130, sweep: .9, ...c })); for (const c of M.cams) c.R *= ez(.1); M.loud = false; M.cook = st.lure || 0; M.bait = null; btn = null; M.gs = st.guards.map((g, i) => { const k = 'guard' + i, a = g.path[0], b = g.path[1] || a, p = put(k, a.x, a.y, Math.atan2(b.y - a.y, b.x - a.x), 'idle', { as: st.as ? st.as[i % st.as.length] : i % 2 ? 'g' : 'G' }); p.gi = 0; p.gw = rnd(.5, 1.5); p.seen = 0; p.path = g.path;
      p.lure = null; p.brain = (p, dt) => { if (M.loud || p.foe) return; if (p.lure && p.seen < .5) { const b = p.lure, dx = b.x - p.x, dy = b.y - p.y, d = Math.hypot(dx, dy); if (d > 11) { p.pm = 'walk'; const s = Math.min(d, 36 * dt); p.x += dx / d * s; p.y += dy / d * s; p.a = Math.atan2(dy, dx); p.ph += dt * 36 * .21; const r = pushOut(p.x, p.y, 5); if (r) { p.x += r[0]; p.y += r[1]; } if ((b.w += dt) > 7) p.lure = null; return; } p.a = Math.atan2(dy, dx); p.pm = 'crouch'; if (!b.ate) { b.ate = 1; b.t = Math.max(b.t, 5.5); say(p, pick(st.yum || ['A cookie? On the floor?', 'Is that... cinnamon?', 'Five second rule.', 'Who throws away a COOKIE?']), true); } return; } if (p.seen > .25) { p.pm = 'idle'; p.a += clamp(angDiff(Math.atan2(player.y - p.y, player.x - p.x), p.a), -2 * dt, 2 * dt); return; }
        if (p.path.length < 2) { p.pm = 'idle'; p.a = p.home + Math.sin(G.T * .55 + i) * 1.1; return; } if (p.gw > 0) { p.gw -= dt; p.pm = 'idle'; p.a = p.ga !== undefined ? p.ga + Math.sin((1.8 - p.gw) * 2.2) * .8 : p.a; return; }
        const t = p.path[p.gi], dx = t.x - p.x, dy = t.y - p.y, d = Math.hypot(dx, dy); if (d < 3) { p.gi = (p.gi + 1) % p.path.length; p.gw = rnd(1.2, 2.4); p.ga = p.a; return; } p.pm = 'walk'; const s = Math.min(d, 24 * dt); p.x += dx / d * s; p.y += dy / d * s; p.a = Math.atan2(dy, dx); p.ph += dt * 24 * .21; const r = pushOut(p.x, p.y, 5); if (r) { p.x += r[0]; p.y += r[1]; if (Math.hypot(r[0], r[1]) > .5) { p.gt = (p.gt || 0) + dt; if (p.gt > 1.2) { p.gt = 0; p.gi = (p.gi + 1) % p.path.length; } } } }; return p; }); },
    tick(st, M, dt) {
      const q = ppos(), foot = player.mode === 'foot', R = (st.R || 190) * ez(.1), F = .52, fresh = M.t < (st.zone ? 2.6 : 1.2); let hot = 0;   // (fresh: a moment to look round before anybody can see you) if (st.lure) thingsClear();
      if (M.bait) { const b = M.bait; b.t -= dt; if (b.f < 1) { b.f = Math.min(1, b.f + dt * 2.4); if (b.f === 1) { sfx('step'); for (const p of M.gs) if (!p.gone && !p.foe && dist(p.x, p.y, b.x, b.y) < (st.hear || 190)) { p.lure = b; b.w = 0; } } } if (!b.ate) thing('cookie', b.x0 + (b.x - b.x0) * b.f, groundH(b.x, b.y) + 1 + Math.sin(b.f * Math.PI) * 16, b.y0 + (b.y - b.y0) * b.f, G.T * 9 * (1 - b.f)); if (b.t <= 0) { for (const p of M.gs) p.lure = null; M.bait = null; } }
      btn = !M.loud && M.cook > 0 && foot && !M.bait ? { l: `Throw a cookie (${M.cook})`, f: () => { if (M.bait || M.cook <= 0) return; const a = player.a; let r = 20; while (r < 105 && !pushOut(q.x + Math.cos(a) * (r + 7), q.y + Math.sin(a) * (r + 7), 4)) r += 7; M.cook--; M.bait = { x0: player.x, y0: player.y, x: player.x + Math.cos(a) * r, y: player.y + Math.sin(a) * r, f: 0, t: 8, w: 0 }; sfx('swing'); btn = null; } } : null;
      { const h = st.hide && !M.loud && foot && !player.moving ? st.hide(q) : null; M.hidT = h ? M.hidT + dt : 0; const g = M.hidT > .3 ? h : null; if (g && g !== M.hid && st.join) st.join(g, M); if (!g && M.hid && st.part) st.part(M.hid, M); M.hid = g; if (st.each) st.each(M, dt); }
      if (!M.loud) M.cams.forEach((c, i) => { const a = c.a + Math.sin(G.T * TAU / c.T + c.ph) * c.sweep, d = dist(c.x, c.y, q.x, q.y), see = !fresh && !M.hid && d < c.R && Math.abs(angDiff(Math.atan2(q.y - c.y, q.x - c.x), a)) < c.F && sight(c.x, c.y, q.x, q.y); c.seen = clamp(c.seen + (see ? 1.5 - d / c.R * .7 : -.5) * dt, 0, 1); hot = Math.max(hot, c.seen); if (c.m) c.m.rotation.y = -a; drawCone(M.gs.length + i, { x: c.x, y: c.y, a }, c.F, c.R, c.seen); });
      if (!M.loud) M.gs.forEach((p, i) => { if (p.gone) return; const d = dist(p.x, p.y, q.x, q.y), off = Math.abs(angDiff(Math.atan2(q.y - p.y, q.x - p.x), p.ha ?? p.a)), see = !fresh && !M.hid && d < (foot ? R : R * 1.25) && off < F && sight(p.x, p.y, q.x, q.y), hear = !fresh && !M.hid && (foot && player.moving && player.run && d < 95) || (!foot && carSp() > 40 && d < 170) || G.gunOut && d < R;
        p.seen = clamp((p.seen || 0) + (see ? (1.9 - d / R * 1.1) * (foot && !player.run ? .85 : 1.35) : hear ? .7 : -.45) * dt, 0, 1); if (p.hitAt > G.T - .3) p.seen = 1; hot = Math.max(hot, p.seen); drawCone(i, p, F, R, p.seen); if (G.night > .3) glow(p.x + Math.cos(p.a) * 5, groundH(p.x, p.y) + 14, p.y + Math.sin(p.a) * 5, .9, .8, .5, true); });
      if (hot > .3 && M.det <= .3) sfx('text'); M.det = hot;
      if (hot >= 1 && !M.loud) { M.loud = true; hideCones(); for (const p of M.gs) { if (p.gone) continue; p.mode = 'fight'; p.foe = true; p.side = 1; p.foeV = 88; p.hp = 60; p.foeSay = st.shout || ['Stop right there!', 'Alarm! At the back!', 'You, on the ground!']; foes.push(p); } if (st.loud) st.loud(M); if (st.fail) return st.fail; }
      if (foot && dist(q.x, q.y, st.x, st.y) < (st.r || 24)) return true;
    },
    leave(st, M) { hideCones(); btn = null; if (M.hid && st.part) st.part(M.hid, M); M.hid = null; if (st.lure) thingsClear(); },
    targets(st) { return [{ x: st.x, y: st.y, col: '#ffd23f', lab: '!', r: st.r || 24 }]; },
    hud(st, M) { return { txt: M.hid ? st.lh || 'Nobody looks twice at you here' : M.loud ? st.l2 || 'They saw you. Get it done anyway' : player.mode === 'car' ? `${st.l}. Leave the car, walk` : st.l, bar: !M.loud && M.det > .02 ? { l: M.det > .6 ? 'He sees you!' : 'Did you hear something?', f: M.det, c: M.det > .6 ? '#ff5f57' : '#ff9f1c' } : null }; }
  },
};
function wave(st, M) { const n = st.waves[M.wave]; M.wave++; if (M.wave > 1) big(`WAVE ${M.wave}`, st.cry ? pick(st.cry) : '', '#ff9f1c', 1.6);
  for (let i = 0; i < n; i++) { let s = st.from ? st.from(i, M.wave) : null; if (!s) for (let k = 0; k < 20; k++) { const a = Math.random() * TAU, R = rnd(150, 260), q = onFoot(st.x + Math.cos(a) * R, st.y + Math.sin(a) * R); if (dist(q.x, q.y, player.x, player.y) > 110 && (!seenByCam(q.x, q.y) || k > 12)) { s = q; break; } } s = s || onFoot(st.x + 200, st.y);
    const p = makePed(s.x, s.y, { mode: 'fight', foe: true, pin: (st.m || TOUGH)[i % (st.m || TOUGH).length], role: st.foeName || 'Crane\'s man', pers: 'tough', shirt: pick(['#2a2a28', '#4a3430', '#20242c']), pants: '#1d1d22', side: Math.random() < .5 ? 1 : -1, foeV: rnd(84, 104), foeD: st.dmg || ez(.2) < 1 ? (st.dmg || 5.5) * ez(.2) : undefined, foeSay: st.cry, umb: false }); p.gun = false; p.hp = (st.hp || 60) * ez(.15); pinModel(p.pin); G.peds.push(p); foes.push(p); } }
export const hunted = () => Object.keys(VEH).filter(k => k.startsWith('hunt')).map(k => VEH[k]).filter(c => c && !c.gone && !c.out && c.driver === 'story');
