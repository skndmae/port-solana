// Port Solana: procedural sound. Engine, tyres, wind, rain, waves, city, 3D sirens, footsteps and two radio stations.
import * as THREE from 'three';
import { G, player, ppos, dist, clamp, pick, INN } from './core.js';
import { camera } from './gfx.js';

export const STATIONS = ['Solana Wave FM', 'Low Tide Radio', 'Radio off'];
let AC = null, MG, SG, BUS, NBUF, mNext = 0, mStep = 0;
const N = {};
function noiseSrc(type, f, q) { const s = AC.createBufferSource(); s.buffer = NBUF; s.loop = true; const fl = AC.createBiquadFilter(); fl.type = type; fl.frequency.value = f; if (q) fl.Q.value = q; const g = AC.createGain(); g.gain.value = 0; s.connect(fl); fl.connect(g); g.connect(SG); s.start(); return { s, fl, g }; }
// ---- getting sound to work in every browser -------------------------------------------------------------------------
// Safari, iPhone and iPad (and Firefox in some settings) keep the audio engine locked until a real tap or key press, may lock it
// again later ('suspended' or 'interrupted': a call, switching apps, the screen sleeping), and on iPhone the ringer switch silences
// Web Audio completely unless a normal <audio> element is playing. So: unlock on the first tap, key or click anywhere (and again
// whenever the engine is not running), play a silent looping <audio> to move the phone into 'playback' mode, resume when the page
// comes back into view, and never let a sound problem stop the game.
let silentEl = null, audioErr = '', chimed = false;
function silentWav() {
  const n = 8000, b = new ArrayBuffer(44 + n), v = new DataView(b), w = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  w(0, 'RIFF'); v.setUint32(4, 36 + n, true); w(8, 'WAVE'); w(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, 8000, true); v.setUint32(28, 8000, true); v.setUint16(32, 1, true); v.setUint16(34, 8, true); w(36, 'data'); v.setUint32(40, n, true);
  for (let i = 0; i < n; i++) v.setUint8(44 + i, 128); return URL.createObjectURL(new Blob([b], { type: 'audio/wav' }));
}
function keepSession() {
  try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch (e) { }
  try {
    if (!silentEl) { silentEl = new Audio(); silentEl.src = silentWav(); silentEl.loop = true; silentEl.setAttribute('playsinline', ''); silentEl.setAttribute('webkit-playsinline', ''); }
    if (silentEl.paused) { const p = silentEl.play(); if (p && p.catch) p.catch(() => { }); }
  } catch (e) { audioErr = 'silent element: ' + e; }
}
export function unlockAudio() {
  keepSession(); initAudio(); if (!AC) return;
  try { if (AC.state !== 'running') { const p = AC.resume(); if (p && p.then) p.then(() => { if (AC.state === 'running' && !chimed) { chimed = true; sfx('text', .5); } }, () => { }); }
    const s = AC.createBufferSource(); s.buffer = AC.createBuffer(1, 1, 22050); s.connect(AC.destination); s.start(0); } catch (e) { audioErr = 'unlock: ' + e; }
}
export const audioState = () => !window.AudioContext && !window.webkitAudioContext ? 'unsupported' : !AC ? 'not started' : AC.state;
window.__audio = () => ({ state: audioState(), err: audioErr, rate: AC && AC.sampleRate, silent: silentEl && !silentEl.paused });
for (const ev of ['touchend', 'pointerdown', 'click', 'keydown']) addEventListener(ev, () => { if (!AC || AC.state !== 'running' || (silentEl && silentEl.paused)) unlockAudio(); }, { capture: true, passive: true });
document.addEventListener('visibilitychange', () => { if (!document.hidden && AC && AC.state !== 'running') { try { const p = AC.resume(); if (p && p.catch) p.catch(() => { }); } catch (e) { } } });
export function initAudio() {
  if (AC) { if (AC.state !== 'running') { try { AC.resume(); } catch (e) { } } return; }
  const A = window.AudioContext || window.webkitAudioContext; if (!A) return; try { AC = new A({ latencyHint: 'interactive' }); } catch (e) { try { AC = new A(); } catch (e2) { AC = null; audioErr = 'no context: ' + e2; return; } }
  try { AC.onstatechange = () => { }; if (AC.state !== 'running') AC.resume(); } catch (e) { }
  try {
  MG = AC.createGain(); MG.gain.value = G.muted ? 0 : .85; MG.connect(AC.destination); SG = AC.createGain(); SG.gain.value = 1; SG.connect(MG); BUS = AC.createGain(); BUS.gain.value = 0; BUS.connect(MG);
  NBUF = AC.createBuffer(1, AC.sampleRate * 2, AC.sampleRate); const d = NBUF.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  // engine: saw plus square sub through a soft clipper and lowpass
  const ws = AC.createWaveShaper(), curve = new Float32Array(256); for (let i = 0; i < 256; i++) { const x = i / 128 - 1; curve[i] = Math.tanh(x * 2.5); } ws.curve = curve;
  N.eo1 = AC.createOscillator(); N.eo1.type = 'sawtooth'; N.eo2 = AC.createOscillator(); N.eo2.type = 'square'; N.ef = AC.createBiquadFilter(); N.ef.type = 'lowpass'; N.ef.frequency.value = 500; N.eg = AC.createGain(); N.eg.gain.value = 0;
  const sub = AC.createGain(); sub.gain.value = .5; N.eo1.connect(ws); N.eo2.connect(sub); sub.connect(ws); ws.connect(N.ef); N.ef.connect(N.eg); N.eg.connect(SG); N.eo1.start(); N.eo2.start();
  N.screech = noiseSrc('bandpass', 1900, 4); N.wind = noiseSrc('bandpass', 420, .7); N.rain = noiseSrc('highpass', 2200); N.waves = noiseSrc('lowpass', 650); N.city = noiseSrc('lowpass', 320);
  // siren: positional
  N.so = AC.createOscillator(); N.so.type = 'triangle'; N.sg = AC.createGain(); N.sg.gain.value = 0; N.sp = AC.createPanner(); N.sp.panningModel = 'equalpower'; N.sp.distanceModel = 'linear'; N.sp.refDistance = 40; N.sp.maxDistance = 1100; N.sp.rolloffFactor = 1;
  N.so.connect(N.sg); N.sg.connect(N.sp); N.sp.connect(SG); N.so.start();
  N.hg = AC.createGain(); N.hg.gain.value = 0; N.hg.connect(SG); for (const f of [349, 440]) { const o = AC.createOscillator(); o.type = 'square'; o.frequency.value = f; const fl = AC.createBiquadFilter(); fl.type = 'lowpass'; fl.frequency.value = 1800; o.connect(fl); fl.connect(N.hg); o.start(); }
  mNext = AC.currentTime + .1;
  } catch (e) { audioErr = 'init: ' + e; console.warn('audio init', e); }
}

