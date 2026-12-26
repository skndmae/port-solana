// Port Solana: renderer, post effects, sky, weather, static world meshes and visual effects.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { SMAAPass } from 'three/addons/postprocessing/SMAAPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { Sky } from 'three/addons/objects/Sky.js';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import {
  TAU, clamp, lerp, rnd, sr, srr, shade, col3, smooth, dist, angDiff, ramps, signs, benches, carts, awnings, neon, SPRAYS, SHELLS, SHELTERS, G, camS, ppos, player, groundH
} from './core.js';
import { CD, roofTris, stepWalls, BLD, RE, RN, WE, STOPS, TREES, LAMPS, FOUNTS, ENTS, STATIONS, ENTRANCES, PLAY, KERB, STREET as ROADY, EMB, HK, K, WX, WY, onEmbankment, KIND, streetLevel, nearestRoad, nearestWalk, linePt, offStreet, laneOff, lanesOn, addCircle, buildingAt, inBuilding, lightState, walkGreen, INN } from './city.js';
import { lookOf } from './looks.js';

export const scene = new THREE.Scene();
export const camera = new THREE.PerspectiveCamera(62, 1, 1, 7200);
export let renderer = null;
let composer, renderPass, bloomPass, gtaoPass = null, smaaPass = null, outPass, gradePass;
export const GQ = { level: 'medium', pr: 1, baseFov: 62 };
const dummy = new THREE.Object3D();
const _col = new THREE.Color();

/* ---------- a steady picture ---------- */
// A tiny spot can be brighter than the picture format can hold: the low sun in the paint of a car, your headlights in a shop window. The
// glow round bright things then blows it up to a big square that flashes for a moment, white on one device and black on another. So no
// surface gets brighter than this (a street lamp has about 4)
THREE.ShaderChunk.opaque_fragment = THREE.ShaderChunk.opaque_fragment.replace('vec4( outgoingLight, diffuseColor.a )', 'vec4( min( max( vec3( 0.0 ), outgoingLight ), vec3( 12.0 ) ), diffuseColor.a )');
// The shadows of the sun and the moon only exist round you. They fade in at the edge of that area: with a hard edge the street in front
// of you goes black all at once. SHC: the middle of the area on the shadow map (it moves with you in every picture, the map does not),
// and 1 to fade, 0 for a room, where the map covers everything
const SHC = { x: .5, y: .5, z: 0 };
THREE.ShaderChunk.shadowmap_pars_fragment = 'uniform vec3 uShC;\n' + THREE.ShaderChunk.shadowmap_pars_fragment.replace('return mix( 1.0, shadow, shadowIntensity );', 'vec2 shE = smoothstep( vec2( .46 ), vec2( .3 ), abs( shadowCoord.xy - uShC.xy ) ); return mix( 1.0, shadow, shadowIntensity * mix( 1.0, shE.x * shE.y, uShC.z ) );');
for (const k of ['standard', 'physical', 'lambert', 'phong', 'toon', 'shadow']) THREE.ShaderLib[k].uniforms.uShC = { value: SHC };
// points of light keep their size when the picture gets coarser (see resizeGfx)
const PTS = []; export function pointMat(o) { const m = new THREE.PointsMaterial(o); m.userData.size = o.size; m.size = o.size * (GQ.k || 1); PTS.push(m); return m; }

/* ---------- memory ---------- */
// An iPhone gives a web page about as much memory as three or four big apps; when the page wants more, Safari closes it and loads
// it again, in the middle of the game. So on phones and tablets everything big comes in a smaller size (see also the light models in
// avatars.js), and whatever has arrived on the graphics card is not kept a second time in the page's own memory
export const PHONE = matchMedia('(pointer: coarse)').matches;
// the pictures on a loaded model: closed as soon as the last texture that needs one has been sent to the card
export function freePictures(root) {
  const need = new Map(), all = new Set();
  root.traverse(o => { if (o.material) for (const m of [].concat(o.material)) for (const k in m) { const t = m[k]; if (t && t.isTexture && t.source.data && !all.has(t)) { all.add(t); need.set(t.source, (need.get(t.source) || 0) + 1); } } });
  for (const t of all) t.onUpdate = () => { t.onUpdate = null; const n = need.get(t.source) - 1; need.set(t.source, n); if (n <= 0 && t.source.data && t.source.data.close) t.source.data.close(); };
}
// the corners of a piece of the city (its size is worked out before, the camera needs that to know what is in the picture)
const NONE = new Float32Array(0);
function freeCorners(g) { if (!g.boundingSphere) g.computeBoundingSphere(); for (const k in g.attributes) g.attributes[k].onUpload(function () { this.array = NONE; }); if (g.index) g.index.onUpload(function () { this.array = NONE; }); return g; }

/* ---------- canvas textures ---------- */
export function canvasTex(w, h, draw, rep, srgb = true) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); if (rep) t.wrapS = t.wrapT = THREE.RepeatWrapping; if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  t.onUpdate = () => { t.onUpdate = null; c.width = c.height = 1; };   // painted once, and never painted over
  return t;
}
const stationLabelMats = new Map();
function stationLabelMat(s) {
  if (stationLabelMats.has(s.id)) return stationLabelMats.get(s.id);
  const lines = (s.lines || []).join(' · '), tex = canvasTex(512, 128, (c, w, h) => {
    c.fillStyle = s.type === 's' ? '#167d3a' : s.type === 'h' ? '#be3b24' : '#1d4f9c'; c.fillRect(0, 0, w, h);
    c.fillStyle = '#fff'; c.textAlign = 'center'; c.textBaseline = 'middle';
    let size = 36; c.font = `800 ${size}px Arial,sans-serif`;
    while (c.measureText(s.name).width > 480 && size > 19) { size -= 2; c.font = `800 ${size}px Arial,sans-serif`; }
    c.fillText(s.name, w / 2, lines ? 48 : 66, 480);
    if (lines) { c.font = '700 22px Arial,sans-serif'; c.fillText(lines, w / 2, 94, 480); }
  });
  const mat = new THREE.MeshBasicMaterial({ map: tex, toneMapped: false }); stationLabelMats.set(s.id, mat); return mat;
}
const noiseFill = (x, w, h, base, amp, n) => { for (let i = 0; i < n; i++) { const v = base + (Math.random() - .5) * amp | 0; x.fillStyle = `rgb(${v},${v},${v})`; x.fillRect(Math.random() * w, Math.random() * h, 1 + Math.random() * 2, 1 + Math.random() * 2); } };
// one texture repeat covers four windows across and four storeys up
const UW = 4 * 3.3 * K, UH = 4 * 3.2 * HK;
const facadeA = canvasTex(512, 512, x => { x.fillStyle = '#fff'; x.fillRect(0, 0, 512, 512); noiseFill(x, 512, 512, 238, 26, 5000);
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { const X = i * 128, Y = j * 128; x.fillStyle = '#e2e2e2'; x.fillRect(X, Y + 114, 128, 14); x.fillStyle = '#cfcfcf'; x.fillRect(X + 16, Y + 14, 96, 92);
    const g = x.createLinearGradient(X, Y, X + 110, Y + 128); g.addColorStop(0, '#c6d8ea'); g.addColorStop(.42, '#5a7695'); g.addColorStop(1, '#2a3b52'); x.fillStyle = g; x.fillRect(X + 20, Y + 18, 88, 84);
    x.fillStyle = '#cbcbcb'; x.fillRect(X + 62, Y + 18, 4, 84); x.fillRect(X + 20, Y + 56, 88, 3); } }, true);
const facadeAorm = canvasTex(512, 512, x => { x.fillStyle = 'rgb(255,225,0)'; x.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { const X = i * 128, Y = j * 128; x.fillStyle = 'rgb(255,150,40)'; x.fillRect(X + 16, Y + 14, 96, 92); x.fillStyle = 'rgb(255,20,200)'; x.fillRect(X + 20, Y + 18, 88, 84); x.fillStyle = 'rgb(255,150,40)'; x.fillRect(X + 62, Y + 18, 4, 84); x.fillRect(X + 20, Y + 56, 88, 3); } }, true, false);
const emisA = canvasTex(512, 512, x => { x.fillStyle = '#000'; x.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) if (sr() < .42) { const X = i * 128, Y = j * 128, c = ['#e8b070', '#f0c890', '#d89a5a', '#b8d4f0', '#ffb860', '#ffd9a0'][sr() * 6 | 0]; const g = x.createLinearGradient(0, Y + 18, 0, Y + 102); g.addColorStop(0, c); g.addColorStop(1, sr() < .5 ? c : '#553a20'); x.fillStyle = g; x.fillRect(X + 20, Y + 18, 88, 84); } }, true);
// halls and workshops: ribbed metal sheets, a band of windows high up and the odd roller door
const facadeC = canvasTex(512, 512, x => { x.fillStyle = '#f0f0ee'; x.fillRect(0, 0, 512, 512); for (let i = 0; i < 512; i += 8) { x.fillStyle = 'rgba(0,0,0,.10)'; x.fillRect(i, 0, 2, 512); x.fillStyle = 'rgba(255,255,255,.5)'; x.fillRect(i + 3, 0, 2, 512); }
  x.fillStyle = '#dcdcd8'; x.fillRect(0, 380, 512, 6); x.fillStyle = '#c3c2bd'; x.fillRect(0, 470, 512, 42); x.fillStyle = '#d9dcdd'; x.fillRect(0, 92, 512, 62); const g = x.createLinearGradient(0, 96, 0, 150); g.addColorStop(0, '#9fb3c4'); g.addColorStop(1, '#3e5163'); x.fillStyle = g; for (let i = 0; i < 16; i++) x.fillRect(i * 32 + 2, 96, 28, 54); }, true);
const facadeCorm = canvasTex(512, 512, x => { x.fillStyle = 'rgb(255,150,40)'; x.fillRect(0, 0, 512, 512); x.fillStyle = 'rgb(255,30,180)'; for (let i = 0; i < 16; i++) x.fillRect(i * 32 + 2, 96, 28, 54); }, true, false);
const emisC = canvasTex(512, 512, x => { x.fillStyle = '#000'; x.fillRect(0, 0, 512, 512); x.fillStyle = '#7f8a90'; for (let i = 0; i < 16; i++) if (i % 5 < 2) x.fillRect(i * 32 + 2, 96, 28, 54); }, true);
// homes: rendered or brick walls with one ordinary window per bay, in a white frame set back into the wall
const HWIN = [42, 34, 44, 56];   // the window inside its 128 px bay: left, top, width, height (about 1.1 x 1.4 m)
const homeWindow = (x, X, Y) => { const [a, b, w, h] = HWIN, L = X + a, T = Y + b;
  x.fillStyle = 'rgba(60,62,70,.34)'; x.fillRect(L - 3, T - 4, w + 6, h + 5);   // the reveal, in shadow at the top
  x.fillStyle = '#fbfbfa'; x.fillRect(L - 1, T, w + 2, h); const g = x.createLinearGradient(L, T, L + w, T + h); g.addColorStop(0, '#a9bccd'); g.addColorStop(.45, '#4b6078'); g.addColorStop(1, '#26333f'); x.fillStyle = g; x.fillRect(L + 3, T + 3, w - 6, h - 6);
  x.fillStyle = '#f2f1ee'; x.fillRect(L - 4, T + h, w + 8, 4); x.fillStyle = 'rgba(50,48,46,.28)'; x.fillRect(L - 4, T + h + 4, w + 8, 3); };
const facadeD = canvasTex(512, 512, x => { x.fillStyle = '#f9f9f9'; x.fillRect(0, 0, 512, 512); noiseFill(x, 512, 512, 248, 6, 6000);
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) homeWindow(x, i * 128, j * 128); }, true);
const facadeE = canvasTex(512, 512, x => { x.fillStyle = '#dcd8d2'; x.fillRect(0, 0, 512, 512);
  for (let y = 0; y < 512; y += 5) for (let bx = (y / 5 % 2) * 6 - 6; bx < 512; bx += 12) { const v = 188 + Math.random() * 60 | 0; x.fillStyle = `rgb(${v},${v - 4},${v - 8})`; x.fillRect(bx, y + 1, 11, 4); }
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) homeWindow(x, i * 128, j * 128); }, true);
const facadeDorm = canvasTex(512, 512, x => { x.fillStyle = 'rgb(255,232,0)'; x.fillRect(0, 0, 512, 512); const [a, b, w, h] = HWIN;
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { x.fillStyle = 'rgb(255,120,0)'; x.fillRect(i * 128 + a - 1, j * 128 + b, w + 2, h); x.fillStyle = 'rgb(255,20,200)'; x.fillRect(i * 128 + a + 3, j * 128 + b + 3, w - 6, h - 6); } }, true, false);
const emisD = canvasTex(512, 512, x => { x.fillStyle = '#000'; x.fillRect(0, 0, 512, 512); const [a, b, w, h] = HWIN;
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) if (sr() < .42) { x.fillStyle = ['#e8b070', '#f0c890', '#ffd9a0', '#ffc98a', '#cfe0f0'][sr() * 5 | 0]; x.fillRect(i * 128 + a + 3, j * 128 + b + 3, w - 6, h - 6); } }, true);
const roofTex = canvasTex(128, 128, x => { x.fillStyle = '#ffffff'; x.fillRect(0, 0, 128, 128); for (let y = 0; y < 128; y += 8) { x.fillStyle = 'rgba(0,0,0,.28)'; x.fillRect(0, y + 6, 128, 2); for (let bx = (y / 8 % 2) * 5; bx < 128; bx += 10) { const v = 215 + Math.random() * 40 | 0; x.fillStyle = `rgb(${v},${v},${v})`; x.fillRect(bx, y, 9, 6); } } }, true);
const gravelTex = canvasTex(128, 128, x => { x.fillStyle = '#e4e4e4'; x.fillRect(0, 0, 128, 128); for (let i = 0; i < 2600; i++) { const v = 170 + Math.random() * 85 | 0; x.fillStyle = `rgb(${v},${v},${v})`; x.fillRect(Math.random() * 128, Math.random() * 128, 1 + Math.random() * 2, 1 + Math.random() * 2); } }, true);
const leafTex2 = canvasTex(128, 128, x => { x.fillStyle = '#d8d8d8'; x.fillRect(0, 0, 128, 128); for (let i = 0; i < 900; i++) { const v = 130 + Math.random() * 125 | 0; x.fillStyle = `rgb(${v},${v},${v})`; x.beginPath(); x.ellipse(Math.random() * 128, Math.random() * 128, 2 + Math.random() * 3, 1.5 + Math.random() * 2, Math.random() * 3, 0, TAU); x.fill(); } }, true);
// leaves with gaps between them, for tree crowns (grey: each tree tints them its own green)
const leafTex3 = canvasTex(128, 128, x => { x.clearRect(0, 0, 128, 128); let s = 7; const r = () => (s = s * 16807 % 2147483647) / 2147483647;
  for (let i = 0; i < 1100; i++) { const v = 150 + r() * 105 | 0; x.fillStyle = `rgb(${v},${v},${v})`; x.beginPath(); x.ellipse(r() * 128, r() * 128, 2.2 + r() * 3, 1.4 + r() * 2, r() * TAU, 0, TAU); x.fill(); } }, true);
const facadeB = canvasTex(512, 512, x => { const g = x.createLinearGradient(0, 0, 512, 512); g.addColorStop(0, '#d4e4f2'); g.addColorStop(.5, '#6f8cab'); g.addColorStop(1, '#3a4f69'); x.fillStyle = g; x.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { const X = i * 128, Y = j * 128; x.fillStyle = '#dfe4ea'; x.fillRect(X, Y, 6, 128); x.fillRect(X, Y + 104, 128, 24); x.fillStyle = 'rgba(255,255,255,.18)'; x.fillRect(X + 6, Y, 30, 104); } }, true);
const facadeBorm = canvasTex(512, 512, x => { x.fillStyle = 'rgb(255,12,235)'; x.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { const X = i * 128, Y = j * 128; x.fillStyle = 'rgb(255,120,90)'; x.fillRect(X, Y, 6, 128); x.fillRect(X, Y + 104, 128, 24); } }, true, false);
const emisB = canvasTex(512, 512, x => { x.fillStyle = '#000'; x.fillRect(0, 0, 512, 512);
  for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) if (sr() < .4) { x.fillStyle = sr() < .6 ? '#c8dcf0' : '#f0c88c'; x.fillRect(i * 128 + 6, j * 128, 122, 104); } }, true);
const asphalt = canvasTex(256, 256, x => { x.fillStyle = '#3d4047'; x.fillRect(0, 0, 256, 256); noiseFill(x, 256, 256, 66, 40, 9000);
  x.strokeStyle = 'rgba(20,20,24,.5)'; x.lineWidth = 1; for (let i = 0; i < 6; i++) { x.beginPath(); let px = Math.random() * 256, py = Math.random() * 256; x.moveTo(px, py); for (let k = 0; k < 6; k++) { px += rnd(-18, 18); py += rnd(-18, 18); x.lineTo(px, py); } x.stroke(); }
  for (let i = 0; i < 5; i++) { x.fillStyle = 'rgba(0,0,0,.08)'; x.beginPath(); x.ellipse(Math.random() * 256, Math.random() * 256, rnd(10, 40), rnd(6, 20), rnd(0, 3), 0, TAU); x.fill(); } }, true);
