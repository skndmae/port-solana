// Port Solana: realistic pedestrians (Microsoft Rocketbox avatars, MIT license) streamed in near the camera.
// Motion capture is stored once as skeleton-independent world rotations and fitted to each body when it loads.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { scene, camera, GQ, canvasTex, glowTex, PHONE, freePictures } from './gfx.js';
import { G, groundH, dist } from './core.js';
import { pedPoseMode } from './people.js';
import { makeArm, makePhone, MUZZLE, SECOND } from './arms.js';
import { restOf, Body, Chat, poseAt, beat } from './hands.js';

const UNIT = 13.6 / 100;   // world units per centimetre
const DIR = 'assets/people/';
const MAP = { Hips: 'Bip01_Pelvis', Spine: 'Bip01_Spine', Spine1: 'Bip01_Spine1', Spine2: 'Bip01_Spine2', Neck: 'Bip01_Neck', Head: 'Bip01_Head' };
const CHILD = { Hips: 'Spine', Spine: 'Spine1', Spine1: 'Spine2', Spine2: 'Neck', Neck: 'Head' };
for (const [s, k] of [['Left', 'L'], ['Right', 'R']]) {
  Object.assign(MAP, { [s + 'Shoulder']: `Bip01_${k}_Clavicle`, [s + 'Arm']: `Bip01_${k}_UpperArm`, [s + 'ForeArm']: `Bip01_${k}_Forearm`, [s + 'Hand']: `Bip01_${k}_Hand`,
    [s + 'UpLeg']: `Bip01_${k}_Thigh`, [s + 'Leg']: `Bip01_${k}_Calf`, [s + 'Foot']: `Bip01_${k}_Foot`, [s + 'ToeBase']: `Bip01_${k}_Toe0` });
  Object.assign(CHILD, { [s + 'Shoulder']: s + 'Arm', [s + 'Arm']: s + 'ForeArm', [s + 'ForeArm']: s + 'Hand', [s + 'Hand']: s + 'HandMiddle1', [s + 'UpLeg']: s + 'Leg', [s + 'Leg']: s + 'Foot', [s + 'Foot']: s + 'ToeBase' });
  ['Thumb', 'Index', 'Middle', 'Ring', 'Pinky'].forEach((f, i) => { const b = `Bip01_${k}_Finger${i}`; MAP[s + 'Hand' + f + '1'] = b; MAP[s + 'Hand' + f + '2'] = b + '1'; MAP[s + 'Hand' + f + '3'] = b + '2';
    CHILD[s + 'Hand' + f + '1'] = s + 'Hand' + f + '2'; CHILD[s + 'Hand' + f + '2'] = s + 'Hand' + f + '3'; });
}
const PARENT_OF = {}; for (const p in CHILD) PARENT_OF[CHILD[p]] = p;

// legs and back: bones pointed in a direction (model space: facing +Z, up +Y, the body's left is +X). Arms and hands: hands.js
const V = (x, y, z) => new THREE.Vector3(x, y, z).normalize();
const SQUAT = { LeftUpLeg: V(.15, -.45, .88), RightUpLeg: V(-.15, -.45, .88), LeftLeg: V(.03, -.8, -.6), RightLeg: V(-.03, -.8, -.6) };
const POSES = {
  sit: { hip: [0, -.4, -.06], dirs: { LeftUpLeg: V(.12, -.05, 1), RightUpLeg: V(-.12, -.05, 1), LeftLeg: V(0, -1, .08), RightLeg: V(0, -1, .08) } },
  // crouched and small; crouched behind cover
  cower: { hip: [0, -.38, -.1], dirs: { ...SQUAT, Spine: V(0, .92, .4), Spine1: V(0, .85, .53), Spine2: V(0, .8, .6) } },
  crouch: { hip: [0, -.36, -.08], dirs: { ...SQUAT, Spine: V(0, .97, .24), Spine1: V(0, .96, .28), Spine2: V(0, .95, .3) } },
  // sunbathing, one knee up. Knocked out, in two ways: nothing holds anything up
  lie: { dirs: { RightUpLeg: V(-.1, -.55, .83), RightLeg: V(-.04, -.74, -.67), LeftUpLeg: V(.07, -1, 0), LeftLeg: V(.05, -1, -.02) } },
  limp: { dirs: { Spine: V(.03, 1, 0), Spine1: V(.06, 1, 0), RightUpLeg: V(-.2, -.97, .1), RightLeg: V(-.12, -.98, -.12), RightFoot: V(-.45, -.55, .7), LeftUpLeg: V(.42, -.82, .38), LeftLeg: V(.02, -.86, -.5), LeftFoot: V(.5, -.6, .6) } },
  limp2: { dirs: { Spine: V(-.05, 1, 0), Spine1: V(-.1, 1, 0), RightUpLeg: V(-.34, -.9, .26), RightLeg: V(.1, -.9, -.42), RightFoot: V(-.5, -.5, .7), LeftUpLeg: V(.14, -.99, .03), LeftLeg: V(.16, -.98, -.08), LeftFoot: V(.55, -.5, .66) } },
};
// ways to stand about, picked per person and changed now and then (null: arms at the side)
const REST = { m: [null, null, 'fold', 'hips', 'behind', 'clasp', 'gThink'], f: [null, null, 'fold', 'hip', 'clasp', 'clasp', 'gThink'], cop: [null, 'hips', 'fold', 'behind', 'clasp'] };

