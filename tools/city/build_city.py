# Port Solana / Dortmund: converts the OpenStreetMap extract into the game's city data (assets/city.json).
# See tools/city/README.md for how to run it.
# Coordinates: metres east (x) and south (y) of 51.5140 N, 7.4635 E, then squeezed by S and moved to game units.
import sys, json, math, collections, os
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from common import D, N, W, R, xy, num
from shapely.geometry import Polygon, LineString, Point, MultiPolygon, box, mapping
from shapely.ops import unary_union, linemerge, split, polygonize
from shapely import affinity
import shapely

S = 0.7                       # squeeze: real distances shortened to 70%
UPM = 13.6                    # game units per metre (characters are built at this scale)
K = S * UPM                   # game units per real metre on the ground
HK = 0.82 * UPM               # game units per real metre of height
import os
if os.environ.get('DORT_BIG') == '2':   # stretched west and south: Barop, the FH and TU campus, Emil-Figge-Strasse
    X0, Y0 = -4058.0, -2497.0      # bbox lat 51.4840 to 51.5366, lon 7.4050 to 7.4996
    XW, YH = 6558.0, 5813.0
    PLAY = (-3890.0, -2330.0, 2330.0, 3150.0)
elif os.environ.get('DORT_BIG'):   # the 5 x 5 km city
    X0, Y0 = -2500.0, -2497.0
    XW, YH = 5000.0, 4994.0
    PLAY = (-2330.0, -2330.0, 2330.0, 2330.0)
else:
    X0, Y0 = -1147.0, -940.0      # bbox corner in metres (west, north)
    XW, YH = 2294.0, 1880.0
    PLAY = (-880.0, -560.0, 930.0, 780.0)   # playable rectangle in metres (x0, north, x1, south)
FULL = box(X0 + 4, Y0 + 4, X0 + XW - 4, Y0 + YH - 4)

def g(p): return (round((p[0] - X0) * K, 1), round((p[1] - Y0) * K, 1))
def gring(coords): return [v for p in coords for v in g(p)]

# ---------- polygons from ways and multipolygon relations ----------
def way_poly(w):
    p = wpts(w)
    if len(p) < 4 or w['n'][0] != w['n'][-1]: return None
    try:
        poly = Polygon(p).buffer(0)
        return poly if poly.area > 0.5 else None
    except Exception: return None
def wpts(w): return [xy(n) for n in w['n'] if n in N]
def rel_polys(r):
    outers, inners = [], []
    for typ, ref, role in r['m']:
        if typ != 'way' or ref not in W: continue
        ls = wpts(W[ref])
        if len(ls) < 2: continue
        (inners if role == 'inner' else outers).append(LineString(ls))
    def rings(lines):
        if not lines: return []
        return [p for p in polygonize(unary_union(lines))]
    out = unary_union(rings(outers)) if outers else None
    if out is None or out.is_empty: return None
    if inners:
        inn = unary_union(rings(inners))
        out = out.difference(inn)
    return out.buffer(0)
def polys_of(geom):
    if geom is None or geom.is_empty: return []
    if isinstance(geom, Polygon): return [geom]
    return [g_ for g_ in getattr(geom, 'geoms', []) if isinstance(g_, Polygon)]

LEVEL_H = 3.2
DEF_LEVELS = {'apartments': 4, 'residential': 4, 'office': 5, 'commercial': 4, 'retail': 3, 'yes': 3, 'hotel': 6, 'public': 4, 'civic': 4,
              'government': 4, 'school': 3, 'university': 4, 'college': 4, 'hospital': 5, 'garage': 1, 'garages': 1, 'shed': 1, 'service': 1,
              'parking': 4, 'church': 5, 'house': 2, 'kindergarten': 2, 'industrial': 2, 'warehouse': 2, 'transportation': 2, 'train_station': 3,
              'construction': 3, 'kiosk': 1, 'toilets': 1, 'bunker': 5, 'stadium': 12, 'grandstand': 4}
ROOFS = {'flat': 0, 'gabled': 1, 'double_saltbox': 1, 'quadruple_saltbox': 1, 'gambrel': 1, 'saltbox': 1, 'hipped': 2, 'side_hipped': 2, 'half-hipped': 2,
         'pyramidal': 3, 'skillion': 4, 'dome': 5, 'onion': 5, 'round': 1, 'many': 0, 'mansard': 2}

def heights(t, poly):
    """returns (min_height, eave height, roof height, roof type) in real metres"""
    rt = ROOFS.get(t.get('roof:shape', 'flat'), 0)
    minh = num(t.get('min_height'), None)
    if minh is None and t.get('building:min_level'): minh = num(t.get('building:min_level'), 0) * LEVEL_H
    minh = minh or 0.0
    h = num(t.get('height'), None)
    lv = num(t.get('building:levels'), None)
    rh = num(t.get('roof:height'), None)
    rl = num(t.get('roof:levels'), None)
    # short side of the oriented box tells how tall a pitched roof can sensibly be
    mr = poly.minimum_rotated_rectangle
    xs = list(mr.exterior.coords)
    sides = sorted([math.dist(xs[0], xs[1]), math.dist(xs[1], xs[2])])
    if rh is None:
        if rl: rh = rl * 2.6
        elif rt in (1, 2): rh = min(max(sides[0] * .42, 2.5), 9)
        elif rt == 3: rh = min(max(sides[0] * .6, 3), 25)
        elif rt == 4: rh = min(max(sides[0] * .25, 1.5), 4)
        elif rt == 5: rh = min(sides[0] * .45, 12)
        else: rh = 0
    if rt == 0: rh = 0
    if h is not None:
        top = h
        if rh > top - minh - 1: rh = max(0, (top - minh) * .45)
        eave = top - rh
    else:
        kind = t.get('building') or t.get('building:part') or 'yes'
        if lv is None: lv = DEF_LEVELS.get(kind, 3)
        eave = minh + lv * LEVEL_H if t.get('building:min_level') is None else lv * LEVEL_H
        if kind == 'roof': eave = max(minh, 3.5) + .4; minh = max(minh, 3.5)
    return minh, max(eave, minh + .5), rh, rt

import numpy as np, mapbox_earcut as earcut

def fix_heights(t, poly):
    minh, eave, rh, rt = heights(t, poly)
    lv = num(t.get('building:levels'), None)
    if t.get('height') is None and lv is not None and (t.get('building') or t.get('building:part')) != 'roof':
        eave = max(lv * LEVEL_H, minh + LEVEL_H)
    return minh, eave, rh, rt

def obb(poly):
    mr = poly.minimum_rotated_rectangle; c = list(mr.exterior.coords)[:4]
    e1 = (c[1][0] - c[0][0], c[1][1] - c[0][1]); e2 = (c[2][0] - c[1][0], c[2][1] - c[1][1])
    l1, l2 = math.hypot(*e1), math.hypot(*e2)
    if l1 < 1e-6 or l2 < 1e-6: return None
    if l1 >= l2: u = (e1[0] / l1, e1[1] / l1); L, Wd = l1 / 2, l2 / 2
    else: u = (e2[0] / l2, e2[1] / l2); L, Wd = l2 / 2, l1 / 2
    cx = sum(p[0] for p in c) / 4; cy = sum(p[1] for p in c) / 4
    return cx, cy, u, (-u[1], u[0]), L, Wd

