// Port Solana: the fourth set of building blocks for story missions (chapter 5 onwards). See blocks.js for how a step works.
//   traps: run in circles until the gate is up, and pull things down on whoever chases you · scaffold: up the back of the Rathaus
//   find: one volume in a dark archive · compare: two signatures, three differences · safe: a dial that clicks · trace: somebody
//   else's signature · candle: keep it burning while Abuelita drives · hush: when may Juan shout? · cruise: he only talks when you
//   drive slowly · gauntlet: containers from above · stroll: walk with somebody who talks · nobrakes · pulse: a lie detector and
//   somebody who sweats · watch: a telescope and a square full of people · bus: people want to get in · block: across the road
//   drill: a hot drill and people who mind · glide: down from the U Tower
import * as THREE from 'three';
import { G, player, ez, camS, ppos, dist, clamp, lerp, angDiff, rnd, pick, pushOut, groundH, TAU, INN } from './core.js';
import { K, HK, KERB, buildingAt } from './city.js';
import { scene, camera, tint, mergeGeometries, canvasTex, part } from './gfx.js';
import { BL, VEH, cast, put, away, veh, setBtn, routePath, along, driveAlong } from './blocks.js';
import { mg, mgOff, card, txt, bar, line, smooth } from './blocks3.js';
import { say } from './people.js';
import { subtitle, big, toast, letGo, exitCar } from './game.js';
import { sfx } from './audio.js';
import { ROOMS } from './rooms.js';
import { PARTY5, SCAFF, CLIMB5, AIR5 } from './sets3.js';
import { C as PAL } from './love.js';

const val = v => typeof v === 'function' ? v() : v, inCar = () => player.mode === 'car' && player.car, spd = () => inCar() ? Math.hypot(player.car.vx, player.car.vy) : 0, tall = () => camera.aspect < .8;
const fov = f => { if (Math.abs(camera.fov - f) > .1) { camera.fov = f; camera.updateProjectionMatrix(); } };
// how big a picture on the screen may be here (a phone held upright, on its side, a monitor)
const room = (w, h) => [Math.min(innerWidth - (innerHeight < 480 ? 348 : 24), w), Math.max(170, Math.min(innerHeight - (innerHeight < 480 ? 150 : innerWidth < 760 ? document.body.classList.contains('solo') ? 394 : 500 : 270), h))];
// how it is played, on a keyboard and with a thumb
const tip = (keys, stick) => toast(document.querySelector('#tc').classList.contains('hide') ? keys : stick, 4.5);
// a floor that moves with you: the room is only a few steps wide
function float(z) { if (!z.g) { z.g = new THREE.Group(); z.geos = []; scene.add(z.g); } z.g.visible = true; INN.z = z; z.mode = 'day'; }
const land = z => { if (INN.z === z) { z.g.visible = false; INN.z = null; } z.cur = null; };
const hx = h => { const c = new THREE.Color(h); return [c.r, c.g, c.b]; }, bx = (l, h, w, x, y, z, c, a = 0) => { const g = new THREE.BoxGeometry(l, h, w); if (a) g.rotateY(a); g.translate(x, y, z); return tint(g.toNonIndexed(), hx(c)); }, join = L => { const g = mergeGeometries(L.map(q => { q.deleteAttribute('uv'); return q; })), m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .75 })); m.castShadow = m.receiveShadow = true; scene.add(m); return m; };

/* ---------- a hall full of things that fall over ---------- */
// what they get hold of, one after the other. After the last one they have you
const GRAB = ['A BUTTON', 'YOUR LEFT SLEEVE', 'YOUR RIGHT SLEEVE', 'YOU'];
const OUCH = { slip: ['WHOA!', 'The floor is WET!', 'That was the good champagne!'], net: ['I see only BALLOONS!', 'Who turned on the party?', 'Get them OFF me!'], swan: ['A SWAN! AGAIN!', 'It is COLD!', 'Man down! By a bird!'], grab: ['I have a sleeve! I have a SLEEVE!', 'Got... a button.', 'He is slippery!'] }, UPS = ['Behind the tables!', 'I am fine! I am FINE!', 'My TIE!', 'Do not tell anybody.'];
BL.traps = {
  enter(st, M) {
    const z = M.z = ROOMS.phoenix; z.reset(); M.gate = 0; M.hits = 0; M.grace = 1.4; M.kos = 0; M.zones = []; M.said = 0; const { glasses: g, swan: s, net: n } = PARTY5, zone = (o, k) => { M.zones.push({ did: {}, ...o }); sfx(k); G.shake = 5; };
    M.tr = [{ id: 'glass', u: g.u, v: g.v + 21, b: 'Push the tower over', f: () => { z.fall = 0; zone({ u: g.u + 6, v: g.v + 26, r: 62, t: 9, why: 'slip' }, 'glass'); sfx('crash'); } }, { id: 'swan', u: s.u - 27, v: s.v - 2, b: 'Push the swan', f: () => { z.slip = 0; zone({ swan: 1, r: 20, t: 1.7, why: 'swan' }, 'whoosh'); sfx('glass'); } }, { id: 'net', u: n.u, v: n.v + 14, b: 'Pull the rope', f: () => { z.pop = 0; zone({ u: 118, v: 78, r: 78, t: 11, why: 'net', wait: .9 }, 'swing'); } }];
    M.f = st.foes.map((k, i) => { const a = st.at[i], p = put(k, z.x + a.u, z.y + a.v, a.a || 0, 'run'); p.dn = 0; p.sd = 0; p.puff = i ? 6 : 9.5; p.side = i % 2 ? 1 : -1; p.brain = (p, dt) => {
      if (p.dn > 0) { p.dn -= dt; p.pm = p.why === 'net' || p.why === 'grab' ? 'argue' : p.why === 'puff' ? 'idle' : 'down'; if (p.dn <= 0) { p.pm = 'run'; if (p.why !== 'puff') say(p, pick(UPS), true); } return; } if ((p.puff -= dt) <= 0) { p.puff = rnd(8, 12); p.dn = 1.5; p.why = 'puff'; say(p, pick(i ? ['Wait... my KNEE...', 'Two... seconds...', 'Is there... a chair?'] : ['Hah... hah...', 'I have... a stitch...', 'You are... YOUNG...']), true); return; }
      const q = player, d = dist(p.x, p.y, q.x, q.y), L = i ? 0 : clamp(d / 420, 0, .3), v = (st.v || 122) * ez(.07) * (i ? .82 : 1) * (d > 170 ? 1.08 : 1) * (M.grace > 0 ? .25 : 1); let a = Math.atan2(q.y + (q.vy || 0) * L - p.y, q.x + (q.vx || 0) * L - p.x); if (p.sd > 0) { p.sd -= dt; a += p.side * 1.3; } const x0 = p.x, y0 = p.y; p.x += Math.cos(a) * v * dt; p.y += Math.sin(a) * v * dt;
      for (const o of M.f) { if (!o || o === p) continue; const e = dist(o.x, o.y, p.x, p.y); if (e < 16 && e > .1) { p.x += (p.x - o.x) / e * (16 - e) * .5; p.y += (p.y - o.y) / e * (16 - e) * .5; } } const r = pushOut(p.x, p.y, 6); if (r) { p.x += r[0]; p.y += r[1]; }
      const mv = dist(p.x, p.y, x0, y0) / Math.max(dt, .001); if (mv < v * .5 && p.sd <= 0 && M.grace <= 0) { p.sd = .5; p.side = Math.random() < .6 ? p.side : -p.side; } p.a = Math.atan2(p.y - y0, p.x - x0); p.pm = 'run'; p.ph += dt * v * .14;
      if (d < 13 && M.grace <= 0 && player.downT <= 0) { M.hits++; M.grace = 3; for (const o of M.f) if (o === p || dist(o.x, o.y, p.x, p.y) < 150) { o.dn = o === p ? 2.6 : 2.2; o.why = o === p ? 'grab' : 'slip'; } G.shake = 6; sfx('thwack'); say(p, pick(OUCH.grab), true); if (M.hits < GRAB.length) big(GRAB[M.hits - 1], '', '#ffb23f', 1.1); const e = Math.atan2(q.y - p.y, q.x - p.x); q.x += Math.cos(e) * 9; q.y += Math.sin(e) * 9; } }; return p; });
  },
  tick(st, M, dt) {
    const z = M.z, u = player.x - z.x, v = player.y - z.y; M.grace -= dt; if (M.hits >= GRAB.length) return st.lost || 'They caught you between the shrimps';
    for (const q of M.zones) { q.t -= dt; if (q.wait > 0) { q.wait -= dt; continue; } if (q.swan) { const d = Math.min(z.slip * 62, 78); q.u = PARTY5.swan.u + d; q.v = PARTY5.swan.v - d * .7; } if (q.t > 0) M.f.forEach((p, i) => { if (p.gone || p.dn > 0 || q.did[i] || Math.hypot(p.x - z.x - q.u, p.y - z.y - q.v) > q.r) return; q.did[i] = 1; p.dn = q.why === 'net' ? 7 : 5.5; p.why = q.why; M.kos++; sfx('thwack'); say(p, pick(OUCH[q.why]), true); }); }
    const n = M.tr.find(t => !t.done && Math.hypot(u - t.u, v - t.v) < 25); setBtn(n && M.gate < 1 ? { l: n.b, f: () => { if (n.done) return; n.done = 1; n.f(); } } : null);
    if (M.gate < 1) { M.gate += dt / ((st.gate || 34) * ez(.1)); if (M.gate >= 1) { M.gate = 1; sfx('door'); if (st.open) st.open(); big('THE GATE IS UP', '', '#7ee08a', 1.4); } const l = st.lines && st.lines[M.said]; if (l && M.gate > l[0]) { M.said++; line(l[1], l[2]); } }
    else if (dist(player.x, player.y, st.x, st.y) < (st.r || 26)) return true;
  },
  leave(st, M) { setBtn(null); for (const p of M.f || []) if (p) p.brain = null; },
  targets(st, M) { if (!M.z) return []; return M.gate >= 1 ? [{ x: st.x, y: st.y, col: '#7ee08a', lab: '!', r: st.r || 26 }] : M.tr.filter(t => !t.done).map(t => ({ x: M.z.x + t.u, y: M.z.y + t.v, col: '#ffd23f', lab: '!', r: 12 })); },
  hud(st, M) { return { txt: M.gate >= 1 ? 'The gate is up. RUN!' : `${st.l}${M.hits === GRAB.length - 1 ? '. They must not get you again!' : ''}`, bar: M.gate < 1 ? { l: 'The gate', f: M.gate || 0, c: '#ffd23f' } : null }; }
};

