"""Juan Faraz check: he loads, stands, walks and runs next to the player, and nothing breaks.

    python3 tests/juan.py

Screenshots go to tests/out/ (juan_idle.png, juan_walk.png, juan_run.png, juan_night.png).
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
            await pg.evaluate('window.__noPia = 1; __ps.startGame(0)'); await pg.wait_for_timeout(1500)
            await pg.evaluate('__ps.G.wanted = 0; __ps.debug.hour(14); __ps.debug.juan(26, 0, "idle")')
            await pg.wait_for_function('__ps.AV && __ps.AV[4]', timeout=120000)
            R.check('Juan loads', True)
            await pg.evaluate('__ps.sim(1.2)'); await pg.wait_for_timeout(500)
            R.check('Juan is on screen', await pg.evaluate('__ps.AV[4].root.visible'))
            await pg.screenshot(path=os.path.join(OUT, 'juan_idle.png'))
            for mode in ('walk', 'run'):
                await pg.evaluate(f'__ps.debug.juan(26, 0, "{mode}")'); await pg.evaluate('__ps.sim(.8)'); await pg.wait_for_timeout(400)
                await pg.screenshot(path=os.path.join(OUT, f'juan_{mode}.png'))
            await pg.evaluate('__ps.debug.juan(26, 0, "idle"); __ps.debug.hour(22)'); await pg.evaluate('__ps.sim(1.5)'); await pg.wait_for_timeout(500)
            await pg.screenshot(path=os.path.join(OUT, 'juan_night.png'))
            R.check('no page errors', not errs, '; '.join(errs[:3]))
            await b.close()
    finally:
        srv.terminate()
    raise SystemExit(R.done())

asyncio.run(main())
