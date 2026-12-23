// Port Solana: realistic Nova and Dex (rigged GLB models with retargeted motion-capture clips).
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { scene, blob, camera } from './gfx.js';
import { G, groundH } from './core.js';
import { makeArm } from './arms.js';

const SCALE = 13.6;              // world units per metre, matches the crowd and the old heroes
// 0 Nova, 1 Dex (the heroes), 2 Mae (the boss at the Coral Club), 3 Pia (the cookie angel), 4 Juan Faraz (a villain). Same rig, so they borrow Nova's moves
const FILES = [['assets/nova.gltf.json', 'assets/anim_nova.json'], ['assets/dex.gltf.json', 'assets/anim_dex.json'], ['assets/mae.gltf.json', 'assets/anim_nova.json'], ['assets/pia.gltf.json', 'assets/anim_nova.json'], ['assets/juan.gltf.json', 'assets/anim_nova.json']];
export const AV = [null, null, null, null, null];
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
  handsup: [[0, { RightArm: PV(-.5, .85, .12), RightForeArm: PV(-.08, 1, .06), LeftArm: PV(.5, .85, .12), LeftForeArm: PV(.08, 1, .06) }]],
  holdR: [[0, { RightArm: PV(-.28, -.93, .2), RightForeArm: PV(-.3, -.86, .42) }]],
  holdL: [[0, { LeftArm: PV(.28, -.93, .2), LeftForeArm: PV(.3, -.86, .42) }]],
  high5: [[0, { RightArm: PV(-.35, .9, .25), RightForeArm: PV(-.05, 1, .1) }]],
  aimS: [[0, { RightArm: PV(-.32, -.38, .86), RightForeArm: PV(.3, .18, .94), RightHand: PV(.1, .1, 1), LeftArm: PV(.3, -.3, .9), LeftForeArm: PV(-.12, .12, .99) }]],
  // moves (B): looping ones run ph 0..1 over and over
  wave: [[0, { RightArm: PV(-.62, .74, .2), RightForeArm: PV(-.42, .9, .12) }], [.5, { RightArm: PV(-.62, .74, .2), RightForeArm: PV(.3, .94, .14) }], [1, { RightArm: PV(-.62, .74, .2), RightForeArm: PV(-.42, .9, .12) }]],
  cheer: [[0, { RightArm: PV(-.38, .92, .1), RightForeArm: PV(-.12, .99, .05), LeftArm: PV(.38, .92, .1), LeftForeArm: PV(.12, .99, .05), Spine1: PV(0, 1, -.08) }],
    [.5, { RightArm: PV(-.62, .62, .3), RightForeArm: PV(-.2, .96, .2), LeftArm: PV(.62, .62, .3), LeftForeArm: PV(.2, .96, .2), Spine1: PV(0, 1, .02) }],
    [1, { RightArm: PV(-.38, .92, .1), RightForeArm: PV(-.12, .99, .05), LeftArm: PV(.38, .92, .1), LeftForeArm: PV(.12, .99, .05), Spine1: PV(0, 1, -.08) }]],
  clap: [[0, { RightArm: PV(-.32, -.62, .72), RightForeArm: PV(-.2, .3, .93), LeftArm: PV(.32, -.62, .72), LeftForeArm: PV(.2, .3, .93) }],
    [.5, { RightArm: PV(-.26, -.64, .72), RightForeArm: PV(.5, .28, .82), LeftArm: PV(.26, -.64, .72), LeftForeArm: PV(-.5, .28, .82) }],
    [1, { RightArm: PV(-.32, -.62, .72), RightForeArm: PV(-.2, .3, .93), LeftArm: PV(.32, -.62, .72), LeftForeArm: PV(.2, .3, .93) }]],
  fold: [[0, { RightArm: PV(-.22, -.9, .38), RightForeArm: PV(.94, .14, .3), LeftArm: PV(.22, -.9, .38), LeftForeArm: PV(-.94, .2, .28) }]],
  shrug: [[0, { RightArm: PV(-.3, -.92, .25), RightForeArm: PV(-.55, .12, .83), LeftArm: PV(.3, -.92, .25), LeftForeArm: PV(.55, .12, .83) }]],
  point: [[0, { RightArm: PV(-.06, .22, 1), RightForeArm: PV(-.02, .24, 1), RightHand: PV(0, .22, 1) }]],
  phone: [[0, { RightArm: PV(-.3, -.58, .76), RightForeArm: PV(.5, .82, -.28) }]],
  selfie: [[0, { RightArm: PV(-.42, .32, .85), RightForeArm: PV(-.2, .34, .92), LeftArm: PV(.62, -.72, -.3), LeftForeArm: PV(-.62, -.55, .56) }]],
  peace: [[0, { LeftArm: PV(.42, -.5, .76), LeftForeArm: PV(-.25, .92, .3) }]],
  // lying on your back, hands behind the head, one knee up (the body itself is turned flat)
  lie: [[0, { Spine: PV(0, 1, 0), Spine1: PV(0, 1, 0), Spine2: PV(0, 1, 0), RightArm: PV(-.68, .72, -.1), RightForeArm: PV(.78, .3, -.55), LeftArm: PV(.68, .72, -.1), LeftForeArm: PV(-.78, .3, -.55),
    RightUpLeg: PV(-.1, -.55, .83), RightLeg: PV(-.04, -.74, -.67), RightFoot: PV(0, -.98, .15), LeftUpLeg: PV(.07, -1, 0), LeftLeg: PV(.05, -1, -.02), LeftFoot: PV(.08, -.38, .92) }]],
};
const ORDER = ['Spine', 'Spine1', 'Spine2', 'RightArm', 'RightForeArm', 'RightHand', 'LeftArm', 'LeftForeArm', 'RightUpLeg', 'RightLeg', 'RightFoot', 'LeftUpLeg', 'LeftLeg', 'LeftFoot'];
// hip joint heights (world units) for sitting on a bench seat and on the ground
export const SEAT = { sit: 6.3, groundsit: 1.4 };
function buildRig(model) {
  model.updateMatrixWorld(true); const inv = model.getWorldQuaternion(new THREE.Quaternion()).invert(), bones = {};
  model.traverse(o => { if (o.isBone) bones[o.name] = o; });
  const rest = {}, bind = {};
  for (const n of ORDER) if (bones[n]) bind[n] = bones[n].quaternion.clone();   // so bones the clips leave alone go back after a pose
  for (const n of ORDER) { const b = bones[n]; if (!b) continue; const c = b.children.find(k => k.isBone); if (!c) continue;
    const d = c.getWorldPosition(new THREE.Vector3()).sub(b.getWorldPosition(new THREE.Vector3())).applyQuaternion(inv).normalize();
    rest[n] = { d, q: inv.clone().multiply(b.getWorldQuaternion(new THREE.Quaternion())) }; }
  const tq = (n, dir) => new THREE.Quaternion().setFromUnitVectors(rest[n].d, dir).multiply(rest[n].q);
  // sitting is measured on the model itself: thighs forward from the hip joints, shins down until the feet reach the ground
  const wp = n => bones[n].getWorldPosition(new THREE.Vector3()), M = { thigh: .43, shin: .42, ankle: .08 };
  // measured in the model's own units (metres): the model may already be scaled up for the world, and the seat heights are in metres
  const ws = model.getWorldScale(new THREE.Vector3()).y || 1, y0 = model.getWorldPosition(new THREE.Vector3()).y;
  if (bones.LeftUpLeg && bones.LeftLeg && bones.LeftFoot) { M.thigh = wp('LeftUpLeg').distanceTo(wp('LeftLeg')) / ws; M.shin = wp('LeftLeg').distanceTo(wp('LeftFoot')) / ws; M.ankle = Math.max(.04, (wp('LeftFoot').y - y0) / ws); }
  const sitKeys = (h, up, spread, foot, extra) => { let t = new THREE.Vector3(spread, up, 1).normalize();
    // short legs on a tall seat: the thighs slope down until the feet can reach the ground (like a real person scooting forward)
    const ty = (M.ankle + .95 * M.shin - h) / M.thigh; if (t.y > ty) { const y = Math.max(-.7, ty), u = y * Math.sqrt(spread * spread + 1) / Math.sqrt(1 - y * y); t = new THREE.Vector3(spread, u, 1).normalize(); }
    const knee = h + t.y * M.thigh, r = THREE.MathUtils.clamp((knee - M.ankle) / M.shin, -.98, .98);
    const s = new THREE.Vector3(spread * .5, -r, Math.sqrt(1 - r * r)).normalize(), m = { ...extra, RightUpLeg: t.clone().setX(-t.x), LeftUpLeg: t, RightLeg: s.clone().setX(-s.x), LeftLeg: s };
    if (foot) { m.RightFoot = foot.clone().setX(-foot.x); m.LeftFoot = foot; } else if (rest.LeftFoot && rest.RightFoot) { m.RightFoot = rest.RightFoot.d.clone(); m.LeftFoot = rest.LeftFoot.d.clone(); } return [[0, m]]; };
  const all = { ...KEYS,
    sit: sitKeys(SEAT.sit / SCALE, -.05, .07, null, { Spine: PV(0, 1, .04), Spine1: PV(0, 1, .06), Spine2: PV(0, 1, .05), RightArm: PV(-.2, -.8, .56), RightForeArm: PV(.2, -.5, .84), RightHand: PV(.1, -.6, .8), LeftArm: PV(.2, -.8, .56), LeftForeArm: PV(-.2, -.5, .84) }),
    groundsit: sitKeys(SEAT.groundsit / SCALE, .26, .18, PV(.12, .5, .86), { Spine: PV(0, .9, -.42), Spine1: PV(0, .96, -.26), Spine2: PV(0, .98, -.18), RightArm: PV(-.3, -.8, -.52), RightForeArm: PV(-.2, -.9, -.4), LeftArm: PV(.3, -.8, -.52), LeftForeArm: PV(.2, -.9, -.4) }) };
  const keys = {}; for (const k in all) keys[k] = all[k].map(([t, dirs]) => { const m = {}; for (const n of ORDER) if (dirs[n] && rest[n]) m[n] = tq(n, dirs[n]); return [t, m]; });
  return { bones, keys, M, bind };
}
const _q = new THREE.Quaternion(), _pq = new THREE.Quaternion(), _rq = new THREE.Quaternion(), _a = new THREE.Vector3(), _b = new THREE.Vector3();
// blend the arms toward a fighting pose; ph runs 0..1 through the keyframes
function applyAct(a, act) {
  const K = a.rig.keys[act.pose]; if (!K || act.w <= .01) return;
  let i = 0; while (i < K.length - 1 && act.ph > K[i + 1][0]) i++; const k0 = K[i], k1 = K[Math.min(i + 1, K.length - 1)], f = k1 === k0 ? 0 : THREE.MathUtils.smoothstep(act.ph, k0[0], k1[0]);
  a.root.updateMatrixWorld(true); a.model.getWorldQuaternion(_rq).invert();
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
  try { if (!window.__meshoptWorkers) { window.__meshoptWorkers = 1; MeshoptDecoder.useWorkers(2); } } catch (e) { }
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  try { return await loader.parseAsync(json, ''); } finally { setTimeout(() => made.forEach(u => URL.revokeObjectURL(u)), 4000); }
}
async function loadOne(i) {
  const [g, clipsRaw] = await Promise.all([loadModel(FILES[i][0]), fetch(FILES[i][1]).then(r => { if (!r.ok) throw new Error('anim ' + r.status); return r.json(); })]);
  const model = g.scene, root = new THREE.Group(), body = new THREE.Group(); body.add(model); root.add(body); root.scale.setScalar(SCALE); root.visible = false;
  const faces = [], hue = { h: { value: 0 }, s: { value: 1 } }, outMats = [];
  const softHair = [];
  model.traverse(o => {
    if (!o.isMesh) return; o.castShadow = true; o.receiveShadow = false; o.frustumCulled = false;
    let m = o.material; const n = m.name || '';
    if (/AvatarHead|AvatarBody/.test(n)) { o.material = m = skinMat(m); }
    else if (/hair/i.test(n) && m.transparent) softHair.push(o);
    else if (/Eyeball/.test(n)) { m.roughness = .08; }
    else if (/outfit/.test(n)) { m.roughness = .88; outfitMat(m, hue); outMats.push(m); }
    else if (/Teeth/.test(n)) { m.roughness = .35; }
    if (o.morphTargetDictionary) faces.push(o);
  });
  // hair in two passes: a solid core that sorts properly, then the soft see-through tips on top
  for (const o of softHair) { const soft = o.material, solid = soft.clone(); solid.transparent = false; solid.alphaTest = .5; solid.depthWrite = true; o.material = solid;
    soft.alphaTest = 0; soft.depthWrite = false; const tips = new THREE.SkinnedMesh(o.geometry, soft); tips.bind(o.skeleton, o.bindMatrix); tips.position.copy(o.position); tips.quaternion.copy(o.quaternion); tips.scale.copy(o.scale);
    tips.renderOrder = 2; tips.frustumCulled = false; tips.castShadow = false; o.parent.add(tips); }
  scene.add(root);
  const mixer = new THREE.AnimationMixer(model), clips = {}; for (const c of decodeClips(clipsRaw)) clips[c.name] = c;
  const act = {}; for (const k of ['idle', 'walk', 'run', 'dance']) { act[k] = mixer.clipAction(clips[k]); act[k].enabled = true; }
  const add = {}; for (const k of ['agree', 'headShake']) { const c = THREE.AnimationUtils.makeClipAdditive(clips[k].clone()); add[k] = mixer.clipAction(c); add[k].blendMode = THREE.AdditiveAnimationBlendMode; add[k].setLoop(THREE.LoopOnce); add[k].clampWhenFinished = false; }
  act.idle.play();
  const rig = buildRig(model);
  const mask = new THREE.Mesh(new THREE.CylinderGeometry(1.36, 1.5, 1.0, 20, 1, true, -1.85, 3.7), new THREE.MeshStandardMaterial({ color: 0x1f2328, roughness: .92, side: THREE.DoubleSide })); mask.visible = false; mask.castShadow = false; scene.add(mask);
  const phone = makePhone(); scene.add(phone);
  return { root, body, model, mixer, act, add, rig, arms: {}, cur: 'idle', faces, hue, outMats, mask, phone, base: null, blinkT: 1 + Math.random() * 3, blink: 0, talkT: 0, gestT: 2, lastT: performance.now(), mode: 'idle', jaw: 0 };
}

