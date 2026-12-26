"""Things that went wrong once, so they never go wrong again: starting over, switching heroes in a car, trams, photos,
story people and cars, texts during scenes, landmarks on the GPS, parked patrol cars, dying on a job together...

    python3 tests/fixes.py
"""
import asyncio, os
from playwright.async_api import async_playwright
from common import OUT, Report, browser, free_port, serve, site_copy

SETUP = """async () => {
  const m = {}; for (const f of ['core', 'game', 'love', 'people', 'vehicles', 'city', 'transit', 'gps', 'blocks', 'gfx', 'crime']) m[f] = await import('./js/' + f + '.js');
  window.X = m; __ps.G.weatherT = 1e9; __ps.debug.rain(0); __ps.debug.hour(13);
  window.near = (t, x, y, r) => m.core.G.cars.find(c => !c.gone && (!t || c.type === t) && Math.hypot(c.x - x, c.y - y) < r);
  window.road = () => { for (let k = 0; k < 900; k++) { const x = m.core.HBF.x + (Math.random() - .5) * 9000, y = m.core.HBF.y + Math.random() * 7000, q = m.city.nearestRoad(x, y, 600, e => e.drive && e.cls < 6 && e.len > 500); if (!q) continue; const p = m.city.linePt(q.e, q.e.len / 2, 0); if (m.city.onEmbankment(p[0], p[1]) || m.city.streetLevel(p[0], p[1]) === false) continue; return { x: p[0], y: p[1], a: p[2] }; } };
}"""


