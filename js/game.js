// Port Solana: player, controls, camera, police, missions, story, chatter and HUD.
import * as THREE from 'three';
import { ez, CAMPUS, TAU, clamp, lerp, angDiff, dist, rnd, pick, clear, ramps, SPRAYS, G, player, camS, lastSeen, ppos, pushOut, groundH, solidAt3, INN, PLAY, M as MET,
  SAFE, SPAWN, HBF, POLICE_SP, HOSP_SP, LOOKOUT, MARKET, CLUB, BOSS, BOSS_P, BANK, SIDE, SHELLS, JOBS, SHOP, shade, save, load, neon, onFoot, SEASONS, winterNow, freshKit } from './core.js';
import { CD, BLD, RE, K, nearestRoad, nearestWalk, streetLevel, lanePt, linePt, CREDIT } from './city.js';
import * as CityTransit from './city.js';
import { camera, GQ, part, setLetterbox, setFlash, scene, streamCity } from './gfx.js';
import { CT, makeCar, removeCar, carCircles, toTraffic, spawnCop, repaint, ejectDriver } from './vehicles.js';
import { witness, poseHero, HEROES, fleeFrom, say } from './people.js';
import { avatarsReady, poseAvatar, hideAvatars, AV, wantAvatar, warmAvatars, palm, SEAT, fillAt } from './avatars.js';
import { rideIn, rideOut, rideTick, riding, rideClear } from './ride.js';
import { sfx, STATIONS, setMuted, audioState } from './audio.js';
import { updateCombat, heroAct, combatHud, meleeHook } from './combat.js';
import { loveTick, C as COMP, join as joinPal, bond, compPos, handHold, stroll, loveEvent, loveDeath, loveReset, swapHeroes } from './love.js';
import { policeTick, reported, crimeHud, crimeAction, actionLabel, mapDraw, copSaw, clearEvidence } from './crime.js';
import { bodyTick, bodyAct, palAct, benchNear, doMove, standUp, seated, resetBody, initBody, closeMoves } from './body.js';
import { drawMapAround, drawMapAll, mapIdle } from './mapimg.js';
import { xmasTick, xmasOn, XMAS } from './xmas.js';
import { GPS, gpsSearch, gpsSet, gpsClear, gpsTick, gpsDraw, gpsPlaces, wayTick } from './gps.js';
import { loadStory, freshStory, hooks as storyHooks, applyFx, choose, optOk, picked, ENDINGS, openEndings, maeWord, soulWord, fileWord, juanWord } from './story.js';
import { WHO, CAST, cast, put, away, clearCast, preload, soon, VEH, dropVeh, BL, endBlocks, stepButton, hunted } from './blocks.js';
import { chapter2 } from './missions2.js';
import { fansTick, handFlat } from './blocks2.js';
import { chapter3, MAE_DORM } from './missions3.js';
import { chapter4 } from './missions4.js';
import { chapter5 } from './missions5.js';
import { KITCHEN, OFFICE } from './sets.js';
import { thumbSteer, letWheel, FEEL } from './drive.js';
import { playCamera, outOfEyes, look, measureEye, mouseHeld, dropFinger } from './view.js';
import { roomStep, roomPlan, closeRoom } from './rooms.js';
import { bodyComing } from './crowd.js';
import { outLabel, outAction, outTick, outStop } from './outing.js';

const $ = s => document.querySelector(s);
const E = { cash: $('#cash'), stars: $('#stars'), clock: $('#clock'), carhud: $('#carhud'), cname: $('#cname'), spd: $('#spd'), hp: $('#hp i'), obj: $('#obj'), objt: $('#objt'), timer: $('#timer'), big: $('#big'), toast: $('#toast'), gpsA: $('#gpsA'), gpsD: $('#gpsD'), subs: $('#subs'), talk: $('#talk'), enter: $('#bEnter'), skip: $('#cutskip') };
export const isTouch = ('ontouchstart' in window) || navigator.maxTouchPoints > 0;
const CHARS = [{ name: 'Nova', full: 'Nova Sterling', sym: 'assets/portrait_nova.webp' }, { name: 'Dex', full: 'Dex Rivera', sym: 'assets/portrait_dex.webp' }];
export const me = () => CHARS[G.ci], pal = () => CHARS[1 - G.ci];
const fillT = s => s.replace(/\{M\}/g, me().name).replace(/\{P\}/g, pal().name);

/* ---------- HUD helpers ---------- */
const hc = {}; const setT = (k, v) => { if (hc[k] !== v) { hc[k] = v; E[k].textContent = v; } };
let bigT = 0, toastT = 0, subT = 0;
export function big(t, sub, col, dur) { E.big.textContent = ''; const d = document.createElement('div'); d.textContent = t; d.style.color = col || '#fff6e6'; E.big.appendChild(d); if (sub) { const s = document.createElement('small'); s.textContent = sub; E.big.appendChild(s); } E.big.classList.add('show'); bigT = dur || 2.8; }
export function toast(m, d) { if (G.state === 'cut') return; E.toast.textContent = m; E.toast.classList.add('show'); toastT = d || 2.6; }
export function subtitle(who, text, dur) { if (!G.subsOn && G.state !== 'cut') return; E.subs.textContent = ''; const b = document.createElement('b'); b.textContent = who + ': '; E.subs.appendChild(b); E.subs.appendChild(document.createTextNode(text)); E.subs.classList.add('show'); subT = dur || Math.max(2.4, text.length * .06); }

/* ---------- chatter: a handwritten bank, refreshed by Claude when available ---------- */
const LINES = {
  hurt: ['Ow!', 'My back!', 'Seriously?!', 'I just got these shoes!', 'Not the face!', 'That is going to bruise.'],
  ran: ['Watch where you drive!', 'Learn to drive!', 'Eyes on the road!', 'I was WALKING here!', 'Red means stop!'],
  angry: ["I'm calling my lawyer!", 'Unbelievable!', 'What is wrong with you?!', 'You owe me a smoothie!', 'This city, I swear.'],
  call: ['Police? Someone just stole a car!', 'Hello? You need to send someone now!', 'Officer, it is happening right now!', 'I can describe them. Sunglasses. Attitude.'],
  film: ['This is going straight online.', 'Are you seeing this?!', 'Content!', 'Smile for the camera!', 'Nobody will believe this.'],
  scared: ['Run!', 'Not today!', 'Oh no no no!', 'Everybody move!', 'I did not sign up for this!'],
  dodge: ['Watch it!', 'Whoa!', 'Slow down!', 'Sidewalks are for people!', 'Too close!'],
  argue: ['Hey! You dented my door!', 'Do you have insurance?!', 'That car was a gift!', 'Who taught you to drive?', 'I want your name!', 'Look at this scratch!'],
  phone: ['No, the café by the church. Pink sign.', 'I told him not to buy the season ticket.', 'Mom, I am eating vegetables.', 'Drinks at the old market, seven sharp.', 'He texted me. Again.', 'I am literally on my way.'],
  chat: ['Did you see the new tower downtown?', 'Coral Club does the best margaritas.', 'My cousin got towed again.', 'Rent went up. Again.', 'That sunset though.', 'Have you tried the currywurst stand?', 'The whole city goes yellow on match day.', 'Crane bought the whole block, I heard.'],
  vendor: ['Hot and fresh! Get them here!', 'Best currywurst in town!', 'Fries with mayo, two bucks!', 'Extra sauce, no charge!'],
  stall: ['Hot Glühwein! Fresh from the pot!', 'Reibekuchen with apple sauce!', 'Roasted almonds, still warm!', 'Three euros back for the mug!', 'Gingerbread hearts, straight from the oven!'],
  market: ['One more Glühwein and I start singing.', 'My fingers are frozen.', 'Is that really the biggest tree in the world?', 'We come here every year.', 'Reibekuchen first, presents later.', 'Where did we park?', 'The angel up there is four metres tall.'],
  photo: ['Golden hour!', 'One more, I blinked.', 'Okay, this is the profile pic.', 'Look at that sky!'],
  club: ['Is the DJ on yet?', 'My name is definitely on the list.', 'These heels were a mistake.', 'Tonight is the night.'],
  notice: ['Can I help you?', 'Uh, hi?', 'Do I know you?', 'Something on my face?', 'Okay... hello.'],
  nervous: ["I'm just gonna go.", 'Okay, bye!', 'Please stop looking at me.', 'This is weird.', 'Not today, thanks.'],
  tough: ['You got a problem?', 'Keep walking.', 'What are you looking at?', 'Back off.', 'Try me.'],
  fan: ['Wait, are you famous?', 'Love the sunglasses!', 'Can I get a selfie?', 'You look like trouble. I like it.', 'Nice outfit!'],
  bump: ['Hey, watch it!', 'Excuse you!', 'Seriously?', 'Eyes up!', 'Sidewalk is for sharing!'],
  sorry: ['Oh! Sorry!', 'My bad!', 'Sorry, sorry!', 'Oops, excuse me.', "Didn't see you there!"],
  eaves: ['Do you mind?', 'Private conversation.', "Let's walk.", 'Can we help you?', 'Okay, this is awkward.'],
  whoa: ['Did you see that?!', 'Oh my god.', 'Somebody call someone!', 'Is everyone okay?', 'Wow. Okay.'],
  honked: ['Rude!', 'I heard you!', 'Easy!', 'Patience!', 'Seriously?!'],
  siren: ['Somebody is in trouble.', 'Here we go again.', "Glad that's not me.", 'Busy day for the cops.'],
  cheer: ['Go! Go! Go!', 'Yes! Those moves!', 'Somebody film this!', 'Okay, show-off!'],
  draw: ['Big mistake!', 'You picked the wrong person!', 'Now you did it!', 'Come on then!', 'Not in my street!'],
  warn: ['Hey! Back off!', 'Leave them alone!', 'Walk away. Now.', 'Try that again, I dare you.', 'I said back off!'],
  followed: ['Are you following me?', 'Can I help you?', 'Why are you behind me?', 'Stop following me!', 'Okay, this is creepy.'],
  handsup: ["Don't shoot!", 'Take whatever you want!', 'Okay, okay!', 'Please, I have a cat!', "I didn't see anything!"],
  fight: ['Come on then!', 'You want some?', 'Not so tough now!', 'That all you got?', 'Big mistake!'],
  shots: ['Get down!', 'Was that a gun?!', 'Everybody run!', 'Call the cops!', 'Oh no, not here!'],
  quarrel: ['You always do this!', "Don't walk away from me!", 'I said I was sorry!', 'You forgot. Again.', 'Unbelievable!', 'Why are you yelling?'],
  snatch: ['Hey! My bag!', 'Stop! Thief!', 'Somebody stop him!', 'He took my bag!'],
  thanks: ['Thank you! Seriously!', 'My bag! You are a hero!', 'Thank you so much!', 'I owe you one!'],
  copask: ['License and ID, please.', 'Hands where I can see them.', 'Where are you headed?', 'Step over here for me.', 'Anything in your pockets?'],
  suspect: ["I didn't do anything!", 'This is harassment!', 'I was just walking!', 'Can I go now?', 'Am I being detained?'],
  busk: ['Tips appreciated!', 'This one is an original!', 'Thank you, Port Solana!', 'Clap along!'],
  dj: ['You are locked to the sound of the sunset.', 'Traffic report: everyone downtown drives like a getaway driver.', 'Weather says sunshine, with a chance of sirens.', 'This one goes out to whoever just jumped a ramp on the Wallring.', 'Rain or shine, stay smooth, Port Solana.', 'Trams are running, the ring road is crawling.']
};
const CATS = Object.keys(LINES), FRESH = {}; for (const k of CATS) FRESH[k] = [];
export function getLine(cat) { const f = FRESH[cat]; if (f && f.length && Math.random() < .75) { const l = f.shift(); f.push(l); return l; } const b = LINES[cat]; return b ? pick(b) : ''; }
const events = []; export function logEvent(e) { events.push(e); if (events.length > 6) events.shift(); }
let sample = null, chatterBusy = false, chatterNext = 0, chatterOff = false, chatterOK = false;
(async () => { try { if (window.claude && window.claude.use) sample = await window.claude.use('sample'); } catch (e) { sample = null; } })();
export async function refreshChatter(force) {
  if (!sample || chatterBusy || chatterOff || !G.chatterOn) return; if (!force && G.T < chatterNext) return; chatterBusy = true; chatterNext = G.T + 240;
  const hh = Math.floor(G.hour), mm = Math.floor((G.hour - hh) * 60), ctx = `Time ${hh}:${String(mm).padStart(2, '0')}, ${G.rain > .3 ? (G.winter ? 'snowing' : 'raining') : G.hour > 20 || G.hour < 6 ? (G.winter ? 'cold winter night, snow on the ground' : 'warm night') : (G.winter ? 'cold and bright, snow on the ground' : 'sunny')}. The player character is ${me().full}, a stylish getaway driver.${events.length ? ' Recent events: ' + events.join('; ') + '.' : ''}${G.wanted ? ' Police are hunting the player (' + G.wanted + ' stars).' : ''}`;
  const prompt = `You write ambient lines for pedestrians and a radio DJ in an original, light-hearted open-world driving game set in Port Solana, a fictional German city in the Ruhr area with brick houses, trams, old churches, beer halls and football fever. Keep it PG-13, witty and varied. No real people, brands, places outside the game, slurs or emoji. Every line is under 50 characters, without quotation marks.
Context: ${ctx}
Return only a JSON object with exactly these keys, each an array of 5 fresh lines: ${CATS.join(', ')}.
Meanings: hurt = just punched or pushed over; ran = knocked over by a car; angry = getting up afterwards; call = phoning the police about the player; film = filming the player on a phone; scared = fleeing danger; dodge = jumping out of a car's way; argue = driver whose car the player hit; phone = casual phone call overheard; chat = two locals gossiping (may mention the Coral Club or the developer Victor Crane); vendor = street food stall seller (currywurst, fries, coffee); photo = tourist taking sunset photos; club = people queuing for the Coral Club at night; notice = someone realising the player is staring at them; nervous = an anxious person walking away from a stranger who stares; tough = a tough person squaring up to the player; fan = an impressed stranger who thinks the player looks famous; bump = annoyed after the player bumped into them; sorry = apologising after a bump even though it was not their fault; eaves = two friends noticing the player listening in on their chat; whoa = bystander shocked by a crash or stunt; honked = pedestrian startled by a car horn; siren = passer-by hearing police sirens; cheer = clubbers cheering someone dancing; handsup = bystander with a gun pointed at them begging; quarrel = a couple arguing on the street; snatch = victim of a bag snatcher; thanks = victim thanking the player for stopping a thief; copask = patrol officer questioning a pedestrian; suspect = pedestrian being questioned by police; busk = street performer talking to the crowd; fight = tough guy brawling with the player; shots = bystander hearing gunshots; dj = radio DJ between songs on Solana Wave FM, may reference the recent events.`;
  try { const v = await sample.json(prompt, { modelTier: 'quick', cache: false }); chatterOK = true;
    if (v && typeof v === 'object') for (const k of CATS) if (Array.isArray(v[k])) { const fresh = v[k].filter(s => typeof s === 'string').map(s => s.replace(/[\u0000-\u001f<>]/g, '').trim()).filter(s => s.length > 1 && s.length <= 70).slice(0, 8); if (fresh.length) FRESH[k] = fresh; } }
  catch (e) { if (e && e.code === 'not_granted') chatterOff = true; else if (e && e.code === 'rate_limited') chatterNext = G.T + 600; }
  chatterBusy = false;
}

/* ---------- input ---------- */
export const keys = {}; export let hornOn = false;
export const touch = { jx: 0, jy: 0, jid: null, ox: 0, oy: 0, brake: false, drift: false, horn: false }, drag = { id: null, lx: 0, ly: 0 };
// two fingers take over from the look drag (and from the stick, if they came down together)
export function releaseSticks(joyToo) { drag.id = null; if (joyToo) letStick(); }
const cv = $('#c'), joy = $('#joy'), knob = $('#knob');
addEventListener('keydown', e => {
  if (e.target && e.target.tagName === 'BUTTON' && (e.code === 'Space' || e.code === 'Enter') && G.state !== 'play' && G.state !== 'cut') return;
  keys[e.code] = true; if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault(); if (e.repeat) return;
  if (G.state === 'transit') { stationKey(e); return; }
  if (G.state === 'cut') { if (G.cut && G.cut.choice) { const n = ['Digit1', 'Digit2', 'Digit3'].indexOf(e.code); if (n >= 0) pickChoice(n); return; } if (['Enter', 'Space', 'KeyE', 'KeyF'].includes(e.code)) nextLine(); if (e.code === 'Escape') skipCut(); return; }
  if (G.state === 'story') { if (['Enter', 'Escape', 'KeyJ'].includes(e.code)) closeStory(); return; }
  if (G.state === 'dialog') { if (['Enter', 'KeyE', 'KeyF'].includes(e.code)) closeDialog(true); if (e.code === 'Escape') closeDialog(false); return; }
  if (G.state === 'map') { if (['KeyM', 'Escape', 'Enter'].includes(e.code)) closeMap(); return; }
  if (G.state === 'pause') { if (e.code === 'Escape' || e.code === 'KeyP') resume(); return; }
  if (G.state !== 'play') return;
  if (e.code === 'KeyT' && stepButton()) stepButton().f(); else if (e.code === 'KeyT' && nearPartner()) talkToPartner(); else if (e.code === 'KeyJ') openStory(); else if (e.code === 'KeyE' || e.code === 'KeyF') action(); else if (e.code === 'KeyM') openMap(); else if (e.code === 'Escape' || e.code === 'KeyP') pauseGame(); else if (e.code === 'KeyR') cycleRadio();
});
addEventListener('keyup', e => { keys[e.code] = false; });
export function stopInputs() { for (const k in keys) keys[k] = false; letStick(); for (const id of [...pressed.keys()]) letGoOf(id); touch.brake = touch.drift = touch.horn = false; drag.id = null; document.querySelectorAll('.tb.on').forEach(b => b.classList.remove('on')); }
function knobAt(x, y) { knob.style.transform = `translate(${x * 46}px,${y * 46}px)`; }
function letStick() { touch.jid = null; touch.jx = touch.jy = 0; knobAt(0, 0); }
// the browser keeps its hands off: dragging down on the picture never means "load the page again", and a thumb that starts at the
// very edge of a phone does not swipe back to the page before
cv.addEventListener('touchmove', e => e.preventDefault(), { passive: false });
cv.addEventListener('touchstart', e => { const x = e.changedTouches[0].clientX; if (x < 28 || x > innerWidth - 28) e.preventDefault(); }, { passive: false });
function takeStick(id, x, y) { touch.jid = id; const r = joy.getBoundingClientRect(); touch.ox = r.left + r.width / 2; touch.oy = r.top + r.height / 2; if (Math.hypot(x - touch.ox, y - touch.oy) > 90) { touch.ox = x; touch.oy = y; } moveJoy(x, y); }
const LEFT = .45;   // this much of the screen belongs to the stick
cv.addEventListener('pointerdown', e => {
  if (G.state === 'cut') { nextLine(); return; } if (G.state !== 'play') return;
  if (e.pointerType !== 'mouse' && e.clientX < innerWidth * LEFT && touch.jid === null) takeStick(e.pointerId, e.clientX, e.clientY);
  else if (drag.id === null) { drag.id = e.pointerId; drag.lx = e.clientX; drag.ly = e.clientY; }
  try { cv.setPointerCapture(e.pointerId); } catch (_) { }
});
function moveJoy(x, y) { const dx = x - touch.ox, dy = y - touch.oy, l = Math.hypot(dx, dy), m = 52, s = l > m ? m / l : 1; touch.jx = dx * s / m; touch.jy = dy * s / m; knobAt(touch.jx, touch.jy); }
cv.addEventListener('pointermove', e => { if (e.pointerId === touch.jid) moveJoy(e.clientX, e.clientY); else if (e.pointerId === drag.id) { const dx = e.clientX - drag.lx, dy = e.clientY - drag.ly; drag.lx = e.clientX; drag.ly = e.clientY; if (dx || dy) look(dx, dy); } });
// buttons you hold down, and which finger holds them
const pressed = new Map(), letGoOf = id => { const h = pressed.get(id); if (!h) return; pressed.delete(id); touch[h[0]] = false; h[1].classList.remove('on'); };
function hold(id, k) { const el = $(id); el.addEventListener('pointerdown', e => { e.preventDefault(); pressed.set(e.pointerId, [k, el]); touch[k] = true; el.classList.add('on'); try { el.setPointerCapture(e.pointerId); } catch (_) { } }); for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) el.addEventListener(ev, e => letGoOf(e.pointerId)); }
hold('#bBrake', 'brake'); hold('#bDrift', 'drift'); hold('#bHorn', 'horn');
/* Which fingers are really on the glass? A phone does not always say when one leaves (a message slides in, the edge of the hand touches the
   screen, the app was away for a moment). The stick then stayed where it was, and the car went round in circles all by itself. So every
   finger is written down here, wherever it is, and with every touch the browser sends the list of those that are really there: whatever
   belongs to a finger that is not on it lets go */
