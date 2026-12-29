const CACHE = 'constancia-v1';
const ARQUIVOS = ['./', 'index.html', 'styles.css', 'app.js', 'manifest.json', 'icon-192.png', 'icon-512.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ARQUIVOS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((ks) => Promise.all(ks.filter((k) => k.startsWith('constancia-') && k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

// Rede primeiro, cache quando estiver offline. Só arquivos do próprio app.
self.addEventListener('fetch', (e) => {
  const { request } = e;
  if (request.method !== 'GET' || new URL(request.url).origin !== location.origin) return;
  e.respondWith(fetch(request)
    .then((resposta) => {
      if (resposta.ok) {
        const copia = resposta.clone();
        e.waitUntil(caches.open(CACHE).then((c) => c.put(request, copia)));
      }
      return resposta;
    })
    .catch(() => caches.match(request)));
});
