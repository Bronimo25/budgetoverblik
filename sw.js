const CACHE_NAME = 'budgetoverblik-v10';
const SHELL_FILES = [
  './',
  './index.html',
  './passkey.js',
  './bronimo-settings.js',
  './bronimo-sheet.js',
  './vendor/supabase-2.120.0.js',
  './vendor/chart-4.4.1.js',
  './manifest.json',
  './skat/skat.js',
  './skat/logic.js',
  './skat/files.js',
  './supabase/functions/skattetjek/cpr.js',
  './icons/icon-192.png',
  './icons/icon-512.png'
];

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(cache => cache.addAll(SHELL_FILES)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE_NAME).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// Netværk først, så man altid får den nyeste udgave når man er online — det cachede app-skelet
// er kun en fallback, så appen stadig kan åbnes (om end uden nye data) hvis man er offline.
self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return; // rør ikke Supabase/CDN-kald, kun appens egne filer

  // Bibliotekerne har versionsnummer i filnavnet og ændrer sig aldrig: brug den gemte udgave med det samme
  if (url.pathname.startsWith('/vendor/')) {
    event.respondWith(caches.match(event.request).then(c => c || fetch(event.request)));
    return;
  }

  event.respondWith(
    fetch(event.request)
      .then(response => {
        const copy = response.clone();
        caches.open(CACHE_NAME).then(cache => cache.put(event.request, copy));
        return response;
      })
      .catch(() => caches.match(event.request).then(cached => cached || caches.match('./index.html')))
  );
});
