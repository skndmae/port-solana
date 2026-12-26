"""Driving with a thumb on a phone or tablet: calm, precise, and the car keeps its lane while the thumb rests.

    python3 tests/drive.py
"""
import asyncio, sys
from playwright.async_api import async_playwright
from common import Report, browser, free_port, serve, site_copy

HELP = """async () => {
  const C = await import('./js/city.js'), V = await import('./js/vehicles.js'), cv = document.querySelector('#c'), G = __ps.G, P = __ps.player, deg = 57.2958;
  const ptr = (t, id, x, y, el = cv) => el.dispatchEvent(new PointerEvent(t, { pointerId: id, pointerType: 'touch', clientX: x, clientY: y, bubbles: true, cancelable: true })), mid = q => { const r = document.querySelector(q).getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; };
  // alone on the longest straight street, askew by some degrees
  const road = C.RE.filter(e => e.drive && e.cls <= 2 && e.x0 > 6000 && e.y0 > 6000 && e.x1 < 56000 && e.y1 < 50000).map(e => { const a = [0, 0, 0], b = [0, 0, 0]; C.linePt(e, 40, 0, a); C.linePt(e, e.len - 40, 0, b); return [e.len - 9000 * Math.abs(Math.sin(a[2] - b[2])), e]; }).sort((a, b) => b[0] - a[0])[0][1], dir = C.lanesOn(road, 1) ? 1 : -1;
  const T = window.T = { ptr, mid, deg, road, start(skew = 0, v = 0) { const q = [0, 0, 0]; C.lanePt(road, dir, 0, 40, q); T.up(); if (P.mode === 'car') __ps.debug.exit(); G.wanted = 0; __ps.tp(q[0], q[1]); __ps.streamCity(q[0], q[1], true); const c = T.c = __ps.debug.spawn('sedan', q[0], q[1], q[2] + skew / deg, '#8a2030'); __ps.debug.enter(c, true); c.vx = Math.cos(c.a) * v; c.vy = Math.sin(c.a) * v; c.vf = v; T.a0 = c.a; return c; },
    run(sec, f) { let n = 0; for (let t = 0; t < sec; t += 1 / 30) { if (f) f(t, n++); for (const x of G.cars) if (x !== T.c && x.col !== '#ffffff') V.removeCar(x); G.cars = T.c ? [T.c, ...(T.p ? [T.p] : [])] : []; for (const p of G.peds) p.gone = true; G.peds = []; __ps.sim(1 / 30); } }, up() { for (const id of [7, 9]) for (const q of ['#c', '#bGas', '#bBrake']) ptr('pointerup', id, 0, 0, document.querySelector(q)); },
    turned() { let d = (T.c.a - T.a0) * deg % 360; return d > 180 ? d - 360 : d < -180 ? d + 360 : d; }, v: () => Math.round(Math.hypot(T.c.vx, T.c.vy)), off() { const r = C.nearestRoad(T.c.x, T.c.y, 400); return r ? { off: Math.round(r.off), half: Math.round(r.e.w / 2) } : null; } };
  return [road.name, Math.round(road.len)];
}"""


