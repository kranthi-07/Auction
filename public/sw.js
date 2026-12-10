const CACHE_NAME = 'apl-auction-v1';
const APP_SHELL = [
  '/',
  '/index.html',
  '/auction.html',
  '/team-room.html',
  '/players.html',
  '/styles.css',
  '/home.js',
  '/app.js',
  '/team-room.js',
  '/players.js',
  '/favicon.svg',
  '/api/players',
  '/api/avatar/1.svg'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_SHELL)).catch(() => {})
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.origin !== location.origin) return;

  // Network-first with cache fallback for all GET requests
  event.respondWith(
    fetch(req)
      .then((res) => {
        if (res.ok && !url.pathname.startsWith('/api/rooms/')) {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(req, copy)).catch(() => {});
        }
        return res;
      })
      .catch(async () => {
        const cached = await caches.match(req, { ignoreSearch: url.pathname.endsWith('.html') });
        if (cached) return cached;
        if (url.pathname.startsWith('/api/player-photo/')) {
          return caches.match('/api/avatar/1.svg');
        }
        return new Response(JSON.stringify({ error: 'Offline mode active' }), {
          status: 503,
          headers: { 'Content-Type': 'application/json' }
        });
      })
  );
});
