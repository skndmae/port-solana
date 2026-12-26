// Port Solana: car models, driving physics, traffic and police AI.
import * as THREE from 'three';
import { TAU, clamp, lerp, angDiff, dist, rnd, pick, ramps, spots, G, player, ppos, lastSeen, pushOut, groundH, solidAt3, PLAY, INN } from './core.js';
import { RN, RE, lanePt, linePt, lineProj, nearestRoad, lightState, laneOff, K, STOPS } from './city.js';
import { scene, camera, part, blob, beam, glow, instanced, explosionFlash, REFL, canvasTex, mergeGeometries, shadowNear, nearShadows } from './gfx.js';
import { buildCar, buildWheel, carInfo as shapeInfo } from './carmodel.js';
import { makePed, fleeFrom, say, knock, witness, spawnArguer } from './people.js';
import { sfx } from './audio.js';
import { raiseWanted, bumpWanted, toast, big, wrecked, pedHit } from './game.js';
import { loveEvent } from './love.js';
import { cabGlass } from './cockpit.js';

export const CT = {
  compact: { l: 34, w: 18, bh: 9, cab: [-.82, .3], top: 16.5, max: 290, acc: 250, grip: 9, hp: 90, mass: 1, names: ['Pebble', 'Breeze', 'Kiwi'] },
  sedan: { l: 40, w: 19, bh: 9.8, cab: [-.55, .25], top: 16.6, max: 320, acc: 270, grip: 8.5, hp: 110, mass: 1.1, names: ['Meridian', 'Solace', 'Harbor'] },
  taxi: { l: 40, w: 19, bh: 9.8, cab: [-.55, .25], top: 16.6, max: 320, acc: 280, grip: 8.5, hp: 110, mass: 1.1, names: ['Cab'] },
  police: { l: 42, w: 20, bh: 9.8, cab: [-.5, .25], top: 16.6, max: 410, acc: 370, grip: 9, hp: 170, mass: 1.5, names: ['Streifenwagen'] },
  sports: { l: 40, w: 20.5, bh: 8, cab: [-.42, .14], top: 13.4, max: 440, acc: 400, grip: 8, hp: 95, mass: 1, names: ['Riptide', 'Flare', 'Sundart'] },
  van: { l: 46, w: 22, bh: 10.5, cab: [-.95, .42], top: 22, max: 250, acc: 200, grip: 8, hp: 150, mass: 1.7, names: ['Haulmate', 'Shoebox'] },
  bus: { l: 112, w: 25, bh: 12, cab: [-.97, .88], top: 31, max: 215, acc: 150, grip: 7, hp: 320, mass: 4.2, names: ['City Line'] },
  pickup: { l: 44, w: 21, bh: 10.5, cab: [-.12, .36], top: 18, max: 300, acc: 260, grip: 8, hp: 140, mass: 1.4, names: ['Dune Hopper', 'Ranch Hand'] }
};
// what stands at a German kerb: mostly grey, black and white, then blue and red, and now and then somebody with an opinion
const CCOL = [['#8d949b', 11], ['#5b6470', 9], ['#b9c0c9', 9], ['#3a3f46', 6], ['#1d2027', 13], ['#101216', 8], ['#f4f4f2', 14], ['#e4e2da', 5], ['#0e2a4a', 5], ['#1f5fae', 5], ['#3f7fb5', 3], ['#a51f29', 5], ['#d62f3a', 3], ['#1e5a3f', 2], ['#5c6b4a', 1.4], ['#7a5a3c', 1.8], ['#c9b48a', 1.4], ['#d9772a', 1.3], ['#e6bd2e', 1], ['#178c80', .9], ['#6b3d86', .5]];
const SPORTY = [['#d62f3a', 5], ['#f2c230', 2.4], ['#1f6fd6', 3], ['#101216', 4], ['#f4f4f2', 3], ['#5b6470', 3], ['#f28a2e', 1.6], ['#1e9e5a', 1], ['#7c3fd1', .8]];
const TT = [['compact', 3], ['sedan', 4], ['taxi', 1.4], ['van', 1.1], ['pickup', 1.2], ['sports', .9]];
const pickW = a => { let s = 0; for (const x of a) s += x[1]; let r = Math.random() * s; for (const x of a) { r -= x[1]; if (r <= 0) return x[0]; } return a[0][0]; };