async def main():
    site = site_copy(); port = free_port(); srv = serve(site, port); R = Report()
    try:
        async with async_playwright() as pw:
            b = await browser(pw); ctx = await b.new_context(viewport={'width': 852, 'height': 393}, has_touch=True, is_mobile=True, service_workers='block'); pg = await ctx.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e))); ev = pg.evaluate
            await pg.goto(f'http://127.0.0.1:{port}/index.html'); await pg.wait_for_function('window.__ps', timeout=180000); await ev("() => { window.__noPia = 1; __ps.startGame(0); __ps.debug.rain(0); __ps.debug.season('summer'); }"); await pg.wait_for_timeout(1500); print('      on', await ev(HELP))
            await ev("__ps.G.drive.help = 0")
            r = await ev("() => { const [x, y] = T.mid('#joy'); T.start(0, 150); T.ptr('pointerdown', 7, x + 24, y); T.run(1.5); return [T.turned(), T.c.inp.s]; }"); R.check('a thumb that lands off the middle does not steer', abs(r[0]) < .5, r)
            r = await ev("() => { const [x, y] = T.mid('#joy'); T.start(0, 60); T.ptr('pointerdown', 7, x, y); T.run(4, (t, n) => T.ptr('pointermove', 7, x + 5 * Math.sin(n * 1.9) + 4 * Math.sin(n * .37), y - 45 + 3 * Math.sin(n * .8))); return [T.turned(), T.v()]; }"); R.check('a trembling thumb that pushes the gas goes straight on', abs(r[0]) < 3 and r[1] > 150, r)
            r = await ev("() => { const [x, y] = T.mid('#joy'), o = []; for (const d of [15, 30, 50, 74]) { T.start(0, 150); T.ptr('pointerdown', 7, x, y); T.ptr('pointermove', 7, x + d, y); T.run(1); o.push(Math.round(T.turned())); } return o; }"); R.check('a little turns a little, far turns a lot', 1 <= r[0] < 12 < r[2] and r[0] < r[1] < r[2] < r[3] and r[3] > 60, r)
            r = await ev("() => { const [x, y] = T.mid('#joy'), o = []; for (const v of [120, 380]) { T.start(0, v); T.ptr('pointerdown', 7, x, y); T.ptr('pointermove', 7, x + 70, y); T.run(.5); T.c.vf = 1; o.push(Math.round(Math.abs(T.c.yr) * T.deg)); } return o; }"); R.check('the faster you go, the less it turns (degrees a second)', r[1] < r[0] * .65, r)
            r = await ev("() => { const [x, y] = T.mid('#joy'); T.start(0, 200); T.ptr('pointerdown', 7, x, y); T.ptr('pointermove', 7, x - 70, y); T.run(.6); const a = T.c.inp.s; T.ptr('pointerup', 7, x, y); T.run(.4); return [a, T.c.inp.s]; }"); R.check('let go, and the wheels are straight again', r[0] < -.4 and abs(r[1]) < .03, r)
            r = await ev("() => { const [x, y] = T.mid('#joy'); T.start(0, 150); T.ptr('pointerdown', 7, x, y); T.ptr('pointermove', 7, x + 190, y); T.run(.2); T.ptr('pointermove', 7, x + 100, y); T.run(.4); return T.c.inp.s; }"); R.check('far past the end, turning back works at once', r < -.05, r)
            r = await ev("() => { const el = q => document.querySelector(q); T.start(0, 0); const [gx, gy] = T.mid('#bGas'), [bx, by] = T.mid('#bBrake'), [x, y] = T.mid('#joy'); T.ptr('pointerdown', 9, gx, gy, el('#bGas')); T.run(2); const a = T.v(); T.ptr('pointerdown', 7, x, y); T.ptr('pointermove', 7, x, y + 45); T.run(1); const b = T.v(); T.ptr('pointermove', 9, bx, by, el('#bGas')); T.run(.4); const c = T.v(); return [a, b, c, el('#bBrake').classList.contains('on')]; }"); R.check('GAS goes, the left thumb then only steers, and the same thumb slides over to BRAKE', r[0] > 100 and r[1] > r[0] - 25 and r[2] < r[1] - 60 and r[3], r)
            r = await ev("() => { const o = []; for (const h of [1, 0]) { __ps.G.drive.help = h; const [x, y] = T.mid('#joy'), c = T.start(13, 170), a = T.a0 - 13 / T.deg, x0 = c.x, y0 = c.y; T.ptr('pointerdown', 7, x, y); T.run(4.5, () => T.ptr('pointermove', 7, x + 3, y - 3)); o.push(Math.round(-(c.x - x0) * Math.sin(a) + (c.y - y0) * Math.cos(a))); } __ps.G.drive.help = 1; return o; }"); R.check('the thumb rests: the car finds its lane by itself, and only if you want it (units to the side)', abs(r[0]) < 18 and abs(r[1]) > abs(r[0]) + 15, r)
            r = await ev("() => { const o = []; for (const h of [1, 0]) { __ps.G.drive.help = h; const [x, y] = T.mid('#joy'), c = T.start(0, 170), p = T.p = __ps.debug.spawn('sedan', c.x + Math.cos(c.a) * 300 - Math.sin(c.a) * 15, c.y + Math.sin(c.a) * 300 + Math.cos(c.a) * 15, c.a, '#ffffff'), hp = c.hp, [gx, gy] = T.mid('#bGas'); T.ptr('pointerdown', 7, x, y); T.ptr('pointerdown', 9, gx, gy, document.querySelector('#bGas')); T.run(2.4); o.push([T.v(), Math.round((c.x - p.x) * Math.cos(T.a0) + (c.y - p.y) * Math.sin(T.a0)), Math.round(hp - c.hp)]); T.p = null; p.gone = true; } __ps.G.drive.help = 1; return o; }"); R.check('it eases past a car that is parked half in the lane', r[0][1] > 60 and r[0][2] == 0 and r[1][2] > 0, r)
            r = await ev("() => { const [x, y] = T.mid('#joy'); T.start(0, 150); T.ptr('pointerdown', 7, x, y); T.ptr('pointermove', 7, x + 60, y); T.run(1); return T.turned(); }"); R.check('real steering takes over at once', r > 40, r)
            r = await ev("() => { T.up(); T.start(0, 150); const key = (t, c) => dispatchEvent(new KeyboardEvent(t, { code: c })); key('keydown', 'ArrowLeft'); T.run(.05); const s = T.c.inp.s; key('keyup', 'ArrowLeft'); return s; }"); R.check('a keyboard steers as before', r == -1, r)
            r = await ev("() => { __ps.debug.exit(); T.c = null; const P = __ps.player; P.downT = 0; __ps.sim(1); const [x, y] = T.mid('#joy'), a = [P.x, P.y]; T.ptr('pointerdown', 7, x, y); T.ptr('pointermove', 7, x, y - 50); __ps.sim(1.5); T.ptr('pointerup', 7, x, y); return Math.round(Math.hypot(P.x - a[0], P.y - a[1])); }"); R.check('on foot the stick walks as before', r > 40, r)
            r = await ev("async () => { const C = await import('./js/city.js'), K = await import('./js/core.js'), bad = (l, gap) => l.filter(p => { const q = C.offStreet(p[0], p[1], gap); return !q || Math.hypot(q[0] - p[0], q[1] - p[1]) > 1; }).length; return [bad(C.BENCHES.map(b => [b.x, b.y]), 5), bad(C.LAMPS, 2), bad(K.SHELTERS, 9), C.BENCHES.length, C.LAMPS.length, K.SHELTERS.length]; }"); R.check('no bench, lamp or bus shelter stands on the roadway', not any(r[:3]) and r[3] > 1500 and r[4] > 17000 and r[5] > 300, r)
            r = await ev("() => { const el = q => document.querySelector(q); el('#bPause').click(); const a = !el('#pSteer').classList.contains('hide'), t = el('#pSteer').textContent; el('#pSteer').click(); el('#pLane').click(); const s = JSON.parse(localStorage.getItem('port-solana-v2')).drive; return [a, t, el('#pSteer').textContent, el('#pLane').textContent, s.feel, s.help]; }"); R.check('both settings are in the pause menu and stay', r[0] and r[1] != r[2] and r[4] == 2 and r[5] == 0, r); R.check('no errors on the page', not errs, errs[:3]); await b.close()
    finally:
        srv.terminate()
    return R.done()

sys.exit(asyncio.run(main()))
