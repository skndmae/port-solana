// Port Solana: crime and consequences, modelled on how GTA 6 treats the law.
// The police only know what someone saw or a camera recorded: your outfit, your face (or a mask), your car, CCTV footage.
// Stars can be reported (hollow), seen (solid), searching (flashing) or cooling off in a hot zone (red), and you shake
// the heat by changing what they know. Also here: clothes shops, barbers, masks, spare outfits, surrender, roadblocks,
// SWAT vans, the police helicopter, holdups at kiosks and food carts, wallets, loot, snacks and first aid.
import * as THREE from 'three';
import { G, player, ppos, dist, rnd, pick, clamp, angDiff, TAU, lastSeen, save, groundH, awnings, BANK, SHOP, PLAY } from './core.js';
import { K, buildingAt, BLD, inBuilding, onEmbankment, nearestRoad, linePt, TREES, BENCHES } from './city.js';
import { scene, glow, part, explosionFlash } from './gfx.js';
import { makeCar, removeCar, spawnCop, seenByCam } from './vehicles.js';
import { makePed, say, witness } from './people.js';
import { raiseWanted, clearWanted, toast, big, busted, me, keys } from './game.js';
import { sfx } from './audio.js';
import { hitPlayer, tracer, A as CA } from './combat.js';
import { outfitName, OUTFITS } from './avatars.js';
import { together, loveEvent, heartChip, C as COMP } from './love.js';

const $ = s => document.querySelector(s);
const HK = 11.152;                                   // vertical units per metre
export const S = { t: 0, seen: false, recog: false, near: 1e9, heliSee: false };
let ready = false;

/* ---------- state kept in G ---------- */
const fresh = () => ({ cams: new Set(), outfit: null, face: false, masked: false, car: null, who: -1 });
G.prof = fresh(); G.hot = []; G.rep = false; G.mask = false; G.stam = 100;
G.looks = G.looks || [{ o: 0 }, { o: 0 }]; G.own = G.own || { mask: false }; G.items = G.items || { snack: 1, kit: 0, spare: 0 };
export const look = () => G.looks[G.ci];

/* ---------- what the police know ---------- */
const NEW = {};   // icon -> seconds left of the "just added" pulse
export const snapshot = () => ({ ci: G.ci, o: look().o, mask: G.mask, car: player.mode === 'car' ? player.car : null });
export function logEvidence(src, cam, snap) {
  const P = G.prof, add = [], s = snap || snapshot();
  if (P.who !== s.ci) { P.outfit = null; P.face = false; P.masked = false; P.who = s.ci; }   // a different hero is a different description
  if (!s.car) {
    if (P.outfit !== s.o) { P.outfit = s.o; add.push('outfit'); }
    if (s.mask) { if (!P.masked) { P.masked = true; add.push('mask'); } } else if (!P.face) { P.face = true; add.push('face'); }
  } else if (P.car !== s.car) { P.car = s.car; add.push('car'); }
  if (cam && !P.cams.has(cam)) { P.cams.add(cam); add.push('cam'); }
  if (together() && !P.duo) { P.duo = true; add.push('duo'); }
  for (const k of add) NEW[k] = 2.4;
  return add;
}
export function clearEvidence(msg) { const had = hasEvidence(); G.prof = fresh(); if (had && msg) toast(msg); }
const hasEvidence = () => { const P = G.prof; return P.cams.size > 0 || P.outfit !== null || P.face || P.masked || !!P.car || !!P.duo; };
// how close an officer has to be to recognise you from each clue (0 = that clue does not fit you right now)
function recogRange() {
  const P = G.prof, mine = P.who === G.ci, foot = player.mode === 'foot', cam = P.cams.size ? 1.25 : 1; let r = 0;
  if (P.car && !foot && player.car === P.car) r = Math.max(r, 380);
  if (mine && P.outfit !== null && P.outfit === look().o) r = Math.max(r, (foot ? 170 : 60) * cam);
  if (mine && P.face && !G.mask) r = Math.max(r, (foot ? 90 : 45) * cam);
  if (mine && P.masked && G.mask) r = Math.max(r, foot ? 230 : 70);
  if (P.duo && together()) r = Math.max(r * 1.35, foot ? 110 : 50);   // two people who fit the description, together
  return r;
}
export function describe() {
  const P = G.prof, bits = [];
  if (P.who === G.ci && P.outfit !== null) bits.push(`${outfitName(G.ci, P.outfit)} clothes`);
  if (P.who === G.ci && P.masked) bits.push('a mask');
  if (P.car && !P.car.gone) bits.push(`driving a ${colourName(P.car.col)} ${P.car.name}`);
  if (P.duo) bits.push('two of them'); 
  return bits.join(', ');
}
function colourName(hex) { const c = new THREE.Color(hex), h = {}; c.getHSL(h); if (h.s < .18) return h.l > .7 ? 'white' : h.l < .25 ? 'black' : 'grey'; const d = h.h * 360; return d < 15 || d >= 340 ? 'red' : d < 45 ? 'orange' : d < 70 ? 'yellow' : d < 160 ? 'green' : d < 200 ? 'teal' : d < 255 ? 'blue' : d < 290 ? 'purple' : 'pink'; }

/* ---------- line of sight, cover from the sky ---------- */
export function sight(ax, ay, bx, by) { const d = dist(ax, ay, bx, by), n = Math.ceil(d / 20); for (let i = 1; i < n; i++) { const t = i / n; if (buildingAt(ax + (bx - ax) * t, ay + (by - ay) * t)) return false; } return true; }
let RAISED = null;
export function covered(x, y) {
  if (!RAISED) RAISED = BLD.filter(b => b.base >= 22 && (b.flags & 1));
  if (onEmbankment(x, y) && groundH(x, y) < 20) return true;     // under a railway bridge
  for (const b of RAISED) if (inBuilding(b, x, y)) return true;  // under the station canopy or an overhang
  return false;
}

/* ---------- who can see you right now ---------- */
function scan() {
  const q = ppos(), foot = player.mode === 'foot', rr = recogRange(); S.seen = false; S.recog = false; S.near = 1e9;
  const P = G.prof, other = !foot && P.car && player.car !== P.car;
  const check = (x, y, onFoot) => { const d = dist(x, y, q.x, q.y); if (d < S.near) S.near = d; const R = Math.max(rr, G.wanted ? (onFoot ? 300 : other ? 330 : 470) : 0); if (d > R) return; if (d > 70 && !sight(x, y, q.x, q.y)) return; if (G.wanted && d < (onFoot ? 300 : other ? 330 : 470)) S.seen = true; if (d < rr) S.recog = true; };
  for (const c of G.cars) if (c.type === 'police' && !c.dead && !c.gone && c.driver !== 'player' && c.driver !== null) check(c.x, c.y, false);
  for (const p of G.peds) if (p.cop && !p.gone && p.mode !== 'ko' && p.mode !== 'down') check(p.x, p.y, true);
  S.heliSee = !!(heli && !heli.dead && heli.leave <= 0 && dist(heli.x, heli.y, q.x, q.y) < 430 && !covered(q.x, q.y));
  if (S.heliSee) { S.seen = true; if (G.wanted) S.recog = true; }
}

