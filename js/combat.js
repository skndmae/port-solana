// Port Solana: fighting and equipment. Fists, bat, crowbar, knife, pistol and SMG; health and armour;
// officers who shoot back at three stars; Tidewater Arms for ammo and armour; pickups around the island.
import * as THREE from 'three';
import { G, player, ppos, dist, clamp, rnd, pick, angDiff, groundH, solidAt3, camS, SHOP, PICKUPS, save } from './core.js';
import { scene, part, pointMat } from './gfx.js';
import { hurtPed, witness, aimedAt } from './people.js';
import { dmg as carDmg } from './vehicles.js';
import { sfx } from './audio.js';
import { toast, keys, wasted, stopInputs } from './game.js';
import { muzzleOf } from './avatars.js';
import { camTargets, destroyCam, heliTarget, hitHeli } from './crime.js';

export const WEAPONS = [
  { id: 'fist', name: 'Fists', short: 'FISTS', dmg: 16, reach: 10, rate: .42, dur: .42, hit: .14, pose: 'jab', kind: 'melee' },
  { id: 'bat', name: 'Bat', short: 'BAT', dmg: 42, reach: 14, rate: .72, dur: .62, hit: .3, pose: 'swing', kind: 'heavy' },
  { id: 'crowbar', name: 'Crowbar', short: 'CROWBAR', dmg: 46, reach: 13, rate: .78, dur: .62, hit: .3, pose: 'swing', kind: 'heavy' },
  { id: 'knife', name: 'Knife', short: 'KNIFE', dmg: 55, reach: 10, rate: .5, dur: .45, hit: .2, pose: 'stab', kind: 'blade' },
  { id: 'pistol', name: 'Pistol', short: 'PISTOL', gun: 1, dmg: 34, range: 420, rate: .3, clip: 12, reload: 1.2, pose: 'aimP', spread: .03 },
  { id: 'smg', name: 'SMG', short: 'SMG', gun: 1, dmg: 19, range: 360, rate: .085, clip: 30, reload: 1.6, pose: 'aimS', spread: .07, auto: 1 },
];
const SHOP_ITEMS = [
  { k: 'pistol', lab: 'Pistol ammo  ×24', price: 60 }, { k: 'smg', lab: 'SMG ammo  ×60', price: 90 },
  { k: 'armor', lab: 'Body armour', price: 150 }, { k: 'kit', lab: 'First aid kit (carry up to 3)', price: 40 },
];
const A = { held: false, press: false, cd: 0, t: 9, w: null, struck: true, tgt: null, lockT: 0, aimT: 0, shotT: 0, reloadT: 0, noiseT: 0, aimNoteT: 0, regenT: 0, hurt: 0, outT: 0, shopArm: true };
export { A };
export const curW = () => WEAPONS[G.wpn] || WEAPONS[0];
const ammoOf = w => G.inv[w.id] || { ammo: 0, clip: 0 };
// people you are protecting right now are nobody's target (a step like defend sets G.spare)
const spared = p => G.spare && p.mode === 'story' && !p.foe;
const alive = t => t && !t.gone && !(t.mode === 'ko') && !t.dead;

/* ---------- input ---------- */
export function setAttack(on) { if (on && !A.held) A.press = true; A.held = on; }
export function selectWeapon(i) { if (i < 0 || i >= WEAPONS.length || i === G.wpn) return; G.wpn = i; A.reloadT = 0; A.t = 9; A.tgt = null; A.lockT = 0; sfx('equip'); save(); }
export function cycleWeapon(d) { selectWeapon((G.wpn + d + WEAPONS.length) % WEAPONS.length); }
const playing = () => G.state === 'play' && player.mode === 'foot';
addEventListener('keydown', e => { if (G.state === 'shop') { if (['Escape', 'KeyE', 'KeyF', 'Enter'].includes(e.code)) closeShop(); return; }
  if (!playing() || e.repeat) return; if (e.code === 'Space') setAttack(true); else if (e.code === 'KeyQ') cycleWeapon(1); else if (/^Digit[1-6]$/.test(e.code)) selectWeapon(+e.code.slice(5) - 1); });
