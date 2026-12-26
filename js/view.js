// Port Solana: where you look from. From behind yourself, from high above, from down on the pavement looking up, or through
// your own eyes; on foot and in the car. The mouse wheel, two fingers or + and - zoom, dragging turns and tilts as far as it
// goes. What you set stays that way: on foot and in a car each have their own distance and tilt, and the save remembers them.
//   zoom all the way in and a bit further: you are in your own head. Zoom out: you step out again
import * as THREE from 'three';
import { camera, GQ } from './gfx.js';
import { G, player, camS, groundH, solidAt3, clamp, lerp, rnd, angDiff, save, INN } from './core.js';
import { AV, CUT, cutNear } from './avatars.js';
import { B as MOVE } from './body.js';
import { riding } from './ride.js';
import { touch, drag, releaseSticks, toast } from './game.js';
import { seatOf } from './cockpit.js';

const TOUCH = ('ontouchstart' in window) || navigator.maxTouchPoints > 0, $ = s => document.querySelector(s), cv = $('#c'), smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
// distance as a multiple of the usual one (lo, hi), and the usual tilt. Tilt: 0 level, 1.54 straight down from above, below 0 from low down looking up
const FOOT = { lo: .34, hi: 9 }, CAR = { lo: .6, hi: 10 }, LOW = -1.2, HIGH = 1.54;
export const freshView = () => ({ eyes: 0, follow: 1, mouse: 0, zf: 1, zc: 1, pf: .28, pc: null });
G.view = freshView(); camS.pe = .06; camS.eb = 0;
const car = () => player.mode === 'car' && player.car ? player.car : null, tall = () => camera.aspect < .8;
const usual = c => c ? (tall() ? .3 : .25) : .28, tiltOf = c => c ? G.view.pc ?? usual(1) : G.view.pf;
export const lookBusy = () => drag.id !== null || !!pinch;
let saveT = 0; const later = () => { clearTimeout(saveT); saveT = setTimeout(save, 1200); };

/* ---------- choosing a view ---------- */
export function setView(m) {
  const v = G.view, c = car(), Z = c ? 'zc' : 'zf', P = c ? 'pc' : 'pf'; v.eyes = m === 'eyes' ? 1 : 0; camS.lookT = Math.min(camS.lookT, .2);
  if (m === 'me') { v[Z] = 1; v[P] = usual(c); } else if (m === 'top') { v[Z] = c ? 4.2 : 4.6; v[P] = 1.46; } else if (m === 'low') { v[Z] = c ? .95 : .8; v[P] = -.42; } else camS.pe = .06;
  if (m === 'eyes') { grab(); askClick(); } else if (locked() && !v.mouse) document.exitPointerLock();
  toast(m === 'eyes' ? 'Through your own eyes' : m === 'top' ? 'From above' : m === 'low' ? 'From down on the pavement' : 'With you in the picture', 1.8); paint(); later();
}
export const viewNow = () => { const v = G.view, p = tiltOf(car()); return v.eyes ? 'eyes' : p > 1.1 ? 'top' : p < -.15 ? 'low' : 'me'; };
const cycle = () => setView({ me: 'eyes', eyes: 'top', top: 'me', low: 'me' }[viewNow()]);
export function behind() { const c = car(); camS.yaw = c ? c.a : player.a; camS.lookT = 0; if (G.view.eyes) camS.pe = .06; paint(); }
// k above 1: further away, below 1: closer
let edgeT = 0, lastT = 0;
export function zoom(k) {
  if (G.state !== 'play' || !(k > 0)) return; const v = G.view, now = performance.now(), fresh = now - lastT > 260, c = car(); lastT = now; const R = c ? CAR : FOOT, Z = c ? 'zc' : 'zf';
  if (v.eyes) { if (k > 1.004 && now - edgeT > 350) { v.eyes = 0; v[Z] = R.lo * 1.15; edgeT = now; if (locked() && !v.mouse) document.exitPointerLock(); paint(); later(); } return; }
  const z0 = v[Z], z = clamp(z0 * k, R.lo, R.hi); v[Z] = z; if (k < 1 && z <= R.lo * 1.001 && z0 <= R.lo * 1.001 && fresh) { edgeT = now; setView('eyes'); return; } paint(); later();   // (a new go at it, not the end of the same scroll)
}
// turning and tilting by a drag or the mouse (pixels)
export function look(dx, dy) {
  const v = G.view, c = car(); camS.yaw += dx * (v.eyes ? .0052 : .007); camS.lookT = 1.6;
  if (v.eyes) camS.pe = clamp(camS.pe + dy * .0042, -1.25, 1.35); else { camS.pitch = clamp(camS.pitch + dy * .005, LOW, HIGH); v[c ? 'pc' : 'pf'] = camS.pitch; paint(); later(); }
}