const live = new Map(), goneFinger = id => { live.delete(id); if (id === touch.jid) letStick(); if (id === drag.id) drag.id = null; letGoOf(id); dropFinger(id); };
addEventListener('pointerdown', e => { if (e.pointerType !== 'mouse') live.set(e.pointerId, { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, t0: performance.now(), t: performance.now() }); }, true);
addEventListener('pointermove', e => { const p = live.get(e.pointerId); if (p) { p.x = e.clientX; p.y = e.clientY; p.t = performance.now(); } }, true);
for (const ev of ['pointerup', 'pointercancel']) addEventListener(ev, e => goneFinger(e.pointerId), true);
function fingers(e) {
  const L = e.touches, now = performance.now(); if (L.length > live.size || !live.size) return; const P = [...live].sort((a, b) => b[1].t - a[1].t), stay = new Set();
  for (const f of L) { let best = null, bd = 1e9; for (const [id, p] of P) { const d = Math.hypot(p.x - f.clientX, p.y - f.clientY); if (!stay.has(id) && d < bd) { bd = d; best = id; } } if (bd < (L.length < live.size ? 160 : 260)) stay.add(best); }
  for (const [id] of P) if (!stay.has(id)) goneFinger(id);
  if (!L.length) { for (const b of document.querySelectorAll('.tb.on')) b.dispatchEvent(new PointerEvent('pointercancel')); return; }
  const n = live.get(drag.id); if (touch.jid === null && n && G.state === 'play' && now - n.t0 < 90 && n.x0 < innerWidth * LEFT) { const id = drag.id; drag.id = null; takeStick(id, n.x, n.y); }   // the new finger was meant for the stick
}
for (const ev of ['touchstart', 'touchmove', 'touchend', 'touchcancel']) addEventListener(ev, fingers, { capture: true, passive: true });
for (const ev of ['blur', 'pagehide', 'orientationchange']) addEventListener(ev, () => { live.clear(); stopInputs(); });
E.enter.addEventListener('pointerdown', e => { e.preventDefault(); if (G.state === 'play') action(); });
E.talk.addEventListener('click', e => { e.currentTarget.blur(); if (stepButton()) stepButton().f(); else talkToPartner(); });
E.skip.addEventListener('click', e => { e.stopPropagation(); e.currentTarget.blur(); skipCut(); });
$('#cuttap').addEventListener('pointerdown', e => { e.preventDefault(); if (G.state === 'cut') nextLine(); });
function readI() { const k = keys; return { up: k.KeyW || k.ArrowUp, dn: k.KeyS || k.ArrowDown, lf: k.KeyA || k.ArrowLeft, rt: k.KeyD || k.ArrowRight, hand: k.Space || touch.drift, horn: k.KeyH || touch.horn, brake: touch.brake, run: k.ShiftLeft || k.ShiftRight, jx: touch.jx, jy: touch.jy }; }

// what the stick or the keys say, for steps with their own controls: r to the right, f forward (both -1 to 1), m how far
const stick = I => { let f = (I.up ? 1 : 0) - (I.dn ? 1 : 0), r = (I.rt ? 1 : 0) - (I.lf ? 1 : 0); if (Math.hypot(I.jx, I.jy) > .14) { f = -I.jy; r = I.jx; } const m = Math.hypot(f, r); if (m > 1) { f /= m; r /= m; } return { f, r, m: Math.min(1, m), run: !!I.run || (isTouch && m > .93), hand: !!I.hand }; };
// a step can take the controls (ctl), the camera (cam) and how the two of you are drawn (pose, pose2): all of it goes back here
export function letGo() { if (!G.ctl && !G.cam && !G.pose && !G.pose2) return; if (G.cam) { camS.x = camera.position.x; camS.y = camera.position.y; camS.z = camera.position.z; } G.ctl = G.cam = G.pose = G.pose2 = null; }

/* ---------- player ---------- */
function nearestEnterable() { let best = null, bd = 48; for (const c of G.cars) { if (c.driver === 'story' || c.locked || c.dead || c.hp <= 0 || c.gone || c.air) continue; const d = dist(c.x, c.y, player.x, player.y); if (d < bd) { bd = d; best = c; } } return best; }
function action() { if (G.ctl && G.mission && player.mode === 'car') return;   // somebody else is driving
  if (G.state !== 'play' || (!(player.mode === 'foot' && nearestEnterable()) && outAction())) return;   // (a car next to you comes first, as the button says)
  if (nearPartner() && (!COMP.on || STORY[G.story]?.place)) { talkToPartner(); return; } if (stationNow()) { openStation(); return; } if (player.mode === 'foot') { if (player.downT > 0 || player.surr) return; if (seated()) { standUp(); return; } const c = nearestEnterable(); if (c) enterCar(c); else if (!crimeAction() && benchNear()) doMove('sit'); } else exitCar(); }
// given: the car a checkpoint puts you back into (nobody is robbed a second time)
function enterCar(c, given) {
  resetBody(); closeMoves();
  if (c.driver === 'npc' || c.driver === 'cop') { const wasCop = c.driver === 'cop' || c.type === 'police'; const p = ejectDriver(c); say(p, pick(['Hey! My car!', 'Seriously?!', 'Not again!', 'Somebody stop them!'])); witness(c.x, c.y, 'carjack'); logEvent(`${me().name} stole a ${c.name}`);
    if (wasCop) raiseWanted(Math.max(2, G.wanted), 'Grand theft cruiser!'); }
  else if (c.type === 'police' && G.wanted < 2 && !given) raiseWanted(2, 'You stole a police car!');
  c.driver = 'player'; c.ai = null; c.roll2 = 0; c.siren = false; if (c.spot) { c.spot.car = null; c.spot = null; } player.mode = 'car'; player.car = c; sfx('door'); toast(G.station < 2 ? `${c.name}  ·  ${STATIONS[G.station]}` : c.name); djT = 25;
}
export function exitCar() {
  const c = player.car, sp = Math.hypot(c.vx, c.vy), fx = Math.cos(c.a), fy = Math.sin(c.a); let ex = c.x + fy * (c.w / 2 + 10), ey = c.y - fx * (c.w / 2 + 10); if (pushOut(ex, ey, 7)) { ex = c.x - fy * (c.w / 2 + 10); ey = c.y + fx * (c.w / 2 + 10); }
  player.x = ex; player.y = ey; player.a = c.a; player.mode = 'foot'; player.car = null; c.driver = null; c.roll2 = sp > 140 ? 2 : 0; if (sp > 140) { player.downT = .8; player.vx = c.vx * .4; player.vy = c.vy * .4; toast('Bail!'); } sfx('door');
}
function updatePlayer(dt, I) {
  if (player.mode === 'car') { const c = player.car; let t = 0, s = 0, b = 0; if (I.up) t = 1; if (I.dn) b = 1; s = (I.rt ? 1 : 0) - (I.lf ? 1 : 0);
    if (Math.hypot(I.jx, I.jy) > .14) { s = thumbSteer(I.jx, dt); if (I.jy < -.15) t = Math.max(t, clamp(-I.jy * 1.25, 0, 1)); else if (I.jy > .3) b = 1; } else letWheel();
    if (I.brake) b = 1; if (b > 0) t = 0; c.inp.t = t; c.inp.s = s; c.inp.b = b; c.inp.h = I.hand ? 1 : 0; hornOn = !!I.horn;
    if (hornOn && !updatePlayer.h) witness(c.x, c.y, 'horn', c);
    updatePlayer.h = hornOn; return; }
  hornOn = false;
  if (player.downT > 0) { player.downT -= dt; player.x += player.vx * dt; player.y += player.vy * dt; player.vx *= Math.max(0, 1 - 4 * dt); player.vy *= Math.max(0, 1 - 4 * dt); const r = pushOut(player.x, player.y, 7); if (r) { player.x += r[0]; player.y += r[1]; } player.moving = false; resetBody(); return; }
  let f = 0, r = 0; if (I.up) f += 1; if (I.dn) f -= 1; if (I.rt) r += 1; if (I.lf) r -= 1; if (Math.hypot(I.jx, I.jy) > .14) { f = -I.jy; r = I.jx; }
  if (G.view.eyes && !mouseHeld()) { camS.yaw += r * Math.sqrt(Math.abs(r)) * 2.5 * dt; r = 0; }   // through your own eyes, left and right turn you (with the mouse in hand they are steps to the side)
  let m = Math.hypot(f, r); if (m > 1) { f /= m; r /= m; m = 1; } const cy = Math.cos(camS.yaw), sy = Math.sin(camS.yaw), mx = f * cy - r * sy, my = f * sy + r * cy;
  const held = bodyTick(dt, m);   // sitting, lying, walking over to a bench or getting up
  if (held) { carShove(); return; }
  const run = !G.load && (I.run || (m > .96 && isTouch)), spd = (run ? 150 : stroll() ? 40 : 72) * (G.load === true ? .92 : G.load || 1) * m; player.run = run; player.vx = m > .05 ? mx / m * spd : 0; player.vy = m > .05 ? my / m * spd : 0; player.moving = m > .05; player.fwd = f;
  if (G.view.eyes) player.a = camS.yaw; else if (player.moving) player.a = Math.atan2(my, mx); if (player.moving) player.ph += dt * spd * (run ? .14 : .21);
  player.x += player.vx * dt; player.y += player.vy * dt; const q = pushOut(player.x, player.y, 7); if (q) { player.x += q[0]; player.y += q[1]; }
  carShove();
}
// cars push you out of the way (and a car rolling into you gets you up from the ground)
function carShove() {
  for (const c of G.cars) { if (c.gone || Math.abs(c.x - player.x) > 40 || Math.abs(c.y - player.y) > 40) continue; for (const p of carCircles(c)) { const dx = player.x - p[0], dy = player.y - p[1], d = Math.hypot(dx, dy), mm = c.w / 2 + 7; if (d < mm && d > .001) { player.x += dx / d * (mm - d); player.y += dy / d * (mm - d); if (seated() && Math.hypot(c.vx || 0, c.vy || 0) > 15) resetBody(); } } }   // only a moving car knocks you off your seat
}
export function pedHit() { if (G.state !== 'play') return; let cop = false; const q = ppos(); for (const c of G.cars) if (c.driver === 'cop' && dist(c.x, c.y, q.x, q.y) < 500) { cop = true; break; } logEvent(`${me().name} knocked over a pedestrian`); if (cop) bumpWanted('Hit and run!'); }

/* ---------- U-Bahn surface entrances and fast travel ---------- */
let stationOrigin = null, stationFocus = null, stationReturnState = 'play';
const transitStations = () => CityTransit.STATIONS || [];
const transitEntrances = () => CityTransit.ENTRANCES || [];
const transitAllowed = () => player.mode === 'foot' && !seated() && !(player.downT > 0) && !player.surr && !G.cut && !G.mission && !COMP.on;
function linkedEntrances(station) { return transitEntrances().filter(e => e.type === station.type && e.stationId === station.id).sort((a, b) => Number(b.wheelchair === 'yes') - Number(a.wheelchair === 'yes')); }
function transitModeName(type) { return type === 'h' ? 'H-BAHN' : type === 's' ? 'S-BAHN' : 'U-BAHN'; }
function nearStation() {
  if (G.state !== 'play' || !transitAllowed()) return null;
  let best = null, d = 38;
  for (const e of transitEntrances()) { const n = dist(player.x, player.y, e.x, e.y); if (n >= d) continue; const station = CityTransit.findStation(e.stationId); if (station) { d = n; best = station; } }
  return best && { station: best, d };
}
// the station, but only if the action button is for it: the partner, a shop, a snack stand or a car that is closer comes first
function stationNow() {
  const n = nearStation(); if (!n || nearPartner() || actionLabel()) return null;
  const c = nearestEnterable(); return c && dist(c.x, c.y, player.x, player.y) < n.d ? null : n.station;
}
// a free spot on foot near one of the station's entrances: along the footpath first, then in growing circles around it
function stationArrival(station) {
  const free = (x, y, e) => { const d = dist(x, y, e.x, e.y); return d >= 22 && d <= 200 && inPlay([x, y], 60) && !streetLevel(x, y) && !solidAt3(x, y, groundH(x, y) + 10) && !pushOut(x, y, 6) && !G.cars.some(c => dist(c.x, c.y, x, y) < 28); };
  const L = linkedEntrances(station);
  for (const e of L) {
    const w = nearestWalk(e.x, e.y, 160, edge => [0, 1, 5].includes(edge.kind)); if (!w) continue;
    for (const offset of [0, -24, 24, -48, 48, -80, 80]) { const p = linePt(w.e, clamp(w.s + offset, 0, w.e.len), 0, []); if (free(p[0], p[1], e)) return { x: p[0], y: p[1], a: p[2] }; }
  }
  for (const e of L) for (let r = 30; r <= 190; r += 20) for (let i = 0; i < 12; i++) { const a = i / 12 * TAU, x = e.x + Math.cos(a) * r, y = e.y + Math.sin(a) * r; if (free(x, y, e)) return { x, y, a }; }
  return null;
}
function openStation() {
  const origin = nearStation()?.station; if (!origin) return;
  if (G.wanted > 0) { toast('No trains with the police behind you. Lose them first.', 3); return; }
  stationOrigin = origin; stationFocus = document.activeElement; stationReturnState = G.state; stopInputs(); closeMoves();
  G.state = 'transit'; $('#stationTitle').textContent = origin.name;
  const list = $('#stationDestinations'); list.replaceChildren();
  const stations = transitStations().filter(s => ['u', 's', 'h'].includes(s.type) && s.id !== origin.id && linkedEntrances(s).length && stationArrival(s)).sort((a, b) => a.name.localeCompare(b.name, 'de'));
  $('#stationStatus').textContent = stations.length ? 'Choose a destination. Travel is instant.' : 'No destinations with a safe surface entrance are available.';
  const el = (tag, cls, txt) => { const n = document.createElement(tag); if (cls) n.className = cls; if (txt) n.textContent = txt; return n; };
  for (const station of stations) { const b = el('button', 'go alt'); b.type = 'button';
    const meters = Math.round(dist(origin.x, origin.y, station.x, station.y) / K);
    const stepFree = linkedEntrances(station).some(e => e.wheelchair === 'yes');
    const info = [station.lines.join(', '), meters < 1000 ? meters + ' m' : (meters / 1000).toFixed(1) + ' km', stepFree ? 'step-free' : ''].filter(Boolean), words = el('span');
    words.append(el('b', '', station.name), el('small', '', info.join(' · '))); b.append(el('i', 'sm ' + station.type, station.type.toUpperCase()), words);
    b.setAttribute('aria-label', [station.name, transitModeName(station.type), ...info].join(', '));
    b.addEventListener('click', () => travelStation(station)); list.appendChild(b); }
  $('#stationTravel').classList.remove('hide'); list.scrollTop = 0; (list.firstElementChild || $('#stationCancel')).focus();
}
function closeStation() {
  const nextState = G.state === 'transit' ? stationReturnState : G.state;
  $('#stationTravel').classList.add('hide'); stationOrigin = null; stopInputs(); G.state = nextState;
  stationReturnState = 'play';
  if (G.state === 'play' && stationFocus?.isConnected) stationFocus.focus({ preventScroll: true }); stationFocus = null;
}
function travelStation(station) {
  if (G.state !== 'transit' || !stationOrigin || station.id === stationOrigin.id || !['u', 's', 'h'].includes(station.type) || !transitAllowed() || G.wanted > 0) return;
  // Build destination furniture before checking collision circles, including the entrance itself.
  const entrances = linkedEntrances(station); if (!entrances.length) return;
  streamCity(entrances[0].x, entrances[0].y, true);
  const p = stationArrival(station); if (!p) { streamCity(player.x, player.y, true); $('#stationStatus').textContent = 'This entrance is blocked. Choose another destination or cancel.'; return; }
  closeStation(); respawn(p.x, p.y, p.a); stopInputs(); player.moving = false; player.fwd = 0; player.run = false;
  camS.lookT = 0; camS.pitch = .28; camS.dist = 50; G.slowT = 0; G.ts = G.tsTarget = 1; G.shake = 0;
  camera.position.set(camS.x, camS.y, camS.z); camera.lookAt(p.x, groundH(p.x, p.y) + 17, p.y);
  streamCity(p.x, p.y, true); G.needPopulate = true; gpsClear(); toast(`Arrived at ${station.name}`, 3);
}
function stationKey(e) {
  if (e.code === 'Escape') { e.preventDefault(); closeStation(); return; }
  const buttons = [...$('#stationTravel').querySelectorAll('button')], first = buttons[0], last = buttons[buttons.length - 1];
  if (e.code === 'ArrowDown' || e.code === 'ArrowUp') { buttons[clamp(buttons.indexOf(document.activeElement) + (e.code === 'ArrowDown' ? 1 : -1), 0, buttons.length - 1)].focus(); return; }
  if (e.code !== 'Tab') return;
  if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
  else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
}
$('#stationCancel').addEventListener('click', closeStation);

/* ---------- police ---------- */
export function raiseWanted(n, m) { if (G.state !== 'play') return; copSaw(); if (n > G.wanted) { G.wanted = Math.min(6, n); G.evade = -4; if (m) toast(m); sfx('siren1'); if (G.wanted >= 3) logEvent(`police chase with ${G.wanted} stars`); } const q = ppos(); lastSeen.x = q.x; lastSeen.y = q.y; }
export function bumpWanted(m) { raiseWanted(Math.min(6, G.wanted + 1), m); }
export function clearWanted(m) { G.rep = false; G.desc = null; if (G.wanted >= 2) logEvent(`${me().name} escaped a ${G.wanted}-star chase`); G.wanted = 0; G.evade = 0; if (m) toast(m); for (const c of G.cars) if (c.driver === 'cop') c.siren = false; }
let warnT = 0;
function bustLogic(dt) {
  if (G.wanted === 0 || player.surr) { G.bust = 0; return; } let near = false;
  if (player.mode === 'foot') { for (const p of G.peds) if (p.cop && p.mode === 'cop' && dist(p.x, p.y, player.x, player.y) < 18) { near = true; break; } G.bust = near ? G.bust + dt : Math.max(0, G.bust - dt * 2); if (G.bust > .7) busted(); }
  else { const c = player.car; if (Math.hypot(c.vx, c.vy) < 30) { for (const o of G.cars) if (o.driver === 'cop' && o !== c && dist(o.x, o.y, c.x, c.y) < 70) { near = true; break; } if (!near) for (const p of G.peds) if (p.cop && p.mode === 'cop' && dist(p.x, p.y, c.x, c.y) < 34) { near = true; break; } }
    G.bust = near ? G.bust + dt : Math.max(0, G.bust - dt); if (G.bust > .6 && warnT <= 0) { toast('Move it, you are getting busted!'); warnT = 3; } if (G.bust > 2.2) busted(); }
}
let deadT = 0, deadKind = '', deadAlong = false;   // deadAlong: it happened on a job you do together
function jobLost() { deadAlong = !!(G.mission && G.mission.def.along); if (G.mission) failMission('', true); }
export function busted(surr) { if (G.state !== 'play') return; const fine = Math.min(G.cash, surr ? Math.max(50, Math.round(G.cash * .05)) : Math.max(100, Math.round(G.cash * .1))); G.cash -= fine; G.state = 'dead'; deadT = 3; G.tsTarget = .35;
  if (!surr) { for (const k of ['pistol', 'smg']) if (G.inv[k]) { G.inv[k].ammo = 0; G.inv[k].clip = 0; } G.armor = 0; }
  big(surr ? 'ARRESTED' : 'BUSTED', surr ? `-$${fine} in fines  ·  you came quietly, you keep your gear` : `-$${fine} in fines  ·  ammo and armour confiscated`, '#7fb8ff'); sfx('fail'); jobLost(); deadKind = 'busted'; save(); }
