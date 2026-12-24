"""Juan mission: the very first story mission. Drive to the U Tower, punch Juan, he runs away, mission passes.

    python3 tests/juan_mission.py

Also checks old saves (no sv marker) shift by one so existing progress keeps its meaning.
Screenshots go to tests/out/ (jm_shout.png, jm_punch.png, jm_run.png).
"""
import asyncio, os
from playwright.async_api import async_playwright
from common import OUT, Report, browser, free_port, serve, site_copy


async def main():
    os.makedirs(OUT, exist_ok=True); site = site_copy(); port = free_port(); srv = serve(site, port); R = Report()
    try:
        async with async_playwright() as pw:
            b = await browser(pw); ctx = await b.new_context(viewport={'width': 1000, 'height': 700})
            pg = await ctx.new_page(); errs = []
            pg.on('pageerror', lambda e: errs.append(str(e)))
            pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' and 'GL Driver' not in m.text and 'GPU stall' not in m.text and 'Failed to load resource' not in m.text else None)
            await pg.goto(f'http://127.0.0.1:{port}/index.html')
            await pg.wait_for_function('window.__ps', timeout=180000)
            # an old save (no sv) with 3 missions done must become 4
            await pg.evaluate("localStorage.setItem('port-solana-v2', JSON.stringify({cash: 100, story: 3}))")
            await pg.evaluate('window.__noPia = 1; __ps.startGame(0)'); await pg.wait_for_timeout(1500)
            R.check('old save (3 done) becomes 4', await pg.evaluate('__ps.G.story') == 4, str(await pg.evaluate('__ps.G.story')))
            R.check('new saves are marked', await pg.evaluate("JSON.parse(localStorage.getItem('port-solana-v2')).sv") == 2)
            await pg.evaluate('__ps.G.wanted = 0; __ps.debug.hour(14)')
            await pg.evaluate('__ps.debug.story(0)'); await pg.evaluate('__ps.sim(.5)')
            i = await pg.evaluate('__ps.debug.juanInfo()')
            R.check('mission 1 is Rapido, Rapido', i['mission'] == 'Rapido, Rapido', str(i['mission']))
            R.check('there are 18 story missions', i['len'] == 18, str(i['len']))
            R.check('Juan stands at the tower', i['on'] and not i['done'])
            # arrive by car: step 0 needs a car, so cheat the step forward to the punch step
            await pg.evaluate('__ps.G.mission.si = 1')
            await pg.evaluate('__ps.tp(__ps.debug.juanInfo().x - 14, __ps.debug.juanInfo().y)')
            await pg.evaluate('__ps.player.mode = "foot"; __ps.player.a = 0')
            await pg.wait_for_function('__ps.AV && __ps.AV[4]', timeout=120000)
            await pg.evaluate('__ps.sim(2.8)'); await pg.wait_for_timeout(500)
            await pg.screenshot(path=os.path.join(OUT, 'jm_shout.png'))
            # swing: fists
            await pg.evaluate('__ps.selectWeapon(0); __ps.G.stam = 100; __ps.combat.melee()')
            await pg.evaluate('__ps.sim(.6)'); await pg.wait_for_timeout(300)
            i = await pg.evaluate('__ps.debug.juanInfo()')
            R.check('the punch lands', i['done'], str(i))
            await pg.screenshot(path=os.path.join(OUT, 'jm_punch.png'))
            await pg.evaluate('__ps.sim(2.5)'); await pg.wait_for_timeout(300)
            j2 = await pg.evaluate('__ps.debug.juanInfo()')
            R.check('Juan runs away', j2['mode'] == 'run' and ((j2['x'] - i['x']) ** 2 + (j2['y'] - i['y']) ** 2) ** .5 > 60, str(j2))
            await pg.screenshot(path=os.path.join(OUT, 'jm_run.png'))
            R.check('mission passed, story moved to 1', j2['mission'] is None and j2['story'] == 1, f"{j2['mission']} {j2['story']}")
            await pg.evaluate('__ps.sim(8)')
            j3 = await pg.evaluate('__ps.debug.juanInfo()')
            R.check('Juan is gone after running', not j3['on'])
            R.check('no page errors', not errs, '; '.join(errs[:3]))
            await b.close()
    finally:
        srv.terminate()
    raise SystemExit(R.done())

asyncio.run(main())
