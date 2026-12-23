"""Checks fast travel: every station can be reached and left again, and the action button does the right thing next to one.

    python3 tests/stations.py           desktop size
    python3 tests/stations.py phone     iPhone held sideways, with touch

Screenshots go to tests/out/. Takes about two minutes.
"""
import asyncio, os, sys
from playwright.async_api import async_playwright
from common import OUT, Report, browser, free_port, serve, site_copy

PHONE = len(sys.argv) > 1 and sys.argv[1] == 'phone'

HELP = """(async () => {
  const C = await import('./js/city.js'), K = await import('./js/core.js'), P = __ps.player, G = __ps.G, $ = q => document.querySelector(q);
  window.T = {
    all: () => C.STATIONS.map(s => s.id),
    // stand next to a station's entrance, with the street around it loaded and no cars or people in the way
    stand(id) {
      G.wanted = 0;   // some entrances are lifts inside a building or lie past the edge of the map: take the first one you can walk up to
      for (const e of C.stationEntrancesFor(id)) {
        __ps.streamCity(e.x, e.y, true); __ps.debug.tp(e.x + 20, e.y);
        for (let i = 0; i < 4; i++) { const r = K.pushOut(P.x, P.y, 7); if (r) { P.x += r[0]; P.y += r[1]; } }
        if (Math.hypot(e.x - P.x, e.y - P.y) < 36) break;
      }
      for (const c of G.cars) if (Math.hypot(c.x - P.x, c.y - P.y) < 90) { c.x += 4000; c.vx = c.vy = 0; }
      for (const p of G.peds) if (Math.hypot(p.x - P.x, p.y - P.y) < 60) p.x += 4000;
    },
    act: () => $('#bEnter').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true })),
    label: () => $('#bEnter').textContent, state: () => G.state,
    list: () => [...document.querySelectorAll('#stationDestinations button')].map(b => b.querySelector('b').textContent + '|' + b.querySelector('i').textContent),
    // from the open menu to a station: null when all is well, or what went wrong
    go(id) {
      const s = C.findStation(id), key = s.name + '|' + s.type.toUpperCase(), b = [...document.querySelectorAll('#stationDestinations button')].find(b => b.querySelector('b').textContent + '|' + b.querySelector('i').textContent === key);
      if (!b) return 'not offered'; b.click(); if (G.state !== 'play') return 'still in ' + G.state + ': ' + $('#stationStatus').textContent;
      const d = Math.min(...C.stationEntrancesFor(id).map(e => Math.hypot(e.x - P.x, e.y - P.y)));
      if (d > 200) return 'arrived ' + Math.round(d) + ' away'; if (C.buildingAt(P.x, P.y)) return 'inside a building'; if (C.streetLevel(P.x, P.y)) return 'on the road';
      return null;
    }
  };
})()"""


async def main():
    os.makedirs(OUT, exist_ok=True); site = site_copy(); port = free_port(); srv = serve(site, port); R = Report()
    try:
        async with async_playwright() as pw:
            b = await browser(pw)
            ctx = await b.new_context(viewport={'width': 844, 'height': 390} if PHONE else {'width': 1100, 'height': 700}, is_mobile=PHONE, has_touch=PHONE)
            pg = await ctx.new_page(); errs = []; E = pg.evaluate
            pg.on('pageerror', lambda e: errs.append(str(e)))
            shot = lambda n: pg.screenshot(path=os.path.join(OUT, ('phone_' if PHONE else '') + n + '.png'))
            await pg.goto(f'http://127.0.0.1:{port}/index.html'); await pg.wait_for_function('window.__ps', timeout=180000)
            await E('window.__noPia = 1; __ps.startGame(0)'); await pg.wait_for_timeout(1200); await E(HELP)
            ids = await E('T.all()'); home = next(i for i in ids if i.startswith('relation/5633229'))   # Hauptbahnhof

            await E('T.stand(arguments[0])'.replace('arguments[0]', repr(home))); await E('__ps.sim(.05)'); await pg.wait_for_timeout(400)
            R.check('the button names the station type', await E('T.label()') == 'U-BAHN', await E('T.label()')); await E('T.act()')
            R.check('the menu opens', await E('T.state()') == 'transit'); n = len(await E('T.list()'))
            R.check('every other station is offered', n == len(ids) - 1, f'{n} of {len(ids) - 1}'); await pg.wait_for_timeout(300); await shot('8_stations')
            box = await E("(() => { const c = document.querySelector('#stationCancel').getBoundingClientRect(), d = document.querySelector('#stationDestinations'); d.scrollTop = 1e5; const l = d.lastElementChild.getBoundingClientRect(); return [c.bottom <= innerHeight && c.top >= l.bottom - 8, d.scrollTop > 0]; })()")
            R.check('Cancel is in view and the list scrolls', box[0] and (box[1] or not PHONE), str(box))
            await E("document.querySelector('#stationCancel').click()"); R.check('Cancel goes back to the game', await E('T.state()') == 'play')

            bad = []
            for i in ids:
                why = await E(f'(() => {{ T.stand({home!r}); T.act(); return T.go({i!r}); }})()') if i != home else None
                back = None
                if not why and i != home:   # and leave from there again
                    back = await E(f"(() => {{ T.stand({i!r}); T.act(); return T.state() === 'transit' ? T.go({home!r}) : 'no menu, state ' + T.state(); }})()")
                if why or back: bad.append(f'{i}: {why or "back: " + back}')
            R.check(f'trips to all {len(ids) - 1} stations and back', not bad, ' | '.join(bad[:6]))

            await E(f'T.stand({home!r}); __ps.G.wanted = 3; T.act()'); R.check('no trains while the police are after you', await E('T.state()') == 'play' and await E('__ps.G.wanted') == 3); await E('__ps.G.wanted = 0')
            near = "(() => {{ T.stand({h!r}); const P = __ps.player, c = __ps.debug.spawn('sedan', P.x + {d}, P.y, 0); c.driver = null; c.vx = c.vy = 0; T.act(); return [P.mode, T.state()]; }})()"
            got = await E(near.format(h=home, d=44)); R.check('a car further away than the entrance: the train', got[1] == 'transit', str(got)); await E("document.querySelector('#stationCancel').click()")
            got = await E(near.format(h=home, d=10)); R.check('a car right next to you: get in', got[0] == 'car', str(got))
            R.check('no errors on the page', not errs, ' | '.join(errs[:4])); await b.close()
    finally:
        srv.terminate()
    return R.done()

sys.exit(asyncio.run(main()))
