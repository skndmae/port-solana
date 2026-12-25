// Dortmund's two big landmarks, built by hand on their official outlines, because the land registry only knows them as
// plain blocks: the Florianturm (208.56 m, you can see it from all over town) and the stadium with its eight yellow
// pylons (62 m), its glass corners, its stands and a pitch you can walk onto through the tunnel in the south-west.
import * as THREE from 'three';
import { scene, camera, canvasTex, mergeGeometries, snowFx, glowTex, REFL, STATIC_LIGHTS, HEADS } from './gfx.js';
import { G, CLUBF } from './core.js';
import { BLD, CD, K, HK, KERB, addProp, addCircle, nearestWalk } from './city.js';

const TAU = Math.PI * 2, lerp = (a, b, t) => a + (b - a) * t, clamp = (v, a, b) => Math.max(a, Math.min(b, v)), smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const world = (mx, my) => [(mx - CD.X0) * K, (my - CD.Y0) * K];   // real metres east and south of the map's centre to game units
const _c = new THREE.Color();
// everything below is modelled in metres and painted with vertex colours, so one landmark is a handful of draw calls
function paint(g, hex) { g = g.index ? g.toNonIndexed() : g; const n = g.attributes.position.count, a = new Float32Array(n * 3); _c.set(hex); for (let i = 0; i < n; i++) { a[i * 3] = _c.r; a[i * 3 + 1] = _c.g; a[i * 3 + 2] = _c.b; } g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; }
const box = (w, h, d, x, y, z, hex, ry = 0) => paint(new THREE.BoxGeometry(w, h, d).rotateY(ry).translate(x, y, z), hex);
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _q = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0);
function bar(a, b, r, hex, n = 6) { _a.set(...a); _b.set(...b); const l = _a.distanceTo(_b), g = new THREE.CylinderGeometry(r, r, l, n, 1, true); _q.setFromUnitVectors(UP, _b.clone().sub(_a).normalize()); g.applyQuaternion(_q).translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2); return paint(g, hex); }
// quads from corner points, flat shaded; uv per corner when the material has a picture
class Quads { constructor() { this.p = []; this.c = []; this.u = []; }
  tri(a, b, c, col, ua, ub, uc) { this.p.push(...a, ...b, ...c); for (let i = 0; i < 3; i++) this.c.push(col.r, col.g, col.b); this.u.push(...(ua || [0, 0]), ...(ub || [0, 0]), ...(uc || [0, 0])); }
  quad(a, b, c, d, hex, uv) { const col = _c.set(hex).clone(), [q, r, s, t] = uv || []; this.tri(a, b, c, col, q, r, s); this.tri(a, c, d, col, q, s, t); return this; }
  geo() { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(this.u, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3)); g.computeVertexNormals(); return g; } }
const std = o => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .85, metalness: 0, ...o });
const mesh = (root, g, m, cast = true) => { const o = new THREE.Mesh(Array.isArray(g) ? mergeGeometries(g) : g, m); o.castShadow = cast; o.receiveShadow = true; root.add(o); return o; };
const redLight = (root, x, y, z, s) => { const o = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0xff3a28, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, fog: false })); o.position.set(x, y, z); o.userData.s = s; root.add(o); return o; };

/* ---------- the Florianturm ---------- */
export const FLO = BLD.find(b => b.name === 'Florianturm'); const tower = new THREE.Group(), lamps = []; let towerGlass = null, towerWall = null;
export const TOWER = { rail: null, deck: 141.88 };   // rail: the railing of the platform (the deck you can stand on brings its own)
// haze: how far the tower has faded into the air (0..1), foot: melt the lowest storeys into the horizon when it is far away
const hz = { uHz: { value: 0 }, uHc: { value: new THREE.Color() }, uFoot: { value: 0 }, uA: { value: 1 }, uDk: { value: 1 } };
function farFx(m) {
  const prev = m.onBeforeCompile, key = m.customProgramCacheKey; m.fog = false; m.transparent = true;
  m.onBeforeCompile = (sh, r) => { if (prev) prev.call(m, sh, r); Object.assign(sh.uniforms, hz);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying float vFloH;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvFloH = position.y;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vFloH; uniform float uHz, uFoot, uA, uDk; uniform vec3 uHc;').replace('#include <fog_fragment>', 'gl_FragColor.rgb = mix(uDk * gl_FragColor.rgb, uHc, uHz); gl_FragColor.a *= uA * mix(1.0, smoothstep(12.0, 70.0, vFloH), uFoot);'); };
  m.customProgramCacheKey = () => (key ? key.call(m) : '') + '|flo'; return m;
}
if (FLO) {
  FLO.art = 1; const lathe = (pts, hex, n = 28) => { const g = new THREE.LatheGeometry(pts.map(([r, h]) => new THREE.Vector2(r, h)), n), u = g.attributes.uv, p = g.attributes.position; for (let i = 0; i < u.count; i++) u.setXY(i, u.getX(i) * 4, p.getY(i) / 9); return paint(g, hex); };
  // poured concrete: a faint line every lift of the climbing formwork, and rain streaks
  const conc = canvasTex(128, 256, x => { x.fillStyle = '#fff'; x.fillRect(0, 0, 128, 256); for (let i = 0; i < 90; i++) { x.fillStyle = `rgba(70,66,58,${.02 + Math.random() * .05})`; x.fillRect(Math.random() * 128, Math.random() * 200, 1 + Math.random() * 3, 40 + Math.random() * 160); } x.fillStyle = 'rgba(60,56,50,.22)'; for (let k = 0; k < 3; k++) x.fillRect(0, k * 85.3, 128, 2); });
  conc.wrapS = conc.wrapT = THREE.RepeatWrapping;
  const wall = towerWall = std({ map: conc, emissive: 0x4a7a62, emissiveIntensity: 0 }), glass = towerGlass = std({ color: 0x5b6b78, roughness: .12, metalness: .55, emissive: 0xffc27a, emissiveIntensity: 0 }), C = '#c4bfb4', W = '#e6e5df', W2 = '#cfd0cc', RED = '#c23a2c';
  REFL.add(glass); snowFx(wall, 'plain');
  const parts = [
    lathe([[5.4, -1], [5, 3], [4.4, 12], [3.8, 40], [3.35, 80], [3.05, 112], [2.95, 127]], C),
    // the pod: service floors, the revolving restaurant at 137.46 m (14.46 m across), the platform at 141.88 m
    lathe([[2.9, 126.4], [5, 128.6], [6.9, 130.4], [7.15, 130.8], [7.15, 133], [7.45, 133.1], [7.45, 133.7], [6.75, 133.8]], W), lathe([[6.7, 136.2], [7.5, 136.3], [7.5, 137.3], [6.95, 137.46]], W), lathe([[7.1, 140.6], [7.8, 140.7], [7.8, 141.7], [7.6, 141.88], [0, 141.88]], W),
    lathe([[4.3, 141.88], [4.3, 145.1], [5, 145.2], [5, 145.7], [0, 145.8]], W2), lathe([[2.5, 145.8], [2.25, 165], [0, 165]], C),
    ...[150.4, 156.8].map(h => lathe([[2.3, h], [4.5, h], [4.5, h + .4], [2.3, h + .4]], W2)),
    ...Array.from({ length: 6 }, (_, k) => { const a = k * 1.05 + .4, h = k % 2 ? 152.3 : 158.6; return paint(new THREE.CylinderGeometry(1.5, 1.35, .8, 14).rotateZ(Math.PI / 2).translate(4.1, h, 0).rotateY(a), W); }),
    ...Array.from({ length: 4 }, (_, k) => lathe([[1.15, 165 + k * 4.8], [1.1, 169.8 + k * 4.8], [0, 169.8 + k * 4.8]], k % 2 ? W : RED, 12)), ...Array.from({ length: 5 }, (_, k) => lathe([[.46, 184.2 + k * 4.3], [.4, 188.5 + k * 4.3], [0, 188.5 + k * 4.3]], k % 2 ? RED : W, 8)), lathe([[.14, 205.7], [.08, 208.56]], '#888c90', 5),
  ].map(g => { if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2)); return g; });
  mesh(tower, parts, farFx(wall)); TOWER.rail = mesh(tower, [...Array.from({ length: 28 }, (_, k) => { const a = k / 28 * TAU; return box(.09, 1.35, .09, Math.cos(a) * 7.5, 142.55, Math.sin(a) * 7.5, '#7f878c'); }), ...[142.5, 143.2].map(h => paint(new THREE.TorusGeometry(7.5, .05, 4, 40).rotateX(Math.PI / 2).translate(0, h, 0), '#7f878c'))].map(g => { if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2)); return g; }), wall); mesh(tower, [lathe([[6.75, 133.8], [6.7, 136.2]], '#fff'), lathe([[6.95, 137.46], [7.1, 140.6]], '#fff'), lathe([[4.32, 142.7], [4.32, 144.6]], '#fff')], farFx(glass), false);
  for (const [h, s] of [[208.6, 1], [165.4, .8], [146, .7]]) lamps.push(redLight(tower, 0, h, 0, s));
  tower.scale.set(K, HK, K); scene.add(tower);
}

