# Port Solana, wall colours, step 2 of 4: every outside wall of the official buildings, with its place and height.
#   python3 2_edges.py lod2.jsonl.gz <work folder>
import json, os, sys
import numpy as np
from shapely import STRtree
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
import buildings as B

bod = B.load(sys.argv[1]); geoms = [b.poly for b in bod]; tree = STRtree(geoms); out = []; nums = {}
for b in bod:
    e, _ = B.shape(b, bod, tree, geoms); n = len(e); k = nums.setdefault(b.gid, len(nums))
    for j in range(n):
        p, q = e[j], e[(j + 1) % n]
        if p[4] != 1: out.append((k, p[0], p[1], q[0], q[1], b.z0, b.z0 + p[2], b.z0 + p[3], b.kind))          # 1: hidden behind a neighbour
A = np.array(out, float); W = sys.argv[2]
np.savez_compressed(W + '/edges.npz', house=A[:, 0].astype(np.int32), xy=A[:, 1:5].astype(np.float32), z=A[:, 5:8].astype(np.float32), kind=A[:, 8].astype(np.int8), numbers=np.array(list(nums)))
print('walls', len(A), 'buildings', len(nums))
