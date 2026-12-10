// The biggest Christmas tree in the world, on Hansaplatz (Dortmund's Weihnachtsstadt): 45 m of red spruces on a scaffold,
// garlands of lights, the trumpet angel on top and market huts around it. Up from 23 November to 30 December (or whenever
// the season is set to winter). After dark the lights change colour every half hour, and every full hour there is a light show.
import * as THREE from 'three';
import { scene, canvasTex, glowTex } from './gfx.js';
import { G, M as MET, groundH, player, ppos, pushOut, dist } from './core.js';
import { HK, K, nearestRoad } from './city.js';

export const XMAS = MET(77, 98);                  // the middle of Hansaplatz
const H = 45 * HK, R0 = 10 * K;                   // 45 m tall, about 20 m across at the base
const gy = groundH(XMAS.x, XMAS.y), root = new THREE.Group(); root.position.set(XMAS.x, gy, XMAS.y); root.visible = false; scene.add(root);
const prof = y => R0 * Math.pow(1 - y / H, 1.08) + .6 * K;   // the tree's radius at height y
const TAU_ = Math.PI * 2;
const rng = (() => { let s = 7; return () => (s = (s * 16807) % 2147483647) / 2147483647; })();

// the dark core, then ring after ring of little spruces on it
{ const core = new THREE.Mesh(new THREE.ConeGeometry(R0 * .92, H * .95, 28, 1, true), new THREE.MeshStandardMaterial({ color: 0x0e2a16, roughness: 1 })); core.position.y = H * .475; core.castShadow = true; root.add(core);
  const list = []; for (let y = .6 * K; y < H * .93; y += 3.2 * HK) { const r = prof(y), n = Math.max(5, Math.round(TAU_ * r / (2.3 * K))), sc = .7 + .5 * (1 - y / H); for (let i = 0; i < n; i++) list.push({ a: (i + (y / (3.2 * HK)) % 2 * .5) / n * TAU_, r, y, sc }); }
  const sp = new THREE.InstancedMesh(new THREE.ConeGeometry(1, 1, 7), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .95 }), list.length), m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), c = new THREE.Color();
  list.forEach((t, i) => { e.set(0, -t.a, -.35); q.setFromEuler(e); m.compose(new THREE.Vector3(Math.cos(t.a) * t.r, t.y + 2.2 * HK * t.sc, Math.sin(t.a) * t.r), q, new THREE.Vector3(1.7 * K * t.sc, 4.4 * HK * t.sc, 1.7 * K * t.sc)); sp.setMatrixAt(i, m); sp.setColorAt(i, c.setHSL(.35 + rng() * .04, .62, .07 + rng() * .045)); });
  sp.castShadow = true; root.add(sp); }