/* ---------- the stadium ---------- */
// its own frame in metres: u across the pitch (east), v along it (south), turned like the real one
const AT = { x: -809.3, y: 2365.6, a: .1412 }, cu = Math.cos(AT.a), su = Math.sin(AT.a);
export const arena = (u, v) => { const [x, y] = world(AT.x + u * cu + v * su, AT.y - u * su + v * cu); return { x, y }; };
const local = (x, y) => { const dx = x / K + CD.X0 - AT.x, dy = y / K + CD.Y0 - AT.y; return [dx * cu - dy * su, dx * su + dy * cu]; };
const ground = new THREE.Group(), GATE = [53.5, 61.5], tips = [], cols = [], yel = [], goal = [], floods = [], lights = [];   // GATE: where the tunnel runs through the west stand (metres along the pitch)
const basic = o => new THREE.MeshBasicMaterial({ toneMapped: false, ...o }), tile = t => { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; return t; };
// eight rows of folding seats and one aisle: 12.8 m along the row, 6.4 m up the slope
const seatT = tile(canvasTex(512, 256, x => { x.fillStyle = '#b08a1c'; x.fillRect(0, 0, 512, 256); for (let r = 0; r < 8; r++) { const y = r * 32; x.fillStyle = '#6b571f'; x.fillRect(0, y + 27, 512, 5); for (let i = 0; i < 22; i++) { const k = Math.random(), v = 226 + k * 29; x.fillStyle = `rgb(${v},${v * .72 | 0},${k * 14 | 0})`; x.fillRect(51 + i * 21, y + 2, 19, 20); x.fillStyle = 'rgba(70,42,0,.32)'; x.fillRect(51 + i * 21, y + 18, 19, 5); } x.fillStyle = '#8f8d85'; x.fillRect(3, y, 42, 20); x.fillStyle = '#c9b98a'; x.fillRect(3, y + 20, 42, 3); } }));
// the concourse: gates, kiosks and windows, once every 16 m. The same drawing in black with only the lamps is what glows at night
const hallDraw = lit => x => { x.fillStyle = lit ? '#000' : '#bdbab1'; x.fillRect(0, 0, 512, 512); const B = (u, h, w, H, c) => { x.fillStyle = c; x.fillRect(u * 32, 512 - (h + H) * 32, w * 32, H * 32); };
  if (!lit) { for (let k = 0; k <= 16; k += 4) B(k - .04, 0, .08, 13, 'rgba(70,68,62,.5)'); B(0, 5, 16, .75, '#f0c419'); B(0, 5.75, 16, .22, '#1c1d1f'); B(0, 0, 16, .3, '#84827b'); }
  for (const [u, w] of [[1, 2.8], [5.2, 2.8]]) { B(u, 0, w, 3, lit ? '#6b5434' : '#24272b'); B(u + .15, 2.55, w - .3, .25, lit ? '#ffe2ac' : '#d9d2bd'); } B(9.6, 1, 4.8, 1.9, lit ? '#ffcf8a' : '#5d4a32'); B(9.4, 3, 5.2, .7, lit ? '#7a4a12' : '#c23a2c'); B(9.4, .1, 5.2, .9, lit ? '#000' : '#d7d2c6');
  for (let k = 0; k < 5; k++) B(.7 + k * 3.1, 7.6, 2.3, 3, lit ? (k % 3 ? '#e8bd7c' : '#2a2118') : '#39434c'); };
const hallT = tile(canvasTex(512, 512, hallDraw(false))), hallE = tile(canvasTex(512, 512, hallDraw(true)));
// glass corners: panels of 1.5 by 3 m in a steel grid
const glassDraw = lit => x => { x.fillStyle = lit ? '#000' : '#dfe5e8'; x.fillRect(0, 0, 256, 128); for (let i = 0; i < 4; i++) { const v = Math.random(); x.fillStyle = lit ? `rgba(255,214,150,${.4 + v * .45})` : `rgb(${132 + v * 26},${156 + v * 24},${172 + v * 22})`; x.fillRect(i * 64 + 3, 4, 58, 120); } };
const glassT = tile(canvasTex(256, 128, glassDraw(false))), glassE = tile(canvasTex(256, 128, glassDraw(true)));
const boardT = tile(canvasTex(2048, 112, x => { const ads = ['SOLANA ARENA', 'CORAL CLUB', 'RADIO RÁPIDO', 'PORT SOLANA NEWS']; ads.forEach((t, i) => { x.fillStyle = i % 2 ? '#f4c80e' : '#121417'; x.fillRect(i * 512, 0, 512, 112); x.fillStyle = i % 2 ? '#121417' : '#f4c80e'; x.font = '800 58px Outfit, Arial, sans-serif'; x.textAlign = 'center'; x.fillText(t, i * 512 + 256, 78, 480); }); }));
const nameT = canvasTex(1536, 114, x => { x.clearRect(0, 0, 1536, 114); x.fillStyle = '#fff'; x.font = '800 104px Outfit, Arial, sans-serif'; x.textAlign = 'center'; x.fillText('SOLANA ARENA', 768, 94, 1490); });
const scoreT = canvasTex(512, 288, x => { x.fillStyle = '#0b1116'; x.fillRect(0, 0, 512, 288); x.fillStyle = '#f4c80e'; x.fillRect(0, 0, 512, 52); x.fillStyle = '#121417'; x.textAlign = 'center'; x.font = '800 34px Outfit, Arial, sans-serif'; x.fillText('SOLANA ARENA', 256, 38); x.fillStyle = '#fff'; x.fillText('SOLANA 09', 128, 118, 220); x.fillText('GÄSTE', 384, 118, 220); x.font = '800 104px Outfit, Arial, sans-serif'; x.fillText('2 : 1', 256, 226); x.font = '700 30px Outfit, Arial, sans-serif'; x.fillStyle = '#7fd4ff'; x.fillText('89:12', 256, 270); });
const roofT = tile(canvasTex(128, 128, x => { x.fillStyle = '#fff'; x.fillRect(0, 0, 128, 128); for (let i = 0; i < 6; i++) { x.fillStyle = 'rgba(60,70,80,.16)'; x.fillRect(i * 21.33, 0, 2, 128); } x.fillStyle = 'rgba(60,70,80,.22)'; x.fillRect(0, 0, 128, 2); }));
const netT = tile(canvasTex(32, 32, x => { x.clearRect(0, 0, 32, 32); x.strokeStyle = 'rgba(255,255,255,.95)'; x.lineWidth = 3; x.strokeRect(0, 0, 32, 32); }));
// the pitch at 10 pixels per metre: mown stripes, every line where it belongs
const pitchT = canvasTex(736, 1276, x => { const X = 368, Y = 638; for (let i = 0; i < 24; i++) { x.fillStyle = i % 2 ? '#4f8f3c' : '#5da047'; x.fillRect(0, i * 53.2, 736, 54); } for (let i = 0; i < 9000; i++) { x.fillStyle = Math.random() < .5 ? 'rgba(20,50,10,.12)' : 'rgba(190,220,120,.1)'; x.fillRect(Math.random() * 736, Math.random() * 1276, 2, 3); }
  for (const s of [-1, 1]) { x.fillStyle = 'rgba(120,100,60,.22)'; x.beginPath(); x.ellipse(X, Y + s * 505, 60, 26, 0, 0, TAU); x.fill(); } x.strokeStyle = x.fillStyle = 'rgba(255,255,255,.93)'; x.lineWidth = 2; const R = (u0, v0, u1, v1) => x.strokeRect(X + u0 * 10, Y + v0 * 10, (u1 - u0) * 10, (v1 - v0) * 10), A = (u, v, r, a, b) => { x.beginPath(); x.arc(X + u * 10, Y + v * 10, r * 10, a, b); x.stroke(); };
  R(-34, -52.5, 34, 52.5); x.beginPath(); x.moveTo(X - 340, Y); x.lineTo(X + 340, Y); x.stroke(); A(0, 0, 9.15, 0, TAU); x.fillRect(X - 3, Y - 3, 6, 6); for (const s of [-1, 1]) { R(-20.16, s * 52.5, 20.16, s * 36); R(-9.16, s * 52.5, 9.16, s * 47); x.fillRect(X - 3, Y + s * 415 - 3, 6, 6); const a = Math.acos(5.5 / 9.15), m = s > 0 ? -Math.PI / 2 : Math.PI / 2; A(0, s * 41.5, 9.15, m - a, m + a); }
  for (const [u, v, a] of [[-34, -52.5, 0], [34, -52.5, Math.PI / 2], [34, 52.5, Math.PI], [-34, 52.5, -Math.PI / 2]]) A(u, v, 1, a, a + Math.PI / 2); });
