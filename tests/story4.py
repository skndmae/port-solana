"""Chapter 4 played from start to finish by a test player, once for each answer to the big decision about Lio.

    python3 tests/story4.py protect  Mae has the book, Lio stays and lies for you
    python3 tests/story4.py hand     Ilka has it, second options, Lio is handed over
    python3 tests/story4.py use      you kept it, third options, Lio is used against his father
"""
import asyncio, os, sys
from playwright.async_api import async_playwright
from common import ROOT, OUT, Report, browser, free_port, serve, site_copy

BASE = dict(hiding=1, voss=1)
ROADS = {
    'protect': (dict(d1=0, juan1=0), dict(allies=['Juno', 'Abuelita', 'Rafi', 'Henk'], juan=2, mae=70, soul=10, file=4, flag=dict(book='mae', photo=1, soft=1, radio=1, **BASE)), dict(d2=1)),
    'hand': (dict(d1=1, juan1=1), dict(allies=['Juno', 'Rafi', 'Ilka', 'Henk'], juan=1, mae=40, file=5, flag=dict(book='ilka', burned='terrace', **BASE)), dict(letter=1, tank=1, juan3=1, mole=1, dream=1, lio1=1, stand=1, bluff1=1, bluff2=1, d2=0, slow=1)),
    'use': (dict(d1=2, juan1=2), dict(allies=['Juno', 'Henk'], juan=-2, soul=-30, mae=20, file=8, flag=dict(book='me', burned='archive', **BASE)), dict(letter=0, tank=0, juan3=2, mole=2, dream=2, lio1=2, stand=2, bluff1=2, bluff2=2, d2=2, blind=1)),
}
LIO = {'protect': 'double', 'hand': 'fired', 'use': 'used'}


async def main():
    road = sys.argv[1] if len(sys.argv) > 1 else 'protect'; only = sys.argv[2].split(',') if len(sys.argv) > 2 else None
    pick, st, picks = ROADS[road]; os.makedirs(OUT, exist_ok=True); site = site_copy(); port = free_port(); srv = serve(site, port); R = Report()
    try:
        async with async_playwright() as pw:
            b = await browser(pw); pg = await (await b.new_context(viewport={'width': 560, 'height': 360})).new_page(); errs = []
            pg.on('pageerror', lambda e: errs.append(str(e)))
            pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' and 'GL Driver' not in m.text and 'GPU stall' not in m.text and 'Failed to load resource' not in m.text else None)
            await pg.goto(f'http://127.0.0.1:{port}/index.html'); await pg.wait_for_function('window.__ps', timeout=180000); ev = pg.evaluate
            await ev("v => localStorage.setItem('port-solana-v2', JSON.stringify(v))", dict(sv=2, cash=9000, story=31, sid='c4m1', st=dict(v=1, pick=pick, **st)))
            await ev("window.__noPia = 1; __ps.startGame(0); __ps.G.love.rom = 'friends'; __ps.G.love.bond = 44; __ps.debug.rain(0)"); await ev("async () => { const X = await import('./js/gfx.js'); X.applyQuality('low'); }"); await pg.add_script_tag(path=os.path.join(ROOT, 'tests', 'storybot.js')); await pg.wait_for_timeout(1500)
            ids = await ev("__ps.debug.STORY.filter(d => d.ch === 4 && (!d.if || d.if())).map(d => d.id)"); R.check('nine jobs in chapter 4', len(ids) == 9, ' '.join(ids))
            for mid in ids:
                if only and mid not in only: continue
                for _ in range(8):
                    if await ev("__ps.G.state") != 'cut': break
                    await ev("Bot.cutLoop({})")
                await ev("__ps.debug.PIA.pend = -1; if (__ps.debug.PIA.ph !== 'story') __ps.debug.PIA.ph = 'off'; __ps.G.cash = Math.max(__ps.G.cash, 5000)")
                await ev("id => Bot.start(id)", mid); before = await ev("__ps.debug.STORY.findIndex(d => d.id === __ps.G.mission?.def.id) + 1 || __ps.G.story"); await pg.wait_for_timeout(1500); ok = await ev("p => Bot.intro(p)", picks) and await ev("id => !!__ps.G.mission && __ps.G.mission.def.id === id", mid); res = 'no intro'; tries = 0
                for _ in range(80):
                    if not ok: break
                    if await ev("__ps.G.state") == 'love': await ev("[...document.querySelectorAll('#rom button')][1].click()")
                    res = await ev("p => Bot.one(p)", picks)
                    if res == 'defend':
                        for _ in range(700):
                            if not await ev("Bot.hit()"): break
                            await pg.wait_for_timeout(90)
                    elif res.startswith(('FAILED', 'DEAD')) and tries < 3 and await ev("Bot.again()"): tries += 1
                    elif res in ('done', 'stuck') or res.startswith(('FAILED', 'DEAD')): break
                title = await ev("id => __ps.debug.STORY.find(d => d.id === id).t", mid); log = await ev("(() => { const l = Bot.log.slice(); Bot.log.length = 0; return l; })()")
                R.check(f'{mid} {title}', res == 'done' and await ev("__ps.G.story") > before, res + (f', {tries} second chances' if tries else '')); print('      ' + ' / '.join(x.strip() for x in log if x.startswith('   ') or 'FAIL' in x)[:900] if res == 'done' else '      ' + '\n      '.join(log[-14:]))
                left = await ev("(async () => { const C = await import('./js/city.js'), G = __ps.G; return [C.INN.z && C.INN.z.name, !!G.ctl, !!G.cam, !!G.pose, !!G.indoor, !!G.alone].map(String).join(' '); })()"); R.check('   nothing of the job is left over', left == 'null false false false false false', left)
                for _ in range(60):
                    if not await ev("__ps.G.scene"): break
                    await pg.wait_for_timeout(300)
                await ev("Bot.finish({})")
            if not only:
                for _ in range(20):
                    if await ev("__ps.G.state") == 'story': break
                    await pg.wait_for_timeout(500)
                R.check('the chapter report comes up', await ev("__ps.G.state") == 'story'); await pg.screenshot(path=os.path.join(OUT, f'story4_{road}.png')); await ev("__ps.debug.closePage()")
                s = await ev("JSON.parse(localStorage.getItem('port-solana-v2')).st"); print('      ', {k: s.get(k) for k in ('mae', 'soul', 'file', 'juan', 'allies', 'foes', 'flag', 'pick')})
                R.check('the city remembers what happened to Lio', s['flag'].get('lio') == LIO[road], str(s['flag'].get('lio')))
                R.check('sides are taken', ('Lio' in s['allies']) == (road == 'protect') and ('Lio' in s.get('foes', [])) == (road == 'hand'))
            R.check('no page errors', not errs, '; '.join(errs[:3])); await b.close()
    finally:
        srv.terminate()
    raise SystemExit(R.done())

asyncio.run(main())