async def main():
    os.makedirs(OUT, exist_ok=True); site = site_copy(); port = free_port(); srv = serve(site, port); R = Report()
    try:
        async with async_playwright() as pw:
            b = await browser(pw); ctx = await b.new_context(viewport={'width': 1000, 'height': 700}); pg = await ctx.new_page(); errs = []
            pg.on('pageerror', lambda e: errs.append(str(e)))
            pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' and 'GL Driver' not in m.text and 'GPU stall' not in m.text and 'Failed to load resource' not in m.text else None)
            await pg.goto(f'http://127.0.0.1:{port}/index.html'); await pg.wait_for_function('window.__ps', timeout=180000)
            await pg.evaluate('window.__noPia = 1; __ps.startGame(0)'); await pg.wait_for_timeout(1200); await pg.evaluate(SETUP)

            async def ev(js):
                try: return await pg.evaluate(js)
                except Exception as e: return 'ERROR ' + str(e).split('\n')[0][:200]

            # texts wait until a scene is over
            r = await ev("""() => { const t = document.querySelector('#txt'), h = document.querySelector('#hud'); t.classList.remove('hide'); const a = getComputedStyle(t).display; h.classList.add('cutting'); const b = getComputedStyle(t).display; h.classList.remove('cutting'); t.classList.add('hide'); return [a, b]; }""")
            R.check('a text message hides while a scene plays', not isinstance(r, str) and (r[0] != 'none' and r[1] == 'none'), str(r)[:400])

            # landmarks: the GPS takes you to the building, not to a pond somewhere
            r = await ev("""() => ['Florianturm', 'Solana Arena', 'Dortmunder U'].map(n => { const s = X.gps.gpsSearch(n)[0]; if (!s) return [n, 'not found']; let d = 1e9; for (const b of X.city.BLD) if (b.top > 30 * X.city.HK && s.x > b.x0 - 900 && s.x < b.x1 + 900 && s.y > b.y0 - 900 && s.y < b.y1 + 900) { const dx = Math.max(b.x0 - s.x, 0, s.x - b.x1), dy = Math.max(b.y0 - s.y, 0, s.y - b.y1); d = Math.min(d, Math.hypot(dx, dy)); } return [s.name, Math.round(d / X.city.K), X.city.inWater(s.x, s.y)]; })""")
            R.check('landmarks on the GPS are where the buildings are', not isinstance(r, str) and (all(isinstance(q[1], int) and q[1] < 60 and not q[2] for q in r)), str(r)[:400])

            # patrol cars at the station stand clear of each other
            r = await ev("""() => { const s = X.core.spots.filter(s => s.type === 'police'); let m = 1e9; for (let i = 0; i < s.length; i++) for (let j = i + 1; j < s.length; j++) m = Math.min(m, Math.hypot(s[i].x - s[j].x, s[i].y - s[j].y)); return [s.length, Math.round(m)]; }""")
            R.check('patrol cars do not stand in each other', not isinstance(r, str) and (r[0] >= 2 and r[1] > 40), str(r)[:400])

            # together in the car: switching heroes keeps both in it
            r = await ev("""() => { const P = __ps, G = P.G, p = road(), c = P.debug.spawn('compact', p.x, p.y, p.a); P.tp(p.x + 20, p.y + 20); P.debug.enter(c); X.love.join(); P.sim(.1); X.love.C.x = c.x + 90; X.love.C.y = c.y; X.love.C.inCar = false; const ci = G.ci, ok = X.love.swapHeroes(); P.sim(.5); return { ok, ci: [ci, G.ci], car: P.player.car === c, mode: P.player.mode, pal: X.love.C.inCar, on: X.love.C.on, driver: c.driver }; }""")
            R.check('switching heroes in a car leaves nobody behind', not isinstance(r, str) and (r['ok'] and r['ci'][0] != r['ci'][1] and r['car'] and r['mode'] == 'car' and r['pal'] and r['on']), str(r)[:400])
            await ev("() => { __ps.debug.exit(); X.love.leave(); __ps.sim(.2); }")

            # a checkpoint's police car is yours to take: no stars for it
            r = await ev("""() => { const P = __ps, G = P.G, p = road(); G.wanted = 0; const c = P.debug.spawn('police', p.x, p.y, p.a); P.tp(p.x + 20, p.y + 20); P.debug.enter(c, true); const w1 = G.wanted; P.debug.exit(); P.sim(.2); G.wanted = 0; return [w1]; }""")
            R.check('a police car the job hands you brings no stars', not isinstance(r, str) and (r[0] == 0), str(r)[:400])

            # a story person who gets hit by a car is pushed aside, never knocked out
            r = await ev("""() => { const P = __ps, G = P.G, p = road(), c = P.debug.spawn('compact', p.x, p.y, p.a), fx = Math.cos(p.a), fy = Math.sin(p.a); P.tp(p.x - 200 * fy, p.y + 200 * fx); const q = X.people.makePed(p.x + fx * 60, p.y + fy * 60, { role: "Test" }); G.peds.push(q); q.mode = 'story'; q.hp = 60; c.driver = null; let worst = q.mode; for (let i = 0; i < 40; i++) { c.vx = fx * 420; c.vy = fy * 420; P.sim(.033); if (q.mode === 'ko' || q.hp < 60) worst = q.mode + ' ' + q.hp; } return { worst, mode: q.mode, hp: q.hp, moved: Math.round(Math.hypot(q.x - p.x - fx * 60, q.y - p.y - fy * 60)) }; }""")
            R.check('a story person survives a car', not isinstance(r, str) and (isinstance(r, dict) and r['hp'] == 60 and r['mode'] != 'ko'), str(r)[:400])

            # your partner is not a ghost: a car pushes them aside, and traffic brakes for them
            r = await ev("""() => { const P = __ps, G = P.G, C = X.love.C, p = road(), c = P.debug.spawn('compact', p.x, p.y, p.a), fx = Math.cos(p.a), fy = Math.sin(p.a); P.tp(p.x - 200 * fy, p.y + 200 * fx); X.love.join(p.x + fx * 50, p.y + fy * 50); G.folk = [C]; C.x = p.x + fx * 50; C.y = p.y + fy * 50; let min = 1e9; for (let i = 0; i < 14; i++) { c.x += fx * 8; c.y += fy * 8; c.vx = fx * 240; c.vy = fy * 240; X.people.carPed(); const dx = C.x - c.x, dy = C.y - c.y, al = dx * fx + dy * fy, la = -dx * fy + dy * fx; if (Math.abs(al) < c.l / 2) min = Math.min(min, Math.abs(la)); } c.gone = true; X.love.leave(); return [Math.round(min), Math.round(c.w / 2)]; }""")
            R.check('a car does not drive through your partner', not isinstance(r, str) and r[0] >= r[1], str(r)[:400])

            # trams stop for you
            r = await ev("""() => { const P = __ps, T = X.transit.transitDebug(); if (!T.length) return 'no trams'; const k = 0, a = X.transit.transitDebug()[k], v = a.pos; P.tp(v.x ?? v[0], v.y ?? v[1]); return { a, keys: Object.keys(v) }; }""")
            R.check('trams run', not isinstance(r, str) and (isinstance(r, dict)), str(r)[:400])
            r = await ev("""() => { const P = __ps, T = X.transit, cam = X.gfx.camera, out = []; for (let k = 0; k < T.transitDebug().length; k++) {
                const pos = () => T.transitDebug()[k].pos, tick = n => { for (let i = 0; i < n; i++) { const p = pos(); cam.position.set(p[0] + 60, 90, p[1] + 60); T.tickTransit(1 / 30); } };
                P.tp(100, 100); for (let i = 0; i < 90 && T.transitDebug()[k].v < 110; i++) tick(10); const a = pos(); tick(10); const c = pos(), l = Math.hypot(c[0] - a[0], c[1] - a[1]) || 1, at = [c[0] + (c[0] - a[0]) / l * 330, c[1] + (c[1] - a[1]) / l * 330];
                P.tp(at[0], at[1]); let v = 999, near = 1e9; for (let i = 0; i < 40; i++) { tick(5); v = Math.min(v, T.transitDebug()[k].v); near = Math.min(near, Math.hypot(pos()[0] - at[0], pos()[1] - at[1])); } out.push({ l: Math.round(l), v, near: Math.round(near), down: P.player.downT || 0, away: Math.round(Math.hypot(P.player.x - at[0], P.player.y - at[1])) }); } return out; }""")
            R.check('a tram brakes for somebody on the rails', not isinstance(r, str) and len(r) and all((q['v'] < 25 and q['away'] < 60) or (q['near'] > 24 and q['away'] < 2 and not q['down']) for q in r), str(r)[:400])   # (where the track bends away, the tram passes beside you without touching you)

            # dying on a job you do together: your partner is not hurt and does not leave
            r = await ev("""() => { const P = __ps, G = P.G; X.love.join(); G.love.bond = 50; const i = P.debug.STORY.findIndex(d => d.along); P.debug.story(i); P.sim(.5); while (G.state === 'cut') { P.debug.skip(); P.sim(.2); } G.hp = 0; X.game.wasted(); P.sim(6); return { state: G.state, on: X.love.C.on, bond: G.love.bond, mission: !!G.mission }; }""")
            R.check('dying on a job together costs no love', not isinstance(r, str) and (r['state'] in ('play', 'dialog') and r['on'] and r['bond'] >= 50), str(r)[:400])
            await ev("() => { const P = __ps; for (let i = 0; i < 12 && P.G.state !== 'play'; i++) { const b = document.querySelector('#dlgNo'); if (P.G.state === 'dialog' && b) b.click(); P.sim(.3); } }")

            # the love calendar keeps counting days across midnight, and is part of the save
            r = await ev("""() => { const P = __ps, G = P.G, d = G.love.day || 0; P.debug.hour(23.95); P.sim(.5); P.debug.hour(.05); P.sim(.5); X.core.save(); const s = JSON.parse(localStorage.getItem('port-solana-v2')); P.debug.hour(13); return [d, G.love.day, s.love && s.love.day]; }""")
            R.check('a new day counts, also in the save', not isinstance(r, str) and (r[1] == r[0] + 1 and r[2] == r[1]), str(r)[:400])

            # taking a photo leaves everything as it was
            r = await ev("""() => { const P = __ps, G = P.G, p = P.player; const n = G.cars.filter(c => c.cutHid).length; const u = X.blocks.takePhoto({ x: p.x + 40, y: p.y }, null, 'test'); const m = G.cars.filter(c => c.cutHid).length; return [!!u && u.length > 4000, n, m]; }""")
            R.check('a photo is taken and nothing stays hidden', not isinstance(r, str) and (r[0] and r[1] == r[2]), str(r)[:400])

            # long sentences in speech bubbles are shown whole
            r = await ev("""() => { const P = __ps, q = P.G.peds.find(q => !q.gone) || { x: P.player.x + 30, y: P.player.y }; const t = 'This is a rather long sentence that somebody says to you'; q.say = t; q.sayT = 5; X.gfx.bubbles([q]); let ok = null; X.gfx.scene.traverse(o => { if (o.isSprite && o.visible && o.material.map && o.material.map.image && o.material.map.image.height > 70) ok = [o.material.map.image.width, o.material.map.image.height]; }); return ok; }""")
            R.check('long bubbles wrap onto more lines', not isinstance(r, str) and (bool(r)), str(r)[:400])

            # start over: everything back to the first day
            r = await ev("""() => { const P = __ps, G = P.G; G.cash = 99999; G.story = 7; G.love.bond = 90; G.love.rom = 'yes'; P.debug.wanted(3); G.items = Object.assign({}, G.items, { snack: 5 }); G.st.flag.x_test = 1; const b = document.querySelector('#pReset'); b.click(); b.click(); P.sim(.5); X.core.save(); const s = JSON.parse(localStorage.getItem('port-solana-v2')), k = X.core.freshKit(); return { cash: [G.cash, k.cash], story: G.story, bond: G.love.bond, rom: G.love.rom, wanted: G.wanted, flag: G.st.flag.x_test, state: G.state, saved: [s.cash, s.story], near: Math.round(Math.hypot(P.player.x - X.core.SPAWN.x, P.player.y - X.core.SPAWN.y)), pal: X.love.C.on, mission: !!G.mission }; }""")
            R.check('start over gives a fresh game', not isinstance(r, str) and (r['cash'][0] == r['cash'][1] and r['story'] == 0 and r['bond'] == 25 and r['rom'] is None and r['wanted'] == 0 and r['flag'] is None and r['saved'][1] == 0 and r['near'] < 40 and not r['pal'] and not r['mission']), str(r)[:400])

            r = await ev("""async () => { const H = await import('./js/hands.js'); return [typeof H.gestureFor({ id: 'toast', q: 'x', o: [] }), typeof H.gestureFor(undefined), typeof H.gestureFor('Why?')]; }""")
            R.check('somebody talking beside a question on screen breaks nothing', r == ['string'] * 3, str(r)[:300])

            r = await ev("""async () => { const { core, city, people } = X, G = core.G, D = __ps.debug, F = n => new Promise(r => { let i = 0; const t = () => ++i >= n ? r() : requestAnimationFrame(t); requestAnimationFrame(t); });
              if (__ps.player.mode === 'car') D.exit(); D.id('c2m2'); const s = D.STORY[G.story].s; X.gfx.streamCity(s.x, s.y, true); __ps.tp(s.x + 18, s.y + 10, 0); __ps.sim(1.5); await F(6); D.talk(); await F(14); if (G.state !== 'cut') return 'no scene: ' + G.state;
              const c = __ps.camS, p = __ps.player, q = people.makePed((c.x + p.x) / 2, (c.z + p.y) / 2, { mode: 'wait' }); if (!G.peds.includes(q)) G.peds.push(q); q.x = (c.x + p.x) / 2; q.y = (c.z + p.y) / 2; await F(3); const hid = q.cutHid; q.x = p.x + 400; await F(3); return [hid, q.cutHid]; }""")
            R.check('nobody stands between you and whoever talks in a scene', r == [True, False], str(r)[:300])

            r = await ev("""() => { const { core, city } = X, L = core.LOOKOUT; let room = 1; for (let a = 0; a < 16; a++) for (let d = 1; d < 7; d++) if (city.buildingAt(L.x + Math.cos(a * Math.PI / 8) * d * city.K, L.y + Math.sin(a * Math.PI / 8) * d * city.K)) room = 0;
              return { room, laden: core.awnings.filter(a => /LADEN$/.test(a.name) && a.name === 'LADEN').length, club: core.awnings.filter(a => Math.hypot(a.x - core.CLUBF.x, a.y - core.CLUBF.y) < 8 * city.K).length }; }""")
            R.check('free view at the U Tower, proper shop signs, none on the club', r == {'room': 1, 'laden': 0, 'club': 0}, str(r)[:300])

            # a job ended from the pause menu: everything as it was before, and it can be started again
            r = await ev("""async () => { const S = await import('./js/story.js'), { core, city } = X, G = core.G, D = __ps.debug, P = __ps.player, $ = q => document.querySelector(q), F = n => new Promise(r => { let i = 0; const t = () => ++i >= n ? r() : requestAnimationFrame(t); requestAnimationFrame(t); });
              if (P.mode === 'car') D.exit(); G.cash = 9000; G.love.bond = 50; G.st.flag = { book: 'mae', hiding: 1, voss: 1, photo: 1 }; const s = D.STORY.find(d => d.id === 'c4m2'); __ps.tp(s.s.x + 20, s.s.y + 10); X.gfx.streamCity(s.s.x, s.s.y, true); const out = async () => { for (let i = 0; i < 20 && G.state === 'cut'; i++) { D.skip(); if (G.cut && G.cut.choice) D.pick(0); __ps.sim(.2); await F(2); } }; await out(); if (G.mission) D.quit(); D.at('c4m2', 0); __ps.sim(.5); await F(4); await out();
              const mae = G.st.mae, before = [G.story, G.sid]; S.applyFx({ mae: 9, bond: 6, cash: -400, soul: 5, ally: 'Test', flag: { x_end: 1 } }); core.save(); const mid = [G.cash, G.st.mae, JSON.parse(localStorage.getItem('port-solana-v2')).mem.id];
              const st = G.state; $('#bPause').click(); const shown = !$('#pEnd').classList.contains('hide'), txt = $('#pEnd').textContent; $('#pEnd').click(); const armed = !!G.mission; $('#pEnd').click(); __ps.sim(1.5); await F(4);
              const end = { m: G.mission, retry: D.retry, state: G.state, cash: G.cash, mae: G.st.mae === mae, bond: G.love.bond, flag: G.st.flag.x_end ?? null, ally: G.st.allies.includes('Test'), same: G.story === before[0] && G.sid === before[1], room: city.INN.z, wanted: G.wanted, mem: G.mem };
              $('#bPause').click(); const gone = $('#pEnd').classList.contains('hide'); $('#pResume').click(); D.at('c4m2', 0); __ps.sim(.5); const again = G.mission && G.mission.def.id; D.quit(); G.mem = null; return { shown, txt, armed, mid, end, gone, again, st }; }""")
            R.check('ending a job puts everything back, and it can start again', not isinstance(r, str) and r['shown'] and r['armed'] and r['mid'][0] == 8600 and r['mid'][2] == 'c4m2' and r['end'] == {'m': None, 'retry': None, 'state': 'play', 'cash': 9000, 'mae': True, 'bond': 50, 'flag': None, 'ally': False, 'same': True, 'room': None, 'wanted': 0, 'mem': None} and r['gone'] and r['again'] == 'c4m2', str(r)[:700])

            await pg.screenshot(path=os.path.join(OUT, 'fixes.png'))
            # a step that went wrong gets a bit easier with every new try, three times at most, and only that step
            r = await ev("""async () => { const D = __ps.debug, G = __ps.G, C = await import('./js/core.js'); let d, si; for (const q of D.STORY) { si = q.st.findIndex(s => s.k === 'sneak' && !s.zone && !s.if && s.ck); if (si >= 0) { d = q; break; } } const wait = () => new Promise(r => setTimeout(r, 120));
              if (G.mission) D.quit(); for (let i = 0; i < 20 && G.state === 'cut'; i++) { D.skip(); if (G.cut && G.cut.choice) D.pick(0); __ps.sim(.2); await wait(); } D.at(d.id, si); const L = [+C.ez(.1).toFixed(2)]; for (let i = 0; i < 4; i++) { D.fail('Test'); G.wanted = 0; __ps.sim(4); await wait(); D.again(true); await wait(); L.push(G.mission && G.mission.si === si ? +C.ez(.1).toFixed(2) : null); } D.quit(); D.at(d.id, 0); const other = C.ez(.1); D.quit(); return { L, other, id: d.id + ' ' + si, st: G.state }; }""")
            R.check('a step gets easier when it goes wrong', r['L'] == [1, .9, .8, .7, .7] and r['other'] == 1, str(r))
            # a shadow that is a few pictures old hangs behind the car you drive and flickers on it
            r = await ev("""async () => { const X = await import('./js/gfx.js'), G = __ps.G, P = __ps.player, F = n => new Promise(r => { let i = 0; const t = () => ++i >= n ? r() : requestAnimationFrame(t); requestAnimationFrame(t); });
              if (P.mode !== 'car') __ps.debug.enter(__ps.debug.spawn('sedan', P.x + 24, P.y, 0, '#c9ccd0'), true); await F(4); const S = X.renderer.shadowMap, o = S.render; let n = 0, k = 0; S.render = function (l, sc, c) { if (c === X.camera) { k++; if (S.needsUpdate) n++; } return o.call(S, l, sc, c); }; await F(10); S.render = o;
              const L = []; X.scene.traverse(q => { if (q.isInstancedMesh && q.near !== undefined && q.visible && q.count) L.push([q.near, q.count]); }); return { n, k, few: L.reduce((a, q) => a + q[0], 0), all: L.reduce((a, q) => a + q[1], 0), ok: L.every(q => q[0] <= q[1]) }; }""")
            R.check('every picture has its own shadows, and only of what is close by', r['n'] >= 9 and r['ok'] and r['few'] < r['all'], str(r))
            # on a slow line a scene stays dark until whoever talks in it has a real body, six seconds at most; a tap opens it at once
            async def slow(route): await asyncio.sleep(3); await route.continue_()
            await ctx.route('**/assets/people/Fire_*.gltf.json', slow)
            r = await ev("""async () => { const G = __ps.G, P = __ps.player, B = X.blocks, C = await import('./js/crowd.js'), bl = document.querySelector('#black'), su = document.querySelector('#subs'), W = ms => new Promise(r => setTimeout(r, ms)), on = () => bl.classList.contains('on'), sub = () => su.classList.contains('show') && su.textContent;
              if (G.mission) __ps.debug.quit(); if (P.mode === 'car') __ps.debug.exit(); const ix = await (await fetch('assets/people/index.json')).json(), free = ix.map(m => m.n).filter(n => /^Fire_/.test(n)); const p = B.put('zz', P.x + 20, P.y, 0, 'idle', { n: 'Cook', m: free[0] });
              const coming = C.bodyComing(p); X.game.startScene([['zz', 'Soup or salad? It is a simple question.'], ['zz', 'Soup, then.']], 'zz', () => { }, { nopal: true }); const a = [on(), !!sub(), G.cut.i], t0 = performance.now(); let t = 0; while (on() && t < 40000) { await W(60); t = performance.now() - t0; } const b = [Math.round(t), !!p.actor, sub(), G.cut && G.cut.i];
              __ps.debug.skip(); const q = B.put('zy', P.x + 20, P.y, 0, 'idle', { n: 'Cook', m: free[1] || free[0] }), c2 = C.bodyComing(q); X.game.startScene([['zy', 'And again.'], ['zy', 'Bye.']], 'zy', () => { }, { nopal: true }); const c = [on(), c2]; document.querySelector('#cuttap').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true })); c.push(on(), sub(), G.cut && G.cut.i); __ps.debug.skip(); await W(50); c.push(on(), G.state); B.away('zz'); B.away('zy'); return { n: free.length, coming, a, b, c }; }""")
            R.check('a scene waits for the people in it, and a tap opens it', not isinstance(r, str) and r['coming'] and r['a'] == [True, False, 0] and r['b'][0] < 40000 and r['b'][1] and 'Soup or salad' in (r['b'][2] or '') and r['b'][3] == 0 and (not r['c'][1] or r['c'][0]) and r['c'][2] is False and 'And again' in (r['c'][3] or '') and r['c'][5:] == [False, 'play'], str(r)[:400])
            R.check('no page errors', not errs, '; '.join(errs[:3])); await b.close()
    finally:
        srv.terminate()
    raise SystemExit(R.done())

if __name__ == '__main__': asyncio.run(main())