/* ---------- up the scaffold, while somebody plays a torch over the wall ---------- */
const COO = ['Gurrr?', 'GURR!', 'Gurr gurr.'];
BL.scaffold = {
  enter(st, M) {
    const S = SCAFF; S.show(true); tip('A and D walk, W climbs a ladder', 'Left and right walk, up climbs a ladder'); M.s = 18; M.l = 0; M.h = 0; M.cl = null; M.det = 0; M.ph = 0; M.L = { s: 210, h: 100, ts: 60, th: 60, w: 0 }; M.pig = S.pig.map(p => { p.visible = true; p.position.y = KERB + p.userData.l * S.LV; return { p, t: 0 }; }); M.cam = null; M.face = 1; M.ti = 0;
    const hand = () => ({ p: new THREE.Vector3(), w: [S.T.x, 0, S.T.y], k: [0, .45, .9] }); M.act = { pose: 'rail', ph: 0, w: 1, quick: .25, hands: { R: hand(), L: hand() } }; G.pose = { mode: 'idle', act: null };
    const g = S.at(S.len * .5, 150); put('guard0', g.x, g.y, Math.atan2(-S.N.y, -S.N.x), 'point', { as: 'G' }); M.from = { x: g.x, y: g.y, h: KERB + 15 }; CLIMB5.cur = { ...S.at(M.s), h: 0 }; float(CLIMB5);
    G.ctl = (dt, i) => {
      const lad = (up) => S.lad(M.l, M.s, up); let mv = 0;
      if (M.cl) { const v = i.f > .25 ? 42 : i.f < -.25 ? -42 : 0; M.h += v * dt; mv = v; M.s += (M.cl.s - M.s) * Math.min(1, dt * 10); const a = M.cl.l * S.LV, b = a + S.LV; if (M.h >= b) { M.h = b; M.l = M.cl.l + 1; M.cl = null; } else if (M.h <= a) { M.h = a; M.l = M.cl.l; M.cl = null; } }
      else { const up = i.f > .5 && Math.abs(i.r) < .75 && lad(true), dn = i.f < -.5 && Math.abs(i.r) < .75 && M.l > 0 && lad(false); if (up || dn) { M.cl = { l: up ? M.l : M.l - 1, s: ((up || dn)[1] + .5) * S.BAY }; M.h += up ? .5 : -.5; } else { const v = i.r * (i.run || Math.abs(i.r) > .93 ? 74 : 46), s = M.s + v * dt; if (Math.abs(i.r) > .12) { M.face = i.r > 0 ? 1 : -1; if (S.on(M.l, s)) { M.s = s; mv = v; } } } }
      M.v = mv; M.ph += Math.abs(mv) * dt * .16; const q = S.at(M.s, M.cl ? 14.4 : S.D); Object.assign(CLIMB5.cur, { x: q.x, y: q.y, h: M.h }); player.x = q.x; player.y = q.y; player.moving = !!mv && !M.cl; player.run = Math.abs(mv) > 60; player.vx = S.T.x * mv; player.vy = S.T.y * mv; player.a = M.cl ? Math.atan2(-S.N.y, -S.N.x) + Math.PI : Math.atan2(S.T.y * M.face, S.T.x * M.face); player.ph += dt * Math.abs(mv) * (player.run ? .14 : .21);
      G.pose.a = player.a; G.pose.act = M.cl ? M.act : null; G.pose.mode = M.cl ? (mv ? 'walk' : 'idle') : undefined; if (M.cl) { player.a = G.pose.a = Math.atan2(-S.N.y, -S.N.x); const r = Math.floor(M.h / 4) * 4, k = Math.floor(M.h / 4) % 2, w = S.at(M.s + 2.6, 17), x = S.at(M.s - 2.6, 17); M.act.hands.R.p.set(w.x, KERB + r + (k ? 20 : 16), w.y); M.act.hands.L.p.set(x.x, KERB + r + (k ? 16 : 20), x.y); } };
    G.cam = dt => { const up = tall(), D = up ? 215 : 172, h = M.h + 22, s = M.s; if (!M.cam) M.cam = { s, h }; M.cam.s += (clamp(s, up ? 40 : 90, S.len - (up ? 40 : 90)) - M.cam.s) * Math.min(1, dt * 4); M.cam.h += (h - M.cam.h) * Math.min(1, dt * 4); const p = S.at(M.cam.s, D), q = S.at(M.cam.s, 0); camera.position.set(p.x, KERB + M.cam.h + 14, p.y); camera.lookAt(q.x, KERB + M.cam.h + 2, q.y); fov(up ? 62 : 50); camS.yaw = Math.atan2(-S.N.y, -S.N.x); };
  },
  tick(st, M, dt) {
    const S = SCAFF, L = M.L; if (L.w > 0) L.w -= dt; else { const d = Math.hypot(L.ts - L.s, L.th - L.h), v = L.fast ? 175 : 62 + M.l * 5; if (d < 3) { L.fast = false; L.w = rnd(.35, 1.1); const near = Math.random() < .36; L.ts = near ? clamp(M.s + rnd(-85, 85), 12, S.len - 12) : rnd(12, S.len - 12); L.th = near ? clamp(M.h + rnd(-34, 50), 12, 176) : (1 + (Math.random() * 5 | 0)) * S.LV + 12; } else { L.s += (L.ts - L.s) / d * Math.min(d, v * dt); L.h += (L.th - L.h) / d * Math.min(d, v * dt); } }
    const R = (st.R || 23) * ez(.07); S.light(L.s, L.h, R, M.from); M.hid = !M.cl && S.hidden(M.l, M.s); const lit = !M.hid && Math.hypot(L.s - M.s, L.h - (M.h + 13)) < R + 4; M.det = clamp(M.det + (lit ? 1.2 * ez(.12) : -.5) * dt, 0, 1); if (lit && !M.lit) sfx('text'); M.lit = lit; if (M.det >= 1) return st.seen || 'The torch found you, and then the whole square did';
    // whoever runs past a pigeon has a pigeon in the air, and a guard who looks up
    for (const b of M.pig) { const u = b.p.userData; if (b.t > 0) { b.t += dt; b.p.position.y += 46 * dt; b.p.position.x += S.N.x * 60 * dt; b.p.position.z += S.N.y * 60 * dt; for (const [i, w] of u.wing.entries()) w.rotation.x = Math.sin(b.t * 34) * (i ? 1 : -1); if (b.t > 3) b.p.visible = false; continue; } if (u.l === M.l && !M.cl && Math.abs(u.s - M.s) < 20 && Math.abs(M.v || 0) > 60) { b.t = .01; sfx('clap'); sfx('whoosh'); subtitle('Pigeon', pick(COO), 1.6); L.ts = u.s; L.th = u.l * S.LV + 12; L.fast = true; L.w = 0; } }
    const l = st.lines && st.lines[M.ti]; if (l && M.l >= l[0] && M.t > 1.5) { M.ti++; line(l[1], l[2]); }
    if (M.l === S.win[0] && Math.abs(M.s - (S.win[1] + .5) * S.BAY) < 10) { setBtn({ l: 'Climb in', f: () => { M.in = 1; } }); if (M.in) return true; } else setBtn(null);
  },
  leave() { setBtn(null); const S = SCAFF; S.light(null); land(CLIMB5); away('guard0'); letGo(); const p = S.at(18, 34); player.x = p.x; player.y = p.y; if (S.pig) for (const p of S.pig) { const q = S.at(p.userData.s, 16); p.position.set(q.x, KERB + p.userData.l * S.LV, q.y); p.visible = true; } },
  targets() { const S = SCAFF, p = S.at((S.win[1] + .5) * S.BAY, 12); return [{ x: p.x, y: p.y, col: '#ffd23f', lab: '!', r: 10, dot: 1 }]; },
  hud(st, M) { return { txt: M.hid ? 'Behind the tarpaulin. Nobody can see you' : M.lit ? 'The light is ON you!' : `${st.l}. Slowly past the pigeons`, bar: M.det > .02 ? { l: 'The guard is squinting', f: M.det, c: M.det > .6 ? '#ff5f57' : '#ff9f1c' } : null }; }
};

