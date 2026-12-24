// Port Solana: things people hold. Each model is built round its grip (the origin sits in the closed hand), sized in world units (13.6 per metre).
// Bars: +z towards the tip, -y towards the knuckles (the side that hits or cuts). Guns: +z along the barrel, +y up.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const mat = (c, r, m) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m || 0 });
const M = { wood: mat('#b07a45', .48), tape: mat('#1d1e21', .92), grip: mat('#19191b', .82), steel: mat('#9aa1a9', .32, .85), dark: mat('#2b2f34', .42, .65), black: mat('#141517', .55, .25), red: mat('#a92f27', .45, .35), blade: mat('#d5dbe0', .18, .92), brass: mat('#b58a3c', .35, .8), hole: mat('#050505', 1) };
const V2 = (x, y) => new THREE.Vector2(x, y), V3 = (x, y, z) => new THREE.Vector3(x, y, z);
const box = (w, h, l, x, y, z) => new THREE.BoxGeometry(w, h, l).translate(x, y, z), cyl = (r0, r1, l, x, y, z, seg) => new THREE.CylinderGeometry(r0, r1, l, seg || 14).rotateX(Math.PI / 2).translate(x, y, z);
const lathe = (pts, seg) => new THREE.LatheGeometry(pts.map(([z, r]) => V2(r, z)), seg || 18).rotateX(Math.PI / 2);   // a turned shape along z
// a flat shape in the y-z plane with some thickness across x
function plate(pts, w, bevel) { const s = new THREE.Shape(); pts.forEach(([z, y], i) => i ? s.lineTo(z, y) : s.moveTo(z, y)); const g = new THREE.ExtrudeGeometry(s, { depth: w, bevelEnabled: !!bevel, bevelThickness: bevel || 0, bevelSize: bevel || 0, bevelSegments: 2 }); return g.translate(0, 0, -w / 2).rotateY(-Math.PI / 2); }
const one = L => { const n = L.map(g => g.index ? g.toNonIndexed() : g); return n.length > 1 ? mergeGeometries(n.map(g => { for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k); return g; })) : n[0]; };
function group(parts) { const g = new THREE.Group(); for (const [geo, m] of parts) { const o = new THREE.Mesh(Array.isArray(geo) ? one(geo) : geo, m); o.castShadow = true; g.add(o); } return g; }