/* ---------- the main police update (called from the game loop) ---------- */
let trackNote = 0, copSpawnT = 0, patrolT = 0, wasRed = 0;
export function policeTick(dt) {
  if (!ready) init(); if (G.state !== 'play') return;
  for (const k in NEW) NEW[k] -= dt;
  S.t -= dt; if (S.t <= 0) { S.t = .2; scan(); }
  zonesTick(dt); camsTick(dt); heliTick(dt); blockTick(dt); swatTick(dt); holdTick(dt); perimTick(dt); lootTick(dt); surrenderTick(dt);
  const q = ppos(), tracked = player.mode === 'car' && player.car && player.car.type === 'police';
  if (G.wanted === 0) {
    G.evade = 0; G.rep = false;
    const z = zoneAt(q.x, q.y);
    if (z && S.recog) { G.hot.splice(G.hot.indexOf(z), 1); raiseWanted(Math.max(1, z.lvl - 1), 'An officer recognised you!'); logEvidence('cop'); }
    if (z) { patrolT -= dt; if (patrolT <= 0) { patrolT = 6; let n = 0; for (const c of G.cars) if (c.type === 'police' && !c.dead && !c.gone && dist(c.x, c.y, q.x, q.y) < 1400) n++; if (n < (z.lvl >= 3 ? 2 : 1)) spawnCop(q); } }
    return;
  }
  if (G.wanted >= 2) G.chaseT = G.T;
  if (tracked && trackNote <= 0) { trackNote = 1; toast('Police cars have trackers. They can see exactly where you are.', 4); }
  // patrol cars nearby join in
  for (const c of G.cars) if (c.type === 'police' && c.driver === 'npc' && !c.dead && dist(c.x, c.y, q.x, q.y) < 800) { c.driver = 'cop'; c.siren = true; c.ai = { kind: 'cop', e: null, dir: 1, k: 0, d: 0, nx: null, stuck: 0, rev: 0, out: false }; }
  const seen = (G.rep ? S.recog : S.seen) || tracked;
  if (seen) {
    if (G.rep) { G.rep = false; logEvidence('cop'); toast(`An officer recognised you${describe() ? ' (' + describe() + ')' : ''}!`, 3.5); }
    if (G.evade > 0) G.evade = 0; else G.evade = Math.min(G.evade + dt, 0); lastSeen.x = q.x; lastSeen.y = q.y;
  } else { G.evade += dt; if (G.evade > (G.rep ? 18 + G.wanted * 5 : 5 + G.wanted * 2.6)) escaped(); }
  copSpawnT -= dt; if (copSpawnT <= 0) { copSpawnT = 1.2; const want = [0, 2, 3, 5, 6, 8, 9][G.wanted]; let have = 0; for (const c of G.cars) if (c.driver === 'cop' && !c.swat && !(c.ai && c.ai.block)) have++; if (have < want) spawnCop(G.rep ? lastSeen : q); }
}
function escaped() { const lvl = G.wanted; loveEvent('escape', lvl); addZone(lastSeen.x, lastSeen.y, lvl); clearWanted(hasEvidence() ? 'You lost them. They are still searching the area.' : 'You lost them'); }

/* ---------- reports from witnesses and alarms ---------- */
export function reported(o) {
  o = o || {}; const q = ppos(), x = o.x ?? q.x, y = o.y ?? q.y;
  if (!o.alarm) logEvidence('witness', null, o.snap);
  if (G.wanted > 0 && !G.rep) return;                 // already in a chase, they know
  const lvl = Math.max(G.wanted, o.lvl || 1); G.wanted = Math.min(6, lvl); G.rep = true; G.evade = .01; lastSeen.x = x; lastSeen.y = y; sfx('siren1');
  const d = describe(); toast(o.alarm ? 'Silent alarm! Police are on their way.' : `A witness called the police${d ? '. Suspect: ' + d : ''}.`, 4.5);
}

/* ---------- hot zones: where they keep looking after you got away ---------- */
function addZone(x, y, lvl) {
  const r = 420 + lvl * 120, t = 50 + lvl * 22;
  for (const z of G.hot) if (dist(z.x, z.y, x, y) < z.r) { z.x = (z.x + x) / 2; z.y = (z.y + y) / 2; z.r = Math.max(z.r, r); z.t = Math.max(z.t, t); z.lvl = Math.max(z.lvl, lvl); return z; }
  const z = { x, y, r, t, max: t, lvl }; G.hot.push(z); return z;
}
export const zoneAt = (x, y) => G.hot.find(z => dist(z.x, z.y, x, y) < z.r);
function zonesTick(dt) {
  for (let i = G.hot.length - 1; i >= 0; i--) { G.hot[i].t -= dt; if (G.hot[i].t <= 0) G.hot.splice(i, 1); }
  if (!G.hot.length && G.wanted === 0 && hasEvidence() && !G.prof.cams.size) clearEvidence('The heat died down. Police dropped your description.');
  if (!G.hot.length && G.wanted === 0 && G.prof.cams.size) { G.prof.outfit = null; G.prof.face = false; G.prof.masked = false; G.prof.car = null; G.prof.duo = false; }
}

