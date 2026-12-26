// Port Solana: more building blocks for story missions (chapter 3 onwards). See blocks.js for the first set.
// listen: overhear a conversation · wreck: ram a car off the road · escort: bring somebody through · carry: move boxes
import * as THREE from 'three';
import { G, player, ez, ppos, dist, clamp, rnd, pick, clear, groundH, TAU } from './core.js';
import { scene, tint, mergeGeometries } from './gfx.js';
import { nearestRoad } from './city.js';
import { BL, THINGS, VEH, veh, cast, put, hunter, ambush, routePath, driveAlong } from './blocks.js';
import { makePed, say } from './people.js';
import { subtitle, big } from './game.js';
import { sfx } from './audio.js';

/* ---------- things people hold: a moving box, a tray with glasses, a flag ---------- */
const col = h => { const c = new THREE.Color(h); return [c.r, c.g, c.b]; }, stuff = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .8 });
const bx = (l, h, w, x, y, z, c) => { const g = new THREE.BoxGeometry(l, h, w); g.translate(x, y, z); return tint(g, col(c)); }, cy = (r, h, x, y, z, c, r2) => { const g = new THREE.CylinderGeometry(r2 ?? r, r, h, 10); g.translate(x, y, z); return tint(g, col(c)); };
const make = L => { const m = new THREE.Mesh(mergeGeometries(L), stuff); m.castShadow = true; m.visible = false; m.frustumCulled = false; scene.add(m); return m; };
const KINDS = {
  box: () => [bx(5, 4.6, 6, 0, 0, 0, '#b98d5a'), bx(5.06, .12, 1.1, 0, 2.28, 0, '#d9c69a'), bx(.1, 1.2, 1.12, 2.5, 1.7, 0, '#d9c69a'), bx(2.2, .9, .08, 0, .2, 3.01, '#8a6238')],
  cookie: () => [cy(1.5, .55, 0, 0, 0, '#c98a4a'), cy(1.42, .1, 0, .3, 0, '#d9a05c'), ...[[.6, .3], [-.5, .5], [.1, -.7], [-.7, -.3]].map(([x, z]) => cy(.24, .2, x, .38, z, '#4a2412'))],
  envelope: () => [bx(4.4, .35, 2.6, 0, 0, 0, '#f2ead6'), bx(1, .1, 1, 1.4, .2, -.5, '#c8465a')], stick: () => [bx(2.6, .5, 1, 0, 0, 0, '#22262a'), bx(.8, .3, .8, 1.6, 0, 0, '#c9d0d6')], mat: () => [cy(1.9, .22, 0, 0, 0, '#f3ecd9'), cy(1.5, .05, 0, .13, 0, '#c8465a')],
  // one drink on a small tray (chapter 4: a shift behind the bar)
  d_beer: () => [cy(2.5, .18, 0, 0, 0, '#3a3f45'), cy(.95, 3, 0, 1.6, 0, '#e8a92e', 1.05), cy(1.06, .8, 0, 3.4, 0, '#fff6e0', 1.12)],
  d_wine: () => [cy(2.5, .18, 0, 0, 0, '#3a3f45'), cy(.8, .12, 0, .2, 0, '#dfe8ee'), cy(.14, 1.7, 0, 1.1, 0, '#dfe8ee'), cy(.7, 1.6, 0, 2.7, 0, '#7a1030', 1)],
  d_cola: () => [cy(2.5, .18, 0, 0, 0, '#3a3f45'), cy(.8, 3.4, 0, 1.8, 0, '#3a1a12', .98), cy(.1, 4.6, .3, 2.9, 0, '#e2354f')],
  d_rapido: () => [cy(2.5, .18, 0, 0, 0, '#3a3f45'), cy(.14, 1.5, 0, 1, 0, '#dfe8ee'), cy(.5, 2.4, 0, 2.9, 0, '#ffb02e', 1.4), cy(.55, .5, .9, 4.1, 0, '#e2354f'), cy(.09, 2.8, -.5, 4.6, 0, '#3f8a45')],
  can: () => [cy(2.5, 5, 0, 2.5, 0, '#3f8a5a', 2.2), cy(2.25, .5, 0, 5, 0, '#2f6b4a'), (() => { const g = new THREE.CylinderGeometry(.28, .5, 6.2, 8); g.rotateZ(-.95); g.translate(4.6, 4.2, 0); return tint(g, col('#3f8a5a')); })(), (() => { const g = new THREE.CylinderGeometry(1.1, .4, .9, 10); g.rotateZ(-.95); g.translate(7.1, 6, 0); return tint(g, col('#2f6b4a')); })(), (() => { const g = new THREE.TorusGeometry(2.1, .28, 6, 14, Math.PI * 1.15); g.rotateZ(1.1); g.translate(-1.5, 4.2, 0); return tint(g, col('#2f6b4a')); })()],
  // a cart wheel that has become a flower bed
  wheel: () => { const W = '#7a5230', L = [cy(5.6, 4.2, 0, 2.1, 0, '#8b8f92', 6.2), cy(5.7, .5, 0, 4.4, 0, '#3b2a1c')], up = (g, c) => { g.rotateX(Math.PI / 2); g.translate(0, 5, 0); L.push(tint(g, col(c))); }; up(new THREE.TorusGeometry(6.3, .55, 6, 26), W); up(new THREE.TorusGeometry(1.1, .5, 6, 12), W); for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4, g = new THREE.CylinderGeometry(.28, .28, 5.2, 6); g.rotateZ(Math.PI / 2); g.translate(3.6, 5, 0); g.rotateY(a); L.push(tint(g, col(W))); const b = a + .39, x = Math.cos(b) * 3.7, z = Math.sin(b) * 3.7, h = 7.6 + (i % 3) * .7; L.push(cy(.1, 3.4, x, h - 1.8, z, '#4a7a3a')); const q = new THREE.SphereGeometry(.85, 8, 6); q.translate(x, h, z); L.push(tint(q, col(['#e2354f', '#ffb02e', '#f4efe0'][i % 3]))); } return L; },
  // the paper umbrella out of a cocktail, and the wiper that holds it
  umb: () => { const L = [cy(.06, 2.7, 0, 1.35, 0, '#d8b483'), cy(.12, .3, 0, 2.75, 0, '#e2354f')], q = (r, w) => [Math.cos(w) * r, 2.72 - r * .46, Math.sin(w) * r]; for (let i = 0; i < 8; i++) { const a = i * TAU / 8, b = a + TAU / 8, Y = i % 2 ? '#ffd23f' : '#ffc021'; for (const [r0, r1, c] of [[0, .72, Y], [.72, .98, '#e2354f'], [.98, 1.35, Y]]) { const g = new THREE.BufferGeometry(), A = q(r0, a), B = q(r0, b), C = q(r1, b), D = q(r1, a); g.setAttribute('position', new THREE.Float32BufferAttribute([A, C, B, A, D, C, A, B, C, A, C, D].flat(), 3)); g.computeVertexNormals(); L.push(tint(g, col(c))); } } return L; },
  wiper: () => [bx(9.5, .22, .3, 0, .2, 0, '#141618'), bx(.24, .3, 3.4, -1.2, .25, 1.7, '#1c1f22')],
  papers: () => [bx(4.2, 3.4, 5.6, 0, 0, 0, '#e9e6dc'), bx(4.3, 3.5, .7, 0, 0, 0, '#3a4a5a'), bx(2.9, .2, 4.2, -.4, 1.75, 0, '#2b2b2b')],
  bags: () => [[0, 0, 3.2], [5.4, 1.6, 2.7]].map(([x, z, r]) => { const g = new THREE.IcosahedronGeometry(r, 1); g.scale(1, .92, .9); g.translate(x, r * .8, z); return tint(g, col('#1d2024')); }).concat([[0, 0, 5.9], [5.4, 1.6, 5]].map(([x, z, y]) => { const g = new THREE.ConeGeometry(.9, 1.6, 6); g.rotateX(Math.PI); g.translate(x, y, z); return tint(g.toNonIndexed(), col('#2b2f35')); })),
  tray: () => [cy(2.9, .18, 0, 0, 0, '#aeb6bd'), cy(3, .1, 0, .12, 0, '#c9d0d6'), ...[[1.2, 0], [-1, .9], [-.4, -1.3], [.7, 1.6]].map(([x, z]) => cy(.3, 1.7, x, 1, z, '#f0d98a', .48))],
};
const POOL = {}; let used = {};
export function thing(kind, x, h, y, a = 0) { const L = POOL[kind] || (POOL[kind] = []), i = used[kind] = (used[kind] ?? -1) + 1, m = L[i] || (L[i] = make(KINDS[kind]())); m.visible = true; m.scale.setScalar(1); m.position.set(x, h, y); m.rotation.set(0, -a, 0); return m; }
// a spot on the bodywork of a car, f in front of its middle, s to its right: where it is, and which way it faces
const _ray = new THREE.Raycaster(), _nm = new THREE.Matrix3();
export function onBody(v, f, s) { const c = Math.cos(v.a), k = Math.sin(v.a), x = v.x + c * f - k * s, y = v.y + k * f + c * s; v.mesh.updateWorldMatrix(true, true); _ray.set(new THREE.Vector3(x, 400, y), new THREE.Vector3(0, -1, 0)); const q = _ray.intersectObject(v.mesh, true)[0]; return { x, y, h: q ? q.point.y : groundH(x, y) + 13, n: q && q.face ? q.face.normal.clone().applyMatrix3(_nm.getNormalMatrix(q.object.matrixWorld)).normalize() : new THREE.Vector3(0, 1, 0) }; }
export function thingsClear() { for (const k in POOL) for (const m of POOL[k]) m.visible = false; used = {}; }
THINGS.put = thing; THINGS.clear = thingsClear;
// what is carried on a flat hand instead of between two
export const handFlat = k => k === 'tray' || k.startsWith('d_');
// carried by the hero: a first guess here, then syncHeroes (game.js) puts it between the hands
export const inHands = kind => { if (player.mode === 'foot') G.carry = { kind, t: G.T, m: thing(kind, player.x + Math.cos(player.a) * 6.4, groundH(player.x, player.y) + (handFlat(kind) ? 13.4 : 11.6), player.y + Math.sin(player.a) * 6.4, player.a) }; };

