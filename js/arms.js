// Port Solana: hand-held equipment models. Each model points along +Z from the grip (origin), sized in world units (13.6 per metre).
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const mat = (c, r, m) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m || 0 });
const M = { wood: mat('#9a6a3c', .6), grip: mat('#1c1c1f', .8), steel: mat('#8a9098', .35, .8), dark: mat('#23262b', .45, .6), red: mat('#b3352d', .5, .3), blade: mat('#cfd6dc', .2, .9) };
const cyl = (r0, r1, l, z, seg) => new THREE.CylinderGeometry(r0, r1, l, seg || 10).rotateX(Math.PI / 2).translate(0, 0, z);
const box = (w, h, l, x, y, z) => new THREE.BoxGeometry(w, h, l).translate(x, y, z);
function group(parts) { const g = new THREE.Group(); for (const [geo, m] of parts) { const o = new THREE.Mesh(geo, m); o.castShadow = true; g.add(o); } return g; }

const MAKE = {
  bat: () => group([[cyl(.26, .62, 10.5, 3.9, 12), M.wood], [cyl(.3, .3, 1.6, -.6), M.grip]]),
  crowbar: () => group([[cyl(.2, .2, 8, 3.2, 8), M.red], [new THREE.TorusGeometry(.75, .2, 6, 10, Math.PI).rotateY(Math.PI / 2).translate(0, .75, 7.2), M.red], [cyl(.22, .22, .2, -.7, 8), M.steel]]),
  knife: () => group([[box(.32, .5, 1.6, 0, 0, -.2), M.grip], [mergeGeometries([box(.08, .55, 2.4, 0, .05, 1.8), box(.08, .25, .6, 0, .18, 3.2)]), M.blade]]),
  pistol: () => group([[box(.42, .62, 2.5, 0, .55, .85), M.dark], [box(.38, 1.25, .55, 0, -.2, -.05), M.grip], [box(.3, .25, .35, 0, .05, .45), M.dark]]),
  smg: () => group([[box(.5, .85, 3.6, 0, .55, 1.1), M.dark], [box(.42, 1.3, .55, 0, -.25, .05), M.grip], [box(.36, 1.7, .5, 0, -.45, 1.5), M.dark], [cyl(.18, .18, 1.6, 3.6), M.steel], [box(.3, .4, 1.6, 0, .5, -1.4), M.dark]]),
};
export function makeArm(id) { const f = MAKE[id]; if (!f) return null; const g = f(); g.visible = false; return g; }
