// Port Solana: realistic Nova and Dex (rigged GLB models with retargeted motion-capture clips).
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { scene, blob, camera } from './gfx.js';
import { G, groundH } from './core.js';
import { makeArm } from './arms.js';

const SCALE = 13.6;              // world units per metre, matches the crowd and the old heroes
const FILES = [['assets/nova.gltf.json', 'assets/anim_nova.json'], ['assets/dex.gltf.json', 'assets/anim_dex.json']];
export const AV = [null, null];
// soft character light at night so the heroes read against dark streets (always in the scene, so shaders never recompile)
const fillL = new THREE.PointLight(0xffd9b8, 0, 75, 1); fillL.castShadow = false; scene.add(fillL);
export let avatarsReady = false;

/* ---------- fighting poses: bones pointed in body space (facing +Z, up +Y, the body's left is +X) ---------- */
const PV = (x, y, z) => new THREE.Vector3(x, y, z).normalize();
const GUARD = { RightArm: PV(-.32, -.58, .74), RightForeArm: PV(.22, .86, .45), LeftArm: PV(.32, -.58, .74), LeftForeArm: PV(-.22, .86, .45) };
const HOLD = { RightArm: PV(-.12, -.95, .2), RightForeArm: PV(-.05, -.55, .83) };
const KEYS = {
  punch: [[0, GUARD], [.3, { ...GUARD, RightArm: PV(-.04, .1, 1), RightForeArm: PV(.02, .1, 1) }], [.55, GUARD], [1, GUARD]],
  swing: [[0, HOLD], [.28, { RightArm: PV(-.78, .52, -.2), RightForeArm: PV(-.25, .92, -.3), LeftArm: PV(.15, -.85, .45), LeftForeArm: PV(-.35, .2, .9) }],
    [.5, { RightArm: PV(.35, -.05, .94), RightForeArm: PV(.75, -.3, .6), LeftArm: PV(.15, -.85, .45), LeftForeArm: PV(-.35, .2, .9) }], [1, HOLD]],
  stab: [[0, HOLD], [.25, { RightArm: PV(-.45, -.55, -.35), RightForeArm: PV(-.1, -.1, .99) }], [.45, { RightArm: PV(-.08, -.1, .99), RightForeArm: PV(0, 0, 1) }], [1, HOLD]],
  aimP: [[0, { RightArm: PV(-.1, .06, 1), RightForeArm: PV(-.02, .06, 1), RightHand: PV(0, .08, 1), LeftArm: PV(.32, -.05, .95), LeftForeArm: PV(-.62, .05, .78) }]],
  aimS: [[0, { RightArm: PV(-.32, -.38, .86), RightForeArm: PV(.3, .18, .94), RightHand: PV(.1, .1, 1), LeftArm: PV(.3, -.3, .9), LeftForeArm: PV(-.12, .12, .99) }]],
};
const ORDER = ['RightArm', 'RightForeArm', 'RightHand', 'LeftArm', 'LeftForeArm'];
function buildRig(model) {
  model.updateMatrixWorld(true); const inv = model.getWorldQuaternion(new THREE.Quaternion()).invert(), bones = {};
  model.traverse(o => { if (o.isBone) bones[o.name] = o; });
  const rest = {};
  for (const n of ORDER) { const b = bones[n]; if (!b) continue; const c = b.children.find(k => k.isBone); if (!c) continue;
    const d = c.getWorldPosition(new THREE.Vector3()).sub(b.getWorldPosition(new THREE.Vector3())).applyQuaternion(inv).normalize();
    rest[n] = { d, q: inv.clone().multiply(b.getWorldQuaternion(new THREE.Quaternion())) }; }
  const tq = (n, dir) => new THREE.Quaternion().setFromUnitVectors(rest[n].d, dir).multiply(rest[n].q);
  const keys = {}; for (const k in KEYS) keys[k] = KEYS[k].map(([t, dirs]) => { const m = {}; for (const n of ORDER) if (dirs[n] && rest[n]) m[n] = tq(n, dirs[n]); return [t, m]; });
  return { bones, keys };
}
const _q = new THREE.Quaternion(), _pq = new THREE.Quaternion(), _rq = new THREE.Quaternion(), _a = new THREE.Vector3(), _b = new THREE.Vector3();
// blend the arms toward a fighting pose; ph runs 0..1 through the keyframes
function applyAct(a, act) {
  const K = a.rig.keys[act.pose]; if (!K || act.w <= .01) return;
  let i = 0; while (i < K.length - 1 && act.ph > K[i + 1][0]) i++; const k0 = K[i], k1 = K[Math.min(i + 1, K.length - 1)], f = k1 === k0 ? 0 : THREE.MathUtils.smoothstep(act.ph, k0[0], k1[0]);
  a.model.updateMatrixWorld(true); a.model.getWorldQuaternion(_rq).invert();
  for (const n of ORDER) { const q0 = k0[1][n], q1 = k1[1][n]; if (!q0 && !q1) continue; const b = a.rig.bones[n];
    _q.copy(q0 || q1); if (q0 && q1) _q.slerp(q1, f);
    b.parent.getWorldQuaternion(_pq); _pq.premultiply(_rq); _pq.invert().multiply(_q); b.quaternion.slerp(_pq, act.w); b.updateMatrixWorld(true); }
}
// the equipment in the right hand: guns point where you aim, melee follows the forearm
function holdArm(a, act, ang) {
  for (const id in a.arms) a.arms[id].visible = false; if (!act || !act.wpn || act.wpn === 'fist') return;
  let m = a.arms[act.wpn]; if (m === undefined) { m = a.arms[act.wpn] = makeArm(act.wpn); if (m) scene.add(m); } if (!m) return;
  const hand = a.rig.bones.RightHand, fore = a.rig.bones.RightForeArm; if (!hand || !fore) return; m.visible = true;
  hand.getWorldPosition(_a); m.position.copy(_a);
  if (act.gun) { _b.set(Math.cos(ang), act.w > .5 ? 0 : -1.4, Math.sin(ang)).normalize(); }
  else { fore.getWorldPosition(_b); _b.subVectors(_a, _b).normalize(); _b.y += .35; _b.normalize(); }
  m.lookAt(_a.x + _b.x, _a.y + _b.y, _a.z + _b.z);
}