asphalt.repeat.set(160 / 90, 160 / 90);
const asphaltR = canvasTex(256, 256, x => { x.fillStyle = 'rgb(255,230,0)'; x.fillRect(0, 0, 256, 256); for (let i = 0; i < 4000; i++) { const v = 180 + Math.random() * 75 | 0; x.fillStyle = `rgb(255,${v},0)`; x.fillRect(Math.random() * 256, Math.random() * 256, 2, 2); } }, true, false);
asphaltR.repeat.copy(asphalt.repeat);
const groundTex = canvasTex(256, 256, x => { x.fillStyle = '#fff'; x.fillRect(0, 0, 256, 256); noiseFill(x, 256, 256, 228, 40, 12000); x.strokeStyle = 'rgba(0,0,0,.07)'; for (let i = 0; i <= 256; i += 32) { x.beginPath(); x.moveTo(i, 0); x.lineTo(i, 256); x.stroke(); x.beginPath(); x.moveTo(0, i); x.lineTo(256, i); x.stroke(); } }, true);
export const glowTex = canvasTex(64, 64, x => { const g = x.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(.25, 'rgba(255,255,255,.55)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); });
const blobTex = canvasTex(64, 64, x => { const g = x.createRadialGradient(32, 32, 2, 32, 32, 32); g.addColorStop(0, 'rgba(0,0,0,.75)'); g.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); });
// the pool two headlights throw on the road: narrow and faint at the bumper, brightest a car's length ahead, soft at every edge
const beamTex = canvasTex(256, 128, x => { const im = x.createImageData(256, 128); for (let j = 0; j < 128; j++) for (let i = 0; i < 256; i++) { const u = i / 255, v = (j - 63.5) / 64, s = .15 + .36 * u, two = Math.exp(-((Math.abs(v) - .2 * (1 - u * .6)) ** 2) / (2 * s * s * .5)), a = Math.min(1, u / .16) ** 1.4 * Math.pow(1 - u, 1.55) * two * (1 - Math.abs(v)) ** .6 * 1.5, k = (j * 256 + i) * 4; im.data[k] = im.data[k + 1] = im.data[k + 2] = 255; im.data[k + 3] = Math.min(255, a * 255); } x.putImageData(im, 0, 0); });
const markTex = canvasTex(8, 64, x => { const g = x.createLinearGradient(0, 64, 0, 0); g.addColorStop(0, 'rgba(255,255,255,.95)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 8, 64); });
const leafTex = canvasTex(64, 256, x => { x.clearRect(0, 0, 64, 256); x.strokeStyle = '#5b7f2a'; x.lineWidth = 3; x.beginPath(); x.moveTo(32, 256); x.lineTo(32, 0); x.stroke();
  for (let i = 0; i < 26; i++) { const y = 250 - i * 9.6, l = 28 * Math.sin((i + 2) / 30 * Math.PI) + 3; const g = x.createLinearGradient(32, y, 32 - l, y - 16); g.addColorStop(0, '#3f8f32'); g.addColorStop(1, '#8fc95a'); x.strokeStyle = g; x.lineWidth = 4;
    x.beginPath(); x.moveTo(32, y); x.quadraticCurveTo(32 - l * .5, y - 4, 32 - l, y - 14); x.stroke(); x.beginPath(); x.moveTo(32, y); x.quadraticCurveTo(32 + l * .5, y - 4, 32 + l, y - 14); x.stroke(); } });
const barkTex = canvasTex(64, 128, x => { x.fillStyle = '#8a6a4a'; x.fillRect(0, 0, 64, 128); for (let y = 0; y < 128; y += 8) { x.fillStyle = 'rgba(60,40,25,.45)'; x.fillRect(0, y, 64, 2); } noiseFill(x, 64, 128, 130, 50, 600); }, true);
// fine twigs for bare winter crowns: a branching sprig, drawn once
const twigTex = canvasTex(128, 128, x => { x.clearRect(0, 0, 128, 128); x.lineCap = 'round'; let s = 99; const r = () => (s = s * 16807 % 2147483647) / 2147483647;
  const br = (px, py, a, l, w, d) => { const ex = px + Math.cos(a) * l, ey = py - Math.sin(a) * l; x.strokeStyle = `rgb(${66 + d * 7},${58 + d * 6},${50 + d * 5})`; x.lineWidth = w; x.beginPath(); x.moveTo(px, py); x.lineTo(ex, ey); x.stroke();
    if (d < 6) { const n = 2 + (r() < .35 ? 1 : 0); for (let k = 0; k < n; k++) br(ex, ey, a + (r() - .5) * 1.25, l * (.66 + r() * .14), Math.max(.6, w * .68), d + 1); } };
  br(64, 128, Math.PI / 2, 30, 3.2, 0); });
const cloudTex = canvasTex(512, 512, x => { x.clearRect(0, 0, 512, 512);
  for (let i = 0; i < 160; i++) { const cx = Math.random() * 512, cy = Math.random() * 512, r = rnd(20, 90); for (const ox of [-512, 0, 512]) for (const oy of [-512, 0, 512]) { const g = x.createRadialGradient(cx + ox, cy + oy, 0, cx + ox, cy + oy, r); g.addColorStop(0, 'rgba(255,255,255,.22)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(cx + ox - r, cy + oy - r, r * 2, r * 2); } } }, true);
cloudTex.repeat.set(3, 3);
const shallowTex = canvasTex(256, 8, x => { const g = x.createLinearGradient(0, 0, 256, 0); g.addColorStop(0, 'rgba(110,235,220,.75)'); g.addColorStop(1, 'rgba(110,235,220,0)'); x.fillStyle = g; x.fillRect(0, 0, 256, 8); });
const poolTex = canvasTex(64, 64, x => { const g = x.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, 'rgba(255,206,140,.8)'); g.addColorStop(.3, 'rgba(255,200,130,.42)'); g.addColorStop(.6, 'rgba(255,190,120,.14)'); g.addColorStop(.85, 'rgba(255,185,110,.03)'); g.addColorStop(1, 'rgba(255,185,110,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); });

/* ---------- materials ---------- */
export const M = {};
M.bldA = new THREE.MeshStandardMaterial({ vertexColors: true, map: facadeA, roughnessMap: facadeAorm, metalnessMap: facadeAorm, roughness: 1, metalness: 1, emissive: 0xffffff, emissiveMap: emisA, emissiveIntensity: 0 });
M.bldC = new THREE.MeshStandardMaterial({ vertexColors: true, map: facadeC, roughnessMap: facadeCorm, metalnessMap: facadeCorm, roughness: 1, metalness: 1, emissive: 0xffffff, emissiveMap: emisC, emissiveIntensity: 0 });
M.bldD = new THREE.MeshStandardMaterial({ vertexColors: true, map: facadeD, roughnessMap: facadeDorm, metalnessMap: facadeDorm, roughness: 1, metalness: 1, emissive: 0xffffff, emissiveMap: emisD, emissiveIntensity: 0 });
M.bldE = new THREE.MeshStandardMaterial({ vertexColors: true, map: facadeE, roughnessMap: facadeDorm, metalnessMap: facadeDorm, roughness: 1, metalness: 1, emissive: 0xffffff, emissiveMap: emisD, emissiveIntensity: 0 });
M.roof = new THREE.MeshStandardMaterial({ vertexColors: true, map: roofTex, roughness: .82, metalness: 0 });
M.flat = new THREE.MeshStandardMaterial({ vertexColors: true, map: gravelTex, roughness: .95, metalness: 0 });
M.bldB = new THREE.MeshStandardMaterial({ vertexColors: true, map: facadeB, roughnessMap: facadeBorm, metalnessMap: facadeBorm, roughness: 1, metalness: 1, emissive: 0xffffff, emissiveMap: emisB, emissiveIntensity: 0 });

// Fake rooms behind the glass ("interior mapping"): each window cell gets a room with walls, floor, ceiling, furniture and blinds.
export const ROOM = { night: { value: 0 } };
function interiors(mat, kind) {
  mat.onBeforeCompile = sh => {
    sh.uniforms.uRoomNight = ROOM.night;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWPos; varying vec3 vWN;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvWPos = (modelMatrix * vec4(transformed, 1.0)).xyz; vWN = normalize(mat3(modelMatrix) * objectNormal);');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
varying vec3 vWPos; varying vec3 vWN; uniform float uRoomNight;
float rh(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
float glassK = 0.0; vec3 roomAlb = vec3(0.0); float roomLight = 1.0;
{
  vec2 cuv = vMapUv * 4.0; vec2 cell = floor(cuv); vec2 lc = fract(cuv);
  ${kind === 0 ? 'vec4 R = vec4(0.156, 0.203, 0.844, 0.859); bool frame = abs(lc.x - 0.5) < 0.017 || abs(lc.y - 0.553) < 0.012;' : kind === 2 ? `vec4 R = vec4(${(HWIN[0] + 3) / 128}, ${1 - (HWIN[1] + HWIN[3] - 3) / 128}, ${(HWIN[0] + HWIN[2] - 3) / 128}, ${1 - (HWIN[1] + 3) / 128}); bool frame = fract(cell.x * 0.37 + cell.y * 0.61 + floor(vWPos.y / 120.0) * 0.5) > 0.45 && abs(lc.x - 0.5) < 0.012;` : 'vec4 R = vec4(0.047, 0.1875, 1.0, 1.0); bool frame = false;'}
  if (abs(vWN.y) < 0.5 && lc.x > R.x && lc.x < R.z && lc.y > R.y && lc.y < R.w && !frame) {
    vec2 ru = (lc - R.xy) / (R.zw - R.xy);
    vec2 id = cell + floor(vWPos.xz / 97.0) * 7.0 + floor(vWPos.y / 120.0) * 13.0;
    float h1 = rh(id), h2 = rh(id + 3.1), h3 = rh(id + 7.7), h4 = rh(id + 1.9);
    vec3 N = normalize(vec3(vWN.x, 0.0, vWN.z) + vec3(1e-5, 0.0, 0.0)); vec3 T = vec3(N.z, 0.0, -N.x);
    float su = dot(dFdx(vWPos), T) * dFdx(vMapUv.x) + dot(dFdy(vWPos), T) * dFdy(vMapUv.x); if (su < 0.0) T = -T;
    vec3 dir = normalize(vWPos - cameraPosition);
    vec3 d = vec3(dot(dir, T) / ((R.z - R.x) * 26.0), dir.y / ((R.w - R.y) * 30.0), -dot(dir, N) / (24.0 + h3 * 10.0));
    d.z = max(d.z, 1e-3);
    float tx = d.x > 0.0 ? (1.0 - ru.x) / d.x : -ru.x / min(d.x, -1e-5);
    float ty = d.y > 0.0 ? (1.0 - ru.y) / d.y : -ru.y / min(d.y, -1e-5);
    float tz = 1.0 / d.z; float t = min(tx, min(ty, tz)); vec3 hp = vec3(ru, 0.0) + d * t;
    vec3 wall = mix(vec3(0.86, 0.82, 0.74), vec3(0.62, 0.70, 0.74), h1); if (h2 > 0.8) wall = vec3(0.78, 0.55, 0.42);
    vec3 floorC = mix(vec3(0.42, 0.30, 0.21), vec3(0.55, 0.55, 0.56), step(0.6, h3));
    if (t == tz) { roomAlb = wall * 0.92; roomLight = 0.95;
      // furniture against the back wall and a picture
      if (hp.y < 0.32 && abs(hp.x - (0.3 + h4 * 0.4)) < 0.22) roomAlb = mix(vec3(0.25, 0.2, 0.18), vec3(0.35, 0.42, 0.52), h2);
      if (abs(hp.x - 0.5 + (h1 - 0.5) * 0.3) < 0.12 && abs(hp.y - 0.62) < 0.1) roomAlb = mix(vec3(0.75, 0.35, 0.3), vec3(0.25, 0.45, 0.6), h4);
    } else if (t == tx) { roomAlb = wall * 0.78; roomLight = 0.8 - hp.z * 0.2; }
    else if (d.y < 0.0) { roomAlb = floorC; roomLight = 0.55 + hp.z * 0.15; }
    else { roomAlb = vec3(0.9); roomLight = 1.35 - length(hp.xz - vec2(0.5)) * 0.9; }
    roomLight *= 1.0 - hp.z * 0.25;
    // blinds pulled down part of the way
    float blind = h2 < 0.45 ? h3 * 0.7 : 0.0;
    if (ru.y > 1.0 - blind) { roomAlb = vec3(0.82, 0.78, 0.7) * (0.85 + 0.15 * step(0.5, fract(ru.y * 18.0))); roomLight = 1.1; }
    roomAlb = clamp(roomAlb, 0.0, 1.0); roomLight = clamp(roomLight, 0.2, 1.6);
    glassK = 1.0;
    diffuseColor.rgb = roomAlb * roomLight * mix(0.22, 0.05, uRoomNight);
  }
}`)
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = mix(metalnessFactor, mix(0.32, 0.12, uRoomNight), glassK);')
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.05, glassK);')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance = mix(totalEmissiveRadiance, totalEmissiveRadiance * roomAlb * roomLight * 1.5, glassK);');
  };
  mat.customProgramCacheKey = () => 'rooms' + kind;
}
interiors(M.bldA, 0); interiors(M.bldB, 1); interiors(M.bldD, 2); interiors(M.bldE, 2);
// Ground-floor shops along the shopping streets: display windows with a lit shop behind them (shelves of goods, clothes
// on rails or a café), a door in some bays, piers in the building's own colour and a fascia board on top.
// uv.x counts bays along the wall (its whole part also picks the shop), uv.y runs 0..1 up the shop front.
M.shop = new THREE.MeshStandardMaterial({ vertexColors: true, map: canvasTex(4, 4, x => { x.fillStyle = '#fff'; x.fillRect(0, 0, 4, 4); }), roughness: .6, metalness: 0, emissive: 0xffffff });
M.shop.onBeforeCompile = sh => {
  sh.uniforms.uRoomNight = ROOM.night;
  sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWPos; varying vec3 vWN;')
    .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvWPos = (modelMatrix * vec4(transformed, 1.0)).xyz; vWN = normalize(mat3(modelMatrix) * objectNormal);');
  sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
varying vec3 vWPos; varying vec3 vWN; uniform float uRoomNight;
float sh1(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
vec3 shopPal(float h) { return h < .2 ? vec3(.04, .14, .1) : h < .4 ? vec3(.05, .07, .15) : h < .55 ? vec3(.22, .035, .045) : h < .7 ? vec3(.025, .025, .03) : h < .85 ? vec3(.6, .56, .48) : vec3(.16, .18, .2); }`)
    .replace('#include <color_fragment>', `#include <color_fragment>
float glassK = 0.0; vec3 shopEm = vec3(0.0);
{
  float bay = floor(vMapUv.x); vec2 b = vec2(fract(vMapUv.x), vMapUv.y);
  float h1 = sh1(vec2(bay, 1.7)), h2 = sh1(vec2(bay, 5.3)), h3 = sh1(vec2(bay, 9.1)), h4 = sh1(vec2(bay, 13.7));
  vec3 wall = diffuseColor.rgb;
  bool pier = b.x < .05 || b.x > .95, fascia = b.y > .78, riser = b.y < .08, door = h2 < .3 && abs(b.x - .5) < .15 && b.y < .78;
  if (fascia) { diffuseColor.rgb = pier ? wall : b.y < .8 ? vec3(.74, .71, .65) : shopPal(h1); }
  else if (pier || (riser && !door)) { diffuseColor.rgb = wall * (riser ? .8 : 1.0); }
  else {
    // the window (or the door): thin dark frames and a transom bar, then glass with the shop behind it
    vec2 w0 = door ? vec2(.35, 0.0) : vec2(.05, .08), w1 = door ? vec2(.65, .78) : vec2(.95, .78), ru = (b - w0) / (w1 - w0);
    float fr = .02 / (w1.x - w0.x), fy = .022 / (w1.y - w0.y);
    bool frame = ru.x < fr || ru.x > 1.0 - fr || ru.y < fy || ru.y > 1.0 - fy || abs(ru.y - .8) < fy * .6 || (!door && h3 > .6 && abs(ru.x - .5) < fr * .5);
    if (frame) diffuseColor.rgb = vec3(.06, .065, .07);
    else {
      // looking into the shop: a box behind the glass (interior mapping)
      vec3 N = normalize(vec3(vWN.x, 0.0, vWN.z) + vec3(1e-5, 0.0, 0.0)); vec3 T = vec3(N.z, 0.0, -N.x);
      float su = dot(dFdx(vWPos), T) * dFdx(vMapUv.x) + dot(dFdy(vWPos), T) * dFdy(vMapUv.x); if (su < 0.0) T = -T;
      vec3 dir = normalize(vWPos - cameraPosition);
      vec3 d = vec3(dot(dir, T) / ((w1.x - w0.x) * 52.0), dir.y / ((w1.y - w0.y) * 37.0), -dot(dir, N) / 38.0); d.z = max(d.z, 1e-3);
      float tx = d.x > 0.0 ? (1.0 - ru.x) / d.x : -ru.x / min(d.x, -1e-5), ty = d.y > 0.0 ? (1.0 - ru.y) / d.y : -ru.y / min(d.y, -1e-5);
      float tz = 1.0 / d.z, t = min(tx, min(ty, tz)); vec3 hp = vec3(ru, 0.0) + d * t;
      vec3 alb = mix(vec3(.92, .9, .86), vec3(.84, .87, .9), h4); float lit = 1.0;
      if (t == tz || t == tx) {
        float x = t == tz ? hp.x : hp.z; if (t == tx) alb *= .8;
        if (h3 < .45) {   // shelves full of goods
          float row = floor(hp.y * 5.0), fy2 = fract(hp.y * 5.0);
          if (hp.y > .12 && hp.y < .82) { float item = floor(x * 26.0 + row * 3.0), hi = sh1(vec2(item, bay + row));
            alb = fy2 < .14 ? vec3(.3, .28, .26) : fy2 < .8 && hi > .25 ? mix(vec3(.8, .25, .2), vec3(.2, .45, .8), sh1(vec2(item, 3.0))) * (.6 + .5 * sh1(vec2(item, 7.0))) : alb * .85; }
        } else if (h3 < .75) {   // clothes on rails
          if (hp.y > .3 && hp.y < .78) { float item = floor(x * 34.0), hi = sh1(vec2(item, bay));
            if (hi > .2) alb = mix(vec3(.15, .15, .18), mix(vec3(.75, .2, .25), vec3(.9, .85, .75), sh1(vec2(item, 2.0))), sh1(vec2(item, 5.0))); }
          if (abs(hp.y - .8) < .012) alb = vec3(.6);
        } else {   // a café: warm wood panelling and a counter
          alb = mix(vec3(.45, .3, .2), vec3(.7, .55, .4), step(.45, hp.y)); if (t == tz && hp.y < .32 && abs(hp.x - .5) < .35) alb = vec3(.25, .18, .13); lit = 1.15;
        }
      } else if (d.y < 0.0) alb = h3 < .75 ? vec3(.78, .76, .72) * (.9 + .1 * step(.5, fract(hp.x * 6.0 + hp.z * 6.0))) : vec3(.45, .32, .22);
      else { alb = vec3(.95); lit = 1.5 - length(hp.xz - vec2(.5)) * .8; if (abs(fract(hp.x * 3.0) - .5) < .12 && abs(fract(hp.z * 2.0) - .5) < .2) lit = 2.4; }
      lit *= 1.0 - hp.z * .25;
      float open = step(h4, .78);   // most shops stay lit; the rest show a dim night light
      glassK = 1.0;
      diffuseColor.rgb = alb * lit * mix(.42, .06, uRoomNight) * mix(.35, 1.0, open);
      shopEm = alb * lit * mix(.1, .8, uRoomNight) * mix(.06, 1.0, open) * (h3 > .75 ? vec3(1.15, .95, .75) : vec3(1.05, 1.0, .92));
    }
  }
}`)
    .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = mix(metalnessFactor, .22, glassK);')
    .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, .06, glassK);')
    .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance = shopEm;');
};
M.shop.customProgramCacheKey = () => 'shop1';
M.church = new THREE.MeshStandardMaterial({ vertexColors: true, map: M.shop.map, roughness: .9, metalness: 0, emissive: 0xffffff });
M.church.onBeforeCompile = sh => {
  sh.uniforms.uRoomNight = ROOM.night;
  sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWPos; varying vec3 vWN;')
    .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvWPos = (modelMatrix * vec4(transformed, 1.0)).xyz; vWN = normalize(mat3(modelMatrix) * objectNormal);');
  sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
varying vec3 vWPos; varying vec3 vWN; uniform float uRoomNight;
float ch1(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }`)
    .replace('#include <color_fragment>', `#include <color_fragment>
float glassK = 0.0; vec3 churchEm = vec3(0.0);
if (abs(vWN.y) < .5) {
  vec3 N = normalize(vec3(vWN.x, 0.0, vWN.z) + vec3(1e-5, 0.0, 0.0)); float along = dot(vWPos, vec3(N.z, 0.0, -N.x));
  // courses of stone; red walls get bricks
  bool brick = diffuseColor.r > diffuseColor.b * 1.9; vec2 q = brick ? vec2(along / 2.7, vWPos.y / .95) : vec2(along / 8.2, vWPos.y / 4.1); q.x += floor(q.y) * .5 + (brick ? 0.0 : ch1(vec2(floor(q.y), 3.0)) * .4);
  vec2 id = floor(q), f = fract(q), fw = fwidth(q); float seen = 1.0 - smoothstep(.25, .8, max(fw.x, fw.y)), h = ch1(id); vec2 jd = min(f, 1.0 - f) / max(fw, vec2(1e-4)); float joint = (1.0 - smoothstep(.5, 1.5, min(jd.x, jd.y)));
  diffuseColor.rgb *= mix(1.0, mix(.84, 1.12, h) * (1.0 - .3 * joint), seen) * mix(.88, 1.04, ch1(vec2(floor(along / 40.0), floor(vWPos.y / 40.0))) * .4 + .5);
  if (vMapUv.x > .02) {
    vec2 cu = vMapUv * 4.0, lc = fract(cu); float bay = floor(cu.x) + floor(cu.y) * 7.0, x = (lc.x - .5) / .19, t = clamp((lc.y - .6) / .24, 0.0, 1.0), w = lc.y < .6 ? 1.0 : 1.0 - pow(t, 1.7), ax = abs(x), px = fwidth(x) * 1.2;
    bool hole = lc.y > .17 && lc.y < .84 && ax < w; bool trim = !hole && lc.y > .15 && lc.y < .87 && ax < (lc.y < .6 ? 1.0 : 1.0 - pow(clamp((lc.y - .6) / .275, 0.0, 1.0), 1.7)) + .2;
    if (trim) diffuseColor.rgb *= 1.13;
    if (hole) {
      // two lancets and a small round light above them, all in stone tracery
      float mull = smoothstep(.1 + px, .1, ax), lan = lc.y < .56 ? 0.0 : smoothstep(.03, .0, abs(ax - .5 - (lc.y - .56) * 3.2) - .06), rim = smoothstep(w - .1 - px, w - .1, ax); float stone = max(max(lc.y < .62 ? mull : 0.0, lan * step(lc.y, .69)), rim);
      vec2 g2 = vec2(x * 4.0, lc.y * 42.0), gi = floor(g2), gf = fract(g2); float gh = ch1(gi + bay * 17.0), near = 1.0 - smoothstep(.2, .7, max(fwidth(g2.x), fwidth(g2.y))), lead = (gf.x < .1 || gf.y < .1) ? near : 0.0;
      vec3 pane = gh < .3 ? vec3(.10, .20, .52) : gh < .5 ? vec3(.55, .09, .10) : gh < .66 ? vec3(.62, .42, .10) : gh < .78 ? vec3(.10, .36, .22) : vec3(.55, .55, .48); pane = mix(vec3(.22, .24, .3), pane, .75);
      glassK = 1.0 - stone; vec3 st = diffuseColor.rgb * .82; diffuseColor.rgb = mix(pane * .2, st, stone) * (1.0 - lead * .5 * (1.0 - stone)); churchEm = pane * (1.0 - lead * .8) * glassK * uRoomNight * vec3(1.5, 1.2, .95);
    }
  }
}`)
    .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, .18, glassK);')
    .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance = churchEm;');
};
M.church.customProgramCacheKey = () => 'church1';
// Streets: photo-like asphalt and concrete, no visible tiling, darker and glossy when wet, with puddles.
export const STREET = { wet: { value: 0 } };
function surfaceFx(mat, kind) {
  mat.onBeforeCompile = sh => {
    sh.uniforms.uWet = STREET.wet; if (kind === 2) { sh.uniforms.uGround = GROUNDMAP; sh.uniforms.uGroundOn = GROUNDON; }
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vSWPos;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvSWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
varying vec3 vSWPos; uniform float uWet;
${kind === 2 ? 'uniform sampler2D uGround; uniform float uGroundOn; float gGreen = 0.0;' : ''}
float shh(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 15731.743); }
float vnoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(shh(i), shh(i + vec2(1, 0)), f.x), mix(shh(i + vec2(0, 1)), shh(i + vec2(1, 1)), f.x), f.y); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
float satK = 0.0;
${kind === 2 ? `if (uGroundOn > 0.5) {
  // soften the picture's own pixels with a little wobble, so edges look grown and not drawn
  vec2 wob = vec2(vnoise(vSWPos.xz * 0.09), vnoise(vSWPos.zx * 0.09 + 31.0)) - 0.5; vec3 gc = texture2D(uGround, (vSWPos.xz + wob * 22.0) / vec2(${WX.toFixed(1)}, ${WY.toFixed(1)})).rgb;
  gGreen = smoothstep(0.02, 0.2, (gc.g - max(gc.r, gc.b)) / max(gc.g, 1e-3)); float grey = 1.0 - smoothstep(0.1, 0.3, (max(gc.r, max(gc.g, gc.b)) - min(gc.r, min(gc.g, gc.b))) / max(gc.g, 1e-3));
  float dist = length(vSWPos - cameraPosition), near = 1.0 - smoothstep(120.0, 420.0, dist);
  float blades = vnoise(vSWPos.xz * vec2(1.7, 1.1)) * 0.55 + vnoise(vSWPos.xz * 0.45) * 0.45, grit = vnoise(vSWPos.xz * 0.9);
  float detail = mix(mix(1.0, 0.78 + 0.44 * grit, near * 0.6), mix(1.0, 0.62 + 0.76 * blades, near), gGreen);
  vec2 pp = vSWPos.xz / 4.2, pf = fract(pp), fw = fwidth(pp), jd = min(pf, 1.0 - pf) / max(fw, vec2(1e-4)); float pk = (1.0 - smoothstep(0.1, 0.32, max(fw.x, fw.y))) * grey * (1.0 - gGreen);
  detail *= mix(1.0, mix(0.9, 1.08, shh(floor(pp))) * (1.0 - 0.32 * (1.0 - smoothstep(0.6, 1.6, min(jd.x, jd.y)))), pk * 0.8);
  diffuseColor.rgb = gc * detail * 1.25; satK = max(gGreen, 0.25); }` : ''}
${kind === 1 ? 'vec3 vc = vColor.rgb; float mxv = max(vc.r, max(vc.g, vc.b)); satK = smoothstep(0.12, 0.3, (mxv - min(vc.r, min(vc.g, vc.b))) / max(mxv, 1e-3)); diffuseColor.rgb = mix(diffuseColor.rgb, vc * (0.86 + 0.14 * vnoise(vSWPos.xz * 0.15)), satK);' : ''}
${kind === 1 ? `{ vec2 pp = vSWPos.xz / vec2(5.7, 2.85); pp.x += floor(pp.y) * 0.5; vec2 pc = floor(pp), pf = fract(pp), fw = fwidth(pp); vec3 vq = vColor.rgb; float sq = (max(vq.r, max(vq.g, vq.b)) - min(vq.r, min(vq.g, vq.b))) / max(max(vq.r, max(vq.g, vq.b)), 1e-3); float pk = (1.0 - smoothstep(0.1, 0.32, max(fw.x, fw.y))) * (1.0 - smoothstep(0.46, 0.6, sq));
  vec2 jd = min(pf, 1.0 - pf) / max(fw, vec2(1e-4)); float joint = 1.0 - smoothstep(0.6, 1.6, min(jd.x, jd.y)); diffuseColor.rgb *= mix(1.0, mix(0.88, 1.08, shh(pc)) * (1.0 - joint * 0.45), pk); }` : ''}
float macro = vnoise(vSWPos.xz * 0.0045) * 0.6 + vnoise(vSWPos.xz * 0.019) * 0.4;
diffuseColor.rgb *= mix(0.86, 1.1, macro);
float pud = smoothstep(0.6, 0.7, vnoise(vSWPos.xz * 0.011) * 0.7 + vnoise(vSWPos.xz * 0.05) * 0.3) * uWet * (1.0 - satK);
diffuseColor.rgb *= mix(1.0, ${kind === 0 ? '0.58' : '0.72'}, uWet * (1.0 - satK * 0.6)) * mix(1.0, 0.6, pud);`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
roughnessFactor = mix(roughnessFactor, ${kind === 0 ? '0.3' : '0.42'}, uWet * (1.0 - satK * 0.7)); roughnessFactor = mix(roughnessFactor, 0.035, pud);`)
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = normalize(mix(normal, normalize(vNormal), max(pud, satK * 0.8)));');
  };
  mat.customProgramCacheKey = () => 'street' + kind;
}
// Winter: snow lies on whatever faces up. Grass and roofs keep almost all of it, pavements keep patches,
// roads keep only slush. SNOW.value is how much lies about (0 in summer).
export const SNOW = { value: 0 }, SNOWCOL = { value: new THREE.Color(.74, .78, .84) };   // the snow's colour dims and turns blue at night
const SNOW_FN = `uniform float uSnow; uniform vec3 uSnowCol; varying vec3 vSnowW;
float snH(vec2 p) { return fract(sin(dot(p, vec2(27.17, 113.3))) * 43758.5453); }
float snN(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(snH(i), snH(i + vec2(1, 0)), f.x), mix(snH(i + vec2(0, 1)), snH(i + vec2(1, 1)), f.x), f.y); }`;
// how much snow a surface keeps: up is how much it faces the sky (0..1), n a noise value (0..1)
const SNOW_KIND = {
  ground: 'float gK = smoothstep(.02, .1, vColor.g - max(vColor.r, vColor.b)); snK = uSnow * smoothstep(.5, .8, up) * mix(smoothstep(.45, .8, n) * .5, smoothstep(.0, .3, n + .2), gK);',   // lawns fill up, paved ground keeps a thin soft dusting
  road: 'snK = uSnow * smoothstep(.7, .9, up) * smoothstep(.72, .86, n) * .16;',   // roads are gritted: wet and dark with only a little slush
  yard: 'snK = uSnow * smoothstep(.5, .8, up) * mix(smoothstep(.35, .8, n) * .7, smoothstep(.0, .3, n + .2), gGreen);',
  roof: 'snK = uSnow * smoothstep(.3, .65, up) * smoothstep(.0, .25, n + uSnow * .35);',
  flat: 'snK = uSnow * smoothstep(.6, .9, up) * smoothstep(.0, .2, n + uSnow * .4);',
  build: 'snK = uSnow * smoothstep(.88, .97, up) * .95;',
  plain: 'snK = uSnow * smoothstep(.55, .85, up) * smoothstep(.05, .3, n + uSnow * .3);',
  bark: 'snK = uSnow * smoothstep(.2, .7, up) * .95;'
};
export function snowFx(mat, kind) {
  const prev = mat.onBeforeCompile, prevKey = mat.customProgramCacheKey;
  mat.onBeforeCompile = (sh, r) => {
    if (prev) prev.call(mat, sh, r);
    sh.uniforms.uSnow = SNOW; sh.uniforms.uSnowCol = SNOWCOL;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vSnowW;')
      .replace('#include <project_vertex>', '#include <project_vertex>\n{ vec4 snP = vec4(transformed, 1.0);\n#ifdef USE_INSTANCING\n  snP = instanceMatrix * snP;\n#endif\n  vSnowW = (modelMatrix * snP).xyz; }');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n' + SNOW_FN)
      .replace('#include <normal_fragment_begin>', `#include <normal_fragment_begin>
if (uSnow > 0.001) { float up = inverseTransformDirection(normal, viewMatrix).y, n = snN(vSnowW.xz * .05) * .55 + snN(vSnowW.xz * .23) * .3 + snN(vSnowW.xz * 1.1) * .15, snK = 0.0;
  ${SNOW_KIND[kind]}
  diffuseColor.rgb = mix(diffuseColor.rgb, uSnowCol * (.93 + .07 * n), snK); roughnessFactor = mix(roughnessFactor, .72, snK); metalnessFactor = mix(metalnessFactor, 0.0, snK); }`);
  };
  mat.customProgramCacheKey = () => (prevKey ? prevKey.call(mat) : '') + '|snow-' + kind;
}

M.ground = new THREE.MeshStandardMaterial({ vertexColors: true, map: groundTex, roughness: .92, metalness: 0 });
M.road = new THREE.MeshStandardMaterial({ color: new THREE.Color(1.42, 1.24, 1.02), map: asphalt, roughnessMap: asphaltR, roughness: 1, metalness: 0 });
// open ground between streets and houses: its colour comes from the official aerial photos (assets/tex/ground.jpg, tools/city/official/ground.py),
// up close grass gets blades, paved ground its slabs and bare earth some grit. The vertex colour is only used until the picture is there.
const GROUNDMAP = { value: null }, GROUNDON = { value: 0 };
M.yard = new THREE.MeshStandardMaterial({ vertexColors: true, map: groundTex, roughness: .95, metalness: 0 });
surfaceFx(M.yard, 2); snowFx(M.yard, 'yard');
new THREE.TextureLoader().load('assets/tex/ground.jpg', t => { t.colorSpace = THREE.SRGBColorSpace; t.flipY = false; t.anisotropy = 4; t.onUpdate = () => { t.source.data = null; }; GROUNDMAP.value = t; GROUNDON.value = 1; });
M.plain = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .7, metalness: 0 });
M.sign = new THREE.MeshBasicMaterial({ vertexColors: true });
M.lampHead = new THREE.MeshBasicMaterial({ color: 0x333333 });
M.dash = new THREE.MeshStandardMaterial({ color: 0xf2cf5b, roughness: .8 });
M.stripe = new THREE.MeshStandardMaterial({ color: 0xe8e8e8, roughness: .8 });
surfaceFx(M.road, 0); surfaceFx(M.ground, 1);
snowFx(M.road, 'road'); snowFx(M.ground, 'ground'); snowFx(M.stripe, 'road'); snowFx(M.dash, 'road'); snowFx(M.roof, 'roof'); snowFx(M.flat, 'flat'); snowFx(M.plain, 'plain');
for (const m of [M.bldA, M.bldB, M.bldC, M.bldD, M.bldE, M.church]) snowFx(m, 'build');
{ const TL = new THREE.TextureLoader(), rep = 1;
  const tex = (f, srgb, r, done) => TL.load('assets/tex/' + f, t => { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(r, r); t.anisotropy = 8; if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.onUpdate = () => { t.source.data = null; }; done(t); });
  tex('asphalt_c.webp', true, rep, t => { M.road.map = t; M.road.needsUpdate = true; });
  tex('asphalt_r.webp', false, rep, t => { M.road.roughnessMap = t; M.road.needsUpdate = true; });
  tex('asphalt_n.webp', false, rep, t => { M.road.normalMap = t; M.road.normalScale.set(.8, .8); M.road.needsUpdate = true; });
  tex('concrete_c.webp', true, 1, t => { M.ground.map = t; M.ground.needsUpdate = true; });
  tex('concrete_n.webp', false, 1, t => { M.ground.normalMap = t; M.ground.normalScale.set(.6, .6); M.ground.needsUpdate = true; }); }


/* ---------- geometry builder ---------- */
const GB = () => ({ p: [], n: [], c: [], u: [] });
function face(g, v, n, c, uv, ao) {
  for (const i of [0, 1, 2, 0, 2, 3]) { g.p.push(v[i][0], v[i][1], v[i][2]); g.n.push(n[0], n[1], n[2]); const k = ao && (i === 0 || i === 1) ? ao : 1; g.c.push(c[0] * k, c[1] * k, c[2] * k); if (uv) g.u.push(uv[i][0], uv[i][1]); else g.u.push(v[i][0] / 55, v[i][2] / 55); }
}
function box(g, x0, x1, y0, y1, z0, z1, cs, ct, win, ao) {
  const dy = y1 - y0, U = l => win ? [[0, 0], [l / UW, 0], [l / UW, dy / UH], [0, dy / UH]] : null, rf = win ? [[.005, .005], [.005, .005], [.005, .005], [.005, .005]] : null;
  face(g, [[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]], [1, 0, 0], cs, U(z1 - z0), ao);
  face(g, [[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]], [-1, 0, 0], cs, U(z1 - z0), ao);
  face(g, [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], [0, 0, 1], cs, U(x1 - x0), ao);
  face(g, [[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]], [0, 0, -1], cs, U(x1 - x0), ao);
  face(g, [[x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]], [0, 1, 0], ct || cs, rf);
}
function prism(g, cx, cz, r, y0, y1, n, cs, ct) {
  for (let i = 0; i < n; i++) { const a0 = i / n * TAU, a1 = (i + 1) / n * TAU, am = (a0 + a1) / 2, x0 = cx + Math.cos(a0) * r, z0 = cz + Math.sin(a0) * r, x1 = cx + Math.cos(a1) * r, z1 = cz + Math.sin(a1) * r;
    face(g, [[x1, y0, z1], [x0, y0, z0], [x0, y1, z0], [x1, y1, z1]], [Math.cos(am), 0, Math.sin(am)], cs, null); face(g, [[cx, y1, cz], [x1, y1, z1], [x0, y1, z0], [cx, y1, cz]], [0, 1, 0], ct, null); }
}
const flat = (g, x0, x1, z0, z1, y, c) => face(g, [[x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0]], [0, 1, 0], col3(c), null);
function toGeo(g) { const b = new THREE.BufferGeometry(); b.setAttribute('position', new THREE.Float32BufferAttribute(g.p, 3)); b.setAttribute('normal', new THREE.Float32BufferAttribute(g.n, 3)); b.setAttribute('color', new THREE.Float32BufferAttribute(g.c, 3)); b.setAttribute('uv', new THREE.Float32BufferAttribute(g.u, 2)); b.computeBoundingSphere(); return b; }
// things that hang over the pavement (awnings, shop boards) melt away when the camera is right behind them, instead of filling the picture
function nearFade(m, from, to) {
  const prev = m.onBeforeCompile, key = prev ? prev.toString() : ''; m.customProgramCacheKey = () => key + 'near' + from + '-' + to;
  m.onBeforeCompile = (sh, r) => { if (prev) prev.call(m, sh, r); sh.fragmentShader = sh.fragmentShader.replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
  { float nz = smoothstep(${from.toFixed(1)}, ${to.toFixed(1)}, 1.0 / gl_FragCoord.w); if (nz < .999 && fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) >= nz) discard; }`); }; return m;
}
export function instanced(geom, mat, n, shadow) { const m = new THREE.InstancedMesh(geom, mat, n); m.frustumCulled = false; if (shadow) { m.castShadow = true; m.receiveShadow = true; } scene.add(m); return m; }
// colour a geometry (non-indexed) for merging with vertex colours
export function tint(geo, rgb) { const g = geo.index ? geo.toNonIndexed() : geo; const n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) { a[i * 3] = rgb[0]; a[i * 3 + 1] = rgb[1]; a[i * 3 + 2] = rgb[2]; } g.setAttribute('color', new THREE.BufferAttribute(a, 3)); if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2)); return g; }
export { mergeGeometries };

/* ---------- lights, sky ---------- */
export const sun = new THREE.DirectionalLight(0xffffff, 3); sun.castShadow = true; scene.add(sun); scene.add(sun.target);
const hemi = new THREE.HemisphereLight(0xbcd6ff, 0x6b5a45, .5); scene.add(hemi);
scene.fog = new THREE.Fog(0xcfe2ee, 400, 2600);
const sky = new Sky(); sky.scale.setScalar(5200); scene.add(sky);
// the raw sky is so bright that the whole horizon burned out to white and washed over the houses in front of it; dimmed, it keeps its blue.
// The light the city gets from the sky stays the same (environmentIntensity makes up for it).
export const SKYDIM = { value: 1 }; sky.material.uniforms.uDim = SKYDIM; const OVER = { value: 0 }, OVERC = { value: new THREE.Color() }, KNEE = { value: 0 }; Object.assign(sky.material.uniforms, { uOver: OVER, uOverC: OVERC, uKnee: KNEE });   // how overcast it is, and the colour of the cloud cover; how much the glare round a low sun is held back, so that it stays orange
sky.material.fragmentShader = sky.material.fragmentShader.replace('void main() {', 'uniform float uDim, uOver, uKnee; uniform vec3 uOverC;\n\t\tvoid main() {').replace('gl_FragColor = vec4( retColor, 1.0 );', 'retColor *= uDim; float lm = max( retColor.r, max( retColor.g, retColor.b ) ); if ( lm > .62 ) retColor *= mix( 1.0, ( .62 + .24 * log2( 1.0 + lm - .62 ) ) / lm, uKnee ); if ( uKnee > 0.0 ) { float cs = max( dot( direction, vSunDirection ), 0.0 ), lo = smoothstep( .0, .1, vSunDirection.y ); retColor += uKnee * ( mix( vec3( 7.0, 2.7, .7 ), vec3( 8.0, 6.4, 3.8 ), lo ) * smoothstep( .99988, .99993, cs ) + vec3( 1.5, .7, .2 ) * pow( cs, 2600.0 ) + vec3( .4, .18, .05 ) * pow( cs, 160.0 ) + smoothstep( .07, -.02, vSunDirection.y ) * vec3( .7, .27, .11 ) * exp( -11.0 * abs( direction.y ) ) * pow( .5 + .5 * dot( normalize( direction.xz + 1e-4 ), normalize( vSunDirection.xz ) ), 4.0 ) ); }\n\t\tgl_FragColor = vec4( mix( retColor, uOverC * ( .82 + .3 * direction.y ), uOver ), 1.0 );');
const SU = sky.material.uniforms; SU.turbidity.value = 5; SU.rayleigh.value = 1.5; SU.mieCoefficient.value = .005; SU.mieDirectionalG.value = .82;
const nightGeo = new THREE.SphereGeometry(4900, 24, 12); { const pos = nightGeo.attributes.position, c = new Float32Array(pos.count * 3); for (let i = 0; i < pos.count; i++) { const y = pos.getY(i) / 4900, f = clamp(y * 1.8, 0, 1); _col.set('#2a2550').lerp(new THREE.Color('#070b1e'), f); c[i * 3] = _col.r; c[i * 3 + 1] = _col.g; c[i * 3 + 2] = _col.b; } nightGeo.setAttribute('color', new THREE.BufferAttribute(c, 3)); }
const nightDome = new THREE.Mesh(nightGeo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, transparent: true, opacity: 0, fog: false, depthWrite: false })); nightDome.renderOrder = -5; scene.add(nightDome);
const envScene = new THREE.Scene(); const sky2 = new Sky(); sky2.material = sky.material; sky2.scale.setScalar(900); envScene.add(sky2);
const nightDome2 = new THREE.Mesh(new THREE.SphereGeometry(800, 16, 8), nightDome.material); envScene.add(nightDome2);
const envGlow = new THREE.Mesh(new THREE.CylinderGeometry(700, 700, 60, 24, 1, true), new THREE.MeshBasicMaterial({ color: 0xff9a50, side: THREE.BackSide, transparent: true, opacity: 0, fog: false })); envGlow.position.y = -10; envScene.add(envGlow);
const stars = (() => { const n = 700, p = new Float32Array(n * 3); for (let i = 0; i < n; i++) { const a = Math.random() * TAU, e = Math.random() * 1.3 + .1; p[i * 3] = Math.cos(a) * Math.cos(e) * 4600; p[i * 3 + 1] = Math.sin(e) * 4600; p[i * 3 + 2] = Math.sin(a) * Math.cos(e) * 4600; } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); const s = new THREE.Points(g, pointMat({ size: 2.2, sizeAttenuation: false, color: 0xffffff, transparent: true, opacity: 0, fog: false, depthWrite: false })); s.frustumCulled = false; s.renderOrder = -4; scene.add(s); return s; })();
const moon = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0xdfe8ff, fog: false, transparent: true, depthWrite: false, opacity: 0 })); moon.scale.set(260, 260, 1); scene.add(moon);
const clouds = new THREE.Mesh(new THREE.PlaneGeometry(16000, 16000).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ map: cloudTex, transparent: true, depthWrite: false, fog: false, opacity: .5, side: THREE.DoubleSide })); clouds.position.y = 1600; clouds.renderOrder = -3; scene.add(clouds);
// the cloud layer thins out well before the camera's far limit (7200), so its rim never shows as a line in the sky
clouds.material.onBeforeCompile = s => { s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vCloudUv;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvCloudUv = uv;');
  s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vCloudUv;').replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.a *= smoothstep(.42, .2, length(vCloudUv - .5));'); };
