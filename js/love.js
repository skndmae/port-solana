// Port Solana: the love profile, after Jason and Lucia in GTA 6.
// Whoever you are not playing (Nova or Dex) can hang out with you: walks beside you, rides along, shoots from the
// passenger seat in a chase and backs you up in a fight. A heart meter grows with time and things you do together and
// drops when you ignore their texts or leave them behind. Romance is optional: it changes the small moments
// (holding hands, a kiss, warmer texts), never how hard the game is.
import { muzzleOf } from './avatars.js';
import { G, player, ppos, dist, rnd, pick, clamp, angDiff, save, groundH, pushOut, photoSpots, CLUB, LOOKOUT } from './core.js';
import { buildingAt, INN } from './city.js';
import { camera } from './gfx.js';
import { seenByCam } from './vehicles.js';
import { hurtPed, witness } from './people.js';
import { subtitle, toast, me, pal, CHARS } from './game.js';
import { sfx } from './audio.js';
import { tracer, hitCar } from './combat.js';
import { sight } from './crime.js';
import { palTick, palStop, resetBody } from './body.js';
import { isKey } from './view.js';

const $ = s => document.querySelector(s);
const freshLove = () => ({ bond: 25, rom: null, ask: 45, log: [], once: {}, day: 0 });
G.love = G.love || freshLove();
// the companion: position and what they are doing right now
export const C = { on: false, hide: false, x: 0, y: 0, a: 0, spd: 0, mode: 'idle', inCar: false, car: null, arrive: 0, shootT: .5, punchT: 0, swing: 0, aim: null, togT: 0, leftT: 0, sunT: 0, danceT: 0, hi: 0, flip: false, lineT: 8, noiseT: 0, pend: false };
let ready = false, lastH = 0, hpulse = 0;

/* ---------- the heart meter ---------- */
export const tier = () => { const b = G.love.bond; return b < 20 ? 'Awkward' : b < 40 ? 'Partners in crime' : b < 60 ? 'Close' : b < 80 ? 'Ride or die' : 'Inseparable'; };
export const status = () => G.love.rom === 'yes' ? 'Together' : G.love.rom === 'friends' ? 'Best friends' : 'Not talked about it yet';
export function bond(n, why, quiet) {
  const L = G.love, b0 = L.bond; L.bond = clamp(L.bond + n, 0, 100); if (L.bond === b0) return;
  L.log.unshift({ n, why, h: Math.floor(G.hour) }); if (L.log.length > 8) L.log.length = 8; hpulse = 2.5;
  if (!quiet) toast(`${n > 0 ? '♥ +' + n : '♥ ' + n}  ${why}`, 2.4); save();
}
// things worth a little heart, each with its own cooldown so they cannot be farmed
const EV = { snack: [2, 'Street food together', 150], shop: [2, 'Went shopping together', 240], holdup: [2, 'Pulled a job together', 200], escape: [3, 'Got away together', 120], jump: [1, 'What a jump!', 60], mission: [5, 'Nailed the job together', 0] };
const cd = {};
export function loveEvent(k, lvl) {
  if (k === 'escape' && (lvl || 0) < 3) return; if (k !== 'mission' && !together()) return;
  const e = EV[k]; if (!e) return; if (cd[k] > G.T) return; cd[k] = G.T + e[2]; bond(e[0], e[1]);
  if (k === 'mission' && !lvl) afterJob();   // (not when a scene follows: the scene has the word)
}
export const together = () => C.on && !C.hide && (C.inCar || dist(C.x, C.y, ppos().x, ppos().y) < 90);
export const compPos = () => C.on && !C.hide && !C.inCar ? C : null;

