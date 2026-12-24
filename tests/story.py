"""The story: rules for the five endings, and chapter 2 played from start to finish by a test player.

    python3 tests/story.py            rules, saving, trying again, chapter 2 with the first option everywhere
    python3 tests/story.py other      chapter 2 with the other options (and spotted at the bank)

Takes several minutes: the test player really follows the car, runs the races and wins the fight.
"""
import asyncio, os, sys
from playwright.async_api import async_playwright
from common import ROOT, OUT, Report, browser, free_port, serve, site_copy

RULES = """async () => { const S = await import('./js/story.js'), out = {}; const st = (o) => Object.assign(S.freshStory(), o, { pick: o.pick || {} });
  const ends = o => S.midnight(st(o)).filter(e => e.ok).map(e => e.end);
  out.mae = ends({ pick: { d3: 0 }, allies: ['Ilka'], file: 6 }); out.maeBare = ends({ pick: { d3: 0 } });
  out.own = ends({ pick: { d3: 1 }, allies: ['Ilka'], file: 6, mae: 60 }); out.ownBare = ends({ pick: { d3: 1 }, mae: 10 });
  out.voss = ends({ pick: { d3: 2 }, file: 6 }); out.vossBare = ends({ pick: { d3: 2 }, dead: ['Voss'] });
  out.deadVoss = ends({ pick: { d3: 0 }, allies: ['Ilka'], dead: ['Voss'] }); out.start = S.openEndings(S.freshStory()).length; return out; }"""


async def main():
    other = len(sys.argv) > 1 and sys.argv[1] == 'other'
    os.makedirs(OUT, exist_ok=True); site = site_copy(); port = free_port(); srv = serve(site, port); R = Report()
    try:
        async with async_playwright() as pw:
            b = await browser(pw); pg = await (await b.new_context(viewport={'width': 900, 'height': 600})).new_page(); errs = []
            pg.on('pageerror', lambda e: errs.append(str(e)))
            pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' and 'GL Driver' not in m.text and 'GPU stall' not in m.text and 'Failed to load resource' not in m.text else None)
            await pg.goto(f'http://127.0.0.1:{port}/index.html'); await pg.wait_for_function('window.__ps', timeout=180000)
            ev = pg.evaluate
            if not other:
                r = await ev(RULES)
                R.check('road 1 (Mae) leads to Home, Headline and The Fall', r['mae'] == ['home', 'headline', 'fall'], str(r['mae']))
                R.check('road 2 (own way) leads to four endings', r['own'] == ['home', 'headline', 'train', 'fall'], str(r['own']))
                R.check('road 3 (Voss) leads to Crown, Last Train and The Fall', set(r['voss']) == {'crown', 'train', 'fall'}, str(r['voss']))
                R.check('all five endings can be reached', len(set(r['mae'] + r['own'] + r['voss'])) == 5)
                R.check('nobody gets stuck: every road has an ending without any help', all(r[k] for k in ('maeBare', 'ownBare', 'vossBare')), str([r['maeBare'], r['ownBare'], r['vossBare']]))
                R.check('a dead Voss closes Headline', 'headline' not in r['deadVoss']); R.check('all five are open at the start', r['start'] == 5)
            # an old save with chapter 1 finished goes straight into chapter 2
            await ev("localStorage.setItem('port-solana-v2', JSON.stringify({ sv: 2, cash: 9000, story: 9 }))")
            await ev("window.__noPia = 1; __ps.startGame(0); __ps.G.love.rom = 'friends'; __ps.debug.rain(0)"); await pg.add_script_tag(path=os.path.join(ROOT, 'tests', 'storybot.js')); await pg.wait_for_timeout(1500)
            R.check('an old save continues with chapter 2', await ev("__ps.debug.STORY[__ps.G.story].id") == 'c2m1')
            R.check('every story mission has its own id', await ev("new Set(__ps.debug.STORY.map(d => d.id)).size === __ps.debug.STORY.length"))
            picks = {k: 1 for k in ('ride', 'photo', 'thief', 'key', 'felix', 'hungry')} | {'juan1': 2, 'd1': 2, 'loud': 1} if other else {}
            for n in range(1, 10):
                mid = f'c2m{n}'
                for _ in range(8):
                    if await ev("__ps.G.state") != 'cut': break
                    await ev("Bot.cutLoop({})")
                await ev("__ps.debug.PIA.pend = -1; if (__ps.debug.PIA.ph !== 'story') __ps.debug.PIA.ph = 'off'"); before = await ev("__ps.G.story")
                await ev("id => Bot.start(id)", mid); await pg.wait_for_timeout(1500); ok = await ev("p => Bot.intro(p)", picks) and await ev("id => !!__ps.G.mission && __ps.G.mission.def.id === id", mid); res = 'no intro'; tries = 0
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
                title = await ev("id => __ps.debug.STORY.find(d => d.id === id).t", mid); log = await ev("(() => { const l = Bot.log.slice(-6); Bot.log.length = 0; return l; })()")
                R.check(f'{mid} {title}', res == 'done' and await ev("__ps.G.story") == before + 1, res + (f', {tries} second chances' if tries else '') if res == 'done' else res + ' ' + ' / '.join(log))


                for _ in range(60):   # the closing scene, if the job has one, comes a moment later
                    if not await ev("__ps.G.scene"): break
                    await pg.wait_for_timeout(300)
                await ev("Bot.finish({})")
            if await ev("__ps.G.state") != 'story': await pg.wait_for_timeout(2500)
            R.check('the chapter report comes up', await ev("__ps.G.state") == 'story'); await pg.screenshot(path=os.path.join(OUT, 'story_report.png')); await ev("__ps.debug.closePage()")
            s = await ev("JSON.parse(localStorage.getItem('port-solana-v2')).st")
            if other: R.check('the other choices are remembered', s['pick'].get('d1') == 2 and 'Felix' in s['foes'] and s['juan'] <= -2 and s['file'] >= 2 and s['soul'] < 0, str({k: s[k] for k in ('juan', 'file', 'soul', 'foes', 'allies')}))
            else: R.check('the choices are remembered', s['pick'].get('d1') == 0 and s['mae'] > 50 and s['juan'] == 2 and {'Juno', 'Abuelita', 'Rafi'} <= set(s['allies']), str({k: s[k] for k in ('juan', 'mae', 'soul', 'allies')}))
            # failing: the job starts again from its last stage, and a choice already made is not asked again
            await ev("Bot.start('c2m6')"); await pg.wait_for_timeout(1200); await ev("Bot.intro({})"); await ev("Bot.one({})"); await ev("__ps.sim(1)"); await ev("__ps.debug.fail('Test')"); await ev("__ps.sim(4)")
            R.check('after a failed job your partner asks', await ev("__ps.G.state") == 'dialog'); await ev("__ps.debug.again(true)"); m = await ev("__ps.G.mission && [__ps.G.mission.def.id, __ps.G.mission.si]")
            R.check('it starts again from the last stage', m == ['c2m6', 1], str(m)); await ev("__ps.debug.fail('x')"); await ev("__ps.sim(4)"); await ev("__ps.debug.again(false)")
            R.check('no page errors', not errs, '; '.join(errs[:3])); await b.close()
    finally:
        srv.terminate()
    raise SystemExit(R.done())

asyncio.run(main())