export function wrecked() { if (G.state !== 'play') return; const fee = Math.min(G.cash, 100); G.cash -= fee; G.state = 'dead'; deadT = 3; G.tsTarget = .35; big('WRECKED', `-$${fee} hospital bill`, '#ff7a6b'); sfx('fail'); jobLost(); deadKind = 'wrecked'; if (player.car) { player.x = player.car.x; player.y = player.car.y; player.car.driver = null; } player.car = null; player.mode = 'foot'; save(); }
// a witness describes you to the police: your look, and the car if you were in one
const COLN = [[0, 'red'], [22, 'orange'], [48, 'yellow'], [75, 'lime'], [140, 'green'], [175, 'teal'], [205, 'blue'], [255, 'purple'], [300, 'pink'], [340, 'red']];
function colorName(hex) { const c = new THREE.Color(hex), h = {}; c.getHSL(h); if (h.l > .82) return 'white'; if (h.l < .14) return 'black'; if (h.s < .18) return h.l > .55 ? 'silver' : 'grey'; const d = h.h * 360; let n = 'red'; for (const [a, nm] of COLN) if (d >= a) n = nm; return n; }
export function report() { reported(); logEvent(`a witness reported ${me().name} to the police`); }
export function wasted() { if (G.state !== 'play') return; const fee = Math.min(G.cash, 100); G.cash -= fee; G.state = 'dead'; deadT = 3.4; G.tsTarget = .35; big('WASTED', `-$${fee} hospital bill`, '#ff5f57'); sfx('fail'); jobLost(); deadKind = 'wasted'; logEvent(`${me().name} ended up in hospital`); save(); }
function afterDeath() { if (!deadAlong) loveDeath(); COMP.pend = 0; G.tsTarget = 1; clearWanted(); clearEvidence(); G.hot.length = 0; G.mask = false; player.surr = false; G.hp = 100; for (const c of G.cars) if (c.driver === 'cop') toTraffic(c); for (const p of G.peds) if (p.cop) p.mode = 'return'; if (player.car) { player.car.driver = null; player.car = null; } const sp = deadKind === 'busted' ? POLICE_SP : HOSP_SP; respawn(sp.x, sp.y, sp.a !== undefined ? sp.a : -Math.PI / 2); G.state = 'play'; }
export function respawn(x, y, a) { outStop(); if (INN.z && !G.mission) closeRoom(); resetBody(); closeMoves(); player.mode = 'foot'; player.car = null; player.x = x; player.y = y; player.a = a; player.vx = player.vy = 0; player.downT = 0; camS.yaw = a; camS.x = x - Math.cos(a) * 40; camS.z = y - Math.sin(a) * 40; camS.y = groundH(x, y) + 30; G.needPopulate = true; }

/* ---------- story and missions ---------- */
// races follow the real streets: once round the Wallring, and a long night run round the whole city
function roadPt(x, y, ok) { const r = nearestRoad(x, y, 2400, ok || (e => e.drive && e.cls <= 2)); if (!r) return [x, y]; const dir = r.e.lf > 0 ? 1 : -1, p = lanePt(r.e, dir, 0, clamp(dir > 0 ? r.s : r.e.len - r.s, 0, r.e.len), [0, 0, 0]); return [p[0], p[1]]; }
const CEN = MET(100, 0);
const inPlay = (p, m) => p[0] > PLAY.x0 + m && p[0] < PLAY.x1 - m && p[1] > PLAY.y0 + m && p[1] < PLAY.y1 - m;
function loop(n, R, ok, a0) { const out = []; for (let i = 0; i < n; i++) { const a = a0 + i / n * TAU, p = roadPt(clamp(CEN.x + Math.cos(a) * R * 1.1, PLAY.x0 + 900, PLAY.x1 - 900), clamp(CEN.y + Math.sin(a) * R * .8, PLAY.y0 + 900, PLAY.y1 - 900), ok); if (inPlay(p, 250) && !out.some(q => dist(q[0], q[1], p[0], p[1]) < 400)) out.push(p); } return out; }
const wall = e => e.drive && /wall$|Wall$|tor$/.test(e.name);
const race1 = loop(8, 5200, wall, Math.PI * .9), race2 = loop(9, 8000, e => e.drive && e.cls <= 1, -Math.PI / 2);
const raceSteps = (pts, time) => pts.map((p, i) => ({ k: 'goto', x: p[0], y: p[1], r: 70, car: 1, cp: 1, time: i === 0 ? time : 0, l: `Checkpoint ${i + 1} of ${pts.length}` }));
const lapTime = (pts, k) => { let t = 0, a = pts[pts.length - 1]; for (const p of pts) { t += dist(a[0], a[1], p[0], p[1]); a = p; } return Math.round(t / k + 20); };
const at = p => onFoot(p[0], p[1]);
// a story start where the partner waits beside Mae at the club (the partner stands 14, -12 from a start)
const AT_MAE = { x: BOSS_P.x - 14, y: BOSS_P.y + 12 };
const STATION_P = onFoot(SPAWN.x + Math.cos(SPAWN.a + .62) * 62, SPAWN.y + Math.sin(SPAWN.a + .62) * 62);
const JUAN_P = { x: LOOKOUT.x + 60, y: LOOKOUT.y + 36 };   // where Juan stands (nudged out of walls when the mission starts)
const STORY = [
  { t: 'Rapido, Rapido', s: STATION_P, r: 150, juan: 1, intro: [['P', 'There you are. Welcome to Port Solana.'], ['M', 'Six hours on a train. Tell me there is a car.'], ['P', 'There is. The red one by the kerb. But first, do you hear that?'], ['M', 'Hear what?'], ['P', 'Juan Faraz. He has been standing at the U Tower since yesterday, shouting abuelita and rapido, rapido at everyone who walks past.'], ['M', 'Why?'], ['P', 'Nobody knows. He just does not stop. Drive up there and shut him up. A punch usually works.'], ['M', 'That is my welcome job?'], ['P', 'Welcome to Port Solana.']],
    st: [{ k: 'goto', get x() { return JUAN_P.x; }, get y() { return JUAN_P.y; }, r: 170, car: 1, l: 'Drive to the U Tower' }, { k: 'punch', l: 'Punch Juan so he shuts up' }],
    phone: [['P', 'Look at him go. Finally, some peace and quiet.'], ['M', 'He ran faster than the train.'], ['P', 'Rapido, rapido. Come on, there is someone I want you to meet.']] },
  { t: 'New in Town', s: onFoot(LOOKOUT.x + 40, LOOKOUT.y - 40), r: 200, intro: [['P', 'Good. Quiet at last. Now the real reason I brought you here.'], ['M', 'There is a real reason?'], ['P', 'There is a flat, and a boss. Mae runs the Coral Club, and we owe her a favor. A big one.'], ['M', 'How big?'], ['P', 'Big enough that she wants to meet you today. Take the red one and drive us to her club.']],
    st: [{ k: 'goto', x: BOSS_P.x, y: BOSS_P.y, r: 70, car: 1, meet: 1, l: 'Drive to the Coral Club' }], outroMeet: 1,
    outro: [['B', 'So you are the new one. Six hours on a train and still standing. I like that.'], ['M', 'You must be Mae.'], ['B', 'I own this club, the flat you sleep in, and right now, your time.'], ['P', 'Tell them about Crane.'], ['B', 'Victor Crane. He wants to flatten my club and put up a glass tower. I want him gone.'], ['M', 'So we are the help.'], ['P', 'We are the help with style.']] },
  { t: 'Sauce Run', s: AT_MAE, r: 350, intro: [['B', 'My secret currywurst sauce is gone, and this club runs on it after midnight.'], ['M', 'We are sauce couriers now?'], ['B', 'Crane bought out every supplier in town. One stall on the old market still has a crate. Get it here before his people notice.'], ['P', 'You heard the boss.']],
    st: [{ k: 'goto', x: MARKET.x, y: MARKET.y, l: 'Pick up the sauce at the old market' }, { k: 'goto', x: BOSS_P.x, y: BOSS_P.y, r: 70, car: 1, time: 75, meet: 1, l: 'Rush the sauce back to Mae' }], outroMeet: 1,
    outro: [['B', 'My sauce! You two might be worth the trouble.'], ['M', 'Might?'], ['B', 'Do it again tomorrow and we drop the might.']] },
  { t: 'Sunset Sprint', s: at(race1[0]), r: 500, intro: [['P', 'Street race round the Wallring at sunset. Crane\'s nephew is driving.'], ['M', 'And if I win?'], ['P', 'We take the prize money and his pride. Mae needs both.']],
    st: raceSteps(race1.slice(1).concat([race1[0]]), lapTime(race1, 230)), phone: [['P', 'You left him in a cloud of tyre smoke. I may have screamed a little.'], ['B', 'Crane\'s nephew just walked into my club to cry. Drinks are on me tonight.']] },
  { t: 'Turn Up the Heat', s: onFoot(MET(216, 300).x, MET(216, 300).y), r: 450, intro: [['P', 'Crane tipped off the cops. Your face is on every patrol tablet.'], ['M', 'My good side, I hope.'], ['P', 'Lose them and dinner is on me.']],
    st: [{ k: 'evade', stars: 2, l: 'Lose the cops' }], phone: [['P', 'Clean escape. Dinner is on me. Döner, not fancy.']] },
  { t: 'Air Time', s: ramps.length ? onFoot(ramps[0].x + 260, ramps[0].y + 80) : onFoot(MET(-200, -300).x, MET(-200, -300).y), r: 300, intro: [['P', 'The street crew knows Crane\'s schedule, but they only talk to people who impress them.'], ['M', 'Define impress.'], ['P', 'Ramp. Full speed. Air.']],
    st: [{ k: 'jump', l: 'Hit a stunt ramp at full speed' }], phone: [['P', 'They are talking. Crane moves his bribe money through the bank this week.']] },
  { t: 'Front Page', s: BANK, r: 600, intro: [['P', 'A reporter is waiting at the U Tower. This envelope proves Crane bribed the council.'], ['M', 'And we are delivering it in under a minute because...'], ['P', 'Because his security team is already looking for it. Go.']],
    st: [{ k: 'goto', x: LOOKOUT.x, y: LOOKOUT.y, car: 1, time: Math.round(dist(BANK.x, BANK.y, LOOKOUT.x, LOOKOUT.y) / 190 + 18), meet: 1, l: 'Rush the envelope to the U Tower' }], outroMeet: 1,
    outro: [['P', 'She has it. The story runs tomorrow.'], ['M', 'Then Crane gets desperate tonight.'], ['P', 'Then we get ready tonight.']] },
  { t: 'Night Moves', s: at(race2[0]), r: 800, night: 1, intro: [['P', 'Midnight race round the whole city. The winner gets Crane\'s private parking pass.'], ['M', 'Why do we need a parking pass?'], ['P', 'Because his garage is under the bank.']],
    st: raceSteps(race2.slice(1).concat([race2[0]]), lapTime(race2, 230)), phone: [['P', 'Pass secured. Tomorrow we finish this.']] },
  { t: 'The Big Score', s: AT_MAE, r: 2500, intro: [['B', 'The paper ran the story. Crane is cornered, and cornered men do stupid things.'], ['P', 'His bribe money sits behind the bank\'s side door.'], ['B', 'Take it, lose the cops, and bring it here. Every cent of it saves this club.'], ['M', 'I love a plan with a moral.']],
    st: [{ k: 'goto', x: SIDE.x, y: SIDE.y, l: 'Grab the bag from the side door' }, { k: 'evade', stars: 4, l: 'Shake off the police' }, { k: 'goto', x: BOSS_P.x, y: BOSS_P.y, r: 70, meet: 1, l: 'Bring the bag to Mae at the Coral Club' }], outroMeet: 1,
    outro: [['P', 'Crane is arrested, and the club is safe.'], ['B', 'Not yet, it is not. Put the bag on the bar.'],
      ['?', { id: 'skim', q: 'The bag is heavy. Nobody has counted it yet.', o: [
        { l: 'Hand over all of it', s: 'Every cent saves the club', fx: { mae: 10, soul: 5 }, say: [['M', 'All of it. Count it if you like.'], ['B', 'I just did. With my eyes. Thank you.']] },
        { l: 'Skim $5,000 first', s: 'Mae never needs to know', fx: { cash: 5000, soul: -5, flag: { skim: 1 } }, say: [['M', 'Here. That is everything.'], ['B', 'Everything. Good.'], ['P', '{M}. The bag was heavier in the car.']] }] }],
      ['B', 'And you two just paid off the flat. It is yours.'], ['M', 'So we are staying?'], ['P', 'Port Solana kind of grew on me.'], ['B', 'Good. I always have work. Same time tomorrow?'], ['M', 'Same time tomorrow.']] }
];
STORY.forEach((d, i) => { d.id = 'c1m' + (i + 1); d.ch = 1; });
const fromMae = d => { if (d.s === AT_MAE && !d.place) Object.assign(d, { place: 1, lead: 'B', lab: 'M', go: 'Mae is waiting at the Coral Club' }); };
STORY.push(...chapter2({ AT_MAE, WALL_FAR: race1[Math.floor(race1.length / 2)] }));
STORY.push(...chapter3({ AT_MAE }));
STORY.push(...chapter4({ AT_MAE }));
STORY.push(...chapter5());
STORY.forEach(fromMae);
// some jobs only exist after certain choices: the others are skipped and not counted
const real = d => !d.if || d.if(), storyDone = () => STORY.slice(0, G.story).filter(real).length, storyLen = () => STORY.filter(real).length;
export function savedCount(s) { const st = G.st, n = G.story; G.st = { ...st, ...(s.st || {}), flag: (s.st && s.st.flag) || {}, pick: (s.st && s.st.pick) || {} }; G.story = Math.min(s.story || 0, STORY.length); const r = [storyDone(), storyLen()]; G.st = st; G.story = n; return r; }
// what happens around the story's own steps: where the cast is, Mae away from her door, a card for each chapter
export const CHAPTERS = { 1: 'New in Town', 2: 'Small Fish', 3: 'Harbour Lights', 4: 'The Mole', 5: 'Mae\'s Secret' };
const JOBTXT = ['Got a package that needed to be across town five minutes ago.', 'A very important cake needs delivering. Avoid bumps.', 'Someone left their lucky football scarf behind. Get it to them before kick-off.', 'Hot pizza, cold customer. Move!', 'A florist needs a rush order delivered before the wedding starts.'];
const RACETXT = ['Underground race starting now. Five checkpoints, winner takes the pot.', 'Some show-off thinks he is faster than you. Prove him wrong.'];
// a point on a real road somewhere between r0 and r1 from here
function randRoad(f, r0, r1) { for (let t = 0; t < 40; t++) { const a = Math.random() * TAU, R = rnd(r0, r1), p = roadPt(f.x + Math.cos(a) * R, f.y + Math.sin(a) * R, e => e.drive && e.cls <= 3);
  if (p[0] > PLAY.x0 + 200 && p[0] < PLAY.x1 - 200 && p[1] > PLAY.y0 + 200 && p[1] < PLAY.y1 - 200 && dist(p[0], p[1], f.x, f.y) > r0 * .8) return { x: p[0], y: p[1] }; } return { x: SAFE.x, y: SAFE.y }; }
function genJob() {
  const f = ppos();
  if (Math.random() < .55) { const d = randRoad(f, 1300, 3600), m = dist(d.x, d.y, f.x, f.y) * 1.35, time = Math.round(m / 210 + 16);
    return { t: pick(['Hot Delivery', 'Rush Order', 'Special Package', 'Fragile Cargo']), b: pick(JOBTXT), r: Math.round((m / 9 + 120) / 10) * 10, side: 1, st: [{ k: 'goto', x: d.x, y: d.y, car: 1, time, l: 'Deliver the package' }] }; }
  const pts = []; let tot = 0, last = f;
  for (let n = 0; n < 5; n++) { const d = randRoad(last, 900, 1600); tot += dist(d.x, d.y, last.x, last.y) * 1.3; pts.push([d.x, d.y]); last = d; }
  return { t: 'Street Race', b: pick(RACETXT), r: Math.round((tot / 8 + 200) / 10) * 10, side: 1, st: raceSteps(pts, Math.round(tot / 230 + 14)) };
}
let pending = null, pendingStart = null, declined = null;
const nextDef = () => { while (STORY[G.story] && !real(STORY[G.story])) { G.story++; G.sid = STORY[G.story] ? STORY[G.story].id : null; } return STORY[G.story] || null; };
function partnerSpot() { const c = compPos(); if (c) return c; if (COMP.on || COMP.arrive > 0) return null; const d = nextDef(); if (!d) return null; const s = d.s; return { x: s.x + 14, y: s.y - 12 }; }
// jobs with a place (somebody waits there for you) start only there; the others start wherever your partner is
function nearPartner() { if (G.mission || G.scene || retry || INN.z || G.story >= STORY.length || G.state !== 'play') return false; const q = ppos(), d = nextDef();
  if (d.place) return dist(q.x, q.y, d.s.x, d.s.y) < 75 && (!COMP.on || dist(COMP.x, COMP.y, q.x, q.y) < 160 || COMP.inCar);
  const p = partnerSpot(); return !!p && (!COMP.on || !player.moving) && dist(q.x, q.y, p.x, p.y) < (player.mode === 'car' ? 50 : 34); }
function talkToPartner() { if (!nearPartner()) return; remember(nextDef()); const def = nextDef(), ps = partnerSpot() || { x: ppos().x + 14, y: ppos().y - 10 }; if (player.mode === 'car') exitCar();
  // a job with its own time of day: it is that time when the scene starts
  if (def.hour !== undefined && Math.abs(G.hour - def.hour) > .7) { G.hour = def.hour; toast(def.hour < 5 || def.hour > 21.5 ? 'Later that night...' : def.hour > 17.5 ? 'That evening...' : def.hour < 10 ? 'Early next morning...' : 'Later that day...'); }
  const go = () => { if (def.night) { G.hour = 22.3; toast('Later that night...'); } startMission(def); refreshChatter(); }, intro = typeof def.intro === 'function' ? def.intro() : def.intro;
  if (def.lead === 'B') startCut(intro, BOSS_P.x, BOSS_P.y, go, undefined, false, { cast: { ...CAST } });   // Mae at her door has her own arrangement
  else if (def.lead) { if (def.start && !cast(def.lead)) def.start(); startScene(intro, def.lead, go, def.set || {}); }
  else { const W = (def.with || []).map(k => put(k, ps.x, ps.y, 0, 'idle')); startCut(intro, ps.x, ps.y, go, undefined, false, W.length ? { cast: { ...CAST } } : {}); const a = Math.atan2(player.y - ps.y, player.x - ps.x); W.forEach((p, i) => { const s = clear({ x: ps.x + Math.cos(a - 1.05 - i * .75) * 17, y: ps.y + Math.sin(a - 1.05 - i * .75) * 17 }, 5); p.x = p.px = s.x; p.y = p.py = s.y; p.a = p.ha = a; p.rest = 'idle'; }); } }
// the next job's cast stands at its place before you arrive (and their bodies load in good time)
let castFor = null, castT = 0;
function castTick(dt) { castT -= dt; if (castT > 0) return; castT = .5; const d = nextDef(); if (!d || G.mission || G.scene || retry) { if (!d) castFor = null; return; } preload(d.who);
  const q = ppos(), near = d.start && dist(q.x, q.y, d.s.x, d.s.y) < 1500; if (near && castFor !== d.id) { castFor = d.id; d.start(); } else if (!near && castFor === d.id && dist(q.x, q.y, d.s.x, d.s.y) > 2200) { castFor = null; clearCast(false); maeHome(); juanOff(); } }
function startsCheck() {
  if (G.mission) return; const q = ppos(), sp = Math.hypot(q.vx || 0, q.vy || 0);
  if (declined && dist(q.x, q.y, declined.x, declined.y) > 90) declined = null;
  for (const j of JOBS) { if (declined && declined.x === j.x && declined.y === j.y) continue; if (dist(q.x, q.y, j.x, j.y) < (player.mode === 'car' ? 44 : 26) && sp < 140 && !retry) { openDialog(genJob(), j); return; } }
}
function openDialog(def, s) { pending = def; pendingStart = s; G.state = 'dialog'; $('#dlgImg').src = pal().sym; $('#dlgFrom').textContent = pal().full; $('#dlgTitle').textContent = def.t; $('#dlgText').textContent = fillT(def.b); $('#dlgReward').textContent = `Pays $${def.r.toLocaleString()}`; $('#dlgYes').textContent = 'Let\'s go'; $('#dlgNo').textContent = 'Later'; $('#dlg').classList.remove('hide'); sfx('text'); stopInputs(); }
function closeDialog(ok) { $('#dlg').classList.add('hide'); G.state = 'play'; if (pending && pending.ck) { const R = pending; pending = null; if (ok) { retry = null; startAgain(R); } else dropMission(); return; } if (ok) { startMission(pending); if (!chatterOK) refreshChatter(true); } else declined = pendingStart; pending = null; }
function startMission(def, at) { remember(def); G.mission = { def, si: at ? at.si : 0, timer: null, t: 0, ck: null, talk: [], talkT: 0, did: {}, ...(at && at.hub ? { ...at.hub, did: { ...at.hub.did } } : {}) }; if (def.juan) juanReset(); castFor = null; retry = null; CALL = null; G.call = false;
  if (def.along && !COMP.on) { const p = G.lastPP && dist(G.lastPP.x, G.lastPP.y, ppos().x, ppos().y) < 200 ? G.lastPP : null; joinPal(p ? p.x : undefined, p ? p.y : undefined); }
  if (def.setup) def.setup(G.mission, !!at); enterStep(); }