/* ---------- CCTV ---------- */
const CAMKIND = new Set(['kiosk', 'bank', 'jewelry', 'convenience', 'supermarket', 'mobile_phone', 'pawnbroker', 'gold_buyer', 'weapons', 'electronics', 'department_store', 'mall', 'pharmacy', 'chemist']);
export const CAMS = []; let camMesh = null, camDead = 0;
function buildCams() {
  let n = 0;
  for (const a of awnings) {
    if (!CAMKIND.has(a.kind) && ((a.x * 7.13 + a.y * 3.7) % 1 + 1) % 1 > .18) continue;
    const side = n++ % 2 ? 1 : -1, tx = -a.ny, ty = a.nx, off = Math.min(a.w * .5, 4 * K) * side;
    const x = a.x + tx * off + a.nx * .35 * K, y = a.y + ty * off + a.ny * .35 * K;
    CAMS.push({ x, y, h: groundH(x, y) + 3.5 * HK, a: Math.atan2(a.ny, a.nx), dead: false, cam: true, shop: a });
  }
  for (const s of [BANK, SHOP]) if (s && s.x !== undefined) { const a = s.a !== undefined ? s.a : 0; CAMS.push({ x: s.x, y: s.y, h: groundH(s.x, s.y) + 3.5 * HK, a, dead: false, cam: true }); }
  // one merged housing: grey box, dark lens, a bracket to the wall
  const parts = [], col = (g, c) => { const n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) { a[i * 3] = c[0]; a[i * 3 + 1] = c[1]; a[i * 3 + 2] = c[2]; } g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g.index ? g.toNonIndexed() : g; };
  parts.push(col(new THREE.BoxGeometry(3.2, 1.4, 1.4).translate(1.2, 0, 0), [.82, .83, .84]));
  parts.push(col(new THREE.CylinderGeometry(.5, .5, .4, 10).rotateZ(Math.PI / 2).translate(2.95, 0, 0), [.05, .05, .06]));
  parts.push(col(new THREE.BoxGeometry(1.4, .5, .5).translate(-.6, .6, 0), [.3, .31, .33]));
  const geo = mergeAll(parts);
  camMesh = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .5, metalness: .2 }), CAMS.length); camMesh.castShadow = false; camMesh.frustumCulled = false; scene.add(camMesh);
  CAMS.forEach((c, i) => setCam(i));
}
function mergeAll(list) { let n = 0; for (const g of list) n += g.attributes.position.count; const P = new Float32Array(n * 3), N = new Float32Array(n * 3), C = new Float32Array(n * 3); let o = 0;
  for (const g of list) { if (!g.attributes.normal) g.computeVertexNormals(); P.set(g.attributes.position.array, o * 3); N.set(g.attributes.normal.array, o * 3); C.set(g.attributes.color.array, o * 3); o += g.attributes.position.count; }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(N, 3)); g.setAttribute('color', new THREE.BufferAttribute(C, 3)); return g; }
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(0, 0, 0, 'YXZ'), _v = new THREE.Vector3(), _s = new THREE.Vector3(1, 1, 1);
function setCam(i) { const c = CAMS[i]; _e.set(0, -c.a, c.dead ? -1.2 : -.35); _q.setFromEuler(_e); _v.set(c.x, c.h, c.y); _m.compose(_v, _q, _s); camMesh.setMatrixAt(i, _m); camMesh.instanceMatrix.needsUpdate = true; }
// a camera records a crime that happens in front of it
function camsRecord(x, y) {
  for (const c of CAMS) { if (c.dead) continue; const d = dist(c.x, c.y, x, y); if (d > 200 || d < 2) continue; if (Math.abs(angDiff(Math.atan2(y - c.y, x - c.x), c.a)) > 1.05) continue; if (!sight(c.x + Math.cos(c.a) * 6, c.y + Math.sin(c.a) * 6, x, y)) continue;
    const add = logEvidence('cam', c); if (add.includes('cam') && !camNote) { camNote = 1; toast('A CCTV camera caught that. Shoot it to destroy the footage.', 4); } }
}
let camNote = 0;
export function destroyCam(c) {
  if (c.dead) return; c.dead = true; setCam(CAMS.indexOf(c)); sfx('glass'); for (let k = 0; k < 12; k++) part(c.x, c.y, c.h, rnd(-30, 30), rnd(-30, 30), rnd(-10, 30), rnd(.3, .7), [1, .85, .4], 1);
  if (G.prof.cams.delete(c)) toast(G.prof.cams.size ? 'Footage destroyed. Another camera still has you.' : 'CCTV footage destroyed.');
}
// targets for the gun: cameras close enough to hit
export function camTargets(x, y, R) { return CAMS.filter(c => !c.dead && Math.abs(c.x - x) < R && Math.abs(c.y - y) < R); }
function camsTick() {
  if (G.night < .3) return; const q = ppos(); let n = 0;
  for (const c of CAMS) { if (c.dead || n > 24) continue; if (Math.abs(c.x - q.x) > 700 || Math.abs(c.y - q.y) > 700) continue; n++; if ((G.T * 1.3 + c.x) % 2 < 1) glow(c.x + Math.cos(c.a) * 3, c.h + .3, c.y + Math.sin(c.a) * 3, 1, .08, .06); }
}

/* ---------- hooks from the rest of the game ---------- */
// every crime that someone could witness passes through here
export function crimeAt(x, y, kind, src) { if (!ready) init(); if (src && src.shooter) return; camsRecord(x, y); }
// an officer saw you do it
export function copSaw() { G.rep = false; logEvidence('cop'); }

/* ---------- clothes shops, barbers, masks, spare outfits ---------- */
let STORES = null;
function stores() { if (!STORES) STORES = awnings.filter(a => a.kind === 'clothes' || a.kind === 'hairdresser').map(a => ({ x: a.x + a.nx * 1.2 * K, y: a.y + a.ny * 1.2 * K, kind: a.kind === 'clothes' ? 'clothes' : 'barber', name: a.name, a })); return STORES; }
export function storeNear() { if (player.mode !== 'foot') return null; let best = null, bd = 17; for (const s of stores()) { const d = dist(s.x, s.y, player.x, player.y); if (d < bd) { bd = d; best = s; } } return best; }
let store = null;
export function openStore(s) {
  if (S.seen && G.wanted) { toast('Not with the police watching you.'); return; }
  store = s; G.state = 'store'; renderStore(); $('#store').classList.remove('hide'); sfx('text');
}
export function closeStore() { $('#store').classList.add('hide'); store = null; if (G.state === 'store') G.state = 'play'; }
function renderStore() {
  const s = store; if (!s) return; $('#storeT').textContent = s.kind === 'clothes' ? (s.name && s.name !== 'MODE' ? s.name : 'BOUTIQUE') : 'SALON';
  $('#storeC').textContent = `Cash $${Math.max(0, Math.round(G.cash)).toLocaleString()}  ·  Wearing ${outfitName(G.ci, look().o)}${G.mask ? ' and a mask' : ''}`;
  const L = $('#storeL'); L.textContent = ''; const add = (lab, price, ok, fn) => { const b = document.createElement('button'); b.className = 'go alt'; b.textContent = `${lab}  ·  $${price}`; b.disabled = !ok || G.cash < price; if (b.disabled) b.style.opacity = .45; b.addEventListener('click', () => { if (G.cash < price) return; G.cash -= price; fn(); sfx('cash'); save(); renderStore(); }); L.appendChild(b); };
  if (s.kind === 'clothes') {
    const cur = look().o; let shown = 0;
    for (let k = 1; k < OUTFITS.length && shown < 3; k++) { const o = (cur + k + (s.a.x | 0) % 2) % OUTFITS.length; if (o === cur) continue; shown++; add(`New outfit: ${outfitName(G.ci, o)}`, 120, true, () => setOutfit(o, true)); }
    add(`Spare outfit for later (you have ${G.items.spare})`, 80, G.items.spare < 2, () => { G.items.spare++; toast('Press O (or CHANGE) to switch into it when nobody is watching.'); });
    if (!G.own.mask) add('Mask', 60, true, () => { G.own.mask = true; toast('Press V (or MASK) to put it on. Masks hide your face, but people notice them.', 4.5); });
  } else {
    add('New haircut and colour', 60, true, () => { if (G.prof.who === G.ci && G.prof.face) { G.prof.face = false; toast('New hair. Your face no longer matches the description.'); } else toast('Looking sharp.'); });
    add('Quick trim', 20, true, () => toast('Fresh trim.'));
  }
}
function setOutfit(o, shop) {
  look().o = o; if (shop) loveEvent('shop'); sfx('zip'); for (let k = 0; k < 14; k++) part(player.x + rnd(-6, 6), player.y + rnd(-6, 6), groundH(player.x, player.y) + rnd(4, 22), rnd(-15, 15), rnd(-15, 15), rnd(0, 15), rnd(.3, .7), [1, 1, 1], 0);
  if (G.prof.who === G.ci && G.prof.outfit !== null && G.prof.outfit !== o) { G.prof.outfit = null; toast(shop ? 'New clothes. The outfit in your description is gone.' : 'Changed. Your outfit no longer matches the description.'); }
  else if (!shop) toast(`Changed into ${outfitName(G.ci, o)}.`);
  save();
}
export function toggleMask() {
  if (!G.own.mask) { toast('You need a mask first. Clothes shops sell them.'); return; }
  if (player.mode !== 'foot') { toast('Get out of the car first.'); return; }
  G.mask = !G.mask; sfx('zip'); if (G.mask) witness(player.x, player.y, 'mask'); toast(G.mask ? 'Mask on.' : 'Mask off.', 1.6);
}
export function spareOutfit() {
  if (!G.items.spare) { toast('No spare outfit. Clothes shops sell them.'); return; }
  if (player.mode !== 'foot') { toast('Get out of the car to change.'); return; }
  if (S.seen && G.wanted) { toast('Not while they can see you.'); return; }
  G.items.spare--; setOutfit((look().o + 1 + (Math.random() * (OUTFITS.length - 2) | 0)) % OUTFITS.length, false);
}

