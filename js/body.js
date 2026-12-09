// Port Solana: what the heroes can do with their bodies. Sit on a bench (your partner takes the other seat),
// sit on the ground, lie down, and moves you pick from a menu (B, or MOVES on touch screens): wave, cheer, clap,
// dance, cross your arms, shrug, a phone call and a selfie. Moving stops a move; E stands you up from a bench.
import { G, player, angDiff, pushOut, pick } from './core.js';
import { seatNear, seatFree, seatPair } from './people.js';
import { C, together, bond } from './love.js';
import { toast, subtitle, me, pal } from './game.js';
import { heroAct } from './combat.js';
import { sfx } from './audio.js';
import { SEAT } from './avatars.js';
const $ = s => document.querySelector(s);

export const MOVES = [
  { k: 'sit', n: 'Sit', key: '1' }, { k: 'lie', n: 'Lie down', key: '2' }, { k: 'wave', n: 'Wave', key: '3' }, { k: 'cheer', n: 'Cheer', key: '4' },
  { k: 'clap', n: 'Clap', key: '5' }, { k: 'dance', n: 'Dance', key: '6' }, { k: 'fold', n: 'Cross arms', key: '7' }, { k: 'shrug', n: 'Shrug', key: '8' },
  { k: 'phone', n: 'Phone call', key: '9' }, { k: 'selfie', n: 'Selfie', key: '0' }];
const LOOP = { wave: 1.6, cheer: 1.4, clap: 2.4 };   // cycles per second
const JOIN = new Set(['wave', 'cheer', 'clap', 'dance']);   // your partner does these with you
const HERO = { gone: false, mode: 'hero' }, PAL = { gone: false, mode: 'hero' };   // seat markers, so pedestrians leave those seats alone
const RISE = .45;
// body: sit, groundsit or lie. emo: an arm move or dance. go: walking over to a bench. rise: standing up again
export const B = { body: null, bw: 0, emo: null, ek: null, ew: 0, et: 0, go: null, rise: 0, seat: null, from: null, to: null, shotT: 0, lineT: 0, clapPh: 0 };

const busy = () => G.state !== 'play' || player.mode !== 'foot' || player.downT > 0 || player.surr;
const face = s => ({ x: Math.cos(s.a), y: Math.sin(s.a) });
// where you stand in front of a seat, clear of the bench
const standPt = s => { const f = face(s); return { x: s.x + f.x * 13, y: s.y + f.y * 13 }; };
// the nearest free bench seat within reach (or the other seat on that bench)
export function benchNear() {
  if (busy() || B.body || B.go) return null;
  const s = seatNear(player.x, player.y, 26); if (!s) return null;
  return seatFree(s) ? s : seatFree(seatPair(s)) ? seatPair(s) : null;
}
export const seated = () => !!(B.body || B.go || B.rise > 0);

/* ---------- starting and stopping ---------- */
export function doMove(k) {
  closeMoves(); if (busy()) return;
  if ((k === 'sit' || k === 'lie') && G.wanted > 0) { toast('Not with the police after you.', 1.8); return; }
  if (k === 'sit' || k === 'lie') {
    if (B.body === k || (k === 'sit' && B.body === 'groundsit')) { standUp(); return; }
    if (B.body || B.go) endNow();
    if (B.emo === 'dance') stopEmo();
    if (k === 'sit') { const s = benchNear(); if (s) { sitOn(s); return; } if (seatNear(player.x, player.y, 26)) toast('That bench is taken.', 1.6); k = 'groundsit'; }
    B.body = k; B.bw = 0; player.vx = player.vy = 0; palJoin(k); return;
  }
  if (B.emo === k) { stopEmo(); return; }
  if (k === 'dance' && (B.body || B.go)) endNow();
  B.emo = B.ek = k; B.et = 0; B.ew = Math.min(B.ew, .3); B.lineT = 0;
  if (k === 'selfie') B.shotT = 1.1;
  if (k === 'phone') sfx('text', .6);
  palEmo(k);
}
function sitOn(s) {
  s.occ = HERO; B.seat = s; const p = standPt(s);
  B.go = { stage: Math.hypot(p.x - player.x, p.y - player.y) > 3 ? 0 : 1, t: 0, x: p.x, y: p.y }; B.body = 'sit'; B.bw = 0;
  if (B.go.stage === 1) B.from = { x: player.x, y: player.y };
  palJoin('sit');
}
export function standUp() {
  if (!B.body) return; if (B.go) { endNow(); return; }
  B.rise = RISE; B.from = { x: player.x, y: player.y }; B.to = B.seat ? standPt(B.seat) : { x: player.x, y: player.y }; palRise();
}
function stopEmo() { if (B.emo === 'phone' || B.emo === 'selfie') palEmo(null); if (JOIN.has(B.emo)) palEmo(null); if (B.emo === 'selfie') palRise(); B.emo = null; }
// end everything at once: dying, getting arrested, cutscenes, getting into a car
export function endNow() {
  if (B.seat) { if (B.seat.occ === HERO) B.seat.occ = null; if (B.body === 'sit' && !B.go) { const q = standPt(B.seat); player.x = q.x; player.y = q.y; } }
  B.body = null; B.bw = 0; B.go = null; B.rise = 0; B.seat = null; B.emo = B.ek = null; B.ew = 0; palReset();
}
export const resetBody = endNow;