// football fans with flags: [x, y, half width, half depth, how many]
const FANS = []; const FANM = ['Male_Adult_18', 'Female_Adult_09', 'Sports_Male_03', 'Female_Adult_15', 'Male_Adult_06'];
export function fans(areas) { FANS.length = 0; let n = 0; for (const [x, y, w, h, c] of areas) for (let i = 0; i < c; i++) { const q = clear({ x: x + rnd(-w, w), y: y + rnd(-h, h) }, 5), p = put('fan' + n, q.x, q.y, rnd(0, TAU), pick(['dance', 'dance', 'idle', 'talk']), { n: 'Fan', m: FANM[n % FANM.length], shirt: '#ffd400' }); p.extra = true; p.rest = p.pm; p.flag = n % 3 !== 2; FANS.push(p); n++; } }
export function fansTick() { if (!FANS.length) return; for (let i = FANS.length - 1; i >= 0; i--) if (FANS[i].gone) FANS.splice(i, 1); if (FANS.length && Math.random() < .012) say(pick(FANS), pick(['OLÉ!', 'Come ooon!', 'Yellow! Yellow!', 'That was never offside!', 'Sing louder!']), true); }

/* ---------- people around a scene who are not part of it ---------- */
const GUESTS = ['Business_Male_01', 'Business_Female_01', 'Business_Male_02', 'Business_Female_03'];
export function extras(tag, spots, o = {}) { return spots.map((s, i) => { const p = put(tag + i, s.x, s.y, s.a ?? rnd(0, TAU), s.pm || pick(o.pm || ['idle', 'talk']), { n: o.n || 'Guest', m: (o.m || GUESTS)[i % (o.m || GUESTS).length] }); p.extra = true; p.rest = p.pm; return p; }); }