/* ---------- joining, leaving, calling over ---------- */
export function join(x, y) {
  const q = ppos(); C.on = true; C.hide = false; C.inCar = false; C.car = null; C.arrive = 0;
  C.x = x ?? q.x + 12; C.y = y ?? q.y + 8; const r = pushOut(C.x, C.y, 6); if (r) { C.x += r[0]; C.y += r[1]; } C.a = player.a; C.aim = null;
}
export function leave(msg) { palStop(); C.on = false; C.inCar = false; C.car = null; C.aim = null; if (msg) toast(msg, 3); }
export function callOver() {
  if (C.on) { toast(`${pal().name} is already with you.`); return; } if (C.arrive > 0) { toast(`${pal().name} is on the way.`); return; }
  if (G.mission && !G.mission.def.side) { toast('Not during a story job.'); return; }
  C.arrive = rnd(5, 8); sfx('text'); subtitle(pal().name, pick(['On my way!', 'Give me five minutes.', 'Already walking. Do not move.', 'Coming! Save me some fries.']));
}
function arrive() {
  // appear behind the camera, out of view, then walk up
  const q = ppos(), cp = camera.position, dx = q.x - cp.x, dy = q.y - cp.z, d = Math.hypot(dx, dy) || 1;
  let x = cp.x - dx / d * 40, y = cp.z - dy / d * 40; for (let k = 0; k < 6 && buildingAt(x, y); k++) { const an = Math.random() * 6.3; x = q.x + Math.cos(an) * 120; y = q.y + Math.sin(an) * 120; }
  join(x, y); subtitle(pal().name, pick(G.love.rom === 'yes' ? ['There you are. Missed you.', 'Hey you.', 'Took you long enough.'] : ['There you are.', 'Miss me?', 'Okay. Where are we going?']));
}
export function sendHome() { if (!C.on) return; leave(); subtitle(pal().name, pick(['Okay, call me later.', 'Fine, I have things to do anyway.', 'Text me. Actually text me.'])); }

/* ---------- the main update ---------- */
export function loveTick(dt) {
  if (!ready) init();
  if (G.hour < lastH - 12) G.love.day = (G.love.day || 0) + 1; lastH = G.hour; hpulse -= dt; C.hi -= dt; C.swing -= dt; C.lineT -= dt;
  textsTick(dt);
  if (C.pend && G.T > C.pend && !G.mission && G.state === 'play') { C.pend = 0; const p = G.lastPP; join(p ? p.x : undefined, p ? p.y : undefined); }
  if (C.arrive > 0) { C.arrive -= dt; if (C.arrive <= 0) arrive(); }
  if (!C.on) return;
  C.hide = !!(G.mission && !G.mission.def.side && (!G.mission.def.along || G.alone)); if (C.hide) return;
  if (player.mode === 'car' && player.car) carTick(dt); else footTick(dt);
  togetherTick(dt);
}
// romance: hold hands while walking calmly together
export const stroll = () => G.love.rom === 'yes' && C.on && !C.hide && !C.inCar && player.mode === 'foot' && !G.gunOut && G.wanted === 0 && !C.aim && dist(C.x, C.y, player.x, player.y) < 30;
export const handHold = () => stroll() && !C.flip && !player.run && dist(C.x, C.y, player.x, player.y) < 9;

