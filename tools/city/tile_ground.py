# Port Solana: cuts the ground into the squares the game streams in.
# The game builds the city in squares of 2400 units (about 250 m) around the camera. A shape used to be filed under the square of
# its first corner, but the street network is ONE shape 6.5 km across: its asphalt only showed near that one corner, and
# everywhere else the streets looked like paving stones. The same went for big lawns, courtyards and pavements.
#   surf  = the driving surface cut into squares, only for drawing (low stays whole: the game uses it to know where the road is)
#   pave, yard, areas, rail = cut in place where a shape reaches over more than one square
# build_city.py runs it at the end. To fix an existing map without rebuilding it:
#   python3 tools/city/tile_ground.py assets/city.json
import json, sys
from shapely.geometry import Polygon, box
from shapely.prepared import prep
from shapely import make_valid

TILE = 2400         # keep in step with TILE in js/gfx.js


def polys(g):
    if g.is_empty: return []
    if g.geom_type == 'Polygon': return [g]
    return [p for q in getattr(g, 'geoms', []) for p in polys(q)]


def cut(rings):
    """One shape (outer ring, holes) as shapes that each lie inside one square."""
    xs, ys = rings[0][::2], rings[0][1::2]
    i0, i1, j0, j1 = int(min(xs) // TILE), int(max(xs) // TILE), int(min(ys) // TILE), int(max(ys) // TILE)
    if i0 == i1 and j0 == j1:
        return [rings]
    pts = lambda r: list(zip(r[::2], r[1::2]))
    shape = Polygon(pts(rings[0]), [pts(h) for h in rings[1:]])
    if not shape.is_valid: shape = make_valid(shape)
    out = []

    def quarter(g, i0, i1, j0, j1):   # halving the box again and again keeps the big shape fast to cut
        for p in polys(g):
            if i0 == i1 and j0 == j1:
                if p.area > 1:
                    out.append([[round(v, 1) for q in list(r.coords)[:-1] for v in q] for r in [p.exterior, *p.interiors]])
                continue
            x0, y0, x1, y1 = p.bounds
            if i1 - i0 >= j1 - j0:
                m = (i0 + i1) // 2; X = (m + 1) * TILE
                quarter(p if x1 <= X else p.intersection(box(x0 - 1, y0 - 1, X, y1 + 1)), i0, m, j0, j1) if x0 < X else None
                quarter(p if x0 >= X else p.intersection(box(X, y0 - 1, x1 + 1, y1 + 1)), m + 1, i1, j0, j1) if x1 > X else None
            else:
                m = (j0 + j1) // 2; Y = (m + 1) * TILE
                quarter(p if y1 <= Y else p.intersection(box(x0 - 1, y0 - 1, x1 + 1, Y)), i0, i1, j0, m) if y0 < Y else None
                quarter(p if y0 >= Y else p.intersection(box(x0 - 1, Y, x1 + 1, y1 + 1)), i0, i1, m + 1, j1) if y1 > Y else None
    quarter(shape, i0, i1, j0, j1)
    return out


def fix(OUT, log=print):
    n = lambda k: len(OUT[k])
    before = {k: n(k) for k in ('pave', 'yard', 'areas', 'rail')}
    OUT['surf'] = [q for p in OUT['low'] for q in cut(p)]
    for k in ('pave', 'yard', 'rail'):
        OUT[k] = [q for p in OUT[k] for q in cut(p)]
    OUT['areas'] = [[a[0], *q] for a in OUT['areas'] for q in cut(a[1:])]
    log('ground squares: surf', n('low'), '->', n('surf'), *(f'{k} {before[k]} -> {n(k)}' for k in before))
    return OUT


if __name__ == '__main__':
    path = sys.argv[1]
    with open(path, encoding='utf-8') as f:
        data = json.load(f)
    fix(data)
    with open(path, 'w', encoding='utf-8') as f:
        f.write(json.dumps(data, separators=(',', ':'), ensure_ascii=False))
