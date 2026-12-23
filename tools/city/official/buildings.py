# Port Solana: replaces the buildings with the official ones.
# Source: 3D-Gebäudemodell LoD2, Geobasis NRW (www.opengeodata.nrw.de), Datenlizenz Deutschland - Zero - Version 2.0: the land
# registry outline of every building with its measured height and true roof surfaces, and what the building is used for.
#   python3 tools/city/official/buildings.py lod2.jsonl.gz [aerial photos folder] assets/city.json
# fetch.sh and extract.py make lod2.jsonl.gz (see tools/city/README.md). Names, and colours someone entered in OpenStreetMap,
# are carried over from the old buildings; roof colours are read from the official aerial photos and wall colours from the official 3D
# photo model (data/wall_colours.json.gz, made by walls.py).
#
# A building in city.json (all numbers are whole tenths of a game unit, points relative to the first corner x0, y0):
#   [style, wall, roof, name, kind, x0, y0, ring[dx, dy, ...], height, tops, edges, holes, rv, rt, steps]
#   tops: 0 (all walls as high as `height`), or two per wall: the top at its start and end
#   edges: 0, or one digit per wall: 1 hidden (against a neighbour at least as high), 2 no windows (against a lower neighbour)
#   rv, rt: roof corners [dx, dy, h, ...] and triangles [i, j, k, ...], 0 for a plain flat roof
#   steps: walls that stand on a lower roof of the same building: [dx, dy, dx, dy, bottom, top, bottom, top, ...]
import collections, gzip, hashlib, json, math, os, sys
import numpy as np
import mapbox_earcut as earcut
from pyproj import Transformer
from shapely import STRtree, points as shp_points
from shapely.geometry import Polygon, box
from shapely.geometry.polygon import orient

HK = 0.82 * 13.6                                  # game units per metre of height (as in build_city.py)
E0, N0 = 389000, 5704000                          # origin of the extract, UTM zone 32
HOME, GARAGE, ROOF, HALL, OFFICE, PUBLIC, CHURCH, SHED, TANK = 1, 2, 3, 4, 5, 6, 7, 8, 9
KEEP = ['Dortmunder U']                           # landmarks the game builds itself on top of the old outline


def kind_of(f, area, h):
    """What a building is, from the land registry's use code."""
    cat, _, code = f.partition('_')
    if cat == '53001' or code in ('1700',): return None             # bridges, masts: the game has its own
    if cat == '51009' and code in ('1610', '1611'): return ROOF
    if cat != '31001': return TANK
    n = int(code) if code.isdigit() else 9999
    if n in (2460, 2461, 2462, 2463, 2465): return GARAGE if h < 5 else HALL
    if n in (3041, 3042, 3043, 3040): return CHURCH
    if 1000 <= n < 1300: return HOME if area > 22 else SHED
    if 1300 <= n < 2000: return SHED if area < 60 else HOME
    if n == 2020 or 3010 <= n < 3020: return OFFICE
    if 3020 <= n < 3090: return PUBLIC
    if area < 45 and h < 5: return SHED
    if n in (2000, 2010, 2030, 2040, 2050, 2070, 2080, 2055, 2056, 2060, 2071, 2072, 2074): return HALL if area > 500 and h < 13 else OFFICE if h > 13 else HALL if area > 220 and h < 7 else HOME if h > 7.5 else SHED
    if 2000 <= n < 3000: return HALL if area > 60 else SHED
    return PUBLIC if area > 80 else SHED


def tri_area2(a, b, c): return abs((b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]))


def plane_at(poly, x, y):
    """Height of a roof surface (list of x, y, z) at a point: Newell's normal, robust for long thin surfaces."""
    p = np.asarray(poly, float); q = np.roll(p, -1, 0); c = p.mean(0)
    n = np.array([((p[:, 1] - q[:, 1]) * (p[:, 2] + q[:, 2])).sum(), ((p[:, 2] - q[:, 2]) * (p[:, 0] + q[:, 0])).sum(), ((p[:, 0] - q[:, 0]) * (p[:, 1] + q[:, 1])).sum()])
    return c[2] if abs(n[2]) < 1e-6 else c[2] - (n[0] * (x - c[0]) + n[1] * (y - c[1])) / n[2]


