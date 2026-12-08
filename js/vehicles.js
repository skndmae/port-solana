// Port Solana: car models, driving physics, traffic and police AI.
import * as THREE from 'three';
import { TAU, clamp, lerp, angDiff, dist, rnd, pick, ramps, spots, G, player, ppos, lastSeen, pushOut, groundH, solidAt3, PLAY } from './core.js';
import { RN, RE, lanePt, linePt, lineProj, nearestRoad, lightState } from './city.js';
import { scene, camera, part, blob, beam, glow, instanced, tint, mergeGeometries, explosionFlash, REFL } from './gfx.js';
import { makePed, fleeFrom, say, knock, witness, spawnArguer } from './people.js';
import { sfx } from './audio.js';
import { raiseWanted, bumpWanted, toast, big, wrecked, pedHit } from './game.js';
import { loveEvent } from './love.js';

export const CT = {
  compact: { l: 34, w: 18, bh: 9, cab: [-.82, .3], top: 16.5, max: 290, acc: 250, grip: 9, hp: 90, mass: 1, names: ['Pebble', 'Breeze', 'Kiwi'] },
  sedan: { l: 40, w: 19, bh: 9.8, cab: [-.55, .25], top: 16.6, max: 320, acc: 270, grip: 8.5, hp: 110, mass: 1.1, names: ['Meridian', 'Solace', 'Harbor'] },
  taxi: { l: 40, w: 19, bh: 9.8, cab: [-.55, .25], top: 16.6, max: 320, acc: 280, grip: 8.5, hp: 110, mass: 1.1, names: ['Cab'] },
  police: { l: 42, w: 20, bh: 9.8, cab: [-.5, .25], top: 16.6, max: 410, acc: 370, grip: 9, hp: 170, mass: 1.5, names: ['Cruiser'] },
  sports: { l: 40, w: 20.5, bh: 8, cab: [-.42, .14], top: 13.4, max: 440, acc: 400, grip: 8, hp: 95, mass: 1, names: ['Riptide', 'Flare', 'Sundart'] },
  van: { l: 46, w: 22, bh: 10.5, cab: [-.95, .42], top: 22, max: 250, acc: 200, grip: 8, hp: 150, mass: 1.7, names: ['Haulmate', 'Shoebox'] },
  pickup: { l: 44, w: 21, bh: 10.5, cab: [-.12, .36], top: 18, max: 300, acc: 260, grip: 8, hp: 140, mass: 1.4, names: ['Dune Hopper', 'Ranch Hand'] }
};
const CCOL = ['#d62f3a', '#1f6fd6', '#f2c230', '#1e9e5a', '#f28a2e', '#7c3fd1', '#f4f4f2', '#1d2027', '#3fb6e8', '#ff6fa8', '#b9c0c9', '#178c80', '#7a4a24', '#0e2a4a', '#5b6470'];
const TT = [['compact', 3], ['sedan', 4], ['taxi', 1.4], ['van', 1.1], ['pickup', 1.2], ['sports', .9]];
const pickW = a => { let s = 0; for (const x of a) s += x[1]; let r = Math.random() * s; for (const x of a) { r -= x[1]; if (r <= 0) return x[0]; } return a[0][0]; };

