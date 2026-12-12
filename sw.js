const CACHE_NAME = 'devbox-pwa-v3';
const SHELL_ASSETS = [
  './',
  './index.html',
  './scripts.html',
  './script.html',
  './bundles.html',
  './tools.html',
  './events.html',
  './checkout.html',
  './task.html',
  './dashboard.html',
  './orders.html',
  './requests.html',
  './chat.html',
  './submit-script.html',
  './profile.html',
  './assets/css/tailwind.min.css',
  './assets/css/app.css',
  './assets/js/store.js',
  './assets/js/layout.js',
  './assets/js/firebase-bridge.js',
  './assets/uploads/branding/dev-box-logo.png',
  './assets/uploads/branding/dev-box-favicon.png',
  './manifest.json'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(SHELL_ASSETS).catch(() => {}))
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  // Skip cross-origin APIs (Firebase, GitHub, CDNs) and local API endpoints
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/')) return;

  // Network-first strategy so live updates & site-data.json stay fresh, with cache fallback offline
  event.respondWith(
    fetch(req)
      .then((res) => {
        if (res && res.status === 200) {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(req, copy)).catch(() => {});
        }
        return res;
      })
      .catch(() => caches.match(req).then((cached) => cached || caches.match('./index.html')))
  );
});
