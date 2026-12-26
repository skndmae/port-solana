// The inside of the car you drive: a dashboard whose speedometer works, a screen with the live map, the wheel in your own
// two hands, pillars, seats and a mirror. You sit in it when you look through your own eyes, and you can be seen in it
// through the windows from outside. Measured on each type's own cabin (carmodel.js), so it fits a sports car and a bus.
//   in the car's own space: x forward, y up, z to the right
import * as THREE from 'three';
import { camera, GQ, mergeGeometries, REFL, scene, renderer } from './gfx.js';
import { G, player, clamp, lerp } from './core.js';
import { CT, OWNGLASS, carGeo } from './vehicles.js';
import { cabinInfo } from './carmodel.js';
import { AV, poseAvatar, avatarsReady } from './avatars.js';
import { C as PAL } from './love.js';
import { riding, seatedIn } from './ride.js';

const TILT = .42, RIM = 1.95, HAND = .62, BODY = .72;   // the wheel leans, its size, how far above the middle your hands hold it, and people are built a little bigger than cars here
const S = {};
// where the driver's eyes and the wheel are in this type of car
export function seatOf(type) {
  if (S[type]) return S[type]; const c = cabinInfo(type, CT[type]), h = c.top - c.gy0, big = type === 'van' || type === 'bus', x = c.xA - (type === 'sports' ? 1.7 : big ? 3.4 : 2.7), y = c.gy0 + h * (big ? .52 : .61), z = -c.gB * (type === 'bus' ? .5 : .48);
  const wy = Math.max(c.gy0 + .3, y - 3.55); return S[type] = { c, x, y, z, wx: x + 4.1, wy, top: Math.max(c.gy0 + .45, wy - .15) };
}
const _c = new THREE.Color();
const paint = (g, hex) => { g = g.index ? g.toNonIndexed() : g; const n = g.attributes.position.count, a = new Float32Array(n * 3); _c.set(hex); for (let i = 0; i < n; i++) { a[i * 3] = _c.r; a[i * 3 + 1] = _c.g; a[i * 3 + 2] = _c.b; } g.setAttribute('color', new THREE.BufferAttribute(a, 3)); g.deleteAttribute('uv'); return g; };
const box = (x0, x1, y0, y1, z0, z1, hex) => paint(new THREE.BoxGeometry(Math.abs(x1 - x0), Math.abs(y1 - y0), Math.abs(z1 - z0)).translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), hex);
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _q = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0);
// a flat bar from a to b (w: along the car, d: across it)
const bar = (a, b, w, d, hex) => { _a.set(...a); _b.set(...b); const l = _a.distanceTo(_b), g = new THREE.BoxGeometry(w, l, d); _q.setFromUnitVectors(UP, _b.clone().sub(_a).normalize()); return paint(g.applyQuaternion(_q).translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2), hex); };
// an outline in the side view (x, y), pushed across the car from z0 to z1, with soft edges
const slab = (P, z0, z1, r, hex) => { const s = new THREE.Shape(P.map(p => new THREE.Vector2(...p))); return paint(new THREE.ExtrudeGeometry(s, { depth: Math.max(.05, z1 - z0 - 2 * r), bevelEnabled: r > 0, bevelSize: r, bevelThickness: r, bevelOffset: -r, bevelSegments: 2, curveSegments: 3 }).translate(0, 0, z0 + r), hex); };
const cushion = (x0, x1, y0, y1, z0, z1, r, hex, lean = 0) => { const g = slab([[x0, y0], [x1, y0], [x1, y1], [x0, y1]], z0, z1, r, hex); if (lean) { const cx = (x0 + x1) / 2; g.translate(-cx, -y0, 0).rotateZ(lean).translate(cx, y0, 0); } return g; };

