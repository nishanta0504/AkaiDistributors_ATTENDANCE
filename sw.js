/* AKAI Attendance — offline support for the website / installed web app.
   App files are cached so the app opens with no internet. Database and
   time requests are never cached (Firebase keeps its own offline copy). */
const VERSION = 'akai-v2.0.1';
const CORE = ['./', './index.html', './manifest.json', './logo.png', './icon-192.png', './icon-512.png', './favicon.png'];

// Cache the whole app at install (every built file listed in
// asset-manifest.json), so it opens offline even on the first reload.
self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    const c = await caches.open(VERSION);
    await c.addAll(CORE);
    try {
      const m = await (await fetch('./asset-manifest.json', { cache: 'no-store' })).json();
      const files = Object.values(m.files || {})
        .filter((f) => typeof f === 'string' && !f.endsWith('.map') && !f.endsWith('.LICENSE.txt'))
        .map((f) => new URL(f, self.registration.scope).href);
      // index.html is fetched fresh on each visit; the rest never changes name.
      await Promise.all(files.filter((f) => !f.endsWith('/index.html')).map((f) => c.add(f).catch(() => {})));
    } catch (err) { /* still works online */ }
    await self.skipWaiting();
  })());
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('message', (e) => { if (e.data === 'skipWaiting') self.skipWaiting(); });

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // Firebase, maps, time APIs: network only
  if (url.pathname.endsWith('.apk')) return;

  // Pages: network first (fresh version), fall back to the cached app.
  if (req.mode === 'navigate') {
    e.respondWith(fetch(req).then((res) => {
      const copy = res.clone(); caches.open(VERSION).then((c) => c.put('./index.html', copy));
      return res;
    }).catch(() => caches.match('./index.html').then((r) => r || caches.match('./'))));
    return;
  }
  // Built files have unique names: cache first, then network.
  e.respondWith(caches.match(req).then((hit) => hit || fetch(req).then((res) => {
    if (res.ok && (url.pathname.includes('/static/') || /\.(png|jpg|svg|woff2?|json)$/.test(url.pathname))) {
      const copy = res.clone(); caches.open(VERSION).then((c) => c.put(req, copy));
    }
    return res;
  })));
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window' }).then((list) => {
    for (const c of list) if ('focus' in c) return c.focus();
    return self.clients.openWindow('./#/app');
  }));
});