function footTick(dt) {
  if (G.pose2) { C.inCar = false; C.car = null; C.spd = 0; C.mode = 'idle'; C.aim = null; return; }   // a step holds them (riding the chairlift, running up the stairs)
  if (C.inCar) { const c = C.car; C.inCar = false; C.car = null; if (c && !c.gone) { const fx = Math.cos(c.a), fy = Math.sin(c.a); C.x = c.x - fy * (c.w / 2 + 10); C.y = c.y + fx * (c.w / 2 + 10); const r = pushOut(C.x, C.y, 7); if (r) { C.x += r[0]; C.y += r[1]; } C.a = c.a; } else { C.x = player.x + 10; C.y = player.y; } }
  if (combat(dt)) { if (C.body || C.emo) palStop(); return; }
  if (palTick(dt)) return;   // sitting beside you, lying next to you, or posing for a selfie
  const fx = Math.cos(player.a), fy = Math.sin(player.a), rx = -fy, ry = fx, hand = G.love.rom === 'yes' && !player.run && G.wanted === 0, side = hand ? 6.4 : 10, back = hand ? 0 : 7;
  let tx = player.x + rx * side - fx * back, ty = player.y + ry * side - fy * back; C.flip = false;
  if (buildingAt(tx, ty) || pushOut(tx, ty, 4)) { tx = player.x - rx * side - fx * back; ty = player.y - ry * side - fy * back; C.flip = true; }
  const dp = dist(C.x, C.y, player.x, player.y); C.stuck = dp > 60 && C.spd < 14 ? (C.stuck || 0) + dt : 0;
  // far behind, or stuck at the corner of a house: comes round the corner while nobody looks
  if (dp > 700 || (dp > 240 && !seenByCam(C.x, C.y)) || (C.stuck > 1 && (!seenByCam(C.x, C.y) || !sight(camera.position.x, camera.position.z, C.x, C.y)))) { C.stuck = 0; C.x = player.x - fx * 30 + rx * 8; C.y = player.y - fy * 30 + ry * 8; }
  const dx = tx - C.x, dy = ty - C.y, d = Math.hypot(dx, dy), ps = Math.hypot(player.vx || 0, player.vy || 0);
  const sp = d > 30 ? Math.min(150, Math.max(ps, d * 2.2)) : d > 1.5 ? Math.max(ps, d * 3) : 0, x0 = C.x, y0 = C.y;
  if (sp > 0) { const st = Math.min(sp * dt, d); C.x += dx / d * st; C.y += dy / d * st; }
  const r = pushOut(C.x, C.y, 5); if (r) { C.x += r[0]; C.y += r[1]; }
  const mv = Math.hypot(C.x - x0, C.y - y0) / Math.max(dt, 1e-3); C.spd += (mv - C.spd) * Math.min(1, dt * 8);
  const want = C.spd > 6 ? (d > 4 ? Math.atan2(dy, dx) : player.a) : (player.moving ? player.a : C.a); C.a += angDiff(want, C.a) * Math.min(1, dt * 8);
  C.mode = (G.dancing && dist(player.x, player.y, CLUB.x, CLUB.y) < 300) || C.emo === 'dance' ? 'dance' : C.spd > 48 ? 'run' : C.spd > 4 ? 'walk' : 'idle';
}

function carTick(dt) {
  const c = player.car;
  if (C.inCar && C.car === c) { C.x = c.x; C.y = c.y; C.a = c.a; driveBy(dt); return; }
  if (C.inCar) { C.inCar = false; C.x = C.car ? C.car.x : c.x; C.y = C.car ? C.car.y : c.y; C.car = null; }
  // run to the passenger door (right-hand side) and hop in
  const fx = Math.cos(c.a), fy = Math.sin(c.a), px = c.x - fy * (c.w / 2 + 8), py = c.y + fx * (c.w / 2 + 8), d = dist(C.x, C.y, px, py), sp = Math.hypot(c.vx, c.vy);
  if (d < 12 || (d < 170 && !seenByCam(C.x, C.y))) { C.inCar = true; C.car = c; sfx('door', .6); C.leftT = 0; return; }
  if (G.mission && G.mission.def.along && (sp > 50 || d > 60)) { C.inCar = true; C.car = c; C.leftT = 0; return; }   // on a job together nobody gets left behind
  if (sp > 90 && d > 60) { C.leftT += dt; if (C.leftT > 2.2 || d > 380) { C.leftT = 0; leave(); bond(-3, `Drove off without ${pal().name}`); queueText(pick(['Wow. You just left me there.', 'Thanks for the ride. Oh wait.', 'I was RIGHT there.']), false); return; } } else C.leftT = 0;
  const st = Math.min(150 * dt, d); C.x += (px - C.x) / (d || 1) * st; C.y += (py - C.y) / (d || 1) * st; C.a = Math.atan2(py - C.y, px - C.x); C.spd = 150; C.mode = 'run';
  const r = pushOut(C.x, C.y, 5); if (r) { C.x += r[0]; C.y += r[1]; }
}