const TRIM = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .82, metalness: 0, side: THREE.DoubleSide }), GRIP = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .55, metalness: .05 }), GLASS = new THREE.MeshStandardMaterial({ color: 0xaebccb, roughness: .04, metalness: 1 }); REFL.add(GLASS);
const cvs = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; return [c.getContext('2d'), t]; };
const [gx, gTex] = cvs(512, 220), [nx, nTex] = cvs(320, 208), LIT = t => new THREE.MeshBasicMaterial({ map: t, toneMapped: false }), GAUGE = LIT(gTex), NAVI = LIT(nTex);
// the car's own shape without the lid between body and cabin, so there is room inside
const OPEN = {};
function clip(P, k, v, s) { const o = []; for (let i = 0; i < P.length; i++) { const a = P[i], b = P[(i + 1) % P.length], da = (a[k] - v) * s, db = (b[k] - v) * s; if (da >= 0) o.push(a); if (da * db < 0) { const t = da / (da - db); o.push(a.map((x, j) => x + (b[j] - x) * t)); } } return o; }
function openGeo(type) {
  if (OPEN[type]) return OPEN[type]; const g = carGeo(type, 0), { c } = seatOf(type), at = ['position', 'normal', 'color'].map(n => g.attributes[n]), out = [[], [], []], x0 = c.xR + .3, x1 = c.xF - .15, zb = c.gB - .2;
  for (const gr of g.groups) for (let i = gr.start; i < gr.start + gr.count; i += 3) { const T = [0, 1, 2].map(j => { const k = g.index ? g.index.getX(i + j) : i + j; return at.flatMap(a => [a.getX(k), a.getY(k), a.getZ(k)]); }), L = out[gr.materialIndex], ny = (T[0][4] + T[1][4] + T[2][4]) / 3, ys = T.map(v => v[1]);
    if (gr.materialIndex !== 0 || ny < .45 || Math.max(...ys) > c.gy0 + 1.3 || Math.min(...ys) < c.gy0 - 2.4) { L.push(...T); continue; }
    const put = P => { for (let j = 1; j < P.length - 1; j++) L.push(P[0], P[j], P[j + 1]); }; put(clip(T, 0, x0, -1)); put(clip(T, 0, x1, 1)); const mid = clip(clip(T, 0, x0, 1), 0, x1, -1); if (mid.length > 2) { put(clip(mid, 2, zb, 1)); put(clip(mid, 2, -zb, -1)); } }
  const G3 = new THREE.BufferGeometry(), all = out.flat(); ['position', 'normal', 'color'].forEach((n, k) => G3.setAttribute(n, new THREE.Float32BufferAttribute(all.flatMap(v => v.slice(k * 3, k * 3 + 3)), 3))); let s = 0; out.forEach((L, m) => { G3.addGroup(s, L.length, m); s += L.length; }); G3.computeBoundingSphere(); return OPEN[type] = G3;
}
const DARKS = '#16181c', DASH = '#23262b', SEATC = '#2b2e34', LIGHT = '#a7a49b', TRIMC = '#5e646b';
const CP = {};
function build(type) {
  if (CP[type]) return CP[type]; const s = seatOf(type), { c } = s, g = new THREE.Group(), P = [], gB = c.gB - .12, big = type === 'van' || type === 'bus', { wx, wy, top } = s, zAt = y => c.gB - c.tumble * (y - c.gy0) - .3, roof = c.top - .62, xB = Math.min(s.x - 2.6, (c.xA + c.xC) / 2 + (type === 'compact' ? .9 : .5)), back = Math.max(c.xR + .6, s.x - (type === 'sports' || type === 'pickup' ? 4.4 : big ? 7 : 13));
  // dashboard: the top falls away to the windscreen, the face under it slopes back to your knees
  P.push(slab([[c.xF + .2, c.gy0 - .25], [c.xF - 1.6, top - .3], [wx + 2.1, top], [wx + 1.35, top - .22], [wx + 1.15, top - 1.1], [wx + 2, top - 1.9], [wx + 3, top - 5.4], [c.xF + .4, top - 5.4]], -gB, gB, .08, DASH));
  P.push(box(wx + 1.02, wx + 1.4, top - 1.32, top - 1.12, -gB + .2, gB - .2, TRIMC));   // a metal strip along it
  P.push(slab([[wx + 2.7, top - .3], [wx + 2.2, wy + 1.42], [wx + 1.1, wy + 1.6], [wx + .62, wy + 1.5], [wx + 1.35, wy + 1.32], [wx + 1.5, top - .3]], s.z - 1.95, s.z + 1.95, .08, DARKS)); for (const k of [-1, 1]) P.push(bar([wx + 1.15, top - .4, s.z + k * 1.86], [wx + 1.05, wy + 1.5, s.z + k * 1.86], .75, .14, DARKS));   // the hood over the instruments
  for (const z of [-gB + 1.1, s.z + 2.75, gB - 1.1]) for (let k = 0; k < 4; k++) P.push(box(wx + .98, wx + 1.2, top - .82 + k * .15, top - .75 + k * .15, z - .65, z + .65, '#0c0d0f'));   // air vents
  // the middle: screen, buttons, gear lever, armrest
  const zm = type === 'bus' ? 1.2 : .25; P.push(box(wx + .82, wx + 1.15, top - .62, top + 1.18, zm - 1.62, zm + 1.62, '#0b0c0e'), box(wx + 1.02, wx + 1.3, top - 1.7, top - 1.42, zm - 1.1, zm + 1.1, '#0c0d0f')); for (let k = 0; k < 5; k++) P.push(box(wx + .94, wx + 1.1, top - 1.62, top - 1.5, zm - .86 + k * .4, zm - .62 + k * .4, TRIMC));
  if (type !== 'bus') { const f = top - 5.2; P.push(slab([[wx + 2.6, f - 1.4], [wx + 2.6, f + 2.2], [wx - .6, f + 1.4], [s.x - 1.6, f + 1.5], [s.x - 1.6, f - 1.4]], -.85, 1.05, .12, DARKS), bar([wx - 1.1, f + 1.3, .1], [wx - 1.3, f + 2.7, .1], .2, .2, TRIMC), box(wx - 1.62, wx - 1, f + 2.6, f + 3.05, -.12, .32, '#0c0d0f')); }
  // pillars, roof and visors
  for (const k of [-1, 1]) { P.push(bar([c.xF - .5, c.gy0 + .1, k * (c.gB - .25)], [c.xA - .1, roof - .1, k * zAt(roof)], .6, .38, '#3a3d42')); if (type !== 'sports') P.push(bar([xB, c.gy0 - .2, k * (c.gB - .2)], [xB, roof, k * zAt(roof)], 1.05, .35, '#3a3d42')); P.push(bar([c.xA, roof - .05, k * zAt(roof)], [back, roof - .1, k * zAt(roof)], .5, .5, '#4a4c50')); }
  P.push(box(c.xA - .1, back, roof - .02, roof + .12, -zAt(roof), zAt(roof), LIGHT), box(c.xA - .5, c.xA + .35, roof - .32, roof + .05, -zAt(roof), zAt(roof), '#4a4c50'));
  for (const k of [-1, 1]) P.push(paint(new THREE.BoxGeometry(1.5, .16, 2.7).rotateZ(-.25).translate(c.xA - 1.1, roof - .32, k * c.gB * .47), '#8f8c84'));
  // doors: a panel with an armrest up to the window
  for (const k of [-1, 1]) { P.push(box(back, c.xF - .6, 2.6, c.gy0 + .28, k * (gB - .08), k * (gB + .18), DASH), box(back, c.xF - .8, c.gy0 + .1, c.gy0 + .36, k * (gB - .34), k * (gB + .2), DARKS), box(s.x - 2.4, s.x + 3, c.gy0 - 2.3, c.gy0 - 1.75, k * (gB - .95), k * gB, SEATC), box(s.x + 1.6, s.x + 2.6, c.gy0 - 1.05, c.gy0 - .8, k * (gB - .3), k * gB, TRIMC)); }
  // seats, floor, the wall or bench behind them
  const y0 = s.y - 9.6, seat = (x, z, w) => { P.push(cushion(x - 1.7, x + 3.1, y0, y0 + 1.5, z - w, z + w, .35, SEATC, .1), cushion(x - 3.1, x - 1.7, y0 + 1, y0 + 7.2, z - w, z + w, .4, SEATC, .2), cushion(x - 3.75, x - 2.85, y0 + 7.4, y0 + 9, z - w * .48, z + w * .48, .32, SEATC, .14)); };
  seat(s.x, s.z, 1.85); if (type !== 'bus') seat(s.x, -s.z, 1.85); if (!big && type !== 'sports' && type !== 'pickup') { const x = s.x - 7.4; P.push(cushion(x - 1.6, x + 2.6, y0, y0 + 1.5, -gB + .5, gB - .5, .35, SEATC, .1), cushion(x - 3, x - 1.7, y0 + 1, y0 + 6.6, -gB + .5, gB - .5, .4, SEATC, .22)); }
  P.push(box(back, wx + 3, y0 - 2.6, y0 - 2.4, -gB, gB, '#101114')); if (type === 'pickup' || big) P.push(box(back - .2, back, y0 - 2.4, big ? roof : c.gy0 + .3, -gB, gB, DASH));
  const trim = new THREE.Mesh(mergeGeometries(P), TRIM); trim.receiveShadow = true; g.add(trim);
  // instruments and the navigation screen
  const gauge = new THREE.Mesh(new THREE.PlaneGeometry(3.3, 1.42), GAUGE); gauge.rotation.set(0, -Math.PI / 2, 0); const gg = new THREE.Group(); gg.add(gauge); gg.rotation.z = -.3; gg.position.set(wx + 1.02, wy + .64, s.z); g.add(gg);
  const navi = new THREE.Mesh(new THREE.PlaneGeometry(2.95, 1.62), NAVI); navi.rotation.y = -Math.PI / 2; navi.position.set(wx + .8, top + .28, zm); g.add(navi);
  // the mirror
  const mir = new THREE.Group(), mz = type === 'bus' ? 0 : .1, dn = type === 'sports' ? .95 : big ? 1.7 : 1.42; mir.add(new THREE.Mesh(paint(new THREE.BoxGeometry(.26, .86, 2.9), '#101114'), TRIM), new THREE.Mesh(paint(new THREE.BoxGeometry(.5, .16, .3).translate(.3, .5, 0), '#101114'), TRIM)); const face = new THREE.Mesh(new THREE.PlaneGeometry(2.7, .7), GLASS); face.rotation.y = -Math.PI / 2; face.position.x = -.14; face.scale.x = -1; mir.add(face); g.userData.face = face; mir.position.set(c.xA + 1.15, roof - dn, mz); mir.rotation.set(0, .3, -.06); g.add(mir);
  // the glass of the door mirrors
  { const b = big ? 1.35 : 1, xm = c.xF - 1.5 * b - .86 * b, ym = c.gy0 + 1.17 * b, z0 = c.gB + .85, z1 = c.hz + .45 * b - .15; for (const k of [-1, 1]) { const m = new THREE.Mesh(new THREE.PlaneGeometry(z1 - z0, .8 * b), GLASS); m.rotation.y = -Math.PI / 2; m.position.set(xm, ym, k * (z0 + z1) / 2); g.add(m); } }
  // the wheel: a rim, three spokes, a hub with the car maker's star of this town
  const w = new THREE.Group(), sp = new THREE.Group(), R = [paint(new THREE.TorusGeometry(RIM, .185, 9, 40).rotateY(Math.PI / 2), '#141518'), paint(new THREE.CylinderGeometry(.62, .7, .42, 22).rotateZ(Math.PI / 2), '#1c1e22'), paint(new THREE.CylinderGeometry(.24, .24, .46, 16).rotateZ(Math.PI / 2), '#b8bec4')];
  for (const a of [0, Math.PI, -Math.PI / 2]) R.push(paint(new THREE.BoxGeometry(.2, .42, RIM - .5).translate(0, 0, (RIM + .5) / 2).rotateX(-a), '#2a2d32')); const wm = new THREE.Mesh(mergeGeometries(R), GRIP); wm.receiveShadow = true; sp.add(wm);
  w.add(sp); w.position.set(wx, wy, s.z); w.rotation.z = -TILT; g.add(w); g.add(new THREE.Mesh(paint(new THREE.CylinderGeometry(.42, .5, 2.6, 12).rotateZ(Math.PI / 2 - TILT).translate(wx + 1.15, wy - .5, s.z), DARKS), TRIM));
  g.visible = false; g.userData.sp = sp; return CP[type] = g;
}

