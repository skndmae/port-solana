# Port Solana, wall colours, step 1 of 4: downloads the squares of the 3D photo model that cover the map.
# Source: 3D-Mesh, Geobasis NRW (www.opengeodata.nrw.de), Datenlizenz Deutschland - Zero - Version 2.0.
#   python3 1_fetch.py <work folder> [min east, min north, max east, max north]
# The model comes as two files of 117 and 154 GB. They are zip archives, so this reads only the parts it needs: the tree of squares, the
# places of the wanted ones in the index, then those squares at about 0.35 m per picture point. About 600 MB for today's map.
# One connection, one request at a time, with pauses: the server stops answering when it is asked for many small pieces at once.
import gzip, http.client, json, os, struct, sys, time, zlib

HOST, PATH = 'www.opengeodata.nrw.de', '/produkte/geobasis/lusat/akt/3dmesh/3dmesh/'
FILES = {'Mesh_DO1445T3': 15, 'Mesh_DO1445T4': 17}          # file: level of the tree whose squares are about 450 m wide
W = sys.argv[1]; BB = tuple(map(float, sys.argv[2:6])) or (389100, 5704100, 395900, 5710500); os.makedirs(W + '/tiles', exist_ok=True)
con = http.client.HTTPSConnection(HOST, timeout=60); total = 0


def rng(f, a, b, pause=.2):
    global con, total
    for k in range(4):
        try:
            con.request('GET', PATH + f + '_nw_2025.slpk', headers={'Range': f'bytes={a}-{b}'}); r = con.getresponse(); d = r.read()
            if r.status != 206 or len(d) != b - a + 1: raise OSError(f'answer {r.status}, {len(d)} bytes')
            total += len(d); time.sleep(pause); return d
        except Exception as e: print('waiting:', repr(e)[:90], flush=True); con.close(); time.sleep(30 * (k + 1)); con = http.client.HTTPSConnection(HOST, timeout=60)
    raise SystemExit('The server does not answer. Try again later, finished squares are kept.')


def size(f):
    con.request('HEAD', PATH + f + '_nw_2025.slpk'); r = con.getresponse(); r.read(); return int(r.getheader('Content-Length'))


