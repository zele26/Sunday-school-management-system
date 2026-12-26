// Tekle Sawiros Sunday School PWA Service Worker (Offline-First QR Scanner Support)
const CACHE_VERSION = 'teklesawiros-pwa-v1';
const STATIC_CACHE = `${CACHE_VERSION}-static`;
const PAGE_CACHE = `${CACHE_VERSION}-pages`;
const API_CACHE = `${CACHE_VERSION}-api`;

const PRECACHE_URLS = [
  '/',
  '/manifest.webmanifest',
  '/pwa-192.png',
  '/pwa-512.png',
  '/logo.png',
  '/favicon.svg',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(STATIC_CACHE)
      .then((cache) => cache.addAll(PRECACHE_URLS).catch(() => {}))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => !k.startsWith(CACHE_VERSION))
            .map((k) => caches.delete(k))
        )
      )
      .then(() => self.clients.claim())
  );
});

// Helper: fetch with timeout so dead/2G connections fall back to cache quickly instead of hanging 30s
const fetchWithTimeout = (request, timeoutMs = 4000) => {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('SW_TIMEOUT')), timeoutMs);
    fetch(request)
      .then((res) => {
        clearTimeout(timer);
        resolve(res);
      })
      .catch((err) => {
        clearTimeout(timer);
        reject(err);
      });
  });
};

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // 1. Next.js immutable hashed bundles & static media -> Cache-First (0ms offline startup!)
  if (
    url.pathname.startsWith('/_next/static/') ||
    /\.(?:png|jpg|jpeg|webp|avif|svg|ico|woff2?|ttf)$/i.test(url.pathname) ||
    url.pathname === '/manifest.webmanifest'
  ) {
    event.respondWith(
      caches.open(STATIC_CACHE).then(async (cache) => {
        const cached = await cache.match(request);
        if (cached) return cached;
        try {
          const fresh = await fetch(request);
          if (fresh && fresh.ok) {
            cache.put(request, fresh.clone()).catch(() => {});
          }
          return fresh;
        } catch {
          return cached || Response.error();
        }
      })
    );
    return;
  }

  // 2. Read-only Attendance Session & Roster GET APIs -> Network-First (4s timeout) -> Cache Fallback
  if (
    url.pathname.startsWith('/api/education/attendance/sessions/today') ||
    /^\/api\/education\/attendance\/sessions\/[^/]+\/live-roster$/.test(url.pathname)
  ) {
    event.respondWith(
      caches.open(API_CACHE).then(async (cache) => {
        try {
          const fresh = await fetchWithTimeout(request, 4500);
          if (fresh && fresh.ok) {
            cache.put(request, fresh.clone()).catch(() => {});
          }
          return fresh;
        } catch {
          const cached = await cache.match(request);
          if (cached) return cached;
          return new Response(
            JSON.stringify({ success: false, offline: true, message: 'Offline and no cached session data yet.' }),
            { status: 503, headers: { 'Content-Type': 'application/json' } }
          );
        }
      })
    );
    return;
  }

  // Never intercept other /api/ calls (auth, mutations, reports)
  if (url.pathname.startsWith('/api/')) return;

  // 3. HTML Page Navigations (e.g. /admin/qr-scanner, /teacher/attendance, /) -> Network-First (3.5s) -> Cache Fallback
  if (request.mode === 'navigate') {
    event.respondWith(
      caches.open(PAGE_CACHE).then(async (cache) => {
        try {
          const fresh = await fetchWithTimeout(request, 3500);
          if (fresh && fresh.ok) {
            cache.put(request, fresh.clone()).catch(() => {});
          }
          return fresh;
        } catch {
          const cachedExact = await cache.match(request);
          if (cachedExact) return cachedExact;
          const cachedRoot = await cache.match('/') || (await caches.match('/'));
          if (cachedRoot) return cachedRoot;
          return new Response(
            '<!DOCTYPE html><html lang="am"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Offline</title></head><body style="font-family:sans-serif;background:#0f172a;color:#fff;display:flex;align-items:center;justify-content:center;min-height:100vh;text-align:center;padding:24px;"><div><h2>📴 ኢንተርኔት የለም (Offline)</h2><p>እባክዎ ይህን ገጽ አንድ ጊዜ በኢንተርኔት ከከፈቱ በኋላ ኦፍላይን ይሰራል።</p><button onclick="location.reload()" style="margin-top:12px;padding:10px 20px;border-radius:10px;border:none;background:#2563eb;color:#fff;font-weight:bold;">እንደገና ሞክር</button></div></body></html>',
            { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8' } }
          );
        }
      })
    );
  }
});

// Allow the app to trigger warm-caching of key scanner routes right after install/login
self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'PRECACHE_ROUTES' && Array.isArray(event.data.urls)) {
    caches.open(PAGE_CACHE).then((cache) => {
      event.data.urls.forEach((u) => {
        fetch(u, { credentials: 'include' })
          .then((res) => {
            if (res && res.ok) cache.put(u, res);
          })
          .catch(() => {});
      });
    });
  }
});
