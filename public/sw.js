'use strict';
// Hanya menyimpan file tampilan. Data toko (/api) selalu diambil dari server dan tidak pernah disimpan di cache.
const CACHE = 'wjw-v3';
const SHELL = ['/', '/styles.css', '/app.js', '/vendor/zxing.min.js', '/vendor/JsBarcode.all.min.js', '/manifest.webmanifest', '/icons/icon-192.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x !== CACHE).map(x => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api/')) return;
  // jaringan dulu supaya pembaruan langsung dipakai; cache hanya cadangan saat offline
  e.respondWith(fetch(e.request).then(res => {
    if (res.ok) { const copy = res.clone(); e.waitUntil(caches.open(CACHE).then(c => c.put(e.request, copy))); }
    return res;
  }).catch(async () => (await caches.match(e.request, { ignoreSearch: true })) || (e.request.mode === 'navigate' && await caches.match('/')) || Response.error()));
});
