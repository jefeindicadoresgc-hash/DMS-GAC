// sw.js — Service Worker offline-first para DMS-GAC Móvil (datos celulares / señal débil)
const CACHE_NAME = 'dms-gac-movil-v3-2-0';
const APP_SHELL = [
  '/',
  '/index.html',
  '/manifest.json',
  '/css/mobile.css',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/apple-touch-icon.png',
  '/js/firebase.js',
  '/js/catalogo.js',
  '/js/core.js',
  '/js/editar-cita.js',
  '/js/app.js',
  '/js/views/lider.js',
  '/js/views/citas.js',
  '/js/views/asesor.js',
  '/js/views/refacciones.js',
  '/js/views/tecnico.js'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(APP_SHELL))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  // No interceptar llamadas de API de Firestore / Google APIs (Firestore maneja su propia caché offline)
  if (url.origin !== self.location.origin) {
    // Cachear SDK de Firebase desde gstatic para arranque instantáneo con señal débil
    if (url.hostname === 'www.gstatic.com' && url.pathname.includes('/firebasejs/')) {
      event.respondWith(
        caches.match(req).then((cached) => cached || fetch(req).then((resp) => {
          if (resp.ok) {
            const copy = resp.clone();
            caches.open(CACHE_NAME).then((c) => c.put(req, copy));
          }
          return resp;
        }))
      );
    }
    return;
  }

  // Network-first con respaldo inmediato a caché para el app shell local
  event.respondWith(
    fetch(req)
      .then((resp) => {
        if (resp.ok) {
          const copy = resp.clone();
          caches.open(CACHE_NAME).then((c) => c.put(req, copy));
        }
        return resp;
      })
      .catch(() => caches.match(req).then((cached) => cached || caches.match('/index.html')))
  );
});