/* ---------- mouse, wheel, fingers, keys ---------- */
const canLock = !!cv.requestPointerLock && matchMedia('(any-pointer: fine)').matches && !matchMedia('(pointer: coarse)').matches;
const locked = () => document.pointerLockElement === cv, wantLock = () => canLock && G.state === 'play' && (G.view.eyes || G.view.mouse) && $('#viewp').classList.contains('hide');
export const mouseHeld = locked;
let again = false; function grab() { if (!wantLock() || locked() || window.__noLock) return; try { const p = cv.requestPointerLock(); if (p && p.catch) p.catch(() => { }); } catch (e) { } }
let told = 0;
document.addEventListener('pointerlockchange', () => { if (locked()) { if (told++ < 2) toast('Move the mouse to look around  ·  Esc lets go of it', 2.6); } else if (!again && G.state === 'play' && (G.view.eyes || G.view.mouse)) toast('Click the picture to look around with the mouse again', 2.2); });
// the browser only hands over the mouse after a click or a key, not after a scroll: say so
const askClick = () => setTimeout(() => { if (canLock && wantLock() && !locked() && !window.__noLock) toast('Click the picture to look around with the mouse', 2.6); }, 1900);
addEventListener('wheel', e => { if (G.state !== 'play' || (e.target.closest && e.target.closest('.panel'))) return; e.preventDefault(); const d = clamp(e.deltaY * (e.deltaMode === 1 ? 30 : 1), -60, 60); if (d) zoom(Math.exp(d * (e.ctrlKey ? .011 : .0022))); }, { passive: false });
// a click in the picture takes the mouse (and is not a punch)
addEventListener('pointerdown', e => { if (e.target === cv && e.pointerType === 'mouse' && e.button === 0 && wantLock() && !locked() && !window.__noLock) { e.stopImmediatePropagation(); grab(); } else if (e.target === cv && G.state === 'play') closeView(); }, true);
cv.addEventListener('pointermove', e => { if (locked()) look(e.movementX || 0, e.movementY || 0); });
// two fingers: apart is closer, together is further away, moving both turns and tilts. The finger on the stick does not count
const pts = new Map(); let pinch = null;
const meet = (a, b) => { const A = pts.get(a), B = pts.get(b); return { a, b, d: Math.hypot(A.x - B.x, A.y - B.y) || 1, mx: (A.x + B.x) / 2, my: (A.y + B.y) / 2 }; };
// (these listen before everybody else, and keep what belongs to a pinch to themselves)
addEventListener('pointerdown', e => {
  if (e.target !== cv || e.pointerType === 'mouse' || G.state !== 'play') return; pts.set(e.pointerId, { x: e.clientX, y: e.clientY, t: performance.now() }); if (pinch) return;
  const free = [...pts.keys()].filter(id => id !== touch.jid), all = [...pts.entries()];
  const take = () => { e.stopImmediatePropagation(); try { cv.setPointerCapture(e.pointerId); } catch (_) { } };
  if (free.length >= 2) { pinch = meet(free[free.length - 2], free[free.length - 1]); releaseSticks(false); take(); }
  else if (all.length === 2 && Math.abs(all[0][1].t - all[1][1].t) < 260 && Math.hypot(touch.jx, touch.jy) < .4) { pinch = meet(all[0][0], all[1][0]); releaseSticks(true); take(); }   // both came down together: that is a pinch, wherever they are
}, true);
addEventListener('pointermove', e => { const p = pts.get(e.pointerId); if (!p) return; p.x = e.clientX; p.y = e.clientY; if (!pinch || (e.pointerId !== pinch.a && e.pointerId !== pinch.b)) return; e.stopImmediatePropagation(); const n = meet(pinch.a, pinch.b); zoom(clamp(pinch.d / n.d, .7, 1.4)); look((n.mx - pinch.mx) * .8, (n.my - pinch.my) * .8); pinch = n; }, true);
const up = e => { if (!pts.delete(e.pointerId) || !pinch || (e.pointerId !== pinch.a && e.pointerId !== pinch.b)) return; const o = e.pointerId === pinch.a ? pinch.b : pinch.a, p = pts.get(o); pinch = null; if (p) { drag.id = o; drag.lx = p.x; drag.ly = p.y; } };
for (const ev of ['pointerup', 'pointercancel']) addEventListener(ev, up, true);
export function dropFinger(id) { if (pts.has(id)) up({ pointerId: id }); }   // (it has left without saying so: game.js keeps watch)
const held = { in: null, out: null };
// letters go by what is printed on the key (Y and Z change places on a German keyboard)
export const isKey = (e, L) => { const k = e.key && e.key.length === 1 ? e.key.toUpperCase() : ''; return k >= 'A' && k <= 'Z' ? k === L : e.code === 'Key' + L; };
addEventListener('keydown', e => { if (G.state !== 'play' || e.metaKey || e.ctrlKey) return; if (e.key === '+' || e.key === '=') held.in = e.code; else if (e.key === '-' || e.key === '_') held.out = e.code; else if (e.repeat) return; else if (isKey(e, 'C')) cycle(); else if (isKey(e, 'Z')) behind(); });
addEventListener('keyup', e => { for (const k in held) if (held[k] === e.code) held[k] = null; }); addEventListener('blur', () => { held.in = held.out = null; pts.clear(); pinch = null; });

