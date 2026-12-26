// Port Solana: pedestrians with personalities, awareness, routines and graded reactions, plus the two 3D leads.
import * as THREE from 'three';
import { TAU, clamp, lerp, dist, rnd, pick, angDiff, M as MET, awnings, benches, carts, photoSpots, clubQueue, SHELTERS, pushOut, groundH, G, player, ppos, camS, PLAY, lastSeen, BOSS, INN } from './core.js';
import { K, WE, WN, linePt, lineProj, nearestWalk, walkGreen, buildingAt, onEmbankment } from './city.js';
import { scene, camera, instanced, blob, bubbles, mergeGeometries, tint, shadowNear, nearShadows } from './gfx.js';
import { seenByCam, carCircles, VIEW } from './vehicles.js';
import { raiseWanted, pedHit, getLine, subtitle, toast, report } from './game.js';
import { sfx } from './audio.js';
import { hitPlayer, npcFire } from './combat.js';
import { crimeAt, findCover, startHoldup } from './crime.js';
import { STALLS, xmasOn } from './xmas.js';

const SHIRT = ['#ff5f57', '#2f80ed', '#ffd23f', '#27ae60', '#ffffff', '#ff7eb6', '#9b51e0', '#56ccf2', '#f2994a', '#1f9e8f', '#222831', '#e9e2d0', '#c0392b', '#f4c7c3'];
const PANTS = ['#2e3a59', '#3b3b3b', '#c2a27a', '#1b4d6b', '#e8e2d0', '#5a3e2b', '#6b7a8f', '#1d1d22'];
const SKIN = ['#f1c7a5', '#e0ac85', '#c98a63', '#a86b47', '#7d4a2f', '#5a3420'];
const HAIR = ['#1b1210', '#3b2416', '#7a4a22', '#d9b45c', '#e7e2dc', '#b0442a', '#111111', '#6b3e2e'];

/* ---------- temperament ---------- */
// share of the population, bravery, curiosity, hurry, rudeness. Everyone gets a small random spread on top,
// so two nervous people never behave exactly alike.
const TEMPER = { calm: [.34, .55, .35, .4, .2], nervous: [.22, .12, .25, .62, .05], tough: [.14, .92, .3, .4, .75], nosy: [.16, .5, .9, .22, .3], showoff: [.14, .62, .75, .35, .35] };
function temper() { let r = Math.random(); for (const k in TEMPER) { r -= TEMPER[k][0]; if (r <= 0) return k; } return 'calm'; }
// lanes on a footpath, measured from its middle (+ is to the right of the path's own direction). People keep right.
const laneFor = (dir, e) => (Math.random() < .8 ? dir : -dir) * rnd(.15, .85) * (e ? e.hw : 6);

export function makePed(x, y, o) {
  const sk = pick(SKIN), sleeves = Math.random() < .55, shorts = Math.random() < .3, pk = temper(), T = TEMPER[pk], j = v => clamp(v + rnd(-.12, .12), 0, 1), hurry = j(T[3]);
  const p = Object.assign({ x, y, a: 0, vx: 0, vy: 0, mode: 'walk', b: null, t: 0, dir: 1, spd: lerp(15.5, 24.5, hurry) + rnd(-1.2, 1.2), shirt: pick(SHIRT), pants: pick(PANTS), skin: sk, hair: pick(HAIR), long: Math.random() < .4, sleeves, shorts,
    timer: 0, cop: false, off: 0, ph: Math.random() * 6, ph0: Math.random() * 6, say: '', sayT: 0, dcd: 0, idle: 0, beach: false, sc: rnd(.92, 1.07), bw: rnd(.9, 1.12), slot: null, gone: false, umb: Math.random() < .5,
    pers: pk, brave: j(T[1]), curious: j(T[2]), hurry, rude: j(T[4]),
    sf: 1, sfT: 1, slowT: 0, hurryT: 0, txt: 0, browseCd: rnd(6, 30), lk: null, lyaw: 0, lpitch: 0, lw: 0, think: Math.random() * .4, glanceCd: rnd(0, 3), sirenCd: 0, bumpCd: 0,
    stare: 0, staredCd: 0, annoy: 0, rx: null, lvl: 0, lvlT: 0, after: null, rp: null, rgen: 0, mv: 0, mvx: 0, mvy: 0, hp: pk === 'tough' ? 120 : 100 }, o || {});
  if (p.cop) p.hp = Math.max(p.hp, G.wanted >= 5 ? 170 : 130); else if (pk === 'tough' ? Math.random() < (G.night > .5 ? .38 : .2) : pk === 'showoff' && Math.random() < .05) p.gun = true;
  p.ha = p.a; p.lane = p.offT = p.off; p.px = p.x; p.py = p.y; return p;
}
let subAt = -9;
export function say(p, t, loud) { if (!t) return; p.say = t; p.sayT = 2.2; if (G.state === 'play' && dist(p.x, p.y, ppos().x, ppos().y) < 140 && (loud || G.T - subAt > 1.8)) { subAt = G.T; subtitle(p.cop ? 'Officer' : p.role || 'Passer-by', t); } }
export function knock(p, vx, vy, ran) { if (p.mode === 'story') { p.bumped = G.T; return; } freeSlot(p); leaveGroup(p); p.mode = 'down'; p.timer = 2.4; p.vx = vx; p.vy = vy; p.a = p.ha = Math.atan2(vy, vx); say(p, getLine(ran ? 'ran' : 'hurt')); }
function freeSlot(p) { if (p.slot) { if (p.slot.occ === p) p.slot.occ = null; p.slot = null; } if (p.dog) p.dog.lead = null; if (p.txt > 100) p.txt = 0; }
const STATIC = new Set(['queue', 'sit', 'sunbathe', 'vendor', 'photo', 'club', 'chat', 'phone', 'customer', 'bouncer', 'wait']);
// what someone can drop to react (seated people, sunbathers, vendors and joggers only turn their heads unless it gets serious)
const FREE = new Set(['queue', 'walk', 'tag', 'waitcross', 'pause', 'browse', 'phone', 'wander', 'return', 'customer', 'photo', 'club', 'watch', 'chat', 'cross', 'edge', 'goto', 'lean', 'busstop', 'audience', 'shelter', 'party', 'busk', 'rise', 'quarrel', 'detained']);
const free = p => FREE.has(p.mode) && !p.cop;
const onFootNear = (p, r) => G.state === 'play' && player.mode === 'foot' && dist(p.x, p.y, player.x, player.y) < r;
// look at a point, a person, a car, or the player ('player') for a while
function lookAt(p, x, y, h, dur, ref) { p.lk = { x, y, h, ref: ref || null, T: G.T + dur }; }

/* ---------- the street layout people use ---------- */
// People walk the real footpaths: pavements, pedestrian streets, crossings and park paths.
// p.b is the path they are on, p.t how far along it from its start, p.dir which way they go, p.off how far right of its middle.
const rd = (a, b) => a - b;
// shop windows along each path
for (const a of awnings) { const w = nearestWalk(a.x + a.nx * 3 * K, a.y + a.ny * 3 * K, 8 * K, e => e.kind === 0 || e.kind === 1 || e.kind === 5); if (!w) continue; (w.e.shops = w.e.shops || []).push({ t: w.s, x: a.x, y: a.y, nx: a.nx, ny: a.ny, w: a.w }); }
function walkPos(b, t, off) { const r = linePt(b, t, off, [0, 0, 0]); r.push(1); return r; }
function offAt(b, t, x, y) { return lineProj(b, x, y)[1]; }
// which path to take at a junction: mostly straight on, now and then across the road
function nextPath(p, node) {
  const e0 = p.b, h0 = walkPos(e0, p.dir > 0 ? e0.len : 0, 0)[2] + (p.dir < 0 ? Math.PI : 0), jog = p.mode === 'jog';
  const opts = WN[node].adj.filter(o => o.e !== e0 && o.e.len > .5 && o.e.kind !== 3); if (!opts.length) return null;
  let tot = 0; const w = opts.map(o => { const h = walkPos(o.e, o.dir > 0 ? Math.min(o.e.len, 4) : Math.max(0, o.e.len - 4), 0)[2] + (o.dir < 0 ? Math.PI : 0), turn = Math.abs(angDiff(h, h0));
    let k = (Math.cos(turn) + 1.3) * (o.e.kind === 2 ? (p.crossed > 0 ? .05 : jog ? .15 : .55) : o.e.kind === 4 ? (jog ? 2 : .8) : 1); tot += k; return k; });
  let r = Math.random() * tot; for (let i = 0; i < opts.length; i++) { r -= w[i]; if (r <= 0) return opts[i]; } return opts[0];
}
function enterPath(p, o, over) {
  const keep = p.off * p.dir; p.b = o.e; p.dir = o.dir; p.t = o.dir > 0 ? over : o.e.len - over;
  p.off = p.offT = clamp(keep * p.dir, -o.e.hw, o.e.hw); p.lane = laneFor(p.dir, o.e);
  if (o.e.kind === 2) { p.crossed = 8; p.mode = 'cross'; } else if (p.mode === 'cross') p.mode = 'walk';
}
/* ---------- who is near whom ---------- */
const GRID = new Map(), GC = 32;
function buildGrid() { GRID.clear(); for (const p of G.peds) { if (p.gone) continue; const k = (Math.floor(p.x / GC) + 200) * 1000 + Math.floor(p.y / GC) + 200; let a = GRID.get(k); if (!a) GRID.set(k, a = []); a.push(p); } }
function forNear(x, y, r, fn) { const x0 = Math.floor((x - r) / GC) + 200, x1 = Math.floor((x + r) / GC) + 200, y0 = Math.floor((y - r) / GC) + 200, y1 = Math.floor((y + r) / GC) + 200;
  for (let i = x0; i <= x1; i++) for (let j = y0; j <= y1; j++) { const a = GRID.get(i * 1000 + j); if (a) for (const p of a) if (Math.abs(p.x - x) < r && Math.abs(p.y - y) < r) fn(p); } }

/* ---------- groups: couples and friends walking together ---------- */
const GROUP_OK = new Set(['walk', 'waitcross', 'cross', 'browse', 'pause', 'return', 'phone', 'watch', 'film', 'call']);
function makeGroup(L, n) {
  const span = n * 5; L.spd *= .9; L.grp = [L]; L.gtT = rnd(2, 6);
  const hw = L.b ? L.b.hw : 6, base = clamp(L.lane, -hw + .3, Math.max(-hw + .3, hw - .3 - span)); L.lane = L.off = L.offT = base;
  for (let i = 1; i <= n; i++) {
    const r = walkPos(L.b, L.t, base + i * 5), q = makePed(r[0], r[1], { mode: 'tag', lead: L, ogap: i * 5, gi: i, spd: L.spd, b: L.b, t: L.t, dir: L.dir, role: 'Local', a: L.a });
    q.ldir = L.dir; q.gapR = i * 5 * L.dir; L.grp.push(q); G.peds.push(q);
  }
}
function leaveGroup(p) {
  if (p.lead) { const L = p.lead; if (L.grp) L.grp = L.grp.filter(q => q !== p); p.lead = null; }
  if (p.grp) { for (const q of p.grp) if (q !== p && q.lead === p) { q.lead = null; if (q.mode === 'tag') q.mode = 'return'; } p.grp = null; }
}
function tagStep(p, dt) {
  const L = p.lead;
  if (!L || L.gone || !GROUP_OK.has(L.mode) || dist(p.x, p.y, L.x, L.y) > 90) { leaveGroup(p); p.mode = 'return'; return; }
  let gap = p.gapR, lag = 0;
  if (L.mode === 'walk') {
    if (L.dir !== p.ldir) { // they turned around together: keep whichever side you are already on
      p.ldir = L.dir; const ra = L.a - (L.dir < 0 ? Math.PI : 0), rel = (p.x - L.x) * -Math.sin(ra) + (p.y - L.y) * Math.cos(ra); p.ogap = (rel >= 0 ? 1 : -1) * Math.abs(p.ogap); }
    gap = p.gapR = p.ogap * L.dir; const o = L.off + p.ogap, hw = L.b ? L.b.hw : 6; if (o < -hw - .8 || o > hw + .8) { gap = 0; lag = 7 * p.gi; } // no room side by side: fall in behind
  }
  p.gapS = p.gapS === undefined ? gap : p.gapS + (gap - p.gapS) * Math.min(1, dt * 2); p.lagS = (p.lagS || 0) + (lag - (p.lagS || 0)) * Math.min(1, dt * 2);
  const h = L.ha, fx = Math.cos(h), fy = Math.sin(h), tx = L.x - fy * p.gapS - fx * p.lagS, ty = L.y + fx * p.gapS - fy * p.lagS, dx = tx - p.x, dy = ty - p.y, d = Math.hypot(dx, dy), lv = L.mv || 0;
  const s = Math.min(d * 3 + lv, Math.max(lv * 1.5, p.spd * 1.7));
  if (d > .3) { const st = Math.min(s * dt, d); p.x += dx / d * st; p.y += dy / d * st; }
  p.a = d > 4 ? Math.atan2(dy, dx) : h; p.ph += dt * Math.max(lv, d) * .21;
}
function groupTalk(p, dt) {
  p.gtT -= dt; if (p.gtT > 0) return; p.gtT = rnd(3.5, 8);
  const mem = p.grp.filter(q => q === p || (q.lead === p && q.mode === 'tag')); if (mem.length < 2 || !GROUP_OK.has(p.mode)) return;
  const s = pick(mem); say(s, getLine('chat')); for (const q of mem) if (q !== s) lookAt(q, 0, 0, 0, rnd(1.2, 2.6), s);
  lookAt(s, 0, 0, 0, rnd(.8, 1.8), pick(mem.filter(q => q !== s)));
}

/* ---------- awareness: events ripple outward ---------- */
// [panic radius, alert radius, notice radius, heard from any direction]
const ZONE = { boom: [170, 420, 700, 1], hit: [60, 210, 320, 1], carjack: [45, 180, 280, 1], crash: [26, 150, 300, 1], horn: [0, 34, 120, 1], panic: [0, 60, 120, 0], dance: [0, 0, 130, 0], shout: [0, 0, 70, 1],
  assault: [24, 140, 240, 1], gunshot: [130, 340, 640, 1], gun: [0, 80, 150, 0], holdup: [40, 170, 280, 0], mug: [24, 120, 200, 0], mask: [0, 34, 100, 0] };