def roof_parts(poly, rt, rh, across=False):
    """split the footprint so the roof is planar on every piece; returns (pieces, height function)"""
    o = obb(poly)
    if o is None: return None
    cx, cy, u, v, L, Wd = o
    if across: u, v, L, Wd = v, (-v[1], v[0]), Wd, L
    if rt == 2 and L <= Wd * 1.05: rt = 3
    def loc(p): dx, dy = p[0] - cx, p[1] - cy; return dx * u[0] + dy * u[1], dx * v[0] + dy * v[1]
    def wpt(a, b): return (cx + a * u[0] + b * v[0], cy + a * u[1] + b * v[1])
    big = (L + Wd) * 3 + 10
    def line(a0, b0, a1, b1): return LineString([wpt(a0, b0), wpt(a1, b1)])
    lines = []
    if rt == 1:
        f = lambda p: rh * max(0., 1 - abs(loc(p)[1]) / Wd)
        lines = [line(-big, 0, big, 0)]
    elif rt == 2:
        k = L - Wd
        f = lambda p: rh * max(0., min(1 - abs(loc(p)[1]) / Wd, (L - abs(loc(p)[0])) / Wd))
        lines = [line(-big, 0, big, 0), line(0, -big, 0, big), line(k - big, -big, k + big, big), line(k - big, big, k + big, -big), line(-k - big, -big, -k + big, big), line(-k - big, big, -k + big, -big)]
    elif rt in (3, 5):
        f = lambda p: rh * max(0., min(1 - abs(loc(p)[0]) / L, 1 - abs(loc(p)[1]) / Wd))
        r = Wd / L
        lines = [line(-big, 0, big, 0), line(0, -big, 0, big), line(-big, -big * r, big, big * r), line(-big, big * r, big, -big * r)]
    elif rt == 4:
        f = lambda p: rh * (loc(p)[1] + Wd) / (2 * Wd)
    else: return None
    pieces = [poly]
    for ln in lines:
        nxt = []
        for pc in pieces:
            try: nxt.extend([q for q in split(pc, ln).geoms if q.area > 1e-3])
            except Exception: nxt.append(pc)
        pieces = nxt
    return pieces, f, lines

def tri_poly(pc):
    ext = list(pc.exterior.coords)[:-1]; rings = [ext] + [list(i.coords)[:-1] for i in pc.interiors]
    pts = np.array([p for r in rings for p in r], dtype=float); ends = np.cumsum([len(r) for r in rings]).astype(np.uint32)
    try: idx = earcut.triangulate_float64(pts, ends)
    except Exception: return []
    return [tuple(pts[i]) for i in idx]

def densify_ring(coords, lines):
    """insert the points where split lines cross the ring, so walls follow the roof"""
    out = []
    n = len(coords)
    for i in range(n):
        a, b = coords[i], coords[(i + 1) % n]; out.append(a)
        seg = LineString([a, b]); hits = []
        for ln in lines:
            x = seg.intersection(ln)
            if x.is_empty: continue
            for q in (getattr(x, 'geoms', None) or [x]):
                if q.geom_type == 'Point':
                    d = math.dist(a, (q.x, q.y))
                    if 0.05 < d < seg.length - 0.05: hits.append((d, (q.x, q.y)))
        out.extend(p for _, p in sorted(hits))
    return out

# ---------- buildings ----------
CNAME = {'tan': '#d2b48c', 'white': '#ece9e2', 'maroon': '#7b3b33', 'red': '#a8493e', 'gray': '#9a9a96', 'grey': '#9a9a96', 'yellow': '#e2cf86', 'beige': '#e0d3b6',
         'lightgrey': '#c8c8c4', 'lightgray': '#c8c8c4', 'teal': '#4f8a88', 'blue': '#5d7ea6', 'brown': '#7a5640', 'black': '#3a3a3a', 'green': '#5f8f7a', 'darkgray': '#6f6f6c', 'darkgrey': '#6f6f6c', 'silver': '#b8bcc0', 'orange': '#c98a4a'}
PAL = {0: ['#e8dcc6', '#d9c7a7', '#cfc6b8', '#e3d5b8', '#c9b8a0', '#bfb8ae', '#d8cdbf', '#efe6d4', '#c4a98a', '#b9a48c', '#d6d0c4', '#a9b0b3', '#d8b9a0', '#c9cfae'],
       1: ['#8e4b3a', '#9c5a45', '#7a3f33', '#a86a52', '#8a5444'], 2: ['#7f9aae', '#8aa3b5', '#6e8798', '#94a7b0', '#5f7484'], 3: ['#a8a59f', '#b5b1a8', '#9c9a95', '#bcb6aa'],
       4: ['#c8b48e', '#bda77f', '#a99572', '#b8a27c'], 5: ['#8f8b84', '#a09a90', '#7d7a74', '#b0aba1'], 6: ['#e4dccd', '#d3c6b2', '#cfd2d4', '#e9e3d6']}
def hexint(h): return int(h.lstrip('#')[:6], 16)
def colour(c, d):
    if not c: return d
    c = c.strip().lower()
    if c.startswith('#') and len(c) in (4, 7): return c if len(c) == 7 else '#' + ''.join(ch * 2 for ch in c[1:])
    return CNAME.get(c, d)
def style_of(t, eave, rnd):
    kind = t.get('building') or t.get('building:part') or 'yes'; mat = (t.get('building:material') or '').lower()
    if kind in ('roof', 'carport'): return 5
    if mat == 'glass' or (kind in ('office', 'commercial') and eave >= 7 * LEVEL_H): return 2
    if mat == 'brick': return 1
    if kind in ('church', 'chapel', 'cathedral') or mat in ('sandstone', 'stone'): return 4
    if kind in ('parking', 'garage', 'garages', 'shed', 'bunker', 'service', 'transformer_tower', 'kiosk', 'toilets', 'construction', 'hut'): return 5
    if kind in ('retail',) or (kind == 'commercial' and eave < 4 * LEVEL_H): return 6
    if kind in ('school', 'hospital', 'university', 'college', 'industrial', 'government', 'public', 'civic', 'office', 'warehouse', 'train_station', 'transportation'): return 3 if rnd < .7 else 0
    return 1 if rnd < .14 else 3 if rnd < .26 else 0

names = []
# made-up names for the big landmarks (the stadium and its sponsor)
RENAME = {'SIGNAL IDUNA PARK': 'Solana Arena', 'Signal Iduna Park': 'Solana Arena', 'Signal Iduna': 'Solana Mutual', 'Westfalenstadion': 'Solana Arena'}
def name_id(nm):
    if not nm: return -1
    nm = RENAME.get(nm, nm)
    if nm not in names: names.append(nm)
    return names.index(nm)

