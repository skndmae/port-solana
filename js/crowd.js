// Port Solana: realistic pedestrians (Microsoft Rocketbox avatars, MIT license) streamed in near the camera.
// Motion capture is stored once as skeleton-independent world rotations and fitted to each body when it loads.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { scene, camera, GQ } from './gfx.js';
import { G, groundH, dist } from './core.js';
import { pedPoseMode } from './people.js';
import { makeArm } from './arms.js';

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

// poses made by pointing bones in a direction (model space: facing +Z, up +Y, the body's left is +X)
const V = (x, y, z) => new THREE.Vector3(x, y, z).normalize();
const POSES = {
  sit: { hip: [0, -.4, -.06], dirs: { LeftUpLeg: V(.12, -.05, 1), RightUpLeg: V(-.12, -.05, 1), LeftLeg: V(0, -1, .08), RightLeg: V(0, -1, .08),
    LeftArm: V(.25, -.9, .35), RightArm: V(-.25, -.9, .35), LeftForeArm: V(.05, -.4, .92), RightForeArm: V(-.05, -.4, .92), LeftHand: V(.05, -.4, .92), RightHand: V(-.05, -.4, .92) } },
  phone: { dirs: { RightArm: V(-.35, -.8, .45), RightForeArm: V(.42, .85, -.28), RightHand: V(.3, .9, -.3), LeftArm: V(.18, -.98, .05), LeftForeArm: V(.12, -.95, .28) } },
  film: { dirs: { LeftArm: V(.35, -.5, .8), RightArm: V(-.35, -.5, .8), LeftForeArm: V(-.3, .3, .9), RightForeArm: V(.3, .3, .9), LeftHand: V(-.3, .3, .9), RightHand: V(.3, .3, .9) } },
  argue: { dirs: { LeftArm: V(.6, -.55, .55), RightArm: V(-.6, -.55, .55), LeftForeArm: V(-.1, .15, 1), RightForeArm: V(.1, .15, 1) } },
  // both hands on a phone at chest height (texting while walking or waiting)
  text: { dirs: { RightArm: V(-.15, -.9, .38), RightForeArm: V(.5, .45, .74), RightHand: V(.45, .3, .84), LeftArm: V(.15, -.9, .38), LeftForeArm: V(-.5, .45, .74), LeftHand: V(-.45, .3, .84) } },
  // crouched, arms shielding the head
  cower: { hip: [0, -.38, -.1], dirs: { LeftUpLeg: V(.15, -.45, .88), RightUpLeg: V(-.15, -.45, .88), LeftLeg: V(.03, -.8, -.6), RightLeg: V(-.03, -.8, -.6),
    Spine: V(0, .92, .4), Spine1: V(0, .85, .53), Spine2: V(0, .8, .6), LeftArm: V(.3, .2, .93), RightArm: V(-.3, .2, .93), LeftForeArm: V(-.7, .55, .45), RightForeArm: V(.7, .6, .4), LeftHand: V(-.5, .6, .6), RightHand: V(.5, .6, .6) } },
  // crouched behind cover, gun held low
  crouch: { hip: [0, -.36, -.08], dirs: { LeftUpLeg: V(.15, -.45, .88), RightUpLeg: V(-.15, -.45, .88), LeftLeg: V(.03, -.8, -.6), RightLeg: V(-.03, -.8, -.6),
    Spine: V(0, .95, .3), Spine1: V(0, .92, .38), Spine2: V(0, .9, .42), LeftArm: V(.3, -.55, .78), RightArm: V(-.3, -.55, .78), LeftForeArm: V(-.2, .2, .96), RightForeArm: V(.2, .2, .96) } },
  // fists up, a right jab, hands raised, a two-handed pistol aim
  guard: { dirs: { LeftArm: V(.3, -.6, .7), RightArm: V(-.3, -.6, .7), LeftForeArm: V(-.25, .85, .45), RightForeArm: V(.25, .85, .45) } },
  punch: { dirs: { LeftArm: V(.3, -.6, .7), LeftForeArm: V(-.25, .85, .45), RightArm: V(-.08, .06, 1), RightForeArm: V(0, .06, 1) } },
  handsup: { dirs: { LeftArm: V(.6, .72, .15), RightArm: V(-.6, .72, .15), LeftForeArm: V(.08, 1, .05), RightForeArm: V(-.08, 1, .05) } },
  aim: { dirs: { RightArm: V(-.12, .05, 1), RightForeArm: V(-.02, .05, 1), RightHand: V(0, .05, 1), LeftArm: V(.3, 0, .95), LeftForeArm: V(-.6, .05, .8) } },
  // holding an umbrella handle in front of the shoulder
  umbrella: { dirs: { RightArm: V(-.22, -.75, .62), RightForeArm: V(.1, .9, .42), RightHand: V(.1, .95, .3) } },
  // arms folded
  fold: { dirs: { LeftArm: V(.2, -.92, .3), RightArm: V(-.2, -.92, .3), LeftForeArm: V(-.9, .15, .42), RightForeArm: V(.9, .22, .48), LeftHand: V(-.8, .1, .3), RightHand: V(.8, .15, .35) } },
};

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
  return { name, root, clips, poses, rootName: rootBone.name, users: 0, last: 0 };
}

