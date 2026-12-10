#!/usr/bin/env python3
"""Get Port Solana ready to push: give the service worker a new version and the current list of files to keep.

Run it from the game folder before every push:
    python3 tools/release.py

Players' devices notice the new version and show "Update ready" when it is safe to restart.
"""
import datetime, os, re, sys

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


def main():
    src = open(SW, encoding='utf-8').read()
    old = re.search(r"const VERSION = '([^']*)';", src).group(1)
    today = datetime.date.today().strftime('%Y.%m.%d')
    if old.startswith(today) and len(old) > len(today):
        letter = chr(ord(old[len(today):][0]) + 1)
    else:
        letter = 'a'
    new = today + letter
    listed = '\n'.join(f"  '{f}'," for f in files())
    src = re.sub(r"const VERSION = '[^']*';", f"const VERSION = '{new}';", src)
    src = re.sub(r"// files:start\n.*?// files:end", f"// files:start\nconst FILES = [\n{listed}\n];\n// files:end", src, flags=re.S)
    open(SW, 'w', encoding='utf-8').write(src)
    print(f'Version {old} -> {new}, {len(files())} files listed')


if __name__ == '__main__':
    sys.exit(main())