blds_raw = []   # (id, tags, polygon, is_part)
for k, w in W.items():
    t = w['t']
    if not (t.get('building') or t.get('building:part')) or t.get('building') == 'no' or t.get('building:part') == 'no': continue
    if t.get('location') == 'underground' or num(t.get('layer'), 0) < 0 or t.get('tunnel'): continue
    p = way_poly(w)
    if p is None: continue
    blds_raw.append((k, t, p, bool(t.get('building:part')) and not t.get('building')))
for k, r in R.items():
    t = r['t']
    if t.get('type') not in ('multipolygon', 'building') or not (t.get('building') or t.get('building:part')): continue
    if t.get('type') == 'building': continue        # building relations just group outline and parts that are mapped as ways
    gp = rel_polys(r)
    for p in polys_of(gp):
        if p.area > 1: blds_raw.append(('r' + k, t, p, bool(t.get('building:part')) and not t.get('building')))
print('raw buildings and parts', len(blds_raw))

# outlines whose shape is described by parts are drawn from the parts (they stay solid for collisions)
outl = [b for b in blds_raw if not b[3]]; parts = [b for b in blds_raw if b[3]]
tree = shapely.STRtree([b[2] for b in outl])
covered = collections.defaultdict(float)
for pk, pt, pp, _ in parts:
    c = pp.representative_point()
    for i in tree.query(c):
        if outl[i][2].contains(c): covered[i] += pp.area; break
skip_render = {i for i, a in covered.items() if a > outl[i][2].area * .5}
print('outlines drawn by their parts', len(skip_render))

# ---------- streets ----------
CLS = {'motorway': 0, 'trunk': 0, 'primary': 0, 'motorway_link': 0, 'trunk_link': 0, 'primary_link': 0, 'secondary': 1, 'secondary_link': 1,
       'tertiary': 2, 'tertiary_link': 2, 'unclassified': 3, 'residential': 3, 'road': 3, 'living_street': 4, 'service': 5}
LANE_W = {0: 3.3, 1: 3.2, 2: 3.1, 3: 3.0, 4: 2.8, 5: 3.4}
car_ways = []
for k, w in W.items():
    t = w['t']; h = t.get('highway')
    if h not in CLS or t.get('area') == 'yes' or t.get('tunnel') in ('yes', 'building_passage') or num(t.get('layer'), 0) < 0: continue
    if h == 'service' and t.get('service') in ('parking_aisle', 'drive-through') and t.get('access') in ('private', 'no'): continue
    car_ways.append(k)
use = collections.Counter()
for k in car_ways:
    ns = W[k]['n']; use[ns[0]] += 2; use[ns[-1]] += 2
    for n in set(ns): use[n] += 1
def lanes_of(t, c):
    ow = t.get('oneway') in ('yes', '1', 'true', '-1') or t.get('junction') in ('roundabout', 'circular')
    lt = num(t.get('lanes'), None)
    if ow:
        lf = int(lt or (2 if c <= 1 else 1)); lb = 0
    else:
        tot = int(lt or (4 if c == 0 else 1 if c == 5 else 2)); tot = max(tot, 2 if c != 5 else 1)
        lf = int(num(t.get('lanes:forward'), 0) or math.ceil(tot / 2)); lb = int(num(t.get('lanes:backward'), 0) or max(1 if c != 5 else 0, tot - lf))
    w = num(t.get('width'), None)
    if not (w and 2.5 <= w <= 40): w = max(LANE_W[c] * (lf + lb), 3.0 if c == 5 else 5.0)
    rev = t.get('oneway') == '-1'
    return lf, lb, w, ow, rev
PARK_OK = ('lane', 'street_side', 'half_on_kerb', 'on_kerb', 'shoulder')
def park_sides(t, c):
    res = {}
    tagged = any(x.startswith('parking:') for x in t)
    for side in ('left', 'right'):
        v = t.get('parking:' + side) or t.get('parking:both')
        o = t.get('parking:%s:orientation' % side) or t.get('parking:both:orientation') or 'parallel'
        if v is None:
            lv = t.get('parking:lane:' + side) or t.get('parking:lane:both')
            if lv in ('parallel', 'diagonal', 'perpendicular'): v, o = 'lane', lv
        if v is None and not tagged and c == 3 and t.get('oneway') not in ('yes', '-1') and t.get('access') not in ('no', 'private', 'destination') and t.get('motor_vehicle') not in ('no', 'destination'):
            v, o = 'lane', 'parallel'   # untagged residential streets: cars along both kerbs, as on most Dortmund side streets
        res[side] = o if v in PARK_OK else None
    return res
edges = []   # dict(a, b, pts(m), cls, lf, lb, w, ow, name, tram)
for k in car_ways:
    w = W[k]; t = w['t']; c = CLS[t['highway']]; lf, lb, wid, ow, rev = lanes_of(t, c)
    ns = [n for n in w['n'] if n in N]
    if rev: ns = ns[::-1]
    pk = park_sides(t, c)
    if rev: pk = {'left': pk['right'], 'right': pk['left']}
    cur = [ns[0]]
    for n in ns[1:]:
        cur.append(n)
        if use[n] >= 2 and n != cur[0]:
            if len(cur) >= 2: edges.append(dict(a=cur[0], b=n, ids=cur[:], cls=c, lf=lf, lb=lb, w=wid, ow=ow, name=t.get('name', ''), svc=t.get('service', '') if c == 5 else '', park=pk))
            cur = [n]
    if len(cur) >= 2: edges.append(dict(a=cur[0], b=cur[-1], ids=cur[:], cls=c, lf=lf, lb=lb, w=wid, ow=ow, name=t.get('name', ''), svc=t.get('service', '') if c == 5 else '', park=pk))
for e in edges: e['pts'] = [xy(n) for n in e['ids']]
print('road edges', len(edges), 'by class', collections.Counter(e['cls'] for e in edges))
# surface of all drivable ground: carriageways plus surface car parks
road_bufs = [LineString(e['pts']).buffer(e['w'] / 2, cap_style='round', join_style='round', quad_segs=4) for e in edges if len(e['pts']) >= 2]
park_polys = []
for k, w in W.items():
    t = w['t']
    if t.get('amenity') == 'parking' and t.get('parking', 'surface') in ('surface', 'lane', 'street_side') and not t.get('building'):
        p = way_poly(w)
        if p is not None and p.area > 30: park_polys.append(p)
road_union = unary_union(road_bufs).intersection(FULL)
road_union = road_union.simplify(0.15, preserve_topology=True)
low_union = unary_union([road_union] + park_polys).intersection(FULL)
print('road surface area m2', round(road_union.area), 'pieces', len(polys_of(road_union)), 'car parks', len(park_polys))

# ---------- walking network ----------
PED = {'footway': 0, 'pedestrian': 1, 'path': 4, 'steps': 3, 'living_street': 5, 'platform': 0, 'cycleway': 4, 'track': 4, 'bridleway': 4}
ped_ways = []
for k, w in W.items():
    t = w['t']; h = t.get('highway')
    if h not in PED or t.get('area') == 'yes' or t.get('tunnel') or t.get('indoor') == 'yes' or num(t.get('layer'), 0) < 0: continue
    if h == 'cycleway' and t.get('foot') not in ('yes', 'designated'): continue
    ped_ways.append(k)
