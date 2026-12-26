// The Dortmunder U, built by hand on its official outline: the cellar tower of the Union brewery from 1926/27. Dark brick with
// small windows in light frames, a crown of grey concrete 47 metres up with eight or nine tall openings to a side and the
// moving pictures behind them (pigeons, beer, fish: Dortmund), a smaller storey on top of that, and on the very top four golden
// U's back to back round a black steel core, 70 metres above the street. Its roof is a place you can stand on (room "uroof").
import * as THREE from 'three';
import { scene, camera, canvasTex, mergeGeometries, snowFx, glowTex, REFL, tint } from './gfx.js';
import { G } from './core.js';
import { BLD, K, HK, KERB, inBuilding } from './city.js';
import { addRoom, flat } from './rooms.js';
import { farShow, farHide } from './faraway.js';

const TAU = Math.PI * 2, hex = h => { const c = new THREE.Color(h); return [c.r, c.g, c.b]; };
let sd = 27; const sr = () => { sd = sd + 0x6D2B79F5 | 0; let t = Math.imul(sd ^ sd >>> 15, 1 | sd); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const H = m => KERB + m * HK, coarse = matchMedia('(pointer: coarse)').matches;
export const UT = { on: false, uni: { uT: { value: 0 }, uB: { value: 1 }, uM: { value: -1 }, uAd: { value: null }, uThru: { value: 0 } } };
// everybody in Dortmund knows where the U is: at night its letter and its screens shine through the haze
const THRU = '#ifdef USE_FOG\n gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, smoothstep(fogNear, fogFar, vFogDepth) * (1.0 - uThru));\n#endif';
const shine = m => { m.onBeforeCompile = sh => { sh.uniforms.uThru = UT.uni.uThru; sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uThru;').replace('#include <fog_fragment>', THRU); }; m.customProgramCacheKey = () => 'u-shine'; return m; };
const all = BLD.find(b => /Dortmunder U/.test(b.name)), part = (lo, hi) => all && BLD.find(b => b !== all && b.kind === 0 && b.top > lo * HK && b.top < hi * HK && inBuilding(all, b.cx, b.cy));
const LETTER = part(68, 72), ATTIC = part(55, 57), MAIN = part(46, 48), NORTH = part(42, 44);
let uMat = null, attic = null, cream = null, brick = null, glassM = null;

if (all && LETTER && ATTIC && MAIN && NORTH) {
  UT.on = true; for (const b of [LETTER, ATTIC, MAIN, NORTH]) b.art = b.artU = 1; UT.x = MAIN.cx; UT.y = MAIN.cy; UT.cx = ATTIC.cx; UT.cy = ATTIC.cy;
  const root = new THREE.Group(); root.name = 'Dortmunder U';
  // the walls of an outline: for every edge its length, its direction and the way out
  const edges = r => { const n = r.length / 2, o = []; let A = 0; for (let i = 0; i < n; i++) { const j = (i + 1) % n; A += r[i * 2] * r[j * 2 + 1] - r[j * 2] * r[i * 2 + 1]; } for (let i = 0; i < n; i++) { const j = (i + 1) % n, x0 = r[i * 2], y0 = r[i * 2 + 1], dx = r[j * 2] - x0, dy = r[j * 2 + 1] - y0, l = Math.hypot(dx, dy), s = A > 0 ? 1 : -1; o.push({ x: x0, y: y0, l, tx: dx / l, ty: dy / l, nx: dy / l * s, ny: -dx / l * s }); } return o; };
  const C = [], CA = [], S = [], put = (L, g, col) => { g = g.index ? g.toNonIndexed() : g; g.deleteAttribute('uv'); L.push(tint(g, hex(col))); return g; };
  // a block on a wall: from a to b along it, from h0 to h1 metres up, d0 to d1 out of it (all but the heights in units)
  const slab = (L, e, a, b, h0, h1, d0, d1, col) => { const g = new THREE.BoxGeometry(b - a, (h1 - h0) * HK, d1 - d0); g.rotateY(-Math.atan2(e.ty, e.tx)); const m = (a + b) / 2, d = (d0 + d1) / 2; g.translate(e.x + e.tx * m + e.nx * d, H((h0 + h1) / 2), e.y + e.ty * m + e.ny * d); return put(L, g, col); };
  const quad = (o, e, a, b, h0, h1, d, u0, u1, v0, v1) => { const p = (s, h) => [e.x + e.tx * s + e.nx * d, H(h), e.y + e.ty * s + e.ny * d], A = p(a, h0), B = p(b, h0), D = p(b, h1), E = p(a, h1), f = (e.tx * e.ny - e.ty * e.nx) < 0; const T = f ? [[A, u0, v0], [D, u1, v1], [B, u1, v0], [A, u0, v0], [E, u0, v1], [D, u1, v1]] : [[A, u0, v0], [B, u1, v0], [D, u1, v1], [A, u0, v0], [D, u1, v1], [E, u0, v1]]; for (const [q, u, v] of T) { o.p.push(...q); o.u.push(u, v); o.n.push(e.nx, 0, e.ny); } };
  const geo = o => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(o.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(o.n, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(o.u, 2)); return g; }, bag = () => ({ p: [], u: [], n: [] });

  /* brick with one small window to every 4.1 metres and every storey: four by four of them on one picture */
  const N = coarse ? 128 : 256, wins = []; for (let i = 0; i < 16; i++) wins.push(sr() < .34 ? (sr() < .7 ? '#ffd08a' : '#cfe0ff') : null);
  const wall = (c, lit) => { const s = N / 256; c.save(); c.scale(s, s); c.fillStyle = lit ? '#000' : '#5a3c33'; c.fillRect(0, 0, 1024, 1024); if (!lit) for (let j = 0; j < 188; j++) for (let i = -1; i < 66; i++) { const v = sr(); c.fillStyle = `rgb(${86 + v * 38 | 0},${56 + v * 24 | 0},${47 + v * 20 | 0})`; c.fillRect(i * 16 + (j % 2 ? 8 : 0), j * 5.45, 14.6, 4.3); }
    for (let k = 0; k < 16; k++) { const x = (k % 4) * 256 + 128, y = (k / 4 | 0) * 256 + 136; if (!lit) { c.fillStyle = '#46302a'; c.fillRect(x - 62, y - 100, 124, 24); c.fillStyle = '#6d4a3e'; for (let i = 0; i < 16; i++) c.fillRect(x - 61 + i * 7.8, y - 99, 6, 22); c.fillStyle = '#a9aaa2'; c.fillRect(x - 58, y - 74, 116, 148); c.fillStyle = '#8b8c85'; c.fillRect(x - 58, y + 66, 116, 8); c.fillRect(x - 38, y - 52, 76, 104); c.fillStyle = '#22303c'; c.fillRect(x - 30, y - 44, 60, 88); c.fillStyle = 'rgba(150,185,210,.35)'; c.beginPath(); c.moveTo(x - 30, y - 10); c.lineTo(x + 30, y - 44); c.lineTo(x + 30, y - 20); c.lineTo(x - 30, y + 20); c.fill(); c.fillStyle = '#5b5f60'; c.fillRect(x - 30, y - 6, 60, 4); } else if (wins[k]) { c.fillStyle = wins[k]; c.fillRect(x - 28, y - 42, 56, 84); c.fillStyle = 'rgba(0,0,0,.5)'; c.fillRect(x - 28, y - 6, 56, 4); } } c.restore(); };
  const tx = lit => { const t = canvasTex(N * 4, N * 4, c => wall(c, lit)); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; return t; };
  brick = new THREE.MeshStandardMaterial({ map: tx(0), emissiveMap: tx(1), emissive: 0xffffff, emissiveIntensity: 0, roughness: .9 });
  const W = bag(), side = (E, h0, h1) => { for (const e of E) { const n = Math.max(1, Math.round(e.l / (4.1 * K))), m = Math.max(1, Math.round((h1 - h0) / 3.9)), o = (sr() * 4 | 0); if (e.l < 26) { quad(W, e, 0, e.l, h0, h1, 0, .02, .1, 0, m / 4); continue; } quad(W, e, 0, e.l, h0, h1, 0, o / 4, (o + n) / 4, 0, m / 4); } };
  const EM = edges(MAIN.ring), EN = edges(NORTH.ring), EA = edges(ATTIC.ring); side(EM, 0, 35.4); side(EN, 0, 43);
  const ST = '#6c6e69', S2 = '#777973', S3 = '#5c5e5a';
  // the plinth, and pilasters on the rear part that stand up over its edge like battlements
  for (const e of [...EM, ...EN]) slab(C, e, -.6, e.l + .6, 0, 1.6, -2, 1.4, '#6f6a62');
  for (const e of EN) { const n = Math.max(1, Math.round(e.l / (4.1 * K))); slab(C, e, -1, e.l + 1, 42.4, 43.2, -5, 2.6, ST); if (e.l < 60) continue; for (let i = 0; i <= n; i++) slab(C, e, i * e.l / n - 5, i * e.l / n + 5, 7.6, 44.1, -3, 4.2, '#4f362e'); }

  /* the crown: heavy concrete frames, one inside the other, and the screens behind them */
  const LED = bag(), crown = (E, h0, h1, wide, post, lo, hi, C) => { for (const e of E) { const n = Math.max(2, Math.round(e.l / (wide * K))), b = e.l / n, p = post * K / 2;
      slab(C, e, -11, e.l + 11, h0, h0 + .55, -4, 11, S3); slab(C, e, -8, e.l + 8, h0 + .55, h0 + 1.05, -4, 8, ST); slab(C, e, -5.5, e.l + 5.5, h0 + 1.05, lo - .35, -4, 5.5, S2);
      slab(C, e, -5.5, e.l + 5.5, hi + .35, h1 - .75, -4, 5.5, S2); slab(C, e, -8.5, e.l + 8.5, h1 - .75, h1 - .3, -4, 8.5, ST); slab(C, e, -10.5, e.l + 10.5, h1 - .3, h1 + .1, -10, 10.5, S3);
      for (let i = 0; i <= n; i++) { const a = Math.max(i * b - p, -5.5), z = Math.min(i * b + p, e.l + 5.5); slab(C, e, a, z, lo - .35, hi + .35, -8, 5.5, S2); slab(C, e, (a + z) / 2 - p * .42, (a + z) / 2 + p * .42, lo - .35, hi + .35, 5, 7.4, ST); }
      for (let i = 0; i < n; i++) { const a = i * b + p, z = (i + 1) * b - p; for (const [w, d] of [[1.5, 4], [3, 2.2]]) { slab(C, e, a, a + w, lo, hi, -8, d, w > 2 ? S3 : ST); slab(C, e, z - w, z, lo, hi, -8, d, w > 2 ? S3 : ST); slab(C, e, a, z, hi - w / HK, hi + .36, -8, d, w > 2 ? S3 : ST); slab(C, e, a, z, lo - .36, lo + w / HK, -8, d, w > 2 ? S3 : ST); } }
      quad(LED, e, 0, e.l, lo - .2, hi + .2, -4.4, 0, n, 0, 1); } };
  crown(EM, 35.2, 46.95, 4, .84, 37.4, 45.7, C); crown(EA, 47, 56, 3.5, .72, 49, 53.9, CA);
  // what Sabine Voss shows on it in December
  UT.uni.uAd.value = canvasTex(coarse ? 1024 : 2048, 128, (x, w = coarse ? 1024 : 2048) => { const g = x.createLinearGradient(0, 0, 0, 128); g.addColorStop(0, '#0f2a44'); g.addColorStop(.62, '#1f6f78'); g.addColorStop(.63, '#2fb3ab'); g.addColorStop(1, '#0f4a5a'); x.fillStyle = g; x.fillRect(0, 0, w, 128); x.scale(w / 2048, 1); x.fillStyle = '#ffe9b8'; x.textAlign = 'center'; x.font = '900 86px Outfit,Arial'; for (const [t, u] of [['SOLANA BAY', 360], ['DORTMUND BY THE SEA', 1390]]) x.fillText(t, u, 92, 900); x.fillStyle = '#f4d58a'; for (const u of [770, 1960]) { x.beginPath(); x.arc(u, 74, 34, Math.PI, 0); x.fill(); } }); UT.uni.uAd.value.wrapS = THREE.RepeatWrapping;
  const uni = UT.uni, ledM = new THREE.ShaderMaterial({ fog: true, uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), ...uni }, vertexShader: '#include <fog_pars_vertex>\nvarying vec2 vUv;void main(){vUv=uv;vec4 mvPosition=modelViewMatrix*vec4(position,1.0);gl_Position=projectionMatrix*mvPosition;\n#include <fog_vertex>\n}', fragmentShader: `#include <fog_pars_fragment>
uniform float uT,uB,uM,uThru;uniform sampler2D uAd;varying vec2 vUv;
float h1(float n){return fract(sin(n*127.1)*43758.5453);}float h2(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float el(vec2 p,vec2 c,vec2 r){return length((p-c)/r)-1.;}
float seg(vec2 p,vec2 a,vec2 b){vec2 q=p-a,d=b-a;return length(q-d*clamp(dot(q,d)/dot(d,d),0.,1.));}
// a pigeon as tall as two storeys, in every bay another one, nodding and looking round
vec3 pigeons(vec2 p,float id){float t=uT*1.15+h1(id)*7.,s=h1(id+3.)>.5?1.:-1.;vec2 q=vec2(p.x*s,p.y);float st=floor(t),f=smoothstep(0.,.22,fract(t)),bob=mix(h1(st+id)-.5,h1(st+1.+id)-.5,f)*.5,flap=smoothstep(.86,.9,h1(floor(uT*.4)+id*9.));
 vec3 c=mix(vec3(.50,.68,.88),vec3(.16,.36,.70),p.y/8.);c=mix(c,vec3(.86,.9,.95),smoothstep(.35,.9,sin(p.x*.35+id*1.4+uT*.12)*sin(p.y*.8+uT*.07))*.6);
 if(p.y<.95)c=vec3(.62,.05,.08);
 float legs=min(seg(q,vec2(-.18,1.9),vec2(-.22,.95)),seg(q,vec2(.28,1.9),vec2(.32,.95)));if(legs<.09)c=vec3(.86,.36,.34);
 vec2 b=q-vec2(-.05,3.1);b=vec2(b.x*.93-b.y*.36,b.x*.36+b.y*.93);float body=length(b/vec2(.92,1.62))-1.,tail=el(q,vec2(-.75,1.75),vec2(.42,.95)),neck=el(q,vec2(.42+bob*.4,4.75),vec2(.55,1.1)),head=length(q-vec2(.62+bob,5.85))-.56;
 vec3 g=mix(vec3(.44,.47,.53),vec3(.70,.73,.78),clamp((q.y-2.)*.35+q.x*.3,0.,1.));
 if(tail<0.)c=vec3(.30,.32,.37);if(body<0.){c=g;float w=el(q,vec2(-.3,3.05),vec2(.62,1.35));if(w<0.){c=vec3(.60,.63,.69);if(abs(q.y-2.55+q.x*.3)<.12||abs(q.y-2.1+q.x*.3)<.12)c=vec3(.13,.14,.18);}}
 if(neck<0.)c=mix(vec3(.12,.50,.36),vec3(.50,.22,.52),smoothstep(-.35,.35,sin(q.y*5.+q.x*4.+uT)));if(head<0.)c=vec3(.42,.46,.54);
 if(seg(q,vec2(1.05+bob,5.78),vec2(1.42+bob,5.6))<.1)c=vec3(.93,.86,.74);float e=length(q-vec2(.78+bob,5.98));if(e<.17)c=vec3(.98,.5,.1);if(e<.085)c=vec3(.03);
 if(flap>0.){float w=sin(uT*17.+id),a=el(q,vec2(-.75,4.1+w*.9),vec2(1.15,.36+.3*abs(w)));if(a<0.)c=mix(vec3(.74,.77,.82),vec3(.2,.21,.26),smoothstep(-.8,.1,a));}
 return c;}
// a very full glass
vec3 beer(vec2 p){float top=6.6+.22*sin(p.x*.8+uT*.9)+.12*sin(p.x*2.1-uT*1.3);vec3 c=mix(vec3(.72,.30,.02),vec3(1.,.72,.13),p.y/7.);for(int k=0;k<3;k++){float s=.5+float(k)*.32;vec2 g=vec2(p.x/s,(p.y-uT*(.9+float(k)*.5))/s),i=floor(g),f=fract(g)-.5;float r=h2(i+float(k)*7.);if(r>.55){vec2 o=vec2(r-.75,h2(i.yx)-.5)*.6;float d=length(f-o),R=.08+.14*h2(i+3.);c+=vec3(1.,.9,.5)*(smoothstep(R,R-.05,d)-smoothstep(R-.05,R-.12,d))*.8;}}
 if(p.y>top){float n=h2(floor(p*5.));c=mix(vec3(1.,.96,.86),vec3(.9,.82,.66),n*.6);}return c;}
vec3 fish(vec2 p){vec3 c=mix(vec3(.0,.10,.22),vec3(.05,.45,.60),p.y/8.);c+=vec3(.2,.5,.5)*pow(max(0.,sin(p.x*.9+uT*.5+sin(p.y*.7-uT))),6.)*.35*p.y/8.;for(int k=0;k<7;k++){float f=float(k),d=h1(f)>.5?1.:-1.,v=.9+h1(f+2.)*1.6,L=46.,x=mod(p.x*d-uT*v-f*7.3,L)-L*.5,y=p.y-(1.2+h1(f+5.)*5.6)-.35*sin(uT*.8+f);float z=.6+h1(f+8.)*.7;vec2 q=vec2(x,y)/z;float bd=el(q,vec2(0.),vec2(1.35,.62)),tl=max(abs(q.y)-(-q.x-1.05)*.75,abs(q.x+1.5)-.45);q.y+=.12*sin(uT*7.+f)*smoothstep(0.,-1.6,q.x);vec3 a=h1(f+4.)>.5?vec3(1.,.5,.1):vec3(1.,.85,.2);if(bd<0.||tl<0.){c=mix(a,vec3(1.),step(.72,sin(q.x*7.+1.)));if(length(q-vec2(.85,.15))<.12)c=vec3(.02);}}return c;}
vec3 waves(vec2 p){float t=uT*.25;return .5+.5*cos(6.2832*(vec3(0.,.33,.67)+p.x*.03+t+sin(p.y*.6+t*3.)*.25));}
void main(){float id=floor(vUv.x);vec2 p=vec2(vUv.x*4.,vUv.y*8.),b=vec2((fract(vUv.x)-.5)*4.,p.y);float m=uM>=0.?uM:mod(floor(uT/16.),4.),k=fract(uT/16.)*16.;vec3 c;
 if(m<.5)c=pigeons(b,id);else if(m<1.5)c=beer(p);else if(m<2.5)c=fish(p);else if(m<3.5)c=waves(p);else c=texture2D(uAd,vec2(fract(uT*.012-vUv.x/12.),vUv.y)).rgb;
 if(uM<0.)c*=smoothstep(0.,.5,k)*smoothstep(16.,15.4,k);
 vec2 g=vUv*vec2(64.,128.),w=fwidth(g);float fine=clamp(1.5-2.2*max(w.x,w.y),0.,1.),px=length((fract(g)-.5)*vec2(1.,1.));c*=mix(1.,smoothstep(.62,.28,px)*1.5,fine*.75)*uB;gl_FragColor=vec4(c,1.);
${THRU}
}` });
  const add = (g, m, sh = true) => { const o = new THREE.Mesh(Array.isArray(g) ? mergeGeometries(g) : g, m); o.castShadow = sh; o.receiveShadow = true; root.add(o); return o; };
  add(geo(W), brick); const conc = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .92 }); add(geo(LED), ledM, false);
  // dark behind the screens, so that you never look into an empty shell
  { const D = bag(); for (const e of EM) quad(D, e, 0, e.l, 35, 47, -9, 0, 1, 0, 1); for (const e of EA) quad(D, e, 0, e.l, 47, 56, -9, 0, 1, 0, 1); add(geo(D), new THREE.MeshBasicMaterial({ color: 0x08090b }), false); }

  /* roofs: planks on the terrace (47 m), felt on the others */
  const plan = (r, h, m, hole) => { const s = new THREE.Shape(); for (let i = 0; i < r.length; i += 2) i ? s.lineTo(r[i], -r[i + 1]) : s.moveTo(r[0], -r[1]); if (hole) { const p = new THREE.Path(); for (let i = 0; i < hole.length; i += 2) i ? p.lineTo(hole[i], -hole[i + 1]) : p.moveTo(hole[0], -hole[1]); s.holes.push(p); } const g = new THREE.ShapeGeometry(s); g.rotateX(-Math.PI / 2); g.translate(0, H(h), 0); const p = g.attributes.position, u = g.attributes.uv; for (let i = 0; i < p.count; i++) u.setXY(i, p.getX(i) / 60, p.getZ(i) / 60); return add(g, m, false); };
  const wood = canvasTex(256, 256, c => { for (let i = 0; i < 8; i++) { const v = 128 + sr() * 36; c.fillStyle = `rgb(${v},${v * .84 | 0},${v * .7 | 0})`; c.fillRect(0, i * 32, 256, 32); for (let q = 0; q < 14; q++) { c.fillStyle = `rgba(50,36,26,${.05 + sr() * .1})`; c.fillRect(sr() * 200, i * 32 + sr() * 30, 40 + sr() * 100, 1); } c.fillStyle = 'rgba(20,14,12,.8)'; c.fillRect(0, i * 32, 256, 2); } }); wood.wrapS = wood.wrapT = THREE.RepeatWrapping; wood.anisotropy = 8;
  const deckM = new THREE.MeshStandardMaterial({ map: wood, roughness: .88 }), felt = new THREE.MeshStandardMaterial({ color: 0x55585a, roughness: .95 }); snowFx(deckM, 'plain'); snowFx(felt, 'plain'); plan(MAIN.ring, 47, deckM, ATTIC.ring); plan(NORTH.ring, 42.9, felt); plan(ATTIC.ring, 56, felt);
  for (const e of [EN[5], EN[6]]) if (e) for (let i = 0; i < 3; i++) { const m = e.l * (i + .8) / 3.6, x = e.x + e.tx * m - e.nx * 60, y = e.y + e.ty * m - e.ny * 60, g = new THREE.BoxGeometry(34, 2.2 * HK, 24); g.rotateY(-Math.atan2(e.ty, e.tx)); g.translate(x, H(44), y); put(C, g, '#a6a9a8'); }

  /* the letter: four of them, cream coloured panes that glow at night, golden edges, black steel between */
  { const cx = LETTER.cx, cy = LETTER.cy, tilt = Math.atan2(EA[1].ty, EA[1].tx), R = 3.05, w = 1.9, h = 11.6, foot = 57.7, sh = new THREE.Shape(), P = [], F = [], L = []; sh.moveTo(-R, h); sh.lineTo(-R, R); sh.absarc(0, R, R, Math.PI, TAU, false); sh.lineTo(R, h); sh.lineTo(R - w, h); sh.lineTo(R - w, R); sh.absarc(0, R, R - w, TAU, Math.PI, true); sh.lineTo(-R + w, h); sh.closePath();
    const ex = new THREE.ExtrudeGeometry(sh, { depth: 1.15, bevelEnabled: true, bevelThickness: .1, bevelSize: .1, bevelSegments: 1, curveSegments: 14 }), fr = new THREE.ShapeGeometry(sh, 14); fr.translate(0, 0, 1.27); const line = (x, y, l, a) => { const g = new THREE.BoxGeometry(l, .06, .05); g.rotateZ(a); g.translate(x, y, 1.29); return g; }, LN = []; for (const s of [-1, 1]) for (let y = R + .1; y < h - .5; y += 2.05) LN.push(line(s * (R - w / 2), y, w, 0)); for (const a of [-2.2, -1.57, -.94]) LN.push(line(Math.cos(a) * (R - w / 2), R + Math.sin(a) * (R - w / 2), w, a));
    for (let k = 0; k < 4; k++) { const set = (g, L2) => { g = g.clone(); g.translate(0, 0, 2.85); g.scale(K, HK, K); g.rotateY(k * Math.PI / 2 - tilt); g.translate(cx, H(foot), cy); L2.push(g); }; set(ex, P); set(fr, F); for (const g of LN) set(g, L); }
    uMat = shine(new THREE.MeshStandardMaterial({ color: 0xf2b83a, metalness: .85, roughness: .3, emissive: 0xff9a1c, emissiveIntensity: 0 })); REFL.add(uMat); cream = shine(new THREE.MeshStandardMaterial({ color: 0xf1e8cf, roughness: .45, emissive: 0xffb43c, emissiveIntensity: 0, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -8 })); add(P, uMat); add(F, cream, false); add(L, new THREE.MeshStandardMaterial({ color: 0x7a6a48, roughness: .5, metalness: .5, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -24 }), false);
    const bx = (x, y, z, a, b, c, col) => { const g = new THREE.BoxGeometry(a, b, c); g.translate(x, y, z); g.scale(K, HK, K); g.rotateY(-tilt); g.translate(cx, H(56), cy); put(S, g, col); }; bx(0, 4.6, 0, 2.7, 9.2, 2.7, '#15181b'); bx(0, .5, 0, 7.4, .5, 7.4, '#23272b'); for (const a of [-3, 3]) for (const b of [-3, 3]) bx(a, 1.4, b, .4, 2.8, .4, '#1c2024'); for (const a of [-3, 3]) { bx(a, 2.6, 0, .35, .35, 6.4, '#1c2024'); bx(0, 2.6, a, 6.4, .35, .35, '#1c2024'); } }

  /* the way in, on the forecourt: a tall glass front, and a strip of light all the way up */
  { const e = EN.reduce((b, q) => { const mx = q.x + q.tx * q.l / 2, d = q.l > 90 ? mx : 1e9; return d < b.d ? { d, e: q } : b; }, { d: 1e9 }).e, m = e.l / 2; slab(C, e, m - 48, m + 48, 0, 8.4, -4, 6, '#3a3d40'); const g = bag(); quad(g, e, m - 44, m + 44, .1, 7.6, 6.3, 0, 1, 0, 1); quad(g, e, m - 13, m + 13, 9, 41, 1, 0, 1, 0, 1);
    glassM = new THREE.MeshStandardMaterial({ map: canvasTex(256, 256, c => { const q = c.createLinearGradient(0, 0, 0, 256); q.addColorStop(0, '#5d7f92'); q.addColorStop(1, '#2f4654'); c.fillStyle = q; c.fillRect(0, 0, 256, 256); c.fillStyle = '#1c242a'; for (let i = 0; i <= 6; i++) c.fillRect(i * 42.6 - 2, 0, 4, 256); for (let i = 0; i <= 8; i++) c.fillRect(0, i * 32 - 2, 256, 4); }), roughness: .12, metalness: .3, emissive: 0xffc98a, emissiveIntensity: 0 }); REFL.add(glassM); add(geo(g), glassM, false);
    const t = canvasTex(1024, 96, c => { c.clearRect(0, 0, 1024, 96); c.font = '800 74px Outfit,Arial'; c.textAlign = 'center'; c.fillStyle = '#fff'; c.fillText('DORTMUNDER U', 512, 74); }), sg = bag(); const fl = (e.tx * e.ny - e.ty * e.nx) < 0; quad(sg, e, m - 42, m + 42, 7.65, 8.35, 6.9, fl ? 1 : 0, fl ? 0 : 1, 0, 1); add(geo(sg), new THREE.MeshBasicMaterial({ map: t, transparent: true, toneMapped: false }), false); UT.door = { x: e.x + e.tx * m + e.nx * 26, y: e.y + e.ty * m + e.ny * 26, a: Math.atan2(e.ny, e.nx) }; }
  snowFx(conc, 'plain'); add(C, conc); attic = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .92, emissive: 0x8a7048, emissiveIntensity: 0 }); snowFx(attic, 'plain'); add(CA, attic); add(S, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .5, metalness: .5 }), false);
  root.traverse(o => { o.matrixAutoUpdate = false; });
  // the glow round the letter, for everybody who is further away
  { const soft = canvasTex(128, 128, x => { const g = x.createRadialGradient(64, 64, 0, 64, 64, 64); for (let i = 0; i <= 16; i++) { const r = i / 16; g.addColorStop(r, `rgba(255,255,255,${((1 - r) ** 3 * Math.exp(-2.2 * r)).toFixed(4)})`); } x.fillStyle = g; x.fillRect(0, 0, 128, 128); }), q = UT.halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: soft, color: 0xffa63a, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, fog: false })); q.position.set(LETTER.cx, H(63.5), LETTER.cy); q.scale.set(760, 760, 1); q.visible = false; root.add(q); }
  scene.add(root); UT.g = root;
}
export function uTick() {
  if (!UT.on) return; const n = G.night || 0, u = UT.uni, h = UT.halo, d = Math.hypot(camera.position.x - h.position.x, camera.position.z - h.position.z), out = Math.min(1, Math.max(0, (d - 500) / 1100));
  u.uT.value = G.T; u.uB.value = .62 - n * .12; u.uThru.value = n * (.88 - .4 * (G.rain || 0)); h.material.opacity = n * out * (.4 - .15 * (G.rain || 0)); h.visible = h.material.opacity > .01;
  uMat.emissiveIntensity = n * .55; cream.emissiveIntensity = .1 + n * 1.5; brick.emissiveIntensity = n * .95; glassM.emissiveIntensity = n * .8; attic.emissiveIntensity = n * .1;
}

