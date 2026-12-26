#!/usr/bin/env python3
"""Make the lighter copies of the main characters that phones and tablets load (assets/*.light.gltf.json).

The body, hair and movements stay the same, only the pictures on them get smaller: a face that fills half of a phone
screen needs 1024 pixels, a shoe needs 256. Without this the five of them alone need more memory than an iPhone gives
a web page, and Safari then restarts the page in the middle of the game.

Run it from the game folder after changing one of the characters (needs Pillow and numpy):
    python3 tools/light_models.py
"""
import base64, io, json, os, sys

import numpy as np
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
WHO = ['nova', 'dex', 'mae', 'pia', 'juan']
# longest side of the colour picture, the normal map and the roughness map, by the name of the material
SIZE = [('AvatarHead', 1024, 512, 512), ('JuanBody', 1536, 512, 256), ('AvatarBody', 512, 512, 256), ('Eyeball', 256, 128, 128), ('Eyelashes', 512, 128, 128),
        ('Teeth', 128, 128, 64), ('haircut', 1024, 512, 256), ('wisps', 512, 256, 128), ('necklace', 256, 256, 128), ('earring', 128, 128, 64),
        ('outfit_shoes', 256, 256, 128), ('outfit_', 512, 512, 256), ('outfit', 1024, 512, 256)]


def limit(name, kind):
    for key, *s in SIZE:
        if key in name: return s[kind]
    return 512


def smaller(im, size, normal):
    w, h = im.size; k = size / max(w, h)
    if k >= 1: return im
    to = (max(1, round(w * k)), max(1, round(h * k)))
    # every channel on its own: the colours reach under the see-through parts, so the edges of the hair stay clean
    out = Image.merge(im.mode, [c.resize(to, Image.LANCZOS) for c in im.split()])
    if normal:   # directions keep their length
        a = np.asarray(out.convert('RGB'), np.float32) / 127.5 - 1; a /= np.maximum(1e-6, np.linalg.norm(a, axis=2, keepdims=True)); out = Image.fromarray(np.uint8(np.clip((a + 1) * 127.5 + .5, 0, 255)))
    return out


def main():
    for who in WHO:
        src = os.path.join(ROOT, 'assets', who + '.gltf.json'); g = json.load(open(src, encoding='utf-8')); want = {}
        image = lambda t: g['textures'][t].get('extensions', {}).get('EXT_texture_webp', g['textures'][t])['source']
        for m in g['materials']:
            p = m.get('pbrMetallicRoughness', {})
            for ref, kind in ((p.get('baseColorTexture'), 0), (m.get('normalTexture'), 1), (p.get('metallicRoughnessTexture'), 2)):
                if ref: i = image(ref['index']); want[i] = max(want.get(i, (0, 0)), (limit(m['name'], kind), kind == 1))
        before = after = px0 = px1 = 0
        for i, im in enumerate(g['images']):
            raw = base64.b64decode(im['uri'].split(',', 1)[1]); pic = Image.open(io.BytesIO(raw)); pic.load(); size, normal = want.get(i, (256, False)); new = smaller(pic, size, normal); buf = io.BytesIO()
            new.save(buf, 'WEBP', quality=90 if normal else 88, alpha_quality=95, exact=True, method=6); out = buf.getvalue()
            before += len(raw); after += len(out); px0 += pic.size[0] * pic.size[1]; px1 += new.size[0] * new.size[1]
            im['uri'] = 'data:image/webp;base64,' + base64.b64encode(out).decode()
        json.dump(g, open(os.path.join(ROOT, 'assets', who + '.light.gltf.json'), 'w', encoding='utf-8'), separators=(',', ':'), ensure_ascii=False)
        print(f'{who:5s} pictures {before / 1e6:.2f} -> {after / 1e6:.2f} MB on disk, {px0 * 4 * 4 / 3 / 1048576:.0f} -> {px1 * 4 * 4 / 3 / 1048576:.0f} MB in memory')


if __name__ == '__main__':
    sys.exit(main())
