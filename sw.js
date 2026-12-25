// Port Solana service worker.
// After the first visit the whole game is kept on the device, so it starts fast and works without signal.
// A new version downloads in the background and only takes over when the player taps "Update ready"
// (the page shows that message, never in the middle of a mission).
// VERSION and FILES are filled in by tools/release.py: run it before every push.
const VERSION = '2026.12.25b';
// files:start
const FILES = [
  'index.html',
  'manifest.webmanifest',
  'js/arms.js',
  'js/audio.js',
  'js/avatars.js',
  'js/blocks.js',
  'js/blocks2.js',
  'js/blocks3.js',
  'js/body.js',
  'js/carmodel.js',
  'js/city.js',
  'js/cockpit.js',
  'js/combat.js',
  'js/core.js',
  'js/crime.js',
  'js/crowd.js',
  'js/faraway.js',
  'js/game.js',
  'js/gfx.js',
  'js/gps.js',
  'js/hands.js',
  'js/landmarks.js',
  'js/looks.js',
  'js/love.js',
  'js/main.js',
  'js/mapimg.js',
  'js/mirror.js',
  'js/missions2.js',
  'js/missions3.js',
  'js/missions4.js',
  'js/outing.js',
  'js/park.js',
  'js/people.js',
  'js/pwa.js',
  'js/ride.js',
  'js/rooms.js',
  'js/sets.js',
  'js/sets2.js',
  'js/story.js',
  'js/transit.js',
  'js/vehicles.js',
  'js/view.js',
  'js/xmas.js',
  'assets/anim_dex.json',
  'assets/anim_nova.json',
  'assets/city.json',
  'assets/dex.gltf.json',
  'assets/juan.gltf.json',
  'assets/mae.gltf.json',
  'assets/nova.gltf.json',
  'assets/pia.gltf.json',
  'assets/portrait_dex.webp',
  'assets/portrait_nova.webp',
  'assets/u-bahn-sign.png',
  'assets/waternormals.jpg',
  'assets/tex/asphalt_c.webp',
  'assets/tex/asphalt_n.webp',
  'assets/tex/asphalt_r.webp',
  'assets/tex/concrete_c.webp',
  'assets/tex/concrete_n.webp',
  'assets/tex/env_day.webp',
  'assets/tex/env_sunset.webp',
  'assets/tex/ground.jpg',
  'assets/icons/icon-180.png',
  'assets/icons/icon-192.png',
  'assets/icons/icon-512.png',
  'assets/icons/icon-maskable-512.png',
  'assets/people/index.json',
  'assets/people/motion.json',
];
// files:end
const CORE = 'ps-core-' + VERSION, PEOPLE = 'ps-people-1', LIB = 'ps-lib-1';
const BASE = new URL('./', self.location).pathname;

self.addEventListener('install', e => e.waitUntil((async () => {
  const c = await caches.open(CORE);
  // no-cache: ask GitHub whether each file changed (a cheap "not modified" when it did not), never trust a stale copy
  await Promise.all(FILES.map(async f => { const r = await fetch(new Request(f, { cache: 'no-cache' })); if (!r.ok) throw new Error(f + ' ' + r.status); await c.put(f, r); }));
})()));

self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith('ps-core-') && k !== CORE) await caches.delete(k);
  await self.clients.claim();
})()));

self.addEventListener('message', e => {
  if (e.data === 'skip') self.skipWaiting();
  else if (e.data === 'version' && e.source) e.source.postMessage({ psVersion: VERSION });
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
    if (rel.startsWith('assets/people/') && !FILES.includes(rel)) { e.respondWith(keep(PEOPLE, req)); return; }
    e.respondWith(fromCore(rel).then(r => r || fetch(req)));
    return;
  }
  if (u.hostname === 'cdn.jsdelivr.net' || u.hostname === 'fonts.googleapis.com' || u.hostname === 'fonts.gstatic.com') e.respondWith(keep(LIB, req));
});
