// Port Solana: the third set of building blocks for story missions (chapter 4 onwards). See blocks.js for how a step works.
//   any: several places in any order · deliver: something fresh, by car · shadow: follow somebody on foot who looks round
//   mic: point a microphone at whoever talks · plant: do something while nobody looks · tune: find a call on the radio
//   serve: a shift behind the bar · crane: the magnet in the scrap hall · climb / flee: the stairs of the tower, up and down
//   ride: the chairlift · push: a flight case through a full club · shake: lose three patrol cars with a trick
import * as THREE from 'three';
import { G, player, ez, camS, ppos, dist, clamp, lerp, angDiff, rnd, pick, pushOut, groundH, TAU, INN } from './core.js';
import { WN, linePt, nearestWalk, nearestRoad, lanePt } from './city.js';
import { scene, camera, tint, mergeGeometries } from './gfx.js';
import { BL, WHO, CAST, VEH, cast, put, away, veh, dropVeh, hunter, setBtn, walkTo, ambush } from './blocks.js';
import { thing, thingsClear, inHands } from './blocks2.js';
import { say } from './people.js';
import { sight } from './crime.js';
import { subtitle, big, letGo, me, exitCar } from './game.js';
import { sfx } from './audio.js';
import { ROOMS } from './rooms.js';
import { BAR, HALLP, STAIR } from './sets2.js';
import { LIFT, RIDE, DECK, WIDE, chairS, liftAt, seatH, BARH } from './park.js';
import { C as PAL, moment } from './love.js';
import { hooks } from './story.js';

export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }, name = w => WHO[w] ? WHO[w].n : w === 'M' ? me().name : w === 'P' ? hooks.pal() : w === 'B' ? 'Mae' : w === 'J' ? 'Juan' : w === 'C' ? 'Pia' : w;
const val = v => typeof v === 'function' ? v() : v; export const line = (w, t, d) => { t = t.replace(/\{P\}/g, hooks.pal()).replace(/\{M\}/g, me().name); subtitle(name(w), t, d || Math.max(2.4, t.length * .06)); };

/* ---------- a small picture on the screen: the radio dial, the drinks people ordered, who is ahead on the stairs ---------- */
const MG = document.querySelector('#mg'), mc = MG.getContext('2d'); let mgT = 0;
export function mg(dt, w, h, draw, side) { mgT -= dt; if (mgT > 0 && !MG.classList.contains('hide')) return; mgT = 1 / 24; MG.classList.remove('hide'); MG.classList.toggle('side', !!side); document.body.classList.toggle('mgon', !side); const r = Math.min(window.devicePixelRatio || 1, 2); if (MG.width !== Math.round(w * r) || MG.height !== Math.round(h * r)) { MG.width = Math.round(w * r); MG.height = Math.round(h * r); MG.style.width = w + 'px'; MG.style.height = h + 'px'; } mc.setTransform(r, 0, 0, r, 0, 0); mc.clearRect(0, 0, w, h); mc.lineJoin = mc.lineCap = 'round'; draw(mc, w, h); }
export const mgOff = () => { MG.classList.add('hide'); document.body.classList.remove('mgon'); };
export const card = (c, x, y, w, h, col = 'rgba(16,23,28,.86)', r = 12) => { c.fillStyle = col; c.beginPath(); c.roundRect(x, y, w, h, r); c.fill(); }, txt = (c, t, x, y, s, col = '#fff', al = 'left', wt = 800) => { c.font = `${wt} ${s}px Outfit,sans-serif`; c.fillStyle = col; c.textAlign = al; c.textBaseline = 'middle'; c.fillText(t, x, y); };
export const bar = (c, x, y, w, h, f, col) => { c.fillStyle = 'rgba(255,255,255,.18)'; c.beginPath(); c.roundRect(x, y, w, h, h / 2); c.fill(); if (f > .01) { c.fillStyle = col; c.beginPath(); c.roundRect(x, y, Math.max(h, w * clamp(f, 0, 1)), h, h / 2); c.fill(); } };
// words you only half hear
const NOISE = '#%&~*=/+?'; const fuzz = (s, k) => k > .82 ? s : [...s].map(c => c === ' ' || Math.random() < k * k ? c : NOISE[Math.random() * NOISE.length | 0]).join('');

/* ---------- a way on foot along the pavements ---------- */
export function walkPath(x0, y0, x1, y1) {
  const ok = e => e.kind !== 3 && e.len > .5, A = nearestWalk(x0, y0, 500, ok), B = nearestWalk(x1, y1, 500, ok); if (!A || !B) return null; const id = new Map(), open = [], done = new Set(), key = n => id.get(n) ?? (id.set(n, id.size), id.size - 1), at = i => WN[i], H = i => dist(at(i).x, at(i).y, x1, y1);
  const from = new Map(), g = new Map(), push = (n, c, prev, e, dir) => { if (done.has(n) || (g.has(n) && g.get(n) <= c)) return; g.set(n, c); from.set(n, { prev, e, dir }); open.push([c + H(n), n]); }; push(A.e.a, A.s, null, A.e, -1); push(A.e.b, A.e.len - A.s, null, A.e, 1); let end = null;
  for (let k = 0; k < 6000 && open.length; k++) { let bi = 0; for (let i = 1; i < open.length; i++) if (open[i][0] < open[bi][0]) bi = i; const [, n] = open.splice(bi, 1)[0]; if (done.has(n)) continue; done.add(n); if (n === B.e.a || n === B.e.b) { end = n; break; } for (const o of at(n).adj) if (ok(o.e)) push(o.dir > 0 ? o.e.b : o.e.a, g.get(n) + o.e.len, n, o.e, o.dir); } void key;
  const legs = []; if (A.e === B.e) legs.push([A.e, A.s, B.s]); else { if (end === null) return null; const R = []; for (let n = end; n !== null;) { const f = from.get(n); R.push(f); n = f.prev; } R.reverse(); R.forEach((f, i) => legs.push(i ? [f.e, f.dir > 0 ? 0 : f.e.len, f.dir > 0 ? f.e.len : 0] : [f.e, A.s, f.dir > 0 ? f.e.len : 0])); legs.push([B.e, end === B.e.a ? 0 : B.e.len, B.s]); }
  const p = []; for (const [e, s0, s1] of legs) { const n = Math.max(1, Math.ceil(Math.abs(s1 - s0) / 14)); for (let i = 0; i <= n; i++) { const q = linePt(e, clamp(s0 + (s1 - s0) * i / n, 0, e.len), 0, []); const l = p[p.length - 1]; if (!l || dist(l[0], l[1], q[0], q[1]) > 5) p.push([q[0], q[1]]); } } p.push([x1, y1]);
  for (const q of p) { const r = pushOut(q[0], q[1], 6); if (r) { q[0] += r[0]; q[1] += r[1]; } } const cum = [0]; for (let i = 1; i < p.length; i++) cum.push(cum[i - 1] + dist(p[i][0], p[i][1], p[i - 1][0], p[i - 1][1])); return { p, cum, len: cum[cum.length - 1] };
}
const onPath = (P, s) => { let i = 1; while (i < P.p.length - 1 && P.cum[i] < s) i++; const a = P.p[i - 1], b = P.p[i], l = P.cum[i] - P.cum[i - 1] || 1, t = clamp((s - P.cum[i - 1]) / l, 0, 1); return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), Math.atan2(b[1] - a[1], b[0] - a[0])]; };

/* ---------- at the handrail up on the tower ----------
   Both of you lean on it and look out (rail: which way), the camera drifts round behind you, and the evening goes by faster (sun: from, to). */
function atRail(st, M) {
  const z = DECK, R = WIDE - 2.4, a0 = st.rail, hand = () => ({ p: new THREE.Vector3(), w: [1, 0, 0], k: [0, .45, .9] }), act = () => { const o = { pose: 'rail', ph: 0, w: 1, quick: .5, hands: { R: hand(), L: hand() } }; o.hands.L.w = [-1, 0, 0]; return o; };
  const lean = (q, P, a) => { q.x = z.x + Math.cos(a) * (R - 6); q.y = z.y + Math.sin(a) * (R - 6); q.a = P.a = a; const h = z.floor(q.x, q.y) + 16.4; for (const [k, s] of [['R', 3.1], ['L', -3.1]]) P.act.hands[k].p.set(z.x + Math.cos(a + s / R) * R, h, z.y + Math.sin(a + s / R) * R); };
  const A = G.pose = { mode: 'idle', act: act() }, B = G.pose2 = { mode: 'idle', act: act() }; let k = 0; G.ctl = () => { player.moving = false; }; M.hold = () => { player.vx = player.vy = 0; const w = camera.aspect < .8 ? .054 : .07; lean(player, A, a0 + w); PAL.inCar = false; PAL.car = null; lean(PAL, B, a0 - w); if (st.sun) G.hour = lerp(st.sun[0], st.sun[1], clamp(M.t / (st.t || 14), 0, 1)); }; M.hold();
  G.cam = dt => { k = Math.min(1, k + dt / (st.t || 14)); const s = smooth(0, 1, k), up = camera.aspect < .8, b = a0 + (up ? lerp(.13, -.06, s) : lerp(.42, -.12, s)), r = up ? 47 : 50, look = a0 + (up ? -.04 : .06), h = z.h0; camera.position.set(z.x + Math.cos(b) * r, h + lerp(30, 23, s), z.y + Math.sin(b) * r); camera.lookAt(z.x + Math.cos(look) * 700, h + lerp(-60, 30, s), z.y + Math.sin(look) * 700); const f = up ? 64 : 48; if (Math.abs(camera.fov - f) > .1) { camera.fov = f; camera.updateProjectionMatrix(); } camS.yaw = a0; };
}

