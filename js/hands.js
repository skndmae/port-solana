// Port Solana: arms, hands and fingers for everybody, heroes and passers-by alike.
//
// A pose says where a hand is, where its fingers point and where its palm faces. The elbow, the turn of the forearm and
// every finger follow from that, measured on each body, so one table of poses fits all of them. Things people hold sit in
// the palm (not on the wrist), and the fingers close until they touch them.
//   directions are the body's own: x to its left, y up, z forward. Positions count from the middle of the shoulders, in arm lengths
import * as THREE from 'three';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), Qn = () => new THREE.Quaternion(), D2R = Math.PI / 180;
const _x = V(), _y = V(), _z = V(), _m = new THREE.Matrix4(), _q1 = Qn(), _q2 = Qn(), _q3 = Qn(), _q4 = Qn();
// the turn that takes x and y to a and b (b made square to a)
function frame(a, b, out) {
  _x.copy(a).normalize(); _y.copy(b).addScaledVector(_x, -b.dot(_x)); if (_y.lengthSq() < 1e-6) { _y.set(_x.y, _x.z, _x.x); _y.addScaledVector(_x, -_y.dot(_x)); }
  _y.normalize(); _z.crossVectors(_x, _y); return out.setFromRotationMatrix(_m.makeBasis(_x, _y, _z));
}
const FING = ['Thumb', 'Index', 'Middle', 'Ring', 'Pinky'];

/* ---------- a body at rest: lengths, joints, which way the palms face ---------- */
// bones: name -> bone, nm: the usual name (RightForeArm) -> this skeleton's name, perM: model units in a metre
export function restOf(bones, nm, model, perM) {
  model.updateWorldMatrix(true, true); const inv = model.matrixWorld.clone().invert(), iq = model.getWorldQuaternion(Qn()).invert();
  const P = n => bones[n].getWorldPosition(V()).applyMatrix4(inv), W = n => iq.clone().multiply(bones[n].getWorldQuaternion(Qn())), B = n => { const k = nm(n); return k && bones[k] ? k : null; };
  const rest = { perM, sides: {}, spine: ['Spine', 'Spine1', 'Spine2'].map(B).filter(Boolean), upleg: { R: B('RightUpLeg'), L: B('LeftUpLeg') }, leg: { R: B('RightLeg'), L: B('LeftLeg') }, foot: { R: B('RightFoot'), L: B('LeftFoot') }, head: B('Head') };
  for (const [k, side, sg] of [['R', 'Right', -1], ['L', 'Left', 1]]) {
    const arm = B(side + 'Arm'), fore = B(side + 'ForeArm'), hand = B(side + 'Hand'), m1 = B(side + 'HandMiddle1'); if (!arm || !fore || !hand || !m1) return null;
    const pa = P(arm), pf = P(fore), ph = P(hand), du = pf.clone().sub(pa), df = ph.clone().sub(pf), lu = du.length(), lf = df.length(); du.normalize(); df.normalize();
    const k1 = P(m1), F = k1.clone().sub(ph), lh = F.length(); F.normalize(); const i1 = B(side + 'HandIndex1'), p1 = B(side + 'HandPinky1') || B(side + 'HandRing1'), S = P(i1).sub(P(p1)); S.addScaledVector(F, -S.dot(F)).normalize();
    const pal = sg < 0 ? S.clone().cross(F) : F.clone().cross(S), hinge = du.clone().cross(V(0, 0, 1)).normalize(), qa = W(arm), qf = W(fore), qh = W(hand);
    const s = { k, sg, arm, fore, hand, lu, lf, lh, F, S, P: pal, ph, KU: frame(du, hinge, Qn()).invert().multiply(qa), KF: frame(df, hinge, Qn()).invert().multiply(qf), KH: frame(F, S, Qn()).invert().multiply(qh), relH: qf.clone().invert().multiply(qh), qh, thick: lh * .15, wide: P(i1).distanceTo(P(p1)), mid: (P(i1).sub(ph).dot(S) + P(p1).sub(ph).dot(S)) / 2, fingers: [], grips: {} };
    s.KHi = s.KH.clone().invert();
    FING.forEach((f, i) => { const J = [1, 2, 3].map(n => B(side + 'Hand' + f + n)).filter(Boolean); if (J.length < 2) return; const pos = J.map(P), tip = B(side + 'Hand' + f + 4), e = tip ? P(tip) : pos[pos.length - 1].clone().multiplyScalar(1.85).addScaledVector(pos[pos.length - 2], -.85); pos.push(e);
      s.fingers.push({ i, J, pos: pos.map(p => p.clone().sub(ph)), q: J.map(W), par: bones[J[0]].parent.name === hand ? null : W(bones[J[0]].parent.name) }); });
    rest.sides[k] = s;
  }
  rest.reach = (rest.sides.R.lu + rest.sides.R.lf + rest.sides.L.lu + rest.sides.L.lf) / 2; return rest;
}