const step = () => G.mission && G.mission.def.st[G.mission.si];
function enterStep() {
  const M = G.mission; let st = M.def.st[M.si]; while (st && st.if && !st.if()) { M.si++; st = M.def.st[M.si]; } if (!st) return passMission();
  if (st.zone && player.mode === 'car') exitCar(); letGo(); roomStep(st); G.alone = !!st.alone; soon(M.def.st.slice(M.si, M.si + 3));
  M.ez = fell.k === M.def.id + ' ' + M.si ? Math.min(3, fell.n) : 0; M.t = 0; if (st.time) M.timer = st.time * ez(-.2); else if (M.def.v2) M.timer = null;
  if (!M.ck || st.ck) { const q = ppos(), c = player.mode === 'car' ? player.car : null; M.ck = { si: M.si, hub: { did: { ...M.did }, on: M.on, back: M.back }, x: q.x, y: q.y, a: c ? c.a : player.a, hour: G.hour, car: c && !Object.values(VEH).includes(c) ? [c.type, c.col, c.name] : null, veh: c ? Object.keys(VEH).find(k => VEH[k] === c) || null : null }; }
  G.hush = !!st.quiet; if (st.on) st.on(M); if (G.mission !== M) return; const b = BL[st.k]; if (b && b.enter) b.enter(st, M);
  if (st.stars) raiseWanted(st.stars, st.cry || 'Cops are on to you!'); if (st.k === 'jump') G.jumpFlag = false; if (st.k === 'punch') JUAN.done = false;
  if (st.talk) { M.talk = (typeof st.talk === 'function' ? st.talk() : st.talk).slice(); M.talkT = 1.6; }
  if (st.k === 'scene') { const L = typeof st.lines === 'function' ? st.lines() : st.lines; if (player.mode === 'car') exitCar(); startScene(L, st.at, () => { if (G.mission === M) nextStep(); }, st); }
}
// what people say on the way: a line at a time, while you drive or walk
function talkTick(dt) { const M = G.mission; if (!M.talk.length) return; M.talkT -= dt; if (M.talkT > 0) return; const [w, t] = M.talk.shift(), d = Math.max(2.5, t.length * .062) + .3; subtitle(spk(w), fillT(t), d); M.talkT = d + .35; if (BOSSX.hide && w === 'B') sfx('step', .2); }
function updateMission(dt) {
  const M = G.mission; if (!M) return; const st = M.def.st[M.si]; M.t += dt;
  if (M.timer != null) { M.timer -= dt; if (M.timer <= 0) return failMission('Out of time'); }
  if (M.def.v2) { for (const k in VEH) { const c = VEH[k]; if (c.must && (c.gone || c.dead || c.hp <= 0)) return failMission(`${/'s |^The /.test(c.name) ? '' : 'The '}${c.name} is wrecked`); } talkTick(dt); }
  const q = ppos(), b = BL[st.k];
  if (b) { const res = b.tick(st, M, dt); if (G.mission !== M) return; if (typeof res === 'string') return failMission(res); if (res === true) nextStep(); else if (res && res.to) nextStep(res.to); return; }
  if (st.k === 'goto') { const rightCar = !st.with || player.car === VEH[st.with], slow = !st.stop || Math.hypot(q.vx || 0, q.vy || 0) < 60; if (st.tick) { const res = st.tick(M, dt); if (G.mission !== M) return; if (typeof res === 'string') return failMission(res); if (res === true) return nextStep(); }
    if ((!st.car || player.mode === 'car') && (!st.foot || player.mode === 'foot') && rightCar && slow && (!st.calm || G.wanted === 0) && dist(q.x, q.y, st.x, st.y) < (st.r || 45)) nextStep(); }
  else if (st.k === 'evade') { if (G.wanted === 0) nextStep(); } else if (st.k === 'jump') { if (G.jumpFlag) nextStep(); } else if (st.k === 'punch') { if (JUAN.done) nextStep(); } else if (st.k === 'wait') { if (M.t > (st.t || 1)) nextStep(); }
}
// to: the tag of the step that comes next instead. back: the end of one part of a job, on to whatever is still open (blocks3.js, any)
export function nextStep(to) { const M = G.mission, st = M.def.st[M.si], b = BL[st.k]; if (b && b.leave) b.leave(st, M); if (st.off) st.off(M); if (G.mission !== M) return; if (to) M.si = M.def.st.findIndex(s => s.tag === to); else if (st.back && M.on) { M.did[M.on] = 1; M.on = null; M.si = M.back; } else M.si++; sfx('chime'); if (M.si >= M.def.st.length) return passMission(); enterStep(); }
let jobNr = 0;   // which job was passed last: what is still to come after it (scenes, cards) only comes if no fresh start came in between
function passMission() {
  const nr = ++jobNr, M = G.mission, d = M.def; G.cash += d.r; big('MISSION PASSED', `+$${d.r.toLocaleString()}`, '#ffd23f'); sfx('pass'); logEvent(`${me().name} completed ${d.t}`);
  const last = d.st[d.st.length - 1]; G.mission = null; G.hush = G.alone = false; letGo();
  if (!d.side) { if (d.fx) applyFx(typeof d.fx === 'function' ? d.fx() : d.fx); G.mem = null; G.story++; nextDef(); G.sid = STORY[G.story] ? STORY[G.story].id : null; if (!COMP.on) COMP.pend = G.T + 2.4; const talks = !!d.outro; loveEvent('mission', talks ? 1 : 0); PIA.pend = d.noPia ? -1 : G.story; PIA.at = G.T + (d.outroMeet || d.outro ? 4 : 12);
    const outro = typeof d.outro === 'function' ? d.outro() : d.outro, tidy = () => { endBlocks(true); clearCast(true); maeHome(); juanOff(); PIA.ph === 'story' && piaGone(); if (d.clean) d.clean(); if (d.after) d.after(); if (d.report) setTimeout(() => openStory(d.report), 1200); };
    // the closing scene comes first: no cookies and no next job before it
    G.scene = !!(outro && (d.lead2 || d.outroMeet)); if (outro && d.lead2) setTimeout(() => whenPlay(() => { if (nr !== jobNr) return; G.scene = false; if (player.mode === 'car') exitCar(); if (d.lead2 === 'B') startCut(outro, BOSS_P.x, BOSS_P.y, tidy, undefined, false, { cast: { ...CAST } }); else startScene(outro, d.lead2, tidy); }), 2300);
    else if (outro && d.outroMeet) { if (player.mode === 'car') { player.car.vx *= .2; player.car.vy *= .2; } setTimeout(() => whenPlay(() => { if (nr !== jobNr) return; G.scene = false; if (player.mode === 'car') exitCar(); startCut(outro, last.x, last.y, d.v2 ? tidy : null); }), 1600); }
    else { if (d.phone) phoneCall(typeof d.phone === 'function' ? d.phone() : d.phone, 2.5); if (d.v2) tidy(); }
    const nx = STORY[G.story]; if (nx && nx.ch !== d.ch) setTimeout(() => { if (nr === jobNr) chapterCard(nx.ch); }, d.report ? 0 : 14000);
    if (G.story === STORY.length) setTimeout(() => toast(`${pal().name}: Quiet night. Too quiet. Green $ markers keep paying.`, 5), 9000); }
  save(); refreshChatter();
}
// a scene waits until you are back in the game (not paused, not on the map, not knocked out)
function whenPlay(f) { if (player.mode === 'car') player.downT = 0; if (G.state === 'play' && !(player.downT > 0)) f(); else if (G.state !== 'title') setTimeout(() => whenPlay(f), 400); }
let retry = null, fell = { k: '', n: 0 };   // (fell: the step that went wrong last, and how often)
export function failMission(why, quiet) { const M = G.mission; if (!M) return; { const k = M.def.id + ' ' + M.si; fell = { k, n: fell.k === k ? fell.n + 1 : 1 }; } const d = M.def, st = d.st[M.si], b = BL[st.k]; if (b && b.leave) b.leave(st, M);
  if (!d.side) { if (!COMP.on) COMP.pend = G.T + .5; retry = { def: d, ck: M.ck || { si: 0 }, why: why || '', t: G.T + (quiet ? 1 : 2.6) }; } if (d.juan) JUAN.on = false; G.mission = null; G.hush = G.alone = false; letGo();
  if (d.clean) d.clean(); if (d.v2) { endBlocks(false); maeHome(); juanOff(); PIA.ph === 'story' && piaGone(); for (const c of G.cars) if (c.driver === 'cop' && c.keep) c.keep = false; }
  if (!quiet) { big('MISSION FAILED', why, '#ff7a6b'); sfx('fail'); } }
// What the story remembered when you began a job. Ending the job puts that back: what you chose in an unfinished job does not count,
// and when you start it again, it is like the first time
function remember(d) { if (!d.side && (!G.mem || G.mem.id !== d.id)) G.mem = { id: d.id, st: JSON.parse(JSON.stringify(G.st)), cash: 0, bond: 0 }; }
function undo(id) { const m = G.mem; G.mem = null; if (!m || m.id !== id) return; loadStory(m.st); G.cash = Math.max(0, G.cash - (m.cash || 0)); if (m.bond) G.love.bond = clamp(G.love.bond - m.bond, 0, 100); }
// you end a job before it is done (pause menu, or "Later" when somebody asks). It waits at its start
export function dropMission() { const M = G.mission, d = M ? M.def : retry && retry.def; if (!d) return; if (M) failMission('', true); fell = { k: '', n: 0 }; retry = pending = pendingStart = castFor = null; undo(d.id); clearWanted(); save(); toast(d.side ? 'Side job ended' : `"${d.t}" is over for now. You can start it again whenever you like`, 5); }
// after a failed job your partner asks: again from the last stage, or later. Coming back to the game in the middle of one, the same question
function retryTick() { if (retry && player.mode === 'car') player.downT = 0; if (!retry || G.state !== 'play' || G.T < retry.t || player.downT > 0) return; pending = retry; pendingStart = null; G.state = 'dialog'; $('#dlgImg').src = pal().sym; $('#dlgFrom').textContent = pal().full; $('#dlgTitle').textContent = retry.def.t;
  $('#dlgText').textContent = retry.back ? 'There you are. We were in the middle of this one. Do we go on, or leave it for now?' : `${retry.why ? retry.why + '. ' : ''}${pick(['Again? I know you have it in you.', 'Shake it off. We pick up where it went wrong.', 'Nobody saw that. Well, some people. Again?', 'They are getting tired, too. Again?'])}`; $('#dlgReward').textContent = retry.ck.si > 0 ? `${retry.back ? 'Goes on' : 'Starts'} from the last stage` : ''; $('#dlgYes').textContent = retry.back ? 'Go on' : 'Try again'; $('#dlgNo').textContent = retry.back ? 'End it for now' : 'Later'; $('#dlg').classList.remove('hide'); sfx('text'); stopInputs(); }
function startAgain(R) { const k = R.ck, d = R.def; clearWanted(); G.hp = 100; if (player.car) { player.car.driver = null; player.car = null; } if (k.x !== undefined) { respawn(k.x, k.y, k.a); streamCity(k.x, k.y, true); }
  if (k.hour !== undefined) G.hour = k.hour; if (COMP.on) { COMP.inCar = false; COMP.x = player.x + 12; COMP.y = player.y + 8; }
  startMission(d, k); const c = k.veh ? VEH[k.veh] : k.car ? makeCar(k.car[0], k.x, k.y, k.a, k.car[1]) : null; if (c) { if (!k.veh) { c.name = k.car[2]; for (const o of G.cars) if (dist(o.x, o.y, c.x, c.y) < 44) removeCar(o); G.cars.push(c); } else { c.x = k.x; c.y = k.y; c.a = k.a; } enterCar(c, true); } }
// Mae away from her door: riding along, or somewhere else in town
export const BOSSX = { hide: false, follow: false, home: { x: BOSS.x, y: BOSS.y, a: BOSS.a } };
export function maeAt(x, y, a) { const p = clear({ x, y }, 5); BOSS.x = p.x; BOSS.y = p.y; BOSS.a = a ?? BOSS.a; BOSSX.hide = false; }
export const maeRide = () => { BOSSX.hide = true; };
const DORM_DOOR = (() => { const p = MAE_DORM(); return { x: p.x, y: p.y, a: 0 }; })();   // where she hides after chapter 3
export function maeHome() { Object.assign(BOSS, G.st.flag.hiding ? DORM_DOOR : BOSSX.home); BOSSX.hide = false; BOSSX.follow = false; }
export function maeFollow() { BOSSX.follow = true; const q = ppos(), p = clear({ x: q.x - Math.cos(player.a) * 18, y: q.y - Math.sin(player.a) * 18 }, 5); BOSS.x = p.x; BOSS.y = p.y; BOSSX.hide = player.mode === 'car'; }
export function piaAt(x, y, a) { const p = clear({ x, y }, 5); Object.assign(PIA, { x: p.x, y: p.y, a: a || 0, ph: 'story', pend: -1 }); wantAvatar(3); }
export function juanAt(x, y, a, mode) { const p = clear({ x, y }, 6); Object.assign(JUAN, { on: true, x: p.x, y: p.y, a, mode: mode || 'idle', done: true, hit: 0, fleeT: 0, story: true }); wantAvatar(4); }
export function juanOff() { if (JUAN.story) { JUAN.on = false; JUAN.story = false; } }
// who says a line: P the partner, M me, B the boss (Mae), anything else is a name
const spk = w => w === 'P' ? pal().name : w === 'M' ? me().name : w === 'B' ? 'Mae' : w === 'C' ? 'Pia' : w === 'J' ? 'Juan' : WHO[w] ? WHO[w].n : w;
let CALL = null;   // a phone call after a job: one line at a time, only while you play (a scene or the next job ends it)
function phoneCall(lines, delay) { CALL = { q: lines.slice(), t: delay || 0 }; G.call = true; }
function callTick(dt) { if (!CALL) return; CALL.t -= dt; if (CALL.t > 0) return; const l = CALL.q.shift(); if (!l) { CALL = null; G.call = false; return; } CALL.live = true; const d = Math.max(3, l[1].length * .065); sfx('text'); subtitle(spk(l[0]), fillT(l[1]), d); CALL.t = d + .2; }
export function targets() {
  const a = []; const M = G.mission;
  if (M) { const st = M.def.st[M.si]; const bl = BL[st.k]; if (bl && bl.targets) a.push(...bl.targets(st, M)); if (st.k === 'goto' && st.with && player.car !== VEH[st.with]) { const c = VEH[st.with]; if (c) a.push({ x: c.x, y: c.y, col: '#ffd23f', lab: '!', r: 26 }); } else if (st.k === 'goto') { a.push({ x: st.x, y: st.y, col: st.cp ? '#4cc9ff' : '#ffd23f', lab: st.cp ? String(M.si + 1) : '!', r: st.r || 45 }); const nx = M.def.st[M.si + 1]; if (st.cp && nx && nx.cp) a.push({ x: nx.x, y: nx.y, col: '#1d6e8c', lab: String(M.si + 2), r: nx.r, ghost: 1 }); }
    if (st.k === 'punch' && JUAN.on) a.push({ x: JUAN.x, y: JUAN.y, col: '#ff5f57', lab: 'J', r: 26 });
    if (st.marks) a.push(...st.marks(M)); for (const c of hunted()) a.push({ x: c.x, y: c.y, col: '#ff5f57', lab: '', r: 12, dot: 1 });
    if (st.k === 'jump') for (const r of ramps) a.push({ x: r.x, y: r.y, col: '#ff9f1c', lab: '^', r: 30 }); }
  else { const nd = nextDef(); if (nd && (nd.place || (!COMP.on && !(COMP.arrive > 0)))) { const s = nd.s; a.push({ x: s.x, y: s.y, col: '#ffd23f', lab: nd.lab || pal().name[0], r: 22 }); } for (const j of JOBS) a.push({ x: j.x, y: j.y, col: '#5be37d', lab: '$', r: 22 }); a.push({ x: SHOP.x, y: SHOP.y, col: '#ff5f57', lab: 'A', r: 14, shop: 1 }); }
  if (GPS.dest) a.push({ x: GPS.dest.x, y: GPS.dest.y, col: '#c77dff', lab: 'G', r: 30, shop: 1 });   // shop: not a goal for the HUD arrow
  return a;
}
function mainTarget() { const t = targets().filter(x => !x.shop && !x.dot); if (!t.length) return null; if (G.mission) return t[0]; const q = ppos(); return t.slice().sort((a, b) => (a.col === '#ffd23f' ? -1e5 : 0) + dist(a.x, a.y, q.x, q.y) - ((b.col === '#ffd23f' ? -1e5 : 0) + dist(b.x, b.y, q.x, q.y)))[0]; }

/* ---------- cutscenes ---------- */
// npc: a side character in the scene ({ x, y }, spoken by B Mae or C Pia). nopal: the partner is not there
// o.cast: who can speak ({ letter: person }), o.black: only the words on a black screen
export function startCut(lines, px, py, onEnd, npc, nopal, o = {}) {
  resetBody(); closeMoves(); player.downT = 0; player.vx = player.vy = 0; COMP.hi = 0;
  if (npc) { player.a = Math.atan2(npc.y - player.y, npc.x - player.x); player.moving = false; }
  else { const q = ppos(), ang = Math.atan2(py - q.y, px - q.x), mx = px - Math.cos(ang) * 18, my = py - Math.sin(ang) * 18; const r = pushOut(mx, my, 7);
  player.x = mx + (r ? r[0] : 0); player.y = my + (r ? r[1] : 0); player.a = Math.atan2(py - player.y, px - player.x); player.moving = false; }
  const boss = !npc && dist(px, py, BOSS.x, BOSS.y) < 90; if (boss) npc = BOSS;
  if (boss) { const nx = Math.cos(BOSS.a), ny = Math.sin(BOSS.a); px = BOSS_P.x; py = BOSS_P.y; const p = { x: BOSS.x + nx * 2.6 * K + ny * 1.5 * K, y: BOSS.y + ny * 2.6 * K - nx * 1.5 * K }; const r2 = pushOut(p.x, p.y, 7); player.x = p.x + (r2 ? r2[0] : 0); player.y = p.y + (r2 ? r2[1] : 0); player.a = Math.atan2((BOSS.y + py) / 2 - player.y, (BOSS.x + px) / 2 - player.x); }
  G.cut = { sit: !!o.sit, lines: nopal ? lines.filter(l => l[0] !== 'P') : lines.slice(), cast: o.cast || null, black: !!o.black, i: -1, t: 0, px, py, onEnd, shot: 0, boss, npc, nopal }; G.state = 'cut'; bigT = 0; E.big.classList.remove('show'); $('#black').classList.toggle('on', !!o.black); if (COMP.on && !nopal) { COMP.x = px; COMP.y = py; COMP.inCar = false; COMP.car = null; } E.toast.classList.remove('show'); toastT = 0; stopInputs(); $('#hud').classList.add('cutting'); $('#tc').classList.add('hide'); E.skip.classList.remove('hide'); $('#cuttap').classList.remove('hide'); nextLine();
  const c = G.cut; if (c && !c.black && !c.choice && faceless(c)) { c.wait = 6; $('#black').classList.add('now', 'on'); E.subs.classList.remove('show'); }
}
// a scene opens when its people have their faces: on a slow line the picture stays dark for a moment, six seconds at most
function faceless(c) { for (const k in c.cast || {}) { const p = c.cast[k]; if (dist(p.x, p.y, player.x, player.y) < 220 && (p === BOSS ? !AV[2] : p === PIA ? !AV[3] : p === JUAN ? !AV[4] : bodyComing(p))) return true; } return false; }
function openCut(c) { c.wait = 0; $('#black').classList.remove('now', 'on'); const l = c.lines[c.i]; if (l && l[0] !== '?') subtitle(spk(l[0]), fillT(l[1]), c.t); }
function nextLine() { const c = G.cut; if (!c || c.choice) return; if (c.wait > 0) return openCut(c); c.i++; if (c.i >= c.lines.length) return endCut(); const l = c.lines[c.i]; if (l[0] === '?') return askChoice(c, l[1]); const [w, txt] = l, who = spk(w); if (c.who !== 'M' && posOf(c, c.who)) c.other = c.who; if (c.who && c.who !== w) c.prev = c.who; c.who = w; c.t = c.dur = Math.max(2.6, txt.length * .062) + .4; c.snap = true; if (l[2]) l[2](); c.look = (typeof l[3] === 'function' ? l[3]() : l[3]) || null;   // (something happens with this line)
  subtitle(who, fillT(txt), c.t); }