pn = {}            # node id -> (x, y)
pe = []            # (a, b, kind, width m, signal, pts)
puse = collections.Counter()
for k in ped_ways:
    ns = W[k]['n']; puse[ns[0]] += 2; puse[ns[-1]] += 2
    for n in set(ns): puse[n] += 1
for k in car_ways:     # footpaths meeting a street at a crossing node connect there
    for n in W[k]['n']:
        if n in puse: puse[n] += 2
for k in ped_ways:
    t = W[k]['t']; h = t['highway']; kind = PED[h]
    if h == 'footway' and t.get('footway') == 'crossing': kind = 2
    sig = 1 if kind == 2 and t.get('crossing') == 'traffic_signals' else 0
    wid = num(t.get('width'), None) or {0: 2.6, 1: 12.0, 2: 3.2, 3: 2.4, 4: 2.0, 5: 5.0}[kind]
    ns = [n for n in W[k]['n'] if n in N]; cur = [ns[0]]
    for n in ns[1:]:
        cur.append(n)
        if puse[n] >= 2:
            pe.append([cur[0], n, kind, wid, sig, [xy(q) for q in cur]]); cur = [n]
    if len(cur) >= 2: pe.append([cur[0], cur[-1], kind, wid, sig, [xy(q) for q in cur]])
for e in pe:
    for i, nid in ((0, e[0]), (1, e[1])): pn[nid] = xy(nid)
# a crossing node on a signalled crossing way makes the crossing wait for lights
for e in pe:
    if e[2] == 2 and not e[4]:
        for nid in (e[0], e[1]):
            pass
# generated pavements where the map has none drawn separately
gen = 0; gid = [0]
def new_node(p):
    gid[0] += 1; k = 'g%d' % gid[0]; pn[k] = p; return k
side_tags = lambda t: (t.get('sidewalk:both') or t.get('sidewalk') or '', t.get('sidewalk:left'), t.get('sidewalk:right'))
ends_by_junction = collections.defaultdict(list)
way_of_edge = {}
for k in car_ways:
    t = W[k]['t']; c = CLS[t['highway']]
    if c in (0, 5): continue
    both, L_, R_ = side_tags(t)
    left = right = False
    if both in ('both', 'yes'): left = right = True
    elif both == 'left': left = True
    elif both == 'right': right = True
    elif both in ('separate', 'no', 'none'): pass
    elif c in (3, 4) and not L_ and not R_: left = right = True
    if L_ in ('yes', 'both'): left = True
    if R_ in ('yes', 'both'): right = True
    if L_ in ('separate', 'no'): left = False
    if R_ in ('separate', 'no'): right = False
    if not (left or right): continue
    lf, lb, wid, ow, rev = lanes_of(t, c)
    pts = [xy(n) for n in W[k]['n'] if n in N]
    if len(pts) < 2: continue
    ls = LineString(pts)
    pks = park_sides(t, c)
    for s, on, sd in ((-1, left, 'left'), (1, right, 'right')):
        if not on: continue
        try: oc = ls.offset_curve(s * (wid / 2 + 1.5 + (2.2 if pks[sd] else 0)))
        except Exception: continue
        if oc.is_empty: continue
        if oc.geom_type == 'MultiLineString': oc = max(oc.geoms, key=lambda g_: g_.length)
        cs = list(oc.coords)
        if len(cs) < 2 or oc.length < 3: continue
        a = new_node(cs[0]); b = new_node(cs[-1])
        pe.append([a, b, 0, 2.4, 0, cs]); gen += 1
        ends_by_junction[W[k]['n'][0]].append(a); ends_by_junction[W[k]['n'][-1]].append(b)
print('ped edges from map', len(pe) - gen, 'generated pavements', gen)
# connect generated pavement ends to each other around corners and to nearby mapped footpaths
pts_arr = [(k_, p) for k_, p in pn.items() if not str(k_).startswith('g')]
ptree = shapely.STRtree([Point(p) for _, p in pts_arr]) if pts_arr else None
links = 0
for j, ends in ends_by_junction.items():
    for i, a in enumerate(ends):
        for b in ends[i + 1:]:
            if math.dist(pn[a], pn[b]) < 14:
                seg = LineString([pn[a], pn[b]]); kind = 2 if seg.intersection(road_union).length > 1.5 else 0
                pe.append([a, b, kind, 3.0, 0, [pn[a], pn[b]]]); links += 1
for k_, p in list(pn.items()):
    if not str(k_).startswith('g') or ptree is None: continue
    hits = ptree.query(Point(p).buffer(4.0))
    best = None; bd = 4.0
    for i in hits:
        d = math.dist(p, pts_arr[i][1])
        if d < bd: bd = d; best = pts_arr[i][0]
    if best is not None: pe.append([k_, best, 0, 2.4, 0, [p, pn[best]]]); links += 1
print('pavement links', links)
# keep the largest connected walking network
adj = collections.defaultdict(list)
for i, e in enumerate(pe): adj[e[0]].append(i); adj[e[1]].append(i)
seen = set(); comps = []
for s in adj:
    if s in seen: continue
    st = [s]; comp = []; seen.add(s)
    while st:
        u = st.pop(); comp.append(u)
        for i in adj[u]:
            e = pe[i]; v = e[1] if e[0] == u else e[0]
            if v not in seen: seen.add(v); st.append(v)
    comps.append(comp)
comps.sort(key=len, reverse=True)
keep_nodes = set(comps[0]) | set(n for c in comps[1:] if len(c) > 25 for n in c)
pe = [e for e in pe if e[0] in keep_nodes and e[1] in keep_nodes and len(e[5]) >= 2]
print('walk components', len(comps), 'largest', len(comps[0]), 'edges kept', len(pe))

# ---------- areas ----------
GREEN = {('leisure', 'park'), ('leisure', 'garden'), ('leisure', 'common'), ('landuse', 'grass'), ('landuse', 'village_green'), ('landuse', 'flowerbed'),
         ('landuse', 'traffic_green'), ('landuse', 'meadow'), ('landuse', 'recreation_ground'), ('natural', 'scrub'), ('natural', 'grassland'), ('leisure', 'playground'),
         ('natural', 'wood'), ('landuse', 'forest'), ('landuse', 'cemetery'), ('landuse', 'allotments')}
def area_kind(t):
    for kv in GREEN:
        if t.get(kv[0]) == kv[1]: return 'wood' if kv[1] in ('wood', 'forest') else 'green'
    if t.get('natural') == 'water' or t.get('amenity') == 'fountain' or t.get('leisure') == 'swimming_pool' or t.get('water'): return 'water'
    if t.get('area:highway') == 'pedestrian' or (t.get('highway') == 'pedestrian' and t.get('area') == 'yes') or t.get('place') == 'square': return 'plaza'
    if t.get('leisure') == 'pitch': return 'pitch'
    if t.get('landuse') == 'construction': return 'dirt'
    if t.get('landuse') == 'railway': return 'rail'
    return None
areas = []
for k, w in W.items():
    t = w['t']
    if t.get('building'): continue
    kd = area_kind(t)
    if not kd: continue
    p = way_poly(w)
    if p is not None: areas.append((kd, p, k))