/* ---------- the panel behind the CAM button ---------- */
const pos = (v, a, b) => (v - a) / (b - a) * 100, RZ = c => c ? CAR : FOOT;
function paint() {
  const el = $('#viewp'); if (!el || el.classList.contains('hide')) return; const v = G.view, c = car(), R = RZ(c), now = viewNow(); for (const [id, m] of [['#vMe', 'me'], ['#vEyes', 'eyes'], ['#vTop', 'top'], ['#vLow', 'low']]) { $(id).classList.toggle('on', now === m); $(id).setAttribute('aria-pressed', now === m); }
  $('#vZoom').value = 100 - pos(Math.log(c ? v.zc : v.zf), Math.log(R.lo), Math.log(R.hi)); $('#vZoom').disabled = !!v.eyes; $('#vTilt').value = v.eyes ? pos(camS.pe, -1.25, 1.35) : pos(tiltOf(c), LOW, HIGH); $('#vFollow').textContent = `Turns with me: ${v.follow ? 'on' : 'off'}`; $('#vFollow').classList.toggle('on', !!v.follow); const m = $('#vMouse'); m.classList.toggle('hide', !canLock); m.textContent = `Mouse always looks: ${v.mouse ? 'on' : 'off'}`; m.classList.toggle('on', !!v.mouse);
}
function closeView() { $('#viewp').classList.add('hide'); }
function openView() { const el = $('#viewp'); if (!el.classList.contains('hide')) { closeView(); return; } if (locked()) document.exitPointerLock(); el.classList.remove('hide'); paint(); }
{ const on = (id, f, ev = 'click') => $(id).addEventListener(ev, e => { e.stopPropagation(); if (ev === 'click') e.currentTarget.blur(); f(e); });
  on('#bCam', () => { if (G.state === 'play') openView(); }); on('#vMe', () => setView('me')); on('#vEyes', () => { closeView(); setView('eyes'); }); on('#vTop', () => setView('top')); on('#vLow', () => setView('low')); on('#vX', closeView); on('#vBack', behind);
  on('#vIn', () => zoom(.8)); on('#vOut', () => zoom(1.25)); on('#vFollow', () => { G.view.follow = G.view.follow ? 0 : 1; camS.lookT = 0; paint(); later(); }); on('#vMouse', () => { G.view.mouse = G.view.mouse ? 0 : 1; paint(); later(); });
  on('#vZoom', e => { const c = car(), R = RZ(c); if (!G.view.eyes) { G.view[c ? 'zc' : 'zf'] = Math.exp(Math.log(R.lo) + (100 - e.target.value) / 100 * (Math.log(R.hi) - Math.log(R.lo))); later(); } }, 'input');
  on('#vTilt', e => { const v = G.view, x = e.target.value / 100; camS.lookT = 1.6; if (v.eyes) camS.pe = lerp(-1.25, 1.35, x); else { camS.pitch = lerp(LOW, HIGH, x); v[car() ? 'pc' : 'pf'] = camS.pitch; later(); } for (const [id, m] of [['#vMe', 'me'], ['#vTop', 'top'], ['#vLow', 'low']]) $(id).classList.toggle('on', viewNow() === m); }, 'input');
  $('#vHelp').textContent = TOUCH ? 'Two fingers: zoom. One finger on the right: turn and tilt. Zoom right in to look through your own eyes.' : 'Wheel or + and -: zoom. Drag: turn and tilt. C: next view. Z: behind me. Zoom right in to look through your own eyes.';
}