/* ---------- instruments and the map screen, drawn a few times a second ---------- */
let drawT = 0;
function dial(x, y, r, f, max, step, unit, red) {
  const A0 = Math.PI * .8, A1 = Math.PI * 2.2, a = A0 + (A1 - A0) * clamp(f / max, 0, 1); gx.lineWidth = 5; gx.strokeStyle = '#232a32'; gx.beginPath(); gx.arc(x, y, r, A0, A1); gx.stroke(); gx.strokeStyle = '#35c4ff'; gx.beginPath(); gx.arc(x, y, r, A0, a); gx.stroke();
  gx.fillStyle = '#c9d4de'; gx.font = '600 15px Outfit, Arial, sans-serif'; gx.textAlign = 'center'; for (let v = 0; v <= max; v += step) { const q = A0 + (A1 - A0) * v / max; gx.fillStyle = red && v >= red ? '#ff5f57' : '#c9d4de'; gx.fillText(v, x + Math.cos(q) * (r - 19), y + Math.sin(q) * (r - 19) + 5); }
  gx.strokeStyle = '#ff5b3a'; gx.lineWidth = 4; gx.beginPath(); gx.moveTo(x + Math.cos(a) * 12, y + Math.sin(a) * 12); gx.lineTo(x + Math.cos(a) * (r - 6), y + Math.sin(a) * (r - 6)); gx.stroke(); gx.fillStyle = '#0c1014'; gx.beginPath(); gx.arc(x, y, 11, 0, 7); gx.fill(); gx.fillStyle = '#7f8b96'; gx.font = '600 12px Outfit, Arial, sans-serif'; gx.fillText(unit, x, y + r * .52);
}
let rpm = 0, gear = 1;
function drawDash(c, dt) {
  const v = Math.abs(c.vf || 0) * .38, top = [0, 22, 45, 70, 100, 400]; while (gear < 5 && v > top[gear]) gear++; while (gear > 1 && v < top[gear - 1] - 6) gear--; const f = clamp((v - top[gear - 1] * .55) / (top[gear] * .75), 0, 1); rpm = lerp(rpm, .9 + (c.inp.t > 0 ? 2 : .6) * f + f * 3.4 + (c.inp.h ? .8 : 0), Math.min(1, dt * 9));
  gx.fillStyle = '#05070a'; gx.fillRect(0, 0, 512, 220); dial(122, 124, 98, v, 180, 30, 'km/h'); dial(390, 124, 98, rpm, 8, 1, 'x1000 / min', 7);
  gx.textAlign = 'center'; gx.fillStyle = '#fff'; gx.font = '800 50px Outfit, Arial, sans-serif'; gx.fillText(Math.round(v), 256, 98); gx.fillStyle = '#8b98a5'; gx.font = '600 15px Outfit, Arial, sans-serif'; gx.fillText('km/h', 256, 120);
  const h = Math.floor(G.hour), m = Math.floor(G.hour % 1 * 60); gx.fillStyle = '#c9d4de'; gx.font = '700 20px Outfit, Arial, sans-serif'; gx.fillText(`${h}:${String(m).padStart(2, '0')}`, 256, 156); gx.fillStyle = '#35c4ff'; gx.font = '800 24px Outfit, Arial, sans-serif'; gx.fillText((c.vf || 0) < -4 ? 'R' : 'D' + gear, 256, 190);
  const on = (G.T * 2.6 | 0) % 2, st = c.steer || 0; for (const [x, s] of [[222, -1], [290, 1]]) { gx.fillStyle = on && st * s > .22 ? '#3dff7a' : '#18241c'; gx.beginPath(); gx.moveTo(x + s * 14, 34); gx.lineTo(x - s * 4, 22); gx.lineTo(x - s * 4, 46); gx.fill(); }
  if (c.hp < c.maxhp * .35) { gx.fillStyle = '#ff9f1c'; gx.font = '800 22px Outfit, Arial, sans-serif'; gx.fillText('⚠', 256, 40); } gTex.needsUpdate = true;
  const mini = document.querySelector('#mini'); nx.fillStyle = '#0b1218'; nx.fillRect(0, 0, 320, 208); if (mini && mini.width) { const w = mini.width, h2 = w * .5; nx.drawImage(mini, w * .12, (w - h2) / 2 - w * .06, w * .76, h2, 0, 0, 320, 210); } nx.fillStyle = 'rgba(6,12,18,.86)'; nx.fillRect(0, 172, 320, 36); nx.fillStyle = '#fff'; nx.font = '700 17px Outfit, Arial, sans-serif'; nx.textAlign = 'left'; nx.fillText(G.radioName || 'Radio off', 14, 196); nx.textAlign = 'right'; nx.fillStyle = '#ffd23f'; nx.fillText(`${h}:${String(m).padStart(2, '0')}`, 306, 196); nTex.needsUpdate = true;
}