/* ---------- its roof ---------- */
const DECK = 47, TOPU = H(DECK);
export const ROOF = addRoom('uroof', {
  x: UT.x || 0, y: UT.y || 0, h0: TOPU + .2, L: 372, W: 296, H: 90, indoor: false, high: TOPU, sky: 8, air: [3400, 30000], near: 1.5, far: 170, raw: true, exit: () => UT.door || { x: UT.x, y: UT.y + 400, a: 0 },
  doors: { main: { u: -44, v: 8, a: Math.PI } }, modes: { day: {} },
  has(x, y) { return Math.abs(x - UT.x) < 330 && Math.abs(y - UT.y) < 300; }, solid(x, y, h) { const s = ROOF.at(x, y); return s ? h < TOPU + s.top : Math.abs(x - UT.x) < 190 && Math.abs(y - UT.y) < 154 && h < TOPU; }, block(x, y) { const s = ROOF.at(x, y); return !!s && s.top > 30; },
  build(k, z) {
    if (!UT.on) return; const { box, cyl, rod, ball, mesh, pic, pool } = k, r = MAIN.ring, n = r.length / 2, P = Array.from({ length: n }, (_, i) => [r[i * 2] - z.x, r[i * 2 + 1] - z.y]);
    // the rail: steel posts, panes, a wooden handrail; and nobody leaves on the slanted side
    for (let i = 0; i < n; i++) { const a = P[i], b = P[(i + 1) % n], l = Math.hypot(b[0] - a[0], b[1] - a[1]), t = [(b[0] - a[0]) / l, (b[1] - a[1]) / l], ang = Math.atan2(t[1], t[0]), m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], o = Math.sign(m[0] * -t[1] + m[1] * t[0]) || 1, nx = -t[1] * o, ny = t[0] * o, q = Math.round(l / 24); for (let j = 0; j <= q; j++) { const s = l * j / q; rod(a[0] + t[0] * s - nx * 4, a[1] + t[1] * s - ny * 4, 0, a[0] + t[0] * s - nx * 4, a[1] + t[1] * s - ny * 4, 15, .7, '#c9d0d6', 7); } for (let j = 0; j < q; j++) { const s = l * (j + .5) / q, g = mesh(new THREE.BoxGeometry(l / q - 2.4, 11, .5), PANE, a[0] + t[0] * s - nx * 4, 7.2, a[1] + t[1] * s - ny * 4); g.rotation.y = -ang; } rod(a[0] - nx * 4, a[1] - ny * 4, 15.4, b[0] - nx * 4, b[1] - ny * 4, 15.4, 1, '#8a6242', 8); z.solids.push({ u: m[0] + nx * 50, v: m[1] + ny * 50, l: l + 100, w: 108, a: ang, top: 14 }); }
    { const a = ATTIC.ring, u = ATTIC.cx - z.x, v = ATTIC.cy - z.y, w = ATTIC.x1 - ATTIC.x0; z.solids.push({ u, v, l: w + 20, w: w + 20, a: .012, top: 100 }); z.mid = { u, v, r: w / 2 }; void a; }
    // the lift comes up in the west wall of the storey
    const c = z.mid, wu = c.u - c.r - 10; mesh(new THREE.BoxGeometry(5, 34, 32), LIFTM, wu - 1, 17, c.v); box(wu - 3.4, c.v, 0, 1.4, 28, 24, '#c3c9cd'); box(wu - 4.2, c.v, 0, .3, 28, .7, '#3a3d40'); z.solids.push({ u: wu - 1, v: c.v, l: 6, w: 33, a: 0, top: 34 }); box(wu - 4, c.v + 15, 12, 1, 3, 1.8, '#ffb347'); pic(20, 5, wu - 4.6, 31, c.v, -Math.PI / 2, 260, 65, q => { q.fillStyle = '#15181b'; q.fillRect(0, 0, 260, 65); q.fillStyle = '#ffd27a'; q.font = '800 40px Outfit,Arial'; q.textAlign = 'center'; q.fillText('AUFZUG', 130, 47); }, { lit: 1 }); z.lift = { u: wu - 16, v: c.v }; z.doors.main = { u: wu - 20, v: c.v, a: Math.PI };
    // boxes with grasses, benches, folded umbrellas, a string of bulbs
    const tub = (u, v, a, l) => { box(u, v, 0, l, 7, 9, '#4b4f52', a); for (let i = 0; i < l * 2.4; i++) { const s = (sr() - .5) * (l - 3), d = (sr() - .5) * 6, x = u + Math.cos(a) * s - Math.sin(a) * d, y = v + Math.sin(a) * s + Math.cos(a) * d, h = 7 + sr() * 9, g = new THREE.ConeGeometry(.42, h, 3, 3), p = g.attributes.position, w = sr() * TAU, q = 1.5 + sr() * 4; for (let j = 0; j < p.count; j++) { const f = (p.getY(j) + h / 2) / h; p.setX(j, p.getX(j) + Math.cos(w) * f * f * q); p.setZ(j, p.getZ(j) + Math.sin(w) * f * f * q); } g.translate(z.x + x, z.h0 + 6.4 + h / 2, z.y + y); k.add(g, ['#7f9a5a', '#a8ae72', '#c8b684', '#6a8a52'][sr() * 4 | 0]); } z.solids.push({ u, v, l: l + 1, w: 10, a, top: 9 }); };
    tub(-60, 122, .08, 40); tub(60, 124, .08, 46); tub(164, 96, 1.57, 34); tub(162, -104, 1.57, 40); tub(20, -124, -.04, 44); tub(-104, -118, -.04, 38);
    for (const [u, v, a] of [[118, 122, .05], [-10, 124, .05], [100, -122, -.04]]) { box(u, v, 5, 26, 1, 7, '#8a6242', a); for (const s of [-10, 10]) box(u + Math.cos(a) * s, v + Math.sin(a) * s, 0, 1.6, 5, 6, '#3a3d40', a); z.solids.push({ u, v, l: 27, w: 8, a, top: 6 }); }
    for (const [u, v] of [[-126, -88], [150, 30], [140, -60]]) { cyl(u, v, 0, 5, 1.6, '#6f7478', 4.6, 14); cyl(u, v, 1.6, .8, 34, '#e8e4da', .8, 8); cyl(u, v, 12, 2.6, 21, '#e9b23a', .8, 10); z.rounds.push({ u, v, r: 4, top: 30 }); }
    z.bulbs = []; const st = [[-150, -128], [c.u - c.r, c.v - c.r], [c.u + c.r, c.v - c.r], [172, -132]], s2 = [[-88, 134], [c.u - c.r, c.v + c.r], [c.u + c.r, c.v + c.r], [170, 134]]; for (const L of [[st[0], st[1]], [st[3], st[2]], [s2[0], s2[1]], [s2[3], s2[2]]]) { const [a, b] = L; rod(a[0], a[1], 0, a[0], a[1], 39, .7, '#3a3d40', 6); let q0 = null; for (let i = 0; i <= 9; i++) { const t = i / 9; const p = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, 38 + t * 14 - Math.sin(t * Math.PI) * 9]; if (i) rod(q0[0], q0[1], q0[2] + .8, p[0], p[1], p[2] + .8, .16, '#1b1d20', 4); q0 = p; z.bulbs.push([z.x + p[0], z.h0 + p[2], z.y + p[1]]); } }
    const im = z.bm = new THREE.InstancedMesh(new THREE.SphereGeometry(.6, 7, 6), flat({ color: 0xffe0a8 }), z.bulbs.length), O = new THREE.Object3D(); z.bulbs.forEach((p, i) => { O.position.set(...p); O.updateMatrix(); im.setMatrixAt(i, O.matrix); }); im.frustumCulled = false; z.g.add(im);
    // the light of the letter and of the pictures on the planks
    z.glow = [pool(c.u, c.v, .4, 230, 0xffb648, .5), ...[[c.u + c.r + 26, c.v], [c.u - c.r - 26, c.v], [c.u, c.v + c.r + 26], [c.u, c.v - c.r - 26]].map(([u, v]) => pool(u, v, .5, 62, 0x7fb4ff, .4))];
    // the sign of the Coral Club, a kilometre to the east: a pink speck that somebody up here can watch, or watch going out
    const q = z.club = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0xff4dc4, transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending, toneMapped: false, fog: false })); z.g.add(q); z.neon = 1; void ball;
  },
  onOpen(z) { farShow(UT.x, UT.y); z.neon = 1; }, onShut() { farHide(); },
  tick(z, t) { if (!z.bm) return; const n = G.night || 0; z.bm.material.color.setRGB(1, .84, .6).multiplyScalar(.7 + n * 1.3); LIFTM.emissiveIntensity = .02 + n * .13; z.glow.forEach((m, i) => { m.material.opacity = n * (i ? .28 + .06 * Math.sin(t * 3 + i) : .42); }); const C = z.at0 || (z.at0 = CLUBAT()), d = 900, dx = C.x - z.x, dy = C.y - z.y, l = Math.hypot(dx, dy); z.club.position.set(z.x + dx / l * d * 3, z.h0 + 24 - 520 * d * 3 / l, z.y + dy / l * d * 3); z.club.scale.setScalar(150 * (.94 + .06 * Math.sin(t * 7))); z.club.material.opacity = z.neon * n; }
});
const LIFTM = new THREE.MeshStandardMaterial({ color: 0x8f8a80, roughness: .8, emissive: 0x8a7048, emissiveIntensity: .02 });   // (at night a little of the light of the letter)
const PANE = new THREE.MeshStandardMaterial({ color: 0xcfe6ee, transparent: true, opacity: .16, roughness: .05, metalness: .2, depthWrite: false });
let clubAt = null; export const uClub = f => { clubAt = f; }; const CLUBAT = () => clubAt || { x: 40973, y: 22050 };