addEventListener('keyup', e => { if (e.code === 'Space') setAttack(false); });
// mouse: a quick click attacks once, holding still keeps attacking, dragging looks around
const cv = document.querySelector('#c'); let mp = null;
cv.addEventListener('pointerdown', e => { if (e.pointerType !== 'mouse' || e.button !== 0 || !playing()) return; mp = { x: e.clientX, y: e.clientY, t: performance.now(), held: false }; });
cv.addEventListener('pointermove', e => { if (mp && Math.hypot(e.clientX - mp.x, e.clientY - mp.y) > 6) { if (mp.held) setAttack(false); mp = null; } });
const mUp = () => { if (!mp) return; if (!mp.held && performance.now() - mp.t < 350) { setAttack(true); setTimeout(() => setAttack(false), 60); } else if (mp.held) setAttack(false); mp = null; };
cv.addEventListener('pointerup', mUp); cv.addEventListener('pointercancel', () => { if (mp && mp.held) setAttack(false); mp = null; });
// touch buttons
{ const atk = document.querySelector('#bAtk'), wb = document.querySelector('#bWpn');
  if (atk) { atk.addEventListener('pointerdown', e => { e.preventDefault(); atk.classList.add('on'); setAttack(true); try { atk.setPointerCapture(e.pointerId); } catch (_) { } }); for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) atk.addEventListener(ev, () => { atk.classList.remove('on'); setAttack(false); }); }
  if (wb) wb.addEventListener('pointerdown', e => { e.preventDefault(); if (playing()) cycleWeapon(1); }); }

/* ---------- effects: muzzle flashes, tracers, a flash of light ---------- */
const TR = 28, trPos = new Float32Array(TR * 6), trCol = new Float32Array(TR * 6), trLife = new Float32Array(TR); let trI = 0;
const trGeo = new THREE.BufferGeometry(); trGeo.setAttribute('position', new THREE.BufferAttribute(trPos, 3)); trGeo.setAttribute('color', new THREE.BufferAttribute(trCol, 3));
const tracers = new THREE.LineSegments(trGeo, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })); tracers.frustumCulled = false; scene.add(tracers);
const FL = 12, flPos = new Float32Array(FL * 3), flCol = new Float32Array(FL * 3), flLife = new Float32Array(FL); let flI = 0;
const flTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'), r = g.createRadialGradient(32, 32, 0, 32, 32, 32); r.addColorStop(0, 'rgba(255,250,220,1)'); r.addColorStop(.3, 'rgba(255,190,90,.9)'); r.addColorStop(1, 'rgba(255,120,30,0)'); g.fillStyle = r; g.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c); })();
const flGeo = new THREE.BufferGeometry(); flGeo.setAttribute('position', new THREE.BufferAttribute(flPos, 3)); flGeo.setAttribute('color', new THREE.BufferAttribute(flCol, 3));
const flashes = new THREE.Points(flGeo, pointMat({ size: 9, map: flTex, vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })); flashes.frustumCulled = false; scene.add(flashes);
const mLight = new THREE.PointLight(0xffc27a, 0, 90, 1.4); scene.add(mLight);
export function tracer(x0, y0, h0, x1, y1, h1) { const i = trI++ % TR, o = i * 6; trPos.set([x0, h0, y0, x1, h1, y1], o); trLife[i] = .07; }
function flash(x, y, h) { const i = flI++ % FL; flPos.set([x, h, y], i * 3); flLife[i] = .06; mLight.position.set(x, h + 2, y); mLight.intensity = 55; }
function fx(dt) {
  for (let i = 0; i < TR; i++) { trLife[i] = Math.max(0, trLife[i] - dt); const k = trLife[i] / .07; for (let j = 0; j < 2; j++) trCol.set(j ? [k * .8, k * .6, k * .25] : [k, k * .95, k * .7], i * 6 + j * 3); }
  for (let i = 0; i < FL; i++) { flLife[i] = Math.max(0, flLife[i] - dt); const k = flLife[i] > 0 ? 1 : 0; flCol.set([k, k, k], i * 3); }
  trGeo.attributes.position.needsUpdate = trGeo.attributes.color.needsUpdate = true; flGeo.attributes.position.needsUpdate = flGeo.attributes.color.needsUpdate = true;
  mLight.intensity = Math.max(0, mLight.intensity - dt * 900);
}
function puff(x, y, h, col, n) { for (let k = 0; k < n; k++) part(x, y, h, rnd(-40, 40), rnd(-40, 40), rnd(10, 70), rnd(.15, .35), col, 1); }

