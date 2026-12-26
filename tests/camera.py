"""The camera: zoom by wheel, keys, two fingers and the panel; tilt from straight above to looking up from the pavement;
through your own eyes on foot and in the car; and that the save remembers it.

    python3 tests/camera.py [phone]

Pictures go to tests/out/ (cam_*.png).
"""
import asyncio, os, sys
from playwright.async_api import async_playwright
from common import OUT, Report, browser, free_port, serve, site_copy

PHONE = 'phone' in sys.argv


async def main():
    os.makedirs(OUT, exist_ok=True); site = site_copy(); port = free_port(); srv = serve(site, port); R = Report(); tag = 'phone' if PHONE else 'desk'
    try:
        async with async_playwright() as pw:
            b = await browser(pw); w, h = (390, 844) if PHONE else (1000, 640)
            ctx = await b.new_context(viewport={'width': w, 'height': h}, has_touch=PHONE, is_mobile=PHONE); pg = await ctx.new_page(); errs = []
            pg.on('pageerror', lambda e: errs.append(str(e)))
            pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' and 'GL Driver' not in m.text and 'GPU stall' not in m.text and 'Failed to load resource' not in m.text else None)
            await pg.goto(f'http://127.0.0.1:{port}/index.html'); await pg.wait_for_function('window.__ps', timeout=180000)
            await pg.evaluate("() => { window.__noPia = 1; window.__noLock = 1; __ps.startGame(0); __ps.debug.rain(0); __ps.debug.hour(13); __ps.G.weatherT = 1e9; }"); await pg.wait_for_timeout(1500)
            await pg.wait_for_function('__ps.AV && __ps.AV[0] && __ps.AV[1]', timeout=180000)
            await pg.evaluate("""async () => { window.M = {}; for (const f of ['view', 'gfx', 'core', 'city', 'cockpit', 'game']) M[f] = await import('./js/' + f + '.js');
                window.frames = n => new Promise(r => { let i = 0; const t = () => ++i >= n ? r() : requestAnimationFrame(t); requestAnimationFrame(t); });
                window.st = () => { const v = __ps.G.view, c = M.gfx.camera, p = __ps.player.car || __ps.player, g = M.core.groundH(p.x, p.y); const e = new c.position.constructor(); c.getWorldDirection(e); return { eyes: v.eyes, z: __ps.player.car ? v.zc : v.zf, up: +(c.position.y - g).toFixed(1), d: +Math.hypot(c.position.x - p.x, c.position.y - g - 17, c.position.z - p.y).toFixed(1), look: +Math.asin(-e.y).toFixed(2), on: !!__ps.G.eyesOn, fov: +c.fov.toFixed(1), near: c.near, ok: isFinite(c.position.x + c.position.y + c.position.z), under: c.position.y < M.core.groundH(c.position.x, c.position.z), inHouse: M.core.solidAt3(c.position.x, c.position.z, c.position.y) }; }; }""")
            ev = pg.evaluate; shot = lambda n: pg.screenshot(path=os.path.join(OUT, f'cam_{tag}_{n}.png'))
            settle = lambda n=26: ev('n => frames(n)', n)
            good = lambda s: s['ok'] and not s['under'] and not s['inHouse']
            s0 = await ev('() => st()'); R.check('the usual view', good(s0) and 35 < s0['d'] < 75, str(s0))

            # zooming
            if not PHONE:
                await pg.mouse.move(500, 330)
                for _ in range(8): await pg.mouse.wheel(0, 100)
                await settle(); s1 = await ev('() => st()'); R.check('wheel: out', s1['z'] > 2 and s1['d'] > s0['d'] * 1.7 and good(s1), str(s1)); await shot('far')
                await ev("() => { for (let i = 0; i < 30; i++) document.querySelector('#c').dispatchEvent(new WheelEvent('wheel', { deltaY: -100, bubbles: true, cancelable: true })); }")
                await settle(); s2 = await ev('() => st()'); R.check('wheel: in, and it stops at your shoulder', not s2['eyes'] and s2['d'] < 26 and good(s2), str(s2)); await shot('near')
                await pg.wait_for_timeout(500); await pg.mouse.wheel(0, -100); await settle(); s3 = await ev('() => st()'); R.check('wheel: a bit further in is your own eyes', s3['eyes'] == 1 and s3['on'], str(s3))
                await pg.wait_for_timeout(500); await pg.mouse.wheel(0, 100); await settle(); s4 = await ev('() => st()'); R.check('wheel: out of your eyes again', s4['eyes'] == 0 and not s4['on'], str(s4))
                z = await ev('() => { __ps.G.view.zf = 1; return 1 }'); await pg.keyboard.down('-'); await settle(12); await pg.keyboard.up('-'); s5 = await ev('() => st()'); await pg.keyboard.down('+'); await settle(12); await pg.keyboard.up('+'); s6 = await ev('() => st()'); R.check('keys: - out, + in', s5['z'] > 1.1 and s6['z'] < s5['z'], f"{s5['z']} {s6['z']}")
                k = []
                for _ in range(3): await pg.keyboard.press('c'); await settle(4); k.append(await ev('() => M.view.viewNow()'))
                R.check('C goes through the views', k == ['eyes', 'top', 'me'], str(k))
                y0 = await ev('() => { __ps.camS.yaw += 2; return __ps.player.a }'); await pg.keyboard.press('z'); await settle(3); R.check('Z looks ahead again', abs(await ev('() => Math.atan2(Math.sin(__ps.camS.yaw - __ps.player.a), Math.cos(__ps.camS.yaw - __ps.player.a))')) < .2)
                p0 = await ev('() => __ps.camS.pitch'); await pg.mouse.move(500, 300); await pg.mouse.down(); await pg.mouse.move(500, 480, steps=6); await pg.mouse.up(); await settle(6); p1 = await ev('() => __ps.camS.pitch'); await pg.wait_for_timeout(2500); await settle(20); p2 = await ev('() => __ps.camS.pitch'); R.check('dragging tilts, and it stays where you put it', p1 > p0 + .4 and abs(p2 - p1) < .06, f'{p0:.2f} {p1:.2f} {p2:.2f}')
            else:
                cdp = await ctx.new_cdp_session(pg)
                async def touch(kind, pts): await cdp.send('Input.dispatchTouchEvent', {'type': kind, 'touchPoints': [{'x': x, 'y': y, 'id': i} for i, (x, y) in enumerate(pts)]})
                async def pinch(a, c, n=8):   # a, c: distance between the fingers at the start and at the end, on the right side of the screen
                    P = lambda d: [(290, 420 - d / 2), (290, 420 + d / 2)]; await touch('touchStart', P(a)[:1]); await touch('touchStart', P(a))
                    for k in range(1, n + 1): await touch('touchMove', P(a + (c - a) * k / n)); await pg.wait_for_timeout(30)
                    await touch('touchEnd', [])
                await pinch(260, 70); await settle(); s1 = await ev('() => st()'); R.check('two fingers together: out', s1['z'] > 1.8 and good(s1), str(s1)); await shot('far')
                await pinch(60, 300); await pinch(60, 300); await settle(); s2 = await ev('() => st()'); R.check('two fingers apart: in', s2['z'] < .8 or s2['eyes'], str(s2)); await shot('near')
                j = await ev('() => [__ps.player.moving, M.view.lookBusy()]'); R.check('nothing sticks after a pinch', not j[0] and not j[1], str(j))
                await ev("() => M.view.setView('me')"); await settle(8); y0 = await ev('() => __ps.camS.yaw'); await touch('touchStart', [(300, 400)]); await touch('touchMove', [(330, 400)]); await touch('touchMove', [(360, 420)]); await touch('touchEnd', []); await settle(3); R.check('one finger still turns', abs(await ev('() => __ps.camS.yaw') - y0) > .15)

            # the panel
            await (pg.tap if PHONE else pg.click)('#bCam'); await settle(3); await shot('panel'); vis = await pg.is_visible('#viewp'); box = await pg.evaluate("() => { const r = document.querySelector('#viewp').getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom, innerWidth, innerHeight]; }"); R.check('the panel opens inside the screen', vis and box[0] >= 0 and box[1] >= 0 and box[2] <= box[4] and box[3] <= box[5], str([round(q) for q in box]))
            await (pg.tap if PHONE else pg.click)('#vTop'); await settle(40); s = await ev('() => st()'); R.check('from above', s['look'] > 1.2 and s['up'] > 150 and good(s), str(s)); await shot('top')
            await (pg.tap if PHONE else pg.click)('#vLow'); await settle(40); s = await ev('() => st()'); R.check('from below, looking up', s['look'] < -.35 and s['up'] < 8 and good(s), str(s)); await shot('low')
            await ev("() => { const t = document.querySelector('#vTilt'), z = document.querySelector('#vZoom'); t.value = 80; t.dispatchEvent(new Event('input')); z.value = 30; z.dispatchEvent(new Event('input')); }"); await settle(30); s = await ev('() => st()'); R.check('the sliders work', s['z'] > 2 and s['look'] > .5 and good(s), str(s))
            await (pg.tap if PHONE else pg.click)('#vMe'); await settle(30); s = await ev('() => st()'); R.check('back to normal', abs(s['z'] - 1) < .01 and good(s), str(s))
            await (pg.tap if PHONE else pg.click)('#vEyes'); await settle(24); s = await ev('() => st()'); hid = await pg.is_hidden('#viewp'); R.check('my eyes, and the panel closes', s['on'] and hid and 18 < s['up'] < 25 and s['near'] < 1, str(s)); await shot('eyes')

            # on the way out of your eyes the whole head is left out for a moment (or eyes and teeth fly in the air), of everybody else nothing
            r = await ev("""async () => { const A = await import('./js/avatars.js'), P = __ps, c = M.gfx.camera.position, bad = []; let n = 0; for (const m of ['me', 'eyes']) { M.view.setView(m); for (let i = 0; i < 60; i++) { await frames(1); const a = A.AV[P.G.ci], e = a.rig.bones.LeftEye.getWorldPosition(c.clone()), d = e.distanceTo(c), b = P.camS.eb; if (b <= 0 || b >= 1) { if (i > 2) break; continue; } n++; if (d < 9 ? a.cut.value < d + 3 : d > 13 && a.cut.value > 0) bad.push([m, +b.toFixed(2), +d.toFixed(1), +a.cut.value.toFixed(1)]); if (A.AV.some((q, j) => q && j !== P.G.ci && q.cut.value > 3.5)) bad.push('others'); } } return { bad, n }; }""")
            R.check('no flying eyes on the way out of your head', not r['bad'] and r['n'] > 0, str(r)); await settle(24)

            # walking through your own eyes: you face where you look
            r = await ev("() => { const P = __ps, x = P.player.x, y = P.player.y; P.camS.yaw += .6; P.sim(.1); return Math.abs(Math.atan2(Math.sin(P.player.a - P.camS.yaw), Math.cos(P.player.a - P.camS.yaw))); }"); R.check('you face where you look', r < .02, str(r))
            r = await ev("async () => { __ps.debug.hour(13); const b = await import('./js/body.js'); b.doMove('wave'); await frames(24); const a = __ps.G.eyesOn; b.resetBody(); b.closeMoves(); b.doMove('wave'); await frames(24); const c = __ps.G.eyesOn; return [a, c]; }"); R.check('a move from the menu shows you from outside', r[0] is False or r[1] is False, str(r))

            # in the car
            r = await ev("""async () => { const P = __ps, G = P.G; const b = await import('./js/body.js'); b.resetBody(); const q = M.city.nearestRoad(41200, 30500, 4000, e => e.drive && e.cls < 3 && e.len > 800), p = M.city.linePt(q.e, q.e.len / 2, 4); P.tp(p[0], p[1]); M.gfx.streamCity(p[0], p[1], true); const c = P.debug.spawn('sedan', p[0], p[1], p[2], '#1f5fae'); P.debug.enter(c); await frames(60); c.vx = Math.cos(c.a) * 120; c.vy = Math.sin(c.a) * 120; await frames(6); const s = st(), cam = M.gfx.camera.position, l = c.mesh.worldToLocal(cam.clone()), t = M.cockpit.seatOf('sedan'); return { s, l: [l.x, l.y, l.z].map(v => +v.toFixed(2)), eye: [t.x, t.y, t.z].map(v => +v.toFixed(2)), cab: G.inCab }; }""")
            R.check('in the car your eyes are at the wheel', r['s']['on'] and r['cab'] and all(abs(p - q) < .6 for p, q in zip(r['l'], r['eye'])), str(r)); await shot('cockpit')
            r = await ev("async () => { const P = __ps, c = P.player.car; P.camS.yaw = c.a; c.a += .5; await frames(3); return Math.abs(Math.atan2(Math.sin(P.camS.yaw - c.a), Math.cos(P.camS.yaw - c.a))); }"); R.check('the view turns with the car', r < .15, str(r))
            r = await ev("async () => { const P = __ps; P.camS.yaw = P.player.car.a + 2; P.camS.lookT = 1.5; await frames(2); const a = Math.atan2(Math.sin(P.camS.yaw - P.player.car.a), Math.cos(P.camS.yaw - P.player.car.a)); await new Promise(r => setTimeout(r, 2000)); await frames(50); const b = Math.atan2(Math.sin(P.camS.yaw - P.player.car.a), Math.cos(P.camS.yaw - P.player.car.a)); return [a, b]; }"); R.check('look round, then ahead again', abs(r[0] - 2) < .2 and abs(r[1]) < .2, str(r))
            await ev("() => M.view.setView('me')"); await settle(30); s = await ev('() => st()'); R.check('with me in the picture, in the car', not s['on'] and s['d'] > 40 and good(s), str(s)); await shot('car')
            r = await ev("async () => { __ps.debug.exit(); await frames(60); return { car: !!__ps.player.car, cab: !!__ps.G.inCab, s: st() }; }"); R.check('getting out tidies the cockpit away', not r['car'] and not r['cab'] and good(r['s']), str(r))

            # every tilt and distance, turning all the way round: never under the ground, never inside a house, never broken
            r = await ev("""async () => { const P = __ps, bad = []; for (const [x, y] of [[M.core.HBF.x, M.core.HBF.y], [39620, 25200], [37300, 23600]]) { const p = M.core.onFoot(x, y); P.tp(p.x, p.y); M.gfx.streamCity(p.x, p.y, true); for (const pf of [-1.2, -.6, 0, .28, .8, 1.54]) for (const zf of [.34, 1, 3, 9]) { Object.assign(P.G.view, { eyes: 0, pf, zf }); for (let k = 0; k < 2; k++) { P.camS.yaw += 2.1; P.camS.lookT = 1; for (let i = 0; i < 40; i++) M.view.playCamera(.05); const s = st(); if (!s.ok || s.under || s.inHouse || Math.abs(M.gfx.camera.quaternion.length() - 1) > .01) bad.push([Math.round(x), pf, zf, s.under, s.inHouse, s.ok]); } } } P.G.view.pf = .28; P.G.view.zf = 1; return bad; }""")
            R.check('every angle and distance is a good place to look from', len(r) == 0, str(r)[:300])

            # the save remembers your view; a scene shows everybody from outside
            r = await ev("async () => { M.view.setView('eyes'); M.core.save(); const s = JSON.parse(localStorage.getItem('port-solana-v2')); await frames(20); const a = __ps.G.eyesOn; M.game.startCut([['P', 'Look at that.'], ['M', 'At what?'], ['P', 'At you, from outside.']], __ps.player.x + 30, __ps.player.y, () => {}); await frames(6); const cut = __ps.G.state, b = __ps.G.eyesOn; let n = 0; while (__ps.G.state === 'cut' && n++ < 30) { __ps.debug.skip(); __ps.sim(.2); } return { v: s.view, a, cut, b }; }")
            R.check('the save remembers the view', r['v'] and r['v']['eyes'] == 1, str(r)); R.check('scenes are seen from outside', r['cut'] == 'cut' and not r['b'], str(r))
            R.check('no page errors', not errs, '; '.join(errs[:3])); await b.close()
    finally:
        srv.terminate()
    raise SystemExit(R.done())

if __name__ == '__main__': asyncio.run(main())