/* ---------- car geometry ---------- */
const DARK = new THREE.MeshPhysicalMaterial({ color: 0x0d1720, metalness: .35, roughness: .16, clearcoat: 1, clearcoatRoughness: .15 });   // (any smoother and the sun in them is a white square)
REFL.add(DARK);
// the windows of the car you are in: you can look into it (cockpit.js builds what there is to see)
export const OWNGLASS = new THREE.MeshPhysicalMaterial({ color: 0x16222b, metalness: .1, roughness: .14, clearcoat: 1, clearcoatRoughness: .14, transparent: true, opacity: .3, depthWrite: false }); REFL.add(OWNGLASS);
export const LIGHTMAT = new THREE.MeshBasicMaterial({ vertexColors: true }), LAMPOFF = new THREE.MeshBasicMaterial({ vertexColors: true });   // LAMPOFF: nobody at the wheel
const BURNT = new THREE.MeshStandardMaterial({ color: 0x1d1d20, roughness: .95 });
const paintCache = {};
// black trim (bumpers, sills, wheel wells) is painted with a dark vertex colour: here it loses the gloss, so it reads as matte plastic
const matteTrim = sh => { sh.fragmentShader = sh.fragmentShader.replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\n  { float paintK = step(.5, vColor.r + vColor.g + vColor.b); material.clearcoat *= paintK; material.roughness = mix(.62, material.roughness, paintK); }'); };
function paintMat(col) { if (paintCache[col]) return paintCache[col]; const m = paintCache[col] = new THREE.MeshPhysicalMaterial({ color: col, metalness: .25, roughness: .38, clearcoat: 1, clearcoatRoughness: .06, vertexColors: true }); m.onBeforeCompile = matteTrim; REFL.add(m); return m; }
// shapes come from carmodel.js: a near and a far version per type, built on first use
const GEO = {}, INFO = {};
export const carGeo = (type, q) => (GEO[type] || (GEO[type] = []))[q] || (GEO[type][q] = buildCar(type, CT[type], q));
export const carInfo = type => INFO[type] || (INFO[type] = shapeInfo(type, CT[type]));
const lodOf = d => d > 900 ? 2 : d > 340 ? 1 : 0;
const RUBBER = new THREE.MeshStandardMaterial({ color: 0x151515, roughness: .85 }), RIM = new THREE.MeshStandardMaterial({ color: 0xcfd4da, metalness: .9, roughness: .25 });
const WCAP = 640, WCAP_FAR = 2000, WHEELS = nearShadows(instanced(buildWheel(false), [RUBBER, RIM], WCAP, true)), WHEELS_FAR = nearShadows(instanced(buildWheel(true), [RUBBER, RIM], WCAP_FAR, true));
const LBAR = instanced(new THREE.BoxGeometry(3, 1.8, 4.4), new THREE.MeshBasicMaterial(), 100);
{ const c = new THREE.Color(1, 0, 0); for (let i = 0; i < 100; i++) LBAR.setColorAt(i, c); }

// POLIZEI on both sides of a patrol car
let POL = null;
function polizei() {
  if (!POL) { const [x, y, z] = carInfo('police').door, t = canvasTex(512, 96, k => { k.clearRect(0, 0, 512, 96); k.font = '900 92px Outfit, Arial, sans-serif'; k.textAlign = 'center'; k.textBaseline = 'middle'; k.fillStyle = '#fff'; k.fillText('POLIZEI', 256, 52, 480); }), g = s => { const p = new THREE.PlaneGeometry(9.6, 1.8); if (s < 0) p.rotateY(Math.PI); return p.translate(x, y, s * (z + .14)); };
    POL = [mergeGeometries([g(1), g(-1)]), new THREE.MeshStandardMaterial({ map: t, transparent: true, roughness: .35, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: .12, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 })]; }
  return new THREE.Mesh(POL[0], POL[1]);
}
/* ---------- car objects ---------- */
export function makeCar(type, x, y, a, col) {
  const t = CT[type];
  const c = { type, x, y, a, vx: 0, vy: 0, vf: 0, vr: 0, yr: 0, pvf: 0, pitch: 0, roll: 0, l: t.l, w: t.w, max: t.max, acc: t.acc, grip: t.grip, hp: t.hp, maxhp: t.hp, mass: t.mass,
    col: col || (type === 'taxi' ? '#e6d4b2' : type === 'police' ? '#dfe4ea' : pickW(type === 'sports' ? SPORTY : CCOL)), name: pick(t.names), driver: null, ai: null, h: 0, vh: 0, air: false, airT: 0, onRamp: null,
    settle: 1, fire: 0, dead: false, burnT: 0, roll2: 0, siren: false, inp: { t: 0, s: 0, b: 0, h: 0 }, sk: null, skT: 0, spot: null, gone: false, gh: groundH(x, y), spin: 0, steer: 0 };
  c.mesh = new THREE.Mesh(carGeo(type, 0), [paintMat(c.col), DARK, LIGHTMAT]); c.lod = 0; c.mesh.rotation.order = 'YXZ'; c.mesh.castShadow = true; c.mesh.receiveShadow = true; scene.add(c.mesh);
  if (type === 'police') { c.decal = polizei(); c.mesh.add(c.decal); }
  return c;
}
export function repaint(c, col) { c.col = col; if (c.decal) { c.mesh.remove(c.decal); c.decal = null; } c.mesh.material = [paintMat(col), DARK, LIGHTMAT]; }
export function removeCar(c) { c.gone = true; if (c.mesh.parent) scene.remove(c.mesh); if (c.spot) { c.spot.car = null; c.spot = null; } }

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
  // traffic drives by a wanted acceleration (smooth, no on/off pedals); everyone but you holds still when braking
  // instead of rolling into reverse, unless they really mean to back up (rv)
  const aiDrive = !dead && c.driver === 'npc' && c.ai && i.acc != null && !i.rv, hold = c !== player.car && !i.rv;
  if (aiDrive) { const cap = c.acc * (1 - Math.max(0, vf) / c.max * .45);
    if (vf < -.5) { vf = Math.min(0, vf + 300 * dt); if (i.acc > 0) vf += Math.min(i.acc, cap) * dt; }   // nudged backwards by a bump: settle, don't charge forward into it again
    else { vf = Math.max(0, vf) + clamp(i.acc, -560, cap) * dt; if (vf < 0) vf = 0; } }   // braking stops the car, it never pushes it backwards
  else if (brk > 0) { if (hold) { vf = vf > 0 ? Math.max(0, vf - 560 * brk * dt) : Math.min(0, vf + 560 * brk * dt); } else if (vf > 10) vf -= 560 * brk * dt; else if (vf > -c.max * .35) vf -= c.acc * .55 * brk * dt; }
  else if (thr > 0) { if (vf < c.max) vf += c.acc * thr * dt * (vf < 0 ? 2.2 : 1) * (1 - Math.max(0, vf) / c.max * .45); }
  else vf -= Math.sign(vf) * Math.min(Math.abs(vf), 75 * dt);
  if (!aiDrive) vf -= vf * (sand ? 1.3 : .18) * dt; if (vf > c.max) vf = lerp(vf, c.max, .08); if (i.h) vf -= vf * .6 * dt;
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
// (soft: a slow nudge between two cars that are not yours does not bounce them apart)
export function carCar(a, b) {
  if (a.gone || b.gone || Math.abs(a.x - b.x) > 60 || Math.abs(a.y - b.y) > 60 || Math.abs(a.h - b.h) > 14) return;
  const ca = carCircles(a), cb = carCircles(b), ra = a.w / 2 + 1, rb = b.w / 2 + 1;
  for (const p of ca) for (const q of cb) { const dx = p[0] - q[0], dy = p[1] - q[1], d = Math.hypot(dx, dy), m = ra + rb;
    if (d < m && d > .001) { const nx = dx / d, ny = dy / d, pen = m - d, ta = a.mass + b.mass; a.x += nx * pen * b.mass / ta; a.y += ny * pen * b.mass / ta; b.x -= nx * pen * a.mass / ta; b.y -= ny * pen * a.mass / ta;
      const rv = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny; if (rv < 0) { const soft = rv > -90 && a.driver !== 'player' && b.driver !== 'player', j = -(soft ? 1.05 : 1.3) * rv / (1 / a.mass + 1 / b.mass); a.vx += j * nx / a.mass; a.vy += j * ny / a.mass; b.vx -= j * nx / b.mass; b.vy -= j * ny / b.mass; const imp = -rv;
        if (imp > 60) { dmg(a, (imp - 50) * .1); dmg(b, (imp - 50) * .1); crashFx((p[0] + q[0]) / 2, (p[1] + q[1]) / 2, a.gh + 6, imp, a === player.car ? a : b); onCarHit(a, b, imp, nx, ny); } } return; } }
}
let lastBump = 0;
function onCarHit(a, b, imp, nx, ny) {
  if (G.state !== 'play') return; const pc = player.car; if (!pc || (a !== pc && b !== pc)) return; const other = a === pc ? b : a;
  const toward = a === pc ? -(pc.vx * nx + pc.vy * ny) : (pc.vx * nx + pc.vy * ny);
  if (other.driver === 'cop' && toward > 50 && imp > 70 && G.T - lastBump > 4) { lastBump = G.T; if (G.wanted === 0) raiseWanted(1, 'Ramming a cop car? Bold.'); else if (G.wanted < 4) bumpWanted('Assaulting an officer'); }
  if (other.onHit) other.onHit(imp);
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
  c.dead = true; c.fire = 0; c.burnT = 12; c.vx *= .3; c.vy *= .3; c.mesh.material = [BURNT, BURNT, BURNT]; if (c.decal) { c.mesh.remove(c.decal); c.decal = null; }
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
/* ---------- traffic: a planned route, a smooth path along it, distance keeping and giving way ----------
   Every traffic car plans two or three streets ahead and drives along a path made of its lanes, with a curve through
   each junction. Speed comes from the Intelligent Driver Model (the standard model in traffic simulators): the car
   keeps a time gap to whatever is ahead on its path (cars, people, a red light, a junction it has to give way at),
   accelerates gently and brakes comfortably, and only brakes hard in a real emergency. */
const UK = K;                                            // world units per metre
const A_MAX = 2.6 * UK, B_COMF = 3 * UK, B_EMER = 560, T_GAP = 1.15, S_0 = 2 * UK, A_LAT = 3 * UK;
const STEP = 9, PMAX = 180;
let uidN = 1;
const _r = [0, 0, 0], _s = [0, 0, 0];
const endOf = (e, dir) => dir > 0 ? e.b : e.a, startOf = (e, dir) => dir > 0 ? e.a : e.b;
// how far before the end of a road the curve through the junction starts (half the widest crossing road)
function cutAt(e, node) { const key = node === e.a ? 'cA' : 'cB'; if (e[key] !== undefined) return e[key]; let w = 0; for (const o of RN[node].all) if (o.e !== e) w = Math.max(w, o.e.w); return e[key] = Math.min(e.len * .42, w / 2 + 1.2 * UK); }
function lanePos(e, dir, d, off, out) { const s = dir > 0 ? d : e.len - d; linePt(e, clamp(s, 0, e.len), off, out); if (dir < 0) out[2] += Math.PI; return out; }
const laneO = (e, dir, k) => lanesN(e, dir) > 0 ? laneOff(e, dir, k) : 0;
// which way the route bends from one road onto the next: + right, - left (radians)
function turnOf(e, dir, nx) { return angDiff(lanePos(nx.e, nx.dir, Math.min(4, nx.e.len), 0, _s)[2], lanePos(e, dir, Math.max(0, e.len - 4), 0, _r)[2]); }
// the lane to arrive in on the next road: the right lane after a right turn, the left lane after a left turn
function laneAfter(k, nx, turn) { const n = Math.max(1, lanesN(nx.e, nx.dir)); return turn > .5 ? n - 1 : turn < -.5 ? 0 : Math.min(k, n - 1); }
function laneBefore(k, e, dir, turn) { const n = Math.max(1, lanesN(e, dir)); return turn > .5 ? n - 1 : turn < -.5 ? 0 : Math.min(k, n - 1); }
// the next road at a junction, as pickNext but for any road on the route
function nextFrom(e, dir, prevN) {
  const n = RN[endOf(e, dir)], h0 = lanePos(e, dir, Math.max(0, e.len - 1), 0, _r)[2];
  let opts = n.out.filter(o => o.e !== e && o.e.drive && o.e.cls <= 4);
  if (!opts.length) opts = n.all.filter(o => o.e.drive);   // dead end (or the edge of the map): turn round
  if (!opts.length) return null;
  let tot = 0; const w = [];
  for (const o of opts) { const turn = Math.abs(angDiff(lanePos(o.e, o.dir, Math.min(1, o.e.len), 0, _s)[2], h0)); const wt = (Math.cos(turn) + 1.25) * (o.e.cls <= 1 ? 1.5 : o.e.cls === 2 ? 1.2 : o.e.cls >= 4 ? .12 : 1) * (turn > 2.6 ? .05 : 1) * (o.e === e ? .02 : 1); w.push(wt); tot += wt; }
  let r = Math.random() * tot; for (let i = 0; i < opts.length; i++) { r -= w[i]; if (r <= 0) return { e: opts[i].e, dir: opts[i].dir }; } return { e: opts[0].e, dir: opts[0].dir };
}
// plan the route ahead: the next road and the one after, the lanes to use and the turn at each junction
function planRoute(c) {
  const ai = c.ai;
  if (!ai.nx) { ai.nx = nextFrom(ai.e, ai.dir, ai.prevN); if (ai.nx) { ai.nx.turn = turnOf(ai.e, ai.dir, ai.nx); ai.nx.k = laneAfter(ai.k, ai.nx, ai.nx.turn); ai.want = laneBefore(ai.k, ai.e, ai.dir, ai.nx.turn); } }
  if (ai.nx && !ai.nx2 && ai.nx.e.len < 420) { const nx = ai.nx; ai.nx2 = nextFrom(nx.e, nx.dir, startOf(nx.e, nx.dir)); if (ai.nx2) { ai.nx2.turn = turnOf(nx.e, nx.dir, ai.nx2); nx.k = laneBefore(nx.k, nx.e, nx.dir, ai.nx2.turn); ai.nx2.k = laneAfter(nx.k, ai.nx2, ai.nx2.turn); } }
}
// lane offset on the current road at distance d, blending across a lane change
// (side steps, to pass a parked car or make room for one, are kept as + right of the way the car drives)
function offNow(ai, d) { const e = ai.e, dir = ai.dir; if (!lanesN(e, dir)) return 0; const side = ((ai.bypC || 0) + (ai.nudge || 0)) * (dir > 0 ? 1 : -1), o1 = laneOff(e, dir, ai.k), lc = ai.lc; if (!lc) return o1 + side; const o0 = laneOff(e, dir, lc.from), t = clamp((d - lc.s0) / Math.max(1, lc.s1 - lc.s0), 0, 1); return o0 + (o1 - o0) * t * t * (3 - 2 * t) + side; }
// the path ahead as points every few metres, with the distance along it
function buildPath(c, need) {
  const ai = c.ai, P = c.pth || (c.pth = { x: new Float32Array(PMAX), y: new Float32Array(PMAX), s: new Float32Array(PMAX), n: 0, end: 0 }); let n = 0, acc = 0;
  const push = (x, y) => { if (n) { const l = Math.hypot(x - P.x[n - 1], y - P.y[n - 1]); if (l < 1) return; acc += l; } if (n < PMAX) { P.x[n] = x; P.y[n] = y; P.s[n] = acc; n++; } };
  push(c.x, c.y);
  const legs = [{ e: ai.e, dir: ai.dir, from: ai.d, k: ai.k, cur: true }]; if (ai.nx) legs.push({ e: ai.nx.e, dir: ai.nx.dir, k: ai.nx.k }); if (ai.nx && ai.nx2) legs.push({ e: ai.nx2.e, dir: ai.nx2.dir, k: ai.nx2.k });
  P.end = 0;
  for (let i = 0; i < legs.length && acc < need; i++) {
    const L = legs[i], nx = legs[i + 1], e = L.e, d0 = i === 0 ? L.from + 2 : (L.cin || 0), cutE = nx ? cutAt(e, endOf(e, L.dir)) : 0, d1 = Math.max(d0, e.len - cutE);
    const off = d => L.cur ? offNow(ai, d) : laneO(e, L.dir, L.k);
    for (let d = d0; d <= d1 && acc < need; d += STEP) { lanePos(e, L.dir, d, off(d), _r); push(_r[0], _r[1]); }
    lanePos(e, L.dir, d1, off(d1), _r); push(_r[0], _r[1]);
    if (!nx) { P.end = acc; break; }   // nowhere to go after this road: the path ends here
    // the curve through the junction: from the end of this lane to the start of the next, bending round the corner
    const cutS = cutAt(nx.e, startOf(nx.e, nx.dir)); nx.cin = cutS;
    const x0 = _r[0], y0 = _r[1], h0 = _r[2]; lanePos(nx.e, nx.dir, cutS, laneO(nx.e, nx.dir, nx.k), _s); const x2 = _s[0], y2 = _s[1], h2 = _s[2];
    let cx = (x0 + x2) / 2, cy = (y0 + y2) / 2; const den = Math.cos(h0) * Math.sin(h2) - Math.sin(h0) * Math.cos(h2);
    if (Math.abs(den) > .08) { const t = ((x2 - x0) * Math.sin(h2) - (y2 - y0) * Math.cos(h2)) / den, ix = x0 + Math.cos(h0) * t, iy = y0 + Math.sin(h0) * t; if (t > 0 && Math.hypot(ix - x0, iy - y0) < 2.5 * (cutE + cutS) + 10) { cx = ix; cy = iy; } }
    for (let k = 1; k <= 6; k++) { const t = k / 6, u = 1 - t; push(u * u * x0 + 2 * u * t * cx + t * t * x2, u * u * y0 + 2 * u * t * cy + t * t * y2); }
  }
  P.n = n; P.len = acc; return P;
}
// a point at distance s along the path
function pathAt(P, s, out) { const n = P.n; if (n < 2) { out[0] = P.x[0]; out[1] = P.y[0]; return out; } let i = 1; while (i < n - 1 && P.s[i] < s) i++; const s0 = P.s[i - 1], s1 = P.s[i], t = s1 > s0 ? clamp((s - s0) / (s1 - s0), 0, 1) : 0; out[0] = P.x[i - 1] + (P.x[i] - P.x[i - 1]) * t; out[1] = P.y[i - 1] + (P.y[i] - P.y[i - 1]) * t; out[2] = Math.atan2(P.y[i] - P.y[i - 1], P.x[i] - P.x[i - 1]); return out; }
// the closest point of the path to (x, y) within reach: [distance along, distance off the path, heading there]
function onPath(P, x, y, reach) { let best = 1e18, bi = -1; for (let i = 1; i < P.n; i++) { if (P.s[i] > reach) break; const dx = x - P.x[i], dy = y - P.y[i], d = dx * dx + dy * dy; if (d < best) { best = d; bi = i; } }
  if (bi < 0) return null; const ax = P.x[bi - 1], ay = P.y[bi - 1], bx = P.x[bi], by = P.y[bi], vx = bx - ax, vy = by - ay, l2 = vx * vx + vy * vy || 1, t = clamp(((x - ax) * vx + (y - ay) * vy) / l2, 0, 1), px = ax + vx * t, py = ay + vy * t;
  return [P.s[bi - 1] + t * Math.sqrt(l2), Math.hypot(x - px, y - py), Math.atan2(vy, vx)]; }
// does car c have to give way at the junction ahead? (no lights: bigger road first, then the car from the right; left turns wait for oncoming traffic)
function mustYield(c, toEntry) {
  const ai = c.ai, N = endOf(ai.e, ai.dir), node = RN[N], hA = lanePos(ai.e, ai.dir, Math.max(0, ai.e.len - 4), 0, _r)[2], myTurn = ai.nx ? ai.nx.turn : 0, lit = node.ctrl >= 0;
  const rJ = cutAt(ai.e, N) + 6; let need = false; ai.yby = null;
  for (const b of G.cars) {
    if (b === c || b.gone || !b.ai || !b.ai.e || b.dead) continue; const bi = b.ai, vb = Math.hypot(b.vx, b.vy);
    // somebody already crossing in the junction (not just following my way): wait for them
    const dn = Math.hypot(b.x - node.x, b.y - node.y);
    if (dn < rJ && vb > 8 && bi.e !== ai.e && Math.cos(angDiff(b.a, hA)) < .85 && !(lit && Math.abs(angDiff(b.a, hA)) > 2.6)) { if (!lit) { need = true; ai.yby = b; break; } }
    if (endOf(bi.e, bi.dir) !== N || bi.e === ai.e) continue;
    const toB = bi.e.len - bi.d; if (toB > 150 + vb * 1.6 || toB < -5) continue;
    if (bi.why === 'car' && bi.gap < 30) continue;                       // stuck in a queue behind someone: not coming through yet
    if (toB > 30 && toB / Math.max(vb, 1) > 5) continue;                  // still far away: there is time to go first
    const hB = lanePos(bi.e, bi.dir, Math.max(0, bi.e.len - 4), 0, _s)[2], rel = angDiff(hB, hA), bTurn = bi.nx ? bi.nx.turn : 0;
    // left turn across oncoming traffic: wait for it (with or without lights)
    if (Math.abs(rel) > 2.3) { if (myTurn < -.5 && bTurn > -.5 && (vb > 10 || toB < 40)) { need = true; ai.yby = b; break; } continue; }
    if (lit) continue;   // the lights sort out the crossing directions
    let yieldTo = false;
    if (bi.e.cls < ai.e.cls - 0 && !(ai.e.cls <= 1 && bi.e.cls <= 1)) yieldTo = true;           // the bigger road has priority
    else if (bi.e.cls > ai.e.cls && !(ai.e.cls <= 1 && bi.e.cls <= 1)) yieldTo = false;
    else yieldTo = rel < -.6 && rel > -2.4;                                                        // equal roads: right before left
    if (!yieldTo) continue;
    // they are coming (or waiting at the line with priority): give way unless I am already well inside
    if (vb > 6 || toB < 30) { need = true; ai.yby = b; break; }
  }
  // cars each waiting for another (four at a crossing, or two waiting for each other): the one who has waited longest goes
  const yb = ai.yby; if (need && ai.yw > 3.5 && yb && yb.ai && yb.ai.yielding && (ai.yw > (yb.ai.yw || 0) + .3 || (Math.abs(ai.yw - (yb.ai.yw || 0)) <= .3 && c.uid < (yb.uid || 0)))) need = false;
  return need;
}
// Buses: they slow down for a bus stop on their side of the road, stand there for a few seconds with the brake on, then carry on
const BUS_STOPS = STOPS.filter(s => s.k === 0);
function nearBusStop(x, y, r) { for (const s of BUS_STOPS) if (Math.abs(s.x - x) < r && Math.abs(s.y - y) < r) return true; return false; }
function busTick(c, dt) {
  const a = c.ai; if (a.cr0 == null) a.cr0 = a.cruise;
  if (a.dwell > 0) { a.dwell -= dt; c.inp.acc = -B_COMF * 2; c.inp.b = 1; c.inp.t = 0; c.inp.s = 0; c.inp.h = 0; c.inp.rv = 0; if (a.dwell <= 0) a.cruise = a.cr0; return true; }
  const fx = Math.cos(c.a), fy = Math.sin(c.a), vf = c.vx * fx + c.vy * fy; let best = null, bd = 1e9;
  for (const s of BUS_STOPS) { const dx = s.x - c.x, dy = s.y - c.y; if (Math.abs(dx) > 150 || Math.abs(dy) > 150 || s === a.last) continue; const ahead = dx * fx + dy * fy, side = dx * -fy + dy * fx; if (ahead > 0 && ahead < 140 && Math.abs(side) < 30 && ahead < bd) { bd = ahead; best = s; } }
  if (best) { if (bd < 22 && vf < 70) { a.last = best; a.dwell = 4 + Math.random() * 3; return true; } a.cruise = Math.min(a.cr0, 38 + bd * .6); }
  else a.cruise = a.cr0; return false;
}
export function trafficAI(c, dt) {
  const ai = c.ai; if (!c.uid) c.uid = uidN++;
  if (c.type === 'bus' && busTick(c, dt)) return;
  if (ai.argueT > 0) { ai.argueT -= dt; c.inp.acc = -B_COMF * 2; c.inp.b = 1; c.inp.t = 0; c.inp.s = 0; c.inp.h = 0; c.inp.rv = 0; return; }
  if (!ai.e) { const keep = ai.cruise; toTraffic(c); if (keep) c.ai.cruise = keep; if (!c.ai.e) { c.inp.acc = -B_COMF; c.inp.b = 1; return; } return trafficAI(c, dt); }   // toTraffic gives the car a new brain: carry on with that one
  const vf = c.vx * Math.cos(c.a) + c.vy * Math.sin(c.a), v = Math.max(0, vf);
  // where am I on my road, and step onto the next road once I am through the junction
  let e = ai.e; let pr = lineProj(e, c.x, c.y); ai.d = ai.dir > 0 ? pr[0] : e.len - pr[0]; ai.lat = pr[2];
  planRoute(c);
  if (ai.nx) { const nx = ai.nx, p2 = lineProj(nx.e, c.x, c.y), d2 = nx.dir > 0 ? p2[0] : nx.e.len - p2[0];
    if (ai.d > e.len - 2 || (ai.d > e.len - cutAt(e, endOf(e, ai.dir)) - 4 && d2 > 1 && d2 < nx.e.len && p2[2] < pr[2])) {
      ai.prevN = startOf(nx.e, nx.dir); ai.e = nx.e; ai.dir = nx.dir; ai.k = nx.k || 0; ai.lc = null; ai.byp = 0; ai.bypObj = null; ai.nx = ai.nx2 || null; ai.nx2 = null; ai.yw = 0;
      e = ai.e; pr = lineProj(e, c.x, c.y); ai.d = ai.dir > 0 ? pr[0] : e.len - pr[0]; ai.lat = pr[2]; planRoute(c);
      if (ai.nx) ai.want = laneBefore(ai.k, e, ai.dir, ai.nx.turn); } }
  // change lanes in good time before a turn, when the lane beside is free
  const toEnd = e.len - ai.d, nL = lanesN(e, ai.dir);
  if (!ai.lc && ai.want !== undefined && ai.want !== ai.k && nL > 1 && toEnd > 45) {
    let free = true; const o0 = laneOff(e, ai.dir, ai.want);
    for (const o of G.cars) { if (o === c || o.gone || !o.ai || o.ai.e !== e || o.ai.dir !== ai.dir) continue; const pp = lineProj(e, o.x, o.y), od = ai.dir > 0 ? pp[0] : e.len - pp[0]; if (Math.abs(od - ai.d) < 55 && Math.abs(pp[1] - o0) < e.lw * .6) { free = false; break; } }
    if (free) { ai.lc = { from: ai.k, s0: ai.d + 4, s1: ai.d + 4 + clamp(toEnd - cutAt(e, endOf(e, ai.dir)) - 8, 25, 70) }; ai.k = ai.want; } }
  if (ai.lc && ai.d > ai.lc.s1) ai.lc = null;
  // the path ahead and the speed it allows
  const reach = 70 + v * 2.6, P = buildPath(c, Math.max(reach, 60 + v * v / (2 * B_COMF)) + 20);
  let v0 = ai.cruise * CRUISE[e.cls] / 125;
  for (let i = 2; i < P.n - 1; i++) { const h1 = Math.atan2(P.y[i] - P.y[i - 1], P.x[i] - P.x[i - 1]), h2 = Math.atan2(P.y[i + 1] - P.y[i], P.x[i + 1] - P.x[i]), ds = Math.max(2, (P.s[i + 1] - P.s[i - 1]) / 2), dh = Math.abs(angDiff(h2, h1));
    if (dh < .02) continue; const vc = Math.sqrt(A_LAT * ds / dh), va = Math.sqrt(vc * vc + 2 * B_COMF * Math.max(0, P.s[i] - c.l / 2)); if (va < v0) v0 = va; }
  v0 = Math.max(v0, 14);
  // what is ahead on the path: the nearest car, person, red light or give-way line
  let gap = 1e9, vL = 0, lead = null, why = 'free';
  const tryGap = (g, lv, who, tag) => { if (g < gap) { gap = g; vL = lv; lead = who; why = tag; } };
  // parked cars poking into my lane: ease over a little and stay over until I am past them; oncoming cars close beside my line: ease away
  let nudgeT = 0, nObj = null, oncT = 0, oncQ = null, oncO = null, oncR = false;
  for (const o of G.cars) { if (o === c || o.gone) continue; const dx = o.x - c.x, dy = o.y - c.y; if (dx * dx + dy * dy > (reach + 40) * (reach + 40)) continue;
    const q = onPath(P, o.x, o.y, reach); if (!q || q[0] < c.l * .3) continue;
    const ov = Math.hypot(o.vx, o.vy), parked = o.driver === null && !o.fire && ov < 2, touch = c.w / 2 + o.w / 2 + 2, sideR = Math.cos(q[2]) * (o.y - c.y) - Math.sin(q[2]) * (o.x - c.x) > 0;
    if (parked && q[1] < touch + 3 && q[1] > touch - 9 && q[0] < 160) { const want = (ai.nudge || 0) + Math.max(0, touch + 1 - q[1]) * (sideR ? -1 : 1); if (Math.abs(want) > Math.abs(nudgeT)) { nudgeT = want; nObj = o; } continue; }
    const thr = c.w / 2 + o.w / 2 - (parked ? 0 : 2);
    if (!parked && ov > 2 && q[0] < 140 && q[1] < touch + 3 && (o.vx * Math.cos(q[2]) + o.vy * Math.sin(q[2])) < -ov * .5) { const want = Math.max(0, touch + 1 - q[1]) * (sideR ? -1 : 1); if (!oncO || q[0] < oncQ[0]) { oncT = want; oncQ = q; oncO = o; oncR = sideR; } }
    if (q[1] > thr) continue;
    tryGap(q[0] - c.l / 2 - o.l / 2, Math.max(0, o.vx * Math.cos(q[2]) + o.vy * Math.sin(q[2])), o, o.driver === null ? 'parked' : 'car'); }
  if (ai.nObj && ai.nObj !== nObj) { const o = ai.nObj, al = (o.x - c.x) * Math.cos(c.a) + (o.y - c.y) * Math.sin(c.a); if (o.gone || al < -(c.l / 2 + o.l / 2 + 4) || Math.hypot(o.vx, o.vy) > 2 || Math.hypot(o.x - c.x, o.y - c.y) > 220) ai.nObj = null; else if (Math.abs(ai.nHold || 0) >= Math.abs(nudgeT)) { nudgeT = ai.nHold; nObj = o; } }
  if (oncO && nObj && nudgeT !== 0 && (nudgeT < 0) === !oncR) {   // a parked car on my side and a car coming the other way: whoever has the obstruction waits
    const al = (nObj.x - c.x) * Math.cos(c.a) + (nObj.y - c.y) * Math.sin(c.a), beside = al < c.l / 2 + nObj.l / 2 + 6, theyWait = oncO.ai && oncO.ai.why === 'squeeze' && (c.uid || 0) > (oncO.uid || 0);
    if (!theyWait) { if (beside) tryGap(oncQ[0] - c.l / 2 - oncO.l / 2 - 14, 0, null, 'squeeze'); else { tryGap(al - c.l / 2 - nObj.l / 2 - 6, 0, null, 'squeeze'); nudgeT = 0; nObj = null; } }
    oncT = 0; }
  if (nObj) { ai.nObj = nObj; ai.nHold = nudgeT; } else ai.nObj = null;
  if (oncT && !nObj) nudgeT = (ai.nudge || 0) + oncT;
  ai.nudge = (ai.nudge || 0) + (clamp(nudgeT, -9, 9) - (ai.nudge || 0)) * Math.min(1, dt * 2.5);
  for (const p of G.peds) { if (p.mode === 'down' || p.mode === 'car' || p.gone) continue; const dx = p.x - c.x, dy = p.y - c.y; if (dx * dx + dy * dy > reach * reach) continue;
    const q = onPath(P, p.x, p.y, reach); if (!q || q[0] < c.l * .3 || q[1] > c.w / 2 + 4) continue; tryGap(q[0] - c.l / 2 - 5, 0, p, 'ped'); }
  if (player.mode === 'foot' && G.state !== 'title') { const q = onPath(P, player.x, player.y, reach); if (q && q[0] > c.l * .3 && q[1] < c.w / 2 + 5) tryGap(q[0] - c.l / 2 - 5, 0, player, 'player'); }
  for (const p of G.folk || []) { if (Math.abs(p.x - c.x) > reach || Math.abs(p.y - c.y) > reach) continue; const q = onPath(P, p.x, p.y, reach); if (q && q[0] > c.l * .3 && q[1] < c.w / 2 + 5) tryGap(q[0] - c.l / 2 - 5, 0, p, 'ped'); }
  // traffic lights on this road and the next: stop at the line on red, and on amber if there is room to stop
  // (a car whose nose is already over the line, or that could not stop before it even braking hard, carries on: stopping
  //  half way into the crossing is worse than clearing it)
  const lights = (ed, dir, base) => { for (const s of ed.stops[dir] || []) { const dd = base + s.d - (ed === e ? ai.d : 0), room = dd - c.l / 2 - 2; if (room < -1) continue; if (dd > reach) break; const ls = lightState(s.c, s.g, G.T);
      if (ls === 2) return false;
      if (ls === 1 ? room > v * v / (2 * 7 * UK) + 2 : (v < 25 || room > v * v / (2 * 9 * UK) - 1)) { tryGap(room, 0, null, 'red'); return true; } } return false; };
  if (!lights(e, ai.dir, 0) && ai.nx) lights(ai.nx.e, ai.nx.dir, toEnd);
  // give way at junctions without lights, and when turning left across oncoming traffic
  ai.yielding0 = ai.yielding; ai.yielding = false;
  const entry = toEnd - cutAt(e, endOf(e, ai.dir));
  if (ai.nx && entry > -2 && entry < 90 + v * v / (2 * B_COMF) && (v < 15 || entry - c.l / 2 > v * v / (2 * 6 * UK) - 2 || ai.yielding0)) { if (mustYield(c, entry)) { ai.yielding = true; tryGap(entry - c.l / 2, 0, null, 'yield'); } }
  if (ai.yielding && v < 6) ai.yw = (ai.yw || 0) + dt; else if (!ai.yielding) ai.yw = 0;
  if (!ai.nx && P.end) tryGap(P.end - c.l / 2 - 4, 0, null, 'end');   // the end of the road
  ai.why = why; ai.gap = gap; ai.v0 = v0; ai.lead = lead;
  // Intelligent Driver Model: free-road acceleration minus the pull of whatever is ahead
  const ag = ai.ag || 1, A = A_MAX * ag, vr = Math.max(1, v0);
  let a = A * (1 - Math.pow(v / vr, 4));
  if (gap < 1e8) { const sStar = S_0 + Math.max(0, v * T_GAP + v * (v - vL) / (2 * Math.sqrt(A * B_COMF))); a -= A * (sStar / Math.max(.5, gap)) ** 2; }
  if (gap < 1.5) a = Math.min(a, -B_EMER);   // about to touch: stop now
  a = clamp(a, -B_EMER, A * 1.2);
  // stuck: something ahead that will not move (a parked or burnt-out car, a car facing me) - pass it, back off, or leave quietly
  const blockedHard = gap < S_0 + 8 && v < 4 && lead && lead !== player && !(lead.mode !== undefined) && Math.hypot(lead.vx || 0, lead.vy || 0) < 3;
  const parkedLike = blockedHard && (lead.driver === null || lead.dead || (lead.ai && lead.ai.argueT > 0));   // a parked car, a wreck, two drivers arguing in the road
  ai.blk = blockedHard ? (ai.blk || 0) + dt : 0;
  if (ai.blk > (parkedLike ? 2.5 : 6)) { ai.blk = 0;
    if (!c.keep && !seenByCam(c.x, c.y)) { removeCar(c); return; }
    if (parkedLike) { if (nL > 1) { const k2 = ai.k > 0 ? ai.k - 1 : ai.k + 1; ai.lc = { from: ai.k, s0: ai.d, s1: ai.d + 30 }; ai.k = k2; }
      else { let clear = true; for (const o of G.cars) { if (o === c || o === lead || o.gone || Math.hypot(o.vx, o.vy) < 3) continue; const dx = o.x - c.x, dy = o.y - c.y, al = dx * Math.cos(c.a) + dy * Math.sin(c.a); if (al > 0 && al < 440 && Math.abs(-dx * Math.sin(c.a) + dy * Math.cos(c.a)) < 45 && Math.cos(angDiff(o.a, c.a)) < 0) { clear = false; break; } }
        if (clear) { ai.byp = -(c.w / 2 + lead.w / 2 + 5); ai.bypObj = lead; } else ai.blk = 2; } }   // byp: to the left, round it
    else if (lead.ai && Math.cos(angDiff(lead.a, c.a)) < -.3 && c.uid < (lead.uid || 0)) ai.rev = 1.4; }   // nose to nose: one of the two backs off (never into the queue behind a car that is just waiting)
  if (ai.bypObj) { const o = ai.bypObj, al = (o.x - c.x) * Math.cos(c.a) + (o.y - c.y) * Math.sin(c.a); if (o.gone || al < -(c.l / 2 + o.l / 2 + 8) || Math.hypot(o.x - c.x, o.y - c.y) > 220) { ai.bypObj = null; ai.byp = 0; }
    else if (al > c.l / 2 + o.l / 2 && oncO && oncQ[0] < 300) { ai.bypObj = null; ai.byp = 0; ai.blk = 1.5; } }   // someone coming: tuck back in and try again
  ai.bypC = (ai.bypC || 0) + ((ai.byp || 0) - (ai.bypC || 0)) * Math.min(1, dt * 1.6);
  // honk at people (and players) standing in the road
  if (lead && (lead === player || lead.mode !== undefined) && v < 3 && gap < 30) { ai.wait = (ai.wait || 0) + dt; if (ai.wait > 2.2 && !ai.honked && G.state === 'play' && dist(c.x, c.y, ppos().x, ppos().y) < 380) { ai.honked = 1; sfx('honk'); witness(c.x, c.y, 'horn', c); } } else { ai.wait = 0; ai.honked = 0; }
  // steering: aim at a point ahead on the path (pure pursuit), turned into the wheel angle the car needs at this speed
  const Ld = clamp(14 + v * .3, 16, 85); pathAt(P, Math.min(P.len, Ld), _r);
  const dx = _r[0] - c.x, dy = _r[1] - c.y, ld = Math.max(4, Math.hypot(dx, dy)), alpha = angDiff(Math.atan2(dy, dx), c.a);
  const sp = Math.abs(vf), yawPerS = 2.6 * clamp(sp / 70, .05, 1) * (1 - Math.min(.42, sp / 1000)), w = 2 * Math.sin(alpha) / ld * Math.max(v, 6);
  let s = clamp(w / yawPerS, -1, 1); if (Math.abs(alpha) > 1.1) a = Math.min(a, v > 30 ? -B_COMF * 2 : a);
  // backing out of a jam (rare): reverse with the wheel turned the other way
  if (ai.rev > 0) { ai.rev -= dt;   // backing off: but not into whoever is behind
    for (const o of G.cars) { if (o === c || o.gone) continue; const dx = o.x - c.x, dy = o.y - c.y, al = dx * Math.cos(c.a) + dy * Math.sin(c.a); if (al < 0 && al > -(c.l / 2 + o.l / 2 + 10) && Math.abs(-dx * Math.sin(c.a) + dy * Math.cos(c.a)) < c.w / 2 + o.w / 2 + 2) { ai.rev = 0; break; } }
    if (ai.rev > 0) { c.inp.rv = 1; c.inp.acc = null; c.inp.t = 0; c.inp.b = 1; c.inp.s = -s; c.inp.h = 0; return; } }
  c.inp.rv = 0; c.inp.acc = a; c.inp.t = a > 0 ? clamp(a / Math.max(1, c.acc * .6), 0, 1) : 0; c.inp.b = a < -1.2 * UK ? Math.min(1, -a / 300) : 0; c.inp.s = s; c.inp.h = 0;
  // knocked far off the road (a crash, a ramp): find the nearest road again
  if (ai.lat > 90 * 90) ai.e = null;
}
// put a car onto the road network where it stands, heading the way it faces
export function toTraffic(c) {
  c.siren = false; c.driver = 'npc'; const r = nearestRoad(c.x, c.y, 600, e => e.drive && e.cls <= 4);
  c.ai = newAI(125); if (!r) return;
  const h = linePt(r.e, r.s, 0, _p)[2]; let dir = Math.cos(angDiff(c.a, h)) >= 0 ? 1 : -1; if (!lanesN(r.e, dir)) dir = -dir; if (!lanesN(r.e, dir)) return;
  setRoute(c, r.e, dir, (Math.random() * lanesN(r.e, dir)) | 0);
}
function newAI(cruise) { return { kind: 'traffic', e: null, dir: 1, k: 0, d: 0, nx: null, nx2: null, cruise, wait: 0, ig: 0, ag: rnd(.85, 1.2), yw: 0 }; }
export function copAI(c, dt) {
  const ai = c.ai; c.inp.rv = 0; c.inp.acc = null; if (ai.block) { c.inp.t = 0; c.inp.b = 1; c.inp.s = 0; c.inp.h = 0; if (G.wanted === 0) c.siren = false; return; }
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
  if (ai.rev > 0) { ai.rev -= dt; t = 0; b = 1; s = -s; c.inp.rv = 1; } else if (sp < 25) { ai.stuck += dt; if (ai.stuck > 1.1) { ai.rev = .9; ai.stuck = 0; } } else ai.stuck = Math.max(0, ai.stuck - dt);
  c.inp.t = t; c.inp.b = b; c.inp.s = s; c.inp.h = 0;
}
function spawnOfficer(c) { const fx = Math.cos(c.a), fy = Math.sin(c.a);
  if (c.swat) { for (let k = 0; k < 3; k++) { const p = makePed(c.x + fy * (c.w / 2 + 9) - fx * (k - 1) * 12, c.y - fx * (c.w / 2 + 9) - fy * (k - 1) * 12, { cop: true, swat: true, mode: 'cop', shirt: '#1b1f24', pants: '#1b1f24', hair: '#0c0d10', long: false, hp: 240 }); p.hp = 240; if (!k) say(p, pick(['SEK! On the ground!', 'Go, go, go!', 'Target in sight!'])); G.peds.push(p); } return; }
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
  let type = pickW(TT), bus = false; if (!force && Math.random() < .16 && G.cars.filter(o => o.type === 'bus' && !o.gone).length < 4 && nearBusStop(s.x, s.y, 260)) { type = 'bus'; bus = true; }
  const c = makeCar(type, s.x, s.y, s.a, bus ? pick(['#e9c32e', '#f1f3f6', '#2b6cb0']) : undefined); c.driver = 'npc'; c.ai = newAI(bus ? rnd(88, 110) : rnd(105, 150)); setRoute(c, s.e, s.dir, s.k);
  const v = c.ai.cruise * .7; c.vx = Math.cos(s.a) * v; c.vy = Math.sin(s.a) * v; G.cars.push(c); return true;
}
export function spawnCop(f, kind) {
  const s = roadSpot(f, 600, 1150, e => e.drive && e.cls <= 3); if (!s || seenByCam(s.x, s.y, -600)) return;
  const c = makeCar(kind === 'swat' ? 'van' : 'police', s.x, s.y, s.a); if (kind === 'swat') { c.swat = true; c.name = 'SEK'; repaint(c, '#161b24'); } c.driver = 'cop'; c.siren = true; c.ai = { kind: 'cop', e: null, dir: 1, k: 0, d: 0, nx: null, stuck: 0, rev: 0, out: false }; setRoute(c, s.e, s.dir, s.k); G.cars.push(c);
}
// parked cars: each bay decides whether it is taken when it comes into range, so the streets stay full but not packed
// (only the bays near you are looked at: they are sorted into squares once)
const SPOT_CELL = 1000, spotLive = new Set(); let spotGrid = null;
function spotCells() {
  if (spotGrid && spotGrid.n === spots.length) return spotGrid.m; const m = new Map();
  for (const s of spots) { const k = Math.floor(s.x / SPOT_CELL) * 100000 + Math.floor(s.y / SPOT_CELL); let a = m.get(k); if (!a) m.set(k, a = []); a.push(s); }
  spotGrid = { n: spots.length, m }; return m;
}
export function fillSpots(force, f) {
  const m = spotCells(), R = force ? 1300 : 1500, seen = new Set();
  for (let i = Math.floor((f.x - R) / SPOT_CELL); i <= Math.floor((f.x + R) / SPOT_CELL); i++) for (let j = Math.floor((f.y - R) / SPOT_CELL); j <= Math.floor((f.y + R) / SPOT_CELL); j++) {
    const a = m.get(i * 100000 + j); if (!a) continue;
    for (const s of a) {
      if (s.car && !s.car.gone) continue; s.car = null; const d = dist(s.x, s.y, f.x, f.y);
      if (d > R) continue; seen.add(s);
      if (s.dec === undefined) s.dec = s.type !== 'any' || Math.random() < .5; if (!s.dec) continue;
      if (!force && (d < 900 || seenByCam(s.x, s.y))) continue;
      const type = s.type === 'police' ? 'police' : CT[s.type] ? s.type : pickW(TT); const c = makeCar(type, s.x, s.y, s.a, s.col); c.spot = s; s.car = c; G.cars.push(c); } }
  // bays you moved away from decide afresh when you come back
  for (const s of spotLive) if (!seen.has(s) && !(s.car && !s.car.gone)) s.dec = undefined;
  spotLive.clear(); for (const s of seen) spotLive.add(s);
}
// G.calm (0 to 1): how full the roads are while a job needs them empty
export function carSpawnTick(f) {
  if (INN.z && INN.z.indoor) return;
  let n = 0; for (const c of G.cars) if (c.driver === 'npc' && dist(c.x, c.y, f.x, f.y) < 1600) n++;
  const want = Math.round(20 * (G.hour > 1 && G.hour < 5.5 ? .45 : 1) * (G.calm || 1)); for (let k = 0; k < 8 && n < want; k++) if (spawnTraffic(f)) n++;
  for (const c of G.cars) { if (c.gone || c === player.car || c.keep) continue; const d = dist(c.x, c.y, f.x, f.y); let rm = false;
    if (c.driver === 'npc' && d > 2200 && !seenByCam(c.x, c.y)) rm = true; if (c.driver === 'cop' && G.wanted === 0 && d > 1300 && !seenByCam(c.x, c.y)) rm = true; if (c.driver === 'cop' && d > 2300) rm = true;
    if (c.driver === null && !c.spot && d > 2300) rm = true; if (c.driver === null && c.spot && d > 1700 && !seenByCam(c.x, c.y) && c.spot.type === 'any') { c.spot.dec = undefined; rm = true; }
    if (c.dead && c.burnT <= 0 && !seenByCam(c.x, c.y)) rm = true; if (G.calm && n > want && c.driver === 'npc' && !rm && !seenByCam(c.x, c.y)) { rm = true; n--; } if (rm) removeCar(c); }
  G.cars = G.cars.filter(c => !c.gone); fillSpots(false, f);
}

/* ---------- per-frame update and visuals ---------- */
// a driver whose brain throws (a bad road in the map, say) gets a fresh start instead of stopping the whole game;
// the first few errors are still reported (thrown on their own, so tests see them) but the frame carries on
let aiFaults = 0;
function aiFault(c, err) { if (aiFaults++ < 3) setTimeout(() => { throw err; }); c.inp.acc = null; c.inp.rv = 0; c.inp.t = 0; c.inp.b = 1; c.inp.s = 0; c.inp.h = 0; if (c.driver === 'npc') { c.ai = newAI(c.ai && c.ai.cruise || 125); } else if (c.ai) { c.ai.e = null; c.ai.nx = null; } }
export function updateCars(dt) {
  for (const c of G.cars) {
    if (c.gone) continue;
    if (c.dead) { c.burnT -= dt; if (c.burnT > 0 && Math.random() < dt * 6) part(c.x + rnd(-8, 8), c.y + rnd(-6, 6), c.gh + 12, rnd(-10, 10), rnd(-10, 10), rnd(15, 35), rnd(1.5, 2.5), [.22, .22, .24], 0); c.inp.t = 0; c.inp.b = 1; c.inp.s = 0; c.inp.h = 0; }
    else if (c.driver === 'story') { try { c.brain(c, dt); } catch (err) { aiFault(c, err); } }
    else if (c.driver === 'npc' || c.driver === 'cop') { try { if (c.driver === 'npc') trafficAI(c, dt); else copAI(c, dt); } catch (err) { aiFault(c, err); } } else if (c.driver === null) { c.inp.t = 0; c.inp.s = 0; c.inp.h = 0; c.inp.b = c.roll2 > 0 ? 0 : 1; c.roll2 -= dt; }
    if (c.driver === null && !c.fire && !c.air && c.vx * c.vx + c.vy * c.vy < 1) { c.vx = c.vy = 0; continue; }
    physCar(c, dt); collideCar(c); checkRamps(c); c.gh = groundH(c.x, c.y);
    if (c.fire > 0) { c.fire -= dt; if (Math.random() < dt * 30) part(c.x + Math.cos(c.a) * c.l * .3, c.y + Math.sin(c.a) * c.l * .3, c.gh + 10, rnd(-12, 12), rnd(-12, 12), rnd(20, 50), rnd(.4, .8), [1, .45 + Math.random() * .4, .12], 1); if (c.fire <= 0) explode(c); }
    else if (!c.dead && c.hp < c.maxhp * .35 && Math.random() < dt * 8) part(c.x + Math.cos(c.a) * c.l * .35, c.y + Math.sin(c.a) * c.l * .35, c.gh + 10, rnd(-6, 6), rnd(-6, 6), rnd(15, 30), rnd(.8, 1.4), [.55, .55, .57], 0);
  }
  // two cars that both stand still never have to be compared (a car park has hundreds); new ones settle into their bays for a second first
  const cs = G.cars, act = []; for (let i = 0; i < cs.length; i++) { const c = cs[i]; c._i = i; c._z = c.driver === null && c.vx === 0 && c.vy === 0 && !((c.settle -= dt) > 0); if (!c._z && !c.gone) act.push(c); }
  for (const a of act) for (const b of cs) if (b !== a && (b._z || b._i > a._i)) carCar(a, b);
}
/* ---------- parked cars: drawn together ----------
   A car that just stands in its bay needs no model of its own: all of one type are drawn in one go, each in its own colour, and
   only those the camera can see. The moment something happens to it (somebody gets in, it is hit, it burns) it has its own again. */
const PARK = {}, PPAINT = new THREE.MeshPhysicalMaterial({ color: 0xffffff, metalness: .25, roughness: .38, clearcoat: 1, clearcoatRoughness: .06, vertexColors: true }), PGLASS = DARK.clone(), PLAMP = LIGHTMAT.clone(); REFL.add(PPAINT); REFL.add(PGLASS);
PPAINT.onBeforeCompile = sh => { matteTrim(sh);
  sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 aPaint; varying vec3 vPaint;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvPaint = aPaint;');
  sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vPaint;').replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= vPaint;'); };
PPAINT.customProgramCacheKey = () => 'parked-paint';
function parkMesh(type, lod, need) {
  const k = type + lod, o = PARK[k]; if (o && o.cap >= need) return o; const cap = Math.max(24, need, o ? o.cap * 2 : 0), src = carGeo(type, lod), g = new THREE.BufferGeometry(), n = o ? o.n : 0;
  g.setIndex(src.index); for (const a in src.attributes) g.setAttribute(a, src.attributes[a]); for (const r of src.groups) g.addGroup(r.start, r.count, r.materialIndex);
  const paint = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3), m = nearShadows(new THREE.InstancedMesh(g, [PPAINT, PGLASS, PLAMP], cap)); g.setAttribute('aPaint', paint); m.frustumCulled = false; m.castShadow = lod === 0; m.receiveShadow = true; m.count = n;
  if (o) { m.instanceMatrix.array.set(o.m.instanceMatrix.array); paint.array.set(o.paint.array); scene.remove(o.m); o.m.dispose(); } scene.add(m); return PARK[k] = { m, paint, cap, n };
}
// may this car be drawn with the others?
const idle = c => c.driver === null && c !== player.car && !c.dead && !(c.fire > 0) && !c.keep && !c.air && c.vx === 0 && c.vy === 0 && c.type !== 'police' && !c.swat && !c.mesh.children.length && Math.abs(c.pitch) + Math.abs(c.roll) < .004;
export const VIEW = new THREE.Frustum(); const vpM = new THREE.Matrix4(), ball = new THREE.Sphere(new THREE.Vector3(), 62), WXZ = [[1, 1], [1, -1], [-1, 1], [-1, -1]];
// where it stands, worked out once: the body and its four wheels
function parkPose(c) {
  c.pkx = c.x; c.pky = c.y; c.pka = c.a; c.pkc = c.col; c.pkrgb = _lc.set(c.col).toArray(); const M = c.pkM || (c.pkM = new Float32Array(80)); _o.position.set(c.x, c.gh + c.h, c.y); _o.rotation.set(0, -c.a, 0); _o.updateMatrix(); M.set(_o.matrix.elements, 0);
  WXZ.forEach(([sx, sz], i) => { vL.set(sx * c.l / 2 * .6, 3.9, sz * (c.w / 2 - 1.5)); eL.set(0, sx > 0 ? -c.steer : 0, c.spin); qL.setFromEuler(eL); mL.compose(vL, qL, sL); mW.multiplyMatrices(_o.matrix, mL); M.set(mW.elements, 16 + i * 16); });
}
const upTo = (attr, n) => { attr.clearUpdateRanges(); attr.addUpdateRange(0, n); attr.needsUpdate = true; };
const mW = new THREE.Matrix4(), mL = new THREE.Matrix4(), eL = new THREE.Euler(0, 0, 0, 'YXZ'), qL = new THREE.Quaternion(), vL = new THREE.Vector3(), sL = new THREE.Vector3(1, 1, 1);
export function syncCars(dt) {
  const cp = camera.position; let wi = 0, wf = 0, li = 0; const night = G.night;
  LIGHTMAT.color.setScalar(lerp(.55, 1.4, night)); LAMPOFF.color.setScalar(lerp(.5, .09, night)); PLAMP.color.copy(LAMPOFF.color);
  camera.updateMatrixWorld(); VIEW.setFromProjectionMatrix(vpM.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)); for (const k in PARK) PARK[k].n = 0;
  const ph = (G.T * 6 | 0) % 2, near = {};
  // those whose shadows can be seen come first
  for (const c of G.cars) c._sh = shadowNear(c.x, c.gh || 0, c.y, 36);
  for (const first of [true, false]) { if (!first) { for (const k in PARK) near[k] = PARK[k].n; WHEELS.near = wi; WHEELS_FAR.near = wf; } for (const c of G.cars) {
    if (c.gone || c._sh !== first) continue; const d = dist(c.x, c.y, cp.x, cp.z), vis = d < 1700 && !c.cutHid;
    if (idle(c)) {
      if (c.mesh.parent) scene.remove(c.mesh); if (!vis) continue; ball.center.set(c.x, c.gh + 8, c.y); if (d > 230 && !VIEW.intersectsSphere(ball)) continue;   // (right behind the camera they stay: their shadows can reach into the picture)
      if (c.pkx !== c.x || c.pky !== c.y || c.pka !== c.a || c.pkc !== c.col) parkPose(c);
      const lod = lodOf(d), P = parkMesh(c.type, lod, ((PARK[c.type + lod] || 0).n || 0) + 1), i = P.n++; if (lod !== c.lod) { c.lod = lod; c.mesh.geometry = carGeo(c.type, lod); }
      P.m.instanceMatrix.array.set(c.pkM.subarray(0, 16), i * 16); P.paint.array.set(c.pkrgb, i * 3); if (d < 420) blob(c.x, c.y, c.gh, c.l * 1.25, c.w * 1.6, c.a);
      if (d < 900) { if (lod) { if (wf < WCAP_FAR - 160) { WHEELS_FAR.instanceMatrix.array.set(c.pkM.subarray(16), wf * 16); wf += 4; } } else if (wi < WCAP - 120) { WHEELS.instanceMatrix.array.set(c.pkM.subarray(16), wi * 16); wi += 4; } }
      continue; }
    if (!c.mesh.parent) scene.add(c.mesh); c.mesh.visible = vis; if (!vis) continue;
    if (!c.dead) { const lm = c.driver || c === player.car ? LIGHTMAT : LAMPOFF, m = c.mesh.material; const gl = cabGlass(c) || DARK; if (m[2] !== lm || m[1] !== gl) c.mesh.material = [m[0], gl, lm]; }
    const acc = (c.vf - c.pvf) / Math.max(dt, 1e-3); c.pvf = c.vf;
    c.pitch = lerp(c.pitch, c.air ? clamp(c.vh * .0012, -.35, .35) : clamp(acc * .00012, -.06, .06), .15); c.roll = lerp(c.roll, clamp(-(c.vf || 0) * (c.yr || 0) * .00025, -.09, .09), .15);
    c.mesh.position.set(c.x, c.gh + c.h, c.y); c.mesh.rotation.set(c.roll, -c.a, c.pitch); c.mesh.updateMatrix();
    const hs = 1 - Math.min(.5, c.h / 120); blob(c.x, c.y, c.gh, c.l * 1.25 * hs, c.w * 1.6 * hs, c.a);
    const lod = lodOf(d), far = lod > 0; if (lod !== c.lod) { c.lod = lod; c.mesh.geometry = carGeo(c.type, lod); }
    if (d < 900 && (far ? wf < WCAP_FAR - 3 : wi < WCAP - 3)) { const hx = c.l / 2, hz = c.w / 2, W = far ? WHEELS_FAR : WHEELS;
      for (const [sx, sz] of WXZ) { vL.set(sx * hx * .6, 3.9, sz * (hz - 1.5)); eL.set(0, sx > 0 ? -c.steer : 0, c.spin); qL.setFromEuler(eL); mL.compose(vL, qL, sL); mW.multiplyMatrices(c.mesh.matrix, mL); W.setMatrixAt(far ? wf++ : wi++, mW); } }
    const fx = Math.cos(c.a), fy = Math.sin(c.a), rx = -fy, ry = fx, top = c.gh + c.h, inf = carInfo(c.type), hl = inf.hl, tl = inf.tl;
    if (!c.dead && (c.driver || c === player.car)) {
      if (night > .15) { beam(c.x + fx * c.l * .5, top + .3, c.y + fy * c.l * .5, c.a); for (const s of [-1, 1]) glow(c.x + fx * hl[0] + rx * s * hl[2], top + hl[1], c.y + fy * hl[0] + ry * s * hl[2], 1, .9, .7, false); }
      // (drivers dab at the brake all the time: a light that comes on stays on for a moment, or it flickers)
      c.bl = c.inp.b > (c === player.car ? 0 : .1) ? .3 : (c.bl || 0) - dt; const brake = c.bl > 0 && c.vf > 5; if (night > .15 || brake) for (const s of [-1, 1]) glow(c.x + fx * tl[0] + rx * s * tl[2], top + tl[1], c.y + fy * tl[0] + ry * s * tl[2], brake ? 1.2 : .45, .05, .03, brake);
    }
    if ((c.type === 'police' || c.swat) && li < 98) { const on = c.siren && !c.dead, t = inf.roofY + .9;
      for (const s of [-1, 1]) { const lz = s * 2.4; vL.set(inf.roofX, t, lz); vL.applyMatrix4(c.mesh.matrix); dummyPos(LBAR, li, vL, c.a); LBAR.setColorAt(li, _lc.setRGB(...(c.dead ? [.012, .012, .014] : (s < 0) === !!ph && on ? [.4, 1.1, 7.5] : [.04, .09, .4]))); li++;
        if (on && ((s < 0) === !!ph)) glow(vL.x, vL.y + 1, vL.z, .15, .35, 1.7, true); } }
  } }
  for (const k in PARK) { const P = PARK[k]; P.m.count = P.n; P.m.near = near[k] || 0; P.m.visible = P.n > 0; if (P.n) { upTo(P.m.instanceMatrix, P.n * 16); upTo(P.paint, P.n * 3); } }
  WHEELS.count = wi; upTo(WHEELS.instanceMatrix, wi * 16); WHEELS_FAR.count = wf; upTo(WHEELS_FAR.instanceMatrix, wf * 16); LBAR.count = li; LBAR.instanceMatrix.needsUpdate = true; if (LBAR.instanceColor) LBAR.instanceColor.needsUpdate = true;
}
const _lc = new THREE.Color(), _o = new THREE.Object3D();
function dummyPos(m, i, v, a) { _o.position.copy(v); _o.rotation.set(0, -a, 0); _o.updateMatrix(); m.setMatrixAt(i, _o.matrix); }
export { pickW, TT };