/* ---------- one volume in a dark archive ---------- */
const VOLS = ['Bude Rudi, three chairs', 'Tanzschule Kick', 'Zum Goldenen Humpen', 'Eisdiele Venezia', 'Eisdiele Venezia, again', 'Kegelclub Alle Neune', 'Disco Inferno (burned down)', 'Teestube Ruhe', 'Pommes Ali', 'Pommes Manni', 'Pommes, disputed', 'Kiosk am Eck', 'Kiosk am anderen Eck', 'Café Kaputt', 'Zirkus, one weekend', 'Bierzelt, never taken down', 'Karaoke. Refused', 'Karaoke. Refused again', 'Boxhalle Faust', 'Schrebergarten with bar', 'Bar with Schrebergarten', 'Trinkhalle Trudi', 'Frau Schulz, sells jam', 'Swan boats', 'A man with a trumpet', 'The same man, louder', 'Minigolf at night', 'Zum Blauen Papagei', 'Parrot, licence for', 'Schützenverein Hörde', 'Imbiss Gerda', 'Glühwein, unlimited', 'Glühwein, limited', 'Sauna with music', 'Bingo'];
BL.find = {
  enter(st, M) { if (player.mode === 'car') exitCar(); tip('W A S D move the light, T takes a folder out', 'The stick moves the light'); const pool = Array.from({ length: 98 }, (_, i) => 1200 + i).filter(n => n !== st.no && !String(n).includes('14')).sort(() => Math.random() - .5), n = 36; M.V = []; const at = 14 + (Math.random() * 20 | 0); for (let i = 0; i < n; i++) M.V.push(i === at ? { no: st.no, t: st.name, yes: 1 } : { no: pool[i], t: VOLS[i % VOLS.length] }); M.V.forEach((v, i) => { v.c = ['#8a3a34', '#34597f', '#456f4c', '#a87d33', '#5a4c40', '#6d4365', '#9a9280'][(v.no * 7 + i) % 7]; v.h = .8 + ((v.no * 13) % 9) / 45; }); M.at = at; M.x = .5; M.y = 0; M.noise = 0; M.gt = 9; M.g = 0; M.no = 0; M.bad = 0; G.pose = { act: { pose: 'film', ph: 0, w: 1, phone: true, quick: .3 }, a: st.face }; player.a = st.face; player.x = st.x; player.y = st.y; M.cy = 0;
    G.ctl = (dt, i) => { M.mv = i.m > .2; if (!M.mv) { M.cy = 0; return; } M.x = clamp(M.x + i.r * Math.abs(i.r) * 1.05 * dt, .02, .98); if (Math.abs(i.f) > .6 && M.cy <= 0) { M.y = clamp(M.y - Math.sign(i.f), 0, 2); M.cy = .32; } M.cy -= dt; };
    if (st.cam) G.cam = st.cam; },
  tick(st, M, dt) {
    M.gt -= dt; if (M.gt <= 0) { if (M.g) { M.g = 0; M.gt = rnd(9, 13); } else { M.g = 1; M.gt = 3.6; sfx('step', 1.5); setTimeout(() => sfx('step', 1.5), 500); setTimeout(() => sfx('step', 1.5), 1000); line(...pick(st.steps)); } } if (M.g && M.mv && M.gt < 3) M.noise += dt * .6 * ez(.2); else M.noise = Math.max(0, M.noise - dt * .05); if (M.noise >= 1) return st.heard || 'The guard heard paper';
    const i = M.y * 12 + clamp(Math.floor(M.x * 12), 0, 11), v = M.V[i]; M.i = i; if (M.ok) { M.ok += dt; if (M.ok > .9) return true; } else setBtn(M.g ? null : { l: 'Take it out', f: () => { if (M.ok) return; if (v.yes) { M.ok = .01; sfx('pickup'); setBtn(null); } else { sfx('step', 1.5); M.bad++; M.noise = Math.min(.95, M.noise + .12); line('M', `"${v.t}." ${pick(['No.', 'Not that.', 'Interesting. But no.', 'I want to read that one day.'])}`, 2.4); } } });
    const [w, h] = room(640, 330); mg(dt, w, h, (c, w, h) => { card(c, 0, 0, w, h, '#0c0d12', 14); const H = (h - 54) / 3, W = (w - 24) / 12; c.save(); c.beginPath(); c.roundRect(8, 8, w - 16, h - 54, 8); c.clip(); c.fillStyle = '#1a1512'; c.fillRect(0, 0, w, h); M.V.forEach((v, k) => { const r = k / 12 | 0, x = 12 + (k % 12) * W, b = 8 + (r + 1) * H - 7, H2 = (H - 12) * v.h; c.fillStyle = v.c; c.fillRect(x + 1, b - H2, W - 2.5, H2); c.fillStyle = '#efe7d2'; c.fillRect(x + 3, b - H2 * .72, W - 7, Math.min(17, H2 * .3)); if (W > 34) txt(c, String(v.no), x + W / 2, b - H2 * .72 + Math.min(17, H2 * .3) / 2 + .5, Math.min(12, W * .27), '#2a211a', 'center', 800); if (k === M.i) { c.strokeStyle = M.ok ? '#7ee08a' : '#ffe9a8'; c.lineWidth = 3; c.strokeRect(x + .5, b - H2 - 1, W - 1.5, H2 + 2); } }); for (let r = 1; r <= 3; r++) { c.fillStyle = '#4a3626'; c.fillRect(0, 8 + r * H - 7, w, 6); }
      const lx = 12 + M.x * W * 12, ly = 8 + (M.y + .5) * H, g = c.createRadialGradient(lx, ly, 6, lx, ly, M.g ? 14 : Math.max(W * 2.1, 74)); g.addColorStop(0, M.g ? 'rgba(0,0,0,.86)' : 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(4,5,10,.93)'); c.fillStyle = g; c.fillRect(0, 0, w, h); c.restore();
      const q = M.V[M.i]; txt(c, M.g ? 'STEPS. DO NOT MOVE' : `${q.no}  ·  ${q.t}`, w / 2, h - 29, Math.min(18, w / 22), M.g ? '#ff7a6b' : q.yes && M.ok ? '#7ee08a' : '#fff6dc', 'center'); if (M.noise > .02) bar(c, 20, h - 13, w - 40, 5, M.noise, '#ff5f57'); });
  },
  leave() { mgOff(); setBtn(null); letGo(); },
  targets() { return []; },
  hud(st, M) { return { txt: M.g ? 'Somebody is coming. Do not move' : st.l, bar: M.noise > .02 ? { l: 'Noise', f: M.noise, c: '#ff5f57' } : null }; }
};

/* ---------- "S. Voss", in ink ---------- */
// strokes in a box of 300 by 130. real: how Sabine writes it. fake: three small things are Mae
const SIG = { real: [[[62, 30], [50, 20], [34, 24], [30, 38], [40, 50], [54, 60], [56, 76], [42, 90], [24, 88], [16, 76]], [[74, 88], [75, 89]], [[96, 26], [106, 60], [116, 92], [130, 52], [142, 22], [150, 20]], [[152, 66], [142, 74], [146, 90], [160, 88], [164, 72], [152, 66], [176, 62], [190, 66]], [[190, 66], [182, 76], [196, 84], [190, 94], [178, 92]], [[214, 64], [204, 74], [220, 84], [214, 94], [202, 92], [236, 84], [262, 70]], [[60, 112], [130, 106], [200, 108], [270, 100]]],
  fake: [[[62, 30], [50, 20], [34, 24], [30, 38], [40, 50], [54, 60], [56, 76], [42, 90], [24, 88], [14, 72], [22, 60], [30, 68]], [[74, 88], [70, 82], [76, 78], [81, 85], [75, 90], [70, 85]], [[96, 26], [106, 60], [116, 92], [130, 52], [142, 22], [150, 20]], [[152, 66], [142, 74], [146, 90], [160, 88], [164, 72], [152, 66], [176, 62], [190, 66]], [[190, 66], [182, 76], [196, 84], [190, 94], [178, 92]], [[214, 64], [204, 74], [220, 84], [214, 94], [202, 92], [236, 84], [262, 70]], [[60, 114], [90, 104], [120, 116], [150, 104], [180, 116], [210, 104], [240, 114], [268, 102]]],
  diff: [{ x: 22, y: 68, l: 'The hook on the S' }, { x: 75, y: 84, l: 'The dot is a little ring' }, { x: 165, y: 110, l: 'The line underneath has waves' }] };
// a smooth line through the points, as many small steps as wanted
const curve = (P, n = 10) => { if (P.length < 3) return P; const o = []; for (let i = 0; i < P.length - 1; i++) { const a = P[Math.max(0, i - 1)], b = P[i], c = P[i + 1], d = P[Math.min(P.length - 1, i + 2)]; for (let k = 0; k < n; k++) { const t = k / n, t2 = t * t, t3 = t2 * t, f = j => .5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t2 + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t3); o.push([f(0), f(1)]); } } o.push(P[P.length - 1]); return o; };
const ink = {}; const inkOf = k => ink[k] || (ink[k] = SIG[k].map(s => curve(s)));
export function signature(c, x, y, s, kind = 'real', col = '#1f3a6b', w = 3) { c.strokeStyle = c.fillStyle = col; c.lineWidth = w * s; c.lineCap = c.lineJoin = 'round'; for (const L of inkOf(kind)) { c.beginPath(); L.forEach((p, i) => i ? c.lineTo(x + p[0] * s, y + p[1] * s) : c.moveTo(x + p[0] * s, y + p[1] * s)); c.stroke(); } }
BL.compare = {
  enter(st, M) { tip('W A S D move the circle, T says: there!', 'The stick moves the circle'); M.x = 150; M.y = 60; M.f = []; M.bad = 0; M.said = 0; G.pose = { act: { pose: 'text', ph: 0, w: 1, phone: true, quick: .3 } }; G.ctl = (dt, i) => { M.x = clamp(M.x + i.r * 150 * dt, 0, 300); M.y = clamp(M.y - i.f * 120 * dt, 0, 130); }; },
  tick(st, M, dt) {
    if (M.end) { M.end += dt; if (M.end > 2.2) return true; } else setBtn({ l: 'There!', f: () => { if (M.end) return; const k = SIG.diff.findIndex((d, i) => !M.f.includes(i) && Math.hypot((d.x - M.x) * (i === 2 ? .35 : 1), d.y - M.y) < 21); if (k < 0) { M.bad++; sfx('empty'); if (M.bad % 2) line(...pick(st.no)); return; } M.f.push(k); sfx('pickup'); const l = st.yes[M.f.length - 1]; if (l) line(l[0], l[1]); if (M.f.length === 3) { M.end = .01; setBtn(null); sfx('chime'); } } });
    const [w, h] = room(640, 350), wide = w > 440; mg(dt, w, h, (c, w, h) => { card(c, 0, 0, w, h, 'rgba(14,16,22,.94)', 14); const pw = wide ? (w - 36) / 2 : w - 24, ph = wide ? h - 60 : (h - 62) / 2, sc = Math.min(pw / 330, ph / 160); [['real', st.l1 || '2006. She signed this one herself', 0], ['fake', st.l2 || '2016. The one in the file', 1]].forEach(([k, t, i]) => { const x = wide ? 12 + i * (pw + 12) : 12, y = wide ? 12 : 12 + i * (ph + 8); c.fillStyle = i ? '#f6f0de' : '#fbf8ef'; c.fillRect(x, y, pw, ph); c.fillStyle = 'rgba(60,60,80,.16)'; for (let q = 0; q < 3; q++) c.fillRect(x + 14, y + 12 + q * 7, pw * (.5 + q * .1), 2.4); txt(c, t, x + 12, y + ph - 12, 12, '#6b5a4a', 'left', 700); const ox = x + (pw - 300 * sc) / 2, oy = y + (ph - 130 * sc) / 2 - 2; c.fillStyle = '#8a8172'; c.fillRect(ox - 4, oy + 120 * sc, 308 * sc, 1.4); signature(c, ox, oy, sc, k); for (const f of M.f) { const d = SIG.diff[f]; c.strokeStyle = '#e2354f'; c.lineWidth = 2.6; c.beginPath(); c.ellipse(ox + d.x * sc, oy + d.y * sc, (f === 2 ? 100 : 17) * sc, 15 * sc, 0, 0, 7); c.stroke(); } if (!M.end) { const cx = ox + M.x * sc, cy = oy + M.y * sc; c.strokeStyle = '#e8762a'; c.lineWidth = 2; c.beginPath(); c.arc(cx, cy, 18 * sc, 0, 7); c.moveTo(cx - 24 * sc, cy); c.lineTo(cx - 12 * sc, cy); c.moveTo(cx + 12 * sc, cy); c.lineTo(cx + 24 * sc, cy); c.stroke(); } });
      txt(c, M.f.length ? SIG.diff[M.f[M.f.length - 1]].l : 'The same circle on both. Where are they different?', w / 2, h - 24, Math.min(17, w / 25), M.f.length ? '#ffd23f' : '#fff', 'center'); });
  },
  leave() { mgOff(); setBtn(null); letGo(); },
  targets() { return []; },
  hud(st, M) { return { txt: `${st.l}. ${(M.f || []).length} of 3` }; }
};

/* ---------- twenty years earlier: your hand, her pen ---------- */
BL.trace = {
  enter(st, M) { M.L = inkOf('fake'); M.sheet = 1; M.fresh = () => { M.k = 0; M.i = 0; M.wob = 0; M.done = []; M.dr = []; const a = M.L[0][0]; M.x = a[0] + 16; M.y = a[1] - 12; M.pen = 0; M.vx = M.vy = 0; }; M.fresh(); M.ti = 0; M.hb = 0; G.pose = { act: { pose: 'text', ph: 0, w: 1, quick: .3 } }; G.ctl = (dt, i) => { if (M.end) return; M.vx += (i.r * 74 - M.vx) * Math.min(1, dt * 8); M.vy += (-i.f * 74 - M.vy) * Math.min(1, dt * 8); M.x = clamp(M.x + (M.vx + Math.sin(G.T * 2.3) * 1.6) * dt, -10, 310); M.y = clamp(M.y + (M.vy + Math.cos(G.T * 1.9) * 1.6) * dt, -8, 138); }; if (st.cam) G.cam = st.cam; },
  tick(st, M, dt) {
    if (M.end) { M.end += dt; if (M.end > 3) return true; } else {
      const S = M.L[M.k], n = S.length; if (!M.pen) { if (Math.hypot(M.x - S[0][0], M.y - S[0][1]) < 8) { M.pen = 1; M.i = 0; M.dr = []; } } else { let bi = M.i, bd = 1e9; for (let j = M.i; j < Math.min(n, M.i + 7); j++) { const d = Math.hypot(M.x - S[j][0], M.y - S[j][1]); if (d < bd) { bd = d; bi = j; } } if (bd < 9) M.i = bi; M.off = bd; const l = M.dr[M.dr.length - 1]; if (!l || Math.hypot(l[0] - M.x, l[1] - M.y) > 1.4) M.dr.push([M.x, M.y]); M.wob = clamp(M.wob + (bd > 9 ? (bd > 18 ? 1.1 : .5) : -.1) * dt, 0, 1); if (M.i >= n - 2) { M.done.push(M.dr); M.pen = 0; M.k++; sfx('step', .6); const q = st.lines && st.lines[M.ti]; if (q && M.k >= q[0]) { M.ti++; line(q[1], q[2]); } if (M.k >= M.L.length) { M.end = .01; sfx('chime'); } } }
      if (M.wob >= 1) { M.sheet++; M.fresh(); sfx('slash', .5); line('B', pick(['No. Again.', 'That is not her. That is a spider.', 'Breathe. Again.'])); } M.hb -= dt; if (M.hb <= 0) { M.hb = 1; sfx('step', .5 + M.wob); } }
    const [w, h] = room(640, 330); mg(dt, w, h, (c, w, h) => { card(c, 0, 0, w, h, '#2a1d14', 14); c.fillStyle = '#fbf6e8'; c.fillRect(10, 10, w - 20, h - 20); for (let i = 0; i < 4; i++) { c.fillStyle = 'rgba(60,50,40,.14)'; c.fillRect(28, 24 + i * 9, (w - 56) * (.9 - (i % 3) * .1), 3); } const s = Math.min((w - 60) / 300, (h - 110) / 130), x = (w - 300 * s) / 2, y = 66 + ((h - 90) - 130 * s) / 2; c.fillStyle = '#8a7a66'; c.fillRect(x - 6, y + 120 * s, 312 * s, 1.6); c.globalAlpha = .2; signature(c, x, y, s, 'fake', '#6b7a94', 3); c.globalAlpha = 1; c.strokeStyle = '#1c2f5a'; c.lineWidth = 3.2 * s; for (const L of [...M.done, M.dr]) { c.beginPath(); L.forEach((p, i) => i ? c.lineTo(x + p[0] * s, y + p[1] * s) : c.moveTo(x + p[0] * s, y + p[1] * s)); c.stroke(); }
      if (!M.end) { const S = M.L[M.k]; if (!M.pen) { c.strokeStyle = '#e2354f'; c.lineWidth = 2; c.beginPath(); c.arc(x + S[0][0] * s, y + S[0][1] * s, 8 + Math.sin(G.T * 6) * 2, 0, 7); c.stroke(); } else { const q = S[Math.min(S.length - 1, M.i + 4)]; c.fillStyle = 'rgba(226,53,79,.75)'; c.beginPath(); c.arc(x + q[0] * s, y + q[1] * s, 3.4, 0, 7); c.fill(); } const px = x + M.x * s, py = y + M.y * s; c.save(); c.translate(px, py - (M.pen ? 0 : 5)); c.rotate(.6); c.fillStyle = '#15171b'; c.beginPath(); c.moveTo(0, 0); c.lineTo(-4, -13); c.lineTo(-4, -74); c.lineTo(4, -74); c.lineTo(4, -13); c.fill(); c.fillStyle = '#d9b04a'; c.fillRect(-4, -30, 8, 4); c.beginPath(); c.moveTo(0, 0); c.lineTo(-2.4, -10); c.lineTo(2.4, -10); c.fill(); c.restore(); }
      if (M.wob > .03) bar(c, 24, h - 22, w - 48, 5, M.wob, '#e2354f'); });
  },
  leave() { mgOff(); letGo(); },
  targets() { return []; },
  hud(st, M) { return { txt: M.end ? 'S. Voss' : M.pen ? `${st.l}. Stay on the line` : `${st.l}. Put the pen down at the red ring`, bar: M.wob > .03 ? { l: 'Her hand shakes', f: M.wob, c: '#ff5f57' } : null }; }
};