/* ---------- parts for the scrap hall ---------- */
const hx = h => { const c = new THREE.Color(h); return [c.r, c.g, c.b]; }, bx = (l, h, w, x, y, z, c, a = 0) => { const g = new THREE.BoxGeometry(l, h, w); if (a) g.rotateY(a); g.translate(x, y, z); return tint(g, hx(c)); }, cy = (r, h, x, y, z, c, r2, tilt) => { const g = new THREE.CylinderGeometry(r2 ?? r, r, h, 14); if (tilt) g.rotateZ(Math.PI / 2); g.translate(x, y, z); return tint(g, hx(c)); };
const PARTS = {
  engine: () => [bx(12, 6, 8, 0, 4, 0, '#e8762a'), bx(12.4, 3, 3, 0, 8, -2.6, '#d2d7dc'), bx(12.4, 3, 3, 0, 8, 2.6, '#d2d7dc'), cy(3.4, 2, 0, 10.4, 0, '#2a2d31'), cy(2, .4, 0, 11.6, 0, '#fff3dc'), ...[-4.5, -1.5, 1.5, 4.5].flatMap(x => [cy(.75, 5, x, 5.4, 5.4, '#c9d0d6'), cy(.75, 5, x, 5.4, -5.4, '#c9d0d6')]), cy(2.4, 1.2, -6.8, 4.4, 0, '#2a2d31', 2.4, 1), cy(1.4, 1.4, -6.9, 7.6, 1.6, '#8d949b', 1.4, 1), bx(6, .3, 8.2, 2, 7.1, 0, '#fff3dc')],
  gearbox: () => [bx(9, 6, 7, -1, 3.4, 0, '#9aa3ab'), cy(2.6, 6, 5.6, 3.6, 0, '#aeb6bd', 1.6, 1), cy(.9, 7, 10, 3.6, 0, '#d2d7dc', .9, 1), cy(.5, 7, -1, 9.4, 0, '#d2d7dc'), cy(1.4, 1.8, -1, 13, 0, '#e2354f'), ...[-4, 0, 3].map(x => bx(.8, 6.4, 7.6, x, 3.4, 0, '#7f8890'))],
  wheel: () => { const t = new THREE.TorusGeometry(5.4, .8, 8, 24); t.rotateX(Math.PI / 2); t.translate(0, 2.6, 0); return [tint(t, hx('#5a3420')), bx(10.4, .6, 1.4, 0, 2.6, 0, '#d2d7dc'), bx(1.4, .6, 5.2, 0, 2.6, 2.6, '#d2d7dc'), cy(1.7, 1.4, 0, 2.7, 0, '#e8762a'), cy(1.1, 2, 0, 1, 0, '#8d949b')]; },
  fridge: () => [bx(17, 8.4, 9, 0, 4.3, 0, '#e6e9ea'), bx(.6, 8.6, 9.2, 3, 4.3, 0, '#b9bfc4'), bx(4, .8, .9, 6, 6, 5, '#8d949b')], tub: () => [bx(16, 1, 8, 0, .6, 0, '#eef0f0'), bx(16, 6, 1, 0, 3.6, 4, '#f6f7f7'), bx(16, 6, 1, 0, 3.6, -4, '#f6f7f7'), bx(1, 6, 8, 8, 3.6, 0, '#eef0f0'), bx(1, 6, 8, -8, 3.6, 0, '#eef0f0')],
  cube: () => [bx(12, 9, 10, 0, 4.6, 0, '#a83a34'), bx(9, 3, 11, 1, 3, 0, '#c04a42', .3), bx(4, 4, 11.4, -3, 6, 0, '#2a2d31', .1)], washer: () => [bx(9, 11, 9, 0, 5.6, 0, '#eceff0'), cy(3, .5, 0, 5.4, 4.7, '#3f5a6a'), bx(9.1, 1.4, 9.1, 0, 10.2, 0, '#c9d0d6')], bike: () => { const w = x => { const t = new THREE.TorusGeometry(3.6, .5, 6, 18); t.rotateX(Math.PI / 2); t.translate(x, 1.4, 0); return tint(t, hx('#2a2d31')); }; return [w(-5.4), w(5.4), bx(9, .9, .9, 0, 1.8, 0, '#3f7fb8'), bx(.9, .9, 6, -1.6, 1.8, 2.6, '#3f7fb8'), bx(4, 1, 2.2, -2, 2, 5.6, '#4a2c20')]; } };
const JUNK = ['fridge', 'tub', 'cube', 'washer', 'bike', 'cube'], SAYJUNK = { fridge: 'a fridge', tub: 'a bathtub', cube: 'somebody\'s car', washer: 'a washing machine', bike: 'a bicycle' }; let partM = null;
const mkPart = k => { partM = partM || new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .5, metalness: .25 }); const m = new THREE.Mesh(mergeGeometries(PARTS[k]().map(g => { g = g.index ? g.toNonIndexed() : g; g.deleteAttribute('uv'); return g; })), partM); m.castShadow = true; scene.add(m); return m; };
let ring = null; const halo = (m, on, col = 0xffd23f) => { if (!ring) { ring = new THREE.Mesh(new THREE.RingGeometry(11, 13, 30).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ transparent: true, opacity: .9, depthWrite: false, depthTest: false, side: THREE.DoubleSide, toneMapped: false, fog: false })); ring.renderOrder = 9; scene.add(ring); } ring.visible = !!on; if (on) { ring.material.color.setHex(col); ring.position.set(m.position.x, m.position.y + .6, m.position.z); ring.scale.setScalar(1 + .12 * Math.sin(G.T * 6)); } };

/* ---------- the flight case ---------- */
let CASE = null; export function flightCase(on, x, y, a) { if (!CASE) { const P = [bx(26, 17, 19, 0, 11, 0, '#22242a')], S = '#c9d0d6'; for (const i of [-13, 13]) for (const j of [-9.5, 9.5]) P.push(bx(1.2, 17.4, 1.2, i, 11, j, S)); for (const h of [2.6, 13, 19.4]) for (const j of [-9.5, 9.5]) P.push(bx(26.6, 1, 1, 0, h, j, S)); for (const h of [2.6, 13, 19.4]) for (const i of [-13, 13]) P.push(bx(1, 1, 19.6, i, h, 0, S)); for (const i of [-10, 10]) for (const j of [-7, 7]) P.push(cy(1.5, 1.4, i, 1.4, j, '#17181b')); P.push(bx(12, 5, .3, 0, 9, 9.75, '#e8762a'), bx(12, 5, .3, 0, 9, -9.75, '#e8762a'), bx(5, 1.2, .8, 0, 14.4, 9.9, S)); CASE = new THREE.Mesh(mergeGeometries(P.map(g => g.index ? g.toNonIndexed() : g)), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .55, metalness: .2 })); CASE.castShadow = true; scene.add(CASE); } CASE.visible = !!on; if (on) { CASE.position.set(x, groundH(x, y), y); CASE.rotation.set(0, -a, 0); } }

// nobody who only walks by stands between you and what you are looking at (without numbers: everybody is back)
export function clearView(x0, y0, x1, y1, w) { for (const p of G.peds) { if (p.mode === 'story' || p.cop) continue; if (x0 === undefined) { p.vh = false; continue; } const dx = x1 - x0, dy = y1 - y0, t = clamp(((p.x - x0) * dx + (p.y - y0) * dy) / (dx * dx + dy * dy || 1), 0, 1.05); p.vh = Math.hypot(x0 + dx * t - p.x, y0 + dy * t - p.y) < w; } }
const inCar = () => player.mode === 'car' && player.car, spd = () => inCar() ? Math.hypot(player.car.vx, player.car.vy) : 0;
const DR = { beer: ['A beer', 'Pour a beer', '#e8a92e'], wine: ['Red wine', 'Pour the wine', '#7a1030'], cola: ['A cola', 'Take a cola', '#5a2418'], rapido: ['A Rápido', 'Shake a Rápido', '#ff8a2e'] };
function glassIcon(c, k, x, y, s) { c.save(); c.translate(x, y); c.scale(s, s); c.fillStyle = DR[k][2]; c.strokeStyle = '#fff'; c.lineWidth = 1.3; if (k === 'beer') { c.fillRect(-5, -5, 10, 13); c.strokeRect(-5, -8, 10, 16); c.fillStyle = '#fff'; c.fillRect(-5, -8, 10, 4); c.beginPath(); c.arc(7, 1, 3.4, -1.5, 1.5); c.stroke(); } else if (k === 'wine') { c.beginPath(); c.moveTo(-5, -7); c.quadraticCurveTo(-5, 2, 0, 2); c.quadraticCurveTo(5, 2, 5, -7); c.closePath(); c.fill(); c.stroke(); c.beginPath(); c.moveTo(0, 2); c.lineTo(0, 8); c.moveTo(-4, 8); c.lineTo(4, 8); c.stroke(); } else if (k === 'cola') { c.beginPath(); c.moveTo(-5, -6); c.lineTo(5, -6); c.lineTo(3.6, 8); c.lineTo(-3.6, 8); c.closePath(); c.fill(); c.stroke(); c.strokeStyle = '#e2354f'; c.beginPath(); c.moveTo(1, 4); c.lineTo(5, -10); c.stroke(); } else { c.beginPath(); c.moveTo(-7, -6); c.lineTo(7, -6); c.lineTo(0, 2); c.closePath(); c.fill(); c.stroke(); c.beginPath(); c.moveTo(0, 2); c.lineTo(0, 8); c.moveTo(-4, 8); c.lineTo(4, 8); c.stroke(); c.fillStyle = '#e2354f'; c.beginPath(); c.arc(5, -8, 2.2, 0, 7); c.fill(); } c.restore(); }