// lights: eight garlands spiralling up, plus a sprinkle over the whole tree
const NL = 2600, lp = new Float32Array(NL * 3), lc = new Float32Array(NL * 3), lh = new Float32Array(NL), la = new Float32Array(NL);
for (let i = 0; i < NL; i++) {
  let y, a; if (i < 1600) { const g = i % 8, t = (i / 8 | 0) / 200; y = t * H * .93; a = g / 8 * TAU_ + t * TAU_ * 5; } else { y = Math.pow(rng(), .8) * H * .93; a = rng() * TAU_; }
  const r = prof(y) + 1.4 * K; lp[i * 3] = Math.cos(a) * r; lp[i * 3 + 1] = y + 1.5 * HK; lp[i * 3 + 2] = Math.sin(a) * r; lh[i] = y / H; la[i] = a;
}
const dotTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 32; const x = c.getContext('2d'), g = x.createRadialGradient(16, 16, 0, 16, 16, 16); g.addColorStop(0, '#fff'); g.addColorStop(.35, 'rgba(255,255,255,.85)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 32, 32); return new THREE.CanvasTexture(c); })();
const lgeo = new THREE.BufferGeometry(); lgeo.setAttribute('position', new THREE.BufferAttribute(lp, 3)); lgeo.setAttribute('color', new THREE.BufferAttribute(lc, 3));
const lights = new THREE.Points(lgeo, new THREE.PointsMaterial({ size: 1.1 * K, sizeAttenuation: true, vertexColors: true, map: dotTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false })); lights.frustumCulled = false; root.add(lights);

// the trumpet angel on top, 4 m tall, in gold
{ const gold = new THREE.MeshStandardMaterial({ color: 0xffd36a, metalness: .85, roughness: .25, emissive: 0x6a4a10, emissiveIntensity: .6 }), g = new THREE.Group(), u = HK;
  const body = new THREE.Mesh(new THREE.ConeGeometry(.9 * K, 2.6 * u, 16), gold); body.position.y = 1.3 * u;
  const head = new THREE.Mesh(new THREE.SphereGeometry(.42 * K, 14, 10), gold); head.position.y = 2.95 * u;
  const halo = new THREE.Mesh(new THREE.TorusGeometry(.5 * K, .07 * K, 6, 20), gold); halo.position.y = 3.45 * u; halo.rotation.x = Math.PI / 2;
  const wing = s => { const w = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 8), gold); w.scale.set(.25 * K, 1.5 * u, 1.1 * K); w.position.set(-.35 * K, 2.2 * u, s * .95 * K); w.rotation.x = s * .5; return w; };
  const horn = new THREE.Mesh(new THREE.CylinderGeometry(.28 * K, .06 * K, 1.4 * K, 10), gold); horn.position.set(.9 * K, 2.95 * u, 0); horn.rotation.z = Math.PI / 2 - .5;
  g.add(body, head, halo, wing(1), wing(-1), horn); g.position.y = H * .935; root.add(g); }