/* ---------- grips: how the fingers lie ---------- */
// c: how far each joint of the fingers bends (I index, M middle, R ring, K little finger: an own set). th: where the thumb's
// three parts point, in the hand's own directions [fingers, thumb side, palm]. r: close round a bar this thick (metres), tilt: how
// far the bar leans towards the fingers (degrees). keep: start from the hand's own relaxed shape. spread: fingers apart
const TH = { wrap: [[.62, .3, .72], [.62, -.38, .68], [.3, -.8, .52]], fist: [[.6, .34, .72], [.5, -.45, .74], [.1, -.93, .36]], side: [[.6, .66, .45], [.86, .46, .22], [.95, .3, 0]], out: [[.5, .8, .3], [.6, .78, .15], [.7, .7, .1]] };
export const GRIPS = {
  fist: { c: [82, 98, 62], th: TH.fist }, flat: { c: [3, 5, 3], th: TH.side, spread: 3 }, open: { c: [9, 14, 9], th: TH.out, spread: 8 }, relax: { c: [20, 30, 18], I: [12, 22, 14], K: [26, 34, 20], th: [[.62, .5, .6], [.82, .3, .48], [.92, .12, .36]] },
  point: { c: [80, 96, 60], I: [4, 6, 4], th: TH.fist }, peace: { c: [82, 98, 62], I: [2, 4, 2], M: [2, 4, 2], th: [[.6, .1, .8], [.45, -.6, .66], [.1, -.95, .3]], fan: { 1: 10, 2: -9 } },
  phone: { c: [16, 40, 42], I: [10, 34, 36], K: [24, 46, 44], th: [[.56, .52, .64], [.82, .3, .48], [.95, .1, .3]] }, tray: { c: [8, 10, 6], th: TH.out, spread: 14 }, cup: { c: [26, 34, 20], th: [[.55, .6, .58], [.75, .35, .56], [.85, .2, .48]] },
  pinch: { c: [52, 60, 34], I: [46, 58, 26], M: [40, 46, 24], R: [26, 34, 18], K: [16, 26, 14], th: [[.6, .3, .74], [.78, .1, .62], [.88, .02, .46]] }, face: { c: [22, 40, 26], th: [[.6, .55, .58], [.8, .4, .45], [.9, .3, .3]] },
  bat: { r: .0155, tilt: 24, th: TH.wrap }, bar: { r: .0115, tilt: 24, th: TH.wrap }, knife: { r: .0125, s: .76, tilt: 30, th: [[.66, .3, .69], [.7, -.2, .69], [.52, -.62, .58]] }, umb: { r: .012, tilt: 8, th: TH.wrap }, hands: { r: .0165, tilt: 0, th: [[.55, .7, .46], [.7, .5, .5], [.75, .2, .62]] },
  gun: { r: .0155, tilt: -12, I: [14, 46, 34], th: [[.66, .5, .56], [.92, .22, .34], [.99, .06, .1]] }, support: { c: [40, 52, 30], th: [[.72, .55, .42], [.93, .36, .1], [.98, .2, 0]] }, fore: { r: .0215, tilt: 25, th: [[.5, .72, .48], [.72, .3, .62], [.8, -.1, .6]] },
};
// where the middle of a bar lies in the hand: across the roots of the fingers, resting on the palm. [along the fingers, thumb side, out of the palm]
const seat = (s, g, perM) => V(s.lh * (g.s || (g.r ? .9 : .82)), s.mid, s.thick + (g.r ? g.r * perM : 0));
const barDir = g => V(Math.sin((g.tilt || 0) * D2R), Math.cos((g.tilt || 0) * D2R), 0);
const toModel = (s, v) => V().addScaledVector(s.F, v.x).addScaledVector(s.S, v.y).addScaledVector(s.P, v.z);
function gripOf(rest, s, name) {
  if (s.grips[name]) return s.grips[name]; const g = GRIPS[name], out = [], A = s.F.clone().cross(s.P).normalize(), rot = Qn(), pad = s.lh * .085;
  const c = g.r ? toModel(s, seat(s, g, rest.perM)) : null, ax = g.r ? toModel(s, barDir(g)).normalize() : null, R = g.r ? g.r * rest.perM + pad : 0, far = p => { const d = p.clone().sub(c); return d.addScaledVector(ax, -d.dot(ax)).length(); };
  for (const f of s.fingers) {
    const Q = []; if (f.i === 0) f.J.forEach((_, j) => { const d = f.pos[j + 1].clone().sub(f.pos[j]).normalize(), t = toModel(s, V(...g.th[Math.min(j, 2)])).normalize(); Q.push(Qn().setFromUnitVectors(d, t).multiply(f.q[j])); });
    else {
      const own = g['TIMRK'[f.i]], ang = own || g.c, fan = ((g.fan && g.fan[f.i]) || 0) + (g.spread || 0) * (2.5 - f.i) / 1.5, dir = s.F.clone().applyAxisAngle(s.P, -fan * D2R * (s.sg < 0 ? -1 : 1)); let cum = 0, p = f.pos[0].clone();
      f.J.forEach((_, j) => { const d = f.pos[j + 1].clone().sub(f.pos[j]), l = d.length(); d.normalize();
        if (ang) cum += ang[Math.min(j, 2)]; else { const max = [92, 105, 75][Math.min(j, 2)], at = a => { const w = dir.clone().applyAxisAngle(A, a * D2R); return Math.min(...(j ? [.8, 1] : [.4, .7, 1]).map(t => far(p.clone().addScaledVector(w, l * t)))); }; let a = cum + (j ? 22 : 0), end = cum + max; while (a < end && at(a + 4) >= R * (j ? .93 : 1)) a += 4; cum = a; }   // close until it touches
        rot.setFromAxisAngle(A, cum * D2R); Q.push(rot.clone().multiply(Qn().setFromUnitVectors(d, dir)).multiply(f.q[j])); p.addScaledVector(dir.clone().applyAxisAngle(A, cum * D2R), l); });
    }
    let par = f.par || s.qh; f.J.forEach((n, j) => { out.push([n, par.clone().invert().multiply(Q[j])]); par = Q[j]; });
  }
  return s.grips[name] = out;
}

