# Port Solana: packs the official 3D buildings (CityGML LoD2, Geobasis NRW) into one small file for buildings.py.
# Run it in the folder that fetch.sh filled; it reads lod2/*.gml and writes lod2.jsonl.gz. Only needs Python itself.
# One line per building or building part: [square, id, part, use, roof type, height, name, addresses, ground, roofs, walls, storeys],
# corners as whole centimetres [x, y, z, ...] from E 389000, N 5704000 (UTM zone 32).
import sys, json, gzip, glob, os
import xml.etree.ElementTree as ET
from multiprocessing import Pool
B='{http://www.opengis.net/citygml/building/1.0}';G='{http://www.opengis.net/gml}';X='{urn:oasis:names:tc:ciq:xsdschema:xAL:2.0}'
E0,N0=389000,5704000
def ring(r):
    v=[]
    for p in r.iter(G+'posList'): v=list(map(float,p.text.split()))
    if not v:
        for p in r.iter(G+'pos'): v+=map(float,p.text.split())
    o=[]
    for i in range(0,len(v)-2,3): o+=[round((v[i]-E0)*100),round((v[i+1]-N0)*100),round(v[i+2]*100)]
    return o[:-3] if len(o)>9 and o[:3]==o[-3:] else o
def polys(s):
    out=[]
    for p in s.iter(G+'Polygon'):
        rs=[ring(e) for e in p.findall(G+'exterior')]+[ring(i) for i in p.findall(G+'interior')]
        if rs and len(rs[0])>=9: out.append(rs)
    return out
def own(el):   # the surfaces of this body itself, not of its parts
    g,r,w=[],[],[]
    for b in el.findall(B+'boundedBy'):
        for s in b:
            t=s.tag[len(B):]; (g if t=='GroundSurface' else r if t=='RoofSurface' else w if t=='WallSurface' else []).extend(polys(s))
    return g,r,w
def tx(el,t):
    e=el.find(B+t);return e.text if e is not None else ''
def one(f):
    out=[]
    for ev,el in ET.iterparse(f):
        if el.tag!=B+'Building': continue
        fn=tx(el,'function');nm=el.find(G+'name');ad=[]
        for a in el.iter(X+'Thoroughfare'):
            s=a.find(X+'ThoroughfareName');n=a.find(X+'ThoroughfareNumber');ad.append([s.text if s is not None else '',n.text if n is not None else ''])
        bodies=[el]+[p for c in el.findall(B+'consistsOfBuildingPart') for p in c.findall(B+'BuildingPart')]
        for k,b in enumerate(bodies):
            g,r,w=own(b)
            if not r and not g: continue
            out.append([el.get(G+'id'),k,fn,tx(b,'roofType') or tx(el,'roofType'),tx(b,'measuredHeight') or tx(el,'measuredHeight'),nm.text if nm is not None else '',ad if k<2 else [],g,r,w,tx(b,'storeysAboveGround') or tx(el,'storeysAboveGround')])
        el.clear()
    return os.path.basename(f)[:-4],out
if __name__=='__main__':
    fs=sorted(glob.glob('lod2/*.gml'));n=0
    with Pool() as p, gzip.open('lod2.jsonl.gz','wt',compresslevel=6,encoding='utf-8') as z:
        for t,o in p.imap(one,fs):
            for b in o: z.write(json.dumps([t]+b,separators=(',',':'),ensure_ascii=False)+'\n')
            n+=len(o);print(t,len(o),flush=True)
    print('bodies',n,os.path.getsize('lod2.jsonl.gz'))
