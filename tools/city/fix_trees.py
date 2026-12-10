# Port Solana: keeps street trees out of the driving lanes.
# OpenStreetMap often puts street trees in the parking strip right at the edge of the road, and the game draws
# roads a little wide, so some trunks end up inside a lane and cars clip them. This moves every tree that sits
# inside a drivable road out to just past the kerb, drops trees it cannot place, and drops parking bays that
# would put a car through a trunk.
# build_city.py runs it at the end. To fix an existing map without rebuilding it:
#   python3 tools/city/fix_trees.py assets/city.json
import json, math, sys, collections

CELL = 200          # grid square size, game units
KERB_GAP = 8        # how far past the kerb a moved trunk stands, game units (about 0.8 m)
MAX_PUSH = 30       # trees that would have to move further than this are dropped


def fix(OUT, log=print):
    R, T, PS = OUT['roads'], OUT['trees'], OUT['pspots']
    grid = collections.defaultdict(list)
    for ri, r in enumerate(R):
        if r[2] > 4 or (r[7] & 2):
            continue                                   # drivable roads only, no service roads
        P, hw = r[8], r[5] / 2 + KERB_GAP + 4
        for i in range(0, len(P) - 2, 2):
            ax, ay, bx, by = P[i], P[i + 1], P[i + 2], P[i + 3]
            for cx in range(int((min(ax, bx) - hw) // CELL), int((max(ax, bx) + hw) // CELL) + 1):
                for cy in range(int((min(ay, by) - hw) // CELL), int((max(ay, by) + hw) // CELL) + 1):
                    grid[(cx, cy)].append((ri, i))

    def deepest(x, y):
        """How far the point sits inside the nearest carriageway (plus the kerb gap), and which way is out."""
        best = None
        for ri, i in grid.get((int(x // CELL), int(y // CELL)), ()):
            r = R[ri]; P = r[8]
            ax, ay, bx, by = P[i], P[i + 1], P[i + 2], P[i + 3]
            dx, dy = bx - ax, by - ay; l2 = dx * dx + dy * dy or 1.0
            t = max(0.0, min(1.0, ((x - ax) * dx + (y - ay) * dy) / l2))
            px, py = ax + dx * t, ay + dy * t
            d = math.hypot(x - px, y - py); need = r[5] / 2 + KERB_GAP
            if d >= need:
                continue
            if d > 1e-3:
                nx, ny = (x - px) / d, (y - py) / d
            else:                                      # right on the centre line: go to the right of the road
                l = math.sqrt(l2); nx, ny = -dy / l, dx / l
            if best is None or need - d > best[0]:
                best = (need - d, nx, ny)
        return best

    trees, moved, dropped = [], [], 0
    for k in range(0, len(T), 2):
        x0, y0 = T[k], T[k + 1]; x, y = x0, y0; ok = True
        for _ in range(4):
            w = deepest(x, y)
            if not w:
                break
            x += w[1] * (w[0] + .1); y += w[2] * (w[0] + .1)
        else:
            ok = deepest(x, y) is None
        if not ok or math.hypot(x - x0, y - y0) > MAX_PUSH:
            dropped += 1; continue
        if (x, y) != (x0, y0):
            x, y = round(x, 1), round(y, 1); moved.append((x, y))
        trees += [x, y]
    OUT['trees'] = trees

    # parking bays that would hold a car through a trunk
    tg = collections.defaultdict(list)
    for k in range(0, len(trees), 2):
        tg[(int(trees[k] // CELL), int(trees[k + 1] // CELL))].append((trees[k], trees[k + 1]))
    spots, gone = [], 0
    for k in range(0, len(PS), 3):
        sx, sy, a = PS[k], PS[k + 1], PS[k + 2]; ca, sa = math.cos(a), math.sin(a); hit = False
        gx, gy = int(sx // CELL), int(sy // CELL)
        for cx in (gx - 1, gx, gx + 1):
            for cy in (gy - 1, gy, gy + 1):
                for tx, ty in tg.get((cx, cy), ()):
                    ddx, ddy = tx - sx, ty - sy
                    if abs(ddx * ca + ddy * sa) < 25 and abs(-ddx * sa + ddy * ca) < 14:
                        hit = True; break
                if hit: break
            if hit: break
        if hit:
            gone += 1; continue
        spots += [sx, sy, a]
    OUT['pspots'] = spots
    log(f'trees: {len(moved)} moved out of the road, {dropped} dropped; parking bays dropped for trunks: {gone}')
    return OUT


if __name__ == '__main__':
    path = sys.argv[1] if len(sys.argv) > 1 else 'assets/city.json'
    with open(path) as f:
        OUT = json.load(f)
    fix(OUT)
    with open(path, 'w') as f:
        f.write(json.dumps(OUT, separators=(',', ':')))
    print('wrote', path)