const glow = (m, t, c) => { m.emissive = new THREE.Color(c); m.emissiveMap = t; m.emissiveIntensity = 0; return m; };
const concM = std({ side: THREE.DoubleSide }), plainM = std({ roughness: .7 }), roofM = std({ map: roofT, roughness: .6 }), seatM = glow(std({ map: seatT }), seatT, 0xffffff), hallM = glow(std({ map: hallT }), hallE, 0xffffff), glassM = glow(std({ map: glassT, roughness: .22, metalness: .35 }), glassE, 0xffffff), pitchM = glow(new THREE.MeshStandardMaterial({ map: pitchT, roughness: .95 }), pitchT, 0xffffff),
  pylonM = std({ roughness: .45, emissive: 0xffb800, emissiveIntensity: 0 }), boardM = basic({ map: boardT }), neonM = basic({ map: nameT, transparent: true, depthWrite: false }), scoreM = basic({ map: scoreT }), floodM = basic({}), lampM = basic({ color: 0xfff1d0 }), netM = new THREE.MeshStandardMaterial({ map: netT, vertexColors: true, transparent: true, alphaTest: .3, side: THREE.DoubleSide, roughness: .8 });
pitchT.anisotropy = 8; snowFx(roofM, 'flat'); snowFx(concM, 'plain'); REFL.add(glassM);
const HERE = BLD.filter(b => { const [u, v] = local(b.cx, b.cy); return Math.abs(u) < 108 && Math.abs(v) < 125; }), ROOF = HERE.find(b => b.holes.length && b.flags & 4 && b.x1 - b.x0 > 150 * K);
if (ROOF) buildStadium();
function buildStadium() {
  // the official blocks under the roof stay solid, but are not drawn any more
  for (const b of HERE) { let inside = true; for (let i = 0; i < b.ring.length; i += 2) { const [u, v] = local(b.ring[i], b.ring[i + 1]); if (Math.abs(u) > 95.6 || v < -118.5 || v > 121.5) { inside = false; break; } } if (inside) b.art = 1; }
  ROOF.art = 1; for (const b of HERE) { const [u, v] = local(b.cx, b.cy); if (u < -84 && u > -106 && v > -20 && v < 56) b.art = 1; }
  // the tunnel through the west stand: the blocks in its way end north of it, what is left south of it becomes a block of its own
  for (const b of HERE) if (b.art && b !== ROOF && b.flags & 2) { const L = []; let v1 = -1e9, v0 = 1e9; for (let i = 0; i < b.ring.length; i += 2) { const q = local(b.ring[i], b.ring[i + 1]); L.push(q); v0 = Math.min(v0, q[1]); v1 = Math.max(v1, q[1]); } if (L.every(q => q[0] < -30) && v1 > GATE[0] && v0 < GATE[1]) { if (v0 > -40) { b.ring = []; b.x0 = b.y0 = 1e9; b.x1 = b.y1 = -1e9; continue; }   // (a small block right in the way: gone)
      b.ring = L.flatMap(([u, v]) => { const p = arena(u, Math.min(v, GATE[0])); return [p.x, p.y]; }); } }
  { const o = addProp([[-85, GATE[1]], [-37, GATE[1]], [-37, 64.2], [-85, 64.2]].flatMap(([u, v]) => { const p = arena(u, v); return [p.x, p.y]; }), 36 * HK); o.art = 1; }

  // the bowl: an inner line round the pitch, an outer line at the back of the stands, and a profile in between
  const inn = [], out = [], south = [], side = [], add = (i, o, s, k) => { inn.push(i); out.push(o); south.push(s); side.push(k); };
  const W = -85, E = 93, N = -111, S = 111, corner = (su_, sv, x, w0, w1) => { const y = Math.abs(sv > 0 ? S : N), P = [[x, 62], [x + 2.6, 66], [x + 2.6, 83], [x - 1.5, 95], [x - 9, 104.5], [x - 21, y - .5], [53, y]].map(q => [q[0] * su_, q[1] * sv]); return P.map((o, k) => { const a = k / 6 * Math.PI / 2; return [[su_ * (35 + 2 * Math.cos(a)), sv * (62 + 2 * Math.sin(a))], o, lerp(w0, w1, k / 6)]; }); };
  const run = (P, k) => { for (const [i, o, s] of P) add(i, o, s, k); }, line = (n, f, k) => { for (let i = 1; i < n; i++) add(...f(i / n), k); };
  run(corner(-1, -1, -W, 0, 0), 'c'); line(10, t => [[lerp(-35, 35, t), -64], [lerp(-53, 53, t), N], 0], 'n'); run(corner(1, -1, E, 0, 0).reverse(), 'c'); line(16, t => [[37, lerp(-62, 62, t)], [E, lerp(-62, 62, t)], 0], 'e');
  run(corner(1, 1, E, 0, 1), 'c'); line(10, t => [[lerp(35, -35, t), 64], [lerp(53, -53, t), S], 1], 's'); run(corner(-1, 1, -W, 0, 1).reverse(), 'c');
  add([-37, GATE[1]], [W, GATE[1]], 0, 'w'); add([-37, GATE[0]], [W, GATE[0]], 0, 'w'); line(15, t => [[-37, lerp(GATE[0], -62, t)], [W, lerp(GATE[0], -62, t)], 0], 'w');
  const n = inn.length, PN = [[0, 0], [0, 1.3], [.03, 1.5], [.24, 7.2], [.48, 13.6], [.48, 17], [.455, 17.2], [.455, 18.4], [.72, 27.5], [1, 37.2]], PS = [[0, 0], [0, 1.3], [.03, 1.5], [.22, 7.8], [.42, 14.6], [.425, 14.7], [.47, 14.7], [.475, 14.8], [.73, 26.5], [1, 37.8]];
  const at = (i, t, h) => { i %= n; return [lerp(inn[i][0], out[i][0], t), h, lerp(inn[i][1], out[i][1], t)]; };
  const seats = new Quads(), con = new Quads(), glass = new Quads(), board = new Quads(), hall = new Quads();
  // metres along the row, so the seats keep their size: straight stands use the real position, corners the length of the row
  let run_ = 0; const TS = .166, HS = 5.2;   // where the tunnel comes out of the lower tier
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n, gate = side[i] === 'w' && Math.abs(inn[i][1] - GATE[1]) < .01 && Math.abs(inn[j][1] - GATE[0]) < .01, L = t => { const a = at(i, t, 0), b = at(j, t, 0); return Math.hypot(b[0] - a[0], b[2] - a[2]); }, mid = L(.5), straight = side[i] !== 'c' || side[j] !== 'c';
    for (let k = 0; k < 9; k++) {
      const p = q => { const w = south[q]; return m => [lerp(PN[m][0], PS[m][0], w), lerp(PN[m][1], PS[m][1], w)]; }, A = p(i), B = p(j); let [t0, h0] = A(k), [t1, h1] = A(k + 1), [s0, g0] = B(k), [s1, g1] = B(k + 1);
      if (gate) { if (k < 2) continue; if (k === 2) { t0 = s0 = TS; h0 = g0 = HS; } }
      const a = at(i, t0, h0), b = at(j, s0, g0), c = at(j, s1, g1), d = at(i, t1, h1), sl = Math.hypot(a[0] - d[0], a[1] - d[1], a[2] - d[2]);
      if (k === 0) board.quad(a, b, c, d, '#fff', [[run_ / 24, 0], [(run_ + mid) / 24, 0], [(run_ + mid) / 24, 1], [run_ / 24, 1]]);
      else if (k === 2 || k === 3 || k === 7 || k === 8) { const u0 = t => straight ? (side[i] === 'n' || side[i] === 's' || side[j] === 'n' || side[j] === 's' ? at(i, t, 0)[0] : at(i, t, 0)[2]) : run_, u1 = t => straight ? (side[i] === 'n' || side[i] === 's' || side[j] === 'n' || side[j] === 's' ? at(j, t, 0)[0] : at(j, t, 0)[2]) : run_ + L(t), y = (h0 - 1.5) / 6.4 * 1.9; seats.quad(a, b, c, d, south[i] > .5 && k < 9 ? '#fff' : '#f4f4f4', [[u0(t0) / 12.8, y], [u1(s0) / 12.8, y], [u1(s1) / 12.8, y + sl / 6.4], [u0(t1) / 12.8, y + sl / 6.4]]); }
      else if (k === 4 && south[i] < .5) glass.quad(a, b, c, d, '#8a99a4', [[run_ / 6, 0], [(run_ + mid) / 6, 0], [(run_ + mid) / 6, 1], [run_ / 6, 1]]); else con.quad(a, b, c, d, k === 6 ? '#a7a7a2' : k === 1 ? '#696c6a' : '#7c7b76');
    }
    // the outside: a concourse wall set back under the stands, a gallery over it, the sloping underside of the upper tier, the rim under the roof
    const q = (t0, h0, t1, h1, G_, hex, uv) => { const a = at(j, t0, h0), b = at(i, t0, h0), c = at(i, t1, h1), d = at(j, t1, h1); G_.quad(a, b, c, d, hex, uv); }, U = (h0, h1) => [[(run_ + mid) / 16, h0 / 16], [run_ / 16, h0 / 16], [run_ / 16, h1 / 16], [(run_ + mid) / 16, h1 / 16]];
    if (!gate) q(.86, 0, .86, 12.8, hall, '#fff', U(0, 12.8)); else q(.86, HS + .5, .86, 12.8, con, '#7c7b76');
    q(.86, 12.8, 1, 12.8, con, '#686763'); q(1, 12.8, 1, 14.7, con, '#a2a29c'); q(1.0, 13.9, .9, 13.9, con, '#72716d'); q(.9, 13.8, .9, 31.6, con, '#84827c'); q(.9, 31.6, 1, 35, con, '#74726c');
    if (side[i] === 'c' && side[j] === 'c') { q(1.003, 4.6, 1.003, 38.8, glass, '#fff', [[(run_ + mid) / 6, 0], [run_ / 6, 0], [run_ / 6, 11.4], [(run_ + mid) / 6, 11.4]]); }
    else q(1, 35, 1, 38.6, con, '#efc21a');
    // a raker column at every line
    const O = at(i, .985, 0), D = Math.atan2(out[i][1] - inn[i][1], out[i][0] - inn[i][0]); if (side[i] !== 'c' || i % 2 === 0) cols.push(box(1.5, 35.6, .8, O[0], 17.8, O[2], '#8f8e87', -D), box(5.4, 1.1, .7, at(i, .93, 0)[0], 12.3, at(i, .93, 0)[2], '#85847d', -D));
    run_ += mid;
  }
  // the tunnel under the west stand: walls, ceiling, a frame at both ends, light strips
  { const [g0, g1] = GATE, uP = -37 - TS * 48, x0 = W - 1.5; for (const [v, flip] of [[g0, 0], [g1, 1]]) { const f = (a, b, c, d, hex) => flip ? con.quad(b, a, d, c, hex) : con.quad(a, b, c, d, hex); f([x0, 0, v], [uP, 0, v], [uP, HS, v], [x0, HS, v], '#a09f99'); f([uP, 0, v], [-37, 0, v], [-37, 1.3, v], [uP, HS, v], '#94938d'); }
    con.quad([x0, HS, g1], [uP, HS, g1], [uP, HS, g0], [x0, HS, g0], '#686763'); con.quad([x0, .16, g0], [x0, .16, g1], [-36.5, .16, g1], [-36.5, .16, g0], '#4d4a45');
    cols.push(box(1.2, 1.5, g1 - g0 + 1.6, uP + .4, HS + .5, (g0 + g1) / 2, '#efc21a'), box(1.6, 1.9, g1 - g0 + 3, W - 1.2, HS + .9, (g0 + g1) / 2, '#efc21a'), box(1.6, HS + 1.6, 1.2, W - 1.2, HS / 2 + .5, g0 - .7, '#efc21a'), box(1.6, HS + 1.6, 1.2, W - 1.2, HS / 2 + .5, g1 + .7, '#efc21a'));
    lights.push(...[-80, -70, -60, -50].map(u => box(3.4, .12, .3, u, HS - .1, (g0 + g1) / 2, '#fff'))); }
  // stair towers on the south and north side
  for (const [u0, u1, v0, v1, h] of [[-33, -23, 111, 119, 33], [-5.5, 5.5, 111, 119, 33], [22.7, 32, 111, 119, 33], [-34, -8, -117, -111, 37], [8, 34, -117, -111, 37], [-56, -53, 111, 119, 36], [53, 56, 111, 119, 36], [-55.6, -53, -117, -111, 36], [53, 55.6, -117, -111, 36]]) { cols.push(box(u1 - u0, h, v1 - v0, (u0 + u1) / 2, h / 2, (v0 + v1) / 2, '#999791')); const s = v0 > 0 ? 1 : -1, v = s > 0 ? v1 + .06 : v0 - .06; if (u1 - u0 > 6) for (let k = 0; k < 2; k++) { const c = lerp(u0, u1, k ? .72 : .28), a = [c - 1.3, 3, v], b = [c + 1.3, 3, v], e = [c + 1.3, h - 2, v], d = [c - 1.3, h - 2, v], uv = [[0, 0], [.45, 0], [.45, 9], [0, 9]]; if (s > 0) glass.quad(a, b, e, d, '#fff', uv); else glass.quad(b, a, d, e, '#fff', uv); } }

  // the glass entrance buildings on the west side
  for (const [u0, u1, v0, v1, h] of [[-103, -86, -12, 12, 19], [-103, -88, 17, 52, 21]]) { const R = (a, b, e) => { const L = Math.hypot(b[0] - a[0], b[1] - a[1]) / 6; glass.quad([a[0], .1, a[1]], [b[0], .1, b[1]], [b[0], h, b[1]], [a[0], h, a[1]], '#fff', [[0, 0], [L, 0], [L, h / 3], [0, h / 3]]); }; R([u0, v0], [u0, v1]); R([u0, v1], [u1, v1]); R([u1, v0], [u0, v0]); cols.push(box(u1 - u0 + .8, .9, v1 - v0 + .8, (u0 + u1) / 2, h + .3, (v0 + v1) / 2, '#5a5e61'), box(1.4, .35, 8, u0 - .7, 3.2, (v0 + v1) / 2, '#efc21a')); }

  // the roof: the official outline with its hole, 2.4 m thick, on a ring of trusses
  { const ring = r => { const o = []; for (let i = 0; i < r.length; i += 2) o.push(new THREE.Vector2(...local(r[i], r[i + 1]))); return o; }, O = ring(ROOF.ring), Hs = ROOF.holes.map(ring), all = [O, ...Hs].flat(), T = THREE.ShapeUtils.triangulateShape(O.slice(), Hs.map(h => h.slice())), y1 = 42.4, y0 = 40, top = new Quads(), cT = _c.set('#939699').clone(), cB = _c.set('#a7a8a7').clone();
    const V = (q, y) => [q.x, y, q.y], uv = q => [q.x / 9, q.y / 9]; for (const [a, b, c] of T) { const A = all[a], B = all[b], D = all[c], up = (B.x - A.x) * (D.y - A.y) - (B.y - A.y) * (D.x - A.x) < 0, X = up ? [A, B, D] : [A, D, B]; top.tri(V(X[0], y1), V(X[1], y1), V(X[2], y1), cT, uv(X[0]), uv(X[1]), uv(X[2])); top.tri(V(X[0], y0), V(X[2], y0), V(X[1], y0), cB, uv(X[0]), uv(X[2]), uv(X[1])); }
    const area = r => r.reduce((s, q, i) => { const p = r[(i + 1) % r.length]; return s + q.x * p.y - p.x * q.y; }, 0); [O, ...Hs].forEach((r, k) => { const cw = area(r) > 0 ? 1 : -1, o = k ? -cw : cw; r.forEach((q, i) => { const p = r[(i + 1) % r.length]; if (o > 0) con.quad(V(p, y0), V(q, y0), V(q, y1), V(p, y1), k ? '#a5a7aa' : '#b3b3b2'); else con.quad(V(q, y0), V(p, y0), V(p, y1), V(q, y1), k ? '#a5a7aa' : '#b3b3b2'); }); });
    mesh(ground, top.geo(), roofM);
    const hole = [[-36.6, -59.3], [36.6, -59.3], [36.6, 59.3], [-36.6, 59.3]]; for (let k = 0; k < 4; k++) { const a = hole[k], b = hole[(k + 1) % 4], ux = Math.sign(b[0] - a[0]), uz = Math.sign(b[1] - a[1]), nx = -uz * -1, nz = ux * -1, L = Math.hypot(b[0] - a[0], b[1] - a[1]);
      for (const h of [39.4, 36.9]) cols.push(bar([a[0] + nx * 1.6, h, a[1] + nz * 1.6], [b[0] + nx * 1.6, h, b[1] + nz * 1.6], .28, '#aeb0af')); for (let s = 0; s < L; s += 5) { const p = [a[0] + ux * s + nx * 1.6, a[1] + uz * s + nz * 1.6], q = [a[0] + ux * Math.min(L, s + 5) + nx * 1.6, a[1] + uz * Math.min(L, s + 5) + nz * 1.6]; cols.push(bar([p[0], s / 5 % 2 ? 36.9 : 39.4, p[1]], [q[0], s / 5 % 2 ? 39.4 : 36.9, q[1]], .16, '#aeb0af', 4)); }
      if (k % 2) for (let s = 6; s < L - 4; s += 4) floods.push(box(.5, .9, 2.6, a[0] + ux * s + nx * .9, 38.2, a[1] + uz * s + nz * .9, '#fff')); }
    // screens under the roof in two corners
    for (const [u, v, r] of [[-37.5, -60.8, .55], [37.5, 60.8, .55 + Math.PI]]) { cols.push(box(11.4, 6.6, .7, u, 34.4, v, '#22262a', r)); const s = new THREE.Mesh(new THREE.PlaneGeometry(10.6, 5.9), scoreM); s.position.set(u + Math.sin(r) * .4, 34.4, v + Math.cos(r) * .4); s.rotation.y = r; ground.add(s); cols.push(bar([u, 37.6, v], [u, 40, v], .2, '#aeb0af')); } }

  // the eight pylons: two legs, rungs and braces, rods down to the roof
  const Y = '#f6c500'; for (const [u, v, dx, dz] of [[-96.6, -65, -1, 0], [-96.6, 65, -1, 0], [97, -65, 1, 0], [97, 65, 1, 0], [-55, -119.2, 0, -1], [55, -119.2, 0, -1], [-55, 122, 0, 1], [55, 122, 0, 1]]) {
    const leg = (o, w, h) => [u + dx * o + dz * w, h, v + dz * o + dx * w], top = 62, F = h => lerp(0, .5, h / top), R = h => lerp(4.6, 1.3, h / top), w = h => lerp(1.9, .6, h / top);
    for (const s of [-1, 1]) yel.push(bar(leg(F(0), s * w(0), 0), leg(F(top), s * w(top), top), .42, Y, 7), bar(leg(R(0), s * w(0), 0), leg(R(top), s * w(top), top), .42, Y, 7));
    for (let h = 5; h <= 60; h += 5.5) { for (const s of [-1, 1]) yel.push(bar(leg(F(h), s * w(h), h), leg(R(h), s * w(h), h), .17, Y, 4), bar(leg(F(h), s * w(h), h), leg(R(h + 5.5 > top ? top : h + 5.5), s * w(Math.min(top, h + 5.5)), Math.min(top, h + 5.5)), .12, Y, 4)); yel.push(bar(leg(F(h), -w(h), h), leg(F(h), w(h), h), .17, Y, 4), bar(leg(R(h), -w(h), h), leg(R(h), w(h), h), .17, Y, 4)); }
    yel.push(box(2.6, .8, 2.6, u + dx * .9, top + .2, v + dz * .9, Y)); for (const [o, s, h] of [[-19, -9, 42.4], [-19, 9, 42.4], [-41, -5, 42.4], [-41, 5, 42.4]]) yel.push(bar(leg(.6, 0, 61.4), leg(o, s, h), .13, Y, 5)); yel.push(bar(leg(1.2, 0, 61.4), leg(13, 0, 0), .15, Y, 5));
    const c = arena(u + dx * 2.2, v + dz * 2.2); addCircle(c.x, c.y, 3.1 * K); tips.push(redLight(ground, u + dx * .9, top + 1.4, v + dz * .9, .55)); }

  // the pitch: mown stripes and lines, two goals, corner flags
  { const g = new THREE.PlaneGeometry(73.6, 127.6).rotateX(-Math.PI / 2).translate(0, .2, 0); const o = new THREE.Mesh(g, pitchM); o.receiveShadow = true; ground.add(o);
    for (const s of [-1, 1]) { const z = s * 52.5, b = z + s * 2; for (const u of [-3.66, 3.66]) goal.push(bar([u, .2, z], [u, 2.64, z], .07, '#fff'), bar([u, .2, b], [u, 2.1, b], .04, '#cfd3d6', 4), bar([u, 2.64, z], [u, 2.1, b], .04, '#cfd3d6', 4)); goal.push(bar([-3.66, 2.64, z], [3.66, 2.64, z], .07, '#fff'), bar([-3.66, 2.1, b], [3.66, 2.1, b], .04, '#cfd3d6', 4)); for (const u of [-34, 34]) goal.push(bar([u, .2, z], [u, 1.7, z], .03, '#f6c500', 4));
      const net = new Quads(); net.quad([-3.66, .2, b], [3.66, .2, b], [3.66, 2.1, b], [-3.66, 2.1, b], '#fff', [[0, 0], [30, 0], [30, 8], [0, 8]]).quad([-3.66, 2.1, b], [3.66, 2.1, b], [3.66, 2.64, z], [-3.66, 2.64, z], '#fff', [[0, 0], [30, 0], [30, 8], [0, 8]]); for (const u of [-3.66, 3.66]) net.quad([u, .2, z], [u, .2, b], [u, 2.1, b], [u, 2.64, z], '#fff', [[0, 0], [8, 0], [8, 8], [0, 9]]); mesh(ground, net.geo(), netM, false);
      for (const u of [-3.66, 0, 3.66]) { const c = arena(u, b); addCircle(c.x, c.y, 1.2 * K); } } }

  // the name: letters 3.4 m high, black by day and glowing white at night
  for (const [u, v, r, w] of [[W - .9, -6, -Math.PI / 2, 62], [0, N - .9, Math.PI, 62], [0, S + .9, 0, 50]]) { const s = new THREE.Mesh(new THREE.PlaneGeometry(w, w / 62 * 4.6), neonM); s.position.set(u, 36.9, v); s.rotation.y = r; ground.add(s); }
  mesh(ground, con.geo(), concM); mesh(ground, seats.geo(), seatM, false); mesh(ground, glass.geo(), glassM); mesh(ground, board.geo(), boardM, false); mesh(ground, hall.geo(), hallM, false); mesh(ground, cols.map(q => q.deleteAttribute('uv')), plainM); mesh(ground, yel.map(q => q.deleteAttribute('uv')), pylonM); mesh(ground, goal.map(q => q.deleteAttribute('uv')), plainM); mesh(ground, floods, floodM, false); mesh(ground, lights, lampM, false);
  const [x, z] = world(AT.x, AT.y); ground.position.set(x, KERB, z); ground.rotation.y = AT.a; ground.scale.set(K, HK, K); scene.add(ground);
}