/* ---------- poses ---------- */
// R, L: at: where the hand is, f: where the fingers point, p: where the palm faces, e: where the elbow goes, g: the grip.
//   instead of f and p, w: where the tip of the thing in the hand points, k: where the knuckles face
// S: lean and twist of the back [forward, to the left, sideways] in degrees. Several moments: [[0, pose], [.3, pose], [1, pose]]
const both = o => ({ R: o, L: { ...o, at: [-o.at[0], o.at[1], o.at[2]], f: [-o.f[0], o.f[1], o.f[2]], p: [-o.p[0], o.p[1], o.p[2]], e: o.e && [-o.e[0], o.e[1], o.e[2]] } });
const E = [-.55, -.8, -.15], GR = { at: [-.15, .12, .46], f: [.22, .9, .4], p: [.75, -.1, -.66], e: [-.35, -.9, .1], g: 'fist' }, GL = { at: [.13, .1, .62], f: [-.2, .82, .55], p: [-.72, -.1, -.7], e: [.4, -.9, .1], g: 'fist' };
const OPEN = both({ at: [-.33, -.5, .46], f: [-.12, .22, 1], p: [.42, .9, -.1], e: E, g: 'open' });
const ROW = (at, w, k, S, x) => ({ R: { at, w, k, g: 'bat', e: [-.6, -.7, -.2] }, two: 1, S, ...x });
const BATR = ROW([-.2, -.12, .42], [-.28, .92, -.26], [.55, .2, .8], [2, -14, 0]);
export const POSES = {
  // fists
  guard: { R: GR, L: GL, S: [5, -14, 0] },
  jab: [[0, { R: GR, L: GL, S: [5, -14, 0] }], [.3, { R: GR, L: { at: [.0, .1, 1.02], f: [0, 0, 1], p: [0, -1, 0], e: [.6, -.6, 0], g: 'fist' }, S: [9, -34, 0] }], [.46, { R: GR, L: { at: [.0, .1, 1], f: [0, 0, 1], p: [0, -1, 0], e: [.6, -.6, 0], g: 'fist' }, S: [9, -34, 0] }], [1, { R: GR, L: GL, S: [5, -14, 0] }]],
  cross: [[0, { R: GR, L: GL, S: [5, -14, 0] }], [.32, { R: { at: [.02, .1, 1.04], f: [0, 0, 1], p: [0, -1, 0], e: [-.6, -.6, 0], g: 'fist' }, L: GL, S: [11, 34, 0] }], [.48, { R: { at: [.02, .1, 1.02], f: [0, 0, 1], p: [0, -1, 0], e: [-.6, -.6, 0], g: 'fist' }, L: GL, S: [11, 34, 0] }], [1, { R: GR, L: GL, S: [5, -14, 0] }]],
  hook: [[0, { R: GR, L: GL, S: [5, -14, 0] }], [.18, { R: { at: [-.52, .02, .5], f: [.5, .1, .85], p: [.5, -.3, -.8], e: [-1, .05, -.1], g: 'fist' }, L: GL, S: [6, -34, 0] }], [.36, { R: { at: [.08, .1, .72], f: [.96, 0, .25], p: [.1, -.6, -.8], e: [-.8, .25, .3], g: 'fist' }, L: GL, S: [8, 38, 0] }], [.6, { R: { at: [.24, .08, .5], f: [.9, 0, -.3], p: [-.2, -.5, -.8], e: [-.6, .1, .6], g: 'fist' }, L: GL, S: [8, 44, 0] }], [1, { R: GR, L: GL, S: [5, -14, 0] }]],
  upper: [[0, { R: GR, L: GL, S: [5, -14, 0] }], [.16, { R: { at: [-.2, -.5, .3], f: [.1, -.2, .95], p: [.2, .9, 0], e: [-.3, -.6, -.7], g: 'fist' }, L: GL, S: [16, -28, 0] }], [.36, { R: { at: [-.02, .26, .66], f: [.05, .96, .25], p: [0, .2, -1], e: [-.2, -1, .2], g: 'fist' }, L: GL, S: [-6, 26, 0] }], [1, { R: GR, L: GL, S: [5, -14, 0] }]],
  shoved: { R: { at: [-.3, -.1, .55], f: [-.1, .8, .5], p: [.2, -.1, 1], e: E, g: 'open' }, L: { at: [.36, -.3, .4], f: [.3, .5, .7], p: [.1, -.4, .9], e: [.7, -.6, -.2], g: 'open' }, S: [-14, 8, 6] },
  // a bat or a crowbar in both hands: over the shoulder, round, and through
  batReady: BATR,
  swing: [[0, BATR], [.26, ROW([-.36, .02, .16], [-.12, .6, -.8], [.62, .5, .6], [0, -42, 0])], [.47, ROW([-.02, -.16, .74], [-.1, .06, 1], [.95, .05, .1], [9, 14, 0])], [.6, ROW([.24, -.08, .56], [.92, .16, .3], [.2, .1, -.97], [8, 40, 0])], [.78, ROW([.24, .02, .36], [.6, .55, -.55], [-.35, .2, -.9], [4, 46, 0])], [1, BATR]],
  chop: [[0, BATR], [.28, ROW([-.16, .42, .12], [.02, .35, -.95], [.12, .9, .4], [-10, -16, 0])], [.48, ROW([-.02, -.12, .78], [.06, .1, 1], [.1, -1, .1], [18, 8, 0])], [.68, ROW([.08, -.5, .52], [.25, -.75, .6], [-.1, -.6, -.8], [24, 16, 0])], [1, BATR]],
  // a knife: low and forward, then the thrust
  knifeReady: { R: { at: [-.28, -.38, .4], w: [.12, .22, .97], k: [.1, -.98, .2], g: 'knife', e: [-.5, -.7, -.5] }, L: { at: [.2, -.12, .5], f: [-.35, .75, .55], p: [-.4, -.2, .9], e: [.6, -.8, 0], g: 'open' }, S: [8, 12, 0] },
  stab: [[0, { R: { at: [-.28, -.38, .4], w: [.12, .22, .97], k: [.1, -.98, .2], g: 'knife', e: [-.5, -.7, -.5] }, S: [8, 12, 0] }], [.22, { R: { at: [-.36, -.36, .08], w: [.16, .1, .98], k: [.1, -.98, .2], g: 'knife', e: [-.4, -.4, -.9] }, S: [4, -26, 0] }], [.44, { R: { at: [-.02, -.12, .96], w: [.02, .06, 1], k: [.1, -1, .05], g: 'knife', e: [-.6, -.7, 0] }, S: [14, 30, 0] }], [.6, { R: { at: [-.02, -.14, .92], w: [.02, .04, 1], k: [.1, -1, .05], g: 'knife', e: [-.6, -.7, 0] }, S: [14, 30, 0] }], [1, { R: { at: [-.28, -.38, .4], w: [.12, .22, .97], k: [.1, -.98, .2], g: 'knife', e: [-.5, -.7, -.5] }, S: [8, 12, 0] }]],
  // guns: both hands. gun: the barrel follows the fingers
  aimP: { R: { at: [-.03, .13, .84], f: [0, .02, 1], p: [1, 0, 0], e: [-.7, -.6, 0], g: 'gun' }, sup: 1, S: [3, 0, 0] },
  lowP: { R: { at: [-.05, -.42, .58], f: [.12, -.62, .78], p: [.98, .1, -.1], e: [-.7, -.5, -.2], g: 'gun' }, sup: 1 },
  aimS: { R: { at: [-.2, -.06, .42], f: [.05, .02, 1], p: [.98, -.1, 0], e: [-.75, -.55, -.1], g: 'gun' }, sup: 2, S: [6, -10, 0] },
  lowS: { R: { at: [-.2, -.42, .4], f: [.62, -.42, .66], p: [.7, -.2, -.68], e: [-.8, -.4, -.3], g: 'gun' }, sup: 2 },
  // hands up, greetings, moods
  fifth: both({ at: [-.05, .93, .16], f: [.86, .5, 0], p: [.35, -.9, .1], e: [-1, .15, .05], g: 'relax' }),   // both arms round over the head: ballet, fifth position
  handsup: both({ at: [-.36, .6, .2], f: [.04, 1, .05], p: [.1, 0, 1], e: [-1, -.2, 0], g: 'flat' }),
  wave: [[0, { R: { at: [-.5, .5, .22], f: [-.4, .9, .08], p: [.05, 0, 1], e: [-.8, -.6, .1], g: 'open' } }], [.5, { R: { at: [-.34, .54, .22], f: [.36, .92, .08], p: [-.05, 0, 1], e: [-.9, -.4, .1], g: 'open' } }], [1, { R: { at: [-.5, .5, .22], f: [-.4, .9, .08], p: [.05, 0, 1], e: [-.8, -.6, .1], g: 'open' } }]],
  cheer: [[0, { ...both({ at: [-.34, .78, .12], f: [-.05, 1, .05], p: [.7, 0, .7], e: [-1, -.1, 0], g: 'fist' }), S: [-7, 0, 0] }], [.5, { ...both({ at: [-.4, .56, .26], f: [.06, 1, .1], p: [.7, 0, .7], e: [-1, -.3, 0], g: 'fist' }), S: [2, 0, 0] }], [1, { ...both({ at: [-.34, .78, .12], f: [-.05, 1, .05], p: [.7, 0, .7], e: [-1, -.1, 0], g: 'fist' }), S: [-7, 0, 0] }]],
  clap: [[0, both({ at: [-.17, -.26, .5], f: [.12, .6, .8], p: [.97, .1, 0], e: E, g: 'flat' })], [.5, { R: { at: [-.004, -.22, .52], f: [.2, .6, .78], p: [1, 0, 0], e: E, g: 'flat' }, L: { at: [.004, -.25, .52], f: [-.1, .72, .7], p: [-1, 0, 0], e: [.55, -.8, -.15], g: 'flat' } }], [1, both({ at: [-.17, -.26, .5], f: [.12, .6, .8], p: [.97, .1, 0], e: E, g: 'flat' })]],
  // the right arm over the left, the right hand on the left upper arm, the left one tucked under
  fold: { R: { at: [.21, -.32, .3], f: [.94, .3, -.12], p: [-.12, 0, -1], e: [-.75, -.6, .35], g: 'relax' }, L: { at: [-.2, -.42, .24], f: [-.95, .22, .1], p: [.1, 0, -1], e: [.75, -.65, .25], g: 'relax' } },
  shrug: { ...both({ at: [-.5, -.42, .42], f: [-.62, .16, .78], p: [.1, 1, -.1], e: [-.3, -.9, -.3], g: 'open' }), S: [-3, 0, 4] },
  point: { R: { at: [-.08, .04, .96], f: [.02, .04, 1], p: [.75, -.66, 0], e: [-.6, -.7, 0], g: 'point' } },
  peace: { L: { at: [.3, .26, .46], f: [.08, 1, .06], p: [-.06, 0, 1], e: [.6, -.8, 0], g: 'peace' } },
  high5: { R: { at: [-.14, .56, .5], f: [0, 1, .05], p: [0, 0, 1], e: [-.8, -.4, .1], g: 'flat' } },
  holdR: { R: { at: [-.42, -.86, .06], f: [-.62, -.78, .06], p: [0, 0, -1], e: [-.3, -.3, -.9], g: 'hands' } }, holdL: { L: { at: [.42, -.86, .06], f: [.62, -.78, .06], p: [0, 0, 1], e: [.3, -.3, -.9], g: 'hands' } },
  // a phone at the ear, in front of the face, in the hands
  phone: { R: { at: [-.245, .34, .1], f: [.06, .84, .54], p: [.97, .02, -.2], e: [-.7, -.75, .25], g: 'phone' }, S: [0, 0, 0] },
  film: { R: { at: [-.05, .22, .66], f: [.76, .64, .06], p: [0, .06, -1], e: [-.7, -.7, 0], g: 'phone' } },
  text: { R: { at: [-.07, -.3, .46], f: [.76, .54, .36], p: [.02, .56, -.83], e: [-.6, -.8, -.1], g: 'phone' }, L: { at: [.09, -.36, .46], f: [-.72, .56, .4], p: [0, .5, -.86], e: [.6, -.8, -.1], g: 'cup' }, H: 22 },
  text1: { R: { at: [-.1, -.28, .46], f: [.76, .54, .36], p: [.02, .56, -.83], e: [-.6, -.8, -.1], g: 'phone' }, H: 20 },
  selfie: { R: { at: [-.3, .34, .86], f: [.8, .6, .1], p: [.28, -.16, -.95], e: [-.8, -.6, 0], g: 'phone' } },
  // carrying
  tray: { R: { at: [-.34, -.2, .5], f: [.1, .06, 1], p: [.04, 1, -.04], e: [-.4, -.9, -.2], g: 'tray' }, L: { at: [.22, -.62, .22], f: [-.75, -.3, .4], p: [-.2, .1, -1], e: [.8, -.4, -.4], g: 'relax' } },
  box: { ...both({ at: [-.4, -.66, .56], f: [.18, .1, 1], p: [.62, .78, 0], e: [-.5, -.6, -.6], g: 'cup' }), S: [-6, 0, 0] },
  candle: both({ at: [-.065, -.44, .5], f: [.16, .5, .85], p: [.97, .05, -.16], e: [-.6, -.8, -.3], g: 'cup' }),   // something thin and tall, held upright in both hands
  tin: both({ at: [-.155, -.5, .5], f: [.25, .1, .96], p: [.72, .68, 0], e: [-.6, -.8, -.3], g: 'cup' }),
  flag: [[0, { R: { at: [-.42, .3, .34], w: [-.42, 1, .1], k: [.2, 0, 1], e: [-.8, -.6, 0], g: 'umb' }, S: [0, 0, 3] }], [.5, { R: { at: [-.2, .36, .38], w: [.4, 1, .1], k: [.2, 0, 1], e: [-.8, -.6, 0], g: 'umb' }, S: [0, 0, -3] }], [1, { R: { at: [-.42, .3, .34], w: [-.42, 1, .1], k: [.2, 0, 1], e: [-.8, -.6, 0], g: 'umb' }, S: [0, 0, 3] }]],
  umbrella: { R: { at: [-.2, -.2, .4], w: [.02, 1, .02], k: [.55, 0, .84], e: [-.5, -.9, -.2], g: 'umb' } },
  eat: [[0, { R: { at: [-.12, -.3, .4], f: [.3, .7, .6], p: [.3, .1, -.9], e: E, g: 'pinch' } }], [.3, { R: { at: [-.09, .23, .385], f: [.4, .85, -.3], p: [.55, -.05, -.83], e: [-.7, -.75, .1], g: 'pinch' }, S: [4, 0, 0] }], [.7, { R: { at: [-.09, .23, .385], f: [.4, .85, -.3], p: [.55, -.05, -.83], e: [-.7, -.75, .1], g: 'pinch' } }], [1, { R: { at: [-.12, -.3, .4], f: [.3, .7, .6], p: [.3, .1, -.9], e: E, g: 'pinch' } }]],
  // talking with your hands
  gOpen: OPEN, gOne: { R: { at: [-.28, -.36, .5], f: [.08, .4, .9], p: [.55, .8, -.1], e: E, g: 'open' } }, gLeft: { L: { at: [.28, -.36, .5], f: [-.08, .4, .9], p: [-.55, .8, -.1], e: [.55, -.8, -.15], g: 'open' } },
  gMe: { R: { at: [-.03, -.3, .27], f: [.86, .42, -.1], p: [0, .05, -1], e: [-.7, -.7, .1], g: 'flat' } }, gYou: { R: { at: [-.16, -.2, .74], f: [.04, .14, 1], p: [.45, .88, -.1], e: E, g: 'open' } }, gPoint: { R: { at: [-.14, -.06, .8], f: [.06, .1, 1], p: [.7, -.7, 0], e: E, g: 'point' }, S: [5, 6, 0] },
  gNo: { R: { at: [-.24, -.04, .5], f: [.05, .96, .25], p: [.05, -.2, 1], e: E, g: 'flat' } }, gNos: { ...both({ at: [-.3, -.18, .5], f: [.1, .9, .4], p: [.15, -.35, .92], e: E, g: 'flat' }), S: [-5, 0, 0] }, gPinch: { R: { at: [-.2, -.14, .5], f: [.25, .8, .55], p: [.45, -.3, .84], e: E, g: 'pinch' } },
  gHip: { L: { at: [.35, -.74, .02], f: [-.25, -.5, .83], p: [-.93, -.1, -.3], e: [1, .1, -.5], g: 'relax' }, R: { at: [-.28, -.36, .5], f: [.08, .4, .9], p: [.55, .8, -.1], e: E, g: 'open' } },
  gThink: { R: { at: [-.03, .13, .29], f: [.3, .94, .02], p: [.35, .1, -.93], e: [-.4, -.9, .3], g: 'face' }, L: { at: [-.14, -.48, .3], f: [-.94, .22, .16], p: [.1, .85, -.4], e: [.75, -.65, .25], g: 'relax' }, H: 5 },
  // both hands on the steering wheel (where exactly it is comes from cockpit.js)
  drive: { R: { at: [-.26, -.3, .62], w: [.1, .9, .4], k: [-.4, -.3, .85], e: [-.55, -.85, -.1], g: 'bat' }, L: { at: [.26, -.3, .62], w: [-.1, .9, .4], k: [.4, -.3, .85], e: [.55, -.85, -.1], g: 'bat' } },
  // leaning on a handrail (where it is comes from the place)
  rail: { R: { at: [-.24, -.24, .56], w: [1, 0, 0], k: [0, .45, .9], e: [-.7, -.65, -.3], g: 'bat' }, L: { at: [.24, -.24, .56], w: [-1, 0, 0], k: [0, .45, .9], e: [.7, -.65, -.3], g: 'bat' }, S: [9, 0, 0] },
  // a dog on a lead, in the left hand
  lead: { L: { at: [.32, -.58, .34], w: [.15, .75, .6], k: [-.3, -.55, .78], e: [.5, -.7, -.5], g: 'umb' } },
  // standing about
  hip: { L: { at: [.35, -.74, .02], f: [-.25, -.5, .83], p: [-.93, -.1, -.3], e: [1, .1, -.5], g: 'relax' } }, hips: both({ at: [-.35, -.74, .02], f: [.25, -.5, .83], p: [.93, -.1, -.3], e: [-1, .1, -.5], g: 'relax' }),
  clasp: { R: { at: [-.02, -.87, .34], f: [.62, -.72, .1], p: [.1, .05, -1], e: [-.8, -.3, -.3], g: 'relax' }, L: { at: [.05, -.89, .29], f: [-.62, -.74, .1], p: [-.1, .05, -1], e: [.8, -.3, -.3], g: 'relax' } },
  behind: { R: { at: [-.02, -.74, -.3], f: [.7, -.68, 0], p: [0, .1, 1], e: [-.9, 0, -.4], g: 'relax' }, L: { at: [.04, -.76, -.26], f: [-.7, -.68, 0], p: [0, .1, 1], e: [.9, 0, -.4], g: 'relax' } },
  argue: [[0, { R: { at: [-.2, -.08, .72], f: [.1, .25, 1], p: [.7, -.7, 0], e: E, g: 'point' }, L: { at: [.42, -.4, .4], f: [.4, .2, .9], p: [-.2, .95, 0], e: [.5, -.8, -.2], g: 'open' }, S: [8, 6, 0] }], [.25, { R: { at: [-.18, -.2, .74], f: [.1, -.1, 1], p: [.7, -.7, 0], e: E, g: 'point' }, L: { at: [.42, -.42, .4], f: [.4, .2, .9], p: [-.2, .95, 0], e: [.5, -.8, -.2], g: 'open' }, S: [11, 8, 0] }], [.5, { ...both({ at: [-.42, -.3, .5], f: [-.3, .3, .9], p: [.3, .95, 0], e: E, g: 'open' }), S: [4, 0, 0] }], [.75, { ...both({ at: [-.46, -.22, .46], f: [-.4, .5, .8], p: [.3, .9, 0], e: E, g: 'open' }), S: [2, 0, 0] }], [1, { R: { at: [-.2, -.08, .72], f: [.1, .25, 1], p: [.7, -.7, 0], e: E, g: 'point' }, L: { at: [.42, -.4, .4], f: [.4, .2, .9], p: [-.2, .95, 0], e: [.5, -.8, -.2], g: 'open' }, S: [8, 6, 0] }]],
  cower: { ...both({ at: [-.17, .34, .2], f: [.5, .8, -.32], p: [.5, -.3, -.8], e: [-.5, -.3, .8], g: 'open' }) },
  cover: { R: { at: [-.1, -.22, .46], f: [.04, .7, .72], p: [.98, 0, 0], e: [-.6, -.8, 0], g: 'gun' }, sup: 1 },
  // sitting: the hands lie on the thighs (th: how far down). lying: behind the head, or limp
  sit: { R: { on: 'thigh', th: .72, g: 'relax', e: [-.6, -.4, -.7] }, L: { on: 'thigh', th: .66, g: 'relax', e: [.6, -.4, -.7] } }, groundsit: { R: { on: 'floor', g: 'flat', e: [-.5, 0, -.85] }, L: { on: 'floor', g: 'flat', e: [.5, 0, -.85] } },
  lie: both({ at: [-.12, .42, -.16], f: [.85, .25, -.1], p: [.05, .1, 1], e: [-1, .25, .1], g: 'relax' }),
  limp: { R: { at: [-.86, -.3, -.02], f: [-.75, -.62, .05], p: [.1, -.1, 1], e: [-.5, -.8, -.3], g: 'relax' }, L: { at: [.62, .42, .0], f: [.3, .92, .1], p: [-.2, 0, 1], e: [1, .1, -.2], g: 'relax' }, S: [0, 0, 7] },
};
const lerpA = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
function mixSide(a, b, t) { if (!a || !b || t <= 0) return a || b; if (t >= 1) return b; const o = { ...(t < .5 ? a : b) }; for (const k of ['at', 'f', 'p', 'w', 'k', 'e']) if (a[k] && b[k]) o[k] = lerpA(a[k], b[k], t); return o; }
export function poseAt(name, ph) {
  const P = POSES[name]; if (!P) return null; if (!Array.isArray(P)) return P; let i = 0; while (i < P.length - 1 && ph > P[i + 1][0]) i++; const a = P[i], b = P[Math.min(i + 1, P.length - 1)]; if (a === b) return a[1];
  const t = THREE.MathUtils.smoothstep(ph, a[0], b[0]), A = a[1], B = b[1], o = { ...(t < .5 ? A : B), R: mixSide(A.R, B.R, t), L: mixSide(A.L, B.L, t) }; o.S = lerpA(A.S || [0, 0, 0], B.S || [0, 0, 0], t); return o;
}

