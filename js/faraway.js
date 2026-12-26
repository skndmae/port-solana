// Port Solana: the whole of Dortmund seen from high up. Streets and houses are only built for the few hundred metres around
// you; from the deck of the Florianturm or the roof of the U Tower you can see twenty times as far, so everything beyond that is drawn here in one go:
// the ground from the official aerial photos with the real streets and lakes on it, every house as a plain block in its own
// size, direction and colours, and at night its windows and the street lamps. Built the first time you go up.
import * as THREE from 'three';
import { G } from './core.js';
import { CD, BLD, LAMPS, WX, WY, KERB } from './city.js';
import { scene, snowFx, GQ, TILESIZE as TILE, canvasTex, LOAD_R, PHONE, pointMat } from './gfx.js';

let far = null; const NT = { value: 0 };
// seen this flat, even dull ground would throw the low sun back like a lake
const noShine = m => { const f = m.onBeforeCompile, key = m.customProgramCacheKey(); m.onBeforeCompile = (sh, r) => { f(sh, r); sh.fragmentShader = sh.fragmentShader.replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\nreflectedLight.directSpecular *= 0.0;'); }; m.customProgramCacheKey = () => key + 'dull'; };
const col = (c, h) => { c[0] = (h >> 16 & 255) / 255; c[1] = (h >> 8 & 255) / 255; c[2] = (h & 255) / 255; return c; };

function groundPicture(img) {
  const W = PHONE ? 1536 : 2048, H = Math.round(W * WY / WX), c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d'), k = W / WX; g.fillStyle = '#6f7a5a'; g.fillRect(0, 0, W, H); if (img) g.drawImage(img, 0, 0, W, H);
  const fill = (polys, style) => { g.fillStyle = style; g.beginPath(); for (const rings of polys) for (const r of rings) { g.moveTo(r[0] * k, r[1] * k); for (let i = 2; i < r.length; i += 2) g.lineTo(r[i] * k, r[i + 1] * k); g.closePath(); } g.fill('evenodd'); };
  const kinds = {}; for (const a of CD.areas) (kinds[a[0]] || (kinds[a[0]] = [])).push(a.slice(1)); for (const p of kinds.wood || []) fill([p], 'rgba(44,72,34,.5)'); fill(CD.low, '#55575b'); for (const p of kinds.water || []) fill([p], '#3f6f86'); return c;
}

function build(cx, cy, near) {
  const root = new THREE.Group(); root.name = 'far city';
  // the ground: the city's own picture, and plain land all the way to the horizon
  { const land = new THREE.Mesh(new THREE.CircleGeometry(68000, 48).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x5c6b45, roughness: 1, polygonOffset: true, polygonOffsetFactor: 2, polygonOffsetUnits: 24 })); snowFx(land.material, 'plain'); noShine(land.material); land.position.set(cx, KERB - 16, cy); root.add(land);
    const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1 }); snowFx(m, 'plain'); noShine(m); const p = new THREE.Mesh(new THREE.PlaneGeometry(WX, WY).rotateX(-Math.PI / 2), m); p.position.set(WX / 2, KERB - 9, WY / 2); root.add(p);
    const put = img => { const t = new THREE.CanvasTexture(groundPicture(img)); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; const c = t.image; t.onUpdate = () => { t.onUpdate = null; c.width = c.height = 1; }; if (m.map) m.map.dispose(); m.map = t; m.needsUpdate = true; }; put(null); new THREE.ImageLoader().load('assets/tex/ground.jpg', put); }
  // the houses that are not standing there for real: one block each, along its longest wall
  const L = [], small = { high: 5200, medium: 8500, low: 15000 }[GQ.level] || 8500; for (const b of BLD) { if (!(b.flags & 1) || b.tiny || b.prop || b.base > 30 || b.artU || b.name === 'Florianturm') continue; if (near(Math.floor(b.cx / TILE), Math.floor(b.cy / TILE))) continue; const A = (b.x1 - b.x0) * (b.y1 - b.y0); if (A < small) continue; L.push(b); }
  const g = new THREE.BoxGeometry(1, 1, 1).translate(0, .5, 0), n = L.length, roof = new Float32Array(n * 3), mat = new THREE.MeshStandardMaterial({ roughness: .92 }), im = new THREE.InstancedMesh(g, mat, n), O = new THREE.Object3D(), C = new THREE.Color(), q = [0, 0, 0];
  L.forEach((b, i) => { const r = b.ring; let a = 0, bl = 0, area = 0; for (let j = 0; j < r.length; j += 2) { const k = (j + 2) % r.length, dx = r[k] - r[j], dy = r[k + 1] - r[j + 1], l = dx * dx + dy * dy; area += r[j] * r[k + 1] - r[k] * r[j + 1]; if (l > bl) { bl = l; a = Math.atan2(dy, dx); } }
    const c = Math.cos(a), s = Math.sin(a); let u0 = 1e9, u1 = -1e9, v0 = 1e9, v1 = -1e9; for (let j = 0; j < r.length; j += 2) { const u = r[j] * c + r[j + 1] * s, v = -r[j] * s + r[j + 1] * c; if (u < u0) u0 = u; if (u > u1) u1 = u; if (v < v0) v0 = v; if (v > v1) v1 = v; }
    const f = Math.max(.72, Math.min(1, Math.sqrt(Math.abs(area) / 2 / ((u1 - u0) * (v1 - v0) || 1)))), mu = (u0 + u1) / 2, mv = (v0 + v1) / 2; O.position.set(mu * c - mv * s, KERB - 6, mu * s + mv * c); O.rotation.set(0, -a, 0); O.scale.set(Math.max(20, (u1 - u0) * f), Math.max(24, (b.eave + b.top) / 2 + 6), Math.max(20, (v1 - v0) * f)); O.updateMatrix(); im.setMatrixAt(i, O.matrix);
    col(q, b.wall || 0xbfb6a6); im.setColorAt(i, C.setRGB(q[0], q[1], q[2], THREE.SRGBColorSpace)); col(q, b.roof || 0x7a5a4a); C.setRGB(q[0], q[1], q[2], THREE.SRGBColorSpace); roof[i * 3] = C.r; roof[i * 3 + 1] = C.g; roof[i * 3 + 2] = C.b; });
  g.setAttribute('aRoof', new THREE.InstancedBufferAttribute(roof, 3));
  mat.onBeforeCompile = sh => { sh.uniforms.uNt = NT;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 aRoof; varying vec3 vRoof, vQ; varying float vUp;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvRoof = aRoof; vUp = normal.y; vQ = vec3(abs(normal.x) > .5 ? position.z * length(instanceMatrix[2].xyz) : position.x * length(instanceMatrix[0].xyz), position.y * length(instanceMatrix[1].xyz), fract(instanceMatrix[3].x * .137 + instanceMatrix[3].z * .291));');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vRoof, vQ; varying float vUp; uniform float uNt;').replace('#include <color_fragment>', '#include <color_fragment>\nif (vUp > .5) diffuseColor.rgb = vRoof;\ndiffuseColor.rgb *= 1.0 - .58 * uNt;')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