/* ---------- every frame, from updatePlayer: returns true while the hero is held in place ---------- */
export function bodyTick(dt, m) {
  if (!B.body && !B.emo && !B.go && B.rise <= 0 && B.ew <= 0) return false;
  const act = heroAct(); if (act && act.w > .1) { endNow(); return false; }   // you swung or aimed
  if (G.wanted > 0 && B.body && B.rise <= 0) standUp();
  B.et += dt; emoTick(dt, m);
  if (B.go) return goTick(dt);
  if (B.rise > 0) {
    B.rise -= dt; const f = 1 - Math.max(0, B.rise) / RISE; B.bw = 1 - f;
    if (B.from && B.to) { const e = f * f * (3 - 2 * f); player.x = B.from.x + (B.to.x - B.from.x) * e; player.y = B.from.y + (B.to.y - B.from.y) * e; }
    if (B.rise <= 0) { if (B.seat && B.seat.occ === HERO) B.seat.occ = null; B.seat = null; B.body = null; B.bw = 0; B.from = B.to = null; }
    hold(); return true;
  }
  if (B.body) { if (m > .3) { standUp(); hold(); return true; } B.bw = Math.min(1, B.bw + dt * 2.4); hold(); return true; }
  return false;
}
function hold() { player.vx = player.vy = 0; player.moving = false; player.run = false; }
function goTick(dt) {
  const g = B.go, s = B.seat; g.t += dt;
  if (g.stage === 0) {   // walk up to the front of the bench
    const dx = g.x - player.x, dy = g.y - player.y, d = Math.hypot(dx, dy);
    if (d > 2.5 && g.t < 3) { const sp = 34, st = Math.min(sp * dt, d); player.a = Math.atan2(dy, dx); player.vx = dx / d * sp; player.vy = dy / d * sp; player.x += dx / d * st; player.y += dy / d * st;
      const r = pushOut(player.x, player.y, 7); if (r) { player.x += r[0]; player.y += r[1]; } player.moving = true; player.run = false; return true; }
    g.stage = 1; g.t = 0; B.from = { x: player.x, y: player.y };
  }
  // turn round and sit back onto the seat
  const f = Math.min(1, g.t / .6), e = f * f * (3 - 2 * f); player.x = B.from.x + (s.x - B.from.x) * e; player.y = B.from.y + (s.y - B.from.y) * e;
  player.a += angDiff(s.a, player.a) * Math.min(1, dt * 10); B.bw = Math.max(B.bw, e); hold();
  if (f >= 1) { B.go = null; player.a = s.a; }
  return true;
}
function emoTick(dt, m) {
  if (B.emo && m > .3 && !B.body) stopEmo();   // walking off ends a move
  B.ew = B.emo ? Math.min(1, B.ew + dt * 5) : Math.max(0, B.ew - dt * 5); if (!B.emo && B.ew <= 0) B.ek = null;
  if (!B.emo) return;
  if (B.emo === 'clap') { const ph = (B.et * LOOP.clap) % 1; if (B.clapPh < .5 && ph >= .5) sfx('clap', .9); B.clapPh = ph; }
  if (B.emo === 'phone') { B.lineT -= dt; if (B.lineT <= 0) { B.lineT = 3.2 + Math.random() * 2.5; subtitle(me().name, pick(CALL)); } }
  if (B.emo === 'selfie' && B.shotT > 0) { B.shotT -= dt; if (B.shotT <= 0) snap(); }
  if (B.emo === 'selfie' && B.et > 2.6) stopEmo();
}
const CALL = ['Hey, it is me. Call me back.', 'No. No. Absolutely not.', 'Yeah... yeah. Uh huh.', 'I am fine, I promise. I eat vegetables.', 'Did you see the news? That was not me.', 'I cannot talk right now. Okay, I can talk a little.', 'Tell him I said hi. Actually, do not.', 'Wait, say that again?', 'Okay, love you, bye.'];
function snap() {
  sfx('shutter'); const fl = $('#flash'); if (fl) { fl.classList.remove('go'); void fl.offsetWidth; fl.classList.add('go'); }
  G.selfies = (G.selfies || 0) + 1;
  if (together() && C.ek === 'peace') { toast(`Selfie with ${pal().name}`, 2.2); if (G.T > (snap.cd || 0)) { snap.cd = G.T + 120; bond(1, 'Selfie together'); } }
  else toast(pick(['Selfie taken', 'Looking good', 'One for the album']), 2);
}