const asked = new Set();
// load a side character the first time the game needs her
export function wantAvatar(i) { if (AV[i] || asked.has(i) || !avatarsReady) return; asked.add(i); loadOne(i).then(m => { AV[i] = m; }).catch(e => { console.warn('avatar not loaded', i, e); asked.delete(i); }); }
export async function loadAvatars() {
  try { const r = await Promise.all([loadOne(0), loadOne(1)]); AV[0] = r[0]; AV[1] = r[1]; avatarsReady = true;
    wantAvatar(3);   // Pia comes right after the heroes (she meets you at the station); Mae only loads when you get near her club
    return true; }
  catch (e) { console.warn('Avatars not loaded, using built-in heroes', e); return false; }
}

// skin: light sinks in and comes back out softer and warmer at the edge of shadows (a cheap subsurface look), with a faint velvet sheen
function skinMat(m) {
  const p = new THREE.MeshPhysicalMaterial({ name: m.name, map: m.map, normalMap: m.normalMap, roughnessMap: m.roughnessMap, color: m.color.clone(), roughness: .5, metalness: 0,
    specularIntensity: .5, sheen: .35, sheenRoughness: .55, sheenColor: new THREE.Color(0xffc8b4) });
  if (m.normalMap) p.normalScale.copy(m.normalScale);
  p.onBeforeCompile = s => { s.fragmentShader = s.fragmentShader.replace('#include <lights_physical_pars_fragment>', THREE.ShaderChunk.lights_physical_pars_fragment.replace(
    'reflectedLight.directDiffuse += irradiance * BRDF_Lambert( material.diffuseColor );',
    'float wNL = dot( geometryNormal, directLight.direction ); vec3 sss = clamp( ( vec3( wNL ) + vec3( .5, .24, .16 ) ) / vec3( 1.5, 1.24, 1.16 ), 0., 1. ); reflectedLight.directDiffuse += sss * sss * directLight.color * BRDF_Lambert( material.diffuseColor );')); };
  p.customProgramCacheKey = () => 'skin-sss-1';
  return p;
}
function setMorph(a, name, v) { for (const f of a.faces) { const k = f.morphTargetDictionary[name]; if (k !== undefined) f.morphTargetInfluences[k] = v; } }
function fade(a, to, dur) { if (a.cur === to) return; const from = a.act[a.cur], nx = a.act[to]; nx.reset(); nx.setEffectiveWeight(1); nx.play(); if (from) nx.crossFadeFrom(from, dur, false); a.cur = to; }