/* ---------- healing: snacks from street food, first aid kits from Tidewater Arms ---------- */
export function useItem() {
  if (G.state !== 'play' || G.hp <= 0) return; if (G.hp >= 100) { toast('You feel fine.', 1.5); return; }
  const kit = G.items.kit > 0 && (G.hp < 55 || !G.items.snack), snack = !kit && G.items.snack > 0;
  if (!kit && !snack) { toast('Nothing to eat. Food carts and kiosks sell snacks, Tidewater Arms sells first aid.', 4); return; }
  if (kit) { G.items.kit--; G.hp = Math.min(100, G.hp + 50); sfx('pickup'); toast('First aid +50', 1.6); } else { G.items.snack--; G.hp = Math.min(100, G.hp + 20); G.eatT = 1.5; sfx('eat'); toast('Snack +20', 1.6); }
  save();
}

/* ---------- surrender ---------- */
let hT = 0, surrNote = 0;
function surrenderTick(dt) {
  const want = (keys.KeyH || touchHands) && player.mode === 'foot' && G.wanted > 0;
  if (want && !player.surr) { hT += dt; if (hT > .35) { if (G.wanted > 4) { if (surrNote <= 0) { toast('At this level they are not taking prisoners.'); surrNote = 3; } } else { player.surr = true; player.vx = player.vy = 0; toast('Hands up. Wait for an officer to cuff you.', 3); } } }
  else if (!want) { hT = 0; if (player.surr) { player.surr = false; if (G.state === 'play' && G.wanted) toast('Changed your mind!', 1.5); } }
  surrNote -= dt;
  if (!player.surr) return; if (G.wanted === 0 || player.mode !== 'foot') { player.surr = false; return; }
  for (const p of G.peds) if (p.cop && p.mode === 'cop' && dist(p.x, p.y, player.x, player.y) < 20) { player.surr = false; sfx('cuff'); busted(true); return; }
}
let touchHands = false; export function setHands(on) { touchHands = on; }

/* ---------- roadblocks at four stars and up ---------- */
let rb = null, rbT = 8;
function blockTick(dt) {
  const q = ppos();
  if (rb) { const far = dist(rb.x, rb.y, q.x, q.y) > 1700; if ((far || G.wanted < 3) && !seenByCam(rb.x, rb.y)) { for (const c of rb.cars) if (!c.gone) removeCar(c); for (const p of rb.cops) if (!p.gone && p.mode !== 'cop') p.gone = true; rb = null; } return; }
  rbT -= dt; if (G.wanted < 4 || player.mode !== 'car' || rbT > 0) return; rbT = G.wanted >= 6 ? 14 : 22;
  const c = player.car, sp = Math.hypot(c.vx, c.vy); if (sp < 120) return; const ux = c.vx / sp, uy = c.vy / sp;
  for (const ahead of [780, 650, 900]) {
    const r = nearestRoad(q.x + ux * ahead, q.y + uy * ahead, 160, e => e.drive && e.cls <= 3); if (!r) continue;
    const h = linePt(r.e, r.s, 0, [0, 0, 0]), hd = h[2]; if (Math.abs(Math.cos(angDiff(hd, Math.atan2(uy, ux)))) < .75) continue;
    if (h[0] < PLAY.x0 + 80 || h[0] > PLAY.x1 - 80 || h[1] < PLAY.y0 + 80 || h[1] > PLAY.y1 - 80) continue;
    if (seenByCam(h[0], h[1], -900, .55) && dist(h[0], h[1], q.x, q.y) < 700) continue;
    const half = Math.max(16, (r.e.w || 20) / 2 - 6), px = -Math.sin(hd), py = Math.cos(hd), cars = [], cops = [];
    for (const s of [-1, 1]) { const x = h[0] + px * s * half * .55, y = h[1] + py * s * half * .55, car = makeCar('police', x, y, hd + Math.PI / 2 + rnd(-.2, .2)); car.driver = 'cop'; car.siren = true; car.ai = { kind: 'cop', block: true, e: null, dir: 1, k: 0, d: 0, nx: null, stuck: 0, rev: 0, out: true }; G.cars.push(car); cars.push(car);
      const bx = Math.cos(hd) * (Math.cos(angDiff(hd, Math.atan2(uy, ux))) > 0 ? 1 : -1), by = Math.sin(hd) * (Math.cos(angDiff(hd, Math.atan2(uy, ux))) > 0 ? 1 : -1);
      const o = makePed(x + bx * 26, y + by * 26, { cop: true, mode: 'cop', shirt: '#22305a', pants: '#1a2140', hair: '#141826', long: false }); G.peds.push(o); cops.push(o); }
    rb = { x: h[0], y: h[1], cars, cops }; toast('Roadblock ahead!', 2.5); return;
  }
}

