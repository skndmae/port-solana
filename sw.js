// Port Solana service worker.
// After the first visit the whole game is kept on the device, so it starts fast and works without signal.
// A new version downloads in the background and only takes over when the player taps "Update ready"
// (the page shows that message, never in the middle of a mission).
// VERSION and the two lists are filled in by tools/release.py: run it before every push. Behind every file stands a short
// fingerprint of what is in it, so that an update only downloads what has really changed.
const VERSION = '2026.12.26d';
// files:start
const FILES = {
  'index.html': 'eaef6a556ea4',
  'manifest.webmanifest': 'a669da4db60a',
  'js/arms.js': 'b04a8cb8098b',
  'js/audio.js': '8067c0d5fabf',
  'js/avatars.js': '492a5246bf1f',
  'js/blocks.js': 'dd7a10b55e02',
  'js/blocks2.js': '77b77eda13dc',
  'js/blocks3.js': '175cb6075314',
  'js/blocks4.js': 'f3eb705cd304',
  'js/body.js': '8c48f8f51cd3',
  'js/carmodel.js': '7d9eb098c45e',
  'js/city.js': '3551a0151ef8',
  'js/cockpit.js': 'aafcc4f94788',
  'js/combat.js': '5696e388c9ae',
  'js/core.js': '66560875a950',
  'js/crime.js': 'd84a857cf3d4',
  'js/crowd.js': '44fb3bc873e3',
  'js/drive.js': '5d8e4a8e4c1a',
  'js/faraway.js': '560256acd030',
  'js/game.js': 'ff9fedc6827c',
  'js/gfx.js': '3a34193f2390',
  'js/gps.js': 'c8ffa054dd15',
  'js/hands.js': 'c5b8947deb1f',
  'js/here.js': '81579cd89c81',
  'js/landmarks.js': '8bffed4b1d34',
  'js/looks.js': '35a0bb236f88',
  'js/love.js': '2d9398e62525',
  'js/main.js': '609c522cc278',
  'js/mapimg.js': '4fd80bc4c232',
  'js/mirror.js': '12652f4f0166',
  'js/missions2.js': '096d8709f70d',
  'js/missions3.js': '10d39a5e287d',
  'js/missions4.js': 'fdaf3885258a',
  'js/missions5.js': 'e297906c35ac',
  'js/outing.js': 'db89c0b5fced',
  'js/park.js': '657ee1ce147f',
  'js/people.js': '2bd4e2f4cbc3',
  'js/pwa.js': '42c90a0d2794',
  'js/ride.js': 'bf357be5da04',
  'js/rooms.js': '5c7d582cf59b',
  'js/sets.js': 'c3a4617d458e',
  'js/sets2.js': 'd28d6e15b049',
  'js/sets3.js': '09d0a88b9e5c',
  'js/story.js': 'a5f19d04061f',
  'js/transit.js': 'ba9a248c44d6',
  'js/utower.js': '11c5a1dcf410',
  'js/vehicles.js': '3035ada83ef0',
  'js/view.js': '6b9c72e7baee',
  'js/xmas.js': '9eec34d66f2d',
  'assets/anim_dex.json': '107ce489c845',
  'assets/anim_nova.json': '2a0728bdc5b8',
  'assets/city.json': 'a632c7ee41ce',
  'assets/portrait_dex.webp': '5a8850435943',
  'assets/portrait_nova.webp': '7a4f758f98e7',
  'assets/u-bahn-sign.png': '6aa2b494b477',
  'assets/waternormals.jpg': '3a629d98ba9d',
  'assets/tex/asphalt_c.webp': '141084b7bfaf',
  'assets/tex/asphalt_n.webp': '7e27a38fb709',
  'assets/tex/asphalt_r.webp': 'dce54f16cd17',
  'assets/tex/concrete_c.webp': '660b4020a95e',
  'assets/tex/concrete_n.webp': 'a9f60004258e',
  'assets/tex/env_day.webp': '1b4855d6e3d6',
  'assets/tex/env_sunset.webp': '636f6b8d89f8',
  'assets/tex/ground.jpg': 'fc24bb92140f',
  'assets/icons/icon-180.png': '44ea6344d753',
  'assets/icons/icon-192.png': '9f5db7eab2a3',
  'assets/icons/icon-512.png': 'ceaac4d537fa',
  'assets/icons/icon-maskable-512.png': '8cd4befcd4da',
  'assets/people/index.json': '78e09784e3ef',
  'assets/people/motion.json': '7eb1208bb96b',
};
const MODELS = {
  'assets/dex.gltf.json': '74288094c373',
  'assets/dex.light.gltf.json': 'a0eaa5cd5d63',
  'assets/juan.gltf.json': '64201bb0ffa7',
  'assets/juan.light.gltf.json': 'b4c56960dc45',
  'assets/mae.gltf.json': '313ba44baca5',
  'assets/mae.light.gltf.json': '4c2b76880167',
  'assets/nova.gltf.json': '50096304e43e',
  'assets/nova.light.gltf.json': '26a66e7aa4ec',
  'assets/pia.gltf.json': '3cc7074758e9',
  'assets/pia.light.gltf.json': '2b5288f13ff8',
};
// files:end
const CORE = 'ps-core-' + VERSION, PEOPLE = 'ps-people-1', LIB = 'ps-lib-1', ALL = { ...FILES, ...MODELS };
const BASE = new URL('./', self.location).pathname;
const print = async r => [...new Uint8Array(await crypto.subtle.digest('SHA-256', await r.arrayBuffer()))].slice(0, 6).map(b => b.toString(16).padStart(2, '0')).join('');
// the main characters come in two sizes. An iPad says it is a computer: its page asks for the light ones itself (message `models`)
const SMALL = /iP(hone|od|ad)|Android/.test(self.navigator.userAgent), notMine = f => f in MODELS && f.includes('.light.') !== SMALL;

