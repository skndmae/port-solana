"""A day in the Westfalenpark in free play: up the Florianturm, a look through a telescope, down again, and a ride on the chairlift.

    python3 tests/park.py            with a keyboard
    python3 tests/park.py phone      on a phone
"""
import asyncio, os, sys
from playwright.async_api import async_playwright
from common import OUT, Report, browser, free_port, serve, site_copy

PHONE = 'phone' in sys.argv


async def main():
    os.makedirs(OUT, exist_ok=True); site = site_copy(); port = free_port(); srv = serve(site, port); R = Report()
    try:
        async with async_playwright() as pw:
            b = await browser(pw); pg = await (await b.new_context(viewport={'width': 390, 'height': 844} if PHONE else {'width': 900, 'height': 600}, has_touch=PHONE, is_mobile=PHONE)).new_page(); errs = []; ev = pg.evaluate
            pg.on('pageerror', lambda e: errs.append(str(e)))
            await pg.goto(f'http://127.0.0.1:{port}/index.html'); await pg.wait_for_function('window.__ps', timeout=180000)
            await ev("window.__noPia = 1; __ps.startGame(0); __ps.debug.rain(0)"); await pg.wait_for_timeout(1500)
            await ev("""async () => { const [P, C, L] = await Promise.all(['park', 'city', 'love'].map(f => import(`./js/${f}.js`))); Object.assign(window, { PK: P, CT: C, LV: L }); const k = (c, on) => dispatchEvent(new KeyboardEvent(on ? 'keydown' : 'keyup', { code: c, key: c.replace('Key', '').toLowerCase(), bubbles: true })); window.hold = (c, s) => { k(c, true); __ps.sim(s); k(c, false); }; window.press = c => { k(c, true); k(c, false); __ps.sim(.4); };
              window.go = (p, dx = 0, dy = 0) => { __ps.streamCity(p.x, p.y, true); __ps.player.x = p.x + dx; __ps.player.y = p.y + dy; if (LV.C.on) { LV.C.x = p.x + 14; LV.C.y = p.y + 10; } __ps.sim(.6); }; window.where = () => CT.INN.z ? CT.INN.z.name : null; LV.C.on = true; }""")
            label = "document.querySelector('#bEnter').textContent" if await ev("!!document.querySelector('#bEnter')") else None
            await ev("__ps.debug.hour(18.6); go(PK.TDOOR, 0, 5)"); await ev("press('KeyE')"); R.check('the lift takes you up', await ev("where()") == 'deck')
            h = await ev("(async () => { const c = await import('./js/core.js'); return Math.round(c.groundH(__ps.player.x, __ps.player.y)); })()"); R.check('142 metres up', h > 1400, f'floor at {h}'); R.check('your partner came along', await ev("Math.hypot(LV.C.x - __ps.player.x, LV.C.y - __ps.player.y)") < 60)
            await ev("hold('KeyW', 6)"); d = await ev("Math.hypot(__ps.player.x - PK.DECK.x, __ps.player.y - PK.DECK.y)"); R.check('the railing holds', d < 97, f'{d:.0f} of 97'); await pg.wait_for_timeout(400); await pg.screenshot(path=os.path.join(OUT, 'park_deck.png'))
            await ev("go(PK.DECK.scopes[3]); press('KeyE')"); await pg.wait_for_timeout(500); R.check('the telescope shows a round picture', await ev("!!__ps.G.cam && !document.querySelector('#lens').classList.contains('hide')")); await pg.screenshot(path=os.path.join(OUT, 'park_look.png'))
            await ev("press('KeyE')"); R.check('and lets you go again', await ev("!__ps.G.cam && !__ps.G.ctl && document.querySelector('#lens').classList.contains('hide')"))
            b0 = await ev("__ps.G.love.bond"); await ev("__ps.sim(6)"); await pg.wait_for_timeout(200); R.check('watching the sunset together counts', await ev("__ps.G.love.bond") > b0)
            await ev("[...document.querySelectorAll('#rom button')][1]?.click(); __ps.G.state = 'play'"); await ev("go(PK.DECK.p(0, -56)); press('KeyE')"); R.check('the lift takes you down', await ev("where()") is None and await ev("Math.hypot(__ps.player.x - PK.TDOOR.x, __ps.player.y - PK.TDOOR.y)") < 40)
            await ev("go(PK.LIFT.board); press('KeyE'); __ps.sim(8)"); R.check('a chair picks you up', await ev("where()") == 'ride'); await pg.wait_for_timeout(500); await pg.screenshot(path=os.path.join(OUT, 'park_ride.png'))
            await ev("__ps.sim(46)"); d = await ev("Math.hypot(__ps.player.x - PK.LIFT.off.x, __ps.player.y - PK.LIFT.off.y)"); R.check('and drops you at the roses', await ev("where()") is None and d < 60 and not await ev("!!__ps.G.ctl"), f'{d:.0f} away')
            await ev("[...document.querySelectorAll('#rom button')][1]?.click(); __ps.G.state = 'play'; go(PK.TDOOR, 0, 5); __ps.G.wanted = 2; press('KeyE')"); R.check('not with the police behind you', await ev("where()") is None); await ev("__ps.G.wanted = 0; press('KeyE')")
            R.check('up again without them', await ev("where()") == 'deck'); await ev("(async () => { const g = await import('./js/game.js'); __ps.G.hp = 0; g.wasted(); __ps.sim(9); })()"); R.check('knocked out up there: you wake up down in the city', await ev("where()") is None and await ev("__ps.G.state") == 'play', str(await ev("[__ps.G.state, where()]")))
            R.check('no page errors', not errs, '; '.join(errs[:3])); await b.close()
    finally:
        srv.terminate()
    raise SystemExit(R.done())

asyncio.run(main())
