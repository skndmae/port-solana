// A real mirror: whatever stands in front of it is drawn once more from behind the glass. Only while you can see the glass, once per
// frame, and not at all on low graphics (there it only shows a soft shine).
import * as THREE from 'three';
import { camera, renderer, scene, GQ, roomEnv } from './gfx.js';

const V = () => new THREE.Vector3(), all = []; let busy = false;
export function mirror(w, h, x, y, z, yaw, col = 0xe4ece6) {
  const rt = new THREE.WebGLRenderTarget(16, 16, { type: THREE.HalfFloatType }), cam = new THREE.PerspectiveCamera(), M = new THREE.Matrix4(), plane = new THREE.Plane(), clip = new THREE.Vector4(), q = new THREE.Vector4(), n = V(), at = V(), c = V(), v = V(), look = V(), tgt = V(), R = new THREE.Matrix4();
  const dull = new THREE.MeshStandardMaterial({ color: 0xfbe6cc, roughness: .04, metalness: .95, envMap: roomEnv(), envMapIntensity: .95 });
  const real = new THREE.ShaderMaterial({ uniforms: { uT: { value: rt.texture }, uM: { value: M }, uC: { value: new THREE.Color(col) } },
    vertexShader: 'uniform mat4 uM; varying vec4 vP; void main() { vP = uM * vec4(position, 1.0); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'uniform sampler2D uT; uniform vec3 uC; varying vec4 vP; void main() { gl_FragColor = vec4(texture2DProj(uT, vP).rgb * uC, 1.0);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}' });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), dull); m.position.set(x, y, z); m.rotation.y = yaw; m.name = 'mirror';
  m.userData.due = false; all.push(m);
  m.userData.tick = () => { const on = GQ.level !== 'low', k = GQ.level === 'high' ? 1 : .6; m.material = on ? real : dull; m.userData.due = on; const s = renderer.getSize(new THREE.Vector2()), W = Math.min(1280, Math.round(s.x * k)), H = Math.min(1280, Math.round(s.y * k)); if (on && (rt.width !== W || rt.height !== H)) rt.setSize(W, H); };
  m.onBeforeRender = (r, sc, cm) => {
    if (busy || !m.userData.due || cm !== camera) return; m.userData.due = false;
    at.setFromMatrixPosition(m.matrixWorld); c.setFromMatrixPosition(camera.matrixWorld); R.extractRotation(m.matrixWorld); n.set(0, 0, 1).applyMatrix4(R); v.subVectors(at, c); if (v.dot(n) > 0) return;   // you are behind it
    // the camera, turned round the glass
    v.reflect(n).negate().add(at); R.extractRotation(camera.matrixWorld); look.set(0, 0, -1).applyMatrix4(R).add(c); tgt.subVectors(at, look).reflect(n).negate().add(at);
    cam.position.copy(v); cam.up.set(0, 1, 0).applyMatrix4(R).reflect(n); cam.lookAt(tgt); cam.far = camera.far; cam.updateMatrixWorld(); cam.projectionMatrix.copy(camera.projectionMatrix);
    M.set(.5, 0, 0, .5, 0, .5, 0, .5, 0, 0, .5, .5, 0, 0, 0, 1).multiply(cam.projectionMatrix).multiply(cam.matrixWorldInverse).multiply(m.matrixWorld);
    // nothing behind the glass may come into the picture: the near side of the view is the glass itself
    plane.setFromNormalAndCoplanarPoint(n, at).applyMatrix4(cam.matrixWorldInverse); clip.set(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant); const P = cam.projectionMatrix.elements;
    q.set((Math.sign(clip.x) + P[8]) / P[0], (Math.sign(clip.y) + P[9]) / P[5], -1, (1 + P[10]) / P[14]); clip.multiplyScalar(2 / clip.dot(q)); P[2] = clip.x; P[6] = clip.y; P[10] = clip.z + 1 - .003; P[14] = clip.w;
    const old = r.getRenderTarget(), sh = r.shadowMap.needsUpdate; busy = true; m.visible = false; r.shadowMap.needsUpdate = false; r.setRenderTarget(rt); r.state.buffers.depth.setMask(true); r.clear(); r.render(scene, cam); r.setRenderTarget(old); r.shadowMap.needsUpdate = sh; m.visible = true; busy = false;
  };
  return m;
}