Object.assign(BL, {
  /* several places, in whatever order you like. Each sends you to the step with its tag; the last step there says back: 1 */
  any: {
    enter(st, M) { M.back = M.si; M.did = M.did || {}; setBtn(null); },
    tick(st, M) { const left = st.places.filter(p => !M.did[p.id]); if (!left.length) return { to: st.then }; const q = ppos(); for (const p of left) { const c = val(p.at); if (dist(q.x, q.y, c.x, c.y) < (p.r || 70) && Math.hypot(q.vx || 0, q.vy || 0) < 130) { M.on = p.id; return { to: p.id }; } } },
    leave() { },
    targets(st, M) { const q = ppos(); return st.places.filter(p => !(M.did || {})[p.id]).map(p => { const c = val(p.at); return { x: c.x, y: c.y, col: '#ffd23f', lab: p.lab, r: Math.min(p.r || 70, 60), d: dist(c.x, c.y, q.x, q.y) }; }).sort((a, b) => a.d - b.d); },
    hud(st, M) { const n = Object.keys(M.did || {}).length; return { txt: `${st.l}. ${n} of ${st.places.length}` }; }
  },
  /* walk somewhere and do one thing there */
  act: {
    enter(st, M) { M.done = 0; },
    tick(st, M, dt) { if (M.done) { setBtn(null); M.done += dt; return M.done > (st.t || 2.5); } const q = player, here = q.mode === 'foot' && dist(q.x, q.y, st.x, st.y) < (st.r || 24); setBtn(here ? { l: st.b, f: () => { if (M.done) return; M.done = .01; setBtn(null); st.f(M); } } : null); },
    leave() { setBtn(null); },
    targets(st, M) { return M.done ? [] : [{ x: st.x, y: st.y, col: '#ffd23f', lab: '!', r: st.r || 24 }]; },
    hud(st) { return { txt: st.l }; }
  },
  /* nothing to do: stand there together and look */
  moment: {
    enter(st, M) { M.said = 0; setBtn(null); if (st.rail !== undefined) atRail(st, M); },
    tick(st, M) { if (M.hold) M.hold(); if (M.t > 3.5 && !M.said) { M.said = 1; moment(st.bond || 4, st.why || 'A moment together'); } if (M.t > 6 && G.state === 'play') setBtn({ l: 'That was nice', f: () => { M.end = 1; } }); return !!M.end || M.t > (st.t || 14); },
    leave(st, M) { setBtn(null); if (M.hold) letGo(); },
    targets() { return []; },
    hud(st) { return { txt: st.l }; }
  },
  /* bring something fresh by car: it gets worse with every second and every bump */
  deliver: {
    enter(st, M) { M.fresh = 1; M.car = null; M.said = 0; },
    tick(st, M, dt) {
      const q = ppos(), c = inCar() ? player.car : null; if (c !== M.car) { if (M.car) M.car.onHit = null; M.car = c; if (c) c.onHit = imp => { if (imp < 45) return; M.fresh -= Math.min(.2, imp / 900); if (st.cry && G.T > M.said) { M.said = G.T + 4; const l = pick(st.cry); line(l[0], l[1], 2.8); } }; }
      M.fresh -= dt / (st.time || 100) * ez(.12); if (M.fresh <= 0) return st.late || 'Too late'; if (dist(q.x, q.y, st.x, st.y) < (st.r || 90) && Math.hypot(q.vx || 0, q.vy || 0) < 70) { M.how = M.fresh; return true; }
    },
    leave(st, M) { if (M.car) M.car.onHit = null; },
    targets(st) { return [{ x: st.x, y: st.y, col: '#ffd23f', lab: '!', r: st.r || 45 }]; },
    hud(st, M) { return { txt: st.l, bar: { l: st.name || 'Fresh', f: clamp(M.fresh, 0, 1), c: M.fresh < .3 ? '#ff6b5b' : M.fresh < .6 ? '#ffb23f' : '#7ee08a' } }; }
  },
  /* follow somebody on foot. He stops and turns round now and then: be out of sight, or be somebody looking at a phone */
  shadow: {
    enter(st, M) {
      if (player.mode === 'car') exitCar();
      const p = cast(st.who); M.sus = 0; M.lost = 0; M.want = false; M.fake = false; M.ps = 0; M.st = 'go'; M.tt = rnd(5, 7); M.there = false; if (!p) return; const P = M.path = walkPath(p.x, p.y, st.to.x, st.to.y); const v = st.v || 37;
      p.brain = (p, dt) => { if (!P || M.there) { p.pm = 'idle'; return; } M.tt -= dt;
        if (M.st === 'go') { p.pm = 'walk'; M.ps = Math.min(P.len, M.ps + v * dt * (dist(p.x, p.y, player.x, player.y) > 300 ? .6 : 1)); const q = onPath(P, M.ps); p.x = p.px = q[0]; p.y = p.py = q[1]; p.a += clamp(angDiff(q[2], p.a), -6 * dt, 6 * dt); p.ph += dt * v * .21; if (M.ps >= P.len - 3) { M.there = true; return; } if (M.tt <= 0 && P.len - M.ps > 60) { M.st = 'tell'; M.tt = .85; M.ba = Math.atan2(player.y - p.y, player.x - p.x); say(p, pick(st.hm || ['Hm?', '...?', 'Hello?']), true); sfx('text'); } }
        else if (M.st === 'tell') { p.pm = 'idle'; if (M.tt <= 0) { M.st = 'look'; M.tt = rnd(2, 2.9); M.l0 = M.tt; } }
        else { p.pm = 'idle'; const w = M.ba + Math.sin((M.l0 - M.tt) * 2.1) * .7; p.a += clamp(angDiff(w, p.a), -7 * dt, 7 * dt); if (M.tt <= 0) { M.st = 'go'; M.tt = rnd(6, 10); } } };
    },
    tick(st, M, dt) {
      const p = cast(st.who); if (!p) return 'You lost him'; const q = ppos(), d = dist(p.x, p.y, q.x, q.y), foot = player.mode === 'foot', see = sight(p.x, p.y, q.x, q.y), R = st.R || 270, near = st.near || 62; M.d = d;
      if (M.want && player.moving) M.want = false; M.fake = M.want && foot; G.pose = M.fake ? { act: { pose: 'phone', ph: 0, w: 1, phone: true, quick: .3 } } : null; setBtn(foot ? { l: M.want ? 'Put the phone away' : 'Look at your phone', f: () => { M.want = !M.want; } } : null);
      let up = 0; if (M.st === 'look' && see && d < R) up = M.fake ? .05 : (player.moving ? 1.05 : .62) * (1.35 - d / R); else if (d < near && !M.fake) up = .5; else if (foot && player.moving && player.run && d < 170) up = .4; if (!foot && d < 200) up = Math.max(up, .5); if (G.gunOut && d < 300) up = 1.4;
      M.sus = clamp(M.sus + (up * ez(.2) || -.17) * dt, 0, 1); if (M.sus >= 1) return st.seen || 'He noticed you'; M.lost = d > (st.far || 420) ? M.lost + dt : Math.max(0, M.lost - dt * 2); if (M.lost > 8 * ez(-.3)) return 'You lost him'; if (M.there && d < 330) return true;
    },
    leave() { G.pose = null; setBtn(null); },
    targets(st, M) { const p = cast(st.who); return p ? [{ x: p.x, y: p.y, col: M.lost > 0 ? '#ff5f57' : '#4cc9ff', lab: '?', r: 14 }] : []; },
    hud(st, M) { return { txt: `${st.l}. ${M.st !== 'go' && !M.there ? 'He is turning round! Hide, or look at your phone' : M.d < (st.near || 62) ? 'Too close, let him walk' : M.lost > .3 ? 'You are losing him' : 'Keep your distance'}`, bar: M.sus > .02 ? { l: 'He feels watched', f: M.sus, c: M.sus > .6 ? '#ff5f57' : '#ff9f1c' } : null }; }
  },
  /* Juno's microphone: you see through it, and only hear whoever it points at */
  mic: {
    enter(st, M) { if (player.mode === 'car') exitCar(); const a = Math.atan2(st.aim.y - st.at.y, st.aim.x - st.at.x); player.x = st.at.x; player.y = st.at.y; player.a = camS.yaw = a; M.pf = G.view.pf; M.zf = G.view.zf; M.p0 = camS.pitch; M.e0 = camS.pe; M.pt = -.02; M.i = 0; M.t = 0; M.left = st.lines.reduce((s, l) => s + Math.max(2.3, l[1].length * .06), 0) * (st.slack || 2.3) * ez(-.25); M.sig = 0; M.ft = 0; M.off = 0; G.pose = { act: { pose: 'film', ph: 0, w: 1, phone: true, quick: .3 } };
      G.ctl = (dt, s) => { camS.yaw += s.r * Math.abs(s.r) * .75 * dt; M.pt = clamp(M.pt - s.f * Math.abs(s.f) * .5 * dt, -.6, .5); }; G.cam = () => { M.pt = clamp(M.pt + (camS.pitch - M.p0 + camS.pe - M.e0) * .35, -.6, .5); camS.pitch = M.p0; camS.pe = M.e0; G.view.pf = M.pf; const sw = .006 * Math.sin(G.T * 1.3) + .004 * Math.sin(G.T * 2.9), y = camS.yaw + sw, p = M.pt + .004 * Math.sin(G.T * 1.7), h = groundH(player.x, player.y) + 21.5; camera.position.set(player.x + Math.cos(y) * 3, h, player.y + Math.sin(y) * 3); camera.lookAt(player.x + Math.cos(y) * 100, h - Math.tan(p) * 97, player.y + Math.sin(y) * 100); const f = st.fov || 24; if (Math.abs(camera.fov - f) > .1) { camera.fov = f; camera.updateProjectionMatrix(); } G.camNear = true; player.a = y; }; },
    tick(st, M, dt) {
      const l = st.lines[M.i]; if (!l) return true; const p = cast(l[0]); if (!p) return true; const v = _v.set(p.x, groundH(p.x, p.y) + 20.5, p.y).sub(camera.position).normalize(), e = Math.acos(clamp(v.dot(camera.getWorldDirection(_w)), -1, 1)); M.err = e; const k = smooth(st.wide || .1, .028, e); M.sig += (k - M.sig) * Math.min(1, dt * 7); const D = Math.max(2.3, l[1].length * .06);
      for (const w of st.who) { const o = cast(w); if (o) o.pm = w === l[0] ? 'talk' : 'idle'; } if (M.sig > .5) M.t += dt; clearView(player.x, player.y, st.aim.x, st.aim.y, 26); M.left -= dt; if (M.left <= 0) return st.missed || 'They walked off, and half of it is missing'; if (M.t >= D) { M.i++; M.t = 0; sfx('step', .5); if (!st.lines[M.i]) { sfx('chime'); return true; } }
      if ((M.ft -= dt) <= 0) { M.ft = .12; subtitle(M.sig > .35 ? name(l[0]) : '...', fuzz(l[1], M.sig), 1); if (M.sig < .5) sfx('static', .5 * (1 - M.sig)); }
      mg(dt, 300, 74, (c, w, h) => { card(c, 0, 0, w, h); txt(c, 'JUNO\'S MICROPHONE', 14, 15, 11, '#8fe3a2'); txt(c, `${Math.min(M.i + 1, st.lines.length)} / ${st.lines.length}`, w - 14, 15, 11, '#fff', 'right'); c.strokeStyle = M.sig > .5 ? '#7ee08a' : '#ff9f6b'; c.lineWidth = 2; c.beginPath(); for (let i = 0; i < 90; i++) { const x = 14 + i * (w - 28) / 89, a = M.sig > .5 ? Math.sin(i * .5 + G.T * 9) * Math.sin(i * .13 + G.T * 3) * 13 * M.sig : (Math.random() - .5) * 20; i ? c.lineTo(x, 40 + a) : c.moveTo(x, 40 + a); } c.stroke(); bar(c, 14, h - 13, w - 28, 5, M.left / (st.lines.length * 6), '#7fb8ff'); });
    },
    leave(st, M) { mgOff(); clearView(); G.view.pf = M.pf; G.view.zf = M.zf; letGo(); G.camNear = false; for (const w of st.who) { const o = cast(w); if (o) o.pm = o.rest || 'idle'; } },
    targets() { return []; },
    hud(st, M) { return { txt: M.sig > .5 ? `${st.l}. Hold it there` : `${st.l}. Point it at whoever is talking`, bar: { l: 'Signal', f: M.sig || 0, c: M.sig > .5 ? '#7ee08a' : '#ff9f1c' } }; }
  },
  /* do something with your hands while somebody looks the other way */
  plant: {
    enter(st, M) { M.prog = 0; M.sus = 0; M.work = false; M.front = true; M.ft = 1.6; M.tell = false; const p = cast(st.who); if (p) p.brain = (p, dt) => { M.ft -= dt; if (M.ft < .55 && !M.front && !M.tell) { M.tell = true; sfx('cash'); } if (M.ft <= 0) { M.front = !M.front; M.tell = false; M.ft = M.front ? rnd(1.5, 2.8) : rnd(1.7, 3.4); if (M.front && st.chat && Math.random() < .55) say(p, pick(st.chat), true); } p.pm = M.front ? 'idle' : 'text'; p.a += clamp(angDiff(M.front ? st.face : st.face + Math.PI, p.a), -9 * dt, 9 * dt); }; },
    tick(st, M, dt) {
      const q = player, at = val(st.at), here = dist(q.x, q.y, at.x, at.y) < (st.r || 15); if (!here) M.work = false; if (player.moving) M.work = false; M.here = here; setBtn(here ? { l: M.work ? 'Hands off!' : st.b || 'Stick it on', f: () => { M.work = !M.work; } } : null); G.pose = M.work ? { act: { pose: 'box', ph: 0, w: 1, quick: .2 }, a: st.face + Math.PI } : null;
      if (M.work) { M.prog += dt / (st.t || 5); M.sus += M.front ? 1.35 * ez(.15) * dt : -.1 * dt; } else M.sus -= .22 * dt; M.sus = clamp(M.sus, 0, 1); if (M.sus >= 1) return st.seen || 'He saw your hands'; if (M.prog >= 1) return true;
      mg(dt, 250, 66, (c, w, h) => { card(c, 0, 0, w, h); txt(c, M.front ? `${name(st.who).toUpperCase()} IS LOOKING` : `${name(st.who).toUpperCase()} IS BUSY`, w / 2, 20, 15, M.front ? '#ff7a6b' : '#7ee08a', 'center', 900); bar(c, 16, 38, w - 32, 8, M.prog, '#7ee08a'); bar(c, 16, 52, w - 32, 5, M.sus, '#ff5f57'); });
    },
    leave(st) { mgOff(); setBtn(null); G.pose = null; const p = cast(st.who); if (p) p.brain = null; },
    targets(st) { const a = val(st.at); return [{ x: a.x, y: a.y, col: '#ffd23f', lab: '!', r: st.r || 15 }]; },
    hud(st, M) { return { txt: !M.here ? st.l : M.front ? 'Not now. He is looking at you' : M.work ? 'Keep going...' : 'Now! He is looking away' }; }
  },
  /* the car radio: somewhere between the stations is the microphone. The signal wanders */
  tune: {
    enter(st, M) { M.oth = val(st.other); M.f = st.from || 91; M.v = 0; M.i = 0; M.t = 0; M.sig = 0; M.base = st.f || 97.3; M.ft = 0; M.left = st.lines.reduce((s, l) => s + Math.max(2.4, l[1].length * .06), 0) * (st.slack || 2.6) * ez(-.25) + 14; M.on = null; M.sx = 0; G.ctl = (dt, s) => { const u = s.r; M.v += (u * Math.abs(u) * 5.2 - M.v) * Math.min(1, dt * (u ? 2.4 : 14)); M.f = clamp(M.f + M.v * dt, 87.5, 108); }; if (st.cam) G.cam = st.cam(M); },
    tick(st, M, dt) {
      const l = st.lines[M.i]; if (!l) return true; const ft = M.base + .42 * Math.sin(G.T * .31) + .22 * Math.sin(G.T * .83), e = Math.abs(M.f - ft), k = smooth(.62, .16, e); M.tg = ft; M.sig += (k - M.sig) * Math.min(1, dt * 6); const D = Math.max(2.4, l[1].length * .06); if (M.sig > .5) M.t += dt; M.left -= dt; if (M.left <= 0) return st.missed || 'The call is over, and you only heard the weather'; if (M.t >= D) { M.i++; M.t = 0; if (l[2]) M.base = l[2]; if (l[3]) l[3](); if (!st.lines[M.i]) { sfx('chime'); return true; } }
      const o = M.oth.find(s => Math.abs(M.f - s.f) < .42); if ((M.ft -= dt) <= 0) { M.ft = .13; if (M.sig > .12) subtitle(M.sig > .4 ? name(l[0]) : '...', fuzz(l[1], M.sig), 1); else if (o) { if (M.on !== o) { M.on = o; o.n = ((o.n ?? -1) + 1) % o.say.length; } subtitle(o.name, o.say[o.n], 1); } else { M.on = null; subtitle('Radio', 'kchhhhh ' + fuzz('................', .3), 1); } if (M.sig < .5 && !o) sfx('static', .8 * (1 - M.sig)); }
      mg(dt, 330, 104, (c, w, h) => { card(c, 0, 0, w, h, 'rgba(24,18,14,.92)', 16); const X = f => 18 + (f - 87.5) / 20.5 * (w - 36); c.fillStyle = '#2c2119'; c.beginPath(); c.roundRect(12, 12, w - 24, 58, 8); c.fill(); const g = c.createLinearGradient(0, 12, 0, 70); g.addColorStop(0, 'rgba(255,190,110,.4)'); g.addColorStop(1, 'rgba(255,150,60,.12)'); c.fillStyle = g; c.beginPath(); c.roundRect(12, 12, w - 24, 58, 8); c.fill(); for (let f = 88; f <= 108; f++) { c.fillStyle = f % 4 ? 'rgba(255,230,190,.5)' : '#ffe9c9'; c.fillRect(X(f) - .7, 30, 1.4, f % 4 ? 8 : 14); if (f % 4 === 0) txt(c, String(f), X(f), 22, 11, '#ffe9c9', 'center'); } for (const s of M.oth) { c.fillStyle = '#ffb469'; c.beginPath(); c.arc(X(s.f), 52, 2.6, 0, 7); c.fill(); }
        c.strokeStyle = '#ff4b3a'; c.lineWidth = 2.6; c.beginPath(); c.moveTo(X(M.f), 15); c.lineTo(X(M.f), 67); c.stroke(); txt(c, `${M.f.toFixed(1)} MHz`, 16, 86, 14, '#ffe9c9'); bar(c, 110, 82, w - 200, 8, M.sig, M.sig > .5 ? '#7ee08a' : '#ff9f1c'); txt(c, `${Math.min(M.i + 1, st.lines.length)} / ${st.lines.length}`, w - 16, 86, 13, '#ffe9c9', 'right'); });
    },
    leave() { mgOff(); letGo(); },
    targets() { return []; },
    hud(st, M) { return { txt: M.sig > .5 ? `${st.l}. Stay on it, it wanders` : `${st.l}. Left and right turn the dial`, bar: { l: 'Signal', f: M.sig || 0, c: M.sig > .5 ? '#7ee08a' : '#ff9f1c' } }; }
  },
});
const _v = new THREE.Vector3(), _w = new THREE.Vector3();

