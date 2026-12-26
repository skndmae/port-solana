"""Chapter 5 played from start to finish by a test player, once for each answer to the big decision about Lio (and once for
each side at the end).

    python3 tests/story5.py protect  Lio lies for you: the lie detector. At the end you stand with Mae
    python3 tests/story5.py hand     Lio was thrown out: no brakes. Ilka's press passes, at the end you go your own way
    python3 tests/story5.py use      Brandt does what you say: the false meeting. The black book, and the deal with Voss
"""
import asyncio, os, sys
from playwright.async_api import async_playwright
from common import ROOT, OUT, Report, browser, free_port, serve, site_copy

BASE = dict(hiding=1, voss=1)
ROADS = {
    'protect': (dict(d1=0, juan1=0, d2=1), dict(allies=['Juno', 'Abuelita', 'Rafi', 'Henk', 'Lio'], juan=3, mae=70, soul=20, file=4, flag=dict(book='mae', photo=1, lio='double', letter=1, **BASE)), dict(d3=0), 44),
    'hand': (dict(d1=1, juan1=1, d2=0), dict(allies=['Juno', 'Rafi', 'Ilka', 'Henk'], foes=['Lio'], juan=1, mae=40, file=5, flag=dict(book='ilka', burned='terrace', lio='fired', twins='video', **BASE)), dict(launch=1, mass=1, tell=1, offer=1, brakes=1, want=1, d3=1), 52),
    'use': (dict(d1=2, juan1=2, d2=2), dict(allies=['Juno', 'Henk'], juan=-2, soul=-30, mae=30, file=8, flag=dict(book='me', burned='archive', lio='used', skim=1, **BASE)), dict(launch=2, mass=2, tell=2, offer=2, sellbook=0, stake=1, want=2, d3=2), 22),
}
DEED = {'protect': 'mae', 'hand': 'you', 'use': 'voss'}


async def main():
    road = sys.argv[1] if len(sys.argv) > 1 else 'protect'; only = sys.argv[2].split(',') if len(sys.argv) > 2 else None
    pick, st, picks, bond = ROADS[road]; os.makedirs(OUT, exist_ok=True); site = site_copy(); port = free_port(); srv = serve(site, port); R = Report()
    try:
        async with async_playwright() as pw:
            b = await browser(pw); pg = await (await b.new_context(viewport={'width': 560, 'height': 360})).new_page(); errs = []
            pg.on('pageerror', lambda e: errs.append(str(e)))
            pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' and 'GL Driver' not in m.text and 'GPU stall' not in m.text and 'Failed to load resource' not in m.text else None)
            await pg.goto(f'http://127.0.0.1:{port}/index.html'); await pg.wait_for_function('window.__ps', timeout=180000); ev = pg.evaluate
            await ev("v => localStorage.setItem('port-solana-v2', JSON.stringify(v))", dict(sv=2, cash=9000, story=40, sid='c5m1', st=dict(v=1, pick=pick, **st)))
            await ev("window.__noPia = 1; __ps.startGame(0); __ps.G.love.rom = 'friends'; __ps.G.love.bond = BOND; __ps.debug.rain(0)".replace('BOND', str(bond))); await ev("async () => { const X = await import('./js/gfx.js'); X.applyQuality('low'); }"); await pg.add_script_tag(path=os.path.join(ROOT, 'tests', 'storybot.js')); await pg.wait_for_timeout(1500)
            ids = await ev("__ps.debug.STORY.filter(d => d.ch === 5 && (!d.if || d.if())).map(d => d.id)"); R.check('nine jobs in chapter 5', len(ids) == 9, ' '.join(ids))
            for mid in ids:
                if only and mid not in only: continue
                for _ in range(8):
                    if await ev("__ps.G.state") != 'cut': break
                    await ev("Bot.cutLoop({})")
                await ev("__ps.debug.PIA.pend = -1; if (__ps.debug.PIA.ph !== 'story') __ps.debug.PIA.ph = 'off'; __ps.G.cash = Math.max(__ps.G.cash, 5000)")
                await ev("id => Bot.start(id)", mid); before = await ev("__ps.debug.STORY.findIndex(d => d.id === __ps.G.mission?.def.id) + 1 || __ps.G.story"); await pg.wait_for_timeout(1500); ok = await ev("p => Bot.intro(p)", picks) and await ev("id => !!__ps.G.mission && __ps.G.mission.def.id === id", mid); res = 'no intro'; tries = 0; why = []
                for _ in range(80):
                    if not ok: break
                    if await ev("__ps.G.state") == 'love': await ev("[...document.querySelectorAll('#rom button')][1].click()")
                    res = await ev("p => Bot.one(p)", picks)
                    if res == 'defend':
                        for _ in range(700):
                            if not await ev("Bot.hit()"): break
                            await pg.wait_for_timeout(90)
                    elif res.startswith(('FAILED', 'DEAD')) and tries < 3 and await ev("Bot.again()"): tries += 1; why.append(res)
                    elif res in ('done', 'stuck') or res.startswith(('FAILED', 'DEAD')): break
                title = await ev("id => __ps.debug.STORY.find(d => d.id === id).t", mid); log = await ev("(() => { const l = Bot.log.slice(); Bot.log.length = 0; return l; })()")
                R.check(f'{mid} {title}', res == 'done' and await ev("__ps.G.story") > before, res + (f', {tries} second chances: ' + ' / '.join(why) if tries else '')); print('      ' + ' / '.join(x.strip() for x in log if x.startswith('   ') or 'FAIL' in x)[:1800] if res == 'done' else '      ' + '\n      '.join(log[-14:]))
                left = await ev("(async () => { const C = await import('./js/city.js'), G = __ps.G; return [C.INN.z && C.INN.z.name, !!G.ctl, !!G.cam, !!G.pose, !!G.indoor, !!G.alone].map(String).join(' '); })()"); R.check('   nothing of the job is left over', left == 'null false false false false false', left)
                for _ in range(60):
                    if not await ev("__ps.G.scene"): break
                    await pg.wait_for_timeout(300)
                await ev("Bot.finish({})")
            if not only:
                for _ in range(20):
                    if await ev("__ps.G.state") == 'story': break
                    await pg.wait_for_timeout(500)
                R.check('the chapter report comes up', await ev("__ps.G.state") == 'story'); await pg.screenshot(path=os.path.join(OUT, f'story5_{road}.png')); await ev("__ps.debug.closePage()")
                s = await ev("JSON.parse(localStorage.getItem('port-solana-v2')).st"); print('      ', {k: s.get(k) for k in ('mae', 'soul', 'file', 'juan', 'allies', 'foes', 'flag', 'pick')})
                R.check('the city remembers who has the deed', s['flag'].get('deed') == DEED[road], str(s['flag'].get('deed')))
                R.check('the third big decision is saved', s['pick'].get('d3') == picks['d3'])
                if road == 'use': R.check('Mae has counted the missing money', s['flag'].get('counted') == 1 and s['flag'].get('soldbook') == 1)
            R.check('no page errors', not errs, '; '.join(errs[:3])); await b.close()
    finally:
        srv.terminate()
    raise SystemExit(R.done())

asyncio.run(main())
