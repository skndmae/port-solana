"""Quick check that Port Solana still starts and the basics work: walking, driving, the moves, the pause menu, the seasons.

    python3 tests/smoke.py              desktop size
    python3 tests/smoke.py phone        iPhone size with touch

Screenshots go to tests/out/. Takes about one to three minutes.
"""
import asyncio, os, sys
from playwright.async_api import async_playwright
from common import OUT, Report, browser, free_port, serve, site_copy

PHONE = len(sys.argv) > 1 and sys.argv[1] == 'phone'


async def main():
    os.makedirs(OUT, exist_ok=True); site = site_copy(); port = free_port(); srv = serve(site, port); R = Report()
    try:
        async with async_playwright() as pw:
            b = await browser(pw)
            ctx = await b.new_context(viewport={'width': 390, 'height': 844} if PHONE else {'width': 1280, 'height': 800}, is_mobile=PHONE, has_touch=PHONE, device_scale_factor=2 if PHONE else 1)
            pg = await ctx.new_page(); errs = []
            pg.on('pageerror', lambda e: errs.append(str(e)))
            pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' and 'GL Driver' not in m.text and 'GPU stall' not in m.text else None)
            shot = lambda n: pg.screenshot(path=os.path.join(OUT, ('phone_' if PHONE else '') + n + '.png'))
            await pg.goto(f'http://127.0.0.1:{port}/index.html')
            await pg.wait_for_function('window.__ps', timeout=180000); R.check('title screen loads', True); await shot('1_title')
            await pg.evaluate('window.__noPia = 1; __ps.startGame(0)'); await pg.wait_for_timeout(1500)   # the tests skip Pia's welcome scene
            R.check('game starts', await pg.evaluate("__ps.G.state === 'play'"))
            # walk
            x0 = await pg.evaluate('__ps.player.x + __ps.player.y')
            await pg.evaluate('__ps.player.a = __ps.camS.yaw'); await pg.keyboard.down('KeyW'); await pg.wait_for_timeout(1200); await pg.keyboard.up('KeyW'); await pg.evaluate('__ps.sim(.6)')
            R.check('walks', abs(await pg.evaluate('__ps.player.x + __ps.player.y') - x0) > 1); await shot('2_walk')
            # drive
            await pg.evaluate('__ps.debug.enterNearest()'); R.check('gets into a car', await pg.evaluate("__ps.player.mode === 'car'"))
            await pg.keyboard.down('KeyW'); await pg.wait_for_timeout(1500); await pg.keyboard.up('KeyW'); await pg.evaluate('__ps.sim(.8)'); await shot('3_drive')
            await pg.keyboard.press('KeyE'); await pg.evaluate('__ps.sim(.4)'); R.check('gets out', await pg.evaluate("__ps.player.mode === 'foot'"))
            # moves: sit down, wave, stand up
            why = await pg.evaluate("JSON.stringify({ wanted: __ps.G.wanted, down: +__ps.player.downT.toFixed(2), mode: __ps.player.mode })")
            await pg.evaluate("__ps.G.wanted = 0; __ps.sim(1.5)")   # a bump while driving can leave stars or a stumble; not what this check is about
            # the car you just left can still be rolling, and a car rolling into you gets you up again: stop the ones close by
            await pg.evaluate("(() => { const P = __ps.player; for (const c of __ps.G.cars) if (!c.gone && Math.hypot(c.x - P.x, c.y - P.y) < 90) { c.vx = c.vy = 0; c.roll2 = 0; } __ps.sim(.3); })()")
            # stopping next to a green $ marker opens a job offer: say "Later", it is not what this check is about
            await pg.evaluate("if (__ps.G.state === 'dialog') document.getElementById('dlgNo').click()")
            await pg.evaluate("import('./js/body.js').then(b => { window.__b = b; b.doMove('sit'); __ps.sim(2.5); })"); await pg.wait_for_timeout(500)
            await pg.evaluate("if (__b.B.go) __ps.sim(6)")   # a bench nearby: the walk over to it can take a few seconds
            # traffic can knock you off your seat (you may be sitting on the road): try again, up to twice
            for _ in range(2):
                if await pg.evaluate("!!__b.B.body"): break
                await pg.evaluate("(() => { const P = __ps.player; for (const c of __ps.G.cars) if (!c.gone && Math.hypot(c.x - P.x, c.y - P.y) < 300) { c.vx = c.vy = 0; c.roll2 = 0; } __ps.G.wanted = 0; __ps.sim(1.5); __b.doMove('sit'); __ps.sim(2.5); if (__b.B.go) __ps.sim(6); })()")
            R.check("sits down", await pg.evaluate("!!__b.B.body"), await pg.evaluate("JSON.stringify({ body: __b.B.body, go: !!__b.B.go, wanted: __ps.G.wanted, state: __ps.G.state, mode: __ps.player.mode, down: __ps.player.downT, surr: !!__ps.player.surr })") + ' after car: ' + why)
            await pg.evaluate("__b.doMove('wave'); __ps.sim(.5)"); await shot('4_sit_wave')
            await pg.evaluate("__b.doMove('sit'); __ps.sim(1)"); R.check('stands up', await pg.evaluate("!__b.B.body"))
            await pg.evaluate("__b.openMoves()"); R.check('moves menu opens', await pg.evaluate("!document.querySelector('#moves').classList.contains('hide')")); await shot('5_moves')
            await pg.evaluate("__b.closeMoves()")
            # pause menu
            await pg.evaluate("document.querySelector('#bPause').click()"); R.check('pause menu', await pg.evaluate("__ps.G.state === 'pause'")); await shot('6_pause')
            # seasons: the Season button goes Auto, Summer, Winter; winter brings snow, summer takes it away
            season = "document.querySelector('#pSeason')"
            while (await pg.evaluate(season + '.textContent')) != 'Season: Winter': await pg.evaluate(season + '.click()')
            await pg.evaluate("document.querySelector('#pResume').click()"); await pg.wait_for_timeout(2500)
            R.check('winter brings snow', await pg.evaluate("__ps.G.winter === true && __ps.G.snow > .05"), 'snow ' + str(await pg.evaluate('__ps.G.snow'))); await shot('7_winter')
            await pg.evaluate("document.querySelector('#bPause').click()")
            while (await pg.evaluate(season + '.textContent')) != 'Season: Summer': await pg.evaluate(season + '.click()')
            s1 = await pg.evaluate("document.querySelector('#pResume').click(); __ps.G.snow"); await pg.wait_for_timeout(4000); s2 = await pg.evaluate('__ps.G.snow')
            R.check('summer melts it', await pg.evaluate("__ps.G.winter === false") and s2 < s1 * .8, f'snow {s1:.2f} -> {s2:.2f}')
            R.check('no errors on the page', not errs, ' | '.join(errs[:4]))
            await b.close()
    finally:
        srv.terminate()
    return R.done()

sys.exit(asyncio.run(main()))
