// Port Solana: boot and main loop.
import { G, ppos, clamp, lerp, rnd, M as MET } from './core.js';
import { initGfx, applyQuality, resizeGfx, setDynRes, renderFrame, updateEnv, beginFx, endFx, GQ, setLetterbox, streamCity, streamStats } from './gfx.js';
import { updateCars, syncCars, carSpawnTick, fillSpots, spawnTraffic } from './vehicles.js';
import { updatePeds, syncPeds, carPed, pedSpawnTick, witness, streetDebug } from './people.js';
import { savedCount, updateGame, updateCamera, hud, drawMini, resizeMini, syncHeroes, targets, startGame, setOnQuality, hornOn, isTouch, debug } from './game.js';
import { initAudio, audioUpdate } from './audio.js';
import { initTransit, tickTransit, transitDebug } from './transit.js';
import { load, neon, player, camS, groundH, SEASONS, winterNow } from './core.js';
import { loadAvatars, AV } from './avatars.js';
import { initCrowd, updateCrowd, crowdStats } from './crowd.js';
import { combatDebug, setAttack, selectWeapon } from './combat.js';
import { initPWA } from './pwa.js';
import { initHere, goOn, lastPlace, tired } from './here.js';
import { setsTick } from './sets.js';
import { roomsTick } from './rooms.js';
import { parkTick } from './park.js';
import { landmarksTick } from './landmarks.js';
import { uTick } from './utower.js';
import { sets3Tick } from './sets3.js';
import { cockpitTick } from './cockpit.js';

const $ = s => document.querySelector(s);
const saved = load();
if (saved && saved.quality) G.quality = saved.quality;
if (saved && SEASONS.includes(saved.season)) G.season = saved.season;
G.winter = winterNow();
initGfx($('#c'));
const autoLevel = () => isTouch ? tired() ? 'low' : 'medium' : 'high';
applyQuality(G.quality === 'auto' ? autoLevel() : G.quality);
setOnQuality(q => applyQuality(q === 'auto' ? autoLevel() : q));
addEventListener('resize', () => { resizeGfx(); resizeMini(); }); resizeMini();
loadAvatars(); initCrowd(); initPWA();
const focus = () => G.state === 'title' ? MET(140, 20) : ppos();
fillSpots(true, focus());
function populate() { const f = focus(); streamCity(f.x, f.y, true); fillSpots(true, f); for (let i = 0; i < 14; i++) spawnTraffic(f, true); pedSpawnTick(f, true); }
populate();
streamCity(focus().x, focus().y, true);
try { initTransit(); } catch (err) { console.warn('transit', err); }
if (saved && (saved.story || saved.cash)) $('#cont').textContent = `Saved game: $${(saved.cash || 0).toLocaleString()} and ${savedCount(saved).join(' of ')} story missions done. Pick anyone to continue.`;
document.querySelectorAll('#start .go').forEach(b => b.addEventListener('click', e => { e.currentTarget.blur(); initAudio(); const ci = +e.currentTarget.dataset.c; startGame(ci, lastPlace(ci)); }));
initHere($('#c')); const straightOn = goOn();

