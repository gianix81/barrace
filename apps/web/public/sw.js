/* Service worker BarRace Studio: stale-while-revalidate per l'app shell.
   Le chiamate /api restano sempre in rete (l'export richiede il server). */
const CACHE = 'barrace-v1';

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) => cache.addAll(['/'])).then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET') return;
  if (url.origin !== location.origin) return;
  if (url.pathname.startsWith('/api/')) return;

  event.respondWith(
    caches.open(CACHE).then(async (cache) => {
      const cached = await cache.match(event.request);
      const network = fetch(event.request)
        .then((res) => {
          if (res.ok) cache.put(event.request, res.clone());
          return res;
        })
        .catch(async () => {
          // Offline: per le navigazioni torna alla shell.
          if (event.request.mode === 'navigate') {
            const shell = await cache.match('/');
            if (shell) return shell;
          }
          return cached ?? Response.error();
        });
      return cached ?? network;
    }),
  );
});
