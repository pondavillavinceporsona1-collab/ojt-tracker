/**
 * OJT Tracker — Service Worker (v3)
 *
 * Strategy:
 * - Precache app shell & icons for instant load and offline availability.
 * - Never intercept non-GET, Firebase Auth /__/ handlers, or Google/Firebase API calls.
 * - Same-origin GET requests: Network-First with cache fallback so updates arrive immediately.
 * - Static CDN assets (Google Fonts, gstatic Firebase SDK): Stale-While-Revalidate.
 */
const CACHE_NAME = 'ojt-tracker-v3';

const APP_SHELL = [
  '/',
  '/index.html',
  '/styles.css?v=3',
  '/app.js?v=3',
  '/firebase-bridge.js?v=3',
  '/firebase-config.js',
  '/sheets-sync.js?v=3',
  '/manifest.webmanifest',
  '/icons/icon.svg',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/icon-512-maskable.png',
  '/icons/apple-touch-icon.png'
];

const STATIC_CDN_HOSTS = new Set([
  'fonts.googleapis.com',
  'fonts.gstatic.com',
  'www.gstatic.com'
]);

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
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith('ojt-tracker-') && key !== CACHE_NAME)
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  let url;
  try {
    url = new URL(req.url);
  } catch (_err) {
    return;
  }

  // Never intercept Firebase Auth redirect/popup handlers
  if (url.pathname.startsWith('/__/')) return;

  // Same-origin: Network-First with cache fallback
  if (url.origin === self.location.origin) {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res && res.status === 200 && res.type === 'basic') {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(req, copy)).catch(() => {});
          }
          return res;
        })
        .catch(() =>
          caches.match(req).then((cached) => {
            if (cached) return cached;
            if (req.mode === 'navigate') {
              return caches.match('/index.html');
            }
            return new Response('Offline', { status: 503, statusText: 'Offline' });
          })
        )
    );
    return;
  }

  // Static CDN assets (Google Fonts & Firebase ESM SDK): Stale-While-Revalidate
  if (STATIC_CDN_HOSTS.has(url.hostname)) {
    event.respondWith(
      caches.match(req).then((cached) => {
        const networkFetch = fetch(req)
          .then((res) => {
            if (res && (res.status === 200 || res.type === 'opaque')) {
              const copy = res.clone();
              caches.open(CACHE_NAME).then((cache) => cache.put(req, copy)).catch(() => {});
            }
            return res;
          })
          .catch(() => cached);
        return cached || networkFetch;
      })
    );
    return;
  }

  // All other origins (Firestore, Identity Toolkit, Sheets API, OAuth): bypass SW
});