/* ---------- backing you up ---------- */
function findTarget(x, y, R, cars) {
  let best = null, bd = R;
  for (const p of G.peds) { if (p.gone || p.mode === 'ko' || p.mode === 'down') continue; const hostile = (p.cop && p.mode === 'cop' && G.wanted >= 2) || (p.mode === 'shoot' && !p.cop); if (!hostile) continue; const d = dist(p.x, p.y, x, y); if (d < bd && sight(x, y, p.x, p.y)) { bd = d; best = p; } }
  if (cars && G.wanted >= 2) for (const c of G.cars) { if (c.driver !== 'cop' || c.dead || c.gone || c === player.car) continue; const d = dist(c.x, c.y, x, y); if (d < bd * .9 && sight(x, y, c.x, c.y)) { bd = d; best = c; } }
  return best;
}
function shootAt(t, fromX, fromY, h0, hit) {
  const th = t.l ? groundH(t.x, t.y) + 8 : groundH(t.x, t.y) + 14; sfx('pistol', .55);
  if (Math.random() < hit) { tracer(fromX, fromY, h0, t.x, t.y, th); if (t.l) hitCar(t, 13, t.x, t.y, th); else hurtPed(t, rnd(22, 34), 'bullet', fromX, fromY); }
  else tracer(fromX, fromY, h0, t.x + rnd(-14, 14), t.y + rnd(-14, 14), th + rnd(-4, 4));
  C.noiseT -= .6; if (C.noiseT <= 0) { C.noiseT = 1; witness(fromX, fromY, 'gunshot'); }
}
function driveBy(dt) {
  C.aim = null; if (G.wanted < 2) return; C.shootT -= dt; if (C.shootT > 0) return; C.shootT = rnd(.45, .75);
  const c = player.car, t = findTarget(c.x, c.y, 280, true); if (!t) return;
  const fx = Math.cos(c.a), fy = Math.sin(c.a); shootAt(t, c.x - fy * (c.w / 2 + 2), c.y + fx * (c.w / 2 + 2), groundH(c.x, c.y) + 13, .33);
  if (C.lineT <= 0) { C.lineT = rnd(6, 10); subtitle(pal().name, pick(['Keep driving!', 'I got them, go!', 'Left! LEFT!', 'Faster, they are right on us!', 'Eyes on the road, I have this!'])); }
}
function combat(dt) {
  const t = G.wanted >= 2 || G.peds.some(p => p.mode === 'shoot' && !p.cop) ? findTarget(C.x, C.y, 240, false) : null;
  if (t) { C.aim = t; C.mode = 'idle'; C.spd = 0; C.a = Math.atan2(t.y - C.y, t.x - C.x); C.shootT -= dt; if (C.shootT <= 0) { C.shootT = rnd(.7, 1.15); const z = muzzleOf(1 - G.ci) || { x: C.x + Math.cos(C.a) * 6, y: C.y + Math.sin(C.a) * 6, h: groundH(C.x, C.y) + 17 }; shootAt(t, z.x, z.y, z.h, t.inCov && !t.aiming ? .12 : .32); }
    if (C.lineT <= 0) { C.lineT = rnd(7, 11); subtitle(pal().name, pick(['Cover me!', 'Behind the car!', 'I am with you!', 'Watch your left!'])); } return true; }
  C.aim = null;
  // someone throwing punches at you: step in
  let f = null; for (const p of G.peds) if ((p.mode === 'fight' || (p.mode === 'confront' && p.annoy > 2)) && !p.gone && dist(p.x, p.y, C.x, C.y) < 110) { f = p; break; }
  if (!f) return false;
  const dx = f.x - C.x, dy = f.y - C.y, d = Math.hypot(dx, dy); C.a = Math.atan2(dy, dx);
  if (d > 9) { const st = Math.min(130 * dt, d - 8); C.x += dx / d * st; C.y += dy / d * st; C.spd = 130; C.mode = 'run'; }
  else { C.spd = 0; C.mode = 'idle'; C.punchT -= dt; if (C.punchT <= 0) { C.punchT = rnd(.75, 1.05); C.swing = .35; C.swN = (C.swN || 0) + 1; setTimeout(() => { if (!f.gone && f.mode !== 'ko' && dist(f.x, f.y, C.x, C.y) < 13) { hurtPed(f, rnd(11, 17), 'melee', C.x, C.y); sfx('punch'); } }, 140); } }
  if (C.lineT <= 0) { C.lineT = rnd(6, 9); subtitle(pal().name, pick(['Back off!', 'Hey! Hands off!', 'You picked the wrong two!'])); }
  return true;
}