for k, r in R.items():
    t = r['t']
    if t.get('type') != 'multipolygon' or t.get('building'): continue
    kd = area_kind(t)
    if not kd: continue
    for p in polys_of(rel_polys(r)): areas.append((kd, p, 'r' + k))
print('areas', collections.Counter(a[0] for a in areas))

# ---------- the railway embankment through the station ----------
main_rail = [LineString(wpts(w)) for w in W.values() if w['t'].get('railway') in ('rail',) and num(w['t'].get('layer'), 0) >= 1 and len(wpts(w)) >= 2]
emb = []
for kd, p, k in areas:
    if kd != 'rail': continue
    tot = sum(l.intersection(p).length for l in main_rail)
    if tot > 60: emb.append(p)
emb_u = unary_union(emb).buffer(0) if emb else None
cross = unary_union([LineString(e['pts']).buffer(e['w'] / 2 + 2.5, cap_style='flat') for e in edges if e['cls'] < 5] +
                    [LineString(e[5]).buffer(max(e[3], 2.5) / 2 + 1, cap_style='flat') for e in pe if e[2] in (0, 1, 2, 4)])
if emb_u is not None:
    emb_solid = emb_u.difference(cross).buffer(0)
    emb_deck = emb_u.intersection(cross).buffer(0)
    print('embankment m2', round(emb_u.area), 'solid', round(emb_solid.area), 'decks', round(emb_deck.area))
else: emb_solid = emb_deck = None

# ---------- named rail stations and entrance links ----------
def build_stations(nodes, ways, relations, position, transform, bounds):
    """Keep modes separate; identity comes from OSM, never proximity/name alone."""
    features = {('node', str(k)): (v[2] if len(v) > 2 else {}) for k, v in nodes.items()}
    features.update({('way', str(k)): v.get('t', {}) for k, v in ways.items()})
    features.update({('relation', str(k)): v.get('t', {}) for k, v in relations.items()})
    def members(r): return {(typ, str(ref)) for typ, ref, role in r.get('m', [])}
    def coords(key, seen=None):
        typ, ref = key
        if typ == 'node': return [position(ref)] if ref in nodes else []
        if typ == 'way': return [position(n) for n in ways.get(ref, {}).get('n', []) if n in nodes]
        if ref not in relations: return []
        seen = seen if seen is not None else set()
        if ref in seen: return []
        seen.add(ref)
        return [p for child in members(relations[ref]) for p in coords(child, seen)]
    def mode(t):
        if t.get('station') in ('subway', 'light_rail') or t.get('subway') == 'yes': return 'u'
        if t.get('station') == 's_bahn' or t.get('s-bahn') == 'yes': return 's'
        if t.get('station') == 'monorail' or t.get('monorail') == 'yes': return 'h'
    route_info = collections.defaultdict(lambda: collections.defaultdict(set))
    for r in relations.values():
        t = r.get('t', {}); ref = t.get('ref', '')
        kind = 'u' if t.get('route') in ('subway', 'light_rail', 'tram') and ref.startswith('U') else 's' if t.get('route') == 'train' and ref.startswith('S') and ref[1:2].isdigit() else 'h' if t.get('route') == 'monorail' else None
        if kind:
            for key in members(r): route_info[key][kind].add(ref)
    records, source_ids, claimed = {}, {}, set()
    def tag_values(tags, keys, primary=''):
        out = []
        for tag in keys:
            for value in tags.get(tag, '').split(';'):
                value = value.strip()
                if value and value.casefold() != primary.casefold() and value not in out: out.append(value)
        return out
    def add(key, kind, tags, keys, lines):
        points = coords(key)
        if not points: return
        p = tuple(sum(q[i] for q in points) / len(points) for i in (0, 1))
        if not bounds.contains(Point(p)): return
        sid = f'{key[0]}/{key[1]}:{kind}'
        x, y = transform(p)
        name = tags.get('name', '')
        records[sid] = dict(id=sid, name=name, aliases=tag_values(tags, ('alt_name', 'official_name', 'short_name', 'loc_name', 'old_name'), name), type=kind, x=x, y=y, lines=sorted(lines), wheelchair=tags.get('wheelchair', ''))
        source_ids[sid] = (keys, tags, p)
        claimed.update((k, kind) for k in keys)
    multi_station_areas = []
    for rid, r in sorted(relations.items()):
        t = r.get('t', {})
        if t.get('public_transport') != 'stop_area': continue
        keys = members(r); kinds = set()
        for key in keys:
            kinds.update(route_info[key])
            if mode(features.get(key, {})): kinds.add(mode(features[key]))
            if features.get(key, {}).get('railway') == 'subway_entrance': kinds.add('u')
        if mode(t): kinds.add(mode(t))
        for kind in sorted(kinds):
            station_keys = sorted(k for k in keys if features.get(k, {}).get('railway') in ('station', 'halt') and (mode(features[k]) == kind or (kind == 's' and mode(features[k]) is None)))
            if len(station_keys) > 1:
                # The stop area is the unambiguous identity when several station features share it.
                multi_station_areas.append((rid, kind, station_keys))
                key = ('relation', str(rid))
            else: key = station_keys[0] if station_keys else ('relation', str(rid))
            tags = dict(t); tags.update(features.get(key, {}))
            lines = set().union(*(route_info[k].get(kind, set()) for k in keys))
            add(key, kind, tags, keys | {('relation', str(rid))}, lines)
    for key, t in sorted(features.items()):
        if t.get('railway') not in ('station', 'halt') and t.get('public_transport') != 'station': continue
        kinds = set(route_info[key])
        if mode(t): kinds.add(mode(t))
        for kind in sorted(kinds):
            if (key, kind) not in claimed: add(key, kind, t, {key}, route_info[key].get(kind, set()))
    entrances = []; conflicts = []
    for key, t in sorted(features.items()):
        if key[0] not in ('node', 'way'): continue
        if t.get('railway') not in ('subway_entrance', 'train_station_entrance'): continue
        points = coords(key)
        if not points: continue
        p = tuple(sum(q[i] for q in points) / len(points) for i in (0, 1))
        if not bounds.contains(Point(p)): continue
        kind = 'u' if t['railway'] == 'subway_entrance' else 's'
        candidates = {sid for sid, (keys, tags, _) in source_ids.items() if key in keys and records[sid]['type'] == kind}
        explicit = any(r.get('t', {}).get('public_transport') == 'stop_area' and key in members(r) for r in relations.values())
        # Only interpret dedicated station references, never an entrance's own ref.
        for tag in ('station', 'station:ref', 'ref:station'):
            if t.get(tag) and not (tag == 'station' and t[tag] in ('subway', 'light_rail', 's_bahn')):
                explicit = True
                for sid, (keys, tags, _) in source_ids.items():
                    if records[sid]['type'] == kind and (t[tag] in (tags.get('ref'), tags.get('ref:IFOPT'), tags.get('ref:station')) or any(t[tag] in (k[1], '/'.join(k)) for k in keys)):
                        candidates.add(sid)
        method = 'osm' if explicit else None
        if not explicit:
            nearby = sorted((math.dist(p, q), sid) for sid, (_, _, q) in source_ids.items() if records[sid]['type'] == kind)
            # Real metres: max 180m; require the next station to be 75m farther away.
            if nearby and nearby[0][0] <= 180 and (len(nearby) == 1 or nearby[1][0] - nearby[0][0] >= 75):
                candidates = {nearby[0][1]}; method = 'distance'
        if len(candidates) > 1: conflicts.append(('/'.join(key), sorted(candidates)))
        x, y = transform(p)
        entrances.append(dict(id='/'.join(key), stationId=next(iter(candidates)) if len(candidates) == 1 else None, type=kind, x=x, y=y, link=method, wheelchair=t.get('wheelchair', '')))
    duplicates = collections.defaultdict(list)
    for sid, r in records.items():
        if r['name']: duplicates[(r['type'], r['name'].casefold())].append(sid)
    print('stations', len(records), 'U-Bahn', sum(r['type'] == 'u' for r in records.values()), 'S-Bahn', sum(r['type'] == 's' for r in records.values()), 'H-Bahn', sum(r['type'] == 'h' for r in records.values()))
    print('station validation', json.dumps(dict(unnamed=[s for s, r in records.items() if not r['name']], unlinked=[e['id'] for e in entrances if e['stationId'] is None], duplicates=[ids for ids in duplicates.values() if len(ids) > 1], multiple=conflicts, multiStationAreas=multi_station_areas), ensure_ascii=False))
    return list(records.values()), entrances

