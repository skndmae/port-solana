# Port Solana, wall colours, step 4 of 4: from the colours in the photos to the colours of the walls.
#   python3 4_colours.py <work folder> tools/city/data/wall_colours.json.gz
# Result: official building number -> [wall colour, 1 if brick, 1 if the photo was too bright to tell white from cream].
#
# What stands between a photo and the paint, and what is done about it:
# - Walls in the sun decide. Shade is lit by the blue sky, so it only counts where no part of a building was in the sun.
# - The photos are overexposed: ordinary plaster comes out white and red brick comes out salmon. The curves at the end undo that. They are
#   set by eye from buildings whose material is known (St. Joseph: red brick, Reinoldi: sandstone, the dorms on Emil-Figge-Straße: white).
# - The two halves of the map were flown at different times and have a slightly different tint. Each is set to the same usual tint.
# - Often only the street front is brick. If a third of what the sun shows is red, the building counts as brick.
# Checked against 158 buildings whose colour people entered in OpenStreetMap: 12 of the 28 red or brown ones are found as brick, 5 of the
# 120 white or yellow ones are taken for brick by mistake. (The rule for the second sign of brick was chosen on these same buildings.)
import gzip, json, sys
import numpy as np

W = sys.argv[1]; Z = np.load(W + '/wallcol.npz'); E = np.load(W + '/edges.npz'); LUM = np.array([.21, .72, .07]); PX = .2       # square metres per picture point read
wall, tile, xy = Z['wall'], Z['tile'].astype(int), E['xy'][Z['wall']]; g = E['house'][wall]; ng, nt, nb = len(E['numbers']), int(tile.max()) + 1, 18
bearing = np.degrees(np.arctan2(xy[:, 3] - xy[:, 1], xy[:, 0] - xy[:, 2])) % 360; side = (bearing / 20).astype(int) % nb; flight = np.char.startswith(Z['names'][tile], 'T4').astype(int)
lin = lambda v: np.where(v <= 10.31, v / 3294.6, ((np.maximum(v, 0) / 255 + .055) / 1.055) ** 2.4)
srgb = lambda l: 255 * np.where(l <= .0031308, 12.92 * l, 1.055 * np.maximum(l, 1e-9) ** (1 / 2.4) - .055)


def median(key, m, v, w):
    """Weighted median of v for each of m groups."""
    out = np.full(m, np.nan)
    if not len(v): return out
    o = np.lexsort((v, key)); k, v, w = key[o], v[o], w[o]; cs = np.cumsum(w); st = np.r_[0, np.flatnonzero(np.diff(k)) + 1]; en = np.r_[st[1:], len(k)]; base = np.r_[0, cs][st]
    out[k[st]] = v[np.minimum(np.searchsorted(cs, base + (cs[en - 1] - base) / 2), en - 1)]; return out


# ---- the part in the sun
ns, nh = Z['ns'].astype(float), Z['nh'].astype(float); s = ns >= 12; X = lin(Z['cs'].astype(float)) / lin(np.array([254., 251., 245.])); l = X @ LUM
power = np.array([np.percentile(l[s & (side == q)], 70) if (s & (side == q)).sum() > 50 else np.nan for q in range(nb)]); X = np.minimum(X / np.clip((power / np.nanmax(power))[side], .55, 1)[:, None], 1.02)
step = np.digitize(l, [.12, .18, .25, .33, .42, .52, .62, .72, .82, .92]); usual = np.array([[1.10, .86]] * 7 + [[1.09, .87]] * 2 + [[1.05, .92], [1.02, .96]])      # red/green and blue/green of ordinary walls
for u, ch in ((0, 0), (1, 2)):
    a = np.log(np.maximum(X[:, ch], .004) / np.maximum(X[:, 1], .004)); m = median((flight * 11 + step)[s], 22, a[s], ns[s]).reshape(2, 11); m[:, :5] = m[:, 5:8].mean(1)[:, None]
    d = a - m[flight, step]; d -= np.clip(np.nan_to_num(median(tile[s], nt, d[s], ns[s])), -.12, .12)[tile]; X[:, ch] = np.exp(np.clip(d, -.7, .9)) * usual[step, u] * X[:, 1]
w = np.where(s, ns * np.clip(ns / (ns + nh) * 2, .1, 1), 0); S = np.stack([median(g[s], ng, X[s, q], w[s]) for q in range(3)], 1); sun = np.bincount(g, w, ng) * PX
r = np.log(np.maximum(X[:, 0], .01) / np.maximum(X[:, 1], .01)); red_ = s & (r > .23) & (l < .76) & (l > .1); a = np.bincount(g[red_], ns[red_], ng); front = (a > .33 * np.bincount(g[s], ns[s], ng)) & (a * PX > 4)
S = np.where(front[:, None], np.stack([median(g[red_], ng, X[red_, q], w[red_]) for q in range(3)], 1), S); Sl = S @ LUM

