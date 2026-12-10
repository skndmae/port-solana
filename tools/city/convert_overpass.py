# Overpass JSON pieces (gzip) -> one file in the compact format the city converter reads:
# nodes {id: [lat, lon, tags?]}, ways {id: {n, t}}, rels {id: {m, t}}
import sys, json, gzip, datetime
dst, bbox, srcs = sys.argv[1], [float(v) for v in sys.argv[2].split(',')], sys.argv[3:]
N, W, R = {}, {}, {}
for src in srcs:
    with gzip.open(src, 'rt', encoding='utf-8') as f: D = json.load(f)
    for e in D['elements']:
        t, i = e['type'], str(e['id'])
        if t == 'node':
            v = [e['lat'], e['lon']]
            if e.get('tags'): v.append(e['tags'])
            if i in N and len(N[i]) >= len(v): continue
            N[i] = v
        elif t == 'way':
            if i in W and W[i]['t'] and not e.get('tags'): continue
            W[i] = {'n': [str(n) for n in e.get('nodes', [])], 't': e.get('tags', {})}
        elif t == 'relation':
            if i in R and R[i]['t'] and not e.get('tags'): continue
            R[i] = {'m': [[m['type'], str(m['ref']), m.get('role', '')] for m in e.get('members', [])], 't': e.get('tags', {})}
    print(src, len(D['elements']))
out = {'bbox': bbox, 'src': 'OpenStreetMap contributors, ODbL', 'when': datetime.datetime.utcnow().isoformat() + 'Z', 'nodes': N, 'ways': W, 'rels': R}
json.dump(out, open(dst, 'w'), separators=(',', ':'))
print('nodes', len(N), 'ways', len(W), 'rels', len(R))