// market huts around the tree, wherever there is room on the square
const huts = new THREE.Group(); root.add(huts);
let hutPool, hutGlow; const hutGlowBase = new THREE.Color(1, .76, .44);
{ const W = 4 * K, D = 2.6 * K, Hh = 2.6 * HK, RK = .5, RIDGE = Hh + .8 * HK, LS = (D / 2 + .7 * K) / Math.cos(RK);
  const woodTex = canvasTex(128, 128, x => { x.fillStyle = '#7d5230'; x.fillRect(0, 0, 128, 128); for (let i = 0; i < 8; i++) { const v = 90 + Math.random() * 40; x.fillStyle = `rgb(${v + 35},${v - 5},${v - 40})`; x.fillRect(i * 16 + 1, 0, 14, 128); x.fillStyle = 'rgba(0,0,0,.35)'; x.fillRect(i * 16, 0, 2, 128); for (let k = 0; k < 5; k++) { x.fillStyle = 'rgba(40,20,5,.18)'; x.fillRect(i * 16 + 3 + Math.random() * 8, Math.random() * 128, 1.5, 6 + Math.random() * 18); } } });
  const wood = new THREE.MeshStandardMaterial({ map: woodTex, roughness: .9 }), roofM = new THREE.MeshStandardMaterial({ color: 0xa8322c, roughness: .8 }), snowM = new THREE.MeshStandardMaterial({ color: 0xf2f5fa, roughness: .85 });
  hutGlow = new THREE.MeshBasicMaterial({ color: 0xffc070, toneMapped: false }); const bulb = new THREE.MeshBasicMaterial({ color: 0xfff0c0, toneMapped: false }), red = new THREE.MeshStandardMaterial({ color: 0xc9382a, roughness: .7 }), gold = new THREE.MeshStandardMaterial({ color: 0xe0b04a, roughness: .5, metalness: .3 });
  const coat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .85 }), skin = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .7 });
  hutPool = new THREE.MeshBasicMaterial({ map: glowTex, color: 0xffb060, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 });
  const box = (w, h, d) => new THREE.BoxGeometry(w, h, d), mk = (x, y, z, rx = 0) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, 0, 0)), new THREE.Vector3(1, 1, 1));
  const eaveZ = D / 2 + .7 * K, eaveY = RIDGE - eaveZ * Math.tan(RK);
  const parts = [   // [geometry, material, local matrix, casts shadow]
    [box(W, Hh, .2 * K), wood, mk(0, Hh / 2, -D / 2 + .1 * K), true], [box(.2 * K, Hh, D), wood, mk(-W / 2 + .1 * K, Hh / 2, 0)], [box(.2 * K, Hh, D), wood, mk(W / 2 - .1 * K, Hh / 2, 0)],
    [box(W, 1.05 * HK, .35 * K), wood, mk(0, .525 * HK, D / 2 - .2 * K)], [box(W + .2 * K, .12 * HK, .6 * K), wood, mk(0, 1.08 * HK, D / 2 - .1 * K)],
    [box(W - .5 * K, Hh * .55, .04 * K), hutGlow, mk(0, 1.9 * HK, -D / 2 + .25 * K)],
    [box(.5 * K, .35 * HK, .4 * K), red, mk(-1.4 * K, 1.3 * HK, D / 2 - .1 * K)], [box(.5 * K, .35 * HK, .4 * K), red, mk(.5 * K, 1.3 * HK, D / 2 - .1 * K)],
    [box(.5 * K, .35 * HK, .4 * K), gold, mk(-.5 * K, 1.3 * HK, D / 2 - .1 * K)], [box(.5 * K, .35 * HK, .4 * K), gold, mk(1.4 * K, 1.3 * HK, D / 2 - .1 * K)],
    [box(W + 1.2 * K, .15 * K, LS), roofM, mk(0, RIDGE - LS / 2 * Math.sin(RK), (D / 2 + .7 * K) / 2, RK), true], [box(W + 1.2 * K, .15 * K, LS), roofM, mk(0, RIDGE - LS / 2 * Math.sin(RK), -(D / 2 + .7 * K) / 2, -RK), true],
    [box(W + 1.0 * K, .16 * K, LS * .96), snowM, mk(0, RIDGE - LS / 2 * Math.sin(RK) + .15 * K, (D / 2 + .7 * K) / 2, RK)], [box(W + 1.0 * K, .16 * K, LS * .96), snowM, mk(0, RIDGE - LS / 2 * Math.sin(RK) + .15 * K, -(D / 2 + .7 * K) / 2, -RK)],
  ]; for (let b = -3; b <= 3; b++) parts.push([box(.2 * K, .2 * K, .2 * K), bulb, mk(b * .6 * K, eaveY - .12 * K, eaveZ)]);
  const spots = []; for (let i = 0; i < 14; i++) { const a = i / 14 * TAU_, rr = R0 + 9 * K, x = XMAS.x + Math.cos(a) * rr, y = XMAS.y + Math.sin(a) * rr;
    if (pushOut(x, y, 3 * K)) continue; const nr = nearestRoad(x, y, 8 * K); if (nr && nr.d < nr.e.w / 2 + 3 * K) continue;
    spots.push(new THREE.Matrix4().compose(new THREE.Vector3(Math.cos(a) * rr, groundH(x, y) - gy, Math.sin(a) * rr), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, -a + Math.PI / 2, 0)), new THREE.Vector3(1, 1, 1))); }   // counters face outward, the queue forms on the square side
  const N = spots.length, tmp = new THREE.Matrix4();
  if (N) {
    for (const [geo, mat, L, sh] of parts) { const im = new THREE.InstancedMesh(geo, mat, N); for (let i = 0; i < N; i++) im.setMatrixAt(i, tmp.multiplyMatrices(spots[i], L)); im.castShadow = !!sh; im.receiveShadow = true; huts.add(im); }
    // the queue at each counter: a few people in winter coats, drawn as simple figures
    const bodyG = new THREE.CapsuleGeometry(.26, .9, 4, 8), headG = new THREE.SphereGeometry(.17, 10, 8), figs = []; const COATS = ['#b8322a', '#2c4f8a', '#3d3d44', '#2f6b45', '#d6a23a', '#7a3b6e', '#e8e4dc'], SKIN = ['#e7bd9c', '#c68b63', '#8d5a3a', '#f1cfb4'];
    for (let i = 0; i < N; i++) { const n = 2 + (i * 7 % 3); for (let j = 0; j < n; j++) figs.push([i, (((i * 31 + j * 17) % 10) / 10 - .5) * 2.4 * K, D / 2 + (1.3 + j * .95) * K, COATS[(i * 3 + j * 5) % COATS.length], SKIN[(i + j * 3) % SKIN.length]]); }
    const bi = new THREE.InstancedMesh(bodyG, coat, figs.length), hi = new THREE.InstancedMesh(headG, skin, figs.length), c = new THREE.Color();
    figs.forEach((f, k) => { const sc = new THREE.Matrix4().makeScale(K, HK * 1.05, K); bi.setMatrixAt(k, tmp.multiplyMatrices(spots[f[0]], new THREE.Matrix4().makeTranslation(f[1], .75 * HK, f[2])).multiply(sc)); bi.setColorAt(k, c.set(f[3]));
      hi.setMatrixAt(k, tmp.multiplyMatrices(spots[f[0]], new THREE.Matrix4().makeTranslation(f[1], 1.62 * HK, f[2])).multiply(new THREE.Matrix4().makeScale(K, HK, K))); hi.setColorAt(k, c.set(f[4])); });
    bi.receiveShadow = hi.receiveShadow = true; huts.add(bi, hi);
    // a warm pool of light on the snow in front of each counter, switched on after dark
    const pool = new THREE.InstancedMesh(new THREE.PlaneGeometry(11 * K, 8 * K).rotateX(-Math.PI / 2), hutPool, N); for (let i = 0; i < N; i++) pool.setMatrixAt(i, tmp.multiplyMatrices(spots[i], new THREE.Matrix4().makeTranslation(0, .5, D / 2 + 2.6 * K))); pool.frustumCulled = false; huts.add(pool);
  } }