# ---- the part in the shade, against other shaded walls that face the same way: how bright, and how much redder
h = (nh >= 25) & (Z['ch'].sum(1) > 0); face = flight * nb + side; key = tile * nb + side; H = np.maximum(lin(Z['ch'].astype(float)) - lin(np.array([18., 42., 62.])) * .95, .0015); lh = H @ LUM; wt = np.minimum(nh, 500) ** .7
have = np.isfinite(Sl) & (sun > 5); ref = h & have[g]; y = np.log(lh + .004); d = y - np.log(np.where(have[g], Sl[g], 1) + .02); c = np.bincount(key[ref], wt[ref], nt * nb)
here = (np.nan_to_num(median(key[ref], nt * nb, d[ref], wt[ref])) * c / (c + 600))[key] + median(face[ref], 2 * nb, d[ref], wt[ref])[face] * (600 / (c + 600))[key]; Rl = median(g[h], ng, (y - here)[h], wt[h])
a = np.log(H[:, 0] / H[:, 1]); lq = np.zeros(len(a), int)
for q in range(2 * nb): m = h & (face == q); lq[m] = np.searchsorted(np.quantile(lh[m], np.linspace(0, 1, 11)[1:-1]), lh[m]) if m.any() else 0
kk = face * 10 + lq; d = a - median(kk[h], 20 * nb, a[h], wt[h])[kk]; c = np.bincount(key[h], wt[h], nt * nb); d = d - (np.nan_to_num(median(key[h], nt * nb, d[h], wt[h])) * c / (c + 600))[key]
shred = np.nan_to_num(median(g[h], ng, d[h], (wt * np.clip(lh / .06, .15, 1))[h])); shade = np.bincount(g[h], nh[h], ng) * PX

# ---- together: brightness, how red, how blue, and whether it is brick
rs = np.log(np.maximum(S[:, 0], .01) / np.maximum(S[:, 1], .01)); bs = np.log(np.maximum(S[:, 2], .01) / np.maximum(S[:, 1], .01)); use = np.isfinite(rs) & (sun > 4)
hr = np.where(use, rs, np.where(shred > .25, .08 + .6 * (shred - .25), .08)); hb = np.where(use, bs, np.where(shred > .25, -.13 - .5 * (shred - .25), -.13))
bright = np.where(use, Sl, np.where(shred > .3, .52, np.interp(np.nan_to_num(Rl), [-1.6, -.4, .2], [.5, .78, .95])))
red = np.clip((hr - .13) / .17, 0, 1); red = np.maximum(red, np.where((shred > .55) & (bright < .7) & (hr > .12), .8, 0))                  # 0 plaster, 1 brick
church = np.zeros(ng, bool); church[E['house'][E['kind'] == 7]] = True                                                                        # the old churches are warm coloured sandstone, not brick
with np.errstate(invalid='ignore'): two = use & (sun > 12) & (Sl < .8) & (Sl > .15) & (rs >= .07) & (bs <= -.1) & (Rl < -.3) & ~church        # second sign: warm, medium bright in the sun, dark in the shade
red = np.where(two, np.maximum(red, .85), red); hr = np.where(two, np.maximum(hr, .3), hr)
at = [.2, .4, .55, .7, .82, .92, 1.]; soft = np.where(use, (bright * sun + .80 * 14) / (sun + 14), .5 * bright + .4)                          # little sun on it: lean towards ordinary light plaster
light = np.interp(soft, at, [.24, .32, .41, .51, .59, .68, .79]) * (1 - red) + np.interp(bright, at, [.07, .105, .15, .23, .34, .50, .72]) * red
strong = lambda x, t: t + (x - t) * (1 + np.minimum(np.abs(x - t) / .25, 1) * 1.1); hr2 = np.clip(np.where(bright > .93, hr, strong(hr, np.log(1.08))), -.35, 1.2); hb2 = np.clip(np.where(bright > .93, hb, strong(hb, np.log(.88))), -1., .35)
b = (red > .55) & (bright < .8); hr2 = np.where(b, .80 + .38 * np.clip((hr - .23) / .33, 0, 1), np.maximum(hr2, -.12)); hb2 = hb2 * (1 - .7 * red) + np.clip(-.35 - .45 * hr2, -1., -.4) * .7 * red
hb2 = np.where(b, np.clip(hb2, -.75, -.5), np.where(hr2 > .12, np.minimum(hb2, -.05), hb2))                                                    # brick is never purple, that is only the sky
D = np.stack([np.exp(hr2), np.ones(ng), np.exp(hb2)], 1); D = D / (D @ LUM)[:, None] * light[:, None]; C = np.clip(srgb(np.clip(D, .004, .9)), 0, 250).round().astype(int); known = (sun > 4) | (shade > 8)
out = {str(E['numbers'][i]): ['#%02x%02x%02x' % tuple(C[i]), int(b[i]), int(bright[i] > .88)] for i in np.flatnonzero(known)}
with gzip.GzipFile(sys.argv[2], 'wb', mtime=0) as f: f.write(json.dumps(out, separators=(',', ':'), sort_keys=True).encode())
print('buildings with a colour from the photos', len(out), 'of them from sunny walls', int((sun > 4).sum()), 'brick', sum(v[1] for v in out.values()), 'too bright to tell white from cream', sum(v[2] for v in out.values()))