/* ---------- a body in motion ---------- */
const _im = new THREE.Matrix4(), _iq = Qn(), _c = V(), _t = V(), _u = V(), _d = V(), _e = V(), _F = V(), _Pm = V(), _S = V(), _ax = V(), _k = V(), _w = V(), _pq = Qn(), _o = V();
const TW = .62;   // how much of the hand's turn the forearm takes
export class Body {
  constructor(rest, bones, model) { this.r = rest; this.b = bones; this.m = model; this.key = null; this.show = {}; this.from = {}; this.x = 1; this.gk = { R: null, L: null }; }
  start() { this.m.updateWorldMatrix(true, true); _im.copy(this.m.matrixWorld).invert(); this.m.getWorldQuaternion(_iq).invert(); }
  pos(n, out) { return this.b[n].getWorldPosition(out || V()).applyMatrix4(_im); }
  // set one bone to a turn in body space, w of the way
  set(n, q, w) { const b = this.b[n]; b.parent.getWorldQuaternion(_pq).premultiply(_iq); _pq.invert().multiply(q); if (w >= 1) b.quaternion.copy(_pq); else b.quaternion.slerp(_pq, w); b.updateMatrixWorld(true); }
  // turn a bone by a little, on top of what it does (axis in body space)
  turn(n, ax, a) { if (!n || Math.abs(a) < 1e-4) return; const b = this.b[n]; b.getWorldQuaternion(_q3).premultiply(_iq); _q4.setFromAxisAngle(ax, a).multiply(_q3); this.set(n, _q4, 1); }
  back(S, w) { if (!S) return; const n = this.r.spine.length; for (const s of this.r.spine) { this.turn(s, _ax.set(0, 1, 0), S[1] * D2R * w / n); this.turn(s, _ax.set(1, 0, 0), S[0] * D2R * w / n); this.turn(s, _ax.set(0, 0, 1), S[2] * D2R * w / n); } }
  nod(d, w) { if (this.r.head && d) this.turn(this.r.head, _ax.set(1, 0, 0), d * D2R * w); }
  // which way fingers and palm point for a spec
  hand(s, h) { const g = GRIPS[h.g] || GRIPS.relax;
    if (h.w) { const a = (g.tilt || 0) * D2R; _w.set(...h.w).normalize(); _k.set(...h.k); _k.addScaledVector(_w, -_k.dot(_w)).normalize(); _S.copy(_w).multiplyScalar(Math.cos(a)).addScaledVector(_k, -Math.sin(a)); _F.copy(_w).multiplyScalar(Math.sin(a)).addScaledVector(_k, Math.cos(a)); }
    else { _F.set(...h.f).normalize(); _Pm.set(...h.p); _Pm.addScaledVector(_F, -_Pm.dot(_F)).normalize(); if (s.sg < 0) _S.crossVectors(_F, _Pm); else _S.crossVectors(_Pm, _F); }
    if (s.sg < 0) _Pm.crossVectors(_S, _F); else _Pm.crossVectors(_F, _S); return g; }
  // the arm reaches for a point (body space): _F, _S, _Pm say how the hand is turned
  reach(s, target, g, e, w) {
    const off = seat(s, g, this.r.perM); _t.copy(target).addScaledVector(_F, -off.x).addScaledVector(_S, -off.y).addScaledVector(_Pm, -off.z);   // where the wrist has to be
    this.pos(s.arm, _u); _d.subVectors(_t, _u); let L = _d.length(); const mx = (s.lu + s.lf) * .995, mn = Math.abs(s.lu - s.lf) + s.lu * .25; if (L < 1e-4) _d.set(0, -1, 0); else _d.divideScalar(L); L = Math.min(mx, Math.max(mn, L));
    const ca = THREE.MathUtils.clamp((s.lu * s.lu + L * L - s.lf * s.lf) / (2 * s.lu * L), -1, 1), sa = Math.sqrt(1 - ca * ca); _e.set(...(e || [s.sg * .55, -.8, -.15])); _e.addScaledVector(_d, -_e.dot(_d)); if (_e.lengthSq() < 1e-5) _e.set(0, -1, 0).addScaledVector(_d, _d.y); _e.normalize();
    const du = _o.copy(_d).multiplyScalar(ca).addScaledVector(_e, sa).normalize().clone(), df = _d.clone().multiplyScalar(L).addScaledVector(du, -s.lu).normalize();
    // the elbow is a hinge: both parts of the arm share its axis
    _ax.crossVectors(du, df); const bend = _ax.length(); if (bend < .12) _ax.crossVectors(du, _e).multiplyScalar(-1); _ax.normalize();
    const qa = frame(du, _ax, _q1).multiply(s.KU).clone(), qf = frame(df, _ax, _q1).multiply(s.KF).clone(), qh = frame(_F, _S, _q1).multiply(s.KH).clone();
    // the forearm turns with the hand
    _q2.copy(qf).multiply(s.relH).invert().premultiply(qh); if (_q2.w < 0) _q2.set(-_q2.x, -_q2.y, -_q2.z, -_q2.w); const tw = 2 * Math.atan2(_q2.x * df.x + _q2.y * df.y + _q2.z * df.z, _q2.w); qf.premultiply(_q2.setFromAxisAngle(df, tw * TW));
    this.set(s.arm, qa, w); this.set(s.fore, qf, w); this.set(s.hand, qh, w);
  }
  // one side of a pose
  side(k, h, w) {
    const s = this.r.sides[k]; if (!h || w <= .01) return;
    if (h.on === 'thigh') { const a = this.pos(this.r.upleg[k], V()), b = this.pos(this.r.leg[k], V()), t = b.clone().sub(a).normalize(); _c.copy(a).lerp(b, h.th); const up = _k.set(0, 1, 0).addScaledVector(t, -t.y).normalize(); _c.addScaledVector(up, .083 * this.r.perM); _F.copy(t).addScaledVector(_ax.set(-s.sg, 0, 0), .32).normalize(); _Pm.copy(up).multiplyScalar(-1); _Pm.addScaledVector(_F, -_Pm.dot(_F)).normalize(); if (s.sg < 0) _S.crossVectors(_F, _Pm); else _S.crossVectors(_Pm, _F); this.reach(s, _c.clone(), GRIPS[h.g], h.e, w); }
    else if (h.on === 'floor') { this.pos(this.r.upleg[k], _c); _c.x += s.sg * .13 * this.r.perM; _c.y = .025 * this.r.perM; _c.z -= .3 * this.r.perM; _F.set(s.sg * .5, 0, -1).normalize(); _Pm.set(0, -1, 0); if (s.sg < 0) _S.crossVectors(_F, _Pm); else _S.crossVectors(_Pm, _F); this.reach(s, _c.clone(), GRIPS[h.g], h.e, w); }
    else { const g = this.hand(s, h), c = this.mid(); if (h.world) c.copy(h.world).applyMatrix4(_im); else { const L = this.r.reach; c.x += h.at[0] * L; c.y += h.at[1] * L; c.z += h.at[2] * L; } this.reach(s, c, g, h.e, w); }
    this.grip(k, h.g, w);
  }
  mid() { return this.pos(this.r.sides.R.arm, V()).add(this.pos(this.r.sides.L.arm, _t)).multiplyScalar(.5); }
  grip(k, name, w) { if (!name) return; const s = this.r.sides[k]; for (const [n, q] of gripOf(this.r, s, name)) { const b = this.b[n]; if (w >= 1) b.quaternion.copy(q); else b.quaternion.slerp(q, w); } this.b[s.hand].updateMatrixWorld(true); }
  // changing from one pose to another: start from what was on screen and glide over (dur in seconds)
  glide(k, key, dt, dur) {
    const s = this.r.sides[k], L = k === 'R' ? [...this.r.spine, s.arm, s.fore, s.hand] : [s.arm, s.fore, s.hand], id = k + key; const st = this.gk[k] || (this.gk[k] = { id, x: 1, T: dur, from: {}, last: {} });
    if (st.id !== id) { st.id = id; st.T = dur; if (st.last[L[0]]) { st.x = 0; for (const n of L) (st.from[n] || (st.from[n] = Qn())).copy(st.last[n]); } }
    if (st.x < 1) { st.x = Math.min(1, st.x + dt / Math.max(.01, st.T)); const f = st.x * st.x * (3 - 2 * st.x); for (const n of L) this.b[n].quaternion.copy(_q1.copy(st.from[n]).slerp(this.b[n].quaternion, f)); }
    for (const n of L) (st.last[n] || (st.last[n] = Qn())).copy(this.b[n].quaternion); if (st.x < 1) this.b[L[0]].updateMatrixWorld(true);
  }
  // where a thing in the hand is, in the world. Bars: +z along the bar towards the thumb, -y towards the knuckles. gun: +z along the fingers, +y towards the thumb
  held(k, name, obj) {
    const s = this.r.sides[k], g = GRIPS[name], h = this.b[s.hand]; h.getWorldQuaternion(_q1); _q2.copy(_q1).multiply(s.KHi); const F = _F.set(1, 0, 0).applyQuaternion(_q2), S = _S.set(0, 1, 0).applyQuaternion(_q2), P = _Pm.set(0, 0, s.sg < 0 ? -1 : 1).applyQuaternion(_q2);
    h.getWorldPosition(_c); const u = this.m.getWorldScale(_t).x, off = seat(s, g, this.r.perM); _c.addScaledVector(F, off.x * u).addScaledVector(S, off.y * u).addScaledVector(P, off.z * u); obj.position.copy(_c);
    let z, y; if (name === 'gun') { z = F; y = S; } else { const a = (g.tilt || 0) * D2R; z = _w.copy(S).multiplyScalar(Math.cos(a)).addScaledVector(F, Math.sin(a)); y = _k.copy(S).multiplyScalar(Math.sin(a)).addScaledVector(F, -Math.cos(a)); }
    _x.crossVectors(y, z).normalize(); _y.copy(y); _z.copy(z); obj.quaternion.setFromRotationMatrix(_m.makeBasis(_x, _y, _z)); obj.scale.setScalar(1); return obj;
  }
  // the phone lies across the fingers, its screen out of the palm
  phone(k, obj) { const s = this.r.sides[k], h = this.b[s.hand]; h.getWorldQuaternion(_q1); _q2.copy(_q1).multiply(s.KHi); const F = _F.set(1, 0, 0).applyQuaternion(_q2), S = _S.set(0, 1, 0).applyQuaternion(_q2), P = _Pm.set(0, 0, s.sg < 0 ? -1 : 1).applyQuaternion(_q2), u = this.m.getWorldScale(_t).x;
    h.getWorldPosition(_c); _c.addScaledVector(F, s.lh * 1.1 * u).addScaledVector(S, (s.mid + s.lh * .1) * u).addScaledVector(P, (s.thick + .012 * this.r.perM) * u); obj.position.copy(_c); _z.copy(P); _y.copy(S).multiplyScalar(.7).addScaledVector(F, .71).normalize(); _x.crossVectors(_y, _z).normalize(); obj.quaternion.setFromRotationMatrix(_m.makeBasis(_x, _y, _z)); return obj; }
  // the other hand comes to a thing: pt in the world, fingers and palm in the thing's own directions
  join(k, obj, pt, f, p, g, e, w) { const s = this.r.sides[k]; if (w <= .01) return; _F.set(...f).applyQuaternion(obj.quaternion).applyQuaternion(_iq).normalize(); _Pm.set(...p).applyQuaternion(obj.quaternion).applyQuaternion(_iq); _Pm.addScaledVector(_F, -_Pm.dot(_F)).normalize(); if (s.sg < 0) _S.crossVectors(_F, _Pm); else _S.crossVectors(_Pm, _F);
    const t = V(...pt).applyQuaternion(obj.quaternion).add(obj.position).applyMatrix4(_im); this.reach(s, t, GRIPS[g], e, w); this.grip(k, g, w); }
  // the second hand on a bat: same bar, a hand's width further down
  joinBar(k, obj, d, g, w) { const s = this.r.sides[k], a = (GRIPS[g].tilt || 0) * D2R; if (w <= .01) return; _w.set(0, 0, 1).applyQuaternion(obj.quaternion).applyQuaternion(_iq); _k.set(0, -1, 0).applyQuaternion(obj.quaternion).applyQuaternion(_iq); _S.copy(_w).multiplyScalar(Math.cos(a)).addScaledVector(_k, -Math.sin(a)); _F.copy(_w).multiplyScalar(Math.sin(a)).addScaledVector(_k, Math.cos(a)); if (s.sg < 0) _Pm.crossVectors(_S, _F); else _Pm.crossVectors(_F, _S);
    const t = V(0, 0, -d).applyQuaternion(obj.quaternion).add(obj.position).applyMatrix4(_im); this.reach(s, t, GRIPS[g], [s.sg * .7, -.7, 0], w); this.grip(k, g, w); }
  // feet closer together: the capture stands like a cowboy
  stance(deg) { const a = deg * D2R; for (const [k, sg] of [['R', 1], ['L', -1]]) { this.turn(this.r.upleg[k], _ax.set(0, 0, 1), sg * a); this.turn(this.r.foot[k], _ax.set(0, 0, 1), -sg * a); } }
}