clouds.material.customProgramCacheKey = () => 'clouds-fade';
let pmrem = null, envRT = null, envHour = -99, envRain = -1, envT = 0;
// real city panoramas (three.js sample skies) for reflections in car paint and glass
export const REFL = new Set(); let envDay = null, envSunset = null;
function loadReflections() { const TL = new THREE.TextureLoader();
  for (const [f, set] of [['env_day.webp', t => envDay = t], ['env_sunset.webp', t => envSunset = t]])
    TL.load('assets/tex/' + f, t => { t.mapping = THREE.EquirectangularReflectionMapping; t.colorSpace = THREE.SRGBColorSpace; set(pmrem.fromEquirectangular(t).texture); t.dispose(); }); }

/* ---------- renderer ---------- */
// colour grade and lens: chromatic fringe, speed blur, sun shafts, split toning, a filmic curve, vignette and grain
const GradeShader = { uniforms: { tDiffuse: { value: null }, uVig: { value: .9 }, uSat: { value: 1.18 }, uFlash: { value: 0 }, uLetter: { value: 0 }, uWarm: { value: 0 }, uNight: { value: 0 },
    uTime: { value: 0 }, uGrain: { value: 0 }, uMotion: { value: 0 }, uCA: { value: 0 }, uSunAmt: { value: 0 }, uSun: { value: new THREE.Vector2(.5, .5) } },
  vertexShader: 'varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}',
  fragmentShader: `uniform sampler2D tDiffuse;uniform float uVig,uSat,uFlash,uLetter,uWarm,uNight,uTime,uGrain,uMotion,uCA,uSunAmt;uniform vec2 uSun;varying vec2 vUv;
  float h12(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
  void main(){vec2 uv=vUv,d=uv-.5;vec3 col;
  if(uCA>0.){vec2 o=d*uCA;col=vec3(texture2D(tDiffuse,uv+o).r,texture2D(tDiffuse,uv).g,texture2D(tDiffuse,uv-o).b);}else col=texture2D(tDiffuse,uv).rgb;
  if(uMotion>.01){vec3 acc=col;for(int i=1;i<7;i++){acc+=texture2D(tDiffuse,uv-d*uMotion*.07*float(i)/6.).rgb;}col=mix(col,acc/7.,smoothstep(.06,.42,length(d)));}
  if(uSunAmt>.001){vec2 st=(uSun-uv)/24.;vec2 p=uv;float dec=1.;vec3 s=vec3(0.);for(int i=0;i<24;i++){p+=st;vec3 t=texture2D(tDiffuse,clamp(p,0.,1.)).rgb;s+=max(t-.7,0.)*dec;dec*=.94;}vec3 g=s*uSunAmt*vec3(1.,.8,.55)*.24;col+=g/(1.+g*2.6);}
  float l=dot(col,vec3(.299,.587,.114));col=mix(vec3(l),col,uSat);
  col+=vec3(1.,.55,.25)*.05*smoothstep(.5,1.,l)+vec3(0.,.3,.42)*(.045+.035*uNight)*(1.-smoothstep(0.,.45,l));
  col*=mix(vec3(1.),vec3(1.1,.97,.84),uWarm);col=(col-.5)*(1.07+.06*uWarm)+.5;col=clamp(col,0.,1.);col=mix(col,col*col*(3.-2.*col),.2);
  col*=1.-uVig*dot(d,d)*1.25;col+=(h12(uv*vec2(1733.,977.)+fract(uTime*7.13)*91.)-.5)*uGrain;col=mix(col,vec3(1.),uFlash);
  if(abs(vUv.y-.5)>.5-uLetter)col=vec3(0.);gl_FragColor=vec4(col,c_one());}`.replace('c_one()', '1.') };
export function initGfx(canvas) {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false });
  renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap; renderer.shadowMap.autoUpdate = false; renderer.info.autoReset = false;
  composer = new EffectComposer(renderer);
  renderPass = new RenderPass(scene, camera); composer.addPass(renderPass);
  bloomPass = new UnrealBloomPass(new THREE.Vector2(256, 256), .55, .5, 1.35); composer.addPass(bloomPass);
  outPass = new OutputPass(); composer.addPass(outPass);
  gradePass = new ShaderPass(GradeShader); composer.addPass(gradePass);
  pmrem = new THREE.PMREMGenerator(renderer); loadReflections(); REFL.add(M.bldA); REFL.add(M.bldB); REFL.add(M.bldC); REFL.add(M.bldD); REFL.add(M.bldE); REFL.add(M.shop); REFL.add(M.church);
  const sc = sun.shadow.camera; sc.near = 20; sc.far = 1800; setShadowSpan(190);
  sun.shadow.bias = -.0004; sun.shadow.normalBias = .9;
  buildStatic(); landmarks(); spires();
}
// the sun's shadow map covers a square round the player; a smaller square means fewer things to draw into it and sharper shadows
let shSpan = 190; const AHEAD = 70, SHP = new THREE.Vector3(), _shx = new THREE.Vector3(), _shy = new THREE.Vector3(), _shc = new THREE.Vector3();
// is something here (x, height, y; r: its size) so close that its shadow falls into the area with shadows?
export const shadowNear = (x, h, y, r) => { const a = x - SHP.x, b = h - SHP.y, c = y - SHP.z, s = shSpan + r; return Math.abs(a * _shx.x + b * _shx.y + c * _shx.z) < s && Math.abs(a * _shy.x + b * _shy.y + c * _shy.z) < s; };
// many things in one go: those come first, and only they (m.near of them) are drawn for the shadows
export function nearShadows(m) { let all = 0; m.near = 0; m.onBeforeShadow = () => { all = m.count; m.count = Math.min(all, m.near); }; m.onAfterShadow = () => { m.count = all; }; return m; }
function setShadowSpan(r) { const sc = sun.shadow.camera; shSpan = r; if (sc.right === r) return; sc.left = -r; sc.right = r; sc.top = r; sc.bottom = -r; sc.updateProjectionMatrix(); }
// keep: the game does this by itself in the middle of play, so the canvas keeps its size
export function applyQuality(level, keep) {
  GQ.level = level; GQ.dyn = 1; setShadowSpan(level === 'low' ? 150 : 190); const dpr = window.devicePixelRatio || 1;
  GQ.pr = level === 'low' ? Math.min(dpr, 1) : level === 'medium' ? Math.min(dpr, 1.5) : Math.min(dpr, 2); if (!keep) GQ.out = GQ.pr;
  const ms = level === 'low' ? 1024 : PHONE ? 1536 : 2048; if (sun.shadow.mapSize.x !== ms) { sun.shadow.mapSize.set(ms, ms); if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; } }
  renderer.shadowMap.enabled = true;
  if (level === 'high' && !gtaoPass) { gtaoPass = new GTAOPass(scene, camera, 256, 256); gtaoPass.blendIntensity = .9; gtaoPass.updateGtaoMaterial({ radius: 6, distanceExponent: 1.5, thickness: 4, scale: 1 }); composer.insertPass(gtaoPass, 1);
    // see-through layers that never write depth (sky, clouds, skyline, glows, decals) stay out of the shading pass too,
    // or the cloud layer's far edge shows as a band in the sky
    const ov = gtaoPass.overrideVisibility.bind(gtaoPass); gtaoPass.overrideVisibility = () => { ov(); scene.traverse(o => { const m = o.material; if (o.visible && (o === sky || (m && !Array.isArray(m) && m.transparent && !m.depthWrite))) o.visible = false; }); }; }
  if (gtaoPass) gtaoPass.enabled = level === 'high';
  if (level === 'high' && !smaaPass) { smaaPass = new SMAAPass(256, 256); composer.addPass(smaaPass); }
  if (smaaPass) smaaPass.enabled = level === 'high';
  bloomPass.strength = level === 'low' ? .35 : .5;
  resizeGfx();
}
// The canvas itself (GQ.out pixels per point) only changes with the window or the graphics setting: a canvas that changes its size is
// black for a moment. When the picture has to get coarser during play, only the layers behind it do, and the last step stretches them
let outW = 0, outH = 0;
export function resizeGfx() {
  if (!renderer) return; const w = innerWidth, h = innerHeight, pr = GQ.pr * (GQ.dyn || 1);
  if (outW !== w || outH !== h || renderer.getPixelRatio() !== GQ.out) { outW = w; outH = h; renderer.setPixelRatio(GQ.out); renderer.setSize(w, h, false); }
  composer.setPixelRatio(pr); composer.setSize(w, h); GQ.k = pr / GQ.out; for (const m of PTS) m.size = m.userData.size * GQ.k;
  camera.aspect = w / h; GQ.baseFov = w / h < .8 ? 74 : w / h < 1.25 ? 66 : 58; camera.updateProjectionMatrix();
}
export function setFlash(v) { gradePass.uniforms.uFlash.value = v; }
export function setLetterbox(v) { gradePass.uniforms.uLetter.value = v; }
// Dynamic resolution: the picture is drawn at a fraction of the device's pixels, stepped down when frames run long and back up when
// there is room. Never below one pixel per CSS pixel (or 80% of the device ratio on small screens).
export function setDynRes(eff) { const lo = GQ.pr >= 1 ? 1 : GQ.pr * .8; eff = Math.max(lo, Math.min(GQ.pr, eff)); const d = eff / GQ.pr; if (Math.abs(d - (GQ.dyn || 1)) < .01) return false; GQ.dyn = d; resizeGfx(); return true; }
// The shadows are drawn new for every picture. One that is two pictures old hangs behind a car that drives: the old shadow of the roof ran
// over the wheel and the boot as a black flicker, and the one under the car shook
export function renderFrame() {
  renderer.info.reset(); renderer.shadowMap.needsUpdate = true; sun.updateMatrixWorld(); sun.shadow.updateMatrices(sun);
  SHC.z = G.indoor || (INN.z && INN.z.indoor) ? 0 : 1; if (SHC.z) { _shc.copy(SHP).applyMatrix4(sun.shadow.matrix); SHC.x = _shc.x; SHC.y = _shc.y; }
  composer.render();
}
window.__rd = () => renderer; window.__scene = () => scene; window.__ri = () => ({ calls: renderer.info.render.calls, tris: renderer.info.render.triangles, geos: renderer.info.memory.geometries, tex: renderer.info.memory.textures });
renderer_autoReset();
function renderer_autoReset() {}

/* ---------- static world: Dortmund city centre ---------- */
let lampPools, waterMat, neonMats = [], signGlowMats = [], skyline, skyLit;
// the city is cut into tiles so that whatever is behind the camera or lost in the fog is skipped
const TILE = 2400, TILES = [];
const tkey = (x, y) => Math.floor(x / TILE) * 1000 + Math.floor(y / TILE);
function tileGeo(map, x, y) { const k = tkey(x, y); let g = map.get(k); if (!g) map.set(k, g = GB()); return g; }
function addMesh(geo, mat, shadow, recv) { if (!geo.p.length) return null; const b = freeCorners(toGeo(geo)), m = new THREE.Mesh(b, mat); m.castShadow = !!shadow; m.receiveShadow = recv !== false; scene.add(m); const s = b.boundingSphere; TILES.push({ m, x: s.center.x, z: s.center.z, r: s.radius }); return m; }
// one instanced mesh per tile, so culling works on trees, lamps and furniture too
function tiledInstances(geo, mat, items, place, shadow, lodGeo, maxD, cell) {
  const T2 = cell || (maxD ? 1200 : TILE), by = new Map(); for (const it of items) { const k = Math.floor(it[0] / T2) * 1000 + Math.floor(it[1] / T2); let a = by.get(k); if (!a) by.set(k, a = []); a.push(it); }
  const out = [];
  for (const list of by.values()) {
    const m = new THREE.InstancedMesh(geo, mat, list.length); list.forEach((it, i) => { place(it, i); m.setMatrixAt(i, dummy.matrix); if (it.col) m.setColorAt(i, it.col); });
    m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; m.castShadow = !!shadow; m.receiveShadow = true; m.computeBoundingSphere(); scene.add(m);
    const s = m.boundingSphere, t = { m, x: s.center.x, z: s.center.z, r: s.radius, max: maxD || 0 };
    if (lodGeo) { const lo = new THREE.InstancedMesh(lodGeo, mat, list.length); lo.instanceMatrix = m.instanceMatrix; if (m.instanceColor) lo.instanceColor = m.instanceColor; lo.castShadow = false; lo.receiveShadow = true; lo.boundingSphere = s; scene.add(lo); t.lo = lo; }
    TILES.push(t); out.push({ m, list, lo: t.lo });
  }
  return out;
}
const put = (x, y, z, ry, sx, sy, sz) => { dummy.position.set(x, y, z); dummy.rotation.set(0, ry, 0); dummy.scale.set(sx || 1, sy || sx || 1, sz || sx || 1); dummy.updateMatrix(); };
// triangulate a polygon given as flat rings [outer, holes...]; returns flat x,y triples
function polyTris(rings) {
  const V = r => { const a = []; for (let i = 0; i < r.length; i += 2) a.push(new THREE.Vector2(r[i], r[i + 1])); return a; };
  const outer = V(rings[0]), holes = rings.slice(1).filter(h => h.length >= 6).map(V); if (outer.length < 3) return [];
  let tris; try { tris = THREE.ShapeUtils.triangulateShape(outer, holes); } catch (e) { return []; }
  const all = outer.concat(...holes), out = []; for (const t of tris) for (const k of t) out.push(all[k].x, all[k].y); return out;
}
function vtx(g, x, y, z, nx, ny, nz, c, u, v) { g.p.push(x, y, z); g.n.push(nx, ny, nz); g.c.push(c[0], c[1], c[2]); g.u.push(u, v); }
// a flat polygon facing up (or down) at height h
function flatPoly(g, rings, h, c, uvS, down) {
  const t = polyTris(rings);
  for (let i = 0; i < t.length; i += 6) {
    let ax = t[i], az = t[i + 1], bx = t[i + 2], bz = t[i + 3], cx = t[i + 4], cz = t[i + 5];
    const s = (bz - az) * (cx - ax) - (bx - ax) * (cz - az); if ((s < 0) !== !!down) { const tx = bx, tz = bz; bx = cx; bz = cz; cx = tx; cz = tz; }
    const ny = down ? -1 : 1;
    if (uvS) { vtx(g, ax, h, az, 0, ny, 0, c, ax / uvS, az / uvS); vtx(g, bx, h, bz, 0, ny, 0, c, bx / uvS, bz / uvS); vtx(g, cx, h, cz, 0, ny, 0, c, cx / uvS, cz / uvS); }
    else { vtx(g, ax, h, az, 0, ny, 0, c, .005, .005); vtx(g, bx, h, bz, 0, ny, 0, c, .005, .005); vtx(g, cx, h, cz, 0, ny, 0, c, .005, .005); }
  }
}
// an upright quad along a wall from A to B facing (nx, nz); y0/y1 per end; uv per end
function wallQ(g, ax, az, bx, bz, y0a, y1a, y0b, y1b, nx, nz, c, ua, ub, va0, va1, vb0, vb1, ao) {
  const k = ao || 1, cb = ao ? [c[0] * k, c[1] * k, c[2] * k] : c, swap = (bx - ax) * nz - (bz - az) * nx < 0;
  if (swap) { let t = ax; ax = bx; bx = t; t = az; az = bz; bz = t; t = y0a; y0a = y0b; y0b = t; t = y1a; y1a = y1b; y1b = t; t = ua; ua = ub; ub = t; t = va0; va0 = vb0; vb0 = t; t = va1; va1 = vb1; vb1 = t; }
  vtx(g, ax, y0a, az, nx, 0, nz, cb, ua, va0); vtx(g, bx, y0b, bz, nx, 0, nz, cb, ub, vb0); vtx(g, bx, y1b, bz, nx, 0, nz, c, ub, vb1);
  vtx(g, ax, y0a, az, nx, 0, nz, cb, ua, va0); vtx(g, bx, y1b, bz, nx, 0, nz, c, ub, vb1); vtx(g, ax, y1a, az, nx, 0, nz, c, ua, va1);
}
// a flat quad facing up, whatever order the corners come in
function quadUp(g, q, h, c, uvS) { const s = (q[1][1] - q[0][1]) * (q[2][0] - q[0][0]) - (q[1][0] - q[0][0]) * (q[2][1] - q[0][1]), o = s < 0 ? [0, 2, 1, 0, 3, 2] : [0, 1, 2, 0, 2, 3]; for (const k of o) vtx(g, q[k][0], h, q[k][1], 0, 1, 0, c, uvS ? q[k][0] / uvS : .005, uvS ? q[k][1] / uvS : .005); }
// a box turned to angle a (radians, in the ground plane)
function rbox(g, cx, cz, w, d, y0, y1, a, cs, ct) { const ca = Math.cos(a), sa = Math.sin(a), P = [[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]].map(([u, v]) => [cx + ca * u - sa * v, cz + sa * u + ca * v]);
  for (let i = 0; i < 4; i++) { const A = P[i], B = P[(i + 1) % 4], ex = B[0] - A[0], ez = B[1] - A[1], l = Math.hypot(ex, ez) || 1, mx = (A[0] + B[0]) / 2 - cx, mz = (A[1] + B[1]) / 2 - cz; let nx = ez / l, nz = -ex / l; if (nx * mx + nz * mz < 0) { nx = -nx; nz = -nz; } wallQ(g, A[0], A[1], B[0], B[1], y0, y1, y0, y1, nx, nz, cs, .005, .005, .005, .005, .005, .005, .8); }
  quadUp(g, P, y1, ct || cs, 0); }
const ringArea = r => { let a = 0; const n = r.length / 2; for (let i = 0; i < n; i++) { const j = (i + 1) % n; a += r[i * 2] * r[j * 2 + 1] - r[j * 2] * r[i * 2 + 1]; } return a / 2; };
// walls all round a ring; sideOut = 1 faces away from the ring's inside, -1 faces in
// whole windows on every wall: as many bays as fit, spread evenly, instead of one endless strip that gets cut off at the corners.
// Returns the start and end of the wall on the facade picture, or null for a wall too short for a window.
function bays(l, uvW, i) { const n = Math.round(l / (uvW / 4)); if (!n && l < 2.4 * K) return null; const u0 = (i * 3 % 4) / 4; return [u0, u0 + Math.max(1, n) / 4]; }
function ringWalls(g, r, y0, y1f, c, sideOut, uvW, uvH, ao, gy, fit, ef) {   // y1f(i, e): the top of wall i at its start (e 0) and end (e 1); ef: '1' hidden, '2' no windows
  const n = r.length / 2, sg = ringArea(r) >= 0 ? 1 : -1; let u = 0;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n, ax = r[i * 2], az = r[i * 2 + 1], bx = r[j * 2], bz = r[j * 2 + 1], dx = bx - ax, dz = bz - az, l = Math.hypot(dx, dz); if (l < .05 || (ef && ef[i] === '1')) continue;
    const nx = dz / l * sg * sideOut, nz = -dx / l * sg * sideOut, ya = y1f(i, 0), yb = y1f(i, 1);
    const B = !uvW || (ef && ef[i] === '2') ? null : fit ? bays(l, uvW, i) : [u / uvW, (u + l) / uvW];
    if (B) wallQ(g, ax, az, bx, bz, y0, ya, y0, yb, nx, nz, c, B[0], B[1], (y0 - gy) / uvH, (ya - gy) / uvH, (y0 - gy) / uvH, (yb - gy) / uvH, ao);
    else wallQ(g, ax, az, bx, bz, y0, ya, y0, yb, nx, nz, c, .005, .005, .005, .005, .005, .005, ao);
    u += l;
  }
}
// shop fronts: which walls get one. Walls of 4 m or more, open to the street in front, along a pedestrian street,
// or along a pavement near named shops (and now and then elsewhere)
const SHOP_H = 3.35 * HK, AWG = new Set(); for (const a of awnings) AWG.add(Math.floor(a.x / 300) * 4096 + Math.floor(a.y / 300));
const nearAwning = (x, y) => { const i = Math.floor(x / 300), j = Math.floor(y / 300); for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) if (AWG.has((i + di) * 4096 + j + dj)) return true; return false; };
function shopEdge(b, ax, az, bx, bz, nx, nz, l, i) {
  if (l < 4 * K) return false;
  const mx = (ax + bx) / 2, mz = (az + bz) / 2, px = mx + nx * 3 * K, pz = mz + nz * 3 * K;
  if (buildingAt(px, pz)) return false;
  if (nearestWalk(px, pz, 8 * K, e => e.kind === 1)) return true;
  if (!nearestWalk(px, pz, 3.5 * K, e => e.kind === 0)) return false;
  const h = Math.sin(b.id * 7.77 + i * 3.1) * 43758.5453; return nearAwning(mx, mz) || h - Math.floor(h) < .25;
}
// a building's outer walls, with shop fronts on the ground floor where they qualify (gS gets those)
function shopWalls(gW, gS, b, r, y0, y1f, c, uw, gy, uh) {
  const n = r.length / 2, sg = ringArea(r) >= 0 ? 1 : -1, ys = gy + SHOP_H;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n, ax = r[i * 2], az = r[i * 2 + 1], bx = r[j * 2], bz = r[j * 2 + 1], dx = bx - ax, dz = bz - az, l = Math.hypot(dx, dz); if (l < .05 || b.ef[i] === '1') continue;
    const nx = dz / l * sg, nz = -dx / l * sg, ya = y1f(i, 0), yb = y1f(i, 1), B = (b.ef[i] === '2' ? null : bays(l, uw, i)) || [.005, .005], H = B[1] > .01 ? uh : 1e6;
    if (ya > ys + HK && yb > ys + HK && b.ef[i] !== '2' && shopEdge(b, ax, az, bx, bz, nx, nz, l, i)) {
      const nb = Math.max(1, Math.round(l / (5.5 * K))), seed = (b.id * 31 + i * 7) % 997 * 13, v0 = (y0 - gy) / SHOP_H;
      wallQ(gS, ax, az, bx, bz, y0, ys, y0, ys, nx, nz, c, seed, seed + nb, v0, 1, v0, 1, .62);
      wallQ(gW, ax, az, bx, bz, ys, ya, ys, yb, nx, nz, c, B[0], B[1], (ys - gy) / H, (ya - gy) / H, (ys - gy) / H, (yb - gy) / H, .9);
    } else wallQ(gW, ax, az, bx, bz, y0, ya, y0, yb, nx, nz, c, B[0], B[1], (y0 - gy) / H, (ya - gy) / H, (y0 - gy) / H, (yb - gy) / H, .62);
  }
}
// a church: one tall window in every bay (two rows on a tower), as high as the wall allows; low porches and narrow buttresses stay bare
const isChurch = b => b.kind === KIND.church && (b.top > 13 * HK || /kirche|sankt|^st\.|kapelle|dom$/i.test(b.name)) && !/gemeinde(zentrum|haus)|forum|kloster|reinoldinum/i.test(b.name);
function churchWalls(g, r, base, y1f, c, side, gy, ef) {
  const n = r.length / 2, sg = ringArea(r) >= 0 ? 1 : -1;
  for (let i = 0; i < n; i++) { const j = (i + 1) % n, ax = r[i * 2], az = r[i * 2 + 1], bx = r[j * 2], bz = r[j * 2 + 1], dx = bx - ax, dz = bz - az, l = Math.hypot(dx, dz); if (l < .05 || (ef && ef[i] === '1')) continue;
    const nx = dz / l * sg * side, nz = -dx / l * sg * side, ya = y1f(i, 0), yb = y1f(i, 1), ym = Math.min(ya, yb), H = ym - gy, nb = l < 3.4 * K || H < 4.2 * HK || (ef && ef[i] === '2') ? 0 : Math.max(1, Math.round(l / (5.2 * K))), rows = Math.max(1, Math.round(H / (19 * HK))), V = y => (y - gy) / H * rows / 4, F = .005;
    if (!nb) { wallQ(g, ax, az, bx, bz, base, ya, base, yb, nx, nz, c, F, F, F, F, F, F, .7); continue; }
    wallQ(g, ax, az, bx, bz, base, ym, base, ym, nx, nz, c, 1, 1 + nb / 4, V(base), V(ym) - .001, V(base), V(ym) - .001, .7); if (Math.max(ya, yb) - ym > .5) wallQ(g, ax, az, bx, bz, ym, ya, ym, yb, nx, nz, c, F, F, F, F, F, F); }
}
// a building with a known look (js/looks.js): bands of colour, and gable ends without windows but with a glazed stairwell
function lookWalls(gW, gG, b, L, base, rh, uw, uh, gy) {
  const tall = b.eave > 13 * HK, r = b.ring, n = r.length / 2, sg = ringArea(r) >= 0 ? 1 : -1, st = uh / 4, c = h => rgbOf(parseInt(h.slice(1), 16)), len = i => Math.hypot(r[(i + 1) % n * 2] - r[i * 2], r[(i + 1) % n * 2 + 1] - r[i * 2 + 1]) / K;
  for (let i = 0; i < n; i++) { const j = (i + 1) % n, ax = r[i * 2], az = r[i * 2 + 1], bx = r[j * 2], bz = r[j * 2 + 1], l = len(i) * K; if (l < .05) continue; const nx = (bz - az) / l * sg, nz = -(bx - ax) / l * sg;
    if (b.ef[i] === '1') continue; const m = l / K, gable = tall && L.ends && m < 9 && len((i + 1) % n) < 9 + 22 * (m > 4) && (len((i + 1) % n) < 9 || len((i + n - 1) % n) < 9), stair = gable && m < 3.2, B = gable ? null : bays(l, uw, i), y1 = rh(i, 0), y2 = rh(i, 1);
    if (stair) { wallQ(gG, ax, az, bx, bz, base, y1, base, y2, nx, nz, c('#cfd6dc'), .02, .24, (base - gy) / uh, (y1 - gy) / uh, (base - gy) / uh, (y2 - gy) / uh, .8); continue; }
    const wall = gable ? c(m > 6.5 ? L.end : L.wall) : c(L.ends && m < 3.2 && L.step ? L.step : L.wall), cuts = [base];
    if (L.base) cuts.push(gy + L.base[0] * st); if (tall && L.top && !(gable && m > 6.5)) cuts.push(Math.min(y1, y2) - L.top[0] * st); cuts.push(null);
    const cols = [...(L.base ? [c(L.base[1])] : []), wall, ...(tall && L.top && !(gable && m > 6.5) ? [c(L.top[1])] : [])];
    for (let k = 0; k < cols.length; k++) { const a0 = cuts[k], a1 = cuts[k + 1] ?? y1, b1 = cuts[k + 1] ?? y2, V = y => B ? (y - gy) / uh : .005; wallQ(gW, ax, az, bx, bz, a0, a1, a0, b1, nx, nz, cols[k], B ? B[0] : .005, B ? B[1] : .005, V(a0), V(a1), V(a0), V(b1), k ? 0 : .7); }
  }
}
const rgbOf = n => [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255].map(v => Math.pow(v, 2.2));
const inPlayish = (x, y, m) => x > PLAY.x0 - m && x < PLAY.x1 + m && y > PLAY.y0 - m && y < PLAY.y1 + m;

