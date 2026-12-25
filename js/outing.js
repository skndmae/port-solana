// Port Solana: a day in the Westfalenpark whenever you like, alone or with your partner. The lift up the Florianturm, the telescopes
// on its platform, and the chairlift down to the roses. (Chapter 4 uses the same places through blocks3.js.)
import { G, player, camS, clamp, dist, INN, pick } from './core.js';
import { camera } from './gfx.js';
import { TDOOR, DECK, LIFT } from './park.js';
import { goIn, goOut } from './rooms.js';
import { BL } from './blocks.js';
import { toast, letGo, subtitle, pal, me } from './game.js';
import { C as PAL, daily } from './love.js';
import { sfx } from './audio.js';

const free = () => G.state === 'play' && player.mode === 'foot' && !G.mission && !G.scene && !(player.downT > 0) && !player.surr, at = (p, r) => dist(player.x, player.y, p.x, p.y) < r;
const down = () => DECK.p(0, -54), with2 = () => PAL.on && !PAL.hide;
let ride = null, scope = null, sayT = 0, sayL = null;
// what you could do right where you stand
function here() {
  if (scope) return 'back'; if (ride || !free()) return null;
  if (!INN.z) return at(TDOOR, 32) ? 'up' : at(LIFT.board, 44) ? 'ride' : null;
  return INN.z !== DECK ? null : at(down(), 22) ? 'down' : (DECK.scopes || []).some(s => at(s, 13)) ? 'look' : null;
}
const NAMES = { up: 'LIFT UP', down: 'LIFT DOWN', look: 'LOOK', back: 'BACK', ride: 'CHAIRLIFT' };
export const outLabel = () => NAMES[here()] || null;
export function outAction() {
  const k = here(); if (!k) return false;
  if ((k === 'up' || k === 'ride') && G.wanted) { toast('Not with the police behind you', 2); return true; }
  if (k === 'up') { sfx('door'); goIn('deck', { ...DECK.doors.main, go: 1 }); INN.z.out = TDOOR; toast('Florianturm, 142 metres up', 2.6); if (with2()) talk(UP()); }
  else if (k === 'down') { sfx('door'); goOut(TDOOR); }
  else if (k === 'look') look(DECK.scopes.find(s => at(s, 13)));
  else if (k === 'back') endLook();
  else { ride = { st: { l: '', lines: with2() ? pick(G.winter ? [...RIDES, COLD, COLD] : RIDES) : [] }, M: { t: 0 } }; BL.ride.enter(ride.st, ride.M); toast('The next chair is coming', 2.4); }
  return true;
}
/* ---------- what the two of you say ---------- */
const talk = L => { sayL = L.slice(); sayT = 1.6; };
const UP = () => pick([[['P', 'I can see the club. HI, MAE!'], ['M', 'She can not hear you.'], ['P', 'She heard me.']], [['P', 'If I drop a coin from up here...'], ['M', 'No.'], ['P', 'A small one.']], [['P', 'It looks so tidy from up here.'], ['M', 'That is because nobody can see the parking.']],
  [['P', 'Which one is our flat?'], ['M', 'The one with the light on.'], ['P', '...We left the light on?']], [['P', 'I took the lift. I want that written down somewhere.']], G.night > .5 ? [['P', 'All those lights. And behind every one, somebody is looking for a phone charger.']] : [['P', 'Somebody down there is looking up right now and thinks: two tiny idiots.']]]);
const RIDES = [[[.1, 'P', 'Front row seats.'], [.34, 'M', 'To what?'], [.48, 'P', 'To everything.']], [[.1, 'P', 'If we fall, I fall on you.'], [.32, 'M', 'Thank you.'], [.44, 'P', 'That was a compliment. You look soft.']],
  [[.1, 'P', 'Do you think Juan has ever been up here?'], [.36, 'M', 'You would have heard it.'], [.52, 'P', 'The whole CITY would have heard it.']], [[.12, 'P', 'No steering wheel. No sirens. Nobody shoots.'], [.4, 'M', 'You are bored.'], [.52, 'P', 'I am RELAXING. It feels the same.']]];
const COLD = [[.1, 'P', 'I think my trousers are frozen to the seat.'], [.36, 'M', 'Then sit still.'], [.5, 'P', 'I AM sitting still. That is how it happened.']];

/* ---------- a telescope: the city, very close. Drag, move the mouse or use the stick; it stops where the housing does ---------- */
function look(s) {
  scope = { a: s.a, y0: camS.yaw, pf: G.view.pf, p0: camS.pitch, e0: camS.pe, y: 0, p: .06, f: 16 }; sfx('zip'); player.x = s.x; player.y = s.y; player.a = camS.yaw = s.a; G.pose = { act: { pose: 'film', ph: 0, w: 1, quick: .3 }, a: s.a };
  G.ctl = (dt, i) => { player.moving = false; const v = scope.f / 16; scope.y = clamp(scope.y + i.r * Math.abs(i.r) * .42 * v * dt, -.75, .75); scope.p = clamp(scope.p - i.f * Math.abs(i.f) * .26 * v * dt, -.06, .5); };
  G.cam = () => { const S = scope; if (!S) return false; S.y = clamp(S.y + (camS.yaw - S.a) * .16, -.75, .75); S.p = clamp(S.p + (camS.pitch - S.p0 + camS.pe - S.e0) * .16, -.06, .5); camS.yaw = S.a; camS.pitch = S.p0; camS.pe = S.e0; G.view.pf = S.pf; const a = S.a + S.y, h = INN.z.floor(player.x, player.y) + 20.4, x = player.x + Math.cos(S.a) * 21, y = player.y + Math.sin(S.a) * 21; camera.position.set(x, h, y); camera.lookAt(x + Math.cos(a) * 100, h - Math.tan(S.p) * 100, y + Math.sin(a) * 100); if (Math.abs(camera.fov - S.f) > .05) { camera.fov = S.f; camera.updateProjectionMatrix(); } G.camNear = true; };
  document.querySelector('#lens').classList.remove('hide');
}
function endLook() { if (!scope) return; const a = scope.a; scope = null; document.querySelector('#lens').classList.add('hide'); letGo(); camS.yaw = player.a = a; camS.lookT = 0; sfx('zip'); }
function endRide() { if (!ride) return; ride = null; BL.ride.leave(); }

/* ---------- every frame ---------- */
export function outTick(dt) {
  if (scope && (G.mission || INN.z !== DECK || player.mode !== 'foot' || player.downT > 0)) endLook();
  if (ride) { if (G.mission || player.mode !== 'foot' || player.downT > 0) { endRide(); return; } const { st, M } = ride; M.t += dt; if (BL.ride.tick(st, M, dt)) { endRide(); if (with2()) daily('lift', 3, 'Rode the chairlift together'); } }
  if (sayL && (sayT -= dt) <= 0) { const l = sayL.shift(); if (!l || !INN.z || G.mission) { sayL = null; return; } const d = Math.max(2.4, l[1].length * .065); subtitle(l[0] === 'P' ? pal().name : me().name, l[1], d); sayT = d + .25; }
}
// something else begins (a job, a knock-out): off the chair, away from the telescope
export function outStop() { endLook(); endRide(); sayL = null; }
