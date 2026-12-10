// The biggest Christmas tree in the world, on Hansaplatz (Dortmund's Weihnachtsstadt): 45 m of red spruces on a scaffold,
// garlands of lights, the trumpet angel on top and market huts around it. Up from 23 November to 30 December (or whenever
// the season is set to winter). After dark the lights change colour every half hour, and every full hour there is a light show.
import * as THREE from 'three';
import { scene } from './gfx.js';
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
{ const wood = new THREE.MeshStandardMaterial({ color: 0x6b4428, roughness: .9 }), roof = new THREE.MeshStandardMaterial({ color: 0xf2f4f7, roughness: .8 }), glow = new THREE.MeshBasicMaterial({ color: 0xffc46b, toneMapped: false });
  for (let i = 0; i < 14; i++) { const a = i / 14 * TAU_, rr = R0 + 9 * K, x = XMAS.x + Math.cos(a) * rr, y = XMAS.y + Math.sin(a) * rr;
    if (pushOut(x, y, 3 * K)) continue; const nr = nearestRoad(x, y, 8 * K); if (nr && nr.d < nr.e.w / 2 + 3 * K) continue;
    const h = new THREE.Group(), b = new THREE.Mesh(new THREE.BoxGeometry(4 * K, 2.6 * HK, 2.6 * K), wood); b.position.y = 1.3 * HK;
    const rf = new THREE.Mesh(new THREE.CylinderGeometry(2.1 * K, 2.1 * K, 4.4 * K, 3, 1), roof); rf.rotation.z = Math.PI / 2; rf.scale.set(1, 1, .75); rf.position.y = 2.6 * HK + .7 * K;
    const lit = new THREE.Mesh(new THREE.BoxGeometry(3.6 * K, .25 * HK, .1 * K), glow); lit.position.set(0, 2.3 * HK, 1.33 * K);
    h.add(b, rf, lit); h.position.set(Math.cos(a) * rr, groundH(x, y) - gy, Math.sin(a) * rr); h.rotation.y = -a - Math.PI / 2; b.castShadow = true; huts.add(h); } }

/* ---------- each frame ---------- */
const COLS = [[1, .78, .45], [1, .2, .18], [1, .72, .2], [.45, .7, 1], [.3, 1, .45], [1, .45, .8]];
let said = false, showSaid = -1;
export function xmasOn() { if (G.season === 'winter') return true; if (G.season === 'summer') return false; const d = new Date(), m = d.getMonth(), day = d.getDate(); return (m === 10 && day >= 23) || (m === 11 && day <= 30); }
export function xmasTick(dt, toast) {
  const on = xmasOn(); root.visible = on; if (!on) return;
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