// skipping stops at the next choice: nobody decides for you
function skipCut() { const c = G.cut; if (!c || c.choice) return; if (c.wait > 0) openCut(c); for (let i = c.i + 1; i < c.lines.length; i++) if (c.lines[i][0] === '?') { c.i = i - 1; nextLine(); return; } endCut(); }
function endCut() { const c = G.cut; if (!c) return; G.cut = null; for (const o of G.cars) if (o.cutHid && !o.gone) { o.cutHid = false; o.mesh.visible = true; } G.state = 'play'; $('#black').classList.remove('now', 'on'); $('#choice').classList.add('hide'); $('#hud').classList.remove('cutting'); if (isTouch) $('#tc').classList.remove('hide'); E.skip.classList.add('hide'); $('#cuttap').classList.add('hide'); E.subs.classList.remove('show'); camS.yaw = player.a; camS.lookT = 0; if (c.onEnd) c.onEnd(); }
function updateCut(dt) { const c = G.cut; if (!c) return; if (c.cast) castCut(c); if (c.wait > 0) { if ((c.wait -= dt) <= 0 || !faceless(c)) openCut(c); return; } if (c.choice) { if (c.choice.t) { c.ct -= dt; $('#chT').style.width = Math.max(0, c.ct / c.choice.t * 100) + '%'; if (c.ct <= 0) pickChoice(c.choice.safe || 0); } return; } c.t -= dt; if (c.t <= 0) nextLine(); }
// where the speaker stands: null for a voice on the phone (the picture stays on whoever is there)
function posOf(c, w) { if (w === 'M') return player; if (w === 'P') return c.nopal ? null : { x: c.px, y: c.py }; if (c.cast && c.cast[w]) return c.cast[w]; if (w === 'B' && c.boss) return BOSS; if ((w === 'C' || w === 'B') && c.npc) return c.npc; if (w === 'J' && JUAN.on) return JUAN; return null; }
// who a line is for: whoever spoke before. You and your partner count as one side: people look at you
function toWhom(c) { const w = c.who, p = c.prev; if (w === 'M' || !posOf(c, w)) return (p && p !== 'M' && posOf(c, p)) || posOf(c, c.other) || c.npc || { x: c.px, y: c.py }; const s = posOf(c, w), q = p && p !== 'M' && p !== 'P' && p !== w && w !== 'P' && posOf(c, p); return q && dist(q.x, q.y, s.x, s.y) > 14 ? q : player; }   // (two who stand shoulder to shoulder: seen from where you are)
// the cast listens and talks: whoever has the line gestures, everybody looks at the speaker
function castCut(c) { const s = posOf(c, c.who) || player; for (const k in c.cast) { const p = c.cast[k]; if (p.extra || (p.mode !== 'story' && p !== JUAN)) continue; const t = k === c.who ? toWhom(c) : s; if (p === JUAN) { JUAN.mode = k === c.who ? 'talk' : 'idle'; continue; } if (p.keepPose) continue; p.pm = k === c.who ? 'talk' : p.rest || 'idle'; if (dist(t.x, t.y, p.x, p.y) > 2) p.a = Math.atan2(t.y - p.y, t.x - p.x); } }
// a scene with one of the cast: you walk up to them, your partner beside you
export function startScene(lines, key, onEnd, o = {}) {
  const all = { ...CAST }; if (BOSSX.hide === false && dist(BOSS.x, BOSS.y, ppos().x, ppos().y) < 400) all.B = BOSS; if (PIA.ph === 'story') all.C = PIA; if (JUAN.on) all.J = JUAN;
  // the dorm kitchen: everybody is moved into the room for the scene, and back afterwards. Its lamp is an evening sun nobody sees
  if (o.room) { const R = o.room === 'office' ? OFFICE : KITCHEN, s = { x: player.x, y: player.y, a: player.a, h: G.hour, r: G.rain, w: G.wet }; R.g.visible = true; if (R.win) R.win(s.h, G.winter); G.setBox = R.box; G.hour = 17.7; G.rain = 0; if (R.mae) { maeAt(R.mae.x, R.mae.y, R.mae.a); all.B = BOSS; } if (all[o.room] && R.third) Object.assign(all[o.room], { x: R.third.x, y: R.third.y, px: R.third.x, py: R.third.y, a: R.third.a, ha: R.third.a, home: R.third.a }); player.x = R.me.x; player.y = R.me.y; streamCity(R.x, R.y, true); G.indoor = true;
    startCut(lines, R.pal.x, R.pal.y, () => { R.g.visible = false; G.indoor = false; G.setBox = null; G.hour = s.h; G.rain = s.r; G.wet = s.w; respawn(s.x, s.y, s.a); streamCity(s.x, s.y, true); if (onEnd) onEnd(); }, R.mae ? BOSS : R.pal, o.nopal, { cast: all }); return; }
  // stage: { x, y, a }: you stand there looking along a, your partner in front of you (for a view worth looking at)
  if (o.stage) { const g = o.stage, d = o.sit ? 25 : 20, sd = o.sit ? 9 : 5, m = clear({ x: g.x, y: g.y }, 6), q = clear({ x: g.x + Math.cos(g.a) * d - Math.sin(g.a) * sd, y: g.y + Math.sin(g.a) * d + Math.cos(g.a) * sd }, 5); player.x = m.x; player.y = m.y; startCut(lines, q.x, q.y, onEnd, undefined, o.nopal, { cast: all, sit: o.sit }); if (G.cut) { G.cut.fov = g.fov; G.cut.up = g.up; } return; }
  const n = key === 'P' ? null : key === 'M' ? null : all[key]; if (o.black || !n) { const p = compPos() || { x: player.x + 14, y: player.y + 10 }; startCut(lines, p.x, p.y, onEnd, o.black ? player : undefined, o.nopal, { cast: all, black: o.black }); return; }
  if (o.keep) { const m = clear({ ...o.me }, 6), q = clear({ ...(o.palAt || { x: o.me.x + 12, y: o.me.y + 12 }) }, 5); player.x = m.x; player.y = m.y; startCut(lines, q.x, q.y, onEnd, n, o.nopal, { cast: all, sit: o.sit }); return; }
  let ang = Math.atan2(player.y - n.y, player.x - n.x); if (o.from !== undefined) ang = o.from; let best = null; const rest = Object.keys(all).filter(k => all[k] !== n && all[k] !== BOSS && dist(all[k].x, all[k].y, n.x, n.y) < 110 && !(all[k].key || '').startsWith('guard') && !all[k].extra);
  for (const da of [0, .5, -.5, 1, -1, 1.6, -1.6, 2.2, -2.2, 3.1]) { const a = ang + da, m = { x: n.x + Math.cos(a) * 19, y: n.y + Math.sin(a) * 19 }, pp = { x: n.x + Math.cos(a + .95) * 17, y: n.y + Math.sin(a + .95) * 17 }; const bad = (pushOut(m.x, m.y, 6) ? 2 : 0) + (pushOut(pp.x, pp.y, 5) ? 1 : 0) + [6, 12, 18, 26, 34, 42, 50].reduce((s, r) => s + (solidAt3(n.x + Math.cos(a) * r, n.y + Math.sin(a) * r, 20) ? (r < 20 ? 3 : 1) : 0) + (solidAt3(n.x + Math.cos(a) * r - Math.sin(a) * 13, n.y + Math.sin(a) * r + Math.cos(a) * 13, 20) ? .4 : 0), 0); if (!best || bad < best.bad) best = { bad, m, pp, a }; if (!bad) break; }
  // everybody else in the scene stands on the other side, so nobody hides behind your partner
  rest.forEach((k, i) => { const p = all[k], s = clear({ x: n.x + Math.cos(best.a - 1.05 - i * .75) * 17, y: n.y + Math.sin(best.a - 1.05 - i * .75) * 17 }, 5); p.x = p.px = s.x; p.y = p.py = s.y; p.a = p.ha = Math.atan2(n.y - s.y, n.x - s.x); });
  player.x = best.m.x; player.y = best.m.y; clear(player, 6); clear(best.pp, 5); startCut(lines, best.pp.x, best.pp.y, onEnd, n, o.nopal, { cast: all });
}

/* ---------- choices ---------- */
function askChoice(c, ch) {
  const done = ch.quick ? undefined : picked(ch.id); if (done !== undefined && ch.o[done]) { c.lines.splice(c.i + 1, 0, ...(sayOf(ch.o[done]) || [])); nextLine(); return; }   // decided before (a second try at the same job): it stays decided
  c.choice = ch; c.ct = ch.t || 0; E.subs.classList.remove('show'); E.skip.classList.add('hide'); sfx('text');
  $('#chQ').textContent = fillT(ch.q); $('#chT').parentNode.classList.toggle('hide', !ch.t); const L = $('#chL'); L.textContent = '';
  ch.o.forEach((o, i) => { const b = document.createElement('button'), ok = optOk(o); b.type = 'button'; b.className = 'chb'; b.disabled = !ok; const k = document.createElement('i'), t = document.createElement('b'), d = document.createElement('small'); k.textContent = i + 1; t.textContent = fillT(o.l); d.textContent = ok ? fillT(o.s || '') : o.why2 || 'Not possible right now'; b.append(k, t, d); b.addEventListener('click', e => { e.stopPropagation(); e.currentTarget.blur(); pickChoice(i); }); L.appendChild(b); });
  c.armed = performance.now() + 350; $('#choice').classList.remove('hide');
}
const sayOf = o => typeof o.say === 'function' ? o.say() : o.say;
function pickChoice(i) {
  const c = G.cut; if (!c || !c.choice) return; const ch = c.choice, o = ch.o[i]; if (!o || !optOk(o) || performance.now() < c.armed) return; const say = sayOf(o) || [];
  c.choice = null; $('#choice').classList.add('hide'); E.skip.classList.remove('hide'); if (!ch.quick) choose(ch, i); if (o.f) o.f(); sfx('chime'); save(); c.lines.splice(c.i + 1, 0, ...say); nextLine();
}
// small notes about what a choice changed
export function note(t, kind) { const el = document.createElement('div'); el.className = 'nt ' + (kind || ''); el.textContent = t; const N = $('#notes'); N.appendChild(el); while (N.children.length > 4) N.firstChild.remove(); setTimeout(() => el.classList.add('out'), 4200); setTimeout(() => el.remove(), 4800); }
storyHooks.note = note; storyHooks.pal = () => pal().name; storyHooks.bond = (n, why) => bond(n, why, true);
function chapterCard(n) { if (G.state !== 'play') { setTimeout(() => chapterCard(n), 1500); return; } if (!CHAPTERS[n] || !STORY.some(d => d.ch === n)) return; big(`CHAPTER ${n}`, CHAPTERS[n], '#ffd23f', 4); sfx('pass'); }

/* ---------- your story: what the city remembers ---------- */
function openStory(rep) {
  if (G.state !== 'play' && G.state !== 'pause') return; $('#pause').classList.add('hide'); G.state = 'story'; stopInputs(); const S = G.st, el = (t, c, x) => { const n = document.createElement(t); if (c) n.className = c; if (x !== undefined) n.textContent = x; return n; }, B = $('#stB'); B.textContent = '';
  const d = STORY[Math.min(G.story, STORY.length - 1)], ch = rep && rep.ch || d.ch; $('#stH').textContent = rep && rep.title || `CHAPTER ${ch}`; $('#stS').textContent = rep && rep.sub || `${CHAPTERS[ch] || ''}  ·  ${storyDone()} of ${storyLen()} story jobs done`;
  const row = (l, w, v, a, b, col) => { const r = el('div', 'strow'); r.append(el('span', '', l), el('em', '', w)); const bar = el('div', 'stbar'), i = el('i'); const z = (0 - a) / (b - a), f = (v - a) / (b - a); i.style.left = (a < 0 ? Math.min(z, f) : 0) * 100 + '%'; i.style.width = Math.max(1.5, (a < 0 ? Math.abs(f - z) : f) * 100) + '%'; i.style.background = col; bar.append(i); r.append(bar); B.append(r); };
  row(pal().name, `♥ ${G.love.bond}`, G.love.bond, 0, 100, '#ff7eb6'); row('Mae', maeWord(S.mae), S.mae, 0, 100, '#ff9f7a'); row('You', soulWord(S.soul), S.soul, -100, 100, S.soul < 0 ? '#ff5f57' : '#7ee08a'); row('Brandt\'s file on you', fileWord(S.file), S.file, 0, 10, '#7fb8ff'); if (G.story > 0) row('Juan', juanWord(S.juan), S.juan, -3, 3, S.juan < 0 ? '#ff5f57' : '#7ee08a');
  const side = (t, L) => { if (!L.length) return; const r = el('div', 'stchips'); r.append(el('span', '', t)); for (const n of L) r.append(el('b', '', n)); B.append(r); }; side('On your side', S.allies); side('Against you', S.foes); side('Dead', S.dead);
  if (S.log.length) { B.append(el('h4', '', 'What you decided')); const L = el('div', 'stlog'); for (const [id, q, a] of (rep && rep.ids ? S.log.filter(l => rep.ids.includes(l[0])) : S.log).slice(-14)) { const r = el('div'); r.append(el('span', '', fillT(q)), el('b', '', fillT(a))); L.append(r); } B.append(L); }
  B.append(el('h4', '', `Endings found: ${S.ends.length} of 5`)); const E5 = el('div', 'stends'); for (const k in ENDINGS) { const got = S.ends.includes(k), n = el('b', got ? 'got' : '', got ? ENDINGS[k].n : '?'); E5.append(n); } B.append(E5); B.append(el('p', 'keys', rep && rep.foot || `${openEndings(S).length} of 5 endings are still open to you.`));
  $('#storyp').classList.remove('hide'); $('#storyp').scrollTop = 0;
}
function closeStory() { $('#storyp').classList.add('hide'); if (G.state === 'story') G.state = 'play'; }

/* ---------- camera ---------- */
// where to stand for a picture of whoever speaks: over a shoulder, with nothing and nobody in front of the lens. First over the
// shoulder of whoever is being spoken to, then over yours or your partner's
const nearer = (ls, sp, look) => { const far = dist(ls.x, ls.y, sp.x, sp.y), want = look ? 26 : 40; return far > (look ? 34 : 64) ? { x: sp.x + (ls.x - sp.x) * want / far, y: sp.y + (ls.y - sp.y) * want / far } : ls; };   // somebody across the street or the room: go nearer
function findShot(c, sw, sp, gy, back, side) {
  const B = G.setBox, two = c.nopal ? null : { x: c.px, y: c.py }, all = [sw === 'M' ? null : player, sw === 'P' ? null : two, c.npc, ...Object.values(c.cast || {})].filter(p => p && !p.gone && dist(p.x, p.y, sp.x, sp.y) > 3), first = sw === c.look && sw !== 'M' ? player : toWhom(c);
  const refs = [first, sw === 'M' ? two : player, sw === 'M' || sw === 'P' ? null : two].filter((p, i, L) => p && L.findIndex(q => q && dist(p.x, p.y, q.x, q.y) < 3) === i);
  for (const free of [2, 1, 0]) for (const ref of free ? refs : refs.slice(0, 1)) {
    const ls = nearer(ref, sp, sw === c.look), dx = ls.x - sp.x, dy = ls.y - sp.y, d = Math.hypot(dx, dy) || 1, ux = dx / d, uy = dy / d, others = all.filter(p => dist(p.x, p.y, ls.x, ls.y) > 3), body = ls === ref;
    for (const w of free ? [13, 20, 8, 28] : [13]) for (const f of [1, .72, .5, .3]) for (const s of [side, -side]) {
      const bx = ls.x + ux * back * f - uy * w * s, by = ls.y + uy * back * f + ux * w * s, lx = sp.x - bx, ly = sp.y - by, l2 = lx * lx + ly * ly || 1; if ((B && (bx < B[0] || by < B[1] || bx > B[2] || by > B[3])) || solidAt3(bx, by, gy + 22)) continue;
      let ok = true; for (let q = 1, n = Math.max(2, Math.ceil(Math.sqrt(l2) / 9)); q < n && ok; q++) ok = !solidAt3(bx + lx * q / n, by + ly * q / n, gy + 21); if (!ok) continue;
      if (free && (all.some(p => dist(p.x, p.y, bx, by) < 10) || (!INN.z && pushOut(bx, by, 3)))) continue;   // never inside somebody's head, or right behind a lamp post
      if (free > 1 && ((body && Math.abs((ls.x - bx) * ly - (ls.y - by) * lx) / Math.sqrt(l2) < 5.1) || (!INN.z && !B && [.08, .18, .3, .44].some(q => pushOut(bx + lx * q, by + ly * q, 1))) || others.some(p => { const q = ((p.x - bx) * lx + (p.y - by) * ly) / l2; return q > -.1 && q < .93 && Math.hypot(bx + lx * q - p.x, by + ly * q - p.y) < 6 + 3 * (1 - q); }))) continue;   // nothing in the way either, if that can be done
      return { ref, f, s, w };
    }
  }
  return { ref: first, f: 1, s: side, w: 13 };
}
export function updateCamera(dt) {
  if (window.__camO) { const o = window.__camO; camera.position.set(o.x, o.y, o.z); camera.lookAt(o.tx, o.ty, o.tz); return; }   // test hook: a fixed camera
  if (G.state === 'title' || G.state === 'cut') outOfEyes();
  if (G.state === 'title') { const a = G.T * .045, c = MET(140, 20); camera.position.set(c.x + Math.cos(a) * 1500, 560 + Math.sin(G.T * .1) * 60, c.y + Math.sin(a) * 1500); camera.lookAt(c.x, 120, c.y); if (Math.abs(camera.fov - GQ.baseFov) > .1) { camera.fov = GQ.baseFov; camera.updateProjectionMatrix(); } return; }
  // Pia's lines after her first one are close-ups: the camera sits just in front of her, a little to the side, at face height
  if (G.state === 'cut' && G.cut && G.cut.who === 'C' && G.cut.npc && G.cut.i > 0) { const c = G.cut, n = c.npc, d = dist(n.x, n.y, player.x, player.y) || 1, ux = (player.x - n.x) / d, uy = (player.y - n.y) / d, gy = groundH(n.x, n.y), sd = c.i % 2 ? 1 : -1;
    camS.x = n.x + ux * 13 - uy * 3.6 * sd; camS.z = n.y + uy * 13 + ux * 3.6 * sd; camS.y = gy + 22.7; camera.position.set(camS.x, camS.y, camS.z); fillAt(n.x, n.y, gy); camera.lookAt(n.x, gy + 21.7, n.y); c.snap = false;
    if (Math.abs(camera.fov - 30) > .1) { camera.fov = 30; camera.updateProjectionMatrix(); } return; }
  // a small thing they talk about, close up: { x, y, h, a: seen from there, d: how near, up }
  if (G.state === 'cut' && G.cut && G.cut.look && typeof G.cut.look === 'object') { const c = G.cut, q = c.look, d = q.d * (1.12 - .14 * clamp(1 - c.t / (c.dur || 1), 0, 1)) * (camera.aspect < .8 ? 1.5 : 1); for (const o of G.cars) if (o.cutHid) { o.cutHid = false; o.mesh.visible = true; }
    camS.x = q.x + Math.cos(q.a) * d; camS.z = q.y + Math.sin(q.a) * d; camS.y = q.h + (q.up ?? 3); camera.position.set(camS.x, camS.y, camS.z); camera.lookAt(q.x, q.h, q.y); c.snap = true; if (Math.abs(camera.fov - 30) > .1) { camera.fov = 30; camera.updateProjectionMatrix(); } return; }
  if (G.state === 'cut' && G.cut) { const c = G.cut, voice = !posOf(c, c.who), sw = c.look && posOf(c, c.look) ? c.look : voice ? 'M' : c.who, sp = posOf(c, sw), gy = groundH(sp.x, sp.y); let side = sw === 'M' ? -1 : 1, back = 27 + 5 * clamp(c.t / (c.dur || 1), 0, 1);
    if (c.snap || c.shotI !== c.i || !c.shot) { c.shotI = c.i; c.shot = findShot(c, sw, sp, gy, back, side); } const ls = nearer(c.shot.ref, sp, sw === c.look), dx = ls.x - sp.x, dy = ls.y - sp.y, d = Math.hypot(dx, dy) || 1, ux = dx / d, uy = dy / d;
    side = c.shot.s; back *= c.shot.f; const tx = ls.x + ux * back - uy * c.shot.w * side, ty = ls.y + uy * back + ux * c.shot.w * side, k = c.snap ? 1 : 1 - Math.exp(-dt * 4); if (c.snap) for (const p of G.peds) { if (p.mode === 'story' || p.cop || p.foe || p.gone) continue; const lx = sp.x - tx, ly = sp.y - ty, t = clamp(((p.x - tx) * lx + (p.y - ty) * ly) / (lx * lx + ly * ly || 1), -.2, 1); if (Math.hypot(tx + lx * t - p.x, ty + ly * t - p.y) < 13) p.gone = true; }   // nobody strolls through the picture
    c.snap = false; camS.x = lerp(camS.x, tx, k); camS.z = lerp(camS.z, ty, k); const lo = c.sit ? 9 : 0; camS.y = lerp(camS.y, gy + 22.5 - lo * .8, k);
    for (const o of G.cars) { if (o.gone) continue; const lx = sp.x - camS.x, lz = sp.y - camS.z, l2 = lx * lx + lz * lz || 1, t = clamp(((o.x - camS.x) * lx + (o.y - camS.z) * lz) / l2, 0, 1), off = Math.hypot(camS.x + lx * t - o.x, camS.z + lz * t - o.y); o.cutHid = off < 20; o.mesh.visible = !o.cutHid; }   // no car between the camera and whoever speaks
    for (const p of G.peds) { if (p.gone || p.mode === 'story' || p.cop || p.foe) { p.cutHid = false; continue; } const lx = sp.x - camS.x, lz = sp.y - camS.z, t = ((p.x - camS.x) * lx + (p.y - camS.z) * lz) / (lx * lx + lz * lz || 1); if (t < -.4 || t > 1.05) { p.cutHid = false; continue; } p.cutHid = Math.hypot(camS.x + lx * t - p.x, camS.z + lz * t - p.y) < (p.cutHid ? 19 : 15); }   // and nobody who walks in later either
    camera.position.set(camS.x, camS.y, camS.z); fillAt(sp.x, sp.y, gy); camera.lookAt(sp.x - uy * 3 * side, gy - lo + (avatarsReady ? 19.8 : 18.5) + (c.up && sw !== 'M' ? c.up : 0), sp.y + ux * 3 * side); const cf = c.fov && sw !== 'M' ? c.fov : 40; if (Math.abs(camera.fov - cf) > .1) { camera.fov = c.fov ? cf : lerp(camera.fov, cf, .1); camera.updateProjectionMatrix(); } return; }
  if (G.cam && G.state !== 'dead') { outOfEyes(); if (G.cam(dt) !== false) return; }   // a step with its own camera
  playCamera(dt);   // view.js
}