stations, station_entrances = build_stations(N, W, R, xy, g, FULL)
# The checked-in center extract predates the expanded Dortmund map. Keep these
# campus stops in a small OSM-ID keyed supplement so full-city rebuilds retain
# the current S-Bahn/H-Bahn coverage even when the source extract is narrower.
campus_transit_path = os.path.join(HERE, 'data', 'campus_transit.json')
if os.path.exists(campus_transit_path):
    with open(campus_transit_path, encoding='utf-8') as f: campus_transit = json.load(f)
    station_ids = {s['id'] for s in stations}
    for stop in campus_transit:
        sid = f"node/{stop['osm_id']}:{stop['type']}"
        p = ((stop['lon'] - 7.4635) * math.cos(math.radians(51.5140)) * 111320.0,
             -(stop['lat'] - 51.5140) * 110540.0)
        x, y = g(p)
        if FULL.contains(Point(p)):
            if sid not in station_ids:
                stations.append(dict(id=sid, name=stop['name'], aliases=[], type=stop['type'], x=x, y=y, lines=stop['lines'], wheelchair=stop.get('wheelchair', '')))
            station_ids.add(sid)
            entrance_id = f"access/{stop['osm_id']}"
            if not any(e['id'] == entrance_id for e in station_entrances):
                access_p = ((stop.get('access_lon', stop['lon']) - 7.4635) * math.cos(math.radians(51.5140)) * 111320.0,
                            -(stop.get('access_lat', stop['lat']) - 51.5140) * 110540.0)
                ax, ay = g(access_p)
                station_entrances.append(dict(id=entrance_id, stationId=sid, type=stop['type'], x=ax, y=ay, link='station', wheelchair=stop.get('wheelchair', '')))
    print('campus transit additions', len(campus_transit), 'included', len(station_ids))

# ---------- things on the street ----------
def tg(n): return N[n][2] if len(N[n]) > 2 else {}
trees, benches, stops, lamps, founts, ents, pois = [], [], [], [], [], [], []
# house numbers, for the address search: from building outlines and from address points
addrs = []
for k, w in W.items():
    t = w.get('t', {})
    if t.get('addr:street') and t.get('addr:housenumber'):
        p = wpts(w)
        if len(p) >= 3:
            c = (sum(q[0] for q in p) / len(p), sum(q[1] for q in p) / len(p))
            if FULL.contains(Point(c)): addrs.append((c, t['addr:street'], t['addr:housenumber']))
for nid, n in N.items():
    if len(n) < 3: continue
    t = n[2]; p = xy(nid)
    if not FULL.contains(Point(p)): continue
    if t.get('natural') == 'tree': trees.append(p)
    if t.get('amenity') == 'bench': benches.append((p, math.radians(num(t.get('direction'), 0) or 0)))
    if t.get('highway') == 'bus_stop' or t.get('railway') == 'tram_stop' or (t.get('public_transport') == 'platform' and t.get('bus') == 'yes'): stops.append((p, 1 if t.get('railway') == 'tram_stop' or t.get('tram') == 'yes' else 0, t.get('name', '')))
    if t.get('highway') == 'street_lamp': lamps.append(p)
    if t.get('amenity') == 'fountain': founts.append(p)
    if t.get('railway') == 'subway_entrance' or (t.get('railway') == 'train_station_entrance'): ents.append(p)
    k = t.get('shop') or (t.get('amenity') if t.get('amenity') in ('restaurant', 'cafe', 'fast_food', 'bar', 'pub', 'nightclub', 'bank', 'pharmacy', 'police', 'hospital', 'cinema', 'theatre', 'ice_cream', 'fuel') else None)
    if k: pois.append((p, k, t.get('name', '')))
    if t.get('addr:street') and t.get('addr:housenumber'): addrs.append((p, t['addr:street'], t['addr:housenumber']))
for w in W.values():
    t = w['t']
    if t.get('natural') == 'tree_row':
        ls = LineString(wpts(w)) if len(wpts(w)) >= 2 else None
        if ls is not None:
            for d in np.arange(4, ls.length, 9): q = ls.interpolate(d); trees.append((q.x, q.y))
for kd, p, k in areas:
    if kd == 'wood':
        minx, miny, maxx, maxy = p.bounds
        for x in np.arange(minx + 4, maxx, 9):
            for y in np.arange(miny + 4, maxy, 9):
                q = Point(x + (hash((x, y)) % 5 - 2), y + (hash((y, x)) % 5 - 2))
                if p.contains(q): trees.append((q.x, q.y))
# lamps every 32 m along streets, on the pavement edge
bld_union = unary_union([b[2] for b in blds_raw if not b[3]])
for e in edges:
    if e['cls'] >= 5: continue
    ls = LineString(e['pts'])
    for d in np.arange(12, ls.length - 6, 32):
        q = ls.interpolate(d); q2 = ls.interpolate(min(d + 1, ls.length)); dx, dy = q2.x - q.x, q2.y - q.y; L = math.hypot(dx, dy) or 1
        off = e['w'] / 2 + .7; side = 1 if int(d / 32) % 2 or e['ow'] else -1
        p = (q.x - dy / L * off * side, q.y + dx / L * off * side)
        if not bld_union.contains(Point(p)) and FULL.contains(Point(p)): lamps.append(p)
print('trees', len(trees), 'benches', len(benches), 'stops', len(stops), 'lamps', len(lamps), 'fountains', len(founts), 'entrances', len(ents), 'pois', len(pois))
# traffic light groups: signal nodes on streets within 28 m belong to one junction
sig_nodes = [n for k in car_ways for n in W[k]['n'] if n in N and (tg(n).get('highway') == 'traffic_signals' or tg(n).get('crossing') == 'traffic_signals')]
sig_nodes = list(dict.fromkeys(sig_nodes))
par = {n: n for n in sig_nodes}
def fd(a):
    while par[a] != a: par[a] = par[par[a]]; a = par[a]
    return a
