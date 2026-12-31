// Service worker: precache the app shell so it works fully offline.
// The deploy workflow appends the commit to VERSION ('v1.15.0+abc1234'), so
// every deploy gets a fresh cache and phones pick it up on the next visit
// (an "Update ready" toast offers an immediate reload). Bump the number here
// alongside APP_VERSION in js/app.js when you want a new visible version.

const VERSION = 'v1.17.0';
const CACHE = `workout-log-${VERSION}`;

const ASSETS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './css/app.css',
  './js/app.js',
  './js/db.js',
  './js/importer.js',
  './js/fitnotes-db.js',
  './js/records.js',
  './js/exporter.js',
  './js/charts.js',
  './js/streaks.js',
  './js/courses.js',
  './js/intensity.js',
  './js/yearstats.js',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(ASSETS)));
});

self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)));
    await self.clients.claim();
  })());
});

self.addEventListener('message', e => {
  if (e.data?.type === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;

  // Navigations: network-first so new deploys land, cache fallback offline.
  if (e.request.mode === 'navigate') {
    e.respondWith(
      fetch(e.request)
        .then(res => {
          const copy = res.clone();
          caches.open(CACHE).then(c => c.put('./index.html', copy));
          return res;
        })
        .catch(() => caches.match('./index.html'))
    );
    return;
  }

  // Everything else: cache-first (the precache is versioned).
  e.respondWith(
    caches.match(e.request).then(hit => hit || fetch(e.request).then(res => {
      const copy = res.clone();
      caches.open(CACHE).then(c => c.put(e.request, copy));
      return res;
    }))
  );
});