const CRIME = new Set(['hit', 'carjack', 'assault', 'gunshot', 'gun', 'holdup', 'mug']), WATCH = new Set(['crash', 'dance', 'carjack', 'hit', 'boom']);
let callerActive = 0;
export function witness(x, y, kind, src, gen) {
  if (G.state !== 'play' || (G.hush && kind !== 'boom') || INN.z) return; const Z = ZONE[kind]; if (!Z) return; gen = gen || 0;
  const civ = !!(src && src.shooter && !src.cop); if (CRIME.has(kind) && !civ) crimeAt(x, y, kind, src);
  const heat = kind === 'gunshot' ? (G.wanted >= 2 ? 3 : 2) : 1, why = kind === 'gunshot' ? 'Shots fired!' : 'A cop saw that!';
  if (CRIME.has(kind) && !civ) { for (const c of G.cars) if (c.driver === 'cop' && c.type === 'police' && !c.dead && dist(c.x, c.y, x, y) < (kind === 'gunshot' ? 480 : 260)) { raiseWanted(Math.max(heat, G.wanted), why); break; } }
  for (const p of G.peds) {
    if (p.gone || p.mode === 'down' || p.mode === 'ko' || p === src) continue; const dx = x - p.x, dy = y - p.y, d = Math.hypot(dx, dy); if (d > Z[2]) continue;
    if (p.cop) { if (CRIME.has(kind) && !civ && d < (kind === 'gunshot' ? 480 : 260)) raiseWanted(Math.max(heat, G.wanted), kind === 'gunshot' ? why : 'An officer saw that!'); continue; }
    if (p.mode === 'fight' || p.mode === 'handsup') continue;
    if (p.mode === 'argue') continue;
    let lvl = d < Z[0] ? 3 : d < Z[1] ? 2 : 1; const behind = Math.abs(angDiff(Math.atan2(dy, dx), p.ha)) > 1.9;
    if (!Z[3] && behind && d > 25) { if (lvl === 1) continue; lvl--; }   // quiet things behind your back mostly go unseen
    if ((p.rx && p.rx.lvl >= lvl) || (p.lvl > lvl && p.lvlT > 0)) continue;
    // a short human delay: the head turns first, the body decides a moment later
    const delay = (lvl === 3 ? rnd(.12, .4) : rnd(.25, .8)) * (p.pers === 'calm' ? 1.3 : p.pers === 'nervous' ? .8 : 1) + d / 1200 + (behind ? .25 : 0);
    p.rx = { lvl, x, y, kind, d: delay, src, gen, crime: CRIME.has(kind) };
    if (lvl > 1 || Math.random() < .5 + p.curious * .5) lookAt(p, x, y, 8, delay + rnd(1.5, 3.5), src && src.x !== undefined ? src : null);
  }
}
function react(p, r) {
  if (p.mode === 'shoot') { if (r.crime && r.lvl >= 2 && r.src !== p) { p.warn = 0; p.provoked = true; } return; }
  if (p.gone || p.cop || p.mode === 'holdup' || p.mode === 'down' || p.mode === 'ko' || p.mode === 'argue' || p.mode === 'fight' || p.mode === 'handsup') return;
  const pc = p.pers, d = dist(p.x, p.y, r.x, r.y), ang = Math.atan2(r.y - p.y, r.x - p.x), src = r.src && r.src !== p && r.src.x !== undefined ? r.src : null, was = p.mode;
  const look = dur => lookAt(p, r.x, r.y, 8, dur, src);
  p.rp = { x: r.x, y: r.y };
  if (r.kind === 'horn') { look(rnd(1, 2.5)); if (r.lvl >= 2 && free(p)) { freeSlot(p); edge(p, r.x, r.y, rnd(1, 2)); if (Math.random() < .25 + p.rude * .6) say(p, getLine('honked')); } }
  else if (r.kind === 'dance') {
    look(rnd(2, 5));
    if (p.mode === 'club') { if (Math.random() < .3) say(p, getLine('cheer')); }
    else if (free(p) && p.mode !== 'watch') { if (pc === 'showoff' && Math.random() < .5) { freeSlot(p); film(p, ang, rnd(4, 7)); } else if (p.curious > .6 && Math.random() < .6) { freeSlot(p); watch(p, r.x, r.y, rnd(3, 6)); } else p.slowT = rnd(2, 4); }
  }
  else if (r.kind === 'shout') look(rnd(1, 2));
  else if ((r.kind === 'gunshot' || r.kind === 'gun') && r.lvl >= 2) {
    // guns empty a street: most people run, a few freeze and duck, the boldest watch from a distance
    p.lvl = 3; p.lvlT = 8; look(rnd(1.5, 3));
    if (p.gun && pc === 'tough' && d < 320 && r.kind === 'gunshot' && !(r.src && r.src.shooter) && Math.random() < .55 && G.state === 'play') { draw(p, .5, true); return; }
    if (p.mode === 'vendor') cower(p, ang, rnd(3, 5), null);
    else { freeSlot(p); if (Math.random() < .45) say(p, getLine(r.kind === 'gun' ? 'scared' : 'shots'));
      if (r.kind === 'gun' && pc !== 'nervous' && d > 40) edge(p, r.x, r.y, rnd(3, 5));
      else if (pc === 'nervous' && d < 70 && Math.random() < .5) cower(p, ang, rnd(1.5, 3), 'flee');
      else if (pc === 'tough' && d > 160 && Math.random() < .5) watch(p, r.x, r.y, rnd(2, 4));
      else { flee(p, r.x, r.y, rnd(3.5, 6), r.gen); if (pc === 'showoff' && Math.random() < .4) p.after = 'film'; } }
  }
  else {
    p.lvl = r.lvl; p.lvlT = r.lvl === 3 ? 7 : r.lvl === 2 ? 4.5 : 2;
    if (r.crime && r.lvl >= 2 && p.gun && pc === 'tough' && d < 230 && player.mode === 'foot' && Math.random() < .45) { draw(p, 3, false); return; }
    if (r.lvl === 1) {
      look(rnd(2, 4.5));
      if (free(p) && p.curious > .68 && WATCH.has(r.kind) && Math.random() < p.curious) { freeSlot(p); if (pc === 'showoff') film(p, ang, rnd(3, 6)); else watch(p, r.x, r.y, rnd(2.5, 5)); }
      else p.slowT = rnd(1.5, 3.5);
    } else if (r.lvl === 2) {
      look(rnd(2.5, 5));
      if (!free(p)) { if (Math.random() < .25) say(p, getLine('whoa')); }
      else {
        freeSlot(p);
        if (r.kind === 'panic' && pc === 'nervous' && Math.random() < .6) flee(p, r.x, r.y, rnd(2, 3.5), r.gen);
        else if (r.crime && !callerActive && G.wanted === 0 && (pc === 'calm' || pc === 'nosy') && Math.random() < .5) call(p, ang);
        else if (pc === 'showoff') film(p, ang, rnd(4, 7));
        else if (pc === 'nosy') { if (Math.random() < .5) film(p, ang, rnd(3, 6)); else watch(p, r.x, r.y, rnd(4, 7)); }
        else if (pc === 'nervous') edge(p, r.x, r.y, rnd(3, 5));
        else if (pc === 'tough' && r.crime && onFootNear(p, 90) && Math.random() < .4) confront(p);
        else watch(p, r.x, r.y, pc === 'tough' ? rnd(3, 6) : rnd(2, 4));
        if (p.mode === 'watch' && Math.random() < .3) say(p, getLine('whoa'));
      }
    } else {
      look(rnd(2, 4));
      if (p.mode === 'vendor') cower(p, ang, rnd(2, 4), null);   // vendors duck behind the cart and stay
      else if ((p.mode === 'sit' || p.mode === 'sunbathe' || p.mode === 'jog') && (pc === 'tough' || pc === 'nosy') && d > 60) { /* stays put, just stares */ }
      else {
        freeSlot(p); if (Math.random() < .4) say(p, getLine('scared'));
        if (pc === 'nervous') { if (d < 32 && Math.random() < .5) cower(p, ang, rnd(.8, 1.6), 'flee'); else flee(p, r.x, r.y, rnd(3, 5), r.gen); }
        else if (pc === 'tough') cower(p, ang, rnd(.35, .7), onFootNear(p, 80) && r.crime ? 'confront' : 'watch');
        else if (pc === 'calm') { flee(p, r.x, r.y, rnd(1.6, 3), r.gen); p.after = 'edge'; }
        else { flee(p, r.x, r.y, rnd(1.2, 2.4), r.gen); p.after = pc === 'showoff' || Math.random() < .5 ? 'film' : 'watch'; }
      }
    }
  }
  if (p.lead && was === 'tag' && p.mode !== 'tag') leaveGroup(p);
}
/* reactions */
function watch(p, x, y, t, ref) { p.mode = 'watch'; p.timer = t; p.wx = x; p.wy = y; p.wref = ref || null; }
function film(p, ang, t, ref) { p.mode = 'film'; p.timer = t; p.a = ang; p.fref = ref || null; if (Math.random() < .5) say(p, getLine('film')); }
function cower(p, ang, t, after) { p.mode = 'cower'; p.timer = t; p.a = ang; p.after = after; }
function call(p, ang) { p.mode = 'call'; p.timer = 4.2; p.a = ang; callerActive = 1; say(p, getLine('call'), true); }
/* ---------- fighting back: armed locals, cover, friends who step in, people who notice they are followed ---------- */
function draw(p, warn, provoked) {
  freeSlot(p); leaveGroup(p); p.partner = null; p.mode = 'shoot'; p.st = rnd(16, 26); p.warn = warn || 0; p.provoked = !!provoked; p.shooter = true;
  p.inCov = false; p.peek = false; p.pk = rnd(.4, .9); p.shootT = rnd(.5, 1.1); p.moving = false; const q = ppos(); p.cov = findCover(p.x, p.y, q.x, q.y); say(p, getLine(warn ? 'warn' : 'draw'), true);
}
function shootStep(p, dt) {
  p.st -= dt; const q = ppos(), dx = q.x - p.x, dy = q.y - p.y, d = Math.hypot(dx, dy);
  if (G.state !== 'play' || d > 480 || p.st <= 0 || p.hp < 30 || player.surr) { p.aiming = false; p.cov = null; p.inCov = false; p.moving = false; p.shooter = false;
    if (p.hp < 30 && d < 480) { fleeFrom(p, q.x, q.y, rnd(3, 5)); say(p, getLine('scared')); } else p.mode = 'return'; return; }
  p.a = Math.atan2(dy, dx); if (!p.lk || G.T > p.lk.T) lookAt(p, 0, 0, 0, 1, 'player');
  if (p.warn > 0) { p.aiming = true; p.moving = false; p.warn -= dt; if (d < 26) p.provoked = true;
    if (p.warn <= 0 && !p.provoked) { if (d < 140 && G.gunOut) p.provoked = true; else { say(p, pick(['Yeah. Keep walking.', 'Smart choice.', 'Not today.']), true); p.aiming = false; p.shooter = false; p.mode = 'return'; } } return; }
  // get behind something first, then pop up, shoot and duck
  if (p.cov && !p.inCov) { const cx = p.cov.x - p.x, cy = p.cov.y - p.y, cd = Math.hypot(cx, cy);
    if (cd > 3) { const st = Math.min(108 * dt, cd); p.x += cx / cd * st; p.y += cy / cd * st; p.a = Math.atan2(cy, cx); p.ph += dt * 16; p.aiming = false; p.moving = true; const r = pushOut(p.x, p.y, 5); if (r) { p.x += r[0]; p.y += r[1]; } return; }
    p.inCov = true; }
  p.moving = false; if (p.inCov && d < 38) { p.cov = null; p.inCov = false; }
  p.pk -= dt; if (p.pk <= 0) { if (p.inCov) { p.peek = !p.peek; p.pk = p.peek ? rnd(1, 1.7) : rnd(.9, 1.8); } else { p.peek = true; p.pk = 9; } }
  p.aiming = !!p.peek;
  if (p.peek) { p.shootT -= dt; if (p.shootT <= 0) { p.shootT = rnd(.55, 1.05); npcFire(p); if (Math.random() < .5) witness(p.x, p.y, 'gunshot', p); } }
}
function copStep(p, dt) {
  if (G.wanted === 0) { p.mode = 'return'; p.aiming = false; p.cov = null; p.inCov = false; return; }
  const tg = ppos(), dx = tg.x - p.x, dy = tg.y - p.y, d = Math.hypot(dx, dy); if (d > 700) { p.mode = 'return'; p.aiming = false; p.cov = null; return; }
  const surr = !!player.surr, s = surr ? 62 : player.mode === 'car' ? 135 : 114;
  // not sure who they are looking for yet, or lost sight of you: search around where you were last seen
  if ((G.rep || G.evade > 0) && !surr) { p.aiming = false; p.cov = null; p.inCov = false; p.srT = (p.srT || 0) - dt;
    if (p.srT <= 0 || p.sx === undefined || dist(p.x, p.y, p.sx, p.sy) < 8) { p.srT = rnd(4, 7); const an = Math.random() * TAU, R = rnd(20, 130); p.sx = lastSeen.x + Math.cos(an) * R; p.sy = lastSeen.y + Math.sin(an) * R; }
    const sx = p.sx - p.x, sy = p.sy - p.y, sd = Math.hypot(sx, sy); if (sd > 4) { const st = Math.min(80 * dt, sd); p.x += sx / sd * st; p.y += sy / sd * st; p.a = Math.atan2(sy, sx); p.ph += dt * 11; } else p.a += dt * .8;
    const r = pushOut(p.x, p.y, 6); if (r) { p.x += r[0]; p.y += r[1]; } return; }
  p.a = Math.atan2(dy, dx);
  // a gunfight on foot: officers take cover and pop up to shoot
  const gunfight = G.wanted >= 3 && player.mode === 'foot' && G.gunOut && !surr && d < 300;
  if (gunfight) { p.covT = (p.covT || 0) - dt; if (!p.cov && p.covT <= 0) { p.covT = 4; p.cov = findCover(p.x, p.y, tg.x, tg.y); p.inCov = false; } } else if (p.cov) { p.cov = null; p.inCov = false; }
  if (p.cov) { const cx = p.cov.x - p.x, cy = p.cov.y - p.y, cd = Math.hypot(cx, cy);
    if (!p.inCov && cd > 3) { const st = Math.min(118 * dt, cd); p.x += cx / cd * st; p.y += cy / cd * st; p.a = Math.atan2(cy, cx); p.ph += dt * 16; p.aiming = false; const r = pushOut(p.x, p.y, 6); if (r) { p.x += r[0]; p.y += r[1]; } return; }
    p.inCov = true; if (d < 40) { p.cov = null; p.inCov = false; return; }
    p.pk = (p.pk || 0) - dt; if (p.pk <= 0) { p.peek = !p.peek; p.pk = p.peek ? rnd(1.1, 1.8) : rnd(.8, 1.5); } p.aiming = !!p.peek; return; }
  p.aiming = (G.wanted >= 3 || surr) && d < 240 && d > 26;   // at three stars officers stop and draw; a surrender is covered at gunpoint
  if (d > (surr ? 14 : 8) && !(p.aiming && d < 120 && !surr)) { p.x += dx / d * s * dt; p.y += dy / d * s * dt; p.ph += dt * 16; } const r = pushOut(p.x, p.y, 6); if (r) { p.x += r[0]; p.y += r[1]; }
}
// friends walking with someone you hurt step in (or run)
function allies(v, grp) {
  for (const q of grp) { if (q === v || q.gone || q.cop || q.mode === 'ko' || q.mode === 'down' || q.mode === 'fight' || q.mode === 'shoot') continue; if (dist(q.x, q.y, v.x, v.y) > 90) continue;
    if (q.gun && q.pers !== 'nervous') draw(q, 0, true);
    else if ((q.pers === 'tough' || q.brave > .65) && player.mode === 'foot' && !G.gunOut && q.hp > 30) { leaveGroup(q); freeSlot(q); q.mode = 'fight'; q.timer = rnd(8, 14); q.punchT = .5; say(q, pick(['Get off them!', 'Hey! That is my friend!', 'Leave them alone!']), true); }
    else { fleeFrom(q, player.x, player.y, rnd(3, 5)); say(q, getLine('scared')); } }
}
// someone who notices you have been right behind them for a while
function followCheck(p, dt) {
  const dx = player.x - p.x, dy = player.y - p.y; if (Math.abs(dx) > 50 || Math.abs(dy) > 50) { if (p.fol > 0) p.fol = Math.max(0, p.fol - dt); else if (p.fol < 0) p.fol += dt; return; }
  if ((p.fol || 0) < 0) { p.fol += dt; return; }
  const d = Math.hypot(dx, dy), behind = Math.abs(angDiff(Math.atan2(dy, dx), p.a)) > 2.2, same = Math.abs(angDiff(player.a, p.a)) < .9, mv = Math.hypot(player.vx, player.vy) > 8;
  if (d < 46 && d > 6 && behind && same && mv) p.fol = (p.fol || 0) + dt; else p.fol = Math.max(0, (p.fol || 0) - dt * .4);
  if (p.fol > 7 + p.brave * 4) { p.fol = -40; lookAt(p, 0, 0, 0, 3, 'player'); say(p, getLine('followed'), true);
    if (p.pers === 'nervous') fleeFrom(p, player.x, player.y, rnd(3, 5)); else if (p.pers === 'tough') { freeSlot(p); confront(p); } else { freeSlot(p); watch(p, player.x, player.y, rnd(2.5, 4), 'player'); } }
}

function confront(p) { leaveGroup(p); p.mode = 'confront'; p.timer = rnd(5, 8); say(p, getLine('tough'), true); }
// walk away briskly, along the pavement if there is one, glancing back
function edge(p, x, y, t) {
  p.hurryT = t; p.ex = x; p.ey = y;
  if (p.mode === 'walk' && p.b) { const ra = p.a - (p.dir < 0 ? Math.PI : 0), away = Math.atan2(p.y - y, p.x - x), nd = Math.cos(ra - away) >= 0 ? 1 : -1; if (nd !== p.dir) { p.dir = nd; p.lane = laneFor(nd, p.b); } return; }
  p.away = { x, y }; p.mode = 'return';
}
function flee(p, x, y, t, gen) {
  freeSlot(p); const dx = p.x - x, dy = p.y - y; p.mode = 'run'; p.timer = t; p.fa = Math.atan2(dy, dx); p.fv = rnd(100, 140) * (p.pers === 'nervous' ? 1.12 : 1); p.rgen = gen || 0; p.pT = .3;
  const s = Math.max(Math.hypot(p.vx, p.vy), 25); p.vx = Math.cos(p.fa) * s; p.vy = Math.sin(p.fa) * s; p.a = p.fa; if (!p.rp) p.rp = { x, y };
}
export function fleeFrom(p, x, y, t) { p.rp = { x, y }; p.after = null; flee(p, x, y, t, 1); }
function after(p) {
  const a = p.after, r = p.rp; p.after = null; p.lvl = 0;
  if (a === 'film' && r) film(p, Math.atan2(r.y - p.y, r.x - p.x), rnd(3, 5));
  else if (a === 'watch' && r) watch(p, r.x, r.y, rnd(2, 4));
  else if (a === 'edge' && r) edge(p, r.x, r.y, rnd(2, 3.5));
  else if (a === 'flee' && r) flee(p, r.x, r.y, rnd(2.5, 4), 1);
  else if (a === 'confront' && onFootNear(p, 120)) confront(p);
  else if (a === 'call' && G.wanted === 0) { freeSlot(p); call(p, Math.atan2(player.y - p.y, player.x - p.x)); }
  else if (p.slot && p.mode === 'cower') p.mode = p.slot.kind;
  else p.mode = p.lead ? 'tag' : 'return';
}
export function spawnArguer(c) {
  const fx = Math.cos(c.a), fy = Math.sin(c.a); const p = makePed(c.x + fy * (c.w / 2 + 9), c.y - fx * (c.w / 2 + 9), { mode: 'argue', timer: 5.5, car: c, role: 'Driver' });
  G.peds.push(p); setTimeout(() => say(p, getLine('argue')), 300);
}

