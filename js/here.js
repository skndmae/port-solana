// Port Solana: back to where you were. A phone may close a web page in the middle of the game, because it needs the memory for
// something else, and then loads it again from the start. So the game writes down every few seconds where you are. After such a
// restart it goes straight on from there: the same spot, the same time of day, the last stage of the job. If you left by yourself,
// the title screen comes as always, and whoever you played last goes on from the same place.
import { G } from './core.js';
import { here, startGame, toast, isTouch } from './game.js';
import { avatarsReady } from './avatars.js';

const KEY = 'ps-here', MIN = 60000, now = () => Date.now();
const read = () => { try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { return null; } }, write = o => { try { localStorage.setItem(KEY, JSON.stringify(o)); } catch (e) { } };
const old = read() || {}, age = now() - (old.t || 0);
// did the page come back without you having left it? And when did that happen before, the last day
const back = !!old.t && !old.left && age < 3 * MIN, wanted = old.why === 'new'; let again = (old.again || []).filter(t => now() - t < 24 * 60 * MIN), off = false; if (back && !wanted) again.push(now());
const lately = m => again.filter(t => now() - t < m * MIN).length;
// closed twice or more today: this phone is short of memory, so the picture starts on its lightest setting
export const tired = () => lately(24 * 60) >= 2;
export function note(left) { if (G.state === 'title' || off) return; write({ ...here(), t: now(), left: left || document.hidden ? 1 : 0, again }); }
// start over from the same spot on purpose: after an update, or when the graphics card has lost the picture
export function restart(why) { note(); const r = G.state === 'title' ? null : read(); if (r) { r.left = 0; r.why = why; r.t = now(); write(r); } off = true; location.reload(); }

export function forget() { off = true; try { localStorage.removeItem(KEY); } catch (e) { } }   // (somebody else's progress comes in)

export function initHere(canvas) {
  setInterval(() => note(), 3000); addEventListener('pagehide', () => note(1)); document.addEventListener('visibilitychange', () => note());
  canvas.addEventListener('webglcontextlost', () => { G.lost = true; setTimeout(() => { if (document.hidden) document.addEventListener('visibilitychange', () => restart('gl'), { once: true }); else restart('gl'); }, 300); });
}
// whoever you played last, picked again on the title screen within two hours: on from where you were
export const lastPlace = ci => old.t && old.ci === ci && age < 120 * MIN ? old : null;
// after such a restart the game goes on by itself, and this returns true (but never round and round)
export function goOn() {
  if (!back) return false; write({ ...old, left: 1, again }); if (!wanted && lately(10) > 3) return false;
  const L = document.querySelector('#loading'), t0 = now(); if (L) L.textContent = 'One moment. Back to where you were…'; document.querySelector('#start').classList.add('hide');
  const go = () => { if (!avatarsReady && now() - t0 < 15000) { setTimeout(go, 150); return; } startGame(old.ci || 0, { ...old, auto: 1 }); if (L) L.classList.add('hide'); setTimeout(() => toast(wanted ? 'Updated. You are back where you were' : `Your ${isTouch ? 'phone' : 'browser'} had to close the game for a moment. You are back where you were`, 5), 900); };
  go(); return true;
}
