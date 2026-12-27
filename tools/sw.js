// Keeps the program itself available offline. The databases are not cached here: they live in the browser's private file system.
const CACHE = 'beroea-app-__VERSION__', FILES = __FILES__;
self.addEventListener('install', (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil((async () => {
  // Only this worker's own older caches: 'beroea-installed' and 'beroea-manifest' belong to the database worker
  for (const k of await caches.keys()) if (k.startsWith('beroea-app-') && k !== CACHE) await caches.delete(k);
  await self.clients.claim();
})()));
// ignoreVary: many servers answer with "Vary: Origin", and module scripts are requested with other headers than addAll sends
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url); if (e.request.method !== 'GET' || u.origin !== location.origin || u.pathname.includes('/data/')) return;
  if (e.request.mode === 'navigate') { e.respondWith(fetch(e.request).catch(async () => (await caches.open(CACHE)).match('./', { ignoreVary: true }))); return; }
  e.respondWith((async () => (await (await caches.open(CACHE)).match(e.request, { ignoreVary: true })) ?? fetch(e.request))());
});
