"""Checks that streets have their asphalt and kerbs everywhere on the map, not only in some places.

    python3 tests/streets.py

It jumps to forty streets spread over the whole city, lets the game build the squares around them and looks straight down:
the first thing below must be the driving surface. Takes about a minute.
"""
import asyncio, sys
from playwright.async_api import async_playwright
from common import Report, browser, free_port, serve, site_copy

LOOK = """async () => {
  const C = await import('./js/city.js'), X = await import('./js/gfx.js'), T = await import('three'), bad = [], P = C.PLAY, seen = new Set(), spots = [];
  // one street from each of up to forty squares of about 800 m
  for (const e of C.RE) { if (!e.drive || e.cls > 3 || e.len < 300) continue; const p = C.linePt(e, e.len / 2, 0, []), k = Math.floor(p[0] / 7600) + ',' + Math.floor(p[1] / 7600);
    if (seen.has(k) || p[0] < P.x0 || p[0] > P.x1 || p[1] < P.y0 || p[1] > P.y1 || !C.streetLevel(p[0], p[1])) continue; seen.add(k); spots.push([p[0], p[1], C.CD.names[e.name] || '']); }
  const ray = new T.Raycaster();
  for (const [x, y] of spots) {
    __ps.streamCity(x, y, true); X.scene.updateMatrixWorld();
    ray.set(new T.Vector3(x, 2.5, y), new T.Vector3(0, -1, 0)); const hit = ray.intersectObjects(X.scene.children.filter(o => o.isMesh && !o.isInstancedMesh && (o.material === X.M.road || o.material === X.M.ground)), false)[0];
    if (!hit || hit.object.material !== X.M.road) bad.push(Math.round(x) + ',' + Math.round(y));
  }
  return { n: spots.length, bad };
}"""


async def main():
    site = site_copy(); port = free_port(); srv = serve(site, port); R = Report()
    try:
        async with async_playwright() as pw:
            b = await browser(pw); pg = await (await b.new_context(viewport={'width': 400, 'height': 300})).new_page(); errs = []
            pg.on('pageerror', lambda e: errs.append(str(e)))
            await pg.goto(f'http://127.0.0.1:{port}/index.html'); await pg.wait_for_function('window.__ps', timeout=180000)
            r = await pg.evaluate(LOOK)
            R.check('enough streets looked at', r['n'] >= 30, str(r['n'])); R.check('asphalt on every one of them', not r['bad'], f"{len(r['bad'])} without: " + ' '.join(r['bad'][:6]) if r['bad'] else '')
            R.check('no errors on the page', not errs, ' | '.join(errs[:3])); await b.close()
    finally:
        srv.terminate()
    return R.done()

sys.exit(asyncio.run(main()))