/* ---------- a safe with a dial: right, left, right ---------- */
BL.safe = {
  enter(st, M) { tip('D turns to the right, A to the left. Short taps near the number', 'The stick turns the dial. Gently near the number'); M.a = 0; M.v = 0; M.n = 0; M.tk = 0; M.w = 0; M.turn = 0; M.tip = 0; M.open = 0; G.pose = { act: { pose: 'box', ph: 0, w: 1, quick: .3 }, a: st.face }; player.x = st.x; player.y = st.y; player.a = st.face; G.ctl = (dt, i) => { if (M.open) return; const u = Math.abs(i.r) > .1 ? i.r : 0; M.v += (u * Math.abs(u) * 3.1 - M.v) * Math.min(1, dt * (u ? 5 : 16)); M.a += M.v * dt; }; if (st.cam) G.cam = st.cam; },
  tick(st, M, dt) {
    // the dial has 40 numbers. turned to the right (clockwise) the numbers go down, like on the real ones
    const N = 40, no = ((-M.a / TAU * N) % N + N) % N, want = st.code[M.n], dir = M.n % 2 ? -1 : 1, d = Math.abs(((no - want + N * 1.5) % N) - N / 2); M.no = no; const k = Math.floor(no); if (k !== M.tk) { M.tk = k; sfx(d < 1.5 && Math.sign(M.v) === dir ? 'equip' : 'empty', .7); if (Math.sign(M.v) !== dir && Math.abs(M.v) > .3 && !M.open) M.wrong = 1; else if (Math.abs(M.v) > .3) { M.wrong = 0; M.turn = 1; } }
    if (M.open) { M.open += dt; if (M.open > 1.6) return true; } else { M.w = d < .62 && Math.abs(M.v) < .35 && M.turn && !M.wrong ? M.w + dt : 0; if (M.w > .55) { M.n++; M.w = 0; M.turn = 0; sfx('cuff'); const l = st.lines && st.lines[M.n - 1]; if (l) line(l[0], l[1]); if (M.n >= st.code.length) { M.open = .01; sfx('door'); } } M.tip += dt; if (M.tip > 24 && !M.told) { M.told = 1; line(...st.hint); } }
    const [w, h] = room(360, 330); mg(dt, w, h, (c, w, h) => { card(c, 0, 0, w, h, '#23282d', 16); const R = Math.min(w, h - 40) * .42, x = w / 2, y = R + 22; c.fillStyle = '#3a4148'; c.beginPath(); c.arc(x, y, R + 10, 0, 7); c.fill(); c.save(); c.translate(x, y); c.rotate(M.a); c.fillStyle = '#14171a'; c.beginPath(); c.arc(0, 0, R, 0, 7); c.fill(); for (let i = 0; i < N; i++) { const a = i / N * TAU - Math.PI / 2, b = i % 5 === 0; c.strokeStyle = '#e8ece8'; c.lineWidth = b ? 2.4 : 1.2; c.beginPath(); c.moveTo(Math.cos(a) * R * .95, Math.sin(a) * R * .95); c.lineTo(Math.cos(a) * R * (b ? .82 : .88), Math.sin(a) * R * (b ? .82 : .88)); c.stroke(); if (b) { c.save(); c.rotate(i / N * TAU); txt(c, String(i), 0, -R * .7, R * .15, '#e8ece8', 'center', 800); c.restore(); } } c.fillStyle = '#9aa3ab'; c.beginPath(); c.arc(0, 0, R * .42, 0, 7); c.fill(); c.fillStyle = '#6d767e'; for (let i = 0; i < 12; i++) { c.save(); c.rotate(i / 12 * TAU); c.fillRect(-2, -R * .42, 4, R * .12); c.restore(); } c.restore(); c.fillStyle = '#ff5b4a'; c.beginPath(); c.moveTo(x, y - R + 3); c.lineTo(x - 7, y - R - 12); c.lineTo(x + 7, y - R - 12); c.fill();
      for (let i = 0; i < 3; i++) { const q = x + (i - 1) * 62; card(c, q - 26, h - 34, 52, 26, i < M.n ? 'rgba(90,210,130,.35)' : i === M.n ? 'rgba(255,210,63,.25)' : 'rgba(255,255,255,.08)', 7); txt(c, i < M.n ? String(st.code[i]).padStart(2, '0') : i === M.n ? (dir > 0 ? '↻' : '↺') : '··', q, h - 20, 16, i < M.n ? '#7ee08a' : '#ffd23f', 'center', 900); } });
  },
  leave() { mgOff(); letGo(); },
  targets() { return []; },
  hud(st, M) { return { txt: M.open ? 'It opens' : `${st.l}. ${['First to the right', 'Now to the left', 'And to the right again'][Math.min(2, M.n || 0)]}`, tm: M.no !== undefined ? String(Math.floor(M.no)) : '' }; }
};

/* ---------- a candle, and Abuelita at the wheel ---------- */
BL.candle = {
  enter(st, M) { tip('A and D keep it straight. T: hand in front of the flame', 'Left and right keep it straight'); const c = M.c = VEH[st.car]; M.P = c && routePath(c.x, c.y, st.x, st.y); if (c) { c.pi = 0; M.pa = c.a; } M.a = .05; M.w = 0; M.fl = 1; M.ma = st.matches || 3; M.out = 0; M.breath = 6; M.inh = 0; M.hand = 0; M.u = 0; M.slow = 0; M.ti = 0; M.pv = 0; G.chauf = cast(st.who); JUANIN(true);
    G.ctl = (dt, i) => { M.u = i.r; const c = M.c; if (!c || !M.P) return; const p = G.chauf; if (p) { p.vh = !G.inCab; if (p.vh) { p.x = p.px = c.x; p.y = p.py = c.y; } } M.there = driveAlong(c, dt, M.P, st.v || 205, { care: 1, grip: 165 }) || M.there; const v = Math.hypot(c.vx, c.vy); M.slow = v < 24 && M.t > 4 ? M.slow + dt : 0; if (M.slow > 5) { M.slow = 0; const k = Math.min(M.P.p.length - 2, c.pi + 5), a = M.P.p[k], b = M.P.p[k + 1]; c.x = a[0]; c.y = a[1]; c.a = Math.atan2(b[1] - a[1], b[0] - a[0]); c.vx = Math.cos(c.a) * 90; c.vy = Math.sin(c.a) * 90; } }; },
  tick(st, M, dt) {
    const c = M.c; if (!c || c.gone || c.hp <= 0) return 'The orange car is wrecked'; if (!inCar()) return 'You got out. She did not even slow down'; c.hp = Math.max(c.hp, c.maxhp * .5); const v = Math.hypot(c.vx, c.vy), om = angDiff(c.a, M.pa) / Math.max(dt, .001); M.pa = c.a; const lat = clamp(om * v / 330, -1.3, 1.3), lon = clamp((v - M.pv) / Math.max(dt, .001) / 420, -1, 1); M.pv = v;
    if (M.out > 0) { M.out -= dt; if (M.out <= 0) { M.fl = .7; M.a = 0; M.w = 0; sfx('zip', .5); } } else {
      M.w += (Math.sin(M.a) * 2.5 + lat * 2.1 + lon * .25 * Math.sin(G.T) + .35 * Math.sin(G.T * 1.7) - M.u * 4.4) * dt; M.w *= Math.max(0, 1 - 1.25 * dt); M.a = clamp(M.a + M.w * dt, -1.5, 1.5); const t = Math.abs(M.a); M.fl = clamp(M.fl + (t > .5 ? -(t - .4) * .95 * ez(.2) : .16) * dt, 0, 1);
      // Juan breathes in, and then he breathes out
      M.hand = Math.max(0, M.hand - dt); if (M.inh > 0) { M.inh -= dt; if (M.inh <= 0) { sfx('whoosh'); if (M.hand > 0) { line('J', pick(['Rápido.', '...rápido?', 'Why is there a hand?']), 1.8); } else { M.fl -= .5; line('J', 'RÁPIDOOO!!!', 1.8); G.shake = 4; } M.breath = rnd(6, 10); } } else if ((M.breath -= dt) <= 0) { M.inh = 1.7; sfx('alert'); }
      if (t > 1.3) M.fl = 0; if (M.fl <= 0) { M.ma--; sfx('fail'); if (M.ma < 0) return st.lost || 'No matches left. Abuelita is looking at you'; M.out = 1.7; line('A', pick(st.cry || ['Otra vez.'])); } }
    setBtn(M.inh > 0 && M.hand <= 0 && M.out <= 0 ? { l: 'Hand in front of it', f: () => { M.hand = 2.2; sfx('equip'); setBtn(null); } } : null); const f = M.P ? (c.ps || 0) / M.P.len : 0, l = st.lines && st.lines[M.ti]; M.f = f; if (l && f > l[0] && M.inh <= 0) { M.ti++; line(l[1], l[2]); }
    mg(dt, 210, 214, (c, w, h) => { card(c, 0, 0, w, h, 'rgba(18,14,20,.86)', 16); const x = w / 2, y = h - 44; c.strokeStyle = 'rgba(255,255,255,.16)'; c.lineWidth = 2; for (const s of [-1, 1]) { c.beginPath(); c.moveTo(x, y); c.lineTo(x + Math.sin(.5) * s * 128, y - Math.cos(.5) * 128); c.stroke(); } c.save(); c.translate(x, y); c.rotate(M.a); c.fillStyle = '#f4ecd8'; c.beginPath(); c.roundRect(-15, -92, 30, 92, 5); c.fill(); c.fillStyle = 'rgba(200,180,140,.5)'; c.fillRect(6, -90, 9, 88); c.fillStyle = '#c8344a'; c.fillRect(-15, -30, 30, 9); c.strokeStyle = '#3a2a1c'; c.lineWidth = 3; c.beginPath(); c.moveTo(0, -92); c.lineTo(0, -101); c.stroke(); c.restore(); const tx = x + Math.sin(M.a) * 101, ty = y - Math.cos(M.a) * 101; if (M.fl > 0 && M.out <= 0) { const s = .35 + M.fl * .75, b = Math.sin(G.T * 13) * 3 - M.a * 16 - lat * 14; const g = c.createRadialGradient(tx, ty - 12 * s, 2, tx, ty - 10 * s, 46 * s); g.addColorStop(0, 'rgba(255,200,90,.75)'); g.addColorStop(1, 'rgba(255,150,40,0)'); c.fillStyle = g; c.fillRect(tx - 60, ty - 70, 120, 120); c.fillStyle = '#ffd06a'; c.beginPath(); c.moveTo(tx - 9 * s, ty - 4); c.quadraticCurveTo(tx - 12 * s, ty - 18 * s, tx + b * s, ty - 40 * s); c.quadraticCurveTo(tx + 12 * s, ty - 18 * s, tx + 9 * s, ty - 4); c.quadraticCurveTo(tx, ty + 4, tx - 9 * s, ty - 4); c.fill(); c.fillStyle = '#fff6d8'; c.beginPath(); c.ellipse(tx, ty - 10 * s, 4 * s, 9 * s, 0, 0, 7); c.fill(); } else { c.fillStyle = 'rgba(220,220,230,.4)'; for (let i = 0; i < 4; i++) { c.beginPath(); c.arc(tx + Math.sin(G.T * 3 + i) * 6, ty - 12 - i * 13, 4 + i * 2, 0, 7); c.fill(); } }
      if (M.hand > 0) { c.fillStyle = '#d99a72'; c.beginPath(); c.roundRect(tx - 34, ty - 40, 14, 50, 7); c.fill(); for (let i = 0; i < 4; i++) { c.beginPath(); c.roundRect(tx - 36 + i * 1.6, ty - 58 + i * 3, 5, 26, 3); c.fill(); } } for (let i = 0; i < (st.matches || 3); i++) { c.fillStyle = i < M.ma ? '#d9b27a' : 'rgba(255,255,255,.12)'; c.fillRect(16 + i * 12, h - 34, 4, 22); if (i < M.ma) { c.fillStyle = '#c8344a'; c.beginPath(); c.arc(18 + i * 12, h - 35, 4, 0, 7); c.fill(); } } bar(c, 70, h - 22, w - 86, 8, M.fl, M.fl < .35 ? '#ff5f57' : '#ffc35a'); if (M.inh > 0) txt(c, 'JUAN BREATHES IN', w / 2, 16, 12, '#ff7a6b', 'center', 900); }, innerWidth >= 760);
    if (M.there) return true;
  },
  leave(st, M) { mgOff(); setBtn(null); if (G.chauf) G.chauf.vh = false; G.chauf = null; JUANIN(false); if (M.c) { M.c.vx *= .3; M.c.vy *= .3; } letGo(); },
  targets(st) { return [{ x: st.x, y: st.y, col: '#ffd23f', lab: '!', r: 40 }]; },
  hud(st, M) { return { txt: M.out > 0 ? 'It went out. Another match...' : M.inh > 0 ? 'Juan is about to shout!' : `${st.l}. Left and right`, bar: { l: 'The flame', f: M.fl ?? 1, c: M.fl < .35 ? '#ff5f57' : '#ffc35a' } }; }
};
let juanIn = null; export const onJuanIn = f => { juanIn = f; }; const JUANIN = on => juanIn && juanIn(on);