def entries(b):
    """The entries of a zip index: name -> (method, packed size, real size, place in the file)."""
    k = 0; out = {}
    while k + 46 <= len(b) and b[k:k + 4] == b'PK\x01\x02':
        m, = struct.unpack('<H', b[k + 10:k + 12]); cs, us, nl, xl, cl = struct.unpack('<IIHHH', b[k + 20:k + 34]); lo, = struct.unpack('<I', b[k + 42:k + 46])
        if k + 46 + nl + xl + cl > len(b): break
        x = b[k + 46 + nl:k + 46 + nl + xl]; q = 0
        while q + 4 <= len(x):
            t, l = struct.unpack('<HH', x[q:q + 4])
            if t == 1:
                v = list(struct.unpack('<%dQ' % (l // 8), x[q + 4:q + 4 + l // 8 * 8]))
                if us == 0xffffffff: us = v.pop(0)
                if cs == 0xffffffff: cs = v.pop(0)
                if lo == 0xffffffff: lo = v.pop(0)
            q += 4 + l
        out[b[k + 46:k + 46 + nl].decode('utf-8', 'replace')] = (m, cs, us, lo); k += 46 + nl + xl + cl
    return out


def index_part(b):
    k = b.find(b'PK\x01\x02')
    while k >= 0:
        E = entries(b[k:])
        if len(E) > 20: return E
        k = b.find(b'PK\x01\x02', k + 1)
    return {}


def unpack(d, m, cs):
    nl, xl = struct.unpack('<HH', d[26:30]); d = d[30 + nl + xl:30 + nl + xl + cs]; return zlib.decompress(d, -15) if m == 8 else d


def flat(o):
    """The outline on the map of a turned box."""
    c, h, (x, y, z, w) = o['center'], o['halfSize'], o['quaternion']; e = [0, 0]
    for i in range(3):
        a, b, d = [h[i] if j == i else 0 for j in range(3)]; tx, ty, tz = 2 * (y * d - z * b), 2 * (z * a - x * d), 2 * (x * b - y * a)
        e[0] += abs(a + w * tx + y * tz - z * ty); e[1] += abs(b + w * ty + z * tx - x * tz)
    return c[0] - e[0], c[1] - e[1], c[0] + e[0], c[1] + e[1]


tiles = {}
for f, depth in FILES.items():
    n = size(f); e = rng(f, n - 400, n - 1); i = e.rfind(b'PK\x06\x06'); cnt, isize, ioff = struct.unpack('<QQQ', e[i + 32:i + 56])
    # the tree, all in one piece near the end of the file
    pg = {int(k.split('/')[1].split('.')[0]): v for k, v in index_part(rng(f, ioff + isize - 900000, ioff + isize - 1)).items() if k.startswith('nodepages/')}
    a = min(v[3] for v in pg.values()); b = max(v[3] + v[1] + 200 for v in pg.values()); store = f'{W}/{f}.pages'
    if not (os.path.exists(store) and os.path.getsize(store) == b - a + 1):
        with open(store + '.p', 'wb') as o:
            for s in range(a, b + 1, 16_000_000): o.write(rng(f, s, min(b, s + 16_000_000 - 1)))
        os.rename(store + '.p', store)
    with open(store, 'rb') as o: D = o.read()
    cache = {}
    def node(i):
        p = i // 64
        if p not in cache: m, cs, us, lo = pg[p]; cache[p] = json.loads(gzip.decompress(unpack(D[lo - a:lo - a + cs + 400], m, cs)))['nodes']
        return cache[p][i % 64]
    level = [0]
    for d in range(depth + 1):
        here = [q for q in map(node, level) if (lambda b: b[2] > BB[0] and b[0] < BB[2] and b[3] > BB[1] and b[1] < BB[3])(flat(q['obb']))]; level = [c for q in here for c in q.get('children') or []]
    want = {}
    for q in here:
        g = (q.get('mesh') or {}).get('geometry') or {}
        if g.get('resource') is not None and (q['mesh'].get('material') or {}).get('resource') is not None: want[g['resource']] = q['obb']['center']
    # their places in the index, which is roughly in the order of the numbers
    B = 400000; blocks = {}; got = {}
    def look(k):
        if k not in blocks:
            E = index_part(rng(f, ioff + k * B, ioff + min(isize, (k + 1) * B + 300) - 1)); blocks[k] = sorted(int(x.split('/')[1]) for x in E if x.startswith('nodes/'))
            for x, v in E.items():
                p = x.split('/')
                if p[0] == 'nodes' and int(p[1]) in want: got.setdefault(int(p[1]), {})['/'.join(p[2:])] = v
        return blocks[k]
    full = lambda r: {'geometries/0.bin.gz', 'textures/0.jpg'} <= set(got.get(r, ()))
    for r in sorted(want):
        lo, hi = 0, (isize - 1) // B
        while lo <= hi and not full(r):
            m = (lo + hi) // 2; E = look(m)
            if not E or r < E[len(E) // 2]: hi = m - 1
            else: lo = m + 1
        for k in range(max(0, lo - 2), min((isize - 1) // B, lo + 2) + 1):
            if not full(r): look(k)
    print(f, 'squares over the map', len(want), 'found', sum(map(full, want)), 'read so far', round(total / 1e6), 'MB', flush=True)
    for r in sorted(filter(full, want), key=lambda r: got[r]['geometries/0.bin.gz'][3]):
        tiles[f'{f[-2:]}_{r}'] = want[r]
        for nm, ext in (('geometries/0.bin.gz', 'bin'), ('textures/0.jpg', 'jpg')):
            o = f'{W}/tiles/{f[-2:]}_{r}.{ext}'
            if os.path.exists(o): continue
            m, cs, us, lo = got[r][nm]; d = unpack(rng(f, lo, lo + cs + 430, .12), m, cs)
            with open(o + '.p', 'wb') as h: h.write(gzip.decompress(d) if ext == 'bin' else d)
            os.rename(o + '.p', o)
with open(W + '/tiles.json', 'w') as o: json.dump(tiles, o)
print('done,', len(tiles), 'squares,', round(total / 1e6), 'MB read')