function buildStatic() {
  const KB = KERB, gMap = new Map(), C = h => col3(h);
  // far ground outside the mapped area
  { const g = GB(); flat(g, -30000, WX + 30000, -30000, WY + 30000, -.6, '#8b8a7c'); const m = new THREE.Mesh(toGeo(g), M.ground); m.receiveShadow = true; scene.add(m); }
  const waterG = GB();
  for (const a of CD.areas) if (a[0] === 'water') flatPoly(waterG, a.slice(1), KB + .3, [1, 1, 1], 300);
  const BAL = C('#6f675d');
  const embG = GB(), EW = C('#8a7d6c'), EWT = C('#9a8c79');
  for (const p of CD.emb) { flatPoly(embG, p, KB + EMB, BAL, 55); p.forEach((r, ri) => ringWalls(embG, r, 0, () => KB + EMB, EW, ri === 0 ? 1 : -1, 120, 140, .7, 0)); }
  for (const p of CD.deck) { flatPoly(embG, p, KB + EMB, C('#5d6166'), 0); flatPoly(embG, p, KB + EMB - 1.6 * HK, C('#3f4347'), 0, true); p.forEach((r, ri) => ringWalls(embG, r, KB + EMB - 1.6 * HK, () => KB + EMB + .6, C('#585c61'), ri === 0 ? 1 : -1, 0, 0)); }
  addMesh(embG, M.plain, true);
  // railway tracks are built per tile (buildFurniture)
  waterMat = new THREE.MeshPhysicalMaterial({ color: 0x2c5b66, roughness: .12, metalness: 0, clearcoat: 1, clearcoatRoughness: .08 });
  { const wn = new THREE.TextureLoader().load('assets/waternormals.jpg', t => { t.wrapS = t.wrapT = THREE.RepeatWrapping; }); wn.wrapS = wn.wrapT = THREE.RepeatWrapping; waterMat.normalMap = wn; waterMat.normalScale = new THREE.Vector2(.35, .35); }
  // the sun on the water glitters, it does not blind
  waterMat.onBeforeCompile = sh => { sh.fragmentShader = sh.fragmentShader.replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\nreflectedLight.directSpecular = min(reflectedLight.directSpecular, vec3(.9));\n#ifdef USE_CLEARCOAT\nclearcoatSpecularDirect = min(clearcoatSpecularDirect, vec3(.9));\n#endif'); };
  addMesh(waterG, waterMat);

  // shop fronts: awnings and name boards from one texture atlas
  const names = [...new Set(awnings.map(a => a.name))], CW = 512, CH = 72, cols = 4, rows = Math.ceil(names.length / cols);
  const half = PHONE ? .5 : 1, atlas = canvasTex(CW * cols * half, CH * rows * half, x => { x.scale(half, half); x.fillStyle = '#16181c'; x.fillRect(0, 0, CW * cols, CH * rows);
    names.forEach((n, i) => { const X = (i % cols) * CW, Y = (i / cols | 0) * CH, hue = [...n].reduce((a, ch) => a + ch.charCodeAt(0), 0) % 6; x.fillStyle = ['#f4efe4', '#ffd23f', '#7fd3ff', '#ff8f8f', '#9cf2b8', '#ffb46b'][hue];
      x.font = `800 ${n.length > 14 ? 34 : 44}px Outfit, Arial, sans-serif`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(n, X + CW / 2, Y + CH / 2 + 2, CW - 20); }); });
  const sg = GB(), ag = GB(), signMat = nearFade(new THREE.MeshBasicMaterial({ map: atlas, vertexColors: true }), 34, 52); signGlowMats.push(signMat);
  for (const a of awnings) {
    const i = names.indexOf(a.name), u0 = (i % cols) / cols, u1 = u0 + 1 / cols, v1 = 1 - (i / cols | 0) / rows, v0 = v1 - 1 / rows, tx = a.ny, tz = -a.nx, w = a.w, h = .55 * HK * 1.2;
    const sw = Math.min(w, Math.max(3.2 * K, a.name.length * .55 * K)), y0 = a.awn ? KB + 3.45 * HK : KB + 2.66 * HK, bh = a.awn ? h * 1.6 : .66 * HK, ox = a.x + a.nx * .25, oz = a.y + a.ny * .25;   // boards without an awning sit on the shop's fascia
    const corners = [[ox - tx * sw / 2, y0, oz - tz * sw / 2], [ox + tx * sw / 2, y0, oz + tz * sw / 2], [ox + tx * sw / 2, y0 + bh, oz + tz * sw / 2], [ox - tx * sw / 2, y0 + bh, oz - tz * sw / 2]];
    const uvs = [[u0, v0], [u1, v0], [u1, v1], [u0, v1]], cw = [1, 1, 1], ord = [0, 1, 2, 0, 2, 3];
    for (const k of ord) vtx(sg, corners[k][0], corners[k][1], corners[k][2], a.nx, 0, a.ny, cw, uvs[k][0], uvs[k][1]);
    if (a.awn) { const c = col3(a.col), yA = KB + 2.75 * HK, d = 1.3 * K; // a sloping cloth awning
      const A = [a.x - tx * w / 2, yA + .55 * HK, a.y - tz * w / 2], B = [a.x + tx * w / 2, yA + .55 * HK, a.y + tz * w / 2], Cc = [a.x + tx * w / 2 + a.nx * d, yA, a.y + tz * w / 2 + a.ny * d], D = [a.x - tx * w / 2 + a.nx * d, yA, a.y - tz * w / 2 + a.ny * d];
      const nn = [a.nx * .6, .8, a.ny * .6], q = [A, B, Cc, D], o2 = [0, 1, 2, 0, 2, 3];
      for (const k of o2) vtx(ag, q[k][0], q[k][1], q[k][2], nn[0], nn[1], nn[2], c, .005, .005);
      for (const k of [1, 0, 3, 1, 3, 2]) vtx(ag, q[k][0], q[k][1] - .05, q[k][2], -nn[0], -nn[1], -nn[2], [c[0] * .6, c[1] * .6, c[2] * .6], .005, .005);
      // valance
      wallQ(ag, D[0], D[2], Cc[0], Cc[2], yA - .35 * HK, yA, yA - .35 * HK, yA, a.nx, a.ny, c, .005, .005, .005, .005, .005, .005); }
  }
  { const m = new THREE.Mesh(toGeo(sg), signMat); scene.add(m); const am = new THREE.Mesh(toGeo(ag), nearFade(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .85, side: THREE.DoubleSide }), 34, 52)); am.castShadow = true; am.receiveShadow = true; scene.add(am); }
  // wall signs and neon
  for (const s of signs) { const tex = canvasTex(512, 100, x => { x.fillStyle = s.bg; x.fillRect(0, 0, 512, 100); x.fillStyle = s.fg; x.font = '900 60px Outfit, Arial, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(s.t, 256, 54, 490); });
    const mat = new THREE.MeshBasicMaterial({ map: tex }); if (s.glow) signGlowMats.push(mat); const m = new THREE.Mesh(new THREE.PlaneGeometry(s.w, s.h), mat); m.position.set(s.x, s.y, s.z); m.rotation.y = Math.atan2(Math.cos(s.a), Math.sin(s.a)); scene.add(m);
    const nc = new THREE.Color(s.bg); STATIC_LIGHTS.push([s.x, s.y, s.z, nc.r * 1.2, nc.g * 1.2, nc.b * 1.2, s.w * .35]); }
  for (const s of neon) { const tex = canvasTex(512, 110, x => { x.clearRect(0, 0, 512, 110); x.font = 'italic 900 70px Outfit, Arial, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.shadowColor = s.col; x.shadowBlur = 18; x.strokeStyle = s.col; x.lineWidth = 6; x.strokeText(s.t, 256, 58, 490); x.fillStyle = '#ffe6f7'; x.fillText(s.t, 256, 58, 490); });
    const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false }); neonMats.push(mat); const m = new THREE.Mesh(new THREE.PlaneGeometry(s.w, s.h), mat); m.position.set(s.x, s.y, s.z); m.rotation.y = Math.atan2(Math.cos(s.a), Math.sin(s.a)); scene.add(m);
    const nc = new THREE.Color(s.col); STATIC_LIGHTS.push([s.x, s.y, s.z, nc.r * 1.6, nc.g * 1.6, nc.b * 1.6, s.w * .35]); }
  // stunt ramps
  { const g = GB();
    for (const r of ramps) {
      const ca = Math.cos(r.a), sa = Math.sin(r.a), gy = groundH(r.x, r.y), T_ = (lx, ly, lz) => [r.x + ca * lx - sa * lz, ly + gy, r.y + sa * lx + ca * lz], N_ = (nx, ny, nz) => [ca * nx - sa * nz, ny, sa * nx + ca * nz];
      const l = r.l / 2, w = r.w / 2, H = r.H, A = T_(-l, 0, -w), B = T_(-l, 0, w), Cq = T_(l, H, w), D = T_(l, H, -w), E = T_(l, 0, w), F = T_(l, 0, -w), nl = Math.hypot(H, r.l);
      face(g, [A, B, Cq, D], N_(-H / nl, r.l / nl, 0), col3('#e6e8ec'), null); face(g, [E, F, D, Cq], N_(1, 0, 0), col3('#ffcf3a'), null); face(g, [B, E, Cq, Cq], N_(0, 0, 1), col3('#ffcf3a'), null); face(g, [F, A, D, D], N_(0, 0, -1), col3('#ffcf3a'), null);
      for (let k = 0; k < 3; k++) { const f0 = .2 + k * .25, f1 = f0 + .1; face(g, [T_(-l + f0 * r.l, H * f0 + .05, -w + 3), T_(-l + f0 * r.l, H * f0 + .05, w - 3), T_(-l + f1 * r.l, H * f1 + .05, w - 3), T_(-l + f1 * r.l, H * f1 + .05, -w + 3)], N_(-H / nl, r.l / nl, 0), col3('#ff9f1c'), null); } }
    if (ramps.length) { const m = new THREE.Mesh(toGeo(g), M.ground); m.castShadow = true; m.receiveShadow = true; scene.add(m); } }
  // respray garage forecourt
  for (const z of SPRAYS) { const g = GB(); for (let i = 0; i < 6; i++) { const t0 = -z.w / 2 + i * z.w / 6, ca = Math.cos(z.a), sa = Math.sin(z.a), q = [[t0, -z.h / 2], [t0 + z.w / 6, -z.h / 2], [t0 + z.w / 6, z.h / 2], [t0, z.h / 2]].map(([u, v]) => [z.cx + ca * v - sa * u, z.cy + sa * v + ca * u]);
    flatPoly(g, [q.flat()], groundH(z.cx, z.cy) + .25, col3(i % 2 ? '#ffd23f' : '#ff5f87'), 0); } addMesh(g, M.plain); }

  // street furniture (benches, stalls, fountains, shelters, U-Bahn entrances, road markings, lamps, traffic lights,
  // trees, bins and pillars) is built tile by tile together with the ground and the buildings: see buildFurniture
  furnInit();
  // a hazy skyline all round the horizon: hills, the rest of Dortmund and its landmarks; its lights come on at night
  const ring = new THREE.CylinderGeometry(6000, 6000, 2400, 64, 1, true).translate(0, 200, 0);
  skyline = new THREE.Mesh(ring, new THREE.MeshBasicMaterial({ map: skyPaint(false), transparent: true, side: THREE.BackSide, fog: false, depthWrite: false }));
  skyline.renderOrder = -2; scene.add(skyline);
  skyLit = new THREE.Mesh(ring, new THREE.MeshBasicMaterial({ map: skyPaint(true), transparent: true, side: THREE.BackSide, fog: false, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 }));
  skyLit.renderOrder = -1; scene.add(skyLit);
}

/* ---------- street furniture streams in with the tiles ---------- */
// Lamps, trees, traffic lights, road markings, benches, shelters and the like are made when their tile is built and go
// away with it, so a bigger city costs nothing until you get near. Per-frame effects (lamp pools, light colours,
// trees in the wind) only look at the tiles around the camera.
let FG = null, FB = null, treeWinter = false, signCarts = null;
// parts of a textured piece that only have a colour: they all look at one white spot of the picture
const solidUV = g => { const u = g.attributes.uv; for (let i = 0; i < u.count; i++) u.setXY(i, .001, .999); return g; };
// what hangs on the advertising pillars: eight bills, four side by side, two rows. All of it is made up for this town
function posterTex() {
  const W = 1024, H = 704, F = (x, w, px) => { x.font = `${w} ${px}px Outfit, Arial, sans-serif`; }, T = (x, s, cx, y, c) => { x.fillStyle = c; x.textAlign = 'center'; x.fillText(s, cx, y, 226); };
  const t = canvasTex(W, H, x => { x.fillStyle = '#e4ddcb'; x.fillRect(0, 0, W, H); x.fillStyle = '#fff'; x.fillRect(0, 0, 6, 6);
    const bill = (i, j, bg, f) => { const X = i * 256 + 9, Y = j * 352 + 12, w = 238, h = 328; x.save(); x.fillStyle = 'rgba(60,50,40,.35)'; x.fillRect(X + 3, Y + 4, w, h); x.fillStyle = bg; x.fillRect(X, Y, w, h); x.beginPath(); x.rect(X, Y, w, h); x.clip(); f(X, Y, X + w / 2); x.restore(); };
    bill(0, 0, '#1b1033', (X, Y, C) => { for (let k = 0; k < 9; k++) { x.strokeStyle = `hsl(${300 + k * 8},90%,${70 - k * 5}%)`; x.lineWidth = 5; x.beginPath(); x.arc(C, Y + 150, 20 + k * 13, 0, TAU); x.stroke(); } F(x, 900, 40); T(x, 'CORAL', C, Y + 262, '#ff7ecb'); T(x, 'CLUB', C, Y + 298, '#fff'); F(x, 700, 17); T(x, 'Freitag ab 22 Uhr', C, Y + 320, '#ffd23f'); });
    bill(1, 0, '#0f5c6e', (X, Y, C) => { x.fillStyle = '#ffd98a'; x.beginPath(); x.arc(C, Y + 120, 62, 0, TAU); x.fill(); x.fillStyle = '#0b3d4a'; for (let k = 0; k < 6; k++) x.fillRect(X, Y + 150 + k * 16, 238, 7 + k); F(x, 900, 34); T(x, 'HAFENFEST', C, Y + 288, '#fff'); F(x, 700, 17); T(x, 'Am Stadthafen', C, Y + 314, '#ffd98a'); });
    bill(2, 0, '#f6efe0', (X, Y, C) => { x.fillStyle = '#d9322e'; x.fillRect(X, Y, 238, 92); F(x, 900, 46); T(x, 'KINO', C, Y + 64, '#fff'); x.fillStyle = '#22262b'; for (let k = 0; k < 7; k++) { x.fillRect(X + 8 + k * 33, Y + 104, 20, 14); x.fillRect(X + 8 + k * 33, Y + 218, 20, 14); } x.fillStyle = '#c9b98f'; x.fillRect(X, Y + 124, 238, 88); F(x, 900, 25); T(x, 'NACHTS AM WALL', C, Y + 176, '#22262b'); F(x, 700, 17); T(x, 'Jetzt im Kino', C, Y + 276, '#22262b'); });
    bill(3, 0, '#ffd400', (X, Y, C) => { x.fillStyle = '#15171a'; for (let k = 0; k < 6; k++) x.fillRect(X + k * 44, Y, 22, 190); x.fillStyle = '#ffd400'; x.beginPath(); x.arc(C, Y + 100, 58, 0, TAU); x.fill(); F(x, 900, 58); T(x, '1:0', C, Y + 121, '#15171a'); F(x, 900, 30); T(x, 'HEIMSPIEL', C, Y + 246, '#15171a'); F(x, 700, 17); T(x, 'Samstag 15:30', C, Y + 280, '#15171a'); });
    bill(0, 1, '#f3e8d6', (X, Y, C) => { x.fillStyle = '#a4552d'; x.beginPath(); x.ellipse(C, Y + 132, 78, 44, 0, 0, TAU); x.fill(); x.fillStyle = '#e8c07a'; for (let k = 0; k < 14; k++) x.fillRect(X + 60 + k * 9, Y + 70 + (k * 37) % 26, 5, 46); F(x, 900, 30); T(x, 'CURRYWURST', C, Y + 232, '#a42a1c'); F(x, 700, 17); T(x, 'an der Reinoldikirche', C, Y + 262, '#4a3324'); T(x, 'seit 1953', C, Y + 290, '#4a3324'); });
    bill(1, 1, '#17402c', (X, Y, C) => { x.strokeStyle = '#e9d9a8'; x.lineWidth = 3; x.strokeRect(X + 14, Y + 14, 210, 300); F(x, 900, 26); T(x, 'KONZERT', C, Y + 90, '#e9d9a8'); T(x, 'IM PARK', C, Y + 122, '#e9d9a8'); for (let k = 0; k < 5; k++) { x.fillStyle = '#e9d9a8'; x.fillRect(X + 40, Y + 150 + k * 13, 158, 2); } for (const [a, b] of [[62, 176], [104, 163], [146, 189]]) { x.beginPath(); x.ellipse(X + a, Y + b + 14, 9, 7, -.4, 0, TAU); x.fill(); x.fillRect(X + a + 6, Y + b - 22, 3, 36); } F(x, 700, 17); T(x, 'Eintritt frei', C, Y + 272, '#fff'); });
    bill(2, 1, '#e9f0f4', (X, Y, C) => { x.fillStyle = '#2b6cb0'; x.fillRect(X, Y + 214, 238, 114); x.fillStyle = '#f0c020'; x.fillRect(X + 26, Y + 120, 186, 62); x.fillStyle = '#23313d'; for (let k = 0; k < 5; k++) x.fillRect(X + 36 + k * 35, Y + 130, 26, 24); x.beginPath(); x.arc(X + 66, Y + 186, 11, 0, TAU); x.arc(X + 172, Y + 186, 11, 0, TAU); x.fill(); F(x, 900, 28); T(x, 'BAHN STATT', C, Y + 262, '#fff'); T(x, 'STAU', C, Y + 294, '#fff'); });
    bill(3, 1, '#7a1f3d', (X, Y, C) => { F(x, 900, 74); T(x, '♥', C, Y + 120, '#ff9fb8'); F(x, 900, 28); T(x, 'KEKSE', C, Y + 190, '#fff'); T(x, 'FÜR ALLE', C, Y + 222, '#fff'); F(x, 700, 17); T(x, 'Backen im Advent', C, Y + 266, '#ffd3de'); }); });
  t.wrapS = THREE.RepeatWrapping; return t;
}
// the name on a food cart, one line each
const CARTS4 = ['CURRYWURST', 'POMMES', 'EIS', 'KAFFEE'];
const cartTex = () => canvasTex(512, 512, x => CARTS4.forEach((s, i) => { x.fillStyle = ['#c22c22', '#e0a516', '#e87aa6', '#5a3b28'][i]; x.fillRect(0, i * 128, 512, 128); x.fillStyle = '#fff'; x.fillRect(8, i * 128 + 8, 496, 4); x.fillRect(8, i * 128 + 116, 496, 4); x.font = '900 72px Outfit, Arial, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(s, 256, i * 128 + 68, 470); }));
// a cart: a white box on two wheels with a steel top, what it sells on show, sauce bottles and a striped parasol.
// The long side looks at the customers (+x), whoever sells stands behind it
function cartParts(kind, cc) {
  const W = '#f3efe6', S = '#aeb5ba', D = '#2b2e32', b = (l, h, w, x, y, z, c) => tint(new THREE.BoxGeometry(l, h, w).translate(x, y + h / 2, z), col3(c)), c = (r0, r1, h, x, y, z, q, n) => tint(new THREE.CylinderGeometry(r1, r0, h, n || 10).translate(x, y + h / 2, z), col3(q)), o = [];
  o.push(b(10.4, 8.4, 21, 0, 2.7, 0, W), b(10.7, 1.4, 21.3, 0, 3.2, 0, cc), b(12.6, .6, 23, 0, 11.1, 0, S), b(.5, 1.6, 22.4, 6, 11.7, 0, S), b(1, .7, 5, -7.4, 9.4, -8.6, D), b(1, .7, 5, -7.4, 9.4, 8.6, D), b(.8, 2.8, .8, -2, 0, 9.6, D), b(.8, 2.8, .8, -2, 0, -9.6, D));
  for (const z of [-11, 11]) o.push(tint(new THREE.CylinderGeometry(2.6, 2.6, .9, 18).rotateX(Math.PI / 2).translate(1.6, 2.6, z), col3('#1d1f22')), tint(new THREE.CylinderGeometry(1.3, 1.3, 1, 12).rotateX(Math.PI / 2).translate(1.6, 2.6, z), col3(S)));
  o.push(c(.35, .35, 20, -3.4, 11.6, 0, '#d7dade', 8)); const top = 31, R = 15.5, N = 12;   // the parasol, every other panel white
  for (let k = 0; k < N; k++) { const a0 = k / N * TAU, a1 = (k + 1) / N * TAU, P = (a, r, y) => [Math.cos(a) * r - 3.4, y, Math.sin(a) * r], g = new THREE.BufferGeometry(), v = [P(0, 0, top + 4.6), P(a1, R, top), P(a0, R, top), P(a0, R, top), P(a1, R, top), P(a1, R, top - 1.7), P(a0, R, top), P(a1, R, top - 1.7), P(a0, R, top - 1.7), P(0, 0, top + 4.4), P(a0, R, top - .1), P(a1, R, top - .1)]; g.setAttribute('position', new THREE.Float32BufferAttribute(v.flat(), 3)); g.computeVertexNormals(); o.push(tint(g, col3(k % 2 ? '#f7f4ec' : cc))); }
  if (kind === 'EIS') { o.push(b(8, 3, 15, .6, 11.7, 0, '#dfe8ec')); ['#f7e6b8', '#f2a7bd', '#7a4a2e', '#bfe0b0', '#f6f1e6', '#d9532f'].forEach((q, i) => o.push(c(1.75, 1.75, .5, -1.4 + (i / 3 | 0) * 4, 14.6, -4.6 + (i % 3) * 4.6, q, 14))); for (let k = 0; k < 4; k++) o.push(tint(new THREE.ConeGeometry(.62, 2.6, 8).rotateX(Math.PI).translate(-3.6, 13.2, 8.6 + k * .2), col3('#d9a45b'))); }
  else if (kind === 'KAFFEE') { o.push(b(5.4, 6.2, 8, -1.4, 11.7, -4, '#33383d'), b(5.6, 1, 8.2, -1.4, 17.9, -4, S), b(1.2, 1, 5, 1.8, 14.6, -4, S), b(3, .4, 7, 2.6, 11.7, -4, D)); for (let k = 0; k < 5; k++) o.push(c(.55, .75, 1.7, 1.6 + (k % 2) * 1.8, 11.7, 3 + k * 1.3, '#f4efe4'), c(.77, .77, .25, 1.6 + (k % 2) * 1.8, 13.4, 3 + k * 1.3, '#5a3b28')); }
  else { o.push(b(6.6, 1.5, 11, -.6, 11.7, -3, '#54595e'), b(6, .15, 10.4, -.6, 13.2, -3, D)); if (kind === 'POMMES') for (let k = 0; k < 46; k++) { const f = Math.sin(k * 12.9) * 43758.5, r = f - Math.floor(f), f2 = Math.sin(k * 7.7) * 9631.7, r2 = f2 - Math.floor(f2); o.push(tint(new THREE.BoxGeometry(.32, .32, 1.9).rotateY(r * 3).rotateX(r2 - .5).translate(-3 + r * 5, 13.5 + r2 * .8, -7.4 + r2 * 9), col3(k % 3 ? '#f0c04a' : '#e3a935'))); }
    else for (let k = 0; k < 7; k++) o.push(tint(new THREE.CapsuleGeometry(.48, 3.6, 3, 8).rotateZ(Math.PI / 2).translate(-.6, 13.7, -7.3 + k * 1.45), col3(k % 2 ? '#8e4526' : '#a4552d'))); for (const [z, q] of [[5.4, '#c8281e'], [6.9, '#e8b41c'], [8.4, '#f3efe6']]) o.push(c(.6, .6, 2.1, 2.6, 11.7, z, q), c(.1, .45, .7, 2.6, 13.8, z, q, 8)); for (let k = 0; k < 3; k++) o.push(b(2.6, .7, 2, 3.2, 11.7 + k * .35, 1.6, '#f6f2e8')); }
  return o;
}
const FT = new Map(), CIRC_DONE = new Set();
// swap every tree crown on the map between leaves and bare winter branches
export function setTreeSeason(w) {
  if (w === treeWinter) return; treeWinter = w; if (!FG) return;
  for (const ft of FT.values()) for (const t of ft.trees) for (const m of [t.m, t.lo]) if (m) { m.geometry = w ? (m === t.lo ? FG.bareLo : FG.bare) : (m === t.lo ? FG.crownLo : FG.crown); m.material = w ? FG.bareMats : FG.leafMats; }
}
function furnInit() {
  if (FG) return; const C2 = h => col3(h), sh = g => { g.userData.shared = true; return g; };
  const cyl = (r0, r1, h, seg, y, c) => tint(new THREE.CylinderGeometry(r0, r1, h, seg).translate(0, y + h / 2, 0), C2(c)), bx = (w, h, d, x, y, z, c) => tint(new THREE.BoxGeometry(w, h, d).translate(x, y + h / 2, z), C2(c));
  const LH = 7.5 * HK;
  const entSignTex = new THREE.TextureLoader().load('assets/u-bahn-sign.png');
  entSignTex.colorSpace = THREE.SRGBColorSpace; entSignTex.anisotropy = 4;
  const sSignTex = canvasTex(128, 128, x => { x.fillStyle = '#fff'; x.fillRect(0, 0, 128, 128); x.fillStyle = '#16823b'; x.beginPath(); x.arc(64, 64, 58, 0, TAU); x.fill(); x.fillStyle = '#fff'; x.font = '900 100px Arial,sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('S', 64, 69); });
  const hSignTex = canvasTex(128, 128, x => { x.fillStyle = '#be3b24'; x.fillRect(4, 4, 120, 120); x.fillStyle = '#fff'; x.font = '900 100px Arial,sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('H', 64, 68); });
  FG = { LH,
    // Separate outward-facing planes keep the supplied U readable on both sides of the board.
    entSign: sh(mergeGeometries([new THREE.PlaneGeometry(6, 6).rotateY(Math.PI / 2).translate(15.32, 27, 8), new THREE.PlaneGeometry(6, 6).rotateY(-Math.PI / 2).translate(14.68, 27, 8)])),
    entSignMat: new THREE.MeshBasicMaterial({ map: entSignTex, toneMapped: false }),
    entSignSMat: new THREE.MeshBasicMaterial({ map: sSignTex, toneMapped: false }),
    entSignHMat: new THREE.MeshBasicMaterial({ map: hSignTex, toneMapped: false }),
    entLabel: sh(mergeGeometries([new THREE.PlaneGeometry(21, 4.5).translate(0, 6.4, 6.52), new THREE.PlaneGeometry(21, 4.5).rotateY(Math.PI).translate(0, 6.4, -6.52)])),
    // a stop at street level has no stairs to stand next to: two legs, a name board and the U, S or H above it
    stop: sh(mergeGeometries([bx(1.1, 13, 1.1, -10, 0, 0, '#5b636b'), bx(1.1, 13, 1.1, 10, 0, 0, '#5b636b'), bx(22.4, 5.6, .9, 0, 10.2, 0, '#2f353b'), bx(1.1, 3, 1, 0, 15.6, 0, '#5b636b'), bx(6.6, 6.6, .9, 0, 17.7, 0, '#2f353b')])),
    stopSign: sh(mergeGeometries([new THREE.PlaneGeometry(6, 6).translate(0, 21, .5), new THREE.PlaneGeometry(6, 6).rotateY(Math.PI).translate(0, 21, -.5)])),
    stopLabel: sh(mergeGeometries([new THREE.PlaneGeometry(21.6, 4.9).translate(0, 13, .5), new THREE.PlaneGeometry(21.6, 4.9).rotateY(Math.PI).translate(0, 13, -.5)])),
    shelter: sh(mergeGeometries([[.4, 22, .4, -18, 0, -3], [.4, 22, .4, 18, 0, -3], [.4, 22, .4, -18, 0, 4], [.4, 22, .4, 18, 0, 4]].map(([w, h, d, x, y, z]) => tint(new THREE.BoxGeometry(w, h, d).translate(x, y + h / 2, z), col3('#3c4248')))
      .concat([tint(new THREE.BoxGeometry(40, .8, 10).translate(0, 22.4, .5), col3('#2f353b')), tint(new THREE.BoxGeometry(36, 15, .3).translate(0, 6, -3.2), col3('#a8c4d4')), tint(new THREE.BoxGeometry(24, .8, 3).translate(0, 4.2, -1.6), col3('#6b4a33')),
        tint(new THREE.BoxGeometry(.4, 24, .4).translate(22, 12, 5), col3('#4b5560')), tint(new THREE.BoxGeometry(.4, 5.5, 5.5).translate(22, 23, 5), col3('#ffd23f')), tint(new THREE.BoxGeometry(.5, 3.2, 3.2).translate(22, 23, 5), col3('#1f7a3a'))]))),
    ent: sh(mergeGeometries([tint(new THREE.BoxGeometry(26, 9, 1).translate(0, 4.5, -6), col3('#7d858c')), tint(new THREE.BoxGeometry(26, 9, 1).translate(0, 4.5, 6), col3('#7d858c')), tint(new THREE.BoxGeometry(1, 9, 13).translate(13, 4.5, 0), col3('#7d858c')),
      tint(new THREE.BoxGeometry(24, .5, 11).translate(0, -1, 0), col3('#2a2c30')), tint(new THREE.CylinderGeometry(.35, .35, 28, 6).translate(15, 14, 8), col3('#5b636b')), tint(new THREE.BoxGeometry(.6, 6, 6).translate(15, 27, 8), col3('#1d4f9c'))])),
    plane: sh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2)),
    mast: sh(mergeGeometries([tint(new THREE.CylinderGeometry(.55, .9, LH, 5, 1, true).translate(0, LH / 2, 0), col3('#5b6066')), tint(new THREE.BoxGeometry(14, .8, 1).translate(7, LH, 0), col3('#5b6066'))])),
    head: sh(new THREE.BoxGeometry(6, 1.2, 3).translate(13, LH - .5, 0)),
    tlPole: sh(mergeGeometries([tint(new THREE.CylinderGeometry(.6, .8, 3.6 * HK, 6).translate(0, 1.8 * HK, 0), col3('#2f3338')), tint(new THREE.BoxGeometry(3.2, 10, 3).translate(-1.6, 3.6 * HK + 2, 0), col3('#1e2125'))])),
    tlHead: sh(new THREE.CircleGeometry(1.15, 8)), tlMat: new THREE.MeshBasicMaterial(),
    pedPole: sh(mergeGeometries([tint(new THREE.CylinderGeometry(.4, .5, 2.6 * HK, 6).translate(0, 1.3 * HK, 0), col3('#2f3338')), tint(new THREE.BoxGeometry(2.2, 6.4, 2.2).translate(0, 2.6 * HK + 3.2, 0), col3('#1e2125'))])),
    pedHead: sh(new THREE.BoxGeometry(1.5, 2.2, .3)), pedMat: new THREE.MeshBasicMaterial(),
    trunk: sh(new THREE.CylinderGeometry(1.4, 2.4, 40, 7, 1).translate(0, 20, 0)), bark: new THREE.MeshStandardMaterial({ map: barkTex, roughness: .95, color: 0x8a7a68 }), leaf: new THREE.MeshStandardMaterial({ map: leafTex3, roughness: .82, alphaTest: .5, vertexColors: true }),
    glow: pointMat({ size: 30, map: glowTex, color: 0xffcf8a, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }),
    furn: { bin: sh(mergeGeometries([cyl(2.2, 2, 7, 10, 0, '#5d6266'), cyl(2.35, 2.35, .8, 10, 7, '#ff7a1a')])), bollard: sh(cyl(.6, .7, 8, 8, 0, '#3a3f45')),
      meter: sh(mergeGeometries([bx(3.4, 14, 2.4, 0, 0, 0, '#c9ccd0'), bx(3.6, 1, 2.6, 0, 14, 0, '#2a5ea8')])), bike: sh(mergeGeometries([bx(.5, 7, 9, -4, 0, 0, '#9aa0a6'), bx(.5, 7, 9, 4, 0, 0, '#9aa0a6'), bx(8.5, .5, .5, 0, 7, -4.2, '#9aa0a6'), bx(8.5, .5, .5, 0, 7, 4.2, '#9aa0a6')])),
      pillar: sh(mergeGeometries([cyl(6, 6, 26, 24, 0, '#ffffff'), solidUV(cyl(6.25, 6.4, 2.2, 24, 0, '#4c5257')), solidUV(cyl(6.6, 6.6, 1.4, 24, 26, '#2f5d4a')), solidUV(cyl(3, 6.6, 3, 24, 27.4, '#2f5d4a')), solidUV(cyl(.5, 3, 1.2, 12, 30.4, '#2f5d4a'))])) },
    post: nearFade(new THREE.MeshStandardMaterial({ map: posterTex(), vertexColors: true, roughness: .8 }), 12, 33), cart: nearFade(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .6 }), 12, 33), cartSign: nearFade(new THREE.MeshStandardMaterial({ map: cartTex(), roughness: .6, emissive: 0xffffff, emissiveIntensity: .25 }), 12, 33) };
  FG.cartSign.emissiveMap = FG.cartSign.map; signCarts = FG.cartSign;
  // Trees. Every tree shares one skeleton: limbs leave the trunk near its top and fork twice. In summer, clumps of
  // leaves sit on the limbs, shaded as one soft crown (darker underneath and inside) with gaps you can see through;
  // in winter the limbs are bare, with cards of fine twigs at their ends.
  const skeleton = lo => {
    let sd = 4242; const rr = () => (sd = sd * 16807 % 2147483647) / 2147483647;
    const bark = [], mains = [], ends = [], up = new THREE.Vector3(0, 1, 0), q = new THREE.Quaternion(), side = new THREE.Vector3();
    const limb = (o, d, len, r0, r1, depth, main) => {
      const g = new THREE.CylinderGeometry(r1, r0, len, depth ? 4 : 6, 1, true).translate(0, len / 2, 0).applyQuaternion(q.setFromUnitVectors(up, d)).translate(o.x, o.y, o.z);
      bark.push({ g, depth }); const e = o.clone().addScaledVector(d, len);
      if (depth === 1 && main) main.push(e.clone());
      if (depth < (lo ? 1 : 2)) {
        side.set(rr() - .5, 0, rr() - .5); side.addScaledVector(d, -side.dot(d)); if (side.lengthSq() < 1e-4) side.set(1, 0, 0); side.normalize();
        for (const k of [-1, 1]) { const t = (.35 + rr() * .35) * k; limb(e, d.clone().multiplyScalar(Math.cos(t)).addScaledVector(side, Math.sin(t)).add(new THREE.Vector3(0, .25, 0)).normalize(), len * (.58 + rr() * .14), r1, r1 * .5, depth + 1, main); }
      } else ends.push({ e, r: rr() });
    };
    for (let i = 0; i < 5; i++) { const a = (i + rr() * .5) / 5 * TAU, t = .5 + rr() * .3, m = []; mains.push(m); limb(new THREE.Vector3(Math.cos(a) * .6, 26 + i * 2 + rr() * 2, Math.sin(a) * .6), new THREE.Vector3(Math.cos(a) * Math.sin(t), Math.cos(t), Math.sin(a) * Math.sin(t)), 16 + rr() * 5, 1.3, .6, 0, m); }
    const top = []; mains.push(top); limb(new THREE.Vector3(0, 37, 0), new THREE.Vector3(.08, 1, .05).normalize(), 15, 1.3, .55, 1, null); top.push(new THREE.Vector3(1.2, 52, .8));
    return { bark, mains, ends, rr };
  };
  const leafy = lo => {
    const sk = skeleton(lo), leaves = [], C = new THREE.Vector3(0, 50, 0);
    // one clump of leaves per main limb, round where its two forks end, one on top, and a core to fill the middle
    const clumps = sk.mains.map(m => { const c = m.reduce((a, v) => a.add(v), new THREE.Vector3()).multiplyScalar(1 / m.length); c.addScaledVector(c.clone().sub(C).setY(0).normalize(), 2.5); return [c, m.length > 1 ? 12.5 : 11]; });
    if (!lo) clumps.push([new THREE.Vector3(0, 46, 0), 13]);
    for (const [c, r] of clumps) {
      const s0 = new THREE.IcosahedronGeometry(r * (lo ? 1.12 : 1), lo ? 0 : 1); s0.deleteAttribute('normal'); s0.deleteAttribute('uv'); const g = mergeVertices(s0), p = g.attributes.position;
      for (let i = 0; i < p.count; i++) { const k = 1 + Math.sin(p.getX(i) * .9 + p.getY(i) * 1.3 + c.x) * .13 + Math.cos(p.getZ(i) * 1.1 + c.z) * .09; p.setXYZ(i, p.getX(i) * k + c.x, p.getY(i) * k * .82 + c.y, p.getZ(i) * k + c.z); }
      g.computeVertexNormals(); const n = g.attributes.normal, uv = new Float32Array(p.count * 2), col = new Float32Array(p.count * 3), v = new THREE.Vector3(), w = new THREE.Vector3();
      for (let i = 0; i < p.count; i++) {
        v.fromBufferAttribute(p, i); w.copy(v).sub(C); w.y *= 1.25; const dc = w.length(); w.normalize();
        const nn = new THREE.Vector3().fromBufferAttribute(n, i).lerp(w, .75).normalize(); n.setXYZ(i, nn.x, nn.y, nn.z);   // light the crown as one soft volume
        const ao = clamp(.42 + .58 * (v.y - 30) / 40, .42, 1) * clamp(.62 + dc / 40, .62, 1.06);                         // darker underneath and inside
        col[i * 3] = col[i * 3 + 1] = col[i * 3 + 2] = ao;
        uv[i * 2] = (v.x + v.z * .6) * .05; uv[i * 2 + 1] = v.y * .05;   // only the shadows use these; the leaves are mapped from three sides in the shader
      }
      g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.BufferAttribute(col, 3)); leaves.push(g);
    }
    const parts = [mergeGeometries(leaves)];
    // the main limbs show through the gaps (near version only)
    if (!lo) { const b = sk.bark.filter(x => x.depth === 0).map(x => { const g = x.g; g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 3).fill(1), 3)); return g; }); parts.push(mergeGeometries(b)); }
    return sh(mergeGeometries(parts, true));
  };
  const bare = lo => {
    const sk = skeleton(lo), rr = sk.rr;
    const twigs = sk.ends.map(({ e, r }) => new THREE.PlaneGeometry(lo ? 12 : 9, lo ? 12 : 9).translate(0, lo ? 4 : 3, 0).rotateY(r * Math.PI).translate(e.x, e.y, e.z));
    return sh(mergeGeometries([mergeGeometries(sk.bark.map(x => x.g)), mergeGeometries(twigs)], true));
  };
  FG.crown = leafy(false); FG.crownLo = leafy(true); FG.bare = bare(false); FG.bareLo = bare(true);
  // bark ignores the trees' leaf tints, so trunks and branches always match
  FG.bark.onBeforeCompile = s => { s.fragmentShader = s.fragmentShader.replace('#include <color_fragment>', ''); }; FG.bark.customProgramCacheKey = () => 'bark';
  snowFx(FG.bark, 'bark');
  FG.twig = new THREE.MeshStandardMaterial({ map: twigTex, alphaTest: .45, side: THREE.DoubleSide, roughness: 1, color: 0x9a8f84 });
  FG.twig.onBeforeCompile = s => { s.fragmentShader = s.fragmentShader.replace('#include <color_fragment>', ''); }; FG.twig.customProgramCacheKey = () => 'twig';
  FG.bareMats = [FG.bark, FG.twig]; FG.leafMats = [FG.leaf, FG.bark];
  // leaves are mapped from three sides, blended by which way the surface faces, so they never smear on a clump's flanks
  FG.leaf.onBeforeCompile = s => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vLeafP, vLeafN;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvLeafP = position; vLeafN = normal;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vLeafP, vLeafN;').replace('#include <map_fragment>', `{ vec3 bw = pow(abs(normalize(vLeafN)), vec3(4.0)); bw /= bw.x + bw.y + bw.z;
  diffuseColor *= texture2D(map, vLeafP.zy * .05) * bw.x + texture2D(map, vLeafP.xz * .05) * bw.y + texture2D(map, vLeafP.xy * .05) * bw.z; }`);
  };
  FG.leaf.customProgramCacheKey = () => 'leaf3';
  // light pools under the lamps nearest the camera (one set for the whole city)
  lampPools = new THREE.InstancedMesh(new THREE.PlaneGeometry(90, 90).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: poolTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0, color: 0xffc98a }), 260); lampPools.frustumCulled = false; lampPools.count = 0; scene.add(lampPools);
}
// the furniture sources sorted into tiles, once
function furnBuckets() {
  if (FB) return FB; FB = new Map();
  const bucket = k => { let b = FB.get(k); if (!b) FB.set(k, b = { lamps: [], trees: [], ents: [], uSigns: [], sSigns: [], hSigns: [], stationLabels: [], stops: [], shelters: [], seats: [], carts: [], founts: [], roads: [], walks: [], rails: [] }); return b; };
  const at = (x, y, kind, it) => bucket(tkey(x, y))[kind].push(it);
  // lines go into every tile their outline touches; each tile keeps only the pieces that fall inside it
  const span = (P, kind, it) => { let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; for (let i = 0; i < P.length; i += 2) { if (P[i] < x0) x0 = P[i]; if (P[i] > x1) x1 = P[i]; if (P[i + 1] < y0) y0 = P[i + 1]; if (P[i + 1] > y1) y1 = P[i + 1]; }
    for (let i = Math.floor((x0 - 60) / TILE); i <= Math.floor((x1 + 60) / TILE); i++) for (let j = Math.floor((y0 - 60) / TILE); j <= Math.floor((y1 + 60) / TILE); j++) if (i >= 0 && j >= 0) bucket(i * 1000 + j)[kind].push(it); };
  for (const [x, y] of LAMPS) if (inPlayish(x, y, 2600)) at(x, y, 'lamps', [x, y]);
  for (const t of TREES) if (inPlayish(t[0], t[1], 3200)) at(t[0], t[1], 'trees', t);
  for (const [x, y] of ENTS) if (inPlayish(x, y, 2500)) at(x, y, 'ents', [x, y]);
  const signAnchors = new Set(), labelAnchors = new Set(), anchors = ENTS, stationById = new Map(STATIONS.map(s => [s.id, s]));
  for (const e of ENTRANCES) {
    if (!['u', 's', 'h'].includes(e.type)) continue;
    if (e.link === 'station') { const st = stationById.get(e.stationId); if (st) at(e.x, e.y, 'stops', [e.x, e.y, st]); continue; }   // street level: its own sign, no stairs
    let x = e.x, y = e.y, bd = 120;
    for (const p of anchors) { const d = Math.hypot(p[0] - x, p[1] - y); if (d < bd) { bd = d; x = p[0]; y = p[1]; } }
    const key = `${e.type}:${Math.round(x)}:${Math.round(y)}`; if (signAnchors.has(key)) continue; signAnchors.add(key);
    at(x, y, e.type === 'u' ? 'uSigns' : e.type === 's' ? 'sSigns' : 'hSigns', [x, y]);
    const station = stationById.get(e.stationId), labelKey = `${station?.id}:${Math.round(x)}:${Math.round(y)}`;
    if (station?.name && !labelAnchors.has(labelKey)) { labelAnchors.add(labelKey); at(x, y, 'stationLabels', [x, y, station]); }
  }
  // entrances right at the edge of the map belong to no station, but they still show the U
  for (const p of ENTS) if (inPlayish(p[0], p[1], 2500) && !['u', 's', 'h'].some(t => signAnchors.has(`${t}:${Math.round(p[0])}:${Math.round(p[1])}`))) at(p[0], p[1], 'uSigns', [p[0], p[1]]);
  for (const s of SHELTERS) at(s[0], s[1], 'shelters', s);
  for (const b of benches) if (inPlayish(b.x, b.y, 3000)) at(b.x, b.y, 'seats', b);
  for (const c of carts) at(c.x, c.y, 'carts', c);
  for (const f of FOUNTS) at(f[0], f[1], 'founts', f);
  for (const e of RE) span(e.pts, 'roads', e);
  for (const e of WE) span(e.pts, 'walks', e);
  for (const P of CD.railLines) span(P, 'rails', P);
  return FB;
}
function buildFurniture(key) {
  const B = furnBuckets().get(key); if (!B) return;
  const ft = { heads: [], lights: [], tlList: [], tl: null, pedList: [], ped: null, trees: [] }, first = !CIRC_DONE.has(key); CIRC_DONE.add(key); FT.set(key, ft);
  const inside = (x, y) => tkey(x, y) === key, circle = (x, y, r) => { if (first) addCircle(x, y, r); };
  // benches, market stalls, fountains: one merged mesh per tile
  { const bg = [];
    for (const b of B.seats) { const parts = [[new THREE.BoxGeometry(15, 1, 5), 0, 4.5, 0, '#8a6a4a'], [new THREE.BoxGeometry(15, 4, .8), 0, 7, 2.2, '#8a6a4a'], [new THREE.BoxGeometry(1, 4.5, 4), -6.5, 2.2, 0, '#3a3a40'], [new THREE.BoxGeometry(1, 4.5, 4), 6.5, 2.2, 0, '#3a3a40']];
      for (const [geo, x, y, z, c] of parts) { const m = new THREE.Matrix4().makeRotationY(-b.a + Math.PI / 2).setPosition(b.x, groundH(b.x, b.y), b.y).multiply(new THREE.Matrix4().makeTranslation(x, y, z)); bg.push(tint(geo, col3(c)).applyMatrix4(m)); } }
    { const body = [], sign = []; for (const c of B.carts) { const cc = c.kind === 'EIS' ? '#ef8db4' : c.kind === 'KAFFEE' ? '#6b4a33' : c.kind === 'POMMES' ? '#e3ab22' : '#c5332a', m = new THREE.Matrix4().makeRotationY(-c.a).setPosition(c.x, groundH(c.x, c.y), c.y), row = CARTS4.indexOf(c.kind), v1 = 1 - row / 4, v0 = v1 - .25; for (const p of cartParts(c.kind, cc)) body.push(p.applyMatrix4(m));
        for (const s of [1]) { const p = new THREE.PlaneGeometry(18, 4.5).rotateY(s * Math.PI / 2).translate(s * 5.45, 7.9, 0), u = p.attributes.uv; for (let i = 0; i < 4; i++) u.setY(i, u.getY(i) ? v1 : v0); sign.push(p.applyMatrix4(m)); } }
      if (body.length) { const flat3 = q => { const n = q.index ? q.toNonIndexed() : q; for (const k of Object.keys(n.attributes)) if (!['position', 'normal', 'color'].includes(k)) n.deleteAttribute(k); return n; }, bm = new THREE.Mesh(mergeGeometries(body.map(flat3)), FG.cart), sm = new THREE.Mesh(mergeGeometries(sign), FG.cartSign); bm.castShadow = bm.receiveShadow = sm.receiveShadow = true; scene.add(bm, sm); } }
    for (const [x, y] of B.founts) { const g = groundH(x, y), m = new THREE.Matrix4().makeTranslation(x, g, y); bg.push(tint(new THREE.CylinderGeometry(13, 13.5, 3.4, 20).translate(0, 1.7, 0), col3('#b9b1a4')).applyMatrix4(m), tint(new THREE.CylinderGeometry(11.5, 11.5, .4, 20).translate(0, 3, 0), col3('#4fa6b8')).applyMatrix4(m), tint(new THREE.CylinderGeometry(1.6, 2.4, 9, 8).translate(0, 4.5, 0), col3('#cfc7ba')).applyMatrix4(m)); }
    if (bg.length) { const m = new THREE.Mesh(mergeGeometries(bg), M.plain); m.castShadow = true; m.receiveShadow = true; scene.add(m); for (const g of bg) g.dispose(); } }
  // bus and tram shelters, U-Bahn entrances
  if (B.shelters.length) tiledInstances(FG.shelter, M.plain, B.shelters, it => put(it[0], groundH(it[0], it[1]), it[1], Math.PI / 2 - it[2]), true, null, 2000);
  if (B.ents.length) { const list = []; for (const [x, y] of B.ents) { const w = nearestWalk(x, y, 12 * K); const a = w ? linePt(w.e, w.s, 0, [])[2] : 0; list.push([x, y, a]); circle(x, y, 14); }
    tiledInstances(FG.ent, M.plain, list, it => put(it[0], groundH(it[0], it[1]), it[1], -it[2]), true, null, 1800);
  }
  for (const [items, mat] of [[B.uSigns, FG.entSignMat], [B.sSigns, FG.entSignSMat], [B.hSigns, FG.entSignHMat]]) if (items.length) {
    const list = []; for (const [x, y] of items) { const w = nearestWalk(x, y, 12 * K), a = w ? linePt(w.e, w.s, 0, [])[2] : 0; list.push([x, y, a]); }
    tiledInstances(FG.entSign, mat, list, it => put(it[0], groundH(it[0], it[1]), it[1], -it[2]), false, null, 1800);
  }
  if (B.stops.length) {
    const list = B.stops.map(([x, y, st]) => { const w = nearestWalk(x, y, 12 * K); circle(x, y, 9); return [x, y, w ? linePt(w.e, w.s, 0, [])[2] : 0, st]; }), stand = it => put(it[0], groundH(it[0], it[1]), it[1], -it[2]);
    tiledInstances(FG.stop, M.plain, list, stand, true, null, 1800);
    for (const it of list) { tiledInstances(FG.stopSign, it[3].type === 's' ? FG.entSignSMat : it[3].type === 'h' ? FG.entSignHMat : FG.entSignMat, [it], stand, false, null, 1800); tiledInstances(FG.stopLabel, stationLabelMat(it[3]), [it], stand, false, null, 1800); }
  }
  if (B.stationLabels.length) {
    const groups = new Map();
    for (const [x, y, station] of B.stationLabels) { const w = nearestWalk(x, y, 12 * K), a = w ? linePt(w.e, w.s, 0, [])[2] : 0; let list = groups.get(station); if (!list) groups.set(station, list = []); list.push([x, y, a]); }
    for (const [station, list] of groups) tiledInstances(FG.entLabel, stationLabelMat(station), list, it => put(it[0], groundH(it[0], it[1]), it[1], -it[2]), false, null, 1800);
  }
  // road markings: dashed centre and lane lines, stop lines, zebra crossings and the crossings at lights
  { const dash = [], zeb = [], stopL = [];
    for (const e of B.roads) { if (!e.drive || e.cls > 3 || e.len < 12 * K) continue;
      const lines = []; if (e.lf > 0 && e.lb > 0) lines.push(-e.w / 2 + e.lb * e.lw); for (let k = 1; k < e.lf; k++) lines.push(-e.w / 2 + (e.lb + k) * e.lw); for (let k = 1; k < e.lb; k++) lines.push(-e.w / 2 + k * e.lw);
      const ea = RN[e.a].deg > 2 ? 9 * K : 2 * K, eb = RN[e.b].deg > 2 ? 9 * K : 2 * K, step = e.cls <= 1 ? 9 * K : 7.5 * K, L = (e.cls <= 1 ? 4 : 3) * K;
      for (const o of lines) for (let s = ea + L / 2; s < e.len - eb - L / 2; s += step) { const p = linePt(e, s, o, []); if (inside(p[0], p[1])) dash.push([p[0], p[1], p[2], L]); } }
    for (const e of B.roads) for (const dir of [1, -1]) for (const st of e.stops[dir]) { const n = lanesOn(e, dir); if (!n) continue; const o0 = laneOff(e, dir, 0), o1 = laneOff(e, dir, n - 1), oc = (o0 + o1) / 2, s = dir > 0 ? st.d : e.len - st.d, p = linePt(e, s, oc, []); if (inside(p[0], p[1])) stopL.push([p[0], p[1], p[2] + Math.PI / 2, n * e.lw * .95]); }
    for (const e of B.walks) { if (e.kind !== 2 || e.len < 3 * K || !inPlayish(e.pts[0], e.pts[1], 3000)) continue;
      const P = e.pts, n = P.length / 2, hd = Math.atan2(P[n * 2 - 1] - P[1], P[n * 2 - 2] - P[0]);
      if (e.ctrl < 0) { if (!e.zebra) continue; for (let s = .6 * K; s < e.len - .4 * K; s += 1.0 * K) { const p = linePt(e, s, 0, []); if (inside(p[0], p[1]) && streetLevel(p[0], p[1])) zeb.push([p[0], p[1], hd + Math.PI / 2, 3.2 * K, .5 * K]); } }
      else for (const side of [-1.6, 1.6]) for (let s = .4 * K; s < e.len - .2 * K; s += .9 * K) { const p = linePt(e, s, side * K, []); if (inside(p[0], p[1]) && streetLevel(p[0], p[1])) zeb.push([p[0], p[1], hd, .5 * K, .14 * K]); } }
    const mk = (list, h, mat, sx, sz) => { if (list.length) tiledInstances(FG.plane, mat, list, it => put(it[0], h, it[1], -it[2], it[3] || sx, 1, it[4] || sz), false); };
    mk(dash, ROADY + .06, M.stripe, 1, .14 * K); mk(stopL, ROADY + .06, M.stripe, 1, .45 * K); mk(zeb, ROADY + .07, M.stripe, 1, 1); }
  // street lamps: tall grey masts with the head over the kerb, warm light pools and glow at night
  if (B.lamps.length) { const lamps = [];
    for (const [x, y] of B.lamps) { const r = nearestRoad(x, y, 14 * K); let a = (x * 7 + y * 3) % TAU; if (r) { const q = linePt(r.e, r.s, 0, []); a = Math.atan2(q[1] - y, q[0] - x); } lamps.push([x, y, a]); circle(x, y, 1.4); }
    tiledInstances(FG.mast, M.plain, lamps, it => put(it[0], groundH(it[0], it[1]), it[1], -it[2]), true, null, 2400);
    tiledInstances(FG.head, M.lampHead, lamps, it => put(it[0], groundH(it[0], it[1]), it[1], -it[2]), false, null, 2400);
    const gp = new Float32Array(lamps.length * 3);
    lamps.forEach((q, i) => { const gy = groundH(q[0], q[1]), hx = q[0] + Math.cos(q[2]) * 13, hz = q[1] + Math.sin(q[2]) * 13; gp[i * 3] = hx; gp[i * 3 + 1] = gy + FG.LH - 1.4; gp[i * 3 + 2] = hz; ft.heads.push([hx, gy, hz]); ft.lights.push([hx, gy + FG.LH - 1.4, hz, 1.0, .72, .42, 9]); });
    const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.BufferAttribute(gp, 3)); lg.computeBoundingSphere(); scene.add(new THREE.Points(lg, FG.glow)); }
  // traffic lights on the right kerb at every stop line
  { for (const e of B.roads) for (const dir of [1, -1]) for (const st of e.stops[dir]) {
      const s = dir > 0 ? st.d : e.len - st.d, k0 = linePt(e, s, (dir > 0 ? 1 : -1) * (e.w / 2 + .9 * K), []), free = offStreet(k0[0], k0[1], 2.5), p = free || k0, hd = k0[2] + (dir < 0 ? Math.PI : 0);   // (never in the middle of the next road)
      if (!inside(p[0], p[1]) || ft.tlList.some(t => Math.hypot(t.x - p[0], t.y - p[1]) < 3 * K && Math.abs(angDiff(t.hd, hd)) < .6)) continue;
      ft.tlList.push({ x: p[0], y: p[1], hd, c: st.c, g: st.g }); if (free) circle(p[0], p[1], 1.4); }
    if (ft.tlList.length) { tiledInstances(FG.tlPole, M.plain, ft.tlList.map(t => [t.x, t.y, t.hd]), it => put(it[0], groundH(it[0], it[1]), it[1], -it[2]), true, null, 1800);
      const h = ft.tl = new THREE.InstancedMesh(FG.tlHead, FG.tlMat, ft.tlList.length * 3);
      ft.tlList.forEach((t, k) => { const gy = groundH(t.x, t.y), fx = Math.cos(t.hd), fy = Math.sin(t.hd); for (let l = 0; l < 3; l++) { put(t.x - fx * 3.3 - fx * 1.6, gy + 3.6 * HK + 5.2 - l * 3.1, t.y - fy * 3.3 - fy * 1.6, Math.atan2(-fx, -fy)); h.setMatrixAt(k * 3 + l, dummy.matrix); h.setColorAt(k * 3 + l, _col.setRGB(.05, .05, .05)); } });
      h.computeBoundingSphere(); scene.add(h); } }
  // little red and green men at signal crossings
  { for (const e of B.walks) { if (e.kind !== 2 || e.ctrl < 0 || !inPlayish(e.pts[0], e.pts[1], 2600)) continue; const P = e.pts, n = P.length / 2;
      for (const [x, y, ox, oy] of [[P[0], P[1], P[2], P[3]], [P[n * 2 - 2], P[n * 2 - 1], P[n * 2 - 4], P[n * 2 - 3]]]) { if (!inside(x, y) || streetLevel(x, y)) continue; ft.pedList.push({ x, y, a: Math.atan2(oy - y, ox - x), e }); } }
    if (ft.pedList.length) { tiledInstances(FG.pedPole, M.plain, ft.pedList.map(t => [t.x, t.y, t.a]), it => put(it[0], groundH(it[0], it[1]), it[1], -it[2]), false, null, 1500);
      const h = ft.ped = new THREE.InstancedMesh(FG.pedHead, FG.pedMat, ft.pedList.length * 2);
      ft.pedList.forEach((t, k) => { const gy = groundH(t.x, t.y), fx = Math.cos(t.a), fy = Math.sin(t.a); for (let l = 0; l < 2; l++) { put(t.x + fx * 1.2, gy + 2.6 * HK + 4.7 - l * 2.9, t.y + fy * 1.2, -t.a + Math.PI / 2); h.setMatrixAt(k * 2 + l, dummy.matrix); h.setColorAt(k * 2 + l, _col.setRGB(.05, .05, .05)); } });
      h.computeBoundingSphere(); scene.add(h); } }
  // trees: street trees and park trees, each one a little different (the same every time)
  if (B.trees.length) { const items = B.trees.map(([x, y]) => { const hh = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453, f = hh - Math.floor(hh), f2 = (hh * 7.13) - Math.floor(hh * 7.13), s = .75 + f * .55; return Object.assign([x, y], { s, sy: s * (.9 + f2 * .32), r: f * TAU, col: new THREE.Color().setHSL(.21 + f * .11, .4 + f2 * .18, .34 + f * .12) }); });
    tiledInstances(FG.trunk, FG.bark, items, it => put(it[0], groundH(it[0], it[1]), it[1], it.r, it.s, it.sy, it.s), true, null, 0, 800);   // smaller groups, so only trees near the camera get the detailed crown
    for (const t of tiledInstances(treeWinter ? FG.bare : FG.crown, treeWinter ? FG.bareMats : FG.leafMats, items, it => put(it[0], groundH(it[0], it[1]), it[1], it.r, it.s, it.sy, it.s), true, treeWinter ? FG.bareLo : FG.crownLo, 0, 800)) ft.trees.push(t); }
  // bins, bollards, bike stands, parking machines and advertising pillars along the pavements
  { const P0 = {}; for (const k in FG.furn) P0[k] = [];
    for (const e of B.walks) { if (e.kind !== 0 || e.len < 10 * K || !inPlayish(e.pts[0], e.pts[1], 1600)) continue;
      let seed = (e.i * 2654435761 % 2147483646) + 1; const rnd1 = () => (seed = (seed * 16807) % 2147483647) / 2147483647;   // the same pieces every time, whichever tile asks
      for (let s = 4 * K + rnd1() * 10 * K; s < e.len - 4 * K; s += (9 + rnd1() * 18) * K) {
        const k = rnd1(), c = linePt(e, s, 0, []); if (!inside(c[0], c[1])) continue;
        const r = nearestRoad(c[0], c[1], 9 * K); if (!r) continue; const q = linePt(r.e, r.s, 0, []), side = ((q[0] - c[0]) * -Math.sin(c[2]) + (q[1] - c[1]) * Math.cos(c[2])) >= 0 ? 1 : -1;
        const p = linePt(e, s, side * (e.w / 2 - .45 * K), []), out = Math.atan2(q[1] - p[1], q[0] - p[0]); let t;
        if (k < .32) t = 'bin'; else if (k < .5) t = 'bollard'; else if (k < .64) t = 'meter'; else if (k < .74) t = 'bike'; else if (k < .79) t = 'pillar'; else continue;
        if (buildingAt(p[0], p[1]) || streetLevel(p[0], p[1])) continue;
        P0[t].push([p[0], p[1], out]); circle(p[0], p[1], t === 'pillar' ? 6.5 : t === 'bike' ? 4.5 : 2.4);
        if (t === 'bollard') for (const o of [4, 8]) P0.bollard.push([p[0] + Math.cos(c[2]) * o, p[1] + Math.sin(c[2]) * o, out]); } }
    for (const k in FG.furn) if (P0[k].length) tiledInstances(FG.furn[k], k === 'pillar' ? FG.post : M.plain, P0[k], it => put(it[0], groundH(it[0], it[1]), it[1], -it[2] + Math.PI / 2), k === 'pillar', null, k === 'pillar' ? 2000 : 1300); }
  // railway tracks: sleepers and two rails, each piece in the tile of its middle
  if (B.rails.length) { const tg = GB(), RAILC = col3('#9aa0a6'), SLP = col3('#4b4540'), KB = KERB;
    for (const P of B.rails) for (let i = 0; i < P.length / 2 - 1; i++) { const ax = P[i * 2], az = P[i * 2 + 1], bx = P[i * 2 + 2], bz = P[i * 2 + 3], dx = bx - ax, dz = bz - az, l = Math.hypot(dx, dz); if (l < .1 || !inside((ax + bx) / 2, (az + bz) / 2)) continue;
      const ux = dx / l, uz = dz / l, nx = -uz, nz = ux, ya = KB + (onEmbankment(ax, az) ? EMB : 0) + .32, yb = KB + (onEmbankment(bx, bz) ? EMB : 0) + .32;
      const strip = (o0, o1, dy, c) => { const q = [[ax + nx * o0, ya + dy, az + nz * o0], [bx + nx * o0, yb + dy, bz + nz * o0], [bx + nx * o1, yb + dy, bz + nz * o1], [ax + nx * o1, ya + dy, az + nz * o1]];
        const s = (q[1][2] - q[0][2]) * (q[2][0] - q[0][0]) - (q[1][0] - q[0][0]) * (q[2][2] - q[0][2]), o = s < 0 ? [0, 2, 1, 0, 3, 2] : [0, 1, 2, 0, 2, 3]; for (const k of o) vtx(tg, q[k][0], q[k][1], q[k][2], 0, 1, 0, c, .005, .005); };
      strip(-1.3 * K, 1.3 * K, 0, SLP); strip(-.78 * K, -.68 * K, 1.3, RAILC); strip(.68 * K, .78 * K, 1.3, RAILC); }
    addMesh(tg, M.plain, false); }
}
// the built tiles whose furniture lies within r of (x, z)
function nearFT(x, z, r) { const out = []; for (let i = Math.floor((x - r) / TILE); i <= Math.floor((x + r) / TILE); i++) for (let j = Math.floor((z - r) / TILE); j <= Math.floor((z + r) / TILE); j++) { const f = FT.get(i * 1000 + j); if (f) out.push(f); } return out; }

/* ---------- the city streams in by tiles: ground, roads and buildings are built only near the camera ---------- */
let BK = null;   // the map data sorted into tiles, once
function buckets() {
  if (BK) return BK; BK = new Map(); const add = (x, y, k, it) => { const t = tkey(x, y); let b = BK.get(t); if (!b) BK.set(t, b = { low: [], kerb: [], pave: [], yard: [], areas: [], paths: [], rail: [], bld: [] }); b[k].push(it); };
  // the driving surface comes cut into squares (tools/city/tile_ground.py): the street network itself is one shape across the whole city
  const addPoly = (r, k, it) => { let x0 = 1e9, y0 = 1e9; for (let i = 0; i < r.length; i += 2) { if (r[i] < x0) x0 = r[i]; if (r[i + 1] < y0) y0 = r[i + 1]; } add(x0 + .5, y0 + .5, k, it); };   // by the lower corner: one lying right on a border must not move it a square on
  for (const p of CD.surf) addPoly(p[0], 'low', p);
  // kerbs follow the outline of the whole shape: each stretch goes to the square it runs through
  for (const p of CD.low) p.forEach((r, ri) => { const n = r.length / 2, sg = ringArea(r) >= 0 ? 1 : -1; let from = 0, cur = null;
    for (let i = 0; i <= n; i++) { const j = (i + 1) % n, k = i < n ? tkey((r[i * 2] + r[j * 2]) / 2, (r[i * 2 + 1] + r[j * 2 + 1]) / 2) : -1; if (i && k !== cur) { const m = (from + 1) % n; add((r[from * 2] + r[m * 2]) / 2, (r[from * 2 + 1] + r[m * 2 + 1]) / 2, 'kerb', [r, ri, sg, from, i]); from = i; } cur = k; } });
  for (const p of CD.pave) addPoly(p[0], 'pave', p);
  for (const p of CD.yard) addPoly(p[0], 'yard', p);
  for (const a of CD.areas) if (a[0] !== 'water') addPoly(a[1], 'areas', a);
  for (const e of WE) if (e.kind === 4) add(e.pts[0], e.pts[1], 'paths', e);
  for (const p of CD.rail) addPoly(p[0], 'rail', p);
  for (const b of BLD) if (b.flags & 1) add(b.cx, b.cy, 'bld', b);
  return BK;
}
// the small things that make a house a house: front doors with a step and a canopy, and doors on the garages
const DOORS = ['#5b3b2a', '#6e4a33', '#e9e9e6', '#2e3d38', '#4a4f55', '#7b2f2a', '#33475e'], GATES = ['#eceae4', '#d9d6cd', '#8b8f92', '#6b4a35', '#b9bcbd'];
function extras(bP, b, st, uw, wc, KB) {
  if (b.front || (b.kind !== 1 && b.kind !== 2)) return; const r = b.ring, n = r.length / 2, sg = ringArea(r) >= 0 ? 1 : -1; let best = null, bs = 1e18;
  const gate = b.kind === 2; if (gate ? b.eave > 5 * HK : b.eave < 2.4 * HK) return;
  // the wall nearest the street (or, for garages, nearest any drive)
  for (let i = 0; i < n; i++) { if (b.ef[i] === '1') continue; const j = (i + 1) % n, dx = r[j * 2] - r[i * 2], dz = r[j * 2 + 1] - r[i * 2 + 1], l = Math.hypot(dx, dz); if (l < (gate ? 2.3 : 2.6) * K) continue;
    const nx = dz / l * sg, nz = -dx / l * sg, mx = r[i * 2] + dx / 2 + nx * 2 * K, mz = r[i * 2 + 1] + dz / 2 + nz * 2 * K; if (buildingAt(mx, mz)) continue;
    const q = nearestRoad(mx, mz, 60 * K, gate ? e => e.drive : e => e.drive && e.cls < 5) || nearestRoad(mx, mz, 60 * K, e => e.drive), w = q ? null : nearestWalk(mx, mz, 40 * K), d = (q ? q.d : w ? w.d + 200 : 900) + (gate ? l * .4 : 0); if (d < bs) { bs = d; best = { i, l, dx, dz, nx, nz }; } }
  if (!best) return; const g = tileGeo(bP, b.cx, b.cy), h = k => { const v = Math.sin((b.id + k) * 53.7) * 9631.7; return v - Math.floor(v); }, { i, l, dx, dz, nx, nz } = best, ux = dx / l, uz = dz / l, ox = r[i * 2], oz = r[i * 2 + 1], C = (a, k) => col3(a[h(k) * a.length | 0]), rot = Math.atan2(uz, ux);
  const panel = (s, w, y0, y1, out, c) => { const x = ox + ux * s + nx * out, z = oz + uz * s + nz * out, e = w / 2; wallQ(g, x - ux * e, z - uz * e, x + ux * e, z + uz * e, y0, y1, y0, y1, nx, nz, c, .005, .005, .005, .005, .005, .005); };
  if (gate) { const m = Math.max(1, Math.round(l / (3 * K))), w = Math.min(2.35 * K, l / m * .84), c = C(GATES, 1), H = Math.min(2.1 * HK, b.eave * .86); for (let k = 0; k < m; k++) { panel(l * (k + .5) / m, w, KB, KB + H, .35, c); for (let q = 1; q < 4; q++) panel(l * (k + .5) / m, w, KB + H * q / 4 - .25, KB + H * q / 4 + .25, .45, c.map(v => v * .55)); } return; }
  // front doors go between two windows: one for every twelve metres or so
  const cells = Math.max(1, Math.round(l / (uw / 4))), cw = l / cells, m = Math.max(1, Math.round(l / (13 * K))), c = C(DOORS, 2);
  for (let k = 0; k < m; k++) { const s = cells < 2 ? l * .16 : Math.round(cells * (k + .5) / m) * cw, H = 2.15 * HK, W = .95 * K; if (s < W || s > l - W) continue;
    panel(s, W * 1.3, KB, KB + H + .12 * HK, .3, [.86, .86, .84]); panel(s, W, KB, KB + H, .5, c); panel(s, W * .4, KB + H * .52, KB + H * .88, .62, [.1, .13, .16]);
    const x = ox + ux * s + nx * .55 * K, z = oz + uz * s + nz * .55 * K; rbox(g, x, z, W * 1.7, 1.1 * K, KB, KB + .16 * HK, rot, [.42, .41, .39], [.5, .49, .47]); rbox(g, x, z, W * 1.7, 1 * K, KB + H + .3 * HK, KB + H + .42 * HK, rot, [.3, .31, .33], [.36, .37, .39]); }
}
// transformer stations, bin houses, sheds by the road: a cap that sticks out, panel joints, a steel door and a grille, so they are not blank boxes
const STEEL = ['#5c646b', '#4a5d52', '#6b6156', '#777d82', '#3f4c5c'];
function hut(bP, b, wc, KB) {
  const r = b.ring, n = r.length / 2, sg = ringArea(r) >= 0 ? 1 : -1, g = tileGeo(bP, b.cx, b.cy), H = b.eave, top = KB + H, hs = k => { const v = Math.sin((b.id + k) * 41.3) * 9631.7; return v - Math.floor(v); }, E = [];
  for (let i = 0; i < n; i++) { const j = (i + 1) % n, dx = r[j * 2] - r[i * 2], dz = r[j * 2 + 1] - r[i * 2 + 1], l = Math.hypot(dx, dz) || 1e-3; E.push({ x: r[i * 2], z: r[i * 2 + 1], ux: dx / l, uz: dz / l, nx: dz / l * sg, nz: -dx / l * sg, l, hid: b.ef && b.ef[i] === '1' }); }
  // the outline a hand's width further out
  const O = E.map((e, i) => { const p = E[(i + n - 1) % n], q = Math.max(.4, 1 + p.nx * e.nx + p.nz * e.nz); return [e.x + (p.nx + e.nx) / q * 1.1, e.z + (p.nz + e.nz) / q * 1.1]; });
  // (the wall's own picture darkens its colour to about a third; what is painted on top has none)
  const joint = wc.map(v => v * .13), cap = wc.map(v => v * .16 + .02), lip = wc.map(v => v * .11 + .012), y0 = top - .2 * HK, y1 = top + .08 * HK; let door = null;
  for (const e of E) { if (e.hid || e.l < 1.9 * K || (door && e.l <= door.l)) continue; const mx = e.x + e.ux * e.l / 2 + e.nx * 1.4 * K, mz = e.z + e.uz * e.l / 2 + e.nz * 1.4 * K; if (!buildingAt(mx, mz)) door = e; }
  const panel = (e, s, w, a, c, out, col) => { const x = e.x + e.ux * s + e.nx * out, z = e.z + e.uz * s + e.nz * out, q = w / 2; wallQ(g, x - e.ux * q, z - e.uz * q, x + e.ux * q, z + e.uz * q, a, c, a, c, e.nx, e.nz, col, .005, .005, .005, .005, .005, .005); };
  E.forEach((e, i) => { const a = O[i], c = O[(i + 1) % n]; wallQ(g, a[0], a[1], c[0], c[1], y0, y1, y0, y1, e.nx, e.nz, lip, .005, .005, .005, .005, .005, .005); if (e.hid) return;
    const m = Math.round(e.l / (1.25 * K)); for (let k = 1; k < m; k++) panel(e, e.l * k / m, .3, KB, y0, .1, joint); if (e.l > 1.5 * K) panel(e, e.l / 2, e.l, KB, KB + .22 * HK, .16, joint);
    if (e === door) { const h = Math.min(2.05 * HK, H * .84), w = .95 * K, s = e.l > 3 * K ? e.l * .32 : e.l / 2, c = col3(STEEL[hs(3) * STEEL.length | 0]).map(v => v * .42); panel(e, s, w * 1.16, KB, KB + h + .09 * HK, .22, c.map(v => v * .4)); panel(e, s, w, KB + .03 * HK, KB + h, .34, c); panel(e, s + w * .36, .09 * K, KB + h * .46, KB + h * .56, .5, [.012, .012, .014]); if (hs(5) < .45) panel(e, s, .3 * K, KB + h * .7, KB + h * .7 + .26 * HK, .44, [.55, .36, .01]); }
    if (e.l > 2.3 * K && (e !== door || e.l > 3 * K)) { const s = e === door ? e.l * .72 : e.l / 2, w = Math.min(1.15 * K, e.l * .4), a = KB + H * .42, q = Math.min(.8 * HK, H * .3); panel(e, s, w, a, a + q, .26, [.01, .011, .012]); for (let k = 0; k < 5; k++) panel(e, s, w * .94, a + q * (k + .25) / 5, a + q * (k + .72) / 5, .36, [.075, .078, .082]); } });
  const o = O.flat(); flatPoly(g, [o], y1, cap, 0); flatPoly(g, [o], y0, lip, 0, true);
}
function buildTileGeo(key) {
  const B = buckets().get(key); if (!B) return; const KB = KERB, gMap = new Map(), C = h => col3(h);
  // carriageways and car parks
  { const rm = new Map(); for (const p of B.low) { const r = p[0]; flatPoly(tileGeo(rm, r[0], r[1]), p, ROADY, [1, 1, 1], 160); }
    for (const g of rm.values()) { const m = addMesh(g, M.road); } }
  // kerbs: an upright face toward the road and a light kerbstone along the edge
  const kerbF = C('#a59f95'), kerbT = C('#d6d0c4');
  for (const [r, ri, sg, from, to] of B.kerb) {
    const g = tileGeo(gMap, r[from * 2], r[from * 2 + 1]), n = r.length / 2, side = ri === 0 ? -1 : 1;
    for (let i = from; i < to; i++) { const j = (i + 1) % n, ax = r[i * 2], az = r[i * 2 + 1], bx = r[j * 2], bz = r[j * 2 + 1], dx = bx - ax, dz = bz - az, l = Math.hypot(dx, dz); if (l < .05) continue;
      const nx = dz / l * sg * side, nz = -dx / l * sg * side;
      wallQ(g, ax, az, bx, bz, ROADY - .2, KB, ROADY - .2, KB, nx, nz, kerbF, ax / 55, bx / 55, 0, .03, 0, .03);
      const ox = -nx * 1.5, oz = -nz * 1.5; quadUp(g, [[ax, az], [bx, bz], [bx + ox, bz + oz], [ax + ox, az + oz]], KB + .02, kerbT, 55);
    }
  }
  // pavements, courtyards, parks, squares
  const PAVE = C('#8f897e'), YARD = C('#767b62');
  for (const p of B.pave) flatPoly(tileGeo(gMap, p[0][0], p[0][1]), p, KB, PAVE, 55);
  // the ground around the houses, and parks and lawns: coloured from the aerial photos
  const LAWN = C('#6c8650'), yMap = new Map(); for (const p of B.yard) flatPoly(tileGeo(yMap, p[0][0], p[0][1]), p, KB, Math.hypot(p[0][0] - 39000, p[0][1] - 23600) < 820 * K ? YARD : LAWN, 55);
  const AREA = { green: ['#6d9a4e', .14], wood: ['#557c3c', .2], plaza: ['#978d79', .08], pitch: ['#5d9a48', .24], dirt: ['#a28d6a', .1] };
  for (const a of B.areas) { const kd = a[0], rings = a.slice(1); const s = AREA[kd]; if (!s) continue; flatPoly(tileGeo(kd === 'plaza' || kd === 'pitch' ? gMap : yMap, rings[0][0], rings[0][1]), rings, KB + s[1], C(s[0]), 55); }
  // park paths on top of the grass
  const PATH = C('#cbbd9c');
  for (const e of B.paths) { const g = tileGeo(gMap, e.pts[0], e.pts[1]), hw = Math.max(1.2, e.w / 2) * 1; const P = e.pts;
    for (let i = 0; i < P.length / 2 - 1; i++) { const ax = P[i * 2], az = P[i * 2 + 1], bx = P[i * 2 + 2], bz = P[i * 2 + 3], dx = bx - ax, dz = bz - az, l = Math.hypot(dx, dz); if (l < .1) continue; const nx = -dz / l * hw, nz = dx / l * hw, y = KB + .28;
      // where a path crosses a street the asphalt goes on: leave that stretch out instead of laying the path over the road
      const m = Math.ceil(l / 24), on = []; let any = false; for (let k = 0; k < m; k++) { const t = (k + .5) / m; on.push(streetLevel(ax + dx * t, az + dz * t)); any = any || on[k]; }
      for (let k = 0, e; k < m; k = e) { e = any ? k + 1 : m; if (any && on[k]) continue; const p = k / m, q = e / m, x0 = ax + dx * p, z0 = az + dz * p, x1 = ax + dx * q, z1 = az + dz * q; quadUp(g, [[x0 - nx, z0 - nz], [x1 - nx, z1 - nz], [x1 + nx, z1 + nz], [x0 + nx, z0 + nz]], y, PATH, 55); } } }
  // railway: ballast beds, the embankment with its retaining walls and bridges, and the tracks
  const BAL = C('#6f675d');
  for (const p of B.rail) flatPoly(tileGeo(gMap, p[0][0], p[0][1]), p, KB + (onEmbankment(p[0][0], p[0][1]) ? EMB + .05 : .05), BAL, 55);
  for (const g of gMap.values()) addMesh(g, M.ground);
  for (const g of yMap.values()) addMesh(g, M.yard);

  // buildings
  const bA = new Map(), bB = new Map(), bC = new Map(), bD = new Map(), bE = new Map(), bR = new Map(), bP = new Map(), bF = new Map(), bS = new Map(), bG = new Map();
  for (const b of B.bld) { if (b.art) continue;   // built by hand: landmarks.js
    // homes (plain and brick) get ordinary windows; schools, offices and shops keep the wide ones. Sheds and garages have none
    const st = b.style, LK = lookOf(b), small = b.eave < 4 * HK && !b.rt && (b.x1 - b.x0) * (b.y1 - b.y0) < 60 * K * K, CH = isChurch(b), mapW = CH ? bG : LK || st === 0 || st === 5 ? bD : st === 2 ? bB : st === 1 ? bE : st === 7 ? bC : st === 4 ? bE : bA;
    const gW = tileGeo(mapW, b.cx, b.cy), wc = rgbOf(LK && LK.wall ? parseInt(LK.wall.slice(1), 16) : b.wall === 0xd2b48c && b.kind === KIND.church ? 0xb3a894 : b.wall), rc = rgbOf(LK && LK.roof ? parseInt(LK.roof.slice(1), 16) : b.roof), noWin = st === 5 || (b.tiny && !LK && b.kind !== 1) || (small && !LK && b.kind !== 1);
    const base = b.base > 2 ? KB + b.base : KB - 3, eave = KB + b.eave, rings = [b.ring, ...b.holes];
    if (b.flags & 4) { // canopy: a slab on posts
      const g = tileGeo(bP, b.cx, b.cy), t = eave - .45 * HK; flatPoly(g, rings, eave, rc, 0); flatPoly(g, rings, t, [.95, .95, .92], 0, true); rings.forEach((r, ri) => ringWalls(g, r, t, () => eave, rc, ri === 0 ? 1 : -1, 0, 0));
      continue; }
    const tops = b.tops, et = b.et, nv = b.ring.length / 2, rh = et ? (i, e) => KB + et[i * 2 + e] / 10 : tops ? (i, e) => eave + tops[(i + e) % nv] : () => eave;
    const hh = Math.sin(b.id * 12.9898) * 43758.5453, hf = hh - Math.floor(hh), uw = UW * (.82 + hf * .4), uh = st === 7 ? b.eave : 4 * b.eave / Math.max(1, Math.round(b.eave / ((st === 4 ? 6.5 : 3.05) * HK))), fit = st !== 2 && st !== 7;   // storeys fit the height, so no window is cut off at the eaves
    if (CH) churchWalls(gW, b.ring, base, rh, wc, 1, KB, b.ef);
    else if (LK) lookWalls(gW, tileGeo(bB, b.cx, b.cy), b, LK, base, rh, uw, uh, KB);
    else if (noWin || st === 2 || st === 7 || st === 4 || b.base > 2 || b.eave < 5 * HK) ringWalls(gW, b.ring, base, rh, wc, 1, noWin ? 0 : st === 7 ? 16 * K : uw, st === 2 ? UH : uh, .62, KB, fit, b.ef);
    else shopWalls(gW, tileGeo(bS, b.cx, b.cy), b, b.ring, base, rh, wc, uw, KB, uh);
    if (CH) for (const h of b.holes) churchWalls(gW, h, base, () => eave, wc, -1, KB);
    else for (const h of b.holes) ringWalls(gW, h, base, () => eave, wc, -1, noWin ? 0 : uw, fit ? uh : UH, .62, KB, fit);
    // walls that stand on a lower roof of the same building
    for (const q of stepWalls(b)) { const [ax, az, bx, bz] = q, i = q[8], dx = bx - ax, dz = bz - az, l = Math.hypot(dx, dz) || 1, y = k => KB + q[k];
      const B = noWin || CH || Math.min(q[5] - q[4], q[7] - q[6]) < 2.6 * HK ? null : bays(l, uw, i), V = k => B ? (y(k) - KB) / uh : .005; wallQ(gW, ax, az, bx, bz, y(4), y(5), y(6), y(7), -dz / l, dx / l, LK && LK.top ? rgbOf(parseInt(LK.top[1].slice(1), 16)) : wc, B ? B[0] : .005, B ? B[1] : .005, V(4), V(5), V(6), V(7)); }
    if (b.kind) extras(bP, b, st, uw, wc, KB);
    if (noWin && !b.rt && !CH && !LK && !b.prop && b.kind !== 1 && b.kind !== 2 && b.base <= 2 && b.eave > 1.7 * HK && b.eave < 7 * HK && !b.steps && !b.holes.length && b.ring.length <= 24) hut(bP, b, wc, KB);
    const T = roofTris(b);
    if (T) { const g = tileGeo(bR, b.cx, b.cy);
      for (let i = 0; i < T.length; i += 9) { let ax = T[i], az = T[i + 1], ay = KB + T[i + 2], bx = T[i + 3], bz = T[i + 4], by = KB + T[i + 5], cx = T[i + 6], cz = T[i + 7], cy = KB + T[i + 8];
        let ux = bx - ax, uy = by - ay, uz = bz - az, vx = cx - ax, vy = cy - ay, vz = cz - az, nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
        if (ny < 0) { let t = bx; bx = cx; cx = t; t = by; by = cy; cy = t; t = bz; bz = cz; cz = t; nx = -nx; ny = -ny; nz = -nz; }
        const nl = Math.hypot(nx, ny, nz) || 1; nx /= nl; ny /= nl; nz /= nl;
        const uv = (x, y, z) => [(x * .7 + z * .7) / 22, (y * 1.4 + (z - x) * .3) / 22];
        for (const [x, y, z] of [[ax, ay, az], [bx, by, bz], [cx, cy, cz]]) { const q = uv(x, y, z); vtx(g, x, y, z, nx, ny, nz, rc, q[0], q[1]); } } }
    else { const gF = tileGeo(bF, b.cx, b.cy); flatPoly(gF, rings, eave, rc, 40);
      if (b.eave > 7.5 * HK && st !== 2) ringWalls(gW, b.ring, eave, () => eave + .5 * HK, wc, 1, 0, 0, 0, 0, 0, b.ef);
      // rooftop plant: air handlers and stair housings on the bigger flat roofs
      const bw = b.x1 - b.x0, bd = b.y1 - b.y0;
      if (b.eave > 6 * HK && bw * bd > 220 * K * K) { const r = b.ring; let la = 0, ll = 0; for (let i = 0; i < r.length / 2; i++) { const j = (i + 1) % (r.length / 2), l = Math.hypot(r[j * 2] - r[i * 2], r[j * 2 + 1] - r[i * 2 + 1]); if (l > ll) { ll = l; la = Math.atan2(r[j * 2 + 1] - r[i * 2 + 1], r[j * 2] - r[i * 2]); } }
        const n = 1 + (hf * 3 | 0); for (let k = 0; k < n; k++) { const h1 = Math.sin((b.id + k * 7.1) * 78.233) * 43758.5453, f1 = h1 - Math.floor(h1), h2 = Math.sin((b.id + k * 3.3) * 39.346) * 12543.12, f2 = h2 - Math.floor(h2);
          const x = b.x0 + bw * (.2 + .6 * f1), z = b.y0 + bd * (.2 + .6 * f2), stair = k === 0 && hf > .5, w = (stair ? 3.4 : 1.6 + f1 * 1.8) * K, d = (stair ? 4.2 : 1.4 + f2 * 1.6) * K, hgt = (stair ? 2.6 : 1 + f2 * 1.1) * HK;
          if (!inBuilding(b, x, z) || !inBuilding(b, x + w / 2, z + d / 2) || !inBuilding(b, x - w / 2, z - d / 2) || !inBuilding(b, x + w / 2, z - d / 2) || !inBuilding(b, x - w / 2, z + d / 2)) continue;
          rbox(gF, x, z, w, d, eave, eave + hgt, la, stair ? wc : col3('#a9adb1'), stair ? rc : col3('#8e9296')); } } }
    if (b.base > 2) flatPoly(gW, rings, base, wc, 0, true);
  }
  for (const [map, mat] of [[bA, M.bldA], [bB, M.bldB], [bC, M.bldC], [bD, M.bldD], [bE, M.bldE], [bR, M.roof], [bP, M.plain], [bF, M.flat], [bS, M.shop], [bG, M.church]]) for (const g of map.values()) addMesh(g, mat, true);

}

const TB = new Map();   // built tiles: key -> the meshes in it
function buildTile(key) { const n0 = scene.children.length, t0 = TILES.length; buildTileGeo(key); buildFurniture(key); TB.set(key, { objs: scene.children.slice(n0), tl: TILES.slice(t0) }); }
function dropTile(key) { const r = TB.get(key); if (!r) return; FT.delete(key); for (const o of r.objs) { scene.remove(o); if (o.geometry && !o.geometry.userData.shared) o.geometry.dispose(); if (o.isInstancedMesh) o.dispose(); } const dead = new Set(r.tl); for (let i = TILES.length - 1; i >= 0; i--) if (dead.has(TILES[i])) TILES.splice(i, 1); TB.delete(key); }
export const LOAD_R = PHONE ? 4000 : 4700; const DROP_R = PHONE ? 5200 : 6400; let streamT = 0;   // (on a phone the haze closes at 3400)
// build the tiles near (x, y): all of them now (startup, teleports) or one per call while playing
export function streamCity(x, y, all) {
  const want = [], t0 = Math.floor((x - LOAD_R) / TILE), t1 = Math.floor((x + LOAD_R) / TILE), u0 = Math.floor((y - LOAD_R) / TILE), u1 = Math.floor((y + LOAD_R) / TILE), dTile = (i, j) => Math.hypot(Math.max(0, i * TILE - x, x - (i + 1) * TILE), Math.max(0, j * TILE - y, y - (j + 1) * TILE));
  for (let i = Math.max(0, t0); i <= t1; i++) for (let j = Math.max(0, u0); j <= u1; j++) { const k = i * 1000 + j; if (TB.has(k)) continue; const d = dTile(i, j); if (d < LOAD_R) want.push([d, k]); }
  want.sort((a, b) => a[0] - b[0]); for (const [, k] of all ? want : want.slice(0, 1)) buildTile(k);
  for (const k of [...TB.keys()]) { const i = Math.floor(k / 1000), j = k % 1000; if (dTile(i, j) > DROP_R) dropTile(k); }
  return want.length;
}
export const streamStats = () => ({ built: TB.size });
export const builtTiles = () => new Set(TB.keys());   // key: column * 1000 + row
export const TILESIZE = TILE;
// distance culling for the city tiles (cheap, runs a few times a second)
let tileT = 0;
function cullTiles(raw) { tileT -= raw; if (tileT > 0) return; tileT = .25; const cp = camera.position, far = scene.fog.far + 400; for (const t of TILES) { const d = Math.hypot(t.x - cp.x, t.z - cp.z) - t.r; if (t.lo) { const near = d < 520; t.m.visible = near; t.lo.visible = !near && d < far; } else t.m.visible = d < (t.max ? Math.min(far, t.max) : far); } }
// What lies beyond the edge of the map, painted on a ring round the camera: hills to the south, the rest of the city,
// and the landmarks you can see from the centre (each only if it is not on the map itself). The ring spans 2400 units
// over 512 pixels with the horizon at pixel 302, so a pixel is about .045 degrees tall and .088 degrees wide.
const SKY_MARKS = [   // [name, x, y in metres from the centre (y grows southward)]
  ['tower', 1000, 2144], ['stadium', -804, 2366], ['furnace', 520, 3350], ['gasometer', 760, 3330], ['steelworks', 1900, -1500], ['port', -1750, -1850], ['turbines', -600, -9500]];
function skyPaint(lights) {
  const Q = PHONE ? .5 : 1; return canvasTex(4096 * Q, 512 * Q, x => {
    x.scale(Q, Q); x.clearRect(0, 0, 4096, 512); const B = 302, bearing = (mx, my) => ((Math.atan2(mx - 100, my) / TAU) % 1 + 1) % 1 * 4096;
    const onMap = (mx, my) => mx > CD.X0 && mx < CD.X0 + CD.WX / K && my > CD.Y0 && my < CD.Y0 + CD.WY / K;
    let s = 11; const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
    const at = (name, f) => { const m = SKY_MARKS.find(q => q[0] === name); if (m && !onMap(m[1], m[2])) f(bearing(m[1], m[2])); };
    // wrap a drawing so it also shows across the seam of the ring
    const both = (px, w, f) => { f(px); if (px - w < 0) f(px + 4096); if (px + w > 4096) f(px - 4096); };
    if (!lights) {
      x.fillStyle = 'rgba(255,255,255,.62)'; x.fillRect(0, B, 4096, 512 - B);
      // the hills of the Ardey and Syburg far to the south, faint and blue
      x.fillStyle = 'rgba(150,166,178,.3)'; x.beginPath(); x.moveTo(0, B);
      for (let px = 0; px <= 4096; px += 16) { const a = px / 4096 * TAU, south = Math.max(0, Math.cos(a - Math.PI * 1.02)); x.lineTo(px, B - south * south * (9 + 7 * Math.sin(px * .011) + 4 * Math.sin(px * .037))); }
      x.lineTo(4096, B); x.fill();
      // the rest of the city: two rows of blocks, the far one paler
      x.fillStyle = 'rgba(170,176,184,.32)'; for (let px = 0; px < 4096;) { const w = 6 + r() * 26, h = 2 + r() * (r() < .07 ? 22 : 9); x.fillRect(px, B - h, w, h); px += w * (.7 + r() * .9); }
      x.fillStyle = 'rgba(150,158,168,.42)'; for (let px = 0; px < 4096;) { const w = 10 + r() * 40, h = 1 + r() * 5; x.fillRect(px, B - h, w, h); px += w * (.8 + r() * .6); }
      // church spires here and there
      x.fillStyle = 'rgba(140,148,158,.45)'; for (let k = 0; k < 9; k++) { const px = r() * 4096, h = 14 + r() * 12; x.beginPath(); x.moveTo(px - 2.2, B - h * .55); x.lineTo(px, B - h); x.lineTo(px + 2.2, B - h * .55); x.fill(); x.fillRect(px - 2.2, B - h * .55, 4.4, h * .55); }
      const solid = a => `rgba(84,92,104,${Math.min(1, a * 1.1)})`;   // landmarks stand out from the haze
      // the Florianturm: a tapering shaft, the pod with its restaurant, the mast above
      at('tower', u => both(u, 12, p => { x.fillStyle = solid(.86); x.beginPath(); x.moveTo(p - 3, B); x.lineTo(p - 1.6, B - 84); x.lineTo(p + 1.6, B - 84); x.lineTo(p + 3, B); x.fill();
        x.beginPath(); x.ellipse(p, B - 70, 10, 3.2, 0, 0, TAU); x.fill(); x.fillRect(p - 8.5, B - 76, 17, 6); x.beginPath(); x.ellipse(p, B - 76, 8.5, 2.4, 0, 0, TAU); x.fill(); x.fillRect(p - 5, B - 62, 10, 3);
        x.fillRect(p - .9, B - 118, 1.8, 36); x.fillStyle = 'rgba(200,90,80,.7)'; for (const y of [104, 112]) x.fillRect(p - .9, B - y, 1.8, 3); }));
      // the stadium: a long roof and its yellow pylons
      at('stadium', u => both(u, 40, p => { x.fillStyle = solid(.72); x.fillRect(p - 36, B - 12, 72, 12); x.fillRect(p - 32, B - 15, 64, 3);
        x.fillStyle = 'rgba(222,182,40,.85)'; for (const o of [-33, -23, -11, 0, 11, 23, 33]) { x.fillRect(p + o - 1.1, B - 30, 2.2, 18); x.fillRect(p + o - 3, B - 30, 6, 1.4); } }));
      // Phoenix West: the old blast furnace with its stoves and chimney, and the gasometer next to it
      at('furnace', u => both(u, 24, p => { x.fillStyle = solid(.68); x.fillRect(p - 5, B - 27, 10, 27); x.fillRect(p - 3, B - 33, 6, 6); x.fillRect(p + 9, B - 40, 1.8, 40);
        for (const o of [-16, -11.5, -7]) { x.fillRect(p + o - 2, B - 21, 4, 21); x.beginPath(); x.ellipse(p + o, B - 21, 2, 1.6, 0, 0, TAU); x.fill(); }
        x.save(); x.strokeStyle = solid(.6); x.lineWidth = 1.4; x.beginPath(); x.moveTo(p + 5, B - 26); x.lineTo(p + 20, B - 4); x.stroke(); x.restore(); }));
      at('gasometer', u => both(u, 8, p => { x.fillStyle = solid(.62); x.fillRect(p - 5.5, B - 29, 11, 29); x.beginPath(); x.ellipse(p, B - 29, 5.5, 1.5, 0, 0, TAU); x.fill(); }));
      // the steelworks to the north-east: long halls and chimneys
      at('steelworks', u => both(u, 50, p => { x.fillStyle = solid(.5); x.fillRect(p - 42, B - 12, 50, 12); x.fillRect(p + 8, B - 17, 34, 17); for (const o of [-20, 2, 22]) x.fillRect(p + o, B - 38, 2.2, 38); }));
      // harbour cranes to the north-west
      at('port', u => both(u, 40, p => { x.fillStyle = solid(.5); x.strokeStyle = solid(.5); x.lineWidth = 1.2;
        for (const o of [-26, -4, 18]) { x.beginPath(); x.moveTo(p + o - 4, B); x.lineTo(p + o, B - 22); x.lineTo(p + o + 4, B); x.stroke(); x.fillRect(p + o - 9, B - 23, 20, 1.6); x.fillRect(p + o - 1, B - 26, 2, 4); } x.fillRect(p - 40, B - 7, 80, 7); }));
      // wind turbines far to the north
      at('turbines', u => both(u, 60, p => { x.strokeStyle = 'rgba(165,172,182,.55)'; x.lineWidth = 1;
        for (const [o, h] of [[-48, 15], [-20, 17], [6, 14], [40, 16]]) { const tx = p + o, ty = B - h; x.beginPath(); x.moveTo(tx, B); x.lineTo(tx, ty); for (let k = 0; k < 3; k++) { const a = k / 3 * TAU + o; x.moveTo(tx, ty); x.lineTo(tx + Math.cos(a) * 3, ty + Math.sin(a) * 6); } x.stroke(); } }));
    } else {
      // night: lit windows across the city, red warning lights on everything tall, the furnace lit up in blue and violet
      for (let k = 0; k < 2600; k++) { const px = r() * 4096, h = r() * r() * 16; x.fillStyle = r() < .8 ? 'rgba(255,196,120,.85)' : 'rgba(190,215,255,.8)'; x.fillRect(px, B - 1 - h, 1 + (r() < .3 ? 1 : 0), 1); }
      const red = (p, y) => { const g = x.createRadialGradient(p, y, 0, p, y, 4); g.addColorStop(0, 'rgba(255,60,40,1)'); g.addColorStop(1, 'rgba(255,40,30,0)'); x.fillStyle = g; x.fillRect(p - 4, y - 4, 8, 8); };
      at('tower', u => both(u, 12, p => { red(p, B - 118); red(p, B - 96); x.fillStyle = 'rgba(255,230,180,.9)'; for (let k = -8; k <= 8; k += 2) x.fillRect(p + k - .5, B - 73, 1, 1.4); }));
      at('stadium', u => both(u, 40, p => { for (const o of [-33, -11, 11, 33]) red(p + o, B - 30); }));
      at('furnace', u => both(u, 24, p => { const g = x.createRadialGradient(p - 4, B - 18, 1, p - 4, B - 18, 22); g.addColorStop(0, 'rgba(120,90,255,.75)'); g.addColorStop(.5, 'rgba(60,140,255,.35)'); g.addColorStop(1, 'rgba(40,80,255,0)'); x.fillStyle = g; x.fillRect(p - 26, B - 42, 44, 42); red(p + 10, B - 40); }));
      at('steelworks', u => both(u, 50, p => { for (const o of [-20, 2, 22]) red(p + o + 1, B - 38); }));
      at('port', u => both(u, 40, p => { for (const o of [-26, -4, 18]) red(p + o, B - 26); }));
      at('turbines', u => both(u, 60, p => { for (const [o, h] of [[-48, 15], [-20, 17], [6, 14], [40, 16]]) red(p + o, B - h); }));
    }
  });
}

/* ---------- dynamic fx ---------- */
const MAXPT = 800;
function mkPoints(size, blend, opacity) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(MAXPT * 3), 3)); g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(MAXPT * 3), 3)); g.setDrawRange(0, 0); const p = new THREE.Points(g, pointMat({ size, map: glowTex, vertexColors: true, transparent: true, depthWrite: false, blending: blend, opacity })); p.frustumCulled = false; scene.add(p); return p; }
const PT_SMOKE = mkPoints(26, THREE.NormalBlending, .5), PT_FIRE = mkPoints(14, THREE.AdditiveBlending, 1), GL_BIG = mkPoints(22, THREE.AdditiveBlending, .9), GL_SMALL = mkPoints(6, THREE.AdditiveBlending, .9);
export function part(x, y, h, vx, vy, vh, life, col, fire) { if (G.parts.length >= MAXPT) G.parts.shift(); G.parts.push({ x, y, h, vx, vy, vh, life, max: life, col, fire }); }
const SHM = instanced(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: blobTex, transparent: true, depthWrite: false }), 320);
// Real light for the player's surroundings (high quality only): the four lamps nearest the player light up walls, kerbs and people,
// and the player's own car throws a headlight cone down the road. A slot keeps its lamp until the lamp is far enough to have faded out.
const lampLights = [0, 1, 2, 3].map(() => { const L = new THREE.PointLight(0xffb36a, 0, 300, 2); L.userData.k = null; scene.add(L); return L; });
const carSpot = new THREE.SpotLight(0xfff1d6, 0, 560, .5, .8, 1.6); scene.add(carSpot); scene.add(carSpot.target);
export const HEADS = [];   // lights that hang on no street lamp: [x, ground, z, colour, height, strength]
function nightLights(night, cx, cz) {
  const on = GQ.level === 'high'; for (const L of lampLights) L.visible = on; carSpot.visible = on; if (!on) return;
  const cand = []; if (night > .05) for (const f of nearFT(cx, cz, 260)) for (const q of f.heads) { const d = Math.hypot(q[0] - cx, q[2] - cz); if (d < 230) cand.push([d, q]); }
  if (night > .05) for (const q of HEADS) { const d = Math.hypot(q[0] - cx, q[2] - cz); if (d < 200) cand.push([d * .6, q]); }
  cand.sort((a, b) => a[0] - b[0]); const top = cand.slice(0, 6), used = new Set();
  for (const L of lampLights) { const k = L.userData.k; if (k && top.some(t => t[1] === k)) used.add(k); else L.userData.k = null; }
  for (const L of lampLights) if (!L.userData.k) { const t = top.find(t => !used.has(t[1])); if (t) { L.userData.k = t[1]; used.add(t[1]); L.userData.fade = 0; } }
  for (const L of lampLights) { const q = L.userData.k; if (!q) { L.intensity = 0; continue; } const d = Math.hypot(q[0] - cx, q[2] - cz); L.userData.fade = Math.min(1, L.userData.fade + .08); L.color.set(q[3] || 0xffb36a); L.position.set(q[0], q[1] + (q[4] || FG.LH - 1.4), q[2]); L.intensity = night * (q[5] || 36000) * smooth(225, 150, d) * L.userData.fade; }
  const p = ppos(); if (player.mode === 'car' && player.car && night > .05) { const a = p.a, fx = Math.cos(a), fz = Math.sin(a), gy = groundH(p.x, p.y); carSpot.position.set(p.x + fx * 12, gy + 6, p.y + fz * 12); carSpot.target.position.set(p.x + fx * 190, gy - 2, p.y + fz * 190); carSpot.target.updateMatrixWorld(); carSpot.intensity = night * 60000; } else carSpot.intensity = 0;
}
const BEAM = instanced(new THREE.PlaneGeometry(170, 92).rotateX(-Math.PI / 2).translate(84, 0, 0), new THREE.MeshBasicMaterial({ map: beamTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, color: 0xfff0c8, opacity: 0 }), 90);
const SKID = instanced(new THREE.PlaneGeometry(1, 3.2).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x111111, transparent: true, opacity: .38, depthWrite: false }), 900); SKID.count = 0;
const rainN = 1400, rainPos = new Float32Array(rainN * 6);
const rainGeo = new THREE.BufferGeometry(); rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPos, 3));
const rain = new THREE.LineSegments(rainGeo, new THREE.LineBasicMaterial({ color: 0xbfd0e0, transparent: true, opacity: 0, depthWrite: false })); rain.frustumCulled = false; scene.add(rain);
for (let i = 0; i < rainN; i++) { rainPos[i * 6] = rnd(-240, 240); rainPos[i * 6 + 1] = rnd(0, 200); rainPos[i * 6 + 2] = rnd(-240, 240); }
// falling snow: flakes drift down through a box that wraps round the camera; all the motion happens on the GPU
const SNOWN = 6000, snowSeed = new Float32Array(SNOWN * 4); for (let i = 0; i < SNOWN * 4; i++) snowSeed[i] = Math.random();
const snowGeo = new THREE.BufferGeometry(); snowGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(SNOWN * 3), 3)); snowGeo.setAttribute('seed', new THREE.BufferAttribute(snowSeed, 4));
const snowFall = new THREE.Points(snowGeo, new THREE.ShaderMaterial({
  uniforms: { uT: { value: 0 }, uCam: { value: new THREE.Vector3() }, uN: { value: 0 }, uScale: { value: 800 }, uLight: { value: new THREE.Color(1, 1, 1) } },
  vertexShader: `attribute vec4 seed; uniform float uT, uScale, uN; uniform vec3 uCam; varying float vA;