/* ---------- the camera itself ---------- */
// moves you pick from the menu, being knocked over, getting in and out: you see those from outside
const showMe = () => player.downT > 0 || (MOVE.emo && MOVE.emo !== 'phone') || !!riding(0);
const A = { p: new THREE.Vector3(), yaw: 0, pitch: 0, roll: 0, fov: 62 }, E = { p: new THREE.Vector3(), yaw: 0, pitch: 0, roll: 0, fov: 70 }, qa = new THREE.Quaternion(), qe = new THREE.Quaternion(), eu = new THREE.Euler(0, 0, 0, 'YXZ');
const turnTo = (o, q) => q.setFromEuler(eu.set(-o.pitch, -o.yaw - Math.PI / 2, o.roll));
let lift = 0, liftTo = 0, liftT = 0, lastA = null, lastC = null;
function outside(dt, c) {
  const v = G.view, t = c || player, gy = groundH(t.x, t.y) + (c ? c.h : 0), sp = c ? Math.hypot(c.vx, c.vy) : 0, up = tall(), z = c ? v.zc : v.zf; let want = (c ? (66 + sp * (up ? .12 : .07)) * (up ? 1.55 : 1) : up ? 56 : 50) * z; const auto = v.follow && camS.lookT <= 0, going = !c && player.moving && player.fwd > .3;
  // on a phone, the camera behind a car turns with the car, as it does through your eyes. If it only followed, you would see every turn of the wheel a
  // moment too late, steer against it a moment too late, and so on: the car would swing from side to side
  if (TOUCH && auto && c && lastC === c && lastA !== null) { const d = clamp(angDiff(c.a, lastA) * .88, -2.6 * dt, 2.6 * dt), k = Math.cos(d), s = Math.sin(d), x = camS.x - t.x, y = camS.z - t.y; camS.yaw += d; camS.x = t.x + x * k - y * s; camS.z = t.y + x * s + y * k; }
  if (auto) { if (c) camS.yaw += angDiff(c.a, camS.yaw) * Math.min(1, (2.2 + sp / 160) * dt); else if (going) camS.yaw += angDiff(player.a, camS.yaw) * Math.min(1, 1.3 * dt); }
  if (INN.z) want = Math.min(want, INN.z.far); camS.dist = lerp(camS.dist, want, Math.min(1, dt * (Math.abs(want - camS.dist) > 14 ? 7 : 3))); if (!lookBusy()) camS.pitch = lerp(camS.pitch, tiltOf(c), Math.min(1, dt * 5));
  const D = camS.dist, far = D > 100 * (c && up ? 1.5 : 1), ty = gy + (c ? 13 : 17);
  // how much of the way back is free in a direction (1: all of it)
  const room = (yaw, p, wide) => { const cd = Math.cos(p) * D, ch = Math.sin(p) * D, c1 = Math.cos(yaw) * cd, s1 = Math.sin(yaw) * cd, wx = wide ? -Math.sin(yaw) * 7 : 0, wy = wide ? Math.cos(yaw) * 7 : 0, n = clamp(Math.ceil(D / 9), 14, 44); for (let i = 1; i <= n; i++) { const f = i / n, x = t.x - c1 * f, y = t.y - s1 * f, h = ty + ch * f; if (solidAt3(x, y, h) || (wide && f > .25 && (solidAt3(x + wx, y + wy, h) || solidAt3(x - wx, y - wy, h)))) return (i - 1) / n; } return 1; };
  // zoomed far out with houses in the way: the camera climbs until it can see you over the roofs
  liftT -= dt; if (!far || camS.pitch < 0) liftTo = 0; else if (liftT <= 0) { liftT = .12; let l = 0; while (camS.pitch + l < 1.5 && room(camS.yaw, camS.pitch + l) < .98) l += .09; liftTo = l; } lift = lerp(lift, liftTo, Math.min(1, dt * (liftTo > lift ? 4 : 1.4)));
  const pit = clamp(camS.pitch + lift, LOW, HIGH); let free = room(camS.yaw, pit);
  if (!c && !far && auto && free < .55 && !going && z < 1.4 && pit > 0 && pit < .8) { let best = 0, bs = free; for (const o of [.4, -.4, .8, -.8, 1.2, -1.2, 1.6, -1.6, 2.1, -2.1]) { const r = room(camS.yaw + o, pit, 1) - Math.abs(o) * .1; if (r > bs + .15) { bs = r; best = o; } } if (best) { camS.yaw += clamp(best, -2.4 * dt, 2.4 * dt); free = room(camS.yaw, pit); } }
  let cd = Math.cos(pit) * D; const ch = Math.sin(pit) * D, cy = Math.cos(camS.yaw), sy = Math.sin(camS.yaw), low = smooth(0, -.25, pit);
  if (pit < -.38) cd = Math.min(cd, Math.max(c ? c.l / 2 + 13 : 15, (c ? 12 : 19) / Math.tan(-pit - .36)));   // looking steeply up: closer, so you stay in the picture
  if (far && free < 1) { let f = 1; while (f > .1 && solidAt3(t.x - cy * cd * f, t.y - sy * cd * f, ty + ch * f)) f -= .06; free = f; }   // never inside a house, but one may stand between you for a moment
  const f2 = free < 1 ? Math.max(.12, free) : 1, tight = c ? 0 : Math.max(far ? 0 : clamp((.62 - f2) / .4, 0, 1), smooth(.8, .4, z) * .9); let px = t.x - cy * cd * f2, pz = t.y - sy * cd * f2, py = lerp(ty, ty + ch, f2) + (f2 < 1 && !far ? (1 - f2) * (c ? 14 : 6) : 0);
  if (tight > 0) { const sx = -sy * 7 * tight, sz = cy * 7 * tight; for (const s of [1, -1]) if (!solidAt3(px + sx * s * 1.3, pz + sz * s * 1.3, py)) { px += sx * s; pz += sz * s; break; } }   // over the shoulder
  py = Math.max(py, groundH(px, pz) + lerp(4, 2.3, low)); const k = 1 - Math.exp(-dt * 9); camS.x = lerp(camS.x, px, k); camS.y = lerp(camS.y, py, k); camS.z = lerp(camS.z, pz, k);
  const ahead = (c && up ? 34 : 14 + tight * 30) * Math.cos(Math.max(0, pit)), dx = t.x + cy * ahead - camS.x, dz = t.y + sy * ahead - camS.z, dy = ty + 2 + tight * 2 - camS.y, dh = Math.hypot(dx, dz);
  A.p.set(camS.x, camS.y, camS.z); A.yaw = dh > 2 ? Math.atan2(dz, dx) : camS.yaw; A.pitch = Math.atan2(-dy, dh); if (pit < 0) A.pitch = Math.min(A.pitch, pit); A.fov = GQ.baseFov + (c ? Math.min(14, sp / 32) : 0);
  G.camNear = !c && Math.hypot(camS.x - t.x, camS.z - t.y, camS.y - gy - 19) < 10;   // so close that only hair would be in the picture: syncHeroes leaves you out
}
function inside(dt, c) {
  const auto = G.view.follow && camS.lookT <= 0, up = tall();
  if (c) { const s = seatOf(c.type), sp = Math.hypot(c.vx, c.vy); if (lastC === c && lastA !== null) camS.yaw += angDiff(c.a, lastA); let off = clamp(angDiff(camS.yaw, c.a), -2.75, 2.75); if (auto) off *= Math.exp(-dt * 5); camS.yaw = c.a + off; if (auto) camS.pe = lerp(camS.pe, .06, Math.min(1, dt * 4));
    c.mesh.position.set(c.x, c.gh + c.h, c.y); c.mesh.rotation.set(c.roll, -c.a, c.pitch); c.mesh.updateMatrixWorld(true); const lean = off * .12;   // (you lean a little into the window you look out of)
    E.p.set(s.x + Math.abs(lean) * .8, s.y, s.z + lean * 1.6).applyMatrix4(c.mesh.matrixWorld); E.yaw = camS.yaw; E.pitch = camS.pe - c.pitch * .7 * Math.cos(off); E.roll = -c.roll * .6 * Math.cos(off); E.fov = (up ? 80 : 66) + Math.min(9, sp / 48); return; }
  const e = AV[G.ci] && AV[G.ci].eye || { f: 1.6, u: 22, s: 0 }, a = player.a, ca = Math.cos(a), sa = Math.sin(a), gy = groundH(player.x, player.y); let x = player.x + ca * e.f - sa * e.s, y = player.y + sa * e.f + ca * e.s; if (solidAt3(x, y, gy + e.u)) { x = player.x; y = player.y; }
  E.p.set(x, gy + e.u, y); E.yaw = camS.yaw; E.pitch = camS.pe; E.roll = 0; E.fov = (up ? 80 : 68) + (player.moving && player.run ? 4 : 0);
}
export function playCamera(dt) {
  const v = G.view, c = car(); if (!lookBusy()) camS.lookT -= dt; if (G.state === 'play') { if (held.in) zoom(Math.exp(-dt * 1.5)); if (held.out) zoom(Math.exp(dt * 1.5)); }
  if (locked() && !wantLock() && G.state !== 'dead') { again = true; document.exitPointerLock(); } else if (again && !locked() && wantLock()) { again = false; grab(); }
  const to = v.eyes && !showMe() && G.state !== 'dead' ? 1 : 0; camS.eb = clamp(camS.eb + Math.sign(to - camS.eb) * dt / .3, Math.min(to, camS.eb), Math.max(to, camS.eb)); const b = smooth(0, 1, camS.eb);
  if (b < 1) outside(dt, c); if (b > 0) inside(dt, c); lastA = c ? c.a : null; lastC = c;
  if (b >= 1) { camS.x = E.p.x; camS.y = E.p.y; camS.z = E.p.z; camS.dist = c ? 40 : 16; camS.pitch = tiltOf(c); lift = 0; G.camNear = false; }
  G.shake = Math.max(0, (G.shake || 0) - dt * 12); const s = G.shake * (b > .5 ? .35 : 1);
  if (b <= 0) { camera.position.copy(A.p); turnTo(A, camera.quaternion); } else if (b >= 1) { camera.position.copy(E.p); turnTo(E, camera.quaternion); } else { camera.position.lerpVectors(A.p, E.p, b); turnTo(A, qa); turnTo(E, qe); camera.quaternion.slerpQuaternions(qa, qe, b); }
  if (s > 0) { camera.position.x += rnd(-s, s); camera.position.y += rnd(-s, s); camera.position.z += rnd(-s, s); }
  const fv = b >= 1 ? E.fov : b <= 0 ? A.fov : lerp(A.fov, E.fov, b), f = Math.abs(camera.fov - fv) > .05 ? lerp(camera.fov, fv, b > 0 && b < 1 ? .5 : .08) : camera.fov, nr = INN.z && INN.z.near ? INN.z.near : b > .5 ? .6 : 1; if (f !== camera.fov || camera.near !== nr) { camera.fov = f; camera.near = nr; camera.updateProjectionMatrix(); }
  G.eyesOn = b > .5; const out = b > 0 && b < 1 ? camera.position.distanceTo(E.p) : 0;
  cutNear(b <= 0 ? 0 : b >= 1 ? (c ? 2.5 : 3.4) : out < 11 ? out + 4.5 : 0);   // (on the way out of your head all of the head is left out, or eyes and teeth fly in the air)
  const dot = b > .9 && !c; if (dot !== playCamera.dot) { playCamera.dot = dot; $('#aimdot').classList.toggle('hide', !dot); }
}
// scenes and the title have their own cameras: what only belongs to your own eyes goes back
export function outOfEyes() { if (G.eyesOn || CUT.value) { G.eyesOn = false; cutNear(0); camS.eb = 0; } if (camera.near !== 1) { camera.near = 1; camera.updateProjectionMatrix(); } if (playCamera.dot) { playCamera.dot = false; $('#aimdot').classList.add('hide'); } if (locked() && !wantLock() && G.state !== 'dead') { again = true; document.exitPointerLock(); } }
// where the eyes of the hero are, in their own directions (forward, up, to the right): measured after posing, calmed down a little
export function measureEye(dt) {
  const a = AV[G.ci]; if (!a || !a.rig.bones.LeftEye) return; const m = a.root.position, l = a.rig.bones.LeftEye.getWorldPosition(qv), r = a.rig.bones.RightEye.getWorldPosition(rv), x = (l.x + r.x) / 2 - m.x, y = (l.y + r.y) / 2 - m.y, z = (l.z + r.z) / 2 - m.z, w = Math.PI / 2 - a.root.rotation.y, c = Math.cos(w), s = Math.sin(w), n = { f: x * c + z * s + .35, u: y, s: -x * s + z * c };
  if (!a.eye || Math.abs(a.eye.u - n.u) > 14) a.eye = n; else { const k = 1 - Math.exp(-dt * 9); for (const q in n) a.eye[q] = lerp(a.eye[q], n[q], k); }
}
const qv = new THREE.Vector3(), rv = new THREE.Vector3();