/* ---------- targeting and hits ---------- */
function pickTarget(w) {
  const ref = player.moving ? player.a : camS.yaw, R = w.gun ? w.range : w.reach + 12, cone = w.gun ? .6 : 1.05; let best = null, bs = 1e9;
  for (const p of G.peds) { if (!alive(p) || spared(p)) continue; const dx = p.x - player.x, dy = p.y - player.y, d = Math.hypot(dx, dy); if (d > R || d < .5) continue;
    const da = Math.abs(angDiff(Math.atan2(dy, dx), ref)); if (da > cone && d > 8) continue; const s = d * (1 + da * 2.2) * (p.cop && G.wanted > 0 ? .6 : 1) * (p === A.tgt ? .5 : 1) * (p.mode === 'fight' ? .4 : 1); if (s < bs) { bs = s; best = p; } }
  if (w.gun) for (const c of camTargets(player.x, player.y, R)) { const dx = c.x - player.x, dy = c.y - player.y, d = Math.hypot(dx, dy); if (d > R || d < 10) continue; const da = Math.abs(angDiff(Math.atan2(dy, dx), ref)); if (da > cone * .6) continue; const s = d * (1 + da * 2.2) * 1.15; if (s < bs) { bs = s; best = c; } }
  if (!best && w.gun) { const H = heliTarget(); if (H && Math.hypot(H.x - player.x, H.y - player.y) < 380) best = H; }
  if (!best && w.gun) for (const c of G.cars) { if (c.gone || c.dead || c === player.car) continue; const dx = c.x - player.x, dy = c.y - player.y, d = Math.hypot(dx, dy); if (d > R) continue; const da = Math.abs(angDiff(Math.atan2(dy, dx), ref)); if (da > cone * .7) continue; const s = d * (1 + da * 2.5) * 1.6; if (s < bs) { bs = s; best = c; } }
  return best;
}
const inCar = (c, x, y) => { const dx = x - c.x, dy = y - c.y, ca = Math.cos(c.a), sa = Math.sin(c.a); return Math.abs(dx * ca + dy * sa) < c.l / 2 && Math.abs(-dx * sa + dy * ca) < c.w / 2; };
function trace(x0, y0, ang, R) {
  const cx = Math.cos(ang), cy = Math.sin(ang);
  for (let s = 4; s <= R; s += 4) { const x = x0 + cx * s, y = y0 + cy * s;
    if (solidAt3(x, y, 16)) return { x, y, h: 16 };
    for (const p of G.peds) if (alive(p) && !spared(p) && Math.abs(p.x - x) < 3.2 && Math.abs(p.y - y) < 3.2) return { x: p.x, y: p.y, h: 15, ped: p };
    for (const c of G.cars) if (!c.gone && c !== player.car && Math.abs(c.x - x) < c.l && Math.abs(c.y - y) < c.l && inCar(c, x, y)) return { x, y, h: 8, car: c }; }
  return { x: x0 + cx * R, y: y0 + cy * R, h: 12 };
}
function muzzle() { const a = player.a, z = muzzleOf(G.ci); if (z) return z; return { x: player.x + Math.cos(a) * 9 - Math.sin(a) * 1.6, y: player.y + Math.sin(a) * 9 + Math.cos(a) * 1.6, h: groundH(player.x, player.y) + 18.5 }; }
export function hitCar(c, d, x, y, h) { carDmg(c, d); puff(x, y, h, [1, .82, .45], 4); }
function fire(w) {
  const inv = ammoOf(w); if (A.reloadT > 0) return;
  if (inv.clip <= 0) { if (inv.ammo > 0) return startReload(w); sfx('empty'); A.cd = .35; if (A.outT <= 0) { A.outT = 6; toast('Out of ammo. Tidewater Arms sells more, or look for pickups.'); } return; }
  inv.clip--; A.cd = w.rate; A.shotT = .1; A.aimT = 1.4;
  let t = alive(A.tgt) && A.lockT > 0 && dist(A.tgt.x, A.tgt.y, player.x, player.y) < w.range ? A.tgt : pickTarget(w); if (t) { A.tgt = t; A.lockT = 1.3; player.a = Math.atan2(t.y - player.y, t.x - player.x); }
  const m = muzzle(); flash(m.x, m.y, m.h); sfx(w.id); G.shake = Math.max(G.shake || 0, w.id === 'smg' ? .5 : .9);
  if (t) {
    const d = dist(t.x, t.y, player.x, player.y), moving = (t.mv || Math.hypot(t.vx || 0, t.vy || 0)) > 60, hc = clamp(.96 - d / w.range * .5 - (moving ? .2 : 0) - (player.moving ? .12 : 0), .3, .96);
    const th = t.cam || t.heli ? t.h : t.l ? groundH(t.x, t.y) + 8 : groundH(t.x, t.y) + 14 * (t.sc || 1);
    if (Math.random() < hc * (t.inCov && !t.aiming ? .25 : 1) * (t.heli ? .7 : 1)) { tracer(m.x, m.y, m.h, t.x, t.y, th); if (t.cam) destroyCam(t); else if (t.heli) hitHeli(w.dmg); else if (t.l) hitCar(t, w.dmg * .5, t.x, t.y, th); else { hurtPed(t, w.dmg * rnd(.85, 1.15), 'bullet', player.x, player.y); puff(t.x, t.y, th, [.55, .08, .08], 3); } }
    else { const off = rnd(4, 9) * (Math.random() < .5 ? -1 : 1), a = Math.atan2(t.y - m.y, t.x - m.x), ex = t.x - Math.sin(a) * off + Math.cos(a) * 30, ey = t.y + Math.cos(a) * off + Math.sin(a) * 30; tracer(m.x, m.y, m.h, ex, ey, th + rnd(-3, 3)); }
  } else {
    const ang = player.a + rnd(-w.spread, w.spread) * (player.moving ? 1.8 : 1), r = trace(m.x, m.y, ang, w.range); tracer(m.x, m.y, m.h, r.x, r.y, r.h);
    { const L = Math.hypot(r.x - m.x, r.y - m.y) + 4; for (const c of camTargets(m.x, m.y, w.range)) { const vx = c.x - m.x, vy = c.y - m.y, tt = vx * Math.cos(ang) + vy * Math.sin(ang); if (tt > 0 && tt < L && Math.abs(-vx * Math.sin(ang) + vy * Math.cos(ang)) < 5) { destroyCam(c); break; } } }
    if (r.ped) { hurtPed(r.ped, w.dmg * rnd(.85, 1.15), 'bullet', player.x, player.y); puff(r.x, r.y, r.h, [.55, .08, .08], 3); } else if (r.car) hitCar(r.car, w.dmg * .5, r.x, r.y, r.h); else puff(r.x, r.y, groundH(r.x, r.y) + r.h, [.75, .72, .66], 3);
  }
  if (A.noiseT <= 0) { A.noiseT = .6; witness(player.x, player.y, 'gunshot'); }
  if (inv.clip <= 0 && inv.ammo > 0) startReload(w);
}
function startReload(w) { if (A.reloadT > 0) return; A.reloadT = w.reload; sfx('reload'); }
const STAM = { fist: 11, bat: 20, crowbar: 18, knife: 9 };
function startMelee(w) {
  const cost = STAM[w.id] || 12; A.tired = G.stam < cost; G.stam = Math.max(0, G.stam - cost); A.restT = .7;
  // a string of blows, not the same one over and over
  A.combo = A.readyT > .9 ? (A.combo || 0) + 1 : 0; A.readyT = 2.2; A.move = w.id === 'fist' ? ['jab', 'cross', 'hook', 'jab', 'upper'][A.combo % 5] : w.kind === 'heavy' ? ['swing', 'swing', 'chop'][A.combo % 3] : w.pose;
  A.t = 0; A.w = w; A.struck = false; A.cd = w.rate * (A.tired ? 1.8 : 1); A.tgt = pickTarget(w); sfx('swing');
  if (A.tgt) player.a = Math.atan2(A.tgt.y - player.y, A.tgt.x - player.x);
}
export const meleeHook = { fn: null };   // game.js: story targets that are not peds (Juan)
function meleeStrike(w) {
  let hit = null, bd = 1e9; const fa = player.a;
  if (meleeHook.fn && meleeHook.fn(player.x, player.y, fa, w)) { G.shake = Math.max(G.shake || 0, .8); return; }
  for (const p of G.peds) { if (!alive(p) || spared(p)) continue; const dx = p.x - player.x, dy = p.y - player.y, d = Math.hypot(dx, dy); if (d > w.reach + 3) continue; if (d > 5 && Math.abs(angDiff(Math.atan2(dy, dx), fa)) > 1.05) continue; if (d < bd) { bd = d; hit = p; } }
  const hx = player.x + Math.cos(fa) * 7, hy = player.y + Math.sin(fa) * 7, hh = groundH(player.x, player.y) + 15;
  if (hit) { hurtPed(hit, w.dmg * rnd(.85, 1.15) * (A.tired ? .55 : 1), w.kind, player.x, player.y); sfx(w.kind === 'heavy' ? 'thwack' : w.kind === 'blade' ? 'slash' : 'punch'); G.shake = Math.max(G.shake || 0, w.kind === 'heavy' ? 1.6 : .8); puff(hit.x, hit.y, hh, w.kind === 'blade' ? [.55, .08, .08] : [.85, .8, .7], 2); return; }
  for (const c of G.cars) if (!c.gone && c !== player.car && inCar(c, hx, hy)) { hitCar(c, w.dmg * .3, hx, hy, hh - 6); sfx('thwack'); return; }
}

