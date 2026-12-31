/* PETS-3 八周冲刺 PWA — Service Worker
 * Strategy:
 *   - navigations : network-first (2.5s timeout) -> cache fallback (always opens offline)
 *   - same-origin GET assets : cache-first -> network fallback
 *   - update flow : new SW waits -> page shows "发现新版本" -> SKIP_WAITING -> reload
 */
const VERSION = 'pets3-sprint-pwa-v25';
const INDEX = './index.html';
const NAV_TIMEOUT = 2500;
const PRECACHE = [
  './',
  './index.html',
  './manifest.webmanifest',
  './icons/favicon.svg',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './icons/apple-touch-icon.png',
  './icons/favicon-32.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(VERSION).then((cache) => cache.addAll(PRECACHE))
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting();
});

async function handleNavigate(request) {
  const cache = await caches.open(VERSION);
  try {
    const fresh = await Promise.race([
      fetch(request),
      new Promise((_, reject) => setTimeout(() => reject(new Error('network timeout')), NAV_TIMEOUT))
    ]);
    if (fresh && fresh.ok) {
      const copy = fresh.clone();
      cache.put(INDEX, copy).catch(() => {});
      return fresh;
    }
    throw new Error('bad response');
  } catch (err) {
    const cached = (await cache.match(INDEX)) || (await cache.match('./'));
    if (cached) return cached;
    return new Response('离线且暂无缓存，请联网后重新打开一次。', {
      status: 503,
      headers: { 'Content-Type': 'text/plain; charset=utf-8' }
    });
  }
}

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  let url;
  try { url = new URL(request.url); } catch (e) { return; }
  if (url.origin !== self.location.origin) return;

  if (request.mode === 'navigate') {
    event.respondWith(handleNavigate(request));
    return;
  }

  event.respondWith((async () => {
    const cache = await caches.open(VERSION);
    const hit = await cache.match(request, { ignoreSearch: true });
    if (hit) return hit;
    try {
      const res = await fetch(request);
      if (res && res.ok && res.type === 'basic') cache.put(request, res.clone()).catch(() => {});
      return res;
    } catch (err) {
      return new Response('', { status: 504, statusText: 'Offline' });
    }
  })());
});
