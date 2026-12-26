#!/usr/bin/env python3
"""Get Port Solana ready to push: give the service worker a new version and the current list of files to keep, each with a
short fingerprint of what is in it (so a phone only downloads what has changed).

Run it from the game folder before every push:
    python3 tools/release.py

Players' devices notice the new version and show "Update ready" when it is safe to restart.
"""
import datetime, hashlib, os, re, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SW = os.path.join(ROOT, 'sw.js')


def files():
    out = ['index.html', 'manifest.webmanifest']
    out += sorted('js/' + f for f in os.listdir(os.path.join(ROOT, 'js')) if f.endswith('.js'))
    a = os.path.join(ROOT, 'assets')
    out += sorted('assets/' + f for f in os.listdir(a) if os.path.isfile(os.path.join(a, f)) and not f.startswith('.'))
    for sub in ('tex', 'icons'):
        d = os.path.join(a, sub)
        if os.path.isdir(d):
            out += sorted(f'assets/{sub}/' + f for f in os.listdir(d) if not f.startswith('.'))
    # the list of pedestrians and their shared animations are needed right away; the bodies load as you meet people
    for f in ('index.json', 'motion.json'):
        if os.path.isfile(os.path.join(a, 'people', f)):
            out.append('assets/people/' + f)
    return out


def fingerprint(f):
    return hashlib.sha256(open(os.path.join(ROOT, f), 'rb').read()).hexdigest()[:12]


def main():
    src = open(SW, encoding='utf-8').read()
    old = re.search(r"const VERSION = '([^']*)';", src).group(1)
    today = datetime.date.today().strftime('%Y.%m.%d')
    if old.startswith(today) and len(old) > len(today):
        letter = chr(ord(old[len(today):][0]) + 1)
    else:
        letter = 'a'
    new = today + letter
    lines = lambda L: '\n'.join(f"  '{f}': '{fingerprint(f)}'," for f in L)
    # the main characters come in two sizes: phones and tablets keep the light ones, computers the full ones
    models = [f for f in files() if f.endswith('.gltf.json')]; rest = [f for f in files() if f not in models]
    src = re.sub(r"const VERSION = '[^']*';", f"const VERSION = '{new}';", src)
    src = re.sub(r"// files:start\n.*?// files:end", f"// files:start\nconst FILES = {{\n{lines(rest)}\n}};\nconst MODELS = {{\n{lines(models)}\n}};\n// files:end", src, flags=re.S)
    open(SW, 'w', encoding='utf-8').write(src)
    print(f'Version {old} -> {new}, {len(files())} files listed')


if __name__ == '__main__':
    sys.exit(main())