/* ---------- hands that talk ---------- */
// what somebody says picks the gesture: "I" puts a hand on the chest, "you" points an open hand, "no" shows a palm
const GEST = ['gOne', 'gOpen', 'gLeft', 'gPinch', 'gHip', 'gYou'], pick = a => a[Math.random() * a.length | 0];
export function gestureFor(txt) {
  if (typeof txt !== 'string') return pick(GEST);   // (a question on screen is a line without words)
  const t = ' ' + (txt || '').toLowerCase().replace(/[^a-z' ]/g, ' ') + ' ', ex = /!/.test(txt || '');
  if (/ (no|not|never|stop|nobody|nothing|do not) /.test(t)) return ex ? 'gNos' : pick(['gNo', 'gOne']); if (/ (who|why|what|how|where|maybe|do not know) /.test(t) && /\?/.test(txt || '')) return pick(['shrug', 'gOpen', 'gOne']);
  if (/ (i|me|my|mine|we|our) /.test(t) && Math.random() < .55) return 'gMe'; if (/ (you|your) /.test(t)) return ex ? 'gPoint' : 'gYou'; if (/ (there|that|this|look|here|him|her) /.test(t)) return pick(['gPoint', 'gYou']); return pick(GEST);
}
// a small state per person: which gesture now, and its beat. Returns { pose, bob } or null (hands at rest)
export class Chat { constructor() { this.t = .15; this.p = null; this.n = 0; this.ph = Math.random() * 6; }
  step(dt, on, txt) { this.ph += dt; if (typeof txt !== 'string') txt = undefined; if (!on) { this.p = null; this.t = .1; this.id = null; return null; } if (txt !== undefined && txt !== this.id) { this.id = txt; this.t = 0; this.n = 0; }
    if ((this.t -= dt) <= 0) { const rest = this.p && this.n > 0 && Math.random() < .3; this.p = rest ? null : this.n === 0 && txt ? gestureFor(txt) : pick(GEST); this.t = rest ? .5 + Math.random() * .8 : 1 + Math.random() * 1.5; this.n++; } return this.p; }
  bob() { return Math.sin(this.ph * 5.4) * .02 + Math.sin(this.ph * 3.1) * .018; } }
// a pose with a beat to it: the hands move a little while they talk
export function beat(P, b) { const m = h => h && h.at ? { ...h, at: [h.at[0], h.at[1] + b, h.at[2] + b * .7] } : h; return { ...P, R: m(P.R), L: m(P.L) }; }