// One file after the other, and only what is new. A phone may be running the game at the same time, and has little memory to spare:
// loading everything at once is what used to push the page over the limit. An interrupted download goes on where it stopped
async function install() {
  const c = await caches.open(CORE), olds = [];
  for (const k of (await caches.keys()).reverse()) if (k.startsWith('ps-core-') && k !== CORE) { const o = await caches.open(k), h = await o.match('prints.json'); olds.push([o, h ? await h.json() : null]); }
  for (const f in ALL) {
    if (notMine(f) || await c.match(f)) continue; let r = null;
    for (const [o, h] of olds) { let q = await o.match(f); if (!q) continue; if (!h) { const same = await print(q) === ALL[f]; q = same && await o.match(f); } else if (h[f] !== ALL[f]) q = null; if (q) { r = q; break; } }
    if (!r) { r = await fetch(new Request(f, { cache: 'no-cache' })); if (!r.ok) throw new Error(f + ' ' + r.status); }
    await c.put(f, r);
  }
  await c.put('prints.json', new Response(JSON.stringify(ALL), { headers: { 'Content-Type': 'application/json' } }));
}
self.addEventListener('install', e => e.waitUntil(install()));

self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith('ps-core-') && k !== CORE) await caches.delete(k);
  await self.clients.claim();
})()));

async function model(f) { const c = await caches.open(CORE), hit = await c.match(f); if (hit) return hit; const r = await fetch(f); if (r.ok) await c.put(f, r.clone()); return r; }
self.addEventListener('message', e => {
  if (e.data === 'skip') self.skipWaiting();
  else if (e.data === 'version' && e.source) e.source.postMessage({ psVersion: VERSION });
  else if (e.data && e.data.models) e.waitUntil((async () => { for (const f of e.data.models) if (f in MODELS) await model(f); if (e.source) e.source.postMessage({ psModels: 1 }); })());
});

const fromCore = key => caches.open(CORE).then(c => c.match(key));
// people models and the three.js library never change under the same address, so the first copy is kept
async function keep(name, req) {
  const c = await caches.open(name), hit = await c.match(req); if (hit) return hit;
  const r = await fetch(req); if (r.ok) c.put(req, r.clone()); return r;
}
self.addEventListener('fetch', e => {
  const req = e.request; if (req.method !== 'GET') return;
  const u = new URL(req.url);
  if (u.origin === self.location.origin) {
    if (!u.pathname.startsWith(BASE)) return;
    if (req.mode === 'navigate') { e.respondWith(fromCore('index.html').then(r => r || fetch(req))); return; }
    const rel = u.pathname.slice(BASE.length);
    if (rel.startsWith('assets/people/') && !(rel in FILES)) { e.respondWith(keep(PEOPLE, req)); return; }
    if (rel in MODELS) { e.respondWith(model(rel)); return; }
    e.respondWith(fromCore(rel).then(r => r || fetch(req)));
    return;
  }
  if (u.hostname === 'cdn.jsdelivr.net' || u.hostname === 'fonts.googleapis.com' || u.hostname === 'fonts.gstatic.com') e.respondWith(keep(LIB, req));
});