/* ---------- moments together ---------- */
const nightKey = () => `${G.love.day || 0}:${G.hour > 12 ? 0 : -1}`;
function once(k) { const key = k + nightKey(); if (G.love.once[k] === key) return false; G.love.once[k] = key; return true; }
export function daily(k, n, why) { if (once(k)) { bond(n, why); maybeAsk(true); } }
function togetherTick(dt) {
  if (!together()) { C.togT = 0; return; }
  C.togT += dt; if (C.togT > 75) { C.togT = 0; bond(1, 'Time together', true); }
  const h = G.hour, foot = player.mode === 'foot', still = foot && !player.moving;
  const atPhoto = foot && photoSpots.some(s => dist(s.x, s.y, player.x, player.y) < 70), up = !!INN.z && INN.z.name === 'deck', atU = foot && (up || dist(LOOKOUT.x, LOOKOUT.y, player.x, player.y) < 140);
  const sunset = h > 17 && h < 20.6 && (atPhoto || atU), cityLights = (h > 21 || h < 4) && atU;
  if (still && (sunset || cityLights)) { C.sunT += dt; if (C.sunT > 4) { C.sunT = 0; if (once(sunset ? 'sun' : 'lights')) { bond(4, sunset ? up ? 'Sunset on the Florianturm' : 'Watched the sunset together' : up ? 'City lights from the Florianturm' : 'City lights from the U'); maybeAsk(true); } } } else C.sunT = 0;
  if (G.dancing && dist(CLUB.x, CLUB.y, player.x, player.y) < 300) { C.danceT += dt; if (C.danceT > 6) { C.danceT = 0; if (once('dance')) { bond(4, 'Danced at the Coral Club'); maybeAsk(true); } } } else C.danceT = 0;
  if (still && (h > 20 || h < 5)) maybeAsk(false);
}
// a moment a job gives the two of you (the sunset on the tower)
export function moment(n, why) { bond(n, why); maybeAsk(true); }
// the big question, once you are close enough
function maybeAsk(moment) {
  const L = G.love; if (L.rom !== null || L.bond < L.ask || G.wanted > 0 || G.state !== 'play' || player.mode !== 'foot' || !together()) return;
  if (!moment && Math.random() > .002) return;
  openRom();
}
function openRom() {
  G.state = 'love'; const p = CHARS[1 - G.ci]; $('#romImg').src = p.sym; $('#romName').textContent = p.full;
  $('#romText').textContent = pick([`${p.name} goes quiet for a second, then looks at you a little longer than usual.`, `${p.name} bumps your shoulder. "So. What are we?"`, `The city hums below you. ${p.name} doesn't look away.`]);
  $('#rom').classList.remove('hide'); sfx('text');
}
function closeRom(choice) {
  $('#rom').classList.add('hide'); if (G.state === 'love') G.state = 'play'; const L = G.love, n = pal().name;
  if (choice === 'yes') { L.rom = 'yes'; C.hi = 0; bond(5, `You and ${n}`); setTimeout(() => subtitle(n, pick(['Took you long enough.', 'Okay. Wow. Okay.', 'Finally.'])), 300); toast('♥ Romance. Holding hands, warmer texts. Nothing else changes.', 4.5); }
  else if (choice === 'friends') { L.rom = 'friends'; C.hi = 1.2; bond(3, `Best friends with ${n}`); setTimeout(() => subtitle(n, pick(['Partners in crime. Always.', 'Best friends. Ride or die.', 'Deal. Now buy me fries.'])), 300); }
  else { L.ask = Math.min(100, L.bond + 20); setTimeout(() => subtitle(n, pick(['...Right. Another time.', 'Forget I said anything.'])), 300); }
  save();
}
// (not when a phone call or the next scene has begun: they have the word)
function afterJob() { const n = pal().name, L = G.love.rom === 'yes' ? ['Come here, you. ♥', 'We are good at this. Us.', 'Kiss for luck. For next time.'] : G.love.rom === 'friends' ? ['Up top!', 'High five, partner!'] : null; if (!L) return; if (G.love.rom === 'friends') C.hi = 1.2; setTimeout(() => { if (G.state === 'play' && !G.call && !G.mission) subtitle(n, pick(L)); }, 3200); }

