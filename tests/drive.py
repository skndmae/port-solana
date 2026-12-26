"""Driving on a phone or tablet: the stick is calm near the middle, the camera turns with the car, and nothing keeps
moving when no finger is on the glass.

    python3 tests/drive.py
"""
import asyncio, sys
from playwright.async_api import async_playwright
from common import Report, browser, free_port, serve, site_copy

HELP = """async () => {
  const C = await import('./js/city.js'), V = await import('./js/vehicles.js'), cv = document.querySelector('#c'), G = __ps.G, P = __ps.player, deg = 57.2958, fingers = new Map();
  const ptr = (t, id, x, y, el = cv) => el.dispatchEvent(new PointerEvent(t, { pointerId: id, pointerType: 'touch', clientX: x, clientY: y, bubbles: true, cancelable: true })), mid = q => { const r = document.querySelector(q).getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; };
  // the list of fingers that comes with every touch: [[x, y], ..]
  const touches = (t, L) => { const o = L.map(([x, y], i) => new Touch({ identifier: 100 + i, target: cv, clientX: x, clientY: y })); cv.dispatchEvent(new TouchEvent(t, { touches: o, targetTouches: o, changedTouches: o, bubbles: true, cancelable: true })); };
  // alone on the longest straight street
  const road = C.RE.filter(e => e.drive && e.cls <= 2 && e.x0 > 6000 && e.y0 > 6000 && e.x1 < 56000 && e.y1 < 50000).map(e => { const a = [0, 0, 0], b = [0, 0, 0]; C.linePt(e, 40, 0, a); C.linePt(e, e.len - 40, 0, b); return [e.len - 9000 * Math.abs(Math.sin(a[2] - b[2])), e]; }).sort((a, b) => b[0] - a[0])[0][1], dir = road.lf ? 1 : -1;
  const T = window.T = { ptr, touches, mid, deg, road, start(v = 0) { const q = [0, 0, 0]; C.lanePt(road, dir, 0, 60, q); for (const i of [7, 8, 9]) ptr('pointerup', i, 0, 0); if (P.mode === 'car') __ps.debug.exit(); G.wanted = 0; __ps.tp(q[0], q[1]); __ps.streamCity(q[0], q[1], true); const c = T.c = __ps.debug.spawn('sedan', q[0], q[1], q[2], '#ffffff'); __ps.debug.enter(c, true); c.vx = Math.cos(c.a) * v; c.vy = Math.sin(c.a) * v; c.vf = v; __ps.camS.yaw = c.a; __ps.camS.lookT = 0; T.a0 = c.a; return c; },
    run(sec, f) { let n = 0; for (let t = 0; t < sec; t += 1 / 30) { if (f) f(t, n++); for (const x of G.cars) if (x !== T.c) V.removeCar(x); G.cars = T.c ? [T.c] : []; for (const p of G.peds) p.gone = true; G.peds = []; __ps.sim(1 / 30 - 1e-6); } },
    turned() { let d = (T.c.a - T.a0) * deg % 360; return d > 180 ? d - 360 : d < -180 ? d + 360 : d; }, v: () => Math.round(Math.hypot(T.c.vx, T.c.vy)) };
  return [road.name, Math.round(road.len)];
}"""


