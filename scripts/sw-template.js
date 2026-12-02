const scope = self.registration.scope;
const prefix = 'habit-tracker:' + scope + ':';
const version = prefix + '__VERSION__';
const files = new Set(/* SHELL_FILES */ []);

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(version).then((cache) => cache.addAll(
    Array.from(files, (file) => new Request(new URL(file, scope), { cache: 'reload' })),
  )));
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if (key.startsWith(prefix) && key !== version) await caches.delete(key);
    }
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET' || !request.url.startsWith(scope)) return;
  const relative = new URL(request.url).pathname.slice(new URL(scope).pathname.length);
  const file = relative === '' && request.mode === 'navigate' ? 'index.html' : relative;
  if (!files.has(file)) return;

  event.respondWith((async () => {
    const cache = await caches.open(version);
    return (await cache.match(new URL(file, scope))) ?? fetch(request);
  })());
});