let motion = null, index = null, loader = null;
const templates = new Map();   // name -> template
const loading = new Set(); let queue = [];
const actors = [];             // active and pooled actor instances
let failed = false; const times = [];
export let crowdReady = false;
export const CREDIT = 'Pedestrians: Microsoft Rocketbox Avatar Library, Copyright (c) 2020 Microsoft, MIT License.';

function b64(s) { const bin = atob(s), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u.buffer; }
function toBlobUrl(uri) { const c = uri.indexOf(','), mime = uri.slice(5, uri.indexOf(';')) || 'application/octet-stream'; return URL.createObjectURL(new Blob([new Uint8Array(b64(uri.slice(c + 1)))], { type: mime })); }

export async function initCrowd() {
  try {
    const [m, ix] = await Promise.all([fetch(DIR + 'motion.json').then(r => r.json()), fetch(DIR + 'index.json').then(r => r.json())]);
    for (const c of m.clips) { c.qa = new Int16Array(b64(c.q)); c.ha = new Int16Array(b64(c.hp)); }
    for (const k in m.restDir) m.restDir[k] = new THREE.Vector3().fromArray(m.restDir[k]).normalize();
    try { if (!window.__meshoptWorkers) { window.__meshoptWorkers = 1; MeshoptDecoder.useWorkers(2); } } catch (e) { }   // unpack models off the main thread: fewer stutters while people stream in
    motion = m; index = ix; loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder); crowdReady = true;
  } catch (e) { failed = true; console.warn('Realistic crowd unavailable', e); }
}

/* ---------- fitting motion to a body ---------- */
function prepTemplate(name, gltf) {
  const root = gltf.scene; root.updateMatrixWorld(true);
  const bones = {}, order = []; root.traverse(o => { if (o.isBone) { bones[o.name] = o; order.push(o); } });
  const rest = restOf(bones, n => MAP[n], root, 100);
  const restW = {}, restL = {}, pos = {}; for (const b of order) { restW[b.name] = b.getWorldQuaternion(new THREE.Quaternion()); restL[b.name] = b.quaternion.clone(); pos[b.name] = b.getWorldPosition(new THREE.Vector3()); }
  const parentW = b => b.parent && b.parent.isBone ? null : b.parent.getWorldQuaternion(new THREE.Quaternion());
  // rest pose differs per body (A-pose here, T-pose in the capture): rotate each bone so it points like the capture's rest pose
  const tpose = {}, corr = {};
  const srcNames = Object.keys(MAP);
  for (const s of srcNames) { const t = MAP[s]; if (!bones[t]) continue; const c = CHILD[s], tc = c && MAP[c];
    if (tc && bones[tc] && motion.restDir[s]) { const d = pos[tc].clone().sub(pos[t]).normalize(); corr[s] = new THREE.Quaternion().setFromUnitVectors(d, motion.restDir[s]); }
    else corr[s] = corr[PARENT_OF[s]] ? corr[PARENT_OF[s]].clone() : new THREE.Quaternion();
    tpose[t] = corr[s].clone().multiply(restW[t]); }
  const srcOf = {}; for (const s of srcNames) if (bones[MAP[s]]) srcOf[MAP[s]] = s;
  const rootBone = order[0], hipBone = bones.Bip01_Pelvis, hipH = pos.Bip01_Pelvis ? pos.Bip01_Pelvis.y : 95;
  const rootParentInv = rootBone.parent.matrixWorld.clone().invert(); const rootRest = rootBone.position.clone();
  const m3 = new THREE.Matrix3().setFromMatrix4(rootParentInv), toRootLocal = v => v.clone().applyMatrix3(m3);
  const animated = order.filter(b => srcOf[b.name]);
  const clips = {}; const W = {}, tmp = new THREE.Quaternion(), dq = new THREE.Quaternion();
  for (const c of motion.clips) {
    const times = new Float32Array(c.n); for (let i = 0; i < c.n; i++) times[i] = Math.min(c.dur, i / c.fps);
    const bi = {}; c.bones.forEach((b, i) => bi[b] = i); const per = c.bones.length * 4;
    const vals = {}; for (const b of animated) vals[b.name] = new Float32Array(c.n * 4); const hv = new Float32Array(c.n * 3);
    for (let f = 0; f < c.n; f++) {
      for (const b of order) { const pw = b.parent.isBone ? W[b.parent.name] : parentW(b), s = srcOf[b.name], k = s !== undefined ? bi[s] : undefined;
        if (k !== undefined) { const o = f * per + k * 4; dq.set(c.qa[o] / 32767, c.qa[o + 1] / 32767, c.qa[o + 2] / 32767, c.qa[o + 3] / 32767).normalize(); W[b.name] = dq.clone().multiply(tpose[b.name]); }
        else W[b.name] = pw.clone().multiply(restL[b.name]);
        if (vals[b.name]) { tmp.copy(pw).invert().multiply(W[b.name]); vals[b.name].set([tmp.x, tmp.y, tmp.z, tmp.w], f * 4); } }
      const h = new THREE.Vector3(c.ha[f * 3], c.ha[f * 3 + 1], c.ha[f * 3 + 2]).multiplyScalar(hipH / 10000), loc = toRootLocal(h).add(rootRest); hv.set([loc.x, loc.y, loc.z], f * 3);
    }
    const tracks = animated.map(b => new THREE.QuaternionKeyframeTrack(b.name + '.quaternion', times, vals[b.name]));
    tracks.push(new THREE.VectorKeyframeTrack(rootBone.name + '.position', times, hv));
    clips[c.name] = new THREE.AnimationClip(c.name, c.dur, tracks);
  }
  for (const k of ['agree', 'headShake']) clips[k + 'Add'] = THREE.AnimationUtils.makeClipAdditive(clips[k].clone());
  // pose targets in model space
  const poses = {};
  for (const pn in POSES) { const P = POSES[pn], list = [];
    for (const b of order) { const s = srcOf[b.name]; if (s === undefined || !P.dirs[s] || !motion.restDir[s]) continue;
      const d = new THREE.Quaternion().setFromUnitVectors(motion.restDir[s], P.dirs[s]); list.push({ name: b.name, q: d.multiply(tpose[b.name]) }); }
    poses[pn] = { list, hip: P.hip ? toRootLocal(new THREE.Vector3(...P.hip).multiplyScalar(hipH)) : null }; }
  root.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = false; const mats = Array.isArray(o.material) ? o.material : [o.material]; for (const m of mats) { m.envMapIntensity = .9; if (m.alphaTest > 0) m.alphaTest = .45; } } });
  return { name, root, rest, clips, poses, rootName: rootBone.name, users: 0, last: 0 };
}