// a phone for calls and selfies: dark case, lit screen on the side facing the face (+Z after lookAt)
function makePhone() {
  const g = new THREE.Group(), cs = new THREE.Mesh(new THREE.BoxGeometry(.98, 2, .14), new THREE.MeshStandardMaterial({ color: 0x17191d, roughness: .4, metalness: .3 })),
    sc = new THREE.Mesh(new THREE.PlaneGeometry(.86, 1.84), new THREE.MeshBasicMaterial({ color: 0x9fd8ff, toneMapped: false })); sc.position.z = .075; g.add(cs, sc); g.visible = false; return g;
}
const _hp = new THREE.Vector3(), _hd = new THREE.Vector3();
function holdPhone(a, act) {
  const on = !!(act && act.phone && act.w > .6); a.phone.visible = on; if (!on) return;
  const m = a.rig.bones.RightHandMiddle1 || a.rig.bones.RightHand, h = a.rig.bones.Head; if (!m || !h) { a.phone.visible = false; return; }
  m.getWorldPosition(_hp); h.getWorldPosition(_hd); a.phone.position.copy(_hp); a.phone.lookAt(_hd);
}
// The first time a character is drawn, the browser has to build her shaders (skin, eyes, hair, shadow, outline
// passes), which stalls the first seconds of play on a fresh visit. While the title screen is up, each loaded
// character is drawn a few times deep under the street, where the road hides her, so that work is done early.
export function warmAvatars(x, gy, y, from = 0) {
  for (let i = from; i < AV.length; i++) { const a = AV[i]; if (!a || (a.warmN || 0) >= 4 || a.root.visible) continue;   // (one already on show this frame is left alone)
    a.warmN = (a.warmN || 0) + 1; a.root.visible = true; a.root.position.set(x + i * 40, gy - 90, y); a.root.updateMatrixWorld(true); }
}
export function hideAvatars() { for (const a of AV) if (a) { a.root.visible = false; a.mask.visible = false; a.phone.visible = false; for (const id in a.arms) if (a.arms[id]) a.arms[id].visible = false; } }
// i: 0 nova, 1 dex. mode: idle, walk, run, talk, down, dance. speed in units/s (for stride sync)
// fight: an arm or body pose { pose, ph, w }, plus seat (hip height when sitting), lie (flat on the back) and phone
export function poseAvatar(i, x, y, ang, mode, speed, fight) {
  const a = AV[i]; if (!a) return; const now = performance.now(), dt = Math.min(.1, (now - a.lastT) / 1000); a.lastT = now;
  const gy = groundH(x, y); a.root.visible = true; a.root.position.set(x, gy, y); a.root.rotation.set(0, Math.PI / 2 - ang, 0);
  const down = mode === 'down', lieW = !down && fight && fight.lie ? fight.w : 0;
  if (lieW > 0) { a.body.rotation.x = -Math.PI / 2 * lieW; a.body.position.y = .12 * lieW; }
  else { a.body.rotation.x = THREE.MathUtils.lerp(a.body.rotation.x, down ? -Math.PI / 2 : 0, Math.min(1, dt * 10)); a.body.position.y = down ? .12 : 0; }
  const mv = mode === 'walk' || mode === 'run', base = mv ? ((speed || 72) < 40 ? 'walk' : 'run') : mode === 'dance' ? 'dance' : 'idle';
  fade(a, base, base === 'dance' ? .5 : .22);
  if (base === 'walk') a.act.walk.timeScale = THREE.MathUtils.clamp((speed || 20) / 20, .7, 1.8);
  if (base === 'run') a.act.run.timeScale = THREE.MathUtils.clamp((speed || 72) / 58, .8, 1.9);
  a.act.idle.timeScale = down ? .2 : lieW > .5 ? .35 : 1;
  // talking: nods and head shakes on top of idle, plus lip movement
  const talking = mode === 'talk';
  if (talking) { a.gestT -= dt; if (a.gestT <= 0) { a.gestT = 1.6 + Math.random() * 2.2; const g = Math.random() < .7 ? a.add.agree : a.add.headShake; g.reset(); g.setEffectiveWeight(.55); g.play(); } a.talkT += dt; }
  const jt = talking ? Math.max(0, Math.sin(a.talkT * 11.5) * .6 + Math.sin(a.talkT * 4.3) * .35) * .38 : 0; a.jaw += (jt - a.jaw) * Math.min(1, dt * 18);
  setMorph(a, 'jawOpen', a.jaw); setMorph(a, 'mouthFunnel', a.jaw * .35);
  // blinking and a hint of a smile
  a.blinkT -= dt; if (a.blinkT <= 0) { a.blink = .14; a.blinkT = 2 + Math.random() * 4; } let bv = 0; if (a.blink > 0) { a.blink -= dt; bv = Math.max(0, Math.sin((1 - a.blink / .14) * Math.PI)); }
  setMorph(a, 'eyeBlinkLeft', down ? 1 : bv); setMorph(a, 'eyeBlinkRight', down ? 1 : bv);
  setMorph(a, 'mouthSmileLeft', i === 0 ? .28 : .18); setMorph(a, 'mouthSmileRight', i === 0 ? .12 : .18);
  if (i === G.ci || G.state === 'cut') { const dx = camera.position.x - x, dz = camera.position.z - y, d = Math.hypot(dx, dz) || 1; fillL.position.set(x + dx / d * 14, gy + 24, y + dz / d * 14); fillL.intensity = ((G.night || 0) * 1.1 + (G.rain || 0) * .3) * 20; }
  // every bone goes back to rest before the clips play, so a pose never lingers (legs after sitting). The mixer only
  // writes a bone when its value changed since the last frame, which left reset limbs at rest now and then (a flicker):
  // clearing its memory of the last frame makes it write every bone every frame
  for (const n in a.rig.bind) a.rig.bones[n].quaternion.copy(a.rig.bind[n]);
  { const k = a.mixer._accuIndex; for (const pm of a.mixer._bindings) { const s = pm.valueSize, o = k * s + s; pm.buffer.fill(NaN, o, o + s); } }   // last frame's result
  a.mixer.update(dt * (G.ts || 1));
  if (fight && fight.seat != null && !down) seatDrop(a, gy, fight);
  if (fight && !down) { applyAct(a, fight); if (fight.over) applyAct(a, fight.over); } holdArm(a, down ? null : fight, ang); holdPhone(a, down || !fight ? null : fight.over || fight);
  const L = i < 2 && G.looks && G.looks[i], O = OUTFITS[(L && L.o) || 0]; a.hue.h.value = O.h; a.hue.s.value = O.s;
  const masked = i === G.ci && G.mask && G.state !== 'cut'; a.mask.visible = masked; if (masked) placeMask(a, ang);
  if (!down) blob(x, y, gy, 11, 11, 0);
}
// lower the whole body so the hip joints sit at the seat height (the clip's own hip bob is taken out)
const _sv = new THREE.Vector3();
function seatDrop(a, gy, f) {
  const lg = a.rig.bones.LeftUpLeg, rg = a.rig.bones.RightUpLeg; if (!lg) return;
  a.root.updateMatrixWorld(true); lg.getWorldPosition(_sv); let hy = _sv.y; if (rg) { rg.getWorldPosition(_sv); hy = (hy + _sv.y) / 2; }
  const now = (hy - gy) / SCALE - a.body.position.y, want = f.seat / SCALE - now; a.body.position.y = want * f.w;
}