/* ---------- a shift behind the bar ---------- */
const LOOKS = ['Female_Adult_03', 'Male_Adult_12', 'Business_Female_04', 'Male_Adult_10', 'Female_Adult_07', 'Male_Adult_04', 'Female_Adult_01', 'Male_Adult_18'], ASK = { beer: ['A beer, please!', 'One Export!', 'Something with foam!'], wine: ['Red wine, please.', 'A glass of red.', 'Wine. A big one.'], cola: ['A cola. I am driving.', 'Cola! With ice!', 'Just a cola.'], rapido: ['One Rápido!', 'A Rápido, rápido!', 'That yellow thing!'] }, KS = Object.keys(DR);
BL.serve = {
  enter(st, M) { const z = ROOMS.club; M.g = BAR.slots.map((u, i) => ({ u, i, t: 1 + i * 2.2, who: null, want: null, left: 0 })); M.n = 0; M.miss = 0; M.has = null; M.pour = 0; M.seq = 0; M.ev = null; M.evi = 0; M.clues = M.clues || {}; M.tips = 0; M.z = z; },
  tick(st, M, dt) {
    const z = M.z, u = player.x - z.x, v = player.y - z.y, behind = v < BAR.v - 8 && u < -4; let b = null; if (M.view) { M.view.t -= dt; if (M.view.t <= 0) { M.view = null; G.cam = null; letGo(); } }
    const still = !M.view;
    // guests come, order, wait, get cross, go
    for (const g of M.g) { const k = 'gu' + g.i; if (!g.who) { g.t -= dt; if (g.t <= 0 && M.n + M.g.filter(q => q.who).length < st.n) { g.who = LOOKS[M.seq++ % LOOKS.length]; g.want = null; const p = put(k, z.x + g.u + rnd(20, 60), z.y + rnd(-10, 30), -Math.PI / 2, 'walk', { n: 'Guest', m: g.who }); p.mdl = null; walkTo(p, z.x + g.u, z.y + BAR.front + 1, 52, p => { p.a = p.ha = -Math.PI / 2; g.want = pick(KS); g.max = g.left = (st.wait || 27) * ez(-.2); say(p, pick(ASK[g.want]), true); }); } continue; }
      const p = cast(k); if (!p) { g.who = null; g.t = 3; continue; } if (!g.want) continue; if (still) g.left -= dt; if (g.left < g.max * .3 && !g.cross) { g.cross = 1; p.pm = 'argue'; say(p, pick(['Hello?! Thirsty!', 'I am a customer!', 'Is this a museum?']), true); }
      const gone = l => { g.want = null; g.cross = 0; p.pm = 'walk'; walkTo(p, z.x + g.u + rnd(30, 80), z.y + rnd(0, 50), 48, () => { away(k); g.who = null; g.t = rnd(1.5, 4); }); if (l) say(p, l, true); };
      if (g.left <= 0) { M.miss++; sfx('fail'); gone(pick(['I am going to the kiosk.', 'My plants get watered faster.', 'Zero stars.'])); if (M.miss >= 3) return st.lost || 'Three guests walked out. Mae would have noticed'; continue; }
      if (behind && M.has === g.want && Math.abs(u - g.u) < 12) { const tip = 2 + Math.round(g.left / g.max * 6); M.tips += tip; G.cash += tip; M.n++; M.has = null; sfx('cash'); gone(pick(['Thanks!', 'You are new. You are good.', 'Keep the change!', 'Finally!', 'Cheers!'])); if (M.n >= st.n) M.done = 1.2; } }
    // the taps
    if (M.pour > 0) { M.pour -= dt; if (M.pour <= 0) { M.has = M.kind; sfx('pickup'); } } else if (behind && still) for (const [k, tu] of BAR.taps) if (Math.abs(u - tu) < 12 && M.has !== k) b = { l: DR[k][1], f: () => { if (M.pour > 0) return; M.kind = k; M.pour = .75; sfx('pour'); } };
    thingsClear(); if (M.has) inHands('d_' + M.has); { const w = M.view ? M.prop : M.ev ? st.watch[M.evi].prop : null; if (w) thing(w[0], z.x + w[1], z.h0 + w[2], z.y + w[3], .4); }
    // something is going on in the room: look, or keep pouring
    const e = st.watch[M.evi]; if (e && !M.ev && M.n >= e.at && still) { M.ev = { t: st.look || 9 }; if (e.on) e.on(); line(e.say[0], e.say[1], 3.4); sfx('alert'); }
    if (M.ev && still) { M.ev.t -= dt; b = { l: 'Look over there', f: () => { M.clues[e.id] = 1; const c = e.cam(); M.view = { t: e.t || 4.6 }; M.prop = e.prop; M.ev = null; M.evi++; let k = 0; G.ctl = () => { player.moving = false; }; G.cam = d => { k = Math.min(1, k + d * .5); const s = 1 - k * .16; camera.position.set(c.tx + (c.x - c.tx) * s, c.ty + (c.y - c.ty) * s, c.tz + (c.z - c.tz) * s); camera.lookAt(c.tx, c.ty, c.tz); if (camera.fov !== (c.fov || 40)) { camera.fov = c.fov || 40; camera.updateProjectionMatrix(); } }; if (e.see) e.see(); } }; if (M.ev && M.ev.t <= 0) { M.ev = null; M.evi++; if (e.off) e.off(); line('P', pick(['Too late. It is over.', 'You missed it.', 'And gone.']), 2.4); } }
    setBtn(b); M.behind = behind; if (M.done) { M.done -= dt; if (M.done <= 0 && !M.view && !M.ev && M.evi >= st.watch.length) return true; }
    if (!M.view) mg(dt, 330, 86, (c, w, h) => { card(c, 0, 0, w, h); M.g.forEach((g, i) => { const x = 14 + i * 61, on = g.who && g.want; card(c, x, 10, 55, 66, on ? (M.has === g.want ? 'rgba(80,200,120,.38)' : 'rgba(255,255,255,.12)') : 'rgba(255,255,255,.05)', 9); if (!on) return; glassIcon(c, g.want, x + 27, 34, 1.55); bar(c, x + 7, 62, 41, 6, g.left / g.max, g.left < g.max * .3 ? '#ff5f57' : g.left < g.max * .6 ? '#ffb23f' : '#7ee08a'); }); }); else mgOff();
  },
  leave(st, M) { mgOff(); setBtn(null); thingsClear(); letGo(); for (const g of M.g || []) away('gu' + g.i); },
  targets(st, M) { const z = M.z; if (!z) return []; const A = []; if (M.ev) { const e = st.watch[M.evi], c = e && e.cam(); if (c) A.push({ x: c.tx, y: c.tz, col: '#ff7eb6', lab: '?', r: 12, dot: 1 }); } if (!M.behind) A.push({ x: z.x - 14, y: z.y + BAR.back, col: '#ffd23f', lab: '!', r: 14 }); else if (M.has) for (const g of M.g) { if (g.want === M.has) A.push({ x: z.x + g.u, y: z.y + BAR.v - 14, col: '#7ee08a', lab: '', r: 9 }); } else { const w = M.g.filter(g => g.want).sort((a, b) => a.left - b.left)[0]; if (w) { const t = BAR.taps.find(t => t[0] === w.want); A.push({ x: z.x + t[1], y: z.y + BAR.back - 6, col: '#ffd23f', lab: '', r: 9 }); } } return A; },
  hud(st, M) { const w = M.has ? M.g.find(g => g.want === M.has) : null; return { txt: !M.behind ? 'Get behind the bar' : M.ev ? 'Something is going on. Look, or keep pouring?' : M.has ? w ? `Bring it to the guest who wants ${DR[M.has][0].toLowerCase()}` : 'Nobody wants that. Pour something else' : `${st.l}. ${M.n} of ${st.n}`, bar: M.miss ? { l: `${M.miss} walked out`, f: M.miss / 3, c: '#ff5f57' } : null }; }
};