/* ---------- every frame ---------- */
let blinkT = 0;
/* ---------- the front of the Coral Club ---------- */
// a dark front with a padded double door, posters in lit cases, neon tubes, a canopy with bulbs, a red carpet and a rope for the
// queue. In metres: x to the right as you face the door (Mae stands on that side), y up, z out onto the pavement
let clubM = null, bulbM = null, poolM = null;
{ const F = CLUBF, W = Math.min(9, F.len / K - .2), H = 3.36, cw = matchMedia('(pointer: coarse)').matches ? 1024 : 2048, S = cw / W, ch = Math.round(H * S), X = v => (v + W / 2) * S, Y = v => (H - v) * S, root = new THREE.Group();
  root.position.set(F.x + F.nx * .4, KERB, F.y + F.ny * .4); root.rotation.y = Math.atan2(F.nx, F.ny); root.scale.set(K, HK, K);
  const cases = [-3.55, -2.25, 2.25, 3.55].filter(x => Math.abs(x) + .62 < W / 2), rect = (x, a, b, w, h) => x.fillRect(X(a), Y(b + h), w * S, h * S);
  const poster = (x, k, cx) => { const w = .98, h = 1.5, x0 = X(cx - w / 2), y0 = Y(2.42), pw = w * S, ph = h * S, C = x0 + pw / 2, T = (t, y, z, col, f = '900') => { x.fillStyle = col; x.font = `${f} ${z * S / 200}px Outfit, Arial, sans-serif`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(t, C, y0 + ph * y, pw * .9); };
    x.fillStyle = ['#2b0f3f', '#0f3a3f', '#f3e8d6', '#e0301e'][k]; x.fillRect(x0, y0, pw, ph);
    if (k === 0) { for (let i = 0; i < 7; i++) { x.strokeStyle = `hsl(${316 + i * 7},92%,${74 - i * 6}%)`; x.lineWidth = S * .02; x.beginPath(); x.arc(C, y0 + ph * .42, S * (.07 + i * .05), 0, TAU); x.stroke(); } T('TONIGHT', .11, 34, '#ff7ad9'); T('same as last night.', .8, 20, '#ffffff', '700'); T('Come anyway.', .9, 20, '#ffffff', '700'); }
    if (k === 1) { x.strokeStyle = x.fillStyle = '#ffd9a0'; x.lineWidth = S * .025; x.beginPath(); x.moveTo(C - S * .22, y0 + ph * .3); x.lineTo(C + S * .22, y0 + ph * .3); x.lineTo(C, y0 + ph * .5); x.closePath(); x.stroke(); x.beginPath(); x.moveTo(C, y0 + ph * .5); x.lineTo(C, y0 + ph * .66); x.moveTo(C - S * .12, y0 + ph * .66); x.lineTo(C + S * .12, y0 + ph * .66); x.stroke(); x.fillStyle = '#ff6b5b'; x.beginPath(); x.arc(C + S * .13, y0 + ph * .27, S * .05, 0, TAU); x.fill(); T('LIO', .12, 46, '#ffd9a0'); T('remembers', .78, 22, '#ffffff', '700'); T('what you drink', .88, 22, '#ffffff', '700'); }
    if (k === 2) { T('HOUSE RULES', .12, 24, '#a01830'); ['1  No cranes.', '2  Tip Lio.', '3  Tank is right.', '4  See rule 3.'].forEach((t, i) => T(t, .32 + i * .15, 22, '#2a1c18', '700')); T('Mae', .92, 24, '#a01830', 'italic 800'); }
    if (k === 3) { T('RADIO', .13, 36, '#ffffff'); T('RÁPIDO', .27, 36, '#ffe14d'); x.fillStyle = '#ffffff'; x.beginPath(); x.moveTo(C - S * .2, y0 + ph * .48); x.lineTo(C - S * .02, y0 + ph * .42); x.lineTo(C - S * .02, y0 + ph * .66); x.lineTo(C - S * .2, y0 + ph * .6); x.fill(); x.strokeStyle = '#ffffff'; x.lineWidth = S * .022; for (const r of [.1, .18, .26]) { x.beginPath(); x.arc(C, y0 + ph * .54, S * r, -.7, .7); x.stroke(); } T('live every Friday', .8, 21, '#ffffff', '700'); T('ear plugs at the bar', .9, 19, '#ffe14d', '700'); } };
  const art = (x, lit) => {
    if (lit) { x.fillStyle = '#000'; x.fillRect(0, 0, cw, ch); } else {
      // boards, a chrome rail, glossy tiles below
      for (let a = -W / 2, i = 0; a < W / 2; a += .24, i++) { x.fillStyle = ['#221830', '#1e152b', '#251a34'][i * 7 % 3]; x.fillRect(X(a), 0, .24 * S + 1, ch); x.fillStyle = 'rgba(0,0,0,.45)'; x.fillRect(X(a), 0, 3, ch); }
      for (let b = 0; b < .78; b += .13) for (let a = -W / 2, i = 0; a < W / 2; a += .13, i++) { x.fillStyle = (i * 5 + Math.round(b * 100)) % 7 ? '#120c1a' : '#1a1226'; x.fillRect(X(a), Y(b + .13), .13 * S - 2, .13 * S - 2); }
      x.fillStyle = '#c4c8d0'; rect(x, -W / 2, .78, W, .045);
      // the door: a brass frame, two padded leaves with portholes
      x.fillStyle = '#8a6a26'; rect(x, -1.2, 0, 2.4, 2.66); x.fillStyle = '#d0a646'; rect(x, -1.17, 0, 2.34, 2.63);
      for (const s of [-1, 1]) { const a0 = s < 0 ? -1.08 : .015; x.save(); x.beginPath(); x.rect(X(a0), Y(2.54), 1.065 * S, 2.54 * S); x.clip(); x.fillStyle = '#86152d'; x.fillRect(X(a0), Y(2.54), 1.065 * S, 2.54 * S);
        for (let i = -12; i < 24; i++) for (const d of [1, -1]) { x.strokeStyle = d > 0 ? 'rgba(40,0,10,.55)' : 'rgba(255,150,160,.13)'; x.lineWidth = .017 * S; x.beginPath(); x.moveTo(X(a0 + i * .213), Y(0)); x.lineTo(X(a0 + i * .213 + d * 2.54 * .5), Y(2.54)); x.stroke(); } x.restore();
        x.fillStyle = '#d0a646'; rect(x, a0 + .04, .05, .985, .24); x.fillStyle = 'rgba(90,60,10,.5)'; rect(x, a0 + .04, .05, .985, .012);
        const pc = s * .548; x.fillStyle = '#d0a646'; x.beginPath(); x.arc(X(pc), Y(1.72), .25 * S, 0, TAU); x.fill(); x.fillStyle = '#3a1030'; x.beginPath(); x.arc(X(pc), Y(1.72), .2 * S, 0, TAU); x.fill();
        x.fillStyle = '#e8c56c'; rect(x, s * .13 - .025, .85, .05, .62); }
      x.fillStyle = '#0b070f'; rect(x, -.012, 0, .024, 2.54); }
    cases.forEach((cx, k) => { if (!lit) { x.fillStyle = '#a9adb6'; rect(x, cx - .56, .85, 1.12, 1.64); x.fillStyle = '#0c0910'; rect(x, cx - .52, .89, 1.04, 1.56); } poster(x, k, cx); if (lit) { x.fillStyle = 'rgba(0,0,0,.42)'; x.fillRect(X(cx - .5), Y(2.43), S, 1.52 * S); } });
    if (lit) for (const s of [-1, 1]) { const g = x.createRadialGradient(X(s * .548), Y(1.72), 2, X(s * .548), Y(1.72), .2 * S); g.addColorStop(0, '#ff9be0'); g.addColorStop(1, '#7a1f5c'); x.fillStyle = g; x.beginPath(); x.arc(X(s * .548), Y(1.72), .2 * S, 0, TAU); x.fill(); }
    // neon tubes: one along the top, one down each side of the door
    const tube = (P, col) => { x.save(); x.lineCap = x.lineJoin = 'round'; x.strokeStyle = col; x.shadowColor = col; x.shadowBlur = lit ? 46 : 0; x.lineWidth = .05 * S; for (let i = 0; i < (lit ? 3 : 1); i++) { x.beginPath(); P.forEach(([a, b], j) => j ? x.lineTo(X(a), Y(b)) : x.moveTo(X(a), Y(b))); x.stroke(); } x.shadowBlur = 0; x.strokeStyle = lit ? '#ffffff' : 'rgba(255,255,255,.75)'; x.lineWidth = .018 * S; x.stroke(); x.restore(); };
    tube([[-W / 2 + .12, 3.16], [W / 2 - .12, 3.16]], '#ff4dc4'); for (const s of [-1, 1]) tube([[s * 1.5, .9], [s * 1.5, 2.98], [s * (W / 2 - .12), 2.98]], '#35d6ff'); };
  clubM = new THREE.MeshStandardMaterial({ map: canvasTex(cw, ch, x => art(x, 0)), emissiveMap: canvasTex(cw, ch, x => art(x, 1)), emissive: 0xffffff, emissiveIntensity: .4, roughness: .5, metalness: .05 });
  const front = new THREE.Mesh(new THREE.PlaneGeometry(W, H).translate(0, H / 2, .04), clubM); front.receiveShadow = true; root.add(front);
  const P = [box(W + .04, .1, .12, 0, H + .03, .02, '#0e0914'), box(3.3, .2, 1.25, 0, 2.82, .64, '#17101f'), box(3.34, .035, 1.29, 0, 2.935, .64, '#d0a646'), box(3.34, .035, 1.29, 0, 2.705, .64, '#d0a646')];
  // the carpet, and brass posts with a rope between the queue and the street
  const R = [box(1.9, .02, 3.3, 0, .012, 1.72, '#8e1226')]; for (const s of [-1, 1]) R.push(box(.05, .022, 3.3, s * .86, .013, 1.72, '#d0a646'));
  const RX = [-1.3, -2.85, -4.4, -5.95], RZ = 3.35; RX.forEach((x, i) => { R.push(paint(new THREE.CylinderGeometry(.15, .17, .04, 14).translate(x, .02, RZ), '#b8903a'), paint(new THREE.CylinderGeometry(.026, .026, .92, 8).translate(x, .48, RZ), '#d0a646'), paint(new THREE.SphereGeometry(.048, 10, 8).translate(x, .97, RZ), '#e8c56c'));
    addCircle(...at(x, RZ), 1.3); if (i) { const a = RX[i - 1], q = []; for (let k = 0; k <= 10; k++) { const t = k / 10; q.push(new THREE.Vector3(lerp(a, x, t), .86 - .24 * 4 * t * (1 - t), RZ)); } R.push(paint(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(q), 12, .024, 6), '#9a1230')); } });
  function at(x, z) { return [F.x + F.ny * x * K + F.nx * z * K, F.y - F.nx * x * K + F.ny * z * K]; }
  const solid = std({ roughness: .55 }); snowFx(solid, 'plain'); mesh(root, P, solid); mesh(root, R, std({ roughness: .6 }));   // (somebody sweeps the carpet)
  for (const [x, y, z, r, g, b, s] of [[0, 2.45, 1.1, 1.5, 1.05, .6, 26], [3, 2.4, 1.6, 1.2, .55, .95, 26], [-3.4, 2.4, 1.6, .55, .8, 1.2, 26]]) { const p = at(x, z); STATIC_LIGHTS.push([p[0], KERB + y * HK, p[1], r, g, b, s]); }
  // the light it throws on the pavement, and on whoever stands there
  poolM = new THREE.MeshBasicMaterial({ map: glowTex, color: 0xff6fc8, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 }); const pool = new THREE.Mesh(new THREE.PlaneGeometry(13, 8).rotateX(-Math.PI / 2).translate(0, .034, 1.9), poolM); root.add(pool);
  { const p = at(1.2, 3.4); HEADS.push([p[0], KERB, p[1], 0xffabd6, 3.1 * HK, 3600]); }
  bulbM = new THREE.MeshBasicMaterial({ color: 0xffd9a0, toneMapped: false }); const B = []; for (let i = 0; i <= 10; i++) B.push(new THREE.SphereGeometry(.045, 8, 6).translate(-1.55 + i * .31, 2.82, 1.29)); for (const s of [-1, 1]) for (let i = 0; i < 4; i++) B.push(new THREE.SphereGeometry(.045, 8, 6).translate(s * 1.67, 2.82, .16 + i * .3)); mesh(root, B, bulbM, false);
  root.updateMatrixWorld(true); root.traverse(o => { o.matrixAutoUpdate = false; }); scene.add(root); }

