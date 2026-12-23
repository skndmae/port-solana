# Port Solana, wall colours, step 3 of 4: reads the photo on every wall. Needs numpy, Pillow and a C compiler.
#   python3 3_sample.py <work folder>
# For each wall: the average colour of the part in the sun and of the part in the shade. Greenery and the lowest metre are left out.
import ctypes as c, json, os, struct, subprocess, sys
from multiprocessing import Pool
import numpy as np
from PIL import Image

W = sys.argv[1]; here = os.path.dirname(os.path.abspath(__file__)); so = os.path.abspath(W) + '/sample.so'; E0, N0 = 389000., 5704000.
Z = np.load(W + '/edges.npz'); xy, z, house = np.ascontiguousarray(Z['xy']), np.ascontiguousarray(Z['z']), Z['house']; H = z[:, 2] - z[:, 0]
with open(W + '/tiles.json') as f: T = json.load(f)
L = None


def start():
    global L
    L = c.CDLL(so); L.walls.argtypes = [c.c_int] + [c.c_void_p] * 4 + [c.c_double] * 4; L.tile.argtypes = [c.c_int] + [c.c_void_p] * 3 + [c.c_int] * 2 + [c.c_double] * 3 + [c.c_int] + [c.c_void_p] * 2
    j = np.zeros(len(house), np.int16); L.walls(len(house), house.ctypes.data, j.ctypes.data, xy.ctypes.data, z.ctypes.data, -100., -100., 7200., 7200.)


def one(t):
    with open(f'{W}/tiles/{t}.bin', 'rb') as f: d = f.read()
    nv, _ = struct.unpack('<II', d[:8]); ce = T[t]; p = np.ascontiguousarray(np.frombuffer(d, np.float32, nv * 3, 8).reshape(-1, 3).astype(float) + np.array([ce[0] - E0, ce[1] - N0, ce[2]]))
    uv = np.ascontiguousarray(np.frombuffer(d, np.float32, nv * 2, 8 + 12 * nv).reshape(-1, 2)); im = np.ascontiguousarray(np.asarray(Image.open(f'{W}/tiles/{t}.jpg').convert('RGB'))); cap = 4_000_000
    i = np.empty(cap, np.int32); f = np.empty((cap, 5), np.float32); n = L.tile(len(p), p.ctypes.data, uv.ctypes.data, im.ctypes.data, im.shape[1], im.shape[0], .45, 1.2, 0., cap, i.ctypes.data, f.ctypes.data); i, f = i[:n], f[:n]
    k = (f[:, 4] > np.maximum(1., .15 * H[i])) & (f[:, 4] < H[i] - .3) & (f[:, 3] > 0); i, f = i[k], f[k]
    if not len(i): return t, None
    lum = f[:, :3] @ np.float32([.3, .59, .11]); o = np.lexsort((lum, i)); i = i[o]; col = f[o, :3]; green = (col[:, 1] > col[:, 0] + 4) & (col[:, 1] > col[:, 2] + 2); out = []
    mean = lambda v, a, b: v[int(len(v) * a):max(int(len(v) * a) + 1, int(len(v) * b))].mean(0) if len(v) >= 5 else np.zeros(3)
    for a, b, m in zip(*np.unique(i, return_index=True, return_counts=True)):
        q = col[b:b + m]; q = q[~green[b:b + m]]
        if len(q) < 8: continue
        l = q @ np.float32([.3, .59, .11]); sun = ((l > 125) & (q[:, 0] >= .95 * q[:, 2])) | ((l > 75) & (q[:, 0] >= 1.12 * q[:, 2]) & (q[:, 0] >= 1.02 * q[:, 1]))      # shade is lit by the sky, so it is blue
        out.append((a, sun.sum(), *mean(q[sun], .35, .92), (~sun).sum(), *mean(q[~sun], .5, .9)))
    return t, np.array(out, np.float32)


if __name__ == '__main__':
    subprocess.run(['cc', '-O3', '-shared', '-fPIC', '-o', so, here + '/sample.c', '-lm'], check=True); names = sorted(T); R = []
    with Pool(None, start) as P:
        for t, a in P.imap_unordered(one, names):
            if a is not None and len(a): R.append(np.column_stack([np.full(len(a), names.index(t), np.float32), a]))
    A = np.concatenate(R); A = A[np.lexsort((A[:, 1], A[:, 0]))]; u8 = lambda v: np.clip(np.round(v), 0, 255).astype(np.uint8)
    np.savez_compressed(W + '/wallcol.npz', tile=A[:, 0].astype(np.int16), wall=A[:, 1].astype(np.int32), ns=A[:, 2].astype(np.int32), cs=u8(A[:, 3:6]), nh=A[:, 6].astype(np.int32), ch=u8(A[:, 7:10]), names=np.array(names))
    print('walls read', len(np.unique(A[:, 1])), 'of', len(house))
