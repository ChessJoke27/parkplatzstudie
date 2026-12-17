// Service Worker: hält die App offline vor und liefert Updates versioniert aus.
// VERSION wird beim Veröffentlichen automatisch gesetzt – jede neue Version erzeugt einen neuen Cache.
const VERSION = 'dev';
const CACHE = 'parkplatz-' + VERSION;
const ASSETS = [
  './',
  'index.html',
  'manifest.webmanifest',
  'css/app.css',
  'data/ferien.json',
  'icons/apple-touch-icon.png',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/icon-maskable-512.png',
  'js/analysis.js',
  'js/app.js',
  'js/calendar.js',
  'js/charts.js',
  'js/crypto.js',
  'js/io.js',
  'js/main.js',
  'js/model.js',
  'js/store.js',
  'js/sync.js',
  'js/util.js',
  'js/version.js',
  'js/weather.js',
  'js/xlsx.js',
  'js/views/analysis.js',
  'js/views/history.js',
  'js/views/lock.js',
  'js/views/round.js',
  'js/views/settings.js',
  'js/views/start.js'
];

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(c => c.addAll(ASSETS.map(a => new Request(a, { cache: 'reload' })))));
  // Kein skipWaiting: die App fragt den Nutzer, wann aktualisiert wird (nie mitten im Rundgang).
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith('parkplatz-') && k !== CACHE) await caches.delete(k);
    await self.clients.claim();
  })());
});

self.addEventListener('message', event => {
  if (event.data === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // Wetter, GitHub: immer direkt
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    if (req.mode === 'navigate') {
      return (await cache.match('index.html')) || fetch(req);
    }
    const hit = await cache.match(req, { ignoreSearch: true });
    if (hit) return hit;
    try {
      const res = await fetch(req);
      if (res.ok && res.type === 'basic') cache.put(req, res.clone());
      return res;
    } catch {
      return new Response('offline', { status: 503 });
    }
  })());
});
