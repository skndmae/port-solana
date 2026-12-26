// Port Solana: driving with a thumb on the stick (phones and tablets).
// The stick is the same as on foot: up is gas, down is brake, sideways steers. A thumb is not a key, though. It trembles, and it is never
// exactly in the middle. So near the middle the car only turns a little, the way to the end gives the full lock as ever, and a tremble is
// smoothed away. (The camera does the rest: from behind it turns together with the car, see outside() in view.js.)
import { G, clamp } from './core.js';

// what you can set in the pause menu. 0 calm, 1 normal, 2 quick (straight from the stick to the wheels)
G.drive = { feel: 1 };
export const FEEL = ['calm', 'normal', 'quick'];
const SOFT = [.72, .5, 0], TOP = [.8, 1, 1];
let W = 0;
export function letWheel() { W = 0; }
// x: how far the stick is to the side, -1 to 1. Returns the steering, -1 to 1
export function thumbSteer(x, dt) {
  const k = SOFT[G.drive.feel] ?? .5, a = clamp((Math.abs(x) - .1) / .9, 0, 1), want = Math.sign(x) * ((1 - k) * a + k * a * a * a) * (TOP[G.drive.feel] || 1);
  W += (want - W) * (k ? 1 - Math.exp(-dt / .055) : 1); return Math.abs(W) < .002 ? 0 : W;
}