/* ---------- heroes in the world ---------- */
let idleT = 0, clubSpot = null; const PICNIC = { pose: 'groundsit', ph: 0, w: 1, seat: SEAT.groundsit };
/* ---------- Pia, the cookie angel: she shows up in a puff of sparkles when you start at the station and after every story
   mission, walks up with a tin of cookies, hands them out (health full, two snacks) and vanishes again ---------- */
export const PIA = { pend: -1, at: 0, ph: 'off', x: 0, y: 0, a: 0, t: 0 };
const PIA_BACK = [['C', 'You are back! I knew it. I baked just in case.'], ['M', 'Do you ever not have cookies?'], ['C', 'Never. Eat up, the city missed you.']];
const PIA_LINES = [
  [['C', 'Wait, wait, wait! You must be new. Nobody starts in a new city on an empty stomach.'], ['M', 'Who are you?'], ['C', 'Pia. The cookie angel. Fresh from the oven, still warm. Take two.'], ['M', 'Do you do this for everyone?'], ['C', 'Only for the ones who are going to need it. Good luck!']],
  [['C', 'I heard someone yelling at the U Tower and then someone running very fast. Was that you?'], ['M', 'I only did the punching.'], ['C', 'Punching is hungry work. Chocolate chip, still warm.']],
  [['C', 'I heard you met Mae. That calls for cookies.'], ['M', 'How did you even find us?'], ['C', 'Angels know things. Chocolate chip today.']],
  [['C', 'Saving a club\'s sauce is hungry work. Oatmeal raisin!'], ['P', 'She keeps showing up.'], ['C', 'And you keep earning cookies.']],
  [['C', 'That race! I watched from the bridge with a whole tin. I saved you some.'], ['M', 'You saved us some?'], ['C', 'Most of them. Do not count.']],
  [['C', 'Running from the police burns so many calories. Double portion.'], ['M', 'Are you following us?'], ['C', 'Following is a strong word. Catering.']],
  [['C', 'You flew! People who fly get cookies with sprinkles.'], ['P', 'Is there a cookie for every stunt?'], ['C', 'There is a cookie for everything.']],
  [['C', 'You are almost in the news. Celebrity cookies, extra butter.'], ['M', 'Extra butter is the only way.'], ['C', 'Finally, someone gets it.']],
  [['C', 'Midnight cookies are the best cookies. Do not tell anyone I was out this late.'], ['M', 'Your secret is safe.'], ['C', 'So are the cookies. Here.']],
  [['C', 'You saved the club! I baked all night.'], ['P', 'Pia, do you ever sleep?'], ['C', 'Angels nap. Now eat, both of you. Port Solana is yours.']]
];
// the tin she carries: red with a gold lid, in her right hand
const tin = (() => { const g = new THREE.Group(), b = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.15, 1.1, 20), new THREE.MeshStandardMaterial({ color: 0xc8283c, roughness: .35, metalness: .5 })),
  l = new THREE.Mesh(new THREE.CylinderGeometry(1.22, 1.22, .22, 20), new THREE.MeshStandardMaterial({ color: 0xe8b84a, roughness: .3, metalness: .7 })); l.position.y = .62; g.add(b, l); g.visible = false; scene.add(g); return g; })();
const _tp = new THREE.Vector3();
function sparkle(x, y, n) { const gy = groundH(x, y); for (let k = 0; k < n; k++) part(x + rnd(-4, 4), y + rnd(-4, 4), gy + rnd(2, 20), rnd(-6, 6), rnd(-6, 6), rnd(4, 14), rnd(.6, 1.3), pick([[1, .96, .78], [1, .82, .25], [1, .7, .87], [1, 1, 1]]), 1); }
// other clothes for a job (the waiter's black and white), and back again
let worn = null; export function wear(o) { if (o === false) { if (worn) { G.looks[worn.i].o = worn.o; worn = null; } return; } if (!worn) worn = { i: G.ci, o: G.looks[G.ci].o }; G.looks[G.ci].o = o; }
function piaGone() { if (PIA.ph !== 'off') sparkle(PIA.x, PIA.y, 26); PIA.ph = 'off'; PIA.pend = -1; tin.visible = false; }
function piaTick(dt) {
  const q = player;
  if (PIA.ph === 'off') {
    if (PIA.pend < 0 || G.T < PIA.at || G.state !== 'play' || G.mission || G.scene || G.wanted > 0 || player.downT > 0 || !avatarsReady || !AV[3] || (AV[3].warmN || 0) < 4) return;   // (and only once she has been warmed up out of sight)
    if (player.mode === 'car' && player.car && Math.hypot(player.car.vx, player.car.vy) > 12) return;   // she waits until you stop
    const fa = player.mode === 'car' && player.car ? player.car.a : camS.yaw, src = player.mode === 'car' && player.car ? player.car : q;
    const p = clear({ x: src.x + Math.cos(fa + .5) * 62, y: src.y + Math.sin(fa + .5) * 62 }, 6); if (pushOut(p.x, p.y, 6)) { p.x = src.x + Math.cos(fa - .5) * 40; p.y = src.y + Math.sin(fa - .5) * 40; clear(p, 6); }
    PIA.x = p.x; PIA.y = p.y; PIA.ph = 'in'; PIA.t = 0; PIA.n = PIA.pend; sparkle(p.x, p.y, 30); sfx('chime'); return;
  }
  PIA.t += dt; const src = ppos(), d = dist(PIA.x, PIA.y, src.x, src.y);
  if (PIA.ph === 'in') {
    if (G.state !== 'play' || G.mission || G.wanted > 0 || PIA.t > 25) { const n = PIA.n; piaGone(); PIA.pend = n; PIA.at = G.T + 20; return; }   // try again later
    PIA.a = Math.atan2(src.y - PIA.y, src.x - PIA.x);
    if (d > 25) { const s = Math.min(d - 23.5, 22 * dt); PIA.x += Math.cos(PIA.a) * s; PIA.y += Math.sin(PIA.a) * s; const r = pushOut(PIA.x, PIA.y, 5); if (r) { PIA.x += r[0]; PIA.y += r[1]; } return; }
    if (player.mode === 'car') exitCar();
    // the partner joins if close by, standing on the far side so the three of you make a triangle
    const lp = G.lastPP, withPal = PIA.n > 0 && PIA.n !== 99 && !!(lp && dist(lp.x, lp.y, player.x, player.y) < 90), ux = (PIA.x - player.x) / (d || 1), uy = (PIA.y - player.y) / (d || 1);
    const pp = clear({ x: (player.x + PIA.x) / 2 - uy * 20, y: (player.y + PIA.y) / 2 + ux * 20 }, 6);
    PIA.ph = 'talk'; const lines = PIA.n === 99 ? PIA_BACK : (STORY[PIA.n - 1] && STORY[PIA.n - 1].pia) || PIA_LINES[Math.min(PIA.n, PIA_LINES.length - 1)];
    startCut(lines, pp.x, pp.y, () => { G.hp = 100; G.items.snack = (G.items.snack || 0) + 2; sfx('pass'); toast('Pia\'s cookies: health full, +2 snacks', 3.5); PIA.ph = 'out'; PIA.t = 0; PIA.a += Math.PI + rnd(-.6, .6); }, PIA, !withPal);
    return;
  }
  if (PIA.ph === 'talk' && G.state !== 'cut') { PIA.ph = 'out'; PIA.t = 0; }
  if (PIA.ph === 'out') { const s = 20 * dt; PIA.x += Math.cos(PIA.a) * s; PIA.y += Math.sin(PIA.a) * s; const r = pushOut(PIA.x, PIA.y, 5); if (r) { PIA.x += r[0]; PIA.y += r[1]; } if (PIA.t > 3.2) piaGone(); }
}
// the middle between somebody's two hands
const _pa = new THREE.Vector3(), _pb = new THREE.Vector3(); function between(i, out) { if (!palm(i, 'R', _pa) || !palm(i, 'L', _pb)) return null; return out.copy(_pa).add(_pb).multiplyScalar(.5); }
// a bite to eat
const bite = (() => { const m = new THREE.Mesh(new THREE.TorusGeometry(.42, .2, 8, 16), new THREE.MeshStandardMaterial({ color: 0xb9743a, roughness: .7 })); m.visible = false; m.castShadow = true; scene.add(m); return m; })();
// after the hero is posed: what they carry goes between the hands (or onto the flat one), the snack between finger and thumb
function handsFull(act) {
  const c = G.carry, a = AV[G.ci]; bite.visible = false; if (!a) return;
  if (act && act.carry && c && c.m) { if (handFlat(c.kind)) { if (palm(G.ci, 'R', _tp)) c.m.position.set(_tp.x + Math.cos(player.a) * .5, _tp.y + .28, _tp.z + Math.sin(player.a) * .5); } else if (between(G.ci, _tp)) c.m.position.set(_tp.x + Math.cos(player.a) * .5, _tp.y + (c.kind === 'box' ? 1.1 : .7), _tp.z + Math.sin(player.a) * .5); c.m.rotation.set(0, -player.a, 0); }
  if (act && act.pose === 'eat') { const b = a.rig.bones, t = b.RightHandThumb3, f = b.RightHandIndex3; if (t && f) { t.getWorldPosition(_pa); f.getWorldPosition(_pb); bite.position.copy(_pa).add(_pb).multiplyScalar(.5); bite.position.y += .3; bite.rotation.set(.4, -player.a, .3); bite.scale.setScalar(G.eatT > .55 ? 1 : .7); bite.visible = true; } }
}
// two people whose hands meet: holding hands, a high five. The point in the world where they do
const _hm = new THREE.Vector3(), _h5 = new THREE.Vector3();
function posePia() {
  const a = AV[3]; if (!a || PIA.ph === 'off') { tin.visible = false; return; }
  const inCut = G.state === 'cut' && G.cut && (G.cut.npc === PIA || (G.cut.cast && G.cut.cast.C)), ang = inCut ? Math.atan2(player.y - PIA.y, player.x - PIA.x) : PIA.a, a0 = posePia.a ?? ang; posePia.a = a0 + angDiff(ang, a0) * .15;
  const walking = PIA.ph === 'out' || (PIA.ph === 'in' && dist(PIA.x, PIA.y, ppos().x, ppos().y) > 25.5);
  poseAvatar(3, PIA.x, PIA.y, posePia.a, inCut ? (G.cut.who === 'C' ? 'talk' : 'idle') : walking ? 'walk' : 'idle', 22, { pose: 'tin', ph: 0, w: 1 });
  if (!between(3, _tp)) return; tin.position.set(_tp.x, _tp.y + .1, _tp.z); tin.rotation.y = -posePia.a; tin.visible = true;
}