/* ---------- the player up close: staring, bumping ---------- */
function stareCheck(p, dt) {
  const dx = p.x - player.x, dy = p.y - player.y;
  if (Math.abs(dx) > 50 || Math.abs(dy) > 50 || p.cop || p.mode === 'down' || p.mode === 'ko' || p.mode === 'fight' || p.mode === 'handsup' || p.mode === 'run' || p.lvl >= 2) { if (p.stare > 0) p.stare = Math.max(0, p.stare - dt); return; }
  const d = Math.hypot(dx, dy), to = Math.atan2(dy, dx), still = Math.hypot(player.vx, player.vy) < 30;
  const facing = Math.abs(angDiff(to, player.a)) < .5 || (still && Math.abs(angDiff(to, camS.yaw)) < .3);
  if (still && d < 45 && (facing || d < 13)) p.stare += dt * (d < 13 ? 1.5 : 1); else p.stare = Math.max(0, p.stare - dt * .6);
  if (p.stare > .9 && !(p.lk && p.lk.ref === 'player' && G.T < p.lk.T)) lookAt(p, 0, 0, 0, 1.2, 'player');
  if (p.stare > 3 + p.brave * 1.4 - p.curious * .8 + (p.mode === 'sit' ? 2 : 0) && p.staredCd <= 0) { p.staredCd = rnd(20, 35); p.stare = 0; stared(p); }
}
function stared(p) {
  const q = player, ang = Math.atan2(q.y - p.y, q.x - p.x), mobile = free(p) && p.mode !== 'chat';
  lookAt(p, 0, 0, 0, 3, 'player');
  if (p.mode === 'chat' && p.partner && !p.partner.gone) {   // eavesdropping: they take the conversation elsewhere
    const o = p.partner; say(p, getLine('eaves'), true); o.staredCd = 40; lookAt(o, 0, 0, 0, 2.5, 'player');
    p.partner = o.partner = null; p.away = { x: q.x, y: q.y }; p.mode = 'return'; p.grp = [p, o]; p.gtT = rnd(3, 5);
    o.mode = 'tag'; o.lead = p; o.ogap = 5; o.gi = 1; o.gapR = 5; o.ldir = 0; return;
  }
  if (p.pers === 'nervous') { say(p, getLine('nervous'), true); if (mobile) { freeSlot(p); edge(p, q.x, q.y, rnd(3, 5)); } }
  else if (p.pers === 'tough') { if (mobile) { freeSlot(p); confront(p); } else say(p, getLine('tough'), true); }
  else if (p.pers === 'nosy') { say(p, getLine('fan'), true); if (mobile) { freeSlot(p); watch(p, q.x, q.y, rnd(3, 5), 'player'); } }
  else if (p.pers === 'showoff') { say(p, getLine('fan'), true); if (mobile) { freeSlot(p); film(p, ang, rnd(3, 5), 'player'); } }
  else { say(p, getLine('notice'), true); lookAt(p, p.x - Math.cos(ang) * 40, p.y - Math.sin(ang) * 40, 20, 2.5); if (p.mode === 'walk') p.hurryT = 4; }
  if (p.lead && p.mode !== 'tag') leaveGroup(p);
}
function afterBump(p) {
  const pc = p.pers, hard = p.hardBump; p.hardBump = false; p.annoy++; lookAt(p, 0, 0, 0, rnd(1.5, 3), 'player');
  if (pc === 'tough' && (p.annoy >= 2 || hard) && onFootNear(p, 60)) { confront(p); return; }
  say(p, getLine(pc === 'nervous' ? 'sorry' : pc === 'tough' ? 'tough' : 'bump'), true);
  if (pc === 'nervous') p.hurryT = 3;
  p.mode = p.lead ? 'tag' : 'return';
}
/* ---------- getting hurt, knocked out, fighting back ---------- */
export function hurtPed(p, d, kind, sx, sy) {
  if (p.gone || p.mode === 'ko') return false;
  if (p.mode === 'story') { p.hitAt = G.T; if (G.T - (p.ouch || -9) > 4) { p.ouch = G.T; say(p, pick(['Hey! We are on the same side!', 'Ow. Really?', 'Keep your hands to yourself.']), true); } return false; }   // people the story needs can not be hurt
  const grp = p.grp || (p.lead && p.lead.grp) || null;
  p.hp -= d; freeSlot(p); leaveGroup(p); p.partner = null; p.rx = null; const ang = Math.atan2(p.y - sy, p.x - sx);
  if (!p.cop && grp) allies(p, grp);
  if (p.cop && G.state === 'play') raiseWanted(Math.max(Math.min(5, G.wanted + 1), p.hp <= 0 ? 3 : 2), p.hp <= 0 ? 'Officer down!' : 'You attacked an officer!');
  if (p.thief) caught(p); else witness(p.x, p.y, kind === 'bullet' ? 'gunshot' : 'assault', p);
  if (p.hp <= 0) { ko(p, ang, Math.cos(ang) * (kind === 'bullet' ? 40 : 90), Math.sin(ang) * (kind === 'bullet' ? 40 : 90)); p.koT = kind === 'bullet' || kind === 'blade' ? 0 : rnd(14, 26); p.aiming = false; p.cov = null; p.inCov = false;
    p.loot = p.swat ? { smg: 30 } : p.cop ? { pistol: (12 + Math.random() * 12) | 0 } : p.gun ? { pistol: 12, cash: (rnd(10, 60)) | 0 } : Math.random() < .55 ? { cash: (rnd(4, 48)) | 0, snack: Math.random() < .15 } : null; return true; }
  say(p, getLine('hurt')); p.hitBy = kind; p.annoy += 2; p.lvl = 3; p.lvlT = 6; p.rp = { x: sx, y: sy };
  if (kind === 'heavy' || (kind === 'bullet' && Math.random() < .35)) { knock(p, Math.cos(ang) * 120, Math.sin(ang) * 120); p.hitBy = kind; }
  else { p.mode = 'stumble'; p.timer = .35; const f = kind === 'bullet' ? 35 : 80; p.vx = Math.cos(ang) * f; p.vy = Math.sin(ang) * f; }
  return false;
}
function ko(p, ang, vx, vy) { freeSlot(p); leaveGroup(p); p.mode = 'ko'; p.a = p.ha = ang; p.vx = vx; p.vy = vy; p.hp = 0; p.say = ''; p.sayT = 0; p.aiming = false; }
// after being hit: police arrest you, the brave hit back, everyone else runs
function afterHit(p) {
  if (p.foe) { p.mode = 'fight'; p.hitBy = null; p.punchT = .5; return; }
  const kind = p.hitBy; p.hitBy = null; const q = ppos();
  if (p.cop) { p.mode = G.wanted > 0 ? 'cop' : 'return'; return; }
  if (p.gun && (p.pers === 'tough' || p.brave > .6) && p.hp > 25 && G.state === 'play') { draw(p, 0, true); return; }
  const armed = G.gunOut && G.state === 'play';
  if (!armed && player.mode === 'foot' && (p.pers === 'tough' || (p.brave > .7 && Math.random() < .5)) && p.hp > 25) { p.mode = 'fight'; p.timer = rnd(10, 16); p.punchT = .6; say(p, getLine('fight'), true); return; }
  fleeFrom(p, q.x, q.y, rnd(3.5, 6)); if (Math.random() < .5) say(p, getLine(kind === 'bullet' ? 'scared' : 'angry'));
}
function fightStep(p, dt) {
  if (p.foe) { foeStep(p, dt); return; }
  p.timer -= dt; p.swingT = (p.swingT || 0) - dt; const dx = player.x - p.x, dy = player.y - p.y, d = Math.hypot(dx, dy);
  if (!(G.state === 'play' && player.mode === 'foot') || d > 220 || p.timer <= 0) { p.mode = 'return'; p.lvl = 0; return; }
  if (G.gunOut && p.brave < .95) { fleeFrom(p, player.x, player.y, rnd(3, 5)); say(p, getLine('scared'), true); return; }   // fists against a gun: no thanks
  p.a = Math.atan2(dy, dx); if (!p.lk || G.T > p.lk.T) lookAt(p, 0, 0, 0, 1, 'player');
  if (d > 9) { const s = Math.min(70, p.spd * 2.6); p.x += dx / d * s * dt; p.y += dy / d * s * dt; p.ph += dt * s * .21; p.punchT = Math.max(p.punchT, .25); }
  else { p.punchT -= dt; if (p.punchT <= 0) { p.punchT = rnd(.75, 1.25); p.swingT = .35; setTimeout(() => { if (p.mode === 'fight' && dist(p.x, p.y, player.x, player.y) < 12) { hitPlayer(rnd(5, 9), p); sfx('punch'); } }, 140); if (Math.random() < .25) witness(p.x, p.y, 'assault', p); } }
  if (Math.random() < dt * .3) say(p, getLine('fight'));
}
// an enemy from a story mission: comes for you until one of you is down, also when you sit in a car
function foeStep(p, dt) {
  const q = ppos(), car = player.mode === 'car', dx = q.x - p.x, dy = q.y - p.y, d = Math.hypot(dx, dy), reach = car ? 22 : 9; p.swingT = (p.swingT || 0) - dt; p.a = Math.atan2(dy, dx);
  if (G.state !== 'play') return; if (!p.lk || G.T > p.lk.T) lookAt(p, 0, 0, 0, 1, 'player');
  if (d > reach) { const s = p.foeV || 92; p.x += dx / d * s * dt; p.y += dy / d * s * dt; p.ph += dt * s * .21; const r = pushOut(p.x, p.y, 6); if (r) { p.x += r[0] + Math.cos(p.a + 1.4) * s * dt * p.side; p.y += r[1] + Math.sin(p.a + 1.4) * s * dt * p.side; p.sideT = (p.sideT || 0) + dt; if (p.sideT > 2.5) { p.sideT = 0; p.side *= -1; } }
    for (const o of G.peds) if (o !== p && o.foe && o.mode === 'fight') { const ax = p.x - o.x, ay = p.y - o.y, ad = Math.hypot(ax, ay); if (ad < 9 && ad > .01) { p.x += ax / ad * (9 - ad) * .5; p.y += ay / ad * (9 - ad) * .5; } } p.punchT = Math.max(p.punchT || 0, .25); }
  else { p.punchT = (p.punchT || 0) - dt; if (p.punchT <= 0) { p.punchT = rnd(.9, 1.5); p.swingT = .35; setTimeout(() => { if (p.mode === 'fight' && dist(p.x, p.y, ppos().x, ppos().y) < reach + 4) { hitPlayer(p.foeD || rnd(4, 7), p); sfx('punch'); } }, 140); } }
  if (Math.random() < dt * .15) say(p, p.foeSay ? pick(p.foeSay) : getLine('fight'));
}
// someone points a gun at you
export function aimedAt(p) {
  if (p.mode === 'story' || p.foe) return;
  if (p.cam || p.heli) return;
  if (p.mode === 'shoot') { p.warn = 0; p.provoked = true; return; }
  if (p.mode === 'holdup') return;
  if (p.mode === 'vendor' && p.slot && !p.gone) { startHoldup(p); return; }
  if (p.gun && p.pers === 'tough' && !p.gone && p.mode !== 'ko' && p.mode !== 'down' && Math.random() < .7) { draw(p, 0, true); say(p, pick(['You pulling on me?!', 'Bad idea!', 'Two can play that game!']), true); return; }
  if (p.gone || p.cop || p.mode === 'ko' || p.mode === 'down' || p.mode === 'run' || p.mode === 'stumble') return;
  if (p.mode === 'handsup') { p.timer = Math.max(p.timer, 1.4); return; }
  freeSlot(p); leaveGroup(p); p.partner = null; lookAt(p, 0, 0, 0, 2, 'player'); const q = ppos();
  if (p.pers === 'tough' && p.mode !== 'fight' && Math.random() < .35) { watch(p, q.x, q.y, rnd(2.5, 4), 'player'); say(p, pick(["You won't shoot.", 'Go on then.', 'I see your hands shaking.']), true); return; }
  if (p.mode !== 'fight' && (p.pers === 'nervous' || p.pers === 'calm') && Math.random() < .7 && dist(p.x, p.y, q.x, q.y) < 110) { p.mode = 'handsup'; p.timer = rnd(2.5, 4); say(p, getLine('handsup'), true); }
  else { fleeFrom(p, q.x, q.y, rnd(3, 5)); say(p, getLine('scared')); }
}

function playerContact() {
  forNear(player.x, player.y, 10, p => {
    if (p.gone || p.mode === 'down' || p.mode === 'ko' || p.mode === 'sit' || p.mode === 'sunbathe') return;
    const dx = p.x - player.x, dy = p.y - player.y, d = Math.hypot(dx, dy), R = 7; if (d >= R || d < 1e-3) return;
    const nx = dx / d, ny = dy / d, into = player.vx * nx + player.vy * ny, ov = R - d;
    const solid = !!p.slot || p.cop || STATIC.has(p.mode) || ['story', 'waitcross', 'confront', 'watch', 'film', 'call', 'cower', 'pause', 'browse'].includes(p.mode);
    if (into > 45 && p.bumpCd <= 0 && !p.cop) {
      p.bumpCd = 1.2;
      if (into > 120 && !solid && Math.random() < .5) { knock(p, nx * into * .55, ny * into * .55); witness(p.x, p.y, 'shout', p); return; }
      if (!solid) { p.mode = 'stumble'; p.timer = .45; p.vx = nx * (25 + into * .4); p.vy = ny * (25 + into * .4); p.hardBump = into > 100; }
      else { lookAt(p, 0, 0, 0, 2, 'player'); say(p, getLine(p.pers === 'nervous' ? 'sorry' : 'bump'), true); p.annoy++; if (p.pers === 'tough' && p.annoy >= 2 && free(p)) { freeSlot(p); confront(p); } }
    }
    if (solid) { player.x -= nx * ov; player.y -= ny * ov; }
    else if (p.mode === 'walk') { const ra = p.a - (p.dir < 0 ? Math.PI : 0); p.off += (nx * -Math.sin(ra) + ny * Math.cos(ra)) * ov * .7; p.offT = p.off; p.t += (nx * Math.cos(ra) + ny * Math.sin(ra)) * ov * .7; player.x -= nx * ov * .3; player.y -= ny * ov * .3; }
    else { p.x += nx * ov * .7; p.y += ny * ov * .7; player.x -= nx * ov * .3; player.y -= ny * ov * .3; }
  });
}

/* ---------- activities ---------- */
// two seats per bench, facing away from the backrest (which is on the +a side), a little back from the seat's middle
const benchSlots = benches.flatMap(b => [-1, 1].map(k => ({ x: b.x + Math.sin(b.a) * 3.6 * k + Math.cos(b.a) * .6, y: b.y - Math.cos(b.a) * 3.6 * k + Math.sin(b.a) * .6, a: b.a + Math.PI, occ: null, kind: 'sit', bench: b })));
// bench seats for the heroes: the nearest seat, whether it is free, and the other seat on the same bench
// (benches up on the station platforms are for the crowd only: you cannot get up there)
export function seatNear(x, y, R) { let best = null, bd = R; for (const s of benchSlots) { if (Math.abs(s.x - x) > R || Math.abs(s.y - y) > R) continue; if (s.hero === undefined) s.hero = !onEmbankment(s.x, s.y); if (!s.hero) continue; const d = Math.hypot(s.x - x, s.y - y); if (d < bd) { bd = d; best = s; } } return best; }
export const seatFree = s => !!s && (!s.occ || s.occ.gone);
export const seatPair = s => benchSlots[benchSlots.indexOf(s) ^ 1];
// leaning by shop fronts, waiting at bus shelters, street performers with a little crowd, a party outside the club
const leanSlots = [], busSlots = [], buskSlots = [], audSlots = [], partySlots = [];
awnings.forEach((sh, i) => { if (i % 2) return; const o = (i % 4 ? 1 : -1) * sh.w * .3; leanSlots.push({ x: sh.x + sh.nx * 3.4 - sh.ny * o, y: sh.y + sh.ny * 3.4 + sh.nx * o, a: Math.atan2(sh.ny, sh.nx), occ: null, kind: 'lean' }); });
for (const [x, y, a] of SHELTERS) { const tx = -Math.sin(a), ty = Math.cos(a); for (const k of [-8, 8]) busSlots.push({ x: x + Math.cos(a) * 9 + tx * k, y: y + Math.sin(a) * 9 + ty * k, a, occ: null, kind: 'busstop' }); }
// buskers on the Westenhellweg and by the Reinoldikirche
for (const [mx, my] of [[74, 99], [281, -52]]) { const q = MET(mx, my), w = nearestWalk(q.x, q.y, 400, e => e.kind === 1 || e.kind === 0); if (!w) continue; const r = linePt(w.e, w.s, 0, []), ba = r[2] + Math.PI / 2;
  const bs = { x: r[0], y: r[1], a: ba, occ: null, kind: 'busk' }; buskSlots.push(bs);
  for (let k = -2; k <= 2; k++) { const th = ba + k * .45; audSlots.push({ x: r[0] + Math.cos(th) * 17, y: r[1] + Math.sin(th) * 17, a: th + Math.PI, occ: null, kind: 'audience', busk: bs }); } }
if (clubQueue.length) { const q0 = clubQueue[clubQueue.length - 1], q1 = clubQueue[0], ux = (q0.x - q1.x) / (Math.hypot(q0.x - q1.x, q0.y - q1.y) || 1), uy = (q0.y - q1.y) / (Math.hypot(q0.x - q1.x, q0.y - q1.y) || 1);
  for (let k = 0; k < 5; k++) { const th = k / 5 * TAU, cx = q0.x + ux * 30, cy = q0.y + uy * 30; partySlots.push({ x: cx + Math.cos(th) * 7, y: cy + Math.sin(th) * 5, a: th + Math.PI, occ: null, kind: 'party' }); } }