/* ---------- texts when you are apart ---------- */
const TX = {
  day: [['Coffee at the cart by the station?', 1], ['Saw a dog in a raincoat. Thought of you.', 0], ['Did you eat today? Real food, not fries.', 0], ['Bored. Come entertain me?', 1], ['Found a currywurst place that does not suck.', 0], ['Want to go see the U at sunset?', 1]],
  night: [["Can't sleep. You up?", 0], ['The city looks good tonight. Come see it with me?', 1], ['Coral Club is loud tonight. You coming?', 1]],
  news: [["Was that you on the news? Tell me that wasn't you.", 0], ['Police scanner is going crazy. Where are you?', 0]],
  rom: [['Miss you. A bit. Okay, a lot.', 0], ['Thinking about you. That is all.', 0], ['Come get me?', 1]],
  friends: [['Partner. Need you on something. Or just fries.', 1], ['You still owe me a rematch.', 0]],
};
const T = { t: 120, cur: null, q: [] };
function queueText(msg, invite) { T.q.push([msg, invite ? 1 : 0]); T.t = Math.min(T.t, 12); }
function textsTick(dt) {
  if (T.cur) { if (G.state === 'play') T.cur.left -= dt; if (T.cur.left <= 0) reply(0); return; }
  if (C.on || C.arrive > 0 || (G.mission && !G.mission.def.side) || G.state !== 'play') { if (!T.q.length) T.t = Math.max(T.t, 40); return; }
  T.t -= dt; if (T.t > 0) return; T.t = rnd(160, 280);
  let m = T.q.shift(); if (!m) { const L = G.love, h = G.hour, pool = [...(h > 21 || h < 5 ? TX.night : TX.day)]; if (G.chaseT > G.T - 120) pool.push(...TX.news, ...TX.news); if (L.rom === 'yes') pool.push(...TX.rom); if (L.rom === 'friends') pool.push(...TX.friends); m = pick(pool); }
  const rom = G.love.rom === 'yes', p = CHARS[1 - G.ci];
  T.cur = { msg: m[0], invite: !!m[1], left: 30, warm: m[1] ? (rom ? 'On my way ♥' : 'On my way') : (rom ? 'Miss you too ♥' : pick(['Ha. Same.', 'Love that.', 'Tell me everything later.'])), cool: m[1] ? 'Busy. Later.' : 'k' };
  $('#txtImg').src = p.sym; $('#txtFrom').textContent = p.name; $('#txtMsg').textContent = T.cur.msg; $('#txtW').textContent = T.cur.warm; $('#txtC').textContent = T.cur.cool; $('#txt').classList.remove('hide'); sfx('text');
}
function reply(k) {
  const t = T.cur; if (!t) return; T.cur = null; $('#txt').classList.add('hide'); const n = pal().name;
  if (k === 1) { bond(1, `Texted ${n} back`, true); if (t.invite) { C.arrive = rnd(6, 9); toast(`${n}: See you in a bit.`, 2.5); } else toast(`You: ${t.warm}`, 2); }
  else if (k === 2) { bond(-1, `Brushed off ${n}`); }
  else bond(-3, `Ignored a text from ${n}`);
}