/* ---------- the magnet crane ---------- */
BL.crane = {
  enter(st, M) {
    const z = M.z = ROOMS.hall; M.u = -60; M.v = -18; M.h = 62; M.vu = M.vv = 0; M.want = 62; M.hold = null; M.on = false; M.items = []; M.nx = .5; M.k = 0; M.got = {}; M.need = st.need; M.sp = st.v || 14; M.q = st.belt.slice(); z.speed = M.sp; M.say = 0; player.x = z.x + HALLP.desk.u; player.y = z.y + HALLP.desk.v + 13; player.a = -Math.PI / 2; G.pose = { act: { pose: 'box', ph: 0, w: 1, quick: .3 }, a: -Math.PI / 2 };
    G.ctl = (dt, s) => { M.vu += (s.r * 92 - M.vu) * Math.min(1, dt * 3.4); M.vv += (-s.f * 82 - M.vv) * Math.min(1, dt * 3.4); M.u = clamp(M.u + M.vu * dt, -200, 176); M.v = clamp(M.v + M.vv * dt, -70, 100); }; let cu = -60; G.cam = dt => { cu += (clamp(M.u * .72 + 8, -110, 116) - cu) * Math.min(1, dt * 3); const up = camera.aspect < .8 ? 1.42 : 1; camera.position.set(z.x + cu, z.h0 + 148 * up, z.y + 158 * up); camera.lookAt(z.x + cu, z.h0 + 6, z.y + 14); if (Math.abs(camera.fov - 56) > .1) { camera.fov = 56; camera.updateProjectionMatrix(); } camS.yaw = -Math.PI / 2; };
  },
  tick(st, M, dt) {
    const z = M.z, B = HALLP.belt, T = HALLP.truck, bed = { u: T.u - 15, v: T.v }; M.sp = lerp(M.sp, ((st.v || 14) + Object.keys(M.got).length * 3.5) * ez(.12), dt * .5); z.speed = M.sp; M.nx -= dt * M.sp; if (M.nx <= 0 && M.items.filter(i => i.on).length < 9) { let k = M.q.length ? M.q.shift() : pick(JUNK); if (!M.q.length && !st.need.some(n => M.items.some(i => i.k === n && !i.dead) || M.got[n])) k = pick(JUNK); if (k === '-') k = pick(JUNK); M.items.push({ k, m: mkPart(k), u: B.u0 + 12, v: B.v + rnd(-3, 3), h: B.h, a: rnd(-.5, .5), on: true, need: st.need.includes(k) }); M.nx = st.gap || 44; }
    for (const i of M.items) { if (i.dead) continue; if (i.on) { i.u += M.sp * dt; if (i.u > B.u1 + 4) { i.dead = true; scene.remove(i.m); if (i.need) { sfx('fail'); return st.burnt || 'It went into the fire'; } sfx('whoosh'); continue; } } else if (i.drop) { i.dv = (i.dv || 0) + 210 * dt; i.h -= i.dv * dt; const onBelt = Math.abs(i.v - B.v) < B.w / 2 && i.u < B.u1 && i.u > B.u0, inBed = Math.abs(i.u - bed.u) < 24 && Math.abs(i.v - bed.v) < 14, fl = onBelt ? B.h : inBed ? 11 : 0; if (i.h <= fl) { i.h = fl; i.drop = false; i.dv = 0; sfx('crash', .5); G.shake = 2; if (onBelt) i.on = true; else if (inBed) { if (i.need && !M.got[i.k]) { M.got[i.k] = i; i.bed = 1; i.u = bed.u + [-8, 8, 0][Object.keys(M.got).length - 1]; i.v = bed.v; sfx('pass'); const l = st.yes[Object.keys(M.got).length - 1]; if (l) line(l[0], l[1]); } else { const l = st.no; line(l[0], l[1].replace('$', SAYJUNK[i.k] || 'that')); i.dead = true; i.m.visible = false; } } } }
      i.m.position.set(z.x + i.u, z.h0 + i.h, z.y + i.v); i.m.rotation.y = i.a; }
    if (Object.keys(M.got).length >= st.need.length) { M.end = (M.end || 0) + dt; if (M.end > 1.6) return true; }
    // down, grab, up again
    if (M.phase === 'down') { M.h -= 88 * dt; const t = M.items.filter(i => !i.dead && !i.bed && !i.drop && Math.hypot(i.u - M.u, i.v - M.v) < 15).sort((a, b) => Math.hypot(a.u - M.u, a.v - M.v) - Math.hypot(b.u - M.u, b.v - M.v))[0], stop = t ? t.h + 11 : 6; if (M.h <= stop) { if (t) { M.hold = t; t.on = false; t.drop = false; sfx('zap'); if (!t.need && G.T > M.say) { M.say = G.T + 6; line(st.no[0], st.no[1].replace('$', SAYJUNK[t.k] || 'that')); } } else sfx('step'); M.phase = 'up'; } } else if (M.phase === 'up') { M.h += 88 * dt; if (M.h >= 62) { M.h = 62; M.phase = null; if (!M.hold) M.on = false; } }
    if (M.hold) { const i = M.hold; i.u += (M.u - i.u) * Math.min(1, dt * 9); i.v += (M.v - i.v) * Math.min(1, dt * 9); i.h = M.h - 11.5; } z.hang(M.u, M.v, M.h); z.ringM.material.color.setHex(M.on ? 0x59ff9a : 0x59d0ff);
    setBtn(M.phase ? null : M.hold ? { l: 'Let go', f: () => { const i = M.hold; if (!i) return; M.hold = null; M.on = false; i.drop = true; i.dv = 0; sfx('zap'); } } : { l: 'Magnet down', f: () => { if (M.phase) return; M.phase = 'down'; M.on = true; } });
    const n = M.items.find(i => i.need && !i.dead && !i.bed && i !== M.hold); halo(M.hold && M.hold.need ? { position: { x: z.x + bed.u, y: z.h0 + 12, z: z.y + bed.v } } : n ? n.m : null, (M.hold && M.hold.need) || n, M.hold && M.hold.need ? 0x7ee08a : 0xffd23f); M.next = n;
    if (n && n.on) { const f = clamp((n.u - B.u0) / (B.u1 - B.u0), 0, 1); mg(dt, 280, 62, (c, w, h) => { card(c, 0, 0, w, h); txt(c, (st.names[n.k] || n.k).toUpperCase(), 14, 19, 14, f > .7 ? '#ff7a6b' : '#ffd23f', 'left', 900); txt(c, 'FURNACE', w - 14, 19, 11, '#ff9f6b', 'right'); bar(c, 14, 38, w - 28, 9, f, f > .7 ? '#ff5f57' : '#ffb23f'); }); } else mgOff();
  },
  leave(st, M) { mgOff(); setBtn(null); halo(null, false); for (const i of M.items || []) if (!i.bed) scene.remove(i.m); M.kept = (M.items || []).filter(i => i.bed); for (const i of M.kept) scene.remove(i.m); if (M.z) M.z.speed = 14; letGo(); },
  targets(st, M) { return M.next ? [{ x: M.next.m.position.x, y: M.next.m.position.z, col: '#ffd23f', lab: '!', r: 10, dot: 1 }] : []; },
  hud(st, M) { return { txt: M.hold ? M.hold.need ? 'Now swing it over to the pickup and let go' : 'Wrong thing. Drop it anywhere' : `${st.l}. ${Object.keys(M.got || {}).length} of ${st.need.length}` }; }
};