async function loadTemplate(name) {
  loading.add(name); const t0 = performance.now(); let t1 = 0, t2 = 0;
  try {
    const json = await fetch(DIR + name + '.gltf.json').then(r => { if (!r.ok) throw new Error(r.status); return r.json(); }); const made = [];
    for (const list of [json.buffers || [], json.images || []]) for (const it of list) if (it.uri && it.uri.startsWith('data:')) { it.uri = toBlobUrl(it.uri); made.push(it.uri); }
    t1 = performance.now(); const g = await loader.parseAsync(json, ''); setTimeout(() => made.forEach(u => URL.revokeObjectURL(u)), 4000);
    t2 = performance.now(); freePictures(g.scene); templates.set(name, prepTemplate(name, g)); times.push([Math.round(t1 - t0), Math.round(t2 - t1), Math.round(performance.now() - t2)]);
  } catch (e) { broken.add(name); console.warn('person failed', name, e); index = index.filter(m => m.n !== name); }
  loading.delete(name);
}

/* ---------- actors ---------- */
function makeActor(t) {
  const model = SkeletonUtils.clone(t.root), holder = new THREE.Group(), pivot = new THREE.Group(); pivot.add(model); holder.add(pivot); holder.visible = false; scene.add(holder);
  // what the camera checks before drawing somebody: a ball round the whole body (the packed geometry has its own tiny units, so
  // it is worked out from the model's size in centimetres; before, people vanished as soon as their feet were out of the picture)
  holder.updateMatrixWorld(true); model.traverse(o => { if (o.isSkinnedMesh) { const inv = o.matrixWorld.clone().invert(); o.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 92, 0).applyMatrix4(inv), 135 * inv.getMaxScaleOnAxis()); } });
  const mixer = new THREE.AnimationMixer(model), act = {}; for (const k in t.clips) act[k] = mixer.clipAction(t.clips[k]);
  for (const k of ['agreeAdd', 'headShakeAdd']) { act[k].blendMode = THREE.AdditiveAnimationBlendMode; act[k].setLoop(THREE.LoopOnce); }
  const bones = {}; model.traverse(o => { if (o.isBone) bones[o.name] = o; });
  const meshes = []; model.traverse(o => { if (o.isMesh) meshes.push(o); });
  return { t, holder, pivot, model, mixer, act, bones, meshes, hb: t.rest ? new Body(t.rest, bones, model) : null, chat: new Chat(), prop: {}, rootBone: bones[t.rootName], cur: null, ped: null, gestT: 2, poseW: 0, pose: null, lx: 0, ly: 0, spd: 0, sh: true };
}
function release(a) { if (a.ped) a.ped.actor = null; a.ped = null; a.holder.visible = false; hideProps(a); a.t.users--; a.t.last = G.T; }
const hideProps = a => { for (const k in a.prop) a.prop[k].visible = false; }, scrap = a => { scene.remove(a.holder); a.mixer.stopAllAction(); a.mixer.uncacheRoot(a.model); for (const o of a.meshes) if (o.isSkinnedMesh) o.skeleton.dispose(); for (const k in a.prop) scene.remove(a.prop[k]); };
function play(a, name, fade) { if (a.cur === name) return; const nx = a.act[name]; if (!nx) return; nx.reset(); nx.setEffectiveWeight(1); nx.play(); if (a.cur) nx.crossFadeFrom(a.act[a.cur], fade, false); a.cur = name; }

const SUMMER = /^(Sports|Female_Party|Female_Adult_(03|08|12|13|17)$|Male_Adult_(01|09|11|16)$)/;
const ROLE_POLICE = /^Police_/, ROLE_SEK = /^Police_(Male_02|Female_01)$/;   // the special unit wears helmets; street officers do not
// who is out depends on the hour: office workers by day, party clothes at night, joggers early and late
const WEIGHT = n => { const h = G.hour, day = h > 7 && h < 19, night = h > 21 || h < 4; let w = /^(Female_Adult|Male_Adult|Business|Sports|Female_Party)/.test(n) ? 1 : /^Fire/.test(n) ? .001 : /^Pilot_(Female|Male_03)/.test(n) ? .001 : /^Pilot/.test(n) ? .08 : /^Medical/.test(n) ? .12 : .3;
  if (/^Business/.test(n)) w *= day ? 1.4 : .3; if (/^Female_Party/.test(n)) w *= night ? 3 : .25; if (G.winter && SUMMER.test(n)) w *= .04;   // no shorts in the snow
  if (/^Sports/.test(n)) w *= (h > 6 && h < 10) || (h > 17 && h < 21) ? 1.6 : .7; if (/^(Construction|Gardener|Delivery|Chef|Wood)/.test(n)) w *= day ? 1 : .2; return w; };