const vec3 BOX = vec3(130.0, 80.0, 130.0);
void main() {
  if (seed.w > uN) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); gl_PointSize = 0.0; vA = 0.0; return; }
  vec3 p = vec3(seed.x * 2.0 - 1.0, seed.y * 2.0 - 1.0, seed.z * 2.0 - 1.0) * BOX;
  p.y -= uT * (9.0 + seed.z * 7.0);
  p.x += sin(uT * (.5 + seed.y) + seed.x * 31.0) * 3.5 + uT * 2.5;
  p.z += cos(uT * (.4 + seed.x * .7) + seed.z * 23.0) * 3.5 + uT * 1.1;
  vec3 w = uCam + mod(p - uCam + BOX, 2.0 * BOX) - BOX;
  vec4 mv = viewMatrix * vec4(w, 1.0); gl_Position = projectionMatrix * mv;
  float d = -mv.z, sz = (.22 + seed.x * .16) * uScale / max(d, 1.0);
  gl_PointSize = max(sz, 1.3); vA = clamp(sz / 1.3, .3, 1.0) * smoothstep(3.0, 14.0, d) * (1.0 - smoothstep(100.0, 128.0, d));
}`,
  fragmentShader: `uniform vec3 uLight; varying float vA; void main() { float a = smoothstep(.5, .12, length(gl_PointCoord - .5)) * vA * .9; if (a < .01) discard; gl_FragColor = vec4(uLight, a); }`,
  transparent: true, depthWrite: false }));
snowFall.frustumCulled = false; snowFall.visible = false; scene.add(snowFall);
const flashM = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 10), new THREE.MeshBasicMaterial({ color: 0xffa040, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false })); scene.add(flashM); let flashT = 0;
export function explosionFlash(x, h, y) { flashM.position.set(x, h, y); flashT = .5; }
const markGeo = new THREE.CylinderGeometry(1, 1, 1, 28, 1, true).translate(0, .5, 0);
export const MK = []; const iconCache = {};
function iconTex(lab, col) { const k = lab + col; if (iconCache[k]) return iconCache[k]; return iconCache[k] = canvasTex(64, 64, x => { x.fillStyle = col; x.beginPath(); x.arc(32, 32, 28, 0, TAU); x.fill(); x.lineWidth = 4; x.strokeStyle = '#10171c'; x.stroke(); x.fillStyle = '#10171c'; x.font = '900 30px Outfit, Arial, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(lab, 32, 34); }); }
const ringGeo = new THREE.RingGeometry(.86, 1, 48).rotateX(-Math.PI / 2);
for (let i = 0; i < 8; i++) { const m = new THREE.Mesh(markGeo, new THREE.MeshBasicMaterial({ map: markTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.FrontSide, color: 0xffd23f })); const s = new THREE.Sprite(new THREE.SpriteMaterial({ transparent: true, depthWrite: false })); const g = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, color: 0xffd23f })); m.visible = s.visible = g.visible = false; scene.add(m); scene.add(s); scene.add(g); MK.push({ m, s, g }); }
const SHELLM = instanced(new THREE.OctahedronGeometry(5), new THREE.MeshStandardMaterial({ color: 0xffc83a, emissive: 0xb07000, emissiveIntensity: .6, metalness: .8, roughness: .25 }), SHELLS.length);
const BUB = []; for (let i = 0; i < 8; i++) { const s = new THREE.Sprite(new THREE.SpriteMaterial({ transparent: true, depthWrite: false })); s.visible = false; s.center.set(.5, 0); scene.add(s); BUB.push(s); }
// a speech bubble as wide and as tall as its sentence (up to three lines) with a little tail towards the speaker.
// The last forty or so are kept, the one nobody has said for the longest time goes first
const BUBT = new Map(); let bubPen = null;
function bubTex(t) {
  let o = BUBT.get(t); if (o) { BUBT.delete(t); BUBT.set(t, o); return o; } if (BUBT.size >= 44) { const [k, old] = BUBT.entries().next().value; old.dispose(); BUBT.delete(k); }
  const font = '800 24px Outfit, Arial, sans-serif', pen = bubPen || (bubPen = document.createElement('canvas').getContext('2d')); pen.font = font; const wide = s => pen.measureText(s).width, rows = [];
  for (const w of t.split(' ')) { const n = rows.length - 1; if (n >= 0 && (wide(rows[n] + ' ' + w) <= 270 || n >= 2)) rows[n] += ' ' + w; else rows.push(w); }
  const W = Math.ceil(Math.max(44, ...rows.map(wide)) + 30), H = rows.length * 27 + 17, r = 14;
  o = canvasTex(W, H + 12, x => { x.fillStyle = 'rgba(255,255,255,.95)'; x.beginPath(); x.moveTo(r, 0); x.arcTo(W, 0, W, H, r); x.arcTo(W, H, 0, H, r); x.lineTo(W / 2 + 9, H); x.lineTo(W / 2, H + 11); x.lineTo(W / 2 - 9, H); x.arcTo(0, H, 0, 0, r); x.arcTo(0, 0, W, 0, r); x.fill(); x.fillStyle = '#10171c'; x.font = font; x.textAlign = 'center'; x.textBaseline = 'middle'; rows.forEach((s, i) => x.fillText(s, W / 2, 23 + i * 27)); });
  o.userData = { w: W * .133, h: (H + 12) * .133 }; BUBT.set(t, o); return o;
}

// per-frame accumulators used by vehicles and people
let shI = 0, bmI = 0, gbI = 0, gsI = 0;
const gbP = GL_BIG.geometry.attributes.position.array, gbC = GL_BIG.geometry.attributes.color.array, gsP = GL_SMALL.geometry.attributes.position.array, gsC = GL_SMALL.geometry.attributes.color.array;
export function beginFx() { shI = 0; bmI = 0; gbI = 0; gsI = 0; }
export function blob(x, y, gy, sx, sz, a) { if (shI >= 320) return; dummy.position.set(x, gy + .24, y); dummy.rotation.set(0, -a, 0); dummy.scale.set(sx, 1, sz); dummy.updateMatrix(); SHM.setMatrixAt(shI++, dummy.matrix); }
export function beam(x, h, y, a) { if (bmI >= 90 || G.night < .15) return; dummy.position.set(x, h, y); dummy.rotation.set(0, -a, 0); dummy.scale.set(1, 1, 1); dummy.updateMatrix(); BEAM.setMatrixAt(bmI++, dummy.matrix); }
// wet street reflections: a soft streak on the ground under every bright light, stretched toward the camera
export const STATIC_LIGHTS = [];
const streakTex = canvasTex(64, 256, x => { const img = x.createImageData(64, 256); for (let j = 0; j < 256; j++) for (let i = 0; i < 64; i++) { const u = (i - 31.5) / 32, v = j / 255, a = Math.exp(-u * u * 7) * Math.pow(1 - v, 1.6) * (0.75 + 0.25 * Math.sin(v * 40 + i * .3)), k = (j * 64 + i) * 4; img.data[k] = img.data[k + 1] = img.data[k + 2] = 255; img.data[k + 3] = Math.min(255, a * 255); } x.putImageData(img, 0, 0); });
const STREAK = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2).translate(0, 0, .5), new THREE.MeshBasicMaterial({ map: streakTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }), 260);
STREAK.frustumCulled = false; STREAK.count = 0; STREAK.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(260 * 3), 3); scene.add(STREAK);
const _sc = new THREE.Color();
function streaks() {
  const wet = G.wet || 0, night = G.night || 0, cp = camera.position; let n = 0;
  if (wet < .04) { STREAK.count = 0; return; }
  const add = (x, h, z, r, g, b, w) => { if (n >= 260) return; const dx = cp.x - x, dz = cp.z - z, d = Math.hypot(dx, dz); if (d > 1100 || d < 4) return;
    const gy = groundH(x, z), L = clamp(h * 2.6 + d * .05, 18, 160), k = wet * (1 - smooth(700, 1100, d));
    dummy.position.set(x, gy + .25, z); dummy.rotation.set(0, Math.atan2(dx, dz), 0); dummy.scale.set(w, 1, L); dummy.updateMatrix(); STREAK.setMatrixAt(n, dummy.matrix);
    _sc.setRGB(r * k, g * k, b * k); STREAK.setColorAt(n, _sc); n++; };
  if (night > .2) { for (const L of STATIC_LIGHTS) add(L[0], L[1], L[2], L[3] * night * .55, L[4] * night * .55, L[5] * night * .55, L[6]);
    for (const f of nearFT(cp.x, cp.z, 1100)) for (const L of f.lights) add(L[0], L[1], L[2], L[3] * night * .55, L[4] * night * .55, L[5] * night * .55, L[6]); }
  for (let i = 0; i < gsI; i++) add(gsP[i * 3], gsP[i * 3 + 1], gsP[i * 3 + 2], gsC[i * 3] * .5, gsC[i * 3 + 1] * .5, gsC[i * 3 + 2] * .5, 4);
  for (let i = 0; i < gbI; i++) add(gbP[i * 3], gbP[i * 3 + 1], gbP[i * 3 + 2], gbC[i * 3] * .45, gbC[i * 3 + 1] * .45, gbC[i * 3 + 2] * .45, 8);
  STREAK.count = n; STREAK.instanceMatrix.needsUpdate = true; if (STREAK.instanceColor) STREAK.instanceColor.needsUpdate = true;
}
export function glow(x, h, y, r, g, b, big) { if (big) { if (gbI >= MAXPT) return; gbP[gbI * 3] = x; gbP[gbI * 3 + 1] = h; gbP[gbI * 3 + 2] = y; gbC[gbI * 3] = r; gbC[gbI * 3 + 1] = g; gbC[gbI * 3 + 2] = b; gbI++; } else { if (gsI >= MAXPT) return; gsP[gsI * 3] = x; gsP[gsI * 3 + 1] = h; gsP[gsI * 3 + 2] = y; gsC[gsI * 3] = r; gsC[gsI * 3 + 1] = g; gsC[gsI * 3 + 2] = b; gsI++; } }
export function bubbles(list) { for (let i = 0; i < BUB.length; i++) { const s = BUB[i], p = list[i], gh = p ? groundH(p.x, p.y) : 0, up = camera.position.y - gh; if (!p || Math.hypot(p.x - camera.position.x, p.y - camera.position.z, Math.max(0, up - 34)) < (G.eyesOn ? 15 : 34)) { s.visible = false; continue; } s.visible = true; const bt = bubTex(p.say); if (s.material.map !== bt) { s.material.map = bt; s.material.needsUpdate = true; } const d3 = Math.hypot(p.x - camera.position.x, p.y - camera.position.z, up - 27), nr = clamp(d3 / 125, .36, 1) * clamp(d3 / 170, 1, 2.4); s.scale.set(bt.userData.w * nr, bt.userData.h * nr, 1); s.position.set(p.x, gh + (p.mode === 'sit' ? 20 : 27) * (p.sc || 1), p.y); } }

export function endFx(dt, targets) {
  streaks();
  SHM.count = shI; SHM.instanceMatrix.needsUpdate = true; BEAM.count = bmI; BEAM.instanceMatrix.needsUpdate = true;
  GL_BIG.geometry.setDrawRange(0, gbI); GL_BIG.geometry.attributes.position.needsUpdate = GL_BIG.geometry.attributes.color.needsUpdate = true;
  GL_SMALL.geometry.setDrawRange(0, gsI); GL_SMALL.geometry.attributes.position.needsUpdate = GL_SMALL.geometry.attributes.color.needsUpdate = true;
  const sk = G.skids; SKID.count = Math.min(sk.length, 900);
  for (let i = 0; i < SKID.count; i++) { const s = sk[sk.length - SKID.count + i], dx = s[2] - s[0], dy = s[3] - s[1], l = Math.hypot(dx, dy) + .5; dummy.position.set((s[0] + s[2]) / 2, s[4] + .17, (s[1] + s[3]) / 2); dummy.rotation.set(0, -Math.atan2(dy, dx), 0); dummy.scale.set(l, 1, 1); dummy.updateMatrix(); SKID.setMatrixAt(i, dummy.matrix); }
  SKID.instanceMatrix.needsUpdate = true;
  let ns = 0, nf = 0; const ps = PT_SMOKE.geometry.attributes.position.array, cs = PT_SMOKE.geometry.attributes.color.array, pf = PT_FIRE.geometry.attributes.position.array, cf = PT_FIRE.geometry.attributes.color.array, fc = scene.fog.color, dk = lerp(1, .3, G.night);   // (smoke is dark in the dark)
  for (const p of G.parts) { const k = p.life / p.max; if (p.fire) { pf[nf * 3] = p.x; pf[nf * 3 + 1] = p.h; pf[nf * 3 + 2] = p.y; cf[nf * 3] = p.col[0] * k * 2; cf[nf * 3 + 1] = p.col[1] * k * 2; cf[nf * 3 + 2] = p.col[2] * k * 2; nf++; } else { ps[ns * 3] = p.x; ps[ns * 3 + 1] = p.h; ps[ns * 3 + 2] = p.y; cs[ns * 3] = lerp(fc.r, p.col[0] * dk, k); cs[ns * 3 + 1] = lerp(fc.g, p.col[1] * dk, k); cs[ns * 3 + 2] = lerp(fc.b, p.col[2] * dk, k); ns++; } }
  PT_SMOKE.geometry.setDrawRange(0, ns); PT_FIRE.geometry.setDrawRange(0, nf); PT_SMOKE.geometry.attributes.position.needsUpdate = PT_SMOKE.geometry.attributes.color.needsUpdate = true; PT_FIRE.geometry.attributes.position.needsUpdate = PT_FIRE.geometry.attributes.color.needsUpdate = true;
  if (flashT > 0) { flashT -= dt; const k = 1 - flashT / .5; flashM.scale.setScalar(10 + k * 70); flashM.material.opacity = Math.max(0, .9 * (1 - k)); } else flashM.material.opacity = 0;
  // where to go: a ring on the ground, a column of light you see from afar, a sign above it (all of it smaller in a room)
  MK.forEach((m, i) => { const t = G.state === 'cut' ? null : targets[i]; if (!t) { m.m.visible = m.s.visible = m.g.visible = false; return; } const inn = !!(INN.z && INN.z.indoor), man = t.r <= 16, camFade = man ? smooth(70, 190, Math.hypot(camera.position.x - t.x, camera.position.z - t.y)) : smooth(t.r * 1.5, t.r * 3.6, Math.hypot(camera.position.x - t.x, camera.position.z - t.y)), q = ppos(), inFade = .35 + .65 * smooth(t.r * .5, t.r * 1.6, Math.hypot(q.x - t.x, q.y - t.y)); const gy = groundH(t.x, t.y); m.m.visible = m.s.visible = m.g.visible = true; m.m.position.set(t.x, gy, t.y); m.m.scale.set(t.r * .8, inn ? 30 : t.ghost ? 34 : 52 + Math.sin(G.T * 3) * 4, t.r * .8); m.m.material.color.set(t.col); m.m.material.opacity = (t.ghost || inn ? .2 : .34) * camFade * inFade;
    m.g.position.set(t.x, gy + .5, t.y); m.g.scale.setScalar(t.r * (1 + .06 * Math.sin(G.T * 4))); m.g.material.color.set(t.col); m.g.material.opacity = t.ghost ? .35 : .85;
    if (!t.lab) { m.s.visible = false; return; } const it = iconTex(t.lab, t.col); if (m.s.material.map !== it) { m.s.material.map = it; m.s.material.needsUpdate = true; } m.s.position.set(t.x, gy + (inn ? 38 : t.ghost ? 50 : 84) + Math.sin(G.T * 3) * (inn ? 1.5 : 3), t.y); m.s.scale.setScalar(inn ? 7 : t.ghost ? 14 : 20); });
  SHELLS.forEach((s, i) => { const got = G.shellsGot.has(i); dummy.position.set(s[0], groundH(s[0], s[1]) + 9 + Math.sin(G.T * 2 + i) * 2, s[1]); dummy.rotation.set(0, G.T * 1.5 + i, 0); dummy.scale.setScalar(got ? 0 : 1); dummy.updateMatrix(); SHELLM.setMatrixAt(i, dummy.matrix); if (!got && G.state !== 'title') glow(s[0], groundH(s[0], s[1]) + 9, s[1], .9, .65, .2, true); });
  SHELLM.instanceMatrix.needsUpdate = true;
}

/* ---------- environment update ---------- */
export const HAZE = { dim: .68, near: 1300, far: 4300 };   // clear day air: sky brightness, and where the haze begins and closes
const FOGK = [[0, '#1d2544'], [5, '#1f2746'], [6.3, '#c98f86'], [7.6, '#cbdbe6'], [16.8, '#c3d8e6'], [18.3, '#eaa983'], [19.1, '#d98676'], [19.7, '#86689a'], [20.6, '#252d50'], [24, '#1d2544']];
const cA = new THREE.Color(), cB = new THREE.Color(), sunDir = new THREE.Vector3(), lightDir = new THREE.Vector3();
let tlT = 0, palmT = 0;
let skyWide = 1;
export function updateEnv(dt, raw) {
  const h = G.hour, th = (h - 6.2) / 13.2 * Math.PI; sunDir.set(Math.cos(th) * (G.indoor ? -1 : 1), Math.sin(th), .35).normalize();   // (up in the east, down in the west, always a little to the south; in the kitchen and the office it comes in through the window)
  const e = sunDir.y;
  G.night = smooth(.04, -.2, e); const golden = e > -.1 ? 1 - smooth(.04, .4, e) : 0, night = G.night, inside = G.indoor || !!(INN.z && INN.z.indoor), rainK = inside ? 0 : G.rain;   // (it does not rain or snow indoors)
  // winter: what falls is snow, not rain (rk is rain, sf snowfall), and snow lies about (wk): it settles in a second or two
  // when winter starts and builds up a little more while it snows
  const winter = !!G.winter, rk = winter ? 0 : rainK, sf = winter ? rainK : 0, snowTo = winter ? .82 + .18 * sf : 0;
  G.snow = (G.snow || 0) + (snowTo - (G.snow || 0)) * Math.min(1, raw * (Math.abs(snowTo - (G.snow || 0)) > .2 ? 1.5 : .05)); const wk = G.snow; SNOW.value = wk; SNOWCOL.value.setRGB(.74, .78, .84).lerp(cB.setRGB(.34, .38, .48), night);
  setTreeSeason(winter);
  { const env = golden > .45 && envSunset ? envSunset : envDay; if (env) { const k = lerp(lerp(.85, 1, golden), .1, night) * (1 - .35 * rainK - .3 * rk * golden);
    for (const m of REFL) { if (m.envMap !== env) { const had = !!m.envMap; m.envMap = env; if (!had) m.needsUpdate = true; } m.envMapIntensity = m.userData.reflK ? k * m.userData.reflK : k; } } }
  KNEE.value = smooth(.6, .25, e) * (1 - night); SU.sunPosition.value.copy(sunDir); SU.turbidity.value = lerp(lerp(2.4, 4.2, golden), 14, rainK); SU.rayleigh.value = lerp(.9, 3.1, golden) * (1 - .5 * rainK); SU.mieCoefficient.value = lerp(.003, .0042, golden); if (gradePass) gradePass.uniforms.uWarm.value = golden * (1 - night) * (1 - rainK) * .85 * (1 - wk * .45);
  nightDome.material.opacity = clamp(night * 1.05, 0, 1); stars.material.opacity = night * (1 - rainK) * .95; moon.material.opacity = night * (1 - rainK * .8);
  const moonDir = lightDir.copy(sunDir).negate(); moonDir.y = Math.abs(moonDir.y) * .8 + .25; moonDir.normalize();
  // fog colour by hour, greyed by rain
  let i = 0; while (i < FOGK.length - 2 && h > FOGK[i + 1][0]) i++; const a = FOGK[i], b = FOGK[i + 1]; cA.set(a[1]).lerp(cB.set(b[1]), clamp((h - a[0]) / (b[0] - a[0]), 0, 1)); cA.lerp(cB.set(night > .5 ? '#20242c' : '#8f9aa4').multiplyScalar(night > .5 ? 1 : lerp(.42, 1, smooth(-.05, .3, e))), Math.min(1, rk * 1.15)); if (winter) cA.lerp(cB.set(night > .5 ? '#2a3038' : '#c9d1da'), Math.min(1, sf * .8 + wk * .1 * (1 - night)));
  OVER.value = smooth(.15, .7, rk) * .96; OVERC.value.copy(cA); scene.fog.color.copy(cA).multiplyScalar(1 - .5 * smooth(.03, -.05, e) * (1 - smooth(-.12, -.28, e)));   // (at dusk the haze gets dark along with the sky)
  scene.fog.near = lerp(lerp(lerp(HAZE.near, 900, golden), 420, night), winter ? 110 : 130, rainK); scene.fog.far = lerp(lerp(lerp(GQ.level === 'high' ? HAZE.far : 3400, 3300, golden), 2300, night), winter ? 850 : 900, rainK) * (1 - wk * .1);
  // sun or moon light
  const focus = ppos(), sunUp = e > -.05, ld = sunUp ? sunDir : moonDir;
  sun.intensity = sunUp ? 2.5 * smooth(-.05, .25, e) * (1 - .65 * rainK - .24 * rk) : .9 * night * (1 - .45 * rainK);
  if (sunUp) sun.color.setRGB(1, lerp(.6, .97, smooth(.02, .45, e)), lerp(.36, .92, smooth(.02, .45, e))); else sun.color.setRGB(.62, .72, 1);
  if (rk > 0 && sunUp) sun.color.lerp(cB.setRGB(.9, .95, 1), rk * .85); if (wk > 0) sun.color.lerp(cB.setRGB(.86, .92, 1), wk * .35);
  // the shadows are drawn round a point a little ahead of you (nobody sees them behind the camera), and that point moves in steps of one
  // pixel of the shadow map: so the edges of the shadows stand still while you drive
  { const hi = INN.z && INN.z.high || 0, d = camera.getWorldDirection(_v3), l = Math.hypot(d.x, d.z), k = INN.z || G.indoor || l < .25 ? 0 : AHEAD / l, px = 2 * shSpan / sun.shadow.mapSize.x; SHP.set(focus.x + d.x * k, hi, focus.y + d.z * k);
    _shx.set(ld.z, 0, -ld.x).normalize(); _shy.crossVectors(ld, _shx); const u = SHP.dot(_shx), v = SHP.dot(_shy); sun.target.position.copy(SHP).addScaledVector(_shx, Math.round(u / px) * px - u).addScaledVector(_shy, Math.round(v / px) * px - v); sun.position.copy(sun.target.position).addScaledVector(ld, 900); sun.target.updateMatrixWorld(); }
  hemi.color.set(night > .5 ? '#40508e' : '#bcd6ff'); hemi.groundColor.set(night > .5 ? '#3d3340' : '#6b5a45'); if (wk > 0) hemi.groundColor.lerp(cB.set(night > .5 ? '#4a5266' : '#bfc9d4'), wk * .75);   // snow throws light back up
  hemi.intensity = lerp(.5, 1.05, night) * (1 - .25 * rainK) + (inside ? 0 : G.lightning * 4);
  SKYDIM.value = lerp(lerp(HAZE.dim, .85, golden), 1, Math.max(night, rainK)); scene.environmentIntensity = lerp(lerp(.6, .8, golden), .58, night) * (1 - .3 * rainK) / SKYDIM.value;
  renderer.toneMappingExposure = lerp(.92, 1.5, night) * (1 - wk * .08 * (1 - night));
  if (gradePass) { const U = gradePass.uniforms, lv = GQ.level; U.uNight.value = night; U.uTime.value = G.T; U.uGrain.value = lv === 'low' ? 0 : .026 + night * .02; U.uCA.value = lv === 'high' ? .0016 : 0;   // a hint of lens fringe, low enough that edges stay crisp
    const pq = ppos(), pc = pq.l ? Math.hypot(pq.vx, pq.vy) : 0; U.uMotion.value += ((lv === 'low' ? 0 : clamp((pc - 260) / 320, 0, 1) * .9) - U.uMotion.value) * Math.min(1, raw * 4);
    _sv.copy(camera.position).addScaledVector(sunDir, 3000).project(camera); const facing = camera.getWorldDirection(_v3).dot(sunDir), onScreen = _sv.z < 1 && Math.abs(_sv.x) < 1.5 && Math.abs(_sv.y) < 1.5;
    U.uSun.value.set(_sv.x * .5 + .5, _sv.y * .5 + .5); U.uSunAmt.value = lv === 'high' && onScreen && !inside && e > -.03 ? Math.pow(clamp(facing, 0, 1), 2) * (.3 + golden * .6) * (1 - rainK) * (1 - night) : 0; }
  envGlow.material.opacity = night * .35; landmarkTick(night);
  // clouds and moon
  clouds.material.opacity = clamp(.28 + rainK * .7, 0, .95); clouds.material.color.copy(cA).lerp(cB.set('#ffffff'), (1 - night) * .55).multiplyScalar(rainK > .3 ? .7 : 1);
  cloudTex.offset.x = (G.T * .0015) % 1; cloudTex.offset.y = (G.T * .0009) % 1;
  // emissive night life
  M.bldA.emissiveIntensity = M.bldB.emissiveIntensity = M.bldC.emissiveIntensity = M.bldD.emissiveIntensity = M.bldE.emissiveIntensity = night; ROOM.night.value = night;
  if (signCarts) signCarts.emissiveIntensity = lerp(.12, .9, night);
  M.lampHead.color.setRGB(.25 + 3.5 * night, .22 + 3 * night, .18 + 2 * night);
  M.sign.color.setScalar(lerp(.55, 2.6, night));
  for (const m of neonMats) m.color.setScalar(lerp(.7, GQ.level === 'high' ? 1.35 : 1.8, night) * (.92 + .08 * Math.sin(G.T * 13)));
  for (const m of signGlowMats) m.color.setScalar(lerp(1, 2.2, night));
  nightLights(night, camera.position.x, camera.position.z);
  lampPools.material.opacity = night * .85; FG.glow.opacity = night * .9; BEAM.material.opacity = night * .55;
  // light pools under the lamps nearest the camera
  if (night > .05) { const cx = camera.position.x, cz = camera.position.z; let n = 0; for (const f of nearFT(cx, cz, 900)) for (const q of f.heads) { if (n >= 260) break; if (Math.abs(q[0] - cx) > 900 || Math.abs(q[2] - cz) > 900) continue; put(q[0], q[1] + .3, q[2], 0); lampPools.setMatrixAt(n++, dummy.matrix); } lampPools.count = n; lampPools.instanceMatrix.needsUpdate = true; } else lampPools.count = 0;
  // wet streets
  G.wet = clamp(G.wet + (rk > .25 ? dt * .08 : -dt * .015), 0, 1); const wet = G.wet;
  STREET.wet.value = Math.max(wet, wk * .22);   // a little slush on winter roads
  // water
  if (waterMat.normalMap) waterMat.normalMap.offset.set((G.T * .006) % 1, (G.T * .004) % 1);
  // rain streaks around the camera
  rain.material.opacity = rk * .45; rain.visible = rk > .02;
  snowFall.visible = sf > .02;
  if (snowFall.visible) { const U = snowFall.material.uniforms; U.uT.value = G.T % 900; U.uCam.value.copy(camera.position); U.uN.value = clamp(sf * 1.15, 0, 1);
    U.uScale.value = innerHeight * GQ.pr * (GQ.dyn || 1) / (2 * Math.tan(camera.fov * Math.PI / 360)); U.uLight.value.setRGB(1, 1, 1).lerp(cB.setRGB(.34, .38, .48), night); }
  if (rain.visible) { const cx = camera.position.x, cy = camera.position.y, cz = camera.position.z; for (let k = 0; k < rainN; k++) { const o = k * 6; let x = rainPos[o], y = rainPos[o + 1] - raw * 700, z = rainPos[o + 2]; if (y < -40) { y += 240; x = rnd(-240, 240); z = rnd(-240, 240); } rainPos[o] = x; rainPos[o + 1] = y; rainPos[o + 2] = z; rainPos[o + 3] = x + 1.5; rainPos[o + 4] = y + 10; rainPos[o + 5] = z + 1; }
    rain.position.set(cx, cy - 60, cz); rainGeo.attributes.position.needsUpdate = true; }
  // traffic and pedestrian lights near the camera
  tlT -= raw; if (tlT <= 0) { tlT = .2; const cx = camera.position.x, cz = camera.position.z;
    for (const f of nearFT(cx, cz, 1300)) { if (!f.tl) continue;
      f.tlList.forEach((t, k) => { if (Math.abs(t.x - cx) > 1300 || Math.abs(t.y - cz) > 1300) return; const s = lightState(t.c, t.g, G.T);
        for (let l = 0; l < 3; l++) { const on = (l === 0 && (s === 0 || s === 3)) || (l === 1 && (s === 1 || s === 3)) || (l === 2 && s === 2); if (!on) _col.setRGB(.05, .05, .05); else if (l === 0) _col.setRGB(5, .25, .15); else if (l === 1) _col.setRGB(5, 3, .2); else _col.setRGB(.25, 5, 1.4); f.tl.setColorAt(k * 3 + l, _col); } });
      f.tl.instanceColor.needsUpdate = true; }
    for (const f of nearFT(cx, cz, 900)) { if (!f.ped) continue;
      f.pedList.forEach((t, k) => { if (Math.abs(t.x - cx) > 900 || Math.abs(t.y - cz) > 900) return; const go = walkGreen(t.e, G.T); f.ped.setColorAt(k * 2, go ? _col.setRGB(.05, .05, .05) : _col.setRGB(5, .25, .15)); f.ped.setColorAt(k * 2 + 1, go ? _col.setRGB(.25, 5, 1.4) : _col.setRGB(.05, .05, .05)); });
      if (f.ped.instanceColor) f.ped.instanceColor.needsUpdate = true; } }
  // trees sway a little in the wind near the camera
  palmT -= raw; if (palmT <= 0 && GQ.level !== 'low') { palmT = .06; const cx = camera.position.x, cz = camera.position.z, wind = .025 + rainK * .06;
    for (const f of nearFT(cx, cz, 900 + TILE)) for (const t of f.trees) { const s = t.m.boundingSphere; if (Math.abs(s.center.x - cx) > 900 + s.radius || Math.abs(s.center.z - cz) > 900 + s.radius) continue;
      t.list.forEach((it, k) => { dummy.position.set(it[0], groundH(it[0], it[1]), it[1]); dummy.rotation.set(Math.sin(G.T * 1.1 + k) * wind, it.r, Math.sin(G.T * 1.5 + k * 2) * wind); dummy.scale.set(it.s, it.sy || it.s, it.s); dummy.updateMatrix(); t.m.setMatrixAt(k, dummy.matrix); }); t.m.instanceMatrix.needsUpdate = true; } }
  // sky objects follow the camera
  streamT -= raw; if (streamT <= 0 && !(INN.z && INN.z.indoor)) { streamT = .12; streamCity(camera.position.x, camera.position.z, false); }
  { const w = INN.z && INN.z.sky || 1; if (w !== skyWide) { skyWide = w; for (const o of [nightDome, stars, skyline, skyLit]) o.scale.setScalar(w); clouds.scale.setScalar(w > 1 ? 5 : 1); clouds.position.y = w > 1 ? 7200 : 1600; moon.scale.set(260 * w, 260 * w, 1); camera.far = w > 1 ? 74000 : 7200; camera.updateProjectionMatrix(); } if (w > 1) { scene.fog.near = INN.z.air ? INN.z.air[0] : 4000; scene.fog.far = (INN.z.air ? INN.z.air[1] : 30000) * (1 - .8 * rainK); } }
  cullTiles(raw); skyline.position.copy(camera.position); skyline.material.color.copy(cA).lerp(cB.set('#ffffff'), .35 * (1 - night)).multiplyScalar(lerp(1, .55, night));
  skyLit.position.copy(camera.position); skyLit.material.opacity = smooth(.25, .8, night) * (1 - rainK * .7); skyLit.visible = skyLit.material.opacity > .01;
  sky.position.copy(camera.position); nightDome.position.copy(camera.position); stars.position.copy(camera.position); moon.position.copy(camera.position).addScaledVector(moonDir, 4300 * skyWide); clouds.position.x = camera.position.x; clouds.position.z = camera.position.z;
  // reflections: rebuild the environment map when the sky has changed enough
  envT -= raw; if (Math.abs(h - envHour) > 1.5) envT = 0; if (envT <= 0 && (Math.abs(h - envHour) > .12 || Math.abs(rainK - envRain) > .1)) { envT = 1.2; envHour = h; envRain = rainK; const kn = KNEE.value; KNEE.value = 0; const rt = pmrem.fromScene(envScene, 0, .1, 2000); KNEE.value = kn; if (envRT) envRT.dispose(); envRT = rt; }
  if (envRT && !(INN.z && INN.z.indoor)) scene.environment = envRT.texture;
}
export const FOGCOLOR = () => scene.fog.color;
// inside a room (rooms.js) its own lamps and air replace the sky's. spots: up to four real lights, [x, height, y, colour, strength, reach]
// what a room reflects is always the same, whatever hour it is outside: soft walls, a bright ceiling, a few lamps for glass and metal
let roomRT = null;
export function roomEnv() {
  if (roomRT) return roomRT.texture;
  const s = new THREE.Scene(), g = new THREE.SphereGeometry(10, 24, 16), p = g.attributes.position, c = new Float32Array(p.count * 3), flat = o => new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, ...o });
  for (let i = 0; i < p.count; i++) { const y = p.getY(i) / 10, v = y > 0 ? lerp(.42, .8, y) : lerp(.42, .14, -y); c[i * 3] = v; c[i * 3 + 1] = v * .98; c[i * 3 + 2] = v * .97; } g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  s.add(new THREE.Mesh(g, flat({ vertexColors: true }))); for (let i = 0; i < 5; i++) { const a = i / 5 * TAU + .4, q = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 1.5), flat({ color: new THREE.Color(5, 4.7, 4.2) })); q.position.set(Math.cos(a) * 7, 4.6, Math.sin(a) * 7); q.lookAt(0, 0, 0); s.add(q); }
  roomRT = pmrem.fromScene(s, .02, .1, 60); s.traverse(o => { if (o.isMesh) { o.geometry.dispose(); o.material.dispose(); } }); return roomRT.texture;
}
export function roomLight(L, spots) {
  const f = ppos(), d = L.dir || [.35, 1, .45], l = Math.hypot(d[0], d[1], d[2]), y0 = groundH(f.x, f.y); G.night = L.night ?? .6;
  hemi.color.set(L.sky); hemi.groundColor.set(L.ground); hemi.intensity = L.hemi; sun.color.set(L.sunC || '#ffffff'); sun.intensity = L.sun || 0; sun.position.set(f.x + d[0] / l * 700, y0 + d[1] / l * 700, f.y + d[2] / l * 700); sun.target.position.set(f.x, y0, f.y); sun.target.updateMatrixWorld();
  scene.environment = roomEnv(); scene.environmentIntensity = L.env ?? .3; renderer.toneMappingExposure = L.exp || 1.2; scene.fog.color.set(L.fog || '#0a0910'); scene.fog.near = L.near || 400; scene.fog.far = L.far || 1600;
  rain.visible = snowFall.visible = false; lampPools.count = 0; carSpot.intensity = 0; if (gradePass) { const U = gradePass.uniforms; U.uNight.value = L.night ?? .6; U.uWarm.value = L.warm || 0; U.uSunAmt.value = 0; }
  lampLights.forEach((o, i) => { const q = GQ.level === 'high' && spots ? spots[i] : null; o.userData.k = null; if (!q) { o.intensity = 0; o.distance = 300; return; } o.position.set(q[0], q[1], q[2]); o.color.set(q[3]); o.intensity = q[4]; o.distance = q[5] || 300; });
}

/* ---------- the two church towers everybody in Dortmund steers by ----------
   The land registry's model has the naves of St. Reinoldi and St. Petri but not their towers. Both stand at the west end:
   Reinoldi's baroque cap in green copper (104 m), Petri's needle on a stone shaft of 45 m (105 m). Lit up after dark. */
let helmMat = null;
function spires() {
  const lit = M.church.clone(); lit.onBeforeCompile = sh => { M.church.onBeforeCompile(sh, renderer); sh.fragmentShader = sh.fragmentShader.replace('totalEmissiveRadiance = churchEm;', 'totalEmissiveRadiance = churchEm + diffuseColor.rgb * vec3(1.0, .74, .44) * uRoomNight * .5 * (1.0 - glassK);'); };
  lit.customProgramCacheKey = () => 'church-lit'; REFL.add(lit); helmMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .5, metalness: .3, emissive: 0x3d6a58, emissiveIntensity: 0 }); snowFx(helmMat, 'plain');
  const make = (name, u, v, a, size, wall, stages, cap, copper) => {
    const b = BLD.find(x => x.name === name && x.kind === KIND.church); if (!b) return; const cx = b.x0 + u * K, cy = b.y0 + v * K, g = GB(), W = col3(wall), L = W.map(c => Math.min(1, c * 1.18)), ca = Math.cos(a), sa = Math.sin(a), S = size * K;
    // the shaft: a few storeys, each with tall windows and a cornice, buttresses up the corners
    let y = KERB - 3; for (const [h, n] of stages) { const y1 = KERB + h * HK; for (let k = 0; k < 4; k++) { const t = a + k * Math.PI / 2, c = Math.cos(t), s = Math.sin(t), ax = cx + c * S / 2 + s * S / 2, az = cy + s * S / 2 - c * S / 2, bx = cx + c * S / 2 - s * S / 2, bz = cy + s * S / 2 + c * S / 2; wallQ(g, ax, az, bx, bz, y, y1, y, y1, c, s, W, n ? 1 : .005, n ? 1 + n / 4 : .005, n ? .002 : .005, n ? .249 : .005, n ? .002 : .005, n ? .249 : .005); }
      rbox(g, cx, cy, S + .9 * K, S + .9 * K, y1 - .35 * HK, y1 + .35 * HK, a, L, L); y = y1; }
    for (const i of [-1, 1]) for (const j of [-1, 1]) rbox(g, cx + (ca * i - sa * j) * S * .485, cy + (sa * i + ca * j) * S * .485, 1.9 * K, 1.9 * K, KERB - 3, KERB + stages[stages.length - 1][0] * HK * .8, a, W, L);
    const H0 = stages[stages.length - 1][0]; for (const [s2, h] of [[S + .5 * K, 1.25]]) for (let k = 0; k < 4; k++) { const t = a + k * Math.PI / 2, c = Math.cos(t), s = Math.sin(t); rbox(g, cx + c * s2 / 2, cy + s * s2 / 2, .3 * K, s2, KERB + H0 * HK, KERB + (H0 + h) * HK, t, L, L); }   // the parapet of the gallery
    const m = new THREE.Mesh(toGeo(g), lit); m.castShadow = m.receiveShadow = true; scene.add(m);
    // the cap: eight sides, one outline from the gallery to the ball and the weathercock
    const turn = (pts, c, n = 8) => { const q = new THREE.LatheGeometry(pts.map(([h, r]) => new THREE.Vector2(r * K, h * HK)), n).rotateY(Math.PI / 8 - a).toNonIndexed(); q.computeVertexNormals(); return tint(q.translate(cx, KERB, cy), col3(c)); };
    const P = cap.map(([pts, c, n]) => turn(pts, c || copper, n)), tip = cap[cap.length - 1][0], th = tip[tip.length - 1][0], ball = tint(new THREE.SphereGeometry(.55 * K, 10, 8).translate(cx, KERB + (th + .4) * HK, cy), col3('#e8b93a')), bar = (w, h, d, dy) => tint(new THREE.BoxGeometry(w * K, h * HK, d * K).translate(cx, KERB + (th + dy) * HK, cy), col3('#e8b93a'));
    const M2 = new THREE.Mesh(mergeGeometries([...P, ball, bar(.16, 3, .16, 2.2), bar(.16, .16, 1.5, 2.4)].map(q => { const n = q.index ? q.toNonIndexed() : q; for (const k of Object.keys(n.attributes)) if (!['position', 'normal', 'color'].includes(k)) n.deleteAttribute(k); return n; })), helmMat); M2.castShadow = true; scene.add(M2);
  };
  make('Sankt Reinoldi-Kirche', 7.3, 17.8, -.055, 13.9, '#b3a894', [[19, 1], [35, 2], [50, 2]], [
    [[[51, 6.9], [52.4, 6.8], [55, 6.5], [58.2, 5.5], [60.6, 4.2], [62.6, 3.55], [64.4, 3.4]]], [[[64.4, 3.75], [65, 3.75], [65, 3]], '#dfe3dc'], [[[65, 2.9], [71.4, 2.9]], '#39453f'], [[[71.4, 3.7], [72.2, 3.75], [72.2, 3.5], [74, 3.35], [76.6, 2.6], [78.6, 1.75], [80, 1.5]]], [[[80, 1.35], [84, 1.35]], '#39453f'], [[[84, 1.75], [84.6, 1.7], [86, 1.15], [89, .72], [97, .32], [101, .1]]]], '#6f9080');
  make('Petrikirche', 6.7, 12.55, 0, 14, '#a99d88', [[17, 1], [31, 2], [44.5, 2]], [[[[45, 7.1], [46.2, 6.9], [50, 5.55], [58, 4.6], [80, 2.2], [97, .42], [101.5, .1]]]], '#566b62');
}

/* ---------- landmarks: the golden U on top of the Dortmunder U, and its LED screens ---------- */
const _sv = new THREE.Vector3(), _v3 = new THREE.Vector3();
let uMat = null, ledMat = null;
function landmarks() {
  const b = BLD.find(x => /Dortmunder U/.test(x.name)); if (!b) return;
  // the tower on top of the old brewery, about 14 m more
  const cx = b.cx, cy = b.cy, roof0 = KERB + b.eave, tw = 19 * K, th = 14 * HK, x0 = cx - tw / 2, x1 = cx + tw / 2, y0 = cy - tw / 2, y1 = cy + tw / 2;
  const tower = new THREE.Mesh(new THREE.BoxGeometry(tw, th, tw).translate(cx, roof0 + th / 2, cy), new THREE.MeshStandardMaterial({ color: 0x7d5c4a, roughness: .9 })); tower.castShadow = tower.receiveShadow = true; scene.add(tower);
  const roof = roof0 + th;
  // the letter: 9 m tall, gold, glowing at night, on a steel frame facing the city centre (east)
  const w = 7.6, h = 9, t = 1.6, R = w / 2, sh = new THREE.Shape();
  sh.moveTo(-R, h); sh.lineTo(-R, R); sh.absarc(0, R, R, Math.PI, 0, false); sh.lineTo(R, h); sh.lineTo(R - t, h); sh.lineTo(R - t, R); sh.absarc(0, R, R - t, 0, Math.PI, true); sh.lineTo(-R + t, h); sh.closePath();
  const ug = new THREE.ExtrudeGeometry(sh, { depth: 1.1, bevelEnabled: true, bevelThickness: .12, bevelSize: .12, bevelSegments: 2, curveSegments: 20 }); ug.translate(0, 0, -.55); ug.scale(K, HK, K); ug.rotateY(Math.PI / 2);
  uMat = new THREE.MeshStandardMaterial({ color: 0xffc43d, metalness: .85, roughness: .26, emissive: 0xffa020, emissiveIntensity: 0 }); REFL.add(uMat);
  const frameH = 4.2 * HK, U = new THREE.Mesh(ug, uMat); U.position.set(cx, roof + frameH, cy); U.castShadow = true; scene.add(U);
  const steel = new THREE.MeshStandardMaterial({ color: 0x2a2e33, roughness: .6, metalness: .5 }), parts = [];
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) parts.push(new THREE.BoxGeometry(.35 * K, frameH, .35 * K).translate(cx + sx * 2.6 * K, roof + frameH / 2, cy + sz * 3.4 * K));
  for (const yy of [.35, .95]) { parts.push(new THREE.BoxGeometry(5.6 * K, .25 * HK, .25 * K).translate(cx, roof + frameH * yy, cy - 3.4 * K)); parts.push(new THREE.BoxGeometry(5.6 * K, .25 * HK, .25 * K).translate(cx, roof + frameH * yy, cy + 3.4 * K)); parts.push(new THREE.BoxGeometry(.25 * K, .25 * HK, 7 * K).translate(cx - 2.6 * K, roof + frameH * yy, cy)); parts.push(new THREE.BoxGeometry(.25 * K, .25 * HK, 7 * K).translate(cx + 2.6 * K, roof + frameH * yy, cy)); }
  const fr = new THREE.Mesh(mergeGeometries(parts), steel); fr.castShadow = true; scene.add(fr);
  // the "flying pictures": LED screens wrapped around the top floors, playing slow colourful loops
  ledMat = new THREE.ShaderMaterial({ fog: true, uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uT: { value: 0 }, uB: { value: 1 } }]),
    vertexShader: '#include <fog_pars_vertex>\nvarying vec2 vUv;void main(){vUv=uv;vec4 mvPosition=modelViewMatrix*vec4(position,1.0);gl_Position=projectionMatrix*mvPosition;\n#include <fog_vertex>\n}',
    fragmentShader: `#include <fog_pars_fragment>