if (vUp < .5) { vec2 c = vec2(vQ.x / 27.0, vQ.y / 33.0), f = fract(c), i = floor(c); float fine = clamp(1.6 - 2.4 * max(fwidth(c.x), fwidth(c.y)), 0.0, 1.0), h = fract(sin(dot(i, vec2(12.9898, 78.233)) + vQ.z * 91.7) * 43758.5453), w = smoothstep(.24, .32, f.x) * smoothstep(.76, .68, f.x) * smoothstep(.26, .34, f.y) * smoothstep(.78, .7, f.y);
  diffuseColor.rgb *= 1.0 - .42 * mix(.26, w, fine); totalEmissiveRadiance += mix(.085, w * step(.66, h), fine) * uNt * mix(vec3(1.0, .7, .36), vec3(.72, .84, 1.0), step(.94, h)) * 1.25; }`); };
  mat.customProgramCacheKey = () => 'far-city'; snowFx(mat, 'plain'); noShine(mat); im.frustumCulled = false; root.add(im);
  // street lamps
  const P = []; for (const [x, y] of LAMPS) if (!near(Math.floor(x / TILE), Math.floor(y / TILE))) P.push(x, KERB + 70, y); const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  const lamps = new THREE.Points(pg, pointMat({ size: 1.7, sizeAttenuation: false, color: 0xffb765, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false })); lamps.frustumCulled = false; root.add(lamps);
  // haze all round where the land ends, so that it melts into the sky
  const hz = canvasTex(4, 128, c => { const q = c.createLinearGradient(0, 128, 0, 0); q.addColorStop(0, 'rgba(255,255,255,1)'); q.addColorStop(.42, 'rgba(255,255,255,1)'); q.addColorStop(.62, 'rgba(255,255,255,.62)'); q.addColorStop(.8, 'rgba(255,255,255,.2)'); q.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = q; c.fillRect(0, 0, 4, 128); });
  const haze = new THREE.Mesh(new THREE.CylinderGeometry(66500, 66500, 3700, 64, 1, true).translate(cx, KERB + 1650, cy), new THREE.MeshBasicMaterial({ map: hz, transparent: true, depthWrite: false, fog: false, side: THREE.BackSide })); haze.frustumCulled = false; haze.renderOrder = -1; root.add(haze);
  scene.add(root); return { root, lamps, n, haze, cx, cy };
}
function drop() { far.root.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) { if (o.material.map) o.material.map.dispose(); o.material.dispose(); } if (o.isInstancedMesh) o.dispose(); }); scene.remove(far.root); far = null; }
// show it from a place (cx, cy); reach: how far the real city is built around that place
export function farShow(cx, cy, reach = LOAD_R - 130) {
  if (far && (far.cx !== cx || far.cy !== cy)) drop();   // another place, another hole in the middle: all of it is made again
  if (!far) far = build(cx, cy, (i, j) => Math.hypot(Math.max(0, i * TILE - cx, cx - (i + 1) * TILE), Math.max(0, j * TILE - cy, cy - (j + 1) * TILE)) < reach); far.root.visible = true; return far.n;
}
export function farHide() { if (!far) return; if (PHONE) drop(); else far.root.visible = false; }   // (a phone needs the space for other things)
export function farTick() { if (!far || !far.root.visible) return; far.haze.material.color.copy(scene.fog.color); NT.value = G.night || 0; far.lamps.material.opacity = (G.night || 0) * .95; far.lamps.visible = (G.night || 0) > .03; }