/* ---------- SWAT vans at five stars ---------- */
let swatT = 6;
function swatTick(dt) { if (G.wanted < 5) { swatT = 6; return; } swatT -= dt; if (swatT > 0) return; swatT = 18; let n = 0; for (const c of G.cars) if (c.swat && !c.dead && !c.gone) n++; if (n < (G.wanted >= 6 ? 2 : 1)) spawnCop(ppos(), 'swat'); }

/* ---------- the police helicopter ---------- */
let heli = null, heliCD = 0, rotorT = 0;
function heliMesh() {
  const g = new THREE.Group(), body = new THREE.MeshStandardMaterial({ color: 0x1d2c4d, roughness: .45, metalness: .3 }), white = new THREE.MeshStandardMaterial({ color: 0xe9eef3, roughness: .5 }), dark = new THREE.MeshStandardMaterial({ color: 0x15181c, roughness: .6 }), glass = new THREE.MeshStandardMaterial({ color: 0x0c1a24, roughness: .1, metalness: .6 });
  const hull = new THREE.Mesh(new THREE.SphereGeometry(1, 18, 12), body); hull.scale.set(13, 14, 30); g.add(hull);
  const band = new THREE.Mesh(new THREE.SphereGeometry(1.01, 18, 6, 0, TAU, 1.45, .35), white); band.scale.set(13, 14, 30); g.add(band);
  const win = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 8, 0, Math.PI, 0, 1.3), glass); win.scale.set(11.5, 12, 17); win.rotation.y = -Math.PI / 2; win.position.set(0, 2, 13); g.add(win);
  const boom = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 3.6, 46, 10), body); boom.rotation.x = Math.PI / 2; boom.position.set(0, 4, -46); g.add(boom);
  const fin = new THREE.Mesh(new THREE.BoxGeometry(1.2, 14, 9), body); fin.position.set(0, 10, -66); g.add(fin);
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 1.4, 6, 8), dark); mast.position.set(0, 16, 0); g.add(mast);
  const rotor = new THREE.Group(); for (const r of [0, Math.PI / 2]) { const b = new THREE.Mesh(new THREE.BoxGeometry(108, .6, 3.6), dark); b.rotation.y = r; rotor.add(b); } rotor.position.set(0, 19, 0); g.add(rotor);
  const tail = new THREE.Mesh(new THREE.BoxGeometry(.5, 16, 2.4), dark); tail.position.set(1.6, 10, -66); g.add(tail);
  for (const s of [-1, 1]) { const sk = new THREE.Mesh(new THREE.CylinderGeometry(.8, .8, 40, 6), dark); sk.rotation.x = Math.PI / 2; sk.position.set(s * 9, -16, 2); g.add(sk); }
  const coneM = new THREE.MeshBasicMaterial({ color: 0xfff4d6, transparent: true, opacity: .1, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.FrontSide });
  const cone = new THREE.Mesh(new THREE.ConeGeometry(1, 1, 20, 1, true).translate(0, -.5, 0), coneM); scene.add(cone);
  const spotM = new THREE.MeshBasicMaterial({ color: 0xfff1c9, transparent: true, opacity: .32, blending: THREE.AdditiveBlending, depthWrite: false });
  const spot = new THREE.Mesh(new THREE.CircleGeometry(1, 28).rotateX(-Math.PI / 2), spotM); scene.add(spot);
  g.traverse(o => { if (o.isMesh) o.castShadow = true; }); scene.add(g);
  return { g, rotor, cone, spot, coneM, spotM };
}
function heliTick(dt) {
  heliCD -= dt; const q = ppos();
  if (!heli) { if (G.wanted >= 5 && heliCD <= 0) { const an = Math.random() * TAU; heli = { x: q.x + Math.cos(an) * 1500, y: q.y + Math.sin(an) * 1500, h: groundH(q.x, q.y) + 300, a: an + Math.PI, vx: 0, vy: 0, hp: 520, dead: false, leave: 0, lx: q.x, ly: q.y, shootT: 3, orb: Math.random() * TAU, heli: true, ...heliMesh() }; toast('Police helicopter overhead! Hide under bridges or the station roof.', 4); } return; }
  const H = heli;
  if (H.dead) { H.vh -= 260 * dt; H.h += H.vh * dt; H.x += H.vx * dt; H.y += H.vy * dt; H.g.rotation.z += dt * 2.4; H.rotor.rotation.y += dt * 6; if (Math.random() < dt * 30) part(H.x, H.y, H.h, rnd(-20, 20), rnd(-20, 20), rnd(10, 40), rnd(.4, .9), [1, .5, .15], 1);
    const gy = groundH(H.x, H.y); if (H.h <= gy + 8) { explosionFlash(H.x, H.y, gy + 10); sfx('boom', 1.2); for (let k = 0; k < 40; k++) part(H.x + rnd(-20, 20), H.y + rnd(-20, 20), gy + 10, rnd(-80, 80), rnd(-80, 80), rnd(30, 140), rnd(.6, 1.4), [1, .55, .15], 1); killHeli(); heliCD = 45; }
    else syncHeli(dt); return; }
  if (G.wanted < 5 && !H.leave) H.leave = 1;
  let tx, ty; if (H.leave) { H.leave += dt; tx = H.x + Math.cos(H.a) * 900; ty = H.y + Math.sin(H.a) * 900; if (H.leave > 12 || dist(H.x, H.y, q.x, q.y) > 2400) { killHeli(); return; } }
  else { H.orb += dt * .35; const c = S.heliSee ? q : lastSeen; tx = c.x + Math.cos(H.orb) * 150; ty = c.y + Math.sin(H.orb) * 150; }
  const dx = tx - H.x, dy = ty - H.y, d = Math.hypot(dx, dy), sp = Math.min(d > 600 ? 460 : 240, d * 1.2); H.vx += ((dx / (d || 1)) * sp - H.vx) * Math.min(1, dt * 1.2); H.vy += ((dy / (d || 1)) * sp - H.vy) * Math.min(1, dt * 1.2);
  H.x += H.vx * dt; H.y += H.vy * dt; H.h += (groundH(H.x, H.y) + (H.leave ? 420 : 260) - H.h) * Math.min(1, dt * .8); if (Math.hypot(H.vx, H.vy) > 20) H.a = Math.atan2(H.vy, H.vx);
  // the searchlight sweeps around where they last saw you, and locks on when it finds you
  const lt = S.heliSee ? q : { x: lastSeen.x + Math.cos(G.T * .9) * 90, y: lastSeen.y + Math.sin(G.T * 1.3) * 90 }; H.lx += (lt.x - H.lx) * Math.min(1, dt * (S.heliSee ? 5 : 1.2)); H.ly += (lt.y - H.ly) * Math.min(1, dt * (S.heliSee ? 5 : 1.2));
  if (G.wanted >= 6 && S.heliSee && !H.leave) { H.shootT -= dt; if (H.shootT <= 0) { H.shootT = rnd(1.5, 2.3); const th = groundH(q.x, q.y) + (player.mode === 'car' ? 8 : 14); sfx('copshot', clamp(1.2 - dist(H.x, H.y, q.x, q.y) / 600, .3, 1));
    if (Math.random() < .32) { tracer(H.x, H.y, H.h - 14, q.x, q.y, th); hitPlayer(rnd(8, 12)); } else tracer(H.x, H.y, H.h - 14, q.x + rnd(-16, 16), q.y + rnd(-16, 16), th - 6); } }
  syncHeli(dt);
}
function syncHeli(dt) {
  const H = heli, q = ppos(); H.g.position.set(H.x, H.h, H.y); H.g.rotation.y = Math.PI / 2 - H.a; if (!H.dead) { H.g.rotation.z = clamp(-(H.vx * Math.sin(H.a) - H.vy * Math.cos(H.a)) * .002, -.25, .25); H.g.rotation.x = clamp(Math.hypot(H.vx, H.vy) * .0012, 0, .22); } H.rotor.rotation.y += dt * 40;
  const gy = groundH(H.lx, H.ly), len = Math.max(10, Math.hypot(H.lx - H.x, H.ly - H.y, H.h - gy)), on = !H.dead && !H.leave, R = 28;
  H.cone.visible = H.spot.visible = on; if (on) { H.cone.position.set(H.x, H.h - 10, H.y); H.cone.lookAt(H.lx, gy, H.ly); H.cone.rotateX(-Math.PI / 2); H.cone.scale.set(R, len, R); const n = .35 + G.night * .65; H.coneM.opacity = .02 + .05 * n; H.spotM.opacity = .07 + .22 * n; H.spot.position.set(H.lx, gy + .6, H.ly); H.spot.scale.setScalar(R); }
  rotorT -= dt; if (rotorT <= 0) { rotorT = .085; const v = clamp(1.1 - dist(H.x, H.y, q.x, q.y) / 1800, 0, 1); if (v > .02) sfx('rotor', v); }
}
function killHeli() { const H = heli; if (!H) return; scene.remove(H.g); scene.remove(H.cone); scene.remove(H.spot); H.g.traverse(o => { if (o.geometry) o.geometry.dispose(); }); heli = null; }
export const heliTarget = () => heli && !heli.dead ? heli : null;
export function hitHeli(d) { const H = heli; if (!H || H.dead) return; H.hp -= d; part(H.x + rnd(-8, 8), H.y + rnd(-8, 8), H.h, rnd(-20, 20), rnd(-20, 20), rnd(-10, 20), .4, [1, .8, .4], 1); if (H.hp <= 0) { H.dead = true; H.vh = 0; toast('Helicopter down!'); raiseWanted(6); } }