/* ---------- each frame ---------- */
const COLS = [[1, .78, .45], [1, .2, .18], [1, .72, .2], [.45, .7, 1], [.3, 1, .45], [1, .45, .8]];
let said = false, showSaid = -1;
export function xmasOn() { if (G.season === 'winter') return true; if (G.season === 'summer') return false; const d = new Date(), m = d.getMonth(), day = d.getDate(); return (m === 10 && day >= 23) || (m === 11 && day <= 30); }
export function xmasTick(dt, toast) {
  const on = xmasOn(); root.visible = on; if (!on) return;
  hutPool.opacity = Math.min(1, (G.night || 0) * 1.2) * .75; hutGlow.color.setScalar(.55 + .55 * Math.min(1, (G.night || 0) * 1.4)).multiply(hutGlowBase);
  // you can't walk or drive through it
  const q = ppos(), d = dist(q.x, q.y, XMAS.x, XMAS.y), m = R0 + (player.mode === 'car' ? 14 : 6);
  if (d < m && d > 1e-3) { const k = (m - d) / d; q.x += (q.x - XMAS.x) * k; q.y += (q.y - XMAS.y) * k; if (q.vx != null && player.mode === 'car') { q.vx *= .5; q.vy *= .5; } }
  if (!said && d < 90 * K && G.state === 'play') { said = true; toast('The biggest Christmas tree in the world: 45 m, about 1,200 spruces, an angel on top', 5); }
  if (d > 1400 * K) return;   // too far to see the lights change
  const hr = G.hour, dark = G.night || 0, mins = (hr % 1) * 60, show = (hr >= 16.5 || hr < 1) && mins < 6, base = COLS[Math.floor(hr * 2) % COLS.length], T = performance.now() / 1000;
  const lv = hr >= 16.5 || hr < 7.5 ? .7 + .3 * Math.min(1, dark * 1.5) : .12;   // lit from 16:30, faint by day
  if (show && showSaid !== Math.floor(hr) && d < 120 * K && G.state === 'play') { showSaid = Math.floor(hr); toast('Light show!', 2.5); }
  for (let i = 0; i < NL; i++) {
    let r = base[0], g = base[1], b = base[2], k = lv * (.75 + .25 * Math.sin(T * 3 + i * 1.7));
    if (show) { const w = (lh[i] * 3 - T * .9 + la[i] / TAU_) % 1, c = COLS[((Math.floor(w * 6) % 6) + 6) % 6]; r = c[0]; g = c[1]; b = c[2]; k = 1.2 * (.5 + .5 * Math.sin((lh[i] * 9 - T * 4) + la[i] * 2)); }
    lc[i * 3] = r * k; lc[i * 3 + 1] = g * k; lc[i * 3 + 2] = b * k;
  }
  lgeo.attributes.color.needsUpdate = true;
}