/* ---------- car geometry ---------- */
const DARK = new THREE.MeshPhysicalMaterial({ color: 0x0d1720, metalness: .35, roughness: .08, clearcoat: 1, clearcoatRoughness: .04 });
REFL.add(DARK);
export const LIGHTMAT = new THREE.MeshBasicMaterial({ vertexColors: true });
const BURNT = new THREE.MeshStandardMaterial({ color: 0x1d1d20, roughness: .95 });
const paintCache = {};
function paintMat(col) { if (paintCache[col]) return paintCache[col]; const m = paintCache[col] = new THREE.MeshPhysicalMaterial({ color: col, metalness: .25, roughness: .38, clearcoat: 1, clearcoatRoughness: .06 }); REFL.add(m); return m; }
const WHITE = [1, 1, 1];
function ext(shape, width, bevel) { const b = bevel || 0, g = new THREE.ExtrudeGeometry(shape, { depth: Math.max(.1, width - 2 * b), bevelEnabled: b > 0, bevelThickness: b, bevelSize: b * .8, bevelSegments: 2, curveSegments: 6 }); g.translate(0, 0, -(width - 2 * b) / 2); return tint(g, WHITE); }
const boxAt = (x0, x1, y0, y1, z0, z1, rgb) => tint(new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0).translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), rgb || WHITE);
const geoCache = {};
function carGeo(type) {
  if (geoCache[type]) return geoCache[type];
  const t = CT[type], hx = t.l / 2, hz = t.w / 2, bh = t.bh, c0 = t.cab[0] * hx, c1 = t.cab[1] * hx, top = t.top, xr = -hx * .6, xf = hx * .6, ar = 4.9, ay = 3.9;
  const paint = [], dark = [], light = [];
  const lower = new THREE.Shape(); lower.moveTo(-hx + 1.5, 2.6); lower.lineTo(xr - ar, 2.6); lower.lineTo(xr - ar, ay); lower.absarc(xr, ay, ar, Math.PI, 0, true); lower.lineTo(xr + ar, 2.6); lower.lineTo(xf - ar, 2.6); lower.lineTo(xf - ar, ay); lower.absarc(xf, ay, ar, Math.PI, 0, true); lower.lineTo(xf + ar, 2.6); lower.lineTo(hx - 1, 2.6);
  lower.lineTo(hx, 4); lower.lineTo(hx, bh - 2.4); lower.quadraticCurveTo(hx, bh - .7, hx - 2.6, bh - .5);
  if (type === 'van') { lower.lineTo(c1 + 3, bh); lower.lineTo(-hx + 1, bh); } else { lower.lineTo(c1 + 1, bh); lower.lineTo(c0, bh + .2); lower.lineTo(-hx + 2, bh - .2); }
  lower.quadraticCurveTo(-hx, bh - .4, -hx, bh - 2.6); lower.lineTo(-hx, 4); lower.lineTo(-hx + 1.5, 2.6);
  paint.push(ext(lower, t.w, 1.1));
  if (type === 'van') {
    const up = new THREE.Shape(); up.moveTo(c1 + 3.6, bh); up.lineTo(c1 + .2, top); up.lineTo(-hx + 2, top); up.quadraticCurveTo(-hx + .8, top, -hx + .8, top - 1.5); up.lineTo(-hx + 1, bh); paint.push(ext(up, t.w, 1));
    const ws = new THREE.Shape(); ws.moveTo(c1 + 3.75, bh + 1); ws.lineTo(c1 + .55, top - 1.3); ws.lineTo(c1 - .6, top - 1.3); ws.lineTo(c1 + 2.6, bh + 1); dark.push(ext(ws, t.w - 1.2, 0));
    dark.push(boxAt(c1 - 11, c1 + 1.2, bh + 2, top - 3, -hz - .15, -hz + .2), boxAt(c1 - 11, c1 + 1.2, bh + 2, top - 3, hz - .2, hz + .15));
  } else {
    const cab = new THREE.Shape(); const rear = type === 'compact' ? c0 - .3 : c0 - 1.5, rtop = type === 'compact' ? c0 + 1.8 : c0 + 4.2;
    cab.moveTo(c1 + 1.2, bh); cab.lineTo(c1 - 4.4, top); cab.lineTo(rtop, top); cab.lineTo(rear, bh + .2); dark.push(ext(cab, t.w - 3.2, .9));
    const roof = new THREE.Shape(); roof.moveTo(c1 - 4.2, top - .5); roof.lineTo(rtop + .2, top - .5); roof.lineTo(rtop, top + .35); roof.lineTo(c1 - 4.4, top + .35); paint.push(ext(roof, t.w - 3.4, .5));
    const bx = (c0 + c1) / 2 - 1; paint.push(boxAt(bx - 1.1, bx + 1.1, bh, top, -hz + 1.3, hz - 1.3));
    if (type === 'pickup') { paint.push(boxAt(-hx + .5, c0 - 1, bh - .2, bh + 3.6, -hz + .2, -hz + 1.4), boxAt(-hx + .5, c0 - 1, bh - .2, bh + 3.6, hz - 1.4, hz - .2), boxAt(-hx + .2, -hx + 1.4, bh - .2, bh + 3.6, -hz + .2, hz - .2)); dark.push(boxAt(-hx + 1.4, c0 - 1, bh - .3, bh + .1, -hz + 1.4, hz - 1.4)); }
    if (type === 'sports') dark.push(boxAt(-hx + .4, -hx + 4, bh + 1.8, bh + 2.4, -hz + 1, hz - 1), boxAt(-hx + 1.6, -hx + 2.4, bh - .2, bh + 1.8, -hz + 3, -hz + 4), boxAt(-hx + 1.6, -hx + 2.4, bh - .2, bh + 1.8, hz - 4, hz - 3));
    if (type === 'police') dark.push(boxAt(c0 - 1, c1 + 1, 3.6, bh - .8, -hz - .12, -hz + .3), boxAt(c0 - 1, c1 + 1, 3.6, bh - .8, hz - .3, hz + .12));
    if (type === 'taxi') light.push(boxAt(-3, 3, top + .3, top + 2.8, -5, 5, [3, 2.4, .4]));
    dark.push(boxAt(c1 - 1, c1 + .6, bh + .6, bh + 2.2, -hz - 1.4, -hz + .4), boxAt(c1 - 1, c1 + .6, bh + .6, bh + 2.2, hz - .4, hz + 1.4));
  }
  dark.push(boxAt(hx - .5, hx + .9, 2.6, 4.6, -hz + .6, hz - .6), boxAt(-hx - .9, -hx + .5, 2.6, 4.6, -hz + .6, hz - .6), boxAt(hx - .3, hx + .35, 4.8, bh - 3.2, -hz + 5.2, hz - 5.2));
  dark.push(boxAt(xr + ar + .3, xf - ar - .3, 2.6, 3.4, -hz - .05, -hz + .4), boxAt(xr + ar + .3, xf - ar - .3, 2.6, 3.4, hz - .4, hz + .05));
  for (const s of [-1, 1]) { const z0 = s < 0 ? -hz + 1.2 : hz - 4.8, z1 = s < 0 ? -hz + 4.8 : hz - 1.2; light.push(boxAt(hx - .4, hx + .5, bh - 3.4, bh - 1.6, z0, z1, [3.2, 3, 2.6]), boxAt(-hx - .5, -hx + .4, bh - 3.2, bh - 1.6, z0, z1, [2.6, .2, .12])); }
  const g = mergeGeometries([mergeGeometries(paint), mergeGeometries(dark), mergeGeometries(light)], true);
  g.computeBoundingSphere(); return geoCache[type] = g;
}
const wheelGeo = mergeGeometries([tint(new THREE.CylinderGeometry(3.9, 3.9, 2.8, 24).rotateX(Math.PI / 2), WHITE), tint(new THREE.CylinderGeometry(2.5, 2.5, 3.05, 16).rotateX(Math.PI / 2), WHITE)], true);
const WHEELS = instanced(wheelGeo, [new THREE.MeshStandardMaterial({ color: 0x151515, roughness: .85 }), new THREE.MeshStandardMaterial({ color: 0xcfd4da, metalness: .9, roughness: .25 })], 440, true);
const LBAR = instanced(new THREE.BoxGeometry(3, 1.8, 4.4), new THREE.MeshBasicMaterial(), 100);
{ const c = new THREE.Color(1, 0, 0); for (let i = 0; i < 100; i++) LBAR.setColorAt(i, c); }

/* ---------- car objects ---------- */
export function makeCar(type, x, y, a, col) {
  const t = CT[type];
  const c = { type, x, y, a, vx: 0, vy: 0, vf: 0, vr: 0, yr: 0, pvf: 0, pitch: 0, roll: 0, l: t.l, w: t.w, max: t.max, acc: t.acc, grip: t.grip, hp: t.hp, maxhp: t.hp, mass: t.mass,
    col: col || (type === 'taxi' ? '#ffc928' : type === 'police' ? '#f2f4f8' : pick(CCOL)), name: pick(t.names), driver: null, ai: null, h: 0, vh: 0, air: false, airT: 0, onRamp: null,
    fire: 0, dead: false, burnT: 0, roll2: 0, siren: false, inp: { t: 0, s: 0, b: 0, h: 0 }, sk: null, skT: 0, spot: null, gone: false, gh: groundH(x, y), spin: 0, steer: 0 };
  c.mesh = new THREE.Mesh(carGeo(type), [paintMat(c.col), DARK, LIGHTMAT]); c.mesh.rotation.order = 'YXZ'; c.mesh.castShadow = true; c.mesh.receiveShadow = true; scene.add(c.mesh);
  return c;
}
export function repaint(c, col) { c.col = col; c.mesh.material = [paintMat(col), DARK, LIGHTMAT]; }
export function removeCar(c) { c.gone = true; scene.remove(c.mesh); if (c.spot) { c.spot.car = null; c.spot = null; } }

