const CACHE_NAME = 'k3b-pelanggan-v19';
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE_NAME).map(k => caches.delete(k)))));
  self.clients.claim();
});
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || e.request.url.includes('firebasedatabase.app')) return;
  e.respondWith(fetch(e.request).then(r => {
    if (r && r.status === 200) { const c = r.clone(); caches.open(CACHE_NAME).then(ca => ca.put(e.request, c)); }
    return r;
  }).catch(() => caches.match(e.request)));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil(clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => {
    if (list.length > 0) return list[0].focus();
    return clients.openWindow('./index.html');
  }));
});