/* ---------- holdups: kiosks and food carts ---------- */
let hold = null; const perims = [];
export function startHoldup(p) {
  if (hold || p.robbed > G.T) { say(p, "There's nothing left!", true); p.mode = 'cower'; p.timer = 3; p.after = null; return; }
  p.mode = 'holdup'; p.timer = 30; say(p, pick(["Okay, okay! Take it!", "Don't shoot! It's yours!", 'Please, I have kids!', "Easy! I'm opening the till!"]), true);
  hold = { p, prog: 0, need: 4.2, cash: Math.round(rnd(160, 420) / 5) * 5, alarm: false, away: 0 }; witness(p.x, p.y, 'holdup', player);
}
const calls = [];   // a robbed clerk phones it in a few seconds later
function holdTick(dt) {
  for (let i = calls.length - 1; i >= 0; i--) { const c = calls[i]; c.t -= dt; if (c.t > 0) continue; calls.splice(i, 1); if (c.who && (c.who.gone || c.who.mode === 'ko')) continue; if (c.who) say(c.who, pick(['Police! I was just robbed!', 'Hello, 110? Someone robbed my shop!', 'They went that way!']), true); reported({ lvl: c.lvl, x: c.x, y: c.y, snap: c.snap }); }
  if (!hold) return; const H = hold, p = H.p, d = dist(p.x, p.y, player.x, player.y), aiming = G.gunOut && player.mode === 'foot' && (CA.tgt === p || Math.abs(angDiff(Math.atan2(p.y - player.y, p.x - player.x), player.a)) < .5);
  if (p.gone || p.mode !== 'holdup' || p.hp <= 0) { end(false); return; }
  if (aiming && d < 80) { H.prog += dt; H.away = 0; if (!H.alarm && Math.random() < dt * .05) alarm(); }
  else { H.away += dt; if (!H.alarm && Math.random() < dt * .35) alarm(); if (H.away > 3 || d > 150) { say(p, 'Help! Police!', true); end(false); return; } }
  if (H.prog >= H.need) { G.cash += H.cash; loveEvent('holdup'); big(`+$${H.cash}`, 'Now get out of here', '#c3f7cc', 2); sfx('cash'); end(true); }
  function alarm() { H.alarm = true; sfx('alarm'); reported({ lvl: 2, alarm: true, x: p.x, y: p.y }); }
  function end(ok) { hold = null; p.robbed = G.T + 600; if (p.mode === 'holdup') { p.mode = 'cower'; p.timer = rnd(4, 6); p.after = null; } addZone(p.x, p.y, H.alarm ? 2 : 1); perims.push({ x: p.x, y: p.y, t: 200, car: null, cop: null });
    if (!H.alarm) calls.push({ t: ok ? rnd(5, 8) : .5, lvl: ok ? 2 : 1, x: p.x, y: p.y, snap: snapshot(), who: p }); }
}
export const holdState = () => hold ? { p: hold.p, f: hold.prog / hold.need, alarm: hold.alarm } : null;
// after a holdup the police keep a car outside for a while, in case you come back
function perimTick(dt) {
  const q = ppos();
  for (let i = perims.length - 1; i >= 0; i--) { const P = perims[i]; P.t -= dt;
    if (!P.car && P.t > 0 && dist(P.x, P.y, q.x, q.y) > 650 && !seenByCam(P.x, P.y)) { const r = nearestRoad(P.x, P.y, 150, e => e.drive); if (r) { const h = linePt(r.e, r.s, (r.e.w || 20) / 2 - 10, [0, 0, 0]); const c = makeCar('police', h[0], h[1], h[2]); c.driver = 'cop'; c.siren = false; c.ai = { kind: 'cop', block: true, e: null, dir: 1, k: 0, d: 0, nx: null, stuck: 0, rev: 0, out: true }; G.cars.push(c); P.car = c;
      const o = makePed(h[0] + Math.cos(h[2] + 1.57) * 22, h[1] + Math.sin(h[2] + 1.57) * 22, { cop: true, mode: 'post', a: Math.atan2(P.y - h[1], P.x - h[0]), shirt: '#22305a', pants: '#1a2140', hair: '#141826', long: false }); G.peds.push(o); P.cop = o; } }
    if (P.t <= 0 && dist(P.x, P.y, q.x, q.y) > 600 && (!P.car || !seenByCam(P.car.x, P.car.y))) { if (P.car && !P.car.gone && P.car.driver === 'cop') removeCar(P.car); if (P.cop && P.cop.mode === 'post') P.cop.gone = true; perims.splice(i, 1); } }
}