export function setMuted(m) { G.muted = m; if (MG) MG.gain.value = m ? 0 : .85; }
const mf = n => 440 * Math.pow(2, (n - 69) / 12);
function env(g, t, a, d, v) { g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(v, t + a); g.gain.exponentialRampToValueAtTime(.0001, t + a + d); }
function tone(f, t, d, type, v, cut, bus) { const o = AC.createOscillator(), g = AC.createGain(); o.type = type; o.frequency.value = f; let n = o; if (cut) { const fl = AC.createBiquadFilter(); fl.type = 'lowpass'; fl.frequency.value = cut; o.connect(fl); n = fl; } n.connect(g); g.connect(bus || BUS); env(g, t, .006, d, v); o.start(t); o.stop(t + d + .1); }
function noise(t, d, v, type, f, bus) { const s = AC.createBufferSource(); s.buffer = NBUF; const fl = AC.createBiquadFilter(); fl.type = type; fl.frequency.value = f; const g = AC.createGain(); s.connect(fl); fl.connect(g); g.connect(bus || BUS); env(g, t, .003, d, v); s.start(t, Math.random()); s.stop(t + d + .1); }
function kick(t, v) { const o = AC.createOscillator(), g = AC.createGain(); o.frequency.setValueAtTime(140, t); o.frequency.exponentialRampToValueAtTime(42, t + .14); o.connect(g); g.connect(BUS); env(g, t, .003, .28, v); o.start(t); o.stop(t + .35); }
const SONG = [
  { bpm: 104, ch: [[57, 60, 64], [53, 57, 60], [48, 52, 55], [55, 59, 62]], rt: [45, 41, 36, 43], play(s, t, q) { const bar = s >> 4, i = s & 15, c = this.ch[bar], r = this.rt[bar];
    if (i % 8 === 0) kick(t, .55); if (i === 4 || i === 12) { noise(t, .16, .22, 'highpass', 1400); tone(185, t, .07, 'triangle', .1); } if (i % 2 === 1) noise(t, .03, .05, 'highpass', 7000);
    if (i % 2 === 0 || i === 3 || i === 11) tone(mf(r), t, q * 1.7, 'sawtooth', .14, 600); tone(mf(c[i % 3] + 12 + (i >> 3) * 12), t, q * .8, 'square', .028, 2600);
    if (i === 0) for (const n of c) { tone(mf(n), t, q * 15, 'sawtooth', .022, 1200); tone(mf(n) * 1.004, t, q * 15, 'sawtooth', .022, 1200); } } },
  { bpm: 78, ch: [[62, 65, 69, 72], [59, 65, 67, 71], [60, 64, 67, 71], [57, 61, 64, 67]], rt: [38, 43, 36, 45], play(s, t, q) { const bar = s >> 4, i = s & 15, c = this.ch[bar], r = this.rt[bar];
    if (i === 0 || i === 10) kick(t, .45); if (i === 4 || i === 12) noise(t, .12, .12, 'bandpass', 1800); if (i % 4 === 2) noise(t, .025, .035, 'highpass', 6000);
    if (i === 0 || i === 7 || i === 8) tone(mf(r), t, q * 3, 'sine', .22); if (i === 0 || i === 9) for (const n of c) tone(mf(n), t, q * 5, 'triangle', .03, 1600);
    if (i % 2 === 0 && Math.random() < .35) tone(mf(pick([69, 72, 74, 76, 79, 81])), t, q * 2, 'sine', .045); if (Math.random() < .08) noise(t, .01, .03, 'highpass', 3000); } },
  // Zora's set in the Coral Club: four on the floor, a bass that answers, chords on the off beat
  { bpm: 123, ch: [[57, 60, 64, 67], [57, 60, 65, 69], [55, 59, 62, 67], [52, 59, 62, 64]], rt: [33, 41, 31, 40], n: 0, play(s, t, q) { const bar = s >> 4, i = s & 15, c = this.ch[bar], r = this.rt[bar]; if (s === 0) this.n++; const big = this.n % 4 !== 3 || bar > 1;
    if (i % 4 === 0 && big) kick(t, .62); if (i === 4 || i === 12) { noise(t, .11, .2, 'bandpass', 1700); noise(t + .012, .09, .12, 'highpass', 2600); } if (i % 4 === 2) noise(t, .05, .075, 'highpass', 7600); else if (i % 2) noise(t, .02, .03, 'highpass', 9000);
    if ([2, 3, 6, 10, 11, 14].includes(i)) tone(mf(r + (i === 11 ? 12 : i === 14 ? 7 : 0)), t, q * 1.3, 'sawtooth', .16, 520); if (i === 3 || i === 6 || i === 11) for (const n of c) { tone(mf(n + 12), t, q * 1.1, 'sawtooth', .02, 2300); tone(mf(n + 12) * 1.006, t, q * 1.1, 'sawtooth', .02, 2300); }
    if (this.n % 2 === 0 && i % 2 === 0) tone(mf(c[(i / 2 + bar) % 4] + 24), t, q * .9, 'square', .017, 3200); } }
];
export function sfx(n, v) {
  if (!AC || G.muted) return; v = v == null ? 1 : clamp(v, 0, 1.5); const t = AC.currentTime;
  if (n === 'crash') { noise(t, .22, Math.min(.5, .25 * v), 'lowpass', 900, SG); tone(70, t, .12, 'sine', Math.min(.4, .2 * v), 0, SG); }
  else if (n === 'boom') { noise(t, 1.3, .7 * v, 'lowpass', 500, SG); tone(55, t, .6, 'sine', .5 * v, 0, SG); }
  else if (n === 'thunder') { noise(t, 2.6, .55 * v, 'lowpass', 220, SG); noise(t + .1, 1.4, .3 * v, 'lowpass', 600, SG); }
  else if (n === 'door') noise(t, .05, .2, 'bandpass', 900, SG);
  else if (n === 'step') noise(t, .05, .05 * v, 'lowpass', 900, SG);
  else if (n === 'chime') { tone(988, t, .12, 'square', .06, 4000, SG); tone(1319, t + .08, .2, 'square', .06, 4000, SG); }
  else if (n === 'pass') [523, 659, 784, 1047].forEach((f, i) => tone(f, t + i * .09, .25, 'square', .07, 3000, SG));
  else if (n === 'fail') [392, 330, 262].forEach((f, i) => tone(f, t + i * .14, .3, 'triangle', .12, 0, SG));
  else if (n === 'honk') { tone(392, t, .22, 'square', .05, 1500, SG); tone(494, t, .22, 'square', .05, 1500, SG); }
  else if (n === 'cash') { tone(1568, t, .08, 'square', .05, 5000, SG); tone(2093, t + .06, .15, 'square', .05, 5000, SG); }
  else if (n === 'tram') { for (const k of [0, .16]) { tone(1245, t + k, .22, 'triangle', .1 * v, 0, SG); tone(2093, t + k, .14, 'sine', .05 * v, 0, SG); } }
  else if (n === 'spray') noise(t, .8, .2, 'highpass', 3000, SG);
  else if (n === 'whoosh') noise(t, .6, .18, 'bandpass', 600, SG);
  else if (n === 'siren1') { tone(720, t, .2, 'triangle', .06, 0, SG); tone(960, t + .2, .2, 'triangle', .06, 0, SG); }
  else if (n === 'text') { tone(1760, t, .05, 'sine', .08, 0, SG); tone(2349, t + .07, .08, 'sine', .08, 0, SG); }
  // fighting and equipment
  else if (n === 'swing') noise(t, .14, .12, 'bandpass', 900, SG);
  else if (n === 'punch') { noise(t, .09, .45, 'lowpass', 420, SG); tone(95, t, .1, 'sine', .35, 0, SG); }
  else if (n === 'thwack') { noise(t, .12, .5, 'bandpass', 750, SG); tone(150, t, .12, 'triangle', .3, 0, SG); }
  else if (n === 'slash') { noise(t, .1, .25, 'highpass', 2800, SG); noise(t + .03, .08, .2, 'lowpass', 500, SG); }
  else if (n === 'pistol') { noise(t, .16, .6, 'lowpass', 2600, SG); tone(120, t, .09, 'sine', .45, 0, SG); noise(t + .02, .35, .12, 'lowpass', 500, SG); }
  else if (n === 'smg') { noise(t, .08, .45, 'lowpass', 3200, SG); tone(140, t, .05, 'sine', .3, 0, SG); }
  else if (n === 'copshot') { noise(t, .14, .5 * v, 'lowpass', 2000, SG); tone(105, t, .08, 'sine', .35 * v, 0, SG); }
  else if (n === 'empty') tone(2400, t, .02, 'square', .05, 0, SG);
  else if (n === 'reload') { noise(t, .04, .2, 'bandpass', 2500, SG); noise(t + .45, .05, .25, 'bandpass', 1800, SG); }
  else if (n === 'equip') noise(t, .05, .15, 'bandpass', 1600, SG);
  else if (n === 'pickup') { tone(880, t, .08, 'square', .06, 3000, SG); tone(1320, t + .07, .14, 'square', .06, 3000, SG); }
  else if (n === 'alarm') { for (let i = 0; i < 6; i++) { tone(1480, t + i * .22, .11, 'square', .05 * v, 5000, SG); tone(1175, t + i * .22 + .11, .11, 'square', .05 * v, 5000, SG); } }
  else if (n === 'rotor') noise(t, .07, .22 * v, 'lowpass', 160, SG);
  else if (n === 'cuff') { noise(t, .04, .25, 'bandpass', 3200, SG); noise(t + .12, .04, .25, 'bandpass', 2800, SG); }
  else if (n === 'glass') { noise(t, .25, .35, 'highpass', 3500, SG); tone(2600, t, .06, 'triangle', .08, 0, SG); }
  else if (n === 'pour') { noise(t, .7, .12, 'bandpass', 1900, SG); tone(420, t, .6, 'sine', .03, 0, SG); }
  else if (n === 'zap') { tone(62, t, .3, 'sawtooth', .16, 400, SG); noise(t, .06, .3, 'bandpass', 1100, SG); }
  else if (n === 'static') noise(t, .14, .07 * v, 'bandpass', 2600, SG);
  else if (n === 'alert') { tone(660, t, .1, 'square', .05, 3000, SG); tone(880, t + .1, .16, 'square', .05, 3000, SG); }
  else if (n === 'eat') { noise(t, .06, .15, 'bandpass', 1400, SG); noise(t + .15, .06, .15, 'bandpass', 1200, SG); noise(t + .3, .06, .12, 'bandpass', 1300, SG); }
  else if (n === 'zip') noise(t, .35, .14, 'bandpass', 2200, SG);
  else if (n === 'clap') noise(t, .045, .22 * v, 'bandpass', 1500, SG);
  else if (n === 'shutter') { noise(t, .03, .3, 'highpass', 3000, SG); noise(t + .09, .05, .22, 'bandpass', 1800, SG); }
  // a church organ, one short piece of a chord at a time (v: how loud), changing every two seconds
  else if (n === 'organ') { const c = [[131, 196, 262, 330], [147, 220, 294, 349], [98, 196, 247, 294], [110, 220, 262, 330]][Math.floor(G.T / 2.1) % 4]; for (const f of c) { tone(f, t, .3, 'triangle', .012 + .05 * v, 0, SG); if (v > .5) tone(f * 2, t, .26, 'sine', .022 * v, 0, SG); } }
  else if (n === 'hurt') { noise(t, .1, .35, 'lowpass', 300, SG); tone(70, t, .12, 'sine', .3, 0, SG); }
}
let stepPh = 0;
export function audioUpdate(dt, hornOn) {
  if (!AC) return; const t = AC.currentTime, play = G.state === 'play' || G.state === 'cut', inCar = player.mode === 'car' && player.car && G.state === 'play', q = ppos();
  const L = AC.listener, cp = camera.position, dir = camera.getWorldDirection(_d);
  if (L.positionX) { L.positionX.value = cp.x; L.positionY.value = cp.y; L.positionZ.value = cp.z; L.forwardX.value = dir.x; L.forwardY.value = dir.y; L.forwardZ.value = dir.z; L.upX.value = 0; L.upY.value = 1; L.upZ.value = 0; } else { L.setPosition(cp.x, cp.y, cp.z); L.setOrientation(dir.x, dir.y, dir.z, 0, 1, 0); }
  if (inCar) { const c = player.car, sp = Math.abs(c.vf || 0), gear = Math.min(4, Math.floor(sp / 95)), rpm = .22 + (sp - gear * 95) / 95 * .78 + c.inp.t * .08;
    N.eo1.frequency.setTargetAtTime(44 + rpm * 110, t, .04); N.eo2.frequency.setTargetAtTime(22 + rpm * 55, t, .04); N.ef.frequency.setTargetAtTime(380 + rpm * 1400 + c.inp.t * 500, t, .05); N.eg.gain.setTargetAtTime(.05 + c.inp.t * .045, t, .08);
    N.screech.g.gain.setTargetAtTime((c.screech || 0) * .16, t, .05); N.wind.g.gain.setTargetAtTime(Math.min(1, sp / 440) * .1, t, .2); }
  else { N.eg.gain.setTargetAtTime(0, t, .1); N.screech.g.gain.setTargetAtTime(0, t, .05); N.wind.g.gain.setTargetAtTime(.012, t, .3);
    if (G.state === 'play' && player.moving) { stepPh += dt * Math.hypot(player.vx, player.vy) * .045; if (stepPh > 1) { stepPh -= 1; sfx('step', G.wet > .3 ? 1.4 : 1); } } }
  N.rain.g.gain.setTargetAtTime(play && !G.winter ? G.rain * (INN.z && INN.z.indoor ? .05 : .14) : 0, t, .4);   // snow falls without a sound
  const beach = 0; N.waves.g.gain.setTargetAtTime(play ? beach * (.05 + .035 * Math.sin(G.T * .55)) : 0, t, .3);
  N.city.g.gain.setTargetAtTime(play ? (1 - beach) * (.03 + (1 - G.night) * .02) : 0, t, .5);
  if (G.thunder) { G.thunder = 0; setTimeout(() => sfx('thunder', .8 + Math.random() * .4), 400 + Math.random() * 1600); }
  let best = null, bd = 1e9; for (const o of G.cars) if (o.siren && !o.dead) { const d = dist(o.x, o.y, q.x, q.y); if (d < bd) { bd = d; best = o; } }
  if (best && play) { if (N.sp.positionX) { N.sp.positionX.value = best.x; N.sp.positionY.value = best.gh + 12; N.sp.positionZ.value = best.y; } else N.sp.setPosition(best.x, best.gh + 12, best.y); N.sg.gain.setTargetAtTime(.09, t, .1); N.so.frequency.setTargetAtTime((G.T * 2.2 | 0) % 2 ? 960 : 720, t, .04); } else N.sg.gain.setTargetAtTime(0, t, .2);
  N.hg.gain.setTargetAtTime(inCar && hornOn ? .09 : 0, t, .02);
  // radio
  // (inside the club it is Zora's music, while somebody talks a little further away)
  const club = INN.z && INN.z.name === 'club' && INN.z.mode === 'party' && play && !G.muted, on = G.station < 2 && inCar && !G.muted; BUS.gain.setTargetAtTime(club ? G.state === 'cut' ? .16 : .42 : on ? .45 : 0, t, .25);
  if (!on && !club) { mNext = t + .05; return; } const S = SONG[club ? 2 : G.station], qn = 60 / S.bpm / 4; if (mNext < t) mNext = t + .02; while (mNext < t + .15) { S.play(mStep, mNext, qn); mNext += qn; mStep = (mStep + 1) % 64; }
}
const _d = new THREE.Vector3();
