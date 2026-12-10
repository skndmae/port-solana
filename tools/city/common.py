import json, math
import os
# the OpenStreetMap extract: today's centre by default, or the file DORT_OSM points to (plain or .gz)
_src = os.environ.get('DORT_OSM', os.path.join(os.path.dirname(os.path.abspath(__file__)), 'data', 'centre_osm.json.gz'))
import gzip
D = json.load(gzip.open(_src, 'rt', encoding='utf-8') if _src.endswith('.gz') else open(_src, encoding='utf-8'))
N, W, R = D['nodes'], D['ways'], D['rels']
LAT0, LON0 = 51.5140, 7.4635
KX = math.cos(math.radians(LAT0)) * 111320.0; KY = 110540.0
def xy(nid):
    n = N[nid]; return ((n[1] - LON0) * KX, -(n[0] - LAT0) * KY)
def wpts(w): return [xy(n) for n in w['n'] if n in N]
def num(v, d=None):
    if v is None: return d
    try: return float(str(v).split(';')[0].replace(',', '.').replace('m', '').strip())
    except: return d