/* ---------- the player gets hurt ---------- */
// an armed local shooting back: less accurate than the police
// the end of the barrel in somebody's hand (or about there, for people too far away to have one)
function gunTip(p, ha) { p.shotAt = G.T; const z = p.muz; return z && G.T - z.t < .15 ? [z.x, z.y, z.h] : [p.x + Math.cos(ha) * 7, p.y + Math.sin(ha) * 7, groundH(p.x, p.y) + 18 * (p.sc || 1)]; }
export function npcFire(p) {
  const q = ppos(), d = dist(p.x, p.y, q.x, q.y), ha = Math.atan2(q.y - p.y, q.x - p.x), [mx, my, mh] = gunTip(p, ha);
  flash(mx, my, mh); sfx('copshot', clamp(1.15 - d / 500, .2, 1)); const run = player.mode === 'foot' && Math.hypot(player.vx, player.vy) > 100, th = groundH(q.x, q.y) + (player.mode === 'car' ? 8 : 15);
  if (Math.random() < (player.mode === 'car' ? .3 : run ? .12 : .22) * clamp(1.2 - d / 280, .35, 1)) { tracer(mx, my, mh, q.x, q.y, th); hitPlayer(rnd(5, 9), p); }
  else { const off = rnd(6, 14) * (Math.random() < .5 ? -1 : 1); tracer(mx, my, mh, q.x - Math.sin(ha) * off + Math.cos(ha) * 25, q.y + Math.cos(ha) * off + Math.sin(ha) * 25, th + rnd(-4, 4)); }
}

