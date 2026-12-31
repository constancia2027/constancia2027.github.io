const CACHE = 'constancia-v12';
const SDK = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.120.0/dist/umd/supabase.js';
const ARQUIVOS = ['./', 'index.html', 'styles.css', 'auth.css', 'tema.css', 'config.js', 'app.js', 'historico.js', 'diario.js', 'dupla.js', 'metas.js', 'cores.js', 'incentivo.js', 'rapido.js', 'ranking.js', 'auth.js', 'manifest.json', 'icon-192.png', 'icon-512.png', SDK];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ARQUIVOS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((ks) => Promise.all(ks.filter((k) => k.startsWith('constancia-') && k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

// Rede primeiro, cache quando estiver offline. Só o app e o SDK; a API do Supabase não é cacheada.
self.addEventListener('fetch', (e) => {
  const { request } = e;
  const doApp = new URL(request.url).origin === location.origin || request.url === SDK;
  if (request.method !== 'GET' || !doApp) return;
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
