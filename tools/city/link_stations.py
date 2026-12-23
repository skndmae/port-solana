# Port Solana: makes sure every station on the map can really be used for fast travel.
# The checked-in OpenStreetMap extract only covers the city centre, so build_stations() in build_city.py cannot name the
# stations further out, and stops at street level have no "entrance" in the map data at all. This step
#   1. adds the outer stations from data/outer_transit.json (named after the bus and tram stops on top of them),
#   2. links the entrances that are drawn on the map but belong to no station yet (same rule as build_city.py:
#      nearest station within 180 m, and the next one at least 75 m further away),
#   3. gives stops without an entrance a sign beside the nearest footpath ("access" in data/outer_transit.json).
# build_city.py runs it at the end. To fix an existing map without rebuilding it:
#   python3 tools/city/link_stations.py assets/city.json
import json, math, os, sys

HERE = os.path.dirname(os.path.abspath(__file__))
SAME = 30           # an entrance this close to a linked one is the same entrance, game units (about 3 m)


def fix(OUT, log=print):
    K, S, E = OUT['K'], OUT['stations'], OUT['stationEntrances']
    with open(os.path.join(HERE, 'data', 'outer_transit.json'), encoding='utf-8') as f:
        extra = json.load(f)

    def g(lat, lon):
        return (round(((lon - 7.4635) * math.cos(math.radians(51.5140)) * 111320.0 - OUT['X0']) * K, 1),
                round((-(lat - 51.5140) * 110540.0 - OUT['Y0']) * K, 1))

    def on_map(p): return 0 < p[0] < OUT['WX'] and 0 < p[1] < OUT['WY']

    known = {(s['type'], s['name']) for s in S}
    added = 0
    for s in extra['stations']:
        p = g(s['lat'], s['lon'])
        if (s['type'], s['name']) in known or not on_map(p):
            continue
        S.append(dict(id=f"outer/{s['name']}:{s['type']}", name=s['name'], aliases=[], type=s['type'], x=p[0], y=p[1], lines=s['lines'], wheelchair=''))
        added += 1

    # drawn entrances without a station
    linked = [(e['x'], e['y']) for e in E if e['id'].split('/')[0] != 'access']
    names, left = 0, []
    for x, y in zip(OUT['ents'][::2], OUT['ents'][1::2]):
        if any(math.dist((x, y), q) < SAME for q in linked):
            continue
        near = sorted((math.dist((x, y), (s['x'], s['y'])) / K, s['id'], s['type']) for s in S)
        if near and near[0][0] <= 180 and (len(near) == 1 or near[1][0] - near[0][0] >= 75):
            E.append(dict(id=f'drawn/{round(x)}-{round(y)}', stationId=near[0][1], type=near[0][2], x=x, y=y, link='distance', wheelchair=''))
            linked.append((x, y)); names += 1
        else:
            left.append((round(x), round(y)))

    # stops at street level: a sign beside the footpath
    ids = {s['id']: s for s in S}
    signs = 0
    for a in extra['access']:
        s = ids.get(a['station'])
        if not s or any(e['stationId'] == s['id'] and not e['id'].startswith('access/') for e in E):
            continue
        x, y = g(a['lat'], a['lon'])
        old = next((e for e in E if e['stationId'] == s['id']), None)
        if old:
            old['x'], old['y'] = x, y
        else:
            E.append(dict(id='access/' + s['id'], stationId=s['id'], type=s['type'], x=x, y=y, link='station', wheelchair=s.get('wheelchair', '')))
        signs += 1

    bare = [s['name'] for s in S if not any(e['stationId'] == s['id'] for e in E)]
    log(f'stations: {added} added, {names} drawn entrances linked, {signs} street stops with a sign; without a way in: {bare or "none"}; entrances left alone: {left or "none"}')
    return OUT


if __name__ == '__main__':
    path = sys.argv[1]
    with open(path, encoding='utf-8') as f:
        data = json.load(f)
    fix(data)
    with open(path, 'w', encoding='utf-8') as f:
        f.write(json.dumps(data, separators=(',', ':'), ensure_ascii=False))