export function hitPlayer(d, src) {
  if (G.state !== 'play') return;
  if (player.mode === 'car' && player.car) { carDmg(player.car, d * .8); return; }
  const a = Math.min(G.armor, d); G.armor -= a; d -= a; G.hp -= d; A.regenT = 6; A.hurt = Math.min(1, A.hurt + .55); G.shake = Math.max(G.shake || 0, 1.2); sfx('hurt');
  if (G.hp <= 0) { G.hp = 0; player.downT = 3.4; player.vx = player.vy = 0; wasted(); }
}
// officers at three stars or more take aim and fire
function copFire(p) {
  const q = ppos(), d = dist(p.x, p.y, q.x, q.y), ha = Math.atan2(q.y - p.y, q.x - p.x), [mx, my, mh] = gunTip(p, ha);
  flash(mx, my, mh); sfx('copshot', clamp(1.15 - d / 500, .2, 1));
  const run = player.mode === 'foot' && Math.hypot(player.vx, player.vy) > 100, hc = player.mode === 'car' ? .45 : run ? .2 : .32, th = groundH(q.x, q.y) + (player.mode === 'car' ? 8 : 15);
  if (Math.random() < hc * clamp(1.2 - d / 300, .4, 1) * (p.inCov ? .8 : 1)) { tracer(mx, my, mh, q.x, q.y, th); hitPlayer(p.swat ? rnd(9, 14) : rnd(6, 10), p); }
  else { const off = rnd(5, 12) * (Math.random() < .5 ? -1 : 1); tracer(mx, my, mh, q.x - Math.sin(ha) * off + Math.cos(ha) * 25, q.y + Math.cos(ha) * off + Math.sin(ha) * 25, th + rnd(-4, 4)); }
}