function weighted(list) { let t = 0; for (const m of list) t += WEIGHT(m.n); let r = Math.random() * t; for (const m of list) { r -= WEIGHT(m.n); if (r <= 0) return m.n; } return list[list.length - 1].n; }
function pickModel(p) {
  // only bodies already in memory are handed out, so nobody waits; new faces stream in on the side
  if (p.pin) return templates.has(p.pin) ? p.pin : null;
  const ready = [...templates.values()].filter(t => !pinned.has(t.name) && (p.cop ? ROLE_POLICE.test(t.name) && ROLE_SEK.test(t.name) === !!p.swat : !ROLE_POLICE.test(t.name)) && (templates.size > 8 || t.users < 2));
  if (!ready.length) return null;
  // favour bodies nobody nearby is wearing, so twins are rare
  // friends walking together never share a body
  const mates = new Set(); for (const q of [p.lead, ...(p.lead ? p.lead.grp || [] : p.grp || [])]) if (q && q !== p && q.mdl) mates.add(q.mdl);
  let tot = 0; const w = ready.map(t => { const v = WEIGHT(t.name) / (1 + t.users * 3) * (mates.has(t.name) ? .02 : 1); tot += v; return v; }); let r = Math.random() * tot;
  for (let i = 0; i < ready.length; i++) { r -= w[i]; if (r <= 0) return ready[i].name; } return ready[0].name;
}
let rotateT = 0;
// the story's cast: these bodies load first, stay in memory while needed and are never worn by passers-by
const pinned = new Set(), broken = new Set();
export function pinModel(n) { if (n) pinned.add(n); }
export function unpinModels(keep) { for (const n of pinned) if (!keep || !keep.has(n)) pinned.delete(n); }
export const bodyComing = p => crowdReady && !!p.pin && !p.actor && !p.gone && !broken.has(p.pin);   // (still on the way: until then a simple stand-in is drawn)
// at the start three bodies load side by side, so real people replace the stand-ins sooner; after that one at a time
const parallel = () => templates.size < 6 || (G.cut && G.cut.wait > 0) ? 3 : 1;   // (and side by side again while a scene waits for them)
function pump(L) {
  for (const n of pinned) if (!templates.has(n) && !loading.has(n) && !broken.has(n)) { if (queue[0] !== n) { queue = queue.filter(q => q !== n); queue.unshift(n); } break; }
  if (queue.length || loading.size >= parallel()) return;
  const have = [...templates.keys(), ...loading], pol = have.filter(n => ROLE_POLICE.test(n) && !ROLE_SEK.test(n)).length;
  if (G.wanted >= 4 && have.filter(n => ROLE_SEK.test(n)).length < 2) { const c = index.filter(m => ROLE_SEK.test(m.n) && !have.includes(m.n)); if (c.length) { queue.push(c[0].n); return; } }
  const fresh = index.filter(m => !templates.has(m.n) && !loading.has(m.n) && !ROLE_POLICE.test(m.n));
  if (pol < 3) { const c = index.filter(m => ROLE_POLICE.test(m.n) && !ROLE_SEK.test(m.n) && !templates.has(m.n) && !loading.has(m.n)); if (c.length) { queue.push(weighted(c)); return; } }
  if (templates.size + loading.size < L.cache) { if (fresh.length) queue.push(weighted(fresh)); return; }
  // full: every so often swap the least used body for someone new
  if (G.T - rotateT > 20 && fresh.length) { const idle = [...templates.values()].filter(t => t.users <= 0 && !pinned.has(t.name) && !ROLE_POLICE.test(t.name)).sort((x, y) => x.last - y.last);
    if (idle.length) { rotateT = G.T; dropTemplate(idle[0]); queue.push(weighted(fresh)); } }
}
function dropTemplate(t) { for (let i = actors.length - 1; i >= 0; i--) if (actors[i].t === t) { if (actors[i].ped) release(actors[i]); scrap(actors[i]); actors.splice(i, 1); }
  t.root.traverse(o => { if (o.isMesh) { o.geometry.dispose(); for (const m of [].concat(o.material)) { if (m.map) m.map.dispose(); m.dispose(); } } }); templates.delete(t.name); }
const LIMITS = { low: { n: 8, r: 300, cache: 12 }, medium: { n: 16, r: 440, cache: PHONE ? 14 : 22 }, high: { n: 26, r: 580, cache: PHONE ? 18 : 36 } };

function applyPose(a, name, w) {
  const P = a.t.poses[name]; if (!P || w <= 0) return; const rootQ = a.model.getWorldQuaternion(new THREE.Quaternion()).invert(), pq = new THREE.Quaternion(), loc = new THREE.Quaternion();
  a.model.updateMatrixWorld(true);
  for (const it of P.list) { const b = a.bones[it.name]; b.parent.getWorldQuaternion(pq); pq.premultiply(rootQ); loc.copy(pq).invert().multiply(it.q); b.quaternion.slerp(loc, w); b.updateMatrixWorld(true); }
  if (P.hip && a.rootBone) a.rootBone.position.addScaledVector(P.hip, w);
}