async function loadTemplate(name) {
  loading.add(name); const t0 = performance.now(); let t1 = 0, t2 = 0;
  try {
    const json = await fetch(DIR + name + '.gltf.json').then(r => { if (!r.ok) throw new Error(r.status); return r.json(); }); const made = [];
    for (const list of [json.buffers || [], json.images || []]) for (const it of list) if (it.uri && it.uri.startsWith('data:')) { it.uri = toBlobUrl(it.uri); made.push(it.uri); }
    t1 = performance.now(); const g = await loader.parseAsync(json, ''); setTimeout(() => made.forEach(u => URL.revokeObjectURL(u)), 4000);
    t2 = performance.now(); templates.set(name, prepTemplate(name, g)); times.push([Math.round(t1 - t0), Math.round(t2 - t1), Math.round(performance.now() - t2)]);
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
  return { t, holder, pivot, model, mixer, act, bones, meshes, rootBone: bones[t.rootName], cur: null, ped: null, gestT: 2, poseW: 0, pose: null, lx: 0, ly: 0, spd: 0, sh: true };
}
function release(a) { if (a.ped) a.ped.actor = null; a.ped = null; a.holder.visible = false; if (a.gun) a.gun.visible = false; if (a.umb) a.umb.visible = false; a.t.users--; a.t.last = G.T; }
function play(a, name, fade) { if (a.cur === name) return; const nx = a.act[name]; if (!nx) return; nx.reset(); nx.setEffectiveWeight(1); nx.play(); if (a.cur) nx.crossFadeFrom(a.act[a.cur], fade, false); a.cur = name; }

const ROLE_POLICE = /^Police_/;
// who is out depends on the hour: office workers by day, party clothes at night, joggers early and late
const WEIGHT = n => { const h = G.hour, day = h > 7 && h < 19, night = h > 21 || h < 4; let w = /^(Female_Adult|Male_Adult|Business|Sports|Female_Party)/.test(n) ? 1 : /^(Fire|Military|Pilot)/.test(n) ? .12 : .3;
  if (/^Business/.test(n)) w *= day ? 1.4 : .3; if (/^Female_Party/.test(n)) w *= night ? 3 : .25; if (/^Sports/.test(n)) w *= (h > 6 && h < 10) || (h > 17 && h < 21) ? 1.6 : .7; if (/^(Construction|Gardener|Delivery|Chef|Wood)/.test(n)) w *= day ? 1 : .2; return w; };
function weighted(list) { let t = 0; for (const m of list) t += WEIGHT(m.n); let r = Math.random() * t; for (const m of list) { r -= WEIGHT(m.n); if (r <= 0) return m.n; } return list[list.length - 1].n; }
function pickModel(p) {
  // only bodies already in memory are handed out, so nobody waits; new faces stream in on the side
  if (p.pin) return templates.has(p.pin) ? p.pin : null;
  const ready = [...templates.values()].filter(t => !pinned.has(t.name) && (p.cop ? ROLE_POLICE.test(t.name) : !ROLE_POLICE.test(t.name)) && (templates.size > 8 || t.users < 2));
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
export const modelReady = n => templates.has(n);
// at the start three bodies load side by side, so real people replace the stand-ins sooner; after that one at a time
const parallel = () => templates.size < 6 ? 3 : 1;
function pump(L) {
  for (const n of pinned) if (!templates.has(n) && !loading.has(n) && !broken.has(n)) { if (queue[0] !== n) { queue = queue.filter(q => q !== n); queue.unshift(n); } break; }
  if (queue.length || loading.size >= parallel()) return;
  const pol = [...templates.keys(), ...loading].filter(n => ROLE_POLICE.test(n)).length;
  const fresh = index.filter(m => !templates.has(m.n) && !loading.has(m.n) && !ROLE_POLICE.test(m.n));
  if (pol < 2) { const c = index.filter(m => ROLE_POLICE.test(m.n) && !templates.has(m.n) && !loading.has(m.n)); if (c.length) { queue.push(weighted(c)); return; } }
  if (templates.size + loading.size < L.cache) { if (fresh.length) queue.push(weighted(fresh)); return; }
  // full: every so often swap the least used body for someone new
  if (G.T - rotateT > 20 && fresh.length) { const idle = [...templates.values()].filter(t => t.users <= 0 && !pinned.has(t.name) && !ROLE_POLICE.test(t.name)).sort((x, y) => x.last - y.last);
    if (idle.length) { rotateT = G.T; dropTemplate(idle[0]); queue.push(weighted(fresh)); } }
}
function dropTemplate(t) { for (let i = actors.length - 1; i >= 0; i--) if (actors[i].t === t) { if (actors[i].ped) release(actors[i]); scene.remove(actors[i].holder); if (actors[i].gun) scene.remove(actors[i].gun); if (actors[i].umb) scene.remove(actors[i].umb); actors.splice(i, 1); }
  t.root.traverse(o => { if (o.isMesh) { o.geometry.dispose(); for (const m of [].concat(o.material)) { if (m.map) m.map.dispose(); m.dispose(); } } }); templates.delete(t.name); }
const LIMITS = { low: { n: 8, r: 300, cache: 12 }, medium: { n: 16, r: 440, cache: 22 }, high: { n: 26, r: 580, cache: 36 } };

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
    let a = actors.find(x => !x.ped && x.t === t); if (!a) { if (actors.length >= L.n + 8) { const spare = actors.findIndex(x => !x.ped); if (spare >= 0) { const s = actors[spare]; scene.remove(s.holder); if (s.gun) scene.remove(s.gun); if (s.umb) scene.remove(s.umb); actors.splice(spare, 1); } } a = makeActor(t); actors.push(a); }
    a.ped = p; p.actor = a; t.users++; a.cur = null; a.lx = p.x; a.ly = p.y; a.spd = 0; a.poseW = 0;
  }
  // over budget (quality lowered): forget unused bodies
  if (templates.size > L.cache) { const idle = [...templates.values()].filter(t => t.users <= 0 && !pinned.has(t.name)).sort((x, y) => x.last - y.last); for (const t of idle.slice(0, templates.size - L.cache)) dropTemplate(t); }
  // animate
  const dt = Math.min(.1, raw) * (G.ts || 1);
  for (const a of actors) { if (!a.ped) continue; const p = a.ped, gy = groundH(p.x, p.y), sc = UNIT * (p.sc || 1);
    const mv = Math.hypot(p.x - a.lx, p.y - a.ly) / Math.max(dt, 1e-3); a.spd += (Math.min(mv, 400) - a.spd) * Math.min(1, dt * 6); a.lx = p.x; a.ly = p.y;
    const m = pedPoseMode(p); let clip = 'idle', pose = null, lie = false, ts = 1;
    let walky = false;
    switch (m) {
      case 'walk': case 'cross': case 'return': case 'wander': case 'argueWalk': case 'textWalk': walky = true; clip = a.spd > 48 ? 'run' : 'walk'; ts = clip === 'run' ? THREE.MathUtils.clamp(a.spd / 58, .8, 1.8) : THREE.MathUtils.clamp(a.spd / 20, .6, 2); if (a.spd < 4) clip = 'idle', ts = 1; if (m === 'textWalk') pose = 'text'; break;
      case 'run': case 'jog': case 'cop': case 'dodge': clip = 'run'; ts = THREE.MathUtils.clamp((a.spd || 90) / 58, .8, 1.9); break;
      case 'sit': pose = 'sit'; break;
      case 'lie': case 'down': lie = true; ts = .15; break;
      case 'phone': case 'call': pose = 'phone'; break;
      case 'film': case 'photo': pose = 'film'; break;
      case 'cower': pose = 'cower'; break;
      case 'crouch': pose = 'crouch'; break;
      case 'fold': pose = 'fold'; break;
      case 'guard': pose = 'guard'; break;
      case 'punch': pose = 'punch'; break;
      case 'handsup': pose = 'handsup'; break;
      case 'aim': pose = 'aim'; break;
      case 'argue': pose = 'argue'; break;
      case 'dance': clip = (p.ph || 0) % 2 > 1 ? 'samba' : 'dance'; break;
      default: clip = 'idle'; if ((m === 'wait' || m === 'idle') && p.txt > 0) pose = 'text';
    }
    const umb = G.rain > .3 && p.umb && !p.cop && (walky || m === 'wait' || m === 'idle') && !lie && clip !== 'run'; if (umb) pose = 'umbrella';
    if (a.cur === null) { play(a, clip, 0); a.act[clip].time = Math.random() * a.act[clip].getClip().duration; } else play(a, clip, .3);
    a.act[a.cur].timeScale = ts;
    const talky = m === 'chat' || m === 'talk' || m === 'vendor' || m === 'argue' || ((walky || m === 'idle' || m === 'wait') && p.sayT > 0 && !pose);
    if (talky) { a.gestT -= dt; if (a.gestT <= 0) { a.gestT = (m === 'argue' ? .9 : 1.8) + Math.random() * 2; const g = a.act[Math.random() < (m === 'argue' ? .35 : .7) ? 'agreeAdd' : 'headShakeAdd']; g.reset(); g.setEffectiveWeight(m === 'argue' ? .9 : walky ? .4 : .6); g.play(); } }
    const sh = GQ.level !== 'low' && Math.hypot(p.x - cp.x, p.y - cp.z) < 280; if (sh !== a.sh) { a.sh = sh; for (const o of a.meshes) o.castShadow = sh; }
    a.holder.visible = true; a.holder.position.set(p.x, gy, p.y); a.holder.rotation.set(0, Math.PI / 2 - (p.ha ?? p.a), 0); a.holder.scale.setScalar(sc);
    a.pivot.rotation.x += ((lie ? -Math.PI / 2 : 0) - a.pivot.rotation.x) * Math.min(1, dt * 8); a.pivot.position.y = lie ? 12 : 0;
    // the mixer only writes a bone when its value changed since last frame, and the pose and look-at below are added on
    // top: a bone left alone kept last frame's extra turn and the next one on top (heads twisting up, arms swinging across,
    // then snapping back). Clearing the mixer's memory of the last frame makes it write every bone every frame
    { const k = a.mixer._accuIndex; for (const pm of a.mixer._bindings) { const s = pm.valueSize, o = k * s + s; pm.buffer.fill(NaN, o, o + s); } }
    a.mixer.update(dt);
    a.poseW += ((pose ? 1 : 0) - a.poseW) * Math.min(1, dt * 6); if (pose) a.pose = pose; if (a.pose && a.poseW > .01) applyPose(a, a.pose, a.poseW);
    if (!lie && p.lw > .02) { a.holder.updateMatrixWorld(true); lookBones(a, p.lyaw * p.lw, p.lpitch * p.lw, p.ha ?? p.a); }
    // umbrellas in the rain
    if (umb && !a.umb) { const g = new THREE.Group(), col = new THREE.Color(['#ff5f57', '#2f80ed', '#ffd23f', '#111111', '#ff7eb6', '#1f9e8f'][Math.random() * 6 | 0]);
      const can = new THREE.Mesh(new THREE.ConeGeometry(8.5, 3, 14, 1, true), new THREE.MeshStandardMaterial({ color: col, roughness: .55, side: THREE.DoubleSide })); can.position.y = 11.5; can.castShadow = true;
      const st = new THREE.Mesh(new THREE.CylinderGeometry(.16, .16, 12, 5).translate(0, 5.5, 0), new THREE.MeshStandardMaterial({ color: '#2a2a2a', roughness: .5 })); g.add(can, st); a.umb = g; scene.add(g); }
    if (a.umb) { a.umb.visible = umb; if (umb) { const h = a.bones.Bip01_R_Hand; if (h) h.getWorldPosition(a.umb.position); } }
    // officers carry a pistol once they draw
    const armed = (p.cop || p.gun) && (p.aiming || (p.inCov && p.mode !== 'ko')) && !lie; if (armed && !a.gun) { a.gun = makeArm('pistol'); scene.add(a.gun); }
    if (a.gun) { a.gun.visible = armed; if (armed) { const h = a.bones.Bip01_R_Hand; if (h) { h.getWorldPosition(a.gun.position); a.gun.scale.setScalar(1); const ha = p.ha ?? p.a; a.gun.lookAt(a.gun.position.x + Math.cos(ha), a.gun.position.y, a.gun.position.z + Math.sin(ha)); } } }
  }
}
export function crowdStats() { return { actors: actors.filter(a => a.ped).length, pooled: actors.length, templates: templates.size, queue: queue.length, times: times.slice(-6) }; }