sp = [(n, xy(n)) for n in sig_nodes]
for i in range(len(sp)):
    for j in range(i + 1, len(sp)):
        if math.dist(sp[i][1], sp[j][1]) < 28: par[fd(sp[i][0])] = fd(sp[j][0])
groups = collections.defaultdict(list)
for n in sig_nodes: groups[fd(n)].append(n)
ctrl_of = {}; ctrls = []
for gi, (root, ns) in enumerate(groups.items()):
    # main axis from the directions of the streets through the group (doubled angles average)
    sx = sy = 0
    for e in edges:
        if e['cls'] >= 5: continue
        for i_, nid in enumerate(e['ids']):
            if nid in ns:
                a = e['pts'][max(0, i_ - 1)]; b = e['pts'][min(len(e['pts']) - 1, i_ + 1)]
                ang = math.atan2(b[1] - a[1], b[0] - a[0]) * 2; wgt = e['lf'] + e['lb']; sx += math.cos(ang) * wgt; sy += math.sin(ang) * wgt
    axis = math.atan2(sy, sx) / 2
    cx = sum(xy(n)[0] for n in ns) / len(ns); cy = sum(xy(n)[1] for n in ns) / len(ns)
    for n in ns: ctrl_of[n] = len(ctrls)
    ctrls.append((cx, cy, axis))
print('signal nodes', len(sig_nodes), 'junction light groups', len(ctrls))

# ---------- parked cars: along kerbs where streets allow it, and in surface car parks ----------
from shapely.affinity import rotate as _rot, translate as _tr
_carbox = box(-2.25, -0.95, 2.25, 0.95)
def car_rect(p, a): return _tr(_rot(_carbox, a, origin=(0, 0), use_radians=True), p[0], p[1])
_road_prep = shapely.prepared.prep(road_union.buffer(-0.15)); _bld_prep = shapely.prepared.prep(bld_union.buffer(0.3))
pspots = []; nk = 0; nl = 0
for e in edges:
    pk = e.get('park') or {}
    if e['cls'] > 4 or len(e['pts']) < 2: continue
    ls = LineString(e['pts']); L = ls.length
    if L < 24: continue
    for side, sgn in (('left', -1), ('right', 1)):
        o = pk.get(side)
        if not o: continue
        step, ang, off = (6.2, 0, e['w'] / 2 + 1.0) if o == 'parallel' else (3.4, .78, e['w'] / 2 + 1.7) if o == 'diagonal' else (2.7, 1.5708, e['w'] / 2 + 2.4)
        d = 11.0
        while d < L - 11:
            p0 = ls.interpolate(d); p1 = ls.interpolate(min(L, d + .5)); hx, hy = p1.x - p0.x, p1.y - p0.y; hl = math.hypot(hx, hy) or 1; hx /= hl; hy /= hl
            px, py = p0.x - hy * off * sgn, p0.y + hx * off * sgn
            head = math.atan2(hy, hx)
            if sgn < 0 and not e['ow']: head += math.pi          # left side of a two-way street faces the other way
            a = head + ang * sgn if o != 'parallel' else head
            r = car_rect((px, py), a)
            if FULL.contains(r) and not _road_prep.intersects(r) and not _bld_prep.intersects(r):
                pspots.append([*g((px, py)), round(math.atan2(math.sin(a), math.cos(a)), 3)]); nk += 1
            d += step
for p in park_polys:
    p = p.intersection(FULL)
    if p.is_empty or p.area < 120: continue
    mr = p.minimum_rotated_rectangle; cs = list(mr.exterior.coords)
    e1 = (cs[1][0] - cs[0][0], cs[1][1] - cs[0][1]); e2 = (cs[2][0] - cs[1][0], cs[2][1] - cs[1][1])
    if math.hypot(*e1) < math.hypot(*e2): e1, e2 = e2, e1
    l1 = math.hypot(*e1); l2 = math.hypot(*e2); u = (e1[0] / l1, e1[1] / l1); v = (-u[1], u[0]); c0 = mr.centroid
    pp = shapely.prepared.prep(p.buffer(-0.2))
    # rows across the short side: car, car, aisle, repeated
    pattern = []; t_ = -l2 / 2 + 2.5
    while t_ < l2 / 2 - 2.4: pattern.append(t_); pattern.append(t_ + 5.0); t_ += 16.0
    for ki, tv in enumerate(pattern):
        su = -l1 / 2 + 1.4
        while su < l1 / 2 - 1.3:
            px, py = c0.x + u[0] * su + v[0] * tv, c0.y + u[1] * su + v[1] * tv
            a = math.atan2(v[1], v[0]) + (math.pi if ki % 2 == 0 else 0)
            r = car_rect((px, py), a)
            if pp.contains(r) and not _bld_prep.intersects(r): pspots.append([*g((px, py)), round(math.atan2(math.sin(a), math.cos(a)), 3)]); nl += 1
            su += 2.6
print('parking spots: kerbside', nk, 'car parks', nl)

# ---------- write the game data ----------
import random
random.seed(7)
EMB_H = 6.0
emb_test = shapely.prepared.prep(emb_u) if emb_u is not None else None
def r1(v): return round(v, 1)
bout = []; nroof = collections.Counter(); nstyle = collections.Counter()
for idx, (k, t, poly, is_part) in enumerate(blds_raw):
    poly = poly.intersection(FULL)
    for pc in polys_of(poly):
        pc = pc.simplify(0.25, preserve_topology=True)
        if pc.area < (6 if is_part else 10) or not pc.is_valid: continue
        pc = shapely.geometry.polygon.orient(pc, 1.0)
        minh, eave, rh, rt = fix_heights(t, pc)
        kind = t.get('building') or t.get('building:part')
        rr = random.random(); st = style_of(t, eave, rr); nstyle[st] += 1
        wc = colour(t.get('building:colour'), random.choice(PAL[st]))
        rc = colour(t.get('roof:colour'), None) or ('#5f8f7a' if (t.get('roof:material') == 'copper') else ('#4c4f55' if rr < .55 else '#7d4a3a' if rr < .8 else '#5a4a42') if rt else random.choice(['#6f6c68', '#7d7973', '#66645f', '#85817a']))
        flags = 0
        oi = None
        if not is_part:
            render = True
            for i_, b in enumerate(outl):
                if b[0] == k: oi = i_; break
            if oi is not None and oi in skip_render: render = False
            flags |= (1 if render else 0) | (2 if kind not in ('roof', 'carport') else 0)
        else: flags |= 1 | (2 if minh < 2 else 0)
        if kind in ('roof', 'carport'): flags |= 4
        lift = 0
        if emb_test is not None and emb_test.contains(pc.representative_point()) and (kind in ('roof', 'yes', 'shed', 'service', 'train_station') and pc.area < 2500): lift = EMB_H
        # roof geometry
        ring = list(pc.exterior.coords)[:-1]; holes = [list(i.coords)[:-1] for i in pc.interiors]
        tops = None; rtris = []
        if rt and rh > .3 and not holes and len(ring) <= 40:
            rp = roof_parts(pc, rt, rh, t.get('roof:orientation') == 'across')
            if rp is not None:
                pieces, f, lines = rp
                ring = densify_ring(ring, lines) if lines else ring
                tops = [f(p) for p in ring]
                for pcs in pieces:
                    tri = tri_poly(pcs)
                    for p in tri: rtris.extend([*g(p), r1((eave + lift + f(p)) * HK)])
                nroof[rt] += 1
        rec = [st, hexint(wc), hexint(rc), r1((minh + lift) * HK), r1((eave + lift) * HK), rt if rtris else 0, flags, name_id(t.get('name', '')), gring(ring),
               [r1(v * HK) for v in tops] if tops else 0, [gring(h) for h in holes] if holes else 0, rtris if rtris else 0]
        bout.append(rec)