let last = performance.now(), spawnT = 0, ema = .016, perfT = 0, letter = 0, first = true;
// automatic quality: each 4-second stretch of play is judged on its average frame time (after an 8-second warm-up,
// so loading hiccups at the start do not count). Slow stretches step quality down; three fast ones in a row step it
// back up, but never above the device's starting level and never to a level that was already too slow twice.
let winSum = 0, winN = 0, playT = 0, fastWins = 0, lastDown = -1e9; const downs = {}, LV = ['low', 'medium', 'high'];
function autoTune(avg, now) {
  const i = LV.indexOf(GQ.level), cap = LV.indexOf(autoLevel());
  if ((i === 2 && avg > .036) || (i === 1 && avg > .042)) { downs[LV[i]] = (downs[LV[i]] || 0) + 1; lastDown = now; fastWins = 0; applyQuality(LV[i - 1], true); return; }
  if (i >= 0 && i < cap && avg < .02 && (downs[LV[i + 1]] || 0) < 2 && now - lastDown > 30000) { if (++fastWins >= 3) { fastWins = 0; applyQuality(LV[i + 1], true); } }
  else fastWins = 0;
}
// dynamic resolution (automatic quality only): every 1.5 s of play, frames averaging over ~20 ms cost a quarter of a pixel of
// resolution; a smooth, quiet stretch earns it back, but if a step up has to be taken back within 20 s that level is not tried again for a minute
let dyW = 0, dyN = 0, dyBad = 0, dyCool = 0, dyUpAt = -1e9, dyBlock = 0;
function dynRes(raw, now) {
  dyW += raw; dyN++; if (raw > .026) dyBad++; dyCool -= raw; if (dyW < 1.5) return;
  const avg = dyW / dyN, bad = dyBad; dyW = dyN = dyBad = 0; if (G.quality !== 'auto' || playT < 6 || dyCool > 0) return;
  const eff = GQ.pr * (GQ.dyn || 1);
  if (avg > .0205 || bad > 12) { if (setDynRes(eff - .25)) { dyCool = 3; if (now - dyUpAt < 20000) dyBlock = now + 60000; } }
  else if (avg < .0175 && bad < 2 && now > dyBlock && eff < GQ.pr - .01) { if (setDynRes(eff + .25)) { dyCool = 6; dyUpAt = now; } }
}
let simErrs = 0; const simErr = err => { if (simErrs++ < 3) setTimeout(() => { throw err; }); }, part = f => { try { f(); } catch (err) { simErr(err); } };
function frame(now) {
  requestAnimationFrame(frame);
  const raw = Math.min(.05, (now - last) / 1000); last = now; ema = lerp(ema, raw, .05);
  if (G.state === 'play' || G.state === 'cut') { playT += raw; winSum += raw; winN++; dynRes(raw, now); }
  const live = G.state === 'play' || G.state === 'dead' || G.state === 'title' || G.state === 'cut';
  if (live) {
    G.slowT -= raw; const tgt = G.slowT > 0 && G.cars.some(c => c.driver === 'player' && c.air) ? .5 : G.tsTarget; G.ts = lerp(G.ts, tgt, .15); const dt = raw * G.ts;
    // one broken step must not stop the picture: each part runs on its own, and the first few errors are still reported
    try { updateGame(dt, raw); } catch (err) { simErr(err); } try { updateCars(dt); carPed(); } catch (err) { simErr(err); } try { updatePeds(dt); } catch (err) { simErr(err); }
    for (let i = G.parts.length - 1; i >= 0; i--) { const p = G.parts[i]; p.life -= dt; if (p.life <= 0) { G.parts.splice(i, 1); continue; } p.x += p.vx * dt; p.y += p.vy * dt; p.h += p.vh * dt; if (p.fire) { p.vh -= 200 * dt; if (p.h < 0) { p.h = 0; p.vh *= -.3; } } else { p.vx *= .98; p.vy *= .98; } }
    if (G.needPopulate) { G.needPopulate = false; populate(); }
    try { tickTransit(dt); } catch (err) { simErr(err); }
    spawnT -= raw; if (spawnT <= 0) { spawnT = .4; const f = focus(); carSpawnTick(f); pedSpawnTick(f, false); }
  }
  perfT += raw; if (perfT > 4) { perfT = 0; const avg = winN > 30 ? winSum / winN : 0; winSum = 0; winN = 0; if (G.quality === 'auto' && avg && playT > 8) autoTune(avg, now); }
  part(() => updateCamera(raw)); part(() => updateEnv(raw * G.ts, raw)); part(() => landmarksTick(raw)); part(uTick); part(() => roomsTick(raw));
  part(beginFx); part(setsTick); part(() => sets3Tick(G.T)); part(() => parkTick(raw)); part(() => syncCars(raw)); part(() => updateCrowd(raw)); part(syncPeds); part(syncHeroes); part(() => cockpitTick(raw)); part(() => endFx(raw, G.state === 'title' ? [] : targets()));
  letter = lerp(letter, G.state === 'cut' ? .11 : 0, .08); setLetterbox(letter);
  if (!G.lost) renderFrame();   // (the graphics card has let go of the picture: here.js starts again)
  if (G.state !== 'title') { part(() => hud(raw)); part(drawMini); }
  try { audioUpdate(raw, hornOn); } catch (err) { if (!window.__audioErr) { window.__audioErr = String(err); console.warn('audio', err); } }
  if (first) { first = false; const l = $('#loading'); if (l && !straightOn) l.classList.add('hide'); }
}
requestAnimationFrame(frame);
// sim(seconds): steps the game logic without drawing (used by automated tests on slow machines)
const sim = sec => { let st = 0; for (let t = 0; t < sec; t += 1 / 30) { updateGame(1 / 30, 1 / 30); updateCars(1 / 30); carPed(); updatePeds(1 / 30); st -= 1 / 30; if (st <= 0) { st = .4; const f = focus(); carSpawnTick(f); pedSpawnTick(f, false); } } };
const tp = (x, y, yaw) => { if (player.car) { player.car.x = x; player.car.y = y; } player.x = x; player.y = y; if (yaw !== undefined) { camS.yaw = yaw; player.a = yaw; } camS.x = x - Math.cos(camS.yaw) * 50; camS.z = y - Math.sin(camS.yaw) * 50; camS.y = groundH(x, y) + 30; };
window.__ps = { AV, transit: transitDebug, autoQ: { autoTune, GQ, downs }, streamStats, streamCity, G, startGame, tp, M: MET, camS, debug, neon, player, crowdStats, witness, sim, ev: streetDebug, combat: combatDebug, setAttack, selectWeapon, info: () => { const r = document.querySelector('#c'); return window.__ri ? window.__ri() : null; } };