// turn spine, neck and head toward what the person is looking at (yaw/pitch relative to the body, in radians)
const UP = new THREE.Vector3(0, 1, 0), _ax = new THREE.Vector3(), _qd = new THREE.Quaternion(), _qp = new THREE.Quaternion(), _qw = new THREE.Quaternion();
const LOOK = [['Bip01_Spine2', .18, 0], ['Bip01_Neck', .32, .4], ['Bip01_Head', .5, .6]];
function lookBones(a, yaw, pitch, face) {
  let acc = 0;
  for (const [n, fy, fp] of LOOK) { const b = a.bones[n]; if (!b) continue;
    const dy = yaw * fy; acc += dy; const L = face + acc; _qd.setFromAxisAngle(UP, -dy);
    if (fp) { _ax.set(-Math.sin(L), 0, Math.cos(L)); _qp.setFromAxisAngle(_ax, pitch * fp); _qd.premultiply(_qp); }
    b.parent.getWorldQuaternion(_qw); _qp.copy(_qw).invert().multiply(_qd).multiply(_qw); b.quaternion.premultiply(_qp); b.updateMatrixWorld(true); }
}

/* ---------- arms, hands and what they hold ---------- */
// an umbrella, built round its handle: eight panels, eight ribs, a hooked grip. +z is up the stick
let UMB = null;
function makeUmbrella() {
  if (!UMB) { const N = 8, P = [], I = []; P.push(0, 0, 9.9); for (let r = 1; r <= 4; r++) for (let k = 0; k < N * 2; k++) { const a = k / (N * 2) * Math.PI * 2, t = r / 4, rib = k % 2 === 0, R = 7.6 * Math.sin(t * 1.18) / Math.sin(1.18) * (rib ? 1 : .93), z = 9.9 - 3 * (1 - Math.cos(t * 1.18)) / (1 - Math.cos(1.18)) + (rib ? 0 : .34 * t); P.push(Math.cos(a) * R, Math.sin(a) * R, z); }
    const M2 = N * 2, id = (r, k) => 1 + (r - 1) * M2 + k % M2; for (let k = 0; k < M2; k++) { I.push(0, id(1, k), id(1, k + 1)); for (let r = 1; r < 4; r++) I.push(id(r, k), id(r + 1, k), id(r + 1, k + 1), id(r, k), id(r + 1, k + 1), id(r, k + 1)); }
    let c = new THREE.BufferGeometry(); c.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); c.setIndex(I); c = c.toNonIndexed(); c.computeVertexNormals();
    const hook = new THREE.TubeGeometry(new THREE.CatmullRomCurve3([new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, 0, -1.1), new THREE.Vector3(0, .12, -1.7), new THREE.Vector3(0, .62, -1.95), new THREE.Vector3(0, 1.05, -1.6)]), 16, .15, 7);
    UMB = { c, st: new THREE.CylinderGeometry(.06, .06, 9.6, 6).rotateX(Math.PI / 2).translate(0, 0, 5.4), h: hook, sm: new THREE.MeshStandardMaterial({ color: '#8d9298', roughness: .35, metalness: .7 }), hm: new THREE.MeshStandardMaterial({ color: '#2b1d14', roughness: .5 }) }; }
  const g = new THREE.Group(), can = new THREE.Mesh(UMB.c, new THREE.MeshStandardMaterial({ color: ['#b8433d', '#2b5f9e', '#d3a72e', '#17181b', '#17181b', '#8f5a74', '#2f7a70', '#5a5f66'][Math.random() * 8 | 0], roughness: .6, side: THREE.DoubleSide })); can.castShadow = true; g.add(can, new THREE.Mesh(UMB.st, UMB.sm), new THREE.Mesh(UMB.h, UMB.hm)); return g;
}
// a fan's flag: a pole of almost two metres and a cloth that ripples (two shapes taking turns)
let FLAG = null;
function makeFlag() {
  if (!FLAG) { const t = canvasTex(96, 60, x => { x.fillStyle = '#ffd400'; x.fillRect(0, 0, 96, 60); x.fillStyle = '#15171a'; x.fillRect(0, 20, 96, 20); }), cloth = k => { const g = new THREE.PlaneGeometry(14, 8.6, 12, 1), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const u = (p.getX(i) + 7) / 14; p.setXYZ(i, 0, u * 14, 18.6 + p.getY(i) - u * u * 1.6); p.setX(i, Math.sin(u * 7 + k) * 1.5 * u); } g.computeVertexNormals(); return g; };
    FLAG = { p: new THREE.CylinderGeometry(.14, .17, 28, 7).rotateX(Math.PI / 2).translate(0, 0, 9.4), c: [cloth(0), cloth(2.1), cloth(4.2)], pm: new THREE.MeshStandardMaterial({ color: '#c9b48a', roughness: .7 }), cm: new THREE.MeshStandardMaterial({ map: t, side: THREE.DoubleSide, roughness: .85 }) }; }
  const g = new THREE.Group(); g.add(new THREE.Mesh(FLAG.p, FLAG.pm)); g.userData.c = FLAG.c.map(q => { const m = new THREE.Mesh(q, FLAG.cm); m.castShadow = true; g.add(m); return m; }); return g;
}
// a church candle as long as a forearm, with or without a flame. The middle of the hands is at y 0
function makeCandle(lit) {
  const g = new THREE.Group(), wax = new THREE.MeshStandardMaterial({ color: '#f1e8d0', roughness: .55 }), b = new THREE.Mesh(new THREE.CylinderGeometry(.52, .52, 7.4, 16), wax), r = new THREE.Mesh(new THREE.CylinderGeometry(.56, .56, .7, 16), new THREE.MeshStandardMaterial({ color: '#b8283e', roughness: .5 })), w = new THREE.Mesh(new THREE.CylinderGeometry(.05, .05, .5, 5), new THREE.MeshStandardMaterial({ color: '#2b1d14' })); b.position.y = 1.5; r.position.y = 1.9; w.position.y = 5.4; b.castShadow = true; g.add(b, r, w);
  if (lit) { const f = new THREE.Mesh(new THREE.SphereGeometry(.3, 10, 8).scale(1, 2.3, 1), new THREE.MeshBasicMaterial({ color: '#ffd27a', toneMapped: false })), h = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: '#ffb04a', blending: THREE.AdditiveBlending, transparent: true, opacity: .55, depthWrite: false })); f.position.y = h.position.y = 6.1; h.scale.setScalar(5); g.add(f, h); g.userData.f = f; } return g;
}
const MAKE = { candle: () => makeCandle(false), candleL: () => makeCandle(true), flag: makeFlag, phone: makePhone, umb: makeUmbrella, pistol: () => makeArm('pistol'), smg: () => makeArm('smg') }, _mz = new THREE.Vector3();
const prop = (a, k) => { let o = a.prop[k]; if (!o) { o = a.prop[k] = MAKE[k](); scene.add(o); } return o; };
// id: the arm pose, ph: how far through it, h: { phone, umb, gun } what is in the hands, T: how fast the arms change over
function crowdArms(a, dt, id, ph, h, T, S) {
  const B = a.hb; hideProps(a); if (!B) return; const P = id && poseAt(id, ph);
  if (P) { a.armP = P; a.armK = id; a.armW = Math.min(1, a.armW + dt * (T < .1 ? 14 : 6)); } else a.armW = Math.max(0, a.armW - dt * 5); if (a.armW <= .01) { B.gk = { R: null, L: null }; return; }
  let Q = S ? beat(a.armP, S) : a.armP; if (a.ped.dog && P) Q = { ...Q, L: LEASH }; const w = a.armW, wS = w * w * (3 - 2 * w); B.start(); B.back(Q.S, wS); if (Q.H) B.nod(Q.H, wS);
  const umb = P && h.umb ? poseAt('umbrella', 0).R : null, key = a.armK + (umb ? '+u' : ''); B.side('R', umb || Q.R, wS); B.glide('R', key, dt, T);
  let m = null; if (h.gun) { m = prop(a, h.gun); B.grip('R', 'gun', 1); B.held('R', 'gun', m); m.visible = true; const k = 1 - (G.T - (a.ped.shotAt ?? -9)) / .12; if (k > 0) { m.rotateX(-.13 * k); m.position.addScaledVector(_mz.set(0, 0, 1).applyQuaternion(m.quaternion), -.45 * k); } } else if ((umb || h.flag) && w > .5) { const k = h.flag ? 'flag' : 'umb'; m = prop(a, k); B.held('R', 'umb', m); m.visible = !h.near; if (h.flag) { const n = Math.floor(G.T * 9 + a.ped.ph0) % 3; m.userData.c.forEach((q, i) => { q.visible = i === n; }); } m = null; }
  if (m && Q.sup) { const s2 = SECOND[h.gun]; B.join('L', m, s2.at, s2.f, s2.p, s2.g, s2.e, wS); } else B.side('L', Q.L, wS); B.glide('L', key, dt, T);
  if (m) { m.updateMatrixWorld(true); _mz.set(...MUZZLE[h.gun]).applyMatrix4(m.matrixWorld); const z = a.ped.muz || (a.ped.muz = {}); z.x = _mz.x; z.y = _mz.z; z.h = _mz.y; z.t = G.T; }
  if (h.phone && w > .55 && !umb) { const o = prop(a, 'phone'); B.phone('R', o); o.visible = a.holder.visible; }
}