// Mae at the Coral Club: she watches the street, turns to you when you come close, says hello, and talks in her scenes
let bossHi = 0, bossTalkT = 0, bossNear = false;
const BOSS_DORM = ['Somebody ate my yoghurt. In my own hiding place.', 'I have met fourteen students. Not one of them owns a corkscrew.', 'Do not call me boss here. They think I am a very old exchange student.', 'Two plates. TWO.'];
const BOSS_HI = ['Back already? Good. I like people who show up.', 'The club opens at ten. You are early, which is fine.', 'Crane sent flowers. I sent them back. Without the vase.', 'If anyone asks, you work for me. Nobody will ask twice.', 'Drink? No? Smart. Work first.'];
function poseBoss() {
  if (BOSSX.follow && G.state !== 'cut') { const dt = clamp(G.T - (poseBoss.t || G.T), 0, .1), car = player.mode === 'car'; if (car && !BOSSX.hide) BOSSX.hide = true; else if (!car && BOSSX.hide) { BOSSX.hide = false; const p = clear({ x: player.x + 14, y: player.y + 8 }, 5); BOSS.x = p.x; BOSS.y = p.y; }
    if (!BOSSX.hide) { const tx = player.x - Math.cos(player.a) * 15, ty = player.y - Math.sin(player.a) * 15, dx = tx - BOSS.x, dy = ty - BOSS.y, d = Math.hypot(dx, dy); BOSSX.v = lerp(BOSSX.v || 0, d > 7 ? clamp(d * 2.6, 26, 165) : 0, .2); if (BOSSX.v > 8 && d > .5) { const s = Math.min(d, BOSSX.v * dt); BOSS.x += dx / d * s; BOSS.y += dy / d * s; BOSS.a = Math.atan2(dy, dx); clear(BOSS, 5); } if (d > 260) { const p = clear({ x: tx, y: ty }, 5); BOSS.x = p.x; BOSS.y = p.y; } } }
  if (BOSSX.hide) { poseBoss.t = G.T; return; }
  const dc = dist(BOSS.x, BOSS.y, camera.position.x, camera.position.z); if (!AV[2]) { if (dc < 2600 || (G.state === 'cut' && G.cut && G.cut.boss)) wantAvatar(2); return; } if (dc > 900) return;
  const q = player.mode === 'foot' ? player : null, d = q ? dist(q.x, q.y, BOSS.x, BOSS.y) : 1e9, inCut = G.state === 'cut' && G.cut && (G.cut.boss || (G.cut.cast && G.cut.cast.B));
  const near = d < 55 && G.state === 'play'; if (near && !bossNear && G.T - bossHi > 40 && !G.mission) { bossHi = G.T; bossTalkT = 3.2; toast('Mae: ' + pick(G.st.flag.hiding ? BOSS_DORM : BOSS_HI), 4); } bossNear = near;
  bossTalkT = Math.max(0, bossTalkT - (G.T - (poseBoss.t || G.T))); poseBoss.t = G.T;
  const mv = BOSSX.follow && !inCut && BOSSX.v > 8, ang = mv ? BOSS.a : inCut || d < 110 ? Math.atan2(player.y - BOSS.y, player.x - BOSS.x) : BOSS.a, a0 = poseBoss.a ?? ang; poseBoss.a = a0 + angDiff(ang, a0) * .12;
  poseAvatar(2, BOSS.x, BOSS.y, poseBoss.a, mv ? (BOSSX.v > 60 ? 'run' : 'walk') : inCut ? (G.cut.who === 'B' ? 'talk' : 'idle') : bossTalkT > 0 ? 'talk' : 'idle', mv ? BOSSX.v : 0);
}
// Juan Faraz, a villain: stands (or walks) where the story puts him. JUAN.on is false until a mission or a test places him.
export const JUAN = { on: false, x: 0, y: 0, a: 0, mode: 'idle', done: false, hit: 0, fleeT: 0, shoutT: 0, n: 0 };
const JUAN_SHOUT = ['Abuelita!', 'Rapido, rapido!', 'Abuelita, abuelita!', 'Rapido, rapido, abuelita!'];
// the mission starts: he stands at the U Tower and shouts non-stop until he gets punched
function juanReset() { const r = pushOut(JUAN_P.x, JUAN_P.y, 9); if (r) { JUAN_P.x += r[0]; JUAN_P.y += r[1]; } Object.assign(JUAN, { on: true, x: JUAN_P.x, y: JUAN_P.y, a: Math.atan2(HBF.y - JUAN_P.y, HBF.x - JUAN_P.x), mode: 'talk', done: false, hit: 0, fleeT: 0, shoutT: 1.5, n: 0 }); }
function juanHit(px, py) {
  JUAN.done = true; JUAN.hit = .55; JUAN.mode = 'talk'; JUAN.run = Math.atan2(JUAN.y - py, JUAN.x - px); JUAN.a = JUAN.run + Math.PI;   // runs away from the player
  subtitle('Juan', 'ABUELITA!!', 2.2); sfx('punch'); G.shake = Math.max(G.shake || 0, 1.1);
}
function updateJuan(dt) {
  if (!meleeHook.fn) meleeHook.fn = juanSwing;   // set here, not at load: game.js and combat.js import each other
  if (!JUAN.on) return;
  if (JUAN.hit > 0) { JUAN.hit -= dt; if (JUAN.hit <= 0) { JUAN.mode = 'run'; JUAN.fleeT = 7; } return; }
  if (JUAN.mode === 'run') {
    JUAN.fleeT -= dt; if (JUAN.fleeT <= 0) { JUAN.on = false; JUAN.mode = 'idle'; return; }
    const sp = 125 * dt; let nx = JUAN.x + Math.cos(JUAN.run) * sp, ny = JUAN.y + Math.sin(JUAN.run) * sp; const r = pushOut(nx, ny, 5);
    if (r && Math.hypot(r[0], r[1]) > 1) { JUAN.run += .9 * (Math.sin(JUAN.fleeT * 7) > 0 ? 1 : -1); nx = JUAN.x; ny = JUAN.y; } else if (r) { nx += r[0]; ny += r[1]; }
    JUAN.x = nx; JUAN.y = ny; JUAN.a = JUAN.run; poseJuan.a = JUAN.run; return;
  }
  // before the punch: he keeps shouting while you are anywhere near
  if (G.mission && G.mission.def.juan && !JUAN.done && G.state === 'play') {
    JUAN.shoutT -= dt; const q = ppos();
    if (JUAN.shoutT <= 0 && dist(q.x, q.y, JUAN.x, JUAN.y) < 700) { subtitle('Juan', JUAN_SHOUT[JUAN.n++ % JUAN_SHOUT.length], 1.9); JUAN.shoutT = 2.4; }
  }
}
// a melee swing from combat.js: did it land on Juan?
const juanSwing = (px, py, fa, w) => {
  if (!JUAN.on || JUAN.done || !G.mission || !G.mission.def.juan || G.mission.def.st[G.mission.si].k !== 'punch') return false;
  const dx = JUAN.x - px, dy = JUAN.y - py, d = Math.hypot(dx, dy); if (d > w.reach + 8) return false; if (d > 5 && Math.abs(angDiff(Math.atan2(dy, dx), fa)) > 1.45) return false;
  juanHit(px, py); return true;
};
function poseJuan() {
  if (!JUAN.on) return; const dc = dist(JUAN.x, JUAN.y, camera.position.x, camera.position.z);
  if (!AV[4]) { if (dc < 2600) wantAvatar(4); return; } if (dc > 900) return;
  const inCut = G.state === 'cut' && G.cut && G.cut.cast && G.cut.cast.J, d = dist(player.x, player.y, JUAN.x, JUAN.y);
  const ang = inCut || (JUAN.mode !== 'run' && d < 90 && player.mode === 'foot') ? Math.atan2(player.y - JUAN.y, player.x - JUAN.x) : JUAN.a, a0 = poseJuan.a ?? ang; poseJuan.a = a0 + angDiff(ang, a0) * .12;
  poseAvatar(4, JUAN.x, JUAN.y, poseJuan.a, JUAN.mode, JUAN.mode === 'walk' ? 22 : JUAN.mode === 'run' ? 70 : 0);
}
// both turn to each other, the hands come up, meet with a clap and stay a moment. Gives the two points and which way each one looks
const _hb = new THREE.Vector3();
// where two hands hold each other: between the two, palm to palm, swinging a little while they walk (s: -1 the hero's hand, 1 the partner's)
function holdAt(c, s) { const f = (player.moving ? Math.sin(G.T * 5.2) * .8 : 0) + s * .2; return (s < 0 ? _hm : _hb).set((player.x + c.x) / 2 + Math.cos(player.a) * f, groundH(player.x, player.y) + 11.3, (player.y + c.y) / 2 + Math.sin(player.a) * f); }
function high5(c) {
  const d = dist(c.x, c.y, player.x, player.y); if (d > 34 || d < 2) return null; const t = 1.2 - COMP.hi, ux = (c.x - player.x) / d, uy = (c.y - player.y) / d, k = clamp(t / .3, 0, 1), D = d + (clamp(d, 8.4, 9.6) - d) * k * k * (3 - 2 * k), x = player.x + ux * D, y = player.y + uy * D;
  const gap = t < .5 ? 1.7 * (1 - clamp((t - .28) / .22, 0, 1)) + .02 : .02 + Math.max(0, t - .75) * 4, mx = player.x + ux * D / 2, my = player.y + uy * D / 2, h = groundH(player.x, player.y) + 23.2; if (t > .48 && !high5.s) { high5.s = 1; sfx('clap', 1); } if (t < .3) high5.s = 0;
  _h5.set(mx - ux * gap, h, my - uy * gap); _hb.set(mx + ux * gap, h, my + uy * gap); const a = Math.atan2(uy, ux); return { a: _h5, b: _hb, fa: a, fb: a + Math.PI, x, y };
}
// somebody just got into a car or out of one: play it (ride.js)
const was = { mode: 'foot', car: null, x: 0, y: 0, a: 0, pin: false, pcar: null, px: 0, py: 0, pa: 0 };
function rideWatch() {
  const now = player.mode, pin = !!(COMP.on && !COMP.hide && COMP.inCar);
  if (G.state === 'play') {
    if (was.mode === 'foot' && now === 'car' && player.car) rideIn(0, G.ci, player.car, was.x, was.y, was.a); else if (was.mode === 'car' && now === 'foot' && was.car && !(player.downT > 0)) rideOut(0, G.ci, was.car, player.x, player.y);
    if (!was.pin && pin && COMP.car) rideIn(1, 1 - G.ci, COMP.car, was.px, was.py, was.pa); else if (was.pin && !pin && COMP.on && !COMP.hide && was.pcar) rideOut(1, 1 - G.ci, was.pcar, COMP.x, COMP.y);
  } else if (G.state !== 'cut') rideClear();
  was.mode = now; was.car = player.car; was.pin = pin; was.pcar = COMP.car; if (now === 'foot') { was.x = player.x; was.y = player.y; was.a = player.a; } if (!pin) { was.px = COMP.x; was.py = COMP.y; was.pa = COMP.a; }
}
export function syncHeroes() {
  syncHeroes.dt = clamp(G.T - (syncHeroes.lt ?? G.T), 0, .1); syncHeroes.lt = G.T;
  HEROES.forEach(g => g.visible = false); if (G.state === 'title') { hideAvatars(); const cp = camera.position; warmAvatars(cp.x, groundH(cp.x, cp.z), cp.z); return; }
  const real = avatarsReady, mine = HEROES[G.ci], other = HEROES[1 - G.ci]; if (real) rideWatch();
  if (!clubSpot) clubSpot = { x: CLUB.x, y: CLUB.y };
  if (real) { hideAvatars(); poseBoss(); posePia(); poseJuan(); const cp = camera.position; warmAvatars(cp.x, groundH(cp.x, cp.z), cp.z, 2); } else tin.visible = false;   // Pia and Mae arrive later: warm them up out of sight first
  if (player.mode === 'foot' && !(G.state === 'dead' && deadKind === 'wrecked')) {
    idleT = player.moving || G.state !== 'play' ? 0 : idleT + Math.min(.1, G.T - (syncHeroes.t || G.T)); syncHeroes.t = G.T;
    let mode = player.downT > 0 ? 'down' : G.state === 'cut' ? (G.cut && G.cut.who === 'M' ? 'talk' : 'idle') : player.moving ? (player.run ? 'run' : 'walk') : 'idle';
    if (mode === 'idle' && G.state === 'play' && idleT > 3 && G.night > .5 && dist(player.x, player.y, clubSpot.x, clubSpot.y) < 260) mode = 'dance';
    const ba = mode === 'down' ? null : bodyAct(); if (ba && ba.mode && (mode === 'idle' || mode === 'talk')) mode = ba.mode;
    G.dancing = mode === 'dance'; if (G.dancing && G.T - (syncHeroes.dT || -9) > 2.5) { syncHeroes.dT = G.T; witness(player.x, player.y, 'dance'); }
    let act = mode === 'down' ? null : heroAct(), fa = player.a, dx = player.x, dy = player.y; const dt = syncHeroes.dt, cc = compPos(); if (G.eatT > 0) G.eatT -= dt;
    if (G.pose && mode !== 'down' && G.state === 'play') { act = G.pose.act || null; mode = G.pose.mode || mode; if (G.pose.a !== undefined) fa = G.pose.a; }
    else if (ba) act = ba.act; else if (mode !== 'down' && !(act && act.on)) {
      if (G.carry && G.T - G.carry.t < .12) act = { pose: handFlat(G.carry.kind) ? 'tray' : 'box', ph: 0, w: 1, carry: 1, quick: .3 };
      else if (G.photo && G.state === 'play') act = { pose: 'film', ph: 0, w: 1, phone: true, quick: .3 };
      else if (G.eatT > 0) act = { pose: 'eat', ph: 1 - G.eatT / 1.5, w: 1 };
      else if (CALL && CALL.live && G.state === 'play') act = { pose: 'phone', ph: 0, w: 1, phone: true, quick: .35 };
      else if (cc && handHold()) act = { pose: 'holdR', ph: 0, w: 1, at: holdAt(cc, -1) };
      else if (cc && COMP.hi > 0 && !player.moving) { const h5 = high5(cc); if (h5) { act = { pose: 'high5', ph: 0, w: 1, at: h5.a, quick: .16 }; fa = h5.fa; } } }
    if (G.state === 'cut' && G.cut && G.cut.sit) act = PICNIC;   // a scene on a blanket
    if (act && act.carry === undefined && G.carry && G.T - G.carry.t > .3) G.carry = null;
    const r = real ? rideTick(0, dt, true) : null;
    if (r && r.dir < 0 && r.from) { dx = r.from[0] + (player.x - r.from[0]) * r.e; dy = r.from[1] + (player.y - r.from[1]) * r.e; if (r.e < .95) { act = { pose: 'sit', ph: 0, w: Math.min(1, (1 - r.e) * 1.5), seat: 4.1, quick: .12, scale: .72 + .28 * r.e }; mode = 'idle'; fa = r.c.a; } r.from = null; }
    if (real) { poseAvatar(G.ci, dx, dy, fa, mode, Math.hypot(player.vx || 0, player.vy || 0), act); handsFull(act); if (!r) measureEye(dt || .016);
      if (G.camNear && G.state === 'play') { const a = AV[G.ci]; if (a) { a.root.visible = a.phone.visible = a.mask.visible = bite.visible = false; for (const id in a.arms) if (a.arms[id]) a.arms[id].visible = false; } } }
    else { mine.visible = true; poseHero(mine, player.x, player.y, player.a, mode === 'dance' ? 'idle' : mode, player.ph); }
  }
  else if (real && G.state !== 'dead') { bite.visible = false; if (riding(0) && riding(0).dir > 0) rideTick(0, syncHeroes.dt, true); }
  if (real && !(COMP.on && !COMP.hide && !COMP.inCar) && riding(1) && riding(1).dir > 0) rideTick(1, syncHeroes.dt, G.state !== 'cut');
  const cp = G.state !== 'cut' ? compPos() : null;
  if (cp) { let fa = cp.a, dx = cp.x, dy = cp.y, md = cp.mode; const pa = COMP.aim || COMP.swing > 0 ? null : palAct(), h5 = COMP.hi > 0 && player.mode === 'foot' && !player.moving && !pa ? high5(cp) : null; let act = G.pose2 ? G.pose2.act || null : COMP.aim ? { pose: 'aimP', ph: 0, w: 1, wpn: 'pistol', gun: 1 } : COMP.swing > 0 ? { pose: ['jab', 'cross', 'hook'][(COMP.swN || 0) % 3], ph: 1 - COMP.swing / .35, w: 1, wpn: 'fist', quick: .06 } : pa ? pa : handHold() ? { pose: 'holdL', ph: 0, w: 1, at: holdAt(cp, 1) } : h5 ? { pose: 'high5', ph: 0, w: 1, at: h5.b, quick: .16 } : null;
    if (G.pose2) { md = G.pose2.mode || md; if (G.pose2.a !== undefined) fa = G.pose2.a; }
    if (h5) { fa = h5.fb; dx = h5.x; dy = h5.y; md = 'idle'; } const r = real ? rideTick(1, syncHeroes.dt, true) : null; if (r && r.dir < 0 && r.from) { dx = r.from[0] + (cp.x - r.from[0]) * r.e; dy = r.from[1] + (cp.y - r.from[1]) * r.e; if (r.e < .95) { act = { pose: 'sit', ph: 0, w: Math.min(1, (1 - r.e) * 1.5), seat: 4.1, quick: .12 }; md = 'idle'; fa = r.c.a; } r.from = null; }
    G.lastPP = { x: cp.x, y: cp.y }; if (real) poseAvatar(1 - G.ci, dx, dy, fa, md, cp.spd, act); else { other.visible = true; poseHero(other, cp.x, cp.y, cp.a, cp.mode === 'dance' ? 'idle' : cp.mode, G.T * 3); } return; }
  let pp = null; if (G.state === 'cut' && G.cut) pp = G.cut.nopal ? null : { x: G.cut.px, y: G.cut.py }; else if (COMP.on && !COMP.hide) pp = null; else if (!G.mission && G.story < STORY.length && !COMP.on && !(COMP.arrive > 0)) { const s = STORY[G.story].s; pp = { x: s.x + 14, y: s.y - 12 }; } else if (G.mission) { const st = G.mission.def.st[G.mission.si]; if (st && st.meet && !COMP.on) pp = { x: st.x, y: st.y }; }
  if (pp) G.lastPP = pp;
  if (pp && dist(pp.x, pp.y, camera.position.x, camera.position.z) < 1400) { const q = ppos(), near = dist(q.x, q.y, pp.x, pp.y) < 120, ang = Math.atan2(q.y - pp.y, q.x - pp.x);
    const mode = G.state === 'cut' ? (G.cut.who === 'P' ? 'talk' : 'idle') : near ? 'talk' : 'idle';
    if (real) poseAvatar(1 - G.ci, pp.x, pp.y, ang, mode, 0, G.state === 'cut' && G.cut.sit ? PICNIC : undefined); else { other.visible = true; poseHero(other, pp.x, pp.y, ang, mode, G.T * .7); } }
}