/* ---------- wallets and loot ---------- */
export function robNear() { if (player.mode !== 'foot') return null; let best = null, bd = 24; for (const p of G.peds) { if (p.mode !== 'handsup' || p.gone || p.robbed > G.T) continue; const d = dist(p.x, p.y, player.x, player.y); if (d < bd) { bd = d; best = p; } } return best; }
export function rob(p) { const amt = Math.round(rnd(12, 95)); p.robbed = G.T + 999; G.cash += amt; sfx('cash'); say(p, pick(['Take it, just take it!', "That's all I have!", 'Here! Please go!']), true); toast(`Took their wallet: +$${amt}`, 2); p.timer = .6; witness(p.x, p.y, 'mug', player); save(); }
export function vendorNear() { if (player.mode !== 'foot') return null; for (const p of G.peds) if (p.mode === 'vendor' && !p.gone && dist(p.x, p.y, player.x, player.y) < 30) return p; return null; }
export function buySnack(p) { if (G.items.snack >= 4) { toast('Your pockets are full of snacks.'); return; } if (G.cash < 6) { toast('A snack costs $6.'); return; } G.cash -= 6; G.items.snack++; sfx('cash'); loveEvent('snack'); say(p, pick(['Enjoy!', 'Extra sauce, on the house.', 'Guten Appetit!', 'Come again!']), true); toast(`Bought a snack ($6). You have ${G.items.snack}. G or EAT to use.`, 3); save(); }
function lootTick() {
  if (player.mode !== 'foot') return;
  for (const p of G.peds) { if (!p.loot || p.mode !== 'ko' || p.gone) continue; if (Math.abs(p.x - player.x) > 11 || Math.abs(p.y - player.y) > 11) { if (dist(p.x, p.y, player.x, player.y) < 300 && G.night > .3) glow(p.x, groundH(p.x, p.y) + 2, p.y, .9, .8, .3); continue; }
    const L = p.loot; p.loot = null; const bits = []; if (L.cash) { G.cash += L.cash; bits.push(`$${L.cash}`); } if (L.pistol) { G.inv.pistol.ammo += L.pistol; bits.push(`${L.pistol} pistol rounds`); } if (L.smg) { G.inv.smg.ammo += L.smg; bits.push(`${L.smg} SMG rounds`); } if (L.snack && G.items.snack < 4) { G.items.snack++; bits.push('a snack'); }
    if (bits.length) { sfx('pickup'); toast('Picked up ' + bits.join(', '), 2); save(); } }
}

/* ---------- covering from gunfire: behind parked cars, benches, trees and shelters ---------- */
export function findCover(x, y, tx, ty) {
  let best = null, bs = 1e9; const tryP = (ox, oy, r) => { const dx = ox - tx, dy = oy - ty, d = Math.hypot(dx, dy) || 1, px = ox + dx / d * (r + 6), py = oy + dy / d * (r + 6), dd = dist(px, py, x, y); if (dd > 150 || dist(px, py, tx, ty) < 55) return; if (buildingAt(px, py)) return; const s = dd + (d < 120 ? 40 : 0); if (s < bs) { bs = s; best = { x: px, y: py }; } };
  for (const c of G.cars) { if (c.gone || c === player.car || Math.hypot(c.vx, c.vy) > 15) continue; if (Math.abs(c.x - x) < 160 && Math.abs(c.y - y) < 160) tryP(c.x, c.y, c.w * .7); }
  for (const t of TREES) if (Math.abs(t[0] - x) < 150 && Math.abs(t[1] - y) < 150) tryP(t[0], t[1], 4);
  for (const b of BENCHES) { const bx = b[0] ?? b.x, by = b[1] ?? b.y; if (Math.abs(bx - x) < 150 && Math.abs(by - y) < 150) tryP(bx, by, 6); }
  return best;
}