/* ---------- physics ---------- */
export function addSkid(c) {
  const fx = Math.cos(c.a), fy = Math.sin(c.a), bx = c.x - fx * (c.l / 2 - 6), by = c.y - fy * (c.l / 2 - 6), ox = -fy * (c.w / 2 - 3), oy = fx * (c.w / 2 - 3), L = [bx + ox, by + oy], R = [bx - ox, by - oy];
  if (c.sk && G.T - c.skT < .12) { G.skids.push([c.sk[0], c.sk[1], L[0], L[1], c.gh], [c.sk[2], c.sk[3], R[0], R[1], c.gh]); if (G.skids.length > 880) G.skids.splice(0, 2); }
  c.sk = [L[0], L[1], R[0], R[1]]; c.skT = G.T;
}
export function physCar(c, dt) {
  const i = c.inp;
  if (c.air) { c.vh -= 640 * dt; c.h += c.vh * dt; c.airT += dt; c.x += c.vx * dt; c.y += c.vy * dt; if (c.h <= 0) { c.h = 0; c.vh = 0; c.air = false; land(c); } return; }
  let fx = Math.cos(c.a), fy = Math.sin(c.a); let vf = c.vx * fx + c.vy * fy; const sp = Math.abs(vf), dead = c.dead || c.hp <= 0;
  const st = (dead ? 0 : i.s) * 2.6 * clamp(sp / 70, 0, 1) * (1 - Math.min(.42, sp / 1000)) * (vf < 0 ? -1 : 1) * (i.h ? 1.4 : 1);
  c.a += st * dt; c.yr = st; fx = Math.cos(c.a); fy = Math.sin(c.a); const rx = -fy, ry = fx; vf = c.vx * fx + c.vy * fy; let vr = c.vx * rx + c.vy * ry;
  const thr = dead ? 0 : i.t, brk = dead ? 1 : i.b, sand = false;
  const wetGrip = 1 - G.wet * .25;
  if (brk > 0) { if (vf > 10) vf -= 560 * brk * dt; else if (vf > -c.max * .35) vf -= c.acc * .55 * brk * dt; }
  else if (thr > 0) { if (vf < c.max) vf += c.acc * thr * dt * (vf < 0 ? 2.2 : 1) * (1 - Math.max(0, vf) / c.max * .45); }
  else vf -= Math.sign(vf) * Math.min(Math.abs(vf), 75 * dt);
  vf -= vf * (sand ? 1.3 : .18) * dt; if (vf > c.max) vf = lerp(vf, c.max, .08); if (i.h) vf -= vf * .6 * dt;
  vr -= vr * Math.min(1, (i.h ? 1.4 : c.grip * wetGrip) * dt);
  c.vx = fx * vf + rx * vr; c.vy = fy * vf + ry * vr; c.vf = vf; c.vr = vr; c.x += c.vx * dt; c.y += c.vy * dt;
  c.spin -= vf * dt / 3.9; c.steer = lerp(c.steer, (dead ? 0 : i.s) * .45, .25);
  if (Math.abs(vr) > 75 || (brk > 0 && vf > 170) || (i.h && Math.abs(vf) > 110)) { addSkid(c); c.screech = Math.min(1, Math.abs(vr) / 200 + (brk > 0 && vf > 170 ? .5 : 0)); } else { c.sk = null; c.screech = 0; }
}
export function carCircles(c) { const fx = Math.cos(c.a), fy = Math.sin(c.a), o = c.l / 2 - c.w / 2; return [[c.x + fx * o, c.y + fy * o], [c.x - fx * o, c.y - fy * o]]; }
export function collideCar(c) {
  const fx = Math.cos(c.a), fy = Math.sin(c.a), o = c.l / 2 - c.w / 2, r = c.w / 2; let imp = 0;
  for (const s of [1, -1]) { const res = pushOut(c.x + fx * o * s, c.y + fy * o * s, r); if (res) { const d = Math.hypot(res[0], res[1]); if (d < 1e-6) continue; c.x += res[0]; c.y += res[1]; const nx = res[0] / d, ny = res[1] / d, vn = c.vx * nx + c.vy * ny; if (vn < 0) { c.vx -= nx * vn * 1.3; c.vy -= ny * vn * 1.3; imp = Math.max(imp, -vn); c.a += s * (fx * ny - fy * nx) * Math.min(.06, -vn / 4000); } } }
  if (imp > 45) { dmg(c, (imp - 40) * .11); crashFx(c.x + fx * c.l * .4, c.y + fy * c.l * .4, c.gh + 6, imp, c); }
}
export function crashFx(x, y, h, imp, c) {
  for (let k = 0; k < Math.min(16, imp / 22); k++) part(x, y, h, rnd(-90, 90), rnd(-90, 90), rnd(20, 130), rnd(.15, .45), [1, .8, .35], 1);
  const q = ppos(), d = dist(x, y, q.x, q.y); if (d < 500) { sfx('crash', imp / 100 * (1 - d / 500)); if (c === player.car || d < 120) G.shake = Math.max(G.shake || 0, Math.min(6, imp / 60)); }
}
export function dmg(c, a) {
  if (c.dead) return; c.hp -= a;
  if (c.hp <= 0) { c.hp = 0; if (!c.fire) { c.fire = 4; if (c.driver === 'npc' || c.driver === 'cop') { const p = ejectDriver(c); fleeFrom(p, c.x, c.y, 3); say(p, "It's gonna blow!"); } if (c === player.car) toast('Your ride is on fire. Get out!'); } }
}
export function carCar(a, b) {
  if (a.gone || b.gone || Math.abs(a.x - b.x) > 60 || Math.abs(a.y - b.y) > 60 || Math.abs(a.h - b.h) > 14) return;
  const ca = carCircles(a), cb = carCircles(b), ra = a.w / 2 + 1, rb = b.w / 2 + 1;
  for (const p of ca) for (const q of cb) { const dx = p[0] - q[0], dy = p[1] - q[1], d = Math.hypot(dx, dy), m = ra + rb;
    if (d < m && d > .001) { const nx = dx / d, ny = dy / d, pen = m - d, ta = a.mass + b.mass; a.x += nx * pen * b.mass / ta; a.y += ny * pen * b.mass / ta; b.x -= nx * pen * a.mass / ta; b.y -= ny * pen * a.mass / ta;
      const rv = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny; if (rv < 0) { const j = -1.3 * rv / (1 / a.mass + 1 / b.mass); a.vx += j * nx / a.mass; a.vy += j * ny / a.mass; b.vx -= j * nx / b.mass; b.vy -= j * ny / b.mass; const imp = -rv;
        if (imp > 60) { dmg(a, (imp - 50) * .1); dmg(b, (imp - 50) * .1); crashFx((p[0] + q[0]) / 2, (p[1] + q[1]) / 2, a.gh + 6, imp, a === player.car ? a : b); onCarHit(a, b, imp, nx, ny); } } return; } }
}
let lastBump = 0;
function onCarHit(a, b, imp, nx, ny) {
  if (G.state !== 'play') return; const pc = player.car; if (!pc || (a !== pc && b !== pc)) return; const other = a === pc ? b : a;
  const toward = a === pc ? -(pc.vx * nx + pc.vy * ny) : (pc.vx * nx + pc.vy * ny);
  if (other.driver === 'cop' && toward > 50 && imp > 70 && G.T - lastBump > 4) { lastBump = G.T; if (G.wanted === 0) raiseWanted(1, 'Ramming a cop car? Bold.'); else if (G.wanted < 4) bumpWanted('Assaulting an officer'); }
  if (other.driver === 'npc' && other.ai && !other.dead && imp > 80 && !other.ai.argueT && Math.random() < .6) { other.ai.argueT = 6; spawnArguer(other); }
  if (imp > 90) witness(other.x, other.y, 'crash');
}
export function checkRamps(c) {
  if (c.air) return; let on = null;
  for (const r of ramps) { const dx = c.x - r.x, dy = c.y - r.y, ca = Math.cos(r.a), sa = Math.sin(r.a), lx = dx * ca + dy * sa, lz = -dx * sa + dy * ca; if (Math.abs(lx) < r.l / 2 + 2 && Math.abs(lz) < r.w / 2 && Math.abs(angDiff(c.a, r.a)) < .8 && c.vf > 40) { on = r; c.h = clamp((lx + r.l / 2) / r.l, 0, 1) * r.H; break; } }
  if (!on && c.onRamp) { c.air = true; c.airT = 0; c.vh = c.vf > 150 ? Math.min(440, c.vf * .78) : c.vf * .12; if (c === player.car && c.vf > 150) { sfx('whoosh'); G.slowT = .9; } }
  if (!on && !c.air) c.h = 0; c.onRamp = on;
}
function land(c) {
  if (c === player.car) { G.shake = Math.max(G.shake || 0, 4); const air = c.airT; if (air > .55) { const bonus = Math.round((40 + air * 120) / 10) * 10; G.cash += bonus; big('STUNT!', `+$${bonus}  ·  ${air.toFixed(1)} s of air`, '#ffd23f', 1.8); sfx('cash'); G.jumpFlag = true; loveEvent('jump'); } sfx('crash', .6); }
  c.airT = 0;
}
export function explode(c) {
  c.dead = true; c.fire = 0; c.burnT = 12; c.vx *= .3; c.vy *= .3; c.mesh.material = [BURNT, BURNT, BURNT];
  for (let k = 0; k < 44; k++) part(c.x, c.y, c.gh + 8, rnd(-170, 170), rnd(-170, 170), rnd(40, 270), rnd(.4, 1.1), k % 3 ? [1, .5, .12] : [1, .82, .35], 1);
  for (let k = 0; k < 28; k++) part(c.x + rnd(-12, 12), c.y + rnd(-12, 12), c.gh + 10, rnd(-40, 40), rnd(-40, 40), rnd(30, 90), rnd(1.6, 3.2), [.22, .22, .24], 0);
  explosionFlash(c.x, c.gh + 12, c.y); const q = ppos(), d = dist(c.x, c.y, q.x, q.y); if (d < 900) { sfx('boom', 1 - d / 900); G.shake = Math.max(G.shake || 0, Math.max(0, 12 - d / 60)); }
  for (const o of G.cars) { if (o === c || o.gone) continue; const dd = dist(o.x, o.y, c.x, c.y); if (dd < 110) { const k = 1 - dd / 110; o.vx += (o.x - c.x) / (dd + 1) * 260 * k; o.vy += (o.y - c.y) / (dd + 1) * 260 * k; dmg(o, 45 * k); } }
  for (const p of G.peds) { const dd = dist(p.x, p.y, c.x, c.y); if (dd < 110 && p.mode !== 'down') knock(p, (p.x - c.x) / (dd + 1) * 260, (p.y - c.y) / (dd + 1) * 260); }
  witness(c.x, c.y, 'boom');
  if (player.car === c) wrecked(); else if (player.mode === 'foot' && G.state === 'play' && dist(player.x, player.y, c.x, c.y) < 80) { player.downT = 1.4; player.vx = (player.x - c.x) * 3; player.vy = (player.y - c.y) * 3; }
  if (c.spot) { c.spot.car = null; c.spot = null; }
}
export function ejectDriver(c) {
  const fx = Math.cos(c.a), fy = Math.sin(c.a), wasCop = c.driver === 'cop'; const p = makePed(c.x + fy * (c.w / 2 + 9), c.y - fx * (c.w / 2 + 9));
  if (wasCop) Object.assign(p, { cop: true, shirt: '#22305a', pants: '#1a2140', hair: '#141826', long: false, mode: G.wanted > 0 ? 'cop' : 'return' }); else fleeFrom(p, player.x, player.y, 2.5);
  c.driver = null; c.ai = null; c.siren = false; G.peds.push(p); return p;
}

