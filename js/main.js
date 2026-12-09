// Port Solana: boot and main loop.
import { G, ppos, clamp, lerp, rnd, M as MET } from './core.js';
import { initGfx, applyQuality, resizeGfx, renderFrame, updateEnv, beginFx, endFx, GQ, setLetterbox, streamCity, streamStats } from './gfx.js';
import { updateCars, syncCars, carSpawnTick, fillSpots, spawnTraffic } from './vehicles.js';
import { updatePeds, syncPeds, carPed, pedSpawnTick, witness, streetDebug } from './people.js';
import { updateGame, updateCamera, hud, drawMini, resizeMini, syncHeroes, targets, startGame, setOnQuality, hornOn, isTouch, debug } from './game.js';
import { initAudio, audioUpdate } from './audio.js';
import { load, neon, player, camS, groundH } from './core.js';
import { loadAvatars } from './avatars.js';
import { initCrowd, updateCrowd, crowdStats } from './crowd.js';
import { combatDebug, setAttack, selectWeapon } from './combat.js';

const $ = s => document.querySelector(s);
const saved = load();
if (saved && saved.quality) G.quality = saved.quality;
initGfx($('#c'));
const autoLevel = () => isTouch ? 'medium' : 'high';
applyQuality(G.quality === 'auto' ? autoLevel() : G.quality);
setOnQuality(q => applyQuality(q === 'auto' ? autoLevel() : q));
addEventListener('resize', () => { resizeGfx(); resizeMini(); }); resizeMini();
loadAvatars(); initCrowd();
const focus = () => G.state === 'title' ? MET(140, 20) : ppos();
fillSpots(true, focus());
function populate() { const f = focus(); streamCity(f.x, f.y, true); fillSpots(true, f); for (let i = 0; i < 14; i++) spawnTraffic(f, true); pedSpawnTick(f, true); }
populate();
streamCity(focus().x, focus().y, true);
if (saved && (saved.story || saved.cash)) $('#cont').textContent = `Saved game: $${(saved.cash || 0).toLocaleString()} and ${saved.story || 0} of 8 story missions done. Pick anyone to continue.`;
document.querySelectorAll('#start .go').forEach(b => b.addEventListener('click', e => { e.currentTarget.blur(); initAudio(); startGame(+e.currentTarget.dataset.c); }));

let last = performance.now(), spawnT = 0, ema = .016, perfT = 0, letter = 0, first = true;
function frame(now) {
  requestAnimationFrame(frame);
  const raw = Math.min(.05, (now - last) / 1000); last = now; ema = lerp(ema, raw, .05);
  const live = G.state === 'play' || G.state === 'dead' || G.state === 'title' || G.state === 'cut';
  if (live) {
    G.slowT -= raw; const tgt = G.slowT > 0 && G.cars.some(c => c.driver === 'player' && c.air) ? .5 : G.tsTarget; G.ts = lerp(G.ts, tgt, .15); const dt = raw * G.ts;
    updateGame(dt, raw); updateCars(dt); carPed(); updatePeds(dt);
    for (let i = G.parts.length - 1; i >= 0; i--) { const p = G.parts[i]; p.life -= dt; if (p.life <= 0) { G.parts.splice(i, 1); continue; } p.x += p.vx * dt; p.y += p.vy * dt; p.h += p.vh * dt; if (p.fire) { p.vh -= 200 * dt; if (p.h < 0) { p.h = 0; p.vh *= -.3; } } else { p.vx *= .98; p.vy *= .98; } }
    if (G.needPopulate) { G.needPopulate = false; populate(); }
    spawnT -= raw; if (spawnT <= 0) { spawnT = .4; const f = focus(); carSpawnTick(f); pedSpawnTick(f, false); }
  }
  updateCamera(raw); updateEnv(raw * G.ts, raw);
  beginFx(); syncCars(raw); updateCrowd(raw); syncPeds(); syncHeroes(); endFx(raw, G.state === 'title' ? [] : targets());
  letter = lerp(letter, G.state === 'cut' ? .11 : 0, .08); setLetterbox(letter);
  renderFrame();
  if (G.state !== 'title') { hud(raw); drawMini(); }
  audioUpdate(raw, hornOn);
  if (first) { first = false; const l = $('#loading'); if (l) l.classList.add('hide'); }
  // automatic quality: step down if the frame rate stays low
  perfT += raw; if (perfT > 4) { perfT = 0; if (G.quality === 'auto' && live && G.state !== 'title') { if (ema > .036 && GQ.level === 'high') applyQuality('medium'); else if (ema > .042 && GQ.level === 'medium') applyQuality('low'); } }
}
requestAnimationFrame(frame);
// sim(seconds): steps the game logic without drawing (used by automated tests on slow machines)
const sim = sec => { let st = 0; for (let t = 0; t < sec; t += 1 / 30) { updateGame(1 / 30, 1 / 30); updateCars(1 / 30); carPed(); updatePeds(1 / 30); st -= 1 / 30; if (st <= 0) { st = .4; const f = focus(); carSpawnTick(f); pedSpawnTick(f, false); } } };
const tp = (x, y, yaw) => { if (player.car) { player.car.x = x; player.car.y = y; } player.x = x; player.y = y; if (yaw !== undefined) { camS.yaw = yaw; player.a = yaw; } camS.x = x - Math.cos(camS.yaw) * 50; camS.z = y - Math.sin(camS.yaw) * 50; camS.y = groundH(x, y) + 30; };
window.__ps = { streamStats, streamCity, G, startGame, tp, M: MET, camS, debug, neon, player, crowdStats, witness, sim, ev: streetDebug, combat: combatDebug, setAttack, selectWeapon, info: () => { const r = document.querySelector('#c'); return window.__ri ? window.__ri() : null; } };