/* ---------- fountains ---------- */
// the map draws a basin as a flat patch of water. On paved ground it gets its stone rim, water a bit above the street and jets (not
// in winter), and the one on the Alter Markt its column with the horn player on top
let jetM = null; const JETS = new THREE.Group();
{ const inside = (r, x, y) => { let c = false; const n = r.length / 2; for (let i = 0, j = n - 1; i < n; j = i++) { const yi = r[i * 2 + 1], yj = r[j * 2 + 1]; if ((yi > y) !== (yj > y) && x < (r[j * 2] - r[i * 2]) * (y - yi) / (yj - yi) + r[i * 2]) c = !c; } return c; };
  const holds = (a, c) => Math.abs(a[1][0] - c.x) < 9000 && Math.abs(a[1][1] - c.y) < 9000 && inside(a[1], c.x, c.y);   // (5000 lawns: only look at the ones nearby)
  const mid = r => { let x = 0, y = 0, a = 0; const n = r.length / 2; for (let i = 0; i < n; i++) { const j = (i + 1) % n, w = r[i * 2] * r[j * 2 + 1] - r[j * 2] * r[i * 2 + 1]; a += w; x += (r[i * 2] + r[j * 2]) * w; y += (r[i * 2 + 1] + r[j * 2 + 1]) * w; } return { x: x / (3 * a), y: y / (3 * a), a: a / 2 }; };
  const soft = CD.areas.filter(a => a[0] === 'green' || a[0] === 'wood'), hard = CD.areas.filter(a => a[0] === 'plaza'), stone = [], pool = new Quads(), arcs = [], bronze = [];
  for (const [kind, r, ...holes] of CD.areas) { if (kind !== 'water' || holes.length || r.length > 80) continue; const c = mid(r), m2 = Math.abs(c.a) / K / K; if (m2 < 14 || m2 > 140 || soft.some(a => holds(a, c)) || !(nearestWalk(c.x, c.y, 10 * K, e => e.kind < 2) || hard.some(a => holds(a, c)))) continue;
    // the outline moved out (d above 0) or in, in metres
    const n = r.length / 2, sg = c.a >= 0 ? 1 : -1, N = [], X = v => v / K, move = d => N.map(([nx, nz], i) => { const [px, pz] = N[(i + n - 1) % n], q = Math.max(.35, 1 + px * nx + pz * nz); return [X(r[i * 2]) + (px + nx) / q * d, X(r[i * 2 + 1]) + (pz + nz) / q * d]; });
    for (let i = 0; i < n; i++) { const j = (i + 1) % n, dx = r[j * 2] - r[i * 2], dz = r[j * 2 + 1] - r[i * 2 + 1], l = Math.hypot(dx, dz) || 1; N.push([dz / l * sg, -dx / l * sg]); }
    const O = move(.3), I = move(-.12), T = move(.36), Q = new Quads(), W = .3, H = .5;
    for (let i = 0; i < n; i++) { const j = (i + 1) % n, v = (p, y) => [p[0], y, p[1]], wall = (A, y0, y1, hex, out) => { const a = A[i], b = A[j]; if ((sg > 0) === out) Q.quad(v(b, y0), v(a, y0), v(a, y1), v(b, y1), hex); else Q.quad(v(a, y0), v(b, y0), v(b, y1), v(a, y1), hex); };
      wall(O, 0, H - .1, '#8f887b', true); wall(T, H - .1, H, '#b9b2a4', true); wall(I, W - .1, H, '#7d766a', false); const a = T[i], b = T[j], p = I[i], q = I[j]; if (sg > 0) Q.quad(v(a, H), v(b, H), v(q, H), v(p, H), '#c4bdae'); else Q.quad(v(b, H), v(a, H), v(p, H), v(q, H), '#c4bdae');
      const o = O[i], e = O[j]; if (sg > 0) Q.quad(v(b, H - .1), v(a, H - .1), v(o, H - .1), v(e, H - .1), '#6d675c'); else Q.quad(v(a, H - .1), v(b, H - .1), v(e, H - .1), v(o, H - .1), '#6d675c');
      const cx = X(c.x), cz = X(c.y); if (sg > 0) pool.tri([cx, W, cz], [q[0], W, q[1]], [p[0], W, p[1]], _c.set('#3d8296').clone(), [cx * .2, cz * .2], [q[0] * .2, q[1] * .2], [p[0] * .2, p[1] * .2]); else pool.tri([cx, W, cz], [p[0], W, p[1]], [q[0], W, q[1]], _c.set('#3d8296').clone(), [cx * .2, cz * .2], [p[0] * .2, p[1] * .2], [q[0] * .2, q[1] * .2]);  }
    stone.push(Q.geo()); const R = Math.sqrt(m2 / Math.PI), cx = X(c.x), cz = X(c.y), horn = Math.hypot(c.x - 40581, c.y - 23963) < 60, y0 = horn ? 1.55 : .5, k = m2 > 36 ? 8 : 5;
    if (horn) { const s = (g, hex) => stone.push(paint(g.translate(cx, 0, cz), hex)), b = g => bronze.push(paint(g.rotateY(.5).translate(cx, 0, cz), '#5d6a55'));
      s(new THREE.CylinderGeometry(.95, 1.1, .5, 8).translate(0, .45, 0), '#a79f90'); s(new THREE.CylinderGeometry(.42, .5, 2.1, 12).translate(0, 1.75, 0), '#b9b2a4'); s(new THREE.CylinderGeometry(.8, .5, .22, 12).translate(0, 1.5, 0), '#a79f90'); s(new THREE.CylinderGeometry(.6, .44, .24, 12).translate(0, 2.9, 0), '#a79f90');
      for (const q of [-1, 1]) b(new THREE.CapsuleGeometry(.085, .62, 3, 8).rotateX(q * .16).translate(q * .11, 3.42, q * .06)); b(new THREE.ConeGeometry(.3, .5, 10).translate(0, 3.78, 0)); b(new THREE.CapsuleGeometry(.17, .42, 4, 10).translate(0, 4.08, 0)); b(new THREE.SphereGeometry(.135, 12, 9).translate(.03, 4.58, 0)); b(new THREE.ConeGeometry(.2, .13, 12).translate(.03, 4.73, 0));
      b(new THREE.CapsuleGeometry(.055, .5, 3, 7).rotateZ(-1.95).translate(.3, 4.36, .1)); b(new THREE.CapsuleGeometry(.055, .46, 3, 7).rotateZ(.42).translate(-.22, 4.0, -.05)); b(new THREE.TorusGeometry(.21, .035, 7, 16, 4.4).translate(.44, 4.52, .1)); b(new THREE.CylinderGeometry(.13, .03, .4, 12, 1, true).rotateZ(-.95).translate(.72, 4.72, .1)); }
    for (let i = 0; i < k; i++) { const a = i / k * TAU + .3, far = R * .62, up = horn ? .35 : .9 + R * .16, P = []; for (let q = 0; q <= 12; q++) { const t = q / 12, d = .12 + far * t; P.push(new THREE.Vector3(cx + Math.cos(a) * d, y0 + (W - y0) * t + 4 * up * t * (1 - t), cz + Math.sin(a) * d)); } const g = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(P), 14, .035, 5); arcs.push(g); }
    if (!horn) arcs.push(new THREE.CylinderGeometry(.03, .06, 1.5 + R * .3, 6, 1, true).translate(cx, .5 + (1.5 + R * .3) / 2, cz)); }
  if (stone.length) { const root = new THREE.Group(); root.position.y = KERB; root.scale.set(K, HK, K); const st = std({ side: THREE.DoubleSide }); snowFx(st, 'plain'); mesh(root, stone, st); if (bronze.length) mesh(root, bronze, std({ roughness: .45, metalness: .55 }));
    const wm = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: .1, clearcoat: 1, clearcoatRoughness: .08, side: THREE.DoubleSide }); REFL.add(wm); mesh(root, pool.geo(), wm, false);
    const jt = canvasTex(8, 64, x => { x.fillStyle = 'rgba(255,255,255,.42)'; x.fillRect(0, 0, 8, 64); for (let i = 0; i < 26; i++) { x.fillStyle = `rgba(255,255,255,${.3 + Math.random() * .6})`; x.fillRect(Math.random() * 8, Math.random() * 64, 2, 2 + Math.random() * 9); } }, true); jetM = new THREE.MeshBasicMaterial({ map: jt, color: 0xe6f6fa, transparent: true, opacity: .62, depthWrite: false }); jt.repeat.set(3, 1); mesh(JETS, arcs, jetM, false).receiveShadow = false; root.add(JETS);
    root.updateMatrixWorld(true); root.traverse(o => { o.matrixAutoUpdate = false; }); scene.add(root); } }