/* ---------- minimap and full map ---------- */
const mini = $('#mini'), mc = mini.getContext('2d');
// the map pictures come in tiles from mapimg.js, drawn only where you look
export function resizeMini() { const md = Math.min(window.devicePixelRatio || 1, 2); mini.width = mini.height = Math.round(124 * md); }
export function drawMini() {
  const S = mini.width, Rr = INN.z && INN.z.indoor ? 170 : 1100, k = S / (2 * Rr), q = ppos(), rot = -camS.yaw - Math.PI / 2, co = Math.cos(rot), si = Math.sin(rot), dp = S / 124;
  mc.setTransform(1, 0, 0, 1, 0, 0); mc.clearRect(0, 0, S, S); mc.save(); mc.beginPath(); mc.arc(S / 2, S / 2, S / 2, 0, TAU); mc.clip(); mc.fillStyle = INN.z && INN.z.indoor ? '#12161b' : '#a4a28f'; mc.fillRect(0, 0, S, S);
  mc.translate(S / 2, S / 2); mc.rotate(rot); if (INN.z && INN.z.indoor) { mc.scale(k, k); mc.translate(-q.x, -q.y); roomPlan(mc); } else drawMapAround(mc, q.x, q.y, k, Rr * 1.45); mc.setTransform(1, 0, 0, 1, 0, 0);
  const P_ = (x, y) => { const dx = (x - q.x) * k, dy = (y - q.y) * k; return [S / 2 + dx * co - dy * si, S / 2 + dx * si + dy * co]; };
  const dot = (x, y, col, r, edge, lab) => { let [a, b] = P_(x, y); const dx = a - S / 2, dy = b - S / 2, d = Math.hypot(dx, dy), lim = S / 2 - r - 2; if (d > lim) { if (!edge) return; a = S / 2 + dx / d * lim; b = S / 2 + dy / d * lim; } mc.fillStyle = col; mc.beginPath(); mc.arc(a, b, r, 0, TAU); mc.fill(); mc.lineWidth = 1.5 * dp; mc.strokeStyle = '#10171c'; mc.stroke(); if (lab) { mc.fillStyle = '#10171c'; mc.font = `900 ${r * 1.3}px Outfit,sans-serif`; mc.textAlign = 'center'; mc.textBaseline = 'middle'; mc.fillText(lab, a, b + .5); } };
  if (!(INN.z && INN.z.indoor)) { mapDraw(mc, P_, k, true, dp); gpsDraw(mc, P_, 3.5 * dp); for (const z of SPRAYS) dot(z.x + z.w / 2, z.y + z.h / 2, '#ff7eb6', 4 * dp, false); dot(SAFE.x, SAFE.y, '#ffffff', 4.5 * dp, false); }
  for (const c of G.cars) if (c.driver === 'cop' && !c.dead) dot(c.x, c.y, (G.T * 4 | 0) % 2 ? '#ff3b3b' : '#3b8bff', 3.5 * dp, false);
  for (const t of targets()) dot(t.x, t.y, t.col, (t.ghost ? 4 : 6) * dp, !t.ghost, t.ghost ? '' : t.lab);
  mc.translate(S / 2, S / 2); mc.rotate((player.mode === 'car' && player.car ? player.car.a : player.a) - camS.yaw); mc.fillStyle = '#fff'; mc.beginPath(); mc.moveTo(0, -8 * dp); mc.lineTo(-5.5 * dp, 6 * dp); mc.lineTo(0, 3 * dp); mc.lineTo(5.5 * dp, 6 * dp); mc.closePath(); mc.fill(); mc.strokeStyle = '#10171c'; mc.lineWidth = 1.5 * dp; mc.stroke(); mc.restore();
}
let bigRAF = 0;
function drawBigMap() {
  const c = $('#mapc'), md = Math.min(window.devicePixelRatio || 1, 2), x0 = PLAY.x0 - 200, y0 = PLAY.y0 - 200, x1 = PLAY.x1 + 200, y1 = PLAY.y1 + 200, ww = x1 - x0, hh = y1 - y0, sc = Math.min((innerWidth - 28) / ww, (innerHeight - 200) / hh);
  c.style.width = Math.round(ww * sc) + 'px'; c.style.height = Math.round(hh * sc) + 'px'; c.width = Math.round(ww * sc * md); c.height = Math.round(hh * sc * md); const g = c.getContext('2d'), k = sc * md;
  g.fillStyle = '#a4a28f'; g.fillRect(0, 0, c.width, c.height); const left = drawMapAll(g, x0, y0, k); const P_ = (x, y) => [(x - x0) * k, (y - y0) * k];
  if (left && !bigRAF) bigRAF = requestAnimationFrame(() => { bigRAF = 0; if (G.state === 'map') drawBigMap(); });   // parts not drawn yet: they fill in over the next frames
  const dot = (x, y, col, r, lab) => { const [a, b] = P_(x, y); g.fillStyle = col; g.beginPath(); g.arc(a, b, r * md, 0, TAU); g.fill(); g.lineWidth = 2 * md; g.strokeStyle = '#10171c'; g.stroke(); if (lab) { g.fillStyle = '#10171c'; g.font = `900 ${r * 1.25 * md}px Outfit,sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(lab, a, b + md); } };
  mapDraw(g, P_, k, false, md); gpsDraw(g, P_, 4 * md); for (const z of SPRAYS) dot(z.x + z.w / 2, z.y + z.h / 2, '#ff7eb6', 6); for (const r of ramps) dot(r.x, r.y, '#ff9f1c', 5); dot(SAFE.x, SAFE.y, '#ffffff', 7, 'H'); for (const t of targets()) dot(t.x, t.y, t.col, t.ghost ? 6 : 9, t.lab);
  const q = ppos(), [a, b] = P_(q.x, q.y); g.save(); g.translate(a, b); g.rotate((player.mode === 'car' && player.car ? player.car.a : player.a) + Math.PI / 2); g.fillStyle = '#fff'; g.beginPath(); g.moveTo(0, -11 * md); g.lineTo(-8 * md, 8 * md); g.lineTo(0, 4 * md); g.lineTo(8 * md, 8 * md); g.closePath(); g.fill(); g.strokeStyle = '#10171c'; g.lineWidth = 2 * md; g.stroke(); g.restore();
}
function openMap() { if (G.state !== 'play') return; G.state = 'map'; stopInputs(); drawBigMap(); $('#bigmap').classList.remove('hide'); $('#gpsq').value = ''; $('#gpsr').innerHTML = ''; $('#gpsx').classList.toggle('hide', !GPS.dest); }
function closeMap() { $('#gpsq').blur(); $('#bigmap').classList.add('hide'); G.state = 'play'; }
$('#bigmap').addEventListener('click', closeMap);
// the GPS search box on the big map: typing lists matches, picking one sets the route
gpsPlaces([{ x: CLUB.x, y: CLUB.y, name: 'Coral Club', sub: 'Mae\'s club' }, { x: SAFE.x, y: SAFE.y, name: 'Safehouse', sub: 'Your flat' }, { x: SHOP.x, y: SHOP.y, name: SHOP.name, sub: 'Shop' }, { x: HBF.x, y: HBF.y, name: 'Hauptbahnhof', sub: 'Station' }, { x: BANK.x, y: BANK.y, name: 'Bank', sub: 'Bank' }, { x: LOOKOUT.x, y: LOOKOUT.y, name: 'U Tower', sub: 'Landmark' }, { x: XMAS.x, y: XMAS.y, name: 'Christmas tree', sub: 'Hansaplatz' }, { x: XMAS.x, y: XMAS.y, name: 'Weihnachtsbaum', sub: 'Hansaplatz' }, ...CAMPUS]);
let gpsHits = [];
$('#gpsbox').addEventListener('click', e => e.stopPropagation());
$('#gpsq').addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter' && gpsHits[0]) pickGps(gpsHits[0]); if (e.key === 'Escape') closeMap(); });
$('#gpsq').addEventListener('keyup', e => e.stopPropagation());
$('#gpsq').addEventListener('input', () => { gpsHits = gpsSearch($('#gpsq').value); const r = $('#gpsr'); r.innerHTML = ''; const q = ppos();
  if (!gpsHits.length && $('#gpsq').value.trim().length > 1) { r.innerHTML = '<div class="none">Nothing found on the map</div>'; return; }
  gpsHits.forEach(h => { const b = document.createElement('button'); b.type = 'button'; const km = dist(q.x, q.y, h.x, h.y) / K / 1000; b.innerHTML = '<b></b><span></span>'; b.firstChild.textContent = h.name; b.lastChild.textContent = `${h.sub} · ${km < 1 ? Math.round(km * 1000) + ' m' : km.toFixed(1) + ' km'}`; b.addEventListener('click', () => pickGps(h)); r.appendChild(b); }); });
$('#gpsx').addEventListener('click', () => { gpsClear(); $('#gpsx').classList.add('hide'); drawBigMap(); });
function pickGps(h) { gpsSet(h); sfx('chime'); gpsTick(99, ppos()); closeMap(); setTimeout(() => toast(`GPS: ${h.name}`, 3), 50); } mini.addEventListener('click', openMap);

/* ---------- pause and settings ---------- */
const QL = ['auto', 'low', 'medium', 'high'], QN = { auto: 'Auto', low: 'Low', medium: 'Medium', high: 'High' };
let seasonT = 0;
const seasonLabel = () => 'Season: ' + (G.season === 'auto' ? `Auto (${G.winter ? 'winter' : 'summer'})` : G.season === 'winter' ? 'Winter' : 'Summer');
function pauseGame() { if (G.state !== 'play') return; G.state = 'pause'; stopInputs(); refreshPause(); $('#pause').classList.remove('hide'); }
function refreshPause() { $('#pSteer').textContent = 'Steering: ' + FEEL[G.drive.feel]; $('#pSteer').classList.toggle('hide', !isTouch); $('#pSwitch').textContent = 'Switch to ' + pal().name; $('#pRadio').textContent = 'Radio: ' + STATIONS[G.station]; $('#pSound').textContent = 'Sound: ' + (G.muted ? 'off' : audioState() === 'running' ? 'on' : 'tap here, then anywhere, to switch on'); $('#pQuality').textContent = 'Graphics: ' + QN[G.quality] + (G.quality === 'auto' ? ` (${GQ.level})` : ''); $('#pSeason').textContent = seasonLabel();
  $('#pChatter').textContent = 'Claude writes NPC lines: ' + (G.chatterOn ? (chatterOff ? 'not allowed' : sample ? 'on' : 'unavailable here') : 'off'); $('#pSubs').textContent = 'Subtitles: ' + (G.subsOn ? 'on' : 'off'); $('#pReset').textContent = 'Start over';
  { const b = $('#pEnd'), M = G.mission; b.classList.toggle('hide', !M); b.dataset.arm = ''; b.textContent = M && M.def.side ? 'End this side job' : 'End this mission'; }
  $('#pStats').textContent = `Story ${storyDone()} of ${storyLen()}  ·  Golden caps ${G.shellsGot.size} of ${SHELLS.length}`;
  $('#pChatter').classList.toggle('hide', !(window.claude && window.claude.use));   // only works inside Claude, never on GitHub Pages
}
function resume() { $('#pause').classList.add('hide'); G.state = 'play'; }
function cycleRadio() { G.station = (G.station + 1) % 3; toast(STATIONS[G.station]); refreshPause(); save(); djT = 20; }
export let onQuality = null; export function setOnQuality(f) { onQuality = f; }
$('#bPause').addEventListener('click', e => { e.currentTarget.blur(); pauseGame(); }); $('#bRadio').addEventListener('click', e => { e.currentTarget.blur(); if (G.state === 'play') cycleRadio(); });
$('#pResume').addEventListener('click', resume); $('#pStory').addEventListener('click', () => openStory()); $('#stClose').addEventListener('click', e => { e.currentTarget.blur(); closeStory(); }); $('#pRadio').addEventListener('click', cycleRadio);
$('#pQuality').addEventListener('click', () => { G.quality = QL[(QL.indexOf(G.quality) + 1) % 4]; if (onQuality) onQuality(G.quality); save(); refreshPause(); });
$('#pSteer').addEventListener('click', () => { G.drive.feel = (G.drive.feel + 1) % 3; save(); refreshPause(); });
$('#pSeason').addEventListener('click', () => { G.season = SEASONS[(SEASONS.indexOf(G.season) + 1) % SEASONS.length]; G.winter = winterNow(); save(); refreshPause(); });
$('#pChatter').addEventListener('click', () => { G.chatterOn = !G.chatterOn; if (G.chatterOn) { chatterOff = false; refreshChatter(true); } save(); refreshPause(); });
$('#pSubs').addEventListener('click', () => { G.subsOn = !G.subsOn; refreshPause(); });
$('#pSound').addEventListener('click', () => { setMuted(!G.muted); refreshPause(); });
$('#pSwitch').addEventListener('click', () => { if (swapHeroes()) { resume(); return; } G.ci = 1 - G.ci; G.mask = false; save(); resume(); toast(`Now playing as ${me().full}`); });
$('#pReset').addEventListener('click', e => { const b = e.currentTarget; if (b.dataset.arm !== '1') { b.dataset.arm = '1'; b.textContent = 'Tap again to erase progress'; setTimeout(() => { b.dataset.arm = ''; b.textContent = 'Start over'; }, 3000); return; } b.dataset.arm = ''; startOver(); });
$('#pEnd').addEventListener('click', e => { const b = e.currentTarget; b.blur(); if (b.dataset.arm !== '1') { b.dataset.arm = '1'; b.textContent = 'Tap again to end it for now'; setTimeout(() => { if (b.dataset.arm === '1') refreshPause(); }, 4000); return; } resume(); dropMission(); });
$('#dlgYes').addEventListener('click', e => { e.currentTarget.blur(); closeDialog(true); }); $('#dlgNo').addEventListener('click', e => { e.currentTarget.blur(); closeDialog(false); });
document.addEventListener('visibilitychange', () => { if (document.hidden && G.state === 'play') pauseGame(); });

/* ---------- world checks ---------- */
let sprayCD = 0;
function shellsCheck() { const q = ppos(); SHELLS.forEach((s, i) => { if (!G.shellsGot.has(i) && dist(q.x, q.y, s[0], s[1]) < 26) { G.shellsGot.add(i); G.cash += 100; sfx('cash'); toast(`Golden cap ${G.shellsGot.size} of ${SHELLS.length}  ·  +$100`); for (let k = 0; k < 14; k++) part(s[0], s[1], groundH(s[0], s[1]) + 8, rnd(-60, 60), rnd(-60, 60), rnd(40, 120), rnd(.3, .7), [1, .85, .3], 1); save(); } }); }
function sprayCheck(dt) {
  sprayCD -= dt; if (player.mode !== 'car' || sprayCD > 0) return; const c = player.car;
  for (const z of SPRAYS) if (c.x > z.x && c.x < z.x + z.w && c.y > z.y && c.y < z.y + z.h) { sprayCD = 5;
    if (G.wanted === 0 && c.hp >= c.maxhp * .95 && G.prof.car !== c) { toast('Fresh Coat: drive in when you need repairs or want the heat gone. $100'); return; }
    if (G.prof.car === c) G.prof.car = null;
    if (G.cash < 100) { toast('Fresh Coat costs $100. Come back with cash.'); return; }
    G.cash -= 100; clearWanted(); c.hp = c.maxhp; c.fire = 0; repaint(c, pick(['#d62f3a', '#1f6fd6', '#f2c230', '#1e9e5a', '#7c3fd1', '#ff6fa8', '#0e2a4a', '#f4f4f2'].filter(x => x !== c.col))); big('FRESH COAT', '-$100  ·  new paint, no heat', '#ff7eb6', 2); sfx('spray');
    for (let k = 0; k < 30; k++) part(c.x + rnd(-20, 20), c.y + rnd(-20, 20), c.gh + rnd(2, 18), rnd(-30, 30), rnd(-30, 30), rnd(0, 20), rnd(.5, 1), [1, .5, .7], 0); save(); return; }
}
function weather(dt) {
  seasonT -= dt; if (seasonT <= 0) { seasonT = 5; G.winter = winterNow(); }
  G.weatherT -= dt; if (G.weatherT <= 0) { G.weatherT = rnd(100, 200); G.rainTarget = Math.random() < (G.winter ? .3 : .22) ? rnd(G.winter ? .35 : .6, 1) : 0; }   // winter brings snow showers
  G.rain = clamp(G.rain + Math.sign(G.rainTarget - G.rain) * dt * .04, 0, 1); if (Math.abs(G.rain - G.rainTarget) < .01) G.rain = G.rainTarget;
  G.lightning = Math.max(0, G.lightning - dt * 6); if (!G.winter && G.rain > .7 && Math.random() < dt * .05) { G.lightning = 1; G.thunder = 1; }
  setFlash(G.lightning * .25);
}
let djT = 40;
function radioDJ(dt) { if (player.mode !== 'car' || G.station > 1) return; djT -= dt; if (djT <= 0) { djT = rnd(70, 110); subtitle(STATIONS[G.station], getLine('dj'), 4.5); } }

/* ---------- HUD ---------- */
let streetT = 0;
export function hud(dt) {
  streetT -= dt; if (streetT <= 0) { streetT = .5; const q = ppos(), r = nearestRoad(q.x, q.y, 32 * K, e => !!e.name); const el = $('#street'), t = r ? r.e.name : ''; if (el && el.textContent !== t) el.textContent = t; }
  combatHud(dt); bigT -= dt; if (bigT <= 0) E.big.classList.remove('show'); toastT -= dt; if (toastT <= 0) E.toast.classList.remove('show'); subT -= dt; if (subT <= 0 && G.state !== 'cut') E.subs.classList.remove('show');
  setT('cash', '$' + Math.max(0, Math.round(G.cash)).toLocaleString()); crimeHud();
  const h = Math.floor(G.hour), m = Math.floor((G.hour - h) * 60); setT('clock', String(h).padStart(2, '0') + ':' + String(m).padStart(2, '0') + (G.rain > .3 ? (G.winter ? '  ·  snow' : '  ·  rain') : ''));
  const inCar = player.mode === 'car' && player.car; E.carhud.classList.toggle('hide', !inCar);
  G.radioName = STATIONS[G.station]; if (inCar) { const c = player.car; setT('cname', c.name); setT('spd', String(Math.round(Math.abs(c.vf || 0) * .38))); const pr = c.hp / c.maxhp; E.hp.style.width = Math.round(pr * 100) + '%'; E.hp.style.background = pr < .35 ? '#ff6b5b' : pr < .65 ? '#ffd23f' : '#7ee08a'; }
  const sb = G.mission ? stepButton() : null, np = !sb && nearPartner(), nd = nextDef(); E.talk.classList.toggle('hide', !(np || sb) || G.state !== 'play'); if (sb) E.talk.textContent = sb.l + (isTouch ? '' : ' (T)'); else if (np) E.talk.textContent = `Talk to ${nd.lead && nd.lead !== 'B' ? spk(nd.lead) : nd.place && nd.lead === 'B' ? 'Mae' : pal().name}`;
  const station = stationNow(), sat = !inCar && seated(), ctx = inCar ? null : sat ? 'STAND UP' : (outLabel() || (station ? transitModeName(station.type) : actionLabel())) || (benchNear() ? 'SIT' : null), lab = inCar ? 'GET OUT' : ctx && (sat || station || !nearestEnterable()) ? ctx : 'GET IN'; if (E.enter.textContent !== lab) E.enter.textContent = lab; E.enter.classList.toggle('hot', !inCar && (!!nearestEnterable() || !!ctx));
  let txt = '', tm = '', bar = null; const M = G.mission; if (M) { const st = M.def.st[M.si]; const bh = BL[st.k] && BL[st.k].hud ? BL[st.k].hud(st, M) : null; if (bh) { txt = bh.txt; tm = bh.tm || ''; bar = bh.bar; } else txt = (st.l || '') + (st.with && player.car !== VEH[st.with] ? `. Get in ${VEH[st.with] ? (/'s /.test(VEH[st.with].name) ? '' : 'the ') + VEH[st.with].name : 'the car'}` : st.car && player.mode !== 'car' ? '. Get a car first' : st.foot && player.mode === 'car' ? '. Go on foot' : st.calm && G.wanted > 0 ? '. Lose the police first' : ''); if (st.hud) bar = st.hud(M); if (M.timer != null) { const s = Math.max(0, Math.ceil(M.timer)); tm = Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); } }
  else if (nd && nd.place) txt = nd.go || 'Somebody is waiting at the yellow marker'; else if (G.story < STORY.length) txt = COMP.on ? `Talk to ${pal().name} (T) to start the next job` : `${pal().name} is waiting at the yellow marker`; else txt = `Chapter ${Object.keys(CHAPTERS).length + 1} is on its way. Green $ markers have side jobs`;
  if (G.state === 'dead' || G.state === 'cut') txt = ''; E.obj.classList.toggle('hide', !txt); setT('objt', txt); setT('timer', tm); { const mb = $('#mbar'); mb.classList.toggle('hide', !bar || !txt); if (bar) { $('#mbarL').textContent = bar.l; $('#mbarI').style.width = Math.round(clamp(bar.f, 0, 1) * 100) + '%'; $('#mbarI').style.background = bar.c || '#ffd23f'; } }
  const tg = mainTarget(); if (tg && G.state === 'play') { const q = ppos(), d = dist(q.x, q.y, tg.x, tg.y), rel = angDiff(Math.atan2(tg.y - q.y, tg.x - q.x), camS.yaw); E.gpsA.style.transform = `rotate(${rel}rad)`; setT('gpsD', Math.round(d * .12) + ' m'); E.gpsA.style.visibility = 'visible'; } else { setT('gpsD', ''); E.gpsA.style.visibility = 'hidden'; }
}

/* ---------- start and main update ---------- */
// everything back to the first day. Graphics, sound, season and radio stay as they are set
function startOver() {
  jobNr++;
  if (G.mission) failMission('', true); wear(false); endBlocks(false); maeHome(); juanOff(); if (PIA.ph === 'story') piaGone();
  retry = pending = pendingStart = declined = castFor = CALL = null; G.call = G.scene = false; clearWanted(); clearEvidence(); G.hot.length = 0; gpsClear(); loveReset();
  G.mem = null; Object.assign(G, freshKit(), { story: 0, mask: false, load: false, photos: {}, selfies: 0, stam: 100 }); G.shellsGot.clear(); player.surr = false; if (player.car) player.car.driver = null;
  loadStory(null); G.sid = STORY[0].id; ownCar(); $('#pause').classList.add('hide'); save(); arrive(); toast('Fresh start in Port Solana', 3);
}
// where you are, in a few words (here.js writes it down): the spot, the time of day, what you drive, who is with you, and how far the job is
export function here() {
  const q = ppos(), z = INN.z && (typeof INN.z.exit === 'function' ? INN.z.exit() : INN.z.exit), p = z || q, c = player.mode === 'car' ? player.car : null, M = G.mission && !G.mission.def.side ? { def: G.mission.def, ck: G.mission.ck } : retry;
  return { ci: G.ci, x: Math.round(p.x), y: Math.round(p.y), a: +(c ? c.a : player.a).toFixed(2), h: +G.hour.toFixed(2), pal: COMP.on ? 1 : 0, car: c && CT[c.type] && c.type !== 'police' && !Object.values(VEH).includes(c) ? [c.type, c.col, c.name] : null, m: M ? M.def.id : null, ck: M ? M.ck : null };
}
// and back there, after the phone has closed the game in between
function comeBack(r) {
  emptyStreet(); G.hour = r.h; respawn(r.x, r.y, r.a); clear(player, 6); streamCity(player.x, player.y, true); G.state = 'play'; PIA.ph = 'off'; PIA.pend = r.auto || r.m || window.__noPia ? -1 : 99; PIA.at = G.T + 2.2; if (r.pal) joinPal(player.x + 12, player.y + 8);
  // in the middle of a job: after a crash it simply goes on. If you had left by yourself, you are asked first
  const d = STORY[G.story]; if (r.m && r.ck && d && d.id === r.m) { if (r.auto) { startAgain({ def: d, ck: r.ck }); return; } retry = { def: d, ck: r.ck, why: '', t: G.T + .9, back: 1 }; }
  if (r.car && CT[r.car[0]]) { const c = makeCar(r.car[0], r.x, r.y, r.a, r.car[1]); c.name = r.car[2]; G.cars.push(c); enterCar(c, true); }
}
export function startGame(ci, back) {
  initBody();
  G.ci = ci; G.scene = false; const s = load(); if (s) { G.cash = s.cash || 0; G.story = (s.story || 0) + (s.sv ? 0 : s.story ? 1 : 0); if (G.story > STORY.length) G.story = STORY.length; (s.shells || []).forEach(i => G.shellsGot.add(i)); G.station = s.station != null ? s.station : 0; if (s.quality) G.quality = s.quality; if (SEASONS.includes(s.season)) G.season = s.season; if (s.chatter === false) G.chatterOn = false; if (s.inv && s.inv.pistol && s.inv.smg) G.inv = s.inv; if (s.armor) G.armor = s.armor; if (s.wpn != null) G.wpn = s.wpn; if (s.looks) G.looks = s.looks; if (s.love) G.love = Object.assign(G.love, s.love); if (s.own) G.own = s.own; if (s.items) G.items = s.items; if (s.view) Object.assign(G.view, s.view); if (s.drive) Object.assign(G.drive, s.drive); loadStory(s.st); if (s.sid) { const i = STORY.findIndex(d => d.id === s.sid); if (i >= 0) G.story = i; } } else { G.cash = freshKit().cash; loadStory(null); }
  G.mem = s && s.mem || null; if (G.mem && !(back && back.m === G.mem.id)) undo(STORY[G.story] ? STORY[G.story].id : null);   // (closed in the middle of a job that does not go on now)
  G.sid = STORY[G.story] ? STORY[G.story].id : null; ownCar();
  G.hp = 100;
  G.ci = ci; save(); $('#start').classList.add('hide'); $('#hud').classList.remove('hide'); if (isTouch) $('#tc').classList.remove('hide');
  if (back) comeBack(back); else arrive(); if (!back || !back.auto) setTimeout(() => toast(s ? 'Welcome back to Port Solana' : 'Welcome to Port Solana', 3), 700); refreshChatter(true);
}
// off the train at the main station, two in the afternoon, with an empty street around you
function emptyStreet() { for (const c of G.cars.slice()) if (c.driver === 'npc') removeCar(c); G.cars = G.cars.filter(x => !x.gone); for (const p of G.peds) p.gone = true; G.peds = []; G.dogs = []; maeHome(); }   // gone frees their benches and spots
function arrive() {
  emptyStreet(); G.hour = 14; respawn(SPAWN.x, SPAWN.y, SPAWN.a); G.state = 'play'; try { cv.focus({ preventScroll: true }); } catch (_) { }
  PIA.ph = 'off'; PIA.pend = window.__noPia ? -1 : G.story === 0 ? 0 : 99; PIA.at = G.T + 2.2;   // every start: Pia brings cookies at the station first (99: a welcome back)
}
// your own car waits at your flat
export function ownCar() { const o = G.st.flag.ride, s = SAFE.spot; if (!s) return; s.type = o ? o.type : 'any'; s.col = o ? o.col : undefined; s.dec = undefined; if (s.car && !s.car.gone && s.car !== player.car && o) { removeCar(s.car); s.car = null; } }
// people who are not in the crowd list (your partner, Pia, Juan, Mae away from her door): cars brake for them and never drive through them
const folk = () => { const L = []; if (compPos()) L.push(COMP); if (PIA.ph !== 'off') L.push(PIA); if (JUAN.on) L.push(JUAN); if (!BOSSX.hide) L.push(BOSS); return L; };
export function updateGame(dt, raw) {
  G.folk = folk();
  G.T += dt; G.hour = (G.hour + dt * 24 / 2880 * (G.night > .5 ? 1.6 : G.hour > 17.6 && G.hour < 20 ? .7 : 1)) % 24; weather(dt);   // a full day takes about 48 minutes, nights pass a little faster
  const I = readI(); if (player.surr) { I.up = I.dn = I.lf = I.rt = I.run = false; I.jx = I.jy = 0; } if (G.state === 'play') { if (G.ctl) { hornOn = false; player.moving = false; G.ctl(dt, stick(I), raw); } else updatePlayer(dt, I); outTick(dt); } if (G.state === 'cut') updateCut(raw); fansTick(); piaTick(raw); xmasTick(raw, toast); if (G.state === 'play' && gpsTick(raw, ppos()) === 'arrived') { sfx('chime'); toast('You have arrived', 3); } if (G.state === 'play' || G.state === 'dead') updateCombat(dt);
  if (G.state === 'play') { policeTick(dt); loveTick(dt); bustLogic(dt); updateMission(dt); callTick(raw); retryTick(); castTick(dt); { const w = mainTarget(); wayTick(dt, ppos(), w && (G.mission || w.col === '#ffd23f') && !(G.mission && G.mission.def.st[G.mission.si].cp) ? w : null); } updateJuan(dt); startsCheck(); shellsCheck(); sprayCheck(dt); radioDJ(dt); refreshChatter(); if (G.T > 6) { const q = ppos(); mapIdle(raw, q.x, q.y); } }
  if (G.state === 'dead') { deadT -= raw; if (deadT <= 0) afterDeath(); }
  warnT -= raw;
}
export { CHARS, STORY };

export const debug = {
  enterNearest() { const c = G.cars.find(c => c.spot && c.type === 'sports' && !c.gone) || G.cars.find(c => !c.gone && c.driver === null); if (c) { player.x = c.x + 6; player.y = c.y + 24; enterCar(c); } },
  tp(x, y, a, v) { const o = ppos(); o.x = x; o.y = y; if (a != null) { o.a = a; camS.yaw = a; } if (v != null && o.vx != null) { o.vx = Math.cos(o.a) * v; o.vy = Math.sin(o.a) * v; } },
  spawn(type, x, y, a, col) { const c = makeCar(type, x, y, a, col); G.cars.push(c); return c; },
  story(i) { G.story = i; startMission(STORY[i]); }, id(k) { const i = STORY.findIndex(d => d.id === k); G.story = i; G.sid = k; return i; }, STORY, get retry() { return retry; }, intro() { talkToPartner(); }, next: () => nextStep(), at(k, si) { const i = STORY.findIndex(d => d.id === k); G.story = i; G.sid = k; startMission(STORY[i], { si }); }, quit: () => { failMission('', true); retry = null; }, skip: () => skipCut(), pick: i => { if (G.cut) G.cut.armed = 0; pickChoice(i); }, page: r => openStory(r), closePage: () => closeStory(), fail: w => failMission(w), again: ok => closeDialog(ok), CAST, VEH, enter: enterCar, exit: () => exitCar(), JUAN, PIA, BOSS,   // test hook: start a story mission without the intro
  juanInfo() { return { ...JUAN, tx: JUAN_P.x, ty: JUAN_P.y, step: G.mission ? G.mission.si : -1, story: G.story, len: STORY.length, mission: G.mission ? G.mission.def.t : null }; },
  juan(dx, dy, mode) { const o = ppos(); JUAN.on = true; JUAN.x = o.x + (dx ?? 40); JUAN.y = o.y + (dy ?? 0); JUAN.a = Math.PI; JUAN.mode = mode || 'idle'; wantAvatar(4); },
  hour(h) { G.hour = h; }, season(s) { G.season = s; G.winter = winterNow(); G.snow = G.winter ? .82 : 0; }, rain(r) { G.rain = G.rainTarget = r; G.wet = r > .3 ? 1 : 0; }, wanted(n) { raiseWanted(n, 'test'); }, talk() { talkToPartner(); }
};