uniform float uT,uB;varying vec2 vUv;
void main(){vec2 p=vUv*vec2(8.,1.5);float t=uT*.25;float scene=floor(mod(uT/14.,3.));
vec3 c;if(scene<.5){c=.5+.5*cos(6.2832*(vec3(0.,.33,.67)+p.x*.12+t+sin(p.y*3.+t*3.)*.25));}
else if(scene<1.5){vec2 q=fract(p*vec2(1.,2.)+vec2(t*.6,0.))-.5;float bird=smoothstep(.12,.0,abs(q.y+.08*sin(q.x*12.+uT*6.)))*step(abs(q.x),.3);c=mix(vec3(.05,.25,.55),vec3(1.,.85,.4),bird);}
else{float r=length(fract(p+vec2(t,-t*.5))-.5);c=mix(vec3(.9,.2,.4),vec3(.1,.8,.9),smoothstep(.2,.45,r+.1*sin(uT*2.)));}
float pix=step(.18,fract(vUv.x*240.))*step(.18,fract(vUv.y*36.));c*=mix(.45,1.,pix)*uB;gl_FragColor=vec4(c,1.);
#include <fog_fragment>
}` });
  const sh2 = 7 * HK, y = roof - sh2 / 2 - .8 * HK, ex = (x1 - x0) / 2 + .15 * K, ez = (y1 - y0) / 2 + .15 * K;
  const leds = [new THREE.PlaneGeometry(2 * ez, sh2).rotateY(Math.PI / 2).translate(cx + ex, y, cy), new THREE.PlaneGeometry(2 * ez, sh2).rotateY(-Math.PI / 2).translate(cx - ex, y, cy), new THREE.PlaneGeometry(2 * ex, sh2).translate(cx, y, cy + ez), new THREE.PlaneGeometry(2 * ex, sh2).rotateY(Math.PI).translate(cx, y, cy - ez)];
  scene.add(new THREE.Mesh(mergeGeometries(leds), ledMat));
}
export function landmarkTick(night) { if (helmMat) helmMat.emissiveIntensity = night * .32; if (uMat) uMat.emissiveIntensity = .15 + night * 1.6; if (ledMat) { ledMat.uniforms.uT.value = G.T; ledMat.uniforms.uB.value = lerp(.75, 1.9, night); } }