/* ---------- a church, an organ, and a man who can only shout ---------- */
BL.hush = {
  enter(st, M) {
    tip('T lets him shout', 'The yellow button lets him shout'); M.p = .15; M.ok = 0; M.sh = 0; M.q = []; let t = 2.2; for (let i = 0; i < 24; i++) { const q = rnd(2.2, 4.2), l = rnd(1.9, 3) - Math.min(.7, i * .06); M.q.push([t, t + l]); t += l + q; } M.tt = 0; M.cd = 0; M.on = 0; M.look = 0; G.pose = { mode: 'sit', act: null, a: 0 }; G.pose2 = { mode: 'sit', act: null, a: 0 }; if (st.on2) st.on2(M); if (st.cam) G.cam = st.cam(M); G.ctl = () => { player.moving = false; if (st.hold) st.hold(M); }; },
  tick(st, M, dt) {
    M.tt += dt; M.cd -= dt; const T = M.tt, lv = t => { let v = .12 + .06 * Math.sin(t * 1.9); for (const [a, b] of M.q) if (t > a - .5 && t < b + .6) v = Math.max(v, smooth(a - .5, a, t) * (1 - smooth(b, b + .6, t))); return v; }, now = lv(T); M.lv = now; if ((M.on -= dt) <= 0) { M.on = .24; sfx('organ', now); }
    M.p += dt * (st.v || .085) * ez(.1) * (1 + M.ok * .09); const oops = () => { M.sh++; M.p = .25; M.look = 2.4; G.shake = 3; sfx('honk'); if (M.sh < 3) line(...st.oops[(M.sh - 1) % st.oops.length]); if (st.turn) st.turn(M); };
    if (M.look > 0) M.look -= dt; if (M.p >= 1) { line('J', 'RÁPIDOOOOO!!!', 2); oops(); } if (M.sh >= 3) return st.lost || 'The priest is pointing at the door';
    if (M.ok >= (st.n || 5) && M.cd <= .2) return true;
    setBtn(M.cd <= 0 && M.p > .34 && M.ok < (st.n || 5) ? { l: 'Let him shout', f: () => { if (M.cd > 0) return; M.cd = 1.5; setBtn(null); if (M.lv > .6) { M.ok++; M.p = 0; sfx('pickup'); line('J', pick(['RÁPIDO!', 'SEÑOR! RÁPIDO!', 'AMÉN! RÁPIDO!', 'HOSANNA RÁPIDO!']), 1.6); if (st.lines && st.lines[M.ok - 1]) { const l = st.lines[M.ok - 1]; setTimeout(() => { if (G.mission === M) line(l[0], l[1]); }, 1500); } } else { line('J', 'RÁPIDO!', 1.4); oops(); } } } : null);
    const [w] = room(420, 120); mg(dt, w, 116, (c, w, h) => { card(c, 0, 0, w, h, 'rgba(20,16,26,.88)', 14); const X = t => 16 + (t - T + 1) / 6 * (w - 32); c.beginPath(); c.moveTo(16, 66); for (let i = 0; i <= 80; i++) { const t = T - 1 + i / 80 * 6; c.lineTo(X(t), 66 - lv(t) * 44); } c.lineTo(w - 16, 66); c.closePath(); const g = c.createLinearGradient(0, 20, 0, 66); g.addColorStop(0, '#ffd06a'); g.addColorStop(1, 'rgba(255,170,70,.15)'); c.fillStyle = g; c.fill(); c.strokeStyle = now > .6 ? '#7ee08a' : '#ff9f6b'; c.lineWidth = 3; c.beginPath(); c.moveTo(X(T), 14); c.lineTo(X(T), 70); c.stroke(); txt(c, now > .6 ? 'NOW!' : 'THE ORGAN', X(T) + 8, 18, 12, now > .6 ? '#7ee08a' : '#c9b8a8'); txt(c, 'Juan', 16, 88, 14, '#fff'); bar(c, 60, 83, w - 180, 11, M.p, M.p > .75 ? '#ff5f57' : M.p > .5 ? '#ff9f1c' : '#7fb8ff'); for (let i = 0; i < 3; i++) { c.fillStyle = i < M.sh ? '#ff5f57' : 'rgba(255,255,255,.16)'; c.beginPath(); c.arc(w - 96 + i * 17, 89, 6, 0, 7); c.fill(); } txt(c, `${M.ok}/${st.n || 5}`, w - 14, 89, 15, '#7ee08a', 'right'); });
  },
  leave(st) { mgOff(); setBtn(null); letGo(); if (st.off2) st.off2(); },
  targets() { return []; },
  hud(st, M) { return { txt: M.look > 0 ? 'Everybody is looking at you' : `${st.l}`, bar: M.sh ? { l: `${M.sh} of 3 dirty looks`, f: M.sh / 3, c: '#ff5f57' } : null }; }
};

/* ---------- a slow drive with somebody who has something to tell ---------- */
BL.cruise = {
  enter(st, M) { M.i = 0; M.tt = 0; M.fast = 0; M.lt = 0; M.nag = 0; setBtn(null); },
  tick(st, M, dt) {
    const q = ppos(), v = spd(), L = st.lines, l = L[M.i], with_ = !st.with || player.car === VEH[st.with]; if (!with_) { M.v = 0; M.talks = false; return; } const lo = 18, hi = st.v || 118, d = dist(q.x, q.y, st.x, st.y), here = M.here = d < (st.r || 90); M.v = v; M.talks = (v > lo || here) && v < hi && M.fast < .2; M.fast = clamp(M.fast + (v > hi ? 1 : -.8) * dt, 0, 1.5); M.nag -= dt; if (l) { if (!M.live) { if (M.talks) { M.live = Math.max(2.6, l[1].length * .064); line(l[0], l[1], M.live + .2); } } else { M.live -= dt * (v < hi * 1.35 ? 1 : .2); if (M.live <= 0) { M.live = 0; M.i++; if (l[2]) l[2](); } } }
    if (l && M.fast > 1.1 && M.nag <= 0) { M.nag = 8; line(...pick(st.fast)); M.live = 0; } else if (l && !here && v < 5 && (M.lt += dt) > 7) { M.lt = 0; line(...pick(st.stop)); } else if (v > 5) M.lt = 0;
    if (here) { if (!l && v < 60) return true; if (l && !M.told) { M.told = 1; line(...st.round); } }
  },
  leave() { },
  targets(st) { const c = st.with && VEH[st.with]; return c && player.car !== c ? [{ x: c.x, y: c.y, col: '#ffd23f', lab: '!', r: 26 }] : [{ x: st.x, y: st.y, col: '#ffd23f', lab: '!', r: 45 }]; },
  hud(st, M) { const n = st.lines.length; return { txt: st.with && player.car !== VEH[st.with] ? 'Get back in the car' : M.i >= n ? `${st.l}` : M.v > (st.v || 118) ? 'Slower. He only talks when it is slow' : M.here ? 'You are there. Let him finish' : M.v < 18 ? 'Keep rolling, nice and slowly' : `${st.l}. Slowly`, bar: { l: st.name || 'His story', f: (M.i || 0) / n, c: M.talks ? '#7ee08a' : '#ff9f1c' } }; }
};