/* ---------- the stairs inside the tower ---------- */
const shaftAt = (s, r) => { const z = ROOMS.shaft; return { x: z.x + Math.cos(s) * r, y: z.y + Math.sin(s) * r }; }, TOPS = STAIR.turns * TAU;
const shaftCam = (M, back) => dt => { const z = ROOMS.shaft, h = z.h0 + z.cur, a = M.s + (back || 0), up = camera.aspect < .8; M.ca = M.ca === undefined ? a : M.ca + (a - M.ca) * Math.min(1, dt * 6); M.ch = M.ch === undefined ? h : M.ch + (h - M.ch) * Math.min(1, dt * 7); const k = up ? -18 : -9; camera.position.set(z.x + Math.cos(M.ca) * k, M.ch + 29, z.y + Math.sin(M.ca) * k); camera.lookAt(z.x + Math.cos(M.ca) * 60, M.ch + 13, z.y + Math.sin(M.ca) * 60); const f = up ? 82 : 68; if (Math.abs(camera.fov - f) > .1) { camera.fov = f; camera.updateProjectionMatrix(); } camS.yaw = M.ca; };
BL.climb = {
  enter(st, M) { M.s = .3; M.p = .3; M.br = 1; M.tired = 0; M.v = 0; M.said = 0; ROOMS.shaft.cur = 0; M.ca = undefined; M.ch = undefined; G.cam = shaftCam(M, .12);
    G.ctl = (dt, s) => { const go = s.m > .15, z = ROOMS.shaft; let v = 0; if (M.tired > 0) { M.tired -= dt; v = go ? .45 : 0; M.br = Math.min(1, M.br + dt * .3); } else if (go && (s.run || s.hand) && M.br > 0) { v = 2.3; M.br -= dt * .3; if (M.br <= 0) { M.tired = 2.4; line('M', pick(['Hhh... hhh...', 'One second...'])); } } else { v = go ? 1.3 : 0; M.br = Math.min(1, M.br + dt * (go ? .19 : .5)); } M.v += (v - M.v) * Math.min(1, dt * 7); M.s = Math.min(TOPS, M.s + M.v * dt); z.cur = M.s / TAU * STAIR.pitch; const q = shaftAt(M.s, 62); player.x = q.x; player.y = q.y; player.a = M.s + Math.PI / 2; player.moving = M.v > .15; player.run = M.v > 1.7; player.vx = -Math.sin(M.s) * M.v * 62; player.vy = Math.cos(M.s) * M.v * 62; };
    G.pose = { act: null }; G.pose2 = { mode: 'run', act: null, a: 0 }; },
  tick(st, M, dt) { const w = 1.52 + .22 * Math.sin(M.t * .6) + clamp((M.s - M.p) * .05, -.32, .3); M.p = Math.min(TOPS, M.p + w * dt); const q = shaftAt(M.p, 44); PAL.x = q.x; PAL.y = q.y; PAL.spd = w * 44; G.pose2.a = PAL.a = M.p + Math.PI / 2; G.pose.a = M.s + Math.PI / 2; PAL.hide = Math.abs(M.p - M.s) > 2.7;
    const l = st.lines && st.lines[M.said]; if (l && M.s > l[0] * TOPS) { M.said++; line(l[1], l[2]); } if (M.p >= TOPS && M.first === undefined) { M.first = 'them'; big('OVERTAKEN', '', '#ff9f1c', 1.2); } if (M.s >= TOPS) { if (M.first === undefined) M.first = 'you'; if (st.end) st.end(M.first === 'you'); return true; }
    mg(dt, 86, 190, (c, w, h) => { card(c, 0, 0, w, h); c.fillStyle = 'rgba(255,255,255,.18)'; c.beginPath(); c.roundRect(20, 14, 10, h - 28, 5); c.fill(); const Y = s => h - 18 - s / TOPS * (h - 36); c.fillStyle = '#ff7eb6'; c.beginPath(); c.arc(25, Y(M.p), 7, 0, 7); c.fill(); c.fillStyle = '#ffd23f'; c.beginPath(); c.arc(25, Y(M.s), 8, 0, 7); c.fill(); txt(c, `${Math.round(18 + M.s / TOPS * 124)} m`, 40, Y(M.s), 13, '#ffd23f'); c.save(); c.translate(w - 12, h - 14); c.rotate(-Math.PI / 2); bar(c, 0, -4, h - 28, 8, M.br, M.tired > 0 ? '#ff5f57' : M.br < .3 ? '#ffb23f' : '#7fe0ff'); c.restore(); }, true); },
  leave() { mgOff(); PAL.hide = false; letGo(); },
  targets() { return []; },
  hud(st, M) { return { txt: M.tired > 0 ? 'Out of breath!' : st.l, bar: { l: 'Breath', f: M.br ?? 1, c: M.tired > 0 ? '#ff5f57' : '#7fe0ff' } }; }
};
const OBS = {}; const obsMesh = k => { const L = OBS[k] || (OBS[k] = []); let m = L.find(m => !m.visible); if (!m) { const P = k === 'box' ? [bx(13, 12, 13, 0, 6, 0, '#b98d5a'), bx(13.2, 1, 3, 0, 12, 0, '#d9c69a')] : k === 'bucket' ? [cy(4.4, 9, -4, 4.5, 0, '#e8e2d0', 5.4), cy(5.2, .4, -4, 8.6, 0, '#e2354f'), cy(4.4, 9, 5, 4.5, 3, '#e8e2d0', 5.4), cy(5.2, .4, 5, 8.6, 3, '#3f7fb8')] : [bx(1.4, 26, 1.4, -9, 13, -4, '#d9a52b'), bx(1.4, 26, 1.4, -9, 13, 4, '#d9a52b'), ...[4, 9, 14, 19].map(h => bx(1, 1, 8, -9, h, 0, '#d9a52b')), bx(18, 7, 12, 3, 3.5, 0, '#c0392b'), bx(6, 1, 1.4, 3, 8, 0, '#2a2d31')]; m = new THREE.Mesh(mergeGeometries(P.map(g => { g = g.index ? g.toNonIndexed() : g; g.deleteAttribute('uv'); return g; })), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .7 })); m.castShadow = true; scene.add(m); L.push(m); } m.visible = true; return m; };
BL.flee = {
  enter(st, M) { M.s = TOPS - .2; M.r = 56; M.gap = 5.4; M.slow = 0; M.v = 1.4; M.hits = 0; M.ca = undefined; M.ch = undefined; ROOMS.shaft.cur = M.s / TAU * STAIR.pitch; let sd = 9; const sr = () => { sd = (sd * 16807) % 2147483647; return sd / 2147483647; }; M.obs = []; for (let s = TOPS - 5.4; s > 2.4; s -= 1.75 + sr() * 1.1) { const k = ['box', 'bucket', 'box', 'ladder'][sr() * 4 | 0], w = k === 'ladder' ? 13 : 9, r = [36, 54, 72][sr() * 3 | 0]; M.obs.push({ s, r: k === 'ladder' ? (r > 50 ? 68 : 40) : r, w, k, m: null }); if (sr() < .28) M.obs.push({ s: s - .12, r: r > 50 ? 36 : 72, w: 9, k: 'bucket', m: null }); }
    G.cam = shaftCam(M, -.3); G.ctl = (dt, u) => { const z = ROOMS.shaft; M.slow -= dt; const want = M.slow > 0 ? .8 : 2.55; M.v += (want - M.v) * Math.min(1, dt * 5); M.s = Math.max(0, M.s - M.v * dt); M.r = clamp(M.r + u.f * 105 * dt, 30, 79); z.cur = M.s / TAU * STAIR.pitch; const q = shaftAt(M.s, M.r); player.x = q.x; player.y = q.y; player.a = M.s - Math.PI / 2 + u.f * .5; player.moving = true; player.run = M.slow <= 0; player.vx = Math.sin(M.s) * M.v * 56; player.vy = -Math.cos(M.s) * M.v * 56; }; G.pose = { act: null };
    for (const [i, k] of (st.foes || []).entries()) { const p = put('chase' + i, player.x, player.y, 0, 'run', { m: k, n: 'Halcyon' }); p.brain = () => { }; } },
  tick(st, M, dt) {
    for (const o of M.obs) { const near = Math.abs(o.s - M.s) < 2.9; if (near && !o.m && !o.done) { o.m = obsMesh(o.k); const q = shaftAt(o.s, o.r); o.m.position.set(q.x, ROOMS.shaft.h0 + o.s / TAU * STAIR.pitch, q.y); o.m.rotation.y = -o.s; } else if (!near && o.m) { o.m.visible = false; o.m = null; }
      if (!o.done && !o.hit && Math.abs(o.s - M.s) < .13 && Math.abs(o.r - M.r) < o.w + 5) { o.hit = true; M.slow = .75; M.gap -= 1.55 * ez(.15); M.hits++; G.shake = 6; sfx('crash', .8); if (st.ow) { const l = pick(st.ow); line(l[0], l[1], 2.2); } } }
    M.gap = Math.min(5.6, M.gap + dt * .07); if (M.slow > 0) M.gap -= dt * .35; const L = cast(st.lead); if (L) { L.brain = () => { }; const s = Math.max(0, M.s - 1.15), q = shaftAt(s, 50 + 12 * Math.sin(s * 2)); L.x = L.px = q.x; L.y = L.py = q.y; L.a = s - Math.PI / 2; L.pm = 'run'; L.ph += dt * 20; L.gone = false; }
    (st.foes || []).forEach((_, i) => { const p = CAST['chase' + i]; if (!p) return; const g = M.gap + i * .34, q = shaftAt(M.s + Math.min(g, 2.9), 50 + i * 16); p.x = p.px = q.x; p.y = p.py = q.y; p.a = M.s + g - Math.PI / 2; p.pm = 'run'; p.ph += dt * 20; p.vh = g > 2.6; }); const l = st.lines && st.lines[M.said || 0]; if (l && 1 - M.s / TOPS > l[0]) { M.said = (M.said || 0) + 1; line(l[1], l[2]); }
    if (M.gap <= .35) return st.caught || 'They caught you on the stairs'; if (M.s <= .05) return true;
    mg(dt, 250, 52, (c, w, h) => { card(c, 0, 0, w, h); txt(c, `${Math.round(18 + M.s / TOPS * 124)} m`, 14, 17, 14, '#ffd23f', 'left', 900); txt(c, 'THEY ARE BEHIND YOU', w - 14, 17, 11, M.gap < 2 ? '#ff7a6b' : '#c9d0d6', 'right'); bar(c, 14, 33, w - 28, 8, M.gap / 5.6, M.gap < 2 ? '#ff5f57' : M.gap < 3.6 ? '#ffb23f' : '#7ee08a'); });
  },
  leave(st, M) { mgOff(); for (const o of M.obs || []) if (o.m) { o.m.visible = false; o.m = null; } (st.foes || []).forEach((_, i) => away('chase' + i)); letGo(); },
  targets() { return []; },
  hud(st) { return { txt: `${st.l}. Up and down to dodge` }; }
};