const SHELTER_SPOTS = [...leanSlots, ...busSlots];
const towelSlots = [];
const cartSlots = carts.map(c => ({ x: c.x - Math.cos(c.a) * 14, y: c.y - Math.sin(c.a) * 14, a: c.a, occ: null, kind: 'vendor', cart: c }));
const kioskSlots = awnings.filter(a => a.kind === 'kiosk' || a.kind === 'convenience').map(a => ({ x: a.x + a.nx * 1.25 * K, y: a.y + a.ny * 1.25 * K, a: Math.atan2(a.ny, a.nx), occ: null, kind: 'vendor', kiosk: a })).filter(s => !buildingAt(s.x, s.y));
const custSlots = carts.map(c => ({ x: c.x + Math.cos(c.a) * 17, y: c.y + Math.sin(c.a) * 17 + 3, a: c.a + Math.PI, occ: null, kind: 'customer' }));
const photoSlots = photoSpots.map(s => ({ ...s, occ: null, kind: 'photo' }));
const clubSlots = clubQueue.map(s => ({ ...s, occ: null, kind: 'club' }));
const marketSlots = STALLS.map(s => ({ x: s.x, y: s.y, a: s.a, occ: null, kind: s.sell ? 'vendor' : 'queue', market: true }));   // the Christmas market on the Hansaplatz
const allSlots = [...benchSlots, ...towelSlots, ...cartSlots, ...kioskSlots, ...custSlots, ...photoSlots, ...clubSlots, ...marketSlots, ...leanSlots, ...busSlots, ...buskSlots, ...audSlots, ...partySlots];
const CLAIM = new Set(['sit', 'lean', 'busstop', 'audience']);   // spots people walk up to by themselves
const STAY = { sit: [25, 70], lean: [15, 45], busstop: [20, 50], audience: [15, 35], customer: [6, 14] };
function slotWanted(s) {
  const h = G.hour, rain = G.rain > .3, day = h > 8 && h < 19, cold = G.winter ? .45 : 1;   // in winter fewer people linger outside
  if (s.market) return xmasOn() && h > 10 && h < 21.8 ? (s.kind === 'vendor' ? 1 : h > 15 ? .95 : .7) : 0;
  switch (s.kind) {
    case 'sit': return rain ? 0 : (day ? .55 : h > 19 && h < 23 ? .3 : .06) * cold;
    case 'sunbathe': return !rain && !G.winter && h > 9 && h < 18 ? .7 : 0;
    case 'vendor': return s.kiosk ? (h > 6.5 || h < 1.5 ? .95 : 0) : !rain && h > 9.5 && h < 22.5 ? 1 : 0;
    case 'customer': return !rain && h > 10 && h < 22 ? .45 : 0;
    case 'photo': return rain ? 0 : h > 16.5 && h < 20.5 ? .9 : day ? .25 : .05;
    case 'club': return h > 21 || h < 4 ? .95 : 0;
    case 'lean': return rain ? 0 : day ? .3 : h > 19 && h < 24 ? .35 : .08;
    case 'busstop': return h > 6 && h < 23.5 ? (rain ? .7 : .45) : .05;
    case 'busk': return !rain && h > 10 && h < 22 ? .9 * (G.winter ? .6 : 1) : 0;
    case 'audience': return s.busk.occ && !s.busk.occ.gone && s.busk.occ.mode === 'busk' ? .6 : 0;
    case 'party': return !rain && !G.winter && (h > 22 || h < 3) ? .9 : 0;
  }
  return 0;
}
const POSE_OF = { holdup: 'handsup', post: 'idle', sit: 'sit', sunbathe: 'lie', vendor: 'vendor', customer: 'idle', queue: 'idle', photo: 'film', club: 'dance', busstop: 'wait', audience: 'idle', busk: 'dance', party: 'dance', shelter: 'wait', goto: 'walk', rise: 'idle', question: 'idle', thief: 'run', chase: 'run', copchase: 'run' };
function fillSlot(s, force) {
  const p = makePed(s.x, s.y, { mode: s.kind, a: s.a, slot: s });
  if (s.kind === 'sunbathe') { p.shirt = pick(['#ff6f91', '#4cc9ff', '#ffd23f', '#ffffff']); p.pants = p.shirt; p.shorts = true; p.sleeves = false; p.beach = true; }
  if (s.kind === 'vendor') { p.shirt = s.kiosk || s.market ? pick(['#2b4f8c', '#c0392b', '#1f6b5a', '#3a3f45']) : '#ffffff'; p.role = s.kiosk ? 'Clerk' : 'Vendor'; p.gun = false; }
  if (s.kind === 'club') { p.shirt = pick(['#111111', '#ff4dc4', '#7c3fd1', '#e8e2d0', '#c0392b']); p.role = 'Clubber'; }
  if (s.kind === 'photo') p.role = 'Tourist';
  if (STAY[s.kind]) p.timer = rnd(...STAY[s.kind]); if (s.kind === 'lean') { p.leanFold = Math.random() < .5; if (!p.leanFold) p.txt = 999; }
  if (s.kind === 'busk') p.role = 'Street performer'; if (s.kind === 'party') { p.role = 'Clubber'; p.shirt = pick(['#111111', '#ff4dc4', '#7c3fd1', '#e8e2d0']); }
  s.occ = p; G.peds.push(p); return p;
}
// pairs chatting, people on phones, joggers and dog walkers keep the sidewalks busy
function spawnChat(f, force) {
  const w = nearestWalk(f.x + rnd(-500, 500), f.y + rnd(-500, 500), 300, e => e.main && (e.kind === 0 || e.kind === 1) && e.len > 30); if (!w) return; const b = w.e, t = w.s, r = walkPos(b, t, rnd(-.5, .5) * b.hw);
  if (!force && seenByCam(r[0], r[1])) return; if (dist(r[0], r[1], f.x, f.y) < (force ? 60 : 380)) return;
  const nx = -Math.sin(r[2]) * 5, ny = Math.cos(r[2]) * 5, a = makePed(r[0] - nx * .5 + Math.cos(r[2]) * 5, r[1] - ny * .5 + Math.sin(r[2]) * 5, { mode: 'chat', timer: rnd(12, 30), b, t, role: 'Local' }), c = makePed(r[0] - Math.cos(r[2]) * 5, r[1] - Math.sin(r[2]) * 5, { mode: 'chat', timer: a.timer + rnd(-2, 2), b, t, role: 'Local' });
  a.a = a.ha = Math.atan2(c.y - a.y, c.x - a.x); c.a = c.ha = a.a + Math.PI; a.partner = c; c.partner = a; G.peds.push(a, c);
}
// joggers keep to the park paths and the quieter pavements
function spawnJogger(f, force) {
  for (let k = 0; k < 8; k++) { const an = Math.random() * TAU, R = rnd(force ? 80 : 400, 900), w = nearestWalk(f.x + Math.cos(an) * R, f.y + Math.sin(an) * R, 400, e => e.main && (e.kind === 4 || e.kind === 0) && e.len > 20); if (!w) continue;
    const r = walkPos(w.e, w.s, 0), d = dist(r[0], r[1], f.x, f.y); if (d < (force ? 80 : 400) || d > 900 || (!force && seenByCam(r[0], r[1]))) continue;
    G.peds.push(makePed(r[0], r[1], { mode: 'jog', b: w.e, t: w.s, dir: Math.random() < .5 ? 1 : -1, spd: rnd(70, 95), shirt: pick(['#ff5f57', '#56ccf2', '#ffd23f', '#ffffff', '#ff7eb6']), pants: '#1d1d22', shorts: true, sleeves: false, role: 'Jogger' })); return; }
}

/* ---------- spawning ---------- */
const dens = h => h < 5 ? .25 : h < 7 ? .5 : h < 21 ? 1 : h < 23.5 ? .65 : .35;
const WALKING = new Set(['walk', 'cross', 'waitcross', 'wander', 'tag', 'browse', 'pause', 'goto']);
export function pedSpawnTick(f, force) {
  if (INN.z) return;
  const near = G.peds.filter(p => dist(p.x, p.y, f.x, f.y) < 1000);
  const walkers = near.filter(p => WALKING.has(p.mode)).length;
  const want = Math.round(40 * dens(G.hour) * (1 - .45 * G.rain));
  for (let k = 0; k < (force ? 40 : 3) && walkers + k < want; k++) spawnWalker(f, force);
  for (const s of allSlots) { if (s.occ && !s.occ.gone) continue; s.occ = null; const d = dist(s.x, s.y, f.x, f.y); if (d > (CLAIM.has(s.kind) ? 560 : 750) || d < (force ? 0 : 300)) continue; if (!force && seenByCam(s.x, s.y)) continue; if (Math.random() < slotWanted(s) * (force ? 1 : .25)) fillSlot(s, force); }
  if (!G.rain || G.rain < .3) { const chats = near.filter(p => p.mode === 'chat').length; if (chats < (force ? 6 : 4) * dens(G.hour) && Math.random() < (force ? 1 : .2)) spawnChat(f, force); }
  const jogs = near.filter(p => p.mode === 'jog').length, h = G.hour, jogTime = (h > 6 && h < 10) || (h > 16.5 && h < 21);
  if (jogTime && G.rain < .3 && jogs < 3 && Math.random() < (force ? 1 : .15)) spawnJogger(f, force);
  // leave when the weather turns or the time is wrong
  for (const p of G.peds) { if (!p.slot) continue; if (slotWanted(p.slot) === 0 && Math.random() < .02) { const q = p; freeSlot(q); q.mode = 'return'; if (G.rain > .3) q.umbOn = true; } }
  G.peds = G.peds.filter(p => { if (p.gone) return false; const d = dist(p.x, p.y, f.x, f.y); if (p.cop && G.wanted > 0 && d < 1300) return true; if (p.mode === 'argue' || p.mode === 'story' || (p.foe && p.mode !== 'ko')) return true; const keep = d < 1150 || seenByCam(p.x, p.y); if (!keep) { freeSlot(p); p.gone = true; } return keep; });
  if (G.peds.length > MAXP) {   // over the cap: the people farthest away leave first, never police on a chase
    const far = G.peds.filter(p => !(p.cop && G.wanted > 0) && p.mode !== 'story' && !p.foe).sort((a, b) => dist(b.x, b.y, f.x, f.y) - dist(a.x, a.y, f.x, f.y)).slice(0, G.peds.length - MAXP);
    for (const q of far) { freeSlot(q); leaveGroup(q); q.gone = true; } G.peds = G.peds.filter(p => !p.gone); }
}
function spawnWalker(f, force) {
  for (let k = 0; k < 5; k++) {
    const an = Math.random() * TAU, Rr = rnd(force ? 120 : 450, 950), w = nearestWalk(f.x + Math.cos(an) * Rr, f.y + Math.sin(an) * Rr, 260, e => e.main && (e.kind === 0 || e.kind === 1 || e.kind === 5) && e.len > 12); if (!w) continue;
    const b = w.e, t = clamp(w.s, 1, b.len - 1), r = walkPos(b, t, 0), d = dist(r[0], r[1], f.x, f.y); if (d < (force ? 100 : 420) || d > 1100 || (!force && seenByCam(r[0], r[1]))) continue;
    if (r[0] < PLAY.x0 || r[0] > PLAY.x1 || r[1] < PLAY.y0 || r[1] > PLAY.y1) continue;
    const dir = Math.random() < .5 ? 1 : -1, p = makePed(r[0], r[1], { b, t, dir }); p.lane = p.off = p.offT = laneFor(dir, b);
    const q = walkPos(b, t, p.off); p.x = q[0]; p.y = q[1]; p.a = p.ha = q[2] + (dir < 0 ? Math.PI : 0);
    if (Math.random() < .12 && G.rain < .3) p.dog = { x: p.x, y: p.y, a: 0, ph: 0, col: pick(['#c8a26b', '#2b2420', '#f2efe8', '#8a5a3a', '#d9c3a0']), lead: p, sc: rnd(.8, 1.2) };
    if (p.dog) G.dogs.push(p.dog); G.peds.push(p);
    // friends and couples, more of them in the evening
    const night = G.hour > 19 || G.hour < 3, g = Math.random(); if (!p.dog && G.rain < .3 && G.peds.length < MAXP - 3) { if (g < (night ? .3 : .2)) makeGroup(p, 1); else if (g < (night ? .38 : .25)) makeGroup(p, 2); }
    return;
  }
}

/* ---------- walking the pavement ---------- */
function steer(p, dt) {
  let offT = p.offT, sf = 1, best = 1e9;
  const fx = Math.cos(p.a), fy = Math.sin(p.a), ra = p.a - (p.dir < 0 ? Math.PI : 0), nx = -Math.sin(ra), ny = Math.cos(ra), my = p.spd;
  let gmin = 0, gmax = 0; if (p.grp) for (const q of p.grp) if (q.lead === p && q.mode === 'tag') { gmin = Math.min(gmin, q.ogap); gmax = Math.max(gmax, q.ogap); }
  const lo = -p.b.hw, hi = p.b.hw;
  const sees = p.txt > 0 ? 10 : 34;   // people on their phones notice late
  const test = (ox, oy, ovx, ovy, rad) => {
    const dx = ox - p.x, dy = oy - p.y, ah = dx * fx + dy * fy; if (ah < -1 || ah > sees || ah >= best) return;
    const lat = dx * nx + dy * ny; if (Math.abs(lat) > 30) return; const oo = p.off + lat; if (oo < p.offT + gmin - rad || oo > p.offT + gmax + rad) return;
    const va = ovx * fx + ovy * fy; if (va > my * .85) return;   // going my way at my pace
    best = ah; const same = va > 4, m = rad + 1.2, s1 = same ? -p.dir : p.dir;   // overtake on the left, meet people on the right
    // the whole group passes on one side if there is room; otherwise friends fall in behind
    const side = (s, a, b) => s > 0 ? oo + m - a : oo - m - b, fits = (t, a, b) => t + a >= lo && t + b <= hi;
    let ok = false;
    for (const [s, a, b] of [[s1, gmin, gmax], [-s1, gmin, gmax], [s1, 0, 0], [-s1, 0, 0]]) { const t = side(s, a, b); if (fits(t, a, b)) { offT = t; ok = true; break; } }
    if (!ok) sf = Math.min(sf, same ? clamp(va / my, 0, 1) : clamp((ah - 5) / 10, 0, 1));
  };
  forNear(p.x, p.y, 26, q => { if (q === p || q.gone || q.mode === 'down' || q.lead === p || (p.grp && q.lead === p)) return; test(q.x, q.y, q.mvx, q.mvy, 5.2); });
  if (G.state === 'play' && player.mode === 'foot') test(player.x, player.y, player.vx, player.vy, 8.5);
  if (best === 1e9) offT = p.offT + clamp(p.lane - p.offT, -1.5 * dt, 1.5 * dt);
  p.offT = clamp(offT, lo, hi); p.sfT = sf;
}
// move along the path; at the end of it pick the next one, waiting at red lights and for cars at zebra crossings
function walkStep(p, dt, fast) {
  if (!p.b) { p.mode = 'return'; return; }
  const crossing = p.b.kind === 2;
  if (!crossing) steer(p, dt); else { p.sfT = 1; p.offT = clamp(p.lane, -p.b.hw, p.b.hw); }
  p.off += clamp(p.offT - p.off, -11 * dt, 11 * dt); p.sf += (p.sfT - p.sf) * Math.min(1, dt * 4);
  let v = p.spd * fast * p.sf * (p.txt > 0 ? .85 : 1) * (p.slowT > 0 ? .55 : 1) * (p.hurryT > 0 ? 1.45 : 1) * (1 + Math.sin(G.T * .37 + p.ph0) * .05);
  if (crossing) { v *= 1.12 * (p.jay ? 1.3 : 1); if (carComing(p)) v = Math.max(v, 72); }
  p.t += p.dir * v * dt; p.crossed = (p.crossed || 0) - dt;
  if (p.t > p.b.len || p.t < 0) {
    const e = p.b, over = p.dir > 0 ? p.t - e.len : -p.t, node = p.dir > 0 ? e.b : e.a, nx = nextPath(p, node);
    if (!nx) { p.t = clamp(p.t, 0, e.len); p.dir *= -1; p.lane = laneFor(p.dir, e); }
    else if (nx.e.kind === 2 && !crossing) { p.t = clamp(p.t, 0, e.len);
      const n = WN[node], far = WN[nx.dir > 0 ? nx.e.b : nx.e.a], ux = far.x - n.x, uy = far.y - n.y, ul = Math.hypot(ux, uy) || 1, j = rnd(-.6, .6) * nx.e.hw;
      p.mode = 'waitcross'; p.cross = { o: nx, sx: n.x - ux / ul * 4 - uy / ul * j, sy: n.y - uy / ul * 4 + ux / ul * j, ox: ux / ul, oy: uy / ul, light: nx.e.ctrl >= 0 }; p.wT = 0; p.jw = rnd(1, 5); return; }
    else { enterPath(p, nx, Math.min(over, nx.e.len)); if (p.mode === 'walk' && Math.random() < .12 && p.hurryT <= 0 && !p.grp) { p.mode = 'pause'; p.timer = rnd(.8, 2.2); } }
  }
  const r = walkPos(p.b, clamp(p.t, 0, p.b.len), p.off), dx = r[0] - p.x, dy = r[1] - p.y, d = Math.hypot(dx, dy);
  if (Math.abs(p.off) > .5 && buildingAt(r[0], r[1])) { p.off *= .85; p.offT *= .5; p.lane *= .5; }   // keep off the walls where the pavement is narrow
  if (d > 2.5) { const s = Math.min(d, v * dt * 1.8 + .6); p.x += dx / d * s; p.y += dy / d * s; } else { p.x = r[0]; p.y = r[1]; }   // ease round corners instead of jumping
  p.a = r[2] + (p.dir < 0 ? Math.PI : 0); p.ph += dt * v * .21;
  if (p.mode !== 'walk') return;
  if (p.hurryT > 0 && p.ex !== undefined && Math.random() < dt * .7) lookAt(p, p.ex, p.ey, 10, rnd(.5, 1));   // glance back
  if (p.grp) groupTalk(p, dt);
  // shop windows
  p.browseCd -= dt;
  if (p.browseCd <= 0 && p.b.shops && p.hurryT <= 0) for (const s of p.b.shops) if (Math.abs(rd(s.t, p.t)) < 4) { p.browseCd = rnd(8, 20); if (Math.random() < .12 + p.curious * .4 - p.hurry * .15) { startBrowse(p, s); return; } break; }
  // a free bench, wall or bus stop nearby: walk over and use it
  p.slotCd = (p.slotCd ?? rnd(1, 4)) - dt;
  if (p.slotCd <= 0 && !p.grp && !p.lead && !p.dog && p.hurryT <= 0) { p.slotCd = rnd(2.5, 5);
    if (G.rain > .35 && !p.umb) { const sh = nearest(SHELTER_SPOTS, p.x, p.y, 170); if (sh && Math.random() < .6) { goTo(p, sh.x + rnd(-3, 3), sh.y + rnd(-3, 3), sh.a, 'shelter', G.rain > .6 ? 2.6 : 1.7); return; } }
    else for (const sl of allSlots) { if (sl.occ || !CLAIM.has(sl.kind) || Math.abs(sl.x - p.x) > 45 || Math.abs(sl.y - p.y) > 45) continue; if (Math.random() < slotWanted(sl) * .35) { sl.occ = p; p.slot = sl; p.txt = 0; goTo(p, sl.x, sl.y, sl.a, sl.kind, 1); return; } break; } }
  if (!p.grp && !p.dog) {
    if (p.txt <= 0 && Math.random() < dt * .012) p.txt = rnd(6, 16);                           // texting while walking
    else if (p.txt <= 0 && Math.random() < dt * .01) { p.mode = 'phone'; p.timer = rnd(5, 11); p.role = 'Passer-by'; }   // stop to take a call
    else if (Math.random() < dt * .006) { p.mode = 'pause'; p.timer = rnd(.7, 1.4); p.after = 'turn'; }   // forgot something
  }
}
function startBrowse(p, s) {
  const al = rnd(-.25, .25) * s.w; p.mode = 'browse'; p.bs = s; p.ph2 = 0; p.txt = 0;
  p.tx = s.x + s.nx * 7 - s.ny * al; p.ty = s.y + s.ny * 7 + s.nx * al; p.lx = s.x - s.ny * al; p.ly = s.y + s.nx * al;
}
function browseStep(p, dt) {
  if (!p.ph2) { const dx = p.tx - p.x, dy = p.ty - p.y, d = Math.hypot(dx, dy), s = p.spd * .85; if (d < 1) { p.ph2 = 1; p.timer = rnd(3.5, 9); return; } const st = Math.min(s * dt, d); p.x += dx / d * st; p.y += dy / d * st; p.a = Math.atan2(dy, dx); p.ph += dt * s * .21; return; }
  p.a = Math.atan2(-p.bs.ny, -p.bs.nx); if (!p.lk || G.T > p.lk.T) lookAt(p, p.lx + rnd(-6, 6), p.ly + rnd(-6, 6), rnd(9, 16), rnd(.8, 2));
  if (p.grp) groupTalk(p, dt);
  p.timer -= dt; if (p.timer <= 0) { p.browseCd = rnd(25, 70); p.mode = 'return'; }
}
function roadClear(p) { const c = p.cross, mx = c.sx + c.ox * 40, my = c.sy + c.oy * 40; for (const o of G.cars) { if (o.gone || o.dead) continue; const dx = mx - o.x, dy = my - o.y, d = Math.hypot(dx, dy); if (d > 260) continue; if (d < 70) return false; const sp = Math.hypot(o.vx, o.vy); if (sp > 15 && (o.vx * dx + o.vy * dy) / (sp * d) > .5) return false; } return true; }
function carComing(p) { for (const o of G.cars) { if (o.gone || o.dead) continue; const dx = p.x - o.x, dy = p.y - o.y, d = Math.hypot(dx, dy); if (d > 110) continue; const sp = Math.hypot(o.vx, o.vy); if (sp > 20 && (o.vx * dx + o.vy * dy) / (sp * d) > .6) return true; } return false; }
function waitStep(p, dt) {
  const c = p.cross, dx = c.sx - p.x, dy = c.sy - p.y, d = Math.hypot(dx, dy);
  if (d > 1) { const s = p.spd, st = Math.min(s * dt, d); p.x += dx / d * st; p.y += dy / d * st; p.a = Math.atan2(dy, dx); p.ph += dt * s * .21; return; }
  p.a = Math.atan2(c.oy, c.ox); p.wT += dt; if (p.grp) groupTalk(p, dt);
  if (p.wT > 2 && p.hurry > .6 && p.txt <= 0 && !p.grp && Math.random() < dt * .2) p.txt = rnd(4, 9);   // impatient: out comes the phone
  const green = c.light ? walkGreen(c.o.e, G.T) : roadClear(p), jay = c.light && (p.hurry > .58 || p.rude > .55) && p.wT > p.jw && roadClear(p);
  if (green || jay || p.wT > 40) { p.jay = !green; p.txt = 0; p.mode = 'walk'; enterPath(p, c.o, 0); }
}
function crossStep(p, dt, fast) { walkStep(p, dt, fast); }
function returnStep(p, dt, fast) {
  if (!p.rt || p.rtT <= 0) { p.rtT = 1.5; const w = nearestWalk(p.x, p.y, 700, e => e.kind !== 2 && e.kind !== 3 && e.len > 3); p.rt = w ? { e: w.e, s: clamp(w.s, .5, w.e.len - .5), o: clamp(w.off, -w.e.hw, w.e.hw) } : null; if (!p.rt) { p.mode = 'pause'; p.timer = 2; return; } }
  p.rtT -= dt; const R = p.rt, r = walkPos(R.e, R.s, R.o), dx = r[0] - p.x, dy = r[1] - p.y, d = Math.hypot(dx, dy);
  if (d < 2) {
    p.mode = 'walk'; p.b = R.e; p.t = R.s; p.off = p.offT = R.o; p.lvl = 0; p.rt = null; p.jay = false;
    if (p.away) { const away = Math.atan2(p.y - p.away.y, p.x - p.away.x); p.dir = Math.cos(r[2] - away) >= 0 ? 1 : -1; p.away = null; } else p.dir = Math.random() < .5 ? 1 : -1;
    p.lane = laneFor(p.dir, p.b); return;
  }
  const s = p.spd * 1.3 * fast * (p.hurryT > 0 ? 1.3 : 1), st = Math.min(s * dt, d); p.x += dx / d * st; p.y += dy / d * st; p.a = Math.atan2(dy, dx); p.ph += dt * s * .21;
  const po = pushOut(p.x, p.y, 4); if (po) { p.x += po[0]; p.y += po[1]; }
}
function fleeStep(p, dt) {
  p.timer -= dt; const cur = Math.hypot(p.vx, p.vy), tgt = p.timer < 1 ? p.spd * 1.6 : p.fv, ns = cur + clamp(tgt - cur, -150 * dt, 320 * dt);
  p.fa += Math.sin(G.T * 1.3 + p.ph0) * .35 * dt; p.vx = Math.cos(p.fa) * ns; p.vy = Math.sin(p.fa) * ns; p.x += p.vx * dt; p.y += p.vy * dt; p.ph += dt * 16;
  const r = pushOut(p.x, p.y, 6);
  if (r) { p.x += r[0]; p.y += r[1]; const w = Math.atan2(r[1], r[0]), a1 = w + Math.PI / 2, a2 = w - Math.PI / 2, rp = p.rp, away = rp ? Math.atan2(p.y - rp.y, p.x - rp.x) : p.fa; p.fa = Math.abs(angDiff(a1, away)) < Math.abs(angDiff(a2, away)) ? a1 : a2; }
  p.a = p.fa;
  // panic spreads by sight: a running, shouting person makes others nervous too
  if (p.rgen < 2) { p.pT -= dt; if (p.pT <= 0) { p.pT = .8; witness(p.x, p.y, 'panic', p, p.rgen + 1); } }
  if (p.timer <= 0) after(p);
}
function confrontStep(p, dt) {
  p.timer -= dt; const dx = player.x - p.x, dy = player.y - p.y, d = Math.hypot(dx, dy);
  if (!(G.state === 'play' && player.mode === 'foot') || d > 170 || p.timer <= 0) { if (d < 70 && Math.random() < .7) say(p, pick(["Yeah, that's what I thought.", 'Whatever.', 'Not worth it.', 'Walk away. Good.']), true); p.mode = 'return'; p.lvl = 0; return; }
  p.a = Math.atan2(dy, dx); if (!p.lk || G.T > p.lk.T) lookAt(p, 0, 0, 0, 1, 'player');
  if (d > 15) { const s = p.spd * 1.25; p.x += dx / d * s * dt; p.y += dy / d * s * dt; p.ph += dt * s * .21; }
  if (Math.random() < dt * .35) say(p, getLine('tough'));
}