/* ---------- AI: driving the real street network ---------- */
const _p = [0, 0, 0], _q = [0, 0, 0];
const CRUISE = [150, 135, 122, 100, 55, 70];
const lanesN = (e, dir) => dir > 0 ? e.lf : e.lb;
// lane centre for travel in this direction, or the middle of the road when driving the wrong way
function laneAt(e, dir, k, d, out) { if (lanesN(e, dir) > 0) return lanePt(e, dir, k, d, out); const s = dir > 0 ? d : e.len - d; linePt(e, s, 0, out); if (dir < 0) out[2] += Math.PI; return out; }
const endNode = ai => ai.dir > 0 ? ai.e.b : ai.e.a;
function headAt(e, dir, d) { return laneAt(e, dir, 0, clamp(d, 0, e.len), _q)[2]; }
// choose where to go at the next junction: mostly straight on, bigger roads preferred; cops head for their goal
function pickNext(c, goal) {
  const ai = c.ai, n = RN[endNode(ai)], h0 = headAt(ai.e, ai.dir, ai.e.len - 1), wrong = !!goal;
  let opts = (wrong ? n.all : n.out).filter(o => o.e !== ai.e && o.e.drive);
  if (!opts.length) opts = n.all.filter(o => o.e.drive);   // dead end: turn round
  if (!opts.length) return null;
  let best = null, bs = -1e9, tot = 0; const w = [];
  for (const o of opts) {
    const turn = Math.abs(angDiff(headAt(o.e, o.dir, 1), h0)); let s;
    if (goal) { const far = RN[o.dir > 0 ? o.e.b : o.e.a]; s = -Math.hypot(far.x - goal.x, far.y - goal.y) - turn * 40 + Math.random() * 60 - (ai.prevN === (o.dir > 0 ? o.e.b : o.e.a) ? 400 : 0); if (s > bs) { bs = s; best = o; } }
    else { const wt = (Math.cos(turn) + 1.25) * (o.e.cls <= 1 ? 1.5 : o.e.cls === 2 ? 1.2 : o.e.cls >= 4 ? .12 : 1) * (turn > 2.6 ? .05 : 1); w.push(wt); tot += wt; }
  }
  if (goal) return best;
  let r = Math.random() * tot; for (let i = 0; i < opts.length; i++) { r -= w[i]; if (r <= 0) return opts[i]; } return opts[0];
}
function setRoute(c, e, dir, k) { const ai = c.ai; ai.prevN = ai.e ? (ai.dir > 0 ? ai.e.a : ai.e.b) : -1; ai.e = e; ai.dir = dir; ai.k = Math.max(0, Math.min(k, Math.max(1, lanesN(e, dir)) - 1)); ai.nx = null; }
// keep the car's position along its road up to date and step onto the next road at the junction
function followRoad(c, goal) {
  const ai = c.ai; let e = ai.e; const pr = lineProj(e, c.x, c.y); ai.d = ai.dir > 0 ? pr[0] : e.len - pr[0]; ai.lat = pr[2];
  if (!ai.nx && ai.d > e.len - 260) ai.nx = pickNext(c, goal);
  if (ai.d > e.len - 6 && ai.nx) { const nx = ai.nx; setRoute(c, nx.e, nx.dir, ai.k); e = ai.e; const p2 = lineProj(e, c.x, c.y); ai.d = ai.dir > 0 ? p2[0] : e.len - p2[0]; }
  // aim at a point ahead on the lane, carrying on into the next road round corners
  const sp = Math.hypot(c.vx, c.vy), L = 34 + sp * .42; let tx, ty;
  if (ai.d + L <= e.len || !ai.nx) { laneAt(e, ai.dir, ai.k, Math.min(e.len, ai.d + L), _p); tx = _p[0]; ty = _p[1]; }
  else { const nx = ai.nx; laneAt(nx.e, nx.dir, Math.min(ai.k, Math.max(1, lanesN(nx.e, nx.dir)) - 1), Math.min(nx.e.len, ai.d + L - e.len), _p); tx = _p[0]; ty = _p[1]; }
  return [tx, ty, sp];
}
export function trafficAI(c, dt) {
  if (c.ai.argueT > 0) { c.ai.argueT -= dt; c.inp.t = 0; c.inp.b = 1; c.inp.s = 0; c.inp.h = 0; return; }
  if (!c.ai.e) { const keep = c.ai.cruise; toTraffic(c); if (keep) c.ai.cruise = keep; if (!c.ai.e) { c.inp.t = 0; c.inp.b = 1; return; } }
  const ai = c.ai;
  const [tx, ty, sp] = followRoad(c), e = ai.e, dA = angDiff(Math.atan2(ty - c.y, tx - c.x), c.a);
  let tgt = ai.cruise * CRUISE[e.cls] / 125; if (Math.abs(dA) > .35) tgt = Math.min(tgt, 70);
  // slow for the corner ahead
  const toEnd = e.len - ai.d; if (ai.nx && toEnd < 160) { const turn = Math.abs(angDiff(headAt(ai.nx.e, ai.nx.dir, 4), headAt(e, ai.dir, e.len - 1))); if (turn > .45) tgt = Math.min(tgt, lerp(tgt, turn > 1.2 ? 52 : 80, clamp((160 - toEnd) / 110, 0, 1))); }
  // traffic lights: stop at the line on red and amber, unless too close to stop
  const st = e.stops[ai.dir]; if (st) for (const s of st) { const dd = s.d - ai.d; if (dd < -3) continue; if (dd > 170) break; const ls = lightState(s.c, s.g, G.T);
    if (ls !== 2 && !(ls === 1 && dd < 28)) tgt = Math.min(tgt, clamp((dd - 6) * 2.2, 0, ai.cruise)); break; }
  let blocked = false;
  if (ai.ig > 0) ai.ig -= dt; else {
    const cf = Math.cos(c.a), cs = Math.sin(c.a); const chk = (x, y, len, w) => { const dx = x - c.x, dy = y - c.y; if (dx * dx + dy * dy > 12000) return false; const al = dx * cf + dy * cs, lat = -dx * cs + dy * cf; return al > 0 && al < len && Math.abs(lat) < w; };
    for (const o of G.cars) { if (o === c || o.gone) continue; if (chk(o.x, o.y, c.l / 2 + o.l / 2 + 26, 17)) { blocked = true; break; } }
    if (!blocked) for (const p of G.peds) { if (p.mode !== 'down' && chk(p.x, p.y, c.l / 2 + 30, 14)) { blocked = true; break; } }
    if (!blocked && player.mode === 'foot' && G.state !== 'title' && chk(player.x, player.y, c.l / 2 + 34, 15)) blocked = true;
  }
  if (blocked) { ai.wait += dt; if (ai.wait > 1.8 && !ai.honked && G.state === 'play' && dist(c.x, c.y, ppos().x, ppos().y) < 380) { ai.honked = 1; sfx('honk'); witness(c.x, c.y, 'horn', c); } if (ai.wait > 4.5) { ai.ig = 1.4; ai.wait = 0; ai.honked = 0; } c.inp.t = 0; c.inp.b = 1; }
  else { ai.wait = 0; ai.honked = 0; c.inp.t = sp < tgt ? 1 : 0; c.inp.b = sp > tgt + 30 ? .7 : tgt < 5 && sp > 2 ? 1 : 0; }
  c.inp.s = clamp(dA * 2.4, -1, 1); c.inp.h = 0;
  // wedged against a kerb or a wall: back up and try again, or quietly leave if nobody is looking
  if (sp < 12 && !blocked && tgt > 5) ai.stk = (ai.stk || 0) + dt; else ai.stk = 0;
  if (ai.stk > 3.5) { ai.stk = 0; if (!seenByCam(c.x, c.y)) { removeCar(c); return; } ai.rev = 1.2; }
  if (ai.rev > 0) { ai.rev -= dt; c.inp.t = 0; c.inp.b = 1; c.inp.s = -c.inp.s; }
  // knocked far off the road (a crash, a ramp): find the nearest road again
  if (ai.lat > 90 * 90) { ai.e = null; }
}
// put a car onto the road network where it stands, heading the way it faces
export function toTraffic(c) {
  c.siren = false; c.driver = 'npc'; const r = nearestRoad(c.x, c.y, 600, e => e.drive && e.cls <= 4);
  c.ai = { kind: 'traffic', e: null, dir: 1, k: 0, d: 0, nx: null, cruise: 125, wait: 0, ig: 0 }; if (!r) return;
  const h = linePt(r.e, r.s, 0, _p)[2]; let dir = Math.cos(angDiff(c.a, h)) >= 0 ? 1 : -1; if (!lanesN(r.e, dir)) dir = -dir; if (!lanesN(r.e, dir)) return;
  setRoute(c, r.e, dir, (Math.random() * lanesN(r.e, dir)) | 0);
}
export function copAI(c, dt) {
  const ai = c.ai; if (ai.block) { c.inp.t = 0; c.inp.b = 1; c.inp.s = 0; c.inp.h = 0; if (G.wanted === 0) c.siren = false; return; }
  if (G.wanted === 0) { toTraffic(c); return trafficAI(c, dt); }
  const seen = G.evade <= 0, tgt = ppos(), gx = seen ? tgt.x : lastSeen.x, gy = seen ? tgt.y : lastSeen.y, d = dist(c.x, c.y, gx, gy), sp = Math.hypot(c.vx, c.vy); let ax, ay, t = 1, b = 0;
  if (d < (ai.bestD ?? 1e9) - 10) { ai.bestD = d; ai.noProg = 0; } else ai.noProg = (ai.noProg || 0) + dt;
  if (!seen && G.rep && (d < 150 || (d < 520 && ai.noProg > 2.5)) && !ai.out) { c.inp.t = 0; c.inp.b = 1; c.inp.s = 0; c.inp.h = 0; if (sp < 60) { ai.out = true; spawnOfficer(c); } return; }
  if (seen && player.mode === 'foot' && d < 160) { c.inp.t = 0; c.inp.b = 1; c.inp.s = 0; c.inp.h = 0; if (!ai.out && sp < 60) { ai.out = true; spawnOfficer(c); } return; }
  if (seen && d < 320) { ax = gx + (tgt.vx || 0) * .3; ay = gy + (tgt.vy || 0) * .3; ai.e = null; }
  else {
    if (!ai.e) { const r = nearestRoad(c.x, c.y, 700); if (r) { const h = linePt(r.e, r.s, 0, _p)[2], dir = Math.cos(angDiff(c.a, h)) >= 0 ? 1 : -1; ai.e = null; setRoute(c, r.e, dir, 0); } }
    // heading the wrong way down a long road: swing round instead of driving off
    if (ai.e && d > 400 && !(ai.utT > 0)) { const h = linePt(ai.e, clamp(ai.dir > 0 ? (ai.d || 0) : ai.e.len - (ai.d || 0), 0, ai.e.len), 0, _p)[2] + (ai.dir < 0 ? Math.PI : 0); if (Math.cos(h) * (gx - c.x) + Math.sin(h) * (gy - c.y) < -.35 * d) { setRoute(c, ai.e, -ai.dir, 0); ai.utT = 5; } }
    ai.utT = (ai.utT || 0) - dt;
    if (ai.e) { const f = followRoad(c, { x: gx, y: gy }); ax = f[0]; ay = f[1]; } else { ax = gx; ay = gy; }
  }
  const dA = angDiff(Math.atan2(ay - c.y, ax - c.x), c.a); let s = clamp(dA * 2.6, -1, 1); if (Math.abs(dA) > 1.3 && sp > 180) { t = 0; b = .7; }
  if (ai.rev > 0) { ai.rev -= dt; t = 0; b = 1; s = -s; } else if (sp < 25) { ai.stuck += dt; if (ai.stuck > 1.1) { ai.rev = .9; ai.stuck = 0; } } else ai.stuck = Math.max(0, ai.stuck - dt);
  c.inp.t = t; c.inp.b = b; c.inp.s = s; c.inp.h = 0;
}
function spawnOfficer(c) { const fx = Math.cos(c.a), fy = Math.sin(c.a);
  if (c.swat) { for (let k = 0; k < 3; k++) { const p = makePed(c.x + fy * (c.w / 2 + 9) - fx * (k - 1) * 12, c.y - fx * (c.w / 2 + 9) - fy * (k - 1) * 12, { cop: true, swat: true, mode: 'cop', shirt: '#1b1f24', pants: '#1b1f24', hair: '#0c0d10', long: false, hp: 240 }); p.hp = 240; if (!k) say(p, pick(['SWAT! On the ground!', 'Go, go, go!', 'Target in sight!'])); G.peds.push(p); } return; }
  const p = makePed(c.x + fy * (c.w / 2 + 9), c.y - fx * (c.w / 2 + 9), { cop: true, mode: 'cop', shirt: '#22305a', pants: '#1a2140', hair: '#141826', long: false }); say(p, pick(['Halt! Polizei!', 'Hands up!', 'Stop right there!'])); G.peds.push(p); }