/* ---------- a road under a crane whose driver does not like you ---------- */
const BOXC = ['#8e3b2c', '#24507a', '#2f6b4a', '#c9762b', '#8b9197'], BX = 58, BZ = 23, BH = 29; const boxes = []; let shadeM = null;
const box = i => boxes[i] || (boxes[i] = (() => { const c = BOXC[i % 5], P = [bx(BX, BH, BZ, 0, BH / 2, 0, c)]; for (let k = 0; k < 13; k++) for (const s of [-1, 1]) P.push(bx(1.4, BH - 3, .8, -BX / 2 + 3 + k * 4.3, BH / 2, s * (BZ / 2 + .2), c)); for (const x of [-1, 1]) for (const z of [-1, 1]) P.push(bx(1.8, BH, 1.8, x * (BX / 2 - .5), BH / 2, z * (BZ / 2 - .5), '#2b2f33')); P.push(bx(.6, BH - 4, 1, BX / 2 + .4, BH / 2, 0, '#d9dcdf'), bx(BX, .6, BZ, 0, BH, 0, '#3a3f45')); const m = join(P); m.visible = false; return m; })());
const shade = []; const shadow = i => shade[i] || (shade[i] = (() => { shadeM = shadeM || canvasTex(128, 64, c => { c.fillStyle = 'rgba(10,8,12,.86)'; c.fillRect(6, 6, 116, 52); c.strokeStyle = '#ff4b3a'; c.lineWidth = 6; c.strokeRect(6, 6, 116, 52); }); const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: shadeM, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 })); m.renderOrder = 5; m.visible = false; scene.add(m); return m; })());
const FALL = 1.7;   // seconds from the shadow to the bang
BL.gauntlet = {
  enter(st, M) { G.calm = .25; const q = VEH[st.car] || ppos(), c = VEH[st.car]; if (c) c.maxhp = c.hp = c.maxhp * ez(-.25); M.P = routePath(q.x, q.y, st.x, st.y); M.i = 0; M.D = []; M.nx = 1.6; M.n = 0; M.hits = 0; M.tt = 0; M.k = 0; },
  tick(st, M, dt) {
    const q = ppos(); if (!inCar()) { M.foot = (M.foot || 0) + dt; if (M.foot > 9) return 'On foot, under a crane. No'; } else M.foot = 0; if (!M.P) return true; const a = along(M.P, q.x, q.y, M.i); M.i = a[0]; M.ps = a[1]; M.off = a[2]; const v = spd();
    if (v > 45) M.nx -= dt; if (M.nx <= 0 && M.k < (st.max || 26) && M.P.len - M.ps > 120) { M.nx = rnd(.75, 1.25) * (st.gap || 1) * ez(-.2); const lead = clamp(v, 60, 260) * (FALL - .1) + rnd(-24, 95), s = Math.min(M.P.len - 30, M.ps + lead); let j = M.i; while (j < M.P.p.length - 2 && M.P.cum[j] < s) j++; const A = M.P.p[j], B = M.P.p[j + 1], h = Math.atan2(B[1] - A[1], B[0] - A[0]), o = rnd(-22, 22), x = A[0] - Math.sin(h) * o, y = A[1] + Math.cos(h) * o; if (!buildingAt(x, y)) { M.D.push({ x, y, a: h + (Math.random() < .3 ? rnd(-.5, .5) + Math.PI / 2 : rnd(-.3, .3)), t: FALL, k: M.k++ % 12, down: 0 }); sfx('swing', .8); } }
    for (const d of M.D) { const m = box(d.k), s = shadow(d.k), g = groundH(d.x, d.y); if (d.t > 0) { d.t -= dt; const f = clamp(1 - d.t / FALL, 0, 1); s.visible = true; s.position.set(d.x, g + .35, d.y); s.rotation.y = -d.a; s.scale.set(BX * (.45 + f * .55), 1, BZ * (.45 + f * .55)); m.visible = true; m.position.set(d.x, g + 330 * Math.pow(d.t / FALL, 1.5), d.y); m.rotation.set(0, -d.a + d.t * .3, 0); if (d.t <= 0) { d.down = 5; m.position.y = g; m.rotation.y = -d.a; s.visible = false; sfx('boom', .6); G.shake = Math.max(G.shake || 0, 14 * clamp(1 - dist(d.x, d.y, q.x, q.y) / 420, 0, 1)); hit(d, 50); } continue; } d.down -= dt; if (d.down > 0) hit(d, 14); else m.visible = false; }
    function hit(d, dm) { const c = player.car; if (!c) return; const dx = c.x - d.x, dy = c.y - d.y, ca = Math.cos(d.a), sa = Math.sin(d.a), u = dx * ca + dy * sa, w = -dx * sa + dy * ca, hx = BX / 2 + 15, hz = BZ / 2 + 12; if (Math.abs(u) > hx || Math.abs(w) > hz) return; const pu = hx - Math.abs(u), pw = hz - Math.abs(w); if (pu < pw) { c.x += ca * Math.sign(u || 1) * pu; c.y += sa * Math.sign(u || 1) * pu; } else { c.x += -sa * Math.sign(w || 1) * pw; c.y += ca * Math.sign(w || 1) * pw; } const sp = Math.hypot(c.vx, c.vy); if (dm > 50) { c.hp -= dm; M.hits++; sfx('crash', 1.4); const l = st.ow && st.ow[(M.hits - 1) % st.ow.length]; if (l) line(l[0], l[1], 2.4); c.vx *= .25; c.vy *= .25; } else if (sp > 60) { c.hp -= Math.min(12, (sp - 60) * .07); sfx('crash', .8); c.vx *= -.25; c.vy *= -.25; } }
    M.D = M.D.filter(d => d.t > 0 || d.down > 0); const l = st.lines && st.lines[M.tt]; if (l && M.ps / M.P.len > l[0]) { M.tt++; line(l[1], l[2]); } if (dist(q.x, q.y, st.x, st.y) < (st.r || 110)) return true;
  },
  leave() { G.calm = 0; for (const m of [...boxes, ...shade]) if (m) m.visible = false; },
  targets(st) { return [{ x: st.x, y: st.y, col: '#ffd23f', lab: '!', r: st.r || 110 }]; },
  hud(st, M) { const c = inCar() ? player.car : null; return { txt: c ? `${st.l}. Watch the shadows` : 'Back in the car!', bar: c ? { l: 'The car', f: c.hp / c.maxhp, c: c.hp < c.maxhp * .35 ? '#ff5f57' : '#7ee08a' } : null }; }
};

/* ---------- a walk with somebody who talks ---------- */
BL.stroll = {
  enter(st, M) { M.f = 0; M.i = 0; M.live = 0; M.wait = 0; M.nag = 6; const p = cast(st.who); if (!p) return; const at = f => val(st.path)(f); p.brain = (p, dt) => { const l = st.lines[M.i], go = l ? l[2] || 0 : 1, d = dist(p.x, p.y, player.x, player.y), v = 30, t = at(clamp(M.f, 0, 1)); if (M.f < go && d < 84) { M.f = Math.min(1, M.f + v * dt / st.len); p.pm = 'walk'; const q = at(M.f); p.a += clamp(angDiff(Math.atan2(q.y - p.y, q.x - p.x), p.a), -5 * dt, 5 * dt); p.x = p.px = q.x; p.y = p.py = q.y; p.ph += dt * v * .21; } else { p.pm = M.live > 0 && l && l[0] === st.who ? 'talk' : 'idle'; const b = Math.atan2(player.y - p.y, player.x - p.x); p.a += clamp(angDiff(b, p.a), -4 * dt, 4 * dt); } void t; }; },
  tick(st, M, dt) {
    const p = cast(st.who); if (!p) return true; const l = st.lines[M.i], d = dist(p.x, p.y, player.x, player.y); M.d = d; if (l) { if (M.live > 0) { if (d < 95) M.live -= dt; if (M.live <= 0) { M.i++; M.gap = .35; if (l[3]) l[3](); } } else { M.gap = (M.gap || 0) - dt; if (M.f >= (l[2] || 0) && d < 62 && M.gap <= 0) { M.live = Math.max(2.5, l[1].length * .064); line(l[0], l[1], M.live + .3); } } }
    M.nag -= dt; if (d > 92 && M.nag <= 0) { M.nag = 9; line(...pick(st.far)); } if (!l && (M.done = (M.done || 0) + dt) > .6) return true;
  },
  leave(st) { const p = cast(st.who); if (p) { p.brain = null; p.pm = p.rest || 'idle'; } },
  targets(st) { const p = cast(st.who); return p ? [{ x: p.x, y: p.y, col: '#ffd23f', lab: '', r: 12 }] : []; },
  hud(st, M) { return { txt: M.d > 80 ? 'Stay close to her' : st.l, bar: { l: st.name || 'The walk', f: (M.i || 0) / st.lines.length, c: '#c9a4ff' } }; }
};

/* ---------- no brakes ---------- */
BL.nobrakes = {
  enter(st, M) { G.calm = .5; M.v = (st.v0 || 205) * ez(.05); M.ti = 0; M.nag = 5; M.d0 = 1; const q = ppos(); M.d0 = dist(q.x, q.y, st.x, st.y); },
  tick(st, M, dt) {
    if (!inCar()) { M.out = (M.out || 0) + dt; return M.out > (M.was ? 1.2 : 15) ? 'You jumped out. The car did not stop' : undefined; } M.was = 1; M.out = 0; const c = player.car, sp = Math.hypot(c.vx, c.vy); if (M.t > 1.6) { if (c.inp.b > 0 && (M.nag -= dt) <= 0) { M.nag = 4; line(...pick(st.pedal)); sfx('empty'); } c.inp.b = 0; c.inp.h = 0; c.inp.t = sp < M.v ? 1 : c.inp.t; if (sp < M.v && sp > 20) { const k = 60 * dt; c.vx += Math.cos(c.a) * k; c.vy += Math.sin(c.a) * k; } }
    const l = st.lines && st.lines[M.ti], q = ppos(), d = dist(q.x, q.y, st.x, st.y); M.d = d; if (l && 1 - d / M.d0 > l[0]) { M.ti++; line(l[1], l[2]); } if (sp < 26 && M.t > 5) { M.st = (M.st || 0) + dt; if (M.st > 2.5) c.vx += Math.cos(c.a) * -120 * dt, c.vy += Math.sin(c.a) * -120 * dt; } else M.st = 0; if (d < (st.r || 60)) { if (st.pass) return true; sfx('crash', .6); G.shake = 8; c.vx *= .08; c.vy *= .08; if (st.soft) st.soft(c); return true; }
  },
  leave() { G.calm = 0; },
  targets(st) { return [{ x: st.x, y: st.y, col: '#ffd23f', lab: '!', r: st.r || 60 }]; },
  hud(st, M) { const c = inCar() ? player.car : null; return { txt: c ? st.l : 'Into the car!', tm: M.d ? `${Math.round(M.d / K / 10) * 10} m` : '', bar: c ? { l: 'The car', f: c.hp / c.maxhp, c: c.hp < c.maxhp * .35 ? '#ff5f57' : '#7ee08a' } : null }; }
};

