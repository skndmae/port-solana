"""Chapter 3 played from start to finish by a test player, once for each owner of the black book.

    python3 tests/story3.py mae      Mae has the book, first option everywhere
    python3 tests/story3.py ilka     Ilka has it, second options, seen by every guard
    python3 tests/story3.py me       you kept it, third options where there are three
"""
import asyncio, os, sys
from playwright.async_api import async_playwright
from common import ROOT, OUT, Report, browser, free_port, serve, site_copy

ROADS = {
    'mae': (dict(d1=0, juan1=0), dict(allies=['Juno', 'Abuelita', 'Rafi'], juan=2, mae=70, flag=dict(book='mae')), dict(page=2)),
    'ilka': (dict(d1=1, juan1=1), dict(allies=['Juno', 'Rafi', 'Ilka'], juan=1, flag=dict(book='ilka')), dict(toast=1, twins=1, juan2=1, model=1, match=1, front=1, page=1, keys=1, save=1, grab=1, loud=1)),
    'me': (dict(d1=2, juan1=2), dict(allies=['Juno'], juan=-2, soul=-30, flag=dict(book='me')), dict(toast=2, twins=2, juan2=2, model=2, sale=0, page=0, keys=2, grab=0, lazy=1)),
}


async def main():
    road = sys.argv[1] if len(sys.argv) > 1 else 'mae'; only = sys.argv[2].split(',') if len(sys.argv) > 2 else None
    pick, st, picks = ROADS[road]; os.makedirs(OUT, exist_ok=True); site = site_copy(); port = free_port(); srv = serve(site, port); R = Report()
    try:
        async with async_playwright() as pw:
            b = await browser(pw); pg = await (await b.new_context(viewport={'width': 900, 'height': 600})).new_page(); errs = []
            pg.on('pageerror', lambda e: errs.append(str(e)))
            pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' and 'GL Driver' not in m.text and 'GPU stall' not in m.text and 'Failed to load resource' not in m.text else None)
            await pg.goto(f'http://127.0.0.1:{port}/index.html'); await pg.wait_for_function('window.__ps', timeout=180000); ev = pg.evaluate
            await ev("v => localStorage.setItem('port-solana-v2', JSON.stringify(v))", dict(sv=2, cash=9000, story=18, sid='c3m1', st=dict(v=1, pick=pick, **st)))
            await ev("window.__noPia = 1; __ps.startGame(0); __ps.G.love.rom = 'friends'; __ps.debug.rain(0)"); await pg.add_script_tag(path=os.path.join(ROOT, 'tests', 'storybot.js')); await pg.wait_for_timeout(1500)
            ids = await ev("__ps.debug.STORY.filter(d => d.ch === 3 && (!d.if || d.if())).map(d => d.id)"); R.check('eleven jobs in chapter 3 on this road', len(ids) == 11, ' '.join(ids))
            for mid in ids:
                if only and mid not in only: continue
                for _ in range(8):
                    if await ev("__ps.G.state") != 'cut': break
                    await ev("Bot.cutLoop({})")
                await ev("__ps.debug.PIA.pend = -1; if (__ps.debug.PIA.ph !== 'story') __ps.debug.PIA.ph = 'off'")
                await ev("id => Bot.start(id)", mid); before = await ev("__ps.debug.STORY.findIndex(d => d.id === __ps.G.mission?.def.id) + 1 || __ps.G.story"); await pg.wait_for_timeout(1500); ok = await ev("p => Bot.intro(p)", picks) and await ev("id => !!__ps.G.mission && __ps.G.mission.def.id === id", mid); res = 'no intro'; tries = 0; full = []
                for _ in range(60):
                    if not ok: break
                    res = await ev("p => Bot.one(p)", picks)
                    if res == 'photo': await pg.wait_for_timeout(300); await ev("__ps.sim(1.2)")
                    elif res == 'defend':
                        for _ in range(500):
                            if not await ev("Bot.hit()"): break
                            await pg.wait_for_timeout(120)
                    elif res.startswith(('FAILED', 'DEAD')) and tries < 3 and await ev("Bot.again()"): tries += 1
                    elif res in ('done', 'stuck') or res.startswith(('FAILED', 'DEAD')): break
                title = await ev("id => __ps.debug.STORY.find(d => d.id === id).t", mid); log = await ev("(() => { const l = Bot.log.slice(); Bot.log.length = 0; return l; })()")
                R.check(f'{mid} {title}', res == 'done' and await ev("__ps.G.story") > before, res + (f', {tries} second chances' if tries else '')); print('      ' + ' / '.join(x.strip() for x in log if x.startswith('   ') or 'FAIL' in x)[:900] if res == 'done' else '      ' + '\n      '.join(log[-14:]))
                for _ in range(60):
                    if not await ev("__ps.G.scene"): break
                    await pg.wait_for_timeout(300)
                await ev("Bot.finish({})")
            if not only:
                for _ in range(20):
                    if await ev("__ps.G.state") == 'story': break
                    await pg.wait_for_timeout(500)
                R.check('the chapter report comes up', await ev("__ps.G.state") == 'story'); await pg.screenshot(path=os.path.join(OUT, f'story3_{road}.png')); await ev("__ps.debug.closePage()")
                s = await ev("JSON.parse(localStorage.getItem('port-solana-v2')).st"); print('      ', {k: s[k] for k in ('mae', 'soul', 'file', 'juan', 'allies', 'foes', 'flag')})
                R.check('Henk is on your side, Mae hides in the dorm', 'Henk' in s['allies'] and s['flag'].get('hiding') == 1); d = await ev("(async () => { const c = await import('./js/core.js'); return [Math.round(c.BOSS.x), Math.round(c.BOSS.y)]; })()"); R.check('she stands at the dorm afterwards', abs(d[0] - 17098) < 300 and abs(d[1] - 46857) < 300, str(d))
            R.check('no page errors', not errs, '; '.join(errs[:3])); await b.close()
    finally:
        srv.terminate()
    raise SystemExit(R.done())

asyncio.run(main())