/* ---------- spawning ---------- */
// in view of the camera: close by, or ahead and not hidden behind a building
export function seenByCam(x, y, m, cone) {
  const cp = camera.position, dx = x - cp.x, dz = y - cp.z, d = Math.hypot(dx, dz); if (d < 160) return true; const dir = camera.getWorldDirection(_v); const f = (dx * dir.x + dz * dir.z) / (d * Math.hypot(dir.x, dir.z) + 1e-6);
  if (!(f > (cone || .2) && d < 1600 + (m || 0))) return false;
  if (d > 280) for (let i = 1; i < 18; i++) { const t = i / 18, h = cp.y + (12 - cp.y) * t; if (solidAt3(cp.x + dx * t, cp.z + dz * t, h)) return false; }
  return true;
}
const _v = new THREE.Vector3();
// a lane position on a real road somewhere around (x, y), between r0 and r1 away
function roadSpot(f, r0, r1, ok) {
  for (let k = 0; k < 8; k++) {
    const an = Math.random() * TAU, R = rnd(r0, r1), r = nearestRoad(f.x + Math.cos(an) * R, f.y + Math.sin(an) * R, 260, ok); if (!r) continue;
    const dirs = [1, -1].filter(d => lanesN(r.e, d) > 0); if (!dirs.length) continue; const dir = pick(dirs), k2 = (Math.random() * lanesN(r.e, dir)) | 0;
    const d = clamp(dir > 0 ? r.s : r.e.len - r.s, 10, Math.max(10, r.e.len - 30)); const p = lanePt(r.e, dir, k2, d, [0, 0, 0]);
    const dd = dist(p[0], p[1], f.x, f.y); if (dd < r0 * .9 || dd > r1 * 1.1 || p[0] < PLAY.x0 || p[0] > PLAY.x1 || p[1] < PLAY.y0 || p[1] > PLAY.y1) continue;
    return { e: r.e, dir, k: k2, d, x: p[0], y: p[1], a: p[2] };
  }
  return null;
}
export function spawnTraffic(f, force) {
  const s = roadSpot(f, force ? 200 : 600, 1400, e => e.drive && e.cls <= 3); if (!s) return false;
  if (!force && seenByCam(s.x, s.y, 0, .55)) return false; if (G.cars.some(c => !c.gone && (c.driver ? Math.abs(c.x - s.x) < 70 && Math.abs(c.y - s.y) < 70 : Math.hypot(c.x - s.x, c.y - s.y) < 22))) return false;
  const c = makeCar(pickW(TT), s.x, s.y, s.a); c.driver = 'npc'; c.ai = { kind: 'traffic', e: null, dir: 1, k: 0, d: 0, nx: null, cruise: rnd(105, 150), wait: 0, ig: 0 }; setRoute(c, s.e, s.dir, s.k);
  const v = c.ai.cruise * .7; c.vx = Math.cos(s.a) * v; c.vy = Math.sin(s.a) * v; G.cars.push(c); return true;
}
export function spawnCop(f, kind) {
  const s = roadSpot(f, 600, 1150, e => e.drive && e.cls <= 3); if (!s || seenByCam(s.x, s.y, -600)) return;
  const c = makeCar(kind === 'swat' ? 'van' : 'police', s.x, s.y, s.a); if (kind === 'swat') { c.swat = true; c.name = 'SWAT'; repaint(c, '#161b24'); } c.driver = 'cop'; c.siren = true; c.ai = { kind: 'cop', e: null, dir: 1, k: 0, d: 0, nx: null, stuck: 0, rev: 0, out: false }; setRoute(c, s.e, s.dir, s.k); G.cars.push(c);
}
// parked cars: each bay decides whether it is taken when it comes into range, so the streets stay full but not packed
export function fillSpots(force, f) {
  for (const s of spots) {
    if (s.car && !s.car.gone) continue; s.car = null; const d = dist(s.x, s.y, f.x, f.y);
    if (d > (force ? 1300 : 1500)) { s.dec = undefined; continue; }
    if (s.dec === undefined) s.dec = s.type !== 'any' || Math.random() < .5; if (!s.dec) continue;
    if (!force && (d < 900 || seenByCam(s.x, s.y))) continue;
    const type = s.type === 'police' ? 'police' : s.type === 'sports' ? 'sports' : pickW(TT); const c = makeCar(type, s.x, s.y, s.a, s.col); c.spot = s; s.car = c; G.cars.push(c); }
}
export function carSpawnTick(f) {
  let n = 0; for (const c of G.cars) if (c.driver === 'npc' && dist(c.x, c.y, f.x, f.y) < 1600) n++;
  const want = Math.round(20 * (G.hour > 1 && G.hour < 5.5 ? .45 : 1)); for (let k = 0; k < 8 && n < want; k++) if (spawnTraffic(f)) n++;
  for (const c of G.cars) { if (c.gone || c === player.car) continue; const d = dist(c.x, c.y, f.x, f.y); let rm = false;
    if (c.driver === 'npc' && d > 2200 && !seenByCam(c.x, c.y)) rm = true; if (c.driver === 'cop' && G.wanted === 0 && d > 1300 && !seenByCam(c.x, c.y)) rm = true; if (c.driver === 'cop' && d > 2300) rm = true;
    if (c.driver === null && !c.spot && d > 2300) rm = true; if (c.driver === null && c.spot && d > 1700 && !seenByCam(c.x, c.y) && c.spot.type === 'any') { c.spot.dec = undefined; rm = true; }
    if (c.dead && c.burnT <= 0 && !seenByCam(c.x, c.y)) rm = true; if (rm) removeCar(c); }
  G.cars = G.cars.filter(c => !c.gone); fillSpots(false, f);
}