def clean(r, tol=.03):
    """Drops doubled corners and corners in the middle of a straight wall."""
    r = [p for i, p in enumerate(r) if math.dist(p[:2], r[i - 1][:2]) > .02]
    ch = True
    while ch and len(r) > 3:
        ch = False
        for i in range(len(r)):
            a, b, c = r[i - 1], r[i], r[(i + 1) % len(r)]; l = math.dist(a[:2], c[:2])
            if l > 0 and tri_area2(a, b, c) / l < tol and (b[0] - a[0]) * (c[0] - b[0]) + (b[1] - a[1]) * (c[1] - b[1]) > 0: del r[i]; ch = True; break
    return r


def outward(w, a, b):
    """The two ends of a wall in such an order that its open side is on the right (looking along it, seen from above, north up)."""
    p = w[0]; n = len(p); nx = sum((p[i][1] - p[(i + 1) % n][1]) * (p[i][2] + p[(i + 1) % n][2]) for i in range(n)); ny = sum((p[i][2] - p[(i + 1) % n][2]) * (p[i][0] + p[(i + 1) % n][0]) for i in range(n))
    return (b[1] - a[1]) * nx - (b[0] - a[0]) * ny > 0


def wall_profile(w):
    """An upright wall polygon as (start, end, [(position 0..1, bottom, top), ...])."""
    p = w[0]; a = min(p); far = max(p, key=lambda q: (q[0] - a[0]) ** 2 + (q[1] - a[1]) ** 2); a = max(p, key=lambda q: (q[0] - far[0]) ** 2 + (q[1] - far[1]) ** 2)
    L2 = (far[0] - a[0]) ** 2 + (far[1] - a[1]) ** 2
    if L2 < .0025: return None
    t = [((q[0] - a[0]) * (far[0] - a[0]) + (q[1] - a[1]) * (far[1] - a[1])) / L2 for q in p]
    ts = sorted({round(v, 4) for v in t}); n = len(p); out = []
    for u in ts:
        z = []
        for i in range(n):
            j = (i + 1) % n; t0, t1 = t[i], t[j]
            if abs(t0 - u) < 6e-4: z.append(p[i][2])
            elif (t0 - u) * (t1 - u) < 0: z.append(p[i][2] + (p[j][2] - p[i][2]) * (u - t0) / (t1 - t0))
        out.append((u, min(z), max(z)))
    return a[:2], far[:2], out


def lerp_prof(prof, u, k):
    for a, b in zip(prof, prof[1:]):
        if a[0] - 1e-6 <= u <= b[0] + 1e-6: return a[k] + (b[k] - a[k]) * ((u - a[0]) / (b[0] - a[0]) if b[0] > a[0] else 0)
    return prof[0][k] if u < prof[0][0] else prof[-1][k]


class Body: pass


def load(path):
    out = []
    un = lambda r: [(r[i] / 100, r[i + 1] / 100, r[i + 2] / 100) for i in range(0, len(r), 3)]
    with gzip.open(path, 'rt', encoding='utf-8') as f:
        for line in f:
            tile, gid, k, fn, rt, h, nm, ad, g, r, w, _ = json.loads(line)
            if not g or not r: continue
            b = Body(); b.gid, b.part, b.fn, b.name, b.addr, b.colour, b.oname = gid, k, fn, nm, ad, None, -1
            g = max(g, key=lambda q: abs(Polygon([(q[0][i], q[0][i + 1]) for i in range(0, len(q[0]), 3)]).area)); g = [un(x) for x in g]
            b.z0 = min(p[2] for p in g[0]); lift = lambda x: [(a, c, z - b.z0) for a, c, z in un(x)]
            b.ring = clean([p[:2] for p in g[0]]); b.holes = [clean([p[:2] for p in h_]) for h_ in g[1:]]
            if len(b.ring) < 3: continue
            b.poly = Polygon(b.ring, [h_ for h_ in b.holes if len(h_) > 2])
            if not b.poly.is_valid: b.poly = b.poly.buffer(0)
            if b.poly.area < 4: continue
            b.roof = [[lift(x) for x in p] for p in r]; b.walls = [[lift(p[0])] for p in w]
            b.h = max(p[2] for q in b.roof for p in q[0]); b.kind = kind_of(fn, b.poly.area, b.h)
            if b.kind and b.h > 1.6: out.append(b)
    # stair towers, bays and annexes belong to their house: same address, same colours, and windows when they are tall
    main = {}
    for b in out:
        m = main.get(b.gid)
        if m is None or b.poly.area > m.poly.area: main[b.gid] = b
    ad = {b.gid: b.addr for b in reversed(out) if b.addr}
    for b in out:
        m = main[b.gid]; b.addr = b.addr or ad.get(b.gid, []); b.main = m
        if b.kind == SHED and m.kind in (HOME, OFFICE, PUBLIC) and b.h > 5: b.kind = m.kind
    return out