/* ---------- where people look ---------- */
const TEXTING = new Set(['walk', 'pause', 'waitcross', 'tag']), IDLE_LOOK = new Set(['customer', 'club', 'pause', 'phone', 'photo', 'watch', 'sit']);
function think(p) {
  if (p.mode === 'story') { p.think = 1; return; }
  p.think = rnd(.25, .45);
  if ((p.lk && G.T < p.lk.T) || p.mode === 'down' || p.mode === 'ko' || p.mode === 'run' || p.mode === 'dodge' || p.mode === 'sunbathe') return;
  if (p.mode === 'chat' && p.partner && !p.partner.gone && Math.random() < .8) return lookAt(p, 0, 0, 0, rnd(1.5, 4), p.partner);
  const q = ppos(), dP = dist(p.x, p.y, q.x, q.y);
  if (G.state === 'play' && p.glanceCd <= 0) {
    const R = player.mode === 'car' ? 16 : 18 + p.curious * 26 + (player.run ? 16 : 0) + (G.dancing ? 50 : 0);
    if (dP < R && (Math.abs(angDiff(Math.atan2(q.y - p.y, q.x - p.x), p.ha)) < 1.75 || dP < 9)) { const dur = rnd(.6, 1.6) * (1 + p.curious); p.glanceCd = dur + rnd(2.5, 7) * (1.3 - p.curious * .6); return lookAt(p, 0, 0, 0, dur, 'player'); }
  }
  if (p.mode === 'waitcross' && p.cross && p.txt <= 0) { const c = p.cross, s = Math.random() < .5 ? 1 : -1; return lookAt(p, p.x + c.ox * 25 - c.oy * s * 90, p.y + c.oy * 25 + c.ox * s * 90, 6, rnd(1, 2.5)); }   // check the traffic
  if (IDLE_LOOK.has(p.mode) && Math.random() < .35) { const a = p.ha + rnd(-1.3, 1.3); return lookAt(p, p.x + Math.cos(a) * 60, p.y + Math.sin(a) * 60, rnd(8, 30), rnd(.6, 1.6)); }
  if ((p.mode === 'walk' || p.mode === 'tag') && p.txt <= 0) {
    if (Math.random() < .15) { let o = null; const c = Math.cos(p.ha), s = Math.sin(p.ha); forNear(p.x, p.y, 18, q2 => { if (!o && q2 !== p && q2.mode !== 'down' && ((q2.x - p.x) * c + (q2.y - p.y) * s) > 4 && (q2.mvx * c + q2.mvy * s) < 0) o = q2; }); if (o) return lookAt(p, 0, 0, 0, rnd(.4, 1), o); }   // a passing glance
    if (Math.random() < .04) { const a = p.ha + (Math.random() < .5 ? -1 : 1) * rnd(.5, 1); return lookAt(p, p.x + Math.cos(a) * 80, p.y + Math.sin(a) * 80, rnd(40, 90), rnd(1, 2)); }   // up at the buildings
  }
}
function gaze(p, dt) {
  let y = 0, pt = 0, w = 0; const L = p.lk && G.T < p.lk.T ? p.lk : null;
  if (L && p.mode !== 'down' && p.mode !== 'ko' && p.mode !== 'sunbathe') {
    const r = L.ref === 'player' ? ppos() : L.ref; let tx, ty, th;
    if (r) { tx = r.x; ty = r.y; th = L.ref === 'player' ? (player.mode === 'car' ? 11 : 22) : r.l ? 8 : (r.mode === 'sit' ? 15 : 22) * (r.sc || 1); } else { tx = L.x; ty = L.y; th = L.h; }
    const dx = tx - p.x, dy = ty - p.y, h = Math.hypot(dx, dy), a = angDiff(Math.atan2(dy, dx), p.ha), eye = (p.mode === 'sit' ? 15 : 22) * p.sc;
    if (h > 1 && Math.abs(a) < 2.15) { y = clamp(a, -1.35, 1.35); pt = clamp(Math.atan2(th - eye, h), -.6, .45); w = 1; }
  } else if (p.txt > 0 && TEXTING.has(p.mode)) { pt = -.62; w = 1; }
  const k = Math.min(1, dt * 7); p.lyaw += (y - p.lyaw) * k; p.lpitch += (pt - p.lpitch) * k; p.lw += (w - p.lw) * Math.min(1, dt * 4);
}

/* ---------- walking up to a spot ---------- */
function nearest(list, x, y, r) { let best = null, bd = r; for (const s of list) { const d = Math.abs(s.x - x) + Math.abs(s.y - y); if (d < bd) { bd = d; best = s; } } return best; }
function goTo(p, x, y, a, next, mul) { p.mode = 'goto'; p.gx = x; p.gy = y; p.ga = a; p.next = next; p.gsp = mul || 1; }
function gotoStep(p, dt) {
  const dx = p.gx - p.x, dy = p.gy - p.y, d = Math.hypot(dx, dy);
  if (p.next !== 'shelter' && p.slot && (p.slot.occ !== p || slotWanted(p.slot) === 0)) { if (p.slot.occ === p) p.slot.occ = null; p.slot = null; p.mode = 'return'; return; }
  if (d < 1.2) { p.a = p.ga; p.mode = p.next; p.next = null; if (STAY[p.mode]) p.timer = rnd(...STAY[p.mode]); if (p.mode === 'lean') { p.leanFold = Math.random() < .5; if (!p.leanFold) p.txt = 999; } return; }
  const s = p.spd * p.gsp * (d < 8 ? .7 : 1), st = Math.min(s * dt, d); p.x += dx / d * st; p.y += dy / d * st; p.a = Math.atan2(dy, dx); p.ph += dt * s * .21;
}

/* ---------- things that happen on their own ---------- */
let evT = 25;
const inRange = (p, a, b) => { const q = ppos(), d = dist(p.x, p.y, q.x, q.y); return d > a && d < b; };
function nearWalker(a, b, f) { const c = G.peds.filter(p => p.mode === 'walk' && !p.cop && !p.dog && !p.grp && !p.lead && p.b && inRange(p, a, b) && (!f || f(p))); return c.length ? pick(c) : null; }
function streetEvents(dt) {
  if (G.state !== 'play') return; evT -= dt; if (evT > 0) return; evT = rnd(30, 60);
  if (player.mode === 'car' && player.car && Math.hypot(player.car.vx, player.car.vy) > 140) { evT = 8; return; }   // nobody notices anything at speed
  const night = G.hour > 21 || G.hour < 5, list = night ? [evQuarrel, evStop, evSnatch, evFender] : [evSnatch, evQuarrel, evFender, evStop];
  const first = list.splice(Math.random() < .6 ? 0 : Math.random() * list.length | 0, 1)[0]; for (const f of [first, ...list]) if (f()) return;
}
// two people fall out on the pavement
function startQuarrel(a, b, t) { for (const [p, o] of [[a, b], [b, a]]) { freeSlot(p); leaveGroup(p); p.mode = 'quarrel'; p.timer = t; p.partner = o; p.qT = rnd(.3, 2); p.role = p.role || 'Local'; } }
function evQuarrel() {
  const L = G.peds.find(p => p.grp && p.grp.length === 2 && p.mode === 'walk' && p.grp[1].mode === 'tag' && inRange(p, 90, 340));
  if (L) { const o = L.grp[1]; startQuarrel(L, o, rnd(14, 22)); return true; }
  const a = nearWalker(90, 340); if (!a) return false; const b = makePed(a.x + Math.cos(a.ha) * 9, a.y + Math.sin(a.ha) * 9, { b: a.b, t: a.t, dir: -a.dir, role: 'Local', a: a.ha + Math.PI }); G.peds.push(b);
  startQuarrel(a, b, rnd(14, 22)); return true;
}
function quarrelStep(p, dt) {
  p.timer -= dt; const o = p.partner;
  if (!o || o.gone || o.mode !== 'quarrel' || p.timer <= 0) { p.partner = null; if (p.car) { p.mode = 'argue'; p.timer = 0; return; }
    if (o && !o.gone && o.mode === 'quarrel') { say(p, pick(["I'm done!", 'Unbelievable.', 'Forget it!', 'Call me when you grow up.']), true); edge(p, o.x, o.y, rnd(3, 5)); o.partner = null; watch(o, p.x, p.y, rnd(1.5, 3), p); }
    else if (p.mode === 'quarrel') p.mode = 'return'; return; }
  const dx = o.x - p.x, dy = o.y - p.y, d = Math.hypot(dx, dy); p.a = Math.atan2(dy, dx); if (!p.lk || G.T > p.lk.T) lookAt(p, 0, 0, 0, 1, o);
  if (d > 9.5) { const s = p.spd * 1.2; p.x += dx / d * s * dt; p.y += dy / d * s * dt; p.ph += dt * s * .21; } else if (d < 6.5) { p.x -= dx / d * 6 * dt; p.y -= dy / d * 6 * dt; }
  p.qT -= dt; if (p.qT <= 0 && o.sayT <= 0) { p.qT = rnd(1.8, 3.4); say(p, getLine('quarrel')); if (Math.random() < .35) witness(p.x, p.y, 'shout', p); }
}
// a fender bender: two drivers out on the road, shouting
function driverOut(c) { const fx = Math.cos(c.a), fy = Math.sin(c.a), p = makePed(c.x + fy * (c.w / 2 + 9), c.y - fx * (c.w / 2 + 9), { role: 'Driver', car: c, a: c.a + Math.PI / 2 }); G.peds.push(p); return p; }
function evFender() {
  const q = ppos();
  for (const A of G.cars) { if (A.driver !== 'npc' || !A.ai || A.ai.kind !== 'traffic' || A.ai.argueT > 0) continue; const dA = dist(A.x, A.y, q.x, q.y); if (dA < 120 || dA > 420) continue;
    for (const B of G.cars) { if (B === A || B.driver !== 'npc' || !B.ai || B.ai.kind !== 'traffic' || B.ai.argueT > 0) continue; const dx = A.x - B.x, dy = A.y - B.y, d = Math.hypot(dx, dy);
      if (d > 110 || d < 12 || Math.abs(angDiff(A.a, B.a)) > .5 || dx * Math.cos(B.a) + dy * Math.sin(B.a) < 0) continue;
      A.ai.argueT = B.ai.argueT = 45; A.vx *= .2; A.vy *= .2; B.vx *= .2; B.vy *= .2; const mx = (A.x + B.x) / 2, my = (A.y + B.y) / 2; sfx('crash', clamp(1.2 - dA / 450, .2, 1));
      witness(mx, my, 'crash'); const pa = driverOut(A), pb = driverOut(B); startQuarrel(pa, pb, rnd(12, 18)); return true; } }
  // no second car around: a driver slams the brakes for a pedestrian and gets out to shout
  for (const A of G.cars) { if (A.driver !== 'npc' || !A.ai || A.ai.kind !== 'traffic' || A.ai.argueT > 0) continue; const dA = dist(A.x, A.y, q.x, q.y); if (dA < 100 || dA > 450) continue;
    let w = null, bd = 70; for (const p of G.peds) { if (p.mode !== 'walk' || p.cop || p.grp || p.lead) continue; const d = dist(p.x, p.y, A.x, A.y); if (d < bd) { bd = d; w = p; } } if (!w) continue;
    A.ai.argueT = 45; A.vx *= .2; A.vy *= .2; sfx('honk'); witness(A.x, A.y, 'horn', A); const pa = driverOut(A); startQuarrel(pa, w, rnd(10, 15)); return true; }
  return false;
}
// a patrol officer stops someone for a word
function evStop() {
  const s = nearWalker(80, 300); if (!s) return false; const ang = s.ha + Math.PI * .75;
  const c = makePed(s.x + Math.cos(ang) * 26, s.y + Math.sin(ang) * 26, { cop: true, mode: 'question', shirt: '#22305a', pants: '#1a2140', hair: '#141826', long: false, role: 'Officer', a: ang + Math.PI });
  c.sus = s; c.timer = rnd(15, 21); G.peds.push(c); freeSlot(s); s.mode = 'detained'; s.officer = c; s.timer = c.timer + 2; s.hands = Math.random() < .45; say(c, getLine('copask'), true); return true;
}
function questionStep(p, dt) {
  const s = p.sus; p.timer -= dt; if (!s || s.gone || s.mode !== 'detained') { p.mode = 'return'; p.sus = null; return; }
  const dx = s.x - p.x, dy = s.y - p.y, d = Math.hypot(dx, dy); p.a = Math.atan2(dy, dx); if (!p.lk || G.T > p.lk.T) lookAt(p, 0, 0, 0, 1.5, s);
  if (d > 10) { const st = Math.min(p.spd * dt, d - 10); p.x += dx / d * st; p.y += dy / d * st; p.ph += dt * p.spd * .21; }
  if (p.sayT <= 0 && s.sayT <= 0 && Math.random() < dt * .45) say(p, getLine('copask'));
  if (p.timer <= 0) { if (Math.random() < .25) { fleeFrom(s, p.x, p.y, rnd(6, 9)); say(s, pick(['Not today!', "You'll never catch me!"]), true); p.mode = 'copchase'; p.timer = 8; say(p, 'Hey! Stop right there!', true); }
    else { say(p, pick(["Alright, you're free to go.", 'Have a good one.', 'Stay out of trouble.']), true); s.mode = 'return'; s.officer = null; p.mode = 'return'; p.sus = null; } }
}
// a bag snatcher, a victim who gives chase, and a reward if you stop him
function evSnatch() {
  const v = nearWalker(70, 260); if (!v) return false; const back = v.ha + Math.PI;
  const th = makePed(v.x + Math.cos(back) * 42, v.y + Math.sin(back) * 42, { mode: 'thief', role: 'Thief', shirt: '#1d1d22', pants: '#1d1d22', hp: 80, a: v.ha, pers: 'tough' });
  th.victim = v; th.thief = true; th.timer = 9; G.peds.push(th); return true;
}
function thiefStep(p, dt) {
  const v = p.victim; p.timer -= dt; if (!v || v.gone || p.timer <= 0) { p.mode = 'return'; return; }
  const dx = v.x - p.x, dy = v.y - p.y, d = Math.hypot(dx, dy); p.a = Math.atan2(dy, dx);
  if (d > 4) { const s = 90; p.x += dx / d * s * dt; p.y += dy / d * s * dt; p.ph += dt * 16; return; }
  // grab and run
  freeSlot(v); leaveGroup(v); v.mode = 'stumble'; v.timer = .5; v.vx = dx / d * 40; v.vy = dy / d * 40; say(v, getLine('snatch'), true); setTimeout(() => { if (!v.gone && v.mode !== 'ko' && !p.gone) { v.mode = 'chase'; v.sus = p; v.timer = rnd(4, 6); } }, 550);
  p.rp = { x: v.x, y: v.y }; flee(p, v.x, v.y, 18, 2); p.fv = 100; p.after = null; witness(v.x, v.y, 'shout', v);
}
function caught(p) {
  if (p.caught) return; p.caught = true; const r = 80 + (Math.random() * 6 | 0) * 10; G.cash += r; sfx('cash'); toast(`You stopped the bag thief. The owner hands you $${r}`, 3.5);
  const v = p.victim; if (v && !v.gone && dist(v.x, v.y, p.x, p.y) < 300) { say(v, getLine('thanks'), true); if (v.mode === 'chase') v.mode = 'return'; }
}

