// Mudou qualquer arquivo do app? Aumente a versão, senão o celular continua com o antigo.
const CACHE = 'constancia-v8';
const SDK = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.120.0/dist/umd/supabase.js';
const ARQUIVOS = ['./', 'index.html', 'styles.css', 'auth.css', 'config.js', 'app.js', 'historico.js', 'diario.js', 'dupla.js', 'metas.js', 'rapido.js', 'auth.js', 'manifest.json', 'icon-192.png', 'icon-512.png', SDK];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE)
    .then((c) => c.addAll(ARQUIVOS.map((u) => new Request(u, { cache: 'reload' }))))
    .then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((ks) => Promise.all(ks.filter((k) => k.startsWith('constancia-') && k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

// Cache primeiro para o app e o SDK (abre sem esperar a rede). A API do Supabase não passa por aqui.
self.addEventListener('fetch', (e) => {
  const { request } = e;
  const doApp = new URL(request.url).origin === location.origin || request.url === SDK;
  if (request.method !== 'GET' || !doApp) return;
  e.respondWith(caches.open(CACHE)
    .then((c) => c.match(request))
    .then((salvo) => salvo || fetch(request)));
});