def roof_at(b, x, y):
    best = None
    for q in b.roof:
        xs = [p[0] for p in q[0]]; ys = [p[1] for p in q[0]]
        if min(xs) - .4 <= x <= max(xs) + .4 and min(ys) - .4 <= y <= max(ys) + .4 and Polygon([p[:2] for p in q[0]]).buffer(.35).contains(shp_points(x, y)): z = plane_at(q[0], x, y); best = z if best is None else max(best, z)
    return b.h if best is None else best


def shape(b, bodies, tree, geoms):
    """Outer walls with their tops, hidden and blind walls, and the steps between roofs."""
    ground, inner = [], []
    for w in b.walls:
        p = wall_profile(w)
        if not p: continue
        if min(q[1] for q in p[2]) < .35: ground.append(p); continue
        if not outward(w, p[0], p[1]): p = (p[1], p[0], [(1 - u, lo, hi) for u, lo, hi in reversed(p[2])])
        inner.append(p)
    ring = list(orient(Polygon(b.ring), 1.0).exterior.coords)[:-1]
    out = []    # (x, y, top at start, top at end, flag)
    for i, a in enumerate(ring):
        c = ring[(i + 1) % len(ring)]; L = math.dist(a, c)
        if L < .02: continue
        dx, dy = (c[0] - a[0]) / L, (c[1] - a[1]) / L; cover = []; cuts = {0.0, L}
        for p0, p1, prof in ground:
            if abs((p0[0] - a[0]) * dy - (p0[1] - a[1]) * dx) > .06 or abs((p1[0] - a[0]) * dy - (p1[1] - a[1]) * dx) > .06: continue
            s0 = (p0[0] - a[0]) * dx + (p0[1] - a[1]) * dy; s1 = (p1[0] - a[0]) * dx + (p1[1] - a[1]) * dy
            if max(s0, s1) < .05 or min(s0, s1) > L - .05: continue
            cover.append((s0, s1, prof))
            for u, _, _ in prof:
                s = s0 + (s1 - s0) * u
                if .08 < s < L - .08: cuts.add(round(s, 3))
        cuts = sorted(cuts); seg = []
        for u, v in zip(cuts, cuts[1:]):
            m = (u + v) / 2; best = None
            for s0, s1, prof in cover:
                if min(s0, s1) - .02 <= m <= max(s0, s1) + .02:
                    f = lambda s: lerp_prof(prof, min(1, max(0, (s - s0) / (s1 - s0))), 2)
                    if best is None or f(m) > best[2]: best = (f(u + 1e-4), f(v - 1e-4), f(m))
            if best is None: best = (roof_at(b, a[0] + dx * u - dy * -.05, a[1] + dy * u + dx * .05),) * 2 + (0,)
            seg.append([u, v, best[0], best[1]])
        merged = []
        for s in seg:   # pieces that go on in the same line belong together
            if merged and abs(merged[-1][3] - s[2]) < .04 and abs((merged[-1][3] - merged[-1][2]) / max(.01, merged[-1][1] - merged[-1][0]) - (s[3] - s[2]) / max(.01, s[1] - s[0])) < .02: merged[-1][1], merged[-1][3] = s[1], s[3]
            else: merged.append(s)
        for u, v, ta, tb in merged:
            fl = 0
            if v - u > .15:
                hits = []
                for f in (.2, .5, .8):   # is there a neighbour right behind this wall?
                    s = u + (v - u) * f; x, y = a[0] + dx * s + dy * .3, a[1] + dy * s - dx * .3; q = shp_points(x, y); z = None
                    for k in tree.query(q):
                        o = bodies[k]
                        if o is not b and o.kind != ROOF and geoms[k].contains(q): z = max(z or 0, roof_at(o, x, y))
                    hits.append((z, ta + (tb - ta) * f))
                if all(z is not None for z, _ in hits):
                    if all(z >= t - .25 for z, t in hits): fl = 1
                    elif max(z / max(t, .1) for z, t in hits) > .45: fl = 2
            out.append((a[0] + dx * u, a[1] + dy * u, ta, tb, fl))
    # steps: the part of an inner wall that shows above the lower roof
    steps = [(p0, p1, q0, q1) for p0, p1, prof in inner for q0, q1 in zip(prof, prof[1:]) if max(q0[2] - q0[1], q1[2] - q1[1]) > .3 and math.dist(p0, p1) * (q1[0] - q0[0]) > .4]
    return out, steps


