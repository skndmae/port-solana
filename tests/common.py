"""Shared helpers for the Port Solana checks: a local web server and a browser.

Settings (all optional, for running without a graphics card or internet, as in Claude's cloud workspace):
    CHROME=/path/to/chrome      use this browser instead of Playwright's own Chromium
    SWIFTSHADER=1               draw with the CPU (for machines without a GPU)
    THREE_DIR=/path/to/three    serve three.js from this folder instead of the jsDelivr CDN
"""
import os, re, shutil, socket, subprocess, sys, tempfile, time

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'tests', 'out')
CDN = 'https://cdn.jsdelivr.net/npm/three@0.170.0/'


def free_port():
    s = socket.socket(); s.bind(('127.0.0.1', 0)); p = s.getsockname()[1]; s.close(); return p


def site_copy():
    """A throwaway copy of the game. With THREE_DIR set, three.js is served from the copy instead of the CDN."""
    d = tempfile.mkdtemp(prefix='ps-test-')
    shutil.copytree(ROOT, os.path.join(d, 'site'), ignore=shutil.ignore_patterns('.git', 'tests', 'tools'))
    site = os.path.join(d, 'site'); three = os.environ.get('THREE_DIR')
    if three:
        shutil.copytree(os.path.join(three, 'build'), os.path.join(site, 'vendor/three/build'))
        shutil.copytree(os.path.join(three, 'examples/jsm'), os.path.join(site, 'vendor/three/examples/jsm'))
        h = open(os.path.join(site, 'index.html'), encoding='utf-8').read().replace(CDN, './vendor/three/')
        h = re.sub(r'<link href="https://fonts.googleapis.com[^>]*>', '', h)
        open(os.path.join(site, 'index.html'), 'w', encoding='utf-8').write(h)
    return site


def serve(folder, port):
    p = subprocess.Popen([sys.executable, '-m', 'http.server', str(port), '--bind', '127.0.0.1'], cwd=folder, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    time.sleep(1); return p


async def browser(pw):
    args = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] if os.environ.get('SWIFTSHADER') else []
    exe = os.environ.get('CHROME')
    return await pw.chromium.launch(executable_path=exe, args=args) if exe else await pw.chromium.launch(args=args)


class Report:
    def __init__(self): self.ok = True
    def check(self, name, cond, extra=''):
        self.ok &= bool(cond); print(('PASS  ' if cond else 'FAIL  ') + name + (f'  ({extra})' if extra else ''), flush=True)
    def done(self):
        print('\nALL PASS' if self.ok else '\nSOME CHECKS FAILED'); return 0 if self.ok else 1
