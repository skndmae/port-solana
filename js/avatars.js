// Port Solana: realistic Nova and Dex (rigged GLB models with retargeted motion-capture clips).
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { scene, blob, camera, PHONE, freePictures } from './gfx.js';
import { G, groundH } from './core.js';
import { makeArm, makePhone, MUZZLE, SECOND } from './arms.js';
import { restOf, Body, poseAt, Chat, beat } from './hands.js';

// in your own eyes: everything of your body closer to the camera than this is left out (your own head and the hair around it; of others only
// what is really in the way). view.js sets it
export const CUT = { value: 0 };
export function cutNear(v) { CUT.value = v; for (let i = 0; i < AV.length; i++) if (AV[i]) AV[i].cut.value = i === G.ci ? v : Math.min(v, 3.4); }
const SCALE = 13.6;              // world units per metre, matches the crowd and the old heroes
// 0 Nova, 1 Dex (the heroes), 2 Mae (the boss at the Coral Club), 3 Pia (the cookie angel), 4 Juan Faraz (a villain). Same rig, so they borrow Nova's moves
const FILES = [['assets/nova.gltf.json', 'assets/anim_nova.json'], ['assets/dex.gltf.json', 'assets/anim_dex.json'], ['assets/mae.gltf.json', 'assets/anim_nova.json'], ['assets/pia.gltf.json', 'assets/anim_nova.json'], ['assets/juan.gltf.json', 'assets/anim_nova.json']];
// phones and tablets get the same people with smaller pictures on them (tools/light_models.py)
const fileOf = i => PHONE ? FILES[i][0].replace('.gltf', '.light.gltf') : FILES[i][0];
export const MODEL_FILES = FILES.map((f, i) => fileOf(i));
export const AV = [null, null, null, null, null];
// soft character light at night so the heroes read against dark streets (always in the scene, so shaders never recompile)
const fillL = new THREE.PointLight(0xffd9b8, 0, 75, 1); fillL.castShadow = false; scene.add(fillL);
export let avatarsReady = false;