def main(src, photos, target):
    with open(target, encoding='utf-8') as f: C = json.load(f)
    with gzip.open(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'data', 'wall_colours.json.gz'), 'rt') as f: WALLS.update(json.load(f))
    K, X0, Y0 = C['K'], C['X0'], C['Y0']; T = Transformer.from_crs(25832, 4326, always_xy=True); kx = math.cos(math.radians(51.5140)) * 111320.0
    def g(pts):
        if not len(pts): return []
        p = np.asarray(pts, float); lon, lat = T.transform(p[:, 0] + E0, p[:, 1] + N0)
        return list(zip(((lon - 7.4635) * kx - X0) * K, (-(lat - 51.5140) * 110540.0 - Y0) * K))
    bodies = load(src); print('official buildings and parts', len(bodies), collections.Counter(b.kind for b in bodies))
    # only what lies on the map
    full = box(4 * K, 4 * K, C['WX'] - 4 * K, C['WY'] - 4 * K)
    cen = g([(b.poly.representative_point().x, b.poly.representative_point().y) for b in bodies])
    bodies = [b for b, c in zip(bodies, cen) if 40 < c[0] < C['WX'] - 40 and 40 < c[1] < C['WY'] - 40]
    old = C['blds']; assert len(old[0]) == 12, 'this map already has the official buildings'
    N = C['names']; oldp = []
    for o in old:
        r = o[8]; p = Polygon(list(zip(r[::2], r[1::2]))); oldp.append(p if p.is_valid else p.buffer(0))
    gp = []
    for b in bodies: p = Polygon(g(b.ring)); gp.append(p if p.is_valid else p.buffer(0))
    # landmarks that stay as they are
    keep = [i for i, o in enumerate(old) if o[7] >= 0 and any(k in N[o[7]] for k in KEEP)]; kz = [oldp[i].buffer(3) for i in keep]
    keep = [i for i, p in enumerate(oldp) if any(z.contains(p.representative_point()) for z in kz)]
    stay = [not any(z.intersection(p).area > .5 * p.area for z in kz if z.intersects(p)) for p in gp]
    bodies = [b for b, s in zip(bodies, stay) if s]; gp = [p for p, s in zip(gp, stay) if s]
    geoms = [b.poly for b in bodies]; tree = STRtree(geoms)
    # names and hand-entered colours from the old buildings: each goes to the new building it covers most
    ntree = STRtree(gp); palette = {int(c[1:], 16) for v in PAL.values() for c in v}; nn = nc = 0
    for b in bodies: b.oname = -1; b.colour = None
    for i, o in enumerate(old):
        named, tinted = o[7] >= 0, (o[6] & 1) and o[1] not in palette
        if not named and not tinted: continue
        best, ba = None, 0
        for k in ntree.query(oldp[i]):
            a = gp[k].intersection(oldp[i]).area
            if tinted and a > .5 * gp[k].area: bodies[k].colour = o[1]; nc += 1
            if a > ba: best, ba = k, a
        if named and best is not None and ba > .15 * min(oldp[i].area, gp[best].area) and bodies[best].oname < 0: bodies[best].oname = o[7]; nn += 1
    print('kept from the old map: landmarks', len(keep), 'names', nn, 'colours', nc)
    pic = Photos(photos, bodies) if photos else None
    out = []; stat = collections.Counter(); t10 = lambda v: int(round(v * 10))
    for i, b in enumerate(bodies):
        edges, steps = shape(b, bodies, tree, geoms); P = g([e[:2] for e in edges]); sgn = 1
        # in the game y points south, so the ring turns the other way round: keep every wall with its start and end
        x0, y0 = t10(P[0][0]), t10(P[0][1]); rel = lambda p: (t10(p[0]) - x0, t10(p[1]) - y0)
        ring = [v for p in P for v in rel(p)]; H = collections.Counter()
        n = len(edges)
        for j, e in enumerate(edges): H[t10(max(e[2], e[3]) * HK)] += math.dist(e[:2], edges[(j + 1) % n][:2])
        flat = len({t10(z[2] * HK) // 3 for q in b.roof for z in q[0]}) == 1
        L = sum(H.values()); hs = sorted(H.items()); acc = 0; height = hs[-1][0]
        for h_, l in hs:
            acc += l
            if acc >= L * .5: height = h_; break
        if flat: height = t10(b.h * HK)
        tops = 0 if flat else [v for e in edges for v in (t10(e[2] * HK), t10(e[3] * HK))]
        fl = 0 if not any(e[4] for e in edges) else ''.join(str(e[4]) for e in edges)
        rv = rt = 0
        if not flat:
            V, idx, tri = {}, [], []
            for q in b.roof:
                rs = [[p for k_, p in enumerate(r) if math.dist(p, r[k_ - 1]) > .02] for r in q]; rs = [r for r in rs if len(r) > 2]
                if not rs: continue
                pts = [p for r in rs for p in r]; ends = np.cumsum([len(r) for r in rs]).astype(np.uint32)
                try: tr = earcut.triangulate_float64(np.asarray([p[:2] for p in pts]), ends)
                except Exception: continue
                gg = g([p[:2] for p in pts]); ids = []
                for p, q2 in zip(pts, gg):
                    v = (*rel(q2), t10(p[2] * HK)); ids.append(V.setdefault(v, len(V)))
                for a_, b_, c_ in zip(tr[::3], tr[1::3], tr[2::3]):
                    t_ = (ids[a_], ids[b_], ids[c_])
                    if len(set(t_)) == 3: tri.extend(t_)
            if tri: rv, rt = [c for v in V for c in v], [int(v) for v in tri]
        st = []
        if steps:
            A, B = g([s[0] for s in steps]), g([s[1] for s in steps])
            for (p0, p1, q0, q1), a, c in zip(steps, A, B):
                m = lambda u: rel((a[0] + (c[0] - a[0]) * u, a[1] + (c[1] - a[1]) * u))
                st += [*m(q0[0]), *m(q1[0]), t10(q0[1] * HK), t10(q0[2] * HK), t10(q1[1] * HK), t10(q1[2] * HK)]
        holes = [[v for p in g(h_) for v in rel(p)] for h_ in b.holes if len(h_) > 2]
        nm = b.oname if b.oname >= 0 else name_id(N, b.name) if b.name and b.part == 0 else -1
        style, wall = look_of(b); roof = pic.roof(b) if pic else None
        if roof is None: roof = 0x6f6c68 if flat else 0x4c4f55
        stat[style] += 1
        out.append([style, wall, roof, nm, b.kind, x0, y0, ring, height, tops, fl, holes or 0, rv, rt, st or 0])
    C['blds'] = out; C['bldsOld'] = [old[i] for i in keep]
    free(C, gp)
    C['credit'] = 'Map data (c) OpenStreetMap contributors, ODbL. Buildings and aerial photos: Geobasis NRW, dl-de/zero-2-0'
    s = json.dumps(C, separators=(',', ':'), ensure_ascii=False)
    with open(target, 'w', encoding='utf-8') as f: f.write(s)
    print('written', len(out), 'styles', dict(stat), 'buildings MB', round(len(json.dumps(out, separators=(',', ':'))) / 1e6, 1), 'city.json MB', round(len(s) / 1e6, 1))


def name_id(N, nm):
    if nm not in N: N.append(nm)
    return N.index(nm)


PAL = {0: ['#e8dcc6', '#d9c7a7', '#cfc6b8', '#e3d5b8', '#c9b8a0', '#bfb8ae', '#d8cdbf', '#efe6d4', '#c4a98a', '#b9a48c', '#d6d0c4', '#a9b0b3', '#d8b9a0', '#c9cfae'],
       1: ['#8e4b3a', '#9c5a45', '#7a3f33', '#a86a52', '#8a5444'], 2: ['#7f9aae', '#8aa3b5', '#6e8798', '#94a7b0', '#5f7484'], 3: ['#a8a59f', '#b5b1a8', '#9c9a95', '#bcb6aa'],
       4: ['#c8b48e', '#bda77f', '#a99572', '#b8a27c'], 5: ['#8f8b84', '#a09a90', '#7d7a74', '#b0aba1'], 6: ['#e4dccd', '#d3c6b2', '#cfd2d4', '#e9e3d6']}
RENDER = ['#efece4', '#e9e4d8', '#f1eee8', '#e6dcc8', '#ddd6c9', '#e8dfca', '#d9d5cd', '#eadfc6', '#cfcac0', '#e3d3b4', '#d8c9ae', '#dcd9d2', '#c9c3b8', '#ead9bd']
BRICK = ['#8e4b3a', '#9c5a45', '#7a3f33', '#a5674f', '#84503f', '#6f4338', '#a87358']


WALLS = {}   # official building number -> [wall colour, 1 if brick, 1 if the photo was too bright to tell white from cream]


def photo_wall(b):
    """The wall colour the 3D photo model shows (walls.py), for the building itself or else for the house it belongs to."""
    return WALLS.get(b.gid) or WALLS.get(b.main.gid)


def mix(a, b, t): return sum(int((a >> k & 255) * (1 - t) + (b >> k & 255) * t + .5) << k for k in (16, 8, 0))


def look_of(b):
    """Style and wall colour. A colour someone entered by hand comes first, then the one read from the photos. Only where neither
    exists is it a guess, and then houses built as one row share it: picked by street, height and use, not per house."""
    s = b.addr[0][0] if b.addr else ''; m = b.main; key = f'{s}|{round(m.h / 2)}|{m.kind}' if s else f'{round(m.poly.centroid.x / 60)}|{round(m.poly.centroid.y / 60)}|{m.kind}'
    h = int(hashlib.md5(key.encode()).hexdigest()[:8], 16); pick = lambda p, k=0: int(p[(h >> k) % len(p)][1:], 16)
    c = b.colour if b.colour is not None else b.main.colour; brick = None if c is None else (c >> 16 & 255) - (c & 255) > 45 and (c >> 16 & 255) < 190
    if c is None and (w := photo_wall(b)):
        c, brick = int(w[0][1:], 16), bool(w[1])
        if w[2]: c = mix(c, pick(RENDER, 9), .35)   # white in the photo: any light plaster, so neighbours differ a little
    if b.kind == HOME:
        if brick is None: brick = (h >> 5) % 100 < 8
        return (1 if brick else 0), c if c is not None else pick(BRICK if brick else RENDER, 9)
    if b.kind == OFFICE: return (2 if b.h > 24 and (h >> 5) % 2 else 6), c if c is not None else pick(PAL[2] if b.h > 24 and (h >> 5) % 2 else PAL[6], 9)
    if b.kind == PUBLIC: return 3, c if c is not None else pick(PAL[3] + PAL[6], 9)
    if b.kind == CHURCH: return 4, c if c is not None else pick(PAL[4] + BRICK[:3], 9)
    if b.kind == HALL: return 7, c if c is not None else pick(['#b9bdbf', '#c9c7c1', '#a7adb0', '#d3d2cd', '#8f979c', '#b7aea0'], 9)
    return 5, c if c is not None else pick(PAL[5] + ['#c9c2b4', '#d8d2c6'], 9)


class Photos:
    """Roof colours from the aerial photos: one 1 km picture per square."""
    def __init__(self, folder, bodies):
        import cv2
        self.cv2, self.folder, self.cache = cv2, folder, {}
        self.n = collections.Counter()

    def tile(self, e, n):
        k = (e, n)
        if k not in self.cache:
            p = os.path.join(self.folder, f'{e}-{n}.jpg'); self.cache[k] = self.cv2.imread(p) if os.path.isfile(p) else None
        return self.cache[k]

    def roof(self, b):
        cv2 = self.cv2; x0, y0, x1, y1 = b.poly.bounds; e, n = int((E0 + b.poly.centroid.x) // 1000), int((N0 + b.poly.centroid.y) // 1000); im = self.tile(e, n)
        if im is None: return None
        s = im.shape[0] / 1000; ox, oy = e * 1000 - E0, n * 1000 - N0; px = lambda p: ((p[0] - ox) * s, im.shape[0] - (p[1] - oy) * s)
        a, c = px((x0, y1)), px((x1, y0)); u0, v0, u1, v1 = max(0, int(a[0])), max(0, int(a[1])), min(im.shape[1], int(c[0]) + 2), min(im.shape[0], int(c[1]) + 2)
        if u1 - u0 < 2 or v1 - v0 < 2: return None
        inner = b.poly.buffer(-.7); inner = b.poly if inner.is_empty or inner.area < 4 else inner; m = np.zeros((v1 - v0, u1 - u0), np.uint8)
        for g_ in getattr(inner, 'geoms', [inner]): cv2.fillPoly(m, [np.round([(p[0] - u0, p[1] - v0) for p in map(px, g_.exterior.coords)]).astype(np.int32)], 1)
        q = im[v0:v1, u0:u1][m > 0].astype(float)
        if len(q) < 3: return None
        l = q.mean(1); q = q[l >= np.percentile(l, 40)]       # the sunny side, not the shadow of the ridge or a tree
        B, G, R = np.median(q, 0)
        return None if (R + G + B) / 3 < 70 and B > R + 6 else tint(R, G, B)       # lying in the shadow of a taller building: no telling


def tint(R, G, B):
    """From the photo's colour to the colour of the material: asphalt, which is nearly black, looks light grey from the air in the
    sun, so everything is taken down by the same factor (in linear light), with a little of the blue haze removed."""
    c = (np.array([R, G * .985, B * .95]) / 255) ** 2.2 * .43; l = c.mean(); c = np.clip(l + (c - l) * 1.12, .012, .62) ** (1 / 2.2)
    return int(c[0] * 255) << 16 | int(c[1] * 255) << 8 | int(c[2] * 255)


def free(C, gp):
    """Takes parked cars, trees, lamps and benches out of buildings that were not on the old map."""
    tree = STRtree(gp)
    def ok(pts, pad):
        q = shp_points(np.asarray(pts, float)); hit = np.zeros(len(pts), bool); i, _ = tree.query(q, predicate='dwithin', distance=pad); hit[i] = True; return ~hit
    s = C['pspots']; k = ok([(s[i], s[i + 1]) for i in range(0, len(s), 3)], 14); C['pspots'] = [v for i, o in enumerate(k) if o for v in s[i * 3:i * 3 + 3]]; a = (~k).sum()
    for key, pad in (('trees', 4), ('lamps', 2)):
        s = C[key]; k = ok([(s[i], s[i + 1]) for i in range(0, len(s), 2)], pad); C[key] = [v for i, o in enumerate(k) if o for v in s[i * 2:i * 2 + 2]]; print(key, 'removed', int((~k).sum()))
    print('parking spots removed', int(a))


if __name__ == '__main__':
    a = sys.argv[1:]; main(a[0], a[1] if len(a) > 2 else None, a[-1])