/* ---------- per-frame AI ---------- */
let sirenT = 0;
export function updatePeds(dt) {
  if (dt <= 0) return;
  if (callerActive && !G.peds.some(p => p.mode === 'call')) callerActive = 0;
  buildGrid();
  const fast = G.rain > .3 ? 1.3 : 1, onFoot = G.state === 'play' && player.mode === 'foot', cp = camera.position;
  // sirens turn heads
  sirenT -= dt; if (sirenT <= 0) { sirenT = .5; for (const c of G.cars) if (c.siren && !c.dead && !c.gone) forNear(c.x, c.y, 240, p => { if (p.sirenCd > 0 || p.cop || p.mode === 'down') return; p.sirenCd = rnd(7, 14); if (Math.random() < .7) lookAt(p, 0, 0, 0, rnd(1.5, 3), c); if (p.curious > .75 && Math.random() < .2) say(p, getLine('siren')); }); }
  for (const p of G.peds) {
    if (p.gone) continue;
    p.sayT -= dt; p.dcd -= dt; p.glanceCd -= dt; p.sirenCd -= dt; p.bumpCd -= dt; p.staredCd -= dt; p.slowT -= dt; p.hurryT -= dt; if (p.txt > 0) p.txt -= dt;
    if (p.lvlT > 0) { p.lvlT -= dt; if (p.lvlT <= 0) p.lvl = 0; }
    if (p.mode === 'story') p.rx = null;
    if (p.rx) { p.rx.d -= dt; if (p.rx.d <= 0) { const r = p.rx; p.rx = null; react(p, r); } }
    if (p.cop && G.wanted > 0 && p.mode !== 'cop' && p.mode !== 'ko' && p.mode !== 'down' && p.mode !== 'stumble' && G.state === 'play' && dist(p.x, p.y, ppos().x, ppos().y) < 420) { p.mode = 'cop'; p.sus = null; }   // patrol officers join the chase
    if (onFoot && p.mode !== 'story' && !p.foe) { stareCheck(p, dt); if (p.mode === 'walk' && !p.grp) followCheck(p, dt); }
    p.think -= dt; if (p.think <= 0) think(p);
    switch (p.mode) {
      case 'story': if (p.brain) p.brain(p, dt); break;
      case 'walk': walkStep(p, dt, fast); break;
      case 'tag': tagStep(p, dt); break;
      case 'pause': p.timer -= dt; if (p.grp) groupTalk(p, dt); if (p.after === 'turn' && p.timer < .45 && !p.turned) { p.turned = 1; p.a += Math.PI; }
        if (p.timer <= 0) { if (p.after === 'turn') { p.dir *= -1; p.lane = laneFor(p.dir, p.b); } p.after = null; p.turned = 0; p.mode = p.b ? (p.b.kind === 2 ? 'cross' : 'walk') : 'return'; } break;
      case 'browse': browseStep(p, dt); break;
      case 'waitcross': waitStep(p, dt); break;
      case 'cross': crossStep(p, dt, fast); break;
      case 'return': returnStep(p, dt, fast); break;
      case 'wander': { if (p.idle > 0) { p.idle -= dt; break; } const dx = p.tx - p.x, dy = p.ty - p.y, d = Math.hypot(dx, dy); if (d < 5) { p.tx = p.x + rnd(-80, 80); p.ty = p.y + rnd(-80, 80); p.idle = Math.random() < .5 ? rnd(1, 5) : 0; if (Math.random() < .15) p.mode = 'return'; } else { const s = p.spd, st = Math.min(s * dt, d); p.x += dx / d * st; p.y += dy / d * st; p.a = Math.atan2(dy, dx); p.ph += dt * s * .21; const r = pushOut(p.x, p.y, 5); if (r) { p.x += r[0]; p.y += r[1]; p.tx = p.x; p.ty = p.y; } } break; }
      case 'jog': { if (!p.b) { p.mode = 'return'; break; } p.t += p.dir * p.spd * dt; if (p.t > p.b.len || p.t < 0) { const e = p.b, over = p.dir > 0 ? p.t - e.len : -p.t, nx = nextPath(p, p.dir > 0 ? e.b : e.a); if (!nx || (nx.e.kind === 2 && !walkGreen(nx.e, G.T))) { p.t = clamp(p.t, 0, e.len); p.dir *= -1; } else { enterPath(p, nx, Math.min(over, nx.e.len)); p.mode = 'jog'; } } const r = walkPos(p.b, clamp(p.t, 0, p.b.len), p.dir * p.b.hw * .3), dx = r[0] - p.x, dy = r[1] - p.y, d = Math.hypot(dx, dy); if (d > 3) { const s = Math.min(d, p.spd * dt * 1.6 + .5); p.x += dx / d * s; p.y += dy / d * s; } else { p.x = r[0]; p.y = r[1]; } p.a = r[2] + (p.dir < 0 ? Math.PI : 0); p.ph += dt * p.spd * .14; break; }
      case 'run': fleeStep(p, dt); break;
      case 'edgeAway': { p.timer -= dt; const s = p.spd * 1.45; p.x += Math.cos(p.ea) * s * dt; p.y += Math.sin(p.ea) * s * dt; p.a = p.ea; p.ph += dt * s * .21; const r = pushOut(p.x, p.y, 6); if (r) { p.x += r[0]; p.y += r[1]; p.ea += Math.PI / 2; } if (p.timer <= 0) after(p); break; }
      case 'dodge': { p.x += p.vx * dt; p.y += p.vy * dt; p.ph += dt * 16; p.timer -= dt; const r = pushOut(p.x, p.y, 6); if (r) { p.x += r[0]; p.y += r[1]; } if (p.timer <= 0) { p.mode = p.lead ? 'tag' : 'return'; } break; }
      case 'stumble': { const k = Math.max(0, 1 - 6 * dt); p.vx *= k; p.vy *= k; p.x += p.vx * dt; p.y += p.vy * dt; p.ph += dt * 10; const r = pushOut(p.x, p.y, 6); if (r) { p.x += r[0]; p.y += r[1]; } p.timer -= dt; if (p.timer <= 0) { if (p.hitBy) afterHit(p); else afterBump(p); } break; }
      case 'down': { p.x += p.vx * dt; p.y += p.vy * dt; const k = Math.max(0, 1 - 5 * dt); p.vx *= k; p.vy *= k; const r = pushOut(p.x, p.y, 6); if (r) { p.x += r[0]; p.y += r[1]; } p.timer -= dt;
        if (p.timer <= 0) { const q = ppos(); if (p.foe) { p.mode = 'fight'; p.punchT = .6; } else if (p.hitBy) afterHit(p); else if (p.cop && G.wanted > 0) p.mode = 'cop'; else if (p.pers === 'tough' && onFootNear(p, 80)) { confront(p); say(p, getLine('angry'), true); } else { fleeFrom(p, q.x, q.y, 2.2); if (Math.random() < .5) say(p, getLine('angry')); } } break; }
      case 'ko': { p.x += p.vx * dt; p.y += p.vy * dt; const k = Math.max(0, 1 - 5 * dt); p.vx *= k; p.vy *= k; const r = pushOut(p.x, p.y, 6); if (r) { p.x += r[0]; p.y += r[1]; }
        if (p.koT > 0) { p.koT -= dt; if (p.koT <= 0) { p.hp = 35; p.loot = null; p.mode = 'stumble'; p.timer = .7; p.vx = p.vy = 0; p.hitBy = 'rise'; say(p, getLine('angry'), true); } } break; }
      case 'fight': fightStep(p, dt); break;
      case 'handsup': { p.timer -= dt; const q = ppos(); p.a = Math.atan2(q.y - p.y, q.x - p.x); if (!p.lk || G.T > p.lk.T) lookAt(p, 0, 0, 0, 1, 'player'); if (p.timer <= 0) { fleeFrom(p, q.x, q.y, rnd(3, 5)); if (Math.random() < .5) say(p, getLine('scared')); } break; }
      case 'cop': copStep(p, dt); break;
      case 'shoot': shootStep(p, dt); break;
      case 'holdup': { p.timer -= dt; const q = ppos(); p.a = Math.atan2(q.y - p.y, q.x - p.x); if (!p.lk || G.T > p.lk.T) lookAt(p, 0, 0, 0, 1, 'player'); if (Math.random() < dt * .3) say(p, pick(['Almost done...', 'Please hurry!', 'Here, here, take it!', 'Just go!'])); if (p.timer <= 0) { p.mode = 'cower'; p.timer = 3; p.after = null; } break; }
      case 'post': { p.timer = (p.timer || 0) - dt; if (p.timer <= 0) { p.timer = rnd(2.5, 6); p.a += rnd(-.9, .9); } break; }
      case 'argue': { p.timer -= dt; const tg = ppos(), dx = tg.x - p.x, dy = tg.y - p.y, d = Math.hypot(dx, dy); p.a = Math.atan2(dy, dx);
        if (p.timer > 1 && d > 28 && d < 300) { p.x += dx / d * 55 * dt; p.y += dy / d * 55 * dt; p.ph += dt * 10; } if (p.timer > 0 && Math.random() < dt * .5) say(p, getLine('argue'));
        if (p.timer <= 0 || d > 400) { const c = p.car; if (c && !c.gone && !c.dead) { const cx = c.x - p.x, cy = c.y - p.y, cd = Math.hypot(cx, cy); if (cd > 14 && p.timer > -4) { p.x += cx / cd * 60 * dt; p.y += cy / cd * 60 * dt; p.a = Math.atan2(cy, cx); p.ph += dt * 10; break; } if (c.ai) c.ai.argueT = 0; } p.gone = true; }
        break; }
      case 'confront': confrontStep(p, dt); break;
      case 'watch': { p.timer -= dt; const r = p.wref === 'player' ? ppos() : null, tx = r ? r.x : p.wx, ty = r ? r.y : p.wy; p.a = Math.atan2(ty - p.y, tx - p.x); if (!p.lk || G.T > p.lk.T) lookAt(p, tx, ty, 8, 1, p.wref); if (p.timer <= 0) after(p); break; }
      case 'call': { p.timer -= dt; if (p.timer <= 0) { if (G.wanted === 0) report(); p.mode = 'return'; p.lvl = 0; } break; }
      case 'film': { p.timer -= dt; if (p.fref === 'player') { const q = ppos(); p.a = Math.atan2(q.y - p.y, q.x - p.x); } if (p.timer <= 0) { p.fref = null; after(p); } break; }
      case 'cower': { p.timer -= dt; if (p.timer <= 0) after(p); break; }
      case 'phone': { p.timer -= dt; if (Math.random() < dt * .12) say(p, getLine('phone')); if (p.timer <= 0) p.mode = p.b ? 'walk' : 'return'; break; }
      case 'chat': { p.timer -= dt; if (Math.random() < dt * .1 && p.partner && p.partner.sayT <= 0) say(p, getLine('chat')); if (p.timer <= 0 || !p.partner || p.partner.gone) { p.partner = null; p.mode = 'return'; } break; }
      case 'customer': { p.timer -= dt; if (p.timer <= 0) { freeSlot(p); p.mode = 'return'; } break; }
      case 'goto': gotoStep(p, dt); break;
      case 'sit': case 'lean': case 'busstop': case 'audience': { if (p.timer > 0) { p.timer -= dt; if (p.timer <= 0) { freeSlot(p); p.mode = 'rise'; p.timer = .7; p.txt = 0; } }
        if (p.mode === 'audience' && Math.random() < dt * .05) say(p, getLine('cheer')); if (p.mode === 'busstop' && p.txt <= 0 && Math.random() < dt * .03) p.txt = rnd(5, 12); break; }
      case 'rise': p.timer -= dt; if (p.timer <= 0) p.mode = 'return'; break;
      case 'busk': if (Math.random() < dt * .03) say(p, getLine('busk')); break;
      case 'party': if (Math.random() < dt * .025) say(p, getLine('club')); break;
      case 'shelter': if (G.rain < .25) { p.mode = 'return'; p.txt = 0; } else if (p.txt <= 0 && Math.random() < dt * .04) p.txt = rnd(5, 10); break;
      case 'quarrel': quarrelStep(p, dt); break;
      case 'question': questionStep(p, dt); break;
      case 'detained': { const o = p.officer; p.timer -= dt; if (!o || o.gone || o.mode !== 'question' || p.timer <= 0) { p.mode = 'return'; p.officer = null; break; } p.a = Math.atan2(o.y - p.y, o.x - p.x); if (!p.lk || G.T > p.lk.T) lookAt(p, 0, 0, 0, 1.5, o); if (o.sayT <= 0 && p.sayT <= 0 && Math.random() < dt * .5) say(p, getLine('suspect')); break; }
      case 'copchase': case 'chase': { p.timer -= dt; const t = p.sus; if (!t || t.gone || t.mode === 'ko' || p.timer <= 0) { if (p.mode === 'chase' && t && !t.gone) say(p, getLine('snatch'), true); p.mode = 'return'; p.sus = null; break; }
        const dx = t.x - p.x, dy = t.y - p.y, d = Math.hypot(dx, dy), sp = p.mode === 'copchase' ? 112 : 85; p.a = Math.atan2(dy, dx); if (d > 6) { p.x += dx / d * sp * dt; p.y += dy / d * sp * dt; } p.ph += dt * 16; const r = pushOut(p.x, p.y, 6); if (r) { p.x += r[0]; p.y += r[1]; } break; }
      case 'thief': thiefStep(p, dt); break;
      case 'vendor': { if (Math.random() < dt * .04) say(p, getLine(p.slot && p.slot.market ? 'stall' : 'vendor')); break; }
      case 'queue': { if (Math.random() < dt * .03) say(p, getLine('market')); break; }
      case 'photo': { if (Math.random() < dt * .03) say(p, getLine('photo')); break; }
      case 'club': { if (Math.random() < dt * .03) say(p, getLine('club')); break; }
    }
    if (p.dog && p.dog.lead === p) { const dg = p.dog, tx = p.x - Math.cos(p.ha) * 11 + Math.sin(p.ha) * 5, ty = p.y - Math.sin(p.ha) * 11 - Math.cos(p.ha) * 5, dx = tx - dg.x, dy = ty - dg.y, d = Math.hypot(dx, dy); if (d > .5) { const s = Math.min(d * 4, 160); dg.x += dx / d * s * dt; dg.y += dy / d * s * dt; dg.a = Math.atan2(dy, dx); dg.ph += dt * s * .4; } }
    // the body turns smoothly; the head follows what they are looking at
    if (p.mode === 'down' || p.mode === 'ko' || p.mode === 'sunbathe') p.ha = p.a; else { const rate = p.mode === 'run' || p.mode === 'dodge' || p.mode === 'stumble' ? 12 : 6; p.ha += clamp(angDiff(p.a, p.ha), -rate * dt, rate * dt); }
    if (Math.abs(p.x - cp.x) < 700 && Math.abs(p.y - cp.z) < 700) gaze(p, dt);
    p.mvx = (p.x - p.px) / dt; p.mvy = (p.y - p.py) / dt; p.mv = Math.min(400, Math.hypot(p.mvx, p.mvy)); p.px = p.x; p.py = p.y;
  }
  G.dogs = G.dogs.filter(d => d.lead && !d.lead.gone);
  if (onFoot && player.downT <= 0) playerContact();
  streetEvents(dt);
  // static people scatter from cars mounting the pavement at speed
  if (G.state === 'play' && player.mode === 'car') { const c = player.car, sp = Math.hypot(c.vx, c.vy); if (sp > 200) for (const p of G.peds) if (STATIC.has(p.mode) && dist(p.x, p.y, c.x, c.y) < 45) { fleeFrom(p, c.x, c.y, 2); say(p, getLine('scared')); } }
}
export function carPed() {
  for (const c of G.cars) {
    if (c.gone || c.h > 8) continue; const sp = Math.hypot(c.vx, c.vy); if (sp < 20) continue; const fx = Math.cos(c.a), fy = Math.sin(c.a);
    for (const p of G.peds) { if (p.mode === 'down' || p.mode === 'ko') continue; const dx = p.x - c.x, dy = p.y - c.y; if (dx * dx + dy * dy > 8000) continue; const al = dx * fx + dy * fy, lat = -dx * fy + dy * fx;
      if (p === G.chauf) continue;   // she is driving it
      if (p.mode === 'story') { if (Math.abs(al) < c.l / 2 + 5 && Math.abs(lat) < c.w / 2 + 5) { const s = Math.sign(lat) || 1, k = c.w / 2 + 6 - Math.abs(lat); p.x += -fy * s * k; p.y += fx * s * k; if (sp > 70) { knock(p); c.vx *= .6; c.vy *= .6; if (c === player.car && G.T - (p.ouch || -9) > 4) { p.ouch = G.T; say(p, pick(['Hey! Eyes on the road!', 'That was my foot!', 'Are you trying to kill me?!']), true); } } } continue; }   // people the story needs jump aside
      if (Math.abs(al) < c.l / 2 + 4 && Math.abs(lat) < c.w / 2 + 4) { if (sp > 70) { p.hp -= (sp - 50) * .4; if (p.thief) caught(p); if (p.hp <= 0) ko(p, Math.atan2(c.vy, c.vx), c.vx * .6, c.vy * .6); else knock(p, c.vx * .7, c.vy * .7, 1); c.vx *= .88; c.vy *= .88; if (c === player.car) { pedHit(); witness(p.x, p.y, 'hit', p); } } else { const s = Math.sign(lat) || 1; p.x += -fy * s * 3; p.y += fx * s * 3; } }
      else if (sp > 110 && al > 0 && al < 90 + sp * .15 && Math.abs(lat) < c.w / 2 + 14 && p.mode !== 'dodge' && p.mode !== 'cop' && p.dcd <= 0) { p.dcd = 1.2; if (Math.random() < .82) { freeSlot(p); const s = lat >= 0 ? 1 : -1; p.mode = 'dodge'; p.timer = .4; p.vx = -fy * s * 230; p.vy = fx * s * 230; p.a = Math.atan2(p.vy, p.vx); lookAt(p, 0, 0, 0, 2, c); if (Math.random() < .4) say(p, getLine('dodge')); } } }
    for (const p of G.folk || []) { if (p === BOSS) continue; const dx = p.x - c.x, dy = p.y - c.y, al = dx * fx + dy * fy, lat = -dx * fy + dy * fx; if (Math.abs(al) < c.l / 2 + 5 && Math.abs(lat) < c.w / 2 + 5) { const s = Math.sign(lat) || 1, k = c.w / 2 + 6 - Math.abs(lat); p.x += -fy * s * k; p.y += fx * s * k; if (sp > 90 && c === player.car) { c.vx *= .75; c.vy *= .75; } } }   // they jump out of the way
    if (G.state === 'play' && player.mode === 'foot' && c !== player.car && sp > 90 && player.downT <= 0) { const dx = player.x - c.x, dy = player.y - c.y, al = dx * fx + dy * fy, lat = -dx * fy + dy * fx; if (Math.abs(al) < c.l / 2 + 4 && Math.abs(lat) < c.w / 2 + 5) { player.downT = 1.1; player.vx = c.vx * .6; player.vy = c.vy * .6; if (c.driver === 'cop') G.bust += .6; } }
  }
}

