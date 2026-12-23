"""Checks that the white arrow on the minimap points where the player is looking.

    python3 tests/minimap_heading.py

It turns the player and the camera in the real game, reads the arrow off the minimap picture and compares its tip with
where a point straight ahead of the player lands on the map. Takes about half a minute.
"""
import asyncio, math, sys
from playwright.async_api import async_playwright
from common import Report, browser, free_port, serve, site_copy

# the arrow is drawn last, so the last path on the minimap before it is drawn holds its four corners: the first is the tip
READ = """([heading, camera]) => {
  const { player, camS } = window.__ps; player.a = heading; camS.yaw = camera;
  const c = document.querySelector('#mini').getContext('2d'), move = c.moveTo; let tip = null;
  c.moveTo = function (x, y) { const m = this.getTransform(); tip = [m.a * x + m.c * y, m.b * x + m.d * y]; return move.call(this, x, y); };
  window.__game.drawMini(); delete c.moveTo;
  return Math.atan2(tip[1], tip[0]);
}"""


async def main():
    site = site_copy(); port = free_port(); srv = serve(site, port); R = Report()
    try:
        async with async_playwright() as pw:
            b = await browser(pw); pg = await (await b.new_context(viewport={'width': 900, 'height': 600})).new_page()
            await pg.goto(f'http://127.0.0.1:{port}/index.html'); await pg.wait_for_function('window.__ps', timeout=180000)
            await pg.evaluate("window.__noPia = 1; __ps.startGame(0); import('./js/game.js').then(g => { window.__game = g; })"); await pg.wait_for_function('window.__game')
            for camera in (0, .37, -2.1):
                for heading in (0, math.pi / 2, math.pi, -math.pi / 2, 1):
                    # the map is turned so that the camera looks up (-pi/2): straight ahead of the player is this way
                    want = heading - camera - math.pi / 2; got = await pg.evaluate(READ, [heading, camera])
                    off = abs((got - want + math.pi) % (2 * math.pi) - math.pi)
                    R.check(f'player {math.degrees(heading):.0f}°, camera {math.degrees(camera):.0f}°', off < .01, f'off by {math.degrees(off):.1f}°')
            await b.close()
    finally:
        srv.terminate()
    return R.done()

sys.exit(asyncio.run(main()))