/* ---------- the HUD: stars, what they know, items ---------- */
const ICON = {
  cam: '<path d="M2 6h9l3-2v8l-3-2H2z"/><circle cx="6" cy="8" r="1.6" fill="#10171c"/>',
  outfit: '<path d="M8 3a1.6 1.6 0 1 1 1.6 1.6c-.6 0-1 .4-1 .9v.6l6 4.2c.5.4.2 1.2-.4 1.2H1.8c-.6 0-.9-.8-.4-1.2l6-4.2"/>',
  face: '<circle cx="8" cy="5.5" r="3.4"/><path d="M1.5 15c.6-3.4 3.3-5.2 6.5-5.2s5.9 1.8 6.5 5.2z"/>',
  mask: '<circle cx="8" cy="6" r="4.2"/><rect x="3.4" y="4.6" width="9.2" height="2.3" rx="1" fill="#10171c"/><path d="M1.5 15c.6-3.4 3.3-5 6.5-5s5.9 1.6 6.5 5z"/>',
  duo: '<circle cx="5" cy="5" r="2.6"/><circle cx="11" cy="5" r="2.6"/><path d="M.5 14c.4-2.8 2.2-4.4 4.5-4.4 1.2 0 2.2.4 3 1.1.8-.7 1.8-1.1 3-1.1 2.3 0 4.1 1.6 4.5 4.4z"/>',
  car: '<path d="M2 10l1.6-4.2c.3-.7.9-1.1 1.6-1.1h5.6c.7 0 1.3.4 1.6 1.1L14 10v3h-2v-1.2H4V13H2z"/><circle cx="4.8" cy="10" r=".9" fill="#10171c"/><circle cx="11.2" cy="10" r=".9" fill="#10171c"/>',
};
const hc = { s: '', e: '', i: '', x: '' };
export function crimeHud() {
  if (!ready) init();
  const q = ppos(), z = G.wanted === 0 ? zoneAt(q.x, q.y) : null, P = G.prof, mine = P.who === G.ci;
  // stars: solid when they see you, flashing while they search, hollow when only reported, red while a hot zone remembers you
  const n = G.wanted || (z && hasEvidence() ? z.lvl : 0), cls = G.wanted ? (G.rep ? 'hol' : 'on') : 'red', flash = G.wanted > 0 && !G.rep && G.evade > 0;
  const sk = n + cls + flash; if (hc.s !== sk) { hc.s = sk; let h = ''; for (let i = 0; i < 6; i++) h += `<i class="${i < n ? cls : ''}">★</i>`; $('#stars').innerHTML = h; $('#stars').classList.toggle('flash', flash); }
  // what the police know about you
  const ev = []; if (P.cams.size) ev.push(['cam', 1]); if (mine && P.outfit !== null) ev.push(['outfit', P.outfit === look().o ? 1 : 0]); if (mine && P.face) ev.push(['face', G.mask ? 0 : 1]); if (mine && P.masked) ev.push(['mask', G.mask ? 1 : 0]); if (P.car && !P.car.gone) ev.push(['car', player.car === P.car ? 1 : 0]); if (P.duo) ev.push(['duo', together() ? 1 : 0]);
  const ek = ev.map(e => e[0] + e[1] + (NEW[e[0]] > 0 ? 'n' : '')).join(); if (hc.e !== ek) { hc.e = ek; $('#evid').innerHTML = ev.map(([k, on]) => `<svg viewBox="0 0 16 16" class="${on ? 'on' : ''}${NEW[k] > 0 ? ' new' : ''}" aria-label="${k}">${ICON[k]}</svg>`).join(''); }
  // stamina and pockets
  const st = $('#stI'); if (st) { st.style.width = Math.round(G.stam) + '%'; st.parentNode.classList.toggle('hide', G.stam > 99 || player.mode !== 'foot'); }
  const it = `${heartChip()}${G.items.snack ? `<span>FOOD ${G.items.snack}</span>` : ''}${G.items.kit ? `<span>AID ${G.items.kit}</span>` : ''}${G.items.spare ? `<span>OUTFIT ${G.items.spare}</span>` : ''}${G.own.mask ? `<span class="${G.mask ? 'on' : ''}">MASK</span>` : ''}`;
  if (hc.i !== it) { hc.i = it; $('#items').innerHTML = it; }
  // holdup progress
  const H = holdState(), pr = $('#prog'); pr.classList.toggle('hide', !H); if (H) { $('#progI').style.width = Math.round(H.f * 100) + '%'; $('#progL').textContent = H.alarm ? 'Alarm! Grab what you can' : 'Emptying the till. Keep your aim on them'; }
  // touch buttons that only show when they make sense
  const foot = player.mode === 'foot' && G.state === 'play', show = (id, on) => { const b = $(id); if (b) b.classList.toggle('hide', !on); };
  show('#bHands', foot && G.wanted > 0 && G.wanted <= 4 && S.near < 400); show('#bHeal', G.state === 'play' && G.hp < 100 && (G.items.snack + G.items.kit) > 0); show('#bMask', foot && G.own.mask); show('#bOutfit', foot && G.items.spare > 0);
  const bm = $('#bMask'); if (bm) bm.classList.toggle('on', G.mask); const bh = $('#bHands'); if (bh) bh.classList.toggle('on', !!player.surr);
}
// the GET IN button doubles as the contextual action on foot
export function actionLabel() { if (player.mode !== 'foot') return null; if (robNear()) return 'TAKE WALLET'; const s = storeNear(); if (s) return s.kind === 'clothes' ? 'CLOTHES' : 'SALON'; if (vendorNear()) return 'BUY FOOD'; return null; }
export function crimeAction() {
  if (player.mode !== 'foot' || G.state !== 'play') return false;
  const r = robNear(); if (r) { rob(r); return true; }
  const s = storeNear(); if (s) { openStore(s); return true; }
  const v = vendorNear(); if (v) { buySnack(v); return true; }
  return false;
}
// maps: hot zones, clothes shops and salons
export function mapDraw(g, P_, k, mini, dp) {
  for (const z of G.hot) { const [a, b] = P_(z.x, z.y), r = z.r * k; g.fillStyle = `rgba(255,60,60,${.14 + .1 * Math.sin(G.T * 3)})`; g.beginPath(); g.arc(a, b, r, 0, TAU); g.fill(); g.strokeStyle = 'rgba(255,80,80,.8)'; g.lineWidth = 1.5 * dp; g.setLineDash([4 * dp, 3 * dp]); g.stroke(); g.setLineDash([]); }
  if (G.wanted && G.rep) { const [a, b] = P_(lastSeen.x, lastSeen.y); g.strokeStyle = 'rgba(120,170,255,.85)'; g.lineWidth = 2 * dp; g.beginPath(); g.arc(a, b, 260 * k, 0, TAU); g.stroke(); }
  const q = ppos(), R = mini ? 1100 : 1e9;
  for (const s of stores()) { if (Math.abs(s.x - q.x) > R || Math.abs(s.y - q.y) > R) continue; const [a, b] = P_(s.x, s.y); g.fillStyle = s.kind === 'clothes' ? '#c99bff' : '#7fe0d0'; g.beginPath(); g.arc(a, b, (mini ? 2.2 : 3.2) * dp, 0, TAU); g.fill(); }
  if (heli && !heli.dead) { const [a, b] = P_(heli.x, heli.y); g.fillStyle = '#ffffff'; g.font = `900 ${10 * dp}px Outfit,sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('✚', a, b); }
}

/* ---------- keys and touch buttons ---------- */
function init() {
  if (ready) return; ready = true; buildCams();
  addEventListener('keydown', e => { if (e.repeat) return; if (G.state === 'store') { if (['Escape', 'KeyE', 'KeyF', 'Enter'].includes(e.code)) closeStore(); return; } if (G.state !== 'play') return;
    if (e.code === 'KeyG') useItem(); else if (e.code === 'KeyV') toggleMask(); else if (e.code === 'KeyO') spareOutfit(); });
  const tap = (id, fn) => { const b = $(id); if (b) b.addEventListener('pointerdown', e => { e.preventDefault(); fn(); }); };
  tap('#bHeal', useItem); tap('#bMask', toggleMask); tap('#bOutfit', spareOutfit);
  const bh = $('#bHands'); if (bh) { bh.addEventListener('pointerdown', e => { e.preventDefault(); setHands(true); try { bh.setPointerCapture(e.pointerId); } catch (_) { } }); for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) bh.addEventListener(ev, () => setHands(false)); }
  const lv = $('#storeLeave'); if (lv) lv.addEventListener('click', closeStore);
}
export const crimeDebug = { S, CAMS, get heli() { return heli; }, get rb() { return rb; }, perims, addZone, reported, scan, init, startHoldup, get hold() { return hold; } };