// the hand that holds the dog's lead, and where it is (people.js draws the lead from there)
const LEASH = { at: [.32, -.58, .34], w: [.15, .75, .6], k: [-.3, -.55, .78], g: 'umb', e: [.5, -.7, -.5] };
let loadClock = 0;
export function updateCrowd(raw) {
  if (!crowdReady) return;
  const L = LIMITS[GQ.level] || LIMITS.medium, cp = camera.position;
  // stream bodies, also while on the title screen
  pump(L); loadClock += raw;
  if (queue.length && loading.size < parallel() && loadClock > (parallel() > 1 ? .05 : .35)) { loadClock = 0; loadTemplate(queue.shift()); }
  if (G.state === 'title') { for (const a of actors) if (a.ped) release(a); return; }
  // closest pedestrians get a real body
  const near = [];
  for (const p of G.peds) { if (p.gone || p.mode === 'car') { if (p.actor) release(p.actor); continue; } const d = Math.hypot(p.x - cp.x, p.y - cp.z); if (d < (p.pin ? Math.max(L.r, 800) : L.r)) near.push([p.extra ? d * .5 : p.pin ? d * .05 : d, p]); else if (p.actor) release(p.actor); }
  near.sort((x, y) => x[0] - y[0]); const keep = new Set(near.slice(0, L.n).map(x => x[1]));
  for (const a of actors) if (a.ped && !keep.has(a.ped)) release(a);
  for (const p of keep) {
    if (p.actor) continue; p.mdl = !p.pin && templates.has(p.mdl) && templates.get(p.mdl).users < 2 ? p.mdl : pickModel(p); if (p.mdl && !p.biz && /^Business/.test(p.mdl)) { p.biz = 1; p.hurry = Math.max(p.hurry || 0, .7); p.spd = Math.max(p.spd, 22); }
    const t = p.mdl && templates.get(p.mdl); if (!t) continue;
    let a = actors.find(x => !x.ped && x.t === t); if (!a) { if (actors.length >= L.n + 8) { const spare = actors.findIndex(x => !x.ped); if (spare >= 0) { scrap(actors[spare]); actors.splice(spare, 1); } } a = makeActor(t); actors.push(a); }
    a.ped = p; p.actor = a; t.users++; a.cur = null; a.lx = p.x; a.ly = p.y; a.spd = 0; a.poseW = 0; a.armW = 0; a.armP = null; a.legP = null; a.rest = undefined; a.gk = 0; if (a.hb) a.hb.gk = { R: null, L: null };
  }
  // over budget (quality lowered): forget unused bodies
  if (templates.size > L.cache) { const idle = [...templates.values()].filter(t => t.users <= 0 && !pinned.has(t.name)).sort((x, y) => x.last - y.last); for (const t of idle.slice(0, templates.size - L.cache)) dropTemplate(t); }
  // animate
  const dt = Math.min(.1, raw) * (G.ts || 1);
  for (const a of actors) { if (!a.ped) continue; const p = a.ped, gy = groundH(p.x, p.y), sc = UNIT * (p.sc || 1);
    if (p.vh || (p.cutHid && G.state === 'cut')) { a.holder.visible = false; hideProps(a); a.lx = p.x; a.ly = p.y; continue; }   // in the way of the scene's camera
    const mv = Math.hypot(p.x - a.lx, p.y - a.ly) / Math.max(dt, 1e-3); a.spd += (Math.min(mv, 400) - a.spd) * Math.min(1, dt * 6); a.lx = p.x; a.ly = p.y;
    const m = pedPoseMode(p); let clip = 'idle', pose = null, leg = null, ph = 0, lie = false, ts = 1;
    let walky = false;
    switch (m) {
      case 'walk': case 'cross': case 'return': case 'wander': case 'argueWalk': case 'textWalk': walky = true; clip = a.spd > 48 ? 'run' : 'walk'; ts = clip === 'run' ? THREE.MathUtils.clamp(a.spd / 58, .8, 1.8) : THREE.MathUtils.clamp(a.spd / 20, .6, 2); if (a.spd < 4) clip = 'idle', ts = 1; if (m === 'textWalk') pose = 'text'; break;
      case 'run': case 'jog': case 'cop': case 'dodge': clip = 'run'; ts = THREE.MathUtils.clamp((a.spd || 90) / 58, .8, 1.9); break;
      case 'sit': leg = 'sit'; pose = a.sitP === undefined ? (a.sitP = Math.random() < .3 ? 'text' : 'sit') : a.sitP; break;
      case 'lie': lie = true; ts = .15; leg = pose = 'lie'; break;
      case 'down': lie = true; ts = .15; leg = p.x * 7 % 2 > 1 ? 'limp2' : 'limp'; pose = 'limp'; break;
      case 'phone': case 'call': pose = 'phone'; break;
      case 'film': case 'photo': pose = 'film'; break;
      case 'cower': pose = leg = 'cower'; break;
      case 'crouch': pose = 'cover'; leg = 'crouch'; break;
      case 'punch': { if (p.swingT > (a.swL || 0) + .05) a.swN = (a.swN || 0) + 1; a.swL = p.swingT; pose = ['jab', 'cross', 'hook'][(a.swN || 0) % 3]; ph = Math.min(1, Math.max(0, 1 - p.swingT / .35)); break; }
      case 'fold': case 'guard': case 'fifth': case 'handsup': case 'text': case 'clap': case 'cheer': case 'shrug': case 'point': case 'wave': case 'eat': pose = m; break;
      case 'aim': pose = p.swat ? 'aimS' : 'aimP'; break;
      case 'argue': pose = 'argue'; break;
      case 'dance': clip = (p.ph || 0) % 2 > 1 ? 'samba' : 'dance'; break;
      default: clip = 'idle'; if ((m === 'wait' || m === 'idle') && p.txt > 0) pose = 'text';
    }
    if (p.mode === 'stumble' && p.hitBy !== 'rise') pose = 'shoved';
    if (pose === 'argue' || pose === 'clap' || pose === 'wave' || pose === 'cheer') { a.loop = (a.loop || Math.random()) + dt / (pose === 'argue' ? 3.6 : pose === 'clap' ? .42 : .8); ph = a.loop % 1; }
    const umb = G.rain > .3 && p.umb && !p.cop && (walky || m === 'wait' || m === 'idle') && !lie && clip !== 'run'; if (umb) pose = 'umbrella'; const flag = p.flag && !lie; if (flag) { pose = 'flag'; a.loop = (a.loop || Math.random()) + dt / 1.7; ph = a.loop % 1; }
    const both = p.hold && !lie && MAKE[p.hold]; if (both) pose = 'candle';
    // somebody with nothing to do stands the way people stand; somebody talking uses the hands
    const far = Math.hypot(p.x - cp.x, p.y - cp.z) > 330, still = !walky && clip === 'idle' && !lie && !leg; let bob = 0;
    if (!pose && still && !far && (m === 'chat' || m === 'talk' || m === 'vendor' || p.sayT > 0)) { const g = a.chat.step(dt, true, m === 'talk' && G.state === 'cut' && G.cut && G.cut.lines[G.cut.i] ? G.cut.lines[G.cut.i][1] : undefined); if (g) { pose = g; bob = a.chat.bob(); } } else a.chat.step(dt, false);
    if (!pose && still && !far && !(p.sayT > 0) && m !== 'talk') { if (a.rest === undefined || (a.restT -= dt) <= 0) { const L2 = p.cop ? REST.cop : /Female/.test(a.t.name) ? REST.f : REST.m; a.rest = L2[Math.random() * L2.length | 0]; a.restT = 5 + Math.random() * 12; } pose = a.rest; }
    if (a.cur === null) { a.sitP = undefined; play(a, clip, 0); a.act[clip].time = Math.random() * a.act[clip].getClip().duration; } else play(a, clip, .3);
    a.act[a.cur].timeScale = ts;
    const talky = m === 'chat' || m === 'talk' || m === 'vendor' || m === 'argue' || ((walky || m === 'idle' || m === 'wait') && p.sayT > 0);
    if (talky) { a.gestT -= dt; if (a.gestT <= 0) { a.gestT = (m === 'argue' ? .9 : 1.8) + Math.random() * 2; const g = a.act[Math.random() < (m === 'argue' ? .35 : .7) ? 'agreeAdd' : 'headShakeAdd']; g.reset(); g.setEffectiveWeight(m === 'argue' ? .9 : walky ? .4 : .6); g.play(); } }
    const sh = GQ.level !== 'low' && Math.hypot(p.x - cp.x, p.y - cp.z) < 280; if (sh !== a.sh) { a.sh = sh; for (const o of a.meshes) o.castShadow = sh; }
    a.holder.visible = G.state !== 'play' || Math.hypot(p.x - cp.x, p.y - cp.z, Math.max(0, Math.abs(cp.y - gy - 14) - 9)) > (G.eyesOn ? 5.5 : 13);   // nobody's head inside the camera
    a.holder.position.set(p.x, gy, p.y); a.holder.rotation.set(0, Math.PI / 2 - (p.ha ?? p.a), 0); a.holder.scale.setScalar(sc);
    a.pivot.rotation.x += ((lie ? -Math.PI / 2 : 0) - a.pivot.rotation.x) * Math.min(1, dt * 8); a.pivot.position.y = lie ? 12 : 0;
    // the mixer only writes a bone when its value changed since last frame, and the pose and look-at below are added on
    // top: a bone left alone kept last frame's extra turn and the next one on top (heads twisting up, arms swinging across,
    // then snapping back). Clearing the mixer's memory of the last frame makes it write every bone every frame
    { const k = a.mixer._accuIndex; for (const pm of a.mixer._bindings) { const s = pm.valueSize, o = k * s + s; pm.buffer.fill(NaN, o, o + s); } }
    a.mixer.update(dt);
    a.poseW += ((leg ? 1 : 0) - a.poseW) * Math.min(1, dt * (lie ? 5 : 6)); if (leg) a.legP = leg; if (a.legP && a.poseW > .01) applyPose(a, a.legP, a.poseW);
    if (!lie && p.lw > .02) { const k = pose === 'phone' || pose === 'text' ? .3 : 1; a.holder.updateMatrixWorld(true); lookBones(a, p.lyaw * p.lw * k, p.lpitch * p.lw * k, p.ha ?? p.a); }
    // officers carry their gun once they draw
    const armed = (p.cop || p.gun) && (p.aiming || (p.inCov && p.mode !== 'ko')) && !lie, gun = armed ? p.swat ? 'smg' : 'pistol' : null; if (armed && !(pose && poseAt(pose, 0).sup)) pose = p.swat ? 'lowS' : 'lowP';
    const dog = p.dog && p.dog.lead === p && !lie && clip !== 'run' && !far; if (dog && !pose) pose = 'lead';
    if (pose !== a.pose) { a.pose = pose; a.poseN = (a.poseN || 0) + 1; }
    crowdArms(a, dt, pose, ph, { phone: pose === 'phone' || pose === 'film' || pose === 'text', umb: umb && !flag, flag, near: Math.hypot(p.x - cp.x, p.y - cp.z, cp.y - gy - 20) < 26, gun }, /^(jab|cross|hook|shoved)$/.test(pose) ? .06 : pose === 'guard' || armed ? .16 : .3, bob);
    if (both && a.hb && a.armW > .4) { const l = a.bones.Bip01_L_Finger2, r = a.bones.Bip01_R_Finger2; if (l && r) { const o = prop(a, p.hold); l.getWorldPosition(o.position); r.getWorldPosition(_mz); o.position.add(_mz).multiplyScalar(.5); o.rotation.set(Math.sin(G.T * 1.3) * .02, 0, Math.cos(G.T * 1.1) * .02); if (o.userData.f) o.userData.f.scale.set(1, .9 + Math.sin(G.T * 11) * .12, 1); o.visible = a.holder.visible; } }
    if (dog && a.hb) { const h = a.bones.Bip01_L_Finger2; if (h) p.dog.hand = h.getWorldPosition(p.dog.hand || new THREE.Vector3()), p.dog.handT = G.T; }
  }
}
export function crowdStats() { return { actors: actors.filter(a => a.ped).length, pooled: actors.length, templates: templates.size, queue: queue.length, times: times.slice(-6) }; }
