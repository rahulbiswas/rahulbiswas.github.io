/**
 * Offline-First Cache-First Service Worker for Ellie's Storybook Tic-Tac-Toe Toybox.
 * Uses relative './' paths so it works cleanly under '/ellie/ttt/' on GitHub Pages.
 */

const CACHE_NAME = 'ellie-ttt-v1';

const PRECACHE_URLS = [
  './',
  './index.html',
  './manifest.json',
  './styles/main.css',
  './js/app.js',
  './js/themes.js',
  './js/engine.js',
  './js/ai.js',
  './js/fx.js',
  './assets/boards/garden-bg.webp',
  './assets/boards/garden-board.webp',
  './assets/boards/teaparty-bg.webp',
  './assets/boards/teaparty-board.webp',
  './assets/boards/coloring-bg.webp',
  './assets/boards/coloring-board.webp',
  './assets/boards/patisserie-bg.webp',
  './assets/boards/patisserie-board.webp',
  './assets/tokens/garden-p1.png',
  './assets/tokens/garden-p2.png',
  './assets/tokens/teaparty-p1.png',
  './assets/tokens/teaparty-p2.png',
  './assets/tokens/coloring-p1-line.png',
  './assets/tokens/coloring-p1-color.png',
  './assets/tokens/coloring-p2-line.png',
  './assets/tokens/coloring-p2-color.png',
  './assets/tokens/patisserie-p1.png',
  './assets/tokens/patisserie-p2.png',
  './assets/characters/bunny.png',
  './assets/characters/cat.png',
  './assets/characters/owl.png',
  './assets/characters/ellie-unicorn.png',
  './assets/icons/icon-192.png',
  './assets/icons/icon-512.png',
];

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

  // Cache-first for instant offline play; fall back to network and cache same-origin assets.
  event.respondWith(
    caches.match(request, { ignoreSearch: true }).then((cached) => {
      if (cached) return cached;

      return fetch(request)
        .then((response) => {
          if (response && response.ok && response.type === 'basic') {
            const clone = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, clone));
          }
          return response;
        })
        .catch(() => {
          if (request.mode === 'navigate') {
            return caches.match('./index.html');
          }
          return undefined;
        });
    }),
  );
});