function b64(s) { const bin = atob(s), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u.buffer; }
function decodeClips(list) {
  return list.map(c => {
    const times = new Float32Array(c.n); for (let i = 0; i < c.n; i++) times[i] = Math.min(c.dur, i / c.fps);
    const q = new Int16Array(b64(c.q)), per = c.n * 4, tracks = [];
    c.bones.forEach((b, k) => { const v = new Float32Array(per); for (let i = 0; i < per; i++) v[i] = q[k * per + i] / 32767; tracks.push(new THREE.QuaternionKeyframeTrack(b + '.quaternion', times, v)); });
    for (const b in c.c) tracks.push(new THREE.QuaternionKeyframeTrack(b + '.quaternion', [0], c.c[b]));
    const hp = new Int16Array(b64(c.hp)), hv = new Float32Array(hp.length); for (let i = 0; i < hp.length; i++) hv[i] = hp[i] / 10000;
    tracks.push(new THREE.VectorKeyframeTrack('Hips.position', times, hv));
    return new THREE.AnimationClip(c.name, c.dur, tracks);
  });
}

// The page may not fetch data: URLs, so embedded buffers and images become blob: URLs before parsing.
function toBlobUrl(uri) { const c = uri.indexOf(','), mime = uri.slice(5, uri.indexOf(';')) || 'application/octet-stream', bytes = new Uint8Array(b64(uri.slice(c + 1))); return URL.createObjectURL(new Blob([bytes], { type: mime })); }
async function loadModel(url) {
  const r = await fetch(url); if (!r.ok) throw new Error('model ' + r.status); const json = await r.json(), made = [];
  for (const list of [json.buffers || [], json.images || []]) for (const it of list) if (it.uri && it.uri.startsWith('data:')) { it.uri = toBlobUrl(it.uri); made.push(it.uri); }
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  try { return await loader.parseAsync(json, ''); } finally { setTimeout(() => made.forEach(u => URL.revokeObjectURL(u)), 4000); }
}
async function loadOne(i) {
  const [g, clipsRaw] = await Promise.all([loadModel(FILES[i][0]), fetch(FILES[i][1]).then(r => { if (!r.ok) throw new Error('anim ' + r.status); return r.json(); })]);
  const model = g.scene, root = new THREE.Group(), body = new THREE.Group(); body.add(model); root.add(body); root.scale.setScalar(SCALE); root.visible = false;
  const faces = [];
  model.traverse(o => {
    if (!o.isMesh) return; o.castShadow = true; o.receiveShadow = false; o.frustumCulled = false;
    const m = o.material, n = m.name || '';
    if (/AvatarHead|AvatarBody/.test(n)) { m.roughness = .58; m.metalness = 0; }
    else if (/Eyeball/.test(n)) { m.roughness = .08; }
    else if (/outfit/.test(n)) { m.roughness = .88; }
    else if (/Teeth/.test(n)) { m.roughness = .35; }
    if (o.morphTargetDictionary) faces.push(o);
  });
  scene.add(root);
  const mixer = new THREE.AnimationMixer(model), clips = {}; for (const c of decodeClips(clipsRaw)) clips[c.name] = c;
  const act = {}; for (const k of ['idle', 'walk', 'run', 'dance']) { act[k] = mixer.clipAction(clips[k]); act[k].enabled = true; }
  const add = {}; for (const k of ['agree', 'headShake']) { const c = THREE.AnimationUtils.makeClipAdditive(clips[k].clone()); add[k] = mixer.clipAction(c); add[k].blendMode = THREE.AdditiveAnimationBlendMode; add[k].setLoop(THREE.LoopOnce); add[k].clampWhenFinished = false; }
  act.idle.play();
  const rig = buildRig(model);
  return { root, body, model, mixer, act, add, rig, arms: {}, cur: 'idle', faces, blinkT: 1 + Math.random() * 3, blink: 0, talkT: 0, gestT: 2, lastT: performance.now(), mode: 'idle', jaw: 0 };
}