/* ---------- the mirror: the street behind you, drawn small every few frames (not on the lowest graphics) ---------- */
let mrt = null, mcam = null, mmat = null, mN = 0;
function mirror(c, s, g) {
  const f = g.userData.face; if (GQ.level === 'low' || !G.eyesOn) { f.material = GLASS; return; }
  if (!mrt) { mrt = new THREE.WebGLRenderTarget(336, 88, { type: THREE.HalfFloatType }); mcam = new THREE.PerspectiveCamera(17, 336 / 88, 6, 2600); mmat = new THREE.MeshBasicMaterial({ map: mrt.texture, side: THREE.DoubleSide, color: 0xd8dde2 }); } f.material = mmat; if (mN++ % (GQ.level === 'high' ? 2 : 4)) return;
  mcam.position.set(s.c.xR - 3, s.y + 1, 0).applyMatrix4(c.mesh.matrixWorld); mcam.rotation.set(.02, -c.a + Math.PI / 2, 0, 'YXZ'); mcam.updateMatrixWorld(); const auto = renderer.shadowMap.autoUpdate, t = renderer.getRenderTarget(), tm = renderer.toneMapping, av = [AV[0], AV[1]].map(a => a && a.root.visible); renderer.shadowMap.autoUpdate = false; renderer.toneMapping = THREE.NoToneMapping; c.mesh.visible = false; for (const a of [AV[0], AV[1]]) if (a) a.root.visible = false;
  renderer.setRenderTarget(mrt); renderer.clear(); renderer.render(scene, mcam); renderer.setRenderTarget(t); renderer.shadowMap.autoUpdate = auto; renderer.toneMapping = tm; c.mesh.visible = true; [AV[0], AV[1]].forEach((a, i) => { if (a) a.root.visible = av[i]; });
}

