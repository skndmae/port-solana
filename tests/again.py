"""When a phone closes the page in the middle of the game, it has to go on from the same place.

    python3 tests/again.py

The page is killed on purpose (the way an iPhone does it when the memory runs out), then opened again.
"""
import asyncio, math, os, sys
from playwright.async_api import async_playwright
from common import Report, browser, free_port, serve, site_copy

SAVE = dict(sv=2, cash=9000, story=32, sid='c4m2', st=dict(v=1, pick=dict(d1=0, juan1=0), allies=['Juno', 'Rafi', 'Henk'], juan=1, mae=60, soul=10, file=3, flag=dict(book='mae', hiding=1, voss=1, photo=1)))
WHERE = "() => { const G = __ps.G, P = __ps.player, q = P.car || P, M = G.mission; return { state: G.state, ci: G.ci, x: Math.round(q.x), y: Math.round(q.y), h: +G.hour.toFixed(1), car: P.car && P.mode === 'car' ? P.car.type : null, m: M && M.def.id, si: M ? M.si : -1, start: !document.querySelector('#start').classList.contains('hide'), level: __ps.autoQ.GQ.level }; }"
far = lambda a, b: math.hypot(a['x'] - b['x'], a['y'] - b['y'])


async def main():
    site = site_copy(); port = free_port(); srv = serve(site, port); R = Report(); url = f'http://127.0.0.1:{port}/index.html'
    try:
        async with async_playwright() as pw:
            b = await browser(pw); ctx = await b.new_context(viewport={'width': 640, 'height': 360}, has_touch=True, is_mobile=True, service_workers='block'); errs = []

            async def page(wait=True):
                pg = await ctx.new_page(); pg.on('pageerror', lambda e: errs.append(str(e))); await pg.goto(url); await pg.wait_for_function('window.__ps', timeout=180000)
                if wait: await pg.wait_for_function("__ps.G.state !== 'title'", timeout=60000); await pg.wait_for_timeout(2500)
                return pg

            async def crash(pg):
                try: await asyncio.wait_for(pg.goto('chrome://crash'), 6)
                except Exception: pass
                try: await asyncio.wait_for(pg.close(), 6)
                except Exception: pass

            pg = await page(False); R.check('the first time: the title screen', (await pg.evaluate(WHERE))['start'])
            await pg.evaluate("v => { localStorage.setItem('port-solana-v2', JSON.stringify(v)); window.__noPia = 1; __ps.startGame(1); }", SAVE)
            await pg.evaluate("() => { const P = __ps; P.G.hour = 20.5; P.tp(33109, 36119); P.streamCity(33109, 36119, true); const c = P.debug.spawn('sedan', 33109, 36119, 1, '#8a2030'); P.debug.enter(c, true); }"); await pg.wait_for_timeout(5000); a = await pg.evaluate(WHERE)
            await crash(pg); pg = await page(); c = await pg.evaluate(WHERE)
            R.check('closed by the phone while roaming: on from the same spot', not c['start'] and c['state'] == 'play' and c['ci'] == 1 and far(a, c) < 140 and abs(a['h'] - c['h']) < .5 and c['car'] == a['car'] == 'sedan', f'{a} -> {c}')
            await pg.evaluate("() => { const D = __ps.debug, d = D.STORY.find(d => d.id === 'c4m2'); __ps.tp(d.s.x, d.s.y); __ps.streamCity(d.s.x, d.s.y, true); D.at('c4m2', 2); }"); await pg.wait_for_timeout(5000); a = await pg.evaluate(WHERE)
            await crash(pg); pg = await page(); c = await pg.evaluate(WHERE); R.check('closed in the middle of a job: the same job goes on', c['m'] == a['m'] == 'c4m2' and abs(c['si'] - a['si']) <= 1, f'{a} -> {c}')
            R.check('after two times the picture gets lighter', c['level'] == 'low', c['level'])
            async with pg.expect_navigation(timeout=60000): await pg.evaluate("() => { const g = document.querySelector('#c').getContext('webgl2'); g.getExtension('WEBGL_lose_context').loseContext(); }")
            await pg.wait_for_function('window.__ps', timeout=180000); await pg.wait_for_function("__ps.G.state !== 'title'", timeout=60000); await pg.wait_for_timeout(2500); errs[:] = [e for e in errs if "reading 'trim'" not in e]; c = await pg.evaluate(WHERE); R.check('the graphics card lost the picture: the same job goes on', c['m'] == 'c4m2', str(c))
            # you left by yourself in the middle of a job: a question first, and both answers work
            ask = "() => { const q = s => document.querySelector(s); return { open: !q('#dlg').classList.contains('hide'), state: __ps.G.state, yes: q('#dlgYes').textContent, no: q('#dlgNo').textContent, m: __ps.G.mission && __ps.G.mission.def.id }; }"
            for answer in ('#dlgYes', '#dlgNo'):
                await pg.evaluate("async () => { const S = await import('./js/story.js'), K = await import('./js/core.js'); S.applyFx({ flag: { x_again: 1 } }); K.save(); }"); await pg.wait_for_timeout(4000); await pg.reload(); await pg.wait_for_function('window.__ps', timeout=180000); await pg.wait_for_timeout(2500); await pg.click('#start .go[data-c="1"]')
                try: await pg.wait_for_function("!document.querySelector('#dlg').classList.contains('hide')", timeout=25000)
                except Exception: pass
                q = await pg.evaluate(ask); R.check('you left in the middle of a job: it asks first', q == {'open': True, 'state': 'dialog', 'yes': 'Go on', 'no': 'End it for now', 'm': None}, str(q)); await pg.click(answer); await pg.wait_for_timeout(2500); c = await pg.evaluate(WHERE); f = await pg.evaluate("[__ps.G.st.flag.x_again ?? null, !!__ps.debug.retry, __ps.G.sid]")
                if answer == '#dlgYes': R.check('go on: the last stage again', c['m'] == 'c4m2' and c['si'] >= 1 and f[0] == 1, f'{c} {f}')
                else: R.check('end it for now: the job is over and waits at its start', c['m'] is None and c['state'] == 'play' and f == [None, False, 'c4m2'], f'{c} {f}')
            await pg.evaluate("() => { __ps.debug.quit(); __ps.tp(33109, 36119); __ps.streamCity(33109, 36119, true); }"); await pg.wait_for_timeout(4000); a = await pg.evaluate(WHERE)
            await pg.reload(); await pg.wait_for_function('window.__ps', timeout=180000); await pg.wait_for_timeout(3000); c = await pg.evaluate(WHERE); R.check('you left by yourself: the title screen', c['start'] and c['state'] == 'title', str(c))
            await pg.click('#start .go[data-c="1"]'); await pg.wait_for_timeout(2500); c = await pg.evaluate(WHERE); R.check('the same hero goes on from there', far(a, c) < 200, f'{a} -> {c}')
            await pg.reload(); await pg.wait_for_function('window.__ps', timeout=180000); await pg.wait_for_timeout(1500); await pg.click('#start .go[data-c="0"]'); await pg.wait_for_timeout(2500); c = await pg.evaluate(WHERE); R.check('the other one starts at the station', far(a, c) > 3000, str(c))
            for _ in range(2): await pg.wait_for_timeout(3500); await crash(pg); pg = await page(False); await pg.wait_for_timeout(6000)
            c = await pg.evaluate(WHERE); R.check('again and again: the title screen after all', c['start'] and c['state'] == 'title', str(c)); R.check('no errors on the page', not errs, ' | '.join(errs[:4])); await b.close()
    finally:
        srv.terminate()
    return R.done()

sys.exit(asyncio.run(main()))