const MAKE = {
  bat: () => group([[lathe([[-2.2, 0], [-2.18, .27], [-2.05, .33], [-1.93, .3], [-1.84, .215]]), M.wood], [lathe([[-1.86, .212], [1.5, .218], [1.52, .2]]), M.tape], [lathe([[1.5, .2], [3, .25], [4.6, .36], [6, .445], [8, .46], [8.45, .42], [8.62, .28], [8.66, 0]], 22), M.wood]]),
  crowbar: () => { const c = new THREE.CatmullRomCurve3([V3(0, 0, -1.9), V3(0, 0, 0), V3(0, 0, 4.4), V3(0, .18, 5.3), V3(0, .22, 5.9), V3(0, -.12, 6.35), V3(0, -.62, 6.3)]), t = new THREE.TubeGeometry(c, 44, .158, 6);
    return group([[t, M.red], [[plate([[6.12, -.55], [6.46, -.55], [6.3, -1.15], [6.2, -1.15]], .3), plate([[-1.85, .15], [-1.85, -.15], [-2.5, -.05], [-2.5, .05]], .34)], M.steel]]); },
  knife: () => group([[new THREE.CapsuleGeometry(.17, 1.72, 5, 14).rotateX(Math.PI / 2).scale(.8, 1.12, 1).translate(0, 0, .02), M.grip], [box(.26, .58, .12, 0, -.02, 1.0), M.dark], [[-.5, .02, .54].map(z => new THREE.CylinderGeometry(.045, .045, .285, 8).rotateZ(Math.PI / 2).translate(0, 0, z)), M.brass], [plate([[1.03, .21], [2.7, .2], [3.25, .06], [3.4, -.02], [3.1, -.15], [2.5, -.24], [1.03, -.24]], .03, .016), M.blade]]),
  pistol: () => group([[[box(.4, .4, 2.62, 0, .9, .72), box(.33, .07, .1, 0, 1.13, -.5), box(.07, .1, .1, 0, 1.14, 1.92)], M.dark], [[box(.36, .22, 2.3, 0, .6, .78), plate([[-.28, .56], [.3, .56], [.16, -.1], [.02, -.74], [-.52, -.68], [-.36, -.05]], .3, .03)], M.black], [new THREE.TorusGeometry(.26, .04, 6, 16).rotateY(Math.PI / 2).translate(0, .3, .6), M.black], [plate([[.5, .5], [.6, .5], [.64, .3], [.7, .2], [.6, .2], [.53, .32]], .08), M.dark], [cyl(.085, .085, .06, 0, .92, 2.03), M.hole], [box(.42, .16, .5, .005, .93, .35), M.steel]]),
  smg: () => group([[[box(.42, .62, 3.1, 0, .86, 1.05), cyl(.2, .2, 3.5, 0, 1.1, 1.1), box(.34, .3, .7, 0, .62, .4)], M.dark], [plate([[-.3, .52], [.26, .52], [.14, -.1], [.0, -.76], [-.5, -.7], [-.36, -.05]], .3, .03), M.black], [new THREE.TorusGeometry(.26, .04, 6, 16).rotateY(Math.PI / 2).translate(0, .3, .6), M.black], [plate([[.5, .5], [.6, .5], [.64, .3], [.7, .2], [.6, .2], [.53, .32]], .08), M.dark],
    [plate([[1.28, .56], [1.78, .56], [1.86, -.2], [2.04, -1.15], [1.62, -1.25], [1.36, -.3]], .24, .02), M.black], [[lathe([[2.55, .27], [2.6, .3], [3.75, .3], [3.85, .22]]).translate(0, .8, 0)], M.black], [[cyl(.09, .09, 1.1, 0, .92, 4.2), cyl(.13, .13, .35, 0, .92, 4.62)], M.steel], [cyl(.06, .06, .05, 0, .92, 4.81), M.hole],
    [[box(.06, .08, 2.1, .16, .98, -1.45), box(.06, .08, 2.1, -.16, .98, -1.45), box(.36, 1.05, .16, 0, .72, -2.5)], M.black], [[new THREE.TorusGeometry(.13, .035, 6, 14).translate(0, 1.42, 3.6), cyl(.11, .11, .3, 0, 1.4, -.3), box(.09, .26, .09, 0, 1.2, 3.6), box(.1, .2, .16, 0, 1.28, -.3)], M.black]]),
};
// where the bullet leaves, where the second hand goes: [place, fingers, palm, grip], all in the gun's own directions
export const MUZZLE = { pistol: [0, .92, 2.1], smg: [0, .92, 4.9] };
export const SECOND = { pistol: { at: [.2, -.16, .2], f: [-.62, .1, .74], p: [-.86, 0, -.5], g: 'support', e: [.75, -.65, 0] }, smg: { at: [0, .8, 3.1], f: [-.9, .05, .42], p: [.2, 1, 0], g: 'fore', e: [.55, -.8, .1] } };
export function makeArm(id) { const f = MAKE[id]; if (!f) return null; const g = f(); g.visible = false; return g; }

// a phone: dark case with its camera on the back, the lit screen on +z
let PH = null;
export function makePhone() {
  if (!PH) { const c = document.createElement('canvas'); c.width = 64; c.height = 128; const x = c.getContext('2d'), g = x.createLinearGradient(0, 0, 30, 128); g.addColorStop(0, '#bfe6ff'); g.addColorStop(1, '#7fb4ff'); x.fillStyle = g; x.fillRect(0, 0, 64, 128); x.fillStyle = 'rgba(255,255,255,.85)'; for (const [a, b, w] of [[6, 16, 34], [22, 34, 36], [6, 52, 26], [14, 70, 44], [6, 88, 40]]) x.fillRect(a, b, w, 11); x.fillStyle = '#eef6ff'; x.fillRect(5, 110, 54, 11);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; const s = new THREE.Shape(), w = .48, h = .99, r = .13; s.moveTo(-w + r, -h); s.lineTo(w - r, -h); s.quadraticCurveTo(w, -h, w, -h + r); s.lineTo(w, h - r); s.quadraticCurveTo(w, h, w - r, h); s.lineTo(-w + r, h); s.quadraticCurveTo(-w, h, -w, h - r); s.lineTo(-w, -h + r); s.quadraticCurveTo(-w, -h, -w + r, -h);
    PH = { c: new THREE.ExtrudeGeometry(s, { depth: .09, bevelEnabled: true, bevelThickness: .015, bevelSize: .015, bevelSegments: 1, curveSegments: 5 }).translate(0, 0, -.045), s: new THREE.PlaneGeometry(.87, 1.87).translate(0, 0, .062), l: box(.3, .42, .05, .24, .68, -.075), m: mat('#17191d', .35, .4), sm: new THREE.MeshBasicMaterial({ map: t, toneMapped: false }), lm: mat('#0b0c0e', .15, .5) }; }
  const g = new THREE.Group(); g.add(new THREE.Mesh(PH.c, PH.m), new THREE.Mesh(PH.s, PH.sm), new THREE.Mesh(PH.l, PH.lm)); g.visible = false; return g;
}
