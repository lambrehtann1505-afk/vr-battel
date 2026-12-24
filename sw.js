// сеть сначала, кэш если нет интернета
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  // свои файлы всегда сверяем с сервером, а не берём из обычного кэша браузера
  const own = new URL(e.request.url).origin === self.location.origin;
  e.respondWith(fetch(e.request, own ? {cache:'no-cache'} : undefined).then(r => {
    if (r.ok){ const copy = r.clone(); caches.open('game').then(c => c.put(e.request, copy)); }
    return r;
  }).catch(() => caches.match(e.request)));
});
