"""Checks Port Solana as a home-screen app: the service worker keeps the game on the device, the second visit
loads from the device, it starts with no connection, the save code moves progress, and a new version shows
"New version ready" and restarts into it.

    python3 tests/app.py

Takes about three to six minutes.
"""
import asyncio, json, os, re, sys
from playwright.async_api import async_playwright
from common import Report, browser, free_port, serve, site_copy


def bump(site):
    p = os.path.join(site, 'sw.js'); s = open(p, encoding='utf-8').read()
    v = re.search(r"const VERSION = '([^']*)';", s).group(1) + 'x'
    open(p, 'w', encoding='utf-8').write(re.sub(r"const VERSION = '[^']*';", f"const VERSION = '{v}';", s)); return v


async def main():
    site = site_copy(); port = free_port(); srv = serve(site, port); R = Report(); base = f'http://127.0.0.1:{port}/'
    try:
        async with async_playwright() as pw:
            b = await browser(pw); ctx = await b.new_context(viewport={'width': 900, 'height': 600}, service_workers='allow'); pg = await ctx.new_page(); errs = []; offline = [False]
            pg.on('pageerror', lambda e: errs.append(str(e)))
            # with no connection, people nobody met yet cannot load: that is expected, not an error
            pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' and 'GL Driver' not in m.text and 'fonts.g' not in m.text and not (offline[0] and 'Failed to load resource' in m.text) else None)
            await pg.goto(base); await pg.wait_for_function('window.__ps', timeout=180000)
            await pg.wait_for_function('navigator.serviceWorker.controller !== null', timeout=240000)
            info = await pg.evaluate("async () => { const k = await caches.keys(); const c = await caches.open(k.find(x => x.startsWith('ps-core-'))); return (await c.keys()).length; }")
            sw = open(os.path.join(site, 'sw.js'), encoding='utf-8').read().split('// files:end')[0].split('const MODELS'); listed = len(re.findall(r"^  '", sw[0], re.M)) + len(re.findall(r"^  '(?!.*\.light\.)", sw[1], re.M)) + 1
            R.check('installed, every listed file kept on the device', info == listed, f'{info} of {listed}')
            await pg.wait_for_timeout(1500); R.check('version shows in the pause menu', (await pg.text_content('#pVer') or '').startswith('Version '))
            net = []
            pg.on('response', lambda r: net.append(r.url[len(base):]) if r.url.startswith(base) and not r.from_service_worker else None)
            await pg.reload(); await pg.wait_for_function('window.__ps', timeout=180000); await pg.wait_for_timeout(3000)
            core = [u for u in net if not u.startswith(('vendor/', 'assets/people/', 'sw.js'))]
            R.check('second visit comes from the device', not core, ', '.join(core[:6]))
            srv.terminate(); srv.wait(); await ctx.set_offline(True); offline[0] = True
            await pg.reload(); await pg.wait_for_function('window.__ps', timeout=180000); await pg.evaluate('__ps.startGame(0)'); await pg.wait_for_timeout(2000)
            R.check('starts with no connection', await pg.evaluate("__ps.G.state === 'play'"))
            await ctx.set_offline(False); srv = serve(site, port); await pg.wait_for_timeout(500); offline[0] = False
            await pg.evaluate("__ps.G.cash = 4321; __ps.G.story = 3; document.querySelector('#bPause').click()")
            await pg.click('#pCopy'); code = await pg.input_value('#saveTa'); R.check('save code made', code.startswith('PS1.') and len(code) > 40)
            await pg.click('#saveBack'); await pg.click('#pPaste'); await pg.fill('#saveTa', 'hello'); await pg.click('#saveGo')
            R.check('a wrong code is refused', 'does not look like' in (await pg.text_content('#saveMsg') or ''))
            await pg.evaluate('localStorage.clear()'); await pg.fill('#saveTa', code); await pg.click('#saveGo')
            R.check('asks before replacing progress', 'Tap again' in (await pg.text_content('#saveGo') or ''))
            async with pg.expect_navigation(timeout=60000): await pg.click('#saveGo')
            await pg.wait_for_function('window.__ps', timeout=180000)
            got = await pg.evaluate("JSON.parse(localStorage.getItem('port-solana-v2'))")
            R.check('progress moved over', bool(got) and got.get('cash') == 4321 and got.get('story') == 3)
            newv = bump(site)
            await pg.evaluate('navigator.serviceWorker.getRegistration().then(r => r.update())')
            await pg.wait_for_function("!document.querySelector('#upd').classList.contains('hide')", timeout=300000)
            R.check('"New version ready" shows on the title screen', True)
            await pg.wait_for_timeout(1200); await pg.click('#upd span'); await pg.wait_for_timeout(500); R.check('a touch next to the button does nothing', 'Updating' not in (await pg.text_content('#upd') or ''))
            async with pg.expect_navigation(timeout=60000): await pg.click('#upd u')
            await pg.wait_for_function('window.__ps', timeout=180000); await pg.wait_for_timeout(3000)
            R.check('restarts into the new version', newv in (await pg.text_content('#pVer') or ''), await pg.text_content('#pVer'))
            R.check('no errors on the page', not errs, ' | '.join(errs[:4]))
            await b.close()
    finally:
        srv.terminate()
    return R.done()

sys.exit(asyncio.run(main()))