/* ---------- every frame ---------- */
let cur = null, curCar = null; const V3 = () => new THREE.Vector3(), eye = V3(), pal = V3(), hR = { p: V3(), w: [0, 1, 0], k: [0, 0, 1] }, hL = { p: V3(), w: [0, 1, 0], k: [0, 0, 1] };
// a hand on the rim: the angle on it (from the right, upwards), which way the thumb points along it, in the driver's own directions (left, up, forward)
function onRim(h, s, th, side, m) {
  const c = Math.cos(th), n = Math.sin(th), ct = Math.cos(TILT), st = Math.sin(TILT), T = (y, z) => [st * y, ct * y, z], p = T(RIM * n, RIM * c), t = T(c * side, -n * side), r = T(n, c), f = [ct, -st, 0];
  h.p.set(s.wx + p[0], s.wy + p[1], s.z + p[2]).applyMatrix4(m); const own = v => [-v[2], v[1], v[0]], a = own(t), k = own([f[0] * .86 + r[0] * .5, f[1] * .86 + r[1] * .5, f[2] * .86 + r[2] * .5]); h.w = a; h.k = k;
}
export function cockpitTick(dt) {
  const c = player.mode === 'car' ? player.car : null, d = c ? Math.hypot(camera.position.x - c.x, camera.position.z - c.y, camera.position.y - c.gh) : 1e9, on = !!c && !c.dead && !c.gone && G.state !== 'title' && !c.cutHid && (G.eyesOn || (GQ.level !== 'low' && d < 230));
  if (cur && (!on || cur.parent !== c.mesh)) { cur.visible = false; if (cur.parent) cur.parent.remove(cur); cur = null; if (curCar && !curCar.gone) curCar.mesh.geometry = carGeo(curCar.type, curCar.lod); curCar = null; } G.inCab = on; if (!on) return;
  const s = seatOf(c.type), g = build(c.type); if (cur !== g) { c.mesh.add(g); g.visible = true; cur = g; curCar = c; } if (c.lod === 0 && c.mesh.geometry !== OPEN[c.type]) c.mesh.geometry = openGeo(c.type);
  c.mesh.updateMatrixWorld(true); const spin = (c.steer || 0) * 3.6, M = c.mesh.matrixWorld; g.userData.sp.rotation.x = spin;
  drawT -= dt; if (drawT <= 0 && (G.eyesOn || d < 60)) { drawT = .11; drawDash(c, .11); }
  mirror(c, s, g); if (!avatarsReady || G.state === 'dead') return; const slip = clamp(spin * .6, -.95, .95);
  // somebody else drives (chapter 5: Abuelita): she sits behind the wheel, you sit next to her and hold something
  if (G.chauf && AV[G.ci] && seatedIn(0)) { const p = G.chauf; eye.set(s.x - 1.6, s.y, s.z).applyMatrix4(M); p.x = p.px = eye.x; p.y = p.py = eye.z; p.a = p.ha = c.a; p.pm = 'sit'; pal.set(s.x - .3, s.y - .1, -s.z).applyMatrix4(M); poseAvatar(G.ci, c.x, c.y, c.a, 'idle', 0, { pose: 'sit', ph: 0, w: 1, eyeAt: pal, scale: BODY, over: { pose: 'tin', ph: 0, w: 1 } }); return; }
  if (AV[G.ci] && seatedIn(0)) { onRim(hR, s, HAND - slip, 1, M); onRim(hL, s, Math.PI - HAND - slip, -1, M); eye.set(s.x, s.y, s.z).applyMatrix4(M); poseAvatar(G.ci, c.x, c.y, c.a, 'idle', 0, { pose: 'drive', ph: 0, w: 1, eyeAt: eye, scale: BODY, hands: { R: hR, L: hL }, quick: .12 }); }
  if (PAL.on && !PAL.hide && PAL.inCar && PAL.car === c && AV[1 - G.ci] && c.type !== 'bus' && seatedIn(1)) { pal.set(s.x - .3, s.y - .1, -s.z).applyMatrix4(M); poseAvatar(1 - G.ci, c.x, c.y, c.a, 'idle', 0, { pose: 'sit', ph: 0, w: 1, eyeAt: pal, scale: BODY }); }
}
// your own car has clear windows while you can look into it
export const cabGlass = c => G.inCab && c === player.car ? OWNGLASS : null;
