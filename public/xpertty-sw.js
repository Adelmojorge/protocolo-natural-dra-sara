// Service worker do painel Xpertty: guarda o "esqueleto" da app para abrir rápido.
// Os dados (/api) vão sempre à rede — nunca ficam em cache.
const CACHE = 'xpertty-v2';
const SHELL = [
  '/xpertty',
  '/assets/xpertty.css',
  '/assets/xpertty.js',
  '/assets/xpertty/symbol.svg',
  '/assets/xpertty/wordmark-blue.png',
  '/assets/xpertty/logo-stacked-white.png',
  '/assets/xpertty/icon-192.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api/')) return;
  // Rede primeiro (para receber sempre a versão nova), cache se estiver offline
  e.respondWith(
    fetch(e.request)
      .then((res) => {
        if (res.ok && (SHELL.includes(url.pathname) || url.pathname.startsWith('/assets/xpertty'))) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(e.request, copy));
        }
        return res;
      })
      .catch(() => caches.match(e.request).then((r) => r || caches.match('/xpertty'))),
  );
});