export function landmarksTick(raw) {
  const cp = camera.position, night = G.night || 0, wet = smooth(.2, .85, G.rain || 0), f = scene.fog; blinkT += raw;
  if (FLO) {
    // far away the tower moves closer and shrinks by as much, so it always stands in the right place at the right size
    const NEAR = 3600, dx = FLO.cx - cp.x, dz = FLO.cy - cp.z, d = Math.hypot(dx, dz) || 1, s = Math.min(1, NEAR / d); tower.scale.set(K * s, HK * s, K * s); tower.position.set(cp.x + dx * s, cp.y + (KERB - cp.y) * s, cp.z + dz * s);
    const air = clamp((d - f.near) / (f.far - f.near), 0, 1), cap = lerp(.42, .74, smooth(4000, 40000, d)); hz.uHz.value = lerp(Math.min(air, cap), air, wet); hz.uHc.value.copy(f.color); hz.uFoot.value = smooth(3000, 5200, d); hz.uA.value = 1 - wet * smooth(.7, 1, air);
    hz.uDk.value = lerp(1, .3, smooth(3000, 14000, d) * (1 - night));   // against the bright sky a far tower is a dark shape
    tower.visible = hz.uA.value > .02; for (const o of tower.children) if (o.isMesh) o.castShadow = s === 1 && o.material === towerWall; towerGlass.emissiveIntensity = night * 1.25; towerWall.emissiveIntensity = night * .2;
    for (const o of lamps) { o.scale.setScalar(o.userData.s * Math.max(5, d / K * .013)); o.material.opacity = (.12 + .88 * night) * (.45 + .55 * Math.max(0, Math.sin(blinkT * 2.2))) * hz.uA.value; }
  }
  clubM.emissiveIntensity = lerp(.35, 1.15, night) * (1 + .03 * Math.sin(blinkT * 31)); bulbM.color.setRGB(1, .84, .6).multiplyScalar(lerp(.8, 2.2, night)); poolM.opacity = night * .5;
  if (jetM) { JETS.visible = !G.winter; jetM.map.offset.x = -(blinkT * .9) % 1; jetM.color.setScalar(lerp(.92, .34, night)); }
  if (!ROOF) return; const gx = ground.position.x - cp.x, gz = ground.position.z - cp.z; ground.visible = Math.hypot(gx, gz) < f.far + 1500; if (!ground.visible) return;
  neonM.color.setScalar(lerp(.02, 1.5, night)); boardM.color.setScalar(lerp(.62, .95, night)); scoreM.color.setScalar(lerp(.8, 1.05, night)); floodM.color.setScalar(lerp(.7, 2.4, night));
  glassM.emissiveIntensity = night * .5; hallM.emissiveIntensity = night * 1.1; pylonM.emissiveIntensity = night * .28; pitchM.emissiveIntensity = night * .42; seatM.emissiveIntensity = night * .22; for (const o of tips) { o.scale.setScalar(o.userData.s * 5); o.material.opacity = .15 + .85 * night; }
}
