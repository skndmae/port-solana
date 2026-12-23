# Port Solana: the colour of the ground, from the official aerial photos (Digitale Orthophotos, Geobasis NRW, dl-de/zero-2-0).
#   python3 tools/city/official/ground.py [aerial photos folder] assets/city.json assets/tex/ground.jpg
# One picture for the whole map, 2.5 m to the pixel: lawns, gardens, yards and car parks where they really are. Roofs, streets, cars and
# the shadows of buildings are taken out and filled in from around them; winter grass is turned to summer green (the game adds the snow).
import json, math, os, sys
import cv2
import numpy as np
from pyproj import Transformer

STEP = 2.5          # metres per pixel of the finished picture
FINE = .9           # working resolution, metres


def main(folder, city, out):
    with open(city, encoding='utf-8') as f: C = json.load(f)
    K, X0, Y0 = C['K'], C['X0'], C['Y0']; wm, hm = C['WX'] / K, C['WY'] / K; W, H = round(wm / FINE), round(hm / FINE)
    kx = math.cos(math.radians(51.5140)) * 111320.0; T = Transformer.from_crs(4326, 25832, always_xy=True)
    # where every pixel of the game map lies in the photos: exact on a coarse net, smooth in between
    gx, gy = np.meshgrid(np.linspace(0, wm, 60), np.linspace(0, hm, 60)); e, n = T.transform((gx + X0) / kx + 7.4635, 51.5140 - (gy + Y0) / 110540.0)
    u = (np.arange(W) + .5) / W * 59; v = (np.arange(H) + .5) / H * 59; mu, mv = np.meshgrid(u.astype(np.float32), v.astype(np.float32))
    E = cv2.remap((e - 389000).astype(np.float32), mu, mv, cv2.INTER_LINEAR); N = cv2.remap((n - 5704000).astype(np.float32), mu, mv, cv2.INTER_LINEAR)
    im = np.zeros((H, W, 3), np.uint8)
    for a in range(389, 397):
        for b in range(5704, 5712):
            p = os.path.join(folder, f'{a}-{b}.jpg')
            if not os.path.isfile(p): continue
            t = cv2.imread(p); s = t.shape[0] / 1000; ox, oy = (a - 389) * 1000, (b - 5704) * 1000; m = (E >= ox) & (E < ox + 1000) & (N >= oy) & (N < oy + 1000)
            if not m.any(): continue
            ys, xs = np.where(m); y0, y1, x0, x1 = ys.min(), ys.max() + 1, xs.min(), xs.max() + 1
            r = cv2.remap(t, (E[y0:y1, x0:x1] - ox) * s - .5, t.shape[0] - (N[y0:y1, x0:x1] - oy) * s - .5, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
            im[y0:y1, x0:x1][m[y0:y1, x0:x1]] = r[m[y0:y1, x0:x1]]
    print('photo map', im.shape)
    f = K * FINE; bad = np.zeros((H, W), np.uint8); poly = lambda r: np.round(np.asarray(r, float).reshape(-1, 2) / f * 16).astype(np.int32)
    for b in C['blds']:
        r = np.asarray(b[7], float).reshape(-1, 2) / 10 + [b[5] / 10, b[6] / 10]; q = [np.round(r / f * 16).astype(np.int32)]; cv2.fillPoly(bad, q, 255, shift=4)
    bad = cv2.dilate(bad, np.ones((5, 5), np.uint8))                          # roofs lean outwards a little in the photos
    for p in C['low']: road = np.zeros((H, W), np.uint8) if 'road' not in locals() else road; cv2.fillPoly(road, [poly(r) for r in p], 255, shift=4)
    bad |= cv2.dilate(road, np.ones((3, 3), np.uint8))
    I = im.astype(np.float32); l = I.mean(2); shadow = (((l < 78) & (I[:, :, 0] > I[:, :, 2] - 4)) | ((l < 112) & (I[:, :, 0] > I[:, :, 2] + 7))).astype(np.uint8) * 255   # dark and bluish
    bad |= cv2.dilate(cv2.morphologyEx(shadow, cv2.MORPH_OPEN, np.ones((3, 3), np.uint8)), np.ones((3, 3), np.uint8))
    I = cv2.medianBlur(im, 5).astype(np.float32); w = (bad == 0).astype(np.float32); acc = I * w[..., None]; done = w.copy(); res = acc.copy()
    for s in (2, 5, 12, 30, 80):    # fill the gaps from the nearest open ground
        a, b = cv2.GaussianBlur(acc, (0, 0), s), cv2.GaussianBlur(w, (0, 0), s); k = np.clip((b - .02) / .05, 0, 1) * (1 - done); res += (a / np.maximum(b, 1e-4)[..., None]) * k[..., None]; done += k
    res /= np.maximum(done, 1e-3)[..., None]
    small = cv2.resize(res, (round(wm / STEP), round(hm / STEP)), interpolation=cv2.INTER_AREA)
    c = (small[:, :, ::-1] / 255) ** 2.2 * .43; m = c.mean(2, keepdims=True)
    raw = small[:, :, ::-1]; green = (raw[:, :, 1] - (raw[:, :, 0] + raw[:, :, 2]) / 2) / np.maximum(raw.mean(2), 1)     # winter lawns: only just greener than grey
    warm = (raw[:, :, 0] - raw[:, :, 2]) / np.maximum(raw.mean(2), 1); g = np.clip((green - .012) / .075, 0, 1); g = g * g * (3 - 2 * g)
    c = m + (c - m) * 1.1; shade = np.clip(m / .115, .55, 1.5); lawn = np.array([.095, .165, .052], np.float32) * shade
    scrub = np.clip((warm - .05) / .12, 0, 1)[..., None] * (1 - g[..., None]) * np.clip((.14 - m) / .05, 0, 1); c = c * (1 - .45 * scrub) + np.array([.085, .095, .05], np.float32) * shade * .45 * scrub     # bare woods and hedges: leaf litter with some green
    c = np.maximum(c, .035 * c / np.maximum(c.mean(2, keepdims=True), 1e-4)); c[:, :, 2] = np.minimum(c[:, :, 2], .93 * (c[:, :, 0] + c[:, :, 1]) / 2); c[:, :, 1] = np.minimum(c[:, :, 1], np.maximum(c[:, :, 0] * 1.03, 0))     # what is left of the shadows is blue: no ground is
    c = c * (1 - g[..., None]) + lawn * g[..., None]; o = np.clip(c, 0, 1) ** (1 / 2.2) * 255
    cv2.imwrite(out, o[:, :, ::-1].astype(np.uint8), [cv2.IMWRITE_JPEG_QUALITY, 82, cv2.IMWRITE_JPEG_OPTIMIZE, 1]); print('written', o.shape, round(os.path.getsize(out) / 1e6, 2), 'MB, lawn share', round(float(g.mean()), 2))


if __name__ == '__main__': main(*sys.argv[1:4])