/* ---------- body pose ---------- */
const PO = { hipY: 10, lean: 0, thL: 0, thR: 0, knL: 0, knR: 0, arL: 0, arR: 0, elL: .15, elR: .15, abL: 0, abR: 0, head: 0, lie: 0, lift: 0 };
export function pose(mode, ph, t, o) {
  o.hipY = 10; o.lean = .03; o.thL = o.thR = o.knL = o.knR = 0; o.arL = o.arR = 0; o.elL = o.elR = .15; o.abL = o.abR = .06; o.head = 0; o.lie = 0; o.lift = 0;
  const s = Math.sin(ph), s2 = Math.sin(ph + 1.6), br = Math.sin(t * 1.8) * .02;
  switch (mode) {
    case 'walk': case 'cross': case 'return': case 'wander': case 'argueWalk': case 'textWalk':
      o.thL = .5 * s; o.thR = -.5 * s; o.knL = -Math.max(0, -s2) * .8; o.knR = -Math.max(0, s2) * .8; o.arL = -.42 * s; o.arR = .42 * s; o.elL = o.elR = .3; o.lift = Math.abs(Math.cos(ph)) * .35; break;
    case 'run': case 'jog': case 'cop': case 'dodge':
      o.thL = .95 * s; o.thR = -.95 * s; o.knL = -(Math.max(0, -s2) * 1.5 + .25); o.knR = -(Math.max(0, s2) * 1.5 + .25); o.arL = -.75 * s; o.arR = .75 * s; o.elL = o.elR = 1.45; o.lean = .2; o.lift = Math.abs(Math.cos(ph)) * 1.1; break;
    case 'sit': o.thL = o.thR = 1.5; o.knL = o.knR = -1.5; o.hipY = 6.4; o.arL = o.arR = .35; o.elL = o.elR = .7; o.lean = -.05 + br; o.head = Math.sin(t * .3) * .3; break;
    case 'lie': o.lie = 1; o.thL = .05; o.thR = -.05; o.arL = 2.9; o.arR = 2.7; o.elL = o.elR = .4; break;
    case 'down': o.lie = 1; o.thL = .4; o.thR = -.2; o.knL = -.8; o.arL = 1.2; o.arR = -.3; break;
    case 'phone': o.arR = .25; o.elR = 2.55; o.abR = .25; o.lean = br; o.head = Math.sin(t * .7) * .25; o.thL = .06; break;
    case 'call': o.arR = .25; o.elR = 2.55; o.abR = .25; o.arL = .2; o.elL = .6; o.lean = .05; break;
    case 'film': case 'photo': o.arL = o.arR = 1.25; o.elL = o.elR = .55; o.abL = o.abR = -.18; o.lean = br; break;
    case 'crouch': o.arR = 1.2; o.elR = .4; o.arL = 1; o.elL = .8; o.thL = o.thR = .9; o.knL = o.knR = -1.4; o.hipY = 7.2; o.lean = .25; break;
    case 'cower': o.arL = o.arR = 2.6; o.elL = o.elR = 2.1; o.abL = o.abR = .4; o.thL = o.thR = .35; o.knL = o.knR = -.7; o.hipY = 8.8; o.lean = .3; break;
    case 'chat': case 'talk': case 'vendor': o.arR = .35 + Math.max(0, Math.sin(t * 2.3 + ph)) * .7; o.elR = .9 + Math.sin(t * 3.1 + ph) * .5; o.arL = .1 + Math.max(0, Math.sin(t * 1.7 + ph + 2)) * .5; o.elL = .5; o.head = Math.sin(t * .9 + ph) * .2; o.lean = br; break;
    case 'argue': o.arR = .9 + Math.sin(t * 6) * .6; o.elR = 1.2; o.arL = .6 + Math.sin(t * 5 + 1) * .5; o.elL = 1.2; o.abL = o.abR = .3; o.lean = .12; break;
    case 'dance': { const b = Math.sin(t * 6.3 + ph); o.lift = Math.abs(b) * .9; o.arL = 1.6 + b * .6; o.arR = 1.6 - b * .6; o.elL = o.elR = 1; o.abL = o.abR = .35; o.lean = b * .06; o.thL = .15 * b; o.knL = -.3 * Math.abs(b); break; }
    case 'wait': o.lean = br; o.arL = o.arR = .05; break;
    case 'guard': o.arL = o.arR = .9; o.elL = o.elR = 2.2; o.abL = o.abR = .2; o.lean = .12; break;
    case 'punch': o.arL = .9; o.elL = 2.2; o.arR = 1.55; o.elR = .1; o.lean = .2; break;
    case 'handsup': o.arL = o.arR = 2.9; o.elL = o.elR = .3; o.abL = o.abR = .5; break;
    case 'aim': o.arR = 1.55; o.elR = .05; o.arL = 1.3; o.elL = .4; o.abL = -.3; break;
    case 'drive': o.thL = o.thR = 1.4; o.knL = o.knR = -1.3; o.hipY = 6.5; o.arL = o.arR = 1.1; o.elL = o.elR = .6; break;
    default: o.lean = br; o.arL = Math.sin(t * .8 + ph) * .04; o.arR = -o.arL;
  }
  return o;
}
function modePose(p) {
  switch (p.mode) {
    case 'story': return p.pm === 'walk' && p.mv < 3 ? 'idle' : p.pm || 'idle';
    case 'walk': return p.txt > 0 ? 'textWalk' : 'walk';
    case 'waitcross': return p.cross && Math.hypot(p.cross.sx - p.x, p.cross.sy - p.y) > 1 ? 'walk' : 'wait';
    case 'argue': return p.timer > 1 && dist(p.x, p.y, ppos().x, ppos().y) > 28 ? 'argueWalk' : 'argue';
    case 'confront': return dist(p.x, p.y, player.x, player.y) > 15 ? 'argueWalk' : 'argue';
    case 'wander': return p.idle > 0 ? 'idle' : 'wander';
    case 'tag': return p.mv > 3 ? 'walk' : 'idle';
    case 'browse': return p.ph2 ? 'idle' : 'walk';
    case 'edgeAway': case 'stumble': return 'walk';
    case 'pause': return 'idle';
    case 'watch': return p.pers === 'tough' ? 'fold' : 'idle';
    case 'ko': return 'down';
    case 'lean': return p.leanFold ? 'fold' : 'wait';
    case 'shelter': case 'busstop': return 'wait';
    case 'quarrel': return p.partner && dist(p.x, p.y, p.partner.x, p.partner.y) > 10 ? 'argueWalk' : 'argue';
    case 'detained': return p.hands ? 'handsup' : 'fold';
    case 'question': return p.sus && dist(p.x, p.y, p.sus.x, p.sus.y) > 10.5 ? 'walk' : 'idle';
    case 'handsup': return 'handsup';
    case 'fight': return p.swingT > 0 ? 'punch' : dist(p.x, p.y, player.x, player.y) < 14 ? 'guard' : 'run';
    case 'cop': return (G.rep || G.evade > 0) && !player.surr ? 'walk' : p.cov && !p.inCov ? 'cop' : p.inCov && !p.aiming ? 'crouch' : p.aiming && p.mv < 20 ? 'aim' : p.inCov ? 'aim' : 'cop';
    case 'shoot': return p.moving ? 'run' : p.inCov && !p.aiming ? 'crouch' : 'aim';
  }
  return POSE_OF[p.mode] || p.mode;
}
export const pedPoseMode = p => modePose(p);