/* ---------- the chairlift ---------- */
BL.ride = {
  enter(st, M) { M.i = -1; M.said = 0; M.wait = 0; },
  tick(st, M, dt) {
    if (M.i < 0) { M.wait += dt; setBtn(null); for (let i = 0; i < LIFT.n; i++) { const s = chairS(i); if (s > LIFT.loop - 26 || s < 6) { M.i = i; break; } } if (M.i < 0) return; sfx('door'); RIDE.cur = liftNow(M.i); ROOMS.ride.g || 0; INN.z = null; goRide(); G.ctl = () => { player.moving = false; }; G.pose = { mode: 'idle', act: RIDER() }; G.pose2 = { mode: 'idle', act: RIDER() }; camS.yaw = LIFT.a + 2.5; camS.lookT = 2; }
    const c = RIDE.cur = liftNow(M.i), s = chairS(M.i), f = clamp(s / LIFT.len, 0, 1), n = { x: -Math.sin(c.a), y: Math.cos(c.a) }; player.x = c.x + n.x * 6 + Math.cos(c.a) * 2; player.y = c.y + n.y * 6 + Math.sin(c.a) * 2; player.a = G.pose.a = c.a; PAL.x = c.x - n.x * 6 + Math.cos(c.a) * 2; PAL.y = c.y - n.y * 6 + Math.sin(c.a) * 2; PAL.a = G.pose2.a = c.a; hold(G.pose.act, c, n, 6); hold(G.pose2.act, c, n, -6); if (camS.lookT <= 0) camS.yaw += angDiff(LIFT.a + 2.75 + .5 * Math.sin(M.t * .16), camS.yaw) * Math.min(1, dt * .8);
    const l = st.lines && st.lines[M.said]; if (l && s < LIFT.len && s > l[0] * LIFT.len) { M.said++; line(l[1], l[2]); } M.f = f; if (s >= LIFT.len - 8 && s < LIFT.loop / 2) return true;
  },
  leave() { RIDE.cur = null; if (INN.z && INN.z.name === 'ride') { INN.z.g && (INN.z.g.visible = false); INN.z = null; } letGo(); player.x = LIFT.off.x; player.y = LIFT.off.y; player.a = LIFT.off.a; PAL.x = player.x + 11; PAL.y = player.y - 6; },
  targets(st, M) { return M.i >= 0 ? [] : [{ x: LIFT.board.x, y: LIFT.board.y, col: '#ffd23f', lab: '!', r: 26 }]; },
  hud(st, M) { return { txt: M.i < 0 ? 'The next chair is coming' : st.l, bar: M.i < 0 ? null : { l: 'Down to the roses', f: M.f || 0, c: '#ff7eb6' } }; }
};
// sitting in the chair (the floor of the ride is where the feet are) with both hands on the bar
const RIDER = () => ({ pose: 'sit', ph: 0, w: 1, seat: 6.3, air: 1, over: { pose: 'drive', w: 1, ph: 0 }, hands: { R: { p: new THREE.Vector3(), w: [1, 0, 0], k: [0, .45, .9] }, L: { p: new THREE.Vector3(), w: [-1, 0, 0], k: [0, .45, .9] } } });
const hold = (a, c, n, v) => { const h = c.h + 5.2 + BARH; for (const [k, s] of [['R', 2.6], ['L', -2.6]]) a.hands[k].p.set(c.x + Math.cos(c.a) * 7 + n.x * (v + s), h, c.y + Math.sin(c.a) * 7 + n.y * (v + s)); };
const liftNow = i => { const s = chairS(i), p = liftAt(s); return { ...p, h: seatH(s) - 5.2 }; };
function goRide() { const z = ROOMS.ride; if (!z.g) { z.g = new THREE.Group(); z.geos = []; scene.add(z.g); } z.g.visible = true; INN.z = z; z.mode = 'day'; }