/* ---------- pickups ---------- */
const PK = { pistol: ['#ffd23f', 'Pistol ammo +24'], smg: ['#ff9f1c', 'SMG ammo +60'], armor: ['#4cc9ff', 'Body armour +50'], health: ['#7ee08a', 'First aid +40'] };
const pkMeshes = PICKUPS.map(p => {
  const g = new THREE.Group(), col = new THREE.Color(PK[p.k][0]), m = new THREE.MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: .55, roughness: .4 });
  const body = p.k === 'health' ? new THREE.Group() : null;
  if (p.k === 'health') { const w = new THREE.MeshStandardMaterial({ color: '#f4f4f2', roughness: .5 }), r = new THREE.MeshStandardMaterial({ color: '#e0313b', emissive: '#e0313b', emissiveIntensity: .5 }); body.add(new THREE.Mesh(new THREE.BoxGeometry(5, 3.4, 2.4), w)); const c1 = new THREE.Mesh(new THREE.BoxGeometry(2.6, .8, 2.5), r), c2 = new THREE.Mesh(new THREE.BoxGeometry(.8, 2.6, 2.5), r); body.add(c1, c2); g.add(body); }
  else if (p.k === 'armor') g.add(new THREE.Mesh(new THREE.BoxGeometry(4.6, 5.4, 1.6), m));
  else g.add(new THREE.Mesh(new THREE.BoxGeometry(4.2, 2.6, 2.6), m));
  const ring = new THREE.Mesh(new THREE.RingGeometry(4.4, 5.4, 28).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: .55, depthWrite: false, blending: THREE.AdditiveBlending })); ring.position.y = -5.4; g.add(ring);
  g.position.set(p.x, groundH(p.x, p.y) + 6, p.y); scene.add(g); return g;
});
function pickups(dt) {
  const q = ppos(), car = player.mode === 'car';
  PICKUPS.forEach((p, i) => { const g = pkMeshes[i]; if (p.t > 0) { p.t -= dt; g.visible = false; return; } g.visible = true; g.rotation.y += dt * 1.6; g.position.y = groundH(p.x, p.y) + 6 + Math.sin(G.T * 2.4 + i) * .8;
    if (G.state !== 'play' || dist(q.x, q.y, p.x, p.y) > (car ? 18 : 10)) return;
    if (p.k === 'armor' && G.armor >= 100) return; if (p.k === 'health' && G.hp >= 100) return;
    p.t = 150; if (p.k === 'pistol') G.inv.pistol.ammo += 24; else if (p.k === 'smg') G.inv.smg.ammo += 60; else if (p.k === 'armor') G.armor = Math.min(100, G.armor + 50); else G.hp = Math.min(100, G.hp + 40);
    sfx('pickup'); toast(PK[p.k][1]); save(); });
}