/* ---------- instanced crowd rendering ---------- */
export const MAXP = 100;
const PM = new THREE.MeshStandardMaterial({ roughness: .78 });
const cap = (r, l) => new THREE.CapsuleGeometry(r, l, 2, 8);   // (only seen from far away: everybody close to you has a real body)
const PG = {
  torso: cap(2.15, 3.8), hips: new THREE.SphereGeometry(2.05, 12, 8).scale(.78, .62, 1.12), head: new THREE.SphereGeometry(2.1, 14, 10).scale(1, 1.1, .96),
  hairS: new THREE.SphereGeometry(2.3, 14, 8, 0, TAU, 0, Math.PI * .56), hairL: cap(1.1, 6).scale(1, 1, 1.75).translate(0, -3.4, 0),
  thigh: cap(1.15, 3.4).translate(0, -2.3, 0), shin: cap(.95, 3.6).translate(0, -2.4, 0), shoe: new THREE.BoxGeometry(2.9, 1.1, 1.9).translate(.6, -.35, 0),
  uarm: cap(.78, 2.7).translate(0, -1.9, 0), farm: mergeGeometries([cap(.68, 2.4).translate(0, -1.8, 0), new THREE.SphereGeometry(.85, 8, 6).translate(0, -3.6, 0)]),
  phone: new THREE.BoxGeometry(.5, 2.2, 1.2), umb: new THREE.ConeGeometry(8, 3, 10).translate(0, 0, 0), stick: new THREE.CylinderGeometry(.2, .2, 9, 4).translate(0, -4.5, 0),
};
const IM = {}; for (const k in PG) { const n = ['thigh', 'shin', 'shoe', 'uarm', 'farm'].includes(k) ? MAXP * 2 : MAXP; IM[k] = nearShadows(instanced(PG[k], PM, n, k !== 'phone')); const c = new THREE.Color(1, 1, 1); for (let i = 0; i < n; i++) IM[k].setColorAt(i, c); IM[k].count = 0; }
IM.phone.material = new THREE.MeshStandardMaterial({ color: 0x111111, metalness: .6, roughness: .3 });
// dogs
// a real dog shape: deep chest, tucked belly, neck, muzzle, ears, bent hind legs. The dark parts (nose, eyes) stay dark on any coat
const DG = (() => {
  const W = [1, 1, 1], DK = [.03, .025, .025], SH = [.72, .7, .68], at = (g, x, y, z) => g.translate(x, y, z);
  // rings along x: [x, y, half height, half width]
  const loft = L => { const N = 12, P = [], I = []; L.forEach(([x, y, h, w]) => { for (let k = 0; k < N; k++) { const a = k / N * TAU; P.push(x, y + Math.sin(a) * h, Math.cos(a) * w); } }); for (let r = 0; r < L.length - 1; r++) for (let k = 0; k < N; k++) { const a = r * N + k, b = r * N + (k + 1) % N; I.push(a, b, a + N, b, b + N, a + N); }
    const c0 = P.length / 3; P.push(L[0][0] - .1, L[0][1], 0); const c1 = c0 + 1, m = (L.length - 1) * N, e = L[L.length - 1]; P.push(e[0] + .1, e[1], 0); for (let k = 0; k < N; k++) { I.push(c0, (k + 1) % N, k); I.push(c1, m + k, m + (k + 1) % N); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); g.computeVertexNormals(); g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(P.length / 3 * 2), 2)); return g; };
  const ear = z => at(new THREE.SphereGeometry(.72, 8, 6).scale(.42, 1.15, .3).rotateX(z > 0 ? -.35 : .35), -.55, .35, z), one = L => mergeGeometries(L.map(([g, c]) => tint(g, c)));
  return {
    body: one([[loft([[-4.1, .7, .5, .45], [-3.6, .65, 1.15, 1.05], [-2.4, .45, 1.35, 1.2], [-.8, .35, 1.25, 1.1], [.9, .05, 1.65, 1.3], [2.3, .15, 1.7, 1.25], [3.2, .75, 1.35, .95], [4, 1.7, 1.05, .78], [4.5, 2.5, .8, .66]]), W], [at(new THREE.TorusGeometry(.98, .13, 6, 16).scale(1, 1, .82).rotateY(Math.PI / 2).rotateZ(-.75), 3.85, 1.75, 0), [.5, .06, .05]]]),
    head: one([[loft([[-1.3, .1, .55, .55], [-.85, .2, 1.05, .98], [0, .22, 1.12, 1.02], [.75, .05, .85, .78], [1.15, -.18, .58, .55], [2.1, -.3, .48, .46], [2.55, -.32, .3, .32]]), W], [ear(.95), SH], [ear(-.95), SH], [at(new THREE.SphereGeometry(.24, 8, 6), 2.62, -.12, 0), DK], [at(new THREE.SphereGeometry(.17, 8, 6), .92, .42, .52), DK], [at(new THREE.SphereGeometry(.17, 8, 6), .92, .42, -.52), DK]]),
    leg: one([[new THREE.CylinderGeometry(.62, .34, 2.2, 8).translate(0, -1, 0), W], [new THREE.CylinderGeometry(.33, .27, 1.7, 8).translate(0, -2.85, 0), W], [new THREE.SphereGeometry(.42, 8, 6).scale(1.35, .7, 1).translate(.2, -3.6, 0), W]]),
    tail: one([[new THREE.CylinderGeometry(.14, .32, 3, 7).translate(0, 1.4, 0), W], [new THREE.SphereGeometry(.15, 7, 5).translate(0, 2.9, 0), W]]),
  };
})();
const PMV = new THREE.MeshStandardMaterial({ roughness: .86, vertexColors: true }), LEAD = instanced(new THREE.CylinderGeometry(.07, .07, 1, 5).translate(0, .5, 0), new THREE.MeshStandardMaterial({ color: 0x5a1712, roughness: .7 }), 30, false); LEAD.count = 0; const _la = new THREE.Vector3(), _lb = new THREE.Vector3(), UPV = new THREE.Vector3(0, 1, 0);
const DIM = {}; for (const k in DG) { const n = k === 'leg' ? 120 : 30; DIM[k] = instanced(DG[k], PMV, n, true); const c = new THREE.Color(1, 1, 1); for (let i = 0; i < n; i++) DIM[k].setColorAt(i, c); DIM[k].count = 0; }
const _m = {}; for (const k of ['B', 'H', 'T', 'X', 'Y', 'Z', 'O', 'S']) _m[k] = new THREE.Matrix4();
const BALL = new THREE.Sphere(), _e = new THREE.Euler(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), ONE = new THREE.Vector3(1, 1, 1), _s = new THREE.Vector3(), _c = new THREE.Color();
function seg(parent, ox, oy, oz, ex, ey, ez, out) { _e.set(ex, ey, ez, 'XYZ'); _q.setFromEuler(_e); _p.set(ox, oy, oz); _m.O.compose(_p, _q, ONE); return out.multiplyMatrices(parent, _m.O); }
function put(im, i, m, sx, sy, sz) { if (sx !== undefined) { _m.S.copy(m).scale(_s.set(sx, sy, sz)); im.setMatrixAt(i, _m.S); } else im.setMatrixAt(i, m); }
let colDirty = true;
function setCol(im, i, hex) { im.setColorAt(i, _c.set(hex)); colDirty = true; }
export function syncPeds() {
  const cp = camera.position; let n = 0; const talk = [], L = [], rest = [];
  for (const p of G.peds) {
    if (p.gone || Math.abs(p.x - cp.x) > 950 || Math.abs(p.y - cp.z) > 950) continue;
    if (p.vh || (p.cutHid && G.state === 'cut')) continue; if (p.sayT > 0 && (p.actor || !p.extra)) talk.push(p); if (p.actor || p.extra) continue;   // party guests and fans are only there with their real body
    p._gy = groundH(p.x, p.y); if (shadowNear(p.x, p._gy, p.y, 26)) L.push(p); else if (VIEW.intersectsSphere(BALL.set(_p.set(p.x, p._gy + 14, p.y), 22))) rest.push(p); }
  const nn = Math.min(L.length, MAXP);   // (those whose shadows can be seen come first)
  for (const p of L.concat(rest)) {
    if (n >= MAXP) break; const gy = p._gy, o = pose(modePose(p), p.ph, G.T, PO), sc = p.sc;
    o.head -= p.lyaw * p.lw; _e.set(0, -p.ha, 0); _q.setFromEuler(_e); _p.set(p.x, gy, p.y); _m.B.compose(_p, _q, _s.set(sc, sc, sc));
    if (o.lie) { _m.B.multiply(_m.X.makeTranslation(0, 2.2, 0)).multiply(_m.Y.makeRotationZ(-Math.PI / 2)).multiply(_m.Z.makeTranslation(0, -10, 0)); }
    seg(_m.B, 0, o.hipY + o.lift, 0, 0, 0, o.lean, _m.H);
    put(IM.hips, n, _m.H, 1, 1, p.bw);
    seg(_m.H, 0, 4.1, 0, 0, 0, 0, _m.T); put(IM.torso, n, _m.T, .78, 1, 1.12 * p.bw);
    seg(_m.H, 0, 8.9, 0, 0, o.head, 0, _m.X); put(IM.head, n, _m.X);
    seg(_m.X, -.15, .45, 0, 0, 0, 0, _m.Y); put(IM.hairS, n, _m.Y);
    if (p.long && !p.cop) { seg(_m.X, -1.5, 1.4, 0, 0, 0, 0, _m.Y); put(IM.hairL, n, _m.Y); } else put(IM.hairL, n, _m.B, 0, 0, 0);
    for (const sd of [-1, 1]) { const L = sd < 0, k = n * 2 + (L ? 0 : 1);
      seg(_m.H, 0, 6.6, sd * 2.95 * p.bw, sd * (L ? o.abL : o.abR), 0, L ? o.arL : o.arR, _m.Y); put(IM.uarm, k, _m.Y);
      seg(_m.Y, 0, -3.7, 0, 0, 0, L ? o.elL : o.elR, _m.Z); put(IM.farm, k, _m.Z);
      if (!L && (o === PO) && ['phone', 'call', 'film', 'photo'].includes(modePose(p))) { seg(_m.Z, .6, -3.4, 0, 0, 0, 0, _m.O); IM.phone.setMatrixAt(n, _m.O); }
      seg(_m.H, 0, 0, sd * 1.25, 0, 0, L ? o.thL : o.thR, _m.Y); put(IM.thigh, k, _m.Y);
      seg(_m.Y, 0, -4.6, 0, 0, 0, L ? o.knL : o.knR, _m.Z); put(IM.shin, k, _m.Z);
      seg(_m.Z, 0, -4.7, 0, 0, 0, 0, _m.O); put(IM.shoe, k, _m.O); }
    if (!['phone', 'call', 'film', 'photo'].includes(modePose(p))) IM.phone.setMatrixAt(n, _m.S.makeScale(0, 0, 0));
    // umbrella in the rain
    if (G.rain > .3 && p.umb && !STATIC.has(p.mode) && p.mode !== 'down' && p.mode !== 'run' && p.mode !== 'jog' && !p.cop) { _m.O.makeTranslation(p.x, gy + 31 * sc, p.y); IM.umb.setMatrixAt(n, _m.O); IM.stick.setMatrixAt(n, _m.O); if (p.ucol !== n) { p.ucol = n; setCol(IM.umb, n, p.ucl || (p.ucl = pick(['#ff5f57', '#2f80ed', '#ffd23f', '#111111', '#ff7eb6']))); setCol(IM.stick, n, '#333333'); } }
    else { _m.O.makeScale(0, 0, 0); IM.umb.setMatrixAt(n, _m.O); IM.stick.setMatrixAt(n, _m.O); }
    const key = p.shirt + p.pants + p.skin + p.hair + p.sleeves + p.shorts + n;
    if (p.cc !== key) { p.cc = key; const sl = p.sleeves ? p.shirt : p.skin, lg = p.shorts ? p.skin : p.pants;
      setCol(IM.torso, n, p.shirt); setCol(IM.hips, n, p.pants); setCol(IM.head, n, p.skin); setCol(IM.hairS, n, p.cop ? '#1a2140' : p.hair); setCol(IM.hairL, n, p.hair);
      for (const k of [n * 2, n * 2 + 1]) { setCol(IM.uarm, k, p.shirt); setCol(IM.farm, k, sl); setCol(IM.thigh, k, p.pants); setCol(IM.shin, k, lg); setCol(IM.shoe, k, p.cop ? '#111111' : p.shoe || (p.shoe = pick(['#f2f2f2', '#1d1d22', '#7a4a24', '#ff5f57']))); } }
    if (!o.lie) blob(p.x, p.y, gy, 9, 9, 0);
    n++;
  }
  for (const k in IM) { const m = IM[k], two = ['thigh', 'shin', 'shoe', 'uarm', 'farm'].includes(k) ? 2 : 1; m.count = n * two; m.near = nn * two; m.instanceMatrix.needsUpdate = true; if (colDirty && m.instanceColor) m.instanceColor.needsUpdate = true; }
  // dogs
  let dn = 0, ln = 0;
  for (const d of G.dogs) { if (dn >= 30 || Math.abs(d.x - cp.x) > 900 || Math.abs(d.y - cp.z) > 900) continue; const gy = groundH(d.x, d.y), s = Math.sin(d.ph);
    _e.set(0, -d.a, 0); _q.setFromEuler(_e); _p.set(d.x, gy, d.y); _m.B.compose(_p, _q, _s.set(d.sc, d.sc, d.sc));
    seg(_m.B, 0, 4.55 + Math.abs(s) * .12, 0, 0, 0, Math.sin(d.ph * 2) * .02, _m.H); DIM.body.setMatrixAt(dn, _m.H); seg(_m.H, 4.95, 3.15, 0, 0, Math.sin(G.T * .7 + d.x) * .25, -.12 + Math.sin(d.ph) * .05, _m.X); DIM.head.setMatrixAt(dn, _m.X); seg(_m.H, -4, 1, 0, 0, Math.sin(G.T * 11) * .35, .75, _m.X); DIM.tail.setMatrixAt(dn, _m.X);
    let li = 0; for (const [lx, lz, ph, b0] of [[2.35, .85, 0, .02], [2.35, -.85, Math.PI, .02], [-2.7, .8, Math.PI, -.06], [-2.7, -.8, 0, -.06]]) { const walk = G.T - (d.mvT ?? -9) < .2 ? 1 : 0; if (d.lph !== d.ph) { d.lph = d.ph; d.mvT = G.T; } seg(_m.H, lx, -.62, lz, 0, 0, b0 + Math.sin(d.ph + ph) * .5 * walk, _m.X); DIM.leg.setMatrixAt(dn * 4 + li++, _m.X); }
    if (d.hand && G.T - d.handT < .2) { _la.set(3.9, 1.9, 0).applyMatrix4(_m.H); _lb.copy(d.hand).sub(_la); const L = _lb.length(); if (L < 40) { _q.setFromUnitVectors(UPV, _lb.divideScalar(L)); _m.X.compose(_la, _q, _s.set(1, L, 1)); LEAD.setMatrixAt(ln++, _m.X); } }
    if (d.cc !== dn) { d.cc = dn; for (const k of ['body', 'head', 'tail']) setCol(DIM[k], dn, d.col); for (let l = 0; l < 4; l++) setCol(DIM.leg, dn * 4 + l, d.col); }
    blob(d.x, d.y, gy, 9, 5, d.a); dn++; }
  LEAD.count = ln; LEAD.instanceMatrix.needsUpdate = true;
  for (const k in DIM) { const m = DIM[k]; m.count = k === 'leg' ? dn * 4 : dn; m.instanceMatrix.needsUpdate = true; if (colDirty && m.instanceColor) m.instanceColor.needsUpdate = true; }
  colDirty = false;
  talk.sort((a, b) => dist(a.x, a.y, cp.x, cp.z) - dist(b.x, b.y, cp.x, cp.z)); bubbles(G.state === 'cut' ? [] : talk);
}

/* ---------- the leads: Nova and Dex ---------- */
const std = (c, o) => new THREE.MeshStandardMaterial(Object.assign({ color: c, roughness: .6 }, o || {}));
const phys = (c, o) => new THREE.MeshPhysicalMaterial(Object.assign({ color: c, roughness: .4 }, o || {}));
function lathe(pts, sx, sz) { const g = new THREE.LatheGeometry(pts.map(p => new THREE.Vector2(p[0], p[1])), 20); g.scale(sx, 1, sz); return g; }
export function buildHero(kind) {
  const N = kind === 'nova', root = new THREE.Group(), j = {}; const add = (geo, mat, par, x = 0, y = 0, z = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true; par.add(m); return m; };
  const grp = (par, x, y, z) => { const g = new THREE.Group(); g.position.set(x, y, z); par.add(g); return g; };
  const skin = std(N ? '#d99a72' : '#7d4a2f', { roughness: .5 }), pants = std(N ? '#16131c' : '#2b2f3a', { roughness: .7 }), shoes = phys(N ? '#0d0d10' : '#f4f4f4', { roughness: N ? .15 : .5, clearcoat: N ? 1 : 0 });
  const top = N ? phys('#13a57d', { roughness: .32, sheen: 1, sheenColor: new THREE.Color('#7fffd4'), sheenRoughness: .4 }) : std('#ece0c6', { roughness: .65 });
  const inner = std(N ? '#16131d' : '#9fe3cc'), hairM = phys(N ? '#bfb2a2' : '#d9b04e', { roughness: .52, sheen: .35, sheenColor: new THREE.Color(N ? '#efe4ff' : '#ffe08a') }), gold = std('#f2c14e', { metalness: 1, roughness: .25 });
  const lens = phys(N ? '#3a0c22' : '#0a4a55', { roughness: .05, metalness: .5, clearcoat: 1 }), frame = std(N ? '#ff3d55' : '#d4a43a', { metalness: N ? 0 : .9, roughness: .3 });
  root.scale.setScalar(1.07);
  j.hip = grp(root, 0, 10, 0);
  add(new THREE.SphereGeometry(2.1, 14, 10).scale(.8, .62, N ? 1.2 : 1.12), pants, j.hip);
  j.torso = grp(j.hip, 0, 0, 0);
  const tp = N ? [[0, 0], [2.0, .2], [2.15, 1.4], [1.6, 3.1], [2.0, 4.9], [2.45, 6.1], [2.2, 6.9], [1.0, 7.5], [0, 7.6]] : [[0, 0], [2.1, .2], [2.25, 1.6], [2.15, 3.3], [2.65, 5.3], [3.05, 6.4], [2.6, 7.15], [1.1, 7.6], [0, 7.7]];
  add(lathe(tp, .74, 1), inner, j.torso, 0, .4, 0);
  if (N) { add(lathe([[0, 3.6], [2.15, 3.6], [2.35, 4.8], [2.7, 6.1], [2.45, 6.95], [1.25, 7.55], [0, 7.6]], .8, 1.08), top, j.torso, 0, .4, 0); add(new THREE.TorusGeometry(1.35, .42, 8, 16).rotateX(Math.PI / 2).scale(.9, 1, 1.15), std('#0e6b52'), j.torso, 0, 7.9, 0); }
  else { const jk = add(lathe([[0, 1.2], [2.35, 1.2], [2.35, 3.3], [2.85, 5.3], [3.25, 6.4], [2.8, 7.2], [1.3, 7.65], [0, 7.7]], .78, 1.04), top, j.torso, 0, .4, 0); jk.scale.x = .8;
    add(new THREE.BoxGeometry(.4, 4.6, 1.6), inner, j.torso, 1.72, 6.0, 0); add(new THREE.TorusGeometry(1.15, .12, 6, 18).rotateX(Math.PI / 2 - .5), gold, j.torso, .55, 7.4, 0); }
  add(new THREE.CylinderGeometry(.85, .95, 1.6, 10), skin, j.torso, 0, 8.3, 0);
  j.head = grp(j.torso, 0, 10.2, 0);
  add(new THREE.SphereGeometry(2.1, 18, 14).scale(1, 1.13, .95), skin, j.head);
  add(new THREE.BoxGeometry(.35, .38, 1.4), std(N ? '#b8233f' : '#4a2616'), j.head, 1.95, -1.15, 0);
  // sunglasses
  if (N) { for (const s of [-1, 1]) { const l = add(new THREE.SphereGeometry(.78, 10, 8).scale(.3, .7, 1.05), lens, j.head, 1.92, .35, s * .9); l.rotation.x = s * .25; add(new THREE.BoxGeometry(.3, .3, .5), frame, j.head, 1.9, .9, s * 1.55); } add(new THREE.BoxGeometry(.25, .22, 3.2), frame, j.head, 1.98, .55, 0); }
  else { for (const s of [-1, 1]) { add(new THREE.CylinderGeometry(.72, .72, .2, 14).rotateZ(Math.PI / 2), lens, j.head, 1.98, .35, s * .88); add(new THREE.TorusGeometry(.74, .1, 6, 16).rotateY(Math.PI / 2), frame, j.head, 2.02, .35, s * .88); } add(new THREE.BoxGeometry(.15, .15, .5), frame, j.head, 2.02, .45, 0); }
  // hair
  if (N) { add(new THREE.SphereGeometry(2.3, 18, 12, 0, TAU, 0, Math.PI * .6), hairM, j.head, -.1, .3, 0); add(cap(1.0, 6.2).scale(.7, 1, 1.55), hairM, j.head, -1.45, -2.6, 0);
    for (const s of [-1, 1]) add(cap(.6, 5).scale(.8, 1, 1), hairM, j.head, .35, -1.9, s * 1.95); add(new THREE.SphereGeometry(1.2, 10, 8).scale(1.2, .6, 1.2), hairM, j.head, .9, 1.55, -.7);
    for (const s of [-1, 1]) add(new THREE.TorusGeometry(.5, .1, 6, 14).rotateX(Math.PI / 2 * 0).rotateY(Math.PI / 2), gold, j.head, .2, -1.45, s * 2.05); }
  else { add(new THREE.SphereGeometry(2.25, 16, 10, 0, TAU, 0, Math.PI * .62), std('#241712', { roughness: .9 }), j.head, -.05, .05, 0);
    for (let k = 0; k < 9; k++) add(new THREE.SphereGeometry(.85, 8, 6), hairM, j.head, -.9 + (k % 3) * .9 + .2, 1.85 + (k > 5 ? .25 : 0), -1 + Math.floor(k / 3) * 1); add(new THREE.SphereGeometry(1, 8, 6).scale(1.3, .8, 1.4), hairM, j.head, 1.15, 2.05, 0);
    add(new THREE.SphereGeometry(.22, 6, 5), gold, j.head, .1, -.6, -2.05); }
  // arms
  for (const s of [-1, 1]) { const L = s < 0; const sh = grp(j.torso, 0, 6.9, s * (N ? 2.75 : 3.15)); add(cap(N ? .74 : .86, 2.7).translate(0, -1.9, 0), top, sh); const el = grp(sh, 0, -3.75, 0);
    add(cap(N ? .64 : .74, 2.4).translate(0, -1.8, 0), top, el); add(new THREE.SphereGeometry(N ? .72 : .82, 10, 8), skin, el, 0, -3.65, 0); j[L ? 'shL' : 'shR'] = sh; j[L ? 'elL' : 'elR'] = el; }
  // legs
  for (const s of [-1, 1]) { const L = s < 0; const th = grp(j.hip, 0, 0, s * 1.2); add(cap(N ? 1.08 : 1.2, 3.4).translate(0, -2.3, 0), pants, th); const kn = grp(th, 0, -4.6, 0);
    add(cap(N ? .9 : 1, 3.6).translate(0, -2.4, 0), N ? shoes : pants, kn); const an = grp(kn, 0, -4.7, 0);
    if (N) { add(new THREE.BoxGeometry(2.6, .9, 1.6).translate(.7, -.2, 0), shoes, an); add(new THREE.BoxGeometry(.4, 1.1, .5), shoes, an, -.4, -.65, 0); } else add(new THREE.BoxGeometry(3.1, 1.2, 2).translate(.6, -.35, 0), shoes, an);
    j[L ? 'thL' : 'thR'] = th; j[L ? 'knL' : 'knR'] = kn; }
  root.userData.j = j; root.visible = false; scene.add(root); return root;
}
export const HEROES = [buildHero('nova'), buildHero('dex')];
export function poseHero(g, x, y, a, mode, ph, gyOff) {
  const j = g.userData.j, o = pose(mode, ph, G.T, PO), gy = groundH(x, y) + (gyOff || 0);
  g.position.set(x, gy + (o.lie ? 2.4 : 0), y); g.rotation.set(0, -a, o.lie ? -Math.PI / 2 : 0); if (o.lie) g.position.y += 0;
  j.hip.position.y = o.hipY + o.lift; j.torso.rotation.z = o.lean; j.head.rotation.y = o.head;
  j.shL.rotation.set(-o.abL, 0, o.arL); j.shR.rotation.set(o.abR, 0, o.arR); j.elL.rotation.z = o.elL; j.elR.rotation.z = o.elR;
  j.thL.rotation.z = o.thL; j.thR.rotation.z = o.thR; j.knL.rotation.z = o.knL; j.knR.rotation.z = o.knR;
  if (!o.lie) blob(x, y, gy, 10, 10, 0);
}
export const streetDebug = { slots: () => JSON.stringify([...buskSlots, ...audSlots].map(s => [s.kind, Math.round(s.x), Math.round(s.y), s.occ ? s.occ.mode + (s.occ.gone ? '/gone' : '') + (G.peds.includes(s.occ) ? '/in' : '/OUT') + '@' + Math.round(s.occ.x) + ',' + Math.round(s.occ.y) : null, slotWanted(s)])), quarrel: () => evQuarrel(), stop: () => evStop(), snatch: () => evSnatch(), fender: () => evFender() };