async def main():
    site = site_copy(); port = free_port(); srv = serve(site, port); R = Report()
    try:
        async with async_playwright() as pw:
            b = await browser(pw); ctx = await b.new_context(viewport={'width': 852, 'height': 393}, has_touch=True, is_mobile=True, service_workers='block'); pg = await ctx.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e))); ev = pg.evaluate
            await pg.goto(f'http://127.0.0.1:{port}/index.html'); await pg.wait_for_function('window.__ps', timeout=180000); await ev("() => { window.__noPia = 1; __ps.startGame(0); __ps.debug.rain(0); __ps.debug.season('summer'); }"); await pg.wait_for_timeout(2500); print('      on', await ev(HELP))
            # steering
            r = await ev("() => { const [x, y] = T.mid('#joy'); T.start(60); T.ptr('pointerdown', 7, x, y); T.run(4, (t, n) => T.ptr('pointermove', 7, x + 5 * Math.sin(n * 1.9) + 4 * Math.sin(n * .37), y - 45 + 3 * Math.sin(n * .8))); return [T.turned(), T.v()]; }"); R.check('a trembling thumb that pushes the gas goes straight on', abs(r[0]) < 6 and r[1] > 250, r)
            r = await ev("() => { const [x, y] = T.mid('#joy'), o = []; for (const d of [12, 24, 38, 52]) { T.start(150); T.ptr('pointerdown', 7, x, y); T.ptr('pointermove', 7, x + d, y); T.run(.8); o.push(Math.round(T.turned())); } return o; }"); R.check('a little turns a little, far turns a lot', r[0] < r[1] < r[2] < r[3] and r[1] < r[3] * .32 and r[3] > 60, r)
            r = await ev("() => { const [x, y] = T.mid('#joy'); T.start(0); T.ptr('pointerdown', 7, x, y); T.ptr('pointermove', 7, x, y - 50); T.run(2); const a = T.v(); T.ptr('pointermove', 7, x, y + 50); T.run(1); return [a, T.v()]; }"); R.check('up is gas, down is brake', r[0] > 200 and r[1] < r[0] * .5, r)
            r = await ev("() => { const [x, y] = T.mid('#joy'); T.start(200); T.ptr('pointerdown', 7, x, y); T.ptr('pointermove', 7, x - 50, y); T.run(.6); const a = T.c.inp.s; T.ptr('pointerup', 7, x, y); T.run(.1); return [a, T.c.inp.s]; }"); R.check('let go, and the wheels are straight again', r[0] < -.8 and r[1] == 0, r)
            r = await ev("() => { const o = []; for (const f of [0, 1, 2]) { __ps.G.drive.feel = f; const [x, y] = T.mid('#joy'); T.start(150); T.ptr('pointerdown', 7, x, y); T.ptr('pointermove', 7, x + 26, y); T.run(.8); o.push(Math.round(T.turned())); } __ps.G.drive.feel = 1; return o; }"); R.check('calm, normal and quick', r[0] < r[1] < r[2], r)
            # the camera behind the car
            r = await ev("async () => { const [x, y] = T.mid('#joy'), wait = () => new Promise(r => requestAnimationFrame(r)); T.start(150); await wait(); await wait(); T.ptr('pointerdown', 7, x, y); T.ptr('pointermove', 7, x + 40, y - 20); let most = 0, turn = 0; for (let i = 0; i < 40 && __ps.G.state === 'play'; i++) { await wait(); const c = T.c; let d = (__ps.camS.yaw - c.a) * T.deg % 360; d = d > 180 ? d - 360 : d < -180 ? d + 360 : d; most = Math.max(most, Math.abs(d)); turn = Math.max(turn, Math.abs(T.turned())); } return [Math.round(most), Math.round(turn)]; }"); R.check('the camera turns with the car (how far apart, how far it turned)', r[0] < 14 and r[1] > 40, r)
            # nothing moves without a finger
            await pg.wait_for_timeout(300)
            r = await ev("() => { const [x, y] = T.mid('#joy'), j = () => [T.c.inp.s, T.c.inp.t].map(v => +v.toFixed(2)); T.start(120); T.ptr('pointerdown', 7, x, y); T.ptr('pointermove', 7, x + 40, y - 34); T.run(.5); const a = j(); T.touches('touchend', []); T.run(.2); return [a, j()]; }"); R.check('the phone never said that the thumb is gone: the next touch notices, and the car does not drive by itself', r[0][0] > .3 and r[0][1] > .3 and r[1] == [0, 0], r)
            r = await ev("() => { const [x, y] = T.mid('#joy'); T.start(120); T.ptr('pointerdown', 7, x, y); T.ptr('pointermove', 7, x + 40, y - 34); T.run(.3); T.ptr('pointerdown', 8, x + 2, y); T.touches('touchstart', [[x + 2, y]]); T.run(.3); const a = +T.c.inp.s.toFixed(2); T.ptr('pointermove', 8, x - 48, y); T.run(.4); const c = +T.c.inp.s.toFixed(2); T.ptr('pointerup', 8, x, y); T.run(.1); return [a, c, T.c.inp.s]; }"); R.check('a new thumb takes over from one that got lost', r[0] == 0 and r[1] < -.7 and r[2] == 0, r)
            r = await ev("() => { const [x, y] = T.mid('#joy'); T.start(120); T.ptr('pointerdown', 7, x, y); T.ptr('pointermove', 7, x + 40, y - 34); T.run(.3); T.touches('touchmove', [[x + 40, y - 34]]); T.run(.3); return +T.c.inp.s.toFixed(2); }"); R.check('a thumb that is really there keeps steering', r > .3, r)
            r = await ev("() => { const [x, y] = T.mid('#joy'), P = __ps.player; T.start(0); T.ptr('pointerdown', 7, x, y); T.ptr('pointermove', 7, x + 40, y - 34); T.run(.3); __ps.debug.exit(); T.c = null; T.touches('touchstart', [[700, 300]]); P.downT = 0; __ps.sim(.5); const a = [P.x, P.y]; __ps.sim(1.5); return Math.round(Math.hypot(P.x - a[0], P.y - a[1])); }"); R.check('and on foot nobody keeps walking in circles', r < 3, r)
            r = await ev("() => { const [x, y] = T.mid('#joy'), el = document.querySelector('#bBrake'); T.start(200); const [u, v] = T.mid('#bBrake'); T.ptr('pointerdown', 9, u, v, el); T.run(.2); const a = T.c.inp.b; dispatchEvent(new Event('blur')); T.run(.2); return [a, T.c.inp.b, el.classList.contains('on')]; }"); R.check('leaving the page lets go of every button', r == [1, 0, False], r)
            # and the rest is as it was
            r = await ev("() => { T.start(150); const key = (t, c) => dispatchEvent(new KeyboardEvent(t, { code: c })); key('keydown', 'ArrowLeft'); T.run(.05); const s = T.c.inp.s; key('keyup', 'ArrowLeft'); return s; }"); R.check('a keyboard steers as before', r == -1, r)
            r = await ev("() => { __ps.debug.exit(); T.c = null; const P = __ps.player; P.downT = 0; __ps.sim(1); const [x, y] = T.mid('#joy'), a = [P.x, P.y]; T.ptr('pointerdown', 7, x, y); T.ptr('pointermove', 7, x, y - 50); __ps.sim(1.5); T.ptr('pointerup', 7, x, y); return Math.round(Math.hypot(P.x - a[0], P.y - a[1])); }"); R.check('on foot the stick walks as before', r > 60, r)
            r = await ev("async () => { const C = await import('./js/city.js'), K = await import('./js/core.js'), bad = (l, gap) => l.filter(p => { const q = C.offStreet(p[0], p[1], gap); return !q || Math.hypot(q[0] - p[0], q[1] - p[1]) > 1; }).length; return [bad(C.BENCHES.map(b => [b.x, b.y]), 5), bad(C.LAMPS, 2), bad(K.SHELTERS, 9), C.BENCHES.length, C.LAMPS.length, K.SHELTERS.length]; }"); R.check('no bench, lamp or bus shelter stands on the roadway', not any(r[:3]) and r[3] > 1500 and r[4] > 17000 and r[5] > 300, r)
            r = await ev("() => { const el = q => document.querySelector(q); el('#bPause').click(); const a = !el('#pSteer').classList.contains('hide'), t = el('#pSteer').textContent; el('#pSteer').click(); const s = JSON.parse(localStorage.getItem('port-solana-v2')).drive; el('#pResume').click(); return [a, t, el('#pSteer').textContent, s.feel]; }"); R.check('the steering setting is in the pause menu and stays', r == [True, 'Steering: normal', 'Steering: quick', 2], r)
            R.check('no errors on the page', not errs, ' | '.join(errs[:4])); await b.close()
    finally:
        srv.terminate()
    return R.done()

sys.exit(asyncio.run(main()))