/* ---------- Tidewater Arms ---------- */
const $ = s => document.querySelector(s);
function openShop() { G.state = 'shop'; stopInputs(); setAttack(false); renderShop(); $('#shop').classList.remove('hide'); sfx('text'); }
function closeShop() { $('#shop').classList.add('hide'); G.state = 'play'; A.shopArm = false; }
function renderShop() {
  $('#shopCash').textContent = `Cash $${Math.max(0, Math.round(G.cash)).toLocaleString()}  ·  Health ${Math.round(G.hp)}  ·  Armour ${Math.round(G.armor)}`;
  const L = $('#shopList'); L.textContent = '';
  for (const it of SHOP_ITEMS) { const b = document.createElement('button'); b.className = 'go alt'; const full = (it.k === 'armor' && G.armor >= 100) || (it.k === 'kit' && G.items.kit >= 3);
    b.textContent = `${it.lab}  ·  $${it.price}${full ? '  (full)' : ''}`; b.disabled = full || G.cash < it.price; if (b.disabled) b.style.opacity = .45;
    b.addEventListener('click', () => buy(it)); L.appendChild(b); }
}
function buy(it) {
  if (G.cash < it.price) return; G.cash -= it.price;
  if (it.k === 'pistol') G.inv.pistol.ammo += 24; else if (it.k === 'smg') G.inv.smg.ammo += 60; else if (it.k === 'armor') G.armor = 100; else { G.items.kit++; toast('First aid kit. G or EAT to use it.', 2.5); }
  sfx('cash'); save(); renderShop();
}
{ const b = $('#shopLeave'); if (b) b.addEventListener('click', e => { e.currentTarget.blur(); closeShop(); }); }