/* ---------- outfits: the same clothes in other colours, and what to call them ---------- */
export const OUTFITS = [{ h: 0, s: 1 }, { h: 2.3, s: 1.05 }, { h: -2.0, s: 1.05 }, { h: 1.05, s: 1.1 }, { h: -0.95, s: 1.05 }, { h: 3.14, s: .95 }, { h: 0, s: .08 }];
function outfitMat(m, hue) {
  m.onBeforeCompile = sh => { sh.uniforms.uHue = hue.h; sh.uniforms.uSat = hue.s;
    sh.fragmentShader = 'uniform float uHue;\nuniform float uSat;\n' + sh.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
    { vec3 c = diffuseColor.rgb; float Y = dot(c, vec3(.299, .587, .114)), I = dot(c, vec3(.596, -.274, -.322)), Q = dot(c, vec3(.211, -.523, .312)), cs = cos(uHue), sn = sin(uHue);
      float I2 = (I * cs - Q * sn) * uSat, Q2 = (I * sn + Q * cs) * uSat; diffuseColor.rgb = max(vec3(0.), vec3(Y + .956 * I2 + .621 * Q2, Y - .272 * I2 - .647 * Q2, Y - 1.106 * I2 + 1.703 * Q2)); }`); };
  m.customProgramCacheKey = () => 'outfit-hue';
}
// the dominant colour of the clothes texture (the strongly coloured pixels), so names match what you see
function baseColour(a, i) {
  if (a && a.base) return a.base; let c = i === 0 ? [.3, .58, .36] : [.55, .85, .7];
  try { const m = a && a.outMats[0], img = m && m.map && m.map.image; if (img) { const cv = document.createElement('canvas'); cv.width = cv.height = 64; const g = cv.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0, 64, 64); const d = g.getImageData(0, 0, 64, 64).data; let r = 0, gg = 0, b = 0, n = 0;
    for (let k = 0; k < d.length; k += 4) { const R = d[k] / 255, G2 = d[k + 1] / 255, B = d[k + 2] / 255, mx = Math.max(R, G2, B), mn = Math.min(R, G2, B); if (d[k + 3] < 128 || mx - mn < .18 || mx < .15) continue; r += R; gg += G2; b += B; n++; }
    if (n > 30) c = [r / n, gg / n, b / n]; } } catch (e) { }
  if (a) a.base = c; return c;
}
const NAMES = ['red', 'orange', 'yellow', 'green', 'teal', 'blue', 'purple', 'pink'];
export function outfitName(i, o) {
  const O = OUTFITS[o] || OUTFITS[0], c = baseColour(AV[i], i), Y = .299 * c[0] + .587 * c[1] + .114 * c[2];
  if (O.s < .3) return Y > .6 ? 'white' : Y < .3 ? 'black' : 'grey';
  const I = .596 * c[0] - .274 * c[1] - .322 * c[2], Q = .211 * c[0] - .523 * c[1] + .312 * c[2], cs = Math.cos(O.h), sn = Math.sin(O.h), I2 = (I * cs - Q * sn) * O.s, Q2 = (I * sn + Q * cs) * O.s;
  const col = new THREE.Color(Math.max(0, Y + .956 * I2 + .621 * Q2), Math.max(0, Y - .272 * I2 - .647 * Q2), Math.max(0, Y - 1.106 * I2 + 1.703 * Q2)), h = {}; col.getHSL(h);
  if (h.s < .15) return h.l > .65 ? 'white' : h.l < .25 ? 'black' : 'grey'; const d = h.h * 360;
  return d < 15 || d >= 340 ? 'red' : d < 42 ? 'orange' : d < 68 ? 'yellow' : d < 160 ? 'green' : d < 195 ? 'teal' : d < 255 ? 'blue' : d < 295 ? 'purple' : 'pink';
}
// a bandana over the nose and mouth, following the head
const _h = new THREE.Vector3(), _t = new THREE.Vector3(), _u = new THREE.Vector3(), _f = new THREE.Vector3(), _r = new THREE.Vector3(), _mm = new THREE.Matrix4();
function placeMask(a, ang) {
  const hb = a.rig.bones.Head, tb = a.rig.bones.HeadTop_End; if (!hb) { a.mask.visible = false; return; }
  hb.getWorldPosition(_h); if (tb) tb.getWorldPosition(_t); else _t.copy(_h).y += 2.6; _u.subVectors(_t, _h); const L = _u.length(); _u.normalize();
  _f.set(Math.cos(ang), 0, Math.sin(ang)); _f.addScaledVector(_u, -_f.dot(_u)).normalize(); _r.crossVectors(_u, _f);
  _mm.makeBasis(_r, _u, _f); a.mask.quaternion.setFromRotationMatrix(_mm); a.mask.position.copy(_h).addScaledVector(_u, -L * .1).addScaledVector(_f, L * .1);
}