/* ---------- a heavy case on small wheels, and a dance floor in the way ---------- */
BL.push = {
  enter(st, M) { M.pat = 1; M.cd = 0; M.w = st.walkers ? st.walkers() : []; G.load = .58; M.a = player.a; M.saidN = 0; },
  tick(st, M, dt) {
    G.load = .58; M.cd -= dt; if (player.moving) M.a += clamp(angDiff(player.a, M.a), -2.6 * dt, 2.6 * dt); const cx = player.x + Math.cos(M.a) * 21, cy = player.y + Math.sin(M.a) * 21; const r = pushOut(cx, cy, 11); let hit = null; if (r) { player.x += r[0]; player.y += r[1]; if (Math.hypot(r[0], r[1]) > .5 && player.moving) hit = 'wall'; } for (const p of M.w) { if (p.gone) continue; const d = dist(p.x, p.y, player.x + Math.cos(M.a) * 21, player.y + Math.sin(M.a) * 21); if (d < 19) { hit = p; const a = Math.atan2(p.y - cy, p.x - cx); p.x += Math.cos(a) * 6; p.y += Math.sin(a) * 6; } }
    if (hit && M.cd <= 0) { M.cd = 1.5; M.pat -= (hit === 'wall' ? .08 : .15) * ez(.15); sfx('thwack', .6); G.shake = 2.5; if (hit !== 'wall') say(hit, pick(['Hey! My foot!', 'Watch it!', 'Is that a fridge?']), true); const l = st.ow[M.saidN++ % st.ow.length]; line(l[0], l[1], 2.6); if (M.pat <= 0) return st.lost || 'The case opened itself'; } M.pat = Math.min(1, M.pat + dt * .012);
    flightCase(true, player.x + Math.cos(M.a) * 21, player.y + Math.sin(M.a) * 21, M.a); G.pose = { act: { pose: 'box', ph: 0, w: 1, quick: .3 }, a: M.a }; if (dist(player.x + Math.cos(M.a) * 14, player.y + Math.sin(M.a) * 14, st.x, st.y) < (st.r || 26)) return true;
  },
  leave() { flightCase(false); G.load = false; G.pose = null; },
  targets(st) { return [{ x: st.x, y: st.y, col: '#ffd23f', lab: '!', r: st.r || 26 }]; },
  hud(st, M) { return { txt: st.l, bar: { l: st.name || 'Patience', f: M.pat ?? 1, c: M.pat < .35 ? '#ff5f57' : '#7ee08a' } }; }
};

/* ---------- patrol cars, and somebody on your back seat who knows their radio ---------- */
BL.shake = {
  enter(st, M) { M.pr = 0; M.n = 0; M.cars = []; M.tt = 2; for (let i = 0; i < st.n; i++) { const s = ambush(ppos(), 260 + i * 170, 620 + i * 200) || (() => { const q = ppos(), r = nearestRoad(q.x + 400 * (i % 2 ? 1 : -1), q.y + 300, 900, e => e.drive); const p = lanePt(r.e, 1, 0, clamp(r.s, 5, r.e.len - 5), [0, 0, 0]); return { x: p[0], y: p[1], a: p[2] }; })(); const c = veh('hunt' + i, 'police', s.x, s.y, s.a, undefined, 'Patrol car'); c.siren = true; c.maxhp = c.hp = 260; c.locked = true; hunter(c, { v: (st.v || 292) * ez(.04) }); M.cars.push(c); } sfx('siren1'); },
  tick(st, M, dt) {
    const L = M.cars.filter(c => c && !c.gone && !c.dead && !c.off); if (!L.length) { M.end = (M.end || 0) + dt; return M.end > 1.4 ? true : undefined; } const q = ppos(); let best = null, bd = 1e9; for (const c of L) { const d = dist(c.x, c.y, q.x, q.y); if (c.hp <= c.maxhp * .22) { c.off = true; c.siren = false; continue; } if (d < bd) { bd = d; best = c; } } M.d = bd; M.near = bd < 620; const ok = M.near && inCar() && spd() > 70; M.pr = clamp(M.pr + (ok ? dt / (st.t || 8) : -dt * .02), 0, 1);
    if ((M.tt -= dt) <= 0) { M.tt = rnd(5, 8); const l = pick(st.talk); line(l[0], l[1], 3); } if (M.pr >= 1 && best) { M.pr = 0; best.off = true; best.siren = false; const k = Object.keys(VEH).find(k => VEH[k] === best); dropVeh(k); const l = st.trick[M.n % st.trick.length]; M.n++; line(l[0], l[1], 4.2); sfx('text'); big(`${L.length - 1} LEFT`, '', '#7ee08a', 1.2); M.tt = 5.5; }
    if (!inCar()) { M.foot = (M.foot || 0) + dt; if (M.foot > 14) return 'They surrounded you'; if (bd < 40) return 'They got you'; } else { M.foot = 0; if (spd() < 25 && bd < 60) { M.stuck = (M.stuck || 0) + dt; if (M.stuck > 3.2) return 'They boxed you in'; } else M.stuck = 0; }
  },
  leave(st, M) { for (const c of M.cars || []) if (c && !c.gone) c.siren = false; for (let i = 0; i < st.n; i++) if (VEH['hunt' + i]) dropVeh('hunt' + i, true); },
  targets(st, M) { return (M.cars || []).filter(c => c && !c.gone && !c.off).map(c => ({ x: c.x, y: c.y, col: (G.T * 4 | 0) % 2 ? '#ff3b3b' : '#3b8bff', lab: '', r: 14, dot: 1 })); },
  hud(st, M) { return { txt: !inCar() ? 'Get back in the car!' : M.near ? `${st.l}. Keep moving` : `${st.l}. Too far, their radio is only noise`, bar: { l: st.name, f: M.pr || 0, c: '#7fb8ff' } }; }
};