const inCar = () => player.mode === 'car' && player.car, spd = () => inCar() ? Math.hypot(player.car.vx, player.car.vy) : 0;
const near = (a, b, r) => dist(a.x, a.y, b.x, b.y) < r;

Object.assign(BL, {
  /* stand near people long enough to hear them, but keep moving: whoever stands still is listening */
  listen: {
    enter(st, M) { M.gr = st.groups.map(g => ({ i: 0, t: .4, done: false })); M.sus = 0; M.still = 0; M.at = -1; if (st.on2) st.on2(M); },
    tick(st, M, dt) {
      const foot = player.mode === 'foot', R = st.R || 64; M.at = -1; let bad = 0; if (st.hold) { thingsClear(); inHands(st.hold); }
      st.groups.forEach((g, i) => { const s = M.gr[i], P = g.who.map(cast).filter(Boolean); if (!P.length) return; const x = P.reduce((a, p) => a + p.x, 0) / P.length, y = P.reduce((a, p) => a + p.y, 0) / P.length, d = dist(player.x, player.y, x, y); g.x = x; g.y = y;
        if (!foot || d > R) return; if (M.at < 0 || !s.done) M.at = i; if (d < 20) bad += .6; if (player.moving && player.run) bad += .3;
        if (s.done) return; s.t -= dt; if (s.t <= 0) { const l = g.lines[s.i]; if (!l) { s.done = true; sfx('chime'); return; } const D = Math.max(2.5, l[1].length * .062); subtitle(l[0], l[1], D); P.forEach((p, k) => { p.pm = k === s.i % P.length ? 'talk' : 'idle'; }); s.i++; s.t = D + .25; } });
      M.still = M.at >= 0 && !player.moving ? M.still + dt : Math.max(0, M.still - dt * 3.5); if (M.still > 2.2) bad += .42;
      M.sus = clamp(M.sus + (bad ? bad * ez(.2) : -.3) * dt, 0, 1); if (M.sus >= 1) return st.seen || 'They noticed you listening';
      if (M.gr.every(s => s.done)) return true;
    },
    leave() { thingsClear(); },
    targets(st, M) { return st.groups.map((g, i) => ({ x: g.x, y: g.y, col: '#ffd23f', lab: '?', r: st.R || 64, i })).filter(t => t.x !== undefined && !(M.gr && M.gr[t.i].done)); },
    hud(st, M) { const n = M.gr.filter(s => s.done).length, s = M.at >= 0 ? M.gr[M.at] : null; return { txt: `${st.l} ${n} of ${st.groups.length}${M.still > 1.3 ? '. Keep moving!' : s && !s.done ? '. Listening' : ''}`, bar: M.sus > .03 ? { l: 'They are looking at you', f: M.sus, c: '#ff6b5b' } : s && !s.done ? { l: 'Listening', f: s.i / st.groups[M.at].lines.length, c: '#7ee08a' } : null }; }
  },
  /* a car that has to be stopped: hit it hard, a few times */
  wreck: {
    enter(st, M) {
      const c = VEH[st.car]; if (!c) return; M.hits = 0; M.need = st.hits || 3; M.ht = -9; M.away = 0; c.locked = true; c.driver = 'story'; c.keep = true; c.pi = 0; c.stay = false; c.there = false; c.maxhp = c.hp = 400; M.h0 = 400;
      const to = typeof st.to === 'function' ? st.to() : st.to, far = () => { for (let k = 0; k < 12; k++) { const a = Math.random() * TAU, r = nearestRoad(c.x + Math.cos(a) * 9000, c.y + Math.sin(a) * 9000, 900, e => e.drive && e.cls <= 3); if (r) { const P = routePath(c.x, c.y, c.x + Math.cos(a) * 9000, c.y + Math.sin(a) * 9000); if (P && P.len > 3000) return P; } } return null; };
      let P = to ? routePath(c.x, c.y, to.x, to.y) : far(); M.P = P;
      c.brain = (c, dt) => { if (c.stay || !P) { c.inp.t = 0; c.inp.b = 1; c.inp.s = 0; if (!P && !c.stay && !to) { P = far(); c.pi = 0; } return; } const q = ppos(), d = dist(c.x, c.y, q.x, q.y); if (driveAlong(c, dt, P, (st.v || 245) * ez(.05) * (d > 800 ? .66 : d < 130 ? 1.04 : 1), { grip: 170, care: 1 })) { if (to) { c.there = true; c.stay = true; } else { P = far(); c.pi = 0; } } };
      c.onHit = imp => { if (imp < 62 || G.T - M.ht < .8 || c.stay) return; M.ht = G.T; M.hits++; sfx('hit'); if (M.hits < M.need) big(`HIT ${M.hits} OF ${M.need}`, '', '#ff9f1c', .9); if (st.cry && Math.random() < .8) { const l = pick(st.cry); subtitle(l[0], l[1], 2.6); } };
    },
    tick(st, M, dt) {
      const c = VEH[st.car]; if (!c || c.gone) return 'They got away'; const q = ppos(), d = dist(q.x, q.y, c.x, c.y);
      if (c.hp < M.h0 - 5 && !(G.T - M.ht < .9)) { M.shot = (M.shot || 0) + (M.h0 - c.hp); if (M.shot > 60) { M.shot = 0; M.hits++; M.ht = G.T; } } c.hp = M.h0 = Math.max(60, 400 * (1 - M.hits / M.need * .8)); c.fire = 0; c.dead = false;   // bullets count too, but nobody burns
      if (M.hits >= M.need) { c.stay = true; c.hp = 70; c.vx *= .3; c.vy *= .3; big('STOPPED', '', '#7ee08a', 1.2); return true; }
      if (c.there) return st.late || 'You were too late'; M.away = d > (st.far || 1700) ? M.away + dt : 0; if (M.away > 9 * ez(-.3)) return 'They got away';
    },
    leave(st) { const c = VEH[st.car]; if (c) c.onHit = null; },
    targets(st) { const c = VEH[st.car]; return c ? [{ x: c.x, y: c.y, col: '#ff5f57', lab: '!', r: 22 }] : []; },
    hud(st, M) { const c = VEH[st.car], L = M.P && c && (typeof st.to === 'object' || typeof st.to === 'function') ? clamp((c.ps || 0) / M.P.len, 0, 1) : 0; return { txt: `${st.l}. Hit ${Math.min(M.hits, M.need)} of ${M.need}`, bar: L > .02 ? { l: st.where || 'On its way', f: L, c: L > .7 ? '#ff6b5b' : '#ff9f1c' } : null }; }
  },
  /* somebody else drives, you keep them safe */
  escort: {
    enter(st, M) {
      const c = VEH[st.car]; if (!c) return; c.locked = true; c.driver = 'story'; c.keep = true; c.pi = 0; c.maxhp = c.hp = (st.hp || 170) * ez(-.25); c.there = false; c.stay = false; M.wv = 0; M.alone = 0; const P = M.P = routePath(c.x, c.y, st.to.x, st.to.y);
      c.brain = (c, dt) => { if (!P || c.stay) { c.inp.t = 0; c.inp.b = 1; c.inp.s = 0; return; } const q = ppos(), d = dist(c.x, c.y, q.x, q.y); if (driveAlong(c, dt, P, (st.v || 175) * (d > 900 ? .15 : d > 520 ? .5 : 1), { grip: 130, care: 1 })) { c.there = true; c.stay = true; } };
    },
    tick(st, M, dt) {
      const c = VEH[st.car]; if (!c || c.gone) return 'You lost them'; const f = M.P ? clamp((c.ps || 0) / M.P.len, 0, 1) : 0, q = ppos(), d = dist(q.x, q.y, c.x, c.y); M.f = f; c.fire = 0; c.dead = false;
      const W = st.foes && st.foes[M.wv]; if (W && f >= W.at) { M.wv++; for (let i = 0; i < W.n; i++) { const s = ambush(c, 420, 760); if (!s) continue; const h = veh(`hunt${M.wv}${i}`, W.type || (i % 2 ? 'pickup' : 'van'), s.x, s.y, s.a, W.col || '#c8641e', st.foe || 'The Kessels'); h.maxhp = h.hp = W.hp || 110; hunter(h, { v: W.v || 300, q: () => VEH[st.car] || ppos() }); } big('THEY ARE COMING', st.cry ? pick(st.cry) : '', '#ff9f1c', 1.6); sfx('alert'); }
      if (c.hp <= 0) { c.hp = 5; c.stay = true; if (st.soft) { st.soft(M); return true; } return st.lost || 'You could not keep them safe'; }
      if (c.there) return true; M.alone = d > 1500 ? M.alone + dt : 0; if (M.alone > 12) return 'You left them alone';
    },
    leave(st) { },
    targets(st) { const c = VEH[st.car], v = VEH.V; if (player.mode === 'foot' && v && !v.gone && dist(v.x, v.y, player.x, player.y) < 700) return [{ x: v.x, y: v.y, col: '#ffd23f', lab: '!', r: 24 }, { x: c.x, y: c.y, col: '#5be37d', lab: st.lab || 'H', r: 24 }]; return c ? [{ x: c.x, y: c.y, col: '#5be37d', lab: st.lab || 'H', r: 24 }, { x: st.to.x, y: st.to.y, col: '#ffd23f', lab: '!', r: 40, dot: 1 }] : []; },
    hud(st, M) { const c = VEH[st.car]; return { txt: player.mode === 'foot' ? `${st.l}. Get in a car first` : st.l, bar: c ? { l: st.name || c.name, f: clamp(c.hp / c.maxhp, 0, 1), c: c.hp < c.maxhp * .35 ? '#ff6b5b' : '#7ee08a' } : null }; }
  },
  /* pick things up and put them somewhere, one at a time. Your partner carries too */
  carry: {
    enter(st, M) { M.items = (typeof st.items === 'function' ? st.items() : st.items).map(p => ({ ...clear({ x: p.x, y: p.y }, 5), got: false })); M.has = null; M.n = 0; M.palT = st.pal || 15; },
    tick(st, M, dt) {
      const to = typeof st.to === 'function' ? st.to() : st.to, foot = player.mode === 'foot', K = st.kind || 'box'; M.to = to; thingsClear(); G.load = !!M.has;
      for (const p of M.items) if (!p.got) thing(K, p.x, groundH(p.x, p.y) + (K === 'box' ? 2.35 : 1.8), p.y, p.x * .37); if (M.has) inHands(K); for (let i = 0; i < Math.min(M.n, 6); i++) thing(K, to.x + (i % 3 - 1) * 9, groundH(to.x, to.y) + (K === 'box' ? 2.35 : 1.8) + (i / 3 | 0) * (K === 'box' ? 4.7 : 3.7), to.y + 2, 0);
      if (foot && !M.has) { const p = M.items.find(p => !p.got && near(p, player, 15)); if (p) { p.got = true; M.has = p; sfx('step'); if (st.say && Math.random() < .7) { const l = pick(st.say); subtitle(l[0], l[1], 3); } } }
      else if (foot && M.has && near(to, player, st.r || 26)) { M.has = null; M.n++; sfx('chime'); }
      if ((M.palT -= dt) <= 0) { const p = M.items.find(p => !p.got); if (p) { p.got = true; M.n++; sfx('step'); } M.palT = st.pal || 15; }
      if (M.n >= M.items.length) return true;
    },
    leave() { thingsClear(); G.load = false; },
    targets(st, M) { if (!M.items) return []; if (M.has) return [{ x: M.to.x, y: M.to.y, col: '#ffd23f', lab: '!', r: st.r || 26 }]; const q = ppos(); return M.items.filter(p => !p.got).sort((a, b) => dist(a.x, a.y, q.x, q.y) - dist(b.x, b.y, q.x, q.y)).map(p => ({ x: p.x, y: p.y, col: '#4cc9ff', lab: '', r: 12 })); },
    hud(st, M) { return { txt: `${player.mode === 'car' ? 'Get out and carry. ' : ''}${M.has ? st.l2 || 'Put it in the van' : st.l}. ${M.n} of ${M.items.length}` }; }
  },
});

// officers who noticed you stop being part of the scene and become real police
export function realCops(M) { for (const p of M.gs || []) { if (p.gone) continue; const o = makePed(p.x, p.y, { cop: true, mode: 'cop', shirt: '#22305a', pants: '#1a2140', hair: '#141826', long: false }); say(o, pick(['Halt! Polizei!', 'There! At the back!', 'Stop right there!'])); G.peds.push(o); p.foe = false; p.gone = true; } }