/* ---------- what the renderer gets ---------- */
const emoAct = (k, t, w) => k && k !== 'dance' && w > .01 ? { pose: k, ph: LOOP[k] ? (t * LOOP[k]) % 1 : 0, w, phone: k === 'phone' || k === 'selfie' } : null;
const bodyPose = (k, w) => k && w > .01 ? { pose: k, ph: 0, w, seat: k === 'lie' ? null : SEAT[k], lie: k === 'lie' } : null;
export function bodyAct() {
  if (G.state === 'dead' || player.mode !== 'foot') return null;
  const b = bodyPose(B.body, B.bw), e = emoAct(B.ek, B.et, B.ew), dance = B.emo === 'dance';
  if (!b && !e && !dance) return null;
  const mode = dance ? 'dance' : B.emo === 'phone' && B.ew > .5 ? 'talk' : null;
  if (b) { b.over = e; return { act: b, mode }; }
  return { act: e, mode };
}

/* ---------- your partner joins in ---------- */
const palFree = () => C.on && !C.hide && !C.inCar && !C.aim && together();
function palJoin(k) {
  if (!palFree()) return; palReset();
  const r = { x: -Math.sin(player.a), y: Math.cos(player.a) };   // the hero's right-hand side
  if (k === 'sit') { const o = seatPair(B.seat); if (!o || !seatFree(o)) return; o.occ = PAL; C.body = { k: 'sit', slot: o, x: o.x, y: o.y, a: o.a, via: standPt(o), t: 0 }; return; }
  const side = k === 'lie' ? 11 : 9; let x = player.x + r.x * side, y = player.y + r.y * side;
  if (pushOut(x, y, 4)) { x = player.x - r.x * side; y = player.y - r.y * side; } if (pushOut(x, y, 4)) return;
  C.body = { k, x, y, a: player.a, t: 0 };
}
function palEmo(k) {
  if (!k) { C.emo = null; return; } if (!palFree()) return;
  if (k === 'selfie') { const l = { x: Math.sin(player.a), y: -Math.cos(player.a) }; let x = player.x + l.x * 6 - Math.cos(player.a) * 1.5, y = player.y + l.y * 6 - Math.sin(player.a) * 1.5;
    if (!pushOut(x, y, 3) && !C.body) C.body = { k: null, x, y, a: player.a, t: 0 }; C.emo = C.ek = 'peace'; return; }
  if (JOIN.has(k)) { C.emo = C.ek = k; if (k === 'dance') C.mode = 'dance'; }
}
function palRise() { const pb = C.body; if (!pb) return; if (pb.k) pb.rise = true; else C.body = null; }
export const palStop = () => palReset();
function palReset() { const pb = C.body; if (pb && pb.slot && pb.slot.occ === PAL) { pb.slot.occ = null; if (C.bw > 0) { const q = standPt(pb.slot); C.x = q.x; C.y = q.y; } } C.body = null; C.bw = 0; C.emo = C.ek = null; C.ew = 0; }
// called from the partner's on-foot update; returns true while it moves them
export function palTick(dt) {
  C.ew = C.emo ? Math.min(1, (C.ew || 0) + dt * 4) : Math.max(0, (C.ew || 0) - dt * 5); if (!C.emo && C.ew <= 0) C.ek = null;
  if (C.emo === 'dance' && !C.body && !(B.emo === 'dance')) C.emo = null;
  const pb = C.body; if (!pb) return false;
  if (!together() && !pb.slot) { palReset(); return false; }
  if (pb.rise) { C.bw -= dt / RISE; C.spd = 0; C.mode = 'idle';
    if (C.bw <= 0) { if (pb.slot) { if (pb.slot.occ === PAL) pb.slot.occ = null; const q = standPt(pb.slot); C.x = q.x; C.y = q.y; } C.bw = 0; C.body = null; } return true; }
  pb.t += dt;
  const tgt = pb.via || pb, dx = tgt.x - C.x, dy = tgt.y - C.y, d = Math.hypot(dx, dy);
  if (d > 2 && C.bw <= 0 && pb.t < 5) { const sp = d > 40 ? 120 : 36, st = Math.min(sp * dt, d); C.x += dx / d * st; C.y += dy / d * st; C.a += angDiff(Math.atan2(dy, dx), C.a) * Math.min(1, dt * 8);
    C.spd = sp; C.mode = sp > 48 ? 'run' : 'walk'; const r = pushOut(C.x, C.y, 5); if (r) { C.x += r[0]; C.y += r[1]; } return true; }
  if (pb.via) { pb.via = null; pb.from = { x: C.x, y: C.y }; pb.st = 0; }
  if (pb.from) { pb.st += dt; const f = Math.min(1, pb.st / .6), e = f * f * (3 - 2 * f); C.x = pb.from.x + (pb.x - pb.from.x) * e; C.y = pb.from.y + (pb.y - pb.from.y) * e; if (f >= 1) pb.from = null; }
  else { C.x = pb.x; C.y = pb.y; }
  C.a += angDiff(pb.a, C.a) * Math.min(1, dt * 8); C.spd = 0; C.mode = C.emo === 'dance' ? 'dance' : 'idle';
  if (pb.k) C.bw = Math.min(1, (C.bw || 0) + dt * 2.4);
  return true;
}
export function palAct() {
  const pb = C.body, e = C.ek && C.ek !== 'dance' && C.ew > .01 ? { pose: C.ek, ph: LOOP[C.ek] ? (G.T * LOOP[C.ek] + .37) % 1 : 0, w: C.ew } : null;
  const b = pb && pb.k ? bodyPose(pb.k, C.bw) : null;
  if (b) { b.over = e; return b; } return e;
}