print('buildings written', len(bout), 'styles', dict(nstyle), 'pitched roofs', dict(nroof))

def poly_out(p): return [gring(list(p.exterior.coords)[:-1])] + [gring(list(i.coords)[:-1]) for i in p.interiors]
surf = [poly_out(p.simplify(0.2, preserve_topology=True)) for p in polys_of(road_union) if p.area > 2]
low = [poly_out(p.simplify(0.2, preserve_topology=True)) for p in polys_of(low_union) if p.area > 2]
aout = [[kd] + poly_out(p.simplify(0.3, preserve_topology=True)) for kd, p0, k in areas if kd != 'rail' for p in polys_of(p0.intersection(FULL).difference(low_union).buffer(0)) if p.area > 4]
rail_areas = [poly_out(p) for kd, p0, k in areas if kd == 'rail' for p in polys_of(p0.intersection(FULL)) if p.area > 4]
# ground at kerb height: pavements (near carriageways and along footways) and yards (the rest)
_pave = FULL.difference(low_union)
_walkbuf = unary_union([LineString(e[5]).buffer(max(e[3], 2.0) / 2 + 0.6, cap_style=2) for e in pe if e[2] in (0, 1, 2, 3, 5)])
_side = unary_union([low_union.buffer(5.0, resolution=4), _walkbuf]).intersection(_pave).buffer(0)
_yard = _pave.difference(_side).buffer(0)
pave = [poly_out(p.simplify(0.25, preserve_topology=True)) for p in polys_of(_side) if p.area > 1]
yard = [poly_out(p.simplify(0.4, preserve_topology=True)) for p in polys_of(_yard) if p.area > 2]
print('pavement pieces', len(pave), 'yards', len(yard), 'pave verts', sum(len(r) // 2 for p in pave for r in p), 'yard verts', sum(len(r) // 2 for p in yard for r in p))
# nodes and edges with indices
rnode_idx = {}; rnodes = []
def rn(nid):
    if nid not in rnode_idx:
        rnode_idx[nid] = len(rnodes); x, y = g(xy(nid)); rnodes.append([x, y, ctrl_of.get(nid, -1)])
    return rnode_idx[nid]
rout = []
for e in edges:
    a = rn(e['a']); b = rn(e['b'])
    sigs = [[i_, ctrl_of[n]] for i_, n in enumerate(e['ids']) if n in ctrl_of]
    svc = 1 if e['svc'] in ('parking_aisle', 'driveway', 'drive-through') else 0
    rout.append([a, b, e['cls'], e['lf'], e['lb'], r1(e['w'] * K), name_id(e['name']), (1 if e['ow'] else 0) | (2 if svc else 0), gring(e['pts']), sigs])
wnode_idx = {}; wnodes = []
def wn(nid):
    if nid not in wnode_idx: wnode_idx[nid] = len(wnodes); x, y = g(pn[nid]); wnodes.append([x, y])
    return wnode_idx[nid]
# crossings with lights: link them to the nearest light group
cg = [(g((c[0], c[1])), i_) for i_, c in enumerate(ctrls)]
wout = []
for e in pe:
    a = wn(e[0]); b = wn(e[1]); ctrl = -1
    if e[2] == 2:
        mid = LineString(e[5]).interpolate(.5, normalized=True); gm = g((mid.x, mid.y)); best = 30 * K
        for (cx, cy), i_ in cg:
            d = math.dist(gm, (cx, cy))
            if d < best: best = d; ctrl = i_
        if not e[4] and best > 18 * K: ctrl = -1
    wout.append([a, b, e[2], r1(e[3] * K), ctrl, gring(e[5])])
# (the old ground mask is gone: the game never used it)
px0, py0 = g((PLAY[0], PLAY[1])); px1, py1 = g((PLAY[2], PLAY[3]))
OUT = dict(K=K, HK=HK, UPM=UPM, X0=X0, Y0=Y0, WX=round(XW * K), WY=round(YH * K), PLAY=[px0, py0, px1, py1], EMB=r1(EMB_H * HK), names=names,
           rn=rnodes, roads=rout, surf=surf, low=low, pave=pave, yard=yard, pspots=[v for s in pspots for v in s], wn=wnodes, walk=wout, blds=bout, areas=aout, rail=rail_areas,
           emb=[poly_out(p) for p in polys_of(emb_solid)] if emb_solid is not None else [], deck=[poly_out(p) for p in polys_of(emb_deck)] if emb_deck is not None else [],
           railLines=[gring(wpts(w)) for w in W.values() if w['t'].get('railway') in ('rail', 'light_rail', 'tram') and not w['t'].get('tunnel') and num(w['t'].get('layer'), 0) >= 0 and len(wpts(w)) >= 2],
           trees=[v for p in trees for v in g(p)], benches=[v for p, a in benches for v in (*g(p), round(a, 2))],
           stops=[[*g(p), k, name_id(nm)] for p, k, nm in stops], lamps=[v for p in lamps for v in g(p)], founts=[v for p in founts for v in g(p)],
           stations=stations, stationEntrances=station_entrances,
           ents=[v for p in ents for v in g(p)] + [v for e in station_entrances if e['id'].startswith('way/') for v in (e['x'], e['y'])], pois=[[*g(p), k, name_id(nm)] for p, k, nm in pois],
           addr=[[*g(p), name_id(s), h] for p, s, h in sorted(set(addrs), key=lambda a: (a[1], a[2]))],
           ctrls=[[*g((c[0], c[1])), round(c[2], 3)] for c in ctrls], credit='Map data (c) OpenStreetMap contributors, ODbL')
from fix_trees import fix as fix_trees   # street trees out of the driving lanes (see fix_trees.py)
fix_trees(OUT)
from link_stations import fix as link_stations   # names, entrances and signs for every station (see link_stations.py)
link_stations(OUT)
from tile_ground import fix as tile_ground   # the ground cut into streaming squares (see tile_ground.py)
tile_ground(OUT)
s = json.dumps(OUT, separators=(',', ':'))
open(os.environ.get('DORT_OUT', os.path.join(HERE, '..', '..', 'assets', 'city.json')), 'w').write(s)   # plain JSON: the game fetches it (js/city.js)
print('city.json bytes', len(s))
