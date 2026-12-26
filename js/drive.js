// Port Solana: driving with a thumb on the glass (phones and tablets).
// A thumb is not a key. It trembles, it never lands exactly in the middle, and when it pushes the gas it swings to the side a little.
// Turned straight into steering, all of that makes a car wiggle. So here
//  - the middle is wherever the thumb comes down, a small drift does nothing, and the first half of the way only nudges the car
//  - the faster you go, the less the wheels turn, and they need a moment to get there, like a real steering wheel
//  - on a street the car holds its lane while the thumb rests: a hand on the wheel, not an autopilot. Any real steering takes over at once
import { G, clamp, angDiff } from './core.js';
import { RN, nearestRoad, linePt, laneOff, lanesOn } from './city.js';

// what you can set in the pause menu. feel: 0 calm, 1 normal, 2 quick. help: hold the lane or not
G.drive = { feel: 1, help: 1 };
export const FEEL = ['calm', 'normal', 'quick'];
const TURN = [.78, 1, 1.35];
// how far the thumb goes from the middle to the end, in pixels: further on a tablet
// (on a phone held upright the pedals need their room too). The page gets it as --t, so that the slider is drawn just as wide
export const travel = () => innerWidth < 500 && innerHeight > innerWidth ? clamp((innerWidth - (innerWidth < 380 ? 248 : 273)) / 2, 48, 66) : clamp(Math.min(innerWidth, innerHeight) * .19, 66, 112);
const tell = () => document.documentElement.style.setProperty('--t', Math.round(travel()) + 'px'); addEventListener('resize', tell); tell();

const W = { s: 0, hold: 0, c: null }, q = [0, 0, 0], q2 = [0, 0, 0];
// the lane nearest to this distance from the middle of the road, for whichever direction it belongs to
function laneAt(e, off) { let b = null, bd = 1e9; for (const d of [1, -1]) for (let k = 0, n = lanesOn(e, d); k < n; k++) { const o = laneOff(e, d, k), x = Math.abs(o - off); if (x < bd) { bd = x; b = o; } } return bd < e.lw * .95 ? b : null; }
// a car parked half in the lane: how far to the side it takes to get past (a car right in front of you is yours to deal with)
function berth(c, v) { const ca = Math.cos(c.a), sa = Math.sin(c.a); let g = 0; for (const o of G.cars) { if (o === c || o.gone || Math.hypot(o.vx || 0, o.vy || 0) > 12) continue; const dx = o.x - c.x, dy = o.y - c.y, al = dx * ca + dy * sa; if (al < 2 || al > 34 + v * .75) continue; const la = -dx * sa + dy * ca, need = (c.w + o.w) / 2 + 4 - Math.abs(la); if (need > 0 && Math.abs(la) > 5 && need * 1.9 > Math.abs(g)) g = -Math.sign(la) * need * 1.9; } return g; }
// how fast the car would have to turn (radians a second) to follow the street it is on. 0 where there is none, or where you are leaving it
function lane(c, v) {
  const r = nearestRoad(c.x, c.y, 80, e => e.len > 1 && e.cls <= 5); if (!r || Math.abs(r.off) > r.e.w / 2 + 5) return 0; let e = r.e; linePt(e, r.s, 0, q);
  let dir = Math.cos(q[2] - c.a) >= 0 ? 1 : -1, h = q[2] + (dir > 0 ? 0 : Math.PI), s = r.s, left = 26 + v * .42, off = laneAt(e, r.off); if (Math.abs(angDiff(h, c.a)) > .5) return 0; if (off === null) off = r.off; const want = left;
  for (let k = 0; k < 6; k++) {
    const room = dir > 0 ? e.len - s : s; if (left <= room) { s += dir * left; left = 0; break; } left -= room; s = dir > 0 ? e.len : 0; linePt(e, s - dir * .5, 0, q); h = q[2] + (dir > 0 ? 0 : Math.PI);
    let best = null, bd = .7; for (const o of RN[dir > 0 ? e.b : e.a].all) { if (o.e === e) continue; linePt(o.e, o.dir > 0 ? .5 : o.e.len - .5, 0, q2); const d = Math.abs(angDiff(q2[2] + (o.dir > 0 ? 0 : Math.PI), h)); if (d < bd) { bd = d; best = o; } } if (!best) break;   // straight on, whatever it is called there
    const mine = off * dir; e = best.e; dir = best.dir; s = dir > 0 ? 0 : e.len; const l = laneAt(e, mine * dir); off = l === null ? mine * dir : l;
  }
  if (left > want * .6) return 0; const g = berth(c, v); linePt(e, s, off, q); const dx = q[0] - Math.sin(c.a) * g - c.x, dy = q[1] + Math.cos(c.a) * g - c.y, L = Math.hypot(dx, dy); if (L < 12) return 0; const al = angDiff(Math.atan2(dy, dx), c.a); return Math.abs(al) > .7 ? 0 : 2 * v * Math.sin(al) / L;
}
export function letWheel() { W.s = 0; W.hold = 0; }
// x: how far the thumb is from its middle to the side, up: how far up or down, both in pixels. Returns the steering, -1 to 1
export function thumbSteer(c, x, up, dt, pedals) {
  if (W.c !== c) { W.c = c; letWheel(); } const T = travel(), v = Math.max(0, c.vf || 0), dead = T * .08 + (pedals ? 0 : Math.abs(up) * .1), a = clamp((Math.abs(x) - dead) / (T - dead), 0, 1), k = TURN[G.drive.feel] || 1;
  const full = 2.6 * clamp(v / 70, 0, 1) * (1 - Math.min(.42, v / 1000)), top = c.inp.h ? 1 : Math.min(1, 300 * k / Math.max(1, v) / 2.6 / (1 - Math.min(.42, v / 1000))), want = Math.sign(x) * (.55 * a + .45 * a * a * a) * top;
  // the thumb rests: the car keeps to its lane (it comes back gently after you have steered)
  const rest = clamp(1 - a / .38, 0, 1); W.hold = Math.min(rest, W.hold + dt / .7); let h = 0; if (G.drive.help && W.hold > 0 && v > 40 && !c.inp.h && !c.air && full > .3) h = clamp(lane(c, v) / full, -.5, .5) * W.hold * clamp((v - 40) / 50, 0, 1);
  const to = clamp(want + h, -1, 1), step = to - W.s; W.s += clamp(step * (1 - Math.exp(-dt / .075)), -7 * dt, 7 * dt); return Math.abs(W.s) < .002 ? 0 : W.s;
}