/* ---------- per frame ---------- */
export function updateCombat(dt) {
  const w = curW(), foot = player.mode === 'foot';
  G.gunOut = !!w.gun && foot && G.state === 'play';
  A.cd -= dt; A.noiseT -= dt; A.aimNoteT -= dt; A.lockT -= dt; A.aimT -= dt; A.shotT -= dt; A.regenT -= dt; A.outT -= dt; A.readyT = Math.max(0, (A.readyT || 0) - dt); if (A.aimT > 0) A.readyT = 2.2; if (A.readyT < .5 && G.state === 'play' && G.peds.some(p => p.foe && p.mode === 'fight' && dist(p.x, p.y, player.x, player.y) < 60)) A.readyT = .5;
  if (G.state === 'play' && foot && player.downT <= 0) {
    if (A.reloadT > 0) { A.reloadT -= dt; if (A.reloadT <= 0 && w.gun) { const inv = ammoOf(w), take = Math.min(w.clip - inv.clip, inv.ammo); inv.clip += take; inv.ammo -= take; } }
    if (mp && !mp.held && performance.now() - mp.t > 220) { mp.held = true; setAttack(true); }   // mouse held still: keep attacking
    const want = A.press || A.held;
    if (want && A.cd <= 0) { if (w.gun) fire(w); else startMelee(w); }
    A.press = false;
    // melee: step in, then land the blow at the right moment
    if (A.w && A.t < A.w.dur) { A.t += dt; const mw = A.w;
      if (!A.struck && alive(A.tgt)) { const dx = A.tgt.x - player.x, dy = A.tgt.y - player.y, d = Math.hypot(dx, dy); player.a = Math.atan2(dy, dx); if (d > mw.reach - 2 && d < mw.reach + 14) { const st = Math.min(d - (mw.reach - 3), 60 * dt); player.x += dx / d * st; player.y += dy / d * st; } }
      if (!A.struck && A.t >= mw.hit) { A.struck = true; meleeStrike(mw); } }
    // guns: keep facing the locked target; people at the wrong end of it react
    if (w.gun && alive(A.tgt) && (A.lockT > 0 || A.aimT > 0)) { player.a = Math.atan2(A.tgt.y - player.y, A.tgt.x - player.x);
      if (!A.tgt.l && !A.tgt.cam && !A.tgt.heli && A.aimNoteT <= 0) { A.aimNoteT = 1; aimedAt(A.tgt); witness(player.x, player.y, 'gun'); } }
  } else { A.held = A.held && foot; if (!foot) { A.tgt = null; A.reloadT = 0; } }
  A.restT = (A.restT || 0) - dt; if (A.restT <= 0) G.stam = Math.min(100, G.stam + dt * (player.run && player.moving ? 6 : 30));
  // health comes back slowly to 60 when you stay out of trouble
  if (A.regenT <= 0 && G.hp < 60 && G.hp > 0) G.hp = Math.min(60, G.hp + dt * 4);
  // police fire
  if (G.state === 'play' && G.wanted >= 3 && !player.surr) for (const p of G.peds) { if (!p.cop || p.mode !== 'cop' || !p.aiming) continue; p.shootT = (p.shootT === undefined ? rnd(.5, 1.2) : p.shootT) - dt; if (p.shootT <= 0) { p.shootT = p.swat ? rnd(.4, .75) : rnd(.9, 1.7); copFire(p); } }
  pickups(dt);
  const ds = dist(player.x, player.y, SHOP.x, SHOP.y); if (ds > 24) A.shopArm = true; else if (G.state === 'play' && foot && A.shopArm && ds < 15) { A.shopArm = false; openShop(); }
  fx(dt);
}
// what the hero's arms are doing, for the renderer
export function heroAct() {
  const w = curW(); if (player.mode !== 'foot' || G.state === 'dead') return null;
  if (player.surr) return { pose: 'handsup', ph: 0, w: 1, wpn: null };
  if (G.state !== 'play') return null;   // nobody holds a bat through a conversation
  if (w.gun) { const aiming = A.aimT > 0 || (alive(A.tgt) && A.lockT > 0) || A.held, re = A.reloadT > 0 ? 1 - A.reloadT / w.reload : 0, run = player.moving && player.run;
    return { on: aiming || re > 0, pose: re ? (w.id === 'smg' ? 'lowS' : 'lowP') : aiming ? w.pose : w.id === 'smg' ? 'lowS' : run ? null : A.readyT > 0 ? 'lowP' : null, ph: 0, w: 1, wpn: w.id, gun: 1, reload: re, kick: Math.max(0, A.shotT / .1), quick: aiming ? .13 : .28 }; }
  if (A.w === w && A.t < w.dur) return { on: true, pose: A.move || w.pose, ph: A.t / w.dur, w: 1, wpn: w.id, quick: .06 };
  // still in the fight: fists stay up, the bat stays on the shoulder
  if (A.readyT > 0 && !(player.moving && player.run)) return { on: true, pose: w.kind === 'heavy' ? 'batReady' : w.id === 'knife' ? 'knifeReady' : 'guard', ph: 0, w: 1, wpn: w.id, quick: .16 };
  return { pose: null, ph: 0, w: 0, wpn: w.id };
}
// HUD: health, armour, equipment and ammo
const H = {}; const set = (k, v) => { if (H[k] !== v) { H[k] = v; const el = $(k); if (el) el.textContent = v; } };
export function combatHud(dt) {
  A.hurt = Math.max(0, A.hurt - dt * 1.4); const hu = $('#hurt'); if (hu) hu.style.opacity = (A.hurt + (G.hp < 30 && G.state === 'play' ? .25 + .1 * Math.sin(G.T * 5) : 0)).toFixed(2);
  const foot = player.mode === 'foot', w = curW(), inv = ammoOf(w);
  const hp = $('#hpI'), ar = $('#arI'); if (hp) { hp.style.width = Math.round(G.hp) + '%'; hp.style.background = G.hp < 30 ? '#ff6b5b' : '#7ee08a'; } if (ar) ar.style.width = Math.round(G.armor) + '%';
  $('#wpn').classList.toggle('hide', !foot); set('#wpnN', w.name); set('#wpnA', w.gun ? (A.reloadT > 0 ? 'reloading' : `${inv.clip} / ${inv.ammo}`) : '');
  const tc = $('#tc'); if (tc) { tc.classList.toggle('foot', foot); document.body.classList.toggle('solo', !!G.ctl && G.state === 'play' && !tc.classList.contains('hide')); } set('#bWpn', w.short); set('#bAtk', w.gun ? 'SHOOT' : 'HIT');
}
export const combatDebug = { A, W: WEAPONS, fire: () => fire(curW()), melee: () => startMelee(curW()) };