export async function loadAvatars() {
  try { const r = await Promise.all([loadOne(0), loadOne(1)]); AV[0] = r[0]; AV[1] = r[1]; avatarsReady = true; return true; }
  catch (e) { console.warn('Avatars not loaded, using built-in heroes', e); return false; }
}

function setMorph(a, name, v) { for (const f of a.faces) { const k = f.morphTargetDictionary[name]; if (k !== undefined) f.morphTargetInfluences[k] = v; } }
function fade(a, to, dur) { if (a.cur === to) return; const from = a.act[a.cur], nx = a.act[to]; nx.reset(); nx.setEffectiveWeight(1); nx.play(); if (from) nx.crossFadeFrom(from, dur, false); a.cur = to; }

export function hideAvatars() { for (const a of AV) if (a) { a.root.visible = false; for (const id in a.arms) if (a.arms[id]) a.arms[id].visible = false; } }
// i: 0 nova, 1 dex. mode: idle, walk, run, talk, down, dance. speed in units/s (for stride sync)
export function poseAvatar(i, x, y, ang, mode, speed, fight) {
  const a = AV[i]; if (!a) return; const now = performance.now(), dt = Math.min(.1, (now - a.lastT) / 1000); a.lastT = now;
  const gy = groundH(x, y); a.root.visible = true; a.root.position.set(x, gy, y); a.root.rotation.set(0, Math.PI / 2 - ang, 0);
  const down = mode === 'down'; a.body.rotation.x = THREE.MathUtils.lerp(a.body.rotation.x, down ? -Math.PI / 2 : 0, Math.min(1, dt * 10)); a.body.position.y = down ? .12 : 0;
  const mv = mode === 'walk' || mode === 'run', base = mv ? ((speed || 72) < 40 ? 'walk' : 'run') : mode === 'dance' ? 'dance' : 'idle';
  fade(a, base, base === 'dance' ? .5 : .22);
  if (base === 'walk') a.act.walk.timeScale = THREE.MathUtils.clamp((speed || 20) / 20, .7, 1.8);
  if (base === 'run') a.act.run.timeScale = THREE.MathUtils.clamp((speed || 72) / 58, .8, 1.9);
  a.act.idle.timeScale = down ? .2 : 1;
  // talking: nods and head shakes on top of idle, plus lip movement
  const talking = mode === 'talk';
  if (talking) { a.gestT -= dt; if (a.gestT <= 0) { a.gestT = 1.6 + Math.random() * 2.2; const g = Math.random() < .7 ? a.add.agree : a.add.headShake; g.reset(); g.setEffectiveWeight(.55); g.play(); } a.talkT += dt; }
  const jt = talking ? Math.max(0, Math.sin(a.talkT * 11.5) * .6 + Math.sin(a.talkT * 4.3) * .35) * .38 : 0; a.jaw += (jt - a.jaw) * Math.min(1, dt * 18);
  setMorph(a, 'jawOpen', a.jaw); setMorph(a, 'mouthFunnel', a.jaw * .35);
  // blinking and a hint of a smile
  a.blinkT -= dt; if (a.blinkT <= 0) { a.blink = .14; a.blinkT = 2 + Math.random() * 4; } let bv = 0; if (a.blink > 0) { a.blink -= dt; bv = Math.sin((1 - a.blink / .14) * Math.PI); }
  setMorph(a, 'eyeBlinkLeft', down ? 1 : bv); setMorph(a, 'eyeBlinkRight', down ? 1 : bv);
  setMorph(a, 'mouthSmileLeft', i === 0 ? .28 : .18); setMorph(a, 'mouthSmileRight', i === 0 ? .12 : .18);
  if (i === G.ci || G.state === 'cut') { const dx = camera.position.x - x, dz = camera.position.z - y, d = Math.hypot(dx, dz) || 1; fillL.position.set(x + dx / d * 14, gy + 24, y + dz / d * 14); fillL.intensity = ((G.night || 0) * 1.1 + (G.rain || 0) * .3) * 20; }
  a.mixer.update(dt * (G.ts || 1));
  if (fight && !down) applyAct(a, fight); holdArm(a, down ? null : fight, ang);
  if (!down) blob(x, y, gy, 11, 11, 0);
}
