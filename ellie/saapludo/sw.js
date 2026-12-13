/**
 * Offline-First Service Worker for Ellie's Bengali Kawaii Saap Ludo (v1).
 * - Network-first (falling back to cache offline) for app shell (HTML, CSS, JS, manifest)
 *   so updates apply immediately on reload.
 * - Cache-first for immutable ./assets/* artwork.
 */

const CACHE_NAME = 'ellie-saapludo-v1';

const PRECACHE_URLS = [
  './',
  './index.html',
  './manifest.json',
  './styles/main.css',
  './js/app.js',
  './js/theme.js',
  './js/board-data.js',
  './js/engine.js',
  './js/fx.js',
  './assets/bg.webp',
  './assets/board.webp',
  './assets/tiger.png',
  './assets/elephant.png',
  './assets/elephant-bot.png',
  './assets/redpanda.png',
  './assets/owl.png',
  './assets/icons/icon-192.png',
  './assets/icons/icon-512.png',
];

function isImmutableAsset(pathname) {
  return pathname.includes('/assets/');
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(PRECACHE_URLS))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key !== CACHE_NAME)
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Immutable artwork assets: Cache-First
  if (isImmutableAsset(url.pathname)) {
    event.respondWith(
      caches.match(request, { ignoreSearch: true }).then((cached) => {
        if (cached) return cached;
        return fetch(request).then((response) => {
          if (response && response.ok && response.type === 'basic') {
            const clone = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, clone));
          }
          return response;
        });
      }),
    );
    return;
  }

  // App shell (HTML, CSS, JS, manifest): Network-First with offline cache fallback
  event.respondWith(
    fetch(request, { cache: 'no-cache' })
      .then((response) => {
        if (response && response.ok && response.type === 'basic') {
          const clone = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(request, clone));
        }
        return response;
      })
      .catch(() =>
        caches.match(request, { ignoreSearch: true }).then((cached) => {
          if (cached) return cached;
          if (request.mode === 'navigate') {
            return caches.match('./index.html');
          }
          return undefined;
        }),
      ),
  );
});
