/**
 * OJT Tracker — Service Worker (v4)
 *
 * Strategy:
 * - Precache app shell & icons for instant load and offline availability
 *   (omits '/index.html' because Hosting cleanUrls:true 301-redirects it).
 * - Never unconditionally skipWaiting(); SKIP_WAITING message drives updates.
 * - Never intercept non-GET, Firebase Auth /__/ handlers, or Google/Firebase API calls.
 * - Same-origin known shell/asset GETs: Network-First with 3.5s timeout fallback,
 *   redirect-guarded cache.put, and offline navigation fallback to '/'.
 * - Static CDN assets split into ojt-cdn-v1:
 *   - Cache-First for immutable gstatic Firebase SDK 11.6.0 & fonts.gstatic.com
 *   - Stale-While-Revalidate for fonts.googleapis.com
 *   - Never cache opaque or redirected responses.
 */
const CACHE_NAME = 'ojt-tracker-v4';
const CDN_CACHE_NAME = 'ojt-cdn-v1';
const NETWORK_TIMEOUT_MS = 3500;
const CDN_TIMEOUT_MS = 4000;

const APP_SHELL = [
  '/',
  '/styles.css?v=4',
  '/app.js?v=4',
  '/firebase-bridge.js?v=4',
  '/firebase-config.js',
  '/sheets-sync.js?v=4',
  '/manifest.webmanifest',
  '/icons/icon.svg',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/icon-512-maskable.png',
  '/icons/apple-touch-icon.png'
];

const APP_SHELL_PATH_SET = new Set(
  APP_SHELL.map((entry) => entry.split('?')[0])
);

function isCacheableAppPath(url) {
  if (APP_SHELL_PATH_SET.has(url.pathname)) return true;
  if (url.pathname.startsWith('/icons/')) return true;
  return false;
}

function isImmutableCdnAsset(url) {
  if (url.hostname === 'fonts.gstatic.com') return true;
  if (url.hostname === 'www.gstatic.com' && url.pathname.startsWith('/firebasejs/11.6.0/')) {
    return true;
  }
  return false;
}

function isSwrCdnAsset(url) {
  return url.hostname === 'fonts.googleapis.com';
}

function fetchWithTimeout(request, timeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  return fetch(request, { signal: controller.signal }).finally(() => clearTimeout(timer));
}

function isCacheableBasicResponse(res) {
  return Boolean(res && res.ok && res.status === 200 && res.type === 'basic' && !res.redirected);
}

function isCacheableCdnResponse(res) {
  return Boolean(res && res.ok && res.status === 200 && res.type !== 'opaque' && !res.redirected);
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) =>
      cache.addAll(
        APP_SHELL.map((assetUrl) => new Request(assetUrl, { cache: 'no-cache' }))
      )
    )
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter(
              (key) =>
                (key.startsWith('ojt-tracker-') && key !== CACHE_NAME) ||
                (key.startsWith('ojt-cdn-') && key !== CDN_CACHE_NAME)
            )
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

  // Same-origin: Network-First with timeout & redirect-safe cache fallback
  if (url.origin === self.location.origin) {
    const canCachePath = isCacheableAppPath(url) && !(url.pathname === '/' && url.search);
    event.respondWith(
      fetchWithTimeout(req, NETWORK_TIMEOUT_MS)
        .then((res) => {
          if (canCachePath && isCacheableBasicResponse(res)) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(req, copy)).catch(() => {});
          }
          return res;
        })
        .catch(() =>
          caches.match(req).then((cached) => {
            if (cached) return cached;
            if (req.mode === 'navigate') {
              return caches.match('/', { ignoreSearch: true }).then(
                (shell) => shell || new Response('Offline', { status: 503, statusText: 'Offline' })
              );
            }
            return new Response('Offline', { status: 503, statusText: 'Offline' });
          })
        )
    );
    return;
  }

  // Immutable CDN assets (gstatic Firebase SDK 11.6.0 & fonts.gstatic.com): Cache-First
  if (isImmutableCdnAsset(url)) {
    event.respondWith(
      caches.open(CDN_CACHE_NAME).then((cache) =>
        cache.match(req).then((cached) => {
          if (cached) return cached;
          return fetch(req)
            .then((res) => {
              if (isCacheableCdnResponse(res)) {
                const copy = res.clone();
                cache.put(req, copy).catch(() => {});
              }
              return res;
            })
            .catch(() => new Response('Offline', { status: 503, statusText: 'Offline' }));
        })
      )
    );
    return;
  }

  // Google Fonts CSS stylesheet: Stale-While-Revalidate with timeout fallback
  if (isSwrCdnAsset(url)) {
    event.respondWith(
      caches.open(CDN_CACHE_NAME).then((cache) =>
        cache.match(req).then((cached) => {
          const networkFetch = fetchWithTimeout(req, CDN_TIMEOUT_MS)
            .then((res) => {
              if (isCacheableCdnResponse(res)) {
                const copy = res.clone();
                cache.put(req, copy).catch(() => {});
              }
              return res;
            })
            .catch(() => cached || new Response('Offline', { status: 503, statusText: 'Offline' }));
          return cached || networkFetch;
        })
      )
    );
    return;
  }

  // All other origins (Firestore, Identity Toolkit, Sheets API, OAuth): bypass SW
});