/* ---------- legs and back for sitting and lying (bones pointed in body space: facing +Z, up +Y, the body's left is +X). Arms and hands: hands.js ---------- */
const PV = (x, y, z) => new THREE.Vector3(x, y, z).normalize();
const KEYS = {
  // lying on your back, one knee up (the body itself is turned flat)
  lie: [[0, { Spine: PV(0, 1, 0), Spine1: PV(0, 1, 0), Spine2: PV(0, 1, 0), RightUpLeg: PV(-.1, -.55, .83), RightLeg: PV(-.04, -.74, -.67), RightFoot: PV(0, -.98, .15), LeftUpLeg: PV(.07, -1, 0), LeftLeg: PV(.05, -1, -.02), LeftFoot: PV(.08, -.38, .92) }]],
  // knocked out: nothing holds anything up
  limp: [[0, { Spine: PV(.03, 1, 0), Spine1: PV(.05, 1, 0), RightUpLeg: PV(-.2, -.97, .1), RightLeg: PV(-.12, -.98, -.12), RightFoot: PV(-.45, -.55, .7), LeftUpLeg: PV(.42, -.82, .38), LeftLeg: PV(.02, -.86, -.5), LeftFoot: PV(.5, -.6, .6) }]],
};
const ORDER = ['Spine', 'Spine1', 'Spine2', 'RightUpLeg', 'RightLeg', 'RightFoot', 'LeftUpLeg', 'LeftLeg', 'LeftFoot'];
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
  const all = { ...KEYS, drive: sitKeys(.36, .16, .12, PV(.1, -.2, 1), { Spine: PV(0, 1, -.1), Spine1: PV(0, 1, -.06), Spine2: PV(0, 1, 0) }),
    sit: sitKeys(SEAT.sit / SCALE, -.05, .07, null, { Spine: PV(0, 1, .04), Spine1: PV(0, 1, .06), Spine2: PV(0, 1, .05) }),
    groundsit: sitKeys(SEAT.groundsit / SCALE, .26, .18, PV(.12, .5, .86), { Spine: PV(0, .9, -.42), Spine1: PV(0, .96, -.26), Spine2: PV(0, .98, -.18) }) };
  const keys = {}; for (const k in all) keys[k] = all[k].map(([t, dirs]) => { const m = {}; for (const n of ORDER) if (dirs[n] && rest[n]) m[n] = tq(n, dirs[n]); return [t, m]; });
  return { bones, keys, M, bind };
}
const _q = new THREE.Quaternion(), _pq = new THREE.Quaternion(), _rq = new THREE.Quaternion(), _a = new THREE.Vector3(), _b = new THREE.Vector3();
// blend legs and back toward a pose; ph runs 0..1 through the keyframes
function applyAct(a, act) {
  const K = a.rig.keys[act.pose]; if (!K || act.w <= .01) return;
  let i = 0; while (i < K.length - 1 && act.ph > K[i + 1][0]) i++; const k0 = K[i], k1 = K[Math.min(i + 1, K.length - 1)], f = k1 === k0 ? 0 : THREE.MathUtils.smoothstep(act.ph, k0[0], k1[0]);
  a.root.updateMatrixWorld(true); a.model.getWorldQuaternion(_rq).invert();
  for (const n of ORDER) { const q0 = k0[1][n], q1 = k1[1][n]; if (!q0 && !q1) continue; const b = a.rig.bones[n];
    _q.copy(q0 || q1); if (q0 && q1) _q.slerp(q1, f);
    b.parent.getWorldQuaternion(_pq); _pq.premultiply(_rq); _pq.invert().multiply(_q); b.quaternion.slerp(_pq, act.w); b.updateMatrixWorld(true); }
}
/* ---------- arms, hands and what they hold ---------- */
const GRIP = { bat: 'bat', crowbar: 'bar', knife: 'knife', pistol: 'gun', smg: 'gun' }, _mz = new THREE.Vector3(), _wv = new THREE.Vector3();
// act: { pose, ph, w, wpn, phone, over, at: a point in the world for the hand (holding hands, high five), quick }
function arms(a, i, act, mode, dt, o) {
  const B = a.hb; if (!B) return; B.start(); if (o.stand) B.stance(o.stand);
  const ov = act && act.over, id = act && act.pose && act.w > .01 ? act.pose : null; let P = id ? poseAt(id, act.ph || 0) : null, w = P ? act.w : 1, key = id || '', P2 = ov && ov.pose && ov.w > .01 ? poseAt(ov.pose, ov.ph || 0) : null;
  const wpn = act && act.wpn && act.wpn !== 'fist' ? act.wpn : null, grip = GRIP[wpn];
  // nothing to do with the hands: talk with them, or stand the way people stand
  const talk = !P && !wpn && !o.down && mode === 'talk', g = a.chat.step(dt, talk, o.txt); if (g) { P = beat(poseAt(g, 0), a.chat.bob()); key = g; w = 1; }
  else if (!P && !wpn && !o.down && o.rest) { P = poseAt(o.rest, 0); key = o.rest; }
  if (o.down) { P = poseAt('limp', 0); key = 'limp'; w = 1; }
  const wR = P2 && P2.R ? ov.w : w, wL = P2 && P2.L ? ov.w : w; let hR = P2 && P2.R || (P && P.R), hL = P2 && P2.L || (P && P.L); if (P2) key += '+' + ov.pose; if (act && act.hands && hR && hL) { const { R, L } = act.hands; hR = { ...hR, world: R.p, w: R.w, k: R.k }; hL = { ...hL, world: L.p, w: L.w, k: L.k }; } if (act && act.at) { if (hR && !hL) hR = { ...hR, world: act.at }; else if (hL) hL = { ...hL, world: act.at }; }
  if (P) { B.back(P.S, w); if (P.H) B.nod(P.H, w); }
  B.side('R', hR, wR); const T = act && act.quick || (g ? .34 : .2); if (wpn && !hR) carry(B, wpn); B.glide('R', key, dt, T);
  let m = null; for (const n in a.arms) if (a.arms[n]) a.arms[n].visible = false;
  if (wpn && !o.down) { m = a.arms[wpn]; if (m === undefined) { m = a.arms[wpn] = makeArm(wpn); if (m) scene.add(m); } if (m) { B.grip('R', grip, 1); B.held('R', grip, m); m.visible = true; } }
  // the second hand comes to the weapon
  if (m && P && P.two) B.joinBar('L', m, .0865 * SCALE, grip, w); else if (m && P && P.sup) { const S2 = SECOND[wpn]; let pt = S2.at, sw = w; if (act.reload > 0) { const r = Math.sin(Math.min(1, act.reload) * Math.PI); pt = [pt[0] + r * 1.2, pt[1] - r * 4.6, pt[2] - r * 1.2]; } B.join('L', m, pt, S2.f, S2.p, S2.g, S2.e, sw); } else B.side('L', hL, wL);
  B.glide('L', key, dt, T);
  if (m && act.gun) { if (act.kick > 0) { m.position.addScaledVector(_wv.set(0, 0, 1).applyQuaternion(m.quaternion), -.5 * act.kick); m.rotateX(-.09 * act.kick); } a.aimed = P && P.sup && /^aim/.test(key) ? (a.aimed || 0) + dt : 0; m.updateMatrixWorld(true); _mz.set(...MUZZLE[wpn]).applyMatrix4(m.matrixWorld); a.muz = a.aimed > .12 ? { x: _mz.x, y: _mz.z, h: _mz.y, t: G.T } : null; }
  const ph = (ov && ov.phone && ov.w > .6) || (act && act.phone && act.w > .6); a.phone.visible = !!ph && !o.down; if (a.phone.visible) { B.phone('R', a.phone); a.phone.scale.setScalar(1); }
}
// walking about with something long in the hand: the wrist lets it hang
const _cx = new THREE.Vector3();
function carry(B, wpn) { if (wpn === 'pistol' || wpn === 'smg') return; const s = B.r.sides.R; B.start(); const h = B.b[s.hand].getWorldQuaternion(new THREE.Quaternion()), P = _cx.copy(s.P).applyQuaternion(s.qh.clone().invert()).applyQuaternion(h).applyQuaternion(B.m.getWorldQuaternion(new THREE.Quaternion()).invert()).normalize(); B.turn(s.hand, P, .42); }
// where a hand holds something, in the world (for boxes, trays, tins)
export function palm(i, k, out) { const a = AV[i]; if (!a || !a.hb) return null; const s = a.hb.r.sides[k]; a.hb.b[s.hand].getWorldPosition(out); a.hb.b[k === 'R' ? 'RightHandMiddle1' : 'LeftHandMiddle1'].getWorldPosition(_wv); return out.lerp(_wv, .8); }
export const muzzleOf = i => AV[i] && AV[i].muz && G.T - AV[i].muz.t < .15 ? AV[i].muz : null;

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
  const [g, clipsRaw] = await Promise.all([loadModel(fileOf(i)).catch(e => { if (!PHONE) throw e; return loadModel(FILES[i][0]); }), fetch(FILES[i][1]).then(r => { if (!r.ok) throw new Error('anim ' + r.status); return r.json(); })]);
  const model = g.scene, root = new THREE.Group(), body = new THREE.Group(); body.add(model); root.add(body); root.scale.setScalar(SCALE); root.visible = false;
  const faces = [], hue = { h: { value: 0 }, s: { value: 1 } }, outMats = [];
  const softHair = [];
  model.traverse(o => {
    if (!o.isMesh) return; o.receiveShadow = false; o.frustumCulled = false;
    let m = o.material; const n = m.name || ''; o.castShadow = !/Teeth|Tongue|Eye|necklace|wisps/i.test(n);   // (nobody sees the shadow of a tooth)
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
  const cut = { value: 0 }; model.traverse(o => { if (o.isMesh) nearCut(o.material, cut); });
  scene.add(root);
  const mixer = new THREE.AnimationMixer(model), clips = {}; for (const c of decodeClips(clipsRaw)) clips[c.name] = c;
  const act = {}; for (const k of ['idle', 'walk', 'run', 'dance']) { act[k] = mixer.clipAction(clips[k]); act[k].enabled = true; }
  const add = {}; for (const k of ['agree', 'headShake']) { const c = THREE.AnimationUtils.makeClipAdditive(clips[k].clone()); add[k] = mixer.clipAction(c); add[k].blendMode = THREE.AdditiveAnimationBlendMode; add[k].setLoop(THREE.LoopOnce); add[k].clampWhenFinished = false; }
  act.idle.play();
  const rest = restOf(Object.fromEntries((() => { const L = []; model.traverse(o => { if (o.isBone) L.push([o.name, o]); }); return L; })()), n => n, model, 1);
  const rig = buildRig(model), hb = rest ? new Body(rest, rig.bones, model) : null;
  const mask = new THREE.Mesh(new THREE.CylinderGeometry(1.36, 1.5, 1.0, 20, 1, true, -1.85, 3.7), new THREE.MeshStandardMaterial({ color: 0x1f2328, roughness: .92, side: THREE.DoubleSide })); mask.visible = false; mask.castShadow = false; scene.add(mask);
  const phone = makePhone(); scene.add(phone);
  const av = { root, body, model, cut, mixer, act, add, rig, hb, chat: new Chat(), restT: 3, rest: null, arms: {}, cur: 'idle', faces, hue, outMats, mask, phone, base: null, blinkT: 1 + Math.random() * 3, blink: 0, talkT: 0, gestT: 2, lastT: performance.now(), mode: 'idle', jaw: 0 };
  baseColour(av, i); freePictures(model); return av;   // (the colour of the clothes is measured on their picture, so that comes first)
}

// how each of them likes to stand: Nova, Dex, Mae, Pia, Juan (null: arms at the side)
const RESTS = [['hip', 'fold', null, 'gThink'], ['fold', null, 'fold', 'clasp'], ['fold', 'hip', 'hips', null], ['clasp', null, 'clasp'], [null, 'hips', 'fold']];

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
function nearCut(m, cut) {
  if (!m || m.userData.cut) return; m.userData.cut = 1; const prev = m.onBeforeCompile, key = m.customProgramCacheKey;
  m.onBeforeCompile = (s, r) => { if (prev) prev.call(m, s, r); s.uniforms.uCut = cut; s.fragmentShader = 'uniform float uCut;\n' + s.fragmentShader.replace('void main() {', 'void main() {\n  if (uCut > 0.0 && length(vViewPosition) < uCut) discard;'); };
  m.customProgramCacheKey = () => (key ? key.call(m) : '') + '|cut';
}
function setMorph(a, name, v) { for (const f of a.faces) { const k = f.morphTargetDictionary[name]; if (k !== undefined) f.morphTargetInfluences[k] = v; } }
function fade(a, to, dur) { if (a.cur === to) return; const from = a.act[a.cur], nx = a.act[to]; nx.reset(); nx.setEffectiveWeight(1); nx.play(); if (from) nx.crossFadeFrom(from, dur, false); a.cur = to; }

// The first time a character is drawn, the browser has to build her shaders (skin, eyes, hair, shadow, outline
// passes), which stalls the first seconds of play on a fresh visit. While the title screen is up, each loaded
// character is drawn a few times deep under the street, where the road hides her, so that work is done early.
export function warmAvatars(x, gy, y, from = 0) {
  for (let i = from; i < AV.length; i++) { const a = AV[i]; if (!a || (a.warmN || 0) >= 4 || a.root.visible) continue;   // (one already on show this frame is left alone)
    a.warmN = (a.warmN || 0) + 1; a.root.visible = true; a.root.position.set(x + i * 40, gy - 90, y); a.root.updateMatrixWorld(true); }
}
// a soft light on whoever the picture is about: you, or in a scene whoever speaks
export function fillAt(x, y, gy) { const dx = camera.position.x - x, dz = camera.position.z - y, d = Math.hypot(dx, dz) || 1; fillL.position.set(x + dx / d * 14, gy + 24, y + dz / d * 14); fillL.intensity = ((G.night || 0) * 1.1 + (G.rain || 0) * .3) * 20; }
export function hideAvatars() { for (const a of AV) if (a) { a.root.visible = false; a.mask.visible = false; a.phone.visible = false; for (const id in a.arms) if (a.arms[id]) a.arms[id].visible = false; } }
// i: 0 nova, 1 dex. mode: idle, walk, run, talk, down, dance. speed in units/s (for stride sync)
// fight: an arm or body pose { pose, ph, w } from hands.js, plus seat (hip height when sitting), lie (flat on the back), phone, wpn, at
export function poseAvatar(i, x, y, ang, mode, speed, fight) {
  const a = AV[i]; if (!a) return; const now = performance.now(), dt = Math.min(.1, (now - a.lastT) / 1000); a.lastT = now;
  const gy = groundH(x, y); a.root.visible = true; a.root.position.set(x, gy, y); a.root.rotation.set(0, Math.PI / 2 - ang, 0); a.root.scale.setScalar(SCALE * (fight && fight.scale || 1));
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
  if (i === G.ci && G.state !== 'cut') fillAt(x, y, gy);
  // every bone goes back to rest before the clips play, so a pose never lingers (legs after sitting). The mixer only
  // writes a bone when its value changed since the last frame, which left reset limbs at rest now and then (a flicker):
  // clearing its memory of the last frame makes it write every bone every frame
  for (const n in a.rig.bind) a.rig.bones[n].quaternion.copy(a.rig.bind[n]);
  { const k = a.mixer._accuIndex; for (const pm of a.mixer._bindings) { const s = pm.valueSize, o = k * s + s; pm.buffer.fill(NaN, o, o + s); } }   // last frame's result
  a.mixer.update(dt * (G.ts || 1));
  if (fight && fight.seat != null && !down) seatDrop(a, gy, fight);
  if (down) { a.limpW = Math.min(1, (a.limpW || 0) + dt * 5); applyAct(a, { pose: 'limp', ph: 0, w: a.limpW }); } else { a.limpW = 0; if (fight && a.rig.keys[fight.pose]) applyAct(a, fight); }
  // in a car: the whole body moves so that the eyes are where the driver's eyes belong
  if (fight && fight.eyeAt && a.rig.bones.LeftEye) { a.root.updateMatrixWorld(true); a.rig.bones.LeftEye.getWorldPosition(_a); a.rig.bones.RightEye.getWorldPosition(_b); a.root.position.add(_a.add(_b).multiplyScalar(-.5).add(fight.eyeAt)); }
  // how somebody stands while others talk: arms folded, a hand on the hip, or just so
  const idle = base === 'idle' && !lieW && !(fight && fight.seat != null); let stand = null;
  if (idle && mode === 'idle' && G.state === 'cut') { if ((a.restT -= dt) <= 0) { a.restT = 4 + Math.random() * 5; const L = RESTS[i] || RESTS[0]; a.rest = L[Math.random() * L.length | 0]; } stand = a.rest; } else if (mode !== 'talk') { a.restT = .5 + Math.random() * 2; a.rest = null; } else stand = null;
  arms(a, i, fight, mode, dt, { down, rest: stand, txt: G.state === 'cut' && G.cut && talking && G.cut.lines[G.cut.i] ? G.cut.lines[G.cut.i][1] : undefined, stand: idle && !down ? (i === 0 ? 5 : i === 1 || i === 4 ? 3.2 : 4.5) : 0 });
  const L = i < 2 && G.looks && G.looks[i], O = OUTFITS[(L && L.o) || 0]; a.hue.h.value = O.h; a.hue.s.value = O.s;
  const masked = i === G.ci && G.mask && G.state !== 'cut'; a.mask.visible = masked && !(G.eyesOn && i === G.ci); if (masked) placeMask(a, ang); a.mask.scale.setScalar(fight && fight.scale || 1);
  if (!down && !(fight && (fight.eyeAt || fight.air))) blob(x, y, gy, 11, 11, 0);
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