/* ---------- the moves menu ---------- */
let menu = false;
export const movesOpen = () => menu;
export function openMoves() {
  if (busy()) return; const L = $('#mvL'); if (!L) return; L.textContent = '';
  const bench = !!benchNear();
  for (const m of MOVES) { const b = document.createElement('button'), on = m.k === B.body || m.k === B.emo || (m.k === 'sit' && B.body === 'groundsit');
    const n = m.k === 'sit' ? (B.body === 'sit' || B.body === 'groundsit' ? 'Stand up' : bench ? 'Sit on bench' : 'Sit down') : m.k === 'lie' && B.body === 'lie' ? 'Get up' : m.n;
    const kb = document.createElement('b'); kb.textContent = m.key; b.append(kb, document.createTextNode(n)); b.classList.toggle('on', on);
    b.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); doMove(m.k); }); L.appendChild(b); }
  const t = ('ontouchstart' in window) || navigator.maxTouchPoints > 0, hint = $('#mvK');
  if (hint) hint.textContent = t ? 'Tap a move. Walking stops it. Tap MOVES again to close.' : 'Press 1 to 0 or click a move. B closes. Walking stops a move.';
  $('#moves').classList.remove('hide'); menu = true; sfx('equip', .5);
}
export function closeMoves() { const el = $('#moves'); if (el) el.classList.add('hide'); menu = false; }
let ready = false;
export function initBody() {
  if (ready) return; ready = true;
  addEventListener('keydown', e => { if (e.repeat || G.state !== 'play') return;
    if (e.code === 'KeyB') { menu ? closeMoves() : openMoves(); return; }
    if (!menu) return;
    if (e.code === 'Escape') { e.stopImmediatePropagation(); closeMoves(); return; }
    const d = /^Digit(\d)$/.exec(e.code); if (d) { e.stopImmediatePropagation(); const m = MOVES.find(x => x.key === d[1]); if (m) doMove(m.k); } }, true);
  const b = $('#bMoves'); if (b) b.addEventListener('pointerdown', e => { e.preventDefault(); menu ? closeMoves() : openMoves(); });
}
export const bodyDebug = { B, doMove, standUp, endNow, benchNear };