/* ---------- per-frame update and visuals ---------- */
export function updateCars(dt) {
  for (const c of G.cars) {
    if (c.gone) continue;
    if (c.dead) { c.burnT -= dt; if (c.burnT > 0 && Math.random() < dt * 6) part(c.x + rnd(-8, 8), c.y + rnd(-6, 6), c.gh + 12, rnd(-10, 10), rnd(-10, 10), rnd(15, 35), rnd(1.5, 2.5), [.22, .22, .24], 0); c.inp.t = 0; c.inp.b = 1; c.inp.s = 0; c.inp.h = 0; }
    else if (c.driver === 'npc') trafficAI(c, dt); else if (c.driver === 'cop') copAI(c, dt); else if (c.driver === null) { c.inp.t = 0; c.inp.s = 0; c.inp.h = 0; c.inp.b = c.roll2 > 0 ? 0 : 1; c.roll2 -= dt; }
    if (c.driver === null && !c.fire && !c.air && c.vx * c.vx + c.vy * c.vy < 1) { c.vx = c.vy = 0; continue; }
    physCar(c, dt); collideCar(c); checkRamps(c); c.gh = groundH(c.x, c.y);
    if (c.fire > 0) { c.fire -= dt; if (Math.random() < dt * 30) part(c.x + Math.cos(c.a) * c.l * .3, c.y + Math.sin(c.a) * c.l * .3, c.gh + 10, rnd(-12, 12), rnd(-12, 12), rnd(20, 50), rnd(.4, .8), [1, .45 + Math.random() * .4, .12], 1); if (c.fire <= 0) explode(c); }
    else if (!c.dead && c.hp < c.maxhp * .35 && Math.random() < dt * 8) part(c.x + Math.cos(c.a) * c.l * .35, c.y + Math.sin(c.a) * c.l * .35, c.gh + 10, rnd(-6, 6), rnd(-6, 6), rnd(15, 30), rnd(.8, 1.4), [.55, .55, .57], 0);
  }
  const cs = G.cars; for (let i = 0; i < cs.length; i++) for (let j = i + 1; j < cs.length; j++) carCar(cs[i], cs[j]);
}
const mW = new THREE.Matrix4(), mL = new THREE.Matrix4(), eL = new THREE.Euler(0, 0, 0, 'YXZ'), qL = new THREE.Quaternion(), vL = new THREE.Vector3(), sL = new THREE.Vector3(1, 1, 1);
export function syncCars(dt) {
  const cp = camera.position; let wi = 0, li = 0; const night = G.night;
  LIGHTMAT.color.setScalar(lerp(.55, 1.4, night));
  const ph = (G.T * 6 | 0) % 2;
  for (const c of G.cars) {
    if (c.gone) continue; const d = dist(c.x, c.y, cp.x, cp.z), vis = d < 1700; c.mesh.visible = vis; if (!vis) continue;
    const acc = (c.vf - c.pvf) / Math.max(dt, 1e-3); c.pvf = c.vf;
    c.pitch = lerp(c.pitch, c.air ? clamp(c.vh * .0012, -.35, .35) : clamp(acc * .00012, -.06, .06), .15); c.roll = lerp(c.roll, clamp(-(c.vf || 0) * (c.yr || 0) * .00025, -.09, .09), .15);
    c.mesh.position.set(c.x, c.gh + c.h, c.y); c.mesh.rotation.set(c.roll, -c.a, c.pitch); c.mesh.updateMatrix();
    const hs = 1 - Math.min(.5, c.h / 120); blob(c.x, c.y, c.gh, c.l * 1.25 * hs, c.w * 1.6 * hs, c.a);
    if (d < 900 && wi < 436) { const hx = c.l / 2, hz = c.w / 2;
      for (const [sx, sz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) { vL.set(sx * hx * .6, 3.9, sz * (hz - 1.5)); eL.set(0, sx > 0 ? -c.steer : 0, c.spin); qL.setFromEuler(eL); mL.compose(vL, qL, sL); mW.multiplyMatrices(c.mesh.matrix, mL); WHEELS.setMatrixAt(wi++, mW); } }
    const fx = Math.cos(c.a), fy = Math.sin(c.a), rx = -fy, ry = fx, top = c.gh + c.h;
    if (!c.dead && (c.driver || c === player.car)) {
      if (night > .15) { beam(c.x + fx * c.l * .5, top + .3, c.y + fy * c.l * .5, c.a); for (const s of [-1, 1]) glow(c.x + fx * (c.l / 2 + .5) + rx * s * (c.w / 2 - 3), top + c.mesh.geometry.boundingSphere.radius * 0 + 7.6, c.y + fy * (c.l / 2 + .5) + ry * s * (c.w / 2 - 3), 1, .9, .7, false); }
      const brake = c.inp.b > 0 && c.vf > 5; if (night > .15 || brake) for (const s of [-1, 1]) glow(c.x - fx * (c.l / 2 + .5) + rx * s * (c.w / 2 - 3), top + 7.6, c.y - fy * (c.l / 2 + .5) + ry * s * (c.w / 2 - 3), brake ? 1.2 : .45, .05, .03, brake);
    }
    if ((c.type === 'police' || c.swat) && li < 98) { const on = c.siren && !c.dead, t = CT[c.type].top + 1.2;
      for (const s of [-1, 1]) { const lz = s * 2.4; vL.set(0, t, lz); vL.applyMatrix4(c.mesh.matrix); dummyPos(LBAR, li, vL, c.a); LBAR.setColorAt(li, _lc.setRGB(...(s < 0 ? (on && ph ? [6, .3, .2] : [.35, .05, .05]) : (on && !ph ? [.4, 1, 7] : [.05, .08, .35])))); li++;
        if (on && ((s < 0) === !!ph)) glow(vL.x, vL.y + 1, vL.z, s < 0 ? 1.4 : .2, s < 0 ? .1 : .3, s < 0 ? .08 : 1.6, true); } }
  }
  WHEELS.count = wi; WHEELS.instanceMatrix.needsUpdate = true; LBAR.count = li; LBAR.instanceMatrix.needsUpdate = true; if (LBAR.instanceColor) LBAR.instanceColor.needsUpdate = true;
}
const _lc = new THREE.Color(), _o = new THREE.Object3D();
function dummyPos(m, i, v, a) { _o.position.copy(v); _o.rotation.set(0, -a, 0); _o.updateMatrix(); m.setMatrixAt(i, _o.matrix); }
export { pickW, TT };