/* ---------- switching who you play, while together ---------- */
export function swapHeroes() {
  if (!C.on || C.hide) return false;
  resetBody();
  if (player.mode === 'car' && !C.inCar) { C.inCar = true; C.car = player.car; C.leftT = 0; }   // still on the way to the door: they are in, and take the wheel
  if (!C.inCar) { const px = player.x, py = player.y, pa = player.a; player.x = C.x; player.y = C.y; player.a = C.a; C.x = px; C.y = py; C.a = pa; }
  G.ci = 1 - G.ci; G.mask = false; save(); toast(`Now playing as ${me().full}`, 2); return true;
}
// strangers again: for a fresh start
export function loveReset() { leave(); C.hide = false; C.arrive = C.pend = 0; C.sunT = C.danceT = C.togT = 0; T.cur = null; T.q = []; T.t = 120; $('#txt').classList.add('hide'); for (const k in cd) delete cd[k]; G.love = freshLove(); }
export function loveDeath() { if (C.on) { bond(-2, 'That went badly'); leave(); queueText(pick(['Are you okay?? Call me.', 'I saw what happened. Where are you?']), true); } C.arrive = 0; }

/* ---------- panel, HUD chip, keys ---------- */
export function openLove() {
  if (G.state !== 'play' && G.state !== 'pause') return; $('#pause').classList.add('hide'); G.state = 'lovep'; const L = G.love, p = CHARS[1 - G.ci];
  $('#lvImg').src = p.sym; $('#lvName').textContent = p.full; $('#lvTier').textContent = `${tier()}  ·  ${status()}`; $('#lvBar').style.width = L.bond + '%'; $('#lvNum').textContent = `♥ ${L.bond}`;
  $('#lvLog').innerHTML = L.log.length ? L.log.map(e => `<div><b class="${e.n > 0 ? 'up' : 'dn'}">${e.n > 0 ? '+' : ''}${e.n}</b> ${e.why.replace(/[<>&]/g, '')}</div>`).join('') : '<div>Spend time together: street food, sunsets at the U, the Coral Club, jobs. Answer their texts.</div>';
  $('#lvCall').textContent = C.on ? `Send ${p.name} home` : C.arrive > 0 ? `${p.name} is on the way` : `Call ${p.name} over`;
  $('#lvUs').classList.toggle('hide', L.rom === null); $('#lvUs').textContent = 'Talk about us again';
  $('#lovep').classList.remove('hide'); sfx('text');
}
function closeLove() { $('#lovep').classList.add('hide'); if (G.state === 'lovep') G.state = 'play'; }
export function heartChip() { return `<span class="hrt${hpulse > 0 ? ' new' : ''}${C.on ? ' on' : ''}">♥ ${G.love.bond}</span>`; }
function init() {
  if (ready) return; ready = true; G.love.day = (G.love.day || 0) + 1;
  addEventListener('keydown', e => { if (e.repeat) return;
    if (G.state === 'lovep') { if (['Escape', 'KeyL', 'Enter'].includes(e.code)) closeLove(); return; }
    if (G.state === 'love') { if (e.code === 'Escape') closeRom('no'); return; }
    if (G.state !== 'play') return;
    if (e.code === 'KeyL') openLove(); else if (T.cur && isKey(e, 'Y')) reply(1); else if (T.cur && isKey(e, 'N')) reply(2); else if (e.code === 'KeyX') { if (!swapHeroes()) toast(`Hang out with ${pal().name} to switch on the fly (L for the love profile).`); } });
  const on = (id, fn) => { const b = $(id); if (b) b.addEventListener('click', e => { e.currentTarget.blur(); fn(); }); };
  on('#lvClose', closeLove); on('#lvCall', () => { if (C.on) sendHome(); else callOver(); closeLove(); }); on('#lvUs', () => { G.love.rom = null; G.love.ask = G.love.bond; closeLove(); toast('Next quiet moment together, you can decide again.', 3); });
  on('#romYes', () => closeRom('yes')); on('#romFr', () => closeRom('friends')); on('#romNo', () => closeRom('no'));
  on('#txtW', () => reply(1)); on('#txtC', () => reply(2)); on('#bLove', openLove); on('#pLove', openLove);
}
export const loveDebug = { C, T, openRom, closeRom, sendText: () => { T.t = 0; }, reply, bond };