/* ---------- a lie detector, and a voice in his ear ---------- */
const wrap = (c, t, w) => { const o = []; let l = ''; for (const q of t.split(' ')) { if (l && c.measureText(l + ' ' + q).width > w) { o.push(l); l = q; } else l = l ? l + ' ' + q : q; } o.push(l); return o; };
BL.pulse = {
  enter(st, M) { tip('W and S choose, T whispers it', 'Up and down choose an answer'); M.i = 0; M.heat = .12; M.sel = 0; M.ph = 'ask'; M.tt = 0; M.cy = 0; M.beat = 0; M.tr = []; M.good = 0; M.rec = []; if (st.cam) G.cam = st.cam; G.pose = st.pose || { act: { pose: 'phone', ph: 0, w: 1, phone: true, quick: .3 } }; G.ctl = (dt, i) => { player.moving = false; const u = Math.abs(i.f) > .5 ? -Math.sign(i.f) : Math.abs(i.r) > .5 ? Math.sign(i.r) : 0; if (!u) { M.cy = 0; return; } if (M.cy <= 0) { M.cy = .3; if (M.ph === 'pick') { M.sel = (M.sel + u + 3) % 3; sfx('empty'); } } M.cy -= dt; }; },
  tick(st, M, dt) {
    const Q = st.qs[M.i]; M.tt += dt; M.beat += dt * (1.1 + M.heat * 2.1); if (M.beat >= 1) { M.beat -= 1; M.pk = .22; sfx('step', .5 + M.heat); } M.pk = Math.max(0, (M.pk || 0) - dt); M.tr.push(M.pk > .11 ? 1 + M.heat : M.pk > 0 ? -.45 - M.heat * .4 : Math.sin(G.T * 3) * .05); if (M.tr.length > 110) M.tr.shift(); if (M.heat >= 1) return st.lost || 'The needle jumped off the paper';
    if (M.ph === 'ask') { setBtn(null); if (!M.asked) { M.asked = 1; line(st.by, Q.q, Math.max(2.2, Q.q.length * .062)); } if (M.tt > Math.max(1.8, Q.q.length * .05)) { M.ph = 'pick'; M.tt = 0; M.sel = 0; M.asked = 0; } }
    else if (M.ph === 'pick') { const go = k => { const a = k < 0 ? st.none : Q.a[k]; M.rec.push(k); M.ph = 'say'; M.tt = 0; setBtn(null); line(st.who, a[2], 2.8); M.dh = a[1] > 0 ? a[1] * ez(.2) : a[1]; sfx(a[1] > .15 ? 'fail' : 'pickup'); }; setBtn({ l: 'Whisper it', f: () => { if (M.ph === 'pick') go(M.sel); } }); if (M.tt > (st.think || 10) * ez(-.25)) go(-1); }
    else if (M.ph === 'say') { M.heat = clamp(M.heat + M.dh * dt / 1.6 * (M.tt < 1.6 ? 1 : 0), 0, 1); if (M.tt > 3) { if (Q.then) line(...Q.then, 2.6); M.ph = 'breathe'; M.tt = 0; M.cd = 0; } }
    else { const r = .5 - .5 * Math.cos(M.tt * TAU / 1.9); M.r = r; M.cd -= dt; setBtn(M.cd <= 0 ? { l: 'Breathe in', f: () => { if (M.ph !== 'breathe' || M.cd > 0) return; M.cd = .8; if (r > .8) { M.heat = Math.max(.05, M.heat - .11); M.good++; M.fl = .4; sfx('pickup'); } else { M.heat = Math.min(.98, M.heat + .05); sfx('empty'); } } } : null); if (M.tt > 6.2) { M.i++; M.ph = 'ask'; M.tt = 0; if (!st.qs[M.i]) { if (st.end) st.end(M); return true; } } } M.fl = Math.max(0, (M.fl || 0) - dt);
    const [w, h] = room(460, 300); mg(dt, w, h, (c, w, h) => { card(c, 0, 0, w, h, 'rgba(14,20,18,.93)', 14); const ty = 48, hot = M.heat > .7; c.strokeStyle = 'rgba(120,255,170,.13)'; c.lineWidth = 1; for (let i = 0; i < 9; i++) { c.beginPath(); c.moveTo(12, 14 + i * 8.5); c.lineTo(w - 74, 14 + i * 8.5); c.stroke(); } c.strokeStyle = hot ? '#ff6b5b' : '#7dffa8'; c.lineWidth = 2.4; c.beginPath(); M.tr.forEach((v, i) => { const x = 12 + i * (w - 88) / 109, y = ty - v * 22; i ? c.lineTo(x, y) : c.moveTo(x, y); }); c.stroke(); txt(c, String(Math.round(64 + M.heat * 116)), w - 14, 40, 32, hot ? '#ff6b5b' : '#7dffa8', 'right', 900); txt(c, 'PULSE', w - 14, 66, 11, '#9fb8a8', 'right'); bar(c, 12, 88, w - 24, 6, M.heat, hot ? '#ff5f57' : M.heat > .45 ? '#ffb23f' : '#7ee08a');
      if (M.ph === 'breathe') { const y = 100 + (h - 106) / 2, R = Math.min(62, (h - 124) / 2); c.strokeStyle = M.r > .8 ? '#7ee08a' : 'rgba(255,255,255,.35)'; c.lineWidth = 4; c.beginPath(); c.arc(w / 2, y, R, 0, 7); c.stroke(); c.fillStyle = M.fl > 0 ? '#7ee08a' : 'rgba(127,184,255,.7)'; c.beginPath(); c.arc(w / 2, y, Math.max(4, R * (.16 + M.r * .84)), 0, 7); c.fill(); txt(c, M.r > .8 ? 'NOW' : '...', w / 2, y, 16, '#0c1410', 'center', 900); return; }
      c.font = '700 15px Outfit,sans-serif'; const L = wrap(c, `"${Q.q}"`, w - 28); L.forEach((t, i) => txt(c, t, 14, 112 + i * 18, 15, '#ffe9b8', 'left', 700)); if (M.ph === 'ask') return; const y0 = 112 + L.length * 18 + 4, H = (h - y0 - 14) / 3; Q.a.forEach((a, i) => { const on = i === M.sel; card(c, 12, y0 + i * H, w - 24, H - 5, on ? 'rgba(255,210,63,.24)' : 'rgba(255,255,255,.07)', 8); if (on) { c.strokeStyle = '#ffd23f'; c.lineWidth = 2; c.stroke(); } let s = 15; c.font = `700 ${s}px Outfit,sans-serif`; while (s > 10 && c.measureText(a[0]).width > w - 48) { s--; c.font = `700 ${s}px Outfit,sans-serif`; } txt(c, a[0], 24, y0 + i * H + (H - 5) / 2, s, on ? '#fff' : '#cfd6d2', 'left', 700); }); if (M.ph === 'pick') bar(c, 12, h - 9, w - 24, 4, 1 - M.tt / (st.think || 10), '#ffd23f'); }, innerWidth >= 760 && innerHeight >= 560);
  },
  leave() { mgOff(); setBtn(null); letGo(); },
  targets() { return []; },
  hud(st, M) { return { txt: M.ph === 'breathe' ? 'Tell him to breathe when the circle is full' : M.ph === 'pick' ? 'What should he say?' : st.l, tm: `${Math.min((M.i || 0) + 1, st.qs.length)}/${st.qs.length}` }; }
};

/* ---------- a telescope over a square: who does not belong there? ---------- */
const _v = new THREE.Vector3(), _w = new THREE.Vector3();
BL.watch = {
  enter(st, M) { if (player.mode === 'car') exitCar(); tip('W A S D move the telescope, T takes a photo', 'The stick moves the telescope'); const A = val(st.at), T = val(st.aim); player.x = A.x; player.y = A.y; M.yaw = Math.atan2(T.y - A.y, T.x - A.x); player.a = camS.yaw = M.yaw; M.p = st.pitch ?? .12; M.y0 = M.yaw; M.folk = st.folk(M); M.found = []; M.bad = 0; M.left = (st.secs || 80) * ez(-.25); M.cap = null; M.capT = 0; M.fl = 0; G.pose = { act: { pose: 'film', ph: 0, w: 1, phone: true, quick: .3 } }; const h = A.h; G.camNear = true;
    G.ctl = (dt, i) => { M.yaw = clamp(M.yaw + i.r * Math.abs(i.r) * .42 * dt, M.y0 - .9, M.y0 + .9); M.p = clamp(M.p - i.f * Math.abs(i.f) * .24 * dt, -.05, .6); }; G.cam = () => { const y = M.yaw + .0016 * Math.sin(G.T * 1.4), p = M.p + .0012 * Math.sin(G.T * 1.9); camera.position.set(A.x, h, A.y); camera.lookAt(A.x + Math.cos(y) * 100, h - Math.tan(p) * 100, A.y + Math.sin(y) * 100); fov(tall() ? 17 : st.fov || 13); camS.yaw = y; }; },
  tick(st, M, dt) {
    M.left -= dt; if (M.left <= 0) return st.late || 'They finished their coffee and left'; let b = null, be = 1; const dir = camera.getWorldDirection(_w); for (const f of M.folk) { const p = cast(f.k); if (!p) continue; const e = Math.acos(clamp(_v.set(p.x, groundH(p.x, p.y) + 14, p.y).sub(camera.position).normalize().dot(dir), -1, 1)); if (e < be) { be = e; b = f; } } const on = be < (st.wide || .021) ? b : null; M.capT = on && on === M.cap ? M.capT + dt : 0; M.cap = on; M.fl = Math.max(0, M.fl - dt * 3);
    if (M.end) { M.end += dt; if (M.end > 1.6) return true; }
    setBtn(on && !M.found.includes(on.k) && !on.no && !M.end ? { l: 'Take a photo', f: () => { if (M.end) return; M.fl = 1; sfx('shutter'); if (on.yes) { M.found.push(on.k); sfx('pickup'); if (on.say) line(...on.say); if (M.found.length >= st.n) { M.end = .01; setBtn(null); } } else { M.bad++; on.no = 1; sfx('empty'); line(...(on.say || st.wrong[(M.bad - 1) % st.wrong.length])); } } } : null); if (M.bad >= 3) return st.lost || 'That was the last photo on the card';
    const [cw] = room(520, 70); mg(dt, cw, 66, (c, w, h) => { card(c, 0, 0, w, h, 'rgba(12,14,18,.82)', 12); const on = M.cap; let z = 15; const t = on ? M.capT > .25 ? on.t : '...' : 'Point the telescope at somebody'; c.font = `700 ${z}px Outfit,sans-serif`; while (z > 10 && c.measureText(t).width > w - 24) { z--; c.font = `700 ${z}px Outfit,sans-serif`; } txt(c, t, w / 2, 24, z, on ? M.found.includes(on.k) ? '#7ee08a' : '#ffe9b8' : '#aab4bd', 'center', 700); for (let i = 0; i < st.n; i++) { c.fillStyle = i < M.found.length ? '#7ee08a' : 'rgba(255,255,255,.18)'; c.beginPath(); c.arc(w / 2 - (st.n - 1) * 11 + i * 22, 48, 6, 0, 7); c.fill(); } for (let i = 0; i < 3; i++) { c.fillStyle = i < M.bad ? '#ff5f57' : 'rgba(255,255,255,.12)'; c.fillRect(w - 20 - i * 13, 43, 9, 9); } }); scope(true, M.fl);
  },
  leave(st) { mgOff(); setBtn(null); scope(false); letGo(); G.camNear = false; if (st.done) st.done(); },
  targets() { return []; },
  hud(st, M) { return { txt: `${st.l}. ${(M.found || []).length} of ${st.n}`, tm: M.left !== undefined ? `${Math.max(0, Math.ceil(M.left))} s` : '' }; }
};
// the black tube of the telescope: a round hole in the middle of the screen
let tube = null; function scope(on, fl = 0) { if (!tube) { if (!on) return; tube = document.createElement('div'); tube.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:1'; document.body.appendChild(tube); } tube.style.display = on ? 'block' : 'none'; if (on) tube.style.background = `radial-gradient(circle at 50% 50%,rgba(255,255,255,${(fl * .8).toFixed(2)}) 0,rgba(255,255,255,${(fl * .8).toFixed(2)}) ${Math.min(innerWidth, innerHeight) * .4}px,#05060a ${Math.min(innerWidth, innerHeight) * .425}px)`; }

/* ---------- a bus: whoever stands at the stop thinks it is theirs ---------- */
BL.bus = {
  enter(st, M) { M.pax = M.pax || 0; M.S = val(st.stops).map((s, i) => { const k = 'pax' + i, p = put(k, s.x, s.y, s.a || 0, 'idle', { n: s.n || 'Passenger', m: s.m }); p.rest = 'idle'; return { ...s, k, t: 0 }; }); M.ti = 0; },
  tick(st, M, dt) {
    const q = ppos(), c = inCar() ? player.car : null, on = c && c === VEH[st.car], v = spd(); if (!on) { M.on = 0; return; } M.on = 1;
    for (const s of M.S) { const p = cast(s.k); if (s.in || !p) continue; const d = dist(q.x, q.y, p.x, p.y); if (d < 78 && v < 16) { s.t += dt; if (!s.said) { s.said = 1; p.pm = 'wave'; } if (s.t > .7) { s.in = 1; M.pax++; G.cash += 3; sfx('cash'); line(s.n || 'Passenger', s.say, 3.4); away(s.k); } } else { s.t = 0; if (d < 170 && v > 90 && !s.cry) { s.cry = 1; say(p, pick(['HEY! That is MY bus!', 'I have a TICKET!', 'Typical. TYPICAL!']), true); } } }
    const f = 1 - dist(q.x, q.y, st.x, st.y) / (M.d0 || (M.d0 = dist(q.x, q.y, st.x, st.y) || 1)), l = st.lines && st.lines[M.ti]; if (l && f > l[0]) { M.ti++; line(l[1], l[2]); } if (dist(q.x, q.y, st.x, st.y) < (st.r || 130)) return true;
  },
  leave(st, M) { for (const s of M.S || []) if (!s.in) away(s.k, true); },
  targets(st, M) { const c = VEH[st.car]; if (c && player.car !== c) return [{ x: c.x, y: c.y, col: '#ffd23f', lab: '!', r: 40 }]; return [{ x: st.x, y: st.y, col: '#ffd23f', lab: '!', r: 60 }, ...(M.S || []).filter(s => !s.in).map(s => ({ x: s.x, y: s.y, col: '#4cc9ff', lab: 'H', r: 20, dot: 1 }))]; },
  hud(st, M) { return { txt: M.on ? `${st.l}${M.pax ? `. ${M.pax} on board` : ''}` : 'Get into the bus', tm: M.pax ? `+$${M.pax * 3}` : '' }; }
};

/* ---------- park something big across a road ---------- */
// a bus needs room: half across counts as across
let pad = null;
BL.block = {
  enter(st, M) { if (!pad) { pad = new THREE.Mesh(new THREE.PlaneGeometry(128, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: canvasTex(256, 80, c => { c.clearRect(0, 0, 256, 80); c.fillStyle = 'rgba(255,210,63,.2)'; c.fillRect(0, 0, 256, 80); c.strokeStyle = '#ffd23f'; c.lineWidth = 7; c.setLineDash([22, 12]); c.strokeRect(5, 5, 246, 70); }), transparent: true, depthWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 })); pad.renderOrder = 5; scene.add(pad); } pad.visible = true; pad.position.set(st.x, groundH(st.x, st.y) + .5, st.y); pad.rotation.y = -st.a; M.left = (st.secs || 60) * ez(-.25); M.ok = 0; },
  tick(st, M, dt) { M.left -= dt; if (M.left <= 0) return st.late || 'The van drove past you'; const c = inCar() ? player.car : null; if (!c || c !== VEH[st.car]) { M.w = 'Back into the bus!'; return; } const d = dist(c.x, c.y, st.x, st.y), a = Math.abs(angDiff(c.a, st.a)), al = Math.min(a, Math.PI - a), v = spd(); M.w = d > 92 ? 'Drive onto the yellow box' : al > .74 ? 'Turn it across the road' : v > 14 ? 'Stop' : ''; pad.material.color.setHex(M.w ? 0xffffff : 0x7dff9a); M.ok = M.w ? 0 : M.ok + dt; if (M.ok > .8) return true; },
  leave() { if (pad) pad.visible = false; },
  targets(st) { const c = VEH[st.car]; return c && player.car !== c ? [{ x: c.x, y: c.y, col: '#ffd23f', lab: '!', r: 40 }] : [{ x: st.x, y: st.y, col: '#ffd23f', lab: '!', r: 40 }]; },
  hud(st, M) { return { txt: M.w ? `${st.l}. ${M.w}` : `${st.l}. Hold it...`, tm: `${Math.max(0, Math.ceil(M.left || 0))} s` }; }
};

/* ---------- a steel door, a drill that gets hot, and people who want you to stop ---------- */
BL.drill = {
  enter(st, M) { BL.defend.enter(st, M); M.waitT = st.first || 7; M.pr = 0; M.heat = 0; M.jam = 0; M.on = false; M.zz = 0; M.ti = 0; },
  tick(st, M, dt) {
    const r = BL.defend.tick(st, M, dt); if (typeof r === 'string') return r; const at = val(st.at), here = player.mode === 'foot' && dist(player.x, player.y, at.x, at.y) < (st.ar || 17); if (!here || player.moving || player.downT > 0) M.on = false; if (M.jam > 0) { M.jam -= dt; M.on = false; }
    setBtn(here && M.jam <= 0 ? { l: M.on ? 'Take it off' : 'Drill', f: () => { M.on = !M.on; if (M.on) sfx('zap'); } } : null); M.here = here;
    if (M.on) { M.pr += dt / (st.t || 24); M.heat += dt * .23; if ((M.zz -= dt) <= 0) { M.zz = .22; sfx('zap', .4); G.shake = Math.max(G.shake || 0, 1.2); for (let i = 0; i < 3; i++) part(at.x, at.y, KERB + 13, rnd(-60, 60), rnd(-60, 60), rnd(20, 70), .35, '#ffc24a', true); } } else M.heat = Math.max(0, M.heat - dt * (M.jam > 0 ? .3 : .2)); if (M.heat >= 1) { M.jam = 4; M.on = false; sfx('fail'); line(...pick(st.hot)); }
    G.pose = M.on ? { act: { pose: 'box', ph: 0, w: 1, quick: .2 }, a: st.face } : null; const l = st.lines && st.lines[M.ti]; if (l && M.pr > l[0]) { M.ti++; line(l[1], l[2]); }
    mg(dt, 270, 74, (c, w, h) => { card(c, 0, 0, w, h); txt(c, 'THE DOOR', 14, 18, 12, '#ffd23f', 'left', 900); bar(c, 92, 13, w - 108, 10, M.pr, '#ffd23f'); txt(c, M.jam > 0 ? 'TOO HOT' : 'THE DRILL', 14, 42, 12, M.heat > .7 || M.jam > 0 ? '#ff7a6b' : '#fff', 'left', 900); bar(c, 92, 37, w - 108, 10, M.heat, M.heat > .7 ? '#ff5f57' : M.heat > .45 ? '#ff9f1c' : '#7fb8ff'); txt(c, M.left ? `${M.left} men left` : 'Nobody is coming any more', 14, 62, 11, '#c9d0d6'); }); if (M.pr >= 1) return true;
  },
  leave(st, M) { mgOff(); setBtn(null); G.pose = null; BL.defend.leave(st, M); },
  targets(st, M) { const at = val(st.at); return [{ x: at.x, y: at.y, col: '#ffd23f', lab: '!', r: 14 }, ...BL.defend.targets(st, M).filter(t => t.col === '#ff5f57').map(t => ({ ...t, dot: 1 }))]; },
  hud(st, M) { return { txt: M.jam > 0 ? 'The drill has to cool down' : M.here ? M.on ? 'Take it off before it gets too hot' : 'Put the drill on the lock' : st.l }; }
};

/* ---------- down from the U Tower ---------- */
const chutes = []; const chute = i => chutes[i] || (chutes[i] = (() => { const P = [], C = [['#e2547a', '#fff3d9'], ['#2fb3ab', '#f4d58a']][i % 2], n = 9; for (let k = 0; k < n; k++) { const a0 = -1.05 + k * 2.1 / n, a1 = a0 + 2.1 / n, R = 30, g = new THREE.BufferGeometry(), p = (a, x, r) => [x, Math.cos(a) * r - 6, Math.sin(a) * r]; const A = p(a0, -9, R), B = p(a1, -9, R), D = p(a1, 9, R - 1.6), E = p(a0, 9, R - 1.6), m = (q, r) => q.map((v, j) => (v + r[j]) / 2), T = m(m(A, B), m(D, E)); T[1] += 2.2; const V = [[A, B], [B, D], [D, E], [E, A]].flatMap(([u, w]) => [...u, ...w, ...T]); g.setAttribute('position', new THREE.Float32BufferAttribute(V, 3)); g.computeVertexNormals(); P.push(tint(g, hx(C[k % 2]))); }
  const L = [], rod = (a, b) => { const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]), l = d.length(), g = new THREE.CylinderGeometry(.09, .09, l, 3); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize())); g.translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2); g.deleteAttribute('uv'); L.push(tint(g.toNonIndexed(), hx('#e8e8e8'))); }; for (let k = 0; k <= n; k += 2) { const a = -1.05 + k * 2.1 / n; for (const x of [-9, 9]) rod([0, -22, Math.sign(a) * 2.2], [x, Math.cos(a) * 30 - 6, Math.sin(a) * 30]); }
  const m = new THREE.Mesh(mergeGeometries([...P, ...L]), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .7, side: THREE.DoubleSide })); m.castShadow = true; m.rotation.order = 'YXZ'; scene.add(m); return m; })());
BL.glide = {
  enter(st, M) { tip('A and D steer', 'Left and right steer'); const s = val(st.from); M.x = s.x; M.y = s.y; M.h = s.h; M.a = s.a; M.b = 0; M.v = 40; M.hit = 0; M.cd = 1.5; M.ti = 0; M.vh = 30; AIR5.cur = { x: M.x, y: M.y, h: M.h }; float(AIR5); G.pose = { mode: 'idle', act: { pose: 'handsup', ph: 0, w: 1, quick: .3 } }; if (!st.alone) G.pose2 = { mode: 'idle', act: { pose: 'handsup', ph: 0, w: 1, quick: .3 } }; M.i = { r: 0, f: 0 }; G.ctl = (dt, i) => { M.i = { r: i.r, f: i.f }; player.moving = false; }; M.cam = null; sfx('whoosh');
    G.cam = dt => { const up = tall(), D = up ? 104 : 84, ca = Math.cos(M.a), sa = Math.sin(M.a), x = M.x - ca * D, y = M.y - sa * D, h = M.h + 40; if (!M.cam) M.cam = { x, y, h }; const k = Math.min(1, dt * 3.4); M.cam.x += (x - M.cam.x) * k; M.cam.y += (y - M.cam.y) * k; M.cam.h += (h - M.cam.h) * Math.min(1, dt * 5); camera.position.set(M.cam.x, M.cam.h, M.cam.y); camera.lookAt(M.x + ca * 60, M.h + 2, M.y + sa * 60); camera.rotateZ(-M.b * .16); fov(up ? 76 : 64); camS.yaw = M.a; }; },
  tick(st, M, dt) {
    const i = M.i; M.b += (i.r - M.b) * Math.min(1, dt * 3); M.a += M.b * 1.15 * dt; const v = i.f > .1 ? lerp(120, 172, i.f) : i.f < -.1 ? lerp(120, 80, -i.f) : 120, s = i.f > .1 ? lerp(26, 60, i.f) : i.f < -.1 ? lerp(26, 18, -i.f) : 26; M.v += (v - M.v) * Math.min(1, dt * 1.4); M.vh += (s + Math.abs(M.b) * 9 - M.vh) * Math.min(1, dt * 1.6); const w = 9 * Math.sin(G.T * .4); M.x += (Math.cos(M.a) * M.v - Math.sin(M.a) * w) * dt; M.y += (Math.sin(M.a) * M.v + Math.cos(M.a) * w) * dt; M.h -= M.vh * dt; M.cd -= dt;
    // walls push you away, a roof is the wrong place to land
    const b = M.t > 1.2 && buildingAt(M.x + Math.cos(M.a) * 9, M.y + Math.sin(M.a) * 9); if (b && KERB + b.top > M.h - 1) { if (KERB + b.top < M.h + 9) return st.roof || 'You landed on somebody\'s roof'; if (M.cd <= 0) { M.cd = 1.4; M.hit++; M.a += Math.PI * .8; M.x += Math.cos(M.a) * 22; M.y += Math.sin(M.a) * 22; M.v = 60; M.h -= 6; G.shake = 7; sfx('thwack'); line(...pick(st.ow)); if (M.hit >= 4) return 'You have met every wall in the city centre'; } }
    AIR5.cur.x = M.x; AIR5.cur.y = M.y; AIR5.cur.h = M.h; player.x = M.x; player.y = M.y; player.a = G.pose.a = M.a; player.vx = Math.cos(M.a) * M.v; player.vy = Math.sin(M.a) * M.v; const c = chute(0); c.visible = true; c.position.set(M.x, M.h + 39, M.y); c.rotation.set(M.b * .35, -M.a, i.f * -.12); if (!st.alone && G.pose2) { const q = { x: M.x - Math.cos(M.a - .9) * 46, y: M.y - Math.sin(M.a - .9) * 46 }; PAL.x = q.x; PAL.y = q.y; PAL.a = G.pose2.a = M.a + .06 * Math.sin(G.T); const d = chute(1); d.visible = true; d.position.set(q.x, M.h + 39, q.y); d.rotation.set(M.b * .35 + .05 * Math.sin(G.T * 1.3), -M.a, 0); }
    const l = st.lines && st.lines[M.ti]; if (l && M.t > l[0]) { M.ti++; line(l[1], l[2]); } M.d = dist(M.x, M.y, st.x, st.y); if (M.h <= KERB + 1.5) { if (M.d < (st.r || 330)) { M.near = M.d; return true; } return 'You landed far away, in a bush'; }
  },
  leave(st, M) { for (const c of chutes) if (c) c.visible = false; land(AIR5); letGo(); const q = pushOut(player.x, player.y, 8); if (q) { player.x += q[0]; player.y += q[1]; } PAL.x = player.x - 14; PAL.y = player.y - 10; },
  targets(st) { return [{ x: st.x, y: st.y, col: '#ffd23f', lab: '!', r: st.r ? st.r * .5 : 160 }]; },
  hud(st, M) { return { txt: `${st.l}. Forward to dive, back to slow down`, tm: M.d ? `${Math.round(M.d / K)} m` : '', bar: { l: `${Math.max(0, Math.round((M.h - KERB) / HK))} m up`, f: clamp((M.h - KERB) / 540, 0, 1), c: '#7fe0ff' } }; }
};
